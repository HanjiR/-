-- Máy chủ chặn ghi trùng (18/12/2026; Codex soát 0514ca9..2316084 lỗi 1, 2, 3; chủ DUYỆT).
-- Mỗi lần mở ô ghi tiền / chi phí, app tạo một "mã lần ghi" (uuid). Lưu lại trong cùng ô gửi lại đúng mã đó.
-- Máy chủ giữ mã trong cột req_id, ràng buộc duy nhất khi có giá trị (trống thì không ràng buộc: dòng cũ và dòng ghi bằng cách cũ
-- để trống). Gửi lại cùng mã: máy chủ không tạo dòng thứ hai (lỗi trùng 23505 trên ràng buộc <bảng>_req_id_key, cả câu lệnh bị hủy,
-- không ghi gì thêm); app đọc lại dòng đã có theo mã và coi là thành công.
-- Không đổi công thức tiền, không đổi quyền: chỉ thêm cột, ràng buộc và chốt "mã lần ghi không đổi được" trên khoản thu
-- (khoản thu là bảng duy nhất trong ba bảng có quyền sửa, để duyệt).
alter table public.payments add column req_id uuid;
alter table public.payments add constraint payments_req_id_key unique (req_id);
alter table public.order_expenses add column req_id uuid;
alter table public.order_expenses add constraint order_expenses_req_id_key unique (req_id);
alter table public.monthly_expenses add column req_id uuid;
alter table public.monthly_expenses add constraint monthly_expenses_req_id_key unique (req_id);
comment on column public.payments.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
comment on column public.order_expenses.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
comment on column public.monthly_expenses.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';

create or replace function private.req_id_fixed() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.req_id is distinct from old.req_id then raise exception 'HH86_REQ_ID_FIXED'; end if;
  return new;
end $$;
create trigger a_req_id_fixed before update on public.payments for each row execute function private.req_id_fixed();
