-- HH86 Food — Chi phí tháng: ngày tự điền theo giờ Việt Nam, loại chi phí chung, chi phí chung theo tháng, chốt tháng (chủ duyệt 06/12/2026).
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
-- Giao đơn rồi đặt giờ giao thật (chỉ dùng trong bộ thử: tắt quy tắc tạm thời để giả giờ giao).
create function t.deliver_at(oid uuid, at timestamptz, d date) returns void language plpgsql as $f$
begin
  update public.orders set status = 'delivered' where id = oid;
  set local session_replication_role = replica;
  update public.orders set delivered_at = at, delivery_on = d where id = oid;
  set local session_replication_role = origin;
end $f$;
create function t.fig(m date) returns json language sql as $f$ select private.month_figures(m) $f$;
create function t.cat(n text) returns bigint language sql as $f$ select id from public.expense_categories where name = n $f$;
grant execute on function t.cat(text) to authenticated, anon;

-- A. Ngày tự điền theo giờ Việt Nam ----------------------------------------------------------------------------
select t.ok('01 23:59:59 ngày 30/11 giờ Việt Nam → ngày 30/11', private.vn_today('2026-11-30 23:59:59+07') = '2026-11-30');
select t.ok('02 00:00 ngày 01/12 giờ Việt Nam → ngày 01/12 (trước đây bị lùi về 30/11)', private.vn_today('2026-12-01 00:00:00+07') = '2026-12-01');
select t.ok('03 06:59:59 ngày 01/12 giờ Việt Nam → ngày 01/12 (trước đây bị lùi về 30/11)', private.vn_today('2026-12-01 06:59:59+07') = '2026-12-01');
select t.ok('04 07:00 ngày 01/12 giờ Việt Nam → ngày 01/12', private.vn_today('2026-12-01 07:00:00+07') = '2026-12-01');
select t.ok('05 Ba cột ngày tự điền (ngày đặt đơn, ngày thu tiền, ngày hứa) đều mặc định theo giờ Việt Nam', (
  select count(*) = 3 and bool_and(pg_get_expr(d.adbin, d.adrelid) = 'private.vn_today()')
    from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
   where (d.adrelid, a.attname) in (('public.orders'::regclass, 'ordered_on'), ('public.payments'::regclass, 'paid_on'), ('public.promises'::regclass, 'promised_on'))));
-- Chạy đúng biểu thức mặc định đang lưu của từng cột, thay "bây giờ" bằng từng phút.
create function t.default_at(tbl regclass, col text, ts timestamptz) returns date language plpgsql as $f$
declare e text; r date;
begin
  select pg_get_expr(d.adbin, d.adrelid) into e from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
   where d.adrelid = tbl and a.attname = col;
  execute 'select ' || replace(e, 'vn_today()', 'vn_today($1)') into r using ts;
  return r;
end $f$;
select t.ok('06 Mọi phút từ 00:00 đến 06:59 ngày 01/12 (giờ Việt Nam): cả 3 cột tự điền đều ra 01/12 (3 × 420 phút)', (
  select count(*) = 1260 and bool_and(t.default_at(c.tbl, c.col, s) = '2026-12-01')
    from generate_series('2026-12-01 00:00:00+07'::timestamptz, '2026-12-01 06:59:00+07', interval '1 minute') s,
         (values ('public.orders'::regclass, 'ordered_on'), ('public.payments'::regclass, 'paid_on'), ('public.promises'::regclass, 'promised_on')) c(tbl, col)));
select t.ok('07 Mọi phút từ 23:00 đến 23:59 ngày 30/11: cả 3 cột ra 30/11', (
  select bool_and(t.default_at(c.tbl, c.col, s) = '2026-11-30')
    from generate_series('2026-11-30 23:00:00+07'::timestamptz, '2026-11-30 23:59:00+07', interval '1 minute') s,
         (values ('public.orders'::regclass, 'ordered_on'), ('public.payments'::regclass, 'paid_on'), ('public.promises'::regclass, 'promised_on')) c(tbl, col)));
select t.as_user(:A);
select t.runs('08 Bán hàng ghi đơn không gửi ngày đặt đơn', $$select t.mk('20000000-0000-0000-0000-000000000d01', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 280000)$$);
select t.runs('09 Bán hàng ghi khoản thu và lời hứa không gửi ngày', $q$
  insert into public.payments (id, customer_id, amount, method) values ('50000000-0000-0000-0000-000000000d01', '10000000-0000-0000-0000-0000000000a1', 100000, 'cash');
  insert into public.promises (id, customer_id, kind, content) values ('60000000-0000-0000-0000-000000000d01', '10000000-0000-0000-0000-0000000000a1', 'other', 'Hứa giả');
$q$);
select t.as_admin();
select t.ok('10 Ba ngày tự điền = ngày hôm nay theo giờ Việt Nam',
  (select ordered_on = private.vn_today() from public.orders where id = '20000000-0000-0000-0000-000000000d01')
  and (select paid_on = private.vn_today() from public.payments where id = '50000000-0000-0000-0000-000000000d01')
  and (select promised_on = private.vn_today() from public.promises where id = '60000000-0000-0000-0000-000000000d01'));

-- B. Loại chi phí chung -------------------------------------------------------------------------------------------
-- Chỉ kiểm 8 loại có sẵn (id 1–8); loại chủ tự thêm hoặc tự đánh dấu sau này trên bản chạy thử không làm bộ thử sai.
select t.ok('11 Có sẵn 8 loại đúng thứ tự; 4 loại Lương thuộc nhóm Lương; "Khác" bắt buộc ghi chú', (
  select string_agg(name, ',' order by sort_order) = 'Thuê xưởng,Lương chủ,Lương kế toán,Lương sales,Lương thợ,Điện nước,Quảng cáo,Khác'
     and bool_and(is_salary) filter (where name in ('Lương chủ', 'Lương kế toán', 'Lương sales', 'Lương thợ'))
     and bool_and(note_required) filter (where name = 'Khác')
     and not bool_or(is_salary) filter (where name in ('Thuê xưởng', 'Khác'))
    from public.expense_categories where id between 1 and 8));
select t.as_user(:O);
select t.runs('12 Chủ thêm loại mới "Lương thợ phụ" thuộc nhóm Lương',
  $$insert into public.expense_categories (name, is_salary, sort_order) values ('  Lương thợ phụ ', true, 55)$$);
select t.ok('13 Tên loại được bỏ khoảng trắng thừa', (select count(*) = 1 from public.expense_categories where name = 'Lương thợ phụ' and is_salary));
select t.blocked('14 Không thêm được loại trùng tên (khác hoa thường, khoảng trắng)',
  $$insert into public.expense_categories (name) values (' lương thợ phụ')$$);
select t.runs('15 Chủ dùng ngay loại mới khi nhập chi phí tháng 01/2025 (ghi chú tên người)',
  $$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Lương thợ phụ'), 3000000, 'Anh Thợ Phụ A (giả)')$$);
select t.runs('16 Chủ sửa tên và thứ tự một loại', $$update public.expense_categories set name = 'Quảng cáo online', sort_order = 75 where name = 'Quảng cáo'$$);
select t.runs('17 Chủ ẩn loại "Quảng cáo online"', $$update public.expense_categories set is_active = false where name = 'Quảng cáo online'$$);
select t.blocked_with('18 Loại đã ẩn: không nhập khoản mới được', 'HH86_CATEGORY_HIDDEN',
  $$insert into public.monthly_expenses (month, category_id, amount) values ('2025-01-01', t.cat('Quảng cáo online'), 100000)$$);
select t.blocked('19 Không xóa được loại chi phí', $$delete from public.expense_categories where name = 'Khác'$$);
select t.as_admin();
select t.blocked_with('19b Quyền hệ thống cũng không xóa được loại chi phí', 'HH86', $$delete from public.expense_categories where name = 'Khác'$$);
select t.as_user(:O);
select t.blocked('20 Không đổi được mã loại', $$update public.expense_categories set id = 999 where name = 'Khác'$$);
select t.as_user(:K);
select t.ok('21 Kế toán xem được các loại chi phí (từ 14/12/2026)', (select count(*) > 0 from public.expense_categories));
select t.blocked('22 Kế toán không thêm được loại', $$insert into public.expense_categories (name) values ('X')$$);
select t.as_user(:A);
select t.ok('23 Bán hàng không thấy loại chi phí nào', (select count(*) = 0 from public.expense_categories));
select t.blocked('24 Bán hàng không sửa được loại', $$update public.expense_categories set name = 'X'$$);
select t.as_user(:M);
select t.ok('25 Marketing không thấy loại chi phí nào', (select count(*) = 0 from public.expense_categories));

-- C. Chi phí chung theo tháng -------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('26 Chủ nhập Thuê xưởng 10.000.000 và Lương chủ 5.000.000 cho tháng 01/2025', $q$
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-01-01', t.cat('Thuê xưởng'), 10000000);
  insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Lương chủ'), 5000000, 'Chủ (giả)');
$q$);
select t.blocked_with('27 Loại "Khác" không có ghi chú: bị chặn', 'HH86_CATEGORY_NOTE_REQUIRED',
  $$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Khác'), 200000, '  ')$$);
select t.runs('28 Loại "Khác" có ghi chú: lưu được',
  $$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Khác'), 200000, 'Sửa máy xay (giả)')$$);
select t.blocked('29 Dòng điều chỉnh (số âm) không có ghi chú: bị chặn',
  $$insert into public.monthly_expenses (month, category_id, amount) values ('2025-01-01', t.cat('Thuê xưởng'), -1000000)$$);
select t.runs('30 Dòng điều chỉnh có ghi chú: lưu được (thuê xưởng còn 9.000.000)',
  $$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Thuê xưởng'), -1000000, 'Nhập dư (giả)')$$);
select t.blocked_with('31 Điều chỉnh làm tổng của loại thành số âm: bị chặn', 'HH86_EXPENSE_NEGATIVE',
  $$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Thuê xưởng'), -9000001, 'Quá tay (giả)')$$);
select t.blocked('32 Số tiền 0: bị chặn', $$insert into public.monthly_expenses (month, category_id, amount) values ('2025-01-01', t.cat('Thuê xưởng'), 0)$$);
select t.blocked_with('33 Tháng sau (chưa tới): bị chặn', 'HH86_MONTH_FUTURE',
  $$insert into public.monthly_expenses (month, category_id, amount) values ((date_trunc('month', private.vn_today()) + interval '1 month')::date, t.cat('Thuê xưởng'), 1)$$);
select t.runs('34 Tháng hiện tại: nhập được (ví dụ tiền thuê đã trả)',
  $$insert into public.monthly_expenses (month, category_id, amount) values (date_trunc('month', private.vn_today())::date, t.cat('Thuê xưởng'), 1000000)$$);
select t.blocked('35 Ngày không phải ngày đầu tháng: bị chặn', $$insert into public.monthly_expenses (month, category_id, amount) values ('2025-01-15', t.cat('Thuê xưởng'), 1)$$);
select t.blocked('36 Không sửa được khoản đã ghi', $$update public.monthly_expenses set amount = 1 where month = '2025-01-01'$$);
select t.blocked('37 Không xóa được khoản đã ghi', $$delete from public.monthly_expenses where month = '2025-01-01'$$);
select t.as_admin();
select t.blocked_with('36b Quyền hệ thống cũng không sửa được khoản đã ghi', 'HH86_EXPENSE_LOCKED', $$update public.monthly_expenses set amount = 1 where month = '2025-01-01'$$);
select t.blocked_with('37b Quyền hệ thống cũng không xóa được khoản đã ghi', 'HH86', $$delete from public.monthly_expenses where month = '2025-01-01'$$);
select t.as_user(:K);
select t.ok('38 Kế toán thấy chi phí chung không thuộc nhóm Lương, không thấy dòng nào thuộc nhóm Lương (từ 14/12/2026)',
  (select count(*) > 0 and bool_and(not c.is_salary) from public.monthly_expenses e join public.expense_categories c on c.id = e.category_id));
select t.blocked('39 Kế toán không nhập được chi phí chung', $$insert into public.monthly_expenses (month, category_id, amount) values ('2025-01-01', 1, 1)$$);
select t.as_user(:A);
select t.ok('40 Bán hàng không thấy chi phí chung', (select count(*) = 0 from public.monthly_expenses));
select t.blocked('41 Bán hàng không nhập được chi phí chung', $$insert into public.monthly_expenses (month, category_id, amount) values ('2025-01-01', 1, 1)$$);
select t.as_user(:M);
select t.ok('42 Marketing không thấy chi phí chung', (select count(*) = 0 from public.monthly_expenses));

-- D. Tháng của đơn theo giờ Việt Nam ------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('43 Chủ ghi 2 đơn: X1 (2 kg × 280.000), X2 (1 kg × 300.000)', $q$
  select t.mk('20000000-0000-0000-0000-000000000d11', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 2, 280000);
  select t.mk('20000000-0000-0000-0000-000000000d12', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 300000);
$q$);
select t.as_admin();
select t.runs('44 X1 giao lúc 23:30 ngày 31/01/2025, X2 giao lúc 00:30 ngày 01/02/2025 (giờ Việt Nam)', $q$
  select t.deliver_at('20000000-0000-0000-0000-000000000d11', '2025-01-31 23:30:00+07', '2025-01-31');
  select t.deliver_at('20000000-0000-0000-0000-000000000d12', '2025-02-01 00:30:00+07', '2025-02-01');
$q$);
select t.ok('45 X2 theo giờ quốc tế vẫn là ngày 31/01 (để chắc phép thử phân biệt được giờ Việt Nam)',
  (select (delivered_at at time zone 'UTC')::date = '2025-01-31' from public.orders where id = '20000000-0000-0000-0000-000000000d12'));
select t.ok('46 X1 (23:30 ngày cuối tháng) tính vào tháng 01/2025',
  (select private.order_month(delivered_at, delivery_on) = '2025-01-01' from public.orders where id = '20000000-0000-0000-0000-000000000d11'));
select t.ok('47 X2 (00:30 ngày đầu tháng) tính vào tháng 02/2025',
  (select private.order_month(delivered_at, delivery_on) = '2025-02-01' from public.orders where id = '20000000-0000-0000-0000-000000000d12'));
select t.ok('48 Số liệu tháng 01: 1 đơn, tiền hàng 560.000, giá vốn 400.000, lãi gộp 160.000',
  (select (f->>'orders_count')::int = 1 and (f->>'revenue')::bigint = 560000 and (f->>'cost')::bigint = 400000 and (f->>'gross')::bigint = 160000
     from t.fig('2025-01-15') f));
select t.ok('49 Số liệu tháng 02: 1 đơn, tiền hàng 300.000',
  (select (f->>'orders_count')::int = 1 and (f->>'revenue')::bigint = 300000 from t.fig('2025-02-01') f));
select t.ok('50 Đơn cũ không có giờ giao thì lấy theo ngày giao', private.order_month(null, '2025-03-31') = '2025-03-01');
select t.ok('50b Đơn nhập từ sổ cũ: giờ máy chủ ghi là lúc nhập (06/12/2026) nhưng ngày giao 20/10/2025 → tính vào tháng 10/2025',
  private.order_month('2026-12-06 09:00:00+07', '2025-10-20') = '2025-10-01');
select t.ok('50c Thiếu ngày giao: lấy giờ giao máy chủ ghi theo giờ Việt Nam (00:30 ngày 01/02 → tháng 02, dù giờ quốc tế còn 31/01)',
  private.order_month('2025-02-01 00:30:00+07', null) = '2025-02-01' and private.order_month('2025-01-31 23:30:00+07', null) = '2025-01-01');

-- E. Số liệu tháng: thiếu giá vốn, chưa duyệt lãi, chi phí phát sinh, chi phí chung, nhóm Lương -------------------
select t.as_user(:A);
select t.runs('51 Bán hàng ghi đơn X3 (sản phẩm chưa có giá vốn, chưa duyệt lãi)',
  $$select t.mk('20000000-0000-0000-0000-000000000d13', '10000000-0000-0000-0000-0000000000a1', 'T-CM-2', 1, 250000)$$);
select t.as_admin();
select t.runs('52 X3 giao trong tháng 01/2025', $$select t.deliver_at('20000000-0000-0000-0000-000000000d13', '2025-01-20 10:00:00+07', '2025-01-20')$$);
select t.as_user(:O);
select t.runs('53 Chủ ghi chi phí phát sinh 20.000 (xốp) cho X1', $$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-000000000d11', 'foam', 20000)$$);
select t.ok('54 Tháng 01: 1 dòng thiếu giá vốn, 1 đơn chưa duyệt lãi; giá vốn và lãi để trống (N/A); có danh sách', (
  select (f->>'missing_cost_lines')::int = 1 and (f->>'unapproved_orders')::int = 1 and f->>'cost' is null and f->>'profit_after' is null and f->>'net' is null
     and json_array_length(f->'missing_list') = 1 and (f->'missing_list'->0->>'product') like 'Chả mực loại 2%'
     and (f->'unapproved_list'->0->>'order_no')::bigint = (select order_no from public.orders where id = '20000000-0000-0000-0000-000000000d13')
    from public.hh86_so_lieu_thang('2025-01-01') f));
select t.ok('55 Chi phí chung tháng 01 = 17.200.000 (9.000.000 thuê + 5.000.000 + 3.000.000 lương + 200.000 khác); nhóm Lương 8.000.000', (
  select (f->>'general_expenses')::bigint = 17200000 and (f->>'salary_total')::bigint = 8000000 and (f->>'order_expenses')::bigint = 20000
    from public.hh86_so_lieu_thang('2025-01-01') f));
select t.as_user(:K);
select t.ok('56 Kế toán xem được số liệu tháng, đã che Lương: không có tổng Lương, lãi ròng thật; có lãi ròng trước Lương (từ 14/12/2026)', (
  select not (j ? 'salary_total') and not (j ? 'net') and (j ? 'net_before_salary') and (j->>'salary_hidden')::boolean
    from (select public.hh86_so_lieu_thang('2025-01-01')::jsonb j) x));
select t.as_user(:A);
select t.blocked_with('57 Bán hàng không xem được số liệu tháng', 'HH86_OWNER_ONLY', $$select public.hh86_so_lieu_thang('2025-01-01')$$);

-- F. Chốt tháng ---------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.blocked_with('58 Không chốt được tháng hiện tại (chưa qua)', 'HH86_MONTH_NOT_OVER',
  $$insert into public.month_closes (month, action) values (date_trunc('month', private.vn_today())::date, 'close')$$);
select t.as_user(:K);
select t.blocked('59 Kế toán không chốt được tháng', $$insert into public.month_closes (month, action) values ('2025-01-01', 'close')$$);
select t.ok('60 Kế toán không thấy lần chốt nào', (select count(*) = 0 from public.month_closes));
select t.as_user(:A);
select t.blocked('61 Bán hàng không chốt được tháng', $$insert into public.month_closes (month, action) values ('2025-01-01', 'close')$$);
select t.as_user(:O);
select t.runs('62 Chủ chốt tháng 01/2025 dù còn thiếu giá vốn và đơn chưa duyệt (gửi kèm số sai để thử)',
  $$insert into public.month_closes (month, action, revenue, net) values ('2025-01-01', 'close', 1, 1)$$);
select t.ok('63 Lần chốt lưu số máy chủ tự tính (không lấy số gửi lên): 2 đơn, tiền hàng 810.000, thiếu 1 dòng, 1 đơn chưa duyệt, giá vốn N/A', (
  select orders_count = 2 and revenue = 810000 and missing_cost_lines = 1 and unapproved_orders = 1 and cost is null and net is null
     and general_expenses = 17200000 and salary_total = 8000000 and order_expenses = 20000 and created_by = :O
    from public.month_closes where month = '2025-01-01' order by id desc limit 1));
select t.blocked_with('64 Chốt lại tháng đang chốt: bị chặn', 'HH86_MONTH_ALREADY_CLOSED', $$insert into public.month_closes (month, action) values ('2025-01-01', 'close')$$);
select t.blocked_with('65 Tháng đã chốt: không nhập thêm chi phí chung', 'HH86_MONTH_CLOSED',
  $$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Điện nước'), 800000, 'Tiền điện bù (giả)')$$);
select t.blocked('66 Không sửa được lần chốt', $$update public.month_closes set net = 0 where month = '2025-01-01'$$);
select t.blocked('67 Không xóa được lần chốt', $$delete from public.month_closes where month = '2025-01-01'$$);
select t.as_admin();
select t.blocked_with('66b Quyền hệ thống cũng không sửa được lần chốt', 'HH86_CLOSE_LOCKED', $$update public.month_closes set net = 0 where month = '2025-01-01'$$);
select t.blocked_with('67b Quyền hệ thống cũng không xóa được lần chốt', 'HH86', $$delete from public.month_closes where month = '2025-01-01'$$);
select t.as_user(:O);
select t.runs('68 3a: sau khi chốt, đơn tháng 01 vẫn điều chỉnh được (chủ ghi giá vốn X3 có lý do, thêm chi phí phát sinh X1)', $q$
  insert into public.order_line_costs (order_line_id, sku, unit_cost, note) values (t.line('20000000-0000-0000-0000-000000000d13'), 'T-CM-2', 150000, 'Ghi bù giá vốn (giả)');
  insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-000000000d11', 'ice', 10000);
$q$);
select t.ok('69 Số hiện tại khác số đã chốt: lãi sau chi phí hiện tại 810.000 − 550.000 − 30.000 = 230.000; lần chốt vẫn giữ N/A', (
  select (f->>'profit_after')::bigint = 230000 and (f->>'net')::bigint = 230000 - 17200000 and (f->>'missing_cost_lines')::int = 0
     and (select profit_after is null from public.month_closes where month = '2025-01-01' order by id desc limit 1)
    from public.hh86_so_lieu_thang('2025-01-01') f));
select t.blocked('70 Mở lại không có lý do: bị chặn', $$insert into public.month_closes (month, action, reason) values ('2025-01-01', 'reopen', '  ')$$);
select t.as_user(:K);
select t.blocked('71 Kế toán không mở lại được tháng', $$insert into public.month_closes (month, action, reason) values ('2025-01-01', 'reopen', 'Thử')$$);
select t.as_user(:O);
select t.runs('72 Chủ mở lại tháng 01 có lý do', $$insert into public.month_closes (month, action, reason) values ('2025-01-01', 'reopen', 'Quên tiền điện (giả)')$$);
select t.runs('73 Tháng đã mở lại: nhập thêm được tiền điện 800.000',
  $$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-01-01', t.cat('Điện nước'), 800000, 'Tiền điện bù (giả)')$$);
select t.runs('74 Chủ chốt lại tháng 01', $$insert into public.month_closes (month, action) values ('2025-01-01', 'close')$$);
select t.ok('75 Lần chốt mới: đủ giá vốn, lãi/lỗ thực = 230.000 − 18.000.000 = −17.770.000; 1 đơn chưa duyệt vẫn được ghi lại', (
  select profit_after = 230000 and general_expenses = 18000000 and net = -17770000 and missing_cost_lines = 0 and unapproved_orders = 1
    from public.month_closes where month = '2025-01-01' order by id desc limit 1));
select t.ok('76 Lịch sử tháng 01 có đủ 3 dòng: chốt, mở lại (có lý do), chốt', (
  select string_agg(action || coalesce(':' || reason, ''), ',' order by id) = 'close,reopen:Quên tiền điện (giả),close'
    from public.month_closes where month = '2025-01-01'));
select t.blocked_with('77 Mở lại tháng chưa chốt: bị chặn', 'HH86_MONTH_NOT_CLOSED',
  $$insert into public.month_closes (month, action, reason) values ('2025-02-01', 'reopen', 'Thử')$$);
select t.runs('78 Chốt tháng 02/2025 (chỉ có đơn X2 giao 00:30 ngày 01/02)', $$insert into public.month_closes (month, action) values ('2025-02-01', 'close')$$);
select t.ok('79 Lần chốt tháng 02: 1 đơn, tiền hàng 300.000, lãi gộp 100.000', (
  select orders_count = 1 and revenue = 300000 and gross = 100000 from public.month_closes where month = '2025-02-01'));

-- G. Nhật ký và sao lưu -------------------------------------------------------------------------------------------
select t.as_admin();
select t.ok('80 Nhật ký thay đổi ghi lại loại chi phí, chi phí chung, chốt tháng',
  (select count(distinct table_name) = 3 from public.audit_log where table_name in ('expense_categories', 'monthly_expenses', 'month_closes')));
select t.ok('81 Sao lưu đủ mọi bảng, có 3 bảng chi phí tháng',
  (select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and (select bool_and((public.hh86_sao_luu_xuat() -> 'tables') ->> x is not null) from unnest(array['expense_categories', 'monthly_expenses', 'month_closes']) x));
select t.ok('82 Sao lưu đọc được mọi bảng chỉ chủ xem: số dòng trong bản sao lưu = số dòng thật', (
  select bool_and(json_array_length(((public.hh86_sao_luu_xuat() -> 'tables') ->> x)::json) = (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', x), false, true, '')))[1]::text::int)
    from unnest(array['expense_categories', 'monthly_expenses', 'month_closes', 'product_costs', 'order_line_costs', 'order_expenses']) x)
  and (select count(*) >= 3 from public.month_closes));
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
