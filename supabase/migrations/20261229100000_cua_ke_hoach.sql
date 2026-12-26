-- Cửa cho kênh KẾ HOẠCH KINH DOANH (PTKD) đọc số, CHỈ ĐỌC (27/12/2026; docs/cua-duet.md mục 1, 5, 7 câu 1 tới 3, mục 9). Chưa chạy lên đâu.
-- Trả các TỔNG mà app đang hiện. Theo khách thì chỉ mã KH-số hoặc tên gọi tắt. Không tên thật, số điện thoại, địa chỉ, ghi chú, giá vốn, lương, tên xưởng.
-- Vai trò riêng, công tắc riêng (mặc định TẮT), nhật ký và giới hạn riêng; không đụng phần chăm khách.
-- Không đổi đơn, tiền, nợ, kho. Cần 20261225200000 (tên gọi tắt, vai trò trợ lý) và phần kho, nhà cung cấp.

-- 1. Vai trò "trợ lý kế hoạch" ------------------------------------------------------------------------------------------
-- my_role() trả về TRỐNG như vai trò trợ lý chăm khách: mọi bảng và mọi hàm đang có đều từ chối nó. Hàm riêng hỏi private.is_plan_assistant().
insert into public.roles (code) values ('assistant_plan') on conflict (code) do nothing;
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active and p.role not in ('assistant', 'assistant_plan')
$$;
create function private.is_plan_assistant() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.role = 'assistant_plan')
$$;

-- 2. Công tắc, mặc định TẮT ---------------------------------------------------------------------------------------------
alter table public.settings add column plan_share_on boolean not null default false;
comment on column public.settings.plan_share_on is 'Cho kênh kế hoạch kinh doanh đọc các số tổng qua cửa. Mặc định tắt. Chỉ chủ bật.';

-- 3. Nhật ký gọi: lúc nào, được hay bị từ chối, mấy dòng. Không tên khách, không số tiền ------------------------------------
create table public.plan_calls (
  id         bigint generated always as identity primary key,
  called_at  timestamptz not null default now(),
  result     text not null check (result in ('ok', 'dang_tat', 'qua_gioi_han')),
  row_count  integer not null default 0,
  created_by uuid default auth.uid()
);
create index plan_calls_at_idx on public.plan_calls (called_at desc);
comment on table public.plan_calls is 'Nhật ký mỗi lần kênh kế hoạch kinh doanh đọc số qua cửa. Không ghi tên khách, không ghi số tiền.';
alter table public.plan_calls enable row level security;
revoke all on table public.plan_calls from public, anon, authenticated;
revoke all on sequence public.plan_calls_id_seq from public, anon, authenticated;
create trigger a_block_delete before delete on public.plan_calls for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.plan_calls for each statement execute function private.block_delete();
create trigger a_block_update before update on public.plan_calls for each row execute function private.audit_log_readonly();

-- Sao lưu: thêm bảng vào danh sách ĐANG CÓ (không chép đè cả hàm).
do $$
declare d text; m text;
begin
  select replace(pg_get_functiondef('public.hh86_sao_luu_xuat()'::regprocedure), chr(13), '') into d;
  m := replace(d, '''assistant_calls'', ', '''assistant_calls'', ''plan_calls'', ');
  if m = d or (length(m) - length(d)) <> length('''plan_calls'', ') then
    raise exception 'HH86_SAO_LUU: không tìm thấy đúng một chỗ để thêm bảng';
  end if;
  execute m;
end $$;

-- 4. Hàm đọc số ---------------------------------------------------------------------------------------------------------
-- Cách tính lấy đúng của app: nợ như L.todayCollect / L.debtSchedule (màn Hôm nay), đơn như L.deliveriesDue, tháng như private.month_figures,
-- kho như hh86_kho_con_ban, nợ xưởng như màn Nợ NCC. Bài thử supabase/tests/cua_ke_hoach so từng số với chính mã app.
create function private.ke_hoach_so() returns json
language sql stable security definer set search_path = '' as $$
  with d as (select private.vn_today() as nay),
  no as (
    select b.customer_id, b.due_on, b.total_outstanding as tien from public.receivable_balances b where b.total_outstanding > 0
  ), khach as (
    select no.customer_id, sum(no.tien) as tong, min(no.due_on) as han, h.hen,
           coalesce(sum(no.tien) filter (where no.due_on < d.nay), 0) as qua, count(*) filter (where no.due_on < d.nay) as so_qua, min(no.due_on) filter (where no.due_on < d.nay) as tu
      from no cross join d
      left join lateral (select c.promised_pay_on as hen from public.contacts c where c.customer_id = no.customer_id and c.promised_pay_on is not null
                          order by c.contacted_at desc, c.id limit 1) h on true
     group by no.customer_id, h.hen
  ), qua as (   -- khách quá hạn; mã khách đặt kiểu khác có thể chứa tên nên không đưa ra
    select k.qua, k.so_qua, k.tu, case when c.code ~ '^KH-?[0-9]{1,6}$' then c.code end as ma,
           case when private.cs_bo_dau(btrim(c.nickname)) <> private.cs_bo_dau(btrim(c.name)) then c.nickname end as ten_goi
      from khach k join public.customers c on c.id = k.customer_id where k.qua > 0
  ), don as (
    select o.delivery_on as ngay from public.orders o where o.status = 'confirmed'
  ), thu as (
    select coalesce(sum(p.amount) filter (where p.status = 'confirmed' and not p.is_deposit), 0) as tra, coalesce(sum(p.amount) filter (where p.status = 'confirmed' and p.is_deposit), 0) as coc,
           coalesce(sum(p.amount) filter (where p.status = 'pending'), 0) as cho
      from public.payments p, d where p.paid_on = d.nay
  ), thang as (select private.month_figures((select nay from d)) as f),
  giao as (
    select o.id from public.orders o, d where o.status = 'delivered' and private.order_month(o.delivered_at, o.delivery_on) = date_trunc('month', d.nay)::date
  ), kg as (
    select coalesce(sum(x.q), 0) as kg from (
      select l.sku, l.qty_ordered as q from public.order_lines l join giao g on g.id = l.order_id where l.removed_at is null
      union all
      select a.sku, a.qty_change from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id join giao g on g.id = l.order_id where a.status = 'approved'
    ) x join public.products p on p.sku = x.sku and p.base_unit = 'kg'
  ), kho as (
    select p.name, p.base_unit, private.stock_balance(s.sku) as ton,
           (select coalesce(sum(l.qty_ordered), 0) from public.order_lines l join public.orders o on o.id = l.order_id where l.sku = s.sku and l.removed_at is null and o.status = 'confirmed') as dat, s.sku
      from public.stock_products s join public.products p on p.sku = s.sku
  ), xuong as (
    select private.supplier_balance(s.id) as no, private.supplier_waiting(s.id) as cho from public.suppliers s
  )
  select json_build_object(
    'luc', now(), 'ngay', (select nay from d),
    'no', json_build_object(
      'tong', (select coalesce(sum(tong), 0) from khach), 'so_khach', (select count(*) from khach),
      'qua_han', (select coalesce(sum(qua), 0) from qua), 'khach_qua_han', (select count(*) from qua),
      'den_han_7_ngay', (select coalesce(sum(tong), 0) from khach, d where case when hen >= nay then hen else han end between nay and nay + 7),
      'qua_han_theo_khach', (select coalesce(json_agg(json_build_object('ma', z.ma, 'ten_goi', z.ten_goi, 'tien', z.qua, 'so_khoan', z.so_qua, 'tu_ngay', z.tu) order by z.qua desc, z.ma, z.ten_goi), '[]'::json)
                               from (select * from qua where ma is not null or ten_goi is not null order by qua desc, ma, ten_goi limit 10) z),
      'khach_chua_co_ma', (select count(*) from qua where ma is null and ten_goi is null)),
    'don', (select json_build_object('hom_nay', count(*) filter (where ngay = nay), 'ngay_mai', count(*) filter (where ngay = nay + 1), 'tre', count(*) filter (where ngay < nay),
              'sau_do', count(*) filter (where ngay > nay + 1), 'chua_hen_ngay', count(*) filter (where ngay is null), 'tong', count(*)) from don, d),
    'thu', (select json_build_object('khach_tra', tra, 'coc', coc, 'cho_xac_nhan', cho) from thu),
    'thang', (select json_build_object('thang', f->>'month', 'doanh_thu', f->'revenue', 'so_don', f->'orders_count', 'kg', round(kg.kg, 3), 'lai', f->'profit_after',
                -- lai_thuc = "Lãi/lỗ thực" của app: trừ thêm chi phí chung (chủ chốt 27/12/2026: hiện cả hai số). so_khoan_chung = 0 thì tháng chưa ghi chi phí chung.
                'lai_thuc', f->'net', 'so_khoan_chung', (select count(*) from public.monthly_expenses e, d where e.month = date_trunc('month', d.nay)::date),
                'dong_thieu_gia_von', f->'missing_cost_lines', 'don_chua_duyet_lai', f->'unapproved_orders') from thang, kg),
    'kho', (select coalesce(json_agg(json_build_object('ten', name, 'don_vi', base_unit, 'ton', ton, 'dat', dat, 'con_ban', ton - dat) order by sku), '[]'::json) from kho),
    'xuong', (select json_build_object('tong_no', coalesce(sum(greatest(no, 0)), 0), 'tra_truoc', coalesce(sum(greatest(-no, 0)), 0), 'lo_chua_co_gia', coalesce(sum(cho), 0)) from xuong),
    'tu_kiem', null)   -- kết quả tự kiểm đêm chưa được lưu ở máy chủ (docs/cua-duet.md mục 1): không có thì nói không có
$$;

create function public.hh86_ke_hoach_doc() returns json
language plpgsql volatile security definer set search_path = '' as $$
declare n integer; r json;
begin
  if not private.is_plan_assistant() then raise exception 'HH86_NOT_ALLOWED'; end if;
  perform pg_advisory_xact_lock(hashtextextended('hh86_ke_hoach', 0));
  select count(*) into n from public.plan_calls where called_at >= private.vn_day_start();
  if n >= 100 then
    if n = 100 then insert into public.plan_calls (result) values ('qua_gioi_han'); end if;   -- chỉ ghi lần vượt đầu tiên
    return json_build_object('loi', 'qua_gioi_han');
  end if;
  if not (select s.plan_share_on from public.settings s where s.id = 1) then
    insert into public.plan_calls (result) values ('dang_tat');
    return json_build_object('loi', 'dang_tat');
  end if;
  r := private.ke_hoach_so();
  insert into public.plan_calls (result, row_count) values ('ok', json_array_length(r->'no'->'qua_han_theo_khach') + json_array_length(r->'kho'));
  return r;
end $$;

-- 5. Phía app, CHỈ CHỦ: xem công tắc và nhật ký, bật tắt -------------------------------------------------------------------
create function public.hh86_ke_hoach() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  return json_build_object('bat', (select s.plan_share_on from public.settings s where s.id = 1),
    'so_goi_hom_nay', (select count(*) from public.plan_calls c where c.called_at >= private.vn_day_start()),
    'goi', (select coalesce(json_agg(json_build_object('luc', c.called_at, 'ket_qua', c.result, 'so_dong', c.row_count) order by c.id desc), '[]'::json)
              from (select * from public.plan_calls order by id desc limit 20) c));
end $$;
create function public.hh86_ke_hoach_cong_tac(p_bat boolean) returns json
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_bat is null or not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  update public.settings set plan_share_on = p_bat where id = 1 and plan_share_on <> p_bat;
  return (select json_build_object('bat', s.plan_share_on) from public.settings s where s.id = 1);
end $$;

-- 6. Quyền --------------------------------------------------------------------------------------------------------------
revoke all on function private.is_plan_assistant(), private.ke_hoach_so() from public, anon, authenticated;
revoke all on function public.hh86_ke_hoach_doc(), public.hh86_ke_hoach(), public.hh86_ke_hoach_cong_tac(boolean) from public, anon;
grant execute on function public.hh86_ke_hoach_doc(), public.hh86_ke_hoach(), public.hh86_ke_hoach_cong_tac(boolean) to authenticated;
