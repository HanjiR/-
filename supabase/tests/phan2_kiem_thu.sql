-- HH86 Food — Phần 2: bộ kiểm thử sửa, hủy đơn chưa giao; bỏ sản phẩm khỏi đơn; điều chỉnh đơn đã giao (hạn 30 ngày).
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
-- Bộ thử này mô phỏng các thao tác ở NHỮNG LÚC KHÁC NHAU (giao thiếu, đổi giá, rồi mới duyệt trả hàng) nhưng chạy trong một giao dịch,
-- nên mọi bản ghi cùng now(). Dùng thật thì mỗi thao tác là một lần gọi riêng, có giờ riêng: đóng dấu giờ thật (chỉ giờ, không đụng tiền).
-- (16/12/2026, Codex dcef83a mục 3: bản ghi cùng giờ nay xếp theo thứ tự nghiệp vụ cố định, không theo mã ngẫu nhiên như trước.)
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

insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_restaurant', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-0000000000a1', 'KH-T01', 'Nhà hàng Mẫu A1', 't_restaurant', :A, '0900 000 101', 'active', 0),
  ('10000000-0000-0000-0000-0000000000b1', 'KH-T03', 'Nhà hàng Mẫu B1', 't_restaurant', :BB, '0900 000 103', 'active', 0);
insert into public.products (sku, name, base_unit) values
  ('T-CM-1', 'Chả mực loại 1 (giả)', 'kg'), ('T-CC-1', 'Chả cá loại 1 (giả)', 'kg'), ('T-NEM-1', 'Nem mẫu (giả)', 'kg');

-- 1. Bán hàng A sửa đơn chưa giao của mình -----------------------------------------------------
select t.as_user(:A);
insert into public.orders (id, customer_id, status, delivery_on) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a1', 'confirmed', current_date + 2);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('30000000-0000-0000-0000-000000000011', '20000000-0000-0000-0000-000000000001', 'T-CM-1', 2, 300000, 'group'),
  ('30000000-0000-0000-0000-000000000012', '20000000-0000-0000-0000-000000000001', 'T-CC-1', 1, 200000, 'group');
select t.ok('01 Đơn mới: tiền hàng tự tính 800.000',
  (select goods_total = 800000 from public.orders where id = '20000000-0000-0000-0000-000000000001'),
  (select goods_total::text from public.orders where id = '20000000-0000-0000-0000-000000000001'));
select t.runs('02 Bán hàng A sửa số lượng chả mực thành 3 kg',
  $$update public.order_lines set qty_ordered = 3 where id = '30000000-0000-0000-0000-000000000011'$$);
select t.runs('03 Bán hàng A sửa giá chả cá thành 210.000',
  $$update public.order_lines set unit_price = 210000, price_source = 'manual' where id = '30000000-0000-0000-0000-000000000012'$$);
select t.runs('04 Bán hàng A đổi ngày giao',
  $$update public.orders set delivery_on = current_date + 3 where id = '20000000-0000-0000-0000-000000000001'$$);
select t.runs('05 Bán hàng A thêm sản phẩm nem 1 kg × 150.000',
  $$insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source)
    values ('30000000-0000-0000-0000-000000000013', '20000000-0000-0000-0000-000000000001', 'T-NEM-1', 1, 150000, 'group')$$);
select t.ok('06 Tiền hàng tự tính lại: 900.000 + 210.000 + 150.000 = 1.260.000',
  (select goods_total = 1260000 from public.orders where id = '20000000-0000-0000-0000-000000000001'),
  (select goods_total::text from public.orders where id = '20000000-0000-0000-0000-000000000001'));

-- 2. Bỏ sản phẩm khỏi đơn: đánh dấu "đã bỏ", không xóa ------------------------------------------
select t.runs('07 Bán hàng A bỏ chả cá khỏi đơn',
  $$update public.order_lines set removed_at = now() where id = '30000000-0000-0000-0000-000000000012'$$);
select t.ok('08 Dòng chả cá vẫn còn, ghi rõ người bỏ là A, thành tiền 0, số lượng và giá giữ nguyên để xem lại',
  (select removed_by = '00000000-0000-0000-0000-00000000000c' and line_amount = 0 and qty_ordered = 1 and unit_price = 210000
     from public.order_lines where id = '30000000-0000-0000-0000-000000000012'));
select t.ok('09 Tiền hàng không tính dòng đã bỏ: 1.050.000',
  (select goods_total = 1050000 from public.orders where id = '20000000-0000-0000-0000-000000000001'),
  (select goods_total::text from public.orders where id = '20000000-0000-0000-0000-000000000001'));
select t.blocked_with('10 Không sửa được dòng đã bỏ', 'HH86_LINE_REMOVED',
  $$update public.order_lines set qty_ordered = 5 where id = '30000000-0000-0000-0000-000000000012'$$);
select t.blocked_with('11 Không mở lại được dòng đã bỏ (muốn có lại thì thêm dòng mới)', 'HH86_LINE_REMOVED',
  $$update public.order_lines set removed_at = null where id = '30000000-0000-0000-0000-000000000012'$$);
select t.blocked('12 Bán hàng A không xóa được dòng đơn',
  $$delete from public.order_lines where id = '30000000-0000-0000-0000-000000000012'$$);
select t.runs('13 Thêm dòng mới ghi giờ bỏ sẵn: máy chủ bỏ qua, dòng vẫn đang dùng',
  $$insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source, removed_at)
    values ('30000000-0000-0000-0000-000000000014', '20000000-0000-0000-0000-000000000001', 'T-CC-1', 1, 100000, 'manual', now())$$);
select t.ok('13b Dòng mới không bị đánh dấu bỏ, tiền hàng 1.150.000',
  (select l.removed_at is null and o.goods_total = 1150000 from public.order_lines l join public.orders o on o.id = l.order_id
    where l.id = '30000000-0000-0000-0000-000000000014'));

-- 3. Bán hàng B, kế toán, marketing không sửa được đơn của A -------------------------------------
select t.as_user(:BB);
select t.ok('14 Bán hàng B không thấy đơn của A', (select count(*) = 0 from public.orders));
select t.blocked('15 Bán hàng B không sửa được dòng đơn của A',
  $$update public.order_lines set qty_ordered = 9 where id = '30000000-0000-0000-0000-000000000011'$$);
select t.blocked('16 Bán hàng B không bỏ được dòng đơn của A',
  $$update public.order_lines set removed_at = now() where id = '30000000-0000-0000-0000-000000000013'$$);
select t.blocked('17 Bán hàng B không hủy được đơn của A',
  $$update public.orders set cancel_requested_at = now(), cancel_reason = 'thử (giả)' where id = '20000000-0000-0000-0000-000000000001'$$);
select t.as_user(:K);
select t.blocked('18 Kế toán không sửa được số lượng trong đơn',
  $$update public.order_lines set qty_ordered = 9 where id = '30000000-0000-0000-0000-000000000011'$$);
select t.blocked('19 Kế toán không bỏ được sản phẩm khỏi đơn',
  $$update public.order_lines set removed_at = now() where id = '30000000-0000-0000-0000-000000000013'$$);
select t.as_user(:M);
select t.ok('20 Marketing không thấy đơn nào', (select count(*) = 0 from public.orders));
select t.as_user(:O);
select t.ok('21 Tiền hàng vẫn 1.150.000 sau các lần bị chặn',
  (select goods_total = 1150000 from public.orders where id = '20000000-0000-0000-0000-000000000001'));

-- 4. Hủy đơn: phải có lý do; bán hàng chỉ xin hủy, chủ duyệt ---------------------------------------
select t.as_user(:A);
select t.blocked_with('22 Bán hàng A xin hủy mà không ghi lý do: bị chặn', 'HH86_CANCEL_REASON_REQUIRED',
  $$update public.orders set cancel_requested_at = now() where id = '20000000-0000-0000-0000-000000000001'$$);
select t.blocked_with('23 Lý do chỉ có khoảng trắng: bị chặn', 'HH86_CANCEL_REASON_REQUIRED',
  $$update public.orders set cancel_requested_at = now(), cancel_reason = '   ' where id = '20000000-0000-0000-0000-000000000001'$$);
select t.blocked_with('24 Bán hàng A tự hủy đơn đã xác nhận: bị chặn, phải xin chủ', 'HH86_CANCEL_NEEDS_APPROVAL',
  $$update public.orders set status = 'cancelled', cancel_reason = 'Khách đổi ý (giả)' where id = '20000000-0000-0000-0000-000000000001'$$);
select t.runs('25 Bán hàng A xin hủy kèm lý do',
  $$update public.orders set cancel_requested_at = now(), cancel_reason = 'Khách đổi ý (giả)' where id = '20000000-0000-0000-0000-000000000001'$$);
select t.ok('26 Yêu cầu hủy ghi đúng người xin là A; đơn vẫn chờ (chưa hủy)',
  (select cancel_requested_by = '00000000-0000-0000-0000-00000000000c' and status = 'confirmed' and cancel_reason = 'Khách đổi ý (giả)'
     from public.orders where id = '20000000-0000-0000-0000-000000000001'));
select t.as_user(:O);
select t.runs('27 Chủ duyệt hủy',
  $$update public.orders set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000001'$$);
select t.ok('28 Đơn đã hủy vẫn còn, giữ lý do', (select status = 'cancelled' and cancel_reason = 'Khách đổi ý (giả)'
  from public.orders where id = '20000000-0000-0000-0000-000000000001'));
select t.as_user(:A);
select t.blocked_with('29 Đơn đã hủy: không sửa được dòng', 'HH86_ORDER_LOCKED',
  $$update public.order_lines set qty_ordered = 1 where id = '30000000-0000-0000-0000-000000000011'$$);
select t.blocked('30 Đơn đã hủy: không thêm được dòng',
  $$insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source)
    values ('20000000-0000-0000-0000-000000000001', 'T-CM-1', 1, 1, 'manual')$$);
-- Đơn nháp: bán hàng hủy được ngay, nhưng vẫn phải có lý do.
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000a1', 'draft');
select t.blocked_with('31 Hủy đơn nháp không lý do: bị chặn', 'HH86_CANCEL_REASON_REQUIRED',
  $$update public.orders set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000002'$$);
select t.runs('32 Bán hàng A hủy đơn nháp của mình kèm lý do',
  $$update public.orders set status = 'cancelled', cancel_reason = 'Ghi nhầm (giả)' where id = '20000000-0000-0000-0000-000000000002'$$);
-- Chủ từ chối yêu cầu hủy.
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000a1', 'confirmed');
insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source)
  values ('20000000-0000-0000-0000-000000000003', 'T-CM-1', 1, 300000, 'group');
update public.orders set cancel_requested_at = now(), cancel_reason = 'Thử từ chối (giả)' where id = '20000000-0000-0000-0000-000000000003';
select t.as_user(:O);
select t.runs('33 Chủ từ chối yêu cầu hủy (đơn quay lại bình thường)',
  $$update public.orders set cancel_requested_at = null where id = '20000000-0000-0000-0000-000000000003'$$);
select t.ok('34 Đơn được từ chối hủy vẫn là đã xác nhận',
  (select status = 'confirmed' and cancel_requested_at is null from public.orders where id = '20000000-0000-0000-0000-000000000003'));
select t.as_user(:K);
select t.blocked('35 Kế toán không hủy được đơn',
  $$update public.orders set status = 'cancelled', cancel_reason = 'thử (giả)' where id = '20000000-0000-0000-0000-000000000003'$$);

-- 5. Giao đơn có dòng đã bỏ ------------------------------------------------------------------------
select t.as_user(:A);
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-0000000000a1', 'confirmed');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('30000000-0000-0000-0000-000000000041', '20000000-0000-0000-0000-000000000004', 'T-CM-1', 2, 300000, 'group'),
  ('30000000-0000-0000-0000-000000000042', '20000000-0000-0000-0000-000000000004', 'T-CC-1', 1, 200000, 'group');
update public.order_lines set removed_at = now() where id = '30000000-0000-0000-0000-000000000042';
select t.runs('36 Giao đơn (còn 1 dòng, 1 dòng đã bỏ)',
  $$update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000004'$$);
select t.ok('37 Dòng đã bỏ không tính là đã giao; dòng còn lại giao đủ 2 kg',
  (select bool_and(case when removed_at is null then delivery_status = 'delivered' and qty_delivered = 2
                        else delivery_status = 'pending' and qty_delivered = 0 end)
     from public.order_lines where order_id = '20000000-0000-0000-0000-000000000004'));
select t.ok('38 Công nợ phát sinh 600.000 (không tính dòng đã bỏ)',
  (select goods_amount = 600000 from public.receivables where order_id = '20000000-0000-0000-0000-000000000004'),
  (select goods_amount::text from public.receivables where order_id = '20000000-0000-0000-0000-000000000004'));
insert into public.orders (id, customer_id, status) values ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-0000000000a1', 'confirmed');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('30000000-0000-0000-0000-000000000051', '20000000-0000-0000-0000-000000000005', 'T-CM-1', 1, 300000, 'group');
update public.order_lines set removed_at = now() where id = '30000000-0000-0000-0000-000000000051';
select t.blocked_with('39 Giao đơn mà mọi dòng đều đã bỏ: bị chặn', 'HH86_EMPTY_ORDER',
  $$update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-000000000005'$$);
select t.blocked_with('40 Đơn đã giao: không bỏ được dòng', 'HH86_ORDER_LOCKED',
  $$update public.order_lines set removed_at = now() where id = '30000000-0000-0000-0000-000000000041'$$);

-- 6. Điều chỉnh đơn đã giao trong 30 ngày -----------------------------------------------------------
select t.runs('41 Bán hàng A ghi trả hàng 1 kg (gửi kèm "đã duyệt")',
  $$insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status)
    values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000041', 'return', -1, 'Khách trả 1 kg (giả)', 'approved')$$);
select t.ok('42 Điều chỉnh của bán hàng luôn chờ duyệt, tự tính -300.000',
  (select status = 'pending' and goods_change = -300000 from public.order_adjustments where id = '40000000-0000-0000-0000-000000000001'));
select t.blocked('43 Bán hàng A không tự duyệt được',
  $$update public.order_adjustments set status = 'approved' where id = '40000000-0000-0000-0000-000000000001'$$);
select t.blocked_with('44 Không ghi điều chỉnh vào dòng đã bỏ', 'HH86_LINE_REMOVED',
  $$insert into public.order_adjustments (order_line_id, kind, qty_change, reason)
    values ('30000000-0000-0000-0000-000000000042', 'return', -1, 'thử (giả)')$$);
select t.as_user(:BB);
select t.blocked('45 Bán hàng B không ghi được điều chỉnh vào đơn của A',
  $$insert into public.order_adjustments (order_line_id, kind, qty_change, reason)
    values ('30000000-0000-0000-0000-000000000041', 'short', -1, 'thử (giả)')$$);
select t.as_user(:K);
select t.runs('46 Kế toán duyệt trả hàng trong hạn 30 ngày',
  $$update public.order_adjustments set status = 'approved' where id = '40000000-0000-0000-0000-000000000001'$$);
select t.ok('47 Công nợ đơn còn 300.000 sau khi duyệt',
  (select total_outstanding = 300000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000004'),
  (select total_outstanding::text from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000004'));
select t.blocked('48 Điều chỉnh đã duyệt: không sửa lại được',
  $$update public.order_adjustments set status = 'rejected' where id = '40000000-0000-0000-0000-000000000001'$$);

-- 7. Quá 30 ngày: trả hàng, giao nhầm chỉ chủ duyệt ----------------------------------------------------
-- Dựng đơn giao cách đây 40 ngày và đơn giao đúng 30 ngày trước (chỉ quản trị làm được, để thử).
select t.as_admin();
insert into public.orders (id, customer_id, status) values
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-0000000000a1', 'confirmed'),
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-0000000000a1', 'confirmed');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values
  ('30000000-0000-0000-0000-000000000061', '20000000-0000-0000-0000-000000000006', 'T-CM-1', 5, 300000, 'group'),
  ('30000000-0000-0000-0000-000000000071', '20000000-0000-0000-0000-000000000007', 'T-CM-1', 5, 300000, 'group');
update public.orders set status = 'delivered'
 where id in ('20000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000007');
alter table public.orders disable trigger c_guard;
update public.orders set delivered_at = now() - interval '40 days' where id = '20000000-0000-0000-0000-000000000006';
update public.orders set delivered_at = now() - interval '30 days' where id = '20000000-0000-0000-0000-000000000007';
-- Từ 11/12/2026 hạn trả hàng nằm trong Cài đặt (settings.return_days, mặc định 14). Bộ thử này giữ các ca 30 ngày nên đặt hạn = 30.
update public.settings set return_days = 30 where id = 1;
alter table public.orders enable trigger c_guard;

select t.as_user(:K);
select t.runs('49 Kế toán ghi trả hàng quá 30 ngày (gửi kèm "đã duyệt")',
  $$insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status)
    values ('40000000-0000-0000-0000-000000000061', '30000000-0000-0000-0000-000000000061', 'return', -1, 'Trả muộn (giả)', 'approved')$$);
select t.ok('50 Trả hàng quá hạn do kế toán ghi: vẫn lưu, nhưng chờ chủ duyệt',
  (select status = 'pending' and approved_by is null from public.order_adjustments where id = '40000000-0000-0000-0000-000000000061'));
select t.blocked_with('51 Kế toán duyệt trả hàng quá hạn: bị chặn, chỉ chủ duyệt', 'HH86_LATE_RETURN_OWNER_ONLY',
  $$update public.order_adjustments set status = 'approved' where id = '40000000-0000-0000-0000-000000000061'$$);
select t.runs('52 Kế toán ghi giao nhầm quá hạn',
  $$insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status)
    values ('40000000-0000-0000-0000-000000000062', '30000000-0000-0000-0000-000000000061', 'wrong_item', 'T-CC-1', 200000, 1, 'Giao nhầm (giả)', 'approved')$$);
select t.ok('53 Giao nhầm quá hạn: chờ chủ duyệt',
  (select status = 'pending' from public.order_adjustments where id = '40000000-0000-0000-0000-000000000062'));
select t.runs('54 Kế toán vẫn từ chối được trả hàng quá hạn',
  $$update public.order_adjustments set status = 'rejected' where id = '40000000-0000-0000-0000-000000000062'$$);
select t.runs('55 Giao thiếu quá 30 ngày: không có hạn, kế toán ghi và duyệt ngay',
  $$insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status)
    values ('40000000-0000-0000-0000-000000000063', '30000000-0000-0000-0000-000000000061', 'short', -1, 'Giao thiếu (giả)', 'approved')$$);
select t.ok('55b Giao thiếu quá hạn: đã duyệt', (select status = 'approved' from public.order_adjustments where id = '40000000-0000-0000-0000-000000000063'));
select t.runs('56 Đổi giá quá 30 ngày: không có hạn, kế toán ghi và duyệt ngay',
  $$insert into public.order_adjustments (id, order_line_id, kind, goods_change, reason, status)
    values ('40000000-0000-0000-0000-000000000064', '30000000-0000-0000-0000-000000000061', 'price_change', -50000, 'Giảm giá (giả)', 'approved')$$);
select t.ok('56b Đổi giá quá hạn: đã duyệt', (select status = 'approved' from public.order_adjustments where id = '40000000-0000-0000-0000-000000000064'));
select t.runs('57 Đúng 30 ngày: vẫn trong hạn, kế toán duyệt trả hàng được',
  $$insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status)
    values ('40000000-0000-0000-0000-000000000071', '30000000-0000-0000-0000-000000000071', 'return', -1, 'Trả đúng hạn (giả)', 'approved')$$);
select t.ok('57b Trả hàng đúng 30 ngày: đã duyệt', (select status = 'approved' from public.order_adjustments where id = '40000000-0000-0000-0000-000000000071'));
select t.as_user(:A);
select t.runs('58 Bán hàng A ghi trả hàng quá hạn: chờ duyệt',
  $$insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason)
    values ('40000000-0000-0000-0000-000000000065', '30000000-0000-0000-0000-000000000061', 'return', -1, 'Trả muộn 2 (giả)')$$);
select t.as_user(:O);
select t.runs('59 Chủ duyệt trả hàng quá hạn',
  $$update public.order_adjustments set status = 'approved' where id = '40000000-0000-0000-0000-000000000061'$$);
select t.ok('60 Ghi rõ người duyệt là chủ',
  (select status = 'approved' and approved_by = '00000000-0000-0000-0000-00000000000a' from public.order_adjustments where id = '40000000-0000-0000-0000-000000000061'));
select t.runs('61 Chủ ghi trả hàng quá hạn và duyệt luôn',
  $$insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status)
    values ('40000000-0000-0000-0000-000000000066', '30000000-0000-0000-0000-000000000061', 'return', -1, 'Chủ duyệt muộn (giả)', 'approved')$$);
select t.ok('61b Trả hàng quá hạn do chủ ghi: đã duyệt', (select status = 'approved' from public.order_adjustments where id = '40000000-0000-0000-0000-000000000066'));
-- Từ 15/12/2026 trả hàng tính theo giá hiệu lực: giảm giá 50.000 chia đều cho 4 kg còn lại, mỗi kg trả bớt 287.500.
select t.ok('62 Công nợ đơn quá hạn = 1.500.000 - 300.000 (giao thiếu) - 50.000 (đổi giá) - 575.000 (2 lần trả đã duyệt, theo giá hiệu lực) = 575.000',
  (select total_outstanding = 575000 from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000006'),
  (select total_outstanding::text from public.receivable_balances where order_id = '20000000-0000-0000-0000-000000000006'));

-- 8. Không xóa, có nhật ký ---------------------------------------------------------------------------
select t.as_admin();
select t.blocked('63 Không xóa được đơn', $$delete from public.orders where id = '20000000-0000-0000-0000-000000000001'$$);
select t.blocked('64 Không xóa được dòng đơn', $$delete from public.order_lines where id = '30000000-0000-0000-0000-000000000012'$$);
select t.blocked('65 Không xóa được điều chỉnh', $$delete from public.order_adjustments$$);
select t.ok('66 Việc bỏ sản phẩm có trong nhật ký thay đổi',
  (select count(*) >= 1 from public.audit_log where table_name = 'order_lines' and row_key = '30000000-0000-0000-0000-000000000012'
     and action = 'update' and new_data ->> 'removed_at' is not null));
select t.ok('67 Yêu cầu hủy và lý do có trong nhật ký thay đổi',
  (select count(*) >= 1 from public.audit_log where table_name = 'orders' and row_key = '20000000-0000-0000-0000-000000000001'
     and new_data ->> 'cancel_reason' = 'Khách đổi ý (giả)'));
select t.as_user(null);
select t.blocked('68 Chưa đăng nhập không đọc được đơn', $$select * from public.orders$$);

-- Kết quả -----------------------------------------------------------------------------------
select t.as_admin();
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
