-- Dữ liệu GIẢ để đo tải lớn (30/12/2026). Chỉ chạy trên cụm PostgreSQL TẠM đã có migrations. psql -v don=30000 -v khach=800 -v ngay=30
-- Mọi việc ghi đi qua chốt của máy chủ, mỗi đơn một giao dịch, rồi mới lùi ngày cho trải đều (30 đơn mỗi ngày). TỈ LỆ LÀ GIẢ ĐỊNH, ghi ở docs/do-tai-lon.md.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false), set_config('do.don', :'don', false), set_config('do.khach', :'khach', false), set_config('do.ngay', :'ngay', false);
create schema tai; create table tai.moc (luc timestamptz primary key, i int);
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('nha_hang', 'Nhà hàng (giả)', 7, 7), ('dai_ly', 'Đại lý (giả)', 14, 14);
insert into public.products (sku, name, base_unit) select 'N-' || i, 'Hàng giả ' || i, 'kg' from generate_series(1, 12) i;
insert into public.product_costs (sku, cost, effective_from) select 'N-' || i, 50000 + i, '2020-01-01' from generate_series(1, 12) i;
insert into public.group_prices (group_code, sku, price, effective_from) select g, 'N-' || i, 100000 + i * 1000, '2020-01-01' from generate_series(1, 12) i, unnest('{nha_hang,dai_ly}'::text[]) g;
-- Thêm một phần ba số khách chưa mua (khách tiềm năng).
insert into public.customers (id, code, name, phone, group_code, owner_id, status, surcharge_bp) select ('a1000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'KH-9' || lpad(i::text, 4, '0'), 'Khách giả ' || i, '0900' || lpad(i::text, 6, '0'),
  case when i % 3 = 0 then 'dai_ly' else 'nha_hang' end, '00000000-0000-0000-0000-00000000000a', 'active', 0 from generate_series(1, :khach * 4 / 3) i;
select count(public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả ' || i, null, private.vn_today(), 1000000, 'Giả')) from generate_series(1, 4) i;
select count(public.hh86_kho_bat(gen_random_uuid(), 'N-' || i, '[{"qty":2000,"cost":50000}]')) from generate_series(1, 12) i;
-- Nạp từng đợt 200 đơn, xen vacuum analyze: chạy một câu dài thì PostgreSQL không cập nhật được thống kê, càng về sau càng chậm giả tạo.
create procedure tai.nap(tu int, den int) language plpgsql as $$
declare i int; n int := current_setting('do.don')::int; kh int := current_setting('do.khach')::int; o uuid; l uuid[]; a uuid; c uuid; k text[]; no bigint; p uuid; loai text;
  ncc uuid[] := array(select id from public.suppliers order by name); chu uuid := '00000000-0000-0000-0000-00000000000a';
begin
  for i in tu .. den loop
    insert into tai.moc values (now(), i);
    o := gen_random_uuid(); l := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
    c := ('a1000000-0000-0000-0000-' || lpad((case when i % 20 = 0 then 1 else 2 + (i * 7) % (kh - 1) end)::text, 12, '0'))::uuid;   -- khách số 1: 5% số đơn
    k := array['N-' || (1 + i % 12), 'N-' || (1 + (i + 5) % 12), 'N-' || (1 + (i + 8) % 12)];
    insert into public.orders (id, customer_id, delivery_on) values (o, c, private.vn_today());
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) select l[j], o, k[j], 1 + (i + j) % 7, 100000 + (1 + (i + j) % 12) * 1000, 'manual' from generate_series(1, 3) j;
    if i % 10 = 0 then insert into public.order_expenses (order_id, kind, amount, note) values (o, 'other', 10000, 'Giả'); end if;
    if i > n - 25 then update public.orders set status = 'confirmed' where id = o;                       -- 25 đơn cuối chờ giao
    elsif i % 5 = 0 then perform public.hh86_kho_giao_thang(gen_random_uuid(), o, jsonb_build_array(jsonb_build_object('line_id', l[1], 'cost', 51000, 'supplier_id', ncc[1 + i % 4])), thu.thay(o), null);
    else update public.orders set status = 'delivered' where id = o; end if;
    if i <= n - 25 then
      if i % 10 = 0 then a := gen_random_uuid(); perform public.hh86_ghi_tra_hang(a, l[2], 1, 'Giả', 'other', 'approved', null);
        insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition) values (o, l[2], a, 1, 'resell'); end if;
      if i % 11 = 0 then insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (l[1], 'entry_fix', k[1], 100000 + (1 + (i + 1) % 12) * 1000, 1, 'Giả', 'approved', case when i % 5 = 0 then 'xuong' end); end if;
      if i % 101 = 0 then perform public.hh86_ghi_huy_giao(gen_random_uuid(), o, 'cancel_order', 'Giả', 'other', 'before_delivery', 'approved', null); end if;
      if i % 2 = 0 then   -- khách trả gộp khoảng 90% số đang nợ
        select coalesce(sum(total_outstanding), 0) * 9 / 10 / 1000 * 1000 into no from public.receivable_balances where customer_id = c;
        if no > 0 then insert into public.payments (customer_id, amount, method, status) values (c, no, case when i % 3 = 0 then 'cash' else 'transfer' end, 'confirmed'); end if;
      end if;
      if i % 50 = 0 then insert into public.payments (customer_id, amount, method, status, is_deposit) values (c, 200000, 'transfer', 'confirmed', true); end if;
      if i % 20 = 7 then insert into public.balance_checks (customer_id, balance_app, result) select c, coalesce(sum(total_outstanding), 0), 'ok' from public.receivable_balances where customer_id = c; end if;
      if i % 12 = 0 then for j in 1 .. 2 loop perform public.hh86_kho_nhap_lo(gen_random_uuid(), 'N-' || (1 + (i / 12 * 2 + j) % 12), 90, 50500, null, null, null, ncc[1 + (i / 12) % 4], true); end loop; end if;
    end if;
    insert into public.contacts (customer_id, task_group, action, channel, response_code, customer_said) values (c, 'buy', 'response', 'zalo', 'b1', 'Lời khách giả, dài vừa phải để giống thật.');
    commit;
  end loop;
end $$;
select x from generate_series(0, :don - 1, 200) i, lateral (values (1, format('call tai.nap(%s, %s)', i + 1, least(i + 200, :don))), (2, case when i % 1000 = 0 then 'vacuum analyze' end)) v(j, x) where x is not null order by i, j \gexec
analyze;
select set_config('request.jwt.claim.sub', '', false);
-- Tự kiểm phải đạt TRƯỚC khi lùi ngày. Lùi ngày xong thì nhật ký không còn khớp ngày trên các dòng, nên không chạy lại tự kiểm sau đó.
do $$ declare k jsonb := public.hh86_tu_kiem(); begin if k ->> 'ket_qua' <> 'dat' then raise exception 'dữ liệu giả không qua tự kiểm: %', k; end if; end $$;
-- Lùi ngày: mọi dòng ghi trong giao dịch của đơn thứ i lùi cùng số ngày, thứ tự trước sau giữ nguyên, tiền không đổi.
set session_replication_role = replica;
do $$
declare b record; n int := current_setting('do.don')::int; m int := current_setting('do.ngay')::int;
begin
  for b in select c.table_name t, string_agg(format('%I = t.%I - x.d%s', c.column_name, c.column_name, case when c.data_type = 'date' then '' else ' * interval ''1 day''' end), ', ') s from information_schema.columns c
    join information_schema.tables g on g.table_schema = 'public' and g.table_name = c.table_name and g.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.data_type in ('date', 'timestamp with time zone') and c.is_generated = 'NEVER' and c.table_name <> 'audit_log'
      and exists (select 1 from information_schema.columns z where z.table_schema = 'public' and z.table_name = c.table_name and z.column_name = 'created_at') group by 1 loop
    execute format('update public.%I t set %s from (select luc, (%s - i) / %s as d from tai.moc) x where t.created_at = x.luc', b.t, b.s, n, m);
  end loop;
  update public.contacts t set contacted_at = t.contacted_at - x.d * interval '1 day' from (select luc, (n - i) / m as d from tai.moc) x where t.contacted_at = x.luc;
end $$;
-- Đơn chủ tự ghi trên app thì máy chủ coi như đã duyệt lãi; ở đây nạp bằng vai quản trị nên phải đặt tay, không thì mọi đơn nằm ở "Chờ duyệt".
update public.orders set profit_approved_at = created_at, profit_approved_by = '00000000-0000-0000-0000-00000000000a' where profit_approved_at is null;
insert into public.monthly_expenses (month, category_id, amount, note) select d::date, c.id, 1000000, 'Giả' from generate_series(date_trunc('month', private.vn_today() - (:don / :ngay)), private.vn_today(), interval '1 month') d, public.expense_categories c;
reset session_replication_role;
vacuum analyze;
