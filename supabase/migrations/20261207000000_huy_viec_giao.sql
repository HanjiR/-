-- HH86 Food — "Hủy việc giao nhầm" (Bước 2, chủ duyệt 06/12/2026).
--
-- Trước đây đơn đã bấm "Đã giao" bị khóa hẳn: không đưa về chưa giao, không hủy được, khoản nợ nằm đó.
-- Nay (không xóa dòng nào):
--   1. Bảng mới public.delivery_reversals ("Hủy việc giao"): mỗi yêu cầu một dòng: đơn, loại việc
--      (undo_delivery = đưa về chưa giao, cancel_order = hủy cả đơn; giữ để Bước 3 phân nhóm báo cáo), lý do bắt buộc,
--      người gửi, giờ gửi, trạng thái (chờ duyệt / đã duyệt / từ chối), người duyệt, giờ duyệt, ghi chú khi từ chối,
--      ảnh chụp lần giao cũ (giờ giao, người giao, ngày giao, số tiền khoản nợ), tháng đã chốt hay chưa lúc gửi.
--      Chủ gửi là có hiệu lực ngay; bán hàng gửi cho khách mình phụ trách thì chờ chủ duyệt; kế toán chỉ xem.
--      Không sửa (trừ duyệt/từ chối một lần), không xóa, có nhật ký.
--   2. Khoản nợ (receivables) thêm voided_at, voided_by, voided_reversal_id: khoản nợ "đã bỏ" tính bằng 0.
--      Chỉ máy chủ ghi khi thực hiện một yêu cầu đã duyệt. receivable_balances: khoản nợ đã bỏ có số phải trả = 0,
--      nên tiền khách đã trả cho đơn được chuyển theo cách Bước 1 (tiền trả thường thành trả trước, cọc về cọc đang giữ).
--   3. Đơn đã giao: chỉ máy chủ, trong lúc thực hiện yêu cầu đã duyệt, mới được đưa về "Đã xác nhận" (chưa giao)
--      hoặc "Đã hủy". Người dùng sửa tay vẫn bị chặn như cũ.
--   4. credit_releases thêm reversal_id (tiền dư chuyển ra theo yêu cầu hủy nào).
--   5. Giao lại sau "Đưa về chưa giao" (chủ chỉnh 06/12/2026): ngày giao = ngày thật bấm giao lại theo giờ Việt Nam.
--      Chủ được sửa ngày đó trước khi bấm giao nhưng phải ghi lý do (cột mới orders.delivery_date_reason, có nhật ký).
--      Hạn trả hàng 30 ngày tính từ lần giao sau cùng (giờ giao do máy chủ ghi lại ở lần giao lại).
--   6. Hàm public.hh86_thang_da_chot(ngày): tháng của ngày đó đã chốt chưa (để form hiện dòng vàng cho mọi vai trò).
-- Sao lưu: 28 bảng. Không sửa dữ liệu cũ.

-- 1. Bảng yêu cầu ---------------------------------------------------------------------------------------------------
create table public.delivery_reversals (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references public.orders (id),
  customer_id        uuid not null references public.customers (id),
  kind               text not null check (kind in ('undo_delivery', 'cancel_order')),
  reason             text not null check (length(btrim(reason)) between 1 and 500),
  status             text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decision_note      text check (length(decision_note) <= 500),
  receivable_id      uuid references public.receivables (id),
  old_delivered_at   timestamptz,
  old_delivered_by   uuid,
  old_delivery_on    date,
  old_amount         bigint,
  month_closed       boolean not null default false,
  created_at         timestamptz not null default now(),
  created_by         uuid default auth.uid(),
  decided_at         timestamptz,
  decided_by         uuid
);
comment on table public.delivery_reversals is
  'Hủy việc giao (06/12/2026): đưa đơn đã giao về chưa giao (undo_delivery) hoặc hủy cả đơn đã giao (cancel_order). Chủ gửi có hiệu lực ngay, bán hàng gửi chờ chủ duyệt, kế toán chỉ xem. Không sửa, không xóa.';
create index delivery_reversals_order_idx on public.delivery_reversals (order_id);
create unique index delivery_reversals_one_pending on public.delivery_reversals (order_id) where status = 'pending';

-- 2. Khoản nợ đã bỏ ------------------------------------------------------------------------------------------------
alter table public.receivables
  add column voided_at timestamptz,
  add column voided_by uuid,
  add column voided_reversal_id uuid;
comment on column public.receivables.voided_at is
  'Khoản nợ đã bỏ (Hủy việc giao, 06/12/2026): tính bằng 0. Chỉ máy chủ ghi; dòng vẫn giữ.';
comment on column public.receivables.voided_reversal_id is
  'Yêu cầu Hủy việc giao (delivery_reversals.id) đã bỏ khoản nợ này. Không đặt khóa ngoại để sao lưu khôi phục không vướng vòng.';

-- Mỗi đơn chỉ có một khoản nợ đang tính; khoản nợ đã bỏ vẫn giữ, nên lần giao lại tạo được khoản nợ mới.
alter table public.receivables drop constraint receivables_order_id_key;
create unique index receivables_order_live on public.receivables (order_id) where voided_at is null and order_id is not null;

-- Giao lại sau "Đưa về chưa giao": chủ sửa ngày giao phải có lý do.
alter table public.orders add column delivery_date_reason text check (length(delivery_date_reason) <= 500);
comment on column public.orders.delivery_date_reason is
  'Lý do chủ sửa ngày giao của đơn giao lại (sau Hủy việc giao). Trống: ngày giao = ngày thật bấm giao lại theo giờ Việt Nam.';

alter table public.credit_releases add column reversal_id uuid references public.delivery_reversals (id);
comment on column public.credit_releases.reversal_id is 'Tiền dư chuyển ra theo yêu cầu Hủy việc giao nào (nguồn cancel).';

-- Khoản nợ đã bỏ: số phải trả = 0 (giữ nguyên thứ tự cột cũ, thêm voided_at ở cuối).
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
                         where l.order_id = r.order_id and adj.status = 'approved') a on true
     left join lateral (select sum(pa.goods_part) as goods, sum(pa.surcharge_part) as surcharge
                          from public.payment_allocations pa where pa.receivable_id = r.id) p on true;

-- Khoản nợ: cột "đã bỏ" chỉ máy chủ ghi, trong lúc thực hiện yêu cầu đã duyệt.
create or replace function private.receivables_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r text := private.effective_role();
begin
  if (new.voided_at, new.voided_by, new.voided_reversal_id) is distinct from (old.voided_at, old.voided_by, old.voided_reversal_id) then
    if current_user in ('anon', 'authenticated') or coalesce(current_setting('hh86.reversal', true), '') = ''
       or old.voided_at is not null then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    if not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'voided_reversal_id', 'total_amount']) then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    return new;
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

-- Tiền dư theo yêu cầu hủy: máy chủ tự gắn reversal_id.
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
  if new.source = 'cancel' then
    new.reversal_id := nullif(current_setting('hh86.reversal', true), '')::uuid;
  else
    new.reversal_id := null;
  end if;
  return new;
end $$;

-- 3. Quy tắc đơn ----------------------------------------------------------------------------------------------------
-- Đơn từng được đưa về chưa giao (có yêu cầu undo_delivery đã duyệt).
create or replace function private.order_was_undone(oid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.delivery_reversals d where d.order_id = oid and d.kind = 'undo_delivery' and d.status = 'approved')
$$;

create or replace function private.orders_before()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r          text := private.effective_role();
  client     boolean := current_user in ('anon', 'authenticated');
  cust_bp    integer;
  def_bp     integer;
  base_bp    integer;
  base_src   text;
begin
  if tg_op = 'INSERT' then
    select c.surcharge_bp into cust_bp from public.customers c where c.id = new.customer_id;
    select s.default_surcharge_bp into def_bp from public.settings s where s.id = 1;
    base_bp  := coalesce(cust_bp, def_bp);
    base_src := case when cust_bp is not null then 'customer' else 'default' end;

    if new.surcharge_bp is null or new.surcharge_bp = base_bp then
      new.surcharge_bp := base_bp;
      new.surcharge_source := base_src;
    elsif r in ('owner', 'accountant', 'system') then
      new.surcharge_source := 'order';
    else
      -- Bán hàng sửa tỉ lệ: lưu thành đề xuất, chờ chủ duyệt; đơn vẫn dùng tỉ lệ gốc.
      new.proposed_surcharge_bp := new.surcharge_bp;
      new.surcharge_bp := base_bp;
      new.surcharge_source := base_src;
    end if;

    if new.status not in ('draft', 'confirmed') then
      raise exception 'HH86_BAD_STATUS';
    end if;
    -- Kế toán không tạo chiết khấu (kế toán chỉ sửa tỉ lệ thu thêm).
    if coalesce(new.discount_total, 0) <> 0 and r = 'accountant' then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    -- Đơn tạo thẳng ở trạng thái Đã xác nhận (chưa có dòng) thì không có chiết khấu được.
    if new.status = 'confirmed' and coalesce(new.discount_total, 0) > 0 then
      raise exception 'HH86_DISCOUNT_TOO_BIG';
    end if;
    new.cancel_requested_at := null;
    new.cancel_requested_by := null;
    new.goods_total := 0;
    new.surcharge_total := 0;
    new.delivery_date_reason := null;
    -- Giờ và người xác nhận giao chỉ do hệ thống ghi lúc đơn chuyển sang Đã giao.
    new.delivered_at := null;
    new.delivered_by := null;
    return new;
  end if;

  -- UPDATE
  -- Tiền luôn được tính lại từ dòng đơn, không ai gõ tay được. Chiết khấu trừ vào tiền hàng.
  new.goods_total := coalesce((select sum(l.line_amount) from public.order_lines l where l.order_id = new.id), 0)
                     - new.discount_total;

  -- Hủy việc giao (06/12/2026): chỉ máy chủ, trong lúc thực hiện yêu cầu đã duyệt, đưa đơn đã giao về chưa giao hoặc đã hủy.
  if old.status = 'delivered' and new.status <> 'delivered' then
    if client or coalesce(current_setting('hh86.reversal', true), '') = '' or new.status not in ('confirmed', 'cancelled') then
      raise exception 'HH86_ORDER_LOCKED';
    end if;
    if new.status = 'confirmed' then
      new.delivered_at := null;
      new.delivered_by := null;
      new.delivery_date_reason := null;
      new.surcharge_total := private.surcharge_of(greatest(new.goods_total, 0), new.surcharge_bp);
    else
      new.delivered_at := old.delivered_at;
      new.delivered_by := old.delivered_by;
      new.surcharge_total := old.surcharge_total;
    end if;
    return new;
  end if;

  if old.status in ('delivered', 'cancelled') then
    new.surcharge_total := old.surcharge_total;
    -- Chi phí cước thường biết sau khi giao: chủ và kế toán vẫn sửa được (có ghi nhật ký).
    if new.shipping_cost is distinct from old.shipping_cost and r not in ('owner', 'accountant', 'system') then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    -- Giờ và người xác nhận giao: không ai sửa được. Riêng hệ thống được điền một lần cho đơn giao trước khi có cột này.
    if (new.delivered_at is distinct from old.delivered_at or new.delivered_by is distinct from old.delivered_by)
       and not (r = 'system' and old.delivered_at is null) then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    -- Chiết khấu nằm ngoài danh sách được đổi: đơn đã giao hoặc đã hủy thì không đổi chiết khấu (muốn giảm thì dùng điều chỉnh).
    if not private.only_changed(to_jsonb(old), to_jsonb(new),
         array['note', 'grand_total', 'shipping_cost', 'delivered_at', 'delivered_by',
               'profit_approved_at', 'profit_approved_by']) then
      raise exception 'HH86_ORDER_LOCKED';
    end if;
    return new;
  end if;

  if new.customer_id <> old.customer_id then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Kế toán: chỉ được sửa tỉ lệ thu thêm của đơn (không đổi chiết khấu).
  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['surcharge_bp', 'surcharge_source', 'goods_total', 'surcharge_total', 'grand_total', 'shipping_cost',
             'profit_approved_at', 'profit_approved_by']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Đơn giao lại sau "Đưa về chưa giao": ngày giao = ngày thật bấm giao lại (giờ Việt Nam).
  -- Chủ được sửa ngày đó trước khi bấm giao, phải có lý do. Người khác không đổi ngày giao, không ghi lý do.
  new.delivery_date_reason := nullif(btrim(new.delivery_date_reason), '');
  if private.order_was_undone(new.id) then
    if new.status = 'delivered' and old.status <> 'delivered' then
      if old.delivery_date_reason is null then
        new.delivery_on := private.vn_today();
      else
        new.delivery_on := old.delivery_on;
      end if;
      new.delivery_date_reason := old.delivery_date_reason;
    elsif new.delivery_on is distinct from old.delivery_on or new.delivery_date_reason is distinct from old.delivery_date_reason then
      if client and r <> 'owner' then
        raise exception 'HH86_FIELD_NOT_ALLOWED';
      end if;
      if new.delivery_date_reason is null or (new.delivery_on is distinct from old.delivery_on and new.delivery_date_reason is not distinct from old.delivery_date_reason) then
        raise exception 'HH86_REDELIVERY_REASON_REQUIRED';
      end if;
    end if;
  elsif new.delivery_date_reason is distinct from old.delivery_date_reason then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Đơn đã xác nhận: chiết khấu không được lớn hơn tổng các dòng. Đơn nháp được tạm lệch lúc đang thêm dòng.
  if new.status <> 'draft' and new.goods_total < 0 then
    raise exception 'HH86_DISCOUNT_TOO_BIG';
  end if;

  -- Tỉ lệ thu thêm.
  if new.proposed_surcharge_bp is distinct from old.proposed_surcharge_bp
     and r not in ('sales', 'owner', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if new.surcharge_bp <> old.surcharge_bp then
    if r = 'sales' then
      raise exception 'HH86_RATE_NEEDS_APPROVAL';
    end if;
    if old.proposed_surcharge_bp is not null and r not in ('owner', 'system') then
      raise exception 'HH86_OWNER_APPROVAL_REQUIRED';
    end if;
    new.surcharge_source := 'order';
    new.proposed_surcharge_bp := null;
  else
    new.surcharge_source := old.surcharge_source;
  end if;

  -- Chuyển trạng thái.
  if new.status <> old.status then
    if new.status = 'cancelled' and old.status = 'confirmed' and r = 'sales' then
      raise exception 'HH86_CANCEL_NEEDS_APPROVAL';
    end if;
    if new.status = 'delivered'
       and not exists (select 1 from public.order_lines l where l.order_id = new.id) then
      raise exception 'HH86_EMPTY_ORDER';
    end if;
  end if;

  -- Giờ và người xác nhận giao: ghi đúng lúc chuyển sang Đã giao, không gõ tay được.
  if new.status = 'delivered' and old.status <> 'delivered' then
    new.delivered_at := now();
    new.delivered_by := auth.uid();
  else
    new.delivered_at := old.delivered_at;
    new.delivered_by := old.delivered_by;
  end if;

  -- Yêu cầu hủy (bán hàng gửi, chủ duyệt bằng cách chuyển sang Đã hủy).
  if new.cancel_requested_at is distinct from old.cancel_requested_at then
    if new.cancel_requested_at is not null then
      new.cancel_requested_at := now();
      new.cancel_requested_by := auth.uid();
    else
      new.cancel_requested_by := null;
    end if;
  else
    new.cancel_requested_by := old.cancel_requested_by;
  end if;

  new.surcharge_total := private.surcharge_of(greatest(new.goods_total, 0), new.surcharge_bp);
  return new;
end $$;

-- 4. Quy tắc yêu cầu Hủy việc giao ----------------------------------------------------------------------------------
-- Điều kiện để thực hiện: đơn đang ở trạng thái Đã giao; không còn điều chỉnh chờ duyệt;
-- "Đưa về chưa giao" thì đơn không có điều chỉnh nào (trừ đã từ chối).
create or replace function private.reversal_check(p_order uuid, p_kind text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.orders o where o.id = p_order and o.status = 'delivered') then
    raise exception 'HH86_REVERSAL_NOT_DELIVERED';
  end if;
  if exists (select 1 from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
              where l.order_id = p_order and a.status = 'pending') then
    raise exception 'HH86_REVERSAL_ADJ_PENDING';
  end if;
  if p_kind = 'undo_delivery'
     and exists (select 1 from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                  where l.order_id = p_order and a.status = 'approved') then
    raise exception 'HH86_REVERSAL_HAS_ADJUSTMENTS';
  end if;
end $$;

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
    select * into o from public.orders where id = new.order_id;
    if o.id is null then
      raise exception 'HH86_REVERSAL_NOT_DELIVERED';
    end if;
    perform private.reversal_check(new.order_id, new.kind);
    if exists (select 1 from public.delivery_reversals d where d.order_id = new.order_id and d.status = 'pending') then
      raise exception 'HH86_REVERSAL_PENDING_EXISTS';
    end if;
    -- Ảnh chụp lần giao cũ: máy chủ ghi, không gõ tay được.
    select * into b from public.receivable_balances where order_id = new.order_id and voided_at is null order by arisen_on desc limit 1;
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
    -- Đơn có thể đã đổi từ lúc bán hàng gửi.
    perform private.reversal_check(new.order_id, new.kind);
    new.receivable_id := (select rv.id from public.receivables rv where rv.order_id = new.order_id and rv.voided_at is null
                           order by rv.created_at desc limit 1);
  end if;
  return new;
end $$;

-- Thực hiện yêu cầu đã duyệt: bỏ khoản nợ, chuyển tiền đã trả (Bước 1), đổi trạng thái đơn.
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
    update public.orders set status = 'cancelled', cancel_reason = left(new.reason, 500) where id = new.order_id;
  end if;
  perform set_config('hh86.reversal', '', true);
  return null;
end $$;

create trigger a_block_delete before delete on public.delivery_reversals
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.delivery_reversals
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.delivery_reversals
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.delivery_reversals
  for each row execute function private.delivery_reversals_guard();
create trigger y_after after insert or update on public.delivery_reversals
  for each row execute function private.delivery_reversals_after();
create trigger z_audit after insert or update on public.delivery_reversals
  for each row execute function private.audit();

alter table public.delivery_reversals enable row level security;
grant select, insert, update on public.delivery_reversals to authenticated;
create policy delivery_reversals_select on public.delivery_reversals for select to authenticated
  using (private.can_see_customer(customer_id));
create policy delivery_reversals_insert on public.delivery_reversals for insert to authenticated
  with check (private.has_role('owner') or (private.has_role('sales') and private.can_see_customer(customer_id)));
create policy delivery_reversals_update on public.delivery_reversals for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

revoke all on function private.order_was_undone(uuid) from public;
revoke all on function private.reversal_check(uuid, text) from public;
grant execute on function private.order_was_undone(uuid) to authenticated, service_role;
grant execute on function private.reversal_check(uuid, text) to authenticated, service_role;
-- Quy tắc yêu cầu (chạy với quyền người gửi) cần biết tháng của đơn đã chốt chưa.
grant execute on function private.order_month(timestamptz, date) to authenticated, service_role;
grant execute on function private.month_is_closed(date) to authenticated, service_role;

-- 6. Tháng đã chốt chưa (chỉ trả có/không, không lộ số liệu) --------------------------------------------------------
create or replace function public.hh86_thang_da_chot(p_day date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.my_role() is null then null else private.month_is_closed(p_day) end
$$;
revoke all on function public.hh86_thang_da_chot(date) from public, anon;
grant execute on function public.hh86_thang_da_chot(date) to authenticated, service_role;

-- 7. Sao lưu: 28 bảng (delivery_reversals sau receivables, trước credit_releases) -------------------------------------
create or replace function public.hh86_sao_luu_xuat()
returns json
language plpgsql
stable
security definer
set search_path = ''
set "TimeZone" to 'UTC'
as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'expense_categories', 'monthly_expenses', 'month_closes',
    'receivables', 'delivery_reversals', 'payments', 'deposit_uses', 'credit_releases', 'payment_allocations', 'contacts',
    'balance_checks', 'cash_checks', 'backup_log', 'audit_log'];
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
