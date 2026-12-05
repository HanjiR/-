-- HH86 Food — Phần 1: bộ kiểm thử bảng "lần liên hệ" (contacts) và số ngày tạm ẩn.
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Mọi tên, số điện thoại dưới đây đều là dữ liệu giả.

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
create function t.runs(name text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, true);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
grant execute on all functions in schema t to authenticated, anon;

-- Người dùng giả ---------------------------------------------------------------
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

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_restaurant', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_restaurant', :A, '0900 000 101', 'active'),
  ('10000000-0000-0000-0000-0000000000a2', 'KH-T02', 'Quán Mẫu Tiềm Năng A2', 't_restaurant', :A, '0900 000 102', 'prospect'),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T03', 'Nhà hàng Mẫu B1', 't_restaurant', :BB, '0900 000 103', 'active');

-- 1. Số ngày tạm ẩn -------------------------------------------------------------------
select t.as_user(:O);
select t.ok('01 Mặc định tạm ẩn 2 ngày', (select column_default = '2' from information_schema.columns
   where table_schema = 'public' and table_name = 'settings' and column_name = 'hide_days'));
select t.runs('02 Chủ đổi được số ngày tạm ẩn thành 3', $$update public.settings set hide_days = 3 where id = 1$$);
select t.blocked('03 Không nhận số ngày tạm ẩn âm', $$update public.settings set hide_days = -1 where id = 1$$);
select t.as_user(:A);
select t.ok('04 Bán hàng đọc được số ngày tạm ẩn', (select hide_days = 3 from public.settings where id = 1));
select t.blocked('05 Bán hàng không đổi được số ngày tạm ẩn', $$update public.settings set hide_days = 5 where id = 1$$);

-- 2. Bán hàng A ghi liên hệ cho khách của mình ---------------------------------------------
select t.runs('06 Bán hàng A bấm Đã nhắc khách nợ của mình',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000a1', 'debt', 'reminded')$$);
select t.ok('07 Giờ liên hệ và người ghi do máy chủ tự điền (kênh mặc định: gọi)',
  (select created_by = '00000000-0000-0000-0000-00000000000c' and channel = 'call' and contacted_at > now() - interval '1 minute'
     from public.contacts where customer_id = '10000000-0000-0000-0000-0000000000a1'));
select t.runs('08 Bán hàng A ghi phản hồi: khách hẹn trả ngày mai, qua Zalo',
  $$insert into public.contacts (customer_id, task_group, action, channel, response_code, customer_said, next_step, promised_pay_on)
    values ('10000000-0000-0000-0000-0000000000a1', 'debt', 'response', 'zalo', 'd1', '  Cuối tuần chuyển khoản (giả)  ', 'Gọi lại nếu chưa thấy tiền',
            (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1)$$);
select t.ok('08b Lời khách nói được cắt khoảng trắng thừa',
  (select customer_said = 'Cuối tuần chuyển khoản (giả)' from public.contacts where response_code = 'd1'));
select t.runs('09 Bán hàng A hẹn ngày gọi lại khách tiềm năng',
  $$insert into public.contacts (customer_id, task_group, action, call_back_on)
    values ('10000000-0000-0000-0000-0000000000a2', 'care', 'scheduled', (now() at time zone 'Asia/Ho_Chi_Minh')::date + 3)$$);
select t.blocked('10 Hẹn ngày mà không chọn ngày: bị chặn',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000a2', 'care', 'scheduled')$$);
select t.blocked('11 Hẹn ngày đã qua: bị chặn',
  $$insert into public.contacts (customer_id, task_group, action, call_back_on)
    values ('10000000-0000-0000-0000-0000000000a2', 'care', 'scheduled', (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1)$$);
select t.blocked('12 Khách tiềm năng "không mua" mà không ghi lý do: bị chặn',
  $$insert into public.contacts (customer_id, task_group, action, outcome) values ('10000000-0000-0000-0000-0000000000a2', 'care', 'response', 'lost')$$);
select t.runs('13 Khách tiềm năng "không mua" kèm lý do: ghi được',
  $$insert into public.contacts (customer_id, task_group, action, outcome, lost_reason, channel)
    values ('10000000-0000-0000-0000-0000000000a2', 'care', 'response', 'lost', 'Đã có mối quen (giả)', 'shop')$$);
select t.blocked('14 Ngày hẹn trả chỉ dành cho nhóm công nợ',
  $$insert into public.contacts (customer_id, task_group, action, promised_pay_on)
    values ('10000000-0000-0000-0000-0000000000a1', 'buy', 'response', (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1)$$);
select t.blocked('15 Kênh lạ: bị chặn',
  $$insert into public.contacts (customer_id, task_group, action, channel) values ('10000000-0000-0000-0000-0000000000a1', 'buy', 'reminded', 'email')$$);
select t.runs('16 Ghi lùi giờ liên hệ: máy chủ vẫn ghi giờ hiện tại',
  $$insert into public.contacts (customer_id, task_group, action, contacted_at, next_step)
    values ('10000000-0000-0000-0000-0000000000a1', 'buy', 'reminded', '2020-01-01', 'thử lùi giờ')$$);
select t.ok('16b Giờ liên hệ không bị lùi về 2020',
  (select contacted_at > now() - interval '1 minute' from public.contacts where next_step = 'thử lùi giờ'));
select t.runs('16c Người ghi giả làm người khác: máy chủ vẫn ghi đúng người đang đăng nhập',
  $$insert into public.contacts (customer_id, task_group, action, created_by, next_step)
    values ('10000000-0000-0000-0000-0000000000a1', 'buy', 'reminded', '00000000-0000-0000-0000-00000000000a', 'thử giả người')$$);
select t.ok('16d Người ghi vẫn là Bán hàng A',
  (select created_by = '00000000-0000-0000-0000-00000000000c' from public.contacts where next_step = 'thử giả người'));

-- 3. Không sửa, không xóa -------------------------------------------------------------------
select t.blocked('17 Bán hàng A không sửa được lần liên hệ đã ghi', $$update public.contacts set customer_said = 'sửa (giả)'$$);
select t.blocked('18 Bán hàng A không xóa được lần liên hệ', $$delete from public.contacts$$);
select t.as_user(:O);
select t.blocked('19 Chủ cũng không sửa được lần liên hệ',
  $$update public.contacts set next_step = 'sửa (giả)' where customer_id = '10000000-0000-0000-0000-0000000000a1'$$);
select t.blocked('20 Chủ cũng không xóa được lần liên hệ',
  $$delete from public.contacts where customer_id = '10000000-0000-0000-0000-0000000000a1'$$);
select t.as_admin();
select t.blocked('21 Quản trị cơ sở dữ liệu cũng không xóa được', $$delete from public.contacts$$);
select t.blocked('22 Không làm rỗng bảng được (truncate)', $$truncate public.contacts$$);
select t.ok('23 Mỗi lần ghi đều vào nhật ký thay đổi',
  (select count(*) = (select count(*) from public.contacts) from public.audit_log where table_name = 'contacts' and action = 'insert'));

-- 4. Bán hàng chỉ thấy và chỉ ghi được khách mình phụ trách ---------------------------------
select t.as_user(:BB);
select t.ok('24 Bán hàng B không thấy lần liên hệ của khách bán hàng A',
  (select count(*) = 0 from public.contacts), (select count(*)::text from public.contacts));
select t.blocked('25 Bán hàng B không ghi được liên hệ cho khách của A',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000a1', 'debt', 'reminded')$$);
select t.runs('26 Bán hàng B ghi được cho khách của mình',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000b1', 'buy', 'reminded')$$);
select t.ok('27 Bán hàng B chỉ thấy đúng 1 lần liên hệ của khách mình',
  (select count(*) = 1 and bool_and(customer_id = '10000000-0000-0000-0000-0000000000b1') from public.contacts));
select t.as_user(:A);
select t.ok('28 Bán hàng A chỉ thấy lần liên hệ của 2 khách mình, không thấy của B',
  (select count(*) = 6 and bool_and(customer_id in ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a2')) from public.contacts),
  (select count(*)::text from public.contacts));
select t.ok('29 Bán hàng A chỉ thấy khách mình trong danh sách khách',
  (select count(*) = 2 from public.customers where code like 'KH-T%'));

-- 5. Chủ, kế toán, marketing, người chưa đăng nhập -------------------------------------------
select t.as_user(:O);
select t.ok('30 Chủ thấy lần liên hệ của mọi khách', (select count(*) = 7 from public.contacts c join public.customers k on k.id = c.customer_id where k.code like 'KH-T%'),
  (select count(*)::text from public.contacts c join public.customers k on k.id = c.customer_id where k.code like 'KH-T%'));
select t.runs('31 Chủ ghi được cho khách của bán hàng B',
  $$insert into public.contacts (customer_id, task_group, action, channel) values ('10000000-0000-0000-0000-0000000000b1', 'debt', 'reminded', 'facebook')$$);
select t.as_user(:K);
select t.ok('32 Kế toán thấy lần liên hệ của mọi khách', (select count(*) = 8 from public.contacts c join public.customers k on k.id = c.customer_id where k.code like 'KH-T%'),
  (select count(*)::text from public.contacts c join public.customers k on k.id = c.customer_id where k.code like 'KH-T%'));
select t.runs('33 Kế toán ghi được liên hệ nhắc nợ',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000b1', 'debt', 'reminded')$$);
select t.blocked('34 Kế toán không ghi được liên hệ nhóm mua hàng hay chăm khách',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000b1', 'buy', 'reminded')$$);
select t.as_user(:M);
select t.ok('35 Marketing không thấy lần liên hệ nào', (select count(*) = 0 from public.contacts));
select t.blocked('36 Marketing không ghi được liên hệ',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000a2', 'care', 'reminded')$$);
select t.as_user(null);
select t.blocked('37 Chưa đăng nhập không đọc được lần liên hệ', $$select * from public.contacts$$);
select t.blocked('38 Chưa đăng nhập không ghi được',
  $$insert into public.contacts (customer_id, task_group, action) values ('10000000-0000-0000-0000-0000000000a1', 'debt', 'reminded')$$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
