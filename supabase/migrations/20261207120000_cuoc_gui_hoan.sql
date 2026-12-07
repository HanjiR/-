-- HH86 Food — Bước 3a: lý do chọn sẵn, loại hủy, "Cước gửi/hoàn", phí ship thu của khách (chủ duyệt 07/12/2026).
--
-- Không xóa dòng nào, không sửa dữ liệu cũ. Dòng cũ không có mã lý do / loại hủy / ngày hủy: hiện N/A.
--   1. Mã lý do chọn sẵn (changed_mind, no_answer, wrong_address, defective, late, other) cho:
--      orders.cancel_reason_code (hủy đơn), order_adjustments.reason_code (chỉ dòng trả hàng),
--      delivery_reversals.reason_code. Ô chữ lý do cũ giữ làm ghi chú (vẫn bắt buộc như trước).
--   2. orders.cancel_kind (before_delivery = hủy trước giao, failed_delivery = giao không thành) và
--      orders.cancelled_at (máy chủ ghi lúc đơn chuyển sang Đã hủy). delivery_reversals.cancel_kind chép sang đơn khi duyệt.
--   3. Bảng mới public.return_shippings ("Cước gửi/hoàn"), 3 trường hợp:
--        customer_paid  = khách tự trả nhà xe: không tiền, công nợ và chi phí không đổi;
--        shop_billed    = HH86 trả hộ, khách chịu: chi phí của đơn + khoản nợ phí đúng bằng số đó ("Phí ship thu của khách");
--        shop_absorbed  = HH86 trả và chịu: chỉ chi phí của đơn.
--      Có cách trả nhà xe (tiền mặt / chuyển khoản), tính theo ngày ghi (giờ Việt Nam). Chỉ chủ ghi.
--      Không sửa, không xóa; ghi sai thì chủ "Bỏ dòng cước" có lý do: khoản nợ phí (nếu có) thôi tính,
--      tiền khách đã trả cho khoản đó chuyển theo cách Bước 1 (tiền trả thường thành trả trước).
--      Kế toán xem (cần cho đối chiếu tiền), bán hàng xem dòng của khách mình phụ trách, marketing không xem.
--   4. Khoản nợ (receivables): loại mới 'fee' gắn với đơn và dòng cước (cột shipping_id). Mỗi đơn vẫn chỉ một khoản nợ
--      tiền hàng đang tính (chỉ mục duy nhất giới hạn ở loại 'order'). Khoản phí không có thu thêm 4,5%.
--   5. Chi phí phát sinh (xốp, đá…) ghi được trên đơn đã hủy.
--   6. Lãi tháng: + "Phí ship thu của khách" (dòng riêng, chờ xác nhận thuế); chi phí của đơn gồm thêm
--      cước mất và chi phí của đơn hủy (theo ngày hủy) và cước gửi/hoàn (theo ngày ghi).
--   7. Đối chiếu tiền tuần: 2 cột cước gửi/hoàn (chuyển khoản, tiền mặt) là tiền ra.
--   8. Sao lưu: 30 bảng.

-- 1 + 2. Mã lý do, loại hủy, ngày hủy -----------------------------------------------------------------------------
alter table public.orders
  add column cancel_reason_code text check (cancel_reason_code in ('changed_mind', 'no_answer', 'wrong_address', 'defective', 'late', 'other')),
  add column cancel_kind text check (cancel_kind in ('before_delivery', 'failed_delivery')),
  add column cancelled_at timestamptz;
comment on column public.orders.cancel_reason_code is 'Mã lý do hủy (07/12/2026). Trống ở đơn cũ = "Lý do cũ (ghi chữ)". cancel_reason giữ làm ghi chú.';
comment on column public.orders.cancel_kind is 'Loại hủy: before_delivery = hủy trước giao; failed_delivery = giao không thành. Trống ở đơn cũ = N/A.';
comment on column public.orders.cancelled_at is 'Giờ đơn chuyển sang Đã hủy. Máy chủ ghi, không gõ tay. Chi phí của đơn hủy tính vào tháng của ngày này (giờ Việt Nam).';

alter table public.order_adjustments
  add column reason_code text check (reason_code in ('changed_mind', 'no_answer', 'wrong_address', 'defective', 'late', 'other')),
  add constraint order_adjustments_reason_code_return check (reason_code is null or kind = 'return');
comment on column public.order_adjustments.reason_code is 'Mã lý do trả hàng (07/12/2026), chỉ cho dòng trả hàng. reason giữ làm ghi chú.';

alter table public.delivery_reversals
  add column reason_code text check (reason_code in ('changed_mind', 'no_answer', 'wrong_address', 'defective', 'late', 'other')),
  add column cancel_kind text check (cancel_kind in ('before_delivery', 'failed_delivery')),
  add constraint delivery_reversals_cancel_kind_only_cancel check (cancel_kind is null or kind = 'cancel_order');
comment on column public.delivery_reversals.reason_code is 'Mã lý do (07/12/2026). reason giữ làm ghi chú.';
comment on column public.delivery_reversals.cancel_kind is 'Loại hủy (chỉ khi hủy cả đơn), chép sang đơn khi duyệt.';

create index orders_cancelled_at_idx on public.orders (cancelled_at) where cancelled_at is not null;

-- Quy tắc hủy đơn: như 20261205160000, thêm ngày hủy do máy chủ ghi, mã lý do và loại hủy.
create or replace function private.orders_cancel_check() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  new.cancel_reason := nullif(btrim(new.cancel_reason), '');
  -- Ngày hủy: ghi đúng lúc chuyển sang Đã hủy, không ai gõ tay được.
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
  else
    new.cancelled_at := old.cancelled_at;
  end if;
  if r = 'system' then
    return new;
  end if;
  -- Hủy đơn, hoặc gửi yêu cầu hủy: phải có lý do.
  if (new.status = 'cancelled' and old.status <> 'cancelled')
     or (new.cancel_requested_at is not null and old.cancel_requested_at is null) then
    if new.cancel_reason is null then
      raise exception 'HH86_CANCEL_REASON_REQUIRED';
    end if;
  end if;
  -- Mã lý do và loại hủy chỉ đổi được khi đơn chưa hủy (hoặc ngay lúc hủy / gửi yêu cầu hủy).
  if (new.cancel_reason_code, new.cancel_kind) is distinct from (old.cancel_reason_code, old.cancel_kind)
     and old.status in ('cancelled', 'delivered') and coalesce(current_setting('hh86.reversal', true), '') = '' then
    raise exception 'HH86_ORDER_LOCKED';
  end if;
  -- Giao đơn mà mọi dòng đều đã bỏ: chặn.
  if new.status = 'delivered' and old.status <> 'delivered'
     and not exists (select 1 from public.order_lines l where l.order_id = new.id and l.removed_at is null) then
    raise exception 'HH86_EMPTY_ORDER';
  end if;
  return new;
end $$;

-- Tạo đơn: các cột hủy luôn trống.
create or replace function private.orders_cancel_init() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.cancelled_at := null;
  new.cancel_kind := null;
  new.cancel_reason_code := null;
  return new;
end $$;
create trigger d_cancel_init before insert on public.orders
  for each row execute function private.orders_cancel_init();
revoke all on function private.orders_cancel_init() from public;

-- 4. Khoản nợ phí -----------------------------------------------------------------------------------------------
-- (Bảng dòng cước tạo trước để khoản nợ tham chiếu được.)
create table public.return_shippings (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id),
  customer_id    uuid not null references public.customers (id),
  adjustment_id  uuid references public.order_adjustments (id),
  reversal_id    uuid references public.delivery_reversals (id),
  payer_case     text not null check (payer_case in ('customer_paid', 'shop_billed', 'shop_absorbed')),
  amount         bigint check (amount > 0),
  method         text check (method in ('cash', 'transfer')),
  recorded_on    date not null default private.vn_today(),
  note           text check (length(note) <= 500),
  voided_at      timestamptz,
  voided_by      uuid,
  void_reason    text check (length(void_reason) <= 500),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  check ((payer_case = 'customer_paid') = (amount is null)),
  check ((amount is null) = (method is null)),
  check ((voided_at is null) = (void_reason is null))
);
comment on table public.return_shippings is
  'Cước gửi/hoàn (07/12/2026). customer_paid: khách tự trả nhà xe (không tiền); shop_billed: HH86 trả hộ, khách chịu '
  '(chi phí của đơn + khoản nợ phí cùng số); shop_absorbed: HH86 trả và chịu (chỉ chi phí). Tính theo ngày ghi. '
  'Chỉ chủ ghi; không sửa, không xóa; ghi sai thì "Bỏ dòng cước" có lý do.';
comment on column public.return_shippings.method is 'HH86 trả nhà xe bằng tiền mặt (cash) hay chuyển khoản (transfer): tiền ra trong đối chiếu tiền tuần.';
comment on column public.return_shippings.recorded_on is 'Ngày ghi cước (giờ Việt Nam), máy chủ ghi. Lãi tháng và đối chiếu tiền tính theo ngày này.';
create index return_shippings_order_idx on public.return_shippings (order_id);
create index return_shippings_customer_idx on public.return_shippings (customer_id);
create index return_shippings_recorded_idx on public.return_shippings (recorded_on);
create index return_shippings_adjustment_idx on public.return_shippings (adjustment_id);
create index return_shippings_reversal_idx on public.return_shippings (reversal_id);
create index return_shippings_created_by_idx on public.return_shippings (created_by);

alter table public.receivables drop constraint receivables_source_kind_check;
alter table public.receivables add constraint receivables_source_kind_check check (source_kind in ('order', 'opening', 'fee'));
alter table public.receivables drop constraint receivables_check;
alter table public.receivables add constraint receivables_check check ((source_kind = 'opening') = (order_id is null));
alter table public.receivables add column shipping_id uuid references public.return_shippings (id);
alter table public.receivables add constraint receivables_fee_shipping check ((source_kind = 'fee') = (shipping_id is not null));
comment on column public.receivables.shipping_id is 'Khoản nợ phí (source_kind fee): dòng Cước gửi/hoàn đã tạo ra nó ("Phí ship thu của khách").';
create index receivables_shipping_idx on public.receivables (shipping_id) where shipping_id is not null;
drop index public.receivables_order_live;
create unique index receivables_order_live on public.receivables (order_id) where voided_at is null and source_kind = 'order';

-- Điều chỉnh của đơn chỉ cộng vào khoản nợ tiền hàng, không cộng vào khoản nợ phí.
create or replace view public.receivable_balances with (security_invoker = true) as
 select r.id,
    r.customer_id,
    r.order_id,
    r.source_kind,
    r.arisen_on,
    r.due_on,
    r.promised_pay_on,
    r.reconcile_status,
    case when r.voided_at is null then r.goods_amount::numeric + coalesce(a.goods, 0) else 0 end as goods_due,
    case when r.voided_at is null then r.surcharge_amount::numeric + coalesce(a.surcharge, 0) else 0 end as surcharge_due,
    coalesce(p.goods, 0) as goods_paid,
    coalesce(p.surcharge, 0) as surcharge_paid,
    case when r.voided_at is null then r.goods_amount::numeric + coalesce(a.goods, 0) else 0 end - coalesce(p.goods, 0) as goods_outstanding,
    case when r.voided_at is null then r.surcharge_amount::numeric + coalesce(a.surcharge, 0) else 0 end - coalesce(p.surcharge, 0) as surcharge_outstanding,
    case when r.voided_at is null then r.total_amount::numeric + coalesce(a.goods, 0) + coalesce(a.surcharge, 0) else 0 end
      - coalesce(p.goods, 0) - coalesce(p.surcharge, 0) as total_outstanding,
    r.voided_at
   from public.receivables r
     left join lateral (select sum(adj.goods_change) as goods, sum(adj.surcharge_change) as surcharge
                          from public.order_adjustments adj join public.order_lines l on l.id = adj.order_line_id
                         where r.source_kind = 'order' and l.order_id = r.order_id and adj.status = 'approved') a on true
     left join lateral (select sum(pa.goods_part) as goods, sum(pa.surcharge_part) as surcharge
                          from public.payment_allocations pa where pa.receivable_id = r.id) p on true;

-- Khoản nợ: cột "đã bỏ" chỉ máy chủ ghi (Hủy việc giao đã duyệt, hoặc Bỏ dòng cước).
create or replace function private.receivables_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r text := private.effective_role();
begin
  if (new.voided_at, new.voided_by, new.voided_reversal_id) is distinct from (old.voided_at, old.voided_by, old.voided_reversal_id) then
    if current_user in ('anon', 'authenticated')
       or (coalesce(current_setting('hh86.reversal', true), '') = '' and coalesce(current_setting('hh86.shipping', true), '') = '')
       or old.voided_at is not null then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    if not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'voided_reversal_id', 'total_amount']) then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    return new;
  end if;
  if (new.source_kind, new.order_id, new.shipping_id) is distinct from (old.source_kind, old.order_id, old.shipping_id) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if r = 'system' then
    return new;
  end if;
  if r = 'owner' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'reconcile_status', 'note', 'total_amount']) then
    return new;
  end if;
  if r = 'accountant' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'total_amount']) then
    return new;
  end if;
  raise exception 'HH86_FIELD_NOT_ALLOWED';
end $$;

-- Tiền dư khi bỏ dòng cước: nguồn 'shipping'.
alter table public.credit_releases drop constraint credit_releases_source_check;
alter table public.credit_releases add constraint credit_releases_source_check check (source in ('adjustment', 'cancel', 'shipping'));

-- Điều chỉnh được duyệt: chỉ xét khoản nợ tiền hàng của đơn.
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
      join public.receivables rv on rv.order_id = o.id and rv.source_kind = 'order'
     where a.status = 'approved'
     order by rv.id, a.created_at desc, a.id
  loop
    perform private.release_overpaid(x.rid, 'adjustment', x.adj_id, format('Đơn #%s: %s', x.order_no, x.reason));
  end loop;
  return null;
end $$;

-- Hủy việc giao: chỉ khoản nợ tiền hàng; loại hủy chỉ khi hủy cả đơn; mã lý do và loại hủy chép sang đơn.
create or replace function private.delivery_reversals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r      text := private.effective_role();
  client boolean := current_user in ('anon', 'authenticated');
  o      record;
  b      record;
begin
  if tg_op = 'INSERT' then
    if client and r not in ('owner', 'sales') then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    new.reason := btrim(coalesce(new.reason, ''));
    if new.reason = '' then
      raise exception 'HH86_REVERSAL_REASON_REQUIRED';
    end if;
    if new.kind <> 'cancel_order' then
      new.cancel_kind := null;
    end if;
    select * into o from public.orders where id = new.order_id;
    if o.id is null then
      raise exception 'HH86_REVERSAL_NOT_DELIVERED';
    end if;
    perform private.reversal_check(new.order_id, new.kind);
    if exists (select 1 from public.delivery_reversals d where d.order_id = new.order_id and d.status = 'pending') then
      raise exception 'HH86_REVERSAL_PENDING_EXISTS';
    end if;
    -- Ảnh chụp lần giao cũ: máy chủ ghi, không gõ tay được.
    select * into b from public.receivable_balances
     where order_id = new.order_id and source_kind = 'order' and voided_at is null order by arisen_on desc limit 1;
    new.customer_id      := o.customer_id;
    new.old_delivered_at := o.delivered_at;
    new.old_delivered_by := o.delivered_by;
    new.old_delivery_on  := o.delivery_on;
    new.old_amount       := coalesce((b.goods_due + b.surcharge_due)::bigint, o.grand_total);
    new.month_closed     := private.month_is_closed(private.order_month(o.delivered_at, o.delivery_on));
    new.receivable_id    := null;
    new.decision_note    := null;
    if r in ('owner', 'system') and new.status = 'approved' then
      new.decided_at := now();
      new.decided_by := auth.uid();
      new.receivable_id := b.id;
    else
      new.status := 'pending';
      new.decided_at := null;
      new.decided_by := null;
    end if;
    return new;
  end if;

  -- UPDATE: chỉ chủ duyệt hoặc từ chối một yêu cầu đang chờ, một lần.
  if old.status <> 'pending' or new.status = 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'decision_note', 'decided_at', 'decided_by', 'receivable_id']) then
    raise exception 'HH86_REVERSAL_LOCKED';
  end if;
  if r not in ('owner', 'system') then
    raise exception 'HH86_OWNER_APPROVAL_REQUIRED';
  end if;
  new.decision_note := nullif(btrim(new.decision_note), '');
  new.decided_at := now();
  new.decided_by := auth.uid();
  new.receivable_id := null;
  if new.status = 'approved' then
    perform private.reversal_check(new.order_id, new.kind);
    new.receivable_id := (select rv.id from public.receivables rv
                           where rv.order_id = new.order_id and rv.source_kind = 'order' and rv.voided_at is null
                           order by rv.created_at desc limit 1);
  end if;
  return new;
end $$;

create or replace function private.delivery_reversals_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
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
    update public.orders set status = 'confirmed' where id = new.order_id;
    update public.order_lines set delivery_status = 'pending', qty_delivered = 0
     where order_id = new.order_id and delivery_status <> 'pending';
  else
    update public.orders
       set status = 'cancelled', cancel_reason = left(new.reason, 500),
           cancel_reason_code = new.reason_code, cancel_kind = new.cancel_kind
     where id = new.order_id;
  end if;
  perform set_config('hh86.reversal', '', true);
  return null;
end $$;

-- 5. Chi phí phát sinh ghi được trên đơn đã hủy -----------------------------------------------------------------
create or replace function private.order_expenses_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  total  bigint;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_EXPENSE_LOCKED' using hint = 'Không sửa chi phí đã ghi. Ghi sai thì thêm dòng điều chỉnh.';
  end if;
  new.note := nullif(btrim(new.note), '');
  -- Dòng điều chỉnh không được làm tổng chi phí của loại đó trong đơn thành số âm.
  select coalesce(sum(e.amount), 0) into total from public.order_expenses e
   where e.order_id = new.order_id and e.kind = new.kind;
  if total + new.amount < 0 then
    raise exception 'HH86_EXPENSE_NEGATIVE';
  end if;
  return new;
end $$;

-- 3. Quy tắc dòng cước ------------------------------------------------------------------------------------------
create or replace function private.return_shippings_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r      text := private.effective_role();
  client boolean := current_user in ('anon', 'authenticated');
  o      record;
begin
  if tg_op = 'INSERT' then
    if r not in ('owner', 'system') then
      raise exception 'HH86_SHIPPING_OWNER_ONLY';
    end if;
    select * into o from public.orders where id = new.order_id;
    if o.id is null or o.status = 'draft' then
      raise exception 'HH86_SHIPPING_BAD_ORDER';
    end if;
    new.customer_id := o.customer_id;
    if new.adjustment_id is not null and not exists (
         select 1 from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
          where a.id = new.adjustment_id and l.order_id = new.order_id and a.kind = 'return') then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    if new.reversal_id is not null and not exists (
         select 1 from public.delivery_reversals d where d.id = new.reversal_id and d.order_id = new.order_id) then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    if new.payer_case = 'customer_paid' then
      new.amount := null;
      new.method := null;
    else
      if coalesce(new.amount, 0) <= 0 then
        raise exception 'HH86_SHIPPING_AMOUNT_REQUIRED';
      end if;
      if new.method is null then
        raise exception 'HH86_SHIPPING_METHOD_REQUIRED';
      end if;
    end if;
    new.note := nullif(btrim(new.note), '');
    new.recorded_on := private.vn_today();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    return new;
  end if;

  -- UPDATE: chỉ "Bỏ dòng cước" một lần, có lý do.
  if old.voided_at is not null
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'void_reason']) then
    raise exception 'HH86_SHIPPING_LOCKED';
  end if;
  if r not in ('owner', 'system') then
    raise exception 'HH86_SHIPPING_OWNER_ONLY';
  end if;
  new.void_reason := nullif(btrim(new.void_reason), '');
  if new.void_reason is null then
    raise exception 'HH86_SHIPPING_VOID_REASON_REQUIRED';
  end if;
  new.voided_at := now();
  new.voided_by := auth.uid();
  return new;
end $$;

-- Trường hợp 2: tạo khoản nợ phí. Bỏ dòng cước: khoản phí thôi tính, tiền đã trả chuyển theo cách Bước 1.
create or replace function private.return_shippings_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pay_days integer;
  rid      uuid;
  ono      bigint;
begin
  if tg_op = 'INSERT' then
    if new.payer_case = 'shop_billed' then
      select coalesce(c.pay_days, g.default_pay_days, 0) into pay_days
        from public.customers c join public.customer_groups g on g.code = c.group_code
       where c.id = new.customer_id;
      insert into public.receivables
        (customer_id, source_kind, order_id, shipping_id, goods_amount, surcharge_amount, arisen_on, due_on)
      values
        (new.customer_id, 'fee', new.order_id, new.id, new.amount, 0, new.recorded_on, new.recorded_on + coalesce(pay_days, 0));
    end if;
    return null;
  end if;
  if new.voided_at is not null and old.voided_at is null then
    select rv.id into rid from public.receivables rv where rv.shipping_id = new.id and rv.voided_at is null;
    if rid is not null then
      select o.order_no into ono from public.orders o where o.id = new.order_id;
      perform set_config('hh86.shipping', new.id::text, true);
      update public.receivables set voided_at = now(), voided_by = auth.uid() where id = rid;
      perform private.release_overpaid(rid, 'shipping', null, left(format('Đơn #%s: bỏ dòng cước: %s', ono, new.void_reason), 500));
      perform set_config('hh86.shipping', '', true);
    end if;
  end if;
  return null;
end $$;

create trigger a_block_delete before delete on public.return_shippings
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.return_shippings
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.return_shippings
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.return_shippings
  for each row execute function private.return_shippings_guard();
create trigger y_after after insert or update on public.return_shippings
  for each row execute function private.return_shippings_after();
create trigger z_audit after insert or update on public.return_shippings
  for each row execute function private.audit();

alter table public.return_shippings enable row level security;
grant select, insert, update on public.return_shippings to authenticated;
-- Chủ, kế toán xem hết; bán hàng xem dòng của khách mình phụ trách; marketing không xem.
create policy return_shippings_select on public.return_shippings for select to authenticated
  using (private.can_see_customer(customer_id));
create policy return_shippings_insert on public.return_shippings for insert to authenticated
  with check (private.has_role('owner'));
create policy return_shippings_update on public.return_shippings for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

revoke all on function private.return_shippings_guard() from public;
revoke all on function private.return_shippings_after() from public;

-- 6. Lãi tháng ---------------------------------------------------------------------------------------------------
-- Ngày hủy của đơn: cột cancelled_at; đơn hủy qua "Hủy việc giao" trước ngày có cột này lấy giờ duyệt yêu cầu.
-- Đơn hủy cũ không có ngày nào: không tính vào tháng nào (N/A).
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
  ), x as (
    select tot.expenses + canc.lost_ship + canc.other + rs.shipping as all_expenses, rs.fee from tot, canc, rs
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
    'profit_after', case when costs.missing = 0 then tot.revenue + x.fee - costs.cost - x.all_expenses end,
    'general_expenses', gen.general,
    'salary_total', gen.salary,
    'net', case when costs.missing = 0 then tot.revenue + x.fee - costs.cost - x.all_expenses - gen.general end,
    'missing_cost_lines', costs.missing,
    'unapproved_orders', tot.unapproved,
    'missing_list', (select coalesce(json_agg(json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name,
                        'adjustment', i.adj_id is not null) order by o.order_no, p.name), '[]'::json)
                       from items i join ord o on o.id = i.order_id join public.customers cu on cu.id = o.customer_id
                       join public.products p on p.sku = i.sku where i.cost is null),
    'unapproved_list', (select coalesce(json_agg(json_build_object('order_no', po.order_no, 'customer', cu.name) order by po.order_no), '[]'::json)
                          from per_order po join public.customers cu on cu.id = po.customer_id where po.profit_approved_at is null))
    into r
    from tot, costs, gen, canc, rs, x;
  return r;
end $$;

-- 7. Đối chiếu tiền tuần: cước gửi/hoàn là tiền ra ------------------------------------------------------------------
alter table public.cash_checks add column ship_transfer_app bigint not null default 0;
alter table public.cash_checks add column ship_cash_app bigint not null default 0;
comment on column public.cash_checks.ship_transfer_app is 'Cước gửi/hoàn HH86 trả nhà xe bằng chuyển khoản trong tuần theo app (theo ngày ghi), máy chủ tính lúc ghi.';
comment on column public.cash_checks.ship_cash_app is 'Cước gửi/hoàn HH86 trả nhà xe bằng tiền mặt trong tuần theo app (theo ngày ghi), máy chủ tính lúc ghi.';
comment on column public.cash_checks.transfer_actual is 'Chuyển khoản thực có trong tuần theo sao kê: tiền vào (gồm cọc) trừ tiền hoàn và cước gửi/hoàn. Có thể âm. Người đối chiếu nhập.';
comment on column public.cash_checks.cash_actual is 'Tiền mặt thực có trong tuần: tiền vào (gồm cọc) trừ tiền hoàn và cước gửi/hoàn. Có thể âm. Người đối chiếu nhập.';

drop function public.hh86_tien_tuan(date);
drop function private.week_cash(date);
create function private.week_cash(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint,
               refund_transfer bigint, refund_cash bigint, ship_transfer bigint, ship_cash bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount) filter (where not is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where not is_deposit and method = 'cash'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'cash'), 0)::bigint,
         (select coalesce(sum(rf.amount) filter (where rf.method = 'transfer'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6),
         (select coalesce(sum(rf.amount) filter (where rf.method = 'cash'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6),
         (select coalesce(sum(s.amount) filter (where s.method = 'transfer'), 0)::bigint
            from public.return_shippings s where s.voided_at is null and s.recorded_on between ws and ws + 6),
         (select coalesce(sum(s.amount) filter (where s.method = 'cash'), 0)::bigint
            from public.return_shippings s where s.voided_at is null and s.recorded_on between ws and ws + 6)
    from public.payments
   where status = 'confirmed' and paid_on between ws and ws + 6
$$;
revoke all on function private.week_cash(date) from public;
grant execute on function private.week_cash(date) to authenticated;

create function public.hh86_tien_tuan(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint,
               refund_transfer bigint, refund_cash bigint, ship_transfer bigint, ship_cash bigint)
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
  new.ship_transfer_app := w.ship_transfer;
  new.ship_cash_app := w.ship_cash;
  new.note := nullif(btrim(new.note), '');
  if (new.transfer_actual <> w.pay_transfer + w.deposit_transfer - w.refund_transfer - w.ship_transfer
      or new.cash_actual <> w.pay_cash + w.deposit_cash - w.refund_cash - w.ship_cash)
     and new.note is null then
    raise exception 'HH86_NOTE_REQUIRED' using hint = 'Lệch thì cần ghi lý do.';
  end if;
  return new;
end $$;

-- 8. Sao lưu: 30 bảng (return_shippings sau delivery_reversals; khôi phục tắt trigger nên thứ tự không vướng) -----------------------------
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'expense_categories', 'monthly_expenses', 'month_closes',
    'receivables', 'delivery_reversals', 'return_shippings', 'payments', 'deposit_uses', 'credit_releases', 'refunds',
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
