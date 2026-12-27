-- Cửa kế hoạch, phần 2: ĐƠN NHÁP (27/12/2026; docs/cua-duet.md mục 2, 9.4). Chưa chạy lên đâu.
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
