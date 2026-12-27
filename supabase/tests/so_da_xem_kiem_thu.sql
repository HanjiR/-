-- HH86 Food — Máy chủ so đúng số đã xem khi duyệt điều chỉnh, đúng lần giao, đúng đơn giá (Codex soát 59e8932, 3 lỗi; chủ DUYỆT sửa 27/12/2026).
-- Migration 20261228400000 (1xx), 20261228410000 (2xx), 20261228420000 (3xx). Mỗi mục "từ chối" trượt trên mã trước đợt này.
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

-- 2. Đúng lần giao đã xem ---------------------------------------------------------------------------------------------------------------------------
-- Máy khác đưa đơn về rồi giao lại y hệt. Cả bài nằm trong một giao dịch nên now() đứng yên: số đã xem ở lần giao cũ lùi 1 giây.
create function t.giao_lai(n integer) returns void language plpgsql security definer as $$ begin
  insert into public.delivery_reversals (order_id, kind, reason, status) values (t.d(n), 'undo_delivery', 'Giả', 'approved'); update public.orders set status = 'delivered' where id = t.d(n);
end $$;
create function t.xem_cu(n integer) returns jsonb language sql stable security definer as $$ select t.xem(n) || jsonb_build_object('giao', (select delivered_at - interval '1 second' from public.orders where id = t.d(n))) $$;
create function t.cuoc(n integer) returns bigint language sql stable security definer as $$ select count(*) from public.return_shippings where order_id = t.d(n) $$;
-- Trả hàng kèm số đã xem k (máy chủ chưa nhận số này thì gửi như app trước đợt sửa).
create function t.tra(ma integer, line integer, kg numeric, tien bigint, k text, q numeric default 5, cuoc jsonb default null) returns json language plpgsql as $$ declare r json; begin
  if to_regprocedure('public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint, jsonb)') is null
  then execute 'select public.hh86_ghi_tra_hang(t.op($1), t.l($2), $3, ''Giả'', ''other'', ''approved'', $4, $5, $6)' into r using ma, line, kg, cuoc, q, tien;
  else execute 'select public.hh86_ghi_tra_hang(t.op($1), t.l($2), $3, ''Giả'', ''other'', ''approved'', $4, $5, $6, t.g($7))' into r using ma, line, kg, cuoc, q, tien, k; end if; return r; end $$;
grant execute on all functions in schema t to authenticated;
select t.don1(5); select t.nho('5', t.xem_cu(5)); select t.nho('5h', t.goc(5, 'tong', 'dong') || jsonb_build_object('giao', t.g('5') -> 'giao')); select t.vai(:O); select t.giao_lai(5);
select t.vai(:O); select t.ok('201 Dựng ca: giao lại y hệt, nợ 522.500', t.no(5) = 522500, t.no(5)::text);
select t.chan('202 Trả 2 kg từ tấm mở ở lần giao cũ, kèm cước: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.tra(40, 51, 2, 500000, '5', 5, '{"payer_case": "shop_absorbed", "amount": 20000, "method": "cash"}')$$);
select t.ok('203 … nợ giữ 522.500 (mã cũ: 313.500), không ghi trả, không ghi cước', t.no(5) = 522500 and t.dem(5) = 0 and t.cuoc(5) = 0, t.no(5) || ' ' || t.dem(5) || ' ' || t.cuoc(5));
select t.vai(null); select t.don1(50); select t.nho('50', t.xem_cu(50)); select t.vai(:O); select t.giao_lai(50); select t.vai(:O);
select t.chan('204 Giao thiếu: từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_adjustments (req_id, order_line_id, kind, qty_change, reason, status, base_qty, base_goods, so_goc) values (t.op(41), t.l(501), 'short', -1, 'Giả', 'approved', 5, 500000, t.g('50'))$$);
select t.chan('205 Giao nhầm: từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, base_qty, base_goods, so_goc) values (t.op(41), t.l(501), 'wrong_item', null, null, -1, 'Giả', 'approved', 5, 500000, t.g('50')), (t.op(41), t.l(501), 'wrong_item', 'T-X', 90000, 1, 'Giả', 'approved', 5, 500000, t.g('50'))$$);
select t.chan('206 Đổi giá: từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_adjustments (req_id, order_line_id, kind, goods_change, reason, status, base_qty, base_goods, so_goc) values (t.op(41), t.l(501), 'price_change', -10000, 'Giả', 'approved', 5, 500000, t.g('50'))$$);
select t.chan('207 Sửa ghi sai: từ chối', 'HH86_DU_LIEU_DA_DOI', $$insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, base_qty, base_goods, so_goc) values (t.op(41), t.l(501), 'entry_fix', 'T-A', 100000, -1, 'Giả', 'approved', 5, 500000, t.g('50'))$$);
select t.ok('208 … không ghi gì, nợ giữ 522.500', t.no(50) = 522500 and t.dem(50) = 0, t.no(50)::text);
select t.chan('209 Hủy việc giao từ tấm mở ở lần giao cũ: từ chối', 'HH86_DU_LIEU_DA_DOI', $$select public.hh86_ghi_huy_giao(p_id => t.op(42), p_order => t.d(5), p_kind => 'undo_delivery', p_reason => 'Giả', p_code => 'other', p_cancel_kind => null, p_status => 'approved', p_ship => null, p_so_goc => t.g('5h'))$$);
select t.ok('210 … đơn vẫn Đã giao', t.st(5) = 'delivered' and t.no(5) = 522500);
-- Đã xem lần giao mới thì ghi được, một lần. Gửi lại đúng mã đã ghi nhận kết quả cũ, dù sau đó đơn đã khác.
select t.nho('5', t.xem(5)); select t.runs('211 Đã xem lần giao mới: trả 2 kg kèm cước, ghi được', $$select t.tra(40, 51, 2, 500000, '5', 5, '{"payer_case": "shop_absorbed", "amount": 20000, "method": "cash"}')$$);
select t.ok('212 … một lần trả, một khoản cước, nợ 313.500', t.no(5) = 313500 and t.dem(5) = 1 and t.cuoc(5) = 1, t.no(5)::text);
select t.vai(null); select t.dc(43, 51, 'short', -1); select t.vai(:O);
select t.ok('213 Gửi lại đúng mã (mất phản hồi), đơn đã khác: kết quả cũ, không ghi thêm', (t.tra(40, 51, 2, 500000, '5', 5, '{"payer_case": "shop_absorbed", "amount": 20000, "method": "cash"}') ->> 'repeat')::boolean and t.dem(5) = 2 and t.cuoc(5) = 1);
select t.nho('50', t.xem(50)); select t.runs('214 Giao nhầm hai bản ghi một lần gửi, số đúng: ghi được', $$insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, base_qty, base_goods, so_goc) values (t.op(44), t.l(501), 'wrong_item', null, null, -1, 'Giả', 'approved', 5, 500000, t.g('50')), (t.op(44), t.l(501), 'wrong_item', 'T-X', 90000, 1, 'Giả', 'approved', 5, 500000, t.g('50'))$$);
select t.vai(null); select t.dc(45, 501, 'short', -1); select t.vai(:O); select set_config('hh86.adj_req', '', true);   -- lần gửi lại là giao dịch khác: xóa dấu của lần gửi trước
select t.chan('215 Gửi lại đúng req_id đã ghi, đơn đã khác: báo đã ghi (app đọc lại kết quả cũ)', 'HH86_REQ_ID_DONE', $$insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, base_qty, base_goods, so_goc) values (t.op(44), t.l(501), 'wrong_item', null, null, -1, 'Giả', 'approved', 5, 500000, t.g('50')), (t.op(44), t.l(501), 'wrong_item', 'T-X', 90000, 1, 'Giả', 'approved', 5, 500000, t.g('50'))$$);
-- Tổng không đổi mà lịch sử đã khác (máy khác bớt 1, thêm lại 1).
select t.vai(null); select t.don1(51); select t.nho('51', t.xem(51)); select t.dc(46, 511, 'entry_fix', -1); select t.dc(47, 511, 'entry_fix', 1); select t.vai(:O);
select t.chan('216 Máy khác bớt 1 rồi thêm 1, kg và tiền như cũ: trả hàng vẫn từ chối', 'HH86_DU_LIEU_DA_DOI', $$select t.tra(48, 511, 2, 500000, '51')$$); select t.ok('217 … nợ giữ 522.500', t.no(51) = 522500, t.no(51)::text);
-- Bán hàng, người ngoài. Cột luôn trống. App cũ.
select t.nho('51', t.xem(51)); select t.vai(:A); select t.runs('218 Bán hàng trả hàng, số đúng: ghi được', $$insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, base_qty, base_goods, so_goc) values (t.op(49), t.l(511), 'return', -1, 'Giả', 'other', 5, 500000, t.g('51'))$$); select t.ok('218b … chờ duyệt', t.tt(49) = 'pending');
select t.vai('00000000-0000-0000-0000-00000000000d'); select t.chan('219 Marketing: chỉ nhận lỗi quyền, không biết số đúng hay sai', '42501', $$insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, base_qty, base_goods, so_goc) values (t.l(511), 'return', -1, 'Giả', 'other', 5, 500000, '{"lich": []}')$$);
select t.vai(:O); select t.chan('220 Khóa lạ trong số đã xem: từ chối', 'HH86_BAD_INPUT', $$insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status, base_qty, base_goods, so_goc) values (t.l(511), 'return', -1, 'Giả', 'other', 'approved', 4, 400000, '{"la": 1}')$$);
select t.chan('221 Lệnh sửa không nhét được số đã xem vào bảng', 'HH86_ADJUSTMENT_LOCKED', $$update public.order_adjustments set so_goc = '{"lich": []}' where id = t.op(49)$$);
select t.ok('222 Cột so_goc luôn trống, kể cả trong nhật ký', not exists (select 1 from public.order_adjustments x where to_jsonb(x) ->> 'so_goc' is not null) and not exists (select 1 from public.audit_log where table_name = 'order_adjustments' and new_data ->> 'so_goc' is not null));
select t.vai(null); select t.don1(52); select t.vai(:O); select t.giao_lai(52); select t.vai(:O);
select t.ok('223 App cũ (9cd7d82), 7 tham số, không gửi số đã xem: vẫn ghi như trước', (public.hh86_ghi_tra_hang(p_id => t.op(50), p_line => t.l(521), p_qty => 1, p_reason => 'Giả', p_code => 'other', p_status => 'approved', p_ship => null) ->> 'status') = 'approved');
select t.runs('224 App cũ ghi Giao thiếu có mã lần gửi và số gốc của dòng: vẫn ghi', $$insert into public.order_adjustments (req_id, order_line_id, kind, qty_change, reason, status, base_qty, base_goods) values (t.op(51), t.l(521), 'short', -1, 'Giả', 'approved', 4, 400000)$$);

-- Gửi lại mã đã ghi ở lần giao cũ, sau khi đơn được đưa về rồi giao lại (Codex C03, 27/12/2026).
create function t.ve(ma integer, n integer, k text) returns json language sql as $$ select public.hh86_ghi_huy_giao(p_id => t.op(ma), p_order => t.d(n), p_kind => 'undo_delivery', p_reason => 'Giả', p_code => 'other', p_cancel_kind => null, p_status => 'approved', p_ship => null, p_so_goc => t.g(k)) $$;
grant execute on all functions in schema t to authenticated;
select t.vai(null); select t.don1(53); select t.nho('53', t.xem_cu(53)); select t.dc(60, 531, 'return', -2, 'pending'); update public.order_adjustments set status = 'rejected' where id = t.op(60); select t.vai(:O); select t.giao_lai(53); select t.vai(:O);
select t.ok('230 Gửi lại mã trả hàng đã bị từ chối, sau khi giao lại: báo đã bị từ chối', (select r ->> 'status' = 'rejected' and (r ->> 'repeat')::boolean from t.tra(60, 531, 2, 500000, '53') r));
select t.ok('231 … không ghi thêm, nợ giữ 522.500', t.dem(53) = 1 and t.no(53) = 522500, t.dem(53) || ' ' || t.no(53));
select t.vai(null); select t.don1(54); select t.nho('54h', t.goc(54, 'tong', 'dong') || jsonb_build_object('giao', t.xem(54) -> 'giao')); select t.vai(:O);
select t.ok('232 Đưa về: ghi', t.ve(61, 54, '54h') ->> 'status' = 'approved' and t.st(54) = 'confirmed', t.st(54));
select t.vai(null); update public.orders set status = 'delivered' where id = t.d(54); select t.nho('54h', t.g('54h') || jsonb_build_object('giao', t.xem_cu(54) -> 'giao')); select t.vai(:O);
select t.ok('233 Gửi lại mã đưa về sau khi giao lại: nhận kết quả cũ', (t.ve(61, 54, '54h') ->> 'repeat')::boolean);
select t.ok('234 … lần giao mới còn nguyên, nợ 522.500, một lần đưa về', t.st(54) = 'delivered' and t.no(54) = 522500 and (select count(*) = 1 from public.delivery_reversals where order_id = t.d(54)), t.st(54) || ' ' || t.no(54));
select t.vai(null); select t.dc(62, 541, 'return', -2); select t.nho('54h', t.goc(54, 'tong', 'dong') || jsonb_build_object('giao', t.xem(54) -> 'giao')); select t.vai(:O);
select t.chan('235 Đã duyệt trả hàng: không đưa về được', 'HH86_REVERSAL_HAS_ADJUSTMENTS', $$select t.ve(63, 54, '54h')$$);
select t.ok('236 … đơn còn Đã giao, nợ 313.500', t.st(54) = 'delivered' and t.no(54) = 313500, t.st(54) || ' ' || t.no(54));

-- 3. Đơn giá của dòng -------------------------------------------------------------------------------------------------------------------------------
-- Đơn đã xác nhận, 0,010 kg × 100.000 (1.000 đ); máy khác đổi giá 100.040, tiền làm tròn vẫn 1.000 đ.
select t.vai(null);
create function t.dong(line integer, kg numeric, tien bigint, gia bigint) returns jsonb language sql as $$ select jsonb_build_object('dong', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', t.l(line), 'sku', 'T-A', 'qty', kg, 'goods', tien, 'unit_price', gia)))) $$;
create function t.nhe(n integer) returns void language plpgsql security definer as $$ begin
  insert into public.orders (id, customer_id, status, shipping_payer, delivery_on, surcharge_bp) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'confirmed', 'shop', private.vn_today(), 450);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + 1), t.d(n), 'T-A', 0.010, 100000, 'manual'); end $$;
create function t.dg(line integer) returns text language sql stable security definer as $$ select qty_ordered || ' ' || unit_price || ' ' || line_amount from public.order_lines where id = t.l(line) $$;
grant execute on all functions in schema t to authenticated;
select t.nhe(6); update public.order_lines set unit_price = 100040 where id = t.l(61);
select t.vai(:O); select t.ok('301 Dựng ca: giá đã đổi mà tiền vẫn 1.000 đ', t.dg(61) = '0.010 100040 1000', t.dg(61));
select t.chan('302 Sửa thành 100 kg theo giá cũ 100.000: từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.order_lines set qty_ordered = 100, so_goc = t.dong(61, 0.010, 1000, 100000) where id = t.l(61)$$);
select t.ok('303 … dòng giữ nguyên', t.dg(61) = '0.010 100040 1000', t.dg(61));
select t.runs('304 Đã xem giá mới: sửa được', $$update public.order_lines set qty_ordered = 100, so_goc = t.dong(61, 0.010, 1000, 100040) where id = t.l(61)$$);
select t.ok('305 … 100 kg × 100.040 = 10.004.000', t.dg(61) = '100.000 100040 10004000', t.dg(61));
select t.vai(null); select t.nhe(7); update public.order_lines set unit_price = 100040 where id = t.l(71); select t.vai(:O);
select t.runs('306 App cũ (9cd7d82), app trước đợt này không gửi đơn giá: vẫn ghi như trước', $$update public.order_lines set qty_ordered = 100, so_goc = t.dong(71, 0.010, 1000, null) where id = t.l(71)$$);
select t.runs('307 Không gửi số gốc: vẫn ghi', $$update public.order_lines set qty_ordered = 50 where id = t.l(71)$$);
select t.chan('308 Đơn giá sai ở lệnh của đơn (chiết khấu): từ chối', 'HH86_DU_LIEU_DA_DOI', $$update public.orders set discount_total = 1000, so_goc = t.dong(71, 50, 5002000, 100000) where id = t.d(7)$$);
select t.runs('309 … đúng thì ghi', $$update public.orders set discount_total = 1000, so_goc = t.dong(71, 50, 5002000, 100040) where id = t.d(7)$$);

select t.vai(null);
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end, name, detail from t.results where not ok order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
