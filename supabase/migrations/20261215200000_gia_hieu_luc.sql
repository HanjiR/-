-- Bộ thử ngẫu nhiên + Codex (15/12/2026), mục 1–3. Chỉ sửa hàm và quy tắc kiểm; không thêm cột, không đổi quyền.
-- Mục 1: bớt hàng (trả, giao thiếu, giao nhầm, Sửa ghi sai bớt) tính theo GIÁ HIỆU LỰC hiện tại của dòng, không theo giá gốc.
--   Mỗi dòng đơn chia thành "nhóm giá" (cùng sản phẩm, cùng giá). Giá trị còn lại của nhóm = tiền gốc − phần chiết khấu chia cho dòng
--   + các lần đổi giá của dòng + các điều chỉnh đã duyệt của nhóm. Bớt q trong Q thì nhóm còn round(giá trị × (Q − q) / Q); bớt hết thì về đúng 0.
--   Trả, giao thiếu, giao nhầm (không ghi giá) lấy nhóm giá gốc của dòng nếu đủ, không thì nhóm khác đủ số; không nhóm nào đủ thì báo trả từng phần.
--   Máy chủ chặn "giao nhầm" sang cùng sản phẩm (app đã chặn).
-- Mục 2: "Sửa ghi sai" bớt số lượng cũng giảm chiết khấu theo tỉ lệ (nằm sẵn trong giá trị nhóm); phần thêm của Sửa ghi sai trên dòng có
--   chiết khấu được giảm theo cùng tỉ lệ chiết khấu của dòng. Lớp kiểm cuối: sau mỗi lệnh, tiền hàng ròng (đã duyệt) của đơn đã giao không âm.
-- Mục 3: phần "khách chịu hàng hỏng" không cộng lại vào số còn trả được (trần trả hàng, giao thiếu, giao nhầm theo đơn và theo dòng).

-- Phần chiết khấu chia cho một dòng: theo tỉ lệ tiền dòng, cộng dồn theo thứ tự dòng để tổng các dòng đúng bằng chiết khấu của đơn.
create or replace function private.line_discount(p_line uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  with o as (select o.id, o.discount_total d from public.orders o join public.order_lines l on l.order_id = o.id where l.id = p_line),
  ls as (select l.id, l.line_amount a, sum(l.line_amount) over (order by l.created_at, l.id) cum, sum(l.line_amount) over () tot
           from public.order_lines l join o on l.order_id = o.id where l.removed_at is null)
  select coalesce((select case when coalesce(o.d, 0) <= 0 or ls.tot <= 0 then 0
                          else (round(o.d::numeric * ls.cum / ls.tot) - round(o.d::numeric * (ls.cum - ls.a) / ls.tot))::bigint end
                     from ls, o where ls.id = p_line), 0)
$$;

-- Số lượng và giá trị còn lại (đã trừ chiết khấu) của một nhóm giá trên một dòng. p_pending: số lượng tính cả phần bớt đang chờ duyệt.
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
    v := l.line_amount - private.line_discount(p_line)
       + coalesce((select sum(a.goods_change) from public.order_adjustments a
                    where a.order_line_id = p_line and a.kind = 'price_change' and a.status = 'approved' and a.id is distinct from p_self), 0);
  end if;
  select q + coalesce(sum(a.qty_change), 0), v + coalesce(sum(a.goods_change) filter (where a.status = 'approved'), 0)
    into q, v
    from public.order_adjustments a
   where a.order_line_id = p_line and a.sku = p_sku and a.unit_price = p_price
     and a.kind not in ('customer_bears', 'price_change') and a.id is distinct from p_self
     and (a.status = 'approved' or (p_pending and a.status = 'pending' and a.qty_change < 0));
end $$;

-- Tiền hàng (âm) khi bớt p_take khỏi một nhóm giá, theo giá trị đã duyệt hiện có. Nhóm không đủ số thì trả null (bên gọi tính như cũ).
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
  if p_take >= s.q then
    return -s.v;
  end if;
  return (round(s.v::numeric * (s.q - p_take) / s.q) - s.v)::bigint;
end $$;

-- Số còn bớt được của một sản phẩm trong đơn: không tính phần "khách chịu hàng hỏng" (mục 3).
create or replace function private.order_sku_qty_cap(p_order uuid, p_sku text)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select sum(l.qty_ordered) from public.order_lines l
                    where l.order_id = p_order and l.sku = p_sku and l.removed_at is null), 0)
       + coalesce((select sum(a.qty_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                    where l.order_id = p_order and a.sku = p_sku and a.status = 'approved' and a.kind <> 'customer_bears'), 0)
$$;

create or replace function private.adjust_cap_check(p_order uuid, p_self uuid, p_kind text, p_sku text, p_qty numeric, p_goods bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.order_lines l where l.order_id = p_order order by l.id for update;
  -- Dòng "khách chịu" do máy chủ ghi theo hàng hoàn về; trần của nó kiểm ở quy tắc hàng hoàn về.
  if p_kind = 'customer_bears' then
    return;
  end if;
  if coalesce(p_qty, 0) < 0 then
    if private.order_sku_qty_cap(p_order, p_sku)
       + coalesce((select sum(a.qty_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                    where l.order_id = p_order and a.sku = p_sku and a.status = 'pending' and a.qty_change < 0
                      and a.kind <> 'customer_bears' and a.id is distinct from p_self), 0)
       + p_qty < 0 then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Số bớt lớn hơn số còn lại (đã tính các điều chỉnh đang chờ duyệt).';
    end if;
  end if;
  if p_kind = 'price_change' and p_goods < 0 then
    if private.order_net_goods(p_order, p_self)
       - coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                    where l.order_id = p_order and a.status = 'pending' and a.goods_change > 0 and a.id is distinct from p_self), 0)
       + p_goods < 0 then
      raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Giảm giá lớn hơn tiền hàng còn lại.';
    end if;
  end if;
end $$;

create or replace function private.adjust_line_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  left_qty numeric;
begin
  if coalesce(new.qty_change, 0) >= 0 or new.status = 'rejected' or new.kind = 'customer_bears' then
    return new;
  end if;
  if tg_op = 'UPDATE' and not (old.status = 'pending' and new.status = 'approved') then
    return new;
  end if;
  select coalesce((select l.qty_ordered from public.order_lines l
                    where l.id = new.order_line_id and l.sku = new.sku and l.removed_at is null), 0)
       + coalesce((select sum(a.qty_change) from public.order_adjustments a
                    where a.order_line_id = new.order_line_id and a.sku = new.sku and a.id <> new.id and a.kind <> 'customer_bears'
                      and (a.status = 'approved' or (a.status = 'pending' and a.qty_change < 0))), 0)
    into left_qty;
  if left_qty + new.qty_change < 0 then
    raise exception 'HH86_ADJUST_TOO_MUCH' using hint = 'Số bớt lớn hơn số còn lại của dòng đơn này.';
  end if;
  return new;
end $$;

-- Tiền hàng và thu thêm của một điều chỉnh, theo trạng thái đã duyệt hiện tại (dùng lúc ghi và lúc duyệt).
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
      if coalesce(new.qty_change, 0) < 0 and new.kind in ('short', 'return', 'wrong_item') then
        take := -new.qty_change;
        if (select s.q from private.bucket_state(new.order_line_id, new.sku, line_price, new.id, true) s) < take then
          select x.p into pick from (
            select a.unit_price p, min(a.created_at) t from public.order_adjustments a
             where a.order_line_id = new.order_line_id and a.sku = new.sku and a.unit_price <> line_price
               and a.kind not in ('customer_bears', 'price_change') and a.status = 'approved' and a.qty_change > 0
             group by a.unit_price) x
           where (select s.q from private.bucket_state(new.order_line_id, new.sku, x.p, new.id, true) s) >= take
           order by x.t, x.p limit 1;
          if pick is not null then
            new.unit_price := pick;
          elsif (select coalesce(sum(s.q), 0) from (select distinct a.unit_price p from public.order_adjustments a
                   where a.order_line_id = new.order_line_id and a.sku = new.sku and a.unit_price <> line_price
                     and a.kind not in ('customer_bears', 'price_change')) x,
                   lateral private.bucket_state(new.order_line_id, new.sku, x.p, new.id, true) s where s.q > 0)
                + greatest((select s.q from private.bucket_state(new.order_line_id, new.sku, line_price, new.id, true) s), 0) >= take then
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
  end if;
  if new.status <> old.status then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;

-- Lúc duyệt (và lúc ghi đã duyệt): tính lại tiền của phần bớt theo trạng thái đã duyệt lúc đó.
create or replace function private.adjust_reprice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  am record;
begin
  if new.status <> 'approved'
     or not ((new.kind in ('short', 'return', 'wrong_item', 'entry_fix') and coalesce(new.qty_change, 0) < 0)
             or (new.kind = 'price_change' and new.goods_change < 0)) then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'pending' then
    return new;
  end if;
  select * into am from private.adjust_amounts(new);
  new.goods_change := am.goods;
  new.surcharge_change := am.surcharge;
  return new;
end $$;

-- Mục 2: lớp kiểm cuối. Sau mỗi lệnh ghi hoặc duyệt điều chỉnh, tiền hàng ròng (đã duyệt) của đơn đã giao không được âm.
create or replace function private.order_net_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from (select distinct l.order_id from new_rows n join public.order_lines l on l.id = n.order_line_id) x
      join public.orders o on o.id = x.order_id
     where o.status = 'delivered'
       and o.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l2 on l2.id = a.order_line_id
                                      where l2.order_id = o.id and a.status = 'approved'), 0) < 0) then
    raise exception 'HH86_ORDER_NET_NEGATIVE' using hint = 'Điều chỉnh này làm tiền hàng của đơn âm.';
  end if;
  return null;
end $$;
revoke all on function private.order_net_check() from public, anon, authenticated;
-- Hàm phụ: giống các hàm phụ có sẵn (chỉ người đã đăng nhập và máy chủ gọi được, qua các quy tắc kiểm).
do $$
declare f text;
begin
  foreach f in array array['private.adjust_amounts(public.order_adjustments)', 'private.bucket_take(uuid, text, bigint, uuid, numeric)',
                           'private.bucket_state(uuid, text, bigint, uuid, boolean)', 'private.line_discount(uuid)',
                           'private.order_sku_qty_cap(uuid, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

create trigger z_net_check_ins after insert on public.order_adjustments
  referencing new table as new_rows for each statement execute function private.order_net_check();
create trigger z_net_check_upd after update on public.order_adjustments
  referencing new table as new_rows for each statement execute function private.order_net_check();
