#!/usr/bin/env node
// Nhập lịch sử đơn và thu tiền từ đầu sổ (22/12/2026, chủ DUYỆT kế hoạch: docs/plan.md mục 5).
// Tệp này KHÔNG nối tới máy chủ nào. Nó đọc các tab (CSV) ở NGOÀI repo, kiểm từng ô, tự tính lại số bằng một mô hình độc lập,
// rồi viết ra MỘT tệp SQL (một giao dịch). Máy chủ tính bằng quy tắc sẵn có; cuối giao dịch so từng khoản nợ, từng dòng giá vốn,
// từng khoản cọc với mô hình, và so tổng với số PTKD chốt. Lệch thì hủy hết.
// Cách dùng và cột từng tab: README.md cùng thư mục.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const REPO = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."));

// ---------------------------------------------------------------- Các tab
// Kiểu: text, code, sku, group, date, money (số nguyên đồng), qty (≤ 3 số lẻ), pct (≤ 2 số lẻ), int, enum.
const TABS = {
  App_NhomKhach: { ma_nhom: "group!", ten: "text!", so_ngay_no: "int!", chu_ky_ngay: "int" },
  App_KhachHang: { ma_kh: "code!", ten: "text!", ma_nhom: "group!", sdt: "text", so_ngay_no: "int", thu_them_phan_tram: "pct" },
  App_SanPham: { sku: "sku!", ten: "text!", don_vi: ["kg", "cai"], gia_von_mac_dinh: "money!" },
  App_NoDauKy: { ma_no: "code!", ma_kh: "code!", so_tien: "money!", ngay_phat_sinh: "date!", han_tra: "date!",
    nguon_bang_chung: ["sao_ke", "zalo", "phieu_giao"], ghi_chu_bang_chung: "text!", ghi_chu: "text" },
  App_DonHang: { ma_don: "code!", ma_kh: "code!", ngay_dat: "date", ngay_giao: "date", trang_thai: ["da_giao", "chua_giao"], sku: "sku!",
    so_luong: "qty!", don_gia: "money!", gia_von: "money!", thu_them_phan_tram: "pct!", chiet_khau_don: "money", han_tra: "date",
    cuoc_hh86_chiu: "money", lo_hang: "text", ghi_chu: "text", nguon: "text!" },
  App_ThuTien: { ma_thu: "code!", loai: ["thu", "coc", "tru_coc"], ngay: "date!", ma_kh: "code!", so_tien: "money!",
    hinh_thuc: ["", "tien_mat", "chuyen_khoan"], ma_don: "code", ma_coc: "code", chung_tu: "text", ghi_chu: "text", nguon: "text!" },
};
const OPTIONAL_TABS = ["App_NoDauKy"];

export class NhapLoi extends Error { constructor(list) { super(list.join("\n")); this.list = list; } }

// ---------------------------------------------------------------- Đọc CSV
export function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false, was = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && cell === "" && !was) { q = true; was = true; continue; }
    if (ch === ",") { row.push(cell); cell = ""; was = false; continue; }
    if (ch === "\r" && text[i + 1] === "\n") continue;
    if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; was = false; continue; }
    cell += ch;
  }
  if (q) throw new NhapLoi(["CSV hỏng: có dấu ngoặc kép chưa đóng."]);
  if (cell !== "" || row.length || was) { row.push(cell); rows.push(row); }
  return rows;
}

export const vnToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const dmy = d => d.split("-").reverse().join("/");
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// Trả về { v } hoặc { e }. dec: dấu thập phân của Sheet ("," hoặc "."); dấu còn lại trong số lẻ bị từ chối, không đoán.
function readCell(raw, type, dec) {
  const s = raw.trim().normalize("NFC");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(s)) return { e: "có ký tự điều khiển" };
  if (Array.isArray(type)) return type.includes(s) ? { v: s || null } : { e: `phải là một trong: ${type.filter(Boolean).join(", ")}` };
  const need = type.endsWith("!"), kind = type.replace("!", "");
  if (s === "") return need ? { e: "bắt buộc, đang trống" } : { v: null };
  if (kind === "text") return s.length <= 300 ? { v: s } : { e: "dài quá 300 ký tự" };
  if (kind === "code") return /^\S{1,60}$/.test(s) ? { v: s } : { e: "mã không được có khoảng trắng, tối đa 60 ký tự" };
  if (kind === "sku") return /^[A-Z0-9][A-Z0-9-]*$/.test(s) ? { v: s } : { e: "chỉ gồm chữ in hoa không dấu, số, gạch ngang" };
  if (kind === "group") return /^[a-z_]+$/.test(s) ? { v: s } : { e: "chỉ gồm chữ thường không dấu và gạch dưới" };
  if (kind === "date") {
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/), iso = m ? `${m[3]}-${m[2]}-${m[1]}` : s;
    const t = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T00:00:00Z") : null;
    return t && !isNaN(t) && t.toISOString().slice(0, 10) === iso ? { v: iso } : { e: "ngày phải là dd/mm/yyyy hoặc yyyy-mm-dd" };
  }
  if (kind === "int") return /^\d{1,5}$/.test(s) ? { v: Number(s) } : { e: "phải là số nguyên không âm" };
  if (kind === "money") {
    if (!/^(\d+|\d{1,3}(\.\d{3})+|\d{1,3}(,\d{3})+)$/.test(s)) return { e: "phải là số nguyên đồng, không âm (ví dụ 1200000 hoặc 1.200.000)" };
    const n = s.replace(/[.,]/g, "");
    return n.length <= 12 ? { v: BigInt(n) } : { e: "số quá lớn" };
  }
  const max = kind === "qty" ? 3 : 2;
  const m = s.match(/^(\d{1,6})(?:([.,])(\d+))?$/);
  if (!m || (m[2] && m[2] !== dec)) return { e: `số lẻ phải dùng dấu "${dec}", không dùng dấu ngăn hàng nghìn` };
  const frac = (m[3] || "").replace(/0+$/, "");
  if (frac.length > max) return { e: `tối đa ${max} số lẻ` };
  return { v: BigInt(m[1]) * 10n ** BigInt(max) + BigInt(frac.padEnd(max, "0")) };   // qty: phần nghìn; pct: phần vạn
}

export function readTabs(dir, dec = ",") {
  const err = [], out = {};
  for (const f of fs.readdirSync(dir)) if (f.endsWith(".csv") && !TABS[f.slice(0, -4)]) err.push(`Tệp lạ: ${f}`);
  for (const [tab, cols] of Object.entries(TABS)) {
    out[tab] = [];
    const file = path.join(dir, tab + ".csv");
    if (!fs.existsSync(file)) { if (!OPTIONAL_TABS.includes(tab)) err.push(`Thiếu tệp ${tab}.csv`); continue; }
    const rows = parseCsv(fs.readFileSync(file, "utf8"));
    const head = (rows[0] || []).map(x => x.trim());
    const names = Object.keys(cols);
    const miss = names.filter(n => !head.includes(n)), extra = head.filter(n => !names.includes(n));
    if (miss.length) err.push(`${tab}: thiếu cột ${miss.join(", ")}`);
    if (extra.length) err.push(`${tab}: có cột lạ ${extra.map(x => x || "(trống)").join(", ")}`);
    if (new Set(head).size !== head.length) err.push(`${tab}: có cột trùng tên`);
    if (miss.length || extra.length) continue;
    rows.slice(1).forEach((r, i) => {
      if (r.every(x => x.trim() === "")) return;
      const o = { _d: i + 2 };
      if (r.length > head.length) err.push(`${tab} dòng ${i + 2}: thừa ô`);
      names.forEach(n => {
        const c = readCell(r[head.indexOf(n)] ?? "", cols[n], dec);
        if (c.e) err.push(`${tab} dòng ${i + 2}, cột ${n}: ${c.e}`); else o[n] = c.v;
      });
      out[tab].push(o);
    });
  }
  if (err.length) throw new NhapLoi(err);
  return out;
}

// ---------------------------------------------------------------- Công thức tiền, giống máy chủ, tính bằng số nguyên
const half = (n, d) => (2n * n + d) / (2n * d);                 // làm tròn nửa lên, n ≥ 0
const lineAmount = (qty, price) => half(qty * price, 1000n);    // round(số lượng × đơn giá); giá vốn cũng cùng công thức
const surchargeOf = (goods, bp) => half(goods * bp, 10000n);
const min = (a, b) => (a < b ? a : b), max0 = a => (a > 0n ? a : 0n);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export function uid(kind, code) {
  const h = crypto.createHash("sha256").update(`hh86-nhap-so:${kind}:${code}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
// Mã khoản tiền bắt đầu bằng số dòng trong tab: máy chủ trừ tiền trả trước theo paid_on, created_at, rồi id; nhập trong một giao dịch thì
// created_at bằng nhau, nên id quyết định. Nhờ vậy cùng ngày thì theo thứ tự dòng sổ, ở bản gốc và bản che như nhau.
const uidTien = r => r._d.toString(16).padStart(8, "0") + uid("thu", r.ma_thu).slice(8);

// ---------------------------------------------------------------- Một giao dịch bị chép thành hai dòng
// Nhập trùng một khoản thu không làm lệch tiền hàng, giá vốn, lãi, có khi không lệch cả phải thu (dư thành tiền trả trước).
// Cùng khách, cùng số tiền, và: cùng ngày + loại + (chứng từ hoặc nguồn) -> chắc là trùng, từ chối;
// chỉ cùng ngày + loại, hoặc chỉ cùng chứng từ / nguồn -> dừng, trừ khi người chạy khai đó là các giao dịch khác nhau.
const gon = s => (s || "").toLowerCase().replace(/\s+/g, "");
function kiemTrung(rows, giaoDichThat) {
  const err = [], codes = new Set(rows.map(r => r.ma_thu)), dung = new Set();
  giaoDichThat.forEach(g => {
    g.filter(c => !codes.has(c)).forEach(c => err.push(`--giao-dich-that: không có ma_thu ${c}`));
    if (new Set(g).size < 2) err.push(`--giao-dich-that ${g.join(",")}: cần ít nhất 2 ma_thu khác nhau`);
  });
  const nhom = new Map();
  rows.forEach(r => { const k = `${r.ma_kh} ${r.so_tien}`; nhom.set(k, [...(nhom.get(k) || []), r]); });
  for (const l of nhom.values()) l.forEach((b, j) => l.slice(0, j).forEach(a => {
    const cung = a.ngay === b.ngay && a.loai === b.loai;
    const giong = [gon(a.chung_tu) && gon(a.chung_tu) === gon(b.chung_tu) && "chung_tu", gon(a.nguon) === gon(b.nguon) && "nguon"].filter(Boolean).join(", ");
    // Một khoản cọc và lần trừ chính nó là hai việc khác nhau, không phải chép trùng.
    if ((!cung && !giong) || (a.loai === "tru_coc") !== (b.loai === "tru_coc")) return;
    const dau = `App_ThuTien dòng ${a._d} (${a.ma_thu}) và dòng ${b._d} (${b.ma_thu}): cùng ma_kh, so_tien${cung ? ", ngay, loai" : ""}${giong ? ", " + giong : ""}`;
    if (cung && giong) { err.push(`${dau}. Một giao dịch bị chép hai lần: bỏ một dòng, hoặc ghi đúng chung_tu, nguon riêng của từng dòng`); return; }
    const khai = giaoDichThat.findIndex(g => g.includes(a.ma_thu) && g.includes(b.ma_thu));
    if (khai < 0) err.push(`${dau}. Nghi chép trùng: bỏ một dòng, hoặc nếu đúng là hai giao dịch thật thì thêm --giao-dich-that ${a.ma_thu},${b.ma_thu}`);
    else [a.ma_thu, b.ma_thu].forEach(c => dung.add(`${khai} ${c}`));
  }));
  giaoDichThat.forEach((g, i) => g.filter(c => codes.has(c) && !dung.has(`${i} ${c}`)).forEach(c => err.push(`--giao-dich-that ${g.join(",")}: ${c} không bị nghi trùng với mã nào trong nhóm, bỏ khỏi khai báo`)));
  return err;
}

// ---------------------------------------------------------------- Dựng sổ: kiểm chéo, xếp thứ tự, tính lại độc lập
const RANK = { coc: 0, giao: 1, thu: 2, tru_coc: 3 };
export function buildBook(T, { today = vnToday(), checkDate = null, batDau = null, giaoDichThat = [], daKiemTrung = false } = {}) {
  if (!batDau) throw new NhapLoi(["Phải khai ngày bắt đầu sổ (--bat-dau-so)."]);
  if (checkDate && batDau > checkDate) throw new NhapLoi([`Ngày bắt đầu sổ ${dmy(batDau)} sau ngày chốt ${dmy(checkDate)}.`]);
  const err = [], at = (tab, r, m) => err.push(`${tab} dòng ${r._d}: ${m}`);
  const index = (tab, key) => {
    const m = new Map();
    T[tab].forEach(r => { if (m.has(r[key])) at(tab, r, `${key} trùng với dòng ${m.get(r[key])._d}`); else m.set(r[key], r); });
    return m;
  };
  const groups = index("App_NhomKhach", "ma_nhom"), custs = index("App_KhachHang", "ma_kh"), prods = index("App_SanPham", "sku");
  const openings = index("App_NoDauKy", "ma_no"), pays = index("App_ThuTien", "ma_thu");
  T.App_KhachHang.forEach(r => { if (!groups.has(r.ma_nhom)) at("App_KhachHang", r, "ma_nhom không có trong App_NhomKhach"); });

  // Đơn: gộp các dòng cùng ma_don; thông tin chung của đơn phải giống nhau ở mọi dòng.
  const orders = new Map();
  const HEAD = ["ma_kh", "ngay_dat", "ngay_giao", "trang_thai", "thu_them_phan_tram", "chiet_khau_don", "han_tra", "cuoc_hh86_chiu"];
  T.App_DonHang.forEach(r => {
    const t = "App_DonHang", p = prods.get(r.sku);
    if (!custs.has(r.ma_kh)) at(t, r, "ma_kh không có trong App_KhachHang");
    if (!p) at(t, r, "sku không có trong App_SanPham");
    if (r.so_luong <= 0n) at(t, r, "so_luong phải lớn hơn 0 (trả hàng, điều chỉnh: để riêng, chưa nhập được)");
    if (p && p.don_vi === "cai" && r.so_luong % 1000n) at(t, r, "sản phẩm tính theo cái thì so_luong phải là số nguyên");
    if (r.thu_them_phan_tram > 10000n) at(t, r, "thu_them_phan_tram không quá 100");
    let o = orders.get(r.ma_don);
    if (!o) {
      o = { code: r.ma_don, id: uid("don", r.ma_don), row: r, lines: [] };
      HEAD.forEach(k => { o[k] = r[k]; });
      orders.set(r.ma_don, o);
      if (r.trang_thai === "da_giao" && !r.ngay_giao) at(t, r, "đơn đã giao phải có ngay_giao");
      if (r.trang_thai === "da_giao" && r.ngay_giao > today) at(t, r, "ngay_giao ở tương lai");
      if (!r.ngay_dat && !r.ngay_giao) at(t, r, "phải có ngay_dat hoặc ngay_giao");
      if (r.ngay_dat && r.ngay_dat > today) at(t, r, "ngay_dat ở tương lai");
      if (r.ngay_dat && r.ngay_giao && r.ngay_dat > r.ngay_giao) at(t, r, "ngay_dat sau ngay_giao");
      if (r.han_tra && r.ngay_giao && r.han_tra < r.ngay_giao) at(t, r, "han_tra trước ngay_giao");
      if (r.han_tra && r.trang_thai !== "da_giao") at(t, r, "đơn chưa giao thì chưa có han_tra");
    } else HEAD.forEach(k => { if (o[k] !== r[k]) at(t, r, `${k} khác dòng ${o.row._d} của cùng ma_don`); });
    o.lines.push({ id: uid("dong", `${r.ma_don}#${o.lines.length + 1}`), sku: r.sku, qty: r.so_luong, price: r.don_gia, cost: r.gia_von, lot: r.lo_hang,
      amount: lineAmount(r.so_luong, r.don_gia), costAmount: lineAmount(r.so_luong, r.gia_von), note: r.ghi_chu, src: r.nguon });
  });
  for (const o of orders.values()) {
    o.discount = o.chiet_khau_don || 0n;
    o.goods = o.lines.reduce((s, l) => s + l.amount, 0n) - o.discount;
    o.cost = o.lines.reduce((s, l) => s + l.costAmount, 0n);
    if (o.goods < 0n) { at("App_DonHang", o.row, "chiet_khau_don lớn hơn tiền hàng của đơn"); continue; }
    o.surcharge = surchargeOf(o.goods, o.thu_them_phan_tram);
    o.day = o.ngay_giao || o.ngay_dat;
  }

  // Việc theo ngày: cọc, giao đơn, thu tiền, trừ cọc.
  const events = [];
  for (const o of orders.values()) if (o.trang_thai === "da_giao") events.push({ kind: "giao", date: o.ngay_giao, o, seq: o.row._d });
  // Mọi đơn, mọi khoản tiền trong tab phải từ ngày bắt đầu sổ trở đi; nợ đầu kỳ phải trước ngày đó. Một mốc chung cho cả sổ.
  const trongSo = (tab, r, cot) => { if (r[cot] && r[cot] < batDau) at(tab, r, `${cot} trước ngày bắt đầu sổ ${dmy(batDau)}`); };
  orders.forEach(o => { trongSo("App_DonHang", o.row, "ngay_dat"); trongSo("App_DonHang", o.row, "ngay_giao"); });
  T.App_ThuTien.forEach(r => {
    const t = "App_ThuTien", o = r.ma_don ? orders.get(r.ma_don) : null;
    if (!custs.has(r.ma_kh)) at(t, r, "ma_kh không có trong App_KhachHang");
    if (r.so_tien <= 0n) at(t, r, "so_tien phải lớn hơn 0 (hoàn tiền: để riêng, chưa nhập được)");
    if (r.ngay > today) at(t, r, "ngay ở tương lai");
    if (r.ma_don && !o) at(t, r, "ma_don không có trong App_DonHang");
    if (o && o.ma_kh !== r.ma_kh) at(t, r, "ma_don là đơn của khách khác");
    // Đơn chưa giao thì chưa có khoản nợ: máy chủ sẽ lặng lẽ trừ tiền sang đơn khác. Cùng ngày thì giao trước, thu và trừ cọc sau.
    else if (o && r.loai !== "coc" && (o.trang_thai !== "da_giao" || r.ngay < o.ngay_giao))
      at(t, r, `${r.ma_don} ${o.trang_thai === "da_giao" ? "đến " + dmy(o.ngay_giao) + " mới giao" : "chưa giao"}, chưa có nợ để trừ. ${r.loai === "thu"
        ? "Tiền nhận trước khi giao: ghi loai = coc (kèm ma_don); hoặc để trống ma_don nếu là tiền trả nợ cũ" : "Ghi ma_don là đơn đã giao"}`);
    if (r.loai === "tru_coc") {
      // Máy chủ luôn đặt deposit_uses.created_at = lúc ghi (chốt stamp_created) và app hiện đúng ngày đó, không có cột ngày khác.
      // Giữ ngày cũ thì phải tắt chốt hoặc đổi migration, nên chưa nhận: chờ chủ quyết (Codex mục 7, 22/12/2026).
      if (r.ngay < today) at(t, r, "trừ cọc ngày cũ chưa nhập được: máy chủ sẽ ghi thành ngày nhập. Để riêng dòng này và báo lại");
      const d = r.ma_coc ? pays.get(r.ma_coc) : null;
      if (!d || d.loai !== "coc") at(t, r, "tru_coc phải có ma_coc là ma_thu của một khoản cọc");
      else if (d.ma_kh !== r.ma_kh) at(t, r, "ma_coc là cọc của khách khác");
      else if (d.ngay > r.ngay) at(t, r, "trừ cọc trước ngày nhận cọc");
      if (r.hinh_thuc) at(t, r, "tru_coc thì để trống hinh_thuc");
    } else {
      if (!r.hinh_thuc) at(t, r, "thiếu hinh_thuc");
      if (r.ma_coc) at(t, r, "chỉ dòng tru_coc mới có ma_coc");
      if (r.loai === "coc" && o && o.trang_thai === "da_giao" && r.ngay > o.ngay_giao) at(t, r, "cọc cho đơn đã giao trước đó: ghi là thu");
    }
    trongSo(t, r, "ngay");
    events.push({ kind: r.loai, date: r.ngay, r, o, id: uidTien(r), seq: r._d });
  });
  T.App_NoDauKy.forEach(r => {
    const t = "App_NoDauKy";
    if (!custs.has(r.ma_kh)) at(t, r, "ma_kh không có trong App_KhachHang");
    if (r.so_tien <= 0n) at(t, r, "so_tien phải lớn hơn 0");
    if (r.han_tra < r.ngay_phat_sinh) at(t, r, "han_tra trước ngay_phat_sinh");
    // Nợ trước khi có sổ: luôn trước mọi đơn, mọi khoản thu và trước ngày chốt, để tiền thu trừ vào nó trước và số chốt không cộng nhầm.
    if (r.ngay_phat_sinh >= batDau) at(t, r, `ngay_phat_sinh phải trước ngày bắt đầu sổ ${dmy(batDau)}`);
  });
  if (!daKiemTrung) err.push(...kiemTrung(T.App_ThuTien, giaoDichThat));
  if (err.length) throw new NhapLoi(err);
  // Cùng ngày cùng loại: theo thứ tự dòng trong tab.
  events.sort((a, b) => cmp(a.date, b.date) || RANK[a.kind] - RANK[b.kind] || a.seq - b.seq);

  // Mô hình độc lập: cùng luật trừ tiền của máy chủ (đơn được chỉ định trước, rồi nợ cũ nhất).
  const recs = [], payments = [], deposits = new Map(), luuY = [], phanBo = new Map();   // phanBo: "khoản tiền|khoản nợ" -> đã trừ
  const openOf = c => recs.filter(x => x.cust === c && x.g + x.s > 0n);
  const take = (payId, cust, amount, orderId, row) => {
    let left = amount;
    while (left > 0n) {
      const list = openOf(cust);
      if (!list.length) break;
      const rank = x => (orderId && x.orderId === orderId ? 0 : 1);
      list.sort((a, b) => rank(a) - rank(b) || cmp(a.arisen, b.arisen));
      const b = list[0], tie = list.filter(x => rank(x) === rank(b) && x.arisen === b.arisen);
      // Hai khoản nợ cùng ngày: máy chủ không có căn cứ chọn khoản nào trước. Tiền không đủ trả cả nhóm thì phải ghi rõ ma_don.
      if (tie.length > 1 && left < tie.reduce((n, x) => n + x.g + x.s, 0n)) {
        at("App_ThuTien", row, `khách có ${tie.length} khoản nợ cùng ngày ${dmy(b.arisen)}, tiền không đủ trả hết: ghi rõ ma_don`);
        throw new NhapLoi(err);
      }
      const total = b.g + b.s, x = min(left, total), s = min((x * b.s) / total, b.s);
      b.g -= x - s; b.s -= s; left -= x;
      const k = `${payId}|${b.ref}`, pb = phanBo.get(k) || { pay: payId, ref: b.ref, g: 0n, s: 0n };
      pb.g += x - s; pb.s += s; phanBo.set(k, pb);
    }
    return left;
  };
  const credit = cust => {   // khoản nợ mới: tiền trả trước tự trừ, khoản thu cũ trước
    payments.filter(p => p.cust === cust && p.left > 0n).sort((a, b) => cmp(a.date, b.date) || a.row._d - b.row._d)
      .forEach(p => { p.left = take(p.id, cust, p.left, p.orderId, p.row); });
  };
  const debtOf = c => openOf(c).reduce((n, x) => n + x.g + x.s, 0n);
  const totals = () => {
    const sum = (l, f) => l.reduce((n, x) => n + f(x), 0n), done = recs.filter(x => x.o);
    const goods = sum(done, x => x.o.goods), cost = sum(done, x => x.o.cost);
    return { so_don: BigInt(done.length), tien_hang: goods, gia_von: cost, lai_gop: goods - cost, thu_them: sum(done, x => x.o.surcharge),
      no_don: sum(done, x => x.g + x.s), no_dau_ky_con: sum(recs.filter(x => !x.o), x => x.g + x.s),
      da_thu: sum(payments, p => p.amount), coc_nhan: sum([...deposits.values()], d => d.amount), coc_con: sum([...deposits.values()], d => d.left),
      tra_truoc: sum(payments, p => p.left) };
  };
  T.App_NoDauKy.forEach(r => recs.push({ kind: "opening", ref: uid("no", r.ma_no), cust: r.ma_kh, arisen: r.ngay_phat_sinh, due: r.han_tra, g: r.so_tien, s: 0n }));
  let checkAfter = -1, atCheck = checkDate ? totals() : null;
  events.forEach((e, i) => {
    if (e.kind === "giao") {
      const c = custs.get(e.o.ma_kh), days = c.so_ngay_no ?? groups.get(c.ma_nhom).so_ngay_no;
      recs.push({ kind: "order", ref: e.o.id, orderId: e.o.id, o: e.o, cust: e.o.ma_kh, arisen: e.date, due: e.o.han_tra || addDays(e.date, days), g: e.o.goods, s: e.o.surcharge });
      credit(e.o.ma_kh);
    } else if (e.kind === "thu") {
      const p = { id: e.id, cust: e.r.ma_kh, date: e.date, amount: e.r.so_tien, orderId: e.o && e.o.id, row: e.r };
      const no = e.o ? recs.find(x => x.orderId === e.o.id) : null;
      if (no && p.amount > no.g + no.s) luuY.push(`App_ThuTien dòng ${e.r._d}: ${e.r.so_tien} đ cho ${e.o.code} nhưng đơn này lúc đó chỉ còn nợ ${no.g + no.s} đ, phần dư trừ nợ khác hoặc thành tiền trả trước`);
      p.left = take(p.id, p.cust, p.amount, p.orderId, e.r); payments.push(p);
    } else if (e.kind === "coc") deposits.set(e.r.ma_thu, { id: e.id, cust: e.r.ma_kh, amount: e.r.so_tien, left: e.r.so_tien, o: e.o });
    else {
      const d = deposits.get(e.r.ma_coc);
      if (!d || e.r.so_tien > d.left) { at("App_ThuTien", e.r, "trừ nhiều hơn số cọc còn giữ"); throw new NhapLoi(err); }
      if (e.r.so_tien > debtOf(d.cust)) { at("App_ThuTien", e.r, "trừ cọc nhiều hơn số khách đang nợ lúc đó"); throw new NhapLoi(err); }
      // Để trống ma_don thì máy chủ tự lấy đơn của khoản cọc (deposit_uses_guard), không phải nợ cũ nhất. Có thể hiểu hai cách thì bắt ghi rõ.
      if (!e.o && d.o) {
        const no = openOf(d.cust);
        if (no.length > 1 || no[0].orderId !== d.o.id) {
          at("App_ThuTien", e.r, `cọc ${e.r.ma_coc} gắn đơn ${d.o.code}, khách đang có ${no.length} khoản nợ${no.length > 1 ? "" : " và không phải đơn đó"}: ghi rõ ma_don muốn trừ`); throw new NhapLoi(err);
        }
      }
      e.dep = d; const oid = (e.o || d.o || {}).id;
      take(d.id, d.cust, e.r.so_tien, oid, e.r); d.left -= e.r.so_tien;
    }
    if (checkDate && e.date <= checkDate) { checkAfter = i; atCheck = totals(); }
  });
  const sorted = [...orders.values()].sort((a, b) => cmp(a.day, b.day) || a.row._d - b.row._d);
  sorted.forEach((o, i) => { o.no = i + 1; });
  return { T, groups, custs, prods, orders: sorted, events, recs, payments, deposits, final: totals(), checkDate, checkAfter, atCheck, today, luuY, phanBo };
}

// ---------------------------------------------------------------- Che tên khách, số điện thoại, ghi chú (nhập thử lên bản thử)
export function mask(T) {
  const kh = new Map([...T.App_KhachHang].sort((a, b) => cmp(a.ma_kh, b.ma_kh)).map((r, i) => [r.ma_kh, `KH-CHE-${String(i + 1).padStart(2, "0")}`]));
  const maps = { ma_kh: kh, ma_don: new Map(), ma_thu: new Map(), ma_no: new Map() };
  const code = (k, pre, v) => {
    if (v == null) return v;
    if (!maps[k].has(v)) maps[k].set(v, `${pre}-${String(maps[k].size + 1).padStart(3, "0")}`);
    return maps[k].get(v);
  };
  const c = v => kh.get(v) ?? "KH-CHE-LA";
  const out = {
    App_NhomKhach: T.App_NhomKhach, App_SanPham: T.App_SanPham,
    App_KhachHang: T.App_KhachHang.map(r => ({ ...r, ma_kh: c(r.ma_kh), ten: "Khách che " + c(r.ma_kh).slice(-2), sdt: null })),
    App_NoDauKy: T.App_NoDauKy.map(r => ({ ...r, ma_no: code("ma_no", "NO", r.ma_no), ma_kh: c(r.ma_kh), ghi_chu_bang_chung: "Đã che", ghi_chu: null })),
    App_DonHang: T.App_DonHang.map(r => ({ ...r, ma_don: code("ma_don", "DON", r.ma_don), ma_kh: c(r.ma_kh), lo_hang: r.lo_hang && "Đã che", ghi_chu: null, nguon: "Đã che" })),
    App_ThuTien: T.App_ThuTien.map(r => ({ ...r, ma_thu: code("ma_thu", "THU", r.ma_thu), ma_coc: code("ma_thu", "THU", r.ma_coc),
      ma_don: code("ma_don", "DON", r.ma_don), ma_kh: c(r.ma_kh), chung_tu: null, ghi_chu: null, nguon: "Đã che" })),
  };
  return { tabs: out, maps };
}

// ---------------------------------------------------------------- Viết SQL
const lit = v => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "bigint" || typeof v === "number") return String(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
};
const qtyLit = q => `${q / 1000n}.${String(q % 1000n).padStart(3, "0")}`;
const joinNote = (...a) => a.filter(Boolean).join(" · ") || null;
const METHOD = { tien_mat: "cash", chuyen_khoan: "transfer" }, EVID = { sao_ke: "bank", zalo: "zalo", phieu_giao: "delivery_note" };

// Số máy chủ đang có, cùng tên khóa với totals() của mô hình.
const SO_MAY_CHU = `select json_build_object(
    'so_don', (select count(*) from public.orders where status = 'delivered'),
    'tien_hang', (select coalesce(sum(goods_total), 0) from public.orders where status = 'delivered'),
    'gia_von', (select coalesce(sum(floor(v.qty * v.cost + 0.5)), 0)::bigint from nhap_gia_von v join public.orders o on o.id = v.order_id where o.status = 'delivered'),
    'lai_gop', (select coalesce(sum(goods_total), 0) from public.orders where status = 'delivered')
      - (select coalesce(sum(floor(v.qty * v.cost + 0.5)), 0)::bigint from nhap_gia_von v join public.orders o on o.id = v.order_id where o.status = 'delivered'),
    'thu_them', (select coalesce(sum(surcharge_total), 0) from public.orders where status = 'delivered'),
    'no_don', (select coalesce(sum(total_outstanding), 0)::bigint from public.receivable_balances where source_kind = 'order'),
    'no_dau_ky_con', (select coalesce(sum(total_outstanding), 0)::bigint from public.receivable_balances where source_kind = 'opening'),
    'da_thu', (select coalesce(sum(amount), 0) from public.payments where status = 'confirmed' and not is_deposit),
    'coc_nhan', (select coalesce(sum(amount), 0) from public.payments where status = 'confirmed' and is_deposit),
    'coc_con', (select coalesce(sum(held), 0) from public.deposits_held),
    'tra_truoc', (select coalesce(sum(credit), 0) from public.customer_credits))`;
const jsonLit = t => lit(JSON.stringify(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Number(v)]))));

// Các bảng phải trống trước khi nhập: chặn nhập lần hai và chặn nhập chồng lên dữ liệu có sẵn.
export const BANG_PHAI_TRONG = ["customer_groups", "customers", "products", "product_costs", "group_prices", "promises", "orders", "order_lines",
  "order_line_costs", "order_expenses", "order_adjustments", "monthly_expenses", "month_closes", "receivables", "delivery_reversals", "return_shippings",
  "returned_goods", "payments", "deposit_uses", "credit_releases", "refunds", "payment_allocations", "contacts", "balance_checks", "cash_checks"];

const chuaBiet = p => ["phai_thu_gom_no_dau_ky", ...PTKD_TIEN].filter(k => p[k] === null || p[k] === undefined);
export function buildSql(B, { real = false, ptkd = null } = {}) {
  if (real && !ptkd) throw new NhapLoi(["Nhập thật phải có số PTKD để đối chiếu trước khi lưu."]);
  if (real && chuaBiet(ptkd).length) throw new NhapLoi([`Tệp PTKD chưa có ${chuaBiet(ptkd).join(", ")}: chưa được nhập thật.`]);
  if (ptkd && B.checkDate !== ptkd.den_ngay) throw new NhapLoi([`Ngày chốt của sổ (${B.checkDate ? dmy(B.checkDate) : "chưa có"}) khác ngày PTKD chốt (${dmy(ptkd.den_ngay)}).`]);
  const S = [], p = s => S.push(s);
  p(`-- Sinh bởi supabase/nhap-so/nhap_so.mjs. CHỨA DỮ LIỆU THẬT (trừ khi --che): không đưa vào repo, không gửi qua chat.`);
  p(`-- Chế độ: ${real ? "NHẬP THẬT (commit)" : "CHẠY THỬ (luôn hủy ở cuối)"}.`);
  p(`begin;\nset local lock_timeout = '10s';\nset local statement_timeout = '110s';\nset local standard_conforming_strings = on;`);
  p(`select set_config('request.jwt.claim.sub', '', true);`);
  p(`lock table public.customers, public.orders, public.receivables, public.payments in share row exclusive mode;`);
  p(`do $nhap$
declare t text; co boolean;
begin
  if (select count(*) from public.profiles where role = 'owner' and is_active) <> 1 then raise exception 'HH86_NHAP_CHU: cần đúng 1 tài khoản chủ đang hoạt động'; end if;
  if to_regprocedure('public.hh86_ghi_no_dau_ky(uuid,uuid,bigint,date,date,text,text,text)') is null then raise exception 'HH86_NHAP_MIGRATION: máy chủ chưa đủ migration'; end if;
  foreach t in array array[${BANG_PHAI_TRONG.map(lit).join(", ")}] loop
    execute format('select exists (select 1 from public.%I)', t) into co;
    if co then raise exception 'HH86_NHAP_DA_CO_DU_LIEU: bảng % không trống, không nhập', t; end if;
  end loop;${B.events.some(e => e.kind === "tru_coc") ? `
  if private.vn_today() <> ${lit(B.today)} then raise exception 'HH86_NHAP_KHAC_NGAY: tệp có trừ cọc ngày ${dmy(B.today)}, phải chạy đúng ngày đó; hãy tạo lại tệp'; end if;` : ""}
end $nhap$;`);

  p(`-- 1. Nhóm khách, sản phẩm, giá vốn mặc định (quyền hệ thống, để giữ ngày áp dụng cũ)`);
  B.T.App_NhomKhach.forEach(r => p(`insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values (${[r.ma_nhom, r.ten, r.chu_ky_ngay || null, r.so_ngay_no].map(lit).join(", ")});`));
  const days = [...B.orders.map(o => o.ngay_dat && o.ngay_dat < o.day ? o.ngay_dat : o.day), ...B.recs.map(r => r.arisen)].sort();
  B.T.App_SanPham.forEach(r => {
    p(`insert into public.products (sku, name, base_unit) values (${lit(r.sku)}, ${lit(r.ten)}, ${lit(r.don_vi === "cai" ? "piece" : "kg")});`);
    p(`insert into public.product_costs (sku, cost, effective_from) values (${lit(r.sku)}, ${r.gia_von_mac_dinh}, ${days.length ? lit(days[0]) : "private.vn_today()"});`);
  });
  p(`-- 2. Từ đây ghi dưới tên chủ (quyền máy chủ, nên ngày gốc được giữ)`);
  p(`select set_config('request.jwt.claim.sub', (select id::text from public.profiles where role = 'owner' and is_active), true);`);
  B.T.App_KhachHang.forEach(r => p(`insert into public.customers (id, code, name, group_code, owner_id, status, phone, pay_days, surcharge_bp) values (${lit(uid("khach", r.ma_kh))}, ${lit(r.ma_kh)}, ${lit(r.ten)}, ${lit(r.ma_nhom)}, auth.uid(), 'active', ${lit(r.sdt)}, ${lit(r.so_ngay_no)}, ${lit(r.thu_them_phan_tram)});`));

  p(`-- 3. Nợ đầu kỳ, trước mọi khoản khác`);
  B.T.App_NoDauKy.forEach(r => p(`select public.hh86_ghi_no_dau_ky(${lit(uid("no", r.ma_no))}, ${lit(uid("khach", r.ma_kh))}, ${r.so_tien}, ${lit(r.ngay_phat_sinh)}, ${lit(r.han_tra)}, ${lit(EVID[r.nguon_bang_chung])}, ${lit(r.ghi_chu_bang_chung)}, ${lit(joinNote("Sổ: " + r.ma_no, r.ghi_chu))});`));

  p(`-- 4. Đơn (nháp, thêm dòng, giá vốn từng dòng, xác nhận). Số đơn ghi rõ 1..n nên không làm nhảy bộ đếm khi chạy thử.`);
  B.orders.forEach(o => {
    const ship = o.cuoc_hh86_chiu ? `'shop', ${o.cuoc_hh86_chiu}` : `'unknown', null`;
    p(`insert into public.orders (id, order_no, customer_id, ordered_on, delivery_on, status, surcharge_bp, discount_total, shipping_payer, shipping_cost, note, profit_approved_at, profit_approved_by) overriding system value values (${lit(o.id)}, ${o.no}, ${lit(uid("khach", o.ma_kh))}, ${lit(o.ngay_dat || o.ngay_giao)}, ${lit(o.ngay_giao)}, 'draft', ${o.thu_them_phan_tram}, ${o.discount}, ${ship}, ${lit(joinNote("Sổ: " + o.code, o.lines[0].src))}, now(), auth.uid());`);
    o.lines.forEach(l => {
      p(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source, internal_note) values (${lit(l.id)}, ${lit(o.id)}, ${lit(l.sku)}, ${qtyLit(l.qty)}, ${l.price}, 'manual', ${lit(l.note)});`);
      // Giá vốn khác mặc định (theo lô): nguồn 'product' để KHÔNG thành giá vốn riêng của khách (chủ chọn 22/12/2026). Tên lô nằm ở ghi chú.
      if (l.cost !== B.prods.get(l.sku).gia_von_mac_dinh)
        p(`insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, note) values (${lit(l.id)}, ${lit(l.sku)}, ${l.cost}, 'product', 'change', ${lit(joinNote("Nhập từ sổ", l.lot))});`);
    });
    p(`update public.orders set status = 'confirmed' where id = ${lit(o.id)};`);
  });
  p(`create temp view nhap_gia_von as select l.id, l.order_id, l.qty_ordered as qty, (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as cost from public.order_lines l;`);
  p(`create temp table nhap_so_lieu (moc text primary key, so json) on commit drop;`);

  p(`-- 5. Cọc, giao đơn, thu tiền, trừ cọc theo đúng thứ tự ngày`);
  const moc = () => p(`insert into nhap_so_lieu values ('chot', (${SO_MAY_CHU}));`);
  if (B.checkDate && B.checkAfter < 0) moc();
  B.events.forEach((e, i) => {
    if (e.kind === "giao") {
      p(`update public.orders set status = 'delivered' where id = ${lit(e.o.id)};`);
      if (e.o.han_tra) p(`update public.receivables set due_on = ${lit(e.o.han_tra)} where order_id = ${lit(e.o.id)} and due_on <> ${lit(e.o.han_tra)};`);
    } else if (e.kind === "tru_coc") {
      p(`insert into public.deposit_uses (id, payment_id, order_id, amount, status, note) values (${lit(e.id)}, ${lit(e.dep.id)}, ${lit(e.o ? e.o.id : null)}, ${e.r.so_tien}, 'approved', ${lit(joinNote(`Sổ: ${e.r.ma_thu}`, e.r.ghi_chu))});`);
    } else {
      p(`insert into public.payments (id, customer_id, order_id, paid_on, amount, method, is_deposit, status, note, evidence) values (${lit(e.id)}, ${lit(uid("khach", e.r.ma_kh))}, ${lit(e.o ? e.o.id : null)}, ${lit(e.date)}, ${e.r.so_tien}, ${lit(METHOD[e.r.hinh_thuc])}, ${e.kind === "coc"}, 'confirmed', ${lit(joinNote("Sổ: " + e.r.ma_thu, e.r.ghi_chu))}, ${lit(joinNote(e.r.chung_tu, e.r.nguon))});`);
    }
    if (B.checkDate && i === B.checkAfter) moc();
  });
  p(`insert into nhap_so_lieu values ('cuoi', (${SO_MAY_CHU}));`);

  p(`-- 6. Đối chiếu máy chủ với mô hình độc lập: từng khoản nợ, từng giá vốn, từng khoản cọc, từng cặp khoản tiền – khoản nợ, rồi tổng`);
  p(`create temp table nhap_no (loai text, ref uuid, phat_sinh date, han date, hang bigint, thu_them bigint) on commit drop;`);
  if (B.recs.length) p(`insert into nhap_no values\n${B.recs.map(r => `(${lit(r.kind)}, ${lit(r.ref)}, ${lit(r.arisen)}, ${lit(r.due)}, ${r.g}, ${r.s})`).join(",\n")};`);
  p(`create temp table nhap_dong (id uuid, tien bigint, von bigint) on commit drop;`);
  if (B.orders.length) p(`insert into nhap_dong values\n${B.orders.flatMap(o => o.lines.map(l => `(${lit(l.id)}, ${l.amount}, ${l.cost})`)).join(",\n")};`);
  p(`create temp table nhap_coc (id uuid, con bigint) on commit drop;`);
  if (B.deposits.size) p(`insert into nhap_coc values\n${[...B.deposits.values()].map(d => `(${lit(d.id)}, ${d.left})`).join(",\n")};`);
  p(`create temp table nhap_phan_bo (tien uuid, no uuid, hang bigint, thu_them bigint) on commit drop;`);
  if (B.phanBo.size) p(`insert into nhap_phan_bo values\n${[...B.phanBo.values()].map(x => `(${lit(x.pay)}, ${lit(x.ref)}, ${x.g}, ${x.s})`).join(",\n")};`);
  p(`do $nhap$
declare n int; m json; k text; mau json; moc_ text;
begin
  select count(*) into n from nhap_no e full join (select b.*, coalesce(b.order_id, r.req_id) as ref from public.receivable_balances b join public.receivables r on r.id = b.id) b
      on b.ref = e.ref
   where e.ref is null or b.id is null or b.source_kind <> e.loai or (e.phat_sinh, e.han, e.hang, e.thu_them) is distinct from (b.arisen_on, b.due_on, b.goods_outstanding::bigint, b.surcharge_outstanding::bigint);
  if n > 0 then raise exception 'HH86_NHAP_LECH: % khoản nợ khác mô hình', n; end if;
  select count(*) into n from nhap_dong e full join public.order_lines l on l.id = e.id left join nhap_gia_von v on v.id = l.id
   where e.id is null or l.id is null or l.line_amount <> e.tien or v.cost is distinct from e.von;
  if n > 0 then raise exception 'HH86_NHAP_LECH: % dòng đơn khác tiền hàng hoặc giá vốn', n; end if;
  select count(*) into n from nhap_coc e left join public.deposits_held h on h.payment_id = e.id where coalesce(h.held, 0) <> e.con;
  if n > 0 then raise exception 'HH86_NHAP_LECH: % khoản cọc khác số còn giữ', n; end if;
  select count(*) into n from nhap_phan_bo e full join (select a.payment_id, coalesce(r.order_id, r.req_id) as no, sum(a.goods_part)::bigint as hang, sum(a.surcharge_part)::bigint as thu_them
      from public.payment_allocations a join public.receivables r on r.id = a.receivable_id group by 1, 2) a on a.payment_id = e.tien and a.no = e.no
   where e.tien is null or a.payment_id is null or (a.hang, a.thu_them) is distinct from (e.hang, e.thu_them);
  if n > 0 then raise exception 'HH86_NHAP_LECH: % cặp khoản tiền – khoản nợ khác mô hình', n; end if;
  foreach moc_ in array array[${B.checkDate ? "'chot', " : ""}'cuoi'] loop
    mau := case moc_ when 'cuoi' then ${jsonLit(B.final)}::json else ${B.atCheck ? jsonLit(B.atCheck) : "'{}'"}::json end;
    select so into m from nhap_so_lieu where moc = moc_;
    for k in select json_object_keys(mau) loop
      if (m ->> k)::numeric is distinct from (mau ->> k)::numeric then raise exception 'HH86_NHAP_LECH: % (mốc %), máy chủ %, mô hình %', k, moc_, m ->> k, mau ->> k; end if;
    end loop;
  end loop;
end $nhap$;`);

  if (ptkd) {
    p(`-- 7. So với số PTKD chốt ngày ${dmy(ptkd.den_ngay)}. Dương: máy chủ cao hơn PTKD.`);
    p(`create temp table nhap_ptkd on commit drop as
select k.muc, k.so_ptkd, k.may_chu, k.may_chu - k.so_ptkd as lech, abs(k.may_chu - k.so_ptkd) <= ${ptkd.sai_so} as khop, k.chac
  from (select 1) mot left join nhap_so_lieu s on s.moc = 'chot' cross join lateral (values
    ('tien_hang', ${ptkd.tien_hang}::bigint, (s.so ->> 'tien_hang')::bigint, true),
    ('gia_von', ${ptkd.gia_von}::bigint, (s.so ->> 'gia_von')::bigint, true),
    ('lai_gop', ${ptkd.lai_gop}::bigint, (s.so ->> 'lai_gop')::bigint, true),
    ${ptkd.phai_thu_gom_no_dau_ky === null
      ? `('phai_thu_neu_da_gom_no_dau_ky', ${ptkd.phai_thu}::bigint, (s.so ->> 'no_don')::bigint + (s.so ->> 'no_dau_ky_con')::bigint, false),
    ('phai_thu_neu_chua_gom_no_dau_ky', ${ptkd.phai_thu}::bigint, (s.so ->> 'no_don')::bigint, false)`
      : `('phai_thu', ${ptkd.phai_thu}::bigint, (s.so ->> 'no_don')::bigint${ptkd.phai_thu_gom_no_dau_ky ? " + (s.so ->> 'no_dau_ky_con')::bigint" : ""}, true)`},
    ${PTKD_TIEN.map(k => `('${k}', ${ptkd[k] ?? "null"}::bigint, (s.so ->> '${k}')::bigint, ${ptkd[k] !== null})`).join(",\n    ")}
  ) k(muc, so_ptkd, may_chu, chac);`);
  }
  // Bảng đối chiếu rỗng hoặc thiếu dòng là LỖI, không phải là khớp. Ô không so được (null) cũng là lệch.
  if (ptkd) p(`do $nhap$ begin if (select count(*) from nhap_ptkd where may_chu is not null) <> ${ptkd.phai_thu_gom_no_dau_ky === null ? 8 : 7} then raise exception 'HH86_NHAP_THIEU_DOI_CHIEU: bảng so với PTKD thiếu dòng hoặc thiếu số máy chủ'; end if; end $nhap$;`);
  const report = `json_build_object('so_lieu', (select json_object_agg(moc, so) from nhap_so_lieu), 'ptkd', ${ptkd ? "(select json_agg(x) from nhap_ptkd x)" : "null::json"})`;
  if (!real) p(`do $nhap$ begin raise exception 'HH86_NHAP_THU_XONG_DA_HUY %', ${report}; end $nhap$;\nrollback;`);
  else {
    p(`do $nhap$ begin if exists (select 1 from nhap_ptkd where khop is not true or chac is not true) then raise exception 'HH86_NHAP_LECH_PTKD %', (select json_agg(x) from nhap_ptkd x); end if; end $nhap$;`);
    p(`drop view nhap_gia_von;`);
    p(`-- Bộ đếm số đơn: chỉ đặt khi mọi kiểm đã qua, ngay trước khi lưu.`);
    p(`select setval('public.orders_order_no_seq', ${B.orders.length || 1}, ${B.orders.length > 0});`);
    p(`commit;`);
  }
  return S.join("\n") + "\n";
}

// ---------------------------------------------------------------- Số PTKD chốt (tệp JSON ngoài repo)
const PTKD_TIEN = ["da_thu", "coc_con", "tra_truoc"];   // null = chưa có số: chỉ chạy thử được
export function readPtkd(file) {
  const j = JSON.parse(fs.readFileSync(file, "utf8")), err = [];
  const keys = ["den_ngay", "tien_hang", "gia_von", "lai_gop", "phai_thu", "phai_thu_gom_no_dau_ky", ...PTKD_TIEN, "sai_so"];
  keys.forEach(k => { if (!(k in j)) err.push(`Tệp PTKD thiếu ${k}`); });
  Object.keys(j).forEach(k => { if (!keys.includes(k)) err.push(`Tệp PTKD có mục lạ ${k}`); });
  if (readCell(String(j.den_ngay ?? ""), "date!", ",").e) err.push("Tệp PTKD: den_ngay sai dạng ngày"); else j.den_ngay = readCell(j.den_ngay, "date!", ",").v;
  ["tien_hang", "gia_von", "lai_gop", "phai_thu", "sai_so"].forEach(k => { if (!Number.isSafeInteger(j[k])) err.push(`Tệp PTKD: ${k} phải là số nguyên đồng`); });
  PTKD_TIEN.forEach(k => { if (j[k] !== null && !(Number.isSafeInteger(j[k]) && j[k] >= 0)) err.push(`Tệp PTKD: ${k} phải là số nguyên đồng không âm, hoặc null (chưa biết)`); });
  if (j.sai_so < 0) err.push("Tệp PTKD: sai_so không được âm");
  if (![true, false, null].includes(j.phai_thu_gom_no_dau_ky)) err.push("Tệp PTKD: phai_thu_gom_no_dau_ky phải là true, false hoặc null (chưa biết)");
  if (!err.length && Math.abs(j.tien_hang - j.gia_von - j.lai_gop) > 3 * j.sai_so) err.push("Tệp PTKD: tien_hang − gia_von khác lai_gop");
  if (err.length) throw new NhapLoi(err);
  return j;
}

// ---------------------------------------------------------------- Dòng lệnh
function outside(p, what) {
  let full = path.resolve(p), up = full, rest = "";
  while (!fs.existsSync(up)) { rest = path.join(path.basename(up), rest); up = path.dirname(up); }
  full = path.join(fs.realpathSync(up), rest);
  if (full === REPO || full.startsWith(REPO + path.sep)) throw new NhapLoi([`${what} phải nằm NGOÀI repo (dữ liệu thật không được vào repo).`]);
  return full;
}
function main(argv) {
  const a = { flags: new Set(), that: [] }, vals = ["--vao", "--ra", "--ptkd", "--bang-che", "--thap-phan", "--bat-dau-so", "--giao-dich-that"], flags = ["--che", "--that"];
  const cmd = argv[0];
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === "--giao-dich-that" && argv[i + 1] !== undefined) a.that.push(argv[++i].split(",").map(x => x.trim()).filter(Boolean));
    else if (vals.includes(argv[i]) && argv[i + 1] !== undefined) a[argv[i]] = argv[++i];
    else if (flags.includes(argv[i])) a.flags.add(argv[i]);
    else throw new NhapLoi([`Không hiểu: ${argv[i]}`]);
  }
  if (!["kiem", "sql"].includes(cmd) || !a["--vao"]) throw new NhapLoi(["Cách dùng: node nhap_so.mjs kiem|sql --vao <thư mục CSV> --bat-dau-so <dd/mm/yyyy> [--ptkd <json>] [--ra <tệp.sql>] [--che [--bang-che <json>]] [--that] [--giao-dich-that T1,T2]... [--thap-phan , hoặc .]"]);
  const dec = a["--thap-phan"] ?? ",", real = a.flags.has("--that"), che = a.flags.has("--che");
  if (![",", "."].includes(dec)) throw new NhapLoi(["--thap-phan chỉ nhận , hoặc ."]);
  if (cmd === "sql" && !a["--ra"]) throw new NhapLoi(["Thiếu --ra"]);
  if (real && !a["--ptkd"]) throw new NhapLoi(["Nhập thật phải có --ptkd để đối chiếu trước khi lưu."]);
  const dir = outside(a["--vao"], "--vao"), ptkd = a["--ptkd"] ? readPtkd(outside(a["--ptkd"], "--ptkd")) : null;
  if (real && chuaBiet(ptkd).length) throw new NhapLoi([`Tệp PTKD chưa có ${chuaBiet(ptkd).join(", ")}: chưa được nhập thật.`]);
  const bd = readCell(a["--bat-dau-so"] ?? "", "date!", dec);
  if (bd.e) throw new NhapLoi([`--bat-dau-so: ${bd.e}`]);
  let T = readTabs(dir, dec);
  const opt = { checkDate: ptkd && ptkd.den_ngay, batDau: bd.v, giaoDichThat: a.that };
  buildBook(T, opt);   // kiểm trên tab gốc trước, để báo lỗi đúng dòng
  let maps = null;
  if (che) ({ tabs: T, maps } = mask(T));
  const B = buildBook(T, { ...opt, daKiemTrung: true });
  const show = t => Object.entries(t).map(([k, v]) => `  ${k}: ${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`).join("\n");
  console.log(`Hợp lệ: ${T.App_KhachHang.length} khách, ${T.App_SanPham.length} sản phẩm, ${T.App_NoDauKy.length} nợ đầu kỳ, ${B.orders.length} đơn, ${T.App_ThuTien.length} dòng thu/cọc. Sổ bắt đầu ${dmy(bd.v)}.`);
  if (B.luuY.length) console.log(`LƯU Ý, xem lại ${B.luuY.length} dòng (không chặn):\n${B.luuY.map(x => "- " + x).join("\n")}`);
  if (ptkd) console.log(`Mô hình tính đến hết ${dmy(ptkd.den_ngay)}:\n${show(B.atCheck)}`);
  console.log(`Mô hình tính đến hết sổ:\n${show(B.final)}`);
  if (cmd === "sql") {
    const put = (f, s) => { fs.writeFileSync(f, s, { mode: 0o600 }); fs.chmodSync(f, 0o600); };
    put(outside(a["--ra"], "--ra"), buildSql(B, { real, ptkd }));
    if (maps && a["--bang-che"]) put(outside(a["--bang-che"], "--bang-che"), JSON.stringify(Object.fromEntries(Object.entries(maps).map(([k, m]) => [k, Object.fromEntries(m)])), null, 1));
    console.log(`Đã viết SQL (${real ? "NHẬP THẬT" : "chạy thử, luôn hủy"}${che ? ", đã che khách" : ", CÓ TÊN KHÁCH THẬT"}).`);
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) {
    if (!(e instanceof NhapLoi)) throw e;
    console.error(`DỪNG, ${e.list.length} lỗi:`); e.list.slice(0, 100).forEach(x => console.error("- " + x)); process.exit(1);
  }
}
