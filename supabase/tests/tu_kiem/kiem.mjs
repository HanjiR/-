// Bài thử public.hh86_tu_kiem(): dữ liệu đúng thì đạt; mỗi điều bị làm hỏng một chỗ thì báo đúng điều đó; lỗi giữa chừng thì "không kiểm được".
// Mỗi ca chạy trong một giao dịch rồi hủy. Chỉ chạy qua chay.sh (cụm PostgreSQL tạm).
import { spawnSync } from "node:child_process";
const { PGH, PGPT } = process.env;
let dat = 0, truot = 0;
const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 500))); };
const psql = sql => { const r = spawnSync("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", "goc"], { input: sql, encoding: "utf8" });
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() }; };
const MA = ["A1", "A2", "A4", "A5", "A8", "A11", "A12"], GOI = "select public.hh86_tu_kiem();";
const doc = r => { const d = r.ok && r.out.split("\n").reverse().find(x => x.startsWith("{")); return d ? JSON.parse(d) : null; };
const loc = (d, kq) => d ? MA.filter(m => d.dieu[m] && d.dieu[m].ket_qua === kq) : null;
const giong = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("== Dữ liệu đúng, quyền, chỉ đọc");
const r0 = psql(GOI), goc = doc(r0);
ok("Dữ liệu đúng: đạt cả 7 điều", goc && goc.ket_qua === "dat" && giong(loc(goc, "dat"), MA), r0);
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
const hong = (ten, dieu, sql, kem = []) => { const r = psql(`begin; ${TAT} ${sql}\n${GOI} rollback;`), d = doc(r), ra = loc(d, "khong_dat");
  ok(`${dieu} · ${ten}`, d && d.ket_qua === "khong_dat" && ra.includes(dieu) && ra.every(m => m === dieu || kem.includes(m)) && loc(d, "khong_kiem_duoc").length === 0, d ? ra : r); };
const no = (dk, dat) => `update public.receivables set ${dat} where ${dk};`;
hong("khoản nợ của đơn lệch 1 đồng", "A1", no("order_id = t.o(2) and source_kind = 'order' and voided_at is null", "goods_amount = goods_amount + 1"));
hong("thu thêm của khoản nợ lệch 1 đồng", "A1", no("order_id = t.o(2) and source_kind = 'order' and voided_at is null", "surcharge_amount = surcharge_amount + 1"));
hong("đơn đã giao mất khoản nợ", "A1", "delete from public.receivables where order_id = t.o(2) and source_kind = 'order' and voided_at is null;");
hong("đơn đã giao có hai khoản nợ", "A1", "drop index public.receivables_order_live; insert into public.receivables (customer_id, source_kind, order_id, goods_amount, surcharge_amount, arisen_on, due_on) select customer_id, 'order', order_id, goods_amount, surcharge_amount, arisen_on, due_on from public.receivables where order_id = t.o(2) and source_kind = 'order' and voided_at is null;");
hong("đơn chưa giao mà có khoản nợ", "A1", "update public.orders set status = 'confirmed' where id = t.o(2);");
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
hong("nhiều nguồn cộng lại quá số đã giao", "A5", "insert into public.returned_goods (order_id, customer_id, order_line_id, sku, unit, qty, condition) values (t.o(3), t.k(1), t.l(4), 'T-2', 'kg', 3, 'resell');");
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

console.log("== Lỗi giữa chừng: không bao giờ báo đạt");
const gay = (ten, sql, mat) => { const r = psql(`begin; ${sql}\n${GOI} rollback;`), d = doc(r);
  ok(`Không kiểm được · ${ten}`, d && d.ket_qua === "khong_kiem_duoc" && giong(loc(d, "khong_kiem_duoc"), mat) && mat.every(m => d.dieu[m].so_loi === null) && giong(loc(d, "dat"), MA.filter(m => !mat.includes(m))), d || r); };
gay("A1, A5 (đổi tên cột hàng hoàn về)", "alter table public.returned_goods rename column adjustment_id to cu;", ["A1", "A5"]);
gay("A2, A8, A11 (đổi tên cột hoàn tiền)", "alter table public.refunds rename column amount to cu;", ["A2", "A8", "A11"]);
gay("A4 cùng các điều đọc số lượng (đổi tên cột)", "alter table public.order_lines rename column qty_ordered to cu;", ["A1", "A4", "A5", "A8"]);
gay("A12 (đổi tên cột bằng chứng)", "alter table public.receivables rename column evidence_note to cu;", ["A12"]);
{ const d = doc(psql(`begin; ${TAT} ${no(DB, "goods_amount = 0")} alter table public.order_expenses rename column dup_ok to cu; ${GOI} rollback;`));
  ok("Vừa có lỗi vừa có điều không kiểm được: kết quả chung là không đạt", d && d.ket_qua === "khong_dat" && giong(loc(d, "khong_kiem_duoc"), ["A11"]) && giong(loc(d, "khong_dat"), ["A12"]), d); }
{ const r = psql(`begin; create role tk_thuong nologin; grant usage on schema public to tk_thuong; grant select on all tables in schema public to tk_thuong; grant create on schema public to tk_thuong;
    alter function public.hh86_tu_kiem() owner to tk_thuong; ${GOI} rollback;`), d = doc(r);
  ok("Quyền theo dòng che bớt dữ liệu: không kiểm được, không báo đạt", d && d.ket_qua === "khong_kiem_duoc" && ["A1", "A2", "A4", "A5", "A12"].every(m => d.dieu[m].ket_qua === "khong_kiem_duoc"), d || r); }
{ const r = psql(`set statement_timeout = '1ms'; ${GOI}`); ok("Quá giờ: hàm báo lỗi, không trả kết quả", !r.ok && /statement timeout/.test(r.err) && !r.out, r); }
ok("Sau mọi ca: dữ liệu vẫn đạt", (doc(psql(GOI)) || {}).ket_qua === "dat");
console.log(`\nTỔNG: đạt ${dat}, trượt ${truot}`); process.exit(truot ? 1 : 0);
