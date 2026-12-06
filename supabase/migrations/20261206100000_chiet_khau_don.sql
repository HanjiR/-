-- Chủ chọn 2bA (06/12/2026): chiết khấu ghi riêng theo từng đơn, chỉ áp cho đơn đó.
-- Thêm 1 cột vào bảng đơn: discount_total (số nguyên đồng, không âm, mặc định 0).
-- Tiền hàng của đơn (goods_total) = tổng các dòng − chiết khấu. Vì vậy khoản thu thêm, khoản nợ khi giao và
-- doanh thu đều tính trên tiền hàng sau chiết khấu. Phiếu giao hàng in: tiền hàng trước chiết khấu, chiết khấu, rồi số còn phải trả.
-- Không xóa, không đổi dữ liệu cũ: đơn cũ có chiết khấu 0, tiền không đổi.

alter table public.orders
  add column discount_total bigint not null default 0 check (discount_total >= 0);
comment on column public.orders.discount_total is 'Chiết khấu của riêng đơn này (đồng). goods_total đã trừ số này.';

-- Quy tắc đơn hàng: như file 20261205100000, thêm phần chiết khấu.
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
    -- Kế toán không tạo chiết khấu (kế toán chỉ sửa tỉ lệ thu thêm).
    if coalesce(new.discount_total, 0) <> 0 and r = 'accountant' then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    -- Đơn tạo thẳng ở trạng thái Đã xác nhận (chưa có dòng) thì không có chiết khấu được.
    if new.status = 'confirmed' and coalesce(new.discount_total, 0) > 0 then
      raise exception 'HH86_DISCOUNT_TOO_BIG';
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
  -- Tiền luôn được tính lại từ dòng đơn, không ai gõ tay được. Chiết khấu trừ vào tiền hàng.
  new.goods_total := coalesce((select sum(l.line_amount) from public.order_lines l where l.order_id = new.id), 0)
                     - new.discount_total;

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
    -- Chiết khấu nằm ngoài danh sách được đổi: đơn đã giao hoặc đã hủy thì không đổi chiết khấu (muốn giảm thì dùng điều chỉnh).
    if not private.only_changed(to_jsonb(old), to_jsonb(new),
         array['note', 'grand_total', 'shipping_cost', 'delivered_at', 'delivered_by']) then
      raise exception 'HH86_ORDER_LOCKED';
    end if;
    return new;
  end if;

  if new.customer_id <> old.customer_id then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Kế toán: chỉ được sửa tỉ lệ thu thêm của đơn (không đổi chiết khấu).
  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['surcharge_bp', 'surcharge_source', 'goods_total', 'surcharge_total', 'grand_total', 'shipping_cost']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Đơn đã xác nhận: chiết khấu không được lớn hơn tổng các dòng. Đơn nháp được tạm lệch lúc đang thêm dòng.
  if new.status <> 'draft' and new.goods_total < 0 then
    raise exception 'HH86_DISCOUNT_TOO_BIG';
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

  new.surcharge_total := private.surcharge_of(greatest(new.goods_total, 0), new.surcharge_bp);
  return new;
end $$;
