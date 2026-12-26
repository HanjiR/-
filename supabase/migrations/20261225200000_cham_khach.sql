-- Chăm khách, phần 2: BẢNG, CÔNG TẮC, VAI TRÒ TRỢ LÝ, CÁC HÀM (24/12/2026, chủ duyệt viết trên nhánh; docs/cua-duet.md mục 8.3, 8.6). Chưa chạy lên đâu.
-- Trợ lý (Claude) đọc được: mã hoặc tên gọi tắt, màu, nhóm, món hay lấy, ngày hẹn gọi, loại câu trả lời, và lời khách ĐÃ LỌC mà chủ đã bấm "Cho gửi".
-- Trợ lý ghi được: nháp. Chỉ chủ duyệt; duyệt ngày gọi thì sinh đúng một dòng "Hẹn gọi".
-- Không đụng đơn, tiền, nợ, kho. Công tắc mặc định TẮT. Khách đang có không đổi gì.
-- Cần 20261224100000 (màu khách) và 20261225100000 (bộ lọc).

-- 1. Vai trò "trợ lý" -------------------------------------------------------------------------------------------------
-- my_role() trả về TRỐNG cho vai trò này, giống tài khoản chưa có hồ sơ. Nhờ vậy mọi bảng và mọi chốt đang có (kể cả bốn bảng cho "mọi vai trò"
-- đọc) và cả bảng thêm sau này đều từ chối nó, không phải nhớ chặn từng chỗ. Hai hàm riêng của trợ lý hỏi private.is_assistant().
insert into public.roles (code) values ('assistant') on conflict (code) do nothing;
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active and p.role <> 'assistant'
$$;
create function private.is_assistant() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.role = 'assistant')
$$;

-- 2. Tên gọi tắt: chủ đặt, để trống thì Claude chỉ thấy mã ------------------------------------------------------------
alter table public.customers add column nickname text unique
  constraint customers_nickname_check check (length(nickname) between 1 and 40 and nickname !~ '[][<>{}"\\[:cntrl:]]');
comment on column public.customers.nickname is 'Tên gọi tắt cho trợ lý đọc thay tên thật. Chỉ chủ đặt. Trống = chỉ có mã.';
create function private.nickname_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare gon text; cu text := case when tg_op = 'UPDATE' then old.nickname end;
begin
  new.nickname := nullif(btrim(new.nickname), '');
  if new.nickname is not distinct from cu then return new; end if;
  if private.effective_role() not in ('owner', 'system') then raise exception 'HH86_FIELD_NOT_ALLOWED'; end if;
  if new.nickname is null then return new; end if;
  gon := regexp_replace(private.cs_bo_dau(new.nickname), '[^a-z0-9]', '', 'g');
  -- không giống mã khách, không chứa số dài (số điện thoại), không phải chính tên thật
  if gon = '' or gon ~ '^kh[0-9]+$' or gon ~ '[0-9]{4}' or gon = regexp_replace(private.cs_bo_dau(new.name), '[^a-z0-9]', '', 'g') then
    raise exception 'HH86_TEN_GOI_TAT_SAI';
  end if;
  if exists (select 1 from public.customers c where c.id <> new.id and c.nickname is not null
                and regexp_replace(private.cs_bo_dau(c.nickname), '[^a-z0-9]', '', 'g') = gon) then
    raise exception 'HH86_TEN_GOI_TAT_TRUNG';
  end if;
  return new;
end $$;
create trigger d_nickname before insert or update on public.customers for each row execute function private.nickname_guard();

-- 3. Công tắc "Cho Claude đọc phần chăm khách", mặc định TẮT. Mỗi lần bật lại, máy chủ tự ghi mốc: lời khách ghi trước mốc không được đưa ra ----
alter table public.settings add column care_share_on boolean not null default false, add column care_share_from timestamptz;
create function private.care_share_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.care_share_from := case when new.care_share_on and not old.care_share_on then now() else old.care_share_from end;
  return new;
end $$;
create trigger c_care_share before update on public.settings for each row execute function private.care_share_guard();

-- 4. Ba bảng. Người dùng app không đọc, không ghi thẳng được; mọi việc đi qua hàm bên dưới ------------------------------
-- Lời khách đã được chủ quyết. Chưa có dòng = đang chờ xem. Bản gốc trong Lịch sử trao đổi không đổi.
create table public.contact_shares (
  id          uuid primary key default gen_random_uuid(),
  contact_id  uuid not null unique references public.contacts (id),
  status      text not null check (status in ('shared', 'refused')),
  shared_text text check (length(shared_text) between 1 and 4000),
  flags       text[] not null default '{}',
  decided_by  uuid not null references public.profiles (id),
  decided_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  check (status <> 'shared' or shared_text is not null)
);
create index contact_shares_decided_by_idx on public.contact_shares (decided_by);
comment on table public.contact_shares is 'Lời khách chủ đã cho gửi (shared, kèm bản đã lọc) hoặc không gửi (refused) cho trợ lý.';

create table public.assistant_drafts (
  id            uuid primary key default gen_random_uuid(),
  req_id        uuid not null unique,
  kind          text not null default 'care' check (kind in ('care')),
  customer_id   uuid not null references public.customers (id),
  call_on       date,
  script        text check (length(script) <= 2000),
  note          text check (length(note) <= 1000),
  reason        text check (length(reason) <= 500),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'dropped', 'expired')),
  final_call_on date,
  final_script  text check (length(final_script) <= 2000),
  final_note    text check (length(final_note) <= 1000),
  contact_id    uuid unique references public.contacts (id),
  decided_by    uuid references public.profiles (id),
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid(),
  check (call_on is not null or script is not null or note is not null),
  check ((status in ('approved', 'dropped')) = (decided_by is not null and decided_at is not null)),
  check (contact_id is null or status = 'approved')
);
create unique index assistant_drafts_one_pending on public.assistant_drafts (customer_id) where status = 'pending';
create index assistant_drafts_customer_idx on public.assistant_drafts (customer_id, created_at desc);
create index assistant_drafts_decided_by_idx on public.assistant_drafts (decided_by);
comment on table public.assistant_drafts is 'Nháp trợ lý gửi: ngày gọi, kịch bản, ghi chú. Chỉ là nháp cho đến khi chủ duyệt; final_* là bản chủ đã duyệt.';

create table public.assistant_calls (
  id          bigint generated always as identity primary key,
  called_at   timestamptz not null default now(),
  fn          text not null check (fn in ('doc', 'nhap')),
  customer_id uuid references public.customers (id),
  result      text not null check (length(result) <= 40),
  row_count   integer not null default 0,
  created_by  uuid default auth.uid()
);
create index assistant_calls_at_idx on public.assistant_calls (called_at desc);
create index assistant_calls_customer_idx on public.assistant_calls (customer_id);
comment on table public.assistant_calls is 'Nhật ký mỗi lần trợ lý gọi: lúc nào, đọc hay gửi nháp, được hay bị từ chối, mấy dòng. Không ghi tên khách, không ghi nội dung.';

do $$
declare t text;
begin
  foreach t in array array['contact_shares', 'assistant_drafts', 'assistant_calls'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create trigger a_block_delete before delete on public.%I for each row execute function private.block_delete()', t);
    execute format('create trigger a_block_truncate before truncate on public.%I for each statement execute function private.block_delete()', t);
  end loop;
  foreach t in array array['contact_shares', 'assistant_drafts'] loop
    execute format('create trigger b_stamp_created before insert or update on public.%I for each row execute function private.stamp_created()', t);
    execute format('create trigger z_audit after insert or update on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;
revoke all on sequence public.assistant_calls_id_seq from public, anon, authenticated;
create trigger a_block_update before update on public.assistant_calls for each row execute function private.audit_log_readonly();

-- Sao lưu: thêm ba bảng vào danh sách ĐANG CÓ của hàm xuất (không chép đè cả hàm, để không làm rơi bảng của nhánh khác khi gộp).
do $$
declare d text; m text;
begin
  select replace(pg_get_functiondef('public.hh86_sao_luu_xuat()'::regprocedure), chr(13), '') into d;
  m := replace(d, '''contacts'', ', '''contacts'', ''contact_shares'', ''assistant_drafts'', ''assistant_calls'', ');
  if m = d or (length(m) - length(d)) <> length('''contact_shares'', ''assistant_drafts'', ''assistant_calls'', ') then
    raise exception 'HH86_SAO_LUU: không tìm thấy đúng một chỗ để thêm bảng';
  end if;
  execute m;
end $$;

-- 5. Hai hàm của trợ lý ------------------------------------------------------------------------------------------------
create function private.vn_day_start() returns timestamptz
language sql stable set search_path = '' as $$
  select date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'
$$;
-- Khách trợ lý được thấy: đã tích màu, chưa ngừng, có mã đúng dạng KH-số hoặc có tên gọi tắt.
create function private.tro_ly_khach() returns table (id uuid, ma text, ten_goi text, mau text, nhom text, tiem_nang boolean)
language sql stable security definer set search_path = '' as $$
  select x.id, x.ma, x.ten_goi, x.mau, x.nhom, x.tiem_nang from (
    select c.id, case when c.code ~ '^KH-?[0-9]{1,6}$' then c.code end as ma,
           case when private.cs_bo_dau(btrim(c.nickname)) <> private.cs_bo_dau(btrim(c.name)) then c.nickname end as ten_goi,
           c.lead_color as mau, g.name as nhom, c.status = 'prospect' as tiem_nang
      from public.customers c join public.customer_groups g on g.code = c.group_code
     where c.lead_color is not null and c.status <> 'stopped') x
   where x.ma is not null or x.ten_goi is not null
$$;
-- Lời khách được xét gửi: khách trợ lý được thấy, KHÔNG thuộc nhóm công nợ, ghi từ lúc bật công tắc.
create function private.tro_ly_loi_khach() returns table (contact_id uuid, customer_id uuid)
language sql stable security definer set search_path = '' as $$
  select ct.id, ct.customer_id
    from public.settings s join public.contacts ct on ct.contacted_at >= s.care_share_from
    join private.tro_ly_khach() k on k.id = ct.customer_id
   where s.id = 1 and s.care_share_on and ct.task_group <> 'debt' and ct.customer_said is not null
$$;
-- Lọc, nhưng lỗi thì trả về trống (không gửi gì) thay vì để lọt bản gốc.
create function private.cs_loc_an_toan(p text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  return nullif((private.cs_loc(p)).loc, '');
exception when others then return null;
end $$;
-- Cửa chung: đếm số lần trong ngày (giờ Việt Nam), xem công tắc. Trả về trống nếu được đi tiếp, không thì mã từ chối (đã ghi nhật ký).
create function private.tro_ly_cua(p_fn text) returns text
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('hh86_tro_ly', 0));
  select count(*) into n from public.assistant_calls where called_at >= private.vn_day_start();
  if n >= 100 then
    if n = 100 then insert into public.assistant_calls (fn, result) values (p_fn, 'qua_gioi_han'); end if;   -- chỉ ghi lần vượt đầu tiên
    return 'qua_gioi_han';
  end if;
  if not (select s.care_share_on from public.settings s where s.id = 1) then
    insert into public.assistant_calls (fn, result) values (p_fn, 'dang_tat');
    return 'dang_tat';
  end if;
  return null;
end $$;
create function private.tro_ly_tim(p_khach text) returns uuid
language sql stable security definer set search_path = '' as $$
  select k.id from private.tro_ly_khach() k
   where upper(replace(k.ma, '-', '')) = upper(replace(btrim(p_khach), '-', '')) or private.cs_bo_dau(k.ten_goi) = private.cs_bo_dau(btrim(p_khach))
   order by k.ma nulls last limit 1
$$;

-- Đọc. Trống = danh sách khách (30 khách mỗi lần, p_bo_qua để xem tiếp). Có mã hoặc tên gọi tắt = khách đó và 10 lời khách gần nhất đã cho gửi.
create function public.hh86_tro_ly_doc(p_khach text default null, p_bo_qua integer default 0) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare tu_choi text; cid uuid; tu timestamptz; ds json; ph json; n integer; tong integer;
begin
  if not private.is_assistant() then raise exception 'HH86_NOT_ALLOWED'; end if;
  tu_choi := private.tro_ly_cua('doc');
  if tu_choi is not null then return json_build_object('loi', tu_choi); end if;
  if nullif(btrim(p_khach), '') is not null then
    cid := private.tro_ly_tim(p_khach);
    if cid is null then   -- khách không có, khách chưa tích màu, khách đã ngừng: trả lời như nhau
      insert into public.assistant_calls (fn, result) values ('doc', 'khong_thay');
      return json_build_object('loi', 'khong_thay');
    end if;
  end if;
  select s.care_share_from into tu from public.settings s where s.id = 1;
  select count(*) into tong from private.tro_ly_khach();
  with k as (
    select x.*, l.ngay, l.kenh, l.hen_goi, r.tra_loi, r.ket_qua
      from private.tro_ly_khach() x
      left join lateral (select (ct.contacted_at at time zone 'Asia/Ho_Chi_Minh')::date as ngay, ct.channel as kenh, ct.call_back_on as hen_goi
                           from public.contacts ct where ct.customer_id = x.id and ct.task_group <> 'debt' order by ct.contacted_at desc, ct.id limit 1) l on true
      left join lateral (select ct.response_code as tra_loi, ct.outcome as ket_qua
                           from public.contacts ct where ct.customer_id = x.id and ct.task_group <> 'debt' and ct.action = 'response' and ct.contacted_at >= tu
                          order by ct.contacted_at desc, ct.id limit 1) r on true
     where cid is null or x.id = cid
     order by l.hen_goi nulls last, array_position(array['hot_a', 'hot_b', 'kho_mua'], x.mau), x.ma nulls last, x.ten_goi
     limit 30 offset case when cid is null then greatest(0, coalesce(p_bo_qua, 0)) else 0 end
  )
  select coalesce(json_agg(json_build_object('ma', k.ma, 'ten_goi', k.ten_goi, 'mau', k.mau, 'nhom', k.nhom, 'tiem_nang', k.tiem_nang,
      'lien_he_gan_nhat', k.ngay, 'kenh', k.kenh, 'hen_goi', k.hen_goi, 'loai_tra_loi', k.tra_loi, 'ket_qua', k.ket_qua,
      'mon_hay_lay', (select coalesce(json_agg(m.name), '[]'::json) from (
          select p.name from public.orders o join public.order_lines ol on ol.order_id = o.id and ol.removed_at is null join public.products p on p.sku = ol.sku
           where o.customer_id = k.id and o.status in ('confirmed', 'delivered') and o.created_at > now() - interval '180 days'
           group by p.sku, p.name order by count(distinct o.id) desc, p.name limit 3) m),
      'so_loi_khach', (select count(*) from public.contact_shares s join public.contacts ct on ct.id = s.contact_id
                        where ct.customer_id = k.id and s.status = 'shared' and ct.task_group <> 'debt'),
      'loi_khach_cho_chu_xem', (select count(*) from private.tro_ly_loi_khach() h where h.customer_id = k.id
                                 and not exists (select 1 from public.contact_shares s where s.contact_id = h.contact_id)),
      'co_nhap_cho_duyet', exists (select 1 from public.assistant_drafts d where d.customer_id = k.id and d.status = 'pending' and d.created_at > now() - interval '7 days'))), '[]'::json), count(*)
    into ds, n from k;
  if cid is not null then
    select coalesce(json_agg(json_build_object('ngay', (x.contacted_at at time zone 'Asia/Ho_Chi_Minh')::date, 'kenh', x.channel, 'loai_tra_loi', x.response_code,
             'ket_qua', x.outcome, 'loi_khach', x.chu) order by x.contacted_at desc) filter (where x.chu is not null), '[]'::json), count(x.chu)
      into ph, n
      from (select ct.contacted_at, ct.channel, ct.response_code, ct.outcome, private.cs_loc_an_toan(s.shared_text) as chu   -- lọc lại lần nữa: khách thêm sau này cũng được che
              from public.contact_shares s join public.contacts ct on ct.id = s.contact_id
             where ct.customer_id = cid and s.status = 'shared' and ct.task_group <> 'debt' order by ct.contacted_at desc limit 10) x;
  end if;
  insert into public.assistant_calls (fn, customer_id, result, row_count) values ('doc', cid, 'ok', n);
  if cid is not null then return json_build_object('khach', ds -> 0, 'loi_khach', ph); end if;
  return json_build_object('tong', tong, 'khach', ds);
end $$;

-- Gửi nháp cho MỘT khách. Cùng mã lần gửi, cùng nội dung: trả lời như cũ, không thêm. Khách đang có nháp chờ duyệt thì từ chối.
create function public.hh86_tro_ly_gui_nhap(p_ma uuid, p_khach text, p_ngay_goi date default null, p_kich_ban text default null, p_ghi_chu text default null, p_ly_do text default null)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare tu_choi text; cid uuid; d public.assistant_drafts; homnay date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not private.is_assistant() then raise exception 'HH86_NOT_ALLOWED'; end if;
  tu_choi := private.tro_ly_cua('nhap');
  if tu_choi is not null then return json_build_object('loi', tu_choi); end if;
  p_kich_ban := nullif(btrim(p_kich_ban), ''); p_ghi_chu := nullif(btrim(p_ghi_chu), ''); p_ly_do := nullif(btrim(p_ly_do), '');
  cid := private.tro_ly_tim(p_khach);
  if p_ma is not null then select * into d from public.assistant_drafts x where x.req_id = p_ma; end if;
  tu_choi := case
    when p_ma is null then 'thieu_ma'
    when cid is null then 'khong_thay'
    when d.id is not null and (d.customer_id, d.call_on, d.script, d.note, d.reason) is distinct from (cid, p_ngay_goi, p_kich_ban, p_ghi_chu, p_ly_do) then 'ma_trung'
    when d.id is not null then null
    when p_ngay_goi is null and p_kich_ban is null and p_ghi_chu is null then 'thieu_noi_dung'
    when p_ngay_goi < homnay or p_ngay_goi > homnay + 90 then 'ngay_sai'
    when length(p_kich_ban) > 2000 or length(p_ghi_chu) > 1000 or length(p_ly_do) > 500 then 'qua_dai'
    when exists (select 1 from public.assistant_drafts x where x.customer_id = cid and x.status = 'pending' and x.created_at > now() - interval '7 days') then 'dang_co_nhap'
    when (select count(*) from public.assistant_drafts x where x.created_at >= private.vn_day_start()) >= 50 then 'qua_so_nhap'
  end;
  if tu_choi is not null then
    insert into public.assistant_calls (fn, customer_id, result) values ('nhap', cid, tu_choi);
    return json_build_object('loi', tu_choi);
  end if;
  if d.id is null then
    update public.assistant_drafts x set status = 'expired' where x.customer_id = cid and x.status = 'pending';   -- chỉ còn nháp đã quá 7 ngày
    insert into public.assistant_drafts (req_id, customer_id, call_on, script, note, reason) values (p_ma, cid, p_ngay_goi, p_kich_ban, p_ghi_chu, p_ly_do);
  end if;
  insert into public.assistant_calls (fn, customer_id, result, row_count) values ('nhap', cid, 'ok', 1);
  return json_build_object('ket_qua', case when d.id is null then 'cho_chu_duyet' else 'da_nhan_truoc_do' end);
end $$;

-- 6. Phía app, CHỈ CHỦ gọi được ----------------------------------------------------------------------------------------
create function public.hh86_cham_khach() returns json
language plpgsql stable security definer set search_path = '' as $$
declare s public.settings; ph json; cho integer; r record; x record; ds json[] := '{}';
begin
  if not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  select * into s from public.settings where id = 1;
  select count(*) into cho from private.tro_ly_loi_khach() h where not exists (select 1 from public.contact_shares y where y.contact_id = h.contact_id);
  for r in select ct.* from private.tro_ly_loi_khach() h join public.contacts ct on ct.id = h.contact_id
            where not exists (select 1 from public.contact_shares y where y.contact_id = h.contact_id) order by ct.contacted_at, ct.id limit 20 loop
    begin
      select * into x from private.cs_loc(r.customer_said);
      ds := ds || json_build_object('id', r.id, 'khach', r.customer_id, 'luc', r.contacted_at, 'kenh', r.channel, 'tra_loi', r.response_code, 'goc', r.customer_said, 'loc', x.loc, 'nghi', to_json(x.nghi));
    exception when others then   -- bộ lọc lỗi: chủ vẫn thấy dòng, nhưng không có bản để gửi
      ds := ds || json_build_object('id', r.id, 'khach', r.customer_id, 'luc', r.contacted_at, 'kenh', r.channel, 'tra_loi', r.response_code, 'goc', r.customer_said, 'loc', null, 'nghi', json_build_array('loi_loc'));
    end;
  end loop;
  return json_build_object(
    'bat', s.care_share_on, 'tu', s.care_share_from, 'so_cho', cho, 'phan_hoi', array_to_json(ds),
    'da_gui', (select coalesce(json_agg(json_build_object('id', g.contact_id, 'khach', g.customer_id, 'luc', g.contacted_at, 'chu', g.shared_text) order by g.decided_at desc), '[]'::json) from (
        select y.contact_id, ct.customer_id, ct.contacted_at, y.shared_text, y.decided_at from public.contact_shares y join public.contacts ct on ct.id = y.contact_id
         where y.status = 'shared' order by y.decided_at desc limit 20) g),
    'nhap', (select coalesce(json_agg(json_build_object('id', d.id, 'khach', d.customer_id, 'luc', d.created_at, 'ngay', d.call_on, 'kich_ban', d.script, 'ghi_chu', d.note, 'ly_do', d.reason,
        'co_gia', private.cs_bo_dau(concat_ws(' ', d.script, d.note)) ~ '[0-9]\s*(k|d|dong|nghin|ngan|tr|trieu|%)(?![a-z])|\m(gia (?!dinh)|giam|khuyen mai|tang|mien phi|uu dai|chiet khau|bot|freeship|sale)|[0-9][.,][0-9]{3}') order by d.created_at), '[]'::json)
        from public.assistant_drafts d where d.status = 'pending' and d.created_at > now() - interval '7 days'),
    'nhap_xong', (select coalesce(json_agg(json_build_object('id', d.id, 'khach', d.customer_id, 'luc', d.created_at, 'trang_thai', case when d.status = 'pending' then 'expired' else d.status end,
        'ngay', coalesce(d.final_call_on, case when d.status <> 'approved' then d.call_on end), 'kich_ban', case when d.status = 'approved' then d.final_script else d.script end,
        'ghi_chu', case when d.status = 'approved' then d.final_note else d.note end, 'quyet_luc', d.decided_at) order by d.created_at desc), '[]'::json) from (
        select * from public.assistant_drafts z where z.status <> 'pending' or z.created_at <= now() - interval '7 days' order by z.created_at desc limit 200) d),
    'so_goi_hom_nay', (select count(*) from public.assistant_calls c where c.called_at >= private.vn_day_start()),
    'goi', (select coalesce(json_agg(json_build_object('luc', c.called_at, 'viec', c.fn, 'khach', c.customer_id, 'ket_qua', c.result, 'so_dong', c.row_count) order by c.id desc), '[]'::json)
              from (select * from public.assistant_calls order by id desc limit 20) c));
end $$;

create function public.hh86_cham_khach_cong_tac(p_bat boolean) returns json
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_bat is null or not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  update public.settings set care_share_on = p_bat where id = 1 and care_share_on <> p_bat;
  return (select json_build_object('bat', s.care_share_on, 'tu', s.care_share_from) from public.settings s where s.id = 1);
end $$;

-- Cho gửi / không gửi một lời khách. p_chu là bản chủ đang nhìn (có thể đã xóa bớt); máy chủ lọc lại lần nữa rồi mới lưu, và trả về đúng bản đã lưu.
-- Đã cho gửi rồi thì vẫn thu lại được (p_gui = false). Đã "không gửi" thì không mở lại.
create function public.hh86_phan_hoi_duyet(p_lien_he uuid, p_gui boolean, p_chu text default null) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare c public.contact_shares; x record; g text := btrim(p_chu);
begin
  if p_gui is null or not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  perform 1 from public.contacts where id = p_lien_he for update;   -- hai máy cùng bấm: người sau chờ rồi thấy kết quả của người trước
  if not found then raise exception 'HH86_NOT_ALLOWED'; end if;
  select * into c from public.contact_shares where contact_id = p_lien_he;
  if c.id is not null then
    if not p_gui then
      update public.contact_shares set status = 'refused', decided_by = auth.uid(), decided_at = now() where id = c.id and status = 'shared';
      return json_build_object('ket_qua', 'khong_gui');
    end if;
    if c.status = 'shared' and c.shared_text = g then return json_build_object('ket_qua', 'da_gui', 'chu', c.shared_text); end if;
    raise exception 'HH86_DA_XU_LY';
  end if;
  if not exists (select 1 from private.tro_ly_loi_khach() h where h.contact_id = p_lien_he) then raise exception 'HH86_KHONG_DUOC_GUI'; end if;
  if not p_gui then
    insert into public.contact_shares (contact_id, status, decided_by) values (p_lien_he, 'refused', auth.uid());
    return json_build_object('ket_qua', 'khong_gui');
  end if;
  begin
    select * into x from private.cs_loc(g);
  exception when others then raise exception 'HH86_LOC_LOI'; end;
  if coalesce(x.loc, '') = '' then raise exception 'HH86_THIEU_NOI_DUNG'; end if;
  insert into public.contact_shares (contact_id, status, shared_text, flags, decided_by) values (p_lien_he, 'shared', x.loc, x.nghi, auth.uid());
  return json_build_object('ket_qua', 'da_gui', 'chu', x.loc);
end $$;

-- Duyệt / bỏ một nháp. Duyệt có ngày gọi thì ghi đúng MỘT dòng "Hẹn gọi", như chủ tự bấm. Bấm hai lần: lần sau trả về kết quả lần trước, không ghi thêm.
create function public.hh86_nhap_duyet(p_id uuid, p_duyet boolean, p_ngay date default null, p_kich_ban text default null, p_ghi_chu text default null) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare d public.assistant_drafts; lh uuid;
begin
  if p_duyet is null or not private.has_role('owner') then raise exception 'HH86_NOT_ALLOWED'; end if;
  select * into d from public.assistant_drafts where id = p_id for update;
  if d.id is null then raise exception 'HH86_NOT_ALLOWED'; end if;
  if d.status = (case when p_duyet then 'approved' else 'dropped' end) then return json_build_object('ket_qua', d.status, 'lien_he', d.contact_id); end if;
  if d.status in ('approved', 'dropped') then raise exception 'HH86_DA_XU_LY'; end if;
  if d.status = 'expired' or d.created_at <= now() - interval '7 days' then raise exception 'HH86_NHAP_HET_HAN'; end if;
  if not p_duyet then
    update public.assistant_drafts set status = 'dropped', decided_by = auth.uid(), decided_at = now() where id = d.id;
    return json_build_object('ket_qua', 'dropped');
  end if;
  p_kich_ban := nullif(btrim(p_kich_ban), ''); p_ghi_chu := nullif(btrim(p_ghi_chu), '');
  if p_ngay is null and p_kich_ban is null and p_ghi_chu is null then raise exception 'HH86_THIEU_NOI_DUNG'; end if;
  if p_ngay is not null then
    insert into public.contacts (customer_id, task_group, action, call_back_on)
    select c.id, case when c.status = 'prospect' then 'care' else 'buy' end, 'scheduled', p_ngay from public.customers c where c.id = d.customer_id
    returning id into lh;
  end if;
  update public.assistant_drafts set status = 'approved', final_call_on = p_ngay, final_script = p_kich_ban, final_note = p_ghi_chu, contact_id = lh,
         decided_by = auth.uid(), decided_at = now() where id = d.id;
  return json_build_object('ket_qua', 'approved', 'lien_he', lh);
end $$;

-- 7. Quyền: hàm trong private không ai gọi thẳng; hàm trong public chỉ người đã đăng nhập gọi, và mỗi hàm tự hỏi vai trò -----------
revoke all on function private.is_assistant(), private.nickname_guard(), private.care_share_guard(), private.vn_day_start(), private.tro_ly_khach(), private.tro_ly_loi_khach(),
  private.cs_loc_an_toan(text), private.tro_ly_cua(text), private.tro_ly_tim(text) from public, anon, authenticated;
revoke all on function public.hh86_tro_ly_doc(text, integer), public.hh86_tro_ly_gui_nhap(uuid, text, date, text, text, text), public.hh86_cham_khach(),
  public.hh86_cham_khach_cong_tac(boolean), public.hh86_phan_hoi_duyet(uuid, boolean, text), public.hh86_nhap_duyet(uuid, boolean, date, text, text) from public, anon;
grant execute on function public.hh86_tro_ly_doc(text, integer), public.hh86_tro_ly_gui_nhap(uuid, text, date, text, text, text), public.hh86_cham_khach(),
  public.hh86_cham_khach_cong_tac(boolean), public.hh86_phan_hoi_duyet(uuid, boolean, text), public.hh86_nhap_duyet(uuid, boolean, date, text, text) to authenticated;
