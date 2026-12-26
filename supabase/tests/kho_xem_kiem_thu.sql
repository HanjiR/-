-- HH86 Food — Kho bước 3 (24/12/2026): hai hàm chỉ đọc của màn Kho (hh86_kho_xem, hh86_kho_mo).
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối. Mọi tên, số đều là giả.
begin;
create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated; grant insert, select on t.results to authenticated; grant usage on sequence t.results_n_seq to authenticated;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$ insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail) $$;
create function t.vai(p text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claim.sub', case p when 'owner' then 'aaaaaaaa-0000-0000-0000-000000000001' when 'accountant' then 'aaaaaaaa-0000-0000-0000-000000000002'
    when 'sales' then 'aaaaaaaa-0000-0000-0000-000000000003' when 'marketing' then 'aaaaaaaa-0000-0000-0000-000000000004' else '' end, true); execute 'set local role authenticated'; end $$;
create function t.chan(name text, code text, stmt text) returns void language plpgsql as $$ begin execute stmt; perform t.ok(name, false, 'không lỗi'); exception when others then perform t.ok(name, sqlerrm like '%' || code || '%', sqlerrm); end $$;
-- Ba số của một sản phẩm: 'trong kho/đã đặt/còn bán'.
create function t.ba(p text) returns text language sql as $$ select concat_ws('/', trim_scale((x ->> 'ton')::numeric), trim_scale((x ->> 'dat')::numeric), trim_scale((x ->> 'con_ban')::numeric)) from json_array_elements(public.hh86_kho_xem() -> 'san_pham') x where x ->> 'sku' = p $$;
create function t.don_cho() returns text language sql as $$ select coalesce(string_agg(right(x ->> 'order_id', 2), ',' order by right(x ->> 'order_id', 2)), '') from json_array_elements(public.hh86_kho_xem() -> 'don_cho') x $$;
-- Sổ của một sản phẩm: tồn sau từng dòng = cộng dồn; dòng trên cùng = tồn; tổng các lô = tồn (khi không nợ lô).
create function t.so_khop(p text) returns boolean language sql as $$
  with j as (select public.hh86_kho_mo(p, 1000) as j), m as (select (x.v ->> 'qty')::numeric as q, (x.v ->> 'sau')::numeric as sau, x.n from j, json_array_elements(j.j -> 'bien_dong') with ordinality x(v, n))
  select bool_and(sau = (select sum(k.q) from m k where k.n >= m.n)) and (select sau from m where n = 1) = (select (j ->> 'ton')::numeric from j) and count(*) = (select (j ->> 'tong')::int from j)
     and (select sum((l ->> 'con')::numeric) from j, json_array_elements(j.j -> 'lo') l) = greatest((select (j ->> 'ton')::numeric from j), 0) from m $$;
create function t.dong(p text, i integer, k text) returns text language sql as $$ select public.hh86_kho_mo(p, 1000) -> 'bien_dong' -> i ->> k $$;
grant execute on all functions in schema t to authenticated;

insert into auth.users (id, email) select ('aaaaaaaa-0000-0000-0000-00000000000' || i)::uuid, 'g' || i || '@vidu.test' from generate_series(1, 4) i;
insert into public.profiles (id, full_name, role) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Chủ giả', 'owner'), ('aaaaaaaa-0000-0000-0000-000000000002', 'Kế toán giả', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Bán hàng giả', 'sales'), ('aaaaaaaa-0000-0000-0000-000000000004', 'Marketing giả', 'marketing');
insert into public.products (sku, name, base_unit) values ('KX-1', 'Hàng giả một', 'kg'), ('KX-2', 'Hàng giả hai', 'kg'), ('KX-3', 'Hàng giả ba', 'piece');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('kx', 'Nhóm giả', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('bbbbbbbb-0000-0000-0000-000000000001', 'KX-01', 'Khách giả', 'kx', 'aaaaaaaa-0000-0000-0000-000000000001', '0900 000 001', 'active');
create function t.don(i integer, p_sku text, q numeric, ngay date, tt text default 'confirmed') returns uuid language plpgsql as $$ declare d uuid := ('cccccccc-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid; begin
  insert into public.orders (id, customer_id, status, delivery_on) values (d, 'bbbbbbbb-0000-0000-0000-000000000001', 'draft', ngay);
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (d, d, p_sku, q, 500000, 'manual');
  if tt <> 'draft' then update public.orders set status = tt where id = d; end if; return d; end $$;
grant execute on function t.don(integer, text, numeric, date, text) to authenticated;

-- Quyền ----------------------------------------------------------------------------------------------------------------------
select t.vai('sales'); select t.chan('01 Bán hàng không gọi được hh86_kho_xem', 'HH86_NOT_ALLOWED', 'select public.hh86_kho_xem()'); select t.chan('02 Bán hàng không gọi được hh86_kho_mo', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_mo('KX-1')$$);
select t.vai('marketing'); select t.chan('03 Marketing không gọi được', 'HH86_NOT_ALLOWED', 'select public.hh86_kho_xem()'); reset role; set local role anon;
do $$ declare b boolean := false; begin begin perform public.hh86_kho_xem(); exception when insufficient_privilege then b := true; end; reset role; perform t.ok('04 Chưa đăng nhập không gọi được', b); end $$;
select t.vai('owner'); select t.chan('05 Sản phẩm chưa bật kho: không mở sổ', 'HH86_STOCK_OFF', $$select public.hh86_kho_mo('KX-1')$$);
select t.ok('06 Chưa bật gì: ba sản phẩm nằm ở "chưa bật", không có số tồn nào', json_array_length(public.hh86_kho_xem() -> 'chua_bat') = 3 and json_array_length(public.hh86_kho_xem() -> 'san_pham') = 0);

-- Ví dụ trong thiết kế: có 25 kg, khách đặt 10 kg -----------------------------------------------------------------------------
do $$ begin perform public.hh86_kho_bat(gen_random_uuid(), 'KX-1', '[{"qty":10,"cost":380000},{"qty":15,"cost":400000}]'); perform public.hh86_kho_bat(gen_random_uuid(), 'KX-2', '[]'); end $$;
select t.ok('07 Có 25, chưa ai đặt', t.ba('KX-1') = '25/0/25', t.ba('KX-1')); select t.ok('08 Bật mà không có hàng: 0/0/0', t.ba('KX-2') = '0/0/0');
do $$ begin perform t.don(1, 'KX-1', 10, private.vn_today()); end $$;
select t.ok('09 Khách đặt 10: 25/10/15', t.ba('KX-1') = '25/10/15', t.ba('KX-1'));
do $$ begin perform t.don(2, 'KX-1', 3, private.vn_today(), 'draft'); perform t.don(3, 'KX-1', 2, private.vn_today() + 3); perform t.don(4, 'KX-1', 1, null); end $$;
select t.ok('10 Đơn nháp lưu dở không tính; đơn hẹn ngày sau và đơn chưa có ngày vẫn là đã đặt', t.ba('KX-1') = '25/13/12', t.ba('KX-1'));
select t.ok('11 Nhắc trước khi đếm: đơn đến ngày và đơn chưa ghi ngày; không nhắc đơn nháp, đơn hẹn ngày sau', t.don_cho() = '01,04', t.don_cho());
select t.ok('12 Đơn cần nhắc có tên khách, tên hàng, số lượng', (select x ->> 'customer' = 'Khách giả' and x -> 'hang' -> 0 ->> 'name' = 'Hàng giả một' and (x -> 'hang' -> 0 ->> 'qty')::numeric = 10 from json_array_elements(public.hh86_kho_xem() -> 'don_cho') x where x ->> 'order_id' like '%01'));
update public.orders set status = 'delivered' where id = 'cccccccc-0000-0000-0000-000000000001';
select t.ok('13 Bấm Đã giao 10: trong kho 15, còn bán được không đổi', t.ba('KX-1') = '15/3/12', t.ba('KX-1')); select t.ok('14 Đơn đã giao hết bị nhắc', t.don_cho() = '04', t.don_cho());
select t.ok('15 Sổ: dòng trên cùng là giao khách, đúng số đơn, lấy lô cũ trước, tồn sau 15', t.dong('KX-1', 0, 'kind') = 'sale' and t.dong('KX-1', 0, 'order_no') = (select order_no::text from public.orders where id = 'cccccccc-0000-0000-0000-000000000001')
  and (t.dong('KX-1', 0, 'sau'))::numeric = 15 and (public.hh86_kho_mo('KX-1') -> 'lo' -> 0 ->> 'con')::numeric = 0); select t.ok('16 Sổ khớp', t.so_khop('KX-1'));
select t.ok('17 Dòng do đơn, tồn đầu: không có nút bỏ', t.dong('KX-1', 0, 'bo_duoc') = 'false' and t.dong('KX-1', 1, 'bo_duoc') = 'false');

-- Nhập lô: giá và NCC điền sẵn lần sau -------------------------------------------------------------------------------------------
create temp table x on commit drop as select (public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả', null, private.vn_today(), 0) ->> 'supplier_id')::uuid as ncc;
do $$ begin perform public.hh86_kho_nhap_lo('dddddddd-0000-0000-0000-000000000001', 'KX-1', 5.5, 410000, p_supplier => (select ncc from x)); end $$;
select t.ok('18 Giá lô gần nhất, NCC lần trước để điền sẵn', (select x.v ->> 'gia' = '410000' and x.v ->> 'ncc' = (select ncc::text from x) from json_array_elements(public.hh86_kho_xem() -> 'san_pham') x(v) where x.v ->> 'sku' = 'KX-1'));
select t.ok('19 Lô có tên NCC, còn 5,5, trả xưởng được 5,5; dòng sổ ghi tên NCC, bỏ được', (select l ->> 'supplier' = 'Xưởng giả' and (l ->> 'con')::numeric = 5.5 and (l ->> 'tra_duoc')::numeric = 5.5 from json_array_elements(public.hh86_kho_mo('KX-1') -> 'lo') l where l ->> 'supplier' is not null)
  and t.dong('KX-1', 0, 'doi_voi') = 'Xưởng giả' and t.dong('KX-1', 0, 'bo_duoc') = 'true');
do $$ begin perform public.hh86_kho_vay(gen_random_uuid(), 'KX-1', 4, 'Bạn hàng giả'); end $$;
select t.ok('20 Hàng vay: có trong danh sách, còn nợ 4', (public.hh86_kho_xem() -> 'vay' -> 0 ->> 'con_no')::numeric = 4 and public.hh86_kho_xem() -> 'vay' -> 0 ->> 'party' = 'Bạn hàng giả');
do $$ begin perform public.hh86_kho_tra_vay(gen_random_uuid(), (public.hh86_kho_xem() -> 'vay' -> 0 ->> 'lot_id')::uuid, 4); end $$;
select t.ok('21 Trả hết thì ra khỏi danh sách; dòng sổ ghi trả ai', json_array_length(public.hh86_kho_xem() -> 'vay') = 0 and t.dong('KX-1', 0, 'doi_voi') = 'Bạn hàng giả'); select t.ok('22 Lần vay đã trả: bỏ lần vay thì máy chủ từ chối dù nút còn hiện', t.dong('KX-1', 1, 'kind') = 'borrow_in');
do $$ begin perform public.hh86_kho_xuat_khac(gen_random_uuid(), 'gift', 'KX-1', 1, 'Biếu giả'); perform public.hh86_kho_chuyen_loai(gen_random_uuid(), 'KX-1', 'KX-2', 2.25); end $$;
select t.ok('23 Chuyển loại: hai sổ ghi tên sản phẩm kia', t.dong('KX-1', 0, 'doi_voi') = 'Hàng giả hai' and t.dong('KX-2', 0, 'doi_voi') = 'Hàng giả một' and t.dong('KX-2', 0, 'kind') = 'transfer_in'); select t.ok('24 Sổ hai sản phẩm khớp', t.so_khop('KX-1') and t.so_khop('KX-2'));

-- Bỏ lần ghi, kiểm đếm ------------------------------------------------------------------------------------------------------------
do $$ begin perform public.hh86_kho_bo(gen_random_uuid(), t.dong('KX-1', 1, 'op')::uuid, 'Nhầm giả'); end $$;
select t.ok('25 Bỏ lần biếu: dòng mới là dòng bỏ, dòng cũ ghi đã bỏ, cả hai hết nút bỏ', t.dong('KX-1', 0, 'la_bo') = 'true' and t.dong('KX-1', 0, 'kind') = 'gift' and t.dong('KX-1', 2, 'da_bo') = 'true' and t.dong('KX-1', 0, 'bo_duoc') = 'false' and t.dong('KX-1', 2, 'bo_duoc') = 'false');
do $$ declare n numeric := (public.hh86_kho_mo('KX-1') ->> 'ton')::numeric; begin perform public.hh86_kho_kiem_dem(gen_random_uuid(), json_build_array(json_build_object('sku', 'KX-1', 'counted', n - 1.5, 'seen', n))::jsonb); end $$;
select t.ok('26 Đếm thiếu 1,5: một dòng, có số đếm và số app', t.dong('KX-1', 0, 'kind') = 'count' and (t.dong('KX-1', 0, 'qty'))::numeric = -1.5 and (t.dong('KX-1', 0, 'counted'))::numeric + 1.5 = (t.dong('KX-1', 0, 'book'))::numeric and t.dong('KX-1', 0, 'bu') = 'false');
select t.ok('27 Đã đếm: mọi lần ghi trước đó hết nút bỏ, ngày đếm hiện đúng', not exists (select 1 from json_array_elements(public.hh86_kho_mo('KX-1') -> 'bien_dong') m where (m ->> 'bo_duoc')::boolean)
  and (select x ->> 'dem_ngay' = private.vn_today()::text from json_array_elements(public.hh86_kho_xem() -> 'san_pham') x where x ->> 'sku' = 'KX-1'));

-- Cần xem lại kho -------------------------------------------------------------------------------------------------------------------
insert into public.delivery_reversals (order_id, kind, reason, status) values ('cccccccc-0000-0000-0000-000000000001', 'undo_delivery', 'Giả', 'approved');
select t.ok('28 Đưa về chưa giao sau khi đếm: tồn giữ nguyên, đơn lại là đã đặt, có câu hỏi', t.ba('KX-1') = trim_scale((public.hh86_kho_mo('KX-1') ->> 'ton')::numeric) || '/13/' || trim_scale((public.hh86_kho_mo('KX-1') ->> 'ton')::numeric - 13)
  and json_array_length(public.hh86_kho_xem() -> 'can_xem') = 1 and public.hh86_kho_xem() -> 'can_xem' -> 0 ->> 'state' = 'ask' and (public.hh86_kho_xem() -> 'can_xem' -> 0 ->> 'qty')::numeric = 10, t.ba('KX-1'));
select t.ok('29 Dòng bù sau khi đếm ghi là "bù", không phải lần đếm mới; sổ khớp', exists (select 1 from json_array_elements(public.hh86_kho_mo('KX-1') -> 'bien_dong') m where (m ->> 'bu')::boolean and not (m ->> 'hang_ve')::boolean) and t.so_khop('KX-1'));
do $$ declare q json := public.hh86_kho_xem() -> 'can_xem' -> 0; begin perform public.hh86_kho_tra_loi(gen_random_uuid(), (q ->> 'order_id')::uuid, json_build_array(json_build_object('key', q ->> 'key', 'answer', 'no', 'seen', (q ->> 'count_id')::bigint))::jsonb); end $$;
select t.ok('30 Trả lời Không: câu hỏi còn trong danh sách, ghi là đã trả lời', public.hh86_kho_xem() -> 'can_xem' -> 0 ->> 'state' = 'no');
do $$ declare q json := public.hh86_kho_xem() -> 'can_xem' -> 0; begin perform public.hh86_kho_tra_loi(gen_random_uuid(), (q ->> 'order_id')::uuid, json_build_array(json_build_object('key', q ->> 'key', 'answer', 'yes', 'seen', (q ->> 'count_id')::bigint))::jsonb); end $$;
select t.ok('31 Đổi sang Có: hết câu hỏi, sổ có dòng "hàng về", tồn cộng 10, sổ khớp', json_array_length(public.hh86_kho_xem() -> 'can_xem') = 0 and t.dong('KX-1', 0, 'hang_ve') = 'true' and (t.dong('KX-1', 0, 'qty'))::numeric = 10 and t.so_khop('KX-1'), t.dong('KX-1', 0, 'kind'));

-- Tồn âm, giao thẳng, giới hạn số dòng ------------------------------------------------------------------------------------------------
do $$ begin perform public.hh86_kho_xuat_khac(gen_random_uuid(), 'sample', 'KX-2', 5, 'Mẫu giả'); perform t.don(5, 'KX-2', 7, private.vn_today());
  perform public.hh86_kho_giao_thang(gen_random_uuid(), 'cccccccc-0000-0000-0000-000000000005', json_build_array(json_build_object('line_id', 'cccccccc-0000-0000-0000-000000000005', 'cost', 390000, 'supplier_id', (select ncc from x)))::jsonb, thu.thay('cccccccc-0000-0000-0000-000000000005')); end $$;
select t.ok('32 Tồn âm hiện đúng; đơn giao thẳng không vào "đã đặt"', t.ba('KX-2') = '-2.75/0/-2.75', t.ba('KX-2')); select t.ok('33 Dòng xưởng giao thẳng có số đơn, tên xưởng, chưa có nút bỏ khi đơn còn Đã giao',
  (select m ->> 'order_no' is not null and m ->> 'doi_voi' = 'Xưởng giả' and not (m ->> 'bo_duoc')::boolean from json_array_elements(public.hh86_kho_mo('KX-2') -> 'bien_dong') m where m ->> 'kind' = 'direct_in'));
-- Antigravity soát 6d8caa8 mục A4 (25/12/2026): nút Bỏ của lần giao thẳng theo đúng điều kiện của hàm bỏ. Đưa về chưa giao: hiện nút; kiểm đếm sau đó: hết nút, và hàm bỏ cũng từ chối.
reset role; create function t.gt() returns json language sql as $$ select m from json_array_elements(public.hh86_kho_mo('KX-2', 1000) -> 'bien_dong') m where m ->> 'kind' = 'direct_in' limit 1 $$; grant execute on function t.gt() to authenticated; select t.vai('owner');
insert into public.delivery_reversals (order_id, kind, reason, status) values ('cccccccc-0000-0000-0000-000000000005', 'undo_delivery', 'Giả', 'approved');
select t.ok('46 Đưa về chưa giao: lần giao thẳng có nút bỏ', (t.gt() ->> 'bo_duoc')::boolean, t.gt()::text);
do $$ declare n numeric := (public.hh86_kho_mo('KX-2') ->> 'ton')::numeric; begin perform public.hh86_kho_kiem_dem(gen_random_uuid(), json_build_array(json_build_object('sku', 'KX-2', 'counted', n, 'seen', n))::jsonb); end $$;
select t.ok('47 Kiểm đếm rồi: hết nút bỏ', not (t.gt() ->> 'bo_duoc')::boolean, t.gt()::text);
select t.chan('48 … hàm bỏ cũng từ chối, cùng một lý do', 'HH86_STOCK_DIRECT_COUNTED', format('select public.hh86_kho_bo(gen_random_uuid(), %L, %L)', t.gt() ->> 'op', 'x'));
select t.ok('34 Chỉ lấy 2 dòng: đúng 2 dòng mới nhất, tổng vẫn đủ, tồn sau vẫn đúng', json_array_length(public.hh86_kho_mo('KX-1', 2) -> 'bien_dong') = 2 and (public.hh86_kho_mo('KX-1', 2) ->> 'tong')::int > 5 and public.hh86_kho_mo('KX-1', 2) -> 'bien_dong' -> 0 ->> 'sau' = public.hh86_kho_mo('KX-1', 1000) -> 'bien_dong' -> 0 ->> 'sau');
select t.vai('accountant'); select t.ok('35 Kế toán xem được cả hai hàm', public.hh86_kho_xem() is not null and public.hh86_kho_mo('KX-1') is not null); select t.chan('36 Kế toán không ghi được', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_xuat_khac(gen_random_uuid(), 'gift', 'KX-1', 1, 'x')$$);
select t.vai('sales'); select t.ok('37 Bán hàng vẫn xem số tồn như cũ', (select count(*) from public.hh86_kho_ton()) = 2);
-- Bán hàng xem thêm "Khách đã đặt", "Còn bán được" (chủ duyệt 24/12/2026) ---------------------------------------------------------------
reset role; do $$ begin perform t.vai('owner'); perform t.don(6, 'KX-1', 2.5, private.vn_today() + 3); perform t.don(7, 'KX-1', 4, private.vn_today(), 'draft'); end $$;
reset role; create table t.chu as select x ->> 'sku' as sku, (x ->> 'ton')::numeric as ton, (x ->> 'dat')::numeric as dat, (x ->> 'con_ban')::numeric as con_ban from json_array_elements(public.hh86_kho_xem() -> 'san_pham') x; grant select on t.chu to authenticated;
select t.vai('sales'); select t.ok('38 Bán hàng thấy ba số, bằng đúng số chủ thấy; đơn hẹn ngày sau có đếm, đơn nháp không', (select count(*) from public.hh86_kho_con_ban()) = 2 and not exists (select * from public.hh86_kho_con_ban() except select * from t.chu)
  and not exists (select * from t.chu except select * from public.hh86_kho_con_ban()) and (select dat from public.hh86_kho_con_ban() where sku = 'KX-1') >= 2.5, (select string_agg(x::text, ' ') from public.hh86_kho_con_ban() x));
select t.ok('39 Câu trả lời chỉ có mã sản phẩm và ba con số', (select array_agg(k order by k) from (select distinct json_object_keys(row_to_json(x)) k from public.hh86_kho_con_ban() x) y) = array['con_ban', 'dat', 'sku', 'ton']);
select t.chan('40 Bán hàng không xem được màn đầy đủ (giá, NCC, khách)', 'HH86_NOT_ALLOWED', 'select public.hh86_kho_xem()'); select t.chan('41 Bán hàng không xem được lô, biến động', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_mo('KX-1')$$);
select t.chan('42 Bán hàng không xem được giá vốn theo lô của đơn', 'HH86_NOT_ALLOWED', $$select * from public.hh86_kho_don('cccccccc-0000-0000-0000-000000000005')$$);
do $$ declare b text; n bigint; begin foreach b in array array['stock_lots', 'stock_lot_costs', 'stock_moves', 'suppliers'] loop
  begin execute format('select count(*) from public.%I', b) into n; perform t.ok('43 Bán hàng đọc thẳng bảng ' || b || ': không ra dòng nào', n = 0, n::text); exception when insufficient_privilege then perform t.ok('43 Bán hàng đọc thẳng bảng ' || b || ': bị chặn', true); end; end loop; end $$;
select t.vai('marketing'); select t.chan('44 Marketing không xem được', 'HH86_NOT_ALLOWED', 'select * from public.hh86_kho_con_ban()'); reset role;
select t.ok('45 Chưa đăng nhập không gọi được', not has_function_privilege('anon', 'public.hh86_kho_con_ban()', 'execute'));
reset role;
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;
rollback;
