-- Kịch bản dữ liệu giả để so lãi tháng giữa app (JavaScript) và máy chủ (private.month_figures). Mọi tên, số tiền là giả.
-- Chạy sau du_lieu_gia.sql của bộ thử đồng thời (người dùng, khách A1, sản phẩm T-CM-1 giá vốn 50.000).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
-- Đơn có cước, giao rồi hàng quay về, giao lại với cước mới (soát chéo mục 15 / Codex mục 2): 30.000 + 40.000.
insert into public.orders (id, customer_id, status, shipping_payer, shipping_cost) values ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000a1', 'draft', 'shop', 30000);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000e1', 'T-CM-1', 3, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000e1';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e1';
insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Hàng quay về (giả)', 'approved');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e1';
update public.orders set shipping_cost = 40000 where id = '20000000-0000-0000-0000-0000000000e1';
-- Đơn có cước bị đưa về chưa giao và chưa giao lại.
insert into public.orders (id, customer_id, status, shipping_payer, shipping_cost) values ('20000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-0000000000a1', 'draft', 'shop', 25000);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000e2', 'T-CM-1', 2, 90000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000e2';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e2';
insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Bấm nhầm (giả)', 'approved');
-- Đơn có chiết khấu, trả 1 kg; một đơn hủy sau giao có cước; cước hoàn HH86 trả hộ khách chịu.
insert into public.orders (id, customer_id, status, discount_total) values ('20000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-0000000000a1', 'draft', 100000);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000e3', 'T-CM-1', 5, 200000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000e3';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e3';
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  select '50000000-0000-0000-0000-0000000000e3', id, 'return', -1, 'Lý do giả', 'changed_mind', 'approved' from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000e3';
insert into public.return_shippings (order_id, adjustment_id, payer_case, amount, method)
  values ('20000000-0000-0000-0000-0000000000e3', '50000000-0000-0000-0000-0000000000e3', 'shop_billed', 20000, 'cash');
insert into public.orders (id, customer_id, status, shipping_payer, shipping_cost) values ('20000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-0000000000a1', 'draft', 'shop', 15000);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000e4', 'T-CM-1', 1, 120000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000e4';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e4';
insert into public.delivery_reversals (order_id, customer_id, kind, reason, cancel_kind, status)
  values ('20000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Khách không nhận (giả)', 'failed_delivery', 'approved');
-- Ca biên (14/12/2026): đơn chiết khấu 100% (2 kg × 200.000, chiết khấu 400.000), trả hết, hàng hỏng khách chịu, rồi hủy đơn.
-- Phần khách chịu = 0 nên không có khoản nợ riêng; giá vốn hàng hỏng 2 × 50.000 vẫn phải vào lãi tháng ở cả app và máy chủ.
insert into public.orders (id, customer_id, status, discount_total) values ('20000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-0000000000a1', 'draft', 0);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000e5', 'T-CM-1', 2, 200000, 'manual');
update public.orders set discount_total = 400000 where id = '20000000-0000-0000-0000-0000000000e5';
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000e5';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e5';
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  select '50000000-0000-0000-0000-0000000000e5', id, 'return', -2, 'Lý do giả', 'defective', 'approved' from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000e5';
insert into public.returned_goods (order_id, adjustment_id, qty, condition, payer, note)
  values ('20000000-0000-0000-0000-0000000000e5', '50000000-0000-0000-0000-0000000000e5', 2, 'discard', 'customer', 'Rã đông (giả)');
insert into public.delivery_reversals (order_id, customer_id, kind, reason, cancel_kind, status)
  values ('20000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Hủy (giả)', 'failed_delivery', 'approved');
reset role;
