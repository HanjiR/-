-- HH86 Food — Tích màu khách tiềm năng (24/12/2026): cột customers.lead_color, quyền sửa, nhật ký, sao lưu.
-- CHỈ chạy trên cơ sở dữ liệu thử. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Mọi tên, số điện thoại dưới đây đều là dữ liệu giả.

begin;

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon;
grant insert, select on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;

-- Đóng vai một người dùng. NULL = chưa đăng nhập.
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
-- Câu lệnh phải bị chặn (báo lỗi, hoặc không đụng tới dòng nào).
create function t.blocked(name text, stmt text) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  perform t.ok(name, n = 0, 'không lỗi, ' || n || ' dòng bị ảnh hưởng');
exception when others then
  perform t.ok(name, true, sqlerrm);
end $$;
-- Câu lệnh phải chạy được.
create function t.runs(name text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, true);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
grant execute on all functions in schema t to authenticated, anon;
-- Người dùng giả ---------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'),
  ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test'),
  ('00000000-0000-0000-0000-00000000000d', 'banhang.b@vidu.test'),
  ('00000000-0000-0000-0000-00000000000e', 'marketing@vidu.test'),
  ('00000000-0000-0000-0000-00000000000f', 'chuacohoso@vidu.test');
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
\set X '''00000000-0000-0000-0000-00000000000f'''

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_mau', 'Nhóm mẫu', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Khách Mẫu A1', 't_mau', :A, '0900 000 101', 'active'),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T02', 'Khách Mẫu B1', 't_mau', :BB, '0900 000 102', 'active');

select t.ok('1 Khách đang có: chưa tích màu nào', (select count(*) = 0 from public.customers where lead_color is not null));

-- 1. Chủ ------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('2 Chủ tích được từng màu', $$update public.customers set lead_color = 'hot_a' where code = 'KH-T02'$$);
select t.runs('3 Chủ đổi sang màu khác', $$update public.customers set lead_color = 'kho_mua' where code = 'KH-T02'$$);
select t.ok('4 Lưu đúng màu cuối', (select lead_color = 'kho_mua' from public.customers where code = 'KH-T02'));
select t.runs('5 Chủ bỏ tích', $$update public.customers set lead_color = null where code = 'KH-T02'$$);
select t.ok('6 Bỏ tích thì về trống', (select lead_color is null from public.customers where code = 'KH-T02'));
select t.blocked('7 Màu lạ bị chặn', $$update public.customers set lead_color = 'tim' where code = 'KH-T02'$$);
select t.blocked('8 Chữ rỗng bị chặn', $$update public.customers set lead_color = '' where code = 'KH-T02'$$);

-- 2. Bán hàng ---------------------------------------------------------------------------------
select t.as_user(:A);
select t.runs('9 Bán hàng tích màu khách mình phụ trách', $$update public.customers set lead_color = 'hot_b' where code = 'KH-T01'$$);
select t.ok('10 Lưu đúng', (select lead_color = 'hot_b' from public.customers where code = 'KH-T01'));
select t.blocked('11 Bán hàng không tích được khách người khác', $$update public.customers set lead_color = 'hot_a' where code = 'KH-T02'$$);
-- Các quy tắc cũ của customers_guard còn nguyên.
select t.runs('12 Bán hàng vẫn sửa được số, link, khu vực, ghi chú', $$update public.customers set phone = '0900 000 199', other_contact = 'https://fb.com/vi.du', area = 'Khu Mẫu', delivery_place = 'Nơi mẫu', note = 'mẫu', name = 'Khách Mẫu A1b' where code = 'KH-T01'$$);
select t.blocked('13 Bán hàng vẫn không sửa được tỉ lệ thu thêm', $$update public.customers set surcharge_bp = 0 where code = 'KH-T01'$$);
select t.blocked('14 Tích màu kèm ô không được sửa thì chặn cả câu', $$update public.customers set lead_color = 'hot_a', status = 'stopped' where code = 'KH-T01'$$);
select t.ok('15 Câu bị chặn không đổi màu', (select lead_color = 'hot_b' from public.customers where code = 'KH-T01'));
select t.blocked('16 Bán hàng không đổi được người phụ trách', $$update public.customers set owner_id = '00000000-0000-0000-0000-00000000000d' where code = 'KH-T01'$$);
insert into public.customers (code, name, group_code, owner_id, surcharge_bp, pay_days, manual_cycle_days) values ('KH-T04', 'Khách Mẫu Mới', 't_mau', :A, 0, 90, 3);
select t.ok('17 Bán hàng thêm khách: thông số tiền vẫn để trống, chưa tích màu', (select surcharge_bp is null and pay_days is null and manual_cycle_days is null and lead_color is null and owner_id = '00000000-0000-0000-0000-00000000000c' from public.customers where code = 'KH-T04'));

-- 3. Kế toán, marketing, chưa đăng nhập ---------------------------------------------------------
select t.as_user(:K);
select t.ok('18 Kế toán xem được màu', (select lead_color = 'hot_b' from public.customers where code = 'KH-T01'));
select t.blocked('19 Kế toán không tích được màu', $$update public.customers set lead_color = 'hot_a' where code = 'KH-T01'$$);
select t.runs('20 Kế toán vẫn sửa được thông tin hóa đơn', $$update public.customers set needs_invoice = true, invoice_name = 'Công ty Mẫu', tax_code = '0000000000' where code = 'KH-T01'$$);
select t.as_user(:M);
select t.blocked('21 Marketing không tích được màu', $$update public.customers set lead_color = 'hot_a' where code = 'KH-T01'$$);
select t.as_user(null);
select t.blocked('22 Chưa đăng nhập không tích được màu', $$update public.customers set lead_color = 'hot_a' where code = 'KH-T01'$$);

-- 4. Mã khách, nhật ký, sao lưu -------------------------------------------------------------------
select t.as_user(:O);
select t.blocked('23 Mã khách vẫn không đổi được', $$update public.customers set code = 'KH-T99' where code = 'KH-T01'$$);
select t.as_admin();
select t.ok('24 Nhật ký có đủ các lần đổi màu, cũ và mới, ai đổi',
  (select count(*) = 1 from public.audit_log where table_name = 'customers' and row_key = '10000000-0000-0000-0000-0000000000a1' and old_data ->> 'lead_color' is null and new_data ->> 'lead_color' = 'hot_b' and actor = '00000000-0000-0000-0000-00000000000c')
  and (select count(*) = 1 from public.audit_log where table_name = 'customers' and row_key = '10000000-0000-0000-0000-0000000000b1' and old_data ->> 'lead_color' = 'kho_mua' and new_data ->> 'lead_color' is null and actor = '00000000-0000-0000-0000-00000000000a'));
create temp table sl as select ((public.hh86_sao_luu_xuat() -> 'tables' ->> 'customers')::json) as j;
select t.ok('25 Bản sao lưu có cột màu, đúng giá trị', (select count(*) = 1 from sl, json_array_elements(sl.j) x where x ->> 'code' = 'KH-T01' and x ->> 'lead_color' = 'hot_b'));
select t.ok('26 Nạp lại từ bản sao lưu ra đúng từng dòng khách',
  not exists (select x::text from public.customers x except select y::text from sl, json_populate_recordset(null::public.customers, sl.j) y));
select t.ok('27 Bản sao lưu CŨ (chưa có cột màu) vẫn nạp được, màu để trống',
  (select bool_and(y.lead_color is null) and count(*) = 1 from json_populate_recordset(null::public.customers, '[{"code":"KH-T01","name":"Khách Mẫu"}]'::json) y));
select t.ok('28 Quyền mặc định: chưa đăng nhập không đọc được cột màu', not has_column_privilege('anon', 'public.customers', 'lead_color', 'select'));

select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
