-- Codex soát b324109 (16/12/2026). Chỉ sửa hàm; không thêm cột, không đổi quyền bảng.
-- Mục 1 (phương án tràn, chủ duyệt): một lần bớt hàng (trả, giao thiếu, giao nhầm, Sửa ghi sai bớt) lấy mức giá bắt đầu (mức ghi trên bản ghi;
--   không ghi thì mức thêm sớm nhất còn hàng), hết mức đó thì tràn sang mức kế tiếp (xếp theo lần thêm sớm nhất, rồi theo giá), trong cùng lần ghi.
--   Ví dụ: 2 kg × 100.000 + Sửa ghi sai 2 kg × 200.000, đã trả 1 kg: trả tiếp 2 kg một lần hay hai lần 1 kg đều còn 200.000.
-- Mục 1 và 5: giá trị bớt của mỗi mức tính CỘNG DỒN từ giá trị gốc của mức (gốc đặt lại khi thêm hàng hoặc đổi giá ở mức đó):
--   giá trị còn sau khi bớt = làm tròn(giá trị gốc × số còn sau / số gốc); phần bớt = chênh lệch. Trả một lần hay chia nhiều lần ra cùng số.
-- Thu thêm: luôn tính cộng dồn trên tiền hàng ròng của đơn (chênh lệch trước/sau), kể cả đơn không chiết khấu, và tính lại lúc duyệt.
-- Mục 2: chốt chặn đổi giá cả dòng nhiều mức chỉ đếm số lượng ĐÃ DUYỆT (không đếm yêu cầu bớt đang chờ), lúc gửi và lúc duyệt.
-- Trạng thái các mức được dựng lại từ các điều chỉnh đã duyệt theo thứ tự có hiệu lực (lúc duyệt, lúc ghi, mã).

-- Dựng lại các mức giá của một sản phẩm trên một dòng: số còn (q), giá trị còn (v, sau chiết khấu), gốc (bq, bv), thứ tự tràn (t).
-- p_take, p_price: phần bớt thử (không ghi) bắt đầu ở mức p_price; part_q, part_g là phần lấy ở mỗi mức.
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
  -- Thứ tự tràn: mức gốc của dòng trước, rồi theo lần thêm (đã duyệt) sớm nhất, rồi theo giá.
  for a in select x.unit_price p, min(x.created_at) tt from public.order_adjustments x
            where x.order_line_id = p_line and x.sku = p_sku and x.kind not in ('customer_bears', 'price_change')
              and x.status = 'approved' and x.qty_change > 0 and x.id is distinct from p_self
            group by x.unit_price loop
    if array_position(ps, a.p) is null then
      ps := ps || a.p; qs := qs || 0::numeric; vs := vs || 0::bigint; bqs := bqs || 0::numeric; bvs := bvs || 0::bigint; ts := ts || a.tt;
    end if;
  end loop;
  for a in select x.* from public.order_adjustments x
            where x.order_line_id = p_line and x.sku = p_sku and x.kind <> 'customer_bears' and x.status = 'approved' and x.id is distinct from p_self
            order by coalesce(x.approved_at, x.created_at), x.created_at, x.id loop
    k := array_position(ps, a.unit_price);
    if k is null and (a.kind = 'price_change' or a.qty_change > 0) then
      ps := ps || a.unit_price; qs := qs || 0::numeric; vs := vs || 0::bigint; bqs := bqs || 0::numeric; bvs := bvs || 0::bigint; ts := ts || 'infinity'::timestamptz;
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

-- Số và giá trị còn (đã duyệt) của một mức giá. p_pending không còn dùng (giữ để gọi như cũ).
create or replace function private.bucket_state(p_line uuid, p_sku text, p_price bigint, p_self uuid, p_pending boolean,
                                                out q numeric, out v bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select r.q from private.sku_replay(p_line, p_sku, p_self) r where r.price = p_price), 0),
         coalesce((select r.v from private.sku_replay(p_line, p_sku, p_self) r where r.price = p_price), 0)::bigint
$$;

-- Tiền hàng khi bớt p_take bắt đầu ở mức p_price, tràn sang mức kế tiếp. Không đủ hàng thì null. Không bao giờ dương.
create or replace function private.bucket_take(p_line uuid, p_sku text, p_price bigint, p_self uuid, p_take numeric)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case when coalesce(sum(greatest(r.q, 0)), 0) < p_take then null else least(coalesce(sum(r.part_g), 0), 0) end::bigint
    from private.sku_replay(p_line, p_sku, p_self, p_take, p_price) r
$$;

-- Mục 2: các mức giá còn hàng ĐÃ DUYỆT của sản phẩm của dòng (không tính yêu cầu bớt đang chờ).
create or replace function private.line_active_prices(p_line uuid, p_self uuid)
returns setof bigint
language sql
stable
security definer
set search_path = ''
as $$
  select r.price from public.order_lines l, private.sku_replay(l.id, l.sku, p_self) r
   where l.id = p_line and r.q > 0 order by r.price
$$;

create or replace function private.adjust_amounts(p_new public.order_adjustments, out goods bigint, out surcharge bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  od    record;
  ln    record;
  ld    bigint;
  net   bigint;
  cum   bigint;
begin
  select o.id, o.discount_total, o.surcharge_bp, o.goods_total, o.surcharge_total into od
    from public.order_lines l join public.orders o on o.id = l.order_id where l.id = p_new.order_line_id;
  select * into ln from public.order_lines where id = p_new.order_line_id;
  goods := p_new.goods_change;
  if p_new.kind in ('short', 'return', 'wrong_item', 'entry_fix') then
    if p_new.qty_change < 0 then
      goods := coalesce(private.bucket_take(p_new.order_line_id, p_new.sku, p_new.unit_price, p_new.id, -p_new.qty_change),
                        round(p_new.qty_change * p_new.unit_price)::bigint);
      goods := least(goods, 0);
    else
      goods := round(p_new.qty_change * p_new.unit_price)::bigint;
      if p_new.kind = 'entry_fix' and coalesce(ln.line_amount, 0) > 0 then
        ld := private.line_discount(p_new.order_line_id);
        if ld > 0 then
          goods := goods - round(goods::numeric * ld / ln.line_amount)::bigint;
        end if;
      end if;
    end if;
  end if;
  net := od.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                     where l.order_id = od.id and a.status = 'approved' and a.id is distinct from p_new.id), 0);
  -- Thu thêm cộng dồn trên tiền hàng ròng của đơn (mọi đơn): trả một lần hay chia nhiều lần ra cùng số.
  surcharge := private.surcharge_of(net + goods, od.surcharge_bp) - private.surcharge_of(net, od.surcharge_bp);
  if goods < 0 then
    cum := od.surcharge_total + coalesce((select sum(a.surcharge_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                           where l.order_id = od.id and a.status = 'approved' and a.id is distinct from p_new.id), 0);
    if net + goods <= 0 or cum + surcharge < 0 then
      surcharge := -greatest(cum, 0);
    end if;
  end if;
end $$;

-- Tính lại lúc duyệt: phần bớt và giảm giá tính lại cả tiền hàng; mọi loại khác tính lại thu thêm (cộng dồn trên tiền hàng ròng lúc duyệt).
create or replace function private.adjust_reprice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  am  record;
  od  record;
  net bigint;
begin
  if new.status <> 'approved' or (tg_op = 'UPDATE' and old.status <> 'pending') then
    return new;
  end if;
  if (new.kind in ('short', 'return', 'wrong_item', 'entry_fix') and coalesce(new.qty_change, 0) < 0)
     or (new.kind = 'price_change' and new.goods_change < 0) then
    select * into am from private.adjust_amounts(new);
    new.goods_change := am.goods;
    new.surcharge_change := am.surcharge;
  elsif tg_op = 'UPDATE' then
    select o.id, o.surcharge_bp, o.goods_total into od from public.order_lines l join public.orders o on o.id = l.order_id where l.id = new.order_line_id;
    net := od.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                       where l.order_id = od.id and a.status = 'approved' and a.id is distinct from new.id), 0);
    new.surcharge_change := private.surcharge_of(net + new.goods_change, od.surcharge_bp) - private.surcharge_of(net, od.surcharge_bp);
  end if;
  return new;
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
    -- Bớt có ghi đơn giá: không quá số đang còn (đã duyệt) ở đơn giá đó. App luôn ghi đúng đơn giá của dòng hiển thị.
    if given_price and coalesce(new.qty_change, 0) < 0 and new.kind in ('short', 'return', 'wrong_item', 'entry_fix')
       and coalesce((select r.q from private.sku_replay(new.order_line_id, new.sku, new.id) r where r.price = new.unit_price), 0) < -new.qty_change then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Số bớt lớn hơn số đang ghi ở đơn giá này.';
    end if;
    -- Mục 1–2: tiền theo giá hiệu lực của nhóm giá (đã gồm chiết khấu chia cho dòng); thu thêm tính lại.
    if new.kind in ('short', 'return', 'wrong_item', 'entry_fix', 'price_change') then
      select * into am from private.adjust_amounts(new);
      new.goods_change := am.goods;
      new.surcharge_change := am.surcharge;
    else
      -- Thu thêm luôn tính cộng dồn trên tiền hàng ròng của đơn (chênh lệch trước/sau), như phần bớt.
      before_net := private.order_net_goods(ord_id, new.id);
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
  end if;
  if new.status <> old.status then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;


do $$
declare f text;
begin
  foreach f in array array['private.sku_replay(uuid, text, uuid, numeric, bigint)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
