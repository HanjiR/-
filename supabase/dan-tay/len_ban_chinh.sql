-- CHỈ DÀNH CHO BẢN CHÍNH (project "HH86 chính thức", DỮ LIỆU THẬT). Đưa máy chủ bản chính lên đủ các migration sau 20261222600000.
-- CHƯA ĐƯỢC DÁN: chỉ dán khi chủ đã gõ "duyệt" riêng cho đúng tệp này. Cách làm và cách đọc kết quả: len_ban_chinh.md.
-- Chỉ dán sau khi bản thử đã lên đủ và chủ đã dùng thử ổn, và bản chính vừa sao lưu xong.
-- Thứ tự: 1. Code.gs phiên bản 5 của sao lưu; 2. tệp này; 3. app mới.
-- Cách làm: chép NGUYÊN tệp, dán vào SQL Editor của project "HH86 chính thức" (một tab mới, còn trống), vai "postgres", bấm Run một lần.
-- Migration nào sổ đã ghi (ví dụ tự kiểm, ô màu) thì tự bỏ qua. Không sửa, không xóa dòng dữ liệu nào đang có.
-- Nhầm máy chủ, chạy lần hai, hoặc lỗi giữa chừng: tự dừng, cả tệp không đổi gì.
-- TỆP DO MÁY DỰNG, KHÔNG sửa tay. Dựng lại: bash supabase/tests/dan_tay_ban_chinh/chay.sh --ghi
begin;
set local lock_timeout = '10s';
create temp table hh86_len_mig (so text primary key, ten text not null, noi_dung text not null, da_co boolean) on commit drop;
create temp table hh86_len_cot (bang text, cot text) on commit drop;
create temp table hh86_len_dong (bang text, ma text) on commit drop;

-- Các migration, nguyên văn từng chữ như supabase/migrations.
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261222650000', 'ncc', $hh86_mig$-- Công nợ nhà cung cấp (NCC), bước N1 (chủ DUYỆT 22/12/2026, thiết kế docs/cong-no-ncc.md): ba bảng mới, quyền xem, nợ đầu kỳ, ghi tay, trả tiền, bỏ dòng.
-- Nối với kho (nhập, giao thẳng, trả xưởng, sửa giá): file 20261222950000 (bước N2). Sao lưu: file 20261222700000.
-- Tách hẳn khỏi khách hàng: không đọc, không ghi khoản phải thu, khoản thu, cọc, chi phí, lãi.
--
--   suppliers        NCC: tên, điện thoại, ngày bắt đầu, đang dùng hay ẩn.
--   supplier_moves   sổ NCC. Còn nợ = tổng amount (cộng là mình nợ thêm). Số âm là mình đang trả trước. Không có ô nào chứa số nợ để sửa tay.
--
--   supplier_items   hàng NCC giao thẳng cho khách mà là sản phẩm chưa theo dõi kho (giao nhầm): số lượng, và giá chủ điền sau. Phần tính ở file 20261222950000.
--
--   hh86_ncc_them(op, tên, điện thoại, ngày bắt đầu, nợ đầu kỳ, ghi chú)   thêm NCC kèm nợ đầu kỳ (không nợ thì 0, trả trước thì số âm).
--   hh86_ncc_dau_ky(op, ncc, số tiền, ghi chú)                             ghi lại nợ đầu kỳ sau khi đã bỏ dòng cũ ghi sai.
--   hh86_ncc_sua(ncc, tên, điện thoại, đang dùng)                          sửa tên, điện thoại, ẩn hiện.
--   hh86_ncc_ghi(op, ncc, loại, số tiền, ngày, cách trả, ghi chú, dup_ok, số nợ đang hiện)  hàng nhận ngoài kho, trả tiền, NCC hoàn tiền, điều chỉnh.
--   hh86_ncc_bo(op, dòng, lý do)                                          bỏ dòng ghi tay: thêm dòng đối ứng, dòng cũ giữ nguyên.
--   hh86_ncc_xem(), hh86_ncc_so(ncc)                                       số nợ từng NCC; các dòng và số dư sau mỗi dòng.
-- Chỉ CHỦ ghi; chủ, kế toán xem; bán hàng, marketing không thấy gì.

create table public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) between 1 and 200),
  phone       text check (length(phone) <= 50),
  started_on  date not null,
  is_active   boolean not null default true,
  op_id       uuid not null unique,
  op_hash     text not null,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
comment on table public.suppliers is 'Nhà cung cấp. started_on: ngày bắt đầu theo dõi nợ; nợ đầu kỳ là số còn nợ đến hết ngày hôm trước.';
create unique index suppliers_name_idx on public.suppliers (lower(btrim(name)));
create index suppliers_created_by_idx on public.suppliers (created_by);

create table public.supplier_moves (
  id           bigint generated always as identity primary key,
  op_id        uuid not null,
  op_hash      text not null,
  for_id       bigint references public.supplier_moves (id),
  supplier_id  uuid not null references public.suppliers (id),
  moved_on     date not null,
  kind         text not null check (kind in ('opening', 'goods', 'payment', 'refund', 'adjust', 'lot_in', 'lot_fix', 'lot_return', 'lot_price', 'lot_void', 'item')),
  amount       bigint not null check (amount <> 0),
  method       text check (method in ('cash', 'transfer')),
  lot_id       uuid,
  item_id      bigint,
  note         text check (length(note) <= 500),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  constraint supplier_moves_method check ((kind in ('payment', 'refund')) = (method is not null)),
  constraint supplier_moves_lot check ((kind like 'lot\_%') = (lot_id is not null)),
  constraint supplier_moves_item check ((kind = 'item') = (item_id is not null)),
  constraint supplier_moves_void check (for_id is null or (lot_id is null and item_id is null))
);
comment on table public.supplier_moves is 'Sổ NCC. Còn nợ = tổng amount. Không sửa, không xóa; ghi sai thì bỏ dòng (thêm dòng đối ứng for_id).';
comment on column public.supplier_moves.kind is 'opening nợ đầu kỳ; goods hàng nhận ngoài kho, sau này gồm nguyên liệu; payment trả tiền; refund NCC hoàn tiền; adjust điều chỉnh; lot_*: máy chủ ghi theo lô (nhận, sửa số nhận, trả xưởng, sửa giá, bỏ lần ghi kho); item: máy chủ ghi theo supplier_items.';
create unique index supplier_moves_for_idx on public.supplier_moves (for_id) where for_id is not null;
create index supplier_moves_supplier_idx on public.supplier_moves (supplier_id, moved_on, id);
create index supplier_moves_op_idx on public.supplier_moves (op_id);
create index supplier_moves_lot_idx on public.supplier_moves (lot_id) where lot_id is not null;
create index supplier_moves_created_by_idx on public.supplier_moves (created_by);

-- Codex soát a378963 mục 3 (22/12/2026): xưởng giao thẳng, giao nhầm sang sản phẩm CHƯA theo dõi kho thì không có lô nào để chờ giá.
-- Mỗi dòng là một số lượng (theo một điều chỉnh của đơn) hoặc một lần điền giá. Nhóm theo (dòng đơn, lần giao, sản phẩm); dòng đầu của nhóm là gốc.
create table public.supplier_items (
  id             bigint generated always as identity primary key,
  op_id          uuid not null unique,
  op_hash        text not null,
  root_id        bigint references public.supplier_items (id),
  supplier_id    uuid not null references public.suppliers (id),
  order_line_id  uuid not null references public.order_lines (id),
  delivery_no    smallint not null,
  sku            text not null references public.products (sku),
  adjustment_id  uuid unique references public.order_adjustments (id),
  qty            numeric(12, 3) check (qty <> 0),
  unit_cost      bigint check (unit_cost >= 0),
  note           text check (length(note) <= 500),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  constraint supplier_items_one check ((qty is null) <> (unit_cost is null) and (qty is null) = (adjustment_id is null) and (qty is not null or root_id is not null))
);
comment on table public.supplier_items is 'Hàng NCC giao thẳng cho khách nhưng là sản phẩm chưa theo dõi kho (giao nhầm). Chưa điền giá thì hiện "chờ giá". Nợ = làm tròn(tổng qty × giá điền sau cùng). Không sửa, không xóa.';
create unique index supplier_items_root_idx on public.supplier_items (order_line_id, delivery_no, sku) where root_id is null;
create index supplier_items_group_idx on public.supplier_items (root_id) where root_id is not null;
create index supplier_items_supplier_idx on public.supplier_items (supplier_id);
create index supplier_items_sku_idx on public.supplier_items (sku);
create index supplier_items_created_by_idx on public.supplier_items (created_by);
alter table public.supplier_moves add constraint supplier_moves_item_fk foreign key (item_id) references public.supplier_items (id);
create index supplier_moves_item_idx on public.supplier_moves (item_id) where item_id is not null;

create or replace function private.supplier_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- NCC chỉ đổi được tên, điện thoại, ẩn hiện; dòng sổ thì không đổi được gì.
  if tg_table_name <> 'suppliers'
     or to_jsonb(new) - array['name', 'phone', 'is_active'] <> to_jsonb(old) - array['name', 'phone', 'is_active'] then
    raise exception 'HH86_NCC_LOCKED' using hint = 'Không sửa dòng đã ghi trong sổ NCC. Ghi sai thì bỏ dòng rồi ghi lại.';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['suppliers', 'supplier_moves', 'supplier_items'] loop
    execute format('create trigger a_block_delete before delete on public.%I for each row execute function private.block_delete()', t);
    execute format('create trigger a_block_truncate before truncate on public.%I for each statement execute function private.block_delete()', t);
    execute format('create trigger a_locked before update on public.%I for each row execute function private.supplier_locked()', t);
    execute format('create trigger b_stamp_created before insert or update on public.%I for each row execute function private.stamp_created()', t);
    execute format('create trigger z_audit after insert or update on public.%I for each row execute function private.audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_role(''owner'', ''accountant''))', t || '_select', t);
  end loop;
end $$;

-- 1. Hàm dùng chung ------------------------------------------------------------------------------------------------
create or replace function private.supplier_hash(variadic p text[]) returns text
language sql immutable set search_path = '' as $$ select md5(array_to_json(p)::text) $$;

-- Mở đầu mọi lần ghi: quyền, rồi mã lần ghi. Trả về true nếu lần ghi này đã có (gửi lại).
create or replace function private.supplier_begin(p_op uuid, p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if not private.has_role('owner') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_op is null then
    raise exception 'HH86_NCC_REQ';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_op::text));
  select x.op_hash into h from (select s.op_hash from public.suppliers s where s.op_id = p_op
                                union all select m.op_hash from public.supplier_moves m where m.op_id = p_op
                                union all select i.op_hash from public.supplier_items i where i.op_id = p_op) x limit 1;
  if h is null then
    return false;
  end if;
  if h <> p_hash then
    raise exception 'HH86_REQUEST_CONFLICT';
  end if;
  return true;
end $$;

create or replace function private.supplier_text(p text, p_max integer, p_code text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := nullif(btrim(p), '');
begin
  if v is null and p_code is not null then
    raise exception '%', p_code;
  end if;
  if length(v) > p_max then
    raise exception 'HH86_NCC_TEXT_LONG';
  end if;
  return v;
end $$;

-- Khóa NCC trước khi ghi nợ, cho cả ghi tay lẫn nợ do kho ghi: hai bên xếp hàng, nên số nợ so lúc trả tiền là số cuối cùng (Codex soát 7334225 mục 4).
-- Thứ tự khóa của mọi hàm: dòng đơn, khách, sản phẩm, rồi NCC (nhiều NCC thì theo mã, private.supplier_lock_all), rồi supplier_items.
create or replace function private.supplier_lock(p_supplier uuid) returns public.suppliers
language plpgsql security definer set search_path = '' as $$
declare s public.suppliers;
begin
  select * into s from public.suppliers x where x.id = p_supplier for no key update;
  if not found then
    raise exception 'HH86_NCC_NOT_FOUND';
  end if;
  return s;
end $$;

create or replace function private.supplier_lock_all(p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.suppliers x where x.id = any (p_ids) order by x.id for no key update;
end $$;

create or replace function private.supplier_balance(p_supplier uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.amount), 0)::bigint from public.supplier_moves m where m.supplier_id = p_supplier $$;

create or replace function private.supplier_result(p_op uuid, p_supplier uuid, p_repeat boolean) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('op', p_op, 'repeat', p_repeat, 'supplier_id', p_supplier, 'con_no', private.supplier_balance(p_supplier),
    'dong', (select json_agg(m.id order by m.id) from public.supplier_moves m where m.op_id = p_op)) $$;

create or replace function private.supplier_opening(p_op uuid, p_hash text, p_s public.suppliers, p_amount bigint, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_amount is null or abs(p_amount) >= 1000000000000 then
    raise exception 'HH86_NCC_AMOUNT';
  end if;
  if p_amount <> 0 then
    insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, note)
    values (p_op, p_hash, p_s.id, p_s.started_on, 'opening', p_amount, private.supplier_text(p_note, 500, 'HH86_NCC_EVIDENCE'));
  end if;
end $$;

-- 2. NCC và nợ đầu kỳ ------------------------------------------------------------------------------------------------
create or replace function public.hh86_ncc_them(p_op uuid, p_name text, p_phone text, p_started_on date, p_opening bigint, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('them', p_name, p_phone, p_started_on::text, p_opening::text, p_note); s public.suppliers;
begin
  if private.supplier_begin(p_op, h) then
    return private.supplier_result(p_op, (select x.id from public.suppliers x where x.op_id = p_op), true);
  end if;
  if p_started_on is null or p_started_on > private.vn_today() then
    raise exception 'HH86_NCC_DATE';
  end if;
  insert into public.suppliers (name, phone, started_on, op_id, op_hash)
  values (private.supplier_text(p_name, 200, 'HH86_NCC_NAME'), private.supplier_text(p_phone, 50, null), p_started_on, p_op, h)
  on conflict ((lower(btrim(name)))) do nothing returning * into s;
  if s.id is null then
    raise exception 'HH86_NCC_NAME_EXISTS';
  end if;
  perform private.supplier_opening(p_op, h, s, p_opening, p_note);
  return private.supplier_result(p_op, s.id, false);
end $$;

create or replace function public.hh86_ncc_dau_ky(p_op uuid, p_supplier uuid, p_amount bigint, p_note text) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('dau_ky', p_supplier::text, p_amount::text, p_note); s public.suppliers;
begin
  if private.supplier_begin(p_op, h) then return private.supplier_result(p_op, p_supplier, true); end if;
  s := private.supplier_lock(p_supplier);
  if exists (select 1 from public.supplier_moves m where m.supplier_id = p_supplier and m.kind = 'opening' and m.for_id is null
                and not exists (select 1 from public.supplier_moves v where v.for_id = m.id)) then
    raise exception 'HH86_NCC_OPENING_EXISTS';
  end if;
  if p_amount = 0 then
    raise exception 'HH86_NCC_AMOUNT';
  end if;
  perform private.supplier_opening(p_op, h, s, p_amount, p_note);
  return private.supplier_result(p_op, p_supplier, false);
end $$;

create or replace function public.hh86_ncc_sua(p_supplier uuid, p_name text, p_phone text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  if not private.has_role('owner') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  perform private.supplier_lock(p_supplier);
  nm := private.supplier_text(p_name, 200, 'HH86_NCC_NAME');
  if exists (select 1 from public.suppliers x where x.id <> p_supplier and lower(btrim(x.name)) = lower(nm)) then
    raise exception 'HH86_NCC_NAME_EXISTS';
  end if;
  update public.suppliers set name = nm, phone = private.supplier_text(p_phone, 50, null), is_active = coalesce(p_active, is_active) where id = p_supplier;
end $$;

-- 3. Ghi tay, trả tiền ------------------------------------------------------------------------------------------------
--   goods    hàng nhận của sản phẩm chưa theo dõi kho, nguyên liệu: tăng nợ; bắt buộc ghi chú.
--   payment  trả tiền NCC: giảm nợ.   refund  NCC hoàn tiền lại: tăng nợ.   Hai loại này bắt buộc cách trả; số tiền gửi lên luôn dương.
--   adjust   NCC bớt (số âm), tính thêm (số dương); bắt buộc lý do.
-- Cùng NCC, cùng loại, cùng ngày, cùng số tiền (cùng dấu) với một dòng còn hiệu lực: HH86_NGHI_TRUNG, app hỏi lại rồi gửi cùng mã với p_dup_ok = true.
-- p_seen: số còn nợ app đang hiện lúc chủ bấm trả tiền; trả tiền thì bắt buộc có. Thiếu hoặc khác số trong sổ thì không ghi (HH86_NCC_CHANGED kèm
-- số mới), app hiện số mới rồi hỏi lại.
create or replace function public.hh86_ncc_ghi(p_op uuid, p_supplier uuid, p_kind text, p_amount bigint, p_on date default null, p_method text default null,
                                               p_note text default null, p_dup_ok boolean default false, p_seen bigint default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('ghi', p_supplier::text, p_kind, p_amount::text, p_on::text, p_method, p_note); s public.suppliers; d date; a bigint; nt text; old public.supplier_moves; bal bigint;
begin
  if private.supplier_begin(p_op, h) then return private.supplier_result(p_op, p_supplier, true); end if;
  if p_kind is null or p_kind not in ('goods', 'payment', 'refund', 'adjust') then
    raise exception 'HH86_NCC_KIND';
  end if;
  s := private.supplier_lock(p_supplier);
  if p_amount is null or p_amount = 0 or abs(p_amount) >= 1000000000000 or (p_amount < 0 and p_kind <> 'adjust') then
    raise exception 'HH86_NCC_AMOUNT';
  end if;
  d := coalesce(p_on, private.vn_today());
  if d < s.started_on or d > private.vn_today() then
    raise exception 'HH86_NCC_DATE';
  end if;
  if (p_kind in ('payment', 'refund') and coalesce(p_method, '') not in ('cash', 'transfer')) or (p_kind in ('goods', 'adjust') and p_method is not null) then
    raise exception 'HH86_NCC_METHOD';
  end if;
  nt := private.supplier_text(p_note, 500, case when p_kind in ('goods', 'adjust') then 'HH86_NCC_REASON' end);
  a := case when p_kind = 'payment' then -p_amount else p_amount end;
  if p_kind = 'payment' then
    bal := private.supplier_balance(p_supplier);
    if p_seen is distinct from bal then
      raise exception 'HH86_NCC_CHANGED' using detail = json_build_object('con_no', bal)::text;
    end if;
  end if;
  if not coalesce(p_dup_ok, false) then
    select * into old from public.supplier_moves m where m.supplier_id = p_supplier and m.kind = p_kind and m.moved_on = d and m.amount = a and m.for_id is null
       and not exists (select 1 from public.supplier_moves v where v.for_id = m.id) order by m.id desc limit 1;
    if found then
      raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('id', old.id, 'at', old.created_at, 'amount', abs(p_amount), 'kind', p_kind, 'method', old.method)::text;
    end if;
  end if;
  insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, method, note) values (p_op, h, p_supplier, d, p_kind, a, p_method, nt);
  return private.supplier_result(p_op, p_supplier, false);
end $$;

-- 4. Bỏ dòng ------------------------------------------------------------------------------------------------------------
-- Dòng đối ứng mang ngày của dòng gốc, để tiền ra của đúng tuần đó về đúng. Dòng máy chủ ghi theo lô thì sửa ở kho.
create or replace function public.hh86_ncc_bo(p_op uuid, p_move bigint, p_reason text) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('bo', p_move::text, p_reason); m public.supplier_moves; r text;
begin
  select * into m from public.supplier_moves x where x.id = p_move;
  if private.supplier_begin(p_op, h) then return private.supplier_result(p_op, m.supplier_id, true); end if;
  r := private.supplier_text(p_reason, 500, 'HH86_NCC_REASON');
  if m.id is null or m.for_id is not null then
    raise exception 'HH86_NCC_MOVE';
  end if;
  if m.lot_id is not null or m.item_id is not null then
    raise exception 'HH86_NCC_FROM_STOCK';
  end if;
  perform private.supplier_lock(m.supplier_id);
  if exists (select 1 from public.supplier_moves v where v.for_id = p_move) then
    raise exception 'HH86_NCC_VOIDED';
  end if;
  insert into public.supplier_moves (op_id, op_hash, for_id, supplier_id, moved_on, kind, amount, method, note)
  values (p_op, h, m.id, m.supplier_id, m.moved_on, m.kind, -m.amount, m.method, r);
  return private.supplier_result(p_op, m.supplier_id, false);
end $$;

-- 5. Xem ----------------------------------------------------------------------------------------------------------------
create or replace function public.hh86_ncc_xem() returns table (id uuid, name text, phone text, started_on date, is_active boolean, con_no bigint, cho_gia bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  -- cho_gia: số lô chưa có giá nên chưa tính được vào nợ (hàm ở file 20261222950000).
  return query select s.id, s.name, s.phone, s.started_on, s.is_active, private.supplier_balance(s.id), private.supplier_waiting(s.id) from public.suppliers s order by s.is_active desc, lower(s.name), s.id;
end $$;

create or replace function public.hh86_ncc_so(p_supplier uuid)
returns table (id bigint, moved_on date, kind text, amount bigint, so_du bigint, method text, lot_id uuid, item_id bigint, note text, for_id bigint, da_bo boolean, created_at timestamptz, created_by uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query select m.id, m.moved_on, m.kind, m.amount, (sum(m.amount) over (order by m.moved_on, m.id))::bigint, m.method, m.lot_id, m.item_id, m.note, m.for_id,
                      exists (select 1 from public.supplier_moves v where v.for_id = m.id), m.created_at, m.created_by
                 from public.supplier_moves m where m.supplier_id = p_supplier order by m.moved_on, m.id;
end $$;

-- 6. Quyền gọi hàm ------------------------------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname = 'private' and p.proname like 'supplier\_%') or (n.nspname = 'public' and p.proname like 'hh86\_ncc\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261222700000', 'kho_bang', $hh86_mig$-- Kho thành phẩm, bước 1a (chủ DUYỆT 22/12/2026, thiết kế docs/kho-thanh-pham.md): năm bảng mới, quyền xem, sao lưu 31 lên 38 bảng (gồm hai bảng NCC ở file 20261222650000).
-- Gắn với đơn hàng ở file 20261222900000 (bước 2). Không đổi cột nào của bảng đang có, không đổi hàm tiền, công nợ, orders_after.
-- Không bật sản phẩm nào thì kho không có dòng nào.
--
--   stock_products   sản phẩm theo dõi kho: mã, ngày bắt đầu.
--   stock_lots       lô: sản phẩm, ngày nhập, hạn dùng, nguồn (tồn đầu, nhập, hàng vay, dư lúc đếm, chuyển loại), vay của ai.
--   stock_lot_costs  giá vốn lô (đồng mỗi kg hoặc mỗi cái), để riêng. Dòng mới nhất là giá đang dùng.
--   stock_moves      biến động. Tồn = tổng qty. Không có ô nào chứa số tồn để sửa tay.
--   stock_reviews    câu hỏi "Hàng có về kho không?" và câu trả lời của chủ (chủ DUYỆT thêm 22/12/2026).
--
-- Mọi bảng: không ai thêm, sửa, xóa thẳng được; chỉ ghi qua các hàm hh86_kho_* (file 20261222800000), có nhật ký.
-- Xem: chủ, kế toán. Bán hàng chỉ xem số tồn qua hh86_kho_ton().
--
-- Cách đọc stock_moves:
--   op_id    mã lần ghi (app tạo). Một lần ghi có thể nhiều dòng (lấy từ nhiều lô).
--   lot_id   trống = xuất khi thiếu lô ("nợ lô", tồn âm). Có lô mới thì máy chủ tự gán bằng một cặp dòng 'assign' tổng bằng 0.
--   for_op   dòng này sửa lại phần của lần ghi nào: 'assign' = gán lô cho lần đó; loại khác = dòng đối ứng bỏ lần đó.
--   Lần ghi X thật sự lấy lô nào, bao nhiêu = tổng qty theo lô của các dòng có coalesce(for_op, op_id) = X.

create table public.stock_products (
  sku         text primary key references public.products (sku),
  started_on  date not null,
  op_id       uuid not null unique,
  op_hash     text not null,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
comment on table public.stock_products is 'Sản phẩm có theo dõi kho và ngày bắt đầu. Đơn giao trước ngày này không trừ kho (bước 2).';

create table public.stock_lots (
  id           uuid primary key default gen_random_uuid(),
  seq          bigint generated always as identity unique,
  sku          text not null references public.stock_products (sku),
  source       text not null check (source in ('opening', 'purchase', 'borrow', 'count', 'transfer', 'direct', 'order_return')),
  received_on  date not null,
  expires_on   date check (expires_on >= received_on),
  party        text check (length(party) <= 200),
  note         text check (length(note) <= 500),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  order_line_id uuid references public.order_lines (id),
  delivery_no  smallint,
  supplier_id  uuid references public.suppliers (id),
  constraint stock_lots_supplier check (supplier_id is null or source in ('purchase', 'direct')),
  constraint stock_lots_borrow_party check ((source = 'borrow') = (party is not null)),
  constraint stock_lots_direct check ((source = 'direct') = (order_line_id is not null) and (order_line_id is null) = (delivery_no is null))
);
comment on table public.stock_lots is 'Lô thành phẩm. Xuất lô cũ trước: theo received_on, rồi seq.';
comment on column public.stock_lots.source is 'opening: tồn đầu kỳ; purchase: nhập; borrow: hàng vay (party = vay của ai); count: hàng dư lúc đếm khi chưa có lô nào; transfer: chuyển từ loại khác sang; direct: giao thẳng từ xưởng, dành cho đúng dòng đơn order_line_id, lần giao thứ delivery_no; order_return: khách trả hàng của đơn chưa từng trừ kho.';
create index stock_lots_sku_idx on public.stock_lots (sku, received_on, seq);
create index stock_lots_line_idx on public.stock_lots (order_line_id) where order_line_id is not null;
comment on column public.stock_lots.supplier_id is 'Nhập, giao thẳng: của NCC nào; lô này tính vào nợ NCC đó (file 20261222950000). Trống = không theo dõi nợ.';
create index stock_lots_supplier_idx on public.stock_lots (supplier_id) where supplier_id is not null;
create index stock_lots_created_by_idx on public.stock_lots (created_by);

create table public.stock_lot_costs (
  id          bigint generated always as identity primary key,
  lot_id      uuid not null references public.stock_lots (id),
  unit_cost   bigint not null check (unit_cost >= 0),
  note        text check (length(note) <= 500),
  op_id       uuid not null,
  op_hash     text not null,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
comment on table public.stock_lot_costs is 'Giá vốn lô (đồng mỗi kg hoặc mỗi cái). Không sửa: đổi giá là thêm dòng, dòng id lớn nhất là giá đang dùng. Không làm đổi giá vốn đã ghi trên đơn.';
create index stock_lot_costs_lot_idx on public.stock_lot_costs (lot_id, id desc);
create index stock_lot_costs_op_idx on public.stock_lot_costs (op_id);
create index stock_lot_costs_created_by_idx on public.stock_lot_costs (created_by);

-- DANH SÁCH LÝ DO BIẾN ĐỘNG, một chỗ duy nhất. Thêm loại mới = thêm một dòng ở đây (create or replace trong migration mới).
--   chieu: 1 chỉ cộng, -1 chỉ trừ, 0 cả hai. nhom: 'khac' là ghi được qua hh86_kho_xuat_khac (bắt buộc lý do).
create or replace function private.stock_kinds() returns table (kind text, chieu integer, nhom text)
language sql immutable set search_path = '' as $$
  values ('opening',       1, 'dau_ky'),   -- tồn đầu kỳ
         ('purchase',      1, 'nhap'),     -- nhập lô
         ('borrow_in',     1, 'vay'),      -- vay hàng
         ('borrow_return', -1, 'vay'),     -- trả hàng vay
         ('borrow_buy',    0, 'vay'),      -- chuyển hàng vay thành mua: hai dòng ngược nhau trên lô vay, tồn không đổi
         ('spoiled',       -1, 'khac'),    -- hỏng
         ('gift',          -1, 'khac'),    -- biếu
         ('sample',        -1, 'khac'),    -- hàng mẫu
         ('supplier_return', -1, 'tra_xuong'),   -- trả hàng cho xưởng, đúng lô
         ('transfer_out',  -1, 'chuyen'),  -- chuyển loại: vế trừ
         ('transfer_in',   1, 'chuyen'),   -- chuyển loại: vế cộng
         ('sale',          -1, 'don'),     -- đơn Đã giao
         ('sale_fix',      0, 'don'),      -- giao thiếu, giao nhầm, sửa ghi sai (đã duyệt)
         ('sale_undo',     0, 'don'),      -- đưa về chưa giao; hủy cả đơn vì hàng chưa đi
         ('sale_return',   0, 'hang_ve'),  -- hàng hoàn về bán lại được (và bỏ dòng đó)
         ('return_spoiled', 0, 'hang_ve'), -- hàng hoàn về hỏng, khi hàng đã được cộng lại kho hoặc chưa từng trừ
         ('direct_in',     1, 'nhap'),     -- giao thẳng từ xưởng: vế nhập
         ('direct_fix',    0, 'nhap'),     -- sửa số nhận của lô giao thẳng theo số thật giao
         ('count',         0, 'dem'),      -- kiểm đếm
         ('assign',        0, 'gan_lo')    -- gán lô cho phần đã xuất khi thiếu lô (tổng luôn bằng 0)
$$;
revoke all on function private.stock_kinds() from public, anon, authenticated;

create table public.stock_moves (
  id             bigint generated always as identity primary key,
  op_id          uuid not null,
  op_hash        text not null,
  for_op         uuid,
  kind           text not null,
  moved_on       date not null,
  sku            text not null references public.stock_products (sku),
  lot_id         uuid references public.stock_lots (id),
  qty            numeric(12, 3) not null,
  reason         text check (length(reason) <= 500),
  borrow_lot_id  uuid references public.stock_lots (id),
  counted_qty    numeric(12, 3) check (counted_qty >= 0),
  book_qty       numeric(12, 3),
  order_line_id  uuid references public.order_lines (id),
  delivery_no    smallint,
  source_id      uuid,
  supplier_id    uuid references public.suppliers (id),
  tu_kho         boolean not null default false,
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  constraint stock_moves_qty check (qty <> 0 or counted_qty is not null),
  constraint stock_moves_count check (counted_qty is null or (kind = 'count' and qty = 0 and book_qty is not null)),
  constraint stock_moves_borrow check ((borrow_lot_id is null or kind in ('borrow_return', 'borrow_buy')) and (kind <> 'borrow_return' or borrow_lot_id is not null)),
  constraint stock_moves_supplier check (supplier_id is null or kind in ('supplier_return', 'borrow_buy')),
  constraint stock_moves_tu_kho check (not tu_kho or order_line_id is not null),
  constraint stock_moves_assign check (kind <> 'assign' or for_op is not null),
  constraint stock_moves_line check ((kind in ('sale', 'sale_fix', 'sale_undo', 'sale_return', 'return_spoiled')) = (order_line_id is not null)
                                     and (order_line_id is null) = (delivery_no is null))
);
comment on table public.stock_moves is 'Biến động kho thành phẩm. Tồn = tổng qty. Không sửa, không xóa; ghi sai thì "Bỏ lần ghi" thêm dòng đối ứng.';
comment on column public.stock_moves.borrow_lot_id is 'Trả hàng vay: trả cho lần vay (lô vay) nào. Hàng trả thực tế lấy ở lot_id, lô cũ trước. Chuyển vay thành mua: dòng trừ số còn nợ mang lô vay ở đây.';
comment on column public.stock_moves.supplier_id is 'Trả xưởng: trả cho NCC nào. Chuyển vay thành mua: mua của NCC nào.';
comment on column public.stock_moves.counted_qty is 'Kiểm đếm: số đếm được, trên một dòng qty = 0. book_qty là số tồn trên app lúc đó.';
comment on column public.stock_moves.order_line_id is 'Dòng máy chủ tự ghi theo đơn: dòng đơn nào. delivery_no: lần giao thứ mấy (đưa về chưa giao rồi giao lại là lần 2).';
comment on column public.stock_moves.source_id is 'Việc nào làm ra dòng máy chủ tự ghi: đơn, điều chỉnh, hoặc dòng hàng hoàn về. Kiểm đếm có source_id = dòng bù lần đếm do sửa đơn sau khi đếm.';
comment on column public.stock_moves.tu_kho is 'Phần lấy từ kho ghi thêm trên một dòng đơn do xưởng giao thẳng ("Thêm sản phẩm quên ghi", order_adjustments.nguon = kho). Mọi trường hợp khác là false.';
create index stock_moves_line_idx on public.stock_moves (order_line_id) where order_line_id is not null;
create index stock_moves_sku_idx on public.stock_moves (sku, id);
create index stock_moves_lot_idx on public.stock_moves (lot_id);
create index stock_moves_op_idx on public.stock_moves (op_id);
create index stock_moves_for_op_idx on public.stock_moves (for_op) where for_op is not null;
create index stock_moves_borrow_idx on public.stock_moves (borrow_lot_id) where borrow_lot_id is not null;
create index stock_moves_supplier_idx on public.stock_moves (supplier_id) where supplier_id is not null;
create index stock_moves_day_idx on public.stock_moves (moved_on, sku);
create index stock_moves_created_by_idx on public.stock_moves (created_by);

create table public.stock_reviews (
  id             uuid primary key default gen_random_uuid(),
  op_id          uuid not null,
  op_hash        text not null,
  kind           text not null check (kind in ('undo', 'wrong_item')),
  answer         text not null check (answer in ('ask', 'yes', 'no')),
  order_id       uuid not null references public.orders (id),
  order_line_id  uuid not null references public.order_lines (id),
  delivery_no    smallint not null,
  sku            text not null references public.stock_products (sku),
  qty            numeric(12, 3) not null check (qty > 0),
  count_op       uuid,
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  constraint stock_reviews_undo check ((kind = 'undo') = (count_op is not null)),
  constraint stock_reviews_ask check (answer <> 'ask' or kind = 'undo')
);
comment on table public.stock_reviews is 'Hàng có về kho không? undo: đưa về chưa giao sau khi đã đếm kho; máy chủ ghi dòng ask lúc đó, count_op = lần bù tồn. wrong_item: sản phẩm giao nhầm của đơn hủy vì giao không thành; câu hỏi tự tính từ sổ kho, ở đây chỉ có câu trả lời. Chưa có yes hoặc no = chưa rõ.';
create unique index stock_reviews_ask_idx on public.stock_reviews (count_op) where answer = 'ask';
create unique index stock_reviews_yes_idx on public.stock_reviews (count_op) where answer = 'yes';
create index stock_reviews_op_idx on public.stock_reviews (op_id);
create index stock_reviews_order_idx on public.stock_reviews (order_id);
create index stock_reviews_line_idx on public.stock_reviews (order_line_id);
create index stock_reviews_sku_idx on public.stock_reviews (sku);
create index stock_reviews_created_by_idx on public.stock_reviews (created_by);

create or replace function private.stock_moves_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  select * into k from private.stock_kinds() x where x.kind = new.kind;
  if not found then
    raise exception 'HH86_STOCK_KIND';
  end if;
  -- Dòng đối ứng (for_op) thì ngược chiều nên không kiểm chiều.
  if new.for_op is null and k.chieu * new.qty < 0 then
    raise exception 'HH86_STOCK_DIRECTION';
  end if;
  if new.lot_id is not null and (select l.sku from public.stock_lots l where l.id = new.lot_id) <> new.sku then
    raise exception 'HH86_STOCK_LOT_SKU';
  end if;
  return new;
end $$;
create or replace function private.stock_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'HH86_STOCK_LOCKED' using hint = 'Không sửa dòng kho đã ghi. Ghi sai thì bỏ lần ghi rồi ghi lại.';
end $$;
revoke all on function private.stock_moves_guard(), private.stock_locked() from public;

do $$
declare t text;
begin
  foreach t in array array['stock_products', 'stock_lots', 'stock_lot_costs', 'stock_moves', 'stock_reviews'] loop
    execute format('create trigger a_block_delete before delete on public.%I for each row execute function private.block_delete()', t);
    execute format('create trigger a_block_truncate before truncate on public.%I for each statement execute function private.block_delete()', t);
    execute format('create trigger a_locked before update on public.%I for each row execute function private.stock_locked()', t);
    execute format('create trigger b_stamp_created before insert on public.%I for each row execute function private.stamp_created()', t);
    execute format('create trigger z_audit after insert on public.%I for each row execute function private.audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_role(''owner'', ''accountant''))', t || '_select', t);
  end loop;
end $$;
create trigger c_guard before insert on public.stock_moves for each row execute function private.stock_moves_guard();

-- Đơn vị gốc của sản phẩm đã theo dõi kho thì không đổi được (trước nay chỉ khóa khi đã có đơn). Mã lỗi dùng lại mã đang có.
create or replace function private.stock_unit_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.stock_products s where s.sku = old.sku) then
    raise exception 'HH86_UNIT_LOCKED';
  end if;
  return new;
end $$;
revoke all on function private.stock_unit_guard() from public;
create trigger c_stock_unit before update of base_unit on public.products
  for each row when (new.base_unit is distinct from old.base_unit) execute function private.stock_unit_guard();

-- Sao lưu: chép nguyên hàm ở 20261211100000, chỉ thêm 3 bảng NCC và 5 bảng kho (31 lên 39 bảng).
create or replace function public.hh86_sao_luu_xuat() returns json
language plpgsql stable security definer
set search_path = '' set timezone to 'UTC' as $$
declare
  t text;
  raw text;
  names text[] := array['roles', 'profiles', 'settings', 'customer_groups', 'customers', 'products', 'product_costs',
    'group_prices', 'promises', 'orders', 'order_lines', 'order_line_costs', 'order_expenses', 'order_adjustments',
    'expense_categories', 'monthly_expenses', 'month_closes',
    'receivables', 'delivery_reversals', 'return_shippings', 'returned_goods', 'payments', 'deposit_uses', 'credit_releases', 'refunds',
    'payment_allocations', 'contacts', 'balance_checks', 'cash_checks',
    'suppliers', 'supplier_moves', 'supplier_items', 'stock_products', 'stock_lots', 'stock_lot_costs', 'stock_moves', 'stock_reviews', 'backup_log', 'audit_log'];
  parts text[] := '{}';
  fparts text[] := '{}';
  cnt bigint; hash text;
begin
  foreach t in array names loop
    execute format('select coalesce(json_agg(x order by x::text), ''[]''::json)::text from public.%I x', t) into raw;
    parts := parts || (to_json(t)::text || ':' || to_json(raw)::text);
    execute format('select count(*), md5(coalesce(string_agg(x::text, ''|'' order by x::text collate "C"), '''')) from public.%I x', t)
      into cnt, hash;
    fparts := fparts || json_build_object('bang', t, 'so_dong', cnt, 'ma_bam', hash)::text;
  end loop;
  return json_build_object(
    'auth_user_ids', (select coalesce(json_agg(id order by id), '[]'::json) from auth.users),
    'tables', ('{' || array_to_string(parts, ',') || '}')::json,
    'fingerprint', ('[' || array_to_string(fparts, ',') || ']')::json,
    'totals', public.hh86_so_tong(),
    'exported_at', now());
end $$;
revoke execute on function public.hh86_sao_luu_xuat() from public, anon, authenticated;
grant execute on function public.hh86_sao_luu_xuat() to service_role;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261222800000', 'kho_ghi', $hh86_mig$-- Kho thành phẩm, bước 1b (chủ DUYỆT 22/12/2026): các hàm ghi kho. Chỉ CHỦ ghi. Gắn với đơn hàng: file 20261222900000.
--
--   hh86_kho_bat(op, sku, lots)                 bật theo dõi một sản phẩm, kèm tồn đầu kỳ theo lô: [{"qty","cost","expires_on"}], được để [].
--   hh86_kho_nhap_lo(op, sku, qty, cost, …)     nhập một lô.
--   hh86_kho_vay(op, sku, qty, party, …)        vay hàng: thành một lô riêng, ghi vay của ai; giá vốn không bắt buộc.
--   hh86_kho_tra_vay(op, lot, qty, note)        trả hàng vay, theo từng lần vay; không trả quá số còn nợ.
--   hh86_kho_chuyen_mua(op, lot, ncc, cost, con, note)  phần hàng vay còn nợ thành mua: hết nợ hàng, thành nợ tiền NCC; con = số còn vay màn hình đang hiện.
--   hh86_kho_tra_xuong(op, lot, qty, reason, ncc)  trả hàng cho xưởng, đúng lô đã chọn; bắt buộc lý do.
--   hh86_kho_chuyen_loai(op, from, to, qty, note)  trừ loại này, cộng loại kia trong một lần ghi; giá vốn từng lô đi theo.
--   hh86_kho_xuat_khac(op, kind, sku, qty, reason)  hỏng, biếu, hàng mẫu; bắt buộc lý do.
--   Sáu hàm nhập lô, vay, trả vay, trả xưởng, chuyển loại, xuất khác nhận thêm p_dup_ok ở cuối (xem đoạn nghi trùng dưới đây).
--   hh86_kho_kiem_dem(op, rows, note)           kiểm đếm nhiều sản phẩm một lần: [{"sku","counted","seen"}]; seen = số tồn màn hình đang hiện.
--   hh86_kho_sua_gia_lo(op, lot, cost, note)    ghi giá vốn mới cho lô (không đụng giá vốn trên đơn).
--   hh86_kho_bo(op, target, reason)             bỏ một lần ghi: thêm dòng đối ứng.
--   hh86_kho_ton()                              số tồn từng sản phẩm: chủ, kế toán, bán hàng.
--
-- Thứ tự kiểm ở mọi hàm ghi: (1) quyền; (2) mã lần ghi: gửi lại cùng mã, cùng nội dung thì trả lại kết quả, không ghi thêm;
-- khác nội dung thì HH86_REQUEST_CONFLICT; (3) khóa sản phẩm; (4) kiểm nghiệp vụ; (5) ghi.
-- Nhập lô, vay, trả vay, trả xưởng, xuất khác, chuyển loại: nội dung giống hệt một lần ghi trong 30 phút (không tính ghi chú, lý do; bỏ qua lần đã bị bỏ) thì báo
-- HH86_NGHI_TRUNG, app hỏi lại rồi gửi cùng mã với p_dup_ok = true (Codex soát b0efd1b mục 6, chủ DUYỆT 26/12/2026). Kiểm sau khi khóa sản phẩm, ngay trước khi ghi.
-- Xuất quá số tồn KHÔNG bị chặn: phần thiếu ghi không có lô, tồn âm, kết quả trả về "thieu": true để app cảnh báo.
-- Luôn đúng sau mỗi lần ghi: mỗi lô còn từ 0 trở lên; còn phần nợ lô thì mọi lô đều hết.

-- 1. Hàm dùng chung ------------------------------------------------------------------------------------------------
create or replace function private.stock_hash(variadic p text[]) returns text
language sql immutable set search_path = '' as $$ select md5(array_to_json(p)::text) $$;

-- Nghi trùng. Mã nội dung của sáu loại ghi trên gồm hai phần "nội dung.ghi chú"; so phần đầu là so nội dung không tính ghi chú.
create or replace function private.stock_dup(p_op uuid, p_sku text, p_hash text, p_ok boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
declare old record;
begin
  if coalesce(p_ok, false) then
    return;
  end if;
  select m.op_id, m.created_at into old from public.stock_moves m
   where m.sku = p_sku and m.for_op is null and m.op_id <> p_op and m.created_at > now() - interval '30 minutes' and split_part(m.op_hash, '.', 1) = split_part(p_hash, '.', 1)
     and not exists (select 1 from public.stock_moves v where v.for_op = m.op_id and v.kind not in ('assign', 'direct_fix')) order by m.id desc limit 1;
  if found then
    raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('id', old.op_id, 'at', old.created_at)::text;
  end if;
end $$;

-- Mở đầu mọi lần ghi. Trả về true nếu lần ghi này đã có (gửi lại).
create or replace function private.stock_begin(p_op uuid, p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if not private.has_role('owner') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_op is null then
    raise exception 'HH86_STOCK_REQ';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_op::text));
  select x.op_hash into h from (
    select m.op_hash from public.stock_moves m where m.op_id = p_op
    union all select s.op_hash from public.stock_products s where s.op_id = p_op
    union all select v.op_hash from public.stock_reviews v where v.op_id = p_op
    union all select n.op_hash from public.supplier_moves n where n.op_id = p_op
    union all select n.op_hash from public.suppliers n where n.op_id = p_op
    union all select c.op_hash from public.stock_lot_costs c where c.op_id = p_op) x limit 1;
  if h is null then
    return false;
  end if;
  if h <> p_hash then
    raise exception 'HH86_REQUEST_CONFLICT';
  end if;
  return true;
end $$;

-- Khóa sản phẩm đang theo dõi kho. Mọi việc ghi của một sản phẩm xếp hàng ở đây; nhiều sản phẩm thì khóa theo thứ tự mã.
create or replace function private.stock_lock(p_sku text) returns public.stock_products
language plpgsql security definer set search_path = '' as $$
declare s public.stock_products;
begin
  select * into s from public.stock_products x where x.sku = p_sku for update;
  if not found then
    raise exception 'HH86_STOCK_OFF';
  end if;
  return s;
end $$;

create or replace function private.stock_qty_check(p_sku text, p_qty numeric, p_zero boolean default false) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  -- NaN lớn hơn mọi số nên cũng bị chặn ở đây.
  if p_qty is null or p_qty < 0 or (p_qty = 0 and not p_zero) or p_qty >= 1000000 or p_qty <> round(p_qty, 3) then
    raise exception 'HH86_STOCK_QTY';
  end if;
  if p_qty <> trunc(p_qty) and (select p.base_unit from public.products p where p.sku = p_sku) = 'piece' then
    raise exception 'HH86_STOCK_QTY_WHOLE';
  end if;
end $$;

create or replace function private.stock_text(p text, p_max integer, p_code text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := nullif(btrim(p), '');
begin
  if v is null and p_code is not null then
    raise exception '%', p_code;
  end if;
  if length(v) > p_max then
    raise exception 'HH86_STOCK_TEXT_LONG';
  end if;
  return v;
end $$;

-- NCC gửi lên phải có thật. Trống = không theo dõi nợ.
create or replace function private.stock_supplier(p_supplier uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_supplier is not null and not exists (select 1 from public.suppliers s where s.id = p_supplier) then
    raise exception 'HH86_NCC_NOT_FOUND';
  end if;
  return p_supplier;
end $$;

create or replace function private.stock_balance(p_sku text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.qty), 0) from public.stock_moves m where m.sku = p_sku $$;

-- Các lô còn hàng, lô cũ trước.
create or replace function private.stock_open_lots(p_sku text) returns table (lot_id uuid, con numeric)
language sql stable security definer set search_path = '' as $$
  select l.id, sum(m.qty) from public.stock_lots l join public.stock_moves m on m.lot_id = l.id
   where l.sku = p_sku group by l.id, l.received_on, l.seq having sum(m.qty) > 0 order by l.received_on, l.seq $$;

-- Gán lô còn hàng cho phần đã xuất khi thiếu lô: phần nợ lâu nhất trước. Tổng tồn không đổi.
create or replace function private.stock_fill(p_op uuid, p_hash text, p_sku text) returns void
language plpgsql security definer set search_path = '' as $$
declare g record; l record; need numeric; x numeric;
begin
  for g in select coalesce(m.for_op, m.op_id) as op, sum(m.qty) as q from public.stock_moves m
            where m.sku = p_sku and m.lot_id is null group by 1 having sum(m.qty) < 0 order by min(m.id) loop
    need := -g.q;
    for l in select * from private.stock_open_lots(p_sku) loop
      exit when need = 0;
      x := least(need, l.con);
      insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty) values
        (p_op, p_hash, g.op, 'assign', private.vn_today(), p_sku, null, x),
        (p_op, p_hash, g.op, 'assign', private.vn_today(), p_sku, l.lot_id, -x);
      need := need - x;
    end loop;
    exit when need > 0;   -- hết lô
  end loop;
end $$;

-- Xuất: lô cũ trước; thiếu thì phần còn lại không có lô.
create or replace function private.stock_take(p_op uuid, p_hash text, p_kind text, p_sku text, p_qty numeric, p_reason text,
                                              p_borrow_lot uuid default null, p_source uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare l record; need numeric := p_qty; x numeric;
begin
  for l in select * from private.stock_open_lots(p_sku) loop
    exit when need = 0;
    x := least(need, l.con);
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason, borrow_lot_id, source_id)
    values (p_op, p_hash, p_kind, private.vn_today(), p_sku, l.lot_id, -x, p_reason, p_borrow_lot, p_source);
    need := need - x;
  end loop;
  if need > 0 then
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason, borrow_lot_id, source_id)
    values (p_op, p_hash, p_kind, private.vn_today(), p_sku, null, -need, p_reason, p_borrow_lot, p_source);
  end if;
end $$;

-- Lần ghi này gắn với đúng lô, đúng giá, không chuyển sang lô khác được: trả xưởng, chuyển loại, và đơn giao thẳng của chính lô đó.
create or replace function private.stock_op_fixed(p_op uuid, p_lot uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_moves k where k.op_id = p_op and k.for_op is null and (k.kind in ('supplier_return', 'transfer_out')
    or exists (select 1 from public.stock_lots d where d.id = p_lot and d.order_line_id = k.order_line_id and d.delivery_no = k.delivery_no))) $$;

-- Làm cho một lô có đủ p_need: trả bớt phần các lần xuất khác đang giữ ở lô này về "nợ lô" (lần mới nhất trước); nơi gọi sẽ gán lô khác.
-- Không đụng các lần ghi gắn với đúng lô (private.stock_op_fixed). Không đủ thì từ chối.
create or replace function private.stock_free(p_op uuid, p_hash text, p_sku text, p_lot uuid, p_need numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare con numeric; g record; x numeric;
begin
  select coalesce(sum(m.qty), 0) into con from public.stock_moves m where m.lot_id = p_lot;
  for g in select coalesce(m.for_op, m.op_id) as op, sum(m.qty) as q from public.stock_moves m
            where m.lot_id = p_lot group by 1 having sum(m.qty) < 0 order by max(m.id) desc loop
    exit when con >= p_need;
    continue when private.stock_op_fixed(g.op, p_lot);
    x := least(-g.q, p_need - con);
    insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty) values
      (p_op, p_hash, g.op, 'assign', private.vn_today(), p_sku, p_lot, x),
      (p_op, p_hash, g.op, 'assign', private.vn_today(), p_sku, null, -x);
    con := con + x;
  end loop;
  if con < p_need then
    raise exception 'HH86_STOCK_LOT_USED';
  end if;
end $$;

-- Số của một lô còn trả được cho xưởng = số đã nhận thật − số đã trả (Codex soát a378963 mục 1). Hàng dư lúc kiểm đếm được cộng vào lô để có
-- giá vốn, nhưng không phải hàng xưởng đã giao, nên không tính ở đây. Lô "khách trả hàng": số nhận là phần đã cộng lúc khách trả (dòng đầu của lô).
-- Codex soát 7334225 mục 2 (23/12/2026): bỏ dòng hàng hoàn, hoặc hủy đơn vì hàng chưa đi, thì khách chưa hề trả hàng, nên lô đó không còn
-- số nhận nào. Phải xem theo việc đã bỏ, không theo dòng trừ: lô đã xuất hết thì kho trừ phần bỏ vào lô khác.
create or replace function private.stock_lot_returnable(p_lot uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  with d as (select f.id, f.sku, f.order_line_id, f.source_id from public.stock_moves f join public.stock_lots l on l.id = f.lot_id
              where f.lot_id = p_lot and l.source = 'order_return' order by f.id limit 1)
  select coalesce(sum(m.qty), 0) from public.stock_moves m
   where m.lot_id = p_lot and (m.kind in ('opening', 'purchase', 'direct_in', 'direct_fix', 'supplier_return')
     or m.id = (select d.id from d
                 where not exists (select 1 from public.returned_goods g where g.id = d.source_id and g.voided_at is not null)
                   and not exists (select 1 from public.stock_moves u where u.order_line_id = d.order_line_id and u.sku = d.sku and u.id > d.id
                                      and u.kind = 'sale_undo' and u.for_op is null and u.qty < 0))) $$;

-- Tạo lô và dòng cộng của lô đó (tồn đầu, nhập, vay).
create or replace function private.stock_new_lot(p_op uuid, p_hash text, p_source text, p_kind text, p_sku text, p_qty numeric, p_cost bigint,
                                                 p_received_on date, p_expires_on date, p_party text, p_note text, p_supplier uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare lid uuid;
begin
  if p_expires_on < p_received_on then
    raise exception 'HH86_STOCK_EXPIRY';
  end if;
  if p_cost < 0 then
    raise exception 'HH86_STOCK_COST';
  end if;
  insert into public.stock_lots (sku, source, received_on, expires_on, party, note, supplier_id)
  values (p_sku, p_source, p_received_on, p_expires_on, p_party, p_note, private.stock_supplier(p_supplier)) returning id into lid;
  if p_cost is not null then
    insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, p_cost, p_op, p_hash);
  end if;
  insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason)
  values (p_op, p_hash, p_kind, p_received_on, p_sku, lid, p_qty, p_note);
  return lid;
end $$;

-- Ngày nhập: từ ngày bắt đầu kho đến hôm nay, và không trước lần kiểm đếm gần nhất
-- (hàng nhập trước lần đếm thì đã nằm trong số đếm; ghi thêm là cộng hai lần).
create or replace function private.stock_day(p_s public.stock_products, p_day date) returns date
language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_day, private.vn_today());
begin
  if d > private.vn_today() or d < p_s.started_on then
    raise exception 'HH86_STOCK_DATE';
  end if;
  if d < (select max(m.moved_on) from public.stock_moves m where m.sku = p_s.sku and m.counted_qty is not null) then
    raise exception 'HH86_STOCK_BEFORE_COUNT';
  end if;
  return d;
end $$;

create or replace function private.stock_result(p_op uuid, p_repeat boolean) returns json
language sql stable security definer set search_path = '' as $$
  with k as (select m.sku from public.stock_moves m where m.op_id = p_op
             union select s.sku from public.stock_products s where s.op_id = p_op
             union select v.sku from public.stock_reviews v where v.op_id = p_op
             union select l.sku from public.stock_lot_costs c join public.stock_lots l on l.id = c.lot_id where c.op_id = p_op),
       b as (select k.sku, private.stock_balance(k.sku) as ton from k)
  select json_build_object('op', p_op, 'repeat', p_repeat,
    'ton', (select coalesce(json_agg(json_build_object('sku', b.sku, 'ton', b.ton) order by b.sku), '[]'::json) from b),
    'thieu', (select coalesce(bool_or(b.ton < 0), false) from b)) $$;

-- 2. Bật theo dõi, tồn đầu kỳ -----------------------------------------------------------------------------------------
create or replace function public.hh86_kho_bat(p_op uuid, p_sku text, p_lots jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('bat', p_sku, p_lots::text); x jsonb; n integer; d date := private.vn_today();
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  if not exists (select 1 from public.products p where p.sku = p_sku and p.is_active) then
    raise exception 'HH86_STOCK_SKU';
  end if;
  if p_lots is null or jsonb_typeof(p_lots) <> 'array' then
    raise exception 'HH86_STOCK_LOTS';
  end if;
  insert into public.stock_products (sku, started_on, op_id, op_hash) values (p_sku, d, p_op, h) on conflict (sku) do nothing;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'HH86_STOCK_ALREADY_ON';
  end if;
  for x in select e.value from jsonb_array_elements(p_lots) with ordinality e order by e.ordinality loop
    perform private.stock_qty_check(p_sku, (x ->> 'qty')::numeric);
    if x ->> 'cost' is null then
      raise exception 'HH86_STOCK_COST';
    end if;
    perform private.stock_new_lot(p_op, h, 'opening', 'opening', p_sku, (x ->> 'qty')::numeric, (x ->> 'cost')::bigint,
                                  d, (x ->> 'expires_on')::date, null, null);
  end loop;
  return private.stock_result(p_op, false);
end $$;

-- 3. Nhập lô, vay hàng, trả hàng vay ------------------------------------------------------------------------------------
create or replace function public.hh86_kho_nhap_lo(p_op uuid, p_sku text, p_qty numeric, p_cost bigint, p_received_on date default null,
                                                   p_expires_on date default null, p_note text default null, p_supplier uuid default null, p_dup_ok boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('nhap', p_sku, trim_scale(p_qty)::text, p_cost::text, p_received_on::text, p_expires_on::text, p_supplier::text) || '.' || private.stock_hash(p_note);
        s public.stock_products;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  s := private.stock_lock(p_sku);
  perform private.stock_qty_check(p_sku, p_qty);
  if p_cost is null then
    raise exception 'HH86_STOCK_COST';
  end if;
  perform private.stock_dup(p_op, p_sku, h, p_dup_ok);
  perform private.stock_new_lot(p_op, h, 'purchase', 'purchase', p_sku, p_qty, p_cost, private.stock_day(s, p_received_on), p_expires_on,
                                null, private.stock_text(p_note, 500, null), p_supplier);
  perform private.stock_fill(p_op, h, p_sku);
  return private.stock_result(p_op, false);
end $$;

create or replace function public.hh86_kho_vay(p_op uuid, p_sku text, p_qty numeric, p_party text, p_cost bigint default null,
                                               p_received_on date default null, p_expires_on date default null, p_note text default null, p_dup_ok boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('vay', p_sku, trim_scale(p_qty)::text, p_party, p_cost::text, p_received_on::text, p_expires_on::text) || '.' || private.stock_hash(p_note);
        s public.stock_products;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  s := private.stock_lock(p_sku);
  perform private.stock_qty_check(p_sku, p_qty);
  perform private.stock_dup(p_op, p_sku, h, p_dup_ok);
  perform private.stock_new_lot(p_op, h, 'borrow', 'borrow_in', p_sku, p_qty, p_cost, private.stock_day(s, p_received_on), p_expires_on,
                                private.stock_text(p_party, 200, 'HH86_STOCK_PARTY'), private.stock_text(p_note, 500, null));
  perform private.stock_fill(p_op, h, p_sku);
  return private.stock_result(p_op, false);
end $$;

-- Còn nợ bao nhiêu của một lần vay: số vay (trừ phần đã bỏ) − số đã trả (trừ lần trả đã bỏ).
create or replace function private.stock_borrow_left(p_lot uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(m.qty) from public.stock_moves m where m.lot_id = p_lot and m.kind = 'borrow_in'), 0)
       + coalesce((select sum(m.qty) from public.stock_moves m where m.borrow_lot_id = p_lot), 0) $$;

create or replace function public.hh86_kho_tra_vay(p_op uuid, p_lot uuid, p_qty numeric, p_note text default null, p_dup_ok boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('tra_vay', p_lot::text, trim_scale(p_qty)::text) || '.' || private.stock_hash(p_note); l public.stock_lots;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  select * into l from public.stock_lots x where x.id = p_lot and x.source = 'borrow';
  if not found then
    raise exception 'HH86_STOCK_LOT';
  end if;
  perform private.stock_lock(l.sku);
  perform private.stock_qty_check(l.sku, p_qty);
  if p_qty > private.stock_borrow_left(p_lot) then
    raise exception 'HH86_STOCK_BORROW_OVER';
  end if;
  perform private.stock_dup(p_op, l.sku, h, p_dup_ok);
  perform private.stock_take(p_op, h, 'borrow_return', l.sku, p_qty, private.stock_text(p_note, 500, null), p_lot);
  return private.stock_result(p_op, false);
end $$;

-- 3b. Chuyển vay thành mua (chủ DUYỆT 22/12/2026): cả phần còn nợ của lần vay. Hết nợ hàng, thành nợ tiền NCC theo giá chủ nhập.
-- Tồn không đổi; giá vốn của lô vay thành giá mua. Ghi nhầm thì bỏ lần ghi này bằng hh86_kho_bo.
create or replace function public.hh86_kho_chuyen_mua(p_op uuid, p_lot uuid, p_supplier uuid, p_cost bigint, p_con numeric, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('chuyen_mua', p_lot::text, p_supplier::text, p_cost::text, trim_scale(p_con)::text, p_note); l public.stock_lots; q numeric; nt text; td date := private.vn_today();
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  nt := private.stock_text(p_note, 500, null);
  select * into l from public.stock_lots x where x.id = p_lot and x.source = 'borrow';
  if not found then
    raise exception 'HH86_STOCK_LOT';
  end if;
  if private.stock_supplier(p_supplier) is null then
    raise exception 'HH86_NCC_NOT_FOUND';
  end if;
  if p_cost is null or p_cost < 0 then
    raise exception 'HH86_STOCK_COST';
  end if;
  perform private.stock_lock(l.sku);
  q := private.stock_borrow_left(p_lot);
  if q <= 0 then
    raise exception 'HH86_STOCK_BORROW_OVER';
  end if;
  -- Khóa xong mới so: máy khác vừa ghi hoặc vừa bỏ một lần trả thì số mua đã khác số chủ đang thấy (Codex soát b0efd1b mục 5, 26/12/2026).
  if p_con is distinct from q then
    raise exception 'HH86_STOCK_BORROW_CHANGED';
  end if;
  insert into public.stock_lot_costs (lot_id, unit_cost, note, op_id, op_hash) values (p_lot, p_cost, coalesce(nt, 'Chuyển vay thành mua'), p_op, h);
  insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason, borrow_lot_id, supplier_id) values
    (p_op, h, 'borrow_buy', td, l.sku, p_lot, q, nt, null, null),
    (p_op, h, 'borrow_buy', td, l.sku, p_lot, -q, nt, p_lot, p_supplier);
  return private.stock_result(p_op, false);
end $$;

-- 4. Xuất khác -------------------------------------------------------------------------------------------------------
create or replace function public.hh86_kho_xuat_khac(p_op uuid, p_kind text, p_sku text, p_qty numeric, p_reason text, p_dup_ok boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('xuat_khac', p_kind, p_sku, trim_scale(p_qty)::text) || '.' || private.stock_hash(p_reason); r text;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  if not exists (select 1 from private.stock_kinds() k where k.kind = p_kind and k.nhom = 'khac') then
    raise exception 'HH86_STOCK_KIND';
  end if;
  r := private.stock_text(p_reason, 500, 'HH86_STOCK_REASON');
  perform private.stock_lock(p_sku);
  perform private.stock_qty_check(p_sku, p_qty);
  perform private.stock_dup(p_op, p_sku, h, p_dup_ok);
  perform private.stock_take(p_op, h, p_kind, p_sku, p_qty, r);
  return private.stock_result(p_op, false);
end $$;

-- 4b. Trả hàng cho xưởng: trừ đúng lô đã chọn. Nếu sổ đang ghi lô đó đã xuất bớt cho việc khác thì việc kia chuyển sang lô khác,
-- vì hàng trả đi thật là của lô này. Không trả quá số đã nhận của lô.
create or replace function public.hh86_kho_tra_xuong(p_op uuid, p_lot uuid, p_qty numeric, p_reason text, p_supplier uuid default null, p_dup_ok boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('tra_xuong', p_lot::text, trim_scale(p_qty)::text, p_supplier::text) || '.' || private.stock_hash(p_reason); l public.stock_lots; r text;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  r := private.stock_text(p_reason, 500, 'HH86_STOCK_REASON');
  -- Hàng vay thì dùng hh86_kho_tra_vay.
  select * into l from public.stock_lots x where x.id = p_lot and x.source in ('opening', 'purchase', 'direct', 'order_return');
  if not found then
    raise exception 'HH86_STOCK_LOT';
  end if;
  -- Lô có NCC thì trả đúng NCC đó. Lô không có NCC (tồn đầu…): app hỏi, giảm nợ của NCC được chọn; trống thì không đụng nợ ai.
  if p_supplier <> l.supplier_id then
    raise exception 'HH86_NCC_LOT';
  end if;
  perform private.stock_lock(l.sku);
  perform private.stock_qty_check(l.sku, p_qty);
  if p_qty > private.stock_lot_returnable(p_lot) then
    raise exception 'HH86_STOCK_LOT_RECEIVED';
  end if;
  perform private.stock_dup(p_op, l.sku, h, p_dup_ok);
  perform private.stock_free(p_op, h, l.sku, p_lot, p_qty);
  insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason, supplier_id)
  values (p_op, h, 'supplier_return', private.vn_today(), l.sku, p_lot, -p_qty, r, coalesce(l.supplier_id, private.stock_supplier(p_supplier)));
  perform private.stock_fill(p_op, h, l.sku);
  return private.stock_result(p_op, false);
end $$;

-- 4c. Chuyển loại: lấy lô cũ trước của loại này; mỗi lô nguồn thành một lô bên loại kia, giữ ngày nhập, hạn dùng, giá vốn.
-- Hai loại phải cùng đơn vị. Không chuyển quá số đang có: phần thiếu không có lô nên không có giá vốn để đi theo.
create or replace function public.hh86_kho_chuyen_loai(p_op uuid, p_from text, p_to text, p_qty numeric, p_note text default null, p_dup_ok boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('chuyen', p_from, p_to, trim_scale(p_qty)::text) || '.' || private.stock_hash(p_note); nt text; k text; l record; need numeric := p_qty; x numeric;
        td date := private.vn_today(); lid uuid; c bigint;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  nt := private.stock_text(p_note, 500, null);
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'HH86_STOCK_SKU';
  end if;
  for k in select u from unnest(array[p_from, p_to]) u order by u collate "C" loop
    perform private.stock_lock(k);
  end loop;
  if (select count(distinct p.base_unit) from public.products p where p.sku in (p_from, p_to)) <> 1 then
    raise exception 'HH86_STOCK_UNIT';
  end if;
  perform private.stock_qty_check(p_from, p_qty);
  if p_qty > private.stock_balance(p_from) then
    raise exception 'HH86_STOCK_NOT_ENOUGH';
  end if;
  perform private.stock_dup(p_op, p_from, h, p_dup_ok);
  for l in select o.lot_id, o.con, s.received_on, s.expires_on from private.stock_open_lots(p_from) with ordinality o(lot_id, con, tt)
             join public.stock_lots s on s.id = o.lot_id order by o.tt loop
    exit when need = 0;
    x := least(need, l.con);
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) values (p_op, h, 'transfer_out', td, p_from, l.lot_id, -x, nt);
    insert into public.stock_lots (sku, source, received_on, expires_on, note) values (p_to, 'transfer', l.received_on, l.expires_on, nt) returning id into lid;
    select lc.unit_cost into c from public.stock_lot_costs lc where lc.lot_id = l.lot_id order by lc.id desc limit 1;
    if found then
      insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, c, p_op, h);
    end if;
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) values (p_op, h, 'transfer_in', td, p_to, lid, x, nt);
    need := need - x;
  end loop;
  perform private.stock_fill(p_op, h, p_to);
  return private.stock_result(p_op, false);
end $$;

-- Lô nhận phần dư lúc đếm: lô mới nhất chưa bị bỏ; không có thì tạo lô chưa có giá vốn.
create or replace function private.stock_last_lot(p_sku text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare lid uuid;
begin
  select l.id into lid from public.stock_lots l where l.sku = p_sku
     and (l.source = 'count' or (select sum(m.qty) from public.stock_moves m where m.lot_id = l.id and m.kind in ('opening', 'purchase', 'borrow_in', 'transfer_in')) > 0)
   order by l.received_on desc, l.seq desc limit 1;
  if lid is null then
    insert into public.stock_lots (sku, source, received_on) values (p_sku, 'count', private.vn_today()) returning id into lid;
  end if;
  return lid;
end $$;

-- 5. Kiểm đếm --------------------------------------------------------------------------------------------------------
-- Khớp cũng ghi một dòng (qty = 0) để biết đã đếm. Thiếu: trừ lô cũ trước. Dư: cộng vào lô mới nhất; chưa có lô nào thì tạo lô "dư lúc đếm"
-- chưa có giá vốn. Số tồn đã đổi so với lúc màn hình hiện thì không ghi gì (HH86_STOCK_CHANGED), để không chốt nhầm chênh lệch.
create or replace function public.hh86_kho_kiem_dem(p_op uuid, p_rows jsonb, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('dem', p_rows::text, p_note); r record; nt text; book numeric; d numeric; lid uuid; td date := private.vn_today();
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  nt := private.stock_text(p_note, 500, null);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0
     or (select count(distinct e ->> 'sku') <> count(*) from jsonb_array_elements(p_rows) e) then
    raise exception 'HH86_STOCK_ROWS';
  end if;
  for r in select e ->> 'sku' as sku, (e ->> 'counted')::numeric as counted, (e ->> 'seen')::numeric as seen
             from jsonb_array_elements(p_rows) e order by (e ->> 'sku') collate "C" loop
    perform private.stock_lock(r.sku);
    perform private.stock_qty_check(r.sku, r.counted, true);
    book := private.stock_balance(r.sku);
    if r.seen is distinct from book then
      raise exception 'HH86_STOCK_CHANGED';
    end if;
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, qty, reason, counted_qty, book_qty)
    values (p_op, h, 'count', td, r.sku, 0, nt, r.counted, book);
    d := r.counted - book;
    if d < 0 then
      perform private.stock_take(p_op, h, 'count', r.sku, -d, nt);
    elsif d > 0 then
      lid := private.stock_last_lot(r.sku);
      insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) values (p_op, h, 'count', td, r.sku, lid, d, nt);
      perform private.stock_fill(p_op, h, r.sku);
    end if;
  end loop;
  return private.stock_result(p_op, false);
end $$;

-- 6. Giá vốn lô ------------------------------------------------------------------------------------------------------
create or replace function public.hh86_kho_sua_gia_lo(p_op uuid, p_lot uuid, p_cost bigint, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('gia', p_lot::text, p_cost::text, p_note); l public.stock_lots;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  select * into l from public.stock_lots x where x.id = p_lot;
  if not found then
    raise exception 'HH86_STOCK_LOT';
  end if;
  perform private.stock_lock(l.sku);
  if p_cost is null or p_cost < 0 then
    raise exception 'HH86_STOCK_COST';
  end if;
  -- Lô chưa có giá thì ghi lần đầu không cần lý do; đổi giá đã có thì phải có.
  insert into public.stock_lot_costs (lot_id, unit_cost, note, op_id, op_hash)
  values (p_lot, p_cost, private.stock_text(p_note, 500,
            case when exists (select 1 from public.stock_lot_costs c where c.lot_id = p_lot) then 'HH86_STOCK_REASON' end), p_op, h);
  return private.stock_result(p_op, false);
end $$;

-- Lần giao thẳng này còn thuộc một đơn Đã giao: không bỏ được phần nhập (Antigravity soát 6d8caa8 mục A1, chủ DUYỆT 25/12/2026). Khách đã trả đủ hàng thì vẫn vậy:
-- xưởng đã giao thật, bỏ thì mất nợ xưởng. Muốn bỏ: đưa đơn về chưa giao hoặc hủy đơn trước. Màn Kho (hh86_kho_mo) dùng chung hàm này để hiện nút Bỏ.
create or replace function private.stock_direct_delivered(p_op uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_moves m join public.stock_lots d on d.id = m.lot_id join public.order_lines l on l.id = d.order_line_id
                   join public.orders o on o.id = l.order_id where m.op_id = p_op and m.kind = 'direct_in' and m.for_op is null and o.status = 'delivered') $$;

-- Lần ghi này đã có lần kiểm đếm sau nó: số đếm đã gồm nó, không bỏ được nữa. Dùng chung cho hh86_kho_bo và nút Bỏ của màn Kho.
-- Hàng giao thẳng không nằm trong kho lúc xưởng giao, nên xét TỪNG LÔ: lô nào đã có hàng về kho (khách trả, đưa về chưa giao, hủy vì hàng chưa đi) rồi mới kiểm đếm
-- thì khóa cả lần ghi (chủ DUYỆT 26/12/2026; Codex, Antigravity soát b0efd1b). Mốc là lần ĐẦU TIÊN hàng của chính dòng đơn, chính lần giao đó về kho; phần lấy từ kho
-- ghi thêm trên dòng đó (tu_kho) không phải hàng xưởng giao nên không tính. Nợ xưởng ghi nhầm thì điều chỉnh ở Nhà cung cấp, có lý do.
create or replace function private.stock_counted_after(p_op uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id
     cross join lateral (select case when m.kind <> 'direct_in' then (select max(x.id) from public.stock_moves x where x.op_id = p_op and x.for_op is null)
        else (select min(u.id) from public.stock_moves u where u.order_line_id = l.order_line_id and u.delivery_no = l.delivery_no and u.sku = m.sku
                 and u.kind in ('sale_return', 'sale_undo') and u.qty > 0 and not u.tu_kho) end as id) moc
    where m.op_id = p_op and m.for_op is null
      and exists (select 1 from public.stock_moves c where c.sku = m.sku and c.counted_qty is not null and c.id > moc.id)) $$;

-- Vì sao lần ghi này không bỏ được: trả mã lỗi, bỏ được thì trống. MỘT chỗ duy nhất, dùng chung cho hh86_kho_bo (kiểm sau khi khóa) và nút Bỏ của màn Kho
-- (hh86_kho_mo), để nút không hiện khi máy chủ sẽ từ chối (Codex soát b0efd1b mục 8, Antigravity mục A-3, 26/12/2026).
create or replace function private.stock_void_block(p_op uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare ks text[] := (select array_agg(distinct m.kind) from public.stock_moves m where m.op_id = p_op and m.for_op is null);
begin
  if ks is null then return 'HH86_STOCK_OP'; end if;
  if ks && array['sale', 'sale_fix', 'sale_undo', 'sale_return', 'return_spoiled'] then return 'HH86_STOCK_FROM_ORDER'; end if;
  if ks && array['opening', 'count'] then return 'HH86_STOCK_NO_VOID'; end if;
  if 'direct_in' = any (ks) and private.stock_direct_delivered(p_op) then return 'HH86_STOCK_DIRECT_DELIVERED'; end if;
  if exists (select 1 from public.stock_moves m where m.for_op = p_op and m.kind not in ('assign', 'direct_fix')) then return 'HH86_STOCK_VOIDED'; end if;
  -- Chuyển vay thành mua không đổi tồn, nên bỏ được cả sau lần đếm.
  if 'borrow_buy' = any (ks) then return null; end if;
  -- Mọi lô của lần ghi đã về 0 (ví dụ xưởng giao thẳng 2 kg rồi Sửa ghi sai bớt hết): không còn gì để bỏ. Để nguyên thì bấm Bỏ báo xong mà không ghi dòng nào,
  -- nút hiện mãi (phiên soát 5b167f7 mục 2, chủ DUYỆT 26/12/2026).
  if not exists (select 1 from public.stock_moves m where coalesce(m.for_op, m.op_id) = p_op group by m.sku, m.lot_id having sum(m.qty) <> 0) then return 'HH86_STOCK_NOTHING_LEFT'; end if;
  if private.stock_counted_after(p_op) then return case when 'direct_in' = any (ks) then 'HH86_STOCK_DIRECT_COUNTED' else 'HH86_STOCK_COUNTED' end; end if;
  if exists (select 1 from public.stock_moves m where m.op_id = p_op and m.for_op is null and m.kind = 'borrow_in' and private.stock_borrow_left(m.lot_id) <> m.qty) then
    return 'HH86_STOCK_BORROW_RETURNED';
  end if;
  -- Phần lần ghi này đã cộng vào lô thì lô phải lấy lại đủ: số đang còn, cộng phần các lần xuất khác đang giữ mà chuyển sang lô khác được (như private.stock_free).
  -- Lô còn đủ số chỉ nhờ hàng dư lúc đếm: phần đã trả xưởng vẫn phải bỏ trước, nếu không số trả sẽ lớn hơn số nhận.
  if exists (select 1 from (select m.sku, m.lot_id, sum(m.qty) as q from public.stock_moves m where coalesce(m.for_op, m.op_id) = p_op group by m.sku, m.lot_id having sum(m.qty) > 0) g
      where (g.lot_id is not null and ks && array['purchase', 'direct_in'] and private.stock_lot_returnable(g.lot_id) < g.q)
         or (select coalesce(sum(x.q), 0) - coalesce(sum(x.q) filter (where x.q < 0 and not private.stock_op_fixed(x.op, g.lot_id)), 0)
               from (select coalesce(m.for_op, m.op_id) as op, sum(m.qty) as q from public.stock_moves m where m.lot_id = g.lot_id group by 1) x) < g.q) then
    return 'HH86_STOCK_LOT_USED';
  end if;
  return null;
end $$;

-- 7. Bỏ một lần ghi ---------------------------------------------------------------------------------------------------
-- Không bỏ được: tồn đầu kỳ và kiểm đếm (sai số thì đếm lại, sai giá thì sửa giá lô); lần ghi trước lần đếm gần nhất
-- (số đếm đã bù phần sai rồi, bỏ nữa là bù hai lần); lần vay đã trả một phần (bỏ lần trả trước); lần nhập mà lô đã trả xưởng
-- hoặc chuyển loại (bỏ lần đó trước). Chuyển loại thì bỏ cả hai vế. Dòng máy chủ ghi theo đơn thì sửa ở đơn, không bỏ ở kho.
-- Lần ghi mà mọi lô đã về 0 thì không còn gì để bỏ.
-- Giao thẳng: chỉ bỏ được phần nhập khi đơn đã đưa về chưa giao hoặc đã hủy, lô còn đủ, và chưa kiểm đếm từ lúc hàng về kho.
create or replace function public.hh86_kho_bo(p_op uuid, p_target uuid, p_reason text) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('bo', p_target::text, p_reason); r text; ks text[]; sks text[]; k text; g record; td date := private.vn_today();
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  r := private.stock_text(p_reason, 500, 'HH86_STOCK_REASON');
  -- Dòng gốc của lần ghi (không tính dòng gán lô, dòng đối ứng).
  select array_agg(distinct m.kind), array_agg(distinct m.sku collate "C" order by m.sku collate "C") into ks, sks
    from public.stock_moves m where m.op_id = p_target and m.for_op is null;
  if ks is null then
    raise exception 'HH86_STOCK_OP';
  end if;
  -- Giao thẳng: khóa đơn trước (đơn luôn khóa trước sản phẩm), rồi mới xem đơn còn Đã giao không: người khác đang bấm giao lại thì chờ xong mới xét.
  if 'direct_in' = any (ks) then
    perform 1 from public.orders o where o.id in (select l.order_id from public.stock_moves m join public.stock_lots d on d.id = m.lot_id
      join public.order_lines l on l.id = d.order_line_id where m.op_id = p_target) order by o.id for update;
  end if;
  foreach k in array sks loop
    perform private.stock_lock(k);
  end loop;
  -- Một lần giao thẳng có thể gồm nhiều NCC: khóa cả nhóm theo mã.
  perform private.supplier_lock_all(array(select coalesce(m.supplier_id, l.supplier_id) from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id where m.op_id = p_target));
  -- Khóa xong mới xét: người khác vừa ghi thì chờ họ xong.
  r := private.stock_void_block(p_target);
  if r is not null then
    raise exception '%', r;
  end if;
  r := private.stock_text(p_reason, 500, 'HH86_STOCK_REASON');
  -- Chuyển vay thành mua không đổi tồn, nên bỏ được cả sau lần đếm: hai dòng ngược lại, lần vay lại còn nợ hàng.
  if 'borrow_buy' = any (ks) then
    insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, reason, borrow_lot_id, supplier_id)
    select p_op, h, p_target, m.kind, td, m.sku, m.lot_id, -m.qty, r, m.borrow_lot_id, m.supplier_id from public.stock_moves m where m.op_id = p_target and m.for_op is null order by m.id;
    return private.stock_result(p_op, false);
  end if;
  -- Đảo đúng phần lần ghi đang giữ ở từng lô (kể cả phần được gán lô sau). Phần đã cộng vào lô thì lô phải đủ số mới bỏ được.
  for g in select m.sku, m.lot_id, sum(m.qty) as q,
                  (select o.kind from public.stock_moves o where o.op_id = p_target and o.for_op is null and o.sku = m.sku limit 1) as kind,
                  (select o.borrow_lot_id from public.stock_moves o where o.op_id = p_target and o.for_op is null and o.sku = m.sku limit 1) as blot,
                  (select o.supplier_id from public.stock_moves o where o.op_id = p_target and o.for_op is null and o.sku = m.sku limit 1) as ncc
             from public.stock_moves m where coalesce(m.for_op, m.op_id) = p_target
            group by m.sku, m.lot_id having sum(m.qty) <> 0 order by m.sku collate "C", min(m.id) loop
    if g.q > 0 then
      perform private.stock_free(p_op, h, g.sku, g.lot_id, g.q);
    end if;
    insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, reason, borrow_lot_id, supplier_id)
    values (p_op, h, p_target, g.kind, td, g.sku, g.lot_id, -g.q, r, g.blot, g.ncc);
  end loop;
  foreach k in array sks loop
    perform private.stock_fill(p_op, h, k);
  end loop;
  return private.stock_result(p_op, false);
end $$;

-- 8. Xem số tồn -------------------------------------------------------------------------------------------------------
create or replace function public.hh86_kho_ton() returns table (sku text, ton numeric, started_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant', 'sales') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query select s.sku, private.stock_balance(s.sku), s.started_on from public.stock_products s order by s.sku;
end $$;

-- 9. Quyền gọi hàm ------------------------------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname = 'private' and p.proname like 'stock\_%') or (n.nspname = 'public' and p.proname like 'hh86\_kho\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261222900000', 'kho_don', $hh86_mig$-- Kho thành phẩm, bước 2 (chủ DUYỆT 22/12/2026, docs/kho-thanh-pham.md mục 1): gắn kho với đơn hàng, và giao thẳng từ xưởng.
-- orders_after và mọi hàm tiền giữ nguyên từng chữ. Kho chỉ ĐỌC đơn, điều chỉnh, hàng hoàn về, yêu cầu hủy việc giao.
-- Ba chỗ gắn, chạy SAU phần tiền: orders.zz_stock, order_adjustments và returned_goods đều có zz_stock_ins, zz_stock_upd.
-- Đơn không có sản phẩm nào bật kho: thoát ngay, không khóa, không thêm dòng nào.
--
-- Cách làm: lúc giao thì trừ. Sau đó mỗi khi đơn đổi, tính lại số lẽ ra đã xuất của từng dòng đơn (stock_order_want), so với sổ kho,
-- ghi đúng phần chênh. Nhờ vậy chạy lại bao nhiêu lần cũng không trừ thừa.
--
-- Đơn giao trước khi bật kho (so ngày giao với ngày bắt đầu, không so giờ bấm giao): không trừ, sửa đơn không đụng kho;
-- chỉ khi khách trả hàng bán lại được sau ngày bật thì hàng về thành một lô mới, giá vốn theo đơn.
--
-- Sửa đơn sau khi đã kiểm đếm (giao thiếu, giao nhầm, sửa ghi sai, đưa về chưa giao, hủy vì hàng chưa đi): số đếm đã gồm phần sai đó,
-- nên kho ghi thêm một dòng 'count' ngược lại: tồn không đổi, giá vốn của đơn vẫn đúng. Hàng khách trả về thì luôn cộng.
-- Riêng "đưa về chưa giao": hàng có thể đã về thật sau lần đếm, nên máy chủ ghi thêm một câu hỏi cho chủ (mục 7b).
--
-- Thứ tự khóa: đơn, dòng đơn, khách, rồi mới đến sản phẩm trong kho (theo mã). Kho luôn khóa sau cùng.

-- 0. Hàng ghi thêm lấy từ đâu (Antigravity soát 6d8caa8 mục A3, chủ DUYỆT 25/12/2026) ------------------------------------
-- Đơn có hàng xưởng giao thẳng: "Thêm sản phẩm quên ghi" phải nói rõ hàng lấy từ kho hay do đúng xưởng của dòng đơn đó giao. Không nói thì từ chối, không đoán.
--   kho   trừ tồn, không đụng nợ xưởng;   xuong  xưởng của dòng đơn (order_line_id) giao thêm: như cách tính trước nay;
--   trống dùng cho mọi điều chỉnh khác (trả hàng, đổi giá, giao thiếu, giao nhầm) và cho đơn không có hàng giao thẳng: như trước nay.
alter table public.order_adjustments add column nguon text;
alter table public.order_adjustments add constraint order_adjustments_nguon check (nguon is null or (nguon in ('kho', 'xuong') and kind = 'entry_fix'));
comment on column public.order_adjustments.nguon is 'Sửa ghi sai trên đơn có hàng xưởng giao thẳng: phần này lấy từ kho (kho) hay do xưởng của dòng đơn giao (xuong). Trống: không cần nói.';

-- 1. Hàm dùng chung ------------------------------------------------------------------------------------------------
-- Khóa mọi sản phẩm có kho liên quan đến đơn. Trả về false nếu không có sản phẩm nào: không làm gì.
create or replace function private.stock_order_lock(p_order uuid, p_ncc uuid[] default '{}') returns boolean
language plpgsql security definer set search_path = '' as $$
declare k text[];
begin
  select array_agg(s.sku) into k from public.stock_products s where s.sku in (
    select l.sku from public.order_lines l where l.order_id = p_order
    union select a.sku from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = p_order
    union select g.sku from public.returned_goods g where g.order_id = p_order
    union select m.sku from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order);
  if k is null then
    return false;
  end if;
  perform 1 from public.customers c where c.id = (select o.customer_id from public.orders o where o.id = p_order) for update;
  perform 1 from public.stock_products s where s.sku = any (k) order by s.sku collate "C" for update;
  -- NCC của các lô giao thẳng trong đơn (và p_ncc: NCC sắp giao): khóa sau sản phẩm, cả nhóm một lần theo mã, để hai đơn nhiều NCC không khóa chéo.
  perform private.supplier_lock_all(array(select d.supplier_id from public.stock_lots d join public.order_lines l on l.id = d.order_line_id where l.order_id = p_order and d.supplier_id is not null) || p_ncc);
  return true;
end $$;

-- Lần giao thứ mấy: 1 + số lần đã đưa về chưa giao.
create or replace function private.stock_delivery_no(p_order uuid) returns smallint
language sql stable security definer set search_path = '' as $$
  select (1 + count(*))::smallint from public.delivery_reversals d where d.order_id = p_order and d.kind = 'undo_delivery' and d.status = 'approved' $$;

-- Xuất cho một dòng đơn: lô trong p_first trước, rồi lô trong p_then, rồi lô cũ trước; thiếu thì phần còn lại không có lô.
create or replace function private.stock_order_take(p_kind text, p_line uuid, p_no smallint, p_source uuid, p_sku text, p_qty numeric,
                                                    p_first uuid[] default '{}', p_then uuid[] default '{}', p_kho boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare op uuid := gen_random_uuid(); h text := private.stock_hash('don', p_source::text); td date := private.vn_today(); l record; need numeric := p_qty; x numeric;
begin
  for l in select o.lot_id, o.con from private.stock_open_lots(p_sku) with ordinality o(lot_id, con, tt)
            order by case when o.lot_id = any (p_first) then 0 when o.lot_id = any (p_then) then 1 else 2 end, o.tt loop
    exit when need = 0;
    x := least(need, l.con);
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id, tu_kho)
    values (op, h, p_kind, td, p_sku, l.lot_id, -x, p_line, p_no, p_source, p_kho);
    need := need - x;
  end loop;
  if need > 0 then
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id, tu_kho)
    values (op, h, p_kind, td, p_sku, null, -need, p_line, p_no, p_source, p_kho);
  end if;
end $$;

-- Trả lại kho phần một dòng đơn đang giữ: lần xuất sau trước; trong một lần: phần chưa có lô, rồi lô mới trước. Hàng về đúng lô đã xuất.
-- Trả về số chưa trả được (dòng đơn không giữ đủ). p_kho: phần lấy từ kho của dòng xưởng giao thẳng; hai phần không trả lẫn của nhau.
create or replace function private.stock_order_give(p_kind text, p_line uuid, p_no smallint, p_source uuid, p_sku text, p_qty numeric, p_kho boolean default false) returns numeric
language plpgsql security definer set search_path = '' as $$
declare op uuid := gen_random_uuid(); h text := private.stock_hash('don', p_source::text); g record; need numeric := p_qty; x numeric;
begin
  for g in select y.op, y.lot_id, y.q from (
             select coalesce(m.for_op, m.op_id) as op, m.lot_id, sum(m.qty) as q from public.stock_moves m
              where m.sku = p_sku and coalesce(m.for_op, m.op_id) in (
                      select k.op_id from public.stock_moves k where k.order_line_id = p_line and k.sku = p_sku and k.for_op is null and k.tu_kho = p_kho)
              group by 1, 2 having sum(m.qty) < 0) y left join public.stock_lots l on l.id = y.lot_id
            -- Bớt số đã giao thì trả về lô đã xuất bán; bỏ dòng hàng hỏng thì trả về lô đã trừ phần hỏng. Không lấy lẫn của nhau khi còn đúng loại.
            -- Sửa bớt số xưởng giao thẳng: trả vào đúng lô xưởng của dòng, lần giao này trước, để bớt được số nhận (Codex soát b0efd1b mục 3, 26/12/2026).
            order by (p_kind = 'sale_fix' and not p_kho and l.source is not distinct from 'direct' and l.order_line_id = p_line and l.delivery_no = p_no) desc nulls last,
                     exists (select 1 from public.stock_moves k where k.op_id = y.op and k.kind = 'return_spoiled') = (p_kind = 'return_spoiled') desc,
                     (select min(k.id) from public.stock_moves k where k.op_id = y.op) desc, l.received_on desc nulls first, l.seq desc loop
    exit when need = 0;
    x := least(need, -g.q);
    insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id, tu_kho)
    values (op, h, g.op, p_kind, private.vn_today(), p_sku, g.lot_id, x, p_line, p_no, p_source, p_kho);
    need := need - x;
  end loop;
  return need;
end $$;

-- 2. Lúc đơn sang Đã giao ---------------------------------------------------------------------------------------------
create or replace function private.stock_order_deliver(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare no smallint; l record; d uuid;
begin
  if not private.stock_order_lock(p_order) then
    return;
  end if;
  no := private.stock_delivery_no(p_order);
  for l in select ln.id, ln.sku, ln.qty_ordered, coalesce(o.delivery_on, private.vn_today()) >= s.started_on as tinh
             from public.order_lines ln join public.orders o on o.id = ln.order_id join public.stock_products s on s.sku = ln.sku
            where ln.order_id = p_order and ln.removed_at is null
            -- Dòng giao thẳng trừ trước: lô của nó đã vào sổ, để sau thì dòng khác cùng sản phẩm lấy mất (Codex soát a378963 mục 2).
            order by exists (select 1 from public.stock_lots x where x.order_line_id = ln.id and x.delivery_no = no and x.source = 'direct') desc,
                     ln.sku collate "C", ln.created_at, ln.id loop
    select x.id into d from public.stock_lots x where x.order_line_id = l.id and x.delivery_no = no and x.source = 'direct';
    if d is not null then
      -- Giao thẳng từ xưởng: đúng lô của dòng này.
      insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id)
      values (gen_random_uuid(), private.stock_hash('don', p_order::text), 'sale', private.vn_today(), l.sku, d, -l.qty_ordered, l.id, no, p_order);
    elsif l.tinh or exists (select 1 from public.stock_moves m where m.order_line_id = l.id and m.kind = 'sale') then
      -- Đơn đã từng trừ kho rồi đưa về chưa giao: giao lại thì luôn trừ, dù ngày giao bị sửa lùi.
      perform private.stock_order_take('sale', l.id, no, p_order, l.sku, l.qty_ordered);
    end if;
  end loop;
end $$;

-- Số khách còn giữ của một sản phẩm trên dòng đơn do xưởng giao thẳng, chia theo nguồn (Codex soát b0efd1b mục 1, 26/12/2026). MỘT chỗ tính duy nhất, app chỉ hiện.
-- Diễn lại các điều chỉnh đã duyệt theo thứ tự duyệt: khách trả thì trừ phần xưởng giao trước, hết mới tới phần lấy từ kho; điều chỉnh khác vào đúng nguồn đã ghi.
-- tra_kho: trong lần trả p_tra, bao nhiêu là của phần lấy từ kho. Không tính phần hàng hỏng khách chịu (customer_bears): không sửa bớt được, không đụng kho.
create or replace function private.stock_source_left(p_line uuid, p_sku text, p_tra uuid default null) returns table (xuong numeric, kho numeric, tra_kho numeric)
language plpgsql stable security definer set search_path = '' as $$
declare a record; x numeric;
begin
  select case when l.sku = p_sku then l.qty_ordered else 0 end into xuong from public.order_lines l where l.id = p_line;
  kho := 0; tra_kho := 0;
  for a in select y.id, y.kind, y.qty_change as q, y.nguon from public.order_adjustments y
            where y.order_line_id = p_line and y.sku = p_sku and y.status = 'approved' and y.kind in ('short', 'wrong_item', 'entry_fix', 'return')
            order by coalesce(y.approved_at, y.created_at), y.created_at, y.id loop
    if a.kind = 'return' then
      x := least(-a.q, greatest(xuong, 0));
      xuong := xuong - x; kho := kho + a.q + x;
      if a.id = p_tra then tra_kho := -a.q - x; end if;
    elsif a.nguon = 'kho' then kho := kho + a.q;
    else xuong := xuong + a.q;
    end if;
  end loop;
  return next;
end $$;

-- 3. Số lẽ ra đã xuất của từng dòng đơn, tính từ đơn hiện tại ------------------------------------------------------------
-- "Đã trừ" = lần giao đó có dòng 'sale' trong sổ kho. Sản phẩm giao nhầm sang (khác sản phẩm của dòng) thì so ngày và giờ giao với lúc bật kho.
-- kho: phần của want ghi thêm là "lấy từ kho" trên dòng xưởng giao thẳng (order_adjustments.nguon); dòng khác luôn 0 vì cả dòng đã là hàng kho.
create or replace function private.stock_order_want(p_order uuid) returns table (line_id uuid, sku text, want numeric, kho numeric)
language sql stable security definer set search_path = '' as $$
  with o as (
    select x.id, x.status, x.delivered_at, x.delivery_on, private.stock_delivery_no(x.id) as no, c.id as cancel_id,
           -- Đơn đang tính là đã xuất: đã giao, hoặc hủy cả đơn mà hàng đã đi.
           (x.status = 'delivered' or (c.id is not null and c.cancel_kind is distinct from 'before_delivery')) as da_di,
           coalesce(c.cancel_kind = 'before_delivery', false) as chua_di
      from public.orders x left join public.delivery_reversals c on c.order_id = x.id and c.kind = 'cancel_order' and c.status = 'approved'
     where x.id = p_order),
  sale as (select distinct m.order_line_id, m.delivery_no from public.stock_moves m join public.order_lines l on l.id = m.order_line_id
            where l.order_id = p_order and m.kind = 'sale'),
  undo as (select d.id, row_number() over (order by d.decided_at, d.created_at, d.id) as no from public.delivery_reversals d
            where d.order_id = p_order and d.kind = 'undo_delivery' and d.status = 'approved'),
  ln as (select l.id, l.sku, l.qty_ordered, exists (select 1 from sale s, o where s.order_line_id = l.id and s.delivery_no = o.no) as tru,
                exists (select 1 from public.stock_lots d, o where d.order_line_id = l.id and d.delivery_no = o.no) as thang
           from public.order_lines l where l.order_id = p_order),
  rg as (select g.id, g.order_line_id, g.condition, g.qty, g.adjustment_id, g.reversal_id, g.created_at, coalesce(a.sku, g.sku) as sku
           from public.returned_goods g left join public.order_adjustments a on a.id = g.adjustment_id where g.order_id = p_order and g.voided_at is null),
  -- Từng khoản: dòng, sản phẩm, số, và có thuộc phần "đã trừ" không (phần đó không xuống dưới 0).
  k as (
    select ln.id as line_id, ln.sku, ln.qty_ordered as q, true as tru, false as kho from ln, o where o.da_di and ln.tru
    union all
    select ln.id, a.sku, a.qty_change, true, ln.thang and a.nguon is not distinct from 'kho' from o, ln join public.order_adjustments a on a.order_line_id = ln.id join public.stock_products s on s.sku = a.sku
     where o.da_di and a.status = 'approved' and a.kind in ('short', 'wrong_item', 'entry_fix')
       and case when a.sku = ln.sku then ln.tru else s.created_at <= o.delivered_at and coalesce(o.delivery_on, s.started_on) >= s.started_on end
    union all
    -- Hàng về bán lại được: chỉ khi hàng đã đi. Đưa về chưa giao và hủy vì hàng chưa đi thì đã cộng lại hết rồi.
    select ln.id, g.sku, -g.qty, x.tru, false from o, ln join rg g on g.order_line_id = ln.id join public.stock_products s on s.sku = g.sku
     cross join lateral (select case when g.sku = ln.sku then ln.tru else s.created_at <= o.delivered_at and coalesce(o.delivery_on, s.started_on) >= s.started_on end as tru) x
     where o.da_di and g.condition = 'resell' and (g.adjustment_id is not null or g.reversal_id = o.cancel_id) and (x.tru or g.created_at >= s.created_at)
    union all
    -- Hàng về hỏng: trừ ra khi hàng đã được cộng lại hết, hoặc đơn chưa từng trừ kho.
    select ln.id, g.sku, g.qty, true, false from o, ln join rg g on g.order_line_id = ln.id join public.stock_products s on s.sku = g.sku
     where g.condition = 'discard' and (
           -- Đưa về chưa giao sau khi đã đếm kho: chỉ trừ khi chủ đã trả lời Có. Chưa trả lời hoặc Không thì hàng về chưa hề được cộng vào tồn.
           exists (select 1 from undo u join sale x on x.delivery_no = u.no where u.id = g.reversal_id and x.order_line_id = ln.id
                     and not exists (select 1 from public.stock_reviews h where h.answer = 'ask' and h.order_line_id = ln.id and h.sku = g.sku and h.delivery_no = u.no
                                        and not exists (select 1 from public.stock_reviews y where y.count_op = h.count_op and y.answer = 'yes')))
        or (o.chua_di and ln.tru and (g.adjustment_id is not null or g.reversal_id = o.cancel_id))
        or (g.adjustment_id is null and g.reversal_id is null and g.created_at >= s.created_at))
    union all
    -- Sản phẩm giao nhầm của đơn hủy vì giao không thành, chủ đã trả lời "Có, hàng về kho".
    select v.order_line_id, v.sku, -v.qty, true, false from o join public.stock_reviews v on v.order_id = o.id
     where o.da_di and v.kind = 'wrong_item' and v.answer = 'yes' and v.delivery_no = o.no)
  select k.line_id, k.sku, greatest(coalesce(sum(k.q) filter (where k.tru), 0), 0) + coalesce(sum(k.q) filter (where not k.tru), 0),
         coalesce(sum(k.q) filter (where k.kho), 0) from k group by 1, 2 $$;

-- Hàng khách trả đã được trả tiếp cho xưởng thì không bỏ dòng hàng về, không hủy đơn vì "hàng chưa đi" được: phải bỏ lần trả xưởng trước
-- (chủ DUYỆT 23/12/2026). Nếu không, số trả xưởng thành lớn hơn số đã nhận. p_source: dòng hàng về đang bỏ; null: hủy cả đơn.
--   Lô tạo ra từ chính lần khách trả: cứ còn lần trả xưởng nào là chặn, vì bỏ rồi thì lô không còn số nhận.
--   Hàng về lại lô xưởng đã giao: chặn khi lô không còn đủ số đang bỏ, và lô có lần trả xưởng ghi sau lúc hàng về.
create or replace function private.stock_goods_guard(p_line uuid, p_sku text, p_source uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from (select m.lot_id, min(m.id) as id, sum(m.qty) as q from public.stock_moves m
                    where m.order_line_id = p_line and m.sku = p_sku and m.kind = 'sale_return' and m.qty > 0 and m.lot_id is not null
                      and (p_source is null or m.source_id = p_source) group by 1) v
      join public.stock_lots l on l.id = v.lot_id
     cross join lateral (select l.source = 'order_return' and v.id = (select min(f.id) from public.stock_moves f where f.lot_id = l.id) as rieng) z
     where (z.rieng or (p_source is not null and (select sum(c.qty) from public.stock_moves c where c.lot_id = l.id) < v.q))
       and exists (select 1 from public.stock_moves k where k.lot_id = l.id and k.kind = 'supplier_return' and k.for_op is null and k.id > v.id
                      and not exists (select 1 from public.stock_moves b where b.for_op = k.op_id and b.kind = 'supplier_return'))) then
    raise exception 'HH86_STOCK_GOODS_SENT';
  end if;
end $$;

-- 4. Ghi phần chênh ---------------------------------------------------------------------------------------------------
--   p_mode: 'fix'  điều chỉnh đơn (giao thiếu, giao nhầm, sửa ghi sai);  'undo'  đưa về chưa giao, hủy cả đơn;
--           'goods' ghi hàng hoàn về;  'unvoid' bỏ dòng hàng hoàn về.
create or replace function private.stock_order_sync(p_order uuid, p_mode text, p_source uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; q numeric; con numeric; no smallint; first_sale bigint; dem boolean; d public.stock_lots; op uuid; h text; lid uuid; c bigint; rop uuid; kd text;
begin
  if not private.stock_order_lock(p_order) then
    return;
  end if;
  h := private.stock_hash('don', p_source::text);
  -- Lần giao gần nhất có trừ kho.
  select max(m.delivery_no) into no from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order and m.kind = 'sale';
  select min(m.id) into first_sale from public.stock_moves m join public.order_lines l on l.id = m.order_line_id
   where l.order_id = p_order and m.kind = 'sale' and m.delivery_no = no;
  no := coalesce(no, private.stock_delivery_no(p_order));
  for r in with w as (select * from private.stock_order_want(p_order)),
                -- co: đang giữ; hk: trong đó phần lấy từ kho của dòng xưởng giao thẳng; fk: phần đó do điều chỉnh ghi vào; vk: phần đó đã về kho ở đúng lần p_source.
                a as (select m.order_line_id as line_id, m.sku, -sum(m.qty) as co, coalesce(-sum(m.qty) filter (where m.tu_kho), 0) as hk,
                             coalesce(-sum(m.qty) filter (where m.tu_kho and m.kind = 'sale_fix'), 0) as fk,
                             coalesce(sum(m.qty) filter (where m.tu_kho and m.source_id = p_source and m.qty > 0), 0) as vk
                        from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = p_order group by 1, 2),
                c as (select line_id, sku, coalesce(w.want, 0) - coalesce(a.co, 0) as tong, coalesce(w.kho, 0) - coalesce(a.fk, 0) as sua, coalesce(a.co, 0) - coalesce(a.hk, 0) as hx,
                             coalesce(a.hk, 0) as hk, coalesce(a.vk, 0) as vk from w full join a using (line_id, sku)),
                -- Hàng về của lần trả nào thì chia nguồn đúng như lần trả đó (private.stock_source_left): tv = phần kho của lần trả mà hàng chưa về kho, nv = phần xưởng.
                g as (select y.* from public.returned_goods y where p_mode = 'goods' and y.id = p_source and y.adjustment_id is not null),
                v as (select g.order_line_id as line_id, b.sku, f.tra_kho - z.k as tv, -b.qty_change - f.tra_kho - z.x as nv from g join public.order_adjustments b on b.id = g.adjustment_id
                       cross join lateral private.stock_source_left(g.order_line_id, b.sku, b.id) f
                       cross join lateral (select coalesce(sum(m.qty) filter (where m.tu_kho), 0) as k, coalesce(sum(m.qty) filter (where not m.tu_kho), 0) as x from public.stock_moves m
                                            where m.order_line_id = g.order_line_id and m.sku = b.sku and m.source_id in (select y.id from public.returned_goods y where y.adjustment_id = b.id)) z),
                -- Chia phần chênh cho hai nguồn. Điều chỉnh: đúng nguồn đã ghi. Hàng về của lần trả: như trên. Hàng về khác (hủy đơn): phần xưởng trước, hết mới đến phần lấy từ kho.
                -- Bỏ dòng hàng về: đúng phần lần đó đã trả lại. Dòng không phải giao thẳng thì hk, sua, vk luôn 0: như trước nay.
                e as (select c.*, case when p_mode = 'fix' and (select o.status = 'delivered' from public.orders o where o.id = p_order) then c.sua
                                       when c.tong < 0 and v.tv is not null then -least(c.hk, greatest(v.tv, 0), greatest(-c.tong - greatest(v.nv, 0), 0))
                                       when c.tong < 0 then -least(c.hk, greatest(-c.tong - greatest(c.hx, 0), 0))
                                       when p_mode = 'unvoid' then least(c.tong, c.vk) else 0 end as tk from c left join v using (line_id, sku))
           select e.line_id, e.sku, x.kho, x.lech, e.hk from e cross join lateral (values (false, e.tong - e.tk), (true, e.tk)) x(kho, lech)
            where x.lech <> 0 order by e.sku collate "C", e.line_id, x.lech, x.kho loop
    q := abs(r.lech);
    -- Giao thẳng: hàng không qua kho, nên sửa số đã giao là sửa cả số nhận của xưởng; tồn trong kho không đổi.
    d := null;
    if p_mode = 'fix' and not r.kho then
      select x.* into d from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no order by (x.sku = r.sku) desc, x.seq limit 1;
    end if;
    -- Đã đếm kho từ sau lần giao: số đếm đã gồm phần đang sửa. Hàng giao thẳng thì không nằm trong số đếm.
    dem := p_mode in ('fix', 'undo') and d.id is null
      and (r.kho or not exists (select 1 from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no))
      and exists (select 1 from public.stock_moves m where m.sku = r.sku and m.counted_qty is not null
                     and case when first_sale is null then m.created_at > (select o.delivered_at from public.orders o where o.id = p_order) else m.id > first_sale end);
    if r.lech > 0 then
      if d.id is not null then
        op := gen_random_uuid();
        if d.sku = r.sku then
          select m.op_id into rop from public.stock_moves m where m.lot_id = d.id and m.kind = 'direct_in' and m.for_op is null;
          lid := d.id;
          insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, rop, 'direct_fix', private.vn_today(), r.sku, lid, q, p_source);
        else
          -- Xưởng giao nhầm sang sản phẩm khác: lô riêng, chưa có giá vốn.
          insert into public.stock_lots (sku, source, received_on, order_line_id, delivery_no, supplier_id)
          values (r.sku, 'direct', private.vn_today(), r.line_id, no, d.supplier_id) returning id into lid;
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, 'direct_in', private.vn_today(), r.sku, lid, q, p_source);
        end if;
        perform private.stock_order_take('sale_fix', r.line_id, no, p_source, r.sku, q, array[lid]);
      else
        if dem then
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (gen_random_uuid(), h, 'count', private.vn_today(), r.sku, private.stock_last_lot(r.sku), q, p_source);
          perform private.stock_fill(gen_random_uuid(), h, r.sku);
        end if;
        kd := case p_mode when 'fix' then 'sale_fix' when 'undo' then 'sale_undo' when 'goods' then 'return_spoiled' else 'sale_return' end;
        if p_mode in ('unvoid', 'undo') then
          perform private.stock_goods_guard(r.line_id, r.sku, case p_mode when 'unvoid' then p_source end);
        end if;
        perform private.stock_order_take(kd, r.line_id, no, p_source, r.sku, q,
          coalesce((select array_agg(m.lot_id) from public.stock_moves m where m.source_id = p_source and m.order_line_id = r.line_id and m.lot_id is not null and m.qty > 0 and m.tu_kho = r.kho), '{}'),
          case when p_mode in ('goods', 'unvoid') then coalesce((select array_agg(m.lot_id) from public.stock_moves m where m.order_line_id = r.line_id and m.lot_id is not null and m.tu_kho = r.kho), '{}') else '{}' end, r.kho);
      end if;
    else
      kd := case p_mode when 'fix' then 'sale_fix' when 'undo' then 'sale_undo' when 'goods' then 'sale_return' else 'return_spoiled' end;
      con := private.stock_order_give(kd, r.line_id, no, p_source, r.sku, q, r.kho);
      -- Bớt quá số còn lại của đúng nguồn đã chọn (phần kia đã về kho hoặc không có): từ chối, không lấy sang nguồn khác.
      if con > 0 and (r.kho or (p_mode = 'fix' and r.hk > 0)) then
        raise exception 'HH86_STOCK_SOURCE_QTY';
      end if;
      if con > 0 then
        -- Hàng khách trả của đơn chưa từng trừ kho: thành một lô mới, giá vốn theo đơn (nếu đơn có ghi).
        insert into public.stock_lots (sku, source, received_on) values (r.sku, 'order_return', private.vn_today()) returning id into lid;
        op := gen_random_uuid();
        select g.unit_cost into c from public.returned_goods g left join public.order_adjustments a on a.id = g.adjustment_id
         where g.order_line_id = r.line_id and g.sku = r.sku and coalesce(a.sku, g.sku) = r.sku and g.condition = 'resell' and g.voided_at is null
         order by (g.id = p_source) desc, g.created_at desc limit 1;
        if c is not null then
          insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, c, op, h);
        end if;
        insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, order_line_id, delivery_no, source_id)
        values (op, h, kd, private.vn_today(), r.sku, lid, con, r.line_id, no, p_source);
      elsif d.id is not null then
        -- Bớt số đã giao bao nhiêu thì bớt số nhận của xưởng bấy nhiêu. Dòng này có thể đang giữ hàng của lô khác (hàng xưởng khách trả đã bán cho đơn khác, rồi bỏ dòng
        -- hàng về): khi đó lô xưởng không còn đủ, chuyển phần đơn khác đang giữ ở lô này sang lô khác. Không chuyển được (đã trả xưởng, chuyển loại) thì từ chối.
        for d in select x.* from public.stock_lots x where x.order_line_id = r.line_id and x.delivery_no = no and x.sku = r.sku order by x.seq desc loop
          exit when q = 0;
          select least(q, coalesce(sum(m.qty), 0)) into con from public.stock_moves m where m.lot_id = d.id and m.kind in ('direct_in', 'direct_fix');
          continue when con <= 0;
          op := gen_random_uuid();
          perform private.stock_free(op, h, r.sku, d.id, con);
          select m.op_id into rop from public.stock_moves m where m.lot_id = d.id and m.kind = 'direct_in' and m.for_op is null;
          insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
          values (op, h, rop, 'direct_fix', private.vn_today(), r.sku, d.id, -con, p_source);
          q := q - con;
        end loop;
      elsif dem then
        op := gen_random_uuid();
        perform private.stock_take(op, h, 'count', r.sku, q, null, null, p_source);
        -- Đưa về chưa giao: hỏi chủ hàng có về kho sau lần đếm không. Hủy vì hàng chưa đi thì hàng vẫn ở kho lúc đếm, không cần hỏi.
        if p_mode = 'undo' and (select o.status <> 'cancelled' from public.orders o where o.id = p_order) then
          insert into public.stock_reviews (op_id, op_hash, kind, answer, order_id, order_line_id, delivery_no, sku, qty, count_op)
          values (op, h, 'undo', 'ask', p_order, r.line_id, no, r.sku, q, op);
        end if;
      end if;
      perform private.stock_fill(gen_random_uuid(), h, r.sku);
    end if;
  end loop;
end $$;

-- 5. Ba chỗ gắn -------------------------------------------------------------------------------------------------------
create or replace function private.stock_on_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'delivered' then
    perform private.stock_order_deliver(new.id);
  elsif old.status = 'delivered' then
    perform private.stock_order_sync(new.id, 'undo', new.id);
  end if;
  return null;
end $$;
create trigger zz_stock after update on public.orders
  for each row when (old.status is distinct from new.status) execute function private.stock_on_order();

create or replace function private.stock_on_adjustment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in select l.order_id, min(n.id::text)::uuid as id from new_rows n join public.order_lines l on l.id = n.order_line_id
            where n.status = 'approved' and n.kind in ('short', 'wrong_item', 'entry_fix') group by l.order_id order by l.order_id loop
    perform private.stock_order_sync(x.order_id, 'fix', x.id);
  end loop;
  return null;
end $$;
create trigger zz_stock_ins after insert on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_on_adjustment();
create trigger zz_stock_upd after update on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_on_adjustment();

-- Điều chỉnh trên đơn có hàng xưởng giao thẳng phải rõ nguồn (mục 0). Chạy trước chốt kho và chốt NCC; từ chối thì cả lần gửi không ghi gì.
create or replace function private.stock_source_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from new_rows n where n.nguon is not null) and not exists (select 1 from public.stock_lots d where d.source = 'direct') then
    return null;
  end if;
  if exists (
    with n as (select x.id, x.order_line_id, x.kind, x.sku, x.qty_change, x.nguon, l.order_id, private.stock_delivery_no(l.order_id) as no
                 from new_rows x join public.order_lines l on l.id = x.order_line_id
                where x.status in ('approved', 'pending') and x.kind in ('short', 'wrong_item', 'entry_fix')),
         m as (select n.*, exists (select 1 from public.stock_lots d where d.order_line_id = n.order_line_id and d.delivery_no = n.no) as thang,
                      exists (select 1 from public.stock_lots d join public.order_lines k on k.id = d.order_line_id where k.order_id = n.order_id and d.delivery_no = n.no) as co_thang from n)
    select 1 from m where (m.nguon = 'xuong' and not m.thang) or (m.co_thang and m.nguon is null and (
        -- Thêm nhiều hơn bớt ở cùng dòng đơn ("Thêm sản phẩm quên ghi", tăng số, vừa đổi giá vừa tăng số): không biết phần tăng ở đâu ra (Antigravity soát b0efd1b mục A-2,
        -- 26/12/2026). Chỉ đổi giá, đổi sản phẩm mà số không tăng thì vẫn cho.
        (m.kind = 'entry_fix' and (select sum(b.qty_change) from m b where b.order_line_id = m.order_line_id and b.kind = 'entry_fix' and b.nguon is null) > 0)
        -- Sản phẩm này trên dòng đơn đã có phần lấy từ kho: sửa số phải nói sửa phần nào.
        or exists (select 1 from public.order_adjustments a where a.order_line_id = m.order_line_id and a.sku = m.sku and a.nguon = 'kho' and a.status in ('approved', 'pending') and m.thang)))) then
    raise exception 'HH86_STOCK_SOURCE';
  end if;
  -- Từng nguồn không bớt quá số đã ghi cho nguồn đó.
  if exists (
    select 1 from (select distinct n.order_line_id, n.sku from new_rows n where n.nguon is not null and n.status in ('approved', 'pending')) n
      join public.order_lines l on l.id = n.order_line_id
      join public.order_adjustments a on a.order_line_id = n.order_line_id and a.sku = n.sku and a.status in ('approved', 'pending') and a.kind in ('short', 'wrong_item', 'entry_fix')
     where exists (select 1 from public.stock_lots d where d.order_line_id = n.order_line_id and d.delivery_no = private.stock_delivery_no(l.order_id))
     group by n.order_line_id, n.sku, l.sku, l.qty_ordered
    having coalesce(sum(a.qty_change) filter (where a.nguon = 'kho'), 0) < 0
        or coalesce(sum(a.qty_change) filter (where a.nguon is distinct from 'kho'), 0) + case when n.sku = l.sku then l.qty_ordered else 0 end < 0) then
    raise exception 'HH86_STOCK_SOURCE_QTY';
  end if;
  -- … và không bớt quá số khách còn giữ của nguồn đó, sau khi trừ hàng khách trả.
  if exists (select 1 from (select distinct n.order_line_id, n.sku from new_rows n where n.nguon is not null and n.status = 'approved') n
      join public.order_lines l on l.id = n.order_line_id cross join lateral private.stock_source_left(n.order_line_id, n.sku) f
     where (f.xuong < 0 or f.kho < 0) and exists (select 1 from public.stock_lots d where d.order_line_id = n.order_line_id and d.delivery_no = private.stock_delivery_no(l.order_id))) then
    raise exception 'HH86_STOCK_SOURCE_QTY';
  end if;
  return null;
end $$;
create trigger zy_stock_source_ins after insert on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_source_check();
create trigger zy_stock_source_upd after update on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.stock_source_check();
-- Nguồn không đổi sau khi ghi (duyệt, từ chối không sửa được).
create or replace function private.stock_source_keep() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'HH86_FIELD_NOT_ALLOWED';
end $$;
-- Gửi lại cùng mã mà đổi nguồn là nội dung khác: báo HH86_REQ_ID_CONFLICT, không báo đã ghi (Antigravity soát b0efd1b mục A-4, 26/12/2026).
-- Chép nguyên hàm của 20261220200000, chỉ thêm dòng so nguon.
create or replace function private.adjustments_base_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  oid   uuid;
  hit   boolean := false;
  cur_q numeric;
  cur_g bigint;
begin
  if new.req_id is null or new.kind not in ('entry_fix', 'short', 'wrong_item', 'price_change') then return new; end if;
  if not (private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_line(new.order_line_id))) then
    raise exception 'new row violates row-level security policy for table "order_adjustments"' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
  -- Bản ghi đầu của một lần gửi đánh dấu mã trong giao dịch; các bản ghi sau của cùng lần gửi không bị coi là "đã có".
  if coalesce(current_setting('hh86.adj_req', true), '') <> new.req_id::text then
    if exists (select 1 from public.order_adjustments x where x.req_id = new.req_id) then
      select true into hit from public.order_adjustments x
       where x.req_id = new.req_id and x.order_line_id = new.order_line_id and x.kind = new.kind and x.qty_change = new.qty_change
         and (new.sku is null or x.sku = new.sku) and (new.unit_price is null or x.unit_price = new.unit_price)
         and (new.goods_change is null or x.goods_change = new.goods_change) and private.same_text(x.reason, new.reason)
         and x.nguon is not distinct from new.nguon
       limit 1;
      if coalesce(hit, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
      raise exception 'HH86_REQ_ID_CONFLICT';
    end if;
    perform set_config('hh86.adj_req', new.req_id::text, true);
  end if;
  if new.base_qty is null or new.base_goods is null then raise exception 'HH86_BAD_INPUT'; end if;
  select l.order_id into oid from public.order_lines l where l.id = new.order_line_id;
  if oid is null then raise exception 'HH86_BAD_INPUT'; end if;
  perform private.lock_order_lines(oid);
  select l.qty_ordered + coalesce(a.q, 0), l.line_amount + coalesce(a.g, 0) into cur_q, cur_g
    from public.order_lines l
    left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                        where x.order_line_id = l.id and x.status in ('approved', 'pending')
                          and x.req_id is distinct from new.req_id) a on true
   where l.id = new.order_line_id;
  if cur_q <> new.base_qty or cur_g <> new.base_goods then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  return new;
end $$;
create trigger a0_stock_source_keep before update on public.order_adjustments
  for each row when (new.nguon is distinct from old.nguon) execute function private.stock_source_keep();

create or replace function private.stock_on_returned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.stock_order_sync(new.order_id, case when tg_op = 'INSERT' then 'goods' else 'unvoid' end, new.id);
  return null;
end $$;
create trigger zz_stock_ins after insert on public.returned_goods
  for each row execute function private.stock_on_returned();
-- Không dùng "update of voided_at": app chỉ ghi lý do, giờ bỏ do chốt trước tự điền.
create trigger zz_stock_upd after update on public.returned_goods
  for each row when (old.voided_at is null and new.voided_at is not null) execute function private.stock_on_returned();

-- 6. Giao thẳng từ xưởng ------------------------------------------------------------------------------------------------
-- Một lần ghi: nhập lô dành riêng cho dòng đơn, rồi chuyển đơn sang Đã giao (đúng phần tiền như bấm nút Đã giao). Được cả hai hoặc không gì cả.
--   p_lines: [{"line_id", "cost", "expires_on", "supplier_id"}]; cả số lượng của dòng đi thẳng. Dòng không có trong danh sách thì lấy hàng trong kho như thường.
--   p_seen: đơn như app đang hiện ở màn xem lại: {"total", "lines": [{"line_id", "sku", "qty", "price"}]}, đủ mọi dòng của đơn. Khóa đơn xong mới so; đơn đã khác thì từ chối
--   HH86_STOCK_ORDER_CHANGED, app mời xem lại (Codex soát b0efd1b mục 2, 26/12/2026). Tiền cọc không so: cọc đổi thì số hàng, số nợ của đơn không đổi.
create or replace function public.hh86_kho_giao_thang(p_op uuid, p_order uuid, p_lines jsonb, p_seen jsonb, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('giao_thang', p_order::text, p_lines::text, p_seen::text, p_note); nt text; o public.orders; no smallint; x record; lid uuid; td date := private.vn_today();
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  nt := private.stock_text(p_note, 500, null);
  -- So theo mã uuid, không theo chữ: cùng một dòng viết hoa và viết thường vẫn là một dòng (Codex soát 7334225 mục 3).
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0
     or (select count(distinct (e ->> 'line_id')::uuid) <> count(*) from jsonb_array_elements(p_lines) e) then
    raise exception 'HH86_STOCK_ROWS';
  end if;
  select * into o from public.orders y where y.id = p_order for update;
  if o.id is null or o.status not in ('draft', 'confirmed') then
    raise exception 'HH86_STOCK_ORDER';
  end if;
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
  if jsonb_typeof(p_seen -> 'lines') is distinct from 'array' or (p_seen ->> 'total')::numeric is distinct from o.grand_total
     or exists (select 1 from (select l.id, l.sku, l.qty_ordered, l.unit_price from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                  full join (select (e ->> 'line_id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'price')::numeric as price
                               from jsonb_array_elements(case when jsonb_typeof(p_seen -> 'lines') = 'array' then p_seen -> 'lines' end) e) e on e.id = l.id
                 where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty_ordered is distinct from e.qty or l.unit_price is distinct from e.price) then
    raise exception 'HH86_STOCK_ORDER_CHANGED';
  end if;
  perform private.stock_order_lock(p_order, array(select (e ->> 'supplier_id')::uuid from jsonb_array_elements(p_lines) e));
  no := private.stock_delivery_no(p_order);
  for x in select (e ->> 'line_id')::uuid as line_id, (e ->> 'cost')::bigint as cost, (e ->> 'expires_on')::date as exp, (e ->> 'supplier_id')::uuid as ncc, l.sku, l.qty_ordered,
                  s.sku as co_kho from jsonb_array_elements(p_lines) e
             left join public.order_lines l on l.id = (e ->> 'line_id')::uuid and l.order_id = p_order and l.removed_at is null
             left join public.stock_products s on s.sku = l.sku order by l.sku collate "C", l.id loop
    if x.sku is null then
      raise exception 'HH86_STOCK_LINE';
    end if;
    if x.co_kho is null then
      raise exception 'HH86_STOCK_OFF';
    end if;
    if x.cost is null or x.cost < 0 then
      raise exception 'HH86_STOCK_COST';
    end if;
    if x.exp < td then
      raise exception 'HH86_STOCK_EXPIRY';
    end if;
    insert into public.stock_lots (sku, source, received_on, expires_on, note, order_line_id, delivery_no, supplier_id)
    values (x.sku, 'direct', td, x.exp, nt, x.line_id, no, private.stock_supplier(x.ncc)) returning id into lid;
    insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, x.cost, p_op, h);
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) values (p_op, h, 'direct_in', td, x.sku, lid, x.qty_ordered, nt);
  end loop;
  -- Như nút Đã giao: ngày giao là hôm nay; đơn giao lại sau "Đưa về chưa giao" thì orders_before tự tính ngày.
  update public.orders set status = 'delivered', delivery_on = case when private.order_was_undone(p_order) then delivery_on else td end where id = p_order;
  return private.stock_result(p_op, false);
end $$;

-- 7. Giá vốn theo lô của một đơn (chặng A: chỉ để xem cạnh giá vốn trên đơn, không vào lãi) -----------------------------------
create or replace function public.hh86_kho_don(p_order uuid) returns table (order_line_id uuid, sku text, qty numeric, lot_cost bigint, qty_no_cost numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query
    with op as (select distinct m.op_id, m.order_line_id as line_id from public.stock_moves m join public.order_lines l on l.id = m.order_line_id
                 where l.order_id = p_order and m.for_op is null),
         g as (select op.line_id, m.sku, m.lot_id, -sum(m.qty) as q from op join public.stock_moves m on coalesce(m.for_op, m.op_id) = op.op_id group by 1, 2, 3)
    select g.line_id, g.sku, sum(g.q), round(coalesce(sum(g.q * c.unit_cost), 0))::bigint, coalesce(sum(g.q) filter (where c.unit_cost is null), 0)
      from g left join lateral (select x.unit_cost from public.stock_lot_costs x where x.lot_id = g.lot_id order by x.id desc limit 1) c on true
     -- Số âm: đơn giao trước khi bật kho mà khách trả hàng (hàng về thành lô mới). Đơn chưa từng lấy lô nào nên không trả dòng, app hiện "chưa theo lô"
     -- (Antigravity soát 6d8caa8 mục A2, 25/12/2026).
     group by 1, 2 having sum(g.q) > 0 order by 1, 2;
end $$;

-- Dòng đơn nào do xưởng nào giao thẳng ở lần giao này: để Sửa ghi sai tách riêng từng xưởng (chủ DUYỆT 23/12/2026). Chỉ đọc.
-- Giao thẳng mà chưa chọn xưởng thì supplier_id, supplier_name trống (Codex 7fe4cc7 mục 4): vẫn trả dòng, để không lẫn với hàng lấy kho.
-- con: từng sản phẩm của dòng, khách còn giữ bao nhiêu của phần xưởng giao, bao nhiêu lấy từ kho: [{"sku", "xuong", "kho"}]. App chỉ hiện, không tự cộng (26/12/2026).
create or replace function public.hh86_kho_dong_xuong(p_order uuid) returns table (order_line_id uuid, supplier_id uuid, supplier_name text, con jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query
    select l.id, s.id, s.name, (select jsonb_agg(jsonb_build_object('sku', k.sku, 'xuong', f.xuong, 'kho', f.kho) order by k.sku collate "C")
                                  from (select l.sku union select a.sku from public.order_adjustments a where a.order_line_id = l.id and a.status = 'approved' and a.sku is not null) k(sku)
                                 cross join lateral private.stock_source_left(l.id, k.sku) f) from public.order_lines l
      join public.stock_lots d on d.order_line_id = l.id and d.source = 'direct' and d.sku = l.sku and d.delivery_no = private.stock_delivery_no(p_order)
      left join public.suppliers s on s.id = d.supplier_id where l.order_id = p_order order by l.created_at, l.id;
end $$;

-- 7b. "Hàng có về kho không?" (chủ DUYỆT 22/12/2026) ------------------------------------------------------------------------------
-- undo        đơn giao trước lần đếm, rồi đưa về chưa giao. Kho đang giữ nguyên tồn; "Có" thì gỡ đúng lần bù đó: đúng số, đúng lô, đúng giá.
-- wrong_item  đơn hủy mà hàng đã đi, dòng đơn còn giữ một sản phẩm khác sản phẩm của dòng (giao nhầm, sửa sai sản phẩm). Mục "Hàng hoàn về"
--             không ghi được sản phẩm đó.
-- Câu hỏi luôn tính theo lần đếm GẦN NHẤT của sản phẩm (count_id, counted_on): có lần đếm mới thì ngày trong câu hỏi đổi theo.
-- state: 'ask' chưa trả lời; 'no' đã trả lời Không (hàng về muộn thì vẫn đổi sang Có được). Trả lời Có rồi thì không còn trong danh sách.
create or replace function private.stock_review_list(p_order uuid default null)
returns table (key text, kind text, state text, order_id uuid, order_line_id uuid, delivery_no smallint, sku text, qty numeric,
               count_id bigint, counted_on date, count_op uuid, since timestamptz)
language sql stable security definer set search_path = '' as $$
  with q as (
    select 'undo:' || a.count_op as key, a.kind, exists (select 1 from public.stock_reviews n where n.count_op = a.count_op and n.answer = 'no') as da_khong,
           a.order_id, a.order_line_id, a.delivery_no, a.sku, a.qty, a.count_op, a.created_at as since
      from public.stock_reviews a
     where a.answer = 'ask' and (p_order is null or a.order_id = p_order)
       and not exists (select 1 from public.stock_reviews y where y.count_op = a.count_op and y.answer = 'yes')
    union all
    select 'wrong_item:' || g.line_id || ':' || g.sku, 'wrong_item',
           coalesce((select n.qty >= g.q from public.stock_reviews n where n.kind = 'wrong_item' and n.answer = 'no' and n.order_line_id = g.line_id
                        and n.sku = g.sku and n.delivery_no = g.no order by n.created_at desc, n.qty desc limit 1), false),
           g.order_id, g.line_id, g.no, g.sku, g.q, null, g.decided_at
      -- Trừ phần đã ghi về là hàng hỏng: đã biết, không hỏi nữa.
      from (select l.order_id, m.order_line_id as line_id, m.sku,
                   -sum(m.qty) - coalesce((select sum(x.qty) from public.returned_goods x join public.order_adjustments a on a.id = x.adjustment_id
                                            where x.order_line_id = m.order_line_id and a.sku = m.sku and a.status = 'approved' and x.condition = 'discard' and x.voided_at is null), 0) as q, private.stock_delivery_no(l.order_id) as no, c.decided_at
              from public.stock_moves m join public.order_lines l on l.id = m.order_line_id and l.sku <> m.sku
              join public.delivery_reversals c on c.order_id = l.order_id and c.kind = 'cancel_order' and c.status = 'approved'
                   and c.cancel_kind is distinct from 'before_delivery'
             where p_order is null or l.order_id = p_order
             group by l.order_id, m.order_line_id, m.sku, c.decided_at) g where g.q > 0)
  select q.key, q.kind, case when q.da_khong then 'no' else 'ask' end, q.order_id, q.order_line_id, q.delivery_no, q.sku, q.qty,
         d.id, d.moved_on, q.count_op, q.since
    from q left join lateral (select m.id, m.moved_on from public.stock_moves m where m.sku = q.sku and m.counted_qty is not null order by m.id desc limit 1) d on true $$;

-- Danh sách "Cần xem lại kho". p_all = true: kèm cả những câu đã trả lời Không.
create or replace function public.hh86_kho_can_xem(p_all boolean default false)
returns table (key text, kind text, state text, order_id uuid, order_no bigint, order_line_id uuid, sku text, qty numeric, count_id bigint, counted_on date, since timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query select v.key, v.kind, v.state, v.order_id, o.order_no::bigint, v.order_line_id, v.sku, v.qty, v.count_id, v.counted_on, v.since
                 from private.stock_review_list() v join public.orders o on o.id = v.order_id
                where p_all or v.state = 'ask' order by v.since, o.order_no, v.sku collate "C", v.key;
end $$;

-- Trả lời cho một đơn. p_rows: [{"key", "answer": "yes" hoặc "no", "seen": count_id màn hình đang hiện (trống nếu chưa đếm lần nào)}].
-- "Chưa rõ" thì không gọi hàm này: câu hỏi vẫn nằm trong danh sách.
-- Đã có lần đếm mới hơn lần màn hình đang hiện: từ chối, vì số đếm mới có thể đã gồm hàng đó.
create or replace function public.hh86_kho_tra_loi(p_op uuid, p_order uuid, p_rows jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('tra_loi', p_order::text, p_rows::text); r record; vid uuid;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0
     or (select count(distinct e ->> 'key') <> count(*) or bool_or(coalesce(e ->> 'answer', '') not in ('yes', 'no')) from jsonb_array_elements(p_rows) e) then
    raise exception 'HH86_STOCK_ROWS';
  end if;
  perform 1 from public.orders o where o.id = p_order for update;
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
  perform private.stock_order_lock(p_order);
  for r in select e ->> 'key' as k, e ->> 'answer' as answer, (e ->> 'seen')::bigint as seen, v.* from jsonb_array_elements(p_rows) e
             left join private.stock_review_list(p_order) v on v.key = e ->> 'key' order by v.sku collate "C", v.key loop
    -- Không có câu hỏi này, đã trả lời Có, hoặc đã trả lời Không mà lại gửi Không.
    if r.key is null or (r.state = 'no' and r.answer = 'no') then
      raise exception 'HH86_STOCK_REVIEW';
    end if;
    if r.seen is distinct from r.count_id then
      raise exception 'HH86_STOCK_CHANGED';
    end if;
    insert into public.stock_reviews (op_id, op_hash, kind, answer, order_id, order_line_id, delivery_no, sku, qty, count_op)
    values (p_op, h, r.kind, r.answer, p_order, r.order_line_id, r.delivery_no, r.sku, r.qty, r.count_op) returning id into vid;
    if r.answer = 'yes' and r.kind = 'undo' then
      insert into public.stock_moves (op_id, op_hash, for_op, kind, moved_on, sku, lot_id, qty, source_id)
      select p_op, h, r.count_op, 'count', private.vn_today(), r.sku, m.lot_id, -sum(m.qty), vid
        from public.stock_moves m where coalesce(m.for_op, m.op_id) = r.count_op group by m.lot_id having sum(m.qty) <> 0;
      perform private.stock_fill(p_op, h, r.sku);
      -- Phần đã ghi về là hàng hỏng: giờ mới trừ.
      perform private.stock_order_sync(p_order, 'goods', vid);
    elsif r.answer = 'yes' then
      perform private.stock_order_sync(p_order, 'goods', vid);
    end if;
  end loop;
  return private.stock_result(p_op, false);
end $$;

-- 8. Quyền gọi hàm ------------------------------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname = 'private' and p.proname like 'stock\_%') or (n.nspname = 'public' and p.proname like 'hh86\_kho\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261222950000', 'ncc_kho', $hh86_mig$-- Công nợ nhà cung cấp, bước N2 (chủ DUYỆT 22/12/2026, docs/cong-no-ncc.md mục 1, 2): nối sổ NCC với kho.
-- Mỗi khi kho ghi dòng nhận hàng, sửa số nhận, trả xưởng, chuyển vay thành mua, bỏ lần ghi, hoặc giá lô mới: trong CÙNG giao dịch,
-- tính lại số lẽ ra nợ của lô đó rồi ghi đúng phần chênh vào sổ NCC. Chạy lại bao nhiêu lần cũng không ghi thừa.
--
-- Nợ của một lô với một NCC = làm tròn((số đã nhận − số đã trả xưởng) × giá lô đang dùng). Trả hết lô thì đúng 0.
--   Số đã nhận: lô nhập hoặc giao thẳng của NCC đó, ngày nhập từ ngày bắt đầu của NCC trở đi (trước đó đã nằm trong nợ đầu kỳ);
--               và phần hàng vay đã chuyển thành mua.
--   Lô tồn đầu, lô nhập trước ngày bắt đầu: không có số nhận, nhưng trả xưởng thì vẫn giảm nợ.
--   Lô chưa có giá: chưa tính được, đếm vào "chờ giá"; điền giá xong thì nợ tự tăng.
-- Giao nhầm sang sản phẩm CHƯA theo dõi kho: không có lô, nên ghi vào supplier_items, hiện "chờ giá" đến khi chủ điền (mục cuối file).
-- Bán, đếm kho, chuyển loại, hỏng, biếu, vay, trả hàng vay, khách trả hàng, hủy đơn, đưa về chưa giao: không đụng nợ NCC.

alter table public.supplier_moves add constraint supplier_moves_lot_fk foreign key (lot_id) references public.stock_lots (id);

create or replace function private.supplier_lot_due(p_lot uuid) returns table (supplier_id uuid, qty numeric, unit_cost bigint)
language sql stable security definer set search_path = '' as $$
  with k as (
    select l.supplier_id, m.qty from public.stock_lots l join public.suppliers s on s.id = l.supplier_id join public.stock_moves m on m.lot_id = l.id
     where l.id = p_lot and l.received_on >= s.started_on and m.kind in ('purchase', 'direct_in', 'direct_fix')
    union all
    select m.supplier_id, -m.qty from public.stock_moves m where m.borrow_lot_id = p_lot and m.kind = 'borrow_buy' and m.supplier_id is not null
    union all
    -- Trả xưởng ghi số âm sẵn.
    select m.supplier_id, m.qty from public.stock_moves m where m.lot_id = p_lot and m.kind = 'supplier_return' and m.supplier_id is not null)
  select k.supplier_id, sum(k.qty), (select c.unit_cost from public.stock_lot_costs c where c.lot_id = p_lot order by c.id desc limit 1) from k group by 1 $$;

create or replace function private.supplier_lot_sync(p_lot uuid, p_op uuid, p_hash text, p_kind text, p_day date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.supplier_lock_all(array(select d.supplier_id from private.supplier_lot_due(p_lot) d));
  insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, lot_id, note)
  select p_op, p_hash, x.supplier_id, p_day, p_kind, x.lech, p_lot, p_note
    from (select d.supplier_id, coalesce(round(d.qty * d.unit_cost), 0)::bigint
                 - coalesce((select sum(m.amount) from public.supplier_moves m where m.lot_id = p_lot and m.supplier_id = d.supplier_id), 0)::bigint as lech
            from private.supplier_lot_due(p_lot) d) x
   where x.lech <> 0;
end $$;

create or replace function private.supplier_on_move() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.supplier_lot_sync(new.lot_id, new.op_id, new.op_hash,
    case when new.kind = 'direct_fix' then 'lot_fix' when new.for_op is not null then 'lot_void' when new.kind = 'supplier_return' then 'lot_return' else 'lot_in' end,
    -- Ngày nhập lô; các việc khác là ngày ghi (moved_on của chúng luôn là hôm nay).
    new.moved_on, new.reason);
  return null;
end $$;
create trigger zz_supplier after insert on public.stock_moves
  for each row when (new.kind in ('purchase', 'direct_in', 'direct_fix', 'supplier_return') or (new.kind = 'borrow_buy' and new.borrow_lot_id is not null))
  execute function private.supplier_on_move();

create or replace function private.supplier_on_cost() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.supplier_lot_sync(new.lot_id, new.op_id, new.op_hash, 'lot_price', private.vn_today(), new.note);
  return null;
end $$;
create trigger zz_supplier after insert on public.stock_lot_costs
  for each row execute function private.supplier_on_cost();

-- Số lô có phần nhận hoặc trả nhưng chưa có giá.
create or replace function private.supplier_lots_waiting(p_supplier uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from (select l.id from public.stock_lots l where l.supplier_id = p_supplier
                        union select coalesce(m.borrow_lot_id, m.lot_id) from public.stock_moves m where m.supplier_id = p_supplier) x
    cross join lateral private.supplier_lot_due(x.id) d where d.supplier_id = p_supplier and d.qty <> 0 and d.unit_cost is null $$;

-- Hàng giao nhầm chưa theo dõi kho -----------------------------------------------------------------------------------------
-- Từng nhóm: số lượng và giá điền sau cùng (trống = chờ giá).
create or replace function private.supplier_item_due(p_supplier uuid, p_root bigint default null) returns table (root_id bigint, qty numeric, unit_cost bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(i.root_id, i.id), sum(i.qty), (array_agg(i.unit_cost order by i.id desc) filter (where i.unit_cost is not null))[1]
    from public.supplier_items i where i.supplier_id = p_supplier and (p_root is null or i.id = p_root or i.root_id = p_root) group by 1 $$;

create or replace function private.supplier_item_sync(p_supplier uuid, p_root bigint, p_op uuid, p_hash text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.supplier_moves (op_id, op_hash, supplier_id, moved_on, kind, amount, item_id, note)
  select p_op, p_hash, p_supplier, private.vn_today(), 'item', x.lech, p_root, p_note
    from (select round(d.qty * d.unit_cost)::bigint - coalesce((select sum(m.amount) from public.supplier_moves m where m.item_id = p_root), 0)::bigint as lech
            from private.supplier_item_due(p_supplier, p_root) d where d.unit_cost is not null) x
   where x.lech <> 0;
end $$;

-- Điều chỉnh đã duyệt (giao thiếu, giao nhầm, sửa ghi sai) của dòng đơn do NCC giao thẳng, sang sản phẩm mà kho không tính. Điều kiện "kho không
-- tính" là đúng phần ngược lại của private.stock_order_want, để mỗi điều chỉnh chỉ vào một nơi: lô, hoặc supplier_items.
-- Phần chủ ghi là "lấy từ kho" (nguon = kho) thì xưởng không giao, nên không vào sổ NCC.
create or replace function private.supplier_on_adjustment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x record; root bigint; op uuid; h text;
begin
  for x in select n.id, n.order_line_id, n.sku, n.qty_change, n.reason, d.supplier_id, d.delivery_no
             from new_rows n join public.order_lines l on l.id = n.order_line_id join public.orders o on o.id = l.order_id
             join public.stock_lots d on d.order_line_id = l.id and d.source = 'direct' and d.sku = l.sku and d.delivery_no = private.stock_delivery_no(o.id)
             join public.suppliers s on s.id = d.supplier_id and s.started_on <= d.received_on
            where n.status = 'approved' and n.kind in ('short', 'wrong_item', 'entry_fix') and n.sku <> l.sku and n.qty_change <> 0 and n.nguon is distinct from 'kho'
              and not exists (select 1 from public.stock_products p where p.sku = n.sku and p.created_at <= o.delivered_at and coalesce(o.delivery_on, p.started_on) >= p.started_on)
              and not exists (select 1 from public.supplier_items i where i.adjustment_id = n.id)
            order by n.order_line_id, n.sku collate "C", n.id loop
    op := gen_random_uuid(); h := private.supplier_hash('don', x.id::text);
    perform private.supplier_lock_all(array[x.supplier_id]);   -- chốt kho của cùng lệnh đã khóa mọi NCC của đơn, theo mã
    select i.id into root from public.supplier_items i where i.order_line_id = x.order_line_id and i.delivery_no = x.delivery_no and i.sku = x.sku and i.root_id is null for update;
    insert into public.supplier_items (op_id, op_hash, root_id, supplier_id, order_line_id, delivery_no, sku, adjustment_id, qty)
    values (op, h, root, x.supplier_id, x.order_line_id, x.delivery_no, x.sku, x.id, x.qty_change) returning coalesce(root_id, id) into root;
    perform private.supplier_item_sync(x.supplier_id, root, op, h, x.reason);
  end loop;
  return null;
end $$;
create trigger zz_supplier_ins after insert on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.supplier_on_adjustment();
create trigger zz_supplier_upd after update on public.order_adjustments referencing new table as new_rows
  for each statement execute function private.supplier_on_adjustment();

-- Chủ điền giá (đồng mỗi kg hoặc mỗi cái); giá 0 = xưởng không tính tiền phần này. Điền lại thì phải có lý do.
create or replace function public.hh86_ncc_gia(p_op uuid, p_item bigint, p_cost bigint, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('gia', p_item::text, p_cost::text, p_note); i public.supplier_items; nt text;
begin
  select * into i from public.supplier_items x where x.id = p_item;
  if private.supplier_begin(p_op, h) then return private.supplier_result(p_op, i.supplier_id, true); end if;
  if i.id is null or i.root_id is not null then
    raise exception 'HH86_NCC_ITEM';
  end if;
  if p_cost is null or p_cost < 0 or p_cost >= 1000000000 then
    raise exception 'HH86_NCC_AMOUNT';
  end if;
  -- Dòng đơn trước, rồi NCC, rồi món: cùng thứ tự với lúc sửa đơn. Khóa món trước thì khóa chết với người đang khai giao nhầm trên dòng đơn đó, vì
  -- dòng giá mới cũng cần dòng đơn (khóa ngoại) (Codex soát 7334225 mục 6).
  perform 1 from public.order_lines x where x.id = i.order_line_id for key share;
  perform private.supplier_lock(i.supplier_id);
  perform 1 from public.supplier_items x where x.id = p_item for update;
  nt := private.supplier_text(p_note, 500, case when exists (select 1 from public.supplier_items x where x.root_id = p_item and x.unit_cost is not null) then 'HH86_NCC_REASON' end);
  insert into public.supplier_items (op_id, op_hash, root_id, supplier_id, order_line_id, delivery_no, sku, unit_cost, note)
  values (p_op, h, p_item, i.supplier_id, i.order_line_id, i.delivery_no, i.sku, p_cost, nt);
  perform private.supplier_item_sync(i.supplier_id, p_item, p_op, h, nt);
  return private.supplier_result(p_op, i.supplier_id, false);
end $$;

create or replace function private.supplier_waiting(p_supplier uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select private.supplier_lots_waiting(p_supplier) + (select count(*) from private.supplier_item_due(p_supplier) d where d.qty <> 0 and d.unit_cost is null) $$;

-- Mở một NCC: số còn nợ, các dòng, hàng chờ giá trong MỘT lần đọc, để số ở đầu màn, nút Trả hết và sổ bên dưới luôn là cùng một lúc (Codex mục 5).
create or replace function public.hh86_ncc_mo(p_supplier uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  if not exists (select 1 from public.suppliers s where s.id = p_supplier) then
    raise exception 'HH86_NCC_NOT_FOUND';
  end if;
  return json_build_object('id', p_supplier, 'con_no', private.supplier_balance(p_supplier), 'cho_gia', private.supplier_waiting(p_supplier),
    'rows', (select coalesce(json_agg(r order by r.moved_on, r.id), '[]') from public.hh86_ncc_so(p_supplier) r),
    'items', (select coalesce(json_agg(json_build_object('id', d.root_id, 'sku', i.sku, 'name', p.name, 'unit', p.base_unit, 'order_no', o.order_no, 'qty', d.qty, 'unit_cost', d.unit_cost) order by d.root_id), '[]')
                from private.supplier_item_due(p_supplier) d join public.supplier_items i on i.id = d.root_id join public.products p on p.sku = i.sku
                join public.order_lines l on l.id = i.order_line_id join public.orders o on o.id = l.order_id where d.qty <> 0));
end $$;

-- Quyền gọi hàm: như hai file trước, gọi lại vì có hàm mới.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname = 'private' and p.proname like 'supplier\_%') or (n.nspname = 'public' and p.proname like 'hh86\_ncc\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261222980000', 'ncc_tien_tuan', $hh86_mig$-- N3 (chủ DUYỆT 22/12/2026, docs/cong-no-ncc.md): đối chiếu tiền tuần thêm dòng "Trả NCC".
-- Tiền ra = tiền đã trả NCC trừ tiền NCC trả lại, theo ngày của dòng trong sổ, tách tiền mặt và chuyển khoản. Dòng bỏ giữ ngày và cách trả của
-- dòng gốc, dấu ngược, nên cộng thẳng là đúng. Có thể âm khi trong tuần NCC trả lại nhiều hơn mình trả.
-- Các số cũ (khoản thu, cọc, hoàn tiền, cước) giữ nguyên cách tính. Lần đối chiếu đã lưu trước đây có số Trả NCC bằng 0.

alter table public.cash_checks add column supplier_transfer_app bigint not null default 0;
alter table public.cash_checks add column supplier_cash_app bigint not null default 0;
comment on column public.cash_checks.supplier_transfer_app is 'Tiền trả NCC bằng chuyển khoản trong tuần (đã trừ tiền NCC trả lại) theo app, máy chủ tính lúc ghi.';
comment on column public.cash_checks.supplier_cash_app is 'Tiền trả NCC bằng tiền mặt trong tuần (đã trừ tiền NCC trả lại) theo app, máy chủ tính lúc ghi.';
comment on column public.cash_checks.transfer_actual is 'Chuyển khoản thực có trong tuần theo sao kê: tiền vào (gồm cọc) trừ tiền hoàn, cước gửi/hoàn và tiền trả NCC. Có thể âm. Người đối chiếu nhập.';
comment on column public.cash_checks.cash_actual is 'Tiền mặt thực có trong tuần: tiền vào (gồm cọc) trừ tiền hoàn, cước gửi/hoàn và tiền trả NCC. Có thể âm. Người đối chiếu nhập.';

drop function public.hh86_tien_tuan(date);
drop function private.week_cash(date);
CREATE FUNCTION private.week_cash(ws date)
 RETURNS TABLE(pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint, refund_transfer bigint, refund_cash bigint, ship_transfer bigint, ship_cash bigint, supplier_transfer bigint, supplier_cash bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.assert_money_reader();
  return query
  select coalesce(sum(amount) filter (where not is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where not is_deposit and method = 'cash'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'cash'), 0)::bigint,
         (select coalesce(sum(rf.amount) filter (where rf.method = 'transfer'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6),
         (select coalesce(sum(rf.amount) filter (where rf.method = 'cash'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6),
         (select coalesce(sum(s.amount) filter (where s.method = 'transfer'), 0)::bigint
            from public.return_shippings s where s.voided_at is null and s.recorded_on between ws and ws + 6),
         (select coalesce(sum(s.amount) filter (where s.method = 'cash'), 0)::bigint
            from public.return_shippings s where s.voided_at is null and s.recorded_on between ws and ws + 6),
         (select coalesce(-sum(m.amount) filter (where m.method = 'transfer'), 0)::bigint
            from public.supplier_moves m where m.kind in ('payment', 'refund') and m.moved_on between ws and ws + 6),
         (select coalesce(-sum(m.amount) filter (where m.method = 'cash'), 0)::bigint
            from public.supplier_moves m where m.kind in ('payment', 'refund') and m.moved_on between ws and ws + 6)
    from public.payments
   where status = 'confirmed' and paid_on between ws and ws + 6;
end
$function$;
revoke all on function private.week_cash(date) from public;
grant execute on function private.week_cash(date) to authenticated;

create function public.hh86_tien_tuan(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint,
               refund_transfer bigint, refund_cash bigint, ship_transfer bigint, ship_cash bigint, supplier_transfer bigint, supplier_cash bigint, supplier_rows json)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  -- supplier_rows: các lần trả NCC, NCC trả lại tiền trong tuần (bỏ dòng đã bỏ). Đọc cùng một lúc với hai tổng nên cộng lại luôn bằng nhau.
  return query select w.*, (select coalesce(json_agg(json_build_object('id', m.id, 'moved_on', m.moved_on, 'kind', m.kind, 'amount', m.amount, 'method', m.method, 'name', s.name) order by m.moved_on, m.id), '[]')
                              from public.supplier_moves m join public.suppliers s on s.id = m.supplier_id
                             where m.kind in ('payment', 'refund') and m.moved_on between ws and ws + 6 and m.for_id is null
                               and not exists (select 1 from public.supplier_moves v where v.for_id = m.id))
                 from private.week_cash(ws) w;
end $$;
revoke all on function public.hh86_tien_tuan(date) from public, anon;
grant execute on function public.hh86_tien_tuan(date) to authenticated;

create or replace function private.cash_checks_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  w     record;
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_CHECK_LOCKED' using hint = 'Kết quả đối chiếu đã ghi không sửa được. Đối chiếu lại thì ghi thêm lần mới.';
  end if;
  if new.week_start > today then
    raise exception 'HH86_WEEK_IN_FUTURE';
  end if;
  select * into w from private.week_cash(new.week_start);
  new.pay_transfer_app := w.pay_transfer;
  new.pay_cash_app := w.pay_cash;
  new.deposit_transfer_app := w.deposit_transfer;
  new.deposit_cash_app := w.deposit_cash;
  new.refund_transfer_app := w.refund_transfer;
  new.refund_cash_app := w.refund_cash;
  new.ship_transfer_app := w.ship_transfer;
  new.ship_cash_app := w.ship_cash;
  new.supplier_transfer_app := w.supplier_transfer;
  new.supplier_cash_app := w.supplier_cash;
  new.note := nullif(btrim(new.note), '');
  if (new.transfer_actual <> w.pay_transfer + w.deposit_transfer - w.refund_transfer - w.ship_transfer - w.supplier_transfer
      or new.cash_actual <> w.pay_cash + w.deposit_cash - w.refund_cash - w.ship_cash - w.supplier_cash)
     and new.note is null then
    raise exception 'HH86_NOTE_REQUIRED' using hint = 'Lệch thì cần ghi lý do.';
  end if;
  return new;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261223100000', 'tu_kiem', $hh86_mig$-- Máy chủ tự kiểm số liệu mỗi đêm (23/12/2026). Chỉ thêm MỘT hàm CHỈ ĐỌC: public.hh86_tu_kiem().
-- Không đổi bảng, không đổi công thức tiền, không đổi quyền của ai. Gỡ bằng: drop function public.hh86_tu_kiem();
--
-- Kiểm các bất biến ở mục A của docs/quy-tac-so-lieu.md: A1, A2, A4, A5, A8, A11, A12.
-- Thêm LAI: SỐ GỐC của lãi tháng (mọi bảng private.month_figures đọc) có bị sửa hay mất sau khi ghi không. LAI KHÔNG phải A3: không so
-- lãi app hiện với lãi máy chủ, cũng không tính lại lãi tháng.
-- Cách kiểm: tính lại từ các DÒNG GỐC (dòng hàng, điều chỉnh, khoản thu, phân bổ, hoàn, cước, hàng hoàn về), viết riêng, không gọi
-- hàm nào trong schema private hay hàm nào app đang dùng; rồi so với số đã lưu và với ba view app đang đọc
-- (receivable_balances, customer_credits, deposits_held).
-- Số đang lưu KHÔNG được tự coi là số đúng: mỗi dòng tiền còn được so với nhật ký thay đổi (audit_log) từ lúc tạo (Codex soát
-- 222c56e..041c01e): dòng có trong nhật ký phải còn trong bảng; mọi cột phải đúng bằng lần ghi cuối trong nhật ký; mỗi lần sửa phải nối tiếp
-- lần trước và chỉ đổi cột mà chốt của bảng cho đổi. Thiếu nhật ký thì điều đó là "khong_kiem_duoc", không phải "dat".
-- Thứ tự trước sau lấy theo số thứ tự nhật ký, không theo now() (mọi việc trong một giao dịch có cùng now()).
-- Kết quả chỉ có đạt / không đạt và số lỗi từng điều. Không tên khách, không số tiền, không mã đơn:
--   {"phien_ban": 1, "ket_qua": "dat" | "khong_dat" | "khong_kiem_duoc",
--    "dieu": {"A1": {"ket_qua": "dat" | "khong_dat" | "khong_kiem_duoc", "so_loi": số hoặc null}, …}}
-- Điều nào chạy lỗi giữa chừng thì điều đó là "khong_kiem_duoc", không bao giờ là "dat". Quá giờ (statement_timeout) thì cả hàm báo lỗi.
--
-- KHÔNG kiểm ở đây, và vì sao:
--   A3  lãi tháng máy chủ = lãi tháng app: phép tính của app nằm trong app, cơ sở dữ liệu không chạy được. Bộ thử khop_lai_thang kiểm.
--       Tính lại lãi tháng rồi so với private.month_figures cũng chưa làm: riêng hàm đó mất khoảng 6 giây cho một tháng 7.500 đơn.
--   A6  không xóa, chỉ điều chỉnh: chỉ kiểm được ở các bảng tiền có so nhật ký (mất dòng thì A1, A2 hoặc A12 báo); bảng khác thì không.
--       Chốt block_delete chặn; số dòng từng bảng so được giữa các bản sao lưu.
--   A7  giờ Việt Nam: cột ngày không lưu múi giờ đã dùng, nhìn một ngày không biết nó tính theo giờ nào.
--   A9  app không tính từ dữ liệu bị cắt: việc của app và cài đặt Max rows, cơ sở dữ liệu không thấy.
--   A10 phiếu và QR: là kết quả của hàm hh86_phieu tính lúc gọi, không lưu lại; gọi cho mọi đơn mỗi đêm sẽ quá giờ khi nhiều đơn.
--       Bộ thử ngẫu nhiên kiểm (R10).
-- Kiểm được một phần:
--   A1  số tiền của một lần Đổi giá là số người nhập, không có gì để tính lại; chỉ kiểm nó không bị sửa sau khi ghi và đã vào đúng công nợ.
--   A11 không kiểm lại số dư lúc mở ô (số dư quá khứ không lưu) và nghi trùng của đơn mới.
--   Người có toàn quyền cơ sở dữ liệu sửa CẢ dòng tiền LẪN nhật ký cho khớp nhau: chỉ còn các phép tính lại bắt, không bắt được hết.
--   Cột thêm sau này: dòng ghi trước khi có cột thì nhật ký không có số của cột đó, nên không so cột đó.

create function public.hh86_tu_kiem() returns jsonb
language plpgsql stable security definer
set search_path = ''
set row_security = off   -- nếu quyền theo dòng che bớt dữ liệu thì báo lỗi ("không kiểm được"), không đếm thiếu rồi báo đạt
set jit = off              -- biên dịch câu lệnh lâu hơn chạy câu lệnh: tắt thì nhanh hơn gấp đôi
as $$
declare
  dieu text[] := array['A1', 'A2', 'A4', 'A5', 'A8', 'A11', 'A12', 'LAI'];
  loi  jsonb := '{}';
  ma   text;
  n    bigint;
  n2   bigint;
  thieu bigint;   -- số chỗ thiếu nhật ký để kiểm
  n3   bigint;
  a    record;
  bg   record;
  doi_roi text[] := array['status', 'delivered_at', 'delivered_by', 'delivery_date_reason', 'goods_total', 'surcharge_total', 'grand_total', 'shipping_cost',
                          'cancel_reason', 'cancel_reason_code', 'cancel_kind', 'cancelled_at', 'cancelled_by'];
  no_doi text[] := array['due_on', 'promised_pay_on', 'reconcile_status', 'note', 'evidence_source', 'evidence_note'];
  khoa text := '';
  q    numeric; v bigint; bq numeric; bv bigint; gia bigint; mong bigint;
begin
  foreach ma in array dieu loop
    n := null; thieu := 0;
    begin
      case ma

      -- ---------------------------------------------------------------- A1 công nợ
      when 'A1' then
        with dong as (   -- tiền hàng gốc của đơn, tính lại từ số lượng × đơn giá
          select l.order_id, sum(round(l.qty_ordered * l.unit_price)) hang
            from public.order_lines l where l.removed_at is null group by l.order_id),
        dc as (
          select l.order_id, sum(x.goods_change) hang, sum(x.surcharge_change) them
            from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
           where x.status = 'approved' group by l.order_id),
        tra as (
          select p.receivable_id, sum(p.goods_part) hang, sum(p.surcharge_part) them from public.payment_allocations p group by p.receivable_id),
        goc as (
          select o.id, o.customer_id, o.status, o.surcharge_bp, coalesce(d.hang, 0) - o.discount_total hang
            from public.orders o left join dong d on d.order_id = o.id),
        phai as (   -- mỗi khoản phải thu: số đúng tính lại từ nguồn của nó
          select r.id, r.customer_id,
                 case when r.voided_at is not null then 0
                      when r.source_kind = 'order' then g.hang + coalesce(dc.hang, 0)
                      when r.source_kind = 'fee' then s.amount
                      else r.goods_amount end hang,
                 case when r.voided_at is not null then 0
                      when r.source_kind = 'order' then round(greatest(g.hang, 0) * g.surcharge_bp / 10000) + coalesce(dc.them, 0)
                      when r.source_kind = 'fee' then 0
                      else r.surcharge_amount end them,
                 coalesce(t.hang, 0) tra_hang, coalesce(t.them, 0) tra_them
            from public.receivables r
            left join goc g on g.id = r.order_id
            left join dc on dc.order_id = r.order_id and r.source_kind = 'order'
            left join public.return_shippings s on s.id = r.shipping_id
            left join tra t on t.receivable_id = r.id),
        song as (   -- số khoản còn hiệu lực theo từng nguồn
          select r.source_kind, coalesce(r.shipping_id, r.returned_goods_id, r.order_id) nguon, count(*) c
            from public.receivables r where r.voided_at is null and r.source_kind <> 'opening' group by 1, 2)
        select
          -- từng khoản: số app đọc phải đúng bằng số tính lại
          (select count(*) from phai p full join public.receivable_balances b on b.id = p.id
            where p.id is null or b.id is null or b.customer_id is distinct from p.customer_id
               or b.goods_due is distinct from p.hang or b.surcharge_due is distinct from p.them
               or b.goods_paid is distinct from p.tra_hang or b.surcharge_paid is distinct from p.tra_them
               or b.goods_outstanding is distinct from p.hang - p.tra_hang
               or b.surcharge_outstanding is distinct from p.them - p.tra_them
               or b.total_outstanding is distinct from p.hang + p.them - p.tra_hang - p.tra_them)
          -- đơn đã giao có đúng một khoản, đơn khác không có khoản nào
          + (select count(*) from public.orders o left join song k on k.source_kind = 'order' and k.nguon = o.id
              where coalesce(k.c, 0) <> case when o.status = 'delivered' then 1 else 0 end)
          -- khoản nợ và đơn của nó cùng một khách
          + (select count(*) from public.receivables r join public.orders o on o.id = r.order_id where o.customer_id <> r.customer_id)
          -- khoản cước, khoản hàng hỏng: đúng khách, đúng đơn của dòng nguồn; khoản hàng hỏng bị bỏ khi và chỉ khi dòng hàng hỏng bị bỏ
          + (select count(*) from public.receivables r join public.return_shippings s on s.id = r.shipping_id
              where (r.customer_id, r.order_id) is distinct from (s.customer_id, s.order_id))
          + (select count(*) from public.receivables r join public.returned_goods g on g.id = r.returned_goods_id
              where (r.customer_id, r.order_id) is distinct from (g.customer_id, g.order_id) or (r.voided_at is null) <> (g.voided_at is null))
          -- cước khách chịu: chưa bỏ thì đúng một khoản, đã bỏ hoặc không tính cho khách thì không có
          + (select count(*) from public.return_shippings s left join song k on k.source_kind = 'fee' and k.nguon = s.id
              where coalesce(k.c, 0) <> case when s.payer_case = 'shop_billed' and s.voided_at is null then 1 else 0 end)
          -- hàng hỏng khách chịu ghi thẳng (không qua lần trả): đúng một khoản; qua lần trả: chỉ có khoản riêng khi đơn đã hủy
          + (select count(*) from public.returned_goods g join public.orders o on o.id = g.order_id
              left join song k on k.source_kind = 'damage' and k.nguon = g.id
              where case when g.voided_at is not null or g.payer is distinct from 'customer' then coalesce(k.c, 0) <> 0
                         when g.adjustment_id is null then coalesce(k.c, 0) <> 1
                         when o.status = 'cancelled' then coalesce(k.c, 0) > 1
                         else coalesce(k.c, 0) <> 0 end)
          -- hàng hỏng khách chịu qua lần trả (kể cả dòng đã bỏ): phải nối tới đúng dòng "khách chịu" của lần trả đó, cùng số lượng; thiếu là khách
          -- được miễn khoản lẽ ra phải chịu. Cột nối có từ lúc tạo bảng và máy chủ luôn tự điền, nên dòng cũ cũng không được trống.
          + (select count(*) from public.returned_goods g left join public.order_adjustments c on c.id = g.charge_adjustment_id
              left join public.order_adjustments x on x.id = g.adjustment_id
              where g.condition = 'discard' and g.payer = 'customer' and g.adjustment_id is not null
                and (c.id is null or c.kind <> 'customer_bears' or c.status <> 'approved' or c.qty_change <> g.qty
                     or (c.order_line_id, c.sku, c.unit_price) is distinct from (x.order_line_id, x.sku, x.unit_price)))
          into n;

        -- Khoản hàng hỏng ghi thẳng = số lượng × đơn giá, thu thêm theo tỉ lệ của đơn, ĐÚNG lúc ghi dòng hàng hỏng: đơn đưa về chưa giao có thể
        -- đã sửa giá, tỉ lệ sau đó, nên giá và tỉ lệ lấy ở lần ghi cuối trong nhật ký trước dòng hàng hỏng.
        with hong as (
          select r.goods_amount, r.surcharge_amount, g.qty, g.order_line_id, g.order_id,
                 (select min(h.id) from public.audit_log h where h.table_name = 'returned_goods' and h.row_key = g.id::text and h.action = 'insert') luc
            from public.receivables r join public.returned_goods g on g.id = r.returned_goods_id where g.adjustment_id is null),
        gia_cu as (
          select hong.*,
                 (select (h.new_data ->> 'unit_price')::numeric from public.audit_log h where h.table_name = 'order_lines' and h.row_key = order_line_id::text
                     and h.id < luc order by h.id desc limit 1) dg,
                 (select (h.new_data ->> 'surcharge_bp')::numeric from public.audit_log h where h.table_name = 'orders' and h.row_key = order_id::text
                     and h.id < luc order by h.id desc limit 1) tl
            from hong)
        select count(*) filter (where goods_amount <> round(qty * dg) or surcharge_amount <> round(round(qty * dg) * tl / 10000)),
               count(*) filter (where dg is null or tl is null)
          into n2, n3 from gia_cu;
        n := n + n2; thieu := thieu + n3;

        -- Tiền của từng điều chỉnh đã duyệt: dựng lại theo thứ tự có hiệu lực, từ số lượng, đơn giá và chiết khấu chia cho dòng.
        -- Mỗi dòng chỉ được có một mức giá còn hàng; dòng có hai mức thì không dựng lại được, tính là một lỗi (máy chủ vốn chặn việc này).
        n2 := 0;
        for a in
          with ck as (   -- chiết khấu chia cho từng dòng, phần dư dồn vào dòng cuối
            select l.id, l.order_id, l.sku, l.unit_price, l.qty_ordered, l.tien, o.discount_total d,
                   sum(l.tien) over w cong, sum(l.tien) over (partition by l.order_id) tong
              from (select x.*, round(x.qty_ordered * x.unit_price) tien from public.order_lines x where x.removed_at is null) l
              join public.orders o on o.id = l.order_id
            window w as (partition by l.order_id order by l.created_at, l.id rows unbounded preceding))
          select x.id, x.order_line_id::text || ':' || x.sku khoa, x.kind, x.unit_price, x.qty_change, x.goods_change,
                 (ck.sku = x.sku) la_goc, ck.qty_ordered, ck.unit_price gia_goc, ck.tien,
                 case when ck.tong > 0 then round(ck.d * ck.cong / ck.tong) - round(ck.d * (ck.cong - ck.tien) / ck.tong) else 0 end chia
            from public.order_adjustments x left join ck on ck.id = x.order_line_id
           where x.status = 'approved' and x.kind <> 'customer_bears'
           order by x.order_line_id, x.sku, coalesce(x.approved_at, x.created_at), x.created_at, x.id
        loop
          if a.khoa <> khoa then
            khoa := a.khoa;
            q := case when a.la_goc then a.qty_ordered else 0 end;
            v := case when a.la_goc then a.tien - a.chia else 0 end;
            gia := case when a.la_goc then a.gia_goc end;
            bq := q; bv := v;
          end if;
          if a.kind = 'price_change' then
            mong := a.goods_change;
          elsif a.qty_change > 0 then
            mong := round(a.qty_change * a.unit_price);
            if a.kind = 'entry_fix' and a.tien > 0 then
              mong := mong - round(mong * a.chia / a.tien);
            end if;
            if q > 0 and gia is distinct from a.unit_price then n2 := n2 + 1; end if;
            gia := a.unit_price;
          else
            mong := case when v <= 0 then 0
                         when -a.qty_change >= q then -v
                         else least(round(bv * (q + a.qty_change) / bq) - v, 0) end;
          end if;
          if mong is distinct from a.goods_change then n2 := n2 + 1; end if;
          q := q + a.qty_change; v := v + a.goods_change;
          if a.kind = 'price_change' or a.qty_change > 0 then bq := q; bv := v; end if;
        end loop;
        n := n + n2;

        -- Hàng hỏng khách chịu qua lần trả: phần tính lại cho khách = đúng tỉ lệ của lần trả. Đơn đã hủy thì chuyển nguyên số đó sang khoản riêng.
        with nguon as (
          select x.id, x.order_line_id, x.sku, o.status, o.surcharge_bp,
                 case when coalesce(h.con, 0) >= -x.qty_change then -x.goods_change else round(x.goods_change * coalesce(h.con, 0) / x.qty_change) end chiu
            from public.order_adjustments x
            join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
            left join (select g.adjustment_id, sum(g.qty) con from public.returned_goods g join public.orders d on d.id = g.order_id
                        where g.adjustment_id is not null and g.charge_adjustment_id is not null
                          -- đơn đã hủy: tính các dòng còn hiệu lực LÚC HỦY, tức dòng chưa bỏ hoặc bỏ sau lúc hủy theo thứ tự nhật ký
                          and (g.voided_at is null or (d.status = 'cancelled'
                               and coalesce((select min(h.id) from public.audit_log h where h.table_name = 'returned_goods' and h.row_key = g.id::text and h.new_data ->> 'voided_at' is not null)
                                            > (select min(h.id) from public.audit_log h where h.table_name = 'orders' and h.row_key = d.id::text and h.new_data ->> 'status' = 'cancelled'),
                                            g.voided_at >= d.cancelled_at)))   -- thiếu nhật ký thì đành so giờ
                        group by g.adjustment_id) h
              on h.adjustment_id = x.id
           where x.kind = 'return' and x.status = 'approved' and x.qty_change < 0),
        ghi as (
          select x.order_line_id, x.sku, sum(x.goods_change) tien from public.order_adjustments x
           where x.kind = 'customer_bears' and x.status = 'approved' group by x.order_line_id, x.sku),
        rieng as (
          select g.adjustment_id, sum(r.goods_amount) hang, sum(r.surcharge_amount) them
            from public.receivables r join public.returned_goods g on g.id = r.returned_goods_id where g.adjustment_id is not null group by g.adjustment_id)
        select (select count(*) from (select order_line_id, sku, sum(chiu) chiu from nguon group by order_line_id, sku) s
                  full join ghi using (order_line_id, sku) where coalesce(s.chiu, 0) <> coalesce(ghi.tien, 0))
             + (select count(*) from nguon s left join rieng k on k.adjustment_id = s.id
                 where case when s.status = 'cancelled'
                            then coalesce(k.hang, 0) <> s.chiu or coalesce(k.them, 0) <> round(s.chiu * s.surcharge_bp / 10000)
                            else k.adjustment_id is not null end)
          into n2;
        n := n + n2;

      -- ---------------------------------------------------------------- A2 mỗi đồng thu nằm đúng một chỗ
      when 'A2' then
        with pb as (
          select p.payment_id, sum(p.goods_part + p.surcharge_part) rong,
                 sum(p.goods_part + p.surcharge_part) filter (where p.release_id is null) vao
            from public.payment_allocations p group by p.payment_id),
        hoan as (
          select f.payment_id, f.customer_id, sum(f.amount) filter (where f.status = 'approved') da, sum(f.amount) filter (where f.status = 'pending') cho
            from public.refunds f group by f.payment_id, f.customer_id),
        tru as (
          select u.payment_id, sum(u.amount) filter (where u.status = 'approved') da, sum(u.amount) filter (where u.status = 'pending') cho
            from public.deposit_uses u group by u.payment_id),
        thu as (
          select p.*, coalesce(pb.rong, 0) rong, coalesce(pb.vao, 0) vao, coalesce(h.da, 0) da_hoan, coalesce(h.cho, 0) cho_hoan,
                 coalesce(u.da, 0) da_tru, coalesce(u.cho, 0) cho_tru
            from public.payments p left join pb on pb.payment_id = p.id left join tru u on u.payment_id = p.id
            left join (select payment_id, sum(da) da, sum(cho) cho from hoan where payment_id is not null group by payment_id) h on h.payment_id = p.id),
        khach as (   -- tiền trả trước của từng khách, tính lại
          select c.id, coalesce(t.du, 0) - coalesce(h.da, 0) con, coalesce(h.cho, 0) cho
            from public.customers c
            left join (select customer_id, sum(amount - rong) du from thu where status = 'confirmed' and not is_deposit group by customer_id) t on t.customer_id = c.id
            left join hoan h on h.customer_id = c.id and h.payment_id is null),
        cap as (   -- từng cặp khoản thu – khoản nợ
          select p.payment_id, p.receivable_id, sum(p.goods_part) hang, sum(p.surcharge_part) them
            from public.payment_allocations p group by p.payment_id, p.receivable_id),
        no as (
          select r.id, r.customer_id, r.voided_at,
                 r.goods_amount + case when r.source_kind = 'order' then coalesce(d.hang, 0) else 0 end hang,
                 r.surcharge_amount + case when r.source_kind = 'order' then coalesce(d.them, 0) else 0 end them,
                 coalesce(k.hang, 0) tra_hang, coalesce(k.them, 0) tra_them
            from public.receivables r
            left join (select l.order_id, sum(x.goods_change) hang, sum(x.surcharge_change) them
                         from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
                        where x.status = 'approved' group by l.order_id) d on d.order_id = r.order_id
            left join (select receivable_id, sum(hang) hang, sum(them) them from cap group by receivable_id) k on k.receivable_id = r.id)
        select
          -- khoản chưa xác nhận không trừ vào đâu; không trừ quá số tiền của khoản thu
          (select count(*) from thu t where (t.status <> 'confirmed' and (t.rong <> 0 or t.vao <> 0)) or t.rong < 0 or t.rong > t.amount)
          -- tiền của khách nào trừ nợ khách đó; phần hoàn ngược không quá phần đã trừ
          + (select count(*) from cap join public.payments p on p.id = cap.payment_id join public.receivables r on r.id = cap.receivable_id
              where p.customer_id <> r.customer_id or cap.hang < 0 or cap.them < 0)
          -- khoản nợ đã bỏ không còn giữ đồng nào; khoản còn hiệu lực không giữ quá số phải thu
          + (select count(*) from no where case when no.voided_at is not null then no.tra_hang <> 0 or no.tra_them <> 0
                                                else no.tra_hang > no.hang or no.tra_them > no.them end)
          -- mỗi lần giải phóng tiền có đúng một dòng hoàn ngược cùng số, cùng khoản thu, cùng khoản nợ
          + (select count(*) from public.credit_releases c
              left join (select release_id, count(*) c from public.payment_allocations where release_id is not null group by release_id) k on k.release_id = c.id
              left join public.payment_allocations p on p.release_id = c.id and p.payment_id = c.payment_id
                    and p.receivable_id = c.receivable_id and p.goods_part = -c.goods_part and p.surcharge_part = -c.surcharge_part
              where coalesce(k.c, 0) <> 1 or p.id is null)
          -- cọc: trừ vào nợ đúng bằng các lần Trừ cọc đã duyệt; còn lại không âm; số app đọc đúng
          + (select count(*) from thu t left join public.deposits_held h on h.payment_id = t.id
              where t.is_deposit and t.status = 'confirmed'
                and (t.vao <> t.da_tru or t.amount - t.rong - t.da_hoan - t.cho_hoan - t.cho_tru < 0
                     or coalesce(h.held, 0) <> t.amount - t.rong - t.da_hoan - t.cho_hoan or coalesce(h.refund_pending, 0) <> t.cho_hoan
                     or (h.payment_id is not null and (h.pending <> t.cho_tru or h.used <> t.rong or h.refunded <> t.da_hoan or h.customer_id <> t.customer_id))))
          + (select count(*) from public.deposits_held h left join thu t on t.id = h.payment_id and t.is_deposit and t.status = 'confirmed' where t.id is null)
          -- hoàn từ cọc, trừ cọc: phải gắn khoản cọc đã xác nhận của chính khách đó
          + (select count(*) from public.refunds f left join public.payments p on p.id = f.payment_id
              where f.kind = 'deposit' and f.status in ('approved', 'pending')
                and (p.id is null or not p.is_deposit or p.status <> 'confirmed' or p.customer_id <> f.customer_id))
          + (select count(*) from public.deposit_uses u join public.payments p on p.id = u.payment_id
              where u.status in ('approved', 'pending') and (not p.is_deposit or p.status <> 'confirmed' or p.customer_id <> u.customer_id))
          -- trả trước: không âm; số app đọc đúng (view ẩn dòng bằng 0)
          + (select count(*) from khach k left join public.customer_credits c on c.customer_id = k.id
              where k.con - k.cho < 0 or coalesce(c.credit, 0) <> k.con - k.cho or coalesce(c.refund_pending, 0) <> k.cho)
          -- khách còn nợ thì không thể vừa có trả trước chưa dùng: máy chủ trừ ngay lúc xác nhận thu, lúc phát sinh nợ, lúc điều chỉnh, lúc từ chối hoàn.
          -- Phần đang chờ hoàn được giữ lại hợp lệ nên không tính (cho); trả trước của khách hết nợ cũng hợp lệ.
          + (select count(*) from khach k where k.con - k.cho > 0
              and exists (select 1 from no where no.customer_id = k.id and no.voided_at is null and no.hang + no.them - no.tra_hang - no.tra_them > 0))
          into n;

      -- ---------------------------------------------------------------- A4 số lượng và tiền hàng ròng không âm
      when 'A4' then
        with ck as (
          select l.id, l.order_id, l.sku, l.qty_ordered, l.tien, o.status, o.discount_total d,
                 sum(l.tien) over w cong, sum(l.tien) over (partition by l.order_id) tong
            from (select x.*, round(x.qty_ordered * x.unit_price) tien from public.order_lines x where x.removed_at is null) l
            join public.orders o on o.id = l.order_id
          window w as (partition by l.order_id order by l.created_at, l.id rows unbounded preceding)),
        gop as (
          select id, order_id, sku, status, qty_ordered sl,
                 tien - case when tong > 0 then round(d * cong / tong) - round(d * (cong - tien) / tong) else 0 end tien, null::timestamptz luc, null::timestamptz luc2, id xep from ck
          union all
          select l.id, l.order_id, x.sku, o.status, x.qty_change, x.goods_change, coalesce(x.approved_at, x.created_at), x.created_at, x.id
            from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
           where x.status = 'approved' and x.kind <> 'customer_bears')
        select
          -- từng dòng, từng sản phẩm: không lúc nào âm, kể cả giữa hai điều chỉnh (cộng dồn theo thứ tự có hiệu lực).
          -- Đơn nháp được tạm có chiết khấu lớn hơn tiền hàng lúc đang sửa dòng (cùng luật với chốt của bảng đơn), nên không xét tiền.
          (select count(*) from (select status, sum(sl) over w sl, sum(tien) over w tien from gop
                                 window w as (partition by id, sku order by luc nulls first, luc2, xep rows unbounded preceding)) t
            where t.sl < 0 or (t.tien < 0 and t.status <> 'draft'))
          -- cả đơn: tiền hàng ròng không âm (đơn nháp được tạm lệch lúc đang thêm dòng)
          + (select count(*) from (select o.id from public.orders o join gop g on g.order_id = o.id
                                    where o.status in ('confirmed', 'delivered') group by o.id having sum(g.tien) < 0) t)
          into n;

      -- ---------------------------------------------------------------- A5 hàng hoàn về không vượt số đã giao
      when 'A5' then
        with ve as (
          select g.*, case when d.kind = 'undo_delivery' then d.id end lan   -- lần giao đã đưa về; trống = lần giao cuối
            from public.returned_goods g left join public.delivery_reversals d on d.id = g.reversal_id where g.voided_at is null),
        cong as (
          select x.order_line_id, x.sku, x.unit_price,
                 sum(x.qty_change) filter (where x.qty_change > 0) them, -sum(x.qty_change) filter (where x.kind = 'return' and x.qty_change < 0) tra
            from public.order_adjustments x where x.status = 'approved' and x.kind <> 'customer_bears' group by x.order_line_id, x.sku, x.unit_price)
        select
          -- theo từng lần trả: không quá số của lần trả đó
          (select count(*) from (select ve.adjustment_id, ve.order_line_id, sum(ve.qty) sl from ve where ve.adjustment_id is not null group by 1, 2) t
             left join public.order_adjustments x on x.id = t.adjustment_id
            where x.id is null or x.kind <> 'return' or x.status <> 'approved' or x.order_line_id <> t.order_line_id or t.sl > -x.qty_change)
          -- lần giao cuối của từng dòng: mọi nguồn cộng lại không quá số đã giao
          + (select count(*) from (select ve.order_line_id, sum(ve.qty) sl from ve where ve.lan is null group by 1) t
               join public.order_lines l on l.id = t.order_line_id
              where t.sl > l.qty_ordered + coalesce((select sum(x.qty_change) from public.order_adjustments x
                                                      where x.order_line_id = l.id and x.sku = l.sku and x.kind = 'entry_fix' and x.status = 'approved'), 0))
          -- theo từng mức giá: số trả không quá số đã giao ở đơn giá đó
          + (select count(*) from cong k left join public.order_lines l on l.id = k.order_line_id and l.sku = k.sku and l.unit_price = k.unit_price and l.removed_at is null
              where coalesce(k.tra, 0) > coalesce(l.qty_ordered, 0) + coalesce(k.them, 0))
          into n;

        -- lần giao đã đưa về: số đã giao của ĐÚNG lần đó, đọc trong nhật ký ở lần ghi cuối của dòng trước khi đưa về (đơn có điều chỉnh thì không đưa về được)
        with t as (
          select g.order_line_id, d.id lan, sum(g.qty) sl from public.returned_goods g join public.delivery_reversals d on d.id = g.reversal_id
           where g.voided_at is null and d.kind = 'undo_delivery' group by 1, 2),
        giao as (
          select t.sl, (select (h.new_data ->> 'qty_ordered')::numeric from public.audit_log h
                         where h.table_name = 'order_lines' and h.row_key = t.order_line_id::text
                           and h.id < (select min(k.id) from public.audit_log k
                                        where k.table_name = 'delivery_reversals' and k.row_key = t.lan::text and k.new_data ->> 'status' = 'approved')
                         order by h.id desc limit 1) da_giao from t)
        select count(*) filter (where sl > da_giao), count(*) filter (where da_giao is null) into n2, n3 from giao;
        n := n + n2; thieu := thieu + n3;

      -- ---------------------------------------------------------------- A8 tiền là số nguyên, làm tròn một quy tắc
      when 'A8' then
        with cot as (
          select c.ten, t.atttypid kieu from unnest(array[
              'orders.goods_total', 'orders.surcharge_total', 'orders.grand_total', 'orders.discount_total', 'orders.shipping_cost',
              'order_lines.unit_price', 'order_lines.line_amount', 'order_line_costs.unit_cost', 'order_expenses.amount', 'monthly_expenses.amount',
              'order_adjustments.unit_price', 'order_adjustments.goods_change', 'order_adjustments.surcharge_change',
              'receivables.goods_amount', 'receivables.surcharge_amount', 'receivables.total_amount',
              'payments.amount', 'payment_allocations.goods_part', 'payment_allocations.surcharge_part', 'deposit_uses.amount', 'refunds.amount',
              'credit_releases.goods_part', 'credit_releases.surcharge_part', 'return_shippings.amount', 'returned_goods.unit_cost',
              'product_costs.cost', 'group_prices.price', 'promises.promised_price']) c(ten)
            left join pg_catalog.pg_attribute t on t.attrelid = pg_catalog.to_regclass('public.' || split_part(c.ten, '.', 1))
                                               and t.attname = split_part(c.ten, '.', 2) and not t.attisdropped)
        select
          -- mọi cột tiền phải là kiểu số nguyên; không thấy cột thì kết quả là null: không kiểm được
          (select case when bool_and(kieu is not null) then count(*) filter (where kieu <> 'pg_catalog.int8'::pg_catalog.regtype) end from cot)
          -- tiền một dòng = làm tròn(số lượng × đơn giá); dòng đã bỏ bằng 0
          + (select count(*) from public.order_lines l
              where l.line_amount <> case when l.removed_at is null then round(l.qty_ordered * l.unit_price) else 0 end)
          -- tiền hàng của đơn = tổng dòng − chiết khấu (đơn nháp chưa có dòng nào thì chưa tính)
          + (select count(*) from public.orders o left join (select order_id, sum(line_amount) tien, count(*) c from public.order_lines group by order_id) l on l.order_id = o.id
              where o.goods_total <> coalesce(l.tien, 0) - o.discount_total and not (o.status in ('draft', 'cancelled') and l.c is null))
          -- thu thêm = làm tròn(tiền hàng × tỉ lệ)
          + (select count(*) from public.orders o where o.surcharge_total <> round(greatest(o.goods_total, 0)::numeric * o.surcharge_bp / 10000))
          -- thu thêm của TỪNG điều chỉnh = làm tròn trên tiền hàng ròng sau trừ trước, theo thứ tự có hiệu lực: hai chỗ sai bù nhau cũng thấy
          + (select count(*) from (
               select x.surcharge_change, x.goods_change, o.surcharge_bp bp, o.goods_total + sum(x.goods_change) over w sau
                 from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
                where x.status = 'approved'
               window w as (partition by o.id order by coalesce(x.approved_at, x.created_at), x.created_at, x.id rows unbounded preceding)) t
              where t.surcharge_change <> round(t.sau * t.bp / 10000) - round((t.sau - t.goods_change) * t.bp / 10000))
          into n;

      -- ---------------------------------------------------------------- A11 một lần ghi chỉ tạo một dòng
      when 'A11' then
        with bang(ten) as (select unnest(array['payments', 'order_expenses', 'monthly_expenses', 'deposit_uses', 'refunds', 'orders', 'receivables'])),
        ma_ghi as (
          select 'payments' b, req_id from public.payments union all select 'order_expenses', req_id from public.order_expenses
          union all select 'monthly_expenses', req_id from public.monthly_expenses union all select 'deposit_uses', req_id from public.deposit_uses
          union all select 'refunds', req_id from public.refunds union all select 'orders', req_id from public.orders
          union all select 'receivables', req_id from public.receivables),
        ghi as (   -- "giống nhau" theo đúng chốt nghi trùng lúc ghi: cùng nhóm, cùng số tiền
          select 'payments' b, p.id, p.customer_id::text || p.is_deposit::text nhom, p.amount, p.created_at, p.req_id, p.dup_ok from public.payments p
          union all select 'order_expenses', e.id, e.order_id::text || e.kind, e.amount, e.created_at, e.req_id, e.dup_ok from public.order_expenses e
          union all select 'monthly_expenses', e.id, e.month::text || ':' || e.category_id::text, e.amount, e.created_at, e.req_id, e.dup_ok from public.monthly_expenses e
          union all select 'deposit_uses', u.id, p.customer_id::text, u.amount, u.created_at, u.req_id, u.dup_ok from public.deposit_uses u join public.payments p on p.id = u.payment_id
          union all select 'refunds', f.id, f.customer_id::text, f.amount, f.created_at, f.req_id, f.dup_ok from public.refunds f),
        tt as (   -- thứ tự ghi thật: theo nhật ký lúc tạo
          select ghi.*, h.id tt, h.new_data n from ghi left join public.audit_log h on h.table_name = ghi.b and h.row_key = ghi.id::text and h.action = 'insert'),
        truoc as (
          select tt.*, max(tt.created_at) over (partition by b, nhom, amount order by tt.tt rows between unbounded preceding and 1 preceding) gan_nhat,
                 count(*) filter (where tt.tt is null) over (partition by b, nhom, amount) mat from tt)   -- nhóm có dòng thiếu nhật ký thì không biết thứ tự
        select
          -- hai dòng cùng mã lần ghi
          (select coalesce(sum(c - 1), 0) from (select count(*) c from ma_ghi where req_id is not null group by b, req_id having count(*) > 1) t)::bigint
          -- ràng buộc duy nhất của mã lần ghi còn đó và còn hiệu lực
          + (select count(*) from bang where not exists (
               select 1 from pg_catalog.pg_index i join pg_catalog.pg_attribute t on t.attrelid = i.indrelid and t.attnum = i.indkey[0]
                where i.indrelid = pg_catalog.to_regclass('public.' || bang.ten) and i.indisunique and i.indisvalid and i.indisready and i.indnkeyatts = 1 and t.attname = 'req_id'
                  and (i.indpred is null or pg_catalog.pg_get_expr(i.indpred, i.indrelid) = '(req_id IS NOT NULL)')))
          -- chốt kiểm mã lần ghi đang bật
          + (select count(*) from bang where bang.ten <> 'receivables' and not exists (
               select 1 from pg_catalog.pg_trigger t where t.tgrelid = pg_catalog.to_regclass('public.' || bang.ten) and t.tgname = 'a0_req_id_first' and t.tgenabled in ('O', 'A')))
          -- lần ghi có mã, không xác nhận "Vẫn ghi", mà trước nó đã có một dòng giống hệt trong 30 phút (dòng trước có xác nhận hay không
          -- cũng tính): chốt lúc ghi đã phải chặn. Hoặc mã, xác nhận, giờ ghi khác lúc tạo.
          + (select count(*) from truoc x where (x.mat = 0 and x.req_id is not null and not x.dup_ok and x.gan_nhat > x.created_at - interval '30 minutes')
                or (x.n ? 'req_id' and (x.n ->> 'req_id')::uuid is distinct from x.req_id) or (x.n ? 'dup_ok' and (x.n ->> 'dup_ok')::boolean is distinct from x.dup_ok)
                or (x.n ->> 'created_at')::timestamptz <> x.created_at),
          (select count(*) from truoc where tt is null)
          into n, thieu;

      -- ---------------------------------------------------------------- A12 nợ đầu kỳ
      when 'A12' then
        select count(*) from public.receivables r
         where r.source_kind = 'opening'
           and (r.goods_amount <= 0 or r.surcharge_amount <> 0 or r.due_on < r.arisen_on
                or r.arisen_on > (r.created_at at time zone 'Asia/Ho_Chi_Minh')::date
                -- khoản có mã lần ghi hoặc đã có nguồn thì phải đủ nguồn và ghi chú bằng chứng (dòng cũ không nguồn được giữ nguyên)
                or ((r.req_id is not null or r.evidence_source is not null)
                    and (r.evidence_source is null or coalesce(btrim(r.evidence_note), '') = ''))
                -- từ 22/12/2026 chỉ ghi qua hàm máy chủ, nên luôn có mã lần ghi
                or (r.req_id is null and r.created_at >= timestamptz '2026-12-22 00:00:00+07')
                -- bỏ khoản phải có lý do, và không bỏ khoản đã có tiền trừ vào
                or (r.voided_at is not null and (coalesce(btrim(r.void_reason), '') = ''
                                                 or exists (select 1 from public.payment_allocations p where p.receivable_id = r.id))))
          into n;

      -- ---------------------------------------------------------------- LAI số gốc của lãi tháng: phần luật riêng (phần chung ở dưới)
      when 'LAI' then
        with roi as (   -- đơn đã giao đổi sang chưa giao hoặc đã hủy: chỉ qua Hủy việc giao đã duyệt
          select h.row_key, h.new_data ->> 'status' den, count(*) c,
                 bool_or((h.old_data - doi_roi) <> (h.new_data - doi_roi)) sai
            from public.audit_log h
           where h.table_name = 'orders' and h.action = 'update' and h.old_data ->> 'status' = 'delivered' and h.new_data ->> 'status' <> 'delivered' group by 1, 2),
        huy as (
          select d.order_id::text row_key, case d.kind when 'undo_delivery' then 'confirmed' else 'cancelled' end den, count(*) c
            from public.delivery_reversals d
           where d.status = 'approved' and exists (select 1 from public.audit_log h where h.table_name = 'orders' and h.row_key = d.order_id::text and h.action = 'insert') group by 1, 2)
        select
          (select count(*) from roi full join huy using (row_key, den) where roi.c is distinct from huy.c or roi.sai)
          -- đơn: không đổi khách; giờ giao đã có thì không đổi khi đơn vẫn là đã giao, đã hủy
          + (select count(*) from public.audit_log h where h.table_name = 'orders' and h.action = 'update'
              and (h.old_data -> 'customer_id' <> h.new_data -> 'customer_id'
                   or (h.old_data ->> 'status' in ('delivered', 'cancelled') and h.old_data ->> 'status' = h.new_data ->> 'status' and h.old_data ->> 'delivered_at' is not null
                       and (h.old_data -> 'delivered_at', h.old_data -> 'delivered_by') is distinct from (h.new_data -> 'delivered_at', h.new_data -> 'delivered_by'))))
          -- dòng hàng: chỉ sửa khi đơn còn nháp hoặc chưa giao, dòng đã bỏ thì thôi, không chuyển sang đơn khác
          + (select count(*) from public.audit_log h where h.table_name = 'order_lines' and h.action = 'update'
              and (h.old_data - array['qty_delivered', 'delivery_status']) <> (h.new_data - array['qty_delivered', 'delivery_status'])
              and (h.old_data ->> 'removed_at' is not null or h.old_data -> 'order_id' <> h.new_data -> 'order_id'
                   or (select k.new_data ->> 'status' from public.audit_log k where k.table_name = 'orders' and k.row_key = h.new_data ->> 'order_id' and k.id < h.id
                        order by k.id desc limit 1) not in ('draft', 'confirmed')))
          -- loại chi phí: đã có khoản chi thì không đổi dấu Lương
          + (select count(*) from public.audit_log h where h.table_name = 'expense_categories' and h.action = 'update'
              and h.old_data -> 'is_salary' <> h.new_data -> 'is_salary'
              and exists (select 1 from public.audit_log k where k.table_name = 'monthly_expenses' and k.action = 'insert' and k.id < h.id and k.new_data ->> 'category_id' = h.row_key))
          -- ngày giao (tháng tính lãi) phải đúng bằng ngày phát sinh của khoản nợ đơn đó
          + (select count(*) from public.orders o join public.receivables r on r.order_id = o.id and r.source_kind = 'order' and r.voided_at is null
              where o.status = 'delivered' and r.arisen_on <> coalesce(o.delivery_on, (o.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date))
          -- giá vốn của dòng điều chỉnh: đúng dòng hàng, đúng sản phẩm của điều chỉnh thêm hàng đó
          + (select count(*) from public.order_line_costs c left join public.order_adjustments x on x.id = c.adjustment_id
              where c.adjustment_id is not null
                and (x.id is null or (x.order_line_id, x.sku) is distinct from (c.order_line_id, c.sku) or x.kind not in ('entry_fix', 'wrong_item') or x.qty_change <= 0))
          -- dòng chi phí âm chỉ để bớt khoản đã ghi: tổng theo loại của một đơn, của một tháng không âm
          + (select count(*) from (select e.order_id, e.kind from public.order_expenses e group by e.order_id, e.kind having sum(e.amount) < 0) t)
          + (select count(*) from (select e.month, e.category_id from public.monthly_expenses e group by e.month, e.category_id having sum(e.amount) < 0) t)
          into n;
      end case;

      -- ---------------------------------------------------------------- từng dòng tiền so với nhật ký thay đổi
      for bg in
        select * from (values
          -- điều, bảng, cột chốt, giá trị khi chưa chốt, cột được đổi khi chưa chốt, cột được đổi sau khi chốt (đúng theo chốt sửa của từng bảng), lọc, trừ khi
          -- "được đổi khi chưa chốt" để trống = lúc đó cột nào cũng có thể đổi hợp lệ; "trừ khi" = lần sửa có luật riêng (kiểm ở phần LAI)
          ('A1', 'receivables', 'voided_at', null::text[], no_doi || array['voided_at', 'voided_by', 'voided_reversal_id'], no_doi, 'source_kind', '<> ''opening''', 'false'),
          ('A12', 'receivables', 'voided_at', null, no_doi || array['voided_at', 'voided_by', 'void_reason'], no_doi, 'source_kind', '= ''opening''', 'false'),
          ('A1', 'return_shippings', 'voided_at', null, array['voided_at', 'voided_by', 'void_reason'], '{}', 'id', 'is not null', 'false'),
          -- đổi giá: số tiền là số người nhập, lúc duyệt máy chủ giữ nguyên, chỉ tính lại thu thêm. Loại khác lúc duyệt tính lại cả tiền hàng (dòng LAI ở dưới).
          ('A1', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'surcharge_change'], '{}', 'kind', '= ''price_change''', 'false'),
          ('A2', 'payments', 'status', array['pending'], array['status', 'confirmed_by', 'confirmed_at', 'note'], '{}', 'id', 'is not null', 'false'),
          ('A2', 'payment_allocations', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A2', 'credit_releases', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A2', 'deposit_uses', 'status', array['pending'], array['status', 'decided_by', 'decided_at'], '{}', 'id', 'is not null', 'false'),
          ('A2', 'refunds', 'status', array['pending'], array['status', 'decision_note', 'decided_at', 'decided_by', 'refunded_on'], '{}', 'id', 'is not null', 'false'),
          -- LAI: mọi bảng private.month_figures đọc (cước chiều về và khoản hàng hỏng đã kiểm ở A1). Bảng nào cũng có nhật ký và cấm xóa.
          ('LAI', 'orders', 'status', array['draft', 'confirmed'], null, array['note', 'grand_total', 'shipping_cost', 'delivered_at', 'delivered_by', 'profit_approved_at', 'profit_approved_by'], 'id', 'is not null',
             $l$nk.o ->> 'status' = 'delivered' and nk.n ->> 'status' in ('confirmed', 'cancelled')$l$),
          ('LAI', 'order_lines', 'delivery_status', array['pending'], null, array['qty_delivered', 'delivery_status'], 'id', 'is not null', 'false'),
          ('LAI', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'goods_change', 'surcharge_change'], '{}', 'id', 'is not null', 'false'),
          ('LAI', 'delivery_reversals', 'status', array['pending'], array['status', 'decision_note', 'decided_at', 'decided_by', 'receivable_id', 'old_shipping_cost', 'old_shipping_payer'], '{}', 'id', 'is not null', 'false'),
          ('LAI', 'returned_goods', 'voided_at', null, array['voided_at', 'voided_by', 'void_reason'], '{}', 'id', 'is not null', 'false'),
          ('LAI', 'order_line_costs', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'order_expenses', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'monthly_expenses', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'month_closes', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          -- giá vốn sản phẩm: người dùng chỉ thêm giá mới; chỉ quản trị cơ sở dữ liệu (không có người đăng nhập) sửa được
          ('LAI', 'product_costs', 'id', null, '{}', '{}', 'id', 'is not null', 'nk.actor is null'),
          ('LAI', 'expense_categories', 'id', null, '{}', array['name', 'is_salary', 'note_required', 'sort_order', 'is_active'], 'id', 'is not null', 'false')
        ) x(dieu, bang, chot, mo, truoc_chot, sau_chot, cot_loc, loc, tru) where x.dieu = ma
      loop
        execute format($q$
          with nk as (
            select h.id, h.row_key, h.action, h.actor, h.old_data o, h.new_data n, lag(h.new_data) over w truoc, lead(h.id) over w sau
              from public.audit_log h where h.table_name = %1$L window w as (partition by h.row_key order by h.id))
          select
            -- lần ghi cuối trong nhật ký phải đúng bằng dòng đang có; mất dòng là lỗi
            (select count(*) from nk left join public.%1$I r on r.id::text = nk.row_key
              where nk.sau is null and (nk.n ->> %2$L) %3$s and (r.id is null or jsonb_populate_record(r, nk.n) is distinct from r))
            -- lần sửa: nối tiếp lần ghi trước, chỉ đổi cột được phép
            + (select count(*) from nk
                where nk.action = 'update' and (nk.n ->> %2$L) %3$s
                  and ((not (%5$s) and (nk.o - case when case when $1 is null then nk.o ->> %4$L is not null else not nk.o ->> %4$L = any ($1) end then $3 else $2 end) <> (nk.n - case when case when $1 is null then nk.o ->> %4$L is not null else not nk.o ->> %4$L = any ($1) end then $3 else $2 end))
                       or (nk.truoc <> nk.o   -- khác chữ mới đổi kiểu để so (giờ có thể ghi ở múi giờ khác, cột có thể mới thêm)
                           and jsonb_populate_record(jsonb_populate_record(null::public.%1$I, nk.o), nk.truoc) is distinct from jsonb_populate_record(null::public.%1$I, nk.o))))
            -- tạo hai lần cùng một mã: dòng cũ đã bị xóa rồi tạo lại (nhật ký không có lần xóa vì máy chủ không cho xóa)
            + (select count(*) from nk where nk.action = 'insert' and nk.truoc is not null and (nk.n ->> %2$L) %3$s),
            -- dòng không có nhật ký lúc tạo: không biết số ban đầu
            (select count(*) from public.%1$I r where r.%2$I %3$s
                and not exists (select 1 from nk where nk.row_key = r.id::text and nk.action = 'insert'))
          $q$, bg.bang, bg.cot_loc, bg.loc, bg.chot, bg.tru) into n2, n3 using bg.mo, bg.truoc_chot, bg.sau_chot;
        n := n + n2; thieu := thieu + n3;
      end loop;

      if n = 0 and thieu > 0 then n := null; end if;   -- không thấy sai, nhưng cũng không đủ nhật ký để nói là đạt
    exception when others then
      n := null;   -- không kiểm được điều này; các điều khác vẫn kiểm tiếp
    end;
    loi := loi || jsonb_build_object(ma, n);
  end loop;

  return jsonb_build_object(
    'phien_ban', 1,
    'ket_qua', case when exists (select 1 from jsonb_each_text(loi) x where x.value::bigint <> 0) then 'khong_dat'
                    when exists (select 1 from jsonb_each_text(loi) x where x.value is null) then 'khong_kiem_duoc'
                    else 'dat' end,
    'dieu', (select jsonb_object_agg(x.key, jsonb_build_object(
               'ket_qua', case when x.value is null then 'khong_kiem_duoc' when x.value::bigint = 0 then 'dat' else 'khong_dat' end,
               'so_loi', x.value::bigint)) from jsonb_each_text(loi) x));
end $$;

comment on function public.hh86_tu_kiem() is 'Tự kiểm bất biến về tiền (docs/quy-tac-so-lieu.md mục A). Chỉ đọc. Chỉ service_role gọi được.';
revoke execute on function public.hh86_tu_kiem() from public, anon, authenticated;
grant execute on function public.hh86_tu_kiem() to service_role;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261224100000', 'mau_khach_tiem_nang', $hh86_mig$-- Tích màu khách tiềm năng (24/12/2026, chủ DUYỆT viết). Chưa chạy lên đâu: chạy lên máy chủ thì chủ duyệt riêng.
-- Chủ yêu cầu ba màu để biết gọi ai trước: xanh lá "Khách hot A", vàng "Khách hot B", đỏ "Khách khó mua". Trống = chưa tích.
-- Thêm:
--   1. Cột customers.lead_color: hot_a, hot_b, kho_mua hoặc trống. Khách đang có đều trống, không dữ liệu cũ nào đổi.
--   2. Bán hàng được sửa cột này của khách mình phụ trách, thêm vào danh sách ô đã được sửa. Chủ sửa được mọi khách.
--      Kế toán KHÔNG sửa được (danh sách ô của kế toán giữ nguyên). Mọi lần đổi có nhật ký (trigger z_audit có sẵn).
-- Hàm customers_guard chép từ bản đang có (20261204144731_buoc0_quy_tac.sql, bản duy nhất), chỉ thêm 'lead_color' ở dòng của bán hàng.
-- Không đụng tiền, kho, trạng thái khách. Sao lưu: hàm xuất chép nguyên dòng khách nên cột mới tự có, không phải sửa.
alter table public.customers add column lead_color text
  constraint customers_lead_color_check check (lead_color in ('hot_a', 'hot_b', 'kho_mua'));
comment on column public.customers.lead_color is 'Màu tích cho khách tiềm năng: hot_a = xanh lá, Khách hot A; hot_b = vàng, Khách hot B; kho_mua = đỏ, Khách khó mua; trống = chưa tích.';

create or replace function private.customers_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    if r = 'sales' then
      -- Bán hàng thêm khách mới: khách thuộc về chính mình; các thông số tiền do chủ đặt.
      new.owner_id := auth.uid();
      new.surcharge_bp := null;
      new.pay_days := null;
      new.manual_cycle_days := null;
    end if;
    return new;
  end if;

  if new.code <> old.code then
    raise exception 'HH86_CODE_IMMUTABLE';
  end if;

  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['needs_invoice', 'invoice_name', 'tax_code']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  if r = 'sales' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['name', 'phone', 'other_contact', 'area', 'delivery_place', 'note', 'lead_color']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  return new;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261224200000', 'gia_thuc_sua_ghi_sai', $hh86_mig$-- Lỗi 1 của Codex soát 7334225..7fe4cc7 (24/12/2026): đơn có chiết khấu, Sửa ghi sai lên rồi sửa về thì tiền khách phải trả bị lệch.
-- Nguyên nhân: phần thêm tính theo đơn giá trừ chiết khấu của dòng gốc, phần bớt lại tính theo giá bình quân của mức giá.
-- CÁCH 1, chủ DUYỆT 24/12/2026 (docs/cong-no-ncc.md, mục cuối):
--   (1) Sửa ghi sai thêm vào mức giá đang có thì tính theo giá thực của mức đó (đã gồm chiết khấu, đổi giá), và giữ nguyên giá thực đó qua các
--       lần thêm bớt. Sửa về số cũ thì tiền về đúng số cũ.
--   (2) Chuyển giữa hai dòng của một đơn (cùng lần gửi, cùng sản phẩm, cùng đơn giá): tiền phần thêm bằng đúng tiền phần bớt.
-- KHÔNG tính lại số đã ghi: goods_change, surcharge_change của mọi điều chỉnh đã có giữ nguyên. Chỉ sửa hàm; không thêm bảng, cột, quyền.
-- Chỉ dùng các hàm có trước phần kho (đến 20261222600000), nên đưa lên riêng được, không cần các file kho và nhà cung cấp.
-- App xem trước (app/js/logic.js: skuReplay, adjustGoods, adjustBatch, effectiveLines) phải giữ cùng công thức.

-- 1. Giá thực của một mức giá: eq, ev là gốc (số lượng, tiền); val là giá trị của mức sau khi thêm d.
--    Giá trị đang có không khớp gốc (dữ liệu cũ) thì lấy chính số đang có làm gốc, không sửa phần đã lệch. Mức chưa có gốc: để trống.
create or replace function private.level_add(q numeric, v bigint, bq numeric, bv bigint, d numeric, out eq numeric, out ev bigint, out val bigint)
language plpgsql immutable set search_path = '' as $$
begin
  if bq > 0 and ((q <= 0 and v = 0) or (q > 0 and v = round(bv::numeric * q / bq)::bigint)) then
    eq := bq; ev := bv;
  elsif q > 0 then
    eq := q; ev := v;
  else
    return;
  end if;
  val := round(ev::numeric * (q + d) / eq)::bigint;
end $$;

-- 2. Phần chuyển từ dòng khác của cùng đơn: cùng lần gửi (cùng giờ ghi, cùng người ghi, như chốt duyệt theo lần gửi), cùng sản phẩm, cùng
--    đơn giá. Duyệt muộn: máy chủ có thể xử lý phần thêm trước phần bớt (thứ tự do cơ sở dữ liệu chọn), nên phần bớt còn chờ thì tính ngay
--    số tiền mà nó sắp được ghi. t: số lượng nhận từ phần bớt; g: đúng số tiền của phần đó (chia theo số lượng, cộng dồn, nên cộng lại không lệch đồng nào).
create or replace function private.fix_pool(p_new public.order_adjustments, out t numeric, out g bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  qm numeric;
  gm bigint;
  qp numeric;
begin
  select coalesce(sum(-x.qty_change) filter (where x.qty_change < 0 and x.order_line_id <> p_new.order_line_id), 0),
         coalesce(sum(case when x.status = 'pending' and p_new.status = 'approved'
                           then -private.bucket_take(x.order_line_id, x.sku, x.unit_price, x.id, -x.qty_change) else -x.goods_change end)
                    filter (where x.qty_change < 0 and x.order_line_id <> p_new.order_line_id), 0),
         coalesce(sum(x.qty_change) filter (where x.qty_change > 0), 0)
    into qm, gm, qp
    from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
   where l.order_id = (select l2.order_id from public.order_lines l2 where l2.id = p_new.order_line_id)
     and x.kind = 'entry_fix' and x.created_at = p_new.created_at and x.created_by is not distinct from p_new.created_by
     and x.sku = p_new.sku and x.unit_price = p_new.unit_price and x.id is distinct from p_new.id
     and (x.status = 'approved' or (x.status = 'pending' and (x.qty_change < 0 or p_new.status is distinct from 'approved')));
  t := least(p_new.qty_change, greatest(qm - qp, 0));
  g := case when t > 0 then round(gm::numeric * (qp + t) / qm)::bigint - round(gm::numeric * qp / qm)::bigint else 0 end;
end $$;

-- 3. Dựng lại các mức giá: chỉ đổi nhánh thêm hàng ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.sku_replay_x(p_line uuid, p_sku text, p_self uuid, p_take numeric, p_price bigint, p_parts_of uuid)
 RETURNS TABLE(kind text, seq integer, price bigint, q numeric, v bigint, bq numeric, bv bigint, t timestamp with time zone, part_q numeric, part_g bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  l    record;
  a    record;
  ps   bigint[] := '{}';
  qs   numeric[] := '{}';
  vs   bigint[] := '{}';
  bqs  numeric[] := '{}';
  bvs  bigint[] := '{}';
  ts   timestamptz[] := '{}';
  pq   numeric[];
  pg   bigint[];
  ord  int[];
  it   int[];
  k    int;
  tk   numeric;
  pt   numeric;
  g    bigint;
  sg   bigint;
  lk   int;
  xp   bigint[] := '{}';
  xq   numeric[] := '{}';
  xg   bigint[] := '{}';
  leq  numeric;
  lev  bigint;
  lval bigint;
begin
  select * into l from public.order_lines where id = p_line;
  if l.id is not null and l.removed_at is null and l.sku = p_sku then
    ps := array[l.unit_price]; qs := array[l.qty_ordered]; vs := array[l.line_amount - private.line_discount(p_line)];
    bqs := qs; bvs := vs; ts := array['-infinity'::timestamptz];
  end if;
  -- Thứ tự tràn (Codex ab63667 mục 1): mức gốc của dòng trước, rồi theo lúc mức CÓ HIỆU LỰC lần đầu (lúc duyệt) trong lần dựng lại, rồi theo giá.
  -- Mức xuất hiện đúng lúc nó có hiệu lực, nên một lần duyệt muộn không đổi thứ tự (và phần lấy) của các lần bớt đã ghi trước đó.
  for a in select x.* from public.order_adjustments x
            where x.order_line_id = p_line and x.sku = p_sku and x.kind <> 'customer_bears' and x.status = 'approved' and x.id is distinct from p_self
            order by coalesce(x.approved_at, x.created_at), x.created_at, x.id loop
    k := array_position(ps, a.unit_price);
    if k is null and (a.kind = 'price_change' or a.qty_change > 0) then
      ps := ps || a.unit_price; qs := qs || 0::numeric; vs := vs || 0::bigint; bqs := bqs || 0::numeric; bvs := bvs || 0::bigint;
      ts := ts || coalesce(a.approved_at, a.created_at);
      k := array_length(ps, 1);
    end if;
    if a.kind = 'price_change' then
      vs[k] := vs[k] + a.goods_change;
      if qs[k] > 0 then bqs[k] := qs[k]; bvs[k] := vs[k]; end if;
    elsif a.qty_change > 0 then
      -- Cách 1 (chủ DUYỆT 24/12/2026): Sửa ghi sai thêm đúng theo giá thực của mức thì GIỮ gốc của giá thực, để bớt lại ra đúng số cũ.
      leq := null;
      if a.kind = 'entry_fix' then select x.eq, x.ev, x.val into leq, lev, lval from private.level_add(qs[k], vs[k], bqs[k], bvs[k], a.qty_change) x; end if;
      qs[k] := qs[k] + a.qty_change; vs[k] := vs[k] + a.goods_change; bqs[k] := qs[k]; bvs[k] := vs[k];
      if leq is not null and lval = vs[k] then bqs[k] := leq; bvs[k] := lev; end if;
    elsif a.qty_change < 0 then
      select array_agg(i order by ts[i], ps[i]) into ord from generate_subscripts(ps, 1) i;
      it := case when k is null then ord else array[k] || array_remove(ord, k) end;
      tk := -a.qty_change; sg := 0; lk := null;
      foreach k in array coalesce(it, '{}') loop
        exit when tk <= 0;
        continue when qs[k] <= 0;
        pt := least(tk, qs[k]);
        g := case when vs[k] <= 0 then 0 when pt >= qs[k] then -vs[k]
                  when bqs[k] > 0 then least(round(bvs[k]::numeric * (qs[k] - pt) / bqs[k])::bigint - vs[k], 0)
                  else least(round(vs[k]::numeric * (qs[k] - pt) / qs[k])::bigint - vs[k], 0) end;
        vs[k] := vs[k] + g; qs[k] := qs[k] - pt; tk := tk - pt; sg := sg + g; lk := k;
        if a.id = p_parts_of then xp := xp || ps[k]; xq := xq || pt; xg := xg || g; end if;
      end loop;
      -- Tiền đã ghi là số thật: phần chênh (nếu có, do làm tròn khác thứ tự) dồn vào mức cuối của lần bớt.
      if lk is not null then vs[lk] := vs[lk] + (a.goods_change - sg); end if;
      -- Các phần của lần bớt p_parts_of, theo thứ tự đã lấy (phần chênh vào phần cuối, như trên): trả về rồi dừng.
      if a.id = p_parts_of then
        if coalesce(array_length(xg, 1), 0) > 0 then xg[array_length(xg, 1)] := xg[array_length(xg, 1)] + (a.goods_change - sg); end if;
        for k in 1 .. coalesce(array_length(xp, 1), 0) loop
          kind := 'part'; seq := k; price := xp[k]; q := null; v := null; bq := null; bv := null; t := null; part_q := xq[k]; part_g := xg[k];
          return next;
        end loop;
        return;
      end if;
    end if;
  end loop;
  pq := array_fill(0::numeric, array[greatest(coalesce(array_length(ps, 1), 0), 1)]);
  pg := array_fill(0::bigint, array[greatest(coalesce(array_length(ps, 1), 0), 1)]);
  if p_take is not null and p_take > 0 and coalesce(array_length(ps, 1), 0) > 0 then
    select array_agg(i order by ts[i], ps[i]) into ord from generate_subscripts(ps, 1) i;
    k := array_position(ps, p_price);
    it := case when k is null then ord else array[k] || array_remove(ord, k) end;
    tk := p_take;
    foreach k in array it loop
      exit when tk <= 0;
      continue when qs[k] <= 0;
      pt := least(tk, qs[k]);
      pq[k] := pt;
      pg[k] := case when vs[k] <= 0 then 0 when pt >= qs[k] then -vs[k]
                    when bqs[k] > 0 then least(round(bvs[k]::numeric * (qs[k] - pt) / bqs[k])::bigint - vs[k], 0)
                    else least(round(vs[k]::numeric * (qs[k] - pt) / qs[k])::bigint - vs[k], 0) end;
      tk := tk - pt;
    end loop;
  end if;
  if p_parts_of is not null then
    return;
  end if;
  for k in 1 .. coalesce(array_length(ps, 1), 0) loop
    kind := 'level'; seq := k; price := ps[k]; q := qs[k]; v := vs[k]; bq := bqs[k]; bv := bvs[k]; t := ts[k]; part_q := pq[k]; part_g := pg[k];
    return next;
  end loop;
end $function$;

-- 4. Tiền của một điều chỉnh: chỉ đổi nhánh thêm của Sửa ghi sai ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.adjust_amounts(p_new order_adjustments, OUT goods bigint, OUT surcharge bigint)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  od    record;
  ln    record;
  ld    bigint;
  net   bigint;
  cum   bigint;
  lv    record;
  ra    record;
  po    record;
  con   numeric;
begin
  select o.id, o.discount_total, o.surcharge_bp, o.goods_total, o.surcharge_total into od
    from public.order_lines l join public.orders o on o.id = l.order_id where l.id = p_new.order_line_id;
  select * into ln from public.order_lines where id = p_new.order_line_id;
  goods := p_new.goods_change;
  if p_new.kind in ('short', 'return', 'wrong_item', 'entry_fix') then
    if p_new.qty_change < 0 then
      goods := coalesce(private.bucket_take(p_new.order_line_id, p_new.sku, p_new.unit_price, p_new.id, -p_new.qty_change),
                        round(p_new.qty_change * p_new.unit_price)::bigint);
      goods := least(goods, 0);
    else
      goods := round(p_new.qty_change * p_new.unit_price)::bigint;
      if p_new.kind = 'entry_fix' then
        -- Cách 1 (chủ DUYỆT 24/12/2026). Phần chuyển từ dòng khác của đơn trong cùng lần gửi: tiền thêm = đúng tiền bớt.
        select * into po from private.fix_pool(p_new);
        con := p_new.qty_change - po.t;
        goods := po.g;
        if con > 0 then
          -- Phần còn lại: theo giá thực của mức giá đang có (đã gồm chiết khấu, đổi giá). Mức chưa từng có: đơn giá trừ chiết khấu của dòng.
          select r.q, r.v, r.bq, r.bv into lv from private.sku_replay(p_new.order_line_id, p_new.sku, p_new.id) r where r.price = p_new.unit_price;
          select * into ra from private.level_add(lv.q, lv.v, lv.bq, lv.bv, con);
          if ra.eq is not null then
            goods := goods + greatest(ra.val - lv.v, 0);
          else
            net := round(con * p_new.unit_price)::bigint;
            ld := case when coalesce(ln.line_amount, 0) > 0 then private.line_discount(p_new.order_line_id) else 0 end;
            goods := goods + net - case when ld > 0 then round(net::numeric * ld / ln.line_amount)::bigint else 0 end;
          end if;
        end if;
      end if;
    end if;
  end if;
  net := od.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                     where l.order_id = od.id and a.status = 'approved' and a.id is distinct from p_new.id), 0);
  -- Thu thêm cộng dồn trên tiền hàng ròng của đơn (mọi đơn): trả một lần hay chia nhiều lần ra cùng số.
  surcharge := private.surcharge_of(net + goods, od.surcharge_bp) - private.surcharge_of(net, od.surcharge_bp);
  if goods < 0 then
    cum := od.surcharge_total + coalesce((select sum(a.surcharge_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                           where l.order_id = od.id and a.status = 'approved' and a.id is distinct from p_new.id), 0);
    if net + goods <= 0 or cum + surcharge < 0 then
      surcharge := -greatest(cum, 0);
    end if;
  end if;
end $function$;

-- 5. Tính lại lúc duyệt: thêm phần thêm của Sửa ghi sai --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.adjust_reprice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  am  record;
  od  record;
  net bigint;
begin
  if new.status <> 'approved' or (tg_op = 'UPDATE' and old.status <> 'pending') then
    return new;
  end if;
  -- Cách 1 (chủ DUYỆT 24/12/2026): phần thêm của Sửa ghi sai cũng tính lại lúc duyệt, như phần bớt.
  if (new.kind in ('short', 'return', 'wrong_item', 'entry_fix') and coalesce(new.qty_change, 0) < 0)
     or (new.kind = 'entry_fix' and new.qty_change > 0)
     or (new.kind = 'price_change' and new.goods_change < 0) then
    select * into am from private.adjust_amounts(new);
    new.goods_change := am.goods;
    new.surcharge_change := am.surcharge;
  elsif tg_op = 'UPDATE' then
    select o.id, o.surcharge_bp, o.goods_total into od from public.order_lines l join public.orders o on o.id = l.order_id where l.id = new.order_line_id;
    net := od.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                       where l.order_id = od.id and a.status = 'approved' and a.id is distinct from new.id), 0);
    new.surcharge_change := private.surcharge_of(net + new.goods_change, od.surcharge_bp) - private.surcharge_of(net, od.surcharge_bp);
  end if;
  return new;
end $function$;

-- 6. Phiếu: chiết khấu và đổi giá còn lại của từng mức, dựng lại cả đơn một lượt theo lịch sử. Phần thêm theo giá thực mang phần đổi giá
--    theo tỷ lệ của mức; phần chuyển mang đúng đổi giá của phần bớt, còn lại là chiết khấu. Mọi trường hợp khác y như trước.
create or replace function private.phieu_replay(p_order uuid) returns table (line_id uuid, sku text, seq integer, disc bigint, pc bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  l    record;
  a    record;
  leq  numeric;
  lev  bigint;
  lval bigint;
  li   uuid[] := '{}';
  sk   text[] := '{}';
  ps   bigint[] := '{}';
  sq   int[] := '{}';
  qs   numeric[] := '{}';
  bqs  numeric[] := '{}';
  vs   bigint[] := '{}';
  bvs  bigint[] := '{}';
  ts   timestamptz[] := '{}';
  ds   bigint[] := '{}';
  bds  bigint[] := '{}';
  bqd  numeric[] := '{}';   -- gốc riêng của chiết khấu: lấy lại sau mỗi lần thêm như trước, để phiếu cũ không đổi một đồng nào
  pcs  bigint[] := '{}';
  bpc  bigint[] := '{}';
  mk   text[] := '{}';      -- các phần bớt, thêm của Sửa ghi sai theo lần gửi: khóa, dòng, số lượng, tiền, đổi giá
  ml   uuid[] := '{}';
  mq   numeric[] := '{}';
  mg   bigint[] := '{}';
  mp   bigint[] := '{}';
  key  text;
  it   int[];
  k    int;
  lk   int;
  tk   numeric;
  pt   numeric;
  g    bigint;
  sg   bigint;
  d0   bigint;
  p0   bigint;
  dp   bigint;
  qm   numeric;
  gm   bigint;
  pm   bigint;
  qp   numeric;
  t    numeric;
  con  numeric;
begin
  for l in select x.* from public.order_lines x where x.order_id = p_order and x.removed_at is null loop
    li := li || l.id; sk := sk || l.sku; ps := ps || l.unit_price; sq := sq || 1; qs := qs || l.qty_ordered; bqs := bqs || l.qty_ordered; bqd := bqd || l.qty_ordered;
    d0 := private.line_discount(l.id);
    vs := vs || (l.line_amount - d0); bvs := bvs || (l.line_amount - d0); ts := ts || '-infinity'::timestamptz;
    ds := ds || d0; bds := bds || d0; pcs := pcs || 0::bigint; bpc := bpc || 0::bigint;
  end loop;
  for a in select x.* from public.order_adjustments x join public.order_lines ol on ol.id = x.order_line_id
            where ol.order_id = p_order and x.kind <> 'customer_bears' and x.status = 'approved'
            -- Phần thêm được máy chủ duyệt trước phần bớt của cùng lần chuyển: dựng phần bớt trước (hai dòng khác nhau, tiền không đổi).
            order by least(coalesce(x.approved_at, x.created_at), (
                       select min(y.approved_at) from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id
                        where x.kind = 'entry_fix' and x.qty_change < 0 and yl.order_id = p_order and y.order_line_id <> x.order_line_id
                          and y.kind = 'entry_fix' and y.qty_change > 0 and y.status = 'approved' and y.created_at = x.created_at
                          and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price)),
                     (x.kind = 'entry_fix' and x.qty_change < 0) desc, x.created_at, x.id loop
    select i into k from generate_subscripts(ps, 1) i where li[i] = a.order_line_id and sk[i] = a.sku and ps[i] = a.unit_price;
    if k is null and (a.kind = 'price_change' or a.qty_change > 0) then
      li := li || a.order_line_id; sk := sk || a.sku; ps := ps || a.unit_price;
      sq := sq || (select count(*)::int + 1 from generate_subscripts(sq, 1) i where li[i] = a.order_line_id and sk[i] = a.sku);
      qs := qs || 0::numeric; bqs := bqs || 0::numeric; bqd := bqd || 0::numeric; vs := vs || 0::bigint; bvs := bvs || 0::bigint; ts := ts || coalesce(a.approved_at, a.created_at);
      ds := ds || 0::bigint; bds := bds || 0::bigint; pcs := pcs || 0::bigint; bpc := bpc || 0::bigint;
      k := array_length(ps, 1);
    end if;
    key := a.created_at::text || '|' || coalesce(a.created_by::text, '') || '|' || a.unit_price || '|' || a.sku;
    if a.kind = 'price_change' then
      vs[k] := vs[k] + a.goods_change; pcs[k] := pcs[k] + a.goods_change;
      if qs[k] > 0 then bqs[k] := qs[k]; bvs[k] := vs[k]; bqd[k] := qs[k]; bds[k] := ds[k]; bpc[k] := pcs[k]; end if;
    elsif a.qty_change > 0 then
      leq := null; t := 0; dp := 0; con := a.qty_change;
      if a.kind = 'entry_fix' then
        select coalesce(sum(mq[i]) filter (where mq[i] < 0 and ml[i] <> a.order_line_id), 0) * -1, coalesce(sum(mg[i]) filter (where mq[i] < 0 and ml[i] <> a.order_line_id), 0),
               coalesce(sum(mp[i]) filter (where mq[i] < 0 and ml[i] <> a.order_line_id), 0),
               coalesce(sum(mq[i]) filter (where mq[i] > 0), 0)
          into qm, gm, pm, qp from generate_subscripts(mk, 1) i where mk[i] = key;
        t := least(con, greatest(qm - qp, 0));
        select x.eq, x.ev, x.val into leq, lev, lval from private.level_add(qs[k], vs[k], bqs[k], bvs[k], con) x;
      end if;
      if leq is not null and lval = vs[k] + a.goods_change then
        -- Theo giá thực: giữ gốc của tiền; phần đổi giá đi theo tỷ lệ của mức.
        if leq is distinct from bqs[k] or lev is distinct from bvs[k] then bqs[k] := leq; bvs[k] := lev; bpc[k] := pcs[k]; end if;
        dp := round(bpc[k]::numeric * (qs[k] + con) / bqs[k])::bigint - pcs[k];
        vs[k] := lval;
      else
        if t > 0 then
          -- Phần chuyển (tiền phải đúng như adjust_amounts tính; khác thì là dòng ghi theo cách cũ, dựng như cũ): mang đúng phần đổi giá của phần bớt.
          con := con - t; dp := round(pm::numeric * (qp + t) / qm)::bigint - round(pm::numeric * qp / qm)::bigint;
          g := a.goods_change - (round(gm::numeric * (qp + t) / qm)::bigint - round(gm::numeric * qp / qm)::bigint);
          if con > 0 and leq is not null then
            select x.eq, x.ev, x.val into leq, lev, lval from private.level_add(qs[k], vs[k], bqs[k], bvs[k], con) x;
            if g = greatest(lval - vs[k], 0) then
              if leq is distinct from bqs[k] or lev is distinct from bvs[k] then bqs[k] := leq; bpc[k] := pcs[k]; end if;
              dp := dp + round(bpc[k]::numeric * (qs[k] + con) / bqs[k])::bigint - pcs[k];
            else
              dp := 0;
            end if;
          elsif con <= 0 and g <> 0 then
            dp := 0;
          end if;
        end if;
        vs[k] := vs[k] + a.goods_change; bqs[k] := qs[k] + a.qty_change; bvs[k] := vs[k]; bpc[k] := pcs[k] + dp;
      end if;
      qs[k] := qs[k] + a.qty_change; pcs[k] := pcs[k] + dp;
      -- Chiết khấu của phần thêm = tiền theo đơn giá + phần đổi giá mang theo − tiền đã ghi.
      ds[k] := ds[k] + greatest(round(a.qty_change * a.unit_price)::bigint + dp - a.goods_change, 0); bqd[k] := qs[k]; bds[k] := ds[k];
      if a.kind = 'entry_fix' then mk := mk || key; ml := ml || a.order_line_id; mq := mq || a.qty_change; mg := mg || 0::bigint; mp := mp || 0::bigint; end if;
    elsif a.qty_change < 0 then
      select array_agg(i order by (i is distinct from k), ts[i], ps[i]) into it from generate_subscripts(ps, 1) i where li[i] = a.order_line_id and sk[i] = a.sku;
      tk := -a.qty_change; sg := 0; lk := null; dp := 0;
      foreach k in array coalesce(it, '{}') loop
        exit when tk <= 0;
        continue when qs[k] <= 0;
        pt := least(tk, qs[k]); p0 := pcs[k];
        g := case when vs[k] <= 0 then 0 when pt >= qs[k] then -vs[k]
                  when bqs[k] > 0 then least(round(bvs[k]::numeric * (qs[k] - pt) / bqs[k])::bigint - vs[k], 0)
                  else least(round(vs[k]::numeric * (qs[k] - pt) / qs[k])::bigint - vs[k], 0) end;
        ds[k] := case when pt >= qs[k] then 0 when bqd[k] > 0 then round(bds[k]::numeric * (qs[k] - pt) / bqd[k])::bigint
                      else round(ds[k]::numeric * (qs[k] - pt) / qs[k])::bigint end;
        pcs[k] := case when pt >= qs[k] then 0 when bqs[k] > 0 then round(bpc[k]::numeric * (qs[k] - pt) / bqs[k])::bigint
                       else round(pcs[k]::numeric * (qs[k] - pt) / qs[k])::bigint end;
        vs[k] := vs[k] + g; qs[k] := qs[k] - pt; tk := tk - pt; sg := sg + g; lk := k; dp := dp + p0 - pcs[k];
      end loop;
      if lk is not null then vs[lk] := vs[lk] + (a.goods_change - sg); end if;
      if a.kind = 'entry_fix' then mk := mk || key; ml := ml || a.order_line_id; mq := mq || a.qty_change; mg := mg || -a.goods_change; mp := mp || dp; end if;
    end if;
  end loop;
  for k in 1 .. coalesce(array_length(ps, 1), 0) loop
    line_id := li[k]; sku := sk[k]; seq := sq[k]; disc := ds[k]; pc := pcs[k];
    return next;
  end loop;
end $$;

create or replace function private.phieu_disc_replay(p_line uuid, p_sku text) returns table (seq integer, disc bigint)
language sql stable security definer set search_path = '' as $$
  select r.seq, r.disc from private.phieu_replay((select l.order_id from public.order_lines l where l.id = p_line)) r
   where r.line_id = p_line and r.sku = p_sku order by r.seq $$;
create or replace function private.phieu_pc_replay(p_line uuid, p_sku text) returns table (seq integer, pc bigint)
language sql stable security definer set search_path = '' as $$
  select r.seq, r.pc from private.phieu_replay((select l.order_id from public.order_lines l where l.id = p_line)) r
   where r.line_id = p_line and r.sku = p_sku order by r.seq $$;

-- 7. Phiếu: chỉ đổi chỗ lấy chiết khấu và đổi giá còn lại (gọi phieu_replay một lần); mọi phần khác y như trước --------------------------
CREATE OR REPLACE FUNCTION public.hh86_phieu(p_order uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r json;
begin
  if p_order is null or auth.uid() is null or not private.can_see_order(p_order) then
    raise exception 'HH86_NOT_ALLOWED';
  end if;
  with o as (
    select od.* from public.orders od where od.id = p_order
  ), rb as (
    select b.* from public.receivable_balances b
     where b.order_id = p_order and b.source_kind = 'order' and b.voided_at is null
     order by b.arisen_on desc, b.id desc limit 1
  ), lv as (
    select l.id as line_id, l.created_at as line_at, s.sku, (s.sku = l.sku) as own, x.n, x.price, x.q, x.v, x.bq, x.bv, l.qty_ordered as qo,
           case when s.sku = l.sku then l.unit else p.base_unit end as unit, p.name, p.slip_name
      from public.order_lines l
      cross join lateral (select l.sku
                          union
                          select a.sku from public.order_adjustments a
                           where a.order_line_id = l.id and a.status = 'approved' and a.kind <> 'customer_bears') s(sku)
      cross join lateral private.sku_replay(l.id, s.sku, null) with ordinality x(price, q, v, bq, bv, t, part_q, part_g, n)
      left join public.products p on p.sku = s.sku
     where l.order_id = p_order and l.removed_at is null and (x.q <> 0 or x.v <> 0)
  ), bears as (
    select coalesce(sum(a.goods_change), 0)::bigint as goods
      from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
     where l.order_id = p_order and a.kind = 'customer_bears' and a.status = 'approved'
  ), adj as (
    select coalesce(sum(a.goods_change), 0)::bigint as goods, coalesce(sum(a.surcharge_change), 0)::bigint as surcharge
      from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
     where l.order_id = p_order and a.status = 'approved'
  ), pr as materialized (
    -- Dựng lại cả đơn một lượt (24/12/2026), thay cho hai hàm gọi theo từng dòng.
    select * from private.phieu_replay(p_order)
  ), lp as (
    select lv.*, round(lv.q * lv.price)::bigint as gross,
           coalesce((select r.pc from pr r where r.line_id = lv.line_id and r.sku = lv.sku and r.seq = lv.n), 0)::bigint as pc_left
      from lv
  ), ld as (
    -- Chiết khấu còn lại của từng mức, dựng lại theo lịch sử như adjust_amounts (private.phieu_replay), kể cả hàng ghi thêm
    -- bằng Sửa ghi sai (mang chiết khấu theo tỷ lệ của dòng) và chiết khấu 100%.
    select lp.*, coalesce((select r.disc from pr r where r.line_id = lp.line_id and r.sku = lp.sku and r.seq = lp.n), 0)::bigint as disc
      from lp
  ), pc as (
    -- Đổi giá = đúng phần đổi giá còn lại dựng từ lịch sử (không suy ra từ chênh lệch); phần lệch còn lại là làm tròn.
    select coalesce(sum(ld.pc_left), 0)::bigint as goods, coalesce(sum(ld.disc), 0)::bigint as disc,
           coalesce(sum(ld.v - ld.gross - ld.pc_left + ld.disc), 0)::bigint as rnd from ld
  ), f as (
    select o.id, o.order_no, o.status, o.delivered_at, o.delivery_on, o.surcharge_bp, o.discount_total,
           (rb.id is not null) as has_rec,
           coalesce(rb.goods_due, o.goods_total + adj.goods)::bigint as goods,
           coalesce(rb.surcharge_due, o.surcharge_total + adj.surcharge)::bigint as surcharge,
           coalesce(rb.goods_paid + rb.surcharge_paid, 0)::bigint as paid,
           coalesce(rb.total_outstanding, 0)::bigint as outstanding,
           rb.due_on,
           ((select coalesce(sum(lv.v), 0) from lv) + bears.goods)::bigint as lines_goods,
           bears.goods as bears_goods,
           pc.goods as price_change,
           pc.disc as discount_applied,
           pc.rnd as rounding
      from o cross join adj cross join bears cross join pc left join rb on true
  )
  select json_build_object(
    'order_id', f.id, 'order_no', f.order_no, 'status', f.status, 'delivered_at', f.delivered_at, 'delivery_on', f.delivery_on,
    'surcharge_bp', f.surcharge_bp, 'discount', f.discount_total,
    'lines', (select coalesce(json_agg(json_build_object(
                'line_id', lv.line_id, 'sku', lv.sku, 'name', lv.name, 'slip_name', lv.slip_name, 'unit', lv.unit,
                'qty', lv.q, 'price', lv.price, 'gross', round(lv.q * lv.price)::bigint, 'amount', lv.v)
                order by lv.line_at, lv.line_id, lv.own desc, lv.sku, lv.n), '[]'::json) from lv),
    'bears_goods', f.bears_goods,
    'price_change', f.price_change, 'discount_applied', f.discount_applied, 'rounding', f.rounding,
    'adjusted', exists (select 1 from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                         where l.order_id = p_order and a.status = 'approved'),
    'goods', f.goods, 'surcharge', f.surcharge, 'total', f.goods + f.surcharge,
    'paid', f.paid, 'outstanding', f.outstanding, 'due_on', f.due_on,
    'has_receivable', f.has_rec,
    'lines_match', f.lines_goods = f.goods,
    'qr', f.status = 'delivered' and f.has_rec and f.outstanding > 0 and f.lines_goods = f.goods,
    'qr_amount', case when f.status = 'delivered' and f.has_rec and f.outstanding > 0 and f.lines_goods = f.goods then f.outstanding end)
    into r
    from f;
  if r is null then
    raise exception 'HH86_NOT_ALLOWED';
  end if;
  return r;
end $function$;

revoke all on function private.level_add(numeric, bigint, numeric, bigint, numeric) from public, anon, authenticated;
revoke all on function private.fix_pool(public.order_adjustments) from public, anon, authenticated;
revoke all on function private.phieu_replay(uuid) from public, anon, authenticated;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261224300000', 'kho_xem', $hh86_mig$-- Kho thành phẩm, bước 3 (chủ DUYỆT 22/12/2026, docs/kho-thanh-pham.md mục 4): hai hàm CHỈ ĐỌC cho màn Kho.
-- Không thêm bảng, cột, không đổi hàm nào đang có. Chủ và kế toán xem hết; bán hàng chỉ xem số tồn qua hh86_kho_ton() như cũ.
--
--   hh86_kho_xem()              ba số tồn của từng sản phẩm, đơn cần bấm giao trước khi đếm, hàng đang vay, danh sách "Cần xem lại kho", NCC để chọn.
--   hh86_kho_mo(sku, số dòng)   một sản phẩm: các lô và biến động, kèm tồn sau mỗi lần ghi.
--
-- Mọi số trong một câu trả lời cùng một lần đọc, nên ba số luôn khớp nhau: còn bán được = tồn trong kho − khách đã đặt, chưa giao.
-- "Khách đã đặt, chưa giao" chỉ đếm đơn đã xác nhận (đúng các đơn ở mục Cần giao), không tính đơn nháp lưu dở. Đơn giao thẳng từ xưởng sang Đã giao ngay
-- trong cùng lần ghi nên không bao giờ nằm trong số này.

create or replace function public.hh86_kho_xem() returns json
language plpgsql stable security definer set search_path = '' as $$
declare td date := private.vn_today();
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return json_build_object(
    'hom_nay', td,
    'san_pham', (
      select coalesce(json_agg(json_build_object('sku', p.sku, 'name', p.name, 'unit', p.base_unit, 'started_on', s.started_on, 'ton', t.ton, 'dat', d.dat, 'con_ban', t.ton - d.dat,
               'gia', g.unit_cost, 'ncc', n.supplier_id, 'dem_ngay', c.moved_on) order by p.name, p.sku), '[]'::json)
        from public.stock_products s join public.products p on p.sku = s.sku
        cross join lateral (select private.stock_balance(s.sku) as ton) t
        cross join lateral (select coalesce(sum(l.qty_ordered), 0) as dat from public.order_lines l join public.orders o on o.id = l.order_id
                             where l.sku = s.sku and l.removed_at is null and o.status = 'confirmed') d
        -- Điền sẵn khi nhập lô: giá của lô gần nhất có giá; NCC của lần nhập gần nhất (lần đó không chọn NCC thì để trống).
        left join lateral (select x.unit_cost from public.stock_lots l cross join lateral (select k.unit_cost from public.stock_lot_costs k where k.lot_id = l.id order by k.id desc limit 1) x
                            where l.sku = s.sku and l.source in ('opening', 'purchase', 'direct') order by l.received_on desc, l.seq desc limit 1) g on true
        left join lateral (select l.supplier_id from public.stock_lots l where l.sku = s.sku and l.source = 'purchase' order by l.seq desc limit 1) n on true
        left join lateral (select m.moved_on from public.stock_moves m where m.sku = s.sku and m.counted_qty is not null order by m.id desc limit 1) c on true),
    'chua_bat', (
      select coalesce(json_agg(json_build_object('sku', p.sku, 'name', p.name, 'unit', p.base_unit) order by p.name, p.sku), '[]'::json)
        from public.products p where p.is_active and not exists (select 1 from public.stock_products s where s.sku = p.sku)),
    -- Đơn đến ngày giao mà chưa bấm Đã giao (đơn chưa ghi ngày giao cũng kể ra): nhắc trước mọi lần đếm.
    'don_cho', (
      select coalesce(json_agg(json_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', c.name, 'delivery_on', o.delivery_on, 'hang', h.hang) order by o.delivery_on nulls last, o.order_no), '[]'::json)
        from public.orders o join public.customers c on c.id = o.customer_id
        cross join lateral (select json_agg(json_build_object('sku', x.sku, 'name', x.name, 'unit', x.base_unit, 'qty', x.q) order by x.name, x.sku) as hang
                              from (select l.sku, p.name, p.base_unit, sum(l.qty_ordered) as q from public.order_lines l join public.products p on p.sku = l.sku
                                     where l.order_id = o.id and l.removed_at is null group by 1, 2, 3) x) h
       where o.status = 'confirmed' and (o.delivery_on is null or o.delivery_on <= td) and h.hang is not null),
    'vay', (
      select coalesce(json_agg(json_build_object('lot_id', l.id, 'sku', l.sku, 'party', l.party, 'received_on', l.received_on, 'con_no', b.con) order by l.received_on, l.seq), '[]'::json)
        from public.stock_lots l cross join lateral (select private.stock_borrow_left(l.id) as con) b where l.source = 'borrow' and b.con > 0),
    'can_xem', (
      select coalesce(json_agg(json_build_object('key', v.key, 'kind', v.kind, 'state', v.state, 'order_id', v.order_id, 'order_no', o.order_no, 'customer', c.name, 'sku', v.sku, 'qty', v.qty,
               'count_id', v.count_id, 'counted_on', v.counted_on, 'since', v.since) order by v.since, o.order_no, v.sku collate "C", v.key), '[]'::json)
        from private.stock_review_list() v join public.orders o on o.id = v.order_id join public.customers c on c.id = o.customer_id),
    'ncc', (select coalesce(json_agg(json_build_object('id', x.id, 'name', x.name, 'is_active', x.is_active) order by lower(x.name), x.id), '[]'::json) from public.suppliers x));
end $$;
comment on function public.hh86_kho_xem() is 'Màn Kho (chỉ đọc; chủ, kế toán): ba số tồn, đơn cần bấm giao trước khi đếm, hàng vay, cần xem lại kho.';

create or replace function public.hh86_kho_mo(p_sku text, p_limit integer default 50) returns json
language plpgsql stable security definer set search_path = '' as $$
declare n integer := least(greatest(coalesce(p_limit, 50), 1), 1000); lots json; ops json; tong integer;
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stock_products s where s.sku = p_sku) then
    raise exception 'HH86_STOCK_OFF';
  end if;
  -- Lô: lô cũ trước, đúng thứ tự xuất. Lô đã hết vẫn trả về (còn trả xưởng, sửa giá được).
  select coalesce(json_agg(json_build_object('id', l.id, 'source', l.source, 'received_on', l.received_on, 'expires_on', l.expires_on, 'party', l.party, 'note', l.note,
           'supplier_id', l.supplier_id, 'supplier', s.name, 'cost', c.unit_cost, 'con', b.con, 'nhan', b.nhan, 'order_no', o.order_no,
           'tra_duoc', case when l.source in ('opening', 'purchase', 'direct', 'order_return') then greatest(private.stock_lot_returnable(l.id), 0) else 0 end) order by l.received_on, l.seq), '[]'::json)
    into lots
    from public.stock_lots l left join public.suppliers s on s.id = l.supplier_id
    left join public.order_lines ol on ol.id = l.order_line_id left join public.orders o on o.id = ol.order_id
    left join lateral (select x.unit_cost from public.stock_lot_costs x where x.lot_id = l.id order by x.id desc limit 1) c on true
    cross join lateral (select coalesce(sum(m.qty), 0) as con, coalesce(sum(m.qty) filter (where m.kind in ('opening', 'purchase', 'borrow_in', 'transfer_in', 'direct_in', 'direct_fix')), 0) as nhan
                          from public.stock_moves m where m.lot_id = l.id) b
   where l.sku = p_sku;
  -- Biến động: mỗi lần ghi một dòng (một lần ghi có thể lấy từ nhiều lô). Dòng gán lô (tổng bằng 0) không kể riêng.
  with g as (
    select m.op_id, min(m.id) as dau, max(m.id) as cuoi, sum(m.qty) as qty, min(m.moved_on) as moved_on, min(m.created_at) as created_at,
           (array_agg(m.kind order by m.id) filter (where m.kind <> 'assign'))[1] as kind, (array_agg(m.for_op order by m.id) filter (where m.kind <> 'assign'))[1] as for_op,
           (array_agg(m.reason order by m.id) filter (where m.kind <> 'assign'))[1] as reason, max(m.counted_qty) as counted, max(m.book_qty) as book,
           (array_agg(m.order_line_id order by m.id) filter (where m.order_line_id is not null))[1] as line_id, (array_agg(m.source_id order by m.id) filter (where m.source_id is not null))[1] as source_id,
           (array_agg(m.created_by order by m.id))[1] as created_by
      from public.stock_moves m where m.sku = p_sku group by m.op_id having bool_or(m.kind <> 'assign')),
  s as (select g.*, sum(g.qty) over (order by g.dau) as sau, count(*) over () as tong from g),
  p as (select s.*, coalesce(k.nhom in ('nhap', 'vay', 'khac', 'tra_xuong', 'chuyen') and s.kind <> 'direct_fix', false) as tay
          from s left join private.stock_kinds() k on k.kind = s.kind order by s.dau desc limit n),
  -- da_bo: lần ghi này đã có lần bỏ. bo_duoc: còn được bỏ, cùng một hàm điều kiện với hh86_kho_bo (máy chủ vẫn kiểm lại sau khi khóa lúc bỏ).
  q as (select p.*, p.tay and p.for_op is null and exists (select 1 from public.stock_moves v where v.for_op = p.op_id and v.kind not in ('assign', 'direct_fix')) as da_bo from p)
  select coalesce(json_agg(json_build_object('op', q.op_id, 'kind', q.kind, 'qty', q.qty, 'sau', q.sau, 'moved_on', q.moved_on, 'created_at', q.created_at, 'created_by', q.created_by,
           'reason', q.reason, 'counted', q.counted, 'book', q.book, 'la_bo', q.tay and q.for_op is not null, 'da_bo', q.da_bo, 'bu', q.kind = 'count' and q.counted is null,
           'hang_ve', q.kind = 'count' and q.counted is null and q.for_op is not null,
           'order_no', coalesce((select o.order_no from public.order_lines l join public.orders o on o.id = l.order_id where l.id = q.line_id),
                                (select o.order_no from public.stock_lots d join public.order_lines l on l.id = d.order_line_id join public.orders o on o.id = l.order_id
                                  where q.kind in ('direct_in', 'direct_fix') and d.id = (select x.lot_id from public.stock_moves x where x.op_id = q.op_id and x.sku = p_sku and x.lot_id is not null order by x.id limit 1))),
           'doi_voi', case when q.kind in ('transfer_out', 'transfer_in') then (select pr.name from public.stock_moves x join public.products pr on pr.sku = x.sku where x.op_id = q.op_id and x.sku <> p_sku limit 1)
                           when q.kind in ('borrow_return', 'borrow_buy') then (select d.party from public.stock_moves x join public.stock_lots d on d.id = x.borrow_lot_id where x.op_id = q.op_id limit 1)
                           else (select coalesce(su.name, d.party) from public.stock_moves x left join public.stock_lots d on d.id = x.lot_id left join public.suppliers su on su.id = coalesce(x.supplier_id, d.supplier_id)
                                  where q.kind in ('purchase', 'borrow_in', 'supplier_return', 'direct_in') and x.op_id = q.op_id and x.sku = p_sku order by x.id limit 1) end,
           'bo_duoc', case when q.tay and q.for_op is null and not q.da_bo then private.stock_void_block(q.op_id) is null else false end) order by q.dau desc), '[]'::json), coalesce(max(q.tong), 0)
    into ops, tong from q;
  return json_build_object('sku', p_sku, 'ton', private.stock_balance(p_sku), 'lo', lots, 'bien_dong', ops, 'tong', tong);
end $$;
comment on function public.hh86_kho_mo(text, integer) is 'Màn Kho (chỉ đọc; chủ, kế toán): các lô và biến động của một sản phẩm, mới nhất trước.';

revoke all on function public.hh86_kho_xem(), public.hh86_kho_mo(text, integer) from public, anon, authenticated;
grant execute on function public.hh86_kho_xem(), public.hh86_kho_mo(text, integer) to authenticated;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261224400000', 'kho_con_ban', $hh86_mig$-- Kho thành phẩm (chủ DUYỆT 24/12/2026): bán hàng xem thêm "Khách đã đặt" và "Còn bán được".
-- Một hàm CHỈ ĐỌC, không thêm bảng, cột, không đổi hàm nào đang có. Cách đếm giống hh86_kho_xem(): chỉ đơn đã xác nhận, chưa giao; ba số cùng một lần đọc.
-- Chỉ trả mã sản phẩm và ba con số: không có giá vốn, lô, nhà cung cấp, đơn hay khách. hh86_kho_xem, hh86_kho_mo, hh86_kho_don vẫn chặn bán hàng như cũ.

create or replace function public.hh86_kho_con_ban() returns table (sku text, ton numeric, dat numeric, con_ban numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant', 'sales') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return query
    select s.sku, t.ton, d.dat, t.ton - d.dat
      from public.stock_products s
      cross join lateral (select private.stock_balance(s.sku) as ton) t
      cross join lateral (select coalesce(sum(l.qty_ordered), 0) as dat from public.order_lines l join public.orders o on o.id = l.order_id
                           where l.sku = s.sku and l.removed_at is null and o.status = 'confirmed') d
     order by s.sku;
end $$;
comment on function public.hh86_kho_con_ban() is 'Màn Kho cho bán hàng (chỉ đọc): trong kho, khách đã đặt, còn bán được của từng sản phẩm. Không có giá vốn, lô, nhà cung cấp, khách.';

revoke all on function public.hh86_kho_con_ban() from public, anon, authenticated;
grant execute on function public.hh86_kho_con_ban() to authenticated;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261225100000', 'cham_khach_bo_loc', $hh86_mig$-- Chăm khách, phần 1: BỘ LỌC LỜI KHÁCH (24/12/2026, chủ duyệt viết trên nhánh; docs/cua-duet.md mục 8.2). Chưa chạy lên đâu.
-- Lời khách là chữ tự do, có thể lẫn số điện thoại, số tiền, tên, địa chỉ. Hàm private.cs_loc(chữ) trả về:
--   loc  = bản đã che: "[số điện thoại]", "[dãy số]", "[số tiền]", "[email]", "[liên kết]", "[khách]", "[địa chỉ]"
--   nghi = các lý do còn đáng nghi (rỗng = không thấy gì). Còn nghi thì phải có người xem.
-- KHÔNG bộ lọc nào bắt hết: tên một người chưa có trong app, viết thường, giữa câu, vẫn có thể lọt.
-- Chỉ đọc bảng khách để biết tên cần che. Không đổi bảng nào, không ai gọi thẳng được (không cấp quyền cho vai trò nào).
--
-- Cách làm: giữ hai chuỗi dài bằng nhau, s (chữ gốc) và f (chữ thường, bỏ dấu, từng chữ một), tìm trên f rồi che đúng chỗ đó ở cả hai.
-- Trong lúc làm, chỗ đã che là MỘT ký tự riêng (vùng U+E000), cuối cùng mới đổi thành chữ "[...]" để các luật sau không đụng vào.

-- Chữ hoa thành chữ thường, 1 chữ ra 1 chữ, không phụ thuộc ngôn ngữ cài trên máy chủ.
create function private.cs_thuong(p text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select translate(p, 'ABCDEFGHIJKLMNOPQRSTUVWXYZÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐÄÅĀĄĆČÇĒĖĘËÎÏĪŁŃÑÖØŌßŚŠÜÛŪŸŽŹŻ',
                      'abcdefghijklmnopqrstuvwxyzàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđäåāąćčçēėęëîïīłńñöøōßśšüûūÿžźż')
$$;
-- Chữ thường, bỏ dấu, 1 chữ ra 1 chữ.
create function private.cs_bo_dau(p text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select translate(private.cs_thuong(p), 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđäåāąćčçēėęëîïīłńñöøōßśšüûūÿžźż₫',
                                         'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydaaaaccceeeeiiilnnooosssuuuyzzzd')
$$;

-- Che mọi chỗ khớp mẫu (nhóm con p_nhom; 0 = cả chỗ khớp) bằng một ký tự p_ky.
create function private.cs_che(inout s text, inout f text, p_mau text, p_ky text, p_nhom integer default 0)
language plpgsql immutable set search_path = '' as $$
declare a integer; b integer; tu integer := 1;
begin
  loop
    a := regexp_instr(f, p_mau, tu, 1, 0, '', p_nhom);
    exit when a = 0;
    b := regexp_instr(f, p_mau, tu, 1, 1, '', p_nhom);
    if b <= a then tu := a + 1; exit when tu > length(f); continue; end if;
    s := overlay(s placing p_ky from a for b - a);
    f := overlay(f placing p_ky from a for b - a);
    tu := a + 1;
    exit when tu > length(f);
  end loop;
end $$;
-- Giữ nguyên một chỗ (ngày tháng, số lượng): đổi chữ số thành ký tự riêng để luật tiền, luật dãy số không đụng vào; cuối cùng đổi lại.
create function private.cs_giu(inout s text, inout f text, p_mau text, p_nhom integer default 0)
language plpgsql immutable set search_path = '' as $$
declare a integer; b integer; tu integer := 1; x text;
  so constant text := '0123456789/';
  thay constant text := U&'\E010\E011\E012\E013\E014\E015\E016\E017\E018\E019\E01A';
begin
  loop
    a := regexp_instr(f, p_mau, tu, 1, 0, '', p_nhom);
    exit when a = 0;
    b := regexp_instr(f, p_mau, tu, 1, 1, '', p_nhom);
    if b <= a then tu := a + 1; exit when tu > length(f); continue; end if;
    x := translate(substr(s, a, b - a), so, thay);
    s := overlay(s placing x from a for b - a);
    f := overlay(f placing translate(substr(f, a, b - a), so, thay) from a for b - a);
    tu := b;
    exit when tu > length(f);
  end loop;
end $$;

-- Một chữ của tên khách (p_ten, đã bỏ dấu) đứng trong câu: che, chỉ nghi, hay để yên.
--   p_mot  = tên riêng chỉ có đúng chữ này ("Chị Lan"); ngược lại là một phần của họ tên ("Nguyễn Thị Hương").
--   p_dau  = tên trong app, chữ thường, còn dấu. Nhờ đó "vắng" không bị nhầm với "Vàng", "đi" không bị nhầm với "dì".
create function private.cs_che_ten(inout s text, inout f text, inout nghi text[], p_ten text, p_dau text, p_mot boolean, p_ky text)
language plpgsql immutable set search_path = '' as $$
declare i integer; k integer := 1; n integer := length(p_ten); goc text; thuong text; truoc text; sau text; xung boolean; hoa boolean; cung boolean; dau_cau boolean; che boolean;
  so constant boolean := p_ten = any (array['mot','hai','ba','bon','tu','nam','sau','bay','tam','chin','muoi','ut','ca']);
  hay_gap constant boolean := so or p_ten = any (array['mai','an','hoa','thu','dong','xuan','ha','binh','thanh','tam','long','tien','hang','vang','trang','xanh','do','den','moi','cu','sang','nga','my','loan']);
begin
  if n < 2 or p_ten = any (array['anh','chi','em','co','chu','bac','ong','me','bo','khach','quan','nha','ban','con']) then return; end if;
  loop
    i := regexp_instr(f, '(?<![a-z0-9])' || p_ten || '(?![a-z0-9])', k);
    exit when i = 0;
    goc := substr(s, i, n); thuong := private.cs_thuong(goc);
    truoc := private.cs_thuong(substr(s, greatest(1, i - 12), least(12, i - 1))); sau := substr(f, i + n, 12);
    xung := truoc ~ '(^|[^[:alpha:]])(?:chị|anh|cô|chú|bác|ông|bà|ba|em|thím|dì|di|cậu|cau|mợ|bé|be|chi|co|chu|bac|ong|thim|c|a|e)[ .]+$' and truoc !~ '(?:đi|có|chủ|cơ|bể) +$';
    hoa := left(goc, 1) <> left(thuong, 1);
    dau_cau := truoc = '' or truoc ~ '(?:[.!?:]|\n)\s*$';
    cung := p_dau ~ ('(^|[^[:alpha:]])' || thuong || '($|[^[:alpha:]])');
    che := false;
    if so and sau ~ '^\s*(?:[0-9]|kg|ky|ki|can|g|gam|goi|hop|con|thung|tui|khay|suat|phan|nguoi|khach|lan|tuan|ngay|thang|loai|bua|mam|muoi|tram|chuc)' then null;   -- "ba ký" là số lượng
    elsif xung and not (hay_gap and not hoa and truoc ~ '(?:em|e|a|c|di|be|cau) +$') and (cung or thuong = p_ten or hoa) then che := true;
    elsif hay_gap then
      if hoa and not dau_cau then che := true;
      elsif (hoa or cung or thuong = p_ten) and not so then nghi := nghi || 'ten'::text; end if;
    elsif hoa or (p_mot and (cung or thuong = p_ten)) then che := true;
    elsif cung or thuong = p_ten or p_dau ~ ('(^|[^[:alpha:]])' || p_ten || '($|[^[:alpha:]])') then nghi := nghi || 'ten'::text;
    end if;
    if che then
      s := overlay(s placing p_ky from i for n); f := overlay(f placing p_ky from i for n); k := i + 1;
    else k := i + n; end if;
    exit when k > length(f);
  end loop;
end $$;

create function private.cs_loc(p_chu text, out loc text, out nghi text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  s text; f text; a text; g text; r record; w text[]; c text[]; m text; i integer; k integer; tu_goc text; tu_f text; truoc text;
  -- ký tự riêng cho từng loại
  k_dt constant text := U&'\E001'; k_so constant text := U&'\E002'; k_tien constant text := U&'\E003'; k_mail constant text := U&'\E004';
  k_link constant text := U&'\E005'; k_khach constant text := U&'\E006'; k_dc constant text := U&'\E007';
  -- mẫu dùng lại
  dv constant text := '(?:kg|kgs|ky|ki|kilo|can|g|gr|gam|gram|lang|goi|hop|con|thung|bich|bi|tui|khay|phan|nguoi|ng|khach|ban|mam|suat|xuat|dia|to|ngay|hom|thang|tuan|nam|gio|h|p|phut|cai|chai|lon|lit|l|ml|mieng|trai|qua|bo|cap|lan|loai|mon|mau|cho|chiec|cay|xau|xien|set|combo|xe|don|cua|quan|nha|noi|nhanh|chi|co|tet|cm|mm|m|size|tuoi|bua|dot|chuyen|kien|vi|hu|lo|bat|chen|ke|tang|thanh|cuc|vien|khuc|dui|canh|sang|trua|chieu|toi)';
  dvhang constant text := '(?:kg|ky|ki|can|g|gr|gam|gram|goi|hop|con|thung|tui|khay|suat|phan|nguoi|khach|ml|lit)';
  sotu constant text := '(?:khong|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|muoi|linh|le|tram|chuc|vai|may|dam|nua|ruoi|hon|gan|muot)';
  chuso constant text := '(?:khong|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|muoi|linh|[0-9]{1,3})';
  dvtien constant text := '(?:k|ka|nghin|ngan|ngin|tr|trieu|ty|ti|d|dong|vnd|vnđ|usd|do)';
  haiso constant text := '(?:một|hai|ba|bốn|năm|sáu|bảy|bẩy|tám|chín)\s+(?:mốt|ba|bốn|tư|lăm|nhăm|sáu|bảy|bẩy|tám|chín|hai)\M(?:\s+rưỡi\M)?';   -- bốn mốt, ba tám rưỡi
  dvdau constant text := '(?:kg|ký|kí|cân|lạng|g|gam|gói|hộp|con|thùng|bịch|bì|túi|khay|phần|người|khách|bạn|bàn|mâm|suất|xuất|đĩa|tô|ngày|hôm|bữa|tháng|tuần|năm|giờ|tiếng|phút|cái|chai|lon|lít|miếng|trái|quả|bộ|cặp|lần|lượt|loại|món|mẫu|chỗ|chiếc|cây|xâu|xiên|xe|đơn|quán|nhà|nơi|nhánh|chị|em|đứa|tết|đợt|chuyến|kiện|vỉ|lô|bát|chén|tầng|cục|viên|khúc|size|tuổi)';
  xung constant text[] := array['chi','anh','co','chu','bac','ong','ba','em','thim','di','cau','mo','be','c','a','e','ban','sep','me','bo'];
  chung constant text[] := array['quan','nha','hang','com','pho','bun','tiem','cua','lau','nuong','cong','ty','tnhh','shop','dai','ly','cho','bep','bo','ga','heo',
    'lon','ca','tom','vit','chao','oc','hai','san','muc','cua','de','trau','ngan','ngong','food','foods','bia','nhau','an','uong','cafe','ca','phe','khach','le','moi','cu','online','sieu','thi','tap','hoa',
    'kho','lanh','dong','thit','rau','xoi','mi','mien','banh','nuoc','mam','chay','man','va','the','ha','noi','sai','gon'];
  ho constant text[] := array['nguyen','tran','le','pham','hoang','huynh','phan','vu','vo','dang','bui','do','ho','ngo','duong','ly','dinh','trinh','truong','luong','mai','dao','doan','lam','cao','ta','ha','thai','quach','chau','luu'];
begin
  nghi := '{}';
  if p_chu is null then loc := null; return; end if;
  -- 1. Đưa về một dạng chữ: số viết kiểu lạ (toàn góc, có khung) thành số thường; bỏ ký tự vô hình và vùng ký tự riêng.
  s := normalize(p_chu, NFKC);
  s := regexp_replace(s, U&'[\00AD\034F\061C\180E\200B-\200F\202A-\202E\2060-\206F\20E3\FE00-\FE0F\FEFF\E000-\F8FF]', '', 'g');
  s := regexp_replace(s, '[\t\r\f\v]', ' ', 'g');
  -- chữ che có sẵn (lọc lại một bản đã lọc) thì giữ nguyên là chỗ đã che
  s := replace(replace(replace(replace(s, '[số điện thoại]', k_dt), '[dãy số]', k_so), '[số tiền]', k_tien), '[email]', k_mail);
  s := replace(replace(replace(s, '[liên kết]', k_link), '[khách]', k_khach), '[địa chỉ]', k_dc);
  f := private.cs_bo_dau(s);
  if length(s) <> length(f) then raise exception 'HH86_LOC_LOI'; end if;

  -- 2. Số nhà, đường: xét trước khi ngày tháng bị nhầm với số nhà.
  if f ~ '\mso\s*(?:nha\s*)?[0-9]+\M(?!\s*(?:luong|ky|kg|goi))' or f ~ '\m[0-9]+[a-z]?/[0-9]+[a-z]?/[0-9]+[a-z]?(?:/[0-9]+)+' then nghi := nghi || 'dia_chi'::text; end if;

  -- 3. Email, đường link.
  select * into s, f from private.cs_che(s, f, '[a-z0-9._%+-]+\s?@\s?[a-z0-9-]+(?:\s?\.\s?[a-z0-9-]+)+', k_mail);
  select * into s, f from private.cs_che(s, f, '(?:https?:\s*//|www\.)[^\s]+', k_link);
  select * into s, f from private.cs_che(s, f, '\m[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|vn|net|org|me|io|info|shop|page|link|store|gl|ly|asia|xyz|biz|edu|gov)(?:/[^\s]*)?(?![a-z0-9])', k_link);
  select * into s, f from private.cs_che(s, f, '\m(?:fb|m)\.?(?:me|com)?/[^\s]+', k_link);
  select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])@[a-z0-9._]+', k_link);

  select * into s, f from private.cs_che(s, f, '\m[a-z0-9-]+\s?(?:[[(]\s?(?:\.|dot|cham)\s?[])]|\s(?:dot|cham)\s)\s?(?:com|vn|net|org|info|shop)\M', k_link);

  -- 4. Ngày tháng: giữ lại (có năm, hoặc dạng 28/12 mà sau đó không phải đơn vị tiền).
  select * into s, f from private.cs_giu(s, f, '(?<![0-9/.-])(?:0?[1-9]|[12][0-9]|3[01])([/.-])(?:0?[1-9]|1[0-2])\1(?:20)?[0-9]{2}(?![0-9]|[/.-][0-9]|\s[0-9]{3})');
  select * into s, f from private.cs_giu(s, f, '(?<![0-9/.,-])(?:0?[1-9]|[12][0-9]|3[01])/(?:0?[1-9]|1[0-2])(?![0-9]|[/.,-]\s?[0-9]|\s*' || dvtien || '(?![a-z])|\s*/?\s*(?:kg|ky|goi)\M)');

  -- 5. Số điện thoại, số tài khoản, dãy số dài: từ 8 chữ số, được cách nhau bằng dấu; chữ o đọc như số 0.
  --    Số tiền viết đủ như 1.250.000 (không bắt đầu bằng 0) để luật tiền xử lý.
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z])(?:\+\s?)?\(?(?:84|[0o])(?:[^a-z0-9\n' || U&'\E000-\F8FF' || ']{0,3}[0-9o]){8,11}(?![0-9])', k_dt);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[1-9][0-9]{0,2}(?:([., ])[0-9]{3})(?:\1[0-9]{3})*(?![0-9]|[., ]?[0-9]{3})(?:\s*' || dvtien || '(?![a-z]))?(?!\s*' || dvhang || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z])[0-9o]*[0-9](?:[^a-z0-9\n' || U&'\E000-\F8FF' || ']{0,3}[0-9o]){7,}(?![0-9])', k_so);
  select * into s, f from private.cs_che(s, f, '\m' || chuso || '(?:[\s.,-]+' || chuso || '){6,}\M', k_dt);

  -- 6. Số tiền. Số viết bằng chữ số có đơn vị tiền: 500k, 2tr5, 2-3 triệu, 1 triệu 200, 50 nghìn.
  select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])[0-9][0-9.,]*(?:\s*(?:-|~|den|toi|hay|hoac)\s*[0-9][0-9.,]*)?\s*' || dvtien
    || '(?:[0-9]{1,3}(?![0-9])|\s+(?:ruoi|' || sotu || '(?:\s+' || sotu || ')*|[0-9]{1,3}(?:k|\s*(?:nghin|ngan))?)(?!\s*' || dv || '\M))?(?![a-z0-9])(?:\s*(?:nghin|ngan|dong|d|vnd)(?![a-z0-9]))?', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])(?:[0-9]+|' || sotu || ')\s+cu\s+(?:ruoi|' || sotu || ')\M(?!\s*' || dvhang || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?:[$€]\s*[0-9][0-9.,]*|[0-9][0-9.,]*\s*[$€])', k_tien);
  -- "tạm đóng" (cửa) không phải "tám đồng".
  loop
    i := position('tạm đóng' in private.cs_thuong(s)); exit when i = 0 or substr(f, i + 3, 1) = '_';
    f := overlay(f placing repeat('_', 8) from i for 8); s := overlay(s placing U&'\E01B' from i + 3 for 1);
  end loop;
  -- Viết bằng chữ: hai triệu, năm trăm nghìn, nửa triệu, trăm rưởi, chục triệu.
  select * into s, f from private.cs_che(s, f, '\m(?:' || sotu || '\s+)+(?:nghin|ngan|ngin|trieu|ty|dong|k)\M(?:\s+(?:' || sotu || '|nghin|ngan|dong|[0-9]{1,3})(?!\s*' || dv || '\M))*(?:\s+(?:nghin|ngan|dong)\M)?', k_tien);
  select * into s, f from private.cs_che(s, f, '\m(?:(?:' || sotu || '|[0-9]+)\s+)+tram\M(?:\s+(?:' || sotu || '|[0-9]{1,3})\M(?!\s*' || dv || '\M))*(?!\s*(?:' || sotu || '\s+)*' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '\mtram\s+(?:ruoi|' || sotu || ')\M(?!\s*' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[1-9][0-9]{0,3}000(?![0-9a-z]|\s*' || dvhang || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[0-9]{1,2}\s*lit\s+(?:[0-9]{1,2}|ruoi)(?![0-9]|\s*' || dv || '\M)', k_tien);
  -- Giá mỗi đơn vị: 250/ký, 180 một gói.
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z])([0-9]{2,}(?:[.,][0-9]+)?)\s*(?:/|mot|1|tren|moi)\s*(?:kg|ky|ki|can|goi|hop|con|thung|suat|phan|khay|lang|nguoi|cai|lon|chai|thang|don)\M', k_tien, 1);
  -- Số lượng: giữ lại (20 ký, 500 gam, 15h30).
  select * into s, f from private.cs_giu(s, f, '(?<![0-9a-z.,])[0-9]{1,3}(?:[.,][0-9]{1,2})?(?=(?:\s*-\s*[0-9]{1,3})?\s*' || dv || '(?![a-z]))');
  -- Con số đứng sau chữ nói về giá: giá 480, bớt còn 45, trả hai trăm rưởi.
  for i in 1..3 loop
    select * into s, f from private.cs_che(s, f, '\m(?:gia|tra|bot|giam|ban|tong|chuyen khoan|ck|coc|no|tien|re hon|dat hon|re|dat|mat|ship|phi|lai|them|thieu|chuyen|bao|chao|con|duoc|thanh toan|tinh|dang|day|cung|len|xuong)\M(?:\s*[:=]?\s*[a-z]+){0,3}?\s*[:=]?\s*(?<!(?:thang|ngay|nam|luc|size|loai|so|tuan|quy|tet|thu|mung|don|#)\s?)([0-9]{2,}(?:[.,][0-9]+)?)(?![0-9.,]*\s*(?:%|/|' || dv || '\M))(?![0-9])', k_tien, 1);
  end loop;
  -- Ba, bốn chữ số đọc liền nhau: bốn ba năm (435).
  select * into s, f from private.cs_che(s, f, '\m(?:mot|hai|ba|bon|nam|sau|bay|tam|chin)(?:\s+(?:khong|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin)){2,3}\M(?!\s*' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '\m(?:vai|dam|may)\s+(?:chuc|tram)\M(?!\s*' || dv || '\M)', k_tien);
  -- Số có 3 chữ số đứng một mình, không kèm đơn vị hàng: gần như luôn là giá (465, 500).
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[0-9]{3}(?![0-9a-z]|[.,][0-9]|\s*(?:-\s*[0-9]+\s*)?' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '\m(?:gia|tra|bot|giam|tien|no|coc|re hon|dat hon|mat|ship|phi|thieu|chuyen)\M(?:\s+[a-z]+){0,2}?\s+((?:' || sotu || '\s+)*(?:chuc|tram|muoi|ruoi)(?:\s+' || sotu || ')*|' || sotu || '\s+(?:hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|ruoi))\M(?!\s*' || dv || '\M)', k_tien, 1);

  -- 7. Tên, địa chỉ của MỌI khách trong app. Bỏ dấu, viết liền, viết thường, có gạch đều nhận ra.
  g := regexp_replace(f, '[^a-z0-9]', '', 'g');
  -- Hai lượt: che hết tên nhiều chữ của mọi khách trước, rồi mới tới từng chữ, để tên ngắn của khách này không làm vỡ tên dài của khách kia.
  for r in
    select distinct lu.luot, length(x.t) as dai, x.loai, private.cs_bo_dau(normalize(x.t, NFKC)) as t, private.cs_thuong(normalize(x.t, NFKC)) as co_dau
      from public.customers cu
      cross join lateral (values ('ten', cu.name), ('ten', cu.invoice_name), ('ten', regexp_replace(coalesce(cu.other_contact, ''), '^\s*(?:fb|facebook|zalo|nick|face)\s*[:.-]?\s*', '', 'i')),
                                 ('dc', cu.delivery_place), ('dc', cu.area)) x(loai, t)
      cross join (values (1), (2)) lu(luot)
     where x.t ~ '\S'
       and exists (select 1 from regexp_split_to_table(private.cs_bo_dau(normalize(x.t, NFKC)), '[^a-z0-9]+') y where length(y) >= 2 and position(y in g) > 0)
     order by 1, 2 desc, 4
  loop
    w := regexp_split_to_array(btrim(regexp_replace(r.t, '[^a-z0-9]+', ' ', 'g')), ' ');
    if w = array[''] then continue; end if;
    if r.loai = 'dc' then
      if r.luot = 2 then continue; end if;
      -- từng đoạn giữa hai dấu phẩy, có và không có số nhà, chữ đường/ngõ/phường ở đầu
      foreach m in array regexp_split_to_array(r.t, '[,;\n]+') loop
        w := regexp_split_to_array(btrim(regexp_replace(m, '[^a-z0-9]+', ' ', 'g')), ' ');
        loop
          if cardinality(w) >= 2 and position(array_to_string(w, '') in g) > 0 then
            select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(w, '[^a-z0-9]*') || '(?![a-z0-9])', k_dc);
          end if;
          exit when cardinality(w) <= 2 or not (w[1] ~ '[0-9]' or w[1] = any (array['so','nha','duong','ngo','ngach','hem','phuong','quan','huyen','xa','thon','tp','pho','khu','ap','toa','chung','cu','p','q','cho']));
          w := w[2:];
        end loop;
      end loop;
      continue;
    end if;
    -- cả tên
    if r.luot = 1 and cardinality(w) >= 2 and position(array_to_string(w, '') in g) > 0 then
      select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(w, '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
    end if;
    -- phần tên riêng: bỏ chữ xưng hô ở đầu, bỏ các chữ chung (quán, nhà hàng, bún bò...)
    c := w;
    while cardinality(c) > 1 and c[1] = any (xung) loop c := c[2:]; end loop;
    if r.luot = 1 and cardinality(c) >= 2 and cardinality(c) < cardinality(w) and position(array_to_string(c, '') in g) > 0 then
      select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(c, '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
    end if;
    if cardinality(c) = 1 or not (c[1] = any (ho)) then
      c := array(select y from unnest(c) with ordinality z(y, n) where not (y = any (chung)) order by n);
    end if;
    if cardinality(c) >= 2 then
      if r.luot = 1 and position(array_to_string(c, '') in g) > 0 then
        select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(c, '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
      end if;
      -- hai chữ cuối (Thị Hương), và một chữ của tên đứng sau chữ xưng hô (chị Hương, cô Hiền)
      if r.luot = 1 and cardinality(c) >= 3 and position(array_to_string(c[cardinality(c) - 1:], '') in g) > 0 then
        select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(c[cardinality(c) - 1:], '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
      end if;
      if r.luot = 1 then continue; end if;
      if c[1] = any (ho) then select * into s, f, nghi from private.cs_che_ten(s, f, nghi, c[cardinality(c)], r.co_dau, false, k_khach);
      elsif r.t ~ '\m(?:chi|anh|co|chu|bac|ong|ba|thim|di|cau|mo)\M' then
        foreach m in array c loop
          if not (m = any (chung)) then select * into s, f, nghi from private.cs_che_ten(s, f, nghi, m, r.co_dau, false, k_khach); end if;
        end loop;
      end if;
    elsif cardinality(c) = 1 and r.luot = 2 then
      select * into s, f, nghi from private.cs_che_ten(s, f, nghi, c[1], r.co_dau, true, k_khach);
    end if;
  end loop;

  -- 8. Còn gì đáng nghi. a = chữ thường CÓ dấu, để phân biệt "đường" với "dương", "quận" với "quán".
  a := private.cs_thuong(s);
  if f ~ '[0-9]{4,}' or f ~ '(?<![0-9])[0-9](?:[ .,-]{1,2}[0-9]){4,}' or f ~ ('\m' || chuso || '(?:[\s.,-]+' || chuso || '){3,}\M')
     or f ~ '\m(?:stk|so tai khoan|tai khoan|so dt|sdt|so dien thoai|duoi so)\M' then nghi := nghi || 'day_so'::text; end if;
  if f ~ ('(?<![0-9a-z])[0-9]{3}(?![0-9a-z])') or f ~ '\m(?:trieu|nghin|ty dong)\M' or f ~ '[0-9]\s*(?:cu|chai|loet|xi|lit|ve)\M' or a ~ '\m(?:hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|vài|mấy)\s+(?:củ|chai|lốp|vé|xị|lít|loét)\M'
     or a ~ '\m(?:trăm|ngàn|chục)\M' then nghi := nghi || 'tien'::text; end if;
  -- Giá nói tắt bằng hai chữ số, cách chữ "giá", "bán"... vài chữ: "giá em đang lấy bốn mốt", "chỗ kia để 38". Chỉ đánh dấu, không che.
  -- a = f nghĩa là cả câu viết không dấu; chữ không dấu dễ nhầm nên chỉ xét riêng loại câu đó.
  if a ~ ('(?:\m(?:giá|bán|báo|trả|lấy|nhập|mua|để|bớt|còn|lên|xuống)\M[^.,;?!\n]*(?<!ngày|mùng|mồng|thứ)\s)' || haiso || '(?!\s*' || dvdau || '\M)')
     or private.cs_bo_dau(a) ~ ('\m(?:gia|ban|bao|nhap|de|bot|len|xuong)\M[^.,;?!\n]*(?<!ngay|mung|mong|thu|luc|truoc)\s[1-9][0-9](?![0-9%]|[.,:/-][0-9]|\s*(?:phan tram|tang)|\s*' || dv || '\M)')
     or a ~ (haiso || '\s+là\s+giá\M')
     or (a = f and f ~ ('\m(?:gia|ban|bao|tra|lay|nhap|mua|de|bot|con|len|xuong)\M[^.,;?!\n]*(?<!ngay|mung|mong|thu)\s(?:hai|ba|bon|nam|sau|bay|tam|chin)\s+(?:mot|hai|ba|bon|tu|lam|nham|sau|bay|tam|chin)\M(?!\s*' || dv || '\M)'))
     then nghi := nghi || 'tien'::text; end if;
  -- Sức khỏe, tang gia, chuyện riêng: không che, chỉ nhắc người duyệt đọc kỹ.
  if a ~ ('\m(?:ốm|bệnh|nằm viện|nhập viện|trên viện|vào viện|ra viện|xuất viện|cấp cứu|phẫu thuật|ung thư|tiểu đường|huyết áp|tai biến|đột quỵ|tim mạch|tai nạn|ngộ độc|hóa trị|hoá trị|xạ trị|covid'
       || '|mang thai|mang bầu|có bầu|đang bầu(?! chọn)|bầu bí|có thai|sảy thai|ở cữ|sinh em bé|sinh con|ly hôn|ly dị|ly thân|li hôn|li dị|ngoại tình|đám tang|có tang|chịu tang|tang lễ|đám ma|qua đời|vỡ nợ|phá sản|cờ bạc|đi tù|ở tù'
       || '|trầm cảm|thoát vị|cãi nhau|đánh nhau|uống thuốc|đơn thuốc|đi khám|sốt cao|sốt xuất huyết|bị (?:mổ|sốt|đau)|(?:mới|vừa|phải|đi|sắp|ca) mổ|đau (?:bụng|lưng|chân|tay|dạ dày|răng|mắt|họng|khớp|tim))\M')
     or a ~ '\m(?:mới|vừa|sắp|đi)\s+(?:đẻ|sinh)\M(?!\s+(?:nhật|viên))'
     or a ~ '\m(?:bố|mẹ|ba|má|cha|chồng|vợ|ông|bà|con|anh|chị|em|cháu|bác|chú|cô|dì|người)\M(?:\s+[^\s.,;?!]+){0,3}\s+(?:mới|vừa)\s+mất\M(?!\s+(?:điện|công|nước|tiền|hàng|mạng|sóng|máy|xe|khách))'
     or a ~ '\m(?:bố|mẹ|ba|má|cha|chồng|vợ|ông|bà|cụ)\M(?:\s+(?:nội|ngoại|chị|anh|em|cô|chú|bác|chồng|vợ))?\s+mất\M(?=\s*(?:[.,;!?\n]|$|rồi|hôm|tuần|tháng|năm|nên))'
     or f ~ '\m(?:benh|nhap vien|cap cuu|phau thuat|tieu duong|huyet ap|tai nan|mang thai)\M'
     or (a = f and f ~ '\m(?:(?:dang|bi|moi) om|(?:dang|phai|om|dau) nam vien|ung thu|tai bien|dot quy|co bau|mang bau|co thai|ly di|ly than|dam tang|dam ma|qua doi|pha san|uong thuoc|di kham|sot cao|(?:moi|vua|sap) sinh(?!\s+(?:nhat|vien)))\M')
     or (a = f and f ~ '(?<!hop )\mly hon\M')
     then nghi := nghi || 'rieng_tu'::text; end if;
  if a ~ '\m(?:số nhà|đường|ngõ|ngách|hẻm|phường|quận|huyện|xã|thôn|ấp|tổ dân phố|khu phố|khu đô thị|kđt|chung cư|tòa|toà|căn hộ|block|lầu|tầng|thành phố|tp|phố|địa chỉ|đ/c)\M'
     or f ~ '\m(?:so nha|dia chi|phuong [0-9a-z]|quan [0-9]|q\.?\s?[0-9]|p\.?\s?[0-9]+|hem|ngach|chung cu|thanh pho|to dan pho|khu pho|d/c)\M'
     or a ~ '\m(?:duong|ngo|huyen|thon)\M' then nghi := nghi || 'dia_chi'::text; end if;
  if f ~ '\m(?:gmail|yahoo|hotmail|outlook|icloud|cham com|a cong|facebook|fb|instagram|insta|tiktok|telegram|viber|nick)\M' then nghi := nghi || 'lien_ket'::text; end if;
  -- chữ lạ: chữ cái, chữ số ngoài tiếng Việt và Latinh thường (có thể là chữ giả dạng). Biểu tượng cảm xúc, dấu câu thì bình thường.
  if regexp_replace(f, U&'[\0001-\007E\00A0-\00BF\00D7\00F7\0300-\036F\2010-\205E\20A0-\20BF\2100-\2BFF\3000-\3003\E000-\F8FF\+01F000-\+01FAFF]', '', 'g') <> '' then nghi := nghi || 'chu_la'::text; end if;

  if a ~ '\mtên\s+(?!gì|quán|khách|hàng|món|loại|này|là gì)[[:alpha:]]' then nghi := nghi || 'ten'::text; end if;
  -- tên người: xưng hô + chữ không quen thuộc; chữ viết hoa giữa câu; tên hay gặp đứng đầu câu.
  k := 1; truoc := '';
  loop
    i := regexp_instr(f, '[a-z]+', k);
    exit when i = 0;
    k := regexp_instr(f, '[a-z]+', k, 1, 1);
    tu_f := substr(f, i, k - i); tu_goc := substr(s, i, k - i);
    m := rtrim(substr(f, 1, i - 1));
    if left(tu_goc, 1) <> left(private.cs_thuong(tu_goc), 1) and length(tu_f) >= 2
       and not (tu_f = any (array['ok','kg','sdt','zalo','tet','uc','my','nhat','han','noel','vip','facebook','fb','stk','ck','ship','cod','tphcm','a','c','e'])) then
      if m <> '' and right(m, 1) !~ '[.!?:;"“”(\n-]' and substr(f, length(m) + 1, i - 1 - length(m)) !~ '\n'
         and not (tu_goc = upper(tu_goc) and s !~ '[a-z]') then
        nghi := nghi || 'ten'::text;
      elsif private.cs_thuong(tu_goc) = any (array['lan','hoa','hương','hà','hằng','hạnh','hiền','hồng','huệ','hùng','hưng','huy','khánh','kiên','lâm','liên','linh','loan','long','ly','mai','minh','my','nam','nga','ngân','ngọc','nhung','oanh','phong','phúc','phương','quân','quang','quỳnh','sơn','tâm','thảo','thu','thủy','thúy','thanh','thắng','tiến','toàn','trang','trung','tú','tuấn','tùng','tuyết','vân','việt','vinh','xuân','yến','đức','dũng','duy','giang','cường','bình','an','anh','bảo','châu','chi','dung','đạt','hải','hiếu','hoàng'])
         and substr(f, k) !~ '^\s*(?:em|anh|chi|co|chu|bac|khach|minh|ben|quan|nha)\M' and tu_f <> 'anh' and tu_f <> 'chi' and tu_f <> 'an' and tu_f <> 'bao' and tu_f <> 'mai' then
        nghi := nghi || 'ten'::text;
      end if;
    end if;
    if (truoc = any (array['chị','anh','cô','chú','bác','ông','bà','thím','dì','cậu','mợ'])
        or (truoc = any (array['chi','bac','ong','thim','c','a']) )) and substr(f, i - 1, 1) in (' ', '.')
       and length(tu_f) >= 2 and not (tu_f = any (array['oi','a','ay','nay','kia','do','em','noi','bao','hoi','muon','can','lay','dat','mua','thay','co','khong','ko','k','kg','chua','se','dang','da','con','de','cho','ve','di',
         'xem','thich','che','ban','hop','o','la','cung','rat','hoi','van','goi','nhan','tra','sang','qua','chu','hang','bep','gai','trai','minh','nha','quan','ben','tam','het','dung','duoc','bi','nhe','nha','tu','moi','hay','thi','ma','nen','vi','neu','khi','luc','ngay','mai','hom',
         'chi','anh','toi','trua','chieu','khen','keu','than','phan','nan','doi','so','biet','nghi','tinh','tiep','lam','mo','dong','nghe','may','bat','tat','ra','vao','len','xuong','lai','roi','xong','vua','du','gui','cam','chac','suy','phai','nho','dan','hen','giup','lo','yen','quen','quay','quyet','thu','an','nau','nuong','uong','ngoi','gap','giao','nhap','tru','chot','them','bot','giam','chon','xin','ca','hai','ba','ruot','ho','em','moi','cu','kho','de','do','vui','tuoi','gia','ket','thay','tin','cong','doc','khach','cap','tham','khao'])) then
      nghi := nghi || 'ten'::text;
    end if;
    truoc := private.cs_thuong(tu_goc);
    exit when k > length(f);
  end loop;
  nghi := array(select distinct x from unnest(nghi) x order by x);

  -- 9. Đổi ký tự riêng về chữ.
  s := replace(s, U&'\E01B', ' ');
  s := translate(s, U&'\E010\E011\E012\E013\E014\E015\E016\E017\E018\E019\E01A', '0123456789/');
  s := replace(replace(replace(replace(s, k_dt, '[số điện thoại]'), k_so, '[dãy số]'), k_tien, '[số tiền]'), k_mail, '[email]');
  loc := btrim(replace(replace(replace(s, k_link, '[liên kết]'), k_khach, '[khách]'), k_dc, '[địa chỉ]'));
end $$;

revoke all on function private.cs_thuong(text), private.cs_bo_dau(text), private.cs_che(text, text, text, text, integer), private.cs_giu(text, text, text, integer),
  private.cs_che_ten(text, text, text[], text, text, boolean, text), private.cs_loc(text)
  from public, anon, authenticated;
comment on function private.cs_loc(text) is 'Lọc lời khách trước khi cho trợ lý (Claude) đọc: che số điện thoại, tiền, email, link, tên và địa chỉ của mọi khách trong app; nghi = lý do còn đáng nghi. Không bắt được hết.';
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261225200000', 'cham_khach', $hh86_mig$-- Chăm khách, phần 2: BẢNG, CÔNG TẮC, VAI TRÒ TRỢ LÝ, CÁC HÀM (24/12/2026, chủ duyệt viết trên nhánh; docs/cua-duet.md mục 8.3, 8.6). Chưa chạy lên đâu.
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
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261225300000', 'tu_kiem_gia_thuc', $hh86_mig$-- Tự kiểm mỗi đêm theo quy tắc giá thực của Sửa ghi sai (24/12/2026, lúc gộp nhánh kho). Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(), điều A1.
-- Vì sao: 20261223100000 tính lại tiền từng điều chỉnh theo công thức cũ. Từ 20261224200000 (cách 1, chủ DUYỆT 24/12/2026) phần thêm của Sửa ghi
-- sai theo giá thực của mức giá và phần chuyển giữa hai dòng mang đúng tiền phần bớt, nên tự kiểm báo nhầm A1 dù tiền máy chủ ghi đúng.
-- Không đổi bảng, quyền, hay cách tính tiền nào. Không sửa tệp cũ vì tệp đó có thể đã chạy.
--
-- Số đã ghi trước khi đổi quy tắc thì giữ nguyên, không tính lại (chủ duyệt), nên một điều chỉnh đúng khi khớp công thức mới HOẶC công thức cũ.
-- Quy tắc chỉ đổi một lần: từ lần duyệt đầu tiên mà số chỉ khớp công thức mới (theo thứ tự nhật ký), số chỉ khớp công thức cũ là lỗi.
-- Sửa một dòng sau khi ghi vẫn bị bắt nhờ so nhật ký, không phụ thuộc công thức.
-- Không bắt được: số bị sửa thành đúng số của công thức cũ (thường lệch 1 đồng), nhật ký cũng bị sửa theo, và trước đó chưa có số nào chỉ khớp
-- công thức mới. Khi đó nó giống hệt một số ghi từ trước khi đổi quy tắc.
--
-- Thay đúng bốn đoạn trong thân hàm; không thấy đúng một chỗ thì dừng, không áp gì.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
-- 1. biến
$a$  q    numeric; v bigint; bq numeric; bv bigint; gia bigint; mong bigint;
$a$,
$b$  q    numeric; v bigint; bq numeric; bv bigint; gia bigint; mong bigint;
  -- bq, bv: gốc theo cách cũ (lấy lại sau mỗi lần thêm). gq_gt, gv_gt: gốc giá thực (24/12/2026), giữ nguyên qua các lần Sửa ghi sai thêm bớt.
  gq_gt numeric; gv_gt bigint; moi_gt bigint; eq_gt numeric; ev_gt bigint; con_gt numeric; tu_gt numeric; qp_gt numeric;
  muc_gt jsonb := '{}';   -- gốc giá thực của các mức giá đã hết hàng, để mức đó có hàng lại thì dùng tiếp
  luc_gt bigint; doi_gt bigint; so_cu_gt bigint[] := '{}';   -- thứ tự duyệt trong nhật ký; lần đầu chỉ khớp công thức mới; các lần chỉ khớp công thức cũ
$b$,
-- 2. phần bớt của dòng khác trong cùng lần gửi (chuyển kg giữa hai dòng)
$a$                 case when ck.tong > 0 then round(ck.d * ck.cong / ck.tong) - round(ck.d * (ck.cong - ck.tien) / ck.tong) else 0 end chia
            from public.order_adjustments x left join ck on ck.id = x.order_line_id
$a$,
$b$                 case when ck.tong > 0 then round(ck.d * ck.cong / ck.tong) - round(ck.d * (ck.cong - ck.tien) / ck.tong) else 0 end chia,
                 b.qm, b.gm, x.id::text khoa_x, x.created_at gui_luc, x.created_by gui_boi, ck.order_id don, x.sku
            from public.order_adjustments x left join ck on ck.id = x.order_line_id
            left join lateral (
              select sum(-y.qty_change) qm, sum(-y.goods_change) gm
                from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id
               where x.kind = 'entry_fix' and x.qty_change > 0 and yl.order_id = ck.order_id and y.order_line_id <> x.order_line_id
                 and y.kind = 'entry_fix' and y.status = 'approved' and y.qty_change < 0 and y.created_at = x.created_at
                 and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price) b on true
$b$,
-- 3. tính lại từng điều chỉnh
$a$            gia := case when a.la_goc then a.gia_goc end;
            bq := q; bv := v;
          end if;
          if a.kind = 'price_change' then
            mong := a.goods_change;
          elsif a.qty_change > 0 then
            mong := round(a.qty_change * a.unit_price);
            if a.kind = 'entry_fix' and a.tien > 0 then
              mong := mong - round(mong * a.chia / a.tien);
            end if;
            if q > 0 and gia is distinct from a.unit_price then n2 := n2 + 1; end if;
            gia := a.unit_price;
          else
            mong := case when v <= 0 then 0
                         when -a.qty_change >= q then -v
                         else least(round(bv * (q + a.qty_change) / bq) - v, 0) end;
          end if;
          if mong is distinct from a.goods_change then n2 := n2 + 1; end if;
          q := q + a.qty_change; v := v + a.goods_change;
          if a.kind = 'price_change' or a.qty_change > 0 then bq := q; bv := v; end if;
$a$,
$b$            gia := case when a.la_goc then a.gia_goc end;
            bq := q; bv := v; gq_gt := q; gv_gt := v; muc_gt := '{}';
          end if;
          eq_gt := null; ev_gt := null;
          if a.kind = 'price_change' then
            mong := a.goods_change; moi_gt := mong;
          elsif a.qty_change > 0 then
            mong := round(a.qty_change * a.unit_price);
            if a.kind = 'entry_fix' and a.tien > 0 then
              mong := mong - round(mong * a.chia / a.tien);
            end if;
            moi_gt := mong;
            if gia is distinct from a.unit_price then
              if q > 0 then n2 := n2 + 1; end if;
              if gia is not null then muc_gt := muc_gt || jsonb_build_object(gia::text, jsonb_build_array(gq_gt, gv_gt)); end if;
              gq_gt := (muc_gt -> a.unit_price::text ->> 0)::numeric; gv_gt := (muc_gt -> a.unit_price::text ->> 1)::bigint;
            end if;
            gia := a.unit_price;
            if a.kind = 'entry_fix' then
              -- gốc giá thực của mức: gốc đang giữ nếu số đang có còn khớp gốc đó, không thì chính số đang có; mức chưa từng có hàng: không có gốc
              if gq_gt > 0 and ((q <= 0 and v = 0) or (q > 0 and v = round(gv_gt * q / gq_gt))) then eq_gt := gq_gt; ev_gt := gv_gt;
              elsif q > 0 then eq_gt := q; ev_gt := v; end if;
              -- phần chuyển từ dòng khác: đúng tiền phần bớt, chia theo số lượng, theo thứ tự được duyệt trong nhật ký
              tu_gt := 0; moi_gt := 0;
              if a.qm > 0 then
                select coalesce(sum(y.qty_change), 0) into qp_gt
                  from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id
                 where yl.order_id = a.don and y.id <> a.id and y.kind = 'entry_fix' and y.status = 'approved' and y.qty_change > 0
                   and y.created_at = a.gui_luc and y.created_by is not distinct from a.gui_boi and y.sku = a.sku and y.unit_price = a.unit_price
                   and (select min(h.id) from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key = y.id::text and h.new_data ->> 'status' = 'approved')
                     < (select min(h.id) from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key = a.khoa_x and h.new_data ->> 'status' = 'approved');
                tu_gt := least(a.qty_change, greatest(a.qm - qp_gt, 0));
                moi_gt := round(a.gm * (qp_gt + tu_gt) / a.qm) - round(a.gm * qp_gt / a.qm);
              end if;
              con_gt := a.qty_change - tu_gt;
              if con_gt > 0 and eq_gt is not null then
                moi_gt := moi_gt + greatest(round(ev_gt * (q + con_gt) / eq_gt) - v, 0);
              elsif con_gt > 0 then
                moi_gt := moi_gt + round(con_gt * a.unit_price) - case when a.tien > 0 then round(round(con_gt * a.unit_price) * a.chia / a.tien) else 0 end;
              end if;
            end if;
          else
            mong := case when v <= 0 then 0
                         when -a.qty_change >= q then -v
                         else least(round(bv * (q + a.qty_change) / bq) - v, 0) end;
            moi_gt := case when v <= 0 then 0
                        when -a.qty_change >= q then -v
                        else least(round(gv_gt * (q + a.qty_change) / gq_gt) - v, 0) end;
          end if;
          if mong is distinct from a.goods_change and moi_gt is distinct from a.goods_change then n2 := n2 + 1;
          elsif mong is distinct from moi_gt then
            select min(h.id) into luc_gt from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key = a.khoa_x and h.new_data ->> 'status' = 'approved';
            if a.goods_change = moi_gt then doi_gt := least(doi_gt, luc_gt); else so_cu_gt := so_cu_gt || luc_gt; end if;
          end if;
          q := q + a.qty_change; v := v + a.goods_change;
          if a.kind = 'price_change' or a.qty_change > 0 then bq := q; bv := v; end if;
          if eq_gt is not null and round(ev_gt * q / eq_gt) = v then gq_gt := eq_gt; gv_gt := ev_gt;
          elsif a.qty_change > 0 or (a.kind = 'price_change' and q > 0) then gq_gt := q; gv_gt := v; end if;
$b$,
-- 4. số chỉ khớp công thức cũ mà duyệt sau lần đầu dùng công thức mới
$a$        end loop;
        n := n + n2;

        -- Hàng hỏng khách chịu qua lần trả:$a$,
$b$        end loop;
        n := n + n2 + (select count(*) from unnest(so_cu_gt) x where x > doi_gt);

        -- Hàng hỏng khách chịu qua lần trả:$b$];
begin
  for i in 0 .. 3 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261225400000', 'phieu_khong_chiet_khau', $hh86_mig$-- Phiếu của đơn KHÔNG có chiết khấu không được in dòng chiết khấu (24/12/2026, lỗi gặp lúc gộp nhánh kho). Chỉ sửa hàm dựng phiếu private.phieu_replay.
-- Vì sao: từ 20261224200000, phần thêm của Sửa ghi sai theo giá thực có thể ít hơn số lượng × đơn giá 1 đồng do làm tròn. Hàm dựng phiếu coi 1 đồng
-- đó là chiết khấu: đơn 1 kg × 100.001 đ ghi thêm 8 lần 0,5 kg thì phiếu ra "Chiết khấu 4 đ" và "Làm tròn 4 đ", dù đơn không có chiết khấu nào.
-- Tiền hàng, thu thêm, còn nợ, số trên QR không đổi một đồng: chỉ hai dòng chiết khấu và làm tròn cùng về 0. App vốn đã tính như vậy.
do $mig$
declare
  s text := replace(pg_get_functiondef('private.phieu_replay(uuid)'::regprocedure), chr(13), '');
  cu text := 'ds[k] := ds[k] + greatest(round(a.qty_change * a.unit_price)::bigint + dp - a.goods_change, 0);';
begin
  if (length(s) - length(replace(s, cu, ''))) <> length(cu) then raise exception 'HH86_PHIEU: không thấy đúng một chỗ cần sửa'; end if;
  execute replace(s, cu, 'ds[k] := ds[k] + case when exists (select 1 from public.orders od where od.id = p_order and od.discount_total > 0)
                               then greatest(round(a.qty_change * a.unit_price)::bigint + dp - a.goods_change, 0) else 0 end;');
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261226100000', 'tu_kiem_kho_ncc', $hh86_mig$-- Tự kiểm mỗi đêm: thêm điều B1 (tồn kho) và A13 (nợ nhà cung cấp) vào hàm chỉ đọc public.hh86_tu_kiem() (25/12/2026).
-- Không thêm bảng, cột, quyền; không đổi cách tính tiền hay cách ghi kho; không đổi hàm nào khác. Gỡ: chạy lại 20261223100000 (đổi "create function"
-- thành "create or replace function") rồi 20261225300000.
-- Kết quả vẫn chỉ có đạt / không đạt / không kiểm được và số lỗi. "phien_ban" lên 2 vì có thêm hai điều: Code.gs phải là phiên bản 5 trở lên mới đọc
-- được. Code.gs cũ gặp phiên bản 2 thì báo "không kiểm được", không báo đạt nhầm. Chưa bật kho cho sản phẩm nào thì không có dòng nào để sai: đạt.
--
-- Tính lại viết riêng, không gọi hàm ghi kho. Chỉ gọi private.stock_balance, supplier_balance, supplier_waiting để lấy ĐÚNG SỐ MÀN HÌNH ĐANG ĐỌC đem so
-- (như ba view của A1, A2).
--
-- B1  1. Tồn từng sản phẩm = tổng biến động = số màn hình đọc. Từng lô không âm; phần thiếu lô chỉ được âm, và chỉ khi mọi lô đã hết.
--     2. Mỗi lô có đúng một dòng sinh ra nó, đúng loại, đúng ngày. Một lần ghi không có hai dòng giống nhau.
--     3. Từng dòng đơn, từng sản phẩm: số kho đang giữ = số tính lại từ đơn, điều chỉnh, hàng về, hủy giao, câu trả lời của chủ. Đơn đã giao sau ngày bật
--        kho mà không trừ kho cũng là lỗi.
--     4. Lần đếm: số trên sổ lúc đó và phần bù đúng; sửa đơn sau khi đếm thì có đúng một phần bù ngược lại; câu hỏi "hàng có về kho không" đủ và đúng.
--     5. Giao thẳng: từng dòng đơn, từng lần giao, số nhận của xưởng = số đã giao cho khách, dù phần đó đang ghi ở lô nào; không có lần giao thẳng nào bị bỏ
--        sau khi hàng của nó về kho và đã kiểm đếm (26/12/2026). Chuyển loại, gán lô, vay chuyển mua: hai vế bù nhau. Bỏ lần ghi: về đúng 0. Không trả quá số đã nhận.
--     6. Sản phẩm, lô, biến động, câu trả lời so từng cột với nhật ký thay đổi. Giá lô: ở A13.
-- A13 1. Nợ của từng lô với từng NCC = làm tròn(số nhận còn lại × giá đang dùng). Lần nhập nào cũng có đúng một giá. Lô chưa có giá: chưa ghi đồng nợ nào, đếm riêng vào "chờ giá".
--     2. Hàng giao nhầm chưa theo dõi kho: đủ món theo điều chỉnh của đơn, nợ = làm tròn(số lượng × giá điền sau cùng), chưa điền thì chờ giá.
--     3. Dòng ghi tay: đúng dấu, đúng ngày, một mã một dòng, dòng bỏ ngược đúng dòng gốc; một NCC chỉ một nợ đầu kỳ còn hiệu lực.
--     4. Tổng nợ và số "chờ giá" của từng NCC = số màn hình đọc. NCC, sổ NCC, món giao nhầm, giá lô so từng cột với nhật ký thay đổi.
-- Không bắt được:
--     Người có toàn quyền cơ sở dữ liệu sửa CẢ sổ LẪN nhật ký ở những số do người nhập (số nhập kho, số đếm được, câu trả lời Không, số tiền ghi tay, giá lô không
--     có NCC, giá cũ đã thay) mà vẫn giữ mọi vế
--     khớp nhau, hoặc xóa trọn một lần ghi tay cùng nhật ký của nó.
--     Đơn giao trong vòng 1 phút sau lúc bật kho cho sản phẩm mà không trừ kho: hai việc có thể chạy chồng nhau nên không coi là lỗi.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
-- 1. danh sách điều
$a$'A12', 'LAI'];$a$,
$b$'A12', 'LAI', 'B1', 'A13'];$b$,
-- 2. phiên bản kết quả
$a$    'phien_ban', 1,$a$,
$b$    'phien_ban', 2,$b$,
-- 3. bảng so với nhật ký
$a$          ('LAI', 'expense_categories', 'id', null,$a$,
$b$          ('B1', 'stock_lots', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('B1', 'stock_moves', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('B1', 'stock_reviews', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A13', 'stock_lot_costs', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A13', 'suppliers', 'id', null, '{}', array['name', 'phone', 'is_active'], 'id', 'is not null', 'false'),
          ('A13', 'supplier_moves', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A13', 'supplier_items', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'expense_categories', 'id', null,$b$,
-- 4. hai điều mới
$a$      end case;

      -- ---------------------------------------------------------------- từng dòng tiền so với nhật ký thay đổi$a$,
$b$
      -- ---------------------------------------------------------------- B1 tồn kho
      when 'B1' then
        with mv as materialized (   -- goc: lần ghi mà dòng này thuộc về (dòng gán lô, dòng đối ứng thuộc lần được sửa)
          select m.id, m.op_id, m.op_hash, m.for_op, coalesce(m.for_op, m.op_id) goc, m.kind, m.moved_on, m.sku, m.lot_id, m.qty sl, m.borrow_lot_id, m.counted_qty,
                 m.book_qty, m.order_line_id dong, m.delivery_no lan, m.source_id, m.supplier_id,
                 coalesce((to_jsonb(m) ->> 'tu_kho')::boolean, false) tu_kho,   -- phần lấy từ kho trên dòng xưởng giao thẳng; đọc qua jsonb để chạy được cả khi chưa có cột này
                 coalesce(sum(m.qty) over (partition by m.sku order by m.id rows between unbounded preceding and 1 preceding), 0) truoc_do
            from public.stock_moves m),
        lo as materialized (select l.*, coalesce(t.con, 0) con from public.stock_lots l left join (select mv.lot_id, sum(mv.sl) con from mv group by mv.lot_id) t on t.lot_id = l.id),
        lg as materialized (select mv.goc, mv.sku, mv.lot_id, sum(mv.sl) sl from mv group by 1, 2, 3),   -- mỗi lần ghi đang giữ mỗi lô bao nhiêu
        theo_lo as materialized (select mv.lot_id, mv.kind, sum(mv.sl) sl, count(*) filter (where mv.for_op is null) goc, count(*) filter (where mv.for_op is not null) sua from mv where mv.lot_id is not null group by 1, 2),
        sinh as materialized (   -- lô: dòng đầu tiên của lô, và số dòng thuộc loại sinh lô
          select lo.id, lo.sku, lo.source, lo.received_on, d.kind, d.for_op, d.sl, d.moved_on, d.sku sku_dong, d.dong, d.source_id, coalesce(c.goc, 0) so_dong, k.loai
            from lo left join (select distinct on (mv.lot_id) mv.* from mv where mv.lot_id is not null order by mv.lot_id, mv.id) d on d.lot_id = lo.id
            left join (values ('opening', 'opening'), ('purchase', 'purchase'), ('borrow', 'borrow_in'), ('transfer', 'transfer_in'), ('direct', 'direct_in'), ('count', 'count')) k(nguon, loai) on k.nguon = lo.source
            left join theo_lo c on c.lot_id = lo.id and c.kind = k.loai),
        -- ---- đơn hàng: số lẽ ra đang giữ
        lan_dua_ve as (select d.id, d.order_id, row_number() over (partition by d.order_id order by d.decided_at, d.created_at, d.id) so
                         from public.delivery_reversals d where d.kind = 'undo_delivery' and d.status = 'approved'),
        don as materialized (
          select o.id, o.status, o.delivered_at, o.delivery_on, 1 + (select count(*) from lan_dua_ve u where u.order_id = o.id) lan, h.id huy_id,
                 (o.status = 'delivered' or (h.id is not null and h.cancel_kind is distinct from 'before_delivery')) da_di,
                 coalesce(h.cancel_kind = 'before_delivery', false) chua_di
            from public.orders o left join public.delivery_reversals h on h.order_id = o.id and h.kind = 'cancel_order' and h.status = 'approved'),
        ban as materialized (select mv.dong, mv.lan, sum(mv.sl) sl, min(mv.id) dau from mv where mv.kind = 'sale' group by 1, 2),
        dh as materialized (   -- dòng hàng; tru: lần giao hiện tại có trừ kho
          select l.id, l.order_id, l.sku, l.qty_ordered, l.removed_at, don.status, don.delivered_at, don.delivery_on, don.lan, don.huy_id, don.da_di, don.chua_di,
                 exists (select 1 from ban where ban.dong = l.id and ban.lan = don.lan) tru
            from public.order_lines l join don on don.id = l.order_id),
        ve as (   -- hàng hoàn về còn hiệu lực
          select g.order_line_id, g.condition, g.qty, g.adjustment_id, g.reversal_id, g.created_at, coalesce(x.sku, g.sku) sku
            from public.returned_goods g left join public.order_adjustments x on x.id = g.adjustment_id where g.voided_at is null),
        khoan as (   -- từng khoản cộng trừ; tinh: thuộc phần đã trừ kho (phần đó cộng lại không xuống dưới 0)
          select dh.id dong, dh.sku, dh.qty_ordered sl, true tinh from dh where dh.da_di and dh.tru
          union all
          select dh.id, x.sku, x.qty_change, true
            from dh join public.order_adjustments x on x.order_line_id = dh.id join public.stock_products p on p.sku = x.sku
           where dh.da_di and x.status = 'approved' and x.kind in ('short', 'wrong_item', 'entry_fix')
             and case when x.sku = dh.sku then dh.tru else p.created_at <= dh.delivered_at and coalesce(dh.delivery_on, p.started_on) >= p.started_on end
          union all
          select t.dong, t.sku, -t.qty, t.tinh from (
              select dh.id dong, ve.sku, ve.qty, ve.created_at, p.created_at bat,
                     case when ve.sku = dh.sku then dh.tru else p.created_at <= dh.delivered_at and coalesce(dh.delivery_on, p.started_on) >= p.started_on end tinh
                from dh join ve on ve.order_line_id = dh.id join public.stock_products p on p.sku = ve.sku
               where dh.da_di and ve.condition = 'resell' and (ve.adjustment_id is not null or ve.reversal_id = dh.huy_id)) t
           where t.tinh or t.created_at >= t.bat
          union all
          select dh.id, ve.sku, ve.qty, true   -- hàng về hỏng khi hàng đã được cộng lại, hoặc đơn chưa từng trừ kho
            from dh join ve on ve.order_line_id = dh.id join public.stock_products p on p.sku = ve.sku
           where ve.condition = 'discard' and (
                 exists (select 1 from lan_dua_ve u join ban on ban.lan = u.so and ban.dong = dh.id where u.id = ve.reversal_id
                            and not exists (select 1 from public.stock_reviews h where h.answer = 'ask' and h.order_line_id = dh.id and h.sku = ve.sku and h.delivery_no = u.so
                                               and not exists (select 1 from public.stock_reviews y where y.count_op = h.count_op and y.answer = 'yes')))
              or (dh.chua_di and dh.tru and (ve.adjustment_id is not null or ve.reversal_id = dh.huy_id))
              or (ve.adjustment_id is null and ve.reversal_id is null and ve.created_at >= p.created_at))
          union all
          select r.order_line_id, r.sku, -r.qty, true   -- giao nhầm của đơn hủy, chủ trả lời "Có, hàng về kho"
            from public.stock_reviews r join don on don.id = r.order_id where don.da_di and r.kind = 'wrong_item' and r.answer = 'yes' and r.delivery_no = don.lan),
        le_ra as (select khoan.dong, khoan.sku, greatest(coalesce(sum(khoan.sl) filter (where khoan.tinh), 0), 0) + coalesce(sum(khoan.sl) filter (where not khoan.tinh), 0) sl from khoan group by 1, 2),
        dang_giu as (select mv.dong, mv.sku, -sum(mv.sl) sl from mv where mv.dong is not null group by 1, 2),
        -- ---- giao thẳng: từng dòng đơn, từng lần giao
        thang as materialized (select lo.order_line_id dong, lo.delivery_no lan, lo.sku, coalesce(sum(t.sl), 0) nhan, coalesce(bool_or(t.kind = 'direct_in' and t.sua > 0), false) bo
                                 from lo left join theo_lo t on t.lot_id = lo.id and t.kind in ('direct_in', 'direct_fix') where lo.source = 'direct' group by 1, 2, 3),
        da_giao as materialized (select mv.dong, mv.lan, mv.sku, -sum(mv.sl) sl from mv where mv.kind in ('sale', 'sale_fix') and not mv.tu_kho group by 1, 2, 3),
        ve_dau as materialized (select mv.dong, mv.lan, mv.sku, min(mv.id) dau from mv where mv.kind in ('sale_return', 'sale_undo') and mv.sl > 0 and not mv.tu_kho group by 1, 2, 3),   -- lần đầu hàng của dòng đó, lần giao đó về kho
        -- ---- sửa đơn sau khi đã đếm kho: phần bù phải có, và phần bù đang có
        sua as materialized (select mv.source_id, mv.dong, mv.lan, mv.sku, mv.kind, mv.tu_kho, sum(mv.sl) sl, min(mv.id) dau from mv where mv.kind in ('sale_fix', 'sale_undo') group by 1, 2, 3, 4, 5, 6),
        dem_kho as materialized (select mv.sku, mv.id, g.created_at from mv join public.stock_moves g on g.id = mv.id where mv.counted_qty is not null),
        ban_don as materialized (select l.order_id, ban.lan, min(ban.dau) dau from ban join public.order_lines l on l.id = ban.dong group by 1, 2),
        sua_sau_dem as materialized (
          select sua.*, dh.order_id from sua join dh on dh.id = sua.dong left join ban_don b on b.order_id = dh.order_id and b.lan = sua.lan
           where sua.sl <> 0 and (sua.tu_kho or not exists (select 1 from thang where thang.dong = sua.dong and thang.lan = sua.lan))
             -- dòng sinh ra lô "khách trả hàng": hàng về thật, không bù
             and not exists (select 1 from sinh where sinh.source = 'order_return' and sinh.source_id = sua.source_id and sinh.dong = sua.dong and sinh.kind = sua.kind)
             and exists (select 1 from dem_kho k where k.sku = sua.sku and k.id < sua.dau and case when b.dau is null then k.created_at > dh.delivered_at else k.id > b.dau end)),
        bu_dem as materialized (select mv.op_id, mv.sku, sum(mv.sl) sl from mv where mv.kind = 'count' and mv.for_op is null and mv.counted_qty is null group by 1, 2),
        bu as (select mv.source_id, mv.sku, sum(mv.sl) sl from mv where mv.kind = 'count' and mv.for_op is null and mv.counted_qty is null and mv.source_id is not null group by 1, 2),
        -- ---- lần ghi đã bị bỏ
        bo as (select distinct mv.for_op goc from mv where mv.for_op is not null and mv.kind in ('purchase', 'borrow_in', 'borrow_return', 'borrow_buy', 'spoiled', 'gift', 'sample', 'supplier_return', 'transfer_out', 'transfer_in', 'direct_in'))
        select
          -- 1. số màn hình đọc = tổng từ sổ gốc
          (select count(*) from public.stock_products p left join (select mv.sku, sum(mv.sl) sl from mv group by 1) t on t.sku = p.sku where private.stock_balance(p.sku) is distinct from coalesce(t.sl, 0))
          -- lô không âm
          + (select count(*) from lo where lo.con < 0)
          -- phần thiếu lô không dương; còn thiếu lô thì mọi lô đều hết
          + (select count(*) from (select mv.sku, sum(mv.sl) sl from mv where mv.lot_id is null group by 1) t
              where t.sl > 0 or (t.sl < 0 and exists (select 1 from lo where lo.sku = t.sku and lo.con > 0)))
          -- 2. lô: có dòng sinh ra, đúng loại, đúng sản phẩm, đúng ngày, chỉ một
          + (select count(*) from sinh where sinh.kind is null or sinh.sl <= 0 or sinh.for_op is not null or sinh.sku_dong <> sinh.sku
                or (sinh.loai is not null and sinh.kind <> sinh.loai) or (sinh.loai is null and sinh.dong is null)
                or (sinh.loai <> 'count' and sinh.so_dong <> 1) or (sinh.source in ('opening', 'purchase', 'borrow', 'direct') and sinh.moved_on <> sinh.received_on))
          + (select count(*) from mv join lo on lo.id = mv.lot_id where lo.sku <> mv.sku)
          -- tồn đầu kỳ thuộc lần bật kho, đúng ngày bắt đầu; nhập, vay: một lần ghi một dòng
          + (select count(*) from mv left join public.stock_products p on p.op_id = mv.op_id and p.sku = mv.sku where mv.kind = 'opening' and (p.sku is null or p.started_on <> mv.moved_on))
          + (select count(*) from (select mv.op_id from mv where mv.kind in ('purchase', 'borrow_in') and mv.for_op is null group by 1 having count(*) > 1) t)
          -- hai dòng giống nhau trong một lần ghi; một mã lần ghi mang hai nội dung
          + (select coalesce(sum(t.so - 1), 0) from (select count(*) so from mv where mv.kind <> 'assign' group by mv.op_id, mv.for_op, mv.kind, mv.sku, mv.lot_id, mv.borrow_lot_id, mv.dong, mv.source_id, mv.counted_qty is null, mv.sl > 0, mv.tu_kho having count(*) > 1) t)::bigint
          + (select count(*) from (select mv.op_id from mv group by 1 having count(distinct mv.op_hash) > 1) t)
          -- đúng chiều; dòng đối ứng phải có lần gốc; lần xuất không thành cộng ở lô nào
          + (select count(*) from mv where mv.for_op is null and ((mv.kind in ('opening', 'purchase', 'borrow_in', 'transfer_in', 'direct_in') and mv.sl <= 0)
                or (mv.kind in ('borrow_return', 'spoiled', 'gift', 'sample', 'supplier_return', 'transfer_out', 'sale') and mv.sl >= 0)))
          + (select count(*) from mv where mv.for_op is not null and not exists (select 1 from mv g where g.op_id = mv.for_op and g.for_op is null and g.sku = mv.sku))
          + (select count(*) from (select mv.goc, mv.sku from mv where mv.for_op is null group by 1, 2 having bool_and(mv.sl <= 0)) x join lg on lg.goc = x.goc and lg.sku = x.sku where lg.sl > 0)
          -- 3. từng dòng đơn, từng sản phẩm: kho đang giữ đúng số tính lại từ đơn
          + (select count(*) from le_ra full join dang_giu using (dong, sku) where coalesce(le_ra.sl, 0) <> coalesce(dang_giu.sl, 0))
          -- lần giao hiện tại phải có trừ kho: giao sau khi bật kho (theo ngày giao), từng trừ kho ở lần giao trước, hoặc xưởng giao thẳng
          + (select count(*) from dh join public.stock_products p on p.sku = dh.sku
              where dh.da_di and not dh.tru and dh.removed_at is null
                and (exists (select 1 from ban where ban.dong = dh.id) or exists (select 1 from lo where lo.order_line_id = dh.id and lo.delivery_no = dh.lan)
                     or (dh.delivered_at > p.created_at + interval '1 minute' and coalesce(dh.delivery_on, (dh.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date) >= p.started_on)))
          -- mỗi lần giao trừ đúng số đặt, một lần
          + (select count(*) from dh join ban on ban.dong = dh.id and ban.lan = dh.lan where dh.da_di and ban.sl <> -dh.qty_ordered)
          -- 4. lần đếm: số trên sổ lúc đó, phần bù
          + (select count(*) from mv left join bu_dem on bu_dem.op_id = mv.op_id and bu_dem.sku = mv.sku
              where mv.counted_qty is not null and (mv.book_qty <> mv.truoc_do or mv.counted_qty - mv.book_qty <> coalesce(bu_dem.sl, 0)))
          + (select count(*) from mv where mv.kind = 'count' and mv.counted_qty is null and mv.source_id is null
                and not exists (select 1 from mv x where x.op_id = mv.op_id and x.sku = mv.sku and x.counted_qty is not null))
          -- sửa đơn sau khi đếm: phần bù ngược đúng bằng phần sửa
          + (select count(*) from (select sua_sau_dem.source_id, sua_sau_dem.sku, -sum(sua_sau_dem.sl) sl from sua_sau_dem group by 1, 2) t full join bu using (source_id, sku) where coalesce(t.sl, 0) <> coalesce(bu.sl, 0))
          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
          + (select count(*) from sua_sau_dem t where t.kind = 'sale_undo' and t.sl > 0 and exists (select 1 from lan_dua_ve u where u.order_id = t.order_id and u.so = t.lan)
                and 1 <> (select count(*) from public.stock_reviews r where r.kind = 'undo' and r.answer = 'ask' and r.order_line_id = t.dong and r.sku = t.sku and r.delivery_no = t.lan and r.qty = t.sl))
          + (select count(*) from public.stock_reviews r where r.answer = 'ask'
                and coalesce((select sum(mv.sl) from mv where mv.goc = r.count_op and mv.kind = 'count'), 0) <> case when exists (select 1 from public.stock_reviews y where y.count_op = r.count_op and y.answer = 'yes') then 0 else -r.qty end)
          + (select count(*) from public.stock_reviews r where r.kind = 'undo' and r.answer <> 'ask'
                and not exists (select 1 from public.stock_reviews h where h.count_op = r.count_op and h.answer = 'ask' and (h.order_line_id, h.sku, h.delivery_no, h.qty) = (r.order_line_id, r.sku, r.delivery_no, r.qty)))
          + (select count(*) from public.stock_reviews r where r.kind = 'wrong_item' and r.answer = 'yes'
                and r.qty <> coalesce((select sum(mv.sl) from mv where mv.source_id = r.id and mv.dong = r.order_line_id and mv.sku = r.sku), 0))
          -- 5. giao thẳng: số nhận của xưởng = số đã giao khách, từng dòng đơn, từng lần giao, dù phần đó đang ghi ở lô nào (Codex soát b0efd1b mục 3, 26/12/2026)
          + (select count(*) from (   -- gộp một lần thay cho nối bảng: máy chủ đoán sai số dòng thì nối bảng rất chậm
                select t.dong, t.lan, t.sku from (select thang.dong, thang.lan, thang.sku, thang.nhan, 0 giao, thang.bo, true co from thang
                  union all select da_giao.dong, da_giao.lan, da_giao.sku, 0, da_giao.sl, false, false from da_giao) t
                 group by 1, 2, 3 having bool_or(t.co) and not bool_or(t.bo) and sum(t.nhan) <> sum(t.giao)) t)
          -- lần giao thẳng bị bỏ sau khi hàng của nó về kho và đã kiểm đếm (Codex soát b0efd1b mục 4, 26/12/2026)
          + (select count(*) from (select mv.id, mv.sku, mv.lot_id from mv where mv.kind = 'direct_in' and mv.for_op is not null) b join lo on lo.id = b.lot_id
               join ve_dau v on v.dong = lo.order_line_id and v.lan = lo.delivery_no and v.sku = b.sku where exists (select 1 from dem_kho k where k.sku = b.sku and k.id > v.dau and k.id < b.id))
          -- hai vế bù nhau: chuyển loại, gán lô, vay chuyển mua
          + (select count(*) from (select mv.goc from mv where mv.kind in ('transfer_out', 'transfer_in') group by 1
                having sum(mv.sl) <> 0 or array_agg(-mv.sl order by mv.sl) filter (where mv.kind = 'transfer_out' and mv.for_op is null)
                    is distinct from array_agg(mv.sl order by mv.sl desc) filter (where mv.kind = 'transfer_in' and mv.for_op is null)) t)
          + (select count(*) from (select mv.op_id from mv where mv.kind = 'assign' group by mv.op_id, mv.for_op, mv.sku having sum(mv.sl) <> 0) t)
          + (select count(*) from (select mv.op_id from mv where mv.kind = 'borrow_buy' group by mv.op_id, mv.lot_id having sum(mv.sl) <> 0 or count(*) <> 2 or count(mv.borrow_lot_id) <> 1 or count(mv.supplier_id) <> 1) t)
          -- lần đã bỏ về đúng 0 ở từng lô, từng lần vay
          + (select count(*) from bo join lg on lg.goc = bo.goc where lg.sl <> 0)
          + (select count(*) from (select mv.goc from mv join bo on bo.goc = mv.goc where mv.borrow_lot_id is not null group by mv.goc, mv.borrow_lot_id having sum(mv.sl) <> 0) t)
          -- không trả quá số đã vay; không trả xưởng quá số đã nhận
          + (select count(*) from lo left join theo_lo v on v.lot_id = lo.id and v.kind = 'borrow_in' left join (select mv.borrow_lot_id, sum(mv.sl) sl from mv where mv.borrow_lot_id is not null group by 1) t on t.borrow_lot_id = lo.id
              where lo.source = 'borrow' and coalesce(v.sl, 0) + coalesce(t.sl, 0) < 0)
          + (select count(*) from (select mv.lot_id from mv join lo on lo.id = mv.lot_id and lo.source in ('opening', 'purchase', 'direct')
                where mv.kind in ('opening', 'purchase', 'direct_in', 'direct_fix', 'supplier_return') group by 1 having sum(mv.sl) < 0) t)
          -- 6. sản phẩm đang theo dõi so với nhật ký (bảng này không có cột id nên so riêng)
          + (select count(*) from (select distinct on (h.row_key) h.row_key, h.new_data from public.audit_log h where h.table_name = 'stock_products' order by h.row_key, h.id desc) h
               left join public.stock_products p on p.sku = h.row_key where p.sku is null or jsonb_populate_record(p, h.new_data) is distinct from p)
          + (select count(*) from (select h.row_key from public.audit_log h where h.table_name = 'stock_products' group by 1 having count(*) > 1) h),
          (select count(*) from public.stock_products p where not exists (select 1 from public.audit_log h where h.table_name = 'stock_products' and h.row_key = p.sku and h.action = 'insert'))
          into n, thieu;

      -- ---------------------------------------------------------------- A13 nợ nhà cung cấp
      when 'A13' then
        with gia_lo as materialized (select distinct on (k.lot_id) k.lot_id, k.unit_cost from public.stock_lot_costs k order by k.lot_id, k.id desc),
        nhan as (   -- số nhận còn lại của từng lô với từng NCC
          select l.id lot_id, l.supplier_id, m.qty from public.stock_lots l join public.suppliers s on s.id = l.supplier_id join public.stock_moves m on m.lot_id = l.id
           where l.received_on >= s.started_on and m.kind in ('purchase', 'direct_in', 'direct_fix')   -- nhập trước ngày bắt đầu: đã nằm trong nợ đầu kỳ
          union all select m.borrow_lot_id, m.supplier_id, -m.qty from public.stock_moves m where m.kind = 'borrow_buy' and m.borrow_lot_id is not null and m.supplier_id is not null
          union all select m.lot_id, m.supplier_id, m.qty from public.stock_moves m where m.kind = 'supplier_return' and m.supplier_id is not null),
        no_lo as materialized (select t.lot_id, t.supplier_id, t.qty, g.unit_cost from (select nhan.lot_id, nhan.supplier_id, sum(nhan.qty) qty from nhan group by 1, 2) t left join gia_lo g on g.lot_id = t.lot_id),
        no_mon as materialized (
          select coalesce(i.root_id, i.id) goc, min(i.supplier_id::text)::uuid supplier_id, sum(i.qty) qty, (array_agg(i.unit_cost order by i.id desc) filter (where i.unit_cost is not null))[1] unit_cost,
                 count(distinct (i.supplier_id, i.order_line_id, i.delivery_no, i.sku)) so_nhom
            from public.supplier_items i group by 1),
        mon_le_ra as (   -- điều chỉnh sang sản phẩm chưa theo dõi kho, trên dòng do NCC giao thẳng
          select x.id, x.order_line_id, x.sku, x.qty_change, d.supplier_id, d.delivery_no
            from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
            join public.stock_lots d on d.order_line_id = l.id and d.source = 'direct' and d.sku = l.sku
             and d.delivery_no = 1 + (select count(*) from public.delivery_reversals u where u.order_id = o.id and u.kind = 'undo_delivery' and u.status = 'approved')
            join public.suppliers s on s.id = d.supplier_id and s.started_on <= d.received_on
           where x.status = 'approved' and x.kind in ('short', 'wrong_item', 'entry_fix') and x.sku <> l.sku and x.qty_change <> 0
             and to_jsonb(x) ->> 'nguon' is distinct from 'kho'   -- phần chủ ghi là lấy từ kho thì xưởng không giao
             and not exists (select 1 from public.stock_products p where p.sku = x.sku and p.created_at <= o.delivered_at and coalesce(o.delivery_on, p.started_on) >= p.started_on)),
        tay as (select m.*, exists (select 1 from public.supplier_moves b where b.for_id = m.id) da_bo from public.supplier_moves m where m.lot_id is null and m.item_id is null)
        select
          -- 1. nợ từng lô. Chưa có giá: chưa được ghi đồng nào
          (select count(*) from (select no_lo.lot_id, no_lo.supplier_id, coalesce(round(no_lo.qty * no_lo.unit_cost), 0) phai from no_lo) t
             full join (select m.lot_id, m.supplier_id, sum(m.amount) dang from public.supplier_moves m where m.lot_id is not null group by 1, 2) x using (lot_id, supplier_id)
            where coalesce(t.phai, 0) <> coalesce(x.dang, 0))
          -- giá lô: tồn đầu, nhập, xưởng giao thẳng, vay chuyển mua đều phải ghi giá trong chính lần đó (lô xưởng giao nhầm thì chờ giá); một lần ghi một giá
          + (select count(*) from public.stock_moves m where m.for_op is null and m.source_id is null
                and (m.kind in ('opening', 'purchase', 'direct_in') or (m.kind = 'borrow_buy' and m.borrow_lot_id is not null))
                and not exists (select 1 from public.stock_lot_costs k where k.lot_id = m.lot_id and k.op_id = m.op_id))
          + (select count(*) from (select k.op_id from public.stock_lot_costs k group by k.op_id, k.lot_id having count(*) > 1) t)
          -- trả xưởng: đúng NCC của lô
          + (select count(*) from public.stock_moves m join public.stock_lots l on l.id = m.lot_id where m.kind = 'supplier_return' and l.supplier_id is not null and m.supplier_id is distinct from l.supplier_id)
          -- 2. hàng giao nhầm chưa theo dõi kho: đủ món, đúng số, đúng nợ
          + (select count(*) from mon_le_ra t full join (select i.* from public.supplier_items i where i.adjustment_id is not null) i on i.adjustment_id = t.id
              where t.id is null or i.id is null or (t.order_line_id, t.sku, t.qty_change, t.supplier_id, t.delivery_no) is distinct from (i.order_line_id, i.sku, i.qty, i.supplier_id, i.delivery_no))
          + (select count(*) from no_mon where no_mon.so_nhom <> 1)
          + (select count(*) from no_mon full join (select m.item_id goc, m.supplier_id, sum(m.amount) dang from public.supplier_moves m where m.item_id is not null group by 1, 2) x using (goc, supplier_id)
              where coalesce(round(no_mon.qty * no_mon.unit_cost), 0) <> coalesce(x.dang, 0))
          -- 3. dòng ghi tay
          + (select count(*) from tay join public.suppliers s on s.id = tay.supplier_id
              where tay.moved_on < s.started_on or (tay.kind = 'opening' and tay.moved_on <> s.started_on)
                 or (tay.for_id is null and ((tay.kind = 'payment' and tay.amount >= 0) or (tay.kind in ('goods', 'refund') and tay.amount <= 0) or tay.kind like 'lot\_%' or tay.kind = 'item')))
          + (select count(*) from tay left join public.supplier_moves g on g.id = tay.for_id
              where tay.for_id is not null and (g.id is null or g.for_id is not null or g.lot_id is not null or g.item_id is not null
                 or (tay.amount, tay.supplier_id, tay.moved_on, tay.kind, tay.method) is distinct from (-g.amount, g.supplier_id, g.moved_on, g.kind, g.method)))
          + (select count(*) from (select tay.op_id from tay group by 1 having count(*) > 1) t)
          + (select count(*) from (select tay.for_id from tay where tay.for_id is not null group by 1 having count(*) > 1) t)
          + (select count(*) from (select tay.supplier_id from tay where tay.kind = 'opening' and tay.for_id is null and not tay.da_bo group by 1 having count(*) > 1) t)
          -- 4. số màn hình đọc: tổng nợ, và số khoản chờ giá (đếm riêng, không coi là 0 đồng)
          + (select count(*) from public.suppliers s
              where private.supplier_balance(s.id) is distinct from coalesce((select sum(m.amount) from public.supplier_moves m where m.supplier_id = s.id), 0)
                 or private.supplier_waiting(s.id) is distinct from (select count(*) from no_lo where no_lo.supplier_id = s.id and no_lo.qty <> 0 and no_lo.unit_cost is null)
                                                                  + (select count(*) from no_mon where no_mon.supplier_id = s.id and no_mon.qty <> 0 and no_mon.unit_cost is null))
          into n;
      end case;

      -- ---------------------------------------------------------------- từng dòng tiền so với nhật ký thay đổi$b$];
begin
  for i in 0 .. 3 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261227100000', 'so_goc', $hh86_mig$-- So số gốc ở máy chủ trước khi ghi đè (chủ DUYỆT 27/12/2026, đợt sửa A1–C6 trong docs/plan.md).
-- Gốc lỗi: hai máy cùng mở một đơn; máy này lưu sau, đè số máy kia vừa ghi mà không ai biết.
-- Nay: app gửi kèm số NGƯỜI DÙNG ĐÃ THẤY trong cột so_goc. Máy chủ khóa đơn, so với số đang có. Khác thì từ chối cả lệnh (HH86_DU_LIEU_DA_DOI), không ghi gì.
-- so_goc chỉ dùng để so: chốt a0_so_goc trả cột về trống trước khi ghi, nên bảng, nhật ký và bản sao lưu không bao giờ có giá trị ở cột này.
-- Không gửi so_goc (app cũ) thì ghi như trước. Không đổi công thức tiền, không đổi quyền, không sửa dữ liệu đang có.
--
-- Đơn (orders, order_lines, order_line_costs, delivery_reversals): một đối tượng, chỉ so các khóa có gửi:
--   tong         tiền của đơn (grand_total)          chiet_khau   chiết khấu            cuoc        cước giao (shipping_cost)
--   ngay         ngày giao (delivery_on)             ly_do_ngay   lý do đổi ngày giao   trang_thai  trạng thái đơn
--   dong         đủ mọi dòng còn trong đơn: [{"id", "sku", "qty", "goods"}]; qty, goods gồm cả điều chỉnh đã duyệt và đang chờ duyệt, cùng cách tính với
--                base_qty, base_goods của order_adjustments (20261220200000)
--   gia_von      đủ mọi dòng còn trong đơn: {"mã dòng": giá vốn đang dùng của dòng (không kể giá vốn ghi cho điều chỉnh) hoặc null}; chỉ chủ gửi được
-- Đối chiếu nợ (balance_checks): {"no": số nợ đang hiện}.
alter table public.orders add column so_goc jsonb;
alter table public.order_lines add column so_goc jsonb;
alter table public.order_line_costs add column so_goc jsonb;
alter table public.delivery_reversals add column so_goc jsonb;
alter table public.balance_checks add column so_goc jsonb;
comment on column public.orders.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.order_lines.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.order_line_costs.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.delivery_reversals.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';
comment on column public.balance_checks.so_goc is 'Số nợ người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';

-- So một đơn với số đã thấy. Nơi gọi đã khóa dòng đơn hàng (orders), nên hai lần ghi có gửi số gốc trên cùng một đơn luôn lần lượt.
create or replace function private.don_khop(p_order uuid, p jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('tong', 'chiet_khau', 'cuoc', 'ngay', 'ly_do_ngay', 'trang_thai', 'dong', 'gia_von'))
     or (p ? 'dong' and jsonb_typeof(p -> 'dong') <> 'array') or (p ? 'gia_von' and jsonb_typeof(p -> 'gia_von') <> 'object') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  select * into o from public.orders x where x.id = p_order;
  if (p ? 'tong' and (p ->> 'tong')::bigint is distinct from o.grand_total)
     or (p ? 'chiet_khau' and (p ->> 'chiet_khau')::bigint is distinct from o.discount_total)
     or (p ? 'cuoc' and (p ->> 'cuoc')::bigint is distinct from o.shipping_cost)
     or (p ? 'ngay' and (p ->> 'ngay')::date is distinct from o.delivery_on)
     or (p ? 'ly_do_ngay' and coalesce(p ->> 'ly_do_ngay', '') <> coalesce(o.delivery_date_reason, ''))
     or (p ? 'trang_thai' and p ->> 'trang_thai' is distinct from o.status) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'dong' and exists (
       select 1 from (select l.id, l.sku, l.qty_ordered + coalesce(a.q, 0) as qty, l.line_amount + coalesce(a.g, 0) as goods
                        from public.order_lines l
                        left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                                            where x.order_line_id = l.id and x.status in ('approved', 'pending')) a on true
                       where l.order_id = p_order and l.removed_at is null) l
         full join (select (e ->> 'id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'goods')::numeric as goods
                      from jsonb_array_elements(p -> 'dong') e) e on e.id = l.id
        where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty is distinct from e.qty or l.goods is distinct from e.goods) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'gia_von' then
    -- Giá vốn chỉ chủ thấy: người khác không dò được bằng cách gửi số đoán.
    if not private.has_role('owner') then
      raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
    end if;
    if exists (select 1 from (select l.id, (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as gia
                                from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                 full join (select g.key::uuid as id, (g.value #>> '{}')::bigint as gia from jsonb_each(p -> 'gia_von') g) e on e.id = l.id
                where l.id is null or e.id is null or l.gia is distinct from e.gia) then
      raise exception 'HH86_DU_LIEU_DA_DOI';
    end if;
  end if;
end $$;

-- Chốt chạy trước mọi chốt khác của bảng, và trước bước kiểm quyền thêm dòng (RLS): tự kiểm đúng quy tắc thêm dòng rồi mới so, để người không có quyền
-- chỉ nhận lỗi quyền, không biết số đúng hay sai. Lệnh sửa thì RLS đã lọc dòng từ trước.
create or replace function private.so_goc_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare oid uuid; p jsonb := new.so_goc; duoc boolean := true;
begin
  new.so_goc := null;
  if tg_table_name = 'orders' then
    if tg_op = 'INSERT' then return new; end if;   -- đơn mới chưa có số gốc nào
    oid := old.id;
  elsif tg_table_name = 'order_lines' then
    oid := case when tg_op = 'UPDATE' then old.order_id else new.order_id end;
    duoc := private.has_role('owner') or (private.has_role('sales') and private.can_see_order(oid));
  elsif tg_table_name = 'order_line_costs' then
    select l.order_id into oid from public.order_lines l where l.id = new.order_line_id;
    duoc := private.has_role('owner');
  else
    oid := new.order_id;
    duoc := private.has_role('owner') or (private.has_role('sales') and private.can_see_order(oid));
  end if;
  if not coalesce(duoc, false) then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  perform 1 from public.orders o where o.id = oid for update;
  -- Hủy giao thì số điều chỉnh cũng nằm trong tổng; điều chỉnh khóa dòng hàng. Giá vốn: app cũ ghi giá vốn chỉ chạm dòng hàng.
  if tg_table_name in ('order_line_costs', 'delivery_reversals') then
    perform private.lock_order_lines(oid);
  end if;
  perform private.don_khop(oid, p);
  return new;
end $$;
create trigger a0_so_goc before insert or update on public.orders for each row when (new.so_goc is not null) execute function private.so_goc_check();
create trigger a0_so_goc before insert or update on public.order_lines for each row when (new.so_goc is not null) execute function private.so_goc_check();
create trigger a0_so_goc before insert or update on public.order_line_costs for each row when (new.so_goc is not null) execute function private.so_goc_check();
create trigger a0_so_goc before insert or update on public.delivery_reversals for each row when (new.so_goc is not null) execute function private.so_goc_check();

-- Đối chiếu nợ: chạy SAU chốt c_guard, so với đúng số nợ c_guard vừa tính (balance_app).
create or replace function private.balance_so_goc() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p jsonb := new.so_goc;
begin
  new.so_goc := null;
  if not (private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_customer(new.customer_id))) then
    raise exception 'new row violates row-level security policy for table "balance_checks"' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or not p ? 'no' then
    raise exception 'HH86_BAD_INPUT';
  end if;
  if (p ->> 'no')::numeric is distinct from new.balance_app then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  return new;
end $$;
create trigger d_so_goc before insert on public.balance_checks for each row when (new.so_goc is not null) execute function private.balance_so_goc();

revoke all on function private.don_khop(uuid, jsonb), private.so_goc_check(), private.balance_so_goc() from public, anon, authenticated;

-- Trả hàng: nay so số gốc như Giao thiếu, khi app có gửi. Chép nguyên hàm của 20261222900000, chỉ thêm loại 'return' (không có req_id: hàm hh86_ghi_tra_hang
-- tự giữ mã lần ghi). App cũ không gửi số gốc khi trả hàng thì bỏ qua như trước.
create or replace function private.adjustments_base_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  oid   uuid;
  hit   boolean := false;
  cur_q numeric;
  cur_g bigint;
begin
  if new.kind = 'return' then
    if new.base_qty is null and new.base_goods is null then return new; end if;
  elsif new.req_id is null or new.kind not in ('entry_fix', 'short', 'wrong_item', 'price_change') then return new; end if;
  if not (private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_line(new.order_line_id))) then
    raise exception 'new row violates row-level security policy for table "order_adjustments"' using errcode = '42501';
  end if;
  if new.req_id is not null then
    perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
    -- Bản ghi đầu của một lần gửi đánh dấu mã trong giao dịch; các bản ghi sau của cùng lần gửi không bị coi là "đã có".
    if coalesce(current_setting('hh86.adj_req', true), '') <> new.req_id::text then
      if exists (select 1 from public.order_adjustments x where x.req_id = new.req_id) then
        select true into hit from public.order_adjustments x
         where x.req_id = new.req_id and x.order_line_id = new.order_line_id and x.kind = new.kind and x.qty_change = new.qty_change
           and (new.sku is null or x.sku = new.sku) and (new.unit_price is null or x.unit_price = new.unit_price)
           and (new.goods_change is null or x.goods_change = new.goods_change) and private.same_text(x.reason, new.reason)
           and x.nguon is not distinct from new.nguon
         limit 1;
        if coalesce(hit, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
        raise exception 'HH86_REQ_ID_CONFLICT';
      end if;
      perform set_config('hh86.adj_req', new.req_id::text, true);
    end if;
  end if;
  if new.base_qty is null or new.base_goods is null then raise exception 'HH86_BAD_INPUT'; end if;
  select l.order_id into oid from public.order_lines l where l.id = new.order_line_id;
  if oid is null then raise exception 'HH86_BAD_INPUT'; end if;
  perform private.lock_order_lines(oid);
  select l.qty_ordered + coalesce(a.q, 0), l.line_amount + coalesce(a.g, 0) into cur_q, cur_g
    from public.order_lines l
    left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                        where x.order_line_id = l.id and x.status in ('approved', 'pending')
                          and (new.req_id is null or x.req_id is distinct from new.req_id)) a on true
   where l.id = new.order_line_id;
  if cur_q <> new.base_qty or cur_g <> new.base_goods then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  return new;
end $$;

-- Hai hàm dưới thêm tham số số gốc ở cuối, mặc định trống: app cũ gọi như trước. Phải bỏ bản cũ rồi tạo lại (để hai bản cùng tên thì lệnh gọi của app cũ thành
-- mơ hồ). Nội dung hàm chép nguyên từ 20261219300000 và 20261218400000, chỉ thêm phần chuyển số gốc cho chốt so.
drop function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb);
create function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                         p_status text, p_ship jsonb, p_base_qty numeric default null, p_base_goods bigint default null)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  a   public.order_adjustments;
  st  text;
  oid uuid;
begin
  -- Codex 70a3fe3 lỗi 8: số lượng chuẩn hóa về 3 chữ số thập phân (như cột numeric(12, 3)) TRƯỚC khi so với lần ghi trước và khi ghi.
  p_qty := round(p_qty, 3);
  -- Hai lần gửi cùng mã cùng lúc: lần sau chờ lần trước xong rồi mới kiểm mã (thấy dòng đã có, trả kết quả cũ).
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_id::text));
  select * into a from public.order_adjustments x where x.id = p_id;
  if found then
    if a.order_line_id is distinct from p_line or a.kind <> 'return' or a.qty_change <> -abs(p_qty)
       or a.reason is distinct from p_reason or a.reason_code is distinct from p_code
       or not private.same_ship(p_ship, p_id, null) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', a.status, 'repeat', true);
  end if;
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status, base_qty, base_goods)
  values (p_id, p_line, 'return', -abs(p_qty), p_reason, p_code, coalesce(p_status, 'pending'), p_base_qty, p_base_goods)
  returning status into st;
  if p_ship is not null then
    select l.order_id into oid from public.order_lines l where l.id = p_line;
    insert into public.return_shippings (order_id, adjustment_id, payer_case, amount, method, note)
    values (oid, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;

drop function public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb);
create function public.hh86_ghi_huy_giao(p_id uuid, p_order uuid, p_kind text, p_reason text, p_code text,
                                         p_cancel_kind text, p_status text, p_ship jsonb, p_so_goc jsonb default null)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  d   public.delivery_reversals;
  st  text;
  cid uuid;
begin
  -- Hai lần gửi cùng mã cùng lúc: lần sau chờ lần trước xong rồi mới kiểm mã (thấy dòng đã có, trả kết quả cũ).
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_id::text));
  select * into d from public.delivery_reversals x where x.id = p_id;
  if found then
    if d.order_id is distinct from p_order or d.kind is distinct from p_kind
       or d.reason is distinct from p_reason or d.reason_code is distinct from p_code
       or d.cancel_kind is distinct from (case when p_kind = 'cancel_order' then p_cancel_kind end)
       or not private.same_ship(p_ship, null, p_id) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', d.status, 'repeat', true);
  end if;
  select o.customer_id into cid from public.orders o where o.id = p_order;
  insert into public.delivery_reversals (id, order_id, customer_id, kind, reason, reason_code, cancel_kind, status, so_goc)
  values (p_id, p_order, cid, p_kind, p_reason, p_code, case when p_kind = 'cancel_order' then p_cancel_kind end, coalesce(p_status, 'pending'), p_so_goc)
  returning status into st;
  if p_ship is not null then
    insert into public.return_shippings (order_id, reversal_id, payer_case, amount, method, note)
    values (p_order, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;
revoke all on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint),
  public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint),
  public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb, jsonb) to authenticated;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261227200000', 'ma_lan_ghi_cuoc_hang_ve', $hh86_mig$-- Mã lần ghi cho Cước gửi/hoàn và Hàng hoàn về (chủ DUYỆT 27/12/2026, mục A5 và B12 trong docs/plan.md).
-- Lỗi: ghi cước mất phản hồi (504) rồi ghi lại thì thành hai dòng, chi phí và nợ phí tính hai lần. Hàng hoàn về ghi trùng thì kho cộng hai lần.
-- Nay, như khoản thu và chi phí (20261218100000, 20261218400000, 20261220100000):
--   1. req_id: gửi lại cùng mã, cùng nội dung thì HH86_REQ_ID_DONE, không ghi thêm; khác nội dung thì HH86_REQ_ID_CONFLICT;
--   2. riêng hàng hoàn về: cùng đơn, cùng dòng hàng, cùng số lượng, cùng tình trạng với một dòng còn hiệu lực ghi trong 30 phút thì HH86_NGHI_TRUNG kèm thời điểm
--      và số lượng của dòng cũ; app hỏi lại, "Vẫn ghi" thì gửi cùng mã với dup_ok = true.
-- Không gửi req_id (app cũ; cước ghi kèm trong hàm trả hàng, hủy giao vốn đã có mã riêng) thì ghi như trước.
alter table public.return_shippings add column req_id uuid;
alter table public.return_shippings add constraint return_shippings_req_id_key unique (req_id);
alter table public.returned_goods add column req_id uuid;
alter table public.returned_goods add constraint returned_goods_req_id_key unique (req_id);
alter table public.returned_goods add column dup_ok boolean not null default false;
comment on column public.return_shippings.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
comment on column public.returned_goods.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
comment on column public.returned_goods.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';

-- returned_goods cấp quyền theo từng cột (20261211100000): hai cột mới phải cấp riêng. Ai đọc, ai ghi được dòng nào vẫn theo RLS như trước.
grant select (req_id, dup_ok), insert (req_id, dup_ok) on public.returned_goods to authenticated;

create or replace function private.req_hoan_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare hit boolean; same boolean; old_row record;
begin
  -- Chốt này chạy trước bước kiểm quyền thêm dòng (RLS): chỉ chủ ghi, người khác chỉ nhận lỗi quyền, không biết mã đã có hay chưa.
  if not private.has_role('owner') then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
  if tg_table_name = 'return_shippings' then
    select true, x.order_id = new.order_id and x.payer_case = new.payer_case and x.amount is not distinct from new.amount and x.method is not distinct from new.method
                 and x.adjustment_id is not distinct from new.adjustment_id and x.reversal_id is not distinct from new.reversal_id and private.same_text(x.note, new.note)
      into hit, same from public.return_shippings x where x.req_id = new.req_id;
  else
    select true, x.order_id = new.order_id and x.order_line_id = new.order_line_id and x.adjustment_id is not distinct from new.adjustment_id
                 and x.reversal_id is not distinct from new.reversal_id and x.qty = new.qty and x.condition = new.condition
                 and x.payer is not distinct from new.payer and private.same_text(x.note, new.note)
      into hit, same from public.returned_goods x where x.req_id = new.req_id;
  end if;
  if coalesce(hit, false) then
    if coalesce(same, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
    raise exception 'HH86_REQ_ID_CONFLICT';
  end if;
  if tg_table_name = 'return_shippings' then return new; end if;
  -- Khóa theo đơn: hai lần ghi cùng lúc lần lượt kiểm, lần sau thấy lần trước.
  perform pg_advisory_xact_lock(hashtext('hh86_nghi_trung'), hashtext('r' || new.order_id::text));
  if new.dup_ok then return new; end if;
  select x.created_at as at, x.qty into old_row from public.returned_goods x
   where x.order_id = new.order_id and x.order_line_id = new.order_line_id and x.qty = new.qty and x.condition = new.condition and x.voided_at is null
     and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  if old_row.at is not null then
    raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('at', old_row.at, 'qty', old_row.qty, 'kind', 'returned')::text;
  end if;
  return new;
end $$;
revoke all on function private.req_hoan_first() from public, anon, authenticated;
create trigger a0_req_id_first before insert on public.return_shippings for each row when (new.req_id is not null) execute function private.req_hoan_first();
create trigger a0_req_id_first before insert on public.returned_goods for each row when (new.req_id is not null) execute function private.req_hoan_first();
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261227300000', 'kho_ncc_so_goc', $hh86_mig$-- Kho và NCC: so số người dùng đã thấy trước khi ghi đè giá; giao thẳng không bỏ sót dòng (chủ DUYỆT 27/12/2026, mục A3, B1, B2 trong docs/plan.md).
-- Ba hàm dưới chép nguyên từ 20261222800000, 20261222900000, 20261222950000, chỉ thêm phần nêu ở từng mục. Không đổi công thức, không đổi quyền.

-- 1. Giá lô: p_seen {"gia": giá đang hiện hoặc null}. Máy khác vừa đổi giá thì từ chối (HH86_STOCK_COST_CHANGED kèm giá mới), không đè.
drop function public.hh86_kho_sua_gia_lo(uuid, uuid, bigint, text);
create function public.hh86_kho_sua_gia_lo(p_op uuid, p_lot uuid, p_cost bigint, p_note text default null, p_seen jsonb default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('gia', p_lot::text, p_cost::text, p_note); l public.stock_lots; cu bigint;
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  select * into l from public.stock_lots x where x.id = p_lot;
  if not found then
    raise exception 'HH86_STOCK_LOT';
  end if;
  perform private.stock_lock(l.sku);
  if p_cost is null or p_cost < 0 then
    raise exception 'HH86_STOCK_COST';
  end if;
  select c.unit_cost into cu from public.stock_lot_costs c where c.lot_id = p_lot order by c.id desc limit 1;
  if p_seen is not null and (p_seen ->> 'gia')::bigint is distinct from cu then
    raise exception 'HH86_STOCK_COST_CHANGED' using detail = json_build_object('gia', cu)::text;
  end if;
  -- Lô chưa có giá thì ghi lần đầu không cần lý do; đổi giá đã có thì phải có.
  insert into public.stock_lot_costs (lot_id, unit_cost, note, op_id, op_hash)
  values (p_lot, p_cost, private.stock_text(p_note, 500,
            case when exists (select 1 from public.stock_lot_costs c where c.lot_id = p_lot) then 'HH86_STOCK_REASON' end), p_op, h);
  return private.stock_result(p_op, false);
end $$;

-- 2. Giá hàng xưởng giao nhầm: p_seen {"gia": giá đang hiện hoặc null}, như giá lô. So trước khi đòi lý do, để báo đúng việc: giá vừa có ở máy khác.
drop function public.hh86_ncc_gia(uuid, bigint, bigint, text);
create function public.hh86_ncc_gia(p_op uuid, p_item bigint, p_cost bigint, p_note text default null, p_seen jsonb default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.supplier_hash('gia', p_item::text, p_cost::text, p_note); i public.supplier_items; nt text; cu bigint;
begin
  select * into i from public.supplier_items x where x.id = p_item;
  if private.supplier_begin(p_op, h) then return private.supplier_result(p_op, i.supplier_id, true); end if;
  if i.id is null or i.root_id is not null then
    raise exception 'HH86_NCC_ITEM';
  end if;
  if p_cost is null or p_cost < 0 or p_cost >= 1000000000 then
    raise exception 'HH86_NCC_AMOUNT';
  end if;
  -- Dòng đơn trước, rồi NCC, rồi món: cùng thứ tự với lúc sửa đơn. Khóa món trước thì khóa chết với người đang khai giao nhầm trên dòng đơn đó, vì
  -- dòng giá mới cũng cần dòng đơn (khóa ngoại) (Codex soát 7334225 mục 6).
  perform 1 from public.order_lines x where x.id = i.order_line_id for key share;
  perform private.supplier_lock(i.supplier_id);
  perform 1 from public.supplier_items x where x.id = p_item for update;
  select x.unit_cost into cu from public.supplier_items x where x.root_id = p_item and x.unit_cost is not null order by x.id desc limit 1;
  if p_seen is not null and (p_seen ->> 'gia')::bigint is distinct from cu then
    raise exception 'HH86_NCC_COST_CHANGED' using detail = json_build_object('gia', cu)::text;
  end if;
  nt := private.supplier_text(p_note, 500, case when cu is not null then 'HH86_NCC_REASON' end);
  insert into public.supplier_items (op_id, op_hash, root_id, supplier_id, order_line_id, delivery_no, sku, unit_cost, note)
  values (p_op, h, p_item, i.supplier_id, i.order_line_id, i.delivery_no, i.sku, p_cost, nt);
  perform private.supplier_item_sync(i.supplier_id, p_item, p_op, h, nt);
  return private.supplier_result(p_op, i.supplier_id, false);
end $$;

-- 3. Giao thẳng: mỗi dòng của sản phẩm có theo dõi kho phải được nói rõ lấy ở đâu: có trong p_lines (xưởng giao), hoặc dòng đó trong p_seen có "kho": true (người dùng
-- đã chọn lấy từ kho). Không nói gì thì từ chối HH86_STOCK_SOURCE, không lặng lẽ trừ kho.
create or replace function public.hh86_kho_giao_thang(p_op uuid, p_order uuid, p_lines jsonb, p_seen jsonb, p_note text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare h text := private.stock_hash('giao_thang', p_order::text, p_lines::text, p_seen::text, p_note); nt text; o public.orders; no smallint; x record; lid uuid; td date := private.vn_today();
begin
  if private.stock_begin(p_op, h) then return private.stock_result(p_op, true); end if;
  nt := private.stock_text(p_note, 500, null);
  -- So theo mã uuid, không theo chữ: cùng một dòng viết hoa và viết thường vẫn là một dòng (Codex soát 7334225 mục 3).
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0
     or (select count(distinct (e ->> 'line_id')::uuid) <> count(*) from jsonb_array_elements(p_lines) e) then
    raise exception 'HH86_STOCK_ROWS';
  end if;
  select * into o from public.orders y where y.id = p_order for update;
  if o.id is null or o.status not in ('draft', 'confirmed') then
    raise exception 'HH86_STOCK_ORDER';
  end if;
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
  if jsonb_typeof(p_seen -> 'lines') is distinct from 'array' or (p_seen ->> 'total')::numeric is distinct from o.grand_total
     or exists (select 1 from (select l.id, l.sku, l.qty_ordered, l.unit_price from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                  full join (select (e ->> 'line_id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'price')::numeric as price
                               from jsonb_array_elements(case when jsonb_typeof(p_seen -> 'lines') = 'array' then p_seen -> 'lines' end) e) e on e.id = l.id
                 where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty_ordered is distinct from e.qty or l.unit_price is distinct from e.price) then
    raise exception 'HH86_STOCK_ORDER_CHANGED';
  end if;
  if exists (select 1 from public.order_lines l join public.stock_products s on s.sku = l.sku
              where l.order_id = p_order and l.removed_at is null
                and not exists (select 1 from jsonb_array_elements(p_lines) e where (e ->> 'line_id')::uuid = l.id)
                and not exists (select 1 from jsonb_array_elements(p_seen -> 'lines') e where (e ->> 'line_id')::uuid = l.id and e -> 'kho' = 'true')) then
    raise exception 'HH86_STOCK_SOURCE';
  end if;
  perform private.stock_order_lock(p_order, array(select (e ->> 'supplier_id')::uuid from jsonb_array_elements(p_lines) e));
  no := private.stock_delivery_no(p_order);
  for x in select (e ->> 'line_id')::uuid as line_id, (e ->> 'cost')::bigint as cost, (e ->> 'expires_on')::date as exp, (e ->> 'supplier_id')::uuid as ncc, l.sku, l.qty_ordered,
                  s.sku as co_kho from jsonb_array_elements(p_lines) e
             left join public.order_lines l on l.id = (e ->> 'line_id')::uuid and l.order_id = p_order and l.removed_at is null
             left join public.stock_products s on s.sku = l.sku order by l.sku collate "C", l.id loop
    if x.sku is null then
      raise exception 'HH86_STOCK_LINE';
    end if;
    if x.co_kho is null then
      raise exception 'HH86_STOCK_OFF';
    end if;
    if x.cost is null or x.cost < 0 then
      raise exception 'HH86_STOCK_COST';
    end if;
    if x.exp < td then
      raise exception 'HH86_STOCK_EXPIRY';
    end if;
    insert into public.stock_lots (sku, source, received_on, expires_on, note, order_line_id, delivery_no, supplier_id)
    values (x.sku, 'direct', td, x.exp, nt, x.line_id, no, private.stock_supplier(x.ncc)) returning id into lid;
    insert into public.stock_lot_costs (lot_id, unit_cost, op_id, op_hash) values (lid, x.cost, p_op, h);
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) values (p_op, h, 'direct_in', td, x.sku, lid, x.qty_ordered, nt);
  end loop;
  -- Như nút Đã giao: ngày giao là hôm nay; đơn giao lại sau "Đưa về chưa giao" thì orders_before tự tính ngày.
  update public.orders set status = 'delivered', delivery_on = case when private.order_was_undone(p_order) then delivery_on else td end where id = p_order;
  return private.stock_result(p_op, false);
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('hh86_kho_sua_gia_lo', 'hh86_ncc_gia') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228000000', 'chuyen_kg_khong_theo_thu_tu', $hh86_mig$-- Chuyển kg giữa hai dòng cùng giá: tiền không phụ thuộc thứ tự bản ghi (Codex soát 9cd7d82..14db74e lỗi 1, chủ DUYỆT sửa 27/12/2026).
-- Quy tắc KHÔNG đổi (cách 1, chủ DUYỆT 24/12/2026): cùng đơn, cùng lần gửi, cùng sản phẩm, cùng đơn giá thì tiền phần thêm = đúng tiền phần bớt.
-- Vì sao sai: tiền tính lúc từng bản ghi được thêm (trước khi ghi). Phần thêm nằm trước phần bớt trong cùng câu lệnh thì chưa thấy phần bớt,
-- nên tính theo giá thực của dòng nhận.
-- Cách sửa: ghi (hoặc duyệt) xong cả câu lệnh thì tính lại phần thêm của những lần chuyển trong câu đó, khi đã thấy đủ phần bớt, TRƯỚC khi tiền dư, kho,
-- nhà cung cấp chạy. Đã đúng sẵn (app gửi phần bớt trước) thì không ghi gì thêm. Nhiều phần thêm cùng nhận một phần bớt: chia theo thứ tự dòng trong đơn.
-- KHÔNG tính lại lần ghi nào có trước tệp này. Không thêm bảng, cột, quyền. Chỉ dùng hàm có trước phần kho; có kho thì sửa thêm hai chốt kho, NCC.
--
-- hh86.adj_den: chỉ có giá trị trong lúc private.adjust_pool_settle đang tính lại một bản ghi: giờ có hiệu lực của bản ghi đó ('infinity' nếu đang chờ duyệt).

-- 1. Phần chuyển, khi đã thấy cả lần gửi: mọi phần bớt; phần thêm đứng trước là phần thêm ở dòng đứng trước trong đơn, cùng dòng thì ghi trước ----------
create function private.adjust_add_before(p_id uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(x.qty_change), 0) from public.order_adjustments p join public.order_lines m on m.id = p.order_line_id
    join public.order_lines l on l.order_id = m.order_id join public.order_adjustments x on x.order_line_id = l.id
   where p.id = p_id and x.kind = 'entry_fix' and x.qty_change > 0 and x.status = p.status and x.id <> p.id
     and x.created_at = p.created_at and x.created_by is not distinct from p.created_by and x.sku = p.sku and x.unit_price = p.unit_price
     and (l.created_at, l.id, coalesce(x.approved_at, x.created_at), x.id) < (m.created_at, m.id, coalesce(p.approved_at, p.created_at), p.id) $$;

-- 2. Tính lại các lần chuyển của câu lệnh vừa ghi ------------------------------------------------------------------------------
create function private.adjust_pool_settle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k record; a public.order_adjustments; am record; net bigint; cum bigint; thu bigint; bp integer; doi boolean; lan integer; tu timestamptz;
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then
    return null;
  end if;
  for k in select distinct l.order_id, n.created_at, n.created_by, n.sku, n.unit_price, n.status from new_rows n join public.order_lines l on l.id = n.order_line_id
            where n.kind = 'entry_fix' and n.status in ('approved', 'pending')
              and exists (select 1 from public.order_adjustments t join public.order_lines tl on tl.id = t.order_line_id join public.order_adjustments b on b.order_line_id <> t.order_line_id
                            join public.order_lines bl on bl.id = b.order_line_id and bl.order_id = tl.order_id
                           where tl.order_id = l.order_id and t.kind = 'entry_fix' and b.kind = 'entry_fix' and t.qty_change > 0 and b.qty_change < 0
                             and (t.created_at, t.sku, t.unit_price, t.status) = (n.created_at, n.sku, n.unit_price, n.status) and t.created_by is not distinct from n.created_by
                             and (b.created_at, b.sku, b.unit_price, b.status) = (n.created_at, n.sku, n.unit_price, n.status) and b.created_by is not distinct from n.created_by) loop
    lan := 0; tu := 'infinity';
    loop
      doi := false; lan := lan + 1;
      if lan > 20 then   -- thêm bớt chéo nhau không ra được một số chắc chắn: từ chối cả lần ghi, không đoán
        raise exception 'HH86_ADJUST_GROUP_ORDER' using hint = 'Có cả bớt và thêm chéo nhau trong một lần gửi nên không xác định được số tiền. Tách thành từng lần.';
      end if;
      -- Phần bớt chỉ phải xem lại khi cùng dòng đó cũng có phần thêm trong lần gửi này.
      for a in select x.* from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
                where l.order_id = k.order_id and x.kind = 'entry_fix' and (x.created_at, x.sku, x.unit_price, x.status) = (k.created_at, k.sku, k.unit_price, k.status)
                  and x.created_by is not distinct from k.created_by
                  and (x.qty_change > 0 or exists (select 1 from public.order_adjustments y where y.order_line_id = x.order_line_id and y.kind = 'entry_fix' and y.qty_change > 0
                         and (y.created_at, y.sku, y.unit_price, y.status) = (x.created_at, x.sku, x.unit_price, x.status) and y.created_by is not distinct from x.created_by))
                order by (x.qty_change > 0), l.created_at, l.id, coalesce(x.approved_at, x.created_at), x.id loop
        perform set_config('hh86.adj_den', case when a.status = 'approved' then a.approved_at::text else 'infinity' end, true);
        select * into a from public.order_adjustments x where x.id = a.id;
        select * into am from private.adjust_amounts(a);
        if am.goods is distinct from a.goods_change then
          tu := least(tu, a.approved_at);
          update public.order_adjustments set goods_change = am.goods, surcharge_change = case when a.status = 'approved' then a.surcharge_change else am.surcharge end where id = a.id;
          doi := true;
        end if;
        perform set_config('hh86.adj_den', '', true);
      end loop;
      exit when not doi;
    end loop;
    -- Thu thêm: cộng dồn trên tiền hàng ròng theo thứ tự có hiệu lực, đúng công thức của private.adjust_amounts, từ bản ghi đầu tiên có tiền hàng đổi.
    if tu < 'infinity' then
      select o.surcharge_bp, o.goods_total, o.surcharge_total into bp, net, cum from public.orders o where o.id = k.order_id;
      for a in select x.* from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id where l.order_id = k.order_id and x.status = 'approved'
                order by coalesce(x.approved_at, x.created_at), x.created_at, x.id loop
        thu := a.surcharge_change;
        if a.approved_at >= tu then
          thu := private.surcharge_of(net + a.goods_change, bp) - private.surcharge_of(net, bp);
          if a.goods_change < 0 and (net + a.goods_change <= 0 or cum + thu < 0) then thu := -greatest(cum, 0); end if;
          if thu <> a.surcharge_change then
            perform set_config('hh86.adj_den', a.approved_at::text, true);
            update public.order_adjustments set surcharge_change = thu where id = a.id;
            perform set_config('hh86.adj_den', '', true);
          end if;
        end if;
        net := net + a.goods_change; cum := cum + thu;
      end loop;
    end if;
  end loop;
  return null;
end $$;
-- Tên bắt đầu bằng "b_": chạy trước mọi chốt theo câu lệnh khác (kiểm tiền âm, tiền dư, kho, nhà cung cấp), sau nhật ký.
create trigger b_pool_ins after insert on public.order_adjustments referencing new table as new_rows for each statement execute function private.adjust_pool_settle();
create trigger b_pool_upd after update on public.order_adjustments referencing new table as new_rows for each statement execute function private.adjust_pool_settle();
revoke all on function private.adjust_add_before(uuid) from public, anon, authenticated;
revoke all on function private.adjust_pool_settle() from public, anon, authenticated;

-- 3. Sửa đúng chỗ trong các hàm đang có; không thấy đúng một chỗ thì dừng, không áp gì ----------------------------------------------
do $mig$
declare
  x text[]; s text;
  sua text[] := array[
    -- phần chuyển: đang tính lại thì thấy cả lần gửi
    ['private.fix_pool(public.order_adjustments)', $a$  t := least(p_new.qty_change, greatest(qm - qp, 0));$a$,
     $b$  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then
    select coalesce(sum(-x.qty_change), 0), coalesce(sum(-x.goods_change), 0), private.adjust_add_before(p_new.id) into qm, gm, qp
      from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
     where l.order_id = (select l2.order_id from public.order_lines l2 where l2.id = p_new.order_line_id) and x.order_line_id <> p_new.order_line_id and x.kind = 'entry_fix' and x.qty_change < 0
       and x.status = p_new.status and x.created_at = p_new.created_at and x.created_by is not distinct from p_new.created_by and x.sku = p_new.sku and x.unit_price = p_new.unit_price;
  end if;
  t := least(p_new.qty_change, greatest(qm - qp, 0));$b$],
    -- mức giá của dòng: đang tính lại thì chỉ tới ngay trước bản ghi đó
    ['private.sku_replay_x(uuid, text, uuid, numeric, bigint, uuid)', $a$x.status = 'approved' and x.id is distinct from p_self
$a$, $b$x.status = 'approved' and x.id is distinct from p_self
              and (den is null or coalesce(x.approved_at, x.created_at) < den)
$b$],
    ['private.sku_replay_x(uuid, text, uuid, numeric, bigint, uuid)', $a$  lval bigint;
begin$a$, $b$  lval bigint;
  den  timestamptz := nullif(current_setting('hh86.adj_den', true), '')::timestamptz;   -- chỉ có khi đang tính lại lần chuyển
begin$b$],
    -- chốt sửa: bản ghi đã duyệt vẫn khóa; chỉ chính bước tính lại (chạy bên trong chốt) được đổi hai cột tiền
    ['private.adjustments_before()', $a$  -- UPDATE: chỉ được duyệt hoặc từ chối một điều chỉnh đang chờ.
$a$, $b$  if pg_trigger_depth() > 1 and coalesce(current_setting('hh86.adj_den', true), '') <> '' and private.only_changed(to_jsonb(old), to_jsonb(new), array['goods_change', 'surcharge_change']) then
    return new;
  end if;
  -- UPDATE: chỉ được duyệt hoặc từ chối một điều chỉnh đang chờ.
$b$],
    -- việc làm theo sau: đang tính lại thì chưa làm, chờ cả câu lệnh xong
    ['private.adjustments_release()', $a$
begin
$a$, $b$
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then return null; end if;   -- đang tính lại lần chuyển
$b$],
    ['private.order_net_check()', $a$
begin
$a$, $b$
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then return null; end if;   -- đang tính lại lần chuyển
$b$],
    ['private.stock_on_adjustment()', $a$
begin
$a$, $b$
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then return null; end if;   -- đang tính lại lần chuyển
$b$],
    ['private.supplier_on_adjustment()', $a$
begin
$a$, $b$
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then return null; end if;   -- đang tính lại lần chuyển
$b$],
    -- phiếu: chia đổi giá, chiết khấu của phần chuyển theo cùng thứ tự
    ['private.phieu_replay(uuid)', $a$               coalesce(sum(mq[i]) filter (where mq[i] > 0), 0)
$a$, $b$               private.adjust_add_before(a.id)
$b$]];
begin
  foreach x slice 1 in array sua loop
    continue when to_regprocedure(x[1]) is null and x[1] ~ 'private\.(stock|supplier)_';   -- máy chủ chưa có phần kho
    s := replace(pg_get_functiondef(to_regprocedure(x[1])), chr(13), '');
    if (length(s) - length(replace(s, x[2], ''))) <> length(x[2]) then
      raise exception 'HH86_CHUYEN_KG: không thấy đúng một chỗ cần sửa trong %', x[1];
    end if;
    execute replace(s, x[2], x[3]);
  end loop;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228100000', 'tu_kiem_chuyen_kg', $hh86_mig$-- Tự kiểm mỗi đêm, điều A1 và LAI: bắt được lần chuyển kg giữa hai dòng ghi sai tiền vì thứ tự bản ghi (Codex soát 14db74e lỗi 1, chủ DUYỆT 27/12/2026).
-- Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(); phản hồi giữ nguyên dạng, phien_ban vẫn 2. Không đổi bảng, quyền, tiền.
--
-- 1. Phần thêm cùng nhận một phần bớt được chia theo thứ tự dòng trong đơn (20261228000000). Lần ghi trước tệp đó chia theo thứ tự duyệt: vẫn đúng.
-- 2. Trước đây số chỉ khớp công thức CŨ được cho qua khi trước đó chưa có số nào chỉ khớp công thức mới, nên có lần ghi sai lọt (thêm trước, bớt sau).
--    Nay phân biệt chắc bằng nhật ký: cột "nguon" của order_adjustments (20261222900000) lên máy chủ cùng lượt với quy tắc giá thực (20261224200000), nên bản ghi
--    mà nhật ký lúc duyệt đã có tên cột đó là ghi theo quy tắc mới, chỉ được khớp công thức mới. Bản ghi cũ hơn: như trước.
-- 3. Bản ghi đã duyệt chỉ được đổi tiền ngay trong giao dịch ghi hoặc duyệt nó (bước tính lại của máy chủ). Số sau khi đổi vẫn phải đúng công thức ở A1.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
$a$              tu_gt := 0; moi_gt := 0;
              if a.qm > 0 then
$a$,
$b$              for cach_gt in 1 .. 2 loop   -- 1: phần thêm chia theo thứ tự dòng trong đơn; 2: theo thứ tự duyệt (lần ghi trước 20261228000000)
              tu_gt := 0; moi_gt := 0;
              if a.qm > 0 and cach_gt = 1 then
                select coalesce(sum(y.qty_change), 0) into qp_gt
                  from public.order_adjustments y join public.order_lines yl on yl.id = y.order_line_id join public.order_lines al on al.id::text || ':' || a.sku = a.khoa
                 where yl.order_id = a.don and y.id <> a.id and y.kind = 'entry_fix' and y.status = 'approved' and y.qty_change > 0
                   and y.created_at = a.gui_luc and y.created_by is not distinct from a.gui_boi and y.sku = a.sku and y.unit_price = a.unit_price
                   and (yl.created_at, yl.id, coalesce(y.approved_at, y.created_at), y.id) < (al.created_at, al.id, coalesce(a.duyet_luc, a.gui_luc), a.id);
                tu_gt := least(a.qty_change, greatest(a.qm - qp_gt, 0));
                moi_gt := round(a.gm * (qp_gt + tu_gt) / a.qm) - round(a.gm * qp_gt / a.qm);
              elsif a.qm > 0 then
$b$,
$a$                moi_gt := moi_gt + round(con_gt * a.unit_price) - case when a.tien > 0 then round(round(con_gt * a.unit_price) * a.chia / a.tien) else 0 end;
              end if;
$a$,
$b$                moi_gt := moi_gt + round(con_gt * a.unit_price) - case when a.tien > 0 then round(round(con_gt * a.unit_price) * a.chia / a.tien) else 0 end;
              end if;
              exit when moi_gt = a.goods_change or a.qm is null;
              end loop;
$b$,
$a$b.qm, b.gm, x.id::text khoa_x,$a$,
$b$b.qm, b.gm, x.approved_at duyet_luc, x.id::text khoa_x,$b$,
$a$if a.goods_change = moi_gt then doi_gt := least(doi_gt, luc_gt); else so_cu_gt := so_cu_gt || luc_gt; end if;$a$,
$b$if a.goods_change = moi_gt then doi_gt := least(doi_gt, luc_gt);
            elsif exists (select 1 from public.audit_log h where h.id = luc_gt and h.new_data ? 'nguon') then n2 := n2 + 1;   -- ghi khi đã có quy tắc mới
            else so_cu_gt := so_cu_gt || luc_gt; end if;$b$,
$a$          ('LAI', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'goods_change', 'surcharge_change'], '{}', 'id', 'is not null', 'false'),$a$,
$b$          ('LAI', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'goods_change', 'surcharge_change'], '{}', 'id', 'is not null',
             -- máy chủ tính lại phần chuyển ngay trong giao dịch vừa ghi hoặc duyệt bản ghi đó
             $l$nk.o ->> 'status' = 'approved' and nk.o ->> 'kind' = 'entry_fix' and nk.o - array['goods_change', 'surcharge_change'] = nk.n - array['goods_change', 'surcharge_change']
                and exists (select 1 from public.audit_log p join public.audit_log q on q.id = nk.id and q.at = p.at where p.table_name = 'order_adjustments' and p.row_key = nk.row_key and p.id < nk.id
                              and p.new_data ->> 'status' = 'approved' and coalesce(p.old_data ->> 'status', '') <> 'approved')$l$),$b$];
begin
  for i in 0 .. 4 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228200000', 'kho_bu_dung_lo', $hh86_mig$-- Sửa đơn sau khi đã đếm kho: dòng bù giữ đúng lô (Codex soát 14db74e lỗi 2, chủ DUYỆT sửa 27/12/2026).
-- Quy tắc KHÔNG đổi (chủ DUYỆT 22/12/2026): đã đếm từ sau lần giao thì số đếm đã gồm phần đang sửa, nên có một dòng bù để tồn đứng yên.
-- Vì sao sai: hàng trả về đúng lô đã xuất, còn dòng bù lấy theo lô cũ trước, nên tổng đúng mà từng lô sai, kéo sai giá vốn đơn sau.
-- Cách sửa: 1. bớt hàng của đơn (giao thiếu, giao nhầm, sửa bớt, hủy vì hàng chưa đi, đưa về chưa giao): bù đúng những lô vừa nhận lại, kể cả phần chưa có lô.
--           2. thêm hàng cho đơn: xuất ngay ở lô vừa được bù. Cả hai: từng lô đứng yên, tồn tổng như trước nay.
-- Trả lời "Có, hàng về kho" vẫn gỡ đúng dòng bù đó, nên hàng về đúng lô đã xuất. Không thêm bảng, cột, quyền; không ghi lại dữ liệu cũ.
do $mig$
declare
  s text := replace(pg_get_functiondef('private.stock_order_sync(uuid, text, uuid)'::regprocedure), chr(13), '');
  c text[] := array[
$a$first_sale bigint; dem boolean;$a$, $b$first_sale bigint; moc bigint; dem boolean;$b$,
$a$      con := private.stock_order_give($a$, $b$      select coalesce(max(m.id), 0) into moc from public.stock_moves m where m.sku = r.sku;
      con := private.stock_order_give($b$,
$a$        perform private.stock_take(op, h, 'count', r.sku, q, null, null, p_source);
$a$, $b$        -- Bù đúng những lô vừa nhận lại (sản phẩm đang khóa nên các dòng sau mốc này là của chính lần trả đó).
        insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
        select op, h, 'count', private.vn_today(), r.sku, m.lot_id, -sum(m.qty), p_source
          from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id where m.sku = r.sku and m.id > moc
         group by m.lot_id, l.received_on, l.seq order by l.received_on, l.seq;
$b$,
$a$        if dem then
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (gen_random_uuid(), h, 'count', private.vn_today(), r.sku, private.stock_last_lot(r.sku), q, p_source);
$a$, $b$        lid := null;
        if dem then
          lid := private.stock_last_lot(r.sku);
          insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, source_id)
          values (gen_random_uuid(), h, 'count', private.vn_today(), r.sku, lid, q, p_source);
$b$,
$a$        perform private.stock_order_take(kd, r.line_id, no, p_source, r.sku, q,
          coalesce($a$, $b$        perform private.stock_order_take(kd, r.line_id, no, p_source, r.sku, q,
          case when lid is not null then array[lid] else coalesce($b$,
$a$and m.qty > 0 and m.tu_kho = r.kho), '{}'),
$a$, $b$and m.qty > 0 and m.tu_kho = r.kho), '{}') end,
$b$];
begin
  for i in 0 .. 5 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_KHO_BU_LO: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228250000', 'tu_kiem_kho_bu_lo', $hh86_mig$-- Tự kiểm mỗi đêm, điều B1: bắt được dòng bù kiểm đếm lấy nhầm lô (Codex soát 14db74e lỗi 2, chủ DUYỆT sửa 27/12/2026). Trước đây chỉ so tổng nên không thấy.
-- Căn cứ là chính sổ kho, không gọi hàm ghi: sửa đơn sau khi đếm thì từng lô phải đứng yên.
--   1. Bù trừ: mỗi lô trừ đúng số lô đó vừa nhận lại ở lần trả ngay trước. 2. Bù cộng: xuất ngay sau đó phải ở đúng lô vừa bù (trừ phần đã dùng trả cho hàng thiếu lô).
--   3. Đã trả lời "Có, hàng về kho": dòng bù phải gỡ hết ở TỪNG lô.
-- Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(); phản hồi giữ nguyên dạng, phien_ban vẫn 2. Phần kho chưa lên máy chủ nào trước tệp này nên không có dữ liệu cũ.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
$a$        -- ---- lần ghi đã bị bỏ
        bo as ($a$,
$b$        bu_lan as materialized (select mv.op_id, mv.sku, mv.source_id, min(mv.id) dau, sum(mv.sl) sl from mv
                                  where mv.kind = 'count' and mv.for_op is null and mv.counted_qty is null and mv.source_id is not null group by 1, 2, 3),
        bu_ke as materialized (   -- lần trả ngay trước dòng bù trừ, lần xuất ngay sau dòng bù cộng: cùng lần sửa đơn, cùng sản phẩm
          select b.*, k.op_id op_ke, k.id id_ke from bu_lan b left join lateral (
              select mv.op_id, mv.id from mv where mv.source_id = b.source_id and mv.sku = b.sku and mv.kind in ('sale_fix', 'sale_undo')
                 and case when b.sl < 0 then mv.id < b.dau and mv.sl > 0 else mv.id > b.dau and mv.sl < 0 end order by abs(mv.id - b.dau) limit 1) k on true),
        bu_lo as (   -- mỗi lô: dòng bù cộng với lần kề phải bằng 0
          select x.op_id, x.sku, x.lot_id, sum(x.sl) sl from (
              select b.op_id, b.sku, mv.lot_id, mv.sl from bu_ke b join mv on mv.op_id = b.op_id and mv.sku = b.sku and mv.for_op is null
              union all select b.op_id, b.sku, mv.lot_id, mv.sl from bu_ke b join mv on mv.op_id = b.op_ke and mv.sku = b.sku
              union all select b.op_id, b.sku, mv.lot_id, mv.sl from bu_ke b join mv on b.sl > 0 and mv.sku = b.sku and mv.kind = 'assign' and mv.id > b.dau and mv.id < b.id_ke) x group by 1, 2, 3),
        -- ---- lần ghi đã bị bỏ
        bo as ($b$,
$a$          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
$a$,
$b$          -- … và đúng từng lô; trả lời Có thì gỡ hết ở từng lô
          + (select count(distinct (bu_lo.op_id, bu_lo.sku)) from bu_lo where bu_lo.sl <> 0)
          + (select count(distinct x.goc) from (select lg.goc from lg join public.stock_reviews r on r.count_op = lg.goc and r.sku = lg.sku and r.kind = 'undo' and r.answer = 'yes' where lg.sl <> 0) x)
          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
$b$];
begin
  for i in 0 .. 1 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228300000', 'kho_hang_ve_nhieu_dong', $hh86_mig$-- Ghi nhiều dòng hàng hoàn trong MỘT câu lệnh: kho tính y như ghi từng dòng (Codex soát 14db74e lỗi 3, chủ DUYỆT sửa 27/12/2026).
-- Vì sao sai: kho chạy cho dòng đầu thì đã thấy cả các dòng sau của cùng câu lệnh, nên tính luôn phần của chúng theo nguồn, lô của dòng đầu.
-- Cách sửa: ghi xong cả câu lệnh mới tính kho, lần lượt từng dòng; dòng chưa tới lượt coi như chưa có. Thứ tự: theo lần trả (lần duyệt trước đi trước), nên không
-- phụ thuộc thứ tự gửi. Đơn giao trước khi bật kho vẫn sinh lô "khách trả hàng", mỗi dòng một lô như ghi riêng. Không từ chối thêm trường hợp nào.
-- Bỏ dòng hàng về (update): như cũ, từng dòng; bỏ hai dòng trong một câu lệnh vẫn để sau. Không thêm bảng, cột, quyền; không ghi lại dữ liệu cũ.
--
-- hh86.hang_ve_cho: chỉ có giá trị trong lúc private.stock_on_returned_all đang chạy: mã các dòng chưa tới lượt, cách nhau dấu phẩy.
create function private.stock_on_returned_all() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ds uuid[]; dn uuid[]; i integer; o uuid;
begin
  select array_agg(n.id order by n.order_id, coalesce(a.approved_at, a.created_at, n.created_at), n.adjustment_id, n.order_line_id, n.sku collate "C", n.condition desc, n.qty, n.id),
         array_agg(n.order_id order by n.order_id, coalesce(a.approved_at, a.created_at, n.created_at), n.adjustment_id, n.order_line_id, n.sku collate "C", n.condition desc, n.qty, n.id)
    into ds, dn from new_rows n left join public.order_adjustments a on a.id = n.adjustment_id;
  if ds is null then return null; end if;
  -- Nhiều đơn trong một câu lệnh: khóa khách rồi sản phẩm của cả nhóm một lần, cùng thứ tự với private.stock_order_lock, để bớt khóa chéo với người khác.
  if (select count(distinct x) from unnest(dn) x) > 1 then
    perform 1 from public.customers c where c.id in (select y.customer_id from public.orders y where y.id = any (dn)) order by c.id for update;
    perform 1 from public.stock_products s where s.sku in (
        select l.sku from public.order_lines l where l.order_id = any (dn)
        union select a.sku from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = any (dn)
        union select g.sku from public.returned_goods g where g.order_id = any (dn)
        union select m.sku from public.stock_moves m join public.order_lines l on l.id = m.order_line_id where l.order_id = any (dn)) order by s.sku collate "C" for update;
  end if;
  for i in 1 .. array_length(ds, 1) loop
    perform set_config('hh86.hang_ve_cho', array_to_string(ds[i + 1 :], ','), true);
    perform private.stock_order_sync(dn[i], 'goods', ds[i]);
  end loop;
  perform set_config('hh86.hang_ve_cho', '', true);
  return null;
end $$;
revoke all on function private.stock_on_returned_all() from public, anon, authenticated;
drop trigger zz_stock_ins on public.returned_goods;
create trigger zz_stock_ins after insert on public.returned_goods referencing new table as new_rows for each statement execute function private.stock_on_returned_all();

do $mig$
declare
  s text := replace(pg_get_functiondef('private.stock_order_want(uuid)'::regprocedure), chr(13), '');
  a text := $a$on a.id = g.adjustment_id where g.order_id = p_order and g.voided_at is null),$a$;
  b text := $b$on a.id = g.adjustment_id where g.order_id = p_order and g.voided_at is null
             and g.id <> all (coalesce(string_to_array(nullif(current_setting('hh86.hang_ve_cho', true), ''), ',')::uuid[], '{}'))),$b$;   -- dòng cùng câu lệnh chưa tới lượt
begin
  if (length(s) - length(replace(s, a, ''))) <> length(a) then
    raise exception 'HH86_KHO_HANG_VE: không thấy đúng một chỗ cần sửa';
  end if;
  execute replace(s, a, b);
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228350000', 'tu_kiem_kho_hang_ve', $hh86_mig$-- Tự kiểm mỗi đêm, điều B1: kiểm TỪNG dòng hàng hoàn và nguồn của từng lần trả (Codex soát 14db74e lỗi 3, chủ DUYỆT sửa 27/12/2026).
-- Trước đây chỉ so tổng theo dòng đơn nên không thấy hàng về nhầm lô, nhầm nguồn. Căn cứ: đơn, điều chỉnh, dòng hàng về và sổ kho; không gọi hàm ghi.
--   1. Mỗi dòng hàng về bán lại được của một lần trả: kho ghi vào đúng bằng số của dòng đó; dòng đã bỏ thì bằng 0.
--      Đơn đã hủy vì hàng chưa đi: lần hủy đã cộng lại hết, nên bỏ hay ghi thêm dòng hàng về sau đó không động tới kho.
--   2. Mỗi lần trả của dòng xưởng giao thẳng: phần về kho và phần về xưởng không quá phần của lần trả đó (đơn trả phần xưởng trước, hết mới tới phần lấy từ kho).
-- Không tính: hàng về trước khi sản phẩm bật kho. Lô chưa có giá vốn vẫn hợp lệ, không báo. Chỉ sửa hàm chỉ đọc; phản hồi giữ nguyên, phien_ban vẫn 2.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  c text[] := array[
$a$        -- ---- lần ghi đã bị bỏ
        bo as ($a$,
$b$        -- ---- từng dòng hàng về của lần trả: kho đã ghi bao nhiêu, trong đó phần lấy từ kho
        ve_tra as materialized (
          select g.id, g.adjustment_id tra, g.order_line_id dong, x.sku, -x.qty_change so_tra, case when g.voided_at is null then g.qty else 0 end qty, g.qty ghi, don.chua_di, coalesce(t.sl, 0) sl, coalesce(t.kho, 0) kho
            from public.returned_goods g join public.order_adjustments x on x.id = g.adjustment_id and x.kind = 'return' join public.stock_products p on p.sku = x.sku and p.created_at <= g.created_at
            join don on don.id = g.order_id
            left join (select mv.source_id, mv.sku, sum(mv.sl) sl, sum(mv.sl) filter (where mv.tu_kho) kho from mv where mv.kind in ('sale_return', 'return_spoiled', 'sale_undo') and mv.source_id is not null group by 1, 2) t
              on t.source_id = g.id and t.sku = x.sku
           where g.condition = 'resell'),
        -- phần xưởng, phần kho còn lại của dòng trước mỗi lần trả: đi lần lượt các điều chỉnh đã duyệt. Chỉ dòng có phần lấy từ kho mới cần.
        buoc as materialized (
          select dc.id, dc.order_line_id dong, dc.sku, dc.kind, dc.qty_change q, dc.nguon, row_number() over (partition by dc.order_line_id, dc.sku order by coalesce(dc.approved_at, dc.created_at), dc.created_at, dc.id) so
            from public.order_adjustments dc where dc.status = 'approved' and dc.kind in ('short', 'wrong_item', 'entry_fix', 'return')
             and (dc.order_line_id, dc.sku) in (select mv.dong, mv.sku from mv where mv.tu_kho and mv.dong is not null)),
        nguon_di as (
          with recursive di as (
            select b.dong, b.sku, 0::bigint so, case when l.sku = b.sku then l.qty_ordered else 0 end::numeric xuong, null::uuid id, 0::numeric tra_xuong from (select distinct buoc.dong, buoc.sku from buoc) b join public.order_lines l on l.id = b.dong
            union all
            select di.dong, di.sku, b.so, case when b.kind = 'return' then di.xuong - least(-b.q, greatest(di.xuong, 0)) when b.nguon = 'kho' then di.xuong else di.xuong + b.q end,
                   b.id, case when b.kind = 'return' then least(-b.q, greatest(di.xuong, 0)) else 0 end
              from di join buoc b on b.dong = di.dong and b.sku = di.sku and b.so = di.so + 1)
          select di.id, di.tra_xuong from di where di.id is not null),
        -- ---- lần ghi đã bị bỏ
        bo as ($b$,
$a$          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
$a$,
$b$          -- từng dòng hàng về, từng lần trả: đúng số, đúng nguồn
          + (select count(*) from ve_tra where ve_tra.sl <> ve_tra.qty and not (ve_tra.chua_di and ve_tra.sl in (0, ve_tra.ghi)))
          + (select count(*) from (select ve_tra.tra, max(ve_tra.so_tra) so_tra, sum(ve_tra.kho) kho, sum(ve_tra.sl - ve_tra.kho) xuong from ve_tra group by 1) v join nguon_di n on n.id = v.tra
              where v.xuong > n.tra_xuong or v.kho > v.so_tra - n.tra_xuong)
          -- câu hỏi "hàng có về kho không": đủ, đúng số; trả lời Có thì phần bù đã gỡ hết
$b$];
begin
  for i in 0 .. 1 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228400000', 'duyet_theo_so_da_xem', $hh86_mig$-- Duyệt điều chỉnh theo đúng số người duyệt đã xem (Codex soát 59e8932 lỗi 1, chủ DUYỆT sửa 27/12/2026; docs/plan.md).
-- Lỗi: hộp hỏi "Vẫn duyệt?" đang mở, máy khác ghi thêm một lần trả hàng; bấm Vẫn ghi thì vẫn duyệt, khách bị trừ nợ hai lần (334.400 còn 125.400).
-- App có đọc lại trước khi hỏi, nhưng từ lúc đọc tới lúc máy chủ ghi vẫn hở. Nay máy chủ khóa đơn, so rồi mới duyệt, trong cùng một giao dịch.
-- App cũ duyệt bằng lệnh sửa thẳng bảng order_adjustments: vẫn chạy như trước. Không đổi công thức tiền, không đổi quyền, không sửa dữ liệu đang có.

-- Số đã xem của một đơn, dùng cho điều chỉnh. Một đối tượng, chỉ so các khóa có gửi:
--   giao   thời điểm giao của đơn (orders.delivered_at): đưa về rồi giao lại y hệt thì thời điểm này khác, dù kg và tiền không đổi
--   lich   mọi điều chỉnh của đơn: ["mã:trạng thái", …]; thêm, duyệt, từ chối đều làm danh sách khác đi, dù tổng kg, tiền tình cờ bằng nhau
-- p_req: bỏ qua các bản ghi mang mã lần gửi này (các bản ghi trước của cùng một lần gửi). Nơi gọi đã khóa các dòng của đơn và đã kiểm quyền.
create function private.dieu_chinh_khop(p_order uuid, p jsonb, p_req uuid default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}' or exists (select 1 from jsonb_object_keys(p) k where k not in ('giao', 'lich'))
     or (p ? 'lich' and jsonb_typeof(p -> 'lich') <> 'array') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  if p ? 'giao' and (p ->> 'giao')::timestamptz is distinct from (select o.delivered_at from public.orders o where o.id = p_order) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'lich' and exists (
       select 1 from (select a.id || ':' || a.status as x from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                       where l.order_id = p_order and (p_req is null or a.req_id is distinct from p_req)) a
         full join (select e as x from jsonb_array_elements_text(p -> 'lich') e) e on e.x = a.x
        where a.x is null or e.x is null) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
end $$;

-- Khóa các dòng của đơn (cùng khóa với ghi điều chỉnh và hủy giao, cùng thứ tự) rồi mới so: lần ghi nào xong trước lúc khóa đều thấy, lần ghi sau phải chờ.
create function private.duyet_khop(p_ids uuid[], p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare oid uuid; n integer; m integer;
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  select count(*), count(distinct l.order_id), min(l.order_id::text)::uuid into n, m, oid
    from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where a.id = any (p_ids);
  if n = 0 or n <> cardinality(p_ids) or m <> 1 then
    raise exception 'HH86_BAD_INPUT';
  end if;
  perform 1 from public.order_lines l where l.order_id = oid order by l.id for update;
  perform private.dieu_chinh_khop(oid, p);
end $$;

-- Duyệt một yêu cầu điều chỉnh (p_ids: đủ các bản ghi của yêu cầu, một danh sách mã). p_so_goc bắt buộc có cả giao và lich: đơn như người duyệt đang thấy.
-- Khác thì HH86_DU_LIEU_DA_DOI, yêu cầu vẫn chờ duyệt. Yêu cầu đã được máy khác xử lý cũng là "khác": không bao giờ duyệt hai lần.
create function public.hh86_ghi_duyet_dieu_chinh(p_ids jsonb, p_so_goc jsonb) returns json
language plpgsql security invoker set search_path = '' as $$
declare ids uuid[]; n integer;
begin
  if jsonb_typeof(p_ids) is distinct from 'array' or p_so_goc is null or not (p_so_goc ? 'giao' and p_so_goc ? 'lich') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  ids := array(select distinct e::uuid from jsonb_array_elements_text(p_ids) e);
  perform private.duyet_khop(ids, p_so_goc);
  -- Quyền từng dòng và mọi chốt của bảng (trần số lượng, quá hạn, duyệt đủ nhóm, kho, nhà cung cấp) chạy như lệnh duyệt trước nay.
  update public.order_adjustments set status = 'approved' where id = any (ids);
  get diagnostics n = row_count;
  if n <> cardinality(ids) then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return json_build_object('status', 'approved');
end $$;

revoke all on function private.dieu_chinh_khop(uuid, jsonb, uuid), private.duyet_khop(uuid[], jsonb) from public, anon, authenticated;
grant execute on function private.duyet_khop(uuid[], jsonb) to authenticated;
revoke all on function public.hh86_ghi_duyet_dieu_chinh(jsonb, jsonb) from public, anon;
grant execute on function public.hh86_ghi_duyet_dieu_chinh(jsonb, jsonb) to authenticated;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228410000', 'so_goc_dung_lan_giao', $hh86_mig$-- Điều chỉnh gắn với đúng lần giao đã xem (Codex soát 59e8932 lỗi 2, chủ DUYỆT sửa 27/12/2026; docs/plan.md).
-- Lỗi: tấm Trả hàng mở từ lần giao cũ; máy khác đưa đơn về rồi giao lại y hệt. Kg, tiền của dòng không đổi nên số gốc cũ vẫn khớp, và lần trả của lần giao trước
-- bị ghi vào lần giao mới (5 kg × 100.000, thu thêm 4,5%, trả 2 kg: nợ 522.500 thành 313.500). Trả, thiếu, nhầm, đổi giá, Sửa ghi sai đều vậy.
-- Nay app gửi kèm số đã xem (cột so_goc: giao, lich; xem private.dieu_chinh_khop). Máy chủ khóa các dòng của đơn rồi so; khác thì HH86_DU_LIEU_DA_DOI, không ghi gì, kể cả cước kèm.
-- Mã lần ghi vẫn kiểm TRƯỚC: gửi lại đúng req_id đã ghi thì nhận kết quả cũ, dù đơn đã khác. Không gửi so_goc (app cũ) thì ghi như trước.
alter table public.order_adjustments add column so_goc jsonb;
comment on column public.order_adjustments.so_goc is 'Số người dùng đã thấy, gửi kèm lệnh ghi để máy chủ so. Luôn trống sau khi ghi.';

-- Chép nguyên hàm của 20261227100000, chỉ thêm phần so_goc.
create or replace function private.adjustments_base_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  oid   uuid;
  hit   boolean := false;
  cur_q numeric;
  cur_g bigint;
  p     jsonb := new.so_goc;
begin
  new.so_goc := null;
  if new.kind = 'return' then
    if p is null and new.base_qty is null and new.base_goods is null then return new; end if;
  elsif p is null and (new.req_id is null or new.kind not in ('entry_fix', 'short', 'wrong_item', 'price_change')) then return new; end if;
  if not (private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_line(new.order_line_id))) then
    raise exception 'new row violates row-level security policy for table "order_adjustments"' using errcode = '42501';
  end if;
  if new.req_id is not null then
    perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
    -- Bản ghi đầu của một lần gửi đánh dấu mã trong giao dịch; các bản ghi sau của cùng lần gửi không bị coi là "đã có".
    if coalesce(current_setting('hh86.adj_req', true), '') <> new.req_id::text then
      if exists (select 1 from public.order_adjustments x where x.req_id = new.req_id) then
        select true into hit from public.order_adjustments x
         where x.req_id = new.req_id and x.order_line_id = new.order_line_id and x.kind = new.kind and x.qty_change = new.qty_change
           and (new.sku is null or x.sku = new.sku) and (new.unit_price is null or x.unit_price = new.unit_price)
           and (new.goods_change is null or x.goods_change = new.goods_change) and private.same_text(x.reason, new.reason)
           and x.nguon is not distinct from new.nguon
         limit 1;
        if coalesce(hit, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
        raise exception 'HH86_REQ_ID_CONFLICT';
      end if;
      perform set_config('hh86.adj_req', new.req_id::text, true);
    end if;
  end if;
  if new.base_qty is null or new.base_goods is null then raise exception 'HH86_BAD_INPUT'; end if;
  select l.order_id into oid from public.order_lines l where l.id = new.order_line_id;
  if oid is null then raise exception 'HH86_BAD_INPUT'; end if;
  perform private.lock_order_lines(oid);
  if p is not null then
    perform private.dieu_chinh_khop(oid, p, new.req_id);
  end if;
  select l.qty_ordered + coalesce(a.q, 0), l.line_amount + coalesce(a.g, 0) into cur_q, cur_g
    from public.order_lines l
    left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                        where x.order_line_id = l.id and x.status in ('approved', 'pending')
                          and (new.req_id is null or x.req_id is distinct from new.req_id)) a on true
   where l.id = new.order_line_id;
  if cur_q <> new.base_qty or cur_g <> new.base_goods then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  return new;
end $$;

-- Thêm tham số ở cuối, mặc định trống: app cũ gọi như trước. Phải bỏ bản cũ (hai bản cùng tên thì lệnh gọi của app cũ thành mơ hồ). Nội dung chép nguyên từ 20261227100000.
drop function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint);
create function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                         p_status text, p_ship jsonb, p_base_qty numeric default null, p_base_goods bigint default null,
                                         p_so_goc jsonb default null)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  a   public.order_adjustments;
  st  text;
  oid uuid;
begin
  -- Codex 70a3fe3 lỗi 8: số lượng chuẩn hóa về 3 chữ số thập phân (như cột numeric(12, 3)) TRƯỚC khi so với lần ghi trước và khi ghi.
  p_qty := round(p_qty, 3);
  -- Hai lần gửi cùng mã cùng lúc: lần sau chờ lần trước xong rồi mới kiểm mã (thấy dòng đã có, trả kết quả cũ).
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_id::text));
  select * into a from public.order_adjustments x where x.id = p_id;
  if found then
    if a.order_line_id is distinct from p_line or a.kind <> 'return' or a.qty_change <> -abs(p_qty)
       or a.reason is distinct from p_reason or a.reason_code is distinct from p_code
       or not private.same_ship(p_ship, p_id, null) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', a.status, 'repeat', true);
  end if;
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status, base_qty, base_goods, so_goc)
  values (p_id, p_line, 'return', -abs(p_qty), p_reason, p_code, coalesce(p_status, 'pending'), p_base_qty, p_base_goods, p_so_goc)
  returning status into st;
  if p_ship is not null then
    select l.order_id into oid from public.order_lines l where l.id = p_line;
    insert into public.return_shippings (order_id, adjustment_id, payer_case, amount, method, note)
    values (oid, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;
revoke all on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint, jsonb) from public, anon;
grant execute on function public.hh86_ghi_tra_hang(uuid, uuid, numeric, text, text, text, jsonb, numeric, bigint, jsonb) to authenticated;

-- Cùng gốc lỗi: tấm Hủy việc giao mở từ lần giao cũ thì hủy nhầm lần giao mới. Số gốc của đơn nhận thêm khóa giao. Chép nguyên hàm của 20261227100000, chỉ thêm khóa này.
create or replace function private.don_khop(p_order uuid, p jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('giao', 'tong', 'chiet_khau', 'cuoc', 'ngay', 'ly_do_ngay', 'trang_thai', 'dong', 'gia_von'))
     or (p ? 'dong' and jsonb_typeof(p -> 'dong') <> 'array') or (p ? 'gia_von' and jsonb_typeof(p -> 'gia_von') <> 'object') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  select * into o from public.orders x where x.id = p_order;
  if (p ? 'giao' and (p ->> 'giao')::timestamptz is distinct from o.delivered_at)
     or (p ? 'tong' and (p ->> 'tong')::bigint is distinct from o.grand_total)
     or (p ? 'chiet_khau' and (p ->> 'chiet_khau')::bigint is distinct from o.discount_total)
     or (p ? 'cuoc' and (p ->> 'cuoc')::bigint is distinct from o.shipping_cost)
     or (p ? 'ngay' and (p ->> 'ngay')::date is distinct from o.delivery_on)
     or (p ? 'ly_do_ngay' and coalesce(p ->> 'ly_do_ngay', '') <> coalesce(o.delivery_date_reason, ''))
     or (p ? 'trang_thai' and p ->> 'trang_thai' is distinct from o.status) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'dong' and exists (
       select 1 from (select l.id, l.sku, l.qty_ordered + coalesce(a.q, 0) as qty, l.line_amount + coalesce(a.g, 0) as goods
                        from public.order_lines l
                        left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                                            where x.order_line_id = l.id and x.status in ('approved', 'pending')) a on true
                       where l.order_id = p_order and l.removed_at is null) l
         full join (select (e ->> 'id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'goods')::numeric as goods
                      from jsonb_array_elements(p -> 'dong') e) e on e.id = l.id
        where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty is distinct from e.qty or l.goods is distinct from e.goods) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'gia_von' then
    -- Giá vốn chỉ chủ thấy: người khác không dò được bằng cách gửi số đoán.
    if not private.has_role('owner') then
      raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
    end if;
    if exists (select 1 from (select l.id, (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as gia
                                from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                 full join (select g.key::uuid as id, (g.value #>> '{}')::bigint as gia from jsonb_each(p -> 'gia_von') g) e on e.id = l.id
                where l.id is null or e.id is null or l.gia is distinct from e.gia) then
      raise exception 'HH86_DU_LIEU_DA_DOI';
    end if;
  end if;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228420000', 'so_goc_don_gia', $hh86_mig$-- Số gốc của dòng đơn so thêm đơn giá (Codex soát 59e8932 lỗi 3, chủ DUYỆT sửa 27/12/2026; docs/plan.md).
-- Lỗi: dòng rất nhẹ thì giá đổi mà tiền làm tròn không đổi (0,010 kg × 100.000 và × 100.040 đều là 1.000 đ), nên số gốc kg và tiền vẫn khớp. Sửa thành 100 kg
-- thì máy chủ ghi 10.004.000 tiền hàng (nợ 10.454.180) trong khi màn hình hiện 10.450.000.
-- Nay mỗi phần tử của "dong" nhận thêm khóa unit_price, so riêng với đơn giá của dòng. Không gửi khóa này (app cũ) thì so như trước.
-- Chép nguyên hàm của 20261228410000, chỉ thêm phần đơn giá.
create or replace function private.don_khop(p_order uuid, p jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('giao', 'tong', 'chiet_khau', 'cuoc', 'ngay', 'ly_do_ngay', 'trang_thai', 'dong', 'gia_von'))
     or (p ? 'dong' and jsonb_typeof(p -> 'dong') <> 'array') or (p ? 'gia_von' and jsonb_typeof(p -> 'gia_von') <> 'object') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  select * into o from public.orders x where x.id = p_order;
  if (p ? 'giao' and (p ->> 'giao')::timestamptz is distinct from o.delivered_at)
     or (p ? 'tong' and (p ->> 'tong')::bigint is distinct from o.grand_total)
     or (p ? 'chiet_khau' and (p ->> 'chiet_khau')::bigint is distinct from o.discount_total)
     or (p ? 'cuoc' and (p ->> 'cuoc')::bigint is distinct from o.shipping_cost)
     or (p ? 'ngay' and (p ->> 'ngay')::date is distinct from o.delivery_on)
     or (p ? 'ly_do_ngay' and coalesce(p ->> 'ly_do_ngay', '') <> coalesce(o.delivery_date_reason, ''))
     or (p ? 'trang_thai' and p ->> 'trang_thai' is distinct from o.status) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'dong' and exists (
       select 1 from (select l.id, l.sku, l.qty_ordered + coalesce(a.q, 0) as qty, l.line_amount + coalesce(a.g, 0) as goods, l.unit_price
                        from public.order_lines l
                        left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                                            where x.order_line_id = l.id and x.status in ('approved', 'pending')) a on true
                       where l.order_id = p_order and l.removed_at is null) l
         full join (select (e ->> 'id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'goods')::numeric as goods,
                          e ? 'unit_price' as co_gia, (e ->> 'unit_price')::numeric as unit_price
                      from jsonb_array_elements(p -> 'dong') e) e on e.id = l.id
        where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty is distinct from e.qty or l.goods is distinct from e.goods
              or (e.co_gia and l.unit_price is distinct from e.unit_price)) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'gia_von' then
    -- Giá vốn chỉ chủ thấy: người khác không dò được bằng cách gửi số đoán.
    if not private.has_role('owner') then
      raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
    end if;
    if exists (select 1 from (select l.id, (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as gia
                                from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                 full join (select g.key::uuid as id, (g.value #>> '{}')::bigint as gia from jsonb_each(p -> 'gia_von') g) e on e.id = l.id
                where l.id is null or e.id is null or l.gia is distinct from e.gia) then
      raise exception 'HH86_DU_LIEU_DA_DOI';
    end if;
  end if;
end $$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228450000', 'chuyen_kg_kem_viec_khac', $hh86_mig$-- Chuyển kg gửi cùng giao thiếu, trả hàng, giao nhầm, đổi giá: tiền không phụ thuộc thứ tự bản ghi (Codex soát f7c470b, chủ DUYỆT sửa 27/12/2026).
-- Vì sao sai: 20261228000000 tính lại phần thêm khi đã thấy đủ lần gửi, nhưng không tính lại các bản ghi khác lấy tiền theo giá trị của chính dòng vừa đổi.
-- Cách sửa, chỉ trong một lần gửi có chuyển kg giữa hai dòng:
--   1. Phần chuyển có hiệu lực trước mọi phần bớt và đổi giá trên cùng dòng, cùng sản phẩm; phần giao nhầm THÊM đúng sản phẩm đó có hiệu lực trước phần chuyển.
--      Chỉ đổi chỗ giờ hiệu lực giữa các bản ghi của chính lần gửi đó, nên mọi nơi dựng lại theo giờ (nợ, phiếu, tự kiểm, app) ra cùng số.
--   2. Tính lại phần chuyển và mọi bản ghi phụ thuộc, tới khi không số nào đổi; rồi cộng dồn thu thêm.
-- Các phần bớt, đổi giá với nhau vẫn theo thứ tự gửi như trước. Lần gửi không có chuyển kg: không đổi gì. Duyệt riêng từng loại: theo thứ tự duyệt như trước.
-- KHÔNG tính lại lần ghi nào có trước tệp này. Không thêm bảng, cột, quyền; không từ chối thêm trường hợp nào.

create or replace function private.adjust_pool_settle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare g record; a public.order_adjustments; am record; net bigint; cum bigint; thu bigint; bp integer; doi boolean; lan integer; tu timestamptz; ids uuid[]; chinh uuid[]; phu uuid[];
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then
    return null;
  end if;
  for g in select distinct l.order_id, n.created_at, n.created_by, n.status from new_rows n join public.order_lines l on l.id = n.order_line_id where n.status in ('approved', 'pending') loop
    -- Các bản ghi của những lần chuyển: cùng sản phẩm, cùng đơn giá, có phần thêm và phần bớt ở hai dòng khác nhau.
    with n as materialized (
      select x.id, x.order_line_id, x.sku, x.unit_price, x.qty_change from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
       where l.order_id = g.order_id and x.kind = 'entry_fix' and x.status = g.status and x.created_at = g.created_at and x.created_by is not distinct from g.created_by)
    select array_agg(n.id) into chinh from n
     where exists (select 1 from n t join n b on b.sku = t.sku and b.unit_price = t.unit_price and b.order_line_id <> t.order_line_id
                    where t.qty_change > 0 and b.qty_change < 0 and t.sku = n.sku and t.unit_price = n.unit_price);
    continue when chinh is null;
    -- Bản ghi khác của lần gửi, cùng dòng và cùng sản phẩm với phần chuyển. Chỉ có khi cả lần gửi được ghi trong giao dịch này: lúc duyệt, mỗi lệnh chỉ gồm một loại.
    phu := '{}';
    if tg_op = 'INSERT' and g.status = 'approved' then
      select coalesce(array_agg(x.id), '{}') into phu from public.order_adjustments x
       where x.kind in ('short', 'return', 'wrong_item', 'price_change') and x.status in ('approved', 'pending') and x.created_at = g.created_at and x.created_by is not distinct from g.created_by
         and exists (select 1 from public.order_adjustments c where c.id = any (chinh) and c.order_line_id = x.order_line_id and c.sku = x.sku);
    end if;
    lan := 0; tu := 'infinity'; ids := chinh || phu;
    -- Bước 1: xếp lại giờ hiệu lực, chỉ khi có bản ghi đứng sai chỗ.
    if exists (select 1 from public.order_adjustments x join public.order_adjustments c on c.id = any (chinh)
                where x.id = any (phu) and x.status = 'approved'
                  and case when x.kind = 'wrong_item' and x.qty_change > 0 then x.approved_at > c.approved_at else x.approved_at < c.approved_at end) then
      select min(x.approved_at) into tu from public.order_adjustments x where x.id = any (ids) and x.status = 'approved';
      perform set_config('hh86.adj_den', 'infinity', true);
      with y as (
        select x.id, x.approved_at, row_number() over (order by x.approved_at, x.id) cu,
               row_number() over (order by case when x.id = any (chinh) then 1 when x.kind = 'wrong_item' and x.qty_change > 0 then 0 else 2 end, x.approved_at, x.id) moi
          from public.order_adjustments x where x.id = any (ids) and x.status = 'approved')
      update public.order_adjustments x set approved_at = c.approved_at from y join y c on c.cu = y.moi where x.id = y.id and x.approved_at <> c.approved_at;
      perform set_config('hh86.adj_den', '', true);
    end if;
    -- Bước 2: tính lại tiền hàng tới khi không số nào đổi.
    loop
      doi := false; lan := lan + 1;
      if lan > 20 then   -- thêm bớt chéo nhau không ra được một số chắc chắn: từ chối cả lần ghi, không đoán
        raise exception 'HH86_ADJUST_GROUP_ORDER' using hint = 'Có cả bớt và thêm chéo nhau trong một lần gửi nên không xác định được số tiền. Tách thành từng lần.';
      end if;
      -- Phần bớt của lần chuyển chỉ phải xem lại khi cùng dòng đó cũng có phần thêm, hoặc có bản ghi phụ thuộc, trong lần gửi này.
      for a in select x.* from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
                where x.id = any (ids)
                  and (x.id = any (phu) or x.qty_change > 0
                       or exists (select 1 from public.order_adjustments y where y.id = any (ids) and y.order_line_id = x.order_line_id and y.sku = x.sku
                                    and (y.id = any (phu) or (y.qty_change > 0 and y.unit_price = x.unit_price))))
                order by x.id = any (phu), case when x.id = any (phu) then coalesce(x.approved_at, 'infinity') end, x.qty_change > 0, l.created_at, l.id, coalesce(x.approved_at, x.created_at), x.id loop
        perform set_config('hh86.adj_den', case when a.status = 'approved' then a.approved_at::text else 'infinity' end, true);
        select * into a from public.order_adjustments x where x.id = a.id;
        select * into am from private.adjust_amounts(a);
        if am.goods is distinct from a.goods_change then
          tu := least(tu, a.approved_at);
          update public.order_adjustments set goods_change = am.goods, surcharge_change = case when a.status = 'approved' then a.surcharge_change else am.surcharge end where id = a.id;
          doi := true;
        end if;
        perform set_config('hh86.adj_den', '', true);
      end loop;
      exit when not doi;
    end loop;
    -- Thu thêm: cộng dồn trên tiền hàng ròng theo thứ tự có hiệu lực, đúng công thức của private.adjust_amounts, từ bản ghi đầu tiên có tiền hàng hoặc giờ đổi.
    if tu < 'infinity' then
      select o.surcharge_bp, o.goods_total, o.surcharge_total into bp, net, cum from public.orders o where o.id = g.order_id;
      for a in select x.* from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id where l.order_id = g.order_id and x.status = 'approved'
                order by coalesce(x.approved_at, x.created_at), x.created_at, x.id loop
        thu := a.surcharge_change;
        if a.approved_at >= tu then
          thu := private.surcharge_of(net + a.goods_change, bp) - private.surcharge_of(net, bp);
          if a.goods_change < 0 and (net + a.goods_change <= 0 or cum + thu < 0) then thu := -greatest(cum, 0); end if;
          if thu <> a.surcharge_change then
            perform set_config('hh86.adj_den', a.approved_at::text, true);
            update public.order_adjustments set surcharge_change = thu where id = a.id;
            perform set_config('hh86.adj_den', '', true);
          end if;
        end if;
        net := net + a.goods_change; cum := cum + thu;
      end loop;
    end if;
  end loop;
  return null;
end $$;

-- Bước tính lại (chạy bên trong chốt) được đổi thêm giờ hiệu lực; mọi lần sửa khác vẫn bị khóa như trước.
do $mig$
declare
  x text[]; s text;
  sua text[] := array[
    ['private.adjustments_before()', $a$private.only_changed(to_jsonb(old), to_jsonb(new), array['goods_change', 'surcharge_change']) then$a$,
     $b$private.only_changed(to_jsonb(old), to_jsonb(new), array['goods_change', 'surcharge_change', 'approved_at']) then$b$],
    ['private.adj_stamp()', $a$
begin
$a$, $b$
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and coalesce(current_setting('hh86.adj_den', true), '') <> '' then return new; end if;   -- đang xếp lại lần chuyển
$b$],
    -- số lượng không đổi trong lúc tính lại; chốt này chạy cho chính câu lệnh ghi, sau khi tính lại xong
    ['private.line_one_price_check()', $a$
begin
$a$, $b$
begin
  if coalesce(current_setting('hh86.adj_den', true), '') <> '' then return null; end if;   -- đang tính lại lần chuyển
$b$]];
begin
  foreach x slice 1 in array sua loop
    s := replace(pg_get_functiondef(to_regprocedure(x[1])), chr(13), '');
    if (length(s) - length(replace(s, x[2], ''))) <> length(x[2]) then
      raise exception 'HH86_CHUYEN_KG: không thấy đúng một chỗ cần sửa trong %', x[1];
    end if;
    execute replace(s, x[2], x[3]);
  end loop;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228460000', 'tu_kiem_chuyen_kg_kem', $hh86_mig$-- Tự kiểm mỗi đêm, điều A1 và LAI: chuyển kg gửi cùng giao thiếu, trả hàng, giao nhầm, đổi giá (Codex soát f7c470b, chủ DUYỆT 27/12/2026).
-- Chỉ sửa hàm chỉ đọc public.hh86_tu_kiem(); phản hồi giữ nguyên dạng, phien_ban vẫn 2. Không đổi bảng, quyền, tiền.
--
-- 1. CHẶT hơn trước: trong một lần gửi, tiền phải đúng theo thứ tự chuẩn (giao nhầm thêm, phần chuyển, rồi phần bớt và đổi giá), dù giờ ghi xếp khác. Trước đây
--    phần thiếu ghi trước phần chuyển thì số sai vẫn khớp giờ ghi nên lọt. Chỉ xét lần gửi ghi theo quy tắc giá thực (nhật ký có cột "nguon"); bản ghi cũ hơn như trước.
-- 2. Bản ghi đã duyệt được máy chủ tính lại hoặc xếp lại giờ: chỉ ngay trong giao dịch vừa ghi nó, chỉ khi cùng đơn, cùng lần gửi có Sửa ghi sai.
--    Tiền đổi giá là số người nhập, không bao giờ được đổi. Số sau khi đổi vẫn phải đúng công thức ở A1.
do $mig$
declare
  s text := replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(13), '');
  tinh_lai constant text := $x$exists (select 1 from public.audit_log p join public.audit_log q on q.id = nk.id and q.at = p.at where p.table_name = 'order_adjustments' and p.row_key = nk.row_key and p.id < nk.id
                              and p.new_data ->> 'status' = 'approved' and coalesce(p.old_data ->> 'status', '') <> 'approved')
                and exists (select 1 from public.order_adjustments ef join public.order_lines efl on efl.id = ef.order_line_id join public.order_lines nl on nl.order_id = efl.order_id
                             where nl.id = (nk.n ->> 'order_line_id')::uuid and ef.kind = 'entry_fix' and ef.created_at = (nk.n ->> 'created_at')::timestamptz)$x$;
  c text[] := array[
$a$                 and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price) b on true
           where x.status = 'approved' and x.kind <> 'customer_bears'
           order by x.order_line_id, x.sku, coalesce(x.approved_at, x.created_at), x.created_at, x.id
$a$,
$b$                 and y.created_by is not distinct from x.created_by and y.sku = x.sku and y.unit_price = x.unit_price) b on true
            left join lateral (   -- phần chuyển ở cùng dòng, cùng sản phẩm, cùng lần gửi (cả hai đều được duyệt ngay lúc ghi)
              select min(k.approved_at) dau, max(k.approved_at) cuoi
                from public.order_adjustments k
               where x.kind in ('short', 'return', 'wrong_item', 'price_change') and k.order_line_id = x.order_line_id and k.sku = x.sku and k.kind = 'entry_fix' and k.status = 'approved'
                 and k.created_at = x.created_at and k.created_by is not distinct from x.created_by
                 and exists (select 1 from public.order_adjustments d join public.order_lines dl on dl.id = d.order_line_id
                              where dl.order_id = ck.order_id and d.order_line_id <> k.order_line_id and d.kind = 'entry_fix' and d.status = 'approved' and d.created_at = k.created_at
                                and d.created_by is not distinct from k.created_by and d.sku = k.sku and d.unit_price = k.unit_price and sign(d.qty_change) = -sign(k.qty_change))
                 and (select count(*) from public.audit_log h where h.table_name = 'order_adjustments' and h.row_key in (x.id::text, k.id::text) and h.action = 'insert'
                        and h.new_data ->> 'status' = 'approved' and h.new_data ? 'nguon') = 2) xep on true
           where x.status = 'approved' and x.kind <> 'customer_bears'
           order by x.order_line_id, x.sku,
                    case when xep.dau is null then coalesce(x.approved_at, x.created_at) when x.kind = 'wrong_item' and x.qty_change > 0 then least(x.approved_at, xep.dau) else greatest(x.approved_at, xep.cuoi) end,
                    case when xep.dau is null then 1 when x.kind = 'wrong_item' and x.qty_change > 0 then 0 else 2 end, coalesce(x.approved_at, x.created_at), x.created_at, x.id
$b$,
$a$array['status', 'approved_by', 'approved_at', 'surcharge_change'], '{}', 'kind', '= ''price_change''', 'false'),$a$,
$b$array['status', 'approved_by', 'approved_at', 'surcharge_change'], '{}', 'kind', '= ''price_change''',
             $l$nk.o ->> 'status' = 'approved' and nk.o - array['approved_at', 'surcharge_change'] = nk.n - array['approved_at', 'surcharge_change']
                and $b$ || tinh_lai || $b$$l$),$b$,
$a$nk.o ->> 'status' = 'approved' and nk.o ->> 'kind' = 'entry_fix' and nk.o - array['goods_change', 'surcharge_change'] = nk.n - array['goods_change', 'surcharge_change']
                and exists (select 1 from public.audit_log p join public.audit_log q on q.id = nk.id and q.at = p.at where p.table_name = 'order_adjustments' and p.row_key = nk.row_key and p.id < nk.id
                              and p.new_data ->> 'status' = 'approved' and coalesce(p.old_data ->> 'status', '') <> 'approved')$l$),$a$,
$b$nk.o ->> 'status' = 'approved' and nk.o - array['goods_change', 'surcharge_change', 'approved_at'] = nk.n - array['goods_change', 'surcharge_change', 'approved_at']
                and (nk.o ->> 'kind' <> 'price_change' or nk.o ->> 'goods_change' = nk.n ->> 'goods_change')
                and $b$ || tinh_lai || $b$$l$),$b$];
begin
  for i in 0 .. 2 loop
    if (length(s) - length(replace(s, c[2 * i + 1], ''))) <> length(c[2 * i + 1]) then
      raise exception 'HH86_TU_KIEM: không thấy đúng một chỗ cần sửa (đoạn %)', i + 1;
    end if;
    s := replace(s, c[2 * i + 1], c[2 * i + 2]);
  end loop;
  execute s;
end $mig$;
$hh86_mig$);
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261228470000', 'cuoc_nghi_trung', $hh86_mig$-- Cước gửi/hoàn: hỏi lại khi có thể ghi trùng (chủ DUYỆT 27/12/2026; docs/plan.md).
-- Lỗi: hai lần ghi 30.000 "HH86 trả hộ, khách chịu" với hai mã lần ghi khác nhau thì máy chủ nhận cả hai, khách nợ phí 60.000.
-- Nay, như Hàng hoàn về (20261227200000): cùng đơn, cùng trường hợp, cùng số tiền với một dòng còn hiệu lực ghi trong 30 phút thì HH86_NGHI_TRUNG kèm giờ và
-- số tiền của dòng cũ; app hỏi lại, "Vẫn ghi" thì gửi cùng mã với dup_ok = true. Dòng cũ gồm cả cước ghi kèm trả hàng, đưa về, hủy đơn.
-- "Khách tự trả nhà xe" không có số tiền: không hỏi. Không gửi req_id (app cũ; cước ghi kèm trong hàm trả hàng, đưa về) thì ghi như trước.
alter table public.return_shippings add column dup_ok boolean not null default false;
comment on column public.return_shippings.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';

-- Chép nguyên hàm của 20261227200000, chỉ thêm phần nghi trùng của cước.
create or replace function private.req_hoan_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare hit boolean; same boolean; old_row record;
begin
  -- Chốt này chạy trước bước kiểm quyền thêm dòng (RLS): chỉ chủ ghi, người khác chỉ nhận lỗi quyền, không biết mã đã có hay chưa.
  if not private.has_role('owner') then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
  if tg_table_name = 'return_shippings' then
    select true, x.order_id = new.order_id and x.payer_case = new.payer_case and x.amount is not distinct from new.amount and x.method is not distinct from new.method
                 and x.adjustment_id is not distinct from new.adjustment_id and x.reversal_id is not distinct from new.reversal_id and private.same_text(x.note, new.note)
      into hit, same from public.return_shippings x where x.req_id = new.req_id;
  else
    select true, x.order_id = new.order_id and x.order_line_id = new.order_line_id and x.adjustment_id is not distinct from new.adjustment_id
                 and x.reversal_id is not distinct from new.reversal_id and x.qty = new.qty and x.condition = new.condition
                 and x.payer is not distinct from new.payer and private.same_text(x.note, new.note)
      into hit, same from public.returned_goods x where x.req_id = new.req_id;
  end if;
  if coalesce(hit, false) then
    if coalesce(same, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
    raise exception 'HH86_REQ_ID_CONFLICT';
  end if;
  -- Khóa theo đơn: hai lần ghi cùng lúc lần lượt kiểm, lần sau thấy lần trước.
  perform pg_advisory_xact_lock(hashtext('hh86_nghi_trung'), hashtext('r' || new.order_id::text));
  if new.dup_ok then return new; end if;
  if tg_table_name = 'return_shippings' then
    -- Khóa các dòng của đơn như lúc trả hàng, đưa về: cước ghi kèm ở máy khác chưa chốt thì chờ, để thấy dòng đó.
    perform private.lock_order_lines(new.order_id);
    select x.created_at as at, x.amount into old_row from public.return_shippings x
     where x.order_id = new.order_id and x.payer_case = new.payer_case and x.amount = new.amount and x.voided_at is null
       and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
    if old_row.at is not null then
      raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('at', old_row.at, 'amount', old_row.amount, 'kind', 'shipping')::text;
    end if;
    return new;
  end if;
  select x.created_at as at, x.qty into old_row from public.returned_goods x
   where x.order_id = new.order_id and x.order_line_id = new.order_line_id and x.qty = new.qty and x.condition = new.condition and x.voided_at is null
     and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  if old_row.at is not null then
    raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('at', old_row.at, 'qty', old_row.qty, 'kind', 'returned')::text;
  end if;
  return new;
end $$;
$hh86_mig$);

do $len$
declare
  ma_ban_thu   constant text := '7709921036448056681';   -- mã máy chủ của bản thử, cùng số với supabase/nhap-so/xoa_ban_thu.sql
  ma_ban_chinh constant text := '7720368535670470033';   -- mã máy chủ của bản chính
  ma_day  text := (select system_identifier::text from pg_control_system());
  -- Hàm đang có mà migration sẽ thay: mã băm được phép trước khi áp (20 hàm).
  ham_truoc constant jsonb := '{"hh86_ghi_huy_giao(uuid,uuid,text,text,text,text,text,jsonb)":["2c929fabd83c73b2d15491ce93ad9d7f"],"hh86_ghi_tra_hang(uuid,uuid,numeric,text,text,text,jsonb)":["2d63689fbfc096661aab3b8fa1f7948d"],"hh86_phieu(uuid)":["dfbb197ee836a5e5de112a80f575335a","9d786f4cd2979124c98513dbc4c0fc83"],"hh86_sao_luu_xuat()":["f57ec21b4f6583df7b99dc79548c54bf","bd444232abee623879445a92b789bd93","cd3cee5f14c427b6b3a2389a074582e6"],"hh86_tien_tuan(date)":["d2fe0030a6f76c82232a277bcd4b0e07","c5b8d86e9a309362a2ad23fa7b844e3e"],"private.adj_stamp()":["ec403b899d4adfba1f35870bec972be2","4d6a62e7897a6a6a8bd89a49bdc6dbaf"],"private.adjust_amounts(order_adjustments)":["d8d49a44d2d8ba86e93e78f248980eb1","bf88ea1a79965580b134eae698c72d99"],"private.adjust_reprice()":["dfa1585a061346e5d326558143280829","f7262e6b4c48512dab816f03aa185f37"],"private.adjustments_base_check()":["9f9a70475254fb555252c6ba4a7c5397","d6d1bf1f1750cd90656a5824b0fc0063","153fad04f7b15477d47c8fb39775535e","f700c41f4eead106358eaee124510b0d"],"private.adjustments_before()":["94df145f82f3a9f3e235728d86c17e67","16bec8d8b94f748d124a4356ac306341","1dfcc563d152c7eb8c9501d5ca50f310"],"private.adjustments_release()":["15a728f5eb4b01c41e6548affb428a46","5833bbd23e97e72cd425d3da6d52944c"],"private.cash_checks_guard()":["15811bc72e0751822a13f9dd6b9037f9","8a7490501624d792f632a626be8c00a1"],"private.customers_guard()":["780e1e9200241559c4d61d701b9151ad","d75a59019c4b400c37d51c556643aece"],"private.line_one_price_check()":["ff949b349cc9c5be8e31ce02c2b08ff5","c585ba1a04a77b19fe7ee25615604b0c"],"private.my_role()":["ea21b34db6a5da5dff210c0b188faf76","d31a7f5a1b5a20d465d2d822cec69086"],"private.order_net_check()":["4fd0799502325eb9ee5b2aa485a01ca1","2a592c8b1ded9bdd5a2fd16bb1ee5f67"],"private.phieu_disc_replay(uuid,text)":["6bda2b30e38a413bb785f27c3d326df9","5aaeffd0c0906f56074f4e79e8d0eb34"],"private.phieu_pc_replay(uuid,text)":["fd903d0f8b516f062d3b13f41cef669b","ff5cbe493fec3d0ecf0b390ac4290806"],"private.sku_replay_x(uuid,text,uuid,numeric,bigint,uuid)":["04e865c95081e03e7ff937d646fe161f","c0b9c633d8003d6fce11941e537f503a","b7e320adb589e3eb2da64e0528402395"],"private.week_cash(date)":["b2a0c59ad7d8bc829765dafae69be064","d385be0e732fb7ec770fbcb02fb49cfb"]}';
  -- Mọi hàm mới hoặc đã đổi: mã băm phải có sau khi áp (143 hàm).
  ham_sau constant jsonb := '{"hh86_cham_khach()":"e93678fe2a363d853993ae6f4298f94f","hh86_cham_khach_cong_tac(boolean)":"8c65b0b5662e089b59adc132acba3359","hh86_ghi_duyet_dieu_chinh(jsonb,jsonb)":"20391a20827dea8e79f7e66adda788da","hh86_ghi_huy_giao(uuid,uuid,text,text,text,text,text,jsonb,jsonb)":"bf9c8d05926ebbfdda5c3f5afcc39cc5","hh86_ghi_tra_hang(uuid,uuid,numeric,text,text,text,jsonb,numeric,bigint,jsonb)":"c40150dbb37f0390434d5a44004edcea","hh86_kho_bat(uuid,text,jsonb)":"0c1e9588dc722a5fd5146bc591b216c3","hh86_kho_bo(uuid,uuid,text)":"88fd167bed16660e38b8d69032311e47","hh86_kho_can_xem(boolean)":"ec07ac80e7008d95341abfb54d8e038d","hh86_kho_chuyen_loai(uuid,text,text,numeric,text,boolean)":"1b7b338b4d3dd64eca66914783de8695","hh86_kho_chuyen_mua(uuid,uuid,uuid,bigint,numeric,text)":"b90142bb93c8eebd4591ab8d2e813a47","hh86_kho_con_ban()":"d813bd9225459decb85fc33b4ccf4953","hh86_kho_don(uuid)":"b0a2bfe30b14c9426060090a8ea19c38","hh86_kho_dong_xuong(uuid)":"0dc185700c33fcc1547438a8d7eb3409","hh86_kho_giao_thang(uuid,uuid,jsonb,jsonb,text)":"498eb5bbc85191c305b4c58d1bc9e07f","hh86_kho_kiem_dem(uuid,jsonb,text)":"8e9a64ae1729a70ba7b441d6f6b7c41b","hh86_kho_mo(text,integer)":"9744e13f7d1a1f2435c0234b96ba21e5","hh86_kho_nhap_lo(uuid,text,numeric,bigint,date,date,text,uuid,boolean)":"1c84621a4ed8fcb2a83b83f8aa4f5e3c","hh86_kho_sua_gia_lo(uuid,uuid,bigint,text,jsonb)":"ed05d58e5b6fbeeaa57d2a327f726e0d","hh86_kho_ton()":"d8f68f3d013a88e214ad9fff583470e1","hh86_kho_tra_loi(uuid,uuid,jsonb)":"06afbd4f4bac63372dc066101c86fea3","hh86_kho_tra_vay(uuid,uuid,numeric,text,boolean)":"50c1afdcd2b1dfec2045d5babbca3191","hh86_kho_tra_xuong(uuid,uuid,numeric,text,uuid,boolean)":"dd437ac56dbbb490b8e28249c0ad81a6","hh86_kho_vay(uuid,text,numeric,text,bigint,date,date,text,boolean)":"d207406580e82261ac22ebab53505e58","hh86_kho_xem()":"617084503a07ffb1ef492351d7989dbc","hh86_kho_xuat_khac(uuid,text,text,numeric,text,boolean)":"590bea35988e0c87a51de01e1dcc3884","hh86_ncc_bo(uuid,bigint,text)":"973811070c4e9b2da44b98b60b75cf40","hh86_ncc_dau_ky(uuid,uuid,bigint,text)":"3e7b5e582a42172d0603f79db629128f","hh86_ncc_ghi(uuid,uuid,text,bigint,date,text,text,boolean,bigint)":"1dba77ea2682bf2d1b26bc8592c65a5a","hh86_ncc_gia(uuid,bigint,bigint,text,jsonb)":"8f0f39772d9efa13a1ce0de7a2206e46","hh86_ncc_mo(uuid)":"e8d1bc723c5e669002a87af6105d606b","hh86_ncc_so(uuid)":"9c42883c0c580aeacce15b8ab251de71","hh86_ncc_sua(uuid,text,text,boolean)":"7c957f7409c1677ea9459eba0a357876","hh86_ncc_them(uuid,text,text,date,bigint,text)":"b55f72ea073acc77c9b75246ec52a776","hh86_ncc_xem()":"69767fc69fc71993283b3234ed934b2e","hh86_nhap_duyet(uuid,boolean,date,text,text)":"fcbdaa49c216ce076409f44ec5bbd91a","hh86_phan_hoi_duyet(uuid,boolean,text)":"ec882c8f200bdc382998bf55ff50563b","hh86_phieu(uuid)":"9d786f4cd2979124c98513dbc4c0fc83","hh86_sao_luu_xuat()":"cd3cee5f14c427b6b3a2389a074582e6","hh86_tien_tuan(date)":"c5b8d86e9a309362a2ad23fa7b844e3e","hh86_tro_ly_doc(text,integer)":"c9aefabebd65df7361ee99e957bcf223","hh86_tro_ly_gui_nhap(uuid,text,date,text,text,text)":"8e7d38ebde7d91097e96c0d5ca2880ba","hh86_tu_kiem()":"ae6298fa378992dc0a7c0f42dec4be50","private.adj_stamp()":"4d6a62e7897a6a6a8bd89a49bdc6dbaf","private.adjust_add_before(uuid)":"710f591184d9b842658e0e1b0da2be50","private.adjust_amounts(order_adjustments)":"bf88ea1a79965580b134eae698c72d99","private.adjust_pool_settle()":"62cf1852a360300b50f4027b7f02fedd","private.adjust_reprice()":"f7262e6b4c48512dab816f03aa185f37","private.adjustments_base_check()":"f700c41f4eead106358eaee124510b0d","private.adjustments_before()":"1dfcc563d152c7eb8c9501d5ca50f310","private.adjustments_release()":"5833bbd23e97e72cd425d3da6d52944c","private.balance_so_goc()":"e4cb5d743210f7fd7b282efe1308438e","private.care_share_guard()":"f7e318d7a1fcc90adab28abb8ef95f69","private.cash_checks_guard()":"8a7490501624d792f632a626be8c00a1","private.cs_bo_dau(text)":"35a69df13338b33c9b26cd6af68502ba","private.cs_che(text,text,text,text,integer)":"60663981dfeeaf986ad33188b386c4fd","private.cs_che_ten(text,text,text[],text,text,boolean,text)":"db581d609097546db0bb1922fa80a828","private.cs_giu(text,text,text,integer)":"9481fad881830b9e48578a99d20381c3","private.cs_loc(text)":"c274df7e89f1df58faa519a17d1d6649","private.cs_loc_an_toan(text)":"a7c63cbd20fa62e986e46af6cab4ab42","private.cs_thuong(text)":"2979bf3e0998d9428a3e7552ce6daf8e","private.customers_guard()":"d75a59019c4b400c37d51c556643aece","private.dieu_chinh_khop(uuid,jsonb,uuid)":"a530c47f79da84e3fbf3b80c72743586","private.don_khop(uuid,jsonb)":"18233ce1ff8f9eec67a2ed23aa746857","private.duyet_khop(uuid[],jsonb)":"bf1f2626eaf6949225a8ee31ab275eff","private.fix_pool(order_adjustments)":"2d614aa22eba0c71548c8b60279e8c84","private.is_assistant()":"1ec8544fc4eaf9d3cfa794b85805f8ab","private.level_add(numeric,bigint,numeric,bigint,numeric)":"f8257b6c0879794a24faef4f137e8945","private.line_one_price_check()":"c585ba1a04a77b19fe7ee25615604b0c","private.my_role()":"d31a7f5a1b5a20d465d2d822cec69086","private.nickname_guard()":"2442cefb9cca7e27287bb9b19d504a62","private.order_net_check()":"2a592c8b1ded9bdd5a2fd16bb1ee5f67","private.phieu_disc_replay(uuid,text)":"5aaeffd0c0906f56074f4e79e8d0eb34","private.phieu_pc_replay(uuid,text)":"ff5cbe493fec3d0ecf0b390ac4290806","private.phieu_replay(uuid)":"9d4449cf9b6c6cf20b486a2feb144ba8","private.req_hoan_first()":"8941ce3e6e857344dcc83ce97e7f6fb7","private.sku_replay_x(uuid,text,uuid,numeric,bigint,uuid)":"b7e320adb589e3eb2da64e0528402395","private.so_goc_check()":"727df6fca1816bea6226f2d8d07a8ca8","private.stock_balance(text)":"c6df43050842096ddf2a94a79beab26c","private.stock_begin(uuid,text)":"8322950de43036f69a59badfaddcf71c","private.stock_borrow_left(uuid)":"bea98a367693a2f3ba43ab832da4d211","private.stock_counted_after(uuid)":"552145e466d3dbb9dfeb4fe27a495a0f","private.stock_day(stock_products,date)":"e9183668f71485eb6adf630e1586fcc3","private.stock_delivery_no(uuid)":"2057ab554250a5eccaa13515d50c4844","private.stock_direct_delivered(uuid)":"2a1ecfc03e78f6923ce6d7b35674838e","private.stock_dup(uuid,text,text,boolean)":"217512cde5e244c3a20fcb5eec2d0614","private.stock_fill(uuid,text,text)":"5bd6897c973625d7607101a78ce545b1","private.stock_free(uuid,text,text,uuid,numeric)":"fa36d24553658ee3bae04299e858cd5c","private.stock_goods_guard(uuid,text,uuid)":"ce4231176d0173f839aab422a537368f","private.stock_hash(text[])":"92acae62c0d11453dab942285cebd6ab","private.stock_kinds()":"d04a6978bc809664178ead93da8cdcd8","private.stock_last_lot(text)":"57f03dd4559f1a4c1f3c7e4a68160ed8","private.stock_lock(text)":"0f640b9ec514277cbd831e5853999bc4","private.stock_locked()":"02f47eaeb473ad1956e2758d443005b2","private.stock_lot_returnable(uuid)":"3b02f34a3008861b8722aac0617cf235","private.stock_moves_guard()":"feb6f6294208a58cbc4f1aa066f56501","private.stock_new_lot(uuid,text,text,text,text,numeric,bigint,date,date,text,text,uuid)":"8d2b707b208fbb12e1bd167a35142818","private.stock_on_adjustment()":"4746fd5bbe6100bca01eb5f9768a444f","private.stock_on_order()":"d91b24f6eff03736912bc9d1a9ab4a46","private.stock_on_returned()":"78731cf30b66c549c3e14abf16122b57","private.stock_on_returned_all()":"e530cc4d4f8d580f621fab7be0033f01","private.stock_op_fixed(uuid,uuid)":"f6d897da4daeea8994d64e3075c51153","private.stock_open_lots(text)":"8f1de8cba9141d1beccfa816c3d66074","private.stock_order_deliver(uuid)":"726b3a51cb24c24d5ccc4ff98a36c547","private.stock_order_give(text,uuid,smallint,uuid,text,numeric,boolean)":"8fea6cff695cbe81003046e5c79c0de2","private.stock_order_lock(uuid,uuid[])":"e9596e7bcbeedb6554ee668e07a6ecdc","private.stock_order_sync(uuid,text,uuid)":"8a9c7e152d035cb20844886ba074ad9e","private.stock_order_take(text,uuid,smallint,uuid,text,numeric,uuid[],uuid[],boolean)":"f124bca0d44fac95a3c85552af4f0a94","private.stock_order_want(uuid)":"bdba44a2b36cdabafe6357a87fd6ae09","private.stock_qty_check(text,numeric,boolean)":"a97e1a34c3423ae42fc03ddfaa31af97","private.stock_result(uuid,boolean)":"0a1c7d150edd873f5863e53beec8e57d","private.stock_review_list(uuid)":"81ba793514244bed43e2525defeaa2eb","private.stock_source_check()":"786f91f6ec11d3f808eb81a851ff9bec","private.stock_source_keep()":"e5c5b3bedc0c7d7555a85334120efc34","private.stock_source_left(uuid,text,uuid)":"6dd570307091a229354364f889c4d2cb","private.stock_supplier(uuid)":"f91c3073cff8a9571993bb2bd6f3272e","private.stock_take(uuid,text,text,text,numeric,text,uuid,uuid)":"e5a0fc1e318cf0868a63c350dc5144f9","private.stock_text(text,integer,text)":"dba6ca68305e0cb7442bedf7c5143bf4","private.stock_unit_guard()":"2ffc50d4600d0aff50f4c619b7179d50","private.stock_void_block(uuid)":"1aac8fe1c4dc9bbd1752b5c9ac8f9ee7","private.supplier_balance(uuid)":"e6a5bc6c69ed0dd1b2dc383783fd8056","private.supplier_begin(uuid,text)":"a25d36fcbeda8882a480b450ae92c7e3","private.supplier_hash(text[])":"92acae62c0d11453dab942285cebd6ab","private.supplier_item_due(uuid,bigint)":"584c99c7fcc6379716b2d72884db6480","private.supplier_item_sync(uuid,bigint,uuid,text,text)":"2e2862fc86904bfd70633806acde3637","private.supplier_lock(uuid)":"4b87cf8c90b356251144da8b33995c15","private.supplier_lock_all(uuid[])":"29a2ccb0f0014242b1b2bed1154c58fc","private.supplier_locked()":"57b1963a7e22f44bc4c3098b85a7e07a","private.supplier_lot_due(uuid)":"b5ad1770d045f60989f7a95805376ac9","private.supplier_lot_sync(uuid,uuid,text,text,date,text)":"1d6d558275b89c1427b868901e001511","private.supplier_lots_waiting(uuid)":"b7897e25af00af17b5a99b36cf6365b5","private.supplier_on_adjustment()":"c1ca2594e7f59d36bec346b45b289123","private.supplier_on_cost()":"cc3fe5b7d5a8cbde2efd37305195bd9e","private.supplier_on_move()":"abdb7ce6f3a7b938df98c53ccb759c67","private.supplier_opening(uuid,text,suppliers,bigint,text)":"c3a0fb76a2773755271431cf2502a185","private.supplier_result(uuid,uuid,boolean)":"5549cc3109e0c719ee4d502b97f18218","private.supplier_text(text,integer,text)":"b2b28fea1e4615593f43bb7bb0843366","private.supplier_waiting(uuid)":"61c5122d22c77226240282f16ce98e82","private.tro_ly_cua(text)":"f52660b5edec0fbbc863da827591109b","private.tro_ly_khach()":"fd63d26591f78c30eee7fdf4a5032cbd","private.tro_ly_loi_khach()":"5e74d8a5a06123d3ad2bbbec14d0074f","private.tro_ly_tim(text)":"91b2577e967156824f397b9b55b22c97","private.vn_day_start()":"2aa3d3994d985c7e03c97e60370141e3","private.week_cash(date)":"d385be0e732fb7ec770fbcb02fb49cfb"}';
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
  select string_agg(x, ', ' order by x) into la from unnest('{20261204144726,20261204144731,20261204144735,20261204145614,20261204190000,20261205100000,20261205120000,20261205140000,20261205160000,20261205170000,20261205180000,20261205190000,20261206100000,20261206120000,20261206140000,20261206160000,20261206180000,20261206200000,20261206220000,20261206230000,20261207000000,20261207100000,20261207120000,20261207140000,20261211100000,20261214100000,20261214200000,20261214300000,20261214400000,20261214500000,20261214600000,20261214700000,20261214800000,20261214900000,20261214950000,20261214960000,20261214970000,20261214980000,20261215100000,20261215200000,20261215300000,20261216100000,20261216200000,20261216300000,20261216400000,20261216500000,20261216600000,20261216700000,20261216800000,20261216900000,20261217100000,20261218100000,20261218200000,20261218300000,20261218400000,20261218500000,20261218700000,20261218800000,20261218900000,20261219100000,20261219200000,20261219300000,20261219400000,20261220100000,20261220200000,20261221100000,20261222100000,20261222200000,20261222300000,20261222400000,20261222500000,20261222600000}'::text[]) x where not exists (select 1 from supabase_migrations.schema_migrations s where s.version = x);
  if la is not null then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ thiếu migration mà bản chính phải có từ 22/12/2026: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;
  select string_agg(s.version, ', ' order by s.version) into la from supabase_migrations.schema_migrations s
   where s.version > '20261222600000' and not exists (select 1 from pg_temp.hh86_len_mig x where x.so = s.version);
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
  if kiem0 is not null and kiem0 ->> 'ket_qua' is distinct from 'dat' then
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
    select 1 tt, 'KẾT QUẢ, BẢN CHÍNH' muc, null truoc, null sau, case when (select count(*) from supabase_migrations.schema_migrations where version > '20261222600000') = 31 then 'ĐÃ LÊN ĐỦ' else 'CHƯA ĐỦ' end kl
    union all select 2, 'Migration vừa thêm / có sẵn', d ->> 'cu', (31)::text, 'Thêm ' || (d ->> 'moi') || coalesce('. Có sẵn, bỏ qua: ' || (d ->> 'ds_cu'), '')
    union all select 2 + v.tt, v.ten, t ->> v.k, s ->> v.k, case when t -> v.k = s -> v.k then 'Bằng nhau' else 'KHÁC NHAU' end
      from (values (1, 'Tổng nợ khách (đồng)', 'no'), (2, 'Số đơn', 'don'), (3, 'Tổng tiền đơn (đồng)', 'tien_don'), (4, 'Số lần thu', 'so_thu'), (5, 'Tổng tiền thu (đồng)', 'tien_thu'), (6, 'Số khách', 'khach')) v(tt, ten, k)
    union all select 9, 'Dữ liệu cũ, mọi bảng', null, null, 'Giữ nguyên từng dòng'
    union all select 10, 'Tự kiểm', case d ->> 'kiem0' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' when 'khong_kiem_duoc' then 'Không kiểm được' else 'Chưa có' end,
      case d ->> 'kiem1' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, case when d ->> 'kiem1' = 'dat' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
    union all select 11, 'Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)', null, d ->> 'kho', case when d ->> 'kho' = 'Đạt / Đạt' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
  ) b
 order by b.tt;
