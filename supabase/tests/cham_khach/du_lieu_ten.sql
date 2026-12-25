-- Khách GIẢ để thử bộ lọc lời khách. Mọi tên, số, địa chỉ đều bịa.
insert into public.customer_groups (code, name, default_pay_days) values ('quan_an', 'Quán ăn', 7) on conflict do nothing;
insert into public.customers (code, name, group_code, phone, other_contact, area, delivery_place, invoice_name) values
  ('KH-0001', 'Chị Lan bún bò', 'quan_an', '0900000001', null, null, null, null),
  ('KH-0002', 'Nguyễn Thị Hương', 'quan_an', '0900000002', null, null, null, null),
  ('KH-0003', 'Nhà hàng Biển Xanh', 'quan_an', '0900000003', null, 'Bờ Hồ Giả', '12 ngõ Hoa Giấy, Phường Giả', 'Công ty TNHH Sao Mai Vàng'),
  ('KH-0004', 'Quán Gió Đồng Nội', 'quan_an', null, null, null, null, null),
  ('KH-0005', 'Anh Bảy Tèo', 'quan_an', null, null, null, null, null),
  ('KH-0006', 'Quán cô Út Hiền', 'quan_an', null, null, null, null, null),
  ('KH-0007', 'Trần Văn Đức', 'quan_an', null, 'fb: Bếp Nhà Trúc Xinh', null, null, null);
-- Tên dễ nhầm với chữ thường: "ba ký", "mai giao", "thích bò".
insert into public.customers (code, name, group_code) values ('KH-0008', 'Cô Ba', 'quan_an'), ('KH-0009', 'Chị Mai', 'quan_an'), ('KH-0010', 'Quán Bò', 'quan_an');
-- Tên dài chứa tên ngắn của khách khác.
insert into public.customers (code, name, group_code) values ('KH-0011', 'Quán Lan Rừng Thông', 'quan_an');
