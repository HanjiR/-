-- HH86 Food — Chuyển kg gửi cùng giao thiếu, trả hàng, giao nhầm, đổi giá: mọi thứ tự bản ghi ra cùng số (lỗi Codex nêu khi soát f7c470b, chủ DUYỆT sửa 27/12/2026).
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
create function t.so(n integer) returns text language sql security definer as $$ select b.goods_due || ' ' || b.surcharge_due || ' ' || b.total_outstanding || ' ' || (p.j ->> 'total') || ' ' || (p.j ->> 'lines_match')
  from (select public.hh86_phieu(t.d(n)) as j offset 0) p, public.receivable_balances b where b.order_id = t.d(n) and b.source_kind = 'order' and b.voided_at is null $$;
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
select t.vai(null);
-- Mọi loại bản ghi trong MỘT câu INSERT, cùng req_id. x: [[dòng, loại, số kg hoặc tiền, sản phẩm, đơn giá]]; mã bản ghi ngẫu nhiên.
create function t.nhom(x jsonb, st text default 'approved', rq uuid default gen_random_uuid(), ng text default null) returns void language plpgsql as $$ begin perform t.tach();
  insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, goods_change, reason, status, nguon, base_qty, base_goods)
    select rq, t.l((e ->> 0)::int), e ->> 1, case when e ->> 1 <> 'price_change' then coalesce(e ->> 3, l.sku) end, case when e ->> 1 <> 'price_change' then coalesce((e ->> 4)::bigint, l.unit_price) end,
           case when e ->> 1 <> 'price_change' then (e ->> 2)::numeric end, case when e ->> 1 = 'price_change' then (e ->> 2)::bigint end, 'Lý do giả', st, case when e ->> 1 = 'entry_fix' then ng end, g.q, g.v
      from jsonb_array_elements(x) with ordinality y(e, i) join public.order_lines l on l.id = t.l((e ->> 0)::int) cross join lateral t.goc((e ->> 0)::int) g order by i; end $$;
create function t.hoan_vi(x jsonb) returns setof jsonb language sql immutable as $$
  with recursive r(da, con) as (select '[]'::jsonb, x union all select da || jsonb_build_array(con -> i), con - i from r, generate_series(0, jsonb_array_length(con) - 1) i where jsonb_array_length(con) > 0) select da from r where jsonb_array_length(con) = 0 $$;
-- dòng k của đơn n thay cho dòng k
create function t.vao(n int, x jsonb) returns jsonb language sql immutable as $$ select jsonb_agg(jsonb_set(e, '{0}', to_jsonb(n * 10 + (e ->> 0)::int)) order by i) from jsonb_array_elements(x) with ordinality y(e, i) $$;
create function t.don2(n integer, qs numeric[], p bigint, disc bigint, dg bigint, kh uuid default '10000000-0000-0000-0000-000000000001') returns void language plpgsql as $$ begin
  insert into public.orders (id, customer_id, status, delivery_on, surcharge_bp, discount_total) values (t.d(n), kh, 'draft', private.vn_today(), 450, disc);
  for i in 1 .. array_length(qs, 1) loop insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + i), t.d(n), 'L4-K', qs[i], p, 'manual'); end loop;
  update public.orders set status = 'confirmed' where id = t.d(n); perform t.giao(n);
  if dg <> 0 then insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (t.l(n * 10 + 1), 'price_change', dg, 'Giả', 'approved'); end if; end $$;
create function t.nv(n int, kind text) returns void language sql as $$ update public.order_adjustments a set status = 'approved' from public.order_lines l where l.id = a.order_line_id and l.order_id = t.d(n) and a.kind = $2 and a.status = 'pending' $$;
-- MÔ HÌNH ĐỘC LẬP (không gọi hàm nào của máy chủ): giá thực từng dòng, chuyển kg trước (tiền phần thêm = tiền phần bớt), rồi mới tới việc kia.
-- qs, vs: số kg và tiền từng dòng trước lần gửi; tu → den: chuyển c kg; việc: loại, dòng, số. Trả về tiền hàng của đơn, đã làm tròn như phiếu.
create function t.mo_hinh(qs numeric[], vs numeric[], tu int, den int, c numeric, loai text, dong int, so numeric) returns bigint language plpgsql immutable as $$ declare m numeric; v0 numeric := vs[tu]; q0 numeric := qs[tu]; begin
  m := vs[tu] - round(vs[tu] * (qs[tu] - c) / qs[tu]); vs[tu] := vs[tu] - m; qs[tu] := qs[tu] - c; vs[den] := vs[den] + m; qs[den] := qs[den] + c;
  if loai = 'price_change' then vs[dong] := vs[dong] + so; elsif dong = tu then vs[dong] := round(v0 * (q0 - c - so) / q0);   -- bớt tiếp cùng dòng: tính từ cùng một gốc, bớt một lần hay hai lần ra cùng số
  else vs[dong] := round(vs[dong] * (qs[dong] - so) / qs[dong]); end if;
  return (select sum(x) from unnest(vs) x) + case when loai = 'wrong_item' then so * 45000 else 0 end; end $$;
create function t.tk() returns text language sql security definer as $$ select (j ->> 'ket_qua') || coalesce((select string_agg(' ' || x.k || '=' || coalesce(x.v ->> 'so_loi', 'null'), '') from jsonb_each(j -> 'dieu') x(k, v) where x.v ->> 'so_loi' is distinct from '0'), '') from (select public.hh86_tu_kiem()::jsonb j) z $$;
grant execute on all functions in schema t to authenticated;
select t.vai(:O); insert into public.products (sku, name, base_unit) values ('L4-K', 'Hàng giả không kho', 'kg'), ('L4-N', 'Hàng giả nhầm', 'kg');

-- ==== 1. Ca Codex, có kho, hai xưởng: sáu thứ tự; rồi thay giao thiếu bằng trả hàng, giao nhầm =====================
do $$ declare h jsonb; c record; n int := 300; u int; r text; begin
  for c in select * from (values ('giao thiếu', '[1,"short",-1]', '3420000 153900 3573900 3573900 true'), ('trả hàng', '[1,"return",-1]', '3420000 153900 3573900 3573900 true')) x(ten, viec, mong) loop
    r := '';
    for h in select t.hoan_vi(jsonb_build_array('[1,"entry_fix",1]'::jsonb, '[2,"entry_fix",-1]'::jsonb, c.viec::jsonb)) loop
      n := n + 1; u := 2 * n; perform t.ncc(u), t.ncc(u + 1); perform t.codex(n, u); perform t.nhom(t.vao(n, h), 'approved', gen_random_uuid(), 'xuong');
      if t.so(n) <> c.mong or t.no(u + 1) <> 270000 or t.no(u) <> (case when c.viec like '%short%' then 320000 else 400000 end) or t.kg(n) <> 7 then r := r || format(' [%s: %s, nợ xưởng %s %s]', h, t.so(n), t.no(u), t.no(u + 1)); end if;
    end loop;
    perform t.ok('4. Ca Codex, chuyển 1 kg và ' || c.ten || ' 1 kg: 6 thứ tự đều nợ 3.573.900, hai xưởng đúng', r = '', r);
  end loop;
  -- phần thiếu ở dòng BỚT: dòng B còn 3 kg × 500.000, thiếu 1 kg là 500.000
  r := ''; for h in select t.hoan_vi('[[1,"entry_fix",1],[2,"entry_fix",-1],[2,"short",-1]]') loop
    n := n + 1; u := 2 * n; perform t.ncc(u), t.ncc(u + 1); perform t.codex(n, u); perform t.nhom(t.vao(n, h), 'approved', gen_random_uuid(), 'xuong');
    if t.so(n) <> '3400000 153000 3553000 3553000 true' or t.no(u) <> 400000 or t.no(u + 1) <> 180000 then r := r || format(' [%s: %s %s %s]', h, t.so(n), t.no(u), t.no(u + 1)); end if; end loop;
  perform t.ok('4. Thiếu ở dòng bớt: 6 thứ tự đều 3.553.000', r = '', r);
end $$;
select t.ok('4. Bất biến kho, đơn', t.bat_bien() = '', t.bat_bien());

-- ==== 2. Không kho: so với mô hình; hai và ba dòng, bốn loại việc, từng dòng, mọi thứ tự, chiết khấu, kg lẻ, giá lẻ ==
select t.vai(null); analyze; select t.vai(:O);   -- chỉ để chạy nhanh
do $$ declare c record; h jsonb; k int := 0; n int; g0 numeric[]; q0 numeric[]; mong bigint; ra text; r text; x jsonb; so numeric; tong int := 0; begin
  for c in select * from (values ('short'), ('return'), ('wrong_item'), ('price_change')) l(loai), (values (0::bigint, -54321::bigint), (77777, 43210), (500009, 0)) d(disc, dg),
                         (values (array[4, 3]::numeric[], 1, 2, 0.333), (array[4, 3]::numeric[], 2, 1, 1.5), (array[4, 3, 2.25]::numeric[], 3, 1, 0.5)) q(qs, tu, den, c), generate_series(1, 3) dong loop
    continue when c.dong > array_length(c.qs, 1);
    r := ''; so := case when c.loai = 'price_change' then -30001 else 0.7 end;
    x := jsonb_build_array(jsonb_build_array(c.tu, 'entry_fix', -c.c), jsonb_build_array(c.den, 'entry_fix', c.c), jsonb_build_array(c.dong, c.loai, case when c.loai = 'price_change' then so else -so end));
    if c.loai = 'wrong_item' then x := x || jsonb_build_array(jsonb_build_array(c.dong, 'wrong_item', so, 'L4-N', 45000)); end if;
    for h in select * from t.hoan_vi(x) z order by md5(z::text || c.disc) limit 2 loop
      k := k + 1; n := 1000 + k; tong := tong + 1; perform t.don2(n, c.qs, 100001, c.disc, c.dg);
      select array_agg(g.q order by i), array_agg(g.v - private.line_discount(t.l(n * 10 + i)) order by i) into q0, g0 from generate_series(1, array_length(c.qs, 1)) i cross join lateral t.goc(n * 10 + i) g;
      mong := t.mo_hinh(q0, g0, c.tu, c.den, c.c, c.loai, c.dong, so);
      perform t.nhom(t.vao(n, h)); ra := t.so(n);
      if ra not like mong || ' ' || round(mong * 0.045) || ' ' || (mong + round(mong * 0.045)) || ' %true' then r := r || format(' [%s %s: %s, mô hình %s]', c.disc, h, ra, mong); end if;
    end loop;
    if r <> '' then perform t.ok(format('4. %s dòng %s, chiết khấu %s', c.loai, c.dong, c.disc), false, left(r, 600)); end if;
  end loop;
  perform t.ok(format('4. %s lần gửi không kho khớp mô hình độc lập, phiếu khớp', tong), not exists (select 1 from t.results where not ok and name like '4. % chiết khấu %')); end $$;

-- ==== 3. Nhiều việc trong một lần gửi: mọi thứ tự ra cùng số ===========================================================
select t.vai(null); analyze; select t.vai(:O);   -- chỉ để chạy nhanh
do $$ declare c record; h jsonb; k int := 0; n int; w text; ra text; r text; begin
  for c in select * from (values ('thiếu và trả cùng dòng', '[[1,"entry_fix",0.75],[2,"entry_fix",-0.75],[1,"short",-0.5],[1,"return",-1.25]]'), ('thiếu ở dòng thêm, trả ở dòng bớt', '[[1,"entry_fix",1],[2,"entry_fix",-1],[1,"short",-1],[2,"return",-0.5]]'),
      ('chuyển qua ba dòng', '[[1,"entry_fix",1],[2,"entry_fix",-0.4],[3,"entry_fix",-0.6],[1,"short",-2]]'), ('một bớt hai thêm, đổi giá dòng khác', '[[1,"entry_fix",-1],[2,"entry_fix",0.4],[3,"entry_fix",0.6],[2,"price_change",-20000]]'),
      ('thiếu hết dòng thêm', '[[1,"entry_fix",0.5],[2,"entry_fix",-0.5],[1,"short",-4],[2,"return",-1]]'), ('chuyển hết dòng bớt rồi trả', '[[1,"entry_fix",3],[2,"entry_fix",-3],[1,"return",-2],[3,"short",-1]]')) x(ten, viec), (values (77777::bigint)) d(disc) loop
    w := null; r := '';
    for h in select t.hoan_vi(c.viec::jsonb) loop k := k + 1; n := 3000 + k; perform t.don2(n, array[4, 3, 2], 100001, c.disc, -54321); perform t.nhom(t.vao(n, h)); ra := t.so(n);
      if w is not null and w <> ra then r := r || format(' [%s: %s khác %s]', h, ra, w); end if; w := coalesce(w, ra); end loop;
    perform t.ok(format('4. %s, chiết khấu %s: 24 thứ tự ra cùng số', c.ten, c.disc), r = '' and w like '%true', w || left(r, 600)); end loop;
  -- Đổi giá và giao thiếu cùng dòng: hai việc này với nhau vẫn theo thứ tự gửi như trước (không phải do chuyển kg). Mỗi chiều đúng một số.
  for c in select * from (values ('đổi giá trước thiếu', 4), ('thiếu trước đổi giá', 3)) x(ten, dau) loop w := null; r := '';
    for h in select z from t.hoan_vi('[[1,"entry_fix",1],[2,"entry_fix",-1],[1,"short",-1],[1,"price_change",-50000]]') z loop
      continue when ((select min(i) from jsonb_array_elements(h) with ordinality y(e, i) where e ->> 1 = 'price_change') < (select min(i) from jsonb_array_elements(h) with ordinality y(e, i) where e ->> 1 = 'short')) <> (c.dau = 4);
      k := k + 1; n := 3000 + k; perform t.don2(n, array[4, 4], 500000, 0, -100000); perform t.nhom(t.vao(n, h)); ra := t.so(n); if w is not null and w <> ra then r := r || format(' [%s: %s khác %s]', h, ra, w); end if; w := coalesce(w, ra); end loop;
    perform t.ok('4. Chuyển, thiếu, đổi giá: ' || c.ten || ', 12 thứ tự ra cùng số', r = '' and w like case c.dau when 4 then '3380000 %' else '3370000 %' end, w || left(r, 500)); end loop; end $$;

-- ==== 4. Đã trả một phần, trả đủ rồi thành trả dư ===================================================================
select t.vai(null); insert into public.customers (id, code, name, group_code, owner_id, phone, status) select ('10000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'T-1' || lpad(i::text, 2, '0'), 'Khách giả ' || i, 't_rest', :A, '0900 000 1' || lpad(i::text, 2, '0'), 'active' from generate_series(1, 12) i; select t.vai(:O);
create function t.kt(n int, k uuid) returns text language sql security definer as $$ select (select sum(total_outstanding) from public.receivable_balances where order_id = t.d(n)) || ' ' || coalesce((select sum(credit) from public.customer_credits where customer_id = k), 0) $$;
grant execute on all functions in schema t to authenticated;
do $$ declare h jsonb; i int := 0; n int; k uuid; r text := ''; tr bigint; begin
  for h in select t.hoan_vi('[[1,"entry_fix",1],[2,"entry_fix",-1],[1,"short",-1]]') loop foreach tr in array array[1000000, 4075500]::bigint[] loop
    i := i + 1; n := 4000 + i; k := ('10000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid; perform t.don2(n, array[4, 4], 500000, 0, -100000, k);
    insert into public.payments (customer_id, amount, method, status) values (k, tr, 'cash', 'confirmed'); perform t.nhom(t.vao(n, h));
    if t.kt(n, k) <> (case when tr = 1000000 then '2573900 0' else '0 501600' end) then r := r || format(' [%s %s: %s]', tr, h, t.kt(n, k)); end if; end loop; end loop;
  perform t.ok('4. Đã trả 1.000.000: còn 2.573.900. Đã trả đủ 4.075.500: hết nợ, dư đúng 501.600. Mọi thứ tự', r = '', r); end $$;

-- ==== 5. Bán hàng gửi chờ duyệt, duyệt muộn; gửi lại; lần gửi không có chuyển kg ====================================
select t.vai(null); analyze; select t.vai(:O);   -- chỉ để chạy nhanh
do $$ declare h jsonb; i int := 0; n int; r text := ''; r2 text := ''; begin
  for h in select t.hoan_vi('[[1,"entry_fix",1],[2,"entry_fix",-1],[1,"short",-1]]') loop
    i := i + 1; n := 5000 + i; perform t.don2(n, array[4, 4], 500000, 0, -100000); perform t.nhom(t.vao(n, h), 'pending'); perform t.nv(n, 'entry_fix'); perform t.nv(n, 'short'); if t.so(n) <> '3420000 153900 3573900 3573900 true' then r := r || h || t.so(n); end if;
    n := 5100 + i; perform t.don2(n, array[4, 4], 500000, 0, -100000); perform t.nhom(t.vao(n, h), 'pending'); perform t.nv(n, 'short'); perform t.nv(n, 'entry_fix'); if t.so(n) <> '3425000 154125 3579125 3579125 true' then r2 := r2 || h || t.so(n); end if; end loop;
  perform t.ok('4. Chờ duyệt, duyệt chuyển kg trước: 6 thứ tự gửi đều 3.573.900', r = '', r); perform t.ok('4. Chờ duyệt, duyệt giao thiếu trước rồi chuyển kg: theo thứ tự duyệt như trước, không sửa số đã duyệt', r2 = '', r2); end $$;
select t.don2(5200, array[4, 4], 500000, 0, -100000); select t.nhom(t.vao(5200, '[[1,"entry_fix",1],[2,"entry_fix",-1],[1,"short",-1]]'), 'approved', t.op(5200));
select t.chan('4. Gửi lại cùng req_id: báo đã ghi', 'HH86_REQ_ID_DONE', $$select t.nhom(t.vao(5200, '[[1,"entry_fix",1],[2,"entry_fix",-1],[1,"short",-1]]'), 'approved', t.op(5200))$$);
select t.chan('4. Gửi lại cùng req_id, số khác: từ chối', 'HH86_REQ_ID_CONFLICT', $$select t.nhom(t.vao(5200, '[[1,"entry_fix",2],[2,"entry_fix",-2],[1,"short",-1]]'), 'approved', t.op(5200))$$);
select t.ok('4. Sau khi gửi lại: vẫn 3.573.900, ba bản ghi', t.so(5200) = '3420000 153900 3573900 3573900 true' and (select count(*) from public.order_adjustments where req_id = t.op(5200)) = 3, t.so(5200));
select t.chan('4. Bản ghi đã duyệt vẫn khóa: không sửa tay được giờ', 'HH86_ADJUSTMENT_LOCKED', $$update public.order_adjustments set approved_at = now() where req_id = t.op(5200)$$);
select t.chan('4. … và tiền', 'HH86_ADJUSTMENT_LOCKED', $$update public.order_adjustments set goods_change = 1 where req_id = t.op(5200)$$);
select t.don2(5300, array[4, 4], 500000, 0, -100000), t.don2(5301, array[4, 4], 500000, 0, -100000); select t.nhom(t.vao(5300, '[[1,"short",-1],[1,"price_change",-50000]]')), t.nhom(t.vao(5301, '[[1,"price_change",-50000],[1,"short",-1]]'));
select t.ok('4. Không có chuyển kg: thiếu và đổi giá vẫn theo thứ tự gửi như trước', t.so(5300) like '3375000 %' and t.so(5301) like '3387500 %', t.so(5300) || ' | ' || t.so(5301));

-- ==== 6. Ngẫu nhiên: một lần gửi 3 tới 6 bản ghi, đảo thứ tự năm lần; rồi thêm một lần chuyển nữa =======================
select t.vai(null); analyze; select t.vai(:O);   -- chỉ để chạy nhanh
do $$ declare i int; j int; n int; x jsonb; h jsonb; w text; ra text; r text := ''; c numeric; u int; d int; qs numeric[] := array[6, 5, 4]; bo int := 0; begin perform setseed(0.41);
  for i in 1 .. 16 loop
    u := 1 + floor(random() * 3)::int; d := 1 + (u + floor(random() * 2)::int) % 3; if d = u then d := 1 + u % 3; end if; c := round((0.001 + random() * 1.5)::numeric, 3);
    x := jsonb_build_array(jsonb_build_array(u, 'entry_fix', -c), jsonb_build_array(d, 'entry_fix', c));
    for j in 1 .. 1 + i % 3 loop x := x || jsonb_build_array(jsonb_build_array(1 + floor(random() * 3)::int, (array['short', 'return'])[1 + floor(random() * 2)::int], -round((0.001 + random())::numeric, 3))); end loop;
    if i % 4 = 0 then x := x || jsonb_build_array(jsonb_build_array(d, 'wrong_item', -0.5), jsonb_build_array(d, 'wrong_item', 0.5, 'L4-N', 45001)); end if;
    w := null;
    for j in 1 .. 3 loop n := 6000 + i * 10 + j; select jsonb_agg(e order by random()) into h from jsonb_array_elements(x) e; perform t.don2(n, qs, 100001, (i % 3) * 77777, (i % 5 - 2) * 21001);
      begin perform t.nhom(t.vao(n, h)); perform t.nhom(t.vao(n, '[[2,"entry_fix",0.5],[1,"entry_fix",-0.5]]')); exception when others then r := r || format(' [%s: %s]', h, sqlerrm); continue; end;
      ra := t.so(n); if w is not null and w <> ra then r := r || format(' [%s: %s khác %s]', h, ra, w); end if; w := coalesce(w, ra); if ra not like '%true' then r := r || ' phiếu lệch ' || h; end if; end loop; end loop;
  perform t.ok('4. 16 lần gửi ngẫu nhiên × 3 thứ tự: cùng số, phiếu khớp', r = '', left(r, 900)); end $$;
select t.vai(null); select t.ok('4. Tự kiểm: đạt sau mọi việc trên', t.tk() = 'dat', t.tk());

\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
