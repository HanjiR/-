-- Phần 2 (06/12/2026): Phiếu giao hàng gửi khách sỉ.
-- Chỉ thêm 3 cột, không thêm bảng, không đổi quyền:
--   1. products.slip_name: "Tên in trên phiếu", tên chung đúng với hàng (ví dụ "Chả mực").
--      Chỉ dùng trên bản phiếu gửi khách sỉ. Trống = in tên đầy đủ. Chỉ chủ sửa (giữ quyền cũ của bảng sản phẩm).
--   2. order_lines.internal_note: ghi chú nội bộ, không bao giờ in ra phiếu.
--   3. order_lines.slip_note: ghi chú in lên phiếu, lời chủ chọn gửi khách.
-- Hai ghi chú sửa được như các ô khác của dòng đơn khi đơn chưa giao; đơn đã giao hoặc đã hủy
-- vẫn khóa theo quy tắc cũ (order_lines_before). Nhật ký thay đổi ghi lại như các cột khác.

alter table public.products
  add column slip_name text check (slip_name is null or (length(slip_name) between 1 and 120));
comment on column public.products.slip_name is
  'Tên in trên phiếu gửi khách sỉ: tên chung, đúng với hàng thực giao. Trống = in tên đầy đủ.';

alter table public.order_lines
  add column internal_note text check (internal_note is null or length(internal_note) <= 500),
  add column slip_note     text check (slip_note is null or length(slip_note) <= 500);
comment on column public.order_lines.internal_note is 'Ghi chú nội bộ của dòng đơn. Không bao giờ in ra phiếu.';
comment on column public.order_lines.slip_note is 'Ghi chú in lên phiếu giao hàng gửi khách.';

-- Bỏ khoảng trắng thừa; chuỗi rỗng thành trống.
create or replace function private.products_slip_name_trim() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.slip_name := nullif(btrim(new.slip_name), '');
  return new;
end $$;
create trigger d_slip_name_trim before insert or update of slip_name on public.products
  for each row execute function private.products_slip_name_trim();

create or replace function private.order_lines_notes_trim() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.internal_note := nullif(btrim(new.internal_note), '');
  new.slip_note := nullif(btrim(new.slip_note), '');
  return new;
end $$;
create trigger b_notes_trim before insert or update of internal_note, slip_note on public.order_lines
  for each row execute function private.order_lines_notes_trim();
