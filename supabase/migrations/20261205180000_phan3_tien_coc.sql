-- HH86 Food — Phần 3: tiền cọc và chỉ định đơn khi ghi thu (chủ duyệt 05/12/2026).
-- Quyết định của chủ (xem docs/plan.md, 05/12/2026):
--   1-2. Ghi thu: mặc định tự trừ nợ cũ nhất; có thể chỉ định 1 đơn (dùng cột payments.order_id đã có).
--        Tiền dư trừ tiếp nợ cũ nhất, hết nợ thì thành tiền trả trước. Máy chủ đã làm đúng như vậy từ trước: không đổi.
--   3.   Trừ cọc vào nợ: chủ, kế toán làm thẳng; bán hàng gửi yêu cầu, chờ chủ hoặc kế toán duyệt.
--   4.   Cọc gắn được vào đơn chưa giao (dùng lại cột payments.order_id). Khi giao, app chỉ nhắc, không tự trừ.
--   5.   Khoản thu do bán hàng ghi (cả cọc) chờ chủ hoặc kế toán xác nhận: máy chủ đã cho phép từ trước, không đổi.
--   6.   Hoàn cọc: để sau.
-- Thêm:
--   1. Quy tắc: cọc chỉ gắn vào đơn chưa giao, chưa hủy.
--   2. Bảng public.deposit_uses ("lần trừ cọc"). Không xóa; chỉ duyệt hoặc từ chối dòng đang chờ.
--   3. Tiền cọc chỉ được gắn vào khoản nợ qua một lần trừ cọc đã duyệt (chặn gắn tay).
--   4. Bảng xem public.deposits_held ("cọc đang giữ"): chỉ tính từ dữ liệu có sẵn, không lưu gì thêm.
--   5. Sao lưu: thêm deposit_uses (19 bảng).
--   6. Sửa lỗi cũ: tiền chỉ định cho một đơn bị trừ vào nợ đầu kỳ trước (mục 1b).
-- Không xóa gì. Tiền là số nguyên, đơn vị đồng.

-- 1. Khoản thu: cọc chỉ gắn vào đơn chưa giao, chưa hủy ---------------------------------------
create or replace function private.payments_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    if new.order_id is not null
       and not exists (select 1 from public.orders o where o.id = new.order_id and o.customer_id = new.customer_id) then
      raise exception 'HH86_CUSTOMER_MISMATCH';
    end if;
    if new.is_deposit and new.order_id is not null
       and not exists (select 1 from public.orders o where o.id = new.order_id and o.status in ('draft', 'confirmed')) then
      raise exception 'HH86_DEPOSIT_ORDER_CLOSED' using hint = 'Tiền cọc chỉ gắn vào đơn chưa giao, chưa hủy.';
    end if;
    new.note := nullif(btrim(new.note), '');
    if r in ('owner', 'accountant', 'system') and new.status = 'confirmed' then
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
    else
      -- Bán hàng ghi tiền thu: luôn chờ xác nhận.
      new.status := 'pending';
      new.confirmed_by := null;
      new.confirmed_at := null;
    end if;
    return new;
  end if;

  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'confirmed_by', 'confirmed_at', 'note']) then
    raise exception 'HH86_PAYMENT_LOCKED';
  end if;
  if new.status <> old.status then
    new.confirmed_by := auth.uid();
    new.confirmed_at := now();
  end if;
  return new;
end $$;

-- 1b. Sửa lỗi cũ (phát hiện 05/12/2026 khi kiểm thử phần 3): khách có nợ đầu kỳ (không gắn đơn) thì tiền
--     "trả cho đơn này" bị trừ vào nợ đầu kỳ trước, vì phép so sánh với ô đơn trống cho kết quả trống và được xếp lên đầu.
--     Giờ đơn được chỉ định luôn đứng đầu, rồi nợ cũ nhất trước. Các phần khác giữ nguyên.
create or replace function private.allocate_payment(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pay        record;
  remaining  bigint;
  b          record;
  x          bigint;
  s_part     bigint;
begin
  select * into pay from public.payments where id = pid for update;
  if pay.status <> 'confirmed' or pay.is_deposit then
    return;
  end if;

  remaining := pay.amount - coalesce(
    (select sum(pa.goods_part + pa.surcharge_part) from public.payment_allocations pa where pa.payment_id = pid), 0);

  for b in
    select rb.*
      from public.receivable_balances rb
      join public.receivables rv on rv.id = rb.id
     where rb.customer_id = pay.customer_id and rb.total_outstanding > 0
     order by coalesce(rb.order_id = pay.order_id, false) desc, rb.arisen_on, rv.created_at, rb.id
  loop
    exit when remaining <= 0;
    x := least(remaining, b.total_outstanding);
    s_part := floor(x::numeric * greatest(b.surcharge_outstanding, 0) / b.total_outstanding)::bigint;
    s_part := least(s_part, greatest(b.surcharge_outstanding, 0));
    insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part)
    values (pid, b.id, x - s_part, s_part);
    remaining := remaining - x;
  end loop;
end $$;

-- 2. Bảng lần trừ cọc ------------------------------------------------------------------------
create table public.deposit_uses (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers (id),
  payment_id   uuid not null references public.payments (id),
  order_id     uuid references public.orders (id),
  amount       bigint not null check (amount > 0),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note         text check (length(note) <= 500),
  decided_by   uuid references public.profiles (id),
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid()
);
comment on table public.deposit_uses is
  'Lần trừ cọc vào nợ. Chủ, kế toán ghi là trừ ngay; bán hàng ghi thì chờ chủ hoặc kế toán duyệt. Không sửa số, không xóa.';
comment on column public.deposit_uses.payment_id is 'Khoản cọc được trừ (payments.is_deposit = true).';
comment on column public.deposit_uses.order_id is 'Đơn được trừ trước (mặc định là đơn gắn với khoản cọc). Còn lại trừ nợ cũ nhất trước.';
comment on column public.deposit_uses.customer_id is 'Do máy chủ điền theo khoản cọc.';
create index deposit_uses_payment_idx on public.deposit_uses (payment_id);
create index deposit_uses_customer_idx on public.deposit_uses (customer_id);
create index deposit_uses_order_idx on public.deposit_uses (order_id) where order_id is not null;
create index deposit_uses_decided_by_idx on public.deposit_uses (decided_by);
create index deposit_uses_created_by_idx on public.deposit_uses (created_by);

-- Tổng nợ còn lại của khách.
create or replace function private.customer_debt(cid uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(rb.total_outstanding) filter (where rb.total_outstanding > 0), 0)::bigint
    from public.receivable_balances rb where rb.customer_id = cid
$$;

-- Số cọc còn trừ được của một khoản cọc: số cọc trừ đi các lần trừ đã duyệt hoặc đang chờ (không tính lần đang xét).
create or replace function private.deposit_free(pid uuid, skip uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select (select py.amount from public.payments py where py.id = pid)
       - coalesce((select sum(u.amount) from public.deposit_uses u
                    where u.payment_id = pid and u.status in ('approved', 'pending') and u.id is distinct from skip), 0)
$$;

create or replace function private.deposit_uses_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r   text := private.effective_role();
  pay record;
begin
  if tg_op = 'INSERT' then
    select * into pay from public.payments where id = new.payment_id;
    if pay.id is null or not pay.is_deposit then
      raise exception 'HH86_NOT_DEPOSIT';
    end if;
    if pay.status <> 'confirmed' then
      raise exception 'HH86_DEPOSIT_NOT_CONFIRMED' using hint = 'Khoản cọc phải được chủ hoặc kế toán xác nhận trước.';
    end if;
    new.customer_id := pay.customer_id;
    new.order_id := coalesce(new.order_id, pay.order_id);
    if new.order_id is not null
       and not exists (select 1 from public.orders o where o.id = new.order_id and o.customer_id = new.customer_id) then
      raise exception 'HH86_CUSTOMER_MISMATCH';
    end if;
    new.note := nullif(btrim(new.note), '');
    if new.amount > private.deposit_free(new.payment_id, new.id) then
      raise exception 'HH86_DEPOSIT_EXCEEDS' using hint = 'Số trừ lớn hơn số cọc còn giữ.';
    end if;
    if new.amount > private.customer_debt(new.customer_id) then
      raise exception 'HH86_DEPOSIT_OVER_DEBT' using hint = 'Số trừ lớn hơn số khách đang nợ.';
    end if;
    if r in ('owner', 'accountant', 'system') and new.status = 'approved' then
      new.decided_by := auth.uid();
      new.decided_at := now();
    else
      new.status := 'pending';
      new.decided_by := null;
      new.decided_at := null;
    end if;
    return new;
  end if;

  -- UPDATE: chỉ duyệt hoặc từ chối một lần trừ đang chờ; chỉ chủ, kế toán.
  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'decided_by', 'decided_at']) then
    raise exception 'HH86_DEPOSIT_USE_LOCKED';
  end if;
  if r not in ('owner', 'accountant', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if new.status = 'approved' and new.amount > private.customer_debt(new.customer_id) then
    -- Nợ có thể đã giảm từ lúc bán hàng gửi yêu cầu.
    raise exception 'HH86_DEPOSIT_OVER_DEBT' using hint = 'Khách đã trả bớt; số trừ lớn hơn số đang nợ. Từ chối và gửi lại số mới.';
  end if;
  if new.status <> old.status then
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  return new;
end $$;

-- Trừ cọc: gắn tiền từ khoản cọc vào các khoản nợ: đơn được chọn trước, rồi nợ cũ nhất trước.
-- Chia tiền hàng / khoản thu thêm theo tỉ lệ như khi ghi thu.
create or replace function private.apply_deposit_use(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u          record;
  remaining  bigint;
  b          record;
  x          bigint;
  s_part     bigint;
begin
  select * into u from public.deposit_uses where id = uid;
  if u.status <> 'approved' then
    return;
  end if;
  remaining := u.amount;
  for b in
    select rb.*
      from public.receivable_balances rb
      join public.receivables rv on rv.id = rb.id
     where rb.customer_id = u.customer_id and rb.total_outstanding > 0
     order by coalesce(rb.order_id = u.order_id, false) desc, rb.arisen_on, rv.created_at, rb.id
  loop
    exit when remaining <= 0;
    x := least(remaining, b.total_outstanding);
    s_part := floor(x::numeric * greatest(b.surcharge_outstanding, 0) / b.total_outstanding)::bigint;
    s_part := least(s_part, greatest(b.surcharge_outstanding, 0));
    insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part)
    values (u.payment_id, b.id, x - s_part, s_part);
    remaining := remaining - x;
  end loop;
  if remaining > 0 then
    raise exception 'HH86_DEPOSIT_OVER_DEBT';
  end if;
end $$;

create or replace function private.deposit_uses_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    perform private.apply_deposit_use(new.id);
  end if;
  return null;
end $$;

create trigger a_block_delete before delete on public.deposit_uses
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.deposit_uses
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.deposit_uses
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.deposit_uses
  for each row execute function private.deposit_uses_guard();
create trigger y_after after insert or update on public.deposit_uses
  for each row execute function private.deposit_uses_after();
create trigger z_audit after insert or update on public.deposit_uses
  for each row execute function private.audit();

revoke all on function private.customer_debt(uuid) from public;
revoke all on function private.deposit_free(uuid, uuid) from public;
revoke all on function private.apply_deposit_use(uuid) from public;
revoke all on function private.deposit_uses_after() from public;
grant execute on function private.customer_debt(uuid) to authenticated;
grant execute on function private.deposit_free(uuid, uuid) to authenticated;

-- Phân quyền: xem theo quyền xem khách; chủ, kế toán ghi và duyệt; bán hàng chỉ gửi yêu cầu cho khách mình phụ trách.
alter table public.deposit_uses enable row level security;
grant select, insert, update on public.deposit_uses to authenticated;
create policy deposit_uses_select on public.deposit_uses for select to authenticated
  using (private.can_see_customer(customer_id));
create policy deposit_uses_insert on public.deposit_uses for insert to authenticated
  with check (private.has_role('owner', 'accountant')
              or (private.has_role('sales') and private.can_see_customer(customer_id)));
create policy deposit_uses_update on public.deposit_uses for update to authenticated
  using (private.has_role('owner', 'accountant'))
  with check (private.has_role('owner', 'accountant'));

-- 3. Tiền cọc chỉ vào khoản nợ qua lần trừ cọc đã duyệt ------------------------------------------
create or replace function private.allocations_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  pay   record;
  used  bigint;
  bal   record;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_ALLOCATION_LOCKED';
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
                  where u.payment_id = pay.id and u.status = 'approved'), 0) then
    raise exception 'HH86_DEPOSIT_USE_REQUIRED' using hint = 'Tiền cọc chỉ trừ vào nợ qua nút Trừ cọc vào nợ.';
  end if;
  if new.goods_part > greatest(bal.goods_outstanding, 0)
     or new.surcharge_part > greatest(bal.surcharge_outstanding, 0) then
    raise exception 'HH86_OVER_ALLOCATED';
  end if;
  return new;
end $$;

-- 4. Bảng xem cọc đang giữ ------------------------------------------------------------------------
create view public.deposits_held with (security_invoker = true) as
select py.id as payment_id,
       py.customer_id,
       py.order_id,
       py.paid_on,
       py.amount,
       coalesce(a.used, 0)::bigint as used,
       coalesce(p.pending, 0)::bigint as pending,
       (py.amount - coalesce(a.used, 0))::bigint as held
  from public.payments py
  left join lateral (select sum(pa.goods_part + pa.surcharge_part) as used
                       from public.payment_allocations pa where pa.payment_id = py.id) a on true
  left join lateral (select sum(u.amount) as pending
                       from public.deposit_uses u where u.payment_id = py.id and u.status = 'pending') p on true
 where py.is_deposit and py.status = 'confirmed' and py.amount - coalesce(a.used, 0) > 0;
comment on view public.deposits_held is 'Tiền cọc đang giữ: số cọc đã xác nhận trừ đi phần đã trừ vào nợ. pending = số đang chờ duyệt trừ.';
revoke all on public.deposits_held from public, anon, authenticated;
grant select on public.deposits_held to authenticated;

-- 5. Sao lưu: thêm deposit_uses (19 bảng) ---------------------------------------------------------
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  fp json;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_adjustments', 'receivables', 'payments',
    'deposit_uses', 'payment_allocations', 'contacts', 'backup_log', 'audit_log'];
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
