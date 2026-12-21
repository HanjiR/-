-- Codex soát cb1b061 (16/12/2026). Chủ duyệt "cắt gốc": mỗi dòng đơn, mỗi sản phẩm chỉ có MỘT mức giá còn hàng.
-- Chỉ thêm hàm và trigger; không thêm cột, không đổi quyền bảng.
--   Sửa ghi sai thêm cùng sản phẩm khác giá, sửa giá một phần của dòng, giao nhầm sang cùng một sản phẩm với giá khác:
--   máy chủ chặn (HH86_LINE_ONE_PRICE). Kiểm sau mỗi lệnh ghi (kể cả yêu cầu chờ duyệt: tính như thể đã duyệt) và mỗi lệnh duyệt
--   (kể cả yêu cầu chờ duyệt đã tạo trước khi có quy tắc này). Sửa giá CẢ dòng (bớt hết giá cũ, thêm giá mới trong cùng một lệnh) vẫn được.
--   Chỉ kiểm khi lệnh có phần THÊM hàng: dữ liệu cũ đã có hai mức vẫn trả hàng, giao thiếu được (không tạo thêm mức).
--   Công thức "tràn" giữ nguyên trong lượt này (ghi ở docs/plan.md: sau này có thể gỡ cho gọn).
-- Quyền (Codex cb1b061): private.sku_replay_x và private.removal_value chỉ dùng nội bộ (gọi từ hàm quyền máy chủ):
--   người đăng nhập không gọi thẳng được.

create or replace function private.line_one_price_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k   record;
  cnt integer;
begin
  for k in select distinct nr.order_line_id lid, nr.sku from new_rows nr
            where nr.kind not in ('customer_bears', 'price_change') and coalesce(nr.qty_change, 0) > 0 and nr.status in ('approved', 'pending') loop
    select count(*) into cnt from (
      select z.p, sum(z.qq) qq from (
        select r.price p, r.q qq from private.sku_replay(k.lid, k.sku, null) r
        union all
        -- Yêu cầu chờ duyệt ghi trong cùng lệnh: tính như thể đã duyệt (sửa giá cả dòng gửi một lần thì vẫn còn một mức).
        select x.unit_price, x.qty_change from new_rows x
         where x.order_line_id = k.lid and x.sku = k.sku and x.status = 'pending'
           and x.kind not in ('customer_bears', 'price_change') and coalesce(x.qty_change, 0) <> 0) z
       group by z.p) y
     where y.qq > 0;
    if cnt > 1 then
      raise exception 'HH86_LINE_ONE_PRICE' using hint = 'Mỗi dòng chỉ một giá: phần hàng giá khác ghi thành dòng riêng.';
    end if;
  end loop;
  return null;
end $$;
revoke all on function private.line_one_price_check() from public, anon, authenticated;

create trigger z_one_price_ins after insert on public.order_adjustments
  referencing new table as new_rows for each statement execute function private.line_one_price_check();
create trigger z_one_price_upd after update on public.order_adjustments
  referencing new table as new_rows for each statement execute function private.line_one_price_check();

do $$
declare f text;
begin
  foreach f in array array['private.sku_replay_x(uuid, text, uuid, numeric, bigint, uuid)', 'private.removal_value(uuid, numeric)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
