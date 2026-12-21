-- HH86 Food — Chiết khấu theo đơn (chủ chọn 2bA ngày 06/12/2026): bộ kiểm thử cột orders.discount_total.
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

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_rest', :A, '0900 000 101', 'active', 0),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T03', 'Nhà hàng Mẫu B1', 't_rest', :BB, '0900 000 103', 'active', 0);
insert into public.products (sku, name, base_unit) values ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg');


-- Đơn cho khách A1 (thu thêm 0%) và một khách có thu thêm 10% để thử khoản thu thêm tính trên tiền hàng sau chiết khấu.
select t.as_admin();
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a2', 'KH-T02', 'Khách lẻ Mẫu A2', 't_rest', :A, '0900 000 102', 'active', 1000);

-- 1. Tạo đơn có chiết khấu ---------------------------------------------------------------------------
select t.as_user(:A);
select t.runs('01 Bán hàng tạo đơn nháp có chiết khấu 50.000 cho khách mình',
  $$insert into public.orders (id, customer_id, status, delivery_on, discount_total) values
    ('20000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000a2', 'draft', current_date, 50000)$$);
select t.runs('02 Thêm 2 dòng (300.000 + 200.000) vào đơn nháp',
  $$insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
    ('20000000-0000-0000-0000-0000000000d1', 'T-CM-1', 3, 100000, 'group'),
    ('20000000-0000-0000-0000-0000000000d1', 'T-CM-1', 2, 100000, 'manual')$$);
select t.ok('03 Tiền hàng = 500.000 − 50.000 = 450.000; thu thêm 10% tính trên 450.000 = 45.000; tổng 495.000',
  (select goods_total = 450000 and surcharge_total = 45000 and grand_total = 495000 and discount_total = 50000
     from public.orders where id = '20000000-0000-0000-0000-0000000000d1'),
  (select goods_total || ' / ' || surcharge_total || ' / ' || grand_total from public.orders where id = '20000000-0000-0000-0000-0000000000d1'));
select t.runs('04 Bán hàng đổi chiết khấu đơn chưa giao thành 100.000',
  $$update public.orders set discount_total = 100000 where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.ok('05 Tiền tính lại: 400.000, thu thêm 40.000',
  (select goods_total = 400000 and surcharge_total = 40000 from public.orders where id = '20000000-0000-0000-0000-0000000000d1'));
select t.blocked_with('06 Chiết khấu âm: bị chặn', 'discount_total',
  $$update public.orders set discount_total = -1 where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.runs('07 Xác nhận đơn', $$update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.blocked_with('08 Đơn đã xác nhận: chiết khấu lớn hơn tiền hàng thì bị chặn', 'HH86_DISCOUNT_TOO_BIG',
  $$update public.orders set discount_total = 500001 where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.blocked_with('09 Đơn đã xác nhận: bỏ bớt dòng làm tiền hàng nhỏ hơn chiết khấu thì bị chặn', 'HH86_DISCOUNT_TOO_BIG',
  $$update public.orders set discount_total = 250000 where id = '20000000-0000-0000-0000-0000000000d1';
    update public.order_lines set removed_at = now() where order_id = '20000000-0000-0000-0000-0000000000d1' and qty_ordered = 3$$);
select t.ok('10 Lần bị chặn không để lại gì: chiết khấu vẫn 100.000, đủ 2 dòng',
  (select discount_total = 100000 and goods_total = 400000 from public.orders where id = '20000000-0000-0000-0000-0000000000d1')
  and (select count(*) = 2 from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000d1' and removed_at is null));

-- 2. Kế toán ---------------------------------------------------------------------------------------
select t.as_user(:K);
select t.blocked('11 Kế toán không đổi được chiết khấu',
  $$update public.orders set discount_total = 0 where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.blocked('12 Kế toán không tạo được đơn có chiết khấu',
  $$insert into public.orders (customer_id, status, discount_total) values ('10000000-0000-0000-0000-0000000000a2', 'draft', 1000)$$);
select t.blocked_with('13 Tạo thẳng đơn Đã xác nhận (chưa có dòng) có chiết khấu: bị chặn', 'HH86_DISCOUNT_TOO_BIG',
  $$select t.as_user('00000000-0000-0000-0000-00000000000a');
    insert into public.orders (customer_id, status, discount_total) values ('10000000-0000-0000-0000-0000000000a2', 'confirmed', 1000)$$);

-- 3. Giao đơn: khoản nợ theo tiền sau chiết khấu; đã giao thì khóa chiết khấu --------------------------
select t.as_user(:A);
select t.runs('14 Giao đơn', $$update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.ok('15 Khoản nợ: tiền hàng 400.000, thu thêm 40.000, tổng 440.000',
  (select goods_amount = 400000 and surcharge_amount = 40000 and total_amount = 440000
     from public.receivables where order_id = '20000000-0000-0000-0000-0000000000d1'),
  (select goods_amount || ' / ' || surcharge_amount from public.receivables where order_id = '20000000-0000-0000-0000-0000000000d1'));
select t.as_user(:O);
select t.blocked_with('16 Đơn đã giao: chủ cũng không đổi được chiết khấu (dùng điều chỉnh)', 'HH86_ORDER_LOCKED',
  $$update public.orders set discount_total = 0 where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.runs('17 Đơn đã giao vẫn sửa được ghi chú (như cũ)',
  $$update public.orders set note = 'ghi chú giả' where id = '20000000-0000-0000-0000-0000000000d1'$$);
select t.ok('18 Sau khi sửa ghi chú: tiền hàng vẫn 400.000',
  (select goods_total = 400000 and grand_total = 440000 from public.orders where id = '20000000-0000-0000-0000-0000000000d1'));

-- 4. Đơn không chiết khấu và đơn cũ: không đổi ---------------------------------------------------------
select t.runs('19 Đơn không chiết khấu (chủ)',
  $$insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-0000000000a1', 'draft', current_date);
    insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000d2', 'T-CM-1', 1.5, 100000, 'group');
    update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000d2'$$);
select t.ok('20 Đơn không chiết khấu: tiền hàng 150.000, chiết khấu 0',
  (select goods_total = 150000 and discount_total = 0 from public.orders where id = '20000000-0000-0000-0000-0000000000d2'));
-- Codex soát 7938869..8a80bd7 B02 (19/12/2026): đầu đơn nháp có chiết khấu được lưu trước, rồi lệnh thêm dòng hàng bị máy chủ nghi
-- trùng (HH86_NGHI_TRUNG) và bị hủy cả lệnh, người dùng chọn "Không ghi": còn lại đơn nháp chưa có dòng hàng, chiết khấu > 0,
-- tiền hàng 0. Đơn như vậy là đúng (app không liệt kê, không tính tiền), mục 21 không được coi là sai. Tái hiện đúng chuỗi đó:
-- đơn mới cùng khách A1, tiền hàng sau chiết khấu 160.000 − 10.000 = 150.000, trùng đơn d2 vừa tạo ở mục 19.
select t.as_user(:O);
select t.runs('21a Tạo đầu đơn nháp có chiết khấu 10.000, có mã lần ghi (chủ)',
  $$insert into public.orders (id, customer_id, status, delivery_on, discount_total, req_id) values
      ('20000000-0000-0000-0000-0000000000d3', '10000000-0000-0000-0000-0000000000a1', 'draft', current_date, 10000, gen_random_uuid())$$);
select t.blocked_with('21b Thêm dòng 1,6 kg × 100.000 (sau chiết khấu 150.000, trùng đơn d2): máy chủ báo nghi trùng, lệnh bị hủy', 'HH86_NGHI_TRUNG',
  $$insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000d3', 'T-CM-1', 1.6, 100000, 'group')$$);
select t.as_admin();
select t.ok('21c Chọn "Không ghi": đơn còn nháp, chưa có dòng hàng, chiết khấu 10.000, tiền hàng 0',
  (select o.status = 'draft' and o.discount_total = 10000 and o.goods_total = 0
          and not exists (select 1 from public.order_lines l where l.order_id = o.id)
     from public.orders o where o.id = '20000000-0000-0000-0000-0000000000d3'),
  (select o.status || ' / ' || o.discount_total || ' / ' || o.goods_total from public.orders o where o.id = '20000000-0000-0000-0000-0000000000d3'));

-- Mục 21 kiểm điều luôn phải đúng với mọi đơn có sẵn (cả khi cơ sở dữ liệu đã có dữ liệu thật hay giả):
--   - chiết khấu không âm;
--   - đơn có dòng hàng: tiền hàng = tổng dòng − chiết khấu (máy chủ tính lại mỗi lần sửa đơn);
--   - đơn chưa có dòng hàng: tiền hàng = − chiết khấu (đầu đơn đã được sửa sau khi tạo), hoặc đơn nháp có tiền hàng 0 (đầu đơn mới tạo,
--     như đơn d3 ở trên). Trước (19/12/2026 lần 1) chỉ có "tiền hàng = tổng dòng − chiết khấu", coi nhầm đơn nháp trống có chiết khấu là sai.
create function t.don_sai_chiet_khau() returns setof text language sql as $$
  select '#' || x.order_no || ' (' || x.status || ', chiết khấu ' || x.d || ', tiền hàng ' || x.g || ', tổng dòng ' || x.s || ')'
    from (select o.order_no, o.status, o.discount_total as d, o.goods_total as g,
                 (select count(*) from public.order_lines l where l.order_id = o.id) as n,
                 coalesce((select sum(l.line_amount) from public.order_lines l where l.order_id = o.id), 0) as s
            from public.orders o where o.id not in ('20000000-0000-0000-0000-0000000000d1')) x
   where x.d < 0
      or (x.n > 0 and x.g <> x.s - x.d)
      or (x.n = 0 and x.g <> - x.d and not (x.status = 'draft' and x.g = 0))
   order by 1
$$;
select t.ok('21 Mọi đơn khác (cả đơn có sẵn): chiết khấu không âm, tiền hàng = tổng dòng − chiết khấu (đơn nháp chưa có dòng: tiền hàng 0 cũng đúng)',
  not exists (select 1 from t.don_sai_chiet_khau()),
  (select string_agg(x, ', ') from t.don_sai_chiet_khau() x));
select t.ok('22 Sao lưu xuất được cột chiết khấu',
  (select bool_and(x ? 'discount_total') from jsonb_array_elements(((public.hh86_sao_luu_xuat() -> 'tables' ->> 'orders'))::jsonb) x));

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
