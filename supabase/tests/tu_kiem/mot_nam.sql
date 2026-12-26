-- Đo thời gian hàm tự kiểm trên dữ liệu giả cỡ một năm (25/12/2026): khoảng 11.000 đơn (30 đơn mỗi ngày), 3 dòng mỗi đơn, có kho, NCC, trả hàng, đếm kho hằng tuần.
-- Chỉ chạy trên cơ sở dữ liệu TẠM đã có migrations và du_lieu.sql: psql -d <tạm> -v so=11000 -f mot_nam.sql. Mọi việc ghi qua máy chủ, mỗi đơn một giao dịch.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false), set_config('hh86.so', :'so', false);
insert into public.products (sku, name, base_unit) select 'N-' || i, 'Hàng giả ' || i, 'kg' from generate_series(1, 12) i;
insert into public.product_costs (sku, cost, effective_from) select 'N-' || i, 50000 + i, '2026-01-01' from generate_series(1, 12) i;
insert into public.customers (id, code, name, group_code) select ('a1000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'KH-9' || lpad(i::text, 4, '0'), 'Khách giả ' || i, 't_rest' from generate_series(1, 150) i;
select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng năm ' || i, null, private.vn_today(), 1000000, 'Giả') from generate_series(1, 4) i;
select public.hh86_kho_bat(gen_random_uuid(), 'N-' || i, '[{"qty":300,"cost":50000}]') from generate_series(1, 12) i;
do $$
declare i int; o uuid; l uuid[]; a uuid; k text[]; ncc uuid[] := array(select id from public.suppliers where name like 'Xưởng năm %' order by name);
begin
  for i in 1 .. current_setting('hh86.so')::int loop
    o := gen_random_uuid(); l := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
    k := array['N-' || (1 + i % 12), 'N-' || (1 + (i + 5) % 12), 'N-' || (1 + (i + 8) % 12)];
    insert into public.orders (id, customer_id, delivery_on) values (o, ('a1000000-0000-0000-0000-' || lpad((1 + i % 150)::text, 12, '0'))::uuid, private.vn_today());
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) select l[j], o, k[j], 1 + (i + j) % 7, 100000 + j, 'manual' from generate_series(1, 3) j;
    if i % 5 = 0 then
      perform public.hh86_kho_giao_thang(gen_random_uuid(), o, jsonb_build_array(jsonb_build_object('line_id', l[1], 'cost', 51000, 'supplier_id', ncc[1 + i % 4])), thu.thay(o), null);
    else
      update public.orders set status = 'delivered' where id = o;
    end if;
    if i % 10 = 0 then
      a := gen_random_uuid(); perform public.hh86_ghi_tra_hang(a, l[2], 1, 'Giả', 'other', 'approved', null);
      insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition) values (o, l[2], a, 1, 'resell');
    end if;
    if i % 9 = 0 then insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (l[1], 'entry_fix', k[1], 100001, 1, 'Giả', 'approved', case when i % 5 = 0 then 'xuong' end); end if;
    if i % 12 = 0 then for j in 1 .. 2 loop perform public.hh86_kho_nhap_lo(gen_random_uuid(), 'N-' || (1 + (i / 12 * 2 + j) % 12), 70, 50500, null, null, null, ncc[1 + (i / 12) % 4], true); end loop; end if;
    if i % 210 = 0 then perform public.hh86_kho_kiem_dem(gen_random_uuid(), (select jsonb_agg(jsonb_build_object('sku', t.sku, 'counted', greatest(t.ton, 0), 'seen', t.ton)) from public.hh86_kho_ton() t where t.sku like 'N-%')); end if;
    if i % 300 = 0 then perform public.hh86_ghi_huy_giao(gen_random_uuid(), o, 'cancel_order', 'Giả', 'other', 'before_delivery', 'approved', null); end if;
    commit;
  end loop;
end $$;
analyze;
select set_config('request.jwt.claim.sub', '', false);
select (select count(*) from public.orders) as don, (select count(*) from public.stock_moves) as bien_dong, (select count(*) from public.stock_lots) as lo, (select count(*) from public.supplier_moves) as so_ncc,
       (select count(*) from public.audit_log) as nhat_ky;
\timing on
select public.hh86_tu_kiem();
select public.hh86_tu_kiem();
