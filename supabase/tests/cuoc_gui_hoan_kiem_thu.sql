-- HH86 Food — Bước 3a: lý do chọn sẵn, loại hủy, Cước gửi/hoàn, phí ship thu của khách (chủ duyệt 07/12/2026).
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
-- Trả hàng 0,2 kg (đã duyệt) với mã lý do.
create function t.ret(aid uuid, oid uuid, code text) returns void language plpgsql as $$
begin
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values (aid, t.line(oid), 'return', -0.2, 'Trả hàng (giả)', code, 'approved');
end $$;
grant execute on function t.ret(uuid, uuid, text) to authenticated;
create function t.credit(cid uuid) returns bigint language sql as $$ select coalesce((select credit from public.customer_credits where customer_id = cid), 0) $$;
create function t.ws() returns date language sql as $$ select (private.vn_today() - (extract(isodow from private.vn_today())::int - 1)) $$;
grant execute on function t.ws() to authenticated;
create function t.mf(k text) returns bigint language sql as $$ select (private.month_figures(private.vn_today()) ->> k)::bigint $$;

-- Ảnh chụp số liệu: công nợ khách, lãi tháng, tiền ra trong tuần.
create table t.s (label text primary key, j jsonb);
create function t.take(label text, cid uuid) returns void language sql as $$
  insert into t.s values (label, jsonb_build_object(
    'debt', private.customer_debt(cid),
    'credit', t.credit(cid),
    'rev', t.mf('revenue'),
    'fee', t.mf('ship_fee_income'),
    'exp', t.mf('order_expenses'),
    'rs', t.mf('return_shipping'),
    'pa', t.mf('profit_after'),
    'out_t', (select ship_transfer from private.week_cash(t.ws())),
    'out_c', (select ship_cash from private.week_cash(t.ws()))))
$$;
create function t.d(a text, b text, k text) returns bigint language sql as $$
  select (select (j ->> k)::bigint from t.s where label = b) - (select (j ->> k)::bigint from t.s where label = a) $$;
-- Lãi thay đổi = tiền hàng + phí ship thu của khách − chi phí của đơn (giá vốn không đổi trong các ca này).
create function t.dp(a text, b text) returns bigint language sql as $$
  select t.d(a, b, 'rev') + t.d(a, b, 'fee') - t.d(a, b, 'exp') $$;
-- Lãi sau chi phí đơn của tháng (nếu tháng thiếu giá vốn thì N/A, khi đó chỉ kiểm theo công thức trên).
create function t.dpa_ok(a text, b text, want bigint) returns boolean language sql as $$
  select coalesce(t.d(a, b, 'pa') = want, true) $$;

\set S1 '''20000000-0000-0000-0000-000000000301'''
\set S2 '''20000000-0000-0000-0000-000000000302'''
\set S3 '''20000000-0000-0000-0000-000000000303'''
\set S4 '''20000000-0000-0000-0000-000000000304'''

-- A. Bảng ----------------------------------------------------------------------------------------------------------
select t.ok('01 Có bảng "Cước gửi/hoàn", bật phân quyền theo dòng; khoản nợ có loại "phí" và cột dòng cước', (
  select relrowsecurity from pg_class where oid = 'public.return_shippings'::regclass)
  and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'receivables' and column_name = 'shipping_id'));
select t.ok('02 Sao lưu đủ mọi bảng, có bảng Cước gửi/hoàn', (
  select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and (public.hh86_sao_luu_xuat() -> 'tables')::jsonb ? 'return_shippings');
select t.ok('03 Không còn loại chi phí "Cước trả hàng" riêng: chi phí phát sinh vẫn chỉ 5 loại', (
  select pg_get_constraintdef(oid) like '%foam%ice%bag%label%other%' and pg_get_constraintdef(oid) not like '%return%'
    from pg_constraint where conname = 'order_expenses_kind_check'));

-- B. Ba đơn đã giao của A1, mỗi đơn trả 0,2 kg -------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('04 Đơn S1, S2, S3 (A1): mỗi đơn 1 kg × 500.000 đã giao; khách trả 0,2 kg (đổi ý / sai địa chỉ / hàng lỗi)', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000301'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 500000);
  select t.deliver1('20000000-0000-0000-0000-000000000302'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 500000);
  select t.deliver1('20000000-0000-0000-0000-000000000303'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 500000);
  select t.ret('50000000-0000-0000-0000-000000000301', '20000000-0000-0000-0000-000000000301', 'changed_mind');
  select t.ret('50000000-0000-0000-0000-000000000302', '20000000-0000-0000-0000-000000000302', 'wrong_address');
  select t.ret('50000000-0000-0000-0000-000000000303', '20000000-0000-0000-0000-000000000303', 'defective');
$q$);
select t.ok('05 Dòng trả hàng lưu mã lý do; ô chữ lý do giữ làm ghi chú', (
  select reason_code = 'defective' and reason = 'Trả hàng (giả)' from public.order_adjustments where id = '50000000-0000-0000-0000-000000000303'));
select t.blocked('06 Mã lý do lạ: bị chặn', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values (t.line('20000000-0000-0000-0000-000000000301'), 'return', -0.1, 'thử', 'khong_co', 'approved') $q$);
select t.blocked('07 Mã lý do chỉ cho dòng trả hàng (dòng thiếu hàng có mã: bị chặn)', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values (t.line('20000000-0000-0000-0000-000000000301'), 'short', -0.1, 'thử', 'late', 'approved') $q$);

-- C. Trường hợp 1: khách tự trả nhà xe ---------------------------------------------------------------------------------
select t.as_admin();
select t.take('c1_truoc', :A1);
select t.as_user(:O);
select t.runs('08 Trường hợp 1 (khách tự trả nhà xe) cho đơn S1, gắn lần trả hàng; có gõ 40.000 và tiền mặt', $q$
  insert into public.return_shippings (id, order_id, adjustment_id, payer_case, amount, method, note)
  values ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000301', '50000000-0000-0000-0000-000000000301',
          'customer_paid', 40000, 'cash', '  Nhà xe Mẫu (giả)  ') $q$);
select t.as_admin();
select t.take('c1_sau', :A1);
select t.ok('09 Trường hợp 1: không lưu số tiền và cách trả; khách lấy theo đơn; ngày ghi hôm nay; ghi chú đã cắt khoảng trắng', (
  select amount is null and method is null and customer_id = '10000000-0000-0000-0000-0000000000a1'
     and recorded_on = private.vn_today() and note = 'Nhà xe Mẫu (giả)' and created_by = '00000000-0000-0000-0000-00000000000a'
    from public.return_shippings where id = '40000000-0000-0000-0000-000000000001'));
select t.ok('10 Trường hợp 1: công nợ, chi phí, phí thu của khách, lãi và tiền ra trong tuần đều không đổi',
  t.d('c1_truoc', 'c1_sau', 'debt') = 0 and t.d('c1_truoc', 'c1_sau', 'exp') = 0 and t.d('c1_truoc', 'c1_sau', 'fee') = 0
  and t.dp('c1_truoc', 'c1_sau') = 0 and t.dpa_ok('c1_truoc', 'c1_sau', 0)
  and t.d('c1_truoc', 'c1_sau', 'out_t') = 0 and t.d('c1_truoc', 'c1_sau', 'out_c') = 0,
  (select j::text from t.s where label = 'c1_sau'));
select t.ok('11 Trường hợp 1: không tạo khoản nợ phí', not exists (select 1 from public.receivables where shipping_id = '40000000-0000-0000-0000-000000000001'));

-- D. Trường hợp 2: HH86 trả hộ, khách chịu -----------------------------------------------------------------------------
select t.take('c2_truoc', :A1);
select t.as_user(:O);
select t.runs('12 Trường hợp 2 (HH86 trả hộ, khách chịu) 40.000 chuyển khoản cho đơn S2', $q$
  insert into public.return_shippings (id, order_id, adjustment_id, payer_case, amount, method)
  values ('40000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000302', '50000000-0000-0000-0000-000000000302',
          'shop_billed', 40000, 'transfer') $q$);
select t.as_admin();
select t.take('c2_sau', :A1);
select t.ok('13 Trường hợp 2: công nợ khách +40.000', t.d('c2_truoc', 'c2_sau', 'debt') = 40000, (select j::text from t.s where label = 'c2_sau'));
select t.ok('14 Trường hợp 2: chi phí của đơn +40.000 (cước gửi/hoàn +40.000), phí ship thu của khách +40.000',
  t.d('c2_truoc', 'c2_sau', 'exp') = 40000 and t.d('c2_truoc', 'c2_sau', 'rs') = 40000 and t.d('c2_truoc', 'c2_sau', 'fee') = 40000);
select t.ok('15 Trường hợp 2: lãi không đổi', t.dp('c2_truoc', 'c2_sau') = 0 and t.dpa_ok('c2_truoc', 'c2_sau', 0));
select t.ok('16 Trường hợp 2: tiền ra trong tuần +40.000 (chuyển khoản), tiền mặt không đổi',
  t.d('c2_truoc', 'c2_sau', 'out_t') = 40000 and t.d('c2_truoc', 'c2_sau', 'out_c') = 0);
select t.ok('17 Khoản nợ phí: loại phí, gắn đơn S2 và dòng cước, 40.000 không có thu thêm 4,5%, phát sinh hôm nay', (
  select source_kind = 'fee' and order_id = '20000000-0000-0000-0000-000000000302' and goods_amount = 40000 and surcharge_amount = 0
     and arisen_on = private.vn_today() and due_on = private.vn_today() + 7 and voided_at is null
    from public.receivables where shipping_id = '40000000-0000-0000-0000-000000000002'));
select t.ok('18 Đơn S2 vẫn chỉ một khoản nợ tiền hàng đang tính; trả hàng không cộng vào khoản phí', (
  select count(*) = 1 from public.receivables where order_id = '20000000-0000-0000-0000-000000000302' and source_kind = 'order' and voided_at is null)
  and (select total_outstanding = 40000 from public.receivable_balances b join public.receivables r on r.id = b.id
        where r.shipping_id = '40000000-0000-0000-0000-000000000002'));

-- E. Trường hợp 3: HH86 trả và HH86 chịu -------------------------------------------------------------------------------
select t.take('c3_truoc', :A1);
select t.as_user(:O);
select t.runs('19 Trường hợp 3 (HH86 trả và chịu) 40.000 tiền mặt cho đơn S3', $q$
  insert into public.return_shippings (id, order_id, adjustment_id, payer_case, amount, method)
  values ('40000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000303', '50000000-0000-0000-0000-000000000303',
          'shop_absorbed', 40000, 'cash') $q$);
select t.as_admin();
select t.take('c3_sau', :A1);
select t.ok('20 Trường hợp 3: công nợ không đổi, không tạo khoản nợ phí', t.d('c3_truoc', 'c3_sau', 'debt') = 0
  and not exists (select 1 from public.receivables where shipping_id = '40000000-0000-0000-0000-000000000003'));
select t.ok('21 Trường hợp 3: chi phí +40.000, phí thu của khách không đổi, lãi giảm 40.000',
  t.d('c3_truoc', 'c3_sau', 'exp') = 40000 and t.d('c3_truoc', 'c3_sau', 'fee') = 0
  and t.dp('c3_truoc', 'c3_sau') = -40000 and t.dpa_ok('c3_truoc', 'c3_sau', -40000));
select t.ok('22 Trường hợp 3: tiền ra trong tuần +40.000 (tiền mặt), chuyển khoản không đổi',
  t.d('c3_truoc', 'c3_sau', 'out_c') = 40000 and t.d('c3_truoc', 'c3_sau', 'out_t') = 0);

-- F. Kiểm tra dữ liệu nhập -------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.blocked_with('23 Trường hợp 2 không có số tiền: bị chặn', 'HH86_SHIPPING_AMOUNT_REQUIRED', $q$
  insert into public.return_shippings (order_id, payer_case, method) values ('20000000-0000-0000-0000-000000000302', 'shop_billed', 'cash') $q$);
select t.blocked_with('24 Trường hợp 3 số tiền 0: bị chặn', 'HH86_SHIPPING_AMOUNT_REQUIRED', $q$
  insert into public.return_shippings (order_id, payer_case, amount, method) values ('20000000-0000-0000-0000-000000000303', 'shop_absorbed', 0, 'cash') $q$);
select t.blocked_with('25 Có số tiền nhưng không chọn tiền mặt hay chuyển khoản: bị chặn', 'HH86_SHIPPING_METHOD_REQUIRED', $q$
  insert into public.return_shippings (order_id, payer_case, amount) values ('20000000-0000-0000-0000-000000000303', 'shop_absorbed', 10000) $q$);
select t.blocked('26 Trường hợp lạ: bị chặn', $q$
  insert into public.return_shippings (order_id, payer_case, amount, method) values ('20000000-0000-0000-0000-000000000303', 'half', 10000, 'cash') $q$);
select t.blocked_with('27 Gắn lần trả hàng của đơn khác: bị chặn', 'HH86_FIELD_NOT_ALLOWED', $q$
  insert into public.return_shippings (order_id, adjustment_id, payer_case) values
  ('20000000-0000-0000-0000-000000000303', '50000000-0000-0000-0000-000000000301', 'customer_paid') $q$);
select t.runs('28 Đơn nháp S6 (A1)', $q$
  insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000306', '10000000-0000-0000-0000-0000000000a1', 'draft') $q$);
select t.blocked_with('29 Ghi cước cho đơn nháp: bị chặn', 'HH86_SHIPPING_BAD_ORDER', $q$
  insert into public.return_shippings (order_id, payer_case) values ('20000000-0000-0000-0000-000000000306', 'customer_paid') $q$);
select t.runs('30 Gõ ngày ghi lùi về tháng trước: máy chủ vẫn ghi hôm nay', $q$
  insert into public.return_shippings (id, order_id, payer_case, recorded_on) values
  ('40000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000301', 'customer_paid', current_date - 40) $q$);
select t.ok('31 Ngày ghi = hôm nay (giờ Việt Nam)', (select recorded_on = private.vn_today() from public.return_shippings where id = '40000000-0000-0000-0000-000000000009'));

-- G. Ai được ghi, ai được xem ------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.blocked('32 Kế toán không ghi được dòng cước', $q$
  insert into public.return_shippings (order_id, payer_case) values ('20000000-0000-0000-0000-000000000301', 'customer_paid') $q$);
select t.ok('33 Kế toán xem được các dòng cước (cần cho đối chiếu tiền)', (select count(*) = 4 from public.return_shippings
  where order_id in ('20000000-0000-0000-0000-000000000301', '20000000-0000-0000-0000-000000000302', '20000000-0000-0000-0000-000000000303')));
select t.blocked('34 Kế toán không bỏ được dòng cước', $q$
  update public.return_shippings set void_reason = 'thử' where id = '40000000-0000-0000-0000-000000000003' $q$);
select t.as_user(:A);
select t.blocked('35 Bán hàng không ghi được dòng cước (cả khách mình phụ trách)', $q$
  insert into public.return_shippings (order_id, payer_case) values ('20000000-0000-0000-0000-000000000301', 'customer_paid') $q$);
select t.ok('36 Bán hàng A thấy dòng cước của khách mình phụ trách (A1)', (select count(*) = 4 from public.return_shippings
  where customer_id = '10000000-0000-0000-0000-0000000000a1'));
select t.as_user(:BB);
select t.ok('37 Bán hàng B không thấy dòng cước của khách A1', (select count(*) = 0 from public.return_shippings
  where customer_id = '10000000-0000-0000-0000-0000000000a1'));
select t.as_user(:M);
select t.ok('38 Marketing không thấy dòng cước nào', (select count(*) = 0 from public.return_shippings));
select t.as_user(null);
select t.blocked('39 Người chưa đăng nhập không đọc, không ghi được', $q$ select count(*) from public.return_shippings $q$);

-- H. Không sửa, không xóa ---------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.blocked_with('40 Chủ sửa số tiền dòng cước: bị chặn', 'HH86_SHIPPING_LOCKED', $q$
  update public.return_shippings set amount = 30000 where id = '40000000-0000-0000-0000-000000000003' $q$);
select t.blocked_with('41 Chủ đổi trường hợp: bị chặn', 'HH86_SHIPPING_LOCKED', $q$
  update public.return_shippings set payer_case = 'shop_billed' where id = '40000000-0000-0000-0000-000000000003' $q$);
select t.as_admin();
select t.blocked('42 Không xóa được dòng cước (cả quyền hệ thống)', $q$ delete from public.return_shippings where id = '40000000-0000-0000-0000-000000000003' $q$);
select t.as_user(:O);
select t.blocked('43 Chủ không đổi được khoản nợ phí thành khoản nợ khác loại', $q$
  update public.receivables set source_kind = 'opening', order_id = null, shipping_id = null where shipping_id = '40000000-0000-0000-0000-000000000002' $q$);
select t.blocked('44 Chủ không tự thêm khoản nợ phí (chỉ máy chủ tạo từ dòng cước)', $q$
  insert into public.receivables (customer_id, source_kind, order_id, shipping_id, goods_amount, arisen_on, due_on)
  values ('10000000-0000-0000-0000-0000000000a1', 'fee', '20000000-0000-0000-0000-000000000302', '40000000-0000-0000-0000-000000000002', 1000, current_date, current_date) $q$);
select t.blocked('45 Chủ không tự đánh dấu khoản nợ phí "đã bỏ"', $q$
  update public.receivables set voided_at = now() where shipping_id = '40000000-0000-0000-0000-000000000002' $q$);

-- I. Bỏ dòng cước (trường hợp 2, khách đã trả khoản phí) -------------------------------------------------------------
select t.runs('46 Đơn S4 (B1): 1 kg × 500.000 đã giao, khách trả đủ 500.000; ghi cước trường hợp 2: 40.000 tiền mặt', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000304'::uuid, '10000000-0000-0000-0000-0000000000b1', 1, 500000);
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000b1', 500000, 'transfer', current_date, 'confirmed');
  insert into public.return_shippings (id, order_id, payer_case, amount, method)
  values ('40000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000304', 'shop_billed', 40000, 'cash');
$q$);
select t.as_admin();
select t.ok('47 B1 nợ đúng 40.000 (khoản phí)', private.customer_debt(:B1) = 40000);
select t.as_user(:O);
select t.runs('48 Khách B1 trả 40.000 tiền mặt: trừ vào khoản phí', $q$
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000b1', 40000, 'cash', current_date, 'confirmed') $q$);
select t.as_admin();
select t.ok('49 B1 hết nợ, chưa có tiền trả trước', private.customer_debt(:B1) = 0 and t.credit(:B1) = 0);
select t.take('bo_truoc', :B1);
select t.as_user(:O);
select t.blocked_with('50 Bỏ dòng cước không có lý do: bị chặn', 'HH86_SHIPPING_VOID_REASON_REQUIRED', $q$
  update public.return_shippings set void_reason = '   ' where id = '40000000-0000-0000-0000-000000000004' $q$);
select t.runs('51 Chủ "Bỏ dòng cước" có lý do (ghi nhầm đơn)', $q$
  update public.return_shippings set void_reason = '  Ghi nhầm đơn (giả)  ' where id = '40000000-0000-0000-0000-000000000004' $q$);
select t.as_admin();
select t.take('bo_sau', :B1);
select t.ok('52 Dòng cước còn giữ, ghi lý do, người bỏ, giờ bỏ', (
  select voided_at is not null and voided_by = '00000000-0000-0000-0000-00000000000a' and void_reason = 'Ghi nhầm đơn (giả)' and amount = 40000
    from public.return_shippings where id = '40000000-0000-0000-0000-000000000004'));
select t.ok('53 Khoản phí thôi tính (đã bỏ, dòng vẫn giữ)', (
  select voided_at is not null and voided_by = '00000000-0000-0000-0000-00000000000a' from public.receivables where shipping_id = '40000000-0000-0000-0000-000000000004'));
select t.ok('54 40.000 khách đã trả cho khoản phí thành tiền trả trước (ghi tiền dư nguồn "dòng cước")', (
  select count(*) = 1 and sum(goods_part + surcharge_part) = 40000 and bool_and(not to_deposit)
    from public.credit_releases cr join public.receivables r on r.id = cr.receivable_id
   where r.shipping_id = '40000000-0000-0000-0000-000000000004' and cr.source = 'shipping')
  and t.d('bo_truoc', 'bo_sau', 'credit') = 40000 and t.d('bo_truoc', 'bo_sau', 'debt') = 0);
select t.ok('55 Bỏ dòng cước: chi phí −40.000, phí thu của khách −40.000, lãi không đổi',
  t.d('bo_truoc', 'bo_sau', 'exp') = -40000 and t.d('bo_truoc', 'bo_sau', 'fee') = -40000
  and t.dp('bo_truoc', 'bo_sau') = 0 and t.dpa_ok('bo_truoc', 'bo_sau', 0));
select t.ok('56 Bỏ dòng cước: tiền ra trong tuần −40.000 (tiền mặt)', t.d('bo_truoc', 'bo_sau', 'out_c') = -40000 and t.d('bo_truoc', 'bo_sau', 'out_t') = 0);
select t.as_user(:O);
select t.blocked_with('57 Bỏ lại lần nữa: bị chặn', 'HH86_SHIPPING_LOCKED', $q$
  update public.return_shippings set void_reason = 'lần hai' where id = '40000000-0000-0000-0000-000000000004' $q$);
select t.runs('58 Bỏ dòng cước trường hợp 3 (đơn S3, chưa trả gì)', $q$
  update public.return_shippings set void_reason = 'Ghi trùng (giả)' where id = '40000000-0000-0000-0000-000000000003' $q$);
select t.as_admin();
select t.ok('59 Sau khi bỏ: lãi tháng và tiền ra trở lại như trước khi ghi trường hợp 3',
  t.mf('order_expenses') = (select (j ->> 'exp')::bigint from t.s where label = 'c3_truoc') - 0
  and (select ship_cash from private.week_cash(t.ws())) = (select (j ->> 'out_c')::bigint from t.s where label = 'c3_truoc'));

-- J. Đối chiếu tiền tuần --------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('60 Kế toán xem tiền tuần có 2 cột cước gửi/hoàn (chuyển khoản 40.000 của S2)', (
  select ship_transfer >= 40000 from public.hh86_tien_tuan(t.ws())));
select t.blocked_with('61 Đối chiếu bằng tiền thu − tiền hoàn mà không trừ cước, không ghi lý do: bị chặn', 'HH86_NOTE_REQUIRED', $q$
  insert into public.cash_checks (week_start, transfer_actual, cash_actual)
  select t.ws(), pay_transfer + deposit_transfer - refund_transfer, pay_cash + deposit_cash - refund_cash
    from public.hh86_tien_tuan(t.ws()) $q$);
select t.runs('62 Đối chiếu bằng tiền thu − tiền hoàn − cước gửi/hoàn: khớp, không cần lý do', $q$
  insert into public.cash_checks (week_start, transfer_actual, cash_actual)
  select t.ws(), pay_transfer + deposit_transfer - refund_transfer - ship_transfer, pay_cash + deposit_cash - refund_cash - ship_cash
    from public.hh86_tien_tuan(t.ws()) $q$);
select t.as_admin();
select t.ok('63 Lần đối chiếu lưu số cước gửi/hoàn theo app', (
  select c.ship_transfer_app = w.ship_transfer and c.ship_cash_app = w.ship_cash
    from public.cash_checks c, private.week_cash(t.ws()) w where c.week_start = t.ws() order by c.created_at desc limit 1));
select t.as_user(:A);
select t.blocked('64 Bán hàng không xem được tiền tuần', $q$ select * from public.hh86_tien_tuan(t.ws()) $q$);

-- K. Hủy đơn: mã lý do, loại hủy, ngày hủy; chi phí đơn hủy theo ngày hủy ------------------------------------------
select t.as_user(:O);
select t.runs('65 Đơn S5 (A1) đã xác nhận, HH86 trả cước chiều đi 30.000', $q$
  select t.mk('20000000-0000-0000-0000-000000000305'::uuid, '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 500000);
  update public.orders set shipping_payer = 'shop', shipping_cost = 30000 where id = '20000000-0000-0000-0000-000000000305';
$q$);
select t.ok('66 Đơn mới: chưa có ngày hủy, mã lý do, loại hủy (gõ tay lúc tạo cũng bị bỏ)', (
  select cancelled_at is null and cancel_kind is null and cancel_reason_code is null from public.orders where id = '20000000-0000-0000-0000-000000000305'));
select t.blocked('67 Mã loại hủy lạ: bị chặn', $q$ update public.orders set cancel_kind = 'xyz' where id = '20000000-0000-0000-0000-000000000305' $q$);
select t.as_admin();
select t.take('huy_truoc', :A1);
select t.as_user(:O);
select t.runs('68 Chủ hủy S5: giao không thành, sai địa chỉ; gõ ngày hủy lùi', $q$
  update public.orders set status = 'cancelled', cancel_reason_code = 'wrong_address', cancel_kind = 'failed_delivery',
         cancel_reason = 'Sai địa chỉ (giả)', cancelled_at = now() - interval '60 days'
   where id = '20000000-0000-0000-0000-000000000305' $q$);
select t.ok('69 Ngày hủy do máy chủ ghi (bây giờ), lưu mã lý do và loại hủy', (
  select cancelled_at > now() - interval '1 minute' and cancel_reason_code = 'wrong_address' and cancel_kind = 'failed_delivery'
    from public.orders where id = '20000000-0000-0000-0000-000000000305'));
select t.blocked('70 Đơn đã hủy: không đổi được loại hủy', $q$
  update public.orders set cancel_kind = 'before_delivery' where id = '20000000-0000-0000-0000-000000000305' $q$);
select t.runs('71 Chi phí phát sinh (xốp 10.000) ghi được trên đơn đã hủy', $q$
  insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-000000000305', 'foam', 10000) $q$);
select t.as_admin();
select t.take('huy_sau', :A1);
select t.ok('72 Tháng của ngày hủy: cước mất 30.000 + chi phí đơn hủy 10.000 vào chi phí của đơn, lãi giảm 40.000; công nợ không đổi',
  t.d('huy_truoc', 'huy_sau', 'exp') = 40000 and t.dp('huy_truoc', 'huy_sau') = -40000 and t.d('huy_truoc', 'huy_sau', 'debt') = 0
  and t.mf('cancelled_lost_ship') >= 30000 and t.mf('cancelled_other_expenses') >= 10000 and t.mf('cancelled_orders') >= 1);
select t.as_user(:O);
select t.runs('73 Ghi cước cho đơn đã hủy (trường hợp 1)', $q$
  insert into public.return_shippings (order_id, payer_case) values ('20000000-0000-0000-0000-000000000305', 'customer_paid') $q$);

-- Bán hàng gửi yêu cầu hủy có mã lý do và loại hủy.
select t.as_user(:A);
select t.runs('74 Bán hàng A tạo đơn S7 (A1), gửi yêu cầu hủy: khách đổi ý, hủy trước giao', $q$
  select t.mk('20000000-0000-0000-0000-000000000307'::uuid, '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 500000);
  update public.orders set cancel_requested_at = now(), cancel_reason = 'Khách đổi ý (giả)', cancel_reason_code = 'changed_mind', cancel_kind = 'before_delivery'
   where id = '20000000-0000-0000-0000-000000000307';
$q$);
select t.as_user(:O);
select t.runs('75 Chủ duyệt hủy S7', $q$ update public.orders set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000307' $q$);
select t.ok('76 S7: giữ mã lý do và loại hủy bán hàng gửi; có ngày hủy', (
  select cancel_reason_code = 'changed_mind' and cancel_kind = 'before_delivery' and cancelled_at is not null
    from public.orders where id = '20000000-0000-0000-0000-000000000307'));

-- L. Hủy việc giao: mã lý do, loại hủy chép sang đơn; khoản phí của đơn không bị bỏ ---------------------------------
select t.runs('77 Chủ hủy cả đơn S2 đã giao (hàng lỗi, giao không thành)', $q$
  insert into public.delivery_reversals (id, order_id, kind, reason, reason_code, cancel_kind, status)
  values ('60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000302', 'cancel_order', 'Hàng lỗi (giả)', 'defective', 'failed_delivery', 'approved') $q$);
select t.as_admin();
select t.ok('78 Đơn S2: đã hủy, nhận mã lý do và loại hủy, có ngày hủy', (
  select status = 'cancelled' and cancel_reason_code = 'defective' and cancel_kind = 'failed_delivery' and cancelled_at is not null
    from public.orders where id = '20000000-0000-0000-0000-000000000302'));
select t.ok('79 Khoản nợ tiền hàng S2 đã bỏ; khoản phí ship của S2 vẫn tính', (
  select voided_at is not null from public.receivables where order_id = '20000000-0000-0000-0000-000000000302' and source_kind = 'order')
  and (select voided_at is null from public.receivables where shipping_id = '40000000-0000-0000-0000-000000000002'));
select t.ok('80 Yêu cầu hủy giữ khoản nợ tiền hàng (không lấy nhầm khoản phí)', (
  select d.receivable_id = r.id from public.delivery_reversals d join public.receivables r on r.order_id = d.order_id and r.source_kind = 'order'
   where d.id = '60000000-0000-0000-0000-000000000001'));
select t.as_user(:O);
select t.runs('81 Đơn S8 (A1) đã giao; chủ "Đưa về chưa giao" có gõ loại hủy', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000308'::uuid, '10000000-0000-0000-0000-0000000000a1', 1, 100000);
  insert into public.delivery_reversals (id, order_id, kind, reason, reason_code, cancel_kind, status)
  values ('60000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000308', 'undo_delivery', 'Giao nhầm (giả)', 'other', 'failed_delivery', 'approved');
$q$);
select t.as_admin();
select t.ok('82 "Đưa về chưa giao": không có loại hủy; đơn về Đã xác nhận', (
  select d.cancel_kind is null and d.reason_code = 'other' and o.status = 'confirmed' and o.cancelled_at is null
    from public.delivery_reversals d join public.orders o on o.id = d.order_id where d.id = '60000000-0000-0000-0000-000000000002'));

-- M. Nhật ký, dữ liệu cũ ----------------------------------------------------------------------------------------------
select t.ok('83 Nhật ký có lần ghi và lần bỏ dòng cước', (
  select count(*) filter (where action = 'insert') >= 4 and count(*) filter (where action = 'update') >= 2
    from public.audit_log where table_name = 'return_shippings'));
select t.ok('84 Mọi khoản nợ phí đều gắn một dòng cước trường hợp 2 cùng số tiền, cùng đơn', (
  select coalesce(bool_and(s.payer_case = 'shop_billed' and s.amount = r.goods_amount and s.order_id = r.order_id and r.surcharge_amount = 0), true)
    from public.receivables r join public.return_shippings s on s.id = r.shipping_id where r.source_kind = 'fee'));
select t.ok('85 Mỗi đơn chỉ một khoản nợ tiền hàng đang tính (toàn bộ dữ liệu)', (
  select coalesce(max(c), 1) = 1 from (select count(*) c from public.receivables where source_kind = 'order' and voided_at is null group by order_id) x));
-- 19/12/2026: trước đây mục này đòi mọi đơn ngoài 3 đơn của bài thử có các cột hủy trống (đúng lúc vừa thêm cột), nên trượt khi
-- cơ sở dữ liệu đã có đơn hủy thật hay giả sau Bước 3a. Nay kiểm điều luôn phải đúng với mọi đơn có sẵn (theo nhật ký thay đổi):
--   a. đơn có ngày hủy thì đang ở trạng thái Đã hủy;
--   b. ngày hủy khớp đúng lần đơn chuyển sang Đã hủy trong nhật ký (máy chủ ghi lúc hủy, không gán sau);
--   c. không lần sửa nào gán hay đổi ngày hủy, loại hủy, mã lý do cho đơn ĐÃ hủy từ trước (không gán ngược cho đơn hủy cũ).
create function t.don_sai_cot_huy() returns setof text language sql as $$
  select '#' || o.order_no || ' có ngày hủy nhưng trạng thái ' || o.status
    from public.orders o where o.cancelled_at is not null and o.status <> 'cancelled'
  union all
  select '#' || o.order_no || ' có ngày hủy không khớp lần chuyển sang Đã hủy trong nhật ký'
    from public.orders o
   where o.cancelled_at is not null
     and not exists (select 1 from public.audit_log g
                      where g.table_name = 'orders' and g.row_key = o.id::text and g.action = 'update'
                        and g.old_data ->> 'status' <> 'cancelled' and g.new_data ->> 'status' = 'cancelled'
                        and (g.new_data ->> 'cancelled_at')::timestamptz = o.cancelled_at)
  union all
  select '#' || o.order_no || ' bị gán ' || concat_ws(', ',
           case when (g.old_data ->> 'cancelled_at') is distinct from (g.new_data ->> 'cancelled_at') then 'ngày hủy' end,
           case when (g.old_data ->> 'cancel_kind') is distinct from (g.new_data ->> 'cancel_kind') then 'loại hủy' end,
           case when (g.old_data ->> 'cancel_reason_code') is distinct from (g.new_data ->> 'cancel_reason_code') then 'mã lý do' end)
         || ' khi đã hủy từ trước'
    from public.audit_log g join public.orders o on o.id::text = g.row_key
   where g.table_name = 'orders' and g.action = 'update'
     and g.old_data ->> 'status' = 'cancelled' and g.new_data ->> 'status' = 'cancelled'
     and ((g.old_data ->> 'cancelled_at') is distinct from (g.new_data ->> 'cancelled_at')
       or (g.old_data ->> 'cancel_kind') is distinct from (g.new_data ->> 'cancel_kind')
       or (g.old_data ->> 'cancel_reason_code') is distinct from (g.new_data ->> 'cancel_reason_code'))
  order by 1
$$;
select t.ok('86 Ngày hủy, loại hủy, mã lý do chỉ ghi lúc đơn chuyển sang Đã hủy, không gán ngược cho đơn đã hủy (toàn bộ dữ liệu)',
  not exists (select 1 from t.don_sai_cot_huy()),
  (select string_agg(x, '; ') from t.don_sai_cot_huy() x));

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
