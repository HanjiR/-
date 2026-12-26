-- HH86 Food — Kho thành phẩm bước 2 (chủ DUYỆT 22/12/2026): gắn kho với đơn hàng, giao thẳng từ xưởng. Từng dòng của bảng mục 1 docs/kho-thanh-pham.md.
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Hai người cùng giao, có kho và không kho giống từng đồng, chuỗi ngẫu nhiên: supabase/tests/kho/chay.sh và supabase/tests/ngau_nhien/chay.sh (HH86_NN_KHO=1).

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
-- Kiểm một câu hỏi đúng/sai viết dạng chữ: lỗi (ví dụ cột, hàm chưa có trên mã cũ) thì tính là KHÔNG ĐẠT, chạy tiếp mục sau.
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
\set M '''00000000-0000-0000-0000-00000000000e'''
insert into public.products (sku, name, base_unit) values ('T-A', 'Chả giả A', 'kg'), ('T-B', 'Chả giả B', 'kg'), ('T-C', 'Hộp giả C', 'piece'), ('T-D', 'Chả giả D', 'kg');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('10000000-0000-0000-0000-000000000001', 'T-01', 'Khách giả 1', 't_rest', :A, '0900 000 001', 'active');

create function t.op(n integer) returns uuid language sql immutable as $$ select ('70000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.ton(s text) returns numeric language sql as $$ select ton from public.hh86_kho_ton() where sku = s $$;
-- Các lô còn hàng, lô cũ trước, dạng "giá×số"; phần nợ lô là "?".
create function t.lo(s text) returns text language sql security definer set search_path = '' as $$
  select string_agg(coalesce(gia::text, 'chưa giá') || '×' || trim_scale(q), ' ' order by d, sq) from (
    select l.received_on d, l.seq sq, (select c.unit_cost from public.stock_lot_costs c where c.lot_id = l.id order by c.id desc limit 1) gia, sum(m.qty) q
      from public.stock_lots l join public.stock_moves m on m.lot_id = l.id where l.sku = s group by l.id having sum(m.qty) <> 0) x $$;
create function t.no_lo(s text) returns numeric language sql security definer set search_path = '' as $$
  select coalesce(sum(m.qty), 0) from public.stock_moves m where m.sku = s and m.lot_id is null $$;
-- Một lần ghi đang giữ lô nào, bao nhiêu.
create function t.lay(o uuid) returns text language sql security definer set search_path = '' as $$
  select string_agg(coalesce(gia::text, '?') || '×' || trim_scale(q), ' ' order by sq nulls last) from (
    select l.seq sq, (select c.unit_cost from public.stock_lot_costs c where c.lot_id = l.id order by c.id desc limit 1) gia, sum(m.qty) q
      from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id where coalesce(m.for_op, m.op_id) = o group by l.id having sum(m.qty) <> 0) x $$;
create function t.lo_vay(p text) returns uuid language sql security definer set search_path = '' as $$ select id from public.stock_lots where party = p order by seq desc limit 1 $$;
grant execute on all functions in schema t to authenticated, anon;
create function t.dem(text) returns bigint language plpgsql security definer set search_path = '' as $$ declare n bigint; begin execute 'select count(*) from public.' || $1 into n; return n; end $$;
grant execute on function t.dem(text) to authenticated, anon;


-- Mã đơn, dòng đơn: đơn n là 2…n; dòng k của đơn n là 3…n*10+k.
create function t.d(n integer) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.l(n integer) returns uuid language sql immutable as $$ select ('30000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- Tạo đơn: các cặp sản phẩm, số lượng. Giá bán 500.000.
create function t.don(n integer, skus text[], qs numeric[]) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today());
  for i in 1 .. array_length(skus, 1) loop
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + i), t.d(n), skus[i], qs[i], 500000, 'manual');
  end loop;
end $$;
create function t.giao(n integer) returns void language sql as $$ update public.orders set status = 'delivered' where id = t.d(n) $$;
create function t.dc(line integer, k text, q numeric, s text default null, p bigint default null, st text default 'approved', i uuid default gen_random_uuid()) returns uuid language sql as $$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (i, t.l(line), k, s, p, q, 'Lý do giả', st) returning id $$;
-- Sửa ghi sai có ghi nguồn (25/12/2026): kho hay xuong.
create function t.dcn(line integer, q numeric, s text, p bigint, ng text, st text default 'approved', i uuid default gen_random_uuid()) returns uuid language sql as $$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (i, t.l(line), 'entry_fix', s, p, q, 'Lý do giả', st, ng) returning id $$;
create function t.huy(i integer, n integer, k text, ck text default null) returns void language sql as $$
  select public.hh86_ghi_huy_giao(t.op(i), t.d(n), k, 'Lý do giả', null, ck, 'approved', null) $$;
-- Hàng hoàn về: nguồn là lần trả (a) hoặc lần hủy việc giao (r).
create function t.ve(i integer, n integer, line integer, q numeric, c text, a uuid default null, r uuid default null, payer text default null) returns void language sql as $$
  insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, reversal_id, qty, condition, payer) values (t.op(i), t.d(n), t.l(line), a, r, q, c, payer) $$;
create function t.bo_ve(i integer) returns void language sql as $$ update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.op(i) $$;
-- Dòng đơn đang giữ lô nào, bao nhiêu.
create function t.giu(line integer, s text default null) returns text language sql security definer set search_path = '' as $$
  select coalesce(string_agg(coalesce(gia::text, case when lid is null then '?' else 'chưa giá' end) || '×' || trim_scale(q), ' ' order by sq nulls last), '-') from (
    select l.id lid, l.seq sq, (select c.unit_cost from public.stock_lot_costs c where c.lot_id = l.id order by c.id desc limit 1) gia, -sum(m.qty) q
      from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id
     where coalesce(m.for_op, m.op_id) in (select k.op_id from public.stock_moves k where k.order_line_id = t.l(line) and k.for_op is null) and (s is null or m.sku = s)
     group by l.id having sum(m.qty) <> 0) x $$;
-- Bất biến kho, xem sau từng nhóm: lô không âm; còn thiếu lô thì mọi lô đã hết; dòng gán lô tổng 0; sổ kho của đơn đúng số lẽ ra đã xuất.
create function t.bat_bien() returns text language sql security definer set search_path = '' as $$
  select coalesce(string_agg(x, '; '), '') from (
    select 'lô âm ' || lot_id as x from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0
    union all select 'thiếu mà còn lô ' || m.sku from (select sku from public.stock_moves where lot_id is null group by sku having sum(qty) < 0) m where exists (select 1 from private.stock_open_lots(m.sku))
    union all select 'thiếu dương ' || sku from public.stock_moves where lot_id is null group by sku having sum(qty) > 0
    union all select 'gán lô lệch' from public.stock_moves where kind = 'assign' group by op_id, for_op having sum(qty) <> 0
    union all select 'đơn lệch ' || w.line_id from public.orders o cross join lateral private.stock_order_want(o.id) w
      where w.want <> coalesce((select -sum(m.qty) from public.stock_moves m where m.order_line_id = w.line_id and m.sku = w.sku), 0)) y $$;
create function t.gia_von(line integer) returns text language sql as $$
  select coalesce(string_agg(sku || ' ' || trim_scale(qty) || ' ' || lot_cost || case when qty_no_cost <> 0 then ' thiếu ' || trim_scale(qty_no_cost) else '' end, ', ' order by sku), '-')
    from public.hh86_kho_don((select order_id from public.order_lines where id = t.l(line))) where order_line_id = t.l(line) $$;
create function t.lo_thang(line integer) returns uuid language sql security definer set search_path = '' as $$ select id from public.stock_lots where order_line_id = t.l(line) order by seq limit 1 $$;
create function t.con_lo(uuid) returns numeric language sql security definer set search_path = '' as $$ select coalesce(sum(qty), 0) from public.stock_moves where lot_id = $1 $$;
create function t.dong_bo_lai() returns bigint language plpgsql security definer set search_path = '' as $$
declare a bigint := (select count(*) from public.stock_moves);
begin
  perform private.stock_order_sync(o.id, m, o.id) from public.orders o cross join unnest(array['fix', 'undo', 'goods', 'unvoid']) m;
  return (select count(*) from public.stock_moves) - a;
end $$;
grant execute on all functions in schema t to authenticated, anon;

-- 1. Giao: trừ, lô cũ trước --------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('01 Bật A (10 kg giá 380.000, 20 kg giá 400.000), B (5 kg), C (không hàng)', $$select public.hh86_kho_bat(t.op(1), 'T-A', '[{"qty":10,"cost":380000},{"qty":20,"cost":400000}]'),
  public.hh86_kho_bat(t.op(2), 'T-B', '[{"qty":5,"cost":200000}]'), public.hh86_kho_bat(t.op(3), 'T-C', '[]')$$);
select t.runs('02 Tạo đơn 1: 15 kg A, 2 kg B, 3 kg D (D chưa bật kho)', $$select t.don(1, '{T-A,T-B,T-D}', '{15,2,3}')$$);
select t.ok('03 Chưa giao thì kho chưa đổi', t.ton('T-A') = 30 and t.ton('T-B') = 5);
select t.as_user(:A);
select t.runs('04 Bán hàng bấm Đã giao', $$select t.giao(1)$$);
select t.as_user(:O);
select t.ok('05 Trừ 15 A: 10 lô cũ, 5 lô sau; trừ 2 B', t.ton('T-A') = 15 and t.giu(11) = '380000×10 400000×5' and t.giu(12) = '200000×2', t.giu(11));
select t.ok('06 Giá vốn theo lô 5.800.000 đ (đúng ví dụ thiết kế)', t.gia_von(11) = 'T-A 15 5800000', t.gia_von(11));
select t.ok('07 D chưa bật kho: không có dòng nào', t.ton('T-D') is null and t.giu(13) = '-');
select t.runs('08 Bấm Đã giao lần nữa', $$select t.giao(1)$$);
select t.ok('09 … không trừ lần hai', t.ton('T-A') = 15 and t.ton('T-B') = 3);
select t.runs('10 Đơn 2: 20 kg A khi còn 15, vẫn giao được', $$select t.don(2, '{T-A}', '{20}'), t.giao(2)$$);
select t.ok('11 Tồn âm 5; phần thiếu chưa có lô', t.ton('T-A') = -5 and t.giu(21) = '400000×15 ?×5' and t.gia_von(21) = 'T-A 20 6000000 thiếu 5', t.giu(21));
select t.runs('12 Nhập 8 kg giá 410.000', $$select public.hh86_kho_nhap_lo(t.op(4), 'T-A', 8, 410000)$$);
select t.ok('13 Phần thiếu tự gán vào lô mới; còn 3', t.ton('T-A') = 3 and t.giu(21) = '400000×15 410000×5' and t.lo('T-A') = '410000×3', t.giu(21));
select t.ok('14 Bất biến', t.bat_bien() = '', t.bat_bien());

-- 2. Giao thiếu, giao nhầm, sửa ghi sai --------------------------------------------------------------------------------------
select t.runs('20 Giao thiếu 2 kg (đơn 2)', $$select t.dc(21, 'short', -2)$$);
select t.ok('21 Cộng lại 2 kg, về lô lấy sau cùng', t.ton('T-A') = 5 and t.giu(21) = '400000×15 410000×3', t.giu(21));
select t.runs('22 Bán hàng ghi giao thiếu 1 kg, chờ duyệt', format('select t.as_user(%L::uuid)', :A));
select t.runs('23 …', $$select t.dc(21, 'short', -1, i => t.op(20))$$);
select t.as_user(:O);
select t.ok('24 Chờ duyệt: kho chưa đổi', t.ton('T-A') = 5);
select t.runs('25 Chủ duyệt', $$update public.order_adjustments set status = 'approved' where id = t.op(20)$$);
select t.ok('26 Duyệt xong: cộng 1', t.ton('T-A') = 6 and t.giu(21) = '400000×15 410000×2', t.giu(21));
select t.runs('27 Giao nhầm: 1 kg A ra 1 kg B (đơn 2)', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  (t.l(21), 'wrong_item', 'T-A', 500000, -1, 'Giả', 'approved'), (t.l(21), 'wrong_item', 'T-B', 450000, 1, 'Giả', 'approved')$$);
select t.ok('28 A cộng 1, B trừ 1', t.ton('T-A') = 7 and t.ton('T-B') = 2 and t.giu(21, 'T-B') = '200000×1', t.giu(21, 'T-B'));
select t.runs('29 Sửa ghi sai: thêm 3 kg A', $$select t.dc(21, 'entry_fix', 3, 'T-A', 500000)$$);
select t.ok('30 Trừ thêm 3', t.ton('T-A') = 4 and t.gia_von(21) = 'T-A 19 7640000, T-B 1 200000', t.gia_von(21));
select t.runs('31 Đổi giá, trả hàng (chưa ghi hàng về)', $$select t.dc(11, 'return', -4, i => t.op(21))$$);
select t.ok('32 … không đụng kho', t.ton('T-A') = 4);
select t.ok('33 Bất biến', t.bat_bien() = '', t.bat_bien());

-- 3. Hàng hoàn về ----------------------------------------------------------------------------------------------------------------
select t.runs('40 Ghi về 3 kg bán lại được', $$select t.ve(30, 1, 11, 3, 'resell', t.op(21))$$);
select t.ok('41 Cộng 3, đúng lô đã xuất cho đơn 1', t.ton('T-A') = 7 and t.giu(11) = '380000×10 400000×2', t.giu(11));
select t.runs('42 Ghi về 1 kg hỏng', $$select t.ve(31, 1, 11, 1, 'discard', t.op(21), payer => 'shop')$$);
select t.ok('43 … không cộng', t.ton('T-A') = 7);
select t.runs('44 Bỏ dòng 3 kg ghi về', $$select t.bo_ve(30)$$);
select t.ok('45 Trừ lại 3, đúng lô cũ', t.ton('T-A') = 4 and t.giu(11) = '380000×10 400000×5', t.giu(11));
select t.runs('46 Bỏ dòng hỏng', $$select t.bo_ve(31)$$);
select t.ok('47 … kho không đổi', t.ton('T-A') = 4 and t.bat_bien() = '', t.bat_bien());

-- 4. Đưa về chưa giao, giao lại, hủy ----------------------------------------------------------------------------------------------------
select t.runs('50 Đơn 3: 2 kg B, giao, rồi đưa về chưa giao', $$select t.don(3, '{T-B}', '{2}'), t.giao(3)$$);
select t.ok('51 Đã trừ', t.ton('T-B') = 0);
select t.runs('52 …', $$select t.huy(40, 3, 'undo_delivery')$$);
select t.ok('53 Cộng lại hết', t.ton('T-B') = 2 and t.giu(31) = '-', t.giu(31));
select t.runs('54 Ghi 0,5 kg hỏng của lần đưa về', $$select t.ve(41, 3, 31, 0.5, 'discard', r => t.op(40), payer => 'shop')$$);
select t.ok('55 Trừ ra 0,5', t.ton('T-B') = 1.5);
select t.runs('56 Giao lại', $$select t.giao(3)$$);
select t.ok('57 Trừ đủ 2, tồn âm 0,5', t.ton('T-B') = -0.5 and t.bat_bien() = '', t.bat_bien());
select t.runs('58 Hủy cả đơn vì hàng chưa đi', $$select t.huy(42, 3, 'cancel_order', 'before_delivery')$$);
select t.ok('59 Cộng lại 2 của lần giao này; phần hỏng 0,5 lần trước vẫn trừ', t.ton('T-B') = 1.5 and t.bat_bien() = '', t.bat_bien());
select t.runs('60 Đơn 4: 1 kg B, giao, rồi hủy cả đơn vì giao không thành', $$select t.don(4, '{T-B}', '{1}'), t.giao(4), t.huy(43, 4, 'cancel_order', 'failed_delivery')$$);
select t.ok('61 Chưa ghi hàng về: chưa cộng', t.ton('T-B') = 0.5);
select t.runs('62 Ghi về 0,7 bán lại được, 0,3 hỏng', $$select t.ve(44, 4, 41, 0.7, 'resell', r => t.op(43)), t.ve(45, 4, 41, 0.3, 'discard', r => t.op(43), payer => 'shop')$$);
select t.ok('63 Chỉ cộng 0,7', t.ton('T-B') = 1.2 and t.giu(41) = '200000×0.3', t.giu(41));
select t.runs('64 Đơn 5 chưa giao, hủy thẳng vì giao không thành', $$select t.don(5, '{T-B}', '{1}')$$);
select t.runs('65 …', $$update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_kind = 'failed_delivery' where id = t.d(5)$$);
select t.runs('66 … ghi 0,6 về bán lại được, 0,4 hỏng', $$select t.ve(46, 5, 51, 0.6, 'resell'), t.ve(47, 5, 51, 0.4, 'discard', payer => 'shop')$$);
select t.ok('67 Chưa từng trừ: không cộng, chỉ trừ phần hỏng', t.ton('T-B') = 0.8 and t.bat_bien() = '', t.bat_bien());
select t.runs('68 Bỏ dòng hỏng đó', $$select t.bo_ve(47)$$);
select t.ok('69 … cộng lại 0,4', t.ton('T-B') = 1.2);
select t.runs('70 Đơn 6: giao 1 A, ghi hỏng 0,2 theo lần trả, rồi hủy cả đơn vì hàng chưa đi', $$select t.don(6, '{T-A}', '{1}'), t.giao(6), t.dc(61, 'return', -0.2, i => t.op(48)), t.ve(49, 6, 61, 0.2, 'discard', t.op(48), payer => 'shop'), t.huy(50, 6, 'cancel_order', 'before_delivery')$$);
select t.ok('71 Cộng lại hết trừ phần hỏng', t.ton('T-A') = 3.8 and t.bat_bien() = '', t.ton('T-A') || ' ' || t.bat_bien());
select t.blocked_with('72 Dòng do đơn ghi thì không bỏ ở kho', 'HH86_STOCK_FROM_ORDER', format('select public.hh86_kho_bo(t.op(51), %L, ''x'')', (select op_id from public.stock_moves where kind = 'sale' order by id limit 1)));

-- 5. Đơn cũ, đơn lịch sử -------------------------------------------------------------------------------------------------------------
select t.runs('80 Đơn 7 (lịch sử): 6 kg A', $$select t.don(7, '{T-A}', '{6}')$$);
select t.as_admin();
select t.runs('81 Máy chủ nhập: ngày giao 10 ngày trước, giờ bấm giao là lúc này', $$update public.orders set status = 'delivered', delivery_on = private.vn_today() - 10 where id = t.d(7)$$);
select t.as_user(:O);
select t.ok('82 So ngày giao, không so giờ bấm: không trừ', t.ton('T-A') = 3.8 and t.giu(71) = '-');
select t.runs('83 Sửa đơn cũ: thiếu 1, ghi thêm 2, giao nhầm sang B', $$select t.dc(71, 'short', -1), t.dc(71, 'entry_fix', 2, 'T-A', 500000)$$);
select t.runs('84 …', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  (t.l(71), 'wrong_item', 'T-A', 500000, -1, 'Giả', 'approved'), (t.l(71), 'wrong_item', 'T-B', 450000, 1, 'Giả', 'approved')$$);
select t.ok('85 … không đụng kho', t.ton('T-A') = 3.8 and t.ton('T-B') = 1.2);
select t.as_admin();
insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind) select t.l(71), 'T-A', 333000, x.source, x.kind from public.order_line_costs x limit 1;
select t.as_user(:O);
select t.runs('86 Khách trả 2 kg của đơn cũ, bán lại được', $$select t.dc(71, 'return', -2, i => t.op(60)), t.ve(61, 7, 71, 2, 'resell', t.op(60))$$);
select t.ok('87 Hàng về thật: cộng 2, thành lô mới', t.ton('T-A') = 5.8 and (select count(*) = 1 from public.stock_lots where source = 'order_return'), t.ton('T-A')::text);
-- Antigravity soát 6d8caa8 mục A2 (25/12/2026): trước đây trả −2 kg.
select t.ok('460 Giá vốn theo lô của đơn cũ đó: không có dòng nào, không có số âm', t.gia_von(71) = '-', t.gia_von(71));
select t.runs('88 Bỏ dòng ghi về', $$select t.bo_ve(61)$$);
select t.ok('89 … trừ lại', t.ton('T-A') = 3.8 and t.bat_bien() = '', t.bat_bien());
select t.runs('90 Đơn 3 kiểu giao lại sửa lùi ngày: đơn 8, 1 kg A, giao, đưa về', $$select t.don(8, '{T-A}', '{1}'), t.giao(8), t.huy(62, 8, 'undo_delivery')$$);
select t.runs('91 … chủ sửa ngày giao về 5 ngày trước rồi giao lại', $$update public.orders set delivery_on = private.vn_today() - 5, delivery_date_reason = 'Giả' where id = t.d(8)$$);
select t.runs('92 …', $$select t.giao(8)$$);
select t.ok('93 Đơn đã từng trừ kho thì luôn trừ', (select delivery_on = private.vn_today() - 5 from public.orders where id = t.d(8)) and t.ton('T-A') = 2.8, t.ton('T-A')::text);

-- 6. Giao thẳng từ xưởng ----------------------------------------------------------------------------------------------------------------
select t.runs('100 Đơn 9: 4 kg A giao thẳng, 1 kg B lấy trong kho', $$select t.don(9, '{T-A,T-B}', '{4,1}')$$);
select t.runs('101 …', $$select public.hh86_kho_giao_thang(t.op(70), t.d(9), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 395000)), thu.thay(t.d(9)))$$);
select t.ok('102 Đơn sang Đã giao, có khoản nợ, ngày giao hôm nay', (select status = 'delivered' and delivery_on = private.vn_today() and delivered_by = :O from public.orders where id = t.d(9))
  and (select count(*) = 1 from public.receivables where order_id = t.d(9)));
select t.ok('103 Tồn A không đổi, giá vốn đúng lô xưởng dù kho còn lô cũ hơn; B trừ trong kho', t.ton('T-A') = 2.8 and t.giu(91) = '395000×4' and t.ton('T-B') = 0.2, t.giu(91));
select t.ok('104 Gửi lại: không ghi thêm', (public.hh86_kho_giao_thang(t.op(70), t.d(9), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 395000)), thu.thay(t.d(9))) ->> 'repeat')::boolean and t.giu(91) = '395000×4');
select t.blocked_with('105 Đơn đã giao thì không giao thẳng nữa', 'HH86_STOCK_ORDER', $$select public.hh86_kho_giao_thang(t.op(71), t.d(9), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 1)), thu.thay(t.d(9)))$$);
select t.runs('106 Đơn 10: 1 kg D (chưa bật kho), 1 kg A', $$select t.don(10, '{T-D,T-A}', '{1,1}')$$);
select t.blocked_with('107 Sản phẩm chưa bật kho', 'HH86_STOCK_OFF', $$select public.hh86_kho_giao_thang(t.op(71), t.d(10), jsonb_build_array(jsonb_build_object('line_id', t.l(101), 'cost', 1)), thu.thay(t.d(10)))$$);
select t.blocked_with('108 Dòng của đơn khác', 'HH86_STOCK_LINE', $$select public.hh86_kho_giao_thang(t.op(71), t.d(10), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 1)), thu.thay(t.d(10)))$$);
select t.blocked_with('109 Thiếu giá vốn', 'HH86_STOCK_COST', $$select public.hh86_kho_giao_thang(t.op(71), t.d(10), jsonb_build_array(jsonb_build_object('line_id', t.l(102))), thu.thay(t.d(10)))$$);
select t.ok('110 Bị từ chối thì không để lại gì', (select status = 'confirmed' from public.orders where id = t.d(10)) and (select count(*) = 1 from public.stock_lots where source = 'direct'));
select t.runs('111 Xưởng giao thiếu 1 kg', $$select t.dc(91, 'short', -1)$$);
select t.ok('112 Tồn trong kho vẫn không đổi, lô còn đúng 3', t.ton('T-A') = 2.8 and t.giu(91) = '395000×3' and t.bat_bien() = '', t.giu(91) || t.bat_bien());
select t.runs('113 Sửa ghi sai thêm 2 kg, xưởng giao', $$select t.dcn(91, 2, 'T-A', 500000, 'xuong')$$);
select t.ok('114 Vẫn đúng lô xưởng', t.ton('T-A') = 2.8 and t.giu(91) = '395000×5', t.giu(91));
select t.runs('115 Xưởng giao nhầm: 1 kg là B', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  (t.l(91), 'wrong_item', 'T-A', 500000, -1, 'Giả', 'approved'), (t.l(91), 'wrong_item', 'T-B', 450000, 1, 'Giả', 'approved')$$);
select t.ok('116 Tồn A, B không đổi; B thành lô riêng chưa giá', t.ton('T-A') = 2.8 and t.ton('T-B') = 0.2 and t.giu(91, 'T-B') = 'chưa giá×1', t.giu(91, 'T-B'));
select t.runs('117 Khách trả 2 kg, bán lại được', $$select t.dc(91, 'return', -2, 'T-A', 500000, i => t.op(72)), t.ve(73, 9, 91, 2, 'resell', t.op(72))$$);
select t.ok('118 Về đúng lô xưởng, thành hàng trong kho', t.ton('T-A') = 4.8 and t.giu(91, 'T-A') = '395000×2', t.giu(91));
select t.blocked_with('119 Trả xưởng 3 kg của lô đó khi chỉ 2 kg quay về: không lấy phần của đơn', 'HH86_STOCK_LOT_USED', $$select public.hh86_kho_tra_xuong(t.op(74), t.lo_thang(91), 3, 'Giả')$$);
select t.runs('120 Trả xưởng đúng 2 kg', $$select public.hh86_kho_tra_xuong(t.op(74), t.lo_thang(91), 2, 'Giả')$$);
select t.ok('121 …', t.ton('T-A') = 2.8 and t.bat_bien() = '', t.bat_bien());
select t.runs('122 Đơn 11: 2 kg C giao thẳng', $$select t.don(11, '{T-C}', '{2}'), public.hh86_kho_giao_thang(t.op(75), t.d(11), jsonb_build_array(jsonb_build_object('line_id', t.l(111), 'cost', 9000)), thu.thay(t.d(11)))$$);
select t.blocked_with('123 Đơn còn giao thì không bỏ phần nhập được', 'HH86_STOCK_DIRECT_DELIVERED', $$select public.hh86_kho_bo(t.op(76), t.op(75), 'Giả')$$);
select t.runs('124 Đếm C được 0, rồi đưa đơn về chưa giao', $$select public.hh86_kho_kiem_dem(t.op(77), '[{"sku":"T-C","counted":0,"seen":0}]'), t.huy(78, 11, 'undo_delivery')$$);
select t.ok('125 Hàng giao thẳng về thành hàng trong kho', t.ton('T-C') = 2);
select t.runs('126 Bỏ phần nhập (hàng chưa từng tới)', $$select public.hh86_kho_bo(t.op(76), t.op(75), 'Giả')$$);
select t.ok('127 …', t.ton('T-C') = 0 and t.bat_bien() = '', t.bat_bien());
select t.runs('128 Giao thẳng lại lần hai, giá khác', $$select public.hh86_kho_giao_thang(t.op(79), t.d(11), jsonb_build_array(jsonb_build_object('line_id', t.l(111), 'cost', 9500)), thu.thay(t.d(11)))$$);
select t.ok('129 …', t.ton('T-C') = 0 and t.giu(111) = '9500×2', t.giu(111));

-- 7. Sửa đơn sau khi đã kiểm đếm -------------------------------------------------------------------------------------------------------------
select t.runs('140 Nhập B 10; đơn 12: 5 kg B, giao', $$select public.hh86_kho_nhap_lo(t.op(80), 'T-B', 9.8, 210000), t.don(12, '{T-B}', '{5}'), t.giao(12)$$);
select t.ok('141 Sổ còn 5', t.ton('T-B') = 5, t.ton('T-B')::text);
select t.runs('142 Thật ra chỉ giao 4: đếm được 6', $$select public.hh86_kho_kiem_dem(t.op(81), '[{"sku":"T-B","counted":6,"seen":5}]')$$);
select t.runs('143 Sau đó mới ghi giao thiếu 1', $$select t.dc(121, 'short', -1)$$);
select t.ok('144 Tồn vẫn 6 (không cộng hai lần), giá vốn đơn còn 4 kg', t.ton('T-B') = 6 and t.gia_von(121) like 'T-B 4 %' and t.bat_bien() = '', t.ton('T-B') || ' ' || t.gia_von(121) || t.bat_bien());
select t.runs('145 Sửa ghi sai: thêm 2 (lần giao trước lúc đếm)', $$select t.dc(121, 'entry_fix', 2, 'T-B', 500000)$$);
select t.ok('146 Tồn vẫn 6, giá vốn đơn 6 kg', t.ton('T-B') = 6 and t.gia_von(121) like 'T-B 6 %' and t.bat_bien() = '', t.gia_von(121) || t.bat_bien());
select t.runs('147 Khách trả 1 kg sau lần đếm, bán lại được', $$select t.dc(121, 'return', -1, 'T-B', 500000, i => t.op(82)), t.ve(83, 12, 121, 1, 'resell', t.op(82))$$);
select t.ok('148 Hàng về thật: cộng 1', t.ton('T-B') = 7);
select t.runs('149 Đơn 13: giao 1 kg B sau lần đếm, rồi giao thiếu 0,5', $$select t.don(13, '{T-B}', '{1}'), t.giao(13), t.dc(131, 'short', -0.5)$$);
select t.ok('150 Giao sau lần đếm thì cộng lại bình thường', t.ton('T-B') = 6.5 and t.bat_bien() = '', t.ton('T-B')::text);

select t.runs('151 Đơn 14: 2 kg B, giao thiếu 1, hủy vì giao không thành, rồi ghi về cả 2 kg', $$select t.don(14, '{T-B}', '{2}'), t.giao(14), t.dc(141, 'short', -1), t.huy(84, 14, 'cancel_order', 'failed_delivery'), t.ve(85, 14, 141, 2, 'resell', r => t.op(84))$$);
select t.ok('152 Chỉ cộng lại đúng 1 kg đã xuất, tồn như trước đơn', t.ton('T-B') = 6.5 and t.giu(141) = '-' and t.bat_bien() = '', t.ton('T-B')::text);

-- 7b. Hàng có về kho không? -------------------------------------------------------------------------------------------------------------------
select t.as_admin();
insert into public.products (sku, name, base_unit) values ('T-E', 'Chả giả E', 'kg');
-- Câu hỏi của một đơn, dạng "loại/trạng thái/sản phẩm×số". tat = kèm câu đã trả lời Không.
create function t.hoi(n integer, tat boolean default false) returns text language sql as $$
  select coalesce(string_agg(kind || '/' || state || '/' || sku || '×' || trim_scale(qty), ' ' order by sku), '-') from public.hh86_kho_can_xem(tat) where order_id = t.d(n) $$;
-- Trả lời mọi câu hỏi của đơn. lech: giả màn hình đang hiện lần đếm cũ.
create function t.tl(i integer, n integer, a text, lech bigint default 0) returns json language sql as $$
  select public.hh86_kho_tra_loi(t.op(i), t.d(n), (select jsonb_agg(jsonb_build_object('key', key, 'answer', a, 'seen', count_id - lech)) from public.hh86_kho_can_xem(true) where order_id = t.d(n))) $$;
create function t.dem_kho(i integer, s text, c numeric) returns json language sql as $$
  select public.hh86_kho_kiem_dem(t.op(i), jsonb_build_array(jsonb_build_object('sku', s, 'counted', c, 'seen', t.ton(s)))) $$;
grant execute on all functions in schema t to authenticated, anon;
select t.as_user(:O);
select t.runs('200 Bật D: 10 kg giá 1.000, 10 kg giá 2.000; bật E: 10 kg', $$select public.hh86_kho_bat(t.op(200), 'T-D', '[{"qty":10,"cost":1000},{"qty":10,"cost":2000}]'), public.hh86_kho_bat(t.op(201), 'T-E', '[{"qty":10,"cost":3000}]')$$);
select t.runs('201 Đơn 20: giao 12 kg D, đếm khớp 8', $$select t.don(20, '{T-D}', '{12}'), t.giao(20), t.dem_kho(202, 'T-D', 8)$$);
select t.ok('202 Chưa đưa về thì chưa hỏi', t.hoi(20) = '-');
select t.runs('203 Đưa về chưa giao', $$select t.huy(203, 20, 'undo_delivery')$$);
select t.ok('204 Tồn giữ nguyên, có câu hỏi 12 kg, đúng ngày đếm', t.ton('T-D') = 8 and t.hoi(20) = 'undo/ask/T-D×12' and (select counted_on = private.vn_today() from public.hh86_kho_can_xem() where order_id = t.d(20)), t.hoi(20));
select t.runs('205 Trả lời Có', $$select t.tl(204, 20, 'yes')$$);
select t.ok('206 Cộng đúng 12 kg, đúng hai lô, đúng giá; hết câu hỏi', t.ton('T-D') = 20 and t.lo('T-D') = '1000×10 2000×10' and t.hoi(20, true) = '-' and t.giu(201) = '-' and t.bat_bien() = '', t.lo('T-D') || t.bat_bien());
select t.ok('207 Gửi lại cùng lần ghi: không cộng thêm', (select (public.hh86_kho_tra_loi(op_id, order_id, jsonb_build_array(jsonb_build_object('key', 'undo:' || count_op, 'answer', 'yes', 'seen', (select max(id) from public.stock_moves where sku = 'T-D' and counted_qty is not null)))) ->> 'repeat')::boolean
  from public.stock_reviews where answer = 'yes' and order_id = t.d(20)) and t.ton('T-D') = 20);
select t.blocked_with('208 Trả lời lần nữa bằng lần ghi khác: từ chối', 'HH86_STOCK_REVIEW', $$select public.hh86_kho_tra_loi(t.op(205), t.d(20), jsonb_build_array(jsonb_build_object('key', (select 'undo:' || count_op from public.stock_reviews where answer = 'yes' and order_id = t.d(20)), 'answer', 'yes')))$$);

select t.runs('210 Đơn 21: 3 kg D, đếm 17, đưa về, trả lời Không', $$select t.don(21, '{T-D}', '{3}'), t.giao(21), t.dem_kho(210, 'T-D', 17), t.huy(211, 21, 'undo_delivery')$$);
select t.runs('211 …', $$select t.tl(212, 21, 'no')$$);
select t.ok('212 Không: tồn giữ nguyên, ra khỏi danh sách chờ', t.ton('T-D') = 17 and t.hoi(21) = '-' and t.hoi(21, true) = 'undo/no/T-D×3', t.hoi(21, true));
select t.blocked_with('213 Trả lời Không lần nữa: từ chối', 'HH86_STOCK_REVIEW', $$select t.tl(213, 21, 'no')$$);
select t.runs('214 Đếm lần mới, vẫn 17', $$select t.dem_kho(214, 'T-D', 17)$$);
select t.blocked_with('215 Màn hình còn hiện lần đếm cũ: từ chối, không cộng hai lần', 'HH86_STOCK_CHANGED', $$select t.tl(215, 21, 'yes', 1)$$);
select t.runs('216 Hàng về sau lần đếm mới: đổi Không thành Có', $$select t.tl(215, 21, 'yes')$$);
select t.ok('217 Cộng 3', t.ton('T-D') = 20 and t.lo('T-D') = '1000×10 2000×10' and t.hoi(21, true) = '-', t.lo('T-D'));

select t.runs('220 Đơn 22: 4 kg D, đếm 16, đưa về, giao lại, chưa trả lời', $$select t.don(22, '{T-D}', '{4}'), t.giao(22), t.dem_kho(220, 'T-D', 16), t.huy(221, 22, 'undo_delivery'), t.giao(22)$$);
select t.ok('221 Giao lại vẫn trừ, câu hỏi còn', t.ton('T-D') = 12 and t.hoi(22) = 'undo/ask/T-D×4' and t.giu(221) <> '-', t.ton('T-D') || t.hoi(22));
select t.runs('222 Có', $$select t.tl(222, 22, 'yes')$$);
select t.ok('223 Về rồi đi lại: còn 16, đơn vẫn giữ 4', t.ton('T-D') = 16 and t.gia_von(221) like 'T-D 4 %' and t.bat_bien() = '', t.ton('T-D') || t.gia_von(221) || t.bat_bien());
select t.runs('224 Đưa về lần hai, chưa đếm lại', $$select t.huy(223, 22, 'undo_delivery')$$);
select t.ok('225 Giao sau lần đếm: tự cộng, không hỏi', t.ton('T-D') = 20 and t.hoi(22, true) = '-');

select t.runs('230 Đơn 23: 2 kg D giao thẳng, đếm, đưa về', $$select t.don(23, '{T-D}', '{2}'), public.hh86_kho_giao_thang(t.op(230), t.d(23), jsonb_build_array(jsonb_build_object('line_id', t.l(231), 'cost', 1500)), thu.thay(t.d(23))), t.dem_kho(231, 'T-D', 20), t.huy(232, 23, 'undo_delivery')$$);
select t.ok('231 Giao thẳng: hàng vào kho như cũ, không hỏi', t.ton('T-D') = 22 and t.hoi(23, true) = '-');
select t.runs('232 Đơn 24: 1 kg D, đếm, hủy vì hàng chưa đi', $$select t.don(24, '{T-D}', '{1}'), t.giao(24), t.dem_kho(233, 'T-D', 21), t.huy(234, 24, 'cancel_order', 'before_delivery')$$);
select t.ok('233 Hàng chưa đi: tồn giữ nguyên, không hỏi', t.ton('T-D') = 21 and t.hoi(24, true) = '-');
select t.runs('234 Đơn 25: 5 kg D, đếm, đưa về; ghi hàng hoàn về 4 bán được, 1 hỏng', $$select t.don(25, '{T-D}', '{5}'), t.giao(25), t.dem_kho(235, 'T-D', 16), t.huy(236, 25, 'undo_delivery'),
  t.ve(237, 25, 251, 4, 'resell', null, t.op(236)), t.ve(238, 25, 251, 1, 'discard', null, t.op(236), 'shop')$$);
select t.ok('235 Hàng bán được và hàng hỏng đều chờ câu trả lời', t.ton('T-D') = 16 and t.hoi(25) = 'undo/ask/T-D×5', t.ton('T-D') || t.hoi(25));
select t.runs('236 Có', $$select t.tl(239, 25, 'yes')$$);
select t.ok('237 Cộng đúng một lần: thêm 4 kg tốt so với lần đếm', t.ton('T-D') = 20 and t.bat_bien() = '', t.ton('T-D') || t.bat_bien());

select t.runs('240 Đơn 26: 3 kg D, giao nhầm 1 kg là E; hủy vì giao không thành; E chưa đếm lần nào', $$select t.don(26, '{T-D}', '{3}'), t.giao(26)$$);
select t.runs('241 …', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  (t.l(261), 'wrong_item', 'T-D', 500000, -1, 'Giả', 'approved'), (t.l(261), 'wrong_item', 'T-E', 450000, 1, 'Giả', 'approved')$$);
select t.ok('242 Chưa hủy thì chưa hỏi', t.hoi(26) = '-' and t.ton('T-E') = 9);
select t.runs('243 …', $$select t.huy(240, 26, 'cancel_order', 'failed_delivery'), t.ve(241, 26, 261, 2, 'resell', null, t.op(240))$$);
select t.ok('244 D về theo "Hàng hoàn về"; hỏi về 1 kg E', t.ton('T-D') = 20 and t.ton('T-E') = 9 and t.hoi(26) = 'wrong_item/ask/T-E×1' and (select count_id is null from public.hh86_kho_can_xem() where order_id = t.d(26)), t.hoi(26));
select t.runs('245 Không', $$select t.tl(242, 26, 'no')$$);
select t.ok('246 Giữ nguyên', t.ton('T-E') = 9 and t.hoi(26) = '-' and t.hoi(26, true) = 'wrong_item/no/T-E×1');
select t.runs('247 Đổi thành Có', $$select t.tl(243, 26, 'yes')$$);
select t.ok('248 E về đúng lô, đúng giá; hết hỏi', t.ton('T-E') = 10 and t.lo('T-E') = '3000×10' and t.hoi(26, true) = '-' and t.giu(261, 'T-E') = '-', t.lo('T-E'));
select t.runs('249 Bỏ dòng hàng hoàn về của D', $$select t.bo_ve(241)$$);
select t.ok('250 E không bị trừ lại', t.ton('T-E') = 10 and t.ton('T-D') = 18, t.ton('T-D')::text);

select t.runs('251 Đơn 27: hai sản phẩm, đếm cả hai, đưa về', $$select t.don(27, '{T-D,T-E}', '{2,2}'), t.giao(27), t.dem_kho(250, 'T-D', 16), t.dem_kho(251, 'T-E', 8), t.huy(252, 27, 'undo_delivery')$$);
select t.runs('252 D có về, E không', $$select public.hh86_kho_tra_loi(t.op(253), t.d(27), (select jsonb_agg(jsonb_build_object('key', key, 'answer', case sku when 'T-D' then 'yes' else 'no' end, 'seen', count_id)) from public.hh86_kho_can_xem() where order_id = t.d(27)))$$);
select t.ok('253 …', t.ton('T-D') = 18 and t.ton('T-E') = 8 and t.bat_bien() = '');
select t.runs('253a Đơn 28: 1 kg D, hủy vì giao không thành, chưa ghi hàng về', $$select t.don(28, '{T-D}', '{1}'), t.giao(28), t.huy(257, 28, 'cancel_order', 'failed_delivery')$$);
select t.ok('253b Sản phẩm gốc của dòng: app đã nhắc ở "Hàng hoàn về", không hỏi thêm', t.hoi(28, true) = '-' and t.ton('T-D') = 17, t.hoi(28, true));
-- Hàng hỏng về sau khi đã đếm (phiên soát dựng lại 22/12/2026: trả lời Không mà kho bị trừ thêm phần hỏng).
select t.runs('270 Nhập D cho đủ 21; đơn 30: 5 kg D, đếm khớp 16, đưa về, ghi cả 5 kg hỏng', $$select public.hh86_kho_nhap_lo(t.op(270), 'T-D', 21 - t.ton('T-D'), 4000), t.don(30, '{T-D}', '{5}'), t.giao(30), t.dem_kho(271, 'T-D', 16), t.huy(272, 30, 'undo_delivery'), t.ve(273, 30, 301, 5, 'discard', null, t.op(272), 'shop')$$);
select t.ok('271 Chưa trả lời: tồn vẫn đúng số đếm 16', t.ton('T-D') = 16 and t.hoi(30) = 'undo/ask/T-D×5', t.ton('T-D') || t.hoi(30));
select t.runs('272 Không', $$select t.tl(274, 30, 'no')$$);
select t.ok('273 Vẫn 16', t.ton('T-D') = 16, t.ton('T-D')::text);
select t.runs('274 Bỏ dòng hỏng', $$select t.bo_ve(273)$$);
select t.ok('275 Vẫn 16', t.ton('T-D') = 16, t.ton('T-D')::text);
select t.runs('276 Ghi hỏng 2 kg sau khi đã trả lời Không', $$select t.ve(275, 30, 301, 2, 'discard', null, t.op(272), 'shop')$$);
select t.ok('277 Vẫn 16', t.ton('T-D') = 16, t.ton('T-D')::text);
select t.runs('278 Đổi Không thành Có', $$select t.tl(276, 30, 'yes')$$);
select t.ok('279 Về 5, hỏng 2: còn 19; đơn giữ 2 kg hỏng', t.ton('T-D') = 19 and t.gia_von(301) like 'T-D 2 %' and t.bat_bien() = '', t.ton('T-D') || t.gia_von(301) || t.bat_bien());
select t.runs('280 Bỏ dòng hỏng 2 kg', $$select t.bo_ve(275)$$);
select t.ok('281 Còn 21, đơn không giữ gì', t.ton('T-D') = 21 and t.giu(301) = '-' and t.bat_bien() = '', t.ton('T-D')::text);
select t.runs('282 Ghi hỏng 1 kg sau khi đã trả lời Có', $$select t.ve(277, 30, 301, 1, 'discard', null, t.op(272), 'shop')$$);
select t.ok('283 Trừ ngay: 20', t.ton('T-D') = 20, t.ton('T-D')::text);
select t.runs('284 Đơn 31: 5 kg D, đếm 15, đưa về, hỏng 2, giao lại rồi mới trả lời Có', $$select t.don(31, '{T-D}', '{5}'), t.giao(31), t.dem_kho(278, 'T-D', 15), t.huy(279, 31, 'undo_delivery'), t.ve(280, 31, 311, 2, 'discard', null, t.op(279), 'shop'), t.giao(31)$$);
select t.ok('285 Giao lại: 10', t.ton('T-D') = 10, t.ton('T-D')::text);
select t.runs('286 Có', $$select t.tl(281, 31, 'yes')$$);
select t.ok('287 Về 5, hỏng 2, đi 5: còn 13', t.ton('T-D') = 13 and t.gia_von(311) like 'T-D 7 %' and t.bat_bien() = '', t.ton('T-D') || t.gia_von(311) || t.bat_bien());
-- Lỗi do chuỗi ngẫu nhiên tìm ra (hạt 1500011): bớt số giao thẳng phải về đúng lô giao thẳng, không về phần đã ghi hỏng.
select t.runs('289 Đơn 32: 1 kg D, đưa về, giao thẳng lại, rồi ghi hỏng 1 kg của lần đưa về', $$select t.don(32, '{T-D}', '{1}'), t.giao(32), t.huy(283, 32, 'undo_delivery'),
  public.hh86_kho_giao_thang(t.op(284), t.d(32), jsonb_build_array(jsonb_build_object('line_id', t.l(321), 'cost', 5000)), thu.thay(t.d(32))), t.ve(285, 32, 321, 1, 'discard', null, t.op(283), 'shop')$$);
select t.ok('290 Kho mất 1 kg hỏng: còn 12', t.ton('T-D') = 12, t.ton('T-D')::text);
select t.runs('291 Xưởng giao thiếu 1 kg đó', $$select t.dc(321, 'short', -1)$$);
select t.ok('292 Tồn vẫn 12; lô giao thẳng nhận 0', t.ton('T-D') = 12 and t.con_lo(t.lo_thang(321)) = 0 and t.gia_von(321) like 'T-D 1 %' and t.bat_bien() = '', t.ton('T-D') || t.gia_von(321) || t.bat_bien());
select t.runs('293 Bỏ dòng hỏng', $$select t.bo_ve(285)$$);
select t.ok('294 Hàng hỏng cộng lại: 13, đơn không giữ gì', t.ton('T-D') = 13 and t.giu(321) = '-' and t.bat_bien() = '', t.ton('T-D') || t.giu(321));
select t.runs('288 Đếm lại cho khớp mục sau', $$select t.dem_kho(282, 'T-D', 17)$$);
select t.blocked_with('254 Câu trả lời lạ', 'HH86_STOCK_ROWS', $$select t.tl(254, 27, 'chưa rõ')$$);
select t.blocked_with('255 Câu hỏi của đơn khác', 'HH86_STOCK_REVIEW', $$select public.hh86_kho_tra_loi(t.op(254), t.d(26), (select jsonb_agg(jsonb_build_object('key', key, 'answer', 'yes', 'seen', count_id)) from public.hh86_kho_can_xem(true) where order_id = t.d(27)))$$);
select t.blocked('256 Không ghi thẳng được vào bảng câu hỏi', $$insert into public.stock_reviews (op_id, op_hash, kind, answer, order_id, order_line_id, delivery_no, sku, qty) values (t.op(255), 'x', 'wrong_item', 'yes', t.d(27), t.l(271), 1, 'T-D', 1)$$);
select t.as_user(:K);
select t.ok('257 Kế toán xem được danh sách', t.hoi(27, true) = 'undo/no/T-E×2');
select t.blocked_with('258 Kế toán không trả lời', 'HH86_NOT_ALLOWED', $$select t.tl(256, 27, 'yes')$$);
select t.as_user(:A);
select t.blocked_with('259 Bán hàng không xem danh sách', 'HH86_NOT_ALLOWED', $$select * from public.hh86_kho_can_xem()$$);
select t.blocked_with('260 Bán hàng không trả lời', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_tra_loi(t.op(256), t.d(27), '[]')$$);
select t.ok('261 Bán hàng không đọc được bảng câu hỏi', (select count(*) = 0 from public.stock_reviews));
select t.as_user(:O);

-- 7c. Codex soát a378963..7334225 mục 2 (23/12/2026): lô "khách trả hàng" của lần trả đã bỏ thì không trả xưởng được nữa -----------------------------------
-- Đơn cũ (chưa từng trừ kho) có khách trả 2 kg: thành lô L. Lô L bán hết, nhập lô P, rồi mới bỏ dòng hàng về: kho trừ sang P.
select t.as_admin();
insert into public.products (sku, name, base_unit) values ('T-K', 'Chả giả K', 'kg');
create function t.lo_ve(i integer) returns uuid language sql security definer set search_path = '' as $$ select m.lot_id from public.stock_moves m join public.stock_lots l on l.id = m.lot_id and l.source = 'order_return' where m.source_id = t.op(i) order by m.id limit 1 $$;
create function t.don_cu(n integer) returns void language sql security definer set search_path = '' as $$ select t.don(n, '{T-K}', '{6}'); update public.orders set status = 'delivered', delivery_on = private.vn_today() - 10 where id = t.d(n) $$;
grant execute on function t.lo_ve(integer), t.don_cu(integer) to authenticated;
select t.as_user(:O);
select t.runs('300 Bật K, chưa có hàng', $$select public.hh86_kho_bat(t.op(300), 'T-K', '[]')$$);
select t.as_admin(); select t.runs('301 Ba đơn cũ, mỗi đơn 6 kg', $$select t.don_cu(51), t.don_cu(52), t.don_cu(53)$$); select t.as_user(:O);
select t.runs('302 Khách trả 2 kg của đơn 51, bán lại được: lô L', $$select t.dc(511, 'return', -2, i => t.op(301)), t.ve(302, 51, 511, 2, 'resell', t.op(301))$$);
select t.runs('303 Bán hết lô L, rồi nhập lô P 5 kg', $$select t.don(54, '{T-K}', '{2}'), t.giao(54), public.hh86_kho_nhap_lo(t.op(303), 'T-K', 5, 100000)$$);
select t.runs('304 Dòng hàng về là ghi nhầm: bỏ', $$select t.bo_ve(302)$$);
select t.ok('305 Lô L đã hết nên kho trừ sang lô P', t.con_lo(t.lo_ve(302)) = 0 and t.ton('T-K') = 3 and t.bat_bien() = '', t.lo('T-K') || ' ' || t.bat_bien());
select t.blocked_with('306 Khách chưa hề trả: không trả xưởng từ lô L được', 'HH86_STOCK_LOT_RECEIVED', $$select public.hh86_kho_tra_xuong(t.op(304), t.lo_ve(302), 2, 'Giả')$$);
select t.runs('307 Đơn 52: khách trả 2 kg thật, bán hết; đơn 53: khách trả 2 kg, bán hết', $$select t.dc(521, 'return', -2, i => t.op(305)), t.ve(306, 52, 521, 2, 'resell', t.op(305)), t.dc(531, 'return', -2, i => t.op(307)), t.ve(308, 53, 531, 2, 'resell', t.op(307)),
  t.don(55, '{T-K}', '{7}'), t.giao(55), public.hh86_kho_nhap_lo(t.op(309), 'T-K', 6, 110000)$$);
select t.runs('308 Hủy đơn 53 vì hàng chưa đi', $$select t.huy(310, 53, 'cancel_order', 'before_delivery')$$);
select t.blocked_with('309 … khách chưa nhận hàng nên cũng không có gì để trả xưởng', 'HH86_STOCK_LOT_RECEIVED', $$select public.hh86_kho_tra_xuong(t.op(311), t.lo_ve(308), 1, 'Giả')$$);
select t.runs('310 Hàng khách trả thật vẫn trả xưởng được 1,5 kg', $$select public.hh86_kho_tra_xuong(t.op(312), t.lo_ve(306), 1.5, 'Giả')$$);
select t.blocked_with('311 … và không quá 2 kg', 'HH86_STOCK_LOT_RECEIVED', $$select public.hh86_kho_tra_xuong(t.op(313), t.lo_ve(306), 0.6, 'Giả')$$);
select t.ok('312 Bất biến', t.bat_bien() = '', t.bat_bien());

-- 7d. Codex soát a378963..7334225 mục 3 (23/12/2026): cùng một dòng, mã viết hoa và viết thường ------------------------------------------------------------
select t.runs('320 Đơn 56: 3 kg K', $$select t.don(56, '{T-K}', '{3}')$$);
select t.as_admin(); insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('abcdefab-0000-4000-8000-000000000561', t.d(56), 'T-K', 2, 500000, 'manual'); select t.as_user(:O);
select t.blocked_with('321 Gửi hai lần cùng dòng, một viết thường một viết hoa: từ chối', 'HH86_STOCK_ROWS', $$select public.hh86_kho_giao_thang(t.op(320), t.d(56),
  '[{"line_id":"abcdefab-0000-4000-8000-000000000561","cost":100000},{"line_id":"ABCDEFAB-0000-4000-8000-000000000561","cost":100000}]', thu.thay(t.d(56)))$$);
select t.runs('322 Một dòng, viết hoa: vẫn giao', $$select public.hh86_kho_giao_thang(t.op(321), t.d(56), '[{"line_id":"ABCDEFAB-0000-4000-8000-000000000561","cost":100000}]', thu.thay(t.d(56)))$$);
select t.as_admin(); select t.ok('323 Đúng một lô 2 kg cho dòng đó', (select count(*) = 1 from public.stock_lots where order_line_id = 'abcdefab-0000-4000-8000-000000000561')); select t.as_user(:O);

-- 7e. Hàng khách trả đã trả tiếp cho xưởng thì không bỏ dòng hàng về được (chủ DUYỆT 23/12/2026) ------------------------------------------------------------
select t.as_admin();
insert into public.products (sku, name, base_unit) values ('T-L', 'Chả giả L', 'kg');
create function t.lo_nhap(i integer) returns uuid language sql security definer set search_path = '' as $$ select m.lot_id from public.stock_moves m where m.op_id = t.op(i) and m.kind = 'purchase' $$;
-- Số đã trả xưởng lớn hơn số đã nhận ở một lô nào đó: không bao giờ được có.
create function t.tra_qua() returns bigint language sql security definer set search_path = '' as $$ select count(*) from public.stock_lots l where private.stock_lot_returnable(l.id) < 0 $$;
grant execute on function t.lo_nhap(integer), t.tra_qua() to authenticated;
select t.don_cu(61), t.don_cu(62), t.don_cu(63), t.don_cu(64);
select t.as_user(:O);
select t.runs('330 Đơn cũ 61, 62: khách trả 2 kg mỗi đơn, trả tiếp cho xưởng 1 kg của mỗi lô', $$select t.dc(611, 'return', -2, i => t.op(330)), t.ve(331, 61, 611, 2, 'resell', t.op(330)), t.dc(621, 'return', -2, i => t.op(332)), t.ve(333, 62, 621, 2, 'resell', t.op(332)),
  public.hh86_kho_tra_xuong(t.op(334), t.lo_ve(331), 1, 'Giả'), public.hh86_kho_tra_xuong(t.op(335), t.lo_ve(333), 1, 'Giả')$$);
select t.blocked_with('331 Bỏ dòng hàng về của đơn 61: phải bỏ lần trả xưởng trước', 'HH86_STOCK_GOODS_SENT', $$select t.bo_ve(331)$$);
select t.blocked_with('332 Hủy đơn 62 vì hàng chưa đi: không đi vòng được', 'HH86_STOCK_GOODS_SENT', $$select t.huy(336, 62, 'cancel_order', 'before_delivery')$$);
select t.blocked_with('333 Đưa đơn 61 về chưa giao: đơn có điều chỉnh nên máy chủ đã chặn từ trước', 'HH86_REVERSAL_HAS_ADJUSTMENTS', $$select t.huy(337, 61, 'undo_delivery')$$);
select t.ok('334 Không lô nào trả xưởng quá số nhận', t.tra_qua() = 0, t.tra_qua()::text);
select t.runs('335 Bỏ hai lần trả xưởng', $$select public.hh86_kho_bo(t.op(338), t.op(334), 'Giả'), public.hh86_kho_bo(t.op(339), t.op(335), 'Giả')$$);
select t.runs('336 … thì bỏ dòng hàng về và hủy đơn đều được', $$select t.bo_ve(331), t.huy(340, 62, 'cancel_order', 'before_delivery')$$);
select t.runs('337 Đơn cũ 63: khách không nhận hàng, 2 kg về kho, trả xưởng 2 kg', $$select t.huy(341, 63, 'cancel_order', 'failed_delivery'), t.ve(342, 63, 631, 2, 'resell', null, t.op(341)), public.hh86_kho_tra_xuong(t.op(343), t.lo_ve(342), 2, 'Giả')$$);
select t.blocked_with('338 … cũng không bỏ dòng hàng về được', 'HH86_STOCK_GOODS_SENT', $$select t.bo_ve(342)$$);
select t.runs('339 Đơn cũ 64: khách trả 2 kg, chưa trả xưởng: vẫn bỏ được', $$select t.dc(641, 'return', -2, i => t.op(344)), t.ve(345, 64, 641, 2, 'resell', t.op(344)), t.bo_ve(345)$$);
-- Hàng về lại đúng lô xưởng đã giao.
select t.runs('340 Bật L, nhập 10 kg, bán hết; khách trả 2 kg, trả tiếp cho xưởng 2 kg', $$select public.hh86_kho_bat(t.op(346), 'T-L', '[]'), public.hh86_kho_nhap_lo(t.op(347), 'T-L', 10, 100000), t.don(65, '{T-L}', '{10}'), t.giao(65),
  t.dc(651, 'return', -2, i => t.op(348)), t.ve(349, 65, 651, 2, 'resell', t.op(348)), public.hh86_kho_tra_xuong(t.op(350), t.lo_nhap(347), 2, 'Giả')$$);
select t.blocked_with('341 Bỏ dòng hàng về: khách giữ 10, xưởng nhận lại 2, mà chỉ có 10', 'HH86_STOCK_GOODS_SENT', $$select t.bo_ve(349)$$);
select t.ok('342 Tồn vẫn 0, không âm', t.ton('T-L') = 0 and t.bat_bien() = '', t.ton('T-L') || t.bat_bien());
select t.runs('343 Bỏ lần trả xưởng rồi bỏ dòng hàng về', $$select public.hh86_kho_bo(t.op(351), t.op(350), 'Giả'), t.bo_ve(349)$$);
select t.runs('344 Nhập 5, bán 3, khách trả 1; trả xưởng 2 trong 3 kg đang có', $$select public.hh86_kho_nhap_lo(t.op(352), 'T-L', 5, 100000), t.don(66, '{T-L}', '{3}'), t.giao(66), t.dc(661, 'return', -1, i => t.op(353)), t.ve(354, 66, 661, 1, 'resell', t.op(353)),
  public.hh86_kho_tra_xuong(t.op(355), t.lo_nhap(352), 2, 'Giả')$$);
select t.runs('345 Lô còn 1 kg: bỏ dòng hàng về 1 kg vẫn được', $$select t.bo_ve(354)$$);
select t.runs('346 Nhập 5, trả xưởng 2, bán 3, khách trả 1, bán tiếp 1: lần trả xưởng có trước lúc hàng về', $$select public.hh86_kho_nhap_lo(t.op(356), 'T-L', 5, 100000, p_dup_ok => true), public.hh86_kho_tra_xuong(t.op(357), t.lo_nhap(356), 2, 'Giả'), t.don(67, '{T-L}', '{3}'), t.giao(67),
  t.dc(671, 'return', -1, i => t.op(358)), t.ve(359, 67, 671, 1, 'resell', t.op(358)), t.don(68, '{T-L}', '{1}'), t.giao(68)$$);
select t.runs('347 … không phải hàng đó: bỏ được, app chỉ cảnh báo thiếu', $$select t.bo_ve(359)$$);
select t.ok('348 Bất biến; không lô nào trả xưởng quá số nhận', t.bat_bien() = '' and t.tra_qua() = 0, t.bat_bien() || t.tra_qua());

-- 7f. Codex soát 7334225..7fe4cc7 mục 4 (24/12/2026): giao thẳng chưa chọn xưởng vẫn là hàng giao thẳng -------------------------------------------------------
select t.runs('350 Đơn 71: dòng 1 lấy kho, dòng 2 giao thẳng chưa chọn xưởng', $$select t.don(71, '{T-L,T-L}', '{1,1}'),
  public.hh86_kho_giao_thang(t.op(360), t.d(71), json_build_array(json_build_object('line_id', t.l(712), 'cost', 100000))::jsonb, thu.thay(t.d(71)))$$);
select t.ok('351 Sửa ghi sai thấy dòng 2 là giao thẳng, xưởng để trống; không có dòng 1', (select count(*) = 1 and bool_and(order_line_id = t.l(712) and supplier_id is null and supplier_name is null) from public.hh86_kho_dong_xuong(t.d(71))),
  (select string_agg(x::text, ' ') from public.hh86_kho_dong_xuong(t.d(71)) x));

-- 7g. Codex soát 7334225..7fe4cc7 mục 3 (24/12/2026): hàng về lại lô xưởng, trả tiếp xưởng, rồi hủy đơn vì hàng chưa đi. Không chặn, vì mọi con số vẫn khớp ----------
select t.as_admin();
insert into public.products (sku, name, base_unit) values ('T-M', 'Chả giả M', 'kg');
create function t.no_m() returns bigint language sql security definer set search_path = '' as $$ select private.supplier_balance((select id from public.suppliers where name = 'Xưởng giả M')) $$;
create function t.no_khach() returns bigint language sql security definer set search_path = '' as $$ select private.so_du_khach('10000000-0000-0000-0000-000000000001', true) $$;
-- missing_list xếp theo đơn rồi sản phẩm; các dòng cùng đơn cùng sản phẩm (dòng gốc, điều chỉnh, hàng về) không có thứ tự cố định, nên so nội dung, không so chỗ đứng.
create function t.thang() returns jsonb language sql security definer set search_path = '' as $$ select jsonb_set(f, '{missing_list}', (select coalesce(jsonb_agg(x order by x::text), '[]') from jsonb_array_elements(f->'missing_list') x))
  from (select private.month_figures(date_trunc('month', private.vn_today())::date)::jsonb f) y $$;
create table t.m0 (khach bigint, thang jsonb);
grant select, insert on t.m0 to authenticated; grant execute on function t.no_m(), t.no_khach(), t.thang() to authenticated;
select t.as_user(:O);
select t.runs('360 Nhập 10 kg × 100.000 của xưởng, giao hết; khách trả 2 kg, trả tiếp xưởng 2 kg', $$select public.hh86_ncc_them(t.op(370), 'Xưởng giả M', null, private.vn_today(), 0), public.hh86_kho_bat(t.op(371), 'T-M', '[]');
  select public.hh86_kho_nhap_lo(t.op(372), 'T-M', 10, 100000, null, null, null, (select id from public.suppliers where name = 'Xưởng giả M')); insert into t.m0 select t.no_khach(), t.thang();
  select t.don(73, '{T-M}', '{10}'), t.giao(73); select t.dc(731, 'return', -2, i => t.op(373)), t.ve(374, 73, 731, 2, 'resell', t.op(373)); select public.hh86_kho_tra_xuong(t.op(375), t.lo_nhap(372), 2, 'Giả')$$);
select t.ok('361 Tồn 0, nợ xưởng 800.000, khách có nợ thêm', t.ton('T-M') = 0 and t.no_m() = 800000 and t.no_khach() > (select khach from t.m0), t.ton('T-M') || ' ' || t.no_m());
select t.runs('362 Hủy đơn vì hàng chưa đi: được', $$select t.huy(376, 73, 'cancel_order', 'before_delivery')$$);
select t.ok('363 Tồn 8 kg = nhập 10 − trả xưởng 2; nợ xưởng vẫn 800.000 = 8 × 100.000', t.ton('T-M') = 8 and t.lo('T-M') = '100000×8' and t.no_m() = 800000, t.lo('T-M') || ' ' || t.no_m());
select t.ok('364 Nợ khách và số liệu lãi của tháng y như trước khi có đơn, chỉ thêm một đơn hủy', t.no_khach() = (select khach from t.m0)
  and t.thang() = (select jsonb_set(thang, '{cancelled_orders}', to_jsonb((thang->>'cancelled_orders')::int + 1)) from t.m0),
  t.no_khach() || ' ' || (select string_agg(a.key || ': ' || left(b.value::text, 60) || ' → ' || left(a.value::text, 60), '; ') from jsonb_each(t.thang()) a join t.m0 on true join jsonb_each(m0.thang) b using (key) where a.value <> b.value));
select t.ok('365 Bất biến; không lô nào trả xưởng quá số nhận', t.bat_bien() = '' and t.tra_qua() = 0, t.bat_bien() || t.tra_qua());

-- 7h. Antigravity soát 6d8caa8 mục A1 (25/12/2026): khách đã trả đủ hàng giao thẳng thì vẫn không bỏ được lần nhập khi đơn còn Đã giao ------------------------
select t.as_admin();
insert into public.products (sku, name, base_unit) values ('T-N', 'Chả giả N', 'kg'), ('T-P', 'Chả giả P', 'kg'), ('T-Q', 'Chả giả Q (không theo dõi kho)', 'kg');
create function t.no_x(x text) returns bigint language sql security definer set search_path = '' as $$ select private.supplier_balance((select id from public.suppliers where name = x)) $$;
create function t.cho_x(x text) returns bigint language sql security definer set search_path = '' as $$ select private.supplier_waiting((select id from public.suppliers where name = x)) $$;
create function t.x(x text) returns uuid language sql security definer set search_path = '' as $$ select id from public.suppliers where name = x $$;
-- Giao thẳng các dòng của đơn n: mảng số dòng, giá mua, xưởng.
create function t.thang_x(i integer, n integer, ls integer[], gia bigint[], xs text[]) returns json language sql as $$
  select public.hh86_kho_giao_thang(t.op(i), t.d(n), (select jsonb_agg(jsonb_build_object('line_id', t.l(ls[k]), 'cost', gia[k], 'supplier_id', t.x(xs[k]))) from generate_series(1, array_length(ls, 1)) k), thu.thay(t.d(n))) $$;
grant execute on all functions in schema t to authenticated;
select t.as_user(:O);
select t.runs('400 Tồn 10 kg; đơn 80 giao thẳng 5 kg × 260.000; khách trả đủ 5 kg, bán lại được', $$select public.hh86_ncc_them(t.op(400), 'Xưởng giả N1', null, private.vn_today(), 0), public.hh86_ncc_them(t.op(401), 'Xưởng giả N2', null, private.vn_today(), 0),
  public.hh86_kho_bat(t.op(402), 'T-N', '[{"qty":10,"cost":250000}]'), public.hh86_kho_bat(t.op(403), 'T-P', '[{"qty":10,"cost":150000}]'), t.don(80, '{T-N}', '{5}');
  select t.thang_x(404, 80, '{801}', '{260000}', '{Xưởng giả N1}'); select t.dc(801, 'return', -5, i => t.op(405)), t.ve(406, 80, 801, 5, 'resell', t.op(405))$$);
select t.ok('401 Tồn 15, nợ xưởng 1.300.000', t.ton('T-N') = 15 and t.no_x('Xưởng giả N1') = 1300000, t.ton('T-N') || ' ' || t.no_x('Xưởng giả N1'));
select t.blocked_with('402 Đơn còn Đã giao: không bỏ được lần nhập, dù hàng đã về đủ trong kho', 'HH86_STOCK_DIRECT_DELIVERED', $$select public.hh86_kho_bo(t.op(407), t.op(404), 'Giả')$$);
select t.ok('403 Tồn và nợ xưởng giữ nguyên', t.ton('T-N') = 15 and t.no_x('Xưởng giả N1') = 1300000, t.ton('T-N') || ' ' || t.no_x('Xưởng giả N1'));
select t.runs('404 Bỏ dòng hàng về (khách không trả)', $$select t.bo_ve(406)$$);
select t.ok('405 Tồn về đúng 10, nợ xưởng vẫn 1.300.000', t.ton('T-N') = 10 and t.no_x('Xưởng giả N1') = 1300000 and t.bat_bien() = '', t.ton('T-N') || ' ' || t.bat_bien());
select t.runs('406 Hủy đơn vì hàng chưa đi, rồi bỏ lần nhập: được', $$select t.huy(408, 80, 'cancel_order', 'before_delivery'); select public.hh86_kho_bo(t.op(407), t.op(404), 'Giả')$$);
select t.ok('407 Tồn 10, hết nợ xưởng', t.ton('T-N') = 10 and t.no_x('Xưởng giả N1') = 0 and t.bat_bien() = '', t.ton('T-N') || ' ' || t.no_x('Xưởng giả N1'));

-- 7i. Antigravity soát 6d8caa8 mục A3 (25/12/2026): "Thêm sản phẩm quên ghi" trên đơn có hàng xưởng giao thẳng phải nói rõ hàng lấy từ đâu ----------------------------------
select t.runs('410 Đơn 81: một dòng 5 kg N, xưởng N1 giao thẳng 260.000', $$select t.don(81, '{T-N}', '{5}'); select t.thang_x(410, 81, '{811}', '{260000}', '{Xưởng giả N1}')$$);
select t.blocked_with('411 App cũ gửi không kèm nguồn: từ chối, không đoán', 'HH86_STOCK_SOURCE', $$select t.dc(811, 'entry_fix', 2, 'T-P', 200000)$$);
select t.blocked_with('412 … cả khi thêm đúng sản phẩm của dòng đó', 'HH86_STOCK_SOURCE', $$select t.dc(811, 'entry_fix', 2, 'T-N', 500000)$$);
select t.runs('413 Quên ghi 2 kg P, lấy từ kho (mọi dòng của đơn là giao thẳng)', $$select t.dcn(811, 2, 'T-P', 200000, 'kho')$$);
select t.ok('414 Kho trừ 2 kg P đúng lô, nợ xưởng giữ nguyên, không có hàng chờ giá', t.ton('T-P') = 8 and t.giu(811, 'T-P') = '150000×2' and t.no_x('Xưởng giả N1') = 1300000 and t.cho_x('Xưởng giả N1') = 0, t.ton('T-P') || ' ' || t.no_x('Xưởng giả N1') || ' ' || t.cho_x('Xưởng giả N1'));
select t.runs('415 Xưởng cũng giao thêm 1 kg P', $$select t.dcn(811, 1, 'T-P', 200000, 'xuong')$$);
select t.ok('416 Kho không đổi; xưởng có một lô chờ giá', t.ton('T-P') = 8 and t.giu(811, 'T-P') = '150000×2 chưa giá×1' and t.cho_x('Xưởng giả N1') = 1, t.giu(811, 'T-P') || ' ' || t.cho_x('Xưởng giả N1'));
select t.blocked_with('417 Bớt P mà không nói phần nào: từ chối', 'HH86_STOCK_SOURCE', $$select t.dc(811, 'entry_fix', -1, 'T-P', 200000)$$);
select t.runs('418 Bớt 1 kg phần lấy từ kho', $$select t.dcn(811, -1, 'T-P', 200000, 'kho')$$);
select t.ok('419 Kho cộng lại 1 kg, phần xưởng giữ nguyên', t.ton('T-P') = 9 and t.giu(811, 'T-P') = '150000×1 chưa giá×1' and t.cho_x('Xưởng giả N1') = 1, t.giu(811, 'T-P'));
select t.blocked_with('420 Bớt quá số của phần kho: từ chối, không lấy sang phần xưởng', 'HH86_STOCK_SOURCE_QTY', $$select t.dcn(811, -2, 'T-P', 200000, 'kho')$$);
select t.runs('421 Bớt hết phần xưởng', $$select t.dcn(811, -1, 'T-P', 200000, 'xuong')$$);
select t.ok('422 Hết hàng chờ giá, kho không đổi', t.ton('T-P') = 9 and t.giu(811, 'T-P') = '150000×1' and t.cho_x('Xưởng giả N1') = 0 and t.bat_bien() = '', t.giu(811, 'T-P') || t.bat_bien());
select t.runs('423 Cùng sản phẩm của dòng: thêm 2 kg N từ kho, 1 kg N xưởng giao', $$select t.dcn(811, 2, 'T-N', 500000, 'kho'); select t.dcn(811, 1, 'T-N', 500000, 'xuong')$$);
select t.ok('424 Tồn N 10 còn 8; nợ xưởng 6 × 260.000', t.ton('T-N') = 8 and t.no_x('Xưởng giả N1') = 1560000 and t.giu(811, 'T-N') = '250000×2 260000×6', t.ton('T-N') || ' ' || t.no_x('Xưởng giả N1') || ' ' || t.giu(811, 'T-N'));
select t.runs('425 Khách trả 1 kg N, rồi bớt hết 2 kg phần lấy từ kho', $$select t.dc(811, 'return', -1, 'T-N', 500000, i => t.op(411)), t.ve(412, 81, 811, 1, 'resell', t.op(411)); select t.dcn(811, -2, 'T-N', 500000, 'kho')$$);
select t.ok('426 Tồn N = 10 + 1 khách trả; nợ xưởng giữ nguyên', t.ton('T-N') = 11 and t.no_x('Xưởng giả N1') = 1560000 and t.bat_bien() = '', t.ton('T-N') || ' ' || t.bat_bien());
select t.runs('427 Bỏ dòng hàng về', $$select t.bo_ve(412)$$); select t.ok('428 Tồn N lại 10', t.ton('T-N') = 10 and t.giu(811, 'T-N') = '260000×6', t.giu(811, 'T-N'));
select t.runs('429 Sản phẩm không theo dõi kho, lấy từ kho nhà', $$select t.dcn(811, 1, 'T-Q', 100000, 'kho')$$); select t.ok('430 Không vào sổ xưởng', t.cho_x('Xưởng giả N1') = 0);
select t.runs('431 Cũng sản phẩm đó, xưởng giao', $$select t.dcn(811, 1, 'T-Q', 100000, 'xuong')$$); select t.ok('432 Vào sổ xưởng, chờ giá', t.cho_x('Xưởng giả N1') = 1);
select t.blocked_with('433 Bớt phần kho của sản phẩm không theo dõi quá số đã ghi: từ chối', 'HH86_STOCK_SOURCE_QTY', $$select t.dcn(811, -2, 'T-Q', 100000, 'kho')$$);
select t.runs('434 Hủy đơn vì hàng chưa đi', $$select t.huy(413, 81, 'cancel_order', 'before_delivery')$$);
select t.ok('435 Mọi hàng về đủ: N 10 + 6 của xưởng, P 10', t.ton('T-N') = 16 and t.ton('T-P') = 10 and t.bat_bien() = '', t.ton('T-N') || ' ' || t.ton('T-P') || ' ' || t.bat_bien());
select t.runs('436 Bỏ lần giao thẳng của đơn đã hủy', $$select public.hh86_kho_bo(t.op(414), t.op(410), 'Giả')$$); select t.ok('437 Nợ xưởng về 0, tồn N 10', t.no_x('Xưởng giả N1') = 0 and t.ton('T-N') = 10, t.no_x('Xưởng giả N1') || ' ' || t.ton('T-N'));

select t.runs('440 Đơn 82: dòng 1 xưởng N1, dòng 2 xưởng N2, dòng 3 lấy kho', $$select t.don(82, '{T-N,T-N,T-P}', '{2,3,1}'); select t.thang_x(415, 82, '{821,822}', '{260000,240000}', '{Xưởng giả N1,Xưởng giả N2}')$$);
select t.blocked_with('441 Dòng lấy kho mà ghi là xưởng giao: từ chối', 'HH86_STOCK_SOURCE', $$select t.dcn(823, 1, 'T-P', 500000, 'xuong')$$);
select t.blocked_with('442 Đơn lẫn hai nguồn, thêm vào dòng lấy kho mà không nói nguồn: từ chối', 'HH86_STOCK_SOURCE', $$select t.dc(823, 'entry_fix', 1, 'T-P', 500000)$$);
select t.runs('443 Thêm 1 kg P từ kho ở dòng lấy kho; thêm 1 kg N của xưởng N2', $$select t.dcn(823, 1, 'T-P', 500000, 'kho'); select t.dcn(822, 1, 'T-N', 500000, 'xuong')$$);
select t.ok('444 Kho P 8; nợ đúng xưởng N2: 4 × 240.000, xưởng N1 giữ 2 × 260.000', t.ton('T-P') = 8 and t.ton('T-N') = 10 and t.no_x('Xưởng giả N1') = 520000 and t.no_x('Xưởng giả N2') = 960000, t.ton('T-P') || ' ' || t.no_x('Xưởng giả N1') || ' ' || t.no_x('Xưởng giả N2'));
select t.runs('445 Đổi sản phẩm của dòng đang có (bớt N, thêm P cùng dòng): không cần nói nguồn, tính như trước nay', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(821), 'entry_fix', 'T-N', 500000, -1, 'Giả', 'approved'), (t.l(821), 'entry_fix', 'T-P', 200000, 1, 'Giả', 'approved')$$);
-- Chờ giá 2: lô P này, và 1 kg Q ở mục 431 (xưởng đã giao, hủy đơn không xóa nợ xưởng).
select t.ok('446 Xưởng N1: 1 kg N và một lô P chờ giá; kho không đổi', t.no_x('Xưởng giả N1') = 260000 and t.cho_x('Xưởng giả N1') = 2 and t.ton('T-P') = 8 and t.ton('T-N') = 10 and t.bat_bien() = '', t.no_x('Xưởng giả N1') || ' ' || t.cho_x('Xưởng giả N1'));
select t.runs('447 Đếm kho P được 8, rồi mới nhớ quên ghi 2 kg P lấy từ kho', $$select public.hh86_kho_kiem_dem(t.op(416), '[{"sku":"T-P","counted":8,"seen":8}]'); select t.dcn(822, 2, 'T-P', 200000, 'kho')$$);
select t.ok('448 Số đếm đã gồm 2 kg đó: tồn vẫn 8, đơn vẫn có giá vốn; xưởng không đổi', t.ton('T-P') = 8 and t.giu(822, 'T-P') = '150000×2' and t.cho_x('Xưởng giả N2') = 0 and t.bat_bien() = '', t.ton('T-P') || ' ' || t.giu(822, 'T-P') || t.bat_bien());
select t.as_user(:A);
select t.blocked_with('449 Bán hàng xin thêm mà không có nguồn: từ chối ngay, không để chờ duyệt', 'HH86_STOCK_SOURCE', $$select t.dc(822, 'entry_fix', 1, 'T-P', 200000, 'pending')$$);
select t.runs('450 Yêu cầu có nguồn thì chờ duyệt', $$select t.dcn(822, 1, 'T-P', 200000, 'kho', 'pending', t.op(417))$$); select t.as_user(:O);
select t.ok('451 Chờ duyệt thì kho chưa đổi', t.giu(822, 'T-P') = '150000×2');
select t.blocked_with('452 Không đổi được nguồn sau khi ghi', 'HH86_FIELD_NOT_ALLOWED', $$update public.order_adjustments set nguon = 'xuong' where id = t.op(417)$$);
select t.runs('453 Duyệt', $$update public.order_adjustments set status = 'approved' where id = t.op(417)$$); select t.ok('454 Vào phần lấy từ kho', t.giu(822, 'T-P') = '150000×3' and t.cho_x('Xưởng giả N2') = 0 and t.bat_bien() = '', t.giu(822, 'T-P') || t.bat_bien());
select t.runs('455 Đơn 83 lấy kho hết: thêm sản phẩm quên ghi như cũ, không cần nguồn', $$select t.don(83, '{T-N}', '{1}'); select t.giao(83); select t.dc(831, 'entry_fix', 1, 'T-P', 200000)$$); select t.ok('456 Kho trừ như cũ', t.ton('T-P') = 7 and t.ton('T-N') = 9, t.ton('T-P') || ' ' || t.ton('T-N'));
select t.blocked_with('457 Loại điều chỉnh khác không nhận nguồn', 'order_adjustments_nguon', $$insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status, nguon) values (t.l(822), 'short', -1, 'Giả', 'approved', 'kho')$$);

-- 8. Quyền, nhật ký, khóa trùng -----------------------------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('160 Kế toán xem giá vốn theo lô của đơn', t.gia_von(11) <> '-');
select t.blocked_with('161 Kế toán không giao thẳng', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_giao_thang(t.op(90), t.d(10), '[]', thu.thay(t.d(10)))$$);
select t.as_user(:A);
select t.blocked_with('162 Bán hàng không giao thẳng', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_giao_thang(t.op(90), t.d(10), '[]', thu.thay(t.d(10)))$$);
select t.blocked_with('163 Bán hàng không xem giá vốn theo lô', 'HH86_NOT_ALLOWED', $$select * from public.hh86_kho_don(t.d(1))$$);
select t.blocked_with('164 Bán hàng không gọi được hàm bên trong', 'permission denied', $$select private.stock_order_deliver(t.d(1))$$);
select t.as_user(null);
select t.blocked_with('165 Chưa đăng nhập không gọi được', 'permission denied', $$select public.hh86_kho_giao_thang(t.op(90), t.d(10), '[]', thu.thay(t.d(10)))$$);
select t.as_admin();
select t.ok('166 Chạy lại phần đồng bộ mọi đơn: không thêm dòng nào', t.dong_bo_lai() = 0);
select t.ok('167 Không dòng nào do đơn ghi mà thiếu dòng đơn, lần giao, nguồn', not exists (select 1 from public.stock_moves where kind in ('sale', 'sale_fix', 'sale_undo', 'sale_return', 'return_spoiled') and (order_line_id is null or delivery_no is null or source_id is null)));
select t.ok('168 Mỗi dòng của năm bảng kho có đúng một dòng nhật ký',
  (select count(*) from public.audit_log where table_name like 'stock\_%') = t.dem('stock_products') + t.dem('stock_lots') + t.dem('stock_lot_costs') + t.dem('stock_moves') + t.dem('stock_reviews'));
select t.ok('169 Chỉ thêm năm chốt kho vào ba bảng cũ, đều tên zz_stock', (select count(*) = 5 from pg_trigger where not tgisinternal and tgname like 'zz\_stock%'));

-- Kết quả -----------------------------------------------------------------------------------
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
