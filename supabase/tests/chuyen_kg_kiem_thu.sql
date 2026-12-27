-- HH86 Food — Chuyển kg giữa hai dòng cùng giá không theo thứ tự bản ghi (lỗi 1 Codex nêu khi soát 9cd7d82..14db74e, chủ DUYỆT sửa 27/12/2026). Trên mã cũ (ebf0bc0): 40/53. Chạy khoảng 3 phút.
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
create function t.thay(n integer) returns jsonb language sql security definer as $$ select jsonb_build_object('total', o.grand_total, 'lines', (select jsonb_agg(jsonb_build_object('line_id', l.id, 'sku', l.sku, 'qty', l.qty_ordered, 'price', l.unit_price)) from public.order_lines l where l.order_id = o.id and l.removed_at is null)) from public.orders o where o.id = t.d(n) $$;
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

-- ==== Lỗi 1: chuyển kg giữa hai dòng cùng giá, không phụ thuộc thứ tự bản ghi =======================================
-- Mỗi lần gửi trong bộ thử là một lần riêng: lùi giờ ghi của các lần trước (máy chủ lấy giờ theo giao dịch).
select t.vai(null);
create sequence t.lan;
create function t.tach() returns void language plpgsql security definer as $$ declare k bigint := nextval('t.lan'); r record; begin
  perform set_config('hh86.adj_req', '', true);   -- lần gửi mới là giao dịch mới
  set local session_replication_role = replica;
  for r in update public.order_adjustments set created_at = now() - interval '10 days' + k * interval '1 second' where created_at = now() returning id::text id, to_jsonb(created_at) c loop
    -- nhật ký giả lập theo cùng giờ, để tự kiểm so được
    update public.audit_log h set new_data = h.new_data || jsonb_build_object('created_at', r.c), old_data = h.old_data || jsonb_build_object('created_at', r.c) where h.table_name = 'order_adjustments' and h.row_key = r.id;
  end loop;
  set local session_replication_role = origin; end $$;
-- Tiền hàng, thu thêm, nợ, phiếu của đơn, đọc từ bảng gốc.
create function t.so(n integer) returns text language sql security definer as $$ select b.goods_due || ' ' || b.surcharge_due || ' ' || b.total_outstanding || ' ' || (public.hh86_phieu(t.d(n)) ->> 'total') || ' ' || (public.hh86_phieu(t.d(n)) ->> 'lines_match')
  from public.receivable_balances b where b.order_id = t.d(n) and b.source_kind = 'order' and b.voided_at is null $$;
create function t.kg(n integer) returns numeric language sql security definer as $$ select sum(l.qty_ordered + coalesce((select sum(a.qty_change) from public.order_adjustments a where a.order_line_id = l.id and a.status = 'approved'), 0)) from public.order_lines l where l.order_id = t.d(n) $$;
-- x: [[dòng, số, nguồn, mã bản ghi]], gửi đúng thứ tự trong MỘT câu INSERT, cùng req_id, có số gốc của từng dòng.
create function t.gui(s text, x jsonb, st text default 'approved', rq uuid default gen_random_uuid(), p bigint default 500000) returns void language plpgsql as $$ begin perform t.tach();
  insert into public.order_adjustments (id, req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon, base_qty, base_goods)
    select coalesce((e ->> 3)::uuid, gen_random_uuid()), rq, t.l((e ->> 0)::int), 'entry_fix', s, p, (e ->> 1)::numeric, 'Lý do giả', st, e ->> 2, g.q, g.v
      from jsonb_array_elements(x) with ordinality y(e, i) cross join lateral t.goc((e ->> 0)::int) g order by i; end $$;
create function t.goc(line integer, out q numeric, out v bigint) language sql stable security definer as $$ select l.qty_ordered + coalesce(sum(a.qty_change), 0), l.line_amount + coalesce(sum(a.goods_change), 0)::bigint
  from public.order_lines l left join public.order_adjustments a on a.order_line_id = l.id and a.status in ('approved', 'pending') where l.id = t.l(line) group by l.id $$;
create function t.duyet(n integer) returns void language sql as $$ update public.order_adjustments a set status = 'approved' from public.order_lines l where l.id = a.order_line_id and l.order_id = t.d(n) and a.status = 'pending' $$;
create function t.a(n integer) returns uuid language sql immutable as $$ select ('90000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on all functions in schema t to authenticated; grant usage on sequence t.lan to authenticated;
-- Đơn n của Codex: A 4 kg xưởng i giá mua 80.000, B 4 kg xưởng i + 1 giá mua 90.000, thu thêm 4,5%, đổi giá A giảm 100.000.
create function t.codex(n integer, i integer, kh uuid default '10000000-0000-0000-0000-000000000001') returns void language plpgsql as $$ begin
  insert into public.orders (id, customer_id, status, delivery_on, surcharge_bp) values (t.d(n), kh, 'confirmed', private.vn_today(), 450);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + 1), t.d(n), 'L1-X', 4, 500000, 'manual'), (t.l(n * 10 + 2), t.d(n), 'L1-X', 4, 500000, 'manual');
  perform public.hh86_kho_giao_thang(t.op(n), t.d(n), jsonb_build_array(jsonb_build_object('line_id', t.l(n * 10 + 1), 'cost', 80000, 'supplier_id', t.nid(i)), jsonb_build_object('line_id', t.l(n * 10 + 2), 'cost', 90000, 'supplier_id', t.nid(i + 1))), t.thay(n));
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (t.l(n * 10 + 1), 'price_change', -100000, 'Giảm giá giả', 'approved'); end $$;
select t.vai(:O); select t.sp('L1-X', 7);
do $$ declare c record; k int := 0; n int; u int; begin
  for c in select * from (values ('1A bớt B rồi thêm A', '[[2,-1],[1,1]]', 400000, 270000), ('1B thêm A rồi bớt B', '[[1,1],[2,-1]]', 400000, 270000),
                                 ('1C bớt A rồi thêm B', '[[1,-1],[2,1]]', 240000, 450000), ('1D thêm B rồi bớt A', '[[2,1],[1,-1]]', 240000, 450000)) x(ten, r, na, nb),
                    (values ('duyệt ngay', 'approved'), ('chờ duyệt rồi duyệt', 'pending')) s(cach, st), (values ('mã xuôi', 1), ('mã ngược', -1)) m(ma, chieu) loop
    k := k + 1; n := 100 + k; u := 100 + 2 * k; perform t.ncc(u), t.ncc(u + 1); perform t.codex(n, u);
    perform t.gui('L1-X', (select jsonb_agg(jsonb_build_array(n * 10 + (e ->> 0)::int, e -> 1, 'xuong', t.a(n * 10 + 5 + c.chieu * i::int)) order by i) from jsonb_array_elements(c.r::jsonb) with ordinality y(e, i)), c.st);
    if c.st = 'pending' then perform t.duyet(n); end if;
    perform t.ok(format('%s, %s, %s: tiền hàng, thu thêm, nợ, phiếu', c.ten, c.cach, c.ma), t.so(n) = '3900000 175500 4075500 4075500 true', t.so(n));
    perform t.ok(format('%s, %s, %s: 8 kg, nợ hai xưởng, tồn kho không đổi', c.ten, c.cach, c.ma), t.kg(n) = 8 and t.no(u) = c.na and t.no(u + 1) = c.nb and t.ton('L1-X') = 7, concat_ws(' ', t.kg(n), t.no(u), t.no(u + 1), t.ton('L1-X')));
  end loop; end $$;

-- Có phần lấy từ kho; gửi lại cùng mã; chốt số gốc; chốt nguồn; chuyển hết về 0 rồi chuyển lại.
select t.ncc(200), t.ncc(201); select t.codex(150, 200); select t.gui('L1-X', '[[1501,1,"kho"]]');
select t.gui('L1-X', '[[1502,0.5,"kho"],[1501,-0.5,"kho"]]');
select t.ok('1. Chuyển phần lấy từ kho: tiền không đổi, kho vẫn trừ 1 kg, nợ xưởng không đổi', t.so(150) = (select (4375000)::text || ' 196875 4571875 4571875 true') and t.ton('L1-X') = 6 and t.no(200) = 320000 and t.no(201) = 360000, t.so(150) || ' ' || t.ton('L1-X'));
select t.codex(151, 200); select t.gui('L1-X', '[[1512,1,"xuong"],[1511,-1,"xuong"]]', 'approved', t.op(5151));
select t.chan('1. Gửi lại cùng req_id: báo đã ghi, không ghi đôi', 'HH86_REQ_ID_DONE', $$select t.gui('L1-X', '[[1512,1,"xuong"],[1511,-1,"xuong"]]', 'approved', t.op(5151))$$);
select t.chan('1. Số gốc đã đổi: từ chối cả lần gửi', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon, base_qty, base_goods)
  values (gen_random_uuid(), t.l(1512), 'entry_fix', 'L1-X', 500000, 1, 'Giả', 'approved', 'xuong', 5, 1), (gen_random_uuid(), t.l(1511), 'entry_fix', 'L1-X', 500000, -1, 'Giả', 'approved', 'xuong', 3, 1)$$);
select t.chan('1. Bản ghi đã duyệt vẫn khóa, không sửa tay được tiền', 'HH86_ADJUSTMENT_LOCKED', $$update public.order_adjustments set goods_change = 1 where order_line_id = t.l(1511) and kind = 'entry_fix'$$);
select t.gui('L1-X', '[[1512,3,"xuong"],[1511,-3,"xuong"]]'); select t.ok('1. Chuyển hết A về 0', t.so(151) = '3900000 175500 4075500 4075500 true', t.so(151));
select t.gui('L1-X', '[[1511,4,"xuong"],[1512,-4,"xuong"]]'); select t.ok('1. Chuyển lại', t.kg(151) = 8 and t.so(151) = '3900000 175500 4075500 4075500 true', t.so(151));
-- Khách trả dư: giảm nợ sai lúc đang tính thì tiền dư không được tách ra. Đơn trả đủ, chuyển kg: không sinh khoản tiền dư nào.
select t.vai(null); insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) select '10000000-0000-0000-0000-000000000009', 'T-99', 'Khách giả 9', group_code, owner_id, '0900 000 099', 'active', 0 from public.customers where id = '10000000-0000-0000-0000-000000000001'; select t.vai(:O);
select t.codex(152, 200, '10000000-0000-0000-0000-000000000009'); insert into public.payments (customer_id, amount, method, status) select '10000000-0000-0000-0000-000000000009', total_outstanding, 'cash', 'confirmed' from public.receivable_balances where order_id = t.d(152);
select t.ok('1. Trước khi chuyển: hết nợ', (select sum(total_outstanding) from public.receivable_balances where order_id = t.d(152)) = 0); create table t.du as select (select count(*) from public.credit_releases) as n; 
select t.gui('L1-X', '[[1521,1,"xuong"],[1522,-1,"xuong"]]'), t.gui('L1-X', '[[1522,2,"xuong"],[1521,-2,"xuong"]]');
select t.ok('1. Đơn đã trả đủ: vẫn hết nợ, không sinh dòng tiền dư', (select sum(total_outstanding) from public.receivable_balances where order_id = t.d(152)) = 0 and (select count(*) from public.credit_releases) = (select n from t.du), t.so(152));

-- Đơn ngẫu nhiên không có kho: chuyển lần lượt với mọi thứ tự bản ghi. Mô hình độc lập: tiền hàng của đơn chỉ đổi theo phần tăng, giảm thật.
create function t.don2(n integer, s text, qs numeric[], disc bigint, dg bigint) returns void language plpgsql as $$ begin
  insert into public.orders (id, customer_id, status, delivery_on, surcharge_bp, discount_total) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'draft', private.vn_today(), 450, disc);
  for i in 1 .. array_length(qs, 1) loop insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + i), t.d(n), s, qs[i], 100001, 'manual'); end loop;
  update public.orders set status = 'confirmed' where id = t.d(n); perform t.giao(n);
  if dg <> 0 then insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (t.l(n * 10 + 1), 'price_change', dg, 'Giả', 'approved'); end if; end $$;
select t.vai(null); analyze; select t.vai(:O);   -- chỉ để chạy nhanh
insert into public.products (sku, name, base_unit) values ('L1-K', 'Hàng giả không kho', 'kg');
do $$ declare c record; k int := 0; n int; q numeric; st text; ds jsonb; g0 bigint; v text; w text; lech text := ''; so int := 0; begin
  for c in select * from (values (0::bigint), (77777), (900009)) d(disc), (values (0::bigint), (-54321), (43210)) g(dg) loop
    continue when c.disc = 900009 and c.dg <> 0;
    foreach q in array array[0.001, 0.333, 0.5, 1.001] loop foreach st in array array['approved', 'pending'] loop
      w := null;
      foreach ds in array array[jsonb_build_array(jsonb_build_array(1, -q), jsonb_build_array(2, q)), jsonb_build_array(jsonb_build_array(2, q), jsonb_build_array(1, -q))] loop
        k := k + 1; n := 200 + k; so := so + 1;
        perform t.don2(n, 'L1-K', array[4, 3, 2], c.disc, c.dg); g0 := split_part(t.so(n), ' ', 1)::bigint;
        perform t.gui('L1-K', (select jsonb_agg(jsonb_build_array(n * 10 + (e ->> 0)::int, e -> 1, null) order by i) from jsonb_array_elements(ds) with ordinality y(e, i)), st, gen_random_uuid(), 100001);
        if st = 'pending' then perform t.duyet(n); end if;
        if split_part(t.so(n), ' ', 1)::bigint <> g0 or t.so(n) not like '% true' then lech := lech || format(' [%s %s %s %s: %s → %s]', c.disc, c.dg, q, ds, g0, t.so(n)); end if;
        if w is not null and w <> t.so(n) then lech := lech || ' khác theo thứ tự'; end if; w := t.so(n);
      end loop; end loop; end loop; end loop;
  perform t.ok(format('1. Chuyển lượng lẻ, có và không chiết khấu, tăng và giảm giá, duyệt ngay và duyệt sau: %s lần, tiền hàng không đổi', so), lech = '', lech); end $$;
-- Vừa chuyển vừa tăng, vừa giảm; một phần bớt chia cho hai phần thêm và ngược lại: mọi thứ tự ra cùng số.
create function t.hoan_vi(x jsonb) returns setof jsonb language sql immutable as $$
  with recursive r(da, con) as (select '[]'::jsonb, x union all select da || jsonb_build_array(con -> i), con - i from r, generate_series(0, jsonb_array_length(con) - 1) i where jsonb_array_length(con) > 0) select da from r where jsonb_array_length(con) = 0 $$;
do $$ declare c record; h jsonb; k int := 0; n int; w text; r text; begin
  for c in select * from (values ('vừa chuyển vừa tăng', '[[1,-0.5],[2,1.333]]'), ('vừa chuyển vừa giảm', '[[1,-1.333],[2,0.5]]'), ('một bớt, hai thêm, thêm nhiều hơn bớt', '[[1,-1.001],[2,0.7],[3,0.9]]'),
                                 ('hai bớt, một thêm', '[[1,-0.333],[3,-0.5],[2,1]]')) x(ten, r), (values ('approved'), ('pending')) s(st) loop
    w := null; r := '';
    for h in select t.hoan_vi(c.r::jsonb) loop
      k := k + 1; n := 700 + k; perform t.don2(n, 'L1-K', array[4, 3, 2], 77777, -54321);
      perform t.gui('L1-K', (select jsonb_agg(jsonb_build_array(n * 10 + (e ->> 0)::int, e -> 1, null) order by i) from jsonb_array_elements(h) with ordinality y(e, i)), c.st, gen_random_uuid(), 100001);
      if c.st = 'pending' then
        perform t.duyet(n);
      end if;
      if w is distinct from t.so(n) and w is not null then r := r || ' ' || h || ' ' || t.so(n) || ' khác ' || w; end if; w := coalesce(w, t.so(n));
    end loop;
    perform t.ok(format('1. %s, %s: mọi thứ tự bản ghi ra cùng số', c.ten, c.st), r = '' and w like '% true', r);
  end loop; end $$;
-- Duyệt muộn khi đơn đã đổi: dòng bớt bị giảm giá trong lúc chờ.
select t.don2(900, 'L1-K', array[4, 3], 0, 0); select t.gui('L1-K', '[[9002,1,null],[9001,-1,null]]', 'pending', gen_random_uuid(), 100001);
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (t.l(9001), 'price_change', -40000, 'Giả', 'approved'); select t.duyet(900);
select t.ok('1. Duyệt muộn sau khi đổi giá: tiền hàng = 700.007 − 40.000', t.so(900) like '660007 %', t.so(900));
-- Một dòng vừa thêm vừa bớt, ba dòng chéo nhau: vẫn ra số chắc chắn và phiếu khớp.
do $$ declare n int; r text := ''; x jsonb; begin perform setseed(0.27);
  for n in 1000 .. 1119 loop perform t.don2(n, 'L1-K', array[4, 3, 2], (n % 3) * 77777, (n % 5 - 2) * 21001);
    select jsonb_agg(jsonb_build_array(n * 10 + 1 + (i + n) % 3, (case when random() < 0.5 then -1 else 1 end) * round((0.001 + random() * 0.6)::numeric, 3), null) order by random()) into x from generate_series(1, 2 + n % 5) i;
    begin perform t.gui('L1-K', x, case when n % 2 = 0 then 'approved' else 'pending' end, gen_random_uuid(), 100001); perform t.duyet(n);
    exception when others then   -- chờ duyệt mà một dòng vừa thêm vừa bớt cùng giá: máy chủ từ chối từ trước (16/12/2026), giữ nguyên
      if n % 2 = 1 and sqlerrm = 'HH86_ADJUST_GROUP_ORDER' then continue; end if; r := r || format(' [%s %s: %s]', n, x, sqlerrm); continue; end;
    if t.so(n) not like '% true' then r := r || format(' [%s %s]', x, t.so(n)); end if;
  end loop; perform t.ok('1. 120 lần thêm bớt chéo ngẫu nhiên: đều ghi được, phiếu khớp', r = '', r); end $$;
select t.vai(null);
create function t.tk() returns text language sql security definer as $$ select (j ->> 'ket_qua') || coalesce((select string_agg(' ' || x.k || '=' || coalesce(x.v ->> 'so_loi', 'null'), '') from jsonb_each(j -> 'dieu') x(k, v) where x.v ->> 'so_loi' is distinct from '0'), '') from public.hh86_tu_kiem() j $$;
grant execute on function t.tk() to authenticated;
select t.vai(null); select t.ok('1. Tự kiểm: đạt sau mọi việc trên', t.tk() = 'dat', t.tk()); select t.vai(:O);
select t.ok('1. Bất biến kho, đơn', t.bat_bien() = '', t.bat_bien());

select t.vai(null);
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
