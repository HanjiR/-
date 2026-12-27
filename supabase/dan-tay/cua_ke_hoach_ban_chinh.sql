-- CHỈ DÀNH CHO BẢN CHÍNH (project "HH86 chính thức", DỮ LIỆU THẬT). Thêm cửa cho kênh kế hoạch kinh doanh (PTKD) đọc số. Công tắc mặc định TẮT.
-- CHƯA ĐƯỢC DÁN: chỉ dán khi chủ đã gõ "duyệt" riêng cho đúng tệp này. Cách làm và cách đọc kết quả: cua_ke_hoach.md.
-- Chỉ dán sau khi bản thử đã chạy ổn, và bản chính vừa sao lưu xong. Thứ tự: tệp này trước, app mới sau.
-- Cách làm: chép NGUYÊN tệp, dán vào SQL Editor của project "HH86 chính thức" (một tab mới, còn trống), vai "postgres", bấm Run một lần.
-- Không sửa, không xóa dòng dữ liệu nào đang có.
-- Nhầm máy chủ, chạy lần hai, hoặc lỗi giữa chừng: tự dừng, cả tệp không đổi gì.
-- TỆP DO MÁY DỰNG, KHÔNG sửa tay. Dựng lại: bash supabase/tests/dan_tay_cua/chay.sh --ghi
begin;
set local lock_timeout = '10s';
create temp table hh86_len_mig (so text primary key, ten text not null, noi_dung text not null, da_co boolean) on commit drop;
create temp table hh86_len_cot (bang text, cot text) on commit drop;
create temp table hh86_len_dong (bang text, ma text) on commit drop;

-- Các migration, nguyên văn từng chữ như supabase/migrations.
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261229100000', 'cua_ke_hoach', $hh86_mig$-- Cửa cho kênh KẾ HOẠCH KINH DOANH (PTKD) đọc số, CHỈ ĐỌC (27/12/2026; docs/cua-duet.md mục 1, 5, 7 câu 1 tới 3, mục 9). Chưa chạy lên đâu.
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
$hh86_mig$);

do $len$
declare
  ma_ban_thu   constant text := '7709921036448056681';   -- mã máy chủ của bản thử, cùng số với supabase/nhap-so/xoa_ban_thu.sql
  ma_ban_chinh constant text := '7720368535670470033';   -- mã máy chủ của bản chính
  ma_day  text := (select system_identifier::text from pg_control_system());
  -- Hàm đang có mà migration sẽ thay: mã băm được phép trước khi áp (2 hàm).
  ham_truoc constant jsonb := '{"hh86_sao_luu_xuat()":["cd3cee5f14c427b6b3a2389a074582e6","533a3b94655c624129fac313042c7278"],"private.my_role()":["d31a7f5a1b5a20d465d2d822cec69086","118ccc809a106f73649efba73f58f795"]}';
  -- Mọi hàm mới hoặc đã đổi: mã băm phải có sau khi áp (7 hàm).
  ham_sau constant jsonb := '{"hh86_ke_hoach()":"1c3a8e3f5cf25f655cfd5cca5d4e06f9","hh86_ke_hoach_cong_tac(boolean)":"f15f63a65b5ee60b93bdd73a92cd3664","hh86_ke_hoach_doc()":"9492307654152c673664830e0816765a","hh86_sao_luu_xuat()":"533a3b94655c624129fac313042c7278","private.is_plan_assistant()":"ed28f09fbcc87ce55f607570957eebc2","private.ke_hoach_so()":"3b547f6492066d9e162fd02a5327026e","private.my_role()":"118ccc809a106f73649efba73f58f795"}';
  -- Bảng đang có được migration thêm dòng (vai trò, cài đặt, nhật ký…). Bảng khác không được thêm, sửa, mất dòng nào.
  duoc_them constant text[] := '{audit_log,roles}';
  la text; b record; m record; so_moi int := 0; so_cu int := 0; truoc jsonb; sau jsonb; kiem0 jsonb; kiem1 jsonb; bo text[]; mat bigint; them bigint;
begin
  if ma_day is distinct from ma_ban_chinh then
    raise exception 'HH86_LEN_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH%. Đã dừng, chưa đổi gì.', case when ma_day = ma_ban_thu then ', ĐÂY LÀ BẢN THỬ' else '' end;
  end if;
  if current_user <> 'postgres' then
    raise exception 'HH86_LEN_SAI_VAI: hãy chọn vai "postgres" trong SQL Editor rồi chạy lại. Đã dừng, chưa đổi gì.';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise exception 'HH86_LEN_KHONG_CO_SO: không thấy sổ migration. Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  select string_agg(x, ', ' order by x) into la from unnest('{20261204144726,20261204144731,20261204144735,20261204145614,20261204190000,20261205100000,20261205120000,20261205140000,20261205160000,20261205170000,20261205180000,20261205190000,20261206100000,20261206120000,20261206140000,20261206160000,20261206180000,20261206200000,20261206220000,20261206230000,20261207000000,20261207100000,20261207120000,20261207140000,20261211100000,20261214100000,20261214200000,20261214300000,20261214400000,20261214500000,20261214600000,20261214700000,20261214800000,20261214900000,20261214950000,20261214960000,20261214970000,20261214980000,20261215100000,20261215200000,20261215300000,20261216100000,20261216200000,20261216300000,20261216400000,20261216500000,20261216600000,20261216700000,20261216800000,20261216900000,20261217100000,20261218100000,20261218200000,20261218300000,20261218400000,20261218500000,20261218700000,20261218800000,20261218900000,20261219100000,20261219200000,20261219300000,20261219400000,20261220100000,20261220200000,20261221100000,20261222100000,20261222200000,20261222300000,20261222400000,20261222500000,20261222600000,20261222650000,20261222700000,20261222800000,20261222900000,20261222950000,20261222980000,20261223100000,20261224100000,20261224200000,20261224300000,20261224400000,20261225100000,20261225200000,20261225300000,20261225400000,20261226100000,20261227100000,20261227200000,20261227300000,20261228000000,20261228100000,20261228200000,20261228250000,20261228300000,20261228350000,20261228400000,20261228410000,20261228420000,20261228450000,20261228460000,20261228470000}'::text[]) x where not exists (select 1 from supabase_migrations.schema_migrations s where s.version = x);
  if la is not null then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ thiếu migration phải có trước tệp này: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;
  select string_agg(s.version, ', ' order by s.version) into la from supabase_migrations.schema_migrations s
   where s.version > '20261228470000' and not exists (select 1 from pg_temp.hh86_len_mig x where x.so = s.version);
  if la is not null then
    raise exception 'HH86_LEN_CO_BAN_LA: sổ có migration không nằm trong tệp này: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;
  update pg_temp.hh86_len_mig x set da_co = exists (select 1 from supabase_migrations.schema_migrations s where s.version = x.so);
  if not exists (select 1 from pg_temp.hh86_len_mig where not da_co) then
    raise exception 'HH86_LEN_DA_DU: BẢN CHÍNH ĐÃ CÓ ĐỦ, không cần chạy lại. Lần này không đổi gì.';
  end if;

  -- Giữ mọi bảng trong lúc làm, để số trước và sau so được với nhau.
  begin
    for b in select c.oid::regclass as ten from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname loop
      execute format('lock table %s in access exclusive mode', b.ten);
    end loop;
  exception when lock_not_available or deadlock_detected then
    raise exception 'HH86_LEN_DANG_BAN: đang có người dùng app. Đã dừng, chưa đổi gì. Chờ một phút rồi bấm Run lại.';
  end;
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each(ham_truoc) k
    left join pg_proc p on p.oid = to_regprocedure(k.key)
   where (p.oid is not null and not k.value ? md5(replace(p.prosrc, chr(13), '')))
      or (p.oid is null and not exists (select 1 from pg_temp.hh86_len_mig where da_co));
  if la is not null then
    raise exception 'HH86_LEN_KHAC_HAM: hàm trên máy chủ khác bản trong repo: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;

  -- Số trước khi áp.
  insert into pg_temp.hh86_len_cot select c.relname, a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r';
  for b in select distinct bang from pg_temp.hh86_len_cot loop
    execute format('insert into pg_temp.hh86_len_dong select %L, md5(to_jsonb(t)::text) from public.%I t', b.bang, b.bang);
  end loop;
  truoc := jsonb_build_object('don', (select count(*) from public.orders), 'tien_don', (select coalesce(sum(grand_total), 0) from public.orders), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances),
    'so_thu', (select count(*) from public.payments), 'tien_thu', (select coalesce(sum(amount), 0) from public.payments), 'khach', (select count(*) from public.customers));
  if to_regprocedure('public.hh86_tu_kiem()') is not null then kiem0 := public.hh86_tu_kiem(); end if;
  if kiem0 ->> 'ket_qua' is distinct from 'dat' then
    select string_agg(k.key || ' ' || coalesce(k.value ->> 'ket_qua', '?'), ', ' order by k.key) into la from jsonb_each(kiem0 -> 'dieu') k where k.value ->> 'ket_qua' is distinct from 'dat';
    raise exception 'HH86_LEN_TU_KIEM_TRUOC: tự kiểm trên bản chính chưa đạt từ trước khi lên: %. Đã dừng, chưa đổi gì, báo lại để xem.', coalesce(la, 'kết quả chung');
  end if;

  for m in select * from pg_temp.hh86_len_mig order by so loop
    if m.da_co then so_cu := so_cu + 1; continue; end if;
    begin
      execute replace(m.noi_dung, chr(13), '');   -- bỏ kiểu xuống dòng của Windows
    exception when others then
      raise exception 'HH86_LEN_LOI: lỗi ở migration %_%: % (%). Đã hủy cả tệp, chưa đổi gì, báo lại để xem.', m.so, m.ten, sqlerrm, sqlstate;
    end;
    insert into supabase_migrations.schema_migrations (version, name) values (m.so, m.ten);
    so_moi := so_moi + 1;
  end loop;

  -- Kiểm lại trước khi lưu. Sai một điều thì hủy hết.
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each_text(ham_sau) k left join pg_proc p on p.oid = to_regprocedure(k.key)
   where p.oid is null or md5(replace(p.prosrc, chr(13), '')) <> k.value;
  if la is not null then
    raise exception 'HH86_LEN_HAM_MOI_SAI: hàm sau khi áp không đúng bản trong repo: %. Đã hủy, chưa đổi gì. Chép lại NGUYÊN tệp rồi thử lại.', la;
  end if;
  for b in select c.bang from pg_temp.hh86_len_cot c group by c.bang order by c.bang loop
    select coalesce(array_agg(a.attname::text), '{}') into bo from pg_attribute a
     where a.attrelid = to_regclass(format('public.%I', b.bang)) and a.attnum > 0 and not a.attisdropped and not exists (select 1 from pg_temp.hh86_len_cot c where c.bang = b.bang and c.cot = a.attname);
    execute format('with cu as (select ma from pg_temp.hh86_len_dong where bang = %L), moi as (select md5((to_jsonb(t) - $1)::text) ma from public.%I t)
      select (select count(*) from (select ma from cu except all select ma from moi) x), (select count(*) from (select ma from moi except all select ma from cu) x)', b.bang, b.bang) into mat, them using bo;
    if mat > 0 or (them > 0 and not b.bang = any (duoc_them)) then
      raise exception 'HH86_LEN_DU_LIEU_DOI: bảng % có % dòng cũ bị đổi, % dòng lạ. Đã hủy, chưa đổi gì, báo lại để xem.', b.bang, mat, them;
    end if;
  end loop;
  sau := jsonb_build_object('don', (select count(*) from public.orders), 'tien_don', (select coalesce(sum(grand_total), 0) from public.orders), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances),
    'so_thu', (select count(*) from public.payments), 'tien_thu', (select coalesce(sum(amount), 0) from public.payments), 'khach', (select count(*) from public.customers));
  if sau is distinct from truoc then
    raise exception 'HH86_LEN_SO_LECH: tổng nợ, số đơn hoặc số thu trước và sau không bằng nhau. Đã hủy, chưa đổi gì, báo lại để xem.';
  end if;
  kiem1 := public.hh86_tu_kiem();
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each(kiem0 -> 'dieu') k where k.value ->> 'ket_qua' = 'dat' and kiem1 -> 'dieu' -> k.key ->> 'ket_qua' is distinct from 'dat';
  if la is not null then
    raise exception 'HH86_LEN_TU_KIEM_HONG: trước khi áp tự kiểm đạt, sau khi áp không đạt ở: %. Đã hủy, chưa đổi gì, báo lại để xem.', la;
  end if;
  -- Tồn kho (B1), nợ nhà cung cấp (A13) phải đạt ngay sau khi áp (chủ DUYỆT 26/12/2026).
  if so_moi > 0 then
    select string_agg(k || ' ' || coalesce(kiem1 -> 'dieu' -> k ->> 'ket_qua', 'không có'), ', ' order by k) into la from unnest(array['A13', 'B1']) k where kiem1 -> 'dieu' -> k ->> 'ket_qua' is distinct from 'dat';
    if la is not null then
      raise exception 'HH86_LEN_KHO_NCC_HONG: tự kiểm tồn kho (B1) hoặc nợ nhà cung cấp (A13) không đạt sau khi áp: %. Đã hủy, chưa đổi gì, báo lại để xem.', la;
    end if;
  end if;
  if kiem1 ->> 'ket_qua' is distinct from 'dat' then
    select string_agg(k.key || ' ' || coalesce(k.value ->> 'ket_qua', '?'), ', ' order by k.key) into la from jsonb_each(kiem1 -> 'dieu') k where k.value ->> 'ket_qua' is distinct from 'dat';
    raise exception 'HH86_LEN_TU_KIEM_HONG: sau khi áp tự kiểm không đạt: %. Đã hủy, chưa đổi gì, báo lại để xem.', coalesce(la, 'kết quả chung');
  end if;
  -- Ba tổng tiền đã so bằng nhau ở trên; không đưa số tiền thật ra bảng, vì bảng này được chụp gửi đi.
  truoc := truoc || '{"no": "(không hiện)", "tien_don": "(không hiện)", "tien_thu": "(không hiện)"}'; sau := sau || '{"no": "(không hiện)", "tien_don": "(không hiện)", "tien_thu": "(không hiện)"}';
  perform set_config('hh86.len_ban_chinh', jsonb_build_object('kho', (select string_agg(case kiem1 -> 'dieu' -> k ->> 'ket_qua' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, ' / ' order by tt) from unnest(array['B1', 'A13']) with ordinality u(k, tt)), 'truoc', truoc, 'sau', sau, 'moi', so_moi, 'cu', so_cu, 'kiem0', kiem0 ->> 'ket_qua', 'kiem1', kiem1 ->> 'ket_qua',
    'ds_cu', (select string_agg(so || '_' || ten, ', ' order by so) from pg_temp.hh86_len_mig where da_co))::text, false);   -- giữ tới câu cuối, sau khi đã lưu
end $len$;
notify pgrst, 'reload schema';
commit;

-- Bảng kết quả (SQL Editor chỉ hiện câu cuối này). Không có tên khách.
with k as (select d, d -> 'truoc' t, d -> 'sau' s from (select current_setting('hh86.len_ban_chinh')::jsonb d) x)
select b.muc as "Mục", b.truoc as "Trước", b.sau as "Sau", b.kl as "Kết luận"
  from k, lateral (
    select 1 tt, 'KẾT QUẢ, BẢN CHÍNH' muc, null truoc, null sau, case when (select count(*) from supabase_migrations.schema_migrations where version > '20261228470000') = 1 then 'ĐÃ LÊN ĐỦ' else 'CHƯA ĐỦ' end kl
    union all select 2, 'Migration vừa thêm / có sẵn', d ->> 'cu', (1)::text, 'Thêm ' || (d ->> 'moi') || coalesce('. Có sẵn, bỏ qua: ' || (d ->> 'ds_cu'), '')
    union all select 2 + v.tt, v.ten, t ->> v.k, s ->> v.k, case when t -> v.k = s -> v.k then 'Bằng nhau' else 'KHÁC NHAU' end
      from (values (1, 'Tổng nợ khách (đồng)', 'no'), (2, 'Số đơn', 'don'), (3, 'Tổng tiền đơn (đồng)', 'tien_don'), (4, 'Số lần thu', 'so_thu'), (5, 'Tổng tiền thu (đồng)', 'tien_thu'), (6, 'Số khách', 'khach')) v(tt, ten, k)
    union all select 9, 'Dữ liệu cũ, mọi bảng', null, null, 'Giữ nguyên từng dòng'
    union all select 10, 'Tự kiểm', case d ->> 'kiem0' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' when 'khong_kiem_duoc' then 'Không kiểm được' else 'Chưa có' end,
      case d ->> 'kiem1' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, case when d ->> 'kiem1' = 'dat' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
    union all select 11, 'Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)', null, d ->> 'kho', case when d ->> 'kho' = 'Đạt / Đạt' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
  ) b
 order by b.tt;
