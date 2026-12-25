-- Tự kiểm mỗi đêm theo quy tắc giá thực của Sửa ghi sai (24/12/2026, lúc gộp nhánh kho). Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(), điều A1.
-- Vì sao: 20261223100000 tính lại tiền từng điều chỉnh theo công thức cũ. Từ 20261224200000 (cách 1, chủ DUYỆT 24/12/2026) phần thêm của Sửa ghi
-- sai theo giá thực của mức giá và phần chuyển giữa hai dòng mang đúng tiền phần bớt, nên tự kiểm báo nhầm A1 dù tiền máy chủ ghi đúng.
-- Không đổi bảng, quyền, hay cách tính tiền nào. Không sửa tệp cũ vì tệp đó có thể đã chạy.
--
-- Số đã ghi trước khi đổi quy tắc thì giữ nguyên, không tính lại (chủ duyệt), nên một điều chỉnh đúng khi khớp công thức mới HOẶC công thức cũ.
-- Quy tắc chỉ đổi một lần: từ lần duyệt đầu tiên mà số chỉ khớp công thức mới (theo thứ tự nhật ký), số chỉ khớp công thức cũ là lỗi.
-- Sửa một dòng sau khi ghi vẫn bị bắt nhờ so nhật ký, không phụ thuộc công thức.
-- Không bắt được: số bị sửa thành đúng số của công thức cũ (thường lệch 1 đồng), nhật ký cũng bị sửa theo, và trước đó chưa có số nào chỉ khớp
-- công thức mới. Khi đó nó giống hệt một số ghi từ trước khi đổi quy tắc.
--
-- Thay đúng bốn đoạn trong thân hàm; không thấy đúng một chỗ thì dừng, không áp gì.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
-- 1. biến
$a$  q    numeric; v bigint; bq numeric; bv bigint; gia bigint; mong bigint;
$a$,
$b$  q    numeric; v bigint; bq numeric; bv bigint; gia bigint; mong bigint;
  -- bq, bv: gốc theo cách cũ (lấy lại sau mỗi lần thêm). gq_gt, gv_gt: gốc giá thực (24/12/2026), giữ nguyên qua các lần Sửa ghi sai thêm bớt.
  gq_gt numeric; gv_gt bigint; moi_gt bigint; eq_gt numeric; ev_gt bigint; con_gt numeric; tu_gt numeric; qp_gt numeric;
  muc_gt jsonb := '{}';   -- gốc giá thực của các mức giá đã hết hàng, để mức đó có hàng lại thì dùng tiếp
  luc_gt bigint; doi_gt bigint; so_cu_gt bigint[] := '{}';   -- thứ tự duyệt trong nhật ký; lần đầu chỉ khớp công thức mới; các lần chỉ khớp công thức cũ
$b$,
-- 2. phần bớt của dòng khác trong cùng lần gửi (chuyển kg giữa hai dòng)
$a$                 case when ck.tong > 0 then round(ck.d * ck.cong / ck.tong) - round(ck.d * (ck.cong - ck.tien) / ck.tong) else 0 end chia
            from public.order_adjustments x left join ck on ck.id = x.order_line_id
$a$,
$b$                 case when ck.tong > 0 then round(ck.d * ck.cong / ck.tong) - round(ck.d * (ck.cong - ck.tien) / ck.tong) else 0 end chia,
                 b.qm, b.gm, x.id::text khoa_x, x.created_at gui_luc, x.created_by gui_boi, ck.order_id don, x.sku
            from public.order_adjustments x left join ck on ck.id = x.order_line_id
            left join lateral (
              select sum(-y.qty_change) qm, sum(-y.goods_change) gm
                from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id
               where x.kind = 'entry_fix' and x.qty_change > 0 and yl.order_id = ck.order_id and y.order_line_id <> x.order_line_id
                 and y.kind = 'entry_fix' and y.status = 'approved' and y.qty_change < 0 and y.created_at = x.created_at
                 and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price) b on true
$b$,
-- 3. tính lại từng điều chỉnh
$a$            gia := case when a.la_goc then a.gia_goc end;
            bq := q; bv := v;
          end if;
          if a.kind = 'price_change' then
            mong := a.goods_change;
          elsif a.qty_change > 0 then
            mong := round(a.qty_change * a.unit_price);
            if a.kind = 'entry_fix' and a.tien > 0 then
              mong := mong - round(mong * a.chia / a.tien);
            end if;
            if q > 0 and gia is distinct from a.unit_price then n2 := n2 + 1; end if;
            gia := a.unit_price;
          else
            mong := case when v <= 0 then 0
                         when -a.qty_change >= q then -v
                         else least(round(bv * (q + a.qty_change) / bq) - v, 0) end;
          end if;
          if mong is distinct from a.goods_change then n2 := n2 + 1; end if;
          q := q + a.qty_change; v := v + a.goods_change;
          if a.kind = 'price_change' or a.qty_change > 0 then bq := q; bv := v; end if;
$a$,
$b$            gia := case when a.la_goc then a.gia_goc end;
            bq := q; bv := v; gq_gt := q; gv_gt := v; muc_gt := '{}';
          end if;
          eq_gt := null; ev_gt := null;
          if a.kind = 'price_change' then
            mong := a.goods_change; moi_gt := mong;
          elsif a.qty_change > 0 then
            mong := round(a.qty_change * a.unit_price);
            if a.kind = 'entry_fix' and a.tien > 0 then
              mong := mong - round(mong * a.chia / a.tien);
            end if;
            moi_gt := mong;
            if gia is distinct from a.unit_price then
              if q > 0 then n2 := n2 + 1; end if;
              if gia is not null then muc_gt := muc_gt || jsonb_build_object(gia::text, jsonb_build_array(gq_gt, gv_gt)); end if;
              gq_gt := (muc_gt -> a.unit_price::text ->> 0)::numeric; gv_gt := (muc_gt -> a.unit_price::text ->> 1)::bigint;
            end if;
            gia := a.unit_price;
            if a.kind = 'entry_fix' then
              -- gốc giá thực của mức: gốc đang giữ nếu số đang có còn khớp gốc đó, không thì chính số đang có; mức chưa từng có hàng: không có gốc
              if gq_gt > 0 and ((q <= 0 and v = 0) or (q > 0 and v = round(gv_gt * q / gq_gt))) then eq_gt := gq_gt; ev_gt := gv_gt;
              elsif q > 0 then eq_gt := q; ev_gt := v; end if;
              -- phần chuyển từ dòng khác: đúng tiền phần bớt, chia theo số lượng, theo thứ tự được duyệt trong nhật ký
              tu_gt := 0; moi_gt := 0;
              if a.qm > 0 then
                select coalesce(sum(y.qty_change), 0) into qp_gt
                  from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id
                 where yl.order_id = a.don and y.id <> a.id and y.kind = 'entry_fix' and y.status = 'approved' and y.qty_change > 0
                   and y.created_at = a.gui_luc and y.created_by is not distinct from a.gui_boi and y.sku = a.sku and y.unit_price = a.unit_price
                   and (select min(h.id) from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key = y.id::text and h.new_data ->> 'status' = 'approved')
                     < (select min(h.id) from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key = a.khoa_x and h.new_data ->> 'status' = 'approved');
                tu_gt := least(a.qty_change, greatest(a.qm - qp_gt, 0));
                moi_gt := round(a.gm * (qp_gt + tu_gt) / a.qm) - round(a.gm * qp_gt / a.qm);
              end if;
              con_gt := a.qty_change - tu_gt;
              if con_gt > 0 and eq_gt is not null then
                moi_gt := moi_gt + greatest(round(ev_gt * (q + con_gt) / eq_gt) - v, 0);
              elsif con_gt > 0 then
                moi_gt := moi_gt + round(con_gt * a.unit_price) - case when a.tien > 0 then round(round(con_gt * a.unit_price) * a.chia / a.tien) else 0 end;
              end if;
            end if;
          else
            mong := case when v <= 0 then 0
                         when -a.qty_change >= q then -v
                         else least(round(bv * (q + a.qty_change) / bq) - v, 0) end;
            moi_gt := case when v <= 0 then 0
                        when -a.qty_change >= q then -v
                        else least(round(gv_gt * (q + a.qty_change) / gq_gt) - v, 0) end;
          end if;
          if mong is distinct from a.goods_change and moi_gt is distinct from a.goods_change then n2 := n2 + 1;
          elsif mong is distinct from moi_gt then
            select min(h.id) into luc_gt from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key = a.khoa_x and h.new_data ->> 'status' = 'approved';
            if a.goods_change = moi_gt then doi_gt := least(doi_gt, luc_gt); else so_cu_gt := so_cu_gt || luc_gt; end if;
          end if;
          q := q + a.qty_change; v := v + a.goods_change;
          if a.kind = 'price_change' or a.qty_change > 0 then bq := q; bv := v; end if;
          if eq_gt is not null and round(ev_gt * q / eq_gt) = v then gq_gt := eq_gt; gv_gt := ev_gt;
          elsif a.qty_change > 0 or (a.kind = 'price_change' and q > 0) then gq_gt := q; gv_gt := v; end if;
$b$,
-- 4. số chỉ khớp công thức cũ mà duyệt sau lần đầu dùng công thức mới
$a$        end loop;
        n := n + n2;

        -- Hàng hỏng khách chịu qua lần trả:$a$,
$b$        end loop;
        n := n + n2 + (select count(*) from unnest(so_cu_gt) x where x > doi_gt);

        -- Hàng hỏng khách chịu qua lần trả:$b$];
begin
  for i in 0 .. 3 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
