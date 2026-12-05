-- Bản hoàn chỉnh (chủ duyệt bản mẫu v3 ngày 05/12/2026): thêm vào bảng đơn
--   delivered_at   giờ xác nhận đã giao (đến phút, in lên phiếu giao)
--   delivered_by   người xác nhận đã giao
--   shipping_cost  chi phí cước khi HH86 chịu (số nguyên đồng, không âm). Chi phí nội bộ, không in lên phiếu giao.
-- Không xóa, không đổi dữ liệu cũ. Đơn đã giao từ trước được điền giờ giao theo nhật ký thay đổi (một lần, có ghi nhật ký).

alter table public.orders
  add column delivered_at  timestamptz,
  add column delivered_by  uuid references public.profiles (id),
  add column shipping_cost bigint check (shipping_cost >= 0),
  add constraint orders_shipping_cost_only_shop check (shipping_cost is null or shipping_payer = 'shop');

comment on column public.orders.delivered_at is 'Giờ xác nhận đã giao. Hệ thống tự ghi khi đơn chuyển sang Đã giao.';
comment on column public.orders.delivered_by is 'Người xác nhận đã giao. Hệ thống tự ghi.';
comment on column public.orders.shipping_cost is 'Chi phí cước HH86 chịu (đồng). Chỉ có khi shipping_payer = shop.';

-- Quy tắc đơn hàng: như file 20261204144731, thêm phần giờ/người xác nhận giao và chi phí cước.
create or replace function private.orders_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  r          text := private.effective_role();
  cust_bp    integer;
  def_bp     integer;
  base_bp    integer;
  base_src   text;
begin
  if tg_op = 'INSERT' then
    select c.surcharge_bp into cust_bp from public.customers c where c.id = new.customer_id;
    select s.default_surcharge_bp into def_bp from public.settings s where s.id = 1;
    base_bp  := coalesce(cust_bp, def_bp);
    base_src := case when cust_bp is not null then 'customer' else 'default' end;

    if new.surcharge_bp is null or new.surcharge_bp = base_bp then
      new.surcharge_bp := base_bp;
      new.surcharge_source := base_src;
    elsif r in ('owner', 'accountant', 'system') then
      new.surcharge_source := 'order';
    else
      -- Bán hàng sửa tỉ lệ: lưu thành đề xuất, chờ chủ duyệt; đơn vẫn dùng tỉ lệ gốc.
      new.proposed_surcharge_bp := new.surcharge_bp;
      new.surcharge_bp := base_bp;
      new.surcharge_source := base_src;
    end if;

    if new.status not in ('draft', 'confirmed') then
      raise exception 'HH86_BAD_STATUS';
    end if;
    new.cancel_requested_at := null;
    new.cancel_requested_by := null;
    new.goods_total := 0;
    new.surcharge_total := 0;
    -- Giờ và người xác nhận giao chỉ do hệ thống ghi lúc đơn chuyển sang Đã giao.
    new.delivered_at := null;
    new.delivered_by := null;
    return new;
  end if;

  -- UPDATE
  -- Tiền luôn được tính lại từ dòng đơn, không ai gõ tay được.
  new.goods_total := coalesce((select sum(l.line_amount) from public.order_lines l where l.order_id = new.id), 0);

  if old.status in ('delivered', 'cancelled') then
    new.surcharge_total := old.surcharge_total;
    -- Chi phí cước thường biết sau khi giao: chủ và kế toán vẫn sửa được (có ghi nhật ký).
    if new.shipping_cost is distinct from old.shipping_cost and r not in ('owner', 'accountant', 'system') then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    -- Giờ và người xác nhận giao: không ai sửa được. Riêng hệ thống được điền một lần cho đơn giao trước khi có cột này.
    if (new.delivered_at is distinct from old.delivered_at or new.delivered_by is distinct from old.delivered_by)
       and not (r = 'system' and old.delivered_at is null) then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    if not private.only_changed(to_jsonb(old), to_jsonb(new),
         array['note', 'grand_total', 'shipping_cost', 'delivered_at', 'delivered_by']) then
      raise exception 'HH86_ORDER_LOCKED';
    end if;
    return new;
  end if;

  if new.customer_id <> old.customer_id then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Kế toán: chỉ được sửa tỉ lệ thu thêm của đơn.
  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['surcharge_bp', 'surcharge_source', 'goods_total', 'surcharge_total', 'grand_total', 'shipping_cost']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Tỉ lệ thu thêm.
  if new.proposed_surcharge_bp is distinct from old.proposed_surcharge_bp
     and r not in ('sales', 'owner', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if new.surcharge_bp <> old.surcharge_bp then
    if r = 'sales' then
      raise exception 'HH86_RATE_NEEDS_APPROVAL';
    end if;
    if old.proposed_surcharge_bp is not null and r not in ('owner', 'system') then
      raise exception 'HH86_OWNER_APPROVAL_REQUIRED';
    end if;
    new.surcharge_source := 'order';
    new.proposed_surcharge_bp := null;
  else
    new.surcharge_source := old.surcharge_source;
  end if;

  -- Chuyển trạng thái.
  if new.status <> old.status then
    if new.status = 'cancelled' and old.status = 'confirmed' and r = 'sales' then
      raise exception 'HH86_CANCEL_NEEDS_APPROVAL';
    end if;
    if new.status = 'delivered'
       and not exists (select 1 from public.order_lines l where l.order_id = new.id) then
      raise exception 'HH86_EMPTY_ORDER';
    end if;
  end if;

  -- Giờ và người xác nhận giao: ghi đúng lúc chuyển sang Đã giao, không gõ tay được.
  if new.status = 'delivered' and old.status <> 'delivered' then
    new.delivered_at := now();
    new.delivered_by := auth.uid();
  else
    new.delivered_at := old.delivered_at;
    new.delivered_by := old.delivered_by;
  end if;

  -- Yêu cầu hủy (bán hàng gửi, chủ duyệt bằng cách chuyển sang Đã hủy).
  if new.cancel_requested_at is distinct from old.cancel_requested_at then
    if new.cancel_requested_at is not null then
      new.cancel_requested_at := now();
      new.cancel_requested_by := auth.uid();
    else
      new.cancel_requested_by := null;
    end if;
  else
    new.cancel_requested_by := old.cancel_requested_by;
  end if;

  new.surcharge_total := private.surcharge_of(new.goods_total, new.surcharge_bp);
  return new;
end $$;


-- Điền giờ giao cho các đơn đã giao trước khi có cột (lấy từ nhật ký: lần đầu đơn chuyển sang Đã giao).
update public.orders o
   set delivered_at = coalesce(a.at, o.created_at),
       delivered_by = coalesce(a.actor, o.created_by)
  from (select o2.id,
               (select min(l.at) from public.audit_log l
                 where l.table_name = 'orders' and l.row_key = o2.id::text and l.new_data ->> 'status' = 'delivered') as at,
               (select l.actor from public.audit_log l
                 where l.table_name = 'orders' and l.row_key = o2.id::text and l.new_data ->> 'status' = 'delivered'
                 order by l.at limit 1) as actor
          from public.orders o2 where o2.status = 'delivered') a
 where a.id = o.id and o.delivered_at is null;

create index orders_delivered_at_idx on public.orders (delivered_at) where status = 'delivered';
