-- Bộ thử hồi quy các lỗi bộ thử ngẫu nhiên và Codex (cdb5910) tìm ra (15/12/2026). Mỗi ca tái hiện trước khi sửa.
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
-- Bộ thử chạy trong MỘT giao dịch nên mọi bản ghi có cùng now(); dùng thật thì mỗi thao tác là một lần gọi riêng, có giờ riêng.
-- Từ 16/12/2026 (Codex b324109) máy chủ dựng lại các mức giá theo thứ tự có hiệu lực, nên ở đây đóng dấu giờ thật (chỉ giờ, không đụng tiền).
create function t.gio_that() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.created_at := clock_timestamp(); end if;
  if new.approved_at is not null and (tg_op = 'INSERT' or old.approved_at is distinct from new.approved_at) then new.approved_at := clock_timestamp(); end if;
  return new;
end $$;
create trigger zz_gio_that before insert or update on public.order_adjustments for each row execute function t.gio_that();
-- Từ 16/12/2026 (Codex cb1b061) máy chủ chặn dòng có hai mức giá. Các mục trước mục 8 thử dòng nhiều mức có từ trước
-- (dữ liệu cũ), nên tắt chốt chặn đó tới mục 8; mục 8 bật lại và thử chốt chặn. Trên mã cũ chưa có chốt chặn thì không làm gì.
create function t.chot(on_ boolean) returns void language plpgsql as $$
begin
  if exists (select 1 from pg_trigger where tgname = 'z_one_price_ins') then
    execute format('alter table public.order_adjustments %s trigger z_one_price_ins', case when on_ then 'enable' else 'disable' end);
    execute format('alter table public.order_adjustments %s trigger z_one_price_upd', case when on_ then 'enable' else 'disable' end);
  end if;
end $$;
select t.chot(false);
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
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'), ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test');
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'), ('00000000-0000-0000-0000-00000000000b', 'Kế toán (giả)', 'accountant'),
  ('00000000-0000-0000-0000-00000000000c', 'Bán hàng A (giả)', 'sales');
\set O '''00000000-0000-0000-0000-00000000000a'''
\set K '''00000000-0000-0000-0000-00000000000b'''
\set A '''00000000-0000-0000-0000-00000000000c'''
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a0', 'KH-T00', 'Nhà hàng Mẫu 0%', 't_rest', :A, '0900 000 100', 'active', 0),
  ('10000000-0000-0000-0000-0000000000a4', 'KH-T04', 'Nhà hàng Mẫu 4,5%', 't_rest', :A, '0900 000 104', 'active', 450),
  ('10000000-0000-0000-0000-0000000000aa', 'KH-T10', 'Nhà hàng Mẫu 10%', 't_rest', :A, '0900 000 110', 'active', 1000),
  ('10000000-0000-0000-0000-0000000000a3', 'KH-T03', 'Nhà hàng Mẫu 3,33%', 't_rest', :A, '0900 000 103', 'active', 333);
insert into public.products (sku, name, base_unit) values ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg'), ('T-CM-2', 'Chả mực loại 2 (giả)', 'kg'), ('T-HOP', 'Hộp cá viên (giả)', 'piece');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 50000, '2026-01-01'), ('T-CM-2', 30000, '2026-01-01'), ('T-HOP', 20000, '2026-01-01');

-- Tạo và giao một đơn một dòng (chủ ghi): khách, sản phẩm, số lượng, giá, chiết khấu.
create function t.don(oid uuid, lid uuid, cid uuid, sku text, q numeric, p bigint, disc bigint default 0) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, delivery_on, shipping_payer) values (oid, cid, private.vn_today(), 'customer');
  insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source)
  values (lid, oid, sku, (select base_unit from public.products where products.sku = don.sku), q, p, 'manual');
  if disc > 0 then update public.orders set discount_total = disc where id = oid; end if;
  update public.orders set status = 'delivered' where id = oid;
end $$;
-- Khách còn nợ của đơn (tiền hàng + thu thêm, khoản nợ đơn còn hiệu lực), tiền hàng ròng, thu thêm ròng.
create function t.no(oid uuid) returns numeric language sql as $$
  select coalesce(sum(total_outstanding), 0) from public.receivable_balances where order_id = oid and voided_at is null $$;
create function t.hang(oid uuid) returns numeric language sql as $$
  select goods_due from public.receivable_balances where order_id = oid and source_kind = 'order' and voided_at is null $$;
create function t.them(oid uuid) returns numeric language sql as $$
  select surcharge_due from public.receivable_balances where order_id = oid and source_kind = 'order' and voided_at is null $$;
create function t.tra(rid uuid, lid uuid, q numeric, st text default 'approved') returns void language sql as $$
  select public.hh86_ghi_tra_hang(rid, lid, q, 'Lý do giả', 'changed_mind', st, null) $$;
grant execute on all functions in schema t to authenticated;
\set C0 '''10000000-0000-0000-0000-0000000000a0'''
\set C4 '''10000000-0000-0000-0000-0000000000a4'''
\set CA '''10000000-0000-0000-0000-0000000000aa'''
\set C3 '''10000000-0000-0000-0000-0000000000a3'''

-- ===== Mục 1: đổi giá rồi trả hàng, giao thiếu, giao nhầm tính theo giá hiệu lực của dòng =====================================
-- Ví dụ A: 2 kg × 80.000, "Sửa ghi sai" giá 45.000 (−2 kg @80.000, +2 kg @45.000), trả hết: nợ 0 (trước khi sửa: −70.000).
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000001a1', '50000000-0000-0000-0000-0000000001a1', :C0, 'T-CM-1', 2, 80000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000001a1', 'entry_fix', 'T-CM-1', 80000, -2, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000001a1', 'entry_fix', 'T-CM-1', 45000, 2, 'Sửa giá (giả)', 'approved');
select t.ok('1A.01 Sau Sửa ghi sai giá 45.000: nợ 90.000', t.no('20000000-0000-0000-0000-0000000001a1') = 90000, t.no('20000000-0000-0000-0000-0000000001a1')::text);
select t.runs('1A.02 Trả hết 2 kg: ghi được', $q$ select t.tra('60000000-0000-0000-0000-0000000001a1', '50000000-0000-0000-0000-0000000001a1', 2) $q$);
select t.ok('1A.03 Trả hết: nợ 0 (không −70.000)', t.no('20000000-0000-0000-0000-0000000001a1') = 0, t.no('20000000-0000-0000-0000-0000000001a1')::text);
-- Ví dụ A với giao thiếu và giao nhầm.
select t.don('20000000-0000-0000-0000-0000000001a2', '50000000-0000-0000-0000-0000000001a2', :C0, 'T-CM-1', 2, 80000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000001a2', 'entry_fix', 'T-CM-1', 80000, -2, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000001a2', 'entry_fix', 'T-CM-1', 45000, 2, 'Sửa giá (giả)', 'approved');
select t.runs('1A.04 Giao thiếu 1 kg sau đổi giá: ghi được', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000001a2', 'short', -1, 'Thiếu (giả)', 'approved') $q$);
select t.ok('1A.05 Giao thiếu 1 kg tính theo 45.000: nợ 45.000', t.no('20000000-0000-0000-0000-0000000001a2') = 45000, t.no('20000000-0000-0000-0000-0000000001a2')::text);
select t.runs('1A.06 Giao nhầm 1 kg còn lại sang T-CM-2 giá 30.000: ghi được', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000001a2', 'wrong_item', -1, 'Nhầm (giả)', 'approved');
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000001a2', 'wrong_item', 'T-CM-2', 30000, 1, 'Nhầm (giả)', 'approved') $q$);
select t.ok('1A.07 Giao nhầm tính theo 45.000: nợ 30.000', t.no('20000000-0000-0000-0000-0000000001a2') = 30000, t.no('20000000-0000-0000-0000-0000000001a2')::text);
-- Ví dụ B: 5 kg × 200.000, thu thêm 4,5%, đổi giá giảm 100.000, trả hết: nợ 0 (trước khi sửa: −104.500).
select t.don('20000000-0000-0000-0000-0000000001b1', '50000000-0000-0000-0000-0000000001b1', :C4, 'T-CM-1', 5, 200000);
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000001b1', 'price_change', -100000, 'Giảm giá (giả)', 'approved');
select t.ok('1B.01 Sau đổi giá: nợ 940.500', t.no('20000000-0000-0000-0000-0000000001b1') = 940500, t.no('20000000-0000-0000-0000-0000000001b1')::text);
select t.runs('ghi trả hàng 01b1', $q$ select t.tra('60000000-0000-0000-0000-0000000001b1', '50000000-0000-0000-0000-0000000001b1', 5) $q$);
select t.ok('1B.02 Trả hết 5 kg: nợ 0 (không −104.500)', t.no('20000000-0000-0000-0000-0000000001b1') = 0, t.no('20000000-0000-0000-0000-0000000001b1')::text);
-- Đổi giá giữa hai lần trả: trả 1 kg, giảm 100.000, giao thiếu 2 kg (còn 2 kg: 350.000), trả 2 kg (0).
select t.don('20000000-0000-0000-0000-0000000001b2', '50000000-0000-0000-0000-0000000001b2', :C4, 'T-CM-1', 5, 200000);
select t.runs('ghi trả hàng 01b2', $q$ select t.tra('60000000-0000-0000-0000-0000000001b2', '50000000-0000-0000-0000-0000000001b2', 1) $q$);
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000001b2', 'price_change', -100000, 'Giảm giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000001b2', 'short', -2, 'Thiếu (giả)', 'approved');
select t.ok('1B.03 Còn 2 kg: tiền hàng 350.000', t.hang('20000000-0000-0000-0000-0000000001b2') = 350000, t.hang('20000000-0000-0000-0000-0000000001b2')::text);
select t.runs('ghi trả hàng 01b3', $q$ select t.tra('60000000-0000-0000-0000-0000000001b3', '50000000-0000-0000-0000-0000000001b2', 2) $q$);
select t.ok('1B.04 Trả nốt 2 kg: nợ 0', t.no('20000000-0000-0000-0000-0000000001b2') = 0, t.no('20000000-0000-0000-0000-0000000001b2')::text);
-- Bán hàng gửi trả (chờ duyệt) TRƯỚC khi đổi giá; duyệt SAU khi đổi giá: tính theo giá lúc duyệt.
select t.don('20000000-0000-0000-0000-0000000001b4', '50000000-0000-0000-0000-0000000001b4', :C4, 'T-CM-1', 5, 200000);
select t.as_user(:A);
select t.runs('ghi trả hàng 01b4', $q$ select t.tra('60000000-0000-0000-0000-0000000001b4', '50000000-0000-0000-0000-0000000001b4', 3, 'pending') $q$);
select t.as_user(:O);
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000001b4', 'price_change', -100000, 'Giảm giá (giả)', 'approved');
select t.as_user(:K);
update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-0000000001b4';
select t.ok('1B.05 Trả 3 kg chờ duyệt, duyệt sau khi đổi giá giảm 100.000: tính theo giá lúc duyệt, nợ 376.200', t.no('20000000-0000-0000-0000-0000000001b4') = 376200, t.no('20000000-0000-0000-0000-0000000001b4')::text);
-- Dòng có hai mức giá (1 kg @80.000, 1 kg @45.000): trả từng kg thì về 0.
-- Từ Codex b324109 (phương án tràn): trả 2 kg một lần cũng được (lấy mức 80.000 rồi tràn sang 45.000), về 0.
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000001c1', '50000000-0000-0000-0000-0000000001c1', :C0, 'T-CM-1', 2, 80000);
select t.don('20000000-0000-0000-0000-0000000001c2', '50000000-0000-0000-0000-0000000001c2', :C0, 'T-CM-1', 2, 80000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000001c1', 'entry_fix', 'T-CM-1', 80000, -1, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000001c1', 'entry_fix', 'T-CM-1', 45000, 1, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000001c2', 'entry_fix', 'T-CM-1', 80000, -1, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000001c2', 'entry_fix', 'T-CM-1', 45000, 1, 'Sửa giá (giả)', 'approved');
select t.runs('ghi trả hàng 01c1 (2 kg một lần)', $q$ select t.tra('60000000-0000-0000-0000-0000000001c1', '50000000-0000-0000-0000-0000000001c2', 2) $q$);
select t.ok('1C.01 Trả 2 kg một lần trên dòng hai mức giá: tràn sang mức sau, nợ 0', t.no('20000000-0000-0000-0000-0000000001c2') = 0, t.no('20000000-0000-0000-0000-0000000001c2')::text);
select t.runs('ghi trả hàng 01c2', $q$ select t.tra('60000000-0000-0000-0000-0000000001c2', '50000000-0000-0000-0000-0000000001c1', 1) $q$);
-- Codex 609e71c mục 1 (16/12/2026): mỗi mức giá giữ giá trị riêng. Trả 1 kg đầu lấy ở mức giá gốc 80.000, còn 1 kg × 45.000.
select t.ok('1C.02 Trả 1 kg đầu (mức 80.000): nợ 45.000', t.no('20000000-0000-0000-0000-0000000001c1') = 45000, t.no('20000000-0000-0000-0000-0000000001c1')::text);
select t.runs('ghi trả hàng 01c3', $q$ select t.tra('60000000-0000-0000-0000-0000000001c3', '50000000-0000-0000-0000-0000000001c1', 1) $q$);
select t.ok('1C.03 Trả 1 kg sau: hết giá trị còn lại, nợ 0', t.no('20000000-0000-0000-0000-0000000001c1') = 0, t.no('20000000-0000-0000-0000-0000000001c1')::text);
-- Giao nhầm sang CÙNG sản phẩm: máy chủ chặn (app đã chặn).
select t.don('20000000-0000-0000-0000-0000000001d1', '50000000-0000-0000-0000-0000000001d1', :C0, 'T-CM-1', 2, 80000);
select t.blocked_with('1D.01 Giao nhầm sang cùng sản phẩm (giá khác): bị chặn', 'HH86_WRONG_ITEM_SAME_SKU', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000001d1', 'wrong_item', -1, 'Nhầm (giả)', 'approved'),
    ('50000000-0000-0000-0000-0000000001d1', 'wrong_item', 1, 'Nhầm (giả)', 'approved');
  update public.order_adjustments set sku = sku where false $q$);
select t.blocked_with('1D.02 Giao nhầm sang cùng sản phẩm, ghi rõ giá khác: bị chặn', 'HH86_WRONG_ITEM_SAME_SKU', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000001d1', 'wrong_item', 'T-CM-1', 80000, -1, 'Nhầm (giả)', 'approved'),
    ('50000000-0000-0000-0000-0000000001d1', 'wrong_item', 'T-CM-1', 45000, 1, 'Nhầm (giả)', 'approved') $q$);
select t.ok('1D.03 Bị chặn: không ghi gì, nợ vẫn 160.000', t.no('20000000-0000-0000-0000-0000000001d1') = 160000, t.no('20000000-0000-0000-0000-0000000001d1')::text);

-- ===== Mục 2: "Sửa ghi sai" giảm số lượng trên đơn có chiết khấu giảm chiết khấu theo tỉ lệ; tiền hàng ròng không âm ===========
-- 5 kg × 200.000, chiết khấu 300.000, thu thêm 4,5%: sửa còn 1 kg → tiền hàng 140.000, thu thêm 6.300 (trước khi sửa: −100.000).
select t.don('20000000-0000-0000-0000-0000000002a1', '50000000-0000-0000-0000-0000000002a1', :C4, 'T-CM-1', 5, 200000, 300000);
select t.ok('2.01 Đơn đầu: tiền hàng 700.000', t.hang('20000000-0000-0000-0000-0000000002a1') = 700000, t.hang('20000000-0000-0000-0000-0000000002a1')::text);
select t.runs('2.02 Sửa ghi sai còn 1 kg: ghi được', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000002a1', 'entry_fix', 'T-CM-1', 200000, -4, 'Ghi nhầm (giả)', 'approved') $q$);
select t.ok('2.03 Tiền hàng 140.000, thu thêm 6.300', t.hang('20000000-0000-0000-0000-0000000002a1') = 140000 and t.them('20000000-0000-0000-0000-0000000002a1') = 6300,
  t.hang('20000000-0000-0000-0000-0000000002a1')::text || ' / ' || t.them('20000000-0000-0000-0000-0000000002a1')::text);
select t.runs('ghi trả hàng 02a1', $q$ select t.tra('60000000-0000-0000-0000-0000000002a1', '50000000-0000-0000-0000-0000000002a1', 1) $q$);
select t.ok('2.04 Trả nốt 1 kg: nợ 0', t.no('20000000-0000-0000-0000-0000000002a1') = 0, t.no('20000000-0000-0000-0000-0000000002a1')::text);
-- Bán hàng gửi (chờ duyệt), kế toán duyệt: cùng kết quả.
select t.don('20000000-0000-0000-0000-0000000002a2', '50000000-0000-0000-0000-0000000002a2', :C4, 'T-CM-1', 5, 200000, 300000);
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason) values ('60000000-0000-0000-0000-0000000002a2', '50000000-0000-0000-0000-0000000002a2', 'entry_fix', 'T-CM-1', 200000, -4, 'Ghi nhầm (giả)');
select t.as_user(:K);
update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-0000000002a2';
select t.ok('2.05 Bán hàng gửi, kế toán duyệt: tiền hàng 140.000, thu thêm 6.300', t.hang('20000000-0000-0000-0000-0000000002a2') = 140000 and t.them('20000000-0000-0000-0000-0000000002a2') = 6300,
  t.hang('20000000-0000-0000-0000-0000000002a2')::text || ' / ' || t.them('20000000-0000-0000-0000-0000000002a2')::text);
-- Lớp kiểm cuối: điều chỉnh làm tiền hàng ròng của đơn âm thì bị chặn (ở đây: bớt theo một giá không có trên dòng).
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000002b1', '50000000-0000-0000-0000-0000000002b1', :C0, 'T-CM-1', 1, 100000);
-- Từ 16/12/2026 mọi phần bớt đều tính trong giá trị còn lại, nên lớp kiểm cuối chỉ còn bắt được bản ghi sai số ghi thẳng (bỏ qua quy tắc ghi).
select t.as_admin();
alter table public.order_adjustments disable trigger c_guard;
alter table public.order_adjustments disable trigger c_reprice;
select t.blocked_with('2.06 Điều chỉnh làm tiền hàng ròng âm (ghi thẳng): bị chặn', 'HH86_ORDER_NET_NEGATIVE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, goods_change, surcharge_change, reason, status, approved_at)
  values ('50000000-0000-0000-0000-0000000002b1', 'entry_fix', 'T-CM-1', 500000, -1, -500000, 0, 'Ghi nhầm (giả)', 'approved', now()) $q$);
alter table public.order_adjustments enable trigger c_guard;
alter table public.order_adjustments enable trigger c_reprice;
select t.as_user(:O);
select t.ok('2.07 Bị chặn: tiền hàng vẫn 100.000', t.hang('20000000-0000-0000-0000-0000000002b1') = 100000, t.hang('20000000-0000-0000-0000-0000000002b1')::text);

-- ===== Mục 3: hàng đã trả rồi ghi "hỏng, khách chịu" không trả lại được lần nữa =================================================
-- Đơn 1 cái × 33.333 + 3 kg × 99.999, thu thêm 10%: nợ 366.663 → trả cái hộp 329.997 → khách chịu 366.663 → trả lại lần nữa bị chặn.
select t.as_user(:O);
insert into public.orders (id, customer_id, delivery_on, shipping_payer) values ('20000000-0000-0000-0000-0000000003a1', :CA, private.vn_today(), 'customer');
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values
  ('50000000-0000-0000-0000-0000000003a1', '20000000-0000-0000-0000-0000000003a1', 'T-HOP', 'piece', 1, 33333, 'manual'),
  ('50000000-0000-0000-0000-0000000003a2', '20000000-0000-0000-0000-0000000003a1', 'T-CM-1', 'kg', 3, 99999, 'manual');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000003a1';
select t.ok('3.01 Nợ đầu 366.663', t.no('20000000-0000-0000-0000-0000000003a1') = 366663, t.no('20000000-0000-0000-0000-0000000003a1')::text);
select t.as_user(:K);
select t.runs('ghi trả hàng 03a1', $q$ select t.tra('60000000-0000-0000-0000-0000000003a1', '50000000-0000-0000-0000-0000000003a1', 1) $q$);
select t.ok('3.02 Trả cái hộp: nợ 329.997', t.no('20000000-0000-0000-0000-0000000003a1') = 329997, t.no('20000000-0000-0000-0000-0000000003a1')::text);
select t.as_user(:O);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values
  ('70000000-0000-0000-0000-0000000003a1', '20000000-0000-0000-0000-0000000003a1', '50000000-0000-0000-0000-0000000003a1', '60000000-0000-0000-0000-0000000003a1', 1, 'discard', 'customer');
select t.ok('3.03 Hàng về hỏng, khách chịu: nợ 366.663', t.no('20000000-0000-0000-0000-0000000003a1') = 366663, t.no('20000000-0000-0000-0000-0000000003a1')::text);
select t.as_user(:K);
select t.blocked_with('3.04 Trả lại cái hộp lần nữa: bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$ select t.tra('60000000-0000-0000-0000-0000000003a2', '50000000-0000-0000-0000-0000000003a1', 1) $q$);
select t.ok('3.05 Nợ vẫn 366.663 (không mất 36.666)', t.no('20000000-0000-0000-0000-0000000003a1') = 366663, t.no('20000000-0000-0000-0000-0000000003a1')::text);
select t.blocked_with('3.06 Giao thiếu cái hộp đã trả: bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000003a1', 'short', -1, 'Thiếu (giả)', 'approved') $q$);
select t.as_user(:O);
select t.runs('3.06b Bỏ dòng khách chịu: làm được', $q$ update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '70000000-0000-0000-0000-0000000003a1' $q$);
select t.ok('3.07 Bỏ dòng khách chịu: nợ về 329.997', t.no('20000000-0000-0000-0000-0000000003a1') = 329997, t.no('20000000-0000-0000-0000-0000000003a1')::text);
select t.blocked_with('3.08 Sau khi bỏ dòng khách chịu vẫn không trả lại được', 'HH86_ADJUST_TOO_MUCH', $q$ select t.tra('60000000-0000-0000-0000-0000000003a3', '50000000-0000-0000-0000-0000000003a1', 1) $q$);
-- Trả một phần: 2 kg, trả 1, khách chịu 1, còn trả được đúng 1 kg.
select t.don('20000000-0000-0000-0000-0000000003b1', '50000000-0000-0000-0000-0000000003b1', :C0, 'T-CM-1', 2, 100000);
select t.runs('ghi trả hàng 03b1', $q$ select t.tra('60000000-0000-0000-0000-0000000003b1', '50000000-0000-0000-0000-0000000003b1', 1) $q$);
insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer) values
  ('20000000-0000-0000-0000-0000000003b1', '50000000-0000-0000-0000-0000000003b1', '60000000-0000-0000-0000-0000000003b1', 1, 'discard', 'customer');
select t.runs('3.09 Còn 1 kg chưa trả: trả được', $q$ select t.tra('60000000-0000-0000-0000-0000000003b2', '50000000-0000-0000-0000-0000000003b1', 1) $q$);
select t.blocked_with('3.10 Trả thêm 1 kg nữa: bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$ select t.tra('60000000-0000-0000-0000-0000000003b3', '50000000-0000-0000-0000-0000000003b1', 1) $q$);
select t.ok('3.11 Nợ còn đúng phần khách chịu 100.000', t.no('20000000-0000-0000-0000-0000000003b1') = 100000, t.no('20000000-0000-0000-0000-0000000003b1')::text);

-- ===== Bộ thử ngẫu nhiên lượt 2 (sau khi sửa): đổi giá rồi bớt hết, thu thêm lệch 1 đồng thành −1 ===============================
-- 1,5 kg × 100.000, thu thêm 3,33%, đổi giá −75.000, trả 0,5 kg, giao thiếu 1 kg: tiền hàng 0 thì thu thêm cũng đúng 0.
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000001e1', '50000000-0000-0000-0000-0000000001e1', :C3, 'T-CM-1', 1.5, 100000);
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000001e1', 'price_change', -75000, 'Giảm giá (giả)', 'approved');
select t.runs('ghi trả hàng 01e1', $q$ select t.tra('60000000-0000-0000-0000-0000000001e1', '50000000-0000-0000-0000-0000000001e1', 0.5) $q$);
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000001e1', 'short', -1, 'Thiếu (giả)', 'approved');
select t.ok('1E.01 Bớt hết: tiền hàng 0, thu thêm 0, nợ 0 (không −1)', t.hang('20000000-0000-0000-0000-0000000001e1') = 0 and t.them('20000000-0000-0000-0000-0000000001e1') = 0
  and t.no('20000000-0000-0000-0000-0000000001e1') = 0, t.hang('20000000-0000-0000-0000-0000000001e1') || '/' || t.them('20000000-0000-0000-0000-0000000001e1'));

-- ===== Codex soát cdb5910–291cabc (16/12/2026) ====================================================================================
-- Mục 1: 2 kg × 80.000, Sửa ghi sai thành 2 kg × 100.000, đổi giá giảm 40.000, trả hết 2 kg: trả được, nợ 0.
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000004a1', '50000000-0000-0000-0000-0000000004a1', :C0, 'T-CM-1', 2, 80000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004a1', 'entry_fix', 'T-CM-1', 80000, -2, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000004a1', 'entry_fix', 'T-CM-1', 100000, 2, 'Sửa giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004a1', 'price_change', -40000, 'Giảm giá (giả)', 'approved');
select t.ok('4A.01 Sau Sửa ghi sai 100.000 và giảm 40.000: nợ 160.000', t.no('20000000-0000-0000-0000-0000000004a1') = 160000, t.no('20000000-0000-0000-0000-0000000004a1')::text);
select t.runs('4A.02 Trả hết 2 kg: ghi được (không bị chặn HH86_ORDER_NET_NEGATIVE)', $q$ select t.tra('60000000-0000-0000-0000-0000000004a1', '50000000-0000-0000-0000-0000000004a1', 2) $q$);
select t.ok('4A.03 Trả hết: nợ 0', t.no('20000000-0000-0000-0000-0000000004a1') = 0, t.no('20000000-0000-0000-0000-0000000004a1')::text);
-- Cùng đơn đó, trả từng phần: 1 kg rồi 1 kg (80.000 rồi 80.000).
select t.don('20000000-0000-0000-0000-0000000004a2', '50000000-0000-0000-0000-0000000004a2', :C0, 'T-CM-1', 2, 80000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004a2', 'entry_fix', 'T-CM-1', 80000, -2, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000004a2', 'entry_fix', 'T-CM-1', 100000, 2, 'Sửa giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004a2', 'price_change', -40000, 'Giảm giá (giả)', 'approved');
select t.runs('ghi trả hàng 04a2', $q$ select t.tra('60000000-0000-0000-0000-0000000004a2', '50000000-0000-0000-0000-0000000004a2', 1) $q$);
select t.ok('4A.04 Trả 1 kg: nợ 80.000', t.no('20000000-0000-0000-0000-0000000004a2') = 80000, t.no('20000000-0000-0000-0000-0000000004a2')::text);
select t.runs('ghi trả hàng 04a3', $q$ select t.tra('60000000-0000-0000-0000-0000000004a3', '50000000-0000-0000-0000-0000000004a2', 1) $q$);
select t.ok('4A.05 Trả nốt 1 kg: nợ 0', t.no('20000000-0000-0000-0000-0000000004a2') = 0, t.no('20000000-0000-0000-0000-0000000004a2')::text);

-- Mục 2: đơn hai dòng A 1 kg × 100.000, B 1 kg × 500.000.
insert into public.orders (id, customer_id, delivery_on, shipping_payer) values ('20000000-0000-0000-0000-0000000004b1', :C0, private.vn_today(), 'customer');
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values
  ('50000000-0000-0000-0000-0000000004b1', '20000000-0000-0000-0000-0000000004b1', 'T-CM-1', 'kg', 1, 100000, 'manual'),
  ('50000000-0000-0000-0000-0000000004b2', '20000000-0000-0000-0000-0000000004b1', 'T-CM-2', 'kg', 1, 500000, 'manual');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000004b1';
select t.blocked_with('4B.01 Đổi giá dòng A giảm 150.000 (quá giá trị dòng A): bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004b1', 'price_change', -150000, 'Giảm giá (giả)', 'approved') $q$);
select t.ok('4B.02 Nợ vẫn 600.000', t.no('20000000-0000-0000-0000-0000000004b1') = 600000, t.no('20000000-0000-0000-0000-0000000004b1')::text);
select t.runs('4B.03 Đổi giá dòng A giảm 100.000 (đúng bằng giá trị dòng): được', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004b1', 'price_change', -100000, 'Giảm giá (giả)', 'approved') $q$);
select t.blocked_with('4B.04 Đổi giá dòng A giảm thêm 1 đồng: bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004b1', 'price_change', -1, 'Giảm giá (giả)', 'approved') $q$);
select t.runs('ghi trả hàng 04b1', $q$ select t.tra('60000000-0000-0000-0000-0000000004b1', '50000000-0000-0000-0000-0000000004b1', 1) $q$);
select t.ok('4B.05 Trả hết A (giá trị 0): nợ vẫn 500.000, không tăng', t.no('20000000-0000-0000-0000-0000000004b1') = 500000, t.no('20000000-0000-0000-0000-0000000004b1')::text);
-- (b) Dữ liệu cũ đã lỡ có dòng giá trị âm (ghi thẳng, bỏ qua quy tắc): trả hết dòng đó không làm tăng tiền hàng.
insert into public.orders (id, customer_id, delivery_on, shipping_payer) values ('20000000-0000-0000-0000-0000000004b2', :C0, private.vn_today(), 'customer');
insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values
  ('50000000-0000-0000-0000-0000000004b3', '20000000-0000-0000-0000-0000000004b2', 'T-CM-1', 'kg', 1, 100000, 'manual'),
  ('50000000-0000-0000-0000-0000000004b4', '20000000-0000-0000-0000-0000000004b2', 'T-CM-2', 'kg', 1, 500000, 'manual');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000004b2';
select t.as_admin();
alter table public.order_adjustments disable trigger c_guard;
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, goods_change, surcharge_change, reason, status, approved_at)
  values ('50000000-0000-0000-0000-0000000004b3', 'price_change', 'T-CM-1', 100000, 0, -150000, 0, 'Dữ liệu cũ (giả)', 'approved', now());
alter table public.order_adjustments enable trigger c_guard;
select t.as_user(:O);
select t.ok('4B.06 Dữ liệu cũ: nợ 450.000', t.no('20000000-0000-0000-0000-0000000004b2') = 450000, t.no('20000000-0000-0000-0000-0000000004b2')::text);
select t.runs('ghi trả hàng 04b2', $q$ select t.tra('60000000-0000-0000-0000-0000000004b2', '50000000-0000-0000-0000-0000000004b3', 1) $q$);
select t.ok('4B.07 Trả hết dòng giá trị âm: nợ không tăng (≤ 450.000)', t.no('20000000-0000-0000-0000-0000000004b2') <= 450000, t.no('20000000-0000-0000-0000-0000000004b2')::text);
select t.ok('4B.08 Không có lần trả, giao thiếu, giao nhầm (bớt) nào làm tăng tiền hàng', not exists (select 1 from public.order_adjustments
  where kind in ('short', 'return', 'wrong_item') and qty_change < 0 and goods_change > 0));

-- Bộ thử ngẫu nhiên 16/12: không đổi giá dòng đã trả hết (tăng giá thành nợ không có hàng).
select t.don('20000000-0000-0000-0000-0000000004c1', '50000000-0000-0000-0000-0000000004c1', :C0, 'T-CM-1', 1, 100000);
select t.runs('ghi trả hàng 04c1', $q$ select t.tra('60000000-0000-0000-0000-0000000004c1', '50000000-0000-0000-0000-0000000004c1', 1) $q$);
select t.blocked_with('4C.01 Tăng giá dòng đã trả hết: bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004c1', 'price_change', 20000, 'Tăng giá (giả)', 'approved') $q$);
select t.ok('4C.02 Nợ vẫn 0', t.no('20000000-0000-0000-0000-0000000004c1') = 0, t.no('20000000-0000-0000-0000-0000000004c1')::text);
-- Sửa ghi sai bớt không ghi đơn giá: lấy mức giá còn hàng (3 cái × 100.000: sửa 1 cái thành 33.333, giao thiếu 2, rồi bớt 1 không ghi giá).
select t.don('20000000-0000-0000-0000-0000000004c2', '50000000-0000-0000-0000-0000000004c2', :C0, 'T-HOP', 3, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004c2', 'entry_fix', 'T-HOP', 100000, -1, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000004c2', 'entry_fix', 'T-HOP', 33333, 1, 'Sửa giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000004c2', 'short', -2, 'Thiếu (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000004c2', 'entry_fix', -1, 'Bớt (giả)', 'approved');
select t.ok('4C.03 Phần bớt ghi đơn giá 33.333 (mức còn hàng), không để mức 100.000 thành số âm',
  (select unit_price = 33333 from public.order_adjustments where order_line_id = '50000000-0000-0000-0000-0000000004c2' and reason = 'Bớt (giả)')
  and t.no('20000000-0000-0000-0000-0000000004c2') = 0, t.no('20000000-0000-0000-0000-0000000004c2')::text);
-- Bộ thử ngẫu nhiên 16/12 (lượt 1.000 chuỗi): bớt có ghi đơn giá thì không quá số đang ghi ở đơn giá đó.
select t.don('20000000-0000-0000-0000-0000000004d1', '50000000-0000-0000-0000-0000000004d1', :C0, 'T-CM-1', 1.5, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004d1', 'entry_fix', 'T-CM-1', 100000, -1.5, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000004d1', 'entry_fix', 'T-CM-1', 120000, 1.5, 'Sửa giá (giả)', 'approved');
select t.blocked_with('4D.01 Bớt 1 kg ở giá 100.000 (đã sửa hết sang 120.000): bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000004d1', 'entry_fix', 'T-CM-1', 100000, -1, 'Bớt (giả)', 'approved') $q$);
select t.runs('4D.02 Bớt 1 kg ở giá 120.000: được', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('50000000-0000-0000-0000-0000000004d1', 'entry_fix', 'T-CM-1', 120000, -1, 'Bớt (giả)', 'approved') $q$);
select t.ok('4D.03 Còn 0,5 kg × 120.000: nợ 60.000', t.no('20000000-0000-0000-0000-0000000004d1') = 60000, t.no('20000000-0000-0000-0000-0000000004d1')::text);
-- ===== Codex soát 609e71c (16/12/2026) ============================================================================================
-- Mục 1: 1 kg A × 100.000, Sửa ghi sai thêm 1 kg A × 200.000 (tiền hàng 300.000), rồi sửa dòng 200.000 xuống 180.000: đúng 280.000
-- (trước khi sửa: 330.000, vì giá trị còn lại gộp hai mức giá thành bình quân 150.000/kg).
select t.don('20000000-0000-0000-0000-0000000004e1', '50000000-0000-0000-0000-0000000004e1', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004e1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.ok('4E.01 Sau khi ghi thêm 1 kg × 200.000: nợ 300.000', t.no('20000000-0000-0000-0000-0000000004e1') = 300000, t.no('20000000-0000-0000-0000-0000000004e1')::text);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004e1', 'entry_fix', 'T-CM-1', 200000, -1, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000004e1', 'entry_fix', 'T-CM-1', 180000, 1, 'Sửa giá (giả)', 'approved');
select t.ok('4E.02 Sửa dòng 200.000 xuống 180.000: nợ 280.000 (giảm đúng 20.000 như app xem trước)', t.no('20000000-0000-0000-0000-0000000004e1') = 280000, t.no('20000000-0000-0000-0000-0000000004e1')::text);
-- Cùng ví dụ, khách thu thêm 4,5%: 280.000 + 12.600.
select t.don('20000000-0000-0000-0000-0000000004e2', '50000000-0000-0000-0000-0000000004e2', :C4, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004e2', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004e2', 'entry_fix', 'T-CM-1', 200000, -1, 'Sửa giá (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000004e2', 'entry_fix', 'T-CM-1', 180000, 1, 'Sửa giá (giả)', 'approved');
select t.ok('4E.03 Thu thêm 4,5%: nợ 292.600', t.no('20000000-0000-0000-0000-0000000004e2') = 292600, t.no('20000000-0000-0000-0000-0000000004e2')::text);
-- Dòng đang có hai mức giá (1 kg × 100.000, 1 kg × 180.000): không đổi giá cả dòng (không biết đổi cho mức nào).
select t.blocked_with('4E.04 Đổi giá dòng đang có hai mức giá: bị chặn', 'HH86_PRICE_CHANGE_MIXED', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004e1', 'price_change', -20000, 'Giảm giá (giả)', 'approved') $q$);
-- Trả từng mức: trả 1 kg (mức giá gốc 100.000) còn 180.000, trả 1 kg nữa còn 0.
select t.runs('ghi trả hàng 04e1 lần 1', $q$ select t.tra('60000000-0000-0000-0000-0000000004e1', '50000000-0000-0000-0000-0000000004e1', 1) $q$);
select t.ok('4E.05 Trả 1 kg: nợ 180.000', t.no('20000000-0000-0000-0000-0000000004e1') = 180000, t.no('20000000-0000-0000-0000-0000000004e1')::text);
-- Còn một mức giá: đổi giá được, và tính vào đúng mức giá đó.
select t.runs('4E.06 Còn một mức giá: đổi giá giảm 30.000 được', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000004e1', 'price_change', -30000, 'Giảm giá (giả)', 'approved') $q$);
select t.ok('4E.07 Phần đổi giá ghi ở mức giá còn hàng (180.000)', coalesce((select bool_and(unit_price = 180000) from public.order_adjustments
  where order_line_id = '50000000-0000-0000-0000-0000000004e1' and kind = 'price_change'), false), '');
select t.ok('4E.08 Nợ 150.000', t.no('20000000-0000-0000-0000-0000000004e1') = 150000, t.no('20000000-0000-0000-0000-0000000004e1')::text);
select t.runs('ghi trả hàng 04e1 lần 2', $q$ select t.tra('60000000-0000-0000-0000-0000000004e3', '50000000-0000-0000-0000-0000000004e1', 1) $q$);
select t.ok('4E.09 Trả hết: nợ 0', t.no('20000000-0000-0000-0000-0000000004e1') = 0, t.no('20000000-0000-0000-0000-0000000004e1')::text);
-- Mục 4: 1 kg × 100.000 + Sửa ghi sai thêm 1 kg × 101.000, thu thêm 4,5%: trả 1 kg một lần và trả hai lần 0,5 kg ra cùng số nợ.
select t.don('20000000-0000-0000-0000-0000000004f1', '50000000-0000-0000-0000-0000000004f1', :C4, 'T-CM-1', 1, 100000);
select t.don('20000000-0000-0000-0000-0000000004f2', '50000000-0000-0000-0000-0000000004f2', :C4, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000004f1', 'entry_fix', 'T-CM-1', 101000, 1, 'Ghi thêm (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000004f2', 'entry_fix', 'T-CM-1', 101000, 1, 'Ghi thêm (giả)', 'approved');
select t.runs('ghi trả 04f1 1 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000004f1', '50000000-0000-0000-0000-0000000004f1', 1) $q$);
select t.runs('ghi trả 04f2 0,5 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000004f2', '50000000-0000-0000-0000-0000000004f2', 0.5) $q$);
select t.runs('ghi trả 04f2 0,5 kg nữa', $q$ select t.tra('60000000-0000-0000-0000-0000000004f3', '50000000-0000-0000-0000-0000000004f2', 0.5) $q$);
select t.ok('4F.01 Trả 1 kg một lần = trả hai lần 0,5 kg (cùng nợ, cùng thu thêm)',
  t.no('20000000-0000-0000-0000-0000000004f1') = t.no('20000000-0000-0000-0000-0000000004f2')
  and t.them('20000000-0000-0000-0000-0000000004f1') = t.them('20000000-0000-0000-0000-0000000004f2'),
  t.no('20000000-0000-0000-0000-0000000004f1')::text || ' / ' || t.no('20000000-0000-0000-0000-0000000004f2')::text);
-- ===== Codex soát b324109 (16/12/2026) ============================================================================================
-- Mục 1 (phương án tràn, chủ duyệt): 2 kg × 100.000, Sửa ghi sai thêm 2 kg × 200.000, đã trả 1 kg (mức 100.000).
-- Trả tiếp 2 kg một lần hay hai lần 1 kg: đều lấy 1 kg còn lại ở mức 100.000 rồi tràn sang 1 kg mức 200.000: nợ còn 200.000.
select t.don('20000000-0000-0000-0000-0000000005a1', '50000000-0000-0000-0000-0000000005a1', :C0, 'T-CM-1', 2, 100000);
select t.don('20000000-0000-0000-0000-0000000005a2', '50000000-0000-0000-0000-0000000005a2', :C0, 'T-CM-1', 2, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000005a1', 'entry_fix', 'T-CM-1', 200000, 2, 'Ghi thêm (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000005a2', 'entry_fix', 'T-CM-1', 200000, 2, 'Ghi thêm (giả)', 'approved');
select t.runs('5A trả 1 kg đầu (5a1)', $q$ select t.tra('60000000-0000-0000-0000-0000000005a1', '50000000-0000-0000-0000-0000000005a1', 1) $q$);
select t.runs('5A trả 1 kg đầu (5a2)', $q$ select t.tra('60000000-0000-0000-0000-0000000005a2', '50000000-0000-0000-0000-0000000005a2', 1) $q$);
select t.runs('5A trả tiếp 2 kg một lần', $q$ select t.tra('60000000-0000-0000-0000-0000000005a3', '50000000-0000-0000-0000-0000000005a1', 2) $q$);
select t.runs('5A trả tiếp 1 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000005a4', '50000000-0000-0000-0000-0000000005a2', 1) $q$);
select t.runs('5A trả tiếp 1 kg nữa', $q$ select t.tra('60000000-0000-0000-0000-0000000005a5', '50000000-0000-0000-0000-0000000005a2', 1) $q$);
select t.ok('5A.01 Trả 2 kg một lần: tràn sang mức sau, nợ còn 200.000', t.no('20000000-0000-0000-0000-0000000005a1') = 200000, t.no('20000000-0000-0000-0000-0000000005a1')::text);
select t.ok('5A.02 Trả hai lần 1 kg: nợ còn 200.000 (bằng trả một lần)', t.no('20000000-0000-0000-0000-0000000005a2') = 200000, t.no('20000000-0000-0000-0000-0000000005a2')::text);
-- Mục 5: 3,5 kg × 100.000, giảm giá 2.000, thêm 3,5 kg × 101.000; trả 1 kg một lần hay 0,5 kg + 0,5 kg: cùng số nợ (trước lệch 1 đồng).
select t.don('20000000-0000-0000-0000-0000000005b1', '50000000-0000-0000-0000-0000000005b1', :C0, 'T-CM-1', 3.5, 100000);
select t.don('20000000-0000-0000-0000-0000000005b2', '50000000-0000-0000-0000-0000000005b2', :C0, 'T-CM-1', 3.5, 100000);
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values
  ('50000000-0000-0000-0000-0000000005b1', 'price_change', -2000, 'Giảm giá (giả)', 'approved'), ('50000000-0000-0000-0000-0000000005b2', 'price_change', -2000, 'Giảm giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000005b1', 'entry_fix', 'T-CM-1', 101000, 3.5, 'Ghi thêm (giả)', 'approved'),
  ('50000000-0000-0000-0000-0000000005b2', 'entry_fix', 'T-CM-1', 101000, 3.5, 'Ghi thêm (giả)', 'approved');
select t.runs('5B trả 1 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000005b1', '50000000-0000-0000-0000-0000000005b1', 1) $q$);
select t.runs('5B trả 0,5 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000005b2', '50000000-0000-0000-0000-0000000005b2', 0.5) $q$);
select t.runs('5B trả 0,5 kg nữa', $q$ select t.tra('60000000-0000-0000-0000-0000000005b3', '50000000-0000-0000-0000-0000000005b2', 0.5) $q$);
select t.ok('5B.01 Trả 1 kg một lần = 0,5 kg + 0,5 kg', t.no('20000000-0000-0000-0000-0000000005b1') = t.no('20000000-0000-0000-0000-0000000005b2'),
  t.no('20000000-0000-0000-0000-0000000005b1')::text || ' / ' || t.no('20000000-0000-0000-0000-0000000005b2')::text);
-- Thu thêm 4,5% cộng dồn: 2 kg × 100.030; trả 1 kg một lần hay 0,5 kg + 0,5 kg: cùng thu thêm (trước: tính từng lần, lệch 1 đồng).
select t.don('20000000-0000-0000-0000-0000000005c1', '50000000-0000-0000-0000-0000000005c1', :C4, 'T-CM-1', 2, 100030);
select t.don('20000000-0000-0000-0000-0000000005c2', '50000000-0000-0000-0000-0000000005c2', :C4, 'T-CM-1', 2, 100030);
select t.runs('5C trả 1 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000005c1', '50000000-0000-0000-0000-0000000005c1', 1) $q$);
select t.runs('5C trả 0,5 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000005c2', '50000000-0000-0000-0000-0000000005c2', 0.5) $q$);
select t.runs('5C trả 0,5 kg nữa', $q$ select t.tra('60000000-0000-0000-0000-0000000005c3', '50000000-0000-0000-0000-0000000005c2', 0.5) $q$);
select t.ok('5C.01 Thu thêm 4,5%: trả 1 kg một lần = 0,5 kg + 0,5 kg (nợ 104.531)', t.no('20000000-0000-0000-0000-0000000005c1') = 104531
  and t.no('20000000-0000-0000-0000-0000000005c2') = 104531, t.no('20000000-0000-0000-0000-0000000005c1')::text || ' / ' || t.no('20000000-0000-0000-0000-0000000005c2')::text);
-- Mục 2: 1 kg × 100.000 + 1 kg × 200.000; yêu cầu trả 1 kg ở mức 100.000 đang chờ duyệt. Đổi giá cả dòng: phải chặn (vẫn còn hai mức đã duyệt),
-- không được dồn cả 50.000 vào mức 200.000.
select t.don('20000000-0000-0000-0000-0000000005d1', '50000000-0000-0000-0000-0000000005d1', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000005d1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.runs('5D gửi yêu cầu trả 1 kg (chờ duyệt)', $q$ select t.tra('60000000-0000-0000-0000-0000000005d1', '50000000-0000-0000-0000-0000000005d1', 1, 'pending') $q$);
select t.blocked_with('5D.01 Đổi giá cả dòng khi yêu cầu trả còn chờ: chặn (hai mức đã duyệt)', 'HH86_PRICE_CHANGE_MIXED', $q$
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('50000000-0000-0000-0000-0000000005d1', 'price_change', -50000, 'Giảm giá (giả)', 'approved') $q$);
update public.order_adjustments set status = 'rejected' where id = '60000000-0000-0000-0000-0000000005d1';
select t.ok('5D.02 Từ chối yêu cầu trả: nợ vẫn 300.000', t.no('20000000-0000-0000-0000-0000000005d1') = 300000, t.no('20000000-0000-0000-0000-0000000005d1')::text);
-- Lúc duyệt: đổi giá gửi khi chỉ còn một mức; trước khi duyệt có thêm mức khác: duyệt bị chặn.
select t.don('20000000-0000-0000-0000-0000000005d2', '50000000-0000-0000-0000-0000000005d2', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status) values
  ('60000000-0000-0000-0000-0000000005d2', '50000000-0000-0000-0000-0000000005d2', 'price_change', -10000, 'Giảm giá (giả)', 'pending');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000005d2', 'entry_fix', 'T-CM-1', 150000, 1, 'Ghi thêm (giả)', 'approved');
select t.blocked_with('5D.03 Duyệt đổi giá khi dòng đã có hai mức: chặn', 'HH86_PRICE_CHANGE_MIXED', $q$
  update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-0000000005d2' $q$);
-- ===== Codex soát ab63667 (16/12/2026) ============================================================================================
-- Mục 1: duyệt muộn không được đổi thứ tự mức giá của các lần trả đã chốt. Mức giá xếp theo lúc CÓ HIỆU LỰC (lúc duyệt) đầu tiên.
-- 1 kg × 150.000; bán hàng xin thêm 1 kg × 100.000 (chờ); chủ thêm 1 kg × 300.000 rồi 1 kg × 100.000; trả 2 kg (150.000 + 300.000);
-- duyệt yêu cầu: còn 2 kg × 100.000 = 200.000; trả hết 2 kg: nợ 0.
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000006a1', '50000000-0000-0000-0000-0000000006a1', :C0, 'T-CM-1', 1, 150000);
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('60000000-0000-0000-0000-0000000006a0', '50000000-0000-0000-0000-0000000006a1', 'entry_fix', 'T-CM-1', 100000, 1, 'Ghi thêm (giả)', 'pending');
select t.as_user(:O);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000006a1', 'entry_fix', 'T-CM-1', 300000, 1, 'Ghi thêm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000006a1', 'entry_fix', 'T-CM-1', 100000, 1, 'Ghi thêm (giả)', 'approved');
select t.runs('6A trả 2 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000006a1', '50000000-0000-0000-0000-0000000006a1', 2) $q$);
select t.ok('6A.01 Trả 2 kg: giảm 450.000, nợ 100.000', t.no('20000000-0000-0000-0000-0000000006a1') = 100000, t.no('20000000-0000-0000-0000-0000000006a1')::text);
select t.as_user(:K);
update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-0000000006a0';
select t.as_user(:O);
select t.ok('6A.02 Duyệt yêu cầu thêm: nợ 200.000', t.no('20000000-0000-0000-0000-0000000006a1') = 200000, t.no('20000000-0000-0000-0000-0000000006a1')::text);
select t.ok('6A.03 Các mức còn: chỉ 2 kg × 100.000, giá trị 200.000 (không mức âm)',
  (select string_agg(r.price || ':' || trim_scale(r.q) || ':' || r.v, ',' order by r.price) from private.sku_replay('50000000-0000-0000-0000-0000000006a1', 'T-CM-1', null) r where r.q <> 0 or r.v <> 0) = '100000:2:200000',
  (select string_agg(r.price || ':' || r.q || ':' || r.v, ',' order by r.price) from private.sku_replay('50000000-0000-0000-0000-0000000006a1', 'T-CM-1', null) r));
select t.runs('6A.04 Trả hết 2 kg: ghi được', $q$ select t.tra('60000000-0000-0000-0000-0000000006a2', '50000000-0000-0000-0000-0000000006a1', 2) $q$);
select t.ok('6A.05 Trả hết: nợ 0', t.no('20000000-0000-0000-0000-0000000006a1') = 0, t.no('20000000-0000-0000-0000-0000000006a1')::text);
-- Mục 2: Sửa ghi sai bớt ở một đơn giá không tràn sang mức khác. 1 kg × 100.000 + 1 kg × 200.000.
-- (a) Bán hàng xin bớt 1 kg × 100.000 (chờ); chủ cũng bớt 1 kg × 100.000: bị chặn (mức 100.000 đã có yêu cầu giữ chỗ).
select t.don('20000000-0000-0000-0000-0000000006b1', '50000000-0000-0000-0000-0000000006b1', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000006b1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('60000000-0000-0000-0000-0000000006b0', '50000000-0000-0000-0000-0000000006b1', 'entry_fix', 'T-CM-1', 100000, -1, 'Ghi bớt (giả)', 'pending');
select t.as_user(:O);
select t.blocked_with('6B.01 Chủ bớt 1 kg × 100.000 khi mức này đã có yêu cầu bớt chờ duyệt: chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000006b1', 'entry_fix', 'T-CM-1', 100000, -1, 'Ghi bớt (giả)', 'approved') $q$);
-- (b) Mức 100.000 hết vì lần trả hàng (tràn từ mức đầu); duyệt yêu cầu bớt 1 kg × 100.000: chặn, không trừ mức 200.000.
select t.don('20000000-0000-0000-0000-0000000006b2', '50000000-0000-0000-0000-0000000006b2', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000006b2', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('60000000-0000-0000-0000-0000000006b3', '50000000-0000-0000-0000-0000000006b2', 'entry_fix', 'T-CM-1', 100000, -1, 'Ghi bớt (giả)', 'pending');
select t.as_user(:O);
select t.runs('6B trả 1 kg (lấy mức 100.000)', $q$ select t.tra('60000000-0000-0000-0000-0000000006b4', '50000000-0000-0000-0000-0000000006b2', 1) $q$);
select t.ok('6B.02 Sau trả 1 kg: nợ 200.000', t.no('20000000-0000-0000-0000-0000000006b2') = 200000, t.no('20000000-0000-0000-0000-0000000006b2')::text);
select t.as_user(:K);
select t.blocked_with('6B.03 Duyệt yêu cầu bớt 1 kg × 100.000 khi mức đó đã hết: chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-0000000006b3' $q$);
select t.ok('6B.04 Nợ vẫn 200.000 (không về 0)', t.no('20000000-0000-0000-0000-0000000006b2') = 200000, t.no('20000000-0000-0000-0000-0000000006b2')::text);
select t.as_user(:O);
-- (c) Sửa ghi sai bớt không ghi đơn giá: lấy mức đầu còn hàng, không tràn (bớt 2 kg khi mức đầu chỉ còn 1 kg: chặn).
select t.don('20000000-0000-0000-0000-0000000006b5', '50000000-0000-0000-0000-0000000006b5', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000006b5', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.blocked_with('6B.05 Sửa ghi sai bớt 2 kg không ghi giá (mức đầu còn 1 kg): chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000006b5', 'entry_fix', -2, 'Ghi bớt (giả)', 'approved') $q$);
-- Mục 4: thu thêm của dòng khách chịu tính trên tiền hàng ĐÃ DUYỆT (không gồm yêu cầu đang chờ).
-- 2,5 kg × 101.000, 4,5%: trả 0,5 kg; bán hàng xin trả 0,5 kg (chờ); 0,5 kg lần trả đầu hỏng, khách chịu; từ chối yêu cầu: thu thêm 11.363.
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000006d1', '50000000-0000-0000-0000-0000000006d1', :C4, 'T-CM-1', 2.5, 101000);
select t.runs('6D trả 0,5 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000006d1', '50000000-0000-0000-0000-0000000006d1', 0.5) $q$);
select t.as_user(:A);
select t.runs('6D xin trả 0,5 kg (chờ)', $q$ select t.tra('60000000-0000-0000-0000-0000000006d2', '50000000-0000-0000-0000-0000000006d1', 0.5, 'pending') $q$);
select t.as_user(:O);
insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer) values
  ('20000000-0000-0000-0000-0000000006d1', '50000000-0000-0000-0000-0000000006d1', '60000000-0000-0000-0000-0000000006d1', 0.5, 'discard', 'customer');
update public.order_adjustments set status = 'rejected' where id = '60000000-0000-0000-0000-0000000006d2';
select t.ok('6D.01 Khách chịu khi có yêu cầu chờ, rồi từ chối: thu thêm 11.363 (bằng lúc giao)', t.them('20000000-0000-0000-0000-0000000006d1') = 11363,
  t.them('20000000-0000-0000-0000-0000000006d1')::text);
select t.ok('6D.02 Nợ 263.863', t.no('20000000-0000-0000-0000-0000000006d1') = 263863, t.no('20000000-0000-0000-0000-0000000006d1')::text);
-- ===== Codex soát ab63667 mục 3 (chủ chọn 16/12/2026: theo thứ tự tràn) =========================================================
-- Hàng hỏng khách chịu của một lần trả tràn nhiều mức: kg hỏng tính theo đúng thứ tự lần trả đã lấy (mức sớm nhất trước).
-- 1 kg × 100.000 + Sửa ghi sai 1 kg × 200.000; trả 2 kg một lần (−300.000).
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000007a1', '50000000-0000-0000-0000-0000000007a1', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000007a1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.runs('7A trả 2 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000007a1', '50000000-0000-0000-0000-0000000007a1', 2) $q$);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values
  ('70000000-0000-0000-0000-0000000007a1', '20000000-0000-0000-0000-0000000007a1', '50000000-0000-0000-0000-0000000007a1', '60000000-0000-0000-0000-0000000007a1', 1, 'discard', 'customer');
select t.ok('7A.01 Hỏng 1 kg khách chịu: 100.000 (mức đầu của lần trả), không phải 150.000', t.no('20000000-0000-0000-0000-0000000007a1') = 100000, t.no('20000000-0000-0000-0000-0000000007a1')::text);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values
  ('70000000-0000-0000-0000-0000000007a2', '20000000-0000-0000-0000-0000000007a1', '50000000-0000-0000-0000-0000000007a1', '60000000-0000-0000-0000-0000000007a1', 1, 'discard', 'customer');
select t.ok('7A.02 Hỏng thêm 1 kg: tổng khách chịu 300.000', t.no('20000000-0000-0000-0000-0000000007a1') = 300000, t.no('20000000-0000-0000-0000-0000000007a1')::text);
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '70000000-0000-0000-0000-0000000007a2';
select t.ok('7A.03 Bỏ dòng hỏng thứ hai: còn 100.000', t.no('20000000-0000-0000-0000-0000000007a1') = 100000, t.no('20000000-0000-0000-0000-0000000007a1')::text);
-- Cùng đơn nhưng trả hai lần 1 kg (mức 100.000 rồi mức 200.000), hỏng 1 kg của lần trả đầu: cũng 100.000.
select t.don('20000000-0000-0000-0000-0000000007b1', '50000000-0000-0000-0000-0000000007b1', :C0, 'T-CM-1', 1, 100000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000007b1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.runs('7B trả 1 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000007b1', '50000000-0000-0000-0000-0000000007b1', 1) $q$);
select t.runs('7B trả 1 kg nữa', $q$ select t.tra('60000000-0000-0000-0000-0000000007b2', '50000000-0000-0000-0000-0000000007b1', 1) $q$);
insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer) values
  ('20000000-0000-0000-0000-0000000007b1', '50000000-0000-0000-0000-0000000007b1', '60000000-0000-0000-0000-0000000007b1', 1, 'discard', 'customer');
select t.ok('7B.01 Trả hai lần, hỏng 1 kg lần đầu: 100.000 (bằng trả một lần)', t.no('20000000-0000-0000-0000-0000000007b1') = 100000, t.no('20000000-0000-0000-0000-0000000007b1')::text);
-- Hủy đơn sau 7A: khoản nợ hàng hỏng riêng giữ đúng 100.000.
select t.runs('7C hủy đơn 7a1', $q$ select public.hh86_ghi_huy_giao('80000000-0000-0000-0000-0000000007c1', '20000000-0000-0000-0000-0000000007a1', 'cancel_order', 'Lý do giả', 'other', 'failed_delivery', 'approved', null) $q$);
select t.ok('7C.01 Hủy đơn: khoản nợ hàng hỏng 100.000', (select sum(goods_amount) from public.receivables where order_id = '20000000-0000-0000-0000-0000000007a1' and source_kind = 'damage' and voided_at is null) = 100000,
  (select sum(goods_amount) from public.receivables where order_id = '20000000-0000-0000-0000-0000000007a1' and source_kind = 'damage' and voided_at is null)::text);
-- Có chiết khấu 30.000: mức 100.000 còn 70.000, mức 200.000 còn 140.000; trả 2 kg (−210.000), hỏng 1 kg: khách chịu 70.000.
select t.don('20000000-0000-0000-0000-0000000007d1', '50000000-0000-0000-0000-0000000007d1', :C0, 'T-CM-1', 1, 100000, 30000);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000007d1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.runs('7D trả 2 kg', $q$ select t.tra('60000000-0000-0000-0000-0000000007d1', '50000000-0000-0000-0000-0000000007d1', 2) $q$);
insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer) values
  ('20000000-0000-0000-0000-0000000007d1', '50000000-0000-0000-0000-0000000007d1', '60000000-0000-0000-0000-0000000007d1', 1, 'discard', 'customer');
select t.ok('7D.01 Có chiết khấu, hỏng 1 kg: khách chịu 70.000', t.no('20000000-0000-0000-0000-0000000007d1') = 70000, t.no('20000000-0000-0000-0000-0000000007d1')::text);
-- ===== Codex soát cb1b061 (16/12/2026): chủ duyệt "mỗi dòng một giá" ==========================================================
-- Một dòng đơn, mỗi sản phẩm, chỉ có MỘT mức giá còn hàng. Chặn khi ghi (kể cả yêu cầu chờ duyệt) và khi duyệt (kể cả yêu cầu cũ).
-- Từ đây bật lại chốt chặn "mỗi dòng một giá" (các mục trên là dữ liệu cũ, tạo trước quy tắc).
select t.as_admin(); select t.chot(true);
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000008a1', '50000000-0000-0000-0000-0000000008a1', :C0, 'T-CM-1', 2, 100000);
-- Đường 1: Sửa ghi sai thêm cùng sản phẩm khác giá (ví dụ Codex b324109/ab63667: 1 kg × 100.000 + 1 kg × 200.000).
select t.blocked_with('8A.01 Chủ Sửa ghi sai thêm 1 kg × 200.000 vào dòng 100.000: chặn', 'HH86_LINE_ONE_PRICE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved') $q$);
select t.as_user(:A);
select t.blocked_with('8A.02 Bán hàng xin thêm 1 kg × 200.000 (chờ duyệt): chặn ngay khi gửi', 'HH86_LINE_ONE_PRICE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'pending') $q$);
-- Đường 2: yêu cầu chờ duyệt tạo TRƯỚC khi có quy tắc (ví dụ Codex ab63667 mục 1: 1 kg × 150.000, xin thêm 1 kg × 100.000): chặn lúc duyệt.
select t.as_admin(); select t.chot(false); select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('60000000-0000-0000-0000-0000000008a2', '50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 150000, 1, 'Ghi thêm (giả)', 'pending');
select t.as_admin(); select t.chot(true); select t.as_user(:K);
select t.blocked_with('8A.03 Duyệt yêu cầu thêm giá khác tạo từ trước: chặn', 'HH86_LINE_ONE_PRICE', $q$
  update public.order_adjustments set status = 'approved' where id = '60000000-0000-0000-0000-0000000008a2' $q$);
select t.runs('8A.04 Từ chối yêu cầu đó: được', $q$ update public.order_adjustments set status = 'rejected' where id = '60000000-0000-0000-0000-0000000008a2' $q$);
-- Đường 3: sửa giá MỘT PHẦN của dòng (bớt 1 kg giá cũ, thêm 1 kg giá mới): còn hai mức: chặn. Sửa giá CẢ dòng: được.
select t.as_user(:O);
select t.blocked_with('8A.05 Sửa giá 1 kg trong 2 kg (100.000 → 120.000): chặn', 'HH86_LINE_ONE_PRICE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 100000, -1, 'Sửa giá (giả)', 'approved'),
    ('50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 120000, 1, 'Sửa giá (giả)', 'approved') $q$);
select t.as_user(:A);
select t.blocked_with('8A.06 Bán hàng xin sửa giá 1 kg trong 2 kg (chờ duyệt): chặn khi gửi', 'HH86_LINE_ONE_PRICE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 100000, -1, 'Sửa giá (giả)', 'pending'),
    ('50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 120000, 1, 'Sửa giá (giả)', 'pending') $q$);
select t.runs('8A.07 Bán hàng xin sửa giá cả dòng 2 kg (chờ duyệt): được', $q$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('60000000-0000-0000-0000-0000000008a3', '50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 100000, -2, 'Sửa giá (giả)', 'pending'),
    ('60000000-0000-0000-0000-0000000008a4', '50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 120000, 2, 'Sửa giá (giả)', 'pending') $q$);
select t.as_user(:K);
select t.runs('8A.08 Duyệt cả cặp cùng lúc: được', $q$ update public.order_adjustments set status = 'approved'
  where id in ('60000000-0000-0000-0000-0000000008a3', '60000000-0000-0000-0000-0000000008a4') $q$);
select t.as_user(:O);
select t.ok('8A.09 Dòng còn một mức: 2 kg × 120.000, nợ 240.000', t.no('20000000-0000-0000-0000-0000000008a1') = 240000
  and (select count(*) from private.sku_replay('50000000-0000-0000-0000-0000000008a1', 'T-CM-1', null) r where r.q > 0) = 1, t.no('20000000-0000-0000-0000-0000000008a1')::text);
select t.runs('8A.10 Thêm cùng giá đang có (1 kg × 120.000): được', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000008a1', 'entry_fix', 'T-CM-1', 120000, 1, 'Ghi thêm (giả)', 'approved') $q$);
-- Đường 4: giao nhầm sang cùng một sản phẩm khác hai lần với hai giá: lần sau chặn.
select t.runs('8A.11 Giao nhầm 1 kg sang T-CM-2 × 90.000: được', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000008a1', 'wrong_item', null, null, -1, 'Giao nhầm (giả)', 'approved'),
    ('50000000-0000-0000-0000-0000000008a1', 'wrong_item', 'T-CM-2', 90000, 1, 'Giao nhầm (giả)', 'approved') $q$);
select t.blocked_with('8A.12 Giao nhầm tiếp 1 kg sang T-CM-2 × 95.000 (giá khác) trên cùng dòng: chặn', 'HH86_LINE_ONE_PRICE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000008a1', 'wrong_item', null, null, -1, 'Giao nhầm (giả)', 'approved'),
    ('50000000-0000-0000-0000-0000000008a1', 'wrong_item', 'T-CM-2', 95000, 1, 'Giao nhầm (giả)', 'approved') $q$);
-- Dữ liệu cũ đã có hai mức (tạo trước quy tắc): trả hàng, giao thiếu vẫn làm được (không tạo thêm mức).
select t.don('20000000-0000-0000-0000-0000000008b1', '50000000-0000-0000-0000-0000000008b1', :C0, 'T-CM-1', 1, 100000);
select t.as_admin(); select t.chot(false); select t.as_user(:O);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000008b1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.as_admin(); select t.chot(true); select t.as_user(:O);
select t.runs('8A.13 Dòng cũ có hai mức: trả 1 kg vẫn được', $q$ select t.tra('60000000-0000-0000-0000-0000000008b1', '50000000-0000-0000-0000-0000000008b1', 1) $q$);
select t.ok('8A.14 Dòng cũ: nợ còn 200.000', t.no('20000000-0000-0000-0000-0000000008b1') = 200000, t.no('20000000-0000-0000-0000-0000000008b1')::text);
-- Dòng cũ hai mức (1 kg × 100.000 + 1 kg × 200.000): bán hàng xin gộp về một giá thì được (cả khi gửi và khi duyệt); sang giá thứ ba thì chặn.
select t.don('20000000-0000-0000-0000-0000000008c1', '50000000-0000-0000-0000-0000000008c1', :C0, 'T-CM-1', 1, 100000);
select t.as_admin(); select t.chot(false); select t.as_user(:O);
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('50000000-0000-0000-0000-0000000008c1', 'entry_fix', 'T-CM-1', 200000, 1, 'Ghi thêm (giả)', 'approved');
select t.as_admin(); select t.chot(true); select t.as_user(:A);
select t.blocked_with('8A.16 Dòng cũ hai mức: sửa mức 200.000 sang giá thứ ba 150.000, chặn', 'HH86_LINE_ONE_PRICE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason) values
    ('50000000-0000-0000-0000-0000000008c1', 'entry_fix', 'T-CM-1', 200000, -1, 'Sửa giá (giả)'),
    ('50000000-0000-0000-0000-0000000008c1', 'entry_fix', 'T-CM-1', 150000, 1, 'Sửa giá (giả)') $q$);
select t.runs('8A.15 Dòng cũ hai mức: xin gộp mức 200.000 về 100.000, được', $q$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason) values
    ('60000000-0000-0000-0000-0000000008c3', '50000000-0000-0000-0000-0000000008c1', 'entry_fix', 'T-CM-1', 200000, -1, 'Sửa giá (giả)'),
    ('60000000-0000-0000-0000-0000000008c4', '50000000-0000-0000-0000-0000000008c1', 'entry_fix', 'T-CM-1', 100000, 1, 'Sửa giá (giả)') $q$);
select t.as_user(:K);
select t.runs('8A.17 Duyệt yêu cầu gộp: được, còn 2 kg × 100.000', $q$ update public.order_adjustments set status = 'approved'
  where id in ('60000000-0000-0000-0000-0000000008c3', '60000000-0000-0000-0000-0000000008c4') $q$);
select t.ok('8A.18 Dòng gộp: nợ 200.000', t.no('20000000-0000-0000-0000-0000000008c1') = 200000, t.no('20000000-0000-0000-0000-0000000008c1')::text);
select t.as_user(:O);
-- (b) Quyền: hàm dựng lại nội bộ không gọi thẳng được từ tài khoản đăng nhập; các quy tắc vẫn chạy (7A ở trên ghi khách chịu qua chúng).
select t.blocked_with('8P.01 Người đăng nhập gọi thẳng private.sku_replay_x: không có quyền', 'permission denied', $q$
  select count(*) from private.sku_replay_x('50000000-0000-0000-0000-0000000008a1', 'T-CM-1', null, null, null, null) $q$);
select t.blocked_with('8P.02 Người đăng nhập gọi thẳng private.removal_value: không có quyền', 'permission denied', $q$
  select private.removal_value('60000000-0000-0000-0000-0000000008b1', 1) $q$);
select t.runs('8P.03 Trả hàng (quy tắc dùng sku_replay) vẫn chạy với tài khoản đăng nhập', $q$ select t.tra('60000000-0000-0000-0000-0000000008b2', '50000000-0000-0000-0000-0000000008b1', 1) $q$);
-- ===== Codex soát dcef83a (16/12/2026) ============================================================================================
-- Mục 1: một lần ghi trực tiếp có hai bản ghi cùng dòng: bớt 1 kg × 100.000 (chờ duyệt) và thêm 1 kg × 200.000 (đã duyệt).
-- Đã duyệt thực tế có hai mức (1 kg × 100.000 + 1 kg × 200.000): phải chặn.
select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000009a1', '50000000-0000-0000-0000-0000000009a1', :C0, 'T-CM-1', 1, 100000);
select t.blocked_with('9A.01 Bớt 100.000 (chờ) + thêm 200.000 (đã duyệt) trong một lần ghi: chặn', 'HH86_LINE_ONE_PRICE', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('50000000-0000-0000-0000-0000000009a1', 'entry_fix', 'T-CM-1', 100000, -1, 'Sửa giá (giả)', 'pending'),
    ('50000000-0000-0000-0000-0000000009a1', 'entry_fix', 'T-CM-1', 200000, 1, 'Sửa giá (giả)', 'approved') $q$);
select t.ok('9A.02 Dòng vẫn một mức: nợ 100.000', t.no('20000000-0000-0000-0000-0000000009a1') = 100000, t.no('20000000-0000-0000-0000-0000000009a1')::text);
-- Ngược lại: thêm 200.000 (chờ) + bớt 100.000 (đã duyệt): duyệt phần chờ thì còn một mức; nhưng nếu từ chối thì dòng còn 0 kg, vẫn một mức: được.
select t.runs('9A.03 Bớt 100.000 (đã duyệt) + thêm 200.000 (chờ): được (hai trạng thái đều một mức)', $q$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('60000000-0000-0000-0000-0000000009a2', '50000000-0000-0000-0000-0000000009a1', 'entry_fix', 'T-CM-1', 100000, -1, 'Sửa giá (giả)', 'approved'),
    ('60000000-0000-0000-0000-0000000009a3', '50000000-0000-0000-0000-0000000009a1', 'entry_fix', 'T-CM-1', 200000, 1, 'Sửa giá (giả)', 'pending') $q$);
-- Mục 3: bản ghi trùng giờ (cùng một giao dịch, như máy chủ ghi thật), mã cố định: bớt 3 kg có mã NHỎ hơn bản ghi thêm 1 kg.
-- 2 kg × 280.000, thêm 1 kg × 280.000, sửa cả 3 kg sang 250.000: được, nợ 750.000 (trước: tùy mã, có lúc chặn nhầm).
select t.as_admin(); alter table public.order_adjustments disable trigger zz_gio_that; select t.as_user(:O);
select t.don('20000000-0000-0000-0000-0000000009b1', '50000000-0000-0000-0000-0000000009b1', :C0, 'T-CM-1', 2, 280000);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('60000000-0000-0000-0000-0000000009b9', '50000000-0000-0000-0000-0000000009b1', 'entry_fix', 'T-CM-1', 280000, 1, 'Ghi thiếu (giả)', 'approved');
select t.runs('9B.01 Trùng giờ, mã bản ghi bớt nhỏ hơn: sửa cả 3 kg sang 250.000 được', $q$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    ('60000000-0000-0000-0000-0000000009b1', '50000000-0000-0000-0000-0000000009b1', 'entry_fix', 'T-CM-1', 280000, -3, 'Sửa giá (giả)', 'approved'),
    ('60000000-0000-0000-0000-0000000009b2', '50000000-0000-0000-0000-0000000009b1', 'entry_fix', 'T-CM-1', 250000, 3, 'Sửa giá (giả)', 'approved') $q$);
select t.ok('9B.02 Nợ 750.000, còn một mức 3 kg × 250.000', t.no('20000000-0000-0000-0000-0000000009b1') = 750000
  and (select string_agg(r.price || '×' || trim_scale(r.q), ',') from private.sku_replay('50000000-0000-0000-0000-0000000009b1', 'T-CM-1', null) r where r.q > 0) = '250000×3',
  t.no('20000000-0000-0000-0000-0000000009b1')::text);
select t.as_admin(); alter table public.order_adjustments enable trigger zz_gio_that; select t.as_user(:O);
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
