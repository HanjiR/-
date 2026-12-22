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
select t.runs('88 Bỏ dòng ghi về', $$select t.bo_ve(61)$$);
select t.ok('89 … trừ lại', t.ton('T-A') = 3.8 and t.bat_bien() = '', t.bat_bien());
select t.runs('90 Đơn 3 kiểu giao lại sửa lùi ngày: đơn 8, 1 kg A, giao, đưa về', $$select t.don(8, '{T-A}', '{1}'), t.giao(8), t.huy(62, 8, 'undo_delivery')$$);
select t.runs('91 … chủ sửa ngày giao về 5 ngày trước rồi giao lại', $$update public.orders set delivery_on = private.vn_today() - 5, delivery_date_reason = 'Giả' where id = t.d(8)$$);
select t.runs('92 …', $$select t.giao(8)$$);
select t.ok('93 Đơn đã từng trừ kho thì luôn trừ', (select delivery_on = private.vn_today() - 5 from public.orders where id = t.d(8)) and t.ton('T-A') = 2.8, t.ton('T-A')::text);

-- 6. Giao thẳng từ xưởng ----------------------------------------------------------------------------------------------------------------
select t.runs('100 Đơn 9: 4 kg A giao thẳng, 1 kg B lấy trong kho', $$select t.don(9, '{T-A,T-B}', '{4,1}')$$);
select t.runs('101 …', $$select public.hh86_kho_giao_thang(t.op(70), t.d(9), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 395000)))$$);
select t.ok('102 Đơn sang Đã giao, có khoản nợ, ngày giao hôm nay', (select status = 'delivered' and delivery_on = private.vn_today() and delivered_by = :O from public.orders where id = t.d(9))
  and (select count(*) = 1 from public.receivables where order_id = t.d(9)));
select t.ok('103 Tồn A không đổi, giá vốn đúng lô xưởng dù kho còn lô cũ hơn; B trừ trong kho', t.ton('T-A') = 2.8 and t.giu(91) = '395000×4' and t.ton('T-B') = 0.2, t.giu(91));
select t.ok('104 Gửi lại: không ghi thêm', (public.hh86_kho_giao_thang(t.op(70), t.d(9), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 395000))) ->> 'repeat')::boolean and t.giu(91) = '395000×4');
select t.blocked_with('105 Đơn đã giao thì không giao thẳng nữa', 'HH86_STOCK_ORDER', $$select public.hh86_kho_giao_thang(t.op(71), t.d(9), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 1)))$$);
select t.runs('106 Đơn 10: 1 kg D (chưa bật kho), 1 kg A', $$select t.don(10, '{T-D,T-A}', '{1,1}')$$);
select t.blocked_with('107 Sản phẩm chưa bật kho', 'HH86_STOCK_OFF', $$select public.hh86_kho_giao_thang(t.op(71), t.d(10), jsonb_build_array(jsonb_build_object('line_id', t.l(101), 'cost', 1)))$$);
select t.blocked_with('108 Dòng của đơn khác', 'HH86_STOCK_LINE', $$select public.hh86_kho_giao_thang(t.op(71), t.d(10), jsonb_build_array(jsonb_build_object('line_id', t.l(91), 'cost', 1)))$$);
select t.blocked_with('109 Thiếu giá vốn', 'HH86_STOCK_COST', $$select public.hh86_kho_giao_thang(t.op(71), t.d(10), jsonb_build_array(jsonb_build_object('line_id', t.l(102))))$$);
select t.ok('110 Bị từ chối thì không để lại gì', (select status = 'confirmed' from public.orders where id = t.d(10)) and (select count(*) = 1 from public.stock_lots where source = 'direct'));
select t.runs('111 Xưởng giao thiếu 1 kg', $$select t.dc(91, 'short', -1)$$);
select t.ok('112 Tồn trong kho vẫn không đổi, lô còn đúng 3', t.ton('T-A') = 2.8 and t.giu(91) = '395000×3' and t.bat_bien() = '', t.giu(91) || t.bat_bien());
select t.runs('113 Sửa ghi sai thêm 2 kg', $$select t.dc(91, 'entry_fix', 2, 'T-A', 500000)$$);
select t.ok('114 Vẫn đúng lô xưởng', t.ton('T-A') = 2.8 and t.giu(91) = '395000×5', t.giu(91));
select t.runs('115 Xưởng giao nhầm: 1 kg là B', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  (t.l(91), 'wrong_item', 'T-A', 500000, -1, 'Giả', 'approved'), (t.l(91), 'wrong_item', 'T-B', 450000, 1, 'Giả', 'approved')$$);
select t.ok('116 Tồn A, B không đổi; B thành lô riêng chưa giá', t.ton('T-A') = 2.8 and t.ton('T-B') = 0.2 and t.giu(91, 'T-B') = 'chưa giá×1', t.giu(91, 'T-B'));
select t.runs('117 Khách trả 2 kg, bán lại được', $$select t.dc(91, 'return', -2, 'T-A', 500000, i => t.op(72)), t.ve(73, 9, 91, 2, 'resell', t.op(72))$$);
select t.ok('118 Về đúng lô xưởng, thành hàng trong kho', t.ton('T-A') = 4.8 and t.giu(91, 'T-A') = '395000×2', t.giu(91));
select t.blocked_with('119 Trả xưởng 3 kg của lô đó khi chỉ 2 kg quay về: không lấy phần của đơn', 'HH86_STOCK_LOT_USED', $$select public.hh86_kho_tra_xuong(t.op(74), t.lo_thang(91), 3, 'Giả')$$);
select t.runs('120 Trả xưởng đúng 2 kg', $$select public.hh86_kho_tra_xuong(t.op(74), t.lo_thang(91), 2, 'Giả')$$);
select t.ok('121 …', t.ton('T-A') = 2.8 and t.bat_bien() = '', t.bat_bien());
select t.runs('122 Đơn 11: 2 kg C giao thẳng', $$select t.don(11, '{T-C}', '{2}'), public.hh86_kho_giao_thang(t.op(75), t.d(11), jsonb_build_array(jsonb_build_object('line_id', t.l(111), 'cost', 9000)))$$);
select t.blocked_with('123 Đơn còn giao thì không bỏ phần nhập được', 'HH86_STOCK_LOT_USED', $$select public.hh86_kho_bo(t.op(76), t.op(75), 'Giả')$$);
select t.runs('124 Đếm C được 0, rồi đưa đơn về chưa giao', $$select public.hh86_kho_kiem_dem(t.op(77), '[{"sku":"T-C","counted":0,"seen":0}]'), t.huy(78, 11, 'undo_delivery')$$);
select t.ok('125 Hàng giao thẳng về thành hàng trong kho', t.ton('T-C') = 2);
select t.runs('126 Bỏ phần nhập (hàng chưa từng tới)', $$select public.hh86_kho_bo(t.op(76), t.op(75), 'Giả')$$);
select t.ok('127 …', t.ton('T-C') = 0 and t.bat_bien() = '', t.bat_bien());
select t.runs('128 Giao thẳng lại lần hai, giá khác', $$select public.hh86_kho_giao_thang(t.op(79), t.d(11), jsonb_build_array(jsonb_build_object('line_id', t.l(111), 'cost', 9500)))$$);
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

-- 8. Quyền, nhật ký, khóa trùng -----------------------------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('160 Kế toán xem giá vốn theo lô của đơn', t.gia_von(11) <> '-');
select t.blocked_with('161 Kế toán không giao thẳng', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_giao_thang(t.op(90), t.d(10), '[]')$$);
select t.as_user(:A);
select t.blocked_with('162 Bán hàng không giao thẳng', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_giao_thang(t.op(90), t.d(10), '[]')$$);
select t.blocked_with('163 Bán hàng không xem giá vốn theo lô', 'HH86_NOT_ALLOWED', $$select * from public.hh86_kho_don(t.d(1))$$);
select t.blocked_with('164 Bán hàng không gọi được hàm bên trong', 'permission denied', $$select private.stock_order_deliver(t.d(1))$$);
select t.as_user(null);
select t.blocked_with('165 Chưa đăng nhập không gọi được', 'permission denied', $$select public.hh86_kho_giao_thang(t.op(90), t.d(10), '[]')$$);
select t.as_admin();
select t.ok('166 Chạy lại phần đồng bộ mọi đơn: không thêm dòng nào', t.dong_bo_lai() = 0);
select t.ok('167 Không dòng nào do đơn ghi mà thiếu dòng đơn, lần giao, nguồn', not exists (select 1 from public.stock_moves where kind in ('sale', 'sale_fix', 'sale_undo', 'sale_return', 'return_spoiled') and (order_line_id is null or delivery_no is null or source_id is null)));
select t.ok('168 Mỗi dòng của bốn bảng kho có đúng một dòng nhật ký',
  (select count(*) from public.audit_log where table_name like 'stock\_%') = t.dem('stock_products') + t.dem('stock_lots') + t.dem('stock_lot_costs') + t.dem('stock_moves'));
select t.ok('169 Chỉ thêm năm chốt vào ba bảng cũ, đều tên zz_stock', (select count(*) = 5 from pg_trigger where not tgisinternal and tgname like 'zz\_stock%'));

-- Kết quả -----------------------------------------------------------------------------------
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
