-- Dữ liệu giả có kho, nhà cung cấp, giao thẳng, đơn chiết khấu và giao nhầm (gộp nhánh kho, 24/12/2026). Nạp sau du_lieu.sql. Ghi hết qua máy chủ với vai chủ.
-- Mỗi câu lệnh là một giao dịch, nên mỗi lần Sửa ghi sai là một lần gửi; nhiều dòng trong một câu lệnh là cùng một lần gửi.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.products (sku, name, base_unit) values ('T-3', 'Chả cá giả', 'kg'), ('T-4', 'Ruốc giả', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-3', 61000, '2026-01-01'), ('T-4', 40009, '2026-01-01');
create function t.lo(p_op uuid) returns uuid language sql security definer as $$ select lot_id from public.stock_moves where op_id = p_op and qty > 0 order by id limit 1 $$;
create function t.ncc(p text) returns uuid language sql security definer as $$ select id from public.suppliers where name = p $$;
grant execute on all functions in schema t to authenticated;
set role authenticated;
select public.hh86_ncc_them(t.x(200), 'Xưởng giả Một', null, private.vn_today() - 30, 2500000, 'Giấy giả');
select public.hh86_ncc_them(t.x(201), 'Xưởng giả Hai', null, private.vn_today() - 30, 0, null);
select public.hh86_kho_bat(t.x(202), 'T-1', '[{"qty":20,"cost":48001},{"qty":7.5,"cost":52000}]');
select public.hh86_kho_bat(t.x(203), 'T-2', '[{"qty":12,"cost":69000}]');
select public.hh86_kho_bat(t.x(204), 'T-3', '[]');
select public.hh86_kho_nhap_lo(t.x(205), 'T-1', 10, 47000, null, null, null, t.ncc('Xưởng giả Một'));
select public.hh86_kho_nhap_lo(t.x(206), 'T-3', 9.333, 60007, null, null, null, t.ncc('Xưởng giả Hai'));
select public.hh86_kho_vay(t.x(207), 'T-2', 3, 'Quán giả');
select public.hh86_kho_chuyen_mua(t.x(208), t.lo(t.x(207)), t.ncc('Xưởng giả Một'), 68000, thu.con(t.lo(t.x(207))));
-- Trả hàng cho xưởng, trả tiền NCC, sửa giá lô, xuất khác, chuyển loại.
select public.hh86_kho_tra_xuong(t.x(209), t.lo(t.x(205)), 2.5, 'Hàng lỗi (giả)');
select public.hh86_ncc_ghi(t.x(210), t.ncc('Xưởng giả Một'), 'payment', 900000, private.vn_today(), 'cash', 'Giả', false, (select con_no from public.hh86_ncc_xem() where name = 'Xưởng giả Một'));
select public.hh86_kho_sua_gia_lo(t.x(211), t.lo(t.x(206)), 61003, 'Giả');
select public.hh86_kho_xuat_khac(t.x(212), 'spoiled', 'T-2', 0.5, 'Giả');
select public.hh86_kho_chuyen_loai(t.x(213), 'T-3', 'T-1', 1);
-- Đơn 30: lấy kho, có chiết khấu và thu thêm. Giao nhầm sang sản phẩm khác, sửa ghi sai lên rồi về, thêm lại, bớt tiếp, khách trả, hàng về kho.
insert into public.orders (id, customer_id, discount_total, surcharge_bp, delivery_on) values (t.o(30), t.k(1), 77777, 450, private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(30), t.o(30), 'T-1', 6.667, 120001, 'manual'), (t.l(31), t.o(30), 'T-3', 3, 150003, 'manual');
update public.orders set status = 'delivered' where id = t.o(30);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(30), 'wrong_item', null, null, -1.275, 'Giao nhầm (giả)', 'approved'), (t.l(30), 'wrong_item', 'T-2', 110001, 1.275, 'Giao nhầm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(30), 'entry_fix', 'T-1', 120001, 2.111, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(30), 'entry_fix', 'T-1', 120001, -2.111, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(30), 'entry_fix', 'T-1', 120001, 0.4, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(30), 'entry_fix', 'T-2', 110001, 0.333, 'Giả', 'approved');
select public.hh86_ghi_tra_hang(t.x(230), t.l(31), 0.777, 'Lý do giả', 'other', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(231), t.o(30), t.l(31), t.x(230), 0.5, 'resell');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, goods_change, reason, status) values (t.l(31), 'price_change', 'T-3', 150003, -15001, 'Đổi giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(31), 'entry_fix', 'T-3', 150003, 0.6, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(31), 'entry_fix', 'T-3', 150003, -1.1, 'Giả', 'approved');
-- Đơn 31: giao thẳng từ hai xưởng, chuyển kg giữa hai dòng cùng giá (một lần gửi), chuyển thêm rồi trả hết, sang sản phẩm chưa theo dõi kho.
insert into public.orders (id, customer_id, discount_total, delivery_on) values (t.o(31), t.k(2), 100003, private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(32), t.o(31), 'T-1', 5, 99999, 'manual'), (t.l(33), t.o(31), 'T-1', 3, 99999, 'manual');
select public.hh86_kho_giao_thang(t.x(232), t.o(31), jsonb_build_array(jsonb_build_object('line_id', t.l(32), 'cost', 47007, 'supplier_id', t.ncc('Xưởng giả Một')), jsonb_build_object('line_id', t.l(33), 'cost', 46001, 'supplier_id', t.ncc('Xưởng giả Hai'))), thu.thay(t.o(31)), 'Giả');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (t.l(32), 'entry_fix', 'T-1', 99999, -1.337, 'Giả', 'approved', 'xuong'), (t.l(33), 'entry_fix', 'T-1', 99999, 1.337, 'Giả', 'approved', 'xuong');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (t.l(33), 'entry_fix', 'T-1', 99999, -4.337, 'Giả', 'approved', 'xuong'), (t.l(32), 'entry_fix', 'T-1', 99999, 5, 'Giả', 'approved', 'xuong');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (t.l(33), 'entry_fix', 'T-1', 99999, 2, 'Giả', 'approved', 'xuong');
-- Thêm sản phẩm quên ghi trên đơn giao thẳng, lấy từ kho (25/12/2026): để sao lưu, tự kiểm có cả cột nguồn.
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (t.l(33), 'entry_fix', 'T-2', 140001, 1.25, 'Giả', 'approved', 'kho');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(32), 'wrong_item', null, null, -1, 'Giao nhầm (giả)', 'approved'), (t.l(32), 'wrong_item', 'T-4', 80001, 1, 'Giao nhầm (giả)', 'approved');
select public.hh86_ncc_gia(t.x(233), (select max(i.id) from public.supplier_items i), 39001, 'Giả');
-- Đơn 32: ba dòng, lần gửi chờ duyệt rồi mới duyệt cả lần; hủy giao, đưa về, trả lời "hàng có về kho không", giao lại.
insert into public.orders (id, customer_id, discount_total, delivery_on) values (t.o(32), t.k(2), 60011, private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(34), t.o(32), 'T-3', 2, 130001, 'manual'), (t.l(35), t.o(32), 'T-3', 1, 130001, 'manual'), (t.l(36), t.o(32), 'T-3', 1.5, 130001, 'manual');
update public.orders set status = 'delivered' where id = t.o(32);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(34), 'entry_fix', 'T-3', 130001, -1.111, 'Giả', 'pending'), (t.l(35), 'entry_fix', 'T-3', 130001, 0.5, 'Giả', 'pending'), (t.l(36), 'entry_fix', 'T-3', 130001, 0.9, 'Giả', 'pending');
update public.order_adjustments set status = 'approved' where order_line_id in (t.l(34), t.l(35), t.l(36)) and status = 'pending';
insert into public.orders (id, customer_id, delivery_on) values (t.o(33), t.k(2), private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(37), t.o(33), 'T-2', 2, 140001, 'manual');
update public.orders set status = 'delivered' where id = t.o(33);
select public.hh86_kho_kiem_dem(t.x(234), (select jsonb_agg(jsonb_build_object('sku', sku, 'counted', greatest(ton, 0) + 0.25, 'seen', ton)) from public.hh86_kho_ton()));
select public.hh86_ghi_huy_giao(t.x(235), t.o(33), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
select public.hh86_kho_tra_loi(t.x(236), t.o(33), (select jsonb_agg(jsonb_build_object('key', key, 'answer', 'yes', 'seen', count_id)) from public.hh86_kho_can_xem() where order_id = t.o(33)));
update public.orders set status = 'delivered' where id = t.o(33);
reset role;
select set_config('request.jwt.claim.sub', '', false);
