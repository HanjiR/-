-- Kho thành phẩm, bước 2 (chủ DUYỆT 22/12/2026, docs/kho-thanh-pham.md mục 1): gắn kho với đơn hàng, và giao thẳng từ xưởng.
-- orders_after và mọi hàm tiền giữ nguyên từng chữ. Kho chỉ ĐỌC đơn, điều chỉnh, hàng hoàn về, yêu cầu hủy việc giao.
-- Ba chỗ gắn, chạy SAU phần tiền: orders.zz_stock, order_adjustments và returned_goods đều có zz_stock_ins, zz_stock_upd.
-- Đơn không có sản phẩm nào bật kho: thoát ngay, không khóa, không thêm dòng nào.
--
-- Cách làm: lúc giao thì trừ. Sau đó mỗi khi đơn đổi, tính lại số lẽ ra đã xuất của từng dòng đơn (stock_order_want), so với sổ kho,
-- ghi đúng phần chênh. Nhờ vậy chạy lại bao nhiêu lần cũng không trừ thừa.
--
-- Đơn giao trước khi bật kho (so ngày giao với ngày bắt đầu, không so giờ bấm giao): không trừ, sửa đơn không đụng kho;
-- chỉ khi khách trả hàng bán lại được sau ngày bật thì hàng về thành một lô mới, giá vốn theo đơn.
--
-- Sửa đơn sau khi đã kiểm đếm (giao thiếu, giao nhầm, sửa ghi sai, đưa về chưa giao, hủy vì hàng chưa đi): số đếm đã gồm phần sai đó,
-- nên kho ghi thêm một dòng 'count' ngược lại: tồn không đổi, giá vốn của đơn vẫn đúng. Hàng khách trả về thì luôn cộng.
-- Riêng "đưa về chưa giao": hàng có thể đã về thật sau lần đếm, nên máy chủ ghi thêm một câu hỏi cho chủ (mục 7b).
--
-- Thứ tự khóa: đơn, dòng đơn, khách, rồi mới đến sản phẩm trong kho (theo mã). Kho luôn khóa sau cùng.

-- 0. Hàng ghi thêm lấy từ đâu (Antigravity soát 6d8caa8 mục A3, chủ DUYỆT 25/12/2026) ------------------------------------
-- Đơn có hàng xưởng giao thẳng: "Thêm sản phẩm quên ghi" phải nói rõ hàng lấy từ kho hay do đúng xưởng của dòng đơn đó giao. Không nói thì từ chối, không đoán.
--   kho   trừ tồn, không đụng nợ xưởng;   xuong  xưởng của dòng đơn (order_line_id) giao thêm: như cách tính trước nay;
--   trống dùng cho mọi điều chỉnh khác (trả hàng, đổi giá, giao thiếu, giao nhầm) và cho đơn không có hàng giao thẳng: như trước nay.
alter table public.order_adjustments add column nguon text;
alter table public.order_adjustments add constraint order_adjustments_nguon check (nguon is null or (nguon in ('kho', 'xuong') and kind = 'entry_fix'));
comment on column public.order_adjustments.nguon is 'Sửa ghi sai trên đơn có hàng xưởng giao thẳng: phần này lấy từ kho (kho) hay do xưởng của dòng đơn giao (xuong). Trống: không cần nói.';

-- 1. Hàm dùng chung ------------------------------------------------------------------------------------------------
-- Khóa mọi sản phẩm có kho liên quan đến đơn. Trả về false nếu không có sản phẩm nào: không làm gì.
create or replace function private.stock_order_lock(p_order uuid, p_ncc uuid[] default '{}') returns boolean
language plpgsql security definer set search_path = '' as $$
declare k text[];
begin
  select array_agg(s.sku) into k from public.stock_products s where s.sku in (
    select l.sku from public.order_lines l where l.order_id = p_order
    union select a.sku from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = p_order
    union select g.sku from public.returned_goods g where g.order_id = p_order
    union select m.sku from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order);
  if k is null then
    return false;
  end if;
  perform 1 from public.customers c where c.id = (select o.customer_id from public.orders o where o.id = p_order) for update;
  perform 1 from public.stock_products s where s.sku = any (k) order by s.sku collate "C" for update;
  -- NCC của các lô giao thẳng trong đơn (và p_ncc: NCC sắp giao): khóa sau sản phẩm, cả nhóm một lần theo mã, để hai đơn nhiều NCC không khóa chéo.
  perform private.supplier_lock_all(array(select d.supplier_id from public.stock_lots d join public.order_lines l on l.id = d.order_line_id where l.order_id = p_order and d.supplier_id is not null) || p_ncc);
  return true;
end $$;

-- Lần giao thứ mấy: 1 + số lần đã đưa về chưa giao.
create or replace function private.stock_delivery_no(p_order uuid) returns smallint
language sql stable security definer set search_path = '' as $$
  select (1 + count(*))::smallint from public.delivery_reversals d where d.order_id = p_order and d.kind = 'undo_delivery' and d.status = 'approved' $$;

-- Xuất cho một dòng đơn: lô trong p_first trước, rồi lô trong p_then, rồi lô cũ trước; thiếu thì phần còn lại không có lô.
create or replace function private.stock_order_take(p_kind text, p_line uuid, p_no smallint, p_source uuid, p_sku text, p_qty numeric,
                                                    p_first uuid[] default '{}', p_then uuid[] default '{}', p_kho boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare op uuid := gen_random_uuid(); h text := private.stock_hash('don', p_source::text); td date := private.vn_today(); l record; need numeric := p_qty; x numeric;
begin
  for l in select o.lot_id, o.con from private.stock_open_lots(p_sku) with ordinality o(lot_id, con, tt)
            order by case when o.lot_id = any (p_first) then 0 when o.lot_id = any (p_then) then 1 else 2 end, o.tt loop
    exit when need = 0;
    x := least(need, l.con);
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id, tu_kho)
    values (op, h, p_kind, td, p_sku, l.lot_id, -x, p_line, p_no, p_source, p_kho);
    need := need - x;
  end loop;
  if need > 0 then
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id, tu_kho)
    values (op, h, p_kind, td, p_sku, null, -need, p_line, p_no, p_source, p_kho);
  end if;
end $$;

-- Trả lại kho phần một dòng đơn đang giữ: lần xuất sau trước; trong một lần: phần chưa có lô, rồi lô mới trước. Hàng về đúng lô đã xuất.
-- Trả về số chưa trả được (dòng đơn không giữ đủ). p_kho: phần lấy từ kho của dòng xưởng giao thẳng; hai phần không trả lẫn của nhau.
create or replace function private.stock_order_give(p_kind text, p_line uuid, p_no smallint, p_source uuid, p_sku text, p_qty numeric, p_kho boolean default false) returns numeric
language plpgsql security definer set search_path = '' as $$
declare op uuid := gen_random_uuid(); h text := private.stock_hash('don', p_source::text); g record; need numeric := p_qty; x numeric;
begin
  for g in select y.op, y.lot_id, y.q from (
             select coalesce(m.for_op, m.op_id) as op, m.lot_id, sum(m.qty) as q from public.stock_moves m
              where m.sku = p_sku and coalesce(m.for_op, m.op_id) in (
                      select k.op_id from public.stock_moves k where k.order_line_id = p_line and k.sku = p_sku and k.for_op is null and k.tu_kho = p_kho)
              group by 1, 2 having sum(m.qty) < 0) y left join public.stock_lots l on l.id = y.lot_id
            -- Bớt số đã giao thì trả về lô đã xuất bán; bỏ dòng hàng hỏng thì trả về lô đã trừ phần hỏng. Không lấy lẫn của nhau khi còn đúng loại.
            -- Sửa bớt số xưởng giao thẳng: trả vào đúng lô xưởng của dòng, lần giao này trước, để bớt được số nhận (Codex soát b0efd1b mục 3, 26/12/2026).
            order by (p_kind = 'sale_fix' and not p_kho and l.source is not distinct from 'direct' and l.order_line_id = p_line and l.delivery_no = p_no) desc nulls last,
                     exists (select 1 from public.stock_moves k where k.op_id = y.op and k.kind = 'return_spoiled') = (p_kind = 'return_spoiled') desc,
                     (select min(k.id) from public.stock_moves k where k.op_id = y.op) desc, l.received_on desc nulls first, l.seq desc loop
    exit when need = 0;
    x := least(need, -g.q);
    insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id, tu_kho)
    values (op, h, g.op, p_kind, private.vn_today(), p_sku, g.lot_id, x, p_line, p_no, p_source, p_kho);
    need := need - x;
  end loop;
  return need;
end $$;

-- 2. Lúc đơn sang Đã giao ---------------------------------------------------------------------------------------------
create or replace function private.stock_order_deliver(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare no smallint; l record; d uuid;
begin
  if not private.stock_order_lock(p_order) then
    return;
  end if;
  no := private.stock_delivery_no(p_order);
  for l in select ln.id, ln.sku, ln.qty_ordered, coalesce(o.delivery_on, private.vn_today()) >= s.started_on as tinh
             from public.order_lines ln join public.orders o on o.id = ln.order_id join public.stock_products s on s.sku = ln.sku
            where ln.order_id = p_order and ln.removed_at is null
            -- Dòng giao thẳng trừ trước: lô của nó đã vào sổ, để sau thì dòng khác cùng sản phẩm lấy mất (Codex soát a378963 mục 2).
            order by exists (select 1 from public.stock_lots x where x.order_line_id = ln.id and x.delivery_no = no and x.source = 'direct') desc,
                     ln.sku collate "C", ln.created_at, ln.id loop
    select x.id into d from public.stock_lots x where x.order_line_id = l.id and x.delivery_no = no and x.source = 'direct';
    if d is not null then
      -- Giao thẳng từ xưởng: đúng lô của dòng này.
      insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id)
      values (gen_random_uuid(), private.stock_hash('don', p_order::text), 'sale', private.vn_today(), l.sku, d, -l.qty_ordered, l.id, no, p_order);
    elsif l.tinh or exists (select 1 from public.stock_moves m where m.order_line_id = l.id and m.kind = 'sale') then
      -- Đơn đã từng trừ kho rồi đưa về chưa giao: giao lại thì luôn trừ, dù ngày giao bị sửa lùi.
      perform private.stock_order_take('sale', l.id, no, p_order, l.sku, l.qty_ordered);
    end if;
  end loop;
end $$;

-- Số khách còn giữ của một sản phẩm trên dòng đơn do xưởng giao thẳng, chia theo nguồn (Codex soát b0efd1b mục 1, 26/12/2026). MỘT chỗ tính duy nhất, app chỉ hiện.
-- Diễn lại các điều chỉnh đã duyệt theo thứ tự duyệt: khách trả thì trừ phần xưởng giao trước, hết mới tới phần lấy từ kho; điều chỉnh khác vào đúng nguồn đã ghi.
-- tra_kho: trong lần trả p_tra, bao nhiêu là của phần lấy từ kho. Không tính phần hàng hỏng khách chịu (customer_bears): không sửa bớt được, không đụng kho.
create or replace function private.stock_source_left(p_line uuid, p_sku text, p_tra uuid default null) returns table (xuong numeric, kho numeric, tra_kho numeric)
language plpgsql stable security definer set search_path = '' as $$
declare a record; x numeric;
begin
  select case when l.sku = p_sku then l.qty_ordered else 0 end into xuong from public.order_lines l where l.id = p_line;
  kho := 0; tra_kho := 0;
  for a in select y.id, y.kind, y.qty_change as q, y.nguon from public.order_adjustments y
            where y.order_line_id = p_line and y.sku = p_sku and y.status = 'approved' and y.kind in ('short', 'wrong_item', 'entry_fix', 'return')
            order by coalesce(y.approved_at, y.created_at), y.created_at, y.id loop
    if a.kind = 'return' then
      x := least(-a.q, greatest(xuong, 0));
      xuong := xuong - x; kho := kho + a.q + x;
      if a.id = p_tra then tra_kho := -a.q - x; end if;
    elsif a.nguon = 'kho' then kho := kho + a.q;
    else xuong := xuong + a.q;
    end if;
  end loop;
  return next;
end $$;

-- 3. Số lẽ ra đã xuất của từng dòng đơn, tính từ đơn hiện tại ------------------------------------------------------------
-- "Đã trừ" = lần giao đó có dòng 'sale' trong sổ kho. Sản phẩm giao nhầm sang (khác sản phẩm của dòng) thì so ngày và giờ giao với lúc bật kho.
-- kho: phần của want ghi thêm là "lấy từ kho" trên dòng xưởng giao thẳng (order_adjustments.nguon); dòng khác luôn 0 vì cả dòng đã là hàng kho.
create or replace function private.stock_order_want(p_order uuid) returns table (line_id uuid, sku text, want numeric, kho numeric)
language sql stable security definer set search_path = '' as $$
  with o as (
    select x.id, x.status, x.delivered_at, x.delivery_on, private.stock_delivery_no(x.id) as no, c.id as cancel_id,
           -- Đơn đang tính là đã xuất: đã giao, hoặc hủy cả đơn mà hàng đã đi.
           (x.status = 'delivered' or (c.id is not null and c.cancel_kind is distinct from 'before_delivery')) as da_di,
           coalesce(c.cancel_kind = 'before_delivery', false) as chua_di
      from public.orders x left join public.delivery_reversals c on c.order_id = x.id and c.kind = 'cancel_order' and c.status = 'approved'
     where x.id = p_order),
  sale as (select distinct m.order_line_id, m.delivery_no from public.stock_moves m join public.order_lines l on l.id = m.order_line_id
            where l.order_id = p_order and m.kind = 'sale'),
  undo as (select d.id, row_number() over (order by d.decided_at, d.created_at, d.id) as no from public.delivery_reversals d
            where d.order_id = p_order and d.kind = 'undo_delivery' and d.status = 'approved'),
  ln as (select l.id, l.sku, l.qty_ordered, exists (select 1 from sale s, o where s.order_line_id = l.id and s.delivery_no = o.no) as tru,
                exists (select 1 from public.stock_lots d, o where d.order_line_id = l.id and d.delivery_no = o.no) as thang
           from public.order_lines l where l.order_id = p_order),
  rg as (select g.id, g.order_line_id, g.condition, g.qty, g.adjustment_id, g.reversal_id, g.created_at, coalesce(a.sku, g.sku) as sku
           from public.returned_goods g left join public.order_adjustments a on a.id = g.adjustment_id where g.order_id = p_order and g.voided_at is null),
  -- Từng khoản: dòng, sản phẩm, số, và có thuộc phần "đã trừ" không (phần đó không xuống dưới 0).
  k as (
    select ln.id as line_id, ln.sku, ln.qty_ordered as q, true as tru, false as kho from ln, o where o.da_di and ln.tru
    union all
    select ln.id, a.sku, a.qty_change, true, ln.thang and a.nguon is not distinct from 'kho' from o, ln join public.order_adjustments a on a.order_line_id = ln.id join public.stock_products s on s.sku = a.sku
     where o.da_di and a.status = 'approved' and a.kind in ('short', 'wrong_item', 'entry_fix')
       and case when a.sku = ln.sku then ln.tru else s.created_at <= o.delivered_at and coalesce(o.delivery_on, s.started_on) >= s.started_on end
    union all
    -- Hàng về bán lại được: chỉ khi hàng đã đi. Đưa về chưa giao và hủy vì hàng chưa đi thì đã cộng lại hết rồi.
    select ln.id, g.sku, -g.qty, x.tru, false from o, ln join rg g on g.order_line_id = ln.id join public.stock_products s on s.sku = g.sku
     cross join lateral (select case when g.sku = ln.sku then ln.tru else s.created_at <= o.delivered_at and coalesce(o.delivery_on, s.started_on) >= s.started_on end as tru) x
     where o.da_di and g.condition = 'resell' and (g.adjustment_id is not null or g.reversal_id = o.cancel_id) and (x.tru or g.created_at >= s.created_at)
    union all
    -- Hàng về hỏng: trừ ra khi hàng đã được cộng lại hết, hoặc đơn chưa từng trừ kho.
    select ln.id, g.sku, g.qty, true, false from o, ln join rg g on g.order_line_id = ln.id join public.stock_products s on s.sku = g.sku
     where g.condition = 'discard' and (
           -- Đưa về chưa giao sau khi đã đếm kho: chỉ trừ khi chủ đã trả lời Có. Chưa trả lời hoặc Không thì hàng về chưa hề được cộng vào tồn.
           exists (select 1 from undo u join sale x on x.delivery_no = u.no where u.id = g.reversal_id and x.order_line_id = ln.id
                     and not exists (select 1 from public.stock_reviews h where h.answer = 'ask' and h.order_line_id = ln.id and h.sku = g.sku and h.delivery_no = u.no
                                        and not exists (select 1 from public.stock_reviews y where y.count_op = h.count_op and y.answer = 'yes')))
        or (o.chua_di and ln.tru and (g.adjustment_id is not null or g.reversal_id = o.cancel_id))
        or (g.adjustment_id is null and g.reversal_id is null and g.created_at >= s.created_at))
    union all
    -- Sản phẩm giao nhầm của đơn hủy vì giao không thành, chủ đã trả lời "Có, hàng về kho".
    select v.order_line_id, v.sku, -v.qty, true, false from o join public.stock_reviews v on v.order_id = o.id
     where o.da_di and v.kind = 'wrong_item' and v.answer = 'yes' and v.delivery_no = o.no)
  select k.line_id, k.sku, greatest(coalesce(sum(k.q) filter (where k.tru), 0), 0) + coalesce(sum(k.q) filter (where not k.tru), 0),
         coalesce(sum(k.q) filter (where k.kho), 0) from k group by 1, 2 $$;

-- Hàng khách trả đã được trả tiếp cho xưởng thì không bỏ dòng hàng về, không hủy đơn vì "hàng chưa đi" được: phải bỏ lần trả xưởng trước
-- (chủ DUYỆT 23/12/2026). Nếu không, số trả xưởng thành lớn hơn số đã nhận. p_source: dòng hàng về đang bỏ; null: hủy cả đơn.
--   Lô tạo ra từ chính lần khách trả: cứ còn lần trả xưởng nào là chặn, vì bỏ rồi thì lô không còn số nhận.
--   Hàng về lại lô xưởng đã giao: chặn khi lô không còn đủ số đang bỏ, và lô có lần trả xưởng ghi sau lúc hàng về.
create or replace function private.stock_goods_guard(p_line uuid, p_sku text, p_source uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from (select m.lot_id, min(m.id) as id, sum(m.qty) as q from public.stock_moves m
                    where m.order_line_id = p_line and m.sku = p_sku and m.kind = 'sale_return' and m.qty > 0 and m.lot_id is not null
                      and (p_source is null or m.source_id = p_source) group by 1) v
      join public.stock_lots l on l.id = v.lot_id
     cross join lateral (select l.source = 'order_return' and v.id = (select min(f.id) from public.stock_moves f where f.lot_id = l.id) as rieng) z
     where (z.rieng or (p_source is not null and (select sum(c.qty) from public.stock_moves c where c.lot_id = l.id) < v.q))
       and exists (select 1 from public.stock_moves k where k.lot_id = l.id and k.kind = 'supplier_return' and k.for_op is null and k.id > v.id
                      and not exists (select 1 from public.stock_moves b where b.for_op = k.op_id and b.kind = 'supplier_return'))) then
    raise exception 'HH86_STOCK_GOODS_SENT';
  end if;
end $$;

-- 4. Ghi phần chênh ---------------------------------------------------------------------------------------------------
--   p_mode: 'fix'  điều chỉnh đơn (giao thiếu, giao nhầm, sửa ghi sai);  'undo'  đưa về chưa giao, hủy cả đơn;
--           'goods' ghi hàng hoàn về;  'unvoid' bỏ dòng hàng hoàn về.
create or replace function private.stock_order_sync(p_order uuid, p_mode text, p_source uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; q numeric; con numeric; no smallint; first_sale bigint; dem boolean; d public.stock_lots; op uuid; h text; lid uuid; c bigint; rop uuid; kd text;
begin
  if not private.stock_order_lock(p_order) then
    return;
  end if;
  h := private.stock_hash('don', p_source::text);
  -- Lần giao gần nhất có trừ kho.
  select max(m.delivery_no) into no from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order and m.kind = 'sale';
  select min(m.id) into first_sale from public.stock_moves m join public.order_lines l on l.id = m.order_line_id
   where l.order_id = p_order and m.kind = 'sale' and m.delivery_no = no;
  no := coalesce(no, private.stock_delivery_no(p_order));
  for r in with w as (select * from private.stock_order_want(p_order)),
                -- co: đang giữ; hk: trong đó phần lấy từ kho của dòng xưởng giao thẳng; fk: phần đó do điều chỉnh ghi vào; vk: phần đó đã về kho ở đúng lần p_source.
                a as (select m.order_line_id as line_id, m.sku, -sum(m.qty) as co, coalesce(-sum(m.qty) filter (where m.tu_kho), 0) as hk,
                             coalesce(-sum(m.qty) filter (where m.tu_kho and m.kind = 'sale_fix'), 0) as fk,
                             coalesce(sum(m.qty) filter (where m.tu_kho and m.source_id = p_source and m.qty > 0), 0) as vk
                        from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order group by 1, 2),
                c as (select line_id, sku, coalesce(w.want, 0) - coalesce(a.co, 0) as tong, coalesce(w.kho, 0) - coalesce(a.fk, 0) as sua, coalesce(a.co, 0) - coalesce(a.hk, 0) as hx,
                             coalesce(a.hk, 0) as hk, coalesce(a.vk, 0) as vk from w full join a using (line_id, sku)),
                -- Hàng về của lần trả nào thì chia nguồn đúng như lần trả đó (private.stock_source_left): tv = phần kho của lần trả mà hàng chưa về kho, nv = phần xưởng.
                g as (select y.* from public.returned_goods y where p_mode = 'goods' and y.id = p_source and y.adjustment_id is not null),
                v as (select g.order_line_id as line_id, b.sku, f.tra_kho - z.k as tv, -b.qty_change - f.tra_kho - z.x as nv from g join public.order_adjustments b on b.id = g.adjustment_id
                       cross join lateral private.stock_source_left(g.order_line_id, b.sku, b.id) f
                       cross join lateral (select coalesce(sum(m.qty) filter (where m.tu_kho), 0) as k, coalesce(sum(m.qty) filter (where not m.tu_kho), 0) as x from public.stock_moves m
                                            where m.order_line_id = g.order_line_id and m.sku = b.sku and m.source_id in (select y.id from public.returned_goods y where y.adjustment_id = b.id)) z),
                -- Chia phần chênh cho hai nguồn. Điều chỉnh: đúng nguồn đã ghi. Hàng về của lần trả: như trên. Hàng về khác (hủy đơn): phần xưởng trước, hết mới đến phần lấy từ kho.
                -- Bỏ dòng hàng về: đúng phần lần đó đã trả lại. Dòng không phải giao thẳng thì hk, sua, vk luôn 0: như trước nay.
                e as (select c.*, case when p_mode = 'fix' and (select o.status = 'delivered' from public.orders o where o.id = p_order) then c.sua
                                       when c.tong < 0 and v.tv is not null then -least(c.hk, greatest(v.tv, 0), greatest(-c.tong - greatest(v.nv, 0), 0))
                                       when c.tong < 0 then -least(c.hk, greatest(-c.tong - greatest(c.hx, 0), 0))
                                       when p_mode = 'unvoid' then least(c.tong, c.vk) else 0 end as tk from c left join v using (line_id, sku))
           select e.line_id, e.sku, x.kho, x.lech, e.hk from e cross join lateral (values (false, e.tong - e.tk), (true, e.tk)) x(kho, lech)
            where x.lech <> 0 order by e.sku collate "C", e.line_id, x.lech, x.kho loop
    q := abs(r.lech);
    -- Giao thẳng: hàng không qua kho, nên sửa số đã giao là sửa cả số nhận của xưởng; tồn trong kho không đổi.
    d := null;
    if p_mode = 'fix' and not r.kho then
      select x.* into d from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no order by (x.sku = r.sku) desc, x.seq limit 1;
    end if;
    -- Đã đếm kho từ sau lần giao: số đếm đã gồm phần đang sửa. Hàng giao thẳng thì không nằm trong số đếm.
    dem := p_mode in ('fix', 'undo') and d.id is null
      and (r.kho or not exists (select 1 from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no))
      and exists (select 1 from public.stock_moves m where m.sku = r.sku and m.counted_qty is not null
                     and case when first_sale is null then m.created_at > (select o.delivered_at from public.orders o where o.id = p_order) else m.id > first_sale end);
    if r.lech > 0 then
      if d.id is not null then
        op := gen_random_uuid();
        if d.sku = r.sku then
          select m.op_id into rop from public.stock_moves m where m.lot_id = d.id and m.kind = 'direct_in' and m.for_op is null;
          lid := d.id;
          insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, rop, 'direct_fix', private.vn_today(), r.sku, lid, q, p_source);
        else
          -- Xưởng giao nhầm sang sản phẩm khác: lô riêng, chưa có giá vốn.
          insert into public.stock_lots (sku, source, received_on, order_line_id, delivery_no, supplier_id)
          values (r.sku, 'direct', private.vn_today(), r.line_id, no, d.supplier_id) returning id into lid;
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, 'direct_in', private.vn_today(), r.sku, lid, q, p_source);
        end if;
        perform private.stock_order_take('sale_fix', r.line_id, no, p_source, r.sku, q, array[lid]);
      else
        if dem then
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (gen_random_uuid(), h, 'count', private.vn_today(), r.sku, private.stock_last_lot(r.sku), q, p_source);
          perform private.stock_fill(gen_random_uuid(), h, r.sku);
        end if;
        kd := case p_mode when 'fix' then 'sale_fix' when 'undo' then 'sale_undo' when 'goods' then 'return_spoiled' else 'sale_return' end;
        if p_mode in ('unvoid', 'undo') then
          perform private.stock_goods_guard(r.line_id, r.sku, case p_mode when 'unvoid' then p_source end);
        end if;
        perform private.stock_order_take(kd, r.line_id, no, p_source, r.sku, q,
          coalesce((select array_agg(m.lot_id) from public.stock_moves m where m.source_id = p_source and m.order_line_id = r.line_id and m.lot_id is not null and m.qty > 0 and m.tu_kho = r.kho), '{}'),
          case when p_mode in ('goods', 'unvoid') then coalesce((select array_agg(m.lot_id) from public.stock_moves m where m.order_line_id = r.line_id and m.lot_id is not null and m.tu_kho = r.kho), '{}') else '{}' end, r.kho);
      end if;
    else
      kd := case p_mode when 'fix' then 'sale_fix' when 'undo' then 'sale_undo' when 'goods' then 'sale_return' else 'return_spoiled' end;
      con := private.stock_order_give(kd, r.line_id, no, p_source, r.sku, q, r.kho);
      -- Bớt quá số còn lại của đúng nguồn đã chọn (phần kia đã về kho hoặc không có): từ chối, không lấy sang nguồn khác.
      if con > 0 and (r.kho or (p_mode = 'fix' and r.hk > 0)) then
        raise exception 'HH86_STOCK_SOURCE_QTY';
      end if;
      if con > 0 then
        -- Hàng khách trả của đơn chưa từng trừ kho: thành một lô mới, giá vốn theo đơn (nếu đơn có ghi).
        insert into public.stock_lots (sku, source, received_on) values (r.sku, 'order_return', private.vn_today()) returning id into lid;
        op := gen_random_uuid();
        select g.unit_cost into c from public.returned_goods g left join public.order_adjustments a on a.id = g.adjustment_id
         where g.order_line_id = r.line_id and g.sku = r.sku and coalesce(a.sku, g.sku) = r.sku and g.condition = 'resell' and g.voided_at is null
         order by (g.id = p_source) desc, g.created_at desc limit 1;
        if c is not null then
          insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, c, op, h);
        end if;
        insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id)
        values (op, h, kd, private.vn_today(), r.sku, lid, con, r.line_id, no, p_source);
      elsif d.id is not null then
        -- Bớt số đã giao bao nhiêu thì bớt số nhận của xưởng bấy nhiêu. Dòng này có thể đang giữ hàng của lô khác (hàng xưởng khách trả đã bán cho đơn khác, rồi bỏ dòng
        -- hàng về): khi đó lô xưởng không còn đủ, chuyển phần đơn khác đang giữ ở lô này sang lô khác. Không chuyển được (đã trả xưởng, chuyển loại) thì từ chối.
        for d in select x.* from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no and x.sku = r.sku order by x.seq desc loop
          exit when q = 0;
          select least(q, coalesce(sum(m.qty), 0)) into con from public.stock_moves m where m.lot_id = d.id and m.kind in ('direct_in', 'direct_fix');
          continue when con <= 0;
          op := gen_random_uuid();
          perform private.stock_free(op, h, r.sku, d.id, con);
          select m.op_id into rop from public.stock_moves m where m.lot_id = d.id and m.kind = 'direct_in' and m.for_op is null;
          insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, rop, 'direct_fix', private.vn_today(), r.sku, d.id, -con, p_source);
          q := q - con;
        end loop;
      elsif dem then
        op := gen_random_uuid();
        perform private.stock_take(op, h, 'count', r.sku, q, null, null, p_source);
        -- Đưa về chưa giao: hỏi chủ hàng có về kho sau lần đếm không. Hủy vì hàng chưa đi thì hàng vẫn ở kho lúc đếm, không cần hỏi.
        if p_mode = 'undo' and (select o.status <> 'cancelled' from public.orders o where o.id = p_order) then
          insert into public.stock_reviews (op_id, op_hash, kind, answer, order_id, order_line_id, delivery_no, sku, qty, count_op)
          values (op, h, 'undo', 'ask', p_order, r.line_id, no, r.sku, q, op);
        end if;
      end if;
      perform private.stock_fill(gen_random_uuid(), h, r.sku);
    end if;
  end loop;
end $$;

-- 5. Ba chỗ gắn -------------------------------------------------------------------------------------------------------
create or replace function private.stock_on_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'delivered' then
    perform private.stock_order_deliver(new.id);
  elsif old.status = 'delivered' then
    perform private.stock_order_sync(new.id, 'undo', new.id);
  end if;
  return null;
end $$;
create trigger zz_stock after update on public.orders
  for each row when (old.status is distinct from new.status) execute function private.stock_on_order();

create or replace function private.stock_on_adjustment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in select l.order_id, min(n.id::text)::uuid as id from new_rows n join public.order_lines l on l.id = n.order_line_id
            where n.status = 'approved' and n.kind in ('short', 'wrong_item', 'entry_fix') group by l.order_id order by l.order_id loop
    perform private.stock_order_sync(x.order_id, 'fix', x.id);
  end loop;
  return null;
end $$;
create trigger zz_stock_ins after insert on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_on_adjustment();
create trigger zz_stock_upd after update on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_on_adjustment();

-- Điều chỉnh trên đơn có hàng xưởng giao thẳng phải rõ nguồn (mục 0). Chạy trước chốt kho và chốt NCC; từ chối thì cả lần gửi không ghi gì.
create or replace function private.stock_source_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from new_rows n where n.nguon is not null) and not exists (select 1 from public.stock_lots d where d.source = 'direct') then
    return null;
  end if;
  if exists (
    with n as (select x.id, x.order_line_id, x.kind, x.sku, x.qty_change, x.nguon, l.order_id, private.stock_delivery_no(l.order_id) as no
                 from new_rows x join public.order_lines l on l.id = x.order_line_id
                where x.status in ('approved', 'pending') and x.kind in ('short', 'wrong_item', 'entry_fix')),
         m as (select n.*, exists (select 1 from public.stock_lots d where d.order_line_id = n.order_line_id and d.delivery_no = n.no) as thang,
                      exists (select 1 from public.stock_lots d join public.order_lines k on k.id = d.order_line_id where k.order_id = n.order_id and d.delivery_no = n.no) as co_thang from n)
    select 1 from m where (m.nguon = 'xuong' and not m.thang) or (m.co_thang and m.nguon is null and (
        -- Thêm nhiều hơn bớt ở cùng dòng đơn ("Thêm sản phẩm quên ghi", tăng số, vừa đổi giá vừa tăng số): không biết phần tăng ở đâu ra (Antigravity soát b0efd1b mục A-2,
        -- 26/12/2026). Chỉ đổi giá, đổi sản phẩm mà số không tăng thì vẫn cho.
        (m.kind = 'entry_fix' and (select sum(b.qty_change) from m b where b.order_line_id = m.order_line_id and b.kind = 'entry_fix' and b.nguon is null) > 0)
        -- Sản phẩm này trên dòng đơn đã có phần lấy từ kho: sửa số phải nói sửa phần nào.
        or exists (select 1 from public.order_adjustments a where a.order_line_id = m.order_line_id and a.sku = m.sku and a.nguon = 'kho' and a.status in ('approved', 'pending') and m.thang)))) then
    raise exception 'HH86_STOCK_SOURCE';
  end if;
  -- Từng nguồn không bớt quá số đã ghi cho nguồn đó.
  if exists (
    select 1 from (select distinct n.order_line_id, n.sku from new_rows n where n.nguon is not null and n.status in ('approved', 'pending')) n
      join public.order_lines l on l.id = n.order_line_id
      join public.order_adjustments a on a.order_line_id = n.order_line_id and a.sku = n.sku and a.status in ('approved', 'pending') and a.kind in ('short', 'wrong_item', 'entry_fix')
     where exists (select 1 from public.stock_lots d where d.order_line_id = n.order_line_id and d.delivery_no = private.stock_delivery_no(l.order_id))
     group by n.order_line_id, n.sku, l.sku, l.qty_ordered
    having coalesce(sum(a.qty_change) filter (where a.nguon = 'kho'), 0) < 0
        or coalesce(sum(a.qty_change) filter (where a.nguon is distinct from 'kho'), 0) + case when n.sku = l.sku then l.qty_ordered else 0 end < 0) then
    raise exception 'HH86_STOCK_SOURCE_QTY';
  end if;
  -- … và không bớt quá số khách còn giữ của nguồn đó, sau khi trừ hàng khách trả.
  if exists (select 1 from (select distinct n.order_line_id, n.sku from new_rows n where n.nguon is not null and n.status = 'approved') n
      join public.order_lines l on l.id = n.order_line_id cross join lateral private.stock_source_left(n.order_line_id, n.sku) f
     where (f.xuong < 0 or f.kho < 0) and exists (select 1 from public.stock_lots d where d.order_line_id = n.order_line_id and d.delivery_no = private.stock_delivery_no(l.order_id))) then
    raise exception 'HH86_STOCK_SOURCE_QTY';
  end if;
  return null;
end $$;
create trigger zy_stock_source_ins after insert on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_source_check();
create trigger zy_stock_source_upd after update on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_source_check();
-- Nguồn không đổi sau khi ghi (duyệt, từ chối không sửa được).
create or replace function private.stock_source_keep() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'HH86_FIELD_NOT_ALLOWED';
end $$;
-- Gửi lại cùng mã mà đổi nguồn là nội dung khác: báo HH86_REQ_ID_CONFLICT, không báo đã ghi (Antigravity soát b0efd1b mục A-4, 26/12/2026).
-- Chép nguyên hàm của 20261220200000, chỉ thêm dòng so nguon.
create or replace function private.adjustments_base_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  oid   uuid;
  hit   boolean := false;
  cur_q numeric;
  cur_g bigint;
begin
  if new.req_id is null or new.kind not in ('entry_fix', 'short', 'wrong_item', 'price_change') then return new; end if;
  if not (private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_line(new.order_line_id))) then
    raise exception 'new row violates row-level security policy for table "order_adjustments"' using errcode = '42501';
  end if;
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
  if new.base_qty is null or new.base_goods is null then raise exception 'HH86_BAD_INPUT'; end if;
  select l.order_id into oid from public.order_lines l where l.id = new.order_line_id;
  if oid is null then raise exception 'HH86_BAD_INPUT'; end if;
  perform private.lock_order_lines(oid);
  select l.qty_ordered + coalesce(a.q, 0), l.line_amount + coalesce(a.g, 0) into cur_q, cur_g
    from public.order_lines l
    left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                        where x.order_line_id = l.id and x.status in ('approved', 'pending')
                          and x.req_id is distinct from new.req_id) a on true
   where l.id = new.order_line_id;
  if cur_q <> new.base_qty or cur_g <> new.base_goods then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  return new;
end $$;
create trigger a0_stock_source_keep before update on public.order_adjustments
  for each row when (new.nguon is distinct from old.nguon) execute function private.stock_source_keep();

create or replace function private.stock_on_returned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.stock_order_sync(new.order_id, case when tg_op = 'INSERT' then 'goods' else 'unvoid' end, new.id);
  return null;
end $$;
create trigger zz_stock_ins after insert on public.returned_goods
  for each row execute function private.stock_on_returned();
-- Không dùng "update of voided_at": app chỉ ghi lý do, giờ bỏ do chốt trước tự điền.
create trigger zz_stock_upd after update on public.returned_goods
  for each row when (old.voided_at is null and new.voided_at is not null) execute function private.stock_on_returned();

-- 6. Giao thẳng từ xưởng ------------------------------------------------------------------------------------------------
-- Một lần ghi: nhập lô dành riêng cho dòng đơn, rồi chuyển đơn sang Đã giao (đúng phần tiền như bấm nút Đã giao). Được cả hai hoặc không gì cả.
--   p_lines: [{"line_id", "cost", "expires_on", "supplier_id"}]; cả số lượng của dòng đi thẳng. Dòng không có trong danh sách thì lấy hàng trong kho như thường.
--   p_seen: đơn như app đang hiện ở màn xem lại: {"total", "lines": [{"line_id", "sku", "qty", "price"}]}, đủ mọi dòng của đơn. Khóa đơn xong mới so; đơn đã khác thì từ chối
--   HH86_STOCK_ORDER_CHANGED, app mời xem lại (Codex soát b0efd1b mục 2, 26/12/2026). Tiền cọc không so: cọc đổi thì số hàng, số nợ của đơn không đổi.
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

-- 7. Giá vốn theo lô của một đơn (chặng A: chỉ để xem cạnh giá vốn trên đơn, không vào lãi) -----------------------------------
create or replace function public.hh86_kho_don(p_order uuid) returns table (order_line_id uuid, sku text, qty numeric, lot_cost bigint, qty_no_cost numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query
    with op as (select distinct m.op_id, m.order_line_id as line_id from public.stock_moves m join public.order_lines l on l.id = m.order_line_id
                 where l.order_id = p_order and m.for_op is null),
         g as (select op.line_id, m.sku, m.lot_id, -sum(m.qty) as q from op join public.stock_moves m on coalesce(m.for_op, m.op_id) = op.op_id group by 1, 2, 3)
    select g.line_id, g.sku, sum(g.q), round(coalesce(sum(g.q * c.unit_cost), 0))::bigint, coalesce(sum(g.q) filter (where c.unit_cost is null), 0)
      from g left join lateral (select x.unit_cost from public.stock_lot_costs x where x.lot_id = g.lot_id order by x.id desc limit 1) c on true
     -- Số âm: đơn giao trước khi bật kho mà khách trả hàng (hàng về thành lô mới). Đơn chưa từng lấy lô nào nên không trả dòng, app hiện "chưa theo lô"
     -- (Antigravity soát 6d8caa8 mục A2, 25/12/2026).
     group by 1, 2 having sum(g.q) > 0 order by 1, 2;
end $$;

-- Dòng đơn nào do xưởng nào giao thẳng ở lần giao này: để Sửa ghi sai tách riêng từng xưởng (chủ DUYỆT 23/12/2026). Chỉ đọc.
-- Giao thẳng mà chưa chọn xưởng thì supplier_id, supplier_name trống (Codex 7fe4cc7 mục 4): vẫn trả dòng, để không lẫn với hàng lấy kho.
-- con: từng sản phẩm của dòng, khách còn giữ bao nhiêu của phần xưởng giao, bao nhiêu lấy từ kho: [{"sku", "xuong", "kho"}]. App chỉ hiện, không tự cộng (26/12/2026).
create or replace function public.hh86_kho_dong_xuong(p_order uuid) returns table (order_line_id uuid, supplier_id uuid, supplier_name text, con jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query
    select l.id, s.id, s.name, (select jsonb_agg(jsonb_build_object('sku', k.sku, 'xuong', f.xuong, 'kho', f.kho) order by k.sku collate "C")
                                  from (select l.sku union select a.sku from public.order_adjustments a where a.order_line_id = l.id and a.status = 'approved' and a.sku is not null) k(sku)
                                 cross join lateral private.stock_source_left(l.id, k.sku) f) from public.order_lines l
      join public.stock_lots d on d.order_line_id = l.id and d.source = 'direct' and d.sku = l.sku and d.delivery_no = private.stock_delivery_no(p_order)
      left join public.suppliers s on s.id = d.supplier_id where l.order_id = p_order order by l.created_at, l.id;
end $$;

-- 7b. "Hàng có về kho không?" (chủ DUYỆT 22/12/2026) ------------------------------------------------------------------------------
-- undo        đơn giao trước lần đếm, rồi đưa về chưa giao. Kho đang giữ nguyên tồn; "Có" thì gỡ đúng lần bù đó: đúng số, đúng lô, đúng giá.
-- wrong_item  đơn hủy mà hàng đã đi, dòng đơn còn giữ một sản phẩm khác sản phẩm của dòng (giao nhầm, sửa sai sản phẩm). Mục "Hàng hoàn về"
--             không ghi được sản phẩm đó.
-- Câu hỏi luôn tính theo lần đếm GẦN NHẤT của sản phẩm (count_id, counted_on): có lần đếm mới thì ngày trong câu hỏi đổi theo.
-- state: 'ask' chưa trả lời; 'no' đã trả lời Không (hàng về muộn thì vẫn đổi sang Có được). Trả lời Có rồi thì không còn trong danh sách.
create or replace function private.stock_review_list(p_order uuid default null)
returns table (key text, kind text, state text, order_id uuid, order_line_id uuid, delivery_no smallint, sku text, qty numeric,
               count_id bigint, counted_on date, count_op uuid, since timestamptz)
language sql stable security definer set search_path = '' as $$
  with q as (
    select 'undo:' || a.count_op as key, a.kind, exists (select 1 from public.stock_reviews n where n.count_op = a.count_op and n.answer = 'no') as da_khong,
           a.order_id, a.order_line_id, a.delivery_no, a.sku, a.qty, a.count_op, a.created_at as since
      from public.stock_reviews a
     where a.answer = 'ask' and (p_order is null or a.order_id = p_order)
       and not exists (select 1 from public.stock_reviews y where y.count_op = a.count_op and y.answer = 'yes')
    union all
    select 'wrong_item:' || g.line_id || ':' || g.sku, 'wrong_item',
           coalesce((select n.qty >= g.q from public.stock_reviews n where n.kind = 'wrong_item' and n.answer = 'no' and n.order_line_id = g.line_id
                        and n.sku = g.sku and n.delivery_no = g.no order by n.created_at desc, n.qty desc limit 1), false),
           g.order_id, g.line_id, g.no, g.sku, g.q, null, g.decided_at
      -- Trừ phần đã ghi về là hàng hỏng: đã biết, không hỏi nữa.
      from (select l.order_id, m.order_line_id as line_id, m.sku,
                   -sum(m.qty) - coalesce((select sum(x.qty) from public.returned_goods x join public.order_adjustments a on a.id = x.adjustment_id
                                            where x.order_line_id = m.order_line_id and a.sku = m.sku and a.status = 'approved' and x.condition = 'discard' and x.voided_at is null), 0) as q, private.stock_delivery_no(l.order_id) as no, c.decided_at
              from public.stock_moves m join public.order_lines l on l.id = m.order_line_id and l.sku <> m.sku
              join public.delivery_reversals c on c.order_id = l.order_id and c.kind = 'cancel_order' and c.status = 'approved'
                   and c.cancel_kind is distinct from 'before_delivery'
             where p_order is null or l.order_id = p_order
             group by l.order_id, m.order_line_id, m.sku, c.decided_at) g where g.q > 0)
  select q.key, q.kind, case when q.da_khong then 'no' else 'ask' end, q.order_id, q.order_line_id, q.delivery_no, q.sku, q.qty,
         d.id, d.moved_on, q.count_op, q.since
    from q left join lateral (select m.id, m.moved_on from public.stock_moves m where m.sku = q.sku and m.counted_qty is not null order by m.id desc limit 1) d on true $$;

-- Danh sách "Cần xem lại kho". p_all = true: kèm cả những câu đã trả lời Không.
create or replace function public.hh86_kho_can_xem(p_all boolean default false)
returns table (key text, kind text, state text, order_id uuid, order_no bigint, order_line_id uuid, sku text, qty numeric, count_id bigint, counted_on date, since timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query select v.key, v.kind, v.state, v.order_id, o.order_no::bigint, v.order_line_id, v.sku, v.qty, v.count_id, v.counted_on, v.since
                 from private.stock_review_list() v join public.orders o on o.id = v.order_id
                where p_all or v.state = 'ask' order by v.since, o.order_no, v.sku collate "C", v.key;
end $$;

-- Trả lời cho một đơn. p_rows: [{"key", "answer": "yes" hoặc "no", "seen": count_id màn hình đang hiện (trống nếu chưa đếm lần nào)}].
-- "Chưa rõ" thì không gọi hàm này: câu hỏi vẫn nằm trong danh sách.
-- Đã có lần đếm mới hơn lần màn hình đang hiện: từ chối, vì số đếm mới có thể đã gồm hàng đó.
create or replace function public.hh86_kho_tra_loi(p_op uuid, p_order uuid, p_rows jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('tra_loi', p_order::text, p_rows::text); r record; vid uuid;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0
     or (select count(distinct e ->> 'key') <> count(*) or bool_or(coalesce(e ->> 'answer', '') not in ('yes', 'no')) from jsonb_array_elements(p_rows) e) then
    raise exception 'HH86_STOCK_ROWS';
  end if;
  perform 1 from public.orders o where o.id = p_order for update;
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
  perform private.stock_order_lock(p_order);
  for r in select e ->> 'key' as k, e ->> 'answer' as answer, (e ->> 'seen')::bigint as seen, v.* from jsonb_array_elements(p_rows) e
             left join private.stock_review_list(p_order) v on v.key = e ->> 'key' order by v.sku collate "C", v.key loop
    -- Không có câu hỏi này, đã trả lời Có, hoặc đã trả lời Không mà lại gửi Không.
    if r.key is null or (r.state = 'no' and r.answer = 'no') then
      raise exception 'HH86_STOCK_REVIEW';
    end if;
    if r.seen is distinct from r.count_id then
      raise exception 'HH86_STOCK_CHANGED';
    end if;
    insert into public.stock_reviews (op_id, op_hash, kind, answer, order_id, order_line_id, delivery_no, sku, qty, count_op)
    values (p_op, h, r.kind, r.answer, p_order, r.order_line_id, r.delivery_no, r.sku, r.qty, r.count_op) returning id into vid;
    if r.answer = 'yes' and r.kind = 'undo' then
      insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
      select p_op, h, r.count_op, 'count', private.vn_today(), r.sku, m.lot_id, -sum(m.qty), vid
        from public.stock_moves m where coalesce(m.for_op, m.op_id) = r.count_op group by m.lot_id having sum(m.qty) <> 0;
      perform private.stock_fill(p_op, h, r.sku);
      -- Phần đã ghi về là hàng hỏng: giờ mới trừ.
      perform private.stock_order_sync(p_order, 'goods', vid);
    elsif r.answer = 'yes' then
      perform private.stock_order_sync(p_order, 'goods', vid);
    end if;
  end loop;
  return private.stock_result(p_op, false);
end $$;

-- 8. Quyền gọi hàm ------------------------------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname = 'private' and p.proname like 'stock\_%') or (n.nspname = 'public' and p.proname like 'hh86\_kho\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
