-- Bộ thử soát chéo nhóm 3 (14/12/2026, chủ duyệt 12A, 13, 14, 15, 16): mục 12A dấu Lương khóa khi đã có khoản chi; mục 13 cước
-- chỉ chủ sửa; mục 14 bốn hàm tiền tự kiểm vai trò nhưng quy tắc tự động vẫn chạy; mục 15 giao lại không mất cước chiều đi;
-- mục 16 bán hàng không đọc được lãi tối thiểu, ngưỡng hoàn tiền, mốc doanh thu; không còn quyền thừa.
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả; ROLLBACK ở cuối. Mọi tên, số tiền là giả.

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
-- Soát chéo 14/12/2026: người dùng bấm giao thì ngày giao luôn là hôm nay. Ca cần đơn giao ngày cũ thì giả lập
-- máy chủ ghi thay (như chuyển dữ liệu cũ): vẫn biết người giao, nhưng không đi qua app.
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
  if d = current_date then update public.orders set status = 'delivered' where id = oid; else perform t.giao_ngay_cu(oid); end if;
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


-- ===== Mục 12A: dấu Lương khóa khi loại đã có khoản chi ================================================================
select t.as_user(:O);
insert into public.expense_categories (name, is_salary, sort_order) values ('T Lương thợ N3 (giả)', true, 990), ('T Thuê kho N3 (giả)', false, 991),
  ('T Loại trống N3 (giả)', false, 992);
insert into public.monthly_expenses (month, category_id, amount) values
  ('2025-04-01', (select id from public.expense_categories where name = 'T Lương thợ N3 (giả)'), 7654000),
  ('2025-04-01', (select id from public.expense_categories where name = 'T Thuê kho N3 (giả)'), 3000000);
select t.as_user(:K);
select t.ok('12.01 Kế toán không thấy khoản lương 7.654.000', not exists (select 1 from public.monthly_expenses where amount = 7654000));
select t.ok('12.02 Kế toán thấy khoản thuê kho 3.000.000', exists (select 1 from public.monthly_expenses where amount = 3000000));
select t.as_user(:O);
select t.blocked_with('12.03 Bỏ dấu Lương của loại đã có khoản chi: bị chặn', 'HH86_SALARY_FLAG_LOCKED', $q$
  update public.expense_categories set is_salary = false where name = 'T Lương thợ N3 (giả)' $q$);
select t.blocked_with('12.04 Bật dấu Lương cho loại đã có khoản chi: bị chặn (khoản cũ không bị giấu đi)', 'HH86_SALARY_FLAG_LOCKED', $q$
  update public.expense_categories set is_salary = true where name = 'T Thuê kho N3 (giả)' $q$);
select t.runs('12.05 Loại chưa có khoản chi: đổi dấu Lương được', $q$
  update public.expense_categories set is_salary = true where name = 'T Loại trống N3 (giả)' $q$);
select t.runs('12.06 Đổi tên, ẩn loại đã có khoản chi vẫn được', $q$
  update public.expense_categories set name = 'T Lương thợ N3 mới (giả)', is_active = false where name = 'T Lương thợ N3 (giả)' $q$);
select t.as_user(:K);
select t.ok('12.07 Kế toán vẫn không thấy khoản lương cũ', not exists (select 1 from public.monthly_expenses where amount = 7654000));
select t.ok('12.08 Kế toán vẫn không thấy khoản lương trong nhật ký', not exists (select 1 from public.hh86_nhat_ky(null, null, 'monthly_expenses', null, 5000) x
  where (x.new_data ->> 'amount')::bigint = 7654000));

-- ===== Mục 13: tiền cước chỉ chủ sửa ====================================================================================
select t.as_admin();
create function t.deliver_ship(oid uuid, cid uuid, cost bigint, deliver boolean default true) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, shipping_payer, shipping_cost) values (oid, cid, 'draft', 'shop', cost);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', 1, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  if deliver then update public.orders set status = 'delivered' where id = oid; end if;
end $$;
grant execute on function t.deliver_ship(uuid, uuid, bigint, boolean) to authenticated;
select t.as_user(:O);
select t.deliver_ship('20000000-0000-0000-0000-00000000c301'::uuid, '10000000-0000-0000-0000-0000000000a1', 20000);
select t.as_user(:A);
select t.runs('13.01 Bán hàng tạo đơn, ghi cước lúc tạo đơn: vẫn được', $q$
  select t.deliver_ship('20000000-0000-0000-0000-00000000c302'::uuid, '10000000-0000-0000-0000-0000000000a1', 15000, false) $q$);
select t.blocked_with('13.02 Bán hàng sửa cước sau khi tạo: bị chặn', 'HH86_FIELD_NOT_ALLOWED', $q$
  update public.orders set shipping_cost = 99000 where id = '20000000-0000-0000-0000-00000000c302' $q$);
select t.as_user(:K);
select t.blocked_with('13.03 Kế toán sửa cước đơn đã giao: bị chặn', 'HH86_FIELD_NOT_ALLOWED', $q$
  update public.orders set shipping_cost = 99000 where id = '20000000-0000-0000-0000-00000000c301' $q$);
select t.blocked_with('13.04 Kế toán sửa cước đơn chưa giao: bị chặn', 'HH86_FIELD_NOT_ALLOWED', $q$
  update public.orders set shipping_cost = 99000 where id = '20000000-0000-0000-0000-00000000c302' $q$);
select t.ok('13.05 Kế toán vẫn xem được cước', (select shipping_cost = 20000 from public.orders where id = '20000000-0000-0000-0000-00000000c301'));
select t.as_user(:O);
select t.runs('13.06 Chủ sửa được cước đơn đã giao', $q$ update public.orders set shipping_cost = 30000 where id = '20000000-0000-0000-0000-00000000c301' $q$);
select t.runs('13.07 Chủ sửa được cước đơn chưa giao', $q$ update public.orders set shipping_cost = 18000 where id = '20000000-0000-0000-0000-00000000c302' $q$);

-- ===== Mục 14: bốn hàm tiền tự kiểm vai trò ===============================================================================
select t.as_user(:A);
select t.blocked_with('14.01 Bán hàng gọi thẳng hàm nợ của khách: bị chặn', 'HH86_NOT_ALLOWED', $q$ select private.customer_debt('10000000-0000-0000-0000-0000000000a1') $q$);
select t.blocked_with('14.02 Bán hàng gọi thẳng hàm tiền trả trước: bị chặn', 'HH86_NOT_ALLOWED', $q$ select private.credit_free('10000000-0000-0000-0000-0000000000a1') $q$);
select t.blocked_with('14.03 Bán hàng gọi thẳng hàm giá vốn: bị chặn', 'HH86_NOT_ALLOWED', $q$ select private.current_cost('T-CM-1') $q$);
select t.blocked_with('14.04 Bán hàng gọi thẳng hàm tiền tuần: bị chặn', 'HH86_NOT_ALLOWED', $q$ select * from private.week_cash(current_date) $q$);
select t.as_user(:M);
select t.blocked('14.05 Marketing gọi thẳng hàm nợ: bị chặn', $q$ select private.customer_debt('10000000-0000-0000-0000-0000000000a1') $q$);
select t.as_user(:K);
select t.runs('14.06 Kế toán gọi được bốn hàm', $q$ select private.customer_debt('10000000-0000-0000-0000-0000000000a1'), private.credit_free('10000000-0000-0000-0000-0000000000a1'),
  private.current_cost('T-CM-1'), (select count(*) from private.week_cash(current_date)) $q$);
select t.ok('14.07 Kế toán xem tiền tuần qua hàm công khai', (select count(*) = 1 from public.hh86_tien_tuan(current_date)));
-- Quy tắc tự động vẫn chạy khi bán hàng thao tác: giao đơn (tự gắn giá vốn, tự trừ tiền trả trước), ghi thu, xin trừ cọc.
select t.as_user(:A);
select t.runs('14.08 Bán hàng giao đơn mới (máy chủ tự gắn giá vốn, tự trừ trả trước)', $q$
  select t.deliver_ship('20000000-0000-0000-0000-00000000c303'::uuid, '10000000-0000-0000-0000-0000000000a1', null) $q$);
select t.as_admin();
select t.ok('14.09 Dòng đơn của bán hàng có giá vốn tự gắn', exists (select 1 from public.order_line_costs c join public.order_lines l on l.id = c.order_line_id
  where l.order_id = '20000000-0000-0000-0000-00000000c303'));
select t.as_user(:A);
select t.runs('14.10 Bán hàng ghi tiền thu (chờ xác nhận)', $q$
  insert into public.payments (customer_id, amount, method) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash') $q$);
select t.as_user(:O);
insert into public.payments (id, customer_id, amount, method, status, is_deposit) values ('30000000-0000-0000-0000-00000000e301', '10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', true);
select t.as_user(:A);
select t.runs('14.11 Bán hàng xin trừ cọc (máy chủ kiểm nợ khách)', $q$
  insert into public.deposit_uses (payment_id, amount) values ('30000000-0000-0000-0000-00000000e301', 10000) $q$);

-- ===== Mục 15: đưa về chưa giao rồi giao lại, không mất cước chiều đi =====================================================
select t.as_user(:O);
select t.deliver_ship('20000000-0000-0000-0000-00000000c501'::uuid, '10000000-0000-0000-0000-0000000000a1', 30000);
select t.runs('15.01 Chủ đưa đơn về chưa giao (cước chiều đi 30.000, HH86 chịu)', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-00000000c501', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Hàng quay về (giả)', 'approved') $q$);
select t.ok('15.02 Yêu cầu chụp lại cước cũ: 30.000, người chịu HH86', (select old_shipping_cost = 30000 and old_shipping_payer = 'shop'
  from public.delivery_reversals where order_id = '20000000-0000-0000-0000-00000000c501'));
select t.ok('15.03 Đơn để trống cước cho lần giao lại', (select shipping_cost is null and shipping_payer = 'shop' and status = 'confirmed'
  from public.orders where id = '20000000-0000-0000-0000-00000000c501'));
select t.runs('15.04 Giao lại, chủ ghi cước lần hai 40.000', $q$
  update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c501';
  update public.orders set shipping_cost = 40000 where id = '20000000-0000-0000-0000-00000000c501' $q$);
select t.ok('15.05 Sổ thấy đủ cả hai: 30.000 (lần bị đưa về) + 40.000 (lần giao lại)',
  (select old_shipping_cost from public.delivery_reversals where order_id = '20000000-0000-0000-0000-00000000c501') = 30000
  and (select shipping_cost from public.orders where id = '20000000-0000-0000-0000-00000000c501') = 40000);
select t.ok('15.06 Số liệu tháng: dòng cước lần giao bị đưa về = 30.000',
  (public.hh86_so_lieu_thang(t.vn_today()) ->> 'undone_lost_ship')::bigint = 30000, public.hh86_so_lieu_thang(t.vn_today()) ->> 'undone_lost_ship');
select t.ok('15.07 Nhật ký có ghi cước cũ trong yêu cầu và lần để trống cước trên đơn',
  exists (select 1 from public.hh86_nhat_ky(null, null, 'delivery_reversals', null, 5000) x where (x.new_data ->> 'old_shipping_cost')::bigint = 30000)
  and exists (select 1 from public.hh86_nhat_ky(null, null, 'orders', null, 5000) x
               where x.row_key = '20000000-0000-0000-0000-00000000c501' and (x.old_data ->> 'shipping_cost')::bigint = 30000 and x.new_data ->> 'shipping_cost' is null));
-- Yêu cầu của bán hàng: cước ghi sau lúc gửi yêu cầu thì lấy số lúc chủ duyệt.
select t.deliver_ship('20000000-0000-0000-0000-00000000c502'::uuid, '10000000-0000-0000-0000-0000000000a1', null);
select t.as_user(:A);
insert into public.delivery_reversals (order_id, customer_id, kind, reason) values ('20000000-0000-0000-0000-00000000c502', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Khách đi vắng (giả)');
select t.as_user(:O);
update public.orders set shipping_cost = 25000 where id = '20000000-0000-0000-0000-00000000c502';
select t.runs('15.08 Chủ duyệt yêu cầu đưa về chưa giao', $q$ update public.delivery_reversals set status = 'approved' where order_id = '20000000-0000-0000-0000-00000000c502' $q$);
select t.ok('15.09 Cước chụp lúc duyệt: 25.000', (select old_shipping_cost = 25000 from public.delivery_reversals where order_id = '20000000-0000-0000-0000-00000000c502'));
select t.ok('15.10 Số liệu tháng cộng cả hai lần bị đưa về (55.000)', (public.hh86_so_lieu_thang(t.vn_today()) ->> 'undone_lost_ship')::bigint = 55000);
select t.as_user(:A);
select t.blocked('15.11 Không ai gõ tay được cước cũ trong yêu cầu', $q$ update public.delivery_reversals set old_shipping_cost = 1 where order_id = '20000000-0000-0000-0000-00000000c502' $q$);

-- ===== Mục 16: Cài đặt nhạy cảm, quyền thừa ==============================================================================
select t.as_user(:A);
select t.blocked('16.01 Bán hàng đọc lãi tối thiểu mỗi kg: bị chặn', $q$ select min_margin_per_kg from public.settings $q$);
select t.blocked('16.02 Bán hàng đọc ngưỡng hoàn tiền: bị chặn', $q$ select refund_approval_threshold from public.settings $q$);
select t.blocked('16.03 Bán hàng đọc mốc doanh thu năm: bị chặn', $q$ select revenue_threshold from public.settings $q$);
select t.ok('16.04 Bán hàng vẫn đọc được tên cửa hàng, tài khoản (để mở phiếu)', (select shop_name is not distinct from shop_name and today_limit > 0 from public.settings));
select t.ok('16.05 Hàm cài đặt riêng trả rỗng cho bán hàng', public.hh86_cai_dat_rieng()::text = '{}');
select t.as_user(:K);
select t.ok('16.06 Kế toán đọc được lãi tối thiểu qua hàm cài đặt riêng', (public.hh86_cai_dat_rieng() ->> 'min_margin_per_kg') is not null);
select t.as_user(:O);
select t.ok('16.07 Chủ đọc được đủ ba số qua hàm cài đặt riêng', (select count(*) = 3 from json_object_keys(public.hh86_cai_dat_rieng())));
select t.runs('16.08 Chủ vẫn sửa được lãi tối thiểu', $q$ update public.settings set min_margin_per_kg = 55000 where id = 1 $q$);
select t.as_admin();
select t.ok('16.09 Không bảng nào cho người đăng nhập hoặc anon quyền TRUNCATE, REFERENCES, TRIGGER', not exists (
  select 1 from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated')
     and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')),
  (select string_agg(distinct table_name || ':' || grantee || ':' || privilege_type, ', ') from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')));
create table public.t_bang_moi_thu (id int);
select t.ok('16.10 Bảng tạo mới không tự cấp quyền thừa', not exists (select 1 from information_schema.role_table_grants
  where table_name = 't_bang_moi_thu' and (grantee = 'anon' or (grantee = 'authenticated' and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')))));


-- ===== Làm nốt (a): Hủy việc giao kèm cước trong một lần gọi máy chủ ======================================================
select t.as_admin();
create table t.kq (k text, v json);
grant insert, select on t.kq to authenticated;
select t.as_user(:O);
select t.deliver_ship('20000000-0000-0000-0000-00000000c601'::uuid, '10000000-0000-0000-0000-0000000000a1', null);
select t.deliver_ship('20000000-0000-0000-0000-00000000c602'::uuid, '10000000-0000-0000-0000-0000000000a1', null);
insert into t.kq select 'a1', public.hh86_ghi_huy_giao('60000000-0000-0000-0000-000000000601', '20000000-0000-0000-0000-00000000c601', 'cancel_order',
  'Khách không nhận (giả)', 'changed_mind', 'failed_delivery', 'approved', '{"payer_case": "shop_absorbed", "amount": 35000, "method": "cash"}'::jsonb);
select t.ok('A.01 Chủ hủy cả đơn kèm cước hoàn 35.000 (HH86 chịu): một lần gọi, ghi đủ hai dòng',
  (select v ->> 'status' from t.kq where k = 'a1') = 'approved'
  and (select status = 'cancelled' from public.orders where id = '20000000-0000-0000-0000-00000000c601')
  and (select count(*) = 1 and bool_and(reversal_id = '60000000-0000-0000-0000-000000000601' and amount = 35000)
         from public.return_shippings where order_id = '20000000-0000-0000-0000-00000000c601'));
insert into t.kq select 'a2', public.hh86_ghi_huy_giao('60000000-0000-0000-0000-000000000601', '20000000-0000-0000-0000-00000000c601', 'cancel_order',
  'Khách không nhận (giả)', 'changed_mind', 'failed_delivery', 'approved', '{"payer_case": "shop_absorbed", "amount": 35000, "method": "cash"}'::jsonb);
select t.ok('A.02 Gửi lại cùng mã: trả kết quả cũ, không ghi lặp',
  (select (v ->> 'repeat')::boolean from t.kq where k = 'a2')
  and (select count(*) = 1 from public.delivery_reversals where order_id = '20000000-0000-0000-0000-00000000c601')
  and (select count(*) = 1 from public.return_shippings where order_id = '20000000-0000-0000-0000-00000000c601'));
select t.blocked('A.03 Cước sai (HH86 trả, thiếu số tiền): báo lỗi', $q$
  select public.hh86_ghi_huy_giao('60000000-0000-0000-0000-000000000602', '20000000-0000-0000-0000-00000000c602', 'undo_delivery', 'Bấm nhầm (giả)',
     'other', null, 'approved', '{"payer_case": "shop_absorbed"}'::jsonb) $q$);
select t.ok('A.04 Cước sai thì không ghi gì cả: đơn vẫn đã giao, không có yêu cầu',
  (select status = 'delivered' from public.orders where id = '20000000-0000-0000-0000-00000000c602')
  and not exists (select 1 from public.delivery_reversals where order_id = '20000000-0000-0000-0000-00000000c602'));
select t.as_user(:A);
insert into t.kq select 'a5', public.hh86_ghi_huy_giao('60000000-0000-0000-0000-000000000603', '20000000-0000-0000-0000-00000000c602', 'undo_delivery',
  'Khách đi vắng (giả)', 'no_answer', null, 'approved', null);
select t.ok('A.05 Bán hàng gửi yêu cầu qua hàm: luôn chờ chủ duyệt', (select v ->> 'status' from t.kq where k = 'a5') = 'pending'
  and (select status = 'delivered' from public.orders where id = '20000000-0000-0000-0000-00000000c602'));
select t.as_user(null);
select t.blocked('A.06 Người chưa đăng nhập không gọi được', $q$
  select public.hh86_ghi_huy_giao(gen_random_uuid(), '20000000-0000-0000-0000-00000000c602', 'undo_delivery', 'x', 'other', null, 'pending', null) $q$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
