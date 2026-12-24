-- Kho thành phẩm (chủ DUYỆT 24/12/2026): bán hàng xem thêm "Khách đã đặt" và "Còn bán được".
-- Một hàm CHỈ ĐỌC, không thêm bảng, cột, không đổi hàm nào đang có. Cách đếm giống hh86_kho_xem(): chỉ đơn đã xác nhận, chưa giao; ba số cùng một lần đọc.
-- Chỉ trả mã sản phẩm và ba con số: không có giá vốn, lô, nhà cung cấp, đơn hay khách. hh86_kho_xem, hh86_kho_mo, hh86_kho_don vẫn chặn bán hàng như cũ.

create or replace function public.hh86_kho_con_ban() returns table (sku text, ton numeric, dat numeric, con_ban numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant', 'sales') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query
    select s.sku, t.ton, d.dat, t.ton - d.dat
      from public.stock_products s
      cross join lateral (select private.stock_balance(s.sku) as ton) t
      cross join lateral (select coalesce(sum(l.qty_ordered), 0) as dat from public.order_lines l join public.orders o on o.id = l.order_id
                           where l.sku = s.sku and l.removed_at is null and o.status = 'confirmed') d
     order by s.sku;
end $$;
comment on function public.hh86_kho_con_ban() is 'Màn Kho cho bán hàng (chỉ đọc): trong kho, khách đã đặt, còn bán được của từng sản phẩm. Không có giá vốn, lô, nhà cung cấp, khách.';

revoke all on function public.hh86_kho_con_ban() from public, anon, authenticated;
grant execute on function public.hh86_kho_con_ban() to authenticated;
