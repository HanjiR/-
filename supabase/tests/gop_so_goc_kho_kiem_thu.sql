-- HH86 Food — Chỗ hai đợt sửa 27/12/2026 cùng chạm: số gốc, mã lần ghi (20261227…) với chuyển kg tính lại, kho theo câu lệnh (20261228…). Gộp nhánh 27/12/2026.
-- Đã thử bỏ từng file: thiếu 20261228000000 thì trượt 102, 106, 107, 109, 120, 401; thiếu 20261228200000 thì trượt 204, 401; thiếu 20261228300000 thì trượt 302, 309, 313, 315, 401.
-- CHỈ chạy trên cơ sở dữ liệu thử, dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối.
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
create function t.sp(s text, q numeric) returns void language plpgsql security definer as $$ begin insert into public.products (sku, name, base_unit) values (s, 'Hàng giả ' || s, 'kg');
  perform public.hh86_kho_bat(gen_random_uuid(), s, case when q > 0 then jsonb_build_array(jsonb_build_object('qty', q, 'cost', 90000)) else '[]' end); end $$;
create function t.ncc(i integer) returns void language sql as $$ select public.hh86_ncc_them(t.op(9000 + i), 'Xưởng giả ' || i, null, private.vn_today(), 0, null) $$;
create function t.nid(i integer) returns uuid language sql security definer as $$ select id from public.suppliers where name = 'Xưởng giả ' || i $$;
create function t.no(i integer) returns bigint language sql security definer as $$ select private.supplier_balance(t.nid(i)) $$;
create function t.giao(n integer) returns void language sql as $$ update public.orders set status = 'delivered' where id = t.d(n) $$;
create function t.goc(line integer, out q numeric, out v bigint) language sql stable security definer as $$ select l.qty_ordered + coalesce(sum(a.qty_change), 0), l.line_amount + coalesce(sum(a.goods_change), 0)::bigint
  from public.order_lines l left join public.order_adjustments a on a.order_line_id = l.id and a.status in ('approved', 'pending') where l.id = t.l(line) group by l.id $$;
create function t.don(n integer, skus text[], qs numeric[]) returns void language plpgsql as $$ begin
  insert into public.orders (id, customer_id, status, delivery_on) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today());
  for i in 1 .. array_length(skus, 1) loop insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + i), t.d(n), skus[i], qs[i], 500000, 'manual'); end loop; end $$;
create function t.so(n integer) returns text language sql security definer as $$ select b.goods_due || ' ' || b.surcharge_due || ' ' || b.total_outstanding || ' ' || (public.hh86_phieu(t.d(n)) ->> 'total') || ' ' || (public.hh86_phieu(t.d(n)) ->> 'lines_match')
  from public.receivable_balances b where b.order_id = t.d(n) and b.source_kind = 'order' and b.voided_at is null $$;
create function t.a(n integer) returns uuid language sql immutable as $$ select ('90000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.thay(n integer) returns jsonb language sql security definer as $$ select thu.thay(t.d(n)) $$;
create function t.gt(o integer, n integer, i integer, ks integer[], g bigint) returns json language sql as $$
  select public.hh86_kho_giao_thang(t.op(o), t.d(n), (select jsonb_agg(jsonb_build_object('line_id', t.l(n * 10 + k), 'cost', g, 'supplier_id', t.nid(i))) from unnest(ks) k), (select t.thay(n))) $$;
-- Mỗi lần gửi của app là một giao dịch riêng: lùi giờ các lần trước, bỏ dấu mã lần ghi.
create sequence t.lan;
create function t.tach() returns void language plpgsql security definer as $$ declare k bigint := nextval('t.lan'); r record; begin
  perform set_config('hh86.adj_req', '', true);   -- lần gửi mới là giao dịch mới
  set local session_replication_role = replica;
  for r in update public.order_adjustments set created_at = now() - interval '10 days' + k * interval '1 second' where created_at = now() returning id::text id, to_jsonb(created_at) c loop
    -- nhật ký giả lập theo cùng giờ, để tự kiểm so được
    update public.audit_log h set new_data = h.new_data || jsonb_build_object('created_at', r.c), old_data = h.old_data || jsonb_build_object('created_at', r.c) where h.table_name = 'order_adjustments' and h.row_key = r.id;
  end loop;
  set local session_replication_role = origin; end $$;
-- Số gốc của một lần bấm: số của dòng lúc người dùng thấy.
create table t.g (line integer primary key, q numeric, v bigint);
create function t.xem(n integer) returns void language sql security definer as $$ insert into t.g select n * 10 + k, x.q, x.v from generate_series(1, 2) k cross join lateral t.goc(n * 10 + k) x on conflict (line) do update set q = excluded.q, v = excluded.v $$;
-- Chuyển kg như app gửi, một câu INSERT, cùng mã lần ghi, kèm số gốc đã xem. x: [[dòng, kg]], đúng thứ tự.
create function t.chuyen(rq integer, x jsonb, st text default 'approved') returns void language plpgsql as $$ begin perform t.tach();
  insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, base_qty, base_goods)
    select t.a(rq), t.l((e ->> 0)::int), 'entry_fix', 'G-K', 500000, (e ->> 1)::numeric, 'Lý do giả', st, (g).q, (g).v from (select e, i, t.doc((e ->> 0)::int) g from jsonb_array_elements(x) with ordinality y(e, i)) z order by i; end $$;
create function t.doc(line integer) returns t.g language sql stable security definer as $$ select g from t.g where g.line = $1 $$;
-- Đơn n: hai dòng 4 kg × 500.000, thu thêm 4,5%, dòng 1 giảm giá 100.000.
create function t.codex(n integer) returns void language plpgsql as $$ begin perform t.don(n, '{G-K,G-K}', '{4,4}'); perform t.giao(n);
  insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (t.l(n * 10 + 1), 'price_change', -100000, 'Giả', 'approved'); perform t.xem(n); end $$;
create function t.sach() returns text language sql as $$ select coalesce(current_setting('hh86.adj_den', true), '') || coalesce(current_setting('hh86.hang_ve_cho', true), '') $$;
create function t.dem_dc(n integer) returns bigint language sql security definer as $$ select count(*) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = t.d(n) and a.kind = 'entry_fix' $$;
grant usage, create on schema t to authenticated; grant execute on all functions in schema t to authenticated; grant select on t.results, t.g to authenticated; grant usage on sequence t.lan to authenticated;
select t.vai(:O); insert into public.products (sku, name, base_unit) values ('G-K', 'Hàng giả không kho', 'kg');
update public.customers set surcharge_bp = 450; 

-- 1. Số gốc (adjustments_base_check, adjustments_before) với bước tính lại chuyển kg (hh86.adj_den) ------------------------------------------------
select t.codex(10); select t.ok('100 Trước khi chuyển: nợ 4.075.500', t.so(10) = '3900000 175500 4075500 4075500 true', t.so(10));
select t.runs('101 Thêm trước, bớt sau, có số gốc và mã lần ghi: ghi được', $$select t.chuyen(1, '[[101,1],[102,-1]]')$$);
select t.ok('102 … nợ vẫn 4.075.500, phiếu khớp', t.so(10) = '3900000 175500 4075500 4075500 true', t.so(10));
select t.chan('103 Gửi lại cùng mã sau khi tiền đã tính lại: đã ghi rồi', 'HH86_REQ_ID_DONE', $$select t.chuyen(1, '[[101,1],[102,-1]]')$$);
select t.chan('104 Cùng mã, khác số kg: từ chối', 'HH86_REQ_ID_CONFLICT', $$select t.chuyen(1, '[[101,2],[102,-2]]')$$);
select t.chan('105 Máy kia còn số cũ, mã khác: từ chối cả lần gửi', 'HH86_DU_LIEU_DA_DOI', $$select t.chuyen(2, '[[102,1],[101,-1]]')$$);
select t.ok('106 … không thêm bản ghi, nợ không đổi', t.dem_dc(10) = 2 and t.so(10) = '3900000 175500 4075500 4075500 true', t.dem_dc(10) || ' ' || t.so(10));
select t.xem(10); select t.ok('107 Số gốc mới là số ĐÃ tính lại: A 5 kg 2.400.000, B 3 kg 1.500.000', (select string_agg(trim_scale(q) || ' ' || v, ', ' order by line) from t.g where line in (101, 102)) = '5 2400000, 3 1500000', (select string_agg(q || ' ' || v, ', ' order by line) from t.g where line in (101, 102)));
select t.runs('108 Theo số gốc mới, chuyển ngược lại, vẫn thêm trước bớt sau: ghi được', $$select t.chuyen(2, '[[102,2],[101,-2]]')$$); select t.ok('109 … nợ vẫn 4.075.500', t.so(10) = '3900000 175500 4075500 4075500 true', t.so(10));
select t.ok('110 Dấu "đang tính lại" không còn sau khi ghi', t.sach() = '', t.sach());
select t.chan('111 Tự đặt dấu đó rồi sửa tiền bản ghi đã duyệt: vẫn khóa', 'HH86_ADJUSTMENT_LOCKED', $$select set_config('hh86.adj_den', 'infinity', true) from (values (1)) x; update public.order_adjustments set goods_change = 1 where order_line_id = t.l(101) and kind = 'entry_fix'$$);
select set_config('hh86.adj_den', '', true);
-- Bán hàng gửi chờ duyệt, chủ duyệt: số gốc tính cả phần chờ duyệt.
select t.codex(11); select t.vai(:A); select t.runs('112 Bán hàng gửi chờ duyệt, thêm trước', $$select t.chuyen(3, '[[111,1],[112,-1]]', 'pending')$$); select t.vai(:O);
select t.chan('113 Chủ ghi theo số cũ khi có phần chờ duyệt: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.chuyen(4, '[[111,1],[112,-1]]')$$);
select t.runs('114 Chủ duyệt cả hai', $$update public.order_adjustments a set status = 'approved' from public.order_lines l where l.id = a.order_line_id and l.order_id = t.d(11) and a.status = 'pending'$$); select t.ok('115 … nợ 4.075.500', t.so(11) = '3900000 175500 4075500 4075500 true', t.so(11));
-- Các chốt số gốc khác đọc đúng số đã tính lại: trả hàng, hủy đơn đã giao, đối chiếu nợ.
select t.codex(12); create table t.j as select jsonb_build_object('tong', o.grand_total) j from public.orders o where false; grant all on t.j to authenticated;
create function t.sodon(n integer) returns jsonb language sql security definer as $$ select jsonb_build_object('dong', (select jsonb_agg(jsonb_build_object('id', l.id, 'sku', l.sku, 'qty', (x.q)::text, 'goods', x.v)) from public.order_lines l cross join lateral t.goc((right(l.id::text, 12))::int) x where l.order_id = t.d(n))) $$;
insert into t.j select t.sodon(12); select t.chuyen(5, '[[121,1],[122,-1]]');
select t.chan('116 Trả hàng theo số trước khi chuyển: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select public.hh86_ghi_tra_hang(t.op(20), t.l(121), 1, 'Giả', 'other', 'approved', null, 4, 1900000)$$);
select t.chan('117 Hủy đơn đã giao theo số trước khi chuyển: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select public.hh86_ghi_huy_giao(t.op(21), t.d(12), 'cancel_order', 'Giả', 'other', 'failed_delivery', 'approved', null, (select j from t.j))$$);
select t.chan('118 Đối chiếu Khớp với số nợ sai lệch vì thứ tự bản ghi (4.049.375 mỗi đơn): từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.balance_checks (customer_id, result, so_goc) values ('10000000-0000-0000-0000-000000000001', 'ok', '{"no": 12148125}')$$);
select t.runs('119 Đối chiếu Khớp với ba đơn 4.075.500: ghi được', $$insert into public.balance_checks (customer_id, result, so_goc) values ('10000000-0000-0000-0000-000000000001', 'ok', '{"no": 12226500}')$$);
select t.runs('120 Trả hàng theo số đã tính lại (5 kg, 2.400.000): ghi được', $$select public.hh86_ghi_tra_hang(t.op(20), t.l(121), 1, 'Giả', 'other', 'approved', null, 5, 2400000)$$);
select t.runs('121 Hủy đơn đã giao theo số mới: ghi được', $$select public.hh86_ghi_huy_giao(t.op(21), t.d(12), 'cancel_order', 'Giả', 'other', 'failed_delivery', 'approved', null, t.sodon(12))$$);

-- 2. Đưa về chưa giao có số gốc, sau kiểm đếm: từng lô đứng yên ------------------------------------------------------------------------------------------
create function t.lo(s text) returns text language sql security definer as $$ select string_agg(trim_scale(q)::text, ' ' order by r, k) from (select l.received_on r, l.seq k, sum(m.qty) q from public.stock_lots l join public.stock_moves m on m.lot_id = l.id where l.sku = s and l.source <> 'direct' group by l.id) x $$;
grant execute on all functions in schema t to authenticated;
select t.sp('G-L', 5); select public.hh86_kho_nhap_lo(t.op(200), 'G-L', 5, 190000); select t.don(20, '{G-L}', '{5}'); select t.giao(20); select t.don(21, '{G-L}', '{3}'); select t.giao(21);
insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status) values (t.op(201), t.l(201), 'return', -5, 'Giả', 'approved'); insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, req_id) values (t.d(20), t.l(201), t.op(201), 5, 'resell', t.a(200));
select public.hh86_kho_kiem_dem(t.op(202), jsonb_build_array(jsonb_build_object('sku', 'G-L', 'counted', t.ton('G-L'), 'seen', t.ton('G-L')))); select t.ok('200 Lô A 5, lô B 2', t.lo('G-L') = '5 2', t.lo('G-L'));
select t.chan('201 Đưa về theo số cũ: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select public.hh86_ghi_huy_giao(t.op(203), t.d(21), 'undo_delivery', 'Giả', 'other', null, 'approved', null, '{"dong": []}')$$); select t.ok('202 … kho không đổi', t.lo('G-L') = '5 2', t.lo('G-L'));
select t.runs('203 Đưa về theo số đúng', $$select public.hh86_ghi_huy_giao(t.op(203), t.d(21), 'undo_delivery', 'Giả', 'other', null, 'approved', null, t.sodon(21))$$); select t.ok('204 … từng lô đứng yên: A 5, B 2', t.lo('G-L') = '5 2', t.lo('G-L'));

-- 3. Hàng hoàn về: mã lần ghi, "Vẫn ghi" (a0_req_id_first, từng dòng) với kho theo câu lệnh (zz_stock_ins) ------------------------------------------------
select t.ncc(1); select t.sp('G-V', 10);
-- Đơn n: dòng 1 xưởng giao 80.000, dòng 2 lấy kho 90.000, mỗi dòng 3 kg; khách trả 2 kg mỗi dòng.
create function t.dv(n integer) returns void language plpgsql as $$ begin perform t.don(n, '{G-V,G-V}', '{3,3}'); perform t.gt(n, n, 1, '{1}', 80000);
  for k in 1 .. 2 loop insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status) values (t.a(n * 10 + k), t.l(n * 10 + k), 'return', -2, 'Giả', 'approved'); end loop; end $$;
-- Một câu INSERT nhiều dòng. x: [[dòng, kg, mã lần ghi hoặc null, dup_ok]].
create function t.ve(n integer, x jsonb) returns void language sql as $$ insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, req_id, dup_ok)
  select t.d(n), t.l(n * 10 + (e ->> 0)::int), t.a(n * 10 + (e ->> 0)::int), (e ->> 1)::numeric, 'resell', case when e ->> 2 is not null then t.a((e ->> 2)::int) end, coalesce((e ->> 3)::boolean, false) from jsonb_array_elements(x) with ordinality y(e, i) order by i $$;
create function t.dem_ve(n integer) returns bigint language sql security definer as $$ select count(*) from public.returned_goods where order_id = t.d(n) $$;
-- Mỗi dòng hàng về có dòng kho của riêng nó (source_id), đủ số kg.
create function t.rieng(n integer) returns boolean language sql security definer as $$ select bool_and(g.qty = coalesce((select sum(m.qty) from public.stock_moves m where m.source_id = g.id and m.kind = 'sale_return'), 0)) from public.returned_goods g where g.order_id = t.d(n) $$;
create function t.nguon(n integer) returns text language sql security definer as $$ select string_agg((right(m.order_line_id::text, 12)::int % 10) || ' ' || m.lo || ' ' || trim_scale(m.q), ', ' order by m.order_line_id, m.lo)
  from (select m.order_line_id, case l.source when 'direct' then 'xưởng' when 'opening' then 'kho' else l.source end as lo, sum(m.qty) q from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id
         where m.kind = 'sale_return' and m.order_line_id in (select id from public.order_lines where order_id = t.d(n)) group by 1, 2) m $$; grant execute on all functions in schema t to authenticated;
select t.dv(30); create table t.t0 as select t.ton('G-V') as v; grant all on t.t0 to authenticated;
select t.runs('301 Hai dòng khác nguồn trong một câu, có mã lần ghi', $$select t.ve(30, '[[1,1,301],[2,1,302]]')$$); select t.ok('302 … mỗi dòng đúng nguồn của nó, tồn +2', t.rieng(30) and t.nguon(30) = '1 xưởng 1, 2 kho 1' and t.ton('G-V') = (select v + 2 from t.t0), t.nguon(30) || ' · ' || t.ton('G-V'));
select t.chan('303 Gửi lại cả câu: đã ghi rồi', 'HH86_REQ_ID_DONE', $$select t.ve(30, '[[1,1,301],[2,1,302]]')$$);
select t.chan('304 Một dòng mới, một dòng gửi lại: từ chối cả câu', 'HH86_REQ_ID_DONE', $$select t.ve(30, '[[1,0.5,303],[2,1,302]]')$$);
select t.chan('305 Dòng thứ hai giống hệt lần trước, mã khác: hỏi lại, từ chối cả câu', 'HH86_NGHI_TRUNG', $$select t.ve(30, '[[1,0.5,303],[2,1,304]]')$$);
select t.chan('306 Hai dòng giống hệt nhau trong cùng câu: hỏi lại', 'HH86_NGHI_TRUNG', $$select t.ve(30, '[[1,0.25,305],[1,0.25,306]]')$$);
select t.ok('307 … bốn lần bị từ chối: 2 dòng, tồn không đổi, không còn dấu "chờ lượt"', t.dem_ve(30) = 2 and t.ton('G-V') = (select v + 2 from t.t0) and t.sach() = '', t.dem_ve(30) || ' ' || t.ton('G-V') || ' ' || t.sach());
select t.runs('308 "Vẫn ghi" cho cả câu: ghi', $$select t.ve(30, '[[2,1,304,true],[1,0.5,303,true],[1,0.5,305,true]]')$$); select t.ok('309 … đúng nguồn từng dòng, tồn +4', t.rieng(30) and t.nguon(30) = '1 xưởng 2, 2 kho 2' and t.ton('G-V') = (select v + 4 from t.t0) and t.sach() = '', t.nguon(30) || ' · ' || t.ton('G-V'));
select t.chan('310 Gửi lại cùng mã kèm "Vẫn ghi": vẫn báo đã ghi, không cộng kho', 'HH86_REQ_ID_DONE', $$select t.ve(30, '[[1,0.5,305,true]]')$$); select t.ok('311 …', t.ton('G-V') = (select v + 4 from t.t0), t.ton('G-V')::text);
select t.dv(31); update t.t0 set v = t.ton('G-V'); select t.runs('312 App cũ, không có mã, hai dòng khác nguồn một câu', $$select t.ve(31, '[[2,1],[1,1]]')$$); select t.ok('313 … đúng nguồn, tồn +2', t.rieng(31) and t.nguon(31) = '1 xưởng 1, 2 kho 1' and t.ton('G-V') = (select v + 2 from t.t0), t.nguon(31) || ' · ' || t.ton('G-V'));
select t.runs('314 App mới, từng dòng một', $$select t.ve(31, '[[1,1,310,true]]'), t.ve(31, '[[2,1,311,true]]')$$); select t.ok('315 … đúng nguồn, tồn +4', t.rieng(31) and t.nguon(31) = '1 xưởng 2, 2 kho 2' and t.ton('G-V') = (select v + 4 from t.t0), t.nguon(31) || ' · ' || t.ton('G-V'));
select t.runs('316 Bỏ một dòng có mã lần ghi', $$update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where req_id = t.a(310)$$); select t.ok('317 … tồn +3', t.ton('G-V') = (select v + 3 from t.t0), t.ton('G-V')::text);

-- 4. Tự kiểm sau tất cả ----------------------------------------------------------------------------------------------------------------------------------
select t.vai(null);
create function t.tk() returns text language sql security definer as $$ select (j ->> 'ket_qua') || coalesce((select string_agg(' ' || x.k || '=' || coalesce(x.v ->> 'so_loi', 'null'), '') from jsonb_each(j -> 'dieu') x(k, v) where x.v ->> 'so_loi' is distinct from '0'), '') from public.hh86_tu_kiem() j $$;
select t.ok('401 Tự kiểm mỗi đêm: không điều nào có lỗi', t.tk() !~ '=[1-9]', t.tk());
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end, name, detail from t.results where not ok order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
