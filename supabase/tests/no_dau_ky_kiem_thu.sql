-- HH86 Food — Nợ đầu kỳ (chủ DUYỆT bản gọn 21/12/2026): cột nguồn bằng chứng, hàm ghi một lần chỉ chủ gọi, bỏ khoản ghi nhầm,
-- sửa hạn trả / nguồn / ghi chú; khoản nợ đầu kỳ tính và bị trừ tiền thu như khoản nợ thường.
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Mọi tên, số điện thoại, số tiền dưới đây đều là dữ liệu giả.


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
\set BB '''00000000-0000-0000-0000-00000000000d'''
\set M '''00000000-0000-0000-0000-00000000000e'''

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_si', 'Sỉ (giả)', 30, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000d1', 'KH-D01', 'Quán Mẫu D1', 't_si', :A, '0900 000 201', 'active', 0),
  ('10000000-0000-0000-0000-0000000000d2', 'KH-D02', 'Quán Mẫu D2', 't_si', :A, '0900 000 202', 'active', 0),
  ('10000000-0000-0000-0000-0000000000d3', 'KH-D03', 'Quán Mẫu D3', 't_si', :BB, '0900 000 203', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-ND-1', 'Chả cá loại 1 (giả)', 'kg');

-- Việc 1: cột nguồn bằng chứng, ghi chú, mã lần ghi, lý do bỏ ------------------------------------------------
select t.ok('01 Bảng khoản nợ có đủ 4 cột mới',
  (select count(*) = 4 from information_schema.columns where table_schema = 'public' and table_name = 'receivables'
     and column_name in ('evidence_source', 'evidence_note', 'req_id', 'void_reason')));
select t.as_admin();
select t.blocked_with('02 Nợ đầu kỳ thiếu nguồn bằng chứng: máy chủ từ chối (cả quyền hệ thống)', 'HH86_OPENING_EVIDENCE',
  $$insert into public.receivables (customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_note)
    values ('10000000-0000-0000-0000-0000000000d1', 'opening', 100000, current_date - 10, current_date, 'Sao kê ngày 01 (giả)')$$);
select t.blocked_with('03 Nợ đầu kỳ thiếu ghi chú bằng chứng: máy chủ từ chối', 'HH86_OPENING_EVIDENCE',
  $$insert into public.receivables (customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source)
    values ('10000000-0000-0000-0000-0000000000d1', 'opening', 100000, current_date - 10, current_date, 'bank')$$);
select t.blocked_with('04 Ghi chú bằng chứng chỉ có khoảng trắng: máy chủ từ chối', 'HH86_OPENING_EVIDENCE',
  $$insert into public.receivables (customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source, evidence_note)
    values ('10000000-0000-0000-0000-0000000000d1', 'opening', 100000, current_date - 10, current_date, 'zalo', '   ')$$);
select t.blocked('05 Nguồn bằng chứng ngoài 3 loại (sao kê / Zalo / phiếu giao): bị chặn',
  $$insert into public.receivables (customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source, evidence_note)
    values ('10000000-0000-0000-0000-0000000000d1', 'opening', 100000, current_date - 10, current_date, 'memory', 'Nhớ (giả)')$$);
select t.runs('06 Nợ đầu kỳ có đủ nguồn và ghi chú: lưu được (quyền hệ thống)',
  $$insert into public.receivables (id, customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source, evidence_note, req_id)
    values ('50000000-0000-0000-0000-0000000000d0', '10000000-0000-0000-0000-0000000000d2', 'opening', 100000, current_date - 10, current_date,
            'delivery_note', '  Phiếu giao số 12 (giả)  ', '70000000-0000-0000-0000-0000000000d0')$$);
select t.chk('07 Ghi chú bằng chứng được bỏ khoảng trắng thừa',
  $q$select evidence_note = 'Phiếu giao số 12 (giả)' from public.receivables where id = '50000000-0000-0000-0000-0000000000d0'$q$);
select t.blocked('08 Mã lần ghi không trùng: dòng thứ hai cùng mã bị chặn',
  $$insert into public.receivables (customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source, evidence_note, req_id)
    values ('10000000-0000-0000-0000-0000000000d2', 'opening', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)',
            '70000000-0000-0000-0000-0000000000d0')$$);
select t.blocked_with('09 Mã lần ghi không đổi được sau khi ghi', 'HH86_REQ_ID_FIXED',
  $$update public.receivables set req_id = gen_random_uuid() where id = '50000000-0000-0000-0000-0000000000d0'$$);
select t.blocked_with('10 Không xóa được nguồn bằng chứng của nợ đầu kỳ đã có', 'HH86_OPENING_EVIDENCE',
  $$update public.receivables set evidence_note = '' where id = '50000000-0000-0000-0000-0000000000d0'$$);
-- Dòng cũ (ghi trước khi có cột, không có nguồn): giả lập bằng cách tắt trigger như lúc khôi phục sao lưu.
set local session_replication_role = replica;
insert into public.receivables (id, customer_id, source_kind, goods_amount, arisen_on, due_on)
values ('50000000-0000-0000-0000-0000000000c0', '10000000-0000-0000-0000-0000000000d3', 'opening', 30000, current_date - 40, current_date - 30);
set local session_replication_role = origin;
select t.as_user(:O);
select t.runs('11 Dòng nợ đầu kỳ cũ không có nguồn: vẫn giữ nguyên, chủ vẫn sửa được hạn trả',
  $$update public.receivables set due_on = current_date + 5 where id = '50000000-0000-0000-0000-0000000000c0'$$);
select t.chk('12 Dòng cũ không bị máy chủ tự điền nguồn hay ghi chú',
  $q$select evidence_source is null and evidence_note is null and due_on = current_date + 5
     from public.receivables where id = '50000000-0000-0000-0000-0000000000c0'$q$);
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-0000000000d9', '10000000-0000-0000-0000-0000000000d3', 'confirmed', current_date);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-0000000000d9', 'T-ND-1', 1, 50000, 'group');
select t.runs('13 Khoản nợ đơn hàng không cần nguồn bằng chứng: giao đơn vẫn tự sinh khoản nợ',
  $$update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000d9'$$);
select t.chk('14 Khoản nợ của đơn vừa giao có, nguồn bằng chứng để trống',
  $q$select count(*) = 1 and bool_and(evidence_source is null) from public.receivables where order_id = '20000000-0000-0000-0000-0000000000d9'$q$);

--@@VIEC2@@

--@@VIEC3@@

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
