-- XÓA SẠCH DỮ LIỆU GIẢ TRÊN BẢN THỬ (chủ đồng ý 22/12/2026, docs/plan.md mục 5). CHƯA CHẠY. Mỗi lần chạy phải có chủ duyệt và sao lưu trước.
-- TUYỆT ĐỐI KHÔNG chạy trên bản chính. Script chỉ xóa khi ĐỦ cả bốn điều (thiếu một là dừng, không xóa gì):
--   1. Mã cụm máy chủ (system_identifier, không sửa được bằng SQL) trùng mã bản thử ghi ở dưới, và khác mã bản chính.
--      Đã khai 22/12/2026, chủ duyệt việc đọc: bản chính đọc qua Management API; bản thử chủ tự chạy trong SQL Editor.
--      Đã xác nhận: hai mã KHÁC nhau; cụm bản thử chỉ có một cơ sở dữ liệu là postgres.
--      Mã này CHỈ chứng minh máy chủ không phải bản chính. Đừng coi là duy nhất cho mọi project: thời điểm nằm trong mã sớm hơn ngày tạo
--      project ở cả hai bản, nên project khác có thể được dựng từ cùng một khuôn và trùng mã.
--      Trước mỗi lần chạy, đọc lại (chỉ đọc) và đối chiếu địa chỉ project trong cloudflare/du-an.mjs:
--        select system_identifier::text from pg_control_system();
--        select datname from pg_database where not datistemplate;      -- phải chỉ có postgres
--   2. Danh sách tài khoản đúng bằng: 1 chủ + 2 tài khoản thử đã duyệt 05/12/2026. Có thêm hay thiếu ai cũng dừng.
--   3. Người chạy đặt cờ trong cùng phiên:        set hh86.xoa_ban_thu = 'DONG Y XOA BAN THU';
--   4. Người chạy khai email kế toán thử (email thật, KHÔNG ghi vào repo):  set hh86.ke_toan_thu = '...';
-- Giữ: tài khoản đăng nhập, hồ sơ, vai trò, Cài đặt, loại chi phí, nhật ký sao lưu. Chỉ tắt đúng 2 tài khoản thử.
-- Xóa: khách, nhóm khách, sản phẩm, giá, đơn, tiền, nợ, chi phí tháng, chốt tháng, liên hệ, đối chiếu, nhật ký thay đổi. Bộ đếm về 1.
begin;
set local lock_timeout = '10s';
-- Khóa hồ sơ đến hết giao dịch: không ai thêm, sửa hồ sơ giữa lúc kiểm và lúc tắt. Danh sách 2 tài khoản thử chốt MỘT lần ở bước kiểm.
lock table public.profiles in share row exclusive mode;
create temp table xoa_tk (id uuid primary key) on commit drop;
do $xoa$
declare
  ma_ban_thu   constant text := '7709921036448056681';   -- system_identifier của project chạy thử
  ma_ban_chinh constant text := '7720368535670470033';   -- system_identifier của project chính thức (để chắc hai mã không bị khai nhầm chỗ)
  ma_day       text := (select system_identifier::text from pg_control_system());
  chu uuid; ban_hang uuid; ke_toan uuid;
begin
  if coalesce(current_setting('hh86.xoa_ban_thu', true), '') <> 'DONG Y XOA BAN THU' then raise exception 'HH86_XOA_THIEU_CO'; end if;
  if ma_ban_thu !~ '^[0-9]{10,20}$' or ma_ban_chinh !~ '^[0-9]{10,20}$' or ma_ban_thu = ma_ban_chinh then
    raise exception 'HH86_XOA_CHUA_KHAI_MA: chưa khai đúng mã của bản thử và bản chính';
  end if;
  if ma_day is distinct from ma_ban_thu then
    raise exception 'HH86_XOA_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử%', case when ma_day = ma_ban_chinh then ', ĐÂY LÀ BẢN CHÍNH' else '' end;
  end if;
  select p.id into chu from public.profiles p where p.role = 'owner' and p.is_active;
  select u.id into ban_hang from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = 'banhangthu@hh86.test' and p.role = 'sales';
  select u.id into ke_toan from auth.users u join public.profiles p on p.id = u.id
   where lower(u.email) = lower(btrim(coalesce(current_setting('hh86.ke_toan_thu', true), ''))) and p.role = 'accountant';
  if chu is null or ban_hang is null or ke_toan is null then
    raise exception 'HH86_XOA_TAI_KHOAN: không thấy đủ chủ, bán hàng thử, kế toán thử (đã đặt hh86.ke_toan_thu chưa?)';
  end if;
  if exists (select 1 from public.profiles where id not in (chu, ban_hang, ke_toan)) or exists (select 1 from auth.users where id not in (chu, ban_hang, ke_toan)) then
    raise exception 'HH86_XOA_TAI_KHOAN: có tài khoản ngoài 1 chủ và 2 tài khoản thử đã duyệt, không xóa và không tắt ai';
  end if;
  insert into xoa_tk values (ban_hang), (ke_toan);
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
         (select count(*) from public.backup_log) sl, (select md5(string_agg((to_jsonb(p) - 'is_active')::text, '|' order by p.id)) from public.profiles p) hs_nd, (select md5(s::text) from public.settings s where id = 1) cd;
-- Chỉ trong giao dịch này: không chạy trigger (chốt chặn xóa). Tự hết hiệu lực khi giao dịch kết thúc. Không CASCADE: sót bảng nào thì báo lỗi.
set local session_replication_role = replica;
truncate public.customer_groups, public.customers, public.products, public.product_costs, public.group_prices, public.promises, public.orders,
  public.order_lines, public.order_line_costs, public.order_expenses, public.order_adjustments, public.monthly_expenses, public.month_closes,
  public.receivables, public.delivery_reversals, public.return_shippings, public.returned_goods, public.payments, public.deposit_uses,
  public.credit_releases, public.refunds, public.payment_allocations, public.contacts, public.balance_checks, public.cash_checks, public.audit_log
  restart identity;
set local session_replication_role = origin;
update public.profiles set is_active = false where id in (select id from xoa_tk) and is_active;   -- có trigger, nên việc tắt được ghi nhật ký
do $xoa$
declare g record;
begin
  select * into g from xoa_giu;
  if (g.tk, g.hs, g.lcp, g.sl, g.cd) is distinct from ((select count(*) from auth.users), (select count(*) from public.profiles),
      (select count(*) from public.expense_categories), (select count(*) from public.backup_log), (select md5(s::text) from public.settings s where id = 1)) then
    raise exception 'HH86_XOA_LECH: phần phải giữ đã đổi';
  end if;
  if g.hs_nd is distinct from (select md5(string_agg((to_jsonb(p) - 'is_active')::text, '|' order by p.id)) from public.profiles p)
     or exists (select 1 from public.profiles p where p.is_active <> (p.id not in (select id from xoa_tk))) then
    raise exception 'HH86_XOA_LECH: hồ sơ sau khi tắt không đúng 1 chủ đang bật và 2 tài khoản thử đã tắt';
  end if;
end $xoa$;
commit;
