-- Soát chéo nhóm 2 (14/12/2026): sửa các lỗi thật người soát báo. Không đổi bảng, không đổi quyền của bảng.
--   5. Điều chỉnh đã duyệt làm tăng nợ: trừ ngay tiền trả trước của khách.
--   6. Hạn trả hàng tính theo ngày giao (delivery_on của lần giao cuối), không theo giờ máy ghi.
--   7. Hạn trả hàng tính theo ngày người bán ghi, không theo ngày duyệt.
--   8. Hủy đơn và trả hàng chồng nhau: (a) hủy đơn giữ khoản khách chịu hàng hỏng; (b) hủy việc giao khóa đơn khi kiểm;
--      (c) hàng hoàn về của mọi nguồn trên một dòng không vượt số đã giao.
--  10. Hàm public.hh86_ghi_tra_hang: ghi trả hàng và cước trong một giao dịch; gửi lại cùng mã thì không ghi lặp.
--      Chạy với quyền người gọi (security invoker): không cho thêm quyền nào, mọi quy tắc của bảng vẫn áp dụng.

-- 6, 7: quá hạn hay chưa, tính tại thời điểm p_at (lúc ghi), theo ngày giao của đơn.
create or replace function private.adjustment_is_late(lid uuid, p_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((p_at at time zone 'Asia/Ho_Chi_Minh')::date
           - coalesce(o.delivery_on, (o.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date)
           > (select st.return_days from public.settings st where st.id = 1), false)
    from public.order_lines l join public.orders o on o.id = l.order_id
   where l.id = lid
$$;
revoke all on function private.adjustment_is_late(uuid, timestamptz) from public;
grant execute on function private.adjustment_is_late(uuid, timestamptz) to authenticated, service_role;
create or replace function private.adjustment_is_late(lid uuid)
returns boolean language sql stable security definer set search_path = '' as $$ select private.adjustment_is_late(lid, now()) $$;

CREATE OR REPLACE FUNCTION private.adjustments_late_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  r text := private.effective_role();
begin
  if new.kind not in ('return', 'wrong_item') or r in ('owner', 'system')
     or not private.adjustment_is_late(new.order_line_id, case when tg_op = 'INSERT' then now() else old.created_at end) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Kế toán ghi trả hàng quá hạn: vẫn lưu, nhưng chờ chủ duyệt.
    new.status := 'pending';
    new.approved_by := null;
    new.approved_at := null;
    return new;
  end if;
  if new.status = 'approved' and old.status <> 'approved' then
    raise exception 'HH86_LATE_RETURN_OWNER_ONLY';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.adjustments_release()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- Soát chéo mục 5: điều chỉnh làm tăng nợ thì trừ ngay tiền trả trước của khách (nếu có).
  for x in
    select distinct o.customer_id
      from new_rows a join public.order_lines l on l.id = a.order_line_id join public.orders o on o.id = l.order_id
     where a.status = 'approved'
  loop
    perform private.apply_customer_credit(x.customer_id);
  end loop;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.reversal_check(p_order uuid, p_kind text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Soát chéo mục 8b: khóa các dòng của đơn (cùng thứ tự với kiểm trần điều chỉnh), để hủy đơn và trả hàng gửi cùng lúc không cùng qua.
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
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
    update public.orders set status = 'confirmed' where id = new.order_id;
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

CREATE OR REPLACE FUNCTION private.returned_goods_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  l        record;
  o        record;
  pay_days integer;
  goods    bigint;
  rid      uuid;
begin
  if tg_op = 'INSERT' then
    if new.condition = 'discard' and new.payer = 'customer' and new.adjustment_id is null then
      select * into l from public.order_lines where id = new.order_line_id;
      select * into o from public.orders where id = new.order_id;
      select coalesce(c.pay_days, g.default_pay_days, 0) into pay_days
        from public.customers c join public.customer_groups g on g.code = c.group_code where c.id = new.customer_id;
      goods := round(new.qty * l.unit_price)::bigint;
      insert into public.receivables
        (customer_id, source_kind, order_id, returned_goods_id, goods_amount, surcharge_amount, arisen_on, due_on)
      values
        (new.customer_id, 'damage', new.order_id, new.id, goods, private.surcharge_of(goods, o.surcharge_bp),
         new.recorded_on, new.recorded_on + coalesce(pay_days, 0));
    end if;
    return null;
  end if;
  if new.voided_at is not null and old.voided_at is null and new.payer = 'customer' then
    -- Soát chéo mục 8a: đơn đã hủy thì phần khách chịu nằm ở khoản nợ hàng hỏng riêng: bỏ khoản đó (nhánh dưới).
    if new.charge_adjustment_id is not null
       and not exists (select 1 from public.receivables rv where rv.returned_goods_id = new.id and rv.voided_at is null) then
      perform private.rg_bears_adjustment(new.adjustment_id, new.qty, new.void_reason);
    else
      select rv.id into rid from public.receivables rv where rv.returned_goods_id = new.id and rv.voided_at is null;
      if rid is not null then
        select * into o from public.orders where id = new.order_id;
        perform set_config('hh86.rg', new.id::text, true);
        update public.receivables set voided_at = now(), voided_by = auth.uid() where id = rid;
        perform private.release_overpaid(rid, 'damage', null, left(format('Đơn #%s: bỏ dòng hàng hỏng khách chịu: %s', o.order_no, new.void_reason), 500));
        perform set_config('hh86.rg', '', true);
      end if;
    end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.returned_goods_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  r      text := private.effective_role();
  o      record;
  l      record;
  a      record;
  d      record;
  cap    numeric;
  used   numeric;
begin
  if tg_op = 'INSERT' then
    if r not in ('owner', 'system') then
      raise exception 'HH86_RG_OWNER_ONLY';
    end if;
    select * into o from public.orders where id = new.order_id;
    if o.id is null then
      raise exception 'HH86_RG_BAD_SOURCE';
    end if;
    if new.adjustment_id is not null then
      -- Lần trả hàng đã duyệt của đơn này; dòng đơn lấy theo lần trả.
      select adj.* into a from public.order_adjustments adj join public.order_lines ln on ln.id = adj.order_line_id
       where adj.id = new.adjustment_id and ln.order_id = new.order_id;
      if a.id is null or a.kind <> 'return' or a.status <> 'approved' then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
      if new.order_line_id is not null and new.order_line_id <> a.order_line_id then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
      new.order_line_id := a.order_line_id;
      cap := abs(a.qty_change);
    elsif new.reversal_id is not null then
      -- Lần Hủy việc giao đã duyệt của đơn này (hủy cả đơn hoặc Đưa về chưa giao).
      select * into d from public.delivery_reversals where id = new.reversal_id and order_id = new.order_id;
      if d.id is null or d.status <> 'approved' then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
    else
      -- Đơn hủy "giao không thành" thẳng (không qua Hủy việc giao).
      if o.status <> 'cancelled' or o.cancel_kind is distinct from 'failed_delivery'
         or exists (select 1 from public.delivery_reversals x
                     where x.order_id = o.id and x.kind = 'cancel_order' and x.status = 'approved') then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
    end if;
    select * into l from public.order_lines where id = new.order_line_id and order_id = new.order_id;
    if l.id is null or (new.adjustment_id is null and l.removed_at is not null) then
      raise exception 'HH86_RG_BAD_LINE';
    end if;
    if cap is null then
      cap := l.qty_ordered;
    end if;
    if coalesce(new.qty, 0) <= 0 then
      raise exception 'HH86_RG_QTY_REQUIRED';
    end if;
    if new.condition = 'discard' and new.payer is null then
      raise exception 'HH86_RG_PAYER_REQUIRED';
    end if;
    -- Không ghi quá số lượng của nguồn (cộng các dòng chưa bỏ của cùng nguồn, cùng dòng đơn).
    select coalesce(sum(g.qty), 0) into used from public.returned_goods g
     where g.order_line_id = new.order_line_id and g.voided_at is null
       and g.adjustment_id is not distinct from new.adjustment_id
       and g.reversal_id is not distinct from new.reversal_id;
    if used + new.qty > cap then
      raise exception 'HH86_RG_QTY_TOO_MUCH';
    end if;
    -- Soát chéo mục 8c: cộng mọi nguồn (trả hàng, hủy, giao không thành) trên dòng đơn, không vượt số đã giao của dòng.
    -- Khóa dòng đơn để hai lần ghi cùng lúc không cùng qua.
    perform 1 from public.order_lines x where x.id = new.order_line_id for update;
    if (select coalesce(sum(g.qty), 0) from public.returned_goods g where g.order_line_id = new.order_line_id and g.voided_at is null) + new.qty
       > l.qty_ordered + coalesce((select sum(a2.qty_change) from public.order_adjustments a2
                                    where a2.order_line_id = l.id and a2.sku = l.sku and a2.kind = 'entry_fix' and a2.status = 'approved'), 0) then
      raise exception 'HH86_RG_QTY_TOO_MUCH' using hint = 'Tổng hàng hoàn về của dòng (mọi lần) vượt số đã giao.';
    end if;
    new.customer_id := o.customer_id;
    new.sku := l.sku;
    new.unit := l.unit;
    -- Giá vốn đã ghi của dòng đơn (bản mới nhất, đúng sản phẩm của dòng), chụp lại lúc ghi.
    new.unit_cost := (select c.unit_cost from public.order_line_costs c
                       where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null
                       order by c.id desc limit 1);
    new.note := nullif(btrim(new.note), '');
    new.recorded_on := private.vn_today();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    -- Ai chịu: bắt buộc khi hỏng, bỏ trống khi bán lại được.
    if new.condition = 'resell' then
      new.payer := null;
    elsif new.payer is null then
      raise exception 'HH86_RG_PAYER_REQUIRED';
    end if;
    new.charge_adjustment_id := null;
    if new.condition = 'discard' and new.payer = 'customer' and new.adjustment_id is not null then
      new.charge_adjustment_id := private.rg_bears_adjustment(new.adjustment_id, new.qty, null);
    end if;
    return new;
  end if;

  -- UPDATE: chỉ "Bỏ dòng" một lần, có lý do.
  if old.voided_at is not null
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'void_reason']) then
    raise exception 'HH86_RG_LOCKED';
  end if;
  if r not in ('owner', 'system') then
    raise exception 'HH86_RG_OWNER_ONLY';
  end if;
  new.void_reason := nullif(btrim(new.void_reason), '');
  if new.void_reason is null then
    raise exception 'HH86_RG_VOID_REASON_REQUIRED';
  end if;
  new.voided_at := now();
  new.voided_by := auth.uid();
  return new;
end $function$;

-- 10. Ghi trả hàng (và cước nếu có) trong một lần gọi. p_id do app tạo một lần cho mỗi lần bấm Lưu; gửi lại cùng p_id
-- (mất mạng, bấm lại) thì trả về kết quả đã ghi, không ghi lặp.
create or replace function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                                    p_status text, p_ship jsonb)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  st  text;
  oid uuid;
begin
  select a.status into st from public.order_adjustments a where a.id = p_id and a.order_line_id = p_line;
  if st is not null then
    return json_build_object('status', st, 'repeat', true);
  end if;
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values (p_id, p_line, 'return', -abs(p_qty), p_reason, p_code, coalesce(p_status, 'pending'))
  returning status into st;
  if p_ship is not null then
    select l.order_id into oid from public.order_lines l where l.id = p_line;
    insert into public.return_shippings (order_id, adjustment_id, payer_case, amount, method, note)
    values (oid, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;
revoke all on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb) from public, anon;
grant execute on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb) to authenticated;
comment on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb) is
  'Ghi trả hàng và cước trong một giao dịch (soát chéo 14/12/2026). Quyền người gọi; gửi lại cùng mã không ghi lặp.';
