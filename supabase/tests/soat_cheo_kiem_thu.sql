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
-- Ca cần đơn giao ngày cũ: giả lập máy chủ ghi thay (như chuyển dữ liệu cũ), vẫn biết người giao.
create function t.giao_ngay_cu(oid uuid) returns void language plpgsql as $$
declare r text := current_user;
begin
  execute 'reset role';
  update public.orders set status = 'delivered' where id = oid;
  if r <> current_user then execute format('set local role %I', r); end if;
end $$;
grant execute on function t.giao_ngay_cu(uuid) to authenticated;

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
alter table public.order_adjustments disable trigger c_line_cap;   -- trần theo dòng (đợt Codex mục 8) cũng chưa có ở dữ liệu cũ
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, goods_change, surcharge_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-00000000a103'), 'short', 'T-CM-1', 100000, -5, -500000, 0, 'Dữ liệu cũ giả', 'approved');
alter table public.order_adjustments enable trigger c_line_cap;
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

-- ===== Mục 5: điều chỉnh làm tăng nợ phải trừ tiền trả trước =======================================================
select t.as_user(:O);
select t.runs('5.01 Giao đơn T5 1 kg × 100.000 cho khách B1; khách trả 300.000 (dư 200.000 trả trước)', $q$
  select t.deliver1('20000000-0000-0000-0000-00000000a501'::uuid, '10000000-0000-0000-0000-0000000000b1', 1, 100000);
  insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000b1', 300000, 'cash', 'confirmed') $q$);
select t.as_admin();
select t.ok('5.02 Trước: nợ 0, trả trước 200.000', t.out('20000000-0000-0000-0000-00000000a501') = 0 and t.credit('10000000-0000-0000-0000-0000000000b1') = 200000);
select t.as_user(:O);
select t.runs('5.03 Chủ ghi tăng giá 50.000 (đã duyệt)', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-00000000a501'), 'price_change', 50000, 'Lý do giả', 'approved') $q$);
select t.as_admin();
select t.ok('5.04 Sau: máy chủ trừ trả trước vào phần tăng: nợ 0, trả trước còn 150.000',
  t.out('20000000-0000-0000-0000-00000000a501') = 0 and t.credit('10000000-0000-0000-0000-0000000000b1') = 150000,
  t.out('20000000-0000-0000-0000-00000000a501') || ' / ' || t.credit('10000000-0000-0000-0000-0000000000b1'));
-- Tăng nợ do bán hàng ghi, chờ duyệt: trừ lúc duyệt.
select t.as_user(:O);
insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status)
  values ('30000000-0000-0000-0000-00000000a505', t.line1('20000000-0000-0000-0000-00000000a501'), 'price_change', 30000, 'Lý do giả', 'pending');
select t.as_admin();
select t.ok('5.05 Đang chờ duyệt: chưa trừ', t.credit('10000000-0000-0000-0000-0000000000b1') = 150000);
select t.as_user(:K);
update public.order_adjustments set status = 'approved' where id = '30000000-0000-0000-0000-00000000a505';
select t.as_admin();
select t.ok('5.06 Kế toán duyệt: trừ ngay, nợ 0, trả trước 120.000', t.out('20000000-0000-0000-0000-00000000a501') = 0
  and t.credit('10000000-0000-0000-0000-0000000000b1') = 120000, t.out('20000000-0000-0000-0000-00000000a501') || ' / ' || t.credit('10000000-0000-0000-0000-0000000000b1'));

-- ===== Mục 6: hạn trả tính theo ngày giao (delivery_on của lần giao cuối), không theo giờ máy ghi =================
-- Đơn ghi lại từ dữ liệu cũ: giao ngày (hôm nay − 30), nhưng giờ máy ghi là hôm nay.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-00000000a601', '10000000-0000-0000-0000-0000000000a1', 'draft', t.vn_today() - 30);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000a601', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000a601';
select t.giao_ngay_cu('20000000-0000-0000-0000-00000000a601');
select t.as_user(:K);
select t.runs('6.01 Kế toán ghi trả 1 kg đơn giao cách đây 30 ngày (hạn 14 ngày)', $q$ select t.adj('20000000-0000-0000-0000-00000000a601', 'return', -1) $q$);
select t.as_admin();
select t.ok('6.02 Quá hạn theo ngày giao: phải chờ chủ duyệt', (select status = 'pending' from public.order_adjustments
  where order_line_id = t.line1('20000000-0000-0000-0000-00000000a601')));

-- ===== Mục 7: duyệt chậm không làm thành quá hạn ====================================================================
-- Đơn giao cách đây 17 ngày; bán hàng ghi trả từ 4 ngày trước (lúc đó mới 13 ngày, còn hạn); kế toán duyệt hôm nay.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-00000000a701', '10000000-0000-0000-0000-0000000000a1', 'draft', t.vn_today() - 17);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000a701', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000a701';
select t.giao_ngay_cu('20000000-0000-0000-0000-00000000a701');
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code)
  values ('30000000-0000-0000-0000-00000000a701', t.line1('20000000-0000-0000-0000-00000000a701'), 'return', -1, 'Lý do giả', 'changed_mind');
select t.as_admin();
alter table public.order_adjustments disable trigger b_stamp_created;
alter table public.order_adjustments disable trigger c_guard;
update public.order_adjustments set created_at = now() - interval '4 days' where id = '30000000-0000-0000-0000-00000000a701';
alter table public.order_adjustments enable trigger c_guard;
alter table public.order_adjustments enable trigger b_stamp_created;
select t.as_user(:K);
select t.runs('7.01 Kế toán duyệt trả hàng ghi lúc còn hạn (ghi ngày 13, duyệt ngày 17): được', $q$
  update public.order_adjustments set status = 'approved' where id = '30000000-0000-0000-0000-00000000a701' $q$);
-- Ghi lúc đã quá hạn thì kế toán vẫn không tự duyệt được.
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code)
  values ('30000000-0000-0000-0000-00000000a702', t.line1('20000000-0000-0000-0000-00000000a701'), 'return', -1, 'Lý do giả', 'changed_mind');
select t.as_user(:K);
select t.blocked_with('7.02 Ghi lúc đã quá hạn (ngày 17): kế toán duyệt bị chặn, chỉ chủ', 'HH86_LATE_RETURN_OWNER_ONLY', $q$
  update public.order_adjustments set status = 'approved' where id = '30000000-0000-0000-0000-00000000a702' $q$);

-- ===== Mục 8: hủy đơn và trả hàng chồng nhau ========================================================================
-- (a) Bán 5 kg, trả 2 kg, 2 kg về hỏng khách chịu (máy chủ ghi "khách chịu hàng hỏng"), rồi hủy cả đơn.
select t.as_user(:O);
select t.runs('8.01 Giao T8 5 kg × 100.000, trả 2 kg (đã duyệt)', $q$
  select t.deliver1('20000000-0000-0000-0000-00000000a801'::uuid, '10000000-0000-0000-0000-0000000000a1', 5, 100000);
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status, reason_code)
  values ('30000000-0000-0000-0000-00000000a801', t.line1('20000000-0000-0000-0000-00000000a801'), 'return', -2, 'Lý do giả', 'approved', 'changed_mind') $q$);
select t.runs('8.02 Ghi 2 kg hàng về hỏng, khách chịu', $q$
  insert into public.returned_goods (id, order_id, adjustment_id, qty, condition, payer)
  values ('60000000-0000-0000-0000-00000000a801', '20000000-0000-0000-0000-00000000a801', '30000000-0000-0000-0000-00000000a801', 2, 'discard', 'customer') $q$);
select t.as_admin();
select t.ok('8.03 Trước khi hủy: khách nợ 500.000 (3 kg + 2 kg hỏng khách chịu)', t.out('20000000-0000-0000-0000-00000000a801') = 500000, t.out('20000000-0000-0000-0000-00000000a801')::text);
select t.as_user(:O);
select t.runs('8.04 Chủ hủy cả đơn (Hủy việc giao)', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-00000000a801', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Khách trả hết (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('8.05 Sau khi hủy: vẫn còn khoản khách chịu 2 kg hỏng = 200.000', t.out('20000000-0000-0000-0000-00000000a801') = 200000, t.out('20000000-0000-0000-0000-00000000a801')::text);
-- (c) Hàng về của mọi nguồn trên một dòng không vượt số đã giao: 2 kg (lần trả) + tối đa 3 kg (lần hủy).
select t.as_user(:O);
select t.blocked_with('8.06 Ghi thêm 5 kg hỏng theo lần hủy (đã có 2 kg từ lần trả, giao 5 kg): bị chặn', 'HH86_RG_QTY_TOO_MUCH', $q$
  insert into public.returned_goods (order_id, order_line_id, reversal_id, qty, condition, payer)
  select '20000000-0000-0000-0000-00000000a801', t.line1('20000000-0000-0000-0000-00000000a801'), id, 5, 'discard', 'shop'
    from public.delivery_reversals where order_id = '20000000-0000-0000-0000-00000000a801' $q$);
select t.runs('8.07 Ghi 3 kg hỏng theo lần hủy: được (tổng 5 kg)', $q$
  insert into public.returned_goods (order_id, order_line_id, reversal_id, qty, condition, payer)
  select '20000000-0000-0000-0000-00000000a801', t.line1('20000000-0000-0000-0000-00000000a801'), id, 3, 'discard', 'shop'
    from public.delivery_reversals where order_id = '20000000-0000-0000-0000-00000000a801' $q$);
select t.as_admin();
select t.ok('8.08 Tổng hàng về của dòng = 5 kg', (select sum(qty) = 5 from public.returned_goods where order_id = '20000000-0000-0000-0000-00000000a801' and voided_at is null));
-- Bỏ dòng 2 kg khách chịu: khoản nợ hàng hỏng cũng bỏ theo.
select t.as_user(:O);
select t.runs('8.09 Bỏ dòng 2 kg khách chịu (ghi nhầm)', $q$
  update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '60000000-0000-0000-0000-00000000a801' $q$);
select t.as_admin();
select t.ok('8.10 Bỏ dòng: khách không còn nợ phần hàng hỏng', t.out('20000000-0000-0000-0000-00000000a801') = 0, t.out('20000000-0000-0000-0000-00000000a801')::text);
select t.ok('8.11 Hủy việc giao khóa đơn khi kiểm (FOR UPDATE)', (select prosrc ~* 'for update' from pg_proc where proname = 'reversal_check'));

-- ===== Mục 10: ghi trả hàng và cước trong một lần gọi máy chủ, gửi lại không ghi lặp ================================
select t.as_user(:O);
select t.runs('10.01 Giao T10 3 kg', $q$ select t.deliver1('20000000-0000-0000-0000-00000000aa01'::uuid, '10000000-0000-0000-0000-0000000000a1', 3, 100000) $q$);
select t.runs('10.02 Ghi trả 1 kg kèm cước 30.000 trong một lần gọi', $q$
  select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000aa01', t.line1('20000000-0000-0000-0000-00000000aa01'), 1, 'Lý do giả', 'changed_mind', 'approved',
    '{"payer_case": "shop_absorbed", "amount": 30000, "method": "cash"}'::jsonb) $q$);
select t.runs('10.03 Gửi lại đúng lần đó (mất mạng, bấm lại)', $q$
  select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000aa01', t.line1('20000000-0000-0000-0000-00000000aa01'), 1, 'Lý do giả', 'changed_mind', 'approved',
    '{"payer_case": "shop_absorbed", "amount": 30000, "method": "cash"}'::jsonb) $q$);
select t.as_admin();
select t.ok('10.04 Chỉ có 1 lần trả 1 kg và 1 dòng cước 30.000 gắn với lần trả', (select count(*) = 1 from public.order_adjustments where order_line_id = t.line1('20000000-0000-0000-0000-00000000aa01'))
  and (select count(*) = 1 and min(amount) = 30000 and min(adjustment_id::text) = '30000000-0000-0000-0000-00000000aa01' from public.return_shippings where order_id = '20000000-0000-0000-0000-00000000aa01'));
-- Cước lỗi thì lần trả cũng không được ghi (cùng một giao dịch).
select t.as_user(:O);
select t.blocked('10.05 Cước số tiền âm: cả lần gọi bị chặn', $q$
  select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000aa02', t.line1('20000000-0000-0000-0000-00000000aa01'), 1, 'Lý do giả', 'changed_mind', 'approved',
    '{"payer_case": "shop_absorbed", "amount": -5, "method": "cash"}'::jsonb) $q$);
select t.as_admin();
select t.ok('10.06 Không có lần trả thứ hai (không còn hàng trừ mà thiếu cước)', not exists (select 1 from public.order_adjustments where id = '30000000-0000-0000-0000-00000000aa02'));
select t.as_user(:A);
select t.runs('10.07 Bán hàng gọi được, không kèm cước (chờ duyệt)', $q$
  select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000aa03', t.line1('20000000-0000-0000-0000-00000000aa01'), 1, 'Lý do giả', 'changed_mind', 'approved', null) $q$);
select t.as_admin();
select t.ok('10.08 Bán hàng ghi thì chờ duyệt (hàm không cho thêm quyền)', (select status = 'pending' from public.order_adjustments where id = '30000000-0000-0000-0000-00000000aa03'));
select t.as_user(:BB);
select t.blocked('10.09 Bán hàng B không ghi được cho khách của A', $q$
  select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000aa04', t.line1('20000000-0000-0000-0000-00000000aa01'), 1, 'Lý do giả', 'changed_mind', 'approved', null) $q$);

-- ===== Mục 11: tổng phải trả bằng 0 thì không tạo khoản thu 0đ =====================================================
select t.as_user(:O);
select t.blocked('11.01 Máy chủ không nhận khoản thu 0đ (app phải bỏ qua, không gửi)', $q$
  insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000a1', 0, 'cash', 'confirmed') $q$);

-- @HET

-- ===== Bổ sung (người soát chưa kiểm được): tháng đã chốt ===========================================================
-- Thiết kế giữ nguyên: tháng đã chốt chỉ khóa chi phí tháng; điều chỉnh, cước gửi/hoàn, hủy giao vẫn ghi được (và được đánh dấu).
select t.as_admin();
create function t.deliver_ship_cu(oid uuid, cid uuid, d date) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on, shipping_payer, shipping_cost) values (oid, cid, 'draft', d, 'shop', 20000);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', 5, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  perform t.giao_ngay_cu(oid);
end $$;
grant execute on function t.deliver_ship_cu(uuid, uuid, date) to authenticated;
select t.as_user(:O);
select t.deliver_ship_cu('20000000-0000-0000-0000-00000000f101'::uuid, '10000000-0000-0000-0000-0000000000a1', '2025-03-10');
select t.deliver_ship_cu('20000000-0000-0000-0000-00000000f102'::uuid, '10000000-0000-0000-0000-0000000000a1', '2025-03-12');
select t.runs('M.01 Chủ chốt tháng 03/2025', $q$ insert into public.month_closes (month, action) values ('2025-03-01', 'close') $q$);
select t.blocked_with('M.02 Ghi chi phí tháng đã chốt: bị chặn', 'HH86_MONTH_CLOSED', $q$
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-03-01', (select id from public.expense_categories where is_active limit 1), 100000) $q$);
select t.runs('M.03 Chủ vẫn ghi được điều chỉnh (trả 1 kg) cho đơn tháng đã chốt', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values (t.line1('20000000-0000-0000-0000-00000000f101'), 'return', -1, 'Lý do giả', 'changed_mind', 'approved') $q$);
select t.ok('M.04 Điều chỉnh có hiệu lực: đơn còn 4 kg', t.qty('20000000-0000-0000-0000-00000000f101', 'T-CM-1') = 4);
select t.runs('M.05 Chủ vẫn sửa được cước đơn tháng đã chốt', $q$
  update public.orders set shipping_cost = 25000 where id = '20000000-0000-0000-0000-00000000f101' $q$);
select t.runs('M.06 Chủ vẫn ghi được cước gửi/hoàn (khách tự trả nhà xe)', $q$
  insert into public.return_shippings (order_id, payer_case) values ('20000000-0000-0000-0000-00000000f101', 'customer_paid') $q$);
select t.runs('M.07 Chủ vẫn hủy giao được đơn tháng đã chốt', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-00000000f102', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Hủy (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('M.08 Lần hủy giao được đánh dấu "thuộc tháng đã chốt"', (t.rv('20000000-0000-0000-0000-00000000f102')).month_closed);
select t.ok('M.09 Lần chốt cũ không bị sửa (vẫn 1 dòng chốt)', (select count(*) = 1 from public.month_closes where month = '2025-03-01'));
select t.as_user(:O);
select t.runs('M.10 Chủ mở lại tháng 03/2025 có lý do', $q$ insert into public.month_closes (month, action, reason) values ('2025-03-01', 'reopen', 'Thiếu tiền điện (giả)') $q$);
select t.runs('M.11 Mở lại rồi thì ghi được chi phí tháng đó', $q$
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-03-01', (select id from public.expense_categories where is_active and not is_salary limit 1), 100000) $q$);

-- ===== Bổ sung: cọc và hoàn cọc dùng chung một khoản =================================================================
-- Khách B1: đơn mới 300.000, đặt cọc 200.000 (cọc trừ vào nợ cũ nhất trước, nên kiểm theo tổng nợ của khách).
select t.as_user(:O);
select t.deliver1('20000000-0000-0000-0000-00000000f201'::uuid, '10000000-0000-0000-0000-0000000000b1', 3, 100000);
select t.as_admin();
create function t.no_b1() returns bigint language sql as $$ select 0::bigint $$;
grant execute on function t.no_b1() to authenticated;
do $d$ begin execute format('create or replace function t.no_b1() returns bigint language sql as %L', 'select ' || private.customer_debt('10000000-0000-0000-0000-0000000000b1') || '::bigint'); end $d$;
select t.as_user(:O);
insert into public.payments (id, customer_id, amount, method, status, is_deposit) values ('30000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000b1', 200000, 'cash', 'confirmed', true);
select t.runs('D.01 Trừ cọc 120.000 vào nợ', $q$ insert into public.deposit_uses (payment_id, amount, status) values ('30000000-0000-0000-0000-0000000000f1', 120000, 'approved') $q$);
select t.blocked_with('D.02 Hoàn cọc 100.000 (cọc chỉ còn 80.000): bị chặn', 'HH86_REFUND_EXCEEDS', $q$
  insert into public.refunds (kind, payment_id, customer_id, amount, method, reason, status) values ('deposit', '30000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000b1', 100000, 'cash', 'Hoàn cọc (giả)', 'pending') $q$);
select t.runs('D.03 Hoàn cọc 80.000 (đang chờ duyệt)', $q$
  insert into public.refunds (kind, payment_id, customer_id, amount, method, reason, status) values ('deposit', '30000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000b1', 80000, 'cash', 'Hoàn cọc (giả)', 'pending') $q$);
select t.blocked_with('D.04 Lần hoàn đang chờ vẫn giữ chỗ: trừ thêm 10.000 cọc bị chặn', 'HH86_DEPOSIT_EXCEEDS', $q$
  insert into public.deposit_uses (payment_id, amount, status) values ('30000000-0000-0000-0000-0000000000f1', 10000, 'approved') $q$);
select t.as_admin();
select t.ok('D.05 Nợ khách B1 giảm đúng 120.000', private.customer_debt('10000000-0000-0000-0000-0000000000b1') = t.no_b1() - 120000, private.customer_debt('10000000-0000-0000-0000-0000000000b1')::text);
select t.as_user(:O);
select t.runs('D.06 Chủ từ chối lần hoàn', $q$ update public.refunds set status = 'rejected' where payment_id = '30000000-0000-0000-0000-0000000000f1' $q$);
select t.runs('D.07 Từ chối rồi thì trừ tiếp được hết phần nợ còn lại', $q$
  insert into public.deposit_uses (payment_id, amount, status) values ('30000000-0000-0000-0000-0000000000f1', t.no_b1() - 120000, 'approved') $q$);
select t.as_admin();
select t.ok('D.08 Hết nợ; cọc còn lại = 200.000 − số đã trừ', private.customer_debt('10000000-0000-0000-0000-0000000000b1') = 0
  and private.deposit_free('30000000-0000-0000-0000-0000000000f1', null) = 200000 - t.no_b1());
select t.blocked_with('D.09 Hết nợ thì không trừ cọc thêm được', 'HH86_DEPOSIT_OVER_DEBT', $q$
  insert into public.deposit_uses (payment_id, amount, status) values ('30000000-0000-0000-0000-0000000000f1', 1000, 'approved') $q$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
