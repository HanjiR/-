-- Chuyển kg giữa hai dòng cùng giá: tiền không phụ thuộc thứ tự bản ghi (Codex soát 9cd7d82..14db74e lỗi 1, chủ DUYỆT sửa 27/12/2026).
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
