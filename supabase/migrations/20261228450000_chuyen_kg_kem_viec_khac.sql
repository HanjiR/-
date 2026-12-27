-- Chuyển kg gửi cùng giao thiếu, trả hàng, giao nhầm, đổi giá: tiền không phụ thuộc thứ tự bản ghi (Codex soát f7c470b, chủ DUYỆT sửa 27/12/2026).
-- Vì sao sai: 20261228000000 tính lại phần thêm khi đã thấy đủ lần gửi, nhưng không tính lại các bản ghi khác lấy tiền theo giá trị của chính dòng vừa đổi.
-- Cách sửa, chỉ trong một lần gửi có chuyển kg giữa hai dòng:
--   1. Phần chuyển có hiệu lực trước mọi phần bớt và đổi giá trên cùng dòng, cùng sản phẩm; phần giao nhầm THÊM đúng sản phẩm đó có hiệu lực trước phần chuyển.
--      Chỉ đổi chỗ giờ hiệu lực giữa các bản ghi của chính lần gửi đó, nên mọi nơi dựng lại theo giờ (nợ, phiếu, tự kiểm, app) ra cùng số.
--   2. Tính lại phần chuyển và mọi bản ghi phụ thuộc, tới khi không số nào đổi; rồi cộng dồn thu thêm.
-- Các phần bớt, đổi giá với nhau vẫn theo thứ tự gửi như trước. Lần gửi không có chuyển kg: không đổi gì. Duyệt riêng từng loại: theo thứ tự duyệt như trước.
-- KHÔNG tính lại lần ghi nào có trước tệp này. Không thêm bảng, cột, quyền; không từ chối thêm trường hợp nào.

create or replace function private.adjust_pool_settle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare g record; a public.order_adjustments; am record; net bigint; cum bigint; thu bigint; bp integer; doi boolean; lan integer; tu timestamptz; ids uuid[]; chinh uuid[]; phu uuid[];
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then
    return null;
  end if;
  for g in select distinct l.order_id, n.created_at, n.created_by, n.status from new_rows n join public.order_lines l on l.id = n.order_line_id where n.status in ('approved', 'pending') loop
    -- Các bản ghi của những lần chuyển: cùng sản phẩm, cùng đơn giá, có phần thêm và phần bớt ở hai dòng khác nhau.
    with n as materialized (
      select x.id, x.order_line_id, x.sku, x.unit_price, x.qty_change from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
       where l.order_id = g.order_id and x.kind = 'entry_fix' and x.status = g.status and x.created_at = g.created_at and x.created_by is not distinct from g.created_by)
    select array_agg(n.id) into chinh from n
     where exists (select 1 from n t join n b on b.sku = t.sku and b.unit_price = t.unit_price and b.order_line_id <> t.order_line_id
                    where t.qty_change > 0 and b.qty_change < 0 and t.sku = n.sku and t.unit_price = n.unit_price);
    continue when chinh is null;
    -- Bản ghi khác của lần gửi, cùng dòng và cùng sản phẩm với phần chuyển. Chỉ có khi cả lần gửi được ghi trong giao dịch này: lúc duyệt, mỗi lệnh chỉ gồm một loại.
    phu := '{}';
    if tg_op = 'INSERT' and g.status = 'approved' then
      select coalesce(array_agg(x.id), '{}') into phu from public.order_adjustments x
       where x.kind in ('short', 'return', 'wrong_item', 'price_change') and x.status in ('approved', 'pending') and x.created_at = g.created_at and x.created_by is not distinct from g.created_by
         and exists (select 1 from public.order_adjustments c where c.id = any (chinh) and c.order_line_id = x.order_line_id and c.sku = x.sku);
    end if;
    lan := 0; tu := 'infinity'; ids := chinh || phu;
    -- Bước 1: xếp lại giờ hiệu lực, chỉ khi có bản ghi đứng sai chỗ.
    if exists (select 1 from public.order_adjustments x join public.order_adjustments c on c.id = any (chinh)
                where x.id = any (phu) and x.status = 'approved'
                  and case when x.kind = 'wrong_item' and x.qty_change > 0 then x.approved_at > c.approved_at else x.approved_at < c.approved_at end) then
      select min(x.approved_at) into tu from public.order_adjustments x where x.id = any (ids) and x.status = 'approved';
      perform set_config('hh86.adj_den', 'infinity', true);
      with y as (
        select x.id, x.approved_at, row_number() over (order by x.approved_at, x.id) cu,
               row_number() over (order by case when x.id = any (chinh) then 1 when x.kind = 'wrong_item' and x.qty_change > 0 then 0 else 2 end, x.approved_at, x.id) moi
          from public.order_adjustments x where x.id = any (ids) and x.status = 'approved')
      update public.order_adjustments x set approved_at = c.approved_at from y join y c on c.cu = y.moi where x.id = y.id and x.approved_at <> c.approved_at;
      perform set_config('hh86.adj_den', '', true);
    end if;
    -- Bước 2: tính lại tiền hàng tới khi không số nào đổi.
    loop
      doi := false; lan := lan + 1;
      if lan > 20 then   -- thêm bớt chéo nhau không ra được một số chắc chắn: từ chối cả lần ghi, không đoán
        raise exception 'HH86_ADJUST_GROUP_ORDER' using hint = 'Có cả bớt và thêm chéo nhau trong một lần gửi nên không xác định được số tiền. Tách thành từng lần.';
      end if;
      -- Phần bớt của lần chuyển chỉ phải xem lại khi cùng dòng đó cũng có phần thêm, hoặc có bản ghi phụ thuộc, trong lần gửi này.
      for a in select x.* from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
                where x.id = any (ids)
                  and (x.id = any (phu) or x.qty_change > 0
                       or exists (select 1 from public.order_adjustments y where y.id = any (ids) and y.order_line_id = x.order_line_id and y.sku = x.sku
                                    and (y.id = any (phu) or (y.qty_change > 0 and y.unit_price = x.unit_price))))
                order by x.id = any (phu), case when x.id = any (phu) then coalesce(x.approved_at, 'infinity') end, x.qty_change > 0, l.created_at, l.id, coalesce(x.approved_at, x.created_at), x.id loop
        perform set_config('hh86.adj_den', case when a.status = 'approved' then a.approved_at::text else 'infinity' end, true);
        select * into a from public.order_adjustments x where x.id = a.id;
        select * into am from private.adjust_amounts(a);
        if am.goods is distinct from a.goods_change then
          tu := least(tu, a.approved_at);
          update public.order_adjustments set goods_change = am.goods, surcharge_change = case when a.status = 'approved' then a.surcharge_change else am.surcharge end where id = a.id;
          doi := true;
        end if;
        perform set_config('hh86.adj_den', '', true);
      end loop;
      exit when not doi;
    end loop;
    -- Thu thêm: cộng dồn trên tiền hàng ròng theo thứ tự có hiệu lực, đúng công thức của private.adjust_amounts, từ bản ghi đầu tiên có tiền hàng hoặc giờ đổi.
    if tu < 'infinity' then
      select o.surcharge_bp, o.goods_total, o.surcharge_total into bp, net, cum from public.orders o where o.id = g.order_id;
      for a in select x.* from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id where l.order_id = g.order_id and x.status = 'approved'
                order by coalesce(x.approved_at, x.created_at), x.created_at, x.id loop
        thu := a.surcharge_change;
        if a.approved_at >= tu then
          thu := private.surcharge_of(net + a.goods_change, bp) - private.surcharge_of(net, bp);
          if a.goods_change < 0 and (net + a.goods_change <= 0 or cum + thu < 0) then thu := -greatest(cum, 0); end if;
          if thu <> a.surcharge_change then
            perform set_config('hh86.adj_den', a.approved_at::text, true);
            update public.order_adjustments set surcharge_change = thu where id = a.id;
            perform set_config('hh86.adj_den', '', true);
          end if;
        end if;
        net := net + a.goods_change; cum := cum + thu;
      end loop;
    end if;
  end loop;
  return null;
end $$;

-- Bước tính lại (chạy bên trong chốt) được đổi thêm giờ hiệu lực; mọi lần sửa khác vẫn bị khóa như trước.
do $mig$
declare
  x text[]; s text;
  sua text[] := array[
    ['private.adjustments_before()', $a$private.only_changed(to_jsonb(old), to_jsonb(new), array['goods_change', 'surcharge_change']) then$a$,
     $b$private.only_changed(to_jsonb(old), to_jsonb(new), array['goods_change', 'surcharge_change', 'approved_at']) then$b$],
    ['private.adj_stamp()', $a$
begin
$a$, $b$
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and coalesce(current_setting('hh86.adj_den', true), '') <> '' then return new; end if;   -- đang xếp lại lần chuyển
$b$],
    -- số lượng không đổi trong lúc tính lại; chốt này chạy cho chính câu lệnh ghi, sau khi tính lại xong
    ['private.line_one_price_check()', $a$
begin
$a$, $b$
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then return null; end if;   -- đang tính lại lần chuyển
$b$]];
begin
  foreach x slice 1 in array sua loop
    s := replace(pg_get_functiondef(to_regprocedure(x[1])), chr(13), '');
    if (length(s) - length(replace(s, x[2], ''))) <> length(x[2]) then
      raise exception 'HH86_CHUYEN_KG: không thấy đúng một chỗ cần sửa trong %', x[1];
    end if;
    execute replace(s, x[2], x[3]);
  end loop;
end $mig$;
