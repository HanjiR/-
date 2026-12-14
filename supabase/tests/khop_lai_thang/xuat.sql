\t on
\pset format unaligned
-- Dữ liệu như app tải về (vai chủ) và số liệu tháng của máy chủ, cho so_sanh.cjs.
select json_build_object(
 'settings',(select row_to_json(s) from public.settings s where id=1),
 'groups',(select coalesce(json_agg(x),'[]') from public.customer_groups x),
 'products',(select coalesce(json_agg(x),'[]') from public.products x),
 'groupPrices',(select coalesce(json_agg(x),'[]') from public.group_prices x),
 'customers',(select coalesce(json_agg(x),'[]') from public.customers x),
 'promises','[]'::json,
 'orders',(select coalesce(json_agg(x),'[]') from public.orders x),
 'lines',(select coalesce(json_agg(x),'[]') from public.order_lines x),
 'balances',(select coalesce(json_agg(x),'[]') from public.receivable_balances x),
 'profiles',(select coalesce(json_agg(x),'[]') from public.profiles x),
 'payments',(select coalesce(json_agg(x),'[]') from public.payments x),
 'allocations',(select coalesce(json_agg(x),'[]') from public.payment_allocations x),
 'credits','[]'::json,
 'adjustments',(select coalesce(json_agg(x),'[]') from public.order_adjustments x),
 'releases',(select coalesce(json_agg(x),'[]') from public.credit_releases x),
 'reversals',(select coalesce(json_agg(x),'[]') from public.delivery_reversals x),
 'refunds',(select coalesce(json_agg(x),'[]') from public.refunds x),
 'productCosts',(select coalesce(json_agg(x),'[]') from public.product_costs x),
 'lineCosts',(select coalesce(json_agg(x),'[]') from public.order_line_costs x),
 'expenses',(select coalesce(json_agg(x),'[]') from public.order_expenses x),
 'shippings',(select coalesce(json_agg(x),'[]') from public.return_shippings x),
 'feeLinks',(select coalesce(json_agg(json_build_object('id',id,'shipping_id',shipping_id)),'[]') from public.receivables where source_kind='fee'),
 'returned',(select coalesce(json_agg(x),'[]') from public.returned_goods x),
 'damageLinks',(select coalesce(json_agg(json_build_object('id',id,'returned_goods_id',returned_goods_id)),'[]') from public.receivables where source_kind='damage'),
 'rgCosts',(select coalesce(json_object_agg(id, unit_cost),'{}') from public.returned_goods),
 'months',(select json_agg(json_build_object('m',to_char(m,'YYYY-MM'),'f',private.month_figures(m::date)))
             from generate_series(date_trunc('month', current_date) - interval '1 month', date_trunc('month', current_date), interval '1 month') m)
);
