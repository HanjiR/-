-- Phần 3 (chủ duyệt 06/12/2026): màn "Chi phí tháng".
--   0. Ngày tự điền theo giờ Việt Nam: orders.ordered_on, payments.paid_on, promises.promised_on.
--      Trước đây mặc định là current_date (giờ quốc tế UTC), nên 00:00–06:59 sáng giờ Việt Nam bị lùi một ngày.
--      Chỉ đổi giá trị mặc định. Không sửa dữ liệu cũ, không đổi quyền.
--   1. Bảng public.expense_categories (loại chi phí chung): chủ tự thêm, sửa, ẩn trong Cài đặt. Không xóa.
--   2. Bảng public.monthly_expenses (chi phí chung theo tháng). Không sửa, không xóa; sai thì thêm dòng số âm có ghi chú.
--   3. Bảng public.month_closes (chốt tháng): mỗi lần chốt hoặc mở lại là một dòng mới. Lúc chốt máy chủ tự tính và lưu số liệu.
--   4. Tháng của một đơn: ngày giao (delivery_on, app ghi theo giờ Việt Nam lúc bấm giao). Thiếu ngày giao thì lấy giờ giao
--      do máy chủ ghi (delivered_at) đổi sang giờ Việt Nam. Không lấy delivered_at trước, vì đơn nhập từ sổ cũ có delivered_at
--      là lúc nhập chứ không phải lúc giao thật.
--   5. Hàm hh86_so_lieu_thang(tháng): số liệu tháng (chỉ chủ), cùng cách tính với app và với lần chốt.
--   6. Sao lưu: 26 bảng.
-- Cả 3 bảng chỉ chủ xem và ghi. Kế toán, bán hàng, marketing không thấy.

-- 0. Ngày hôm nay theo giờ Việt Nam ----------------------------------------------------------------------------
create or replace function private.vn_today(ts timestamptz default now()) returns date
language sql stable set search_path = '' as $$
  select (ts at time zone 'Asia/Ho_Chi_Minh')::date
$$;
comment on function private.vn_today(timestamptz) is 'Ngày theo giờ Việt Nam của một thời điểm (mặc định: bây giờ).';
revoke all on function private.vn_today(timestamptz) from public;
-- Giá trị mặc định của cột chạy bằng quyền người ghi, nên người đăng nhập phải gọi được hàm này.
grant execute on function private.vn_today(timestamptz) to authenticated, service_role;

alter table public.orders   alter column ordered_on  set default private.vn_today();
alter table public.payments alter column paid_on     set default private.vn_today();
alter table public.promises alter column promised_on set default private.vn_today();

-- Tháng (ngày đầu tháng) của một đơn đã giao, theo giờ Việt Nam: ngày giao; thiếu thì giờ giao máy chủ ghi đổi sang giờ Việt Nam.
create or replace function private.order_month(p_delivered_at timestamptz, p_delivery_on date) returns date
language sql immutable set search_path = '' as $$
  select date_trunc('month', coalesce(p_delivery_on, (p_delivered_at at time zone 'Asia/Ho_Chi_Minh')::date))::date
$$;
revoke all on function private.order_month(timestamptz, date) from public;

-- 1. Loại chi phí chung -------------------------------------------------------------------------------------------
create table public.expense_categories (
  id             bigint generated always as identity primary key,
  name           text not null check (length(btrim(name)) between 1 and 60),
  is_salary      boolean not null default false,
  note_required  boolean not null default false,
  sort_order     integer not null default 0,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid()
);
create unique index expense_categories_name_idx on public.expense_categories (lower(btrim(name)));
comment on table public.expense_categories is
  'Loại chi phí chung (thuê xưởng, lương, điện nước…). Chủ tự thêm, sửa, ẩn trong Cài đặt. Không xóa: loại không dùng nữa thì ẩn.';
comment on column public.expense_categories.is_salary is 'Thuộc nhóm Lương: báo cáo cộng thành dòng tổng Lương.';
comment on column public.expense_categories.note_required is 'Bắt buộc ghi chú khi nhập khoản thuộc loại này (ví dụ "Khác").';

create or replace function private.expense_categories_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.name := btrim(new.name);
  return new;
end $$;

create trigger a_block_delete before delete on public.expense_categories
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.expense_categories
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.expense_categories
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.expense_categories
  for each row execute function private.expense_categories_guard();
create trigger z_audit after insert or update on public.expense_categories
  for each row execute function private.audit();

alter table public.expense_categories enable row level security;
grant select, insert, update (name, is_salary, note_required, sort_order, is_active) on public.expense_categories to authenticated;
create policy expense_categories_select on public.expense_categories for select to authenticated
  using (private.has_role('owner'));
create policy expense_categories_insert on public.expense_categories for insert to authenticated
  with check (private.has_role('owner'));
create policy expense_categories_update on public.expense_categories for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

insert into public.expense_categories (name, is_salary, note_required, sort_order) values
  ('Thuê xưởng', false, false, 10),
  ('Lương chủ', true, false, 20),
  ('Lương kế toán', true, false, 30),
  ('Lương sales', true, false, 40),
  ('Lương thợ', true, false, 50),
  ('Điện nước', false, false, 60),
  ('Quảng cáo', false, false, 70),
  ('Khác', false, true, 80);

-- 3 (trước 2, vì chi phí chung cần biết tháng đã chốt chưa). Chốt tháng ------------------------------------------
create table public.month_closes (
  id                  bigint generated always as identity primary key,
  month               date not null check (extract(day from month) = 1),
  action              text not null check (action in ('close', 'reopen')),
  reason              text check (length(reason) <= 500),
  orders_count        integer,
  revenue             bigint,
  cost                bigint,
  gross               bigint,
  order_expenses      bigint,
  profit_after        bigint,
  general_expenses    bigint,
  salary_total        bigint,
  net                 bigint,
  missing_cost_lines  integer,
  unapproved_orders   integer,
  created_at          timestamptz not null default now(),
  created_by          uuid default auth.uid(),
  check (action <> 'reopen' or length(btrim(coalesce(reason, ''))) > 0)
);
create index month_closes_month_idx on public.month_closes (month, id);
comment on table public.month_closes is
  'Chốt tháng. Mỗi lần chốt hoặc mở lại là một dòng mới; dòng mới nhất của tháng cho biết tháng đang chốt hay đang mở. '
  'Lúc chốt máy chủ tự tính và lưu số liệu (thiếu giá vốn thì giá vốn, lãi để trống = N/A, kèm số dòng thiếu). Mở lại bắt buộc lý do.';

create or replace function private.month_is_closed(p_month date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.action = 'close' from public.month_closes c
                    where c.month = date_trunc('month', p_month)::date order by c.id desc limit 1), false)
$$;
revoke all on function private.month_is_closed(date) from public;
grant execute on function private.month_is_closed(date) to authenticated;

-- 2. Chi phí chung theo tháng -------------------------------------------------------------------------------------
create table public.monthly_expenses (
  id           uuid primary key default gen_random_uuid(),
  month        date not null check (extract(day from month) = 1),
  category_id  bigint not null references public.expense_categories (id),
  amount       bigint not null check (amount <> 0),
  note         text check (length(note) <= 500),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  check (amount > 0 or length(btrim(coalesce(note, ''))) > 0)
);
create index monthly_expenses_month_idx on public.monthly_expenses (month);
create index monthly_expenses_category_idx on public.monthly_expenses (category_id);
create index monthly_expenses_created_by_idx on public.monthly_expenses (created_by);
comment on table public.monthly_expenses is
  'Chi phí chung của tháng (thuê xưởng, lương, điện nước, quảng cáo…). Chỉ chủ xem và ghi. Không sửa, không xóa; ghi sai thì thêm dòng số âm có ghi chú. '
  'Nguyên liệu và hàng mua vào đã nằm trong giá vốn, không nhập ở đây. Ô ghi chú dùng được để ghi tên người.';
comment on column public.monthly_expenses.month is 'Ngày đầu tháng (yyyy-mm-01) của tháng chi phí.';

create or replace function private.monthly_expenses_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  cat    public.expense_categories;
  total  bigint;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_EXPENSE_LOCKED' using hint = 'Không sửa chi phí đã ghi. Ghi sai thì thêm dòng điều chỉnh.';
  end if;
  new.note := nullif(btrim(new.note), '');
  if new.month > date_trunc('month', private.vn_today())::date then
    raise exception 'HH86_MONTH_FUTURE';
  end if;
  if private.month_is_closed(new.month) then
    raise exception 'HH86_MONTH_CLOSED' using hint = 'Tháng đã chốt. Mở lại tháng rồi mới ghi thêm.';
  end if;
  select * into cat from public.expense_categories c where c.id = new.category_id;
  if new.amount > 0 and not cat.is_active then
    raise exception 'HH86_CATEGORY_HIDDEN';
  end if;
  if cat.note_required and new.note is null then
    raise exception 'HH86_CATEGORY_NOTE_REQUIRED';
  end if;
  -- Dòng điều chỉnh không được làm tổng của loại đó trong tháng thành số âm.
  select coalesce(sum(e.amount), 0) into total from public.monthly_expenses e
   where e.month = new.month and e.category_id = new.category_id;
  if total + new.amount < 0 then
    raise exception 'HH86_EXPENSE_NEGATIVE';
  end if;
  return new;
end $$;

create trigger a_block_delete before delete on public.monthly_expenses
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.monthly_expenses
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.monthly_expenses
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.monthly_expenses
  for each row execute function private.monthly_expenses_guard();
create trigger z_audit after insert or update on public.monthly_expenses
  for each row execute function private.audit();

alter table public.monthly_expenses enable row level security;
grant select, insert on public.monthly_expenses to authenticated;
create policy monthly_expenses_select on public.monthly_expenses for select to authenticated
  using (private.has_role('owner'));
create policy monthly_expenses_insert on public.monthly_expenses for insert to authenticated
  with check (private.has_role('owner'));

-- 5. Số liệu tháng (cùng cách tính với app: logic.js orderProfit / monthlyProfit) ---------------------------------
-- Đơn đã giao của tháng. Mỗi dòng đơn (chưa bỏ) dùng giá vốn ghi sau cùng đúng sản phẩm của dòng.
-- Điều chỉnh đã duyệt: cộng tiền hàng; có số lượng thì thêm một mục giá vốn (đúng sản phẩm của dòng thì dùng giá vốn của dòng,
-- khác thì dùng giá vốn sản phẩm hiện tại). Chi phí phát sinh = các khoản của đơn + cước HH86 chịu.
-- Thiếu giá vốn ở mục nào thì giá vốn, lãi gộp, lãi sau chi phí, lãi/lỗ thực để trống (N/A) và đếm số mục thiếu.
-- Làm tròn giống app: Math.round = floor(x + 0.5).
create or replace function private.month_figures(p_month date) returns json
language plpgsql stable security definer set search_path = '' as $$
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
           (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id and c.sku = l.sku order by c.id desc limit 1) as cost
      from public.order_lines l join ord on ord.id = l.order_id
     where l.removed_at is null
  ), adj as (
    select a.id, l.order_id, a.goods_change, a.qty_change as qty, a.sku,
           case when ln.id is not null and a.sku = ln.sku then ln.cost else private.current_cost(a.sku) end as cost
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
revoke all on function private.month_figures(date) from public;

-- Cho app (chỉ chủ): số liệu tháng hiện tại, kèm danh sách dòng thiếu giá vốn và đơn chưa duyệt lãi.
create or replace function public.hh86_so_lieu_thang(p_month date) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner') then
    raise exception 'HH86_OWNER_ONLY';
  end if;
  return private.month_figures(p_month);
end $$;
revoke all on function public.hh86_so_lieu_thang(date) from public, anon;
grant execute on function public.hh86_so_lieu_thang(date) to authenticated;

create or replace function private.month_closes_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  f json;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_CLOSE_LOCKED';
  end if;
  new.reason := nullif(btrim(new.reason), '');
  new.month := date_trunc('month', new.month)::date;
  if new.action = 'close' then
    if new.month >= date_trunc('month', private.vn_today())::date then
      raise exception 'HH86_MONTH_NOT_OVER' using hint = 'Chỉ chốt được tháng đã qua.';
    end if;
    if private.month_is_closed(new.month) then
      raise exception 'HH86_MONTH_ALREADY_CLOSED';
    end if;
    -- Máy chủ tự tính, không lấy số người ghi gửi lên.
    f := private.month_figures(new.month);
    new.orders_count := (f ->> 'orders_count')::int;
    new.revenue := (f ->> 'revenue')::bigint;
    new.cost := (f ->> 'cost')::bigint;
    new.gross := (f ->> 'gross')::bigint;
    new.order_expenses := (f ->> 'order_expenses')::bigint;
    new.profit_after := (f ->> 'profit_after')::bigint;
    new.general_expenses := (f ->> 'general_expenses')::bigint;
    new.salary_total := (f ->> 'salary_total')::bigint;
    new.net := (f ->> 'net')::bigint;
    new.missing_cost_lines := (f ->> 'missing_cost_lines')::int;
    new.unapproved_orders := (f ->> 'unapproved_orders')::int;
  else
    if not private.month_is_closed(new.month) then
      raise exception 'HH86_MONTH_NOT_CLOSED';
    end if;
    if new.reason is null then
      raise exception 'HH86_REASON_REQUIRED';
    end if;
    new.orders_count := null; new.revenue := null; new.cost := null; new.gross := null; new.order_expenses := null;
    new.profit_after := null; new.general_expenses := null; new.salary_total := null; new.net := null;
    new.missing_cost_lines := null; new.unapproved_orders := null;
  end if;
  return new;
end $$;

create trigger a_block_delete before delete on public.month_closes
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.month_closes
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.month_closes
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.month_closes
  for each row execute function private.month_closes_guard();
create trigger z_audit after insert or update on public.month_closes
  for each row execute function private.audit();

alter table public.month_closes enable row level security;
grant select, insert on public.month_closes to authenticated;
create policy month_closes_select on public.month_closes for select to authenticated
  using (private.has_role('owner'));
create policy month_closes_insert on public.month_closes for insert to authenticated
  with check (private.has_role('owner'));

revoke all on function private.expense_categories_guard() from public;
revoke all on function private.monthly_expenses_guard() from public;
revoke all on function private.month_closes_guard() from public;

-- 6. Sao lưu: 26 bảng ------------------------------------------------------------------------------------------
-- Hàm chạy bằng quyền hệ thống (security definer), nên đọc được cả các bảng chỉ chủ xem.
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'expense_categories', 'monthly_expenses', 'month_closes',
    'receivables', 'payments', 'deposit_uses', 'payment_allocations', 'contacts', 'balance_checks', 'cash_checks',
    'backup_log', 'audit_log'];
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
