-- CHỈ để thử tự kiểm: hàm kho của mã 14db74e, TRƯỚC khi sửa lỗi 2 Codex nêu (27/12/2026). Chạy trong một giao dịch bỏ đi, trên cơ sở dữ liệu TẠM. Không phải migration.
CREATE OR REPLACE FUNCTION private.stock_order_sync(p_order uuid, p_mode text, p_source uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; q numeric; con numeric; no smallint; first_sale bigint; dem boolean; d public.stock_lots; op uuid; h text; lid uuid; c bigint; rop uuid; kd text;
begin
  if not private.stock_order_lock(p_order) then
    return;
  end if;
  h := private.stock_hash('don', p_source::text);
  -- Lần giao gần nhất có trừ kho.
  select max(m.delivery_no) into no from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order and m.kind = 'sale';
  select min(m.id) into first_sale from public.stock_moves m join public.order_lines l on l.id = m.order_line_id
   where l.order_id = p_order and m.kind = 'sale' and m.delivery_no = no;
  no := coalesce(no, private.stock_delivery_no(p_order));
  for r in with w as (select * from private.stock_order_want(p_order)),
                -- co: đang giữ; hk: trong đó phần lấy từ kho của dòng xưởng giao thẳng; fk: phần đó do điều chỉnh ghi vào; vk: phần đó đã về kho ở đúng lần p_source.
                a as (select m.order_line_id as line_id, m.sku, -sum(m.qty) as co, coalesce(-sum(m.qty) filter (where m.tu_kho), 0) as hk,
                             coalesce(-sum(m.qty) filter (where m.tu_kho and m.kind = 'sale_fix'), 0) as fk,
                             coalesce(sum(m.qty) filter (where m.tu_kho and m.source_id = p_source and m.qty > 0), 0) as vk
                        from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order group by 1, 2),
                c as (select line_id, sku, coalesce(w.want, 0) - coalesce(a.co, 0) as tong, coalesce(w.kho, 0) - coalesce(a.fk, 0) as sua, coalesce(a.co, 0) - coalesce(a.hk, 0) as hx,
                             coalesce(a.hk, 0) as hk, coalesce(a.vk, 0) as vk from w full join a using (line_id, sku)),
                -- Hàng về của lần trả nào thì chia nguồn đúng như lần trả đó (private.stock_source_left): tv = phần kho của lần trả mà hàng chưa về kho, nv = phần xưởng.
                g as (select y.* from public.returned_goods y where p_mode = 'goods' and y.id = p_source and y.adjustment_id is not null),
                v as (select g.order_line_id as line_id, b.sku, f.tra_kho - z.k as tv, -b.qty_change - f.tra_kho - z.x as nv from g join public.order_adjustments b on b.id = g.adjustment_id
                       cross join lateral private.stock_source_left(g.order_line_id, b.sku, b.id) f
                       cross join lateral (select coalesce(sum(m.qty) filter (where m.tu_kho), 0) as k, coalesce(sum(m.qty) filter (where not m.tu_kho), 0) as x from public.stock_moves m
                                            where m.order_line_id = g.order_line_id and m.sku = b.sku and m.source_id in (select y.id from public.returned_goods y where y.adjustment_id = b.id)) z),
                -- Chia phần chênh cho hai nguồn. Điều chỉnh: đúng nguồn đã ghi. Hàng về của lần trả: như trên. Hàng về khác (hủy đơn): phần xưởng trước, hết mới đến phần lấy từ kho.
                -- Bỏ dòng hàng về: đúng phần lần đó đã trả lại. Dòng không phải giao thẳng thì hk, sua, vk luôn 0: như trước nay.
                e as (select c.*, case when p_mode = 'fix' and (select o.status = 'delivered' from public.orders o where o.id = p_order) then c.sua
                                       when c.tong < 0 and v.tv is not null then -least(c.hk, greatest(v.tv, 0), greatest(-c.tong - greatest(v.nv, 0), 0))
                                       when c.tong < 0 then -least(c.hk, greatest(-c.tong - greatest(c.hx, 0), 0))
                                       when p_mode = 'unvoid' then least(c.tong, c.vk) else 0 end as tk from c left join v using (line_id, sku))
           select e.line_id, e.sku, x.kho, x.lech, e.hk from e cross join lateral (values (false, e.tong - e.tk), (true, e.tk)) x(kho, lech)
            where x.lech <> 0 order by e.sku collate "C", e.line_id, x.lech, x.kho loop
    q := abs(r.lech);
    -- Giao thẳng: hàng không qua kho, nên sửa số đã giao là sửa cả số nhận của xưởng; tồn trong kho không đổi.
    d := null;
    if p_mode = 'fix' and not r.kho then
      select x.* into d from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no order by (x.sku = r.sku) desc, x.seq limit 1;
    end if;
    -- Đã đếm kho từ sau lần giao: số đếm đã gồm phần đang sửa. Hàng giao thẳng thì không nằm trong số đếm.
    dem := p_mode in ('fix', 'undo') and d.id is null
      and (r.kho or not exists (select 1 from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no))
      and exists (select 1 from public.stock_moves m where m.sku = r.sku and m.counted_qty is not null
                     and case when first_sale is null then m.created_at > (select o.delivered_at from public.orders o where o.id = p_order) else m.id > first_sale end);
    if r.lech > 0 then
      if d.id is not null then
        op := gen_random_uuid();
        if d.sku = r.sku then
          select m.op_id into rop from public.stock_moves m where m.lot_id = d.id and m.kind = 'direct_in' and m.for_op is null;
          lid := d.id;
          insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, rop, 'direct_fix', private.vn_today(), r.sku, lid, q, p_source);
        else
          -- Xưởng giao nhầm sang sản phẩm khác: lô riêng, chưa có giá vốn.
          insert into public.stock_lots (sku, source, received_on, order_line_id, delivery_no, supplier_id)
          values (r.sku, 'direct', private.vn_today(), r.line_id, no, d.supplier_id) returning id into lid;
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, 'direct_in', private.vn_today(), r.sku, lid, q, p_source);
        end if;
        perform private.stock_order_take('sale_fix', r.line_id, no, p_source, r.sku, q, array[lid]);
      else
        if dem then
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (gen_random_uuid(), h, 'count', private.vn_today(), r.sku, private.stock_last_lot(r.sku), q, p_source);
          perform private.stock_fill(gen_random_uuid(), h, r.sku);
        end if;
        kd := case p_mode when 'fix' then 'sale_fix' when 'undo' then 'sale_undo' when 'goods' then 'return_spoiled' else 'sale_return' end;
        if p_mode in ('unvoid', 'undo') then
          perform private.stock_goods_guard(r.line_id, r.sku, case p_mode when 'unvoid' then p_source end);
        end if;
        perform private.stock_order_take(kd, r.line_id, no, p_source, r.sku, q,
          coalesce((select array_agg(m.lot_id) from public.stock_moves m where m.source_id = p_source and m.order_line_id = r.line_id and m.lot_id is not null and m.qty > 0 and m.tu_kho = r.kho), '{}'),
          case when p_mode in ('goods', 'unvoid') then coalesce((select array_agg(m.lot_id) from public.stock_moves m where m.order_line_id = r.line_id and m.lot_id is not null and m.tu_kho = r.kho), '{}') else '{}' end, r.kho);
      end if;
    else
      kd := case p_mode when 'fix' then 'sale_fix' when 'undo' then 'sale_undo' when 'goods' then 'sale_return' else 'return_spoiled' end;
      con := private.stock_order_give(kd, r.line_id, no, p_source, r.sku, q, r.kho);
      -- Bớt quá số còn lại của đúng nguồn đã chọn (phần kia đã về kho hoặc không có): từ chối, không lấy sang nguồn khác.
      if con > 0 and (r.kho or (p_mode = 'fix' and r.hk > 0)) then
        raise exception 'HH86_STOCK_SOURCE_QTY';
      end if;
      if con > 0 then
        -- Hàng khách trả của đơn chưa từng trừ kho: thành một lô mới, giá vốn theo đơn (nếu đơn có ghi).
        insert into public.stock_lots (sku, source, received_on) values (r.sku, 'order_return', private.vn_today()) returning id into lid;
        op := gen_random_uuid();
        select g.unit_cost into c from public.returned_goods g left join public.order_adjustments a on a.id = g.adjustment_id
         where g.order_line_id = r.line_id and g.sku = r.sku and coalesce(a.sku, g.sku) = r.sku and g.condition = 'resell' and g.voided_at is null
         order by (g.id = p_source) desc, g.created_at desc limit 1;
        if c is not null then
          insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, c, op, h);
        end if;
        insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id)
        values (op, h, kd, private.vn_today(), r.sku, lid, con, r.line_id, no, p_source);
      elsif d.id is not null then
        -- Bớt số đã giao bao nhiêu thì bớt số nhận của xưởng bấy nhiêu. Dòng này có thể đang giữ hàng của lô khác (hàng xưởng khách trả đã bán cho đơn khác, rồi bỏ dòng
        -- hàng về): khi đó lô xưởng không còn đủ, chuyển phần đơn khác đang giữ ở lô này sang lô khác. Không chuyển được (đã trả xưởng, chuyển loại) thì từ chối.
        for d in select x.* from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no and x.sku = r.sku order by x.seq desc loop
          exit when q = 0;
          select least(q, coalesce(sum(m.qty), 0)) into con from public.stock_moves m where m.lot_id = d.id and m.kind in ('direct_in', 'direct_fix');
          continue when con <= 0;
          op := gen_random_uuid();
          perform private.stock_free(op, h, r.sku, d.id, con);
          select m.op_id into rop from public.stock_moves m where m.lot_id = d.id and m.kind = 'direct_in' and m.for_op is null;
          insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, rop, 'direct_fix', private.vn_today(), r.sku, d.id, -con, p_source);
          q := q - con;
        end loop;
      elsif dem then
        op := gen_random_uuid();
        perform private.stock_take(op, h, 'count', r.sku, q, null, null, p_source);
        -- Đưa về chưa giao: hỏi chủ hàng có về kho sau lần đếm không. Hủy vì hàng chưa đi thì hàng vẫn ở kho lúc đếm, không cần hỏi.
        if p_mode = 'undo' and (select o.status <> 'cancelled' from public.orders o where o.id = p_order) then
          insert into public.stock_reviews (op_id, op_hash, kind, answer, order_id, order_line_id, delivery_no, sku, qty, count_op)
          values (op, h, 'undo', 'ask', p_order, r.line_id, no, r.sku, q, op);
        end if;
      end if;
      perform private.stock_fill(gen_random_uuid(), h, r.sku);
    end if;
  end loop;
end $function$

;
