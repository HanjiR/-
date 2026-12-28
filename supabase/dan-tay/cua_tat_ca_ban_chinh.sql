-- CHỈ DÀNH CHO BẢN CHÍNH (project "HH86 chính thức", DỮ LIỆU THẬT). Thêm cửa đọc số cho kênh PTKD và đơn nháp chờ duyệt cho hai kênh PTKD, check-hh86-app. Công tắc mặc định TẮT.
-- CHƯA ĐƯỢC DÁN: chỉ dán khi chủ đã gõ "duyệt" riêng cho đúng tệp này. Cách làm và cách đọc kết quả: cua_tat_ca.md.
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
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261229200000', 'cua_ke_hoach_don_nhap', $hh86_mig$-- Cửa kế hoạch, phần 2: ĐƠN NHÁP (27/12/2026; docs/cua-duet.md mục 2, 9.4). Chưa chạy lên đâu.
-- Kênh kế hoạch kinh doanh (PTKD) gửi được NHÁP đơn. Nháp không phải đơn: không nợ, không tiền, không lãi, không kho, không số đơn.
-- Chủ bấm Duyệt trong app thì mở màn Nhập đơn đã điền sẵn; bấm Lưu đơn mới có đơn, qua đúng đường và đúng chốt đang có. Một nháp ra nhiều nhất một đơn.
-- Kênh không ghi thu, giao, hủy, đổi giá, sửa khách, không tự duyệt. Công tắc riêng, mặc định TẮT. Cần 20261229100000.

-- 1. Công tắc riêng: đang bật đọc số thì dán tệp này vẫn CHƯA mở đường gửi nháp ----------------------------------------------
alter table public.settings add column plan_draft_on boolean not null default false;
comment on column public.settings.plan_draft_on is 'Cho kênh kế hoạch kinh doanh gửi đơn nháp chờ chủ duyệt. Mặc định tắt; chỉ có tác dụng khi plan_share_on cũng bật. Chỉ chủ bật.';

-- Chỉ HAI kênh được gửi nháp (chủ yêu cầu 27/12/2026): PTKD (vai trò assistant_plan) và check-hh86-app (vai trò mới assistant_check). Kênh lấy từ tài khoản
-- đang gọi, không lấy từ lời kênh tự khai; vai trò khác, kể cả trợ lý chăm khách, bị từ chối. assistant_check không đọc được số tổng.
insert into public.roles (code) values ('assistant_check') on conflict (code) do nothing;
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active and p.role not in ('assistant', 'assistant_plan', 'assistant_check')
$$;
create function private.plan_channel() returns text
language sql stable security definer set search_path = '' as $$
  select case p.role when 'assistant_plan' then 'ptkd' when 'assistant_check' then 'check_app' end from public.profiles p where p.id = auth.uid() and p.is_active
$$;

-- 2. Bảng nháp ----------------------------------------------------------------------------------------------------------
-- Trống nghĩa là "chưa nói tới", app và chủ điền sau; máy chủ không đoán. lines: [{"sku", "unit", "qty", "price"}], qty và price có thể trống.
create table public.order_drafts (
  id           uuid primary key default gen_random_uuid(),
  draft_no     bigint generated always as identity unique,
  req_id       uuid not null unique,
  channel      text not null check (channel in ('ptkd', 'check_app')),
  customer_id  uuid references public.customers (id),
  lines        jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 20),
  deliver_on   date,
  said         text not null check (length(said) between 1 and 1000),
  note         text check (length(note) between 1 and 500),
  replaces     uuid unique references public.order_drafts (id),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'dropped', 'replaced')),
  decided_by   uuid references public.profiles (id),
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  seen_at      timestamptz,
  check ((status in ('approved', 'dropped')) = (decided_by is not null)),
  check ((status = 'pending') = (decided_at is null)),
  check (replaces <> id)
);
create index order_drafts_customer_idx on public.order_drafts (customer_id, created_at desc);
create index order_drafts_decided_by_idx on public.order_drafts (decided_by);
comment on column public.order_drafts.seen_at is 'Lúc chủ xem dòng này trong mục "Agent đã ghi", hoặc bấm Duyệt, Bỏ. Trống = còn mới. Ghi một lần, không đổi lại.';
comment on table public.order_drafts is 'Đơn nháp kênh kế hoạch gửi. Không phải đơn, không tính vào số nào. approved = chủ đã lưu thành đơn (orders.from_draft_id). Quá 7 ngày còn pending = hết hạn.';
alter table public.order_drafts enable row level security;
revoke all on table public.order_drafts from public, anon, authenticated;
revoke all on sequence public.order_drafts_draft_no_seq from public, anon, authenticated;
create trigger a_block_delete before delete on public.order_drafts for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.order_drafts for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.order_drafts for each row execute function private.stamp_created();
create trigger z_audit after insert or update on public.order_drafts for each row execute function private.audit();
-- Nội dung nháp đã nhận thì không sửa được; chỉ đổi trạng thái, và chỉ từ "đang chờ".
create function private.order_drafts_keep() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.id, new.draft_no, new.req_id, new.channel, new.customer_id, new.lines, new.deliver_on, new.said, new.note, new.replaces) is distinct from
     (old.id, old.draft_no, old.req_id, old.channel, old.customer_id, old.lines, old.deliver_on, old.said, old.note, old.replaces) then raise exception 'HH86_FIELD_NOT_ALLOWED'; end if;
  if old.seen_at is not null and new.seen_at is distinct from old.seen_at then raise exception 'HH86_FIELD_NOT_ALLOWED'; end if;
  if new.status <> old.status and old.status <> 'pending' then raise exception 'HH86_DA_XU_LY'; end if;
  return new;
end $$;
create trigger c_keep before update on public.order_drafts for each row execute function private.order_drafts_keep();

-- Nhật ký gọi: thêm cột "việc" và "kênh". Dòng cũ đều là PTKD đọc số.
alter table public.plan_calls add column channel text not null default 'ptkd' check (channel in ('ptkd', 'check_app'));
alter table public.plan_calls alter column channel set default coalesce(private.plan_channel(), 'ptkd');
alter table public.plan_calls add column fn text not null default 'doc' check (fn in ('doc', 'tim', 'gui', 'xem'));
alter table public.plan_calls drop constraint plan_calls_result_check;
alter table public.plan_calls add constraint plan_calls_result_check check (length(result) between 1 and 40);
comment on table public.plan_calls is 'Nhật ký mỗi lần kênh kế hoạch kinh doanh gọi cửa: đọc số, tìm khách, gửi nháp, xem nháp. Không ghi tên khách, không ghi số tiền.';

-- 3. Nối đơn với nháp ----------------------------------------------------------------------------------------------------
-- Cột chỉ được ghi lúc tạo đơn, chỉ chủ. Đơn lưu dở (còn 'draft') chưa giữ nháp; xác nhận hoặc giao rồi thì nháp thành 'approved', hủy đơn về sau cũng không mở lại.
alter table public.orders add column from_draft_id uuid references public.order_drafts (id);
create unique index orders_from_draft_id_one on public.orders (from_draft_id) where status in ('confirmed', 'delivered');
create index orders_from_draft_id_idx on public.orders (from_draft_id) where from_draft_id is not null;
comment on column public.orders.from_draft_id is 'Đơn này lưu từ đơn nháp nào của kênh kế hoạch. Trống với mọi đơn nhập tay. Một nháp ra nhiều nhất một đơn.';
create function private.order_from_draft_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare d public.order_drafts;
begin
  if tg_op = 'UPDATE' then
    if new.from_draft_id is distinct from old.from_draft_id then raise exception 'HH86_FIELD_NOT_ALLOWED'; end if;
    return new;
  end if;
  if new.from_draft_id is null then return new; end if;
  if not private.has_role('owner') or new.status <> 'draft' then raise exception 'HH86_NOT_ALLOWED'; end if;
  select * into d from public.order_drafts where id = new.from_draft_id for share;
  if d.id is null then raise exception 'HH86_NOT_ALLOWED'; end if;
  if d.status <> 'pending' then raise exception 'HH86_DON_NHAP_XONG'; end if;
  if d.created_at <= now() - interval '7 days' then raise exception 'HH86_NHAP_HET_HAN'; end if;
  return new;
end $$;
create trigger a0_from_draft before insert or update of from_draft_id on public.orders for each row execute function private.order_from_draft_first();
-- Đơn rời trạng thái nháp, tức là chủ đã Lưu đơn xong: nháp thành "đã duyệt" trong CÙNG giao dịch. Nháp đã xong ở nơi khác thì cả lệnh bị hủy.
create function private.order_from_draft_done() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  update public.order_drafts set status = 'approved', decided_by = auth.uid(), decided_at = now(), seen_at = coalesce(seen_at, now()) where id = new.from_draft_id and status = 'pending';
  if not found then raise exception 'HH86_DON_NHAP_XONG'; end if;
  return new;
end $$;
create trigger y_from_draft before update on public.orders for each row
  when (new.from_draft_id is not null and old.status = 'draft' and new.status in ('confirmed', 'delivered')) execute function private.order_from_draft_done();

-- Sao lưu: thêm bảng vào danh sách ĐANG CÓ.
do $$
declare d text; m text;
begin
  select replace(pg_get_functiondef('public.hh86_sao_luu_xuat()'::regprocedure), chr(13), '') into d;
  m := replace(d, '''plan_calls'', ', '''plan_calls'', ''order_drafts'', ');
  if m = d or (length(m) - length(d)) <> length('''order_drafts'', ') then raise exception 'HH86_SAO_LUU: không tìm thấy đúng một chỗ để thêm bảng'; end if;
  execute m;
end $$;

-- 4. Hàm của kênh kế hoạch -----------------------------------------------------------------------------------------------
-- Đọc số: thêm số nháp đang chờ, để kênh nhắc chủ sau 1 ngày. Các số khác giữ nguyên (chỉ chèn thêm ở cuối).
do $$
declare d text; m text;
begin
  select replace(pg_get_functiondef('private.ke_hoach_so()'::regprocedure), chr(13), '') into d;
  m := replace(d, '''tu_kiem'', null)', '''tu_kiem'', null,
    ''don_nhap'', (select json_build_object(''cho'', count(*), ''qua_1_ngay'', count(*) filter (where z.created_at <= now() - interval ''1 day'')) from public.order_drafts z where z.status = ''pending'' and z.created_at > now() - interval ''7 days''))');
  if m = d or m like '%''don_nhap''%''don_nhap''%' then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ để thêm số nháp'; end if;
  execute m;
end $$;
-- Cửa chung của ba hàm dưới: chung hạn 100 lần mỗi ngày với đọc số; cần cả hai công tắc. Trống = được đi tiếp.
create function private.ke_hoach_cua(p_fn text) returns text
language plpgsql security definer set search_path = '' as $$
declare n integer; x text;
begin
  perform pg_advisory_xact_lock(hashtextextended('hh86_ke_hoach', 0));
  select count(*) into n from public.plan_calls where called_at >= private.vn_day_start();
  if n >= 100 then
    if n = 100 then insert into public.plan_calls (fn, result) values (p_fn, 'qua_gioi_han'); end if;
    return 'qua_gioi_han';
  end if;
  select case when not s.plan_share_on then 'dang_tat' when not s.plan_draft_on then 'nhap_dang_tat' end into x from public.settings s where s.id = 1;
  if x is not null then insert into public.plan_calls (fn, result) values (p_fn, x); end if;
  return x;
end $$;
-- Khách kênh này gọi tên được: mã đúng dạng KH-số, hoặc có tên gọi tắt. Không trả tên thật.
create function private.ke_hoach_khach() returns table (id uuid, ma text, ten_goi text)
language sql stable security definer set search_path = '' as $$
  select c.id, case when c.code ~ '^KH-?[0-9]{1,6}$' then c.code end, case when private.cs_bo_dau(btrim(c.nickname)) <> private.cs_bo_dau(btrim(c.name)) then c.nickname end from public.customers c
$$;

-- Tra mã: danh sách hàng đang bán (không giá), và tối đa 3 khách khớp tên chủ vừa nói (mã, tên gọi tắt, nhóm, ngày mua gần nhất).
-- Có dãy số dài thì không tìm: cửa này không dùng để dò số điện thoại.
create function public.hh86_ke_hoach_tim(p_ten text default null) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare tu_choi text; q text; ds json := '[]'; n integer := 0; an integer := 0;
begin
  if private.plan_channel() is null then raise exception 'HH86_NOT_ALLOWED'; end if;
  tu_choi := private.ke_hoach_cua('tim');
  if tu_choi is not null then return json_build_object('loi', tu_choi); end if;
  q := btrim(regexp_replace(private.cs_bo_dau(left(coalesce(p_ten, ''), 200)), '[^a-z0-9]+', ' ', 'g'));
  if q <> '' then
    if q !~ '^kh ?[0-9]{1,6}$' and (q ~ '[0-9][0-9 ]{2,}[0-9]' or length(regexp_replace(q, '[^a-z]', '', 'g')) < 2) then
      insert into public.plan_calls (fn, result) values ('tim', 'ten_khong_ro');
      return json_build_object('loi', 'ten_khong_ro');
    end if;
    with k as (
      select k.id, k.ma, k.ten_goi, g.name as nhom, x.ten, x.goi, x.code
        from private.ke_hoach_khach() k join public.customers c on c.id = k.id join public.customer_groups g on g.code = c.group_code
        cross join lateral (select btrim(regexp_replace(private.cs_bo_dau(c.name), '[^a-z0-9]+', ' ', 'g')) as ten, btrim(regexp_replace(coalesce(private.cs_bo_dau(k.ten_goi), ''), '[^a-z0-9]+', ' ', 'g')) as goi,
                                   regexp_replace(private.cs_bo_dau(coalesce(k.ma, '')), '[^a-z0-9]+', '', 'g') as code) x
    ), khop as (
      select k.*, q in (k.ten, k.goi) or replace(q, ' ', '') = k.code as dung from k
       where replace(q, ' ', '') = k.code
          or not exists (select 1 from unnest(string_to_array(q, ' ')) t where position(' ' || t in ' ' || k.ten || ' ' || k.goi) = 0)
    ), mua as (
      select khop.*, (select max(coalesce(o.delivery_on, (o.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date)) from public.orders o where o.customer_id = khop.id and o.status = 'delivered') as ngay from khop
    )
    select (select count(*) from mua where ma is not null or ten_goi is not null), (select count(*) from mua where ma is null and ten_goi is null),
           (select coalesce(json_agg(json_build_object('ma', z.ma, 'ten_goi', z.ten_goi, 'nhom', z.nhom, 'mua_gan_nhat', z.ngay, 'dung_ten', z.dung) order by z.dung desc, z.ngay desc nulls last, z.ma, z.ten_goi), '[]'::json)
              from (select * from mua where ma is not null or ten_goi is not null order by dung desc, ngay desc nulls last, ma, ten_goi limit 3) z)
      into n, an, ds;
  end if;
  insert into public.plan_calls (fn, result, row_count) values ('tim', 'ok', json_array_length(ds));
  return json_build_object('co_tim', q <> '', 'tong', n, 'chua_co_ma', an, 'khach', ds,
    'hang', (select coalesce(json_agg(json_build_object('ma', p.sku, 'ten', p.name, 'don_vi', p.base_unit) order by p.sku), '[]'::json) from public.products p where p.is_active));
end $$;

-- Một nháp, dạng cho kênh đọc lại: không tên thật, không giá của app; giá chỉ có khi chính kênh đã gửi.
create function private.ke_hoach_nhap_xem(p_id uuid) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('so', d.draft_no, 'luc', d.created_at, 'trang_thai', case when d.status = 'pending' and d.created_at <= now() - interval '7 days' then 'expired' else d.status end,
    'ma', k.ma, 'ten_goi', k.ten_goi, 'giao', d.deliver_on, 'thay_cho', (select r.draft_no from public.order_drafts r where r.id = d.replaces),
    'dong', (select json_agg(json_build_object('ma', l.x->>'sku', 'ten', p.name, 'don_vi', l.x->>'unit', 'so_luong', l.x->'qty', 'gia', l.x->'price') order by l.i)
               from jsonb_array_elements(d.lines) with ordinality l(x, i) join public.products p on p.sku = l.x->>'sku'))
    from public.order_drafts d left join private.ke_hoach_khach() k on k.id = d.customer_id where d.id = p_id
$$;

-- Gửi một đơn nháp. p_khach trống = chưa rõ khách. p_dong: [{"hang": mã hàng, "so_luong", "don_vi", "gia"}]; số lượng, giá chưa nói thì bỏ trống.
-- p_thay: số nháp cũ cần thay. p_van_gui: chủ đã nói "vẫn gửi" sau khi được báo có nháp giống.
create function public.hh86_ke_hoach_gui_don(p_ma uuid, p_cau text, p_dong jsonb, p_khach text default null, p_giao date default null, p_ghi_chu text default null, p_thay bigint default null, p_van_gui boolean default false)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare tu_choi text; cid uuid; d public.order_drafts; cu public.order_drafts; giong uuid; x jsonb; p public.products; ds jsonb := '[]'; hang text[] := '{}'; sl numeric; gia numeric; moi uuid; nay date := private.vn_today(); s7 timestamptz := now() - interval '7 days';
begin
  if private.plan_channel() is null then raise exception 'HH86_NOT_ALLOWED'; end if;
  tu_choi := private.ke_hoach_cua('gui');
  if tu_choi is not null then return json_build_object('loi', tu_choi); end if;
  p_cau := nullif(btrim(p_cau), ''); p_ghi_chu := nullif(btrim(p_ghi_chu), ''); p_khach := nullif(btrim(p_khach), '');
  tu_choi := case when p_ma is null then 'thieu_ma' when p_cau is null then 'thieu_cau' when length(p_cau) > 1000 or length(p_ghi_chu) > 500 then 'qua_dai'
    when p_dong is null or jsonb_typeof(p_dong) <> 'array' then 'thieu_hang' end;
  if tu_choi is null and jsonb_array_length(p_dong) not between 1 and 20 then tu_choi := 'thieu_hang'; end if;
  if tu_choi is null and p_khach is not null then
    select k.id into cid from private.ke_hoach_khach() k
     where upper(replace(k.ma, '-', '')) = upper(replace(p_khach, '-', '')) or private.cs_bo_dau(k.ten_goi) = private.cs_bo_dau(p_khach) order by k.ma nulls last limit 1;
    if cid is null then tu_choi := 'khong_thay'; end if;
  end if;
  if tu_choi is null then
    for x in select y from jsonb_array_elements(p_dong) y loop
      sl := null; gia := null; p := null;
      if jsonb_typeof(x) <> 'object' or exists (select 1 from jsonb_object_keys(x) k where k not in ('hang', 'so_luong', 'don_vi', 'gia')) then tu_choi := 'hang_la'; exit; end if;
      select * into p from public.products z where z.is_active and z.sku = upper(btrim(x->>'hang'));
      if p.sku is null then tu_choi := 'hang_la'; exit; end if;
      if p.sku = any (hang) then tu_choi := 'trung_hang'; exit; end if;
      if coalesce(jsonb_typeof(x->'so_luong'), 'null') <> 'null' then
        if jsonb_typeof(x->'so_luong') <> 'number' then tu_choi := 'so_luong_sai'; exit; end if;
        sl := (x->>'so_luong')::numeric;
        if sl <= 0 or sl > 99999 or sl <> round(sl, case when p.base_unit = 'kg' then 3 else 0 end) then tu_choi := 'so_luong_sai'; exit; end if;
        if x->>'don_vi' is distinct from p.base_unit then tu_choi := 'don_vi_sai'; exit; end if;   -- có số lượng thì phải nói đơn vị, đúng đơn vị của hàng
      end if;
      if coalesce(jsonb_typeof(x->'gia'), 'null') <> 'null' then
        if jsonb_typeof(x->'gia') <> 'number' then tu_choi := 'gia_sai'; exit; end if;
        gia := (x->>'gia')::numeric;
        if gia <> trunc(gia) or gia < 1000 or gia > 100000000 then tu_choi := 'gia_sai'; exit; end if;   -- dưới 1.000: không rõ là đồng hay nghìn đồng
      end if;
      hang := hang || p.sku;
      ds := ds || jsonb_build_object('sku', p.sku, 'unit', p.base_unit, 'qty', trim_scale(sl), 'price', trim_scale(gia));
    end loop;
  end if;
  if tu_choi is null and (p_giao < nay or p_giao > nay + 90) then
    if not exists (select 1 from public.order_drafts z where z.req_id = p_ma) then tu_choi := 'ngay_sai'; end if;   -- gửi lại nháp cũ sau nửa đêm: vẫn nhận ra
  end if;
  if tu_choi is null and p_thay is not null then
    select * into cu from public.order_drafts z where z.draft_no = p_thay for update;
    if cu.id is null then tu_choi := 'nhap_cu_khong_co'; end if;
  end if;
  if tu_choi is null then
    select * into d from public.order_drafts z where z.req_id = p_ma;
    if d.id is not null then
      if (d.channel, d.customer_id, d.lines, d.deliver_on, d.said, d.note, d.replaces) is distinct from (private.plan_channel(), cid, ds, p_giao, p_cau, p_ghi_chu, cu.id) then tu_choi := 'ma_trung'; end if;
    elsif cu.id is not null and (cu.status <> 'pending' or cu.created_at <= s7) then tu_choi := 'nhap_cu_da_xong';
    elsif (select count(*) from public.order_drafts z where z.created_at >= private.vn_day_start()) >= 20 then tu_choi := 'qua_so_nhap';
    elsif p_van_gui is not true then
      -- AI có thể tự đổi mã lần gửi: so thêm nội dung. Cùng khách (hoặc cùng chưa rõ khách), cùng những món hàng, trong 30 phút.
      select z.id into giong from public.order_drafts z
       where z.created_at > now() - interval '30 minutes' and z.status in ('pending', 'approved') and z.id is distinct from cu.id and z.customer_id is not distinct from cid
         and (select array_agg(l->>'sku' order by l->>'sku') from jsonb_array_elements(z.lines) l) = (select array_agg(h order by h) from unnest(hang) h)
       order by z.created_at desc limit 1;
      if giong is not null then tu_choi := 'da_co_nhap'; end if;
    end if;
  end if;
  if tu_choi is not null then
    insert into public.plan_calls (fn, result) values ('gui', tu_choi);
    return json_build_object('loi', tu_choi, 'nhap', case when giong is not null then private.ke_hoach_nhap_xem(giong) end);
  end if;
  if d.id is null then
    if cu.id is not null then update public.order_drafts set status = 'replaced', decided_at = now() where id = cu.id; end if;
    insert into public.order_drafts (req_id, channel, customer_id, lines, deliver_on, said, note, replaces) values (p_ma, private.plan_channel(), cid, ds, p_giao, p_cau, p_ghi_chu, cu.id) returning id into moi;
  end if;
  insert into public.plan_calls (fn, result, row_count) values ('gui', 'ok', 1);
  return json_build_object('ket_qua', case when d.id is null then 'cho_chu_duyet' else 'da_nhan_truoc_do' end, 'nhap', private.ke_hoach_nhap_xem(coalesce(d.id, moi)));
end $$;

-- Xem lại nháp 7 ngày gần đây: đang chờ, đã thành đơn, đã bỏ hay đã thay.
create function public.hh86_ke_hoach_xem_nhap() returns json
language plpgsql volatile security definer set search_path = '' as $$
declare tu_choi text; ds json; n integer;
begin
  if private.plan_channel() is null then raise exception 'HH86_NOT_ALLOWED'; end if;
  tu_choi := private.ke_hoach_cua('xem');
  if tu_choi is not null then return json_build_object('loi', tu_choi); end if;
  select coalesce(json_agg(private.ke_hoach_nhap_xem(z.id) order by z.draft_no desc), '[]'::json), count(*) into ds, n
    from (select d.id, d.draft_no from public.order_drafts d where d.created_at > now() - interval '7 days' order by d.draft_no desc limit 30) z;
  insert into public.plan_calls (fn, result, row_count) values ('xem', 'ok', n);
  return json_build_object('nhap', ds, 'cho', (select count(*) from public.order_drafts d where d.status = 'pending' and d.created_at > now() - interval '7 days'));
end $$;

-- 5. Phía app, CHỈ CHỦ ---------------------------------------------------------------------------------------------------
create or replace function public.hh86_ke_hoach() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  return json_build_object('bat', (select s.plan_share_on from public.settings s where s.id = 1), 'bat_nhap', (select s.plan_draft_on from public.settings s where s.id = 1),
    'so_goi_hom_nay', (select count(*) from public.plan_calls c where c.called_at >= private.vn_day_start()),
    'goi', (select coalesce(json_agg(json_build_object('luc', c.called_at, 'kenh', c.channel, 'viec', c.fn, 'ket_qua', c.result, 'so_dong', c.row_count) order by c.id desc), '[]'::json)
              from (select * from public.plan_calls order by id desc limit 20) c),
    'chua_xem', (select count(*) from public.order_drafts d where d.seen_at is null),
    'don_nhap', (select coalesce(json_agg(z.j order by z.so), '[]'::json) from (select d.draft_no as so, private.don_nhap_app(d) as j from public.order_drafts d where d.status = 'pending' and d.created_at > now() - interval '7 days') z),
    'don_nhap_xong', (select coalesce(json_agg(z.j order by z.so desc), '[]'::json) from (select d.draft_no as so, private.don_nhap_app(d) as j from public.order_drafts d
        where d.status <> 'pending' or d.created_at <= now() - interval '7 days' order by d.draft_no desc limit 30) z));
end $$;
create function private.don_nhap_app(d public.order_drafts) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('id', d.id, 'so', d.draft_no, 'kenh', d.channel, 'moi', d.seen_at is null, 'luc', d.created_at, 'khach', d.customer_id, 'giao', d.deliver_on, 'cau', d.said, 'ghi_chu', d.note,
    'trang_thai', case when d.status = 'pending' and d.created_at <= now() - interval '7 days' then 'expired' else d.status end,
    'thay_cho', (select r.draft_no from public.order_drafts r where r.id = d.replaces), 'thay_bang', (select r.draft_no from public.order_drafts r where r.replaces = d.id),
    'don', x.order_no, 'don_id', x.id,
    'dong', (select json_agg(json_build_object('sku', l.x->>'sku', 'ten', p.name, 'don_vi', l.x->>'unit', 'so_luong', l.x->'qty', 'gia', l.x->'price') order by l.i)
               from jsonb_array_elements(d.lines) with ordinality l(x, i) join public.products p on p.sku = l.x->>'sku'))
    from (select 1) z left join lateral (select o.id, o.order_no from public.orders o where o.from_draft_id = d.id and o.status <> 'draft' and d.status = 'approved' order by o.status = 'cancelled', o.order_no limit 1) x on true
$$;
-- Chủ vừa mở mục "Agent đã ghi": các dòng tới số p_den hết "mới". Dòng gửi vào sau lúc app đọc vẫn còn mới.
create function public.hh86_don_nhap_da_xem(p_den bigint) returns json
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_den is null or not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  update public.order_drafts set seen_at = now() where seen_at is null and draft_no <= p_den;
  return json_build_object('chua_xem', (select count(*) from public.order_drafts d where d.seen_at is null));
end $$;
create function public.hh86_don_nhap_cong_tac(p_bat boolean) returns json
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_bat is null or not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  update public.settings set plan_draft_on = p_bat where id = 1 and plan_draft_on <> p_bat;
  return (select json_build_object('bat_nhap', s.plan_draft_on) from public.settings s where s.id = 1);
end $$;
-- Bỏ một nháp. Bấm lại: trả kết quả lần trước. Nháp đã thành đơn hoặc đã bị thay thì báo đã xử lý.
create function public.hh86_don_nhap_bo(p_id uuid) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare d public.order_drafts;
begin
  if not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  select * into d from public.order_drafts where id = p_id for update;
  if d.id is null then raise exception 'HH86_NOT_ALLOWED'; end if;
  if d.status = 'dropped' then return json_build_object('ket_qua', 'dropped'); end if;
  if d.status <> 'pending' then raise exception 'HH86_DON_NHAP_XONG'; end if;
  if d.created_at <= now() - interval '7 days' then raise exception 'HH86_NHAP_HET_HAN'; end if;
  update public.order_drafts set status = 'dropped', decided_by = auth.uid(), decided_at = now(), seen_at = coalesce(seen_at, now()) where id = d.id;
  return json_build_object('ket_qua', 'dropped');
end $$;

-- 6. Quyền --------------------------------------------------------------------------------------------------------------
revoke all on function private.order_drafts_keep(), private.order_from_draft_first(), private.order_from_draft_done(), private.ke_hoach_cua(text), private.ke_hoach_khach(), private.plan_channel(),
  private.ke_hoach_nhap_xem(uuid), private.don_nhap_app(public.order_drafts) from public, anon, authenticated;
revoke all on function public.hh86_ke_hoach_tim(text), public.hh86_ke_hoach_gui_don(uuid, text, jsonb, text, date, text, bigint, boolean), public.hh86_ke_hoach_xem_nhap(),
  public.hh86_don_nhap_cong_tac(boolean), public.hh86_don_nhap_bo(uuid), public.hh86_don_nhap_da_xem(bigint) from public, anon;
grant execute on function public.hh86_ke_hoach_tim(text), public.hh86_ke_hoach_gui_don(uuid, text, jsonb, text, date, text, bigint, boolean), public.hh86_ke_hoach_xem_nhap(),
  public.hh86_don_nhap_cong_tac(boolean), public.hh86_don_nhap_bo(uuid), public.hh86_don_nhap_da_xem(bigint) to authenticated;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261229250000', 'cua_ke_hoach_sua_loi', $hh86_mig$-- Sửa bốn chỗ của cửa kế hoạch và đơn nháp (28/12/2026; Codex soát 8d30031..4e4cc88). Chưa chạy lên đâu.
-- 20261229100000 và 20261229200000 đã dán lên bản thử nên giữ nguyên; tệp này chỉ thay hàm. Không bảng, không cột, không đổi dữ liệu, không mở thêm quyền.
-- Hàm dài thì thay đúng đoạn cần sửa trong bản ĐANG CÓ; không thấy đúng một chỗ thì dừng, không đổi gì.

-- 1. C01: gửi nháp phải ra đúng MỘT khách ------------------------------------------------------------------------------------
-- Trước đây bỏ dấu gạch rồi lấy dòng đầu, nên có cả KH0201 và KH-0201 thì nháp vào nhầm khách. Nay mã đúng nguyên văn thì lấy đúng khách đó;
-- không thì mới so bỏ gạch hoặc tên gọi tắt, từ hai khách trở lên thì trả lỗi 'nhieu_khach', không ghi, không tự chọn.
do $$
declare d text; m text; cu constant text := '    select k.id into cid from private.ke_hoach_khach() k
     where upper(replace(k.ma, ''-'', '''')) = upper(replace(p_khach, ''-'', '''')) or private.cs_bo_dau(k.ten_goi) = private.cs_bo_dau(p_khach) order by k.ma nulls last limit 1;
    if cid is null then tu_choi := ''khong_thay''; end if;';
begin
  select replace(pg_get_functiondef('public.hh86_ke_hoach_gui_don(uuid, text, jsonb, text, date, text, bigint, boolean)'::regprocedure), chr(13), '') into d;
  if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ chọn khách'; end if;
  m := replace(d, cu, '    select k.id into cid from private.ke_hoach_khach() k where k.ma = upper(p_khach);
    if cid is null then
      select case when count(*) = 1 then min(k.id::text)::uuid end, case count(*) when 0 then ''khong_thay'' when 1 then null else ''nhieu_khach'' end into cid, tu_choi from private.ke_hoach_khach() k
       where upper(replace(k.ma, ''-'', '''')) = upper(replace(p_khach, ''-'', '''')) or private.cs_bo_dau(k.ten_goi) = private.cs_bo_dau(p_khach);
    end if;');
  execute m;
end $$;

-- 2. C02: nội dung đơn nháp chỉ chủ thấy --------------------------------------------------------------------------------------
-- Bảng nháp đã khóa với mọi vai trò, nhưng trigger nhật ký chép nội dung (câu chủ nói, ghi chú, giá) sang audit_log và kế toán đọc được qua hàm này.
-- Bảng khác thêm từ 20261229100000: plan_calls không ghi vào audit_log.
do $$
declare d text; m text; cu constant text := 'a.table_name <> ''backup_log''';
begin
  select replace(pg_get_functiondef('public.hh86_nhat_ky(timestamptz, timestamptz, text, uuid, integer)'::regprocedure), chr(13), '') into d;
  if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ lọc nhật ký'; end if;
  m := replace(d, cu, 'a.table_name not in (''backup_log'', ''order_drafts'')');
  execute m;
end $$;
comment on function public.hh86_nhat_ky(timestamptz, timestamptz, text, uuid, integer) is
  'Nhật ký thay đổi (mới nhất trước). Chủ: đủ. Kế toán: bỏ chi phí nhóm Lương (theo loại hiện tại), sao lưu và đơn nháp của Agent; lần chốt tháng bỏ ô chi phí chung, Lương, lãi ròng.';

-- 3. C04: tên gọi tắt trùng tên thật, hiện tại hay TỪNG dùng, thì không đưa ra ngoài --------------------------------------------------
-- Tên cũ lấy từ nhật ký thay đổi của chính khách đó. So bỏ dấu, bỏ hoa thường, bỏ khoảng trắng và dấu câu như lúc chủ đặt tên gọi tắt.
-- Dùng ở cả ba nơi trả tên gọi tắt: đọc số, đơn nháp, chăm khách. Nhật ký từng bị xóa (bản thử) thì không còn tên cũ để so.
create function private.ten_goi_ra_ngoai(p_id uuid, p_goi text, p_ten text) returns text
language sql stable security definer set search_path = '' as $$
  with g as (select regexp_replace(private.cs_bo_dau(p_goi), '[^a-z0-9]', '', 'g') as goi)
  select p_goi from g
   where g.goi <> regexp_replace(private.cs_bo_dau(p_ten), '[^a-z0-9]', '', 'g')
     and not exists (select 1 from public.audit_log a cross join lateral (values (a.old_data ->> 'name'), (a.new_data ->> 'name')) t(ten)
                      where a.table_name = 'customers' and a.row_key = p_id::text and regexp_replace(private.cs_bo_dau(t.ten), '[^a-z0-9]', '', 'g') = g.goi)
$$;
revoke all on function private.ten_goi_ra_ngoai(uuid, text, text) from public, anon, authenticated;
do $$
declare d text; f regprocedure; cu constant text := 'case when private.cs_bo_dau(btrim(c.nickname)) <> private.cs_bo_dau(btrim(c.name)) then c.nickname end';
begin
  foreach f in array array['private.ke_hoach_so()', 'private.ke_hoach_khach()', 'private.tro_ly_khach()']::regprocedure[] loop
    select replace(pg_get_functiondef(f), chr(13), '') into d;
    if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ che tên gọi tắt ở %', f; end if;
    execute replace(d, cu, 'private.ten_goi_ra_ngoai(c.id, c.nickname, c.name)');
  end loop;
end $$;

-- 4. Số đơn đã giao trong tháng: đơn khách trả lại hết, hoặc giao thiếu hết, thì không đếm (chủ chọn "Bỏ ra" 27/12/2026) ------------------
-- Như returnedAll trong app/js/logic.js: có dòng hàng mà không món nào còn số lượng sau điều chỉnh đã duyệt. Đơn không có dòng nào thì vẫn đếm.
-- Chỉ số của cửa. private.month_figures (chốt tháng) giữ nguyên; tiền, kg, lãi giữ nguyên.
do $$
declare d text; m text; cu constant text := '''so_don'', f->''orders_count''';
begin
  select replace(pg_get_functiondef('private.ke_hoach_so()'::regprocedure), chr(13), '') into d;
  if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ đếm đơn'; end if;
  m := replace(d, cu, '''so_don'', (select count(*) from giao g where not exists (select 1 from public.order_lines l where l.order_id = g.id and l.removed_at is null)
                  or exists (select 1 from (select l.id, l.sku, l.qty_ordered as q from public.order_lines l where l.order_id = g.id and l.removed_at is null
                                            union all select l.id, a.sku, a.qty_change from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = g.id and l.removed_at is null and a.status = ''approved'') x
                              group by x.id, x.sku having sum(x.q) > 0))');
  execute m;
end $$;
$hh86_mig$);

do $len$
declare
  ma_ban_thu   constant text := '7709921036448056681';   -- mã máy chủ của bản thử, cùng số với supabase/nhap-so/xoa_ban_thu.sql
  ma_ban_chinh constant text := '7720368535670470033';   -- mã máy chủ của bản chính
  ma_day  text := (select system_identifier::text from pg_control_system());
  -- Hàm đang có mà migration sẽ thay: mã băm được phép trước khi áp (4 hàm).
  ham_truoc constant jsonb := '{"hh86_nhat_ky(timestamp with time zone,timestamp with time zone,text,uuid,integer)":["b9764577402ff6135fee2cd99cb52727","cc5a3427bfbe102e82e5600a0f6dcce5"],"hh86_sao_luu_xuat()":["cd3cee5f14c427b6b3a2389a074582e6","533a3b94655c624129fac313042c7278","a164b014e0fc52a96ccd2b9610bc8061"],"private.my_role()":["d31a7f5a1b5a20d465d2d822cec69086","118ccc809a106f73649efba73f58f795","74ee28ef54b0a4c4c43082c5493a3fb5"],"private.tro_ly_khach()":["fd63d26591f78c30eee7fdf4a5032cbd","208182d94a4debf6503f47cf7f530dc1"]}';
  -- Mọi hàm mới hoặc đã đổi: mã băm phải có sau khi áp (24 hàm).
  ham_sau constant jsonb := '{"hh86_don_nhap_bo(uuid)":"9bd5542b9cfae3f92ec90745928d44ff","hh86_don_nhap_cong_tac(boolean)":"7c0903cba5318209a95db41efb0b731d","hh86_don_nhap_da_xem(bigint)":"a938b7b96dad70329bef3cacda8d7a30","hh86_ke_hoach()":"207ce77f421bb23bde4a58d993820982","hh86_ke_hoach_cong_tac(boolean)":"f15f63a65b5ee60b93bdd73a92cd3664","hh86_ke_hoach_doc()":"9492307654152c673664830e0816765a","hh86_ke_hoach_gui_don(uuid,text,jsonb,text,date,text,bigint,boolean)":"3467bcd2430468f1f76367dd58b68792","hh86_ke_hoach_tim(text)":"132f65f4878e07756680d713ce265775","hh86_ke_hoach_xem_nhap()":"89bee97ef2d6cfa249bc9c726ccdf85b","hh86_nhat_ky(timestamp with time zone,timestamp with time zone,text,uuid,integer)":"cc5a3427bfbe102e82e5600a0f6dcce5","hh86_sao_luu_xuat()":"a164b014e0fc52a96ccd2b9610bc8061","private.don_nhap_app(order_drafts)":"291eedc29dbcf84fb042905c8a772791","private.is_plan_assistant()":"ed28f09fbcc87ce55f607570957eebc2","private.ke_hoach_cua(text)":"292e00768e7b9b0a7a34da973fb3a0eb","private.ke_hoach_khach()":"7ad6314947aee52ec47e1defb304a0cf","private.ke_hoach_nhap_xem(uuid)":"20ce51172a7fe5a971cea5582b3788f7","private.ke_hoach_so()":"4b9f458b81bd6939cb2d82cbd0fbcf5a","private.my_role()":"74ee28ef54b0a4c4c43082c5493a3fb5","private.order_drafts_keep()":"768727bed2d98974c19c01ad4caa6c7b","private.order_from_draft_done()":"f6bc79c8b8066d485758952fe60c8452","private.order_from_draft_first()":"66a923341f93215bd4cca5ea9881c071","private.plan_channel()":"986610528877fbea09eb3abd3e880b3d","private.ten_goi_ra_ngoai(uuid,text,text)":"8bebe8bf90986f746b105c6b79e1ffd9","private.tro_ly_khach()":"208182d94a4debf6503f47cf7f530dc1"}';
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
    select 1 tt, 'KẾT QUẢ, BẢN CHÍNH' muc, null truoc, null sau, case when (select count(*) from supabase_migrations.schema_migrations where version > '20261228470000') = 3 then 'ĐÃ LÊN ĐỦ' else 'CHƯA ĐỦ' end kl
    union all select 2, 'Migration vừa thêm / có sẵn', d ->> 'cu', (3)::text, 'Thêm ' || (d ->> 'moi') || coalesce('. Có sẵn, bỏ qua: ' || (d ->> 'ds_cu'), '')
    union all select 2 + v.tt, v.ten, t ->> v.k, s ->> v.k, case when t -> v.k = s -> v.k then 'Bằng nhau' else 'KHÁC NHAU' end
      from (values (1, 'Tổng nợ khách (đồng)', 'no'), (2, 'Số đơn', 'don'), (3, 'Tổng tiền đơn (đồng)', 'tien_don'), (4, 'Số lần thu', 'so_thu'), (5, 'Tổng tiền thu (đồng)', 'tien_thu'), (6, 'Số khách', 'khach')) v(tt, ten, k)
    union all select 9, 'Dữ liệu cũ, mọi bảng', null, null, 'Giữ nguyên từng dòng'
    union all select 10, 'Tự kiểm', case d ->> 'kiem0' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' when 'khong_kiem_duoc' then 'Không kiểm được' else 'Chưa có' end,
      case d ->> 'kiem1' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, case when d ->> 'kiem1' = 'dat' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
    union all select 11, 'Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)', null, d ->> 'kho', case when d ->> 'kho' = 'Đạt / Đạt' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
  ) b
 order by b.tt;
