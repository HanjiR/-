-- Công nợ nhà cung cấp (NCC), bước N1 (chủ DUYỆT 22/12/2026, thiết kế docs/cong-no-ncc.md): ba bảng mới, quyền xem, nợ đầu kỳ, ghi tay, trả tiền, bỏ dòng.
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
