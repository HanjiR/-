-- Bộ kiểm thử "Hủy việc giao nhầm" (Bước 2, 06/12/2026): đưa về chưa giao, hủy cả đơn đã giao, giao lại, quyền, tháng đã chốt.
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

\set U1 '''20000000-0000-0000-0000-000000000301'''

-- A. Chủ đưa về chưa giao (đơn chưa trả tiền) ---------------------------------------------------------------------
select t.ok('01 Có bảng "Hủy việc giao", bật phân quyền theo dòng; khoản nợ có cột "đã bỏ"', (
  select relrowsecurity from pg_class where oid = 'public.delivery_reversals'::regclass)
  and exists (select 1 from information_schema.columns where table_name = 'receivables' and column_name = 'voided_at'));
select t.as_user(:O);
select t.runs('02 Chủ giao đơn U1 (khách A1, 2 kg × 280.000)', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000301'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 280000) $q$);
select t.blocked_with('03 Không có lý do: bị chặn', 'HH86_REVERSAL_REASON_REQUIRED', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000301', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', '   ', 'approved') $q$);
select t.runs('04 Chủ bấm "Đưa về chưa giao", lý do "Bấm nhầm, hàng chưa đi": có hiệu lực ngay', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000301', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Bấm nhầm, hàng chưa đi', 'approved') $q$);
select t.as_admin();
select t.ok('05 Đơn về "Đã xác nhận" (chưa giao), giờ và người giao trống, dòng đơn về chưa giao', (
  select o.status = 'confirmed' and o.delivered_at is null and o.delivered_by is null from public.orders o where o.id = :U1)
  and (select bool_and(delivery_status = 'pending' and qty_delivered = 0) from public.order_lines where order_id = :U1));
select t.ok('06 Khoản nợ không bị xóa: vẫn 1 dòng, đánh dấu đã bỏ (người bỏ = chủ, theo yêu cầu này); công nợ của khách = 0', (
  select count(*) = 1 and bool_and(voided_at is not null and voided_by = :O and voided_reversal_id = (t.rv(:U1)).id)
    from public.receivables where order_id = :U1)
  and private.customer_debt('10000000-0000-0000-0000-0000000000a1') = 0
  and (select total_outstanding = 0 and goods_due = 0 from public.receivable_balances where order_id = :U1));
select t.ok('07 Yêu cầu lưu: loại undo_delivery, đã duyệt, người gửi = người duyệt = chủ, giờ; ảnh chụp lần giao cũ (giờ, người, ngày, 560.000)', (
  select kind = 'undo_delivery' and status = 'approved' and created_by = :O and decided_by = :O and decided_at is not null
     and old_delivered_at is not null and old_delivered_by = :O and old_delivery_on = (now() at time zone 'Asia/Ho_Chi_Minh')::date and old_amount = 560000
     and receivable_id is not null and not month_closed
    from t.rv(:U1)));
select t.as_user(:O);
select t.blocked_with('08 Không sửa được yêu cầu đã duyệt', 'HH86_REVERSAL_LOCKED', $q$
  update public.delivery_reversals set reason = 'Sửa' where order_id = '20000000-0000-0000-0000-000000000301' $q$);
select t.blocked('09 Không xóa được yêu cầu', $q$ delete from public.delivery_reversals where order_id = '20000000-0000-0000-0000-000000000301' $q$);
select t.runs('10 Chủ giao đơn U9 (để thử chặn sửa tay)', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000309'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 100000) $q$);
select t.blocked_with('11 Chủ không tự sửa tay đơn đã giao về chưa giao (phải qua yêu cầu)', 'HH86_ORDER_LOCKED', $q$
  update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000309' $q$);
select t.blocked_with('12 Chủ không tự đánh dấu khoản nợ đã bỏ', 'HH86_FIELD_NOT_ALLOWED', $q$
  update public.receivables set voided_at = now() where order_id = '20000000-0000-0000-0000-000000000309' $q$);
select t.as_admin();
select t.blocked_with('13 Quyền hệ thống ngoài yêu cầu cũng không đổi được đơn đã giao', 'HH86_ORDER_LOCKED', $q$
  update public.orders set status = 'cancelled', cancel_reason = 'x' where id = '20000000-0000-0000-0000-000000000309' $q$);

-- B. Giao lại ------------------------------------------------------------------------------------------------------
select t.as_user(:A);
select t.blocked_with('14 Bán hàng không đổi được ngày giao của đơn giao lại', 'HH86_FIELD_NOT_ALLOWED', $q$
  update public.orders set delivery_on = current_date - 3 where id = '20000000-0000-0000-0000-000000000301' $q$);
select t.as_user(:O);
select t.blocked_with('15 Chủ sửa ngày giao lại không có lý do: bị chặn', 'HH86_REDELIVERY_REASON_REQUIRED', $q$
  update public.orders set delivery_on = current_date - 3 where id = '20000000-0000-0000-0000-000000000301' $q$);
select t.as_user(:A);
select t.runs('16 Bán hàng bấm giao lại U1 (app gửi kèm một ngày khác)', $q$
  update public.orders set status = 'delivered', delivery_on = '2025-01-01' where id = '20000000-0000-0000-0000-000000000301' $q$);
select t.as_admin();
select t.ok('17 Ngày giao = ngày thật bấm giao lại (giờ Việt Nam); giờ giao mới, người giao = bán hàng', (
  select delivery_on = t.vn_today() and delivered_at > now() - interval '1 minute' and delivered_by = :A from public.orders where id = :U1));
select t.ok('18 Lần giao lại tạo khoản nợ mới 560.000 (phát sinh hôm nay, hạn +7 ngày); khoản nợ cũ vẫn giữ, đã bỏ', (
  select count(*) = 2 and count(*) filter (where voided_at is null and arisen_on = t.vn_today() and due_on = t.vn_today() + 7) = 1
    from public.receivables where order_id = :U1) and t.out(:U1) = 560000
  and private.customer_debt('10000000-0000-0000-0000-0000000000a1') = 560000 + 100000);

select t.as_user(:O);
select t.runs('19 Đơn U2: giao, đưa về chưa giao, chủ sửa ngày giao lại = hôm kia, có lý do', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000302'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 200000);
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000302', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Nhầm đơn', 'approved');
  update public.orders set delivery_on = current_date - 2, delivery_date_reason = 'Xe đi từ hôm kia, quên bấm (giả)'
   where id = '20000000-0000-0000-0000-000000000302';
  update public.orders set status = 'delivered', delivery_on = current_date where id = '20000000-0000-0000-0000-000000000302';
$q$);
select t.as_admin();
select t.ok('20 Giao lại giữ ngày chủ đã sửa (không lấy ngày app gửi), lý do còn lưu; khoản nợ mới phát sinh ngày đó', (
  select delivery_on = current_date - 2 and delivery_date_reason like 'Xe đi%' from public.orders where id = '20000000-0000-0000-0000-000000000302')
  and exists (select 1 from public.receivables where order_id = '20000000-0000-0000-0000-000000000302' and voided_at is null and arisen_on = current_date - 2));
select t.ok('21 Nhật ký thay đổi ghi lại việc chủ sửa ngày giao lại kèm lý do', exists (
  select 1 from public.audit_log g where g.table_name = 'orders' and g.row_key = '20000000-0000-0000-0000-000000000302'
     and g.new_data ->> 'delivery_date_reason' like 'Xe đi%' and g.old_data ->> 'delivery_date_reason' is null and g.actor = :O));
select t.as_user(:O);
select t.runs('22a Chủ tạo đơn U4 chỉ xác nhận', $q$ select t.mk('20000000-0000-0000-0000-000000000304'::uuid, '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 100000) $q$);
select t.blocked_with('22 Đơn chưa từng hủy việc giao: không ghi được lý do sửa ngày giao lại', 'HH86_FIELD_NOT_ALLOWED', $q$
  update public.orders set delivery_date_reason = 'x' where id = '20000000-0000-0000-0000-000000000304' $q$);

-- Hạn trả hàng 30 ngày tính từ lần giao sau cùng.
select t.runs('23 Đơn U3 giao, giả lập lần giao cách đây 40 ngày', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000303'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 200000, current_date - 40) $q$);
select t.as_admin();
set session_replication_role = replica;
update public.orders set delivered_at = now() - interval '40 days' where id = '20000000-0000-0000-0000-000000000303';
set session_replication_role = origin;
select t.ok('24 Trước khi giao lại: trả hàng đã quá hạn 30 ngày', private.adjustment_is_late(t.line1('20000000-0000-0000-0000-000000000303')));
select t.as_user(:O);
select t.runs('25 Đưa U3 về chưa giao rồi giao lại hôm nay', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000303', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Giao lại', 'approved');
  update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000303';
$q$);
select t.as_admin();
select t.ok('26 Sau khi giao lại: hạn trả hàng tính lại từ lần giao sau cùng (chưa quá hạn), ngày giao = hôm nay', not private.adjustment_is_late(t.line1('20000000-0000-0000-0000-000000000303'))
  and (select delivery_on = t.vn_today() from public.orders where id = '20000000-0000-0000-0000-000000000303'));

-- C. Hủy cả đơn đã giao, khách đã trả đủ -----------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('27 Khách B1: đơn C1 1 kg × 300.000 đã giao, khách trả đủ (tiền mặt)', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000401'::uuid, '10000000-0000-0000-0000-0000000000b1', 1, 300000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000b1', 300000, 'cash', current_date, 'confirmed');
$q$);
select t.runs('28 Chủ bấm "Hủy cả đơn", lý do "Ghi nhầm khách"', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000401', '10000000-0000-0000-0000-0000000000b1', 'cancel_order', 'Ghi nhầm khách', 'approved') $q$);
select t.as_admin();
select t.ok('29 Đơn thành "Đã hủy", lý do hủy = lý do yêu cầu; giờ giao cũ vẫn giữ; khoản nợ đã bỏ', (
  select status = 'cancelled' and cancel_reason = 'Ghi nhầm khách' and delivered_at is not null from public.orders where id = '20000000-0000-0000-0000-000000000401')
  and exists (select 1 from public.receivables where order_id = '20000000-0000-0000-0000-000000000401' and voided_at is not null));
select t.ok('30 Tiền khách đã trả 300.000 thành tiền trả trước (cách Bước 1): lưu vết nguồn "cancel", gắn yêu cầu, lý do có số đơn', (
  select count(*) = 1 and bool_and(goods_part + surcharge_part = 300000 and not to_deposit and source = 'cancel'
         and reversal_id = (t.rv('20000000-0000-0000-0000-000000000401')).id and reason like 'Đơn #%: Ghi nhầm khách')
    from public.credit_releases where order_id = '20000000-0000-0000-0000-000000000401')
  and t.credit('10000000-0000-0000-0000-0000000000b1') = 300000);
select t.ok('31 Khoản trả gốc và dòng trừ cũ giữ nguyên, thêm dòng hoàn ngược −300.000', (
  select count(*) filter (where release_id is null and goods_part = 300000) = 1 and count(*) filter (where release_id is not null and goods_part = -300000) = 1
    from public.payment_allocations pa join public.receivables r on r.id = pa.receivable_id where r.order_id = '20000000-0000-0000-0000-000000000401'));
select t.ok('32 Lãi theo tháng (máy chủ) chỉ tính đơn đang ở trạng thái đã giao: không còn đơn đã hủy C1', (
  select (private.month_figures(current_date) ->> 'orders_count')::int =
      (select count(*) from public.orders where status = 'delivered' and private.order_month(delivered_at, delivery_on) = date_trunc('month', current_date)::date))
  and not exists (select 1 from public.orders where id = '20000000-0000-0000-0000-000000000401' and status = 'delivered'));

-- D. Hủy cả đơn trả bằng cọc: cọc quay về cọc đang giữ ---------------------------------------------------------------
select t.as_user(:O);
select t.runs('33 Khách A1 (đang có nợ khác): cọc 300.000 cho đơn C2 (1 kg × 250.000); giao; trừ cọc 250.000', $q$
  insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-000000000402', '10000000-0000-0000-0000-0000000000a1', 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-000000000402', 'T-CM-1', 1, 250000, 'manual');
  update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000402';
  insert into public.payments (id, customer_id, amount, method, paid_on, status, is_deposit, order_id) values
    ('40000000-0000-0000-0000-000000000e01', '10000000-0000-0000-0000-0000000000a1', 300000, 'cash', current_date, 'confirmed', true, '20000000-0000-0000-0000-000000000402');
  update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000402';
  insert into public.deposit_uses (customer_id, payment_id, order_id, amount, status)
    values ('10000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-000000000e01', '20000000-0000-0000-0000-000000000402', 250000, 'approved');
$q$);
select t.runs('34 Chủ hủy cả đơn C2', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000402', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Khách không nhận', 'approved') $q$);
select t.as_admin();
select t.ok('35 Cọc 250.000 quay về cọc đang giữ (còn giữ 300.000), không thành trả trước', (
  select held from public.deposits_held where payment_id = '40000000-0000-0000-0000-000000000e01') = 300000
  and (select bool_and(to_deposit) from public.credit_releases where order_id = '20000000-0000-0000-0000-000000000402')
  and t.credit('10000000-0000-0000-0000-0000000000a1') = 0);

-- E. Bán hàng gửi yêu cầu, chủ duyệt hoặc từ chối; kế toán chỉ xem ---------------------------------------------------
select t.as_user(:A);
select t.runs('36 Bán hàng A giao đơn S1 (khách A1, 1 kg × 150.000) rồi gửi yêu cầu "Đưa về chưa giao" (gửi kèm trạng thái đã duyệt)', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000501'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 150000);
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000501', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Bấm nhầm (giả)', 'approved');
$q$);
select t.as_admin();
select t.ok('37 Yêu cầu của bán hàng nằm chờ duyệt; đơn vẫn đã giao, nợ vẫn 150.000', (
  select status = 'pending' and decided_by is null and created_by = :A from t.rv('20000000-0000-0000-0000-000000000501'))
  and t.st('20000000-0000-0000-0000-000000000501') = 'delivered' and t.out('20000000-0000-0000-0000-000000000501') = 150000);
select t.as_user(:A);
select t.blocked_with('38 Đã có yêu cầu đang chờ: không gửi thêm', 'HH86_REVERSAL_PENDING_EXISTS', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason)
  values ('20000000-0000-0000-0000-000000000501', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Lần hai') $q$);
select t.blocked('39 Bán hàng A không tự duyệt yêu cầu của mình', $q$
  update public.delivery_reversals set status = 'approved' where order_id = '20000000-0000-0000-0000-000000000501' $q$);
select t.blocked('40 Bán hàng A không gửi yêu cầu cho khách của người khác', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason)
  values ('20000000-0000-0000-0000-000000000401', '10000000-0000-0000-0000-0000000000b1', 'cancel_order', 'Thử') $q$);
select t.as_user(:K);
select t.ok('41 Kế toán xem được yêu cầu', exists (select 1 from public.delivery_reversals where order_id = '20000000-0000-0000-0000-000000000501'));
select t.blocked('42 Kế toán không gửi được yêu cầu', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason)
  values ('20000000-0000-0000-0000-000000000309', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Thử') $q$);
select t.blocked('43 Kế toán không duyệt được yêu cầu', $q$
  update public.delivery_reversals set status = 'approved' where order_id = '20000000-0000-0000-0000-000000000501' $q$);
select t.as_user(:BB);
select t.ok('44 Bán hàng B không thấy yêu cầu của khách người khác', not exists (select 1 from public.delivery_reversals where customer_id = '10000000-0000-0000-0000-0000000000a1'));
select t.as_user(:M);
select t.ok('45 Marketing không thấy yêu cầu nào', not exists (select 1 from public.delivery_reversals));
select t.blocked('46 Marketing không gửi được yêu cầu', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason)
  values ('20000000-0000-0000-0000-000000000309', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Thử') $q$);
select t.as_user(:O);
select t.runs('47 Chủ từ chối, ghi chú "Hàng đã đi thật"', $q$
  update public.delivery_reversals set status = 'rejected', decision_note = 'Hàng đã đi thật' where order_id = '20000000-0000-0000-0000-000000000501' $q$);
select t.as_admin();
select t.ok('48 Từ chối: ghi người duyệt, giờ, ghi chú; đơn vẫn đã giao, nợ không đổi, khoản nợ không bị bỏ', (
  select status = 'rejected' and decided_by = :O and decided_at is not null and decision_note = 'Hàng đã đi thật' and receivable_id is null
    from t.rv('20000000-0000-0000-0000-000000000501'))
  and t.st('20000000-0000-0000-0000-000000000501') = 'delivered' and t.out('20000000-0000-0000-0000-000000000501') = 150000);
select t.as_user(:O);
select t.blocked_with('49 Yêu cầu đã từ chối không duyệt lại được', 'HH86_REVERSAL_LOCKED', $q$
  update public.delivery_reversals set status = 'approved' where order_id = '20000000-0000-0000-0000-000000000501' $q$);
select t.as_user(:A);
select t.runs('50 Bán hàng gửi yêu cầu mới "Hủy cả đơn"', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason)
  values ('20000000-0000-0000-0000-000000000501', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Khách đổi ý (giả)') $q$);
select t.as_user(:O);
select t.runs('51 Chủ duyệt', $q$
  update public.delivery_reversals set status = 'approved' where order_id = '20000000-0000-0000-0000-000000000501' and status = 'pending' $q$);
select t.as_admin();
select t.ok('52 Duyệt xong: đơn đã hủy, công nợ đơn = 0; người gửi = bán hàng, người duyệt = chủ', t.st('20000000-0000-0000-0000-000000000501') = 'cancelled'
  and t.out('20000000-0000-0000-0000-000000000501') = 0
  and (select count(*) = 1 and bool_and(created_by = :A and decided_by = :O and kind = 'cancel_order' and receivable_id is not null)
         from public.delivery_reversals where order_id = '20000000-0000-0000-0000-000000000501' and status = 'approved'));

-- F. Điều chỉnh -----------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('53 Đơn F1 đã giao, có trả hàng 1 kg đã duyệt', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000601'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 100000);
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-000000000601'), 'return', -1, 'Trả 1 kg', 'approved');
$q$);
select t.blocked_with('54 Đơn đã có điều chỉnh: không "Đưa về chưa giao" được', 'HH86_REVERSAL_HAS_ADJUSTMENTS', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000601', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Thử', 'approved') $q$);
select t.runs('55 Nhưng "Hủy cả đơn" được', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000601', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Đơn không còn giá trị', 'approved') $q$);
select t.as_admin();
select t.ok('56 Hủy đơn có điều chỉnh: nợ = 0, đơn đã hủy', t.out('20000000-0000-0000-0000-000000000601') = 0 and t.st('20000000-0000-0000-0000-000000000601') = 'cancelled'
  and (select total_outstanding = 0 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000601'));
select t.as_user(:A);
select t.runs('57 Đơn F2 đã giao (bán hàng), có trả hàng chờ duyệt', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000602'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 100000);
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason)
  values (t.line1('20000000-0000-0000-0000-000000000602'), 'return', -1, 'Trả 1 kg');
$q$);
select t.as_user(:O);
select t.blocked_with('58 Còn điều chỉnh chờ duyệt: chưa hủy được (cả hai loại)', 'HH86_REVERSAL_ADJ_PENDING', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000602', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Thử', 'approved') $q$);
select t.as_user(:A);
select t.runs('59 Đơn F3 đã giao; bán hàng gửi yêu cầu đưa về chưa giao', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000603'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 100000);
  insert into public.delivery_reversals (order_id, customer_id, kind, reason)
  values ('20000000-0000-0000-0000-000000000603', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Nhầm');
$q$);
select t.as_user(:O);
select t.runs('60 Trong lúc chờ, chủ ghi một lần giao thiếu (đã duyệt)', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  values (t.line1('20000000-0000-0000-0000-000000000603'), 'short', -1, 'Thiếu 1 kg', 'approved') $q$);
select t.blocked_with('61 Duyệt yêu cầu lúc đơn đã có điều chỉnh: bị chặn (kiểm tra lại lúc duyệt)', 'HH86_REVERSAL_HAS_ADJUSTMENTS', $q$
  update public.delivery_reversals set status = 'approved' where order_id = '20000000-0000-0000-0000-000000000603' $q$);

-- G. Chỉ đơn đã giao ------------------------------------------------------------------------------------------------
select t.runs('62a Chủ tạo đơn G1 chỉ xác nhận, chưa giao', $q$ select t.mk('20000000-0000-0000-0000-000000000801'::uuid, '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 100000) $q$);
select t.blocked_with('62 Đơn chưa giao: không có gì để hủy việc giao', 'HH86_REVERSAL_NOT_DELIVERED', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000801', '10000000-0000-0000-0000-0000000000a1', 'undo_delivery', 'Thử', 'approved') $q$);
select t.blocked_with('63 Đơn đã hủy: không hủy việc giao lần nữa', 'HH86_REVERSAL_NOT_DELIVERED', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000401', '10000000-0000-0000-0000-0000000000b1', 'cancel_order', 'Thử', 'approved') $q$);

-- H. Tháng đã chốt --------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('64 Đơn H1 giao ngày 15/01/2025 (1 kg × 400.000); chốt tháng 01/2025', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000701'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 400000, '2025-01-15');
  insert into public.month_closes (month, action) values ('2025-01-01', 'close');
$q$);
select t.as_user(:A);
select t.ok('65 Bán hàng hỏi được "tháng 01/2025 đã chốt chưa" (chỉ có/không) để hiện dòng vàng', public.hh86_thang_da_chot('2025-01-15') and not public.hh86_thang_da_chot(current_date));
select t.as_user(:O);
select t.runs('66 Tháng đã chốt vẫn hủy được: chủ hủy cả đơn H1', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, status)
  values ('20000000-0000-0000-0000-000000000701', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Ghi nhầm (giả)', 'approved') $q$);
select t.as_admin();
select t.ok('67 Yêu cầu ghi "tháng đã chốt"; số đã chốt giữ nguyên (1 đơn, 400.000); số hiện tại của tháng không còn đơn đó', (
  select month_closed from t.rv('20000000-0000-0000-0000-000000000701'))
  and (select orders_count = 1 and revenue = 400000 from public.month_closes where month = '2025-01-01' order by id desc limit 1)
  and (private.month_figures('2025-01-01') ->> 'orders_count')::int = 0);
select t.as_user(null);
select t.blocked('68 Chưa đăng nhập không hỏi được tháng đã chốt', $q$ select public.hh86_thang_da_chot('2025-01-15') $q$);
select t.blocked('69 Chưa đăng nhập không đọc được yêu cầu', $q$ select 1 from public.delivery_reversals $q$);

-- I. Nhật ký, sao lưu ------------------------------------------------------------------------------------------------
select t.as_admin();
select t.ok('70 Mỗi yêu cầu, việc bỏ khoản nợ và đổi trạng thái đơn đều có nhật ký thay đổi', (
  select bool_and(exists (select 1 from public.audit_log g where g.table_name = 'delivery_reversals' and g.row_key = d.id::text)) from public.delivery_reversals d)
  and exists (select 1 from public.audit_log g where g.table_name = 'receivables' and g.new_data ->> 'voided_at' is not null and g.old_data ->> 'voided_at' is null)
  and exists (select 1 from public.audit_log g where g.table_name = 'orders' and g.row_key = '20000000-0000-0000-0000-000000000301'
                 and g.old_data ->> 'status' = 'delivered' and g.new_data ->> 'status' = 'confirmed' and g.actor = :O));
select t.ok('71 Sao lưu đủ mọi bảng, có bảng Hủy việc giao và cột "đã bỏ" của khoản nợ', (
  select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and (public.hh86_sao_luu_xuat() -> 'tables' ->> 'delivery_reversals') is not null
  and (select bool_and(x ? 'voided_at') from jsonb_array_elements(((public.hh86_sao_luu_xuat() -> 'tables' ->> 'receivables'))::jsonb) x));
-- 07/12/2026: chủ đã tự làm Hủy việc giao trên bản chạy thử, nên kiểm điều đúng: khoản nợ nào đã bỏ cũng có yêu cầu đã duyệt đi kèm.
select t.ok('72 Dữ liệu cũ không đổi: khoản nợ nào đã bỏ cũng do một yêu cầu Hủy việc giao đã duyệt', not exists (
  select 1 from public.receivables r where r.voided_at is not null
     and not exists (select 1 from public.delivery_reversals d
                      where d.id = r.voided_reversal_id and d.status = 'approved' and d.order_id = r.order_id)));

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
