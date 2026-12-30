-- Thêm vào bộ số giả tu_kiem: đủ vai, ba khách của ba người phụ trách, và bảng nào cũng có dòng (bảng theo khách thì mỗi khách một dòng trở lên).
set session_replication_role = replica;
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000b' || to_hex(i))::uuid, 'v' || i || '@vidu.test' from generate_series(1, 10) i;
insert into public.profiles (id, full_name, role, is_active) select ('00000000-0000-0000-0000-0000000000b' || to_hex(i))::uuid, ten, vai, mo from (values
  (1, 'kế toán', 'accountant', true), (2, 'bán hàng 1', 'sales', true), (3, 'bán hàng 2', 'sales', true), (4, 'marketing', 'marketing', true), (5, 'trợ lý', 'assistant', true),
  (6, 'trợ lý kế hoạch', 'assistant_plan', true), (7, 'trợ lý kiểm', 'assistant_check', true), (8, 'chủ bị khóa', 'owner', false), (9, 'kế toán bị khóa', 'accountant', false), (10, 'bán hàng bị khóa', 'sales', false)) v(i, ten, vai, mo);
-- Chép một dòng có sẵn, sửa vài cột; mã, mã lần ghi, số đơn thì cấp mới. Mã của bộ số giả là ngẫu nhiên nên dòng được chép mỗi lần mỗi khác.
create function thu.nhan(b text, sua jsonb) returns void language plpgsql as $$
declare r jsonb; cot text; c record; n bigint;
begin
  execute format('select to_jsonb(t) from public.%I t order by t::text limit 1', b) into r; r := coalesce(r, '{}') || sua;
  for c in select column_name k, data_type d from information_schema.columns where table_schema = 'public' and table_name = b and column_name in ('id', 'req_id', 'order_no') and not sua ? column_name loop
    if c.d = 'uuid' then r := r || jsonb_build_object(c.k, gen_random_uuid()); else execute format('select coalesce(max(%I), 0) + 1 from public.%I', c.k, b) into n; r := r || jsonb_build_object(c.k, n); end if; end loop;
  select string_agg(quote_ident(column_name), ', ') into cot from information_schema.columns where table_schema = 'public' and table_name = b and is_generated = 'NEVER' and r ? column_name;
  execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_record(null::public.%I, $1)', b, cot, cot, b) using r;
end $$;
select thu.nhan('customers', '{"id": "a3000000-0000-0000-0000-000000000003", "code": "KH-90003", "name": "Khách giả 3", "phone": "0900000003"}');
update public.customers set owner_id = case when so = 1 then '00000000-0000-0000-0000-0000000000b2'::uuid when so = 2 then '00000000-0000-0000-0000-0000000000b3' else '00000000-0000-0000-0000-00000000000a' end
  from (select id, row_number() over (order by code) as so from public.customers) x where x.id = customers.id;
-- Khách bán hàng bị khóa từng phụ trách: người đó vẫn không được thấy.
select thu.nhan('customers', '{"id": "a4000000-0000-0000-0000-000000000004", "code": "KH-90004", "name": "Khách giả 4", "phone": "0900000004", "owner_id": "00000000-0000-0000-0000-0000000000ba"}');
select count(thu.nhan('contacts', jsonb_build_object('customer_id', id, 'contacted_at', now(), 'created_at', now(), 'task_group', 'buy', 'action', 'response', 'channel', 'zalo', 'customer_said', 'Lời giả'))) from public.customers;
select count(thu.nhan('promises', jsonb_build_object('customer_id', id, 'kind', 'price', 'status', 'open', 'created_at', now(), 'updated_at', now(), 'promised_on', '2026-12-01', 'promised_price', 100000, 'sku', (select min(sku) from public.products)))) from public.customers;
select count(thu.nhan('balance_checks', jsonb_build_object('customer_id', id, 'balance_app', 0, 'result', 'ok', 'created_at', now()))) from public.customers;
select thu.nhan('group_prices', jsonb_build_object('group_code', (select min(code) from public.customer_groups), 'sku', (select min(sku) from public.products), 'price', 100000, 'effective_from', '2026-01-01', 'created_at', now()));
select thu.nhan('cash_checks', '{"week_start": "2026-12-07", "created_at": "2026-12-14T00:00:00Z", "transfer_actual": 0, "cash_actual": 0}');
select count(thu.nhan('monthly_expenses', jsonb_build_object('category_id', id, 'month', '2025-01-01'))) from public.expense_categories;
select count(thu.nhan('orders', jsonb_build_object('customer_id', c.id))) from public.customers c where not exists (select 1 from public.orders o where o.customer_id = c.id);
-- Khoản nợ gắn đúng đơn vừa thêm của khách (mỗi đơn chỉ một khoản nợ đang tính).
select count(thu.nhan(b, jsonb_build_object('customer_id', c.id) || case when b = 'receivables' then jsonb_build_object('order_id', (select o.id from public.orders o where o.customer_id = c.id order by o.order_no limit 1), 'source_kind', 'order', 'shipping_id', null, 'returned_goods_id', null, 'voided_at', null, 'voided_by', null, 'voided_reversal_id', null, 'void_reason', null) else '{}' end)) from unnest('{receivables,payments,credit_releases,delivery_reversals,deposit_uses,refunds,return_shippings,returned_goods}'::text[]) b, public.customers c
  where not xpath_exists('/table/row', query_to_xml(format('select 1 from public.%I where customer_id = %L', b, c.id), true, false, ''));
select count(thu.nhan('order_lines', jsonb_build_object('order_id', o.id))) from (select customer_id, (array_agg(id order by id))[1] as id from public.orders group by 1) o;
select count(thu.nhan('order_adjustments', jsonb_build_object('order_line_id', l.id))) from (select o.customer_id, (array_agg(l.id order by l.id))[1] as id from public.order_lines l join public.orders o on o.id = l.order_id group by 1) l;
select count(thu.nhan('payment_allocations', jsonb_build_object('receivable_id', r.id))) from (select customer_id, (array_agg(id order by id))[1] as id from public.receivables group by 1) r;
reset session_replication_role;
