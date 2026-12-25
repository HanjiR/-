-- HH86 Food — Hoàn tiền cho khách (chủ duyệt 07/12/2026).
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

-- Hàm thử ----------------------------------------------------------------------------------------------------------
create function t.deliver1(oid uuid, cid uuid, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.deliver1(uuid, uuid, numeric, bigint) to authenticated;
create function t.out(oid uuid) returns numeric language sql as $$ select total_outstanding from public.receivable_balances where order_id = oid and voided_at is null $$;
create function t.credit(cid uuid) returns bigint language sql as $$ select coalesce((select credit from public.customer_credits where customer_id = cid), 0) $$;
create function t.rpend(cid uuid) returns bigint language sql as $$ select coalesce((select refund_pending from public.customer_credits where customer_id = cid), 0) $$;
create function t.held(pid uuid) returns bigint language sql as $$ select coalesce((select held from public.deposits_held where payment_id = pid), 0) $$;
create function t.rf(rid uuid) returns public.refunds language sql as $$ select * from public.refunds where id = rid $$;
create function t.ws() returns date language sql as $$ select (private.vn_today() - (extract(isodow from private.vn_today())::int - 1)) $$;
grant execute on function t.ws() to authenticated;

\set A1 '''10000000-0000-0000-0000-0000000000a1'''
\set B1 '''10000000-0000-0000-0000-0000000000b1'''

-- A. Bảng, thiết lập -------------------------------------------------------------------------------------------------
select t.ok('01 Có bảng "Hoàn tiền cho khách", bật phân quyền theo dòng; Cài đặt có ô ngưỡng (đang trống)', (
  select relrowsecurity from pg_class where oid = 'public.refunds'::regclass)
  and (select refund_approval_threshold is null from public.settings where id = 1));
-- Ngưỡng có sẵn trên bản chạy thử (nếu chủ đã đặt) được bỏ trống trong giao dịch thử này; ROLLBACK ở cuối trả lại như cũ.
select t.as_admin();
update public.settings set refund_approval_threshold = null where id = 1;

select t.as_user(:O);
select t.runs('02 Đơn H1 (A1): 1 kg × 500.000 đã giao; khách trả 800.000 tiền mặt', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000201'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 500000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 800000, 'cash', current_date, 'confirmed');
$q$);
select t.ok('03 Khách A1 có 300.000 tiền trả trước, đơn hết nợ', t.credit(:A1) = 300000 and t.out('20000000-0000-0000-0000-000000000201') = 0);

-- B. Ai được hoàn --------------------------------------------------------------------------------------------------
select t.as_user(:A);
select t.blocked('04 Bán hàng không ghi được hoàn tiền (cả khách mình phụ trách)', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', 'thử', 'approved') $q$);
select t.as_user(:M);
select t.blocked('05 Marketing không ghi được hoàn tiền', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', 'thử', 'approved') $q$);
select t.as_user(null);
select t.blocked('06 Người chưa đăng nhập không ghi được', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', 'thử', 'approved') $q$);

-- C. Chủ hoàn: có hiệu lực ngay ------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('07 Chủ hoàn 100.000 chuyển khoản từ tiền trả trước, có ghi chú số tài khoản (giả)', $q$
  insert into public.refunds (id, customer_id, kind, amount, method, reason, note, status) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 'credit', 100000, 'transfer', '  Khách xin lại tiền dư (giả)  ', ' TK 0000 0000 (giả) ', 'approved') $q$);
select t.as_admin();
select t.ok('08 Có hiệu lực ngay: ghi người duyệt, giờ, ngày hoàn theo giờ Việt Nam; lý do và ghi chú đã cắt khoảng trắng', (
  select status = 'approved' and decided_by = '00000000-0000-0000-0000-00000000000a' and decided_at is not null
     and refunded_on = private.vn_today() and created_by = '00000000-0000-0000-0000-00000000000a'
     and reason = 'Khách xin lại tiền dư (giả)' and note = 'TK 0000 0000 (giả)'
    from public.refunds where id = '30000000-0000-0000-0000-000000000001'));
select t.ok('09 Tiền trả trước còn 200.000', t.credit(:A1) = 200000);
select t.as_user(:O);
select t.blocked_with('10 Không có lý do: bị chặn', 'HH86_REFUND_REASON_REQUIRED', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', '   ', 'approved') $q$);
select t.blocked_with('11 Hoàn quá số đang có (250.000 > 200.000): bị chặn', 'HH86_REFUND_EXCEEDS', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 250000, 'cash', 'thử', 'approved') $q$);
select t.blocked('12 Số tiền 0 hoặc âm: bị chặn', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 0, 'cash', 'thử', 'approved') $q$);
select t.blocked('13 Cách trả lạ (không phải tiền mặt / chuyển khoản): bị chặn', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 1000, 'card', 'thử', 'approved') $q$);

-- D. Kế toán: ngưỡng chưa đặt thì luôn chờ duyệt -------------------------------------------------------------------
select t.as_user(:K);
select t.runs('14 Kế toán hoàn 50.000 tiền mặt khi chủ chưa đặt ngưỡng', $q$
  insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000a1', 'credit', 50000, 'cash', 'Khách xin lại (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('15 Ngưỡng trống: lần hoàn của kế toán thành chờ chủ duyệt, chưa có ngày hoàn', (
  select status = 'pending' and decided_by is null and refunded_on is null from public.refunds where id = '30000000-0000-0000-0000-000000000002'));
select t.ok('16 Phần đang chờ được giữ lại: tiền trả trước còn 150.000, đang chờ hoàn 50.000', t.credit(:A1) = 150000 and t.rpend(:A1) = 50000);
select t.as_user(:K);
select t.blocked_with('17 Hoàn 160.000 (còn 150.000 sau khi giữ phần đang chờ): bị chặn', 'HH86_REFUND_EXCEEDS', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000a1', 'credit', 160000, 'cash', 'thử', 'approved') $q$);
select t.blocked('18 Kế toán không duyệt được lần hoàn đang chờ', $q$
  update public.refunds set status = 'approved' where id = '30000000-0000-0000-0000-000000000002' $q$);
select t.blocked('19 Kế toán không đặt được ngưỡng', $q$ update public.settings set refund_approval_threshold = 999999999 where id = 1 $q$);

-- E. Ngưỡng ---------------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.blocked('20 Ngưỡng âm: bị chặn', $q$ update public.settings set refund_approval_threshold = -1 where id = 1 $q$);
select t.runs('21 Chủ đặt ngưỡng 80.000', $q$ update public.settings set refund_approval_threshold = 80000 where id = 1 $q$);
select t.as_user(:K);
select t.runs('22 Kế toán hoàn đúng bằng ngưỡng (80.000, chuyển khoản)', $q$
  insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000a1', 'credit', 80000, 'transfer', 'Khách xin lại (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('23 Bằng ngưỡng: có hiệu lực ngay; tiền trả trước còn 70.000', (
  select status = 'approved' and decided_by = '00000000-0000-0000-0000-00000000000b' and refunded_on is not null
    from public.refunds where id = '30000000-0000-0000-0000-000000000003') and t.credit(:A1) = 70000);
select t.as_user(:O);
select t.runs('24 Chủ hạ ngưỡng còn 50.000', $q$ update public.settings set refund_approval_threshold = 50000 where id = 1 $q$);
select t.as_user(:K);
select t.runs('25 Kế toán hoàn 60.000 (trên ngưỡng)', $q$
  insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-0000000000a1', 'credit', 60000, 'cash', 'Khách xin lại (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('26 Trên ngưỡng: chờ chủ duyệt; tiền trả trước còn 10.000, đang chờ 110.000', (
  select status = 'pending' from public.refunds where id = '30000000-0000-0000-0000-000000000004')
  and t.credit(:A1) = 10000 and t.rpend(:A1) = 110000);

-- F. Chủ duyệt, từ chối ----------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('27 Chủ duyệt lần hoàn 50.000 của kế toán', $q$
  update public.refunds set status = 'approved' where id = '30000000-0000-0000-0000-000000000002' $q$);
select t.as_admin();
select t.ok('28 Đã duyệt: ghi chủ là người duyệt, ngày hoàn là hôm nay; người làm vẫn là kế toán; tiền trả trước không đổi (đã giữ từ trước)', (
  select status = 'approved' and decided_by = '00000000-0000-0000-0000-00000000000a' and refunded_on = private.vn_today()
     and created_by = '00000000-0000-0000-0000-00000000000b'
    from public.refunds where id = '30000000-0000-0000-0000-000000000002') and t.credit(:A1) = 10000 and t.rpend(:A1) = 60000);
select t.as_user(:O);
select t.runs('29 Đơn H2 (A1): 1 kg × 40.000 đã giao trong lúc còn 60.000 chờ hoàn', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000202'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 40000) $q$);
select t.as_admin();
select t.ok('30 Tiền trả trước chỉ trừ phần còn trống (10.000) vào H2; phần chờ hoàn được giữ: H2 còn nợ 30.000', (
  t.out('20000000-0000-0000-0000-000000000202') = 30000 and t.credit(:A1) = 0 and t.rpend(:A1) = 60000));
select t.as_user(:O);
select t.runs('31 Chủ từ chối lần hoàn 60.000, có ghi chú', $q$
  update public.refunds set status = 'rejected', decision_note = ' Khách đổi ý, trừ vào nợ (giả) ' where id = '30000000-0000-0000-0000-000000000004' $q$);
select t.as_admin();
select t.ok('32 Từ chối: không có ngày hoàn; tiền giữ lại tự trừ vào nợ H2 (hết nợ), còn 30.000 trả trước', (
  select status = 'rejected' and refunded_on is null and decided_by = '00000000-0000-0000-0000-00000000000a'
     and decision_note = 'Khách đổi ý, trừ vào nợ (giả)'
    from public.refunds where id = '30000000-0000-0000-0000-000000000004')
  and t.out('20000000-0000-0000-0000-000000000202') = 0 and t.credit(:A1) = 30000 and t.rpend(:A1) = 0);
select t.as_user(:O);
select t.blocked_with('33 Đã quyết thì không đổi lại được (chủ)', 'HH86_REFUND_LOCKED', $q$
  update public.refunds set status = 'approved' where id = '30000000-0000-0000-0000-000000000004' $q$);
select t.blocked_with('34 Không sửa được số tiền lần đã hoàn', 'HH86_REFUND_LOCKED', $q$
  update public.refunds set amount = 1 where id = '30000000-0000-0000-0000-000000000001' $q$);
select t.runs('35 Chủ tự gửi một lần hoàn 10.000 ở trạng thái chờ', $q$
  insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-0000000000a1', 'credit', 10000, 'cash', 'Chờ hỏi lại khách (giả)', 'pending') $q$);
select t.blocked_with('36 Lần đang chờ cũng không sửa được số tiền, lý do', 'HH86_REFUND_LOCKED', $q$
  update public.refunds set amount = 5000, reason = 'khác' where id = '30000000-0000-0000-0000-000000000005' $q$);
select t.blocked_with('37 Không đổi được lần đang chờ về chờ (không quyết gì)', 'HH86_REFUND_LOCKED', $q$
  update public.refunds set status = 'pending', decision_note = 'x' where id = '30000000-0000-0000-0000-000000000005' $q$);
select t.blocked('38 Không xóa được lần hoàn', $q$ delete from public.refunds $q$);
select t.as_admin();
select t.blocked_with('39 Quyền hệ thống cũng không xóa được', 'HH86_NO_DELETE', $q$ delete from public.refunds $q$);

-- G. Tiền mới vào trong lúc còn lần chờ hoàn -------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('40 Đơn H3 (A1): 1 kg × 50.000 đã giao; sau đó khách trả 20.000', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000203'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 50000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000a1', 20000, 'cash', current_date, 'confirmed');
$q$);
select t.as_admin();
select t.ok('41 H3: trừ 20.000 trả trước còn trống + 20.000 vừa trả, còn nợ 10.000; 10.000 chờ hoàn vẫn giữ', (
  t.out('20000000-0000-0000-0000-000000000203') = 10000 and t.credit(:A1) = 0 and t.rpend(:A1) = 10000
  and private.credit_free('10000000-0000-0000-0000-0000000000a1') = 0));
select t.ok('42 Cộng lại khớp: tiền khách trả = phần trừ vào nợ + đã hoàn + đang chờ hoàn', (
  select (select sum(amount) from public.payments where customer_id = '10000000-0000-0000-0000-0000000000a1' and not is_deposit and status = 'confirmed')
       = (select sum(pa.goods_part + pa.surcharge_part) from public.payment_allocations pa join public.payments p on p.id = pa.payment_id
           where p.customer_id = '10000000-0000-0000-0000-0000000000a1' and not p.is_deposit)
       + (select sum(amount) from public.refunds where customer_id = '10000000-0000-0000-0000-0000000000a1' and kind = 'credit' and status in ('approved', 'pending'))));
select t.blocked_with('43 Không gắn tay được phần tiền đang chờ hoàn vào nợ', 'HH86_OVER_ALLOCATED', $q$
  insert into public.payment_allocations (payment_id, receivable_id, goods_part, surcharge_part)
  select p.id, r.id, 5000, 0 from public.payments p, public.receivables r
   where p.customer_id = '10000000-0000-0000-0000-0000000000a1' and p.amount = 800000
     and r.order_id = '20000000-0000-0000-0000-000000000203' $q$);

-- H. Hoàn tiền cọc: kế toán luôn chờ chủ duyệt ----------------------------------------------------------------------
select t.as_user(:O);
select t.runs('44 Chủ ghi khoản cọc 400.000 (A1), đã xác nhận', $q$
  insert into public.payments (id, customer_id, amount, method, paid_on, status, is_deposit) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 400000, 'transfer', current_date, 'confirmed', true) $q$);
select t.as_user(:K);
select t.runs('45 Kế toán hoàn cọc 50.000 (bằng ngưỡng 50.000), chuyển khoản', $q$
  insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values
  ('30000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000001', 50000, 'transfer', 'Khách hủy tiệc (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('46 Hoàn cọc của kế toán luôn chờ chủ duyệt (dù dưới ngưỡng); cọc còn giữ 350.000, đang chờ hoàn 50.000', (
  select status = 'pending' from public.refunds where id = '30000000-0000-0000-0000-000000000006')
  and t.held('40000000-0000-0000-0000-000000000001') = 350000
  and (select refund_pending = 50000 and refunded = 0 from public.deposits_held where payment_id = '40000000-0000-0000-0000-000000000001'));
select t.as_user(:O);
select t.blocked_with('47 Trừ cọc 360.000 vào nợ (còn trống 350.000): bị chặn', 'HH86_DEPOSIT_EXCEEDS', $q$
  insert into public.deposit_uses (payment_id, amount, status) values ('40000000-0000-0000-0000-000000000001', 360000, 'approved') $q$);
select t.runs('48 Chủ hoàn cọc 100.000 tiền mặt', $q$
  insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values
  ('30000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000001', 100000, 'cash', 'Trả bớt cọc (giả)', 'approved') $q$);
select t.runs('49 Chủ duyệt lần hoàn cọc 50.000 của kế toán', $q$
  update public.refunds set status = 'approved' where id = '30000000-0000-0000-0000-000000000006' $q$);
select t.as_admin();
select t.ok('50 Cọc còn giữ 250.000, đã hoàn 150.000', (
  select held = 250000 and refunded = 150000 and refund_pending = 0 from public.deposits_held where payment_id = '40000000-0000-0000-0000-000000000001'));
select t.as_user(:O);
select t.blocked_with('51 Hoàn cọc 260.000 (còn 250.000): bị chặn', 'HH86_REFUND_EXCEEDS', $q$
  insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status) values
  ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000001', 260000, 'cash', 'thử', 'approved') $q$);
select t.runs('52 Trừ cọc 10.000 vào nợ H3 vẫn dùng được', $q$
  insert into public.deposit_uses (payment_id, amount, status) values ('40000000-0000-0000-0000-000000000001', 10000, 'approved') $q$);
select t.as_admin();
select t.ok('53 H3 hết nợ, cọc còn 240.000', t.out('20000000-0000-0000-0000-000000000203') = 0 and t.held('40000000-0000-0000-0000-000000000001') = 240000);
select t.as_user(:O);
select t.blocked_with('54 Hoàn cọc từ khoản thu thường: bị chặn', 'HH86_NOT_DEPOSIT', $q$
  insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status)
  select '10000000-0000-0000-0000-0000000000a1', 'deposit', id, 1000, 'cash', 'thử', 'approved' from public.payments
   where customer_id = '10000000-0000-0000-0000-0000000000a1' and amount = 800000 $q$);
select t.blocked('55 Hoàn từ tiền trả trước mà gắn khoản thu: bị chặn', $q$
  insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status) values
  ('10000000-0000-0000-0000-0000000000a1', 'credit', '40000000-0000-0000-0000-000000000001', 1000, 'cash', 'thử', 'approved') $q$);
select t.blocked('56 Hoàn cọc mà không chọn khoản cọc: bị chặn', $q$
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values
  ('10000000-0000-0000-0000-0000000000a1', 'deposit', 1000, 'cash', 'thử', 'approved') $q$);
select t.runs('57 Ghi khoản cọc chờ xác nhận (A1)', $q$
  insert into public.payments (id, customer_id, amount, method, paid_on, status, is_deposit) values
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000a1', 100000, 'cash', current_date, 'pending', true) $q$);
select t.blocked_with('58 Hoàn cọc chưa xác nhận: bị chặn', 'HH86_DEPOSIT_NOT_CONFIRMED', $q$
  insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status) values
  ('10000000-0000-0000-0000-0000000000a1', 'deposit', '40000000-0000-0000-0000-000000000002', 1000, 'cash', 'thử', 'approved') $q$);
select t.runs('59 Hoàn cọc ghi nhầm khách B1: máy chủ lấy đúng khách của khoản cọc (A1)', $q$
  insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values
  ('30000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-0000000000b1', 'deposit', '40000000-0000-0000-0000-000000000001', 1000, 'cash', 'Thử khách (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('60 Lần hoàn cọc đó thuộc khách A1', (select customer_id = '10000000-0000-0000-0000-0000000000a1' from public.refunds where id = '30000000-0000-0000-0000-000000000008'));

-- I. Ai thấy ---------------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('61 Khách B1: khách trả 100.000 khi không nợ; chủ hoàn 30.000 chuyển khoản', $q$
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000b1', 100000, 'transfer', current_date, 'confirmed');
  insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('10000000-0000-0000-0000-0000000000b1', 'credit', 30000, 'transfer', 'Khách xin lại (giả)', 'approved');
$q$);
select t.as_user(:A);
select t.ok('62 Bán hàng A thấy lần hoàn của khách mình (A1), không thấy của B1', (
  select count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000a1') >= 7
     and count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000b1') = 0 from public.refunds));
select t.as_user(:BB);
select t.ok('63 Bán hàng B thấy của B1, không thấy của A1', (
  select count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000b1') = 1
     and count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000a1') = 0 from public.refunds));
select t.as_user(:K);
select t.ok('64 Kế toán thấy tất cả', (select count(distinct customer_id) = 2 from public.refunds
  where customer_id in ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000b1')));
select t.as_user(null);
select t.blocked('65 Người chưa đăng nhập không thấy gì', $q$ select * from public.refunds $q$);

-- J. Đối chiếu tiền tuần: tiền hoàn là tiền ra --------------------------------------------------------------------
select t.as_user(:K);
select t.ok('66 Tiền tuần này: tiền hoàn chuyển khoản và tiền mặt bằng tổng các lần hoàn có hiệu lực trong tuần (không tính lần chờ, lần bị từ chối)', (
  select w.refund_transfer = (select sum(amount) from public.refunds where status = 'approved' and method = 'transfer' and refunded_on between t.ws() and t.ws() + 6)
     and w.refund_cash = (select sum(amount) from public.refunds where status = 'approved' and method = 'cash' and refunded_on between t.ws() and t.ws() + 6)
     and w.refund_transfer >= 260000 and w.refund_cash >= 151000
    from public.hh86_tien_tuan(t.ws()) w));
-- 19/12/2026: số thực có theo app trừ cả cước gửi/hoàn (Bước 3a, 20261207120000), để mục này đúng cả khi cơ sở dữ liệu
-- đã có dòng cước gửi/hoàn trong tuần (bản chạy thử). Trước: chỉ thu trừ hoàn, trượt khi tuần có cước.
select t.runs('67 Kế toán ghi đối chiếu tuần này đúng bằng số theo app (thu trừ hoàn, trừ cước gửi/hoàn), không cần ghi chú', $q$
  insert into public.cash_checks (week_start, transfer_actual, cash_actual)
  select t.ws(), w.pay_transfer + w.deposit_transfer - w.refund_transfer - w.ship_transfer,
         w.pay_cash + w.deposit_cash - w.refund_cash - w.ship_cash
    from public.hh86_tien_tuan(t.ws()) w $q$);
select t.ok('68 Dòng đối chiếu lưu cả tiền hoàn theo app', (
  select c.refund_transfer_app = w.refund_transfer and c.refund_cash_app = w.refund_cash
    from public.cash_checks c, public.hh86_tien_tuan(t.ws()) w where c.week_start = t.ws() order by c.created_at desc limit 1));
select t.blocked_with('69 Lệch mà không ghi chú: bị chặn', 'HH86_NOTE_REQUIRED', $q$
  insert into public.cash_checks (week_start, transfer_actual, cash_actual)
  select t.ws(), w.pay_transfer + w.deposit_transfer, w.pay_cash + w.deposit_cash - w.refund_cash
    from public.hh86_tien_tuan(t.ws()) w $q$);
select t.as_user(:A);
select t.blocked_with('70 Bán hàng không xem được tiền tuần', 'HH86_FIELD_NOT_ALLOWED', $q$ select * from public.hh86_tien_tuan(current_date) $q$);

-- K. Không phải chi phí, không đổi doanh thu, nhật ký, sao lưu --------------------------------------------------------
select t.as_admin();
select t.ok('71 Hoàn tiền không đổi tiền hàng của đơn H1 (500.000) và không thêm chi phí tháng', (
  select total_amount = 500000 from public.receivables where order_id = '20000000-0000-0000-0000-000000000201')
  and not exists (select 1 from public.monthly_expenses m where m.created_at = now()));
select t.ok('72 Mỗi lần hoàn và mỗi lần duyệt có nhật ký thay đổi', (
  select bool_and(exists (select 1 from public.audit_log g where g.table_name = 'refunds' and g.row_key = r.id::text))
    from public.refunds r where r.customer_id in ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000b1'))
  and (select count(*) >= 3 from public.audit_log g where g.table_name = 'refunds' and g.action = 'update'));
select t.ok('73 Đổi ngưỡng có nhật ký', exists (select 1 from public.audit_log g where g.table_name = 'settings'
  and g.new_data ->> 'refund_approval_threshold' = '50000'));
select t.ok('74 Sao lưu đủ mọi bảng, có bảng hoàn tiền', (
  select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and (public.hh86_sao_luu_xuat() -> 'tables' ->> 'refunds') is not null);
select t.ok('75 Khách không có lần hoàn nào: tiền trả trước tính như cách cũ', (
  select coalesce(bool_and(v.credit = o.credit and v.refund_pending = 0), true)
    from public.customer_credits v
    join (select py.customer_id, sum(py.amount - coalesce((select sum(pa.goods_part + pa.surcharge_part) from public.payment_allocations pa where pa.payment_id = py.id), 0))::bigint as credit
            from public.payments py where py.status = 'confirmed' and not py.is_deposit group by py.customer_id) o on o.customer_id = v.customer_id
   where not exists (select 1 from public.refunds r where r.customer_id = v.customer_id)));
select t.ok('76 Khoản cọc không có lần hoàn: cọc còn giữ tính như cách cũ', (
  select coalesce(bool_and(held = amount - used and refunded = 0 and refund_pending = 0), true)
    from public.deposits_held d where not exists (select 1 from public.refunds r where r.payment_id = d.payment_id)));

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
