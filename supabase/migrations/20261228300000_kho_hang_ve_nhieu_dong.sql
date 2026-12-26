-- Ghi nhiều dòng hàng hoàn trong MỘT câu lệnh: kho tính y như ghi từng dòng (Codex soát 14db74e lỗi 3, chủ DUYỆT sửa 27/12/2026).
-- Vì sao sai: kho chạy cho dòng đầu thì đã thấy cả các dòng sau của cùng câu lệnh, nên tính luôn phần của chúng theo nguồn, lô của dòng đầu.
-- Cách sửa: ghi xong cả câu lệnh mới tính kho, lần lượt từng dòng; dòng chưa tới lượt coi như chưa có. Thứ tự: theo lần trả (lần duyệt trước đi trước), nên không
-- phụ thuộc thứ tự gửi. Đơn giao trước khi bật kho vẫn sinh lô "khách trả hàng", mỗi dòng một lô như ghi riêng. Không từ chối thêm trường hợp nào.
-- Bỏ dòng hàng về (update): như cũ, từng dòng; bỏ hai dòng trong một câu lệnh vẫn để sau. Không thêm bảng, cột, quyền; không ghi lại dữ liệu cũ.
--
-- hh86.hang_ve_cho: chỉ có giá trị trong lúc private.stock_on_returned_all đang chạy: mã các dòng chưa tới lượt, cách nhau dấu phẩy.
create function private.stock_on_returned_all() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ds uuid[]; dn uuid[]; i integer; o uuid;
begin
  select array_agg(n.id order by n.order_id, coalesce(a.approved_at, a.created_at, n.created_at), n.adjustment_id, n.order_line_id, n.sku collate "C", n.condition desc, n.qty, n.id),
         array_agg(n.order_id order by n.order_id, coalesce(a.approved_at, a.created_at, n.created_at), n.adjustment_id, n.order_line_id, n.sku collate "C", n.condition desc, n.qty, n.id)
    into ds, dn from new_rows n left join public.order_adjustments a on a.id = n.adjustment_id;
  if ds is null then return null; end if;
  -- Nhiều đơn trong một câu lệnh: khóa khách rồi sản phẩm của cả nhóm một lần, cùng thứ tự với private.stock_order_lock, để bớt khóa chéo với người khác.
  if (select count(distinct x) from unnest(dn) x) > 1 then
    perform 1 from public.customers c where c.id in (select y.customer_id from public.orders y where y.id = any (dn)) order by c.id for update;
    perform 1 from public.stock_products s where s.sku in (
        select l.sku from public.order_lines l where l.order_id = any (dn)
        union select a.sku from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = any (dn)
        union select g.sku from public.returned_goods g where g.order_id = any (dn)
        union select m.sku from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = any (dn)) order by s.sku collate "C" for update;
  end if;
  for i in 1 .. array_length(ds, 1) loop
    perform set_config('hh86.hang_ve_cho', array_to_string(ds[i + 1 :], ','), true);
    perform private.stock_order_sync(dn[i], 'goods', ds[i]);
  end loop;
  perform set_config('hh86.hang_ve_cho', '', true);
  return null;
end $$;
revoke all on function private.stock_on_returned_all() from public, anon, authenticated;
drop trigger zz_stock_ins on public.returned_goods;
create trigger zz_stock_ins after insert on public.returned_goods referencing new table as new_rows for each statement execute function private.stock_on_returned_all();

do $mig$
declare
  s text := replace(pg_get_functiondef('private.stock_order_want(uuid)'::regprocedure), chr(13), '');
  a text := $a$on a.id = g.adjustment_id where g.order_id = p_order and g.voided_at is null),$a$;
  b text := $b$on a.id = g.adjustment_id where g.order_id = p_order and g.voided_at is null
             and g.id <> all (coalesce(string_to_array(nullif(current_setting('hh86.hang_ve_cho', true), ''), ',')::uuid[], '{}'))),$b$;   -- dòng cùng câu lệnh chưa tới lượt
begin
  if (length(s) - length(replace(s, a, ''))) <> length(a) then
    raise exception 'HH86_KHO_HANG_VE: không thấy đúng một chỗ cần sửa';
  end if;
  execute replace(s, a, b);
end $mig$;
