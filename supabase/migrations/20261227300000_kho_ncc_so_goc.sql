-- Kho và NCC: so số người dùng đã thấy trước khi ghi đè giá; giao thẳng không bỏ sót dòng (chủ DUYỆT 27/12/2026, mục A3, B1, B2 trong docs/plan.md).
-- Ba hàm dưới chép nguyên từ 20261222800000, 20261222900000, 20261222950000, chỉ thêm phần nêu ở từng mục. Không đổi công thức, không đổi quyền.

-- 1. Giá lô: p_seen {"gia": giá đang hiện hoặc null}. Máy khác vừa đổi giá thì từ chối (HH86_STOCK_COST_CHANGED kèm giá mới), không đè.
drop function public.hh86_kho_sua_gia_lo(uuid, uuid, bigint, text);
create function public.hh86_kho_sua_gia_lo(p_op uuid, p_lot uuid, p_cost bigint, p_note text default null, p_seen jsonb default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('gia', p_lot::text, p_cost::text, p_note); l public.stock_lots; cu bigint;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  select * into l from public.stock_lots x where x.id = p_lot;
  if not found then
    raise exception 'HH86_STOCK_LOT';
  end if;
  perform private.stock_lock(l.sku);
  if p_cost is null or p_cost < 0 then
    raise exception 'HH86_STOCK_COST';
  end if;
  select c.unit_cost into cu from public.stock_lot_costs c where c.lot_id = p_lot order by c.id desc limit 1;
  if p_seen is not null and (p_seen ->> 'gia')::bigint is distinct from cu then
    raise exception 'HH86_STOCK_COST_CHANGED' using detail = json_build_object('gia', cu)::text;
  end if;
  -- Lô chưa có giá thì ghi lần đầu không cần lý do; đổi giá đã có thì phải có.
  insert into public.stock_lot_costs (lot_id, unit_cost, note, op_id, op_hash)
  values (p_lot, p_cost, private.stock_text(p_note, 500,
            case when exists (select 1 from public.stock_lot_costs c where c.lot_id = p_lot) then 'HH86_STOCK_REASON' end), p_op, h);
  return private.stock_result(p_op, false);
end $$;

-- 2. Giá hàng xưởng giao nhầm: p_seen {"gia": giá đang hiện hoặc null}, như giá lô. So trước khi đòi lý do, để báo đúng việc: giá vừa có ở máy khác.
drop function public.hh86_ncc_gia(uuid, bigint, bigint, text);
create function public.hh86_ncc_gia(p_op uuid, p_item bigint, p_cost bigint, p_note text default null, p_seen jsonb default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('gia', p_item::text, p_cost::text, p_note); i public.supplier_items; nt text; cu bigint;
begin
  select * into i from public.supplier_items x where x.id = p_item;
  if private.supplier_begin(p_op, h) then return private.supplier_result(p_op, i.supplier_id, true); end if;
  if i.id is null or i.root_id is not null then
    raise exception 'HH86_NCC_ITEM';
  end if;
  if p_cost is null or p_cost < 0 or p_cost >= 1000000000 then
    raise exception 'HH86_NCC_AMOUNT';
  end if;
  -- Dòng đơn trước, rồi NCC, rồi món: cùng thứ tự với lúc sửa đơn. Khóa món trước thì khóa chết với người đang khai giao nhầm trên dòng đơn đó, vì
  -- dòng giá mới cũng cần dòng đơn (khóa ngoại) (Codex soát 7334225 mục 6).
  perform 1 from public.order_lines x where x.id = i.order_line_id for key share;
  perform private.supplier_lock(i.supplier_id);
  perform 1 from public.supplier_items x where x.id = p_item for update;
  select x.unit_cost into cu from public.supplier_items x where x.root_id = p_item and x.unit_cost is not null order by x.id desc limit 1;
  if p_seen is not null and (p_seen ->> 'gia')::bigint is distinct from cu then
    raise exception 'HH86_NCC_COST_CHANGED' using detail = json_build_object('gia', cu)::text;
  end if;
  nt := private.supplier_text(p_note, 500, case when cu is not null then 'HH86_NCC_REASON' end);
  insert into public.supplier_items (op_id, op_hash, root_id, supplier_id, order_line_id, delivery_no, sku, unit_cost, note)
  values (p_op, h, p_item, i.supplier_id, i.order_line_id, i.delivery_no, i.sku, p_cost, nt);
  perform private.supplier_item_sync(i.supplier_id, p_item, p_op, h, nt);
  return private.supplier_result(p_op, i.supplier_id, false);
end $$;

-- 3. Giao thẳng: mỗi dòng của sản phẩm có theo dõi kho phải được nói rõ lấy ở đâu: có trong p_lines (xưởng giao), hoặc dòng đó trong p_seen có "kho": true (người dùng
-- đã chọn lấy từ kho). Không nói gì thì từ chối HH86_STOCK_SOURCE, không lặng lẽ trừ kho.
create or replace function public.hh86_kho_giao_thang(p_op uuid, p_order uuid, p_lines jsonb, p_seen jsonb, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('giao_thang', p_order::text, p_lines::text, p_seen::text, p_note); nt text; o public.orders; no smallint; x record; lid uuid; td date := private.vn_today();
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  nt := private.stock_text(p_note, 500, null);
  -- So theo mã uuid, không theo chữ: cùng một dòng viết hoa và viết thường vẫn là một dòng (Codex soát 7334225 mục 3).
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0
     or (select count(distinct (e ->> 'line_id')::uuid) <> count(*) from jsonb_array_elements(p_lines) e) then
    raise exception 'HH86_STOCK_ROWS';
  end if;
  select * into o from public.orders y where y.id = p_order for update;
  if o.id is null or o.status not in ('draft', 'confirmed') then
    raise exception 'HH86_STOCK_ORDER';
  end if;
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
  if jsonb_typeof(p_seen -> 'lines') is distinct from 'array' or (p_seen ->> 'total')::numeric is distinct from o.grand_total
     or exists (select 1 from (select l.id, l.sku, l.qty_ordered, l.unit_price from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                  full join (select (e ->> 'line_id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'price')::numeric as price
                               from jsonb_array_elements(case when jsonb_typeof(p_seen -> 'lines') = 'array' then p_seen -> 'lines' end) e) e on e.id = l.id
                 where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty_ordered is distinct from e.qty or l.unit_price is distinct from e.price) then
    raise exception 'HH86_STOCK_ORDER_CHANGED';
  end if;
  if exists (select 1 from public.order_lines l join public.stock_products s on s.sku = l.sku
              where l.order_id = p_order and l.removed_at is null
                and not exists (select 1 from jsonb_array_elements(p_lines) e where (e ->> 'line_id')::uuid = l.id)
                and not exists (select 1 from jsonb_array_elements(p_seen -> 'lines') e where (e ->> 'line_id')::uuid = l.id and e -> 'kho' = 'true')) then
    raise exception 'HH86_STOCK_SOURCE';
  end if;
  perform private.stock_order_lock(p_order, array(select (e ->> 'supplier_id')::uuid from jsonb_array_elements(p_lines) e));
  no := private.stock_delivery_no(p_order);
  for x in select (e ->> 'line_id')::uuid as line_id, (e ->> 'cost')::bigint as cost, (e ->> 'expires_on')::date as exp, (e ->> 'supplier_id')::uuid as ncc, l.sku, l.qty_ordered,
                  s.sku as co_kho from jsonb_array_elements(p_lines) e
             left join public.order_lines l on l.id = (e ->> 'line_id')::uuid and l.order_id = p_order and l.removed_at is null
             left join public.stock_products s on s.sku = l.sku order by l.sku collate "C", l.id loop
    if x.sku is null then
      raise exception 'HH86_STOCK_LINE';
    end if;
    if x.co_kho is null then
      raise exception 'HH86_STOCK_OFF';
    end if;
    if x.cost is null or x.cost < 0 then
      raise exception 'HH86_STOCK_COST';
    end if;
    if x.exp < td then
      raise exception 'HH86_STOCK_EXPIRY';
    end if;
    insert into public.stock_lots (sku, source, received_on, expires_on, note, order_line_id, delivery_no, supplier_id)
    values (x.sku, 'direct', td, x.exp, nt, x.line_id, no, private.stock_supplier(x.ncc)) returning id into lid;
    insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, x.cost, p_op, h);
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) values (p_op, h, 'direct_in', td, x.sku, lid, x.qty_ordered, nt);
  end loop;
  -- Như nút Đã giao: ngày giao là hôm nay; đơn giao lại sau "Đưa về chưa giao" thì orders_before tự tính ngày.
  update public.orders set status = 'delivered', delivery_on = case when private.order_was_undone(p_order) then delivery_on else td end where id = p_order;
  return private.stock_result(p_op, false);
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('hh86_kho_sua_gia_lo', 'hh86_ncc_gia') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
