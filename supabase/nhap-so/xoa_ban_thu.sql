-- XÓA SẠCH DỮ LIỆU GIẢ TRÊN BẢN THỬ (chủ đồng ý 22/12/2026, docs/plan.md mục 5). CHƯA CHẠY. Mỗi lần chạy phải có chủ duyệt và sao lưu trước.
-- TUYỆT ĐỐI KHÔNG chạy trên bản chính. Script tự dừng nếu không thấy tài khoản bán hàng thử (chỉ có trên bản thử),
-- và chỉ chạy khi người chạy đặt đúng cờ trong cùng phiên:
--   set hh86.xoa_ban_thu = 'DONG Y XOA BAN THU';
-- Giữ: tài khoản đăng nhập, hồ sơ, vai trò, Cài đặt, loại chi phí, nhật ký sao lưu. Tắt mọi hồ sơ không phải chủ.
-- Xóa: khách, nhóm khách, sản phẩm, giá, đơn, tiền, nợ, chi phí tháng, chốt tháng, liên hệ, đối chiếu, nhật ký thay đổi. Bộ đếm về 1.
begin;
set local lock_timeout = '10s';
do $xoa$
begin
  if coalesce(current_setting('hh86.xoa_ban_thu', true), '') <> 'DONG Y XOA BAN THU' then raise exception 'HH86_XOA_THIEU_CO'; end if;
  if not exists (select 1 from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = 'banhangthu@hh86.test' and p.role = 'sales') then
    raise exception 'HH86_XOA_KHONG_PHAI_BAN_THU: không thấy tài khoản bán hàng thử, có thể đang ở bản chính';
  end if;
  if (select count(*) from public.profiles where role = 'owner' and is_active) <> 1 then raise exception 'HH86_XOA_CHU: cần đúng 1 tài khoản chủ đang hoạt động'; end if;
  -- Có bảng mới chưa được phân loại thì dừng, không đoán.
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename not in (
    'roles', 'profiles', 'settings', 'expense_categories', 'backup_log', 'audit_log',
    'customer_groups', 'customers', 'products', 'product_costs', 'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs',
    'order_expenses', 'order_adjustments', 'monthly_expenses', 'month_closes', 'receivables', 'delivery_reversals', 'return_shippings',
    'returned_goods', 'payments', 'deposit_uses', 'credit_releases', 'refunds', 'payment_allocations', 'contacts', 'balance_checks', 'cash_checks')) then
    raise exception 'HH86_XOA_BANG_LA: có bảng chưa phân loại giữ hay xóa';
  end if;
end $xoa$;
create temp table xoa_giu on commit drop as
  select (select count(*) from auth.users) tk, (select count(*) from public.profiles) hs, (select count(*) from public.expense_categories) lcp,
         (select count(*) from public.backup_log) sl, (select md5(s::text) from public.settings s where id = 1) cd;
-- Chỉ trong giao dịch này: không chạy trigger (chốt chặn xóa). Tự hết hiệu lực khi giao dịch kết thúc. Không CASCADE: sót bảng nào thì báo lỗi.
set local session_replication_role = replica;
truncate public.customer_groups, public.customers, public.products, public.product_costs, public.group_prices, public.promises, public.orders,
  public.order_lines, public.order_line_costs, public.order_expenses, public.order_adjustments, public.monthly_expenses, public.month_closes,
  public.receivables, public.delivery_reversals, public.return_shippings, public.returned_goods, public.payments, public.deposit_uses,
  public.credit_releases, public.refunds, public.payment_allocations, public.contacts, public.balance_checks, public.cash_checks, public.audit_log
  restart identity;
set local session_replication_role = origin;
update public.profiles set is_active = false where role <> 'owner' and is_active;   -- có trigger, nên việc tắt được ghi nhật ký
do $xoa$
declare g record;
begin
  select * into g from xoa_giu;
  if (g.tk, g.hs, g.lcp, g.sl, g.cd) is distinct from ((select count(*) from auth.users), (select count(*) from public.profiles),
      (select count(*) from public.expense_categories), (select count(*) from public.backup_log), (select md5(s::text) from public.settings s where id = 1)) then
    raise exception 'HH86_XOA_LECH: phần phải giữ đã đổi';
  end if;
  if exists (select 1 from public.profiles where role <> 'owner' and is_active) then raise exception 'HH86_XOA_LECH: còn tài khoản thử đang bật'; end if;
end $xoa$;
commit;
