-- Cảnh báo nghi trùng (18/12/2026, chủ DUYỆT sau Codex soát 0785853..27d793e lỗi 1, 2, 11, 12).
-- CHỈ THÊM MỘT HÀM ĐỌC public.hh86_nghi_trung. Không đổi bảng, quyền của bảng hay công thức tiền.
-- App gọi hàm này TRƯỚC lần ghi đầu (mã lần ghi mới) của một khoản tiền / chi phí / đơn mới. Hàm trả các dòng "nghi trùng":
-- cùng loại, cùng khách (hoặc cùng đơn, cùng tháng + loại chi phí), cùng số tiền, ghi trong 30 phút gần nhất.
-- Có dòng thì app hỏi "Có thể trùng với khoản … lúc …. Vẫn ghi?"; người dùng xác nhận mới ghi. Gửi lại cùng mã thì không hỏi
-- (máy chủ đã chặn trùng theo mã).
-- Quyền: SECURITY INVOKER, nên hàm chỉ thấy đúng những dòng người gọi đọc được qua quyền của bảng (RLS) như mọi lần đọc tiền
-- hiện có: bán hàng chỉ thấy khách của mình; người không xem được chi phí / Lương thì không thấy dòng nào (không lộ Lương, giá vốn).
-- Hàm không trả giá vốn, không trả ghi chú; chỉ thời điểm, số tiền, loại, trạng thái.
--   p_loai: 'payment' (khoản thu), 'deposit' (tiền cọc), 'deposit_use' (trừ cọc), 'refund' (hoàn tiền),
--           'order_expense' (chi phí đơn; p_order, p_kind), 'monthly_expense' (chi phí tháng; p_month, p_category),
--           'order' (đơn mới; p_customer, p_amount = tiền hàng sau chiết khấu, trước thu thêm).
create or replace function public.hh86_nghi_trung(p_loai text, p_customer uuid default null, p_amount bigint default null,
                                                  p_order uuid default null, p_month date default null, p_category bigint default null,
                                                  p_kind text default null)
returns json
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  since timestamptz := now() - interval '30 minutes';
  r json;
begin
  if auth.uid() is null then
    raise exception 'HH86_NOT_ALLOWED';
  end if;
  if p_loai is null or p_loai not in ('payment', 'deposit', 'deposit_use', 'refund', 'order_expense', 'monthly_expense', 'order') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  with x as (
    select p.created_at as at, p.amount, case when p.is_deposit then 'deposit' else 'payment' end as kind, p.status
      from public.payments p
     where p_loai in ('payment', 'deposit') and p.customer_id = p_customer and p.amount = p_amount
       and p.is_deposit = (p_loai = 'deposit') and p.created_at > since
    union all
    select u.created_at, u.amount, 'deposit_use', u.status
      from public.deposit_uses u
     where p_loai = 'deposit_use' and u.customer_id = p_customer and u.amount = p_amount and u.created_at > since
    union all
    select f.created_at, f.amount, 'refund', f.status
      from public.refunds f
     where p_loai = 'refund' and f.customer_id = p_customer and f.amount = p_amount and f.created_at > since
    union all
    select e.created_at, e.amount, 'order_expense', null::text
      from public.order_expenses e
     where p_loai = 'order_expense' and e.order_id = p_order and e.amount = p_amount
       and (p_kind is null or e.kind = p_kind) and e.created_at > since
    union all
    select m.created_at, m.amount, 'monthly_expense', null::text
      from public.monthly_expenses m
     where p_loai = 'monthly_expense' and m.month = date_trunc('month', p_month)::date and m.category_id = p_category
       and m.amount = p_amount and m.created_at > since
    union all
    select o.created_at, g.goods, 'order', o.status
      from public.orders o
      cross join lateral (select coalesce(sum(l.line_amount), 0)::bigint - coalesce(o.discount_total, 0) as goods
                            from public.order_lines l where l.order_id = o.id and l.removed_at is null) g
     where p_loai = 'order' and o.customer_id = p_customer and o.status <> 'cancelled' and g.goods = p_amount and o.created_at > since
  )
  select coalesce(json_agg(json_build_object('at', x.at, 'amount', x.amount, 'kind', x.kind, 'status', x.status) order by x.at desc), '[]'::json)
    into r
    from (select * from x order by at desc limit 5) x;
  return r;
end $$;
revoke all on function public.hh86_nghi_trung(text, uuid, bigint, uuid, date, bigint, text) from public, anon;
grant execute on function public.hh86_nghi_trung(text, uuid, bigint, uuid, date, bigint, text) to authenticated;
comment on function public.hh86_nghi_trung(text, uuid, bigint, uuid, date, bigint, text) is
  'Cảnh báo nghi trùng: các dòng cùng loại, cùng khách/đơn/tháng, cùng số tiền trong 30 phút gần nhất. Chỉ đọc, theo quyền người gọi.';
