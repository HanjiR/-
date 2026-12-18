-- Mã lần ghi cho trừ cọc và hoàn tiền (18/12/2026; Codex soát 2316084..0785853 lỗi 2; chủ DUYỆT mục (c)).
-- Như ba bảng đợt trước (20261218100000_ma_lan_ghi.sql): thêm cột req_id (uuid, cho phép trống) và ràng buộc duy nhất khi có giá trị.
-- Dòng cũ để trống mã. Mã lần ghi không đổi được khi duyệt / từ chối (hai bảng này có quyền sửa để duyệt).
-- Không đổi công thức tiền, không đổi quyền.
alter table public.deposit_uses add column req_id uuid;
alter table public.deposit_uses add constraint deposit_uses_req_id_key unique (req_id);
alter table public.refunds add column req_id uuid;
alter table public.refunds add constraint refunds_req_id_key unique (req_id);
comment on column public.deposit_uses.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
comment on column public.refunds.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
create trigger a_req_id_fixed before update on public.deposit_uses for each row execute function private.req_id_fixed();
create trigger a_req_id_fixed before update on public.refunds for each row execute function private.req_id_fixed();
