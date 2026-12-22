-- HH86 Food — Bài thử thu hồi quyền MAINTAIN (migration 20261221100000_thu_hoi_maintain.sql, chủ yêu cầu 19/12/2026).
-- Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu. Không có dữ liệu khách, chỉ đọc danh mục quyền.
-- Chạy được trên cả bản chạy thử lẫn bản chính thức (không phụ thuộc dữ liệu có sẵn).
--
-- Kiểm:
--   1. anon và authenticated không còn MAINTAIN ở bảng, bảng xem nào trong schema public.
--   2. Quyền mặc định của postgres ở schema public không cho anon, authenticated MAINTAIN trên bảng tạo sau này.
--   3. Bảng mới tạo (như migration sau này tạo) không tự có MAINTAIN cho anon, authenticated.
--   4. Quyền đọc/ghi cấp bảng của anon và authenticated đúng như danh sách mong đợi (giữ nguyên như trước migration).
-- PostgreSQL dưới 17 không có quyền MAINTAIN: mục 1–3 tự đạt kèm ghi chú "bỏ qua".
-- Thêm bảng hay đổi quyền đọc/ghi sau này thì phải cập nhật danh sách ở mục 4.

begin;

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail)
$$;
create function t.pg17() returns boolean language sql as $$ select current_setting('server_version_num')::int >= 170000 $$;

-- 1. Không vai nào còn MAINTAIN ------------------------------------------------------------------------------
select t.ok('1 anon và authenticated không còn MAINTAIN ở bảng nào trong public',
  case when not t.pg17() then true else not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['anon', 'authenticated']) as r(role)
     where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
       and has_table_privilege(r.role, c.oid, 'MAINTAIN')) end,
  case when not t.pg17() then 'bỏ qua: PostgreSQL dưới 17' else (
    select string_agg(r.role || ' ' || c.relname, ', ' order by c.relname)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['anon', 'authenticated']) as r(role)
     where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
       and has_table_privilege(r.role, c.oid, 'MAINTAIN')) end);

-- 2. Quyền mặc định của postgres --------------------------------------------------------------------------------
select t.ok('2 Quyền mặc định của postgres ở public không cho anon, authenticated MAINTAIN',
  case when not t.pg17() then true else not exists (
    select 1 from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace, aclexplode(d.defaclacl) x
     where n.nspname = 'public' and d.defaclobjtype = 'r' and d.defaclrole = 'postgres'::regrole
       and x.privilege_type = 'MAINTAIN' and x.grantee in ('anon'::regrole, 'authenticated'::regrole)) end,
  case when not t.pg17() then 'bỏ qua: PostgreSQL dưới 17' end);

-- 3. Bảng mới tạo không tự có MAINTAIN ----------------------------------------------------------------------------
create table public.t_maintain_thu (id int);
select t.ok('3 Bảng mới tạo không tự có MAINTAIN cho anon, authenticated',
  case when not t.pg17() then true
       else not has_table_privilege('anon', 'public.t_maintain_thu', 'MAINTAIN')
        and not has_table_privilege('authenticated', 'public.t_maintain_thu', 'MAINTAIN') end,
  case when not t.pg17() then 'bỏ qua: PostgreSQL dưới 17'
       else 'anon: ' || has_table_privilege('anon', 'public.t_maintain_thu', 'MAINTAIN')
         || ', authenticated: ' || has_table_privilege('authenticated', 'public.t_maintain_thu', 'MAINTAIN') end);
drop table public.t_maintain_thu;

-- 4. Quyền đọc/ghi giữ nguyên ---------------------------------------------------------------------------------------
-- Danh sách mong đợi: quyền cấp bảng (không tính quyền theo cột) của anon và authenticated sau 65 migration đầu,
-- đã so khớp giữa bản dựng từ repo và bản "HH86 chính thức" ngày 19/12/2026. anon không có quyền đọc/ghi bảng nào.
create table t.expected (rel text, role text, privs text);
insert into t.expected values
  ('audit_log', 'authenticated', 'SELECT'),
  ('backup_log', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('balance_checks', 'authenticated', 'INSERT,SELECT'),
  ('cash_checks', 'authenticated', 'INSERT,SELECT'),
  ('contacts', 'authenticated', 'INSERT,SELECT'),
  ('credit_releases', 'authenticated', 'SELECT'),
  ('customer_credits', 'authenticated', 'SELECT'),
  ('customer_groups', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('customers', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('delivery_reversals', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('deposit_uses', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('deposits_held', 'authenticated', 'SELECT'),
  ('expense_categories', 'authenticated', 'INSERT,SELECT'),
  ('group_prices', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('month_closes', 'authenticated', 'INSERT,SELECT'),
  ('monthly_expenses', 'authenticated', 'INSERT,SELECT'),
  ('order_adjustments', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('order_expenses', 'authenticated', 'INSERT,SELECT'),
  ('order_line_costs', 'authenticated', 'INSERT,SELECT'),
  ('order_lines', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('orders', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('payment_allocations', 'authenticated', 'INSERT,SELECT'),
  ('payments', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('product_costs', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('products', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('profiles', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('promises', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('receivable_balances', 'authenticated', 'SELECT'),
  ('receivables', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('refunds', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('return_shippings', 'authenticated', 'INSERT,SELECT,UPDATE'),
  ('roles', 'authenticated', 'SELECT'),
  ('settings', 'authenticated', 'UPDATE'),
  -- Kho thành phẩm (22/12/2026): chỉ đọc, ghi qua hàm hh86_kho_*.
  ('stock_lot_costs', 'authenticated', 'SELECT'),
  ('stock_lots', 'authenticated', 'SELECT'),
  ('stock_moves', 'authenticated', 'SELECT'),
  ('stock_products', 'authenticated', 'SELECT'),
  ('stock_reviews', 'authenticated', 'SELECT'),
  ('supplier_items', 'authenticated', 'SELECT'),
  ('supplier_moves', 'authenticated', 'SELECT'),
  ('suppliers', 'authenticated', 'SELECT');
create table t.actual as
  select c.relname::text as rel, r.rolname::text as role, string_agg(x.privilege_type, ',' order by x.privilege_type) as privs
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x
    join pg_roles r on r.oid = x.grantee
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
     and r.rolname in ('anon', 'authenticated') and x.privilege_type <> 'MAINTAIN'
   group by 1, 2;
select t.ok('4 Quyền đọc/ghi cấp bảng của anon, authenticated đúng như trước (33 bảng, bảng xem, thêm 4 bảng kho chỉ đọc)',
  not exists (select * from t.expected except select * from t.actual)
  and not exists (select * from t.actual except select * from t.expected),
  (select 'thiếu: ' || coalesce((select string_agg(rel || ' ' || role || ' ' || privs, '; ') from (select * from t.expected except select * from t.actual) a), '')
       || ' | thừa: ' || coalesce((select string_agg(rel || ' ' || role || ' ' || privs, '; ') from (select * from t.actual except select * from t.expected) b), '')));

-- Kết quả -----------------------------------------------------------------------------------
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
