-- Phiếu của đơn KHÔNG có chiết khấu không được in dòng chiết khấu (24/12/2026, lỗi gặp lúc gộp nhánh kho). Chỉ sửa hàm dựng phiếu private.phieu_replay.
-- Vì sao: từ 20261224200000, phần thêm của Sửa ghi sai theo giá thực có thể ít hơn số lượng × đơn giá 1 đồng do làm tròn. Hàm dựng phiếu coi 1 đồng
-- đó là chiết khấu: đơn 1 kg × 100.001 đ ghi thêm 8 lần 0,5 kg thì phiếu ra "Chiết khấu 4 đ" và "Làm tròn 4 đ", dù đơn không có chiết khấu nào.
-- Tiền hàng, thu thêm, còn nợ, số trên QR không đổi một đồng: chỉ hai dòng chiết khấu và làm tròn cùng về 0. App vốn đã tính như vậy.
do $mig$
declare
  s text := replace(pg_get_functiondef('private.phieu_replay(uuid)'::regprocedure), chr(13), '');
  cu text := 'ds[k] := ds[k] + greatest(round(a.qty_change * a.unit_price)::bigint + dp - a.goods_change, 0);';
begin
  if (length(s) - length(replace(s, cu, ''))) <> length(cu) then raise exception 'HH86_PHIEU: không thấy đúng một chỗ cần sửa'; end if;
  execute replace(s, cu, 'ds[k] := ds[k] + case when exists (select 1 from public.orders od where od.id = p_order and od.discount_total > 0)
                               then greatest(round(a.qty_change * a.unit_price)::bigint + dp - a.goods_change, 0) else 0 end;');
end $mig$;
