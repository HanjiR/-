-- Sao lưu hằng ngày: thêm bảng "lần liên hệ" (contacts, phần 1). Chủ duyệt "sao lưu: có" ngày 05/12/2026.
-- CHỈ áp dụng SAU KHI chủ đã dán Code.gs phiên bản 2 (tự đếm số bảng) vào Apps Script.
-- Code.gs cũ kiểm tra "đúng 17 bảng", nên nếu áp dụng file này trước thì bản sao lưu đêm đó sẽ báo lỗi.
-- Thay đổi duy nhất so với 20261204190000: thêm 'contacts' vào danh sách bảng. Chỉ đọc, không ghi gì.

create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  fp json;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_adjustments', 'receivables', 'payments',
    'payment_allocations', 'contacts', 'backup_log', 'audit_log'];
  parts text[] := '{}';
  fparts text[] := '{}';
  cnt bigint; hash text;
begin
  foreach t in array names loop
    execute format('select coalesce(json_agg(x order by x::text), ''[]''::json)::text from public.%I x', t) into raw;
    parts := parts || (to_json(t)::text || ':' || to_json(raw)::text);
    execute format('select count(*), md5(coalesce(string_agg(x::text, ''|'' order by x::text collate "C"), '''')) from public.%I x', t)
      into cnt, hash;
    fparts := fparts || json_build_object('bang', t, 'so_dong', cnt, 'ma_bam', hash)::text;
  end loop;
  return json_build_object(
    'auth_user_ids', (select coalesce(json_agg(id order by id), '[]'::json) from auth.users),
    'tables', ('{' || array_to_string(parts, ',') || '}')::json,
    'fingerprint', ('[' || array_to_string(fparts, ',') || ']')::json,
    'totals', public.hh86_so_tong(),
    'exported_at', now());
end $$;

revoke execute on function public.hh86_sao_luu_xuat() from public, anon, authenticated;
grant execute on function public.hh86_sao_luu_xuat() to service_role;
