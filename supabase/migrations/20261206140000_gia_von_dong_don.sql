-- HH86 Food — Giá vốn theo dòng đơn, giá vốn riêng theo khách, chi phí phát sinh, duyệt lãi (chủ duyệt 06/12/2026).
-- Điểm lưu trước khi làm: commit c44eb46. Xem docs/plan.md (06/12/2026).
-- Thêm:
--   1. Bảng public.order_line_costs ("giá vốn của dòng đơn"). Chỉ chủ xem và ghi. Không sửa, không xóa:
--      mỗi lần đổi là một dòng mới, dòng mới nhất (id lớn nhất) cho đúng sản phẩm của dòng đơn là giá vốn đang dùng.
--      Khi có dòng đơn mới (ai ghi cũng vậy), máy chủ tự chép giá vốn vào: giá vốn riêng của khách cho sản phẩm đó
--      nếu chủ đã chỉnh trước đây (nguồn 'customer'), nếu không thì giá vốn sản phẩm đang dùng (nguồn 'product').
--      Chủ chỉnh: nguồn 'owner'; gõ lại đúng giá vốn sản phẩm: nguồn 'product' (thôi nhớ giá vốn riêng của khách).
--      Đơn đã giao: lần chỉnh là "điều chỉnh" (kind = 'adjustment'), bắt buộc ghi lý do.
--   2. Bảng public.order_expenses ("chi phí phát sinh của đơn"): xốp đóng hàng, đá, túi/hộp, tem/nhãn, khác.
--      Chỉ chủ xem và ghi. Không sửa, không xóa; ghi sai thì thêm dòng điều chỉnh (số âm, bắt buộc ghi chú).
--   3. Cột orders.profit_approved_at / profit_approved_by: chủ đã duyệt lãi của đơn. Đơn chủ tự ghi coi như đã duyệt.
--      Đơn do người khác ghi nằm trong Chờ duyệt của chủ đến khi chủ duyệt (không chặn giao hàng).
--      Người khác sửa dòng đơn hoặc chiết khấu sau khi đã duyệt thì đơn quay lại Chờ duyệt.
--   4. Cột settings.min_margin_per_kg: lãi tối thiểu mỗi kg (đồng) để app cảnh báo màu vàng (không chặn). Mặc định 60.000
--      theo mức chủ nêu (60.000–70.000 đ/kg).
--   5. Bỏ quyền xem giá vốn sản phẩm của kế toán: chỉ chủ xem giá vốn.
--   6. Sao lưu: thêm 2 bảng mới (23 bảng).
-- Giá vốn gốc của sản phẩm (product_costs) không bị đổi. Không xóa gì. Tiền là số nguyên, đơn vị đồng.

-- 1. Giá vốn của dòng đơn ------------------------------------------------------------------------------------
create table public.order_line_costs (
  id             bigint generated always as identity primary key,
  order_line_id  uuid not null references public.order_lines (id),
  sku            text not null references public.products (sku),
  unit_cost      bigint not null check (unit_cost >= 0),
  source         text not null check (source in ('product', 'customer', 'owner')),
  kind           text not null default 'initial' check (kind in ('initial', 'change', 'adjustment')),
  note           text check (length(note) <= 500),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid()
);
comment on table public.order_line_costs is
  'Giá vốn của từng dòng đơn (đồng mỗi kg hoặc mỗi cái). Chỉ chủ xem và ghi. Không sửa, không xóa; dòng mới nhất cho đúng sản phẩm là giá vốn đang dùng.';
comment on column public.order_line_costs.sku is 'Sản phẩm của dòng đơn lúc ghi giá vốn (máy chủ tự điền).';
comment on column public.order_line_costs.source is 'product: giá vốn sản phẩm; customer: giá vốn riêng của khách (chép từ lần chủ chỉnh gần nhất); owner: chủ chỉnh.';
comment on column public.order_line_costs.kind is 'initial: máy chủ tự chép khi có dòng đơn; change: chủ chỉnh khi đơn chưa giao; adjustment: chủ chỉnh khi đơn đã giao (bắt buộc lý do).';
comment on column public.order_line_costs.note is 'Ghi chú nguyên liệu, hoặc lý do điều chỉnh khi đơn đã giao.';
create index order_line_costs_line_idx on public.order_line_costs (order_line_id, id desc);
create index order_line_costs_sku_idx on public.order_line_costs (sku, id desc);
create index order_line_costs_created_by_idx on public.order_line_costs (created_by);

-- Giá vốn sản phẩm đang dùng hôm nay (giờ Việt Nam): ngày áp dụng gần nhất, rồi dòng ghi sau cùng.
create or replace function private.current_cost(p_sku text) returns bigint
language sql stable security definer set search_path = '' as $$
  select pc.cost from public.product_costs pc
   where pc.sku = p_sku and pc.effective_from <= (now() at time zone 'Asia/Ho_Chi_Minh')::date
   order by pc.effective_from desc, pc.id desc limit 1
$$;

-- Giá vốn riêng của khách cho một sản phẩm: lần ghi giá vốn gần nhất trên các đơn của khách đó (bỏ đơn nháp, đơn hủy,
-- dòng đã bỏ). Nếu lần gần nhất là giá vốn sản phẩm (chủ gõ lại giá mặc định) thì thôi nhớ: trả về không có.
create or replace function private.remembered_cost(p_customer uuid, p_sku text, out unit_cost bigint, out note text)
language sql stable security definer set search_path = '' as $$
  select x.unit_cost, x.note from (
    select c.unit_cost, c.note, c.source
      from public.order_line_costs c
      join public.order_lines l on l.id = c.order_line_id
      join public.orders o on o.id = l.order_id
     where o.customer_id = p_customer and c.sku = p_sku and l.sku = p_sku
       and l.removed_at is null and o.status in ('confirmed', 'delivered')
     order by c.id desc limit 1) x
   where x.source in ('owner', 'customer')
$$;

-- Máy chủ tự chép giá vốn khi có dòng đơn mới hoặc dòng đổi sản phẩm.
create or replace function private.order_lines_auto_cost() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cid  uuid;
  m    record;
  pc   bigint;
begin
  if tg_op = 'UPDATE' and new.sku = old.sku then
    return null;
  end if;
  select o.customer_id into cid from public.orders o where o.id = new.order_id;
  select * into m from private.remembered_cost(cid, new.sku);
  if m.unit_cost is not null then
    insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, note)
    values (new.id, new.sku, m.unit_cost, 'customer', 'initial', m.note);
    return null;
  end if;
  pc := private.current_cost(new.sku);
  if pc is not null then
    insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind)
    values (new.id, new.sku, pc, 'product', 'initial');
  end if;
  -- Sản phẩm chưa có giá vốn: không ghi gì, app cảnh báo "chưa có giá vốn" thay vì hiện lãi sai.
  return null;
end $$;

create trigger y_auto_cost after insert or update of sku on public.order_lines
  for each row execute function private.order_lines_auto_cost();

create or replace function private.order_line_costs_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  ln  record;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_COST_LOCKED' using hint = 'Không sửa giá vốn đã ghi. Đổi giá vốn thì ghi thêm lần mới.';
  end if;
  select l.sku, l.removed_at, o.status into ln
    from public.order_lines l join public.orders o on o.id = l.order_id where l.id = new.order_line_id;
  new.sku := ln.sku;
  new.note := nullif(btrim(new.note), '');
  -- Máy chủ tự chép (trong hàm của hệ thống) hoặc quản trị cơ sở dữ liệu: giữ nguyên nguồn và loại đã ghi.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  -- Chủ ghi từ app.
  if ln.removed_at is not null then
    raise exception 'HH86_LINE_REMOVED';
  end if;
  if ln.status = 'cancelled' then
    raise exception 'HH86_ORDER_LOCKED';
  end if;
  if ln.status = 'delivered' then
    if new.note is null then
      raise exception 'HH86_NOTE_REQUIRED' using hint = 'Đơn đã giao: chỉnh giá vốn phải ghi lý do.';
    end if;
    new.kind := 'adjustment';
  else
    new.kind := 'change';
  end if;
  new.source := case when new.unit_cost = private.current_cost(new.sku) then 'product' else 'owner' end;
  return new;
end $$;

create trigger a_block_delete before delete on public.order_line_costs
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.order_line_costs
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.order_line_costs
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.order_line_costs
  for each row execute function private.order_line_costs_guard();
create trigger z_audit after insert or update on public.order_line_costs
  for each row execute function private.audit();

alter table public.order_line_costs enable row level security;
grant select, insert on public.order_line_costs to authenticated;
create policy order_line_costs_select on public.order_line_costs for select to authenticated
  using (private.has_role('owner'));
create policy order_line_costs_insert on public.order_line_costs for insert to authenticated
  with check (private.has_role('owner'));

-- 2. Chi phí phát sinh của đơn ---------------------------------------------------------------------------------
create table public.order_expenses (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders (id),
  kind        text not null check (kind in ('foam', 'ice', 'bag', 'label', 'other')),
  amount      bigint not null check (amount <> 0),
  note        text check (length(note) <= 500),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  check (amount > 0 or length(btrim(coalesce(note, ''))) > 0),
  check (kind <> 'other' or length(btrim(coalesce(note, ''))) > 0)
);
comment on table public.order_expenses is
  'Chi phí phát sinh gắn với một đơn (xốp đóng hàng, đá, túi/hộp, tem/nhãn, khác). Chỉ chủ xem và ghi. Không sửa, không xóa; ghi sai thì thêm dòng số âm có ghi chú.';
comment on column public.order_expenses.kind is 'foam: xốp đóng hàng; ice: đá; bag: túi/hộp; label: tem/nhãn; other: khác (bắt buộc ghi chú).';
comment on column public.order_expenses.amount is 'Số tiền (đồng). Số âm là dòng điều chỉnh khoản ghi sai, bắt buộc ghi chú.';
create index order_expenses_order_idx on public.order_expenses (order_id);
create index order_expenses_created_by_idx on public.order_expenses (created_by);

create or replace function private.order_expenses_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  st     text;
  total  bigint;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_EXPENSE_LOCKED' using hint = 'Không sửa chi phí đã ghi. Ghi sai thì thêm dòng điều chỉnh.';
  end if;
  new.note := nullif(btrim(new.note), '');
  select o.status into st from public.orders o where o.id = new.order_id;
  if st = 'cancelled' then
    raise exception 'HH86_ORDER_LOCKED';
  end if;
  -- Dòng điều chỉnh không được làm tổng chi phí của loại đó trong đơn thành số âm.
  select coalesce(sum(e.amount), 0) into total from public.order_expenses e
   where e.order_id = new.order_id and e.kind = new.kind;
  if total + new.amount < 0 then
    raise exception 'HH86_EXPENSE_NEGATIVE';
  end if;
  return new;
end $$;

create trigger a_block_delete before delete on public.order_expenses
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.order_expenses
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.order_expenses
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.order_expenses
  for each row execute function private.order_expenses_guard();
create trigger z_audit after insert or update on public.order_expenses
  for each row execute function private.audit();

alter table public.order_expenses enable row level security;
grant select, insert on public.order_expenses to authenticated;
create policy order_expenses_select on public.order_expenses for select to authenticated
  using (private.has_role('owner'));
create policy order_expenses_insert on public.order_expenses for insert to authenticated
  with check (private.has_role('owner'));

-- 3. Duyệt lãi của đơn ----------------------------------------------------------------------------------------
alter table public.orders
  add column profit_approved_at timestamptz,
  add column profit_approved_by uuid references public.profiles (id);
comment on column public.orders.profit_approved_at is 'Lúc chủ duyệt lãi của đơn. Trống = còn trong Chờ duyệt của chủ. Không chặn giao hàng.';
comment on column public.orders.profit_approved_by is 'Chủ duyệt lãi. Hệ thống tự ghi.';
create index orders_profit_approved_by_idx on public.orders (profit_approved_by);

-- Quy tắc đơn hàng: như file 20261206100000; chỉ thêm 2 cột duyệt lãi vào danh sách được đổi
-- (đơn đã giao hoặc đã hủy vẫn duyệt lãi được; kế toán không tự đổi được vì bộ kiểm tra duyệt lãi bên dưới chặn).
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
         array['note', 'grand_total', 'shipping_cost', 'delivered_at', 'delivered_by',
               'profit_approved_at', 'profit_approved_by']) then
      raise exception 'HH86_ORDER_LOCKED';
    end if;
    return new;
  end if;

  if new.customer_id <> old.customer_id then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  -- Kế toán: chỉ được sửa tỉ lệ thu thêm của đơn (không đổi chiết khấu).
  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['surcharge_bp', 'surcharge_source', 'goods_total', 'surcharge_total', 'grand_total', 'shipping_cost',
             'profit_approved_at', 'profit_approved_by']) then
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

-- Duyệt lãi: chỉ chủ duyệt; máy chủ ghi giờ và người duyệt. Người khác đổi chiết khấu thì đơn quay lại Chờ duyệt.
create or replace function private.orders_profit_check() returns trigger
language plpgsql set search_path = '' as $$
declare
  r       text := private.effective_role();
  client  boolean := current_user in ('anon', 'authenticated');
begin
  if tg_op = 'INSERT' then
    if client and r = 'owner' then
      new.profit_approved_at := now();
      new.profit_approved_by := auth.uid();
    elsif client then
      new.profit_approved_at := null;
      new.profit_approved_by := null;
    end if;
    return new;
  end if;
  -- Hệ thống tự bỏ duyệt (khi người khác sửa dòng đơn) hoặc quản trị cơ sở dữ liệu: giữ như đã ghi.
  if not client then
    return new;
  end if;
  if new.profit_approved_at is distinct from old.profit_approved_at
     or new.profit_approved_by is distinct from old.profit_approved_by then
    if r <> 'owner' then
      raise exception 'HH86_OWNER_APPROVAL_REQUIRED';
    end if;
    if new.profit_approved_at is not null then
      new.profit_approved_at := now();
      new.profit_approved_by := auth.uid();
    else
      new.profit_approved_by := null;
    end if;
  elsif new.discount_total <> old.discount_total and r <> 'owner' then
    new.profit_approved_at := null;
    new.profit_approved_by := null;
  end if;
  return new;
end $$;

create trigger e_profit_check before insert or update on public.orders
  for each row execute function private.orders_profit_check();

-- Người khác (không phải chủ) thêm, sửa, bỏ dòng đơn: đơn quay lại Chờ duyệt lãi.
create or replace function private.order_lines_profit_reset() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Trong hàm này current_user là chủ sở hữu hàm, nên effective_role() trả về vai trò thật của người đang đăng nhập
  -- (hoặc 'system' khi không có ai đăng nhập).
  if private.effective_role() in ('owner', 'system') then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.sku = old.sku and new.qty_ordered = old.qty_ordered
     and new.unit_price = old.unit_price and new.removed_at is not distinct from old.removed_at then
    return null;
  end if;
  update public.orders o set profit_approved_at = null, profit_approved_by = null
   where o.id = new.order_id and o.profit_approved_at is not null;
  return null;
end $$;

create trigger y_profit_reset after insert or update of sku, qty_ordered, unit_price, removed_at on public.order_lines
  for each row execute function private.order_lines_profit_reset();

-- 4. Lãi tối thiểu mỗi kg (cảnh báo, không chặn) ------------------------------------------------------------
alter table public.settings
  add column min_margin_per_kg bigint not null default 60000 check (min_margin_per_kg >= 0);
comment on column public.settings.min_margin_per_kg is 'Lãi tối thiểu mỗi kg (đồng). Dòng đơn lãi thấp hơn thì app cảnh báo màu vàng cho chủ, không chặn.';

-- 5. Chỉ chủ xem giá vốn sản phẩm (bỏ quyền xem của kế toán) -----------------------------------------------
drop policy product_costs_select on public.product_costs;
create policy product_costs_select on public.product_costs for select to authenticated
  using (private.has_role('owner'));

revoke all on function private.current_cost(text) from public;
-- Bộ kiểm tra giá vốn dòng đơn (chạy bằng quyền người ghi, chỉ chủ ghi được) cần gọi hàm này. Lược đồ private không mở ra ngoài app.
grant execute on function private.current_cost(text) to authenticated;
revoke all on function private.remembered_cost(uuid, text) from public;
revoke all on function private.order_lines_auto_cost() from public;
revoke all on function private.order_line_costs_guard() from public;
revoke all on function private.order_expenses_guard() from public;
revoke all on function private.orders_profit_check() from public;
revoke all on function private.order_lines_profit_reset() from public;

-- 6. Sao lưu: 23 bảng ------------------------------------------------------------------------------------------
-- Hàm chạy bằng quyền hệ thống (security definer), nên đọc được cả 2 bảng chỉ chủ xem.
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'receivables', 'payments', 'deposit_uses', 'payment_allocations', 'contacts', 'balance_checks', 'cash_checks',
    'backup_log', 'audit_log'];
  parts text[] := '{}';
  fparts text[] := '{}';
  cnt bigint; hash text;
begin
  foreach t in array names loop
    execute format('select coalesce(json_agg(x order by x::text), ''[]''::json)::text from public.%I x', t) into raw;
    parts := parts || (to_json(t)::text || ':' || to_json(raw)::text);
    execute format('select count(*), md5(coalesce(string_agg(x::text, ''|'' order by x::text collate "C"), '''')) from public.%I x', t)
      into cnt, hash;
    fparts := fparts || json_build_object('bang', t, 'so_dong', cnt, 'ma_bam', hash)::text;
  end loop;
  return json_build_object(
    'auth_user_ids', (select coalesce(json_agg(id order by id), '[]'::json) from auth.users),
    'tables', ('{' || array_to_string(parts, ',') || '}')::json,
    'fingerprint', ('[' || array_to_string(fparts, ',') || ']')::json,
    'totals', public.hh86_so_tong(),
    'exported_at', now());
end $$;

revoke execute on function public.hh86_sao_luu_xuat() from public, anon, authenticated;
grant execute on function public.hh86_sao_luu_xuat() to service_role;
