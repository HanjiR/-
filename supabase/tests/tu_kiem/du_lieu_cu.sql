-- Sửa ghi sai ở đơn có chiết khấu, ghi TRƯỚC khi có quy tắc giá thực (20261224200000): máy chủ giữ nguyên số đã ghi, nên tự kiểm không được báo nhầm.
-- Nạp sau du_lieu.sql, trên máy chủ mới có tới 20261224100000. Đơn 20: thêm, bớt lại, bớt tiếp. Đơn 21: chuyển kg giữa hai dòng cùng lần gửi.
-- Đơn 22: đổi giá rồi ghi thêm, rồi chuyển kg: cách cũ quên phần đổi giá nên số khác hẳn công thức mới.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.orders (id, customer_id, discount_total, delivery_on) values (t.o(20), t.k(1), 33337, private.vn_today()), (t.o(21), t.k(2), 50001, private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(20), t.o(20), 'T-1', 3.333, 100003, 'manual'), (t.l(21), t.o(21), 'T-1', 5, 90007, 'manual'), (t.l(22), t.o(21), 'T-1', 3, 90007, 'manual');
update public.orders set status = 'delivered' where id in (t.o(20), t.o(21));
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(20), 'entry_fix', 'T-1', 100003, 1.777, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(20), 'entry_fix', 'T-1', 100003, -1.777, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(20), 'entry_fix', 'T-1', 100003, -0.9, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(21), 'entry_fix', 'T-1', 90007, -1.337, 'Giả', 'approved'), (t.l(22), 'entry_fix', 'T-1', 90007, 1.337, 'Giả', 'approved');
insert into public.orders (id, customer_id, discount_total, delivery_on) values (t.o(22), t.k(2), 20003, private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(23), t.o(22), 'T-1', 4, 95001, 'manual'), (t.l(24), t.o(22), 'T-1', 2, 95001, 'manual');
update public.orders set status = 'delivered' where id = t.o(22);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, goods_change, reason, status) values (t.l(23), 'price_change', 'T-1', 95001, -40001, 'Đổi giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(23), 'entry_fix', 'T-1', 95001, 0.6, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(23), 'entry_fix', 'T-1', 95001, -1.1, 'Giả', 'approved'), (t.l(24), 'entry_fix', 'T-1', 95001, 1.1, 'Giả', 'approved');
reset role;
select set_config('request.jwt.claim.sub', '', false);
