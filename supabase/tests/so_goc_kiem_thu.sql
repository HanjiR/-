-- HH86 Food — Máy chủ so số gốc, mã lần ghi cho cước và hàng hoàn về, giao thẳng phải nói rõ nguồn (chủ DUYỆT 27/12/2026; migration 20261227100000, 200000, 300000).
-- Mỗi mục "máy khác vừa sửa" trượt trên mã trước đợt này. CHỈ chạy trên cơ sở dữ liệu thử, dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối.
-- Hai kết nối cùng lúc: supabase/tests/dong_thoi/chay.sh.
begin;
create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
create function t.vai(uid uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true); if uid is null then execute 'reset role'; else execute 'set local role authenticated'; end if; end $$;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql security definer as $$ insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail) $$;
create function t.runs(name text, stmt text) returns void language plpgsql as $$ declare n integer; begin execute stmt; get diagnostics n = row_count; perform t.ok(name, n > 0, 'không trúng dòng nào'); exception when others then perform t.ok(name, false, sqlerrm); end $$;
create function t.chan(name text, code text, stmt text) returns void language plpgsql as $$ begin execute stmt; perform t.ok(name, false, 'không lỗi'); exception when others then perform t.ok(name, sqlerrm = code or sqlstate = code, sqlstate || ' ' || sqlerrm); end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'), ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang@vidu.test'), ('00000000-0000-0000-0000-00000000000d', 'marketing@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'), ('00000000-0000-0000-0000-00000000000b', 'Kế toán (giả)', 'accountant'),
  ('00000000-0000-0000-0000-00000000000c', 'Bán hàng (giả)', 'sales'), ('00000000-0000-0000-0000-00000000000d', 'Marketing (giả)', 'marketing');
\set O '''00000000-0000-0000-0000-00000000000a'''
\set K '''00000000-0000-0000-0000-00000000000b'''
\set A '''00000000-0000-0000-0000-00000000000c'''
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values
  ('10000000-0000-0000-0000-000000000001', 'T-01', 'Khách giả 1', 't_rest', :A, '0900 000 001', 'active'), ('10000000-0000-0000-0000-000000000002', 'T-02', 'Khách giả 2', 't_rest', null, '0900 000 002', 'active');
insert into public.products (sku, name, base_unit) values ('T-A', 'Hàng giả A', 'kg'), ('T-B', 'Hàng giả B', 'kg'), ('T-X', 'Hàng giả X', 'kg');
create function t.d(n integer) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.l(n integer) returns uuid language sql immutable as $$ select ('30000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.op(n integer) returns uuid language sql immutable as $$ select ('70000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- Đơn n: dòng n*10+1 là A 5 kg × 100.000, dòng n*10+2 là B 2 kg × 120.000, giá vốn 80.000.
create function t.don(n integer, giao boolean default false, kh integer default 1, a text default 'T-A', b text default 'T-B') returns void language plpgsql security definer as $$ begin
  insert into public.orders (id, customer_id, status, shipping_payer, delivery_on) values (t.d(n), ('10000000-0000-0000-0000-00000000000' || kh)::uuid, 'confirmed', 'shop', private.vn_today());
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + 1), t.d(n), a, 5, 100000, 'manual'), (t.l(n * 10 + 2), t.d(n), b, 2, 120000, 'manual');
  insert into public.order_line_costs (order_line_id, unit_cost, source) values (t.l(n * 10 + 1), 80000, 'owner'), (t.l(n * 10 + 2), 80000, 'owner');
  if giao then update public.orders set status = 'delivered' where id = t.d(n); end if; end $$;
-- Số gốc như app gửi, theo đơn lúc gọi. ks: các khóa lấy.
create function t.goc(n integer, variadic ks text[]) returns jsonb language sql security definer as $$
  select jsonb_object_agg(k, v) from (select 'tong' as k, to_jsonb(o.grand_total) as v from public.orders o where o.id = t.d(n) union all select 'chiet_khau', to_jsonb(discount_total) from public.orders where id = t.d(n)
    union all select 'cuoc', coalesce(to_jsonb(shipping_cost), 'null') from public.orders where id = t.d(n) union all select 'ngay', to_jsonb(delivery_on) from public.orders where id = t.d(n)
    union all select 'ly_do_ngay', coalesce(to_jsonb(delivery_date_reason), 'null') from public.orders where id = t.d(n) union all select 'trang_thai', to_jsonb(status) from public.orders where id = t.d(n)
    union all select 'dong', jsonb_agg(jsonb_build_object('id', l.id, 'sku', l.sku, 'qty', (l.qty_ordered + coalesce((select sum(qty_change) from public.order_adjustments a where a.order_line_id = l.id and a.status in ('approved', 'pending')), 0))::text,
        'goods', l.line_amount + coalesce((select sum(goods_change) from public.order_adjustments a where a.order_line_id = l.id and a.status in ('approved', 'pending')), 0))) from public.order_lines l where l.order_id = t.d(n) and removed_at is null
    union all select 'gia_von', jsonb_object_agg(l.id, (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id order by c.id desc limit 1)) from public.order_lines l where l.order_id = t.d(n) and removed_at is null) x where k = any (ks) $$;
create function t.sq(n integer) returns text language sql security definer as $$ select string_agg(trim_scale(qty_ordered) || 'x' || unit_price, ' ' order by id) from public.order_lines where order_id = t.d(n) and removed_at is null $$;
create function t.st(n integer) returns text language sql security definer as $$ select status from public.orders where id = t.d(n) $$;
create function t.gv(line integer) returns text language sql security definer as $$ select unit_cost::text from public.order_line_costs where order_line_id = t.l(line) order by id desc limit 1 $$;
-- Máy khác (quản trị, không qua chốt số gốc) sửa số lượng một dòng; hoặc điều chỉnh đơn đã giao.
create function t.khac(line integer, q numeric, p bigint default null) returns void language sql security definer as $$ update public.order_lines set qty_ordered = q, unit_price = coalesce(p, unit_price) where id = t.l(line) $$;
create function t.thieu(line integer, q numeric, st text default 'approved') returns void language sql security definer as $$ insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values (t.l(line), 'short', -q, 'Giả', st) $$;
create table t.g (k text primary key, v jsonb);
create function t.nho(k text, v jsonb) returns void language sql security definer as $$ insert into t.g values (k, v) on conflict (k) do update set v = excluded.v $$;
create function t.g(k text) returns jsonb language sql stable security definer as $$ select v from t.g where g.k = $1 $$;
grant usage, create on schema t to authenticated; grant execute on all functions in schema t to authenticated;

-- 1. App cũ (9cd7d82) không gửi số gốc: mọi lệnh ghi như trước, kể cả khi máy khác vừa sửa ------------------------------------------------------
select t.don(1); select t.don(2, true); select t.don(3, true); select t.don(4); select t.don(5, true, 2); select t.don(6); select t.vai(:O);
select t.runs('101 App cũ sửa dòng đơn', $$update public.order_lines set qty_ordered = 6 where id = t.l(11)$$);
select t.runs('102 App cũ thêm dòng', $$insert into public.order_lines (order_id, sku, unit, qty_ordered, unit_price, price_source) values (t.d(1), 'T-X', 'kg', 1, 90000, 'manual')$$);
select t.runs('103 App cũ sửa cước, ngày giao', $$update public.orders set shipping_cost = 30000, delivery_on = private.vn_today() + 1 where id = t.d(1)$$);
select t.runs('104 App cũ ghi giá vốn', $$insert into public.order_line_costs (order_line_id, unit_cost, note) values (t.l(11), 81000, null)$$);
select t.runs('105 App cũ bấm Đã giao', $$update public.orders set status = 'delivered' where id = t.d(1)$$);
select t.runs('106 App cũ đối chiếu Khớp', $$insert into public.balance_checks (customer_id, result) values ('10000000-0000-0000-0000-000000000001', 'ok')$$);
select t.ok('107 App cũ trả hàng (7 tham số, gọi theo tên)', (public.hh86_ghi_tra_hang(p_id => t.op(1), p_line => t.l(21), p_qty => 1, p_reason => 'Giả', p_code => 'other', p_status => 'approved', p_ship => null) ->> 'status') = 'approved');
select t.ok('108 App cũ hủy giao (8 tham số, gọi theo tên)', (public.hh86_ghi_huy_giao(p_id => t.op(2), p_order => t.d(3), p_kind => 'undo_delivery', p_reason => 'Giả', p_code => 'other', p_cancel_kind => null, p_status => 'approved', p_ship => null) ->> 'status') = 'approved' and t.st(3) = 'confirmed');
select t.runs('109 App cũ hủy đơn', $$update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'before_delivery' where id = t.d(4)$$);
select t.runs('110 App cũ ghi cước gửi/hoàn, hai lần giống nhau vẫn ghi', $$insert into public.return_shippings (order_id, payer_case, amount, method) values (t.d(4), 'shop_absorbed', 20000, 'cash'), (t.d(4), 'shop_absorbed', 20000, 'cash')$$);
select t.runs('111 App cũ ghi hàng hoàn về', $$insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition) values (t.d(2), t.l(21), t.op(1), 0.4, 'resell')$$);
select t.runs('112 … dòng thứ hai giống hệt vẫn ghi như trước', $$insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition) values (t.d(2), t.l(21), t.op(1), 0.4, 'resell')$$);
select t.ok('113 Mỗi hàm chỉ còn một bản (lệnh gọi của app cũ không mơ hồ)', (select count(*) = 4 and count(distinct proname) = 4 from pg_proc where proname in ('hh86_ghi_tra_hang', 'hh86_ghi_huy_giao', 'hh86_kho_sua_gia_lo', 'hh86_ncc_gia')));
select t.ok('114 Người chưa đăng nhập không gọi được bốn hàm', (select bool_and(not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute')) from pg_proc where proname in ('hh86_ghi_tra_hang', 'hh86_ghi_huy_giao', 'hh86_kho_sua_gia_lo', 'hh86_ncc_gia')));

-- 2. Sửa đơn (A1, B11) --------------------------------------------------------------------------------------------------------------------------
select t.vai(null); select t.don(10); select t.nho('10', t.goc(10, 'dong')); select t.khac(101, 7); select t.vai(:O);
select t.chan('201 A1: máy khác vừa đổi A thành 7 kg, máy này đổi giá: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.order_lines set unit_price = 110000, so_goc = t.g('10') where id = t.l(101)$$);
select t.chan('202 B11: thêm dòng khi đơn đã khác: từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_lines (order_id, sku, unit, qty_ordered, unit_price, price_source, so_goc) values (t.d(10), 'T-X', 'kg', 1, 90000, 'manual', t.g('10'))$$);
select t.ok('203 … không đổi gì', t.sq(10) = '7x100000 2x120000', t.sq(10));
select t.nho('10', t.goc(10, 'dong')); select t.runs('204 Đã xem số mới: đổi giá được, giữ 7 kg', $$update public.order_lines set unit_price = 110000, so_goc = t.g('10') where id = t.l(101)$$);
select t.ok('205 … 7 kg × 110.000', t.sq(10) = '7x110000 2x120000', t.sq(10));
select t.nho('10', t.goc(10, 'dong')); select t.runs('206 Thêm dòng X', $$insert into public.order_lines (order_id, sku, unit, qty_ordered, unit_price, price_source, so_goc) values (t.d(10), 'T-X', 'kg', 1, 90000, 'manual', t.g('10'))$$);
select t.chan('207 B11: lần thêm trước đến muộn, gửi lại với số gốc cũ: không thành hai dòng', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_lines (order_id, sku, unit, qty_ordered, unit_price, price_source, so_goc) values (t.d(10), 'T-X', 'kg', 1, 90000, 'manual', t.g('10'))$$);
select t.ok('208 … chỉ một dòng X', (select count(*) = 1 from public.order_lines where order_id = t.d(10) and sku = 'T-X'));
select t.nho('10', t.goc(10, 'dong', 'chiet_khau')); select t.vai(null); update public.orders set discount_total = 50000 where id = t.d(10); select t.vai(:O);
select t.chan('209 A1: máy khác vừa ghi chiết khấu: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set discount_total = 10000, so_goc = t.g('10') where id = t.d(10)$$);
select t.nho('10', t.goc(10, 'ngay')); select t.vai(null); update public.orders set delivery_on = delivery_on + 3 where id = t.d(10); select t.vai(:O);
select t.chan('210 A1: máy khác vừa đổi ngày giao: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set delivery_on = private.vn_today(), so_goc = t.g('10') where id = t.d(10)$$);
select t.chan('211 Bỏ dòng khi đơn đã khác: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.order_lines set removed_at = now(), so_goc = '{"dong": []}' where id = t.l(102)$$);

-- 3. Đã giao, hủy, cước giao, ngày giao, đưa về chưa giao (B7 đến B10) --------------------------------------------------------------------------
select t.vai(null); select t.don(20); select t.nho('20', t.goc(20, 'tong', 'dong')); select t.khac(201, 4, 125000); select t.vai(:O);
select t.ok('301 Tổng không đổi (5×100.000 và 4×125.000) nhưng hàng đã khác', (t.g('20') -> 'tong') = (t.goc(20, 'tong') -> 'tong'));
select t.chan('302 B7: Đã giao: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set status = 'delivered', so_goc = t.g('20') where id = t.d(20)$$);
select t.chan('303 B9: hủy đơn: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'before_delivery', so_goc = t.g('20') where id = t.d(20)$$);
select t.ok('304 … đơn vẫn chưa giao, chưa hủy', t.st(20) = 'confirmed');
select t.nho('20', t.goc(20, 'cuoc')); select t.vai(null); update public.orders set shipping_cost = 25000 where id = t.d(20); select t.vai(:O);
select t.chan('305 B10: máy khác vừa ghi cước giao: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set shipping_cost = 40000, so_goc = t.g('20') where id = t.d(20)$$);
select t.nho('20', t.goc(20, 'tong', 'dong')); select t.runs('306 Số đúng thì giao được', $$update public.orders set status = 'delivered', so_goc = t.g('20') where id = t.d(20)$$); select t.ok('307 …', t.st(20) = 'delivered');
select t.nho('20', t.goc(20, 'tong', 'dong')); select t.vai(null); select t.thieu(202, 1); select t.vai(:O);
select t.chan('308 B8: máy khác vừa Giao thiếu, máy này đưa về chưa giao: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select public.hh86_ghi_huy_giao(t.op(20), t.d(20), 'cancel_order', 'Giả', 'other', 'failed_delivery', 'approved', '{"payer_case": "shop_absorbed", "amount": 20000, "method": "cash"}', t.g('20'))$$);
select t.ok('309 … đơn còn Đã giao, không có dòng cước', t.st(20) = 'delivered' and not exists (select 1 from public.return_shippings where order_id = t.d(20)));
select t.nho('20', t.goc(20, 'tong', 'dong')); select t.ok('310 Số đúng thì hủy được', (public.hh86_ghi_huy_giao(t.op(20), t.d(20), 'cancel_order', 'Giả', 'other', 'failed_delivery', 'approved', null, t.g('20')) ->> 'repeat') = 'false' and t.st(20) = 'cancelled');
select t.ok('311 Gửi lại cùng mã sau khi đơn đã đổi: trả kết quả cũ, không báo dữ liệu đã đổi', (public.hh86_ghi_huy_giao(t.op(20), t.d(20), 'cancel_order', 'Giả', 'other', 'failed_delivery', 'approved', null, t.g('20')) ->> 'repeat') = 'true');
select t.vai(null); select t.don(21, true); select t.vai(:O); select public.hh86_ghi_huy_giao(t.op(21), t.d(21), 'undo_delivery', 'Giả', 'other', null, 'approved', null);
select t.nho('21', t.goc(21, 'ngay', 'ly_do_ngay')); select t.runs('312 Đổi ngày giao lần đầu', $$update public.orders set delivery_on = private.vn_today() + 1, delivery_date_reason = 'Khách hẹn', so_goc = t.g('21') where id = t.d(21)$$);
select t.chan('313 B10: máy khác vừa đổi ngày giao: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set delivery_on = private.vn_today() + 2, delivery_date_reason = 'Khác', so_goc = t.g('21') where id = t.d(21)$$);

-- 4. Trả hàng so số gốc (phần còn lại của đợt 26/12) ----------------------------------------------------------------------------------------------
select t.vai(null); select t.don(25, true); select t.thieu(252, 1); select t.vai(:O);
select t.chan('401 Trả B 1 kg theo số cũ 2 kg: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select public.hh86_ghi_tra_hang(t.op(25), t.l(252), 1, 'Giả', 'other', 'approved', null, 2, 240000)$$);
select t.ok('402 Đúng số gốc 1 kg / 120.000: ghi một lần', (public.hh86_ghi_tra_hang(t.op(25), t.l(252), 1, 'Giả', 'other', 'approved', null, 1, 120000) ->> 'repeat') = 'false');
select t.ok('403 Gửi lại y nguyên: trả kết quả cũ', (public.hh86_ghi_tra_hang(t.op(25), t.l(252), 1, 'Giả', 'other', 'approved', null, 1, 120000) ->> 'repeat') = 'true' and (select count(*) = 1 from public.order_adjustments where order_line_id = t.l(252) and kind = 'return'));

-- 5. Giá vốn, duyệt lãi (A2, B5) -------------------------------------------------------------------------------------------------------------------
select t.vai(null); select t.don(30); select t.nho('30', t.goc(30, 'dong', 'gia_von')); insert into public.order_line_costs (order_line_id, unit_cost, source) values (t.l(301), 90000, 'owner'); select t.vai(:O);
select t.chan('501 A2: máy khác vừa ghi giá vốn A 90.000: từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_line_costs (order_line_id, unit_cost, so_goc) values (t.l(302), 85000, t.g('30'))$$);
select t.ok('502 … giá vốn giữ nguyên', t.gv(301) = '90000' and t.gv(302) = '80000', t.gv(301));
select t.nho('30', t.goc(30, 'dong', 'gia_von')); select t.runs('503 Đúng số: ghi hai dòng một lần, số gốc kèm dòng đầu', $$insert into public.order_line_costs (order_line_id, unit_cost, so_goc) values (t.l(301), 91000, t.g('30')), (t.l(302), 85000, null)$$);
select t.nho('30', t.goc(30, 'dong', 'gia_von')); select t.vai(null); insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(303), t.d(30), 'T-X', 1, 90000, 'manual'); select t.vai(:O);
select t.chan('504 B5: máy khác thêm dòng hàng thì chưa duyệt lãi', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set profit_approved_at = now(), so_goc = t.g('30') where id = t.d(30)$$);
select t.ok('505 Dòng chưa có giá vốn: số gốc null', (t.goc(30, 'gia_von') -> 'gia_von' -> t.l(303)::text) = 'null'); select t.nho('30', t.goc(30, 'dong', 'gia_von'));
select t.runs('506 … ghi giá vốn cho dòng đó', $$insert into public.order_line_costs (order_line_id, unit_cost, so_goc) values (t.l(303), 70000, t.g('30'))$$);

select t.vai(null); select t.don(31, true); select t.vai(:O); update public.products set name = name where sku = 'T-A'; select t.nho('31', t.goc(31, 'gia_von'));
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(311), 'entry_fix', 'T-A', 100000, 1, 'Giả', 'approved');
select t.vai(null); insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, adjustment_id) select t.l(311), 'T-A', 99000, 'owner', 'initial', id from public.order_adjustments where order_line_id = t.l(311) and not exists (select 1 from public.order_line_costs c where c.adjustment_id is not null and c.order_line_id = t.l(311)) limit 1; select t.vai(:O);
select t.runs('507 Giá vốn ghi cho điều chỉnh không phải giá vốn của dòng: không từ chối nhầm', $$update public.orders set profit_approved_at = now(), so_goc = t.g('31') where id = t.d(31)$$);

-- 6. Đối chiếu nợ (B6) -------------------------------------------------------------------------------------------------------------------------------
select t.nho('no', jsonb_build_object('no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances where customer_id = '10000000-0000-0000-0000-000000000002')));
select t.runs('601 Ghi Khớp với đúng số nợ đang hiện', $$insert into public.balance_checks (customer_id, result, so_goc) values ('10000000-0000-0000-0000-000000000002', 'ok', t.g('no'))$$);
select t.vai(null); select t.thieu(51, 1); select t.vai(:O);
select t.chan('602 Nợ vừa đổi: từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.balance_checks (customer_id, result, so_goc) values ('10000000-0000-0000-0000-000000000002', 'ok', t.g('no'))$$);
select t.ok('603 … chỉ một lần đối chiếu', (select count(*) = 1 from public.balance_checks where customer_id = '10000000-0000-0000-0000-000000000002'));

-- 7. so_goc không bao giờ được lưu, sai dạng thì từ chối, không dò được số -------------------------------------------------------------------------------
select t.ok('701 Mọi cột so_goc đều trống', not exists (select 1 from public.orders where so_goc is not null union all select 1 from public.order_lines where so_goc is not null union all select 1 from public.order_line_costs where so_goc is not null
  union all select 1 from public.delivery_reversals where so_goc is not null union all select 1 from public.balance_checks where so_goc is not null));
select t.vai(null); select t.ok('702 Nhật ký không có giá trị so_goc', not exists (select 1 from public.audit_log where coalesce(new_data ->> 'so_goc', old_data ->> 'so_goc') is not null)); select t.vai(:O);
select t.chan('703 Khóa lạ', 'HH86_BAD_INPUT', $$update public.orders set shipping_cost = 1, so_goc = '{"tongg": 1}' where id = t.d(6)$$);
select t.chan('704 Rỗng', 'HH86_BAD_INPUT', $$update public.orders set shipping_cost = 1, so_goc = '{}' where id = t.d(6)$$);
select t.chan('705 Không phải đối tượng', 'HH86_BAD_INPUT', $$update public.orders set shipping_cost = 1, so_goc = '[1]' where id = t.d(6)$$);
select t.vai(:A);
select t.chan('706 Bán hàng không dò được giá vốn qua so_goc', '42501', $$update public.orders set delivery_on = private.vn_today() + 1, so_goc = '{"gia_von": {}}' where id = t.d(6)$$);
select t.chan('707 Bán hàng thêm dòng vào đơn của khách không thuộc mình: chỉ lỗi quyền', '42501', $$insert into public.order_lines (order_id, sku, unit, qty_ordered, unit_price, price_source, so_goc) values (t.d(5), 'T-X', 'kg', 1, 1, 'manual', '{"tong": 1}')$$);
select t.chan('708 Bán hàng đối chiếu khách không thuộc mình: chỉ lỗi quyền', '42501', $$insert into public.balance_checks (customer_id, result, so_goc) values ('10000000-0000-0000-0000-000000000002', 'ok', '{"no": 1}')$$);
select t.chan('709 Bán hàng ghi giá vốn: chỉ lỗi quyền', '42501', $$insert into public.order_line_costs (order_line_id, unit_cost, so_goc) values (t.l(61), 1, '{"tong": 1}')$$);
select t.chan('710 Bán hàng xin hủy giao đơn của người khác: không báo dữ liệu đã đổi', '42501', $$select public.hh86_ghi_huy_giao(t.op(70), t.d(5), 'undo_delivery', 'Giả', 'other', null, 'pending', null, '{"tong": 1}')$$);
select t.nho('6', t.goc(6, 'tong', 'dong')); select t.runs('711 Bán hàng giao đơn của mình', $$update public.orders set status = 'delivered', so_goc = t.g('6') where id = t.d(6)$$);
select t.vai(:K); select t.chan('712 Kế toán ghi cước hoàn: chỉ lỗi quyền', '42501', $$insert into public.return_shippings (order_id, payer_case, amount, method, req_id) values (t.d(4), 'shop_absorbed', 20000, 'cash', t.op(71))$$);

-- 8. Mã lần ghi cho cước (A5) ----------------------------------------------------------------------------------------------------------------------------
select t.vai(null); select t.don(40); update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'before_delivery' where id = t.d(40); select t.vai(:O);
create function t.cuoc(op integer, tien bigint, gc text default null) returns text language sql immutable as $$ select format('insert into public.return_shippings (order_id, payer_case, amount, method, note, req_id) values (%L, ''shop_billed'', %s, ''cash'', %L, %L)', t.d(40), tien, gc, t.op(op)) $$;
select t.runs('801 Ghi cước', t.cuoc(80, 30000)); select t.chan('802 Gửi lại sau 504: đã ghi rồi', 'HH86_REQ_ID_DONE', t.cuoc(80, 30000, ' ')); select t.chan('803 Cùng mã, khác số tiền', 'HH86_REQ_ID_CONFLICT', t.cuoc(80, 31000));
select t.ok('804 Một dòng cước, một khoản nợ phí 30.000', (select count(*) = 1 from public.return_shippings where order_id = t.d(40)) and (select count(*) = 1 and sum(total_amount) = 30000 from public.receivables where order_id = t.d(40) and source_kind = 'fee'));
select t.runs('805 Lần ghi khác (mã khác, số tiền khác) thì vẫn ghi; giống hệt thì bị hỏi, xem cuoc_nghi_trung_kiem_thu.sql', t.cuoc(81, 31000));
select t.chan('806 Mã lần ghi không sửa được', 'HH86_SHIPPING_LOCKED', $$update public.return_shippings set req_id = null where req_id = t.op(80)$$);

-- 9. Hàng hoàn về ghi trùng (B12) ------------------------------------------------------------------------------------------------------------------------
select public.hh86_kho_bat(t.op(90), 'T-X', '[{"qty": 10, "cost": 50000}]'); select t.vai(null); select t.don(50, true, 1, 'T-X', 'T-B'); select t.vai(:O); select public.hh86_ghi_tra_hang(t.op(91), t.l(501), 4, 'Giả', 'other', 'approved', null);
create function t.ve(op integer, q numeric, ok boolean default false, c text default 'resell') returns text language sql immutable as $$ select format('insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer, req_id, dup_ok) values (%L, %L, %L, %s, %L, %L, %L, %L)', t.d(50), t.l(501), t.op(91), q, c, case c when 'discard' then 'shop' end, t.op(op), ok) $$;
create function t.ton() returns numeric language sql as $$ select ton from public.hh86_kho_ton() where sku = 'T-X' $$;
select t.ok('901 Tồn X sau khi giao 5: 5 kg', t.ton() = 5, t.ton()::text); select t.runs('902 Hàng về 1 kg', t.ve(92, 1)); select t.chan('903 Gửi lại sau 504', 'HH86_REQ_ID_DONE', t.ve(92, 1)); select t.chan('904 Mã khác, giống hệt trong 30 phút: hỏi lại', 'HH86_NGHI_TRUNG', t.ve(93, 1));
select t.ok('905 Tồn chỉ cộng một lần: 6 kg', t.ton() = 6, t.ton()::text); select t.runs('906 "Vẫn ghi": ghi', t.ve(93, 1, true)); select t.ok('907 Tồn 7 kg', t.ton() = 7, t.ton()::text);
select t.runs('908 Khác số lượng thì không hỏi', t.ve(94, 0.4)); select t.runs('909 Khác tình trạng thì không hỏi', t.ve(95, 0.4, false, 'discard'));
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where req_id = t.op(94); select t.runs('910 Dòng cũ đã bỏ thì ghi lại không hỏi', t.ve(96, 0.4));
do $$ declare d text; begin insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, req_id) values (t.d(50), t.l(501), t.op(91), 0.4, 'resell', t.op(97)); exception when others then get stacked diagnostics d = pg_exception_detail;
  perform t.ok('911 Lời báo kèm thời điểm, số lượng', (d::jsonb ->> 'qty')::numeric = 0.4 and d::jsonb ? 'at', d); end $$;
select t.vai(null); set local session_replication_role = replica; update public.returned_goods set created_at = now() - interval '31 minutes' where req_id = t.op(96); set local session_replication_role = origin; select t.vai(:O);
select t.runs('912 Quá 30 phút thì không hỏi', t.ve(98, 0.4));

-- 10. Kho, NCC (A3, B1, B2) --------------------------------------------------------------------------------------------------------------------------------
select public.hh86_kho_bat(t.op(100), 'T-A', '[{"qty": 20, "cost": 70000}]'); select public.hh86_kho_bat(t.op(101), 'T-B', '[{"qty": 20, "cost": 70000}]'); select public.hh86_ncc_them(t.op(102), 'Xưởng giả', null, private.vn_today(), 0, null);
create function t.x() returns uuid language sql stable security definer as $$ select id from public.suppliers limit 1 $$; create function t.tonab() returns text language sql as $$ select string_agg(trim_scale(ton)::text, ' ' order by sku) from public.hh86_kho_ton() where sku in ('T-A', 'T-B') $$;
create function t.gt(op integer, n integer, ks integer[], thay jsonb) returns json language sql as $$ select public.hh86_kho_giao_thang(t.op(op), t.d(n), (select jsonb_agg(jsonb_build_object('line_id', t.l(n * 10 + k), 'cost', 80000, 'supplier_id', t.x())) from unnest(ks) k), thay) $$;
create function t.bo_kho(j jsonb) returns jsonb language sql immutable as $$ select j || jsonb_build_object('lines', (select jsonb_agg(e - 'kho') from jsonb_array_elements(j -> 'lines') e)) $$;
select t.vai(null); select t.don(60); select t.don(61); select t.vai(:O);
select t.chan('1001 A3: dòng B có theo dõi kho mà không nói lấy ở đâu: từ chối', 'HH86_STOCK_SOURCE', $$select t.gt(103, 60, '{1}', t.bo_kho(thu.thay(t.d(60))))$$);
select t.ok('1002 … đơn chưa giao, tồn không đổi', t.st(60) = 'confirmed' and t.tonab() = '20 20', t.tonab());
select t.runs('1003 Nói rõ lấy từ kho thì được như trước', $$select t.gt(103, 60, '{1}', thu.thay(t.d(60)))$$); select t.ok('1004 … A xưởng giao, B trừ kho 2 kg', t.st(60) = 'delivered' and t.tonab() = '20 18', t.tonab());
select t.runs('1005 Đủ mọi dòng xưởng giao thì không cần nói kho', $$select t.gt(104, 61, '{1,2}', t.bo_kho(thu.thay(t.d(61))))$$);
create function t.lo() returns uuid language sql stable security definer as $$ select id from public.stock_lots where sku = 'T-A' and source = 'opening' $$;
select t.runs('1006 B1: đổi giá lô, thấy đúng giá 70.000', $$select public.hh86_kho_sua_gia_lo(t.op(106), t.lo(), 72000, 'Giả', '{"gia": 70000}')$$);
select t.chan('1007 B1: máy khác vừa đổi thành 72.000: từ chối', 'HH86_STOCK_COST_CHANGED', $$select public.hh86_kho_sua_gia_lo(t.op(107), t.lo(), 75000, 'Giả', '{"gia": 70000}')$$);
select t.runs('1008 Gửi lại cùng mã: kết quả cũ', $$select public.hh86_kho_sua_gia_lo(t.op(106), t.lo(), 72000, 'Giả', '{"gia": 70000}')$$);
select t.runs('1009 Không gửi giá đã thấy: như trước', $$select public.hh86_kho_sua_gia_lo(t.op(108), t.lo(), 73000, 'Giả')$$);
insert into public.products (sku, name, base_unit) values ('T-N', 'Hàng giả N', 'kg'); insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(611), 'wrong_item', null, null, -1, 'Giả', 'approved'), (t.l(611), 'wrong_item', 'T-N', 90000, 1, 'Giả', 'approved');
create function t.mon() returns bigint language sql stable security definer as $$ select id from public.supplier_items where root_id is null order by id desc limit 1 $$;
select t.runs('1010 B2: điền giá lần đầu, thấy chưa có giá', $$select public.hh86_ncc_gia(t.op(110), t.mon(), 60000, null, '{"gia": null}')$$);
select t.chan('1011 B2: máy khác vừa điền lần đầu: báo giá đã đổi, không phải "phải ghi lý do"', 'HH86_NCC_COST_CHANGED', $$select public.hh86_ncc_gia(t.op(111), t.mon(), 65000, null, '{"gia": null}')$$);
select t.chan('1012 B2: sửa giá khi đã thấy đúng giá thì vẫn phải ghi lý do', 'HH86_NCC_REASON', $$select public.hh86_ncc_gia(t.op(112), t.mon(), 65000, null, '{"gia": 60000}')$$);
select t.runs('1013 … có lý do thì được', $$select public.hh86_ncc_gia(t.op(112), t.mon(), 65000, 'Giả', '{"gia": 60000}')$$);
select t.runs('1014 Không gửi giá đã thấy: như trước', $$select public.hh86_ncc_gia(t.op(113), t.mon(), 66000, 'Giả')$$);
select t.vai(null);
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end, name, detail from t.results where not ok order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
