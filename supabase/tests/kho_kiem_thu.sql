-- HH86 Food — Kho thành phẩm bước 1 (chủ DUYỆT 22/12/2026): bảng, quyền, tồn đầu, nhập lô, vay/trả, xuất khác, kiểm đếm, giá lô, bỏ lần ghi.
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Mọi tên, số lượng, số tiền dưới đây đều là dữ liệu giả. Hai người cùng ghi, chuỗi ngẫu nhiên, khôi phục: supabase/tests/kho/chay.sh.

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
insert into public.products (sku, name, base_unit) values ('T-A', 'Chả giả A', 'kg'), ('T-B', 'Chả giả B', 'kg'), ('T-C', 'Hộp giả C', 'piece'), ('T-D', 'Chả giả D', 'kg');
insert into public.products (sku, name, base_unit, is_active) values ('T-AN', 'Hàng ẩn (giả)', 'kg', false);

create function t.op(n integer) returns uuid language sql immutable as $$ select ('70000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.ton(s text) returns numeric language sql as $$ select ton from public.hh86_kho_ton() where sku = s $$;
-- Các lô còn hàng, lô cũ trước, dạng "giá×số"; phần nợ lô là "?".
create function t.lo(s text) returns text language sql security definer set search_path = '' as $$
  select string_agg(coalesce(gia::text, 'chưa giá') || '×' || trim_scale(q), ' ' order by d, sq) from (
    select l.received_on d, l.seq sq, (select c.unit_cost from public.stock_lot_costs c where c.lot_id = l.id order by c.id desc limit 1) gia, sum(m.qty) q
      from public.stock_lots l join public.stock_moves m on m.lot_id = l.id where l.sku = s group by l.id having sum(m.qty) <> 0) x $$;
create function t.no_lo(s text) returns numeric language sql security definer set search_path = '' as $$
  select coalesce(sum(m.qty), 0) from public.stock_moves m where m.sku = s and m.lot_id is null $$;
-- Một lần ghi đang giữ lô nào, bao nhiêu.
create function t.lay(o uuid) returns text language sql security definer set search_path = '' as $$
  select string_agg(coalesce(gia::text, '?') || '×' || trim_scale(q), ' ' order by sq nulls last) from (
    select l.seq sq, (select c.unit_cost from public.stock_lot_costs c where c.lot_id = l.id order by c.id desc limit 1) gia, sum(m.qty) q
      from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id where coalesce(m.for_op, m.op_id) = o group by l.id having sum(m.qty) <> 0) x $$;
create function t.lo_vay(p text) returns uuid language sql security definer set search_path = '' as $$ select id from public.stock_lots where party = p order by seq desc limit 1 $$;
grant execute on all functions in schema t to authenticated, anon;
create function t.dem(text) returns bigint language plpgsql security definer set search_path = '' as $$ declare n bigint; begin execute 'select count(*) from public.' || $1 into n; return n; end $$;
grant execute on function t.dem(text) to authenticated, anon;

-- 1. Bật, tồn đầu kỳ ------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.blocked_with('01 Chưa bật thì không nhập lô được', 'HH86_STOCK_OFF', $$select public.hh86_kho_nhap_lo(t.op(1), 'T-A', 1, 380000)$$);
select t.runs('02 Bật kèm tồn đầu hai lô', $$select public.hh86_kho_bat(t.op(2), 'T-A', '[{"qty":10,"cost":380000,"expires_on":null},{"qty":20,"cost":400000}]')$$);
select t.ok('03 Tồn 30 kg, đúng hai lô, ngày bắt đầu là hôm nay', t.ton('T-A') = 30 and t.lo('T-A') = '380000×10 400000×20'
  and (select started_on = private.vn_today() from public.hh86_kho_ton() where sku = 'T-A'), t.lo('T-A'));
select t.ok('04 Gửi lại cùng mã: báo đã có, không ghi thêm', (public.hh86_kho_bat(t.op(2), 'T-A', '[{"qty":10,"cost":380000,"expires_on":null},{"qty":20,"cost":400000}]') ->> 'repeat')::boolean and t.ton('T-A') = 30);
select t.blocked_with('05 Cùng mã, nội dung khác: từ chối', 'HH86_REQUEST_CONFLICT', $$select public.hh86_kho_bat(t.op(2), 'T-A', '[]')$$);
select t.blocked_with('06 Bật lần hai: từ chối', 'HH86_STOCK_ALREADY_ON', $$select public.hh86_kho_bat(t.op(3), 'T-A', '[]')$$);
select t.runs('07 Bật với tồn 0', $$select public.hh86_kho_bat(t.op(4), 'T-B', '[]')$$);
select t.blocked_with('08 Sản phẩm không có', 'HH86_STOCK_SKU', $$select public.hh86_kho_bat(t.op(5), 'KHONG-CO', '[]')$$);
select t.blocked_with('09 Sản phẩm đã ẩn', 'HH86_STOCK_SKU', $$select public.hh86_kho_bat(t.op(5), 'T-AN', '[]')$$);
select t.blocked_with('10 Tồn đầu thiếu giá vốn: hủy cả lần bật', 'HH86_STOCK_COST', $$select public.hh86_kho_bat(t.op(5), 'T-C', '[{"qty":5,"cost":1000},{"qty":5}]')$$);
select t.ok('11 … không để lại dòng nào của T-C', t.ton('T-C') is null);
select t.runs('12 Bật hàng tính theo cái', $$select public.hh86_kho_bat(t.op(6), 'T-C', '[{"qty":5,"cost":1000}]')$$);

-- 2. Nhập lô ---------------------------------------------------------------------------------------------------------
select t.runs('20 Nhập lô', $$select public.hh86_kho_nhap_lo(t.op(20), 'T-A', 5.125, 410000, null, private.vn_today() + 30, 'Lô giả')$$);
select t.ok('21 Tồn 35,125', t.ton('T-A') = 35.125 and t.lo('T-A') = '380000×10 400000×20 410000×5.125', t.lo('T-A'));
select t.blocked_with('22 Số 0', 'HH86_STOCK_QTY', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 0, 1)$$);
select t.blocked_with('23 Số âm', 'HH86_STOCK_QTY', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', -1, 1)$$);
select t.blocked_with('24 Quá 3 số lẻ', 'HH86_STOCK_QTY', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 1.0001, 1)$$);
select t.blocked_with('25 Không phải số', 'HH86_STOCK_QTY', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 'NaN', 1)$$);
select t.blocked_with('26 Hàng tính theo cái: không nhận số lẻ', 'HH86_STOCK_QTY_WHOLE', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-C', 1.5, 1)$$);
select t.blocked_with('27 Thiếu giá vốn', 'HH86_STOCK_COST', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 1, null)$$);
select t.blocked_with('28 Giá vốn âm', 'HH86_STOCK_COST', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 1, -1)$$);
select t.blocked_with('29 Ngày mai', 'HH86_STOCK_DATE', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 1, 1, private.vn_today() + 1)$$);
select t.blocked_with('30 Trước ngày bắt đầu kho', 'HH86_STOCK_DATE', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 1, 1, private.vn_today() - 1)$$);
select t.blocked_with('31 Hạn dùng trước ngày nhập', 'HH86_STOCK_EXPIRY', $$select public.hh86_kho_nhap_lo(t.op(21), 'T-A', 1, 1, null, private.vn_today() - 1)$$);
select t.blocked_with('32 Thiếu mã lần ghi', 'HH86_STOCK_REQ', $$select public.hh86_kho_nhap_lo(null, 'T-A', 1, 1)$$);

-- 3. Xuất khác, tồn âm, gán lô ------------------------------------------------------------------------------------------
select t.blocked_with('40 Hỏng mà không có lý do', 'HH86_STOCK_REASON', $$select public.hh86_kho_xuat_khac(t.op(40), 'spoiled', 'T-A', 1, '  ')$$);
select t.blocked_with('41 Loại không có trong danh sách', 'HH86_STOCK_KIND', $$select public.hh86_kho_xuat_khac(t.op(40), 'linh_tinh', 'T-A', 1, 'x')$$);
select t.blocked_with('42 Không lách "nhập" qua xuất khác', 'HH86_STOCK_KIND', $$select public.hh86_kho_xuat_khac(t.op(40), 'purchase', 'T-A', 1, 'x')$$);
select t.runs('43 Biếu 15 kg: lấy từ hai lô', $$select public.hh86_kho_xuat_khac(t.op(41), 'gift', 'T-A', 15, 'Biếu khách giả')$$);
select t.ok('44 Lô cũ trước: 10 kg lô 380.000, 5 kg lô 400.000', t.lay(t.op(41)) = '380000×-10 400000×-5' and t.lo('T-A') = '400000×15 410000×5.125', t.lay(t.op(41)));
select t.ok('45 Xuất quá tồn: vẫn ghi, trả về "thiếu"', (public.hh86_kho_xuat_khac(t.op(42), 'sample', 'T-B', 4, 'Mẫu giả') ->> 'thieu')::boolean and t.ton('T-B') = -4 and t.no_lo('T-B') = -4);
select t.ok('46 Nhập 3 kg khi đang thiếu 4: tồn −1, lô mới hết, còn nợ lô 1', (public.hh86_kho_nhap_lo(t.op(43), 'T-B', 3, 500000) ->> 'thieu')::boolean
  and t.ton('T-B') = -1 and t.lo('T-B') is null and t.no_lo('T-B') = -1, t.lo('T-B'));
select t.ok('47 Nhập thêm 5 kg: hết nợ lô, còn 4 kg', not (public.hh86_kho_nhap_lo(t.op(44), 'T-B', 5, 510000) ->> 'thieu')::boolean and t.ton('T-B') = 4 and t.no_lo('T-B') = 0 and t.lo('T-B') = '510000×4', t.lo('T-B'));
select t.ok('48 Lần mẫu 4 kg nay ghi rõ lấy 3 kg lô 500.000 và 1 kg lô 510.000', t.lay(t.op(42)) = '500000×-3 510000×-1', t.lay(t.op(42)));

-- 4. Vay và trả hàng ------------------------------------------------------------------------------------------------------
select t.blocked_with('60 Vay mà không ghi vay của ai', 'HH86_STOCK_PARTY', $$select public.hh86_kho_vay(t.op(60), 'T-B', 6, ' ')$$);
select t.runs('61 Vay 6 kg, chưa có giá vốn', $$select public.hh86_kho_vay(t.op(61), 'T-B', 6, 'Xưởng Giả')$$);
select t.ok('62 Tồn 10 kg, lô vay riêng', t.ton('T-B') = 10 and t.lo('T-B') = '510000×4 chưa giá×6', t.lo('T-B'));
select t.runs('63 Trả 5 kg', $$select public.hh86_kho_tra_vay(t.op(63), t.lo_vay('Xưởng Giả'), 5)$$);
select t.ok('64 Tồn 5 kg; hàng trả lấy lô cũ trước', t.ton('T-B') = 5 and t.lo('T-B') = 'chưa giá×5', t.lo('T-B'));
select t.blocked_with('65 Trả quá số còn nợ (còn 1)', 'HH86_STOCK_BORROW_OVER', $$select public.hh86_kho_tra_vay(t.op(64), t.lo_vay('Xưởng Giả'), 1.001)$$);
select t.blocked_with('66 Bỏ lần vay đã trả một phần', 'HH86_STOCK_BORROW_RETURNED', $$select public.hh86_kho_bo(t.op(65), t.op(61), 'Ghi nhầm (giả)')$$);
select t.runs('67 Bỏ lần trả', $$select public.hh86_kho_bo(t.op(66), t.op(63), 'Ghi nhầm (giả)')$$);
select t.ok('68 Về đúng như trước khi trả', t.ton('T-B') = 10 and t.lo('T-B') = '510000×4 chưa giá×6', t.lo('T-B'));
select t.runs('69 Trả lại đủ 6 được (lần trả đã bỏ không tính)', $$select public.hh86_kho_tra_vay(t.op(67), t.lo_vay('Xưởng Giả'), 6)$$);
select t.blocked_with('70 Trả cho lô không phải lô vay', 'HH86_STOCK_LOT', $$select public.hh86_kho_tra_vay(t.op(68), (select id from public.stock_lots where source = 'purchase' limit 1), 1)$$);
select t.runs('71 Vay lần nữa rồi bỏ ngay', $$select public.hh86_kho_vay(t.op(69), 'T-B', 2, 'Quán Giả', 505000)$$);
select t.runs('72 … bỏ được', $$select public.hh86_kho_bo(t.op(70), t.op(69), 'Ghi nhầm (giả)')$$);
select t.blocked_with('73 … rồi không trả cho lần vay đã bỏ được', 'HH86_STOCK_BORROW_OVER', $$select public.hh86_kho_tra_vay(t.op(71), t.lo_vay('Quán Giả'), 1)$$);

-- 5. Giá vốn lô ------------------------------------------------------------------------------------------------------------
select t.runs('80 Ghi giá lần đầu cho lô vay: không cần lý do', $$select public.hh86_kho_sua_gia_lo(t.op(80), t.lo_vay('Xưởng Giả'), 495000)$$);
select t.blocked_with('81 Đổi giá đã có: phải có lý do', 'HH86_STOCK_REASON', $$select public.hh86_kho_sua_gia_lo(t.op(81), t.lo_vay('Xưởng Giả'), 496000)$$);
select t.runs('82 … có lý do thì được', $$select public.hh86_kho_sua_gia_lo(t.op(82), t.lo_vay('Xưởng Giả'), 496000, 'Gõ nhầm (giả)')$$);
select t.ok('83 Giữ cả hai lần giá, dùng lần sau', (select string_agg(unit_cost::text, ',' order by id) from public.stock_lot_costs where lot_id = t.lo_vay('Xưởng Giả')) = '495000,496000' and t.lo('T-B') = '496000×4', t.lo('T-B'));
select t.ok('84 Gửi lại lần sửa giá: không thêm dòng', (public.hh86_kho_sua_gia_lo(t.op(82), t.lo_vay('Xưởng Giả'), 496000, 'Gõ nhầm (giả)') ->> 'repeat')::boolean and (select count(*) = 2 from public.stock_lot_costs where lot_id = t.lo_vay('Xưởng Giả')));

-- 6. Bỏ một lần ghi ----------------------------------------------------------------------------------------------------------
select t.blocked_with('90 Bỏ mà không có lý do', 'HH86_STOCK_REASON', $$select public.hh86_kho_bo(t.op(90), t.op(41), '')$$);
select t.runs('91 Bỏ lần biếu 15 kg', $$select public.hh86_kho_bo(t.op(91), t.op(41), 'Ghi nhầm (giả)')$$);
select t.ok('92 Hàng về đúng hai lô cũ', t.ton('T-A') = 35.125 and t.lo('T-A') = '380000×10 400000×20 410000×5.125', t.lo('T-A'));
select t.blocked_with('93 Bỏ lần hai', 'HH86_STOCK_VOIDED', $$select public.hh86_kho_bo(t.op(92), t.op(41), 'x')$$);
select t.blocked_with('94 Không bỏ được chính lần bỏ', 'HH86_STOCK_OP', $$select public.hh86_kho_bo(t.op(92), t.op(91), 'x')$$);
select t.blocked_with('95 Không bỏ tồn đầu kỳ', 'HH86_STOCK_NO_VOID', $$select public.hh86_kho_bo(t.op(92), t.op(2), 'x')$$);
select t.runs('96 Bật T-D, nhập nhầm 100 kg thay vì 10', $$select public.hh86_kho_bat(t.op(93), 'T-D', '[{"qty":2,"cost":300000}]'), public.hh86_kho_nhap_lo(t.op(94), 'T-D', 100, 310000)$$);
select t.runs('97 Đã làm mẫu 5 kg từ hai lô, nhập thêm lô 320.000', $$select public.hh86_kho_xuat_khac(t.op(95), 'sample', 'T-D', 5, 'Mẫu giả'), public.hh86_kho_nhap_lo(t.op(96), 'T-D', 1, 320000)$$);
select t.runs('98 Bỏ lô nhập nhầm dù đã xuất 3 kg', $$select public.hh86_kho_bo(t.op(97), t.op(94), 'Gõ nhầm 100 (giả)')$$);
select t.ok('99 Tồn 2+1−5 = −2; phần đã xuất chuyển sang lô 320.000, còn nợ lô 2', t.ton('T-D') = -2 and t.lo('T-D') is null and t.lay(t.op(95)) = '300000×-2 320000×-1 ?×-2', t.lay(t.op(95)));
select t.runs('100 Nhập lại đúng 10 kg', $$select public.hh86_kho_nhap_lo(t.op(98), 'T-D', 10, 310000)$$);
select t.ok('101 Tồn 8, hết nợ lô', t.ton('T-D') = 8 and t.no_lo('T-D') = 0 and t.lo('T-D') = '310000×8', t.lo('T-D'));

-- 7. Kiểm đếm ------------------------------------------------------------------------------------------------------------------
select t.blocked_with('110 Số tồn đã đổi so với màn hình: không ghi', 'HH86_STOCK_CHANGED', $$select public.hh86_kho_kiem_dem(t.op(110), '[{"sku":"T-A","counted":30,"seen":30}]')$$);
select t.blocked_with('111 Không gửi số đang thấy: không ghi', 'HH86_STOCK_CHANGED', $$select public.hh86_kho_kiem_dem(t.op(110), '[{"sku":"T-A","counted":30}]')$$);
select t.blocked_with('112 Một sản phẩm hai dòng', 'HH86_STOCK_ROWS', $$select public.hh86_kho_kiem_dem(t.op(110), '[{"sku":"T-A","counted":1,"seen":35.125},{"sku":"T-A","counted":2,"seen":35.125}]')$$);
select t.blocked_with('113 Đếm ra số âm', 'HH86_STOCK_QTY', $$select public.hh86_kho_kiem_dem(t.op(110), '[{"sku":"T-A","counted":-1,"seen":35.125}]')$$);
select t.blocked_with('114 Một dòng sai thì bỏ cả lần đếm', 'HH86_STOCK_OFF', $$select public.hh86_kho_kiem_dem(t.op(110), '[{"sku":"T-A","counted":20,"seen":35.125},{"sku":"T-Z","counted":2,"seen":0}]')$$);
select t.ok('115 … T-A không đổi', t.ton('T-A') = 35.125);
select t.runs('116 Đếm ba sản phẩm: thiếu, dư, khớp', $$select public.hh86_kho_kiem_dem(t.op(111), '[{"sku":"T-A","counted":23.125,"seen":35.125},{"sku":"T-D","counted":9,"seen":8.000},{"sku":"T-C","counted":5,"seen":5}]', 'Đếm cuối tuần (giả)')$$);
select t.ok('117 Thiếu 12 kg: trừ lô cũ trước', t.ton('T-A') = 23.125 and t.lo('T-A') = '400000×18 410000×5.125', t.lo('T-A'));
select t.ok('118 Dư 1 kg: cộng vào lô mới nhất', t.ton('T-D') = 9 and t.lo('T-D') = '310000×9', t.lo('T-D'));
select t.ok('119 Khớp cũng có một dòng ghi đã đếm', (select count(*) = 1 from public.stock_moves where op_id = t.op(111) and sku = 'T-C' and qty = 0 and counted_qty = 5 and book_qty = 5));
select t.blocked_with('120 Lần ghi trước lần đếm: không bỏ được nữa', 'HH86_STOCK_COUNTED', $$select public.hh86_kho_bo(t.op(112), t.op(20), 'x')$$);
select t.blocked_with('121 Không bỏ lần đếm, đếm lại', 'HH86_STOCK_NO_VOID', $$select public.hh86_kho_bo(t.op(112), t.op(111), 'x')$$);
select t.runs('122 Tồn âm rồi đếm được 2: hết âm', $$select public.hh86_kho_xuat_khac(t.op(113), 'spoiled', 'T-C', 7, 'Hỏng (giả)'), public.hh86_kho_kiem_dem(t.op(114), '[{"sku":"T-C","counted":2,"seen":-2}]')$$);
select t.ok('123 … tồn 2, không còn nợ lô', t.ton('T-C') = 2 and t.no_lo('T-C') = 0 and t.lo('T-C') = '1000×2', t.lo('T-C'));

-- Lùi ngày bắt đầu và lần đếm (quyền quản trị, chỉ để thử): nhập lô ghi muộn cho ngày trước lần đếm.
select t.as_admin();
insert into public.products (sku, name, base_unit) values ('T-E', 'Chả giả E', 'kg'), ('T-F', 'Chả giả F', 'kg');
insert into public.stock_products (sku, started_on, op_id, op_hash) values ('T-E', private.vn_today() - 10, t.op(130), 'x');
insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, qty, counted_qty, book_qty) values (t.op(131), 'x', 'count', private.vn_today() - 3, 'T-E', 0, 0, 0);
select t.as_user(:O);
select t.blocked_with('130 Nhập lô cho ngày trước lần đếm gần nhất', 'HH86_STOCK_BEFORE_COUNT', $$select public.hh86_kho_nhap_lo(t.op(132), 'T-E', 1, 1, private.vn_today() - 4)$$);
select t.runs('131 Lô ghi trước, nhập hôm nay; rồi lô ghi sau, nhập hôm qua', $$select public.hh86_kho_nhap_lo(t.op(133), 'T-E', 5, 420000), public.hh86_kho_nhap_lo(t.op(134), 'T-E', 5, 390000, private.vn_today() - 1)$$);
select t.runs('132 Xuất 6 kg', $$select public.hh86_kho_xuat_khac(t.op(135), 'sample', 'T-E', 6, 'Mẫu giả')$$);
select t.ok('133 Lô cũ trước tính theo ngày nhập, không theo giờ ghi', t.lo('T-E') = '420000×4', t.lo('T-E'));
select t.runs('134 Sản phẩm bật với tồn 0, đếm ra 3', $$select public.hh86_kho_bat(t.op(136), 'T-F', '[]'), public.hh86_kho_kiem_dem(t.op(137), '[{"sku":"T-F","counted":3,"seen":0}]')$$);
select t.ok('135 … thành lô riêng, chưa có giá vốn', t.ton('T-F') = 3 and t.lo('T-F') = 'chưa giá×3', t.lo('T-F'));

-- 7b. Trả xưởng, chuyển loại (chủ duyệt thêm 22/12/2026) ----------------------------------------------------------------------------
select t.as_admin();
create function t.lo_gia(s text, g bigint) returns uuid language sql security definer set search_path = '' as $$
  select l.id from public.stock_lots l join public.stock_lot_costs c on c.lot_id = l.id where l.sku = s and c.unit_cost = g order by l.seq desc limit 1 $$;
grant execute on function t.lo_gia(text, bigint) to authenticated;
insert into public.products (sku, name, base_unit) values ('T-G', 'Chả giả G', 'kg'), ('T-H', 'Chả giả H', 'kg'), ('T-I', 'Hộp giả I', 'piece');
select t.as_user(:O);
select t.runs('200 Bật G hai lô, H một lô, I', $$select public.hh86_kho_bat(t.op(200), 'T-G', '[{"qty":10,"cost":380000},{"qty":10,"cost":400000}]'), public.hh86_kho_bat(t.op(201), 'T-H', '[{"qty":2,"cost":500000}]'), public.hh86_kho_bat(t.op(202), 'T-I', '[]')$$);
select t.blocked_with('201 Trả xưởng không có lý do', 'HH86_STOCK_REASON', $$select public.hh86_kho_tra_xuong(t.op(203), t.lo_gia('T-G', 400000), 4, '')$$);
select t.runs('202 Trả xưởng 4 kg của lô 400.000', $$select public.hh86_kho_tra_xuong(t.op(204), t.lo_gia('T-G', 400000), 4, 'Hàng lỗi (giả)')$$);
select t.ok('203 Trừ đúng lô đã chọn, không trừ lô cũ hơn', t.ton('T-G') = 16 and t.lo('T-G') = '380000×10 400000×6', t.lo('T-G'));
select t.ok('204 Gửi lại: không trừ lần hai', (public.hh86_kho_tra_xuong(t.op(204), t.lo_gia('T-G', 400000), 4, 'Hàng lỗi (giả)') ->> 'repeat')::boolean and t.ton('T-G') = 16);
select t.blocked_with('205 Trả quá số đã nhận của lô', 'HH86_STOCK_LOT_RECEIVED', $$select public.hh86_kho_tra_xuong(t.op(205), t.lo_gia('T-G', 400000), 6.001, 'x')$$);
select t.runs('206 Biếu 12 kg: 10 lô cũ, 2 lô 400.000', $$select public.hh86_kho_xuat_khac(t.op(206), 'gift', 'T-G', 12, 'Biếu (giả)')$$);
select t.runs('207 Trả xưởng nốt 6 kg lô 400.000 dù sổ ghi lô còn 4', $$select public.hh86_kho_tra_xuong(t.op(207), t.lo_gia('T-G', 400000), 6, 'Hàng lỗi (giả)')$$);
select t.ok('208 Lần biếu nhả 2 kg lô đó ra, thành thiếu lô 2; tồn −2', t.ton('T-G') = -2 and t.lay(t.op(206)) = '380000×-10 ?×-2' and t.lay(t.op(207)) = '400000×-6', t.lay(t.op(206)));
select t.runs('209 Bỏ lần trả xưởng đó', $$select public.hh86_kho_bo(t.op(208), t.op(207), 'Ghi nhầm (giả)')$$);
select t.ok('210 … tồn về 4, hết thiếu lô', t.ton('T-G') = 4 and t.lo('T-G') = '400000×4' and t.no_lo('T-G') = 0, t.lo('T-G'));
select t.blocked_with('211 Lô vay thì không trả xưởng', 'HH86_STOCK_LOT', $$select public.hh86_kho_tra_xuong(t.op(209), t.lo_vay('Xưởng Giả'), 1, 'x')$$);
select t.runs('212 Nhập thêm G 410.000, hạn dùng 20 ngày', $$select public.hh86_kho_nhap_lo(t.op(210), 'T-G', 5, 410000, null, private.vn_today() + 20)$$);
select t.runs('213 Chuyển 6 kg từ G sang H', $$select public.hh86_kho_chuyen_loai(t.op(211), 'T-G', 'T-H', 6, 'Cân đối (giả)')$$);
select t.ok('214 G trừ 6 lô cũ trước, H cộng 6, giá vốn từng lô đi theo', t.ton('T-G') = 3 and t.ton('T-H') = 8 and t.lo('T-G') = '410000×3' and t.lo('T-H') = '500000×2 400000×4 410000×2', t.lo('T-H'));
select t.ok('215 Hạn dùng đi theo', (select expires_on = private.vn_today() + 20 from public.stock_lots where id = t.lo_gia('T-H', 410000)));
select t.ok('216 Gửi lại: không chuyển lần hai', (public.hh86_kho_chuyen_loai(t.op(211), 'T-G', 'T-H', 6, 'Cân đối (giả)') ->> 'repeat')::boolean and t.ton('T-H') = 8);
select t.blocked_with('217 Chuyển quá số đang có', 'HH86_STOCK_NOT_ENOUGH', $$select public.hh86_kho_chuyen_loai(t.op(212), 'T-G', 'T-H', 3.001)$$);
select t.blocked_with('218 Chuyển sang chính nó', 'HH86_STOCK_SKU', $$select public.hh86_kho_chuyen_loai(t.op(212), 'T-G', 'T-G', 1)$$);
select t.blocked_with('219 Khác đơn vị (kg sang cái)', 'HH86_STOCK_UNIT', $$select public.hh86_kho_chuyen_loai(t.op(212), 'T-G', 'T-I', 1)$$);
select t.blocked_with('220 Loại kia chưa bật kho: không vế nào được ghi', 'HH86_STOCK_OFF', $$select public.hh86_kho_chuyen_loai(t.op(212), 'T-G', 'T-Z', 1)$$);
select t.blocked_with('221 Lô nhập đã chuyển đi một phần: bỏ lần chuyển trước', 'HH86_STOCK_LOT_USED', $$select public.hh86_kho_bo(t.op(213), t.op(210), 'x')$$);
select t.runs('222 H đã biếu 7 kg, vẫn bỏ được lần chuyển', $$select public.hh86_kho_xuat_khac(t.op(214), 'gift', 'T-H', 7, 'Biếu (giả)'), public.hh86_kho_bo(t.op(215), t.op(211), 'Ghi nhầm (giả)')$$);
select t.ok('223 Cả hai vế về như trước: G đủ 9 đúng lô; H còn 2 − 7 = −5', t.ton('T-G') = 9 and t.lo('T-G') = '400000×4 410000×5' and t.ton('T-H') = -5 and t.lay(t.op(214)) = '500000×-2 ?×-5', t.lo('T-G') || ' | ' || t.lay(t.op(214)));
select t.runs('224 Nay bỏ được lần nhập', $$select public.hh86_kho_bo(t.op(216), t.op(210), 'Ghi nhầm (giả)')$$);
select t.runs('225 Đếm H rồi', $$select public.hh86_kho_chuyen_loai(t.op(217), 'T-G', 'T-H', 1), public.hh86_kho_kiem_dem(t.op(218), '[{"sku":"T-H","counted":1,"seen":-4}]')$$);
select t.blocked_with('226 … thì không bỏ lần chuyển vào H được', 'HH86_STOCK_COUNTED', $$select public.hh86_kho_bo(t.op(219), t.op(217), 'x')$$);

-- 8. Quyền -------------------------------------------------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('140 Kế toán xem đủ bốn bảng và số tồn', (select count(*) from public.stock_moves) = t.dem('stock_moves') and (select count(*) from public.stock_lots) = t.dem('stock_lots')
  and (select count(*) from public.stock_lot_costs) = t.dem('stock_lot_costs') and (select count(*) from public.stock_products) = t.dem('stock_products') and t.ton('T-A') = 23.125);
select t.blocked_with('141 Kế toán không nhập lô', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_nhap_lo(t.op(140), 'T-A', 1, 1)$$);
select t.blocked_with('142 Kế toán gửi lại mã của chủ: báo quyền, không lộ kết quả', 'HH86_NOT_ALLOWED', $$select public.hh86_kho_nhap_lo(t.op(20), 'T-A', 5.125, 410000)$$);
select t.as_user(:A);
select t.ok('143 Bán hàng xem được số tồn', t.ton('T-A') = 23.125);
select t.ok('144 Bán hàng không thấy lô, giá vốn, biến động', (select count(*) from public.stock_moves) + (select count(*) from public.stock_lots) + (select count(*) from public.stock_lot_costs) = 0);
select t.blocked_with('145 Bán hàng: ' || f, 'HH86_NOT_ALLOWED', 'select public.' || f) from unnest(array[
  $$hh86_kho_bat(t.op(150), 'T-A', '[]')$$, $$hh86_kho_nhap_lo(t.op(150), 'T-A', 1, 1)$$, $$hh86_kho_vay(t.op(150), 'T-A', 1, 'x')$$, $$hh86_kho_tra_vay(t.op(150), t.op(1), 1)$$, $$hh86_kho_tra_xuong(t.op(150), t.op(1), 1, 'x')$$, $$hh86_kho_chuyen_loai(t.op(150), 'T-A', 'T-B', 1)$$,
  $$hh86_kho_xuat_khac(t.op(150), 'gift', 'T-A', 1, 'x')$$, $$hh86_kho_kiem_dem(t.op(150), '[]')$$, $$hh86_kho_sua_gia_lo(t.op(150), t.op(1), 1)$$, $$hh86_kho_bo(t.op(150), t.op(1), 'x')$$]) f;
select t.as_user(:M);
select t.blocked_with('146 Marketing không xem số tồn', 'HH86_NOT_ALLOWED', 'select * from public.hh86_kho_ton()');
select t.ok('147 Marketing không thấy bảng kho', (select count(*) from public.stock_products) + (select count(*) from public.stock_moves) = 0);
select t.as_user(null);
select t.blocked_with('148 Chưa đăng nhập không gọi được', 'permission denied', 'select * from public.hh86_kho_ton()');
select t.blocked_with('149 Chưa đăng nhập không đọc được', 'permission denied', 'select * from public.stock_moves');
select t.as_user(:O);
select t.blocked_with('150 Chủ không thêm thẳng dòng biến động', 'permission denied', $$insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, qty) values (t.op(151), 'x', 'purchase', current_date, 'T-A', 5)$$);
select t.blocked_with('151 Chủ không sửa thẳng', 'permission denied', 'update public.stock_moves set qty = 1');
select t.blocked_with('152 Chủ không xóa thẳng', 'permission denied', 'delete from public.stock_moves');
select t.blocked_with('153 Người dùng không gọi được hàm bên trong', 'permission denied', $$select private.stock_take(t.op(152), 'x', 'gift', 'T-A', 1, 'x')$$);
select t.as_admin();
select t.blocked_with('154 Quản trị cũng không sửa được ' || x, 'HH86_STOCK_LOCKED', 'update public.' || x || ' set created_at = now()') from unnest(array['stock_products', 'stock_lots', 'stock_lot_costs', 'stock_moves']) x;
select t.blocked_with('155 Quản trị cũng không xóa được ' || x, 'HH86_NO_DELETE', 'delete from public.' || x) from unnest(array['stock_products', 'stock_lots', 'stock_lot_costs', 'stock_moves']) x;
select t.blocked_with('156 Loại lạ không vào được bảng', 'HH86_STOCK_KIND', $$insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, qty) values (t.op(153), 'x', 'la', current_date, 'T-A', 5)$$);
select t.blocked_with('157 Sai chiều (hỏng mà cộng)', 'HH86_STOCK_DIRECTION', $$insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, qty) values (t.op(153), 'x', 'spoiled', current_date, 'T-A', 5)$$);
select t.blocked_with('158 Lô của sản phẩm khác', 'HH86_STOCK_LOT_SKU', $$insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty) values (t.op(153), 'x', 'purchase', current_date, 'T-A', (select id from public.stock_lots where sku = 'T-B' limit 1), 5)$$);
select t.blocked_with('159 Đã theo dõi kho thì không đổi đơn vị', 'HH86_UNIT_LOCKED', $$update public.products set base_unit = 'piece' where sku = 'T-A'$$);
select t.runs('160 … đổi tên vẫn được', $$update public.products set name = 'Tên mới (giả)' where sku = 'T-A'$$);
select t.runs('161 … sản phẩm chưa theo dõi vẫn đổi đơn vị được', $$update public.products set base_unit = 'piece' where sku = 'T-AN'$$);

-- 9. Nhật ký, sao lưu, bất biến ------------------------------------------------------------------------------------------------------
select t.ok('170 Mỗi dòng của năm bảng có đúng một dòng nhật ký',
  (select count(*) from public.audit_log where table_name like 'stock\_%') = t.dem('stock_products') + t.dem('stock_lots') + t.dem('stock_lot_costs') + t.dem('stock_moves') + t.dem('stock_reviews'));
select t.ok('171 Sao lưu đủ mọi bảng, đủ dòng năm bảng kho', (select count(*) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and (select count(*) = 5 and bool_and((f ->> 'so_dong')::bigint = t.dem(f ->> 'bang')) from json_array_elements(public.hh86_sao_luu_xuat() -> 'fingerprint') f where f ->> 'bang' like 'stock\_%'));
select t.ok('172 Không lô nào âm', not exists (select 1 from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0));
select t.ok('173 Dòng gán lô luôn tổng 0', not exists (select 1 from public.stock_moves where kind = 'assign' group by op_id, for_op having sum(qty) <> 0));
select t.ok('174 Kho không tạo đơn, khoản nợ, khoản thu, giá vốn đơn nào', t.dem('orders') + t.dem('receivables') + t.dem('payments') + t.dem('order_line_costs') + t.dem('monthly_expenses') = 0);

-- Kết quả -----------------------------------------------------------------------------------
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
