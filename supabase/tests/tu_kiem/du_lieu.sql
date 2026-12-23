-- Dữ liệu giả cho bài thử tự kiểm. Mọi thứ ghi qua máy chủ với vai chủ, như app, để có đủ mọi loại dòng tiền.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.products (sku, name, base_unit) values ('T-1', 'Chả mực giả', 'kg'), ('T-2', 'Mực khô giả', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-1', 50001, '2026-01-01'), ('T-2', 70000, '2026-01-01');
insert into public.customers (id, code, name, group_code, owner_id, status, surcharge_bp) values
  ('c0000000-0000-0000-0000-000000000001', 'K1', 'Khách giả 1', 't_rest', '00000000-0000-0000-0000-00000000000a', 'active', 450),
  ('c0000000-0000-0000-0000-000000000002', 'K2', 'Khách giả 2', 't_rest', '00000000-0000-0000-0000-00000000000a', 'active', 0);

create schema t;
grant usage on schema t to authenticated;
create function t.k(n int) returns uuid language sql immutable as $$ select ('c0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.o(n int) returns uuid language sql immutable as $$ select ('d0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.l(n int) returns uuid language sql immutable as $$ select ('e0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.x(n int) returns uuid language sql immutable as $$ select ('f0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;

-- Nợ đầu kỳ: một khoản đang trả dở, một khoản ghi nhầm đã bỏ.
select public.hh86_ghi_no_dau_ky(t.x(1), t.k(1), 500003, '2026-11-01', '2026-11-10', 'zalo', 'Tin nhắn giả', null);
select public.hh86_ghi_no_dau_ky(t.x(2), t.k(1), 77000, '2026-11-02', '2026-11-10', 'bank', 'Sao kê giả', null);
select public.hh86_bo_no_dau_ky((select id from public.receivables where req_id = t.x(2)), 'Ghi nhầm (giả)');

-- Đơn 1: hai dòng, có chiết khấu và thu thêm; trả hàng hai lần, khách chịu một phần hàng hỏng, bỏ một dòng khách chịu; ghi thêm; đổi giá.
insert into public.orders (id, customer_id, discount_total, delivery_on) values (t.o(1), t.k(1), 10001, private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(1), t.o(1), 'T-1', 3.333, 100001, 'manual'), (t.l(2), t.o(1), 'T-2', 2, 150000, 'manual');
update public.orders set status = 'delivered' where id = t.o(1);
select public.hh86_ghi_tra_hang(t.x(10), t.l(1), 1.111, 'Lý do giả', 'other', 'approved', null);
select public.hh86_ghi_tra_hang(t.x(11), t.l(1), 0.5, 'Lý do giả', 'defective', 'approved', '{"payer_case":"shop_billed","amount":30000,"method":"cash"}');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(12), t.o(1), t.l(1), t.x(10), 0.7, 'discard', 'customer');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(13), t.o(1), t.l(1), t.x(10), 0.3, 'discard', 'customer');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(13);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(14), t.o(1), t.l(1), t.x(11), 0.5, 'resell');
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.x(15), t.l(2), 'entry_fix', 'T-2', 150000, 0.5, 'Ghi thêm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (t.l(2), 'price_change', -20000, 'Đổi giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values (t.l(2), 'short', -0.7, 'Thiếu (giả)', 'approved');
insert into public.payments (id, customer_id, amount, method, status, order_id) values (t.x(20), t.k(1), 700007, 'cash', 'confirmed', t.o(1));

-- Đơn 2: giao, đưa về chưa giao (hàng hỏng khách chịu ghi thẳng), sửa cả số lượng, giá, tỉ lệ thu thêm rồi giao lại.
insert into public.orders (id, customer_id) values (t.o(2), t.k(1));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(3), t.o(2), 'T-1', 5, 90000, 'manual');
update public.orders set status = 'delivered' where id = t.o(2);
select public.hh86_ghi_huy_giao(t.x(30), t.o(2), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, reversal_id, qty, condition, payer) values (t.x(31), t.o(2), t.l(3), t.x(30), 4, 'discard', 'customer');
update public.order_lines set qty_ordered = 3, unit_price = 95000 where id = t.l(3);
update public.orders set surcharge_bp = 1000 where id = t.o(2);
update public.orders set status = 'delivered' where id = t.o(2);

-- Đơn 3: trả hai lần khách đều chịu, rồi hủy cả đơn: phần khách chịu thành khoản riêng; bỏ một khoản riêng sau khi hủy.
insert into public.orders (id, customer_id) values (t.o(3), t.k(1));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(4), t.o(3), 'T-2', 4, 120003, 'manual');
update public.orders set status = 'delivered' where id = t.o(3);
select public.hh86_ghi_tra_hang(t.x(40), t.l(4), 1, 'Lý do giả', 'other', 'approved', null);
select public.hh86_ghi_tra_hang(t.x(41), t.l(4), 1.5, 'Lý do giả', 'other', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(42), t.o(3), t.l(4), t.x(40), 0.333, 'discard', 'customer');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(43), t.o(3), t.l(4), t.x(41), 1.25, 'discard', 'customer');
select public.hh86_ghi_huy_giao(t.x(44), t.o(3), 'cancel_order', 'Hủy (giả)', 'other', 'failed_delivery', 'approved', '{"payer_case":"shop_billed","amount":45000,"method":"transfer"}');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(42);

-- Đơn 4: hủy vì giao không thành, chưa từng giao; hàng về ghi thẳng.
insert into public.orders (id, customer_id) values (t.o(4), t.k(2));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(5), t.o(4), 'T-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = t.o(4);
update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'failed_delivery' where id = t.o(4);
insert into public.returned_goods (id, order_id, order_line_id, qty, condition, payer) values (t.x(50), t.o(4), t.l(5), 1.5, 'discard', 'customer');

-- Khách 2: cọc gắn đơn, trừ cọc, hoàn cọc; trả dư thành trả trước, hoàn trả trước, một lần hoàn đang chờ; khoản thu chờ và bị từ chối.
insert into public.orders (id, customer_id) values (t.o(5), t.k(2));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(6), t.o(5), 'T-2', 2, 200000, 'manual');
insert into public.payments (id, customer_id, amount, method, status, is_deposit, order_id) values (t.x(60), t.k(2), 250000, 'transfer', 'confirmed', true, t.o(5));
update public.orders set status = 'delivered' where id = t.o(5);
insert into public.deposit_uses (id, payment_id, amount, status) values (t.x(61), t.x(60), 150000, 'approved');
insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values (t.x(62), t.k(2), 'deposit', t.x(60), 40000, 'cash', 'Hoàn cọc giả', 'approved');
reset role;
select private.so_du_khach(t.k(2), true) as sd \gset
set role authenticated;
insert into public.payments (id, customer_id, amount, method, status, req_id, so_du_luc_mo) values (t.x(63), t.k(2), 900000, 'cash', 'confirmed', t.x(64), :sd);
-- Đơn 5 đã trả đủ rồi mới trả hàng: máy chủ giải phóng phần tiền dư về trả trước (dòng hoàn ngược).
select public.hh86_ghi_tra_hang(t.x(73), t.l(6), 0.5, 'Lý do giả', 'other', 'approved', null);
insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(65), t.k(2), 'credit', 60000, 'cash', 'Hoàn giả', 'approved');
reset role;
select private.so_du_khach(t.k(2), true) as sd \gset
set role authenticated;
insert into public.payments (id, customer_id, amount, method, status, req_id, so_du_luc_mo, dup_ok) values (t.x(66), t.k(2), 900000, 'cash', 'confirmed', t.x(67), :sd, true);
insert into public.order_expenses (id, order_id, kind, amount, req_id) select t.x(68), t.o(5), 'ice', 15000, t.x(69);
insert into public.orders (id, customer_id) values (t.o(6), t.k(2));   -- đơn nháp chưa có dòng
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(70), t.k(2), 'credit', 5000, 'cash', 'Chờ (giả)', 'pending');
insert into public.payments (id, customer_id, amount, method, status) values (t.x(71), t.k(2), 11000, 'cash', 'pending'), (t.x(72), t.k(2), 12000, 'cash', 'pending');
update public.payments set status = 'rejected' where id = t.x(72);
