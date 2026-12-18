-- Kịch bản bài thử "máy chủ chặn ghi trùng" (cột req_id ở khoản thu, chi phí đơn, chi phí tháng). Chỉ dữ liệu giả, chỉ chạy trên
-- cụm tạm của bài thử. Mọi lần ghi chạy bằng vai đã đăng nhập (qua quyền và chốt của bảng như app), không bằng quyền quản trị.
-- Ca: gửi cùng mã hai lần chỉ có một dòng (lần hai bị từ chối đúng ràng buộc mã lần ghi, không ghi gì thêm, đọc lại được dòng đã có);
-- hai mã khác nhau ra hai dòng; không có mã (dòng cũ, cách ghi cũ) vẫn ghi nhiều dòng như trước; mã lần ghi của khoản thu không đổi được.
create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage, create on schema t to authenticated, anon;
grant all on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail) $$;
create function t.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  if uid is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;
-- Chạy một câu ghi; trả 'ok' hoặc 'sqlstate|ràng buộc|thông báo'.
create function t.run(q text) returns text language plpgsql as $$
declare st text; cn text; msg text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics st = returned_sqlstate, cn = constraint_name, msg = message_text;
  return st || '|' || coalesce(cn, '') || '|' || msg;
end $$;
grant execute on all functions in schema t to authenticated, anon;

\set OWNER '''00000000-0000-0000-0000-00000000000a'''
\set O1 '''20000000-0000-0000-0000-0000000000d1'''
insert into public.expense_categories (name) values ('Điện nước (giả)');
select t.as_user(:OWNER);
-- ===== Khoản thu =====
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001')$q$) as r \gset
select t.ok('khoản thu: lần 1 với mã R1 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001')$q$) as r \gset
select t.ok('khoản thu: gửi lại cùng mã R1 bị từ chối đúng ràng buộc mã lần ghi (23505, payments_req_id_key)', :'r' like '23505|payments_req_id_key|%', :'r');
select t.ok('khoản thu: cùng mã R1 chỉ có MỘT dòng', (select count(*) from public.payments where req_id = '30000000-0000-0000-0000-000000000001') = 1);
select t.ok('khoản thu: đọc lại được dòng đã có theo mã (20.000)', (select amount from public.payments where req_id = '30000000-0000-0000-0000-000000000001') = 20000);
select t.ok('khoản thu: lần gửi lại không phân bổ thêm (tổng phân bổ của mã R1 không quá 20.000)', (select coalesce(sum(a.goods_part + a.surcharge_part), 0) from public.payment_allocations a join public.payments p on p.id = a.payment_id where p.req_id = '30000000-0000-0000-0000-000000000001') <= 20000);
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000002')$q$) as r \gset
select t.ok('khoản thu: mã khác (R2) ghi được', :'r' = 'ok', :'r');
select t.ok('khoản thu: hai mã khác nhau ra hai dòng', (select count(*) from public.payments where req_id in ('30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002')) = 2);
select t.run($q$insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000a1', 7000, 'cash', 'confirmed')$q$) as r \gset
select t.ok('khoản thu: không có mã (cách ghi cũ) lần 1', :'r' = 'ok', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000a1', 7000, 'cash', 'confirmed')$q$) as r \gset
select t.ok('khoản thu: không có mã (cách ghi cũ) lần 2', :'r' = 'ok', :'r');
select t.ok('khoản thu: không có mã thì hai dòng như trước', (select count(*) from public.payments where amount = 7000 and req_id is null) = 2);
select t.run($q$update public.payments set req_id = '30000000-0000-0000-0000-000000000009' where req_id = '30000000-0000-0000-0000-000000000002'$q$) as r \gset
select t.ok('khoản thu: mã lần ghi không đổi được (HH86_REQ_ID_FIXED)', :'r' like '%HH86_REQ_ID_FIXED%', :'r');
-- ===== Chi phí đơn =====
select t.run($q$insert into public.order_expenses (order_id, kind, amount, req_id) values ('20000000-0000-0000-0000-0000000000d1', 'foam', 15000, '30000000-0000-0000-0000-000000000003')$q$) as r \gset
select t.ok('chi phí đơn: lần 1 với mã R3 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.order_expenses (order_id, kind, amount, req_id) values ('20000000-0000-0000-0000-0000000000d1', 'foam', 15000, '30000000-0000-0000-0000-000000000003')$q$) as r \gset
select t.ok('chi phí đơn: gửi lại cùng mã R3 bị từ chối đúng ràng buộc (23505, order_expenses_req_id_key)', :'r' like '23505|order_expenses_req_id_key|%', :'r');
select t.ok('chi phí đơn: cùng mã R3 chỉ có MỘT dòng', (select count(*) from public.order_expenses where req_id = '30000000-0000-0000-0000-000000000003') = 1);
select t.run($q$insert into public.order_expenses (order_id, kind, amount, req_id) values ('20000000-0000-0000-0000-0000000000d1', 'foam', 15000, '30000000-0000-0000-0000-000000000004')$q$) as r \gset
select t.ok('chi phí đơn: mã khác (R4) ghi được', :'r' = 'ok', :'r');
select t.ok('chi phí đơn: hai mã khác nhau ra hai dòng', (select count(*) from public.order_expenses where order_id = :O1 and amount = 15000) = 2);
select t.run($q$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-0000000000d1', 'ice', 3000)$q$) as r \gset
select t.ok('chi phí đơn: không có mã vẫn ghi được như trước', :'r' = 'ok', :'r');
-- ===== Chi phí tháng =====
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Điện nước (giả)'), 500000, '30000000-0000-0000-0000-000000000005')$q$) as r \gset
select t.ok('chi phí tháng: lần 1 với mã R5 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Điện nước (giả)'), 500000, '30000000-0000-0000-0000-000000000005')$q$) as r \gset
select t.ok('chi phí tháng: gửi lại cùng mã R5 bị từ chối đúng ràng buộc (23505, monthly_expenses_req_id_key)', :'r' like '23505|monthly_expenses_req_id_key|%', :'r');
select t.ok('chi phí tháng: cùng mã R5 chỉ có MỘT dòng', (select count(*) from public.monthly_expenses where req_id = '30000000-0000-0000-0000-000000000005') = 1);
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Điện nước (giả)'), 500000, '30000000-0000-0000-0000-000000000006')$q$) as r \gset
select t.ok('chi phí tháng: mã khác (R6) ghi được', :'r' = 'ok', :'r');
select t.ok('chi phí tháng: hai mã khác nhau ra hai dòng', (select count(*) from public.monthly_expenses where amount = 500000) = 2);
-- ===== Trừ cọc (Codex soát 2316084..0785853 lỗi 2) =====
select t.run($q$insert into public.deposit_uses (payment_id, amount, status, req_id) values ('40000000-0000-0000-0000-0000000000c2', 5000, 'approved', '30000000-0000-0000-0000-000000000007')$q$) as r \gset
select t.ok('trừ cọc: lần 1 với mã R7 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.deposit_uses (payment_id, amount, status, req_id) values ('40000000-0000-0000-0000-0000000000c2', 5000, 'approved', '30000000-0000-0000-0000-000000000007')$q$) as r \gset
select t.ok('trừ cọc: gửi lại cùng mã R7 không tạo dòng thứ hai (bị từ chối)', :'r' <> 'ok', :'r');
select t.ok('trừ cọc: cùng mã R7 chỉ có MỘT dòng, trừ đúng 5.000', (select count(*) || '|' || sum(amount) from public.deposit_uses where req_id = '30000000-0000-0000-0000-000000000007') = '1|5000');
select t.run($q$insert into public.deposit_uses (payment_id, amount, status) values ('40000000-0000-0000-0000-0000000000c2', 1000, 'approved')$q$) as r \gset
select t.ok('trừ cọc: không có mã (cách ghi cũ) vẫn ghi được', :'r' = 'ok', :'r');
select t.run($q$update public.deposit_uses set req_id = '30000000-0000-0000-0000-000000000019' where req_id = '30000000-0000-0000-0000-000000000007'$q$) as r \gset
select t.ok('trừ cọc: mã lần ghi không đổi được (HH86_REQ_ID_FIXED)', :'r' like '%HH86_REQ_ID_FIXED%', :'r');
-- ===== Hoàn tiền =====
select t.run($q$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 3000, 'cash', 'Hoàn thử (giả)', 'approved', '30000000-0000-0000-0000-000000000008')$q$) as r \gset
select t.ok('hoàn tiền: lần 1 với mã R8 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 3000, 'cash', 'Hoàn thử (giả)', 'approved', '30000000-0000-0000-0000-000000000008')$q$) as r \gset
select t.ok('hoàn tiền: gửi lại cùng mã R8 không tạo dòng thứ hai (bị từ chối)', :'r' <> 'ok', :'r');
select t.ok('hoàn tiền: cùng mã R8 chỉ có MỘT dòng, hoàn đúng 3.000', (select count(*) || '|' || sum(amount) from public.refunds where req_id = '30000000-0000-0000-0000-000000000008') = '1|3000');
select t.run($q$update public.refunds set req_id = '30000000-0000-0000-0000-000000000018' where req_id = '30000000-0000-0000-0000-000000000008'$q$) as r \gset
select t.ok('hoàn tiền: mã lần ghi không đổi được (HH86_REQ_ID_FIXED)', :'r' like '%HH86_REQ_ID_FIXED%', :'r');
reset role;
-- Dòng cũ (ghi trước khi có cột mã lần ghi, du_lieu_cu.sql): còn đủ, nội dung không đổi (trừ cột mới), mã lần ghi để trống.
select t.ok('dòng cũ: đủ 6 dòng đã chụp trước migration (mỗi bảng có cột mã lần ghi một dòng)', (select count(*) from cu.snap) = 6, (select count(*) from cu.snap)::text);
select t.ok('dòng cũ: khoản thu còn nguyên và để trống mã', (select bool_and(x.req_id is null and to_jsonb(x) - 'req_id' = s.j) from cu.snap s join public.payments x on x.id = s.id where s.tbl = 'payments') and (select count(*) from cu.snap where tbl = 'payments') = 2);
select t.ok('dòng cũ: chi phí đơn còn nguyên và để trống mã', (select bool_and(x.req_id is null and to_jsonb(x) - 'req_id' = s.j) from cu.snap s join public.order_expenses x on x.id = s.id where s.tbl = 'order_expenses'));
select t.ok('dòng cũ: trừ cọc còn nguyên và để trống mã', (select bool_and(x.req_id is null and to_jsonb(x) - 'req_id' = s.j) from cu.snap s join public.deposit_uses x on x.id = s.id where s.tbl = 'deposit_uses'));
select t.ok('dòng cũ: hoàn tiền còn nguyên và để trống mã', (select bool_and(x.req_id is null and to_jsonb(x) - 'req_id' = s.j) from cu.snap s join public.refunds x on x.id = s.id where s.tbl = 'refunds'));
select t.ok('dòng cũ: chi phí tháng còn nguyên và để trống mã', (select bool_and(x.req_id is null and to_jsonb(x) - 'req_id' = s.j) from cu.snap s join public.monthly_expenses x on x.id = s.id where s.tbl = 'monthly_expenses'));
