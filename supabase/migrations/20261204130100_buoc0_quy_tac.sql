-- HH86 Food — Bước 0, phần 2/3: quy tắc tự động (trigger).
-- Gồm: chặn xóa, nhật ký thay đổi, tự tính tiền, khóa đơn đã giao, tự sinh công nợ,
-- phân bổ tiền thu vào nợ cũ nhất trước, giới hạn cột theo vai trò.
-- Lỗi trả về dạng mã HH86_… để app dịch sang tiếng Việt bằng file ngôn ngữ.

-- Hàm tiện ích ---------------------------------------------------------------

-- Vai trò của người đang đăng nhập. NULL nếu chưa có hồ sơ hoặc bị khóa.
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active
$$;

-- Vai trò dùng trong trigger: 'system' khi chạy bằng tài khoản quản trị cơ sở dữ liệu
-- (tạo bảng, nạp dữ liệu giả), không phải qua app.
-- Không dùng security definer ở đây, để current_user là người gọi thật.
create or replace function private.effective_role() returns text
language sql stable set search_path = '' as $$
  select case
    when current_user in ('anon', 'authenticated') then private.my_role()
    else coalesce(private.my_role(), 'system')
  end
$$;

create or replace function private.has_role(variadic wanted text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() = any (wanted), false)
$$;

-- Người đang đăng nhập có được xem khách này không (chủ, kế toán: tất cả; bán hàng: khách mình phụ trách).
create or replace function private.can_see_customer(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case private.my_role()
    when 'owner' then true
    when 'accountant' then true
    when 'sales' then exists (select 1 from public.customers c where c.id = cid and c.owner_id = auth.uid())
    else false
  end
$$;

create or replace function private.can_see_order(oid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.can_see_customer(o.customer_id) from public.orders o where o.id = oid), false)
$$;

create or replace function private.can_see_line(lid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.can_see_order(l.order_id) from public.order_lines l where l.id = lid), false)
$$;

create or replace function private.can_see_receivable(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.can_see_customer(r.customer_id) from public.receivables r where r.id = rid), false)
$$;

-- Chỉ những cột trong danh sách được phép thay đổi.
create or replace function private.only_changed(old_row jsonb, new_row jsonb, allowed text[]) returns boolean
language sql immutable set search_path = '' as $$
  select (old_row - allowed) = (new_row - allowed)
$$;
-- Lưu ý: cột tự tính (grand_total, total_amount) chưa có giá trị lúc trigger BEFORE chạy,
-- nên luôn được đưa vào danh sách "allowed" khi gọi hàm này.

-- Khoản thu thêm = tiền × tỉ lệ (phần vạn), làm tròn đến 1 đồng.
create or replace function private.surcharge_of(amount bigint, bp integer) returns bigint
language sql immutable set search_path = '' as $$
  select round(amount::numeric * bp / 10000)::bigint
$$;

-- 1. Không xóa, không làm rỗng bảng --------------------------------------------

create or replace function private.block_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'HH86_NO_DELETE' using hint = 'Không xóa dữ liệu. Đổi trạng thái hoặc thêm dòng điều chỉnh.';
end $$;

-- 2. Ngày tạo, người tạo: tự điền, không sửa được ---------------------------------

create or replace function private.stamp_created() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

-- 3. Nhật ký thay đổi ---------------------------------------------------------

create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb := to_jsonb(new);
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = n then
    return null;
  end if;
  insert into public.audit_log (table_name, row_key, action, old_data, new_data, actor)
  values (tg_table_name,
          coalesce(n ->> 'id', n ->> 'sku', n ->> 'code'),
          lower(tg_op),
          case when tg_op = 'UPDATE' then to_jsonb(old) end,
          n,
          auth.uid());
  return null;
end $$;

create or replace function private.audit_log_readonly() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'HH86_AUDIT_READONLY';
end $$;

-- 4. Hồ sơ người dùng -----------------------------------------------------------

create or replace function private.profiles_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id <> old.id then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  -- Chủ không tự hạ vai trò hoặc tự khóa mình, để tránh mất quyền quản trị.
  if old.id = auth.uid() and (new.role <> old.role or not new.is_active) then
    raise exception 'HH86_CANNOT_DEMOTE_SELF';
  end if;
  return new;
end $$;

-- 5. Khách hàng: giới hạn cột theo vai trò ---------------------------------------

create or replace function private.customers_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    if r = 'sales' then
      -- Bán hàng thêm khách mới: khách thuộc về chính mình; các thông số tiền do chủ đặt.
      new.owner_id := auth.uid();
      new.surcharge_bp := null;
      new.pay_days := null;
      new.manual_cycle_days := null;
    end if;
    return new;
  end if;

  if new.code <> old.code then
    raise exception 'HH86_CODE_IMMUTABLE';
  end if;

  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['needs_invoice', 'invoice_name', 'tax_code']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  if r = 'sales' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['name', 'phone', 'other_contact', 'area', 'delivery_place', 'note']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  return new;
end $$;

-- 6. Sản phẩm: mã SKU cố định; đơn vị gốc khóa khi đã có đơn -----------------------

create or replace function private.products_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.sku <> old.sku then
    raise exception 'HH86_SKU_IMMUTABLE';
  end if;
  if new.base_unit <> old.base_unit
     and exists (select 1 from public.order_lines l where l.sku = old.sku) then
    raise exception 'HH86_UNIT_LOCKED';
  end if;
  return new;
end $$;

-- 7. Đơn hàng -------------------------------------------------------------------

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
    return new;
  end if;

  -- UPDATE
  -- Tiền luôn được tính lại từ dòng đơn, không ai gõ tay được.
  new.goods_total := coalesce((select sum(l.line_amount) from public.order_lines l where l.order_id = new.id), 0);

  if old.status in ('delivered', 'cancelled') then
    new.surcharge_total := old.surcharge_total;
    if not private.only_changed(to_jsonb(old), to_jsonb(new), array['note', 'grand_total']) then
      raise exception 'HH86_ORDER_LOCKED';
    end if;
    return new;
  end if;

  if new.customer_id <> old.customer_id then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Kế toán: chỉ được sửa tỉ lệ thu thêm của đơn.
  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['surcharge_bp', 'surcharge_source', 'goods_total', 'surcharge_total', 'grand_total']) then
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

-- Khi đơn chuyển sang Đã giao: đánh dấu dòng đã giao và tự sinh khoản phải thu.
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

    arisen := coalesce(new.delivery_on, current_date);
    insert into public.receivables
      (customer_id, source_kind, order_id, goods_amount, surcharge_amount, arisen_on, due_on)
    values
      (new.customer_id, 'order', new.id, new.goods_total, new.surcharge_total, arisen, arisen + pay_days);
  end if;
  return null;
end $$;

-- 8. Dòng đơn -------------------------------------------------------------------

create or replace function private.order_lines_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  ord_status text;
begin
  if tg_op = 'UPDATE' and new.order_id <> old.order_id then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  select o.status into ord_status from public.orders o where o.id = new.order_id;

  if ord_status not in ('draft', 'confirmed') then
    -- Đơn đã giao hoặc đã hủy: chỉ còn ghi nhận số lượng đã giao.
    if tg_op = 'INSERT' or not private.only_changed(to_jsonb(old), to_jsonb(new),
         array['qty_delivered', 'delivery_status']) then
      raise exception 'HH86_ORDER_LOCKED';
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' or new.sku <> old.sku then
    select p.base_unit into new.unit from public.products p where p.sku = new.sku;
  else
    new.unit := old.unit;
  end if;
  new.line_amount := round(new.qty_ordered * new.unit_price)::bigint;
  return new;
end $$;

-- Sau khi dòng đơn thay đổi: tính lại tiền của đơn.
create or replace function private.order_lines_after() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.orders o set goods_total = o.goods_total where o.id = new.order_id;
  return null;
end $$;

-- 9. Điều chỉnh đơn ---------------------------------------------------------------

create or replace function private.adjustments_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  r          text := private.effective_role();
  line_sku   text;
  line_price bigint;
  ord_status text;
  ord_bp     integer;
begin
  if tg_op = 'INSERT' then
    select l.sku, l.unit_price, o.status, o.surcharge_bp
      into line_sku, line_price, ord_status, ord_bp
      from public.order_lines l join public.orders o on o.id = l.order_id
     where l.id = new.order_line_id;

    if ord_status <> 'delivered' then
      raise exception 'HH86_ADJUST_ONLY_DELIVERED';
    end if;

    new.sku := coalesce(new.sku, line_sku);
    if new.unit_price is null then
      if new.sku <> line_sku then
        raise exception 'HH86_PRICE_REQUIRED';
      end if;
      new.unit_price := line_price;
    end if;

    if new.kind = 'price_change' then
      if new.goods_change is null then
        raise exception 'HH86_AMOUNT_REQUIRED';
      end if;
      new.qty_change := 0;
    else
      new.goods_change := round(new.qty_change * new.unit_price)::bigint;
    end if;
    new.surcharge_change := private.surcharge_of(new.goods_change, ord_bp);

    if r in ('owner', 'accountant', 'system') and new.status = 'approved' then
      new.approved_by := auth.uid();
      new.approved_at := now();
    else
      new.status := 'pending';
      new.approved_by := null;
      new.approved_at := null;
    end if;
    return new;
  end if;

  -- UPDATE: chỉ được duyệt hoặc từ chối một điều chỉnh đang chờ.
  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'approved_by', 'approved_at']) then
    raise exception 'HH86_ADJUSTMENT_LOCKED';
  end if;
  if r not in ('owner', 'accountant', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if new.status <> old.status then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;

-- 10. Công nợ ---------------------------------------------------------------------

create or replace function private.receivables_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if r = 'system' then
    return new;
  end if;
  if r = 'owner' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'reconcile_status', 'note', 'total_amount']) then
    return new;
  end if;
  if r = 'accountant' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'total_amount']) then
    return new;
  end if;
  raise exception 'HH86_FIELD_NOT_ALLOWED';
end $$;

-- Số dư từng khoản nợ: phải thu (gồm điều chỉnh đã duyệt) trừ đã phân bổ.
-- security_invoker: người xem chỉ thấy dòng mình được phép xem.
create view public.receivable_balances with (security_invoker = true) as
select
  r.id,
  r.customer_id,
  r.order_id,
  r.source_kind,
  r.arisen_on,
  r.due_on,
  r.promised_pay_on,
  r.reconcile_status,
  r.goods_amount + coalesce(a.goods, 0)                              as goods_due,
  r.surcharge_amount + coalesce(a.surcharge, 0)                      as surcharge_due,
  coalesce(p.goods, 0)                                               as goods_paid,
  coalesce(p.surcharge, 0)                                           as surcharge_paid,
  r.goods_amount + coalesce(a.goods, 0) - coalesce(p.goods, 0)       as goods_outstanding,
  r.surcharge_amount + coalesce(a.surcharge, 0) - coalesce(p.surcharge, 0) as surcharge_outstanding,
  r.total_amount + coalesce(a.goods, 0) + coalesce(a.surcharge, 0)
    - coalesce(p.goods, 0) - coalesce(p.surcharge, 0)                as total_outstanding
from public.receivables r
left join lateral (
  select sum(adj.goods_change) as goods, sum(adj.surcharge_change) as surcharge
    from public.order_adjustments adj
    join public.order_lines l on l.id = adj.order_line_id
   where l.order_id = r.order_id and adj.status = 'approved'
) a on true
left join lateral (
  select sum(pa.goods_part) as goods, sum(pa.surcharge_part) as surcharge
    from public.payment_allocations pa
   where pa.receivable_id = r.id
) p on true;

-- 11. Tiền thu -------------------------------------------------------------------

create or replace function private.payments_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    if r in ('owner', 'accountant', 'system') and new.status = 'confirmed' then
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
    else
      -- Bán hàng ghi tiền thu: luôn chờ xác nhận.
      new.status := 'pending';
      new.confirmed_by := null;
      new.confirmed_at := null;
    end if;
    return new;
  end if;

  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'confirmed_by', 'confirmed_at', 'note']) then
    raise exception 'HH86_PAYMENT_LOCKED';
  end if;
  if new.status <> old.status then
    new.confirmed_by := auth.uid();
    new.confirmed_at := now();
  end if;
  return new;
end $$;

-- Phân bổ một khoản thu đã xác nhận vào các khoản nợ cũ nhất trước.
-- Mỗi phần được chia theo tỉ lệ giữa tiền hàng và khoản thu thêm của khoản nợ đó;
-- phần lẻ do làm tròn tính vào tiền hàng. Tiền còn thừa để lại, chưa gắn vào khoản nợ nào.
create or replace function private.allocate_payment(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pay        record;
  remaining  bigint;
  b          record;
  x          bigint;
  s_part     bigint;
begin
  select * into pay from public.payments where id = pid for update;
  if pay.status <> 'confirmed' or pay.is_deposit then
    return;
  end if;

  remaining := pay.amount - coalesce(
    (select sum(pa.goods_part + pa.surcharge_part) from public.payment_allocations pa where pa.payment_id = pid), 0);

  for b in
    select rb.*, rv.created_at as rv_created
      from public.receivable_balances rb
      join public.receivables rv on rv.id = rb.id
     where rb.customer_id = pay.customer_id and rb.total_outstanding > 0
     order by rb.arisen_on, rv.created_at, rb.id
  loop
    exit when remaining <= 0;
    x := least(remaining, b.total_outstanding);
    s_part := floor(x::numeric * greatest(b.surcharge_outstanding, 0) / b.total_outstanding)::bigint;
    s_part := least(s_part, greatest(b.surcharge_outstanding, 0));
    insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part)
    values (pid, b.id, x - s_part, s_part);
    remaining := remaining - x;
  end loop;
end $$;

create or replace function private.payments_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
    perform private.allocate_payment(new.id);
  end if;
  return null;
end $$;

-- 12. Phân bổ: không vượt số tiền thu, không vượt số còn nợ; không sửa sau khi ghi. --

create or replace function private.allocations_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  pay   record;
  used  bigint;
  bal   record;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_ALLOCATION_LOCKED';
  end if;

  select * into pay from public.payments where id = new.payment_id;
  if pay.status <> 'confirmed' then
    raise exception 'HH86_PAYMENT_NOT_CONFIRMED';
  end if;

  select * into bal from public.receivable_balances where id = new.receivable_id;
  if bal.customer_id <> pay.customer_id then
    raise exception 'HH86_CUSTOMER_MISMATCH';
  end if;

  used := coalesce((select sum(pa.goods_part + pa.surcharge_part)
                      from public.payment_allocations pa where pa.payment_id = new.payment_id), 0);
  if used + new.goods_part + new.surcharge_part > pay.amount then
    raise exception 'HH86_OVER_ALLOCATED';
  end if;
  if new.goods_part > greatest(bal.goods_outstanding, 0)
     or new.surcharge_part > greatest(bal.surcharge_outstanding, 0) then
    raise exception 'HH86_OVER_ALLOCATED';
  end if;
  return new;
end $$;

-- 13. Gắn trigger vào bảng ---------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_adjustments', 'receivables',
    'payments', 'payment_allocations', 'backup_log'
  ] loop
    execute format('create trigger a_block_delete before delete on public.%I for each row execute function private.block_delete()', t);
    execute format('create trigger a_block_truncate before truncate on public.%I for each statement execute function private.block_delete()', t);
    execute format('create trigger b_stamp_created before insert or update on public.%I for each row execute function private.stamp_created()', t);
    execute format('create trigger z_audit after insert or update on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

create trigger a_readonly before update or delete on public.audit_log
  for each row execute function private.audit_log_readonly();
create trigger a_readonly_truncate before truncate on public.audit_log
  for each statement execute function private.audit_log_readonly();

create trigger c_guard before update on public.profiles
  for each row execute function private.profiles_guard();
create trigger c_guard before insert or update on public.customers
  for each row execute function private.customers_guard();
create trigger c_guard before update on public.products
  for each row execute function private.products_guard();
create trigger c_guard before insert or update on public.orders
  for each row execute function private.orders_before();
create trigger y_after after update on public.orders
  for each row execute function private.orders_after();
create trigger c_guard before insert or update on public.order_lines
  for each row execute function private.order_lines_before();
create trigger y_after after insert or update of sku, qty_ordered, unit_price on public.order_lines
  for each row execute function private.order_lines_after();
create trigger c_guard before insert or update on public.order_adjustments
  for each row execute function private.adjustments_before();
create trigger c_guard before update on public.receivables
  for each row execute function private.receivables_guard();
create trigger c_guard before insert or update on public.payments
  for each row execute function private.payments_before();
create trigger y_after after insert or update on public.payments
  for each row execute function private.payments_after();
create trigger c_guard before insert or update on public.payment_allocations
  for each row execute function private.allocations_before();
