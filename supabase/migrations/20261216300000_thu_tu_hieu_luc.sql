-- Codex soát ab63667 (16/12/2026). Chỉ sửa hàm; không thêm cột, không đổi quyền bảng.
-- Mục 1: thứ tự tràn của các mức giá theo lúc mức có hiệu lực lần đầu (lúc duyệt), không theo lúc ghi yêu cầu:
--   duyệt muộn một yêu cầu thêm hàng không đổi cách tính các lần trả đã ghi trước đó.
-- Mục 2: Sửa ghi sai bớt ở một đơn giá không tràn sang mức khác. Lúc ghi: không quá số còn ở đơn giá đó trừ các yêu cầu bớt đang chờ
--   ở cùng đơn giá; lúc duyệt: mức đó phải còn đủ (đã duyệt), không thì chặn (HH86_ADJUST_TOO_MUCH).
-- Mục 4: thu thêm của hàng hỏng khách chịu (ghi và bỏ dòng) tính trên tiền hàng ĐÃ DUYỆT, như mọi nhánh khác.

-- Tiền hàng ròng ĐÃ DUYỆT của đơn (trừ dòng p_self).
create or replace function private.order_net_approved(p_order uuid, p_self uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select o.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                    where l.order_id = p_order and a.status = 'approved' and a.id is distinct from p_self), 0)
    from public.orders o where o.id = p_order
$$;
revoke all on function private.order_net_approved(uuid, uuid) from public, anon;
grant execute on function private.order_net_approved(uuid, uuid) to authenticated, service_role;

create or replace function private.sku_replay(p_line uuid, p_sku text, p_self uuid, p_take numeric default null, p_price bigint default null)
returns table (price bigint, q numeric, v bigint, bq numeric, bv bigint, t timestamptz, part_q numeric, part_g bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l    record;
  a    record;
  ps   bigint[] := '{}';
  qs   numeric[] := '{}';
  vs   bigint[] := '{}';
  bqs  numeric[] := '{}';
  bvs  bigint[] := '{}';
  ts   timestamptz[] := '{}';
  pq   numeric[];
  pg   bigint[];
  ord  int[];
  it   int[];
  k    int;
  tk   numeric;
  pt   numeric;
  g    bigint;
  sg   bigint;
  lk   int;
begin
  select * into l from public.order_lines where id = p_line;
  if l.id is not null and l.removed_at is null and l.sku = p_sku then
    ps := array[l.unit_price]; qs := array[l.qty_ordered]; vs := array[l.line_amount - private.line_discount(p_line)];
    bqs := qs; bvs := vs; ts := array['-infinity'::timestamptz];
  end if;
  -- Thứ tự tràn (Codex ab63667 mục 1): mức gốc của dòng trước, rồi theo lúc mức CÓ HIỆU LỰC lần đầu (lúc duyệt) trong lần dựng lại, rồi theo giá.
  -- Mức xuất hiện đúng lúc nó có hiệu lực, nên một lần duyệt muộn không đổi thứ tự (và phần lấy) của các lần bớt đã ghi trước đó.
  for a in select x.* from public.order_adjustments x
            where x.order_line_id = p_line and x.sku = p_sku and x.kind <> 'customer_bears' and x.status = 'approved' and x.id is distinct from p_self
            order by coalesce(x.approved_at, x.created_at), x.created_at, x.id loop
    k := array_position(ps, a.unit_price);
    if k is null and (a.kind = 'price_change' or a.qty_change > 0) then
      ps := ps || a.unit_price; qs := qs || 0::numeric; vs := vs || 0::bigint; bqs := bqs || 0::numeric; bvs := bvs || 0::bigint;
      ts := ts || coalesce(a.approved_at, a.created_at);
      k := array_length(ps, 1);
    end if;
    if a.kind = 'price_change' then
      vs[k] := vs[k] + a.goods_change;
      if qs[k] > 0 then bqs[k] := qs[k]; bvs[k] := vs[k]; end if;
    elsif a.qty_change > 0 then
      qs[k] := qs[k] + a.qty_change; vs[k] := vs[k] + a.goods_change; bqs[k] := qs[k]; bvs[k] := vs[k];
    elsif a.qty_change < 0 then
      select array_agg(i order by ts[i], ps[i]) into ord from generate_subscripts(ps, 1) i;
      it := case when k is null then ord else array[k] || array_remove(ord, k) end;
      tk := -a.qty_change; sg := 0; lk := null;
      foreach k in array coalesce(it, '{}') loop
        exit when tk <= 0;
        continue when qs[k] <= 0;
        pt := least(tk, qs[k]);
        g := case when vs[k] <= 0 then 0 when pt >= qs[k] then -vs[k]
                  when bqs[k] > 0 then least(round(bvs[k]::numeric * (qs[k] - pt) / bqs[k])::bigint - vs[k], 0)
                  else least(round(vs[k]::numeric * (qs[k] - pt) / qs[k])::bigint - vs[k], 0) end;
        vs[k] := vs[k] + g; qs[k] := qs[k] - pt; tk := tk - pt; sg := sg + g; lk := k;
      end loop;
      -- Tiền đã ghi là số thật: phần chênh (nếu có, do làm tròn khác thứ tự) dồn vào mức cuối của lần bớt.
      if lk is not null then vs[lk] := vs[lk] + (a.goods_change - sg); end if;
    end if;
  end loop;
  pq := array_fill(0::numeric, array[greatest(coalesce(array_length(ps, 1), 0), 1)]);
  pg := array_fill(0::bigint, array[greatest(coalesce(array_length(ps, 1), 0), 1)]);
  if p_take is not null and p_take > 0 and coalesce(array_length(ps, 1), 0) > 0 then
    select array_agg(i order by ts[i], ps[i]) into ord from generate_subscripts(ps, 1) i;
    k := array_position(ps, p_price);
    it := case when k is null then ord else array[k] || array_remove(ord, k) end;
    tk := p_take;
    foreach k in array it loop
      exit when tk <= 0;
      continue when qs[k] <= 0;
      pt := least(tk, qs[k]);
      pq[k] := pt;
      pg[k] := case when vs[k] <= 0 then 0 when pt >= qs[k] then -vs[k]
                    when bqs[k] > 0 then least(round(bvs[k]::numeric * (qs[k] - pt) / bqs[k])::bigint - vs[k], 0)
                    else least(round(vs[k]::numeric * (qs[k] - pt) / qs[k])::bigint - vs[k], 0) end;
      tk := tk - pt;
    end loop;
  end if;
  for k in 1 .. coalesce(array_length(ps, 1), 0) loop
    price := ps[k]; q := qs[k]; v := vs[k]; bq := bqs[k]; bv := bvs[k]; t := ts[k]; part_q := pq[k]; part_g := pg[k];
    return next;
  end loop;
end $$;

create or replace function private.adjustments_before()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r          text := private.effective_role();
  line_sku   text;
  line_price bigint;
  ord_status text;
  ord_bp     integer;
  ord_id     uuid;
  ord_disc   bigint;
  before_net bigint;
  take       numeric;
  pick       bigint;
  am         record;
  given_price boolean := new.unit_price is not null;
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
    -- Mục 1: giao nhầm phải sang sản phẩm khác (app đã chặn, máy chủ chặn thêm).
    if new.kind = 'wrong_item' and coalesce(new.qty_change, 0) > 0 and new.sku = line_sku then
      raise exception 'HH86_WRONG_ITEM_SAME_SKU';
    end if;
    if new.unit_price is null then
      if new.sku <> line_sku then
        raise exception 'HH86_PRICE_REQUIRED';
      end if;
      new.unit_price := line_price;
      -- Codex b324109 mục 1 (16/12/2026): bớt hàng không ghi giá bắt đầu từ mức giá thêm sớm nhất còn hàng (đã duyệt);
      -- không đủ thì tràn sang mức kế tiếp trong cùng lần ghi (xem private.sku_replay).
      if coalesce(new.qty_change, 0) < 0 and new.kind in ('short', 'return', 'wrong_item', 'entry_fix') then
        new.unit_price := coalesce((select r.price from private.sku_replay(new.order_line_id, new.sku, new.id) r
                                     where r.q > 0 order by r.t, r.price limit 1), line_price);
      end if;
    end if;

    if new.kind = 'price_change' then
      if new.goods_change is null then
        raise exception 'HH86_AMOUNT_REQUIRED';
      end if;
      new.qty_change := 0;
      -- Đổi giá luôn cho sản phẩm của dòng, ghi ở mức giá còn hàng duy nhất (nhiều mức thì price_change_line_check chặn).
      new.sku := line_sku;
      if (select count(*) from private.line_active_prices(new.order_line_id, new.id)) = 1 then
        new.unit_price := (select x from private.line_active_prices(new.order_line_id, new.id) x);
      end if;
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
    perform private.price_change_line_check(new);
    -- Bớt có ghi đơn giá, và mọi Sửa ghi sai bớt (Codex ab63667 mục 2: Sửa ghi sai không tràn sang mức khác): không quá số còn (đã duyệt)
    -- ở đơn giá đó, trừ phần các yêu cầu bớt đang chờ duyệt đã giữ chỗ ở đúng đơn giá đó. App luôn ghi đúng đơn giá của dòng hiển thị.
    if (given_price or new.kind = 'entry_fix') and coalesce(new.qty_change, 0) < 0 and new.kind in ('short', 'return', 'wrong_item', 'entry_fix')
       and coalesce((select r.q from private.sku_replay(new.order_line_id, new.sku, new.id) r where r.price = new.unit_price), 0)
           + coalesce((select sum(x.qty_change) from public.order_adjustments x
                        where x.order_line_id = new.order_line_id and x.sku = new.sku and x.unit_price = new.unit_price and x.status = 'pending'
                          and x.qty_change < 0 and x.kind in ('short', 'return', 'wrong_item', 'entry_fix') and x.id is distinct from new.id), 0)
           < -new.qty_change then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Số bớt lớn hơn số đang ghi ở đơn giá này.';
    end if;
    -- Mục 1–2: tiền theo giá hiệu lực của nhóm giá (đã gồm chiết khấu chia cho dòng); thu thêm tính lại.
    if new.kind in ('short', 'return', 'wrong_item', 'entry_fix', 'price_change') then
      select * into am from private.adjust_amounts(new);
      new.goods_change := am.goods;
      new.surcharge_change := am.surcharge;
    else
      -- Thu thêm luôn tính cộng dồn trên tiền hàng ròng của đơn (chênh lệch trước/sau), như phần bớt.
      -- Codex ab63667 mục 4: trên tiền hàng ĐÃ DUYỆT (như mọi nhánh khác), không gồm yêu cầu đang chờ.
      before_net := private.order_net_approved(ord_id, new.id);
      new.surcharge_change := private.surcharge_of(before_net + new.goods_change, ord_bp) - private.surcharge_of(before_net, ord_bp);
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
    perform private.price_change_line_check(new);
    -- Codex ab63667 mục 2: Sửa ghi sai bớt ở một đơn giá: lúc duyệt mức đó phải còn đủ (đã duyệt), không tràn sang mức khác.
    if new.kind = 'entry_fix' and coalesce(new.qty_change, 0) < 0
       and coalesce((select r.q from private.sku_replay(new.order_line_id, new.sku, new.id) r where r.price = new.unit_price), 0) < -new.qty_change then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Đơn giá này không còn đủ số để bớt.';
    end if;
  end if;
  if new.status <> old.status then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;
