-- Tích màu khách tiềm năng (24/12/2026, chủ DUYỆT viết). Chưa chạy lên đâu: chạy lên máy chủ thì chủ duyệt riêng.
-- Chủ yêu cầu ba màu để biết gọi ai trước: xanh lá "Khách hot A", vàng "Khách hot B", đỏ "Khách khó mua". Trống = chưa tích.
-- Thêm:
--   1. Cột customers.lead_color: hot_a, hot_b, kho_mua hoặc trống. Khách đang có đều trống, không dữ liệu cũ nào đổi.
--   2. Bán hàng được sửa cột này của khách mình phụ trách, thêm vào danh sách ô đã được sửa. Chủ sửa được mọi khách.
--      Kế toán KHÔNG sửa được (danh sách ô của kế toán giữ nguyên). Mọi lần đổi có nhật ký (trigger z_audit có sẵn).
-- Hàm customers_guard chép từ bản đang có (20261204144731_buoc0_quy_tac.sql, bản duy nhất), chỉ thêm 'lead_color' ở dòng của bán hàng.
-- Không đụng tiền, kho, trạng thái khách. Sao lưu: hàm xuất chép nguyên dòng khách nên cột mới tự có, không phải sửa.
alter table public.customers add column lead_color text
  constraint customers_lead_color_check check (lead_color in ('hot_a', 'hot_b', 'kho_mua'));
comment on column public.customers.lead_color is 'Màu tích cho khách tiềm năng: hot_a = xanh lá, Khách hot A; hot_b = vàng, Khách hot B; kho_mua = đỏ, Khách khó mua; trống = chưa tích.';

create or replace function private.customers_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    if r = 'sales' then
      -- Bán hàng thêm khách mới: khách thuộc về chính mình; các thông số tiền do chủ đặt.
      new.owner_id := auth.uid();
      new.surcharge_bp := null;
      new.pay_days := null;
      new.manual_cycle_days := null;
    end if;
    return new;
  end if;

  if new.code <> old.code then
    raise exception 'HH86_CODE_IMMUTABLE';
  end if;

  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['needs_invoice', 'invoice_name', 'tax_code']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  if r = 'sales' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['name', 'phone', 'other_contact', 'area', 'delivery_place', 'note', 'lead_color']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  return new;
end $$;
