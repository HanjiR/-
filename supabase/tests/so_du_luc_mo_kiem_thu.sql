-- HH86 Food — Số dư lúc mở ô (21/12/2026, chủ DUYỆT sau Codex soát aa5488b..6731abf).
-- Ghi Khách đã trả, Trừ cọc, Cọc, Hoàn tiền có mã lần ghi phải gửi so_du_luc_mo; máy chủ so với số dư thật sau khi khóa theo khách.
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
create function t.chk(name text, q text) returns void language plpgsql as $$
declare r boolean;
begin
  execute 'select (' || q || ')' into r;
  perform t.ok(name, r);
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

create function t.deliver1(oid uuid, cid uuid, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.deliver1(uuid, uuid, numeric, bigint) to authenticated;
create function t.confirm1(oid uuid, cid uuid, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date + 3);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
end $$;
-- Số dư như app tính: công nợ = tổng còn nợ > 0; tiền trả trước = credit (không âm).
create function t.no(cid uuid) returns bigint language sql security definer as $$
  select coalesce(sum(total_outstanding), 0)::bigint from public.receivable_balances where customer_id = cid and total_outstanding > 0 $$;
create function t.tra_truoc(cid uuid) returns bigint language sql security definer as $$
  select greatest(0, coalesce((select credit from public.customer_credits where customer_id = cid), 0))::bigint $$;
create function t.dem(tbl text) returns bigint language plpgsql security definer as $$
declare n bigint; begin execute format('select count(*) from public.%I', tbl) into n; return n; end $$;
grant execute on all functions in schema t to authenticated, anon;

-- Chuẩn bị: khách A1 có đơn đã giao 2 kg × 100.000 = nợ 200.000 (dữ liệu giả).
select t.as_user(:O);
select t.runs('01 Chuẩn bị: đơn đã giao, khách nợ 200.000; một đơn chờ giao để nhận cọc', $q$ select t.deliver1('20000000-0000-0000-0000-000000000101'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 100000);
  select t.confirm1('20000000-0000-0000-0000-000000000102'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 100000) $q$);
select t.chk('02 Ba bảng tiền có cột so_du_luc_mo (số nguyên)', $q$ (select count(*) from information_schema.columns
  where table_schema = 'public' and table_name in ('payments', 'deposit_uses', 'refunds') and column_name = 'so_du_luc_mo' and data_type = 'bigint') = 3 $q$);
select t.chk('03 Công nợ đầu: 200.000', $q$ t.no('10000000-0000-0000-0000-0000000000a1') = 200000 $q$);

-- A. Khách đã trả -------------------------------------------------------------------------------------------------------
select t.blocked_with('04 Khách đã trả có mã lần ghi mà thiếu so_du_luc_mo: bị từ chối', 'HH86_SO_DU_THIEU',
  $$insert into public.payments (customer_id, amount, method, status, req_id) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001')$$);
select t.blocked_with('05 Số dư lúc mở ô (150.000) khác công nợ thật (200.000): HH86_SO_DU_DOI', 'HH86_SO_DU_DOI',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001', 150000)$$);
select t.chk('06 Lệch số dư: không ghi gì, công nợ giữ 200.000', $q$ t.dem('payments') = 0 and t.no('10000000-0000-0000-0000-0000000000a1') = 200000 $q$);
select t.runs('07 Đúng số dư (200.000): ghi được 50.000',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001', 200000)$$);
select t.chk('08 Cách tính tiền không đổi: công nợ còn 150.000, lưu số dư lúc mở ô 200.000', $q$ t.no('10000000-0000-0000-0000-0000000000a1') = 150000
  and (select so_du_luc_mo from public.payments where req_id = '30000000-0000-0000-0000-000000000001') = 200000 $q$);
select t.blocked_with('09 Gửi lại đúng mã đã ghi với số dư cũ (200.000, nay đã lệch): vẫn trả DONE, không so số dư', 'HH86_REQ_ID_DONE',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001', 200000)$$);
select t.blocked_with('10 Gửi lại đúng mã đã ghi mà thiếu số dư: vẫn trả DONE', 'HH86_REQ_ID_DONE',
  $$insert into public.payments (customer_id, amount, method, status, req_id) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001')$$);
select t.blocked_with('11 Mã đã ghi, nội dung khác, số dư lệch: vẫn báo CONFLICT như cũ', 'HH86_REQ_ID_CONFLICT',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 51000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000001', 1)$$);
select t.blocked_with('12 Mã mới, số dư đúng, cùng số tiền trong 30 phút: nghi trùng (kiểm sau số dư)', 'HH86_NGHI_TRUNG',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000002', 150000)$$);
select t.blocked_with('13 Mã mới, cùng số tiền nhưng số dư lệch: báo SO_DU_DOI trước, không hỏi nghi trùng', 'HH86_SO_DU_DOI',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000002', 200000)$$);
select t.blocked_with('14 "Vẫn ghi" (dup_ok) không bỏ qua chốt số dư', 'HH86_SO_DU_DOI',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo, dup_ok) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000002', 200000, true)$$);
select t.runs('15 "Vẫn ghi" với số dư đúng: ghi được',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo, dup_ok) values ('10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000002', 150000, true)$$);
select t.chk('16 Công nợ còn 100.000', $q$ t.no('10000000-0000-0000-0000-0000000000a1') = 100000 $q$);

-- B. Cọc: so với tiền trả trước -----------------------------------------------------------------------------------------
select t.blocked_with('17 Cọc gửi công nợ (100.000) thay vì tiền trả trước (0): HH86_SO_DU_DOI', 'HH86_SO_DU_DOI',
  $$insert into public.payments (customer_id, amount, method, status, is_deposit, order_id, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 40000, 'cash', 'confirmed', true, '20000000-0000-0000-0000-000000000102', '30000000-0000-0000-0000-000000000003', 100000)$$);
select t.runs('18 Cọc với tiền trả trước đúng (0): ghi được 40.000',
  $$insert into public.payments (id, customer_id, amount, method, status, is_deposit, order_id, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 40000, 'cash', 'confirmed', true, '20000000-0000-0000-0000-000000000102', '30000000-0000-0000-0000-000000000003', 0)$$);

-- C. Trừ cọc: so với công nợ --------------------------------------------------------------------------------------------
select t.blocked_with('19 Trừ cọc với công nợ cũ (150.000): HH86_SO_DU_DOI', 'HH86_SO_DU_DOI',
  $$insert into public.deposit_uses (payment_id, amount, order_id, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-000000000001', 40000, '20000000-0000-0000-0000-000000000101', 'approved', '30000000-0000-0000-0000-000000000004', 150000)$$);
select t.blocked_with('20 Trừ cọc thiếu số dư: HH86_SO_DU_THIEU', 'HH86_SO_DU_THIEU',
  $$insert into public.deposit_uses (payment_id, amount, order_id, status, req_id) values ('40000000-0000-0000-0000-000000000001', 40000, '20000000-0000-0000-0000-000000000101', 'approved', '30000000-0000-0000-0000-000000000004')$$);
select t.chk('21 Trừ cọc bị từ chối: không ghi dòng nào', $q$ t.dem('deposit_uses') = 0 $q$);
select t.runs('22 Trừ cọc với công nợ đúng (100.000): ghi được',
  $$insert into public.deposit_uses (payment_id, amount, order_id, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-000000000001', 40000, '20000000-0000-0000-0000-000000000101', 'approved', '30000000-0000-0000-0000-000000000004', 100000)$$);
select t.chk('23 Công nợ còn 60.000', $q$ t.no('10000000-0000-0000-0000-0000000000a1') = 60000 $q$);
select t.blocked_with('24 Gửi lại trừ cọc đã ghi với số dư cũ: DONE', 'HH86_REQ_ID_DONE',
  $$insert into public.deposit_uses (payment_id, amount, order_id, status, req_id, so_du_luc_mo) values ('40000000-0000-0000-0000-000000000001', 40000, '20000000-0000-0000-0000-000000000101', 'approved', '30000000-0000-0000-0000-000000000004', 100000)$$);

-- D. Trả dư thành tiền trả trước; Hoàn tiền: so với tiền trả trước -------------------------------------------------------
select t.runs('25 Khách trả 90.000 khi nợ 60.000 (số dư đúng): dư 30.000 thành tiền trả trước',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 90000, 'cash', 'confirmed', '30000000-0000-0000-0000-000000000005', 60000)$$);
select t.chk('26 Hết nợ, tiền trả trước 30.000', $q$ t.no('10000000-0000-0000-0000-0000000000a1') = 0 and t.tra_truoc('10000000-0000-0000-0000-0000000000a1') = 30000 $q$);
select t.blocked_with('27 Hoàn tiền gửi tiền trả trước cũ (0): HH86_SO_DU_DOI', 'HH86_SO_DU_DOI',
  $$insert into public.refunds (customer_id, kind, amount, method, reason, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', 'Hoàn (giả)', 'approved', '30000000-0000-0000-0000-000000000006', 0)$$);
select t.runs('28 Hoàn tiền với tiền trả trước đúng (30.000): ghi được 10.000',
  $$insert into public.refunds (customer_id, kind, amount, method, reason, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', 'Hoàn (giả)', 'approved', '30000000-0000-0000-0000-000000000006', 30000)$$);
select t.blocked_with('29 Lần hoàn thứ hai vẫn gửi 30.000 (nay còn 20.000): HH86_SO_DU_DOI, không ghi', 'HH86_SO_DU_DOI',
  $$insert into public.refunds (customer_id, kind, amount, method, reason, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 5000, 'cash', 'Hoàn (giả)', 'approved', '30000000-0000-0000-0000-000000000007', 30000)$$);
select t.chk('30 Chỉ một lần hoàn, tiền trả trước còn 20.000', $q$ t.dem('refunds') = 1 and t.tra_truoc('10000000-0000-0000-0000-0000000000a1') = 20000 $q$);
select t.blocked_with('31 Gửi lại lần hoàn đã ghi với số dư cũ: DONE', 'HH86_REQ_ID_DONE',
  $$insert into public.refunds (customer_id, kind, amount, method, reason, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', 'Hoàn (giả)', 'approved', '30000000-0000-0000-0000-000000000006', 30000)$$);

-- E. Quyền: kiểm quyền vẫn trước mọi thứ; hàm số dư chạy được cho bán hàng; không ai gọi thẳng hàm số dư ------------------
select t.as_user(:BB);
select t.blocked_with('32 Bán hàng không thấy khách, số dư lệch: báo lỗi quyền (42501), không báo số dư', 'row-level security',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 1000, 'cash', 'pending', '30000000-0000-0000-0000-000000000008', 999)$$);
select t.as_user(:A);
select t.blocked_with('33 Bán hàng của khách, số dư lệch: HH86_SO_DU_DOI', 'HH86_SO_DU_DOI',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 1000, 'cash', 'pending', '30000000-0000-0000-0000-000000000009', 60000)$$);
select t.runs('34 Bán hàng của khách, số dư đúng (0): ghi được',
  $$insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 1000, 'cash', 'pending', '30000000-0000-0000-0000-000000000009', 0)$$);
select t.blocked('35 Người dùng không gọi thẳng được hàm số dư', $$select private.so_du_khach('10000000-0000-0000-0000-0000000000a1', true)$$);
select t.as_admin();

-- F. Hoàn từ cọc: so thêm số cọc còn lại của đúng khoản cọc (Codex 6731abf..c065b3c lỗi 3) -------------------------------
-- Khách A1 có tiền trả trước 20.000; nhận thêm cọc 50.000 cho đơn 102 (ghi không có mã lần ghi).
select t.as_user(:O);
select t.runs('36 Chuẩn bị: cọc 50.000 cho đơn 102',
  $$insert into public.payments (id, customer_id, amount, method, status, is_deposit, order_id) values ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000a1', 50000, 'cash', 'confirmed', true, '20000000-0000-0000-0000-000000000102')$$);
select t.chk('37 Cột coc_con_luc_mo là số nguyên', $q$ exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'refunds'
  and column_name = 'coc_con_luc_mo' and data_type = 'bigint') $q$);
select t.blocked_with('38 Hoàn từ cọc thiếu số cọc còn lại lúc mở ô: HH86_SO_DU_THIEU', 'HH86_SO_DU_THIEU',
  $$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000002', 12000, 'cash', 'Hoàn cọc (giả)', 'approved', '30000000-0000-0000-0000-000000000010', 20000)$$);
select t.blocked_with('39 Hoàn từ cọc, tiền trả trước đúng nhưng số cọc còn lại sai (60.000): HH86_SO_DU_DOI', 'HH86_SO_DU_DOI',
  $$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000002', 12000, 'cash', 'Hoàn cọc (giả)', 'approved', '30000000-0000-0000-0000-000000000010', 20000, 60000)$$);
select t.runs('40 Hoàn từ cọc với số cọc còn lại đúng (50.000): ghi được 12.000',
  $$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000002', 12000, 'cash', 'Hoàn cọc (giả)', 'approved', '30000000-0000-0000-0000-000000000010', 20000, 50000)$$);
select t.blocked_with('41 Lần hoàn cọc thứ hai vẫn gửi 50.000 (nay còn 38.000, tiền trả trước không đổi): HH86_SO_DU_DOI', 'HH86_SO_DU_DOI',
  $$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000002', 7000, 'cash', 'Hoàn cọc (giả)', 'approved', '30000000-0000-0000-0000-000000000011', 20000, 50000)$$);
select t.chk('42 Chỉ một lần hoàn cọc', $q$ (select count(*) from public.refunds where kind = 'deposit') = 1 $q$);
select t.blocked_with('43 Gửi lại lần hoàn cọc đã ghi với số cọc cũ: DONE (không so số cọc)', 'HH86_REQ_ID_DONE',
  $$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000002', 12000, 'cash', 'Hoàn cọc (giả)', 'approved', '30000000-0000-0000-0000-000000000010', 20000, 1)$$);
select t.runs('44 Hoàn cọc với số cọc còn lại đúng (38.000): ghi được 7.000',
  $$insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000002', 7000, 'cash', 'Hoàn cọc (giả)', 'approved', '30000000-0000-0000-0000-000000000011', 20000, 38000)$$);
select t.blocked('45 Người dùng không gọi thẳng được hàm số cọc còn lại', $$select private.coc_con('40000000-0000-0000-0000-000000000002')$$);
select t.as_admin();

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
