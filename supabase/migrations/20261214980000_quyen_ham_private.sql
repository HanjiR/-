-- Việc để làm sau 4 (chủ duyệt 14/12/2026): thu hẹp quyền ba hàm private mới. Không đổi bảng.
--  - bears_goods, discount_share_approved: chỉ được gọi từ hàm quyền cao (rg_bears_adjustment, adjust_reprice), nên gỡ quyền
--    chạy của người đã đăng nhập. Đã thử: mọi bộ thử vẫn đạt.
--  - lock_order_lines: quy tắc ghi điều chỉnh (chạy theo quyền người gọi) cần hàm này, nên GIỮ quyền; thay vào đó hàm chỉ chạy
--    được bên trong quy tắc tự động của bảng (trigger). Gọi thẳng thì báo HH86_NOT_ALLOWED.
revoke execute on function private.bears_goods(uuid, numeric) from authenticated;
revoke execute on function private.discount_share_approved(uuid, uuid, bigint) from authenticated;

create or replace function private.lock_order_lines(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() = 0 then
    raise exception 'HH86_NOT_ALLOWED';
  end if;
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
end $$;
