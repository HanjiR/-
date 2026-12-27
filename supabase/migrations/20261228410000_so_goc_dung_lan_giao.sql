-- Điều chỉnh gắn với đúng lần giao đã xem (Codex soát 59e8932 lỗi 2, chủ DUYỆT sửa 27/12/2026; docs/plan.md).
-- Lỗi: tấm Trả hàng mở từ lần giao cũ; máy khác đưa đơn về rồi giao lại y hệt. Kg, tiền của dòng không đổi nên số gốc cũ vẫn khớp, và lần trả của lần giao trước
-- bị ghi vào lần giao mới (5 kg × 100.000, thu thêm 4,5%, trả 2 kg: nợ 522.500 thành 313.500). Trả, thiếu, nhầm, đổi giá, Sửa ghi sai đều vậy.
-- Nay app gửi kèm số đã xem (cột so_goc: giao, lich; xem private.dieu_chinh_khop). Máy chủ khóa các dòng của đơn rồi so; khác thì HH86_DU_LIEU_DA_DOI, không ghi gì, kể cả cước kèm.
-- Mã lần ghi vẫn kiểm TRƯỚC: gửi lại đúng req_id đã ghi thì nhận kết quả cũ, dù đơn đã khác. Không gửi so_goc (app cũ) thì ghi như trước.
alter table public.order_adjustments add column so_goc jsonb;
comment on column public.order_adjustments.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';

-- Chép nguyên hàm của 20261227100000, chỉ thêm phần so_goc.
create or replace function private.adjustments_base_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  oid   uuid;
  hit   boolean := false;
  cur_q numeric;
  cur_g bigint;
  p     jsonb := new.so_goc;
begin
  new.so_goc := null;
  if new.kind = 'return' then
    if p is null and new.base_qty is null and new.base_goods is null then return new; end if;
  elsif p is null and (new.req_id is null or new.kind not in ('entry_fix', 'short', 'wrong_item', 'price_change')) then return new; end if;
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
  if p is not null then
    perform private.dieu_chinh_khop(oid, p, new.req_id);
  end if;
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

-- Thêm tham số ở cuối, mặc định trống: app cũ gọi như trước. Phải bỏ bản cũ (hai bản cùng tên thì lệnh gọi của app cũ thành mơ hồ). Nội dung chép nguyên từ 20261227100000.
drop function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint);
create function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                         p_status text, p_ship jsonb, p_base_qty numeric default null, p_base_goods bigint default null,
                                         p_so_goc jsonb default null)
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
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status, base_qty, base_goods, so_goc)
  values (p_id, p_line, 'return', -abs(p_qty), p_reason, p_code, coalesce(p_status, 'pending'), p_base_qty, p_base_goods, p_so_goc)
  returning status into st;
  if p_ship is not null then
    select l.order_id into oid from public.order_lines l where l.id = p_line;
    insert into public.return_shippings (order_id, adjustment_id, payer_case, amount, method, note)
    values (oid, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;
revoke all on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint, jsonb) from public, anon;
grant execute on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint, jsonb) to authenticated;

-- Cùng gốc lỗi: tấm Hủy việc giao mở từ lần giao cũ thì hủy nhầm lần giao mới. Số gốc của đơn nhận thêm khóa giao. Chép nguyên hàm của 20261227100000, chỉ thêm khóa này.
create or replace function private.don_khop(p_order uuid, p jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('giao', 'tong', 'chiet_khau', 'cuoc', 'ngay', 'ly_do_ngay', 'trang_thai', 'dong', 'gia_von'))
     or (p ? 'dong' and jsonb_typeof(p -> 'dong') <> 'array') or (p ? 'gia_von' and jsonb_typeof(p -> 'gia_von') <> 'object') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  select * into o from public.orders x where x.id = p_order;
  if (p ? 'giao' and (p ->> 'giao')::timestamptz is distinct from o.delivered_at)
     or (p ? 'tong' and (p ->> 'tong')::bigint is distinct from o.grand_total)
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
