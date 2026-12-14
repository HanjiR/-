-- Soát chéo nhóm 1 (14/12/2026): sửa 4 lỗi cả hai người soát cùng báo. Không đổi bảng, không đổi quyền.
--   1. Trần điều chỉnh: trả hàng, giao thiếu, giao nhầm, sửa ghi sai không bớt quá số còn lại (tính cả số đang chờ duyệt);
--      giảm giá không giảm quá tiền hàng còn lại. Kiểm lúc ghi và lúc duyệt, khóa các dòng của đơn khi kiểm.
--   2. Trừ tiền vào nợ (allocate_payment, apply_customer_credit) khóa khách trước, như hoàn tiền.
--   3. Người dùng bấm giao thì ngày giao do máy chủ đặt theo giờ Việt Nam (máy chủ tự ghi, như chuyển dữ liệu cũ, giữ ngày đã ghi); ngày thu không gửi thì máy chủ đặt hôm nay, không cho ngày tương lai.
--   4. Đơn có chiết khấu: bớt hàng thì chiết khấu giảm theo tỉ lệ phần bớt (cộng dồn, không lệch đồng nào khi bớt hết);
--      khoản thu thêm tính lại trên tiền hàng còn lại. Đơn không chiết khấu giữ cách tính cũ.

-- Các hàm dưới chạy với quyền máy chủ (gọi từ trigger của mọi vai trò), như private.order_sku_qty.
-- Tiền hàng còn lại của đơn: tiền hàng lúc giao + điều chỉnh đã duyệt và đang chờ (trừ dòng p_self).
create or replace function private.order_net_goods(p_order uuid, p_self uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select o.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                    where l.order_id = p_order and a.status in ('approved', 'pending') and a.id is distinct from p_self), 0)
    from public.orders o where o.id = p_order
$$;
revoke all on function private.order_net_goods(uuid, uuid) from public;
grant execute on function private.order_net_goods(uuid, uuid) to authenticated, service_role;

-- Phần chiết khấu đi theo lần bớt hàng trị giá p_amount (theo giá dòng): cộng dồn rồi trừ phần đã chia, để bớt hết thì đủ chiết khấu.
create or replace function private.discount_share(p_order uuid, p_self uuid, p_amount bigint) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare
  disc bigint; gross bigint; prev bigint;
begin
  select o.discount_total, o.goods_total + o.discount_total into disc, gross from public.orders o where o.id = p_order;
  if coalesce(disc, 0) <= 0 or coalesce(gross, 0) <= 0 then
    return 0;
  end if;
  prev := coalesce((select -sum(round(a.qty_change * a.unit_price))::bigint from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                     where l.order_id = p_order and a.kind in ('short', 'return', 'wrong_item') and a.qty_change < 0
                       and a.status in ('approved', 'pending') and a.id is distinct from p_self), 0);
  return round(disc::numeric * least(prev + p_amount, gross) / gross)::bigint - round(disc::numeric * least(prev, gross) / gross)::bigint;
end $$;
revoke all on function private.discount_share(uuid, uuid, bigint) from public;
grant execute on function private.discount_share(uuid, uuid, bigint) to authenticated, service_role;

-- Trần của một điều chỉnh: bớt số lượng không quá số còn lại của sản phẩm trong đơn (đã duyệt + đang chờ bớt);
-- giảm giá không quá tiền hàng còn lại. Khóa các dòng của đơn để hai lần ghi hoặc duyệt cùng lúc không cùng qua.
create or replace function private.adjust_cap_check(p_order uuid, p_self uuid, p_kind text, p_sku text, p_qty numeric, p_goods bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
  if coalesce(p_qty, 0) < 0 then
    if private.order_sku_qty(p_order, p_sku)
       + coalesce((select sum(a.qty_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                    where l.order_id = p_order and a.sku = p_sku and a.status = 'pending' and a.qty_change < 0
                      and a.id is distinct from p_self), 0)
       + p_qty < 0 then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Số bớt lớn hơn số còn lại (đã tính các điều chỉnh đang chờ duyệt).';
    end if;
  end if;
  if p_kind = 'price_change' and p_goods < 0 then
    if private.order_net_goods(p_order, p_self)
       - coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                    where l.order_id = p_order and a.status = 'pending' and a.goods_change > 0 and a.id is distinct from p_self), 0)
       + p_goods < 0 then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Giảm giá lớn hơn tiền hàng còn lại.';
    end if;
  end if;
end $$;
revoke all on function private.adjust_cap_check(uuid, uuid, text, text, numeric, bigint) from public;
grant execute on function private.adjust_cap_check(uuid, uuid, text, text, numeric, bigint) to authenticated, service_role;

CREATE OR REPLACE FUNCTION private.adjustments_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  r          text := private.effective_role();
  line_sku   text;
  line_price bigint;
  ord_status text;
  ord_bp     integer;
  ord_id     uuid;
  ord_disc   bigint;
  before_net bigint;
begin
  if tg_op = 'INSERT' then
    select l.sku, l.unit_price, o.status, o.surcharge_bp, o.id
      into line_sku, line_price, ord_status, ord_bp, ord_id
      from public.order_lines l join public.orders o on o.id = l.order_id
     where l.id = new.order_line_id;

    if ord_status <> 'delivered' then
      raise exception 'HH86_ADJUST_ONLY_DELIVERED';
    end if;

    new.sku := coalesce(new.sku, line_sku);
    if new.unit_price is null then
      if new.sku <> line_sku then
        raise exception 'HH86_PRICE_REQUIRED';
      end if;
      new.unit_price := line_price;
    end if;

    if new.kind = 'price_change' then
      if new.goods_change is null then
        raise exception 'HH86_AMOUNT_REQUIRED';
      end if;
      new.qty_change := 0;
    else
      if new.kind = 'entry_fix' then
        if coalesce(new.qty_change, 0) = 0 then
          raise exception 'HH86_ADJUST_QTY_ZERO';
        end if;
      end if;
      new.goods_change := round(new.qty_change * new.unit_price)::bigint;
    end if;
    -- Soát chéo mục 1: trần số lượng và tiền (khóa các dòng của đơn khi kiểm). Dòng đã bỏ báo lỗi dòng đã bỏ trước.
    if exists (select 1 from public.order_lines l where l.id = new.order_line_id and l.removed_at is not null) then
      raise exception 'HH86_LINE_REMOVED';
    end if;
    perform private.adjust_cap_check(ord_id, new.id, new.kind, new.sku, new.qty_change, new.goods_change);
    -- Soát chéo mục 4: đơn có chiết khấu, bớt hàng thì chiết khấu giảm theo tỉ lệ phần bớt,
    -- khoản thu thêm tính lại trên tiền hàng còn lại.
    select o.discount_total into ord_disc from public.orders o where o.id = ord_id;
    if coalesce(ord_disc, 0) > 0 then
      if new.kind in ('short', 'return', 'wrong_item') and new.qty_change < 0 then
        new.goods_change := new.goods_change + private.discount_share(ord_id, new.id, -new.goods_change);
      end if;
      before_net := private.order_net_goods(ord_id, new.id);
      new.surcharge_change := private.surcharge_of(before_net + new.goods_change, ord_bp) - private.surcharge_of(before_net, ord_bp);
    else
      new.surcharge_change := private.surcharge_of(new.goods_change, ord_bp);
    end if;

    if r in ('owner', 'accountant', 'system') and new.status = 'approved' then
      new.approved_by := auth.uid();
      new.approved_at := now();
    else
      new.status := 'pending';
      new.approved_by := null;
      new.approved_at := null;
    end if;
    return new;
  end if;

  -- UPDATE: chỉ được duyệt hoặc từ chối một điều chỉnh đang chờ.
  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'approved_by', 'approved_at']) then
    raise exception 'HH86_ADJUSTMENT_LOCKED';
  end if;
  if r not in ('owner', 'accountant', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  -- Duyệt: kiểm lại trần tại lúc duyệt (số có thể đã đổi sau lúc ghi).
  if new.status = 'approved' then
    select l.order_id into ord_id from public.order_lines l where l.id = new.order_line_id;
    perform private.adjust_cap_check(ord_id, new.id, new.kind, new.sku, new.qty_change, new.goods_change);
  end if;
  if new.status <> old.status then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $function$;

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

CREATE OR REPLACE FUNCTION private.payments_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    -- Soát chéo mục 3: không gửi ngày thì máy chủ đặt hôm nay (giờ Việt Nam); không ghi ngày trong tương lai.
    new.paid_on := coalesce(new.paid_on, private.vn_today());
    if new.paid_on > private.vn_today() then
      raise exception 'HH86_DATE_IN_FUTURE';
    end if;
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
end $function$;

CREATE OR REPLACE FUNCTION private.allocate_payment(pid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  pay        record;
  remaining  bigint;
  b          record;
  x          bigint;
  s_part     bigint;
begin
  -- Soát chéo mục 2: khóa khách trước (cùng thứ tự khóa với hoàn tiền), rồi mới khóa khoản thu.
  perform 1 from public.customers c where c.id = (select p.customer_id from public.payments p where p.id = pid) for update;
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
end $function$;

CREATE OR REPLACE FUNCTION private.apply_customer_credit(cid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p record;
begin
  -- Soát chéo mục 2: khóa khách, hai lần trừ cùng lúc không cùng đọc một số nợ.
  perform 1 from public.customers c where c.id = cid for update;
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
end $function$;
