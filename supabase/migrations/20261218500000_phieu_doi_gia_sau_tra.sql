-- Phiếu máy chủ: đổi giá còn hiệu lực sau khi trả hàng (18/12/2026, Codex soát 2316084..0785853 lỗi 4).
-- CHỈ THAY HÀM ĐỌC public.hh86_phieu (cùng tham số, cùng quyền, cùng các khóa trả về). Không đổi bảng, quyền hay công thức tiền:
-- tiền hàng, tiền từng mức (v), công nợ, QR giữ nguyên; chỉ đổi cách TÁCH phần chênh "tiền theo giá − tiền sau điều chỉnh"
-- thành đổi giá và chiết khấu.
-- Lỗi cũ: price_change cộng TOÀN BỘ đổi giá, kể cả phần của lượng hàng đã trả; chiết khấu = theo giá − sau điều chỉnh + đổi giá
-- nên sinh chiết khấu giả (giao 2 kg, tăng giá 20.000, trả 1 kg → chiết khấu 10.000), còn giảm giá thì ra chiết khấu âm và app
-- bỏ dòng đổi giá.
-- Cách mới, theo từng mức giá (dòng × mã hàng × đơn giá) do private.sku_replay trả: lần bớt hàng lấy tiền của mức theo tỉ lệ
-- (bv/bq, số tại lần cộng hàng hoặc đổi giá cuối), nên phần còn lại của mức = tỉ lệ q/bq của cả tiền theo giá, chiết khấu và đổi giá.
--   đổi giá của mức  PC = tổng đổi giá đã duyệt của mức;
--   chiết khấu gốc   Dg = round(bq × giá) + PC − bv   (phần giảm tại lần cộng/đổi giá cuối, không kể đổi giá);
--   chiết khấu còn   d  = max(0, round(Dg × q / bq))   (mức không có hàng: 0);
--   đổi giá còn      pc = v − round(q × giá) + d       (để tiền theo giá + đổi giá − chiết khấu = v đúng từng đồng của mức).
-- Không có chiết khấu thì d = 0 (không sinh chiết khấu giả); đổi giá giảm cho ra pc âm và chiết khấu 0, nên app vẫn in dòng đổi giá.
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
    select l.id as line_id, l.created_at as line_at, s.sku, (s.sku = l.sku) as own, x.n, x.price, x.q, x.v, x.bq, x.bv,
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
  ), lp as (
    select lv.*, round(lv.q * lv.price)::bigint as gross,
           (select coalesce(sum(a.goods_change), 0) from public.order_adjustments a
             where a.order_line_id = lv.line_id and a.sku = lv.sku and a.unit_price = lv.price
               and a.kind = 'price_change' and a.status = 'approved')::bigint as pc_all
      from lv
  ), ld as (
    select lp.*, case when coalesce(lp.bq, 0) > 0 and lp.q > 0
                      then greatest(0, round((round(lp.bq * lp.price) + lp.pc_all - lp.bv)::numeric * lp.q / lp.bq))
                      else 0 end::bigint as disc
      from lp
  ), pc as (
    select coalesce(sum(ld.v - ld.gross + ld.disc), 0)::bigint as goods, coalesce(sum(ld.disc), 0)::bigint as disc from ld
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
           pc.disc as discount_applied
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
comment on function public.hh86_phieu(uuid) is 'Phiếu giao hàng và QR của một đơn, máy chủ tính trong một câu lệnh. Chỉ đọc. Đổi giá và chiết khấu tách riêng theo lượng hàng còn lại.';
