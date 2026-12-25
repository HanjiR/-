-- HH86 Food — Giá vốn (chủ chọn A ngày 06/12/2026): bộ kiểm thử quy tắc bảng product_costs.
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

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_rest', :A, '0900 000 101', 'active', 0),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T03', 'Nhà hàng Mẫu B1', 't_rest', :BB, '0900 000 103', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg');



create function t.today() returns date language sql stable as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date $$;
grant execute on function t.today() to authenticated, anon;
create table t.before as select id, sku, cost, effective_from from public.product_costs;
grant select on t.before to authenticated;

-- 1. Chủ thêm giá vốn ----------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('01 Chủ thêm giá vốn 80.000 cho sản phẩm giả',
  $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 80000, (now() at time zone 'Asia/Ho_Chi_Minh')::date)$$);
select t.runs('02 Cùng ngày đổi lần nữa thành 85.000 (một ngày đổi nhiều lần được)',
  $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 85000, (now() at time zone 'Asia/Ho_Chi_Minh')::date)$$);
select t.ok('03 Giá vốn đang dùng = dòng ghi sau cùng = 85.000',
  (select cost = 85000 from public.product_costs where sku = 'T-CM-1' and effective_from <= t.today() order by effective_from desc, id desc limit 1));
select t.runs('04 Thêm giá vốn với ngày đã qua',
  $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 90000, '2026-01-01')$$);
select t.ok('05 Ngày đã qua tự đổi thành hôm nay; giá đang dùng thành 90.000',
  (select effective_from = t.today() from public.product_costs where sku = 'T-CM-1' and cost = 90000)
  and (select cost = 90000 from public.product_costs where sku = 'T-CM-1' and effective_from <= t.today() order by effective_from desc, id desc limit 1));
select t.blocked_with('06 Chủ sửa dòng giá vốn cũ: bị chặn', 'HH86_COST_LOCKED',
  $$update public.product_costs set cost = 1 where sku = 'T-CM-1'$$);
select t.blocked_with('07 Giá vốn âm: bị chặn', 'cost',
  $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', -1, current_date)$$);
select t.blocked('08 Không xóa được giá vốn', $$delete from public.product_costs where sku = 'T-CM-1'$$);

-- 2. Các vai trò khác --------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('09 Kế toán xem được giá vốn (chủ đổi 14/12/2026: kế toán xem, không sửa)', (select count(*) > 0 from public.product_costs));
select t.blocked('10 Kế toán không thêm được giá vốn',
  $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 1, current_date)$$);
select t.as_user(:A);
select t.ok('11 Bán hàng không thấy giá vốn nào', (select count(*) = 0 from public.product_costs));
select t.blocked('12 Bán hàng không thêm được giá vốn',
  $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 1, current_date)$$);
select t.as_user(:M);
select t.ok('13 Marketing không thấy giá vốn nào', (select count(*) = 0 from public.product_costs));
select t.as_user(null);
select t.blocked('14 Chưa đăng nhập không đọc được giá vốn', $$select * from public.product_costs$$);

-- 3. Dữ liệu cũ, nhật ký, sao lưu ----------------------------------------------------------------------
select t.as_admin();
select t.ok('15 Giá vốn có sẵn không bị đổi',
  not exists (select 1 from t.before b left join public.product_costs p on p.id = b.id
              where p.id is null or p.cost <> b.cost or p.effective_from <> b.effective_from or p.sku <> b.sku));
select t.ok('16 Mỗi lần thêm giá vốn có trong nhật ký thay đổi',
  (select count(*) = 3 from public.audit_log where table_name = 'product_costs' and at >= now()));
select t.ok('17 Sao lưu đủ mọi bảng, có bảng giá vốn',
  (select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and ((public.hh86_sao_luu_xuat() -> 'tables')::jsonb) ? 'product_costs');

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
