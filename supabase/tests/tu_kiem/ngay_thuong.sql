-- Các việc kho, NCC ngày thường (25/12/2026), dữ liệu giả, chạy trên bản "ngay" (chép từ bản kho). Mỗi câu lệnh là một giao dịch, đúng như app gửi.
-- kiem.mjs gọi hàm tự kiểm sau TỪNG câu: phải luôn đạt. Dòng "--#" là tên việc.
--# sản phẩm mới chưa bật kho, một đơn giao trước ngày bật kho
insert into public.products (sku, name, base_unit) values ('T-5', 'Giò giả', 'kg'), ('T-6', 'Nem giả', 'piece');
insert into public.orders (id, customer_id, delivery_on) values (t.o(50), t.k(1), private.vn_today() - 1);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(50), t.o(50), 'T-5', 4, 100000, 'manual'), (t.l(51), t.o(50), 'T-6', 3, 20000, 'manual');
update public.orders set status = 'delivered' where id = t.o(50);
--# bật kho hai sản phẩm, một có tồn đầu, một để trống
select public.hh86_kho_bat(t.x(400), 'T-5', '[{"qty":10,"cost":50001}]');
select public.hh86_kho_bat(t.x(401), 'T-6', '[]');
--# đơn trước ngày bật kho: khách trả hàng, bán lại được và hỏng; bỏ một dòng
select public.hh86_ghi_tra_hang(t.x(402), t.l(50), 2, 'Giả', 'other', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(403), t.o(50), t.l(50), t.x(402), 1, 'resell');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(404), t.o(50), t.l(50), t.x(402), 1, 'discard', 'shop');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(403);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(405), t.o(50), t.l(50), t.x(402), 0.5, 'resell');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(50), 'entry_fix', 'T-5', 100000, -0.5, 'Giả', 'approved');
--# giao đơn lấy kho, thiếu hàng (tồn âm), rồi nhập thêm
insert into public.orders (id, customer_id, delivery_on) values (t.o(51), t.k(2), private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(52), t.o(51), 'T-5', 14, 100000, 'manual'), (t.l(53), t.o(51), 'T-6', 5, 20000, 'manual');
update public.orders set status = 'delivered' where id = t.o(51);
select public.hh86_kho_nhap_lo(t.x(410), 'T-5', 8.5, 51000, null, null, null, t.ncc('Xưởng giả Một'));
select public.hh86_kho_nhap_lo(t.x(411), 'T-6', 20, 9001, null, private.vn_today() + 30, null, t.ncc('Xưởng giả Hai'));
--# gửi lại đúng lần nhập vừa rồi (mạng chập chờn)
select public.hh86_kho_nhap_lo(t.x(411), 'T-6', 20, 9001, null, private.vn_today() + 30, null, t.ncc('Xưởng giả Hai'));
--# khách trả hàng, hàng về kho; bỏ dòng; ghi lại là hỏng
select public.hh86_ghi_tra_hang(t.x(412), t.l(52), 3, 'Giả', 'other', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(413), t.o(51), t.l(52), t.x(412), 3, 'resell');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(413);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(414), t.o(51), t.l(52), t.x(412), 1, 'discard', 'shop');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(415), t.o(51), t.l(52), t.x(412), 2, 'resell');
--# giao thiếu, giao nhầm sang sản phẩm có kho
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(53), 'short', 'T-6', 20000, -1, 'Giao thiếu (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(52), 'wrong_item', null, null, -1, 'Giao nhầm (giả)', 'approved'), (t.l(52), 'wrong_item', 'T-1', 90000, 1, 'Giao nhầm (giả)', 'approved');
--# trả xưởng, bỏ lần trả, trả lại
select public.hh86_kho_tra_xuong(t.x(420), t.lo(t.x(411)), 4, 'Hàng lỗi (giả)');
select public.hh86_kho_bo(t.x(421), t.x(420), 'Ghi nhầm (giả)');
select public.hh86_kho_tra_xuong(t.x(422), t.lo(t.x(411)), 2, 'Hàng lỗi (giả)');
--# trả xưởng một lô tồn đầu, chọn xưởng
select public.hh86_kho_tra_xuong(t.x(423), t.lo(t.x(400)), 1, 'Hàng lỗi (giả)', t.ncc('Xưởng giả Hai'));
--# vay hàng, trả một phần, phần còn lại thành mua, bỏ rồi mua lại
select public.hh86_kho_vay(t.x(430), 'T-6', 10, 'Quán giả');
select public.hh86_kho_tra_vay(t.x(431), t.lo(t.x(430)), 4);
select public.hh86_kho_chuyen_mua(t.x(432), t.lo(t.x(430)), t.ncc('Xưởng giả Hai'), 9500, thu.con(t.lo(t.x(430))));
select public.hh86_kho_bo(t.x(433), t.x(432), 'Ghi nhầm (giả)');
select public.hh86_kho_chuyen_mua(t.x(434), t.lo(t.x(430)), t.ncc('Xưởng giả Một'), 9400, thu.con(t.lo(t.x(430))));
--# vay rồi bỏ lần vay; nhập rồi bỏ lần nhập
select public.hh86_kho_vay(t.x(435), 'T-6', 2, 'Quán giả');
select public.hh86_kho_bo(t.x(436), t.x(435), 'Ghi nhầm (giả)');
select public.hh86_kho_nhap_lo(t.x(437), 'T-5', 3, 52000, null, null, null, t.ncc('Xưởng giả Hai'));
select public.hh86_kho_sua_gia_lo(t.x(438), t.lo(t.x(437)), 52500, 'Sai giá (giả)');
select public.hh86_kho_bo(t.x(439), t.x(437), 'Ghi nhầm (giả)');
--# chuyển loại, bỏ chuyển loại; hỏng, biếu, mẫu
select public.hh86_kho_chuyen_loai(t.x(440), 'T-5', 'T-1', 0.5);
select public.hh86_kho_bo(t.x(441), t.x(440), 'Ghi nhầm (giả)');
select public.hh86_kho_xuat_khac(t.x(442), 'gift', 'T-6', 1, 'Giả');
select public.hh86_kho_xuat_khac(t.x(443), 'sample', 'T-5', 0.25, 'Giả');
--# giao thẳng: đơn có dòng giao thẳng, dòng cùng sản phẩm lấy kho
insert into public.orders (id, customer_id, delivery_on) values (t.o(52), t.k(1), private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(54), t.o(52), 'T-6', 6, 20000, 'manual'), (t.l(55), t.o(52), 'T-6', 2, 20000, 'manual');
select public.hh86_kho_giao_thang(t.x(450), t.o(52), jsonb_build_array(jsonb_build_object('line_id', t.l(54), 'cost', 9100, 'supplier_id', t.ncc('Xưởng giả Hai'))), thu.thay(t.o(52)), null);
--# giao thẳng: thiếu, giao nhầm sang sản phẩm có kho (chờ giá), sang sản phẩm chưa theo dõi (chờ giá)
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(54), 'short', 'T-6', 20000, -1, 'Giao thiếu (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(54), 'wrong_item', null, null, -2, 'Giao nhầm (giả)', 'approved'), (t.l(54), 'wrong_item', 'T-5', 90000, 2, 'Giao nhầm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(54), 'wrong_item', null, null, -1, 'Giao nhầm (giả)', 'approved'), (t.l(54), 'wrong_item', 'T-4', 80000, 1, 'Giao nhầm (giả)', 'approved');
--# chủ điền giá hai phần chờ giá
select public.hh86_kho_sua_gia_lo(t.x(451), (select id from public.stock_lots where order_line_id = t.l(54) and sku = 'T-5'), 49000, null);
select public.hh86_ncc_gia(t.x(452), (select max(id) from public.supplier_items where order_line_id = t.l(54) and root_id is null), 41000);
--# khách trả hàng của đơn giao thẳng, hàng về kho rồi trả tiếp cho xưởng
select public.hh86_ghi_tra_hang(t.x(453), t.l(54), 1, 'Giả', 'other', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(454), t.o(52), t.l(54), t.x(453), 1, 'resell');
select public.hh86_kho_tra_xuong(t.x(455), t.lo(t.x(450)), 1, 'Hàng lỗi (giả)');
--# giao thẳng rồi đưa về chưa giao, hàng nằm lại kho, giao lại từ kho
insert into public.orders (id, customer_id, delivery_on) values (t.o(53), t.k(2), private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(56), t.o(53), 'T-5', 3, 100000, 'manual');
select public.hh86_kho_giao_thang(t.x(460), t.o(53), jsonb_build_array(jsonb_build_object('line_id', t.l(56), 'cost', 50500, 'supplier_id', t.ncc('Xưởng giả Một'))), thu.thay(t.o(53)), null);
select public.hh86_ghi_huy_giao(t.x(461), t.o(53), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
update public.orders set status = 'delivered' where id = t.o(53);
--# giao thẳng rồi đưa về, bỏ luôn phần nhập của xưởng
insert into public.orders (id, customer_id, delivery_on) values (t.o(54), t.k(2), private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(57), t.o(54), 'T-5', 2, 100000, 'manual');
select public.hh86_kho_giao_thang(t.x(462), t.o(54), jsonb_build_array(jsonb_build_object('line_id', t.l(57), 'cost', 50600, 'supplier_id', t.ncc('Xưởng giả Hai'))), thu.thay(t.o(54)), null);
select public.hh86_ghi_huy_giao(t.x(463), t.o(54), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
select public.hh86_kho_bo(t.x(464), t.x(462), 'Xưởng chưa giao (giả)');
--# giao từ kho, đưa về chưa giao, một phần hàng về bị hỏng; bỏ dòng đó rồi ghi lại
insert into public.orders (id, customer_id, delivery_on) values (t.o(55), t.k(1), private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(58), t.o(55), 'T-6', 4, 20000, 'manual');
update public.orders set status = 'delivered' where id = t.o(55);
select public.hh86_ghi_huy_giao(t.x(465), t.o(55), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, reversal_id, qty, condition, payer) values (t.x(466), t.o(55), t.l(58), t.x(465), 2, 'discard', 'shop');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(466);
insert into public.returned_goods (id, order_id, order_line_id, reversal_id, qty, condition, payer) values (t.x(467), t.o(55), t.l(58), t.x(465), 1, 'discard', 'shop');
update public.orders set status = 'delivered' where id = t.o(55);
--# đếm kho: thiếu, dư, khớp trong một lần; đếm lại lần nữa
select public.hh86_kho_kiem_dem(t.x(470), (select jsonb_agg(jsonb_build_object('sku', sku, 'counted', greatest(ton, 0) + case sku when 'T-6' then -1 when 'T-5' then 0.5 else 0 end, 'seen', ton)) from public.hh86_kho_ton()));
select public.hh86_kho_kiem_dem(t.x(471), (select jsonb_agg(jsonb_build_object('sku', sku, 'counted', greatest(ton, 0), 'seen', ton)) from public.hh86_kho_ton()));
--# sửa đơn sau khi đếm: thiếu, ghi thêm, giao nhầm
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(53), 'short', 'T-6', 20000, -1, 'Giao thiếu (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(53), 'entry_fix', 'T-6', 20000, 2, 'Giả', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(52), 'wrong_item', null, null, -0.5, 'Giao nhầm (giả)', 'approved'), (t.l(52), 'wrong_item', 'T-2', 90000, 0.5, 'Giao nhầm (giả)', 'approved');
--# sau khi đếm: đưa đơn về chưa giao, trả lời Không, rồi đổi sang Có; giao lại
select public.hh86_ghi_huy_giao(t.x(472), t.o(53), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
select public.hh86_kho_tra_loi(t.x(473), t.o(53), (select jsonb_agg(jsonb_build_object('key', key, 'answer', 'no', 'seen', count_id)) from public.hh86_kho_can_xem() where order_id = t.o(53)));
select public.hh86_kho_tra_loi(t.x(474), t.o(53), (select jsonb_agg(jsonb_build_object('key', key, 'answer', 'yes', 'seen', count_id)) from public.hh86_kho_can_xem(true) where order_id = t.o(53)));
update public.orders set status = 'delivered' where id = t.o(53);
--# hủy cả đơn vì hàng chưa đi; hủy đơn vì giao không thành, hàng về kho
select public.hh86_ghi_huy_giao(t.x(475), t.o(53), 'cancel_order', 'Giả', 'other', 'before_delivery', 'approved', null);
select public.hh86_ghi_huy_giao(t.x(476), t.o(52), 'cancel_order', 'Giả', 'other', 'failed_delivery', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, reversal_id, qty, condition) values (t.x(477), t.o(52), t.l(55), t.x(476), 2, 'resell');
--# trả lời hàng giao nhầm của đơn hủy có về kho
select public.hh86_kho_tra_loi(t.x(478), t.o(52), (select jsonb_agg(jsonb_build_object('key', key, 'answer', 'yes', 'seen', count_id)) from public.hh86_kho_can_xem() where order_id = t.o(52)));
--# sổ NCC: hàng ngoài kho, trả tiền dư, xưởng hoàn tiền, điều chỉnh, bỏ dòng, ghi lại nợ đầu kỳ, đổi tên và ẩn
select public.hh86_ncc_ghi(t.x(480), t.ncc('Xưởng giả Hai'), 'goods', 300000, private.vn_today() - 2, null, 'Túi giả');
select public.hh86_ncc_ghi(t.x(481), t.ncc('Xưởng giả Hai'), 'payment', 5000000, null, 'transfer', null, false, (select con_no from public.hh86_ncc_xem() where name = 'Xưởng giả Hai'));
select public.hh86_ncc_ghi(t.x(482), t.ncc('Xưởng giả Hai'), 'refund', 100000, null, 'cash', null);
select public.hh86_ncc_ghi(t.x(483), t.ncc('Xưởng giả Hai'), 'adjust', -1234, null, null, 'Xưởng bớt (giả)');
select public.hh86_ncc_bo(t.x(484), (select id from public.supplier_moves where op_id = t.x(483)), 'Ghi nhầm (giả)');
select public.hh86_ncc_bo(t.x(485), (select id from public.supplier_moves where kind = 'opening' and supplier_id = t.ncc('Xưởng giả Một')), 'Ghi nhầm (giả)');
select public.hh86_ncc_dau_ky(t.x(486), t.ncc('Xưởng giả Một'), -700000, 'Giấy giả');
select public.hh86_ncc_sua(t.ncc('Xưởng giả Hai'), 'Xưởng giả Hai mới', '0900000000', false);
