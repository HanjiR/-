-- HH86 Food — Ngày giao của đơn đã giao bị khóa; ngày phát sinh công nợ theo giờ Việt Nam khi thiếu ngày giao (chủ duyệt 06/12/2026).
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
insert into public.products (sku, name, base_unit) values ('T-CM-2', 'Chả mực loại 2 (giả, chưa có giá vốn)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 200000, '2026-01-01');

-- Giá vốn đang dùng của dòng (đúng sản phẩm, chưa bỏ) duy nhất của một đơn.
create function t.lc(oid uuid) returns public.order_line_costs language sql as $$
  select c.* from public.order_line_costs c join public.order_lines l on l.id = c.order_line_id and c.sku = l.sku
   where l.order_id = oid and l.removed_at is null order by c.id desc limit 1 $$;
create function t.line(oid uuid) returns uuid language sql as $$
  select id from public.order_lines where order_id = oid and removed_at is null limit 1 $$;
grant execute on function t.line(uuid) to authenticated;
-- Tạo đơn một dòng (người đang đăng nhập), xác nhận đơn.
create function t.mk(oid uuid, cid uuid, sku text, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, sku, qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
end $$;
grant execute on function t.mk(uuid, uuid, text, numeric, bigint) to authenticated;

\set A1 '''10000000-0000-0000-0000-0000000000a1'''
\set B1 '''10000000-0000-0000-0000-0000000000b1'''

-- A. Ngày phát sinh công nợ theo giờ Việt Nam -------------------------------------------------------------------
select t.ok('01 Quy tắc tạo công nợ dùng ngày theo giờ Việt Nam, không còn dùng giờ quốc tế', (
  select d like '%coalesce(new.delivery_on, private.vn_today())%' and d not like '%current_date%'
    from pg_get_functiondef('private.orders_after()'::regprocedure) d));
select t.ok('02 Giờ biên: mọi phút 00:00–06:59 ngày 01/12 (giờ Việt Nam) đều ra ngày 01/12; 23:59 ngày 30/11 ra 30/11', (
  select bool_and(private.vn_today(s) = '2026-12-01')
    from generate_series('2026-12-01 00:00:00+07'::timestamptz, '2026-12-01 06:59:00+07', interval '1 minute') s)
  and private.vn_today('2026-11-30 23:59:00+07') = '2026-11-30');
select t.as_user(:O);
select t.runs('03 Chủ ghi đơn không có ngày giao rồi giao', $q$
  insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000f01', '10000000-0000-0000-0000-0000000000a1', 'draft');
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-000000000f01', 'T-CM-1', 1, 280000, 'manual');
  update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000f01';
  update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000f01';
$q$);
select t.as_admin();
select t.ok('04 Đơn thiếu ngày giao: công nợ phát sinh hôm nay theo giờ Việt Nam, hạn = ngày phát sinh + số ngày trả', (
  select r.arisen_on = private.vn_today() and r.due_on = private.vn_today() + 7
    from public.receivables r where r.order_id = '20000000-0000-0000-0000-000000000f01'));
select t.as_user(:O);
-- Soát chéo 14/12/2026 (mục 3): người dùng bấm giao thì ngày giao = hôm nay, không lấy ngày hẹn giao đã ghi.
select t.runs('05 Chủ ghi đơn có ngày hẹn giao 20/10/2025 rồi bấm giao', $q$
  insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-000000000f02', '10000000-0000-0000-0000-0000000000a1', 'draft', '2025-10-20');
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-000000000f02', 'T-CM-1', 1, 280000, 'manual');
  update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000f02';
  update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000f02';
$q$);
select t.as_admin();
select t.ok('06 Bấm giao: ngày giao và ngày phát sinh công nợ = hôm nay (giờ Việt Nam), không lấy ngày hẹn 20/10/2025',
  (select r.arisen_on = private.vn_today() and r.due_on = private.vn_today() + 7 and o.delivery_on = private.vn_today()
     from public.receivables r join public.orders o on o.id = r.order_id where r.order_id = '20000000-0000-0000-0000-000000000f02'));

-- B. Ngày giao của đơn đã giao không sửa được ---------------------------------------------------------------------
select t.as_user(:O);
select t.blocked_with('07 Chủ không sửa được ngày giao của đơn đã giao', 'HH86_ORDER_LOCKED',
  $$update public.orders set delivery_on = '2025-10-21' where id = '20000000-0000-0000-0000-000000000f02'$$);
select t.blocked_with('08 Chủ không sửa được giờ giao (máy chủ ghi)', 'HH86_FIELD_NOT_ALLOWED',
  $$update public.orders set delivered_at = now() - interval '1 day' where id = '20000000-0000-0000-0000-000000000f02'$$);
select t.as_user(:K);
select t.blocked('09 Kế toán không sửa được ngày giao của đơn đã giao',
  $$update public.orders set delivery_on = '2025-10-21' where id = '20000000-0000-0000-0000-000000000f02'$$);
select t.as_user(:A);
select t.blocked('10 Bán hàng không sửa được ngày giao của đơn đã giao (kể cả khách của mình)',
  $$update public.orders set delivery_on = '2025-10-21' where id = '20000000-0000-0000-0000-000000000f02'$$);
select t.as_admin();
select t.blocked_with('11 Quyền hệ thống cũng không sửa được ngày giao của đơn đã giao', 'HH86_ORDER_LOCKED',
  $$update public.orders set delivery_on = '2025-10-21' where id = '20000000-0000-0000-0000-000000000f02'$$);
select t.blocked('12 Ngày phát sinh công nợ cũng không sửa tay được (người đăng nhập)', $q$
  select t.as_user('00000000-0000-0000-0000-00000000000a');
  update public.receivables set arisen_on = '2025-10-21' where order_id = '20000000-0000-0000-0000-000000000f02';
$q$);
select t.as_admin();
select t.ok('13 Sau các lần bị chặn: ngày giao, ngày phát sinh công nợ vẫn như cũ',
  (select o.delivery_on = private.vn_today() and r.arisen_on = private.vn_today() from public.orders o join public.receivables r on r.order_id = o.id
    where o.id = '20000000-0000-0000-0000-000000000f02'));
select t.ok('14 Điều chỉnh đơn đã giao không có ô nào đổi ngày giao (chỉ số lượng, giá, tiền, lý do)', not exists (
  select 1 from information_schema.columns where table_schema = 'public' and table_name = 'order_adjustments' and column_name like '%deliver%'));
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
