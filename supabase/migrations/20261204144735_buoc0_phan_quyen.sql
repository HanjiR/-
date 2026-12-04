-- HH86 Food — Bước 0, phần 3/3: phân quyền (ai xem, ai ghi được gì).
-- Theo bảng "Ai xem và ghi được gì" trong docs/schema-buoc0.md và mục 2 của docs/plan.md.
-- Không cấp quyền gì cho người chưa đăng nhập (anon). Không ai có quyền xóa.

-- Quyền dùng các hàm kiểm tra trong luật phân quyền.
revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function
  private.my_role(),
  private.effective_role(),
  private.has_role(text[]),
  private.can_see_customer(uuid),
  private.can_see_order(uuid),
  private.can_see_line(uuid),
  private.can_see_receivable(uuid),
  private.only_changed(jsonb, jsonb, text[]),
  private.surcharge_of(bigint, integer)
to authenticated;

-- Quyền trên bảng: chỉ xem / thêm / sửa. Không có xóa.
revoke all on all tables in schema public from anon, authenticated;

grant select                 on public.roles               to authenticated;
grant select, insert, update on public.profiles            to authenticated;
grant select, update         on public.settings            to authenticated;
grant select, insert, update on public.customer_groups     to authenticated;
grant select, insert, update on public.customers           to authenticated;
grant select, insert, update on public.products            to authenticated;
grant select, insert, update on public.product_costs       to authenticated;
grant select, insert, update on public.group_prices        to authenticated;
grant select, insert, update on public.promises            to authenticated;
grant select, insert, update on public.orders              to authenticated;
grant select, insert, update on public.order_lines         to authenticated;
grant select, insert, update on public.order_adjustments   to authenticated;
grant select, insert, update on public.receivables         to authenticated;
grant select, insert, update on public.payments            to authenticated;
grant select, insert         on public.payment_allocations to authenticated;
grant select, insert, update on public.backup_log          to authenticated;
grant select                 on public.audit_log           to authenticated;
grant select                 on public.receivable_balances to authenticated;

-- Vai trò, hồ sơ người dùng ------------------------------------------------------
create policy roles_select on public.roles for select to authenticated
  using (private.my_role() is not null);

create policy profiles_select on public.profiles for select to authenticated
  using (private.my_role() is not null);
create policy profiles_insert on public.profiles for insert to authenticated
  with check (private.has_role('owner'));
create policy profiles_update on public.profiles for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

-- Cài đặt ------------------------------------------------------------------------
create policy settings_select on public.settings for select to authenticated
  using (private.has_role('owner', 'accountant', 'sales'));
create policy settings_update on public.settings for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

-- Nhóm khách, sản phẩm: mọi người trong công ty xem được; chỉ chủ sửa. --------------
create policy customer_groups_select on public.customer_groups for select to authenticated
  using (private.my_role() is not null);
create policy customer_groups_insert on public.customer_groups for insert to authenticated
  with check (private.has_role('owner'));
create policy customer_groups_update on public.customer_groups for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

create policy products_select on public.products for select to authenticated
  using (private.my_role() is not null);
create policy products_insert on public.products for insert to authenticated
  with check (private.has_role('owner'));
create policy products_update on public.products for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

-- Bảng giá: marketing không xem. Giá vốn: chỉ chủ và kế toán. ------------------------
create policy group_prices_select on public.group_prices for select to authenticated
  using (private.has_role('owner', 'accountant', 'sales'));
create policy group_prices_insert on public.group_prices for insert to authenticated
  with check (private.has_role('owner'));
create policy group_prices_update on public.group_prices for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

create policy product_costs_select on public.product_costs for select to authenticated
  using (private.has_role('owner', 'accountant'));
create policy product_costs_insert on public.product_costs for insert to authenticated
  with check (private.has_role('owner'));
create policy product_costs_update on public.product_costs for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

-- Khách hàng -----------------------------------------------------------------------
-- Marketing không đọc bảng này trực tiếp; dùng hàm marketing_prospects() ở cuối file.
create policy customers_select on public.customers for select to authenticated
  using (private.has_role('owner', 'accountant')
         or (private.has_role('sales') and owner_id = auth.uid()));
create policy customers_insert on public.customers for insert to authenticated
  with check (private.has_role('owner')
              or (private.has_role('sales') and owner_id = auth.uid()));
create policy customers_update on public.customers for update to authenticated
  using (private.has_role('owner', 'accountant')
         or (private.has_role('sales') and owner_id = auth.uid()))
  with check (private.has_role('owner', 'accountant')
              or (private.has_role('sales') and owner_id = auth.uid()));

-- Lời hứa ----------------------------------------------------------------------------
create policy promises_select on public.promises for select to authenticated
  using (private.can_see_customer(customer_id));
create policy promises_insert on public.promises for insert to authenticated
  with check (private.has_role('owner')
              or (private.has_role('sales') and private.can_see_customer(customer_id)));
create policy promises_update on public.promises for update to authenticated
  using (private.has_role('owner')
         or (private.has_role('sales') and private.can_see_customer(customer_id)))
  with check (private.has_role('owner')
              or (private.has_role('sales') and private.can_see_customer(customer_id)));

-- Đơn hàng, dòng đơn ------------------------------------------------------------------
create policy orders_select on public.orders for select to authenticated
  using (private.can_see_customer(customer_id));
create policy orders_insert on public.orders for insert to authenticated
  with check (private.has_role('owner')
              or (private.has_role('sales') and private.can_see_customer(customer_id)));
create policy orders_update on public.orders for update to authenticated
  using (private.has_role('owner', 'accountant')
         or (private.has_role('sales') and private.can_see_customer(customer_id)))
  with check (private.has_role('owner', 'accountant')
              or (private.has_role('sales') and private.can_see_customer(customer_id)));

create policy order_lines_select on public.order_lines for select to authenticated
  using (private.can_see_order(order_id));
create policy order_lines_insert on public.order_lines for insert to authenticated
  with check (private.has_role('owner')
              or (private.has_role('sales') and private.can_see_order(order_id)));
create policy order_lines_update on public.order_lines for update to authenticated
  using (private.has_role('owner')
         or (private.has_role('sales') and private.can_see_order(order_id)))
  with check (private.has_role('owner')
              or (private.has_role('sales') and private.can_see_order(order_id)));

-- Điều chỉnh đơn: bán hàng ghi (chờ duyệt); chủ và kế toán ghi và duyệt. ------------------
create policy order_adjustments_select on public.order_adjustments for select to authenticated
  using (private.can_see_line(order_line_id));
create policy order_adjustments_insert on public.order_adjustments for insert to authenticated
  with check (private.has_role('owner', 'accountant')
              or (private.has_role('sales') and private.can_see_line(order_line_id)));
create policy order_adjustments_update on public.order_adjustments for update to authenticated
  using (private.has_role('owner', 'accountant'))
  with check (private.has_role('owner', 'accountant'));

-- Công nợ ------------------------------------------------------------------------------
create policy receivables_select on public.receivables for select to authenticated
  using (private.can_see_customer(customer_id));
-- Khoản nợ từ đơn do hệ thống tự sinh. Người dùng chỉ thêm được "nợ đầu kỳ" (Bước 1), và chỉ chủ.
create policy receivables_insert on public.receivables for insert to authenticated
  with check (private.has_role('owner') and source_kind = 'opening');
create policy receivables_update on public.receivables for update to authenticated
  using (private.has_role('owner', 'accountant'))
  with check (private.has_role('owner', 'accountant'));

-- Tiền thu: bán hàng ghi (luôn chờ xác nhận); chủ và kế toán ghi và xác nhận. --------------
create policy payments_select on public.payments for select to authenticated
  using (private.can_see_customer(customer_id));
create policy payments_insert on public.payments for insert to authenticated
  with check (private.has_role('owner', 'accountant')
              or (private.has_role('sales') and private.can_see_customer(customer_id)));
create policy payments_update on public.payments for update to authenticated
  using (private.has_role('owner', 'accountant'))
  with check (private.has_role('owner', 'accountant'));

create policy payment_allocations_select on public.payment_allocations for select to authenticated
  using (private.can_see_receivable(receivable_id));
create policy payment_allocations_insert on public.payment_allocations for insert to authenticated
  with check (private.has_role('owner', 'accountant'));

-- Nhật ký -------------------------------------------------------------------------------
create policy backup_log_all on public.backup_log for all to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

create policy audit_log_select on public.audit_log for select to authenticated
  using (private.has_role('owner', 'accountant'));

-- Marketing: chỉ khách tiềm năng, không có công nợ, tỉ lệ thu thêm hay thông tin hóa đơn. -----
create or replace function public.marketing_prospects()
returns table (id uuid, code text, name text, group_code text, phone text, area text, note text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.code, c.name, c.group_code, c.phone, c.area, c.note
    from public.customers c
   where c.status = 'prospect'
     and private.has_role('marketing', 'owner')
$$;
revoke execute on function public.marketing_prospects() from public, anon;
grant execute on function public.marketing_prospects() to authenticated;
