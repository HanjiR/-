-- HH86 Food — Máy chủ tính, app chỉ hiển thị, nhóm đầu (27/12/2026): hh86_tong_no, hh86_bao_cao. Số kỳ vọng tính tay, quyền từng vai.
-- So với app trên chuỗi ngẫu nhiên: HH86_NN_TONG=1 bash supabase/tests/ngau_nhien/chay.sh (tong_doi.cjs).
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối. Mọi tên, số đều là giả.
begin;
create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated; grant insert, select on t.results to authenticated; grant usage on sequence t.results_n_seq to authenticated;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$ insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail) $$;
create function t.la(name text, co text, can text) returns void language sql as $$ insert into t.results (name, ok, detail) values (name, co is not distinct from can, 'có ' || coalesce(co, 'null') || ', cần ' || coalesce(can, 'null')) $$;
create function t.vai(p text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claim.sub', case p when 'owner' then 'aaaaaaaa-0000-0000-0000-000000000001' when 'accountant' then 'aaaaaaaa-0000-0000-0000-000000000002'
    when 'sales' then 'aaaaaaaa-0000-0000-0000-000000000003' when 'marketing' then 'aaaaaaaa-0000-0000-0000-000000000004' when 'nghi' then 'aaaaaaaa-0000-0000-0000-000000000005' else '' end, true);
  execute 'set local role authenticated'; end $$;
create function t.chan(name text, code text, stmt text) returns void language plpgsql as $$ begin execute stmt; perform t.ok(name, false, 'không lỗi'); exception when others then perform t.ok(name, sqlerrm like '%' || code || '%', sqlerrm); end $$;
-- Các số tổng gom thành một chuỗi, để so một lần.
create function t.no() returns text language sql as $$ select concat_ws('/', j ->> 'tong_no', j ->> 'so_khach', j ->> 'qua_han', j ->> 'den_han_hom_nay', j ->> 'chua_den_han', j ->> 'can_thu_hom_nay', j ->> 'so_khach_can_thu', j ->> 'du_kien_7_ngay') from public.hh86_tong_no() j $$;
create function t.bc(a date, b date) returns text language sql as $$ select concat_ws('/', j ->> 'so_don', j ->> 'so_don_tra_het', j ->> 'so_khach', j ->> 'kg', j ->> 'tien_hang', j ->> 'cuoc', j ->> 'so_don_co_cuoc') from public.hh86_bao_cao(a, b) j $$;
grant execute on all functions in schema t to authenticated;

insert into auth.users (id, email) select ('aaaaaaaa-0000-0000-0000-00000000000' || i)::uuid, 'g' || i || '@vidu.test' from generate_series(1, 5) i;
insert into public.profiles (id, full_name, role, is_active) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Chủ giả', 'owner', true), ('aaaaaaaa-0000-0000-0000-000000000002', 'Kế toán giả', 'accountant', true),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Bán hàng giả', 'sales', true), ('aaaaaaaa-0000-0000-0000-000000000004', 'Marketing giả', 'marketing', true), ('aaaaaaaa-0000-0000-0000-000000000005', 'Chủ giả đã nghỉ', 'owner', false);
insert into public.products (sku, name, base_unit) values ('TM-1', 'Hàng giả cân', 'kg'), ('TM-2', 'Hàng giả hộp', 'piece');
insert into public.product_costs (sku, cost, effective_from) values ('TM-1', 60000, '2026-01-01'), ('TM-2', 20000, '2026-01-01');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('tm', 'Nhóm giả', 7, 7);
-- Khách 1, 2: chủ phụ trách. Khách 3: bán hàng phụ trách. Khách 4: chưa mua gì.
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) select ('bbbbbbbb-0000-0000-0000-00000000000' || i)::uuid, 'TM-0' || i, 'Khách giả ' || i, 'tm',
  case when i = 3 then 'aaaaaaaa-0000-0000-0000-000000000003'::uuid else 'aaaaaaaa-0000-0000-0000-000000000001'::uuid end, '0900 000 00' || i, 'active', 0 from generate_series(1, 4) i;

-- Quyền ------------------------------------------------------------------------------------------------------------------------
select t.ok('01 Chưa đăng nhập không gọi được', not has_function_privilege('anon', 'public.hh86_tong_no()', 'execute') and not has_function_privilege('anon', 'public.hh86_bao_cao(date, date)', 'execute'));
select t.ok('02 Hai hàm chỉ đọc (stable), tên tìm rõ ràng (search_path rỗng)', (select bool_and(provolatile = 's' and prosecdef and proconfig = array['search_path=""']) and count(*) = 2 from pg_proc where proname in ('hh86_tong_no', 'hh86_bao_cao')));
select t.vai('owner');
select t.la('03 Chưa có gì: mọi số nợ là 0', t.no(), '0/0/0/0/0/0/0/0'); select t.la('04 Chưa có gì: danh sách rỗng, không phải trống', public.hh86_tong_no() ->> 'khach', '[]');
select t.la('05 Chưa có đơn: báo cáo toàn 0', t.bc(private.vn_today(), private.vn_today()), '0/0/0/0/0/0/0');
select t.chan('06 Ngày đầu sau ngày cuối: từ chối', 'HH86_RANGE_INVALID', 'select public.hh86_bao_cao(private.vn_today(), private.vn_today() - 1)');
select t.chan('07 Thiếu ngày: từ chối', 'HH86_RANGE_INVALID', 'select public.hh86_bao_cao(null, private.vn_today())');

-- Đơn 1 (khách 1): 5 kg × 100.000, cước HH86 chịu 30.000; giao nhầm 2 kg, thật ra là 3 hộp × 45.000. Còn 3 kg, 3 hộp; tiền 500.000 − 200.000 + 135.000 = 435.000.
-- Đơn 2 (khách 2): 2 kg × 50.000 = 100.000, bán dưới giá vốn 120.000 nên lỗ 20.000. Đơn 3 (khách 3): 1,5 kg × 100.000 = 150.000.
-- Đơn 4 (khách 3): trả lại hết. Đơn 5: chưa giao. Đơn 6: đã giao rồi hủy.
insert into public.orders (id, customer_id, status, shipping_payer, shipping_cost) select ('cccccccc-0000-0000-0000-00000000000' || i)::uuid, ('bbbbbbbb-0000-0000-0000-00000000000' || k)::uuid, 'draft',
  case when i = 1 then 'shop' else 'unknown' end, case when i = 1 then 30000 end from (values (1, 1), (2, 2), (3, 3), (4, 3), (5, 1), (6, 2)) x(i, k);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) select ('cccccccc-0000-0000-0000-00000000000' || i)::uuid, ('cccccccc-0000-0000-0000-00000000000' || i)::uuid, 'TM-1', q, g, 'manual'
  from (values (1, 5, 100000), (2, 2, 50000), (3, 1.5, 100000), (4, 1, 100000), (5, 9, 100000), (6, 7, 100000)) x(i, q, g);
update public.orders set status = 'confirmed'; update public.orders set status = 'delivered' where right(id::text, 1) <> '5';
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('cccccccc-0000-0000-0000-000000000001', 'wrong_item', null, null, -2, 'Giao nhầm (giả)', 'approved'), ('cccccccc-0000-0000-0000-000000000001', 'wrong_item', 'TM-2', 45000, 3, 'Giao nhầm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('cccccccc-0000-0000-0000-000000000004', 'return', -1, 'Trả hết (giả)', 'defective', 'approved');
insert into public.delivery_reversals (order_id, customer_id, kind, reason, cancel_kind, status) values ('cccccccc-0000-0000-0000-000000000006', 'bbbbbbbb-0000-0000-0000-000000000002', 'cancel_order', 'Hủy (giả)', 'failed_delivery', 'approved');
insert into public.order_expenses (order_id, kind, amount, note) values ('cccccccc-0000-0000-0000-000000000003', 'other', 5000, 'Chi phí giả');
create temp table h on commit drop as select private.vn_today() as d;
-- 4 đơn đã giao, đơn 4 trả hết nên số đơn là 3 (chủ chọn 27/12/2026), không tính là khách có hàng (khách 3 vẫn được tính nhờ đơn 3); 3 + 2 + 1,5 = 6,5 kg; 435.000 + 100.000 + 150.000 + 0 = 685.000.
select t.la('08 Báo cáo hôm nay: đơn chưa giao, đơn hủy không tính; hàng hộp không cộng vào kg', (select t.bc(d, d) from h), '3/1/3/6.5/685000/30000/1');
select t.la('09 Từng sản phẩm: kg và hộp riêng', (select string_agg(concat_ws(':', x ->> 'sku', x ->> 'kg', x ->> 'hop'), ' ') from h, json_array_elements(public.hh86_bao_cao(d, d) -> 'theo_san_pham') x), 'TM-1:6.5:0 TM-2:0:3');
select t.la('10 Từng khách, nhiều kg trước', (select string_agg(concat_ws(':', right(x ->> 'customer_id', 1), x ->> 'kg', x ->> 'tien_hang', x ->> 'so_don'), ' ') from h, json_array_elements(public.hh86_bao_cao(d, d) -> 'theo_khach') x), '1:3:435000:1 2:2:100000:1 3:1.5:150000:1');
-- Lãi: đơn 1: 435.000 − (3 × 60.000 + 3 × 20.000) − 30.000 = 165.000; đơn 2: −20.000; đơn 3: 150.000 − 90.000 − 5.000 = 55.000; đơn 4: 0. Cộng 200.000.
select t.la('11 Chủ thấy lãi các đơn: tổng, thiếu giá vốn, số đơn lỗ, tổng lỗ', (select concat_ws('/', j ->> 'lai', j ->> 'so_don_thieu_gia_von', j ->> 'so_don_lo', j ->> 'lo') from h, json_extract_path(public.hh86_bao_cao(d, d), 'lai_cac_don') j), '200000/0/1/20000');
select t.ok('12 Khớp với số liệu tháng có sẵn: số đơn, tiền hàng, lãi', (select (f ->> 'orders_count')::int = (b ->> 'so_don')::int + (b ->> 'so_don_tra_het')::int and (f ->> 'revenue') = b ->> 'tien_hang' and (f ->> 'profit_after') = b -> 'lai_cac_don' ->> 'lai'
  from h, public.hh86_so_lieu_thang(d) f, public.hh86_bao_cao(date_trunc('month', d)::date, (date_trunc('month', d) + interval '1 month - 1 day')::date) b));
-- Đơn 7 (khách 4): sản phẩm chưa ghi giá vốn, giao rồi "Đưa về chưa giao" ngay sau khi kiểm để các số bên dưới không đổi.
do $$ begin
  insert into public.products (sku, name, base_unit) values ('TM-3', 'Hàng giả chưa có giá vốn', 'kg');
  insert into public.orders (id, customer_id, status) values ('cccccccc-0000-0000-0000-000000000007', 'bbbbbbbb-0000-0000-0000-000000000004', 'draft');
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('cccccccc-0000-0000-0000-000000000007', 'TM-3', 1, 90000, 'manual');
  update public.orders set status = 'confirmed' where id = 'cccccccc-0000-0000-0000-000000000007'; update public.orders set status = 'delivered' where id = 'cccccccc-0000-0000-0000-000000000007';
end $$;
select t.la('13 Đơn thiếu giá vốn: tiền hàng có tính, lãi không cộng, đếm riêng', (select concat_ws('/', b ->> 'tien_hang', b -> 'lai_cac_don' ->> 'lai', b -> 'lai_cac_don' ->> 'so_don_thieu_gia_von') from h, public.hh86_bao_cao(d, d) b), '775000/200000/1');
insert into public.delivery_reversals (order_id, customer_id, kind, reason, status) values ('cccccccc-0000-0000-0000-000000000007', 'bbbbbbbb-0000-0000-0000-000000000004', 'undo_delivery', 'Bấm nhầm (giả)', 'approved');

-- Kỳ: gồm cả ngày đầu và ngày cuối. Dời ngày giao bằng tài khoản quản trị, bỏ qua các chốt (chỉ trong bài thử).
reset role; set local session_replication_role = replica;
update public.orders set delivery_on = (select d - 3 from h) where right(id::text, 1) = '2'; update public.orders set delivery_on = (select d - 10 from h) where right(id::text, 1) = '3';
-- Hạn trả: khách 1 quá hạn 2 ngày; khách 2 đến hạn hôm nay; khách 3 còn 5 ngày. Khách 1 thêm nợ đầu kỳ 1.000.000 còn 20 ngày.
update public.receivables r set due_on = (select d from h) + case right(r.order_id::text, 1) when '1' then -2 when '2' then 0 else 5 end;
insert into public.receivables (customer_id, source_kind, goods_amount, surcharge_amount, arisen_on, due_on) select 'bbbbbbbb-0000-0000-0000-000000000001'::uuid, 'opening', 1000000, 0, d - 30, d + 20 from h;
set local session_replication_role = origin; select t.vai('owner');
select t.la('14 Kỳ tính cả ngày đầu', (select t.bc(d - 3, d - 1) from h), '1/0/1/2/100000/0/0'); select t.la('15 Kỳ tính cả ngày cuối', (select t.bc(d - 10, d - 3) from h), '2/0/2/3.5/250000/0/0');
select t.la('16 Theo ngày: mới nhất trước', (select string_agg(concat_ws(':', (select d from h) - (x ->> 'ngay')::date, x ->> 'so_don', x ->> 'so_don_tra_het', x ->> 'tien_hang'), ' ') from h, json_array_elements(public.hh86_bao_cao(d - 30, d) -> 'theo_ngay') x), '0:1:1:435000 3:1:0:100000 10:1:0:150000');

-- Nợ: khách 1: 435.000 (quá hạn) + 1.000.000; khách 2: 100.000 (hôm nay); khách 3: 150.000 (còn 5 ngày). Cộng 1.685.000. Cần thu: 435.000 + 100.000. Bảy ngày: khách 2 và 3 (khách 1 đã trễ hạn).
select t.la('17 Tổng nợ, quá hạn, đến hạn, cần thu, dự kiến 7 ngày', t.no(), '1685000/3/435000/100000/1150000/535000/2/250000');
-- Khách 1 hẹn trả hôm nay: cần thu cả 1.435.000, và nằm trong 7 ngày tới.
reset role; set local session_replication_role = replica;   -- giữ đúng giờ liên hệ ghi trong bài thử
insert into public.contacts (customer_id, contacted_at, task_group, action, promised_pay_on) select 'bbbbbbbb-0000-0000-0000-000000000001'::uuid, now() - interval '1 hour', 'debt', 'response', d from h;
set local session_replication_role = origin; select t.vai('owner'); select t.la('18 Hẹn trả hôm nay: cần thu cả số nợ', t.no(), '1685000/3/435000/100000/1150000/1535000/2/1685000');
-- Lần liên hệ sau hẹn lại 3 ngày nữa: chỉ còn nhắc phần đã quá hạn. Khách 2 hẹn 9 ngày nữa: khoản đến hạn hôm nay không nhắc, và ra khỏi 7 ngày tới.
reset role; set local session_replication_role = replica; insert into public.contacts (customer_id, contacted_at, task_group, action, promised_pay_on) select 'bbbbbbbb-0000-0000-0000-000000000001'::uuid, now() - interval '1 minute', 'debt', 'response', d + 3 from h
  union all select 'bbbbbbbb-0000-0000-0000-000000000002'::uuid, now() - interval '1 minute', 'debt', 'response', d + 9 from h;
set local session_replication_role = origin; select t.vai('owner'); select t.la('19 Hẹn ngày sau: lần hẹn mới nhất thắng, chỉ nhắc phần quá hạn', t.no(), '1685000/3/435000/100000/1150000/435000/1/1585000');
-- Lần liên hệ mới hơn mà không ghi ngày hẹn thì ngày hẹn cũ vẫn dùng.
reset role; set local session_replication_role = replica; insert into public.contacts (customer_id, contacted_at, task_group, action) select 'bbbbbbbb-0000-0000-0000-000000000001'::uuid, now(), 'debt', 'reminded';
set local session_replication_role = origin; select t.vai('owner'); select t.la('20 Nhắc thêm lần nữa không làm mất ngày hẹn', t.no(), '1685000/3/435000/100000/1150000/435000/1/1585000');
select t.la('21 Danh sách khách: ngày dự kiến gần trước', (select string_agg(concat_ws(':', right(x ->> 'customer_id', 1), x ->> 'no', (x ->> 'du_kien_tra')::date - (select d from h), x ->> 'can_thu'), ' ') from json_array_elements(public.hh86_tong_no() -> 'khach') x),
  '1:1435000:3:435000 3:150000:5:0 2:100000:9:0');

-- Từng vai ---------------------------------------------------------------------------------------------------------------------
select t.vai('accountant'); select t.la('22 Kế toán: nợ như chủ', t.no(), '1685000/3/435000/100000/1150000/435000/1/1585000');
select t.la('23 Kế toán: báo cáo như chủ, không có lãi các đơn (như màn Báo cáo hiện nay)', (select t.bc(d - 30, d) || ' ' || coalesce(public.hh86_bao_cao(d - 30, d) ->> 'lai_cac_don', 'không có') from h), '3/1/3/6.5/685000/30000/1 không có');
select t.vai('sales'); select t.la('24 Bán hàng: chỉ nợ của khách mình', t.no(), '150000/1/0/0/150000/0/0/150000'); select t.la('25 Bán hàng: chỉ đơn của khách mình', (select t.bc(d - 30, d) from h), '1/1/1/1.5/150000/0/0');
select t.ok('26 Bán hàng: không có số lãi nào, kể cả từng ngày', (select public.hh86_bao_cao(d - 30, d) ->> 'lai_cac_don' is null and (select bool_and(x ->> 'lai' is null and x ->> 'so_don_thieu_gia_von' is null) from json_array_elements(public.hh86_bao_cao(d - 30, d) -> 'theo_ngay') x) from h));
select t.vai('marketing'); select t.la('27 Marketing: không thấy gì', (select t.no() || ' ' || t.bc(d - 30, d) || ' ' || (public.hh86_tong_no() ->> 'khach') from h), '0/0/0/0/0/0/0/0 0/0/0/0/0/0/0 []');
select t.vai('nghi'); select t.la('28 Tài khoản chủ đã tắt: không thấy gì, kể cả lãi', (select t.no() || ' ' || t.bc(d - 30, d) || ' ' || coalesce(public.hh86_bao_cao(d - 30, d) ->> 'lai_cac_don', 'không có') from h), '0/0/0/0/0/0/0/0 0/0/0/0/0/0/0 không có');
-- Trả một phần vẫn đếm: khách 4 mua 2 kg, trả 1,5 kg thì còn là một đơn; trả nốt 0,5 kg thì thành đơn trả hết, kg và tiền về 0.
reset role; select t.vai('owner');
insert into public.orders (id, customer_id, status) values ('cccccccc-0000-0000-0000-000000000008', 'bbbbbbbb-0000-0000-0000-000000000004', 'draft');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('cccccccc-0000-0000-0000-000000000008', 'cccccccc-0000-0000-0000-000000000008', 'TM-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = 'cccccccc-0000-0000-0000-000000000008'; update public.orders set status = 'delivered' where id = 'cccccccc-0000-0000-0000-000000000008';
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('cccccccc-0000-0000-0000-000000000008', 'return', -1.5, 'Trả một phần (giả)', 'defective', 'approved');
select t.la('29 Trả một phần: vẫn đếm là một đơn', (select t.bc(d, d) from h), '2/1/2/3.5/485000/30000/1');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('cccccccc-0000-0000-0000-000000000008', 'return', -0.5, 'Trả nốt (giả)', 'defective', 'approved');
select t.la('30 Trả nốt phần còn lại: thôi đếm, chuyển sang đơn trả hết', (select t.bc(d, d) from h), '1/2/1/3/435000/30000/1');
reset role;
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
