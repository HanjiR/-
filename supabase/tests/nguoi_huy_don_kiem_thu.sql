-- Bộ kiểm thử "Người hủy đơn" (Bước 3c, chủ duyệt 14/12/2026): cột orders.cancelled_by do máy chủ ghi.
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
-- Hàm thử ---------------------------------------------------------------------------------------------------------
create function t.deliver1(oid uuid, cid uuid, qty numeric, price bigint, d date default current_date) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', d);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.deliver1(uuid, uuid, numeric, bigint, date) to authenticated;
create function t.line1(oid uuid) returns uuid language sql as $$ select id from public.order_lines where order_id = oid limit 1 $$;
grant execute on function t.line1(uuid) to authenticated;
-- Nợ còn lại của đơn (khoản nợ chưa bỏ).
create function t.out(oid uuid) returns numeric language sql as $$
  select coalesce(sum(total_outstanding), 0) from public.receivable_balances where order_id = oid and voided_at is null $$;
create function t.credit(cid uuid) returns bigint language sql as $$ select coalesce((select credit from public.customer_credits where customer_id = cid), 0) $$;
create function t.st(oid uuid) returns text language sql as $$ select status from public.orders where id = oid $$;
create function t.rv(oid uuid) returns public.delivery_reversals language sql as $$
  select * from public.delivery_reversals where order_id = oid order by created_at desc, id desc limit 1 $$;
grant execute on function t.rv(uuid) to authenticated;
create function t.vn_today() returns date language sql as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date $$;

create function t.cb(oid uuid) returns uuid language sql as $$ select cancelled_by from public.orders where id = oid $$;
grant execute on function t.cb(uuid) to authenticated;

-- A. Cột và quyền --------------------------------------------------------------------------------------------------
select t.ok('01 Có cột người hủy, tham chiếu người dùng', exists (
  select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'cancelled_by' and data_type = 'uuid')
  and exists (select 1 from pg_constraint where conrelid = 'public.orders'::regclass and contype = 'f' and pg_get_constraintdef(oid) like '%(cancelled_by)%profiles%'));
select t.ok('02 Có trigger ghi người hủy khi thêm và sửa đơn', exists (
  select 1 from pg_trigger where tgrelid = 'public.orders'::regclass and tgname = 'd_cancelled_by' and tgenabled = 'O'));

-- B. Ghi đúng người ------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('03 Chủ tạo đơn C1 và hủy thẳng (có lý do)', $q$
  select t.mk('20000000-0000-0000-0000-000000000c01', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 300000);
  update public.orders set status = 'cancelled', cancel_reason = 'Khách đổi ý (giả)' where id = '20000000-0000-0000-0000-000000000c01' $q$);
select t.ok('04 Chủ hủy thẳng: người hủy = chủ, có giờ hủy', t.cb('20000000-0000-0000-0000-000000000c01') = :O
  and (select cancelled_at is not null from public.orders where id = '20000000-0000-0000-0000-000000000c01'));

select t.as_user(:A);
select t.runs('05 Bán hàng A tạo đơn C2, xin hủy kèm lý do', $q$
  select t.mk('20000000-0000-0000-0000-000000000c02', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 300000);
  update public.orders set cancel_requested_at = now(), cancel_reason = 'Khách đổi ý (giả)' where id = '20000000-0000-0000-0000-000000000c02' $q$);
select t.ok('06 Mới xin hủy: chưa có người hủy', t.cb('20000000-0000-0000-0000-000000000c02') is null);
select t.as_user(:O);
select t.runs('07 Chủ duyệt hủy C2', $q$ update public.orders set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000c02' $q$);
select t.ok('08 Duyệt hủy: người xin = bán hàng A, người hủy = chủ', (select cancel_requested_by = :A and cancelled_by = :O
  from public.orders where id = '20000000-0000-0000-0000-000000000c02'));

select t.as_user(:A);
select t.runs('09 Bán hàng A hủy đơn nháp C3 của mình', $q$
  insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000c03', '10000000-0000-0000-0000-0000000000a1', 'draft');
  update public.orders set status = 'cancelled', cancel_reason = 'Ghi nhầm (giả)' where id = '20000000-0000-0000-0000-000000000c03' $q$);
select t.ok('10 Hủy đơn nháp: người hủy = bán hàng A', t.cb('20000000-0000-0000-0000-000000000c03') = :A);

-- Hủy cả đơn đã giao qua "Hủy việc giao": người hủy = người duyệt.
select t.as_user(:O);
select t.runs('11 Chủ giao đơn C4', $q$ select t.deliver1('20000000-0000-0000-0000-000000000c04'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 300000) $q$);
select t.as_user(:A);
select t.runs('12 Bán hàng A gửi yêu cầu "Hủy cả đơn" C4', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason)
  values ('20000000-0000-0000-0000-000000000c04', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Khách không nhận (giả)') $q$);
select t.ok('13 Chưa duyệt: đơn chưa hủy, chưa có người hủy', t.st('20000000-0000-0000-0000-000000000c04') = 'delivered'
  and t.cb('20000000-0000-0000-0000-000000000c04') is null);
select t.as_user(:O);
select t.runs('14 Chủ duyệt', $q$
  update public.delivery_reversals set status = 'approved' where order_id = '20000000-0000-0000-0000-000000000c04' and status = 'pending' $q$);
select t.as_admin();
select t.ok('15 Hủy cả đơn đã giao: đơn đã hủy, người hủy = chủ (người duyệt)', t.st('20000000-0000-0000-0000-000000000c04') = 'cancelled'
  and t.cb('20000000-0000-0000-0000-000000000c04') = :O);

-- C. Không ai gõ tay được ------------------------------------------------------------------------------------------
select t.as_user(:O);
do $$ begin
  update public.orders set cancelled_by = '00000000-0000-0000-0000-00000000000b' where id = '20000000-0000-0000-0000-000000000c01';
exception when others then null; end $$;
select t.ok('16 Chủ sửa người hủy của đơn đã hủy: không đổi', t.cb('20000000-0000-0000-0000-000000000c01') = :O);
select t.runs('17 Chủ tạo đơn C5 và gõ sẵn người hủy', $q$
  insert into public.orders (id, customer_id, status, cancelled_by)
  values ('20000000-0000-0000-0000-000000000c05', '10000000-0000-0000-0000-0000000000a1', 'draft', '00000000-0000-0000-0000-00000000000b') $q$);
select t.ok('18 Tạo đơn: người hủy luôn trống', t.cb('20000000-0000-0000-0000-000000000c05') is null);
select t.runs('19 Chủ sửa người hủy của đơn chưa hủy (cùng lúc sửa ghi chú)', $q$
  update public.orders set cancelled_by = '00000000-0000-0000-0000-00000000000b', note = 'Ghi chú giả' where id = '20000000-0000-0000-0000-000000000c05' $q$);
select t.ok('20 Đơn chưa hủy: người hủy vẫn trống, ghi chú vẫn lưu', t.cb('20000000-0000-0000-0000-000000000c05') is null
  and (select note = 'Ghi chú giả' from public.orders where id = '20000000-0000-0000-0000-000000000c05'));
select t.as_user(:A);
do $$ begin
  update public.orders set cancelled_by = '00000000-0000-0000-0000-00000000000c' where id = '20000000-0000-0000-0000-000000000c02';
exception when others then null; end $$;
select t.as_admin();
select t.ok('21 Bán hàng sửa người hủy: không đổi', t.cb('20000000-0000-0000-0000-000000000c02') = :O);

-- D. Máy chủ tự hủy: trống -----------------------------------------------------------------------------------------
select t.as_admin();
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000c06', '10000000-0000-0000-0000-0000000000a1', 'draft');
update public.orders set status = 'cancelled', cancel_reason = 'Máy chủ tự hủy (giả)' where id = '20000000-0000-0000-0000-000000000c06';
select t.ok('22 Máy chủ hủy (không có người đăng nhập): người hủy trống', t.st('20000000-0000-0000-0000-000000000c06') = 'cancelled'
  and t.cb('20000000-0000-0000-0000-000000000c06') is null);

-- E. Nhật ký và người xem --------------------------------------------------------------------------------------------
select t.ok('23 Nhật ký lần hủy ghi người hủy = chủ, người làm = chủ', exists (
  select 1 from public.audit_log where table_name = 'orders' and row_key = '20000000-0000-0000-0000-000000000c01' and action = 'update'
     and new_data ->> 'status' = 'cancelled' and old_data ->> 'status' <> 'cancelled'
     and new_data ->> 'cancelled_by' = '00000000-0000-0000-0000-00000000000a' and actor = :O));
select t.as_user(:A);
select t.ok('24 Bán hàng A đọc được người hủy của đơn khách mình', (select cancelled_by = :O from public.orders where id = '20000000-0000-0000-0000-000000000c02'));
select t.as_user(:BB);
select t.ok('25 Bán hàng B không thấy đơn của A', (select count(*) = 0 from public.orders where id::text like '20000000-0000-0000-0000-000000000c0%'));
select t.as_user(:M);
select t.ok('26 Marketing không thấy đơn', (select count(*) = 0 from public.orders));
select t.as_admin();
select t.ok('27 Sao lưu có cột người hủy', (select bool_and(x ? 'cancelled_by')
  from jsonb_array_elements(((public.hh86_sao_luu_xuat() -> 'tables' ->> 'orders'))::jsonb) x));

-- F. Điền lại đơn cũ từ nhật ký (chạy lại đúng câu lệnh của migration) ----------------------------------------------
select t.as_admin();
alter table public.orders disable trigger c_guard;
update public.orders set cancelled_by = null where id in ('20000000-0000-0000-0000-000000000c01', '20000000-0000-0000-0000-000000000c03');
alter table public.orders enable trigger c_guard;
select t.ok('28 Máy chủ xóa trắng được (giả lập đơn cũ trước ngày có cột; tắt lớp khóa như migration)', t.cb('20000000-0000-0000-0000-000000000c01') is null
  and t.cb('20000000-0000-0000-0000-000000000c03') is null);
-- Đơn đã hủy bị khóa mọi ô (c_guard): tắt riêng lớp khóa này trong lúc điền, nhật ký vẫn ghi, bật lại ngay sau.
alter table public.orders disable trigger c_guard;
update public.orders o
   set cancelled_by = a.actor
  from (select distinct on (row_key) row_key, actor
          from public.audit_log
         where table_name = 'orders' and action = 'update'
           and new_data ->> 'status' = 'cancelled' and coalesce(old_data ->> 'status', '') <> 'cancelled'
         order by row_key, at desc, id desc) a
 where o.status = 'cancelled' and o.cancelled_by is null and a.actor is not null
   and o.id::text = a.row_key
   and exists (select 1 from public.profiles p where p.id = a.actor);
alter table public.orders enable trigger c_guard;
select t.ok('29 Điền lại: chủ hủy → chủ; bán hàng hủy nháp → bán hàng', t.cb('20000000-0000-0000-0000-000000000c01') = :O
  and t.cb('20000000-0000-0000-0000-000000000c03') = :A);
select t.ok('30 Điền lại: đơn máy chủ hủy vẫn trống; đơn chưa hủy không bị đụng', t.cb('20000000-0000-0000-0000-000000000c06') is null
  and t.cb('20000000-0000-0000-0000-000000000c05') is null);
select t.ok('31 Điền lại không đổi trạng thái, lý do, giờ hủy', (select bool_and(status = 'cancelled' and cancel_reason is not null and cancelled_at is not null)
  from public.orders where id in ('20000000-0000-0000-0000-000000000c01', '20000000-0000-0000-0000-000000000c03')));
select t.ok('33 Lớp khóa đơn đã bật lại', exists (select 1 from pg_trigger where tgrelid = 'public.orders'::regclass and tgname = 'c_guard' and tgenabled = 'O'));
-- Dữ liệu đã có (bản chạy thử): đơn đã hủy nào có người làm trong nhật ký thì đã có người hủy, và khớp nhật ký.
select t.ok('32 Dữ liệu đã có: người hủy khớp nhật ký lần hủy gần nhất', not exists (
  select 1 from public.orders o
    join lateral (select actor from public.audit_log a where a.table_name = 'orders' and a.row_key = o.id::text and a.action = 'update'
                    and a.new_data ->> 'status' = 'cancelled' and coalesce(a.old_data ->> 'status', '') <> 'cancelled'
                  order by a.at desc, a.id desc limit 1) l on true
   where o.status = 'cancelled' and l.actor is not null and o.cancelled_by is distinct from l.actor));

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
