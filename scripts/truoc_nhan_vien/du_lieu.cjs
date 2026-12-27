// Dữ liệu giả dùng chung cho các bài "trước ngày mở tài khoản nhân viên" (docs/truoc-nhan-vien.md). Mọi tên, số tiền là bịa.
// Năm vai: chủ, kế toán, bán hàng A, bán hàng B, marketing; thêm một tài khoản đã khóa và một người đăng nhập được nhưng chưa có hồ sơ.
const moCua = require("../rest_that.cjs");
if (!process.env.PG_PSQL) { console.log("BỎ QUA: chạy qua bash scripts/thu_truoc_nhan_vien.sh"); process.exit(77); }
const cua = moCua(JSON.parse(process.env.PG_PSQL)), q = cua.q;
const id = (loai, n) => loai + "0000000-0000-4000-8000-" + String(n).padStart(12, "0");
const VAI = { chu: id("a", 1), ketoan: id("a", 2), bhA: id("a", 3), bhB: id("a", 4), mkt: id("a", 5) };
const KHOA = id("a", 6), KHONG_HO_SO = id("a", 7);
const KH = { A: id("b", 1), B: id("b", 2), TN: id("b", 3), CHU: id("b", 4), A2: id("b", 5), B2: id("b", 6) };   // khách của A, của B, tiềm năng (của A), khách của chủ
const DON = { Agiao: id("c", 1), Achot: id("c", 2), Bgiao: id("c", 3), Bchot: id("c", 4), Anhap: id("c", 5), Bnhap: id("c", 6) };
const DONG = { Agiao: id("d", 1), Achot: id("d", 2), Bgiao: id("d", 3), Bchot: id("d", 4), Anhap: id("d", 5), Bnhap: id("d", 6) };
const COC = { A: id("e", 1), B: id("e", 2) }, CHO = { A: id("e", 3), B: id("e", 4) }, NODK = {};

// Chạy một câu trong vai uid, đúng quyền của người đăng nhập (gọi thẳng máy chủ, không qua app).
// Mặc định hoàn tác sau khi xem kết quả, để các ô của bảng không ảnh hưởng nhau.
async function thu(uid, sql, giu) {
  await cua.goi(VAI.chu, "select json_build_object('ok', 1)");   // chắc chắn hàm t_goi đã có
  const o = JSON.parse(await q("begin; select set_config('request.jwt.claim.sub', '" + uid + "', true) \\g /dev/null\n set local role authenticated; select public.t_goi($q$" + sql + "$q$); " + (giu ? "commit" : "rollback")));
  return o.ok ? { ok: true, v: o.v } : { ok: false, code: o.code, msg: o.message };
}
const lam = async (uid, sql) => { const r = await thu(uid, sql, true); if (!r.ok) throw new Error("dựng số giả hỏng: " + r.msg + "\n" + sql); return r.v; };
const ghi = (uid, sql) => lam(uid, "with x as (" + sql + " returning 1) select json_build_object('n', count(*)) from x");

async function taoDon(uid, don, dong, khach, kg, gia, toi) {
  await ghi(uid, `insert into public.orders (id, customer_id, status, delivery_on) values ('${don}', '${khach}', 'draft', private.vn_today())`);
  await ghi(uid, `insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${dong}', '${don}', 'G-1', ${kg}, ${gia}, 'manual')`);
  if (toi === "draft") return;
  await ghi(uid, `update public.orders set status = 'confirmed' where id = '${don}'`);
  if (toi !== "confirmed") await ghi(uid, `update public.orders set status = 'delivered' where id = '${don}'`);
}
const themKhach = (kh, ma, ten, chu, tt) => q(`insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values ('${kh}', '${ma}', '${ten}', 'g', '${chu}', '0900 000 001', '${tt || "active"}', 0)`);
async function dung() {
  const O = VAI.chu;
  for (const [i, u] of [...Object.values(VAI), KHOA, KHONG_HO_SO].entries()) await q(`insert into auth.users (id, email) values ('${u}', 'nguoi${i}@vidu.test')`);
  for (const [u, ten, vai, mo] of [[O, "Chủ (giả)", "owner", true], [VAI.ketoan, "Kế toán (giả)", "accountant", true], [VAI.bhA, "Bán hàng A (giả)", "sales", true],
    [VAI.bhB, "Bán hàng B (giả)", "sales", true], [VAI.mkt, "Marketing (giả)", "marketing", true], [KHOA, "Đã khóa (giả)", "sales", false]])
    await q(`insert into public.profiles (id, full_name, role, is_active) values ('${u}', '${ten}', '${vai}', ${mo})`);
  await q("insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g', 'Nhóm giả', 7, 7)");
  await q("insert into public.products (sku, name, base_unit) values ('G-1', 'Hàng giả 1', 'kg'), ('G-2', 'Hàng giả 2', 'kg')");
  await themKhach(KH.A, "G-A", "Khách giả của A", VAI.bhA); await themKhach(KH.B, "G-B", "Khách giả của B", VAI.bhB);
  await themKhach(KH.TN, "G-TN", "Khách giả tiềm năng", VAI.bhA, "prospect"); await themKhach(KH.CHU, "G-C", "Khách giả của chủ", O);
  await ghi(O, "insert into public.product_costs (sku, cost, effective_from) values ('G-1', 50000, private.vn_today())");
  await ghi(O, "insert into public.group_prices (group_code, sku, price, effective_from) values ('g', 'G-1', 100000, private.vn_today())");
  for (const x of ["A", "B"]) {
    const bh = VAI["bh" + x], k = KH[x];
    await taoDon(O, DON[x + "giao"], DONG[x + "giao"], k, 5, 100000); await taoDon(O, DON[x + "chot"], DONG[x + "chot"], k, 2, 110000, "confirmed");
    await taoDon(bh, DON[x + "nhap"], DONG[x + "nhap"], k, 1, 120000, "draft");
    await ghi(O, `insert into public.payments (id, customer_id, amount, method, status, is_deposit) values ('${COC[x]}', '${k}', 300000, 'cash', 'confirmed', true)`);
    await lam(O, `select public.hh86_ghi_no_dau_ky('${id("f", x === "A" ? 1 : 2)}', '${k}', 250000, private.vn_today() - 20, private.vn_today() - 5, 'zalo', 'Tin nhắn giả ${x}', null)`);
    NODK[x] = await q(`select id from public.receivables where customer_id = '${k}' and source_kind = 'opening'`);
    await ghi(O, `insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, note, status) values ('${k}', 'deposit', '${COC[x]}', 10000, 'cash', 'LÝ DO HOÀN RIÊNG', 'GHI CHÚ HOÀN RIÊNG', 'approved')`);
    await themKhach(KH[x + "2"], "G-" + x + "2", "Khách giả trả trước " + x, bh); await ghi(O, `insert into public.payments (customer_id, amount, method, status) values ('${KH[x + "2"]}', 70000, 'cash', 'confirmed')`);
    await ghi(O, `insert into public.contacts (customer_id, task_group, action, channel, customer_said) values ('${k}', 'debt', 'reminded', 'call', 'Lời khách giả ${x}')`);
    await ghi(bh, `insert into public.payments (id, customer_id, amount, method, status) values ('${CHO[x]}', '${k}', 40000, 'cash', 'confirmed')`);   // bán hàng gửi "đã xác nhận": máy chủ phải tự để chờ
    await ghi(O, `insert into public.order_expenses (order_id, kind, amount) values ('${DON[x + "giao"]}', 'ice', 7000)`);
  }
  await lam(O, "select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả', null, private.vn_today() - 30, 900000, 'Giấy giả')");
  const thang = "date_trunc('month', private.vn_today() - interval '1 month')::date";
  await ghi(O, `insert into public.monthly_expenses (month, category_id, amount) select ${thang}, id, case when is_salary then 7777000 else 1000000 end from public.expense_categories where name in ('Lương thợ', 'Điện nước')`);
  await ghi(O, `insert into public.month_closes (month, action) values (${thang}, 'close')`);
  await ghi(O, `insert into public.month_closes (month, action, reason) values (${thang}, 'reopen', 'LÝ DO MỞ THÁNG RIÊNG CỦA CHỦ')`);
}
module.exports = { cua, q, id, VAI, KHOA, KHONG_HO_SO, KH, DON, DONG, COC, NODK, CHO, thu, lam, ghi, taoDon, themKhach, dung };
