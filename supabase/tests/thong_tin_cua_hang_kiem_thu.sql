-- HH86 Food — Thông tin cửa hàng cho Phiếu giao hàng (chủ duyệt 07/12/2026).
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Mọi tên, số điện thoại, số tiền dưới đây đều là dữ liệu giả.


begin;

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon;
grant insert, select on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;

create function t.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  if uid is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;
create function t.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail)
$$;
create function t.blocked(name text, stmt text) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  perform t.ok(name, n = 0, 'không lỗi, ' || n || ' dòng bị ảnh hưởng');
exception when others then
  perform t.ok(name, true, sqlerrm);
end $$;
-- Bị chặn với đúng mã lỗi.
create function t.blocked_with(name text, code text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, false, 'không lỗi');
exception when others then
  perform t.ok(name, sqlerrm like '%' || code || '%', sqlerrm);
end $$;
create function t.runs(name text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, true);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
grant execute on all functions in schema t to authenticated, anon;

-- Người dùng, khách, sản phẩm giả ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'),
  ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test'),
  ('00000000-0000-0000-0000-00000000000d', 'banhang.b@vidu.test'),
  ('00000000-0000-0000-0000-00000000000e', 'marketing@vidu.test');
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'),
  ('00000000-0000-0000-0000-00000000000b', 'Kế toán (giả)', 'accountant'),
  ('00000000-0000-0000-0000-00000000000c', 'Bán hàng A (giả)', 'sales'),
  ('00000000-0000-0000-0000-00000000000d', 'Bán hàng B (giả)', 'sales'),
  ('00000000-0000-0000-0000-00000000000e', 'Marketing (giả)', 'marketing');

\set O '''00000000-0000-0000-0000-00000000000a'''
\set K '''00000000-0000-0000-0000-00000000000b'''
\set A '''00000000-0000-0000-0000-00000000000c'''
\set BB '''00000000-0000-0000-0000-00000000000d'''
\set M '''00000000-0000-0000-0000-00000000000e'''


-- 1. Mặc định: chưa nhập gì, phiếu bỏ phần đó ----------------------------------------------------
select t.as_admin();
-- Bản chạy thử có thể đã có thông tin giả do chủ nhập; bộ thử đặt về trống trong giao dịch này (ROLLBACK ở cuối).
update public.settings set shop_name = null, shop_address = null, shop_phone = null, shop_tax_code = null,
  bank_bin = null, bank_account_no = null, bank_account_name = null where id = 1;
create table t.s0 as select * from public.settings;
grant select on t.s0 to authenticated;
select t.ok('01 Có đủ 7 cột thông tin cửa hàng, đều để trống được',
  (select count(*) = 7 from information_schema.columns where table_schema = 'public' and table_name = 'settings'
     and column_name in ('shop_name','shop_address','shop_phone','shop_tax_code','bank_bin','bank_account_no','bank_account_name')
     and is_nullable = 'YES'));

-- 2. Chủ nhập: chuẩn hóa, kiểm tra ---------------------------------------------------------------
select t.as_user(:O);
select t.runs('02 Chủ nhập thông tin cửa hàng (giả)', $$update public.settings set
  shop_name = '  Cửa hàng   Mẫu  ', shop_address = ' Số 1 Đường Mẫu, Phường Mẫu ', shop_phone = ' 0900 000 999 (Zalo) ',
  shop_tax_code = ' 0100000000 ', bank_bin = '970436', bank_account_no = ' 0001 000.999 ', bank_account_name = ' NGUYEN VAN MAU ' where id = 1$$);
select t.ok('03 Bỏ khoảng trắng thừa ở tên, địa chỉ, điện thoại, tên chủ tài khoản',
  (select shop_name = 'Cửa hàng Mẫu' and shop_address = 'Số 1 Đường Mẫu, Phường Mẫu' and shop_phone = '0900 000 999 (Zalo)'
      and bank_account_name = 'NGUYEN VAN MAU' from public.settings));
select t.ok('04 Mã số thuế và số tài khoản bỏ dấu cách, dấu chấm', (select shop_tax_code = '0100000000' and bank_account_no = '0001000999' from public.settings));
select t.runs('05 Mã số thuế dạng 10 số-3 số được', $$update public.settings set shop_tax_code = '0100000000-001'$$);
select t.runs('06 Mã số thuế 12 số được', $$update public.settings set shop_tax_code = '001000000999'$$);
select t.blocked_with('07 Mã số thuế sai dạng bị chặn', 'HH86_SHOP_TAX_CODE_INVALID', $$update public.settings set shop_tax_code = '12345'$$);
select t.blocked_with('08 Mã ngân hàng không phải 6 số bị chặn', 'HH86_SHOP_BANK_INVALID', $$update public.settings set bank_bin = 'VCB'$$);
select t.blocked_with('09 Số tài khoản có ký tự lạ bị chặn', 'HH86_SHOP_ACCOUNT_INVALID', $$update public.settings set bank_account_no = '0001-000'$$);
select t.blocked_with('10 Số tài khoản quá 19 ký tự bị chặn', 'HH86_SHOP_ACCOUNT_INVALID', $$update public.settings set bank_account_no = repeat('1', 20)$$);
select t.blocked_with('11 Tên cửa hàng quá 120 ký tự bị chặn', 'HH86_SHOP_TOO_LONG', $$update public.settings set shop_name = repeat('x', 121)$$);
select t.runs('12 Chủ xóa trắng mã số thuế (tùy chọn)', $$update public.settings set shop_tax_code = '   '$$);
select t.ok('13 Ô trắng lưu thành trống', (select shop_tax_code is null from public.settings));
-- Soát chéo mục 16 (14/12/2026): mốc doanh thu, ngưỡng hoàn tiền không đọc thẳng được nữa; so bằng quyền quản trị.
select t.as_admin();
select t.ok('14 Sửa thông tin cửa hàng không đổi các cài đặt khác',
  (select s.default_surcharge_bp = s0.default_surcharge_bp and s.today_limit = s0.today_limit and s.revenue_threshold = s0.revenue_threshold
     and s.refund_approval_threshold is not distinct from s0.refund_approval_threshold from public.settings s, t.s0 s0));

-- 3. Quyền: chỉ chủ sửa; chủ, kế toán, bán hàng đọc; marketing, người chưa đăng nhập không đọc -----------
select t.as_user(:K);
select t.blocked('15 Kế toán không sửa được thông tin cửa hàng', $$update public.settings set shop_name = 'Khác'$$);
select t.ok('16 Kế toán đọc được (để mở phiếu)', (select shop_name = 'Cửa hàng Mẫu' and bank_bin = '970436' from public.settings));
select t.as_user(:A);
select t.blocked('17 Bán hàng không sửa được thông tin cửa hàng', $$update public.settings set bank_account_no = '999'$$);
select t.ok('18 Bán hàng đọc được (để mở phiếu)', (select bank_account_no = '0001000999' from public.settings));
select t.as_user(:M);
select t.blocked('19 Marketing không sửa được', $$update public.settings set shop_name = 'Khác'$$);
select t.ok('20 Marketing không đọc được bảng Cài đặt', (select count(*) = 0 from public.settings));
select t.as_user(null);
select t.blocked('21 Người chưa đăng nhập không đọc được', $$select 1 from public.settings$$);
select t.as_admin();
select t.ok('22 Thông tin không bị đổi bởi người không có quyền',
  (select shop_name = 'Cửa hàng Mẫu' and bank_account_no = '0001000999' from public.settings));

-- 4. Không xóa được, có nhật ký ------------------------------------------------------------------
select t.as_user(:O);
select t.blocked('23 Không xóa được dòng Cài đặt', $$delete from public.settings$$);
select t.as_admin();
select t.ok('24 Nhật ký ghi lại các lần chủ sửa thông tin cửa hàng (người sửa, giá trị cũ và mới)', (
  select count(*) >= 4 and bool_and(actor = :O) from public.audit_log
   where table_name = 'settings' and new_data ? 'shop_name' and old_data is not null
     and (old_data -> 'shop_tax_code') is distinct from (new_data -> 'shop_tax_code')
     -- Chỉ xét các dòng ghi trong lần chạy thử này (cả bộ thử chạy trong một giao dịch nên now() không đổi);
     -- bản chạy thử có thể đã có nhật ký thật từ trước (sửa 11/12/2026).
     and at = now()));
select t.ok('25 Sao lưu đủ mọi bảng, bảng Cài đặt có cột mới',
  (select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from jsonb_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::jsonb))
  and (select (public.hh86_sao_luu_xuat() -> 'tables' -> 'settings')::text like '%bank_account_no%'));
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
