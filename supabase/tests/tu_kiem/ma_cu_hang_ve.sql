-- CHỈ để thử tự kiểm: cách tính kho cho hàng hoàn về của mã 14db74e, TRƯỚC khi sửa lỗi 3 Codex nêu (27/12/2026): kho chạy theo từng dòng, dòng đầu đã thấy cả các dòng sau.
-- Chạy trong một giao dịch bỏ đi, trên cơ sở dữ liệu TẠM. Không phải migration.
drop trigger zz_stock_ins on public.returned_goods;
create trigger zz_stock_ins after insert on public.returned_goods for each row execute function private.stock_on_returned();
