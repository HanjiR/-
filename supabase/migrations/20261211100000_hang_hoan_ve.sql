-- HH86 Food — Bước 3b Phần 1: "Hàng hoàn về" (chủ duyệt 11/12/2026).
--
-- Không xóa dòng nào, không sửa dữ liệu cũ.
--   1. Bảng mới public.returned_goods ("Hàng hoàn về"): mỗi dòng là một sản phẩm của đơn, số lượng nhận lại và tình trạng
--        resell  = Bán lại được: lãi không đổi (như trước nay: giá vốn phần trả đã được trừ khỏi lãi đơn);
--        discard = Hỏng, bỏ đi: số lượng × giá vốn đã ghi của dòng đơn (chụp lại lúc ghi) thành dòng "Hàng hoàn hỏng"
--                  trong lãi tháng, theo ngày ghi (giờ Việt Nam). Công nợ của khách không đổi.
--      Một sản phẩm tách được nhiều dòng (ví dụ 3 kg bán lại được, 2 kg bỏ đi). Ghi chú dùng để ghi nguyên nhân.
--      Nguồn của dòng (đúng một):
--        adjustment_id: lần trả hàng đã duyệt;
--        reversal_id:   lần Hủy việc giao đã duyệt (hủy cả đơn, hoặc "Đưa về chưa giao" khi hàng về bị hỏng);
--        cả hai trống:  đơn đã hủy loại "giao không thành" (hủy thẳng, không qua Hủy việc giao).
--      Không ghi quá số lượng của nguồn (tính cả các dòng đã ghi, trừ dòng đã bỏ).
--      Chỉ chủ ghi. Không sửa, không xóa; ghi sai thì chủ "Bỏ dòng" có lý do.
--      Bảng này thay cho cột "nhập lại kho" đã bàn trước: dòng "Bán lại được" (chưa bỏ) là nguồn nhập lại kho khi làm kho
--      sau này (có sản phẩm, đơn vị, số lượng, ngày ghi, khóa riêng id để nối).
--   2. Quyền xem: chủ, kế toán xem hết; bán hàng xem dòng của khách mình phụ trách; marketing không xem.
--      Giá vốn chụp lại (unit_cost) chỉ chủ và kế toán đọc được, qua hàm public.hh86_gia_von_hang_hoan(); người dùng app
--      không đọc thẳng được cột này.
--   3. Lãi tháng (private.month_figures): thêm "returned_discard" (Hàng hoàn hỏng), trừ vào lãi sau chi phí và lãi ròng.
--      Dòng hỏng mà dòng đơn chưa có giá vốn: tính là thiếu giá vốn (lãi N/A, có trong danh sách thiếu).
--   4. Nhãn "Chưa ghi hàng về" chỉ cho các lần trả hoặc hủy từ lúc áp dụng file này: public.hh86_hang_hoan_tu() trả về mốc đó.
--   5. Sao lưu: 31 bảng.

-- 1. Bảng --------------------------------------------------------------------------------------------------------
create table public.returned_goods (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id),
  customer_id    uuid not null references public.customers (id),
  order_line_id  uuid not null references public.order_lines (id),
  adjustment_id  uuid references public.order_adjustments (id),
  reversal_id    uuid references public.delivery_reversals (id),
  sku            text not null references public.products (sku),
  unit           text not null,
  qty            numeric(12, 3) not null check (qty > 0),
  condition      text not null check (condition in ('resell', 'discard')),
  unit_cost      bigint check (unit_cost >= 0),
  recorded_on    date not null default private.vn_today(),
  note           text check (length(note) <= 500),
  voided_at      timestamptz,
  voided_by      uuid,
  void_reason    text check (length(void_reason) <= 500),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  check (num_nonnulls(adjustment_id, reversal_id) <= 1),
  check ((voided_at is null) = (void_reason is null))
);
comment on table public.returned_goods is
  'Hàng hoàn về (11/12/2026). Mỗi dòng: một sản phẩm của đơn, số lượng nhận lại, tình trạng resell (Bán lại được) hoặc '
  'discard (Hỏng, bỏ đi: số lượng × giá vốn chụp lại thành "Hàng hoàn hỏng" trong lãi tháng theo ngày ghi). '
  'Nguồn: lần trả hàng (adjustment_id), lần Hủy việc giao (reversal_id), hoặc đơn hủy "giao không thành" (cả hai trống). '
  'Chỉ chủ ghi; không sửa, không xóa; ghi sai thì "Bỏ dòng" có lý do. Dòng resell chưa bỏ là nguồn nhập lại kho sau này.';
comment on column public.returned_goods.unit_cost is 'Giá vốn đã ghi của dòng đơn, máy chủ chụp lại lúc ghi. Chỉ chủ và kế toán đọc (qua hh86_gia_von_hang_hoan).';
comment on column public.returned_goods.recorded_on is 'Ngày ghi (giờ Việt Nam), máy chủ ghi. Lãi tháng tính theo ngày này.';
comment on column public.returned_goods.note is 'Nguyên nhân (ví dụ lỗi nhà sản xuất). Không bắt buộc.';
create index returned_goods_order_idx on public.returned_goods (order_id);
create index returned_goods_customer_idx on public.returned_goods (customer_id);
create index returned_goods_line_idx on public.returned_goods (order_line_id);
create index returned_goods_adjustment_idx on public.returned_goods (adjustment_id);
create index returned_goods_reversal_idx on public.returned_goods (reversal_id);
create index returned_goods_recorded_idx on public.returned_goods (recorded_on);
create index returned_goods_created_by_idx on public.returned_goods (created_by);
create index returned_goods_sku_idx on public.returned_goods (sku);

-- Quy tắc ---------------------------------------------------------------------------------------------------------
create or replace function private.returned_goods_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r      text := private.effective_role();
  o      record;
  l      record;
  a      record;
  d      record;
  cap    numeric;
  used   numeric;
begin
  if tg_op = 'INSERT' then
    if r not in ('owner', 'system') then
      raise exception 'HH86_RG_OWNER_ONLY';
    end if;
    select * into o from public.orders where id = new.order_id;
    if o.id is null then
      raise exception 'HH86_RG_BAD_SOURCE';
    end if;
    if new.adjustment_id is not null then
      -- Lần trả hàng đã duyệt của đơn này; dòng đơn lấy theo lần trả.
      select adj.* into a from public.order_adjustments adj join public.order_lines ln on ln.id = adj.order_line_id
       where adj.id = new.adjustment_id and ln.order_id = new.order_id;
      if a.id is null or a.kind <> 'return' or a.status <> 'approved' then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
      if new.order_line_id is not null and new.order_line_id <> a.order_line_id then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
      new.order_line_id := a.order_line_id;
      cap := abs(a.qty_change);
    elsif new.reversal_id is not null then
      -- Lần Hủy việc giao đã duyệt của đơn này (hủy cả đơn hoặc Đưa về chưa giao).
      select * into d from public.delivery_reversals where id = new.reversal_id and order_id = new.order_id;
      if d.id is null or d.status <> 'approved' then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
    else
      -- Đơn hủy "giao không thành" thẳng (không qua Hủy việc giao).
      if o.status <> 'cancelled' or o.cancel_kind is distinct from 'failed_delivery'
         or exists (select 1 from public.delivery_reversals x
                     where x.order_id = o.id and x.kind = 'cancel_order' and x.status = 'approved') then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
    end if;
    select * into l from public.order_lines where id = new.order_line_id and order_id = new.order_id;
    if l.id is null or (new.adjustment_id is null and l.removed_at is not null) then
      raise exception 'HH86_RG_BAD_LINE';
    end if;
    if cap is null then
      cap := l.qty_ordered;
    end if;
    if coalesce(new.qty, 0) <= 0 then
      raise exception 'HH86_RG_QTY_REQUIRED';
    end if;
    -- Không ghi quá số lượng của nguồn (cộng các dòng chưa bỏ của cùng nguồn, cùng dòng đơn).
    select coalesce(sum(g.qty), 0) into used from public.returned_goods g
     where g.order_line_id = new.order_line_id and g.voided_at is null
       and g.adjustment_id is not distinct from new.adjustment_id
       and g.reversal_id is not distinct from new.reversal_id;
    if used + new.qty > cap then
      raise exception 'HH86_RG_QTY_TOO_MUCH';
    end if;
    new.customer_id := o.customer_id;
    new.sku := l.sku;
    new.unit := l.unit;
    -- Giá vốn đã ghi của dòng đơn (bản mới nhất, đúng sản phẩm của dòng), chụp lại lúc ghi.
    new.unit_cost := (select c.unit_cost from public.order_line_costs c
                       where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null
                       order by c.id desc limit 1);
    new.note := nullif(btrim(new.note), '');
    new.recorded_on := private.vn_today();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    return new;
  end if;

  -- UPDATE: chỉ "Bỏ dòng" một lần, có lý do.
  if old.voided_at is not null
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'void_reason']) then
    raise exception 'HH86_RG_LOCKED';
  end if;
  if r not in ('owner', 'system') then
    raise exception 'HH86_RG_OWNER_ONLY';
  end if;
  new.void_reason := nullif(btrim(new.void_reason), '');
  if new.void_reason is null then
    raise exception 'HH86_RG_VOID_REASON_REQUIRED';
  end if;
  new.voided_at := now();
  new.voided_by := auth.uid();
  return new;
end $$;

create trigger a_block_delete before delete on public.returned_goods
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.returned_goods
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.returned_goods
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.returned_goods
  for each row execute function private.returned_goods_guard();
create trigger z_audit after insert or update on public.returned_goods
  for each row execute function private.audit();
revoke all on function private.returned_goods_guard() from public;

-- 2. Quyền ---------------------------------------------------------------------------------------------------------
alter table public.returned_goods enable row level security;
-- Người dùng app đọc mọi cột trừ giá vốn; ghi được các ô người dùng nhập (máy chủ tự điền phần còn lại).
grant select (id, order_id, customer_id, order_line_id, adjustment_id, reversal_id, sku, unit, qty, condition,
              recorded_on, note, voided_at, voided_by, void_reason, created_at, created_by)
  on public.returned_goods to authenticated;
grant insert (order_id, order_line_id, adjustment_id, reversal_id, qty, condition, note) on public.returned_goods to authenticated;
grant update (void_reason) on public.returned_goods to authenticated;
-- Chủ, kế toán xem hết; bán hàng xem dòng của khách mình phụ trách; marketing không xem.
create policy returned_goods_select on public.returned_goods for select to authenticated
  using (private.can_see_customer(customer_id));
create policy returned_goods_insert on public.returned_goods for insert to authenticated
  with check (private.has_role('owner'));
create policy returned_goods_update on public.returned_goods for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

-- Giá vốn chụp lại: chỉ chủ và kế toán.
create function public.hh86_gia_von_hang_hoan()
returns table (id uuid, unit_cost bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return query select g.id, g.unit_cost from public.returned_goods g;
end $$;
revoke all on function public.hh86_gia_von_hang_hoan() from public, anon;
grant execute on function public.hh86_gia_von_hang_hoan() to authenticated;

-- 4. Mốc bắt đầu nhãn "Chưa ghi hàng về": lúc áp dụng file này (ghi cứng vào hàm, không thêm bảng hay cột).
do $$
begin
  execute format($f$
    create function public.hh86_hang_hoan_tu() returns timestamptz
    language sql immutable set search_path = '' as 'select %L::timestamptz'
  $f$, now()::text);
end $$;
comment on function public.hh86_hang_hoan_tu() is 'Mốc áp dụng "Hàng hoàn về": lần trả hàng hoặc hủy giao không thành từ mốc này mới có nhãn "Chưa ghi hàng về".';
revoke all on function public.hh86_hang_hoan_tu() from public, anon;
grant execute on function public.hh86_hang_hoan_tu() to authenticated;

-- 3. Lãi tháng: như 20261207120000, thêm "Hàng hoàn hỏng" (returned_discard) theo ngày ghi -------------------------------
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
  ), rgd as (
    -- Hàng hoàn hỏng: theo ngày ghi; mỗi dòng làm tròn như giá vốn dòng đơn.
    select g.id, g.order_id, g.sku, g.qty, g.unit_cost
      from public.returned_goods g
     where g.voided_at is null and g.condition = 'discard' and date_trunc('month', g.recorded_on)::date = m
  ), rg as (
    select coalesce(sum(floor(qty * unit_cost + 0.5)) filter (where unit_cost is not null), 0)::bigint as discard,
           count(*) filter (where unit_cost is null)::int as missing
      from rgd
  ), tot as (
    select count(*)::int as orders_count,
           coalesce(sum(revenue), 0)::bigint as revenue,
           coalesce(sum(expenses), 0)::bigint as expenses,
           count(*) filter (where profit_approved_at is null)::int as unapproved
      from per_order
  ), costs as (
    select (count(*) filter (where cost is null) + (select missing from rg))::int as missing,
           coalesce(sum(floor(qty * cost + 0.5)) filter (where cost is not null), 0)::bigint as cost
      from items
  ), gen as (
    select coalesce(sum(e.amount), 0)::bigint as general,
           coalesce(sum(e.amount) filter (where c.is_salary), 0)::bigint as salary
      from public.monthly_expenses e join public.expense_categories c on c.id = e.category_id
     where e.month = m
  ), x as (
    select tot.expenses + canc.lost_ship + canc.other + rs.shipping as all_expenses, rs.fee, rg.discard from tot, canc, rs, rg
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
    'returned_discard', x.discard,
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
                         join public.products p on p.sku = g.sku where g.unit_cost is null) z),
    'unapproved_list', (select coalesce(json_agg(json_build_object('order_no', po.order_no, 'customer', cu.name) order by po.order_no), '[]'::json)
                          from per_order po join public.customers cu on cu.id = po.customer_id where po.profit_approved_at is null))
    into r
    from tot, costs, gen, canc, rs, x;
  return r;
end $$;

-- 5. Sao lưu: 31 bảng (returned_goods sau return_shippings; khôi phục tắt trigger nên thứ tự không vướng) ---------------------
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'expense_categories', 'monthly_expenses', 'month_closes',
    'receivables', 'delivery_reversals', 'return_shippings', 'returned_goods', 'payments', 'deposit_uses', 'credit_releases', 'refunds',
    'payment_allocations', 'contacts', 'balance_checks', 'cash_checks', 'backup_log', 'audit_log'];
  parts text[] := '{}';
  fparts text[] := '{}';
  cnt bigint; hash text;
begin
  foreach t in array names loop
    execute format('select coalesce(json_agg(x order by x::text), ''[]''::json)::text from public.%I x', t) into raw;
    parts := parts || (to_json(t)::text || ':' || to_json(raw)::text);
    execute format('select count(*), md5(coalesce(string_agg(x::text, ''|'' order by x::text collate "C"), '''')) from public.%I x', t)
      into cnt, hash;
    fparts := fparts || json_build_object('bang', t, 'so_dong', cnt, 'ma_bam', hash)::text;
  end loop;
  return json_build_object(
    'auth_user_ids', (select coalesce(json_agg(id order by id), '[]'::json) from auth.users),
    'tables', ('{' || array_to_string(parts, ',') || '}')::json,
    'fingerprint', ('[' || array_to_string(fparts, ',') || ']')::json,
    'totals', public.hh86_so_tong(),
    'exported_at', now());
end $$;
revoke execute on function public.hh86_sao_luu_xuat() from public, anon, authenticated;
grant execute on function public.hh86_sao_luu_xuat() to service_role;
