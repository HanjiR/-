-- Bản hoàn chỉnh (05/12/2026, chủ chọn cách b):
--   1. "Khách đã trả ngay": tiền trừ vào chính đơn đó trước.
--   2. Còn dư thì trừ vào nợ cũ của khách, khoản nợ cũ nhất trước (như cũ).
--   3. Hết nợ mà vẫn dư: phần dư là tiền trả trước của khách, không mất.
--      Khi khách có khoản nợ mới, tiền trả trước tự trừ vào đó.
-- Tiền trả trước = tổng các khoản thu đã xác nhận (không phải tiền cọc) trừ phần đã gắn vào khoản nợ.
-- Không thêm bảng mới, không xóa gì.

alter table public.payments
  add column order_id uuid references public.orders (id);
comment on column public.payments.order_id is
  'Khoản thu này trả cho đơn nào trước (khách trả ngay lúc nhận hàng). Phần dư trừ vào nợ cũ nhất trước, còn dư nữa là tiền trả trước.';
create index payments_order_id_idx on public.payments (order_id) where order_id is not null;

-- Đơn được gắn phải cùng khách với khoản thu.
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

-- Gắn phần tiền chưa dùng của một khoản thu vào các khoản nợ:
-- trước tiên là khoản nợ của đơn được gắn (nếu có), sau đó các khoản nợ cũ nhất trước.
-- Mỗi phần chia theo tỉ lệ tiền hàng / khoản thu thêm của khoản nợ đó; phần lẻ do làm tròn tính vào tiền hàng.
-- Còn dư thì để lại: đó là tiền trả trước của khách.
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
     order by (pay.order_id is not null and rb.order_id = pay.order_id) desc, rb.arisen_on, rv.created_at, rb.id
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

-- Dùng tiền trả trước của khách cho các khoản nợ còn lại: khoản thu cũ nhất được dùng trước.
create or replace function private.apply_customer_credit(cid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p record;
begin
  for p in
    select py.id
      from public.payments py
     where py.customer_id = cid and py.status = 'confirmed' and not py.is_deposit
       and py.amount > coalesce((select sum(pa.goods_part + pa.surcharge_part)
                                   from public.payment_allocations pa where pa.payment_id = py.id), 0)
     order by py.paid_on, py.created_at, py.id
  loop
    exit when not exists (select 1 from public.receivable_balances rb
                           where rb.customer_id = cid and rb.total_outstanding > 0);
    perform private.allocate_payment(p.id);
  end loop;
end $$;

-- Có khoản nợ mới (đơn vừa giao, hoặc nợ đầu kỳ): tự trừ tiền trả trước nếu khách có.
create or replace function private.receivables_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.apply_customer_credit(new.customer_id);
  return null;
end $$;

create trigger y_after after insert on public.receivables
  for each row execute function private.receivables_after();

revoke all on function private.apply_customer_credit(uuid) from public;
revoke all on function private.receivables_after() from public;

-- Xem nhanh tiền trả trước của từng khách (theo quyền của người xem).
create view public.customer_credits with (security_invoker = true) as
select py.customer_id,
       sum(py.amount - coalesce(a.used, 0))::bigint as credit
  from public.payments py
  left join lateral (select sum(pa.goods_part + pa.surcharge_part) as used
                       from public.payment_allocations pa where pa.payment_id = py.id) a on true
 where py.status = 'confirmed' and not py.is_deposit
 group by py.customer_id
having sum(py.amount - coalesce(a.used, 0)) > 0;
comment on view public.customer_credits is 'Tiền trả trước (khách trả dư khi không còn nợ), tự trừ vào khoản nợ sau.';
revoke all on public.customer_credits from public, anon, authenticated;
grant select on public.customer_credits to authenticated;
