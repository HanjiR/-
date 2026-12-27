-- HH86 Food — Kho đúng TỪNG LÔ khi sửa đơn sau kiểm đếm và khi ghi nhiều dòng hàng hoàn một lần (lỗi 2, 3 Codex nêu khi soát 9cd7d82..14db74e, chủ DUYỆT sửa 27/12/2026).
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
-- Gộp với 20261227300000: dòng không do xưởng giao phải nói rõ là lấy từ kho.
create function t.thay(n integer) returns jsonb language sql security definer as $$ select jsonb_build_object('total', o.grand_total, 'lines', (select jsonb_agg(jsonb_build_object('line_id', l.id, 'sku', l.sku, 'qty', l.qty_ordered, 'price', l.unit_price, 'kho', true)) from public.order_lines l where l.order_id = o.id and l.removed_at is null)) from public.orders o where o.id = t.d(n) $$;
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

select t.vai(null);
-- Tồn từng lô, lô cũ trước, đọc thẳng từ sổ kho; phần chưa có lô ghi sau dấu |.
create function t.lo(s text) returns text language sql security definer as $$ select coalesce(string_agg(trim_scale(q)::text, ' ' order by r, sq), '') || coalesce((select '|' || trim_scale(sum(m.qty))::text from public.stock_moves m where m.sku = s and m.lot_id is null having sum(m.qty) <> 0), '')
  from (select l.received_on r, l.seq sq, coalesce(sum(m.qty), 0) q from public.stock_lots l left join public.stock_moves m on m.lot_id = l.id where l.sku = s group by l.id) x $$;
create function t.von(n integer) returns text language sql as $$ select string_agg(lot_cost || ' ' || trim_scale(qty_no_cost), ', ' order by order_line_id, sku) from public.hh86_kho_don(t.d(n)) $$;
create function t.nhap(s text, q numeric, g bigint) returns void language sql as $$ select public.hh86_kho_nhap_lo(gen_random_uuid(), s, q, g) $$;
create function t.tl(n integer, a text, o uuid default gen_random_uuid()) returns void language plpgsql as $$ begin perform public.hh86_kho_tra_loi(o, t.d(n), (select jsonb_agg(jsonb_build_object('key', key, 'answer', a, 'seen', count_id)) from public.hh86_kho_can_xem(true) where order_id = t.d(n) and state <> 'yes')); end $$;
create sequence t.lan; grant usage on sequence t.lan to authenticated;
create function t.dv(n integer) returns void language sql as $$ select t.huy(500000 + nextval('t.lan')::int, n, 'undo_delivery') $$;
create function t.tk() returns text language sql security definer as $$ select (j ->> 'ket_qua') || coalesce((select string_agg(' ' || x.k || '=' || coalesce(x.v ->> 'so_loi', 'null'), '') from jsonb_each(j -> 'dieu') x(k, v) where x.v ->> 'so_loi' is distinct from '0'), '') from public.hh86_tu_kiem() j $$;
grant execute on all functions in schema t to authenticated; select t.vai(:O);
-- Hai lô: A tồn đầu 5 kg × 90.000, B nhập sau 5 kg × 190.000.
create function t.hai_lo(s text) returns void language plpgsql as $$ begin perform t.sp(s, 5); perform t.nhap(s, 5, 190000); end $$;

-- ==== Lỗi 2: đưa đơn về chưa giao sau khi đã kiểm đếm ================================================================
create function t.l2(b integer, s text) returns void language plpgsql as $$ begin   -- tới hết bước 5
  perform t.hai_lo(s); perform t.don(b + 1, array[s], '{5}'); perform t.giao(b + 1); perform t.don(b + 2, array[s], '{3}'); perform t.giao(b + 2);
  perform t.tra(b * 10, b + 1, (b + 1) * 10 + 1, 5); perform t.dem(s, 7); end $$;
select t.l2(10, 'L2-A'); select t.ok('2. Bước 4, sau kiểm đếm: A 5, B 2', t.lo('L2-A') = '5 2', t.lo('L2-A'));
select t.dv(12); select t.ok('2. Bước 5, đưa về chưa giao: A 5, B 2', t.lo('L2-A') = '5 2', t.lo('L2-A'));
select t.tl(12, 'no'); select t.ok('2. Bước 6, trả lời Không: A 5, B 2', t.lo('L2-A') = '5 2', t.lo('L2-A'));
select t.don(13, '{L2-A}', '{3}'), t.giao(13); select t.ok('2. Bước 7, giao đơn 3: giá vốn 270.000, còn A 2, B 2', t.lo('L2-A') = '2 2' and t.von(13) = '270000 0', t.lo('L2-A') || ' / ' || t.von(13));
select t.vai(null); create table t.dg as select jsonb_agg(jsonb_build_object('key', key, 'answer', 'yes', 'seen', count_id)) x from private.stock_review_list(t.d(12)); grant select on t.dg to authenticated; select t.vai(:O);
select t.tl(12, 'yes', t.op(7012)); select t.ok('2. Bước 8, đổi sang Có: A 2, B 5, đơn 3 vẫn 270.000', t.lo('L2-A') = '2 5' and t.von(13) = '270000 0', t.lo('L2-A') || ' / ' || t.von(13));
select t.runs('2. Gửi lại câu trả lời cùng mã: nhận lại kết quả', $$select public.hh86_kho_tra_loi(t.op(7012), t.d(12), x) from t.dg$$);
select t.ok('2. … không cộng thêm', t.lo('L2-A') = '2 5', t.lo('L2-A'));
-- Trả lời Có ngay, và để Chưa rõ.
select t.l2(20, 'L2-B'), t.dv(22); select t.don(23, '{L2-B}', '{3}'), t.giao(23); select t.ok('2. Chưa rõ, giao đơn 3: A 2, B 2, 270.000', t.lo('L2-B') = '2 2' and t.von(23) = '270000 0', t.lo('L2-B') || ' / ' || t.von(23));
select t.l2(30, 'L2-C'), t.dv(32), t.tl(32, 'yes'); select t.ok('2. Có ngay: A 5, B 5', t.lo('L2-C') = '5 5', t.lo('L2-C'));
-- Hủy vì hàng chưa đi: hàng vẫn ở kho lúc đếm. Giao thiếu, giao nhầm, sửa ghi sai bớt: từng lô cũng đứng yên.
select t.l2(40, 'L2-D'), t.huy(4000, 42, 'cancel_order', 'before_delivery'); select t.ok('2. Hủy vì hàng chưa đi: A 5, B 2', t.lo('L2-D') = '5 2', t.lo('L2-D'));
select t.l2(50, 'L2-E'), t.dc(521, 'short', -1); select t.ok('2. Giao thiếu 1 kg: A 5, B 2', t.lo('L2-E') = '5 2', t.lo('L2-E'));
select t.dc(521, 'entry_fix', -0.5, 'L2-E', 500000); select t.ok('2. Sửa ghi sai bớt 0,5 kg: A 5, B 2', t.lo('L2-E') = '5 2', t.lo('L2-E'));
select t.sp('L2-F', 9); insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(521), 'wrong_item', null, null, -1, 'Giả', 'approved'), (t.l(521), 'wrong_item', 'L2-F', 400000, 1, 'Giả', 'approved');
select t.ok('2. Giao nhầm 1 kg: A 5, B 2; hàng kia chưa đếm nên trừ 1 kg', t.lo('L2-E') = '5 2' and t.lo('L2-F') = '8', t.lo('L2-E') || ' / ' || t.lo('L2-F'));
select t.dc(521, 'entry_fix', 2, 'L2-E', 500000); select t.ok('2. Sửa ghi sai thêm 2 kg sau khi đếm: từng lô vẫn A 5, B 2', t.lo('L2-E') = '5 2', t.lo('L2-E'));
-- Xuất từ ba lô khác giá, bớt một phần, đếm, giao lại, đưa về nhiều lần.
select t.sp('L2-G', 2), t.nhap('L2-G', 2, 100000), t.nhap('L2-G', 4, 200000), t.don(60, '{L2-G}', '{5}'), t.giao(60), t.dem('L2-G', 3); select t.ok('2. Ba lô: giao 5 kg còn 0 0 3', t.lo('L2-G') = '0 0 3', t.lo('L2-G'));
select t.dc(601, 'short', -2); select t.ok('2. … giao thiếu 2 kg: 0 0 3', t.lo('L2-G') = '0 0 3', t.lo('L2-G'));
-- Đơn đã có điều chỉnh thì máy chủ không cho đưa về (từ trước); đơn khác: đưa về, giao lại, đếm xen giữa, ba lần.
select t.sp('L2-M', 2), t.nhap('L2-M', 2, 100000), t.nhap('L2-M', 4, 200000), t.don(63, '{L2-M}', '{5}'), t.giao(63), t.dem('L2-M', 3), t.dv(63); select t.ok('2. Ba lô, đưa về, chưa rõ: 0 0 3', t.lo('L2-M') = '0 0 3', t.lo('L2-M'));
select t.tl(63, 'no'), t.don(64, '{L2-M}', '{1}'), t.giao(64); select t.tl(63, 'yes'); select t.ok('2. Ba lô, Không, đơn khác xen giữa, rồi Có: 2 2 3', t.lo('L2-M') = '2 2 3', t.lo('L2-M'));
select t.giao(63), t.dem('L2-M', 2), t.dv(63); select t.ok('2. Giao lại, đếm, đưa về lần hai: 0 0 2', t.lo('L2-M') = '0 0 2', t.lo('L2-M'));
select t.tl(63, 'yes'); select t.ok('2. … Có: 2 2 3', t.lo('L2-M') = '2 2 3', t.lo('L2-M'));
-- Tồn tổng âm: giao quá số có, đếm vẫn âm không được; giao thiếu sau đếm giữ nguyên quy tắc cũ (tồn đứng yên).
select t.sp('L2-H', 2), t.don(61, '{L2-H}', '{5}'), t.giao(61), t.dem('L2-H', 0), t.don(62, '{L2-H}', '{1}'), t.giao(62); select t.ok('2. Tồn âm: −1, chưa có lô', t.lo('L2-H') = '0|-1', t.lo('L2-H'));
select t.dc(611, 'short', -4); select t.ok('2. Giao thiếu 4 kg khi tồn âm: từng lô đứng yên', t.lo('L2-H') = '0|-1', t.lo('L2-H')); 
select t.sp('L2-N', 2), t.don(65, '{L2-N}', '{5}'), t.giao(65), t.dem('L2-N', 0), t.don(66, '{L2-N}', '{1}'), t.giao(66), t.dv(65); select t.ok('2. Đưa về khi tồn âm: từng lô đứng yên', t.lo('L2-N') = '0|-1', t.lo('L2-N'));
select t.tl(65, 'yes'); select t.ok('2. … Có: tồn 4, không còn phần thiếu lô', t.ton('L2-N') = 4 and t.lo('L2-N') !~ '[|-]', t.lo('L2-N'));
-- Hàng hỏng ghi lúc đưa về, trả lời Có thì mới trừ. Lô có trả xưởng, chuyển loại, vay, trả vay.
select t.l2(70, 'L2-I'), t.dv(72); insert into public.returned_goods (order_id, order_line_id, reversal_id, qty, condition, payer) select t.d(72), t.l(721), id, 1, 'discard', 'shop' from public.delivery_reversals where order_id = t.d(72);
select t.ok('2. Đưa về có 1 kg hỏng, chưa rõ: A 5, B 2', t.lo('L2-I') = '5 2', t.lo('L2-I')); select t.tl(72, 'yes'); select t.ok('2. … Có: A 5, B 4', t.lo('L2-I') = '5 4', t.lo('L2-I'));
select t.l2(80, 'L2-J'); select t.vai(null); create table t.lj as select (select l.id from public.stock_lots l where l.sku = 'L2-J' order by l.received_on, l.seq offset 1 limit 1) b; grant select on t.lj to authenticated; select t.vai(:O);
select public.hh86_kho_tra_xuong(gen_random_uuid(), (select b from t.lj), 2, 'Giả'); select t.dv(82); select t.ok('2. Lô B đã trả xưởng hết: A 5, B 0', t.lo('L2-J') = '5 0', t.lo('L2-J'));
select t.sp('L2-K', 1); select public.hh86_kho_chuyen_loai(gen_random_uuid(), 'L2-J', 'L2-K', 2); select t.tl(82, 'yes'); select t.ok('2. … chuyển loại 2 kg rồi trả lời Có: A 3, B 3', t.lo('L2-J') = '3 3', t.lo('L2-J'));
select t.vai(null); select t.ok('2. Tự kiểm đạt', t.tk() = 'dat', t.tk()); select t.vai(:O); select t.ok('2. Bất biến', t.bat_bien() = '', t.bat_bien());

-- Chuỗi ngẫu nhiên. Mô hình riêng, không dùng hàm máy chủ: sau khi đếm, sửa đơn đã giao trước lần đếm thì TỪNG lô đứng yên; trả lời Có thì từng lô cộng lại đúng số lần giao đó đã lấy.
create function t.map(s text) returns jsonb language sql security definer as $$ select coalesce(jsonb_object_agg(coalesce(lot_id::text, 'chua'), q), '{}') from (select lot_id, trim_scale(sum(qty)) q from public.stock_moves where sku = s group by 1 having sum(qty) <> 0) x $$;
create function t.cong(a jsonb, b jsonb, d numeric) returns jsonb language sql immutable as $$ select coalesce(jsonb_object_agg(k, q), '{}') from (select k, trim_scale(sum(v)) q from (select key k, value::numeric v from jsonb_each_text(a) union all select key, d * value::numeric from jsonb_each_text(b)) y group by 1 having sum(v) <> 0) x $$;
do $$ declare s text; n int; m0 jsonb; m1 jsonb; lay jsonb; v int; q numeric; lech text := ''; k int; begin perform setseed(0.31);
  for v in 1 .. 40 loop s := 'R2-' || v; n := 1000 + v * 5; perform t.sp(s, 1 + floor(random() * 4)::int); for k in 1 .. 1 + v % 3 loop perform t.nhap(s, 1 + floor(random() * 4)::int, 100000 + k * 7000); end loop;
    perform t.don(n, array[s], '{1.5}'), t.giao(n); m0 := t.map(s); q := round((0.5 + random() * 3)::numeric, 3); perform t.don(n + 1, array[s], array[q]); perform t.giao(n + 1); lay := t.cong(m0, t.map(s), -1);
    if random() < 0.5 then perform t.tra(n * 10, n, n * 10 + 1, 1); end if;
    perform t.dem(s, greatest(t.ton(s), 0)); m1 := t.map(s);
    if v % 4 = 0 then perform t.dc((n + 1) * 10 + 1, 'short', -0.25); if t.map(s) <> m1 then lech := lech || ' thiếu:' || v; end if; perform t.dc((n + 1) * 10 + 1, 'entry_fix', 0.25, s, 500000); if t.map(s) <> m1 then lech := lech || ' thêm:' || v; end if; continue; end if;
    perform t.dv(n + 1); if t.map(s) <> m1 then lech := lech || ' đưa về:' || v || m1 || t.map(s); end if;
    if random() < 0.5 then perform t.tl(n + 1, 'no'); end if;
    if random() < 0.5 then perform t.don(n + 2, array[s], '{0.75}'); perform t.giao(n + 2); m1 := t.map(s); end if;
    perform t.tl(n + 1, 'yes'); if not m1 ? 'chua' and t.map(s) <> t.cong(m1, lay, 1) and not lay ? 'chua' then lech := lech || ' có:' || v || m1 || lay || t.map(s); end if;
  end loop; perform t.ok('2. 40 chuỗi ngẫu nhiên: từng lô đúng mô hình', lech = '', lech); end $$;
select t.vai(null); select t.ok('2. Chuỗi ngẫu nhiên: tự kiểm đạt', t.tk() = 'dat', t.tk()); select t.vai(:O); select t.ok('2. Chuỗi ngẫu nhiên: bất biến', t.bat_bien() = '', t.bat_bien());

-- ==== Lỗi 3: nhiều dòng hàng hoàn trong MỘT câu INSERT ================================================================
-- hv([mã dòng hàng về, đơn, dòng, mã lần trả, số, tình trạng], …): ghi đúng thứ tự gửi, trong một câu, hoặc mỗi dòng một câu.
create function t.hv(x jsonb, mot boolean default true) returns void language plpgsql as $$ declare d jsonb; begin
  if mot then insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer)
      select t.op((e ->> 0)::int), t.d((e ->> 1)::int), t.l((e ->> 2)::int), t.op((e ->> 3)::int), (e ->> 4)::numeric, e ->> 5, case e ->> 5 when 'discard' then 'shop' end from jsonb_array_elements(x) with ordinality y(e, i) order by i;
  else for d in select * from jsonb_array_elements(x) loop perform t.hv(jsonb_build_array(d)); end loop; end if; end $$;
-- Mỗi dòng hàng về: nguồn (xưởng, kho), giá vốn từng lô nhận lại, lô có phải lô mới "khách trả hàng" không. Không nêu mã lô để so được hai sản phẩm giống nhau.
create function t.vv(ids integer[]) returns text language sql security definer as $$ select coalesce(string_agg(format('%s:%s', d, v.x), ' ' order by d), '') from unnest(ids) d cross join lateral (
  select string_agg(format('%s%s@%s%s', trim_scale(q), case when k then 'kho' else 'xuong' end, coalesce(c::text, 'không'), case when src = 'order_return' then 'mới' end), '+' order by k, c, src) x from (
    select m.tu_kho k, l.source src, (select z.unit_cost from public.stock_lot_costs z where z.lot_id = l.id order by z.id desc limit 1) c, sum(m.qty) q from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id
     where m.source_id = t.op(d) group by 1, 2, 3) y) v(x) $$;
grant execute on all functions in schema t to authenticated;
-- Ca Codex: đơn 1 kg xưởng giao thẳng giá mua 80.000, Sửa ghi sai thêm 1 kg từ kho (90.000), khách trả hai lần mỗi lần 1 kg.
create function t.l3(n integer, s text, i integer, g integer) returns void language plpgsql as $$ begin perform t.sp(s, 1); perform t.don(n, array[s], '{1}'); perform t.gt(g, n, i, '{1}', 80000);
  perform t.dc(n * 10 + 1, 'entry_fix', 1, s, 500000, 'kho'); perform t.tra(g + 1, n, n * 10 + 1, 1, null); perform t.tra(g + 2, n, n * 10 + 1, 1, null); end $$;
do $$ declare c record; k int := 0; n int; g int; s text; begin
  for c in select * from (values ('một câu, thứ tự gửi xuôi', '[[1,1],[2,2]]', true), ('một câu, thứ tự gửi ngược', '[[2,2],[1,1]]', true), ('một câu, mã ngược', '[[2,1],[1,2]]', true), ('hai câu riêng', '[[1,1],[2,2]]', false)) x(ten, r, mot) loop
    k := k + 1; n := 300 + 2 * k; g := 30000 + 10 * k; s := 'L3-' || k; perform t.l3(n, s, 3, g);
    perform t.hv((select jsonb_agg(jsonb_build_array(g + 4 + (e ->> 0)::int, n, n * 10 + 1, g + (e ->> 1)::int, 1, 'resell') order by i) from jsonb_array_elements(c.r::jsonb) with ordinality y(e, i)), c.mot);
    perform t.ok(format('3. %s: mỗi lô còn 1 kg, không sinh lô mới', c.ten), t.lo(s) = '1 1', t.lo(s));
    perform t.ok(format('3. %s: lần trả một là phần xưởng 80.000, lần hai là phần kho 90.000', c.ten), t.vv(array[g + 4 + (c.r::jsonb -> 0 ->> 0)::int]) like case c.r::jsonb -> 0 ->> 1 when '1' then '%1xuong@80000' else '%1kho@90000' end
      and t.vv(array[g + 4 + (c.r::jsonb -> 1 ->> 0)::int]) like case c.r::jsonb -> 1 ->> 1 when '1' then '%1xuong@80000' else '%1kho@90000' end, t.vv(array[g + 5, g + 6]));
    perform t.don(n + 1, array[s], '{2}'); perform t.giao(n + 1); perform t.ok(format('3. %s: đơn mới 2 kg giá vốn 170.000, đủ giá', c.ten), t.von(n + 1) = '170000 0', t.von(n + 1));
  end loop; end $$;
-- Đơn giao trước khi bật kho: vẫn sinh lô "khách trả hàng", mỗi dòng một lô, đúng giá vốn chụp lúc giao nếu có.
select t.vai(null); insert into public.products (sku, name, base_unit) values ('L3-CU', 'Hàng giả cũ', 'kg'); select t.vai(:O);
select t.don(320, '{L3-CU}', '{3}'), t.giao(320), t.tra(32001, 320, 3201, 1, null), t.tra(32002, 320, 3201, 0.5, null); select public.hh86_kho_bat(gen_random_uuid(), 'L3-CU', '[{"qty":4,"cost":90000}]');
select t.hv('[[32011,320,3201,32001,1,"resell"],[32012,320,3201,32002,0.5,"resell"]]'); select t.ok('3. Đơn trước khi bật kho: tồn 5,5, hai lô khách trả riêng', t.ton('L3-CU') = 5.5 and t.vv('{32011,32012}') ~ '32011:1xuong@.*mới 32012:0.5xuong@.*mới', t.lo('L3-CU') || ' ' || t.vv('{32011,32012}'));
-- Ghi một câu và ghi từng dòng phải giống nhau: hai đơn, hai sản phẩm giống hệt nhau ở hai bản. Nhiều dòng, nhiều lần trả, hàng hỏng, hai xưởng, toàn kho, lẫn nguồn.
create function t.don3(n integer, s text, g integer, kieu integer) returns void language plpgsql as $$ begin
  perform t.sp(s, 3); perform t.nhap(s, 4, 110000); perform t.sp(s || 'B', 6); perform t.don(n, array[s, s, s || 'B'], '{2,2,3}');
  if kieu = 1 then perform t.gt(g, n, 5, '{1,2,3}', 80000);   -- cùng xưởng
  elsif kieu in (2, 3) then perform public.hh86_kho_giao_thang(t.op(g), t.d(n), jsonb_build_array(jsonb_build_object('line_id', t.l(n * 10 + 1), 'cost', 80000, 'supplier_id', t.nid(5)), jsonb_build_object('line_id', t.l(n * 10 + 2), 'cost', 85000, 'supplier_id', t.nid(6))), t.thay(n));
  else perform t.giao(n); end if;
  if kieu in (1, 3) then perform t.dc(n * 10 + 1, 'entry_fix', 1.5, s, 500000, 'kho'); perform t.dc(n * 10 + 2, 'entry_fix', 0.5, s, 500000, 'xuong'); end if; end $$;
do $$ declare kieu int; v int; m int; n int; g int; s text; kq text[]; st text[]; ds jsonb; x jsonb; bo int; begin perform setseed(0.44);
  for kieu in 1 .. 4 loop for bo in 1 .. 4 loop kq := '{}'; ds := null;
    -- các lần trả: [dòng, số], rồi chia mỗi lần trả thành một hoặc hai dòng hàng về
    x := (array['[[1,1],[1,0.5],[2,1]]', '[[1,2],[3,1],[2,0.333]]', '[[3,0.333],[3,0.5],[1,1.5],[1,0.5]]', '[[2,2],[1,0.001],[3,2.5]]'])[bo]::jsonb;
    if kieu in (1, 3) and bo = 1 then x := '[[1,1.5],[1,1.5],[2,1]]'; end if;   -- lần trả hai nằm vắt qua phần xưởng và phần kho
    for v in 1 .. 4 loop n := 400 + kieu * 40 + bo * 5 + v; g := 40000 + kieu * 4000 + bo * 400 + v * 50; s := format('L3-%s%s%s', kieu, bo, v); perform t.don3(n, s, g, kieu);
      for m in 0 .. jsonb_array_length(x) - 1 loop perform t.tra(g + 1 + m, n, n * 10 + (x -> m ->> 0)::int, (x -> m ->> 1)::numeric, null); end loop;
      select jsonb_agg(jsonb_build_array(g + 20 + 2 * j + h, n, n * 10 + (x -> j ->> 0)::int, g + 1 + j, case when (x -> j ->> 1)::numeric < 0.9 then (x -> j ->> 1)::numeric else (x -> j ->> 1)::numeric / 2 end, case when h = 1 and bo % 2 = 0 then 'discard' else 'resell' end) order by j, h)
        into ds from generate_series(0, jsonb_array_length(x) - 1) j, generate_series(0, 1) h where h = 0 or (x -> j ->> 1)::numeric >= 0.9;
      -- bản 1: từng dòng; bản 2: một câu; bản 3: một câu, ngược thứ tự; bản 4: một câu, xáo
      if v = 3 then select jsonb_agg(e order by i desc) into ds from jsonb_array_elements(ds) with ordinality y(e, i); elsif v = 4 then select jsonb_agg(e order by random()) into ds from jsonb_array_elements(ds) e; end if;
      perform t.hv(ds, v > 1); kq := kq || (t.lo(s) || ' / ' || t.lo(s || 'B') || ' / ' || regexp_replace(t.vv(array(select generate_series(g + 20, g + 40))), '\d+:', '', 'g'));
    end loop; perform t.ok(format('3. Kiểu %s, bộ %s: một câu, đảo, xáo đều như ghi từng dòng', kieu, bo), kq[1] = kq[2] and kq[1] = kq[3] and kq[1] = kq[4], array_to_string(kq, ' ## '));
  end loop; end loop; end $$;
-- Hai đơn trong một câu, có hàng đang thiếu lô: hàng về bù cho phần thiếu.
select t.sp('L3-X', 1), t.don(330, '{L3-X}', '{1}'), t.giao(330), t.don(331, '{L3-X}', '{2}'), t.giao(331), t.tra(33001, 330, 3301, 1, null), t.tra(33002, 331, 3311, 1, null);
select t.hv('[[33012,331,3311,33002,1,"resell"],[33011,330,3301,33001,1,"resell"]]'); select t.ok('3. Hai đơn một câu, đang thiếu lô: tồn 0, không còn phần thiếu', t.lo('L3-X') = '0', t.lo('L3-X'));
select t.chan('3. Một dòng quá số đã trả: cả câu bị từ chối', 'HH86_RG_QTY_TOO_MUCH', $$select t.hv('[[33021,330,3301,33001,0.5,"resell"],[33022,331,3311,33002,5,"resell"]]')$$);
-- Sau khi ghi một câu: bỏ từng dòng vẫn được, về đúng như trước khi hàng về.
select t.l3(340, 'L3-Y', 7, 34000), t.hv('[[34005,340,3401,34001,1,"resell"],[34006,340,3401,34002,1,"resell"]]'), t.bo_ve(34005), t.bo_ve(34006); select t.ok('3. Bỏ từng dòng hàng về: tồn 0, không lô nào âm', t.ton('L3-Y') = 0 and t.lo('L3-Y') !~ '-', t.lo('L3-Y'));
select t.vai(null); select t.ok('3. Tự kiểm đạt', t.tk() = 'dat', t.tk()); select t.vai(:O); select t.ok('3. Bất biến', t.bat_bien() = '', t.bat_bien());

-- Kết quả -----------------------------------------------------------------------------------
select t.vai(null);
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
