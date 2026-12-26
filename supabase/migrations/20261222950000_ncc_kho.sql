-- Công nợ nhà cung cấp, bước N2 (chủ DUYỆT 22/12/2026, docs/cong-no-ncc.md mục 1, 2): nối sổ NCC với kho.
-- Mỗi khi kho ghi dòng nhận hàng, sửa số nhận, trả xưởng, chuyển vay thành mua, bỏ lần ghi, hoặc giá lô mới: trong CÙNG giao dịch,
-- tính lại số lẽ ra nợ của lô đó rồi ghi đúng phần chênh vào sổ NCC. Chạy lại bao nhiêu lần cũng không ghi thừa.
--
-- Nợ của một lô với một NCC = làm tròn((số đã nhận − số đã trả xưởng) × giá lô đang dùng). Trả hết lô thì đúng 0.
--   Số đã nhận: lô nhập hoặc giao thẳng của NCC đó, ngày nhập từ ngày bắt đầu của NCC trở đi (trước đó đã nằm trong nợ đầu kỳ);
--               và phần hàng vay đã chuyển thành mua.
--   Lô tồn đầu, lô nhập trước ngày bắt đầu: không có số nhận, nhưng trả xưởng thì vẫn giảm nợ.
--   Lô chưa có giá: chưa tính được, đếm vào "chờ giá"; điền giá xong thì nợ tự tăng.
-- Giao nhầm sang sản phẩm CHƯA theo dõi kho: không có lô, nên ghi vào supplier_items, hiện "chờ giá" đến khi chủ điền (mục cuối file).
-- Bán, đếm kho, chuyển loại, hỏng, biếu, vay, trả hàng vay, khách trả hàng, hủy đơn, đưa về chưa giao: không đụng nợ NCC.

alter table public.supplier_moves add constraint supplier_moves_lot_fk foreign key (lot_id) references public.stock_lots (id);

create or replace function private.supplier_lot_due(p_lot uuid) returns table (supplier_id uuid, qty numeric, unit_cost bigint)
language sql stable security definer set search_path = '' as $$
  with k as (
    select l.supplier_id, m.qty from public.stock_lots l join public.suppliers s on s.id = l.supplier_id join public.stock_moves m on m.lot_id = l.id
     where l.id = p_lot and l.received_on >= s.started_on and m.kind in ('purchase', 'direct_in', 'direct_fix')
    union all
    select m.supplier_id, -m.qty from public.stock_moves m where m.borrow_lot_id = p_lot and m.kind = 'borrow_buy' and m.supplier_id is not null
    union all
    -- Trả xưởng ghi số âm sẵn.
    select m.supplier_id, m.qty from public.stock_moves m where m.lot_id = p_lot and m.kind = 'supplier_return' and m.supplier_id is not null)
  select k.supplier_id, sum(k.qty), (select c.unit_cost from public.stock_lot_costs c where c.lot_id = p_lot order by c.id desc limit 1) from k group by 1 $$;

create or replace function private.supplier_lot_sync(p_lot uuid, p_op uuid, p_hash text, p_kind text, p_day date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.supplier_lock_all(array(select d.supplier_id from private.supplier_lot_due(p_lot) d));
  insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, lot_id, note)
  select p_op, p_hash, x.supplier_id, p_day, p_kind, x.lech, p_lot, p_note
    from (select d.supplier_id, coalesce(round(d.qty * d.unit_cost), 0)::bigint
                 - coalesce((select sum(m.amount) from public.supplier_moves m where m.lot_id = p_lot and m.supplier_id = d.supplier_id), 0)::bigint as lech
            from private.supplier_lot_due(p_lot) d) x
   where x.lech <> 0;
end $$;

create or replace function private.supplier_on_move() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.supplier_lot_sync(new.lot_id, new.op_id, new.op_hash,
    case when new.kind = 'direct_fix' then 'lot_fix' when new.for_op is not null then 'lot_void' when new.kind = 'supplier_return' then 'lot_return' else 'lot_in' end,
    -- Ngày nhập lô; các việc khác là ngày ghi (moved_on của chúng luôn là hôm nay).
    new.moved_on, new.reason);
  return null;
end $$;
create trigger zz_supplier after insert on public.stock_moves
  for each row when (new.kind in ('purchase', 'direct_in', 'direct_fix', 'supplier_return') or (new.kind = 'borrow_buy' and new.borrow_lot_id is not null))
  execute function private.supplier_on_move();

create or replace function private.supplier_on_cost() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.supplier_lot_sync(new.lot_id, new.op_id, new.op_hash, 'lot_price', private.vn_today(), new.note);
  return null;
end $$;
create trigger zz_supplier after insert on public.stock_lot_costs
  for each row execute function private.supplier_on_cost();

-- Số lô có phần nhận hoặc trả nhưng chưa có giá.
create or replace function private.supplier_lots_waiting(p_supplier uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from (select l.id from public.stock_lots l where l.supplier_id = p_supplier
                        union select coalesce(m.borrow_lot_id, m.lot_id) from public.stock_moves m where m.supplier_id = p_supplier) x
    cross join lateral private.supplier_lot_due(x.id) d where d.supplier_id = p_supplier and d.qty <> 0 and d.unit_cost is null $$;

-- Hàng giao nhầm chưa theo dõi kho -----------------------------------------------------------------------------------------
-- Từng nhóm: số lượng và giá điền sau cùng (trống = chờ giá).
create or replace function private.supplier_item_due(p_supplier uuid, p_root bigint default null) returns table (root_id bigint, qty numeric, unit_cost bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(i.root_id, i.id), sum(i.qty), (array_agg(i.unit_cost order by i.id desc) filter (where i.unit_cost is not null))[1]
    from public.supplier_items i where i.supplier_id = p_supplier and (p_root is null or i.id = p_root or i.root_id = p_root) group by 1 $$;

create or replace function private.supplier_item_sync(p_supplier uuid, p_root bigint, p_op uuid, p_hash text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, item_id, note)
  select p_op, p_hash, p_supplier, private.vn_today(), 'item', x.lech, p_root, p_note
    from (select round(d.qty * d.unit_cost)::bigint - coalesce((select sum(m.amount) from public.supplier_moves m where m.item_id = p_root), 0)::bigint as lech
            from private.supplier_item_due(p_supplier, p_root) d where d.unit_cost is not null) x
   where x.lech <> 0;
end $$;

-- Điều chỉnh đã duyệt (giao thiếu, giao nhầm, sửa ghi sai) của dòng đơn do NCC giao thẳng, sang sản phẩm mà kho không tính. Điều kiện "kho không
-- tính" là đúng phần ngược lại của private.stock_order_want, để mỗi điều chỉnh chỉ vào một nơi: lô, hoặc supplier_items.
-- Phần chủ ghi là "lấy từ kho" (nguon = kho) thì xưởng không giao, nên không vào sổ NCC.
create or replace function private.supplier_on_adjustment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x record; root bigint; op uuid; h text;
begin
  for x in select n.id, n.order_line_id, n.sku, n.qty_change, n.reason, d.supplier_id, d.delivery_no
             from new_rows n join public.order_lines l on l.id = n.order_line_id join public.orders o on o.id = l.order_id
             join public.stock_lots d on d.order_line_id = l.id and d.source = 'direct' and d.sku = l.sku and d.delivery_no = private.stock_delivery_no(o.id)
             join public.suppliers s on s.id = d.supplier_id and s.started_on <= d.received_on
            where n.status = 'approved' and n.kind in ('short', 'wrong_item', 'entry_fix') and n.sku <> l.sku and n.qty_change <> 0 and n.nguon is distinct from 'kho'
              and not exists (select 1 from public.stock_products p where p.sku = n.sku and p.created_at <= o.delivered_at and coalesce(o.delivery_on, p.started_on) >= p.started_on)
              and not exists (select 1 from public.supplier_items i where i.adjustment_id = n.id)
            order by n.order_line_id, n.sku collate "C", n.id loop
    op := gen_random_uuid(); h := private.supplier_hash('don', x.id::text);
    perform private.supplier_lock_all(array[x.supplier_id]);   -- chốt kho của cùng lệnh đã khóa mọi NCC của đơn, theo mã
    select i.id into root from public.supplier_items i where i.order_line_id = x.order_line_id and i.delivery_no = x.delivery_no and i.sku = x.sku and i.root_id is null for update;
    insert into public.supplier_items (op_id, op_hash, root_id, supplier_id, order_line_id, delivery_no, sku, adjustment_id, qty)
    values (op, h, root, x.supplier_id, x.order_line_id, x.delivery_no, x.sku, x.id, x.qty_change) returning coalesce(root_id, id) into root;
    perform private.supplier_item_sync(x.supplier_id, root, op, h, x.reason);
  end loop;
  return null;
end $$;
create trigger zz_supplier_ins after insert on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.supplier_on_adjustment();
create trigger zz_supplier_upd after update on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.supplier_on_adjustment();

-- Chủ điền giá (đồng mỗi kg hoặc mỗi cái); giá 0 = xưởng không tính tiền phần này. Điền lại thì phải có lý do.
create or replace function public.hh86_ncc_gia(p_op uuid, p_item bigint, p_cost bigint, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('gia', p_item::text, p_cost::text, p_note); i public.supplier_items; nt text;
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
  nt := private.supplier_text(p_note, 500, case when exists (select 1 from public.supplier_items x where x.root_id = p_item and x.unit_cost is not null) then 'HH86_NCC_REASON' end);
  insert into public.supplier_items (op_id, op_hash, root_id, supplier_id, order_line_id, delivery_no, sku, unit_cost, note)
  values (p_op, h, p_item, i.supplier_id, i.order_line_id, i.delivery_no, i.sku, p_cost, nt);
  perform private.supplier_item_sync(i.supplier_id, p_item, p_op, h, nt);
  return private.supplier_result(p_op, i.supplier_id, false);
end $$;

create or replace function private.supplier_waiting(p_supplier uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select private.supplier_lots_waiting(p_supplier) + (select count(*) from private.supplier_item_due(p_supplier) d where d.qty <> 0 and d.unit_cost is null) $$;

-- Mở một NCC: số còn nợ, các dòng, hàng chờ giá trong MỘT lần đọc, để số ở đầu màn, nút Trả hết và sổ bên dưới luôn là cùng một lúc (Codex mục 5).
create or replace function public.hh86_ncc_mo(p_supplier uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  if not exists (select 1 from public.suppliers s where s.id = p_supplier) then
    raise exception 'HH86_NCC_NOT_FOUND';
  end if;
  return json_build_object('id', p_supplier, 'con_no', private.supplier_balance(p_supplier), 'cho_gia', private.supplier_waiting(p_supplier),
    'rows', (select coalesce(json_agg(r order by r.moved_on, r.id), '[]') from public.hh86_ncc_so(p_supplier) r),
    'items', (select coalesce(json_agg(json_build_object('id', d.root_id, 'sku', i.sku, 'name', p.name, 'unit', p.base_unit, 'order_no', o.order_no, 'qty', d.qty, 'unit_cost', d.unit_cost) order by d.root_id), '[]')
                from private.supplier_item_due(p_supplier) d join public.supplier_items i on i.id = d.root_id join public.products p on p.sku = i.sku
                join public.order_lines l on l.id = i.order_line_id join public.orders o on o.id = l.order_id where d.qty <> 0));
end $$;

-- Quyền gọi hàm: như hai file trước, gọi lại vì có hàm mới.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname = 'private' and p.proname like 'supplier\_%') or (n.nspname = 'public' and p.proname like 'hh86\_ncc\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
