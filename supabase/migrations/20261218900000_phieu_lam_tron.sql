-- Phiếu máy chủ: không suy ra đổi giá hay chiết khấu từ chênh lệch làm tròn (19/12/2026, Codex soát 0785853..27d793e lỗi 9).
-- CHỈ THAY HÀM ĐỌC public.hh86_phieu (cùng tham số, cùng quyền). Không đổi bảng, quyền hay công thức tiền: tiền hàng, tiền từng mức,
-- công nợ, QR giữ nguyên. Thêm một khóa trả về "rounding".
-- Lỗi cũ: đơn không chiết khấu thì đổi giá = tiền sau điều chỉnh − tiền theo giá, nên lệch làm tròn (ví dụ 0,5 kg × 101 đ, trả 0,2 kg:
-- 31 so với 30) hiện thành dòng "đổi giá +1 đ" dù lịch sử không đổi giá; có chiết khấu thì phần lệch dồn vào chiết khấu.
-- Cách mới, theo từng mức:
--   đổi giá = phần đổi giá còn lại dựng từ lịch sử (private.phieu_pc_replay), không suy ra từ chênh lệch;
--   chiết khấu = round(chiết khấu gốc của dòng × min(lượng còn, lượng đặt) / lượng đặt), chỉ ở mức gốc của dòng (tỷ lệ chiết khấu gốc);
--   làm tròn = tiền sau điều chỉnh − tiền theo giá − đổi giá + chiết khấu (phần lệch còn lại, thường vài đồng).
-- Tiền theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu + làm tròn = tiền hàng, đúng từng đồng.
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
  ), lp as (
    select lv.*, round(lv.q * lv.price)::bigint as gross,
           coalesce((select r.pc from private.phieu_pc_replay(lv.line_id, lv.sku) r where r.seq = lv.n), 0)::bigint as pc_left
      from lv
  ), ld as (
    -- Chiết khấu còn lại theo TỶ LỆ chiết khấu gốc của dòng (chỉ mức gốc của dòng mang chiết khấu; hàng thêm sau không có chiết khấu).
    select lp.*, case when lp.own and lp.n = 1 and lp.qo > 0
                      then round(private.line_discount(lp.line_id)::numeric * least(lp.q, lp.qo) / lp.qo)
                      else 0 end::bigint as disc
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
end $$;
revoke all on function public.hh86_phieu(uuid) from public, anon;
grant execute on function public.hh86_phieu(uuid) to authenticated;
comment on function public.hh86_phieu(uuid) is 'Phiếu giao hàng và QR của một đơn, máy chủ tính trong một câu lệnh. Chỉ đọc. Đổi giá (theo lịch sử), chiết khấu (theo tỷ lệ gốc) và lệch làm tròn tách riêng.';
