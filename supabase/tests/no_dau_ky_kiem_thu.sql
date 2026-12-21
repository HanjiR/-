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

-- Việc 2: hàm ghi nợ đầu kỳ một lần, chỉ chủ; bỏ quyền thêm thẳng ------------------------------------------
select t.as_admin();
create function t.gn(req text, cust text, amount bigint, arisen date, due date, src text, ev text, note text default null) returns text
language plpgsql as $$ begin return public.hh86_ghi_no_dau_ky(req::uuid, cust::uuid, amount, arisen, due, src, ev, note)::text; end $$;
grant execute on function t.gn(text, text, bigint, date, date, text, text, text) to authenticated, anon;
-- Số dư từng khoản của khách D1: "đầu kỳ <số> · đơn <số>".
create function t.bal_d1() returns text language sql as $$
  select 'đầu kỳ ' || coalesce(sum(total_outstanding) filter (where source_kind = 'opening'), 0)
      || ' · đơn ' || coalesce(sum(total_outstanding) filter (where source_kind = 'order'), 0)
    from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000d1'
$$;
grant execute on function t.bal_d1() to authenticated;

select t.as_user(:O);
select t.blocked('20 Chủ không còn thêm thẳng được dòng nợ đầu kỳ vào bảng (phải qua hàm)',
  $$insert into public.receivables (customer_id, source_kind, goods_amount, arisen_on, due_on, evidence_source, evidence_note)
    values ('10000000-0000-0000-0000-0000000000d1', 'opening', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.as_user(:K);
select t.blocked_with('21 Kế toán không gọi được hàm ghi nợ đầu kỳ', 'row-level security',
  $$select t.gn('71000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.as_user(:A);
select t.blocked_with('22 Bán hàng (kể cả khách mình phụ trách) không gọi được hàm', 'row-level security',
  $$select t.gn('71000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.as_user(:M);
select t.blocked_with('23 Marketing không gọi được hàm', 'row-level security',
  $$select t.gn('71000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.as_user(null);
select t.blocked('24 Người chưa đăng nhập không gọi được hàm',
  $$select public.hh86_ghi_no_dau_ky('71000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.as_user(:A);
select t.chk('25 Không ai ngoài chủ tạo được khoản nào (sau 4 lần gọi bị chặn)',
  $q$(select count(*) from public.receivables where req_id = '71000000-0000-0000-0000-000000000001') = 0$q$);

select t.as_user(:O);
select t.blocked_with('26 Chủ: thiếu nguồn bằng chứng thì không lưu', 'HH86_OPENING_EVIDENCE',
  $$select t.gn('71000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date, null, 'Sao kê (giả)')$$);
select t.blocked_with('27 Chủ: ghi chú bằng chứng trống thì không lưu', 'HH86_OPENING_EVIDENCE',
  $$select t.gn('71000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date, 'zalo', '  ')$$);
select t.blocked_with('28 Chủ: số tiền 0 thì không lưu', 'HH86_OPENING_AMOUNT',
  $$select t.gn('71000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000d1', 0, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.blocked_with('29 Chủ: số tiền âm thì không lưu', 'HH86_OPENING_AMOUNT',
  $$select t.gn('71000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000d1', -5000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.blocked_with('30 Chủ: ngày phát sinh sau hôm nay thì không lưu', 'HH86_OPENING_DATE',
  $$select t.gn('71000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000d1', 100000, current_date + 5, current_date + 9, 'bank', 'Sao kê (giả)')$$);
select t.blocked_with('31 Chủ: hạn trả trước ngày phát sinh thì không lưu', 'HH86_OPENING_DUE',
  $$select t.gn('71000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date - 11, 'bank', 'Sao kê (giả)')$$);
select t.blocked_with('32 Chủ: khách không có thì không lưu', 'HH86_OPENING_CUSTOMER',
  $$select t.gn('71000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000ff', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.blocked_with('33 Chủ: thiếu mã lần ghi thì không lưu', 'HH86_OPENING_REQ',
  $$select t.gn(null, '10000000-0000-0000-0000-0000000000d1', 100000, current_date - 10, current_date, 'bank', 'Sao kê (giả)')$$);
select t.chk('34 Các lần bị từ chối không tạo khoản nào',
  $q$(select count(*) from public.receivables where customer_id = '10000000-0000-0000-0000-0000000000d1' and source_kind = 'opening') = 0$q$);

select t.chk('35 Chủ ghi nợ đầu kỳ 500.000 cho khách D1 (sao kê): lưu, lần đầu (repeat = false)',
  $q$(t.gn('71000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-0000000000d1', 500000, current_date - 20, current_date - 13,
          'bank', 'Sao kê ngày 01 (giả)', 'Nợ cũ tháng trước (giả)')::json ->> 'repeat') = 'false'$q$);
select t.chk('36 Gửi lại cùng mã, cùng nội dung: trả về đúng khoản đã có (repeat = true), không tạo khoản thứ hai',
  $q$(select (j ->> 'repeat') = 'true'
             and (j ->> 'id')::uuid = (select id from public.receivables where req_id = '71000000-0000-0000-0000-000000000010')
        from (select t.gn('71000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-0000000000d1', 500000, current_date - 20, current_date - 13,
                          'bank', '  Sao kê ngày 01 (giả) ', 'Nợ cũ tháng trước (giả)')::json j) z)
     and (select count(*) = 1 from public.receivables where customer_id = '10000000-0000-0000-0000-0000000000d1' and source_kind = 'opening')$q$);
select t.blocked_with('37 Gửi lại cùng mã nhưng khác số tiền: báo nội dung khác, không ghi', 'HH86_REQUEST_CONFLICT',
  $$select t.gn('71000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-0000000000d1', 550000, current_date - 20, current_date - 13, 'bank', 'Sao kê ngày 01 (giả)', 'Nợ cũ tháng trước (giả)')$$);
select t.chk('38 Vẫn chỉ 1 khoản nợ đầu kỳ, đúng 500.000, nguồn sao kê, trạng thái đã đối chiếu, người tạo là chủ',
  $q$(select count(*) = 1 and bool_and(goods_amount = 500000 and surcharge_amount = 0 and evidence_source = 'bank'
          and reconcile_status = 'ok' and created_by = '00000000-0000-0000-0000-00000000000a')
        from public.receivables where customer_id = '10000000-0000-0000-0000-0000000000d1' and source_kind = 'opening')$q$);
select t.as_admin();
select t.chk('39 Nhật ký có đúng 1 dòng thêm khoản nợ đầu kỳ này',
  $q$(select count(*) = 1 from public.audit_log where table_name = 'receivables' and action = 'insert'
        and new_data ->> 'req_id' = '71000000-0000-0000-0000-000000000010')$q$);
select t.as_user(:K);
select t.chk('40 Kế toán thấy khoản nợ đầu kỳ (chỉ xem)', $q$t.bal_d1() = 'đầu kỳ 500000 · đơn 0'$q$);
select t.as_user(:A);
select t.chk('41 Bán hàng A thấy nợ đầu kỳ của khách mình', $q$t.bal_d1() = 'đầu kỳ 500000 · đơn 0'$q$);
select t.as_user(:BB);
select t.chk('42 Bán hàng B không thấy khách D1', $q$t.bal_d1() = 'đầu kỳ 0 · đơn 0'$q$);

-- Kịch bản: khách có nợ đầu kỳ rồi ghi đơn, ghi thu, trả dư, hoàn tiền, đối chiếu số dư, phiếu gửi khách.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'confirmed', current_date);
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-0000000000d1', 'T-ND-1', 10, 100000, 'group');
update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000d1';
select t.chk('43 Ghi đơn 1.000.000 sau nợ đầu kỳ: hai khoản tách riêng', $q$t.bal_d1() = 'đầu kỳ 500000 · đơn 1000000'$q$);
insert into public.payments (customer_id, order_id, amount, method, status)
values ('10000000-0000-0000-0000-0000000000d1', '20000000-0000-0000-0000-0000000000d1', 300000, 'cash', 'confirmed');
select t.chk('44 Ghi thu 300.000 chỉ định đơn: trừ đơn trước, nợ đầu kỳ giữ nguyên', $q$t.bal_d1() = 'đầu kỳ 500000 · đơn 700000'$q$);
insert into public.payments (customer_id, amount, method, status)
values ('10000000-0000-0000-0000-0000000000d1', 400000, 'transfer', 'confirmed');
select t.chk('45 Ghi thu 400.000 không chỉ định: trừ nợ cũ nhất (nợ đầu kỳ) trước', $q$t.bal_d1() = 'đầu kỳ 100000 · đơn 700000'$q$);
select t.chk('46 Phiếu gửi khách của đơn: tổng 1.000.000, đã trả 300.000, còn 700.000, mã QR đúng 700.000',
  $q$(select (j ->> 'total')::bigint = 1000000 and (j ->> 'paid')::bigint = 300000 and (j ->> 'outstanding')::bigint = 700000
             and (j ->> 'qr_amount')::bigint = 700000
        from (select public.hh86_phieu('20000000-0000-0000-0000-0000000000d1')::json j) z)$q$);
insert into public.balance_checks (customer_id, result) values ('10000000-0000-0000-0000-0000000000d1', 'ok');
select t.chk('47 Đối chiếu số dư với khách: máy chủ ghi 800.000 (gồm nợ đầu kỳ 100.000 + đơn 700.000)',
  $q$(select balance_app = 800000 from public.balance_checks where customer_id = '10000000-0000-0000-0000-0000000000d1' and result = 'ok')$q$);
insert into public.payments (customer_id, amount, method, status)
values ('10000000-0000-0000-0000-0000000000d1', 1000000, 'transfer', 'confirmed');
select t.chk('48 Trả dư 1.000.000: hết nợ đầu kỳ và đơn, dư 200.000 thành tiền trả trước',
  $q$t.bal_d1() = 'đầu kỳ 0 · đơn 0'
     and (select credit = 200000 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000d1')$q$);
insert into public.refunds (customer_id, kind, amount, method, reason, status)
values ('10000000-0000-0000-0000-0000000000d1', 'credit', 150000, 'cash', 'Trả lại tiền dư (giả)', 'approved');
select t.chk('49 Chủ hoàn tiền 150.000 từ tiền trả trước (có hiệu lực ngay): còn 50.000',
  $q$(select r.status = 'approved' from public.refunds r where r.customer_id = '10000000-0000-0000-0000-0000000000d1')
     and (select credit = 50000 and refund_pending = 0 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000d1')$q$);
select t.chk('50 Ghi thêm nợ đầu kỳ 80.000 (Zalo, phát sinh cũ hơn): lưu được',
  $q$(t.gn('71000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-0000000000d1', 80000, current_date - 40, current_date - 33,
          'zalo', 'Tin nhắn ngày 05 (giả)')::json ->> 'repeat') = 'false'$q$);
select t.chk('50a Tiền trả trước 50.000 tự trừ vào khoản mới như khoản nợ thường: nợ đầu kỳ còn 30.000, hết tiền trả trước',
  $q$t.bal_d1() = 'đầu kỳ 30000 · đơn 0'
     and not exists (select 1 from public.customer_credits where customer_id = '10000000-0000-0000-0000-0000000000d1' and credit > 0)$q$);
insert into public.balance_checks (customer_id, result, note) values ('10000000-0000-0000-0000-0000000000d1', 'mismatch', 'Khách nói còn 30.000 (giả)');
select t.chk('51 Đối chiếu lại: máy chủ ghi 30.000, bằng đúng tổng các khoản còn nợ',
  $q$(select balance_app = 30000 and balance_app = (select sum(total_outstanding) from public.receivable_balances
                                                      where customer_id = '10000000-0000-0000-0000-0000000000d1')
        from public.balance_checks where customer_id = '10000000-0000-0000-0000-0000000000d1' and result = 'mismatch')$q$);
select t.chk('52 Phiếu gửi khách của đơn sau tất cả: đã trả 1.000.000, còn 0, không hiện mã QR',
  $q$(select (j ->> 'total')::bigint = 1000000 and (j ->> 'paid')::bigint = 1000000 and (j ->> 'outstanding')::bigint = 0
             and (j ->> 'qr')::boolean = false
        from (select public.hh86_phieu('20000000-0000-0000-0000-0000000000d1')::json j) z)$q$);
select t.chk('53 Tổng tiền: đã thu 1.700.000 − hoàn 150.000 = nợ đã trừ 1.550.000 (500.000 + 1.000.000 + 50.000)',
  $q$(select sum(pa.goods_part + pa.surcharge_part) = 1550000 from public.payment_allocations pa
        join public.receivables r on r.id = pa.receivable_id where r.customer_id = '10000000-0000-0000-0000-0000000000d1')$q$);

-- Việc 3: bỏ khoản ghi nhầm; sửa hạn trả, nguồn, ghi chú ---------------------------------------------------
select t.as_admin();
create function t.bo(id text, reason text) returns text language plpgsql as $$
begin return public.hh86_bo_no_dau_ky(id::uuid, reason)::text; end $$;
grant execute on function t.bo(text, text) to authenticated, anon;
-- Mã khoản theo mã lần ghi (khoản do hàm tạo, mã khoản do máy chủ sinh).
create function t.rid(req text) returns text language plpgsql stable as $$
begin return (select id::text from public.receivables where req_id = req::uuid); end $$;
grant execute on function t.rid(text) to authenticated, anon;

select t.as_user(:O);
select t.chk('60 Chủ ghi nợ đầu kỳ 120.000 cho khách D2 (phiếu giao), khách chưa trả gì',
  $q$(t.gn('71000000-0000-0000-0000-000000000020', '10000000-0000-0000-0000-0000000000d2', 120000, current_date - 15, current_date - 8,
          'delivery_note', 'Phiếu giao số 7 (giả)')::json ->> 'repeat') = 'false'$q$);
select t.as_user(:K);
select t.blocked('61 Kế toán không bỏ được khoản nợ đầu kỳ',
  $$select t.bo(t.rid('71000000-0000-0000-0000-000000000020'), 'Ghi nhầm (giả)')$$);
select t.as_user(:A);
select t.blocked('62 Bán hàng không bỏ được khoản nợ đầu kỳ của khách mình',
  $$select t.bo(t.rid('71000000-0000-0000-0000-000000000020'), 'Ghi nhầm (giả)')$$);
select t.as_user(:M);
select t.blocked('63 Marketing không bỏ được', $$select public.hh86_bo_no_dau_ky('50000000-0000-0000-0000-0000000000d0', 'Ghi nhầm (giả)')$$);
select t.as_user(null);
select t.blocked('64 Người chưa đăng nhập không bỏ được', $$select public.hh86_bo_no_dau_ky('50000000-0000-0000-0000-0000000000d0', 'Ghi nhầm (giả)')$$);
select t.as_user(:O);
select t.blocked_with('65 Chủ bỏ mà không ghi lý do: bị chặn', 'HH86_OPENING_VOID_REASON',
  $$select t.bo(t.rid('71000000-0000-0000-0000-000000000020'), '   ')$$);
select t.blocked_with('66 Khoản nợ đầu kỳ đã có tiền trừ vào (500.000 của D1): không cho bỏ', 'HH86_OPENING_HAS_PAYMENT',
  $$select t.bo(t.rid('71000000-0000-0000-0000-000000000010'), 'Ghi nhầm (giả)')$$);
select t.blocked_with('67 Khoản nợ đầu kỳ mới trừ một phần (80.000 còn 30.000): không cho bỏ', 'HH86_OPENING_HAS_PAYMENT',
  $$select t.bo(t.rid('71000000-0000-0000-0000-000000000011'), 'Ghi nhầm (giả)')$$);
select t.blocked_with('68 Không bỏ được khoản nợ của đơn hàng bằng hàm này', 'HH86_OPENING_NOT_FOUND',
  $$select t.bo((select id::text from public.receivables where order_id = '20000000-0000-0000-0000-0000000000d1'), 'Ghi nhầm (giả)')$$);
select t.chk('69 Chủ bỏ khoản 120.000 của D2 có lý do: được (repeat = false)',
  $q$(t.bo(t.rid('71000000-0000-0000-0000-000000000020'), 'Nhập nhầm số, đúng là 100.000 (giả)')::json ->> 'repeat') = 'false'$q$);
select t.chk('70 Không xóa: dòng vẫn còn, ghi đã bỏ, người bỏ là chủ, có lý do, số tiền gốc giữ nguyên, còn nợ 0',
  $q$(select r.voided_at is not null and r.voided_by = '00000000-0000-0000-0000-00000000000a'
             and r.void_reason = 'Nhập nhầm số, đúng là 100.000 (giả)' and r.goods_amount = 120000 and b.total_outstanding = 0
        from public.receivables r join public.receivable_balances b on b.id = r.id
       where r.req_id = '71000000-0000-0000-0000-000000000020')$q$);
select t.chk('71 Gửi lại lần bỏ cùng lý do: trả về đã bỏ (repeat = true), không đổi gì',
  $q$(t.bo(t.rid('71000000-0000-0000-0000-000000000020'), 'Nhập nhầm số, đúng là 100.000 (giả)')::json ->> 'repeat') = 'true'$q$);
select t.blocked_with('72 Gửi lại lần bỏ với lý do khác: báo nội dung khác', 'HH86_REQUEST_CONFLICT',
  $$select t.bo(t.rid('71000000-0000-0000-0000-000000000020'), 'Lý do khác (giả)')$$);
select t.as_admin();
select t.chk('73 Nhật ký có dòng sửa ghi lý do bỏ, người làm là chủ',
  $q$(select count(*) = 1 from public.audit_log where table_name = 'receivables' and action = 'update'
        and new_data ->> 'req_id' = '71000000-0000-0000-0000-000000000020' and new_data ->> 'void_reason' is not null
        and actor = '00000000-0000-0000-0000-00000000000a')$q$);
select t.as_user(:O);
select t.chk('74 Nhập lại số đúng 100.000 (mã lần ghi mới): khách D2 còn nợ đúng 100.000',
  $q$(t.gn('71000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-0000000000d2', 100000, current_date - 15, current_date - 8,
          'delivery_note', 'Phiếu giao số 7 (giả)')::json ->> 'repeat') = 'false'$q$);
select t.chk('74a Tổng còn nợ của D2 (gồm khoản 100.000 ghi ở việc 1): 200.000; khoản đã bỏ tính 0',
  $q$(select sum(total_outstanding) = 200000 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000d2')$q$);
insert into public.payments (customer_id, amount, method, status) values ('10000000-0000-0000-0000-0000000000d2', 150000, 'cash', 'confirmed');
select t.chk('75 Ghi thu 150.000 sau khi bỏ: không trừ vào khoản đã bỏ, trừ khoản cũ nhất còn tính trước',
  $q$not exists (select 1 from public.payment_allocations pa where pa.receivable_id = t.rid('71000000-0000-0000-0000-000000000020')::uuid)
     and (select sum(total_outstanding) = 50000 from public.receivable_balances where customer_id = '10000000-0000-0000-0000-0000000000d2')$q$);
select t.blocked('76 Không ai xóa được khoản nợ', $$delete from public.receivables where req_id = '71000000-0000-0000-0000-000000000020'$$);
select t.blocked('77 Chủ không tự ghi "đã bỏ" thẳng trên bảng (phải qua hàm)',
  $$update public.receivables set voided_at = now(), void_reason = 'x' where req_id = '71000000-0000-0000-0000-000000000021'$$);
select t.blocked('78 Chủ không sửa thẳng lý do bỏ',
  $$update public.receivables set void_reason = 'Sửa lý do (giả)' where req_id = '71000000-0000-0000-0000-000000000020'$$);
select t.blocked('79 Chủ không sửa được số tiền (sai thì bỏ rồi nhập lại)',
  $$update public.receivables set goods_amount = 90000 where req_id = '71000000-0000-0000-0000-000000000021'$$);
select t.runs('80 Chủ sửa hạn trả, nguồn (sang Zalo), ghi chú bằng chứng và ghi chú của nợ đầu kỳ',
  $$update public.receivables set due_on = current_date + 3, evidence_source = 'zalo', evidence_note = 'Tin nhắn ngày 09 (giả)',
           note = 'Khách hẹn cuối tuần (giả)' where req_id = '71000000-0000-0000-0000-000000000021'$$);
select t.chk('81 Đã lưu đúng hạn trả, nguồn, ghi chú; số tiền giữ nguyên',
  $q$(select due_on = current_date + 3 and evidence_source = 'zalo' and evidence_note = 'Tin nhắn ngày 09 (giả)'
             and note = 'Khách hẹn cuối tuần (giả)' and goods_amount = 100000
        from public.receivables where req_id = '71000000-0000-0000-0000-000000000021')$q$);
select t.blocked_with('82 Chủ xóa trống ghi chú bằng chứng: bị chặn', 'HH86_OPENING_EVIDENCE',
  $$update public.receivables set evidence_note = '  ' where req_id = '71000000-0000-0000-0000-000000000021'$$);
select t.as_admin();
select t.chk('83 Nhật ký ghi lần sửa (giá trị cũ và mới của nguồn bằng chứng)',
  $q$(select count(*) = 1 from public.audit_log where table_name = 'receivables' and action = 'update'
        and new_data ->> 'req_id' = '71000000-0000-0000-0000-000000000021'
        and old_data ->> 'evidence_source' = 'delivery_note' and new_data ->> 'evidence_source' = 'zalo')$q$);
select t.as_user(:K);
select t.runs('84 Kế toán vẫn sửa được hạn trả (như cũ)',
  $$update public.receivables set due_on = current_date + 4 where req_id = '71000000-0000-0000-0000-000000000021'$$);
select t.blocked('85 Kế toán không sửa được nguồn bằng chứng',
  $$update public.receivables set evidence_source = 'bank' where req_id = '71000000-0000-0000-0000-000000000021'$$);
select t.as_user(:A);
select t.blocked('86 Bán hàng không sửa được ghi chú bằng chứng',
  $$update public.receivables set evidence_note = 'Sửa (giả)' where req_id = '71000000-0000-0000-0000-000000000021'$$);
select t.as_user(:O);
select t.blocked('87 Chủ không gắn nguồn bằng chứng cho khoản nợ đơn hàng',
  $$update public.receivables set evidence_source = 'bank', evidence_note = 'x' where order_id = '20000000-0000-0000-0000-0000000000d1'$$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
