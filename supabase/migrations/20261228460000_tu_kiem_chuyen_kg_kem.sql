-- Tự kiểm mỗi đêm, điều A1 và LAI: chuyển kg gửi cùng giao thiếu, trả hàng, giao nhầm, đổi giá (Codex soát f7c470b, chủ DUYỆT 27/12/2026).
-- Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(); phản hồi giữ nguyên dạng, phien_ban vẫn 2. Không đổi bảng, quyền, tiền.
--
-- 1. CHẶT hơn trước: trong một lần gửi, tiền phải đúng theo thứ tự chuẩn (giao nhầm thêm, phần chuyển, rồi phần bớt và đổi giá), dù giờ ghi xếp khác. Trước đây
--    phần thiếu ghi trước phần chuyển thì số sai vẫn khớp giờ ghi nên lọt. Chỉ xét lần gửi ghi theo quy tắc giá thực (nhật ký có cột "nguon"); bản ghi cũ hơn như trước.
-- 2. Bản ghi đã duyệt được máy chủ tính lại hoặc xếp lại giờ: chỉ ngay trong giao dịch vừa ghi nó, chỉ khi cùng đơn, cùng lần gửi có Sửa ghi sai.
--    Tiền đổi giá là số người nhập, không bao giờ được đổi. Số sau khi đổi vẫn phải đúng công thức ở A1.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  tinh_lai constant text := $x$exists (select 1 from public.audit_log p join public.audit_log q on q.id = nk.id and q.at = p.at where p.table_name = 'order_adjustments' and p.row_key = nk.row_key and p.id < nk.id
                              and p.new_data ->> 'status' = 'approved' and coalesce(p.old_data ->> 'status', '') <> 'approved')
                and exists (select 1 from public.order_adjustments ef join public.order_lines efl on efl.id = ef.order_line_id join public.order_lines nl on nl.order_id = efl.order_id
                             where nl.id = (nk.n ->> 'order_line_id')::uuid and ef.kind = 'entry_fix' and ef.created_at = (nk.n ->> 'created_at')::timestamptz)$x$;
  c text[] := array[
$a$                 and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price) b on true
           where x.status = 'approved' and x.kind <> 'customer_bears'
           order by x.order_line_id, x.sku, coalesce(x.approved_at, x.created_at), x.created_at, x.id
$a$,
$b$                 and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price) b on true
            left join lateral (   -- phần chuyển ở cùng dòng, cùng sản phẩm, cùng lần gửi (cả hai đều được duyệt ngay lúc ghi)
              select min(k.approved_at) dau, max(k.approved_at) cuoi
                from public.order_adjustments k
               where x.kind in ('short', 'return', 'wrong_item', 'price_change') and k.order_line_id = x.order_line_id and k.sku = x.sku and k.kind = 'entry_fix' and k.status = 'approved'
                 and k.created_at = x.created_at and k.created_by is not distinct from x.created_by
                 and exists (select 1 from public.order_adjustments d join public.order_lines dl on dl.id = d.order_line_id
                              where dl.order_id = ck.order_id and d.order_line_id <> k.order_line_id and d.kind = 'entry_fix' and d.status = 'approved' and d.created_at = k.created_at
                                and d.created_by is not distinct from k.created_by and d.sku = k.sku and d.unit_price = k.unit_price and sign(d.qty_change) = -sign(k.qty_change))
                 and (select count(*) from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key in (x.id::text, k.id::text) and h.action = 'insert'
                        and h.new_data ->> 'status' = 'approved' and h.new_data ? 'nguon') = 2) xep on true
           where x.status = 'approved' and x.kind <> 'customer_bears'
           order by x.order_line_id, x.sku,
                    case when xep.dau is null then coalesce(x.approved_at, x.created_at) when x.kind = 'wrong_item' and x.qty_change > 0 then least(x.approved_at, xep.dau) else greatest(x.approved_at, xep.cuoi) end,
                    case when xep.dau is null then 1 when x.kind = 'wrong_item' and x.qty_change > 0 then 0 else 2 end, coalesce(x.approved_at, x.created_at), x.created_at, x.id
$b$,
$a$array['status', 'approved_by', 'approved_at', 'surcharge_change'], '{}', 'kind', '= ''price_change''', 'false'),$a$,
$b$array['status', 'approved_by', 'approved_at', 'surcharge_change'], '{}', 'kind', '= ''price_change''',
             $l$nk.o ->> 'status' = 'approved' and nk.o - array['approved_at', 'surcharge_change'] = nk.n - array['approved_at', 'surcharge_change']
                and $b$ || tinh_lai || $b$$l$),$b$,
$a$nk.o ->> 'status' = 'approved' and nk.o ->> 'kind' = 'entry_fix' and nk.o - array['goods_change', 'surcharge_change'] = nk.n - array['goods_change', 'surcharge_change']
                and exists (select 1 from public.audit_log p join public.audit_log q on q.id = nk.id and q.at = p.at where p.table_name = 'order_adjustments' and p.row_key = nk.row_key and p.id < nk.id
                              and p.new_data ->> 'status' = 'approved' and coalesce(p.old_data ->> 'status', '') <> 'approved')$l$),$a$,
$b$nk.o ->> 'status' = 'approved' and nk.o - array['goods_change', 'surcharge_change', 'approved_at'] = nk.n - array['goods_change', 'surcharge_change', 'approved_at']
                and (nk.o ->> 'kind' <> 'price_change' or nk.o ->> 'goods_change' = nk.n ->> 'goods_change')
                and $b$ || tinh_lai || $b$$l$),$b$];
begin
  for i in 0 .. 2 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
