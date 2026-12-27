-- HH86 Food — Cước gửi/hoàn: hỏi lại khi có thể ghi trùng (migration 20261228470000, chủ DUYỆT 27/12/2026).
-- Máy chủ chưa có cột dup_ok thì vẫn chạy được: các mục "bị hỏi lại" trượt trên mã trước đợt này.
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

-- Ghi cước như app: có mã lần ghi; "vẫn ghi" thì kèm dup_ok.
create function t.cuoc(ma integer, n integer, ca text, tien bigint, vg boolean default false, gc text default null) returns void language plpgsql as $$ begin
  execute format('insert into public.return_shippings (order_id, payer_case, amount, method, note, req_id%s) values (%L, %L, %L, %L, %L, %L%s)', case when vg then ', dup_ok' else '' end, t.d(n), ca, tien, case when tien is not null then 'cash' end, gc, t.op(ma), case when vg then ', true' else '' end); end $$;
create function t.phi(n integer) returns bigint language sql stable security definer as $$ select coalesce(sum(goods_due), 0)::bigint from public.receivable_balances where order_id = t.d(n) and source_kind = 'fee' $$;
create function t.sc(n integer) returns bigint language sql stable security definer as $$ select count(*) from public.return_shippings where order_id = t.d(n) and voided_at is null $$;
create function t.lui(n integer, ph text) returns void language plpgsql security definer as $$ begin perform set_config('session_replication_role', 'replica', true); update public.return_shippings set created_at = now() - ph::interval where order_id = t.d(n); perform set_config('session_replication_role', 'origin', true); end $$;
create function t.chitiet(stmt text) returns json language plpgsql as $$ declare d text; begin execute stmt; return null; exception when others then get stacked diagnostics d = pg_exception_detail; return nullif(d, '')::json; end $$;
grant execute on all functions in schema t to authenticated;

select t.don1(1); select t.don1(2); select t.don1(3); select t.don1(4); select t.don1(5); select t.don1(6); select t.vai(:O);
select t.runs('101 Ghi cước 30.000 khách chịu', $$select t.cuoc(1, 1, 'shop_billed', 30000)$$);
select t.chan('102 Ghi lần nữa, mã khác: bị hỏi lại', 'HH86_NGHI_TRUNG', $$select t.cuoc(2, 1, 'shop_billed', 30000)$$);
select t.ok('103 … khách nợ phí 30.000 (mã cũ: 60.000)', t.phi(1) = 30000 and t.sc(1) = 1, t.phi(1)::text);
select t.ok('104 … lời hỏi có giờ và số tiền của dòng cũ', (select d ->> 'at' is not null and (d ->> 'amount')::bigint = 30000 and d ->> 'kind' = 'shipping' from t.chitiet($$select t.cuoc(2, 1, 'shop_billed', 30000)$$) d));
select t.chan('105 Đổi ghi chú vẫn hỏi', 'HH86_NGHI_TRUNG', $$select t.cuoc(2, 1, 'shop_billed', 30000, false, 'Ghi chú khác (giả)')$$);
select t.chan('106 Gửi lại đúng mã đã ghi: báo đã ghi, không phải nghi trùng', 'HH86_REQ_ID_DONE', $$select t.cuoc(1, 1, 'shop_billed', 30000)$$);
select t.runs('107 "Vẫn ghi" cùng mã đã bị hỏi: ghi được', $$select t.cuoc(2, 1, 'shop_billed', 30000, true)$$);
select t.ok('108 … hai dòng, phí 60.000', t.phi(1) = 60000 and t.sc(1) = 2, t.phi(1)::text);
select t.chan('109 "Vẫn ghi" mất phản hồi, gửi lại: không thêm dòng', 'HH86_REQ_ID_DONE', $$select t.cuoc(2, 1, 'shop_billed', 30000, true)$$);
select t.runs('110 Khác số tiền: ghi', $$select t.cuoc(3, 1, 'shop_billed', 31000)$$);
select t.runs('111 Khác trường hợp: ghi', $$select t.cuoc(4, 1, 'shop_absorbed', 30000)$$);
select t.chan('112 HH86 chịu cũng hỏi khi giống hệt', 'HH86_NGHI_TRUNG', $$select t.cuoc(5, 1, 'shop_absorbed', 30000)$$);
select t.runs('113 Khác đơn: ghi', $$select t.cuoc(6, 2, 'shop_billed', 30000)$$);
select t.runs('114 Khách tự trả nhà xe', $$select t.cuoc(7, 2, 'customer_paid', null)$$);
select t.runs('115 … lần hai không có số tiền: không hỏi', $$select t.cuoc(8, 2, 'customer_paid', null)$$);
update public.return_shippings set void_reason = 'Ghi nhầm (giả)' where order_id = t.d(2) and payer_case = 'shop_billed';
select t.runs('116 Dòng cũ đã bỏ: ghi lại không hỏi', $$select t.cuoc(9, 2, 'shop_billed', 30000)$$);
select t.vai(null); select t.lui(2, '29 minutes'); select t.vai(:O); select t.chan('117 Dòng cũ ghi 29 phút trước: hỏi', 'HH86_NGHI_TRUNG', $$select t.cuoc(10, 2, 'shop_billed', 30000)$$);
select t.vai(null); select t.lui(2, '31 minutes'); select t.vai(:O); select t.runs('118 Dòng cũ ghi 31 phút trước: không hỏi', $$select t.cuoc(10, 2, 'shop_billed', 30000)$$);
-- Cước ghi kèm cũng là dòng cũ; đường ghi kèm và app cũ không bị hỏi.
select t.runs('201 Trả hàng kèm cước 30.000', $$select public.hh86_ghi_tra_hang(t.op(20), t.l(31), 1, 'Giả', 'other', 'approved', '{"payer_case": "shop_billed", "amount": 30000, "method": "cash"}')$$);
select t.chan('202 … ghi cước riêng giống hệt: hỏi', 'HH86_NGHI_TRUNG', $$select t.cuoc(21, 3, 'shop_billed', 30000)$$);
select t.runs('203 Trả hàng lần nữa kèm cước giống hệt: ghi như trước', $$select public.hh86_ghi_tra_hang(t.op(22), t.l(31), 1, 'Giả', 'other', 'approved', '{"payer_case": "shop_billed", "amount": 30000, "method": "cash"}')$$);
select t.runs('204 Đưa về kèm cước', $$select public.hh86_ghi_huy_giao(t.op(23), t.d(4), 'undo_delivery', 'Giả', null, null, 'approved', '{"payer_case": "shop_absorbed", "amount": 20000, "method": "cash"}')$$);
select t.chan('205 … ghi cước riêng giống hệt: hỏi', 'HH86_NGHI_TRUNG', $$select t.cuoc(24, 4, 'shop_absorbed', 20000)$$);
select t.runs('206 App cũ (không mã lần ghi), hai dòng giống hệt: ghi như trước', $$insert into public.return_shippings (order_id, payer_case, amount, method) values (t.d(5), 'shop_absorbed', 20000, 'cash'), (t.d(5), 'shop_absorbed', 20000, 'cash')$$);
select t.chan('207 … app mới ghi thêm dòng giống hệt: hỏi', 'HH86_NGHI_TRUNG', $$select t.cuoc(25, 5, 'shop_absorbed', 20000)$$);
-- Quyền: người khác chỉ nhận lỗi quyền, không biết đã có dòng hay chưa. Dòng đã ghi không sửa được.
select t.vai(:K); select t.chan('301 Kế toán: lỗi quyền, không phải nghi trùng', '42501', $$select t.cuoc(30, 1, 'shop_billed', 30000)$$);
select t.vai(:A); select t.chan('302 Bán hàng: lỗi quyền', '42501', $$select t.cuoc(31, 1, 'shop_billed', 30000)$$);
select t.vai(:O); select t.chan('303 Không sửa được dup_ok của dòng đã ghi', 'HH86_SHIPPING_LOCKED', $$update public.return_shippings set dup_ok = true where req_id = t.op(1)$$);

select t.vai(null);
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end, name, detail from t.results where not ok order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
