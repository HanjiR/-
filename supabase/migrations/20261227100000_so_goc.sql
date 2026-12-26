-- So số gốc ở máy chủ trước khi ghi đè (chủ DUYỆT 27/12/2026, đợt sửa A1–C6 trong docs/plan.md).
-- Gốc lỗi: hai máy cùng mở một đơn; máy này lưu sau, đè số máy kia vừa ghi mà không ai biết.
-- Nay: app gửi kèm số NGƯỜI DÙNG ĐÃ THẤY trong cột so_goc. Máy chủ khóa đơn, so với số đang có. Khác thì từ chối cả lệnh (HH86_DU_LIEU_DA_DOI), không ghi gì.
-- so_goc chỉ dùng để so: chốt a0_so_goc trả cột về trống trước khi ghi, nên bảng, nhật ký và bản sao lưu không bao giờ có giá trị ở cột này.
-- Không gửi so_goc (app cũ) thì ghi như trước. Không đổi công thức tiền, không đổi quyền, không sửa dữ liệu đang có.
--
-- Đơn (orders, order_lines, order_line_costs, delivery_reversals): một đối tượng, chỉ so các khóa có gửi:
--   tong         tiền của đơn (grand_total)          chiet_khau   chiết khấu            cuoc        cước giao (shipping_cost)
--   ngay         ngày giao (delivery_on)             ly_do_ngay   lý do đổi ngày giao   trang_thai  trạng thái đơn
--   dong         đủ mọi dòng còn trong đơn: [{"id", "sku", "qty", "goods"}]; qty, goods gồm cả điều chỉnh đã duyệt và đang chờ duyệt, cùng cách tính với
--                base_qty, base_goods của order_adjustments (20261220200000)
--   gia_von      đủ mọi dòng còn trong đơn: {"mã dòng": giá vốn đang dùng của dòng (không kể giá vốn ghi cho điều chỉnh) hoặc null}; chỉ chủ gửi được
-- Đối chiếu nợ (balance_checks): {"no": số nợ đang hiện}.
alter table public.orders add column so_goc jsonb;
alter table public.order_lines add column so_goc jsonb;
alter table public.order_line_costs add column so_goc jsonb;
alter table public.delivery_reversals add column so_goc jsonb;
alter table public.balance_checks add column so_goc jsonb;
comment on column public.orders.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.order_lines.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.order_line_costs.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.delivery_reversals.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.balance_checks.so_goc is 'Số nợ người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';

-- So một đơn với số đã thấy. Nơi gọi đã khóa dòng đơn hàng (orders), nên hai lần ghi có gửi số gốc trên cùng một đơn luôn lần lượt.
create or replace function private.don_khop(p_order uuid, p jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('tong', 'chiet_khau', 'cuoc', 'ngay', 'ly_do_ngay', 'trang_thai', 'dong', 'gia_von'))
     or (p ? 'dong' and jsonb_typeof(p -> 'dong') <> 'array') or (p ? 'gia_von' and jsonb_typeof(p -> 'gia_von') <> 'object') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  select * into o from public.orders x where x.id = p_order;
  if (p ? 'tong' and (p ->> 'tong')::bigint is distinct from o.grand_total)
     or (p ? 'chiet_khau' and (p ->> 'chiet_khau')::bigint is distinct from o.discount_total)
     or (p ? 'cuoc' and (p ->> 'cuoc')::bigint is distinct from o.shipping_cost)
     or (p ? 'ngay' and (p ->> 'ngay')::date is distinct from o.delivery_on)
     or (p ? 'ly_do_ngay' and coalesce(p ->> 'ly_do_ngay', '') <> coalesce(o.delivery_date_reason, ''))
     or (p ? 'trang_thai' and p ->> 'trang_thai' is distinct from o.status) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'dong' and exists (
       select 1 from (select l.id, l.sku, l.qty_ordered + coalesce(a.q, 0) as qty, l.line_amount + coalesce(a.g, 0) as goods
                        from public.order_lines l
                        left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                                            where x.order_line_id = l.id and x.status in ('approved', 'pending')) a on true
                       where l.order_id = p_order and l.removed_at is null) l
         full join (select (e ->> 'id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'goods')::numeric as goods
                      from jsonb_array_elements(p -> 'dong') e) e on e.id = l.id
        where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty is distinct from e.qty or l.goods is distinct from e.goods) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'gia_von' then
    -- Giá vốn chỉ chủ thấy: người khác không dò được bằng cách gửi số đoán.
    if not private.has_role('owner') then
      raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
    end if;
    if exists (select 1 from (select l.id, (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as gia
                                from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                 full join (select g.key::uuid as id, (g.value #>> '{}')::bigint as gia from jsonb_each(p -> 'gia_von') g) e on e.id = l.id
                where l.id is null or e.id is null or l.gia is distinct from e.gia) then
      raise exception 'HH86_DU_LIEU_DA_DOI';
    end if;
  end if;
end $$;

-- Chốt chạy trước mọi chốt khác của bảng, và trước bước kiểm quyền thêm dòng (RLS): tự kiểm đúng quy tắc thêm dòng rồi mới so, để người không có quyền
-- chỉ nhận lỗi quyền, không biết số đúng hay sai. Lệnh sửa thì RLS đã lọc dòng từ trước.
create or replace function private.so_goc_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare oid uuid; p jsonb := new.so_goc; duoc boolean := true;
begin
  new.so_goc := null;
  if tg_table_name = 'orders' then
    if tg_op = 'INSERT' then return new; end if;   -- đơn mới chưa có số gốc nào
    oid := old.id;
  elsif tg_table_name = 'order_lines' then
    oid := case when tg_op = 'UPDATE' then old.order_id else new.order_id end;
    duoc := private.has_role('owner') or (private.has_role('sales') and private.can_see_order(oid));
  elsif tg_table_name = 'order_line_costs' then
    select l.order_id into oid from public.order_lines l where l.id = new.order_line_id;
    duoc := private.has_role('owner');
  else
    oid := new.order_id;
    duoc := private.has_role('owner') or (private.has_role('sales') and private.can_see_order(oid));
  end if;
  if not coalesce(duoc, false) then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  perform 1 from public.orders o where o.id = oid for update;
  -- Hủy giao thì số điều chỉnh cũng nằm trong tổng; điều chỉnh khóa dòng hàng. Giá vốn: app cũ ghi giá vốn chỉ chạm dòng hàng.
  if tg_table_name in ('order_line_costs', 'delivery_reversals') then
    perform private.lock_order_lines(oid);
  end if;
  perform private.don_khop(oid, p);
  return new;
end $$;
create trigger a0_so_goc before insert or update on public.orders for each row when (new.so_goc is not null) execute function private.so_goc_check();
create trigger a0_so_goc before insert or update on public.order_lines for each row when (new.so_goc is not null) execute function private.so_goc_check();
create trigger a0_so_goc before insert or update on public.order_line_costs for each row when (new.so_goc is not null) execute function private.so_goc_check();
create trigger a0_so_goc before insert or update on public.delivery_reversals for each row when (new.so_goc is not null) execute function private.so_goc_check();

-- Đối chiếu nợ: chạy SAU chốt c_guard, so với đúng số nợ c_guard vừa tính (balance_app).
create or replace function private.balance_so_goc() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p jsonb := new.so_goc;
begin
  new.so_goc := null;
  if not (private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_customer(new.customer_id))) then
    raise exception 'new row violates row-level security policy for table "balance_checks"' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or not p ? 'no' then
    raise exception 'HH86_BAD_INPUT';
  end if;
  if (p ->> 'no')::numeric is distinct from new.balance_app then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  return new;
end $$;
create trigger d_so_goc before insert on public.balance_checks for each row when (new.so_goc is not null) execute function private.balance_so_goc();

revoke all on function private.don_khop(uuid, jsonb), private.so_goc_check(), private.balance_so_goc() from public, anon, authenticated;

-- Trả hàng: nay so số gốc như Giao thiếu, khi app có gửi. Chép nguyên hàm của 20261222900000, chỉ thêm loại 'return' (không có req_id: hàm hh86_ghi_tra_hang
-- tự giữ mã lần ghi). App cũ không gửi số gốc khi trả hàng thì bỏ qua như trước.
create or replace function private.adjustments_base_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  oid   uuid;
  hit   boolean := false;
  cur_q numeric;
  cur_g bigint;
begin
  if new.kind = 'return' then
    if new.base_qty is null and new.base_goods is null then return new; end if;
  elsif new.req_id is null or new.kind not in ('entry_fix', 'short', 'wrong_item', 'price_change') then return new; end if;
  if not (private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_line(new.order_line_id))) then
    raise exception 'new row violates row-level security policy for table "order_adjustments"' using errcode = '42501';
  end if;
  if new.req_id is not null then
    perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
    -- Bản ghi đầu của một lần gửi đánh dấu mã trong giao dịch; các bản ghi sau của cùng lần gửi không bị coi là "đã có".
    if coalesce(current_setting('hh86.adj_req', true), '') <> new.req_id::text then
      if exists (select 1 from public.order_adjustments x where x.req_id = new.req_id) then
        select true into hit from public.order_adjustments x
         where x.req_id = new.req_id and x.order_line_id = new.order_line_id and x.kind = new.kind and x.qty_change = new.qty_change
           and (new.sku is null or x.sku = new.sku) and (new.unit_price is null or x.unit_price = new.unit_price)
           and (new.goods_change is null or x.goods_change = new.goods_change) and private.same_text(x.reason, new.reason)
           and x.nguon is not distinct from new.nguon
         limit 1;
        if coalesce(hit, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
        raise exception 'HH86_REQ_ID_CONFLICT';
      end if;
      perform set_config('hh86.adj_req', new.req_id::text, true);
    end if;
  end if;
  if new.base_qty is null or new.base_goods is null then raise exception 'HH86_BAD_INPUT'; end if;
  select l.order_id into oid from public.order_lines l where l.id = new.order_line_id;
  if oid is null then raise exception 'HH86_BAD_INPUT'; end if;
  perform private.lock_order_lines(oid);
  select l.qty_ordered + coalesce(a.q, 0), l.line_amount + coalesce(a.g, 0) into cur_q, cur_g
    from public.order_lines l
    left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                        where x.order_line_id = l.id and x.status in ('approved', 'pending')
                          and (new.req_id is null or x.req_id is distinct from new.req_id)) a on true
   where l.id = new.order_line_id;
  if cur_q <> new.base_qty or cur_g <> new.base_goods then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  return new;
end $$;

-- Hai hàm dưới thêm tham số số gốc ở cuối, mặc định trống: app cũ gọi như trước. Phải bỏ bản cũ rồi tạo lại (để hai bản cùng tên thì lệnh gọi của app cũ thành
-- mơ hồ). Nội dung hàm chép nguyên từ 20261219300000 và 20261218400000, chỉ thêm phần chuyển số gốc cho chốt so.
drop function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb);
create function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                         p_status text, p_ship jsonb, p_base_qty numeric default null, p_base_goods bigint default null)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  a   public.order_adjustments;
  st  text;
  oid uuid;
begin
  -- Codex 70a3fe3 lỗi 8: số lượng chuẩn hóa về 3 chữ số thập phân (như cột numeric(12, 3)) TRƯỚC khi so với lần ghi trước và khi ghi.
  p_qty := round(p_qty, 3);
  -- Hai lần gửi cùng mã cùng lúc: lần sau chờ lần trước xong rồi mới kiểm mã (thấy dòng đã có, trả kết quả cũ).
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_id::text));
  select * into a from public.order_adjustments x where x.id = p_id;
  if found then
    if a.order_line_id is distinct from p_line or a.kind <> 'return' or a.qty_change <> -abs(p_qty)
       or a.reason is distinct from p_reason or a.reason_code is distinct from p_code
       or not private.same_ship(p_ship, p_id, null) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', a.status, 'repeat', true);
  end if;
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status, base_qty, base_goods)
  values (p_id, p_line, 'return', -abs(p_qty), p_reason, p_code, coalesce(p_status, 'pending'), p_base_qty, p_base_goods)
  returning status into st;
  if p_ship is not null then
    select l.order_id into oid from public.order_lines l where l.id = p_line;
    insert into public.return_shippings (order_id, adjustment_id, payer_case, amount, method, note)
    values (oid, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;

drop function public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb);
create function public.hh86_ghi_huy_giao(p_id uuid, p_order uuid, p_kind text, p_reason text, p_code text,
                                         p_cancel_kind text, p_status text, p_ship jsonb, p_so_goc jsonb default null)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  d   public.delivery_reversals;
  st  text;
  cid uuid;
begin
  -- Hai lần gửi cùng mã cùng lúc: lần sau chờ lần trước xong rồi mới kiểm mã (thấy dòng đã có, trả kết quả cũ).
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_id::text));
  select * into d from public.delivery_reversals x where x.id = p_id;
  if found then
    if d.order_id is distinct from p_order or d.kind is distinct from p_kind
       or d.reason is distinct from p_reason or d.reason_code is distinct from p_code
       or d.cancel_kind is distinct from (case when p_kind = 'cancel_order' then p_cancel_kind end)
       or not private.same_ship(p_ship, null, p_id) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', d.status, 'repeat', true);
  end if;
  select o.customer_id into cid from public.orders o where o.id = p_order;
  insert into public.delivery_reversals (id, order_id, customer_id, kind, reason, reason_code, cancel_kind, status, so_goc)
  values (p_id, p_order, cid, p_kind, p_reason, p_code, case when p_kind = 'cancel_order' then p_cancel_kind end, coalesce(p_status, 'pending'), p_so_goc)
  returning status into st;
  if p_ship is not null then
    insert into public.return_shippings (order_id, reversal_id, payer_case, amount, method, note)
    values (p_order, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;
revoke all on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint),
  public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint),
  public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb, jsonb) to authenticated;
