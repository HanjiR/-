-- CHỈ chạy trên BẢN CHẠY THỬ (dữ liệu giả). Không chạy trên dự án chính thức. Chủ yêu cầu 06/12/2026.
-- Chép bù giá vốn cho các dòng đơn có từ trước khi có bảng giá vốn dòng đơn, để lãi hiện đúng.
--   - Giá vốn lấy theo giá vốn sản phẩm tại ngày đặt đơn (ngày áp dụng gần nhất không sau ngày đặt, rồi dòng ghi sau cùng).
--     Sản phẩm chưa có giá vốn tại ngày đó: không chép (app cảnh báo "chưa có giá vốn", không đoán).
--   - Chỉ thêm dòng, không sửa, không xóa gì. Chạy lại nhiều lần cũng không chép trùng.
--   - Duyệt lãi: đơn cũ ĐÃ GIAO coi như đã duyệt. Đơn cũ chưa giao để trong Chờ duyệt để chủ thử màn duyệt lãi.
insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, note)
select l.id, l.sku, pc.cost, 'product', 'initial', 'Chép bù: giá vốn sản phẩm tại ngày đặt đơn'
  from public.order_lines l
  join public.orders o on o.id = l.order_id
  cross join lateral (select p.cost from public.product_costs p
                       where p.sku = l.sku and p.effective_from <= o.ordered_on
                       order by p.effective_from desc, p.id desc limit 1) pc
 where not exists (select 1 from public.order_line_costs c where c.order_line_id = l.id);

update public.orders set profit_approved_at = now()
 where profit_approved_at is null and status = 'delivered';
