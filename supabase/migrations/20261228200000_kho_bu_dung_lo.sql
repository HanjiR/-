-- Sửa đơn sau khi đã đếm kho: dòng bù giữ đúng lô (Codex soát 14db74e lỗi 2, chủ DUYỆT sửa 27/12/2026).
-- Quy tắc KHÔNG đổi (chủ DUYỆT 22/12/2026): đã đếm từ sau lần giao thì số đếm đã gồm phần đang sửa, nên có một dòng bù để tồn đứng yên.
-- Vì sao sai: hàng trả về đúng lô đã xuất, còn dòng bù lấy theo lô cũ trước, nên tổng đúng mà từng lô sai, kéo sai giá vốn đơn sau.
-- Cách sửa: 1. bớt hàng của đơn (giao thiếu, giao nhầm, sửa bớt, hủy vì hàng chưa đi, đưa về chưa giao): bù đúng những lô vừa nhận lại, kể cả phần chưa có lô.
--           2. thêm hàng cho đơn: xuất ngay ở lô vừa được bù. Cả hai: từng lô đứng yên, tồn tổng như trước nay.
-- Trả lời "Có, hàng về kho" vẫn gỡ đúng dòng bù đó, nên hàng về đúng lô đã xuất. Không thêm bảng, cột, quyền; không ghi lại dữ liệu cũ.
do $mig$
declare
  s text := replace(pg_get_functiondef('private.stock_order_sync(uuid, text, uuid)'::regprocedure), chr(13), '');
  c text[] := array[
$a$first_sale bigint; dem boolean;$a$, $b$first_sale bigint; moc bigint; dem boolean;$b$,
$a$      con := private.stock_order_give($a$, $b$      select coalesce(max(m.id), 0) into moc from public.stock_moves m where m.sku = r.sku;
      con := private.stock_order_give($b$,
$a$        perform private.stock_take(op, h, 'count', r.sku, q, null, null, p_source);
$a$, $b$        -- Bù đúng những lô vừa nhận lại (sản phẩm đang khóa nên các dòng sau mốc này là của chính lần trả đó).
        insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
        select op, h, 'count', private.vn_today(), r.sku, m.lot_id, -sum(m.qty), p_source
          from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id where m.sku = r.sku and m.id > moc
         group by m.lot_id, l.received_on, l.seq order by l.received_on, l.seq;
$b$,
$a$        if dem then
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (gen_random_uuid(), h, 'count', private.vn_today(), r.sku, private.stock_last_lot(r.sku), q, p_source);
$a$, $b$        lid := null;
        if dem then
          lid := private.stock_last_lot(r.sku);
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (gen_random_uuid(), h, 'count', private.vn_today(), r.sku, lid, q, p_source);
$b$,
$a$        perform private.stock_order_take(kd, r.line_id, no, p_source, r.sku, q,
          coalesce($a$, $b$        perform private.stock_order_take(kd, r.line_id, no, p_source, r.sku, q,
          case when lid is not null then array[lid] else coalesce($b$,
$a$and m.qty > 0 and m.tu_kho = r.kho), '{}'),
$a$, $b$and m.qty > 0 and m.tu_kho = r.kho), '{}') end,
$b$];
begin
  for i in 0 .. 5 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_KHO_BU_LO: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
