-- Kho thành phẩm, bước 1a (chủ DUYỆT 22/12/2026, thiết kế docs/kho-thanh-pham.md): năm bảng mới, quyền xem, sao lưu 31 lên 38 bảng (gồm hai bảng NCC ở file 20261222650000).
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
