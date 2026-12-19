-- Soát chéo đợt Codex, mục 1 và 10 (chủ duyệt 14/12/2026). Chỉ sửa hàm, không đổi bảng, không đổi quyền bảng.

-- ===== Mục 1: chỉ coi là "hệ thống" khi KHÔNG có ai đăng nhập =====
-- Trước: trong hàm quyền cao, ai không có hồ sơ đang hoạt động (bị khóa, chưa có hồ sơ) đều bị coi là "hệ thống",
-- ví dụ chủ bị khóa vẫn đọc được lãi tối thiểu qua hh86_cai_dat_rieng.
-- Nay: có người đăng nhập (có mã người dùng) thì vai trò là vai trò trong hồ sơ đang hoạt động; không có thì là 'none'
-- (không khớp vai trò nào, mọi kiểm tra đều chặn). Người dùng ẩn danh cũng là 'none'. Chỉ việc chạy không có người đăng nhập
-- (lịch tự động, chuyển dữ liệu, máy chủ tự làm) mới là 'system'.
create or replace function private.effective_role() returns text
language sql stable set search_path = '' as $$
  select case
    when current_user in ('anon', 'authenticated') or auth.uid() is not null then coalesce(private.my_role(), 'none')
    else 'system'
  end
$$;

-- ===== Mục 10: ngưỡng hoàn tiền chỉ chủ, kế toán, hệ thống đọc thẳng =====
-- Như bốn hàm tiền ở mục 14: gọi thẳng thì kiểm vai trò; chạy trong quy tắc tự động của bảng (trigger hoàn tiền) thì luôn được.
create or replace function private.refund_limit() returns bigint
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_money_reader();
  return (select s.refund_approval_threshold from public.settings s where s.id = 1);
end $$;
