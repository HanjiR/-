// Bài thử nhap_so.mjs và xoa_ban_thu.sql. Chạy qua chay.sh. Mỗi ca dùng một cơ sở dữ liệu chép từ bản gốc trống.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { spawn, spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url";
import { readTabs, buildBook, buildSql, mask, NhapLoi, uid } from "../../nhap-so/nhap_so.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../../.."), CLI = path.join(ROOT, "supabase/nhap-so/nhap_so.mjs");
const { PGH, PGPT } = process.env, TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hh86-ns-"));
process.on("exit", () => fs.rmSync(TMP, { recursive: true, force: true }));
let dat = 0, truot = 0, n = 0;
const ok = (name, c, d = "") => { n++; if (c) { dat++; console.log(`ĐẠT  ${n} ${name}`); } else { truot++; console.log(`TRƯỢT ${n} ${name} ${String(d).slice(0, 700)}`); } };
const psql = (db, sql) => { const r = spawnSync("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", db], { input: sql, encoding: "utf8", maxBuffer: 1 << 28 }); return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr }; };
const q = (db, sql) => { const r = psql(db, sql); if (!r.ok) throw new Error(r.err); return r.out; };
let dbn = 0;
const fresh = (mau = "goc") => { const d = "ca" + ++dbn; const r = spawnSync("sudo", ["-u", "postgres", "createdb", "-h", PGH, "-p", PGPT, "-T", mau, d], { encoding: "utf8" }); if (r.status) throw new Error(r.stderr); return d; };
const FP = `select md5(string_agg(t || ':' || h, '|' order by t)) from (select tablename t, (xpath('/row/h/text()', query_to_xml(format('select coalesce(md5(string_agg(x::text, ''|'' order by x::text)), '''') h from public.%I x', tablename), false, true, '')))[1]::text h from pg_tables where schemaname = 'public') z`;
const SEQ = `select last_value || ',' || is_called from public.orders_order_no_seq`;

// ------------------------------------------------ Sổ giả viết tay, số kỳ vọng tính tay
const BASE = {
  App_NhomKhach: ["ma_nhom,ten,so_ngay_no,chu_ky_ngay", "nha_hang,Nhà hàng,7,7", "dai_ly,Đại lý,14,"],
  App_KhachHang: ["ma_kh,ten,ma_nhom,sdt,so_ngay_no,thu_them_phan_tram", `KH-A,"Quán ""O'Mẫu"", A",nha_hang,0900 000 001,,0`, "KH-B,Đại lý Mẫu B,dai_ly,0900 000 002,10,", "KH-C,Khách Mẫu C,nha_hang,,,"],
  App_SanPham: ["sku,ten,don_vi,gia_von_mac_dinh", "CM-1,Chả mực (giả),kg,50.000", "HOP,Hộp quà (giả),cai,20000"],
  App_NoDauKy: ["ma_no,ma_kh,so_tien,ngay_phat_sinh,han_tra,nguon_bang_chung,ghi_chu_bang_chung,ghi_chu", "NO-1,KH-A,300.000,01/11/2026,10/11/2026,zalo,Tin nhắn giả ngày 01/11,"],
  App_DonHang: ["ma_don,ma_kh,ngay_dat,ngay_giao,trang_thai,sku,so_luong,don_gia,gia_von,thu_them_phan_tram,chiet_khau_don,han_tra,cuoc_hh86_chiu,lo_hang,ghi_chu,nguon",
    'D1,KH-A,20/11/2026,21/11/2026,da_giao,CM-1,"2,5",100000,50000,0,,,,,,GD-1',                 // 250.000, vốn 125.000
    "D2,KH-A,,25/11/2026,da_giao,CM-1,2,100.000,60.000,0,20000,30/12/2026,30000,Lô 60,,GD-2",      // 280.000 = 200.000 + 100.000 − 20.000
    "D2,KH-A,,25/11/2026,da_giao,HOP,4,25000,20000,0,20000,30/12/2026,30000,,ghi chú riêng,GD-3",  // vốn 120.000 + 80.000
    "D3,KH-B,,01/12/2026,da_giao,CM-1,10,100000,50000,\"4,5\",,,,,,GD-4",                          // 1.000.000 + 45.000, vốn 500.000
    "D4,KH-B,19/12/2026,20/12/2026,da_giao,CM-1,1,100000,50000,0,,,,,,GD-5",                       // sau ngày chốt: 100.000
    "D5,KH-C,20/12/2026,,chua_giao,CM-1,3,100000,60000,0,,,,Lô 60,,GD-6"],
  App_ThuTien: ["ma_thu,loai,ngay,ma_kh,so_tien,hinh_thuc,ma_don,ma_coc,chung_tu,ghi_chu,nguon",
    "T1,thu,22/11/2026,KH-A,400000,chuyen_khoan,,,CK giả 01,,GD-7",   // 300.000 nợ đầu kỳ + 100.000 vào D1 (còn 150.000)
    "T2,thu,26/11/2026,KH-A,280000,tien_mat,D2,,,,GD-8",              // chỉ định D2: hết D2, D1 vẫn còn 150.000
    "C1,coc,30/11/2026,KH-B,500000,chuyen_khoan,D3,,,,GD-9",
    "T3,thu,19/12/2026,KH-B,936000,tien_mat,,,,,GD-11"],              // D3 còn 109.000
};
// Đến 20/12 (hết sổ): tiền hàng 250.000 + 280.000 + 1.000.000 + 100.000 = 1.630.000; vốn 125.000 + 200.000 + 500.000 + 50.000 = 875.000;
// nợ D1 150.000 + D3 109.000 + D4 100.000 = 359.000 (nợ đầu kỳ đã hết); đã thu T1 + T2 + T3, không gồm cọc
const PT = { den_ngay: "20/12/2026", tien_hang: 1630000, gia_von: 875000, lai_gop: 755000, phai_thu: 359000, phai_thu_gom_no_dau_ky: true, da_thu: 1616000, coc_con: 500000, tra_truoc: 0, sai_so: 0 };
// Đến 18/12 (giữa sổ, chưa có T3 và D4): nợ 150.000 + 1.045.000
const PT18 = { ...PT, den_ngay: "18/12/2026", tien_hang: 1530000, gia_von: 825000, lai_gop: 705000, phai_thu: 1195000, da_thu: 680000 };
let dn = 0;
const write = tabs => { const d = path.join(TMP, "so" + ++dn); fs.mkdirSync(d); for (const [k, v] of Object.entries(tabs)) fs.writeFileSync(path.join(d, k + ".csv"), v.join("\n") + "\n"); return d; };
const edit = (tab, from, to) => { const t = structuredClone(BASE); const i = t[tab].findIndex(x => x.includes(from)); if (i < 0) throw new Error("không thấy " + from); t[tab][i] = t[tab][i].replace(from, to); return t; };
const BD = "20/11/2026", bd = "2026-11-20";   // ngày bắt đầu sổ giả
const cli = (...a) => { const r = spawnSync("node", [CLI, ...a, ...(a.includes("--bat-dau-so") ? [] : ["--bat-dau-so", BD])], { encoding: "utf8" }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
const jf = o => { const f = path.join(TMP, `pt${++dn}.json`); fs.writeFileSync(f, JSON.stringify(o)); return f; };
const gen = (tabs, pt, ...f) => { const ra = path.join(TMP, `s${++dn}.sql`); const r = cli("sql", "--vao", write(tabs), "--ptkd", jf(pt), "--ra", ra, ...f); return { ...r, sql: r.ok ? fs.readFileSync(ra, "utf8") : "", ra }; };

console.log("== A. Chạy thử (luôn hủy)");
const thu = gen(BASE, PT18); ok("Sổ giả hợp lệ, viết được SQL chạy thử", thu.ok, thu.out);
ok("Tệp SQL chỉ chủ máy đọc được (0600)", (fs.statSync(thu.ra).mode & 0o777) === 0o600);
const d1 = fresh(), fp0 = q(d1, FP), sq0 = q(d1, SEQ);
let r = psql(d1, thu.sql);
ok("Chạy thử: đi hết mọi đối chiếu rồi tự hủy", !r.ok && r.err.includes("HH86_NHAP_THU_XONG_DA_HUY"), r.err);
ok("Chạy thử báo khớp cả 7 số PTKD", (r.err.match(/"khop"\s*:\s*true/g) || []).length === 7 && !/"khop"\s*:\s*false/.test(r.err), r.err);
ok("Chạy thử: báo số dòng nằm sau ngày chốt", /LƯU Ý: 1 đơn đã giao và 1 khoản tiền có ngày sau ngày chốt PTKD 18\/12\/2026 \(muộn nhất 20\/12\/2026\)/.test(thu.out), thu.out);
ok("Chạy thử không để lại dòng nào", q(d1, FP) === fp0);
ok("Chạy thử không làm nhảy bộ đếm số đơn", q(d1, SEQ) === sq0, q(d1, SEQ));

console.log("== B. Nhập thật trên cụm tạm");
const that = gen(BASE, PT, "--that"); r = psql(d1, that.sql); ok("Nhập thật: lưu được", r.ok, r.err);
const g = (name, sql, want) => { const v = q(d1, sql); ok(name, v === want, `được ${v}, cần ${want}`); };
g("Số đơn 1..5 theo ngày giao, đơn kế tiếp là 6", `select string_agg(order_no || '=' || split_part(note, ' ', 2), ',' order by order_no) || '|' || (select last_value || ',' || is_called from public.orders_order_no_seq) from public.orders`, "1=D1,2=D2,3=D3,4=D4,5=D5|5,true");
g("Ngày giao gốc, ngày đặt gốc", `select string_agg(ordered_on || '/' || coalesce(delivery_on::text, '-'), ' ' order by order_no) from public.orders`, "2026-11-20/2026-11-21 2026-11-25/2026-11-25 2026-12-01/2026-12-01 2026-12-19/2026-12-20 2026-12-20/-");
g("Giờ xác nhận giao là lúc nhập (chủ chọn, không tắt chốt)", `select bool_and(private.vn_today(delivered_at) = private.vn_today()) from public.orders where status = 'delivered'`, "t");
g("Hạn trả: theo nhóm, ghi rõ, theo khách", `select string_agg(o.order_no || ':' || r.due_on, ' ' order by o.order_no) from public.receivables r join public.orders o on o.id = r.order_id`, "1:2026-11-28 2:2026-12-30 3:2026-12-11 4:2026-12-30");
g("Nợ đầu kỳ được trừ trước, D1 còn 150.000, D2 hết, D3 còn 109.000, D4 còn 100.000", `select string_agg(coalesce(o.order_no::text, 'dauky') || ':' || b.total_outstanding::bigint, ' ' order by o.order_no nulls first) from public.receivable_balances b left join public.orders o on o.id = b.order_id`, "dauky:0 1:150000 2:0 3:109000 4:100000");
g("Cọc còn giữ 500.000, không còn tiền trả trước", `select (select sum(held) from public.deposits_held) || '|' || (select count(*) from public.customer_credits)`, "500000|0");
g("Ngày thu gốc", `select string_agg(paid_on::text, ' ' order by paid_on) from public.payments`, "2026-11-22 2026-11-26 2026-11-30 2026-12-19");
g("Lãi gộp tháng 11 theo báo cáo của app: 530.000 − 325.000", `select (j->>'revenue') || '|' || (j->>'cost') from (select private.month_figures('2026-11-01') j) x`, "530000|325000");
g("Báo cáo tháng 12: 1.100.000 − 550.000, không thiếu giá vốn, không chờ duyệt lãi", `select (j->>'revenue') || '|' || (j->>'cost') || '|' || coalesce(j->>'missing_cost_lines', '?') || '|' || (select count(*) from public.orders where profit_approved_at is null) from (select private.month_figures('2026-12-01') j) x`, "1100000|550000|0|0");
g("Tên khách có dấu nháy vào đúng nguyên văn", `select name from public.customers where code = 'KH-A'`, `Quán "O'Mẫu", A`);
g("Người ghi là chủ", `select count(*) from public.orders where created_by is distinct from '00000000-0000-0000-0000-00000000000a'`, "0");
g("Mọi chốt vẫn bật, cả ở bảng đơn", `select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal and t.tgenabled <> 'O'`, "0");
const NEW = (cust, oid) => `begin; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true); set local role authenticated;
insert into public.orders (id, customer_id, status, delivery_on) values ('${oid}', '${uid("khach", cust)}', 'draft', private.vn_today());
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('${oid}', 'CM-1', 1, 100000, 'manual');
select 'VON=' || unit_cost || '/' || source from public.order_line_costs c join public.order_lines l on l.id = c.order_line_id where l.order_id = '${oid}'; rollback;`;
const von = (db, c) => (q(db, NEW(c, "99999999-0000-4000-8000-000000000001")).match(/VON=(\S+)/) || [])[1];
ok("Đơn mới của khách từng lấy lô 60.000: giá vốn mặc định 50.000, không nhớ lô", von(d1, "KH-A") === "50000/product" && von(d1, "KH-C") === "50000/product", von(d1, "KH-A"));
const d1b = fresh(); r = psql(d1b, that.sql.replaceAll("'product', 'change'", "'owner', 'change'"));
ok("Đối chứng: ghi nguồn là chủ chỉnh thì đơn mới nhớ lô 60.000 (bài trên bắt được thật)", r.ok && von(d1b, "KH-A") === "60000/customer", r.err + von(d1b, "KH-A"));

console.log("== C. Chặn nhập sai");
const fp1 = q(d1, FP); r = psql(d1, that.sql);
ok("Nhập lần hai bị từ chối", !r.ok && r.err.includes("HH86_NHAP_DA_CO_DU_LIEU"), r.err); ok("Lần hai không đổi gì", q(d1, FP) === fp1);
const d2 = fresh(), sai = (name, sql, code) => { const x = psql(d2, sql); ok(name, !x.ok && x.err.includes(code) && q(d2, FP) === fp0 && q(d2, SEQ) === sq0, x.err); };
for (const k of ["tien_hang", "gia_von", "phai_thu", "da_thu", "coc_con", "tra_truoc"]) sai(`Lệch PTKD 1 đồng ở ${k}: không lưu`, gen(BASE, { ...PT, [k]: PT[k] + 1, lai_gop: PT.lai_gop + (k === "tien_hang" ? 1 : k === "gia_von" ? -1 : 0) }, "--that").sql, "HH86_NHAP_LECH_PTKD");
sai("Đảo thứ tự (thu trước, giao sau): khác mô hình, không lưu", (() => { const L = that.sql.split("\n"), i = L.findIndex(x => x.includes("Sổ: T2")), x = L.splice(i, 1)[0].replace(`'${uid("don", "D2")}'`, "null"); L.splice(L.findIndex(y => y.startsWith("-- 5.")) + 1, 0, x); return L.join("\n"); })(), "HH86_NHAP_LECH");
sai("Sửa giá vốn một dòng trong SQL: không lưu", that.sql.replace("60000, 'product'", "61000, 'product'"), "HH86_NHAP_LECH");
sai("Thiếu một khoản cọc: không lưu", that.sql.split("\n").filter(x => !x.includes("Sổ: C1")).join("\n"), "HH86_NHAP_LECH");
sai("Đơn bị áp thu thêm 4,5%: không lưu", that.sql.replace("'draft', 0, 0,", "'draft', 450, 0,"), "HH86_NHAP_LECH");
{ const d = fresh(); q(d, "insert into public.customer_groups (code, name) values ('co_san', 'Có sẵn')"); r = psql(d, that.sql); ok("Máy chủ đã có nhóm khách: không nhập", !r.ok && r.err.includes("HH86_NHAP_DA_CO_DU_LIEU"), r.err); }
{ const x = gen(BASE, { ...PT, phai_thu_gom_no_dau_ky: null }, "--that"); ok("Chưa biết phải thu gồm nợ đầu kỳ chưa: không cho nhập thật", !x.ok && x.out.includes("chưa được nhập thật"), x.out); }
{ // Đầu kỳ 1.000.000 nên đến 18/12 còn nợ đầu kỳ: hai cách tính phải khác nhau
  const x = gen(edit("App_NoDauKy", "300.000", "1.000.000"), { ...PT, phai_thu_gom_no_dau_ky: null }); r = psql(d2, x.sql);
  ok("Chưa biết: chạy thử báo cả hai cách tính", /phai_thu_neu_da_gom_no_dau_ky/.test(r.err) && /phai_thu_neu_chua_gom_no_dau_ky/.test(r.err) && r.err.includes("DA_HUY"), r.err);
  const v = k => Number((r.err.match(new RegExp(`${k}"[^}]*?"may_chu"\\s*:\\s*(\\d+)`)) || [])[1]);
  ok("Hai cách tính: gồm nợ đầu kỳ 1.059.000, không gồm 459.000", v("phai_thu_neu_da_gom_no_dau_ky") === 1059000 && v("phai_thu_neu_chua_gom_no_dau_ky") === 459000, r.err); }
{ // Mục 8: gọi thẳng buildSql
  const T = readTabs(write(BASE)), pt = { ...PT, den_ngay: "2026-12-20" }, thu = o => { try { buildSql(buildBook(T, o.sach), o.sql); return "có SQL"; } catch (e) { if (!(e instanceof NhapLoi)) throw e; return e.message; } };
  ok("Hàm tạo SQL: có PTKD mà sổ không có ngày chốt thì từ chối", /khác ngày PTKD/.test(thu({ sach: { batDau: bd }, sql: { real: true, ptkd: { ...pt, tien_hang: 999999 } } })));
  ok("Hàm tạo SQL: ngày chốt khác ngày PTKD thì từ chối", /khác ngày PTKD/.test(thu({ sach: { batDau: bd, checkDate: "2026-12-19" }, sql: { ptkd: pt } })));
  { const sai = [{ batDau: bd, checkDate: "25/11/2026" }, { batDau: BD }, { batDau: bd, checkDate: "2026-11-31" }, { batDau: bd, checkDate: "2026-11-25 " }, { batDau: bd, checkDate: "" }].map(s => thu({ sach: s, sql: {} }));
    ok("Dựng sổ: ngày sai dạng (25/11/2026, 31/11, thừa khoảng trắng, rỗng) đều bị từ chối", sai.every(x => /yyyy-mm-dd/.test(x)), sai); }
  ok("Hàm tạo SQL: ngày PTKD sai dạng, dù trùng nhau, bị từ chối", /yyyy-mm-dd/.test((() => { const B = buildBook(T, { batDau: bd, checkDate: "2026-12-18" }); B.checkDate = "18/12/2026"; try { buildSql(B, { ptkd: { ...pt, den_ngay: "18/12/2026" } }); return "có SQL"; } catch (e) { return e.message; } })()));
  ok("Hàm tạo SQL: nhập thật không có PTKD thì từ chối", /phải có số PTKD/.test(thu({ sach: { batDau: bd, checkDate: "2026-12-20" }, sql: { real: true } })));
  ok("Đối chứng: ngày chốt trùng ngày PTKD thì tạo được", thu({ sach: { batDau: bd, checkDate: "2026-12-20" }, sql: { real: true, ptkd: pt } }) === "có SQL"); }
for (const k of ["da_thu", "coc_con", "tra_truoc"]) { const x = gen(BASE, { ...PT, [k]: null }, "--that"); ok(`Chưa có số ${k}: không cho nhập thật`, !x.ok && x.out.includes(`chưa có ${k}`), x.out); }
{ r = psql(d2, gen(BASE, { ...PT, da_thu: null, coc_con: null, tra_truoc: null }).sql); ok("Chưa có ba số tiền thu: chạy thử vẫn in số máy chủ", /"da_thu"[^}]*"may_chu"\s*:\s*1616000/.test(r.err) && /"coc_con"[^}]*"may_chu"\s*:\s*500000/.test(r.err) && /"tra_truoc"[^}]*"may_chu"\s*:\s*0/.test(r.err), r.err); }
{ // Codex 55992f8: khoản ghi thừa nằm sau ngày chốt thì cả 7 số vẫn khớp, nên nhập thật phải không có dòng nào sau ngày chốt
  const x = gen(BASE, PT18, "--that"); ok("Có đơn và khoản tiền sau ngày chốt: không cho nhập thật, dù 7 số đều khớp", !x.ok && /1 đơn đã giao và 1 khoản tiền có ngày sau ngày chốt.*chưa được nhập thật/.test(x.out), x.out);
  const t = structuredClone(BASE); t.App_DonHang = t.App_DonHang.filter(l => !l.startsWith("D4,")); t.App_ThuTien = t.App_ThuTien.filter(l => !l.startsWith("T3,"));
  const y = gen(t, PT18, "--that"); ok("Bỏ hai dòng đó (đơn chưa giao đặt sau ngày chốt thì không sao): nhập thật được", y.ok, y.out);
  t.App_ThuTien.push("C9,coc,19/12/2026,KH-C,1000,tien_mat,D5,,,,GD-40"); const z = gen(t, PT18, "--that"); ok("Chỉ một khoản cọc sau ngày chốt cũng không cho nhập thật", !z.ok && /0 đơn đã giao và 1 khoản tiền/.test(z.out), z.out);
  const T = readTabs(write(BASE)); let e = ""; try { buildSql(buildBook(T, { batDau: bd, checkDate: "2026-12-18" }), { real: true, ptkd: { ...PT18, den_ngay: "2026-12-18" } }); } catch (l) { e = l.message; } ok("Gọi thẳng hàm tạo SQL cũng bị chặn", /chưa được nhập thật/.test(e), e); }
sai("Bảng đối chiếu rỗng: không lưu", that.sql.replace("k(muc, so_ptkd, may_chu, chac);", "k(muc, so_ptkd, may_chu, chac) where false;"), "HH86_NHAP_THIEU_DOI_CHIEU");
sai("Bảng đối chiếu thiếu một dòng: không lưu", that.sql.replace("k(muc, so_ptkd, may_chu, chac);", "k(muc, so_ptkd, may_chu, chac) where k.muc <> 'phai_thu';"), "HH86_NHAP_THIEU_DOI_CHIEU");
ok("Nhập thật mà không có số PTKD: từ chối", !cli("sql", "--vao", write(BASE), "--ra", path.join(TMP, "x.sql"), "--that").ok);
ok("Thư mục CSV trong repo: từ chối", cli("kiem", "--vao", HERE).out.includes("NGOÀI repo"));
ok("Tệp SQL trong repo: từ chối, không tạo tệp", cli("sql", "--vao", write(BASE), "--ra", path.join(ROOT, "x-nhap.sql")).out.includes("NGOÀI repo") && !fs.existsSync(path.join(ROOT, "x-nhap.sql")));

console.log("== D. Kiểm từng ô");
const bad = (name, tabs, re) => { const x = cli("kiem", "--vao", write(tabs)); ok(name, !x.ok && re.test(x.out), x.out); };
bad("Thu thêm để trống", edit("App_DonHang", "50000,0,,,,,,GD-1", "50000,,,,,,,GD-1"), /App_DonHang dòng 2, cột thu_them_phan_tram: bắt buộc/);
bad("Giá vốn để trống", edit("App_DonHang", "100000,50000,0,,,,,,GD-1", "100000,,0,,,,,,GD-1"), /dòng 2, cột gia_von: bắt buộc/);
bad("Số lượng 1.200 (không rõ 1,2 hay 1200)", edit("App_DonHang", '"2,5"', "1.200"), /cột so_luong: số lẻ phải dùng dấu ","/);
bad("Số lượng âm (trả hàng)", edit("App_DonHang", '"2,5"', "-1"), /cột so_luong/);
bad("Số lượng 0", edit("App_DonHang", '"2,5"', "0"), /so_luong phải lớn hơn 0/);
bad("Hộp lẻ 1,5 cái", edit("App_DonHang", "HOP,4,", 'HOP,"1,5",'), /số nguyên/);
bad("Ngày 31/11", edit("App_DonHang", "20/11/2026,21/11/2026", "20/11/2026,31/11/2026"), /cột ngay_giao/);
bad("Ngày giao tương lai", edit("App_DonHang", "20/11/2026,21/11/2026", "20/11/2026,21/11/2099"), /tương lai/);
bad("Khách không có trong danh sách", edit("App_DonHang", "D1,KH-A", "D1,KH-Z"), /ma_kh không có/);
bad("Sản phẩm không có trong danh sách", edit("App_DonHang", "da_giao,CM-1", "da_giao,CM-9"), /sku không có/);
bad("Hai dòng cùng đơn khác ngày giao", edit("App_DonHang", "D2,KH-A,,25/11/2026,da_giao,HOP", "D2,KH-A,,26/11/2026,da_giao,HOP"), /ngay_giao khác dòng 3/);
bad("Trùng mã thu", edit("App_ThuTien", "T2,thu", "T1,thu"), /ma_thu trùng/);
bad("Thu cho đơn của khách khác", edit("App_ThuTien", "tien_mat,D2", "tien_mat,D3"), /đơn của khách khác/);
// Mục 1: T2 là 280.000 tiền mặt ngày 26/11, nguồn GD-8; T1 có chứng từ "CK giả 01", nguồn GD-7
{ const them = (...l) => { const t = structuredClone(BASE); t.App_ThuTien.push(...l); return t; };
  bad("Chép trùng cả nguồn", them("T9,thu,26/11/2026,KH-A,280000,tien_mat,,,,,gd-8"), /dòng 3 \(T2\) và dòng 6 \(T9\): cùng ma_kh, so_tien, ngay, loai, nguon\. Một giao dịch bị chép hai lần/);
  bad("Chép trùng chứng từ, nguồn khác", them("T9,thu,22/11/2026,KH-A,400000,tien_mat,,,ck  GIẢ 01,,GD-99"), /ngay, loai, chung_tu\. Một giao dịch/);
  const cung = them("T9,thu,22/11/2026,KH-A,400000,chuyen_khoan,,,CK giả 01,,GD-7"), x = cli("kiem", "--vao", write(cung), "--giao-dich-that", "T1,T9"); ok("Trùng hẳn thì khai --giao-dich-that cũng không qua", !x.ok && /Một giao dịch bị chép hai lần/.test(x.out), x.out);
  const nghi = them("T9,thu,26/11/2026,KH-A,280000,tien_mat,,,,,GD-98"); bad("Trùng khách, ngày, loại, số tiền nhưng khác nguồn: dừng, liệt kê, chỉ cách khai", nghi, /Nghi chép trùng.*--giao-dich-that T2,T9/);
  const y = cli("kiem", "--vao", write(nghi), "--giao-dich-that", "T2,T9"); ok("Khai rõ hai giao dịch thật thì qua", y.ok, y.out);
  r = gen(nghi, PT, "--that", "--giao-dich-that", "T2,T9"); sai("Khai nhầm một giao dịch chép trùng: vẫn bị chặn ở tổng đã thu và tiền trả trước", r.sql, "HH86_NHAP_LECH_PTKD");
  bad("Cùng chứng từ ghi vừa là thu vừa là cọc, khác ngày: dừng", them("C9,coc,23/11/2026,KH-A,400000,chuyen_khoan,D2,,CK giả 01,,GD-97"), /T1\) và dòng 6 \(C9\): cùng ma_kh, so_tien, chung_tu\. Nghi chép trùng/);
  { const t = them("T8,thu,26/11/2026,KH-B,1000,tien_mat,,,CK 1 23,,GD-81", "T9,thu,26/11/2026,KH-B,1000,tien_mat,,,CK 12 3,,GD-82"), z = cli("kiem", "--vao", write(t), "--giao-dich-that", "T8,T9"); ok("Chứng từ CK 1 23 và CK 12 3 là hai chứng từ khác nhau: khai rõ thì qua", z.ok, z.out);
    bad("Hai chứng từ khác nhau, chưa khai: vẫn dừng để hỏi", t, /T8\) và dòng 7 \(T9\): cùng ma_kh, so_tien, ngay, loai\. Nghi chép trùng/); }
  ok("Khai mã không bị nghi trùng: từ chối", /T3 không bị nghi trùng/.test(cli("kiem", "--vao", write(nghi), "--giao-dich-that", "T2,T9,T3").out));
  ok("Khai mã không có trong tab: từ chối", /không có ma_thu T77/.test(cli("kiem", "--vao", write(nghi), "--giao-dich-that", "T2,T77").out));
  { // Codex 55992f8 lỗi 2: D0, D1, D2 mỗi đơn 100.000; một lần chuyển 200.000 chia đều cho D1 và D2
    const t = structuredClone(BASE), don = (m, d) => `${m},KH-A,,${d}/11/2026,da_giao,CM-1,1,100000,50000,0,,,,,,GD-${m}`; t.App_NoDauKy = t.App_NoDauKy.slice(0, 1);
    t.App_DonHang = [t.App_DonHang[0], don("D0", 21), don("D1", 22), don("D2", 23)]; const tien = (m, d) => `${m},thu,24/11/2026,KH-A,100000,chuyen_khoan,${d},,CK 77,,GD-77`; t.App_ThuTien = [t.App_ThuTien[0], tien("T1", "D1"), tien("T2", "D2")];
    bad("Một lần chuyển chia đều cho hai đơn, chưa khai: dừng để hỏi", t, /T1\) và dòng 3 \(T2\).*Nghi chép trùng.*--giao-dich-that T1,T2/);
    const pt = { ...PT, tien_hang: 300000, gia_von: 150000, lai_gop: 150000, phai_thu: 100000, da_thu: 200000, coc_con: 0, tra_truoc: 0 }, z = gen(t, pt, "--that", "--giao-dich-that", "T1,T2"), d = fresh(), y = psql(d, z.sql);
    const no = z.ok && y.ok ? q(d, "select string_agg(split_part(o.note, ' ', 2) || ':' || b.total_outstanding::bigint, ' ' order by o.order_no) from public.receivable_balances b join public.orders o on o.id = b.order_id") : z.out + y.err;
    ok("Khai rõ thì nhập được: D1, D2 hết nợ, D0 còn 100.000", no === "D0:100000 D1:0 D2:0", no);
    for (const [ten, x] of [["cùng một đơn", "D1"], ["một dòng để trống đơn", ""]]) { const u = structuredClone(t); u.App_ThuTien[2] = tien("T2", x); const v = cli("kiem", "--vao", write(u), "--giao-dich-that", "T1,T2"); ok(`Cùng chứng từ, ${ten}: vẫn chặn dù đã khai`, !v.ok && /Một giao dịch bị chép hai lần/.test(v.out), v.out); } }
  ok("Khác số tiền, cùng ngày, cùng nguồn: không nghi (một lần chuyển chia nhiều đơn)", cli("kiem", "--vao", write(them("T9,thu,26/11/2026,KH-A,100000,tien_mat,,,,,GD-8"))).ok); }
// Trừ cọc: không nhập, kể cả đúng ngày hôm nay (Codex 55992f8 lỗi 1)
{ const HN = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), tc = (...l) => { const t = structuredClone(BASE); t.App_ThuTien.push(...l); return t; };
  bad("Trừ cọc đúng ngày hôm nay: từ chối", tc(`TC1,tru_coc,${HN},KH-B,209000,,D3,C1,,,GD-10`), /App_ThuTien dòng 6: trừ cọc không nhập bằng kịch bản.*KHÔNG đổi thành thu/);
  bad("Trừ cọc ngày cũ: từ chối", tc("TC1,tru_coc,05/12/2026,KH-B,209000,,D3,C1,,,GD-10"), /App_ThuTien dòng 6: trừ cọc không nhập bằng kịch bản/);
  bad("Một lần trừ cọc chép thêm thành khoản thu cùng chứng từ (ví dụ của Codex): dừng cả hai", tc(`TC1,tru_coc,${HN},KH-B,100000,,D3,C1,CK01,,GD-10`, `T9,thu,${HN},KH-B,100000,chuyen_khoan,D3,,CK01,,GD-12`), /dòng 6: trừ cọc không nhập[^]*dòng 6 \(TC1\) và dòng 7 \(T9\)[^]*chung_tu\. Nghi chép trùng/);
  bad("Dòng thu mà điền ma_coc: từ chối", tc("T9,thu,20/12/2026,KH-B,1000,tien_mat,,C1,,,GD-12"), /dòng 6: ma_coc phải để trống/); }
// Mục 2: D3 của KH-B giao 01/12, D4 giao 20/12, D5 của KH-C chưa giao
bad("Thu chỉ định đơn 20/12 mới giao", edit("App_ThuTien", "T3,thu,19/12/2026,KH-B,936000,tien_mat,,", "T3,thu,19/12/2026,KH-B,936000,tien_mat,D4,"), /App_ThuTien dòng 5: D4 đến 20\/12\/2026 mới giao.*ghi loai = coc/);
bad("Thu chỉ định đơn chưa giao", (() => { const t = structuredClone(BASE); t.App_ThuTien.push("T9,thu,20/12/2026,KH-C,1000,tien_mat,D5,,,,GD-20"); return t; })(), /dòng 6: D5 chưa giao/);
{ const x = cli("kiem", "--vao", write(edit("App_ThuTien", "T2,thu,26/11/2026", "T2,thu,25/11/2026"))); ok("Thu đúng ngày giao, chỉ định đơn đó: hợp lệ (giao trước, thu sau)", x.ok && !x.out.includes("LƯU Ý"), x.out); }
{ const x = cli("kiem", "--vao", write(edit("App_ThuTien", "KH-A,280000", "KH-A,290000"))); ok("Thu nhiều hơn số đơn được chỉ định còn nợ: báo lưu ý đúng dòng", x.ok && /LƯU Ý[^]*App_ThuTien dòng 3: 290000 đ cho D2 .*chỉ còn nợ 280000 đ/.test(x.out), x.out); }
bad("Tiền lẻ", edit("App_ThuTien", "400000", '"400000,5"'), /cột so_tien/);
bad("Loại hoàn tiền chưa có", edit("App_ThuTien", "T2,thu", "T2,hoan"), /cột loai/);
bad("Cọc ghi sau khi đơn đã giao", edit("App_ThuTien", "coc,30/11/2026", "coc,02/12/2026"), /cọc cho đơn đã giao/);
bad("Nợ đầu kỳ đúng ngày bắt đầu sổ", edit("App_NoDauKy", "01/11/2026,10/11/2026", "20/11/2026,25/11/2026"), /ngay_phat_sinh phải trước ngày bắt đầu sổ/);
bad("Nợ đầu kỳ 20/12 của khách chưa có giao dịch nào (Codex mục 3)", (() => { const t = structuredClone(BASE); t.App_KhachHang.push("KH-D,Khách Mẫu D,nha_hang,,,"); t.App_NoDauKy.push("NO-2,KH-D,300000,20/12/2026,21/12/2026,zalo,giả,"); return t; })(), /App_NoDauKy dòng 3: ngay_phat_sinh phải trước/);
{ const x = (b, pt) => cli("kiem", "--vao", write(BASE), "--bat-dau-so", b, ...(pt ? ["--ptkd", jf(PT18)] : []));
  ok("Không khai ngày bắt đầu sổ: từ chối", !x("").ok && x("").out.includes("--bat-dau-so"));
  ok("Ngày bắt đầu sổ sau giao dịch sớm nhất: từ chối, chỉ đúng dòng và cột", /App_DonHang dòng 2: ngay_dat trước ngày bắt đầu sổ 21\/11\/2026/.test(x("21/11/2026").out));
  ok("Khoản thu trước ngày bắt đầu sổ: từ chối", /App_ThuTien dòng 2: ngay trước ngày bắt đầu sổ/.test(x("25/11/2026").out));
  { const t = structuredClone(BASE); ["App_DonHang", "App_ThuTien"].forEach(n => { t[n] = t[n].slice(0, 1); }); t.App_NoDauKy[1] = t.App_NoDauKy[1].replace("01/11/2026,10/11/2026", "25/12/2098,31/12/2098");
    const y = cli("kiem", "--vao", write(t), "--bat-dau-so", "30/12/2098"); ok("Sổ bắt đầu ở tương lai kèm nợ đầu kỳ tương lai, không kèm PTKD: từ chối", !y.ok && /Ngày bắt đầu sổ 30\/12\/2098 ở tương lai/.test(y.out), y.out); }
  { const y = cli("kiem", "--vao", write(BASE), "--ptkd", jf({ ...PT, den_ngay: "31/12/2098" })); ok("Ngày chốt PTKD ở tương lai: từ chối", !y.ok && /Ngày chốt 31\/12\/2098 ở tương lai/.test(y.out), y.out); }
  ok("Ngày bắt đầu sổ sau ngày chốt: từ chối", /sau ngày chốt/.test(x("19/12/2026", true).out)); }
bad("Cột lạ (ví dụ tra_hang)", edit("App_ThuTien", ",nguon", ",nguon,tra_hang"), /cột lạ tra_hang/);
bad("Thiếu cột", edit("App_ThuTien", ",ma_coc", ""), /thiếu cột ma_coc/);
{ const t = structuredClone(BASE); t.App_DonHang.push("D6,KH-A,,21/11/2026,da_giao,CM-1,1,100000,50000,0,,,,,,GD-12"); bad("Hai khoản nợ cùng ngày, tiền không đủ trả hết: đòi ma_don", t, /cùng ngày 21\/11\/2026.*ghi rõ ma_don/);
  t.App_ThuTien[1] = t.App_ThuTien[1].replace("chuyen_khoan,,", "chuyen_khoan,D1,"); ok("Ghi rõ ma_don vẫn phải trừ hết nợ rõ ràng: hợp lệ", cli("kiem", "--vao", write(t)).ok); }

console.log("== E. Che khách");
{ const bc = path.join(TMP, "bc.json"), x = gen(BASE, PT, "--that", "--che", "--bang-che", bc);
  const lo = ["O''Mẫu", "Mẫu B", "Mẫu C", "0900 000", "KH-A", "KH-B", "CK giả", "Tin nhắn", "ghi chú riêng", "Lô 60", "GD-", "NO-1,", "Sổ: D1", "Sổ: T1"].filter(s => x.sql.includes(s));
  ok("SQL đã che không còn tên, điện thoại, mã, ghi chú, chứng từ", x.ok && !lo.length, x.out + lo);
  ok("Đối chứng: SQL không che có các chữ đó", ["O''Mẫu", "0900 000", "CK giả", "Lô 60"].every(s => that.sql.includes(s)));
  const d = fresh(); r = psql(d, x.sql); ok("Bản che vẫn khớp PTKD và lưu được", r.ok, r.err);
  const T = `select json_build_object('no', (select sum(total_outstanding) from public.receivable_balances), 'hang', (select sum(goods_total) from public.orders), 'thu', (select sum(amount) from public.payments))::text`;
  ok("Bản che giữ nguyên số tiền", q(d, T) === q(d1, T)); ok("Bảng che ghi ngoài repo, đủ 3 khách", Object.keys(JSON.parse(fs.readFileSync(bc)).ma_kh).length === 3); }

{ // Mục 6: nhiều khoản trả trước cùng ngày, rồi giao đơn không đủ dùng hết. Mã thu cố ý không theo thứ tự dòng.
  const t = structuredClone(BASE), ma = ["Z9", "B2", "M5", "A1", "K3", "Y7", "C4", "X8"]; t.App_NoDauKy = t.App_NoDauKy.slice(0, 1); t.App_DonHang = [t.App_DonHang[0], "D1,KH-A,,22/11/2026,da_giao,CM-1,3,100000,50000,0,,,,,,GD-1"];
  t.App_ThuTien = [t.App_ThuTien[0], ...ma.map((m, i) => `${m},thu,21/11/2026,KH-A,${100000 + i},${i % 2 ? "chuyen_khoan" : "tien_mat"},,,,,GD-5${i}`)];
  const pt = { ...PT, tien_hang: 300000, gia_von: 150000, lai_gop: 150000, phai_thu: 0, da_thu: 800028, coc_con: 0, tra_truoc: 500028 };
  const CAP = `select string_agg(p.amount || '>' || o.order_no || ':' || a.goods_part || '+' || a.surcharge_part, ' ' order by p.amount) from public.payment_allocations a join public.payments p on p.id = a.payment_id join public.receivables r on r.id = a.receivable_id join public.orders o on o.id = r.order_id`;
  const kq = [[], ["--che"]].map(f => { const x = gen(t, pt, "--that", ...f), d = fresh(), z = psql(d, x.sql); return z.ok ? q(d, CAP) : x.out + z.err; });
  ok("Trả trước cùng ngày: trừ theo thứ tự dòng sổ", kq[0] === "100000>1:100000+0 100001>1:100001+0 100002>1:99999+0", kq[0]);
  ok("Bản che trừ đúng cùng các khoản như bản gốc", kq[1] === kq[0], kq[1]);
  const x = gen(t, pt, "--that").sql, id = i => x.match(new RegExp(`insert into public.payments [^;]*?values \\('([^']+)'[^;]*, ${100000 + i}, `))[1];
  sai("Máy chủ trừ khác khoản trả trước với mô hình (tổng vẫn đúng): không lưu", x.replaceAll(id(0), "ffffffff" + id(0).slice(8)).replace(/(insert into nhap_phan_bo values\n\(')ffffffff/, `$1${id(0).slice(0, 8)}`), "cặp khoản tiền");
  sai("Đảo tiền giữa hai khoản trả trước, tổng nợ không đổi: không lưu", x.replace(new RegExp(`\\('${id(1)}', ('[^']+'), 100001, 0\\)`), `('${id(3)}', $1, 100001, 0)`), "cặp khoản tiền"); }

console.log("== F. Xóa bản thử");
const coKho = d1;   // bản đã có bảng kho (22/12/2026)
{ const d1 = fresh("goc_chua_kho"); q(d1, that.sql); const g = (name, sql, want) => { const v = q(d1, sql); ok(name, v === want, `được ${v}, cần ${want}`); };
  const goc = fs.readFileSync(path.join(ROOT, "supabase/nhap-so/xoa_ban_thu.sql"), "utf8"), CO = "set hh86.xoa_ban_thu = 'DONG Y XOA BAN THU';\n", KT = "set hh86.ke_toan_thu = 'ketoan@vidu.test';\n";
  const MA = q(d1, "select system_identifier from pg_control_system()"), khai = (thu, chinh) => goc.replace(/(ma_ban_thu   constant text := ')[^']*/, `$1${thu}`).replace(/(ma_ban_chinh constant text := ')[^']*/, `$1${chinh}`);
  const KHAC = "1234567890123456789", xoa = khai(MA, KHAC);
  const chan = (name, sql, code) => { const f = q(d1, FP), x = psql(d1, sql); ok(name, !x.ok && x.err.includes(code) && q(d1, FP) === f, x.err); };
  chan("Đúng máy chủ nhưng không có tài khoản thử: dừng, không xóa", CO + KT + xoa, "HH86_XOA_TAI_KHOAN");
  const TK = `insert into auth.users values ('00000000-0000-0000-0000-00000000000c', 'banhangthu@hh86.test'), ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000c', 'Bán hàng thử', 'sales'), ('00000000-0000-0000-0000-00000000000b', 'Kế toán thử', 'accountant');`;
  q(d1, TK + ` update public.settings set today_limit = 7; insert into public.backup_log (totals) values ('{}');`);
  // 24/12/2026: máy chủ đã có ba bảng chăm khách thì kịch bản tự dừng (chủ chưa duyệt xóa thêm bảng nào). Các ca sau thử trên máy chủ chưa có ba bảng đó.
  chan("Máy chủ đã có ba bảng chăm khách: dừng, không xóa", CO + KT + xoa, "HH86_XOA_BANG_LA");
  const chuaCS = d => q(d, "drop table public.contact_shares, public.assistant_drafts, public.assistant_calls"); chuaCS(d1);
  const daKhai = [...goc.matchAll(/ma_ban_\w+ +constant text := '(\d{19})'/g)].map(x => x[1]); ok("Tệp trong repo đã khai hai mã, khác nhau", daKhai.length === 2 && daKhai[0] !== daKhai[1], daKhai);
  chan("Tệp trong repo, nguyên văn, chạy trên máy chủ khác: dừng, không xóa", CO + KT + goc, "HH86_XOA_KHONG_PHAI_BAN_THU");
  chan("Chưa khai mã: dừng", CO + KT + khai("CHUA_KHAI", "CHUA_KHAI"), "HH86_XOA_CHUA_KHAI_MA");
  chan("Đủ hồ sơ thử nhưng là máy chủ khác (Codex mục 5): dừng, không xóa", CO + KT + khai(KHAC, "9876543210987654321"), "HH86_XOA_KHONG_PHAI_BAN_THU");
  chan("Đủ hồ sơ thử nhưng mã là của bản chính: dừng, báo rõ", CO + KT + khai(KHAC, MA), "ĐÂY LÀ BẢN CHÍNH");
  chan("Khai hai mã giống nhau: dừng", CO + KT + khai(MA, MA), "HH86_XOA_CHUA_KHAI_MA");
  chan("Thiếu cờ đồng ý: dừng, không xóa", KT + xoa, "HH86_XOA_THIEU_CO");
  chan("Không khai email kế toán thử: dừng, không xóa", CO + xoa, "HH86_XOA_TAI_KHOAN");
  { const f = q(d1, FP), x = psql(d1, CO + KT + xoa.replace("begin;", `begin; insert into auth.users values ('00000000-0000-0000-0000-00000000000d', 'khac@vidu.test'); insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000d', 'Người khác', 'marketing');`)); ok("Có hồ sơ khác ngoài 2 tài khoản thử: dừng, không tắt ai", !x.ok && x.err.includes("có tài khoản ngoài 1 chủ") && q(d1, FP) === f, x.err); }
  { const f = q(d1, FP), x = psql(d1, CO + KT + xoa.replace("begin;", `begin; insert into auth.users values ('00000000-0000-0000-0000-00000000000d', 'khac@vidu.test');`)); ok("Có tài khoản đăng nhập lạ chưa có hồ sơ: dừng", !x.ok && x.err.includes("có tài khoản ngoài 1 chủ") && q(d1, FP) === f, x.err); }
  { q(coKho, TK); const f = q(coKho, FP), x = psql(coKho, CO + KT + xoa); ok("Bản đã có bảng kho: script dừng, không xóa", !x.ok && x.err.includes("HH86_XOA_BANG_LA") && q(coKho, FP) === f, x.err); }
  q(d1, "create table public.bang_moi (id int)"); chan("Có bảng lạ: dừng, không xóa", CO + KT + xoa, "HH86_XOA_BANG_LA"); q(d1, "drop table public.bang_moi");
  { const x = psql("goc", "create role nguoi_thuong; set role nguoi_thuong; select system_identifier from pg_control_system();"); ok("Đọc mã máy chủ không cần quyền quản trị cao nhất", x.ok && x.out === MA, x.err); }
  { // Người thứ tư được thêm hồ sơ đúng lúc giữa bước kiểm và bước tắt (Codex 55992f8 lỗi 7)
    const d = fresh("goc_chua_kho"); chuaCS(d); q(d, TK); const kiem = "end $xoa$;\n"; const cham = xoa.replace(kiem, kiem + "select pg_sleep(2);\n");
    const p1 = spawn("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", d]); let e1 = ""; p1.stderr.on("data", c => e1 += c); const xong = new Promise(z => p1.on("close", z)); p1.stdin.end(CO + KT + cham);
    for (let i = 0; i < 60 && q("goc", `select count(*) from pg_stat_activity where datname = '${d}' and wait_event = 'PgSleep'`) !== "1"; i++) await new Promise(z => setTimeout(z, 50));
    const them = psql(d, `insert into auth.users values ('00000000-0000-0000-0000-00000000000d', 'thutu@vidu.test'); insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000d', 'Người thứ tư', 'marketing');`);
    const ma = await xong, bat = q(d, "select string_agg(full_name || '=' || is_active, ',' order by full_name) from public.profiles");
    ok("Thêm người thứ tư giữa lúc kiểm và lúc tắt: người đó không bị tắt", ma === 0 && them.ok && bat.includes("Người thứ tư=true") && bat.includes("Bán hàng thử=false") && bat.includes("Kế toán thử=false"), bat + e1 + them.err); }
  r = psql(d1, CO + KT + xoa); ok("Đủ bốn điều: xóa được", r.ok, r.err);
  g("Giữ 3 tài khoản, Cài đặt, 8 loại chi phí, nhật ký sao lưu", `select (select count(*) from public.profiles) || '|' || (select today_limit from public.settings) || '|' || (select count(*) from public.expense_categories) || '|' || (select count(*) from public.backup_log)`, "3|7|8|1");
  g("Chỉ còn chủ đang bật", `select string_agg(role, ',') from public.profiles where is_active`, "owner");
  g("Khách, đơn, tiền trống; chốt chặn xóa vẫn bật", `select (select count(*) from public.customers) + (select count(*) from public.orders) + (select count(*) from public.payments) + (select count(*) from public.receivables) + (select count(*) from pg_trigger where not tgisinternal and tgenabled <> 'O')`, "0");
  ok("Sau khi xóa vẫn không xóa tay được", psql(d1, "insert into public.customer_groups (code, name) values ('x', 'x'); delete from public.customer_groups;").err.includes("HH86_NO_DELETE"));
  const d = fresh("goc_chua_kho"); chuaCS(d); q(d, TK);
  q(d, that.sql); q(d, CO + KT + xoa); r = psql(d, that.sql); ok("Xóa rồi nhập lại từ đầu được, số đơn bắt đầu từ 1", r.ok && q(d, "select min(order_no) || '-' || max(order_no) from public.orders") === "1-5", r.err); }

// 23/12/2026: ngay trước khi hủy lần thử, hàm tự kiểm mỗi đêm phải báo đạt trên đúng sổ vừa nhập (dạng dữ liệu bản chính đang có).
const TUKIEM = "do $tk$ begin if public.hh86_tu_kiem() ->> 'ket_qua' <> 'dat' then raise exception 'TU_KIEM_BAO_NHAM %', public.hh86_tu_kiem(); end if; end $tk$;\n$&";
ok("Sổ mẫu đã nhập: hàm tự kiểm báo đạt", q(fresh(), that.sql + "\nselect 'tk:' || (public.hh86_tu_kiem() ->> 'ket_qua')").includes("tk:dat"));
console.log("== G. Sổ ngẫu nhiên: máy chủ so với mô hình, từng khoản");
{ const N = Number(process.env.HH86_NS_N || 120); let s = Number(process.env.HH86_NS_SEED || 20261222) >>> 0;
  const R = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const I = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[I(0, a.length - 1)], day = k => new Date(Date.UTC(2026, 10, 21 + k)).toISOString().slice(0, 10);
  const d = fresh(); let chay = 0, bo = 0, hong = 0, coc = 0, du = 0, tt = 0;
  while (chay < N && bo < N * 30) {
    const t = { App_NhomKhach: BASE.App_NhomKhach, App_KhachHang: BASE.App_KhachHang, App_SanPham: BASE.App_SanPham, App_NoDauKy: BASE.App_NoDauKy.slice(0, 1), App_DonHang: BASE.App_DonHang.slice(0, 1), App_ThuTien: BASE.App_ThuTien.slice(0, 1) };
    ["KH-A", "KH-B", "KH-C"].forEach((c, i) => { for (let k = 0; k < I(0, 2); k++) t.App_NoDauKy.push(`N${i}${k},${c},${I(1, 900) * 1000 + I(0, 9)},2026-10-0${k * 3 + 1},2026-11-01,sao_ke,giả,`); });
    const ds = [];
    for (let k = 0; k < I(2, 9); k++) { const c = pick(["KH-A", "KH-B", "KH-C"]), g = I(0, 27), giao = R() < 0.9; ds.push([`D${k}`, c, g, giao]);
      const bp = pick(["0", "0", '"4,5"', '"3,33"']), ck = R() < 0.2 ? I(1, 5000) : "";
      for (let l = 0; l < I(1, 3); l++) t.App_DonHang.push(`D${k},${c},,${day(g)},${giao ? "da_giao" : "chua_giao"},CM-1,"${I(0, 12)},${String(I(1, 999)).padStart(3, "0")}",${I(80, 160) * 1000 + I(0, 9)},${pick([50000, 60000, 50501])},${bp},${ck},,,,,g`); }
        for (let k = 0; k < I(1, 9); k++) { const x = R(), o = pick(ds), gan = R() < 0.4;
      if (x < 0.65) { const cd = gan && o[3]; t.App_ThuTien.push(`T${k},thu,${day(I(cd ? o[2] : 0, 28))},${o[1]},${I(1, 2500) * 1000 + I(0, 9)},tien_mat,${cd ? o[0] : ""},,,,g`); }
      else { const g = I(0, Math.max(0, o[2])); t.App_ThuTien.push(`T${k},coc,${day(g)},${o[1]},${I(1, 900) * 1000},chuyen_khoan,${gan ? o[0] : ""},,,,g`); } }
    let B; try { B = buildBook(readTabs(write(t)), { batDau: bd, checkDate: day(I(5, 27)) }); } catch (e) { if (!(e instanceof NhapLoi)) throw e; bo++; continue; }
    chay++; if (B.deposits.length) coc++; if (B.final.tra_truoc > 0n) du++; if (B.final.thu_them > 0n) tt++;
    const x = psql(d, buildSql(B).replace(/do \$nhap\$ begin raise exception 'HH86_NHAP_THU_XONG_DA_HUY/, TUKIEM)); if (!x.err.includes("HH86_NHAP_THU_XONG_DA_HUY")) { hong++; if (hong < 3) console.log(x.err.slice(0, 500)); }
  }
  ok(`${chay} sổ ngẫu nhiên khớp từng khoản nợ và từng cặp khoản tiền – khoản nợ (bỏ ${bo} sổ không hợp lệ; ${coc} sổ có cọc, ${du} sổ có trả trước, ${tt} sổ có thu thêm)`, chay === N && !hong && coc > 0 && du > 0 && tt > 0, `hỏng ${hong}`);
  ok("Sau mọi lượt chạy thử: không để lại gì, bộ đếm không nhảy", q(d, FP) === fp0 && q(d, SEQ) === sq0); }
console.log(`\nTỔNG: đạt ${dat}, trượt ${truot}`); process.exit(truot ? 1 : 0);
