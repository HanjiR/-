-- Bộ kiểm thử "Soát chéo" (14/12/2026): tái hiện các lỗi hai người soát (Duet, Codex) báo, nhóm 1 và nhóm 2.
-- Mỗi mục: ca tái hiện lỗi trước, rồi ca kiểm cách sửa. CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả.
-- Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu. Mọi tên, số tiền dưới đây đều là dữ liệu giả.

begin;

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon;
grant insert, select on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;

create function t.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  if uid is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;
create function t.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail)
$$;
create function t.blocked(name text, stmt text) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  perform t.ok(name, n = 0, 'không lỗi, ' || n || ' dòng bị ảnh hưởng');
exception when others then
  perform t.ok(name, true, sqlerrm);
end $$;
-- Bị chặn với đúng mã lỗi.
create function t.blocked_with(name text, code text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, false, 'không lỗi');
exception when others then
  perform t.ok(name, sqlerrm like '%' || code || '%', sqlerrm);
end $$;
create function t.runs(name text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, true);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
grant execute on all functions in schema t to authenticated, anon;

-- Người dùng, khách, sản phẩm giả ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'),
  ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test'),
  ('00000000-0000-0000-0000-00000000000d', 'banhang.b@vidu.test'),
  ('00000000-0000-0000-0000-00000000000e', 'marketing@vidu.test');
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'),
  ('00000000-0000-0000-0000-00000000000b', 'Kế toán (giả)', 'accountant'),
  ('00000000-0000-0000-0000-00000000000c', 'Bán hàng A (giả)', 'sales'),
  ('00000000-0000-0000-0000-00000000000d', 'Bán hàng B (giả)', 'sales'),
  ('00000000-0000-0000-0000-00000000000e', 'Marketing (giả)', 'marketing');

\set O '''00000000-0000-0000-0000-00000000000a'''
\set K '''00000000-0000-0000-0000-00000000000b'''
\set A '''00000000-0000-0000-0000-00000000000c'''
\set BB '''00000000-0000-0000-0000-00000000000d'''
\set M '''00000000-0000-0000-0000-00000000000e'''

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_rest', :A, '0900 000 101', 'active', 0),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T03', 'Nhà hàng Mẫu B1', 't_rest', :BB, '0900 000 103', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg');
insert into public.products (sku, name, base_unit) values ('T-CM-2', 'Chả mực loại 2 (giả, chưa có giá vốn)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 200000, '2026-01-01');

-- Giá vốn đang dùng của dòng (đúng sản phẩm, chưa bỏ) duy nhất của một đơn.
create function t.lc(oid uuid) returns public.order_line_costs language sql as $$
  select c.* from public.order_line_costs c join public.order_lines l on l.id = c.order_line_id and c.sku = l.sku
   where l.order_id = oid and l.removed_at is null order by c.id desc limit 1 $$;
create function t.line(oid uuid) returns uuid language sql as $$
  select id from public.order_lines where order_id = oid and removed_at is null limit 1 $$;
grant execute on function t.line(uuid) to authenticated;
-- Tạo đơn một dòng (người đang đăng nhập), xác nhận đơn.
create function t.mk(oid uuid, cid uuid, sku text, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, sku, qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
end $$;
grant execute on function t.mk(uuid, uuid, text, numeric, bigint) to authenticated;

\set A1 '''10000000-0000-0000-0000-0000000000a1'''
\set B1 '''10000000-0000-0000-0000-0000000000b1'''
-- Hàm thử ---------------------------------------------------------------------------------------------------------
create function t.deliver1(oid uuid, cid uuid, qty numeric, price bigint, d date default current_date) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', d);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.deliver1(uuid, uuid, numeric, bigint, date) to authenticated;
create function t.line1(oid uuid) returns uuid language sql as $$ select id from public.order_lines where order_id = oid limit 1 $$;
grant execute on function t.line1(uuid) to authenticated;
-- Nợ còn lại của đơn (khoản nợ chưa bỏ).
create function t.out(oid uuid) returns numeric language sql as $$
  select coalesce(sum(total_outstanding), 0) from public.receivable_balances where order_id = oid and voided_at is null $$;
create function t.credit(cid uuid) returns bigint language sql as $$ select coalesce((select credit from public.customer_credits where customer_id = cid), 0) $$;
create function t.st(oid uuid) returns text language sql as $$ select status from public.orders where id = oid $$;
create function t.rv(oid uuid) returns public.delivery_reversals language sql as $$
  select * from public.delivery_reversals where order_id = oid order by created_at desc, id desc limit 1 $$;
grant execute on function t.rv(uuid) to authenticated;
create function t.vn_today() returns date language sql as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date $$;

-- Khách có khoản thu thêm 4,5%, để thử chiết khấu và khoản thu thêm.
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a2', 'KH-T02', 'Nhà hàng Mẫu A2', 't_rest', :A, '0900 000 102', 'active', 450);
\set A2 '''10000000-0000-0000-0000-0000000000a2'''
-- Số lượng còn lại của một sản phẩm trong đơn: số đã giao + điều chỉnh đã duyệt.
create function t.qty(oid uuid, s text) returns numeric language sql as $$ select private.order_sku_qty(oid, s) $$;
grant execute on function t.qty(uuid, text) to authenticated;
-- Thêm một điều chỉnh số lượng (người đang đăng nhập).
create function t.adj(oid uuid, k text, q numeric, st text default 'approved') returns void language plpgsql as $$
begin
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status, reason_code)
  values (t.line1(oid), k, q, 'Lý do giả', st, case when k = 'return' then 'changed_mind' end);
end $$;
grant execute on function t.adj(uuid, text, numeric, text) to authenticated;

-- ===== Mục 1: trần số lượng của trả hàng, giao thiếu, giao nhầm, giảm giá ===========================================
select t.as_user(:O);
select t.runs('1.01 Chủ giao đơn S1: 10 kg × 100.000', $q$ select t.deliver1('20000000-0000-0000-0000-00000000a101'::uuid, '10000000-0000-0000-0000-0000000000a1', 10, 100000) $q$);
select t.runs('1.02 Chủ ghi trả 6 kg (đã duyệt)', $q$ select t.adj('20000000-0000-0000-0000-00000000a101', 'return', -6) $q$);
select t.as_user(:K);
select t.blocked_with('1.03 Kế toán ghi trả thêm 6 kg (còn 4 kg): bị chặn', 'HH86_ADJUST_TOO_MUCH',
  $q$ select t.adj('20000000-0000-0000-0000-00000000a101', 'return', -6) $q$);
select t.as_admin();
select t.ok('1.04 Đơn S1 còn 4 kg, không âm', t.qty('20000000-0000-0000-0000-00000000a101', 'T-CM-1') = 4);
select t.as_user(:K);
select t.blocked_with('1.05 Kế toán ghi giao thiếu 5 kg (còn 4 kg): bị chặn', 'HH86_ADJUST_TOO_MUCH',
  $q$ select t.adj('20000000-0000-0000-0000-00000000a101', 'short', -5) $q$);
select t.blocked_with('1.06 Kế toán ghi giao nhầm 5 kg (còn 4 kg): bị chặn', 'HH86_ADJUST_TOO_MUCH',
  $q$ select t.adj('20000000-0000-0000-0000-00000000a101', 'wrong_item', -5) $q$);
select t.runs('1.07 Kế toán ghi trả đúng 4 kg còn lại: được', $q$ select t.adj('20000000-0000-0000-0000-00000000a101', 'return', -4) $q$);
select t.as_admin();
select t.ok('1.08 Đơn S1 còn 0 kg', t.qty('20000000-0000-0000-0000-00000000a101', 'T-CM-1') = 0);
-- Đang chờ duyệt cũng tính vào trần.
select t.as_user(:O);
select t.runs('1.09 Chủ giao đơn S2: 10 kg', $q$ select t.deliver1('20000000-0000-0000-0000-00000000a102'::uuid, '10000000-0000-0000-0000-0000000000a1', 10, 100000) $q$);
select t.as_user(:A);
select t.runs('1.10 Bán hàng ghi trả 6 kg (chờ duyệt)', $q$ select t.adj('20000000-0000-0000-0000-00000000a102', 'return', -6, 'pending') $q$);
select t.blocked_with('1.11 Bán hàng ghi trả thêm 6 kg (6 đang chờ): bị chặn', 'HH86_ADJUST_TOO_MUCH',
  $q$ select t.adj('20000000-0000-0000-0000-00000000a102', 'return', -6, 'pending') $q$);
select t.as_user(:O);
select t.blocked_with('1.12 Chủ ghi giao thiếu 5 kg (6 đang chờ): bị chặn', 'HH86_ADJUST_TOO_MUCH',
  $q$ select t.adj('20000000-0000-0000-0000-00000000a102', 'short', -5) $q$);
select t.runs('1.13 Chủ sửa ghi sai bớt 4 kg (còn 6 kg, 6 đang chờ)', $q$ select t.adj('20000000-0000-0000-0000-00000000a102', 'entry_fix', -4) $q$);
select t.blocked_with('1.14 Sửa ghi sai bớt 1 kg nữa (còn 6, 6 đang chờ): bị chặn', 'HH86_ADJUST_TOO_MUCH',
  $q$ select t.adj('20000000-0000-0000-0000-00000000a102', 'entry_fix', -1) $q$);
select t.runs('1.15 Duyệt trả 6 kg đang chờ (còn đúng 6): được', $q$
  update public.order_adjustments set status = 'approved' where status = 'pending' and order_line_id = t.line1('20000000-0000-0000-0000-00000000a102') $q$);
select t.as_admin();
select t.ok('1.16 Đơn S2 còn 0 kg', t.qty('20000000-0000-0000-0000-00000000a102', 'T-CM-1') = 0);
-- Lúc duyệt: số đã giảm sau lúc ghi thì duyệt bị chặn.
select t.as_user(:O);
select t.runs('1.17 Chủ giao đơn S3: 10 kg', $q$ select t.deliver1('20000000-0000-0000-0000-00000000a103'::uuid, '10000000-0000-0000-0000-0000000000a1', 10, 100000) $q$);
select t.as_user(:A);
select t.runs('1.18 Bán hàng ghi trả 6 kg (chờ duyệt)', $q$ select t.adj('20000000-0000-0000-0000-00000000a103', 'return', -6, 'pending') $q$);
select t.as_admin();
-- Giả lập dữ liệu cũ (trước khi có trần): một dòng giao thiếu 5 kg đã duyệt ghi thẳng.
alter table public.order_adjustments disable trigger c_guard;
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, goods_change, surcharge_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-00000000a103'), 'short', 'T-CM-1', 100000, -5, -500000, 0, 'Dữ liệu cũ giả', 'approved');
alter table public.order_adjustments enable trigger c_guard;
select t.as_user(:O);
select t.blocked_with('1.19 Duyệt trả 6 kg khi chỉ còn 5 kg: bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  update public.order_adjustments set status = 'approved' where status = 'pending' and order_line_id = t.line1('20000000-0000-0000-0000-00000000a103') $q$);
select t.runs('1.20 Từ chối thì vẫn được', $q$
  update public.order_adjustments set status = 'rejected' where status = 'pending' and order_line_id = t.line1('20000000-0000-0000-0000-00000000a103') $q$);
-- Giảm giá: không giảm quá tiền hàng còn lại của đơn.
select t.runs('1.21 Chủ giao đơn S4: 2 kg × 100.000', $q$ select t.deliver1('20000000-0000-0000-0000-00000000a104'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 100000) $q$);
select t.blocked_with('1.22 Giảm giá 250.000 trên đơn 200.000: bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-00000000a104'), 'price_change', -250000, 'Lý do giả', 'approved') $q$);
select t.runs('1.23 Giảm giá 150.000: được', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-00000000a104'), 'price_change', -150000, 'Lý do giả', 'approved') $q$);
select t.blocked_with('1.24 Giảm thêm 60.000 (còn 50.000): bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-00000000a104'), 'price_change', -60000, 'Lý do giả', 'approved') $q$);
select t.as_admin();
select t.ok('1.25 Hàm kiểm trần khóa dòng đơn (FOR UPDATE)', coalesce((select prosrc ~* 'for update' from pg_proc where proname = 'adjust_cap_check'), false));

-- ===== Mục 3: ngày giao, ngày thu do máy chủ đặt theo giờ Việt Nam =================================================
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-00000000a301', '10000000-0000-0000-0000-0000000000a1', 'draft', t.vn_today());
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000a301', 'T-CM-1', 1, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000a301';
select t.runs('3.01 Bấm Đã giao, app (mở từ hôm qua) gửi ngày giao là hôm qua', $q$
  update public.orders set status = 'delivered', delivery_on = t.vn_today() - 1 where id = '20000000-0000-0000-0000-00000000a301' $q$);
select t.as_admin();
select t.ok('3.02 Ngày giao = hôm nay theo giờ Việt Nam (máy chủ đặt)', (select delivery_on = t.vn_today() from public.orders where id = '20000000-0000-0000-0000-00000000a301'));
select t.ok('3.03 Khoản nợ của đơn phát sinh hôm nay', (select bool_and(arisen_on = t.vn_today()) from public.receivables where order_id = '20000000-0000-0000-0000-00000000a301'));
select t.as_user(:O);
select t.blocked_with('3.04 Ghi tiền thu ngày mai: bị chặn', 'HH86_DATE_IN_FUTURE', $q$
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 1000, 'cash', t.vn_today() + 1, 'confirmed') $q$);
select t.runs('3.05 Ghi tiền thu không gửi ngày: máy chủ đặt hôm nay', $q$
  insert into public.payments (id, customer_id, amount, method, status) values ('40000000-0000-0000-0000-00000000a305', '10000000-0000-0000-0000-0000000000a1', 1000, 'cash', 'confirmed') $q$);
select t.as_admin();
select t.ok('3.06 Ngày thu = hôm nay theo giờ Việt Nam', (select paid_on = t.vn_today() from public.payments where id = '40000000-0000-0000-0000-00000000a305'));
select t.as_user(:O);
select t.runs('3.07 Ghi tiền thu của hôm qua (người ghi tự chọn ngày): vẫn được', $q$
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 1000, 'cash', t.vn_today() - 1, 'confirmed') $q$);

-- ===== Mục 4: chiết khấu rồi trả hết hàng ==========================================================================
-- Đơn 10 kg × 100.000 = 1.000.000, chiết khấu 100.000 → tiền hàng 900.000, thu thêm 4,5% = 40.500, khách nợ 940.500.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('20000000-0000-0000-0000-00000000a401', :A2, 'draft', t.vn_today(), 0);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000a401', 'T-CM-1', 10, 100000, 'manual');
update public.orders set discount_total = 100000 where id = '20000000-0000-0000-0000-00000000a401';
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000a401';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000a401';
select t.as_admin();
select t.ok('4.01 Đơn chiết khấu: tiền hàng 900.000, thu thêm 40.500, nợ 940.500', (select goods_total = 900000 and surcharge_total = 40500
  from public.orders where id = '20000000-0000-0000-0000-00000000a401') and t.out('20000000-0000-0000-0000-00000000a401') = 940500);
select t.as_user(:O);
select t.runs('4.02 Trả 4 kg', $q$ select t.adj('20000000-0000-0000-0000-00000000a401', 'return', -4) $q$);
select t.as_admin();
-- Phần trả 4/10: tiền hàng giảm 400.000 − 40.000 chiết khấu = 360.000; còn 540.000, thu thêm 24.300 (giảm 16.200); nợ 564.300.
select t.ok('4.03 Trả 4 kg: tiền hàng giảm 360.000 (đã trừ 40.000 chiết khấu), nợ còn 564.300',
  (select goods_change = -360000 and surcharge_change = -16200 from public.order_adjustments
    where order_line_id = t.line1('20000000-0000-0000-0000-00000000a401') and status = 'approved')
  and t.out('20000000-0000-0000-0000-00000000a401') = 564300, t.out('20000000-0000-0000-0000-00000000a401')::text);
select t.as_user(:O);
select t.runs('4.04 Trả nốt 6 kg', $q$ select t.adj('20000000-0000-0000-0000-00000000a401', 'return', -6) $q$);
select t.as_admin();
select t.ok('4.05 Trả hết: nợ của đơn = 0 (không âm)', t.out('20000000-0000-0000-0000-00000000a401') = 0, t.out('20000000-0000-0000-0000-00000000a401')::text);
select t.ok('4.06 Trả hết: tiền hàng và thu thêm sau điều chỉnh đều = 0', (select o.goods_total + sum(a.goods_change) = 0 and o.surcharge_total + sum(a.surcharge_change) = 0
  from public.orders o join public.order_lines l on l.order_id = o.id join public.order_adjustments a on a.order_line_id = l.id
 where o.id = '20000000-0000-0000-0000-00000000a401' and a.status = 'approved' group by o.goods_total, o.surcharge_total));
-- Chia lẻ ba lần (3, 3, 4 kg), chiết khấu số lẻ: không lệch đồng nào.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('20000000-0000-0000-0000-00000000a402', :A2, 'draft', t.vn_today(), 0);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000a402', 'T-CM-1', 10, 100000, 'manual');
update public.orders set discount_total = 100001 where id = '20000000-0000-0000-0000-00000000a402';
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000a402';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000a402';
select t.adj('20000000-0000-0000-0000-00000000a402', 'return', -3);
select t.adj('20000000-0000-0000-0000-00000000a402', 'return', -3);
select t.adj('20000000-0000-0000-0000-00000000a402', 'return', -4);
select t.as_admin();
select t.ok('4.07 Trả 3 lần lẻ (chiết khấu 100.001): nợ đơn = 0', t.out('20000000-0000-0000-0000-00000000a402') = 0, t.out('20000000-0000-0000-0000-00000000a402')::text);
select t.as_user(:O);
select t.runs('4.08 Đơn không chiết khấu 3 kg × 100.000, trả 1 kg', $q$
  select t.deliver1('20000000-0000-0000-0000-00000000a403'::uuid, '10000000-0000-0000-0000-0000000000a2', 3, 100000);
  select t.adj('20000000-0000-0000-0000-00000000a403', 'return', -1) $q$);
select t.as_admin();
select t.ok('4.09 Không chiết khấu: giữ như cũ, giảm 100.000 và 4.500', (select goods_change = -100000 and surcharge_change = -4500 from public.order_adjustments
  where order_line_id = t.line1('20000000-0000-0000-0000-00000000a403')));

-- @NHOM2

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
