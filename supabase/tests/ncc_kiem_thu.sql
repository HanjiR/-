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
select t.runs('31 Trả một phần 500.000, tiền mặt', $$select public.hh86_ncc_ghi(t.op(31), t.n(2), 'payment', 500000, null, 'cash')$$);
select t.ok('32 Còn 700.000', t.no(2) = 700000);
select t.ok('33 Bấm hai lần: không ghi thêm', (public.hh86_ncc_ghi(t.op(31), t.n(2), 'payment', 500000, null, 'cash') ->> 'repeat')::boolean and t.no(2) = 700000);
select t.blocked_with('34 Cùng mã, khác số tiền', 'HH86_REQUEST_CONFLICT', $$select public.hh86_ncc_ghi(t.op(31), t.n(2), 'payment', 600000, null, 'cash')$$);
select t.blocked_with('35 Khoản khác, cùng ngày cùng số tiền: hỏi lại', 'HH86_NGHI_TRUNG', $$select public.hh86_ncc_ghi(t.op(32), t.n(2), 'payment', 500000, null, 'transfer')$$);
select t.runs('36 … xác nhận là khoản khác', $$select public.hh86_ncc_ghi(t.op(32), t.n(2), 'payment', 500000, null, 'transfer', null, true)$$);
select t.runs('37 Trả dư: thành trả trước', $$select public.hh86_ncc_ghi(t.op(33), t.n(2), 'payment', 300000, null, 'transfer')$$);
select t.ok('38 Còn nợ -100.000', t.no(2) = -100000);
select t.runs('39 NCC hoàn lại 100.000', $$select public.hh86_ncc_ghi(t.op(34), t.n(2), 'refund', 100000, null, 'cash')$$);
select t.runs('40 NCC bớt 50.000, rồi tính thêm 20.000', $$select public.hh86_ncc_ghi(t.op(35), t.n(2), 'adjust', -50000, null, null, 'Bớt (giả)'), public.hh86_ncc_ghi(t.op(36), t.n(2), 'adjust', 20000, null, null, 'Tiền đá (giả)')$$);
select t.ok('41 Còn -30.000', t.no(2) = -30000);
select t.blocked_with('42 Điều chỉnh thiếu lý do', 'HH86_NCC_REASON', $$select public.hh86_ncc_ghi(t.op(37), t.n(2), 'adjust', -1, null, null, ' ')$$);
select t.blocked_with('43 Hàng ngoài kho thiếu ghi chú', 'HH86_NCC_REASON', $$select public.hh86_ncc_ghi(t.op(37), t.n(2), 'goods', 1)$$);
select t.blocked_with('44 Trả tiền thiếu cách trả', 'HH86_NCC_METHOD', $$select public.hh86_ncc_ghi(t.op(37), t.n(2), 'payment', 1)$$);
select t.blocked_with('45 Số tiền 0', 'HH86_NCC_AMOUNT', $$select public.hh86_ncc_ghi(t.op(37), t.n(2), 'payment', 0, null, 'cash')$$);
select t.blocked_with('46 Trả tiền số âm', 'HH86_NCC_AMOUNT', $$select public.hh86_ncc_ghi(t.op(37), t.n(2), 'payment', -5, null, 'cash')$$);
select t.blocked_with('47 Trước ngày bắt đầu', 'HH86_NCC_DATE', $$select public.hh86_ncc_ghi(t.op(37), t.n(1), 'payment', 5, private.vn_today() - 11, 'cash')$$);
select t.blocked_with('48 Ngày mai', 'HH86_NCC_DATE', $$select public.hh86_ncc_ghi(t.op(37), t.n(1), 'payment', 5, private.vn_today() + 1, 'cash')$$);
select t.blocked_with('49 Loại lạ (dòng theo lô chỉ máy chủ ghi)', 'HH86_NCC_KIND', $$select public.hh86_ncc_ghi(t.op(37), t.n(1), 'lot_in', 5, null, null, 'Giả')$$);
select t.blocked_with('50 NCC không có', 'HH86_NCC_NOT_FOUND', $$select public.hh86_ncc_ghi(t.op(37), t.op(37), 'payment', 5, null, 'cash')$$);

-- 3. Bỏ dòng ------------------------------------------------------------------------------------------------------------------------------
select t.runs('60 Trả 400.000 ghi lùi 3 ngày, rồi bỏ', $$select public.hh86_ncc_ghi(t.op(60), t.n(1), 'payment', 400000, private.vn_today() - 3, 'cash'), public.hh86_ncc_bo(t.op(61), t.dong(60), 'Ghi nhầm (giả)')$$);
select t.ok('61 Nợ về như cũ; dòng đối ứng cùng ngày, cùng cách trả', t.no(1) = 2800000 and (select v.moved_on = private.vn_today() - 3 and v.method = 'cash' and v.amount = 400000 from public.supplier_moves v where v.op_id = t.op(61)));
select t.ok('62 Bỏ lại cùng mã: không thêm', (public.hh86_ncc_bo(t.op(61), t.dong(60), 'Ghi nhầm (giả)') ->> 'repeat')::boolean and t.no(1) = 2800000);
select t.blocked_with('63 Bỏ lần nữa', 'HH86_NCC_VOIDED', $$select public.hh86_ncc_bo(t.op(62), t.dong(60), 'Giả')$$);
select t.blocked_with('64 Bỏ dòng đối ứng', 'HH86_NCC_MOVE', $$select public.hh86_ncc_bo(t.op(62), t.dong(61), 'Giả')$$);
select t.blocked_with('65 Thiếu lý do', 'HH86_NCC_REASON', $$select public.hh86_ncc_bo(t.op(62), t.dong(30), '')$$);
select t.runs('66 Dòng đã bỏ thì không tính là trùng', $$select public.hh86_ncc_ghi(t.op(63), t.n(1), 'payment', 400000, private.vn_today() - 3, 'cash')$$);
select t.ok('67 Số dư sau mỗi dòng: dòng cuối = số còn nợ', (select so_du from public.hh86_ncc_so(t.n(1)) order by moved_on desc, id desc limit 1) = t.no(1) and t.no(1) = 2400000);

-- 4. Quyền --------------------------------------------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('70 Kế toán xem được số nợ và sổ', t.no(1) = 2400000 and (select count(*) > 0 from public.hh86_ncc_so(t.n(1))) and (select count(*) > 0 from public.supplier_moves));
select t.blocked_with('71 Kế toán không ghi', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_ghi(t.op(70), t.n(1), 'payment', 5, null, 'cash')$$);
select t.blocked_with('72 Kế toán không thêm NCC', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_them(t.op(70), 'X', null, private.vn_today(), 0)$$);
select t.blocked_with('73 Kế toán không bỏ dòng', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_bo(t.op(70), t.dong(30), 'Giả')$$);
select t.blocked_with('74 Kế toán không sửa NCC', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_sua(t.n(1), 'X', null, true)$$);
select t.as_user(:A);
select t.blocked_with('75 Bán hàng không xem', 'HH86_NOT_ALLOWED', $$select * from public.hh86_ncc_xem()$$);
select t.blocked_with('76 Bán hàng không xem sổ', 'HH86_NOT_ALLOWED', $$select * from public.hh86_ncc_so(t.op(1))$$);
select t.ok('77 Bán hàng đọc thẳng bảng: không thấy dòng nào', (select count(*) from public.suppliers) + (select count(*) from public.supplier_moves) = 0);
select t.as_user(:M);
select t.ok('78 Marketing cũng không', (select count(*) from public.suppliers) + (select count(*) from public.supplier_moves) = 0);
select t.blocked_with('79 Marketing không ghi', 'HH86_NOT_ALLOWED', $$select public.hh86_ncc_ghi(t.op(70), t.op(1), 'payment', 5, null, 'cash')$$);
select t.as_user(null);
select t.blocked_with('80 Chưa đăng nhập không gọi được', 'permission denied', $$select * from public.hh86_ncc_xem()$$);
select t.as_user(:O);
select t.blocked('81 Chủ cũng không thêm thẳng vào sổ', $$insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, note) values (t.op(71), 'x', t.n(1), private.vn_today(), 'adjust', 1, 'x')$$);
select t.as_admin();
select t.blocked_with('82 Không sửa dòng sổ', 'HH86_NCC_LOCKED', $$update public.supplier_moves set amount = 1$$);
select t.blocked('83 Không xóa dòng sổ', $$delete from public.supplier_moves$$);
select t.blocked('84 Không xóa NCC', $$delete from public.suppliers$$);
select t.blocked_with('85 Không đổi ngày bắt đầu', 'HH86_NCC_LOCKED', $$update public.suppliers set started_on = started_on - 1$$);

-- PHẦN N2

-- 9. Nhật ký, sao lưu, không đụng khách hàng ----------------------------------------------------------------------------------------------
select t.as_admin();
select t.ok('190 Mỗi lần ghi có đúng một dòng nhật ký', (select count(*) from public.audit_log where table_name = 'supplier_moves') = t.dem('supplier_moves')
  and (select count(*) from public.audit_log where table_name = 'suppliers') = t.dem('suppliers') + 1);
select t.ok('191 Sao lưu đủ dòng hai bảng', (select count(*) = 2 and bool_and((f ->> 'so_dong')::bigint = t.dem(f ->> 'bang')) from json_array_elements(public.hh86_sao_luu_xuat() -> 'fingerprint') f where f ->> 'bang' like 'supplier%'));
select t.ok('192 Không tạo khoản nợ khách, khoản thu, chi phí nào', t.dem('payments') + t.dem('refunds') + t.dem('monthly_expenses') + t.dem('order_expenses') = 0);

-- Kết quả -----------------------------------------------------------------------------------
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
