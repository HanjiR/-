-- Kho thành phẩm, bước 3 (chủ DUYỆT 22/12/2026, docs/kho-thanh-pham.md mục 4): hai hàm CHỈ ĐỌC cho màn Kho.
-- Không thêm bảng, cột, không đổi hàm nào đang có. Chủ và kế toán xem hết; bán hàng chỉ xem số tồn qua hh86_kho_ton() như cũ.
--
--   hh86_kho_xem()              ba số tồn của từng sản phẩm, đơn cần bấm giao trước khi đếm, hàng đang vay, danh sách "Cần xem lại kho", NCC để chọn.
--   hh86_kho_mo(sku, số dòng)   một sản phẩm: các lô và biến động, kèm tồn sau mỗi lần ghi.
--
-- Mọi số trong một câu trả lời cùng một lần đọc, nên ba số luôn khớp nhau: còn bán được = tồn trong kho − khách đã đặt, chưa giao.
-- "Khách đã đặt, chưa giao" chỉ đếm đơn đã xác nhận (đúng các đơn ở mục Cần giao), không tính đơn nháp lưu dở. Đơn giao thẳng từ xưởng sang Đã giao ngay
-- trong cùng lần ghi nên không bao giờ nằm trong số này.

create or replace function public.hh86_kho_xem() returns json
language plpgsql stable security definer set search_path = '' as $$
declare td date := private.vn_today();
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return json_build_object(
    'hom_nay', td,
    'san_pham', (
      select coalesce(json_agg(json_build_object('sku', p.sku, 'name', p.name, 'unit', p.base_unit, 'started_on', s.started_on, 'ton', t.ton, 'dat', d.dat, 'con_ban', t.ton - d.dat,
               'gia', g.unit_cost, 'ncc', n.supplier_id, 'dem_ngay', c.moved_on) order by p.name, p.sku), '[]'::json)
        from public.stock_products s join public.products p on p.sku = s.sku
        cross join lateral (select private.stock_balance(s.sku) as ton) t
        cross join lateral (select coalesce(sum(l.qty_ordered), 0) as dat from public.order_lines l join public.orders o on o.id = l.order_id
                             where l.sku = s.sku and l.removed_at is null and o.status = 'confirmed') d
        -- Điền sẵn khi nhập lô: giá của lô gần nhất có giá; NCC của lần nhập gần nhất (lần đó không chọn NCC thì để trống).
        left join lateral (select x.unit_cost from public.stock_lots l cross join lateral (select k.unit_cost from public.stock_lot_costs k where k.lot_id = l.id order by k.id desc limit 1) x
                            where l.sku = s.sku and l.source in ('opening', 'purchase', 'direct') order by l.received_on desc, l.seq desc limit 1) g on true
        left join lateral (select l.supplier_id from public.stock_lots l where l.sku = s.sku and l.source = 'purchase' order by l.seq desc limit 1) n on true
        left join lateral (select m.moved_on from public.stock_moves m where m.sku = s.sku and m.counted_qty is not null order by m.id desc limit 1) c on true),
    'chua_bat', (
      select coalesce(json_agg(json_build_object('sku', p.sku, 'name', p.name, 'unit', p.base_unit) order by p.name, p.sku), '[]'::json)
        from public.products p where p.is_active and not exists (select 1 from public.stock_products s where s.sku = p.sku)),
    -- Đơn đến ngày giao mà chưa bấm Đã giao (đơn chưa ghi ngày giao cũng kể ra): nhắc trước mọi lần đếm.
    'don_cho', (
      select coalesce(json_agg(json_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', c.name, 'delivery_on', o.delivery_on, 'hang', h.hang) order by o.delivery_on nulls last, o.order_no), '[]'::json)
        from public.orders o join public.customers c on c.id = o.customer_id
        cross join lateral (select json_agg(json_build_object('sku', x.sku, 'name', x.name, 'unit', x.base_unit, 'qty', x.q) order by x.name, x.sku) as hang
                              from (select l.sku, p.name, p.base_unit, sum(l.qty_ordered) as q from public.order_lines l join public.products p on p.sku = l.sku
                                     where l.order_id = o.id and l.removed_at is null group by 1, 2, 3) x) h
       where o.status = 'confirmed' and (o.delivery_on is null or o.delivery_on <= td) and h.hang is not null),
    'vay', (
      select coalesce(json_agg(json_build_object('lot_id', l.id, 'sku', l.sku, 'party', l.party, 'received_on', l.received_on, 'con_no', b.con) order by l.received_on, l.seq), '[]'::json)
        from public.stock_lots l cross join lateral (select private.stock_borrow_left(l.id) as con) b where l.source = 'borrow' and b.con > 0),
    'can_xem', (
      select coalesce(json_agg(json_build_object('key', v.key, 'kind', v.kind, 'state', v.state, 'order_id', v.order_id, 'order_no', o.order_no, 'customer', c.name, 'sku', v.sku, 'qty', v.qty,
               'count_id', v.count_id, 'counted_on', v.counted_on, 'since', v.since) order by v.since, o.order_no, v.sku collate "C", v.key), '[]'::json)
        from private.stock_review_list() v join public.orders o on o.id = v.order_id join public.customers c on c.id = o.customer_id),
    'ncc', (select coalesce(json_agg(json_build_object('id', x.id, 'name', x.name, 'is_active', x.is_active) order by lower(x.name), x.id), '[]'::json) from public.suppliers x));
end $$;
comment on function public.hh86_kho_xem() is 'Màn Kho (chỉ đọc; chủ, kế toán): ba số tồn, đơn cần bấm giao trước khi đếm, hàng vay, cần xem lại kho.';

create or replace function public.hh86_kho_mo(p_sku text, p_limit integer default 50) returns json
language plpgsql stable security definer set search_path = '' as $$
declare n integer := least(greatest(coalesce(p_limit, 50), 1), 1000); lots json; ops json; tong integer;
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stock_products s where s.sku = p_sku) then
    raise exception 'HH86_STOCK_OFF';
  end if;
  -- Lô: lô cũ trước, đúng thứ tự xuất. Lô đã hết vẫn trả về (còn trả xưởng, sửa giá được).
  select coalesce(json_agg(json_build_object('id', l.id, 'source', l.source, 'received_on', l.received_on, 'expires_on', l.expires_on, 'party', l.party, 'note', l.note,
           'supplier_id', l.supplier_id, 'supplier', s.name, 'cost', c.unit_cost, 'con', b.con, 'nhan', b.nhan, 'order_no', o.order_no,
           'tra_duoc', case when l.source in ('opening', 'purchase', 'direct', 'order_return') then greatest(private.stock_lot_returnable(l.id), 0) else 0 end) order by l.received_on, l.seq), '[]'::json)
    into lots
    from public.stock_lots l left join public.suppliers s on s.id = l.supplier_id
    left join public.order_lines ol on ol.id = l.order_line_id left join public.orders o on o.id = ol.order_id
    left join lateral (select x.unit_cost from public.stock_lot_costs x where x.lot_id = l.id order by x.id desc limit 1) c on true
    cross join lateral (select coalesce(sum(m.qty), 0) as con, coalesce(sum(m.qty) filter (where m.kind in ('opening', 'purchase', 'borrow_in', 'transfer_in', 'direct_in', 'direct_fix')), 0) as nhan
                          from public.stock_moves m where m.lot_id = l.id) b
   where l.sku = p_sku;
  -- Biến động: mỗi lần ghi một dòng (một lần ghi có thể lấy từ nhiều lô). Dòng gán lô (tổng bằng 0) không kể riêng.
  with g as (
    select m.op_id, min(m.id) as dau, max(m.id) as cuoi, sum(m.qty) as qty, min(m.moved_on) as moved_on, min(m.created_at) as created_at,
           (array_agg(m.kind order by m.id) filter (where m.kind <> 'assign'))[1] as kind, (array_agg(m.for_op order by m.id) filter (where m.kind <> 'assign'))[1] as for_op,
           (array_agg(m.reason order by m.id) filter (where m.kind <> 'assign'))[1] as reason, max(m.counted_qty) as counted, max(m.book_qty) as book,
           (array_agg(m.order_line_id order by m.id) filter (where m.order_line_id is not null))[1] as line_id, (array_agg(m.source_id order by m.id) filter (where m.source_id is not null))[1] as source_id,
           (array_agg(m.created_by order by m.id))[1] as created_by
      from public.stock_moves m where m.sku = p_sku group by m.op_id having bool_or(m.kind <> 'assign')),
  s as (select g.*, sum(g.qty) over (order by g.dau) as sau, count(*) over () as tong from g),
  p as (select s.*, coalesce(k.nhom in ('nhap', 'vay', 'khac', 'tra_xuong', 'chuyen') and s.kind <> 'direct_fix', false) as tay
          from s left join private.stock_kinds() k on k.kind = s.kind order by s.dau desc limit n),
  -- da_bo: lần ghi này đã có lần bỏ. bo_duoc: còn được bỏ (máy chủ vẫn kiểm lại đủ điều kiện lúc bỏ).
  q as (select p.*, p.tay and p.for_op is null and exists (select 1 from public.stock_moves v where v.for_op = p.op_id and v.kind not in ('assign', 'direct_fix')) as da_bo from p)
  select coalesce(json_agg(json_build_object('op', q.op_id, 'kind', q.kind, 'qty', q.qty, 'sau', q.sau, 'moved_on', q.moved_on, 'created_at', q.created_at, 'created_by', q.created_by,
           'reason', q.reason, 'counted', q.counted, 'book', q.book, 'la_bo', q.tay and q.for_op is not null, 'da_bo', q.da_bo, 'bu', q.kind = 'count' and q.counted is null,
           'hang_ve', q.kind = 'count' and q.counted is null and q.for_op is not null,
           'order_no', coalesce((select o.order_no from public.order_lines l join public.orders o on o.id = l.order_id where l.id = q.line_id),
                                (select o.order_no from public.stock_lots d join public.order_lines l on l.id = d.order_line_id join public.orders o on o.id = l.order_id
                                  where q.kind in ('direct_in', 'direct_fix') and d.id = (select x.lot_id from public.stock_moves x where x.op_id = q.op_id and x.sku = p_sku and x.lot_id is not null order by x.id limit 1))),
           'doi_voi', case when q.kind in ('transfer_out', 'transfer_in') then (select pr.name from public.stock_moves x join public.products pr on pr.sku = x.sku where x.op_id = q.op_id and x.sku <> p_sku limit 1)
                           when q.kind in ('borrow_return', 'borrow_buy') then (select d.party from public.stock_moves x join public.stock_lots d on d.id = x.borrow_lot_id where x.op_id = q.op_id limit 1)
                           else (select coalesce(su.name, d.party) from public.stock_moves x left join public.stock_lots d on d.id = x.lot_id left join public.suppliers su on su.id = coalesce(x.supplier_id, d.supplier_id)
                                  where q.kind in ('purchase', 'borrow_in', 'supplier_return', 'direct_in') and x.op_id = q.op_id and x.sku = p_sku order by x.id limit 1) end,
           'bo_duoc', q.tay and q.for_op is null and not q.da_bo and (q.kind = 'borrow_buy' or not exists (
                        select 1 from public.stock_moves c where c.counted_qty is not null and c.id > q.cuoi and c.sku in (select x.sku from public.stock_moves x where x.op_id = q.op_id)) or q.kind = 'direct_in')
                      and not (q.kind = 'direct_in' and exists (select 1 from public.stock_moves x join public.stock_lots d on d.id = x.lot_id join public.order_lines l on l.id = d.order_line_id
                                 join public.orders o on o.id = l.order_id where x.op_id = q.op_id and o.status = 'delivered'))) order by q.dau desc), '[]'::json), coalesce(max(q.tong), 0)
    into ops, tong from q;
  return json_build_object('sku', p_sku, 'ton', private.stock_balance(p_sku), 'lo', lots, 'bien_dong', ops, 'tong', tong);
end $$;
comment on function public.hh86_kho_mo(text, integer) is 'Màn Kho (chỉ đọc; chủ, kế toán): các lô và biến động của một sản phẩm, mới nhất trước.';

revoke all on function public.hh86_kho_xem(), public.hh86_kho_mo(text, integer) from public, anon, authenticated;
grant execute on function public.hh86_kho_xem(), public.hh86_kho_mo(text, integer) to authenticated;
