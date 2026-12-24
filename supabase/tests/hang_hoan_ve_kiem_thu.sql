-- HH86 Food — Bước 3b Phần 1: Hàng hoàn về, hạn trả hàng trong Cài đặt, ai chịu hàng hỏng (chủ duyệt 11/12/2026).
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
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T03', 'Nhà hàng Mẫu B1', 't_rest', :BB, '0900 000 103', 'active', 450);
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
-- Đơn một dòng T-CM-1 (giá vốn 200.000/kg), giao ngay.
create function t.deliver1(oid uuid, cid uuid, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.deliver1(uuid, uuid, numeric, bigint) to authenticated;
-- Trả hàng (đã duyệt nếu người ghi duyệt được) với mã lý do.
create function t.ret(aid uuid, oid uuid, qty numeric, code text) returns void language plpgsql as $$
begin
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values (aid, t.line(oid), 'return', -qty, 'Trả hàng (giả)', code, 'approved');
end $$;
grant execute on function t.ret(uuid, uuid, numeric, text) to authenticated;
-- Ghi một dòng hàng hoàn về.
create function t.rg(id uuid, oid uuid, adj uuid, rev uuid, qty numeric, cond text, payer text) returns void language plpgsql as $$
begin
  insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, reversal_id, qty, condition, payer, note)
  values (id, oid, case when adj is null then t.line(oid) end, adj, rev, qty, cond, payer, 'Nguyên nhân (giả)');
end $$;
grant execute on function t.rg(uuid, uuid, uuid, uuid, numeric, text, text) to authenticated;
create function t.credit(cid uuid) returns bigint language sql as $$ select coalesce((select credit from public.customer_credits where customer_id = cid), 0) $$;
-- Số liệu tháng của tháng hôm nay, và của tháng chứa ngày d.
create function t.mf(k text) returns bigint language sql as $$ select (private.month_figures(private.vn_today()) ->> k)::bigint $$;
create function t.mfd(k text, d date) returns bigint language sql as $$ select (private.month_figures(d) ->> k)::bigint $$;
create table t.s (label text primary key, j jsonb);
-- Ảnh chụp: công nợ, tiền trả trước, lãi sau chi phí, hàng hoàn hỏng, doanh thu, giá vốn của tháng hôm nay.
create function t.take(label text, cid uuid) returns void language sql as $$
  insert into t.s values (label, jsonb_build_object(
    'debt', private.customer_debt(cid), 'credit', t.credit(cid),
    'pa', t.mf('profit_after'), 'disc', t.mf('returned_discard'), 'rev', t.mf('revenue'), 'cost', t.mf('cost'),
    'net', t.mf('net'), 'drev', t.mf('damage_revenue'), 'dcost', t.mf('damage_cost')))
$$;
create function t.d(a text, b text, k text) returns bigint language sql as $$
  select (select (j ->> k)::bigint from t.s where label = b) - (select (j ->> k)::bigint from t.s where label = a) $$;

-- A. Cài đặt: hạn trả hàng ------------------------------------------------------------------------------------------------
select t.as_admin();
select t.ok('01 Hạn trả hàng mặc định 14 ngày', (select return_days = 14 from public.settings where id = 1));
select t.ok('02 Sao lưu đủ mọi bảng, có bảng Hàng hoàn về', (
  select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') and bool_or(k = 'returned_goods') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json) k));
select t.ok('03 Có mốc áp dụng nhãn "Chưa ghi hàng về" (lúc áp bản sửa, không sau bây giờ)', public.hh86_hang_hoan_tu() <= now());

-- B. Trong hạn, hỏng, HH86 chịu (lý do Hàng lỗi) --------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('04 Đơn S1 (A1) giao 2 kg × 300.000; trả 1 kg Hàng lỗi', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000501'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 300000);
  select t.ret('30000000-0000-0000-0000-000000000501'::uuid, '20000000-0000-0000-0000-000000000501'::uuid, 1, 'defective');
$q$);
select t.as_admin();
select t.take('b0', :A1);
select t.as_user(:O);
select t.runs('05 Chủ ghi 1 kg Hỏng, bỏ đi, HH86 chịu', $q$
  select t.rg('40000000-0000-0000-0000-000000000501', '20000000-0000-0000-0000-000000000501', '30000000-0000-0000-0000-000000000501', null, 1, 'discard', 'shop') $q$);
select t.as_admin();
select t.take('b1', :A1);
select t.ok('06 HH86 chịu: lãi giảm đúng 1 × 200.000; hàng hoàn hỏng +200.000', t.d('b0', 'b1', 'pa') = -200000 and t.d('b0', 'b1', 'disc') = 200000,
  format('lãi %s, hỏng %s', t.d('b0', 'b1', 'pa'), t.d('b0', 'b1', 'disc')));
select t.ok('07 HH86 chịu: công nợ khách không đổi, doanh thu và giá vốn không đổi',
  t.d('b0', 'b1', 'debt') = 0 and t.d('b0', 'b1', 'rev') = 0 and t.d('b0', 'b1', 'cost') = 0);
select t.ok('08 Máy chủ điền khách, sản phẩm, đơn vị, giá vốn chụp lại, ngày ghi; không tạo điều chỉnh', (
  select customer_id = :A1 and sku = 'T-CM-1' and unit = 'kg' and unit_cost = 200000 and recorded_on = private.vn_today()
     and order_line_id = t.line('20000000-0000-0000-0000-000000000501') and charge_adjustment_id is null
    from public.returned_goods where id = '40000000-0000-0000-0000-000000000501'));

-- C. Bán lại được: lãi không đổi ---------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('09 Đơn S2 (A1) giao 2 kg; trả 1 kg Khách đổi ý', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000502'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 300000);
  select t.ret('30000000-0000-0000-0000-000000000502'::uuid, '20000000-0000-0000-0000-000000000502'::uuid, 1, 'changed_mind');
$q$);
select t.as_admin();
select t.take('c0', :A1);
select t.as_user(:O);
select t.runs('10 Chủ ghi 1 kg Bán lại được (gõ kèm ai chịu: máy chủ bỏ)', $q$
  select t.rg('40000000-0000-0000-0000-000000000502', '20000000-0000-0000-0000-000000000502', '30000000-0000-0000-0000-000000000502', null, 1, 'resell', 'customer') $q$);
select t.as_admin();
select t.take('c1', :A1);
select t.ok('11 Bán lại được: lãi, công nợ, hàng hoàn hỏng đều không đổi',
  t.d('c0', 'c1', 'pa') = 0 and t.d('c0', 'c1', 'debt') = 0 and t.d('c0', 'c1', 'disc') = 0);
select t.ok('12 Bán lại được: không có ai chịu', (select payer is null from public.returned_goods where id = '40000000-0000-0000-0000-000000000502'));

-- D. Tách một sản phẩm thành hai dòng; không ghi quá số đã trả -----------------------------------------------------------
select t.as_user(:O);
select t.runs('13 Đơn S3 (A1) giao 5 kg; trả cả 5 kg', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000503'::uuid, '10000000-0000-0000-0000-0000000000a1', 5, 300000);
  select t.ret('30000000-0000-0000-0000-000000000503'::uuid, '20000000-0000-0000-0000-000000000503'::uuid, 5, 'late');
$q$);
select t.as_admin();
select t.take('d0', :A1);
select t.as_user(:O);
select t.runs('14 Chủ ghi 3 kg Bán lại được và 2 kg Hỏng, HH86 chịu', $q$
  select t.rg('40000000-0000-0000-0000-000000000531', '20000000-0000-0000-0000-000000000503', '30000000-0000-0000-0000-000000000503', null, 3, 'resell', null);
  select t.rg('40000000-0000-0000-0000-000000000532', '20000000-0000-0000-0000-000000000503', '30000000-0000-0000-0000-000000000503', null, 2, 'discard', 'shop');
$q$);
select t.as_admin();
select t.take('d1', :A1);
select t.ok('15 Tách 2 dòng: lãi giảm đúng 2 × 200.000', t.d('d0', 'd1', 'pa') = -400000 and t.d('d0', 'd1', 'disc') = 400000);
select t.as_user(:O);
select t.blocked_with('16 Ghi thêm 0,5 kg (quá 5 kg đã trả): bị chặn', 'HH86_RG_QTY_TOO_MUCH', $q$
  select t.rg('40000000-0000-0000-0000-000000000533', '20000000-0000-0000-0000-000000000503', '30000000-0000-0000-0000-000000000503', null, 0.5, 'resell', null) $q$);
select t.blocked_with('17 Hỏng mà không chọn ai chịu: bị chặn', 'HH86_RG_PAYER_REQUIRED', $q$
  select t.rg('40000000-0000-0000-0000-000000000534', '20000000-0000-0000-0000-000000000502', '30000000-0000-0000-0000-000000000502', null, 0.1, 'discard', null) $q$);
select t.blocked_with('18 Số lượng 0: bị chặn', 'HH86_RG_QTY_REQUIRED', $q$
  select t.rg('40000000-0000-0000-0000-000000000535', '20000000-0000-0000-0000-000000000502', '30000000-0000-0000-0000-000000000502', null, 0, 'resell', null) $q$);

-- E. Bỏ dòng có lý do ---------------------------------------------------------------------------------------------------
select t.blocked_with('19 Bỏ dòng không lý do: bị chặn', 'HH86_RG_VOID_REASON_REQUIRED', $q$
  update public.returned_goods set void_reason = '  ' where id = '40000000-0000-0000-0000-000000000532' $q$);
select t.blocked('20 Sửa số lượng dòng đã ghi: bị chặn', $q$
  update public.returned_goods set qty = 1 where id = '40000000-0000-0000-0000-000000000532' $q$);
select t.blocked('21 Xóa dòng: bị chặn', $q$ delete from public.returned_goods where id = '40000000-0000-0000-0000-000000000532' $q$);
select t.runs('22 Chủ bỏ dòng 2 kg hỏng, có lý do', $q$
  update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '40000000-0000-0000-0000-000000000532' $q$);
select t.as_admin();
select t.take('e1', :A1);
select t.ok('23 Bỏ dòng: lãi quay lại như trước khi ghi hỏng', t.d('d0', 'e1', 'pa') = 0 and t.d('d1', 'e1', 'disc') = -400000);
select t.ok('24 Dòng đã bỏ còn giữ, có người, giờ, lý do', (
  select voided_at is not null and voided_by = :O and void_reason = 'Ghi nhầm (giả)' from public.returned_goods where id = '40000000-0000-0000-0000-000000000532'));
select t.as_user(:O);
select t.blocked_with('25 Bỏ dòng lần hai: bị chặn', 'HH86_RG_LOCKED', $q$
  update public.returned_goods set void_reason = 'Lần hai (giả)' where id = '40000000-0000-0000-0000-000000000532' $q$);
select t.runs('26 Sau khi bỏ, ghi lại được 2 kg', $q$
  select t.rg('40000000-0000-0000-0000-000000000536', '20000000-0000-0000-0000-000000000503', '30000000-0000-0000-0000-000000000503', null, 2, 'resell', null) $q$);

-- F. Quá hạn, hỏng, khách chịu (trả hàng) ---------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('27 Đơn S4 (A1) giao 3 kg × 300.000', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000504'::uuid, '10000000-0000-0000-0000-0000000000a1', 3, 300000) $q$);
select t.as_admin();
alter table public.orders disable trigger c_guard;
update public.orders set delivered_at = now() - interval '40 days', delivery_on = current_date - 40 where id = '20000000-0000-0000-0000-000000000504';
alter table public.orders enable trigger c_guard;
select t.ok('28 S4 giao 40 ngày trước (tháng đã qua): quá hạn 14 ngày', private.adjustment_is_late(t.line('20000000-0000-0000-0000-000000000504')));
create table t.m4 (d date);
insert into t.m4 select coalesce(delivery_on, (delivered_at at time zone 'Asia/Ho_Chi_Minh')::date) from public.orders where id = '20000000-0000-0000-0000-000000000504';
create function t.pa4() returns bigint language sql as $$ select t.mfd('profit_after', (select d from t.m4)) $$;
create table t.v (k text primary key, n bigint);
insert into t.v values ('debt0', private.customer_debt(:A1)), ('pa0', t.pa4()), ('disc0', t.mf('returned_discard'));
select t.as_user(:O);
select t.runs('29 Quá hạn: chủ vẫn ghi trả 1 kg Khách đổi ý (không bị chặn)', $q$
  select t.ret('30000000-0000-0000-0000-000000000504'::uuid, '20000000-0000-0000-0000-000000000504'::uuid, 1, 'changed_mind') $q$);
select t.ok('30 Trả hàng quá hạn của chủ: đã duyệt ngay', (select status = 'approved' from public.order_adjustments where id = '30000000-0000-0000-0000-000000000504'));
select t.as_admin();
insert into t.v values ('debt1', private.customer_debt(:A1)), ('pa1', t.pa4());
select t.ok('31 Trả 1 kg: công nợ giảm 300.000', (select n from t.v where k = 'debt1') - (select n from t.v where k = 'debt0') = -300000);
select t.as_user(:O);
select t.runs('31b Chủ chốt tháng của S4 (tháng đã qua)', $q$
  insert into public.month_closes (month, action) values (date_trunc('month', current_date - 40)::date, 'close') $q$);
select t.runs('32 Chủ ghi 1 kg Hỏng, khách chịu (tháng của đơn đã chốt)', $q$
  select t.rg('40000000-0000-0000-0000-000000000504', '20000000-0000-0000-0000-000000000504', '30000000-0000-0000-0000-000000000504', null, 1, 'discard', 'customer') $q$);
select t.as_admin();
insert into t.v values ('debt2', private.customer_debt(:A1)), ('pa2', t.pa4()), ('disc2', t.mf('returned_discard'));
select t.ok('33 Khách chịu: công nợ như chưa trả hàng (quay lại đúng số trước khi trả)',
  (select n from t.v where k = 'debt2') = (select n from t.v where k = 'debt0'));
select t.ok('34 Khách chịu: lãi tháng của đơn như chưa trả; không có hàng hoàn hỏng',
  (select n from t.v where k = 'pa2') = (select n from t.v where k = 'pa0') and (select n from t.v where k = 'disc2') = (select n from t.v where k = 'disc0'));
select t.ok('34b Tháng đã chốt: số đã chốt giữ nguyên; lãi ròng hiện tại cao hơn 100.000 (app hiện vàng)', (
  select t.mfd('net', (select d from t.m4)) - c.net = 100000 from public.month_closes c
   where c.month = date_trunc('month', (select d from t.m4))::date and c.action = 'close' order by c.id desc limit 1),
  (select format('chốt %s, hiện %s', c.net, t.mfd('net', (select d from t.m4))) from public.month_closes c
    where c.month = date_trunc('month', (select d from t.m4))::date order by c.id desc limit 1));
select t.ok('35 Máy chủ ghi điều chỉnh "Khách chịu hàng hỏng": +1 kg, cùng đơn giá, đã duyệt, gắn vào dòng hàng hoàn về', (
  select a.kind = 'customer_bears' and a.qty_change = 1 and a.unit_price = 300000 and a.status = 'approved' and a.goods_change = 300000
    from public.returned_goods g join public.order_adjustments a on a.id = g.charge_adjustment_id
   where g.id = '40000000-0000-0000-0000-000000000504'));
select t.as_user(:O);
select t.blocked_with('36 Chủ tự ghi điều chỉnh "Khách chịu hàng hỏng": bị chặn (chỉ máy chủ)', 'HH86_FIELD_NOT_ALLOWED', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  values (t.line('20000000-0000-0000-0000-000000000504'), 'customer_bears', 1, 'Tự ghi (giả)', 'approved') $q$);
-- Khách trả hết nợ của đơn, rồi chủ bỏ dòng khách chịu: tiền phần đó thành tiền trả trước.
select t.runs('37 A1 trả đủ nợ hiện có', $q$
  insert into public.payments (customer_id, amount, method, paid_on, status)
  values ('10000000-0000-0000-0000-0000000000a1', private.customer_debt('10000000-0000-0000-0000-0000000000a1'), 'transfer', current_date, 'confirmed') $q$);
select t.as_admin();
insert into t.v values ('cr0', t.credit(:A1));
select t.as_user(:O);
select t.runs('38 Chủ bỏ dòng khách chịu, có lý do', $q$
  update public.returned_goods set void_reason = 'Kiểm lại thấy hàng còn tốt (giả)' where id = '40000000-0000-0000-0000-000000000504' $q$);
select t.as_admin();
select t.ok('39 Bỏ dòng khách chịu: máy chủ ghi điều chỉnh trừ lại 1 kg', (
  select count(*) = 1 from public.order_adjustments
   where kind = 'customer_bears' and qty_change = -1 and status = 'approved' and order_line_id = t.line('20000000-0000-0000-0000-000000000504')));
select t.ok('40 Tiền khách đã trả cho phần đó (300.000) thành tiền trả trước', t.credit(:A1) - (select n from t.v where k = 'cr0') = 300000,
  format('trả trước tăng %s', t.credit(:A1) - (select n from t.v where k = 'cr0')));
select t.ok('41 Lãi tháng của đơn quay về như lúc vừa trả hàng', t.pa4() = (select n from t.v where k = 'pa1'));

-- G. Đổi hạn trong Cài đặt có hiệu lực ------------------------------------------------------------------------------------
select t.as_user(:K);
select t.blocked('42 Kế toán đổi hạn trả hàng: bị chặn', $q$ update public.settings set return_days = 60 where id = 1 $q$);
select t.as_user(:A);
select t.blocked('43 Bán hàng đổi hạn trả hàng: bị chặn', $q$ update public.settings set return_days = 60 where id = 1 $q$);
select t.as_user(:O);
select t.blocked('44 Hạn 0 ngày: bị chặn', $q$ update public.settings set return_days = 0 where id = 1 $q$);
select t.runs('45 Chủ đổi hạn thành 45 ngày', $q$ update public.settings set return_days = 45 where id = 1 $q$);
select t.ok('46 Hạn 45 ngày: S4 (giao 40 ngày trước) trong hạn', not private.adjustment_is_late(t.line('20000000-0000-0000-0000-000000000504')));
select t.as_user(:K);
select t.runs('47 Kế toán ghi trả 0,5 kg S4 (trong hạn 45 ngày)', $q$
  select t.ret('30000000-0000-0000-0000-000000000541'::uuid, '20000000-0000-0000-0000-000000000504'::uuid, 0.5, 'defective') $q$);
select t.ok('48 Trong hạn: kế toán duyệt ngay', (select status = 'approved' from public.order_adjustments where id = '30000000-0000-0000-0000-000000000541'));
select t.as_user(:O);
select t.runs('49 Chủ đổi hạn lại 14 ngày', $q$ update public.settings set return_days = 14 where id = 1 $q$);
select t.as_user(:K);
select t.runs('50 Kế toán ghi trả 0,5 kg S4 (quá hạn 14 ngày)', $q$
  select t.ret('30000000-0000-0000-0000-000000000542'::uuid, '20000000-0000-0000-0000-000000000504'::uuid, 0.5, 'defective') $q$);
select t.ok('51 Quá hạn: kế toán ghi thì chờ chủ duyệt', (select status = 'pending' from public.order_adjustments where id = '30000000-0000-0000-0000-000000000542'));
select t.as_admin();
select t.ok('52 Nhật ký có các lần đổi hạn trả hàng', (
  select count(*) >= 2 from public.audit_log where table_name = 'settings' and action = 'update'
     and (new_data ->> 'return_days') is distinct from (old_data ->> 'return_days')));

-- H. Đơn hủy giao không thành, hỏng, khách chịu (khoản nợ riêng) ---------------------------------------------------------------
select t.as_user(:O);
select t.runs('53 Đơn S5 (B1, thu thêm 4,5%) 2 kg × 300.000, chủ hủy: giao không thành', $q$
  select t.mk('20000000-0000-0000-0000-000000000505'::uuid, '10000000-0000-0000-0000-0000000000b1', 'T-CM-1', 2, 300000);
  update public.orders set status = 'cancelled', cancel_reason = 'Không nghe máy (giả)', cancel_reason_code = 'no_answer', cancel_kind = 'failed_delivery'
   where id = '20000000-0000-0000-0000-000000000505';
$q$);
select t.as_admin();
select t.take('h0', :B1);
select t.as_user(:O);
select t.runs('54 Chủ ghi 1 kg Hỏng, khách chịu (nguồn là đơn hủy)', $q$
  select t.rg('40000000-0000-0000-0000-000000000505', '20000000-0000-0000-0000-000000000505', null, null, 1, 'discard', 'customer') $q$);
select t.as_admin();
select t.take('h1', :B1);
select t.ok('55 Khoản nợ "Tiền hàng hỏng khách chịu": 300.000 + thu thêm 13.500', (
  select source_kind = 'damage' and goods_amount = 300000 and surcharge_amount = 13500 and order_id = '20000000-0000-0000-0000-000000000505'
    from public.receivables where returned_goods_id = '40000000-0000-0000-0000-000000000505'));
select t.ok('56 Công nợ B1 tăng 313.500', t.d('h0', 'h1', 'debt') = 313500, t.d('h0', 'h1', 'debt')::text);
select t.ok('57 Lãi tháng: doanh thu +300.000, giá vốn +200.000, lãi +100.000, không có hàng hoàn hỏng',
  t.d('h0', 'h1', 'rev') = 300000 and t.d('h0', 'h1', 'cost') = 200000 and t.d('h0', 'h1', 'pa') = 100000 and t.d('h0', 'h1', 'disc') = 0
  and t.d('h0', 'h1', 'drev') = 300000 and t.d('h0', 'h1', 'dcost') = 200000);
select t.as_user(:O);
select t.runs('58 B1 trả 100.000; chủ bỏ dòng khách chịu', $q$
  insert into public.payments (customer_id, amount, method, paid_on, status) values ('10000000-0000-0000-0000-0000000000b1', 100000, 'cash', current_date, 'confirmed');
  update public.returned_goods set void_reason = 'Khách không đồng ý (giả)' where id = '40000000-0000-0000-0000-000000000505';
$q$);
select t.as_admin();
select t.take('h2', :B1);
select t.ok('59 Bỏ dòng: khoản nợ thôi tính, công nợ về 0, 100.000 đã trả thành tiền trả trước', (
  select voided_at is not null from public.receivables where returned_goods_id = '40000000-0000-0000-0000-000000000505')
  and private.customer_debt(:B1) = 0 and t.d('h0', 'h2', 'credit') = 100000, format('nợ %s, trả trước +%s', private.customer_debt(:B1), t.d('h0', 'h2', 'credit')));
select t.ok('60 Bỏ dòng: lãi tháng quay lại như trước', t.d('h0', 'h2', 'pa') = 0 and t.d('h0', 'h2', 'rev') = 0);
select t.ok('61 Lần chuyển tiền dư ghi nguồn "damage"', (select count(*) = 1 from public.credit_releases where source = 'damage' and customer_id = :B1));

-- I. "Đưa về chưa giao" khi hàng về bị hỏng; nguồn sai ---------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('62 Đơn S6 (A1) giao 2 kg; chủ "Đưa về chưa giao"', $q$
  select t.deliver1('20000000-0000-0000-0000-000000000506'::uuid, '10000000-0000-0000-0000-0000000000a1', 2, 300000);
  insert into public.delivery_reversals (id, order_id, kind, reason, reason_code, status)
  values ('60000000-0000-0000-0000-000000000506', '20000000-0000-0000-0000-000000000506', 'undo_delivery', 'Giao lại (giả)', 'other', 'approved');
$q$);
select t.as_admin();
select t.take('i0', :A1);
select t.as_user(:O);
select t.blocked_with('63 Đơn đã xác nhận, không ghi nguồn: bị chặn', 'HH86_RG_BAD_SOURCE', $q$
  select t.rg('40000000-0000-0000-0000-000000000561', '20000000-0000-0000-0000-000000000506', null, null, 1, 'discard', 'shop') $q$);
select t.blocked_with('64 Lần trả hàng của đơn khác: bị chặn', 'HH86_RG_BAD_SOURCE', $q$
  select t.rg('40000000-0000-0000-0000-000000000562', '20000000-0000-0000-0000-000000000506', '30000000-0000-0000-0000-000000000501', null, 1, 'discard', 'shop') $q$);
select t.runs('65 Chủ ghi 1 kg Hỏng, HH86 chịu, nguồn là lần "Đưa về chưa giao"', $q$
  select t.rg('40000000-0000-0000-0000-000000000563', '20000000-0000-0000-0000-000000000506', null, '60000000-0000-0000-0000-000000000506', 1, 'discard', 'shop') $q$);
select t.as_admin();
select t.take('i1', :A1);
select t.ok('66 Đưa về chưa giao, hỏng, HH86 chịu: lãi giảm 200.000, công nợ không đổi', t.d('i0', 'i1', 'pa') = -200000 and t.d('i0', 'i1', 'debt') = 0);
select t.as_user(:O);
select t.blocked_with('67 Ghi quá 2 kg của dòng đơn: bị chặn', 'HH86_RG_QTY_TOO_MUCH', $q$
  select t.rg('40000000-0000-0000-0000-000000000564', '20000000-0000-0000-0000-000000000506', null, '60000000-0000-0000-0000-000000000506', 1.5, 'resell', null) $q$);

-- J. Phân quyền 4 vai -----------------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.blocked('68 Kế toán ghi hàng hoàn về: bị chặn', $q$
  select t.rg('40000000-0000-0000-0000-000000000571', '20000000-0000-0000-0000-000000000502', '30000000-0000-0000-0000-000000000502', null, 0.1, 'resell', null) $q$);
select t.blocked('69 Kế toán bỏ dòng: bị chặn', $q$
  update public.returned_goods set void_reason = 'Kế toán (giả)' where id = '40000000-0000-0000-0000-000000000501' $q$);
select t.ok('70 Kế toán xem hết các dòng', (select count(*) >= 8 from public.returned_goods));
select t.ok('71 Kế toán xem giá vốn qua hàm', (select unit_cost = 200000 from public.hh86_gia_von_hang_hoan() where id = '40000000-0000-0000-0000-000000000501'));
select t.blocked('72 Kế toán đọc thẳng cột giá vốn: bị chặn', $q$ select unit_cost from public.returned_goods $q$);
select t.as_user(:A);
select t.blocked('73 Bán hàng A ghi hàng hoàn về: bị chặn', $q$
  select t.rg('40000000-0000-0000-0000-000000000572', '20000000-0000-0000-0000-000000000502', '30000000-0000-0000-0000-000000000502', null, 0.1, 'resell', null) $q$);
select t.ok('74 Bán hàng A thấy dòng của khách mình (A1), không thấy của B1', (
  select count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000a1') >= 7
     and count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000b1') = 0 from public.returned_goods));
select t.ok('75 Bán hàng A thấy số lượng, tình trạng, ai chịu', (
  select qty = 1 and condition = 'discard' and payer = 'shop' from public.returned_goods where id = '40000000-0000-0000-0000-000000000501'));
select t.blocked('76 Bán hàng A đọc cột giá vốn: bị chặn', $q$ select unit_cost from public.returned_goods $q$);
select t.blocked_with('77 Bán hàng A gọi hàm giá vốn: bị chặn', 'HH86_FIELD_NOT_ALLOWED', $q$ select * from public.hh86_gia_von_hang_hoan() $q$);
select t.blocked('78 Bán hàng A tự ghi điều chỉnh "Khách chịu hàng hỏng": bị chặn', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason)
  values (t.line('20000000-0000-0000-0000-000000000501'), 'customer_bears', 1, 'Tự ghi (giả)') $q$);
select t.as_user(:BB);
select t.ok('79 Bán hàng B không thấy dòng của A1, thấy dòng của B1', (
  select count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000a1') = 0
     and count(*) filter (where customer_id = '10000000-0000-0000-0000-0000000000b1') = 1 from public.returned_goods));
select t.as_user(:M);
select t.ok('80 Marketing không thấy dòng nào', (select count(*) = 0 from public.returned_goods));
select t.blocked('81 Marketing ghi hàng hoàn về: bị chặn', $q$
  insert into public.returned_goods (order_id, adjustment_id, qty, condition)
  values ('20000000-0000-0000-0000-000000000502', '30000000-0000-0000-0000-000000000502', 0.1, 'resell') $q$);
select t.as_user(null);
select t.blocked('82 Người chưa đăng nhập đọc: bị chặn', $q$ select id from public.returned_goods $q$);
select t.as_user(:O);
select t.blocked('83 Chủ gõ tay giá vốn khi ghi: bị chặn (máy chủ tự chụp)', $q$
  insert into public.returned_goods (order_id, adjustment_id, qty, condition, unit_cost)
  values ('20000000-0000-0000-0000-000000000502', '30000000-0000-0000-0000-000000000502', 0.1, 'resell', 1) $q$);

-- K. Nhật ký ---------------------------------------------------------------------------------------------------------------
select t.as_admin();
select t.ok('84 Nhật ký có đủ 8 lần ghi và 3 lần bỏ dòng hàng hoàn về', (
  select count(*) filter (where action = 'insert') = 8 and count(*) filter (where action = 'update') = 3
    from public.audit_log where table_name = 'returned_goods' and at = now()));

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
