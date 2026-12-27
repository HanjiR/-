-- Máy chủ tính, app chỉ hiển thị: nhóm đầu (27/12/2026, chủ bảo làm 26/12/2026; docs/may-chu-tinh-tong.md). CHƯA ÁP LÊN ĐÂU, app chưa gọi.
-- Hai hàm CHỈ ĐỌC. Không thêm bảng, cột, không đổi hàm nào đang có, không đổi công thức tiền.
--
--   hh86_tong_no()              tổng nợ, quá hạn, đến hạn hôm nay, cần thu hôm nay, dự kiến thu trong 7 ngày; từng khách đang nợ.
--   hh86_bao_cao(từ, đến)       đơn đã giao trong kỳ: số đơn, số khách, kg, tiền hàng, cước; theo ngày, khách, sản phẩm; chủ có thêm lãi các đơn.
--
-- Lãi theo tháng đã có sẵn hh86_so_lieu_thang (private.month_figures), tiền theo tuần đã có hh86_tien_tuan: không viết lại.
--
-- Quyền xem: mỗi hàm lọc trước danh sách khách người gọi được xem (private.can_see_customer, đúng luật các bảng đơn, công nợ, liên hệ đang dùng),
-- rồi chỉ tính trên các khách đó. Chủ, kế toán: mọi khách; bán hàng: khách mình phụ trách; marketing: không khách nào nên mọi số là 0.
-- Không để luật từng bảng tự lọc từng dòng (security invoker): đo với 12.000 đơn giả, một năm mất 5 đến 6 giây, gần giới hạn 8 giây của Supabase.
-- Mỗi hàm là MỘT câu lệnh, nên mọi số trong một câu trả lời cùng một lần đọc và luôn khớp nhau. Trả về một dòng json, không bị giới hạn Max rows (A9).

create function public.hh86_tong_no() returns json
language sql stable security definer set search_path = '' as $$
  with nay as (
    select private.vn_today() as d
  ), xem as materialized (
    select c.id from public.customers c where private.can_see_customer(c.id)
  ), khoan as (
    -- Cùng cách cộng với private.customer_debt: chỉ các khoản còn nợ lớn hơn 0.
    select b.customer_id, b.total_outstanding as con, b.due_on from public.receivable_balances b join xem on xem.id = b.customer_id where b.total_outstanding > 0
  ), hen as (
    -- Ngày khách hẹn trả: của lần liên hệ mới nhất có ghi ngày hẹn trả.
    select distinct on (c.customer_id) c.customer_id, c.promised_pay_on
      from public.contacts c join xem on xem.id = c.customer_id where c.promised_pay_on is not null
     order by c.customer_id, c.contacted_at desc, c.created_at desc, c.id
  ), khach as (
    select k.customer_id, h.promised_pay_on as hen, count(*)::int as so_khoan, sum(k.con)::bigint as no, min(k.due_on) as han_dau,
           coalesce(sum(k.con) filter (where k.due_on < nay.d), 0)::bigint as qua_han,
           count(*) filter (where k.due_on < nay.d)::int as so_khoan_qua_han,
           coalesce(sum(k.con) filter (where k.due_on = nay.d), 0)::bigint as den_han
      from khoan k cross join nay left join hen h on h.customer_id = k.customer_id
     group by k.customer_id, h.promised_pay_on
  ), tinh as (
    -- Cần thu hôm nay (định nghĩa chủ duyệt 24/12/2026): khách hẹn trả đúng hôm nay thì cả số nợ; hẹn ngày sau thì chỉ phần đã quá hạn;
    -- còn lại là phần quá hạn cộng phần đến hạn hôm nay. Dự kiến trả: ngày hẹn nếu chưa qua, không thì hạn sớm nhất.
    select k.*, case when k.hen = nay.d then k.no when k.hen > nay.d then k.qua_han else k.qua_han + k.den_han end as can_thu,
           case when k.hen >= nay.d then k.hen else k.han_dau end as du_kien
      from khach k cross join nay
  )
  select json_build_object(
    'hom_nay', nay.d,
    'tong_no', coalesce(sum(t.no), 0)::bigint, 'so_khach', count(t.customer_id)::int,
    'qua_han', coalesce(sum(t.qua_han), 0)::bigint, 'so_khach_qua_han', count(*) filter (where t.qua_han > 0)::int,
    'den_han_hom_nay', coalesce(sum(t.den_han), 0)::bigint,
    'chua_den_han', coalesce(sum(t.no - t.qua_han - t.den_han), 0)::bigint,
    'can_thu_hom_nay', coalesce(sum(t.can_thu), 0)::bigint, 'so_khach_can_thu', count(*) filter (where t.can_thu > 0)::int,
    'du_kien_7_ngay', coalesce(sum(t.no) filter (where t.du_kien between nay.d and nay.d + 7), 0)::bigint,
    'khach', coalesce(json_agg(json_build_object('customer_id', t.customer_id, 'no', t.no, 'so_khoan', t.so_khoan, 'han_som_nhat', t.han_dau,
               'qua_han', t.qua_han, 'so_khoan_qua_han', t.so_khoan_qua_han, 'den_han_hom_nay', t.den_han, 'hen_tra', t.hen, 'can_thu', t.can_thu,
               'du_kien_tra', t.du_kien) order by t.du_kien, t.no desc, t.customer_id) filter (where t.customer_id is not null), '[]'::json))
    from nay left join tinh t on true
   group by nay.d
$$;
comment on function public.hh86_tong_no() is 'Chỉ đọc, theo quyền người xem: tổng nợ, quá hạn, đến hạn và cần thu hôm nay, từng khách đang nợ.';

create function public.hh86_bao_cao(p_tu date, p_den date) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  chu boolean := private.has_role('owner');   -- lãi các đơn của kỳ: chỉ chủ, như màn Báo cáo
  r   json;
begin
  if p_tu is null or p_den is null or p_tu > p_den then
    raise exception 'HH86_RANGE_INVALID';
  end if;
  with xem as materialized (
    select c.id from public.customers c where private.can_see_customer(c.id)
  ), don as materialized (
    select o.id, o.customer_id, o.delivery_on as ngay, o.goods_total, coalesce(o.shipping_cost, 0) as cuoc
      from public.orders o join xem on xem.id = o.customer_id
     where o.status = 'delivered' and o.delivery_on between p_tu and p_den
  ), dong as materialized (
    select l.id, l.order_id, l.sku, l.unit, l.qty_ordered as qty, l.removed_at
      from public.order_lines l join don on don.id = l.order_id
  ), sua as materialized (
    -- Mọi điều chỉnh đã duyệt của đơn (thiếu, trả, giao nhầm, sửa ghi sai, đổi giá, khách chịu).
    select a.id, d.order_id, a.sku, a.qty_change as qty, a.goods_change as tien, d.id as line_id, d.sku as sku_goc, d.removed_at
      from public.order_adjustments a join dong d on d.id = a.order_line_id where a.status = 'approved'
  ), hang as (
    -- Số lượng còn lại của từng sản phẩm trên từng đơn. Đơn vị theo sản phẩm, nên hàng tính theo hộp không lẫn vào kg.
    select x.order_id, x.sku, p.base_unit as unit, sum(x.qty) as qty
      from (select order_id, sku, qty from dong where removed_at is null union all select order_id, sku, qty from sua where qty <> 0) x
      join public.products p on p.sku = x.sku
     group by x.order_id, x.sku, p.base_unit having sum(x.qty) <> 0
  ), muc as (
    -- Giá vốn từng dòng và từng lần sửa số lượng: cùng cách chọn giá vốn và làm tròn với private.month_figures. Chỉ chủ.
    select d.order_id, d.qty, (select c.unit_cost from public.order_line_costs c
             where c.order_line_id = d.id and c.sku = d.sku and c.adjustment_id is null order by c.id desc limit 1) as gia
      from dong d where chu and d.removed_at is null
    union all
    select s.order_id, s.qty, case when s.removed_at is null and s.sku = s.sku_goc
             then (select c.unit_cost from public.order_line_costs c
                    where c.order_line_id = s.line_id and c.sku = s.sku_goc and c.adjustment_id is null order by c.id desc limit 1)
             else coalesce((select c.unit_cost from public.order_line_costs c where c.adjustment_id = s.id order by c.id desc limit 1),
                           private.current_cost(s.sku)) end
      from sua s where chu and s.qty <> 0
  ), von as (
    select order_id, sum(floor(qty * gia + 0.5)) as von, count(*) filter (where gia is null) as thieu from muc group by order_id
  ), tung_don as (
    select don.id, don.customer_id, don.ngay, don.cuoc, don.goods_total + coalesce(t.tien, 0) as tien, coalesce(h.kg, 0) as kg, coalesce(h.co_hang, false) as co_hang,
           case when chu and coalesce(v.thieu, 0) = 0 then don.goods_total + coalesce(t.tien, 0) - coalesce(v.von, 0) - don.cuoc - coalesce(cp.tien, 0) end as lai
      from don
      left join (select s.order_id, sum(s.tien) as tien from sua s group by s.order_id) t on t.order_id = don.id
      left join (select order_id, sum(qty) filter (where unit = 'kg') as kg, true as co_hang from hang group by order_id) h on h.order_id = don.id
      left join von v on v.order_id = don.id
      left join (select e.order_id, sum(e.amount) as tien from public.order_expenses e join don x on x.id = e.order_id where chu group by e.order_id) cp on cp.order_id = don.id
  )
  select json_build_object('tu', p_tu, 'den', p_den,
    -- Đơn khách đã trả lại hết hàng: không tính vào số đơn (chủ chọn 27/12/2026), đếm riêng; tiền, kg, cước, lãi vẫn tính.
    'so_don', count(*) filter (where d.co_hang)::int, 'so_don_tra_het', count(*) filter (where not d.co_hang)::int, 'so_khach', count(distinct d.customer_id) filter (where d.co_hang)::int,
    'kg', trim_scale(coalesce(sum(d.kg), 0)), 'tien_hang', coalesce(sum(d.tien), 0)::bigint,
    'cuoc', coalesce(sum(d.cuoc), 0)::bigint, 'so_don_co_cuoc', count(*) filter (where d.cuoc > 0)::int,
    -- Lãi các đơn giao trong kỳ (không phải lãi tháng: chưa có hàng hoàn hỏng, cước gửi/hoàn, đơn hủy, chi phí chung). Người khác chủ: null.
    'lai_cac_don', case when chu then json_build_object('lai', coalesce(sum(d.lai), 0)::bigint, 'so_don_thieu_gia_von', count(*) filter (where d.lai is null)::int,
        'so_don_lo', count(*) filter (where d.lai < 0)::int, 'lo', coalesce(-sum(d.lai) filter (where d.lai < 0), 0)::bigint) end,
    'theo_ngay', (select coalesce(json_agg(x order by x.ngay desc), '[]'::json) from (
        select n.ngay, count(*) filter (where n.co_hang)::int as so_don, count(*) filter (where not n.co_hang)::int as so_don_tra_het, trim_scale(sum(n.kg)) as kg, sum(n.tien)::bigint as tien_hang,
               sum(n.lai)::bigint as lai, case when chu then count(*) filter (where n.lai is null)::int end as so_don_thieu_gia_von
          from tung_don n group by n.ngay) x),
    'theo_khach', (select coalesce(json_agg(x order by x.kg desc, x.customer_id), '[]'::json) from (
        select n.customer_id, trim_scale(sum(n.kg)) as kg, sum(n.tien)::bigint as tien_hang, count(*) filter (where n.co_hang)::int as so_don
          from tung_don n group by n.customer_id having bool_or(n.co_hang)) x),
    'theo_san_pham', (select coalesce(json_agg(x order by x.kg desc, x.hop desc, x.sku), '[]'::json) from (
        select h.sku, trim_scale(coalesce(sum(h.qty) filter (where h.unit = 'kg'), 0)) as kg, trim_scale(coalesce(sum(h.qty) filter (where h.unit <> 'kg'), 0)) as hop
          from hang h group by h.sku) x))
    into r from tung_don d;
  return r;
end $$;
comment on function public.hh86_bao_cao(date, date) is 'Chỉ đọc, theo quyền người xem: các đơn đã giao có ngày giao trong kỳ (gồm cả hai ngày đầu, cuối). Lãi các đơn chỉ có khi người gọi là chủ.';

revoke all on function public.hh86_tong_no(), public.hh86_bao_cao(date, date) from public, anon, authenticated;
grant execute on function public.hh86_tong_no(), public.hh86_bao_cao(date, date) to authenticated;
