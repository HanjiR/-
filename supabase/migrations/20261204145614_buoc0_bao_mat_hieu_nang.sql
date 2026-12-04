-- HH86 Food — Bước 0, phần 4: xử lý cảnh báo trong báo cáo Advisors của Supabase (chủ duyệt 04/12/2026).
-- Không đổi phân quyền, không đổi dữ liệu.

-- 1. Tắt quyền gọi từ ngoài của hàm rls_auto_enable (hàm của Supabase, tạo khi bật
--    "Enable RLS on new tables automatically"). Hàm vẫn chạy bình thường khi có bảng mới.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- 2. Viết lại 3 luật của bảng khách: gọi auth.uid() và kiểm tra vai trò một lần cho cả câu lệnh,
--    thay vì lặp lại cho từng dòng. Nội dung luật giữ nguyên.
drop policy customers_select on public.customers;
drop policy customers_insert on public.customers;
drop policy customers_update on public.customers;

create policy customers_select on public.customers for select to authenticated
  using ((select private.has_role('owner', 'accountant'))
         or ((select private.has_role('sales')) and owner_id = (select auth.uid())));
create policy customers_insert on public.customers for insert to authenticated
  with check ((select private.has_role('owner'))
              or ((select private.has_role('sales')) and owner_id = (select auth.uid())));
create policy customers_update on public.customers for update to authenticated
  using ((select private.has_role('owner', 'accountant'))
         or ((select private.has_role('sales')) and owner_id = (select auth.uid())))
  with check ((select private.has_role('owner', 'accountant'))
              or ((select private.has_role('sales')) and owner_id = (select auth.uid())));

-- 3. Chỉ mục cho các cột liên kết chưa có.
create index if not exists group_prices_sku_idx               on public.group_prices (sku);
create index if not exists order_adjustments_approved_by_idx  on public.order_adjustments (approved_by);
create index if not exists order_adjustments_sku_idx          on public.order_adjustments (sku);
create index if not exists order_lines_sku_idx                on public.order_lines (sku);
create index if not exists orders_cancel_requested_by_idx     on public.orders (cancel_requested_by);
create index if not exists payments_confirmed_by_idx          on public.payments (confirmed_by);
create index if not exists profiles_role_idx                  on public.profiles (role);
create index if not exists promises_sku_idx                   on public.promises (sku);
