-- Lỗi 1 của Codex soát 7334225..7fe4cc7 (24/12/2026): đơn có chiết khấu, Sửa ghi sai lên rồi sửa về thì tiền khách phải trả bị lệch.
-- Nguyên nhân: phần thêm tính theo đơn giá trừ chiết khấu của dòng gốc, phần bớt lại tính theo giá bình quân của mức giá.
-- CÁCH 1, chủ DUYỆT 24/12/2026 (docs/cong-no-ncc.md, mục cuối):
--   (1) Sửa ghi sai thêm vào mức giá đang có thì tính theo giá thực của mức đó (đã gồm chiết khấu, đổi giá), và giữ nguyên giá thực đó qua các
--       lần thêm bớt. Sửa về số cũ thì tiền về đúng số cũ.
--   (2) Chuyển giữa hai dòng của một đơn (cùng lần gửi, cùng sản phẩm, cùng đơn giá): tiền phần thêm bằng đúng tiền phần bớt.
-- KHÔNG tính lại số đã ghi: goods_change, surcharge_change của mọi điều chỉnh đã có giữ nguyên. Chỉ sửa hàm; không thêm bảng, cột, quyền.
-- Chỉ dùng các hàm có trước phần kho (đến 20261222600000), nên đưa lên riêng được, không cần các file kho và nhà cung cấp.
-- App xem trước (app/js/logic.js: skuReplay, adjustGoods, adjustBatch, effectiveLines) phải giữ cùng công thức.

-- 1. Giá thực của một mức giá: eq, ev là gốc (số lượng, tiền); val là giá trị của mức sau khi thêm d.
--    Giá trị đang có không khớp gốc (dữ liệu cũ) thì lấy chính số đang có làm gốc, không sửa phần đã lệch. Mức chưa có gốc: để trống.
create or replace function private.level_add(q numeric, v bigint, bq numeric, bv bigint, d numeric, out eq numeric, out ev bigint, out val bigint)
language plpgsql immutable set search_path = '' as $$
begin
  if bq > 0 and ((q <= 0 and v = 0) or (q > 0 and v = round(bv::numeric * q / bq)::bigint)) then
    eq := bq; ev := bv;
  elsif q > 0 then
    eq := q; ev := v;
  else
    return;
  end if;
  val := round(ev::numeric * (q + d) / eq)::bigint;
end $$;

-- 2. Phần chuyển từ dòng khác của cùng đơn: cùng lần gửi (cùng giờ ghi, cùng người ghi, như chốt duyệt theo lần gửi), cùng sản phẩm, cùng
--    đơn giá. Duyệt muộn: máy chủ có thể xử lý phần thêm trước phần bớt (thứ tự do cơ sở dữ liệu chọn), nên phần bớt còn chờ thì tính ngay
--    số tiền mà nó sắp được ghi. t: số lượng nhận từ phần bớt; g: đúng số tiền của phần đó (chia theo số lượng, cộng dồn, nên cộng lại không lệch đồng nào).
create or replace function private.fix_pool(p_new public.order_adjustments, out t numeric, out g bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  qm numeric;
  gm bigint;
  qp numeric;
begin
  select coalesce(sum(-x.qty_change) filter (where x.qty_change < 0 and x.order_line_id <> p_new.order_line_id), 0),
         coalesce(sum(case when x.status = 'pending' and p_new.status = 'approved'
                           then -private.bucket_take(x.order_line_id, x.sku, x.unit_price, x.id, -x.qty_change) else -x.goods_change end)
                    filter (where x.qty_change < 0 and x.order_line_id <> p_new.order_line_id), 0),
         coalesce(sum(x.qty_change) filter (where x.qty_change > 0), 0)
    into qm, gm, qp
    from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
   where l.order_id = (select l2.order_id from public.order_lines l2 where l2.id = p_new.order_line_id)
     and x.kind = 'entry_fix' and x.created_at = p_new.created_at and x.created_by is not distinct from p_new.created_by
     and x.sku = p_new.sku and x.unit_price = p_new.unit_price and x.id is distinct from p_new.id
     and (x.status = 'approved' or (x.status = 'pending' and (x.qty_change < 0 or p_new.status is distinct from 'approved')));
  t := least(p_new.qty_change, greatest(qm - qp, 0));
  g := case when t > 0 then round(gm::numeric * (qp + t) / qm)::bigint - round(gm::numeric * qp / qm)::bigint else 0 end;
end $$;

-- 3. Dựng lại các mức giá: chỉ đổi nhánh thêm hàng ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.sku_replay_x(p_line uuid, p_sku text, p_self uuid, p_take numeric, p_price bigint, p_parts_of uuid)
 RETURNS TABLE(kind text, seq integer, price bigint, q numeric, v bigint, bq numeric, bv bigint, t timestamp with time zone, part_q numeric, part_g bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  leq  numeric;
  lev  bigint;
  lval bigint;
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
      -- Cách 1 (chủ DUYỆT 24/12/2026): Sửa ghi sai thêm đúng theo giá thực của mức thì GIỮ gốc của giá thực, để bớt lại ra đúng số cũ.
      leq := null;
      if a.kind = 'entry_fix' then select x.eq, x.ev, x.val into leq, lev, lval from private.level_add(qs[k], vs[k], bqs[k], bvs[k], a.qty_change) x; end if;
      qs[k] := qs[k] + a.qty_change; vs[k] := vs[k] + a.goods_change; bqs[k] := qs[k]; bvs[k] := vs[k];
      if leq is not null and lval = vs[k] then bqs[k] := leq; bvs[k] := lev; end if;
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
end $function$;

-- 4. Tiền của một điều chỉnh: chỉ đổi nhánh thêm của Sửa ghi sai ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.adjust_amounts(p_new order_adjustments, OUT goods bigint, OUT surcharge bigint)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  od    record;
  ln    record;
  ld    bigint;
  net   bigint;
  cum   bigint;
  lv    record;
  ra    record;
  po    record;
  con   numeric;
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
      if p_new.kind = 'entry_fix' then
        -- Cách 1 (chủ DUYỆT 24/12/2026). Phần chuyển từ dòng khác của đơn trong cùng lần gửi: tiền thêm = đúng tiền bớt.
        select * into po from private.fix_pool(p_new);
        con := p_new.qty_change - po.t;
        goods := po.g;
        if con > 0 then
          -- Phần còn lại: theo giá thực của mức giá đang có (đã gồm chiết khấu, đổi giá). Mức chưa từng có: đơn giá trừ chiết khấu của dòng.
          select r.q, r.v, r.bq, r.bv into lv from private.sku_replay(p_new.order_line_id, p_new.sku, p_new.id) r where r.price = p_new.unit_price;
          select * into ra from private.level_add(lv.q, lv.v, lv.bq, lv.bv, con);
          if ra.eq is not null then
            goods := goods + greatest(ra.val - lv.v, 0);
          else
            net := round(con * p_new.unit_price)::bigint;
            ld := case when coalesce(ln.line_amount, 0) > 0 then private.line_discount(p_new.order_line_id) else 0 end;
            goods := goods + net - case when ld > 0 then round(net::numeric * ld / ln.line_amount)::bigint else 0 end;
          end if;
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
end $function$;

-- 5. Tính lại lúc duyệt: thêm phần thêm của Sửa ghi sai --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.adjust_reprice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  am  record;
  od  record;
  net bigint;
begin
  if new.status <> 'approved' or (tg_op = 'UPDATE' and old.status <> 'pending') then
    return new;
  end if;
  -- Cách 1 (chủ DUYỆT 24/12/2026): phần thêm của Sửa ghi sai cũng tính lại lúc duyệt, như phần bớt.
  if (new.kind in ('short', 'return', 'wrong_item', 'entry_fix') and coalesce(new.qty_change, 0) < 0)
     or (new.kind = 'entry_fix' and new.qty_change > 0)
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
end $function$;

-- 6. Phiếu: chiết khấu và đổi giá còn lại của từng mức, dựng lại cả đơn một lượt theo lịch sử. Phần thêm theo giá thực mang phần đổi giá
--    theo tỷ lệ của mức; phần chuyển mang đúng đổi giá của phần bớt, còn lại là chiết khấu. Mọi trường hợp khác y như trước.
create or replace function private.phieu_replay(p_order uuid) returns table (line_id uuid, sku text, seq integer, disc bigint, pc bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  l    record;
  a    record;
  leq  numeric;
  lev  bigint;
  lval bigint;
  li   uuid[] := '{}';
  sk   text[] := '{}';
  ps   bigint[] := '{}';
  sq   int[] := '{}';
  qs   numeric[] := '{}';
  bqs  numeric[] := '{}';
  vs   bigint[] := '{}';
  bvs  bigint[] := '{}';
  ts   timestamptz[] := '{}';
  ds   bigint[] := '{}';
  bds  bigint[] := '{}';
  bqd  numeric[] := '{}';   -- gốc riêng của chiết khấu: lấy lại sau mỗi lần thêm như trước, để phiếu cũ không đổi một đồng nào
  pcs  bigint[] := '{}';
  bpc  bigint[] := '{}';
  mk   text[] := '{}';      -- các phần bớt, thêm của Sửa ghi sai theo lần gửi: khóa, dòng, số lượng, tiền, đổi giá
  ml   uuid[] := '{}';
  mq   numeric[] := '{}';
  mg   bigint[] := '{}';
  mp   bigint[] := '{}';
  key  text;
  it   int[];
  k    int;
  lk   int;
  tk   numeric;
  pt   numeric;
  g    bigint;
  sg   bigint;
  d0   bigint;
  p0   bigint;
  dp   bigint;
  qm   numeric;
  gm   bigint;
  pm   bigint;
  qp   numeric;
  t    numeric;
  con  numeric;
begin
  for l in select x.* from public.order_lines x where x.order_id = p_order and x.removed_at is null loop
    li := li || l.id; sk := sk || l.sku; ps := ps || l.unit_price; sq := sq || 1; qs := qs || l.qty_ordered; bqs := bqs || l.qty_ordered; bqd := bqd || l.qty_ordered;
    d0 := private.line_discount(l.id);
    vs := vs || (l.line_amount - d0); bvs := bvs || (l.line_amount - d0); ts := ts || '-infinity'::timestamptz;
    ds := ds || d0; bds := bds || d0; pcs := pcs || 0::bigint; bpc := bpc || 0::bigint;
  end loop;
  for a in select x.* from public.order_adjustments x join public.order_lines ol on ol.id = x.order_line_id
            where ol.order_id = p_order and x.kind <> 'customer_bears' and x.status = 'approved'
            -- Phần thêm được máy chủ duyệt trước phần bớt của cùng lần chuyển: dựng phần bớt trước (hai dòng khác nhau, tiền không đổi).
            order by least(coalesce(x.approved_at, x.created_at), (
                       select min(y.approved_at) from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id
                        where x.kind = 'entry_fix' and x.qty_change < 0 and yl.order_id = p_order and y.order_line_id <> x.order_line_id
                          and y.kind = 'entry_fix' and y.qty_change > 0 and y.status = 'approved' and y.created_at = x.created_at
                          and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price)),
                     (x.kind = 'entry_fix' and x.qty_change < 0) desc, x.created_at, x.id loop
    select i into k from generate_subscripts(ps, 1) i where li[i] = a.order_line_id and sk[i] = a.sku and ps[i] = a.unit_price;
    if k is null and (a.kind = 'price_change' or a.qty_change > 0) then
      li := li || a.order_line_id; sk := sk || a.sku; ps := ps || a.unit_price;
      sq := sq || (select count(*)::int + 1 from generate_subscripts(sq, 1) i where li[i] = a.order_line_id and sk[i] = a.sku);
      qs := qs || 0::numeric; bqs := bqs || 0::numeric; bqd := bqd || 0::numeric; vs := vs || 0::bigint; bvs := bvs || 0::bigint; ts := ts || coalesce(a.approved_at, a.created_at);
      ds := ds || 0::bigint; bds := bds || 0::bigint; pcs := pcs || 0::bigint; bpc := bpc || 0::bigint;
      k := array_length(ps, 1);
    end if;
    key := a.created_at::text || '|' || coalesce(a.created_by::text, '') || '|' || a.unit_price || '|' || a.sku;
    if a.kind = 'price_change' then
      vs[k] := vs[k] + a.goods_change; pcs[k] := pcs[k] + a.goods_change;
      if qs[k] > 0 then bqs[k] := qs[k]; bvs[k] := vs[k]; bqd[k] := qs[k]; bds[k] := ds[k]; bpc[k] := pcs[k]; end if;
    elsif a.qty_change > 0 then
      leq := null; t := 0; dp := 0; con := a.qty_change;
      if a.kind = 'entry_fix' then
        select coalesce(sum(mq[i]) filter (where mq[i] < 0 and ml[i] <> a.order_line_id), 0) * -1, coalesce(sum(mg[i]) filter (where mq[i] < 0 and ml[i] <> a.order_line_id), 0),
               coalesce(sum(mp[i]) filter (where mq[i] < 0 and ml[i] <> a.order_line_id), 0),
               coalesce(sum(mq[i]) filter (where mq[i] > 0), 0)
          into qm, gm, pm, qp from generate_subscripts(mk, 1) i where mk[i] = key;
        t := least(con, greatest(qm - qp, 0));
        select x.eq, x.ev, x.val into leq, lev, lval from private.level_add(qs[k], vs[k], bqs[k], bvs[k], con) x;
      end if;
      if leq is not null and lval = vs[k] + a.goods_change then
        -- Theo giá thực: giữ gốc của tiền; phần đổi giá đi theo tỷ lệ của mức.
        if leq is distinct from bqs[k] or lev is distinct from bvs[k] then bqs[k] := leq; bvs[k] := lev; bpc[k] := pcs[k]; end if;
        dp := round(bpc[k]::numeric * (qs[k] + con) / bqs[k])::bigint - pcs[k];
        vs[k] := lval;
      else
        if t > 0 then
          -- Phần chuyển (tiền phải đúng như adjust_amounts tính; khác thì là dòng ghi theo cách cũ, dựng như cũ): mang đúng phần đổi giá của phần bớt.
          con := con - t; dp := round(pm::numeric * (qp + t) / qm)::bigint - round(pm::numeric * qp / qm)::bigint;
          g := a.goods_change - (round(gm::numeric * (qp + t) / qm)::bigint - round(gm::numeric * qp / qm)::bigint);
          if con > 0 and leq is not null then
            select x.eq, x.ev, x.val into leq, lev, lval from private.level_add(qs[k], vs[k], bqs[k], bvs[k], con) x;
            if g = greatest(lval - vs[k], 0) then
              if leq is distinct from bqs[k] or lev is distinct from bvs[k] then bqs[k] := leq; bpc[k] := pcs[k]; end if;
              dp := dp + round(bpc[k]::numeric * (qs[k] + con) / bqs[k])::bigint - pcs[k];
            else
              dp := 0;
            end if;
          elsif con <= 0 and g <> 0 then
            dp := 0;
          end if;
        end if;
        vs[k] := vs[k] + a.goods_change; bqs[k] := qs[k] + a.qty_change; bvs[k] := vs[k]; bpc[k] := pcs[k] + dp;
      end if;
      qs[k] := qs[k] + a.qty_change; pcs[k] := pcs[k] + dp;
      -- Chiết khấu của phần thêm = tiền theo đơn giá + phần đổi giá mang theo − tiền đã ghi.
      ds[k] := ds[k] + greatest(round(a.qty_change * a.unit_price)::bigint + dp - a.goods_change, 0); bqd[k] := qs[k]; bds[k] := ds[k];
      if a.kind = 'entry_fix' then mk := mk || key; ml := ml || a.order_line_id; mq := mq || a.qty_change; mg := mg || 0::bigint; mp := mp || 0::bigint; end if;
    elsif a.qty_change < 0 then
      select array_agg(i order by (i is distinct from k), ts[i], ps[i]) into it from generate_subscripts(ps, 1) i where li[i] = a.order_line_id and sk[i] = a.sku;
      tk := -a.qty_change; sg := 0; lk := null; dp := 0;
      foreach k in array coalesce(it, '{}') loop
        exit when tk <= 0;
        continue when qs[k] <= 0;
        pt := least(tk, qs[k]); p0 := pcs[k];
        g := case when vs[k] <= 0 then 0 when pt >= qs[k] then -vs[k]
                  when bqs[k] > 0 then least(round(bvs[k]::numeric * (qs[k] - pt) / bqs[k])::bigint - vs[k], 0)
                  else least(round(vs[k]::numeric * (qs[k] - pt) / qs[k])::bigint - vs[k], 0) end;
        ds[k] := case when pt >= qs[k] then 0 when bqd[k] > 0 then round(bds[k]::numeric * (qs[k] - pt) / bqd[k])::bigint
                      else round(ds[k]::numeric * (qs[k] - pt) / qs[k])::bigint end;
        pcs[k] := case when pt >= qs[k] then 0 when bqs[k] > 0 then round(bpc[k]::numeric * (qs[k] - pt) / bqs[k])::bigint
                       else round(pcs[k]::numeric * (qs[k] - pt) / qs[k])::bigint end;
        vs[k] := vs[k] + g; qs[k] := qs[k] - pt; tk := tk - pt; sg := sg + g; lk := k; dp := dp + p0 - pcs[k];
      end loop;
      if lk is not null then vs[lk] := vs[lk] + (a.goods_change - sg); end if;
      if a.kind = 'entry_fix' then mk := mk || key; ml := ml || a.order_line_id; mq := mq || a.qty_change; mg := mg || -a.goods_change; mp := mp || dp; end if;
    end if;
  end loop;
  for k in 1 .. coalesce(array_length(ps, 1), 0) loop
    line_id := li[k]; sku := sk[k]; seq := sq[k]; disc := ds[k]; pc := pcs[k];
    return next;
  end loop;
end $$;

create or replace function private.phieu_disc_replay(p_line uuid, p_sku text) returns table (seq integer, disc bigint)
language sql stable security definer set search_path = '' as $$
  select r.seq, r.disc from private.phieu_replay((select l.order_id from public.order_lines l where l.id = p_line)) r
   where r.line_id = p_line and r.sku = p_sku order by r.seq $$;
create or replace function private.phieu_pc_replay(p_line uuid, p_sku text) returns table (seq integer, pc bigint)
language sql stable security definer set search_path = '' as $$
  select r.seq, r.pc from private.phieu_replay((select l.order_id from public.order_lines l where l.id = p_line)) r
   where r.line_id = p_line and r.sku = p_sku order by r.seq $$;

-- 7. Phiếu: chỉ đổi chỗ lấy chiết khấu và đổi giá còn lại (gọi phieu_replay một lần); mọi phần khác y như trước --------------------------
CREATE OR REPLACE FUNCTION public.hh86_phieu(p_order uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r json;
begin
  if p_order is null or auth.uid() is null or not private.can_see_order(p_order) then
    raise exception 'HH86_NOT_ALLOWED';
  end if;
  with o as (
    select od.* from public.orders od where od.id = p_order
  ), rb as (
    select b.* from public.receivable_balances b
     where b.order_id = p_order and b.source_kind = 'order' and b.voided_at is null
     order by b.arisen_on desc, b.id desc limit 1
  ), lv as (
    select l.id as line_id, l.created_at as line_at, s.sku, (s.sku = l.sku) as own, x.n, x.price, x.q, x.v, x.bq, x.bv, l.qty_ordered as qo,
           case when s.sku = l.sku then l.unit else p.base_unit end as unit, p.name, p.slip_name
      from public.order_lines l
      cross join lateral (select l.sku
                          union
                          select a.sku from public.order_adjustments a
                           where a.order_line_id = l.id and a.status = 'approved' and a.kind <> 'customer_bears') s(sku)
      cross join lateral private.sku_replay(l.id, s.sku, null) with ordinality x(price, q, v, bq, bv, t, part_q, part_g, n)
      left join public.products p on p.sku = s.sku
     where l.order_id = p_order and l.removed_at is null and (x.q <> 0 or x.v <> 0)
  ), bears as (
    select coalesce(sum(a.goods_change), 0)::bigint as goods
      from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
     where l.order_id = p_order and a.kind = 'customer_bears' and a.status = 'approved'
  ), adj as (
    select coalesce(sum(a.goods_change), 0)::bigint as goods, coalesce(sum(a.surcharge_change), 0)::bigint as surcharge
      from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
     where l.order_id = p_order and a.status = 'approved'
  ), pr as materialized (
    -- Dựng lại cả đơn một lượt (24/12/2026), thay cho hai hàm gọi theo từng dòng.
    select * from private.phieu_replay(p_order)
  ), lp as (
    select lv.*, round(lv.q * lv.price)::bigint as gross,
           coalesce((select r.pc from pr r where r.line_id = lv.line_id and r.sku = lv.sku and r.seq = lv.n), 0)::bigint as pc_left
      from lv
  ), ld as (
    -- Chiết khấu còn lại của từng mức, dựng lại theo lịch sử như adjust_amounts (private.phieu_replay), kể cả hàng ghi thêm
    -- bằng Sửa ghi sai (mang chiết khấu theo tỷ lệ của dòng) và chiết khấu 100%.
    select lp.*, coalesce((select r.disc from pr r where r.line_id = lp.line_id and r.sku = lp.sku and r.seq = lp.n), 0)::bigint as disc
      from lp
  ), pc as (
    -- Đổi giá = đúng phần đổi giá còn lại dựng từ lịch sử (không suy ra từ chênh lệch); phần lệch còn lại là làm tròn.
    select coalesce(sum(ld.pc_left), 0)::bigint as goods, coalesce(sum(ld.disc), 0)::bigint as disc,
           coalesce(sum(ld.v - ld.gross - ld.pc_left + ld.disc), 0)::bigint as rnd from ld
  ), f as (
    select o.id, o.order_no, o.status, o.delivered_at, o.delivery_on, o.surcharge_bp, o.discount_total,
           (rb.id is not null) as has_rec,
           coalesce(rb.goods_due, o.goods_total + adj.goods)::bigint as goods,
           coalesce(rb.surcharge_due, o.surcharge_total + adj.surcharge)::bigint as surcharge,
           coalesce(rb.goods_paid + rb.surcharge_paid, 0)::bigint as paid,
           coalesce(rb.total_outstanding, 0)::bigint as outstanding,
           rb.due_on,
           ((select coalesce(sum(lv.v), 0) from lv) + bears.goods)::bigint as lines_goods,
           bears.goods as bears_goods,
           pc.goods as price_change,
           pc.disc as discount_applied,
           pc.rnd as rounding
      from o cross join adj cross join bears cross join pc left join rb on true
  )
  select json_build_object(
    'order_id', f.id, 'order_no', f.order_no, 'status', f.status, 'delivered_at', f.delivered_at, 'delivery_on', f.delivery_on,
    'surcharge_bp', f.surcharge_bp, 'discount', f.discount_total,
    'lines', (select coalesce(json_agg(json_build_object(
                'line_id', lv.line_id, 'sku', lv.sku, 'name', lv.name, 'slip_name', lv.slip_name, 'unit', lv.unit,
                'qty', lv.q, 'price', lv.price, 'gross', round(lv.q * lv.price)::bigint, 'amount', lv.v)
                order by lv.line_at, lv.line_id, lv.own desc, lv.sku, lv.n), '[]'::json) from lv),
    'bears_goods', f.bears_goods,
    'price_change', f.price_change, 'discount_applied', f.discount_applied, 'rounding', f.rounding,
    'adjusted', exists (select 1 from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                         where l.order_id = p_order and a.status = 'approved'),
    'goods', f.goods, 'surcharge', f.surcharge, 'total', f.goods + f.surcharge,
    'paid', f.paid, 'outstanding', f.outstanding, 'due_on', f.due_on,
    'has_receivable', f.has_rec,
    'lines_match', f.lines_goods = f.goods,
    'qr', f.status = 'delivered' and f.has_rec and f.outstanding > 0 and f.lines_goods = f.goods,
    'qr_amount', case when f.status = 'delivered' and f.has_rec and f.outstanding > 0 and f.lines_goods = f.goods then f.outstanding end)
    into r
    from f;
  if r is null then
    raise exception 'HH86_NOT_ALLOWED';
  end if;
  return r;
end $function$;

revoke all on function private.level_add(numeric, bigint, numeric, bigint, numeric) from public, anon, authenticated;
revoke all on function private.fix_pool(public.order_adjustments) from public, anon, authenticated;
revoke all on function private.phieu_replay(uuid) from public, anon, authenticated;
