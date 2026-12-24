-- HH86 Food — Phiếu giao hàng: Tên in trên phiếu, ghi chú nội bộ, ghi chú in phiếu (chủ duyệt 06/12/2026).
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

-- 1. Tên in trên phiếu: chỉ chủ sửa ------------------------------------------------------------
select t.as_user(:O);
select t.runs('01 Chủ đặt Tên in trên phiếu "Chả mực" cho cả 2 loại',
  $$update public.products set slip_name = '  Chả mực ' where sku in ('T-CM-1', 'T-CM-2')$$);
select t.ok('02 Tên in trên phiếu được bỏ khoảng trắng thừa',
  (select bool_and(slip_name = 'Chả mực') from public.products where sku in ('T-CM-1', 'T-CM-2')));
select t.ok('03 Tên đầy đủ trong hệ thống giữ nguyên',
  (select name = 'Chả mực loại 1 (giả)' from public.products where sku = 'T-CM-1'));
select t.runs('04 Chủ xóa trắng Tên in trên phiếu của loại 2',
  $$update public.products set slip_name = '   ' where sku = 'T-CM-2'$$);
select t.ok('05 Ô trắng lưu thành trống (phiếu sẽ in tên đầy đủ)',
  (select slip_name is null from public.products where sku = 'T-CM-2'));
select t.runs('05b Chủ đặt lại Tên in trên phiếu loại 2', $$update public.products set slip_name = 'Chả mực' where sku = 'T-CM-2'$$);
select t.blocked('06 Tên in trên phiếu quá 120 ký tự bị chặn',
  $$update public.products set slip_name = repeat('x', 121) where sku = 'T-CM-1'$$);
select t.as_user(:A);
select t.blocked('07 Bán hàng không sửa được Tên in trên phiếu',
  $$update public.products set slip_name = 'Khác' where sku = 'T-CM-1'$$);
select t.ok('08 Bán hàng đọc được Tên in trên phiếu', (select slip_name = 'Chả mực' from public.products where sku = 'T-CM-1'));
select t.as_user(:K);
select t.blocked('09 Kế toán không sửa được Tên in trên phiếu',
  $$update public.products set slip_name = 'Khác' where sku = 'T-CM-1'$$);
select t.ok('10 Kế toán đọc được Tên in trên phiếu', (select slip_name = 'Chả mực' from public.products where sku = 'T-CM-1'));
select t.as_user(:M);
select t.blocked('11 Marketing không sửa được Tên in trên phiếu',
  $$update public.products set slip_name = 'Khác' where sku = 'T-CM-1'$$);
select t.as_admin();
select t.ok('12 Tên in trên phiếu vẫn là "Chả mực" sau các lần bị chặn',
  (select slip_name = 'Chả mực' from public.products where sku = 'T-CM-1'));

-- 2. Hai loại ghi chú trên dòng đơn ---------------------------------------------------------------
select t.as_user(:A);
select t.runs('13 Bán hàng A ghi đơn cho khách của mình, dòng có 2 ghi chú', $q$
  insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000a1', 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source, internal_note, slip_note)
    values ('20000000-0000-0000-0000-0000000000f1', 'T-CM-1', 2, 280000, 'manual', ' Giao loại 1, mẻ sáng ', ' Hàng mới làm sáng nay ');
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source, internal_note, slip_note)
    values ('20000000-0000-0000-0000-0000000000f1', 'T-CM-2', 1, 250000, 'manual', '', null);
$q$);
select t.ok('14 Ghi chú được bỏ khoảng trắng thừa; ô trắng lưu thành trống', (
  select bool_and(case when sku = 'T-CM-1' then internal_note = 'Giao loại 1, mẻ sáng' and slip_note = 'Hàng mới làm sáng nay'
                       else internal_note is null and slip_note is null end)
    from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000f1'));
select t.runs('15 Bán hàng A sửa ghi chú khi đơn chưa giao',
  $$update public.order_lines set slip_note = 'Giữ lạnh khi nhận' where order_id = '20000000-0000-0000-0000-0000000000f1' and sku = 'T-CM-2'$$);
select t.ok('16 Ghi chú mới đã lưu',
  (select slip_note = 'Giữ lạnh khi nhận' from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000f1' and sku = 'T-CM-2'));
select t.blocked('17 Ghi chú quá 500 ký tự bị chặn',
  $$update public.order_lines set internal_note = repeat('x', 501) where order_id = '20000000-0000-0000-0000-0000000000f1' and sku = 'T-CM-1'$$);
select t.as_user(:BB);
select t.ok('18 Bán hàng B không thấy dòng đơn (và ghi chú) của khách người khác',
  (select count(*) = 0 from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000f1'));
select t.blocked('19 Bán hàng B không sửa được ghi chú dòng đơn của khách người khác',
  $$update public.order_lines set internal_note = 'x' where order_id = '20000000-0000-0000-0000-0000000000f1'$$);
select t.as_user(:K);
select t.ok('20 Kế toán đọc được hai ghi chú',
  (select count(*) = 2 from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000f1'));
select t.blocked('21 Kế toán không sửa được ghi chú dòng đơn',
  $$update public.order_lines set internal_note = 'x' where order_id = '20000000-0000-0000-0000-0000000000f1'$$);
select t.as_user(:O);
select t.runs('22 Chủ sửa ghi chú nội bộ', $$update public.order_lines set internal_note = 'Loại 1, đúng mẻ' where order_id = '20000000-0000-0000-0000-0000000000f1' and sku = 'T-CM-1'$$);
select t.runs('23 Chủ xác nhận đơn', $$update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000f1'$$);
select t.runs('24 Ghi chú vẫn sửa được khi đơn đã xác nhận (chưa giao)',
  $$update public.order_lines set slip_note = 'Hàng mới làm sáng nay, giữ lạnh' where order_id = '20000000-0000-0000-0000-0000000000f1' and sku = 'T-CM-1'$$);

-- 3. Đơn đã giao: ghi chú khóa như các ô khác ------------------------------------------------------
select t.runs('25 Chủ giao đủ đơn', $q$
  update public.order_lines set qty_delivered = qty_ordered, delivery_status = 'delivered' where order_id = '20000000-0000-0000-0000-0000000000f1';
  update public.orders set status = 'delivered', delivered_at = now() where id = '20000000-0000-0000-0000-0000000000f1';
$q$);
select t.blocked_with('26 Đơn đã giao: không sửa được ghi chú in phiếu', 'HH86_ORDER_LOCKED',
  $$update public.order_lines set slip_note = 'Đổi' where order_id = '20000000-0000-0000-0000-0000000000f1' and sku = 'T-CM-1'$$);
select t.blocked_with('27 Đơn đã giao: không sửa được ghi chú nội bộ', 'HH86_ORDER_LOCKED',
  $$update public.order_lines set internal_note = 'Đổi' where order_id = '20000000-0000-0000-0000-0000000000f1' and sku = 'T-CM-1'$$);
select t.as_admin();
select t.ok('28 Dòng đơn vẫn ghi đúng loại hàng thực giao (sku), tên in chỉ là tên chung',
  (select l.sku = 'T-CM-1' and p.name = 'Chả mực loại 1 (giả)' and p.slip_name = 'Chả mực'
     from public.order_lines l join public.products p using (sku)
    where l.order_id = '20000000-0000-0000-0000-0000000000f1' and l.sku = 'T-CM-1'));
select t.ok('29 Nhật ký thay đổi ghi lại việc sửa Tên in trên phiếu và ghi chú', (
  select count(*) filter (where table_name = 'products') >= 3 and count(*) filter (where table_name = 'order_lines') >= 4
    from public.audit_log where table_name in ('products', 'order_lines')
     and (new_data ? 'slip_name' or new_data ? 'slip_note')));
select t.ok('30 Sao lưu đủ mọi bảng, có các cột mới',
  (select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from jsonb_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::jsonb))
  and (select (public.hh86_sao_luu_xuat() -> 'tables' -> 'products')::text like '%slip_name%')
  and (select (public.hh86_sao_luu_xuat() -> 'tables' -> 'order_lines')::text like '%slip_note%'));
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
