-- Bộ thử soát chéo đợt Codex (14/12/2026): các mục Codex báo sau bản 3c6bff5. Mỗi mục có ca tái hiện trước khi sửa.
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả; ROLLBACK ở cuối. Mọi tên, số tiền là giả.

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
-- Ca cần đơn giao ngày cũ: giả lập máy chủ ghi thay (như chuyển dữ liệu cũ), vẫn biết người giao.
create function t.giao_ngay_cu(oid uuid) returns void language plpgsql as $$
declare r text := current_user;
begin
  execute 'reset role';
  update public.orders set status = 'delivered' where id = oid;
  if r <> current_user then execute format('set local role %I', r); end if;
end $$;
grant execute on function t.giao_ngay_cu(uuid) to authenticated;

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

-- Khách có khoản thu thêm 4,5%, để thử chiết khấu và khoản thu thêm.
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a2', 'KH-T02', 'Nhà hàng Mẫu A2', 't_rest', :A, '0900 000 102', 'active', 450);
\set A2 '''10000000-0000-0000-0000-0000000000a2'''
-- Số lượng còn lại của một sản phẩm trong đơn: số đã giao + điều chỉnh đã duyệt.
create function t.qty(oid uuid, s text) returns numeric language sql as $$ select private.order_sku_qty(oid, s) $$;
grant execute on function t.qty(uuid, text) to authenticated;
-- Thêm một điều chỉnh số lượng (người đang đăng nhập).
create function t.adj(oid uuid, k text, q numeric, st text default 'approved') returns void language plpgsql as $$
begin
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status, reason_code)
  values (t.line1(oid), k, q, 'Lý do giả', st, case when k = 'return' then 'changed_mind' end);
end $$;
grant execute on function t.adj(uuid, text, numeric, text) to authenticated;


-- ===== Codex mục 3: hàng hỏng khách chịu hoàn nguyên đúng phần tiền hàng, chiết khấu, thu thêm ==========================
-- Đơn 5 kg × 200.000 = 1.000.000, chiết khấu 100.000 → tiền hàng 900.000, thu thêm 4,5% = 40.500, khách nợ 940.500.
select t.as_admin();
create function t.rg_kh(oid uuid, q numeric) returns uuid language plpgsql as $$
declare gid uuid := gen_random_uuid();
begin
  insert into public.returned_goods (id, order_id, adjustment_id, qty, condition, payer, note)
  values (gid, oid, (select a.id from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                      where l.order_id = oid and a.kind = 'return' order by a.created_at limit 1), q, 'discard', 'customer', 'Rã đông (giả)');
  return gid;
end $$;
grant execute on function t.rg_kh(uuid, numeric) to authenticated;
create function t.mk_ck(oid uuid) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, discount_total) values (oid, '10000000-0000-0000-0000-0000000000a2', 'draft', 0);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', 5, 200000, 'manual');
  update public.orders set discount_total = 100000 where id = oid;
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.mk_ck(uuid) to authenticated;
select t.as_user(:O);
select t.mk_ck('20000000-0000-0000-0000-00000000c031');
select t.ok('C3.01 Đơn chiết khấu: khách nợ 940.500', t.out('20000000-0000-0000-0000-00000000c031') = 940500, t.out('20000000-0000-0000-0000-00000000c031')::text);
select t.runs('C3.02 Khách trả hết 5 kg', $q$ select t.adj('20000000-0000-0000-0000-00000000c031', 'return', -5) $q$);
select t.ok('C3.03 Trả hết: nợ của đơn = 0', t.out('20000000-0000-0000-0000-00000000c031') = 0, t.out('20000000-0000-0000-0000-00000000c031')::text);
select t.runs('C3.04 Ghi hàng về hỏng 5 kg, khách chịu', $q$ select t.rg_kh('20000000-0000-0000-0000-00000000c031', 5) $q$);
select t.ok('C3.05 Khách chịu cả 5 kg: nợ như chưa trả = 940.500 (không phải 1.045.000)', t.out('20000000-0000-0000-0000-00000000c031') = 940500,
  t.out('20000000-0000-0000-0000-00000000c031')::text);
-- Chịu từng phần: 2 kg rồi 3 kg, rồi bỏ dòng 2 kg.
select t.mk_ck('20000000-0000-0000-0000-00000000c032');
select t.adj('20000000-0000-0000-0000-00000000c032', 'return', -5);
select t.as_admin();
create table t.g (k text, id uuid);
grant select, insert on t.g to authenticated;
select t.as_user(:O);
insert into t.g select 'g2', t.rg_kh('20000000-0000-0000-0000-00000000c032', 2);
-- 2/5 của 900.000 = 360.000; thu thêm tính lại trên tiền hàng còn: 4,5% × 360.000 = 16.200 → 376.200.
select t.ok('C3.06 Khách chịu 2 kg: nợ 376.200', t.out('20000000-0000-0000-0000-00000000c032') = 376200, t.out('20000000-0000-0000-0000-00000000c032')::text);
select t.rg_kh('20000000-0000-0000-0000-00000000c032', 3);
select t.ok('C3.07 Chịu thêm 3 kg (đủ 5): nợ đúng 940.500', t.out('20000000-0000-0000-0000-00000000c032') = 940500, t.out('20000000-0000-0000-0000-00000000c032')::text);
select t.runs('C3.08 Bỏ dòng 2 kg (có lý do)', $q$ update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = (select id from t.g where k = 'g2') $q$);
-- Còn 3 kg khách chịu: 3/5 × 900.000 = 540.000, thu thêm 24.300 → 564.300.
select t.ok('C3.09 Bỏ dòng 2 kg: nợ còn 564.300', t.out('20000000-0000-0000-0000-00000000c032') = 564300, t.out('20000000-0000-0000-0000-00000000c032')::text);
-- Đơn không chiết khấu: giữ như cũ (đơn giá × số lượng).
select t.as_user(:O);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-00000000c033', '10000000-0000-0000-0000-0000000000a2', 'draft');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000c033', 'T-CM-1', 5, 200000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000c033';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c033';
select t.adj('20000000-0000-0000-0000-00000000c033', 'return', -5);
select t.rg_kh('20000000-0000-0000-0000-00000000c033', 2);
select t.ok('C3.10 Không chiết khấu: khách chịu 2 kg = 400.000 + 18.000', t.out('20000000-0000-0000-0000-00000000c033') = 418000, t.out('20000000-0000-0000-0000-00000000c033')::text);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
