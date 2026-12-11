-- HH86 Food — Bước 3b Phần 1: "Hàng hoàn về", hạn trả hàng trong Cài đặt, ai chịu hàng hỏng (chủ duyệt 11/12/2026).
--
-- Không xóa dòng nào, không sửa dữ liệu cũ.
--   1. Bảng mới public.returned_goods ("Hàng hoàn về"): mỗi dòng là một sản phẩm của đơn, số lượng nhận lại và tình trạng
--        resell  = Bán lại được: lãi không đổi (như trước nay: giá vốn phần trả đã được trừ khỏi lãi đơn);
--        discard = Hỏng, bỏ đi, kèm "ai chịu" (payer):
--          shop     = HH86 chịu: số lượng × giá vốn đã ghi của dòng đơn (chụp lại lúc ghi) thành dòng "Hàng hoàn hỏng"
--                     trong lãi tháng, theo ngày ghi (giờ Việt Nam). Công nợ của khách không đổi.
--          customer = Khách chịu: kết quả như thể phần hàng đó chưa từng được trả.
--                     * Nguồn là lần trả hàng: máy chủ ghi dòng điều chỉnh loại customer_bears ("Khách chịu hàng hỏng"),
--                       cùng sản phẩm, số lượng (dương), đơn giá của lần trả, đã duyệt (cột charge_adjustment_id).
--                       Công nợ tính lại phần đó (gồm thu thêm như đơn gốc); lãi tháng của đơn không giảm thêm.
--                     * Nguồn là đơn hủy / Hủy việc giao: máy chủ tạo khoản nợ riêng loại damage ("Tiền hàng hỏng khách chịu")
--                       = số lượng × đơn giá dòng đơn + thu thêm theo tỉ lệ của đơn; hạn trả theo số ngày trả nợ của khách.
--                       Lãi tháng (theo ngày ghi) cộng tiền hàng và giá vốn phần đó.
--                     Bỏ dòng: điều chỉnh trừ lại đúng số đó, hoặc khoản nợ damage thôi tính; tiền khách đã trả dư thành
--                     tiền trả trước như Bước 1.
--      App gợi ý "ai chịu" theo lý do trả (Hàng lỗi, Giao trễ → HH86; đổi ý, không nhận, sai địa chỉ → khách; Khác → chủ chọn).
--      Một sản phẩm tách được nhiều dòng (ví dụ 3 kg bán lại được, 2 kg bỏ đi). Ghi chú dùng để ghi nguyên nhân.
--      Nguồn của dòng (đúng một):
--        adjustment_id: lần trả hàng đã duyệt;
--        reversal_id:   lần Hủy việc giao đã duyệt (hủy cả đơn, hoặc "Đưa về chưa giao" khi hàng về bị hỏng);
--        cả hai trống:  đơn đã hủy loại "giao không thành" (hủy thẳng, không qua Hủy việc giao).
--      Không ghi quá số lượng của nguồn (tính cả các dòng đã ghi, trừ dòng đã bỏ).
--      Chỉ chủ ghi. Không sửa, không xóa; ghi sai thì chủ "Bỏ dòng" có lý do.
--      Bảng này thay cho cột "nhập lại kho" đã bàn trước: dòng "Bán lại được" (chưa bỏ) là nguồn nhập lại kho khi làm kho
--      sau này (có sản phẩm, đơn vị, số lượng, ngày ghi, khóa riêng id để nối).
--   2. Quyền xem: chủ, kế toán xem hết; bán hàng xem dòng của khách mình phụ trách; marketing không xem.
--      Giá vốn chụp lại (unit_cost) chỉ chủ và kế toán đọc được, qua hàm public.hh86_gia_von_hang_hoan(); người dùng app
--      không đọc thẳng được cột này.
--   3. Lãi tháng (private.month_figures): thêm "returned_discard" (Hàng hoàn hỏng), trừ vào lãi sau chi phí và lãi ròng.
--      Dòng hỏng mà dòng đơn chưa có giá vốn: tính là thiếu giá vốn (lãi N/A, có trong danh sách thiếu).
--   4. Nhãn "Chưa ghi hàng về" chỉ cho các lần trả hoặc hủy từ lúc áp dụng file này: public.hh86_hang_hoan_tu() trả về mốc đó.
--   5. Hạn trả hàng: cột settings.return_days (mặc định 14, 1–365, chỉ chủ sửa, có nhật ký) thay số 30 ghi cứng.
--      Quá hạn không chặn chủ; kế toán, bán hàng ghi quá hạn thì chờ chủ duyệt như trước.
--   6. Khoản nợ: loại 'damage' và cột returned_goods_id. Tiền dư (credit_releases): nguồn 'damage'.
--      Điều chỉnh đơn: loại 'customer_bears', chỉ máy chủ tạo.
--   7. Sao lưu: 31 bảng.

-- 1. Bảng --------------------------------------------------------------------------------------------------------
create table public.returned_goods (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id),
  customer_id    uuid not null references public.customers (id),
  order_line_id  uuid not null references public.order_lines (id),
  adjustment_id  uuid references public.order_adjustments (id),
  reversal_id    uuid references public.delivery_reversals (id),
  sku            text not null references public.products (sku),
  unit           text not null,
  qty            numeric(12, 3) not null check (qty > 0),
  condition      text not null check (condition in ('resell', 'discard')),
  payer          text check (payer in ('shop', 'customer')),
  charge_adjustment_id uuid references public.order_adjustments (id),
  unit_cost      bigint check (unit_cost >= 0),
  recorded_on    date not null default private.vn_today(),
  note           text check (length(note) <= 500),
  voided_at      timestamptz,
  voided_by      uuid,
  void_reason    text check (length(void_reason) <= 500),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  check (num_nonnulls(adjustment_id, reversal_id) <= 1),
  check ((condition = 'discard') = (payer is not null)),
  check (charge_adjustment_id is null or (payer = 'customer' and adjustment_id is not null)),
  check ((voided_at is null) = (void_reason is null))
);
comment on table public.returned_goods is
  'Hàng hoàn về (11/12/2026). Mỗi dòng: một sản phẩm của đơn, số lượng nhận lại, tình trạng resell (Bán lại được) hoặc '
  'discard (Hỏng, bỏ đi: số lượng × giá vốn chụp lại thành "Hàng hoàn hỏng" trong lãi tháng theo ngày ghi). '
  'Nguồn: lần trả hàng (adjustment_id), lần Hủy việc giao (reversal_id), hoặc đơn hủy "giao không thành" (cả hai trống). '
  'Chỉ chủ ghi; không sửa, không xóa; ghi sai thì "Bỏ dòng" có lý do. Dòng resell chưa bỏ là nguồn nhập lại kho sau này.';
comment on column public.returned_goods.unit_cost is 'Giá vốn đã ghi của dòng đơn, máy chủ chụp lại lúc ghi. Chỉ chủ và kế toán đọc (qua hh86_gia_von_hang_hoan).';
comment on column public.returned_goods.recorded_on is 'Ngày ghi (giờ Việt Nam), máy chủ ghi. Lãi tháng tính theo ngày này.';
comment on column public.returned_goods.payer is 'Ai chịu hàng hỏng: shop = HH86 chịu (lãi giảm), customer = khách chịu (như thể phần đó chưa trả). Chỉ có khi condition = discard.';
comment on column public.returned_goods.charge_adjustment_id is 'Khách chịu, nguồn là lần trả hàng: dòng điều chỉnh customer_bears máy chủ ghi để tính lại tiền phần hàng đó.';
comment on column public.returned_goods.note is 'Nguyên nhân (ví dụ lỗi nhà sản xuất). Không bắt buộc.';
create index returned_goods_order_idx on public.returned_goods (order_id);
create index returned_goods_customer_idx on public.returned_goods (customer_id);
create index returned_goods_line_idx on public.returned_goods (order_line_id);
create index returned_goods_adjustment_idx on public.returned_goods (adjustment_id);
create index returned_goods_reversal_idx on public.returned_goods (reversal_id);
create index returned_goods_recorded_idx on public.returned_goods (recorded_on);
create index returned_goods_created_by_idx on public.returned_goods (created_by);
create index returned_goods_sku_idx on public.returned_goods (sku);
create index returned_goods_charge_adj_idx on public.returned_goods (charge_adjustment_id);

-- 5. Hạn trả hàng trong Cài đặt -----------------------------------------------------------------------------------
alter table public.settings add column return_days integer not null default 14 check (return_days between 1 and 365);
comment on column public.settings.return_days is 'Hạn trả hàng (ngày) kể từ lần giao sau cùng. Mặc định 14. Quá hạn: chủ vẫn ghi được, app cảnh báo; kế toán, bán hàng ghi thì chờ chủ duyệt. Chỉ chủ sửa.';
create or replace function private.adjustment_is_late(lid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((now() at time zone 'Asia/Ho_Chi_Minh')::date
           - coalesce((o.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date, o.delivery_on)
           > (select st.return_days from public.settings st where st.id = 1), false)
    from public.order_lines l join public.orders o on o.id = l.order_id
   where l.id = lid
$$;

-- 6. Loại mới của điều chỉnh, khoản nợ, tiền dư ------------------------------------------------------------------------
alter table public.order_adjustments drop constraint order_adjustments_kind_check;
alter table public.order_adjustments add constraint order_adjustments_kind_check
  check (kind in ('short', 'wrong_item', 'return', 'price_change', 'entry_fix', 'customer_bears'));
comment on column public.order_adjustments.kind is 'short, wrong_item, return, price_change, entry_fix; customer_bears = Khách chịu hàng hỏng (chỉ máy chủ ghi, từ Hàng hoàn về).';
-- Chỉ máy chủ (khi ghi hoặc bỏ dòng Hàng hoàn về) tạo được điều chỉnh customer_bears.
create or replace function private.adjustments_bears_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind = 'customer_bears' and coalesce(current_setting('hh86.rg', true), '') = '' then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return new;
end $$;
create trigger c_bears_guard before insert on public.order_adjustments
  for each row execute function private.adjustments_bears_guard();
revoke all on function private.adjustments_bears_guard() from public;

alter table public.receivables drop constraint receivables_source_kind_check;
alter table public.receivables add constraint receivables_source_kind_check check (source_kind in ('order', 'opening', 'fee', 'damage'));
alter table public.receivables add column returned_goods_id uuid references public.returned_goods (id);
alter table public.receivables add constraint receivables_damage_rg check ((source_kind = 'damage') = (returned_goods_id is not null));
comment on column public.receivables.returned_goods_id is 'Khoản nợ damage ("Tiền hàng hỏng khách chịu"): dòng Hàng hoàn về đã tạo ra nó.';
create index receivables_returned_goods_idx on public.receivables (returned_goods_id) where returned_goods_id is not null;
alter table public.credit_releases drop constraint credit_releases_source_check;
alter table public.credit_releases add constraint credit_releases_source_check check (source in ('adjustment', 'cancel', 'shipping', 'damage'));

-- Khoản nợ: cột "đã bỏ" chỉ máy chủ ghi (Hủy việc giao, Bỏ dòng cước, Bỏ dòng hàng hoàn về khách chịu).
create or replace function private.receivables_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r text := private.effective_role();
begin
  if (new.voided_at, new.voided_by, new.voided_reversal_id) is distinct from (old.voided_at, old.voided_by, old.voided_reversal_id) then
    if current_user in ('anon', 'authenticated')
       or (coalesce(current_setting('hh86.reversal', true), '') = '' and coalesce(current_setting('hh86.shipping', true), '') = ''
           and coalesce(current_setting('hh86.rg', true), '') = '')
       or old.voided_at is not null then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    if not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'voided_reversal_id', 'total_amount']) then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    return new;
  end if;
  if (new.source_kind, new.order_id, new.shipping_id, new.returned_goods_id)
     is distinct from (old.source_kind, old.order_id, old.shipping_id, old.returned_goods_id) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if r = 'system' then
    return new;
  end if;
  if r = 'owner' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'reconcile_status', 'note', 'total_amount']) then
    return new;
  end if;
  if r = 'accountant' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'total_amount']) then
    return new;
  end if;
  raise exception 'HH86_FIELD_NOT_ALLOWED';
end $$;

-- Quy tắc ---------------------------------------------------------------------------------------------------------
create or replace function private.returned_goods_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r      text := private.effective_role();
  o      record;
  l      record;
  a      record;
  d      record;
  cap    numeric;
  used   numeric;
begin
  if tg_op = 'INSERT' then
    if r not in ('owner', 'system') then
      raise exception 'HH86_RG_OWNER_ONLY';
    end if;
    select * into o from public.orders where id = new.order_id;
    if o.id is null then
      raise exception 'HH86_RG_BAD_SOURCE';
    end if;
    if new.adjustment_id is not null then
      -- Lần trả hàng đã duyệt của đơn này; dòng đơn lấy theo lần trả.
      select adj.* into a from public.order_adjustments adj join public.order_lines ln on ln.id = adj.order_line_id
       where adj.id = new.adjustment_id and ln.order_id = new.order_id;
      if a.id is null or a.kind <> 'return' or a.status <> 'approved' then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
      if new.order_line_id is not null and new.order_line_id <> a.order_line_id then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
      new.order_line_id := a.order_line_id;
      cap := abs(a.qty_change);
    elsif new.reversal_id is not null then
      -- Lần Hủy việc giao đã duyệt của đơn này (hủy cả đơn hoặc Đưa về chưa giao).
      select * into d from public.delivery_reversals where id = new.reversal_id and order_id = new.order_id;
      if d.id is null or d.status <> 'approved' then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
    else
      -- Đơn hủy "giao không thành" thẳng (không qua Hủy việc giao).
      if o.status <> 'cancelled' or o.cancel_kind is distinct from 'failed_delivery'
         or exists (select 1 from public.delivery_reversals x
                     where x.order_id = o.id and x.kind = 'cancel_order' and x.status = 'approved') then
        raise exception 'HH86_RG_BAD_SOURCE';
      end if;
    end if;
    select * into l from public.order_lines where id = new.order_line_id and order_id = new.order_id;
    if l.id is null or (new.adjustment_id is null and l.removed_at is not null) then
      raise exception 'HH86_RG_BAD_LINE';
    end if;
    if cap is null then
      cap := l.qty_ordered;
    end if;
    if coalesce(new.qty, 0) <= 0 then
      raise exception 'HH86_RG_QTY_REQUIRED';
    end if;
    if new.condition = 'discard' and new.payer is null then
      raise exception 'HH86_RG_PAYER_REQUIRED';
    end if;
    -- Không ghi quá số lượng của nguồn (cộng các dòng chưa bỏ của cùng nguồn, cùng dòng đơn).
    select coalesce(sum(g.qty), 0) into used from public.returned_goods g
     where g.order_line_id = new.order_line_id and g.voided_at is null
       and g.adjustment_id is not distinct from new.adjustment_id
       and g.reversal_id is not distinct from new.reversal_id;
    if used + new.qty > cap then
      raise exception 'HH86_RG_QTY_TOO_MUCH';
    end if;
    new.customer_id := o.customer_id;
    new.sku := l.sku;
    new.unit := l.unit;
    -- Giá vốn đã ghi của dòng đơn (bản mới nhất, đúng sản phẩm của dòng), chụp lại lúc ghi.
    new.unit_cost := (select c.unit_cost from public.order_line_costs c
                       where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null
                       order by c.id desc limit 1);
    new.note := nullif(btrim(new.note), '');
    new.recorded_on := private.vn_today();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    -- Ai chịu: bắt buộc khi hỏng, bỏ trống khi bán lại được.
    if new.condition = 'resell' then
      new.payer := null;
    elsif new.payer is null then
      raise exception 'HH86_RG_PAYER_REQUIRED';
    end if;
    new.charge_adjustment_id := null;
    if new.condition = 'discard' and new.payer = 'customer' and new.adjustment_id is not null then
      new.charge_adjustment_id := private.rg_bears_adjustment(new.adjustment_id, new.qty, null);
    end if;
    return new;
  end if;

  -- UPDATE: chỉ "Bỏ dòng" một lần, có lý do.
  if old.voided_at is not null
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'void_reason']) then
    raise exception 'HH86_RG_LOCKED';
  end if;
  if r not in ('owner', 'system') then
    raise exception 'HH86_RG_OWNER_ONLY';
  end if;
  new.void_reason := nullif(btrim(new.void_reason), '');
  if new.void_reason is null then
    raise exception 'HH86_RG_VOID_REASON_REQUIRED';
  end if;
  new.voided_at := now();
  new.voided_by := auth.uid();
  return new;
end $$;

-- Khách chịu, nguồn là lần trả hàng: ghi điều chỉnh customer_bears (số lượng dương khi ghi, âm khi bỏ dòng), đã duyệt.
create or replace function private.rg_bears_adjustment(p_adjustment uuid, p_qty numeric, p_void_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a   record;
  nid uuid := gen_random_uuid();
begin
  -- Chỉ gọi từ quy tắc của bảng Hàng hoàn về (trong trigger), không gọi thẳng được.
  if pg_trigger_depth() = 0 then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  select * into a from public.order_adjustments where id = p_adjustment;
  perform set_config('hh86.rg', p_adjustment::text, true);
  insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status)
  values (nid, a.order_line_id, 'customer_bears', a.sku, a.unit_price,
          case when p_void_reason is null then p_qty else -p_qty end,
          left(case when p_void_reason is null then 'Khách chịu hàng hỏng (hàng hoàn về)'
                    else 'Bỏ dòng khách chịu hàng hỏng: ' || p_void_reason end, 500),
          'approved');
  perform set_config('hh86.rg', '', true);
  return nid;
end $$;
revoke all on function private.rg_bears_adjustment(uuid, numeric, text) from public;
-- Quy tắc ghi (chạy theo quyền người dùng) cần gọi được hàm này; hàm tự chặn khi gọi ngoài trigger.
grant execute on function private.rg_bears_adjustment(uuid, numeric, text) to authenticated;

-- Khách chịu, nguồn là đơn hủy / Hủy việc giao: khoản nợ damage. Bỏ dòng: khoản nợ thôi tính hoặc điều chỉnh trừ lại.
create or replace function private.returned_goods_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l        record;
  o        record;
  pay_days integer;
  goods    bigint;
  rid      uuid;
begin
  if tg_op = 'INSERT' then
    if new.condition = 'discard' and new.payer = 'customer' and new.adjustment_id is null then
      select * into l from public.order_lines where id = new.order_line_id;
      select * into o from public.orders where id = new.order_id;
      select coalesce(c.pay_days, g.default_pay_days, 0) into pay_days
        from public.customers c join public.customer_groups g on g.code = c.group_code where c.id = new.customer_id;
      goods := round(new.qty * l.unit_price)::bigint;
      insert into public.receivables
        (customer_id, source_kind, order_id, returned_goods_id, goods_amount, surcharge_amount, arisen_on, due_on)
      values
        (new.customer_id, 'damage', new.order_id, new.id, goods, private.surcharge_of(goods, o.surcharge_bp),
         new.recorded_on, new.recorded_on + coalesce(pay_days, 0));
    end if;
    return null;
  end if;
  if new.voided_at is not null and old.voided_at is null and new.payer = 'customer' then
    if new.charge_adjustment_id is not null then
      perform private.rg_bears_adjustment(new.adjustment_id, new.qty, new.void_reason);
    else
      select rv.id into rid from public.receivables rv where rv.returned_goods_id = new.id and rv.voided_at is null;
      if rid is not null then
        select * into o from public.orders where id = new.order_id;
        perform set_config('hh86.rg', new.id::text, true);
        update public.receivables set voided_at = now(), voided_by = auth.uid() where id = rid;
        perform private.release_overpaid(rid, 'damage', null, left(format('Đơn #%s: bỏ dòng hàng hỏng khách chịu: %s', o.order_no, new.void_reason), 500));
        perform set_config('hh86.rg', '', true);
      end if;
    end if;
  end if;
  return null;
end $$;
revoke all on function private.returned_goods_after() from public;

create trigger a_block_delete before delete on public.returned_goods
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.returned_goods
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.returned_goods
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.returned_goods
  for each row execute function private.returned_goods_guard();
create trigger y_after after insert or update on public.returned_goods
  for each row execute function private.returned_goods_after();
create trigger z_audit after insert or update on public.returned_goods
  for each row execute function private.audit();
revoke all on function private.returned_goods_guard() from public;

-- 2. Quyền ---------------------------------------------------------------------------------------------------------
alter table public.returned_goods enable row level security;
-- Người dùng app đọc mọi cột trừ giá vốn; ghi được các ô người dùng nhập (máy chủ tự điền phần còn lại).
-- Supabase mặc định cấp toàn bảng cho anon, authenticated: thu lại trước, rồi cấp theo từng cột.
revoke all on public.returned_goods from anon, authenticated;
grant select (id, order_id, customer_id, order_line_id, adjustment_id, reversal_id, sku, unit, qty, condition,
              payer, charge_adjustment_id, recorded_on, note, voided_at, voided_by, void_reason, created_at, created_by)
  on public.returned_goods to authenticated;
grant insert (id, order_id, order_line_id, adjustment_id, reversal_id, qty, condition, payer, note) on public.returned_goods to authenticated;
grant update (void_reason) on public.returned_goods to authenticated;
-- Chủ, kế toán xem hết; bán hàng xem dòng của khách mình phụ trách; marketing không xem.
create policy returned_goods_select on public.returned_goods for select to authenticated
  using (private.can_see_customer(customer_id));
create policy returned_goods_insert on public.returned_goods for insert to authenticated
  with check (private.has_role('owner'));
create policy returned_goods_update on public.returned_goods for update to authenticated
  using (private.has_role('owner')) with check (private.has_role('owner'));

-- Giá vốn chụp lại: chỉ chủ và kế toán.
create function public.hh86_gia_von_hang_hoan()
returns table (id uuid, unit_cost bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return query select g.id, g.unit_cost from public.returned_goods g;
end $$;
revoke all on function public.hh86_gia_von_hang_hoan() from public, anon;
grant execute on function public.hh86_gia_von_hang_hoan() to authenticated;

-- 4. Mốc bắt đầu nhãn "Chưa ghi hàng về": lúc áp dụng file này (ghi cứng vào hàm, không thêm bảng hay cột).
do $$
begin
  execute format($f$
    create function public.hh86_hang_hoan_tu() returns timestamptz
    language sql immutable set search_path = '' as $b$select %L::timestamptz$b$
  $f$, now()::text);
end $$;
comment on function public.hh86_hang_hoan_tu() is 'Mốc áp dụng "Hàng hoàn về": lần trả hàng hoặc hủy giao không thành từ mốc này mới có nhãn "Chưa ghi hàng về".';
revoke all on function public.hh86_hang_hoan_tu() from public, anon;
grant execute on function public.hh86_hang_hoan_tu() to authenticated;

-- 3. Lãi tháng: như 20261207120000, thêm "Hàng hoàn hỏng" HH86 chịu (returned_discard) và tiền hàng hỏng khách chịu
--    của đơn hủy (damage_revenue, damage_cost) theo ngày ghi. Khách chịu khi trả hàng: điều chỉnh customer_bears đã nằm
--    trong các điều chỉnh của đơn (tháng của đơn), nên doanh thu và giá vốn phần đó quay lại, không cần dòng riêng -------------------------------
create or replace function private.month_figures(p_month date)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', p_month)::date;
  r json;
begin
  with ord as (
    select o.id, o.order_no, o.customer_id, o.goods_total, coalesce(o.shipping_cost, 0) as ship, o.profit_approved_at
      from public.orders o
     where o.status = 'delivered' and private.order_month(o.delivered_at, o.delivery_on) = m
  ), cancelled as (
    select o.id, coalesce(o.shipping_cost, 0) as ship
      from public.orders o
     where o.status = 'cancelled'
       and date_trunc('month', (coalesce(o.cancelled_at,
             (select max(d.decided_at) from public.delivery_reversals d
               where d.order_id = o.id and d.kind = 'cancel_order' and d.status = 'approved'))
             at time zone 'Asia/Ho_Chi_Minh'))::date = m
  ), lines as (
    select l.id, l.order_id, l.sku, l.qty_ordered as qty,
           (select c.unit_cost from public.order_line_costs c
             where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as cost
      from public.order_lines l join ord on ord.id = l.order_id
     where l.removed_at is null
  ), adj as (
    select a.id, l.order_id, a.goods_change, a.qty_change as qty, a.sku,
           case when ln.id is not null and a.sku = ln.sku then ln.cost
                else coalesce((select c.unit_cost from public.order_line_costs c where c.adjustment_id = a.id order by c.id desc limit 1),
                              private.current_cost(a.sku)) end as cost
      from public.order_adjustments a
      join public.order_lines l on l.id = a.order_line_id
      join ord on ord.id = l.order_id
      left join lines ln on ln.id = a.order_line_id
     where a.status = 'approved'
  ), items as (
    select order_id, sku, qty, cost, null::uuid as adj_id from lines
    union all
    select order_id, sku, qty, cost, id from adj where qty <> 0
  ), per_order as (
    select ord.id, ord.order_no, ord.customer_id, ord.profit_approved_at,
           ord.goods_total + coalesce((select sum(a.goods_change) from adj a where a.order_id = ord.id), 0) as revenue,
           ord.ship + coalesce((select sum(e.amount) from public.order_expenses e where e.order_id = ord.id), 0) as expenses
      from ord
  ), canc as (
    select count(*)::int as cnt,
           coalesce(sum(c.ship), 0)::bigint as lost_ship,
           coalesce(sum((select sum(e.amount) from public.order_expenses e where e.order_id = c.id)), 0)::bigint as other
      from cancelled c
  ), rs as (
    select coalesce(sum(s.amount), 0)::bigint as shipping,
           coalesce(sum(s.amount) filter (where s.payer_case = 'shop_billed'), 0)::bigint as fee
      from public.return_shippings s
     where s.voided_at is null and s.amount is not null and date_trunc('month', s.recorded_on)::date = m
  ), rgd as (
    -- Hàng hoàn hỏng: theo ngày ghi; mỗi dòng làm tròn như giá vốn dòng đơn.
    select g.id, g.order_id, g.sku, g.qty, g.unit_cost
      from public.returned_goods g
     where g.voided_at is null and g.condition = 'discard' and g.payer = 'shop' and date_trunc('month', g.recorded_on)::date = m
  ), dmg as (
    -- Tiền hàng hỏng khách chịu của đơn hủy / Hủy việc giao: tiền hàng của khoản nợ damage, giá vốn chụp lại.
    select g.id, g.order_id, g.sku, g.qty, g.unit_cost, rv.goods_amount
      from public.returned_goods g join public.receivables rv on rv.returned_goods_id = g.id and rv.voided_at is null
     where g.voided_at is null and date_trunc('month', g.recorded_on)::date = m
  ), rg as (
    select coalesce((select sum(floor(qty * unit_cost + 0.5)) from rgd where unit_cost is not null), 0)::bigint as discard,
           coalesce((select sum(goods_amount) from dmg), 0)::bigint as dmg_rev,
           coalesce((select sum(floor(qty * unit_cost + 0.5)) from dmg where unit_cost is not null), 0)::bigint as dmg_cost,
           ((select count(*) from rgd where unit_cost is null) + (select count(*) from dmg where unit_cost is null))::int as missing
  ), tot as (
    select count(*)::int as orders_count,
           (coalesce(sum(revenue), 0) + (select dmg_rev from rg))::bigint as revenue,
           coalesce(sum(expenses), 0)::bigint as expenses,
           count(*) filter (where profit_approved_at is null)::int as unapproved
      from per_order
  ), costs as (
    select (count(*) filter (where cost is null) + (select missing from rg))::int as missing,
           (coalesce(sum(floor(qty * cost + 0.5)) filter (where cost is not null), 0) + (select dmg_cost from rg))::bigint as cost
      from items
  ), gen as (
    select coalesce(sum(e.amount), 0)::bigint as general,
           coalesce(sum(e.amount) filter (where c.is_salary), 0)::bigint as salary
      from public.monthly_expenses e join public.expense_categories c on c.id = e.category_id
     where e.month = m
  ), x as (
    select tot.expenses + canc.lost_ship + canc.other + rs.shipping as all_expenses, rs.fee, rg.discard from tot, canc, rs, rg
  )
  select json_build_object(
    'month', m,
    'orders_count', tot.orders_count,
    'revenue', tot.revenue,
    'ship_fee_income', rs.fee,
    'cost', case when costs.missing = 0 then costs.cost end,
    'gross', case when costs.missing = 0 then tot.revenue - costs.cost end,
    'order_expenses', x.all_expenses,
    'delivered_expenses', tot.expenses,
    'cancelled_orders', canc.cnt,
    'cancelled_lost_ship', canc.lost_ship,
    'cancelled_other_expenses', canc.other,
    'return_shipping', rs.shipping,
    'returned_discard', x.discard,
    'damage_revenue', (select dmg_rev from rg),
    'damage_cost', (select dmg_cost from rg),
    'profit_after', case when costs.missing = 0 then tot.revenue + x.fee - costs.cost - x.all_expenses - x.discard end,
    'general_expenses', gen.general,
    'salary_total', gen.salary,
    'net', case when costs.missing = 0 then tot.revenue + x.fee - costs.cost - x.all_expenses - x.discard - gen.general end,
    'missing_cost_lines', costs.missing,
    'unapproved_orders', tot.unapproved,
    'missing_list', (select coalesce(json_agg(z.j order by z.order_no, z.product), '[]'::json) from (
                       select o.order_no, p.name as product,
                              json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name, 'adjustment', i.adj_id is not null) as j
                         from items i join ord o on o.id = i.order_id join public.customers cu on cu.id = o.customer_id
                         join public.products p on p.sku = i.sku where i.cost is null
                       union all
                       select o.order_no, p.name,
                              json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name, 'adjustment', false, 'returned', true)
                         from rgd g join public.orders o on o.id = g.order_id join public.customers cu on cu.id = o.customer_id
                         join public.products p on p.sku = g.sku where g.unit_cost is null
                       union all
                       select o.order_no, p.name,
                              json_build_object('order_no', o.order_no, 'customer', cu.name, 'product', p.name, 'adjustment', false, 'returned', true)
                         from dmg g join public.orders o on o.id = g.order_id join public.customers cu on cu.id = o.customer_id
                         join public.products p on p.sku = g.sku where g.unit_cost is null) z),
    'unapproved_list', (select coalesce(json_agg(json_build_object('order_no', po.order_no, 'customer', cu.name) order by po.order_no), '[]'::json)
                          from per_order po join public.customers cu on cu.id = po.customer_id where po.profit_approved_at is null))
    into r
    from tot, costs, gen, canc, rs, x;
  return r;
end $$;

-- 5. Sao lưu: 31 bảng (returned_goods sau return_shippings; khôi phục tắt trigger nên thứ tự không vướng) ---------------------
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
    'payment_allocations', 'contacts', 'balance_checks', 'cash_checks', 'backup_log', 'audit_log'];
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
