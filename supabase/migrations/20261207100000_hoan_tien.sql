-- HH86 Food — Hoàn tiền cho khách (chủ duyệt 07/12/2026).
--
-- Quyết định của chủ (xem docs/plan.md, 06/12 và 07/12/2026):
--   - Mỗi lần hoàn là một dòng riêng: khách, hoàn từ đâu (tiền trả trước hoặc một khoản cọc), số tiền, tiền mặt hay chuyển khoản,
--     lý do (bắt buộc), ghi chú tùy chọn (số tài khoản hoặc mã giao dịch), người làm, giờ. Không sửa, không xóa.
--   - Không hoàn quá số đang có, tính cả các lần hoàn đang chờ duyệt.
--   - Chủ: có hiệu lực ngay. Kế toán: hoàn từ tiền trả trước đến ngưỡng chủ đặt thì có hiệu lực ngay, trên ngưỡng hoặc khi
--     chủ chưa đặt ngưỡng thì chờ chủ duyệt; hoàn tiền cọc luôn chờ chủ duyệt. Bán hàng và vai trò khác: không làm được.
--   - Là tiền ra trong đối chiếu tiền tuần (theo ngày có hiệu lực, giờ Việt Nam). Không là chi phí, không trừ doanh thu.
-- Thêm:
--   1. Bảng public.refunds. Chỉ chủ duyệt hoặc từ chối dòng đang chờ, một lần.
--   2. Cột settings.refund_approval_threshold (đồng, trống = chưa đặt).
--   3. Tiền trả trước và tiền cọc còn giữ trừ đi các lần hoàn (đã có hiệu lực và đang chờ):
--      - Tiền trả trước tính chung cho cả khách (không gắn vào một khoản thu): tổng phần chưa dùng của các khoản thu thường
--        trừ đi các lần hoàn từ tiền trả trước. Máy chủ chỉ trừ tiền trả trước vào nợ trong phạm vi số đó.
--      - Hoàn cọc gắn vào khoản cọc được chọn.
--   4. Đối chiếu tiền tuần thêm tiền hoàn chuyển khoản và tiền mặt. Số thực có nhập vào là số sau khi trừ tiền hoàn,
--      nên được phép âm (tuần hoàn nhiều hơn thu).
--   5. Sao lưu: 29 bảng.
-- Không sửa dữ liệu cũ. Tiền là số nguyên, đơn vị đồng.

-- 1. Bảng hoàn tiền --------------------------------------------------------------------------------------------------
create table public.refunds (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null references public.customers (id),
  kind           text not null check (kind in ('credit', 'deposit')),
  payment_id     uuid references public.payments (id),
  amount         bigint not null check (amount > 0),
  method         text not null check (method in ('cash', 'transfer')),
  reason         text not null check (length(btrim(reason)) between 1 and 500),
  note           text check (length(note) <= 500),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decision_note  text check (length(decision_note) <= 500),
  refunded_on    date,
  decided_at     timestamptz,
  decided_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  check ((kind = 'deposit') = (payment_id is not null)),
  check ((status = 'approved') = (refunded_on is not null))
);
comment on table public.refunds is
  'Hoàn tiền cho khách (07/12/2026): từ tiền trả trước (kind = credit) hoặc một khoản cọc (kind = deposit, payment_id). Không sửa số, không xóa; chỉ chủ duyệt hoặc từ chối dòng đang chờ.';
comment on column public.refunds.note is 'Ghi chú tùy chọn: số tài khoản hoặc mã giao dịch.';
comment on column public.refunds.refunded_on is 'Ngày có hiệu lực (giờ Việt Nam), dùng cho đối chiếu tiền tuần. Trống khi chưa duyệt hoặc bị từ chối.';
create index refunds_customer_idx on public.refunds (customer_id);
create index refunds_payment_idx on public.refunds (payment_id) where payment_id is not null;
create index refunds_refunded_on_idx on public.refunds (refunded_on) where refunded_on is not null;
create index refunds_created_by_idx on public.refunds (created_by);
create index refunds_decided_by_idx on public.refunds (decided_by);

-- 2. Ngưỡng ----------------------------------------------------------------------------------------------------------
alter table public.settings add column refund_approval_threshold bigint check (refund_approval_threshold >= 0);
comment on column public.settings.refund_approval_threshold is
  'Ngưỡng hoàn tiền kế toán tự làm (đồng). Trống: mọi lần kế toán hoàn đều chờ chủ duyệt. Hoàn cọc luôn chờ chủ duyệt.';

-- 3. Tiền trả trước và tiền cọc còn trống ------------------------------------------------------------------------
-- Tiền trả trước còn trống của khách: phần chưa dùng của các khoản thu thường (đã xác nhận) trừ các lần hoàn từ tiền trả trước
-- đã có hiệu lực hoặc đang chờ.
create or replace function private.credit_free(cid uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(py.amount) from public.payments py
                     where py.customer_id = cid and py.status = 'confirmed' and not py.is_deposit), 0)
        - coalesce((select sum(pa.goods_part + pa.surcharge_part) from public.payment_allocations pa
                      join public.payments py on py.id = pa.payment_id
                     where py.customer_id = cid and py.status = 'confirmed' and not py.is_deposit), 0)
        - coalesce((select sum(rf.amount) from public.refunds rf
                     where rf.customer_id = cid and rf.kind = 'credit' and rf.status in ('approved', 'pending')), 0))::bigint
$$;
revoke all on function private.credit_free(uuid) from public;
grant execute on function private.credit_free(uuid) to authenticated;

-- Cọc còn trống: trừ thêm các lần hoàn cọc đã có hiệu lực hoặc đang chờ.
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
       - coalesce((select sum(rf.amount) from public.refunds rf
                    where rf.payment_id = pid and rf.status in ('approved', 'pending')), 0)
$$;

-- Ghi thu: chỉ trừ vào nợ trong phạm vi tiền trả trước còn trống của khách (phần đã hoàn hoặc đang chờ hoàn thì giữ lại).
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

  remaining := least(pay.amount - coalesce(
    (select sum(pa.goods_part + pa.surcharge_part) from public.payment_allocations pa where pa.payment_id = pid), 0),
    private.credit_free(pay.customer_id));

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
    exit when private.credit_free(cid) <= 0
           or not exists (select 1 from public.receivable_balances rb
                           where rb.customer_id = cid and rb.total_outstanding > 0);
    perform private.allocate_payment(p.id);
  end loop;
end $$;

-- Chặn ở lớp cuối: tiền khoản thu thường trừ vào nợ không vượt tiền trả trước còn trống của khách.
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
  if not pay.is_deposit and new.goods_part + new.surcharge_part > private.credit_free(pay.customer_id) then
    raise exception 'HH86_OVER_ALLOCATED' using hint = 'Phần tiền này đã hoàn hoặc đang chờ hoàn cho khách.';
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

-- 1b. Quy tắc của bảng hoàn tiền -------------------------------------------------------------------------------
create or replace function private.refunds_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r      text := private.effective_role();
  pay    record;
  avail  bigint;
  lim    bigint;
begin
  if tg_op = 'INSERT' then
    if r not in ('owner', 'accountant', 'system') then
      raise exception 'HH86_REFUND_NOT_ALLOWED';
    end if;
    new.reason := btrim(coalesce(new.reason, ''));
    if new.reason = '' then
      raise exception 'HH86_REFUND_REASON_REQUIRED';
    end if;
    new.note := nullif(btrim(new.note), '');
    if new.kind = 'deposit' then
      select * into pay from public.payments where id = new.payment_id;
      if pay.id is null or not pay.is_deposit then
        raise exception 'HH86_NOT_DEPOSIT';
      end if;
      if pay.status <> 'confirmed' then
        raise exception 'HH86_DEPOSIT_NOT_CONFIRMED';
      end if;
      new.customer_id := pay.customer_id;
    elsif new.payment_id is not null then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    -- Hai lần hoàn cùng lúc cho một khách: lần sau chờ lần trước xong rồi mới tính số còn lại.
    perform 1 from public.customers c where c.id = new.customer_id for update;
    avail := case when new.kind = 'deposit' then private.deposit_free(new.payment_id, null)
                  else private.credit_free(new.customer_id) end;
    if new.amount > coalesce(avail, 0) then
      raise exception 'HH86_REFUND_EXCEEDS' using hint = 'Số hoàn lớn hơn số khách đang có (đã trừ các lần hoàn đang chờ).';
    end if;
    lim := (select s.refund_approval_threshold from public.settings s where s.id = 1);
    if new.status = 'approved'
       and (r in ('owner', 'system')
            or (r = 'accountant' and new.kind = 'credit' and lim is not null and new.amount <= lim)) then
      new.decided_by := auth.uid();
      new.decided_at := now();
      new.refunded_on := private.vn_today();
    else
      new.status := 'pending';
      new.decided_by := null;
      new.decided_at := null;
      new.refunded_on := null;
    end if;
    new.decision_note := null;
    return new;
  end if;

  -- UPDATE: chỉ chủ duyệt hoặc từ chối một lần hoàn đang chờ, một lần.
  if old.status <> 'pending' or new.status = 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new),
                                 array['status', 'decision_note', 'decided_at', 'decided_by', 'refunded_on']) then
    raise exception 'HH86_REFUND_LOCKED';
  end if;
  if r not in ('owner', 'system') then
    raise exception 'HH86_OWNER_APPROVAL_REQUIRED';
  end if;
  new.decision_note := nullif(btrim(new.decision_note), '');
  new.decided_by := auth.uid();
  new.decided_at := now();
  new.refunded_on := case when new.status = 'approved' then private.vn_today() end;
  return new;
end $$;

-- Từ chối một lần hoàn từ tiền trả trước: phần tiền giữ lại được trả về, tự trừ vào nợ còn lại của khách (quy tắc cũ).
create or replace function private.refunds_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'rejected' and old.status = 'pending' and new.kind = 'credit' then
    perform private.apply_customer_credit(new.customer_id);
  end if;
  return null;
end $$;
revoke all on function private.refunds_after() from public;

create trigger a_block_delete before delete on public.refunds
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.refunds
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.refunds
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.refunds
  for each row execute function private.refunds_guard();
create trigger y_after after update on public.refunds
  for each row execute function private.refunds_after();
create trigger z_audit after insert or update on public.refunds
  for each row execute function private.audit();

alter table public.refunds enable row level security;
grant select, insert, update on public.refunds to authenticated;
create policy refunds_select on public.refunds for select to authenticated
  using (private.can_see_customer(customer_id));
create policy refunds_insert on public.refunds for insert to authenticated
  with check (private.has_role('owner', 'accountant'));
create policy refunds_update on public.refunds for update to authenticated
  using (private.has_role('owner'))
  with check (private.has_role('owner'));

-- 3b. Bảng xem: tiền trả trước và cọc đang giữ trừ các lần hoàn ----------------------------------------------
create or replace view public.customer_credits with (security_invoker = true) as
select x.customer_id,
       (x.free - coalesce(r.reserved, 0))::bigint as credit,
       coalesce(r.pending, 0)::bigint as refund_pending
  from (select py.customer_id, sum(py.amount - coalesce(a.used, 0)) as free
          from public.payments py
          left join lateral (select sum(pa.goods_part + pa.surcharge_part) as used
                               from public.payment_allocations pa where pa.payment_id = py.id) a on true
         where py.status = 'confirmed' and not py.is_deposit
         group by py.customer_id) x
  left join lateral (select sum(rf.amount) filter (where rf.status in ('approved', 'pending')) as reserved,
                            sum(rf.amount) filter (where rf.status = 'pending') as pending
                       from public.refunds rf where rf.customer_id = x.customer_id and rf.kind = 'credit') r on true
 where x.free - coalesce(r.reserved, 0) > 0 or coalesce(r.pending, 0) > 0;
comment on view public.customer_credits is
  'Tiền trả trước (khách trả dư), đã trừ các lần hoàn từ tiền trả trước (có hiệu lực và đang chờ). refund_pending = số đang chờ duyệt hoàn.';

create or replace view public.deposits_held with (security_invoker = true) as
select py.id as payment_id,
       py.customer_id,
       py.order_id,
       py.paid_on,
       py.amount,
       coalesce(a.used, 0)::bigint as used,
       coalesce(p.pending, 0)::bigint as pending,
       (py.amount - coalesce(a.used, 0) - coalesce(r.reserved, 0))::bigint as held,
       coalesce(r.refunded, 0)::bigint as refunded,
       coalesce(r.pending, 0)::bigint as refund_pending
  from public.payments py
  left join lateral (select sum(pa.goods_part + pa.surcharge_part) as used
                       from public.payment_allocations pa where pa.payment_id = py.id) a on true
  left join lateral (select sum(u.amount) as pending
                       from public.deposit_uses u where u.payment_id = py.id and u.status = 'pending') p on true
  left join lateral (select sum(rf.amount) filter (where rf.status in ('approved', 'pending')) as reserved,
                            sum(rf.amount) filter (where rf.status = 'approved') as refunded,
                            sum(rf.amount) filter (where rf.status = 'pending') as pending
                       from public.refunds rf where rf.payment_id = py.id) r on true
 where py.is_deposit and py.status = 'confirmed'
   and (py.amount - coalesce(a.used, 0) - coalesce(r.reserved, 0) > 0 or coalesce(r.pending, 0) > 0);
comment on view public.deposits_held is
  'Tiền cọc đang giữ: số cọc đã xác nhận trừ phần đã trừ vào nợ và các lần hoàn cọc (có hiệu lực và đang chờ). pending = số đang chờ duyệt trừ; refund_pending = số đang chờ duyệt hoàn.';

-- 4. Đối chiếu tiền tuần: tiền hoàn là tiền ra ---------------------------------------------------------------
alter table public.cash_checks add column refund_transfer_app bigint not null default 0;
alter table public.cash_checks add column refund_cash_app bigint not null default 0;
alter table public.cash_checks drop constraint cash_checks_transfer_actual_check;
alter table public.cash_checks drop constraint cash_checks_cash_actual_check;
comment on column public.cash_checks.refund_transfer_app is 'Tiền hoàn cho khách bằng chuyển khoản trong tuần theo app (có hiệu lực), máy chủ tính lúc ghi.';
comment on column public.cash_checks.refund_cash_app is 'Tiền hoàn cho khách bằng tiền mặt trong tuần theo app (có hiệu lực), máy chủ tính lúc ghi.';
comment on column public.cash_checks.transfer_actual is 'Chuyển khoản thực có trong tuần theo sao kê: tiền vào (gồm cọc) trừ tiền hoàn. Có thể âm. Người đối chiếu nhập.';
comment on column public.cash_checks.cash_actual is 'Tiền mặt thực có trong tuần: tiền vào (gồm cọc) trừ tiền hoàn. Có thể âm. Người đối chiếu nhập.';

drop function public.hh86_tien_tuan(date);
drop function private.week_cash(date);
create function private.week_cash(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint,
               refund_transfer bigint, refund_cash bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount) filter (where not is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where not is_deposit and method = 'cash'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'cash'), 0)::bigint,
         (select coalesce(sum(rf.amount) filter (where rf.method = 'transfer'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6),
         (select coalesce(sum(rf.amount) filter (where rf.method = 'cash'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6)
    from public.payments
   where status = 'confirmed' and paid_on between ws and ws + 6
$$;
revoke all on function private.week_cash(date) from public;
grant execute on function private.week_cash(date) to authenticated;

create function public.hh86_tien_tuan(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint,
               refund_transfer bigint, refund_cash bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return query select * from private.week_cash(ws);
end $$;
revoke all on function public.hh86_tien_tuan(date) from public, anon;
grant execute on function public.hh86_tien_tuan(date) to authenticated;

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
  new.refund_transfer_app := w.refund_transfer;
  new.refund_cash_app := w.refund_cash;
  new.note := nullif(btrim(new.note), '');
  if (new.transfer_actual <> w.pay_transfer + w.deposit_transfer - w.refund_transfer
      or new.cash_actual <> w.pay_cash + w.deposit_cash - w.refund_cash)
     and new.note is null then
    raise exception 'HH86_NOTE_REQUIRED' using hint = 'Lệch thì cần ghi lý do.';
  end if;
  return new;
end $$;

-- 5. Sao lưu: 29 bảng ------------------------------------------------------------------------------------------------
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'expense_categories', 'monthly_expenses', 'month_closes',
    'receivables', 'delivery_reversals', 'payments', 'deposit_uses', 'credit_releases', 'refunds', 'payment_allocations',
    'contacts', 'balance_checks', 'cash_checks', 'backup_log', 'audit_log'];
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
