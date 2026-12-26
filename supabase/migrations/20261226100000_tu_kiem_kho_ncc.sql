-- Tự kiểm mỗi đêm: thêm điều B1 (tồn kho) và A13 (nợ nhà cung cấp) vào hàm chỉ đọc public.hh86_tu_kiem() (25/12/2026).
-- Không thêm bảng, cột, quyền; không đổi cách tính tiền hay cách ghi kho; không đổi hàm nào khác. Gỡ: chạy lại 20261223100000 (đổi "create function"
-- thành "create or replace function") rồi 20261225300000.
-- Kết quả vẫn chỉ có đạt / không đạt / không kiểm được và số lỗi. "phien_ban" lên 2 vì có thêm hai điều: Code.gs phải là phiên bản 5 trở lên mới đọc
-- được. Code.gs cũ gặp phiên bản 2 thì báo "không kiểm được", không báo đạt nhầm. Chưa bật kho cho sản phẩm nào thì không có dòng nào để sai: đạt.
--
-- Tính lại viết riêng, không gọi hàm ghi kho. Chỉ gọi private.stock_balance, supplier_balance, supplier_waiting để lấy ĐÚNG SỐ MÀN HÌNH ĐANG ĐỌC đem so
-- (như ba view của A1, A2).
--
-- B1  1. Tồn từng sản phẩm = tổng biến động = số màn hình đọc. Từng lô không âm; phần thiếu lô chỉ được âm, và chỉ khi mọi lô đã hết.
--     2. Mỗi lô có đúng một dòng sinh ra nó, đúng loại, đúng ngày. Một lần ghi không có hai dòng giống nhau.
--     3. Từng dòng đơn, từng sản phẩm: số kho đang giữ = số tính lại từ đơn, điều chỉnh, hàng về, hủy giao, câu trả lời của chủ. Đơn đã giao sau ngày bật
--        kho mà không trừ kho cũng là lỗi.
--     4. Lần đếm: số trên sổ lúc đó và phần bù đúng; sửa đơn sau khi đếm thì có đúng một phần bù ngược lại; câu hỏi "hàng có về kho không" đủ và đúng.
--     5. Giao thẳng: từng dòng đơn, từng lần giao, số nhận của xưởng = số đã giao cho khách, dù phần đó đang ghi ở lô nào; không có lần giao thẳng nào bị bỏ
--        sau khi hàng của nó về kho và đã kiểm đếm (26/12/2026). Chuyển loại, gán lô, vay chuyển mua: hai vế bù nhau. Bỏ lần ghi: về đúng 0. Không trả quá số đã nhận.
--     6. Sản phẩm, lô, biến động, câu trả lời so từng cột với nhật ký thay đổi. Giá lô: ở A13.
-- A13 1. Nợ của từng lô với từng NCC = làm tròn(số nhận còn lại × giá đang dùng). Lần nhập nào cũng có đúng một giá. Lô chưa có giá: chưa ghi đồng nợ nào, đếm riêng vào "chờ giá".
--     2. Hàng giao nhầm chưa theo dõi kho: đủ món theo điều chỉnh của đơn, nợ = làm tròn(số lượng × giá điền sau cùng), chưa điền thì chờ giá.
--     3. Dòng ghi tay: đúng dấu, đúng ngày, một mã một dòng, dòng bỏ ngược đúng dòng gốc; một NCC chỉ một nợ đầu kỳ còn hiệu lực.
--     4. Tổng nợ và số "chờ giá" của từng NCC = số màn hình đọc. NCC, sổ NCC, món giao nhầm, giá lô so từng cột với nhật ký thay đổi.
-- Không bắt được:
--     Người có toàn quyền cơ sở dữ liệu sửa CẢ sổ LẪN nhật ký ở những số do người nhập (số nhập kho, số đếm được, câu trả lời Không, số tiền ghi tay, giá lô không
--     có NCC, giá cũ đã thay) mà vẫn giữ mọi vế
--     khớp nhau, hoặc xóa trọn một lần ghi tay cùng nhật ký của nó.
--     Đơn giao trong vòng 1 phút sau lúc bật kho cho sản phẩm mà không trừ kho: hai việc có thể chạy chồng nhau nên không coi là lỗi.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
-- 1. danh sách điều
$a$'A12', 'LAI'];$a$,
$b$'A12', 'LAI', 'B1', 'A13'];$b$,
-- 2. phiên bản kết quả
$a$    'phien_ban', 1,$a$,
$b$    'phien_ban', 2,$b$,
-- 3. bảng so với nhật ký
$a$          ('LAI', 'expense_categories', 'id', null,$a$,
$b$          ('B1', 'stock_lots', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('B1', 'stock_moves', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('B1', 'stock_reviews', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A13', 'stock_lot_costs', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A13', 'suppliers', 'id', null, '{}', array['name', 'phone', 'is_active'], 'id', 'is not null', 'false'),
          ('A13', 'supplier_moves', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A13', 'supplier_items', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'expense_categories', 'id', null,$b$,
-- 4. hai điều mới
$a$      end case;

      -- ---------------------------------------------------------------- từng dòng tiền so với nhật ký thay đổi$a$,
$b$
      -- ---------------------------------------------------------------- B1 tồn kho
      when 'B1' then
        with mv as materialized (   -- goc: lần ghi mà dòng này thuộc về (dòng gán lô, dòng đối ứng thuộc lần được sửa)
          select m.id, m.op_id, m.op_hash, m.for_op, coalesce(m.for_op, m.op_id) goc, m.kind, m.moved_on, m.sku, m.lot_id, m.qty sl, m.borrow_lot_id, m.counted_qty,
                 m.book_qty, m.order_line_id dong, m.delivery_no lan, m.source_id, m.supplier_id,
                 coalesce((to_jsonb(m) ->> 'tu_kho')::boolean, false) tu_kho,   -- phần lấy từ kho trên dòng xưởng giao thẳng; đọc qua jsonb để chạy được cả khi chưa có cột này
                 coalesce(sum(m.qty) over (partition by m.sku order by m.id rows between unbounded preceding and 1 preceding), 0) truoc_do
            from public.stock_moves m),
        lo as materialized (select l.*, coalesce(t.con, 0) con from public.stock_lots l left join (select mv.lot_id, sum(mv.sl) con from mv group by mv.lot_id) t on t.lot_id = l.id),
        lg as materialized (select mv.goc, mv.sku, mv.lot_id, sum(mv.sl) sl from mv group by 1, 2, 3),   -- mỗi lần ghi đang giữ mỗi lô bao nhiêu
        theo_lo as materialized (select mv.lot_id, mv.kind, sum(mv.sl) sl, count(*) filter (where mv.for_op is null) goc, count(*) filter (where mv.for_op is not null) sua from mv where mv.lot_id is not null group by 1, 2),
        sinh as materialized (   -- lô: dòng đầu tiên của lô, và số dòng thuộc loại sinh lô
          select lo.id, lo.sku, lo.source, lo.received_on, d.kind, d.for_op, d.sl, d.moved_on, d.sku sku_dong, d.dong, d.source_id, coalesce(c.goc, 0) so_dong, k.loai
            from lo left join (select distinct on (mv.lot_id) mv.* from mv where mv.lot_id is not null order by mv.lot_id, mv.id) d on d.lot_id = lo.id
            left join (values ('opening', 'opening'), ('purchase', 'purchase'), ('borrow', 'borrow_in'), ('transfer', 'transfer_in'), ('direct', 'direct_in'), ('count', 'count')) k(nguon, loai) on k.nguon = lo.source
            left join theo_lo c on c.lot_id = lo.id and c.kind = k.loai),
        -- ---- đơn hàng: số lẽ ra đang giữ
        lan_dua_ve as (select d.id, d.order_id, row_number() over (partition by d.order_id order by d.decided_at, d.created_at, d.id) so
                         from public.delivery_reversals d where d.kind = 'undo_delivery' and d.status = 'approved'),
        don as materialized (
          select o.id, o.status, o.delivered_at, o.delivery_on, 1 + (select count(*) from lan_dua_ve u where u.order_id = o.id) lan, h.id huy_id,
                 (o.status = 'delivered' or (h.id is not null and h.cancel_kind is distinct from 'before_delivery')) da_di,
                 coalesce(h.cancel_kind = 'before_delivery', false) chua_di
            from public.orders o left join public.delivery_reversals h on h.order_id = o.id and h.kind = 'cancel_order' and h.status = 'approved'),
        ban as materialized (select mv.dong, mv.lan, sum(mv.sl) sl, min(mv.id) dau from mv where mv.kind = 'sale' group by 1, 2),
        dh as materialized (   -- dòng hàng; tru: lần giao hiện tại có trừ kho
          select l.id, l.order_id, l.sku, l.qty_ordered, l.removed_at, don.status, don.delivered_at, don.delivery_on, don.lan, don.huy_id, don.da_di, don.chua_di,
                 exists (select 1 from ban where ban.dong = l.id and ban.lan = don.lan) tru
            from public.order_lines l join don on don.id = l.order_id),
        ve as (   -- hàng hoàn về còn hiệu lực
          select g.order_line_id, g.condition, g.qty, g.adjustment_id, g.reversal_id, g.created_at, coalesce(x.sku, g.sku) sku
            from public.returned_goods g left join public.order_adjustments x on x.id = g.adjustment_id where g.voided_at is null),
        khoan as (   -- từng khoản cộng trừ; tinh: thuộc phần đã trừ kho (phần đó cộng lại không xuống dưới 0)
          select dh.id dong, dh.sku, dh.qty_ordered sl, true tinh from dh where dh.da_di and dh.tru
          union all
          select dh.id, x.sku, x.qty_change, true
            from dh join public.order_adjustments x on x.order_line_id = dh.id join public.stock_products p on p.sku = x.sku
           where dh.da_di and x.status = 'approved' and x.kind in ('short', 'wrong_item', 'entry_fix')
             and case when x.sku = dh.sku then dh.tru else p.created_at <= dh.delivered_at and coalesce(dh.delivery_on, p.started_on) >= p.started_on end
          union all
          select t.dong, t.sku, -t.qty, t.tinh from (
              select dh.id dong, ve.sku, ve.qty, ve.created_at, p.created_at bat,
                     case when ve.sku = dh.sku then dh.tru else p.created_at <= dh.delivered_at and coalesce(dh.delivery_on, p.started_on) >= p.started_on end tinh
                from dh join ve on ve.order_line_id = dh.id join public.stock_products p on p.sku = ve.sku
               where dh.da_di and ve.condition = 'resell' and (ve.adjustment_id is not null or ve.reversal_id = dh.huy_id)) t
           where t.tinh or t.created_at >= t.bat
          union all
          select dh.id, ve.sku, ve.qty, true   -- hàng về hỏng khi hàng đã được cộng lại, hoặc đơn chưa từng trừ kho
            from dh join ve on ve.order_line_id = dh.id join public.stock_products p on p.sku = ve.sku
           where ve.condition = 'discard' and (
                 exists (select 1 from lan_dua_ve u join ban on ban.lan = u.so and ban.dong = dh.id where u.id = ve.reversal_id
                            and not exists (select 1 from public.stock_reviews h where h.answer = 'ask' and h.order_line_id = dh.id and h.sku = ve.sku and h.delivery_no = u.so
                                               and not exists (select 1 from public.stock_reviews y where y.count_op = h.count_op and y.answer = 'yes')))
              or (dh.chua_di and dh.tru and (ve.adjustment_id is not null or ve.reversal_id = dh.huy_id))
              or (ve.adjustment_id is null and ve.reversal_id is null and ve.created_at >= p.created_at))
          union all
          select r.order_line_id, r.sku, -r.qty, true   -- giao nhầm của đơn hủy, chủ trả lời "Có, hàng về kho"
            from public.stock_reviews r join don on don.id = r.order_id where don.da_di and r.kind = 'wrong_item' and r.answer = 'yes' and r.delivery_no = don.lan),
        le_ra as (select khoan.dong, khoan.sku, greatest(coalesce(sum(khoan.sl) filter (where khoan.tinh), 0), 0) + coalesce(sum(khoan.sl) filter (where not khoan.tinh), 0) sl from khoan group by 1, 2),
        dang_giu as (select mv.dong, mv.sku, -sum(mv.sl) sl from mv where mv.dong is not null group by 1, 2),
        -- ---- giao thẳng: từng dòng đơn, từng lần giao
        thang as materialized (select lo.order_line_id dong, lo.delivery_no lan, lo.sku, coalesce(sum(t.sl), 0) nhan, coalesce(bool_or(t.kind = 'direct_in' and t.sua > 0), false) bo
                                 from lo left join theo_lo t on t.lot_id = lo.id and t.kind in ('direct_in', 'direct_fix') where lo.source = 'direct' group by 1, 2, 3),
        da_giao as materialized (select mv.dong, mv.lan, mv.sku, -sum(mv.sl) sl from mv where mv.kind in ('sale', 'sale_fix') and not mv.tu_kho group by 1, 2, 3),
        ve_dau as materialized (select mv.dong, mv.lan, mv.sku, min(mv.id) dau from mv where mv.kind in ('sale_return', 'sale_undo') and mv.sl > 0 and not mv.tu_kho group by 1, 2, 3),   -- lần đầu hàng của dòng đó, lần giao đó về kho
        -- ---- sửa đơn sau khi đã đếm kho: phần bù phải có, và phần bù đang có
        sua as materialized (select mv.source_id, mv.dong, mv.lan, mv.sku, mv.kind, mv.tu_kho, sum(mv.sl) sl, min(mv.id) dau from mv where mv.kind in ('sale_fix', 'sale_undo') group by 1, 2, 3, 4, 5, 6),
        dem_kho as materialized (select mv.sku, mv.id, g.created_at from mv join public.stock_moves g on g.id = mv.id where mv.counted_qty is not null),
        ban_don as materialized (select l.order_id, ban.lan, min(ban.dau) dau from ban join public.order_lines l on l.id = ban.dong group by 1, 2),
        sua_sau_dem as materialized (
          select sua.*, dh.order_id from sua join dh on dh.id = sua.dong left join ban_don b on b.order_id = dh.order_id and b.lan = sua.lan
           where sua.sl <> 0 and (sua.tu_kho or not exists (select 1 from thang where thang.dong = sua.dong and thang.lan = sua.lan))
             -- dòng sinh ra lô "khách trả hàng": hàng về thật, không bù
             and not exists (select 1 from sinh where sinh.source = 'order_return' and sinh.source_id = sua.source_id and sinh.dong = sua.dong and sinh.kind = sua.kind)
             and exists (select 1 from dem_kho k where k.sku = sua.sku and k.id < sua.dau and case when b.dau is null then k.created_at > dh.delivered_at else k.id > b.dau end)),
        bu_dem as materialized (select mv.op_id, mv.sku, sum(mv.sl) sl from mv where mv.kind = 'count' and mv.for_op is null and mv.counted_qty is null group by 1, 2),
        bu as (select mv.source_id, mv.sku, sum(mv.sl) sl from mv where mv.kind = 'count' and mv.for_op is null and mv.counted_qty is null and mv.source_id is not null group by 1, 2),
        -- ---- lần ghi đã bị bỏ
        bo as (select distinct mv.for_op goc from mv where mv.for_op is not null and mv.kind in ('purchase', 'borrow_in', 'borrow_return', 'borrow_buy', 'spoiled', 'gift', 'sample', 'supplier_return', 'transfer_out', 'transfer_in', 'direct_in'))
        select
          -- 1. số màn hình đọc = tổng từ sổ gốc
          (select count(*) from public.stock_products p left join (select mv.sku, sum(mv.sl) sl from mv group by 1) t on t.sku = p.sku where private.stock_balance(p.sku) is distinct from coalesce(t.sl, 0))
          -- lô không âm
          + (select count(*) from lo where lo.con < 0)
          -- phần thiếu lô không dương; còn thiếu lô thì mọi lô đều hết
          + (select count(*) from (select mv.sku, sum(mv.sl) sl from mv where mv.lot_id is null group by 1) t
              where t.sl > 0 or (t.sl < 0 and exists (select 1 from lo where lo.sku = t.sku and lo.con > 0)))
          -- 2. lô: có dòng sinh ra, đúng loại, đúng sản phẩm, đúng ngày, chỉ một
          + (select count(*) from sinh where sinh.kind is null or sinh.sl <= 0 or sinh.for_op is not null or sinh.sku_dong <> sinh.sku
                or (sinh.loai is not null and sinh.kind <> sinh.loai) or (sinh.loai is null and sinh.dong is null)
                or (sinh.loai <> 'count' and sinh.so_dong <> 1) or (sinh.source in ('opening', 'purchase', 'borrow', 'direct') and sinh.moved_on <> sinh.received_on))
          + (select count(*) from mv join lo on lo.id = mv.lot_id where lo.sku <> mv.sku)
          -- tồn đầu kỳ thuộc lần bật kho, đúng ngày bắt đầu; nhập, vay: một lần ghi một dòng
          + (select count(*) from mv left join public.stock_products p on p.op_id = mv.op_id and p.sku = mv.sku where mv.kind = 'opening' and (p.sku is null or p.started_on <> mv.moved_on))
          + (select count(*) from (select mv.op_id from mv where mv.kind in ('purchase', 'borrow_in') and mv.for_op is null group by 1 having count(*) > 1) t)
          -- hai dòng giống nhau trong một lần ghi; một mã lần ghi mang hai nội dung
          + (select coalesce(sum(t.so - 1), 0) from (select count(*) so from mv where mv.kind <> 'assign' group by mv.op_id, mv.for_op, mv.kind, mv.sku, mv.lot_id, mv.borrow_lot_id, mv.dong, mv.source_id, mv.counted_qty is null, mv.sl > 0, mv.tu_kho having count(*) > 1) t)::bigint
          + (select count(*) from (select mv.op_id from mv group by 1 having count(distinct mv.op_hash) > 1) t)
          -- đúng chiều; dòng đối ứng phải có lần gốc; lần xuất không thành cộng ở lô nào
          + (select count(*) from mv where mv.for_op is null and ((mv.kind in ('opening', 'purchase', 'borrow_in', 'transfer_in', 'direct_in') and mv.sl <= 0)
                or (mv.kind in ('borrow_return', 'spoiled', 'gift', 'sample', 'supplier_return', 'transfer_out', 'sale') and mv.sl >= 0)))
          + (select count(*) from mv where mv.for_op is not null and not exists (select 1 from mv g where g.op_id = mv.for_op and g.for_op is null and g.sku = mv.sku))
          + (select count(*) from (select mv.goc, mv.sku from mv where mv.for_op is null group by 1, 2 having bool_and(mv.sl <= 0)) x join lg on lg.goc = x.goc and lg.sku = x.sku where lg.sl > 0)
          -- 3. từng dòng đơn, từng sản phẩm: kho đang giữ đúng số tính lại từ đơn
          + (select count(*) from le_ra full join dang_giu using (dong, sku) where coalesce(le_ra.sl, 0) <> coalesce(dang_giu.sl, 0))
          -- lần giao hiện tại phải có trừ kho: giao sau khi bật kho (theo ngày giao), từng trừ kho ở lần giao trước, hoặc xưởng giao thẳng
          + (select count(*) from dh join public.stock_products p on p.sku = dh.sku
              where dh.da_di and not dh.tru and dh.removed_at is null
                and (exists (select 1 from ban where ban.dong = dh.id) or exists (select 1 from lo where lo.order_line_id = dh.id and lo.delivery_no = dh.lan)
                     or (dh.delivered_at > p.created_at + interval '1 minute' and coalesce(dh.delivery_on, (dh.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date) >= p.started_on)))
          -- mỗi lần giao trừ đúng số đặt, một lần
          + (select count(*) from dh join ban on ban.dong = dh.id and ban.lan = dh.lan where dh.da_di and ban.sl <> -dh.qty_ordered)
          -- 4. lần đếm: số trên sổ lúc đó, phần bù
          + (select count(*) from mv left join bu_dem on bu_dem.op_id = mv.op_id and bu_dem.sku = mv.sku
              where mv.counted_qty is not null and (mv.book_qty <> mv.truoc_do or mv.counted_qty - mv.book_qty <> coalesce(bu_dem.sl, 0)))
          + (select count(*) from mv where mv.kind = 'count' and mv.counted_qty is null and mv.source_id is null
                and not exists (select 1 from mv x where x.op_id = mv.op_id and x.sku = mv.sku and x.counted_qty is not null))
          -- sửa đơn sau khi đếm: phần bù ngược đúng bằng phần sửa
          + (select count(*) from (select sua_sau_dem.source_id, sua_sau_dem.sku, -sum(sua_sau_dem.sl) sl from sua_sau_dem group by 1, 2) t full join bu using (source_id, sku) where coalesce(t.sl, 0) <> coalesce(bu.sl, 0))
          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
          + (select count(*) from sua_sau_dem t where t.kind = 'sale_undo' and t.sl > 0 and exists (select 1 from lan_dua_ve u where u.order_id = t.order_id and u.so = t.lan)
                and 1 <> (select count(*) from public.stock_reviews r where r.kind = 'undo' and r.answer = 'ask' and r.order_line_id = t.dong and r.sku = t.sku and r.delivery_no = t.lan and r.qty = t.sl))
          + (select count(*) from public.stock_reviews r where r.answer = 'ask'
                and coalesce((select sum(mv.sl) from mv where mv.goc = r.count_op and mv.kind = 'count'), 0) <> case when exists (select 1 from public.stock_reviews y where y.count_op = r.count_op and y.answer = 'yes') then 0 else -r.qty end)
          + (select count(*) from public.stock_reviews r where r.kind = 'undo' and r.answer <> 'ask'
                and not exists (select 1 from public.stock_reviews h where h.count_op = r.count_op and h.answer = 'ask' and (h.order_line_id, h.sku, h.delivery_no, h.qty) = (r.order_line_id, r.sku, r.delivery_no, r.qty)))
          + (select count(*) from public.stock_reviews r where r.kind = 'wrong_item' and r.answer = 'yes'
                and r.qty <> coalesce((select sum(mv.sl) from mv where mv.source_id = r.id and mv.dong = r.order_line_id and mv.sku = r.sku), 0))
          -- 5. giao thẳng: số nhận của xưởng = số đã giao khách, từng dòng đơn, từng lần giao, dù phần đó đang ghi ở lô nào (Codex soát b0efd1b mục 3, 26/12/2026)
          + (select count(*) from (   -- gộp một lần thay cho nối bảng: máy chủ đoán sai số dòng thì nối bảng rất chậm
                select t.dong, t.lan, t.sku from (select thang.dong, thang.lan, thang.sku, thang.nhan, 0 giao, thang.bo, true co from thang
                  union all select da_giao.dong, da_giao.lan, da_giao.sku, 0, da_giao.sl, false, false from da_giao) t
                 group by 1, 2, 3 having bool_or(t.co) and not bool_or(t.bo) and sum(t.nhan) <> sum(t.giao)) t)
          -- lần giao thẳng bị bỏ sau khi hàng của nó về kho và đã kiểm đếm (Codex soát b0efd1b mục 4, 26/12/2026)
          + (select count(*) from (select mv.id, mv.sku, mv.lot_id from mv where mv.kind = 'direct_in' and mv.for_op is not null) b join lo on lo.id = b.lot_id
               join ve_dau v on v.dong = lo.order_line_id and v.lan = lo.delivery_no and v.sku = b.sku where exists (select 1 from dem_kho k where k.sku = b.sku and k.id > v.dau and k.id < b.id))
          -- hai vế bù nhau: chuyển loại, gán lô, vay chuyển mua
          + (select count(*) from (select mv.goc from mv where mv.kind in ('transfer_out', 'transfer_in') group by 1
                having sum(mv.sl) <> 0 or array_agg(-mv.sl order by mv.sl) filter (where mv.kind = 'transfer_out' and mv.for_op is null)
                    is distinct from array_agg(mv.sl order by mv.sl desc) filter (where mv.kind = 'transfer_in' and mv.for_op is null)) t)
          + (select count(*) from (select mv.op_id from mv where mv.kind = 'assign' group by mv.op_id, mv.for_op, mv.sku having sum(mv.sl) <> 0) t)
          + (select count(*) from (select mv.op_id from mv where mv.kind = 'borrow_buy' group by mv.op_id, mv.lot_id having sum(mv.sl) <> 0 or count(*) <> 2 or count(mv.borrow_lot_id) <> 1 or count(mv.supplier_id) <> 1) t)
          -- lần đã bỏ về đúng 0 ở từng lô, từng lần vay
          + (select count(*) from bo join lg on lg.goc = bo.goc where lg.sl <> 0)
          + (select count(*) from (select mv.goc from mv join bo on bo.goc = mv.goc where mv.borrow_lot_id is not null group by mv.goc, mv.borrow_lot_id having sum(mv.sl) <> 0) t)
          -- không trả quá số đã vay; không trả xưởng quá số đã nhận
          + (select count(*) from lo left join theo_lo v on v.lot_id = lo.id and v.kind = 'borrow_in' left join (select mv.borrow_lot_id, sum(mv.sl) sl from mv where mv.borrow_lot_id is not null group by 1) t on t.borrow_lot_id = lo.id
              where lo.source = 'borrow' and coalesce(v.sl, 0) + coalesce(t.sl, 0) < 0)
          + (select count(*) from (select mv.lot_id from mv join lo on lo.id = mv.lot_id and lo.source in ('opening', 'purchase', 'direct')
                where mv.kind in ('opening', 'purchase', 'direct_in', 'direct_fix', 'supplier_return') group by 1 having sum(mv.sl) < 0) t)
          -- 6. sản phẩm đang theo dõi so với nhật ký (bảng này không có cột id nên so riêng)
          + (select count(*) from (select distinct on (h.row_key) h.row_key, h.new_data from public.audit_log h where h.table_name = 'stock_products' order by h.row_key, h.id desc) h
               left join public.stock_products p on p.sku = h.row_key where p.sku is null or jsonb_populate_record(p, h.new_data) is distinct from p)
          + (select count(*) from (select h.row_key from public.audit_log h where h.table_name = 'stock_products' group by 1 having count(*) > 1) h),
          (select count(*) from public.stock_products p where not exists (select 1 from public.audit_log h where h.table_name = 'stock_products' and h.row_key = p.sku and h.action = 'insert'))
          into n, thieu;

      -- ---------------------------------------------------------------- A13 nợ nhà cung cấp
      when 'A13' then
        with gia_lo as materialized (select distinct on (k.lot_id) k.lot_id, k.unit_cost from public.stock_lot_costs k order by k.lot_id, k.id desc),
        nhan as (   -- số nhận còn lại của từng lô với từng NCC
          select l.id lot_id, l.supplier_id, m.qty from public.stock_lots l join public.suppliers s on s.id = l.supplier_id join public.stock_moves m on m.lot_id = l.id
           where l.received_on >= s.started_on and m.kind in ('purchase', 'direct_in', 'direct_fix')   -- nhập trước ngày bắt đầu: đã nằm trong nợ đầu kỳ
          union all select m.borrow_lot_id, m.supplier_id, -m.qty from public.stock_moves m where m.kind = 'borrow_buy' and m.borrow_lot_id is not null and m.supplier_id is not null
          union all select m.lot_id, m.supplier_id, m.qty from public.stock_moves m where m.kind = 'supplier_return' and m.supplier_id is not null),
        no_lo as materialized (select t.lot_id, t.supplier_id, t.qty, g.unit_cost from (select nhan.lot_id, nhan.supplier_id, sum(nhan.qty) qty from nhan group by 1, 2) t left join gia_lo g on g.lot_id = t.lot_id),
        no_mon as materialized (
          select coalesce(i.root_id, i.id) goc, min(i.supplier_id::text)::uuid supplier_id, sum(i.qty) qty, (array_agg(i.unit_cost order by i.id desc) filter (where i.unit_cost is not null))[1] unit_cost,
                 count(distinct (i.supplier_id, i.order_line_id, i.delivery_no, i.sku)) so_nhom
            from public.supplier_items i group by 1),
        mon_le_ra as (   -- điều chỉnh sang sản phẩm chưa theo dõi kho, trên dòng do NCC giao thẳng
          select x.id, x.order_line_id, x.sku, x.qty_change, d.supplier_id, d.delivery_no
            from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
            join public.stock_lots d on d.order_line_id = l.id and d.source = 'direct' and d.sku = l.sku
             and d.delivery_no = 1 + (select count(*) from public.delivery_reversals u where u.order_id = o.id and u.kind = 'undo_delivery' and u.status = 'approved')
            join public.suppliers s on s.id = d.supplier_id and s.started_on <= d.received_on
           where x.status = 'approved' and x.kind in ('short', 'wrong_item', 'entry_fix') and x.sku <> l.sku and x.qty_change <> 0
             and to_jsonb(x) ->> 'nguon' is distinct from 'kho'   -- phần chủ ghi là lấy từ kho thì xưởng không giao
             and not exists (select 1 from public.stock_products p where p.sku = x.sku and p.created_at <= o.delivered_at and coalesce(o.delivery_on, p.started_on) >= p.started_on)),
        tay as (select m.*, exists (select 1 from public.supplier_moves b where b.for_id = m.id) da_bo from public.supplier_moves m where m.lot_id is null and m.item_id is null)
        select
          -- 1. nợ từng lô. Chưa có giá: chưa được ghi đồng nào
          (select count(*) from (select no_lo.lot_id, no_lo.supplier_id, coalesce(round(no_lo.qty * no_lo.unit_cost), 0) phai from no_lo) t
             full join (select m.lot_id, m.supplier_id, sum(m.amount) dang from public.supplier_moves m where m.lot_id is not null group by 1, 2) x using (lot_id, supplier_id)
            where coalesce(t.phai, 0) <> coalesce(x.dang, 0))
          -- giá lô: tồn đầu, nhập, xưởng giao thẳng, vay chuyển mua đều phải ghi giá trong chính lần đó (lô xưởng giao nhầm thì chờ giá); một lần ghi một giá
          + (select count(*) from public.stock_moves m where m.for_op is null and m.source_id is null
                and (m.kind in ('opening', 'purchase', 'direct_in') or (m.kind = 'borrow_buy' and m.borrow_lot_id is not null))
                and not exists (select 1 from public.stock_lot_costs k where k.lot_id = m.lot_id and k.op_id = m.op_id))
          + (select count(*) from (select k.op_id from public.stock_lot_costs k group by k.op_id, k.lot_id having count(*) > 1) t)
          -- trả xưởng: đúng NCC của lô
          + (select count(*) from public.stock_moves m join public.stock_lots l on l.id = m.lot_id where m.kind = 'supplier_return' and l.supplier_id is not null and m.supplier_id is distinct from l.supplier_id)
          -- 2. hàng giao nhầm chưa theo dõi kho: đủ món, đúng số, đúng nợ
          + (select count(*) from mon_le_ra t full join (select i.* from public.supplier_items i where i.adjustment_id is not null) i on i.adjustment_id = t.id
              where t.id is null or i.id is null or (t.order_line_id, t.sku, t.qty_change, t.supplier_id, t.delivery_no) is distinct from (i.order_line_id, i.sku, i.qty, i.supplier_id, i.delivery_no))
          + (select count(*) from no_mon where no_mon.so_nhom <> 1)
          + (select count(*) from no_mon full join (select m.item_id goc, m.supplier_id, sum(m.amount) dang from public.supplier_moves m where m.item_id is not null group by 1, 2) x using (goc, supplier_id)
              where coalesce(round(no_mon.qty * no_mon.unit_cost), 0) <> coalesce(x.dang, 0))
          -- 3. dòng ghi tay
          + (select count(*) from tay join public.suppliers s on s.id = tay.supplier_id
              where tay.moved_on < s.started_on or (tay.kind = 'opening' and tay.moved_on <> s.started_on)
                 or (tay.for_id is null and ((tay.kind = 'payment' and tay.amount >= 0) or (tay.kind in ('goods', 'refund') and tay.amount <= 0) or tay.kind like 'lot\_%' or tay.kind = 'item')))
          + (select count(*) from tay left join public.supplier_moves g on g.id = tay.for_id
              where tay.for_id is not null and (g.id is null or g.for_id is not null or g.lot_id is not null or g.item_id is not null
                 or (tay.amount, tay.supplier_id, tay.moved_on, tay.kind, tay.method) is distinct from (-g.amount, g.supplier_id, g.moved_on, g.kind, g.method)))
          + (select count(*) from (select tay.op_id from tay group by 1 having count(*) > 1) t)
          + (select count(*) from (select tay.for_id from tay where tay.for_id is not null group by 1 having count(*) > 1) t)
          + (select count(*) from (select tay.supplier_id from tay where tay.kind = 'opening' and tay.for_id is null and not tay.da_bo group by 1 having count(*) > 1) t)
          -- 4. số màn hình đọc: tổng nợ, và số khoản chờ giá (đếm riêng, không coi là 0 đồng)
          + (select count(*) from public.suppliers s
              where private.supplier_balance(s.id) is distinct from coalesce((select sum(m.amount) from public.supplier_moves m where m.supplier_id = s.id), 0)
                 or private.supplier_waiting(s.id) is distinct from (select count(*) from no_lo where no_lo.supplier_id = s.id and no_lo.qty <> 0 and no_lo.unit_cost is null)
                                                                  + (select count(*) from no_mon where no_mon.supplier_id = s.id and no_mon.qty <> 0 and no_mon.unit_cost is null))
          into n;
      end case;

      -- ---------------------------------------------------------------- từng dòng tiền so với nhật ký thay đổi$b$];
begin
  for i in 0 .. 3 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
