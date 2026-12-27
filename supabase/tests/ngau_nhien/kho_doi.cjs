// Kho thành phẩm bước 2 (22/12/2026): chạy cùng một chuỗi việc trên HAI cơ sở dữ liệu tạm, một KHÔNG KHO, một CÓ KHO (HH86_NN_KHO=1).
// Mọi câu trả lời (nợ, thu, cọc, lãi tháng, phiếu, lỗi bị từ chối) phải giống nhau, chỉ bỏ qua mã tự sinh và giờ ghi.
// Bên có kho: xen thao tác kho ngẫu nhiên, bật sản phẩm giữa chừng, đôi khi thay nút Đã giao bằng "giao thẳng từ xưởng".
// Công nợ NCC (22/12/2026): nhập, giao thẳng, trả xưởng, sửa giá lô, bỏ lần ghi, chuyển vay thành mua, trả tiền; nợ từng NCC so với mô hình (K7).
// Sau mỗi bước, số tồn và số từng dòng đơn đã xuất so với MÔ HÌNH ở dưới: đọc sự kiện từ đơn, xếp theo giờ, diễn lại từng việc.
"use strict";
const SKU = ["T-1", "T-2", "T-3"], CHU = "00000000-0000-0000-0000-00000000000a";
const bam = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const sach = s => s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "#").replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?([+-]\d\d(:\d\d)?|Z)?/g, "<giờ>");
// Bảng tải về không ghi thứ tự dòng: xếp lại từng mảng trước khi so, để chỉ còn khác nhau về nội dung.
const KHOA = /^[0-9a-f]{8}-[0-9a-f]{4}-/;
const theo = a => a.sort((x, y) => { x = JSON.stringify(x); y = JSON.stringify(y); return x < y ? -1 : x > y ? 1 : 0; });
const xep = x => typeof x === "string" ? sach(x) : Array.isArray(x) ? theo(x.map(xep)) : !x || typeof x !== "object" ? x
  : Object.keys(x).some(k => KHOA.test(k)) ? theo(Object.values(x).map(xep))      // khóa là mã tự sinh: chỉ so các giá trị
  // Dòng chia tiền: bỏ số thứ tự (id). Hủy đơn tạo hai khoản hàng hỏng cùng một giờ thì máy chủ chia theo mã tự sinh, hai bên có thể đổi chỗ hai dòng
  // (749 rồi 748, hoặc 748 rồi 749). Tiền từng dòng vẫn so đủ, tổng phải bằng nhau.
  // Dòng giá vốn: cũng bỏ số thứ tự. Lệnh bị kho từ chối làm bộ đếm bên có kho nhảy thêm một số (25/12/2026).
  : Object.fromEntries(Object.entries(x).filter(([k]) => k !== "nguon" && !(k === "id" && ("surcharge_part" in x && "receivable_id" in x || "unit_cost" in x))).map(([k, v]) => [k, xep(v)]).sort((a, b) => a[0] < b[0] ? -1 : 1));
const chuan = s => { if (!/^\s*[[{]/.test(s)) return sach(s); try { return JSON.stringify(xep(JSON.parse(s))); } catch (e) { return sach(s); } };
// Chỉ ra chỗ khác đầu tiên: đường dẫn trong JSON và phần tử chỉ có ở một bên.
function khac(s, t) {
  const di = (a, b, d) => { if (JSON.stringify(a) === JSON.stringify(b)) return null;
    if (Array.isArray(a) && Array.isArray(b)) { const A = a.map(x => JSON.stringify(x)), B = b.map(x => JSON.stringify(x)), m = A.filter(x => !B.includes(x)), n = B.filter(x => !A.includes(x)); return `${d}: chỉ không kho có ${String(m[0]).slice(0, 700)}; chỉ có kho có ${String(n[0]).slice(0, 700)}; ${a.length}/${b.length} phần tử`; }
    if (a && b && typeof a === "object" && typeof b === "object") for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const r = di(a[k], b[k], d + "." + k); if (r) return r; }
    return `${d}: ${JSON.stringify(a)} / ${JSON.stringify(b)}`; };
  try { return di(xep(JSON.parse(s)), xep(JSON.parse(t)), ""); } catch (e) { return `${sach(s).slice(0, 300)} / ${sach(t).slice(0, 300)}`; }
}
const loi = s => [...s.matchAll(/ERROR:\s+(.*)/g)].map(m => sach(m[1])).join("|");
const UU = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const DON = /update public\.orders set status = 'delivered' where id = '([0-9a-f-]{36})';/;

// Phần tính dòng "Sửa ghi sai" lấy nguyên từ app/js/app.js, để chuỗi ngẫu nhiên thử đúng mã app đang dùng.
const path = require("path"); require(path.join(__dirname, "../../../app/js/logic.js")); const LOGIC = globalThis.HH86Logic;
let MA = null;
function maApp(D) {
  if (!MA) { const s = require("fs").readFileSync(path.join(__dirname, "../../../app/js/app.js"), "utf8");
    const lay = n => { const m = s.match(new RegExp(`\\n  (?:const ${n} = [^\\n]*;\\n|function ${n}\\([^\\n]*\\}\\n|function ${n}\\([\\s\\S]*?\\n  \\}\\n)`)); if (!m) throw new Error("không thấy " + n + " trong app.js"); return m[0]; };
    MA = new Function("L", "productOf", "me", "t", "let of = {};" + ["fixRows", "fixRowOf", "fixAsk", "fixNccState", "fixDirect", "fixNccKey", "fixNccName", "fixCon", "fixQ3", "fixSources", "fixLech", "fixParts", "fixPartOf", "fixQtyOf", "fixFroms", "fixNewRows", "entryFixRows", "fixRowsOf"].map(lay).join("") + `
      // fixGroups: các ô khi dòng lấy từ hai nơi trở lên. dat: điền tấm như người dùng gõ (27/12/2026: app giữ số đã gõ trong of.fixVal, theo mã nơi lấy hàng).
      const fixGroups = (o, r) => { const gs = fixSources(o, r); return gs && gs.length > 1 ? gs : null; };
      const go = o => { const r = fixRowOf(o); of.fixVal = of.fixParts ? of.fixParts : of.fixQty === undefined ? {} : !r ? { new: of.fixQty } : fixGroups(o, r) ? {} : { [fixParts(o, r)[0].key]: of.fixQty };
        if (of.fixQty !== undefined && fixQtyOf(o) !== String(L.qty3(of.fixQty))) throw new Error("tấm ra " + fixQtyOf(o) + ", người dùng gõ " + of.fixQty); };
      return { fixRows, fixSources, fixLech, fixGroups, fixFroms, entryFixRows: (o, x) => { go(o); return entryFixRows(o, x); }, dat: x => { of = Object.assign({ fixVal: {} }, x); } };`); }
  return MA(LOGIC, sku => D.products.find(p => p.sku === sku) || { sku, name: sku, unit: "kg" }, { role: "owner" }, k => k);
}

// Gắn một phiên không kho (pg) với một phiên có kho (k): lệnh nào cũng gửi cả hai, so câu trả lời.
function noi(pg, k, so) {
  const goc = pg.run.bind(pg);
  pg.run = async sql => {
    // Bộ sinh chỉ dùng "giao không thành"; ở đây đổi một phần sang "hàng chưa đi", giống nhau cho cả hai bên.
    sql = sql.replace(/(hh86_ghi_huy_giao\('([0-9a-f-]{36})'.*?)'failed_delivery'/g, (m, a, id) => bam(id) % 3 === 0 ? a + "'before_delivery'" : m);
    let sk = sql, thang = false; const m = sql.match(DON);
    if (m && sql.includes(CHU) && so.bat && !sql.includes("/*haixuong") && (bam(m[1]) % 2 === 0 || sql.includes("/*thang*/"))) { thang = true; so.thang++; so.nccDon[m[1]] = so.ncc[bam(m[1] + "c") % 4] || null;
      // Giao thẳng một phần các dòng có theo dõi kho (22/12/2026, Codex mục 2, 3: đủ cảnh cùng sản phẩm vừa lấy kho vừa giao thẳng, và đơn có sản phẩm
      // chưa bật kho). Dòng đầu hoặc dòng cuối trước, tùy đơn. Không dòng nào theo dõi kho thì là nút Đã giao như thường.
      sk = sql.replace(DON, `select case when exists (select 1 from public.order_lines l join public.stock_products p on p.sku = l.sku where l.order_id = '${m[1]}' and l.removed_at is null) then public.hh86_kho_giao_thang(gen_random_uuid(), '${m[1]}', (select jsonb_agg(jsonb_build_object('line_id', x.id, 'cost', 55000, 'supplier_id', ${so.ncc[bam(m[1] + "c") % 4] ? `'${so.ncc[bam(m[1] + "c") % 4]}'` : "null"})) from (select l.id from public.order_lines l where l.order_id = '${m[1]}' and l.removed_at is null and l.sku in (select sku from public.stock_products) order by l.id${bam(m[1] + "h") % 2 ? " desc" : ""} limit ${sql.includes("/*thang*/") ? 1 : 1 + bam(m[1] + "n") % 3}) x), thu.thay('${m[1]}'), 'Giả') end;\n${m[0].replace(/;$/, " and status <> 'delivered';")}`); }
    // Hai xưởng giao thẳng một đơn, mỗi dòng một xưởng (kịch bản hai xưởng).
    const hx = sql.match(/\/\*haixuong ([0-9a-f-]{36}) ([0-9a-f-]{36})\*\//);
    if (hx && m) { thang = true; so.thang++; const l2 = [hx[1], hx[2]], doi = bam(m[1] + "x") % 2; l2.forEach((l, i) => { so.nccDong[l] = so.ncc[1 + (i + doi) % 2]; });
      sk = sql.replace(DON, `select public.hh86_kho_giao_thang(gen_random_uuid(), '${m[1]}', '${JSON.stringify(l2.map(l => ({ line_id: l, cost: 55000, supplier_id: so.nccDong[l] })))}'::jsonb, thu.thay('${m[1]}'), 'Giả');`); }
    // Hàng ghi thêm lấy từ đâu (25/12/2026). Kịch bản ghi nguồn trong dấu /*nguon*/…/**/: bên không kho bỏ đi. Bộ sinh chung không biết nguồn: chỉ thêm mà không bớt
    // thì điền như app (dòng giao thẳng: xưởng của dòng đó; dòng khác của đơn có hàng giao thẳng: kho; đơn thường: không gửi).
    sql = sql.replace(/\/\*nguon\*\/.*?\/\*\*\//g, "");
    sk = sk.replace(UU, u => so.ma.get(u) || u);
    const dc = /order_adjustments/.test(sk) && /insert into|update/.test(sk);
    if (dc && !sk.includes("/*nguon*/")) for (const x of [...sk.matchAll(/insert into public\.order_adjustments \(([^)]*)\) values ([^;]*);/g)].reverse()) {
      if (!x[2].includes("'entry_fix'") || /'entry_fix', [^,]+, [^,]+, -/.test(x[2])) continue;
      const cot = x[1].split(", ").indexOf("order_line_id"), line = [...x[2].matchAll(UU)][cot][0];
      const ng = await k.json(`select to_json(case when exists (select 1 from public.stock_lots d where d.order_line_id = l.id and d.delivery_no = n) then 'xuong' when exists (select 1 from public.stock_lots d join public.order_lines y on y.id = d.order_line_id where y.order_id = l.order_id and d.delivery_no = n) then 'kho' else '' end) from public.order_lines l cross join lateral private.stock_delivery_no(l.order_id) n where l.id = '${line}'`);
      if (ng) sk = sk.slice(0, x.index) + x[0].replace(") values", ", nguon) values").replace(/\);$/, `, '${ng}');`) + sk.slice(x.index + x[0].length);
    }
    // Hàng khách trả đã trả tiếp cho xưởng (chủ DUYỆT 23/12/2026): kho không cho bỏ dòng hàng về, không cho hủy vì hàng chưa đi. Hỏi bên có kho trước; bị chặn thì
    // làm như chủ: bỏ các lần trả xưởng rồi làm lại, khi đó phải được. Lần trả xưởng không bỏ được nữa (đã đếm kho) thì cả hai bên đều không làm.
    let kb = null;
    // So từng lô ngay trước và ngay sau lệnh đưa về (27/12/2026): việc kho xen giữa hai bước của kịch bản không lẫn vào. Phải chụp TRƯỚC chỗ chạy bên có kho ngay dưới;
    // chụp sau chỗ đó thì trước và sau luôn giống nhau, không kiểm được gì (sửa khi gộp nhánh 27/12/2026).
    const chup = so.kho.chup && sql.includes("'undo_delivery'") && sql.includes(so.kho.chup.o) ? so.kho.chup : null, chupTruoc = async () => { if (chup) { chup.truoc = await so.kho.tungLo(); chup.lay = await so.kho.donLay(chup.o); } }; await chupTruoc();
    if (/void_reason = |hh86_ghi_huy_giao/.test(sql)) {
      kb = await k.run(sk);
      if (/HH86_STOCK_GOODS_SENT/.test(kb.err)) { so.kho.ghi("CHẠM chốt hàng đã trả xưởng, " + (/void_reason = /.test(sql) ? "bỏ dòng hàng về" : "hủy đơn"), { ok: true }); const con = await so.kho.boTraXuong(); await chupTruoc(); kb = await k.run(sk);
        if (/HH86_STOCK_GOODS_SENT/.test(kb.err)) { if (!con) so.lech.push("không còn lần trả xưởng nào mà vẫn bị chặn · " + sach(sk).slice(-300)); so.kho.ghi("chốt hàng đã trả xưởng: lần trả xưởng không bỏ được nữa, giữ nguyên", { ok: true }); return kb; }
        so.kho.ghi("chốt hàng đã trả xưởng: bỏ lần trả xưởng rồi làm lại được", { ok: true }); }
    }
    // Dòng đã có phần lấy từ kho mà lệnh không nói phần nào: máy chủ có kho từ chối, chủ phải vào Sửa ghi sai chọn nguồn. Khi đó cả hai bên đều không làm.
    else if (dc && so.nguon) {
      kb = await k.run(sk);
      if (/HH86_STOCK_SOURCE/.test(kb.err)) { const ds = (sk.match(UU) || []).map(u => `'${u}'`).join(", ");
        if (!Number(await k.json(`select count(*) from public.order_adjustments a where a.nguon = 'kho' and a.order_line_id in (select id from public.order_lines where id in (${ds}) union select order_line_id from public.order_adjustments where id in (${ds}))`))) so.lech.push("từ chối vì nguồn hàng mà dòng đơn không có phần lấy từ kho · " + sach(sk).slice(-300));
        so.kho.ghi("dòng có phần lấy từ kho: lệnh không nói nguồn", { ok: false }); return kb; }
    }
    const [a, b] = kb ? [await goc(sql), kb] : await Promise.all([goc(sql), k.run(sk)]); so.lenh++;
    if (chup) chup.sau = await so.kho.tungLo();
    const ea = loi(a.err), eb = loi(b.err);
    // Giao thẳng một đơn đang giao rồi: nút Đã giao không làm gì, giao thẳng thì từ chối. Từ chối nhầm thì trạng thái đơn sẽ lệch ở bước sau.
    if (ea !== eb && !(thang && /HH86_STOCK_ORDER/.test(eb))) so.lech.push(`lỗi khác nhau: không kho [${ea}], có kho [${eb}] · ${sach(sk).slice(-300)}`);
    else if (!thang && chuan(a.out) !== chuan(b.out)) so.lech.push(`trả lời khác nhau: ${khac(a.out, b.out)} · ${sach(sql).slice(0, 160)}`);
    // Mã do máy chủ tự sinh (ví dụ khoản nợ) khác nhau ở hai bên: ghi lại từng cặp để lệnh sau gọi đúng dòng. Chỉ ghép khi hai câu trả lời
    // giống nhau cả thứ tự, và chỉ những mã có ở một bên (mã do bài thử đặt thì hai bên giống nhau, không bao giờ đổi).
    else if (!thang && sach(a.out) === sach(b.out)) { const x = a.out.match(UU) || [], y = b.out.match(UU) || [], X = new Set(x), Y = new Set(y); x.forEach((u, i) => { if (!Y.has(u) && !X.has(y[i])) so.ma.set(u, y[i]); }); }
    return a;
  };
}

// Bộ thử tự lùi ngày bắt đầu bằng cách sửa thẳng: sửa cả nhật ký cho khớp (25/12/2026), không thì tự kiểm mỗi đêm báo đúng là có người sửa sổ.
const nhatKy = (b, khoa = 'id') => `update public.audit_log h set new_data = to_jsonb(r) from public.${b} r where h.table_name = '${b}' and h.row_key = r.${khoa}::text and h.new_data <> to_jsonb(r);`;
class Kho {
  constructor(k, so) { this.k = k; this.so = so; so.kho = this; this.dem = {}; }
// Đăng nhập là chủ chỉ trong một giao dịch, để không đổi người đang đăng nhập của phiên (chuỗi sau tạo khách với đúng người như bên không kho).
  // Nghi trùng (26/12/2026): như app, hỏi rồi bấm Vẫn ghi, cùng mã.
  async goi(s) { const r = await this.goi1(s); if (!/HH86_NGHI_TRUNG/.test(r.err)) return r; this.ghi("nghi trùng, vẫn ghi", { ok: true }); return this.goi1(s.replace(/\)$/, ", p_dup_ok => true)")); }
  async goi1(s) { const r = await this.k.run(`begin; select set_config('request.jwt.claim.sub', '${CHU}', true); set local role authenticated;\nselect ${s};\ncommit;`); return { ok: !/ERROR/.test(r.err), err: loi(r.err) }; }
  // Mỗi chuỗi bắt đầu với kho trống (xóa thẳng trên cơ sở dữ liệu TẠM), chưa bật sản phẩm nào.
  async dau(R) { this.R = R; this.ton = {}; this.base = {}; this.nhap = {}; this.so.bat = false; this.so.nguon = false; this.boThang = []; this.chup = null; this.nhieu = R() < 0.6;
    await this.k.run(`set session_replication_role = replica; delete from public.supplier_moves; delete from public.supplier_items; delete from public.stock_reviews; delete from public.stock_moves; delete from public.stock_lot_costs; delete from public.stock_lots; delete from public.stock_products; delete from public.suppliers;
      delete from public.audit_log where table_name in ('suppliers', 'supplier_moves', 'supplier_items', 'stock_products', 'stock_lots', 'stock_lot_costs', 'stock_moves', 'stock_reviews'); set session_replication_role = origin;`);
    // Ba NCC: hai NCC thường, NCC thứ ba bắt đầu từ ngày mai (mọi lô nhập đều thuộc "trước ngày bắt đầu"). Số 0: không chọn NCC.
    this.lo = {}; this.nccOp = []; this.vay = []; this.tien = {}; this.so.ncc = [null]; this.so.nccDon = {}; this.so.nccDong = {}; this.tiep = null;
    for (const i of [1, 2, 3]) { const no = [0, 250000, -90000][i - 1], r = await this.goi(`public.hh86_ncc_them('00000000-0000-0000-0000-0000000001a${i}', 'Xưởng ${i}', null, private.vn_today(), ${no}, 'giả')`); if (!r.ok) throw new Error(r.err);
      const id = await this.k.json(`select to_json(id) from public.suppliers where name = 'Xưởng ${i}'`); this.so.ncc.push(id); this.tien[id] = no; }
    await this.k.run(`set session_replication_role = replica; update public.suppliers set started_on = started_on + 1 where name = 'Xưởng 3';
      update public.supplier_moves set moved_on = moved_on + 1 where kind = 'opening' and supplier_id = (select id from public.suppliers where name = 'Xưởng 3'); ${nhatKy('suppliers')} ${nhatKy('supplier_moves')} set session_replication_role = origin;`); }
  // Chủ điền (hoặc sửa) giá phần hàng xưởng giao nhầm sang sản phẩm chưa theo dõi kho.
  async dienGia() { const i = await this.k.json(`select coalesce((select to_json(id) from public.supplier_items where root_id is null order by random() limit 1), 'null')`); if (!i) return;
    const r = await this.goi(`public.hh86_ncc_gia(gen_random_uuid(), ${i}, ${this.R() < 0.15 ? 0 : this.I(1, 9) * 11111}, 'giả')`); this.ghi("điền giá hàng giao nhầm", r); if (!r.ok) throw new Error(r.err); }
  // Một việc với NCC. lo[mã lô] = { ncc, nhan (số đã nhận), tra: { ncc: số đã trả } }; lô giao thẳng thì số nhận tính ở mo().
  async viecNcc() {
    const x = this.R(), N = this.so.ncc, op = await this.k.json("select to_json(gen_random_uuid())"), q = this.I(1, 6), ncc = N[this.I(1, 3)], c = this.I(1, 9) * 11111, L = s => (this.lo[s] = this.lo[s] || { nhan: 0, tra: {} });
    if (x < 0.25) { const k = ["payment", "refund", "goods", "adjust"][this.I(0, 3)], a = k === "adjust" && this.R() < 0.5 ? -c : c; if (ncc === N[3]) return;
      const r = await this.goi(`public.hh86_ncc_ghi('${op}', '${ncc}', '${k}', ${a}, null, ${k === "payment" || k === "refund" ? "'cash'" : "null"}, 'giả', true, ${k === "payment" ? `(select coalesce(sum(amount), 0)::bigint from public.supplier_moves where supplier_id = '${ncc}')` : "null"})`); this.ghi("NCC " + k, r); if (!r.ok) throw new Error(r.err);
      this.tien[ncc] += k === "payment" ? -a : a; if (this.R() < 0.3) { const b = await this.goi(`public.hh86_ncc_bo(gen_random_uuid(), (select id from public.supplier_moves where op_id = '${op}'), 'giả')`); this.ghi("NCC bỏ dòng", b); if (!b.ok) throw new Error(b.err); this.tien[ncc] -= k === "payment" ? -a : a; } }
    else if (x < 0.5) { const l = await this.k.json(`select coalesce((select to_json(id) from public.stock_lots order by random() limit 1), 'null')`); if (!l) return;
      const r = await this.goi(`public.hh86_kho_sua_gia_lo('${op}', '${l}', ${c}, 'giả')`); this.ghi("sửa giá lô", r); if (!r.ok) throw new Error(r.err); }
    else if (x < 0.65) { const s = SKU[this.I(0, 2)]; if (this.base[s] === undefined) return; const r = await this.goi(`public.hh86_kho_vay('${op}', '${s}', ${q}, 'Quán giả')`); this.ghi("vay", r); if (!r.ok) { if (!/HH86_STOCK/.test(r.err)) throw new Error(r.err); return; }
      this.base[s] += q; const l = await this.k.json(`select to_json(lot_id) from public.stock_moves where op_id = '${op}' and kind = 'borrow_in' limit 1`); this.vay.push({ l, s, no: q }); }
    else if (x < 0.82) { const v = this.vay[this.I(0, this.vay.length - 1)]; if (!v) return;
      if (this.R() < 0.3) { const r = await this.goi(`public.hh86_kho_tra_vay('${op}', '${v.l}', 1)`); this.ghi("trả hàng vay", r); if (r.ok) { v.no -= 1; this.base[v.s] -= 1; if (v.no < 0) throw new Error("trả vay quá số nợ"); this.ton[v.s] = Number(await this.k.json(`select private.stock_balance('${v.s}')`)); } else if (!/HH86_STOCK/.test(r.err)) throw new Error(r.err); return; }
      const r = await this.goi(`public.hh86_kho_chuyen_mua('${op}', '${v.l}', '${ncc}', ${c}, thu.con('${v.l}'))`); this.ghi("chuyển vay thành mua", r); if (r.ok !== v.no > 0) throw new Error("chuyển mua: " + r.err);
      if (r.ok) { const z = L(v.l), n = v.no; (z.mua = z.mua || {})[ncc] = (z.mua[ncc] || 0) + n; v.no = 0; this.nccOp.push({ op, bo: () => { z.mua[ncc] -= n; v.no += n; } }); } }
    else { const i = this.I(0, this.nccOp.length - 1), y = this.nccOp[i]; if (!y) return; const r = await this.goi(`public.hh86_kho_bo('${op}', '${y.op}', 'giả')`); this.ghi("bỏ lần ghi kho", r);
      if (r.ok) { this.nccOp.splice(i, 1); y.bo(); } else if (!/HH86_STOCK/.test(r.err)) throw new Error(r.err); }
    for (const z of SKU) if (this.base[z] !== undefined) this.ton[z] = Number(await this.k.json(`select private.stock_balance('${z}')`)); }
  // Bỏ mọi lần trả xưởng còn hiệu lực. Trả về số lần không bỏ được.
  async boTraXuong() { let con = 0;
    for (const y of this.nccOp.filter(y => y.tra)) { const r = await this.goi(`public.hh86_kho_bo(gen_random_uuid(), '${y.op}', 'giả')`); this.ghi("bỏ trả xưởng để bỏ hàng về", r);
      if (r.ok) { this.nccOp.splice(this.nccOp.indexOf(y), 1); y.bo(); } else if (/HH86_STOCK/.test(r.err)) con++; else throw new Error(r.err); }
    for (const z of SKU) if (this.base[z] !== undefined) this.ton[z] = Number(await this.k.json(`select private.stock_balance('${z}')`));
    return con; }
  I(a, b) { return a + Math.floor(this.R() * (b - a + 1)); }
  ghi(v, r) { const k = v + (r.ok ? "" : " bị chặn"); this.dem[k] = (this.dem[k] || 0) + 1; }
  async tungLo() { return this.k.json(`select coalesce(json_object_agg(k, q), '{}') from (select sku || '|' || coalesce(lot_id::text, 'chua') k, sum(qty)::float8 q from public.stock_moves group by 1 having sum(qty) <> 0) x`); }
  async donLay(oid) { return this.k.json(`select coalesce(json_object_agg(k, q), '{}') from (select m.sku || '|' || coalesce(m.lot_id::text, 'chua') k, -sum(m.qty)::float8 q from public.stock_moves m where coalesce(m.for_op, m.op_id) in (select x.op_id from public.stock_moves x join public.order_lines l on l.id = x.order_line_id where l.order_id = '${oid}' and x.for_op is null) group by 1 having sum(m.qty) <> 0) z`); }
  async docTon(z) { this.ton[z] = Number(await this.k.json(`select private.stock_balance('${z}')`)); }
  // Chủ DUYỆT 23/12/2026: hàng khách trả về một lô, trả tiếp cho xưởng, rồi bỏ dòng hàng về hoặc hủy đơn vì hàng chưa đi. Nửa số lần là đơn giao trước khi bật
  // kho (hàng về thành lô riêng); nửa còn lại hàng về đúng lô xưởng vừa giao, lô đó vừa bán hết.
  async kbTraTiep(s, queue, wrap) {
    // Ngày giao lùi chỉ máy chủ nhập được (người dùng bấm Đã giao thì luôn là hôm nay), nên bước đó chạy không có người đăng nhập.
    const cu = this.R() < 0.5, tra = this.I(1, 2); let o, g;
    if (!cu) { await this.docTon(s); if (this.ton[s] > 0) { const r = await this.goi(`public.hh86_kho_xuat_khac(gen_random_uuid(), 'gift', '${s}', ${this.ton[s]}, 'giả')`); if (!r.ok) throw new Error(r.err); this.base[s] -= this.ton[s]; await this.docTon(s); }
      const q = 3 + Math.max(0, -this.ton[s]), nc = this.so.ncc[this.I(1, 2)], id = await this.k.json("select to_json(gen_random_uuid())"), r = await this.goi(`public.hh86_kho_nhap_lo('${id}', '${s}', ${q}, 70000, null, null, null, '${nc}')`); if (!r.ok) { if (/HH86_STOCK_DATE/.test(r.err)) return; throw new Error(r.err); }   // sản phẩm theo dõi từ ngày mai: chưa nhập được
      this.base[s] += q; await this.docTon(s); const z = this.lo[await this.k.json(`select to_json(lot_id) from public.stock_moves where op_id = '${id}' and kind = 'purchase' limit 1`)] = { ncc: nc, nhan: q, tra: {} }; this.nccOp.push({ op: id, bo: () => { this.base[s] -= q; z.nhan = 0; } }); }
    queue.push(k => { o = `kr${k}`; return { t: "kho_tra_tiep_don", role: "owner", desc: `Chủ (kịch bản kho): đơn ${o} 3 kg ${s}${cu ? ", giao 3 ngày trước" : ""}`, sql: wrap("owner", `insert into public.orders (id, customer_id, delivery_on, shipping_payer) values ('{{${o}}}', '{{C}}', private.vn_today()${cu ? " - 3" : ""}, 'unknown');
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values ('{{${o}l1}}', '{{${o}}}', '${s}', 'kg', 3, 90000, 'manual');
update public.orders set status = 'confirmed' where id = '{{${o}}}';\n${cu ? "reset role;\nselect set_config('request.jwt.claim.sub', '', false);\n" : ""}update public.orders set ${cu ? "delivery_on = private.vn_today() - 3, status = 'delivered'" : "status = 'delivered', delivery_on = private.vn_today()"} where id = '{{${o}}}';`) }; });
    queue.push(k => { g = `kg${k}`; return { t: "kho_tra_tiep_ve", role: "owner", desc: `Chủ (kịch bản kho): khách trả ${tra} kg của ${o}, bán lại được (${g})`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason_code, reason, status) values ('{{${g}a}}', '{{${o}l1}}', 'return', ${-tra}, 'other', 'Giả', 'approved');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values ('{{${g}}}', '{{${o}}}', '{{${o}l1}}', '{{${g}a}}', ${tra}, 'resell');`) }; });
    this.tiep = async (st, env, queue, wrap) => {
      const l = await this.k.json(`select coalesce((select json_build_object('id', l.id, 'n', l.supplier_id, 'src', l.source, 'q', sum(m.qty)) from public.stock_moves m join public.stock_lots l on l.id = m.lot_id where m.source_id = '${env.id(g)}' and m.kind = 'sale_return' and m.qty > 0 group by l.id limit 1), '{}')`);
      if (!l.id) { this.ghi("kịch bản trả tiếp: hàng không về lô nào", { ok: true }); return false; }
      // Lô vay, lô chuyển loại không trả xưởng được (HH86_STOCK_LOT): không phải cảnh cần thử.
      if (!["opening", "purchase", "direct", "order_return"].includes(l.src)) { this.ghi("kịch bản trả tiếp: lô không trả xưởng được", { ok: true }); return false; }
      const chon = l.n ? null : this.so.ncc[this.I(0, 3)], nc = l.n || chon, q = Number(l.q), id = await this.k.json("select to_json(gen_random_uuid())"), r = await this.goi(`public.hh86_kho_tra_xuong('${id}', '${l.id}', ${q}, 'giả', ${chon ? `'${chon}'` : "null"})`); this.ghi(`kịch bản trả tiếp (${l.src === "order_return" ? "lô riêng" : "lô xưởng"})`, r);
      if (r.ok) { this.base[s] -= q; await this.docTon(s); const z = this.lo[l.id] = this.lo[l.id] || { nhan: 0, tra: {} }; if (nc) z.tra[nc] = (z.tra[nc] || 0) + q; this.nccOp.push({ op: id, tra: true, bo: () => { this.base[s] += q; if (nc) z.tra[nc] -= q; } }); }
      else if (!/HH86_STOCK_LOT_(USED|RECEIVED)/.test(r.err)) throw new Error(r.err);
      const bo = this.R() < 0.65;
      queue.push(k => bo ? { t: "kho_bo_hang_ve", role: "owner", desc: `Chủ (kịch bản kho): bỏ dòng hàng hoàn về ${g}`, sql: wrap("owner", `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{${g}}}';`) }
        : { t: "kho_huy_chua_di", role: "owner", desc: `Chủ (kịch bản kho): hủy đơn ${o}, hàng chưa đi`, sql: wrap("owner", `select public.hh86_ghi_huy_giao('{{v${k}}}', '{{${o}}}', 'cancel_order', 'Giả', 'late', 'before_delivery', 'approved', null);`) });
      return true; };
  }
  // Chủ DUYỆT 23/12/2026: đơn hai dòng do hai xưởng giao thẳng, cùng giao nhầm 1 kg sang một sản phẩm khác nên hồ sơ gộp một dòng; Sửa ghi sai theo từng xưởng.
  // Các dòng gửi đi do ĐÚNG mã trong app/js/app.js tính ra. Sau đó số mỗi xưởng đã giao (đọc từ máy chủ) phải bằng số chủ nhập cho xưởng đó.
  async kbHaiXuong(s, queue, wrap) {
    const la = SKU.filter(z => z !== s), b = la[this.I(0, la.length - 1)]; let o, ids; const ck = this.R() < 0.7 ? this.I(1, 200000) : 0;   // chiết khấu cả đơn (bật 24/12/2026, sau khi sửa lỗi 1 theo cách 1)
    queue.push(k => { o = `kx${k}`; return { t: "kho_hai_xuong", role: "owner", desc: `Chủ (kịch bản kho): đơn ${o} hai dòng ${s}, hai xưởng giao thẳng, chiết khấu ${ck}`, sql: wrap("owner", `/*haixuong {{${o}l1}} {{${o}l2}}*/ insert into public.orders (id, customer_id, delivery_on, shipping_payer, discount_total) values ('{{${o}}}', '{{C}}', private.vn_today(), 'unknown', ${ck});
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values ('{{${o}l1}}', '{{${o}}}', '${s}', 'kg', 3, 90000, 'manual'), ('{{${o}l2}}', '{{${o}}}', '${s}', 'kg', 3, 95000, 'manual');
update public.orders set status = 'confirmed' where id = '{{${o}}}';\nupdate public.orders set status = 'delivered' where id = '{{${o}}}';`) }; });
    for (const i of [1, 2]) queue.push(k => ({ t: "kho_giao_nham", role: "owner", desc: `Chủ (kịch bản kho): giao nhầm 1 ở dòng ${o}l${i} sang ${b}`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('{{kn${k}x0}}', '{{${o}l${i}}}', 'wrong_item', null, null, -1, 'Giả', 'approved'), ('{{kn${k}x1}}', '{{${o}l${i}}}', 'wrong_item', '${b}', 45000, 1, 'Giả', 'approved');`) }));
    // Mỗi vòng một lần Sửa ghi sai, tối đa 4 vòng liền nhau (Codex 7fe4cc7 mục 1, 2; 24/12/2026): chuyển kg qua lại, một xưởng về 0 rồi sửa tiếp.
    let hang = { sku: b, gia: 45000 }, truocXuong = null; const vong = n => async (st, env, queue, wrap) => {
      const oid = env.id(o); ids = [env.id(o + "l1"), env.id(o + "l2")];
      const raw = await this.app.json(`select x from (select set_config('request.jwt.claim.sub', '${CHU}', true)) c cross join lateral nn.xuat() x`), D = LOGIC.buildModel(raw, raw.today), don = D.customers.flatMap(c => c.orders).find(x => x.id === oid);
      const xuong = await this.k.json(`select coalesce(json_agg(x), '[]') from (select set_config('request.jwt.claim.sub', '${CHU}', true)) c cross join lateral public.hh86_kho_dong_xuong('${oid}') x`);
      const A = maApp(D), r = don && A.fixRows(don).find(x => x.sku === hang.sku && x.price === hang.gia && ids.some(i => (x.fix[i] || 0) > 0));
      if (!r || xuong.length !== 2 || (!n && !ids.every(i => r.fix[i] > 0))) { this.ghi("kịch bản hai xưởng: " + (n ? "hết hàng để sửa tiếp" : "không dựng được"), { ok: true }); return false; }
      this.lechNguon(A, don, xuong, o); const hien0 = this.dongHien(A, don);
      const co = {}; xuong.forEach(x => { co[x.supplier_id] = (co[x.supplier_id] || 0) + (r.sources[x.order_line_id] || 0); }); const ten = Object.keys(co), con = ten.filter(k => co[k] > 0);
      A.dat({ fixKey: r.key, fixSku: r.sku, fixPrice: String(r.price), fixParts: null, xuong: { rows: xuong } });
      const gs = A.fixGroups(don, r); if (con.length > 1 ? !gs || gs.length !== 2 : gs) { this.so.lech.push(`app tách dòng gộp của hai xưởng sai (${JSON.stringify([co, gs])})`); return false; }
      const chuyen = con.length > 1 && this.R() < 0.5, ba = SKU.find(z => z !== s && z !== b), y = chuyen ? 0.5 : this.R(), sku = y < 0.1 ? ba : r.sku, gia = y > 0.7 ? (r.price === 47000 ? 45000 : 47000) : r.price, muon = Object.fromEntries(ten.map(k => [k, 0]));
      if (chuyen) { const [k1, k2] = this.R() < 0.5 ? ten : ten.slice().reverse(); muon[k1] = this.R() < 0.35 ? 0 : this.I(0, r.qty * 2) / 2; muon[k2] = r.qty - muon[k1];
        // Lần trước đã chuyển sang một xưởng thì thường chuyển ngược lại, để lượt nào cũng gặp ca này (26/12/2026: một lượt 252 chuỗi không gặp lần nào).
        if (truocXuong && co[truocXuong] > 0 && this.R() < 0.6) { const kia = ten.find(k => k !== truocXuong); muon[truocXuong] = this.I(0, Math.ceil(co[truocXuong] * 2) - 1) / 2; muon[kia] = r.qty - muon[truocXuong]; } }
      else if (con.length > 1) ten.forEach(k => { muon[k] = this.I(0, 4) / 2; }); else muon[con[0]] = this.I(1, r.qty * 2 + 3) / 2;
      const tong = ten.reduce((p, k) => p + muon[k], 0);
      A.dat({ fixKey: r.key, fixSku: sku, fixPrice: String(gia), fixQty: String(tong), fixParts: gs ? Object.fromEntries(ten.map(k => [k, String(muon[k])])) : null, xuong: { rows: xuong } });
      const rows = A.entryFixRows(don, {}); if (!rows) { this.ghi("kịch bản hai xưởng: số như cũ", { ok: true }); if (n < 3) { this.tiep = vong(n + 1); } return false; }
      const tok = i => `{{${o}l${ids.indexOf(i) + 1}}}`, truoc = await this.daGiao(oid), tien = () => this.k.json(`select coalesce(sum(a.goods_change), 0) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = '${oid}' and a.status = 'approved'`), tien0 = await tien(), cu = hang; let kt;
      queue.push(k => { kt = `kt${k}`; return { t: "kho_sua_tung_xuong", role: "owner", lo: true, pv: rows.map((x, i) => ({ id: `${kt}x${i}`, line: tok(x.order_line_id).slice(2, -2), kind: x.kind, sku: x.sku, price: x.unit_price, qty: x.qty_change })), desc: `Chủ (kịch bản kho): sửa ghi sai ${o} lần ${n + 1}, từng xưởng ${JSON.stringify(Object.values(co))} thành ${JSON.stringify(Object.values(muon))}, ${r.sku} sang ${sku} giá ${gia}`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status/*nguon*/, nguon/**/) values ${rows.map((x, i) => `('{{${kt}x${i}}}', '${tok(x.order_line_id)}', '${x.kind}', '${x.sku}', ${x.unit_price}, ${x.qty_change}, 'Giả', 'approved'/*nguon*/, '${x.nguon}'/**/)`).join(", ")};`) }; });
      this.tiep = async (st, env) => {
        const cham = ["CHẠM tách kg từng xưởng"]; if (chuyen) cham.push(truocXuong && truocXuong !== (muon[ten[0]] > co[ten[0]] ? ten[0] : ten[1]) ? "CHẠM chuyển kg ngược lại giữa hai xưởng" : "chuyển kg giữa hai xưởng");
        if (con.length === 1 && tong > r.qty) cham.push("CHẠM một xưởng về 0 rồi thêm kg");
        if (!await this.k.json(`select count(*) from public.order_adjustments where id = '${env.id(kt + "x0")}'`)) { cham.forEach(c => this.ghi(c, { ok: false })); return false; }
        await this.kiemDong(oid, hien0, [[r.sku, r.price, -r.qty], [sku, gia, tong]], `${o} lần ${n + 1}`);
        const sau = await this.daGiao(oid), so = (m, k, z) => m[k + "|" + z] || 0; cham.forEach(c => this.ghi(c, { ok: true }));
        for (const k of ten) for (const z of SKU) { const cho = so(truoc, k, z) + (z === cu.sku ? -co[k] : 0) + (z === sku ? muon[k] : 0), ra = so(sau, k, z); if (Math.abs(ra - cho) > 1e-9) this.so.lech.push(`xưởng ${this.so.ncc.indexOf(k)}, ${z}: chủ nhập ra ${cho} kg, máy chủ ghi ${ra} kg`); }
        // Chỉ chuyển kg thì tiền khách không đổi, kể cả đơn có chiết khấu (Codex 7fe4cc7 mục 1, sửa theo cách 1).
        if (chuyen) { if (await tien() !== tien0) this.so.lech.push(`chuyển kg giữa hai xưởng mà tiền khách đổi từ ${tien0} thành ${await tien()}`); if (ck) this.ghi("CHẠM chuyển kg ở đơn có chiết khấu", { ok: true }); }
        if (chuyen) truocXuong = muon[ten[0]] > co[ten[0]] ? ten[0] : ten[1];
        hang = { sku, gia }; if (n < 3 && this.R() < 0.85) this.tiep = vong(n + 1);
        return false; };
      return true; };
    this.tiep = vong(0);
  }
  // Antigravity soát 6d8caa8 mục A3 (25/12/2026): "Thêm sản phẩm quên ghi" trên đơn toàn hàng giao thẳng (hai xưởng) hoặc đơn lẫn kho và xưởng, rồi sửa lại từng nơi,
  // khách trả hàng. Dòng gửi đi do đúng mã trong app/js/app.js tính ra. Sau mỗi lần: số từng xưởng đã giao và số kho đã xuất cho đơn phải đổi đúng bằng số chủ nhập cho nơi đó.
  async kbQuenGhi(s, queue, wrap, gop = false) {
    const lan = this.R() < (gop ? 0.3 : 0.5), GIA = gop ? [100000, 120000] : [90000, 90000], ep = gop && this.R() < 0.7; let o;   // ep: bốn bước đầu đi đúng thứ tự gộp giá, bớt, thêm ở giá khác, sửa dòng còn lại
    queue.push(k => { o = `kq${k}`; return { t: "kho_quen_ghi_don", role: "owner", desc: `Chủ (kịch bản kho): đơn ${o} hai dòng ${s}, ${lan ? "một dòng giao thẳng, một dòng lấy kho" : "hai xưởng giao thẳng"}`, sql: wrap("owner", `${lan ? "/*thang*/" : `/*haixuong {{${o}l1}} {{${o}l2}}*/`} insert into public.orders (id, customer_id, delivery_on, shipping_payer) values ('{{${o}}}', '{{C}}', private.vn_today(), 'unknown');
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values ('{{${o}l1}}', '{{${o}}}', '${s}', 'kg', ${gop ? 5 : 2}, ${GIA[0]}, 'manual'), ('{{${o}l2}}', '{{${o}}}', '${s}', 'kg', ${gop ? 2 : 3}, ${GIA[1]}, 'manual');
update public.orders set status = 'confirmed' where id = '{{${o}}}';\nupdate public.orders set status = 'delivered' where id = '{{${o}}}';`) }; });
    const vong = n => async (st, env, queue, wrap) => {
      const oid = env.id(o), ids = [env.id(o + "l1"), env.id(o + "l2")], tok = i => `{{${o}l${ids.indexOf(i) + 1}}}`;
      const { don, xuong, A } = await this.moDon(oid);
      if (!don || don.status !== "delivered" || !xuong.length) { this.ghi("kịch bản quên ghi: không dựng được", { ok: true }); return false; }
      this.lechNguon(A, don, xuong, o); const hien0 = this.dongHien(A, don), of0 = { fixKey: "new", fixSku: "", fixParts: null, xuong: { rows: xuong } }; A.dat(of0);
      const nhieuNoi = A.fixRows(don).map(r => [r, A.fixGroups(don, r)]).filter(x => x[1] && x[1].some(g => g.key === "kho")), noi = A.fixFroms().map(x => x.key), x = this.R();
      const them = {}; let rows, desc, doi, sua = null;   // them: { nơi: { sản phẩm: số kg đổi } }
      const cong = (k, z, q) => { them[k] = them[k] || {}; them[k][z] = Math.round(((them[k][z] || 0) + q) * 1000) / 1000; };
      if (n && x < 0.25 && !(ep && n < 4)) {   // khách trả hàng, bán lại được: phần xưởng về trước, rồi mới tới phần lấy từ kho
        const l = ids[this.I(0, 1)], q = this.I(1, 4) / 2, i = tok(l);
        queue.push(k => ({ t: "kho_quen_ghi_tra", role: "owner", desc: `Chủ (kịch bản kho): khách trả ${q} kg dòng ${i.slice(2, -2)}, bán lại được`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason_code, reason, status) values ('{{kv${k}a}}', '${i}', 'return', ${-q}, 'other', 'Giả', 'approved');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) select '{{kv${k}}}', '{{${o}}}', '${i}', '{{kv${k}a}}', ${q}, 'resell' where exists (select 1 from public.order_adjustments where id = '{{kv${k}a}}');`) }));
        if (this.R() < 0.4) queue.push(k => ({ t: "kho_quen_ghi_bo_tra", role: "owner", desc: "Chủ (kịch bản kho): bỏ dòng hàng về vừa ghi", sql: wrap("owner", `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{kv${k - 1}}}';`) }));
        this.ghi("kịch bản quên ghi: khách trả hàng", { ok: true }); if (n < (gop ? 8 : 6)) this.tiep = vong(n + 1); return true; }
      const buoc = ep && n < 4 ? n : -1;
      if (gop && buoc < 0 && n && x < 0.33) {   // khách trả hàng hỏng, khách chịu: phần đó ở lại giá cũ, không sửa bớt được
        const l = ids[this.I(0, 1)], q = this.I(1, 4) / 2, i = tok(l);
        queue.push(k => ({ t: "kho_gop_gia_hong", role: "owner", desc: `Chủ (kịch bản kho): khách trả ${q} kg dòng ${i.slice(2, -2)}, hàng hỏng, khách chịu`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason_code, reason, status) values ('{{kv${k}a}}', '${i}', 'return', ${-q}, 'other', 'Giả', 'approved');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) select '{{kv${k}}}', '{{${o}}}', '${i}', '{{kv${k}a}}', ${q}, 'discard', 'customer' where exists (select 1 from public.order_adjustments where id = '{{kv${k}a}}');`) }));
        this.ghi("kịch bản gộp giá: hàng hỏng khách chịu", { ok: true }); if (n < (gop ? 8 : 6)) this.tiep = vong(n + 1); return true; }
      const suaDuoc = gop ? A.fixRows(don).filter(r => r.sku === s && Object.values(r.fix).some(q => q > 0)) : [];
      if (gop && suaDuoc.length && buoc !== 2 && (buoc >= 0 || x < 0.85)) {   // sửa một dòng đang hiện: đổi giá (gộp hoặc tách) hoặc đổi số từng nơi
        const r = (buoc >= 0 && suaDuoc.find(r => r.price === GIA[buoc ? 0 : 1])) || suaDuoc[this.I(0, suaDuoc.length - 1)], src = A.fixSources(don, r), gs = A.fixGroups(don, r), giu = src.reduce((p, g) => p + g.qty - Object.values(g.fix).reduce((a, b) => a + b, 0), 0), gia = buoc === 0 ? GIA[0] : [100000, 110000, 120000].filter(z => z !== r.price)[this.I(0, 1)];
        if (!giu && gia !== r.price && (buoc < 0 ? this.R() < 0.4 : buoc === 0)) { desc = `đổi giá dòng ${r.qty} × ${r.price} thành ${gia}`; doi = [[s, r.price, -r.qty], [s, gia, r.qty]]; sua = { fixPrice: String(gia), fixQty: String(r.qty), fixParts: null };
          this.loaiQuen = don.lines.length && hien0[s + " × " + gia] ? "gộp hai giá về một" : "đổi giá một dòng"; }
        else { const parts = {}; let tong = 0; src.forEach(g => { const day = Math.round((g.qty - Object.values(g.fix).reduce((a, b) => a + b, 0)) * 1000) / 1000, m = buoc === 1 ? (src.length > 1 ? g.lineId === ids[1] || Object.keys(g.sources).includes(ids[1]) ? 0 : g.qty : Math.max(0, g.qty - 2)) : this.R() < 0.25 ? day : this.R() < 0.2 ? g.qty : day + this.I(0, 8) / 2; parts[g.key] = String(m); tong += m; cong(g.key, s, m - g.qty); });
          desc = `sửa dòng ${s} × ${r.price}: ${JSON.stringify(src.map(g => g.qty))} thành ${JSON.stringify(Object.values(parts))}`; doi = [[s, r.price, tong - r.qty]]; sua = { fixPrice: String(r.price), fixQty: String(tong), fixParts: gs ? parts : null };
          this.loaiQuen = Object.keys(hien0).filter(k => k.startsWith(s + " × ") && hien0[k] > 0).length > 1 ? "sửa một dòng khi còn dòng giá khác" : "sửa dòng một giá"; }
        A.dat(Object.assign({}, of0, { fixKey: r.key, fixSku: s }, sua)); rows = A.entryFixRows(don, {}); }
      else if (n && nhieuNoi.length && x < 0.65) {   // sửa lại dòng gộp hàng kho và hàng xưởng, mỗi nơi một số
        const [r, gs] = nhieuNoi[this.I(0, nhieuNoi.length - 1)], parts = {}; gs.forEach(g => { const m = this.R() < 0.4 ? g.qty : this.I(0, 6) / 2; parts[g.key] = String(m); cong(g.key, r.sku, m - g.qty); });
        A.dat(Object.assign({}, of0, { fixKey: r.key, fixSku: r.sku, fixPrice: String(r.price), fixQty: String(gs.reduce((p, g) => p + Number(parts[g.key]), 0)), fixParts: parts })); rows = A.entryFixRows(don, {}); doi = [[r.sku, r.price, gs.reduce((p, g) => p + Number(parts[g.key]), 0) - r.qty]];
        desc = `sửa ${r.sku} gộp nhiều nơi: ${JSON.stringify(gs.map(g => g.qty))} thành ${JSON.stringify(Object.values(parts))}`; this.loaiQuen = "sửa từng nơi"; }
      else { const z = gop && (buoc === 2 || this.R() < 0.8) ? s : SKU[this.I(0, 2)], giaMoi = z === s ? gop ? [100000, 110000, 120000][buoc === 2 ? this.I(1, 2) : this.I(0, 2)] : 90000 : 45000, q = z === "T-3" ? this.I(1, 3) : this.I(1, 5) / 2, f = this.R() < 0.55 ? "kho" : noi[this.I(1, noi.length - 1)]; cong(f, z, q); doi = [[z, giaMoi, q]];
        A.dat(Object.assign({}, of0, { fixSku: z, fixQty: String(q), fixPrice: String(giaMoi) })); if (A.entryFixRows(don, {})) this.so.lech.push("app chưa chọn nơi lấy hàng mà vẫn ra dòng để gửi");
        A.dat(Object.assign({}, of0, { fixSku: z, fixQty: String(q), fixPrice: String(giaMoi), fixFrom: f })); rows = A.entryFixRows(don, {});
        desc = `thêm sản phẩm quên ghi ${q} ${z}, lấy từ ${f === "kho" ? "kho" : "xưởng"}`; this.loaiQuen = (f === "kho" ? "lấy từ kho" : "xưởng giao") + (lan ? ", đơn lẫn hai nguồn" : ", đơn toàn hàng giao thẳng"); }
      if (!rows) { if (n < (gop ? 8 : 6)) this.tiep = vong(n + 1); return false; }
      // Một dòng đơn chỉ có một giá: app báo ngay, không gửi. Không gửi thì không có gì để so.
      if (LOGIC.onePriceViolation(don, rows.map(x => Object.assign({ status: "approved" }, x)))) { this.ghi("quên ghi: app báo hai mức giá, không gửi (" + (sua ? "sửa dòng" : "thêm mới") + ")", { ok: true }); if (n < (gop ? 8 : 6)) this.tiep = vong(n + 1); return false; }
      const truoc = await this.daGiao(oid), kt0 = await this.khoXuat(oid), loai = "CHẠM quên ghi: " + this.loaiQuen; let kt; this.so.nguon = true;
      if (rows.some(x => x.nguon !== "kho" && x.nguon !== "xuong")) this.so.lech.push("app gửi thiếu nguồn hàng: " + JSON.stringify(rows));
      queue.push(k => { kt = `ku${k}`; return { t: "kho_quen_ghi", role: "owner", lo: true, pv: rows.map((x, i) => ({ id: `${kt}x${i}`, line: tok(x.order_line_id).slice(2, -2), kind: x.kind, sku: x.sku, price: x.unit_price, qty: x.qty_change })), desc: `Chủ (kịch bản kho): ${o}, ${desc}`,
        sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status/*nguon*/, nguon/**/) values ${rows.map((x, i) => `('{{${kt}x${i}}}', '${tok(x.order_line_id)}', '${x.kind}', '${x.sku}', ${x.unit_price}, ${x.qty_change}, 'Giả', 'approved'/*nguon*/, '${x.nguon}'/**/)`).join(", ")};`) }; });
      this.tiep = async (st, env) => {
        const duoc = !!Number(await this.k.json(`select count(*) from public.order_adjustments where id = '${env.id(kt + "x0")}'`)); this.ghi(loai, { ok: duoc });
        await this.kiemDong(oid, hien0, duoc ? doi : [], `${o}, ${desc}`);
        // App đã cho gửi thì máy chủ phải nhận: bị từ chối nghĩa là app tính sai số từng nơi.
        if (gop && !duoc) this.so.lech.push(`app gửi mà máy chủ từ chối: ${o}, ${desc}: ${JSON.stringify(rows)}`);
        const sau = await this.daGiao(oid), kt1 = await this.khoXuat(oid), so = (m, k) => Math.round((m[k] || 0) * 1000);
        for (const x of xuong) for (const z of SKU) { const kx = x.supplier_id || "chua", k = kx + "|" + z, cho = so(truoc, k) + Math.round(1000 * (duoc && them[kx] ? them[kx][z] || 0 : 0));
          // Chưa chọn xưởng, hoặc xưởng bắt đầu theo dõi từ ngày mai: hàng chưa theo dõi kho không vào sổ xưởng nào.
          if ((!x.supplier_id || x.supplier_id === this.so.ncc[3]) && !so(sau, k)) continue; if (so(sau, k) !== cho) this.so.lech.push(`quên ghi (${desc}): xưởng ${this.so.ncc.indexOf(x.supplier_id)}, ${z} phải ra ${cho}, máy chủ ghi ${so(sau, k)}`); }
        for (const z of SKU) { if (this.base[z] === undefined) continue; const cho = so(kt0, z) + Math.round(1000 * (duoc && them.kho ? them.kho[z] || 0 : 0)); if (so(kt1, z) !== cho) { if (await this.k.json(`select to_json(p.created_at > o.delivered_at or o.delivery_on < p.started_on) from public.stock_products p, public.orders o where p.sku = '${z}' and o.id = '${oid}'`)) { this.ghi("quên ghi: sản phẩm bật kho sau lần giao, không tính", { ok: true }); continue; } this.so.lech.push(`quên ghi (${desc}): kho xuất ${z} phải ra ${cho}, máy chủ ghi ${so(kt1, z)}`); } }
        if (n < (gop ? 8 : 6) && ((ep && n < 4) || this.R() < 0.85)) this.tiep = vong(n + 1);
        return false; };
      return true; };
    this.tiep = vong(0);
  }
  // Đơn như app thấy (buildModel) và số từng nơi giao do máy chủ trả.
  async moDon(oid) {
    const raw = await this.app.json(`select x from (select set_config('request.jwt.claim.sub', '${CHU}', true)) c cross join lateral nn.xuat() x`), ng = await this.k.json(`select coalesce(json_object_agg(a.id, a.nguon), '{}') from public.order_adjustments a where a.nguon is not null`);
    raw.adjustments.forEach(a => { a.nguon = ng[a.id] || null; });
    const D = LOGIC.buildModel(raw, raw.today), don = D.customers.flatMap(c => c.orders).find(x => x.id === oid);
    const xuong = await this.k.json(`select coalesce(json_agg(x), '[]') from (select set_config('request.jwt.claim.sub', '${CHU}', true)) c cross join lateral public.hh86_kho_dong_xuong('${oid}') x`);
    return { D, don, xuong, A: maApp(D) };
  }
  // Các dòng đang hiện ở ô Sửa ghi sai: { "sản phẩm × giá": số phần nghìn }.
  dongHien(A, don) { const m = {}; A.fixRows(don).forEach(r => { const k = r.sku + " × " + r.price; m[k] = (m[k] || 0) + Math.round(r.qty * 1000); }); return m; }
  // Phiên soát 5b167f7 mục 1 (26/12/2026): sau mỗi lần Sửa ghi sai, dòng đã sửa phải đúng số đã nhập, dòng khác không đổi. doi: [[sản phẩm, giá, số đổi]].
  async kiemDong(oid, truoc, doi, ten) {
    const { don, A } = await this.moDon(oid), cho = Object.assign({}, truoc), sau = this.dongHien(A, don);
    doi.forEach(([sku, gia, q]) => { const k = sku + " × " + gia; cho[k] = (cho[k] || 0) + Math.round(q * 1000); });
    for (const k of new Set([...Object.keys(cho), ...Object.keys(sau)])) if ((cho[k] || 0) !== (sau[k] || 0)) this.so.lech.push(`sửa ghi sai ${ten}: dòng ${k} phải ra ${cho[k] || 0}, app hiện ${sau[k] || 0} (phần nghìn)`);
    this.ghi("CHẠM kiểm số từng dòng sau Sửa ghi sai", { ok: true });
  }
  // Chốt "số từng nơi khớp số đang hiện" của app không được báo nhầm ở dữ liệu thật của chuỗi: mọi dòng của một đơn có hàng giao thẳng.
  lechNguon(A, don, xuong, ten) {
    A.dat({ xuong: { rows: xuong } }); for (const r of A.fixRows(don)) if (A.fixLech(don, r)) this.so.lech.push(`app báo số từng nơi lệch ở ${ten}, dòng ${r.sku} × ${r.price} (${r.qty}): ${JSON.stringify([r.sources, r.fix, xuong.map(x => [x.order_line_id, x.con])])}`);
  }
  // Codex soát 14db74e lỗi 1, 3 (27/12/2026): hai dòng cùng sản phẩm, cùng đơn giá, khác giá thực, hai xưởng; chuyển kg với thứ tự bản ghi xáo trộn; rồi khách trả
  // nhiều lần và ghi mọi dòng hàng về trong MỘT câu lệnh, cũng xáo trộn. Tiền chuyển kg phải bằng số app tính (app luôn gửi phần bớt trước); kho so với mô hình và tự kiểm.
  async kbChuyenVaVe(s, queue, wrap) {
    const xao = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = this.I(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }, ck = this.R() < 0.6 ? this.I(1, 200000) : 0, dg = [-100000, -54321, 43210, 0][this.I(0, 3)], cot = "id, order_line_id, kind, sku, unit_price, qty_change, reason, status"; let o;
    queue.push(k => { o = `ky${k}`; return { t: "kho_chuyen_ve_don", role: "owner", desc: `Chủ (kịch bản kho): đơn ${o} hai dòng ${s} cùng giá, hai xưởng, chiết khấu ${ck}`, sql: wrap("owner", `/*haixuong {{${o}l1}} {{${o}l2}}*/ insert into public.orders (id, customer_id, delivery_on, shipping_payer, discount_total) values ('{{${o}}}', '{{C}}', private.vn_today(), 'unknown', ${ck});
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values ('{{${o}l1}}', '{{${o}}}', '${s}', 'kg', 4, 90001, 'manual'), ('{{${o}l2}}', '{{${o}}}', '${s}', 'kg', 4, 90001, 'manual');
update public.orders set status = 'confirmed' where id = '{{${o}}}';\nupdate public.orders set status = 'delivered' where id = '{{${o}}}';`) }; });
    if (dg) queue.push(k => ({ t: "kho_chuyen_ve_gia", role: "owner", desc: `Chủ (kịch bản kho): đổi giá ${dg} dòng ${o}l1`, sql: wrap("owner", `insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('{{${o}l1}}', 'price_change', ${dg}, 'Giả', 'approved');`) }));
    if (this.R() < 0.6) queue.push(k => (this.so.nguon = true, { t: "kho_chuyen_ve_kho", role: "owner", desc: `Chủ (kịch bản kho): thêm 1 kg từ kho vào ${o}l1`, sql: wrap("owner", `insert into public.order_adjustments (${cot}/*nguon*/, nguon/**/) values ('{{km${k}}}', '{{${o}l1}}', 'entry_fix', '${s}', 90001, 1, 'Giả', 'approved'/*nguon*/, 'kho'/**/);`) }));
    const lan = this.I(1, 2); for (let i = 0; i < lan; i++) { const q = [0.001, 0.333, 0.5, 1.001, 1][this.I(0, 4)], tu = this.I(1, 2), them = this.R() < 0.3 ? 0.25 : 0, thieu = this.R() < 0.6 ? this.I(1, 2) : 0, thu = thieu ? xao([0, 1, 2]) : this.R() < 0.7 ? [1, 0] : [0, 1];   // thieu: cùng câu còn giao thiếu 0,25 kg (Codex soát f7c470b); app xem trước tính sau lần chuyển
      queue.push(k => { const r = [[`km${k}x0`, `${o}l${tu}`, -q], [`km${k}x1`, `${o}l${3 - tu}`, Math.round((q + them) * 1000) / 1000]]; if (thieu) { r.push([`km${k}x2`, `${o}l${thieu}`, -0.25, "short"]); this.ghi("CHẠM chuyển kg và giao thiếu trong một câu", { ok: true }); } this.ghi("CHẠM chuyển kg khác giá thực, " + (thu.indexOf(1) < thu.indexOf(0) ? "thêm trước bớt sau" : "bớt trước thêm sau"), { ok: true });
        return { t: "kho_chuyen_ve_kg", role: "owner", lo: true, pv: r.map(([id, line, qty, kind]) => ({ id, line, kind: kind || "entry_fix", sku: s, price: 90001, qty })), desc: `Chủ (kịch bản kho): chuyển ${q} kg từ ${o}l${tu}, thêm ${them}, gửi theo thứ tự ${thu}`, sql: wrap("owner", `insert into public.order_adjustments (${cot}/*nguon*/, nguon/**/) values ${thu.map(j => r[j]).map(([id, line, qty, kind]) => `('{{${id}}}', '{{${line}}}', '${kind || "entry_fix"}', '${s}', 90001, ${qty}, 'Giả', 'approved'/*nguon*/, ${kind ? "null" : "'xuong'"}/**/)`).join(", ")};`) }; }); }
    // Mỗi lần trả một câu lệnh riêng; hàng về của mọi lần trả ghi chung một câu, có lần chia hai dòng, có hàng hỏng.
    const tra = Array.from({ length: this.I(2, 3) }, () => [this.I(1, 2), [0.333, 0.5, 1, 1.5][this.I(0, 3)]]), dong = xao(tra.flatMap(([l, q], i) => q >= 1 && this.R() < 0.5 ? [[i, l, 0.25, "resell"], [i, l, q - 0.25, this.R() < 0.3 ? "discard" : "resell"]] : [[i, l, q, this.R() < 0.15 ? "discard" : "resell"]]));
    queue.push(k => { this.ghi("CHẠM nhiều dòng hàng về trong một câu lệnh", { ok: true }); return { t: "kho_chuyen_ve_tra", role: "owner", desc: `Chủ (kịch bản kho): khách trả ${JSON.stringify(tra)}, hàng về một câu ${JSON.stringify(dong)}`, sql: wrap("owner", tra.map(([l, q], i) => `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason_code, reason, status) values ('{{ko${k}a${i}}}', '{{${o}l${l}}}', 'return', ${-q}, 'other', 'Giả', 'approved');`).join("\n")
      + `\ninsert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values ${dong.map(([i, l, q, c], j) => `('{{ko${k}g${j}}}', '{{${o}}}', '{{${o}l${l}}}', '{{ko${k}a${i}}}', ${q}, '${c}', ${c === "discard" ? "'shop'" : "null"})`).join(", ")};`) }; });
  }

  // Số kho đã xuất cho một đơn, theo sản phẩm: mọi phần của dòng lấy kho, cộng phần "lấy từ kho" của dòng giao thẳng (kể cả phần khách trả về kho).
  async khoXuat(oid) { return this.k.json(`select coalesce(json_object_agg(sku, q), '{}') from (select m.sku, -sum(m.qty)::float8 as q from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = '${oid}' and m.kind in ('sale', 'sale_fix')
      and (m.tu_kho or not exists (select 1 from public.stock_lots d where d.order_line_id = l.id and d.delivery_no = m.delivery_no)) group by 1) x`); }
  // Antigravity soát 6d8caa8 mục A1 (25/12/2026): giao thẳng, khách trả một phần hoặc trả đủ (bán lại được), rồi bỏ lần giao thẳng. Đơn còn Đã giao: phải bị từ chối, không đổi gì.
  // Hủy đơn vì hàng chưa đi rồi bỏ lại: được (trừ khi hàng đã dùng hoặc đã đếm).
  async kbBoGiaoThang(s, queue, wrap) {
    const tra = this.R() < 0.7 ? 3 : this.I(1, 2); let o;
    queue.push(k => { o = `kn${k}`; return { t: "kho_bo_thang_don", role: "owner", desc: `Chủ (kịch bản kho): đơn ${o} 3 kg ${s} giao thẳng`, sql: wrap("owner", `/*thang*/ insert into public.orders (id, customer_id, delivery_on, shipping_payer) values ('{{${o}}}', '{{C}}', private.vn_today(), 'unknown');
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values ('{{${o}l1}}', '{{${o}}}', '${s}', 'kg', 3, 90000, 'manual');
update public.orders set status = 'confirmed' where id = '{{${o}}}';\nupdate public.orders set status = 'delivered' where id = '{{${o}}}';`) }; });
    queue.push(k => ({ t: "kho_bo_thang_tra", role: "owner", desc: `Chủ (kịch bản kho): khách trả ${tra} kg của ${o}, bán lại được`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason_code, reason, status) values ('{{kw${k}a}}', '{{${o}l1}}', 'return', ${-tra}, 'other', 'Giả', 'approved');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values ('{{kw${k}}}', '{{${o}}}', '{{${o}l1}}', '{{kw${k}a}}', ${tra}, 'resell');`) }));
    this.tiep = async (st, env, queue, wrap) => {
      const oid = env.id(o), op = await this.k.json(`select coalesce((select to_json(m.op_id) from public.stock_moves m join public.stock_lots d on d.id = m.lot_id join public.order_lines l on l.id = d.order_line_id where l.order_id = '${oid}' and m.kind = 'direct_in' and m.for_op is null limit 1), 'null')`);
      if (!op) { this.ghi("kịch bản bỏ giao thẳng: không dựng được", { ok: true }); return false; }
      const bo = `public.hh86_kho_bo(gen_random_uuid(), '${op}', 'giả')`, r = await this.goi(bo); this.ghi(`CHẠM bỏ lần giao thẳng sau khi khách trả ${tra === 3 ? "đủ" : "một phần"}, đơn còn Đã giao`, r);
      if (!/HH86_STOCK_DIRECT_DELIVERED/.test(r.err)) this.so.lech.push("bỏ được lần giao thẳng khi đơn còn Đã giao: " + (r.err || "không lỗi"));
      if (this.R() < 0.6) { queue.push(k => ({ t: "kho_bo_thang_huy", role: "owner", desc: `Chủ (kịch bản kho): hủy đơn ${o}, hàng chưa đi`, sql: wrap("owner", `select public.hh86_ghi_huy_giao('{{v${k}}}', '{{${o}}}', 'cancel_order', 'Giả', 'late', 'before_delivery', 'approved', null);`) }));
        this.tiep = async (st, env) => { if (await this.k.json(`select to_json(status = 'delivered') from public.orders where id = '${oid}'`)) return false;
          const b = await this.goi(bo); this.ghi("bỏ lần giao thẳng của đơn đã hủy", b); if (!b.ok) { if (!/HH86_STOCK_(LOT_USED|DIRECT_COUNTED|NOT_ENOUGH)/.test(b.err)) throw new Error(b.err); return false; }
          this.boThang.push(`${env.id(o + "l1")}|${s}|1`); await this.docTon(s); return false; };
        return true; }
      return false; };
  }
  // Số từng xưởng đã giao cho một đơn, theo sản phẩm: lô giao thẳng và phần hàng chưa theo dõi kho.
  async daGiao(oid) { return this.k.json(`select coalesce(json_object_agg(k, q), '{}') from (select coalesce(n::text, 'chua') || '|' || sku as k, sum(q)::float8 as q from (
      select d.supplier_id n, d.sku, m.qty q from public.stock_lots d join public.stock_moves m on m.lot_id = d.id and m.kind in ('direct_in', 'direct_fix') join public.order_lines l on l.id = d.order_line_id where l.order_id = '${oid}'
      union all select i.supplier_id, i.sku, i.qty from public.supplier_items i join public.order_lines l on l.id = i.order_line_id where l.order_id = '${oid}' and i.qty is not null) y group by 1) x`); }
  // Kịch bản cho câu hỏi "Hàng có về kho không?": đếm kho rồi đưa một đơn về chưa giao; hoặc giao nhầm rồi hủy vì giao không thành.
  // Bộ sinh chung ít khi ra đúng thứ tự đó. Chỉ chạy khi có kho; hai bên cùng nhận một lệnh.
  async kichBan(st, env, queue, wrap) {
    if (queue.length) return;
    while (this.tiep) { const f = this.tiep; this.tiep = null; if (await f(st, env, queue, wrap)) return; }
    { const x = this.R(), c2 = SKU.slice(0, 2).filter(z => this.base[z] !== undefined);
      if (c2.length && x < 0.12) return this.kbTraTiep(c2[this.I(0, c2.length - 1)], queue, wrap);
      if (c2.length && x < 0.24) return this.kbHaiXuong(c2[this.I(0, c2.length - 1)], queue, wrap);
      if (c2.length && x < 0.36) return this.kbQuenGhi(c2[this.I(0, c2.length - 1)], queue, wrap);
      if (c2.length && x < 0.48) return this.kbQuenGhi(c2[this.I(0, c2.length - 1)], queue, wrap, true);   // gộp hai giá rồi tách lại
      if (c2.length && x < 0.54) return this.kbBoGiaoThang(c2[this.I(0, c2.length - 1)], queue, wrap);
      if (c2.length && x < 0.66) return this.kbChuyenVaVe(c2[this.I(0, c2.length - 1)], queue, wrap); }
    if (this.R() < 0.25) for (const x of st.orders.filter(o => o.st === "delivered").slice(-3)) { const { don, xuong, A } = await this.moDon(x.id); if (don && xuong.length) { this.lechNguon(A, don, xuong, env.tok(x.id)); this.ghi("CHẠM chốt số từng nơi trên đơn bất kỳ", { ok: true }); } }
    // Codex a378963 mục 2, 3 (23/12/2026): đơn có hai dòng cùng sản phẩm, đúng một dòng xưởng giao thẳng, kho thường đã hết hàng; rồi giao nhầm một phần sang
    // sản phẩm khác, ưu tiên sản phẩm chưa theo dõi kho; hỏi giá, điền giá. Bộ sinh chung rất ít khi ra đủ các bước này.
    const co = SKU.slice(0, 2).filter(z => this.base[z] !== undefined);
    if (!queue.length && co.length && this.R() < 0.15) { const s = co[this.I(0, co.length - 1)], la = SKU.filter(z => z !== s), chua = la.filter(z => this.base[z] === undefined), b = (chua.length ? chua : la)[0];
      if (this.R() < 0.7 && this.ton[s] > 0) { const r = await this.goi(`public.hh86_kho_xuat_khac(gen_random_uuid(), 'gift', '${s}', ${this.ton[s]}, 'giả')`); if (!r.ok) throw new Error(r.err); this.base[s] -= this.ton[s]; this.ton[s] = 0; }
      this.ghi("kịch bản hai dòng cùng sản phẩm" + (chua.length ? ", nhầm sang hàng chưa theo dõi" : ""), { ok: true }); let o;
      queue.push(k => { o = `kb${k}`; return { t: "kho_hai_dong", role: "owner", desc: `Chủ (kịch bản kho): đơn ${o} hai dòng ${s} 2 kg và 3 kg, một dòng giao thẳng`, sql: wrap("owner", `/*thang*/ insert into public.orders (id, customer_id, delivery_on, shipping_payer) values ('{{${o}}}', '{{C}}', private.vn_today(), 'unknown');
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values ('{{${o}l1}}', '{{${o}}}', '${s}', 'kg', 2, 90000, 'manual'), ('{{${o}l2}}', '{{${o}}}', '${s}', 'kg', 3, 95000, 'manual');
update public.orders set status = 'confirmed' where id = '{{${o}}}';\nupdate public.orders set status = 'delivered' where id = '{{${o}}}';`) }; });
      if (this.R() < 0.8) for (const i of [1, 2]) queue.push(k => ({ t: "kho_giao_nham", role: "owner", desc: `Chủ (kịch bản kho): giao nhầm 1 ở dòng ${o}l${i} sang ${b}`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('{{kn${k}x0}}', '{{${o}l${i}}}', 'wrong_item', null, null, -1, 'Giả', 'approved'), ('{{kn${k}x1}}', '{{${o}l${i}}}', 'wrong_item', '${b}', 45000, 1, 'Giả', 'approved');`) }));
      return; }
    const d = st.orders.filter(o => o.st === "delivered" && env.tok(o.id)); if (queue.length || !d.length || this.R() > 0.3) return;
    const o = d[this.I(0, d.length - 1)], T = env.tok(o.id), l = st.lines.find(x => x.o === o.id && env.tok(x.id)); if (!l) return;
    const huy = (t, kind, ck) => k => ({ t, role: "owner", desc: `Chủ (kịch bản kho): ${kind} ${T}`, sql: wrap("owner", `select public.hh86_ghi_huy_giao('{{v${k}}}', '{{${T}}}', '${kind}', 'Giả', 'late', ${ck}, 'approved', null);`) });
    if (this.R() < 0.6) { await this.demHet(); queue.push(huy("kho_dua_ve", "undo_delivery", "null")); this.chup = null;
      // Codex soát 14db74e lỗi 2 (27/12/2026): kho vừa đếm xong thì đưa về không được đổi TỪNG lô (đơn không có dòng giao thẳng). Trả lời Có thì từng lô nhận lại đúng số đơn đã lấy.
      if (this.R() < 0.75 && !await this.k.json(`select count(*) from public.stock_lots d join public.order_lines l on l.id = d.order_line_id where l.order_id = '${o.id}'`)) {
        const khac = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => Math.abs((a[k] || 0) - (b[k] || 0)) > 1e-9), c = this.chup = { o: o.id };
        this.tiep = async () => { if (await this.k.json(`select to_json(status = 'delivered') from public.orders where id = '${o.id}'`)) return false; this.chup = null; const { truoc, sau, lay } = c, d = khac(truoc, sau); this.ghi("CHẠM đưa về ngay sau khi đếm, so từng lô", { ok: true });
          if (d.length) { this.so.lech.push(`đưa về sau khi đếm mà lô đổi: ${JSON.stringify(d.map(k => [k, truoc[k] || 0, sau[k] || 0]))}`); return false; }
          const ds = await this.k.json(`select coalesce(json_agg(json_build_object('key', key, 'answer', 'yes', 'seen', count_id)), '[]') from private.stock_review_list('${o.id}') where state <> 'yes'`), het = !Number(await this.k.json(`select count(*) from public.stock_reviews where order_id = '${o.id}' and answer = 'yes'`)); if (!ds.length || this.R() < 0.4) return false;
          const t0 = await this.tungLo(), r = await this.goi(`public.hh86_kho_tra_loi(gen_random_uuid(), '${o.id}', '${JSON.stringify(ds)}')`); if (!r.ok) throw new Error(r.err); this.ghi("CHẠM trả lời Có, so từng lô", { ok: true }); for (const z of SKU) if (this.base[z] !== undefined) await this.docTon(z);
          // Chỗ thiếu lô có thể được bù ngay từ hàng vừa về, nên chỉ so khi không có phần chưa có lô. het: việc kho xen giữa chưa trả lời Có cho món nào của đơn (lay tính cả đơn).
          const ra = await this.tungLo(), can = Object.assign({}, t0); for (const k in lay) can[k] = (can[k] || 0) + lay[k]; if (het) this.ghi("CHẠM trả lời Có cho cả đơn, so từng lô", { ok: true }); if (het && ![t0, lay].some(m => Object.keys(m).some(k => k.endsWith("|chua"))) && khac(ra, can).length) this.so.lech.push(`trả lời Có mà lô không về đúng chỗ: ${JSON.stringify(khac(ra, can).map(k => [k, can[k] || 0, ra[k] || 0]))}`);
          return false; };
        return; }
      if (this.R() < 0.5) queue.push(k => ({ t: "kho_hang_hong", role: "owner", desc: `Chủ (kịch bản kho): hàng hỏng về ${T}`, sql: wrap("owner", `insert into public.returned_goods (id, order_id, order_line_id, reversal_id, qty, condition, payer) select '{{kh${k}}}', d.order_id, '{{${env.tok(l.id)}}}', d.id, 1, 'discard', 'shop' from public.delivery_reversals d where d.order_id = '{{${T}}}' and d.kind = 'undo_delivery' and d.status = 'approved' order by d.created_at desc limit 1;`) }));
      if (this.R() < 0.4) queue.push(k => ({ t: "kho_giao_lai", role: "owner", desc: `Chủ (kịch bản kho): giao lại ${T}`, sql: wrap("owner", `update public.orders set status = 'delivered' where id = '{{${T}}}';`) })); }
    // Hai dòng phải có mã đặt sẵn: máy chủ làm tròn phần thu thêm theo thứ tự (giờ, mã), mã tự sinh thì hai bên có thể lệch nhau 1 đồng.
    else { const b = SKU.find(s => s !== l.sku && s !== "T-3") , q = 1;
      queue.push(k => ({ t: "kho_giao_nham", role: "owner", desc: `Chủ (kịch bản kho): giao nhầm dòng ${env.tok(l.id)} sang ${b}`, sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('{{kn${k}x0}}', '{{${env.tok(l.id)}}}', 'wrong_item', null, null, ${-q}, 'Giả', 'approved'), ('{{kn${k}x1}}', '{{${env.tok(l.id)}}}', 'wrong_item', '${b}', 45000, ${q}, 'Giả', 'approved');`) }));
      queue.push(huy("kho_huy_don", "cancel_order", "'failed_delivery'")); }
  }
  async demHet() { const c = SKU.filter(z => this.ton[z] !== undefined); if (!c.length) return;
    const w = c.map(s => ({ sku: s, counted: Math.max(0, Math.floor(this.ton[s])) + this.I(0, 2), seen: this.ton[s] })), r = await this.goi(`public.hh86_kho_kiem_dem(gen_random_uuid(), '${JSON.stringify(w)}')`);
    if (!r.ok) throw new Error(r.err); this.ghi("đếm trước khi đưa về", r); w.forEach(x => { this.base[x.sku] += x.counted - x.seen; this.ton[x.sku] = x.counted; }); }
  // 0–2 việc kho xen giữa hai việc của đơn. base = tổng việc kho; việc của đơn tính riêng ở kiem().
  async xen(cid) {
    if (this.R() < 0.3) await this.dienGia();
    // Khoảng 6 trên 10 chuỗi bật cả ba sản phẩm ngay đầu; số còn lại bật rải rác giữa các việc của đơn.
    const con = this.nhieu ? SKU.filter(z => this.base[z] === undefined) : [];
    for (let i = con.length || this.I(0, 2); i > 0; i--) {
      const s = con.length ? con[i - 1] : SKU[this.I(0, 2)], x = con.length ? 0 : this.R(), op = `gen_random_uuid()`, q = this.I(1, 8);
      if (!con.length && this.R() < 0.3) { await this.viecNcc(); continue; }
      if (this.base[s] === undefined) { if (x < 0.6) { const r = await this.goi(`public.hh86_kho_bat(${op}, '${s}', '[{"qty":${q},"cost":40000},{"qty":${q + 1},"cost":60000}]')`); this.ghi("bật", r); if (!r.ok) throw new Error(r.err);
          this.base[s] = 2 * q + 1; this.so.bat = true;
          // Đôi khi ngày bắt đầu là ngày mai: mọi lần giao đều thuộc "trước ngày bắt đầu".
          if (this.R() < 0.12) { await this.k.run(`set session_replication_role = replica; update public.stock_products set started_on = private.vn_today() + 1 where sku = '${s}';
            update public.stock_lots set received_on = private.vn_today() + 1 where sku = '${s}'; update public.stock_moves set moved_on = private.vn_today() + 1 where sku = '${s}'; ${nhatKy('stock_products', 'sku')} ${nhatKy('stock_lots')} ${nhatKy('stock_moves')} set session_replication_role = origin;`); this.dem["bật từ ngày mai"] = (this.dem["bật từ ngày mai"] || 0) + 1; } } continue; }
      // Trả lời câu hỏi "Hàng có về kho không?"; một phần gửi số lần đếm cũ để thử bị từ chối.
      if (this.R() < 0.35) { const l = await this.k.json(`select coalesce(json_agg(json_build_object('k', key, 's', state, 'c', count_id, 'o', order_id) order by key), '[]') from private.stock_review_list() v join public.orders o on o.id = v.order_id where o.customer_id = '${cid}'`);
        const y = l[this.I(0, Math.max(0, l.length - 1))]; if (y) { const cu = y.c && this.R() < 0.15, a = y.s === "no" || this.R() < 0.6 ? "yes" : "no";
          const r = await this.goi(`public.hh86_kho_tra_loi(${op}, '${y.o}', '${JSON.stringify([{ key: y.k, answer: a, seen: cu ? y.c - 1 : y.c }])}')`);
          this.ghi("trả lời " + (a === "yes" ? "Có " : "Không ") + y.k.split(":")[0], r); if (r.ok === !!cu || (cu && !/HH86_STOCK_CHANGED/.test(r.err))) throw new Error("trả lời: " + r.err); 
          for (const z of SKU) if (this.base[z] !== undefined) this.ton[z] = Number(await this.k.json(`select private.stock_balance('${z}')`)); continue; } }
      if (x < 0.3) { const nc = this.so.ncc[this.I(0, 3)], id = await this.k.json("select to_json(gen_random_uuid())"), r = await this.goi(`public.hh86_kho_nhap_lo('${id}', '${s}', ${q}, ${this.R() < 0.2 ? "null" : this.I(4, 9) * 10000 + 333}, null, null, null, ${nc ? `'${nc}'` : "null"})`); this.ghi("nhập", r);
        if (r.ok) { this.base[s] += q; const l = await this.k.json(`select to_json(id) from public.stock_lots where id = (select lot_id from public.stock_moves where op_id = '${id}' and kind = 'purchase' limit 1)`), z = this.lo[l] = { ncc: nc, nhan: nc === this.so.ncc[3] ? 0 : q, tra: {} }; this.nccOp.push({ op: id, bo: () => { this.base[s] -= q; z.nhan = 0; } }); } }
      else if (x < 0.45) { const r = await this.goi(`public.hh86_kho_xuat_khac(${op}, 'gift', '${s}', ${q}, 'giả')`); this.ghi("xuất khác", r); if (r.ok) this.base[s] -= q; }
      else if (x < 0.75) { const c = this.I(0, 12), seen = this.ton[s]; if (seen === undefined) continue; const r = await this.goi(`public.hh86_kho_kiem_dem(${op}, '[{"sku":"${s}","counted":${c},"seen":${seen}}]')`); this.ghi("đếm", r); if (r.ok) { this.base[s] += c - seen; this.ton[s] = c; } else throw new Error(r.err); continue; }
      else if (x < 0.87) { const l = await this.k.json(`select coalesce((select json_build_object('id', l.id, 'n', l.supplier_id, 'q', (select sum(qty) from public.stock_moves where lot_id = l.id)) from public.stock_lots l where l.sku = '${s}' and l.source in ('opening', 'purchase', 'direct', 'order_return') order by random() limit 1), '{}')`); if (!l.id) continue;
        const chon = l.n ? null : this.so.ncc[this.I(0, 3)], nc = l.n || chon, id = await this.k.json("select to_json(gen_random_uuid())"), r = await this.goi(`public.hh86_kho_tra_xuong('${id}', '${l.id}', ${q}, 'giả', ${chon ? `'${chon}'` : "null"})`); this.ghi("trả xưởng", r);
        if (r.ok) { this.base[s] -= q; const z = this.lo[l.id] = this.lo[l.id] || { nhan: 0, tra: {} }; if (nc) z.tra[nc] = (z.tra[nc] || 0) + q; this.nccOp.push({ op: id, tra: true, bo: () => { this.base[s] += q; if (nc) z.tra[nc] -= q; } }); } else if (!/HH86_STOCK_LOT_(USED|RECEIVED)/.test(r.err)) throw new Error(r.err); }
      else { if (this.base["T-1"] === undefined || this.base["T-2"] === undefined) continue; const r = await this.goi(`public.hh86_kho_chuyen_loai(${op}, 'T-1', 'T-2', ${q})`); this.ghi("chuyển loại", r); if (r.ok) { this.base["T-1"] -= q; this.base["T-2"] += q; } else if (!/HH86_STOCK_NOT_ENOUGH/.test(r.err)) throw new Error(r.err); }
      for (const z of SKU) if (this.base[z] !== undefined) this.ton[z] = Number(await this.k.json(`select private.stock_balance('${z}')`));
    }
  }
  // Mô hình: diễn lại sự kiện của các đơn. Trả về số từng dòng đơn đang giữ và ảnh hưởng tới tồn.
  mo(F) {
    const giu = {}, ton = {}, hoi = {}, nhan = {}, mon = {}, T = {}; F.sp.forEach(s => T[s.sku] = s);
    const dem = (s, a, b) => F.dem.some(c => c.sku === s && c.t > a && c.t < b), cong = (s, q) => { ton[s] = (ton[s] || 0) + q; };
    for (const o of F.o) {
      const L = F.l.filter(l => l.o === o.id), id = new Set(L.map(l => l.id)), ev = [], rv = F.r.filter(r => r.o === o.id).sort((a, b) => a.t - b.t);
      rv.forEach((r, i) => { ev.push({ t: r.gt, u: 0, giao: true, on: r.on }); ev.push({ t: r.t, u: 2, rv: r }); });
      if (o.st === "delivered") ev.push({ t: o.gt, u: 0, giao: true, on: o.on });
      F.a.filter(a => id.has(a.l)).forEach(a => ev.push({ t: a.t, u: 1, a }));
      F.g.filter(g => g.o === o.id).forEach(g => { ev.push({ t: g.t, u: 3, g }); if (g.vt) ev.push({ t: g.vt, u: 4, bo: g }); });
      F.v.filter(v => v.o === o.id).forEach(v => ev.push({ t: v.t, u: 5, tl: v }));
      ev.sort((x, y) => x.t - y.t || x.u - y.u);
      const S = {}, tung = {}, epTru = {}, cho = {}, W = {}, veK = {};   // W: trong số dòng đang giữ, bao nhiêu là phần "lấy từ kho" của dòng giao thẳng; veK: lần khách trả nào đã lấy vào phần đó
       let ep = 0, giao = null, huy = null; const lam = {};
      // Mỗi (dòng, sản phẩm): raw = số lẽ ra đã xuất của lần giao đang tính (có thể xuống dưới 0, khi đó kho giữ 0); them = các khoản khác.
      const o1 = (l, s) => S[l + "|" + s] = S[l + "|" + s] || { raw: 0, them: 0 }, so = z => Math.max(0, z.raw) + z.them;
      const doi = (l, s, f, bu) => { const z = o1(l, s), a = so(z); f(z); if (!bu) cong(s, a - so(z)); return a - so(z); };
      // Lô giao thẳng: xưởng đưa bao nhiêu thì đúng bằng số đã giao khách, kể cả sửa giao thiếu, giao nhầm; hàng về sau đó không đổi số này.
      const nh = (l, s, x) => { const k = `${l}|${s}|${ep}`; nhan[k] = (nhan[k] || 0) - x; };
      const co = (l, s) => { const ln = L.find(x => x.id === l); if (s === ln.sku) return !!(epTru[ep] && epTru[ep].has(l)); const p = T[s]; return !!p && !!giao && p.t <= giao.t && giao.on >= p.on; };
      const thang = l => giao && F.d.some(x => x.l === l && x.no === ep);
      for (const e of ev) {
        if (e.giao) { ep++; giao = e; huy = null; epTru[ep] = new Set();
          for (const l of L) { if (l.rm && l.rm <= e.t) continue; const p = T[l.sku]; if (!p) continue; const d = thang(l.id);
            if (d || (p.t <= e.t && (e.on >= p.on || tung[l.id]))) { epTru[ep].add(l.id); tung[l.id] = 1; const x = doi(l.id, l.sku, z => z.raw += l.q, d); if (d) nh(l.id, l.sku, x); } } }
        else if (e.a && e.a.ng === "kho" && thang(e.a.l)) { const { l, s, q } = e.a; if (T[s] && co(l, s)) {   // trừ (cộng) kho đúng bằng số ghi; phần xưởng không đổi
            const x = doi(l, s, z => z.raw += q, true); if (!dem(s, giao.t, e.t)) cong(s, -q); W[l + "|" + s] = (W[l + "|" + s] || 0) + q; if (x !== -q) nh(l, s, x + q); } }
        else if (e.a) { const { l, s, q } = e.a; if (T[s] && co(l, s)) { const x = doi(l, s, z => z.raw += q, thang(l) || dem(s, giao.t, e.t)); if (thang(l)) nh(l, s, x); }
          // Hàng xưởng đưa mà kho không tính: vào sổ NCC, chờ điền giá.
          else if (thang(l) && s !== L.find(y => y.id === l).sku) { const k = `${l}|${s}|${ep}`; mon[k] = (mon[k] || 0) + q; } }
        else if (e.rv) { const truoc = e.rv.k === "undo_delivery" || e.rv.ck === "before_delivery"; if (e.rv.k === "cancel_order") huy = e.rv;
          // Hàng đã cộng lại hết: dòng "bán lại được" ghi trước đó không còn tác dụng, nên sau này bỏ dòng đó cũng không đổi gì (hạt 3700024, 23/12/2026).
          if (truoc) for (const id in lam) { const [w, q, l, z] = lam[id]; if (w === "them" && q < 0) doi(l, z, y => { y.them -= q; }, !thang(l) && dem(z, giao.t, e.t)); if (w === "raw" || q < 0) delete lam[id]; }
          if (truoc) for (const key of Object.keys(S)) { const [l, s] = key.split("|"); const hong = e.rv.k === "undo_delivery" ? 0 : F.g.filter(g => g.l === l && g.s === s && g.a && g.c === "discard" && g.t <= e.t && !(g.vt && g.vt <= e.t)).reduce((t, g) => { lam[g.id] = ["them", g.q]; return t + g.q; }, 0);
            const bu = !thang(l) && dem(s, giao.t, e.t), ve = doi(l, s, z => { z.raw = 0; if (epTru[ep].has(l)) z.them += hong; }, bu);
            // Phần "lấy từ kho" của dòng giao thẳng: kho đã đếm sau lần giao thì số đếm đã gồm phần đó, tồn không đổi (như dòng lấy kho).
            if (W[key]) { if (dem(s, giao.t, e.t)) cong(s, -Math.min(W[key], ve)); W[key] = 0; }
            if (bu && ve > 0 && e.rv.k === "undo_delivery") hoi[`undo|${l}|${s}|${ep}`] = ve; } }
        // Trả lời Có: undo thì cộng đúng số đã giữ lại; giao nhầm thì dòng đơn thôi giữ sản phẩm đó.
        else if (e.tl) { const v = e.tl, k = `undo|${v.l}|${v.s}|${v.no}`; if (v.k === "undo") { cong(v.s, hoi[k] || 0); delete hoi[k]; for (const g of cho[k] || []) if (!(g.vt && g.vt <= e.t)) { lam[g.id] = ["them", g.q]; doi(g.l, g.s, z => z.them += g.q); } } else { const z = o1(v.l, v.s), n = so(z); doi(v.l, v.s, y => { y.raw = 0; }); if (n !== v.q) hoi["sai số " + k] = n; } }
        else if (e.g) { const g = e.g, chuaDi = huy && huy.ck === "before_delivery", p = T[g.s]; if (!p) continue;
          const daDi = (g.a || (huy && g.r === huy.id)) && !chuaDi;
          if (g.c === "resell") { if (!daDi) continue; if (co(g.l, g.s)) { lam[g.id] = ["raw", -g.q]; const k = g.l + "|" + g.s, a = so(o1(g.l, g.s)), x = doi(g.l, g.s, z => z.raw -= g.q); veK[g.id] = Math.min(W[k] || 0, Math.max(0, x - (a - (W[k] || 0)))); W[k] = (W[k] || 0) - veK[g.id]; } else if (p.t <= g.t) { lam[g.id] = ["them", -g.q, g.l, g.s]; doi(g.l, g.s, z => z.them -= g.q); } }
          else { const k = rv.filter(r => r.k === "undo_delivery").findIndex(r => r.id === g.r) + 1;
            const h = `undo|${g.l}|${g.s}|${k}`;
            if (k > 0 && epTru[k] && epTru[k].has(g.l) && hoi[h]) { (cho[h] = cho[h] || []).push(g); continue; }   // chờ câu trả lời Có mới trừ phần hỏng
            if (k > 0 ? epTru[k] && epTru[k].has(g.l) : chuaDi && (g.a || g.r === huy.id) ? epTru[ep].has(g.l) : !g.a && !g.r && p.t <= g.t) { lam[g.id] = ["them", g.q]; doi(g.l, g.s, z => z.them += g.q); } } }
        else { const g = e.bo, w = lam[g.id]; if (w) { doi(g.l, g.s, z => z[w[0]] -= w[1]); if (veK[g.id]) W[g.l + "|" + g.s] += veK[g.id]; delete lam[g.id]; } }   // bỏ một lần thôi: hủy đơn sau đó không gỡ lại lần nữa (hạt 360010, 24/12/2026)
      }
      for (const key in S) { giu[key] = so(S[key]); const [l, s] = key.split("|");
        if (o.st === "cancelled" && huy && huy.ck !== "before_delivery" && s !== L.find(x => x.id === l).sku) { const q = giu[key] - F.g.filter(g => g.l === l && g.s === s && g.a && g.c === "discard" && !g.vt).reduce((t, g) => t + g.q, 0); if (q > 0) hoi[`wrong_item|${l}|${s}|${ep}`] = q; } }
    }
    return { giu, ton, hoi, nhan, mon };
  }
  async kiem(cid) {
    const g = t => `(extract(epoch from ${t}) * 1000000)::bigint`, F = await this.k.json(`with o as (select * from public.orders where customer_id = '${cid}'), l as (select x.* from public.order_lines x join o on o.id = x.order_id) select json_build_object(
      'o', (select coalesce(json_agg(json_build_object('id', id, 'st', status, 'gt', ${g("delivered_at")}, 'on', delivery_on)), '[]') from o),
      'l', (select coalesce(json_agg(json_build_object('id', id, 'o', order_id, 'sku', sku, 'q', (qty_ordered * 1000)::bigint, 'rm', ${g("removed_at")})), '[]') from l),
      'a', (select coalesce(json_agg(json_build_object('l', a.order_line_id, 's', a.sku, 'ng', a.nguon, 'q', (a.qty_change * 1000)::bigint, 't', ${g("a.approved_at")})), '[]') from public.order_adjustments a join l on l.id = a.order_line_id where a.status = 'approved' and a.kind in ('short', 'wrong_item', 'entry_fix')),
      'r', (select coalesce(json_agg(json_build_object('id', r.id, 'o', order_id, 'k', kind, 'ck', r.cancel_kind, 't', ${g("decided_at")}, 'gt', ${g("old_delivered_at")}, 'on', old_delivery_on)), '[]') from public.delivery_reversals r join o on o.id = r.order_id where r.status = 'approved'),
      'g', (select coalesce(json_agg(json_build_object('id', r.id, 'o', r.order_id, 'l', r.order_line_id, 's', coalesce(a.sku, r.sku), 'q', (r.qty * 1000)::bigint, 'c', condition, 'a', adjustment_id, 'r', reversal_id, 't', ${g("r.created_at")}, 'vt', ${g("voided_at")})), '[]') from public.returned_goods r join o on o.id = r.order_id left join public.order_adjustments a on a.id = r.adjustment_id),
      'sp', (select coalesce(json_agg(json_build_object('sku', sku, 't', ${g("created_at")}, 'on', started_on)), '[]') from public.stock_products),
      'dem', (select coalesce(json_agg(json_build_object('sku', sku, 't', ${g("created_at")})), '[]') from public.stock_moves where counted_qty is not null),
      'v', (select coalesce(json_agg(json_build_object('o', v.order_id, 'l', v.order_line_id, 's', v.sku, 'no', v.delivery_no, 'k', v.kind, 'q', (v.qty * 1000)::bigint, 't', ${g("v.created_at")})), '[]') from public.stock_reviews v where v.answer = 'yes'),
      'hoi', (select coalesce(json_object_agg(v.kind || '|' || v.order_line_id || '|' || v.sku || '|' || v.delivery_no, (v.qty * 1000)::bigint), '{}') from private.stock_review_list() v join o on o.id = v.order_id),
      'd', (select coalesce(json_agg(json_build_object('l', order_line_id, 'no', delivery_no)), '[]') from public.stock_lots where source = 'direct'),
      'lo', (select coalesce(json_agg(json_build_object('id', x.id, 's', x.sku, 'l', x.order_line_id, 'no', x.delivery_no, 'o', (select order_id from public.order_lines where id = x.order_line_id), 'c', (select c.unit_cost from public.stock_lot_costs c where c.lot_id = x.id order by c.id desc limit 1))), '[]') from public.stock_lots x),
      'mon', (select coalesce(json_agg(json_build_object('l', i.order_line_id, 's', i.sku, 'no', i.delivery_no, 'n', i.supplier_id, 'o', (select order_id from public.order_lines where id = i.order_line_id), 'c', (select d.unit_cost from private.supplier_item_due(i.supplier_id, i.id) d))), '[]') from public.supplier_items i where i.root_id is null),
      'vuot', (select count(*) from (select lot_id from public.stock_moves where kind in ('opening', 'purchase', 'direct_in', 'direct_fix', 'supplier_return') and lot_id in (select id from public.stock_lots where source in ('opening', 'purchase', 'direct')) group by lot_id having sum(qty) < 0) x)
        + (select count(*) from public.stock_lots l where l.source = 'order_return' and private.stock_lot_returnable(l.id) < 0),
      'ncc', (select json_object_agg(s.id, json_build_array(private.supplier_balance(s.id), private.supplier_waiting(s.id), (select count(*) from public.supplier_moves m where m.supplier_id = s.id))) from public.suppliers s),
      'ton', (select coalesce(json_object_agg(sku, (private.stock_balance(sku) * 1000)::bigint), '{}') from public.stock_products),
      'giu', (select coalesce(json_object_agg(k, q), '{}') from (select m.order_line_id || '|' || m.sku k, (-sum(m.qty) * 1000)::bigint q from public.stock_moves m where m.order_line_id is not null group by 1) z),
      'gv', (select coalesce(json_object_agg(k, q), '{}') from (select x.order_line_id || '|' || x.sku k, (x.qty * 1000)::bigint q from o cross join lateral (select set_config('request.jwt.claim.sub', '${CHU}', true)) c cross join lateral public.hh86_kho_don(o.id) x) z),
      'bb', (select json_build_array((select count(*) from (select 1 from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0) x),
         (select count(*) from (select sku from public.stock_moves where lot_id is null group by sku having sum(qty) < 0) x join lateral private.stock_open_lots(x.sku) z on true),
         (select count(*) from (select 1 from public.stock_moves where lot_id is null group by sku having sum(qty) > 0) x),
         (select count(*) from (select 1 from public.stock_moves where kind = 'assign' group by op_id, for_op having sum(qty) <> 0) x))))`);
    const M = this.mo(F), v = [], bad = (r, d) => v.push({ r, d });
    for (const k of this.boThang) { const z = k.split("|")[1]; M.ton[z] = (M.ton[z] || 0) - (M.nhan[k] || 0); M.nhan[k] = 0; }   // lần giao thẳng đã bỏ: xưởng chưa giao gì
    for (const s of SKU) if (this.base[s] !== undefined) { const w = this.base[s] * 1000 + (M.ton[s] || 0); if (Number(F.ton[s]) !== Math.round(w)) bad("K1_ton", `tồn ${s} máy chủ ${F.ton[s]}, mô hình ${w}`); this.ton[s] = Number(F.ton[s]) / 1000; }
    for (const k of new Set([...Object.keys(F.giu), ...Object.keys(M.giu)])) { const a = Number(F.giu[k] || 0), b = M.giu[k] || 0; if (a !== b) bad("K2_dong_don", `dòng đơn ${k} máy chủ ghi đã xuất ${a}, mô hình ${b}`); if (Number(F.gv[k] || 0) !== Math.max(a, 0)) bad("K3_gia_von", `giá vốn theo lô tính trên ${F.gv[k] || 0}, đã xuất ${a}`);
      if (a < 0) this.dem["CHẠM đơn giao trước khi bật kho, khách trả hàng: chưa theo lô"] = (this.dem["CHẠM đơn giao trước khi bật kho, khách trả hàng: chưa theo lô"] || 0) + 1; }
    if (F.bb.some(x => Number(x))) bad("K4_bat_bien", `lô âm, thiếu mà còn lô, thiếu dương, gán lệch: ${F.bb}`);
    for (const k of new Set([...Object.keys(F.hoi), ...Object.keys(M.hoi)])) if (Number(F.hoi[k] || 0) !== (M.hoi[k] || 0)) bad("K6_cau_hoi", `câu hỏi ${k}: máy chủ ${F.hoi[k]}, mô hình ${M.hoi[k]}`);
    // K8 (Codex a378963 mục 1): không lô nào trả xưởng quá số đã nhận.
    if (Number(F.vuot)) bad("K8_tra_qua_nhan", `${F.vuot} lô trả xưởng nhiều hơn số đã nhận`);
    // K7: nợ từng NCC = tiền ghi tay + từng lô làm tròn((nhận − trả) × giá). Số nhận, số trả lấy từ mô hình; chỉ giá lô đọc từ máy chủ.
    const no = Object.assign({}, this.tien), ch = {};
    for (const x of F.lo) { const z = this.lo[x.id] || { nhan: 0, tra: {} }, n = {}; for (const k in z.tra) n[k] = (n[k] || 0) - z.tra[k]; for (const k in z.mua || {}) n[k] = (n[k] || 0) + z.mua[k];
      if (z.ncc) n[z.ncc] = (n[z.ncc] || 0) + z.nhan;
      const nd = this.so.nccDong[x.l] || this.so.nccDon[x.o]; if (x.l && nd && nd !== this.so.ncc[3]) n[nd] = (n[nd] || 0) + (M.nhan[`${x.l}|${x.s}|${x.no}`] || 0) / 1000;
      for (const k in n) if (Math.abs(n[k]) > 1e-9) { if (x.c === null) ch[k] = (ch[k] || 0) + 1; else no[k] += Math.sign(n[k]) * Math.round(Math.abs(n[k]) * Number(x.c)); } }
    { const co = new Set(); for (const x of F.mon) { const k = `${x.l}|${x.s}|${x.no}`, n = (M.mon[k] || 0) / 1000; co.add(k); if (x.n !== (this.so.nccDong[x.l] || this.so.nccDon[x.o])) bad("K7_hang_nham", `phần hàng ${k} ghi sai NCC`);
        if (Math.abs(n) > 1e-9) { if (x.c === null) ch[x.n] = (ch[x.n] || 0) + 1; else no[x.n] += Math.sign(n) * Math.round(Math.abs(n) * Number(x.c)); this.dem["phần hàng giao nhầm chưa theo dõi kho"] = (this.dem["phần hàng giao nhầm chưa theo dõi kho"] || 0) + 1; } }
      for (const k in M.mon) { const o = F.l.find(l => l.id === k.split("|")[0]).o, n = this.so.nccDong[k.split("|")[0]] || this.so.nccDon[o]; if (M.mon[k] && n && n !== this.so.ncc[3] && !co.has(k)) bad("K7_hang_nham", `phần hàng ${k} không vào sổ NCC`); } }
    for (const k in no) { if (Number(F.ncc[k][0]) !== no[k]) bad("K7_no_ncc", `NCC ${this.so.ncc.indexOf(k)}: máy chủ ${F.ncc[k][0]}, mô hình ${no[k]}`); if (Number(F.ncc[k][1]) !== (ch[k] || 0)) bad("K7_cho_gia", `NCC ${this.so.ncc.indexOf(k)}: máy chủ ${F.ncc[k][1]} lô chờ giá, mô hình ${ch[k] || 0}`); }
    this.so.lech.splice(0).forEach(d => bad("K5_tien_khac", d));
    return v;
  }
}
module.exports = { noi, Kho };
