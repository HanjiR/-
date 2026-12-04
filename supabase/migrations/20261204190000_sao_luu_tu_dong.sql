-- Sao lưu tự động hằng ngày (mục 6 của docs/plan.md, chủ duyệt 04/12/2026).
-- Hai hàm, CHỈ khóa bí mật (service_role) gọi được. Người dùng app và người chưa đăng nhập không gọi được.
-- 1. hh86_sao_luu_xuat(): trả toàn bộ dữ liệu, cùng định dạng với `sao_luu.py xuat`, để khôi phục bằng `sao_luu.py khoi_phuc`.
--    Chỉ đọc, không ghi gì. Mã tài khoản đăng nhập chỉ lấy mã, không lấy email hay mật khẩu.
-- 2. hh86_sao_luu_ghi_nhat_ky(): ghi một dòng vào backup_log SAU KHI file đã lưu vào Google Drive.

create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  tables json := '{}'::json;
  fp json;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_adjustments', 'receivables', 'payments',
    'payment_allocations', 'backup_log', 'audit_log'];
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

-- Các số tổng để đối chiếu khi khôi phục (mục 6): số khách, số đơn, số khoản nợ, tổng còn nợ, tổng đã thu.
create or replace function public.hh86_so_tong() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'so_khach',      (select count(*) from public.customers),
    'so_don',        (select count(*) from public.orders),
    'so_khoan_no',   (select count(*) from public.receivables),
    'tong_con_no',   (select coalesce(sum(total_outstanding), 0) from public.receivable_balances),
    'tong_da_thu',   (select coalesce(sum(amount), 0) from public.payments where status = 'confirmed'))
$$;

create or replace function public.hh86_sao_luu_ghi_nhat_ky(ten_file text, so_tong jsonb) returns bigint
language sql volatile security definer set search_path = '' as $$
  insert into public.backup_log (totals, restore_result, note)
  values (so_tong, 'not_tested', 'Tự động hằng ngày, file: ' || left(ten_file, 200))
  returning id
$$;

revoke execute on function public.hh86_sao_luu_xuat() from public, anon, authenticated;
revoke execute on function public.hh86_so_tong() from public, anon, authenticated;
revoke execute on function public.hh86_sao_luu_ghi_nhat_ky(text, jsonb) from public, anon, authenticated;
grant execute on function public.hh86_sao_luu_xuat() to service_role;
grant execute on function public.hh86_so_tong() to service_role;
grant execute on function public.hh86_sao_luu_ghi_nhat_ky(text, jsonb) to service_role;
