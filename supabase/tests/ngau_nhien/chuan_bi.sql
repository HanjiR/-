-- Bộ thử ngẫu nhiên (15/12/2026): dữ liệu giả và các hàm kiểm quy tắc. Chỉ chạy trên CSDL TẠM cục bộ, không bao giờ trên bản chạy thử hay bản thật.
-- Mọi tên, số điện thoại, số tiền là giả.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'), ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test');
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'), ('00000000-0000-0000-0000-00000000000b', 'Kế toán (giả)', 'accountant'),
  ('00000000-0000-0000-0000-00000000000c', 'Bán hàng A (giả)', 'sales');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.products (sku, name, base_unit) values
  ('T-1', 'Chả mực giả', 'kg'), ('T-2', 'Mực khô giả', 'kg'), ('T-3', 'Hộp cá viên giả', 'piece');
insert into public.product_costs (sku, cost, effective_from) values ('T-1', 50000, '2026-01-01'), ('T-2', 70000, '2026-01-01'), ('T-3', 20000, '2026-01-01');
update public.settings set refund_approval_threshold = 200000 where id = 1;

create schema if not exists nn;
grant usage on schema nn to authenticated;

-- Khách giả mới cho mỗi chuỗi (bán hàng A phụ trách).
create function nn.khach(cid uuid, bp int) returns void language sql as $$
  insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp)
  values (cid, 'KH-' || substr(cid::text, 1, 8), 'Khách giả ' || substr(cid::text, 1, 8), 't_rest', '00000000-0000-0000-0000-00000000000c', '0900 000 000', 'active', bp) $$;

-- Trạng thái của một khách để chọn thao tác kế tiếp.
create function nn.trang_thai(cid uuid) returns json language sql stable as $$
select json_build_object(
 'orders', (select coalesce(json_agg(json_build_object('id', o.id, 'st', o.status, 'cr', o.cancel_requested_at is not null, 'ship', o.shipping_payer) order by o.created_at), '[]')
            from public.orders o where o.customer_id = cid),
 'lines', (select coalesce(json_agg(json_build_object('id', l.id, 'o', l.order_id, 'sku', l.sku, 'q', l.qty_ordered, 'p', l.unit_price, 'u', l.unit) order by l.created_at), '[]')
           from public.order_lines l join public.orders o on o.id = l.order_id where o.customer_id = cid and l.removed_at is null),
 -- 16/12/2026 (Codex 609e71c): các mức giá khác giá gốc còn hàng trên dòng (do Sửa ghi sai), để sửa giá đúng mức đó.
 'bk', (select coalesce(json_agg(json_build_object('l', x.l, 'p', x.p, 'q', x.q)), '[]') from (
          select a.order_line_id l, a.unit_price p, sum(a.qty_change) q
            from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id join public.orders o on o.id = l.order_id
           where o.customer_id = cid and o.status = 'delivered' and l.removed_at is null and a.sku = l.sku and a.unit_price <> l.unit_price
             and a.kind not in ('customer_bears', 'price_change') and a.status = 'approved'
           group by a.order_line_id, a.unit_price) x where x.q > 0),
 'rets', (select coalesce(json_agg(json_build_object('id', a.id, 'o', l.order_id, 'line', a.order_line_id, 'q', -a.qty_change)), '[]')
          from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id join public.orders o on o.id = l.order_id
          where o.customer_id = cid and a.kind = 'return' and a.status = 'approved'),
 'revs', (select coalesce(json_agg(json_build_object('id', r.id, 'o', r.order_id, 'k', r.kind)), '[]')
          from public.delivery_reversals r where r.customer_id = cid and r.status = 'approved'),
 'rgs', (select coalesce(json_agg(json_build_object('id', g.id)), '[]') from public.returned_goods g where g.customer_id = cid and g.voided_at is null),
 'ships', (select coalesce(json_agg(json_build_object('id', s.id)), '[]') from public.return_shippings s where s.customer_id = cid and s.voided_at is null),
 'deps', (select coalesce(json_agg(json_build_object('id', p.id, 'amt', p.amount)), '[]') from public.payments p where p.customer_id = cid and p.is_deposit and p.status = 'confirmed'),
 'credit', (select coalesce(sum(credit), 0) from public.customer_credits where customer_id = cid),
 'pAdj', (select coalesce(json_agg(g.ids), '[]') from (select json_agg(a.id) ids from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
            join public.orders o on o.id = l.order_id where o.customer_id = cid and a.status = 'pending' group by l.order_id, a.kind, a.created_at, a.created_by) g),
 'pPay', (select coalesce(json_agg(id), '[]') from public.payments where customer_id = cid and status = 'pending'),
 'pUse', (select coalesce(json_agg(id), '[]') from public.deposit_uses where customer_id = cid and status = 'pending'),
 'pRev', (select coalesce(json_agg(id), '[]') from public.delivery_reversals where customer_id = cid and status = 'pending'),
 'pRef', (select coalesce(json_agg(id), '[]') from public.refunds where customer_id = cid and status = 'pending'),
 'pCan', (select coalesce(json_agg(id), '[]') from public.orders where customer_id = cid and status = 'confirmed' and cancel_requested_at is not null),
 -- 21/12/2026: các khoản nợ đầu kỳ (mã lần ghi, nội dung để gửi lại y nguyên, đã bỏ chưa, số dòng tiền đã trừ vào).
 'ods', (select coalesce(json_agg(json_build_object('req', r.req_id, 'amt', r.goods_amount, 'ar', r.arisen_on, 'due', r.due_on, 'void', r.voided_at is not null,
            'na', (select count(*) from public.payment_allocations a where a.receivable_id = r.id)) order by r.created_at), '[]')
          from public.receivables r where r.customer_id = cid and r.source_kind = 'opening' and r.req_id is not null)
) $$;

-- Các quy tắc phía máy chủ cho một khách. Trả danh sách vi phạm: [{r: mã quy tắc, d: chi tiết}].
create function nn.kiem(cid uuid) returns json language sql stable as $$
with rb as (select * from public.receivable_balances where customer_id = cid),
pay as (select p.*, coalesce((select sum(goods_part + surcharge_part) from public.payment_allocations a where a.payment_id = p.id), 0) used,
               coalesce((select sum(amount) from public.refunds f where f.payment_id = p.id and f.status in ('approved', 'pending')), 0) reserved,
               coalesce((select sum(amount) from public.deposit_uses u where u.payment_id = p.id and u.status = 'pending'), 0) upend
          from public.payments p where p.customer_id = cid),
v as (
  -- R1 không số âm vô lý: phần phải thu, đã trả, còn nợ của mỗi khoản nợ.
  select 'R1_so_am' r, format('khoản nợ %s (%s): phải thu hàng %s, thu thêm %s; đã trả %s/%s; còn nợ %s/%s', id, source_kind, goods_due, surcharge_due, goods_paid, surcharge_paid, goods_outstanding, surcharge_outstanding) d
    from rb where voided_at is null and (goods_due < 0 or surcharge_due < 0 or goods_paid < 0 or surcharge_paid < 0 or goods_outstanding < 0 or surcharge_outstanding < 0)
  union all
  select 'R1_so_am', format('khoản nợ đã bỏ %s còn tiền đã trừ %s', id, goods_paid + surcharge_paid) from rb where voided_at is not null and goods_paid + surcharge_paid <> 0
  union all
  -- R16 (21/12/2026, nợ đầu kỳ): khoản đã bỏ tính 0 (phải thu, còn nợ) và không còn dòng tiền phân bổ nào (đọc thẳng bảng phân bổ);
  -- khoản nợ đầu kỳ còn hiệu lực: phải thu đúng số đã ghi, không thu thêm; mỗi mã lần ghi chỉ một khoản.
  select 'R16_khoan_da_bo', format('khoản nợ đã bỏ %s (%s): phải thu %s, còn nợ %s, dòng phân bổ %s / %s đ', rb.id, rb.source_kind, rb.goods_due + rb.surcharge_due,
         rb.total_outstanding, (select count(*) from public.payment_allocations a where a.receivable_id = rb.id),
         (select coalesce(sum(a.goods_part + a.surcharge_part), 0) from public.payment_allocations a where a.receivable_id = rb.id))
    from rb where rb.voided_at is not null and (rb.goods_due + rb.surcharge_due <> 0 or rb.total_outstanding <> 0
      or (rb.source_kind = 'opening' and exists (select 1 from public.payment_allocations a where a.receivable_id = rb.id)))
  union all
  select 'R16_no_dau_ky', format('khoản nợ đầu kỳ %s: ghi %s + %s, phải thu %s + %s', r.id, r.goods_amount, r.surcharge_amount, rb.goods_due, rb.surcharge_due)
    from public.receivables r join rb on rb.id = r.id
   where r.source_kind = 'opening' and r.voided_at is null and (rb.goods_due <> r.goods_amount or rb.surcharge_due <> 0 or r.surcharge_amount <> 0)
  union all
  select 'R16_ma_lan_ghi', format('mã lần ghi %s có %s khoản nợ', req_id, count(*)) from public.receivables where customer_id = cid and req_id is not null
   group by req_id having count(*) > 1
  union all
  -- R17 (21/12/2026): tổng nợ của khách = tổng phải thu các khoản còn hiệu lực − tiền đã phân bổ (đọc thẳng bảng phân bổ), từng khoản và cả khách.
  select 'R17_tong_no', format('khoản nợ %s (%s): phải thu %s − đã phân bổ %s ≠ còn nợ %s', rb.id, rb.source_kind, rb.goods_due + rb.surcharge_due, x.s, rb.total_outstanding)
    from rb cross join lateral (select coalesce(sum(a.goods_part + a.surcharge_part), 0) s from public.payment_allocations a where a.receivable_id = rb.id) x
   where rb.voided_at is null and rb.goods_due + rb.surcharge_due - x.s <> rb.total_outstanding
  union all
  select 'R17_tong_no', format('cả khách: phải thu %s − đã phân bổ %s ≠ tổng còn nợ %s', d, a, o) from (
    select coalesce(sum(rb.goods_due + rb.surcharge_due), 0) d, coalesce(sum(rb.total_outstanding), 0) o,
           (select coalesce(sum(a.goods_part + a.surcharge_part), 0) from public.payment_allocations a join public.receivables r on r.id = a.receivable_id
             where r.customer_id = cid and r.voided_at is null) a
      from rb where rb.voided_at is null) t where d - a <> o
  union all
  -- R2 mỗi khoản thu: đã trừ vào nợ không âm, không quá số tiền; khoản chưa xác nhận không trừ gì.
  select 'R2_khoan_thu', format('khoản thu %s (%s, %s): số tiền %s, đã trừ nợ %s', id, status, case when is_deposit then 'cọc' else 'thường' end, amount, used)
    from pay where used < 0 or used > amount or (status <> 'confirmed' and used <> 0)
  union all
  -- R3 tiền trả trước và tiền cọc còn lại không âm (kể cả phần đang chờ hoàn, chờ trừ cọc).
  select 'R3_tra_truoc_coc', format('tiền trả trước còn %s', x) from (select sum(amount - used) - coalesce((select sum(amount) from public.refunds where customer_id = cid and kind = 'credit' and status in ('approved', 'pending')), 0) x
     from pay where status = 'confirmed' and not is_deposit) t where x < 0
  union all
  select 'R3_tra_truoc_coc', format('cọc %s: %s, đã trừ %s, hoàn/giữ hoàn %s, chờ trừ %s', id, amount, used, reserved, upend) from pay
    where is_deposit and status = 'confirmed' and amount - used - reserved - upend < 0
  union all
  -- R4 tiền thu = phần trừ nợ + tiền trả trước + tiền cọc (theo đúng các bảng tính app đọc).
  select 'R4_tien_thu', format('đã thu %s − đã hoàn %s ≠ trừ nợ %s + trả trước %s + cọc %s', a, h, b, c, d) from (
    select (select coalesce(sum(amount), 0) from pay where status = 'confirmed') a,
           (select coalesce(sum(amount), 0) from public.refunds where customer_id = cid and status = 'approved') h,
           (select coalesce(sum(used), 0) from pay where status = 'confirmed') b,
           (select coalesce(sum(credit + refund_pending), 0) from public.customer_credits where customer_id = cid) c,
           (select coalesce(sum(held + refund_pending), 0) from public.deposits_held where customer_id = cid) d) t
   where a - h <> b + c + d
  union all
  -- R5 không vượt số giao: mỗi sản phẩm của mỗi đơn không âm (kể cả phần đang chờ duyệt); hàng hoàn về không quá số trả.
  select 'R5_vuot_giao', format('đơn %s sản phẩm %s còn %s (tính cả chờ duyệt: %s)', order_id, sku, ap, al) from (
    select order_id, sku, sum(q) filter (where st <> 'pending') ap, sum(q) al from (
      select l.order_id, l.sku, l.qty_ordered q, 'line' st from public.order_lines l join public.orders o on o.id = l.order_id where o.customer_id = cid and l.removed_at is null
      union all
      select l.order_id, a.sku, a.qty_change, a.status from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id join public.orders o on o.id = l.order_id
       where o.customer_id = cid and a.status in ('approved', 'pending') and a.kind <> 'customer_bears') s group by order_id, sku) t where ap < 0 or al < 0
  union all
  select 'R5_vuot_giao', format('hàng hoàn về theo lần trả %s: %s > số trả %s', a.id, s.q, -a.qty_change) from public.order_adjustments a
    join (select adjustment_id, sum(qty) q from public.returned_goods where customer_id = cid and voided_at is null and adjustment_id is not null group by adjustment_id) s on s.adjustment_id = a.id
   where s.q > -a.qty_change or a.status <> 'approved'
  union all
  -- Trừ cọc không quá số cọc cộng phần cọc máy chủ trả lại (giải phóng về cọc sau khi trả hàng, hủy đơn...). Sửa 15/12/2026.
  select 'R5_vuot_giao', format('cọc %s: trừ cọc đã duyệt + chờ %s > số cọc %s + cọc được trả lại %s', p.id, u.s, p.amount, coalesce(cr.s, 0)) from pay p
    join (select payment_id, sum(amount) s from public.deposit_uses where customer_id = cid and status in ('approved', 'pending') group by payment_id) u on u.payment_id = p.id
    left join (select payment_id, sum(goods_part + surcharge_part) s from public.credit_releases where customer_id = cid and to_deposit group by payment_id) cr on cr.payment_id = p.id
   where u.s > p.amount + coalesce(cr.s, 0)
  union all
  -- R13 (Codex ab63667, 16/12/2026): các mức giá máy chủ dựng lại (đã duyệt) của mỗi sản phẩm trên mỗi dòng: số và giá trị không âm,
  -- mức hết hàng thì giá trị bằng 0 (duyệt muộn không được làm lệch các lần bớt đã ghi). Từ Codex cb1b061: đơn đã giao và đơn đã hủy.
  select 'R13_muc_gia', format('dòng %s sản phẩm %s mức %s: còn %s, giá trị %s', l.id, k.sku, r.price, trim_scale(r.q), r.v)
    from public.order_lines l join public.orders o on o.id = l.order_id
    cross join lateral (select l.sku union select a.sku from public.order_adjustments a where a.order_line_id = l.id and a.status = 'approved' and a.kind <> 'customer_bears') k
    cross join lateral private.sku_replay(l.id, k.sku, null) r
   where o.customer_id = cid and o.status in ('delivered', 'cancelled') and l.removed_at is null and (r.q < 0 or r.v < 0 or (r.q = 0 and r.v <> 0))
  union all
  -- R14 (Codex cb1b061, 16/12/2026, chủ duyệt "mỗi dòng một giá"): mỗi sản phẩm trên mỗi dòng chỉ còn MỘT mức giá còn hàng (đã duyệt).
  select 'R14_mot_gia', format('dòng %s sản phẩm %s có %s mức giá còn hàng: %s', l.id, k.sku, count(*), string_agg(r.price::text || ' × ' || trim_scale(r.q)::text, ', '))
    from public.order_lines l join public.orders o on o.id = l.order_id
    cross join lateral (select l.sku union select a.sku from public.order_adjustments a where a.order_line_id = l.id and a.status = 'approved' and a.kind <> 'customer_bears') k
    cross join lateral private.sku_replay(l.id, k.sku, null) r
   where o.customer_id = cid and l.removed_at is null and r.q > 0
   group by l.id, k.sku having count(*) > 1
  union all
  -- R6 mỗi đơn đã giao có đúng một khoản nợ đơn còn hiệu lực; đơn chưa giao, đã hủy thì không có.
  select 'R6_no_cua_don', format('đơn %s (%s) có %s khoản nợ đơn còn hiệu lực', o.id, o.status, n) from public.orders o
    cross join lateral (select count(*) n from public.receivables r where r.order_id = o.id and r.source_kind = 'order' and r.voided_at is null) k
   where o.customer_id = cid and n <> case when o.status = 'delivered' then 1 else 0 end
)
select coalesce(json_agg(json_build_object('r', r, 'd', d)), '[]') from v $$;

-- Dữ liệu như app tải về (vai chủ) và số liệu tháng hiện tại của máy chủ (như khop_lai_thang/xuat.sql).
create function nn.xuat() returns json language sql stable as $$
select json_build_object(
 'settings',(select row_to_json(s) from public.settings s where id=1),
 'groups',(select coalesce(json_agg(x),'[]') from public.customer_groups x),
 'products',(select coalesce(json_agg(x),'[]') from public.products x),
 'groupPrices',(select coalesce(json_agg(x),'[]') from public.group_prices x),
 'customers',(select coalesce(json_agg(x),'[]') from public.customers x),
 'promises','[]'::json,
 'orders',(select coalesce(json_agg(x),'[]') from public.orders x),
 'lines',(select coalesce(json_agg(x),'[]') from public.order_lines x),
 'balances',(select coalesce(json_agg(x),'[]') from public.receivable_balances x),
 'profiles',(select coalesce(json_agg(x),'[]') from public.profiles x),
 'payments',(select coalesce(json_agg(x),'[]') from public.payments x),
 'allocations',(select coalesce(json_agg(x),'[]') from public.payment_allocations x),
 'credits','[]'::json,
 'adjustments',(select coalesce(json_agg(x),'[]') from public.order_adjustments x),
 'releases',(select coalesce(json_agg(x),'[]') from public.credit_releases x),
 'reversals',(select coalesce(json_agg(x),'[]') from public.delivery_reversals x),
 'refunds',(select coalesce(json_agg(x),'[]') from public.refunds x),
 'productCosts',(select coalesce(json_agg(x),'[]') from public.product_costs x),
 'lineCosts',(select coalesce(json_agg(x),'[]') from public.order_line_costs x),
 'expenses',(select coalesce(json_agg(x),'[]') from public.order_expenses x),
 'shippings',(select coalesce(json_agg(x),'[]') from public.return_shippings x),
 'feeLinks',(select coalesce(json_agg(json_build_object('id',id,'shipping_id',shipping_id)),'[]') from public.receivables where source_kind='fee'),
 'returned',(select coalesce(json_agg(x),'[]') from public.returned_goods x),
 'damageLinks',(select coalesce(json_agg(json_build_object('id',id,'returned_goods_id',returned_goods_id)),'[]') from public.receivables where source_kind='damage'),
 'rgCosts',(select coalesce(json_object_agg(id, unit_cost),'{}') from public.returned_goods),
 'today', private.vn_today(),
 'month', private.month_figures(date_trunc('month', private.vn_today())::date)
) $$;

-- R11 (Codex b324109, 16/12/2026): trả cùng tổng số lượng một lần hay chia nhiều lần phải ra cùng tổng tiền giảm và cùng nợ đơn.
-- Thử cả hai cách (chủ ghi, đã duyệt, không ghi cước) trong khối có bắt lỗi rồi hoàn tác, không để lại gì.
-- Trả về {one: {g, d} hoặc {err}, two: {g, d} hoặc {err}}: g = tổng tiền hàng + thu thêm của các bản ghi vừa thêm, d = nợ đơn sau khi ghi.
create function nn.thu_tra(p_line uuid, p_parts numeric[]) returns json language plpgsql as $$
declare
  oid uuid; one json; two json; ids uuid[]; q numeric; tot numeric := 0; i uuid;
begin
  select order_id into oid from public.order_lines where id = p_line;
  foreach q in array p_parts loop tot := tot + q; end loop;
  for k in 1..2 loop
    begin
      ids := '{}';
      if k = 1 then
        i := gen_random_uuid(); ids := ids || i;
        perform public.hh86_ghi_tra_hang(i, p_line, tot, 'Thử R11 (giả)', 'other', 'approved', null);
      else
        foreach q in array p_parts loop
          i := gen_random_uuid(); ids := ids || i;
          perform public.hh86_ghi_tra_hang(i, p_line, q, 'Thử R11 (giả)', 'other', 'approved', null);
        end loop;
      end if;
      if k = 1 then
        one := json_build_object('g', (select sum(goods_change + surcharge_change) from public.order_adjustments where id = any(ids)),
          'd', (select goods_due + surcharge_due from public.receivable_balances where order_id = oid and source_kind = 'order' and voided_at is null));
      else
        two := json_build_object('g', (select sum(goods_change + surcharge_change) from public.order_adjustments where id = any(ids)),
          'd', (select goods_due + surcharge_due from public.receivable_balances where order_id = oid and source_kind = 'order' and voided_at is null));
      end if;
      raise exception 'NN_HOAN_TAC';
    exception when others then
      if sqlerrm <> 'NN_HOAN_TAC' then
        if k = 1 then one := json_build_object('err', sqlerrm); else two := json_build_object('err', sqlerrm); end if;
      end if;
    end;
  end loop;
  return json_build_object('one', one, 'two', two);
end $$;

-- R9 theo mức giá (Codex ab63667, 16/12/2026): số lượng và giá trị (sau chiết khấu) từng đơn giá của mỗi sản phẩm trên mỗi đơn đã giao
-- (từ Codex cb1b061: cả đơn đã hủy), như máy chủ
-- dựng lại: các mức giá (đã duyệt) cộng phần hàng hỏng khách chịu đang tính, chia theo thứ tự các phần của lần trả nguồn.
create function nn.phieu(cid uuid) returns json language sql stable as $$
with ln as (
  select l.id, l.order_id, l.sku from public.order_lines l join public.orders o on o.id = l.order_id
   where o.customer_id = cid and o.status in ('delivered', 'cancelled') and l.removed_at is null),
lv as (
  select ln.order_id o, k.sku, r.price p, r.q, r.v from ln
   cross join lateral (select ln.sku union select a.sku from public.order_adjustments a where a.order_line_id = ln.id and a.status = 'approved' and a.kind <> 'customer_bears') k
   cross join lateral private.sku_replay(ln.id, k.sku, null) r),
src as (
  select a.id, a.order_line_id, a.sku, ln.order_id o, sum(g.qty) act from public.returned_goods g join public.order_adjustments a on a.id = g.adjustment_id
    join ln on ln.id = a.order_line_id
   where g.charge_adjustment_id is not null and g.voided_at is null and a.status = 'approved' group by a.id, a.order_line_id, a.sku, ln.order_id),
pt as (
  select s.o, s.sku, x.price p, x.part_q pq, x.part_g pg, s.act,
         coalesce(sum(x.part_q) over (partition by s.id order by x.seq rows between unbounded preceding and 1 preceding), 0) st
    from src s cross join lateral private.sku_replay_x(s.order_line_id, s.sku, null, null, null, s.id) x where x.kind = 'part'),
bp as (
  select o, sku, p, greatest(least(act - st, pq), 0) c, pq, pg from pt),
al as (
  select o, sku, p, q, v from lv
  union all
  select o, sku, p, c, case when c >= pq then -pg else -round(pg::numeric * c / pq)::bigint end from bp where c > 0)
select coalesce(json_agg(json_build_object('o', o, 'sku', sku, 'p', p, 'q', q, 'v', v)), '[]')
  from (select o, sku, p, trim_scale(sum(q)) q, sum(v) v from al group by o, sku, p having sum(q) <> 0 or sum(v) <> 0) z
$$;

-- R10 phiếu máy chủ (Codex soát 2316084..0785853 lỗi 4, 18/12/2026): với mọi đơn đã giao, public.hh86_phieu (vai chủ) phải cho
-- chiết khấu không âm; tiền theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu = tiền hàng; đơn không có chiết khấu thì chiết khấu 0
-- (đổi giá rồi trả hàng không được sinh chiết khấu giả).
-- Codex 0785853..27d793e lỗi 9 và mục III (19/12/2026): phương trình có thêm phần lệch làm tròn (khóa rounding, bắt buộc là số nguyên);
-- đơn mà lịch sử KHÔNG có lần đổi giá nào được duyệt thì đổi giá trên phiếu phải đúng 0 (lệch làm tròn không thành dòng đổi giá).
create function nn.phieu_may_chu(cid uuid) returns json language plpgsql as $$
declare o record; j jsonb; g bigint; dx bigint; nq bigint; na bigint; v jsonb := '[]'; old text := current_setting('request.jwt.claim.sub', true);
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  for o in select od.id, od.discount_total from public.orders od where od.customer_id = cid and od.status = 'delivered' order by od.created_at loop
    j := to_jsonb(public.hh86_phieu(o.id));
    select coalesce(sum((x->>'gross')::bigint), 0) into g from jsonb_array_elements(j->'lines') x where (x->>'qty')::numeric <> 0;
    if (j->>'discount_applied')::bigint < 0 then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: chiết khấu âm %s', o.id, j->>'discount_applied'));
    end if;
    if jsonb_typeof(j->'rounding') is distinct from 'number' then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: phiếu thiếu khóa làm tròn', o.id));
    elsif g + (j->>'price_change')::bigint + (j->>'bears_goods')::bigint - (j->>'discount_applied')::bigint + (j->>'rounding')::bigint <> (j->>'goods')::bigint then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: theo giá %s + đổi giá %s + khách chịu %s − chiết khấu %s + làm tròn %s ≠ tiền hàng %s',
        o.id, g, j->>'price_change', j->>'bears_goods', j->>'discount_applied', j->>'rounding', j->>'goods'));
    end if;
    if (j->>'price_change')::bigint <> 0 and not exists (select 1 from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                                        where l.order_id = o.id and a.kind = 'price_change' and a.status = 'approved') then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: lịch sử không đổi giá nhưng phiếu ra đổi giá %s (làm tròn %s)', o.id, j->>'price_change', j->>'rounding'));
    end if;
    -- Codex 27d793e..70a3fe3 lỗi 6 (19/12/2026): kiểm RIÊNG chiết khấu và làm tròn, không chỉ kiểm tổng.
    --  * làm tròn chỉ là phần lệch làm tròn thật: không quá 3 đồng cho mỗi LẦN điều chỉnh / trả hàng đã duyệt trong lịch sử của đơn
    --    (Codex 70a3fe3..ae40cd8 lỗi 10, 20/12/2026: trước tính theo số dòng in trên phiếu; 8 lần Sửa ghi sai 0,5 kg × 100.001 đ gộp thành
    --    một dòng phiếu nhưng lệch thật 4 đ; mỗi lần máy chủ làm tròn tiền riêng nên lệch cộng dồn theo số lần, không theo số dòng);
    --  * chiết khấu không vượt chiết khấu gốc + phần chiết khấu của hàng ghi thêm bằng Sửa ghi sai;
    --  * đơn chưa có lần bớt nào được duyệt (trả, thiếu, giao nhầm, Sửa ghi sai bớt) và không ghi thêm: chiết khấu đúng bằng chiết khấu gốc.
    --    Từ 24/12/2026 (giá thực, chủ duyệt cách 1) tiền ghi thêm có cả phần đổi giá của mức, nên phần chiết khấu không suy từ chênh lệch tiền nữa:
    --    tính theo tỷ lệ chiết khấu gốc của đơn, cộng 1 đồng làm tròn mỗi lần ghi thêm.
    select coalesce(sum(case when o.discount_total > 0 then ceil(a.qty_change * a.unit_price * o.discount_total
                              / (select sum(y.line_amount) from public.order_lines y where y.order_id = o.id and y.removed_at is null)) + 1 end)
                      filter (where a.kind = 'entry_fix' and a.qty_change > 0), 0)::bigint,
           count(*) filter (where a.qty_change <> 0 and a.kind <> 'customer_bears'),
           count(*)
      into dx, nq, na
      from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = o.id and a.status = 'approved';
    if jsonb_typeof(j->'rounding') = 'number' and abs((j->>'rounding')::bigint) > 3 * greatest(na, 1) then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: làm tròn %s đ quá lớn (không phải lệch làm tròn thật; %s lần điều chỉnh, %s dòng phiếu, chiết khấu %s, đổi giá %s)',
        o.id, j->>'rounding', na, jsonb_array_length(j->'lines'), j->>'discount_applied', j->>'price_change'));
    end if;
    if (j->>'discount_applied')::bigint > coalesce(o.discount_total, 0) + dx then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: chiết khấu %s vượt chiết khấu gốc %s + chiết khấu hàng ghi thêm %s', o.id, j->>'discount_applied', o.discount_total, dx));
    end if;
    if nq = 0 and (j->>'discount_applied')::bigint <> coalesce(o.discount_total, 0) then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: chưa bớt / thêm hàng nhưng chiết khấu %s khác chiết khấu gốc %s', o.id, j->>'discount_applied', o.discount_total));
    end if;
    if coalesce(o.discount_total, 0) = 0 and (j->>'discount_applied')::bigint <> 0 then
      v := v || jsonb_build_object('r', 'R10_phieu', 'd', format('đơn %s: không có chiết khấu nhưng phiếu ra chiết khấu %s (đổi giá %s)', o.id, j->>'discount_applied', j->>'price_change'));
    end if;
  end loop;
  perform set_config('request.jwt.claim.sub', coalesce(old, ''), true);
  return v::json;
end $$;
