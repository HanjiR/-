-- Công nợ nhà cung cấp, bước N2 (chủ DUYỆT 22/12/2026, docs/cong-no-ncc.md mục 1, 2): nối sổ NCC với kho.
-- Mỗi khi kho ghi dòng nhận hàng, sửa số nhận, trả xưởng, chuyển vay thành mua, bỏ lần ghi, hoặc giá lô mới: trong CÙNG giao dịch,
-- tính lại số lẽ ra nợ của lô đó rồi ghi đúng phần chênh vào sổ NCC. Chạy lại bao nhiêu lần cũng không ghi thừa.
--
-- Nợ của một lô với một NCC = làm tròn((số đã nhận − số đã trả xưởng) × giá lô đang dùng). Trả hết lô thì đúng 0.
--   Số đã nhận: lô nhập hoặc giao thẳng của NCC đó, ngày nhập từ ngày bắt đầu của NCC trở đi (trước đó đã nằm trong nợ đầu kỳ);
--               và phần hàng vay đã chuyển thành mua.
--   Lô tồn đầu, lô nhập trước ngày bắt đầu: không có số nhận, nhưng trả xưởng thì vẫn giảm nợ.
--   Lô chưa có giá: chưa tính được, đếm vào "chờ giá"; điền giá xong thì nợ tự tăng.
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
create or replace function private.supplier_waiting(p_supplier uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from (select l.id from public.stock_lots l where l.supplier_id = p_supplier
                        union select coalesce(m.borrow_lot_id, m.lot_id) from public.stock_moves m where m.supplier_id = p_supplier) x
    cross join lateral private.supplier_lot_due(x.id) d where d.supplier_id = p_supplier and d.qty <> 0 and d.unit_cost is null $$;

-- Quyền gọi hàm: như hai file trước, gọi lại vì có hàm mới.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname like 'supplier\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
