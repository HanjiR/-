-- Soát chéo nhóm 3 (14/12/2026): ca tái hiện cho các mục CHỜ CHỦ DUYỆT (12, 13, 15, 16). Các ca này viết theo cách sửa đề xuất,
-- nên HỎNG cho tới khi chủ duyệt và sửa xong. Tên file không có đuôi _kiem_thu để không lẫn vào bộ thử thường.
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
-- Soát chéo 14/12/2026: người dùng bấm giao thì ngày giao luôn là hôm nay. Ca cần đơn giao ngày cũ thì giả lập
-- máy chủ ghi thay (như chuyển dữ liệu cũ): vẫn biết người giao, nhưng không đi qua app.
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
  if d = current_date then update public.orders set status = 'delivered' where id = oid; else perform t.giao_ngay_cu(oid); end if;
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
create function t.deliver_ship(oid uuid, cid uuid, cost bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, shipping_payer, shipping_cost) values (oid, cid, 'draft', 'shop', cost);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', 1, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.deliver_ship(uuid, uuid, bigint) to authenticated;

-- ===== Mục 12: đổi dấu Lương của loại chi phí đã có khoản chi =======================================================
select t.as_user(:O);
insert into public.expense_categories (name, is_salary, sort_order) values ('T Lương thợ chờ duyệt (giả)', true, 990);
insert into public.monthly_expenses (month, category_id, amount) values ('2025-04-01', (select id from public.expense_categories where name = 'T Lương thợ chờ duyệt (giả)'), 7654000);
select t.as_user(:K);
select t.ok('12.01 Kế toán chưa thấy khoản lương 7.654.000', not exists (select 1 from public.monthly_expenses where amount = 7654000));
select t.as_user(:O);
select t.blocked_with('12.02 Chủ bỏ dấu Lương của loại đã có khoản chi: bị chặn (đề xuất 12A)', 'HH86_', $q$
  update public.expense_categories set is_salary = false where name = 'T Lương thợ chờ duyệt (giả)' $q$);
select t.as_user(:K);
select t.ok('12.03 Kế toán vẫn không thấy khoản lương cũ', not exists (select 1 from public.monthly_expenses where amount = 7654000));
select t.ok('12.04 Kế toán vẫn không thấy khoản lương trong nhật ký', not exists (select 1 from public.hh86_nhat_ky(null, null, 'monthly_expenses', null, 5000) x
  where (x.new_data ->> 'amount')::bigint = 7654000));

-- ===== Mục 13: kế toán sửa tiền cước của đơn ========================================================================
select t.as_user(:O);
select t.deliver_ship('20000000-0000-0000-0000-00000000c301'::uuid, '10000000-0000-0000-0000-0000000000a1', 20000);
select t.as_user(:K);
select t.blocked('13.01 Kế toán sửa cước đơn đã giao: bị chặn (đề xuất)', $q$
  update public.orders set shipping_cost = 99000 where id = '20000000-0000-0000-0000-00000000c301' $q$);
select t.as_user(:O);
select t.runs('13.02 Chủ vẫn sửa được cước', $q$ update public.orders set shipping_cost = 30000 where id = '20000000-0000-0000-0000-00000000c301' $q$);

-- ===== Mục 15: đưa về chưa giao rồi giao lại, cước chiều đi lần đầu ==================================================
select t.as_user(:O);
select t.deliver_ship('20000000-0000-0000-0000-00000000c501'::uuid, '10000000-0000-0000-0000-0000000000a1', 30000);
insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-00000000c501', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Hàng quay về (giả)', 'approved');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c501';
update public.orders set shipping_cost = 40000 where id = '20000000-0000-0000-0000-00000000c501';
select t.as_admin();
select t.ok('15.01 Giao lại, cước lần hai 40.000: cước lần đầu 30.000 vẫn còn được tính ở đâu đó (đơn hoặc Cước gửi/hoàn)',
  (select coalesce(sum(amount), 0) from public.return_shippings where order_id = '20000000-0000-0000-0000-00000000c501' and voided_at is null) = 30000,
  'cước đơn = ' || (select shipping_cost from public.orders where id = '20000000-0000-0000-0000-00000000c501')
  || ', Cước gửi/hoàn = ' || (select coalesce(sum(amount), 0) from public.return_shippings where order_id = '20000000-0000-0000-0000-00000000c501'));

-- ===== Mục 16: bán hàng đọc "lãi tối thiểu mỗi kg" trong Cài đặt ====================================================
select t.as_user(:A);
select t.blocked('16.01 Bán hàng đọc lãi tối thiểu mỗi kg: bị chặn (đề xuất)', $q$ select min_margin_per_kg from public.settings $q$);
select t.as_admin();
select t.ok('16.02 Không bảng nào cho người đăng nhập hoặc anon quyền xóa sạch (TRUNCATE)', not exists (
  select 1 from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type = 'TRUNCATE'),
  (select string_agg(distinct table_name, ', ') from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type = 'TRUNCATE'));

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
