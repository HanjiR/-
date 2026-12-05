-- HH86 Food — Gán vai trò cho 2 TÀI KHOẢN THỬ trên BẢN CHẠY THỬ (dữ liệu giả). KHÔNG chạy trên project chính thức.
-- Chủ tự tạo 2 tài khoản trong bảng điều khiển Supabase (tự đặt mật khẩu), rồi mới chạy file này.
-- Email kế toán thử là địa chỉ thật do chủ chọn: KHÔNG ghi vào repo. Thay EMAIL_KE_TOAN_THU bằng email đó lúc chạy.
-- Tài khoản thử phải TẮT sau khi dùng xong (phần cuối file). Không xóa: hồ sơ và nhật ký thay đổi còn trỏ tới tài khoản.
-- Chủ duyệt tạo ngày 05/12/2026.

do $$
declare
  sales_id uuid := (select id from auth.users where lower(email) = 'banhangthu@hh86.test');
  acc_id   uuid := (select id from auth.users where lower(email) = 'EMAIL_KE_TOAN_THU');
begin
  if sales_id is null or acc_id is null then
    raise exception 'Chưa thấy đủ 2 tài khoản thử. Hãy tạo trong bảng điều khiển Supabase trước.';
  end if;
  insert into public.profiles (id, full_name, role) values
    (sales_id, 'Bán hàng thử', 'sales'),
    (acc_id, 'Kế toán thử', 'accountant')
  on conflict (id) do nothing;
  -- Bán hàng thử phụ trách 4 khách giả: có nợ, có đơn chờ giao, có cả hai, và một khách tiềm năng.
  update public.customers set owner_id = sales_id where code in ('KH-M01', 'KH-M02', 'KH-M10', 'KH-M15');
end $$;

-- Sau khi dùng xong: TẮT 2 tài khoản thử và trả khách về cho chủ (bỏ dấu -- ở các dòng dưới rồi chạy).
-- update public.customers set owner_id = (select id from public.profiles where role = 'owner' and is_active order by created_at limit 1)
--  where owner_id = (select id from auth.users where lower(email) = 'banhangthu@hh86.test');
-- update public.profiles set is_active = false
--  where id in (select id from auth.users where lower(email) in ('banhangthu@hh86.test', 'EMAIL_KE_TOAN_THU'));
