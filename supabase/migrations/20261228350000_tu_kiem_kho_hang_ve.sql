-- Tự kiểm mỗi đêm, điều B1: kiểm TỪNG dòng hàng hoàn và nguồn của từng lần trả (Codex soát 14db74e lỗi 3, chủ DUYỆT sửa 27/12/2026).
-- Trước đây chỉ so tổng theo dòng đơn nên không thấy hàng về nhầm lô, nhầm nguồn. Căn cứ: đơn, điều chỉnh, dòng hàng về và sổ kho; không gọi hàm ghi.
--   1. Mỗi dòng hàng về bán lại được của một lần trả: kho ghi vào đúng bằng số của dòng đó; dòng đã bỏ thì bằng 0.
--      Đơn đã hủy vì hàng chưa đi: lần hủy đã cộng lại hết, nên bỏ hay ghi thêm dòng hàng về sau đó không động tới kho.
--   2. Mỗi lần trả của dòng xưởng giao thẳng: phần về kho và phần về xưởng không quá phần của lần trả đó (đơn trả phần xưởng trước, hết mới tới phần lấy từ kho).
-- Không tính: hàng về trước khi sản phẩm bật kho. Lô chưa có giá vốn vẫn hợp lệ, không báo. Chỉ sửa hàm chỉ đọc; phản hồi giữ nguyên, phien_ban vẫn 2.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
$a$        -- ---- lần ghi đã bị bỏ
        bo as ($a$,
$b$        -- ---- từng dòng hàng về của lần trả: kho đã ghi bao nhiêu, trong đó phần lấy từ kho
        ve_tra as materialized (
          select g.id, g.adjustment_id tra, g.order_line_id dong, x.sku, -x.qty_change so_tra, case when g.voided_at is null then g.qty else 0 end qty, g.qty ghi, don.chua_di, coalesce(t.sl, 0) sl, coalesce(t.kho, 0) kho
            from public.returned_goods g join public.order_adjustments x on x.id = g.adjustment_id and x.kind = 'return' join public.stock_products p on p.sku = x.sku and p.created_at <= g.created_at
            join don on don.id = g.order_id
            left join (select mv.source_id, mv.sku, sum(mv.sl) sl, sum(mv.sl) filter (where mv.tu_kho) kho from mv where mv.kind in ('sale_return', 'return_spoiled', 'sale_undo') and mv.source_id is not null group by 1, 2) t
              on t.source_id = g.id and t.sku = x.sku
           where g.condition = 'resell'),
        -- phần xưởng, phần kho còn lại của dòng trước mỗi lần trả: đi lần lượt các điều chỉnh đã duyệt. Chỉ dòng có phần lấy từ kho mới cần.
        buoc as materialized (
          select dc.id, dc.order_line_id dong, dc.sku, dc.kind, dc.qty_change q, dc.nguon, row_number() over (partition by dc.order_line_id, dc.sku order by coalesce(dc.approved_at, dc.created_at), dc.created_at, dc.id) so
            from public.order_adjustments dc where dc.status = 'approved' and dc.kind in ('short', 'wrong_item', 'entry_fix', 'return')
             and (dc.order_line_id, dc.sku) in (select mv.dong, mv.sku from mv where mv.tu_kho and mv.dong is not null)),
        nguon_di as (
          with recursive di as (
            select b.dong, b.sku, 0::bigint so, case when l.sku = b.sku then l.qty_ordered else 0 end::numeric xuong, null::uuid id, 0::numeric tra_xuong from (select distinct buoc.dong, buoc.sku from buoc) b join public.order_lines l on l.id = b.dong
            union all
            select di.dong, di.sku, b.so, case when b.kind = 'return' then di.xuong - least(-b.q, greatest(di.xuong, 0)) when b.nguon = 'kho' then di.xuong else di.xuong + b.q end,
                   b.id, case when b.kind = 'return' then least(-b.q, greatest(di.xuong, 0)) else 0 end
              from di join buoc b on b.dong = di.dong and b.sku = di.sku and b.so = di.so + 1)
          select di.id, di.tra_xuong from di where di.id is not null),
        -- ---- lần ghi đã bị bỏ
        bo as ($b$,
$a$          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
$a$,
$b$          -- từng dòng hàng về, từng lần trả: đúng số, đúng nguồn
          + (select count(*) from ve_tra where ve_tra.sl <> ve_tra.qty and not (ve_tra.chua_di and ve_tra.sl in (0, ve_tra.ghi)))
          + (select count(*) from (select ve_tra.tra, max(ve_tra.so_tra) so_tra, sum(ve_tra.kho) kho, sum(ve_tra.sl - ve_tra.kho) xuong from ve_tra group by 1) v join nguon_di n on n.id = v.tra
              where v.xuong > n.tra_xuong or v.kho > v.so_tra - n.tra_xuong)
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
