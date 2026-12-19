-- Codex soát dcef83a (16/12/2026). Chỉ sửa hai hàm; không thêm cột, không đổi bảng, không đổi quyền.
-- Mục 1: chốt "mỗi dòng một giá" kiểm HAI trạng thái:
--   (a) đã duyệt thực tế (khi lệnh có phần THÊM hàng đã duyệt): đúng như dòng đang có sau lệnh;
--   (b) giả định duyệt hết phần chờ duyệt của lệnh (như trước).
--   Trước: chỉ kiểm (b), nên một lần ghi "bớt giá cũ (chờ) + thêm giá mới (đã duyệt)" lọt qua, dòng có hai mức đã duyệt.
-- Mục 3: các bản ghi CÙNG GIỜ (cùng một giao dịch) dựng lại theo thứ tự nghiệp vụ cố định, không theo mã ngẫu nhiên:
--   thêm hàng trước, rồi đổi giá, rồi bớt hàng; cùng loại thì theo đơn giá, số lượng; mã chỉ còn là tiêu chí cuối
--   (khi đó hai bản ghi giống hệt nhau nên thứ tự không đổi kết quả). App dùng đúng thứ tự này (logic.js: adjOrder).

create or replace function private.line_one_price_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k   record;
  cnt integer;
begin
  for k in select distinct nr.order_line_id lid, nr.sku from new_rows nr
            where nr.kind not in ('customer_bears', 'price_change') and coalesce(nr.qty_change, 0) > 0 and nr.status in ('approved', 'pending') loop
    -- (a) Đã duyệt thực tế, khi lệnh có phần thêm hàng đã duyệt (dữ liệu cũ hai mức vẫn bớt, gộp được).
    if exists (select 1 from new_rows x where x.order_line_id = k.lid and x.sku = k.sku and x.status = 'approved'
                and x.kind not in ('customer_bears', 'price_change') and coalesce(x.qty_change, 0) > 0) then
      select count(*) into cnt from private.sku_replay(k.lid, k.sku, null) r where r.q > 0;
      if cnt > 1 then
        raise exception 'HH86_LINE_ONE_PRICE' using hint = 'Mỗi dòng chỉ một giá: phần hàng giá khác ghi thành dòng riêng.';
      end if;
    end if;
    -- (b) Giả định duyệt hết phần chờ duyệt của lệnh này.
    select count(*) into cnt from (
      select z.p, sum(z.qq) qq from (
        select r.price p, r.q qq from private.sku_replay(k.lid, k.sku, null) r
        union all
        select x.unit_price, x.qty_change from new_rows x
         where x.order_line_id = k.lid and x.sku = k.sku and x.status = 'pending'
           and x.kind not in ('customer_bears', 'price_change') and coalesce(x.qty_change, 0) <> 0) z
       group by z.p) y
     where y.qq > 0;
    if cnt > 1 then
      raise exception 'HH86_LINE_ONE_PRICE' using hint = 'Mỗi dòng chỉ một giá: phần hàng giá khác ghi thành dòng riêng.';
    end if;
  end loop;
  return null;
end $$;
revoke all on function private.line_one_price_check() from public, anon, authenticated;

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
            order by coalesce(x.approved_at, x.created_at), x.created_at,
                     case when x.qty_change > 0 then 0 when coalesce(x.qty_change, 0) = 0 then 1 else 2 end,
                     x.unit_price, x.qty_change, x.id loop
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

-- Mục 5 (bộ thử đồng thời mới, hai phiên chủ): hai phiên cùng lúc ghi hoặc bỏ dòng hàng hỏng khách chịu của CÙNG một lần trả thì
-- mỗi phiên tính phần khách chịu khi chưa thấy phiên kia (cùng trừ "miếng cuối", lệch 1 đồng). Nay khóa bản ghi lần trả nguồn trước
-- khi tính: phiên sau chờ phiên trước chốt, rồi tính lại trên số đã chốt (mỗi lệnh sau đó đọc số mới nhất).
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
  select * into a from public.order_adjustments where id = p_adjustment for update;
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
