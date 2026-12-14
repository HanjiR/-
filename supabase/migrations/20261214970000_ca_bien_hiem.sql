-- Ca biên hiếm Codex báo ở bản 835e392 (sửa 14/12/2026). Chỉ sửa hàm, không đổi bảng, không đổi quyền.
--  1. Đơn chiết khấu 100% có hàng hỏng khách chịu, hủy đơn: phần khách chịu bằng 0 nên không có khoản nợ riêng, và giá vốn
--     hàng hỏng mất khỏi lãi tháng. Nay giá vốn vẫn tính (tiền hàng 0). Bỏ dòng đó sau khi hủy cũng làm được.
--  3. Bỏ một dòng khách chịu rồi hủy đơn: khoản nợ riêng tính lại theo công thức cộng dồn, không lệch 1 đồng.

CREATE OR REPLACE FUNCTION private.month_figures(p_month date)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m date := date_trunc('month', p_month)::date;
  r json;
begin
  with ord as (
    select o.id, o.order_no, o.customer_id, o.goods_total, coalesce(o.shipping_cost, 0) as ship, o.profit_approved_at
      from public.orders o
     where o.status = 'delivered' and private.order_month(o.delivered_at, o.delivery_on) = m
  ), cancelled as (
    select o.id, coalesce(o.shipping_cost, 0) as ship
      from public.orders o
     where o.status = 'cancelled'
       and date_trunc('month', (coalesce(o.cancelled_at,
             (select max(d.decided_at) from public.delivery_reversals d
               where d.order_id = o.id and d.kind = 'cancel_order' and d.status = 'approved'))
             at time zone 'Asia/Ho_Chi_Minh'))::date = m
  ), lines as (
    select l.id, l.order_id, l.sku, l.qty_ordered as qty,
           (select c.unit_cost from public.order_line_costs c
             where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as cost
      from public.order_lines l join ord on ord.id = l.order_id
     where l.removed_at is null
  ), adj as (
    select a.id, l.order_id, a.goods_change, a.qty_change as qty, a.sku,
           case when ln.id is not null and a.sku = ln.sku then ln.cost
                else coalesce((select c.unit_cost from public.order_line_costs c where c.adjustment_id = a.id order by c.id desc limit 1),
                              private.current_cost(a.sku)) end as cost
      from public.order_adjustments a
      join public.order_lines l on l.id = a.order_line_id
      join ord on ord.id = l.order_id
      left join lines ln on ln.id = a.order_line_id
     where a.status = 'approved'
  ), items as (
    select order_id, sku, qty, cost, null::uuid as adj_id from lines
    union all
    select order_id, sku, qty, cost, id from adj where qty <> 0
  ), per_order as (
    select ord.id, ord.order_no, ord.customer_id, ord.profit_approved_at,
           ord.goods_total + coalesce((select sum(a.goods_change) from adj a where a.order_id = ord.id), 0) as revenue,
           ord.ship + coalesce((select sum(e.amount) from public.order_expenses e where e.order_id = ord.id), 0) as expenses
      from ord
  ), canc as (
    select count(*)::int as cnt,
           coalesce(sum(c.ship), 0)::bigint as lost_ship,
           coalesce(sum((select sum(e.amount) from public.order_expenses e where e.order_id = c.id)), 0)::bigint as other
      from cancelled c
  ), rs as (
    select coalesce(sum(s.amount), 0)::bigint as shipping,
           coalesce(sum(s.amount) filter (where s.payer_case = 'shop_billed'), 0)::bigint as fee
      from public.return_shippings s
     where s.voided_at is null and s.amount is not null and date_trunc('month', s.recorded_on)::date = m
  ), und as (
    -- Cước chiều đi của lần giao bị "Đưa về chưa giao" (soát chéo mục 15): theo ngày duyệt.
    select count(*)::int as cnt, coalesce(sum(d.old_shipping_cost), 0)::bigint as ship
      from public.delivery_reversals d
     where d.kind = 'undo_delivery' and d.status = 'approved' and coalesce(d.old_shipping_cost, 0) > 0
       and date_trunc('month', d.decided_at at time zone 'Asia/Ho_Chi_Minh')::date = m
  ), rgd as (
    -- Hàng hoàn hỏng: theo ngày ghi; mỗi dòng làm tròn như giá vốn dòng đơn.
    select g.id, g.order_id, g.sku, g.qty, g.unit_cost
      from public.returned_goods g
     where g.voided_at is null and g.condition = 'discard' and g.payer = 'shop' and date_trunc('month', g.recorded_on)::date = m
  ), dmg as (
    -- Tiền hàng hỏng khách chịu của đơn hủy / Hủy việc giao: tiền hàng của khoản nợ damage, giá vốn chụp lại.
    -- Ca biên (14/12/2026): đơn đã hủy mà phần khách chịu bằng 0 (chiết khấu 100%) thì không có khoản nợ,
    -- nhưng giá vốn hàng hỏng vẫn tính (tiền hàng 0).
    select g.id, g.order_id, g.sku, g.qty, g.unit_cost, coalesce(rv.goods_amount, 0) as goods_amount
      from public.returned_goods g
      join public.orders od on od.id = g.order_id
      left join public.receivables rv on rv.returned_goods_id = g.id and rv.voided_at is null
     where g.voided_at is null and date_trunc('month', g.recorded_on)::date = m
       and (rv.id is not null
            or (od.status = 'cancelled' and g.condition = 'discard' and g.payer = 'customer' and g.charge_adjustment_id is not null))
  ), rg as (
    select coalesce((select sum(floor(qty * unit_cost + 0.5)) from rgd where unit_cost is not null), 0)::bigint as discard,
           coalesce((select sum(goods_amount) from dmg), 0)::bigint as dmg_rev,
           coalesce((select sum(floor(qty * unit_cost + 0.5)) from dmg where unit_cost is not null), 0)::bigint as dmg_cost,
           ((select count(*) from rgd where unit_cost is null) + (select count(*) from dmg where unit_cost is null))::int as missing
  ), tot as (
    select count(*)::int as orders_count,
           (coalesce(sum(revenue), 0) + (select dmg_rev from rg))::bigint as revenue,
           coalesce(sum(expenses), 0)::bigint as expenses,
           count(*) filter (where profit_approved_at is null)::int as unapproved
      from per_order
  ), costs as (
    select (count(*) filter (where cost is null) + (select missing from rg))::int as missing,
           (coalesce(sum(floor(qty * cost + 0.5)) filter (where cost is not null), 0) + (select dmg_cost from rg))::bigint as cost
      from items
  ), gen as (
    select coalesce(sum(e.amount), 0)::bigint as general,
           coalesce(sum(e.amount) filter (where c.is_salary), 0)::bigint as salary
      from public.monthly_expenses e join public.expense_categories c on c.id = e.category_id
     where e.month = m
  ), x as (
    select tot.expenses + canc.lost_ship + canc.other + rs.shipping + und.ship as all_expenses, rs.fee, rg.discard from tot, canc, rs, rg, und
  )
  select json_build_object(
    'month', m,
    'orders_count', tot.orders_count,
    'revenue', tot.revenue,
    'ship_fee_income', rs.fee,
    'cost', case when costs.missing = 0 then costs.cost end,
    'gross', case when costs.missing = 0 then tot.revenue - costs.cost end,
    'order_expenses', x.all_expenses,
    'delivered_expenses', tot.expenses,
    'cancelled_orders', canc.cnt,
    'cancelled_lost_ship', canc.lost_ship,
    'cancelled_other_expenses', canc.other,
    'return_shipping', rs.shipping,
    'undone_lost_ship', (select ship from und),
    'returned_discard', x.discard,
    'damage_revenue', (select dmg_rev from rg),
    'damage_cost', (select dmg_cost from rg),
    'profit_after', case when costs.missing = 0 then tot.revenue + x.fee - costs.cost - x.all_expenses - x.discard end,
    'general_expenses', gen.general,
    'salary_total', gen.salary,
    'net', case when costs.missing = 0 then tot.revenue + x.fee - costs.cost - x.all_expenses - x.discard - gen.general end,
    'missing_cost_lines', costs.missing,
    'unapproved_orders', tot.unapproved,
    'missing_list', (select coalesce(json_agg(z.j order by z.order_no, z.product), '[]'::json) from (
                       select o.order_no, p.name as product,
                              json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name, 'adjustment', i.adj_id is not null) as j
                         from items i join ord o on o.id = i.order_id join public.customers cu on cu.id = o.customer_id
                         join public.products p on p.sku = i.sku where i.cost is null
                       union all
                       select o.order_no, p.name,
                              json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name, 'adjustment', false, 'returned', true)
                         from rgd g join public.orders o on o.id = g.order_id join public.customers cu on cu.id = o.customer_id
                         join public.products p on p.sku = g.sku where g.unit_cost is null
                       union all
                       select o.order_no, p.name,
                              json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name, 'adjustment', false, 'returned', true)
                         from dmg g join public.orders o on o.id = g.order_id join public.customers cu on cu.id = o.customer_id
                         join public.products p on p.sku = g.sku where g.unit_cost is null) z),
    'unapproved_list', (select coalesce(json_agg(json_build_object('order_no', po.order_no, 'customer', cu.name) order by po.order_no), '[]'::json)
                          from per_order po join public.customers cu on cu.id = po.customer_id where po.profit_approved_at is null))
    into r
    from tot, costs, gen, canc, rs, x;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION private.returned_goods_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  l        record;
  o        record;
  pay_days integer;
  goods    bigint;
  rid      uuid;
begin
  if tg_op = 'INSERT' then
    if new.condition = 'discard' and new.payer = 'customer' and new.adjustment_id is null then
      select * into l from public.order_lines where id = new.order_line_id;
      select * into o from public.orders where id = new.order_id;
      select coalesce(c.pay_days, g.default_pay_days, 0) into pay_days
        from public.customers c join public.customer_groups g on g.code = c.group_code where c.id = new.customer_id;
      goods := round(new.qty * l.unit_price)::bigint;
      insert into public.receivables
        (customer_id, source_kind, order_id, returned_goods_id, goods_amount, surcharge_amount, arisen_on, due_on)
      values
        (new.customer_id, 'damage', new.order_id, new.id, goods, private.surcharge_of(goods, o.surcharge_bp),
         new.recorded_on, new.recorded_on + coalesce(pay_days, 0));
    end if;
    return null;
  end if;
  if new.voided_at is not null and old.voided_at is null and new.payer = 'customer' then
    -- Soát chéo mục 8a: đơn đã hủy thì phần khách chịu nằm ở khoản nợ hàng hỏng riêng: bỏ khoản đó (nhánh dưới).
    -- Ca biên (14/12/2026): đơn đã hủy thì không ghi điều chỉnh vào đơn (đơn hủy không điều chỉnh được); chỉ bỏ khoản nợ riêng nếu có.
    if new.charge_adjustment_id is not null
       and (select od.status from public.orders od where od.id = new.order_id) <> 'cancelled'
       and not exists (select 1 from public.receivables rv where rv.returned_goods_id = new.id and rv.voided_at is null) then
      perform private.rg_bears_adjustment(new.adjustment_id, new.qty, new.void_reason);
    else
      select rv.id into rid from public.receivables rv where rv.returned_goods_id = new.id and rv.voided_at is null;
      if rid is not null then
        select * into o from public.orders where id = new.order_id;
        perform set_config('hh86.rg', new.id::text, true);
        update public.receivables set voided_at = now(), voided_by = auth.uid() where id = rid;
        perform private.release_overpaid(rid, 'damage', null, left(format('Đơn #%s: bỏ dòng hàng hỏng khách chịu: %s', o.order_no, new.void_reason), 500));
        perform set_config('hh86.rg', '', true);
      end if;
    end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.delivery_reversals_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o      record;
  src    record;
  rgr    public.returned_goods;
  sq     numeric;
  sg     bigint;
  cum    numeric;
  prev_g bigint;
  cur_g  bigint;
begin
  if new.status <> 'approved' or (tg_op = 'UPDATE' and old.status = 'approved') then
    return null;
  end if;
  perform set_config('hh86.reversal', new.id::text, true);
  select * into o from public.orders where id = new.order_id;
  if new.receivable_id is not null then
    update public.receivables set voided_at = now(), voided_by = auth.uid(), voided_reversal_id = new.id
     where id = new.receivable_id;
    perform private.release_overpaid(new.receivable_id, 'cancel', null, format('Đơn #%s: %s', o.order_no, new.reason));
  end if;
  if new.kind = 'undo_delivery' then
    -- Soát chéo mục 15: cước chiều đi đã chụp vào yêu cầu; để trống trên đơn cho lần giao lại ghi cước mới.
    update public.orders set status = 'confirmed', shipping_cost = null where id = new.order_id;
    update public.order_lines set delivery_status = 'pending', qty_delivered = 0
     where order_id = new.order_id and delivery_status <> 'pending';
  else
    update public.orders
       set status = 'cancelled', cancel_reason = left(new.reason, 500),
           cancel_reason_code = new.reason_code, cancel_kind = new.cancel_kind
     where id = new.order_id;
    -- Soát chéo mục 8a: hàng hỏng khách chịu (ghi qua lần trả hàng) nằm trong khoản nợ của đơn vừa bỏ;
    -- giữ lại thành khoản nợ "hàng hỏng" riêng, ngày phát sinh như cũ.
    -- Ca biên (14/12/2026): số tiền tính lại theo cùng công thức cộng dồn của lần trả (như private.bears_goods) trên các dòng
    -- còn hiệu lực, theo thứ tự ghi; phần làm tròn dư rơi vào dòng sau. Tổng các khoản nợ riêng = đúng số khách đang chịu
    -- trong đơn (bỏ một dòng giữa chừng cũng không lệch 1 đồng). Phần bằng 0 (chiết khấu 100%) thì không tạo khoản nợ.
    for src in
      select distinct g.adjustment_id as id from public.returned_goods g
       where g.order_id = new.order_id and g.voided_at is null and g.charge_adjustment_id is not null and g.adjustment_id is not null
    loop
      select a.qty_change, a.goods_change into sq, sg from public.order_adjustments a where a.id = src.id;
      cum := 0; prev_g := 0;
      for rgr in
        select rg.* from public.returned_goods rg
         where rg.adjustment_id = src.id and rg.voided_at is null and rg.charge_adjustment_id is not null
         order by rg.created_at, rg.id
      loop
        cum := cum + rgr.qty;
        cur_g := round(sg::numeric * cum / sq)::bigint;
        if cur_g - prev_g > 0
           and not exists (select 1 from public.receivables rv where rv.returned_goods_id = rgr.id and rv.voided_at is null) then
          insert into public.receivables (customer_id, source_kind, order_id, returned_goods_id, goods_amount, surcharge_amount, arisen_on, due_on)
          values (rgr.customer_id, 'damage', rgr.order_id, rgr.id, cur_g - prev_g,
                  private.surcharge_of(cur_g, o.surcharge_bp) - private.surcharge_of(prev_g, o.surcharge_bp), rgr.recorded_on,
                  rgr.recorded_on + coalesce((select coalesce(c.pay_days, cg.default_pay_days, 0) from public.customers c
                                              join public.customer_groups cg on cg.code = c.group_code where c.id = rgr.customer_id), 0));
        end if;
        prev_g := cur_g;
      end loop;
    end loop;
    perform private.apply_customer_credit(o.customer_id);
  end if;
  perform set_config('hh86.reversal', '', true);
  return null;
end $function$;
