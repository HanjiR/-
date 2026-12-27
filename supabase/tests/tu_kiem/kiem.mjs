// Bài thử public.hh86_tu_kiem(): dữ liệu đúng thì đạt; mỗi điều bị làm hỏng một chỗ thì báo đúng điều đó; lỗi giữa chừng thì "không kiểm được".
// Mỗi ca chạy trong một giao dịch rồi hủy. Chỉ chạy qua chay.sh (cụm PostgreSQL tạm).
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const { PGH, PGPT } = process.env;
let dat = 0, truot = 0;
const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 500))); };
const psql = (sql, db = "goc") => { const r = spawnSync("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", db], { input: sql, encoding: "utf8" });
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() }; };
const MA = ["A1", "A2", "A4", "A5", "A8", "A11", "A12", "LAI", "B1", "A13"], GOI = "select public.hh86_tu_kiem();";
const doc = r => { const d = r.ok && r.out.split("\n").reverse().find(x => x.startsWith("{")); return d ? JSON.parse(d) : null; };
const loc = (d, kq) => d ? MA.filter(m => d.dieu[m] && d.dieu[m].ket_qua === kq) : null;
const giong = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("== Dữ liệu đúng, quyền, chỉ đọc");
const r0 = psql(GOI), goc = doc(r0);
ok("Dữ liệu đúng, chưa bật kho cho sản phẩm nào: đạt cả 10 điều", goc && goc.ket_qua === "dat" && giong(loc(goc, "dat"), MA), r0);
ok("Kết quả chỉ có đạt/không đạt và số lỗi, không có gì khác", goc && giong(Object.keys(goc).sort(), ["dieu", "ket_qua", "phien_ban"]) && giong(Object.keys(goc.dieu).sort(), [...MA].sort())
  && Object.values(goc.dieu).every(d => giong(Object.keys(d).sort(), ["ket_qua", "so_loi"]) && d.so_loi === 0), goc);
for (const v of ["anon", "authenticated"]) { const r = psql(`set role ${v}; ${GOI}`); ok(`Vai ${v}: không gọi được`, !r.ok && /permission denied for function hh86_tu_kiem/.test(r.err), r); }
ok("Vai service_role: gọi được", (doc(psql(`set role service_role; ${GOI}`)) || {}).ket_qua === "dat");
ok("Không cấp cho public", psql("select count(*) from pg_proc p, aclexplode(p.proacl) a where p.proname = 'hh86_tu_kiem' and a.grantee = 0").out === "0");
ok("Chạy được trong giao dịch chỉ đọc", (doc(psql(`begin read only; ${GOI} rollback;`)) || {}).ket_qua === "dat");
ok("Không ghi gì: giao dịch không được cấp mã ghi", /\nkhong_ghi$/.test(psql(`begin; ${GOI} select case when pg_current_xact_id_if_assigned() is null then 'khong_ghi' else 'co_ghi' end; commit;`).out));

console.log("== Làm hỏng từng chỗ: phải báo đúng điều đó");
const TAT = "set local session_replication_role = replica;";
// hong(tên, điều phải báo, SQL làm hỏng, các điều khác được phép báo theo vì cùng một số bị sai)
// Mỗi ca thử hai lần: (1) hỏng dòng, nhật ký còn nguyên; (2) nhật ký cũng bị sửa cho khớp, chỉ còn các phép tính lại bắt.
// chiNhatKy: ca mà không phép tính lại nào thấy được, chỉ nhật ký thấy.
const NK = { receivables: ["A1", "A12"], return_shippings: ["A1"], order_adjustments: ["A1", "LAI"], payments: ["A2"], payment_allocations: ["A2"], credit_releases: ["A2"], deposit_uses: ["A2"], refunds: ["A2"],
  orders: ["LAI"], order_lines: ["LAI"], returned_goods: ["LAI"], delivery_reversals: ["LAI"], order_expenses: ["LAI"], monthly_expenses: ["LAI"], order_line_costs: ["LAI"], month_closes: ["LAI"], product_costs: ["LAI"], expense_categories: ["LAI"],
  stock_products: ["B1"], stock_lots: ["B1"], stock_moves: ["B1"], stock_reviews: ["B1"], stock_lot_costs: ["A13"], suppliers: ["A13"], supplier_moves: ["A13"], supplier_items: ["A13"] };
const hong = (ten, dieu, sql, kem = [], chiNhatKy = false) => {
  const nk = [...sql.matchAll(/public\.(\w+)/g)].flatMap(m => NK[m[1]] || []);
  for (const [cach, them, phep] of [["", "", [...kem, ...nk]], ...(chiNhatKy ? [] : [[" (nhật ký cũng bị sửa)", "select t.gia_nhat_ky();", kem]])]) {
    const r = psql(`begin; ${TAT} ${sql}\n${them} ${GOI} rollback;`), d = doc(r), ra = loc(d, "khong_dat");
    ok(`${dieu} · ${ten}${cach}`, d && d.ket_qua === "khong_dat" && ra.includes(dieu) && ra.every(m => m === dieu || phep.includes(m)) && loc(d, "khong_kiem_duoc").length === 0, d || r); } };
const no = (dk, dat) => `update public.receivables set ${dat} where ${dk};`;
hong("khoản nợ của đơn lệch 1 đồng", "A1", no("order_id = t.o(2) and source_kind = 'order' and voided_at is null", "goods_amount = goods_amount + 1"));
hong("thu thêm của khoản nợ lệch 1 đồng", "A1", no("order_id = t.o(2) and source_kind = 'order' and voided_at is null", "surcharge_amount = surcharge_amount + 1"));
hong("đơn đã giao mất khoản nợ", "A1", "delete from public.receivables where order_id = t.o(2) and source_kind = 'order' and voided_at is null;");
hong("đơn đã giao có hai khoản nợ", "A1", "drop index public.receivables_order_live; insert into public.receivables (customer_id, source_kind, order_id, goods_amount, surcharge_amount, arisen_on, due_on) select customer_id, 'order', order_id, goods_amount, surcharge_amount, arisen_on, due_on from public.receivables where order_id = t.o(2) and source_kind = 'order' and voided_at is null;");
hong("đơn chưa giao mà có khoản nợ", "A1", "update public.orders set status = 'confirmed' where id = t.o(2);", ["LAI"]);
hong("cước đã bỏ mà còn khoản nợ", "A1", "update public.return_shippings set voided_at = now(), void_reason = 'giả' where adjustment_id = t.x(11);");
hong("cước lệch 1 đồng so với khoản nợ", "A1", "update public.return_shippings set amount = amount + 1 where adjustment_id = t.x(11);");
hong("hàng hỏng khách chịu mất khoản nợ", "A1", "delete from public.receivables where returned_goods_id = t.x(31);");
hong("hàng hỏng ghi thẳng lệch 1 đồng", "A1", no("returned_goods_id = t.x(31)", "goods_amount = goods_amount + 1"));
hong("đơn đã hủy: khoản hàng hỏng chuyển sang lệch 1 đồng", "A1", no("returned_goods_id = t.x(43)", "goods_amount = goods_amount + 1"));
hong("tiền của lần trả hàng lệch 1 đồng", "A1", "update public.order_adjustments set goods_change = goods_change + 1 where id = t.x(11);", ["A8"]);
hong("tiền ghi thêm lệch 1 đồng", "A1", "update public.order_adjustments set goods_change = goods_change + 1 where id = t.x(15);", ["A8"]);
hong("phần khách chịu tính lại lệch 1 đồng", "A1", "update public.order_adjustments set goods_change = goods_change + 1 where id = (select charge_adjustment_id from public.returned_goods where id = t.x(12));", ["A8"]);
hong("khoản nợ ghi sang khách khác", "A1", no("order_id = t.o(2) and source_kind = 'order' and voided_at is null", "customer_id = t.k(2)"), ["A2"]);
const view = (ten, tu, den) => `do $v$ declare s text := pg_get_viewdef('public.${ten}'::regclass); begin if position($a$${tu}$a$ in s) = 0 then raise exception 'không thấy đoạn cần sửa trong view'; end if; execute 'create or replace view public.${ten} with (security_invoker = true) as ' || replace(s, $a$${tu}$a$, $b$${den}$b$); end $v$;`;
hong("view công nợ app đọc bỏ sót điều chỉnh", "A1", view("receivable_balances", "adj.status = 'approved'::text", "adj.status = 'rejected'::text"));
hong("view công nợ app đọc bỏ sót phân bổ hoàn ngược", "A1", view("receivable_balances", "pa.receivable_id = r.id", "pa.receivable_id = r.id AND pa.release_id IS NULL"));

const PB = "(select max(id) from public.payment_allocations where release_id is null and payment_id = t.x(20))";
hong("khoản thu nhỏ hơn số đã trừ nợ", "A2", "update public.payments set amount = 1000 where id = t.x(20);");
hong("khoản đã trừ nợ mà chưa xác nhận", "A2", "update public.payments set status = 'pending' where id = t.x(20);");
hong("mất một dòng phân bổ của cọc", "A2", "delete from public.payment_allocations where payment_id = t.x(60);");
hong("trừ quá số phải thu của khoản nợ", "A2", "update public.payment_allocations set goods_part = goods_part + 1 where receivable_id = (select id from public.receivables where req_id = t.x(1));");
hong("tiền khách này trừ nợ khách kia", "A2", "update public.payments set customer_id = t.k(2) where id = t.x(20);");
hong("mất dòng hoàn ngược của một lần giải phóng tiền", "A2", "insert into public.credit_releases (customer_id, receivable_id, payment_id, goods_part, surcharge_part, to_deposit, source, reason) select customer_id, receivable_id, payment_id, 1, 0, false, 'damage', 'giả' from public.payment_allocations join public.payments p on p.id = payment_id where p.id = t.x(20) limit 1;");
hong("dòng hoàn ngược ghi khác số giải phóng", "A2", "update public.payment_allocations set goods_part = goods_part - 1 where release_id is not null;");
hong("khoản nợ đã bỏ còn giữ tiền", "A2", `insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part) select t.x(63), id, 1, 0 from public.receivables where returned_goods_id = t.x(42);`);
hong("trừ cọc ghi khác số đã trừ vào nợ", "A2", "update public.deposit_uses set amount = amount - 1 where id = t.x(61);");
hong("hoàn cọc quá số cọc còn", "A2", "update public.refunds set amount = 200000 where id = t.x(62);");
hong("hoàn trả trước quá số khách có", "A2", "update public.refunds set amount = 99000000 where id = t.x(65);");
hong("view trả trước app đọc quên trừ tiền đã hoàn", "A2", view("customer_credits", "rf.kind = 'credit'::text", "rf.kind = 'khong'::text"));
hong("view tiền cọc app đọc quên trừ tiền đã hoàn", "A2", view("deposits_held", "rf.payment_id = py.id", "rf.payment_id = py.customer_id"));

hong("bớt quá số đã giao", "A4", "update public.order_adjustments set qty_change = -9 where kind = 'short';", ["A1"]);
hong("tiền hàng của dòng âm", "A4", "update public.order_adjustments set goods_change = -900000 where kind = 'price_change';", ["A1", "A2", "A8"]);

hong("hàng về quá số của lần trả", "A5", "update public.returned_goods set qty = 0.9 where id = t.x(14);");
hong("hàng về quá số của lần giao đã đưa về", "A5", "update public.returned_goods set qty = 5.5 where id = t.x(31);", ["A1"]);
hong("hàng về quá số của đơn giao không thành", "A5", "update public.returned_goods set qty = 2.5 where id = t.x(50);", ["A1"]);
hong("nhiều nguồn cộng lại quá số đã giao", "A5", `insert into public.returned_goods (order_id, customer_id, order_line_id, sku, unit, qty, condition) values (t.o(3), t.k(1), t.l(4), 'T-2', 'kg', 3, 'resell');
  insert into public.audit_log (table_name, row_key, action, new_data) select 'returned_goods', id::text, 'insert', to_jsonb(g) from public.returned_goods g where order_line_id = t.l(4) and qty = 3;`);
hong("trả ở đơn giá chưa từng giao", "A5", "update public.order_adjustments set unit_price = 99999 where id = t.x(11);");

hong("tiền của dòng hàng lệch 1 đồng", "A8", "update public.order_lines set line_amount = line_amount + 1 where id = t.l(3);");
hong("tiền hàng của đơn lệch 1 đồng", "A8", "update public.orders set goods_total = goods_total + 1 where id = t.o(5);");
hong("thu thêm của đơn lệch 1 đồng", "A8", "update public.orders set surcharge_total = surcharge_total + 1 where id = t.o(2);");
hong("thu thêm của điều chỉnh lệch 1 đồng", "A8", "update public.order_adjustments set surcharge_change = surcharge_change + 1 where id = t.x(11);");
hong("một cột tiền đổi sang số thập phân", "A8", "alter table public.order_expenses alter column amount type numeric;");

hong("mất ràng buộc duy nhất của mã lần ghi", "A11", "alter table public.payments drop constraint payments_req_id_key;");
hong("hai khoản thu cùng một mã lần ghi", "A11", "alter table public.payments drop constraint payments_req_id_key; create unique index payments_req_id_key on public.payments (req_id, id); update public.payments set req_id = t.x(64) where id = t.x(66);");
hong("chốt mã lần ghi bị tắt", "A11", "alter table public.refunds disable trigger a0_req_id_first;");
hong("hai lần ghi giống nhau trong 30 phút, không ai xác nhận", "A11", "update public.payments set dup_ok = false where id = t.x(66);");

const DK = "req_id = t.x(1)", DB = "req_id = t.x(2)";
hong("thiếu ghi chú bằng chứng", "A12", no(DK, "evidence_note = '  '"));
hong("thiếu nguồn bằng chứng", "A12", no(DK, "evidence_source = null"));
hong("hạn trả trước ngày phát sinh", "A12", no(DK, "due_on = arisen_on - 1"));
hong("ngày phát sinh sau ngày ghi", "A12", no(DK, "arisen_on = '2099-01-01', due_on = '2099-01-02'"));
hong("số tiền bằng 0", "A12", no(DB, "goods_amount = 0"));
hong("có thu thêm", "A12", no(DB, "surcharge_amount = 1"));
hong("ghi thẳng vào bảng, không qua hàm", "A12", no(DK, "req_id = null"));
hong("bỏ khoản không có lý do", "A12", no(DB, "void_reason = null"));
hong("bỏ khoản đã có tiền trừ vào", "A12", no(DK, "voided_at = now(), void_reason = 'giả'"), ["A2"]);

console.log("== Codex soát 222c56e..041c01e: từng ca đã báo đạt nhầm hoặc báo nhầm");
hong("1. khoản hàng hỏng đánh dấu bỏ, dòng hàng hỏng còn", "A1", no("returned_goods_id = t.x(43)", "voided_at = now()"), ["A2"]);
hong("2. khoản hàng hỏng ghi trước đổi sang giá, tỉ lệ của lần giao sau", "A1", no("returned_goods_id = t.x(31)", "goods_amount = 380000, surcharge_amount = 38000"));
hong("3. khoản cước đổi cả khách lẫn đơn", "A1", no("source_kind = 'fee' and shipping_id = (select id from public.return_shippings where adjustment_id = t.x(11))", "customer_id = t.k(2), order_id = t.o(5)"), ["A2"]);
hong("4. phân bổ tiền thường bị giảm", "A2", `update public.payment_allocations set goods_part = goods_part - 1000 where id = ${PB};`, [], true);
hong("5. nợ đầu kỳ đổi số tiền", "A12", no(DK, "goods_amount = 1500003"), [], true);
const chi3 = (d1, d2, d3, phut = 20) => [d1, d2, d3].map((d, i) => `insert into public.order_expenses (id, order_id, kind, amount, req_id, dup_ok, created_at) values (t.x(${200 + i}), t.o(1), 'foam', 7000, t.x(${210 + i}), ${d}, now() - interval '${(2 - i) * phut} minutes');`
  + ` insert into public.audit_log (table_name, row_key, action, new_data) select 'order_expenses', id::text, 'insert', to_jsonb(e) from public.order_expenses e where id = t.x(${200 + i});`).join("\n");
const dung = (ten, sql) => { const r = psql(`begin; ${sql}\n${GOI} rollback;`), d = doc(r); ok(`Không báo nhầm · ${ten}`, d && d.ket_qua === "dat", d || r); };
hong("6. ba chi phí giống nhau cách 20 phút, xác nhận không/có/không", "A11", chi3(false, true, false), [], true);
dung("6. ba chi phí giống nhau cách 20 phút, xác nhận không/có/có", `${TAT} ${chi3(false, true, true)}`);
dung("6. ba chi phí giống nhau cách 40 phút, không cần xác nhận", `${TAT} ${chi3(false, false, false, 40)}`);
dung("6. lần có xác nhận bắt đầu trước nhưng ghi xong sau (chờ khóa): lần không xác nhận ghi trước nó là đúng", `${TAT} ${chi3(false, false, false, 40).split("\n")[2]}
  insert into public.order_expenses (id, order_id, kind, amount, req_id, dup_ok, created_at) values (t.x(203), t.o(1), 'foam', 7000, t.x(213), true, now() - interval '1 second');
  insert into public.audit_log (table_name, row_key, action, new_data) select 'order_expenses', id::text, 'insert', to_jsonb(e) from public.order_expenses e where id = t.x(203);`);
hong("7. hàng về quá số của đúng lần giao (5), dù từng gõ 10", "A5", "update public.returned_goods set qty = 7 where id = t.x(81);");
dung("7. hàng về bằng đúng số của lần giao trước, nhiều hơn số giao lại", `${TAT} update public.returned_goods set qty = 5 where id = t.x(81); select t.gia_nhat_ky();`);
hong("8. tiền của dòng âm giữa hai lần đổi giá, cuối cùng dương", "A4", `insert into public.order_adjustments (order_line_id, sku, kind, qty_change, unit_price, goods_change, surcharge_change, reason, status, approved_at, created_at) values
  (t.l(3), 'T-1', 'price_change', 0, 95000, -400000, -40000, 'giả', 'approved', now() + interval '1 minute', now()), (t.l(3), 'T-1', 'price_change', 0, 95000, 400000, 40000, 'giả', 'approved', now() + interval '2 minutes', now());
  select t.gia_nhat_ky();`);
hong("8. thu thêm của hai điều chỉnh lệch bù nhau", "A8", "update public.order_adjustments set surcharge_change = surcharge_change + case when id = t.x(10) then 100 else -100 end where id in (t.x(10), t.x(11));");
const CHU = "select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true); set local role authenticated;";
const HUY = "select public.hh86_ghi_huy_giao(t.x(94), t.o(9), 'cancel_order', 'Hủy (giả)', 'other', 'failed_delivery', 'approved', null);", BO = "update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(91);";
dung("9. bỏ dòng hàng hỏng rồi hủy đơn, cùng giao dịch", `${CHU} ${BO} ${HUY} reset role;`);
dung("9. hủy đơn rồi bỏ dòng hàng hỏng, cùng giao dịch", `${CHU} ${HUY} ${BO} reset role;`);
hong("tiền của một lần đổi giá bị sửa sau khi ghi", "A1", "update public.order_adjustments set goods_change = goods_change - 1000, surcharge_change = surcharge_change - 45 where kind = 'price_change' and id = (select id from public.order_adjustments where kind = 'price_change' order by approved_at desc limit 1);", ["A2", "A8"], true);
hong("tiền hoàn khách bị sửa sau khi ghi", "A2", "update public.refunds set amount = amount - 1000 where id = t.x(65);", [], true);

console.log("== Số gốc của lãi tháng (180d48c báo đạt nhầm)");
hong("sửa giá vốn một dòng đơn", "LAI", "update public.order_line_costs set unit_cost = unit_cost - 1000 where id = (select max(id) from public.order_line_costs);", [], true);
hong("xóa một lần ghi giá vốn", "LAI", "delete from public.order_line_costs where id = (select max(id) from public.order_line_costs where adjustment_id is null);", [], true);
hong("sửa chi phí đơn", "LAI", "update public.order_expenses set amount = 1 where id = t.x(68);", [], true);
hong("xóa chi phí đơn", "LAI", "delete from public.order_expenses where id = t.x(68);", [], true);
hong("lùi ngày giao 40 ngày", "LAI", "update public.orders set delivery_on = delivery_on - 40 where id = t.o(1);");
hong("sửa cước HH86 chịu của đơn đã giao", "LAI", "update public.orders set shipping_cost = 0 where id = t.o(10);", [], true);
hong("sửa chi phí tháng", "LAI", "update public.monthly_expenses set amount = 1 where id = t.x(110);", [], true);
hong("sửa số đã chốt tháng", "LAI", "update public.month_closes set net = 5 where action = 'close';", [], true);
hong("sửa giá vốn hàng hoàn hỏng", "LAI", "update public.returned_goods set unit_cost = 1 where id = t.x(101);", [], true);
hong("sửa giá vốn sản phẩm", "LAI", "update public.product_costs set cost = 1 where sku = 'T-1';", [], true);
hong("đổi dấu Lương của loại chi phí", "LAI", "update public.expense_categories set is_salary = false where name = 'Loại giả';", [], true);
hong("dời ngày duyệt đưa về sang tháng khác", "LAI", "update public.delivery_reversals set decided_at = decided_at - interval '40 days' where id = t.x(30);", [], true);

console.log("== Sửa có nhật ký nhưng trái luật của bảng; thiếu nhật ký");
const trai = (ten, dieu, sql) => { const r = psql(`begin; ${sql}\n${GOI} rollback;`), d = doc(r); ok(`${dieu} · ${ten}`, d && loc(d, "khong_dat").includes(dieu), d || r); };
trai("tắt chốt rồi sửa số tiền khoản thu, nhật ký có ghi", "A2", "alter table public.payments disable trigger c_guard; update public.payments set amount = amount + 1 where id = t.x(20);");
trai("tắt chốt rồi đổi khoản đã xác nhận về chờ rồi xác nhận lại", "A2", "alter table public.payments disable trigger c_guard; alter table public.payments disable trigger y_after; update public.payments set status = 'pending' where id = t.x(20); update public.payments set status = 'confirmed' where id = t.x(20);");
trai("tắt chốt rồi bỏ dấu bỏ của khoản nợ", "A1", "alter table public.receivables disable trigger c_guard; update public.receivables set voided_at = null where returned_goods_id = t.x(42);");
trai("sửa ngầm hạn trả rồi app sửa tiếp: nhật ký không nối nhau", "A1", `${TAT} ${no("returned_goods_id = t.x(31)", "due_on = due_on + 9")} set local session_replication_role = origin; ${no("returned_goods_id = t.x(31)", "due_on = due_on + 1")}`);
dung("chủ sửa hạn trả, ghi chú qua app", `${CHU} ${no("returned_goods_id = t.x(31)", "due_on = due_on + 1")} ${no("returned_goods_id = t.x(31)", "note = 'Giả'")} reset role;`);
const tat = b => `alter table public.${b} disable trigger c_guard;`;
trai("tắt chốt rồi sửa giá vốn đã ghi", "LAI", `${tat("order_line_costs")} update public.order_line_costs set unit_cost = 1 where id = (select max(id) from public.order_line_costs);`);
trai("tắt chốt rồi sửa chi phí đơn", "LAI", `${tat("order_expenses")} update public.order_expenses set amount = 1 where id = t.x(68);`);
trai("tắt chốt rồi sửa số lượng dòng của đơn đã giao", "LAI", `${tat("order_lines")} update public.order_lines set qty_ordered = 9 where id = t.l(10);`);
trai("tắt chốt rồi sửa dòng đang chờ của đơn đã hủy", "LAI", `${tat("order_lines")} update public.order_lines set qty_ordered = 9 where id = t.l(5);`);
trai("tắt chốt rồi đổi ngày giao đơn đã giao", "LAI", `${tat("orders")} update public.orders set delivery_on = delivery_on - 40 where id = t.o(10);`);
trai("tắt chốt rồi đưa đơn đã giao về chưa giao, không qua Hủy việc giao", "LAI", `${tat("orders")} update public.orders set status = 'confirmed' where id = t.o(10);`);
trai("tắt chốt rồi đổi giờ giao", "LAI", `${tat("orders")} update public.orders set delivered_at = delivered_at - interval '40 days' where id = t.o(10);`);
trai("tắt chốt rồi đổi dấu Lương khi đã có khoản chi", "LAI", `${tat("expense_categories")} update public.expense_categories set is_salary = false where name = 'Loại giả';`);
trai("tắt chốt rồi người dùng sửa giá vốn sản phẩm cũ", "LAI", `${tat("product_costs")} ${CHU} update public.product_costs set cost = 1 where sku = 'T-1'; reset role;`);
dung("quản trị cơ sở dữ liệu sửa giá vốn sản phẩm (chốt cho phép)", "update public.product_costs set cost = cost + 1 where sku = 'T-1';");
dung("chủ sửa cước, bỏ duyệt lãi, ghi chú của đơn đã giao; đổi tên, ẩn loại chi phí; ghi giá vốn mới", `${CHU} update public.orders set shipping_cost = 30000, note = 'Giả' where id = t.o(10); update public.orders set profit_approved_at = null where id = t.o(10);
  update public.expense_categories set name = 'Tên mới (giả)', is_active = false where name = 'Loại giả'; insert into public.order_line_costs (order_line_id, unit_cost, note) values (t.l(10), 50000, 'Giả'); reset role;`);
dung("đơn chưa giao: đổi số lượng, giá, ngày giao, cước, bỏ dòng, rồi giao, đưa về, giao lại", `${CHU} insert into public.orders (id, customer_id, shipping_payer) values (t.o(12), t.k(1), 'shop');
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(12), t.o(12), 'T-1', 4, 100000, 'manual'), (t.l(13), t.o(12), 'T-2', 4, 100000, 'manual');
  update public.order_lines set qty_ordered = 5, unit_price = 1000 where id = t.l(12); update public.order_lines set removed_at = now() where id = t.l(13); update public.orders set delivery_on = '2026-01-05', shipping_cost = 5 where id = t.o(12);
  update public.orders set status = 'delivered' where id = t.o(12); select public.hh86_ghi_huy_giao(t.x(120), t.o(12), 'undo_delivery', 'g', 'other', null, 'approved', null);
  update public.order_lines set qty_ordered = 6 where id = t.l(12); update public.orders set status = 'delivered' where id = t.o(12); reset role;`);
dung("sửa cước đơn trong lúc yêu cầu đưa về còn chờ, rồi duyệt (máy chủ chụp lại cước cũ)", `${CHU} insert into public.orders (id, customer_id, shipping_payer, shipping_cost) values (t.o(13), t.k(1), 'shop', 20000);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(14), t.o(13), 'T-1', 4, 100000, 'manual'); update public.orders set status = 'delivered' where id = t.o(13);
  select public.hh86_ghi_huy_giao(t.x(121), t.o(13), 'undo_delivery', 'g', 'other', null, 'pending', null);
  update public.orders set shipping_cost = 31000 where id = t.o(13); update public.delivery_reversals set status = 'approved' where id = t.x(121); reset role;`);
dung("nhật ký ghi ở múi giờ khác", `set local timezone = 'Asia/Ho_Chi_Minh'; ${CHU} ${no("returned_goods_id = t.x(31)", "due_on = due_on + 1")} reset role; set local timezone = 'UTC'; ${CHU} ${no("returned_goods_id = t.x(31)", "due_on = due_on + 1")} reset role;`);
dung("thêm cột mới có giá trị mặc định sau này", "alter table public.payments add column cot_moi int not null default 7;");
const thieu = (ten, dk, mat) => { const r = psql(`begin; ${TAT} delete from public.audit_log where ${dk}; ${GOI} rollback;`), d = doc(r);
  ok(`Thiếu nhật ký · ${ten}: không kiểm được, không báo đạt, không báo sai`, d && d.ket_qua === "khong_kiem_duoc" && giong(loc(d, "khong_kiem_duoc"), mat) && loc(d, "khong_dat").length === 0, d || r); };
thieu("khoản nợ", "table_name = 'receivables' and row_key = (select id::text from public.receivables where returned_goods_id = t.x(31))", ["A1"]);
thieu("nợ đầu kỳ", "table_name = 'receivables' and row_key = (select id::text from public.receivables where req_id = t.x(1))", ["A12"]);
thieu("phân bổ", "table_name = 'payment_allocations'", ["A2"]);
thieu("cước chiều về", "table_name = 'return_shippings'", ["A1"]);
const LAI = ["LAI"];
for (const [ten, b] of [["giá vốn dòng đơn", "order_line_costs"], ["chi phí tháng", "monthly_expenses"], ["chốt tháng", "month_closes"], ["giá vốn sản phẩm", "product_costs"], ["loại chi phí", "expense_categories"], ["điều chỉnh", "order_adjustments"]])
  thieu(ten, `table_name = '${b}'`, b === "monthly_expenses" ? ["A11", "LAI"] : b === "order_adjustments" ? ["A1", "LAI"] : LAI);
thieu("đơn", "table_name = 'orders' and row_key = t.o(10)::text", LAI);
thieu("khoản thu", "table_name = 'payments'", ["A2", "A11"]);
thieu("chi phí đơn", "table_name = 'order_expenses'", ["A11", "LAI"]);
thieu("giá cũ của dòng hàng", "table_name = 'order_lines' and row_key = t.l(3)::text", ["A1", "A5", "LAI"]);
thieu("lần đưa về", "table_name = 'delivery_reversals'", ["A5", "LAI"]);

console.log("== Codex soát 041c01e..0bd9255");
// Đơn 20: hai dòng 100.000, chiết khấu 150.000, giảm dòng đầu còn 20.000 (chiết khấu tạm lớn hơn tiền hàng), qua đúng đường app ghi.
const DON20 = `insert into public.orders (id, customer_id, discount_total) values (t.o(20), t.k(1), 150000);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(20), t.o(20), 'T-1', 1, 100000, 'manual'), (t.l(21), t.o(20), 'T-2', 1, 100000, 'manual');`;
const BOT20 = "update public.order_lines set unit_price = 20000 where id = t.l(20);";
dung("6. đơn nháp đang sửa dở, chiết khấu tạm lớn hơn tiền hàng", `${CHU} ${DON20} ${BOT20} reset role;`);
dung("6. đơn nháp mới có dòng đầu, chiết khấu của cả đơn", `${CHU} insert into public.orders (id, customer_id, discount_total) values (t.o(20), t.k(1), 150000);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(20), t.o(20), 'T-1', 1, 100000, 'manual'); reset role;`);
{ const r = psql(`begin; ${CHU} ${DON20} update public.orders set status = 'confirmed' where id = t.o(20); ${BOT20} rollback;`);
  ok("6. đơn đã xác nhận: máy chủ vốn chặn chiết khấu lớn hơn tiền hàng", !r.ok && /HH86_DISCOUNT_TOO_BIG/.test(r.err), r); }
for (const [ten, tt] of [["xác nhận", "confirmed"], ["giao", "delivered"]])
  trai(`6. đơn đã ${ten} mà chiết khấu lớn hơn tiền hàng`, "A4", `${CHU} ${DON20} update public.orders set status = '${tt}' where id = t.o(20); reset role; ${TAT} ${BOT20}`);

const TTHU = (n, k, tien) => `insert into public.payments (id, customer_id, amount, method, status) values (t.x(${n}), t.k(${k}), ${tien}, 'cash', 'confirmed');`;
const DON22 = `insert into public.orders (id, customer_id) values (t.o(22), t.k(3)); insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(22), t.o(22), 'T-1', 2, 100000, 'manual');
  update public.orders set status = 'delivered' where id = t.o(22);`;
const KHACH3 = "insert into public.customers (id, code, name, group_code, owner_id, status, surcharge_bp) values (t.k(3), 'K3', 'Khách giả 3', 't_rest', '00000000-0000-0000-0000-00000000000a', 'active', 300);";
const CHUA_TRU = "alter table public.payments disable trigger y_after;";
trai("2. khoản thu đã xác nhận mà bước tự trừ nợ không chạy: khách còn nợ lại có trả trước", "A2", `${KHACH3} ${CHUA_TRU} ${CHU} ${DON22} ${TTHU(220, 3, 150000)} reset role;`);
trai("2. khoản chờ xác nhận, lúc xác nhận bước tự trừ nợ không chạy", "A2", `${KHACH3} ${CHUA_TRU} ${CHU} ${DON22} reset role; insert into public.payments (id, customer_id, amount, method, status) values (t.x(221), t.k(3), 90000, 'cash', 'pending'); update public.payments set status = 'confirmed' where id = t.x(221);`);
trai("2. nợ mới phát sinh mà trả trước có sẵn không được trừ", "A2", `${KHACH3} alter table public.receivables disable trigger y_after; ${CHU} ${TTHU(222, 3, 150000)} ${DON22} reset role;`);
dung("2. khách chưa nợ gì, trả trước", `${KHACH3} ${CHU} ${TTHU(223, 3, 150000)} reset role;`);
dung("2. trả trước rồi mới có nợ, trả thêm dư nợ", `${KHACH3} ${CHU} ${TTHU(224, 3, 50000)} ${DON22} ${TTHU(225, 3, 400000)} reset role;`);
dung("2. trả trước đang chờ hoàn hết, rồi mới có nợ: tiền chờ hoàn được giữ lại", `${KHACH3} ${CHU} ${TTHU(226, 3, 50000)} reset role; insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(227), t.k(3), 'credit', 50000, 'cash', 'Chờ (giả)', 'pending'); ${CHU} ${DON22} reset role;`);
dung("2. như trên rồi từ chối hoàn: tiền quay lại trừ nợ", `${KHACH3} ${CHU} ${TTHU(226, 3, 50000)} reset role; insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(227), t.k(3), 'credit', 50000, 'cash', 'Chờ (giả)', 'pending'); ${CHU} ${DON22}
  update public.refunds set status = 'rejected', decision_note = 'Giả' where id = t.x(227); reset role;`);
dung("2. khách còn nợ, có tiền cọc đang giữ: cọc không tự trừ", `${KHACH3} ${CHU} ${DON22} insert into public.payments (id, customer_id, amount, method, status, is_deposit) values (t.x(228), t.k(3), 80000, 'cash', 'confirmed', true); reset role;`);

const KHONG_CHIU = "alter table public.returned_goods disable trigger c_guard;";
const hh = (n, lan, dong, sl, noi) => `insert into public.returned_goods (id, order_id, customer_id, order_line_id, adjustment_id, sku, unit, qty, condition, payer, charge_adjustment_id) values (t.x(${n}), t.o(10), t.k(1), t.l(${dong}), t.x(${lan}), 'T-1', 'kg', ${sl}, 'discard', 'customer', ${noi});`;
const TRA2 = `${CHU} select public.hh86_ghi_tra_hang(t.x(250), t.l(10), 0.4, 'Lý do giả', 'other', 'approved', null); reset role;`;
trai("5. hàng hỏng khách chịu qua lần trả, thiếu dòng khách chịu", "A1", `${TRA2} ${KHONG_CHIU} ${hh(251, 250, 10, 0.4, "null")}`);
hong("5. mất nối tới dòng khách chịu, dòng khách chịu còn", "A1", "update public.returned_goods set charge_adjustment_id = null where id = t.x(12);");
hong("5. hai dòng hàng hỏng của một lần trả: một dòng mất nối", "A1", "update public.returned_goods set charge_adjustment_id = null where id = t.x(92);");
hong("5. nối tới dòng điều chỉnh không phải khách chịu", "A1", "update public.returned_goods set charge_adjustment_id = adjustment_id where id = t.x(91);");
hong("5. dòng đã bỏ mà mất nối", "A1", "update public.returned_goods set charge_adjustment_id = null where id = t.x(13);");
dung("5. hàng hỏng khách chịu, HH86 chịu, bán lại được, bỏ dòng khách chịu, đều qua đúng đường", `${TRA2} ${CHU} insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(252), t.o(10), t.l(10), t.x(250), 0.1, 'discard', 'customer'), (t.x(253), t.o(10), t.l(10), t.x(250), 0.1, 'discard', 'shop'), (t.x(254), t.o(10), t.l(10), t.x(250), 0.1, 'discard', 'customer');
  insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(255), t.o(10), t.l(10), t.x(250), 0.1, 'resell'); update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(254); reset role;`);

const DOI_GIA = `insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status) values (t.x(230), t.l(10), 'price_change', -30000, 'Đổi giá (giả)', 'pending');`, DUYET = "update public.order_adjustments set status = 'approved' where id = t.x(230);";
const SUA_CHO = "alter table public.order_adjustments disable trigger c_guard; update public.order_adjustments set goods_change = -5000 where id = t.x(230); alter table public.order_adjustments enable trigger c_guard;";
trai("1. đổi giá đang chờ duyệt bị sửa số tiền, rồi duyệt", "A1", `${DOI_GIA} ${SUA_CHO} ${CHU} ${DUYET} reset role;`);
trai("1. sửa số tiền ngay trong lần duyệt", "A1", `${DOI_GIA} alter table public.order_adjustments disable trigger c_guard; update public.order_adjustments set goods_change = -5000, status = 'approved', approved_at = now() where id = t.x(230);`);
trai("1. đổi giá đang chờ duyệt bị sửa số tiền, chưa duyệt", "A1", `${DOI_GIA} ${SUA_CHO}`);
dung("1. đổi giá chờ duyệt rồi duyệt, trong lúc chờ đơn có trả hàng (thu thêm tính lại)", `${DOI_GIA} ${CHU} select public.hh86_ghi_tra_hang(t.x(231), t.l(10), 0.3, 'Lý do giả', 'other', 'approved', null); ${DUYET} reset role;`);
dung("1. trả hàng, ghi thêm, đổi giá tăng cùng chờ duyệt rồi duyệt lần lượt", `insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status) values (t.x(230), t.l(10), 'price_change', 30000, 'Đổi giá (giả)', 'pending');
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.x(232), t.l(10), 'return', 'T-1', 100000, -0.3, 'Trả (giả)', 'pending'), (t.x(233), t.l(10), 'entry_fix', 'T-1', 100000, 0.7, 'Ghi thêm (giả)', 'pending');
  ${CHU} update public.order_adjustments set status = 'approved' where id = t.x(232); ${DUYET} update public.order_adjustments set status = 'approved' where id = t.x(233); reset role;`);
dung("1. đổi giá chờ duyệt rồi từ chối", `${DOI_GIA} ${CHU} update public.order_adjustments set status = 'rejected' where id = t.x(230); reset role;`);

const GV = "(select id from public.order_line_costs where adjustment_id is not null)";
trai("3. giá vốn của điều chỉnh ghi vào dòng của đơn khác", "LAI", "insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, adjustment_id) select t.l(1), sku, 1, 'owner', 'adjustment', adjustment_id from public.order_line_costs where adjustment_id is not null;");
hong("3. giá vốn của điều chỉnh bị chuyển sang dòng của đơn khác", "LAI", `update public.order_line_costs set order_line_id = t.l(1) where id = ${GV};`);
hong("3. giá vốn của điều chỉnh ghi sai sản phẩm", "LAI", `update public.order_line_costs set sku = 'T-1' where id = ${GV};`);
hong("3. giá vốn gắn vào điều chỉnh không thêm hàng", "LAI", `update public.order_line_costs c set adjustment_id = a.id, order_line_id = a.order_line_id, sku = a.sku from public.order_adjustments a where a.id = t.x(100) and c.id = ${GV};`);
dung("3. giao nhầm sang sản phẩm khác còn chờ duyệt (đã có giá vốn), và đã duyệt", `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.x(234), t.l(1), 'wrong_item', 'T-2', 95000, 0.2, 'Giao nhầm (giả)', 'pending');
  ${CHU} insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.x(235), t.l(3), 'wrong_item', 'T-2', 95000, 0.2, 'Giao nhầm (giả)', 'approved'); reset role;`);

const CP = (n, loai, tien) => `insert into public.order_expenses (id, order_id, kind, amount, note, dup_ok) values (t.x(${n}), t.o(5), '${loai}', ${tien}, 'Giả', true);`;
const CT = (n, tien, thang = "0 month") => `insert into public.monthly_expenses (id, month, category_id, amount, note, dup_ok) select t.x(${n}), (date_trunc('month', private.vn_today()) - interval '${thang}')::date, id, ${tien}, 'Giả', true from public.expense_categories where name = 'Loại giả';`;
trai("4. tổng chi phí một loại của đơn bị âm", "LAI", `${tat("order_expenses")} ${CP(240, "ice", -15001)}`);
trai("4. loại này âm, loại khác của cùng đơn dương nhiều hơn", "LAI", `${tat("order_expenses")} ${CP(241, "bag", 900000)} ${CP(242, "foam", -1)}`);
trai("4. tổng chi phí tháng của một loại bị âm", "LAI", `${tat("monthly_expenses")} ${CT(243, -3000001)}`);
dung("4. bớt chi phí đơn, chi phí tháng về đúng 0", `${CHU} ${CP(244, "ice", -15000)} ${CT(245, -3000000)} reset role;`);
dung("4. bớt một phần rồi ghi thêm", `${CHU} ${CP(246, "ice", -9000)} ${CP(247, "ice", 4000)} ${CT(248, -1000000)} ${CT(249, 500000)} reset role;`);

// Xóa dòng rồi tạo lại cùng id qua đường ghi thường: chỉ tắt chốt cấm xóa, nhật ký vẫn ghi đủ hai lần tạo.
const taoLai = (b, dk, sua) => `alter table public.${b} disable trigger a_block_delete; create temp table cu on commit drop as select * from public.${b} where ${dk}; delete from public.${b} where ${dk}; ${sua || ""} insert into public.${b} overriding system value select * from cu;`;
trai("7. giá vốn bị xóa rồi tạo lại cùng id, số khác", "LAI", taoLai("order_line_costs", "id = (select max(id) from public.order_line_costs where adjustment_id is null)", "update cu set unit_cost = 1;"));
trai("7. giá vốn bị xóa rồi tạo lại cùng id, số giữ nguyên", "LAI", taoLai("order_line_costs", "id = (select max(id) from public.order_line_costs where adjustment_id is null)"));
trai("7. chi phí đơn bị xóa rồi tạo lại cùng id", "LAI", taoLai("order_expenses", "id = t.x(68)", "update cu set amount = 1, req_id = null;"));
trai("7. khoản hoàn bị xóa rồi tạo lại cùng id", "A2", `${TAT} delete from public.refunds where id = t.x(70); set local session_replication_role = origin; insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(70), t.k(2), 'credit', 6000, 'cash', 'Chờ (giả)', 'pending');`);

console.log("== Tự phá từng cột của từng dòng: bốn bảng tiền và mọi bảng lãi tháng đọc");
{ let tong = 0; const r = await Promise.all(["receivables", "payments", "payment_allocations", "return_shippings",
    "orders", "order_lines", "order_line_costs", "order_adjustments", "order_expenses", "monthly_expenses", "month_closes", "product_costs", "expense_categories", "returned_goods", "delivery_reversals"].map(b => new Promise(xong => {
    const c = spawn("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", "goc", "-c", `select * from t.pha('${b}')`]); let out = "", err = "";
    c.stdout.on("data", x => out += x); c.stderr.on("data", x => err += x); c.on("close", m => xong({ b, m, out: out.trim(), err })); })));
  for (const { b, m, out, err } of r) { const d = out.split("\n").map(x => x.split("|")); ok(`${b}: chạy được`, m === 0 && d.length > 5 && d.some(x => +x[1] > 0), err);
    for (const [cot, pha, lot] of d) { tong += +pha; if (+pha) ok(`${b}.${cot}: phá ${pha} dòng, đều bị báo không đạt`, lot === "0", { cot, pha, lot }); else console.log(`(không phá được vì ràng buộc của bảng: ${b}.${cot})`); } }
  ok("Tổng số lần phá đủ nhiều", tong > 1500, tong); console.log(`(đã phá ${tong} chỗ)`); }

console.log("== Cùng kho (gộp 24/12/2026): giao thẳng, trả NCC, chiết khấu, giao nhầm, Sửa ghi sai theo giá thực");
const dem = (db, cau) => +psql(`select count(*) from ${cau}`, db).out;
for (const [db, ten] of [["kho", "Dữ liệu đúng có kho, NCC, giao thẳng, đơn chiết khấu + giao nhầm"], ["cu", "Sửa ghi sai ghi theo cách cũ, sau đó mới áp giá thực và kho"]]) {
  const d = doc(psql(GOI, db)); ok(`${ten}: đạt cả 10 điều, không báo nhầm`, d && d.ket_qua === "dat" && giong(loc(d, "dat"), MA), d); }
ok("Dữ liệu kho có đủ loại dòng cần thử", ["sale", "sale_fix", "sale_return", "sale_undo", "direct_in", "direct_fix", "supplier_return", "borrow_in"].every(k => dem("kho", `public.stock_moves where kind = '${k}'`) > 0)
  && ["payment", "lot_return", "lot_price", "item"].every(k => dem("kho", `public.supplier_moves where kind = '${k}'`) > 0));
// Dữ liệu cũ phải thật sự khác công thức mới, không thì ca trên không chứng minh gì: chuyển kg giữa hai dòng, tiền thêm khác tiền bớt.
ok("Dữ liệu cũ khác công thức mới", dem("cu", "(select 1 from public.order_adjustments where order_line_id in (t.l(23), t.l(24)) and abs(qty_change) = 1.1 having abs(sum(goods_change)) > 1000) x") === 1);
{ // Sau khi máy chủ đã dùng công thức mới: ghi mới đúng thì đạt; một số theo công thức cũ ghi SAU đó là lỗi, dù nhật ký khớp.
  const CHU = "select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true); set local role authenticated;";
  const them = `${CHU} insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.x(300), t.l(23), 'entry_fix', 'T-1', 95001, 0.5, 'Giả', 'approved'); reset role;`;
  const d1 = doc(psql(`begin; ${them} ${GOI} rollback;`, "cu")); ok("Số cũ rồi ghi thêm theo giá thực: đạt", d1 && d1.ket_qua === "dat", d1);
  const d2 = doc(psql(`begin; ${them} ${CHU} insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.x(301), t.l(23), 'entry_fix', 'T-1', 95001, 0.2, 'Giả', 'approved'); reset role;
    ${TAT} update public.order_adjustments a set goods_change = round(0.2 * 95001) - round(round(0.2 * 95001) * private.line_discount(t.l(23)) / (select line_amount from public.order_lines where id = t.l(23))) where id = t.x(301); select t.gia_nhat_ky(); ${GOI} rollback;`, "cu"));
  ok("Số theo công thức cũ ghi sau khi đã đổi quy tắc: A1 báo", d2 && d2.dieu.A1.ket_qua === "khong_dat", d2); }
// Lệch 1 đồng ở TỪNG điều chỉnh có số lượng, nhật ký cũng bị sửa cho khớp: chỉ còn phép tính lại của A1 bắt.
// Trừ đúng một ca không phân biệt được (ghi trong 20261225300000): dòng này là chỗ ĐẦU TIÊN hai công thức lệch nhau, bớt 1 đồng thì ra đúng số của công thức cũ.
const boQua = (db, them, id) => db === "kho" && them === -1 && id === "f0000000-0000-0000-0000-000000000015";
for (const db of ["kho", "cu"]) { const ids = psql("select id from public.order_adjustments where status = 'approved' and kind not in ('price_change') order by created_at, id", db).out.split("\n");
  ok(`${db}: đủ điều chỉnh để phá`, ids.length >= (db === "kho" ? 25 : 15), ids.length);
  for (const them of [1, -1, 1000]) { const lot = ids.filter(id => { const d = doc(psql(`begin; ${TAT} update public.order_adjustments set goods_change = goods_change + ${them} where id = '${id}'; select t.gia_nhat_ky(); ${GOI} rollback;`, db));
    return !(d && d.dieu.A1.ket_qua === "khong_dat"); }); ok(`${db}: sửa ${them} đồng ở từng điều chỉnh, kể cả nhật ký: A1 đều báo`, lot.filter(id => !boQua(db, them, id)).length === 0, lot); } }
{ // Các chỗ hỏng khác trên dữ liệu có kho, nhật ký còn nguyên.
  const h = (ten, dieu, sql) => { const d = doc(psql(`begin; ${TAT} ${sql} ${GOI} rollback;`, "kho")); ok(`Có kho · ${ten}`, d && d.ket_qua === "khong_dat" && d.dieu[dieu].ket_qua === "khong_dat", d); };
  h("số lượng Sửa ghi sai bị sửa", "A1", "update public.order_adjustments set qty_change = qty_change + 0.1 where order_line_id = t.l(33) and qty_change = 1.337;");
  h("chiết khấu của đơn bị sửa", "A1", "update public.orders set discount_total = discount_total + 1000 where id = t.o(31);");
  h("mất một điều chỉnh giao nhầm", "LAI", "delete from public.order_adjustments where order_line_id = t.l(32) and kind = 'wrong_item' and qty_change < 0;");
  h("khoản nợ của đơn giao thẳng lệch 1 đồng", "A1", no("order_id = t.o(31)", "goods_amount = goods_amount + 1"));
  h("giá vốn chụp lúc giao bị sửa", "LAI", "update public.order_line_costs set unit_cost = unit_cost + 1 where order_line_id = t.l(30);"); }

console.log("== B1 tồn kho, A13 nợ NCC (25/12/2026)");
{ // Mỗi chỗ hỏng thử hai lần: nhật ký còn nguyên; nhật ký cũng bị sửa cho khớp (chỉ còn phép tính lại). kem: điều khác được báo theo vì cùng một số bị sai.
  const CU = "update public.stock_products set created_at = created_at - interval '1 hour';";
  const hk = (ten, dieu, sql, kem = [], chiNhatKy = false, dung = "") => { for (const [cach, them, d0] of [["", "", ""], ...(chiNhatKy ? [] : [[" (nhật ký cũng bị sửa)", "select t.gia_nhat_ky();", dung]])]) {
    const r = psql(`begin; ${TAT} ${d0} ${sql}\n${them} ${GOI} rollback;`, "kho"), d = doc(r), ra = loc(d, "khong_dat"), phep = [...kem, ...(cach ? [] : [...sql.matchAll(/public\.(\w+)/g)].flatMap(m => NK[m[1]] || []))];
    ok(`${dieu} · ${ten}${cach}`, d && d.ket_qua === "khong_dat" && ra.includes(dieu) && ra.every(m => m === dieu || phep.includes(m)) && loc(d, "khong_kiem_duoc").length === 0, d || r); } };
  const M = "public.stock_moves", S = "public.supplier_moves", DONG = (dk) => `(select min(id) from ${M} where ${dk})`;
  const nhan = (b, dk) => { const c = psql(`select string_agg(quote_ident(column_name), ', ') from information_schema.columns where table_schema = 'public' and table_name = '${b}' and column_name <> 'id'`, "kho").out; return `insert into public.${b} (${c}) select ${c} from public.${b} where ${dk};`; };
  const view = (ham, tu, den) => `do $v$ declare s text := pg_get_functiondef('${ham}'::regprocedure); begin if position($a$${tu}$a$ in s) = 0 then raise exception 'không thấy đoạn'; end if; execute replace(s, $a$${tu}$a$, $b$${den}$b$); end $v$;`;
  hk("số trừ kho của đơn bị thêm", "B1", `update ${M} set qty = qty - 0.5 where id = ${DONG("kind = 'sale'")};`);
  hk("số trừ kho của đơn bị bớt", "B1", `update ${M} set qty = qty + 0.5 where id = ${DONG("kind = 'sale'")};`);
  hk("mất dòng trừ kho của một dòng đơn", "B1", `delete from ${M} where id = ${DONG("kind = 'sale_fix'")};`);
  hk("đơn lấy kho mất hết mọi dòng trừ", "B1", `delete from ${M} where order_line_id = t.l(34) or for_op in (select op_id from ${M} where order_line_id = t.l(34)); delete from public.order_adjustments where order_line_id = t.l(34); update public.orders set delivered_at = delivered_at + interval '2 minutes' where id = t.o(32);`, ["A1", "A4", "A5", "A8", "LAI"]);
  hk("trừ kho hai lần cho một lần giao", "B1", nhan("stock_moves", `id = ${DONG("kind = 'sale'")}`));
  hk("trừ kho hai lần, lần sau mang mã khác", "B1", nhan("stock_moves", `id = ${DONG("kind = 'sale'")}`) + ` update ${M} set op_id = gen_random_uuid() where id = (select max(id) from ${M});`);
  hk("hàng về kho cộng hai lần", "B1", nhan("stock_moves", `id = ${DONG("kind = 'sale_return'")}`));
  hk("hàng về mà kho không cộng", "B1", `delete from ${M} where kind = 'sale_return';`);
  hk("nhập một lô thành hai lần", "B1", nhan("stock_moves", `id = ${DONG("kind = 'purchase'")}`), ["A13"]);
  hk("lô mất dòng nhập", "B1", `delete from ${M} where op_id = t.x(205) and kind = 'purchase';`, ["A13"]);
  hk("số nhập của lô NCC bị sửa", "A13", `update ${M} set qty = qty + 1 where op_id = t.x(205) and kind = 'purchase';`, ["B1"]);
  hk("lần chuyển loại mất vế cộng", "B1", `delete from ${M} where kind = 'transfer_in';`);
  hk("chuyển loại hai vế lệch nhau", "B1", `update ${M} set qty = qty + 0.5 where kind = 'transfer_in';`);
  hk("số trên sổ lúc đếm bị sửa", "B1", `update ${M} set book_qty = book_qty + 1 where id = ${DONG("counted_qty is not null")};`);
  hk("số đếm được bị sửa", "B1", `update ${M} set counted_qty = counted_qty + 1 where id = ${DONG("counted_qty is not null")};`);
  hk("phần bù của lần đếm bị mất", "B1", `delete from ${M} where id = ${DONG("kind = 'count' and counted_qty is null and source_id is null")};`);
  hk("đổi biến động sang lô khác", "B1", `update ${M} m set lot_id = (select id from public.stock_lots l where l.sku = m.sku and l.id <> m.lot_id limit 1) where id = ${DONG("kind = 'purchase' and sku = 'T-1'")};`, ["A13"]);
  hk("đổi biến động sang sản phẩm khác", "B1", `update ${M} set sku = 'T-2' where id = ${DONG("kind = 'spoiled'").replace("spoiled", "opening' and sku <> 'T-2")};`);
  hk("mất câu hỏi hàng có về kho", "B1", "delete from public.stock_reviews where answer = 'ask';");
  hk("câu trả lời Có bị đổi thành Không", "B1", "update public.stock_reviews set answer = 'no' where answer = 'yes';");
  hk("xưởng giao thẳng: số nhận khác số giao khách", "B1", `update ${M} set qty = qty + 1 where id = ${DONG("kind = 'direct_in'")};`, ["A13"]);
  hk("ngày nhập của lô bị sửa", "B1", "update public.stock_lots set received_on = received_on - 1 where source = 'purchase';");
  hk("sản phẩm bị tắt theo dõi kho", "B1", "delete from public.stock_products where sku = 'T-3';", ["A13"]);
  hk("ngày bắt đầu kho bị sửa", "B1", "update public.stock_products set started_on = started_on - 1 where sku = 'T-1';");
  hk("số tồn màn hình đọc bị sai", "B1", view("private.stock_balance(text)", "sum(m.qty)", "sum(m.qty) filter (where m.kind <> 'transfer_in')"), ["A13"]);
  hk("giá lô NCC bị sửa", "A13", "update public.stock_lot_costs set unit_cost = unit_cost + 1 where op_id = t.x(205);");
  hk("giá lô tồn đầu bị sửa", "A13", "update public.stock_lot_costs set unit_cost = unit_cost + 1 where op_id = t.x(202);", [], true);
  hk("mất dòng giá của một lô", "A13", "delete from public.stock_lot_costs where op_id = t.x(205);");
  hk("mất dòng nợ của một lô", "A13", `delete from ${S} where kind = 'lot_in' and lot_id = t.lo(t.x(205));`);
  hk("nợ của lô ghi hai lần", "A13", nhan("supplier_moves", "kind = 'lot_in' and lot_id = t.lo(t.x(205))"));
  hk("nợ của lô lệch 1 đồng", "A13", `update ${S} set amount = amount + 1 where kind = 'lot_in' and lot_id = t.lo(t.x(205));`);
  hk("trả xưởng không giảm nợ", "A13", `delete from ${S} where kind = 'lot_return';`);
  hk("vay chuyển mua không ghi nợ", "A13", `delete from ${S} where lot_id = t.lo(t.x(207));`);
  hk("hai nợ đầu kỳ", "A13", nhan("supplier_moves", "kind = 'opening'"));
  hk("trả tiền ghi hai lần cùng mã", "A13", nhan("supplier_moves", "kind = 'payment'"));
  hk("trả tiền bị sửa số", "A13", `update ${S} set amount = amount - 1 where kind = 'payment';`, [], true);
  hk("trả tiền thành cộng nợ", "A13", `update ${S} set amount = -amount where kind = 'payment';`);
  hk("nợ lô chuyển sang NCC khác", "A13", `update ${S} set supplier_id = t.ncc('Xưởng giả Hai') where kind = 'lot_in' and lot_id = t.lo(t.x(205));`);
  hk("mất món giao nhầm chưa theo dõi kho", "A13", `delete from ${S} where kind = 'item'; delete from public.supplier_items;`);
  hk("số lượng món giao nhầm bị sửa", "A13", "update public.supplier_items set qty = qty + 1 where qty is not null;");
  hk("mất dòng giá của món giao nhầm: thành chờ giá mà vẫn còn nợ", "A13", "delete from public.supplier_items where unit_cost is not null;");
  hk("ngày bắt đầu của NCC bị sửa", "A13", "update public.suppliers set started_on = started_on + 1 where name = 'Xưởng giả Một';");
  hk("tổng nợ màn hình đọc bị sai", "A13", view("private.supplier_balance(uuid)", "sum(m.amount)", "sum(m.amount) filter (where m.kind <> 'lot_return')"));
  { // Chờ giá: số màn hình đọc quên đếm. Phải có một khoản đang chờ giá thì mới thử được.
    const cho = `delete from ${S} where kind = 'item'; delete from public.supplier_items where unit_cost is not null; select t.gia_nhat_ky();`;
    const a = doc(psql(`begin; ${TAT} ${cho} ${GOI} rollback;`, "kho")), b = doc(psql(`begin; ${TAT} ${cho} ${view("private.supplier_waiting(uuid)", "and d.unit_cost is null", "and false")} ${GOI} rollback;`, "kho"));
    ok("Khoản chờ giá chưa ghi nợ: đạt, không coi là thiếu nợ", a && a.ket_qua === "dat", a); ok("A13 · màn hình không đếm khoản chờ giá", b && b.dieu.A13.ket_qua === "khong_dat", b); }
  { const r = psql(`begin; ${TAT} insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) select gen_random_uuid(), 'x', 'gift', current_date, 'T-1', lot_id, -0.001, 'giả' from public.stock_moves where op_id = t.x(205) and lot_id is not null limit 1; ${GOI} rollback;`, "kho"), d = doc(r);
    ok("B1 · thêm một lần xuất thẳng vào sổ, không có nhật ký: không bao giờ báo đạt", d && d.ket_qua !== "dat" && d.dieu.B1.ket_qua !== "dat", d || r); }
}
{ // Từng cột của từng dòng, nhật ký còn nguyên; rồi từng dòng, nhật ký cũng sửa theo.
  const BANG = ["stock_products", "stock_lots", "stock_lot_costs", "stock_moves", "stock_reviews", "suppliers", "supplier_moves", "supplier_items"]; let tong = 0;
  const chay = cau => new Promise(xong => { const c = spawn("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", "kho", "-c", cau]); let out = "", err = "";
    c.stdout.on("data", x => out += x); c.stderr.on("data", x => err += x); c.on("close", m => xong({ m, d: out.trim().split("\n").map(x => x.split("|")), err })); });
  const r = await Promise.all(BANG.map(b => chay(`select * from t.pha('${b}')`)));
  r.forEach(({ m, d, err }, i) => { ok(`${BANG[i]}: chạy được`, m === 0 && d.some(x => +x[1] > 0), err);
    for (const [cot, pha, lot] of d) { tong += +pha; if (+pha) ok(`${BANG[i]}.${cot}: phá ${pha} dòng, đều bị báo không đạt`, lot === "0", { cot, pha, lot }); } });
  ok("Tổng số lần phá sổ kho, NCC đủ nhiều", tong > 700, tong); console.log(`(đã phá ${tong} chỗ của sổ kho, sổ NCC)`);
  // Được lọt: chỉ số do người nhập, không có gì để tính lại (ghi ở đầu 20261226100000).
  const NHAP = { "stock_moves": "false", "supplier_moves": "exists (select 1 from public.supplier_moves m where m.id::text = dong and m.kind in ('opening', 'goods', 'payment', 'refund', 'adjust'))",
    "stock_lot_costs": "not exists (select 1 from public.stock_lot_costs k join public.supplier_moves m on m.lot_id = k.lot_id where k.id::text = dong and k.id = (select max(x.id) from public.stock_lot_costs x where x.lot_id = k.lot_id))", "supplier_items": "false", "stock_reviews": "false" };
  const viec = [["stock_moves", "qty"], ["supplier_moves", "amount"], ["stock_lot_costs", "unit_cost"], ["supplier_items", "qty"], ["supplier_items", "unit_cost"], ["stock_reviews", "qty"]].flatMap(([b, c]) => ["them", "bot", "doi", "bo"].map(k => [b, c, k]));
  let so = 0; for (let i = 0; i < viec.length; i += 4) for (const [j, x] of (await Promise.all(viec.slice(i, i + 4).map(([b, c, k]) => chay(`select count(*), count(*) filter (where chan), count(*) filter (where not bao and not chan and not (${NHAP[b]})) from t.pha_so('${b}', '${c}', '${k}')`)))).entries()) {
    const [n, chan, lot] = x.d[0], [b, c, k] = viec[i + j]; so += +n - +chan; ok(`${b}.${c} · ${{ them: "cộng 1", bot: "trừ 1", doi: "nhân đôi dòng", bo: "mất dòng" }[k]} ở từng dòng, kể cả nhật ký: đều bị báo`, x.m === 0 && lot === "0", x.d[0] + x.err); }
  ok("Số lần phá kể cả nhật ký đủ nhiều", so > 250, so); console.log(`(đã phá ${so} chỗ kể cả nhật ký)`); }
{ // Việc ngày thường: mỗi câu một giao dịch, tự kiểm sau từng câu.
  let ten = "", sql = "select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);\nset role authenticated;\n"; const cau = [];
  for (const l of readFileSync(new URL("ngay_thuong.sql", import.meta.url), "utf8").split("\n")) { if (l.startsWith("--#")) ten = l.slice(4); else if (l && !l.startsWith("--")) { cau.push(ten); sql += `${l}\nreset role;\nselect 'KQ ' || ((public.hh86_tu_kiem())::text);\nset role authenticated;\n`; } }
  const r = psql(sql, "ngay"), kq = r.out.split("\n").filter(x => x.startsWith("KQ ")).map(x => JSON.parse(x.slice(3)));
  ok("Việc ngày thường: mọi câu ghi được", r.ok && kq.length === cau.length && cau.length > 80, r.err);
  for (const x of new Set(cau)) { const lech = kq.filter((k, i) => cau[i] === x && k.ket_qua !== "dat"); ok(`Không báo nhầm · ${x}`, lech.length === 0, lech[0]); }
  const co = k => +psql(`select count(*) from public.stock_moves where kind = '${k}'`, "ngay").out > 0;
  ok("Việc ngày thường chạm đủ mọi loại biến động kho", psql("select string_agg(kind, ',') from private.stock_kinds() k where not exists (select 1 from public.stock_moves m where m.kind = k.kind)", "ngay").out === "" && co("assign"));
  for (const [ten, sql] of [["mất một vế", "delete from public.stock_moves where id = (select min(id) from public.stock_moves where kind = 'assign' and lot_id is not null);"], ["hai vế lệch nhau", "update public.stock_moves set qty = qty - 0.5 where id = (select min(id) from public.stock_moves where kind = 'assign' and lot_id is not null);"]])
    for (const them of ["", "select t.gia_nhat_ky();"]) { const d = doc(psql(`begin; ${TAT} ${sql} ${them} ${GOI} rollback;`, "ngay")); ok(`B1 · gán lô ${ten}${them && " (nhật ký cũng bị sửa)"}`, d && d.dieu.B1.ket_qua === "khong_dat", d); } }

console.log("== Codex soát b0efd1b mục 3, 4 (26/12/2026): cùng một chuỗi việc, mã cũ ghi ra số sai thì B1 báo, mã mới thì đạt");
{ const tep = readFileSync(new URL("../kho_sua_gop_kiem_thu.sql", import.meta.url), "utf8").replace(/\nrollback[\s\S]*$/, ""), [dau, ...muc] = tep.split(/^(?=-- \d+\. )/m), M = n => muc.find(x => x.startsWith(`-- ${n}. `));
  const SO = `reset role; select 'SO ' || (d ->> 'so_loi') || ' ' || (e ->> 'so_loi') from (select r -> 'dieu' -> 'B1' d, r -> 'dieu' -> 'A13' e from public.hh86_tu_kiem() r) x; select t.vai(:O);`;
  // Tự kiểm sau từng dòng của bài thử, trong một giao dịch bỏ đi ở cuối.
  const so = (db, n) => { const r = psql([dau, ...M(n).split("\n").flatMap(x => /^(select|insert) /.test(x) ? [x, SO] : [x]), "rollback;"].join("\n"), db); return { err: r.err, so: r.out.split("\n").filter(x => x.startsWith("SO ")).map(x => x.slice(3)) }; };
  const c1 = so("macu", 1), m1 = so("trong", 1), c2 = so("macu", 2), m2 = so("trong", 2), cuoi = x => x.so.at(-1);
  ok("Mã cũ, bỏ lần giao thẳng sau khi hàng đã về và đã đếm (ba lần): B1 báo đúng 3 chỗ, mỗi lần bỏ thêm đúng một", cuoi(c1) === "3 0" && giong([...new Set(c1.so)], ["0 0", "1 0", "2 0", "3 0"]), c1);
  ok("Mã cũ, giảm số giao thẳng mà nợ xưởng không giảm đủ (sáu đơn): B1 báo ngay từ lần giảm đầu", c2.so[0] === "0 0" && c2.so[1] === "1 0" && Number(cuoi(c2).split(" ")[0]) >= 6, c2);
  ok("Mã mới, cùng các việc đó: B1, A13 đạt sau từng việc", m1.so.length > 10 && m2.so.length > 10 && [...m1.so, ...m2.so].every(x => x === "0 0"), [m1, m2]); }
console.log("== Codex soát 14db74e lỗi 1 (27/12/2026): chuyển kg giữa hai dòng, mã cũ ghi sai tiền thì A1 báo, mã mới thì đạt");
{ const tep = readFileSync(new URL("../chuyen_kg_kiem_thu.sql", import.meta.url), "utf8"), dau = tep.slice(0, tep.indexOf("do $$ declare c record; k int := 0; n int; u int;")), CU = "drop trigger b_pool_ins on public.order_adjustments; drop trigger b_pool_upd on public.order_adjustments;";
  for (const [ten, x, sai] of [["1A", "[[1002,-1],[1001,1]]", 0], ["1B", "[[1001,1],[1002,-1]]", 1], ["1C", "[[1001,-1],[1002,1]]", 0], ["1D", "[[1002,1],[1001,-1]]", 1]]) for (const cu of [1, 0]) {
    const d = doc(psql([dau, "select t.vai(null);", cu ? CU : "", "select t.vai(:O); select t.codex(100, 1);", `select t.gui('L1-X', (select jsonb_agg(e || '["xuong"]'::jsonb order by i) from jsonb_array_elements('${x}') with ordinality y(e, i)));`, "select t.vai(null);", GOI, "rollback;"].join("\n"), "trong"));
    ok(`${ten}, ${cu ? "mã cũ" : "mã mới"}: ${cu && sai ? "A1 báo 1 chỗ" : "đạt"}`, d && (cu && sai ? d.dieu.A1.so_loi === 1 && giong(loc(d, "khong_dat"), ["A1"]) : d.ket_qua === "dat"), d); } }
console.log("== Codex soát f7c470b (27/12/2026): chuyển kg và giao thiếu trong một câu, mã cũ ra nợ 3.579.125 thì A1 báo, 3.573.900 thì đạt");
{ const doc1 = f => readFileSync(new URL(f, import.meta.url), "utf8"), tep = doc1("../chuyen_kg_kem_kiem_thu.sql"), dau = tep.slice(0, tep.indexOf("-- ==== 1. Ca Codex")), cu0 = doc1("../../migrations/20261228000000_chuyen_kg_khong_theo_thu_tu.sql"), i0 = cu0.indexOf("create function private.adjust_pool_settle()"),
    CU = cu0.slice(i0, cu0.indexOf("end $$;", i0) + 7).replace("create function", "create or replace function"), V = { A: '[1001,"entry_fix",1]', B: '[1002,"entry_fix",-1]', T: '[1001,"short",-1]' };
  for (const thu of ["ABT", "ATB", "BAT", "BTA", "TAB", "TBA"]) for (const cu of [1, 0]) {
    const r = psql([dau, "select t.vai(null);", cu ? CU : "", "select t.vai(:O); select t.codex(100, 1);", `select t.nhom('[${[...thu].map(x => V[x]).join()}]', 'approved', gen_random_uuid(), 'xuong');`, "select t.vai(null); select 'no=' || total_outstanding from public.receivable_balances where order_id = t.d(100);", GOI, "rollback;"].join("\n"), "trong"), d = doc(r), sai = cu && thu !== "BAT", no1 = (/no=(\d+)/.exec(r.out) || [])[1];
    ok(`${thu}, ${cu ? "mã cũ" : "mã mới"}: nợ ${sai ? "3.579.125, A1 báo 1 chỗ" : "3.573.900, đạt"}`, d && no1 === (sai ? "3579125" : "3573900") && (sai ? d.dieu.A1.so_loi === 1 && giong(loc(d, "khong_dat"), ["A1"]) : d.ket_qua === "dat"), [no1, d]); }
  // người sửa tay giờ hoặc tiền của bản ghi đã duyệt trong lúc khác vẫn bị báo
  for (const [ten, sua] of [["sửa giờ hiệu lực của phần thiếu", "approved_at = approved_at + interval '1 second'"], ["sửa tiền phần thiếu", "goods_change = goods_change - 5000"]]) {
    const d = doc(psql([dau, "select t.vai(:O); select t.codex(100, 1);", `select t.nhom('[${[V.B, V.A, V.T].join()}]', 'approved', gen_random_uuid(), 'xuong');`, "select t.vai(null); set constraints all immediate; set local session_replication_role = replica; update public.audit_log set at = at - interval '1 hour' where table_name = 'order_adjustments'; set local session_replication_role = origin; alter table public.order_adjustments disable trigger c_guard;", `update public.order_adjustments set ${sua} where kind = 'short';`, "alter table public.order_adjustments enable trigger c_guard;", GOI, "rollback;"].join("\n"), "trong"));
    ok(`${ten} sau khi đã ghi xong: tự kiểm báo`, d && d.ket_qua === "khong_dat" && d.dieu.LAI.so_loi > 0, d); } }
console.log("== Codex soát 14db74e lỗi 2 (27/12/2026): sửa đơn sau khi đếm, dòng bù nhầm lô thì B1 báo, dù tổng vẫn đúng");
{ const tep = readFileSync(new URL("../kho_dung_lo_kiem_thu.sql", import.meta.url), "utf8"), dau = tep.slice(0, tep.indexOf("select t.l2(10, 'L2-A');")), CU = readFileSync(new URL("ma_cu_bu_lo.sql", import.meta.url), "utf8");
  for (const [ten, x] of [["đưa về, chưa rõ", "t.dv(12)"], ["đưa về, Không, rồi giao đơn khác", "t.dv(12), t.tl(12, 'no'), t.don(13, '{L2-A}', '{3}'), t.giao(13)"], ["giao thiếu", "t.dc(121, 'short', -1)"], ["sửa ghi sai thêm", "t.dc(121, 'entry_fix', 2, 'L2-A', 500000)"],
    ["hủy vì hàng chưa đi", "t.huy(4000, 12, 'cancel_order', 'before_delivery')"]]) for (const cu of [1, 0]) {
    const d = doc(psql([dau, "select t.vai(null);", cu ? CU : "", `select t.vai(:O); select t.l2(10, 'L2-A'); select ${x}; select t.vai(null);`, GOI, "rollback;"].join("\n"), "trong"));
    ok(`${ten}, ${cu ? "mã cũ: B1 báo 1 chỗ" : "mã mới: đạt"}`, d && (cu ? d.dieu.B1.so_loi === 1 && giong(loc(d, "khong_dat"), ["B1"]) : d.ket_qua === "dat"), d); } }
console.log("== Codex soát 14db74e lỗi 3 (27/12/2026): hai dòng hàng về trong một câu lệnh, mã cũ nhầm nguồn thì B1 báo, dù tổng vẫn đúng");
{ const tep = readFileSync(new URL("../kho_dung_lo_kiem_thu.sql", import.meta.url), "utf8"), i3 = tep.indexOf("-- ==== Lỗi 3"), dau = tep.slice(0, tep.indexOf("select t.l2(10, 'L2-A');")) + tep.slice(i3, tep.indexOf("do $$", i3)), CU = readFileSync(new URL("ma_cu_hang_ve.sql", import.meta.url), "utf8");
  const mot = (a, b, m) => `t.hv('[[30011,302,3021,3000${a},1,"resell"],[30012,302,3021,3000${b},1,"resell"]]', ${m})`;
  for (const [ten, x, sai] of [["một câu, thứ tự xuôi", mot(1, 2, true), 1], ["một câu, thứ tự ngược", mot(2, 1, true), 1], ["hai câu riêng", mot(1, 2, false), 0]]) for (const cu of [1, 0]) {
    const d = doc(psql([dau, "select t.vai(null);", cu ? CU : "", `select t.vai(:O); select t.l3(302, 'L3-1', 3, 30000); select ${x}; select t.vai(null);`, GOI, "rollback;"].join("\n"), "trong"));
    ok(`${ten}, ${cu ? "mã cũ" : "mã mới"}: ${cu && sai ? "B1 báo" : "đạt"}`, d && (cu && sai ? d.dieu.B1.so_loi > 0 && giong(loc(d, "khong_dat"), ["B1"]) : d.ket_qua === "dat"), d); } }
console.log("== Lỗi giữa chừng: không bao giờ báo đạt");
const gay = (ten, sql, mat) => { const r = psql(`begin; ${sql}\n${GOI} rollback;`), d = doc(r);
  ok(`Không kiểm được · ${ten}`, d && d.ket_qua === "khong_kiem_duoc" && giong(loc(d, "khong_kiem_duoc"), mat) && mat.every(m => (d.dieu[m] || {}).so_loi === null) && giong(loc(d, "dat"), MA.filter(m => !mat.includes(m))), d || r); };
gay("A1, A5 (đổi tên cột hàng hoàn về)", "alter table public.returned_goods rename column adjustment_id to cu;", ["A1", "A5", "B1"]);
gay("A2, A8, A11 (đổi tên cột hoàn tiền)", "alter table public.refunds rename column amount to cu;", ["A2", "A8", "A11"]);
gay("A4 cùng các điều đọc số lượng (đổi tên cột)", "alter table public.order_lines rename column qty_ordered to cu;", ["A1", "A4", "A5", "A8", "B1"]);
gay("B1, A13 (đổi tên cột số lượng của sổ kho)", "alter table public.stock_moves rename column qty to cu;", ["B1", "A13"]);
gay("A13 (đổi tên cột số tiền của sổ NCC)", "alter table public.supplier_moves rename column amount to cu;", ["A13"]);
gay("A12 (đổi tên cột bằng chứng)", "alter table public.receivables rename column evidence_note to cu;", ["A12"]);
{ const d = doc(psql(`begin; ${TAT} ${no(DB, "goods_amount = 0")} alter table public.order_expenses rename column dup_ok to cu; ${GOI} rollback;`));
  ok("Vừa có lỗi vừa có điều không kiểm được: kết quả chung là không đạt", d && d.ket_qua === "khong_dat" && giong(loc(d, "khong_kiem_duoc"), ["A11"]) && giong(loc(d, "khong_dat"), ["A12"]), d); }
{ const r = psql(`begin; create role tk_thuong nologin; grant usage on schema public to tk_thuong; grant select on all tables in schema public to tk_thuong; grant create on schema public to tk_thuong;
    alter function public.hh86_tu_kiem() owner to tk_thuong; ${GOI} rollback;`), d = doc(r);
  ok("Quyền theo dòng che bớt dữ liệu: không kiểm được, không báo đạt", d && d.ket_qua === "khong_kiem_duoc" && ["A1", "A2", "A4", "A5", "A12", "LAI", "B1", "A13"].every(m => (d.dieu[m] || {}).ket_qua === "khong_kiem_duoc"), d || r); }
{ const r = psql(`set statement_timeout = '1ms'; ${GOI}`); ok("Quá giờ: hàm báo lỗi, không trả kết quả", !r.ok && /statement timeout/.test(r.err) && !r.out, r); }
ok("Sau mọi ca: dữ liệu vẫn đạt", (doc(psql(GOI)) || {}).ket_qua === "dat");
console.log(`\nTỔNG: đạt ${dat}, trượt ${truot}`); process.exit(truot ? 1 : 0);
