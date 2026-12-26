-- Tự kiểm mỗi đêm, điều B1: bắt được dòng bù kiểm đếm lấy nhầm lô (Codex soát 14db74e lỗi 2, chủ DUYỆT sửa 27/12/2026). Trước đây chỉ so tổng nên không thấy.
-- Căn cứ là chính sổ kho, không gọi hàm ghi: sửa đơn sau khi đếm thì từng lô phải đứng yên.
--   1. Bù trừ: mỗi lô trừ đúng số lô đó vừa nhận lại ở lần trả ngay trước. 2. Bù cộng: xuất ngay sau đó phải ở đúng lô vừa bù (trừ phần đã dùng trả cho hàng thiếu lô).
--   3. Đã trả lời "Có, hàng về kho": dòng bù phải gỡ hết ở TỪNG lô.
-- Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(); phản hồi giữ nguyên dạng, phien_ban vẫn 2. Phần kho chưa lên máy chủ nào trước tệp này nên không có dữ liệu cũ.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
$a$        -- ---- lần ghi đã bị bỏ
        bo as ($a$,
$b$        bu_lan as materialized (select mv.op_id, mv.sku, mv.source_id, min(mv.id) dau, sum(mv.sl) sl from mv
                                  where mv.kind = 'count' and mv.for_op is null and mv.counted_qty is null and mv.source_id is not null group by 1, 2, 3),
        bu_ke as materialized (   -- lần trả ngay trước dòng bù trừ, lần xuất ngay sau dòng bù cộng: cùng lần sửa đơn, cùng sản phẩm
          select b.*, k.op_id op_ke, k.id id_ke from bu_lan b left join lateral (
              select mv.op_id, mv.id from mv where mv.source_id = b.source_id and mv.sku = b.sku and mv.kind in ('sale_fix', 'sale_undo')
                 and case when b.sl < 0 then mv.id < b.dau and mv.sl > 0 else mv.id > b.dau and mv.sl < 0 end order by abs(mv.id - b.dau) limit 1) k on true),
        bu_lo as (   -- mỗi lô: dòng bù cộng với lần kề phải bằng 0
          select x.op_id, x.sku, x.lot_id, sum(x.sl) sl from (
              select b.op_id, b.sku, mv.lot_id, mv.sl from bu_ke b join mv on mv.op_id = b.op_id and mv.sku = b.sku and mv.for_op is null
              union all select b.op_id, b.sku, mv.lot_id, mv.sl from bu_ke b join mv on mv.op_id = b.op_ke and mv.sku = b.sku
              union all select b.op_id, b.sku, mv.lot_id, mv.sl from bu_ke b join mv on b.sl > 0 and mv.sku = b.sku and mv.kind = 'assign' and mv.id > b.dau and mv.id < b.id_ke) x group by 1, 2, 3),
        -- ---- lần ghi đã bị bỏ
        bo as ($b$,
$a$          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
$a$,
$b$          -- … và đúng từng lô; trả lời Có thì gỡ hết ở từng lô
          + (select count(distinct (bu_lo.op_id, bu_lo.sku)) from bu_lo where bu_lo.sl <> 0)
          + (select count(distinct x.goc) from (select lg.goc from lg join public.stock_reviews r on r.count_op = lg.goc and r.sku = lg.sku and r.kind = 'undo' and r.answer = 'yes' where lg.sl <> 0) x)
          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
$b$];
begin
  for i in 0 .. 1 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
