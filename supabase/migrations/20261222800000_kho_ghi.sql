-- Kho thành phẩm, bước 1b (chủ DUYỆT 22/12/2026): các hàm ghi kho. Chỉ CHỦ ghi. Gắn với đơn hàng: file 20261222900000.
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
