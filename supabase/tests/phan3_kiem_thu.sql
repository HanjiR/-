-- HH86 Food — Phần 3: bộ kiểm thử tiền cọc và chỉ định đơn khi ghi thu.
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

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_event', 'Cỗ/tiệc', 30, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_event', :A, '0900 000 101', 'active', 0),
  ('10000000-0000-0000-0000-0000000000a2', 'KH-T02', 'Tiệc Mẫu A2', 't_event', :A, '0900 000 102', 'active', 0),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T03', 'Nhà hàng Mẫu B1', 't_event', :BB, '0900 000 103', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg');

-- 1. Ghi thu chỉ định 1 đơn (khách A1) ---------------------------------------------------------
select t.as_user(:O);
-- Từ 21/12/2026 chủ ghi nợ đầu kỳ qua hàm hh86_ghi_no_dau_ky (không thêm thẳng). Ở đây cần mã khoản cố định nên ghi bằng quyền hệ thống.
select t.as_admin();
insert into public.receivables (id, customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source, evidence_note) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 'opening', 500000, current_date - 20, current_date - 13, 'bank', 'Sao kê (giả)');
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 'confirmed', current_date);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000001', 'T-CM-1', 10, 100000, 'group');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000001';
select t.runs('01 Chủ ghi thu 300.000, chỉ định đơn mới (không phải nợ cũ nhất)',
  $$insert into public.payments (id, customer_id, order_id, amount, method, status)
    values ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-000000000001', 300000, 'cash', 'confirmed')$$);
select t.ok('02 Tiền vào đúng đơn chỉ định: đơn còn 700.000, nợ cũ vẫn 500.000',
  (select bool_and(case when order_id is null then total_outstanding = 500000 else total_outstanding = 700000 end)
     from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a1'));
select t.runs('03 Ghi thu 900.000 chỉ định đơn đó (nhiều hơn số đơn còn nợ)',
  $$insert into public.payments (customer_id, order_id, amount, method, status)
    values ('10000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-000000000001', 900000, 'transfer', 'confirmed')$$);
select t.ok('04 Phần dư 200.000 trừ tiếp nợ cũ nhất: đơn hết nợ, nợ cũ còn 300.000',
  (select bool_and(case when order_id is null then total_outstanding = 300000 else total_outstanding = 0 end)
     from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a1'));
select t.runs('05 Ghi thu 400.000 không chỉ định (tự trừ nợ cũ nhất)',
  $$insert into public.payments (customer_id, amount, method, status)
    values ('10000000-0000-0000-0000-0000000000a1', 400000, 'cash', 'confirmed')$$);
select t.ok('06 Hết nợ thì phần dư 100.000 thành tiền trả trước',
  (select coalesce(sum(total_outstanding), 0) = 0 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a1')
  and (select credit = 100000 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000a1'));

-- 2. Bán hàng ghi tiền cọc: chờ chủ hoặc kế toán xác nhận (khách A2) ---------------------------
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000a2', 'confirmed', current_date + 10),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000a2', 'confirmed', current_date);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000002', 'T-CM-1', 20, 100000, 'group'),
  ('20000000-0000-0000-0000-000000000003', 'T-CM-1', 3, 100000, 'group');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000003';

select t.as_user(:A);
select t.runs('07 Bán hàng A ghi cọc 800.000 cho đơn tiệc chưa giao (ghi là đã xác nhận)',
  $$insert into public.payments (id, customer_id, order_id, amount, method, is_deposit, status)
    values ('60000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-000000000002', 800000, 'cash', true, 'confirmed')$$);
select t.ok('08 Cọc của bán hàng luôn ở trạng thái chờ xác nhận',
  (select status = 'pending' and confirmed_by is null from public.payments where id = '60000000-0000-0000-0000-000000000011'));
select t.blocked_with('09 Không gắn cọc vào đơn đã giao', 'HH86_DEPOSIT_ORDER_CLOSED',
  $$insert into public.payments (customer_id, order_id, amount, method, is_deposit)
    values ('10000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-000000000003', 100000, 'cash', true)$$);
select t.blocked_with('10 Không trừ được cọc chưa xác nhận', 'HH86_DEPOSIT_NOT_CONFIRMED',
  $$insert into public.deposit_uses (payment_id, amount) values ('60000000-0000-0000-0000-000000000011', 100000)$$);
select t.ok('11 Cọc chưa xác nhận chưa hiện trong "cọc đang giữ"', (select count(*) = 0 from public.deposits_held));
select t.blocked('12 Bán hàng A không tự xác nhận được cọc',
  $$update public.payments set status = 'confirmed' where id = '60000000-0000-0000-0000-000000000011'$$);

select t.as_user(:K);
select t.runs('13 Kế toán xác nhận cọc',
  $$update public.payments set status = 'confirmed' where id = '60000000-0000-0000-0000-000000000011'$$);
select t.ok('14 Cọc đã xác nhận, ghi người xác nhận là kế toán',
  (select status = 'confirmed' and confirmed_by = '00000000-0000-0000-0000-00000000000b' from public.payments where id = '60000000-0000-0000-0000-000000000011'));
select t.ok('15 Cọc KHÔNG tự trừ vào nợ: đơn đã giao vẫn nợ 300.000; cọc không thành tiền trả trước',
  (select total_outstanding = 300000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000003')
  and not exists (select 1 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000a2'));
select t.ok('16 Cọc đang giữ: 800.000, gắn đơn tiệc',
  (select held = 800000 and order_id = '20000000-0000-0000-0000-000000000002' from public.deposits_held where payment_id = '60000000-0000-0000-0000-000000000011'));
select t.as_user(:O);
select t.blocked_with('17 Chủ không gắn tay được tiền cọc vào nợ (phải qua Trừ cọc vào nợ)', 'HH86_DEPOSIT_USE_REQUIRED',
  $$insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part)
    select '60000000-0000-0000-0000-000000000011', id, 100000, 0 from public.receivables where order_id = '20000000-0000-0000-0000-000000000003'$$);

-- 3. Bán hàng gửi yêu cầu trừ cọc, chờ duyệt -----------------------------------------------------
select t.as_user(:A);
select t.runs('18 Bán hàng A gửi yêu cầu trừ cọc 200.000 (ghi là đã duyệt)',
  $$insert into public.deposit_uses (id, payment_id, amount, status)
    values ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000011', 200000, 'approved')$$);
select t.ok('19 Yêu cầu của bán hàng ở trạng thái chờ duyệt; máy chủ tự điền khách và đơn gắn với cọc',
  (select status = 'pending' and decided_by is null and customer_id = '10000000-0000-0000-0000-0000000000a2'
          and order_id = '20000000-0000-0000-0000-000000000002'
     from public.deposit_uses where id = '70000000-0000-0000-0000-000000000001'));
select t.ok('20 Chưa duyệt thì nợ chưa đổi (300.000); cọc đang giữ ghi 200.000 chờ duyệt',
  (select total_outstanding = 300000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000003')
  and (select held = 800000 and pending = 200000 from public.deposits_held where payment_id = '60000000-0000-0000-0000-000000000011'));
select t.blocked('21 Bán hàng A không tự duyệt được yêu cầu của mình',
  $$update public.deposit_uses set status = 'approved' where id = '70000000-0000-0000-0000-000000000001'$$);
select t.blocked_with('22 Không xin trừ quá số cọc còn lại (800.000 - 200.000 đang chờ = 600.000)', 'HH86_DEPOSIT_EXCEEDS',
  $$insert into public.deposit_uses (payment_id, amount) values ('60000000-0000-0000-0000-000000000011', 700000)$$);
select t.blocked_with('23 Không xin trừ quá số khách đang nợ (300.000)', 'HH86_DEPOSIT_OVER_DEBT',
  $$insert into public.deposit_uses (payment_id, amount) values ('60000000-0000-0000-0000-000000000011', 400000)$$);
select t.as_user(:BB);
select t.ok('24 Bán hàng B không thấy cọc, lần trừ cọc của khách A2', (select count(*) = 0 from public.deposit_uses) and (select count(*) = 0 from public.deposits_held));
select t.blocked('25 Bán hàng B không gửi được yêu cầu trừ cọc của khách A2',
  $$insert into public.deposit_uses (payment_id, amount) values ('60000000-0000-0000-0000-000000000011', 1000)$$);
select t.as_user(:M);
select t.ok('26 Marketing không thấy lần trừ cọc nào', (select count(*) = 0 from public.deposit_uses));
select t.blocked('27 Marketing không gửi được yêu cầu trừ cọc',
  $$insert into public.deposit_uses (payment_id, amount) values ('60000000-0000-0000-0000-000000000011', 1000)$$);

select t.as_user(:K);
select t.blocked_with('28 Kế toán không sửa được số tiền của yêu cầu đang chờ', 'HH86_DEPOSIT_USE_LOCKED',
  $$update public.deposit_uses set amount = 250000 where id = '70000000-0000-0000-0000-000000000001'$$);
select t.runs('29 Kế toán duyệt yêu cầu trừ cọc 200.000',
  $$update public.deposit_uses set status = 'approved' where id = '70000000-0000-0000-0000-000000000001'$$);
select t.ok('30 Đã duyệt: nợ đơn đã giao còn 100.000; cọc đang giữ còn 600.000; ghi người duyệt là kế toán',
  (select total_outstanding = 100000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000003')
  and (select held = 600000 and pending = 0 from public.deposits_held where payment_id = '60000000-0000-0000-0000-000000000011')
  and (select decided_by = '00000000-0000-0000-0000-00000000000b' from public.deposit_uses where id = '70000000-0000-0000-0000-000000000001'));
select t.blocked_with('31 Đã duyệt thì không duyệt lại hay từ chối được', 'HH86_DEPOSIT_USE_LOCKED',
  $$update public.deposit_uses set status = 'rejected' where id = '70000000-0000-0000-0000-000000000001'$$);

-- 4. Giao đơn tiệc có cọc: không tự trừ; chủ trừ thẳng ---------------------------------------------
select t.as_user(:A);
select t.runs('32 Bán hàng A giao đơn tiệc (2.000.000)',
  $$update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000002'$$);
select t.ok('33 Giao xong cọc KHÔNG tự trừ: đơn tiệc nợ đủ 2.000.000, cọc vẫn giữ 600.000',
  (select total_outstanding = 2000000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000002')
  and (select held = 600000 from public.deposits_held where payment_id = '60000000-0000-0000-0000-000000000011'));
select t.as_user(:O);
select t.runs('34 Chủ trừ thẳng 600.000 cọc (không chọn đơn)',
  $$insert into public.deposit_uses (id, payment_id, amount, status)
    values ('70000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000011', 600000, 'approved')$$);
select t.ok('35 Chủ trừ là xong ngay, ghi người duyệt là chủ',
  (select status = 'approved' and decided_by = '00000000-0000-0000-0000-00000000000a' from public.deposit_uses where id = '70000000-0000-0000-0000-000000000002'));
select t.ok('36 Tiền trừ vào đơn gắn với cọc trước (dù đơn kia cũ hơn): đơn tiệc còn 1.400.000, đơn kia vẫn 100.000',
  (select total_outstanding = 1400000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000002')
  and (select total_outstanding = 100000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000003'));
select t.ok('37 Cọc đã trừ hết thì không còn trong "cọc đang giữ"',
  not exists (select 1 from public.deposits_held where payment_id = '60000000-0000-0000-0000-000000000011'));
select t.blocked_with('38 Hết cọc thì không trừ thêm được', 'HH86_DEPOSIT_EXCEEDS',
  $$insert into public.deposit_uses (payment_id, amount, status) values ('60000000-0000-0000-0000-000000000011', 1, 'approved')$$);
select t.blocked_with('39 Khoản trả thường không dùng làm cọc được', 'HH86_NOT_DEPOSIT',
  $$insert into public.deposit_uses (payment_id, amount, status) values ('60000000-0000-0000-0000-000000000001', 1, 'approved')$$);

-- 5. Duyệt khi nợ đã giảm; từ chối --------------------------------------------------------------
select t.runs('40 Chủ ghi cọc 500.000 (không gắn đơn), xác nhận ngay',
  $$insert into public.payments (id, customer_id, amount, method, is_deposit, status)
    values ('60000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-0000000000a2', 500000, 'transfer', true, 'confirmed')$$);
select t.as_user(:A);
select t.runs('41 Bán hàng A xin trừ 100.000 từ cọc mới',
  $$insert into public.deposit_uses (id, payment_id, amount) values ('70000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000012', 100000)$$);
select t.as_user(:O);
insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000a2', 1450000, 'cash', 'confirmed');
select t.blocked_with('42 Khách đã trả bớt còn nợ 50.000: duyệt yêu cầu 100.000 bị chặn', 'HH86_DEPOSIT_OVER_DEBT',
  $$update public.deposit_uses set status = 'approved' where id = '70000000-0000-0000-0000-000000000003'$$);
select t.runs('43 Chủ từ chối yêu cầu đó',
  $$update public.deposit_uses set status = 'rejected' where id = '70000000-0000-0000-0000-000000000003'$$);
select t.ok('44 Từ chối: dòng vẫn còn (không xóa), cọc vẫn giữ đủ 500.000, nợ vẫn 50.000',
  (select status = 'rejected' and decided_by = '00000000-0000-0000-0000-00000000000a' from public.deposit_uses where id = '70000000-0000-0000-0000-000000000003')
  and (select held = 500000 and pending = 0 from public.deposits_held where payment_id = '60000000-0000-0000-0000-000000000012')
  and (select sum(total_outstanding) = 50000 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a2'));
select t.blocked_with('45 Đã từ chối thì không duyệt lại được', 'HH86_DEPOSIT_USE_LOCKED',
  $$update public.deposit_uses set status = 'approved' where id = '70000000-0000-0000-0000-000000000003'$$);

-- 6. Khoản trả thường của bán hàng: chủ hoặc kế toán xác nhận, từ chối ---------------------------------
select t.as_user(:A);
insert into public.payments (id, customer_id, amount, method) values
  ('60000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-0000000000a2', 20000, 'cash'),
  ('60000000-0000-0000-0000-000000000022', '10000000-0000-0000-0000-0000000000a2', 30000, 'cash');
select t.ok('46 Hai khoản trả của bán hàng đang chờ, chưa trừ nợ (nợ vẫn 50.000)',
  (select bool_and(status = 'pending') from public.payments where id in ('60000000-0000-0000-0000-000000000021', '60000000-0000-0000-0000-000000000022'))
  and (select sum(total_outstanding) = 50000 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a2'));
select t.as_user(:K);
select t.runs('47 Kế toán từ chối khoản 20.000',
  $$update public.payments set status = 'rejected' where id = '60000000-0000-0000-0000-000000000021'$$);
select t.as_user(:O);
select t.runs('48 Chủ xác nhận khoản 30.000',
  $$update public.payments set status = 'confirmed' where id = '60000000-0000-0000-0000-000000000022'$$);
select t.ok('49 Chỉ khoản đã xác nhận trừ nợ: còn 20.000; khoản bị từ chối vẫn còn trong sổ',
  (select sum(total_outstanding) = 20000 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a2')
  and (select status = 'rejected' from public.payments where id = '60000000-0000-0000-0000-000000000021'));
select t.blocked_with('50 Khoản đã từ chối không xác nhận lại được', 'HH86_PAYMENT_LOCKED',
  $$update public.payments set status = 'confirmed' where id = '60000000-0000-0000-0000-000000000021'$$);

-- 7. Không xóa, có nhật ký, sao lưu đủ 19 bảng ----------------------------------------------------------
select t.as_admin();
select t.blocked('51 Không xóa được lần trừ cọc', $$delete from public.deposit_uses$$);
select t.blocked('52 Không xóa được khoản cọc', $$delete from public.payments where id = '60000000-0000-0000-0000-000000000011'$$);
select t.ok('53 Lần trừ cọc có trong nhật ký thay đổi (gửi, duyệt, từ chối)',
  (select count(*) >= 5 from public.audit_log where table_name = 'deposit_uses'));
select t.ok('54 Sao lưu có ít nhất 19 bảng (từ phần 4 là 21), có bảng lần trừ cọc',
  (select count(*) >= 19 from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and ((public.hh86_sao_luu_xuat() -> 'tables')::jsonb) ? 'deposit_uses');
select t.as_user(null);
select t.blocked('55 Chưa đăng nhập không đọc được lần trừ cọc', $$select * from public.deposit_uses$$);
select t.blocked('56 Chưa đăng nhập không đọc được cọc đang giữ', $$select * from public.deposits_held$$);

-- 8. Khách có nợ đầu kỳ: chặn lỗi cũ quay lại (thêm 05/12/2026) ------------------------------------
-- Lỗi cũ: khách có nợ đầu kỳ (không gắn đơn) thì tiền "trả cho đơn này" bị trừ vào nợ đầu kỳ trước.
-- Khách A3: nợ đầu kỳ 400.000 (30 ngày trước), đơn X đã giao 600.000, đơn tiệc Y 500.000 có cọc.
select t.as_admin();
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a3', 'KH-T04', 'Quán Mẫu A3 (nợ đầu kỳ)', 't_event', :A, '0900 000 104', 'active', 0);
create function t.bal3() returns text language sql as $$
  select 'đầu kỳ ' || coalesce(sum(total_outstanding) filter (where order_id is null), 0)
      || ' · X ' || coalesce(sum(total_outstanding) filter (where order_id = '20000000-0000-0000-0000-000000000031'), 0)
      || ' · Y ' || coalesce(sum(total_outstanding) filter (where order_id = '20000000-0000-0000-0000-000000000032'), 0)
    from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000a3'
$$;
grant execute on function t.bal3() to authenticated;
select t.as_user(:O);
-- Từ 21/12/2026 chủ ghi nợ đầu kỳ qua hàm hh86_ghi_no_dau_ky (không thêm thẳng). Ở đây cần mã khoản cố định nên ghi bằng quyền hệ thống.
select t.as_admin();
insert into public.receivables (id, customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source, evidence_note) values
  ('50000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-0000000000a3', 'opening', 400000, current_date - 30, current_date - 23, 'zalo', 'Tin nhắn Zalo (giả)');
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-0000000000a3', 'confirmed', current_date),
  ('20000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-0000000000a3', 'confirmed', current_date + 3);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000031', 'T-CM-1', 6, 100000, 'group'),
  ('20000000-0000-0000-0000-000000000032', 'T-CM-1', 5, 100000, 'group');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000031';


insert into public.payments (customer_id, order_id, amount, method, status) values
  ('10000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-000000000031', 200000, 'cash', 'confirmed');
select t.ok('57 Nợ đầu kỳ: trả 200.000 cho đơn X thì vào đơn X, KHÔNG vào nợ đầu kỳ', t.bal3() = 'đầu kỳ 400000 · X 400000 · Y 0', t.bal3());
insert into public.payments (customer_id, order_id, amount, method, status) values
  ('10000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-000000000031', 700000, 'transfer', 'confirmed');
select t.ok('58 Nợ đầu kỳ: trả dư 700.000 cho đơn X: X hết nợ, dư 300.000 trừ nợ đầu kỳ (cũ nhất)', t.bal3() = 'đầu kỳ 100000 · X 0 · Y 0', t.bal3());

insert into public.payments (id, customer_id, order_id, amount, method, is_deposit, status) values
  ('60000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-000000000032', 300000, 'cash', true, 'confirmed');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000032';
select t.ok('59 Nợ đầu kỳ: giao đơn tiệc Y có cọc, cọc không tự trừ', t.bal3() = 'đầu kỳ 100000 · X 0 · Y 500000', t.bal3());
insert into public.deposit_uses (payment_id, amount, status) values ('60000000-0000-0000-0000-000000000031', 300000, 'approved');
select t.ok('60 Nợ đầu kỳ: trừ cọc 300.000 (không chọn đơn) thì vào đơn Y gắn với cọc, KHÔNG vào nợ đầu kỳ', t.bal3() = 'đầu kỳ 100000 · X 0 · Y 200000', t.bal3());

select t.as_user(:A);
insert into public.payments (id, customer_id, order_id, amount, method) values
  ('60000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-000000000032', 150000, 'cash'),
  ('60000000-0000-0000-0000-000000000033', '10000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-000000000032', 250000, 'cash');
select t.as_user(:K);
update public.payments set status = 'rejected' where id = '60000000-0000-0000-0000-000000000032';
select t.ok('61 Nợ đầu kỳ: kế toán từ chối khoản 150.000 bán hàng ghi cho đơn Y: nợ không đổi, khoản đó vẫn còn trong sổ',
  t.bal3() = 'đầu kỳ 100000 · X 0 · Y 200000'
  and (select status = 'rejected' from public.payments where id = '60000000-0000-0000-0000-000000000032'), t.bal3());
select t.as_user(:O);
update public.payments set status = 'confirmed' where id = '60000000-0000-0000-0000-000000000033';
select t.ok('62 Nợ đầu kỳ: chủ xác nhận khoản 250.000 cho đơn Y: Y hết nợ trước, dư 50.000 trừ nợ đầu kỳ', t.bal3() = 'đầu kỳ 50000 · X 0 · Y 0', t.bal3());
insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000a3', 120000, 'cash', 'confirmed');
select t.ok('63 Nợ đầu kỳ: trả 120.000 không chọn đơn: hết nợ đầu kỳ, dư 70.000 thành tiền trả trước',
  t.bal3() = 'đầu kỳ 0 · X 0 · Y 0'
  and (select credit = 70000 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000a3'), t.bal3());

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
