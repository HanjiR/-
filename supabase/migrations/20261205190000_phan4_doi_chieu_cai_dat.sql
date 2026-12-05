-- HH86 Food — Phần 4: đối chiếu theo tuần và Cài đặt (chủ duyệt 05/12/2026, chọn 4A, 5A).
-- Quyết định của chủ (xem docs/plan.md, 05/12/2026):
--   - Tuần tính từ thứ Hai đến Chủ nhật (giờ Việt Nam). Tiền cọc tách riêng khỏi tiền trả nợ.
--   - Đối chiếu tiền tuần: chủ và kế toán. Đối chiếu số dư với khách: chủ, kế toán, bán hàng (khách mình phụ trách).
--   - 4A: "Lệch" chỉ ghi lại, không tự sửa nợ; bắt buộc ghi lệch thế nào.
--   - 5A: đổi giá mặc định thì giá mới dùng ngay từ lúc lưu; không đặt ngày đã qua; không sửa dòng giá cũ.
-- Thêm:
--   1. Bảng public.cash_checks ("đối chiếu tiền tuần"). Số theo app do máy chủ tính. Không sửa, không xóa.
--   2. Bảng public.balance_checks ("đối chiếu số dư với khách"). Số dư theo app do máy chủ tính. Không sửa, không xóa.
--   3. Cột settings.today_limit: số việc hiện sẵn ở màn Hôm nay (mặc định 10).
--   4. Bảng giá theo nhóm: không sửa dòng cũ; dòng mới có ngày áp dụng là hôm nay (hoặc sau); cho phép đổi giá
--      nhiều lần trong một ngày (bỏ ràng buộc "mỗi ngày một giá"; giá dùng là dòng ghi sau cùng).
--   5. Sao lưu: thêm 2 bảng mới (21 bảng).
-- Không xóa gì. Tiền là số nguyên, đơn vị đồng.

-- 1. Đối chiếu tiền tuần ---------------------------------------------------------------------------
create table public.cash_checks (
  id                     uuid primary key default gen_random_uuid(),
  week_start             date not null check (extract(isodow from week_start) = 1),
  pay_transfer_app       bigint not null default 0,
  pay_cash_app           bigint not null default 0,
  deposit_transfer_app   bigint not null default 0,
  deposit_cash_app       bigint not null default 0,
  transfer_actual        bigint not null check (transfer_actual >= 0),
  cash_actual            bigint not null check (cash_actual >= 0),
  note                   text check (length(note) <= 1000),
  created_at             timestamptz not null default now(),
  created_by             uuid default auth.uid()
);
comment on table public.cash_checks is
  'Đối chiếu tiền đã thu trong tuần (thứ Hai đến Chủ nhật) với sao kê và tiền mặt thực có. Đối chiếu lại thì thêm dòng mới; dòng mới nhất là kết quả.';
comment on column public.cash_checks.pay_transfer_app is 'Tiền trả nợ chuyển khoản theo app (đã xác nhận), máy chủ tính lúc ghi.';
comment on column public.cash_checks.deposit_transfer_app is 'Tiền cọc chuyển khoản theo app (đã xác nhận), máy chủ tính lúc ghi.';
comment on column public.cash_checks.transfer_actual is 'Tổng chuyển khoản theo sao kê (gồm cả cọc), người đối chiếu nhập.';
comment on column public.cash_checks.cash_actual is 'Tổng tiền mặt thực có (gồm cả cọc), người đối chiếu nhập.';
create index cash_checks_week_idx on public.cash_checks (week_start, created_at desc);
create index cash_checks_created_by_idx on public.cash_checks (created_by);

-- Tiền đã thu (đã xác nhận) trong một tuần, tách trả nợ và cọc, chuyển khoản và tiền mặt.
create or replace function private.week_cash(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount) filter (where not is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where not is_deposit and method = 'cash'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'cash'), 0)::bigint
    from public.payments
   where status = 'confirmed' and paid_on between ws and ws + 6
$$;

create or replace function private.cash_checks_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  w     record;
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_CHECK_LOCKED' using hint = 'Kết quả đối chiếu đã ghi không sửa được. Đối chiếu lại thì ghi thêm lần mới.';
  end if;
  if new.week_start > today then
    raise exception 'HH86_WEEK_IN_FUTURE';
  end if;
  select * into w from private.week_cash(new.week_start);
  new.pay_transfer_app := w.pay_transfer;
  new.pay_cash_app := w.pay_cash;
  new.deposit_transfer_app := w.deposit_transfer;
  new.deposit_cash_app := w.deposit_cash;
  new.note := nullif(btrim(new.note), '');
  if (new.transfer_actual <> w.pay_transfer + w.deposit_transfer or new.cash_actual <> w.pay_cash + w.deposit_cash)
     and new.note is null then
    raise exception 'HH86_NOTE_REQUIRED' using hint = 'Lệch thì cần ghi lý do.';
  end if;
  return new;
end $$;

create trigger a_block_delete before delete on public.cash_checks
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.cash_checks
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.cash_checks
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.cash_checks
  for each row execute function private.cash_checks_guard();
create trigger z_audit after insert or update on public.cash_checks
  for each row execute function private.audit();

revoke all on function private.week_cash(date) from public;
grant execute on function private.week_cash(date) to authenticated;

alter table public.cash_checks enable row level security;
grant select, insert on public.cash_checks to authenticated;
create policy cash_checks_select on public.cash_checks for select to authenticated
  using (private.has_role('owner', 'accountant'));
create policy cash_checks_insert on public.cash_checks for insert to authenticated
  with check (private.has_role('owner', 'accountant'));

-- Xem nhanh tiền đã thu theo tuần (chủ, kế toán). Tính từ khoản thu đã xác nhận, không lưu gì thêm.
create or replace function public.hh86_tien_tuan(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return query select * from private.week_cash(ws);
end $$;
revoke all on function public.hh86_tien_tuan(date) from public, anon;
grant execute on function public.hh86_tien_tuan(date) to authenticated;

-- 2. Đối chiếu số dư với khách ---------------------------------------------------------------------
create table public.balance_checks (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers (id),
  balance_app  bigint not null default 0,
  result       text not null check (result in ('ok', 'mismatch')),
  note         text check (length(note) <= 1000),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  check (result = 'ok' or length(btrim(coalesce(note, ''))) > 0)
);
comment on table public.balance_checks is
  'Đối chiếu số dư nợ với khách: khách xác nhận khớp, hoặc lệch (bắt buộc ghi lệch thế nào). Không tự sửa nợ. Không sửa, không xóa.';
comment on column public.balance_checks.balance_app is 'Số dư nợ theo app lúc đối chiếu, máy chủ tính.';
create index balance_checks_customer_idx on public.balance_checks (customer_id, created_at desc);
create index balance_checks_created_by_idx on public.balance_checks (created_by);

create or replace function private.balance_checks_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_CHECK_LOCKED' using hint = 'Kết quả đối chiếu đã ghi không sửa được. Đối chiếu lại thì ghi thêm lần mới.';
  end if;
  new.balance_app := private.customer_debt(new.customer_id);
  new.note := nullif(btrim(new.note), '');
  if new.result = 'mismatch' and new.note is null then
    raise exception 'HH86_NOTE_REQUIRED' using hint = 'Lệch thì cần ghi lệch thế nào.';
  end if;
  return new;
end $$;

create trigger a_block_delete before delete on public.balance_checks
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.balance_checks
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.balance_checks
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.balance_checks
  for each row execute function private.balance_checks_guard();
create trigger z_audit after insert or update on public.balance_checks
  for each row execute function private.audit();

alter table public.balance_checks enable row level security;
grant select, insert on public.balance_checks to authenticated;
create policy balance_checks_select on public.balance_checks for select to authenticated
  using (private.can_see_customer(customer_id) and private.has_role('owner', 'accountant', 'sales'));
create policy balance_checks_insert on public.balance_checks for insert to authenticated
  with check (private.has_role('owner', 'accountant')
              or (private.has_role('sales') and private.can_see_customer(customer_id)));

-- 3. Số việc hiện sẵn ở Hôm nay ----------------------------------------------------------------------
alter table public.settings
  add column today_limit integer not null default 10 check (today_limit between 3 and 50);
comment on column public.settings.today_limit is 'Số việc gấp nhất hiện sẵn ở màn Hôm nay; còn lại sau nút Xem thêm. Chỉ chủ sửa.';

-- 4. Bảng giá theo nhóm: mỗi lần đổi giá là một dòng mới -------------------------------------------------
alter table public.group_prices drop constraint group_prices_group_code_sku_effective_from_key;
create index group_prices_lookup_idx on public.group_prices (group_code, sku, effective_from desc, id desc);
comment on table public.group_prices is
  'Giá mặc định theo nhóm khách. Đổi giá là thêm dòng mới (không sửa dòng cũ). Giá dùng: dòng có ngày áp dụng gần nhất không sau hôm nay; cùng ngày thì dòng ghi sau cùng.';

create or replace function private.group_prices_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r     text := private.effective_role();
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if r = 'system' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'HH86_PRICE_LOCKED' using hint = 'Không sửa giá cũ. Đổi giá thì thêm giá mới.';
  end if;
  if new.effective_from is null or new.effective_from < today then
    new.effective_from := today;
  end if;
  return new;
end $$;

create trigger c_guard before insert or update on public.group_prices
  for each row execute function private.group_prices_guard();

-- 5. Sao lưu: 21 bảng -------------------------------------------------------------------------------------
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  fp json;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_adjustments', 'receivables', 'payments',
    'deposit_uses', 'payment_allocations', 'contacts', 'balance_checks', 'cash_checks', 'backup_log', 'audit_log'];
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
