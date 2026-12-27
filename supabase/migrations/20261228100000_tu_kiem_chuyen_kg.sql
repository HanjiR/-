-- Tự kiểm mỗi đêm, điều A1 và LAI: bắt được lần chuyển kg giữa hai dòng ghi sai tiền vì thứ tự bản ghi (Codex soát 14db74e lỗi 1, chủ DUYỆT 27/12/2026).
-- Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(); phản hồi giữ nguyên dạng, phien_ban vẫn 2. Không đổi bảng, quyền, tiền.
--
-- 1. Phần thêm cùng nhận một phần bớt được chia theo thứ tự dòng trong đơn (20261228000000). Lần ghi trước tệp đó chia theo thứ tự duyệt: vẫn đúng.
-- 2. Trước đây số chỉ khớp công thức CŨ được cho qua khi trước đó chưa có số nào chỉ khớp công thức mới, nên có lần ghi sai lọt (thêm trước, bớt sau).
--    Nay phân biệt chắc bằng nhật ký: cột "nguon" của order_adjustments (20261222900000) lên máy chủ cùng lượt với quy tắc giá thực (20261224200000), nên bản ghi
--    mà nhật ký lúc duyệt đã có tên cột đó là ghi theo quy tắc mới, chỉ được khớp công thức mới. Bản ghi cũ hơn: như trước.
-- 3. Bản ghi đã duyệt chỉ được đổi tiền ngay trong giao dịch ghi hoặc duyệt nó (bước tính lại của máy chủ). Số sau khi đổi vẫn phải đúng công thức ở A1.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
$a$              tu_gt := 0; moi_gt := 0;
              if a.qm > 0 then
$a$,
$b$              for cach_gt in 1 .. 2 loop   -- 1: phần thêm chia theo thứ tự dòng trong đơn; 2: theo thứ tự duyệt (lần ghi trước 20261228000000)
              tu_gt := 0; moi_gt := 0;
              if a.qm > 0 and cach_gt = 1 then
                select coalesce(sum(y.qty_change), 0) into qp_gt
                  from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id join public.order_lines al on al.id::text || ':' || a.sku = a.khoa
                 where yl.order_id = a.don and y.id <> a.id and y.kind = 'entry_fix' and y.status = 'approved' and y.qty_change > 0
                   and y.created_at = a.gui_luc and y.created_by is not distinct from a.gui_boi and y.sku = a.sku and y.unit_price = a.unit_price
                   and (yl.created_at, yl.id, coalesce(y.approved_at, y.created_at), y.id) < (al.created_at, al.id, coalesce(a.duyet_luc, a.gui_luc), a.id);
                tu_gt := least(a.qty_change, greatest(a.qm - qp_gt, 0));
                moi_gt := round(a.gm * (qp_gt + tu_gt) / a.qm) - round(a.gm * qp_gt / a.qm);
              elsif a.qm > 0 then
$b$,
$a$                moi_gt := moi_gt + round(con_gt * a.unit_price) - case when a.tien > 0 then round(round(con_gt * a.unit_price) * a.chia / a.tien) else 0 end;
              end if;
$a$,
$b$                moi_gt := moi_gt + round(con_gt * a.unit_price) - case when a.tien > 0 then round(round(con_gt * a.unit_price) * a.chia / a.tien) else 0 end;
              end if;
              exit when moi_gt = a.goods_change or a.qm is null;
              end loop;
$b$,
$a$b.qm, b.gm, x.id::text khoa_x,$a$,
$b$b.qm, b.gm, x.approved_at duyet_luc, x.id::text khoa_x,$b$,
$a$if a.goods_change = moi_gt then doi_gt := least(doi_gt, luc_gt); else so_cu_gt := so_cu_gt || luc_gt; end if;$a$,
$b$if a.goods_change = moi_gt then doi_gt := least(doi_gt, luc_gt);
            elsif exists (select 1 from public.audit_log h where h.id = luc_gt and h.new_data ? 'nguon') then n2 := n2 + 1;   -- ghi khi đã có quy tắc mới
            else so_cu_gt := so_cu_gt || luc_gt; end if;$b$,
$a$          ('LAI', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'goods_change', 'surcharge_change'], '{}', 'id', 'is not null', 'false'),$a$,
$b$          ('LAI', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'goods_change', 'surcharge_change'], '{}', 'id', 'is not null',
             -- máy chủ tính lại phần chuyển ngay trong giao dịch vừa ghi hoặc duyệt bản ghi đó
             $l$nk.o ->> 'status' = 'approved' and nk.o ->> 'kind' = 'entry_fix' and nk.o - array['goods_change', 'surcharge_change'] = nk.n - array['goods_change', 'surcharge_change']
                and exists (select 1 from public.audit_log p join public.audit_log q on q.id = nk.id and q.at = p.at where p.table_name = 'order_adjustments' and p.row_key = nk.row_key and p.id < nk.id
                              and p.new_data ->> 'status' = 'approved' and coalesce(p.old_data ->> 'status', '') <> 'approved')$l$),$b$];
begin
  for i in 0 .. 4 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
