-- HH86 Food — Giá vốn theo dòng đơn, giá vốn riêng theo khách, chi phí phát sinh, duyệt lãi (chủ duyệt 06/12/2026).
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

-- 1. Đơn của chủ: máy chủ tự chép giá vốn sản phẩm, đơn coi như đã duyệt lãi ----------------------------
select t.as_user(:O);
select t.runs('01 Chủ ghi đơn 2 kg × 280.000 cho khách A1',
  $$select t.mk('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 2, 280000)$$);
select t.as_admin();
select t.ok('02 Dòng đơn tự có giá vốn 200.000, nguồn "giá vốn sản phẩm"',
  (select unit_cost = 200000 and source = 'product' and kind = 'initial' from t.lc('20000000-0000-0000-0000-0000000000e1')));
select t.ok('03 Đơn chủ tự ghi: coi như đã duyệt lãi',
  (select profit_approved_at is not null and profit_approved_by = :O from public.orders where id = '20000000-0000-0000-0000-0000000000e1'));

-- 2. Đơn của bán hàng: vẫn có giá vốn, nằm trong Chờ duyệt; bán hàng và kế toán không thấy giá vốn ----------
select t.as_user(:A);
select t.runs('04 Bán hàng A ghi đơn cho khách A1',
  $$select t.mk('20000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 3, 270000)$$);
select t.ok('05 Đơn của bán hàng chưa duyệt lãi',
  (select profit_approved_at is null and profit_approved_by is null from public.orders where id = '20000000-0000-0000-0000-0000000000e2'));
select t.ok('06 Bán hàng không thấy dòng giá vốn nào', (select count(*) = 0 from public.order_line_costs));
select t.blocked('07 Bán hàng không ghi được giá vốn dòng đơn',
  $$insert into public.order_line_costs (order_line_id, sku, unit_cost, source) values (t.line('20000000-0000-0000-0000-0000000000e2'), 'T-CM-1', 1, 'owner')$$);
select t.blocked_with('08 Bán hàng không tự duyệt lãi được', 'HH86_OWNER_APPROVAL_REQUIRED',
  $$update public.orders set profit_approved_at = now() where id = '20000000-0000-0000-0000-0000000000e2'$$);
select t.as_admin();
select t.ok('09 Đơn của bán hàng vẫn tự có giá vốn 200.000',
  (select unit_cost = 200000 and source = 'product' from t.lc('20000000-0000-0000-0000-0000000000e2')));
select t.as_user(:K);
select t.ok('10 Kế toán xem được giá vốn dòng đơn (từ 14/12/2026)', (select count(*) > 0 from public.order_line_costs));
select t.ok('11 Kế toán xem được giá vốn sản phẩm (từ 14/12/2026)', (select count(*) > 0 from public.product_costs));
select t.blocked('12 Kế toán không ghi được giá vốn dòng đơn',
  $$insert into public.order_line_costs (order_line_id, sku, unit_cost, source) values (t.line('20000000-0000-0000-0000-0000000000e2'), 'T-CM-1', 1, 'owner')$$);
select t.blocked('13 Kế toán không duyệt lãi được',
  $$update public.orders set profit_approved_at = now() where id = '20000000-0000-0000-0000-0000000000e2'$$);

-- 3. Chủ chỉnh giá vốn cho khách A1: các đơn sau của A1 tự điền giá vốn riêng; khách khác không đổi ----------
select t.as_user(:O);
select t.ok('14 Chủ vẫn thấy giá vốn sản phẩm', (select count(*) >= 1 from public.product_costs where sku = 'T-CM-1'));
select t.runs('15 Chủ chỉnh giá vốn đơn của bán hàng thành 150.000, ghi chú nguyên liệu',
  $$insert into public.order_line_costs (order_line_id, unit_cost, note) values (t.line('20000000-0000-0000-0000-0000000000e2'), 150000, 'Đổi nguyên liệu loại B (giả)')$$);
select t.as_admin();
select t.ok('16 Giá vốn dòng = 150.000, nguồn "chủ chỉnh", loại "đổi trước khi giao", có ghi chú',
  (select unit_cost = 150000 and source = 'owner' and kind = 'change' and note = 'Đổi nguyên liệu loại B (giả)' from t.lc('20000000-0000-0000-0000-0000000000e2')));
select t.as_user(:O);
select t.runs('17 Chủ duyệt lãi đơn của bán hàng', $$update public.orders set profit_approved_at = now() where id = '20000000-0000-0000-0000-0000000000e2'$$);
select t.ok('18 Máy chủ ghi người duyệt là chủ',
  (select profit_approved_by = :O from public.orders where id = '20000000-0000-0000-0000-0000000000e2'));
select t.as_user(:A);
select t.runs('19 Bán hàng A ghi đơn mới cho khách A1',
  $$select t.mk('20000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1.5, 250000)$$);
select t.as_admin();
select t.ok('20 Đơn sau của A1 tự điền giá vốn riêng 150.000 (nguồn "giá vốn riêng cho khách"), mang theo ghi chú',
  (select unit_cost = 150000 and source = 'customer' and note = 'Đổi nguyên liệu loại B (giả)' from t.lc('20000000-0000-0000-0000-0000000000e3')));
select t.as_user(:O);
select t.runs('21 Chủ ghi đơn cho khách B1', $$select t.mk('20000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-0000000000b1', 'T-CM-1', 1, 280000)$$);
select t.as_admin();
select t.ok('22 Khách khác (B1) không bị ảnh hưởng: giá vốn sản phẩm 200.000',
  (select unit_cost = 200000 and source = 'product' from t.lc('20000000-0000-0000-0000-0000000000e4')));
select t.as_user(:O);
select t.runs('23 Chủ đổi giá vốn sản phẩm thành 210.000', $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 210000, current_date)$$);
select t.as_user(:A);
select t.runs('24 Bán hàng A ghi thêm đơn cho A1', $$select t.mk('20000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 250000)$$);
select t.as_admin();
select t.ok('25 A1 vẫn dùng giá vốn riêng 150.000 dù giá vốn sản phẩm đổi',
  (select unit_cost = 150000 and source = 'customer' from t.lc('20000000-0000-0000-0000-0000000000e5')));
select t.ok('26 Giá vốn gốc 200.000 của sản phẩm vẫn còn nguyên',
  exists (select 1 from public.product_costs where sku = 'T-CM-1' and cost = 200000 and effective_from = '2026-01-01'));
select t.as_user(:O);
select t.runs('27 Chủ gõ lại giá vốn mặc định 210.000 cho đơn này', $$insert into public.order_line_costs (order_line_id, unit_cost) values (t.line('20000000-0000-0000-0000-0000000000e5'), 210000)$$);
select t.as_admin();
select t.ok('28 Lần chỉnh đó được ghi nguồn "giá vốn sản phẩm"',
  (select unit_cost = 210000 and source = 'product' from t.lc('20000000-0000-0000-0000-0000000000e5')));
select t.as_user(:A);
select t.runs('29 Bán hàng A ghi thêm đơn cho A1', $$select t.mk('20000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 250000)$$);
select t.as_admin();
select t.ok('30 Thôi nhớ: đơn sau của A1 dùng giá vốn sản phẩm 210.000',
  (select unit_cost = 210000 and source = 'product' from t.lc('20000000-0000-0000-0000-0000000000e6')));

-- 4. Đơn đã giao: chỉnh giá vốn là dòng điều chỉnh, bắt buộc lý do; không sửa, không xóa --------------------
select t.as_user(:A);
select t.runs('31 Bán hàng A giao đơn e3', $$update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e3'$$);
select t.as_user(:O);
select t.blocked_with('32 Đơn đã giao: chỉnh giá vốn không ghi lý do bị chặn', 'HH86_NOTE_REQUIRED',
  $$insert into public.order_line_costs (order_line_id, unit_cost) values (t.line('20000000-0000-0000-0000-0000000000e3'), 160000)$$);
select t.runs('33 Đơn đã giao: chỉnh giá vốn có lý do',
  $$insert into public.order_line_costs (order_line_id, unit_cost, note) values (t.line('20000000-0000-0000-0000-0000000000e3'), 160000, 'Giá nguyên liệu tuần này tăng (giả)')$$);
select t.as_admin();
select t.ok('34 Lần chỉnh đó là "điều chỉnh", giá vốn dòng = 160.000; lần ghi cũ vẫn còn',
  (select unit_cost = 160000 and kind = 'adjustment' from t.lc('20000000-0000-0000-0000-0000000000e3'))
  and (select count(*) = 2 from public.order_line_costs where order_line_id = t.line('20000000-0000-0000-0000-0000000000e3')));
select t.as_user(:O);
select t.blocked('35 Không sửa được giá vốn đã ghi',
  $$update public.order_line_costs set unit_cost = 1 where order_line_id = t.line('20000000-0000-0000-0000-0000000000e3')$$);
select t.blocked('36 Không xóa được giá vốn đã ghi',
  $$delete from public.order_line_costs where order_line_id = t.line('20000000-0000-0000-0000-0000000000e3')$$);
select t.runs('37 Chủ duyệt lãi đơn đã giao (đơn đã giao vẫn duyệt được)',
  $$update public.orders set profit_approved_at = now() where id = '20000000-0000-0000-0000-0000000000e3'$$);
select t.ok('38 Đơn đã giao đã duyệt lãi, tiền không đổi',
  (select profit_approved_by = :O and goods_total = 375000 from public.orders where id = '20000000-0000-0000-0000-0000000000e3'));
select t.runs('39 Chủ ghi rồi hủy một đơn',
  $$select t.mk('20000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-0000000000b1', 'T-CM-1', 1, 280000);
    update public.orders set status = 'cancelled', cancel_reason = 'Khách đổi ý (giả)' where id = '20000000-0000-0000-0000-0000000000e7'$$);
select t.blocked_with('40 Đơn đã hủy: không chỉnh giá vốn được', 'HH86_ORDER_LOCKED',
  $$insert into public.order_line_costs (order_line_id, unit_cost, note) values (t.line('20000000-0000-0000-0000-0000000000e7'), 1, 'x')$$);

-- 5. Người khác sửa đơn sau khi chủ duyệt: quay lại Chờ duyệt -------------------------------------------------
select t.as_user(:A);
select t.runs('41 Bán hàng A sửa số lượng đơn e2 đã duyệt', $$update public.order_lines set qty_ordered = 4 where order_id = '20000000-0000-0000-0000-0000000000e2'$$);
select t.ok('42 Đơn e2 quay lại Chờ duyệt lãi',
  (select profit_approved_at is null and profit_approved_by is null from public.orders where id = '20000000-0000-0000-0000-0000000000e2'));
select t.as_user(:O);
select t.runs('43 Chủ duyệt lại', $$update public.orders set profit_approved_at = now() where id = '20000000-0000-0000-0000-0000000000e2'$$);
select t.as_user(:A);
select t.runs('44 Bán hàng A đổi chiết khấu đơn e2', $$update public.orders set discount_total = 10000 where id = '20000000-0000-0000-0000-0000000000e2'$$);
select t.ok('45 Đổi chiết khấu: đơn quay lại Chờ duyệt lãi',
  (select profit_approved_at is null from public.orders where id = '20000000-0000-0000-0000-0000000000e2'));
select t.as_user(:O);
select t.runs('46 Chủ duyệt lại rồi tự sửa số lượng', $$update public.orders set profit_approved_at = now() where id = '20000000-0000-0000-0000-0000000000e2';
  update public.order_lines set qty_ordered = 5 where order_id = '20000000-0000-0000-0000-0000000000e2'$$);
select t.ok('47 Chủ tự sửa: đơn vẫn đã duyệt',
  (select profit_approved_at is not null from public.orders where id = '20000000-0000-0000-0000-0000000000e2'));
select t.runs('48 Chủ bỏ duyệt (trả về Chờ duyệt) được', $$update public.orders set profit_approved_at = null where id = '20000000-0000-0000-0000-0000000000e2'$$);

-- 6. Sản phẩm chưa có giá vốn; đổi sản phẩm của dòng -----------------------------------------------------------
select t.runs('49 Chủ ghi đơn sản phẩm chưa có giá vốn', $$select t.mk('20000000-0000-0000-0000-0000000000e8', '10000000-0000-0000-0000-0000000000b1', 'T-CM-2', 1, 100000)$$);
select t.as_admin();
select t.ok('50 Sản phẩm chưa có giá vốn: không tự ghi giá vốn nào (app cảnh báo, không hiện lãi sai)',
  (select count(*) = 0 from public.order_line_costs where order_line_id = t.line('20000000-0000-0000-0000-0000000000e8')));
select t.as_user(:O);
select t.runs('51 Chủ tự ghi giá vốn 50.000 cho dòng đó', $$insert into public.order_line_costs (order_line_id, unit_cost) values (t.line('20000000-0000-0000-0000-0000000000e8'), 50000)$$);
select t.as_admin();
select t.ok('52 Giá vốn dòng = 50.000, nguồn "chủ chỉnh"', (select unit_cost = 50000 and source = 'owner' from t.lc('20000000-0000-0000-0000-0000000000e8')));
select t.as_user(:O);
select t.runs('53 Đổi sản phẩm của dòng e4 sang sản phẩm chưa có giá vốn', $$update public.order_lines set sku = 'T-CM-2' where order_id = '20000000-0000-0000-0000-0000000000e4'$$);
select t.as_admin();
select t.ok('54 Sau khi đổi sản phẩm: dòng dùng giá vốn của sản phẩm mới (giá riêng của B1 cho sản phẩm 2 là 50.000)',
  (select unit_cost = 50000 and source = 'customer' and sku = 'T-CM-2' from t.lc('20000000-0000-0000-0000-0000000000e4')));
select t.runs('54b Quản trị thử sửa thẳng dòng giá vốn: quy tắc vẫn chặn',
  $q$do $x$ begin update public.order_line_costs set unit_cost = 1 where id = (select max(id) from public.order_line_costs);
    raise exception 'không bị chặn'; exception when others then if sqlerrm not like '%HH86_COST_LOCKED%' then raise; end if; end $x$ $q$);

-- 7. Chi phí phát sinh -------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('55 Chủ ghi xốp đóng hàng 5.000 và đá 3.000 cho đơn e1',
  $$insert into public.order_expenses (order_id, kind, amount, note) values ('20000000-0000-0000-0000-0000000000e1', 'foam', 5000, 'Xốp tặng khách (giả)'),
    ('20000000-0000-0000-0000-0000000000e1', 'ice', 3000, null)$$);
select t.blocked('56 Không sửa được chi phí đã ghi',
  $$update public.order_expenses set amount = 1 where order_id = '20000000-0000-0000-0000-0000000000e1'$$);
select t.blocked('57 Không xóa được chi phí đã ghi', $$delete from public.order_expenses where order_id = '20000000-0000-0000-0000-0000000000e1'$$);
select t.blocked('58 Loại "khác" không ghi chú: bị chặn',
  $$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-0000000000e1', 'other', 1000)$$);
select t.blocked('59 Dòng điều chỉnh (số âm) không ghi chú: bị chặn',
  $$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-0000000000e1', 'ice', -1000)$$);
select t.runs('60 Dòng điều chỉnh đá −3.000 có ghi chú',
  $$insert into public.order_expenses (order_id, kind, amount, note) values ('20000000-0000-0000-0000-0000000000e1', 'ice', -3000, 'Ghi nhầm, đơn không dùng đá (giả)')$$);
select t.blocked_with('61 Điều chỉnh làm tổng chi phí đá thành số âm: bị chặn', 'HH86_EXPENSE_NEGATIVE',
  $$insert into public.order_expenses (order_id, kind, amount, note) values ('20000000-0000-0000-0000-0000000000e1', 'ice', -1, 'x')$$);
-- 07/12/2026 (Bước 3a): đơn đã hủy nay ghi được chi phí phát sinh (tính vào tháng của ngày hủy).
select t.runs('62 Đơn đã hủy: ghi được chi phí phát sinh (từ Bước 3a)',
  $$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-0000000000e7', 'foam', 1000)$$);
select t.ok('63 Chi phí phát sinh đơn e1 còn 5.000', (select sum(amount) = 5000 from public.order_expenses where order_id = '20000000-0000-0000-0000-0000000000e1'));
select t.as_admin();
select t.runs('63b Quản trị thử sửa thẳng chi phí: quy tắc vẫn chặn',
  $q$do $x$ begin update public.order_expenses set amount = 1 where true;
    raise exception 'không bị chặn'; exception when others then if sqlerrm not like '%HH86_EXPENSE_LOCKED%' then raise; end if; end $x$ $q$);
select t.as_user(:A);
select t.ok('64 Bán hàng không thấy chi phí phát sinh', (select count(*) = 0 from public.order_expenses));
select t.blocked('65 Bán hàng không ghi được chi phí phát sinh',
  $$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-0000000000e2', 'foam', 1000)$$);
select t.as_user(:K);
select t.ok('66 Kế toán xem được chi phí phát sinh (từ 14/12/2026)', (select count(*) > 0 from public.order_expenses));
select t.blocked('67 Kế toán không ghi được chi phí phát sinh',
  $$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-0000000000e2', 'foam', 1000)$$);
select t.as_user(:M);
select t.ok('68 Marketing không thấy giá vốn, chi phí phát sinh',
  (select count(*) = 0 from public.order_line_costs) and (select count(*) = 0 from public.order_expenses));
select t.as_user(null);
select t.blocked('69 Chưa đăng nhập không đọc được giá vốn dòng đơn', $$select * from public.order_line_costs$$);
select t.blocked('70 Chưa đăng nhập không đọc được chi phí phát sinh', $$select * from public.order_expenses$$);

-- 8. Nhật ký, cài đặt, sao lưu -----------------------------------------------------------------------------------
select t.as_admin();
select t.ok('71 Mỗi lần ghi giá vốn và chi phí đều có trong nhật ký thay đổi',
  (select count(*) from public.audit_log where table_name = 'order_line_costs' and at >= now())
    = (select count(*) from public.order_line_costs where created_at >= now())
  and (select count(*) = 4 from public.audit_log where table_name = 'order_expenses' and at >= now()));
select t.ok('72 Lãi tối thiểu mỗi kg mặc định 60.000', (select min_margin_per_kg = 60000 from public.settings where id = 1));
select t.ok('73 Sao lưu đủ mọi bảng, có 2 bảng giá vốn dòng đơn và chi phí phát sinh',
  (select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and ((public.hh86_sao_luu_xuat() -> 'tables')::jsonb) ? 'order_line_costs'
  and ((public.hh86_sao_luu_xuat() -> 'tables')::jsonb) ? 'order_expenses');
select t.ok('74 Sao lưu đọc được cả 2 bảng chỉ chủ xem: số dòng trong bản sao lưu = số dòng thật',
  (select json_array_length(((public.hh86_sao_luu_xuat() -> 'tables') ->> 'order_line_costs')::json))
    = (select count(*) from public.order_line_costs)
  and (select json_array_length(((public.hh86_sao_luu_xuat() -> 'tables') ->> 'order_expenses')::json))
    = (select count(*) from public.order_expenses)
  and (select count(*) >= 3 from public.order_expenses));
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
