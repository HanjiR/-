-- Bộ thử ngẫu nhiên + Codex (15/12/2026), mục 4–5. Chỉ sửa hàm và quy tắc kiểm; không thêm cột, không đổi quyền.
-- Mục 4: ghi hàng hoàn về khóa các dòng của đơn TRƯỚC mọi phép cộng (số của nguồn và số của lần giao), rồi mới đọc lại và kiểm.
--   Hai người cùng ghi cho một nguồn thì người sau chờ người trước xong, rồi thấy đúng số đã ghi.
-- Mục 5: mọi thao tác đổi hiệu lực khoản nợ (bỏ dòng cước, hủy việc giao, bỏ dòng hàng hỏng khách chịu) khóa khách trước,
--   giống lúc thu tiền. Sau khi có khóa mới đọc lại phân bổ và giải phóng tiền dư, trong cùng giao dịch.

CREATE OR REPLACE FUNCTION private.returned_goods_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    -- Mục 4 (15/12/2026): khóa các dòng của đơn (cùng thứ tự với điều chỉnh) trước mọi phép cộng; các câu đọc sau đều thấy số mới nhất.
    perform 1 from public.order_lines x where x.order_id = new.order_id order by x.id for update;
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
    -- Soát chéo mục 8c: cộng mọi nguồn (trả hàng, hủy, giao không thành) trên dòng đơn, không vượt số đã giao của dòng.
    -- Codex mục 7 (14/12/2026): chỉ cộng hàng về của CÙNG lần giao (giao, Đưa về chưa giao, giao lại là hai lần giao khác nhau).
    if (select coalesce(sum(g.qty), 0) from public.returned_goods g where g.order_line_id = new.order_line_id and g.voided_at is null
          and private.rg_delivery_of(g.order_id, g.adjustment_id, g.reversal_id)
              is not distinct from private.rg_delivery_of(new.order_id, new.adjustment_id, new.reversal_id)) + new.qty
       > l.qty_ordered + coalesce((select sum(a2.qty_change) from public.order_adjustments a2
                                    where a2.order_line_id = l.id and a2.sku = l.sku and a2.kind = 'entry_fix' and a2.status = 'approved'), 0) then
      raise exception 'HH86_RG_QTY_TOO_MUCH' using hint = 'Tổng hàng hoàn về của dòng (mọi lần) vượt số đã giao.';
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
end $function$;

CREATE OR REPLACE FUNCTION private.return_shippings_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  pay_days integer;
  rid      uuid;
  ono      bigint;
begin
  if tg_op = 'INSERT' then
    if new.payer_case = 'shop_billed' then
      select coalesce(c.pay_days, g.default_pay_days, 0) into pay_days
        from public.customers c join public.customer_groups g on g.code = c.group_code
       where c.id = new.customer_id;
      insert into public.receivables
        (customer_id, source_kind, order_id, shipping_id, goods_amount, surcharge_amount, arisen_on, due_on)
      values
        (new.customer_id, 'fee', new.order_id, new.id, new.amount, 0, new.recorded_on, new.recorded_on + coalesce(pay_days, 0));
    end if;
    return null;
  end if;
  if new.voided_at is not null and old.voided_at is null then
    select rv.id into rid from public.receivables rv where rv.shipping_id = new.id and rv.voided_at is null;
    if rid is not null then
      select o.order_no into ono from public.orders o where o.id = new.order_id;
      perform set_config('hh86.shipping', new.id::text, true);
      -- Mục 5 (15/12/2026): khóa khách trước khi bỏ khoản nợ (cùng thứ tự với lúc thu tiền).
      perform 1 from public.customers c where c.id = (select rv.customer_id from public.receivables rv where rv.id = rid) for update;
      update public.receivables set voided_at = now(), voided_by = auth.uid() where id = rid;
      perform private.release_overpaid(rid, 'shipping', null, left(format('Đơn #%s: bỏ dòng cước: %s', ono, new.void_reason), 500));
      perform set_config('hh86.shipping', '', true);
    end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.returned_goods_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Soát chéo mục 8a: đơn đã hủy thì phần khách chịu nằm ở khoản nợ hàng hỏng riêng: bỏ khoản đó (nhánh dưới).
    -- Ca biên (14/12/2026): đơn đã hủy thì không ghi điều chỉnh vào đơn (đơn hủy không điều chỉnh được); chỉ bỏ khoản nợ riêng nếu có.
    if new.charge_adjustment_id is not null
       and (select od.status from public.orders od where od.id = new.order_id) <> 'cancelled'
       and not exists (select 1 from public.receivables rv where rv.returned_goods_id = new.id and rv.voided_at is null) then
      perform private.rg_bears_adjustment(new.adjustment_id, new.qty, new.void_reason);
    else
      select rv.id into rid from public.receivables rv where rv.returned_goods_id = new.id and rv.voided_at is null;
      if rid is not null then
        select * into o from public.orders where id = new.order_id;
        perform set_config('hh86.rg', new.id::text, true);
        -- Mục 5 (15/12/2026): khóa khách trước khi bỏ khoản nợ (cùng thứ tự với lúc thu tiền).
        perform 1 from public.customers c where c.id = (select rv.customer_id from public.receivables rv where rv.id = rid) for update;
        update public.receivables set voided_at = now(), voided_by = auth.uid() where id = rid;
        perform private.release_overpaid(rid, 'damage', null, left(format('Đơn #%s: bỏ dòng hàng hỏng khách chịu: %s', o.order_no, new.void_reason), 500));
        perform set_config('hh86.rg', '', true);
      end if;
    end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.delivery_reversals_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o      record;
  src    record;
  rgr    public.returned_goods;
  sq     numeric;
  sg     bigint;
  cum    numeric;
  prev_g bigint;
  cur_g  bigint;
begin
  if new.status <> 'approved' or (tg_op = 'UPDATE' and old.status = 'approved') then
    return null;
  end if;
  perform set_config('hh86.reversal', new.id::text, true);
  select * into o from public.orders where id = new.order_id;
  if new.receivable_id is not null then
    -- Mục 5 (15/12/2026): khóa khách trước khi bỏ khoản nợ (cùng thứ tự với lúc thu tiền).
    perform 1 from public.customers c where c.id = (select rv.customer_id from public.receivables rv where rv.id = new.receivable_id) for update;
    update public.receivables set voided_at = now(), voided_by = auth.uid(), voided_reversal_id = new.id
     where id = new.receivable_id;
    perform private.release_overpaid(new.receivable_id, 'cancel', null, format('Đơn #%s: %s', o.order_no, new.reason));
  end if;
  if new.kind = 'undo_delivery' then
    -- Soát chéo mục 15: cước chiều đi đã chụp vào yêu cầu; để trống trên đơn cho lần giao lại ghi cước mới.
    update public.orders set status = 'confirmed', shipping_cost = null where id = new.order_id;
    update public.order_lines set delivery_status = 'pending', qty_delivered = 0
     where order_id = new.order_id and delivery_status <> 'pending';
  else
    update public.orders
       set status = 'cancelled', cancel_reason = left(new.reason, 500),
           cancel_reason_code = new.reason_code, cancel_kind = new.cancel_kind
     where id = new.order_id;
    -- Soát chéo mục 8a: hàng hỏng khách chịu (ghi qua lần trả hàng) nằm trong khoản nợ của đơn vừa bỏ;
    -- giữ lại thành khoản nợ "hàng hỏng" riêng, ngày phát sinh như cũ.
    -- Ca biên (14/12/2026): số tiền tính lại theo cùng công thức cộng dồn của lần trả (như private.bears_goods) trên các dòng
    -- còn hiệu lực, theo thứ tự ghi; phần làm tròn dư rơi vào dòng sau. Tổng các khoản nợ riêng = đúng số khách đang chịu
    -- trong đơn (bỏ một dòng giữa chừng cũng không lệch 1 đồng). Phần bằng 0 (chiết khấu 100%) thì không tạo khoản nợ.
    for src in
      select distinct g.adjustment_id as id from public.returned_goods g
       where g.order_id = new.order_id and g.voided_at is null and g.charge_adjustment_id is not null and g.adjustment_id is not null
    loop
      select a.qty_change, a.goods_change into sq, sg from public.order_adjustments a where a.id = src.id;
      cum := 0; prev_g := 0;
      for rgr in
        select rg.* from public.returned_goods rg
         where rg.adjustment_id = src.id and rg.voided_at is null and rg.charge_adjustment_id is not null
         order by rg.created_at, rg.id
      loop
        cum := cum + rgr.qty;
        cur_g := round(sg::numeric * cum / sq)::bigint;
        if cur_g - prev_g > 0
           and not exists (select 1 from public.receivables rv where rv.returned_goods_id = rgr.id and rv.voided_at is null) then
          insert into public.receivables (customer_id, source_kind, order_id, returned_goods_id, goods_amount, surcharge_amount, arisen_on, due_on)
          values (rgr.customer_id, 'damage', rgr.order_id, rgr.id, cur_g - prev_g,
                  private.surcharge_of(cur_g, o.surcharge_bp) - private.surcharge_of(prev_g, o.surcharge_bp), rgr.recorded_on,
                  rgr.recorded_on + coalesce((select coalesce(c.pay_days, cg.default_pay_days, 0) from public.customers c
                                              join public.customer_groups cg on cg.code = c.group_code where c.id = rgr.customer_id), 0));
        end if;
        prev_g := cur_g;
      end loop;
    end loop;
    perform private.apply_customer_credit(o.customer_id);
  end if;
  perform set_config('hh86.reversal', '', true);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.release_overpaid(p_receivable uuid, p_source text, p_adjustment uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b       record;
  p       record;
  need_g  bigint;
  need_s  bigint;
  rest    bigint;
  g       bigint;
  s       bigint;
begin
  -- Mục 5: khóa khách rồi mới đọc số dư (thấy mọi lần thu đã chốt trước đó).
  perform 1 from public.customers c where c.id = (select rv.customer_id from public.receivables rv where rv.id = p_receivable) for update;
  select * into b from public.receivable_balances where id = p_receivable;
  if b.id is null or b.total_outstanding >= 0 then
    return;
  end if;
  need_g := least(-b.total_outstanding, greatest(0, -b.goods_outstanding))::bigint;
  need_s := (-b.total_outstanding)::bigint - need_g;
  -- Lượt 1: tiền hàng dư hoàn từ phần tiền hàng, thu thêm dư hoàn từ phần thu thêm.
  for p in
    select pa.payment_id, py.is_deposit, sum(pa.goods_part)::bigint as g, sum(pa.surcharge_part)::bigint as s
      from public.payment_allocations pa join public.payments py on py.id = pa.payment_id
     where pa.receivable_id = p_receivable
     group by pa.payment_id, py.is_deposit
    having sum(pa.goods_part + pa.surcharge_part) > 0
     order by max(pa.id) desc
  loop
    exit when need_g + need_s <= 0;
    g := least(need_g, p.g); s := least(need_s, p.s);
    if g + s > 0 then
      insert into public.credit_releases (customer_id, receivable_id, order_id, payment_id, goods_part, surcharge_part,
                                          to_deposit, source, adjustment_id, reason)
      values (b.customer_id, b.id, b.order_id, p.payment_id, g, s, p.is_deposit, p_source, p_adjustment, p_reason);
      need_g := need_g - g; need_s := need_s - s;
    end if;
  end loop;
  -- Lượt 2 (hiếm): phần lệch giữa tiền hàng và thu thêm lấy từ phần còn lại của các khoản thu (tiền hàng trước).
  rest := need_g + need_s;
  if rest > 0 then
    for p in
      select pa.payment_id, py.is_deposit, sum(pa.goods_part)::bigint as g, sum(pa.surcharge_part)::bigint as s
        from public.payment_allocations pa join public.payments py on py.id = pa.payment_id
       where pa.receivable_id = p_receivable
       group by pa.payment_id, py.is_deposit
      having sum(pa.goods_part + pa.surcharge_part) > 0
       order by max(pa.id) desc
    loop
      exit when rest <= 0;
      g := least(rest, p.g); s := least(rest - g, p.s);
      if g + s > 0 then
        insert into public.credit_releases (customer_id, receivable_id, order_id, payment_id, goods_part, surcharge_part,
                                            to_deposit, source, adjustment_id, reason)
        values (b.customer_id, b.id, b.order_id, p.payment_id, g, s, p.is_deposit, p_source, p_adjustment, p_reason);
        rest := rest - g - s;
      end if;
    end loop;
  end if;
  -- Tiền trả trước tự trừ vào khoản nợ khác của khách (quy tắc cũ). Cọc thì không tự trừ.
  perform private.apply_customer_credit(b.customer_id);
end $function$;

-- Mục 5: sửa khoản nợ (kể cả bỏ khoản nợ) cũng khóa khách trước, như lúc tạo khoản nợ và lúc thu tiền.
drop trigger b_lock_customer on public.receivables;
create trigger b_lock_customer before insert or update on public.receivables
  for each row execute function private.lock_customer_first();
