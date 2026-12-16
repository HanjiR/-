-- HH86 Food — Loại điều chỉnh "Sửa ghi sai" cho đơn đã giao (chủ duyệt 06/12/2026).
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
-- Bộ thử chạy trong MỘT giao dịch nên mọi bản ghi có cùng now(); dùng thật thì mỗi thao tác là một lần gọi riêng, có giờ riêng.
-- Từ 16/12/2026 máy chủ dựng lại các mức giá theo thứ tự có hiệu lực và chặn dòng có hai mức giá, nên ở đây đóng dấu giờ thật
-- (chỉ giờ, không đụng tiền), như bộ hồi quy ngẫu nhiên. Trước đó thứ tự trùng giờ tùy mã ngẫu nhiên, bước 05 lúc đạt lúc trượt.
create function t.gio_that() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.created_at := clock_timestamp(); end if;
  if new.approved_at is not null and (tg_op = 'INSERT' or old.approved_at is distinct from new.approved_at) then new.approved_at := clock_timestamp(); end if;
  return new;
end $$;
create trigger zz_gio_that before insert or update on public.order_adjustments for each row execute function t.gio_that();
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
-- Soát chéo 14/12/2026: người dùng bấm giao thì ngày giao luôn là hôm nay. Ca cần đơn giao ngày cũ thì giả lập
-- máy chủ ghi thay (như chuyển dữ liệu cũ): vẫn biết người giao, nhưng không đi qua app.
create function t.giao_ngay_cu(oid uuid) returns void language plpgsql as $$
declare r text := current_user;
begin
  execute 'reset role';
  update public.orders set status = 'delivered' where id = oid;
  if r <> current_user then execute format('set local role %I', r); end if;
end $$;
grant execute on function t.giao_ngay_cu(uuid) to authenticated;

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
insert into public.products (sku, name, base_unit) values ('T-CM-2', 'Chả mực loại 2 (giả, chưa có giá vốn)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-1', 200000, '2026-01-01');

-- Giá vốn đang dùng của dòng (đúng sản phẩm, chưa bỏ) duy nhất của một đơn.
create function t.lc(oid uuid) returns public.order_line_costs language sql as $$
  select c.* from public.order_line_costs c join public.order_lines l on l.id = c.order_line_id and c.sku = l.sku
   where l.order_id = oid and l.removed_at is null order by c.id desc limit 1 $$;
create function t.line(oid uuid) returns uuid language sql as $$
  select id from public.order_lines where order_id = oid and removed_at is null limit 1 $$;
grant execute on function t.line(uuid) to authenticated;
-- Tạo đơn một dòng (người đang đăng nhập), xác nhận đơn.
create function t.mk(oid uuid, cid uuid, sku text, qty numeric, price bigint) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, cid, 'draft', current_date);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, sku, qty, price, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
end $$;
grant execute on function t.mk(uuid, uuid, text, numeric, bigint) to authenticated;

\set A1 '''10000000-0000-0000-0000-0000000000a1'''
\set B1 '''10000000-0000-0000-0000-0000000000b1'''

insert into public.products (sku, name, base_unit) values ('T-CM-3', 'Chả mực loại 3 (giả)', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-CM-3', 150000, '2025-01-01'), ('T-CM-3', 170000, '2026-12-01');
select t.as_admin();
create temp table f0 as select private.month_figures('2025-03-01')::jsonb as f;
-- Đơn E1 (khách A1 của bán hàng A): 2 kg T-CM-1 × 280.000, giao ngày 15/03/2025. Đơn E2: chưa giao.
select t.as_user(:O);
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-000000000e01', :A1, 'draft', '2025-03-15'), ('20000000-0000-0000-0000-000000000e02', :A1, 'draft', '2025-03-16');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values
  ('20000000-0000-0000-0000-000000000e01', 'T-CM-1', 2, 280000, 'manual'), ('20000000-0000-0000-0000-000000000e02', 'T-CM-1', 1, 280000, 'manual');
update public.orders set status = 'confirmed' where id in ('20000000-0000-0000-0000-000000000e01', '20000000-0000-0000-0000-000000000e02');
select t.giao_ngay_cu('20000000-0000-0000-0000-000000000e01');
select t.as_admin();
create function t.due(oid uuid) returns numeric language sql as $$ select goods_due from public.receivable_balances where order_id = oid $$;
create function t.fig(k text) returns bigint language sql as $$
  select ((private.month_figures('2025-03-01')::jsonb ->> k)::bigint) - (select (f ->> k)::bigint from f0) $$;
\set E1 '''20000000-0000-0000-0000-000000000e01'''
create function t.l1() returns uuid language sql as $$ select id from public.order_lines where order_id = '20000000-0000-0000-0000-000000000e01' $$;
grant execute on function t.l1() to authenticated;

-- A. Loại mới ----------------------------------------------------------------------------------------------------
select t.ok('01 Bảng điều chỉnh có loại "Sửa ghi sai" (entry_fix)', (
  select pg_get_constraintdef(oid) like '%entry_fix%' from pg_constraint where conname = 'order_adjustments_kind_check'));

-- B. Chủ: ghi thiếu số lượng (2 kg → 3 kg) ------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('02 Chủ sửa số lượng 2 kg thành 3 kg (tăng, một dòng)', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values (t.l1(), 'entry_fix', 1, 'ghi thiếu 1 kg', 'approved')$q$);
select t.as_admin();
select t.ok('03 Được duyệt ngay; công nợ tiền hàng 840.000; cùng sản phẩm nên không ghi giá vốn riêng (dùng giá vốn của dòng)',
  t.due(:E1) = 840000
  and (select bool_and(status = 'approved' and goods_change = 280000) from public.order_adjustments where order_line_id = t.l1())
  and not exists (select 1 from public.order_line_costs where adjustment_id is not null and order_line_id = t.l1()));
select t.ok('04 Báo cáo tháng 03/2025: doanh thu +840.000, giá vốn +600.000 (3 kg × 200.000, gồm 1 kg thêm)',
  t.fig('revenue') = 840000 and t.fig('cost') = 600000);

-- C. Chủ: sai đơn giá (3 kg × 280.000 → 3 kg × 250.000) ------------------------------------------------------------
select t.as_user(:O);
select t.runs('05 Chủ sửa đơn giá: bỏ 3 kg × 280.000, thêm 3 kg × 250.000', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    (t.l1(), 'entry_fix', 'T-CM-1', 280000, -3, 'ghi sai giá', 'approved'),
    (t.l1(), 'entry_fix', 'T-CM-1', 250000, 3, 'ghi sai giá', 'approved')$q$);
select t.as_admin();
select t.ok('06 Công nợ tiền hàng 750.000; giá vốn không đổi (600.000)', t.due(:E1) = 750000 and t.fig('revenue') = 750000 and t.fig('cost') = 600000);

-- D. Kế toán: sai sản phẩm và sai số lượng (3 kg T-CM-1 → 2,5 kg T-CM-3 × 300.000) ---------------------------------
select t.as_user(:K);
select t.runs('07 Kế toán sửa sản phẩm và số lượng: bỏ 3 kg T-CM-1, thêm 2,5 kg T-CM-3', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    (t.l1(), 'entry_fix', 'T-CM-1', 250000, -3, 'ghi sai sản phẩm', 'approved'),
    (t.l1(), 'entry_fix', 'T-CM-3', 300000, 2.5, 'ghi sai sản phẩm', 'approved')$q$);
select t.as_admin();
select t.ok('08 Kế toán được duyệt ngay; công nợ tiền hàng 750.000', t.due(:E1) = 750000
  and (select bool_and(status = 'approved') from public.order_adjustments where order_line_id = t.l1()));
select t.ok('09 Máy chủ tự ghi giá vốn T-CM-3 theo ngày giao 15/03/2025 = 150.000 (không lấy giá hiện tại 170.000)', (
  select count(*) = 1 and min(c.unit_cost) = 150000 and min(c.source) = 'product' and min(c.sku) = 'T-CM-3'
    from public.order_line_costs c join public.order_adjustments a on a.id = c.adjustment_id where a.order_line_id = t.l1()));
select t.ok('10 Báo cáo tháng: giá vốn +375.000 (2,5 kg × 150.000), không còn giá vốn T-CM-1', t.fig('cost') = 375000 and t.fig('missing_cost_lines') = 0);
select t.ok('11 Số lượng còn lại trong đơn (cho Kho sau này): T-CM-1 = 0 kg, T-CM-3 = 2,5 kg',
  private.order_sku_qty(:E1, 'T-CM-1') = 0 and private.order_sku_qty(:E1, 'T-CM-3') = 2.5);
select t.ok('12 Dòng đơn gốc giữ nguyên (2 kg T-CM-1 × 280.000)', (
  select qty_ordered = 2 and sku = 'T-CM-1' and unit_price = 280000 from public.order_lines where order_id = :E1));
select t.ok('13 Ngày phát sinh, hạn trả của công nợ không đổi', (
  select arisen_on = '2025-03-15' and due_on = '2025-03-22' from public.receivables where order_id = :E1));

-- E. Tháng đã chốt vẫn sửa được ------------------------------------------------------------------------------------
select t.as_user(:O);
select t.runs('14 Chủ chốt tháng 03/2025', $$insert into public.month_closes (month, action) values ('2025-03-01', 'close')$$);

-- F. Bán hàng: chờ duyệt; thêm sản phẩm quên ghi -------------------------------------------------------------------
select t.as_user(:A);
select t.runs('15 Bán hàng (khách của mình) thêm sản phẩm quên ghi: 1 kg T-CM-2 × 100.000 (tháng đã chốt)', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values
    (t.l1(), 'entry_fix', 'T-CM-2', 100000, 1, 'quên ghi', 'approved')$q$);
select t.as_admin();
select t.ok('16 Của bán hàng thì chờ duyệt, công nợ chưa đổi', t.due(:E1) = 750000
  and (select status = 'pending' from public.order_adjustments where order_line_id = t.l1() and sku = 'T-CM-2'));
select t.as_user(:K);
select t.runs('17 Kế toán duyệt', $q$update public.order_adjustments set status = 'approved' where order_line_id = t.l1() and sku = 'T-CM-2'$q$);
select t.as_admin();
select t.ok('18 Sau duyệt: công nợ 850.000; T-CM-2 chưa có giá vốn nên báo cáo báo thiếu 1 dòng giá vốn', t.due(:E1) = 850000
  and t.fig('missing_cost_lines') = 1
  and not exists (select 1 from public.order_line_costs c join public.order_adjustments a on a.id = c.adjustment_id where a.sku = 'T-CM-2'));
select t.ok('19 Tháng đã chốt: số đã chốt giữ nguyên, số hiện tại khác (app hiện "Đã thay đổi sau khi chốt")', (
  select c.revenue = (select (f ->> 'revenue')::bigint from f0) + 750000
     and (private.month_figures('2025-03-01')::jsonb ->> 'revenue')::bigint <> c.revenue
    from public.month_closes c where c.month = '2025-03-01' and c.action = 'close'));

-- G. Chặn ----------------------------------------------------------------------------------------------------------
select t.as_user(:O);
select t.blocked_with('20 Không bỏ nhiều hơn số đang có (bỏ 3 kg T-CM-3 khi chỉ còn 2,5 kg)', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l1(), 'entry_fix', 'T-CM-3', 300000, -3, 'x', 'approved')$q$);
select t.blocked_with('21 Số lượng bằng 0 bị chặn', 'HH86_ADJUST_QTY_ZERO', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values (t.l1(), 'entry_fix', 0, 'x', 'approved')$q$);
select t.blocked('22 Lý do bắt buộc', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values (t.l1(), 'entry_fix', 1, '  ', 'approved')$q$);
select t.blocked_with('23 Đơn chưa giao không dùng điều chỉnh (sửa thẳng trên đơn)', 'HH86_ADJUST_ONLY_DELIVERED', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status)
  select id, 'entry_fix', 1, 'x', 'approved' from public.order_lines where order_id = '20000000-0000-0000-0000-000000000e02'$q$);
select t.blocked_with('24 Chủ không tự ghi được giá vốn gắn với dòng điều chỉnh (chỉ máy chủ ghi)', 'HH86_FIELD_NOT_ALLOWED', $q$
  insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind, note, adjustment_id)
  select t.l1(), 'T-CM-3', 1, 'owner', 'adjustment', 'x', id from public.order_adjustments where sku = 'T-CM-3' limit 1$q$);
select t.as_user(:A);
select t.runs('25 Bán hàng gửi bỏ 2 kg T-CM-3 (chờ duyệt)', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason) values (t.l1(), 'entry_fix', 'T-CM-3', 300000, -2, 'ghi dư')$q$);
select t.as_user(:O);
-- Soát chéo 14/12/2026: số đang chờ duyệt cũng tính vào trần, nên chủ bỏ thêm 1 kg lúc 2 kg đang chờ (còn 2,5 kg) bị chặn.
select t.blocked_with('26 Trong lúc 2 kg đang chờ, chủ bỏ thêm 1 kg (còn 2,5 kg): bị chặn', 'HH86_ADJUST_TOO_MUCH', $q$
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l1(), 'entry_fix', 'T-CM-3', 300000, -1, 'ghi dư', 'approved')$q$);
select t.runs('27 Duyệt yêu cầu bỏ 2 kg (còn 2,5 kg): được; kiểm lại lúc duyệt có ca riêng trong soat_cheo_kiem_thu', $q$
  update public.order_adjustments set status = 'approved' where order_line_id = t.l1() and status = 'pending'$q$);
select t.as_user(:BB);
select t.blocked('28 Bán hàng B không sửa được đơn của khách bán hàng A', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason) values (t.l1(), 'entry_fix', 1, 'x')$q$);
select t.as_user(:M);
select t.blocked('29 Marketing không sửa được', $q$
  insert into public.order_adjustments (order_line_id, kind, qty_change, reason) values (t.l1(), 'entry_fix', 1, 'x')$q$);
select t.as_user(:K);
select t.ok('30 Kế toán xem được giá vốn, kể cả giá vốn máy chủ tự ghi cho dòng sửa (từ 14/12/2026)', (select count(*) > 0 from public.order_line_costs where adjustment_id is not null));
select t.as_user(:A);
select t.ok('31 Bán hàng không thấy giá vốn', (select count(*) = 0 from public.order_line_costs));
select t.ok('32 Bán hàng vẫn thấy các dòng điều chỉnh của đơn khách mình (để xem số đã sửa)', (
  select count(*) >= 7 from public.order_adjustments where order_line_id = t.l1()));

-- H. Nhật ký, sao lưu, dữ liệu cũ ---------------------------------------------------------------------------------
select t.as_admin();
select t.ok('33 Mỗi lần sửa có nhật ký thay đổi', (
  select bool_and(exists (select 1 from public.audit_log g where g.row_key = a.id::text)) from public.order_adjustments a where a.order_line_id = t.l1()));
select t.ok('34 Sao lưu 31 bảng (từ Bước 3b), có cột giá vốn của dòng điều chỉnh', (
  select count(*) = 31 from json_object_keys((public.hh86_sao_luu_xuat() -> 'tables')::json))
  and (select bool_and(x ? 'adjustment_id') from jsonb_array_elements(((public.hh86_sao_luu_xuat() -> 'tables' ->> 'order_line_costs'))::jsonb) x));
select t.ok('35 Dữ liệu cũ không đổi: không dòng giá vốn nào được ghi bù về sau cho điều chỉnh có từ trước (giá vốn ghi cùng lúc với điều chỉnh)', not exists (
  select 1 from public.order_line_costs c join public.order_adjustments a on a.id = c.adjustment_id where c.created_at > a.created_at + interval '1 minute'));
-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
