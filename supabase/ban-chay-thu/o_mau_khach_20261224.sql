-- CHỈ BẢN CHẠY THỬ (project dvqauolygeecxtdzzcqy, dữ liệu giả). Thêm ô màu cho khách tiềm năng. Chủ duyệt lên bản thử 24/12/2026.
-- Cách chạy: mở Supabase, chọn project CHẠY THỬ, vào SQL Editor, dán NGUYÊN tệp này, bấm Run. Chạy một lần.
-- Tệp tự kiểm trước khi đổi; gặp điều gì lạ thì dừng và không đổi gì. Xong thì hiện một dòng "ĐÃ THÊM Ô MÀU".
-- Nội dung giữa hai dòng gạch là nguyên văn migration 20261224100000_mau_khach_tiem_nang.sql.
begin;
do $kiem$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261221100000' or name like '%thu_hoi_maintain%') then
    raise exception 'DỪNG, chưa đổi gì: đây có thể là BẢN CHÍNH. Tệp này chỉ dành cho project chạy thử.';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'lead_color') then
    raise exception 'DỪNG, chưa đổi gì: ô màu đã có rồi, không cần chạy lại.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'customers_guard')
     is distinct from '780e1e9200241559c4d61d701b9151ad' then
    raise exception 'DỪNG, chưa đổi gì: luật bảng khách trên máy chủ khác bản trong repo. Báo lại cho Claude.';
  end if;
end $kiem$;
-- ------------------------------------------------------------------------------------------------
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
-- ------------------------------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name) values ('20261224100000', 'mau_khach_tiem_nang');
commit;
notify pgrst, 'reload schema';
select 'ĐÃ THÊM Ô MÀU' as ket_qua, count(*) as so_khach, count(lead_color) as da_tich_mau from public.customers;
