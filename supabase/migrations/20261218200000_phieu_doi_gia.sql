-- Phiếu máy chủ: tách đổi giá khỏi chiết khấu (18/12/2026, Codex soát 0514ca9..2316084 lỗi 5).
-- CHỈ THAY HÀM ĐỌC public.hh86_phieu (cùng tham số, cùng quyền). Không đổi bảng, quyền của bảng hay công thức tiền.
-- Thêm hai số cho phiếu:
--   price_change      tổng tiền đổi giá đã duyệt của các dòng còn trong đơn (có dấu: tăng giá dương, giảm giá âm);
--   discount_applied  chiết khấu còn áp trên phần hàng còn lại = tiền theo giá các mức − tiền sau điều chỉnh của các mức + đổi giá.
-- Nhờ đó: tiền theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu = tiền hàng (đúng từng đồng). Trước đây app gộp đổi giá vào
-- chiết khấu, tăng giá làm chiết khấu âm ("−-").
create or replace function public.hh86_phieu(p_order uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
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
    select l.id as line_id, l.created_at as line_at, s.sku, (s.sku = l.sku) as own, x.n, x.price, x.q, x.v,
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
  ), pc as (
    select coalesce(sum(a.goods_change), 0)::bigint as goods
      from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
     where l.order_id = p_order and l.removed_at is null and a.kind = 'price_change' and a.status = 'approved'
  ), lg as (
    select coalesce(sum(round(lv.q * lv.price)), 0)::bigint as gross, coalesce(sum(lv.v), 0)::bigint as net from lv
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
           (lg.gross - lg.net + pc.goods)::bigint as discount_applied
      from o cross join adj cross join bears cross join pc cross join lg left join rb on true
  )
  select json_build_object(
    'order_id', f.id, 'order_no', f.order_no, 'status', f.status, 'delivered_at', f.delivered_at, 'delivery_on', f.delivery_on,
    'surcharge_bp', f.surcharge_bp, 'discount', f.discount_total,
    'lines', (select coalesce(json_agg(json_build_object(
                'line_id', lv.line_id, 'sku', lv.sku, 'name', lv.name, 'slip_name', lv.slip_name, 'unit', lv.unit,
                'qty', lv.q, 'price', lv.price, 'gross', round(lv.q * lv.price)::bigint, 'amount', lv.v)
                order by lv.line_at, lv.line_id, lv.own desc, lv.sku, lv.n), '[]'::json) from lv),
    'bears_goods', f.bears_goods,
    'price_change', f.price_change, 'discount_applied', f.discount_applied,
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
end $$;
revoke all on function public.hh86_phieu(uuid) from public, anon;
grant execute on function public.hh86_phieu(uuid) to authenticated;
comment on function public.hh86_phieu(uuid) is 'Phiếu giao hàng và QR của một đơn, máy chủ tính trong một câu lệnh. Chỉ đọc. Có đổi giá và chiết khấu tách riêng.';
