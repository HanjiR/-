-- CHỈ chạy trên bản chạy thử (dữ liệu giả). Chủ duyệt 06/12/2026, việc (c):
-- điền sẵn "Tên in trên phiếu" = "Chả mực" cho các loại chả mực để thử phiếu gửi khách sỉ.
-- Không đổi tên đầy đủ, không đổi đơn cũ. Nhật ký thay đổi tự ghi lại.
update public.products set slip_name = 'Chả mực' where sku in ('CM-1', 'CM-2', 'CM-3', 'CM-4', 'CM-5', 'CM-CHO');
select json_agg(json_build_object('sku', sku, 'name', name, 'slip', slip_name) order by sku) from public.products where slip_name is not null;
