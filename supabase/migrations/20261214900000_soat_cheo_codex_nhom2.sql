-- Soát chéo đợt Codex, nhóm 2 (14/12/2026). Chỉ sửa hàm, không đổi bảng, không đổi quyền.

-- ===== Mục 6: gửi lại cùng mã lần ghi =====
-- Trước: thấy mã cũ là trả "đã ghi" mà không so nội dung, nên nếu người dùng đổi số lượng hoặc cước rồi bấm lại
-- thì app báo thành công nhưng máy chủ vẫn giữ nội dung cũ. Cùng mã mà khác đơn thì vấp lỗi trùng khóa khó hiểu.
-- Nay: cùng mã và cùng nội dung thì trả kết quả cũ như trước. Khác bất kỳ phần nào (đơn, dòng, loại, số lượng,
-- lý do, cước) thì báo HH86_REQUEST_CONFLICT, không ghi gì. Trạng thái (chờ duyệt / đã duyệt) không so, vì có thể đã đổi sau đó.
create or replace function private.same_ship(p_ship jsonb, p_adjustment uuid, p_reversal uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case
    when p_ship is null then not exists (select 1 from public.return_shippings s
                                          where s.adjustment_id = p_adjustment or s.reversal_id = p_reversal)
    else exists (select 1 from public.return_shippings s
                  where (s.adjustment_id = p_adjustment or s.reversal_id = p_reversal)
                    and s.payer_case = p_ship ->> 'payer_case'
                    and s.amount is not distinct from (p_ship ->> 'amount')::bigint
                    and s.method is not distinct from p_ship ->> 'method'
                    and s.note is not distinct from nullif(p_ship ->> 'note', ''))
  end $$;
revoke all on function private.same_ship(jsonb, uuid, uuid) from public, anon;
grant execute on function private.same_ship(jsonb, uuid, uuid) to authenticated, service_role;

create or replace function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                                    p_status text, p_ship jsonb)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  a   public.order_adjustments;
  st  text;
  oid uuid;
begin
  select * into a from public.order_adjustments x where x.id = p_id;
  if found then
    if a.order_line_id is distinct from p_line or a.kind <> 'return' or a.qty_change <> -abs(p_qty)
       or a.reason is distinct from p_reason or a.reason_code is distinct from p_code
       or not private.same_ship(p_ship, p_id, null) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', a.status, 'repeat', true);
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

create or replace function public.hh86_ghi_huy_giao(p_id uuid, p_order uuid, p_kind text, p_reason text, p_code text,
                                                    p_cancel_kind text, p_status text, p_ship jsonb)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  d   public.delivery_reversals;
  st  text;
  cid uuid;
begin
  select * into d from public.delivery_reversals x where x.id = p_id;
  if found then
    if d.order_id is distinct from p_order or d.kind is distinct from p_kind
       or d.reason is distinct from p_reason or d.reason_code is distinct from p_code
       or d.cancel_kind is distinct from (case when p_kind = 'cancel_order' then p_cancel_kind end)
       or not private.same_ship(p_ship, null, p_id) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', d.status, 'repeat', true);
  end if;
  select o.customer_id into cid from public.orders o where o.id = p_order;
  insert into public.delivery_reversals (id, order_id, customer_id, kind, reason, reason_code, cancel_kind, status)
  values (p_id, p_order, cid, p_kind, p_reason, p_code, case when p_kind = 'cancel_order' then p_cancel_kind end, coalesce(p_status, 'pending'))
  returning status into st;
  if p_ship is not null then
    insert into public.return_shippings (order_id, reversal_id, payer_case, amount, method, note)
    values (p_order, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;

-- ===== Mục 7: giới hạn hàng hoàn về theo từng lần giao =====
-- Trước: tổng hàng về của một dòng (mọi nguồn, mọi lần) không vượt số lượng dòng. Đơn giao, Đưa về chưa giao (hàng về đủ),
-- giao lại, khách trả tiếp thì bị chặn nhầm vì cộng cả hàng của lần giao trước. Nay mỗi nguồn hàng về thuộc một lần giao:
-- lần "Đưa về chưa giao" thuộc lần giao nó đưa về; lần trả hàng hoặc hủy đơn thuộc lần giao đang có lúc ghi.
-- Hàm trả về mã lần "Đưa về chưa giao" kết thúc lần giao đó (null = lần giao hiện tại).
create or replace function private.rg_delivery_of(p_order uuid, p_adjustment uuid, p_reversal uuid)
returns uuid language plpgsql stable security invoker set search_path = '' as $$
declare
  at timestamptz;
  k  text;
begin
  if p_reversal is not null then
    select d.kind, d.decided_at into k, at from public.delivery_reversals d where d.id = p_reversal;
    if k = 'undo_delivery' then return p_reversal; end if;
  elsif p_adjustment is not null then
    select a.created_at into at from public.order_adjustments a where a.id = p_adjustment;
  end if;
  if at is null then return null; end if;
  return (select d.id from public.delivery_reversals d
           where d.order_id = p_order and d.kind = 'undo_delivery' and d.status = 'approved' and d.decided_at >= at
           order by d.decided_at, d.id limit 1);
end $$;
revoke all on function private.rg_delivery_of(uuid, uuid, uuid) from public, anon;
grant execute on function private.rg_delivery_of(uuid, uuid, uuid) to authenticated, service_role;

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
    -- Codex mục 7 (14/12/2026): chỉ cộng hàng về của CÙNG lần giao (giao, Đưa về chưa giao, giao lại là hai lần giao khác nhau).
    if (select coalesce(sum(g.qty), 0) from public.returned_goods g where g.order_line_id = new.order_line_id and g.voided_at is null
          and private.rg_delivery_of(g.order_id, g.adjustment_id, g.reversal_id)
              is not distinct from private.rg_delivery_of(new.order_id, new.adjustment_id, new.reversal_id)) + new.qty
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

-- ===== Mục 8: trần bớt số lượng theo từng dòng đơn =====
-- Trần cũ cộng theo sản phẩm trên cả đơn: đơn có hai dòng cùng sản phẩm khác giá (2 kg × 100.000 và 5 kg × 50.000)
-- thì trả 4 kg ở dòng 2 kg vẫn qua, dòng bị âm và nợ của đơn âm. Thêm trần theo dòng: số còn lại của sản phẩm trên
-- CHÍNH dòng đó (số đặt + điều chỉnh đã duyệt + phần đang chờ bớt) không được âm. Kiểm khi ghi và khi duyệt.
-- Chạy sau c_guard (khóa các dòng của đơn đã giữ ở đó), không đổi gì của c_guard.
create or replace function private.adjust_line_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  left_qty numeric;
begin
  if coalesce(new.qty_change, 0) >= 0 or new.status = 'rejected' then
    return new;
  end if;
  if tg_op = 'UPDATE' and not (old.status = 'pending' and new.status = 'approved') then
    return new;
  end if;
  select coalesce((select l.qty_ordered from public.order_lines l
                    where l.id = new.order_line_id and l.sku = new.sku and l.removed_at is null), 0)
       + coalesce((select sum(a.qty_change) from public.order_adjustments a
                    where a.order_line_id = new.order_line_id and a.sku = new.sku and a.id <> new.id
                      and (a.status = 'approved' or (a.status = 'pending' and a.qty_change < 0))), 0)
    into left_qty;
  if left_qty + new.qty_change < 0 then
    raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Số bớt lớn hơn số còn lại của dòng đơn này.';
  end if;
  return new;
end $$;
revoke all on function private.adjust_line_cap() from public, anon;
drop trigger if exists c_line_cap on public.order_adjustments;
create trigger c_line_cap before insert or update on public.order_adjustments
  for each row execute function private.adjust_line_cap();

-- ===== Mục 9: phần chiết khấu của lần bớt hàng tính lại lúc duyệt =====
-- Lúc ghi, phần chiết khấu tính cộng dồn cả các lần đang chờ duyệt (để hiện số dự kiến). Nếu một lần đang chờ bị từ chối,
-- các lần sau đã tính trên số cộng dồn sai nên tổng có thể lệch 1 đồng (3 kg, chiết khấu 10.000 → trả 10.001).
-- Nay khi một lần bớt hàng thành "đã duyệt" (duyệt, hoặc chủ/kế toán ghi thẳng), phần chiết khấu và khoản thu thêm của nó
-- tính lại chỉ trên các lần ĐÃ DUYỆT trước nó. Cộng các lần đã duyệt luôn ra đúng chiết khấu của phần đã bớt, không lệch.
create or replace function private.discount_share_approved(p_order uuid, p_self uuid, p_amount bigint) returns bigint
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
                       and a.status = 'approved' and a.id is distinct from p_self), 0);
  prev := prev - coalesce((select sum(round(a.qty_change * a.unit_price))::bigint from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                            where l.order_id = p_order and a.kind = 'customer_bears' and a.status = 'approved' and a.id is distinct from p_self), 0);
  prev := greatest(prev, 0);
  return round(disc::numeric * least(prev + p_amount, gross) / gross)::bigint - round(disc::numeric * least(prev, gross) / gross)::bigint;
end $$;
revoke all on function private.discount_share_approved(uuid, uuid, bigint) from public, anon;
grant execute on function private.discount_share_approved(uuid, uuid, bigint) to authenticated, service_role;

create or replace function private.adjust_reprice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  od   record;
  base bigint;
  net  bigint;
begin
  if new.status <> 'approved' or coalesce(new.qty_change, 0) >= 0 or new.kind not in ('short', 'return', 'wrong_item') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'pending' then
    return new;
  end if;
  select o.id, o.discount_total, o.surcharge_bp into od
    from public.order_lines l join public.orders o on o.id = l.order_id where l.id = new.order_line_id;
  if coalesce(od.discount_total, 0) <= 0 then
    return new;
  end if;
  base := round(new.qty_change * new.unit_price)::bigint;
  new.goods_change := base + private.discount_share_approved(od.id, new.id, -base);
  net := (select o.goods_total from public.orders o where o.id = od.id)
       + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                    where l.order_id = od.id and a.status = 'approved' and a.id <> new.id), 0);
  new.surcharge_change := private.surcharge_of(net + new.goods_change, od.surcharge_bp) - private.surcharge_of(net, od.surcharge_bp);
  return new;
end $$;
revoke all on function private.adjust_reprice() from public, anon;
drop trigger if exists c_reprice on public.order_adjustments;
create trigger c_reprice before insert or update on public.order_adjustments
  for each row execute function private.adjust_reprice();
