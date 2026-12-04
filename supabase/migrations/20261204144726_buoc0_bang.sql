-- HH86 Food — Bước 0, phần 1/3: tạo bảng.
-- Theo docs/schema-buoc0.md (chủ duyệt 04/12/2026). Chỉ dùng với dữ liệu giả ở Bước 0.
-- Quy ước:
--   * Tiền: bigint, đơn vị đồng. Không có số lẻ.
--   * Tỉ lệ: integer phần vạn. 450 = 4,5%. 10000 = 100%.
--   * Số lượng: numeric(12,3). Đơn vị "piece" (miếng) phải là số nguyên.
--   * Trạng thái lưu bằng mã tiếng Anh; chữ hiển thị nằm trong file ngôn ngữ của app.
--   * Không xóa dòng nào: chặn ở phần 2/3.

create schema if not exists private;
revoke all on schema private from public;

-- A. Người dùng và cài đặt ---------------------------------------------------

create table public.roles (
  code        text primary key check (code ~ '^[a-z_]+$'),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
insert into public.roles (code) values ('owner'), ('accountant'), ('sales'), ('marketing');

create table public.profiles (
  id          uuid primary key references auth.users (id),
  full_name   text not null check (length(btrim(full_name)) > 0),
  role        text not null references public.roles (code),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);

create table public.settings (
  id                     smallint primary key default 1 check (id = 1),
  default_surcharge_bp   integer not null default 450   check (default_surcharge_bp between 0 and 10000),
  long_ago_factor_pct    integer not null default 150   check (long_ago_factor_pct >= 100),
  revenue_threshold      bigint  not null default 1000000000 check (revenue_threshold > 0),
  revenue_alert_bp       integer not null default 8000  check (revenue_alert_bp between 1 and 10000),
  created_at             timestamptz not null default now(),
  created_by             uuid default auth.uid()
);
insert into public.settings (id) values (1);

-- B. Khách hàng -------------------------------------------------------------

create table public.customer_groups (
  code                text primary key check (code ~ '^[a-z_]+$'),
  name                text not null check (length(btrim(name)) > 0),
  default_cycle_days  integer check (default_cycle_days > 0),
  default_pay_days    integer not null default 0 check (default_pay_days >= 0),
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  created_by          uuid default auth.uid()
);

create table public.customers (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique check (length(btrim(code)) > 0),
  name               text not null check (length(btrim(name)) > 0),
  group_code         text not null references public.customer_groups (code),
  owner_id           uuid references public.profiles (id),
  status             text not null default 'active' check (status in ('prospect', 'active', 'stopped')),
  phone              text,
  other_contact      text,
  area               text,
  delivery_place     text,
  manual_cycle_days  integer check (manual_cycle_days > 0),
  pay_days           integer check (pay_days >= 0),
  surcharge_bp       integer check (surcharge_bp between 0 and 10000),
  needs_invoice      boolean not null default false,
  invoice_name       text,
  tax_code           text,
  source             text,
  note               text,
  created_at         timestamptz not null default now(),
  created_by         uuid default auth.uid()
);
create index customers_owner_idx on public.customers (owner_id);
create index customers_group_idx on public.customers (group_code);

-- C. Sản phẩm và giá ----------------------------------------------------------

create table public.products (
  sku            text primary key check (sku ~ '^[A-Z0-9][A-Z0-9-]*$'),
  name           text not null check (length(btrim(name)) > 0),
  quality_line   text,
  base_unit      text not null check (base_unit in ('kg', 'piece')),
  pieces_per_kg  integer check (pieces_per_kg > 0),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid()
);

create table public.product_costs (
  id              bigint generated always as identity primary key,
  sku             text not null references public.products (sku),
  cost            bigint not null check (cost >= 0),
  effective_from  date not null,
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  unique (sku, effective_from)
);

create table public.group_prices (
  id              bigint generated always as identity primary key,
  group_code      text not null references public.customer_groups (code),
  sku             text not null references public.products (sku),
  price           bigint not null check (price >= 0),
  effective_from  date not null,
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  unique (group_code, sku, effective_from)
);

create table public.promises (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.customers (id),
  kind            text not null check (kind in ('price', 'delivery_date', 'quantity', 'delivery_place', 'shipping_payer', 'other')),
  sku             text references public.products (sku),
  promised_price  bigint check (promised_price >= 0),
  content         text,
  promised_on     date not null default current_date,
  due_on          date,
  status          text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  source          text,
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  check (kind <> 'price' or (sku is not null and promised_price is not null))
);
create index promises_customer_idx on public.promises (customer_id);

-- D. Đơn hàng và công nợ ------------------------------------------------------

create table public.orders (
  id                     uuid primary key default gen_random_uuid(),
  order_no               bigint generated always as identity unique,
  customer_id            uuid not null references public.customers (id),
  ordered_on             date not null default current_date,
  delivery_on            date,
  delivery_place         text,
  shipping_payer         text not null default 'unknown' check (shipping_payer in ('shop', 'customer', 'unknown')),
  status                 text not null default 'draft' check (status in ('draft', 'confirmed', 'delivered', 'cancelled')),
  surcharge_bp           integer not null check (surcharge_bp between 0 and 10000),
  surcharge_source       text not null check (surcharge_source in ('default', 'customer', 'order')),
  proposed_surcharge_bp  integer check (proposed_surcharge_bp between 0 and 10000),
  cancel_requested_at    timestamptz,
  cancel_requested_by    uuid references public.profiles (id),
  goods_total            bigint not null default 0,
  surcharge_total        bigint not null default 0,
  grand_total            bigint generated always as (goods_total + surcharge_total) stored,
  note                   text,
  created_at             timestamptz not null default now(),
  created_by             uuid default auth.uid()
);
create index orders_customer_idx on public.orders (customer_id);

create table public.order_lines (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id),
  sku              text not null references public.products (sku),
  unit             text not null check (unit in ('kg', 'piece')),
  qty_ordered      numeric(12, 3) not null check (qty_ordered > 0),
  qty_delivered    numeric(12, 3) not null default 0 check (qty_delivered >= 0),
  delivery_status  text not null default 'pending' check (delivery_status in ('pending', 'partial', 'delivered')),
  unit_price       bigint not null check (unit_price >= 0),
  price_source     text not null check (price_source in ('promised', 'group', 'manual')),
  line_amount      bigint not null default 0,
  created_at       timestamptz not null default now(),
  created_by       uuid default auth.uid(),
  check (unit <> 'piece' or (qty_ordered = trunc(qty_ordered) and qty_delivered = trunc(qty_delivered)))
);
create index order_lines_order_idx on public.order_lines (order_id);

create table public.order_adjustments (
  id                uuid primary key default gen_random_uuid(),
  order_line_id     uuid not null references public.order_lines (id),
  kind              text not null check (kind in ('short', 'wrong_item', 'return', 'price_change')),
  sku               text not null references public.products (sku),
  unit_price        bigint not null check (unit_price >= 0),
  qty_change        numeric(12, 3) not null default 0,
  goods_change      bigint not null,
  surcharge_change  bigint not null,
  reason            text not null check (length(btrim(reason)) > 0),
  evidence          text,
  status            text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_by       uuid references public.profiles (id),
  approved_at       timestamptz,
  created_at        timestamptz not null default now(),
  created_by        uuid default auth.uid()
);
create index order_adjustments_line_idx on public.order_adjustments (order_line_id);

create table public.receivables (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references public.customers (id),
  source_kind       text not null check (source_kind in ('order', 'opening')),
  order_id          uuid unique references public.orders (id),
  goods_amount      bigint not null,
  surcharge_amount  bigint not null default 0,
  total_amount      bigint generated always as (goods_amount + surcharge_amount) stored,
  arisen_on         date not null,
  due_on            date not null,
  promised_pay_on   date,
  reconcile_status  text not null default 'check' check (reconcile_status in ('ok', 'check')),
  note              text,
  created_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  check ((source_kind = 'order') = (order_id is not null))
);
create index receivables_customer_idx on public.receivables (customer_id);

create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null references public.customers (id),
  paid_on       date not null default current_date,
  amount        bigint not null check (amount > 0),
  method        text not null check (method in ('cash', 'transfer')),
  is_deposit    boolean not null default false,
  note          text,
  evidence      text,
  status        text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  confirmed_by  uuid references public.profiles (id),
  confirmed_at  timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid()
);
create index payments_customer_idx on public.payments (customer_id);

create table public.payment_allocations (
  id              bigint generated always as identity primary key,
  payment_id      uuid not null references public.payments (id),
  receivable_id   uuid not null references public.receivables (id),
  goods_part      bigint not null check (goods_part >= 0),
  surcharge_part  bigint not null check (surcharge_part >= 0),
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  check (goods_part + surcharge_part > 0)
);
create index payment_allocations_payment_idx on public.payment_allocations (payment_id);
create index payment_allocations_receivable_idx on public.payment_allocations (receivable_id);

-- E. Nhật ký ----------------------------------------------------------------

create table public.backup_log (
  id              bigint generated always as identity primary key,
  done_at         timestamptz not null default now(),
  totals          jsonb not null,
  restore_result  text not null default 'not_tested' check (restore_result in ('match', 'mismatch', 'not_tested')),
  note            text,
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid()
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  row_key     text,
  action      text not null check (action in ('insert', 'update')),
  old_data    jsonb,
  new_data    jsonb,
  actor       uuid,
  at          timestamptz not null default now()
);
create index audit_log_row_idx on public.audit_log (table_name, row_key);

-- Bật khóa quyền cho mọi bảng ngay từ đầu. Chưa có luật cho phép thì không ai đọc được.
alter table public.roles               enable row level security;
alter table public.profiles            enable row level security;
alter table public.settings            enable row level security;
alter table public.customer_groups     enable row level security;
alter table public.customers           enable row level security;
alter table public.products            enable row level security;
alter table public.product_costs       enable row level security;
alter table public.group_prices        enable row level security;
alter table public.promises            enable row level security;
alter table public.orders              enable row level security;
alter table public.order_lines         enable row level security;
alter table public.order_adjustments   enable row level security;
alter table public.receivables         enable row level security;
alter table public.payments            enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.backup_log          enable row level security;
alter table public.audit_log           enable row level security;
