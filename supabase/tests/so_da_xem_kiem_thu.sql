-- HH86 Food — Máy chủ so đúng số đã xem khi duyệt điều chỉnh, đúng lần giao, đúng đơn giá (Codex soát 59e8932, 3 lỗi; chủ DUYỆT sửa 27/12/2026).
-- Migration 20261228400000 (1xx). Mỗi mục "từ chối" trượt trên mã trước đợt này.
-- CHỈ chạy trên cơ sở dữ liệu thử, dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối. Hai kết nối cùng lúc: supabase/tests/dong_thoi/chay.sh.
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

-- Điều chỉnh của đơn và lần giao như app đang thấy.
create function t.xem(n integer) returns jsonb language sql stable security definer as $$ select jsonb_build_object('giao', (select delivered_at from public.orders where id = t.d(n)),
  'lich', coalesce((select jsonb_agg(a.id || ':' || a.status) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = t.d(n)), '[]')) $$;
-- Một điều chỉnh có mã cho trước (máy khác, hoặc yêu cầu chờ duyệt).
create function t.dc(ma integer, line integer, loai text, q numeric, st text default 'approved', tien bigint default null) returns void language sql security definer as $$
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, goods_change, reason, reason_code, status) values (t.op(ma), t.l(line), loai, q, tien, 'Giả', case when loai = 'return' then 'other' end, st) $$;
create function t.tt(ma integer) returns text language sql stable security definer as $$ select status from public.order_adjustments where id = t.op(ma) $$;
create function t.no(n integer) returns bigint language sql stable security definer as $$ select coalesce(sum(goods_due + surcharge_due), 0)::bigint from public.receivable_balances where order_id = t.d(n) $$;
create function t.dem(n integer) returns bigint language sql stable security definer as $$ select count(*) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = t.d(n) $$;
-- Máy chủ chưa có hàm này thì duyệt như app trước đợt sửa: sửa thẳng bảng.
create function t.duyet(ma integer, k text) returns void language plpgsql as $$ begin
  if to_regprocedure('public.hh86_ghi_duyet_dieu_chinh(jsonb, jsonb)') is null then update public.order_adjustments set status = 'approved' where id = t.op(ma);
  else perform public.hh86_ghi_duyet_dieu_chinh(jsonb_build_array(t.op(ma)), t.g(k)); end if; end $$;
-- Đơn một dòng A 5 kg × 100.000, thu thêm 4,5%, đã giao: nợ 522.500.
create function t.don1(n integer) returns void language plpgsql security definer as $$ begin
  insert into public.orders (id, customer_id, status, shipping_payer, delivery_on, surcharge_bp) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'confirmed', 'shop', private.vn_today(), 450);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + 1), t.d(n), 'T-A', 5, 100000, 'manual');
  update public.orders set status = 'delivered' where id = t.d(n); end $$;
grant execute on all functions in schema t to authenticated;

-- 1. Duyệt điều chỉnh theo đúng số đã xem -----------------------------------------------------------------------------------------------------------
select t.don1(1); select t.dc(1, 11, 'return', -2, 'pending'); select t.nho('1', t.xem(1)); select t.dc(2, 11, 'return', -1.8);
select t.vai(:O);
select t.ok('101 Dựng ca: nợ 522.500, máy khác vừa trả 1,8 kg, còn 334.400', t.no(1) = 334400, t.no(1)::text);
select t.chan('102 Duyệt theo số cũ: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.duyet(1, '1')$$);
select t.ok('103 … yêu cầu vẫn chờ duyệt, nợ giữ 334.400 (mã cũ: 125.400)', t.tt(1) = 'pending' and t.no(1) = 334400, t.tt(1) || ' ' || t.no(1));
select t.nho('1', t.xem(1)); select t.runs('104 Đã xem số mới: duyệt được', $$select t.duyet(1, '1')$$);
select t.ok('105 … đúng một lần, nợ 125.400', t.tt(1) = 'approved' and t.no(1) = 125400 and t.dem(1) = 2, t.no(1)::text);
select t.chan('106 Bấm duyệt lần nữa theo số cũ: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.duyet(1, '1')$$);
select t.nho('1', t.xem(1)); select t.chan('107 Đã duyệt rồi thì dù số đúng cũng không duyệt lại', 'HH86_ADJUSTMENT_LOCKED', $$select t.duyet(1, '1')$$);
-- Tổng kg, tiền tình cờ bằng nhau: máy khác bớt rồi thêm lại; hoặc một yêu cầu khác chỉ đổi trạng thái.
select t.vai(null); select t.don1(2); select t.dc(10, 21, 'return', -2, 'pending'); select t.dc(11, 21, 'short', -1, 'pending'); select t.nho('2', t.xem(2)); select t.nho('2n', to_jsonb(t.no(2)));
select t.dc(12, 21, 'entry_fix', -1); select t.dc(13, 21, 'entry_fix', 1); select t.vai(:O);
select t.ok('108 Dựng ca: kg và nợ y như lúc xem', to_jsonb(t.no(2)) = t.g('2n'), t.no(2)::text);
select t.chan('109 Bớt 1 rồi thêm 1: tổng không đổi vẫn từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.duyet(10, '2')$$);
select t.nho('2', t.xem(2)); select t.vai(null); update public.order_adjustments set status = 'approved' where id = t.op(11); select t.vai(:O);
select t.chan('110 Yêu cầu khác vừa được duyệt (kg đã tính từ trước): từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.duyet(10, '2')$$);
select t.ok('111 … vẫn chờ duyệt', t.tt(10) = 'pending');
-- Đưa về rồi giao lại y hệt.
select t.nho('2', jsonb_set(t.xem(2), '{giao}', to_jsonb(now() - interval '1 hour'))); select t.chan('112 Lần giao đã khác: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.duyet(10, '2')$$);
-- Quyền, đầu vào.
select t.nho('2', t.xem(2)); select t.vai(:A); select t.chan('113 Bán hàng không duyệt được', '42501', $$select t.duyet(10, '2')$$);
select t.vai(:K); select t.chan('114 Thiếu số đã xem: từ chối', 'HH86_BAD_INPUT', $$select public.hh86_ghi_duyet_dieu_chinh(jsonb_build_array(t.op(10)), '{"giao": null}')$$);
select t.chan('115 Không có số đã xem: từ chối', 'HH86_BAD_INPUT', $$select public.hh86_ghi_duyet_dieu_chinh(jsonb_build_array(t.op(10)), null)$$);
select t.chan('116 Mã yêu cầu lạ: từ chối', 'HH86_BAD_INPUT', $$select public.hh86_ghi_duyet_dieu_chinh(jsonb_build_array(t.op(10), t.op(99)), t.g('2'))$$);
select t.chan('117 Danh sách trống: từ chối', 'HH86_BAD_INPUT', $$select public.hh86_ghi_duyet_dieu_chinh('[]', t.g('2'))$$);
select t.runs('118 Kế toán duyệt được, số đúng', $$select t.duyet(10, '2')$$);
select t.ok('119 Chỉ người đã đăng nhập gọi được', (select bool_and(not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute')) from pg_proc where proname = 'hh86_ghi_duyet_dieu_chinh'));
-- Yêu cầu gồm nhiều bản ghi (giao nhầm): duyệt cả nhóm một lần. App cũ duyệt thẳng bảng như trước.
select t.vai(null); select t.don(3, true); select t.vai(:A);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason) values (t.op(20), t.l(31), 'wrong_item', null, null, -1, 'Giả'), (t.op(21), t.l(31), 'wrong_item', 'T-X', 90000, 1, 'Giả');
select t.vai(:O); select t.nho('3', t.xem(3));
select t.chan('120 Duyệt lẻ một bản ghi của nhóm: từ chối như trước', 'HH86_ADJUST_GROUP_SPLIT', $$select t.duyet(20, '3')$$);
select t.runs('121 Duyệt cả nhóm: được', $$select public.hh86_ghi_duyet_dieu_chinh(jsonb_build_array(t.op(20), t.op(21)), t.g('3'))$$);
select t.ok('122 … cả hai bản ghi đã duyệt', t.tt(20) = 'approved' and t.tt(21) = 'approved');
select t.vai(null); select t.don1(4); select t.dc(30, 41, 'return', -2, 'pending'); select t.dc(31, 41, 'return', -1.8); select t.vai(:O);
select t.runs('123 App cũ (9cd7d82) duyệt thẳng bảng: vẫn được như trước', $$update public.order_adjustments set status = 'approved' where id = t.op(30)$$);

select t.vai(null);
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end, name, detail from t.results where not ok order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
