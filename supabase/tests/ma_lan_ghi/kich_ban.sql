-- Kịch bản bài thử "máy chủ chặn ghi trùng" (cột req_id ở khoản thu, chi phí đơn, chi phí tháng). Chỉ dữ liệu giả, chỉ chạy trên
-- cụm tạm của bài thử. Mọi lần ghi chạy bằng vai đã đăng nhập (qua quyền và chốt của bảng như app), không bằng quyền quản trị.
-- Ca: gửi cùng mã hai lần chỉ có một dòng (lần hai: máy chủ báo HH86_REQ_ID_DONE trước mọi chốt nghiệp vụ, không ghi gì thêm, đọc lại
-- được dòng đã có); cùng mã mà nội dung khác: HH86_REQ_ID_CONFLICT; gửi lại khi chốt nghiệp vụ nay sẽ từ chối (điều chỉnh âm, hết cọc,
-- vượt số hoàn): vẫn HH86_REQ_ID_DONE (Codex soát 2316084..0785853 lỗi 3, 7);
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
-- Số dư lúc mở ô (21/12/2026): mọi lần ghi tiền có mã lần ghi gửi so_du_luc_mo; kịch bản đọc số dư thật ngay trong câu ghi.
create function t.sd(cust uuid, cong_no boolean) returns bigint language sql volatile security definer set search_path = '' as
  $$ select private.so_du_khach(cust, cong_no) $$;
-- Hoàn từ cọc (Codex c065b3c lỗi 3): kèm số cọc còn lại của khoản cọc, đọc ngay trong câu ghi.
create function t.cc(p uuid) returns bigint language sql volatile security definer set search_path = '' as
  $$ select private.coc_con(p) $$;
grant execute on all functions in schema t to authenticated, anon;

\set OWNER '''00000000-0000-0000-0000-00000000000a'''
\set O1 '''20000000-0000-0000-0000-0000000000d1'''
insert into public.expense_categories (name) values ('Điện nước (giả)');
select t.as_user(:OWNER);
-- ===== Khoản thu =====
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('khoản thu: lần 1 với mã R1 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('khoản thu: gửi lại cùng mã R1: máy chủ báo đã ghi (HH86_REQ_ID_DONE), không ghi gì thêm', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.ok('khoản thu: cùng mã R1 chỉ có MỘT dòng', (select count(*) from public.payments where req_id = '30000000-0000-0000-0000-000000000001') = 1);
select t.ok('khoản thu: đọc lại được dòng đã có theo mã (20.000)', (select amount from public.payments where req_id = '30000000-0000-0000-0000-000000000001') = 20000);
select t.ok('khoản thu: lần gửi lại không phân bổ thêm (tổng phân bổ của mã R1 không quá 20.000)', (select coalesce(sum(a.goods_part + a.surcharge_part), 0) from public.payment_allocations a join public.payments p on p.id = a.payment_id where p.req_id = '30000000-0000-0000-0000-000000000001') <= 20000);
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000002', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('khoản thu: mã khác (R2) cùng số tiền trong 30 phút, chưa xác nhận -> máy chủ từ chối HH86_NGHI_TRUNG (không ghi)', :'r' = 'P0001||HH86_NGHI_TRUNG', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id, dup_ok, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000002', true, t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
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
select t.ok('chi phí đơn: gửi lại cùng mã R3: máy chủ báo đã ghi (HH86_REQ_ID_DONE), không ghi gì thêm', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.ok('chi phí đơn: cùng mã R3 chỉ có MỘT dòng', (select count(*) from public.order_expenses where req_id = '30000000-0000-0000-0000-000000000003') = 1);
select t.run($q$insert into public.order_expenses (order_id, kind, amount, req_id) values ('20000000-0000-0000-0000-0000000000d1', 'foam', 15000, '30000000-0000-0000-0000-000000000004')$q$) as r \gset
select t.ok('chi phí đơn: mã khác (R4) cùng số tiền trong 30 phút, chưa xác nhận -> máy chủ từ chối HH86_NGHI_TRUNG (không ghi)', :'r' = 'P0001||HH86_NGHI_TRUNG', :'r');
select t.run($q$insert into public.order_expenses (order_id, kind, amount, req_id, dup_ok) values ('20000000-0000-0000-0000-0000000000d1', 'foam', 15000, '30000000-0000-0000-0000-000000000004', true)$q$) as r \gset
select t.ok('chi phí đơn: mã khác (R4) ghi được', :'r' = 'ok', :'r');
select t.ok('chi phí đơn: hai mã khác nhau ra hai dòng', (select count(*) from public.order_expenses where order_id = :O1 and amount = 15000) = 2);
select t.run($q$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-0000000000d1', 'ice', 3000)$q$) as r \gset
select t.ok('chi phí đơn: không có mã vẫn ghi được như trước', :'r' = 'ok', :'r');
-- ===== Chi phí tháng =====
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Điện nước (giả)'), 500000, '30000000-0000-0000-0000-000000000005')$q$) as r \gset
select t.ok('chi phí tháng: lần 1 với mã R5 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Điện nước (giả)'), 500000, '30000000-0000-0000-0000-000000000005')$q$) as r \gset
select t.ok('chi phí tháng: gửi lại cùng mã R5: máy chủ báo đã ghi (HH86_REQ_ID_DONE), không ghi gì thêm', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.ok('chi phí tháng: cùng mã R5 chỉ có MỘT dòng', (select count(*) from public.monthly_expenses where req_id = '30000000-0000-0000-0000-000000000005') = 1);
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Điện nước (giả)'), 500000, '30000000-0000-0000-0000-000000000006')$q$) as r \gset
select t.ok('chi phí tháng: mã khác (R6) cùng số tiền trong 30 phút, chưa xác nhận -> máy chủ từ chối HH86_NGHI_TRUNG (không ghi)', :'r' = 'P0001||HH86_NGHI_TRUNG', :'r');
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id, dup_ok) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Điện nước (giả)'), 500000, '30000000-0000-0000-0000-000000000006', true)$q$) as r \gset
select t.ok('chi phí tháng: mã khác (R6) ghi được', :'r' = 'ok', :'r');
select t.ok('chi phí tháng: hai mã khác nhau ra hai dòng', (select count(*) from public.monthly_expenses where amount = 500000) = 2);
-- ===== Trừ cọc (Codex soát 2316084..0785853 lỗi 2) =====
select t.run($q$insert into public.deposit_uses (payment_id, amount, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c2', 5000, 'approved', '30000000-0000-0000-0000-000000000007', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('trừ cọc: lần 1 với mã R7 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.deposit_uses (payment_id, amount, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c2', 5000, 'approved', '30000000-0000-0000-0000-000000000007', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('trừ cọc: gửi lại cùng mã R7: máy chủ báo đã ghi (HH86_REQ_ID_DONE), không tạo dòng thứ hai', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.ok('trừ cọc: cùng mã R7 chỉ có MỘT dòng, trừ đúng 5.000', (select count(*) || '|' || sum(amount) from public.deposit_uses where req_id = '30000000-0000-0000-0000-000000000007') = '1|5000');
select t.run($q$insert into public.deposit_uses (payment_id, amount, status) values ('40000000-0000-0000-0000-0000000000c2', 1000, 'approved')$q$) as r \gset
select t.ok('trừ cọc: không có mã (cách ghi cũ) vẫn ghi được', :'r' = 'ok', :'r');
select t.run($q$update public.deposit_uses set req_id = '30000000-0000-0000-0000-000000000019' where req_id = '30000000-0000-0000-0000-000000000007'$q$) as r \gset
select t.ok('trừ cọc: mã lần ghi không đổi được (HH86_REQ_ID_FIXED)', :'r' like '%HH86_REQ_ID_FIXED%', :'r');
-- ===== Hoàn tiền =====
select t.run($q$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 3000, 'cash', 'Hoàn thử (giả)', 'approved', '30000000-0000-0000-0000-000000000008', t.sd('10000000-0000-0000-0000-0000000000a1', false), t.cc('40000000-0000-0000-0000-0000000000c2'))$q$) as r \gset
select t.ok('hoàn tiền: lần 1 với mã R8 ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 3000, 'cash', 'Hoàn thử (giả)', 'approved', '30000000-0000-0000-0000-000000000008', t.sd('10000000-0000-0000-0000-0000000000a1', false), t.cc('40000000-0000-0000-0000-0000000000c2'))$q$) as r \gset
select t.ok('hoàn tiền: gửi lại cùng mã R8: máy chủ báo đã ghi (HH86_REQ_ID_DONE), không tạo dòng thứ hai', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.ok('hoàn tiền: cùng mã R8 chỉ có MỘT dòng, hoàn đúng 3.000', (select count(*) || '|' || sum(amount) from public.refunds where req_id = '30000000-0000-0000-0000-000000000008') = '1|3000');
select t.run($q$update public.refunds set req_id = '30000000-0000-0000-0000-000000000018' where req_id = '30000000-0000-0000-0000-000000000008'$q$) as r \gset
select t.ok('hoàn tiền: mã lần ghi không đổi được (HH86_REQ_ID_FIXED)', :'r' like '%HH86_REQ_ID_FIXED%', :'r');
-- ===== Kiểm mã TRƯỚC chốt nghiệp vụ (Codex soát 2316084..0785853 lỗi 3, 7) =====
-- K1. Chi phí tháng: +100.000 (R9), rồi điều chỉnh âm −100.000 (R10, tổng về 0). Gửi lại R10: chốt "không âm" lẽ ra từ chối
-- (tổng sẽ là −100.000) nhưng đây là lần gửi lại một lần ghi đã thành công -> phải là HH86_REQ_ID_DONE, không phải HH86_EXPENSE_NEGATIVE.
insert into public.expense_categories (name) values ('Quảng cáo (giả)');
set role authenticated;
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Quảng cáo (giả)'), 100000, '30000000-0000-0000-0000-000000000009')$q$) as r \gset
select t.ok('K1 chi phí tháng: +100.000 (R9) ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, note, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Quảng cáo (giả)'), -100000, 'Ghi nhầm (giả)', '30000000-0000-0000-0000-000000000010')$q$) as r \gset
select t.ok('K1 chi phí tháng: điều chỉnh âm −100.000 (R10) ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, note, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Quảng cáo (giả)'), -100000, 'Ghi nhầm (giả)', '30000000-0000-0000-0000-000000000010')$q$) as r \gset
select t.ok('K1 chi phí tháng: gửi lại R10 -> HH86_REQ_ID_DONE (không phải HH86_EXPENSE_NEGATIVE)', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.ok('K1 chi phí tháng: R10 vẫn một dòng', (select count(*) from public.monthly_expenses where req_id = '30000000-0000-0000-0000-000000000010') = 1);
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, note, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Quảng cáo (giả)'), -100000, 'Ghi nhầm (giả)  ', '30000000-0000-0000-0000-000000000010')$q$) as r \gset
select t.ok('K1 chi phí tháng: ghi chú chỉ khác dấu cách đầu/cuối (máy chủ tự bỏ) vẫn là giống', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
-- K2. Chi phí đơn: điều chỉnh âm về 0 rồi gửi lại.
select t.run($q$insert into public.order_expenses (order_id, kind, amount, note, req_id) values ('20000000-0000-0000-0000-0000000000d1', 'ice', -3000, 'Ghi nhầm đá (giả)', '30000000-0000-0000-0000-000000000011')$q$) as r \gset
select t.ok('K2 chi phí đơn: điều chỉnh âm −3.000 (R11) ghi được', :'r' = 'ok', :'r');
select t.run($q$insert into public.order_expenses (order_id, kind, amount, note, req_id) values ('20000000-0000-0000-0000-0000000000d1', 'ice', -3000, 'Ghi nhầm đá (giả)', '30000000-0000-0000-0000-000000000011')$q$) as r \gset
select t.ok('K2 chi phí đơn: gửi lại R11 -> HH86_REQ_ID_DONE (không phải HH86_EXPENSE_NEGATIVE)', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
-- K3. Trừ cọc hết phần cọc còn lại rồi gửi lại: không phải "vượt số cọc".
select public.t_giao_don('20000000-0000-0000-0000-0000000000d7');  -- thêm nợ 100.000 để số trừ không vượt nợ
select (60000 - 10000 - 5000 - 1000 - 5000 - 3000) as free \gset
select t.run(format($q$insert into public.deposit_uses (payment_id, amount, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c2', %s, 'approved', '30000000-0000-0000-0000-000000000012', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$, :free)) as r \gset
select t.ok('K3 trừ cọc: trừ hết phần cọc còn lại (R12) ghi được', :'r' = 'ok', :'r');
select t.run(format($q$insert into public.deposit_uses (payment_id, amount, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c2', %s, 'approved', '30000000-0000-0000-0000-000000000012', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$, :free)) as r \gset
select t.ok('K3 trừ cọc: gửi lại R12 -> HH86_REQ_ID_DONE (không phải HH86_DEPOSIT_EXCEEDS)', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
-- K4. Cùng mã, nội dung khác: báo rõ HH86_REQ_ID_CONFLICT (không phải "trùng" như gửi lại đúng), không ghi gì.
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 21000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K4 khoản thu: R1 với số tiền khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'transfer', 'confirmed', '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K4 khoản thu: R1 với phương thức khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, paid_on, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', current_date - 1, '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K4 khoản thu: R1 với ngày khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, order_id, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', '20000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K4 khoản thu: R1 với đơn đích khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, note, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', 'ghi chú khác (giả)', '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K4 khoản thu: R1 với ghi chú khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.payments (customer_id, amount, method, status, is_deposit, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', 'confirmed', true, '30000000-0000-0000-0000-000000000001', t.sd('10000000-0000-0000-0000-0000000000a1', false))$q$) as r \gset
select t.ok('K4 khoản thu: R1 thành tiền cọc -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.order_expenses (order_id, kind, amount, req_id) values ('20000000-0000-0000-0000-0000000000d1', 'bag', 15000, '30000000-0000-0000-0000-000000000003')$q$) as r \gset
select t.ok('K4 chi phí đơn: R3 với loại khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.monthly_expenses (month, category_id, amount, note, req_id) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Quảng cáo (giả)'), -90000, 'Ghi nhầm (giả)', '30000000-0000-0000-0000-000000000010')$q$) as r \gset
select t.ok('K4 chi phí tháng: R10 với số tiền khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.deposit_uses (payment_id, amount, order_id, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c2', 5000, '20000000-0000-0000-0000-0000000000d1', 'approved', '30000000-0000-0000-0000-000000000007', t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K4 trừ cọc: R7 với đơn đích khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 3000, 'transfer', 'Hoàn thử (giả)', 'approved', '30000000-0000-0000-0000-000000000008', t.sd('10000000-0000-0000-0000-0000000000a1', false), t.cc('40000000-0000-0000-0000-0000000000c2'))$q$) as r \gset
select t.ok('K4 hoàn tiền: R8 với phương thức khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
select t.run($q$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 3000, 'cash', 'Lý do khác (giả)', 'approved', '30000000-0000-0000-0000-000000000008', t.sd('10000000-0000-0000-0000-0000000000a1', false), t.cc('40000000-0000-0000-0000-0000000000c2'))$q$) as r \gset
select t.ok('K4 hoàn tiền: R8 với lý do khác -> HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
-- K5. Hoàn tiền: gửi lại khi số hoàn nay vượt số còn lại -> vẫn HH86_REQ_ID_DONE. Cọc đã trừ hết ở K3 nên R8 gửi lại lẽ ra "vượt".
select t.run($q$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 3000, 'cash', 'Hoàn thử (giả)', 'approved', '30000000-0000-0000-0000-000000000008', t.sd('10000000-0000-0000-0000-0000000000a1', false), t.cc('40000000-0000-0000-0000-0000000000c2'))$q$) as r \gset
select t.ok('K5 hoàn tiền: gửi lại R8 khi cọc đã hết -> HH86_REQ_ID_DONE (không phải HH86_REFUND_EXCEEDS)', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.ok('K: mọi mã thử chỉ có đúng một dòng', (select count(*) from (select req_id from public.payments where req_id is not null union all select req_id from public.order_expenses where req_id is not null union all select req_id from public.monthly_expenses where req_id is not null union all select req_id from public.deposit_uses where req_id is not null union all select req_id from public.refunds where req_id is not null) z) = (select count(distinct req_id) from (select req_id from public.payments where req_id is not null union all select req_id from public.order_expenses where req_id is not null union all select req_id from public.monthly_expenses where req_id is not null union all select req_id from public.deposit_uses where req_id is not null union all select req_id from public.refunds where req_id is not null) z));
-- K6. Trả hàng / hủy giao (hàm một lần): gửi lại sau khi đã trả HẾT số lượng -> trả kết quả cũ (repeat), không phải "vượt số còn lại".
select public.t_giao_don('20000000-0000-0000-0000-0000000000d6');
select t.run($q$select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-000000000013', (select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000d6'), 1, 'Khách trả (giả)', null, 'approved', null)$q$) as r \gset
select t.ok('K6 trả hàng: trả hết 1 kg (R13) ghi được', :'r' = 'ok', :'r');
select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-000000000013', (select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000d6'), 1, 'Khách trả (giả)', null, 'approved', null)::jsonb ->> 'repeat' as r \gset
select t.ok('K6 trả hàng: gửi lại R13 khi hàng đã trả hết -> kết quả cũ (repeat), không báo vượt số còn lại', :'r' = 'true', :'r');
select t.ok('K6 trả hàng: R13 một dòng điều chỉnh', (select count(*) from public.order_adjustments where id = '30000000-0000-0000-0000-000000000013') = 1);
-- K7 (Codex 0785853..27d793e lỗi 6): trừ cọc KHÔNG ghi đơn đích, khoản cọc có đơn -> máy chủ tự điền đơn của khoản cọc vào dòng đã lưu.
-- Gửi lại y nguyên (đơn đích vẫn trống) phải là HH86_REQ_ID_DONE, không phải HH86_REQ_ID_CONFLICT.
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-0000000000d9', '10000000-0000-0000-0000-0000000000a1', 'draft', private.vn_today());
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000d9', 'T-CM-1', 1, 100000, 'manual');
select t.run($q$insert into public.payments (id, customer_id, amount, method, status, is_deposit, order_id, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c7', '10000000-0000-0000-0000-0000000000a1', 4000, 'cash', 'confirmed', true, '20000000-0000-0000-0000-0000000000d9', '30000000-0000-0000-0000-000000000020', t.sd('10000000-0000-0000-0000-0000000000a1', false))$q$) as r \gset
select t.ok('K7 cọc có đơn đích ghi được', :'r' = 'ok', :'r');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000d9';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000d9';
select t.run($q$insert into public.deposit_uses (payment_id, amount, status, req_id, dup_ok, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c7', 1000, 'approved', '30000000-0000-0000-0000-000000000021', true, t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K7 trừ cọc không ghi đơn đích (R21) ghi được, máy chủ tự điền đơn của khoản cọc', :'r' = 'ok' and (select order_id from public.deposit_uses where req_id = '30000000-0000-0000-0000-000000000021') = '20000000-0000-0000-0000-0000000000d9', :'r');
select t.run($q$insert into public.deposit_uses (payment_id, amount, status, req_id, dup_ok, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c7', 1000, 'approved', '30000000-0000-0000-0000-000000000021', true, t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K7 gửi lại R21 y nguyên -> HH86_REQ_ID_DONE (không phải nội dung khác)', :'r' = 'P0001||HH86_REQ_ID_DONE', :'r');
select t.run($q$insert into public.deposit_uses (payment_id, amount, status, req_id, order_id, dup_ok, so_du_luc_mo) values ('40000000-0000-0000-0000-0000000000c7', 1000, 'approved', '30000000-0000-0000-0000-000000000021', '20000000-0000-0000-0000-0000000000d6', true, t.sd('10000000-0000-0000-0000-0000000000a1', true))$q$) as r \gset
select t.ok('K7 gửi lại R21 với đơn đích KHÁC -> vẫn HH86_REQ_ID_CONFLICT', :'r' = 'P0001||HH86_REQ_ID_CONFLICT', :'r');
-- K8 (Codex 27d793e..70a3fe3 lỗi 8): trả hàng với số lượng hơn 3 chữ số thập phân (1,2345 kg). Cột lưu 3 chữ số (1,235); gửi lại y nguyên
-- (cùng mã, cùng 1,2345) phải trả kết quả cũ (repeat), không phải "nội dung khác lần ghi trước".
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-0000000000da', '10000000-0000-0000-0000-0000000000a1', 'draft', private.vn_today());
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000da', 'T-CM-1', 5, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000da';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000da';
select t.run($q$select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-000000000030', (select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000da'), 1.2345, 'Khách trả (giả)', null, 'approved', null)$q$) as r \gset
select t.ok('K8 trả 1,2345 kg ghi được, lưu 1,235', :'r' = 'ok' and (select qty_change from public.order_adjustments where id = '30000000-0000-0000-0000-000000000030') = -1.235, :'r');
select t.run($q$select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-000000000030', (select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000da'), 1.2345, 'Khách trả (giả)', null, 'approved', null)$q$) as r \gset
select t.ok('K8 gửi lại y nguyên 1,2345 -> kết quả cũ, không báo nội dung khác', :'r' = 'ok', :'r');
select t.ok('K8 một dòng điều chỉnh', (select count(*) from public.order_adjustments where id = '30000000-0000-0000-0000-000000000030') = 1);
select t.run($q$select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-000000000030', (select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000da'), 1.236, 'Khách trả (giả)', null, 'approved', null)$q$) as r \gset
select t.ok('K8 cùng mã, số lượng khác thật (1,236) -> vẫn nội dung khác', :'r' like '%HH86_REQUEST_CONFLICT%', :'r');
reset role;
-- Dòng cũ (ghi trước khi có cột mã lần ghi, du_lieu_cu.sql): còn đủ, nội dung không đổi (trừ cột mới), mã lần ghi để trống.
-- Codex 0785853..27d793e mục III: đếm số dòng NỐI ĐƯỢC (không dùng bool_and, vì nối không ra dòng nào thì bool_and là null).
select t.ok('dòng cũ: đủ 6 dòng đã chụp trước migration (mỗi bảng có cột mã lần ghi một dòng)', (select count(*) from cu.snap) = 6, (select count(*) from cu.snap)::text);
select t.ok('dòng cũ: khoản thu còn nguyên và để trống mã (đếm số dòng nối được = số dòng đã chụp, > 0)',
  (select count(*) from cu.snap s join public.payments x on x.id = s.id where s.tbl = 'payments' and x.req_id is null and to_jsonb(x) - 'req_id' - 'dup_ok' - 'so_du_luc_mo' = s.j and x.so_du_luc_mo is null)
  = (select count(*) from cu.snap where tbl = 'payments') and (select count(*) from cu.snap where tbl = 'payments') > 0,
  (select count(*) from cu.snap s join public.payments x on x.id = s.id where s.tbl = 'payments')::text || '/' || (select count(*) from cu.snap where tbl = 'payments')::text);
select t.ok('dòng cũ: chi phí đơn còn nguyên và để trống mã (đếm số dòng nối được = số dòng đã chụp, > 0)',
  (select count(*) from cu.snap s join public.order_expenses x on x.id = s.id where s.tbl = 'order_expenses' and x.req_id is null and to_jsonb(x) - 'req_id' - 'dup_ok' = s.j)
  = (select count(*) from cu.snap where tbl = 'order_expenses') and (select count(*) from cu.snap where tbl = 'order_expenses') > 0,
  (select count(*) from cu.snap s join public.order_expenses x on x.id = s.id where s.tbl = 'order_expenses')::text || '/' || (select count(*) from cu.snap where tbl = 'order_expenses')::text);
select t.ok('dòng cũ: trừ cọc còn nguyên và để trống mã (đếm số dòng nối được = số dòng đã chụp, > 0)',
  (select count(*) from cu.snap s join public.deposit_uses x on x.id = s.id where s.tbl = 'deposit_uses' and x.req_id is null and to_jsonb(x) - 'req_id' - 'dup_ok' - 'so_du_luc_mo' = s.j and x.so_du_luc_mo is null)
  = (select count(*) from cu.snap where tbl = 'deposit_uses') and (select count(*) from cu.snap where tbl = 'deposit_uses') > 0,
  (select count(*) from cu.snap s join public.deposit_uses x on x.id = s.id where s.tbl = 'deposit_uses')::text || '/' || (select count(*) from cu.snap where tbl = 'deposit_uses')::text);
select t.ok('dòng cũ: hoàn tiền còn nguyên và để trống mã (đếm số dòng nối được = số dòng đã chụp, > 0)',
  (select count(*) from cu.snap s join public.refunds x on x.id = s.id where s.tbl = 'refunds' and x.req_id is null and to_jsonb(x) - 'req_id' - 'dup_ok' - 'so_du_luc_mo' - 'coc_con_luc_mo' = s.j and x.so_du_luc_mo is null and x.coc_con_luc_mo is null)
  = (select count(*) from cu.snap where tbl = 'refunds') and (select count(*) from cu.snap where tbl = 'refunds') > 0,
  (select count(*) from cu.snap s join public.refunds x on x.id = s.id where s.tbl = 'refunds')::text || '/' || (select count(*) from cu.snap where tbl = 'refunds')::text);
select t.ok('dòng cũ: chi phí tháng còn nguyên và để trống mã (đếm số dòng nối được = số dòng đã chụp, > 0)',
  (select count(*) from cu.snap s join public.monthly_expenses x on x.id = s.id where s.tbl = 'monthly_expenses' and x.req_id is null and to_jsonb(x) - 'req_id' - 'dup_ok' = s.j)
  = (select count(*) from cu.snap where tbl = 'monthly_expenses') and (select count(*) from cu.snap where tbl = 'monthly_expenses') > 0,
  (select count(*) from cu.snap s join public.monthly_expenses x on x.id = s.id where s.tbl = 'monthly_expenses')::text || '/' || (select count(*) from cu.snap where tbl = 'monthly_expenses')::text);

-- ===== Cảnh báo nghi trùng: public.hh86_nghi_trung (chủ DUYỆT 18/12/2026, Codex soát 0785853..27d793e lỗi 1, 2, 11, 12) =====
create function t.nt(loai text, cid uuid, amt bigint, oid uuid default null, mon date default null, cat bigint default null) returns json language plpgsql as $$
begin
  return public.hh86_nghi_trung(loai, cid, amt, oid, mon, cat);
exception when others then
  return json_build_object('error', sqlerrm);
end $$;
grant execute on function t.nt(text, uuid, bigint, uuid, date, bigint) to authenticated, anon;
reset role;
select t.as_user(:OWNER);
insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000a1', 77000, 'cash', 'confirmed');
select t.ok('NT1 khoản thu 77.000 vừa ghi: nghi trùng trả đúng một dòng, loại khoản thu, có giờ và trạng thái',
  (select json_array_length(j) = 1 and j->0->>'kind' = 'payment' and (j->0->>'amount')::bigint = 77000 and j->0->>'status' = 'confirmed' and j->0->>'at' is not null
     from (select t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 77000) j) z), t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 77000)::text);
select t.ok('NT2 khác số tiền: không nghi trùng', json_array_length(t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 77001)) = 0);
select t.ok('NT3 cùng số tiền nhưng loại khác (tiền cọc): không nghi trùng', json_array_length(t.nt('deposit', '10000000-0000-0000-0000-0000000000a1', 77000)) = 0);
-- Dòng cũ hơn 30 phút không tính.
reset role;
set session_replication_role = replica;
insert into public.payments (customer_id, amount, method, status, created_at) values ('10000000-0000-0000-0000-0000000000a1', 88000, 'cash', 'confirmed', now() - interval '31 minutes');
set session_replication_role = origin;
select t.as_user(:OWNER);
select t.ok('NT4 khoản ghi 31 phút trước: không nghi trùng', json_array_length(t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 88000)) = 0);
-- Quyền: bán hàng khác (không phụ trách khách A1) không thấy gì; chưa đăng nhập bị từ chối.
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ee', 'banhang.b@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-0000000000ee', 'Bán hàng B (giả)', 'sales');
select t.as_user('00000000-0000-0000-0000-0000000000ee');
select t.ok('NT5 bán hàng không phụ trách khách: không thấy dòng nào', json_array_length(t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 77000)) = 0,
  t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 77000)::text);
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok('NT6 bán hàng phụ trách khách A1: thấy dòng nghi trùng', json_array_length(t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 77000)) = 1);
select t.as_user(null);
select t.ok('NT7 chưa đăng nhập: bị từ chối', t.nt('payment', '10000000-0000-0000-0000-0000000000a1', 77000)->>'error' like 'permission denied%');
-- Chi phí tháng nhóm Lương: chủ thấy, kế toán (không xem Lương) không thấy, không lộ số Lương.
reset role;
select t.as_user(:OWNER);
insert into public.monthly_expenses (month, category_id, amount) values (date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Lương chủ'), 9000000);
select t.ok('NT8 chủ: chi phí tháng Lương cùng tháng + loại + số tiền là nghi trùng',
  json_array_length(t.nt('monthly_expense', null, 9000000, null, current_date, (select id from public.expense_categories where name = 'Lương chủ'))) = 1);
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok('NT9 kế toán: không thấy dòng Lương (không lộ Lương)',
  json_array_length(t.nt('monthly_expense', null, 9000000, null, current_date, (select id from public.expense_categories where name = 'Lương chủ'))) = 0,
  t.nt('monthly_expense', null, 9000000, null, current_date, (select id from public.expense_categories where name = 'Lương chủ'))::text);
-- Đơn mới cùng khách + cùng tiền hàng.
reset role;
select t.as_user(:OWNER);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000e1', 'T-CM-1', 3, 110000, 'manual');
select t.ok('NT10 đơn mới (kể cả còn nháp) cùng khách, cùng tiền hàng 330.000: nghi trùng',
  (select json_array_length(j) = 1 and j->0->>'kind' = 'order' from (select t.nt('order', '10000000-0000-0000-0000-0000000000a1', 330000) j) z),
  t.nt('order', '10000000-0000-0000-0000-0000000000a1', 330000)::text);
select t.ok('NT11 đơn khác tiền hàng: không nghi trùng', json_array_length(t.nt('order', '10000000-0000-0000-0000-0000000000a1', 320000)) = 0);
select t.ok('NT12 loại lạ bị từ chối', t.nt('bogus', '10000000-0000-0000-0000-0000000000a1', 1)->>'error' like '%HH86_BAD_INPUT%');
reset role;
select t.ok('NT13 hàm chỉ đọc (STABLE), chạy theo quyền người gọi (không SECURITY DEFINER), anon không có quyền gọi',
  (select provolatile = 's' and not prosecdef from pg_proc where proname = 'hh86_nghi_trung') and not has_function_privilege('anon', 'public.hh86_nghi_trung(text, uuid, bigint, uuid, date, bigint, text)', 'execute'));
