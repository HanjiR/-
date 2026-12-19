-- Dòng "cũ" (Codex soát 2316084..0785853 mục III): ghi TRƯỚC khi chạy migration thêm cột mã lần ghi, bằng vai chủ (qua quyền và chốt
-- của bảng như app). Sau đó chụp lại nội dung từng dòng vào cu.snap (quyền quản trị, chỉ đọc). Kịch bản kiểm sau khi chạy hết migration:
-- dòng cũ còn nguyên (cùng mã dòng, cùng nội dung trừ cột mới) và mã lần ghi để trống. Chỉ dữ liệu giả.
insert into public.expense_categories (name) values ('Thuê kho (giả, cũ)');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.payments (id, customer_id, amount, method, status) values
  ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000a1', 11000, 'cash', 'confirmed');
insert into public.payments (id, customer_id, amount, method, status, is_deposit) values
  ('40000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000a1', 60000, 'transfer', 'confirmed', true);
insert into public.deposit_uses (id, payment_id, amount, status) values
  ('40000000-0000-0000-0000-0000000000c3', '40000000-0000-0000-0000-0000000000c2', 10000, 'approved');
insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values
  ('40000000-0000-0000-0000-0000000000c4', '10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-0000000000c2', 5000, 'cash', 'Hoàn thử (giả, cũ)', 'approved');
insert into public.order_expenses (id, order_id, kind, amount) values
  ('40000000-0000-0000-0000-0000000000c5', '20000000-0000-0000-0000-0000000000d1', 'foam', 4000);
insert into public.monthly_expenses (id, month, category_id, amount) values
  ('40000000-0000-0000-0000-0000000000c6', date_trunc('month', current_date)::date, (select id from public.expense_categories where name = 'Thuê kho (giả, cũ)'), 70000);
reset role;
create schema cu;
create table cu.snap (tbl text, id uuid, j jsonb);
insert into cu.snap select 'payments', id, to_jsonb(x) from public.payments x where id::text like '40000000-%';
insert into cu.snap select 'deposit_uses', id, to_jsonb(x) from public.deposit_uses x where id::text like '40000000-%';
insert into cu.snap select 'refunds', id, to_jsonb(x) from public.refunds x where id::text like '40000000-%';
insert into cu.snap select 'order_expenses', id, to_jsonb(x) from public.order_expenses x where id::text like '40000000-%';
insert into cu.snap select 'monthly_expenses', id, to_jsonb(x) from public.monthly_expenses x where id::text like '40000000-%';
