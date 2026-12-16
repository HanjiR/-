-- Kịch bản dữ liệu giả cho bản ghi trùng giờ. Chạy sau du_lieu_gia.sql của bộ thử đồng thời (chủ, khách A1, sản phẩm T-CM-1).
-- Mỗi ví dụ ghi các điều chỉnh trong MỘT giao dịch (begin … commit), nên mọi bản ghi có cùng now().
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
\echo @@VD1
-- VD1 (Codex b9c7341 mục 1): 2 kg × 100.000; trả 1 kg, đổi giá −20.000, trả 0,5 kg. Lần trả sau phải giảm đúng nửa phần còn lại (40.000).
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-0000000000f1', '20000000-0000-0000-0000-0000000000f1', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f1';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000f1';
begin;
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000f1', '30000000-0000-0000-0000-0000000000f1', 'return', -1, 'Lý do giả', 'changed_mind', 'approved');
insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status)
  values ('50000000-0000-0000-0000-0000000000f2', '30000000-0000-0000-0000-0000000000f1', 'price_change', -20000, 'Đổi giá (giả)', 'approved');
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000f3', '30000000-0000-0000-0000-0000000000f1', 'return', -0.5, 'Lý do giả', 'changed_mind', 'approved');
commit;
\echo @@VD2
-- VD2 (Codex b9c7341 mục 1): 1 kg × 99.999, trả 1 kg; hai dòng hàng hỏng khách chịu 0,5 kg; bỏ dòng đầu. Phiếu phải còn 0,5 kg × 50.000,
-- không có chiết khấu.
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-0000000000f2', '20000000-0000-0000-0000-0000000000f2', 'T-CM-1', 1, 99999, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f2';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000f2';
begin;
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000f4', '30000000-0000-0000-0000-0000000000f2', 'return', -1, 'Lý do giả', 'defective', 'approved');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer)
  values ('60000000-0000-0000-0000-0000000000f1', '20000000-0000-0000-0000-0000000000f2', '30000000-0000-0000-0000-0000000000f2', '50000000-0000-0000-0000-0000000000f4', 0.5, 'discard', 'customer');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer)
  values ('60000000-0000-0000-0000-0000000000f2', '20000000-0000-0000-0000-0000000000f2', '30000000-0000-0000-0000-0000000000f2', '50000000-0000-0000-0000-0000000000f4', 0.5, 'discard', 'customer');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '60000000-0000-0000-0000-0000000000f1';
commit;
\echo @@VD3
-- VD3 (mục 1, Sửa ghi sai một lần gọi): 2 kg × 280.000; thêm 1 kg cùng giá; rồi MỘT lệnh: bớt 3 kg 280.000 và thêm 3 kg 250.000.
-- Phải chạy được và còn đúng một mức 3 kg × 250.000 (750.000).
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000f3', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-0000000000f3', '20000000-0000-0000-0000-0000000000f3', 'T-CM-1', 2, 280000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f3';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000f3';
begin;
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status)
  values ('50000000-0000-0000-0000-0000000000f5', '30000000-0000-0000-0000-0000000000f3', 'entry_fix', 'T-CM-1', 280000, 1, 'Ghi thêm (giả)', 'approved');
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000000f7', '30000000-0000-0000-0000-0000000000f3', 'entry_fix', 'T-CM-1', 280000, -3, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000000f6', '30000000-0000-0000-0000-0000000000f3', 'entry_fix', 'T-CM-1', 250000, 3, 'Sửa giá (giả)', 'approved');
commit;
\echo @@VD4
-- VD4 (mục 1, duyệt như app): bán hàng ghi hai yêu cầu chờ (trả 1 kg, đổi giá −10.000) trên đơn 2 kg × 100.000. App duyệt từng nhóm
-- (một lần gửi) bằng một lệnh riêng: duyệt trả hàng trước, đổi giá sau: nợ 90.000.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000f4', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-0000000000f4', '20000000-0000-0000-0000-0000000000f4', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f4';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000f4';
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000f8', '30000000-0000-0000-0000-0000000000f4', 'return', -1, 'Lý do giả', 'changed_mind', 'pending');
insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status)
  values ('50000000-0000-0000-0000-0000000000f9', '30000000-0000-0000-0000-0000000000f4', 'price_change', -10000, 'Đổi giá (giả)', 'pending');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
begin;
update public.order_adjustments set status = 'approved' where id = '50000000-0000-0000-0000-0000000000f8';
update public.order_adjustments set status = 'approved' where id = '50000000-0000-0000-0000-0000000000f9';
commit;
\echo @@VD4b
-- VD4b (Codex 19f9b16 mục 5): như VD4 nhưng duyệt đổi giá trước, trả hàng sau (đảo thứ tự): kết quả xác định, app = máy chủ (nợ 95.000).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000f6', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-0000000000f6', '20000000-0000-0000-0000-0000000000f6', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f6';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000f6';
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000c1', '30000000-0000-0000-0000-0000000000f6', 'return', -1, 'Lý do giả', 'changed_mind', 'pending');
insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status)
  values ('50000000-0000-0000-0000-0000000000c2', '30000000-0000-0000-0000-0000000000f6', 'price_change', -10000, 'Đổi giá (giả)', 'pending');
-- Hai lần gửi khác loại: duyệt cả hai trong MỘT lệnh phải bị từ chối, liệt kê theo thứ tự nào cũng vậy.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
\echo @@VD4c
update public.order_adjustments set status = 'approved' where id in ('50000000-0000-0000-0000-0000000000c1', '50000000-0000-0000-0000-0000000000c2');
\echo @@VD4d
update public.order_adjustments set status = 'approved' where id in ('50000000-0000-0000-0000-0000000000c2', '50000000-0000-0000-0000-0000000000c1');
\echo @@VD4e
begin;
update public.order_adjustments set status = 'approved' where id = '50000000-0000-0000-0000-0000000000c2';
update public.order_adjustments set status = 'approved' where id = '50000000-0000-0000-0000-0000000000c1';
commit;
\echo @@VD5
-- VD5 (mục 1, lưới an toàn): dữ liệu có hai bản ghi CÙNG giờ (giả lập: tắt quy tắc đóng dấu giờ riêng) mà thứ tự trả/đổi giá làm đổi
-- số tiền: máy chủ phải từ chối rõ (HH86_SAME_TIME_ORDER), không đoán thứ tự.
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000f5', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-0000000000f5', '20000000-0000-0000-0000-0000000000f5', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f5';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000f5';
reset role;
begin;
alter table public.order_adjustments disable trigger zz_gio_rieng;
set local role authenticated;
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000fa', '30000000-0000-0000-0000-0000000000f5', 'return', -1, 'Lý do giả', 'changed_mind', 'approved');
insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status)
  values ('50000000-0000-0000-0000-0000000000fb', '30000000-0000-0000-0000-0000000000f5', 'price_change', -20000, 'Đổi giá (giả)', 'approved');
commit;
\echo @@VD6
-- VD6 (Codex 19f9b16 mục 4): đồng hồ máy chủ chỉnh lùi. Lần trả 1 kg được duyệt lúc đồng hồ còn chạy nhanh 1 giờ (giả lập: lùi đồng hồ
-- bằng cách đẩy giờ duyệt đã lưu lên 1 giờ); sau đó (giao dịch khác) đổi giá −20.000, rồi trả 0,5 kg: phải giảm 40.000, giờ duyệt tăng dần.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-0000000000f7', '10000000-0000-0000-0000-0000000000a1', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-0000000000f7', '20000000-0000-0000-0000-0000000000f7', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f7';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000f7';
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-0000000000f7', 'return', -1, 'Lý do giả', 'changed_mind', 'approved');
reset role;
begin;
set local session_replication_role = replica;
update public.order_adjustments set approved_at = approved_at + interval '1 hour' where id = '50000000-0000-0000-0000-0000000000d1';
commit;
set role authenticated;
insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status)
  values ('50000000-0000-0000-0000-0000000000d2', '30000000-0000-0000-0000-0000000000f7', 'price_change', -20000, 'Đổi giá (giả)', 'approved');
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-0000000000d3', '30000000-0000-0000-0000-0000000000f7', 'return', -0.5, 'Lý do giả', 'changed_mind', 'approved');
reset role;
\echo @@HET
