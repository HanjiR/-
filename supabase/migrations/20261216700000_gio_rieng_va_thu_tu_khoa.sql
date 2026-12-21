-- Lượt 7 (Codex soát b9c7341, 16/12/2026). Chỉ đổi hàm và quy tắc tự động (trigger); KHÔNG thêm cột, KHÔNG đổi cấu trúc bảng.
--
-- Mục 1. Thứ tự cố định khi trùng giờ (lượt 6) làm SAI TIỀN: máy chủ tính tiền mỗi bản ghi lúc ghi, theo đúng thứ tự ghi, nhưng khi dựng lại
-- thì xếp các bản ghi cùng giờ theo loại (thêm, đổi giá, bớt). Ví dụ 2 kg × 100.000, trong một lần gọi: trả 1 kg, đổi giá −20.000, trả 0,5 kg:
-- lần trả sau bị tính −35.000 thay vì −40.000. Sửa:
--   a. Bỏ tiêu chí thứ tự theo loại; dựng lại như dcef83a: lúc có hiệu lực, lúc ghi, mã.
--   b. Mỗi điều chỉnh nhận LÚC DUYỆT riêng (approved_at), tăng dần trong cùng giao dịch (private.tick), lúc ghi lẫn lúc duyệt cả nhóm.
--      Thứ tự dựng lại theo lúc duyệt trước, nên nhiều bản ghi trong một lần gọi (cước nguyên tử, ghi một lần, duyệt cả nhóm, Sửa ghi sai)
--      có thứ tự đúng bằng thứ tự máy chủ tính tiền. Lúc ghi (created_at) giữ nguyên now(): đó là dấu của "một lần gửi" (duyệt cả nhóm)
--      và là giờ app ghép điều chỉnh "bỏ dòng khách chịu" với dòng hàng hoàn về.
--   c. Lưới an toàn: nếu vẫn có hai điều chỉnh đã duyệt cùng dòng, cùng sản phẩm, trùng giờ mà thứ tự có thể làm đổi số tiền
--      (mọi cặp trừ hai lần thêm hàng), máy chủ từ chối HH86_SAME_TIME_ORDER, không đoán thứ tự.
-- Mục 2. Thứ tự khóa: ghi thêm hàng hỏng khóa dòng đơn rồi lần trả nguồn; bỏ dòng thì khóa lần trả nguồn rồi dòng đơn (ngược lại): có thể
-- khóa chết. Nay rg_bears_adjustment luôn khóa các dòng đơn của đơn (theo mã) trước, rồi lần trả nguồn, rồi mới đọc và tính tiền.

-- Giờ riêng tăng dần trong một giao dịch: giờ đồng hồ, nếu không lớn hơn giờ đã cấp trước đó thì cộng thêm 1 micro giây.
create or replace function private.tick() returns timestamptz language plpgsql volatile set search_path to '' as $$
declare
  v    timestamptz := clock_timestamp();
  last text := current_setting('hh86.tick', true);
begin
  if last is not null and last <> '' and v <= last::timestamptz then
    v := last::timestamptz + interval '1 microsecond';
  end if;
  perform set_config('hh86.tick', v::text, true);
  return v;
end $$;
revoke all on function private.tick() from public, anon, authenticated;

-- Chạy SAU mọi quy tắc trước-khi-ghi khác của bảng (tên bắt đầu bằng zz): lúc duyệt vừa đặt (ghi đã duyệt, duyệt, từ chối) lấy giờ riêng.
create or replace function private.adj_stamp() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.approved_at is not null and (tg_op = 'INSERT' or new.approved_at is distinct from old.approved_at) then
    new.approved_at := private.tick();
  end if;
  return new;
end $$;
revoke all on function private.adj_stamp() from public, anon, authenticated;
create trigger zz_gio_rieng before insert or update on public.order_adjustments for each row execute function private.adj_stamp();

-- Lưới an toàn (mục 1c), kiểm sau mỗi lệnh ghi hoặc duyệt.
create or replace function private.same_time_check() returns trigger language plpgsql security definer set search_path to '' as $$
declare
  k record;
begin
  for k in select distinct nr.order_line_id lid from new_rows nr where nr.status = 'approved' loop
    if exists (select 1 from public.order_adjustments x
                 join public.order_adjustments y
                   on y.order_line_id = x.order_line_id and y.id > x.id and y.status = 'approved'
                  and y.sku is not distinct from x.sku
                  and coalesce(y.approved_at, y.created_at) = coalesce(x.approved_at, x.created_at)
                  and y.created_at = x.created_at
                where x.order_line_id = k.lid and x.status = 'approved'
                  and not (x.kind not in ('customer_bears', 'price_change') and coalesce(x.qty_change, 0) > 0
                       and y.kind not in ('customer_bears', 'price_change') and coalesce(y.qty_change, 0) > 0)) then
      raise exception 'HH86_SAME_TIME_ORDER'
        using hint = 'Hai điều chỉnh cùng dòng trùng giờ mà thứ tự có thể làm đổi số tiền. Ghi lại từng bước một.';
    end if;
  end loop;
  return null;
end $$;
revoke all on function private.same_time_check() from public, anon, authenticated;
create trigger z_same_time_ins after insert on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.same_time_check();
create trigger z_same_time_upd after update on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.same_time_check();

-- Mục 1a: dựng lại theo thứ tự như dcef83a (bỏ tiêu chí theo loại của lượt 6). Phần còn lại giữ nguyên.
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


-- Mục 2: khóa theo một thứ tự cho mọi đường (ghi thêm và bỏ dòng): các dòng đơn của đơn (theo mã) trước, lần trả nguồn sau, rồi mới tính.
CREATE OR REPLACE FUNCTION private.rg_bears_adjustment(p_adjustment uuid, p_qty numeric, p_void_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a   record;
  oid uuid;
  nid uuid := gen_random_uuid();
begin
  -- Chỉ gọi từ quy tắc của bảng Hàng hoàn về (trong trigger), không gọi thẳng được.
  if pg_trigger_depth() = 0 then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  select l.order_id into oid from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id where x.id = p_adjustment;
  perform 1 from public.order_lines x where x.order_id = oid order by x.id for update;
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
