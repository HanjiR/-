-- Chủ duyệt 06/12/2026: ngày phát sinh công nợ theo giờ Việt Nam khi đơn được giao mà thiếu ngày giao.
-- Trước đây dùng current_date (giờ quốc tế UTC): giao lúc 00:00–06:59 sáng giờ Việt Nam thì công nợ bị lùi một ngày.
-- Chỉ thay current_date bằng private.vn_today() trong hàm private.orders_after (phần còn lại giữ nguyên như bản gốc ở
-- 20261204144731_buoc0_quy_tac.sql). Không sửa dữ liệu cũ, không đổi quyền.

create or replace function private.orders_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pay_days integer;
  arisen   date;
begin
  if new.status = 'delivered' and old.status <> 'delivered' then
    update public.order_lines l
       set qty_delivered = l.qty_ordered, delivery_status = 'delivered'
     where l.order_id = new.id and l.delivery_status = 'pending';

    select coalesce(c.pay_days, g.default_pay_days, 0)
      into pay_days
      from public.customers c join public.customer_groups g on g.code = c.group_code
     where c.id = new.customer_id;

    arisen := coalesce(new.delivery_on, private.vn_today());
    insert into public.receivables
      (customer_id, source_kind, order_id, goods_amount, surcharge_amount, arisen_on, due_on)
    values
      (new.customer_id, 'order', new.id, new.goods_total, new.surcharge_total, arisen, arisen + pay_days);
  end if;
  return null;
end $$;
