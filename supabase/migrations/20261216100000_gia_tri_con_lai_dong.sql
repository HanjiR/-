-- Codex soát cdb5910–291cabc (16/12/2026), mục 1–2; Codex soát 609e71c (16/12/2026), mục 1. Chỉ sửa hàm và quy tắc kiểm; không thêm cột, không đổi quyền.
-- Cách tính: mỗi dòng đơn, mỗi sản phẩm, mỗi đơn giá giữ một "giá trị còn lại" (đã gồm đổi giá, phần chiết khấu của dòng).
--   Bớt q trong số còn lại Q của mức giá đó thì giá trị bớt = giá trị còn lại × q / Q (làm tròn), lần bớt cuối lấy hết phần còn lại.
--   Đổi giá chỉ được khi sản phẩm của dòng chỉ còn MỘT mức giá có hàng; phần đổi giá ghi vào đúng mức giá đó (đơn giá của bản ghi).
--   Dòng đang có nhiều mức giá (do Sửa ghi sai) thì chặn đổi giá cả dòng (HH86_PRICE_CHANGE_MIXED): dùng Sửa ghi sai cho từng mức giá.
--   Vì vậy không còn "nhóm giá" số lượng 0 mà giá trị âm (lỗi của bản 15/12), và không còn gộp hai mức giá thành giá bình quân (lỗi 609e71c:
--   1 kg × 100.000 + 1 kg × 200.000, sửa 200.000 thành 180.000 ra 330.000 thay vì 280.000).
-- Mục 1 (cdb5910): 2 kg × 80.000, Sửa ghi sai thành 100.000, giảm giá 40.000, trả hết: nợ về 0.
-- Mục 2a: đổi giá giảm không được làm giá trị còn lại của mức giá âm.
-- Mục 2b: trả hàng, giao thiếu, giao nhầm, Sửa ghi sai bớt không bao giờ làm tăng tiền hàng.
-- Thêm (bộ thử ngẫu nhiên 16/12): không đổi giá dòng không còn hàng; Sửa ghi sai bớt không ghi đơn giá thì chọn mức giá còn hàng như trả hàng;
--   bớt có ghi đơn giá thì không quá số đang ghi ở đơn giá đó.

-- Số lượng còn của một mức giá trên dòng (tính cả phần bớt đang chờ duyệt). Chỉ dùng để chọn đơn giá ghi trên phần bớt.
create or replace function private.price_qty(p_line uuid, p_sku text, p_price bigint, p_self uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select l.qty_ordered from public.order_lines l
                    where l.id = p_line and l.removed_at is null and l.sku = p_sku and l.unit_price = p_price), 0)
       + coalesce((select sum(a.qty_change) from public.order_adjustments a
                    where a.order_line_id = p_line and a.sku = p_sku and a.unit_price = p_price
                      and a.kind not in ('customer_bears', 'price_change') and a.id is distinct from p_self
                      and (a.status = 'approved' or (a.status = 'pending' and a.qty_change < 0))), 0)
$$;

-- Số lượng và giá trị còn lại (đã trừ chiết khấu) của một mức giá của một sản phẩm trên một dòng. Giá trị gồm đổi giá ghi ở mức giá đó.
-- p_pending: số lượng tính cả phần bớt đang chờ duyệt.
create or replace function private.bucket_state(p_line uuid, p_sku text, p_price bigint, p_self uuid, p_pending boolean,
                                                out q numeric, out v bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
begin
  select * into l from public.order_lines where id = p_line;
  q := 0; v := 0;
  if l.id is not null and l.removed_at is null and l.sku = p_sku and l.unit_price = p_price then
    q := l.qty_ordered;
    v := l.line_amount - private.line_discount(p_line);
  end if;
  select q + coalesce(sum(a.qty_change) filter (where a.kind <> 'price_change'), 0),
         v + coalesce(sum(a.goods_change) filter (where a.status = 'approved'), 0)
    into q, v
    from public.order_adjustments a
   where a.order_line_id = p_line and a.sku = p_sku and a.unit_price = p_price
     and a.kind <> 'customer_bears' and a.id is distinct from p_self
     and (a.status = 'approved' or (p_pending and a.status = 'pending' and a.qty_change < 0));
end $$;

-- Các mức giá còn hàng (tính cả phần bớt đang chờ duyệt) của sản phẩm của dòng.
create or replace function private.line_active_prices(p_line uuid, p_self uuid)
returns setof bigint
language sql
stable
security definer
set search_path = ''
as $$
  with l as (select id, sku, unit_price, removed_at from public.order_lines where id = p_line),
  p as (select l.unit_price x from l where l.removed_at is null
        union
        select a.unit_price from public.order_adjustments a join l on a.order_line_id = l.id and a.sku = l.sku
         where a.kind not in ('customer_bears', 'price_change') and a.status in ('approved', 'pending'))
  select p.x from p, l where private.price_qty(l.id, l.sku, p.x, p_self) > 0 order by p.x
$$;

-- Tiền hàng khi bớt p_take: giá trị còn lại × p_take / số còn lại; bớt hết lấy hết phần còn lại. Không bao giờ dương.
create or replace function private.bucket_take(p_line uuid, p_sku text, p_price bigint, p_self uuid, p_take numeric)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from private.bucket_state(p_line, p_sku, p_price, p_self, false);
  if s.q <= 0 or s.q < p_take then
    return null;
  end if;
  if s.v <= 0 then
    return 0;
  end if;
  if p_take >= s.q then
    return -s.v;
  end if;
  return (round(s.v::numeric * (s.q - p_take) / s.q) - s.v)::bigint;
end $$;

-- Đổi giá: dòng phải còn hàng, và chỉ còn một mức giá có hàng (Codex 609e71c mục 1); bản ghi phải ghi đúng mức giá đó.
-- Đổi giá giảm không quá giá trị còn lại của mức giá đó (tính cả các lần giảm giá khác đang chờ duyệt).
create or replace function private.price_change_line_check(p_new public.order_adjustments)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
  s record;
  n integer;
begin
  if p_new.kind <> 'price_change' then
    return;
  end if;
  select * into l from public.order_lines where id = p_new.order_line_id;
  select count(*) into n from private.line_active_prices(l.id, p_new.id);
  if n > 1 then
    raise exception 'HH86_PRICE_CHANGE_MIXED' using hint = 'Dòng này đang có nhiều mức giá: dùng Sửa ghi sai cho từng mức giá.';
  end if;
  select * into s from private.bucket_state(l.id, l.sku, p_new.unit_price, p_new.id, false);
  -- Dòng không còn hàng (trả hết, giao thiếu hết), hoặc mức giá của bản ghi không còn hàng: không đổi giá.
  if n = 0 or s.q <= 0 or p_new.unit_price is distinct from (select x from private.line_active_prices(l.id, p_new.id) x) then
    raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Dòng này không còn hàng để đổi giá.';
  end if;
  if coalesce(p_new.goods_change, 0) >= 0 then
    return;
  end if;
  if s.v + coalesce((select sum(a.goods_change) from public.order_adjustments a
                      where a.order_line_id = l.id and a.kind = 'price_change' and a.status = 'pending' and a.goods_change < 0
                        and a.unit_price = p_new.unit_price and a.id is distinct from p_new.id), 0)
     + p_new.goods_change < 0 then
    raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Giảm giá lớn hơn giá trị còn lại của dòng này.';
  end if;
end $$;

create or replace function private.adjust_amounts(p_new public.order_adjustments, out goods bigint, out surcharge bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  od    record;
  ln    record;
  ld    bigint;
  net   bigint;
  cum   bigint;
begin
  select o.id, o.discount_total, o.surcharge_bp, o.goods_total, o.surcharge_total into od
    from public.order_lines l join public.orders o on o.id = l.order_id where l.id = p_new.order_line_id;
  select * into ln from public.order_lines where id = p_new.order_line_id;
  goods := p_new.goods_change;
  if p_new.kind in ('short', 'return', 'wrong_item', 'entry_fix') then
    if p_new.qty_change < 0 then
      goods := coalesce(private.bucket_take(p_new.order_line_id, p_new.sku, p_new.unit_price, p_new.id, -p_new.qty_change),
                        round(p_new.qty_change * p_new.unit_price)::bigint);
      -- 16/12/2026 (Codex mục 2b): bớt hàng không bao giờ làm tăng tiền hàng.
      goods := least(goods, 0);
    else
      goods := round(p_new.qty_change * p_new.unit_price)::bigint;
      -- Phần thêm của Sửa ghi sai trên dòng có chiết khấu: giảm theo cùng tỉ lệ chiết khấu của dòng (mục 2).
      if p_new.kind = 'entry_fix' and coalesce(ln.line_amount, 0) > 0 then
        ld := private.line_discount(p_new.order_line_id);
        if ld > 0 then
          goods := goods - round(goods::numeric * ld / ln.line_amount)::bigint;
        end if;
      end if;
    end if;
  end if;
  net := od.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                     where l.order_id = od.id and a.status = 'approved' and a.id is distinct from p_new.id), 0);
  if coalesce(od.discount_total, 0) > 0 then
    surcharge := private.surcharge_of(net + goods, od.surcharge_bp) - private.surcharge_of(net, od.surcharge_bp);
  else
    surcharge := private.surcharge_of(goods, od.surcharge_bp);
  end if;
  -- Giảm tiền hàng: thu thêm đã tính của đơn không xuống dưới 0; tiền hàng về 0 thì thu thêm về đúng 0 (không lệch 1 đồng do làm tròn).
  if goods < 0 then
    cum := od.surcharge_total + coalesce((select sum(a.surcharge_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                                           where l.order_id = od.id and a.status = 'approved' and a.id is distinct from p_new.id), 0);
    if net + goods <= 0 or cum + surcharge < 0 then
      surcharge := -greatest(cum, 0);
    end if;
  end if;
end $$;

create or replace function private.adjustments_before()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r          text := private.effective_role();
  line_sku   text;
  line_price bigint;
  ord_status text;
  ord_bp     integer;
  ord_id     uuid;
  ord_disc   bigint;
  before_net bigint;
  take       numeric;
  pick       bigint;
  am         record;
  given_price boolean := new.unit_price is not null;
begin
  if tg_op = 'INSERT' then
    -- Soát chéo Codex mục 4: khóa các dòng của đơn trước (hủy đơn cũng khóa các dòng này), rồi mới đọc trạng thái đơn.
    perform private.lock_order_lines((select l.order_id from public.order_lines l where l.id = new.order_line_id));
    select l.sku, l.unit_price, o.status, o.surcharge_bp, o.id
      into line_sku, line_price, ord_status, ord_bp, ord_id
      from public.order_lines l join public.orders o on o.id = l.order_id
     where l.id = new.order_line_id;

    if ord_status <> 'delivered' then
      raise exception 'HH86_ADJUST_ONLY_DELIVERED';
    end if;

    new.sku := coalesce(new.sku, line_sku);
    -- Mục 1: giao nhầm phải sang sản phẩm khác (app đã chặn, máy chủ chặn thêm).
    if new.kind = 'wrong_item' and coalesce(new.qty_change, 0) > 0 and new.sku = line_sku then
      raise exception 'HH86_WRONG_ITEM_SAME_SKU';
    end if;
    if new.unit_price is null then
      if new.sku <> line_sku then
        raise exception 'HH86_PRICE_REQUIRED';
      end if;
      new.unit_price := line_price;
      -- Mục 1: bớt hàng không ghi giá lấy nhóm giá gốc của dòng nếu đủ số, không thì nhóm giá khác của dòng đủ số.
      if coalesce(new.qty_change, 0) < 0 and new.kind in ('short', 'return', 'wrong_item', 'entry_fix') then
        take := -new.qty_change;
        if private.price_qty(new.order_line_id, new.sku, line_price, new.id) < take then
          select x.p into pick from (
            select a.unit_price p, min(a.created_at) t from public.order_adjustments a
             where a.order_line_id = new.order_line_id and a.sku = new.sku and a.unit_price <> line_price
               and a.kind not in ('customer_bears', 'price_change') and a.status = 'approved' and a.qty_change > 0
             group by a.unit_price) x
           where private.price_qty(new.order_line_id, new.sku, x.p, new.id) >= take
           order by x.t, x.p limit 1;
          if pick is not null then
            new.unit_price := pick;
          elsif (select coalesce(sum(greatest(private.price_qty(new.order_line_id, new.sku, x.p, new.id), 0)), 0)
                   from (select distinct a.unit_price p from public.order_adjustments a
                   where a.order_line_id = new.order_line_id and a.sku = new.sku and a.unit_price <> line_price
                     and a.kind not in ('customer_bears', 'price_change')) x)
                + greatest(private.price_qty(new.order_line_id, new.sku, line_price, new.id), 0) >= take then
            raise exception 'HH86_ADJUST_MIXED_PRICE' using hint = 'Dòng này có nhiều mức giá: ghi từng phần, mỗi lần không quá số của một mức giá.';
          end if;
        end if;
      end if;
    end if;

    if new.kind = 'price_change' then
      if new.goods_change is null then
        raise exception 'HH86_AMOUNT_REQUIRED';
      end if;
      new.qty_change := 0;
      -- Đổi giá luôn cho sản phẩm của dòng, ghi ở mức giá còn hàng duy nhất (nhiều mức thì price_change_line_check chặn).
      new.sku := line_sku;
      if (select count(*) from private.line_active_prices(new.order_line_id, new.id)) = 1 then
        new.unit_price := (select x from private.line_active_prices(new.order_line_id, new.id) x);
      end if;
    else
      if new.kind = 'entry_fix' then
        if coalesce(new.qty_change, 0) = 0 then
          raise exception 'HH86_ADJUST_QTY_ZERO';
        end if;
      end if;
      new.goods_change := round(new.qty_change * new.unit_price)::bigint;
      -- Soát chéo Codex mục 3: khách chịu hàng hỏng hoàn nguyên đúng tiền hàng (đã trừ chiết khấu) của lần trả, theo số lượng.
      if new.kind = 'customer_bears' and coalesce(current_setting('hh86.rg_goods', true), '') <> '' then
        new.goods_change := current_setting('hh86.rg_goods', true)::bigint;
      end if;
    end if;
    -- Soát chéo mục 1: trần số lượng và tiền (khóa các dòng của đơn khi kiểm). Dòng đã bỏ báo lỗi dòng đã bỏ trước.
    if exists (select 1 from public.order_lines l where l.id = new.order_line_id and l.removed_at is not null) then
      raise exception 'HH86_LINE_REMOVED';
    end if;
    perform private.adjust_cap_check(ord_id, new.id, new.kind, new.sku, new.qty_change, new.goods_change);
    perform private.price_change_line_check(new);
    -- Bớt có ghi đơn giá: không quá số đang ghi ở đơn giá đó (để phiếu không có dòng số lượng âm). App luôn ghi đúng đơn giá của dòng hiển thị.
    if given_price and coalesce(new.qty_change, 0) < 0 and new.kind in ('short', 'return', 'wrong_item', 'entry_fix')
       and private.price_qty(new.order_line_id, new.sku, new.unit_price, new.id) < -new.qty_change then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Số bớt lớn hơn số đang ghi ở đơn giá này.';
    end if;
    -- Mục 1–2: tiền theo giá hiệu lực của nhóm giá (đã gồm chiết khấu chia cho dòng); thu thêm tính lại.
    if new.kind in ('short', 'return', 'wrong_item', 'entry_fix', 'price_change') then
      select * into am from private.adjust_amounts(new);
      new.goods_change := am.goods;
      new.surcharge_change := am.surcharge;
    else
      select o.discount_total into ord_disc from public.orders o where o.id = ord_id;
      if coalesce(ord_disc, 0) > 0 then
        before_net := private.order_net_goods(ord_id, new.id);
        new.surcharge_change := private.surcharge_of(before_net + new.goods_change, ord_bp) - private.surcharge_of(before_net, ord_bp);
      else
        new.surcharge_change := private.surcharge_of(new.goods_change, ord_bp);
      end if;
    end if;

    if r in ('owner', 'accountant', 'system') and new.status = 'approved' then
      new.approved_by := auth.uid();
      new.approved_at := now();
    else
      new.status := 'pending';
      new.approved_by := null;
      new.approved_at := null;
    end if;
    return new;
  end if;

  -- UPDATE: chỉ được duyệt hoặc từ chối một điều chỉnh đang chờ.
  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'approved_by', 'approved_at']) then
    raise exception 'HH86_ADJUSTMENT_LOCKED';
  end if;
  if r not in ('owner', 'accountant', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  -- Duyệt: kiểm lại trần tại lúc duyệt (số có thể đã đổi sau lúc ghi).
  if new.status = 'approved' then
    select l.order_id into ord_id from public.order_lines l where l.id = new.order_line_id;
    perform private.adjust_cap_check(ord_id, new.id, new.kind, new.sku, new.qty_change, new.goods_change);
    perform private.price_change_line_check(new);
  end if;
  if new.status <> old.status then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;

do $$
declare f text;
begin
  foreach f in array array['private.price_qty(uuid, text, bigint, uuid)', 'private.price_change_line_check(public.order_adjustments)', 'private.line_active_prices(uuid, uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
