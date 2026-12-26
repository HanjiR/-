-- HH86 Food — Công nợ nhà cung cấp (chủ DUYỆT 22/12/2026, docs/cong-no-ncc.md). Phần 1–4: N1 (sổ NCC). Phần 5 trở đi: N2 (nối với kho).
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Hai người cùng ghi, sao lưu: supabase/tests/kho/chay.sh. Chuỗi ngẫu nhiên: HH86_NN_KHO=1 bash supabase/tests/ngau_nhien/chay.sh

begin;

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon;
grant insert, select on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;

create function t.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  if uid is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;
create function t.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail)
$$;
create function t.blocked(name text, stmt text) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  perform t.ok(name, n = 0, 'không lỗi, ' || n || ' dòng bị ảnh hưởng');
exception when others then
  perform t.ok(name, true, sqlerrm);
end $$;
-- Bị chặn với đúng mã lỗi.
create function t.blocked_with(name text, code text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, false, 'không lỗi');
exception when others then
  perform t.ok(name, sqlerrm like '%' || code || '%', sqlerrm);
end $$;
create function t.runs(name text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, true);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
-- Kiểm một câu hỏi đúng/sai viết dạng chữ: lỗi (ví dụ cột, hàm chưa có trên mã cũ) thì tính là KHÔNG ĐẠT, chạy tiếp mục sau.
create function t.chk(name text, q text) returns void language plpgsql as $$
declare r boolean;
begin
  execute 'select (' || q || ')' into r;
  perform t.ok(name, r);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
grant execute on all functions in schema t to authenticated, anon;

-- Người dùng, khách, sản phẩm giả ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'),
  ('00000000-0000-0000-0000-00000000000b', 'ketoan@vidu.test'),
  ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test'),
  ('00000000-0000-0000-0000-00000000000d', 'banhang.b@vidu.test'),
  ('00000000-0000-0000-0000-00000000000e', 'marketing@vidu.test');
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'),
  ('00000000-0000-0000-0000-00000000000b', 'Kế toán (giả)', 'accountant'),
  ('00000000-0000-0000-0000-00000000000c', 'Bán hàng A (giả)', 'sales'),
  ('00000000-0000-0000-0000-00000000000d', 'Bán hàng B (giả)', 'sales'),
  ('00000000-0000-0000-0000-00000000000e', 'Marketing (giả)', 'marketing');


\set O '''00000000-0000-0000-0000-00000000000a'''
\set K '''00000000-0000-0000-0000-00000000000b'''
\set A '''00000000-0000-0000-0000-00000000000c'''
\set M '''00000000-0000-0000-0000-00000000000e'''

create function t.op(n integer) returns uuid language sql immutable as $$ select ('70000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- NCC số n là NCC do lần ghi t.op(n) tạo.
create function t.n(n integer) returns uuid language sql security definer set search_path = '' as $$ select id from public.suppliers where op_id = t.op(n) $$;
create function t.no(n integer) returns bigint language sql as $$ select con_no from public.hh86_ncc_xem() where id = t.n(n) $$;
create function t.dong(i integer) returns bigint language sql security definer set search_path = '' as $$ select max(id) from public.supplier_moves where op_id = t.op(i) $$;
create function t.dem(text) returns bigint language plpgsql security definer set search_path = '' as $$ declare n bigint; begin execute 'select count(*) from public.' || $1 into n; return n; end $$;
-- Trả tiền như app: kèm số còn nợ đang có trong sổ (Codex soát 7334225 mục 4).
create function t.pay(p_op uuid, p_supplier uuid, p_kind text, p_amount bigint, p_on date default null, p_method text default null, p_note text default null, p_dup_ok boolean default false) returns json
language plpgsql as $$ declare b bigint; begin select coalesce(sum(amount), 0) into b from public.supplier_moves where supplier_id = p_supplier;
  return public.hh86_ncc_ghi(p_op, p_supplier, p_kind, p_amount, p_on, p_method, p_note, p_dup_ok, b); end $$;
grant execute on all functions in schema t to authenticated, anon;

-- 1. NCC và nợ đầu kỳ ------------------------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('01 Thêm xưởng 1: bắt đầu 10 ngày trước, nợ đầu kỳ 3.000.000', $$select public.hh86_ncc_them(t.op(1), ' Xưởng giả 1 ', '0900 000 101', private.vn_today() - 10, 3000000, 'Giấy xác nhận giả')$$);
select t.ok('02 Còn nợ 3.000.000', t.no(1) = 3000000);
select t.ok('03 Gửi lại cùng mã: không thêm', (public.hh86_ncc_them(t.op(1), ' Xưởng giả 1 ', '0900 000 101', private.vn_today() - 10, 3000000, 'Giấy xác nhận giả') ->> 'repeat')::boolean and t.no(1) = 3000000 and t.dem('suppliers') = 1);
select t.blocked_with('04 Cùng mã, khác nội dung', 'HH86_REQUEST_CONFLICT', $$select public.hh86_ncc_them(t.op(1), 'Khác', null, private.vn_today(), 0)$$);
select t.runs('05 Xưởng 2 không nợ', $$select public.hh86_ncc_them(t.op(2), 'Xưởng giả 2', null, private.vn_today(), 0)$$);
select t.runs('06 Xưởng 3 đang trả trước 500.000', $$select public.hh86_ncc_them(t.op(3), 'Xưởng giả 3', null, private.vn_today() - 1, -500000, 'Biên nhận giả')$$);
select t.ok('07 Nợ 0; trả trước là số âm', t.no(2) = 0 and t.no(3) = -500000);
select t.ok('08 Không nợ: gửi lại vẫn nhận ra', (public.hh86_ncc_them(t.op(2), 'Xưởng giả 2', null, private.vn_today(), 0) ->> 'repeat')::boolean);
select t.blocked_with('09 Trùng tên, khác chữ hoa', 'HH86_NCC_NAME_EXISTS', $$select public.hh86_ncc_them(t.op(4), 'XƯỞNG GIẢ 2', null, private.vn_today(), 0)$$);
select t.blocked_with('10 Thiếu tên', 'HH86_NCC_NAME', $$select public.hh86_ncc_them(t.op(4), '  ', null, private.vn_today(), 0)$$);
select t.blocked_with('11 Ngày bắt đầu ở tương lai', 'HH86_NCC_DATE', $$select public.hh86_ncc_them(t.op(4), 'Xưởng giả 4', null, private.vn_today() + 1, 0)$$);
select t.blocked_with('12 Có nợ đầu kỳ mà thiếu ghi chú bằng chứng', 'HH86_NCC_EVIDENCE', $$select public.hh86_ncc_them(t.op(4), 'Xưởng giả 4', null, private.vn_today(), 1000, ' ')$$);
select t.blocked_with('13 Bỏ trống nợ đầu kỳ (không nợ phải ghi 0)', 'HH86_NCC_AMOUNT', $$select public.hh86_ncc_them(t.op(4), 'Xưởng giả 4', null, private.vn_today(), null)$$);
select t.ok('14 Bị từ chối thì không để lại NCC nào', t.dem('suppliers') = 3 and t.dem('supplier_moves') = 2);
select t.blocked_with('15 Đã có nợ đầu kỳ thì không ghi thêm', 'HH86_NCC_OPENING_EXISTS', $$select public.hh86_ncc_dau_ky(t.op(5), t.n(1), 1, 'Giả')$$);
select t.runs('16 Ghi sai: bỏ dòng nợ đầu kỳ', $$select public.hh86_ncc_bo(t.op(6), t.dong(1), 'Ghi nhầm (giả)')$$);
select t.runs('17 … ghi lại 2.800.000', $$select public.hh86_ncc_dau_ky(t.op(5), t.n(1), 2800000, 'Giấy xác nhận giả')$$);
select t.ok('18 Còn nợ 2.800.000, dòng cũ vẫn còn', t.no(1) = 2800000 and (select count(*) = 3 from public.supplier_moves where supplier_id = t.n(1)));
select t.runs('19 Sửa tên, ẩn', $$select public.hh86_ncc_sua(t.n(3), 'Xưởng giả ba', '0900 000 103', false)$$);
select t.ok('20 Đổi tên, đã ẩn, nợ không đổi', (select name = 'Xưởng giả ba' and not is_active and con_no = -500000 from public.hh86_ncc_xem() where id = t.n(3)));
select t.blocked_with('21 Đổi sang tên đã có', 'HH86_NCC_NAME_EXISTS', $$select public.hh86_ncc_sua(t.n(3), 'xưởng giả 1', null, true)$$);

-- 2. Ghi tay, trả tiền --------------------------------------------------------------------------------------------------------------------
select t.runs('30 Nhận hàng ngoài kho 1.200.000', $$select public.hh86_ncc_ghi(t.op(30), t.n(2), 'goods', 1200000, null, null, 'Thịt giả 10 kg')$$);
select t.runs('31 Trả một phần 500.000, tiền mặt', $$select t.pay(t.op(31), t.n(2), 'payment', 500000, null, 'cash')$$);
select t.ok('32 Còn 700.000', t.no(2) = 700000);
select t.ok('33 Bấm hai lần: không ghi thêm', (t.pay(t.op(31), t.n(2), 'payment', 500000, null, 'cash') ->> 'repeat')::boolean and t.no(2) = 700000);
select t.blocked_with('34 Cùng mã, khác số tiền', 'HH86_REQUEST_CONFLICT', $$select t.pay(t.op(31), t.n(2), 'payment', 600000, null, 'cash')$$);
select t.blocked_with('35 Khoản khác, cùng ngày cùng số tiền: hỏi lại', 'HH86_NGHI_TRUNG', $$select t.pay(t.op(32), t.n(2), 'payment', 500000, null, 'transfer')$$);
select t.runs('36 … xác nhận là khoản khác', $$select t.pay(t.op(32), t.n(2), 'payment', 500000, null, 'transfer', null, true)$$);
select t.runs('37 Trả dư: thành trả trước', $$select t.pay(t.op(33), t.n(2), 'payment', 300000, null, 'transfer')$$);
select t.ok('38 Còn nợ -100.000', t.no(2) = -100000);
select t.runs('39 NCC hoàn lại 100.000', $$select public.hh86_ncc_ghi(t.op(34), t.n(2), 'refund', 100000, null, 'cash')$$);
select t.runs('40 NCC bớt 50.000, rồi tính thêm 20.000', $$select public.hh86_ncc_ghi(t.op(35), t.n(2), 'adjust', -50000, null, null, 'Bớt (giả)'), public.hh86_ncc_ghi(t.op(36), t.n(2), 'adjust', 20000, null, null, 'Tiền đá (giả)')$$);
select t.ok('41 Còn -30.000', t.no(2) = -30000);
select t.blocked_with('42 Điều chỉnh thiếu lý do', 'HH86_NCC_REASON', $$select public.hh86_ncc_ghi(t.op(37), t.n(2), 'adjust', -1, null, null, ' ')$$);
select t.blocked_with('43 Hàng ngoài kho thiếu ghi chú', 'HH86_NCC_REASON', $$select public.hh86_ncc_ghi(t.op(37), t.n(2), 'goods', 1)$$);
select t.blocked_with('44 Trả tiền thiếu cách trả', 'HH86_NCC_METHOD', $$select t.pay(t.op(37), t.n(2), 'payment', 1)$$);
select t.blocked_with('45 Số tiền 0', 'HH86_NCC_AMOUNT', $$select t.pay(t.op(37), t.n(2), 'payment', 0, null, 'cash')$$);
select t.blocked_with('46 Trả tiền số âm', 'HH86_NCC_AMOUNT', $$select t.pay(t.op(37), t.n(2), 'payment', -5, null, 'cash')$$);
select t.blocked_with('47 Trước ngày bắt đầu', 'HH86_NCC_DATE', $$select t.pay(t.op(37), t.n(1), 'payment', 5, private.vn_today() - 11, 'cash')$$);
select t.blocked_with('48 Ngày mai', 'HH86_NCC_DATE', $$select t.pay(t.op(37), t.n(1), 'payment', 5, private.vn_today() + 1, 'cash')$$);
select t.blocked_with('49 Loại lạ (dòng theo lô chỉ máy chủ ghi)', 'HH86_NCC_KIND', $$select public.hh86_ncc_ghi(t.op(37), t.n(1), 'lot_in', 5, null, null, 'Giả')$$);
select t.blocked_with('50 NCC không có', 'HH86_NCC_NOT_FOUND', $$select t.pay(t.op(37), t.op(37), 'payment', 5, null, 'cash')$$);

-- 3. Bỏ dòng ------------------------------------------------------------------------------------------------------------------------------
select t.runs('60 Trả 400.000 ghi lùi 3 ngày, rồi bỏ', $$select t.pay(t.op(60), t.n(1), 'payment', 400000, private.vn_today() - 3, 'cash'), public.hh86_ncc_bo(t.op(61), t.dong(60), 'Ghi nhầm (giả)')$$);
select t.ok('61 Nợ về như cũ; dòng đối ứng cùng ngày, cùng cách trả', t.no(1) = 2800000 and (select v.moved_on = private.vn_today() - 3 and v.method = 'cash' and v.amount = 400000 from public.supplier_moves v where v.op_id = t.op(61)));
select t.ok('62 Bỏ lại cùng mã: không thêm', (public.hh86_ncc_bo(t.op(61), t.dong(60), 'Ghi nhầm (giả)') ->> 'repeat')::boolean and t.no(1) = 2800000);
select t.blocked_with('63 Bỏ lần nữa', 'HH86_NCC_VOIDED', $$select public.hh86_ncc_bo(t.op(62), t.dong(60), 'Giả')$$);
select t.blocked_with('64 Bỏ dòng đối ứng', 'HH86_NCC_MOVE', $$select public.hh86_ncc_bo(t.op(62), t.dong(61), 'Giả')$$);
select t.blocked_with('65 Thiếu lý do', 'HH86_NCC_REASON', $$select public.hh86_ncc_bo(t.op(62), t.dong(30), '')$$);
select t.runs('66 Dòng đã bỏ thì không tính là trùng', $$select t.pay(t.op(63), t.n(1), 'payment', 400000, private.vn_today() - 3, 'cash')$$);
select t.ok('67 Số dư sau mỗi dòng: dòng cuối = số còn nợ', (select so_du from public.hh86_ncc_so(t.n(1)) order by moved_on desc, id desc limit 1) = t.no(1) and t.no(1) = 2400000);

-- 4. Quyền --------------------------------------------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('70 Kế toán xem được số nợ và sổ', t.no(1) = 2400000 and (select count(*) > 0 from public.hh86_ncc_so(t.n(1))) and (select count(*) > 0 from public.supplier_moves));
select t.blocked_with('71 Kế toán không ghi', 'HH86_NOT_ALLOWED', $$select t.pay(t.op(70), t.n(1), 'payment', 5, null, 'cash')$$);
select t.blocked_with('72 Kế toán không thêm NCC', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_them(t.op(70), 'X', null, private.vn_today(), 0)$$);
select t.blocked_with('73 Kế toán không bỏ dòng', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_bo(t.op(70), t.dong(30), 'Giả')$$);
select t.blocked_with('74 Kế toán không sửa NCC', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_sua(t.n(1), 'X', null, true)$$);
select t.as_user(:A);
select t.blocked_with('75 Bán hàng không xem', 'HH86_NOT_ALLOWED', $$select * from public.hh86_ncc_xem()$$);
select t.blocked_with('76 Bán hàng không xem sổ', 'HH86_NOT_ALLOWED', $$select * from public.hh86_ncc_so(t.op(1))$$);
select t.ok('77 Bán hàng đọc thẳng bảng: không thấy dòng nào', (select count(*) from public.suppliers) + (select count(*) from public.supplier_moves) = 0);
select t.as_user(:M);
select t.ok('78 Marketing cũng không', (select count(*) from public.suppliers) + (select count(*) from public.supplier_moves) = 0);
select t.blocked_with('79 Marketing không ghi', 'HH86_NOT_ALLOWED', $$select t.pay(t.op(70), t.op(1), 'payment', 5, null, 'cash')$$);
select t.as_user(null);
select t.blocked_with('80 Chưa đăng nhập không gọi được', 'permission denied', $$select * from public.hh86_ncc_xem()$$);
select t.as_user(:O);
select t.blocked('81 Chủ cũng không thêm thẳng vào sổ', $$insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, note) values (t.op(71), 'x', t.n(1), private.vn_today(), 'adjust', 1, 'x')$$);
select t.as_admin();
select t.blocked_with('82 Không sửa dòng sổ', 'HH86_NCC_LOCKED', $$update public.supplier_moves set amount = 1$$);
select t.blocked('83 Không xóa dòng sổ', $$delete from public.supplier_moves$$);
select t.blocked('84 Không xóa NCC', $$delete from public.suppliers$$);
select t.blocked_with('85 Không đổi ngày bắt đầu', 'HH86_NCC_LOCKED', $$update public.suppliers set started_on = started_on - 1$$);

-- 5. Nối với kho: từng dòng của bảng mục 1 --------------------------------------------------------------------------------------------------
insert into public.products (sku, name, base_unit) values ('T-A', 'Chả giả A', 'kg'), ('T-B', 'Chả giả B', 'kg');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('10000000-0000-0000-0000-000000000001', 'T-01', 'Khách giả 1', 't_rest', :A, '0900 000 001', 'active');
create function t.d(n integer) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.l(n integer) returns uuid language sql immutable as $$ select ('30000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.don(n integer, q numeric) returns void language sql as $$
  insert into public.orders (id, customer_id, status, delivery_on) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today());
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n), t.d(n), 'T-A', q, 500000, 'manual') $$;
create function t.thang(i integer, n integer, c bigint, ncc integer) returns json language sql as $$
  select public.hh86_kho_giao_thang(t.op(i), t.d(n), jsonb_build_array(jsonb_build_object('line_id', t.l(n), 'cost', c, 'supplier_id', t.n(ncc))), thu.thay(t.d(n))) $$;
create function t.lo(i integer) returns uuid language sql security definer set search_path = '' as $$ select lot_id from public.stock_moves where op_id = t.op(i) and lot_id is not null and for_op is null order by id limit 1 $$;
create function t.lo_thang(n integer, s text) returns uuid language sql security definer set search_path = '' as $$ select id from public.stock_lots where order_line_id = t.l(n) and sku = s order by seq desc limit 1 $$;
create function t.ton(s text) returns numeric language sql as $$ select ton from public.hh86_kho_ton() where sku = s $$;
create function t.cho(n integer) returns bigint language sql as $$ select cho_gia from public.hh86_ncc_xem() where id = t.n(n) $$;
-- Mỗi (lô, NCC): sổ NCC phải bằng đúng số lẽ ra nợ.
create function t.khop() returns boolean language sql security definer set search_path = '' as $$
  select not exists (select 1 from public.stock_lots l cross join lateral private.supplier_lot_due(l.id) d
                      where coalesce(round(d.qty * d.unit_cost), 0) <> coalesce((select sum(m.amount) from public.supplier_moves m where m.lot_id = l.id and m.supplier_id = d.supplier_id), 0)) $$;
grant execute on all functions in schema t to authenticated, anon;
select t.as_user(:O);
select t.runs('100 Hai xưởng mới, không nợ', $$select public.hh86_ncc_them(t.op(100), 'Xưởng kho 1', null, private.vn_today(), 0), public.hh86_ncc_them(t.op(101), 'Xưởng kho 2', null, private.vn_today(), 0)$$);
select t.runs('101 Bật kho A, B với tồn đầu', $$select public.hh86_kho_bat(t.op(102), 'T-A', '[{"qty":10,"cost":380000}]'), public.hh86_kho_bat(t.op(103), 'T-B', '[]')$$);
select t.ok('102 Tồn đầu kho không tạo nợ', t.no(100) = 0 and t.no(101) = 0);
select t.runs('103 Nhập 10 kg giá 400.000 của xưởng 1', $$select public.hh86_kho_nhap_lo(t.op(110), 'T-A', 10, 400000, null, null, null, t.n(100))$$);
select t.ok('104 Nợ 4.000.000, đúng ngày nhập, gắn lô', t.no(100) = 4000000 and (select count(*) = 1 and bool_and(kind = 'lot_in' and lot_id = t.lo(110) and moved_on = private.vn_today()) from public.hh86_ncc_so(t.n(100))));
select t.ok('105 Gửi lại cùng lần nhập: nợ không đổi', (public.hh86_kho_nhap_lo(t.op(110), 'T-A', 10, 400000, null, null, null, t.n(100)) ->> 'repeat')::boolean and t.no(100) = 4000000);
select t.blocked_with('106 Cùng mã, đổi NCC', 'HH86_REQUEST_CONFLICT', $$select public.hh86_kho_nhap_lo(t.op(110), 'T-A', 10, 400000, null, null, null, t.n(101))$$);
select t.runs('107 Trả lại 2 kg lỗi', $$select public.hh86_kho_tra_xuong(t.op(111), t.lo(110), 2, 'Lỗi (giả)')$$);
select t.ok('108 Còn 3.200.000', t.no(100) = 3200000);
select t.runs('109 Trả tiền 2.000.000', $$select t.pay(t.op(112), t.n(100), 'payment', 2000000, null, 'transfer')$$);
select t.ok('110 Còn 1.200.000 (đúng ví dụ trong thiết kế)', t.no(100) = 1200000);
select t.runs('111 Sửa giá lô thành 390.000', $$select public.hh86_kho_sua_gia_lo(t.op(113), t.lo(110), 390000, 'Giá đúng (giả)')$$);
select t.ok('112 Giảm 8 × 10.000', t.no(100) = 1120000);
select t.runs('113 Bỏ lần trả 2 kg', $$select public.hh86_kho_bo(t.op(114), t.op(111), 'Giả')$$);
select t.ok('114 Tăng lại 2 × 390.000', t.no(100) = 1900000);
select t.blocked_with('115 Trả lô của xưởng 1 cho xưởng 2', 'HH86_NCC_LOT', $$select public.hh86_kho_tra_xuong(t.op(115), t.lo(110), 1, 'Giả', t.n(101))$$);
select t.blocked_with('116 NCC không có', 'HH86_NCC_NOT_FOUND', $$select public.hh86_kho_nhap_lo(t.op(115), 'T-A', 1, 1, null, null, null, t.op(115))$$);
select t.blocked_with('117 Dòng theo lô không bỏ ở sổ NCC', 'HH86_NCC_FROM_STOCK', $$select public.hh86_ncc_bo(t.op(115), t.dong(110), 'Giả')$$);
select t.runs('118 Nhập 3,001 kg giá 333.333, trả ba lần cho hết lô', $$select public.hh86_kho_nhap_lo(t.op(116), 'T-A', 3.001, 333333, null, null, null, t.n(101)),
  public.hh86_kho_tra_xuong(t.op(117), t.lo(116), 1, 'Giả'), public.hh86_kho_tra_xuong(t.op(118), t.lo(116), 1.333, 'Giả'), public.hh86_kho_tra_xuong(t.op(119), t.lo(116), 0.668, 'Giả')$$);
select t.ok('119 Trả hết lô: nợ của lô đúng 0 đồng', t.no(101) = 0 and (select count(*) from public.hh86_ncc_so(t.n(101))) = 4);
select t.runs('120 Nhập nhầm rồi bỏ lần nhập', $$select public.hh86_kho_nhap_lo(t.op(120), 'T-B', 7, 200000, null, null, null, t.n(101)), public.hh86_kho_bo(t.op(121), t.op(120), 'Giả')$$);
select t.ok('121 Nợ về 0', t.no(101) = 0);
select t.runs('122 Nhập không chọn NCC', $$select public.hh86_kho_nhap_lo(t.op(122), 'T-B', 5, 210000)$$);
select t.ok('123 Không ai bị ghi nợ', t.no(100) = 1900000 and t.no(101) = 0);
select t.runs('124 Trả xưởng 1 kg tồn đầu, chọn xưởng 2', $$select public.hh86_kho_tra_xuong(t.op(123), t.lo(102), 1, 'Giả', t.n(101))$$);
select t.ok('125 Giảm nợ xưởng 2 đúng giá lô đó', t.no(101) = -380000);
select t.runs('126 Trả 1 kg tồn đầu, không chọn NCC', $$select public.hh86_kho_tra_xuong(t.op(124), t.lo(102), 1, 'Giả')$$);
select t.ok('127 Không đụng nợ ai', t.no(100) = 1900000 and t.no(101) = -380000);
select t.runs('128 Các việc khác của kho: biếu, đếm, chuyển loại, vay, trả hàng vay', $$select public.hh86_kho_xuat_khac(t.op(130), 'gift', 'T-A', 1, 'Giả'), public.hh86_kho_xuat_khac(t.op(131), 'spoiled', 'T-A', 1, 'Giả'),
  public.hh86_kho_chuyen_loai(t.op(132), 'T-A', 'T-B', 8), public.hh86_kho_vay(t.op(133), 'T-A', 6, 'Quán giả'), public.hh86_kho_tra_vay(t.op(134), t.lo(133), 2),
  public.hh86_kho_kiem_dem(t.op(135), '[{"sku":"T-B","counted":12,"seen":13}]')$$);
select t.ok('129 Không đổi nợ', t.no(100) = 1900000 and t.no(101) = -380000 and t.khop());

-- 6. Giao thẳng, và các việc của đơn ----------------------------------------------------------------------------------------------------------
select t.runs('130 Đơn 1: 4 kg giao thẳng từ xưởng 2, giá 395.000', $$select t.don(1, 4), t.thang(140, 1, 395000, 101)$$);
select t.ok('131 Tăng 1.580.000', t.no(101) = -380000 + 1580000);
select t.runs('132 Xưởng giao thiếu 1 kg', $$insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values (t.l(1), 'short', -1, 'Giả', 'approved')$$);
select t.ok('133 Nợ theo số thật nhận: 3 kg', t.no(101) = -380000 + 1185000);
select t.runs('134 Xưởng giao nhầm: 1 kg là B', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  (t.l(1), 'wrong_item', 'T-A', 500000, -1, 'Giả', 'approved'), (t.l(1), 'wrong_item', 'T-B', 450000, 1, 'Giả', 'approved')$$);
select t.ok('135 A còn 2 kg; lô B chờ giá, không coi là 0 đồng', t.no(101) = -380000 + 790000 and t.cho(101) = 1 and t.cho(100) = 0);
select t.runs('136 Điền giá lô B 210.000', $$select public.hh86_kho_sua_gia_lo(t.op(141), t.lo_thang(1, 'T-B'), 210000)$$);
select t.ok('137 Nợ tự tăng, hết chờ giá', t.no(101) = -380000 + 1000000 and t.cho(101) = 0);
select t.runs('138 Khách trả 1 kg A, bán lại được', $$select public.hh86_ghi_tra_hang(t.op(142), t.l(1), 1, 'Lý do giả', 'late', 'approved', null)$$);
select t.runs('139 …', $$insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.op(143), t.d(1), t.l(1), t.op(142), 1, 'resell')$$);
select t.ok('140 Khách trả hàng: nợ xưởng không đổi', t.no(101) = 620000);
select t.runs('141 Trả 1 kg đó cho xưởng', $$select public.hh86_kho_tra_xuong(t.op(144), t.lo_thang(1, 'T-A'), 1, 'Giả')$$);
select t.ok('142 Giờ mới giảm 395.000', t.no(101) = 225000);
select t.runs('143 Đơn 2: 2 kg giao thẳng, rồi đưa về chưa giao', $$select t.don(2, 2), t.thang(145, 2, 400000, 101), public.hh86_ghi_huy_giao(t.op(146), t.d(2), 'undo_delivery', 'Giả', null, null, 'approved', null)$$);
select t.ok('144 Đưa về chưa giao: vẫn nợ xưởng', t.no(101) = 225000 + 800000);
select t.runs('145 Hàng chưa từng tới: bỏ phần nhập', $$select public.hh86_kho_bo(t.op(147), t.op(145), 'Giả')$$);
select t.ok('146 Hết nợ phần đó', t.no(101) = 225000);
select t.runs('147 Đơn 3: 1 kg giao thẳng, rồi hủy cả đơn', $$select t.don(3, 1), t.thang(148, 3, 400000, 101), public.hh86_ghi_huy_giao(t.op(149), t.d(3), 'cancel_order', 'Giả', null, 'failed_delivery', 'approved', null)$$);
select t.ok('148 Hủy đơn: vẫn nợ xưởng', t.no(101) = 625000);
select t.runs('149 Đơn 4: giao từ kho', $$select t.don(4, 1), 1 from (select 1) x$$);
select t.runs('150 …', $$update public.orders set status = 'delivered' where id = t.d(4)$$);
select t.ok('151 Bán hàng trong kho: không đổi nợ', t.no(100) = 1900000 and t.no(101) = 625000 and t.khop());

-- 7. Ngày bắt đầu, chuyển vay thành mua ---------------------------------------------------------------------------------------------------------
select t.runs('160 Đơn 5 không chọn NCC khi giao thẳng', $$select t.don(5, 1), public.hh86_kho_giao_thang(t.op(150), t.d(5), jsonb_build_array(jsonb_build_object('line_id', t.l(5), 'cost', 1000)), thu.thay(t.d(5)))$$);
select t.ok('161 Không ai bị ghi nợ', t.no(100) = 1900000 and t.no(101) = 625000);
select t.as_admin();
-- Lùi ngày bắt đầu kho để nhập được lô có ngày cũ; xưởng 1 của phần này bắt đầu hôm nay.
set local session_replication_role = replica;
update public.stock_products set started_on = started_on - 5;
insert into public.products (sku, name, base_unit) values ('T-C', 'Chả giả C', 'kg');
insert into public.stock_products (sku, started_on, op_id, op_hash) values ('T-C', private.vn_today() - 5, t.op(159), 'x');
set local session_replication_role = origin;
select t.as_user(:O);
select t.runs('162 Nhập lô có ngày trước ngày bắt đầu của NCC', $$select public.hh86_kho_nhap_lo(t.op(160), 'T-C', 5, 100000, private.vn_today() - 2, null, null, t.n(100))$$);
select t.ok('163 Không tạo nợ (đã nằm trong nợ đầu kỳ)', t.no(100) = 1900000);
select t.runs('164 Sửa giá lô đó, rồi trả xưởng 1 kg', $$select public.hh86_kho_sua_gia_lo(t.op(161), t.lo(160), 110000, 'Giả'), public.hh86_kho_tra_xuong(t.op(162), t.lo(160), 1, 'Giả')$$);
select t.ok('165 Chỉ giảm phần trả', t.no(100) = 1790000);
select t.blocked_with('166 Chuyển vay thành mua: thiếu giá', 'HH86_STOCK_COST', $$select public.hh86_kho_chuyen_mua(t.op(170), t.lo(133), t.n(100), null, thu.con(t.lo(133)))$$);
select t.blocked_with('167 … thiếu NCC', 'HH86_NCC_NOT_FOUND', $$select public.hh86_kho_chuyen_mua(t.op(170), t.lo(133), null, 1, thu.con(t.lo(133)))$$);
select t.blocked_with('168 … không phải lô vay', 'HH86_STOCK_LOT', $$select public.hh86_kho_chuyen_mua(t.op(170), t.lo(110), t.n(100), 1, thu.con(t.lo(110)))$$);
select t.runs('169 Vay 6, đã trả 2: chuyển 4 kg còn nợ thành mua, giá 405.000', $$select public.hh86_kho_chuyen_mua(t.op(170), t.lo(133), t.n(100), 405000, thu.con(t.lo(133)))$$);
select t.ok('170 Thành nợ tiền 1.620.000; hết nợ hàng', t.no(100) = 1790000 + 1620000);
select t.ok('171 Gửi lại: không ghi thêm', (public.hh86_kho_chuyen_mua(t.op(170), t.lo(133), t.n(100), 405000, 4) ->> 'repeat')::boolean and t.no(100) = 3410000);
select t.blocked_with('172 Không trả hàng vay nữa', 'HH86_STOCK_BORROW_OVER', $$select public.hh86_kho_tra_vay(t.op(171), t.lo(133), 1)$$);
select t.blocked_with('173 Không chuyển lần nữa', 'HH86_STOCK_BORROW_OVER', $$select public.hh86_kho_chuyen_mua(t.op(171), t.lo(133), t.n(100), 1, thu.con(t.lo(133)))$$);
create temp table giu_ton as select t.ton('T-A') as a;
select t.runs('174 Ghi nhầm: bỏ', $$select public.hh86_kho_bo(t.op(172), t.op(170), 'Giả')$$);
select t.ok('175 Hết nợ tiền, lại còn nợ hàng 4 kg, tồn không đổi', t.no(100) = 1790000 and t.ton('T-A') = (select a from giu_ton));
select t.runs('176 … trả hàng vay 1, chuyển 3 kg thành mua của xưởng 2', $$select public.hh86_kho_tra_vay(t.op(173), t.lo(133), 1), public.hh86_kho_chuyen_mua(t.op(174), t.lo(133), t.n(101), 400000, thu.con(t.lo(133)))$$);
select t.ok('177 Nợ xưởng 2 thêm 1.200.000', t.no(101) = 1825000 and t.no(100) = 1790000);
select t.runs('178 Sửa giá lô vay đã mua', $$select public.hh86_kho_sua_gia_lo(t.op(175), t.lo(133), 410000, 'Giả')$$);
select t.ok('179 Tăng 3 × 10.000', t.no(101) = 1855000 and t.khop());
select t.as_user(:K);
select t.blocked_with('180 Kế toán không chuyển vay thành mua', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_chuyen_mua(t.op(176), t.lo(133), t.n(100), 1, thu.con(t.lo(133)))$$);
select t.as_admin();
select t.ok('181 Chạy lại phần tính nợ của mọi lô: không thêm dòng nào', (select count(*) from public.supplier_moves) = (select t.dem('supplier_moves') from (select count(private.supplier_lot_sync(id, t.op(180), 'x', 'lot_fix', private.vn_today(), null)::text) from public.stock_lots) x));
select t.ok('182 Không lô nào âm, dòng gán lô tổng 0', not exists (select 1 from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0) and not exists (select 1 from public.stock_moves where kind = 'assign' group by op_id, for_op having sum(qty) <> 0));

-- 9. Nhật ký, sao lưu, không đụng khách hàng ----------------------------------------------------------------------------------------------
select t.as_admin();
select t.ok('190 Mỗi lần ghi có đúng một dòng nhật ký', (select count(*) from public.audit_log where table_name = 'supplier_moves') = t.dem('supplier_moves')
  and (select count(*) from public.audit_log where table_name = 'suppliers') = t.dem('suppliers') + 1);
select t.ok('191 Sao lưu đủ dòng ba bảng', (select count(*) = 3 and bool_and((f ->> 'so_dong')::bigint = t.dem(f ->> 'bang')) from json_array_elements(public.hh86_sao_luu_xuat() -> 'fingerprint') f where f ->> 'bang' like 'supplier%'));
select t.ok('192 Không tạo khoản nợ khách, khoản thu, chi phí nào', t.dem('payments') + t.dem('refunds') + t.dem('monthly_expenses') + t.dem('order_expenses') = 0);

-- 10. N3: đối chiếu tiền tuần có dòng "Trả NCC" ---------------------------------------------------------------------------------------------
-- W: thứ Hai cách đây ba tuần. Tiền ra = tiền đã trả trừ tiền NCC trả lại, theo ngày của dòng.
\set W '(date_trunc(''week'', private.vn_today())::date - 21)'
select t.as_user(:O);
create temp table ncc3 (k text primary key, id uuid); grant all on ncc3 to authenticated;
insert into ncc3 select 'a', (public.hh86_ncc_them(t.op(300), 'Xưởng tuần giả', null, private.vn_today() - 60, 9000000, 'Sổ giả') ->> 'supplier_id')::uuid;
create temp table tuan0 as select w.* from public.hh86_tien_tuan(:W) w;
create temp table tuan0s as select w.* from public.hh86_tien_tuan(:W + 7) w;
select t.ok('200 Tuần chưa trả NCC: hai số bằng 0', (select supplier_transfer = 0 and supplier_cash = 0 from tuan0));
create temp table lan3 as select t.pay(t.op(301), id, 'payment', 1500000, :W, 'transfer') as r from ncc3;
select t.runs('201 Trả thêm chuyển khoản, tiền mặt, NCC hoàn lại', format($$select t.pay(t.op(302), %1$L, 'payment', 700000, %2$L::date + 6, 'transfer'), t.pay(t.op(303), %1$L, 'payment', 400000, %2$L::date + 3, 'cash'),
  public.hh86_ncc_ghi(t.op(304), %1$L, 'refund', 100000, %2$L::date + 3, 'cash'), t.pay(t.op(305), %1$L, 'payment', 250000, %2$L::date + 7, 'cash'),
  public.hh86_ncc_ghi(t.op(306), %1$L, 'goods', 5000000, %2$L::date + 2, null, 'Gia vị giả'), public.hh86_ncc_ghi(t.op(307), %1$L, 'adjust', -30000, %2$L::date + 2, null, 'Bớt giả')$$, (select id from ncc3), :W));
select t.ok('202 Chuyển khoản ra 2.200.000 (cả thứ Hai và Chủ nhật), tiền mặt ra 400.000 − 100.000', (select supplier_transfer = 2200000 and supplier_cash = 300000 from public.hh86_tien_tuan(:W)));
select t.ok('203 Thứ Hai tuần sau thuộc tuần sau', (select supplier_transfer = 0 and supplier_cash = 250000 from public.hh86_tien_tuan(:W + 7)));
select t.ok('204 Nhận hàng, điều chỉnh, nợ đầu kỳ không phải tiền ra; các số cũ không đổi', (select (to_jsonb(w) - 'supplier_transfer' - 'supplier_cash' - 'supplier_rows') = (select to_jsonb(x) - 'supplier_transfer' - 'supplier_cash' - 'supplier_rows' from tuan0 x) from public.hh86_tien_tuan(:W) w));
select t.blocked_with('205 Lưu số thực không trừ tiền trả NCC, không ghi chú: bị hỏi lý do', 'HH86_NOTE_REQUIRED', format($$insert into public.cash_checks (week_start, transfer_actual, cash_actual) values (%L, 0, 0)$$, :W));
select t.runs('206 Số thực đã trừ tiền trả NCC: khớp, không cần ghi chú', format($$insert into public.cash_checks (week_start, transfer_actual, cash_actual, supplier_transfer_app) select %L, pay_transfer + deposit_transfer - refund_transfer - ship_transfer - 2200000, pay_cash + deposit_cash - refund_cash - ship_cash - 300000, 77 from public.hh86_tien_tuan(%L)$$, :W, :W));
select t.ok('207 Máy chủ tự chụp hai số, không nhận số gửi lên', (select supplier_transfer_app = 2200000 and supplier_cash_app = 300000 from public.cash_checks where week_start = :W));
select t.runs('208 Bỏ một dòng trả tiền', format($$select public.hh86_ncc_bo(t.op(308), %s, 'Ghi nhầm giả')$$, (select r -> 'dong' ->> 0 from lan3)));
select t.ok('209 Tuần đó còn 700.000, tuần hiện tại không đổi', (select supplier_transfer = 700000 and supplier_cash = 300000 from public.hh86_tien_tuan(:W)) and (select supplier_transfer from public.hh86_tien_tuan(date_trunc('week', private.vn_today())::date)) >= 0);
select t.ok('210 Lần đối chiếu đã lưu giữ số cũ', (select supplier_transfer_app = 2200000 from public.cash_checks where week_start = :W));
select t.ok('211 Cộng mọi tuần khớp tổng tiền đã trả trong sổ', (select sum(w.supplier_transfer + w.supplier_cash) from generate_series(date_trunc('week', private.vn_today() - 70)::date, private.vn_today(), interval '7 days') g, lateral public.hh86_tien_tuan(g::date) w)
  = (select -sum(amount) from public.supplier_moves where kind in ('payment', 'refund') and moved_on >= date_trunc('week', private.vn_today() - 70)::date));
do $$ declare d json; begin
  perform t.pay(t.op(309), (select id from ncc3), 'payment', 700000, (select moved_on from public.supplier_moves where op_id = t.op(302)), 'transfer');
  perform t.ok('212 Nghi trùng kèm chi tiết khoản cũ', false, 'không lỗi');
exception when others then get stacked diagnostics d = pg_exception_detail;
  perform t.ok('212 Nghi trùng kèm chi tiết khoản cũ: lúc ghi, số tiền dương, loại', sqlerrm = 'HH86_NGHI_TRUNG' and (d ->> 'at')::timestamptz is not null and (d ->> 'amount')::bigint = 700000 and d ->> 'kind' = 'payment', d::text); end $$;
select t.as_user(:K);
select t.ok('213 Kế toán xem được', (select supplier_transfer = 700000 from public.hh86_tien_tuan(:W)));
select t.as_user(:A);
select t.blocked_with('214 Bán hàng không xem được tiền tuần', 'HH86_FIELD_NOT_ALLOWED', $$select * from public.hh86_tien_tuan(current_date)$$);
select t.as_admin();

-- 11. Codex soát bbaeaa3..e057ff9, e62eac4..a378963 (22/12/2026) -----------------------------------------------------------------------------
-- Mã cũ chưa có hàm hh86_ncc_mo, hh86_ncc_gia: dùng t.chk để mục đó trượt chứ không dừng cả bài.
insert into public.products (sku, name, base_unit) values ('S-A', 'Giả SA', 'kg'), ('S-B', 'Giả SB', 'kg'), ('S-C', 'Giả chưa theo dõi kho', 'kg');
create function t.don2(n integer, s1 text, q1 numeric, s2 text, q2 numeric) returns void language sql as $$
  insert into public.orders (id, customer_id, status, delivery_on) values (t.d(n), '10000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today());
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source, created_at) values (t.l(n * 10), t.d(n), s1, q1, 500000, 'manual', now() - interval '1 minute');
  insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) select t.l(n * 10 + 1), t.d(n), s2, q2, 510000, 'manual' where s2 is not null $$;
create function t.thang2(i integer, n integer, dong integer, c bigint, ncc integer) returns json language sql as $$
  select public.hh86_kho_giao_thang(t.op(i), t.d(n), jsonb_build_array(jsonb_build_object('line_id', t.l(dong), 'cost', c, 'supplier_id', t.n(ncc))), thu.thay(t.d(n))) $$;
create function t.nham(l uuid, s text, q numeric) returns void language sql as $$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (l, 'wrong_item', null, null, -q, 'Giao nhầm giả', 'approved'), (l, 'wrong_item', s, 450000, q, 'Giao nhầm giả', 'approved') $$;
create function t.mon(n integer) returns json language plpgsql as $$ declare j json; begin execute 'select public.hh86_ncc_mo($1) -> ''items'' -> 0' into j using t.n(n); return j; end $$;
create function t.gia(i integer, n integer, c bigint, g text) returns json language plpgsql as $$ declare j json; begin execute 'select public.hh86_ncc_gia($1, $2, $3, $4)' into j using t.op(i), (t.mon(n) ->> 'id')::bigint, c, g; return j; end $$;
create function t.tra(i integer, n integer, a bigint, thay bigint) returns json language plpgsql as $$ declare j json; begin execute 'select public.hh86_ncc_ghi($1, $2, ''payment'', $3, null, ''cash'', null, false, $4)' into j using t.op(i), t.n(n), a, thay; return j; end $$;
grant execute on all functions in schema t to authenticated, anon;
select t.as_user(:O);
-- Mục 1: hàng dư lúc đếm không phải hàng xưởng đã giao.
select t.runs('300 Nhập 10 kg giá 400.000, đếm được 12', $$select public.hh86_ncc_them(t.op(400), 'Xưởng Codex 1', null, private.vn_today(), 0), public.hh86_kho_bat(t.op(401), 'S-A', '[]'), public.hh86_kho_nhap_lo(t.op(402), 'S-A', 10, 400000, null, null, null, t.n(400)),
  public.hh86_kho_kiem_dem(t.op(403), '[{"sku":"S-A","counted":12,"seen":10}]')$$);
select t.blocked_with('301 Trả xưởng 12 kg: chặn', 'HH86_STOCK_LOT_RECEIVED', $$select public.hh86_kho_tra_xuong(t.op(404), t.lo(402), 12, 'Giả')$$);
select t.ok('302 Nợ vẫn 4.000.000', t.no(400) = 4000000);
select t.runs('303 Trả 4 rồi trả 6: đủ 10 kg đã mua', $$select public.hh86_kho_tra_xuong(t.op(405), t.lo(402), 4, 'Giả'), public.hh86_kho_tra_xuong(t.op(406), t.lo(402), 6, 'Giả')$$);
select t.blocked_with('304 Trả thêm 1 kg dư: chặn', 'HH86_STOCK_LOT_RECEIVED', $$select public.hh86_kho_tra_xuong(t.op(407), t.lo(402), 1, 'Giả')$$);
select t.ok('305 Nợ đúng 0, tồn còn 2', t.no(400) = 0 and t.ton('S-A') = 2);
select t.runs('306 Bỏ lần trả 6, trả lại được', $$select public.hh86_kho_bo(t.op(408), t.op(406), 'Giả'), public.hh86_kho_tra_xuong(t.op(409), t.lo(402), 5, 'Giả')$$);
select t.ok('307 Còn nợ 1 kg', t.no(400) = 400000);
select t.runs('308 Nhập 3 kg, trả 1, hàng dư 5', $$select public.hh86_ncc_them(t.op(410), 'Xưởng Codex 2', null, private.vn_today(), 0), public.hh86_kho_bat(t.op(411), 'S-B', '[]')$$);
select public.hh86_kho_kiem_dem(t.op(412), '[{"sku":"S-B","counted":5,"seen":0}]');
select public.hh86_kho_nhap_lo(t.op(413), 'S-B', 3, 200000, null, null, null, t.n(410)), public.hh86_kho_tra_xuong(t.op(414), t.lo(413), 1, 'Giả');
select t.blocked_with('309 Bỏ lần nhập khi đã trả một phần: phải bỏ lần trả trước', 'HH86_STOCK_LOT_USED', $$select public.hh86_kho_bo(t.op(415), t.op(413), 'Giả')$$);
select t.ok('310 Nợ 2 kg', t.no(410) = 400000);

-- Mục 2: hai dòng cùng sản phẩm, một dòng lấy kho (kho hết hàng), một dòng giao thẳng.
select t.runs('319 Xuất hết hàng trong kho', $$select public.hh86_kho_xuat_khac(t.op(420), 'gift', 'S-A', t.ton('S-A'), 'Giả')$$); select t.don2(41, 'S-A', 2, 'S-A', 3);
select t.runs('320 Giao thẳng dòng thứ hai 3 kg', $$select t.thang2(421, 41, 411, 400000, 400)$$);
select t.as_admin();
select t.ok('321 Lô giao thẳng về đúng 0, không âm', (select sum(qty) = 0 from public.stock_moves where lot_id = (select id from public.stock_lots where order_line_id = t.l(411))));
select t.ok('322 Dòng lấy kho không lấy lô của dòng kia: 2 kg chưa có lô', (select sum(qty) = -2 and bool_and(lot_id is null) from public.stock_moves where order_line_id = t.l(410)));
select t.as_user(:O);
select t.ok('323 Giá vốn theo lô: dòng giao thẳng 1.200.000, dòng kia chưa có giá', (select lot_cost = 1200000 from public.hh86_kho_don(t.d(41)) where order_line_id = t.l(411)) and (select lot_cost = 0 and qty_no_cost = 2 from public.hh86_kho_don(t.d(41)) where order_line_id = t.l(410)));
select t.runs('324 Nhập bù 2 kg giá 390.000', $$select public.hh86_kho_nhap_lo(t.op(422), 'S-A', 2, 390000)$$);
select t.ok('325 Lô mới bù đúng dòng còn thiếu', (select lot_cost = 780000 and qty_no_cost = 0 from public.hh86_kho_don(t.d(41)) where order_line_id = t.l(410)) and t.ton('S-A') = 0);

-- Mục 3: giao thẳng 4 kg A, thật ra 1 kg là sản phẩm chưa theo dõi kho.
select public.hh86_ncc_them(t.op(430), 'Xưởng Codex 3', null, private.vn_today(), 0); select t.don2(42, 'S-A', 4, null, null); select t.thang2(431, 42, 420, 400000, 430); select t.nham(t.l(420), 'S-C', 1);
select t.ok('330 Nợ 1.200.000 và báo 1 phần hàng chờ giá (không im lặng mất nợ)', t.no(430) = 1200000 and t.cho(430) = 1, t.no(430) || ' ' || t.cho(430));
select t.chk('331 Phần chờ giá nêu đúng sản phẩm, số lượng, đơn', $$select (m ->> 'sku') = 'S-C' and (m ->> 'qty')::numeric = 1 and m ->> 'unit_cost' is null and (m ->> 'order_no')::bigint = (select order_no from public.orders where id = t.d(42)) from t.mon(430) m$$);
select t.chk('332 Chủ điền giá 300.000: nợ đúng 1.500.000, hết chờ giá', $$(t.gia(432, 430, 300000, null) ->> 'con_no')::bigint = 1500000 and t.cho(430) = 0$$);
select t.chk('333 Gửi lại cùng mã: không ghi thêm', $$(t.gia(432, 430, 300000, null) ->> 'repeat')::boolean and t.no(430) = 1500000$$);
select t.blocked_with('334 Sửa giá mà thiếu lý do', 'HH86_NCC_REASON', $$select t.gia(433, 430, 310000, ' ')$$);
select t.chk('335 Sửa giá 310.000: chỉ ghi phần chênh', $$(t.gia(433, 430, 310000, 'Giá đúng giả') ->> 'con_no')::bigint = 1510000$$);
select t.runs('336 Khai giao nhầm thêm 0,5 kg sang sản phẩm đó', $$select t.nham(t.l(420), 'S-C', 0.5)$$);
select t.ok('337 Nợ tự tính tiếp theo giá đã điền: 2,5 × 400.000 + 1,5 × 310.000', t.no(430) = 1465000 and t.cho(430) = 0, t.no(430)::text);
select t.runs('338 Hóa ra không nhầm: Sửa ghi sai, đổi 1,5 kg về lại đúng hàng', $$insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(420), 'entry_fix', 'S-C', 450000, -1.5, 'Giả', 'approved'), (t.l(420), 'entry_fix', 'S-A', 500000, 1.5, 'Giả', 'approved')$$);
select t.ok('339 Về đúng 4 kg A: 1.600.000', t.no(430) = 1600000 and t.cho(430) = 0, t.no(430)::text);
select t.blocked_with('340 Dòng này không bỏ ở sổ NCC', 'HH86_NCC_FROM_STOCK', $$select public.hh86_ncc_bo(t.op(434), (select max(id) from public.supplier_moves where kind = 'item'), 'Giả')$$);
select t.blocked_with('341 Phần hàng không có', 'HH86_NCC_ITEM', $$select public.hh86_ncc_gia(t.op(434), 999999, 1)$$);
select t.don2(43, 'S-A', 2, null, null); select t.thang2(435, 43, 430, 400000, 430); select t.nham(t.l(430), 'S-B', 1);
select t.ok('342 Giao nhầm sang sản phẩm ĐANG theo dõi kho: vẫn là lô chờ giá như cũ, không ghi hai nơi', t.no(430) = 2000000 and t.cho(430) = 1);
select t.don2(44, 'S-A', 2, null, null); select t.runs('343 Giao thẳng không chọn NCC, giao nhầm: không ai bị ghi nợ', $$select public.hh86_kho_giao_thang(t.op(436), t.d(44), jsonb_build_array(jsonb_build_object('line_id', t.l(440), 'cost', 1000)), thu.thay(t.d(44)))$$); select t.nham(t.l(440), 'S-C', 1);
select t.ok('344 … không thêm phần chờ giá', t.cho(430) = 1);
select t.as_user(:K); select t.blocked_with('345 Kế toán không điền giá', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_gia(t.op(437), 1, 1)$$);
select t.as_user(:A); select t.blocked_with('346 Bán hàng không mở sổ', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_mo(t.op(1))$$); select t.chk('347 Bán hàng không thấy dòng nào', $$(select count(*) from public.supplier_items) = 0$$);
select t.as_user(:O); select t.blocked('348 Chủ không thêm thẳng', $$insert into public.supplier_items (op_id, op_hash, supplier_id, order_line_id, delivery_no, sku, unit_cost) values (t.op(438), 'x', t.n(430), t.l(420), 1, 'S-C', 1)$$);
select t.as_admin(); select t.blocked_with('349 Không sửa', 'HH86_NCC_LOCKED', $$update public.supplier_items set qty = 9$$);

-- Mục 4: khoản ghi tay, điều chỉnh cũng qua chốt nghi trùng.
select t.as_user(:O);
select t.runs('350 Mua ngoài kho 300.000, tăng nợ 70.000, giảm nợ 70.000', $$select public.hh86_ncc_ghi(t.op(440), t.n(430), 'goods', 300000, null, null, 'Gia vị giả'), public.hh86_ncc_ghi(t.op(441), t.n(430), 'adjust', 70000, null, null, 'Giả'), public.hh86_ncc_ghi(t.op(442), t.n(430), 'adjust', -70000, null, null, 'Giả')$$);
select t.blocked_with('351 Mua lần nữa, mã khác: hỏi lại', 'HH86_NGHI_TRUNG', $$select public.hh86_ncc_ghi(t.op(443), t.n(430), 'goods', 300000, null, null, 'Gia vị giả')$$);
select t.blocked_with('352 Tăng nợ lần nữa', 'HH86_NGHI_TRUNG', $$select public.hh86_ncc_ghi(t.op(443), t.n(430), 'adjust', 70000, null, null, 'Khác')$$);
select t.blocked_with('353 Giảm nợ lần nữa', 'HH86_NGHI_TRUNG', $$select public.hh86_ncc_ghi(t.op(443), t.n(430), 'adjust', -70000, null, null, 'Khác')$$);
select t.runs('354 Chủ xác nhận là khoản khác', $$select public.hh86_ncc_ghi(t.op(443), t.n(430), 'goods', 300000, null, null, 'Gia vị giả', true)$$);

-- Mục 5: một lần đọc; nợ đã đổi thì không ghi.
select t.chk('360 Số còn nợ và sổ trong cùng một lần đọc', $$select (m ->> 'con_no')::bigint = t.no(430) and (m -> 'rows' -> -1 ->> 'so_du')::bigint = t.no(430) and json_array_length(m -> 'rows') = (select count(*) from public.hh86_ncc_so(t.n(430))) from public.hh86_ncc_mo(t.n(430)) m$$);
select t.blocked_with('361 Trả theo số nợ cũ: không ghi', 'HH86_NCC_CHANGED', $$select t.tra(450, 430, 5000000, t.no(430) + 300000)$$);
select t.chk('362 Trả theo số đang đúng: ghi', $$(t.tra(450, 430, 100000, t.no(430)) ->> 'repeat')::boolean = false$$);
select t.chk('363 Gửi lại cùng mã sau khi nợ đã giảm: nhận ra, không báo đổi', $$(t.tra(450, 430, 100000, t.no(430) + 100000) ->> 'repeat')::boolean$$);
select t.blocked_with('364 Trả tiền mà không gửi số app đang hiện: không ghi', 'HH86_NCC_CHANGED', $$select public.hh86_ncc_ghi(t.op(451), t.n(430), 'payment', 100001, null, 'cash')$$);

-- Mục 6: tổng và danh sách Trả NCC trong một lần đọc.
select t.chk('370 Mọi tuần: cộng danh sách = tổng', $$select bool_and(x.t = w.supplier_transfer + w.supplier_cash) and sum(json_array_length(w.supplier_rows)) > 3 from generate_series(date_trunc('week', private.vn_today() - 70)::date, private.vn_today(), interval '7 days') g, lateral public.hh86_tien_tuan(g::date) w,
  lateral (select coalesce(-sum((e ->> 'amount')::bigint), 0) as t from json_array_elements(w.supplier_rows) e) x$$);
select t.as_admin();
select t.ok('380 Sổ mọi lô vẫn khớp', t.khop());

-- Kết quả -----------------------------------------------------------------------------------
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
