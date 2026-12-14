-- HH86 Food — Kế toán xem giá vốn, chi phí (chủ duyệt 14/12/2026): kế toán chỉ xem, không sửa; Lương chỉ chủ thấy (cách (a)).
-- Có ca kiểm tra kế toán không suy ra được Lương từ bất kỳ con số nào được hiển thị.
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
grant execute on all functions in schema t to authenticated, anon;

-- Người dùng giả ------------------------------------------------------------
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


insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_rest', :A, '0900 000 101', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 200000, '2026-01-01');

create function t.mk(oid uuid, cid uuid, sku text, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, sku, qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
end $$;
create function t.deliver_at(oid uuid, at timestamptz, d date) returns void language plpgsql as $f$
begin
  update public.orders set status = 'delivered' where id = oid;
  set local session_replication_role = replica;
  update public.orders set delivered_at = at, delivery_on = d where id = oid;
  set local session_replication_role = origin;
end $f$;
create function t.cat(n text) returns bigint language sql as $f$ select id from public.expense_categories where name = n $f$;
create function t.line(oid uuid) returns uuid language sql as $$
  select id from public.order_lines where order_id = oid and removed_at is null limit 1 $$;
-- Chạy một câu với quyền người đang đăng nhập; trả về lỗi (nếu có) để so sánh trước/sau.
create function t.err(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'không lỗi';
exception when others then
  return sqlerrm;
end $$;
-- Mọi con số kế toán nhìn được (qua bảng và hàm), gộp thành một chuỗi.
create function t.ke_toan_thay() returns text language sql as $f$
  select concat_ws(' | ',
    (select public.hh86_so_lieu_thang('2025-04-01')::text),
    (select public.hh86_so_lieu_thang('2025-05-01')::text),
    (select coalesce(json_agg(j)::text, '') from public.hh86_lan_chot_thang() j),
    (select coalesce(json_agg(e order by e.id)::text, '') from public.monthly_expenses e where e.month between '2025-01-01' and '2025-12-01'),
    (select coalesce(json_agg(c order by c.id)::text, '') from public.expense_categories c),
    (select coalesce(json_agg(n order by n.id)::text, '') from public.hh86_nhat_ky(p_from => now()) n),
    t.err($$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-05-01', t.cat('T Lương thợ (giả)'), -1, 'Dò (giả)')$$),
    t.err($$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-05-01', t.cat('T Lương thợ (giả)'), -7777000, 'Dò (giả)')$$),
    t.err($$insert into public.month_closes (month, action) values ('2025-05-01', 'close')$$))
$f$;
create table t.snap (k text primary key, v text);
grant insert, select on t.snap to authenticated;
grant execute on all functions in schema t to authenticated, anon;

\set A1 '''10000000-0000-0000-0000-0000000000a1'''
\set Y1 '''20000000-0000-0000-0000-000000000e01'''
\set Y2 '''20000000-0000-0000-0000-000000000e02'''

-- Dữ liệu giả:
--   Tháng 04/2025 (sẽ chốt): đơn Y1 3 kg × 290.000 = 870.000; giá vốn 600.000; chi phí phát sinh 13.000 → lãi sau chi phí 257.000.
--     Chi phí chung ngoài Lương: thuê xưởng 4.321.000 + điện nước 456.000 = 4.777.000.
--     Lương: Lương thợ 7.777.000 + Lương chủ 1.111.000 = 8.888.000. Tổng chi phí chung 13.665.000. Lãi ròng thật −13.408.000.
--     Lãi ròng trước Lương = 257.000 − 4.777.000 = −4.520.000.
--   Tháng 05/2025 (để mở): đơn Y2 1 kg × 310.000; quảng cáo 222.000; sau đó chủ thêm Lương thợ 7.777.000 + Lương sales 3.333.000.
select t.as_user(:A);
select t.runs('00a Bán hàng ghi 2 đơn giả Y1, Y2', $q$
  select t.mk('20000000-0000-0000-0000-000000000e01', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 3, 290000);
  select t.mk('20000000-0000-0000-0000-000000000e02', '10000000-0000-0000-0000-0000000000a1', 'T-CM-1', 1, 310000);
$q$);
select t.as_admin();
select t.runs('00b Y1 giao ngày 15/04/2025, Y2 giao ngày 10/05/2025', $q$
  select t.deliver_at('20000000-0000-0000-0000-000000000e01', '2025-04-15 10:00:00+07', '2025-04-15');
  select t.deliver_at('20000000-0000-0000-0000-000000000e02', '2025-05-10 10:00:00+07', '2025-05-10');
$q$);
select t.as_user(:O);
select t.runs('00b2 Chủ thêm 7 loại chi phí giả của bộ thử (3 loại Lương)', $q$
  insert into public.expense_categories (name, is_salary, sort_order) values
    ('T Thuê xưởng (giả)', false, 901), ('T Điện nước (giả)', false, 902), ('T Quảng cáo (giả)', false, 903), ('T Khác (giả)', false, 904),
    ('T Lương thợ (giả)', true, 905), ('T Lương chủ (giả)', true, 906), ('T Lương sales (giả)', true, 907);
$q$);
select t.runs('00c Chủ ghi chi phí phát sinh 13.000 cho Y1 và chi phí chung tháng 04, 05', $q$
  insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-000000000e01', 'ice', 13000);
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-04-01', t.cat('T Thuê xưởng (giả)'), 4321000);
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-04-01', t.cat('T Điện nước (giả)'), 456000);
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-04-01', t.cat('T Lương thợ (giả)'), 7777000);
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-04-01', t.cat('T Lương chủ (giả)'), 1111000);
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-05-01', t.cat('T Quảng cáo (giả)'), 222000);
$q$);
select t.ok('00d Số liệu tháng 04 của chủ đúng như tính tay (để các mục sau có ý nghĩa)', (
  select (f->>'profit_after')::bigint = 257000 and (f->>'general_expenses')::bigint = 13665000 and (f->>'salary_total')::bigint = 8888000
     and (f->>'net')::bigint = -13408000
    from public.hh86_so_lieu_thang('2025-04-01') f));

-- A. Kế toán XEM được giá vốn, chi phí ----------------------------------------------------------------------------------
select t.as_user(:K);
select t.ok('01 Kế toán xem được giá vốn sản phẩm', (select cost = 200000 from public.product_costs where sku = 'T-CM-1'));
select t.ok('02 Kế toán xem được giá vốn dòng đơn của Y1 (200.000/kg)',
  (select count(*) = 1 and min(unit_cost) = 200000 from public.order_line_costs where order_line_id = t.line(:Y1)));
select t.ok('03 Kế toán xem được chi phí phát sinh 13.000 của Y1',
  (select count(*) = 1 and min(amount) = 13000 from public.order_expenses where order_id = :Y1));
select t.ok('04 Kế toán xem được tên các loại chi phí, kể cả loại nhóm Lương (chỉ tên, không có số tiền)',
  (select count(*) filter (where is_salary) >= 4 and count(*) filter (where not is_salary) >= 4 from public.expense_categories));
select t.ok('05 Kế toán thấy 3 dòng chi phí chung ngoài Lương (04: 4.321.000, 456.000; 05: 222.000)', (
  select string_agg(amount::text, ',' order by amount) = '222000,456000,4321000'
    from public.monthly_expenses where month in ('2025-04-01', '2025-05-01')));
select t.ok('06 Kế toán không thấy dòng chi phí nào thuộc nhóm Lương', (
  select count(*) = 0 from public.monthly_expenses e join public.expense_categories c on c.id = e.category_id where c.is_salary));

-- B. Kế toán KHÔNG sửa được gì --------------------------------------------------------------------------------------------
select t.blocked('07 Kế toán không thêm được giá vốn sản phẩm', $$insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 1, '2026-02-01')$$);
select t.blocked('08 Kế toán không sửa được giá vốn sản phẩm', $$update public.product_costs set cost = 1 where sku = 'T-CM-1'$$);
select t.blocked('09 Kế toán không thêm được giá vốn dòng đơn',
  $$insert into public.order_line_costs (order_line_id, sku, unit_cost, note) values (t.line('20000000-0000-0000-0000-000000000e01'), 'T-CM-1', 1, 'Thử (giả)')$$);
select t.blocked('10 Kế toán không sửa được giá vốn dòng đơn', $$update public.order_line_costs set unit_cost = 1$$);
select t.blocked('11 Kế toán không thêm được chi phí phát sinh', $$insert into public.order_expenses (order_id, kind, amount) values ('20000000-0000-0000-0000-000000000e01', 'ice', 1)$$);
select t.blocked('12 Kế toán không sửa được chi phí phát sinh', $$update public.order_expenses set amount = 1$$);
select t.blocked('13 Kế toán không thêm được loại chi phí', $$insert into public.expense_categories (name) values ('Thử (giả)')$$);
select t.blocked('14 Kế toán không đổi được loại Lương thành loại thường (để lộ số Lương)', $$update public.expense_categories set is_salary = false$$);
select t.blocked('15 Kế toán không ghi được chi phí chung', $$insert into public.monthly_expenses (month, category_id, amount) values ('2025-05-01', t.cat('T Quảng cáo (giả)'), 1)$$);
select t.blocked('16 Kế toán không chốt được tháng', $$insert into public.month_closes (month, action) values ('2025-04-01', 'close')$$);
select t.blocked('17 Kế toán không xuất được bản sao lưu (có số Lương)', $$select public.hh86_sao_luu_xuat()$$);

-- C. Số liệu tháng mở: kế toán thấy bản che Lương ------------------------------------------------------------------------
select t.ok('18 Số liệu tháng 04 của kế toán: không có tổng Lương, không có lãi ròng thật; có đánh dấu đã che', (
  select not (f ? 'salary_total') and not (f ? 'net') and (f->>'salary_hidden')::boolean
    from (select public.hh86_so_lieu_thang('2025-04-01')::jsonb f) x));
select t.ok('19 Chi phí chung kế toán thấy = 4.777.000 (không gồm Lương), lãi ròng trước Lương = 257.000 − 4.777.000 = −4.520.000', (
  select (f->>'general_expenses')::bigint = 4777000 and (f->>'net_before_salary')::bigint = -4520000 and (f->>'profit_after')::bigint = 257000
    from (select public.hh86_so_lieu_thang('2025-04-01')::jsonb f) x));
select t.ok('20 Chi phí chung kế toán thấy đúng bằng tổng các dòng chi phí kế toán xem được (không lấy từ số có Lương)', (
  select (f->>'general_expenses')::bigint = (select sum(amount) from public.monthly_expenses where month = '2025-04-01')
     and (f->>'net_before_salary')::bigint = (f->>'profit_after')::bigint - (select sum(amount) from public.monthly_expenses where month = '2025-04-01')
    from (select public.hh86_so_lieu_thang('2025-04-01')::jsonb f) x));
select t.as_user(:O);
select t.ok('21 Chủ vẫn thấy đủ: chi phí chung 13.665.000, Lương 8.888.000, lãi ròng −13.408.000, thêm lãi ròng trước Lương −4.520.000', (
  select (f->>'general_expenses')::bigint = 13665000 and (f->>'salary_total')::bigint = 8888000 and (f->>'net')::bigint = -13408000
     and (f->>'net_before_salary')::bigint = -4520000 and not (f->>'salary_hidden')::boolean
    from (select public.hh86_so_lieu_thang('2025-04-01')::jsonb f) x));

-- D. Chốt tháng 04; lần chốt: chủ đủ, kế toán bản che ------------------------------------------------------------------------
select t.runs('22 Chủ chốt tháng 04/2025', $$insert into public.month_closes (month, action) values ('2025-04-01', 'close')$$);
select t.ok('23 Lần chốt của chủ (qua hàm) có đủ ô: chi phí chung 13.665.000, Lương 8.888.000, lãi ròng −13.408.000', (
  select count(*) = 1 and bool_and((j->>'general_expenses')::bigint = 13665000 and (j->>'salary_total')::bigint = 8888000
     and (j->>'net')::bigint = -13408000 and (j->>'net_before_salary')::bigint = -4520000)
    from public.hh86_lan_chot_thang() j where j->>'month' = '2025-04-01'));
select t.as_user(:K);
select t.ok('24 Kế toán không đọc thẳng được bảng lần chốt tháng (có ô Lương)', (select count(*) = 0 from public.month_closes));
select t.ok('25 Lần chốt của kế toán (qua hàm): không có Lương, lãi ròng thật; chi phí chung 4.777.000, lãi ròng trước Lương −4.520.000, lãi sau chi phí 257.000', (
  select count(*) = 1 and bool_and(not (j::jsonb ? 'salary_total') and not (j::jsonb ? 'net') and (j->>'salary_hidden')::boolean
     and (j->>'general_expenses')::bigint = 4777000 and (j->>'net_before_salary')::bigint = -4520000 and (j->>'profit_after')::bigint = 257000)
    from public.hh86_lan_chot_thang() j where j->>'month' = '2025-04-01'));
select t.ok('26 Số liệu tháng 04 (đã chốt) của kế toán khớp lần chốt kế toán thấy', (
  select (f->>'general_expenses') = (c->>'general_expenses') and (f->>'net_before_salary') = (c->>'net_before_salary')
    from (select public.hh86_so_lieu_thang('2025-04-01')::jsonb f) x,
         (select j::jsonb c from public.hh86_lan_chot_thang() j where j->>'month' = '2025-04-01') y));

-- E. Không suy ra được Lương từ bất kỳ con số nào kế toán thấy ----------------------------------------------------------------
select t.ok('27 Mọi con số kế toán thấy (số liệu 2 tháng, lần chốt, chi phí chung, loại chi phí, nhật ký, lỗi khi thử ghi) không chứa '
         || 'số Lương 7.777.000 / 1.111.000, tổng Lương 8.888.000, tổng chi phí chung có Lương 13.665.000, lãi ròng thật −13.408.000', (
  select bool_and(position(x in s) = 0)
    from (select t.ke_toan_thay() s) a, unnest(array['7777000', '1111000', '8888000', '13665000', '13408000']) x));
select t.runs('28 Chụp lại mọi thứ kế toán thấy, trước khi chủ thêm Lương tháng 05', $$insert into t.snap values ('truoc', t.ke_toan_thay())$$);
select t.as_user(:O);
select t.runs('29 Chủ thêm Lương thợ 7.777.000 và Lương sales 3.333.000 cho tháng 05 (đang mở)', $q$
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-05-01', t.cat('T Lương thợ (giả)'), 7777000);
  insert into public.monthly_expenses (month, category_id, amount) values ('2025-05-01', t.cat('T Lương sales (giả)'), 3333000);
$q$);
select t.ok('30 Phép thử có ý nghĩa: số của chủ tháng 05 đổi (Lương 11.110.000, chi phí chung 11.332.000)', (
  select (f->>'salary_total')::bigint = 11110000 and (f->>'general_expenses')::bigint = 11332000
    from public.hh86_so_lieu_thang('2025-05-01') f));
select t.as_user(:K);
select t.runs('31 Chụp lại mọi thứ kế toán thấy, sau khi chủ thêm Lương', $$insert into t.snap values ('sau', t.ke_toan_thay())$$);
select t.ok('32 Mọi thứ kế toán thấy GIỐNG HỆT trước và sau khi thêm Lương (kể cả lỗi khi thử ghi số âm vào nhóm Lương) → không suy ra được Lương', (
  select a.v = b.v and length(a.v) > 1000 from t.snap a, t.snap b where a.k = 'truoc' and b.k = 'sau'));
select t.ok('33 Thử ghi số âm vào nhóm Lương không dò được tổng Lương: −1 và −7.777.000 cùng một lỗi', (
  select t.err($$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-05-01', t.cat('T Lương thợ (giả)'), -1, 'Dò (giả)')$$)
       = t.err($$insert into public.monthly_expenses (month, category_id, amount, note) values ('2025-05-01', t.cat('T Lương thợ (giả)'), -7777000, 'Dò (giả)')$$)));

-- F. Nhật ký: chỉ chủ đọc thẳng; kế toán đọc qua hàm, đã bỏ phần chỉ chủ xem ----------------------------------------------------
select t.as_admin();
select t.runs('34 (Máy chủ) thêm 2 dòng nhật ký giả: một lần sao lưu, một dòng chi phí có loại cũ là Lương', $q$
  set local session_replication_role = replica;
  insert into public.audit_log (table_name, row_key, action, old_data, new_data, actor) values
    ('backup_log', '999001', 'insert', null, '{"note": "sao lưu (giả)"}', '00000000-0000-0000-0000-00000000000a'),
    ('monthly_expenses', '999002', 'update', jsonb_build_object('category_id', t.cat('T Lương thợ (giả)'), 'amount', 6543000),
       jsonb_build_object('category_id', t.cat('T Khác (giả)'), 'amount', 6543000), '00000000-0000-0000-0000-00000000000a');
  set local session_replication_role = origin;
$q$);
select t.as_user(:K);
select t.ok('35 Kế toán đọc thẳng bảng nhật ký: không thấy dòng nào', (select count(*) = 0 from public.audit_log));
select t.ok('36 Nhật ký của kế toán có giá vốn, chi phí phát sinh, chi phí chung ngoài Lương (giá vốn không còn bị che)', (
  select count(*) filter (where table_name = 'order_line_costs') >= 1 and count(*) filter (where table_name = 'order_expenses') = 1
     and count(*) filter (where table_name = 'monthly_expenses') = 3
    from public.hh86_nhat_ky(p_from => now())));
select t.ok('37 Nhật ký của kế toán không có dòng chi phí nhóm Lương nào (kể cả dòng có loại cũ là Lương), không có sao lưu', (
  select count(*) filter (where table_name = 'backup_log') = 0
     and count(*) filter (where table_name = 'monthly_expenses' and (private.is_salary_category((new_data->>'category_id')::bigint)
                                                                  or private.is_salary_category((old_data->>'category_id')::bigint))) = 0
     and count(*) filter (where row_key in ('999001', '999002')) = 0
    from public.hh86_nhat_ky()));
select t.ok('38 Lần chốt trong nhật ký của kế toán không có ô chi phí chung, Lương, lãi ròng', (
  select count(*) >= 1 and bool_and(not (new_data ? 'general_expenses') and not (new_data ? 'salary_total') and not (new_data ? 'net')
     and (new_data->>'profit_after')::bigint = 257000)
    from public.hh86_nhat_ky(p_table => 'month_closes', p_from => now())));
select t.ok('39 Nhật ký kế toán: lọc theo bảng, người làm, giới hạn số dòng (0 → 1 dòng)', (
  (select count(*) > 0 and bool_and(table_name = 'order_expenses') from public.hh86_nhat_ky(p_table => 'order_expenses'))
  and (select count(*) > 0 and bool_and(actor = '00000000-0000-0000-0000-00000000000c') from public.hh86_nhat_ky(p_actor => '00000000-0000-0000-0000-00000000000c'))
  and (select count(*) = 1 from public.hh86_nhat_ky(p_limit => 0))));
select t.as_user(:O);
select t.ok('40 Chủ đọc thẳng nhật ký được; qua hàm thấy đủ: 7 dòng chi phí chung có Lương + 1 dòng giả loại cũ Lương, sao lưu, lần chốt có đủ ô', (
  (select count(*) > 0 from public.audit_log)
  and (select count(*) filter (where table_name = 'monthly_expenses') = 8 and count(*) filter (where row_key in ('999001', '999002')) = 2
     from public.hh86_nhat_ky(p_from => now()))
  and (select bool_and((new_data->>'salary_total')::bigint = 8888000 and (new_data->>'net')::bigint = -13408000)
     from public.hh86_nhat_ky(p_table => 'month_closes', p_from => now()))));

-- G. Mở lại tháng: dòng mở lại không có số; kế toán vẫn không thấy Lương ---------------------------------------------------------
select t.runs('41 Chủ mở lại tháng 04 (có lý do)', $$insert into public.month_closes (month, action, reason) values ('2025-04-01', 'reopen', 'Thử (giả)')$$);
select t.as_user(:K);
select t.ok('42 Kế toán thấy dòng mở lại: không có số chi phí chung, lãi ròng trước Lương; không có ô Lương', (
  select count(*) = 1 and bool_and(j->>'general_expenses' is null and j->>'net_before_salary' is null and not (j::jsonb ? 'salary_total'))
    from public.hh86_lan_chot_thang() j where j->>'month' = '2025-04-01' and j->>'action' = 'reopen'));

-- H. Bán hàng, marketing, người chưa đăng nhập: không thấy gì ----------------------------------------------------------------
select t.as_user(:A);
select t.ok('43 Bán hàng không thấy giá vốn, chi phí phát sinh, loại chi phí, chi phí chung, lần chốt, nhật ký', (
  (select count(*) = 0 from public.product_costs) and (select count(*) = 0 from public.order_line_costs)
  and (select count(*) = 0 from public.order_expenses) and (select count(*) = 0 from public.expense_categories)
  and (select count(*) = 0 from public.monthly_expenses) and (select count(*) = 0 from public.month_closes)
  and (select count(*) = 0 from public.audit_log)));
select t.blocked_with('44 Bán hàng không xem được số liệu tháng', 'HH86_OWNER_ONLY', $$select public.hh86_so_lieu_thang('2025-04-01')$$);
select t.blocked_with('45 Bán hàng không xem được lần chốt tháng', 'HH86_FIELD_NOT_ALLOWED', $$select public.hh86_lan_chot_thang()$$);
select t.blocked_with('46 Bán hàng không xem được nhật ký', 'HH86_FIELD_NOT_ALLOWED', $$select * from public.hh86_nhat_ky()$$);
select t.as_user(:M);
select t.ok('47 Marketing không thấy giá vốn, chi phí phát sinh, loại chi phí, chi phí chung, lần chốt, nhật ký', (
  (select count(*) = 0 from public.product_costs) and (select count(*) = 0 from public.order_line_costs)
  and (select count(*) = 0 from public.order_expenses) and (select count(*) = 0 from public.expense_categories)
  and (select count(*) = 0 from public.monthly_expenses) and (select count(*) = 0 from public.month_closes)
  and (select count(*) = 0 from public.audit_log)));
select t.blocked_with('48 Marketing không xem được số liệu tháng', 'HH86_OWNER_ONLY', $$select public.hh86_so_lieu_thang('2025-04-01')$$);
select t.blocked_with('49 Marketing không xem được lần chốt tháng', 'HH86_FIELD_NOT_ALLOWED', $$select public.hh86_lan_chot_thang()$$);
select t.blocked_with('50 Marketing không xem được nhật ký', 'HH86_FIELD_NOT_ALLOWED', $$select * from public.hh86_nhat_ky()$$);
select t.as_user(null);
select t.blocked('51 Người chưa đăng nhập không gọi được số liệu tháng', $$select public.hh86_so_lieu_thang('2025-04-01')$$);
select t.blocked('52 Người chưa đăng nhập không gọi được lần chốt tháng', $$select public.hh86_lan_chot_thang()$$);
select t.blocked('53 Người chưa đăng nhập không gọi được nhật ký', $$select * from public.hh86_nhat_ky()$$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
