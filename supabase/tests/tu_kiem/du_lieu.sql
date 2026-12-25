-- Dữ liệu giả cho bài thử tự kiểm. Mọi thứ ghi qua máy chủ với vai chủ, như app, để có đủ mọi loại dòng tiền.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.products (sku, name, base_unit) values ('T-1', 'Chả mực giả', 'kg'), ('T-2', 'Mực khô giả', 'kg');
insert into public.product_costs (sku, cost, effective_from) values ('T-1', 50001, '2026-01-01'), ('T-2', 70000, '2026-01-01');
insert into public.customers (id, code, name, group_code, owner_id, status, surcharge_bp) values
  ('c0000000-0000-0000-0000-000000000001', 'K1', 'Khách giả 1', 't_rest', '00000000-0000-0000-0000-00000000000a', 'active', 450),
  ('c0000000-0000-0000-0000-000000000002', 'K2', 'Khách giả 2', 't_rest', '00000000-0000-0000-0000-00000000000a', 'active', 0);

create schema t;
grant usage on schema t to authenticated;
create function t.k(n int) returns uuid language sql immutable as $$ select ('c0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.o(n int) returns uuid language sql immutable as $$ select ('d0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.l(n int) returns uuid language sql immutable as $$ select ('e0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.x(n int) returns uuid language sql immutable as $$ select ('f0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;

-- Nợ đầu kỳ: một khoản đang trả dở, một khoản ghi nhầm đã bỏ.
select public.hh86_ghi_no_dau_ky(t.x(1), t.k(1), 500003, '2026-11-01', '2026-11-10', 'zalo', 'Tin nhắn giả', null);
select public.hh86_ghi_no_dau_ky(t.x(2), t.k(1), 77000, '2026-11-02', '2026-11-10', 'bank', 'Sao kê giả', null);
select public.hh86_bo_no_dau_ky((select id from public.receivables where req_id = t.x(2)), 'Ghi nhầm (giả)');

-- Đơn 1: hai dòng, có chiết khấu và thu thêm; trả hàng hai lần, khách chịu một phần hàng hỏng, bỏ một dòng khách chịu; ghi thêm; đổi giá.
insert into public.orders (id, customer_id, discount_total, delivery_on) values (t.o(1), t.k(1), 10001, private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(1), t.o(1), 'T-1', 3.333, 100001, 'manual'), (t.l(2), t.o(1), 'T-2', 2, 150000, 'manual');
update public.orders set status = 'delivered' where id = t.o(1);
select public.hh86_ghi_tra_hang(t.x(10), t.l(1), 1.111, 'Lý do giả', 'other', 'approved', null);
select public.hh86_ghi_tra_hang(t.x(11), t.l(1), 0.5, 'Lý do giả', 'defective', 'approved', '{"payer_case":"shop_billed","amount":30000,"method":"cash"}');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(12), t.o(1), t.l(1), t.x(10), 0.7, 'discard', 'customer');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(13), t.o(1), t.l(1), t.x(10), 0.3, 'discard', 'customer');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(13);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition) values (t.x(14), t.o(1), t.l(1), t.x(11), 0.5, 'resell');
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.x(15), t.l(2), 'entry_fix', 'T-2', 150000, 0.5, 'Ghi thêm (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values (t.l(2), 'price_change', -20000, 'Đổi giá (giả)', 'approved');
insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values (t.l(2), 'short', -0.7, 'Thiếu (giả)', 'approved');
insert into public.payments (id, customer_id, amount, method, status, order_id) values (t.x(20), t.k(1), 700007, 'cash', 'confirmed', t.o(1));

-- Đơn 2: giao, đưa về chưa giao (hàng hỏng khách chịu ghi thẳng), sửa cả số lượng, giá, tỉ lệ thu thêm rồi giao lại.
insert into public.orders (id, customer_id) values (t.o(2), t.k(1));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(3), t.o(2), 'T-1', 5, 90000, 'manual');
update public.orders set status = 'delivered' where id = t.o(2);
select public.hh86_ghi_huy_giao(t.x(30), t.o(2), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, reversal_id, qty, condition, payer) values (t.x(31), t.o(2), t.l(3), t.x(30), 4, 'discard', 'customer');
update public.order_lines set qty_ordered = 3, unit_price = 95000 where id = t.l(3);
update public.orders set surcharge_bp = 1000 where id = t.o(2);
update public.orders set status = 'delivered' where id = t.o(2);

-- Đơn 3: trả hai lần khách đều chịu, rồi hủy cả đơn: phần khách chịu thành khoản riêng; bỏ một khoản riêng sau khi hủy.
insert into public.orders (id, customer_id) values (t.o(3), t.k(1));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(4), t.o(3), 'T-2', 4, 120003, 'manual');
update public.orders set status = 'delivered' where id = t.o(3);
select public.hh86_ghi_tra_hang(t.x(40), t.l(4), 1, 'Lý do giả', 'other', 'approved', null);
select public.hh86_ghi_tra_hang(t.x(41), t.l(4), 1.5, 'Lý do giả', 'other', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(42), t.o(3), t.l(4), t.x(40), 0.333, 'discard', 'customer');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(43), t.o(3), t.l(4), t.x(41), 1.25, 'discard', 'customer');
select public.hh86_ghi_huy_giao(t.x(44), t.o(3), 'cancel_order', 'Hủy (giả)', 'other', 'failed_delivery', 'approved', '{"payer_case":"shop_billed","amount":45000,"method":"transfer"}');
update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = t.x(42);

-- Đơn 4: hủy vì giao không thành, chưa từng giao; hàng về ghi thẳng.
insert into public.orders (id, customer_id) values (t.o(4), t.k(2));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(5), t.o(4), 'T-1', 2, 100000, 'manual');
update public.orders set status = 'confirmed' where id = t.o(4);
update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'failed_delivery' where id = t.o(4);
insert into public.returned_goods (id, order_id, order_line_id, qty, condition, payer) values (t.x(50), t.o(4), t.l(5), 1.5, 'discard', 'customer');

-- Khách 2: cọc gắn đơn, trừ cọc, hoàn cọc; trả dư thành trả trước, hoàn trả trước, một lần hoàn đang chờ; khoản thu chờ và bị từ chối.
insert into public.orders (id, customer_id) values (t.o(5), t.k(2));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(6), t.o(5), 'T-2', 2, 200000, 'manual');
insert into public.payments (id, customer_id, amount, method, status, is_deposit, order_id) values (t.x(60), t.k(2), 250000, 'transfer', 'confirmed', true, t.o(5));
update public.orders set status = 'delivered' where id = t.o(5);
insert into public.deposit_uses (id, payment_id, amount, status) values (t.x(61), t.x(60), 150000, 'approved');
insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values (t.x(62), t.k(2), 'deposit', t.x(60), 40000, 'cash', 'Hoàn cọc giả', 'approved');
reset role;
select private.so_du_khach(t.k(2), true) as sd \gset
set role authenticated;
insert into public.payments (id, customer_id, amount, method, status, req_id, so_du_luc_mo) values (t.x(63), t.k(2), 900000, 'cash', 'confirmed', t.x(64), :sd);
-- Đơn 5 đã trả đủ rồi mới trả hàng: máy chủ giải phóng phần tiền dư về trả trước (dòng hoàn ngược).
select public.hh86_ghi_tra_hang(t.x(73), t.l(6), 0.5, 'Lý do giả', 'other', 'approved', null);
insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(65), t.k(2), 'credit', 60000, 'cash', 'Hoàn giả', 'approved');
reset role;
select private.so_du_khach(t.k(2), true) as sd \gset
set role authenticated;
insert into public.payments (id, customer_id, amount, method, status, req_id, so_du_luc_mo, dup_ok) values (t.x(66), t.k(2), 900000, 'cash', 'confirmed', t.x(67), :sd, true);
insert into public.order_expenses (id, order_id, kind, amount, req_id) select t.x(68), t.o(5), 'ice', 15000, t.x(69);
insert into public.orders (id, customer_id) values (t.o(6), t.k(2));   -- đơn nháp chưa có dòng
-- Đơn 8: gõ 10, sửa còn 5 rồi giao, đưa về chưa giao có 2 hàng về, sửa còn 3 rồi giao lại.
insert into public.orders (id, customer_id) values (t.o(8), t.k(2));
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(8), t.o(8), 'T-1', 10, 110000, 'manual');
update public.order_lines set qty_ordered = 5 where id = t.l(8);
update public.orders set status = 'delivered' where id = t.o(8);
select public.hh86_ghi_huy_giao(t.x(80), t.o(8), 'undo_delivery', 'Giao lại (giả)', 'other', null, 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, reversal_id, qty, condition) values (t.x(81), t.o(8), t.l(8), t.x(80), 2, 'resell');
update public.order_lines set qty_ordered = 3 where id = t.l(8);
update public.orders set status = 'delivered' where id = t.o(8);
-- Đơn 9: để thử bỏ hàng hỏng và hủy đơn trong cùng một giao dịch.
insert into public.orders (id, customer_id, surcharge_bp) values (t.o(9), t.k(2), 300);
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(9), t.o(9), 'T-2', 4, 120007, 'manual');
update public.orders set status = 'delivered' where id = t.o(9);
select public.hh86_ghi_tra_hang(t.x(90), t.l(9), 2.5, 'Lý do giả', 'other', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(91), t.o(9), t.l(9), t.x(90), 0.7, 'discard', 'customer');
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(92), t.o(9), t.l(9), t.x(90), 1.1, 'discard', 'customer');
-- Số gốc của lãi tháng: giá vốn sửa trước và sau khi giao, giao nhầm sản phẩm khác, cước, chi phí tháng, chốt và mở lại tháng, giá vốn sản phẩm mới.
insert into public.orders (id, customer_id, shipping_payer) values (t.o(10), t.k(1), 'shop');
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(10), t.o(10), 'T-1', 4, 100000, 'manual'), (t.l(11), t.o(10), 'T-2', 1, 90000, 'manual');
insert into public.order_line_costs (order_line_id, unit_cost) values (t.l(10), 51000);
update public.order_lines set removed_at = now() where id = t.l(11);
update public.orders set shipping_cost = 20000 where id = t.o(10);
update public.orders set status = 'delivered' where id = t.o(10);
update public.orders set shipping_cost = 25000 where id = t.o(10);
insert into public.order_line_costs (order_line_id, unit_cost, note) values (t.l(10), 52000, 'Giả');
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (t.l(10), 'wrong_item', 'T-2', 95000, 0.5, 'Giao nhầm (giả)', 'approved');
select public.hh86_ghi_tra_hang(t.x(100), t.l(10), 1, 'Lý do giả', 'defective', 'approved', null);
insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values (t.x(101), t.o(10), t.l(10), t.x(100), 1, 'discard', 'shop');
insert into public.product_costs (sku, cost) values ('T-1', 53000);
insert into public.expense_categories (name) values ('Loại giả');
update public.expense_categories set is_salary = true where name = 'Loại giả';
insert into public.monthly_expenses (id, month, category_id, amount, note, req_id) select t.x(110), date_trunc('month', private.vn_today())::date, id, 3000000, 'Giả', t.x(111) from public.expense_categories where name = 'Loại giả';
insert into public.month_closes (month, action) values ((date_trunc('month', private.vn_today()) - interval '1 month')::date, 'close');
insert into public.month_closes (month, action, reason) values ((date_trunc('month', private.vn_today()) - interval '1 month')::date, 'reopen', 'Giả');
insert into public.month_closes (month, action) values ((date_trunc('month', private.vn_today()) - interval '1 month')::date, 'close');
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(70), t.k(2), 'credit', 5000, 'cash', 'Chờ (giả)', 'pending');
insert into public.payments (id, customer_id, amount, method, status) values (t.x(71), t.k(2), 11000, 'cash', 'pending'), (t.x(72), t.k(2), 12000, 'cash', 'pending');
update public.payments set status = 'rejected' where id = t.x(72);

-- Chỉ cho bài thử: sửa cả nhật ký cho khớp với bảng đã bị làm hỏng, để thử riêng các phép TÍNH LẠI (không nhờ phần so nhật ký).
create function t.gia_nhat_ky() returns void language plpgsql as $$
declare b text; k text;
begin
  foreach b in array array['receivables', 'return_shippings', 'order_adjustments', 'payments', 'payment_allocations', 'credit_releases', 'deposit_uses', 'refunds', 'order_expenses', 'monthly_expenses',
                           'orders', 'order_lines', 'returned_goods', 'delivery_reversals', 'order_line_costs', 'month_closes', 'product_costs', 'expense_categories',
                           'stock_products', 'stock_lots', 'stock_lot_costs', 'stock_moves', 'stock_reviews', 'suppliers', 'supplier_moves', 'supplier_items'] loop
    k := case b when 'stock_products' then 'sku' else 'id' end;
    execute format('delete from public.audit_log h where h.table_name = %1$L and not exists (select 1 from public.%1$I r where r.%2$I::text = h.row_key)', b, k);
    -- chỉ các cột đã bị đổi: ghi số mới vào mọi lần ghi của dòng đó, các cột khác giữ lịch sử
    execute format('with cuoi as (select distinct on (h.row_key) h.row_key, h.new_data n from public.audit_log h where h.table_name = %1$L order by h.row_key, h.id desc),
        khac as (select c.row_key, (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(r)) e where c.n -> e.key is distinct from e.value) d
                   from cuoi c join public.%1$I r on r.%2$I::text = c.row_key where to_jsonb(r) <> c.n)
      update public.audit_log h set new_data = h.new_data || k.d, old_data = h.old_data || k.d from khac k where h.table_name = %1$L and h.row_key = k.row_key', b, k);
    execute format('insert into public.audit_log (table_name, row_key, action, new_data) select %1$L, r.%2$I::text, ''insert'', to_jsonb(r) from public.%1$I r
      where not exists (select 1 from public.audit_log h where h.table_name = %1$L and h.row_key = r.%2$I::text)', b, k);
  end loop;
end $$;

-- Chỉ cho bài thử: tự phá TỪNG cột của TỪNG dòng (hoặc xóa cả dòng) ở một bảng, gọi tự kiểm sau mỗi lần, rồi hủy. Trả: cột, số lần phá được, số lần tự kiểm vẫn báo đạt.
create function t.pha(b text) returns table (cot text, pha int, lot int) language plpgsql as $$
declare c record; n int; k text; v text; kq text; xong boolean; kh text := case b when 'stock_products' then 'sku' else 'id' end;
begin
  for c in select x.column_name::text ten, x.data_type::text kieu from information_schema.columns x where x.table_schema = 'public' and x.table_name = b and x.is_generated = 'NEVER'
           union all select '(xóa dòng)', '' order by 1 loop
    cot := c.ten; pha := 0; lot := 0;
    for k in execute format('select %2$I::text from public.%1$I order by 1', b, kh) loop
      xong := false;
      foreach v in array case c.kieu
          when '' then array['']
          when 'numeric' then array[format('coalesce(%I, 0) + 0.5', c.ten), format('coalesce(%I, 0) + 0.5, base_goods = 1', c.ten)]
          when 'integer' then array[format('coalesce(%I, 0) + 1', c.ten)]
          when 'bigint' then array[format('coalesce(%I, 0) + 1', c.ten), format('coalesce(%I, 0) - 1', c.ten)]
          when 'boolean' then array[format('not %I', c.ten)]
          when 'date' then array[format('coalesce(%I, current_date) + 1', c.ten), format('(%I + interval ''1 month'')::date', c.ten)]
          when 'timestamp with time zone' then array[format('case when %I is null then now() end', c.ten),
               format('case when %1$I is null then now() end, void_reason = case when %1$I is null then ''giả'' end', c.ten), format('%I + interval ''1 second''', c.ten)]
          when 'uuid' then array[case when c.ten = 'id' then 'gen_random_uuid()' else format('case when %1$I = t.k(1) then t.k(2) when %1$I = t.k(2) then t.k(1) when %1$I = t.o(1) then t.o(2) when %1$I = any (select id from public.orders) then t.o(1) else gen_random_uuid() end', c.ten) end]
          else (select array_agg(quote_literal(x)) from unnest(array['x', 'confirmed', 'pending', 'rejected', 'cash', 'transfer', 'ok', 'check', 'order', 'opening', 'fee', 'damage', 'bank', 'zalo', 'shop_absorbed', 'shop_billed',
               'draft', 'delivered', 'cancelled', 'approved', 'short', 'return', 'entry_fix', 'price_change', 'resell', 'discard', 'shop', 'customer', 'undo_delivery', 'cancel_order',
               'before_delivery', 'failed_delivery', 'late', 'other', 'foam', 'ice', 'close', 'reopen', 'initial', 'change', 'adjustment', 'product', 'owner', 'manual', 'default', 'list', 'group', 'promise', 'kg', 'piece']) x) end loop
        begin
          set local session_replication_role = replica;
          if c.kieu = '' then execute format('delete from public.%I where %I::text = %L', b, kh, k);
          else
            execute format('update public.%1$I set %2$I = %3$s where %6$I::text = %4$L and (%2$I is distinct from %5$s)', b, c.ten, v, k, split_part(split_part(v, ', void_reason', 1), ', base_goods', 1), kh);
            get diagnostics n = row_count; if n = 0 then raise exception 'không đổi'; end if;
          end if;
          kq := public.hh86_tu_kiem() ->> 'ket_qua';
          raise exception using errcode = 'ZZ001';
        exception when sqlstate 'ZZ001' then xong := true;
                  when others then null;   -- ràng buộc của bảng không cho giá trị này: thử giá trị khác
        end;
        exit when xong;
      end loop;
      if xong then pha := pha + 1; if kq is distinct from 'khong_dat' then lot := lot + 1; end if; end if;
    end loop;
    return next;
  end loop;
end $$;

-- Chỉ cho bài thử (25/12/2026): phá TỪNG dòng của một bảng sổ kho, sổ NCC rồi sửa luôn nhật ký cho khớp, để chỉ còn phép tính lại bắt.
-- cach: 'them' cộng 1, 'bot' trừ 1, 'doi' nhân đôi dòng, 'bo' mất dòng. bao: tự kiểm có báo không đạt không; chan: ràng buộc của bảng không cho phá.
create function t.pha_so(b text, cot text, cach text) returns table (dong text, bao boolean, chan boolean) language plpgsql as $$
declare k text; ds text; n int;
begin
  select string_agg(format('%I', x.column_name), ', ') into ds from information_schema.columns x where x.table_schema = 'public' and x.table_name = b and x.column_name <> 'id';
  for k in execute format('select id::text from public.%I where %I is not null order by id', b, cot) loop
    dong := k; bao := false; chan := false;
    begin
      set local session_replication_role = replica;
      case cach
        when 'them' then execute format('update public.%1$I set %2$I = %2$I + 1 where id::text = %3$L', b, cot, k);
        when 'bot' then execute format('update public.%1$I set %2$I = %2$I - 1 where id::text = %3$L', b, cot, k);
        when 'doi' then execute format('insert into public.%1$I (%2$s) select %2$s from public.%1$I where id::text = %3$L', b, ds, k);
        else execute format('delete from public.%1$I where id::text = %2$L', b, k); end case;
      get diagnostics n = row_count;
      if n <> 1 then raise exception 'không phá được'; end if;
      perform t.gia_nhat_ky(); bao := public.hh86_tu_kiem() ->> 'ket_qua' = 'khong_dat';
      raise exception using errcode = 'ZZ001';
    exception when sqlstate 'ZZ001' then null;
              when check_violation or unique_violation then chan := true;
    end;
    return next;
  end loop;
end $$;
