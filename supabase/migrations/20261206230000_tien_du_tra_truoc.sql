-- HH86 Food — Tiền dư khi trả hàng, điều chỉnh hoặc hủy thành tiền trả trước (Bước 1, chủ duyệt 06/12/2026).
--
-- Lỗi cũ: khách đã trả tiền một đơn, sau đó đơn giảm tiền (trả hàng, giao thiếu, sửa ghi sai, đổi giá giảm, chủ sửa khoản nợ):
-- khoản nợ của đơn thành số âm, app bỏ qua, tiền khách trả dư không hiện ở đâu.
-- Sửa (không xóa dòng nào):
--   1. Bảng mới public.credit_releases ("Tiền dư chuyển sang trả trước"): mỗi lần máy chủ ghi một dòng: khách, khoản nợ, đơn,
--      khoản thu gốc, số tiền (tiền hàng, thu thêm), về đâu (trả trước hoặc cọc đang giữ), nguồn, lý do, người, giờ.
--      Không sửa, không xóa; người dùng không tự ghi được (chỉ máy chủ ghi). Xem theo quyền xem khách.
--   2. Mỗi dòng đó kèm một dòng hoàn ngược (số âm) trong payment_allocations (cột mới release_id), trả tiền về khoản thu gốc.
--      Dòng cũ giữ nguyên. Số âm chỉ được khi có release_id.
--   3. Tiền khách trả thường thành Tiền trả trước (tự trừ vào khoản nợ khác như quy tắc cũ); tiền cọc quay về Tiền cọc đang giữ
--      (vẫn chỉ trừ vào nợ khi được duyệt).
--   4. Máy chủ tự làm khi điều chỉnh được duyệt (cả lô trong một lần lưu, để "bỏ số cũ + thêm số đúng" không bị tách).
--      Bước 2 (hủy đơn đã giao) dùng chung hàm private.release_overpaid (nguồn 'cancel').
-- Sao lưu: 27 bảng. Không sửa dữ liệu cũ (bản chạy thử không có khoản nợ âm).

-- 1. Bảng lưu vết ------------------------------------------------------------------------------------------------
create table public.credit_releases (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null references public.customers (id),
  receivable_id  uuid not null references public.receivables (id),
  order_id       uuid references public.orders (id),
  payment_id     uuid not null references public.payments (id),
  goods_part     bigint not null check (goods_part >= 0),
  surcharge_part bigint not null check (surcharge_part >= 0),
  to_deposit     boolean not null,
  source         text not null check (source in ('adjustment', 'cancel')),
  adjustment_id  uuid references public.order_adjustments (id),
  reason         text not null check (length(btrim(reason)) between 1 and 500),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  check (goods_part + surcharge_part > 0)
);
comment on table public.credit_releases is
  'Tiền dư chuyển sang trả trước (06/12/2026): khi khoản nợ của đơn nhỏ hơn số khách đã trả. to_deposit = true: tiền cọc quay về cọc đang giữ; false: thành tiền trả trước. Chỉ máy chủ ghi; không sửa, không xóa.';
create index credit_releases_customer_idx on public.credit_releases (customer_id);
create index credit_releases_receivable_idx on public.credit_releases (receivable_id);

create or replace function private.credit_releases_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_RELEASE_LOCKED';
  end if;
  if current_user in ('anon', 'authenticated') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return new;
end $$;

-- 2. Dòng hoàn ngược trong payment_allocations ----------------------------------------------------------------------
alter table public.payment_allocations add column release_id uuid references public.credit_releases (id);
comment on column public.payment_allocations.release_id is
  'Có giá trị: dòng hoàn ngược (số âm) của một lần chuyển tiền dư (credit_releases). Trống: lần trừ tiền vào nợ bình thường (số dương).';
alter table public.payment_allocations drop constraint payment_allocations_check;
alter table public.payment_allocations drop constraint payment_allocations_goods_part_check;
alter table public.payment_allocations drop constraint payment_allocations_surcharge_part_check;
alter table public.payment_allocations add constraint payment_allocations_sign_check check (
  (release_id is null and goods_part >= 0 and surcharge_part >= 0 and goods_part + surcharge_part > 0)
  or (release_id is not null and goods_part <= 0 and surcharge_part <= 0 and goods_part + surcharge_part < 0));

create or replace function private.allocations_before()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  pay   record;
  used  bigint;
  bal   record;
  net_g bigint;
  net_s bigint;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_ALLOCATION_LOCKED';
  end if;

  -- Dòng hoàn ngược: chỉ máy chủ ghi, không hoàn quá số khoản thu đó đã trừ vào khoản nợ này.
  if new.release_id is not null then
    if current_user in ('anon', 'authenticated') then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    select coalesce(sum(pa.goods_part), 0), coalesce(sum(pa.surcharge_part), 0) into net_g, net_s
      from public.payment_allocations pa where pa.payment_id = new.payment_id and pa.receivable_id = new.receivable_id;
    if net_g + new.goods_part < 0 or net_s + new.surcharge_part < 0 then
      raise exception 'HH86_OVER_RELEASED';
    end if;
    return new;
  end if;

  select * into pay from public.payments where id = new.payment_id;
  if pay.status <> 'confirmed' then
    raise exception 'HH86_PAYMENT_NOT_CONFIRMED';
  end if;

  select * into bal from public.receivable_balances where id = new.receivable_id;
  if bal.customer_id <> pay.customer_id then
    raise exception 'HH86_CUSTOMER_MISMATCH';
  end if;

  used := coalesce((select sum(pa.goods_part + pa.surcharge_part)
                      from public.payment_allocations pa where pa.payment_id = new.payment_id), 0);
  if used + new.goods_part + new.surcharge_part > pay.amount then
    raise exception 'HH86_OVER_ALLOCATED';
  end if;
  if pay.is_deposit and used + new.goods_part + new.surcharge_part >
       coalesce((select sum(u.amount) from public.deposit_uses u
                  where u.payment_id = pay.id and u.status = 'approved'), 0)
       - coalesce((select sum(cr.goods_part + cr.surcharge_part) from public.credit_releases cr where cr.payment_id = pay.id), 0) then
    raise exception 'HH86_DEPOSIT_USE_REQUIRED' using hint = 'Tiền cọc chỉ trừ vào nợ qua nút Trừ cọc vào nợ.';
  end if;
  if new.goods_part > greatest(bal.goods_outstanding, 0)
     or new.surcharge_part > greatest(bal.surcharge_outstanding, 0) then
    raise exception 'HH86_OVER_ALLOCATED';
  end if;
  return new;
end $$;

create or replace function private.credit_releases_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part, release_id)
  values (new.payment_id, new.receivable_id, -new.goods_part, -new.surcharge_part, new.id);
  return null;
end $$;

create trigger a_block_delete before delete on public.credit_releases
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.credit_releases
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.credit_releases
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.credit_releases
  for each row execute function private.credit_releases_guard();
create trigger y_after after insert on public.credit_releases
  for each row execute function private.credit_releases_after();
create trigger z_audit after insert or update on public.credit_releases
  for each row execute function private.audit();

alter table public.credit_releases enable row level security;
grant select on public.credit_releases to authenticated;
create policy credit_releases_select on public.credit_releases for select to authenticated
  using (private.can_see_customer(customer_id));

-- Cọc còn trống để trừ: cộng lại phần cọc đã quay về từ tiền dư (trước đây chỉ trừ các lần trừ cọc).
create or replace function private.deposit_free(pid uuid, skip uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select (select py.amount from public.payments py where py.id = pid)
       - coalesce((select sum(u.amount) from public.deposit_uses u
                    where u.payment_id = pid and u.status in ('approved', 'pending') and u.id is distinct from skip), 0)
       + coalesce((select sum(cr.goods_part + cr.surcharge_part) from public.credit_releases cr where cr.payment_id = pid), 0)
$$;

-- 3. Chuyển tiền dư -------------------------------------------------------------------------------------------------
-- Khoản nợ có số đã trả lớn hơn số phải trả: hoàn phần dư về các khoản thu đã trừ vào nó (khoản trừ sau cùng trước).
-- Tiền hàng dư hoàn từ phần tiền hàng, thu thêm dư hoàn từ phần thu thêm; phần lệch (nếu có) lấy từ phần còn lại.
create or replace function private.release_overpaid(p_receivable uuid, p_source text, p_adjustment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b       record;
  p       record;
  need_g  bigint;
  need_s  bigint;
  rest    bigint;
  g       bigint;
  s       bigint;
begin
  select * into b from public.receivable_balances where id = p_receivable;
  if b.id is null or b.total_outstanding >= 0 then
    return;
  end if;
  need_g := least(-b.total_outstanding, greatest(0, -b.goods_outstanding))::bigint;
  need_s := (-b.total_outstanding)::bigint - need_g;
  -- Lượt 1: tiền hàng dư hoàn từ phần tiền hàng, thu thêm dư hoàn từ phần thu thêm.
  for p in
    select pa.payment_id, py.is_deposit, sum(pa.goods_part)::bigint as g, sum(pa.surcharge_part)::bigint as s
      from public.payment_allocations pa join public.payments py on py.id = pa.payment_id
     where pa.receivable_id = p_receivable
     group by pa.payment_id, py.is_deposit
    having sum(pa.goods_part + pa.surcharge_part) > 0
     order by max(pa.id) desc
  loop
    exit when need_g + need_s <= 0;
    g := least(need_g, p.g); s := least(need_s, p.s);
    if g + s > 0 then
      insert into public.credit_releases (customer_id, receivable_id, order_id, payment_id, goods_part, surcharge_part,
                                          to_deposit, source, adjustment_id, reason)
      values (b.customer_id, b.id, b.order_id, p.payment_id, g, s, p.is_deposit, p_source, p_adjustment, p_reason);
      need_g := need_g - g; need_s := need_s - s;
    end if;
  end loop;
  -- Lượt 2 (hiếm): phần lệch giữa tiền hàng và thu thêm lấy từ phần còn lại của các khoản thu (tiền hàng trước).
  rest := need_g + need_s;
  if rest > 0 then
    for p in
      select pa.payment_id, py.is_deposit, sum(pa.goods_part)::bigint as g, sum(pa.surcharge_part)::bigint as s
        from public.payment_allocations pa join public.payments py on py.id = pa.payment_id
       where pa.receivable_id = p_receivable
       group by pa.payment_id, py.is_deposit
      having sum(pa.goods_part + pa.surcharge_part) > 0
       order by max(pa.id) desc
    loop
      exit when rest <= 0;
      g := least(rest, p.g); s := least(rest - g, p.s);
      if g + s > 0 then
        insert into public.credit_releases (customer_id, receivable_id, order_id, payment_id, goods_part, surcharge_part,
                                            to_deposit, source, adjustment_id, reason)
        values (b.customer_id, b.id, b.order_id, p.payment_id, g, s, p.is_deposit, p_source, p_adjustment, p_reason);
        rest := rest - g - s;
      end if;
    end loop;
  end if;
  -- Tiền trả trước tự trừ vào khoản nợ khác của khách (quy tắc cũ). Cọc thì không tự trừ.
  perform private.apply_customer_credit(b.customer_id);
end $$;
revoke all on function private.release_overpaid(uuid, text, uuid, text) from public;

-- Điều chỉnh được duyệt (một lần lưu có thể gồm nhiều dòng): chạy sau cả lô.
create or replace function private.adjustments_release()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
begin
  for x in
    select distinct on (rv.id) rv.id as rid, a.id as adj_id, o.order_no, a.reason
      from new_rows a
      join public.order_lines l on l.id = a.order_line_id
      join public.orders o on o.id = l.order_id
      join public.receivables rv on rv.order_id = o.id
     where a.status = 'approved'
     order by rv.id, a.created_at desc, a.id
  loop
    perform private.release_overpaid(x.rid, 'adjustment', x.adj_id, format('Đơn #%s: %s', x.order_no, x.reason));
  end loop;
  return null;
end $$;
create trigger y_release_ins after insert on public.order_adjustments
  referencing new table as new_rows for each statement execute function private.adjustments_release();
create trigger y_release_upd after update on public.order_adjustments
  referencing new table as new_rows for each statement execute function private.adjustments_release();

-- 4. Sao lưu: 27 bảng ------------------------------------------------------------------------------------------------
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'expense_categories', 'monthly_expenses', 'month_closes',
    'receivables', 'payments', 'deposit_uses', 'credit_releases', 'payment_allocations', 'contacts', 'balance_checks', 'cash_checks',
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
