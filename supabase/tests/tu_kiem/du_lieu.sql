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
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values (t.x(70), t.k(2), 'credit', 5000, 'cash', 'Chờ (giả)', 'pending');
insert into public.payments (id, customer_id, amount, method, status) values (t.x(71), t.k(2), 11000, 'cash', 'pending'), (t.x(72), t.k(2), 12000, 'cash', 'pending');
update public.payments set status = 'rejected' where id = t.x(72);

-- Chỉ cho bài thử: sửa cả nhật ký cho khớp với bảng đã bị làm hỏng, để thử riêng các phép TÍNH LẠI (không nhờ phần so nhật ký).
create function t.gia_nhat_ky() returns void language plpgsql as $$
declare b text;
begin
  foreach b in array array['receivables', 'return_shippings', 'order_adjustments', 'payments', 'payment_allocations', 'credit_releases', 'deposit_uses', 'refunds', 'order_expenses', 'monthly_expenses'] loop
    execute format('delete from public.audit_log h where h.table_name = %1$L and not exists (select 1 from public.%1$I r where r.id::text = h.row_key)', b);
    execute format('update public.audit_log h set new_data = to_jsonb(r), old_data = case when h.old_data is not null then to_jsonb(r) end from public.%1$I r
      where h.table_name = %1$L and h.row_key = r.id::text and (select k.new_data from public.audit_log k where k.table_name = %1$L and k.row_key = h.row_key order by k.id desc limit 1) <> to_jsonb(r)', b);
    execute format('insert into public.audit_log (table_name, row_key, action, new_data) select %1$L, r.id::text, ''insert'', to_jsonb(r) from public.%1$I r
      where not exists (select 1 from public.audit_log h where h.table_name = %1$L and h.row_key = r.id::text)', b);
  end loop;
end $$;

-- Chỉ cho bài thử: tự phá TỪNG cột của TỪNG dòng (hoặc xóa cả dòng) ở một bảng, gọi tự kiểm sau mỗi lần, rồi hủy. Trả: cột, số lần phá được, số lần tự kiểm vẫn báo đạt.
create function t.pha(b text) returns table (cot text, pha int, lot int) language plpgsql as $$
declare c record; n int; k text; v text; kq text; xong boolean;
begin
  for c in select x.column_name::text ten, x.data_type::text kieu from information_schema.columns x where x.table_schema = 'public' and x.table_name = b and x.is_generated = 'NEVER'
           union all select '(xóa dòng)', '' order by 1 loop
    cot := c.ten; pha := 0; lot := 0;
    for k in execute format('select id::text from public.%I order by 1', b) loop
      xong := false;
      foreach v in array case c.kieu
          when '' then array['']
          when 'bigint' then array[format('coalesce(%I, 0) + 1', c.ten), format('coalesce(%I, 0) - 1', c.ten)]
          when 'boolean' then array[format('not %I', c.ten)]
          when 'date' then array[format('coalesce(%I, current_date) + 1', c.ten)]
          when 'timestamp with time zone' then array[format('case when %I is null then now() end', c.ten),
               format('case when %1$I is null then now() end, void_reason = case when %1$I is null then ''giả'' end', c.ten), format('%I + interval ''1 second''', c.ten)]
          when 'uuid' then array[format('case when %1$I = t.k(1) then t.k(2) when %1$I = t.k(2) then t.k(1) when %1$I = t.o(1) then t.o(2) when %1$I = any (select id from public.orders) then t.o(1) else gen_random_uuid() end', c.ten)]
          else (select array_agg(quote_literal(x)) from unnest(array['x', 'confirmed', 'pending', 'rejected', 'cash', 'transfer', 'ok', 'check', 'order', 'opening', 'fee', 'damage', 'bank', 'zalo', 'shop_absorbed', 'shop_billed']) x) end loop
        begin
          set local session_replication_role = replica;
          if c.kieu = '' then execute format('delete from public.%I where id::text = %L', b, k);
          else
            execute format('update public.%1$I set %2$I = %3$s where id::text = %4$L and (%2$I is distinct from %5$s)', b, c.ten, v, k, split_part(v, ', void_reason', 1));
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
