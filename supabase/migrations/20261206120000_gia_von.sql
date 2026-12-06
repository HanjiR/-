-- Chủ chọn A (06/12/2026): sửa giá vốn trong Cài đặt, chỉ chủ sửa được.
-- Không thêm bảng, không thêm cột. Chỉ đổi quy tắc của bảng product_costs cho giống bảng giá bán (phần 4):
--   - Đổi giá vốn là thêm dòng mới; không sửa dòng cũ (để tính lời lãi các đơn trước theo giá vốn lúc đó).
--   - Dòng mới có ngày áp dụng là hôm nay (hoặc sau); ngày đã qua tự đổi thành hôm nay.
--   - Một ngày đổi nhiều lần được (bỏ ràng buộc "mỗi ngày một giá"); giá dùng là dòng ghi sau cùng.
-- Quyền giữ như cũ: chủ và kế toán xem; chỉ chủ thêm. Nhân viên bán hàng, marketing không thấy.
-- Không xóa gì. Tiền là số nguyên, đơn vị đồng.

alter table public.product_costs drop constraint product_costs_sku_effective_from_key;
create index product_costs_lookup_idx on public.product_costs (sku, effective_from desc, id desc);
comment on table public.product_costs is
  'Giá vốn từng sản phẩm (chỉ chủ, kế toán xem). Đổi giá vốn là thêm dòng mới (không sửa dòng cũ). Giá dùng: dòng có ngày áp dụng gần nhất không sau hôm nay; cùng ngày thì dòng ghi sau cùng.';

create or replace function private.product_costs_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r     text := private.effective_role();
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if r = 'system' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'HH86_COST_LOCKED' using hint = 'Không sửa giá vốn cũ. Đổi giá vốn thì thêm giá mới.';
  end if;
  if new.effective_from is null or new.effective_from < today then
    new.effective_from := today;
  end if;
  return new;
end $$;

create trigger c_guard before insert or update on public.product_costs
  for each row execute function private.product_costs_guard();
