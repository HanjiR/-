-- HH86 Food — Bước 0 và bản hoàn chỉnh: bộ kiểm thử bảng dữ liệu và phân quyền.
-- CHỈ chạy trên cơ sở dữ liệu thử (máy tạm hoặc project Supabase chỉ có dữ liệu giả).
-- Toàn bộ chạy trong một giao dịch và ROLLBACK ở cuối, nên không để lại dữ liệu.
-- Mã nhóm, mã sản phẩm, mã khách đều mang tiền tố riêng (t_, T-, KH-T) để chạy được cả khi project đã có dữ liệu giả của Bước 0.
-- Mọi tên, số điện thoại, số tiền dưới đây đều là dữ liệu giả.

begin;

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon;
grant insert, select on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;

-- Đóng vai một người dùng. NULL = chưa đăng nhập.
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
-- Câu lệnh phải bị chặn (báo lỗi, hoặc không đụng tới dòng nào).
create function t.blocked(name text, stmt text) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  perform t.ok(name, n = 0, 'không lỗi, ' || n || ' dòng bị ảnh hưởng');
exception when others then
  perform t.ok(name, true, sqlerrm);
end $$;
-- Câu lệnh phải chạy được.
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

-- Người dùng giả ---------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'),
  ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test'),
  ('00000000-0000-0000-0000-00000000000d', 'banhang.b@vidu.test'),
  ('00000000-0000-0000-0000-00000000000e', 'marketing@vidu.test'),
  ('00000000-0000-0000-0000-00000000000f', 'chuacohoso@vidu.test');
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
\set X '''00000000-0000-0000-0000-00000000000f'''

-- Danh mục giả (nạp bằng tài khoản quản trị) ----------------------------------------
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values
  ('t_restaurant', 'Nhà hàng', 7, 7), ('t_retail', 'Khách lẻ', null, 0);
insert into public.products (sku, name, base_unit, pieces_per_kg) values
  ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg', 18), ('T-CC-1', 'Chả cá loại 1 (giả)', 'kg', null),
  ('T-BANH-1', 'Bánh mẫu (giả)', 'piece', null);
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 200000, '2026-01-01');
insert into public.group_prices (group_code, sku, price, effective_from) values
  ('t_restaurant', 'T-CM-1', 300000, '2026-01-01');
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_restaurant', :A, '0900 000 101', 'active'),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T02', 'Nhà hàng Mẫu B1', 't_restaurant', :BB, '0900 000 102', 'active'),
  ('10000000-0000-0000-0000-0000000000c1', 'KH-T03', 'Quán Mẫu Tiềm Năng', 't_restaurant', :A, '0900 000 103', 'prospect');

-- 1. Cách tính tiền ------------------------------------------------------------------
select t.as_user(:O);
insert into public.orders (id, customer_id, delivery_on) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', '2026-11-01');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000001', 'T-CM-1', 1, 1000000, 'manual');
select t.ok('01 Tiền hàng 1.000.000 → thu thêm 45.000 → tổng 1.045.000',
  (select goods_total = 1000000 and surcharge_total = 45000 and grand_total = 1045000
     from public.orders where id = '20000000-0000-0000-0000-000000000001'),
  (select goods_total || ' / ' || surcharge_total || ' / ' || grand_total from public.orders where id = '20000000-0000-0000-0000-000000000001'));
select t.ok('02 Tỉ lệ mặc định 4,5% được chép vào đơn',
  (select surcharge_bp = 450 and surcharge_source = 'default' from public.orders where id = '20000000-0000-0000-0000-000000000001'));
update public.orders set goods_total = 1, surcharge_total = 1 where id = '20000000-0000-0000-0000-000000000001';
select t.ok('03 Thử gõ tay tổng tiền: app tự tính lại, tổng vẫn đúng',
  (select goods_total = 1000000 from public.orders where id = '20000000-0000-0000-0000-000000000001'));
select t.blocked('04 Sản phẩm tính theo miếng không nhận số lẻ',
  $$insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source)
    values ('20000000-0000-0000-0000-000000000001', 'T-BANH-1', 1.5, 1000, 'manual')$$);
select t.runs('05 Số lượng kg nhận số lẻ 1,250',
  $$insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source)
    values ('20000000-0000-0000-0000-000000000001', 'T-CC-1', 1.25, 100000, 'manual')$$);
select t.ok('05b Tiền hàng cộng thêm 125.000, thu thêm tính lại',
  (select goods_total = 1125000 and surcharge_total = 50625 from public.orders where id = '20000000-0000-0000-0000-000000000001'),
  (select goods_total || ' / ' || surcharge_total from public.orders where id = '20000000-0000-0000-0000-000000000001'));

-- 2. Giao hàng → tự sinh công nợ; đơn đã giao bị khóa -------------------------------------
select t.giao_ngay_cu('20000000-0000-0000-0000-000000000001');
select t.ok('06 Đơn đã giao tự sinh 1 khoản nợ, hạn = ngày giao + 7 ngày',
  (select count(*) = 1 and min(due_on) = '2026-11-08' and min(total_amount) = 1175625
     from public.receivables where order_id = '20000000-0000-0000-0000-000000000001'));
select t.ok('07 Dòng đơn được đánh dấu đã giao',
  (select bool_and(delivery_status = 'delivered' and qty_delivered = qty_ordered)
     from public.order_lines where order_id = '20000000-0000-0000-0000-000000000001'));
select t.blocked('08 Đơn đã giao: không sửa được số lượng',
  $$update public.order_lines set qty_ordered = 5 where order_id = '20000000-0000-0000-0000-000000000001'$$);
select t.blocked('09 Đơn đã giao: không sửa được tỉ lệ thu thêm',
  $$update public.orders set surcharge_bp = 0 where id = '20000000-0000-0000-0000-000000000001'$$);

-- 3. Không xóa được, kể cả chủ và quản trị ------------------------------------------------
select t.runs('09b Đơn đã giao: chủ vẫn sửa được ghi chú',
  $$update public.orders set note = 'Ghi chú (giả)' where id = '20000000-0000-0000-0000-000000000001'$$);
select t.blocked('10 Chủ không xóa được đơn', $$delete from public.orders where id = '20000000-0000-0000-0000-000000000001'$$);
select t.as_admin();
select t.blocked('11 Quản trị cơ sở dữ liệu cũng không xóa được khách', $$delete from public.customers where code = 'KH-T02'$$);
select t.blocked('12 Không làm rỗng bảng được (truncate)', $$truncate public.payments cascade$$);

-- 4. Bán hàng A: chỉ thấy khách của mình ---------------------------------------------
select t.as_user(:A);
select t.ok('13 Bán hàng A thấy đúng 2 khách của mình',
  (select count(*) = 2 and bool_and(owner_id = '00000000-0000-0000-0000-00000000000c') from public.customers),
  (select count(*)::text from public.customers));
select t.ok('14 Bán hàng A không mở được khách của B dù biết mã',
  (select count(*) = 0 from public.customers where id = '10000000-0000-0000-0000-0000000000b1'));
select t.ok('15 Bán hàng A không thấy giá vốn', (select count(*) = 0 from public.product_costs));
select t.blocked('16 Bán hàng A không tạo được đơn cho khách của B',
  $$insert into public.orders (customer_id) values ('10000000-0000-0000-0000-0000000000b1')$$);
select t.blocked('17 Bán hàng A không sửa được tỉ lệ thu thêm riêng của khách',
  $$update public.customers set surcharge_bp = 0 where code = 'KH-T01'$$);
select t.runs('18 Bán hàng A sửa được số điện thoại khách của mình',
  $$update public.customers set phone = '0900 000 199' where code = 'KH-T01'$$);
select t.runs('19 Bán hàng A thêm khách mới (cố gán cho B)',
  $$insert into public.customers (code, name, group_code, owner_id, surcharge_bp)
    values ('KH-T04', 'Quán Mẫu Mới', 't_retail', '00000000-0000-0000-0000-00000000000d', 0)$$);
select t.ok('19b Khách mới vẫn thuộc về A, tỉ lệ riêng bị bỏ',
  (select owner_id = '00000000-0000-0000-0000-00000000000c' and surcharge_bp is null from public.customers where code = 'KH-T04'));
select t.ok('20 Bán hàng A thấy công nợ của khách mình',
  (select count(*) = 1 from public.receivable_balances));

-- 5. Tiền thu: bán hàng ghi → chờ xác nhận -----------------------------------------------
insert into public.payments (id, customer_id, amount, method, status) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 523000, 'cash', 'confirmed');
select t.ok('21 Bán hàng A ghi tiền thu "đã xác nhận" vẫn bị chuyển thành chờ xác nhận',
  (select status = 'pending' and confirmed_by is null from public.payments where id = '30000000-0000-0000-0000-000000000001'));
select t.blocked('22 Bán hàng A không tự xác nhận được',
  $$update public.payments set status = 'confirmed' where id = '30000000-0000-0000-0000-000000000001'$$);
select t.ok('23 Chưa xác nhận thì chưa trừ nợ',
  (select total_outstanding = 1175625 from public.receivable_balances));

-- 6. Chủ xác nhận → trừ vào nợ, chia theo tỉ lệ -------------------------------------------
select t.as_user(:O);
update public.payments set status = 'confirmed' where id = '30000000-0000-0000-0000-000000000001';
select t.ok('24 Xác nhận xong: tự phân bổ 523.000 vào khoản nợ',
  (select sum(goods_part + surcharge_part) = 523000 from public.payment_allocations
    where payment_id = '30000000-0000-0000-0000-000000000001'));
select t.ok('25 Chia theo tỉ lệ: 523.000 × 50.625 / 1.175.625 → thu thêm 22.521, tiền hàng 500.479',
  (select surcharge_part = 22521 and goods_part = 500479 from public.payment_allocations
    where payment_id = '30000000-0000-0000-0000-000000000001'),
  (select goods_part || ' / ' || surcharge_part from public.payment_allocations where payment_id = '30000000-0000-0000-0000-000000000001'));
select t.ok('26 Còn nợ 652.625',
  (select total_outstanding = 652625 from public.receivable_balances
    where order_id = '20000000-0000-0000-0000-000000000001'));
select t.blocked('27 Khoản thu đã xác nhận không sửa được số tiền',
  $$update public.payments set amount = 1 where id = '30000000-0000-0000-0000-000000000001'$$);

-- Thêm một đơn mới hơn để kiểm tra trừ nợ cũ nhất trước.
insert into public.orders (id, customer_id, delivery_on) values
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000a1', '2026-11-20');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000002', 'T-CM-1', 2, 300000, 'group');
select t.giao_ngay_cu('20000000-0000-0000-0000-000000000002');
insert into public.payments (id, customer_id, amount, method, status) values
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000a1', 700000, 'transfer', 'confirmed');
select t.ok('28 Trừ nợ cũ nhất trước: đơn cũ hết nợ, đơn mới còn 579.625',
  (select bool_and(case when order_id = '20000000-0000-0000-0000-000000000001' then total_outstanding = 0
                        else total_outstanding = 579625 end)
     from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a1'),
  (select string_agg(total_outstanding::text, ', ' order by arisen_on) from public.receivable_balances
    where customer_id = '10000000-0000-0000-0000-0000000000a1'));

-- 7. Điều chỉnh: giao thiếu ---------------------------------------------------------------
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status)
select '40000000-0000-0000-0000-000000000001', l.id, 'short', -1, 'Giao thiếu 1 kg (giả)', 'approved'
  from public.order_lines l where l.order_id = '20000000-0000-0000-0000-000000000002';
select t.ok('29 Bán hàng ghi điều chỉnh: luôn chờ duyệt, tự tính -300.000 và -13.500',
  (select status = 'pending' and goods_change = -300000 and surcharge_change = -13500
     from public.order_adjustments where id = '40000000-0000-0000-0000-000000000001'));
select t.blocked('30 Bán hàng không tự duyệt điều chỉnh',
  $$update public.order_adjustments set status = 'approved' where id = '40000000-0000-0000-0000-000000000001'$$);
select t.as_user(:K);
update public.order_adjustments set status = 'approved' where id = '40000000-0000-0000-0000-000000000001';
select t.ok('31 Kế toán duyệt: nợ đơn mới giảm còn 266.125',
  (select total_outstanding = 266125 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000002'),
  (select total_outstanding::text from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000002'));
select t.blocked('32 Điều chỉnh đã duyệt không sửa được',
  $$update public.order_adjustments set status = 'rejected' where id = '40000000-0000-0000-0000-000000000001'$$);

-- 8. Kế toán: chỉ sửa đúng các ô được phép ------------------------------------------------
select t.runs('33 Kế toán sửa thông tin xuất hóa đơn',
  $$update public.customers set needs_invoice = true, invoice_name = 'Công ty Mẫu', tax_code = '0000000000' where code = 'KH-T02'$$);
select t.blocked('34 Kế toán không sửa được số điện thoại khách',
  $$update public.customers set phone = '0900 000 999' where code = 'KH-T02'$$);
select t.runs('35 Kế toán sửa hạn trả và ngày hẹn trả',
  $$update public.receivables set due_on = '2026-12-31', promised_pay_on = '2026-12-20'
    where order_id = '20000000-0000-0000-0000-000000000002'$$);
select t.blocked('36 Kế toán không sửa được số tiền nợ',
  $$update public.receivables set goods_amount = 1 where order_id = '20000000-0000-0000-0000-000000000002'$$);
select t.blocked('37 Kế toán không tạo được đơn',
  $$insert into public.orders (customer_id) values ('10000000-0000-0000-0000-0000000000b1')$$);
select t.ok('38 Kế toán xem được giá vốn (chủ đổi 14/12/2026: kế toán xem, không sửa)', (select count(*) > 0 from public.product_costs));
select t.ok('39 Kế toán xem nhật ký qua hàm hh86_nhat_ky, có ghi lần sửa hạn trả; đọc thẳng bảng nhật ký không thấy dòng nào (từ 14/12/2026)',
  (select count(*) > 0 from public.hh86_nhat_ky(p_table => 'receivables') where action = 'update')
  and (select count(*) = 0 from public.audit_log));

-- 9. Tỉ lệ thu thêm và hủy đơn: bán hàng cần chủ duyệt ------------------------------------
select t.as_user(:A);
insert into public.orders (id, customer_id, status) values
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000a1', 'confirmed');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000003', 'T-CM-1', 1, 300000, 'group');
select t.blocked('40 Bán hàng không đổi thẳng tỉ lệ thu thêm của đơn',
  $$update public.orders set surcharge_bp = 0 where id = '20000000-0000-0000-0000-000000000003'$$);
select t.runs('41 Bán hàng đề xuất tỉ lệ 3%',
  $$update public.orders set proposed_surcharge_bp = 300 where id = '20000000-0000-0000-0000-000000000003'$$);
select t.ok('41b Đơn vẫn dùng 4,5% khi chờ duyệt',
  (select surcharge_bp = 450 and proposed_surcharge_bp = 300 and surcharge_total = 13500
     from public.orders where id = '20000000-0000-0000-0000-000000000003'));
select t.blocked('42 Bán hàng không tự hủy đơn đã chốt',
  $$update public.orders set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000003'$$);
select t.runs('43 Bán hàng gửi yêu cầu hủy',
  $$update public.orders set cancel_requested_at = now(), cancel_reason = 'Khách đổi ý (giả)' where id = '20000000-0000-0000-0000-000000000003'$$);
select t.as_user(:K);
select t.blocked('44 Kế toán không duyệt thay chủ đề xuất tỉ lệ',
  $$update public.orders set surcharge_bp = 300 where id = '20000000-0000-0000-0000-000000000003'$$);
select t.as_user(:O);
insert into public.orders (id, customer_id) values ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-0000000000b1');
select t.as_user(:K);
select t.runs('44b Kế toán sửa tỉ lệ của đơn không có đề xuất chờ duyệt',
  $$update public.orders set surcharge_bp = 400 where id = '20000000-0000-0000-0000-000000000004'$$);
select t.as_user(:O);
update public.orders set surcharge_bp = proposed_surcharge_bp where id = '20000000-0000-0000-0000-000000000003';
select t.ok('45 Chủ duyệt tỉ lệ 3%: thu thêm tính lại 9.000',
  (select surcharge_bp = 300 and proposed_surcharge_bp is null and surcharge_source = 'order' and surcharge_total = 9000
     from public.orders where id = '20000000-0000-0000-0000-000000000003'));
select t.runs('46 Chủ duyệt hủy đơn',
  $$update public.orders set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000003'$$);

-- 10. Marketing, người chưa có hồ sơ, người chưa đăng nhập --------------------------------
select t.as_user(:M);
select t.ok('47 Marketing không đọc thẳng được bảng khách', (select count(*) = 0 from public.customers));
select t.ok('48 Marketing chỉ thấy 1 khách tiềm năng qua danh sách riêng',
  (select count(*) = 1 from public.marketing_prospects() where code like 'KH-T%'));
select t.ok('49 Marketing không thấy công nợ, tiền thu, bảng giá',
  (select (select count(*) from public.receivables) + (select count(*) from public.payments)
        + (select count(*) from public.group_prices) = 0));
select t.as_user(:BB);
select t.ok('50 Bán hàng B không thấy khách, đơn, nợ của A',
  (select (select count(*) from public.customers where owner_id <> '00000000-0000-0000-0000-00000000000d')
        + (select count(*) from public.orders where customer_id <> '10000000-0000-0000-0000-0000000000b1')
        + (select count(*) from public.receivable_balances where customer_id <> '10000000-0000-0000-0000-0000000000b1') = 0));
select t.ok('51 Bán hàng B không đọc được nhật ký thay đổi', (select count(*) = 0 from public.audit_log));
select t.as_user(:X);
select t.ok('52 Tài khoản không có hồ sơ (lạ) không thấy gì',
  (select (select count(*) from public.customers) + (select count(*) from public.products) = 0));
select t.blocked('53 Tài khoản lạ không tự tạo hồ sơ chủ được',
  $$insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000f', 'Lạ', 'owner')$$);
select t.as_user(null);
select t.blocked('54 Người chưa đăng nhập không đọc được bảng khách', $$select 1 from public.customers$$);

-- 11. Nhật ký, sản phẩm -------------------------------------------------------------------
select t.as_user(:O);
select t.blocked('55 Chủ không sửa được nhật ký thay đổi', $$update public.audit_log set actor = null$$);
select t.blocked('56 Không đổi được đơn vị gốc của sản phẩm đã có đơn',
  $$update public.products set base_unit = 'piece' where sku = 'T-CM-1'$$);
select t.runs('57 Đổi tên sản phẩm được, mã giữ nguyên',
  $$update public.products set name = 'Chả mực loại 1 mới (giả)' where sku = 'T-CM-1'$$);
select t.blocked('58 Chủ không tự hạ quyền của mình',
  $$update public.profiles set role = 'sales' where id = '00000000-0000-0000-0000-00000000000a'$$);

-- 12. Giờ và người xác nhận giao, chi phí cước (bản hoàn chỉnh, 05/12/2026) ----------------
select t.as_user(:O);
select t.ok('59 Đơn chuyển sang Đã giao: tự ghi giờ và người xác nhận giao',
  (select delivered_at is not null and delivered_by = '00000000-0000-0000-0000-00000000000a'
     from public.orders where id = '20000000-0000-0000-0000-000000000001'));
select t.blocked('60 Chủ không sửa được giờ xác nhận giao',
  $$update public.orders set delivered_at = '2026-01-01' where id = '20000000-0000-0000-0000-000000000001'$$);
insert into public.orders (id, customer_id, delivery_on, shipping_payer, shipping_cost, delivered_at, delivered_by) values
  ('20000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000a1', '2026-11-25', 'shop', 30000,
   '2026-01-01', '00000000-0000-0000-0000-00000000000b');
select t.ok('61 Tạo đơn kèm giờ giao gõ sẵn: hệ thống bỏ đi, đơn chưa giao thì chưa có giờ giao',
  (select delivered_at is null and delivered_by is null and shipping_cost = 30000
     from public.orders where id = '20000000-0000-0000-0000-0000000000c3'));
select t.blocked('62 Ghi cước khi khách chịu cước: bị chặn',
  $$insert into public.orders (customer_id, shipping_payer, shipping_cost) values ('10000000-0000-0000-0000-0000000000a1', 'customer', 20000)$$);
select t.blocked('63 Cước âm: bị chặn',
  $$update public.orders set shipping_cost = -1 where id = '20000000-0000-0000-0000-0000000000c3'$$);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-0000000000c3', 'T-CM-1', 1, 300000, 'group');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000c3';
select t.as_user(:A);
select t.blocked('64 Bán hàng A không sửa được cước của đơn đã giao',
  $$update public.orders set shipping_cost = 1000 where id = '20000000-0000-0000-0000-0000000000c3'$$);
select t.as_user(:O);
select t.runs('65 Chủ sửa được cước sau khi giao (cước thường biết sau)',
  $$update public.orders set shipping_cost = 35000 where id = '20000000-0000-0000-0000-0000000000c3'$$);
select t.ok('66 Nhật ký ghi lại lần sửa cước 30.000 → 35.000',
  (select count(*) = 1 from public.audit_log where table_name = 'orders' and row_key = '20000000-0000-0000-0000-0000000000c3'
     and (old_data ->> 'shipping_cost') = '30000' and (new_data ->> 'shipping_cost') = '35000'));
select t.blocked('67 Đơn đã giao: sửa cước kèm sửa số khác vẫn bị khóa',
  $$update public.orders set shipping_cost = 36000, delivery_place = 'Nơi khác' where id = '20000000-0000-0000-0000-0000000000c3'$$);

-- 13. Khách trả ngay, trả dư, tiền trả trước (bản hoàn chỉnh, 05/12/2026) -----------------
-- Khách riêng cho phần này. Mỗi đơn 1 kg × 300.000 + 4,5% = 313.500.
select t.as_admin();
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values
  ('10000000-0000-0000-0000-0000000000d0', 'T-D0', 'Khách trả trước (giả)', 't_restaurant',
   '00000000-0000-0000-0000-00000000000c', '0900000990', 'active');
select t.as_user(:O);
insert into public.orders (id, customer_id, delivery_on) values
  ('20000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d0', '2026-11-01'),
  ('20000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-0000000000d0', '2026-11-20');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-0000000000d1', 'T-CM-1', 1, 300000, 'group'),
  ('20000000-0000-0000-0000-0000000000d2', 'T-CM-1', 1, 300000, 'group');
update public.orders set status = 'delivered'
 where id in ('20000000-0000-0000-0000-0000000000d1', '20000000-0000-0000-0000-0000000000d2');
-- Khách trả ngay đơn d2, trả dư 100.000: đơn d2 hết nợ trước, phần dư trừ vào đơn cũ d1.
insert into public.payments (customer_id, order_id, amount, method, status) values
  ('10000000-0000-0000-0000-0000000000d0', '20000000-0000-0000-0000-0000000000d2', 413500, 'cash', 'confirmed');
select t.ok('68 Trả ngay: trừ vào chính đơn đó trước, dù khách còn nợ đơn cũ hơn',
  (select total_outstanding = 0 from public.receivable_balances where order_id = '20000000-0000-0000-0000-0000000000d2'));
select t.ok('69 Phần dư 100.000 trừ vào nợ cũ: đơn d1 còn 213.500',
  (select total_outstanding = 213500 from public.receivable_balances where order_id = '20000000-0000-0000-0000-0000000000d1'));
-- Trả dư khi đã hết nợ: phần dư thành tiền trả trước.
insert into public.payments (customer_id, amount, method, status) values
  ('10000000-0000-0000-0000-0000000000d0', 263500, 'transfer', 'confirmed');
select t.ok('70 Hết nợ mà vẫn dư 50.000: ghi thành tiền trả trước, không mất',
  (select coalesce(sum(total_outstanding), 0) = 0 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000d0')
  and (select credit = 50000 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000d0'));
-- Đơn mới được giao: tiền trả trước tự trừ vào.
insert into public.orders (id, customer_id, delivery_on) values
  ('20000000-0000-0000-0000-0000000000d3', '10000000-0000-0000-0000-0000000000d0', '2026-12-01');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-0000000000d3', 'T-CM-1', 1, 300000, 'group');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000d3';
select t.ok('71 Đơn mới giao: tự trừ 50.000 tiền trả trước, còn nợ 263.500, hết tiền trả trước',
  (select total_outstanding = 263500 from public.receivable_balances where order_id = '20000000-0000-0000-0000-0000000000d3')
  and not exists (select 1 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000d0'));
select t.blocked('72 Gắn khoản thu vào đơn của khách khác: bị chặn',
  $$insert into public.payments (customer_id, order_id, amount, method, status) values
    ('10000000-0000-0000-0000-0000000000d0', '20000000-0000-0000-0000-000000000001', 1000, 'cash', 'confirmed')$$);
select t.ok('73 Tổng tiền khớp: đã thu 677.000 = đã trừ vào nợ 677.000',
  (select sum(amount) = 677000 from public.payments where customer_id = '10000000-0000-0000-0000-0000000000d0')
  and (select sum(pa.goods_part + pa.surcharge_part) = 677000 from public.payment_allocations pa
         join public.payments py on py.id = pa.payment_id where py.customer_id = '10000000-0000-0000-0000-0000000000d0'));
select t.as_user(:BB);
select t.ok('74 Bán hàng B không thấy tiền trả trước của khách người khác',
  not exists (select 1 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000d0'));
select t.as_user(null);
select t.blocked('75 Chưa đăng nhập không đọc được tiền trả trước', $$select * from public.customer_credits$$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
