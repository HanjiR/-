-- Luật XEM hỏi vai một lần cho cả câu, không hỏi lại ở từng dòng (chủ DUYỆT 30/12/2026, chỉ viết và thử trên nhánh; docs/luat-quyen-nhanh.md). CHƯA ÁP LÊN ĐÂU.
-- Vì sao: 10.000 đơn thì mở app mất 12,5 giây, phần lớn do private.can_see_*, private.has_role chạy lại cho mỗi dòng (docs/do-tai-lon.md ở nhánh claude/do-tai-lon).
-- Chỉ đổi biểu thức USING của 32 luật SELECT. KHÔNG đổi ai xem được gì; không đổi luật ghi, sửa, xóa, hàm, bảng, cột, grant.
-- Quay lại luật cũ: supabase/tests/luat_quyen/quay_lai.sql.
--
-- Vì sao nghĩa giữ nguyên:
--   * (select private.has_role(...)): vai lấy từ auth.uid() và profiles, không phụ thuộc dòng nào, nên hỏi một lần hay mỗi dòng đều ra một kết quả trong cùng câu.
--   * Nhóm 1 thêm vế "là chủ hoặc kế toán" trước luật cũ: can_see_customer luôn đúng với hai vai này. can_see_order, can_see_line, can_see_receivable cũng vậy
--     khi dòng cha có thật; order_id, order_line_id, receivable_id đều NOT NULL và có khóa ngoại, nên dòng cha luôn có. Vai khác vẫn xét đúng luật cũ.

-- Chốt: luật đang có phải đúng bản đã soát. Khác một luật thì dừng cả file, không đè lên luật lạ.
do $$
declare n int; la text;
begin
  select count(*) filter (where p.qual = m.cu), string_agg(m.bang, ', ' order by m.bang) filter (where p.qual is distinct from m.cu) into n, la from (values
    ('contacts', 'private.can_see_customer(customer_id)'),
    ('credit_releases', 'private.can_see_customer(customer_id)'),
    ('delivery_reversals', 'private.can_see_customer(customer_id)'),
    ('deposit_uses', 'private.can_see_customer(customer_id)'),
    ('orders', 'private.can_see_customer(customer_id)'),
    ('payments', 'private.can_see_customer(customer_id)'),
    ('promises', 'private.can_see_customer(customer_id)'),
    ('receivables', 'private.can_see_customer(customer_id)'),
    ('refunds', 'private.can_see_customer(customer_id)'),
    ('return_shippings', 'private.can_see_customer(customer_id)'),
    ('returned_goods', 'private.can_see_customer(customer_id)'),
    ('order_lines', 'private.can_see_order(order_id)'),
    ('order_adjustments', 'private.can_see_line(order_line_id)'),
    ('payment_allocations', 'private.can_see_receivable(receivable_id)'),
    ('balance_checks', '(private.can_see_customer(customer_id) AND private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text, ''sales''::text]))'),
    ('group_prices', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text, ''sales''::text])'),
    ('settings', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text, ''sales''::text])'),
    ('cash_checks', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('expense_categories', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('order_expenses', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('order_line_costs', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('product_costs', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('stock_lot_costs', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('stock_lots', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('stock_moves', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('stock_products', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('stock_reviews', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('supplier_items', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('supplier_moves', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('suppliers', 'private.has_role(VARIADIC ARRAY[''owner''::text, ''accountant''::text])'),
    ('audit_log', 'private.has_role(VARIADIC ARRAY[''owner''::text])'),
    ('month_closes', 'private.has_role(VARIADIC ARRAY[''owner''::text])')
  ) m(bang, cu) left join pg_policies p on p.schemaname = 'public' and p.tablename = m.bang and p.policyname = m.bang || '_select' and p.cmd = 'SELECT' and p.permissive = 'PERMISSIVE' and p.roles = '{authenticated}';
  if n is distinct from 32 then raise exception 'HH86_LUAT_KHAC' using detail = 'Luật xem không đúng bản đã soát ở: ' || la; end if;
end $$;

-- Nhóm 1 (15 luật): theo khách, đơn, dòng đơn, khoản nợ. Chủ, kế toán thì xong ngay; vai khác xét từng dòng như cũ.
alter policy contacts_select on public.contacts using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy credit_releases_select on public.credit_releases using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy delivery_reversals_select on public.delivery_reversals using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy deposit_uses_select on public.deposit_uses using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy orders_select on public.orders using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy payments_select on public.payments using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy promises_select on public.promises using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy receivables_select on public.receivables using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy refunds_select on public.refunds using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy return_shippings_select on public.return_shippings using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy returned_goods_select on public.returned_goods using ((select private.has_role('owner', 'accountant')) or private.can_see_customer(customer_id));
alter policy order_lines_select on public.order_lines using ((select private.has_role('owner', 'accountant')) or private.can_see_order(order_id));
alter policy order_adjustments_select on public.order_adjustments using ((select private.has_role('owner', 'accountant')) or private.can_see_line(order_line_id));
alter policy payment_allocations_select on public.payment_allocations using ((select private.has_role('owner', 'accountant')) or private.can_see_receivable(receivable_id));
alter policy balance_checks_select on public.balance_checks using ((select private.has_role('owner', 'accountant')) or (private.can_see_customer(customer_id) and (select private.has_role('owner', 'accountant', 'sales'))));

-- Nhóm 2 (17 luật): chỉ theo vai.
alter policy group_prices_select on public.group_prices using ((select private.has_role('owner', 'accountant', 'sales')));
alter policy settings_select on public.settings using ((select private.has_role('owner', 'accountant', 'sales')));
alter policy cash_checks_select on public.cash_checks using ((select private.has_role('owner', 'accountant')));
alter policy expense_categories_select on public.expense_categories using ((select private.has_role('owner', 'accountant')));
alter policy order_expenses_select on public.order_expenses using ((select private.has_role('owner', 'accountant')));
alter policy order_line_costs_select on public.order_line_costs using ((select private.has_role('owner', 'accountant')));
alter policy product_costs_select on public.product_costs using ((select private.has_role('owner', 'accountant')));
alter policy stock_lot_costs_select on public.stock_lot_costs using ((select private.has_role('owner', 'accountant')));
alter policy stock_lots_select on public.stock_lots using ((select private.has_role('owner', 'accountant')));
alter policy stock_moves_select on public.stock_moves using ((select private.has_role('owner', 'accountant')));
alter policy stock_products_select on public.stock_products using ((select private.has_role('owner', 'accountant')));
alter policy stock_reviews_select on public.stock_reviews using ((select private.has_role('owner', 'accountant')));
alter policy supplier_items_select on public.supplier_items using ((select private.has_role('owner', 'accountant')));
alter policy supplier_moves_select on public.supplier_moves using ((select private.has_role('owner', 'accountant')));
alter policy suppliers_select on public.suppliers using ((select private.has_role('owner', 'accountant')));
alter policy audit_log_select on public.audit_log using ((select private.has_role('owner')));
alter policy month_closes_select on public.month_closes using ((select private.has_role('owner')));
