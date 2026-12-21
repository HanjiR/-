-- Dữ liệu giả cho bộ thử đồng thời (ghi hẳn, vì hai phiên phải cùng thấy). Mọi tên, số tiền là giả.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'), ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test');
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'), ('00000000-0000-0000-0000-00000000000b', 'Kế toán (giả)', 'accountant'),
  ('00000000-0000-0000-0000-00000000000c', 'Bán hàng A (giả)', 'sales');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_rest', '00000000-0000-0000-0000-00000000000c', '0900 000 101', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 50000, '2026-01-01');
-- Tạo và giao một đơn 1 kg × 100.000 cho khách A1 (người đang đăng nhập).
create function public.t_giao_don(oid uuid) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, '10000000-0000-0000-0000-0000000000a1', 'draft', private.vn_today());
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', 1, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function public.t_giao_don(uuid) to authenticated;
create function public.t_giao_don_kg(oid uuid, kg numeric) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, '10000000-0000-0000-0000-0000000000a1', 'draft', private.vn_today());
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', kg, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function public.t_giao_don_kg(uuid, numeric) to authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select public.t_giao_don('20000000-0000-0000-0000-0000000000d1');
reset role;
