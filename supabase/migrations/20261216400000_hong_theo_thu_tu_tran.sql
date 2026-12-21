-- Codex soát ab63667 mục 3 (16/12/2026, chủ chọn "theo thứ tự tràn"). Chỉ sửa hàm; không thêm cột, không đổi quyền bảng.
-- Hàng hỏng khách chịu của một lần trả lấy nhiều mức giá: các kg hỏng tính theo đúng thứ tự lần trả đã lấy (mức sớm nhất trước),
-- cộng dồn trên lần trả nguồn: x kg đầu tiên của lần trả có giá trị F(x) = tổng các phần đầu (phần lấy dở tính theo tỉ lệ, làm tròn).
-- Khách chịu thêm q kg khi đã chịu b kg: F(b + q) − F(b); bỏ dòng: ngược lại. Khoản nợ hàng hỏng khi hủy đơn: cùng công thức.
-- Ví dụ: 1 kg × 100.000 + Sửa ghi sai 1 kg × 200.000, trả 2 kg một lần; hỏng 1 kg: khách chịu 100.000; hỏng cả 2 kg: 300.000.

-- Lõi dựng lại các mức giá (như private.sku_replay trước đây) và, khi có p_parts_of, các phần của lần bớt đó.
create or replace function private.sku_replay_x(p_line uuid, p_sku text, p_self uuid, p_take numeric, p_price bigint, p_parts_of uuid)
returns table (kind text, seq int, price bigint, q numeric, v bigint, bq numeric, bv bigint, t timestamptz, part_q numeric, part_g bigint)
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
  xp   bigint[] := '{}';
  xq   numeric[] := '{}';
  xg   bigint[] := '{}';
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
        if a.id = p_parts_of then xp := xp || ps[k]; xq := xq || pt; xg := xg || g; end if;
      end loop;
      -- Tiền đã ghi là số thật: phần chênh (nếu có, do làm tròn khác thứ tự) dồn vào mức cuối của lần bớt.
      if lk is not null then vs[lk] := vs[lk] + (a.goods_change - sg); end if;
      -- Các phần của lần bớt p_parts_of, theo thứ tự đã lấy (phần chênh vào phần cuối, như trên): trả về rồi dừng.
      if a.id = p_parts_of then
        if coalesce(array_length(xg, 1), 0) > 0 then xg[array_length(xg, 1)] := xg[array_length(xg, 1)] + (a.goods_change - sg); end if;
        for k in 1 .. coalesce(array_length(xp, 1), 0) loop
          kind := 'part'; seq := k; price := xp[k]; q := null; v := null; bq := null; bv := null; t := null; part_q := xq[k]; part_g := xg[k];
          return next;
        end loop;
        return;
      end if;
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
  if p_parts_of is not null then
    return;
  end if;
  for k in 1 .. coalesce(array_length(ps, 1), 0) loop
    kind := 'level'; seq := k; price := ps[k]; q := qs[k]; v := vs[k]; bq := bqs[k]; bv := bvs[k]; t := ts[k]; part_q := pq[k]; part_g := pg[k];
    return next;
  end loop;
end $$;

-- Giữ cách gọi cũ: các mức giá (kind = 'level').
create or replace function private.sku_replay(p_line uuid, p_sku text, p_self uuid, p_take numeric default null, p_price bigint default null)
returns table (price bigint, q numeric, v bigint, bq numeric, bv bigint, t timestamptz, part_q numeric, part_g bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select x.price, x.q, x.v, x.bq, x.bv, x.t, x.part_q, x.part_g
    from private.sku_replay_x(p_line, p_sku, p_self, p_take, p_price, null) x
   where x.kind = 'level' order by x.seq
$$;

-- Giá trị (dương) của x đơn vị đầu tiên của lần bớt p_src, theo thứ tự các phần đã lấy. Không dựng được các phần (dữ liệu cũ):
-- theo tỉ lệ số lượng như trước.
create or replace function private.removal_value(p_src uuid, p_x numeric) returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a   record;
  p   record;
  s   numeric := 0;
  acc bigint := 0;
  n   int := 0;
begin
  select x.* into a from public.order_adjustments x where x.id = p_src;
  if a.id is null or coalesce(a.qty_change, 0) >= 0 then
    return null;
  end if;
  for p in select x.part_q, x.part_g from private.sku_replay_x(a.order_line_id, a.sku, null, null, null, p_src) x
            where x.kind = 'part' order by x.seq loop
    n := n + 1;
    if p_x >= s + p.part_q then
      acc := acc + p.part_g;
    elsif p_x > s then
      acc := acc + round(p.part_g::numeric * (p_x - s) / p.part_q)::bigint;
    end if;
    s := s + p.part_q;
  end loop;
  if n = 0 then
    return round(a.goods_change::numeric * p_x / a.qty_change)::bigint;
  end if;
  return -acc;
end $$;

-- Tiền hàng hoàn nguyên khi khách chịu p_qty (âm khi bỏ dòng) của lần trả p_src: F(sau) − F(trước), F theo thứ tự tràn.
create or replace function private.bears_goods(p_src uuid, p_qty numeric) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare
  sq numeric; active numeric; base numeric;
begin
  select a.qty_change into sq from public.order_adjustments a where a.id = p_src;
  if sq is null or sq >= 0 then
    return null;
  end if;
  -- Các dòng khách chịu còn tính của lần trả này, như đang thấy: lúc ghi chưa có dòng mới; lúc bỏ dòng thì dòng đó đã bỏ.
  active := coalesce((select sum(g.qty) from public.returned_goods g
                       where g.adjustment_id = p_src and g.charge_adjustment_id is not null and g.voided_at is null), 0);
  base := case when p_qty > 0 then active else active - p_qty end;
  return private.removal_value(p_src, base + p_qty) - private.removal_value(p_src, base);
end $$;

CREATE OR REPLACE FUNCTION private.delivery_reversals_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o      record;
  src    record;
  rgr    public.returned_goods;
  sq     numeric;
  sg     bigint;
  cum    numeric;
  prev_g bigint;
  cur_g  bigint;
begin
  if new.status <> 'approved' or (tg_op = 'UPDATE' and old.status = 'approved') then
    return null;
  end if;
  perform set_config('hh86.reversal', new.id::text, true);
  select * into o from public.orders where id = new.order_id;
  if new.receivable_id is not null then
    -- Mục 5 (15/12/2026): khóa khách trước khi bỏ khoản nợ (cùng thứ tự với lúc thu tiền).
    perform 1 from public.customers c where c.id = (select rv.customer_id from public.receivables rv where rv.id = new.receivable_id) for update;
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
    -- giữ lại thành khoản nợ "hàng hỏng" riêng, ngày phát sinh như cũ.
    -- Ca biên (14/12/2026): số tiền tính lại theo cùng công thức cộng dồn của lần trả (như private.bears_goods) trên các dòng
    -- còn hiệu lực, theo thứ tự ghi; phần làm tròn dư rơi vào dòng sau. Tổng các khoản nợ riêng = đúng số khách đang chịu
    -- trong đơn (bỏ một dòng giữa chừng cũng không lệch 1 đồng). Phần bằng 0 (chiết khấu 100%) thì không tạo khoản nợ.
    for src in
      select distinct g.adjustment_id as id from public.returned_goods g
       where g.order_id = new.order_id and g.voided_at is null and g.charge_adjustment_id is not null and g.adjustment_id is not null
    loop
      select a.qty_change, a.goods_change into sq, sg from public.order_adjustments a where a.id = src.id;
      cum := 0; prev_g := 0;
      for rgr in
        select rg.* from public.returned_goods rg
         where rg.adjustment_id = src.id and rg.voided_at is null and rg.charge_adjustment_id is not null
         order by rg.created_at, rg.id
      loop
        cum := cum + rgr.qty;
        cur_g := private.removal_value(src.id, cum);   -- Codex ab63667 mục 3: theo thứ tự tràn của lần trả
        if cur_g - prev_g > 0
           and not exists (select 1 from public.receivables rv where rv.returned_goods_id = rgr.id and rv.voided_at is null) then
          insert into public.receivables (customer_id, source_kind, order_id, returned_goods_id, goods_amount, surcharge_amount, arisen_on, due_on)
          values (rgr.customer_id, 'damage', rgr.order_id, rgr.id, cur_g - prev_g,
                  private.surcharge_of(cur_g, o.surcharge_bp) - private.surcharge_of(prev_g, o.surcharge_bp), rgr.recorded_on,
                  rgr.recorded_on + coalesce((select coalesce(c.pay_days, cg.default_pay_days, 0) from public.customers c
                                              join public.customer_groups cg on cg.code = c.group_code where c.id = rgr.customer_id), 0));
        end if;
        prev_g := cur_g;
      end loop;
    end loop;
    perform private.apply_customer_credit(o.customer_id);
  end if;
  perform set_config('hh86.reversal', '', true);
  return null;
end $function$;

do $$
declare f text;
begin
  foreach f in array array['private.sku_replay_x(uuid, text, uuid, numeric, bigint, uuid)', 'private.removal_value(uuid, numeric)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
