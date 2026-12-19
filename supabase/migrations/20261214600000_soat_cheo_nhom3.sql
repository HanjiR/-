-- Soát chéo nhóm 3 (14/12/2026), chủ duyệt 12A, 13, 14, 15, 16. Dữ liệu giả; không xóa dữ liệu nào.
--  12A. Loại chi phí đã có khoản chi thì không đổi được dấu "Lương" (cả hai chiều). Muốn khác thì tạo loại mới.
--  13.  Tiền cước của đơn: chỉ chủ và máy chủ sửa được, ở mọi trạng thái đơn (kế toán chỉ xem). Lúc tạo đơn vẫn ghi được như cũ.
--  14.  Bốn hàm tiền (giá vốn hiện tại, nợ của khách, tiền theo tuần, tiền trả trước) tự kiểm vai trò: chỉ chủ, kế toán, máy chủ;
--       riêng lúc chạy trong quy tắc tự động của bảng (trigger) thì luôn được (để bán hàng ghi đơn, thu tiền vẫn chạy).
--  15.  "Đưa về chưa giao": máy chủ chụp lại cước chiều đi (số tiền, người chịu) vào yêu cầu, rồi để trống cước trên đơn
--       cho lần giao lại ghi cước mới. Số liệu tháng cộng cả cước lần giao bị đưa về (theo ngày duyệt).
--  16.  Bán hàng không đọc được "lãi tối thiểu mỗi kg", ngưỡng hoàn tiền, mốc doanh thu năm. Chủ, kế toán đọc qua hàm
--       hh86_cai_dat_rieng(). Gỡ quyền thừa (TRUNCATE, REFERENCES, TRIGGER) của 13 bảng mới; bảng tạo sau này không tự có các quyền đó.

-- 12A ------------------------------------------------------------------------------------------------------------
create or replace function private.expense_categories_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.name := btrim(new.name);
  if tg_op = 'UPDATE' and new.is_salary is distinct from old.is_salary
     and exists (select 1 from public.monthly_expenses e where e.category_id = old.id) then
    raise exception 'HH86_SALARY_FLAG_LOCKED' using hint = 'Loại này đã có khoản chi. Muốn đổi nhóm Lương thì tạo loại mới.';
  end if;
  return new;
end $$;

-- 13 -------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.orders_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    -- Chi phí cước thường biết sau khi giao: chỉ chủ (và máy chủ) sửa được, có ghi nhật ký. Soát chéo mục 13: kế toán chỉ xem.
    if new.shipping_cost is distinct from old.shipping_cost and r not in ('owner', 'system') then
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
  -- Soát chéo mục 13: đơn chưa giao cũng vậy, sau khi tạo đơn chỉ chủ (và máy chủ) đổi được tiền cước.
  if new.shipping_cost is distinct from old.shipping_cost and r not in ('owner', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Kế toán: chỉ được sửa tỉ lệ thu thêm của đơn (không đổi chiết khấu).
  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['surcharge_bp', 'surcharge_source', 'goods_total', 'surcharge_total', 'grand_total',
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

  -- Soát chéo mục 3: người dùng bấm giao thì ngày giao = hôm nay theo giờ Việt Nam (không lấy ngày app gửi).
  -- Riêng máy chủ (không có người đăng nhập, ví dụ chuyển dữ liệu cũ) giữ ngày giao đã ghi.
  if client and new.status = 'delivered' and old.status <> 'delivered' and not private.order_was_undone(new.id) then
    new.delivery_on := private.vn_today();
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
end $function$;

-- 14 -------------------------------------------------------------------------------------------------------------
create or replace function private.assert_money_reader() returns void
language plpgsql stable set search_path = '' as $$
begin
  if pg_trigger_depth() = 0 and private.effective_role() not in ('owner', 'accountant', 'system') then
    raise exception 'HH86_NOT_ALLOWED';
  end if;
end $$;
revoke all on function private.assert_money_reader() from public;
grant execute on function private.assert_money_reader() to authenticated, service_role;

CREATE OR REPLACE FUNCTION private.current_cost(p_sku text)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.assert_money_reader();
  return (
  select pc.cost from public.product_costs pc
   where pc.sku = p_sku and pc.effective_from <= (now() at time zone 'Asia/Ho_Chi_Minh')::date
   order by pc.effective_from desc, pc.id desc limit 1);
end
$function$;

CREATE OR REPLACE FUNCTION private.customer_debt(cid uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.assert_money_reader();
  return (
  select coalesce(sum(rb.total_outstanding) filter (where rb.total_outstanding > 0), 0)::bigint
    from public.receivable_balances rb where rb.customer_id = cid);
end
$function$;

CREATE OR REPLACE FUNCTION private.credit_free(cid uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.assert_money_reader();
  return (
  select (coalesce((select sum(py.amount) from public.payments py
                     where py.customer_id = cid and py.status = 'confirmed' and not py.is_deposit), 0)
        - coalesce((select sum(pa.goods_part + pa.surcharge_part) from public.payment_allocations pa
                      join public.payments py on py.id = pa.payment_id
                     where py.customer_id = cid and py.status = 'confirmed' and not py.is_deposit), 0)
        - coalesce((select sum(rf.amount) from public.refunds rf
                     where rf.customer_id = cid and rf.kind = 'credit' and rf.status in ('approved', 'pending')), 0))::bigint);
end
$function$;

CREATE OR REPLACE FUNCTION private.week_cash(ws date)
 RETURNS TABLE(pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint, refund_transfer bigint, refund_cash bigint, ship_transfer bigint, ship_cash bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.assert_money_reader();
  return query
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
   where status = 'confirmed' and paid_on between ws and ws + 6;
end
$function$;

-- 15 -------------------------------------------------------------------------------------------------------------
alter table public.delivery_reversals
  add column old_shipping_cost  bigint check (old_shipping_cost >= 0),
  add column old_shipping_payer text;
comment on column public.delivery_reversals.old_shipping_cost is 'Cước chiều đi của lần giao cũ (HH86 chịu), máy chủ chụp lại lúc gửi và lúc duyệt.';
comment on column public.delivery_reversals.old_shipping_payer is 'Người chịu cước của lần giao cũ, máy chủ chụp lại.';

CREATE OR REPLACE FUNCTION private.delivery_reversals_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    new.old_shipping_cost  := o.shipping_cost;
    new.old_shipping_payer := o.shipping_payer;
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
    -- Soát chéo mục 15: cước có thể được ghi sau lúc gửi yêu cầu; chụp lại đúng lúc duyệt.
    select od.shipping_cost, od.shipping_payer into new.old_shipping_cost, new.old_shipping_payer
      from public.orders od where od.id = new.order_id;
    new.receivable_id := (select rv.id from public.receivables rv
                           where rv.order_id = new.order_id and rv.source_kind = 'order' and rv.voided_at is null
                           order by rv.created_at desc limit 1);
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.delivery_reversals_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Soát chéo mục 15: cước chiều đi đã chụp vào yêu cầu; để trống trên đơn cho lần giao lại ghi cước mới.
    update public.orders set status = 'confirmed', shipping_cost = null where id = new.order_id;
    update public.order_lines set delivery_status = 'pending', qty_delivered = 0
     where order_id = new.order_id and delivery_status <> 'pending';
  else
    update public.orders
       set status = 'cancelled', cancel_reason = left(new.reason, 500),
           cancel_reason_code = new.reason_code, cancel_kind = new.cancel_kind
     where id = new.order_id;
    -- Soát chéo mục 8a: hàng hỏng khách chịu (ghi qua lần trả hàng) nằm trong khoản nợ của đơn vừa bỏ;
    -- giữ lại thành khoản nợ "hàng hỏng" riêng, đúng số tiền đã tính, ngày phát sinh như cũ.
    insert into public.receivables (customer_id, source_kind, order_id, returned_goods_id, goods_amount, surcharge_amount, arisen_on, due_on)
    select g.customer_id, 'damage', g.order_id, g.id, ca.goods_change, ca.surcharge_change, g.recorded_on,
           g.recorded_on + coalesce((select coalesce(c.pay_days, cg.default_pay_days, 0) from public.customers c
                                       join public.customer_groups cg on cg.code = c.group_code where c.id = g.customer_id), 0)
      from public.returned_goods g join public.order_adjustments ca on ca.id = g.charge_adjustment_id
     where g.order_id = new.order_id and g.voided_at is null and ca.status = 'approved' and ca.goods_change > 0
       and not exists (select 1 from public.receivables rv where rv.returned_goods_id = g.id and rv.voided_at is null);
    perform private.apply_customer_credit(o.customer_id);
  end if;
  perform set_config('hh86.reversal', '', true);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.month_figures(p_month date)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  ), und as (
    -- Cước chiều đi của lần giao bị "Đưa về chưa giao" (soát chéo mục 15): theo ngày duyệt.
    select count(*)::int as cnt, coalesce(sum(d.old_shipping_cost), 0)::bigint as ship
      from public.delivery_reversals d
     where d.kind = 'undo_delivery' and d.status = 'approved' and coalesce(d.old_shipping_cost, 0) > 0
       and date_trunc('month', d.decided_at at time zone 'Asia/Ho_Chi_Minh')::date = m
  ), rgd as (
    -- Hàng hoàn hỏng: theo ngày ghi; mỗi dòng làm tròn như giá vốn dòng đơn.
    select g.id, g.order_id, g.sku, g.qty, g.unit_cost
      from public.returned_goods g
     where g.voided_at is null and g.condition = 'discard' and g.payer = 'shop' and date_trunc('month', g.recorded_on)::date = m
  ), dmg as (
    -- Tiền hàng hỏng khách chịu của đơn hủy / Hủy việc giao: tiền hàng của khoản nợ damage, giá vốn chụp lại.
    select g.id, g.order_id, g.sku, g.qty, g.unit_cost, rv.goods_amount
      from public.returned_goods g join public.receivables rv on rv.returned_goods_id = g.id and rv.voided_at is null
     where g.voided_at is null and date_trunc('month', g.recorded_on)::date = m
  ), rg as (
    select coalesce((select sum(floor(qty * unit_cost + 0.5)) from rgd where unit_cost is not null), 0)::bigint as discard,
           coalesce((select sum(goods_amount) from dmg), 0)::bigint as dmg_rev,
           coalesce((select sum(floor(qty * unit_cost + 0.5)) from dmg where unit_cost is not null), 0)::bigint as dmg_cost,
           ((select count(*) from rgd where unit_cost is null) + (select count(*) from dmg where unit_cost is null))::int as missing
  ), tot as (
    select count(*)::int as orders_count,
           (coalesce(sum(revenue), 0) + (select dmg_rev from rg))::bigint as revenue,
           coalesce(sum(expenses), 0)::bigint as expenses,
           count(*) filter (where profit_approved_at is null)::int as unapproved
      from per_order
  ), costs as (
    select (count(*) filter (where cost is null) + (select missing from rg))::int as missing,
           (coalesce(sum(floor(qty * cost + 0.5)) filter (where cost is not null), 0) + (select dmg_cost from rg))::bigint as cost
      from items
  ), gen as (
    select coalesce(sum(e.amount), 0)::bigint as general,
           coalesce(sum(e.amount) filter (where c.is_salary), 0)::bigint as salary
      from public.monthly_expenses e join public.expense_categories c on c.id = e.category_id
     where e.month = m
  ), x as (
    select tot.expenses + canc.lost_ship + canc.other + rs.shipping + und.ship as all_expenses, rs.fee, rg.discard from tot, canc, rs, rg, und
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
    'undone_lost_ship', (select ship from und),
    'returned_discard', x.discard,
    'damage_revenue', (select dmg_rev from rg),
    'damage_cost', (select dmg_cost from rg),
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
                         join public.products p on p.sku = g.sku where g.unit_cost is null
                       union all
                       select o.order_no, p.name,
                              json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name, 'adjustment', false, 'returned', true)
                         from dmg g join public.orders o on o.id = g.order_id join public.customers cu on cu.id = o.customer_id
                         join public.products p on p.sku = g.sku where g.unit_cost is null) z),
    'unapproved_list', (select coalesce(json_agg(json_build_object('order_no', po.order_no, 'customer', cu.name) order by po.order_no), '[]'::json)
                          from per_order po join public.customers cu on cu.id = po.customer_id where po.profit_approved_at is null))
    into r
    from tot, costs, gen, canc, rs, x;
  return r;
end $function$;

-- 16 -------------------------------------------------------------------------------------------------------------
create or replace function private.refund_limit() returns bigint
language sql stable security definer set search_path = '' as $$
  select s.refund_approval_threshold from public.settings s where s.id = 1
$$;
revoke all on function private.refund_limit() from public;
grant execute on function private.refund_limit() to authenticated, service_role;
CREATE OR REPLACE FUNCTION private.refunds_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    lim := private.refund_limit();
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
end $function$;

-- Cột nhạy cảm của Cài đặt: không cho người đăng nhập đọc thẳng; chủ, kế toán đọc qua hàm dưới.
revoke select on public.settings from authenticated;
grant select (id, default_surcharge_bp, long_ago_factor_pct, revenue_alert_bp, created_at, created_by, hide_days, today_limit,
              shop_name, shop_address, shop_phone, shop_tax_code, bank_bin, bank_account_no, bank_account_name, return_days)
  on public.settings to authenticated;

create or replace function public.hh86_cai_dat_rieng() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.effective_role() not in ('owner', 'accountant', 'system') then
    return '{}'::json;
  end if;
  return (select json_build_object('min_margin_per_kg', s.min_margin_per_kg, 'refund_approval_threshold', s.refund_approval_threshold,
                                   'revenue_threshold', s.revenue_threshold)
            from public.settings s where s.id = 1);
end $$;
revoke all on function public.hh86_cai_dat_rieng() from public, anon;
grant execute on function public.hh86_cai_dat_rieng() to authenticated;
comment on function public.hh86_cai_dat_rieng() is 'Lãi tối thiểu mỗi kg, ngưỡng hoàn tiền, mốc doanh thu năm: chỉ chủ và kế toán (soát chéo mục 16).';

-- Quyền thừa của 13 bảng mới (bản chạy thử có, máy tạm không có): gỡ. Giữ nguyên quyền app cần (xem, thêm, sửa như cũ).
do $$
declare t text;
begin
  foreach t in array array['balance_checks', 'cash_checks', 'contacts', 'credit_releases', 'delivery_reversals', 'deposit_uses',
                           'expense_categories', 'month_closes', 'monthly_expenses', 'order_expenses', 'order_line_costs',
                           'refunds', 'return_shippings'] loop
    execute format('revoke truncate, references, trigger on table public.%I from anon, authenticated', t);
  end loop;
end $$;
-- Bảng tạo sau này: không tự cấp TRUNCATE, REFERENCES, TRIGGER cho ai; người chưa đăng nhập không tự có quyền gì.
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon;
