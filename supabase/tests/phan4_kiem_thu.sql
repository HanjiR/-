-- HH86 Food — Phần 4: bộ kiểm thử đối chiếu theo tuần (tiền, số dư với khách) và Cài đặt (cài đặt chung, bảng giá, sản phẩm, nhóm khách).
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

create function t.ws() returns date language sql stable as $$ select date_trunc('week', (now() at time zone 'Asia/Ho_Chi_Minh')::date)::date $$;
grant execute on function t.ws() to authenticated, anon;
-- Bản chạy thử đã có tiền giả trong tuần này: lấy làm mốc, rồi cộng phần bộ thử thêm.
create table t.base as select * from private.week_cash(t.ws());
grant select on t.base to authenticated;
-- 07/12/2026: số khớp = tiền vào − tiền hoàn − cước gửi/hoàn của tuần (bản chạy thử có thể đã có lần hoàn tiền thật trong tuần).
create function t.tr() returns bigint language sql stable as $$ select pay_transfer + deposit_transfer - refund_transfer - ship_transfer + 500000 from t.base $$;
create function t.ca() returns bigint language sql stable as $$ select pay_cash + deposit_cash - refund_cash - ship_cash + 150000 from t.base $$;
grant execute on function t.tr(), t.ca() to authenticated;

-- Dữ liệu tiền trong tuần (giả): trả nợ CK 300.000, TM 100.000; cọc CK 200.000, TM 50.000.
-- Không tính: khoản chờ xác nhận 70.000; khoản tuần trước 999.000.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 'confirmed', current_date);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000001', 'T-CM-1', 30, 100000, 'group');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000001';
insert into public.payments (customer_id, amount, method, status, paid_on, is_deposit) values
  ('10000000-0000-0000-0000-0000000000a1', 300000, 'transfer', 'confirmed', t.ws(), false),
  ('10000000-0000-0000-0000-0000000000a1', 100000, 'cash', 'confirmed', t.ws(), false),
  ('10000000-0000-0000-0000-0000000000a1', 200000, 'transfer', 'confirmed', t.ws(), true),
  ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', t.ws(), true),
  ('10000000-0000-0000-0000-0000000000a1', 999000, 'cash', 'confirmed', t.ws() - 1, false);
select t.as_user(:A);
insert into public.payments (customer_id, amount, method, paid_on) values ('10000000-0000-0000-0000-0000000000a1', 70000, 'cash', t.ws());

-- 1. Đối chiếu tiền tuần --------------------------------------------------------------------------
select t.as_user(:O);
select t.ok('01 Hàm xem tiền tuần (chủ): trả nợ CK 300.000, TM 100.000; cọc CK 200.000, TM 50.000 (không tính khoản chờ, khoản tuần trước)',
  (select x.pay_transfer - b.pay_transfer = 300000 and x.pay_cash - b.pay_cash = 100000 and x.deposit_transfer - b.deposit_transfer = 200000
          and x.deposit_cash - b.deposit_cash = 50000 from public.hh86_tien_tuan(t.ws()) x, t.base b),
  (select row(x.*)::text from public.hh86_tien_tuan(t.ws()) x));
select t.runs('02 Chủ ghi đối chiếu khớp (CK 500.000, TM 150.000), không cần lý do; số theo app gửi lên bị bỏ qua',
  $$insert into public.cash_checks (id, week_start, transfer_actual, cash_actual, pay_transfer_app, pay_cash_app)
    values ('80000000-0000-0000-0000-000000000001', t.ws(), t.tr(), t.ca(), 1, 1)$$);
select t.ok('03 Số theo app do máy chủ tính, tách trả nợ và cọc',
  (select c.pay_transfer_app = b.pay_transfer + 300000 and c.pay_cash_app = b.pay_cash + 100000
          and c.deposit_transfer_app = b.deposit_transfer + 200000 and c.deposit_cash_app = b.deposit_cash + 50000
     from public.cash_checks c, t.base b where c.id = '80000000-0000-0000-0000-000000000001'));
select t.blocked_with('04 Lệch mà không ghi lý do: bị chặn', 'HH86_NOTE_REQUIRED',
  $$insert into public.cash_checks (week_start, transfer_actual, cash_actual) values (t.ws(), t.tr() - 20000, t.ca())$$);
select t.runs('05 Lệch có ghi lý do: lưu được',
  $$insert into public.cash_checks (week_start, transfer_actual, cash_actual, note) values (t.ws(), t.tr() - 20000, t.ca(), 'Thiếu 20.000 phí chuyển (giả)')$$);
select t.blocked('06 Ngày đầu tuần không phải thứ Hai: bị chặn',
  $$insert into public.cash_checks (week_start, transfer_actual, cash_actual) values (t.ws() + 1, 0, 0)$$);
select t.blocked_with('07 Tuần chưa tới: bị chặn', 'HH86_WEEK_IN_FUTURE',
  $$insert into public.cash_checks (week_start, transfer_actual, cash_actual) values (t.ws() + 7, 0, 0)$$);
select t.blocked('08 Không sửa được kết quả đối chiếu',
  $$update public.cash_checks set cash_actual = 1 where id = '80000000-0000-0000-0000-000000000001'$$);
select t.as_user(:K);
select t.runs('09 Kế toán ghi đối chiếu tiền tuần',
  $$insert into public.cash_checks (week_start, transfer_actual, cash_actual) values (t.ws(), t.tr(), t.ca())$$);
select t.ok('10 Kế toán thấy 3 lần đối chiếu', (select count(*) = 3 from public.cash_checks));
select t.as_user(:A);
select t.ok('11 Bán hàng không thấy đối chiếu tiền tuần', (select count(*) = 0 from public.cash_checks));
select t.blocked('12 Bán hàng không ghi được đối chiếu tiền tuần',
  $$insert into public.cash_checks (week_start, transfer_actual, cash_actual) values (t.ws(), 0, 0)$$);
select t.blocked_with('13 Bán hàng không xem được hàm tiền tuần', 'HH86_FIELD_NOT_ALLOWED', $$select * from public.hh86_tien_tuan(t.ws())$$);
select t.as_user(:M);
select t.blocked('14 Marketing không ghi được đối chiếu tiền tuần',
  $$insert into public.cash_checks (week_start, transfer_actual, cash_actual) values (t.ws(), 0, 0)$$);

-- 2. Đối chiếu số dư với khách ----------------------------------------------------------------------
-- Nợ của A1: 3.000.000 - 300.000 - 100.000 - 999.000 = 1.601.000 (cọc không trừ nợ).
select t.as_user(:A);
select t.runs('15 Bán hàng A ghi khách A1 xác nhận khớp; số dư gửi lên bị bỏ qua',
  $$insert into public.balance_checks (id, customer_id, result, balance_app) values ('90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 'ok', 1)$$);
select t.ok('16 Số dư theo app do máy chủ tính: 1.601.000',
  (select balance_app = 1601000 from public.balance_checks where id = '90000000-0000-0000-0000-000000000001'),
  (select balance_app::text from public.balance_checks where id = '90000000-0000-0000-0000-000000000001'));
select t.blocked('17 Lệch mà không ghi lệch thế nào: bị chặn',
  $$insert into public.balance_checks (customer_id, result) values ('10000000-0000-0000-0000-0000000000a1', 'mismatch')$$);
select t.runs('18 Lệch có ghi lệch thế nào: lưu được',
  $$insert into public.balance_checks (customer_id, result, note) values ('10000000-0000-0000-0000-0000000000a1', 'mismatch', 'Khách nói đã chuyển thêm 100.000 (giả)')$$);
select t.ok('19 Ghi lệch không làm đổi số nợ (vẫn 1.601.000)',
  (select sum(total_outstanding) = 1601000 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a1'));
select t.blocked('20 Bán hàng A không ghi được cho khách của bán hàng B',
  $$insert into public.balance_checks (customer_id, result) values ('10000000-0000-0000-0000-0000000000b1', 'ok')$$);
select t.blocked('21 Không sửa được lần đối chiếu số dư',
  $$update public.balance_checks set result = 'ok' where id = '90000000-0000-0000-0000-000000000001'$$);
select t.as_user(:BB);
select t.ok('22 Bán hàng B không thấy đối chiếu của khách A1', (select count(*) = 0 from public.balance_checks));
select t.as_user(:K);
select t.runs('23 Kế toán ghi đối chiếu số dư khách A1',
  $$insert into public.balance_checks (customer_id, result) values ('10000000-0000-0000-0000-0000000000a1', 'ok')$$);
select t.as_user(:O);
select t.ok('24 Chủ thấy cả 3 lần đối chiếu số dư', (select count(*) = 3 from public.balance_checks where customer_id::text like '10000000-%'));
select t.as_user(:M);
select t.ok('25 Marketing không thấy đối chiếu số dư', (select count(*) = 0 from public.balance_checks));
select t.blocked('26 Marketing không ghi được đối chiếu số dư',
  $$insert into public.balance_checks (customer_id, result) values ('10000000-0000-0000-0000-0000000000a1', 'ok')$$);

-- 3. Cài đặt ------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.ok('27 Số việc hiện sẵn ở Hôm nay mặc định 10', (select today_limit = 10 from public.settings));
select t.runs('28 Chủ đổi số việc hiện sẵn thành 15', $$update public.settings set today_limit = 15 where id = 1$$);
select t.blocked('29 Số việc ngoài khoảng 3 đến 50: bị chặn', $$update public.settings set today_limit = 2 where id = 1$$);
select t.runs('30 Chủ đổi tỉ lệ thu thêm mặc định, mốc doanh thu, mức cảnh báo, số ngày ẩn, mức lâu chưa mua',
  $$update public.settings set default_surcharge_bp = 500, revenue_threshold = 900000000, revenue_alert_bp = 7500, hide_days = 3, long_ago_factor_pct = 200 where id = 1$$);
select t.as_user(:A);
select t.blocked('31 Bán hàng không đổi được cài đặt', $$update public.settings set today_limit = 20 where id = 1$$);
select t.as_user(:K);
select t.blocked('32 Kế toán không đổi được cài đặt', $$update public.settings set today_limit = 20 where id = 1$$);

-- 4. Bảng giá theo nhóm: đổi giá là thêm dòng mới, dùng ngay ------------------------------------------
select t.as_user(:O);
select t.runs('33 Chủ thêm giá 300.000 (ghi ngày áp dụng đã qua)',
  $$insert into public.group_prices (group_code, sku, price, effective_from) values ('t_rest', 'T-CM-1', 300000, current_date - 10)$$);
select t.ok('34 Ngày áp dụng đã qua được đổi thành hôm nay (giá dùng ngay từ lúc lưu)',
  (select effective_from = (now() at time zone 'Asia/Ho_Chi_Minh')::date from public.group_prices where group_code = 't_rest' and price = 300000));
select t.runs('35 Chủ đổi giá lần nữa trong cùng ngày (320.000): lưu được',
  $$insert into public.group_prices (group_code, sku, price) values ('t_rest', 'T-CM-1', 320000)$$);
select t.ok('36 Giá dùng là dòng ghi sau cùng: 320.000',
  (select price = 320000 from public.group_prices where group_code = 't_rest' and sku = 'T-CM-1'
    order by effective_from desc, id desc limit 1));
select t.blocked_with('37 Không sửa được giá cũ', 'HH86_PRICE_LOCKED', $$update public.group_prices set price = 1 where group_code = 't_rest' and price = 300000$$);
select t.blocked('38 Không xóa được giá', $$delete from public.group_prices where group_code = 't_rest' and price = 300000$$);
select t.as_user(:K);
select t.blocked('39 Kế toán không đổi được giá', $$insert into public.group_prices (group_code, sku, price) values ('t_rest', 'T-CM-1', 1)$$);
select t.as_user(:A);
select t.blocked('40 Bán hàng không đổi được giá', $$insert into public.group_prices (group_code, sku, price) values ('t_rest', 'T-CM-1', 1)$$);

-- 5. Sản phẩm, nhóm khách ---------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('41 Chủ thêm sản phẩm mới', $$insert into public.products (sku, name, base_unit) values ('T-NEM-1', 'Nem mẫu (giả)', 'kg')$$);
select t.runs('42 Chủ đổi tên và ẩn sản phẩm', $$update public.products set name = 'Chả mực L1 (giả)', is_active = false where sku = 'T-CM-1'$$);
select t.blocked_with('43 Không đổi được mã sản phẩm', 'HH86_SKU_IMMUTABLE', $$update public.products set sku = 'T-CM-9' where sku = 'T-CM-1'$$);
select t.blocked_with('44 Không đổi được đơn vị của sản phẩm đã có trong đơn', 'HH86_UNIT_LOCKED', $$update public.products set base_unit = 'piece' where sku = 'T-CM-1'$$);
select t.runs('45 Chủ đổi chu kỳ và số ngày trả nợ của nhóm', $$update public.customer_groups set default_cycle_days = 10, default_pay_days = 5 where code = 't_rest'$$);
select t.as_user(:A);
select t.blocked('46 Bán hàng không đổi được sản phẩm', $$update public.products set name = 'x' where sku = 'T-NEM-1'$$);
select t.blocked('47 Bán hàng không đổi được nhóm khách', $$update public.customer_groups set default_pay_days = 1 where code = 't_rest'$$);

-- 6. Không xóa, có nhật ký, sao lưu 21 bảng ---------------------------------------------------------
select t.as_admin();
select t.blocked('48 Không xóa được đối chiếu tiền tuần', $$delete from public.cash_checks$$);
select t.blocked('49 Không xóa được đối chiếu số dư', $$delete from public.balance_checks$$);
select t.ok('50 Đối chiếu có trong nhật ký thay đổi',
  (select count(*) filter (where table_name = 'cash_checks') = 3 and count(*) filter (where table_name = 'balance_checks') = 3 from public.audit_log where at >= now()));
select t.ok('51 Đổi cài đặt và đổi giá có trong nhật ký thay đổi',
  (select count(*) filter (where table_name = 'settings' and action = 'update') >= 2 and count(*) filter (where table_name = 'group_prices') >= 2 from public.audit_log));
select t.ok('52 Sao lưu có ít nhất 21 bảng (từ 06/12/2026 là 23), có 2 bảng đối chiếu',
  (select count(*) >= 21 from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and ((public.hh86_sao_luu_xuat() -> 'tables')::jsonb) ?& array['cash_checks', 'balance_checks']);
select t.as_user(null);
select t.blocked('53 Chưa đăng nhập không đọc được đối chiếu tiền tuần', $$select * from public.cash_checks$$);
select t.blocked('54 Chưa đăng nhập không đọc được đối chiếu số dư', $$select * from public.balance_checks$$);
select t.blocked('55 Chưa đăng nhập không gọi được hàm tiền tuần', $$select * from public.hh86_tien_tuan(current_date)$$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
