-- Bộ thử soát chéo đợt Codex (14/12/2026): các mục Codex báo sau bản 3c6bff5. Mỗi mục có ca tái hiện trước khi sửa.
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả; ROLLBACK ở cuối. Mọi tên, số tiền là giả.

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
-- Ca cần đơn giao ngày cũ: giả lập máy chủ ghi thay (như chuyển dữ liệu cũ), vẫn biết người giao.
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
  update public.orders set status = 'delivered' where id = oid;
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

-- Khách có khoản thu thêm 4,5%, để thử chiết khấu và khoản thu thêm.
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a2', 'KH-T02', 'Nhà hàng Mẫu A2', 't_rest', :A, '0900 000 102', 'active', 450);
\set A2 '''10000000-0000-0000-0000-0000000000a2'''
-- Số lượng còn lại của một sản phẩm trong đơn: số đã giao + điều chỉnh đã duyệt.
create function t.qty(oid uuid, s text) returns numeric language sql as $$ select private.order_sku_qty(oid, s) $$;
grant execute on function t.qty(uuid, text) to authenticated;
-- Thêm một điều chỉnh số lượng (người đang đăng nhập).
create function t.adj(oid uuid, k text, q numeric, st text default 'approved') returns void language plpgsql as $$
begin
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status, reason_code)
  values (t.line1(oid), k, q, 'Lý do giả', st, case when k = 'return' then 'changed_mind' end);
end $$;
grant execute on function t.adj(uuid, text, numeric, text) to authenticated;


-- ===== Codex mục 3: hàng hỏng khách chịu hoàn nguyên đúng phần tiền hàng, chiết khấu, thu thêm ==========================
-- Đơn 5 kg × 200.000 = 1.000.000, chiết khấu 100.000 → tiền hàng 900.000, thu thêm 4,5% = 40.500, khách nợ 940.500.
select t.as_admin();
create function t.rg_kh(oid uuid, q numeric) returns uuid language plpgsql as $$
declare gid uuid := gen_random_uuid();
begin
  insert into public.returned_goods (id, order_id, adjustment_id, qty, condition, payer, note)
  values (gid, oid, (select a.id from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                      where l.order_id = oid and a.kind = 'return' order by a.created_at limit 1), q, 'discard', 'customer', 'Rã đông (giả)');
  return gid;
end $$;
grant execute on function t.rg_kh(uuid, numeric) to authenticated;
create function t.mk_ck(oid uuid) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, discount_total) values (oid, '10000000-0000-0000-0000-0000000000a2', 'draft', 0);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', 5, 200000, 'manual');
  update public.orders set discount_total = 100000 where id = oid;
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
end $$;
grant execute on function t.mk_ck(uuid) to authenticated;
select t.as_user(:O);
select t.mk_ck('20000000-0000-0000-0000-00000000c031');
select t.ok('C3.01 Đơn chiết khấu: khách nợ 940.500', t.out('20000000-0000-0000-0000-00000000c031') = 940500, t.out('20000000-0000-0000-0000-00000000c031')::text);
select t.runs('C3.02 Khách trả hết 5 kg', $q$ select t.adj('20000000-0000-0000-0000-00000000c031', 'return', -5) $q$);
select t.ok('C3.03 Trả hết: nợ của đơn = 0', t.out('20000000-0000-0000-0000-00000000c031') = 0, t.out('20000000-0000-0000-0000-00000000c031')::text);
select t.runs('C3.04 Ghi hàng về hỏng 5 kg, khách chịu', $q$ select t.rg_kh('20000000-0000-0000-0000-00000000c031', 5) $q$);
select t.ok('C3.05 Khách chịu cả 5 kg: nợ như chưa trả = 940.500 (không phải 1.045.000)', t.out('20000000-0000-0000-0000-00000000c031') = 940500,
  t.out('20000000-0000-0000-0000-00000000c031')::text);
-- Chịu từng phần: 2 kg rồi 3 kg, rồi bỏ dòng 2 kg.
select t.mk_ck('20000000-0000-0000-0000-00000000c032');
select t.adj('20000000-0000-0000-0000-00000000c032', 'return', -5);
select t.as_admin();
create table t.g (k text, id uuid);
grant select, insert on t.g to authenticated;
select t.as_user(:O);
insert into t.g select 'g2', t.rg_kh('20000000-0000-0000-0000-00000000c032', 2);
-- 2/5 của 900.000 = 360.000; thu thêm tính lại trên tiền hàng còn: 4,5% × 360.000 = 16.200 → 376.200.
select t.ok('C3.06 Khách chịu 2 kg: nợ 376.200', t.out('20000000-0000-0000-0000-00000000c032') = 376200, t.out('20000000-0000-0000-0000-00000000c032')::text);
select t.rg_kh('20000000-0000-0000-0000-00000000c032', 3);
select t.ok('C3.07 Chịu thêm 3 kg (đủ 5): nợ đúng 940.500', t.out('20000000-0000-0000-0000-00000000c032') = 940500, t.out('20000000-0000-0000-0000-00000000c032')::text);
select t.runs('C3.08 Bỏ dòng 2 kg (có lý do)', $q$ update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = (select id from t.g where k = 'g2') $q$);
-- Còn 3 kg khách chịu: 3/5 × 900.000 = 540.000, thu thêm 24.300 → 564.300.
select t.ok('C3.09 Bỏ dòng 2 kg: nợ còn 564.300', t.out('20000000-0000-0000-0000-00000000c032') = 564300, t.out('20000000-0000-0000-0000-00000000c032')::text);
-- Đơn không chiết khấu: giữ như cũ (đơn giá × số lượng).
select t.as_user(:O);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-00000000c033', '10000000-0000-0000-0000-0000000000a2', 'draft');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000c033', 'T-CM-1', 5, 200000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000c033';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c033';
select t.adj('20000000-0000-0000-0000-00000000c033', 'return', -5);
select t.rg_kh('20000000-0000-0000-0000-00000000c033', 2);
select t.ok('C3.10 Không chiết khấu: khách chịu 2 kg = 400.000 + 18.000', t.out('20000000-0000-0000-0000-00000000c033') = 418000, t.out('20000000-0000-0000-0000-00000000c033')::text);

-- ===== Codex mục 6: gửi lại cùng mã nhưng nội dung khác thì báo trùng mã, không im lặng coi là đã ghi ======================
select t.as_user(:O);
select t.deliver1('20000000-0000-0000-0000-00000000c061', :A1, 10, 100000);
select t.deliver1('20000000-0000-0000-0000-00000000c062', :A1, 10, 100000);
select t.deliver1('20000000-0000-0000-0000-00000000c063', :A1, 10, 100000);
\set X '''30000000-0000-0000-0000-00000000c061'''
\set Y '''30000000-0000-0000-0000-00000000c062'''
select t.ok('C6.01 Trả 2 kg lần đầu: ghi được', (public.hh86_ghi_tra_hang(:X, t.line1('20000000-0000-0000-0000-00000000c061'), 2, 'Lý do giả', 'changed_mind', 'approved', null) ->> 'repeat') = 'false');
select t.ok('C6.02 Gửi lại y hệt: trả kết quả cũ, không ghi lặp', (public.hh86_ghi_tra_hang(:X, t.line1('20000000-0000-0000-0000-00000000c061'), 2, 'Lý do giả', 'changed_mind', 'approved', null) ->> 'repeat') = 'true');
select t.blocked_with('C6.03 Cùng mã, đổi 2 kg thành 3 kg: báo trùng mã', 'HH86_REQUEST_CONFLICT',
  $q$ select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000c061', t.line1('20000000-0000-0000-0000-00000000c061'), 3, 'Lý do giả', 'changed_mind', 'approved', null) $q$);
select t.blocked_with('C6.04 Cùng mã, thêm cước: báo trùng mã', 'HH86_REQUEST_CONFLICT',
  $q$ select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000c061', t.line1('20000000-0000-0000-0000-00000000c061'), 2, 'Lý do giả', 'changed_mind', 'approved', '{"payer_case":"shop_absorbed","amount":30000,"method":"cash"}') $q$);
select t.blocked_with('C6.05 Cùng mã, đơn khác: báo trùng mã', 'HH86_REQUEST_CONFLICT',
  $q$ select public.hh86_ghi_tra_hang('30000000-0000-0000-0000-00000000c061', t.line1('20000000-0000-0000-0000-00000000c063'), 2, 'Lý do giả', 'changed_mind', 'approved', null) $q$);
select t.ok('C6.06 Đơn vẫn chỉ trả 2 kg, không có cước', t.qty('20000000-0000-0000-0000-00000000c061', 'T-CM-1') = 8
  and not exists (select 1 from public.return_shippings where adjustment_id = :X), t.qty('20000000-0000-0000-0000-00000000c061', 'T-CM-1')::text);
select t.ok('C6.07 Hủy việc giao lần đầu: ghi được', (public.hh86_ghi_huy_giao(:Y, '20000000-0000-0000-0000-00000000c062', 'undo_delivery', 'Lý do giả', 'changed_mind', null, 'approved', null) ->> 'repeat') = 'false');
select t.ok('C6.08 Hủy việc giao gửi lại y hệt: không ghi lặp', (public.hh86_ghi_huy_giao(:Y, '20000000-0000-0000-0000-00000000c062', 'undo_delivery', 'Lý do giả', 'changed_mind', null, 'approved', null) ->> 'repeat') = 'true');
select t.blocked_with('C6.09 Cùng mã, đổi thành hủy cả đơn: báo trùng mã', 'HH86_REQUEST_CONFLICT',
  $q$ select public.hh86_ghi_huy_giao('30000000-0000-0000-0000-00000000c062', '20000000-0000-0000-0000-00000000c062', 'cancel_order', 'Lý do giả', 'changed_mind', 'failed_delivery', 'approved', null) $q$);
select t.blocked_with('C6.10 Cùng mã, thêm cước: báo trùng mã', 'HH86_REQUEST_CONFLICT',
  $q$ select public.hh86_ghi_huy_giao('30000000-0000-0000-0000-00000000c062', '20000000-0000-0000-0000-00000000c062', 'undo_delivery', 'Lý do giả', 'changed_mind', null, 'approved', '{"payer_case":"customer_paid"}') $q$);
select t.blocked_with('C6.11 Cùng mã, đơn khác: báo trùng mã', 'HH86_REQUEST_CONFLICT',
  $q$ select public.hh86_ghi_huy_giao('30000000-0000-0000-0000-00000000c062', '20000000-0000-0000-0000-00000000c063', 'undo_delivery', 'Lý do giả', 'changed_mind', null, 'approved', null) $q$);
select t.ok('C6.12 Chỉ có một lần hủy việc giao, đơn c063 vẫn đã giao', (select count(*) from public.delivery_reversals where id = :Y) = 1
  and t.st('20000000-0000-0000-0000-00000000c063') = 'delivered');

-- ===== Codex mục 7: giới hạn hàng hoàn về tính theo từng lần giao, không cộng dồn qua "Đưa về chưa giao" ===================
select t.as_user(:O);
select t.deliver1('20000000-0000-0000-0000-00000000c071', :A1, 5, 100000);
insert into public.delivery_reversals (id, order_id, customer_id, kind, reason, reason_code, status)
values ('40000000-0000-0000-0000-00000000c071', '20000000-0000-0000-0000-00000000c071', :A1, 'undo_delivery', 'Hàng quay về (giả)', 'changed_mind', 'approved');
select t.runs('C7.01 Lần giao 1 đưa về: ghi 5 kg hàng về (bán lại được)', $q$
  insert into public.returned_goods (order_id, reversal_id, order_line_id, qty, condition)
  values ('20000000-0000-0000-0000-00000000c071', '40000000-0000-0000-0000-00000000c071', t.line1('20000000-0000-0000-0000-00000000c071'), 5, 'resell') $q$);
-- Cả bộ thử chạy trong một giao dịch nên mọi lần ghi cùng một giờ; đẩy lần "Đưa về chưa giao" về trước một giờ như thật.
select t.as_admin();
set local session_replication_role = replica;
update public.delivery_reversals set decided_at = now() - interval '1 hour', created_at = now() - interval '1 hour' where id = '40000000-0000-0000-0000-00000000c071';
set local session_replication_role = origin;
select t.as_user(:O);
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c071';
select t.adj('20000000-0000-0000-0000-00000000c071', 'return', -2);
select t.runs('C7.02 Giao lại, khách trả 2 kg: ghi được 2 kg hàng về', $q$
  insert into public.returned_goods (order_id, adjustment_id, qty, condition)
  values ('20000000-0000-0000-0000-00000000c071', (select a.id from public.order_adjustments a where a.order_line_id = t.line1('20000000-0000-0000-0000-00000000c071') and a.kind = 'return'), 2, 'resell') $q$);
select t.blocked_with('C7.03 Lần trả 2 kg không ghi thêm quá 2 kg', 'HH86_RG_QTY_TOO_MUCH', $q$
  insert into public.returned_goods (order_id, adjustment_id, qty, condition)
  values ('20000000-0000-0000-0000-00000000c071', (select a.id from public.order_adjustments a where a.order_line_id = t.line1('20000000-0000-0000-0000-00000000c071') and a.kind = 'return'), 1, 'resell') $q$);
-- Cùng một lần giao vẫn chặn cộng dồn: trả 2 kg rồi hủy cả đơn, tổng hàng về không quá 5 kg.
select t.deliver1('20000000-0000-0000-0000-00000000c072', :A1, 5, 100000);
select t.adj('20000000-0000-0000-0000-00000000c072', 'return', -2);
insert into public.returned_goods (order_id, adjustment_id, qty, condition)
values ('20000000-0000-0000-0000-00000000c072', (select a.id from public.order_adjustments a where a.order_line_id = t.line1('20000000-0000-0000-0000-00000000c072') and a.kind = 'return'), 2, 'resell');
insert into public.delivery_reversals (id, order_id, customer_id, kind, reason, reason_code, cancel_kind, status)
values ('40000000-0000-0000-0000-00000000c072', '20000000-0000-0000-0000-00000000c072', :A1, 'cancel_order', 'Hủy (giả)', 'changed_mind', 'failed_delivery', 'approved');
select t.blocked_with('C7.04 Cùng lần giao: trả 2 kg + hủy đơn 4 kg (quá 5 kg) bị chặn', 'HH86_RG_QTY_TOO_MUCH', $q$
  insert into public.returned_goods (order_id, reversal_id, order_line_id, qty, condition)
  values ('20000000-0000-0000-0000-00000000c072', '40000000-0000-0000-0000-00000000c072', t.line1('20000000-0000-0000-0000-00000000c072'), 4, 'resell') $q$);
select t.runs('C7.05 Cùng lần giao: hủy đơn ghi 3 kg (đủ 5 kg) được', $q$
  insert into public.returned_goods (order_id, reversal_id, order_line_id, qty, condition)
  values ('20000000-0000-0000-0000-00000000c072', '40000000-0000-0000-0000-00000000c072', t.line1('20000000-0000-0000-0000-00000000c072'), 3, 'resell') $q$);

-- ===== Codex mục 8: trần trả hàng tính theo từng dòng đơn (hai dòng cùng sản phẩm, khác giá) =============================
select t.as_user(:O);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-00000000c081', :A1, 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('50000000-0000-0000-0000-00000000c081', '20000000-0000-0000-0000-00000000c081', 'T-CM-1', 2, 100000, 'manual'),
  ('50000000-0000-0000-0000-00000000c082', '20000000-0000-0000-0000-00000000c081', 'T-CM-1', 5, 50000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000c081';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c081';
select t.blocked_with('C8.01 Dòng 2 kg giá 100.000: trả 4 kg bị chặn (dù cả đơn có 7 kg)', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-00000000c081', 'return', -4, 'Lý do giả', 'changed_mind', 'approved') $q$);
select t.runs('C8.02 Dòng 2 kg: trả 2 kg được', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-00000000c081', 'return', -2, 'Lý do giả', 'changed_mind', 'approved') $q$);
select t.blocked_with('C8.03 Dòng 2 kg đã trả hết: trả thêm 1 kg bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-00000000c081', 'return', -1, 'Lý do giả', 'changed_mind', 'approved') $q$);
select t.runs('C8.04 Dòng 5 kg: trả 5 kg được', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values ('50000000-0000-0000-0000-00000000c082', 'return', -5, 'Lý do giả', 'changed_mind', 'approved') $q$);
select t.ok('C8.05 Nợ của đơn = 0 (không âm)', t.out('20000000-0000-0000-0000-00000000c081') = 0, t.out('20000000-0000-0000-0000-00000000c081')::text);
-- Đang chờ duyệt cũng tính: bán hàng xin trả 1 kg dòng 2 kg của đơn mới, rồi xin trả thêm 2 kg thì bị chặn.
select t.as_user(:A);
select t.deliver1('20000000-0000-0000-0000-00000000c083', :A1, 2, 100000);
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
values (t.line1('20000000-0000-0000-0000-00000000c083'), 'return', -1, 'Lý do giả', 'changed_mind', 'pending');
select t.blocked_with('C8.06 Đang chờ trả 1 kg: xin trả thêm 2 kg (quá 2 kg) bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status)
  values (t.line1('20000000-0000-0000-0000-00000000c083'), 'return', -2, 'Lý do giả', 'changed_mind', 'pending') $q$);

-- ===== Codex mục 9: chiết khấu chia theo lần trả không lệch 1 đồng khi có lần chờ duyệt bị từ chối ==========================
-- Đơn 3 kg × 100.000, chiết khấu 10.000 (khách không thu thêm). Trả lần lượt từng 1 kg, có một lần bị từ chối ở giữa.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, discount_total) values ('20000000-0000-0000-0000-00000000c091', :A1, 'draft', 0);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000c091', 'T-CM-1', 3, 100000, 'manual');
update public.orders set discount_total = 10000 where id = '20000000-0000-0000-0000-00000000c091';
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000c091';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c091';
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status) values
  ('60000000-0000-0000-0000-00000000c091', t.line1('20000000-0000-0000-0000-00000000c091'), 'return', -1, 'Lý do giả', 'changed_mind', 'pending');
-- Ba lần gửi riêng: dùng thật mỗi lần có giờ ghi riêng; bộ thử chạy trong một giao dịch nên lùi giờ để tách (quy tắc duyệt cả nhóm, 15/12/2026).
select t.as_admin();
set local session_replication_role = replica;
update public.order_adjustments set created_at = created_at - interval '2 hours' where id = '60000000-0000-0000-0000-00000000c091';
set local session_replication_role = origin;
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status) values
  ('60000000-0000-0000-0000-00000000c092', t.line1('20000000-0000-0000-0000-00000000c091'), 'return', -1, 'Lý do giả', 'changed_mind', 'pending');
select t.as_admin();
set local session_replication_role = replica;
update public.order_adjustments set created_at = created_at - interval '1 hour' where id = '60000000-0000-0000-0000-00000000c092';
set local session_replication_role = origin;
select t.as_user(:O);
update public.order_adjustments set status = 'rejected' where id = '60000000-0000-0000-0000-00000000c091';
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status) values
  ('60000000-0000-0000-0000-00000000c093', t.line1('20000000-0000-0000-0000-00000000c091'), 'return', -1, 'Lý do giả', 'changed_mind', 'pending');
select t.as_user(:O);
-- Lượt 8 (Codex 19f9b16 mục 5): như app, mỗi lệnh duyệt một lần gửi (máy chủ từ chối một lệnh gồm nhiều lần gửi).
update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-00000000c092';
update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-00000000c093';
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status) values
  ('60000000-0000-0000-0000-00000000c094', t.line1('20000000-0000-0000-0000-00000000c091'), 'return', -1, 'Lý do giả', 'changed_mind', 'pending');
select t.as_user(:O);
update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-00000000c094';
select t.ok('C9.01 Trả hết 3 kg: tổng chiết khấu trả lại đúng 10.000 (tiền hàng bớt đúng 290.000)',
  (select -sum(a.goods_change) from public.order_adjustments a where a.order_line_id = t.line1('20000000-0000-0000-0000-00000000c091') and a.status = 'approved') = 290000,
  (select -sum(a.goods_change) from public.order_adjustments a where a.order_line_id = t.line1('20000000-0000-0000-0000-00000000c091') and a.status = 'approved')::text);
select t.ok('C9.02 Nợ của đơn = 0 (không âm 1 đồng)', t.out('20000000-0000-0000-0000-00000000c091') = 0, t.out('20000000-0000-0000-0000-00000000c091')::text);

-- ===== Codex mục 1 (chủ duyệt 14/12/2026): tài khoản bị khóa hoặc không có hồ sơ không được coi là "hệ thống" =================
select t.as_admin();
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000001f', 'chu.bi.khoa@vidu.test'), ('00000000-0000-0000-0000-000000000020', 'khong.ho.so@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000001f', 'Chủ bị khóa (giả)', 'owner');
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-00000000001f';
update public.settings set refund_approval_threshold = 200000 where id = 1;   -- ngưỡng hoàn tiền giả
select t.as_user('00000000-0000-0000-0000-00000000001f');
select t.ok('C1.01 Chủ bị khóa: không đọc được lãi tối thiểu, ngưỡng hoàn tiền, mốc doanh thu', public.hh86_cai_dat_rieng()::text = '{}', public.hh86_cai_dat_rieng()::text);
select t.as_user('00000000-0000-0000-0000-000000000020');
select t.ok('C1.02 Đăng nhập nhưng không có hồ sơ: không đọc được cài đặt nhạy cảm', public.hh86_cai_dat_rieng()::text = '{}', public.hh86_cai_dat_rieng()::text);
select t.as_user(:A);
select t.ok('C1.03 Bán hàng: không đọc được', public.hh86_cai_dat_rieng()::text = '{}');
select t.as_user(:O);
select t.ok('C1.04 Chủ đang hoạt động: đọc được', (public.hh86_cai_dat_rieng() ->> 'min_margin_per_kg') is not null, public.hh86_cai_dat_rieng()::text);
select t.as_user(:K);
select t.ok('C1.05 Kế toán: đọc được', (public.hh86_cai_dat_rieng() ->> 'refund_approval_threshold') is not null);
select t.as_admin();
select t.ok('C1.06 Việc hệ thống (không ai đăng nhập): vẫn là hệ thống', private.effective_role() = 'system', private.effective_role());
select t.ok('C1.07 Việc hệ thống: đọc được cài đặt nhạy cảm', (public.hh86_cai_dat_rieng() ->> 'min_margin_per_kg') is not null);
-- Chạy trong hàm quyền cao (như trigger trừ nợ) khi người gọi bị khóa: không thành "hệ thống".
create function t.role_trong_ham_cao() returns text language sql security definer set search_path = '' as $$ select private.effective_role() $$;
grant execute on function t.role_trong_ham_cao() to authenticated;
select t.as_user('00000000-0000-0000-0000-00000000001f');
select t.ok('C1.08 Trong hàm quyền cao, chủ bị khóa không thành hệ thống', t.role_trong_ham_cao() is distinct from 'system', t.role_trong_ham_cao());
select t.as_user(:O);
select t.ok('C1.09 Trong hàm quyền cao, chủ đang hoạt động vẫn là chủ', t.role_trong_ham_cao() = 'owner', t.role_trong_ham_cao());

-- ===== Codex mục 10 (chủ duyệt 14/12/2026): ngưỡng hoàn tiền chỉ chủ, kế toán, hệ thống đọc; trigger hoàn tiền vẫn chạy =========
select t.as_user(:A);
select t.blocked_with('C10.01 Bán hàng gọi thẳng private.refund_limit(): bị chặn', 'HH86_NOT_ALLOWED', $q$ select private.refund_limit() $q$);
select t.as_user('00000000-0000-0000-0000-00000000001f');
select t.blocked_with('C10.02 Chủ bị khóa gọi thẳng: bị chặn', 'HH86_NOT_ALLOWED', $q$ select private.refund_limit() $q$);
select t.as_user(:K);
select t.ok('C10.03 Kế toán gọi thẳng: đọc được', private.refund_limit() is not null);
select t.as_admin();
select t.ok('C10.04 Hệ thống: đọc được', private.refund_limit() is not null);
-- Trigger hoàn tiền vẫn dùng được ngưỡng: kế toán hoàn trả trước dưới ngưỡng thì được duyệt ngay.
select t.as_user(:O);
insert into public.payments (customer_id, amount, method, status) values (:B1, 50000, 'cash', 'confirmed');
select t.as_user(:K);
select t.runs('C10.05 Kế toán hoàn 10.000 tiền trả trước (trigger đọc ngưỡng): ghi được', $q$
  insert into public.refunds (kind, customer_id, amount, reason, status, method) values ('credit', '10000000-0000-0000-0000-0000000000b1', 10000, 'Hoàn (giả)', 'approved', 'cash') $q$);
select t.ok('C10.06 Lần hoàn dưới ngưỡng được duyệt ngay', (select status from public.refunds where customer_id = :B1 order by created_at desc limit 1) = 'approved',
  (select status from public.refunds where customer_id = :B1 order by created_at desc limit 1));

-- ===== Việc để làm sau 1 (Codex 835e392): đơn chiết khấu 100% có hàng hỏng khách chịu, hủy đơn: giá vốn hàng hỏng vẫn vào lãi tháng ===
select t.as_admin();
insert into public.products (sku, name, base_unit) values ('T-CM-3', 'Chả mực loại 3 (giả)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-3', 120000, '2026-01-01');
create table t.mf (k text primary key, v bigint);
grant select, insert, update on t.mf to authenticated;
create function t.dmg_cost() returns bigint language sql as $$ select (private.month_figures(t.vn_today()) ->> 'damage_cost')::bigint $$;
grant execute on function t.dmg_cost() to authenticated;
select t.as_user(:O);
insert into public.orders (id, customer_id, status, discount_total) values ('20000000-0000-0000-0000-00000000c111', :A1, 'draft', 0);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000c111', 'T-CM-3', 2, 200000, 'manual');
update public.orders set discount_total = 400000 where id = '20000000-0000-0000-0000-00000000c111';
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000c111';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c111';
select t.adj('20000000-0000-0000-0000-00000000c111', 'return', -2);
select t.rg_kh('20000000-0000-0000-0000-00000000c111', 2);
select t.as_admin();
insert into t.mf values ('truoc_huy', t.dmg_cost());
select t.as_user(:O);
select t.runs('L1.01 Hủy đơn chiết khấu 100% có hàng hỏng khách chịu: hủy được', $q$
  insert into public.delivery_reversals (order_id, customer_id, kind, reason, reason_code, cancel_kind, status)
  values ('20000000-0000-0000-0000-00000000c111', '10000000-0000-0000-0000-0000000000a1', 'cancel_order', 'Hủy (giả)', 'changed_mind', 'failed_delivery', 'approved') $q$);
select t.as_admin();
select t.ok('L1.02 Sau khi hủy: giá vốn hàng hỏng 240.000 vào lãi tháng', t.dmg_cost() - (select v from t.mf where k = 'truoc_huy') = 240000,
  (t.dmg_cost() - (select v from t.mf where k = 'truoc_huy'))::text);
select t.ok('L1.03 Không tạo khoản nợ hàng hỏng 0 đồng', not exists (select 1 from public.receivables r where r.order_id = '20000000-0000-0000-0000-00000000c111' and r.source_kind = 'damage'));
select t.as_user(:O);
select t.runs('L1.04 Bỏ dòng hàng hỏng này sau khi hủy: làm được', $q$
  update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where order_id = '20000000-0000-0000-0000-00000000c111' $q$);
select t.as_admin();
select t.ok('L1.05 Bỏ dòng rồi: giá vốn 240.000 ra khỏi lãi tháng', t.dmg_cost() = (select v from t.mf where k = 'truoc_huy'), t.dmg_cost()::text);

-- ===== Việc để làm sau 3: bỏ một dòng khách chịu rồi hủy đơn không lệch 1 đồng ====================================================
-- 3 kg × 100.000, chiết khấu 10.000, thu thêm 0%: trả hết, khách chịu 3 dòng × 1 kg, bỏ dòng giữa, hủy đơn.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, discount_total) values ('20000000-0000-0000-0000-00000000c131', :A1, 'draft', 0);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-00000000c131', 'T-CM-1', 3, 100000, 'manual');
update public.orders set discount_total = 10000 where id = '20000000-0000-0000-0000-00000000c131';
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000c131';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c131';
select t.adj('20000000-0000-0000-0000-00000000c131', 'return', -3);
select t.as_admin();
insert into t.g (k, id) values ('h1', t.rg_kh('20000000-0000-0000-0000-00000000c131', 1));
insert into t.g (k, id) values ('h2', t.rg_kh('20000000-0000-0000-0000-00000000c131', 1));
insert into t.g (k, id) values ('h3', t.rg_kh('20000000-0000-0000-0000-00000000c131', 1));
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = (select id from t.g where k = 'h2');
insert into t.mf values ('no_truoc_huy', t.out('20000000-0000-0000-0000-00000000c131'));
select t.as_user(:O);
insert into public.delivery_reversals (order_id, customer_id, kind, reason, reason_code, cancel_kind, status)
values ('20000000-0000-0000-0000-00000000c131', :A1, 'cancel_order', 'Hủy (giả)', 'changed_mind', 'failed_delivery', 'approved');
select t.as_admin();
select t.ok('L3.01 Trước khi hủy khách nợ 193.333 (2 kg khách chịu)', (select v from t.mf where k = 'no_truoc_huy') = 193333, (select v from t.mf where k = 'no_truoc_huy')::text);
select t.ok('L3.02 Sau khi hủy: tổng khoản nợ hàng hỏng đúng 193.333, không lệch 1 đồng',
  (select sum(r.goods_amount + r.surcharge_amount) from public.receivables r where r.order_id = '20000000-0000-0000-0000-00000000c131' and r.source_kind = 'damage' and r.voided_at is null) = 193333,
  (select sum(r.goods_amount + r.surcharge_amount) from public.receivables r where r.order_id = '20000000-0000-0000-0000-00000000c131' and r.source_kind = 'damage' and r.voided_at is null)::text);
select t.ok('L3.03 Mỗi dòng còn hiệu lực một khoản nợ riêng (2 khoản)', (select count(*) from public.receivables r where r.order_id = '20000000-0000-0000-0000-00000000c131' and r.source_kind = 'damage' and r.voided_at is null) = 2);

-- ===== Việc để làm sau 2: "Sửa ghi sai" một dòng gộp từ nhiều dòng gốc (cùng sản phẩm, cùng giá) =================================
-- Dòng A 2 kg, dòng B 3 kg (T-CM-1 × 100.000). Mỗi dòng giao nhầm 1 kg sang T-CM-2 giá 80.000: màn hình gộp thành một dòng 2 kg T-CM-2.
select t.as_user(:O);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-00000000c121', :A1, 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('50000000-0000-0000-0000-00000000c121', '20000000-0000-0000-0000-00000000c121', 'T-CM-1', 2, 100000, 'manual'),
  ('50000000-0000-0000-0000-00000000c122', '20000000-0000-0000-0000-00000000c121', 'T-CM-1', 3, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-00000000c121';
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-00000000c121';
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-00000000c121', 'wrong_item', -1, 'Giao nhầm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('50000000-0000-0000-0000-00000000c121', 'wrong_item', 'T-CM-2', 80000, 1, 'Giao nhầm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-00000000c122', 'wrong_item', -1, 'Giao nhầm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('50000000-0000-0000-0000-00000000c122', 'wrong_item', 'T-CM-2', 80000, 1, 'Giao nhầm (giả)', 'approved');
select t.blocked_with('L2.01 Cách cũ của app: bỏ cả 2 kg T-CM-2 ghi hết vào dòng A thì bị chặn (dòng A chỉ có 1 kg)', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status)
  values ('50000000-0000-0000-0000-00000000c121', 'entry_fix', 'T-CM-2', 80000, -2, 'Sửa ghi sai (giả)', 'approved') $q$);
select t.runs('L2.02 Cách mới: chia theo nguồn, dòng A −1 kg và dòng B −1 kg: ghi được', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-00000000c121', 'entry_fix', 'T-CM-2', 80000, -1, 'Sửa ghi sai (giả)', 'approved'),
    ('50000000-0000-0000-0000-00000000c122', 'entry_fix', 'T-CM-2', 80000, -1, 'Sửa ghi sai (giả)', 'approved') $q$);
select t.ok('L2.03 Đơn còn đúng 3 kg T-CM-1 (1 + 2), không còn T-CM-2', t.qty('20000000-0000-0000-0000-00000000c121', 'T-CM-1') = 3 and t.qty('20000000-0000-0000-0000-00000000c121', 'T-CM-2') = 0,
  t.qty('20000000-0000-0000-0000-00000000c121', 'T-CM-1')::text || ' / ' || t.qty('20000000-0000-0000-0000-00000000c121', 'T-CM-2')::text);

-- ===== Việc để làm sau 4 (chủ duyệt 14/12/2026): quyền ba hàm private mới ======================================================
select t.as_admin();
select t.ok('L4.01 Người đã đăng nhập không còn quyền chạy bears_goods', not has_function_privilege('authenticated', 'private.bears_goods(uuid, numeric)', 'execute'));
select t.ok('L4.02 Người đã đăng nhập không còn quyền chạy discount_share_approved', not has_function_privilege('authenticated', 'private.discount_share_approved(uuid, uuid, bigint)', 'execute'));
select t.ok('L4.03 lock_order_lines vẫn giữ quyền (quy tắc ghi điều chỉnh cần)', has_function_privilege('authenticated', 'private.lock_order_lines(uuid)', 'execute'));
select t.as_user(:A);
select t.blocked_with('L4.04 Gọi thẳng lock_order_lines (ngoài quy tắc tự động): bị chặn', 'HH86_NOT_ALLOWED', $q$ select private.lock_order_lines('20000000-0000-0000-0000-00000000c061') $q$);
select t.as_user(:O);
select t.deliver1('20000000-0000-0000-0000-00000000c141', :A1, 4, 100000);
select t.runs('L4.05 Chủ ghi trả hàng (quy tắc tự động khóa dòng): vẫn ghi được', $q$ select t.adj('20000000-0000-0000-0000-00000000c141', 'return', -1) $q$);
select t.as_user(:A);
select t.runs('L4.06 Bán hàng xin trả hàng: vẫn ghi được', $q$ select t.adj('20000000-0000-0000-0000-00000000c141', 'return', -1, 'pending') $q$);

-- ===== Codex 15/12/2026 mục 1: mọi bản ghi của một lần "Sửa ghi sai" được duyệt hoặc từ chối cùng nhau ========================
-- Hai dòng nguồn T-CM-1 × 100.000, mỗi dòng giao nhầm 1 kg sang C (T-CM-2 giá 80.000) → gộp 2 kg C = 160.000.
-- Bán hàng sửa thành 2 kg D (T-CM-3 giá 100.000): app tạo C −1 (dòng 1), C −1 (dòng 2), D +2 (dòng 1) trong một lần gửi.
select t.as_admin();
create function t.mk_g(oid uuid, l1 uuid, l2 uuid) returns void language plpgsql as $f$ begin
  insert into public.orders (id, customer_id, status) values (oid, '10000000-0000-0000-0000-0000000000a1', 'draft');
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
    (l1, oid, 'T-CM-1', 1, 100000, 'manual'), (l2, oid, 'T-CM-1', 1, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
  update public.orders set status = 'delivered' where id = oid;
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    (l1, 'wrong_item', 'T-CM-1', 100000, -1, 'Giao nhầm (giả)', 'approved'), (l1, 'wrong_item', 'T-CM-2', 80000, 1, 'Giao nhầm (giả)', 'approved'),
    (l2, 'wrong_item', 'T-CM-1', 100000, -1, 'Giao nhầm (giả)', 'approved'), (l2, 'wrong_item', 'T-CM-2', 80000, 1, 'Giao nhầm (giả)', 'approved');
end $f$;
grant execute on function t.mk_g(uuid, uuid, uuid) to authenticated;
-- Tiền hàng đã duyệt của đơn: tiền hàng gốc + các điều chỉnh đã duyệt.
create function t.gd(oid uuid) returns bigint language sql as $f$
  select o.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
    where l.order_id = oid and a.status = 'approved'), 0) from public.orders o where o.id = oid $f$;
grant execute on function t.gd(uuid) to authenticated;
select t.as_user(:O);
select t.mk_g('20000000-0000-0000-0000-00000000c151', '50000000-0000-0000-0000-00000000c151', '50000000-0000-0000-0000-00000000c152');
select t.mk_g('20000000-0000-0000-0000-00000000c161', '50000000-0000-0000-0000-00000000c161', '50000000-0000-0000-0000-00000000c162');
select t.as_user(:A);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason) values
  ('50000000-0000-0000-0000-00000000c151', 'entry_fix', 'T-CM-2', 80000, -1, 'Sửa ghi sai (giả)'),
  ('50000000-0000-0000-0000-00000000c152', 'entry_fix', 'T-CM-2', 80000, -1, 'Sửa ghi sai (giả)'),
  ('50000000-0000-0000-0000-00000000c151', 'entry_fix', 'T-CM-3', 100000, 2, 'Sửa ghi sai (giả)');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason) values
  ('50000000-0000-0000-0000-00000000c161', 'entry_fix', 'T-CM-2', 80000, -1, 'Sửa ghi sai (giả)'),
  ('50000000-0000-0000-0000-00000000c162', 'entry_fix', 'T-CM-2', 80000, -1, 'Sửa ghi sai (giả)'),
  ('50000000-0000-0000-0000-00000000c161', 'entry_fix', 'T-CM-3', 100000, 2, 'Sửa ghi sai (giả)');
select t.as_user(:K);
select t.ok('G1.01 Trước khi duyệt: tiền hàng 160.000', t.gd('20000000-0000-0000-0000-00000000c151') = 160000, t.gd('20000000-0000-0000-0000-00000000c151')::text);
select t.blocked_with('G1.02 Kế toán duyệt lẻ (chỉ các bản ghi của dòng 1): bị chặn', 'HH86_ADJUST_GROUP_SPLIT', $q$
  update public.order_adjustments set status = 'approved' where order_line_id = '50000000-0000-0000-0000-00000000c151' and status = 'pending' $q$);
select t.ok('G1.03 Duyệt lẻ bị chặn: tiền hàng vẫn 160.000 (không thành 280.000)', t.gd('20000000-0000-0000-0000-00000000c151') = 160000, t.gd('20000000-0000-0000-0000-00000000c151')::text);
select t.blocked_with('G1.04 Một lần gọi mà duyệt một phần, từ chối phần còn lại: bị chặn', 'HH86_ADJUST_GROUP_SPLIT', $q$
  update public.order_adjustments set status = case when order_line_id = '50000000-0000-0000-0000-00000000c151' then 'approved' else 'rejected' end
  where order_line_id in ('50000000-0000-0000-0000-00000000c151', '50000000-0000-0000-0000-00000000c152') and status = 'pending' $q$);
select t.runs('G1.05 Duyệt cả nhóm trong một lần gọi: được', $q$
  update public.order_adjustments set status = 'approved' where order_line_id in ('50000000-0000-0000-0000-00000000c151', '50000000-0000-0000-0000-00000000c152') and status = 'pending' $q$);
select t.ok('G1.06 Duyệt cả nhóm: tiền hàng 200.000, còn 0 kg C và 2 kg D', t.gd('20000000-0000-0000-0000-00000000c151') = 200000
  and t.qty('20000000-0000-0000-0000-00000000c151', 'T-CM-2') = 0 and t.qty('20000000-0000-0000-0000-00000000c151', 'T-CM-3') = 2,
  t.gd('20000000-0000-0000-0000-00000000c151')::text);
select t.blocked_with('G1.07 Từ chối lẻ (chỉ bản ghi của dòng 2): bị chặn', 'HH86_ADJUST_GROUP_SPLIT', $q$
  update public.order_adjustments set status = 'rejected' where order_line_id = '50000000-0000-0000-0000-00000000c162' and status = 'pending' $q$);
select t.runs('G1.08 Từ chối cả nhóm trong một lần gọi: được', $q$
  update public.order_adjustments set status = 'rejected' where order_line_id in ('50000000-0000-0000-0000-00000000c161', '50000000-0000-0000-0000-00000000c162') and status = 'pending' $q$);
select t.ok('G1.09 Từ chối cả nhóm: tiền hàng giữ 160.000, cả 3 bản ghi đều "từ chối"', t.gd('20000000-0000-0000-0000-00000000c161') = 160000
  and (select count(*) from public.order_adjustments where order_line_id in ('50000000-0000-0000-0000-00000000c161', '50000000-0000-0000-0000-00000000c162') and kind = 'entry_fix' and status = 'rejected') = 3,
  t.gd('20000000-0000-0000-0000-00000000c161')::text);
-- Hai lần gửi riêng (giờ ghi khác nhau) vẫn duyệt riêng được.
select t.as_user(:O);
select t.deliver1('20000000-0000-0000-0000-00000000c171', :A1, 4, 100000);
select t.as_user(:A);
insert into public.order_adjustments (order_line_id, kind, qty_change, reason) values (t.line1('20000000-0000-0000-0000-00000000c171'), 'short', -1, 'Thiếu (giả) lần 1');
select t.as_admin();
set local session_replication_role = replica;
update public.order_adjustments set created_at = created_at - interval '1 hour' where reason = 'Thiếu (giả) lần 1';
set local session_replication_role = origin;
select t.as_user(:A);
insert into public.order_adjustments (order_line_id, kind, qty_change, reason) values (t.line1('20000000-0000-0000-0000-00000000c171'), 'short', -1, 'Thiếu (giả) lần 2');
select t.as_user(:K);
select t.runs('G1.10 Hai lần gửi riêng: duyệt riêng lần 1 được', $q$ update public.order_adjustments set status = 'approved' where reason = 'Thiếu (giả) lần 1' $q$);
select t.runs('G1.11 Hai lần gửi riêng: từ chối riêng lần 2 được', $q$ update public.order_adjustments set status = 'rejected' where reason = 'Thiếu (giả) lần 2' $q$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
