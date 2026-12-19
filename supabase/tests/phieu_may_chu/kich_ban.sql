-- Kịch bản bài thử "phiếu và QR do máy chủ tính" (hàm public.hh86_phieu). Chỉ dữ liệu giả, chỉ chạy trên cụm tạm của bài thử.
-- Ca: đơn đã hủy (trước và sau khi giao); người khác thu tiền giữa hai lần đọc; sửa dòng hàng rồi giao; khách có cọc, trả dư,
-- trả hàng, chiết khấu, thu thêm, hàng hỏng khách chịu; đơn chưa giao; "Đưa về chưa giao"; quyền đọc.
create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage, create on schema t to authenticated, anon;
grant all on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail) $$;
-- Gọi hàm phiếu với vai đang đặt; lỗi (kể cả hàm chưa có) trả {"error": …} để bài thử ghi KHÔNG ĐẠT thay vì dừng.
create function t.ph(oid uuid) returns jsonb language plpgsql as $$
begin
  return to_jsonb(public.hh86_phieu(oid));
exception when others then
  return jsonb_build_object('error', sqlerrm);
end $$;
create function t.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  if uid is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;
grant execute on all functions in schema t to authenticated, anon;
-- Tính lại từ bảng (chỉ để đối chiếu trong bài thử): công nợ của đơn theo receivable_balances.
create function t.rb(oid uuid) returns jsonb language sql as $$
  select to_jsonb(b) from public.receivable_balances b where b.order_id = oid and b.source_kind = 'order' and b.voided_at is null limit 1 $$;
-- Bất biến chung của một phiếu: tổng = hàng + thu thêm; còn phải thu = tổng − đã trả; QR (nếu có) đòi đúng số còn phải thu;
-- tổng các dòng (kể cả hàng hỏng khách chịu) = tiền hàng.
create function t.inv(name text, j jsonb) returns void language plpgsql as $$
declare sl bigint;
begin
  select coalesce(sum((x->>'amount')::bigint), 0) into sl from jsonb_array_elements(coalesce(j->'lines', '[]'::jsonb)) x;
  perform t.ok(name || ': gọi được hàm', j ? 'total' and not j ? 'error', j::text);
  perform t.ok(name || ': tổng = hàng + thu thêm', (j->>'total')::bigint = (j->>'goods')::bigint + (j->>'surcharge')::bigint, j::text);
  perform t.ok(name || ': còn phải thu = tổng − đã trả (có khoản phải thu)',
    not (j->>'has_receivable')::boolean or (j->>'outstanding')::bigint = (j->>'total')::bigint - (j->>'paid')::bigint, j::text);
  perform t.ok(name || ': tổng các dòng + hàng hỏng khách chịu = tiền hàng', sl + (j->>'bears_goods')::bigint = (j->>'goods')::bigint, j::text);
  perform t.ok(name || ': QR đòi đúng số còn phải thu', not coalesce((j->>'qr')::boolean, false) or (j->>'qr_amount')::bigint = (j->>'outstanding')::bigint, j::text);
end $$;

\set OWNER '''00000000-0000-0000-0000-00000000000a'''
\set ACC '''00000000-0000-0000-0000-00000000000b'''
\set SALES '''00000000-0000-0000-0000-00000000000c'''
\set A1 '''10000000-0000-0000-0000-0000000000a1'''
-- Khách A2 thu thêm 4,5%, của bán hàng; khách A3 của chủ (bán hàng không xem được).
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a2', 'KH-T02', 'Nhà hàng Mẫu A2', 't_rest', :SALES, '0900 000 102', 'active', 450),
  ('10000000-0000-0000-0000-0000000000a3', 'KH-T03', 'Nhà hàng Mẫu A3', 't_rest', :OWNER, '0900 000 103', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-TOM-1', 'Tôm (giả)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-TOM-1', 30000, '2026-01-01');

-- ===== Ca 1: đơn chưa giao, rồi hủy (trước khi giao) =====
select t.as_user(:OWNER);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000101', :A1, 'draft');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-000000000101', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000101';
select t.inv('1a chưa giao', t.ph('20000000-0000-0000-0000-000000000101'));
select t.ok('1a chưa giao: không có QR', (t.ph('20000000-0000-0000-0000-000000000101')->>'qr')::boolean = false);
update public.orders set status = 'cancelled', cancel_reason = 'Khách đổi ý (giả)', cancel_reason_code = 'changed_mind', cancel_kind = 'before_delivery'
 where id = '20000000-0000-0000-0000-000000000101';
select t.ok('1b hủy trước khi giao: trạng thái đã hủy, không có QR, không còn phải thu',
  (select j->>'status' = 'cancelled' and (j->>'qr')::boolean = false and (j->>'outstanding')::bigint = 0 from (select t.ph('20000000-0000-0000-0000-000000000101') j) z),
  t.ph('20000000-0000-0000-0000-000000000101')::text);

-- ===== Ca 2: đơn đã giao rồi "Hủy cả đơn" =====
select public.t_giao_don('20000000-0000-0000-0000-000000000102');
select t.ok('2a đã giao: có QR 100.000', (select (j->>'qr')::boolean and (j->>'qr_amount')::bigint = 100000 from (select t.ph('20000000-0000-0000-0000-000000000102') j) z),
  t.ph('20000000-0000-0000-0000-000000000102')::text);
insert into public.delivery_reversals (order_id, kind, reason, reason_code, cancel_kind, status)
  values ('20000000-0000-0000-0000-000000000102', 'cancel_order', 'Giao nhầm (giả)', 'changed_mind', 'failed_delivery', 'approved');
select t.inv('2b đã hủy sau giao', t.ph('20000000-0000-0000-0000-000000000102'));
select t.ok('2b đã hủy sau giao: không có QR, không có khoản phải thu',
  (select j->>'status' = 'cancelled' and (j->>'qr')::boolean = false and (j->>'has_receivable')::boolean = false from (select t.ph('20000000-0000-0000-0000-000000000102') j) z),
  t.ph('20000000-0000-0000-0000-000000000102')::text);

-- ===== Ca 3: người khác thu tiền giữa hai lần đọc =====
select public.t_giao_don_kg('20000000-0000-0000-0000-000000000103', 3);
create table t.doc1 as select t.ph('20000000-0000-0000-0000-000000000103') j;
select t.ok('3a lần đọc 1: còn phải thu 300.000', (select (j->>'outstanding')::bigint = 300000 from t.doc1), (select j::text from t.doc1));
select t.as_user(:ACC);
insert into public.payments (customer_id, order_id, amount, method, status) values (:A1, '20000000-0000-0000-0000-000000000103', 120000, 'cash', 'confirmed');
select t.as_user(:OWNER);
select t.inv('3b lần đọc 2', t.ph('20000000-0000-0000-0000-000000000103'));
select t.ok('3b lần đọc 2 (sau khi kế toán thu 120.000): đã trả 120.000, còn 180.000, QR đòi 180.000',
  (select (j->>'paid')::bigint = 120000 and (j->>'outstanding')::bigint = 180000 and (j->>'qr_amount')::bigint = 180000 from (select t.ph('20000000-0000-0000-0000-000000000103') j) z),
  t.ph('20000000-0000-0000-0000-000000000103')::text);
select t.ok('3b còn phải thu đúng bằng công nợ của đơn',
  (t.ph('20000000-0000-0000-0000-000000000103')->>'outstanding')::bigint = (t.rb('20000000-0000-0000-0000-000000000103')->>'total_outstanding')::bigint);

-- ===== Ca 4: sửa dòng hàng rồi giao =====
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000104', :A1, 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('30000000-0000-0000-0000-000000000141', '20000000-0000-0000-0000-000000000104', 'T-CM-1', 2, 100000, 'manual'),
  ('30000000-0000-0000-0000-000000000142', '20000000-0000-0000-0000-000000000104', 'T-TOM-1', 1, 50000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000104';
update public.order_lines set qty_ordered = 3, unit_price = 90000 where id = '30000000-0000-0000-0000-000000000141';
update public.order_lines set removed_at = now() where id = '30000000-0000-0000-0000-000000000142';
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-000000000104', 'T-TOM-1', 2, 40000, 'manual');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000104';
select t.inv('4 sửa dòng rồi giao', t.ph('20000000-0000-0000-0000-000000000104'));
select t.ok('4 sửa dòng rồi giao: hai dòng 3 kg × 90.000 và 2 kg × 40.000 (không có dòng đã bỏ), tổng 350.000',
  (select jsonb_array_length(j->'lines') = 2 and (j->'lines'->0->>'qty')::numeric = 3 and (j->'lines'->0->>'price')::bigint = 90000
          and (j->'lines'->1->>'sku') = 'T-TOM-1' and (j->'lines'->1->>'qty')::numeric = 2 and (j->>'total')::bigint = 350000
     from (select t.ph('20000000-0000-0000-0000-000000000104') j) z), t.ph('20000000-0000-0000-0000-000000000104')::text);

-- ===== Ca 5: thu thêm 4,5%, chiết khấu, cọc, trả hàng, hàng hỏng khách chịu, trả dư =====
insert into public.orders (id, customer_id, status, discount_total) values ('20000000-0000-0000-0000-000000000105', '10000000-0000-0000-0000-0000000000a2', 'draft', 10000);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('30000000-0000-0000-0000-000000000151', '20000000-0000-0000-0000-000000000105', 'T-CM-1', 2, 100000, 'manual'),
  ('30000000-0000-0000-0000-000000000152', '20000000-0000-0000-0000-000000000105', 'T-TOM-1', 1, 50000, 'manual');
-- Khách đặt cọc 30.000 trước khi giao.
insert into public.payments (id, customer_id, order_id, amount, method, status, is_deposit)
  values ('40000000-0000-0000-0000-000000000151', '10000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-000000000105', 30000, 'cash', 'confirmed', true);
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000105';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000105';
select t.inv('5a giao (chiết khấu, thu thêm)', t.ph('20000000-0000-0000-0000-000000000105'));
select t.ok('5a giao: hàng 240.000 (250.000 − chiết khấu 10.000), thu thêm 10.800, tổng 250.800',
  (select (j->>'goods')::bigint = 240000 and (j->>'surcharge')::bigint = 10800 and (j->>'total')::bigint = 250800 from (select t.ph('20000000-0000-0000-0000-000000000105') j) z),
  t.ph('20000000-0000-0000-0000-000000000105')::text);
insert into public.deposit_uses (payment_id, amount, order_id, status) values ('40000000-0000-0000-0000-000000000151', 30000, '20000000-0000-0000-0000-000000000105', 'approved');
select t.inv('5b trừ cọc 30.000', t.ph('20000000-0000-0000-0000-000000000105'));
select t.ok('5b trừ cọc: đã trả 30.000, còn 220.800',
  (select (j->>'paid')::bigint = 30000 and (j->>'outstanding')::bigint = 220800 and (j->>'qr_amount')::bigint = 220800 from (select t.ph('20000000-0000-0000-0000-000000000105') j) z),
  t.ph('20000000-0000-0000-0000-000000000105')::text);
-- Trả 1 kg mực, hàng hỏng, khách chịu 0,5 kg.
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-000000000151', '30000000-0000-0000-0000-000000000151', 'return', -1, 'Hàng lỗi (giả)', 'defective', 'approved');
insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer)
  values ('20000000-0000-0000-0000-000000000105', '30000000-0000-0000-0000-000000000151', '50000000-0000-0000-0000-000000000151', 0.5, 'discard', 'customer');
select t.inv('5c trả hàng, hàng hỏng khách chịu', t.ph('20000000-0000-0000-0000-000000000105'));
select t.ok('5c trả hàng: dòng mực còn 1 kg; có phần hàng hỏng khách chịu > 0; còn phải thu = công nợ',
  (select exists (select 1 from jsonb_array_elements(j->'lines') x where x->>'sku' = 'T-CM-1' and (x->>'qty')::numeric = 1)
          and (j->>'bears_goods')::bigint > 0
          and (j->>'outstanding')::bigint = (t.rb('20000000-0000-0000-0000-000000000105')->>'total_outstanding')::bigint
     from (select t.ph('20000000-0000-0000-0000-000000000105') j) z), t.ph('20000000-0000-0000-0000-000000000105')::text);
-- Khách trả dư 500.000: đơn hết nợ, phần dư thành tiền trả trước.
insert into public.payments (customer_id, order_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-000000000105', 500000, 'transfer', 'confirmed');
select t.inv('5d trả dư', t.ph('20000000-0000-0000-0000-000000000105'));
select t.ok('5d trả dư: còn phải thu 0, không có QR',
  (select (j->>'outstanding')::bigint = 0 and (j->>'qr')::boolean = false and j->'qr_amount' = 'null'::jsonb from (select t.ph('20000000-0000-0000-0000-000000000105') j) z),
  t.ph('20000000-0000-0000-0000-000000000105')::text);

-- ===== Ca 6: "Đưa về chưa giao" =====
select public.t_giao_don('20000000-0000-0000-0000-000000000106');
insert into public.delivery_reversals (order_id, kind, reason, reason_code, status)
  values ('20000000-0000-0000-0000-000000000106', 'undo_delivery', 'Giao nhầm ngày (giả)', 'other', 'approved');
select t.ok('6 đưa về chưa giao: không có QR, không có khoản phải thu',
  (select j->>'status' = 'confirmed' and (j->>'qr')::boolean = false and (j->>'has_receivable')::boolean = false from (select t.ph('20000000-0000-0000-0000-000000000106') j) z),
  t.ph('20000000-0000-0000-0000-000000000106')::text);

-- ===== Ca 7: quyền đọc =====
select public.t_giao_don('20000000-0000-0000-0000-000000000107');
reset role;
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000108', '10000000-0000-0000-0000-0000000000a3', 'draft');
select t.as_user(:SALES);
select t.ok('7a bán hàng xem phiếu khách của mình', not (t.ph('20000000-0000-0000-0000-000000000107') ? 'error'), t.ph('20000000-0000-0000-0000-000000000107')::text);
select t.ok('7b bán hàng không xem được phiếu khách của người khác', t.ph('20000000-0000-0000-0000-000000000108')->>'error' like '%HH86_NOT_ALLOWED%', t.ph('20000000-0000-0000-0000-000000000108')::text);
select t.ok('7c đơn không có: cùng lỗi không có quyền', t.ph('20000000-0000-0000-0000-0000000009ff')->>'error' like '%HH86_NOT_ALLOWED%');
select t.as_user(null);
-- Codex 0514ca9..2316084 lỗi 6: kiểm ĐÚNG lỗi quyền (anon không có quyền EXECUTE), không chấp nhận mọi lỗi.
select t.ok('7d chưa đăng nhập: bị từ chối vì không có quyền gọi hàm', t.ph('20000000-0000-0000-0000-000000000107')->>'error' like 'permission denied for function hh86_phieu%',
  t.ph('20000000-0000-0000-0000-000000000107')::text);
reset role;
select t.ok('7e anon và public không có quyền EXECUTE', not has_function_privilege('anon', 'public.hh86_phieu(uuid)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(p.proacl) x where p.proname = 'hh86_phieu' and x.grantee = 0 and x.privilege_type = 'EXECUTE'));
-- Marketing: không xem phiếu (cùng lỗi không có quyền).
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'marketing@vidu.test'), ('00000000-0000-0000-0000-00000000000e', 'banhang.khoa@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000d', 'Marketing (giả)', 'marketing');
select t.as_user('00000000-0000-0000-0000-00000000000d');
select t.ok('7f marketing không xem được phiếu', t.ph('20000000-0000-0000-0000-000000000107')->>'error' like '%HH86_NOT_ALLOWED%', t.ph('20000000-0000-0000-0000-000000000107')::text);
-- Tài khoản bị khóa: bán hàng (chủ của khách A1) bị khóa thì không xem được phiếu của khách mình nữa.
reset role;
update public.profiles set is_active = false where id = :SALES;
select t.as_user(:SALES);
select t.ok('7g tài khoản bị khóa không xem được phiếu', t.ph('20000000-0000-0000-0000-000000000107')->>'error' like '%HH86_NOT_ALLOWED%', t.ph('20000000-0000-0000-0000-000000000107')::text);
reset role;
update public.profiles set is_active = true where id = :SALES;
select t.as_user(:SALES);
select t.ok('7h mở khóa lại: xem được', not (t.ph('20000000-0000-0000-0000-000000000107') ? 'error'), t.ph('20000000-0000-0000-0000-000000000107')::text);

-- ===== Ca 9, 10: đổi giá tách khỏi chiết khấu (Codex 0514ca9..2316084 lỗi 5) =====
-- Phiếu: tiền hàng theo giá (các mức còn hàng) + đổi giá + hàng hỏng khách chịu − chiết khấu = tiền hàng; chiết khấu không bao giờ âm.
create function t.split(name text, j jsonb, pc bigint, disc bigint) returns void language plpgsql as $$
declare g bigint;
begin
  select coalesce(sum((x->>'gross')::bigint), 0) into g from jsonb_array_elements(coalesce(j->'lines', '[]'::jsonb)) x where (x->>'qty')::numeric <> 0;
  perform t.ok(name || ': có số đổi giá riêng = ' || pc, (j->>'price_change')::bigint = pc, j::text);
  perform t.ok(name || ': chiết khấu = ' || disc || ' (không âm)', (j->>'discount_applied')::bigint = disc and (j->>'discount_applied')::bigint >= 0, j::text);
  perform t.ok(name || ': hàng theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu = tiền hàng',
    g + (j->>'price_change')::bigint + (j->>'bears_goods')::bigint - (j->>'discount_applied')::bigint = (j->>'goods')::bigint, j::text);
  perform t.ok(name || ': mọi dòng có đơn giá', not exists (select 1 from jsonb_array_elements(j->'lines') x where (x->>'qty')::numeric <> 0 and x->'price' = 'null'::jsonb), j::text);
end $$;
select t.as_user(:OWNER);
insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('20000000-0000-0000-0000-000000000109', :A1, 'draft', private.vn_today(), 10000);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000109', '20000000-0000-0000-0000-000000000109', 'T-CM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000109';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000109';
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('30000000-0000-0000-0000-000000000109', 'price_change', 20000, 'Đổi giá (giả)', 'approved');
select t.inv('9 tăng giá + chiết khấu', t.ph('20000000-0000-0000-0000-000000000109'));
select t.split('9 tăng giá + chiết khấu', t.ph('20000000-0000-0000-0000-000000000109'), 20000, 10000);
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-000000000110', :A1, 'draft', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000110', '20000000-0000-0000-0000-000000000110', 'T-CM-1', 1, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000110';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000110';
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('30000000-0000-0000-0000-000000000110', 'price_change', -30000, 'Đổi giá (giả)', 'approved');
select t.inv('10 giảm giá, không chiết khấu', t.ph('20000000-0000-0000-0000-000000000110'));
select t.split('10 giảm giá, không chiết khấu', t.ph('20000000-0000-0000-0000-000000000110'), -30000, 0);
-- ===== Ca 11: đổi giá rồi trả hàng (Codex soát 2316084..0785853 lỗi 4) =====
-- Giao 2 kg × 100.000, đổi giá ±20.000, trả 1 kg: đổi giá còn hiệu lực ±10.000, chiết khấu 0 (không sinh chiết khấu giả).
create function t.pc_ret(oid uuid, lid uuid, pcv bigint, disc bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on, discount_total) values (oid, '10000000-0000-0000-0000-0000000000a1', 'draft', private.vn_today(), disc);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (lid, oid, 'T-CM-1', 2, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (lid, 'price_change', pcv, 'Đổi giá (giả)', 'approved');
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values (lid, 'return', -1, 'Hàng lỗi (giả)', 'defective', 'approved');
end $$;
select t.pc_ret('20000000-0000-0000-0000-000000000111', '30000000-0000-0000-0000-000000000111', 20000, 0);
select t.inv('11a tăng giá 20.000 rồi trả 1 kg', t.ph('20000000-0000-0000-0000-000000000111'));
select t.split('11a tăng giá 20.000 rồi trả 1 kg', t.ph('20000000-0000-0000-0000-000000000111'), 10000, 0);
select t.pc_ret('20000000-0000-0000-0000-000000000112', '30000000-0000-0000-0000-000000000112', -20000, 0);
select t.inv('11b giảm giá 20.000 rồi trả 1 kg', t.ph('20000000-0000-0000-0000-000000000112'));
select t.split('11b giảm giá 20.000 rồi trả 1 kg', t.ph('20000000-0000-0000-0000-000000000112'), -10000, 0);
select t.pc_ret('20000000-0000-0000-0000-000000000113', '30000000-0000-0000-0000-000000000113', 20000, 10000);
select t.inv('11c chiết khấu 10.000, tăng giá 20.000, trả 1 kg', t.ph('20000000-0000-0000-0000-000000000113'));
select t.split('11c chiết khấu 10.000, tăng giá 20.000, trả 1 kg', t.ph('20000000-0000-0000-0000-000000000113'), 10000, 5000);
select t.pc_ret('20000000-0000-0000-0000-000000000114', '30000000-0000-0000-0000-000000000114', -20000, 10000);
select t.inv('11d chiết khấu 10.000, giảm giá 20.000, trả 1 kg', t.ph('20000000-0000-0000-0000-000000000114'));
select t.split('11d chiết khấu 10.000, giảm giá 20.000, trả 1 kg', t.ph('20000000-0000-0000-0000-000000000114'), -10000, 5000);

-- 11e (bộ ngẫu nhiên R10, 18/12/2026): yêu cầu trả 1 chờ duyệt, đổi giá +20.000 duyệt TRƯỚC, rồi mới duyệt lần trả (lần trả lấy theo
-- giá đã đổi, mang theo 1/3 phần đổi giá), rồi đổi giá −45.000. Đơn không chiết khấu: chiết khấu phải 0 (mã trước ra 6.667).
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-000000000115', :A1, 'draft', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000115', '20000000-0000-0000-0000-000000000115', 'T-CM-1', 3, 45000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000115';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000115';
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-000000000115', '30000000-0000-0000-0000-000000000115', 'return', -1, 'Hàng lỗi (giả)', 'defective', 'pending');
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('30000000-0000-0000-0000-000000000115', 'price_change', 20000, 'Đổi giá (giả)', 'approved');
update public.order_adjustments set status = 'approved' where id = '50000000-0000-0000-0000-000000000115';
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('30000000-0000-0000-0000-000000000115', 'price_change', -45000, 'Đổi giá (giả)', 'approved');
select t.inv('11e đổi giá trước lần trả duyệt sau', t.ph('20000000-0000-0000-0000-000000000115'));
select t.split('11e đổi giá trước lần trả duyệt sau', t.ph('20000000-0000-0000-0000-000000000115'), -31667, 0);

-- ===== Ca 13: lệch làm tròn KHÔNG phải đổi giá hay chiết khấu (Codex 0785853..27d793e lỗi 9) =====
-- 0,5 kg × 101 đ = 50,5 -> 51 đ; trả 0,2 kg: còn 0,3 kg, tiền sau điều chỉnh round(51 × 0,3/0,5) = 31, tiền theo giá round(0,3 × 101) = 30.
-- Lịch sử không có đổi giá: đổi giá phải 0, chiết khấu 0; phần lệch 1 đ là "làm tròn" (khóa rounding), đủ từng đồng.
create function t.round_case(name text, j jsonb, pc bigint, disc bigint, rnd bigint) returns void language plpgsql as $$
declare g bigint;
begin
  select coalesce(sum((x->>'gross')::bigint), 0) into g from jsonb_array_elements(coalesce(j->'lines', '[]'::jsonb)) x where (x->>'qty')::numeric <> 0;
  perform t.ok(name || ': đổi giá = ' || pc || ' (không suy ra từ làm tròn)', (j->>'price_change')::bigint = pc, j::text);
  perform t.ok(name || ': chiết khấu = ' || disc || ' (dựng theo lịch sử điều chỉnh)', (j->>'discount_applied')::bigint = disc, j::text);
  perform t.ok(name || ': lệch làm tròn riêng = ' || rnd, (j->>'rounding')::bigint is not distinct from rnd, j::text);
  perform t.ok(name || ': hàng theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu + làm tròn = tiền hàng',
    g + (j->>'price_change')::bigint + (j->>'bears_goods')::bigint - (j->>'discount_applied')::bigint + coalesce((j->>'rounding')::bigint, 0) = (j->>'goods')::bigint, j::text);
end $$;
select t.as_user(:OWNER);
insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-000000000131', :A1, 'draft', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000131', '20000000-0000-0000-0000-000000000131', 'T-CM-1', 0.5, 101, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000131';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000131';
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('30000000-0000-0000-0000-000000000131', 'return', -0.2, 'Hàng lỗi (giả)', 'defective', 'approved');
select t.inv('13a làm tròn, không đổi giá', t.ph('20000000-0000-0000-0000-000000000131'));
select t.round_case('13a làm tròn, không đổi giá', t.ph('20000000-0000-0000-0000-000000000131'), 0, 0, 1);
-- 13b: 3 kg × 100.000, chiết khấu 10.000, trả 1 kg: chiết khấu còn lại theo tỷ lệ gốc = round(10.000 × 2/3) = 6.667, không đổi giá.
insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('20000000-0000-0000-0000-000000000132', :A1, 'draft', private.vn_today(), 10000);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000132', '20000000-0000-0000-0000-000000000132', 'T-CM-1', 3, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000132';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000132';
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('30000000-0000-0000-0000-000000000132', 'return', -1, 'Hàng lỗi (giả)', 'defective', 'approved');
select t.inv('13b chiết khấu theo tỷ lệ gốc sau trả hàng', t.ph('20000000-0000-0000-0000-000000000132'));
select t.round_case('13b chiết khấu theo tỷ lệ gốc sau trả hàng', t.ph('20000000-0000-0000-0000-000000000132'), 0, 6667, 0);
-- 13c: 0,5 kg × 101 đ, chiết khấu 1 đ, trả 0,2 kg: chiết khấu còn round(1 × 0,3/0,5) = 1 (tỷ lệ gốc), đổi giá 0, phần lệch là làm tròn.
insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('20000000-0000-0000-0000-000000000133', :A1, 'draft', private.vn_today(), 1);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000133', '20000000-0000-0000-0000-000000000133', 'T-CM-1', 0.5, 101, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000133';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000133';
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('30000000-0000-0000-0000-000000000133', 'return', -0.2, 'Hàng lỗi (giả)', 'defective', 'approved');
select t.inv('13c chiết khấu 1 đ + làm tròn', t.ph('20000000-0000-0000-0000-000000000133'));
select t.round_case('13c chiết khấu 1 đ + làm tròn', t.ph('20000000-0000-0000-0000-000000000133'), 0, 1, (select (t.ph('20000000-0000-0000-0000-000000000133')->>'goods')::bigint - 30 + 1));

-- ===== Ca 14: chiết khấu còn hiệu lực dựng theo lịch sử, kể cả hàng ghi thêm bằng Sửa ghi sai (Codex 27d793e..70a3fe3 lỗi 6) =====
-- 14a: 2 × 120.000, chiết khấu 1.000; Sửa ghi sai thêm 1 × 120.000 (adjust_amounts trừ chiết khấu 500): chiết khấu trên phiếu 1.500,
--      làm tròn 0 (trước: chiết khấu 1.000, làm tròn −500).
insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('20000000-0000-0000-0000-000000000141', :A1, 'draft', private.vn_today(), 1000);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000191', '20000000-0000-0000-0000-000000000141', 'T-CM-1', 2, 120000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000141';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000141';
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('30000000-0000-0000-0000-000000000191', 'entry_fix', 'T-CM-1', 120000, 1, 'Ghi thêm (giả)', 'approved');
select t.inv('14a Sửa ghi sai thêm hàng có chiết khấu', t.ph('20000000-0000-0000-0000-000000000141'));
select t.round_case('14a Sửa ghi sai thêm hàng có chiết khấu', t.ph('20000000-0000-0000-0000-000000000141'), 0, 1500, 0);
-- 14b: chiết khấu 100%: 2 × 50.000, chiết khấu 100.000; ghi thêm 1 (tiền 0); trả 0,5: còn 2,5 kg, tiền 0, chiết khấu = tiền theo giá 125.000,
--      làm tròn 0 (trước: chiết khấu 100.000, làm tròn −25.000).
insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('20000000-0000-0000-0000-000000000142', :A1, 'draft', private.vn_today(), 100000);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('30000000-0000-0000-0000-000000000192', '20000000-0000-0000-0000-000000000142', 'T-CM-1', 2, 50000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000142';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000142';
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('30000000-0000-0000-0000-000000000192', 'entry_fix', 'T-CM-1', 50000, 1, 'Ghi thêm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('30000000-0000-0000-0000-000000000192', 'return', -0.5, 'Hàng lỗi (giả)', 'defective', 'approved');
select t.inv('14b chiết khấu 100% + ghi thêm + trả', t.ph('20000000-0000-0000-0000-000000000142'));
select t.round_case('14b chiết khấu 100% + ghi thêm + trả', t.ph('20000000-0000-0000-0000-000000000142'), 0, 125000, 0);
select t.ok('14b tiền hàng 0', (t.ph('20000000-0000-0000-0000-000000000142')->>'goods')::bigint = 0);
-- 14c: 14a rồi trả 1,5: chiết khấu giảm theo cùng tỷ lệ với tiền mức (1.500 × 1,5/3 = 750), làm tròn chỉ vài đồng.
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('30000000-0000-0000-0000-000000000191', 'return', -1.5, 'Hàng lỗi (giả)', 'defective', 'approved');
select t.inv('14c Sửa ghi sai thêm rồi trả', t.ph('20000000-0000-0000-0000-000000000141'));
select t.round_case('14c Sửa ghi sai thêm rồi trả', t.ph('20000000-0000-0000-0000-000000000141'), 0, 750, 0);

-- ===== Ca 12: hai đường tạo khoản phải thu hàng hỏng khách chịu (quy tắc A1; Codex soát 2316084..0785853 lỗi 9) =====
-- (a) ghi thẳng ở lần "Hủy việc giao": mỗi dòng tạo ngay một khoản, KHÔNG có chốt "lớn hơn 0" (đơn giá 0 đ → khoản 0 đ).
-- (b) từ lần trả hàng trước đó: chỉ khi việc giao bị hủy mới tách khoản riêng, và CHỈ tạo khi lớn hơn 0.
create function t.order1(oid uuid, lid uuid, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, '10000000-0000-0000-0000-0000000000a1', 'draft', private.vn_today());
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (lid, oid, 'T-CM-1', qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
create function t.dmg(oid uuid) returns table (n bigint, g bigint) language sql as $$
  select count(*), coalesce(sum(goods_amount), 0) from public.receivables where order_id = oid and source_kind = 'damage' and voided_at is null $$;
select t.order1('20000000-0000-0000-0000-000000000121', '30000000-0000-0000-0000-000000000121', 1, 0);
insert into public.delivery_reversals (id, order_id, kind, reason, reason_code, status)
  values ('40000000-0000-0000-0000-000000000121', '20000000-0000-0000-0000-000000000121', 'undo_delivery', 'Hàng quay về (giả)', 'other', 'approved');
insert into public.returned_goods (order_id, reversal_id, order_line_id, qty, condition, payer)
  values ('20000000-0000-0000-0000-000000000121', '40000000-0000-0000-0000-000000000121', '30000000-0000-0000-0000-000000000121', 1, 'discard', 'customer');
select t.ok('12a đường (a), đơn giá 0 đ: tạo đúng một khoản hàng hỏng 0 đ (không có chốt lớn hơn 0)',
  (select n = 1 and g = 0 from t.dmg('20000000-0000-0000-0000-000000000121')), (select format('%s khoản, %s đ', n, g) from t.dmg('20000000-0000-0000-0000-000000000121')));
select t.order1('20000000-0000-0000-0000-000000000122', '30000000-0000-0000-0000-000000000122', 1, 100000);
insert into public.delivery_reversals (id, order_id, kind, reason, reason_code, status)
  values ('40000000-0000-0000-0000-000000000122', '20000000-0000-0000-0000-000000000122', 'undo_delivery', 'Hàng quay về (giả)', 'other', 'approved');
insert into public.returned_goods (order_id, reversal_id, order_line_id, qty, condition, payer)
  values ('20000000-0000-0000-0000-000000000122', '40000000-0000-0000-0000-000000000122', '30000000-0000-0000-0000-000000000122', 1, 'discard', 'customer');
select t.ok('12b đường (a), 1 kg × 100.000: tạo đúng một khoản 100.000',
  (select n = 1 and g = 100000 from t.dmg('20000000-0000-0000-0000-000000000122')), (select format('%s khoản, %s đ', n, g) from t.dmg('20000000-0000-0000-0000-000000000122')));
select t.order1('20000000-0000-0000-0000-000000000123', '30000000-0000-0000-0000-000000000123', 2, 0);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-000000000123', '30000000-0000-0000-0000-000000000123', 'return', -1, 'Hàng lỗi (giả)', 'defective', 'approved');
insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer)
  values ('20000000-0000-0000-0000-000000000123', '30000000-0000-0000-0000-000000000123', '50000000-0000-0000-0000-000000000123', 1, 'discard', 'customer');
select t.ok('12c đường (b), đơn còn giao: chưa có khoản riêng', (select n = 0 from t.dmg('20000000-0000-0000-0000-000000000123')));
insert into public.delivery_reversals (order_id, kind, reason, reason_code, cancel_kind, status)
  values ('20000000-0000-0000-0000-000000000123', 'cancel_order', 'Hủy (giả)', 'changed_mind', 'failed_delivery', 'approved');
select t.ok('12d đường (b), đơn giá 0 đ, hủy cả đơn: phần khách chịu 0 đ nên KHÔNG tạo khoản',
  (select n = 0 from t.dmg('20000000-0000-0000-0000-000000000123')), (select format('%s khoản, %s đ', n, g) from t.dmg('20000000-0000-0000-0000-000000000123')));
select t.order1('20000000-0000-0000-0000-000000000124', '30000000-0000-0000-0000-000000000124', 2, 100000);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-000000000124', '30000000-0000-0000-0000-000000000124', 'return', -1, 'Hàng lỗi (giả)', 'defective', 'approved');
insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer)
  values ('20000000-0000-0000-0000-000000000124', '30000000-0000-0000-0000-000000000124', '50000000-0000-0000-0000-000000000124', 1, 'discard', 'customer');
select t.ok('12e đường (b), 100.000/kg, đơn còn giao: chưa có khoản riêng', (select n = 0 from t.dmg('20000000-0000-0000-0000-000000000124')));
insert into public.delivery_reversals (order_id, kind, reason, reason_code, cancel_kind, status)
  values ('20000000-0000-0000-0000-000000000124', 'cancel_order', 'Hủy (giả)', 'changed_mind', 'failed_delivery', 'approved');
select t.ok('12f đường (b), 100.000/kg, hủy cả đơn: tạo đúng một khoản 100.000',
  (select n = 1 and g = 100000 from t.dmg('20000000-0000-0000-0000-000000000124')), (select format('%s khoản, %s đ', n, g) from t.dmg('20000000-0000-0000-0000-000000000124')));

reset role;
select t.ok('8 hàm chỉ đọc: khai báo STABLE, không ghi', (select provolatile = 's' from pg_proc where proname = 'hh86_phieu'));
