-- Người hủy đơn (chủ duyệt 14/12/2026): cột orders.cancelled_by, máy chủ ghi đúng lúc đơn chuyển sang Đã hủy.
--   - Người dùng hủy (chủ duyệt yêu cầu hủy, chủ hủy thẳng, bán hàng hủy đơn nháp, duyệt "hủy cả đơn" của Hủy việc giao):
--     ghi người đang đăng nhập. Máy chủ tự hủy (không có người đăng nhập): để trống, app ghi "Hệ thống".
--   - Không ai gõ tay được: người dùng sửa cột này thì máy chủ giữ giá trị cũ. Tạo đơn: luôn trống.
--   - Đơn đã hủy trước ngày có cột: điền lại từ nhật ký thay đổi (người làm lần đổi trạng thái sang Đã hủy).
--     Đơn đã hủy bị khóa mọi ô, nên chỉ trong lúc điền lại tắt riêng lớp khóa c_guard rồi bật lại ngay (cùng giao dịch).
--     Lần điền lại có trong nhật ký, người làm là hệ thống. Không xóa, không đổi ô nào khác.
-- Không đổi quyền: ai đọc được đơn thì đọc được cột này, như cột người xin hủy.

alter table public.orders add column cancelled_by uuid references public.profiles (id);
comment on column public.orders.cancelled_by is
  'Người hủy đơn (14/12/2026). Máy chủ ghi lúc đơn chuyển sang Đã hủy, không gõ tay. Trống = máy chủ tự hủy, hoặc đơn cũ không tìm được trong nhật ký.';

create or replace function private.orders_cancelled_by() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.cancelled_by := null;
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_by := auth.uid();
  elsif private.effective_role() <> 'system' then
    -- Người dùng không đổi được; chỉ máy chủ (lần điền lại dưới đây) mới ghi được.
    new.cancelled_by := old.cancelled_by;
  end if;
  return new;
end $$;
revoke all on function private.orders_cancelled_by() from public;
create trigger d_cancelled_by before insert or update on public.orders
  for each row execute function private.orders_cancelled_by();

-- Điền lại cho đơn đã hủy: lần đổi sang Đã hủy gần nhất trong nhật ký.
-- Đơn đã hủy bị khóa mọi ô (c_guard): tắt riêng lớp khóa này trong lúc điền, nhật ký vẫn ghi, bật lại ngay sau.
alter table public.orders disable trigger c_guard;
update public.orders o
   set cancelled_by = a.actor
  from (select distinct on (row_key) row_key, actor
          from public.audit_log
         where table_name = 'orders' and action = 'update'
           and new_data ->> 'status' = 'cancelled' and coalesce(old_data ->> 'status', '') <> 'cancelled'
         order by row_key, at desc, id desc) a
 where o.status = 'cancelled' and o.cancelled_by is null and a.actor is not null
   and o.id::text = a.row_key
   and exists (select 1 from public.profiles p where p.id = a.actor);
alter table public.orders enable trigger c_guard;
