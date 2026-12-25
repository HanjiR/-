-- HH86 Food — Tiền dư khi trả hàng hoặc điều chỉnh thành tiền trả trước (Bước 1, chủ duyệt 06/12/2026).
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Mọi tên, số điện thoại, số tiền dưới đây đều là dữ liệu giả.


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

-- Hàm thử: tạo đơn đã giao một dòng cho khách (người đăng nhập), trả về id dòng.
create function t.deliver1(oid uuid, cid uuid, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.deliver1(uuid, uuid, numeric, bigint) to authenticated;
create function t.line1(oid uuid) returns uuid language sql as $$ select id from public.order_lines where order_id = oid limit 1 $$;
grant execute on function t.line1(uuid) to authenticated;
create function t.out(oid uuid) returns numeric language sql as $$ select total_outstanding from public.receivable_balances where order_id = oid $$;
create function t.credit(cid uuid) returns bigint language sql as $$ select coalesce((select credit from public.customer_credits where customer_id = cid), 0) $$;
create function t.rel(oid uuid) returns bigint language sql as $$ select coalesce(sum(goods_part + surcharge_part), 0) from public.credit_releases where order_id = oid $$;

-- A. Khách đã trả đủ rồi trả hàng (khách không còn nợ khác) ------------------------------------------------------
select t.ok('01 Có bảng "Tiền dư chuyển sang trả trước", bật phân quyền theo dòng', (
  select relrowsecurity from pg_class where oid = 'public.credit_releases'::regclass));
select t.as_user(:O);
select t.runs('02 Đơn R1: 2 kg × 280.000 đã giao; khách trả đủ 560.000', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000101'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 280000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 560000, 'cash', current_date, 'confirmed');
$q$);
select t.as_admin();
select t.ok('03 Trả đủ: đơn hết nợ, chưa có tiền trả trước', t.out('20000000-0000-0000-0000-000000000101') = 0 and t.credit('10000000-0000-0000-0000-0000000000a1') = 0);
select t.as_user(:O);
select t.runs('04 Khách trả lại 1 kg (chủ duyệt ngay)', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-000000000101'), 'return', -1, 'Khách trả 1 kg', 'approved')$q$);
select t.as_admin();
select t.ok('05 Tiền dư 280.000 thành tiền trả trước; đơn không còn nợ âm', t.out('20000000-0000-0000-0000-000000000101') = 0
  and t.credit('10000000-0000-0000-0000-0000000000a1') = 280000 and t.rel('20000000-0000-0000-0000-000000000101') = 280000);
select t.ok('06 Lưu vết: một dòng, về trả trước (không phải cọc), nguồn điều chỉnh, lý do có số đơn và lý do trả, người ghi là chủ', (
  select count(*) = 1 and bool_and(not to_deposit and source = 'adjustment' and adjustment_id is not null and reason like 'Đơn #%: Khách trả 1 kg'
         and created_by = '00000000-0000-0000-0000-00000000000a')
    from public.credit_releases where order_id = '20000000-0000-0000-0000-000000000101'));
select t.ok('07 Không xóa dòng nào: dòng trừ tiền cũ giữ nguyên, thêm một dòng hoàn ngược −280.000 gắn với lần chuyển', (
  select count(*) filter (where release_id is null and goods_part = 560000) = 1
     and count(*) filter (where release_id is not null and goods_part = -280000) = 1
    from public.payment_allocations pa join public.receivables r on r.id = pa.receivable_id where r.order_id = '20000000-0000-0000-0000-000000000101'));
select t.ok('08 Đơn mới của khách tự trừ vào tiền trả trước (quy tắc cũ)', true);
select t.as_user(:O);
select t.runs('08a Giao đơn R2 300.000 cho khách đó', $q$ select t.deliver1('20000000-0000-0000-0000-000000000102'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 300000) $q$);
select t.as_admin();
select t.ok('08b R2 còn nợ 20.000 (đã trừ 280.000 trả trước); hết tiền trả trước', t.out('20000000-0000-0000-0000-000000000102') = 20000
  and t.credit('10000000-0000-0000-0000-0000000000a1') = 0);

-- B. Khách có nợ đơn khác: tiền dư tự trừ vào nợ đó ------------------------------------------------------------------
select t.as_user(:O);
select t.runs('09 Khách B1: đơn S1 1 kg × 500.000 trả đủ; đơn S2 400.000 chưa trả', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000201'::uuid, '10000000-0000-0000-0000-0000000000b1', 1, 500000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000b1', 500000, 'transfer', current_date, 'confirmed');
  select t.deliver1('20000000-0000-0000-0000-000000000202'::uuid, '10000000-0000-0000-0000-0000000000b1', 1, 400000);
$q$);
select t.runs('10 Giảm giá đơn S1 150.000 (đổi giá)', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-000000000201'), 'price_change', -150000, 'Giảm giá', 'approved')$q$);
select t.as_admin();
select t.ok('11 Tiền dư 150.000 tự trừ vào S2 (còn 250.000); S1 không nợ âm; lưu vết 150.000', t.out('20000000-0000-0000-0000-000000000201') = 0
  and t.out('20000000-0000-0000-0000-000000000202') = 250000 and t.rel('20000000-0000-0000-0000-000000000201') = 150000
  and t.credit('10000000-0000-0000-0000-0000000000b1') = 0);

-- C. Sửa ghi sai hai dòng trong một lần lưu: chỉ chuyển phần chênh, không tách ------------------------------------------
select t.as_user(:O);
select t.runs('12 Khách A1: đơn R3 2 kg × 280.000 trả đủ', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000103'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 280000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 580000, 'cash', current_date, 'confirmed');
$q$);
select t.runs('13 Sửa ghi sai: 2 kg × 280.000 → 2 kg × 250.000 (hai dòng, một lần lưu)', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    (t.line1('20000000-0000-0000-0000-000000000103'), 'entry_fix', 'T-CM-1', 280000, -2, 'Ghi sai giá', 'approved'),
    (t.line1('20000000-0000-0000-0000-000000000103'), 'entry_fix', 'T-CM-1', 250000, 2, 'Ghi sai giá', 'approved')$q$);
select t.as_admin();
select t.ok('14 Chỉ chuyển phần chênh 60.000 (không chuyển 560.000 rồi trừ lại)', t.rel('20000000-0000-0000-0000-000000000103') = 60000
  and t.out('20000000-0000-0000-0000-000000000103') = 0 and t.credit('10000000-0000-0000-0000-0000000000a1') = 60000);

-- D. Trả một phần ---------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('15 Khách A1: đơn R4 2 kg × 280.000, khách trả 300.000 (đã dùng hết trả trước 60.000 trước đó)', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000104'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 280000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 240000, 'cash', current_date, 'confirmed');
$q$);
select t.as_admin();
select t.ok('15b Đơn R4 đã trả 300.000 (60.000 trả trước + 240.000), còn nợ 260.000', t.out('20000000-0000-0000-0000-000000000104') = 260000);
select t.as_user(:O);
select t.runs('16 Trả 1 kg', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-000000000104'), 'return', -1, 'Trả 1 kg', 'approved')$q$);
select t.as_admin();
select t.ok('17 Phải trả 280.000, đã trả 300.000: chuyển đúng 20.000 sang trả trước', t.rel('20000000-0000-0000-0000-000000000104') = 20000
  and t.out('20000000-0000-0000-0000-000000000104') = 0 and t.credit('10000000-0000-0000-0000-0000000000a1') = 20000);

-- E. Chưa trả đồng nào: không có tiền dư để chuyển -----------------------------------------------------------------------
select t.as_user(:O);
select t.runs('18 Khách B1: đơn S3 1 kg × 100.000 chưa trả; trả hàng cả 1 kg', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000203'::uuid, '10000000-0000-0000-0000-0000000000b1', 1, 100000);
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-000000000203'), 'return', -1, 'Trả hết', 'approved');
$q$);
select t.as_admin();
select t.ok('19 Không có tiền dư: không ghi lưu vết, không tạo tiền trả trước', t.rel('20000000-0000-0000-0000-000000000203') = 0
  and t.out('20000000-0000-0000-0000-000000000203') = 0);

-- F. Tiền cọc: quay về cọc đang giữ, không tự trừ ------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('20 Khách B1: cọc 600.000 cho đơn S4 (2 kg × 280.000); giao; trừ cọc 560.000', $q$
  insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-000000000204', '10000000-0000-0000-0000-0000000000b1', 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-000000000204', 'T-CM-1', 2, 280000, 'manual');
  update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000204';
  insert into public.payments (id, customer_id, amount, method, paid_on, status, is_deposit, order_id) values
    ('40000000-0000-0000-0000-000000000d01', '10000000-0000-0000-0000-0000000000b1', 600000, 'cash', current_date, 'confirmed', true, '20000000-0000-0000-0000-000000000204');
  update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000204';
  insert into public.deposit_uses (customer_id, payment_id, order_id, amount, status)
    values ('10000000-0000-0000-0000-0000000000b1', '40000000-0000-0000-0000-000000000d01', '20000000-0000-0000-0000-000000000204', 560000, 'approved');
$q$);
select t.as_admin();
select t.ok('20b Trừ cọc xong: S4 hết nợ, cọc còn giữ 40.000', t.out('20000000-0000-0000-0000-000000000204') = 0
  and (select held from public.deposits_held where payment_id = '40000000-0000-0000-0000-000000000d01') = 40000);
select t.as_user(:O);
select t.runs('21 Trả 1 kg đơn S4', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-000000000204'), 'return', -1, 'Trả 1 kg', 'approved')$q$);
select t.as_admin();
select t.ok('22 Tiền dư 280.000 quay về cọc đang giữ (còn 320.000), ghi là "về cọc", không thành trả trước, không tự trừ vào nợ S2', (
  select held from public.deposits_held where payment_id = '40000000-0000-0000-0000-000000000d01') = 320000
  and (select bool_and(to_deposit) from public.credit_releases where order_id = '20000000-0000-0000-0000-000000000204')
  and t.out('20000000-0000-0000-0000-000000000202') = 250000 and t.credit('10000000-0000-0000-0000-0000000000b1') = 0);
select t.as_user(:O);
select t.blocked_with('23 Cọc quay về vẫn phải qua lần trừ cọc được duyệt mới trừ vào nợ (không tự trừ lại)', 'HH86_DEPOSIT_USE_REQUIRED', $q$
  insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part)
  select '40000000-0000-0000-0000-000000000d01', id, 100000, 0 from public.receivables where order_id = '20000000-0000-0000-0000-000000000202'$q$);
select t.runs('24 Trừ cọc 250.000 vào nợ S2 (chủ duyệt)', $q$
  insert into public.deposit_uses (customer_id, payment_id, order_id, amount, status)
  values ('10000000-0000-0000-0000-0000000000b1', '40000000-0000-0000-0000-000000000d01', '20000000-0000-0000-0000-000000000202', 250000, 'approved')$q$);
select t.as_admin();
select t.ok('25 S2 hết nợ; cọc còn giữ 70.000', t.out('20000000-0000-0000-0000-000000000202') = 0
  and (select held from public.deposits_held where payment_id = '40000000-0000-0000-0000-000000000d01') = 70000);

-- G. Bán hàng gửi điều chỉnh: chỉ chuyển tiền dư khi được duyệt ----------------------------------------------------------
select t.as_user(:O);
select t.runs('26 Khách A1: đơn R5 1 kg × 300.000 trả đủ', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000105'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 300000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 280000, 'cash', current_date, 'confirmed');
$q$);
select t.as_user(:A);
select t.runs('27 Bán hàng A gửi trả 0,5 kg (chờ duyệt)', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason)
  values (t.line1('20000000-0000-0000-0000-000000000105'), 'return', -0.5, 'Trả nửa kg')$q$);
select t.as_admin();
select t.ok('28 Chờ duyệt: chưa chuyển gì', t.rel('20000000-0000-0000-0000-000000000105') = 0 and t.out('20000000-0000-0000-0000-000000000105') = 0);
select t.as_user(:K);
select t.runs('29 Kế toán duyệt', $q$ update public.order_adjustments set status = 'approved'
  where order_line_id = t.line1('20000000-0000-0000-0000-000000000105') and status = 'pending' $q$);
select t.as_admin();
select t.ok('30 Duyệt xong: chuyển 150.000 sang trả trước (20.000 trả trước cũ đã tự trừ vào R5), người ghi là kế toán', t.rel('20000000-0000-0000-0000-000000000105') = 150000
  and t.credit('10000000-0000-0000-0000-0000000000a1') = 150000
  and (select bool_and(created_by = '00000000-0000-0000-0000-00000000000b') from public.credit_releases where order_id = '20000000-0000-0000-0000-000000000105'));

-- H. Không ai tự ghi, sửa, xóa ------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.blocked('31 Chủ không tự ghi được dòng tiền dư', $q$
  insert into public.credit_releases (customer_id, receivable_id, payment_id, goods_part, surcharge_part, to_deposit, source, reason)
  select customer_id, receivable_id, payment_id, 1, 0, false, 'adjustment', 'x' from public.credit_releases limit 1$q$);
select t.blocked('32 Chủ không tự ghi được dòng hoàn ngược (số âm)', $q$
  insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part, release_id)
  select payment_id, receivable_id, -1, 0, id from public.credit_releases limit 1$q$);
select t.blocked('33 Không sửa được dòng tiền dư', $q$ update public.credit_releases set reason = 'sửa' $q$);
select t.blocked('34 Không xóa được dòng tiền dư', $q$ delete from public.credit_releases $q$);
select t.as_admin();
select t.blocked_with('35 Quyền hệ thống cũng không sửa được', 'HH86_RELEASE_LOCKED', $q$ update public.credit_releases set reason = 'sửa' $q$);
select t.blocked_with('36 Quyền hệ thống cũng không xóa được', 'HH86_NO_DELETE', $q$ delete from public.credit_releases $q$);

-- I. Ai thấy ------------------------------------------------------------------------------------------------------------
select t.as_user(:A);
select t.ok('37 Bán hàng A thấy tiền dư của khách mình (A1), không thấy của khách bán hàng B (B1)', (
  select count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000a1') >= 4
     and count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000b1') = 0 from public.credit_releases));
select t.as_user(:K);
select t.ok('38 Kế toán thấy tất cả', (select count(distinct customer_id) = 2 from public.credit_releases
  where customer_id in ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000b1')));

-- J. Nhật ký, sao lưu -----------------------------------------------------------------------------------------------------
select t.as_admin();
select t.ok('39 Mỗi lần chuyển có nhật ký thay đổi', (
  select bool_and(exists (select 1 from public.audit_log g where g.table_name = 'credit_releases' and g.row_key = c.id::text)) from public.credit_releases c));
select t.ok('40 Sao lưu đủ mọi bảng, có bảng tiền dư và cột release_id', (
  select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and (public.hh86_sao_luu_xuat() -> 'tables' ->> 'credit_releases') is not null
  and (select bool_and(x ? 'release_id') from jsonb_array_elements(((public.hh86_sao_luu_xuat() -> 'tables' ->> 'payment_allocations'))::jsonb) x));
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
