-- HH86 Food — Loại điều chỉnh "Sửa ghi sai" cho đơn đã giao (chủ duyệt 06/12/2026).
--
-- Dùng khi lúc ghi đơn bị sai số lượng, sai sản phẩm, sai đơn giá, hoặc quên ghi một sản phẩm. Ảnh hưởng tới Kho sau này,
-- nên mỗi lần sửa ghi rõ sản phẩm và số lượng.
--   1. order_adjustments.kind thêm 'entry_fix'. Dòng đơn gốc giữ nguyên; app ghi 2 dòng điều chỉnh: "bỏ số cũ" (số lượng âm)
--      và "thêm số đúng" (số lượng dương, có thể khác sản phẩm, khác đơn giá). Sửa chỉ số lượng thì ghi 1 dòng (tăng hoặc giảm).
--      Thêm sản phẩm quên ghi: 1 dòng số lượng dương, gắn vào một dòng của đơn.
--      Quyền như điều chỉnh hiện nay: chủ và kế toán lưu là duyệt ngay, bán hàng lưu thì chờ duyệt. Không giới hạn số ngày.
--      Tháng đã chốt vẫn sửa được (báo cáo hiện "Đã thay đổi sau khi chốt").
--      Chặn: số lượng bằng 0 (HH86_ADJUST_QTY_ZERO); bỏ nhiều hơn số đang có của sản phẩm trong đơn (HH86_ADJUST_TOO_MUCH).
--   2. Giá vốn của sản phẩm đúng (khác sản phẩm của dòng): máy chủ tự ghi vào order_line_costs (chỉ chủ xem), cột mới
--      adjustment_id, theo giá vốn riêng của khách nếu có, không thì giá vốn sản phẩm tại ngày giao. Áp dụng cho "Sửa ghi sai"
--      và "Giao nhầm" ghi từ nay. Dòng điều chỉnh cũ không đổi (vẫn lấy giá vốn hiện tại như trước).
--      Người dùng không tự ghi được dòng giá vốn có adjustment_id.
--   3. private.month_figures dùng giá vốn đó.
-- Không thêm bảng (sao lưu vẫn 26 bảng), không đổi quyền, không sửa dữ liệu cũ.

-- 1. Loại điều chỉnh mới -------------------------------------------------------------------------------------
alter table public.order_adjustments drop constraint order_adjustments_kind_check;
alter table public.order_adjustments add constraint order_adjustments_kind_check
  check (kind in ('short', 'wrong_item', 'return', 'price_change', 'entry_fix'));
comment on column public.order_adjustments.kind is
  'short = giao thiếu, return = trả hàng, wrong_item = giao nhầm, price_change = đổi giá, entry_fix = sửa ghi sai (từ 06/12/2026).';

-- Số lượng còn lại của một sản phẩm trong đơn: dòng đơn (chưa bỏ) + điều chỉnh đã duyệt.
create or replace function private.order_sku_qty(p_order uuid, p_sku text)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select sum(l.qty_ordered) from public.order_lines l
                    where l.order_id = p_order and l.sku = p_sku and l.removed_at is null), 0)
       + coalesce((select sum(a.qty_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                    where l.order_id = p_order and a.sku = p_sku and a.status = 'approved'), 0)
$$;
revoke all on function private.order_sku_qty(uuid, text) from public;
grant execute on function private.order_sku_qty(uuid, text) to authenticated, service_role;

create or replace function private.adjustments_before()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r          text := private.effective_role();
  line_sku   text;
  line_price bigint;
  ord_status text;
  ord_bp     integer;
  ord_id     uuid;
begin
  if tg_op = 'INSERT' then
    select l.sku, l.unit_price, o.status, o.surcharge_bp, o.id
      into line_sku, line_price, ord_status, ord_bp, ord_id
      from public.order_lines l join public.orders o on o.id = l.order_id
     where l.id = new.order_line_id;

    if ord_status <> 'delivered' then
      raise exception 'HH86_ADJUST_ONLY_DELIVERED';
    end if;

    new.sku := coalesce(new.sku, line_sku);
    if new.unit_price is null then
      if new.sku <> line_sku then
        raise exception 'HH86_PRICE_REQUIRED';
      end if;
      new.unit_price := line_price;
    end if;

    if new.kind = 'price_change' then
      if new.goods_change is null then
        raise exception 'HH86_AMOUNT_REQUIRED';
      end if;
      new.qty_change := 0;
    else
      if new.kind = 'entry_fix' then
        if coalesce(new.qty_change, 0) = 0 then
          raise exception 'HH86_ADJUST_QTY_ZERO';
        end if;
        if new.qty_change < 0 and private.order_sku_qty(ord_id, new.sku) + new.qty_change < 0 then
          raise exception 'HH86_ADJUST_TOO_MUCH';
        end if;
      end if;
      new.goods_change := round(new.qty_change * new.unit_price)::bigint;
    end if;
    new.surcharge_change := private.surcharge_of(new.goods_change, ord_bp);

    if r in ('owner', 'accountant', 'system') and new.status = 'approved' then
      new.approved_by := auth.uid();
      new.approved_at := now();
    else
      new.status := 'pending';
      new.approved_by := null;
      new.approved_at := null;
    end if;
    return new;
  end if;

  -- UPDATE: chỉ được duyệt hoặc từ chối một điều chỉnh đang chờ.
  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'approved_by', 'approved_at']) then
    raise exception 'HH86_ADJUSTMENT_LOCKED';
  end if;
  if r not in ('owner', 'accountant', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  -- Duyệt "Sửa ghi sai" của bán hàng: kiểm lại số lượng tại lúc duyệt.
  if new.status = 'approved' and new.kind = 'entry_fix' and new.qty_change < 0 then
    select l.order_id into ord_id from public.order_lines l where l.id = new.order_line_id;
    if private.order_sku_qty(ord_id, new.sku) + new.qty_change < 0 then
      raise exception 'HH86_ADJUST_TOO_MUCH';
    end if;
  end if;
  if new.status <> old.status then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;

-- 2. Giá vốn của sản phẩm đúng ---------------------------------------------------------------------------------
alter table public.order_line_costs add column adjustment_id uuid references public.order_adjustments (id);
comment on column public.order_line_costs.adjustment_id is
  'Có giá trị: giá vốn của sản phẩm trong một dòng điều chỉnh (Sửa ghi sai, Giao nhầm), máy chủ tự ghi. Trống: giá vốn của dòng đơn.';
create index order_line_costs_adjustment_idx on public.order_line_costs (adjustment_id) where adjustment_id is not null;

-- Giá vốn sản phẩm có hiệu lực tại một ngày.
create or replace function private.cost_on(p_sku text, p_day date)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select pc.cost from public.product_costs pc
   where pc.sku = p_sku and pc.effective_from <= p_day
   order by pc.effective_from desc, pc.id desc limit 1
$$;
revoke all on function private.cost_on(text, date) from public;

create or replace function private.order_line_costs_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ln  record;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_COST_LOCKED' using hint = 'Không sửa giá vốn đã ghi. Đổi giá vốn thì ghi thêm lần mới.';
  end if;
  -- Giá vốn của dòng điều chỉnh: chỉ máy chủ ghi (trong hàm của hệ thống), giữ nguyên sản phẩm của dòng điều chỉnh.
  if new.adjustment_id is not null then
    if current_user in ('anon', 'authenticated') then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    select a.sku into new.sku from public.order_adjustments a where a.id = new.adjustment_id;
    new.note := nullif(btrim(new.note), '');
    return new;
  end if;
  select l.sku, l.removed_at, o.status into ln
    from public.order_lines l join public.orders o on o.id = l.order_id where l.id = new.order_line_id;
  new.sku := ln.sku;
  new.note := nullif(btrim(new.note), '');
  -- Máy chủ tự chép (trong hàm của hệ thống) hoặc quản trị cơ sở dữ liệu: giữ nguyên nguồn và loại đã ghi.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  -- Chủ ghi từ app.
  if ln.removed_at is not null then
    raise exception 'HH86_LINE_REMOVED';
  end if;
  if ln.status = 'cancelled' then
    raise exception 'HH86_ORDER_LOCKED';
  end if;
  if ln.status = 'delivered' then
    if new.note is null then
      raise exception 'HH86_NOTE_REQUIRED' using hint = 'Đơn đã giao: chỉnh giá vốn phải ghi lý do.';
    end if;
    new.kind := 'adjustment';
  else
    new.kind := 'change';
  end if;
  new.source := case when new.unit_cost = private.current_cost(new.sku) then 'product' else 'owner' end;
  return new;
end $$;

create or replace function private.adjustments_auto_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid   uuid;
  lsku  text;
  dday  date;
  m     record;
  pc    bigint;
begin
  if new.kind not in ('entry_fix', 'wrong_item') or new.qty_change <= 0 then
    return null;
  end if;
  select o.customer_id, l.sku, coalesce(o.delivery_on, (o.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date)
    into cid, lsku, dday
    from public.order_lines l join public.orders o on o.id = l.order_id where l.id = new.order_line_id;
  -- Cùng sản phẩm với dòng: dùng giá vốn của dòng (không ghi thêm).
  if new.sku = lsku then
    return null;
  end if;
  select * into m from private.remembered_cost(cid, new.sku);
  if m.unit_cost is not null then
    insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, note, adjustment_id)
    values (new.order_line_id, new.sku, m.unit_cost, 'customer', 'initial', m.note, new.id);
    return null;
  end if;
  pc := private.cost_on(new.sku, coalesce(dday, (now() at time zone 'Asia/Ho_Chi_Minh')::date));
  if pc is not null then
    insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, adjustment_id)
    values (new.order_line_id, new.sku, pc, 'product', 'initial', new.id);
  end if;
  -- Sản phẩm chưa có giá vốn: không ghi gì, báo cáo hiện "thiếu giá vốn".
  return null;
end $$;

create trigger y_auto_cost after insert on public.order_adjustments
  for each row execute function private.adjustments_auto_cost();

-- 3. Số liệu tháng dùng giá vốn của dòng điều chỉnh ------------------------------------------------------------
create or replace function private.month_figures(p_month date)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
  r json;
begin
  with ord as (
    select o.id, o.order_no, o.customer_id, o.goods_total, coalesce(o.shipping_cost, 0) as ship, o.profit_approved_at
      from public.orders o
     where o.status = 'delivered' and private.order_month(o.delivered_at, o.delivery_on) = m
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
  ), tot as (
    select count(*)::int as orders_count,
           coalesce(sum(revenue), 0)::bigint as revenue,
           coalesce(sum(expenses), 0)::bigint as expenses,
           count(*) filter (where profit_approved_at is null)::int as unapproved
      from per_order
  ), costs as (
    select count(*) filter (where cost is null)::int as missing,
           coalesce(sum(floor(qty * cost + 0.5)) filter (where cost is not null), 0)::bigint as cost
      from items
  ), gen as (
    select coalesce(sum(e.amount), 0)::bigint as general,
           coalesce(sum(e.amount) filter (where c.is_salary), 0)::bigint as salary
      from public.monthly_expenses e join public.expense_categories c on c.id = e.category_id
     where e.month = m
  )
  select json_build_object(
    'month', m,
    'orders_count', tot.orders_count,
    'revenue', tot.revenue,
    'cost', case when costs.missing = 0 then costs.cost end,
    'gross', case when costs.missing = 0 then tot.revenue - costs.cost end,
    'order_expenses', tot.expenses,
    'profit_after', case when costs.missing = 0 then tot.revenue - costs.cost - tot.expenses end,
    'general_expenses', gen.general,
    'salary_total', gen.salary,
    'net', case when costs.missing = 0 then tot.revenue - costs.cost - tot.expenses - gen.general end,
    'missing_cost_lines', costs.missing,
    'unapproved_orders', tot.unapproved,
    'missing_list', (select coalesce(json_agg(json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name,
                        'adjustment', i.adj_id is not null) order by o.order_no, p.name), '[]'::json)
                       from items i join ord o on o.id = i.order_id join public.customers cu on cu.id = o.customer_id
                       join public.products p on p.sku = i.sku where i.cost is null),
    'unapproved_list', (select coalesce(json_agg(json_build_object('order_no', po.order_no, 'customer', cu.name) order by po.order_no), '[]'::json)
                          from per_order po join public.customers cu on cu.id = po.customer_id where po.profit_approved_at is null))
    into r
    from tot, costs, gen;
  return r;
end $$;
