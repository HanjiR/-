-- Soát chéo đợt Codex (14/12/2026), sau bản 3c6bff5. Chỉ đổi hàm kiểm tra, không đổi bảng, không đổi quyền bảng.
--  C3. Hàng hỏng khách chịu (nguồn là lần trả hàng): hoàn nguyên đúng phần tiền hàng đã trừ chiết khấu của lần trả đó, theo số lượng
--      khách chịu, cộng dồn (chịu từng phần hay bỏ dòng vẫn khớp đến từng đồng); thu thêm tính lại trên tiền hàng còn lại.
--      Ví dụ 5 kg × 200.000, chiết khấu 100.000, thu thêm 4,5%: trả hết rồi khách chịu cả 5 kg thì nợ lại đúng 940.500.
--  C4. Ghi điều chỉnh: khóa các dòng của đơn TRƯỚC, rồi mới đọc trạng thái đơn (hủy đơn cùng lúc thì lần sau thấy đơn đã hủy).

create or replace function private.lock_order_lines(p_order uuid) returns void
language sql security definer set search_path = '' as $$
  select null::void from (select 1 from public.order_lines l where l.order_id = p_order order by l.id for update) x
$$;
revoke all on function private.lock_order_lines(uuid) from public;
grant execute on function private.lock_order_lines(uuid) to authenticated, service_role;

-- Tiền hàng hoàn nguyên khi khách chịu p_qty (âm khi bỏ dòng) của lần trả p_src:
-- F(x) = tiền hàng đã giảm của lần trả × x / số lượng trả; lấy F(sau) − F(trước) để cộng dồn không lệch.
create or replace function private.bears_goods(p_src uuid, p_qty numeric) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare
  sq numeric; sg bigint; active numeric; base numeric;
begin
  select a.qty_change, a.goods_change into sq, sg from public.order_adjustments a where a.id = p_src;
  if sq is null or sq >= 0 then
    return null;
  end if;
  -- Các dòng khách chịu còn tính của lần trả này, như đang thấy: lúc ghi chưa có dòng mới; lúc bỏ dòng thì dòng đó đã bỏ.
  active := coalesce((select sum(g.qty) from public.returned_goods g
                       where g.adjustment_id = p_src and g.charge_adjustment_id is not null and g.voided_at is null), 0);
  base := case when p_qty > 0 then active else active - p_qty end;
  return round(sg::numeric * (base + p_qty) / sq)::bigint - round(sg::numeric * base / sq)::bigint;
end $$;
revoke all on function private.bears_goods(uuid, numeric) from public;
grant execute on function private.bears_goods(uuid, numeric) to authenticated, service_role;

CREATE OR REPLACE FUNCTION private.rg_bears_adjustment(p_adjustment uuid, p_qty numeric, p_void_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a   record;
  nid uuid := gen_random_uuid();
begin
  -- Chỉ gọi từ quy tắc của bảng Hàng hoàn về (trong trigger), không gọi thẳng được.
  if pg_trigger_depth() = 0 then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  select * into a from public.order_adjustments where id = p_adjustment;
  perform set_config('hh86.rg', p_adjustment::text, true);
  perform set_config('hh86.rg_goods', coalesce(private.bears_goods(p_adjustment, case when p_void_reason is null then p_qty else -p_qty end)::text, ''), true);
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status)
  values (nid, a.order_line_id, 'customer_bears', a.sku, a.unit_price,
          case when p_void_reason is null then p_qty else -p_qty end,
          left(case when p_void_reason is null then 'Khách chịu hàng hỏng (hàng hoàn về)'
                    else 'Bỏ dòng khách chịu hàng hỏng: ' || p_void_reason end, 500),
          'approved');
  perform set_config('hh86.rg', '', true);
  perform set_config('hh86.rg_goods', '', true);
  return nid;
end $function$;

CREATE OR REPLACE FUNCTION private.discount_share(p_order uuid, p_self uuid, p_amount bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- Khách chịu hàng hỏng hoàn nguyên phần đã trả: trừ ra, để lần trả sau nhận đúng phần chiết khấu.
  prev := prev - coalesce((select sum(round(a.qty_change * a.unit_price))::bigint from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                            where l.order_id = p_order and a.kind = 'customer_bears' and a.status = 'approved' and a.id is distinct from p_self), 0);
  prev := greatest(prev, 0);
  return round(disc::numeric * least(prev + p_amount, gross) / gross)::bigint - round(disc::numeric * least(prev, gross) / gross)::bigint;
end $function$;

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
    -- Soát chéo Codex mục 4: khóa các dòng của đơn trước (hủy đơn cũng khóa các dòng này), rồi mới đọc trạng thái đơn.
    perform private.lock_order_lines((select l.order_id from public.order_lines l where l.id = new.order_line_id));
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
      -- Soát chéo Codex mục 3: khách chịu hàng hỏng hoàn nguyên đúng tiền hàng (đã trừ chiết khấu) của lần trả, theo số lượng.
      if new.kind = 'customer_bears' and coalesce(current_setting('hh86.rg_goods', true), '') <> '' then
        new.goods_change := current_setting('hh86.rg_goods', true)::bigint;
      end if;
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
