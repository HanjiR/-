-- HH86 Food — Sửa gộp các lỗi kho do Codex và Antigravity nêu khi soát bản gộp b0efd1b (chủ DUYỆT 26/12/2026). Mỗi mục có ca trượt trên 20548ae.
-- CHỈ chạy trên cơ sở dữ liệu thử, dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Hai kết nối cùng lúc: supabase/tests/kho/chay.sh. Tự kiểm bắt được dữ liệu dựng bằng mã cũ: supabase/tests/tu_kiem/chay.sh.
begin;
create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
create function t.vai(uid uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true); if uid is null then execute 'reset role'; else execute 'set local role authenticated'; end if; end $$;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql security definer as $$ insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail) $$;
create function t.runs(name text, stmt text) returns void language plpgsql as $$ begin execute stmt; perform t.ok(name, true); exception when others then perform t.ok(name, false, sqlerrm); end $$;
create function t.chan(name text, code text, stmt text) returns void language plpgsql as $$ begin execute stmt; perform t.ok(name, false, 'không lỗi'); exception when others then perform t.ok(name, sqlerrm = code, sqlerrm); end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'), ('00000000-0000-0000-0000-00000000000c', 'banhang@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'), ('00000000-0000-0000-0000-00000000000c', 'Bán hàng (giả)', 'sales');
\set O '''00000000-0000-0000-0000-00000000000a'''
\set A '''00000000-0000-0000-0000-00000000000c'''
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('10000000-0000-0000-0000-000000000001', 'T-01', 'Khách giả 1', 't_rest', :A, '0900 000 001', 'active');

create function t.op(n integer) returns uuid language sql immutable as $$ select ('70000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.d(n integer) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.l(n integer) returns uuid language sql immutable as $$ select ('30000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.ton(s text) returns numeric language sql as $$ select ton from public.hh86_kho_ton() where sku = s $$;
-- Sản phẩm mới, có kho, tồn đầu q kg giá 90.000; nhà cung cấp riêng của ca đó.
create function t.sp(s text, q numeric) returns void language plpgsql security definer as $$ begin insert into public.products (sku, name, base_unit) values (s, 'Hàng giả ' || s, 'kg');
  perform public.hh86_kho_bat(gen_random_uuid(), s, case when q > 0 then jsonb_build_array(jsonb_build_object('qty', q, 'cost', 90000)) else '[]' end); end $$;
create function t.ncc(i integer) returns void language sql as $$ select public.hh86_ncc_them(t.op(9000 + i), 'Xưởng giả ' || i, null, private.vn_today(), 0, null) $$;
create function t.nid(i integer) returns uuid language sql security definer as $$ select id from public.suppliers where name = 'Xưởng giả ' || i $$;
create function t.no(i integer) returns bigint language sql security definer as $$ select private.supplier_balance(t.nid(i)) $$;
-- Đơn n, dòng k của đơn n là n*10+k. Giá bán 500.000.
create function t.don(n integer, skus text[], qs numeric[]) returns void language plpgsql as $$ begin
  insert into public.orders (id, customer_id, status, delivery_on) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today());
  for i in 1 .. array_length(skus, 1) loop insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + i), t.d(n), skus[i], qs[i], 500000, 'manual'); end loop; end $$;
create function t.giao(n integer) returns void language sql as $$ update public.orders set status = 'delivered' where id = t.d(n) $$;
-- Đơn n: dòng k do xưởng i giao, giá mua g. Mã cũ và mã mới khác tham số, nên gọi theo hàm đang có.
create function t.thay(n integer) returns jsonb language sql security definer as $$ select jsonb_build_object('total', o.grand_total, 'lines', (select jsonb_agg(jsonb_build_object('line_id', l.id, 'sku', l.sku, 'qty', l.qty_ordered, 'price', l.unit_price, 'kho', exists (select 1 from public.stock_products s where s.sku = l.sku))) from public.order_lines l where l.order_id = o.id and l.removed_at is null)) from public.orders o where o.id = t.d(n) $$;
create function t.gt(o integer, n integer, i integer, ks integer[], g bigint, seen jsonb default null) returns json language plpgsql as $$ declare r json; x jsonb := (select jsonb_agg(jsonb_build_object('line_id', t.l(n * 10 + k), 'cost', g, 'supplier_id', t.nid(i))) from unnest(ks) k); begin
  if to_regprocedure('public.hh86_kho_giao_thang(uuid,uuid,jsonb,text)') is not null then execute 'select public.hh86_kho_giao_thang($1, $2, $3)' into r using t.op(o), t.d(n), x;
  else execute 'select public.hh86_kho_giao_thang($1, $2, $3, $4)' into r using t.op(o), t.d(n), x, coalesce(seen, t.thay(n)); end if; return r; end $$;
create function t.dc(line integer, k text, q numeric, s text default null, p bigint default null, ng text default null, st text default 'approved', i uuid default gen_random_uuid()) returns uuid language sql as $$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (i, t.l(line), k, s, p, q, 'Lý do giả', st, ng) returning id $$;
-- Khách trả q kg của dòng, bán lại được: lần trả là op(i), dòng hàng về là op(i + 1).
create function t.tra(i integer, n integer, line integer, q numeric, c text default 'resell') returns void language plpgsql as $$ begin perform t.dc(line, 'return', -q, null, null, null, 'approved', t.op(i));
  if c is not null then insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.op(i + 1), t.d(n), t.l(line), t.op(i), q, c, case c when 'discard' then 'shop' end); end if; end $$;
create function t.bo_ve(i integer) returns void language sql as $$ update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.op(i) $$;
create function t.huy(i integer, n integer, k text, ck text default null) returns void language sql as $$ select public.hh86_ghi_huy_giao(t.op(i), t.d(n), k, 'Lý do giả', null, ck, 'approved', null) $$;
create function t.dem(s text, q numeric) returns void language sql as $$ select public.hh86_kho_kiem_dem(gen_random_uuid(), jsonb_build_array(jsonb_build_object('sku', s, 'counted', q, 'seen', t.ton(s)))) $$;
create function t.bo(o integer) returns void language sql as $$ select public.hh86_kho_bo(gen_random_uuid(), t.op(o), 'Ghi nhầm (giả)') $$;
-- Bất biến: lô không âm; còn thiếu lô thì mọi lô đã hết; kho của đơn đúng số lẽ ra đã xuất; xưởng giao thẳng = đã giao khách; tự kiểm đạt.
create function t.bat_bien() returns text language sql security definer as $$ select coalesce(string_agg(x, '; '), '') from (
    select 'lô âm ' || lot_id as x from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0
    union all select 'thiếu mà còn lô ' || m.sku from (select sku from public.stock_moves where lot_id is null group by sku having sum(qty) < 0) m where exists (select 1 from private.stock_open_lots(m.sku))
    union all select 'đơn lệch' from public.orders o cross join lateral private.stock_order_want(o.id) w where w.want <> coalesce((select -sum(m.qty) from public.stock_moves m where m.order_line_id = w.line_id and m.sku = w.sku), 0)
    union all select 'xưởng giao ' || d.nhan || ', đã giao khách ' || g.giao from (select l.id, l.order_line_id, l.delivery_no, l.sku, sum(m.qty) as nhan from public.stock_lots l join public.stock_moves m on m.lot_id = l.id and m.kind in ('direct_in', 'direct_fix') where l.source = 'direct' group by l.id having sum(m.qty) > 0) d
      cross join lateral (select coalesce(-sum(m.qty), 0) as giao from public.stock_moves m where m.order_line_id = d.order_line_id and m.delivery_no = d.delivery_no and m.sku = d.sku and m.kind in ('sale', 'sale_fix') and not m.tu_kho) g where g.giao <> d.nhan) y $$;
create function t.co(line integer, s text) returns text language plpgsql security definer as $$ declare r text; begin execute 'select ''xưởng '' || trim_scale(xuong) || '', kho '' || trim_scale(kho) from private.stock_source_left($1, $2)' into r using t.l(line), s; return r;
  exception when undefined_function then return 'mã cũ không tính'; end $$;
grant usage, create on schema t to authenticated; grant select on t.results to authenticated; grant execute on all functions in schema t to authenticated;
select t.vai(:O); select t.ncc(i) from generate_series(1, 30) i;

-- 1. Lần xưởng giao thẳng đã có hàng về kho và đã kiểm đếm thì không bỏ được nữa (Codex 4, Antigravity A-1) --------------------------------
select t.sp('M1-X', 10), t.sp('M1-Y', 10); select t.don(1, '{M1-X,M1-Y}', '{2,3}'); select t.gt(1, 1, 1, '{1,2}', 100000);
select t.tra(10, 1, 11, 2); select t.dem('M1-X', 12); select t.huy(12, 1, 'cancel_order', 'before_delivery');
select t.ok('1a. Trước khi bỏ: tồn X 12, Y 13, nợ xưởng 500.000', t.ton('M1-X') = 12 and t.ton('M1-Y') = 13 and t.no(1) = 500000, t.ton('M1-X') || ' ' || t.ton('M1-Y') || ' ' || t.no(1));
select t.chan('1a. Một trong hai lô đã về kho và đã đếm: không bỏ được cả lần ghi', 'HH86_STOCK_DIRECT_COUNTED', 'select t.bo(1)');
select t.ok('1a. Không mất hàng, không mất nợ xưởng', t.ton('M1-X') = 12 and t.ton('M1-Y') = 13 and t.no(1) = 500000, t.ton('M1-X') || ' ' || t.ton('M1-Y') || ' ' || t.no(1));

select t.sp('M1-B', 10); select t.don(2, '{M1-B}', '{5}'); select t.gt(2, 2, 2, '{1}', 100000); select t.huy(20, 2, 'undo_delivery'); select t.dem('M1-B', 10);
select t.don(3, '{M1-B}', '{8}'); select t.giao(3); select t.huy(21, 3, 'undo_delivery');
select t.chan('1b. Đã đếm rồi đơn khác lấy lô đó và đưa về: vẫn không bỏ được', 'HH86_STOCK_DIRECT_COUNTED', 'select t.bo(2)');
select t.ok('1b. Tồn vẫn 10', t.ton('M1-B') = 10, t.ton('M1-B')::text);

select t.sp('M1-C', 10); select t.don(4, '{M1-C}', '{5}'); select t.gt(3, 4, 3, '{1}', 100000); select t.tra(30, 4, 41, 2); select t.dem('M1-C', 10); select t.huy(32, 4, 'cancel_order', 'before_delivery');   -- đơn đã có lần trả thì máy chủ không cho đưa về chưa giao, chỉ hủy được
select t.ok('1c. Hủy vì hàng chưa đi: tồn 13', t.ton('M1-C') = 13, t.ton('M1-C')::text);
select t.chan('1c. Khách trả một phần, đã đếm, rồi mới hủy đơn: không bỏ được', 'HH86_STOCK_DIRECT_COUNTED', 'select t.bo(3)');
select t.ok('1c. Tồn vẫn 13', t.ton('M1-C') = 13, t.ton('M1-C')::text);

select t.sp('M1-D', 10); select t.don(5, '{M1-D}', '{5}'); select t.gt(4, 5, 4, '{1}', 100000); select t.dem('M1-D', 10); select t.tra(40, 5, 51, 2); select t.huy(42, 5, 'cancel_order', 'before_delivery');
select t.runs('1đ. Đếm lúc hàng chưa về kho: vẫn bỏ được', 'select t.bo(4)');
select t.ok('1đ. Tồn về 10, hết nợ xưởng', t.ton('M1-D') = 10 and t.no(4) = 0, t.ton('M1-D') || ' ' || t.no(4));
select t.sp('M1-E', 10); select t.don(6, '{M1-E}', '{5}'); select t.gt(5, 6, 5, '{1}', 100000); select t.dc(61, 'entry_fix', 2, 'M1-E', 500000, 'kho'); select t.tra(50, 6, 61, 5, null);
select t.huy(52, 6, 'cancel_order', 'before_delivery'); select t.runs('1đ. Chưa đếm lần nào: hủy đơn rồi bỏ được', 'select t.bo(5)'); select t.ok('1đ. Tồn 10, hết nợ', t.ton('M1-E') = 10 and t.no(5) = 0, t.ton('M1-E') || ' ' || t.no(5));
select t.ok('1. Bất biến', t.bat_bien() = '', t.bat_bien());

-- 2. Sửa giảm số giao thẳng thì nợ xưởng giảm đúng số đó (Codex 3) ----------------------------------------------------------------------------
-- Dựng: tồn 0; đơn n giao thẳng 5 giá 100.000; khách trả 2 vào kho; đơn n + 1 bán b kg đó; nhập lô 5 giá 80.000 (không chọn xưởng); bỏ dòng hàng về (lần trả vẫn còn, nên khách đang giữ 3).
create function t.ca2(n integer, i integer, s text, b numeric) returns void language plpgsql as $$ begin perform t.sp(s, 0); perform t.don(n, array[s], '{5}'); perform t.gt(100 + n, n, i, '{1}', 100000); perform t.tra(1000 + n * 10, n, n * 10 + 1, 2);
  perform t.don(n + 1, array[s], array[b]); perform t.giao(n + 1); perform public.hh86_kho_nhap_lo(t.op(200 + n), s, 5, 80000); perform t.bo_ve(1001 + n * 10); end $$;
create function t.xem(s text, i integer) returns text language sql as $$ select 'tồn ' || trim_scale(t.ton(s)) || ', nợ ' || t.no(i) $$;
create function t.xk(name text, s text, i integer, can text) returns void language sql as $$ select t.ok(name, t.xem(s, i) = can and t.bat_bien() = '', t.xem(s, i) || ' ' || t.bat_bien()) $$;
select t.ca2(10, 5, 'M2-A', 2); select t.xk('2a. Trước khi sửa', 'M2-A', 5, 'tồn 3, nợ 500000');
select t.dc(101, 'entry_fix', -1); select t.xk('2a. Hàng hoàn đã bán hết, giảm 1', 'M2-A', 5, 'tồn 3, nợ 400000');
select t.dc(101, 'entry_fix', -2); select t.xk('2a. Giảm thêm 2 (hết phần khách giữ)', 'M2-A', 5, 'tồn 3, nợ 200000');
select t.dc(101, 'entry_fix', 1.5, null, null, 'xuong'); select t.xk('2a. Rồi tăng 1,5', 'M2-A', 5, 'tồn 3, nợ 350000');
select t.dc(101, 'entry_fix', -0.5); select t.xk('2a. Lại giảm 0,5', 'M2-A', 5, 'tồn 3, nợ 300000');
select t.ca2(12, 6, 'M2-B', 1); select t.xk('2b. Hàng hoàn bán một phần: trước khi sửa', 'M2-B', 6, 'tồn 4, nợ 500000');
select t.dc(121, 'short', -2); select t.xk('2b. Giao thiếu 2', 'M2-B', 6, 'tồn 4, nợ 300000');
select t.dc(121, 'entry_fix', -1); select t.xk('2b. Giảm hết', 'M2-B', 6, 'tồn 4, nợ 200000');
select t.sp('M2-N', 4); select t.ca2(14, 7, 'M2-C', 2); insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(141), 'wrong_item', null, null, -3, 'Giả', 'approved'), (t.l(141), 'wrong_item', 'M2-N', 500000, 3, 'Giả', 'approved');
select t.xk('2c. Giao nhầm 3 sang sản phẩm khác: hàng kia chờ giá', 'M2-C', 7, 'tồn 3, nợ 200000'); select t.ok('2c. Sản phẩm kia không đụng tồn', t.ton('M2-N') = 4, t.ton('M2-N')::text);
select t.dc(141, 'entry_fix', -1, 'M2-N', 500000); select t.xk('2c. Bớt phần giao nhầm', 'M2-C', 7, 'tồn 3, nợ 200000');
select t.huy(290, 14, 'cancel_order', 'before_delivery'); select t.xk('2c. Hủy đơn vì hàng chưa đi: hàng về kho, nợ xưởng giữ nguyên', 'M2-C', 7, 'tồn 5, nợ 200000');
select t.ca2(16, 8, 'M2-D', 2); select t.dem('M2-D', 2); select t.dc(161, 'entry_fix', -1); select t.xk('2d. Đếm kho xen giữa, rồi giảm 1', 'M2-D', 8, 'tồn 2, nợ 400000');
select t.dem('M2-D', 0); select t.dc(161, 'entry_fix', -2); select t.xk('2d. Đếm hết hàng, giảm thêm 2', 'M2-D', 8, 'tồn 0, nợ 200000');
select t.ca2(18, 9, 'M2-E', 2); select t.dc(181, 'entry_fix', 2, null, null, 'kho'); select t.dc(181, 'entry_fix', -2, null, null, 'xuong'); select t.xk('2đ. Dòng có cả phần lấy từ kho: giảm phần xưởng', 'M2-E', 9, 'tồn 1, nợ 300000');
select t.dc(181, 'entry_fix', -2, null, null, 'kho'); select t.xk('2đ. Giảm phần kho: không đụng nợ xưởng', 'M2-E', 9, 'tồn 3, nợ 300000');

-- Lô xưởng không còn đủ vì hàng của nó đã bán cho đơn khác: chuyển phần đơn khác sang lô khác, nợ vẫn giảm đúng.
select t.ca2(20, 10, 'M2-F', 2); select t.dc(201, 'entry_fix', 1.5, null, null, 'xuong'); insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.op(1290), t.d(20), t.l(201), t.op(1200), 2, 'resell');
select t.don(22, '{M2-F}', '{5}'); select t.giao(22); select t.xk('2e. Đơn khác bán hết kho', 'M2-F', 10, 'tồn 0, nợ 650000');
select t.dc(201, 'entry_fix', -4.5); select t.xk('2e. Giảm hết 4,5', 'M2-F', 10, 'tồn 0, nợ 200000');
-- Hàng của lô xưởng đã chuyển loại thì không lấy lại được: từ chối cả lần sửa, không để nợ lệch.
select t.sp('M2-G', 0), t.sp('M2-H', 0); select t.don(24, '{M2-G}', '{5}'); select t.gt(124, 24, 11, '{1}', 100000); select t.tra(1240, 24, 241, 2); select public.hh86_kho_chuyen_loai(t.op(300), 'M2-G', 'M2-H', 2);
select public.hh86_kho_nhap_lo(t.op(301), 'M2-G', 5, 80000); select t.bo_ve(1241); select t.dc(241, 'entry_fix', 1.5, null, null, 'xuong');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.op(1390), t.d(24), t.l(241), t.op(1240), 2, 'resell'); select public.hh86_kho_chuyen_loai(t.op(302), 'M2-G', 'M2-H', t.ton('M2-G'));
select t.xk('2e. Chuyển loại hết', 'M2-G', 11, 'tồn 0, nợ 650000');
select t.chan('2e. Lô xưởng đã chuyển loại: từ chối, không để nợ lệch', 'HH86_STOCK_LOT_USED', $$select t.dc(241, 'entry_fix', -4.5)$$); select t.xk('2e. Không đổi gì', 'M2-G', 11, 'tồn 0, nợ 650000');
select t.runs('2e. Bớt 3: được', $$select t.dc(241, 'entry_fix', -3)$$); select t.xk('2e. Phần còn lấy lại được thì vẫn sửa được', 'M2-G', 11, 'tồn 0, nợ 350000');

-- 4. Khách còn giữ bao nhiêu của phần xưởng giao, bao nhiêu lấy từ kho: máy chủ tính, đã trừ hàng khách trả (Codex 1) ------------------------------
create function t.con(n integer) returns text language plpgsql as $$ declare r jsonb; begin select coalesce(jsonb_agg(to_jsonb(x) -> 'con'), '[]') into r from public.hh86_kho_dong_xuong(t.d(n)) x; return regexp_replace(r::text, '(\.\d*?)0+(?=\D)', '\1', 'g'); end $$;
select t.sp('M4-A', 10); select t.don(30, '{M4-A}', '{1}'); select t.gt(130, 30, 12, '{1}', 80000); select t.dc(301, 'entry_fix', 1, null, null, 'kho'); select t.tra(1400, 30, 301, 2); select t.dc(301, 'entry_fix', 1, null, null, 'xuong');
select t.ok('4a. Khách trả hết 2, rồi thêm 1 của xưởng: còn giữ 1 của xưởng, 0 của kho', t.co(301, 'M4-A') = 'xưởng 1, kho 0', t.co(301, 'M4-A'));
select t.ok('4a. App hỏi máy chủ thì được đúng số đó', t.con(30) like '%"xuong": 1%' and t.con(30) like '%"kho": 0%', t.con(30));
select t.dc(301, 'entry_fix', 1, null, null, 'xuong'); select t.xk('4a. Sửa 1 thành 2: thêm của xưởng', 'M4-A', 12, 'tồn 11, nợ 240000');
select t.chan('4a. Bớt phần kho khi khách không còn giữ phần kho nào: từ chối', 'HH86_STOCK_SOURCE_QTY', $$select t.dc(301, 'entry_fix', -1, null, null, 'kho')$$);
-- Trả một phần: trừ phần xưởng trước. Hàng về ghi muộn, về sau cả lần thêm khác: kho vẫn chia đúng như lần trả.
select t.sp('M4-B', 10); select t.don(31, '{M4-B}', '{2}'); select t.gt(131, 31, 13, '{1}', 80000); select t.dc(311, 'entry_fix', 3, null, null, 'kho'); select t.tra(1410, 31, 311, 3, null); select t.dc(311, 'entry_fix', 2, null, null, 'xuong');
select t.ok('4b. Trả 3 (2 của xưởng, 1 của kho), rồi xưởng giao thêm 2', t.co(311, 'M4-B') = 'xưởng 2, kho 2', t.co(311, 'M4-B'));
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.op(1411), t.d(31), t.l(311), t.op(1410), 3, 'resell');
select t.ok('4b. Hàng về ghi muộn: sổ kho chia 2 của xưởng, 1 của kho', (select sum(qty) filter (where tu_kho) = 1 and sum(qty) filter (where not tu_kho) = 2 from public.stock_moves where source_id = t.op(1411)), (select string_agg(tu_kho || ' ' || qty, ', ') from public.stock_moves where source_id = t.op(1411)));
select t.runs('4b. Bớt 2 phần kho: được', $$select t.dc(311, 'entry_fix', -2, null, null, 'kho')$$); select t.xk('4b. Bớt hết phần kho: không đụng nợ xưởng', 'M4-B', 13, 'tồn 12, nợ 320000'); select t.runs('4b. Bớt 2 phần xưởng: được', $$select t.dc(311, 'entry_fix', -2, null, null, 'xuong')$$); select t.xk('4b. Bớt hết phần xưởng', 'M4-B', 13, 'tồn 12, nợ 160000');
select t.ok('4b. Khách không còn giữ gì', t.co(311, 'M4-B') = 'xưởng 0, kho 0', t.co(311, 'M4-B'));

-- 5. Đơn có hàng xưởng giao thẳng: vừa đổi giá vừa tăng số mà không nói nguồn thì từ chối (Antigravity A-2) ----------------------------------------
create function t.doi(line integer, s text, bot numeric, them numeric, g bigint, ng text default null, i integer default null) returns void language sql as $$
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (coalesce(t.op(i), gen_random_uuid()), t.l(line), 'entry_fix', s, 500000, -bot, 'Giả', 'pending', ng),
    (coalesce(t.op(i + 1), gen_random_uuid()), t.l(line), 'entry_fix', s, g, them, 'Giả', 'pending', ng) $$;
select t.sp('M5-A', 0); select t.don(40, '{M5-A}', '{5}'); select t.gt(140, 40, 14, '{1}', 200000);
select t.vai(:A); select t.chan('5. Bán hàng xin đổi giá và tăng 5 thành 7, không nói nguồn: từ chối', 'HH86_STOCK_SOURCE', $$select t.doi(401, 'M5-A', 5, 7, 480000)$$);
select t.runs('5. Bán hàng xin chỉ đổi giá: được', $$select t.doi(401, 'M5-A', 5, 5, 480000, null, 1500)$$); select t.vai(:O);
select t.runs('5. Chủ duyệt', $$update public.order_adjustments set status = 'approved' where id in (t.op(1500), t.op(1501))$$); select t.xk('5. Nợ xưởng không đổi', 'M5-A', 14, 'tồn 0, nợ 1000000');
select t.runs('5. Chủ vừa đổi giá vừa tăng, có nói nguồn: được', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values (t.l(401), 'entry_fix', 'M5-A', 480000, -5, 'Giả', 'approved', 'xuong'), (t.l(401), 'entry_fix', 'M5-A', 470000, 7, 'Giả', 'approved', 'xuong')$$);
select t.xk('5. Nợ xưởng tăng đúng 2', 'M5-A', 14, 'tồn 0, nợ 1400000');
select t.runs('5. Vừa đổi giá vừa giảm, không nói nguồn: như cũ', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(401), 'entry_fix', 'M5-A', 470000, -7, 'Giả', 'approved'), (t.l(401), 'entry_fix', 'M5-A', 460000, 6, 'Giả', 'approved')$$);
select t.xk('5. Nợ xưởng giảm đúng 1', 'M5-A', 14, 'tồn 0, nợ 1200000');

-- 10. Gửi lại cùng mã mà đổi nguồn: là nội dung khác (Antigravity A-4) ------------------------------------------------------------------------------
select t.sp('M10-A', 5); select t.don(41, '{M10-A}', '{1}'); select t.gt(141, 41, 15, '{1}', 200000);
create function t.gui(ng text, q numeric default 1) returns void language sql as $$ insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon, req_id, base_qty, base_goods) values (t.l(411), 'entry_fix', 'M10-A', 500000, q, 'Giả', 'approved', ng, t.op(1600), 1, 500000) $$;
select t.runs('10. Thêm 1 từ kho', $$select t.gui('kho')$$); select t.chan('10. Gửi lại y hệt: báo đã ghi', 'HH86_REQ_ID_DONE', $$select set_config('hh86.adj_req', '', true); select t.gui('kho')$$);
select t.chan('10. Cùng mã, đổi thành xưởng giao: báo khác nội dung', 'HH86_REQ_ID_CONFLICT', $$select set_config('hh86.adj_req', '', true); select t.gui('xuong')$$);
select t.chan('10. Cùng mã, bỏ trống nguồn: báo khác nội dung', 'HH86_REQ_ID_CONFLICT', $$select set_config('hh86.adj_req', '', true); select t.gui(null)$$); select t.xk('10. Chỉ ghi một lần, từ kho', 'M10-A', 15, 'tồn 4, nợ 200000');

-- 9. Nút Bỏ hiện đúng lúc bỏ được: nút và hàm bỏ dùng chung một điều kiện (Codex 8, Antigravity A-3) ------------------------------------------------
create function t.nut(s text, o integer) returns boolean language sql as $$ select (m ->> 'bo_duoc')::boolean from json_array_elements(public.hh86_kho_mo(s, 1000) -> 'bien_dong') m where m ->> 'op' = t.op(o)::text $$;
-- Bỏ thử từng lần ghi của mọi sản phẩm rồi hoàn lại: nút nói sao thì hàm bỏ phải làm vậy.
create function t.nut_khop() returns text language plpgsql as $$ declare s text; m json; r text := ''; loi text; n integer := 0; begin
  for s in select sku from public.hh86_kho_ton() loop for m in select x from json_array_elements(public.hh86_kho_mo(s, 1000) -> 'bien_dong') x loop
    begin perform public.hh86_kho_bo(gen_random_uuid(), (m ->> 'op')::uuid, 'Thử'); raise exception 'được'; exception when others then loi := sqlerrm; end; n := n + 1;
    if (loi = 'được') <> (m ->> 'bo_duoc')::boolean then r := r || s || ' ' || (m ->> 'kind') || ': nút ' || (m ->> 'bo_duoc') || ', bỏ ' || loi || '; '; end if; end loop; end loop;
  return case when n < 50 then 'mới thử ' || n || ' lần ghi; ' else '' end || r; end $$;
select t.sp('M9-A', 0), t.sp('M9-B', 0);
select public.hh86_kho_nhap_lo(t.op(1700), 'M9-A', 10, 90000, null, null, null, t.nid(16)); select t.ok('9. Lô vừa nhập: có nút Bỏ', t.nut('M9-A', 1700));
select public.hh86_kho_tra_xuong(t.op(1701), (select id from public.stock_lots where sku = 'M9-A' limit 1), 2, 'Giả'); select t.ok('9. Lô đã trả xưởng một phần: lô không có nút, lần trả có nút', not t.nut('M9-A', 1700) and t.nut('M9-A', 1701));
select t.chan('9. … máy chủ cũng từ chối', 'HH86_STOCK_LOT_USED', 'select t.bo(1700)'); select t.bo(1701); select t.ok('9. Bỏ lần trả rồi: lô lại có nút, lần trả hết nút', t.nut('M9-A', 1700) and not t.nut('M9-A', 1701));
select public.hh86_kho_chuyen_loai(t.op(1702), 'M9-A', 'M9-B', 3); select t.ok('9. Lô đã chuyển loại một phần: lô không có nút, lần chuyển có nút ở cả hai loại', not t.nut('M9-A', 1700) and t.nut('M9-A', 1702) and t.nut('M9-B', 1702));
select public.hh86_kho_tra_xuong(t.op(1705), (select l.id from public.stock_lots l where l.sku = 'M9-A' limit 1), 7, 'Giả'); select public.hh86_kho_vay(t.op(1703), 'M9-A', 5, 'Bạn giả', 90000); select t.ok('9. Vay chưa trả: có nút', t.nut('M9-A', 1703));
select public.hh86_kho_tra_vay(t.op(1704), (select id from public.stock_lots where sku = 'M9-A' and source = 'borrow' limit 1), 2); select t.ok('9. Vay đã trả một phần: không có nút, lần trả vay có nút', not t.nut('M9-A', 1703) and t.nut('M9-A', 1704));
select t.sp('M9-C', 0); select public.hh86_kho_nhap_lo(t.op(1710), 'M9-C', 4, 90000); select public.hh86_kho_xuat_khac(t.op(1711), 'gift', 'M9-C', 3, 'Giả'); select t.ok('9. Lô đã xuất biếu một phần: phần đó chuyển thành nợ lô được, nên vẫn bỏ được', t.nut('M9-C', 1710));
select t.ok('9. Thử bỏ mọi lần ghi của cả bài: nút và máy chủ khớp nhau', t.nut_khop() = '', t.nut_khop());

-- 6. Giao thẳng: đơn đã khác số app đang hiện thì từ chối (Codex 2) ------------------------------------------------------------------------------------
create table t.nho (k text primary key, v jsonb); grant all on t.nho to authenticated;
select t.sp('M6-A', 10); select t.don(50, '{M6-A}', '{5}'); insert into t.nho select 'a', t.thay(50); update public.order_lines set qty_ordered = 8 where id = t.l(501);
select t.chan('6. App hiện 5, đơn đã thành 8: từ chối', 'HH86_STOCK_ORDER_CHANGED', $$select t.gt(150, 50, 17, '{1}', 80000, (select v from t.nho where k = 'a'))$$);
select t.ok('6. Đơn chưa giao, chưa nợ xưởng, tồn không đổi', (select status from public.orders where id = t.d(50)) = 'confirmed' and t.no(17) = 0 and t.ton('M6-A') = 10, t.no(17)::text);
create function t.lech(n integer, name text, stmt text) returns void language plpgsql as $$ declare x jsonb; begin perform t.don(n, '{M6-A,M6-A}', '{2,3}'); x := t.thay(n); execute stmt; perform t.chan(name, 'HH86_STOCK_ORDER_CHANGED', format('select t.gt(%s, %s, 17, ''{1}'', 80000, %L)', 100 + n, n, x)); end $$;
select t.lech(51, '6. Máy khác đổi giá bán', $$update public.order_lines set unit_price = 510000 where id = t.l(511)$$); select t.lech(52, '6. Máy khác bỏ một dòng', $$update public.order_lines set removed_at = now() where id = t.l(522)$$);
select t.lech(53, '6. Máy khác thêm một dòng', $$insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (t.d(53), 'M6-A', 1, 500000, 'manual')$$);
select t.lech(54, '6. Chuyển số giữa hai dòng, tổng tiền vẫn thế', $$update public.order_lines set qty_ordered = 3 where id = t.l(541); update public.order_lines set qty_ordered = 2 where id = t.l(542)$$); select t.lech(55, '6. Giảm giá cả đơn', $$update public.orders set discount_total = 100000 where id = t.d(55)$$);
select t.don(56, '{M6-A}', '{2}'); select t.chan('6. Không gửi số đang hiện: từ chối', 'HH86_STOCK_ORDER_CHANGED', $$select t.gt(156, 56, 17, '{1}', 80000, '{}')$$);
select t.don(57, '{M6-A}', '{2}'); select t.runs('6. Đúng số đang hiện: giao được', $$select t.gt(157, 57, 17, '{1}', 80000)$$); select t.ok('6. Gửi lại cùng mã: báo đã ghi, không ghi thêm', (t.gt(157, 57, 17, '{1}', 80000) ->> 'repeat')::boolean and t.no(17) = 160000, t.no(17)::text);

-- 7. Chuyển vay thành mua: số còn vay đã khác số app đang hiện thì từ chối (Codex 5) ----------------------------------------------------------------------
create function t.mua(o integer, lo uuid, i integer, g bigint, con numeric) returns json language plpgsql as $$ declare r json; begin
  if to_regprocedure('public.hh86_kho_chuyen_mua(uuid,uuid,uuid,bigint,text)') is not null then execute 'select public.hh86_kho_chuyen_mua($1, $2, $3, $4)' into r using t.op(o), lo, t.nid(i), g;
  else execute 'select public.hh86_kho_chuyen_mua($1, $2, $3, $4, $5)' into r using t.op(o), lo, t.nid(i), g, con; end if; return r; end $$;
create function t.lv(s text) returns uuid language sql as $$ select id from public.stock_lots where sku = s and source = 'borrow' limit 1 $$;
select t.sp('M7-A', 0); select public.hh86_kho_vay(t.op(1800), 'M7-A', 5, 'Bạn giả'); select public.hh86_kho_tra_vay(t.op(1801), t.lv('M7-A'), 2); select t.bo(1801);
select t.chan('7. App hiện còn vay 3, máy khác bỏ lần trả nên thật ra là 5: từ chối', 'HH86_STOCK_BORROW_CHANGED', $$select t.mua(1802, t.lv('M7-A'), 18, 100000, 3)$$); select t.xk('7. Chưa ghi gì', 'M7-A', 18, 'tồn 5, nợ 0');
select t.chan('7. Không gửi số đang hiện: từ chối', 'HH86_STOCK_BORROW_CHANGED', $$select t.mua(1802, t.lv('M7-A'), 18, 100000, null)$$);
select t.runs('7. Đúng số: ghi được', $$select t.mua(1803, t.lv('M7-A'), 18, 100000, 5)$$); select t.xk('7. Nợ xưởng 5 × 100.000', 'M7-A', 18, 'tồn 5, nợ 500000');

-- 8. Ghi kho giống hệt trong 30 phút: máy chủ báo nghi trùng, trừ khi đã bấm Vẫn ghi (Codex 6) ------------------------------------------------------------
select t.sp('M8-A', 20), t.sp('M8-B', 0); select public.hh86_kho_vay(t.op(1900), 'M8-A', 9, 'Bạn giả'); select public.hh86_kho_nhap_lo(t.op(1901), 'M8-A', 9, 70000);
create function t.lm(o integer) returns uuid language sql as $$ select lot_id from public.stock_moves where op_id = t.op(o) and lot_id is not null order by id limit 1 $$;
-- Mỗi loại: ghi lần 1; ghi lại y hệt với ghi chú khác; Vẫn ghi; gửi lại cùng mã; bỏ cả hai rồi ghi lại. p: phần đầu lệnh, có chỗ trống cho mã và ghi chú.
create function t.trung(o integer, name text, p text) returns void language plpgsql as $$ declare n bigint; begin
  execute format(p, t.op(o), 'Giả'); n := (select count(distinct op_id) from public.stock_moves);
  perform t.chan('8. ' || name || ': ghi lại y hệt, ghi chú khác: hỏi lại', 'HH86_NGHI_TRUNG', format(p, t.op(o + 1), 'Khác'));
  perform t.ok('8. ' || name || ': chưa ghi thêm', (select count(distinct op_id) from public.stock_moves) = n);
  perform t.runs('8. ' || name || ': Vẫn ghi', replace(format(p, t.op(o + 1), 'Khác'), ')', ', p_dup_ok => true)')); perform t.runs('8. ' || name || ': gửi lại cùng mã, không kèm Vẫn ghi: báo đã ghi', format(p, t.op(o + 1), 'Khác'));
  perform t.ok('8. ' || name || ': đúng một lần thêm', (select count(distinct op_id) from public.stock_moves) = n + 1); perform t.bo(o), t.bo(o + 1);
  perform t.runs('8. ' || name || ': các lần trước đã bị bỏ: không hỏi', format(p, t.op(o + 2), 'Giả')); perform t.bo(o + 2); end $$;
select t.trung(1910, 'nhập lô', 'select public.hh86_kho_nhap_lo(%L, ''M8-A'', 2, 80000, p_note => %L)'); select t.trung(1920, 'vay', 'select public.hh86_kho_vay(%L, ''M8-A'', 2, ''Bạn giả'', p_note => %L)');
select t.trung(1930, 'trả vay', format('select public.hh86_kho_tra_vay(%%L, %L, 2, %%L)', t.lm(1900))); select t.trung(1940, 'trả xưởng', format('select public.hh86_kho_tra_xuong(%%L, %L, 2, %%L)', t.lm(1901)));
select t.trung(1950, 'xuất khác', 'select public.hh86_kho_xuat_khac(%L, ''gift'', ''M8-A'', 2, %L)'); select t.trung(1960, 'chuyển loại', 'select public.hh86_kho_chuyen_loai(%L, ''M8-A'', ''M8-B'', 2, %L)');
select public.hh86_kho_xuat_khac(t.op(1970), 'gift', 'M8-A', 1.5, 'Giả'); select t.runs('8. Khác số lượng, khác loại: không hỏi', $$select public.hh86_kho_xuat_khac(t.op(1971), 'gift', 'M8-A', 1, 'Giả'), public.hh86_kho_xuat_khac(t.op(1972), 'sample', 'M8-A', 1.5, 'Giả')$$);
select t.chan('8. 1,5 và 1,500 là một', 'HH86_NGHI_TRUNG', $$select public.hh86_kho_xuat_khac(t.op(1973), 'gift', 'M8-A', 1.500, 'Giả')$$);
select t.chan('8. Cùng mã mà đổi ghi chú: báo khác nội dung như cũ', 'HH86_REQUEST_CONFLICT', $$select public.hh86_kho_xuat_khac(t.op(1970), 'gift', 'M8-A', 1.5, 'Khác')$$);
select t.vai(null); alter table public.stock_moves disable trigger user; update public.stock_moves set created_at = created_at - interval '31 minutes' where op_id = t.op(1970); alter table public.stock_moves enable trigger user; select t.vai(:O);
select t.runs('8. Đã quá 30 phút: không hỏi', $$select public.hh86_kho_xuat_khac(t.op(1973), 'gift', 'M8-A', 1.5, 'Giả')$$);
select t.ok('8. Mỗi hàm chỉ có một bản, chỉ người đã đăng nhập gọi được', (select count(*) = count(distinct proname) and bool_and(has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) from pg_proc where proname like 'hh86\_kho\_%'));

-- 12. Giao thẳng đã sửa bớt hết về 0 rồi hủy đơn: không còn gì để bỏ (phiên soát 5b167f7 mục 2, chủ DUYỆT 26/12/2026) ------------------------------------
create function t.rong(o integer, n integer, i integer, ck text) returns void language plpgsql as $$ declare s text := 'M12-' || n; ten text := '12. Sửa hết về 0, hủy đơn (' || ck || ')'; c bigint; no0 bigint; begin
  perform t.sp(s, 4); perform t.don(n, array[s], '{2}'); perform t.gt(o, n, i, '{1}', 80000); perform t.dc(n * 10 + 1, 'entry_fix', -2, null, null, 'xuong');
  perform t.ok(ten || ': đơn còn Đã giao thì chưa có nút', not t.nut(s, o)); perform t.huy(o + 1, n, 'cancel_order', ck); c := (select count(*) from public.stock_moves); no0 := t.no(i);
  perform t.ok(ten || ': không có nút Bỏ', not t.nut(s, o)); perform t.chan(ten || ': máy chủ từ chối, câu riêng', 'HH86_STOCK_NOTHING_LEFT', format('select t.bo(%s)', o)); perform t.chan(ten || ': bấm lần hai cũng thế', 'HH86_STOCK_NOTHING_LEFT', format('select t.bo(%s)', o));
  perform t.ok(ten || ': không ghi gì, nợ xưởng 0, tồn 4', (select count(*) from public.stock_moves) = c and t.no(i) = no0 and no0 = 0 and t.ton(s) = 4, t.no(i) || ', tồn ' || t.ton(s)); end $$;
select t.rong(2200, 60, 20, 'before_delivery'); select t.rong(2210, 61, 21, 'failed_delivery');
-- Đã đếm kho sau đó: lý do vẫn là không còn gì để bỏ.
select t.dem('M12-60', 4); select t.chan('12. Đã đếm kho sau đó: vẫn đúng câu đó', 'HH86_STOCK_NOTHING_LEFT', 'select t.bo(2200)');
-- Sửa về 0 rồi thêm lại 1 kg: còn 1 kg để bỏ, bỏ đúng một lần.
select t.sp('M12-A', 4); select t.don(62, '{M12-A}', '{2}'); select t.gt(2220, 62, 22, '{1}', 80000); select t.dc(621, 'entry_fix', -2, null, null, 'xuong'); select t.dc(621, 'entry_fix', 1, null, null, 'xuong'); select t.huy(2221, 62, 'cancel_order', 'before_delivery');
select t.ok('12. Về 0 rồi thêm lại 1 kg: có nút', t.nut('M12-A', 2220)); select t.runs('12. … bỏ được', 'select t.bo(2220)'); select t.ok('12. … nợ xưởng 0, tồn 4, hết nút', t.no(22) = 0 and t.ton('M12-A') = 4 and not t.nut('M12-A', 2220), t.no(22) || ', tồn ' || t.ton('M12-A'));
select t.chan('12. … bỏ lần hai: đã được bỏ rồi', 'HH86_STOCK_VOIDED', 'select t.bo(2220)');
-- Một lần giao hai dòng, một dòng về 0: phần còn lại vẫn bỏ được.
select t.sp('M12-B', 4); select t.sp('M12-C', 4); select t.don(63, '{M12-B,M12-C}', '{2,3}'); select t.gt(2230, 63, 23, '{1,2}', 80000); select t.dc(631, 'entry_fix', -2, null, null, 'xuong'); select t.huy(2231, 63, 'cancel_order', 'before_delivery');
select t.ok('12. Hai dòng, một dòng về 0: có nút, nợ 240.000', t.nut('M12-C', 2230) and t.no(23) = 240000, t.no(23)::text); select t.runs('12. … bỏ được', 'select t.bo(2230)'); select t.ok('12. … nợ xưởng 0, tồn 4 và 4, hết nút', t.no(23) = 0 and t.ton('M12-B') = 4 and t.ton('M12-C') = 4 and not t.nut('M12-C', 2230) and not t.nut('M12-B', 2230), t.no(23)::text);
select t.ok('12. Thử bỏ mọi lần ghi của cả bài: nút và máy chủ khớp nhau', t.nut_khop() = '', t.nut_khop()); select t.ok('12. Bất biến kho, đơn, tự kiểm', t.bat_bien() = '', t.bat_bien());

-- Kết quả -----------------------------------------------------------------------------------
select t.vai(null);
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
