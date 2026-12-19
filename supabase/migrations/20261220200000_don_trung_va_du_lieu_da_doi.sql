-- Máy chủ chặn đơn trùng và chặn Sửa ghi sai / giao thiếu / giao nhầm / đổi giá trên dữ liệu cũ
-- (20/12/2026, chủ DUYỆT thêm cột cho orders và order_adjustments, Codex soát 70a3fe3..ae40cd8 lỗi 4).
-- Không đổi quyền: hai bảng cấp quyền thêm / sửa theo cả bảng (cột mới theo đúng quyền cũ), quy tắc RLS giữ nguyên.
-- Không đổi công thức tiền: các chốt mới chỉ từ chối hoặc cho qua, không tính lại tiền.
--
-- 1. Đơn mới: cột req_id (mã lần ghi, app tạo khi bấm Lưu) và dup_ok (người dùng đã chọn "Vẫn ghi"; mặc định false, đơn cũ giữ false).
--    a. Thêm đầu đơn có mã lần ghi: kiểm quyền thêm đơn như RLS trước tiên; mã đã có thì HH86_REQ_ID_DONE (cùng khách, cùng đơn) hoặc
--       HH86_REQ_ID_CONFLICT, không ghi thêm.
--    b. Tiền hàng của đơn chỉ biết khi đã có dòng hàng, nên chốt nghi trùng chạy NGAY SAU lệnh thêm dòng hàng của đơn nháp có mã lần
--       ghi (trong cùng giao dịch của lệnh đó): khóa theo khách (cùng khóa với các khoản tiền), tính tiền hàng sau chiết khấu, tìm đơn
--       khác cùng khách, chưa hủy, tạo trong 30 phút, cùng tiền hàng (kể cả đơn nháp tạo dở có dòng hàng, như hh86_nghi_trung).
--       Có mà đơn này chưa dup_ok thì từ chối HH86_NGHI_TRUNG kèm thời điểm, tiền hàng, trạng thái của đơn cũ; lệnh thêm dòng bị hủy cả,
--       đơn còn là nháp trống (app không liệt kê đơn nháp, không tính tiền). "Vẫn ghi": app đặt dup_ok = true rồi thêm lại dòng.
-- 2. Điều chỉnh đơn: cột req_id (một lần gửi, mọi bản ghi của lần gửi cùng mã), base_qty và base_goods (số lượng và tiền hàng của
--    dòng đơn lúc mở ô: số lượng đặt + mọi thay đổi số lượng đã duyệt hoặc đang chờ duyệt của dòng; tiền hàng của dòng + mọi thay đổi
--    tiền hàng đã duyệt hoặc đang chờ duyệt). Với Sửa ghi sai, giao thiếu, giao nhầm, đổi giá có mã lần ghi:
--    a. kiểm quyền thêm điều chỉnh như RLS trước tiên;
--    b. mã đã có ở giao dịch trước: có bản ghi cùng dòng, loại, số lượng (và sản phẩm, giá, tiền nếu gửi) thì HH86_REQ_ID_DONE, không
--       thì HH86_REQ_ID_CONFLICT; không ghi thêm;
--    c. khóa mọi dòng của đơn (private.lock_order_lines, cùng thứ tự với các quy tắc khác), tính số lượng và tiền hàng HIỆN TẠI của dòng
--       (không tính các bản ghi cùng lần gửi này), khác base_qty / base_goods thì từ chối HH86_DU_LIEU_DA_DOI ("đơn đã được người khác
--       sửa"). Thiếu base_qty / base_goods thì từ chối HH86_BAD_INPUT (thà chặn nhầm).
--    Trả hàng đi qua hàm ghi một lần hh86_ghi_tra_hang (có mã và kiểm số lượng còn lại riêng), hàng khách chịu chỉ máy chủ ghi: không
--    qua chốt này. Lần ghi không có mã lần ghi (đường cũ, công cụ khác) không qua chốt như các bảng tiền.

alter table public.orders add column req_id uuid, add column dup_ok boolean not null default false;
create unique index orders_req_id_key on public.orders (req_id) where req_id is not null;
comment on column public.orders.req_id is 'Mã lần ghi của lần tạo đơn (app tạo khi bấm Lưu). Đơn cũ để trống.';
comment on column public.orders.dup_ok is 'Người tạo đơn đã chọn "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';

alter table public.order_adjustments add column req_id uuid, add column base_qty numeric(12, 3), add column base_goods bigint;
create index order_adjustments_req_id_idx on public.order_adjustments (req_id) where req_id is not null;
comment on column public.order_adjustments.req_id is 'Mã lần gửi (mọi bản ghi của một lần gửi cùng mã). Bản ghi cũ để trống.';
comment on column public.order_adjustments.base_qty is 'Số lượng của dòng đơn lúc mở ô (đặt + thay đổi đã duyệt hoặc chờ duyệt). Máy chủ so với hiện tại.';
comment on column public.order_adjustments.base_goods is 'Tiền hàng của dòng đơn lúc mở ô (đồng; dòng + thay đổi đã duyệt hoặc chờ duyệt). Máy chủ so với hiện tại.';

-- 1a. Đầu đơn có mã lần ghi ------------------------------------------------------------------------------------------
create or replace function private.orders_req_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hit  boolean := false;
  same boolean;
begin
  if new.req_id is null then return new; end if;
  if not (private.has_role('owner') or (private.has_role('sales') and private.can_see_customer(new.customer_id))) then
    raise exception 'new row violates row-level security policy for table "orders"' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
  select true, (x.id = new.id and x.customer_id = new.customer_id) into hit, same from public.orders x where x.req_id = new.req_id;
  if coalesce(hit, false) then
    if coalesce(same, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
    raise exception 'HH86_REQ_ID_CONFLICT';
  end if;
  return new;
end $$;
revoke all on function private.orders_req_first() from public, anon, authenticated;
create trigger a0_req_id_first before insert on public.orders for each row execute function private.orders_req_first();

-- Mã lần ghi và cờ "Vẫn ghi" của đơn: mã không đổi sau khi tạo; cờ chỉ đặt được khi đơn còn nháp.
create or replace function private.orders_req_keep() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.req_id is distinct from old.req_id then raise exception 'HH86_FIELD_NOT_ALLOWED'; end if;
  if new.dup_ok is distinct from old.dup_ok and old.status <> 'draft' then raise exception 'HH86_FIELD_NOT_ALLOWED'; end if;
  return new;
end $$;
revoke all on function private.orders_req_keep() from public, anon, authenticated;
create trigger a0_req_keep before update on public.orders for each row execute function private.orders_req_keep();

-- 1b. Nghi trùng của đơn mới, ngay sau lệnh thêm dòng hàng ----------------------------------------------------------
create or replace function private.order_lines_dup_check() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o     record;
  v_goods bigint;
  old_o record;
begin
  -- Theo thứ tự khách rồi đơn, để hai lệnh nhiều đơn không khóa ngược nhau.
  for o in select x.id, x.customer_id, x.discount_total from public.orders x
            where x.id in (select distinct n.order_id from new_rows n)
              and x.req_id is not null and x.status = 'draft' and not x.dup_ok
            order by x.customer_id, x.id loop
    perform pg_advisory_xact_lock(hashtext('hh86_nghi_trung'), hashtext('c' || o.customer_id::text));
    select coalesce(sum(l.line_amount), 0)::bigint - coalesce(o.discount_total, 0) into v_goods
      from public.order_lines l where l.order_id = o.id and l.removed_at is null;
    select y.created_at as at, g.goods, y.status, y.order_no into old_o
      from public.orders y
      cross join lateral (select coalesce(sum(l.line_amount), 0)::bigint - coalesce(y.discount_total, 0) as goods, count(*) as n
                            from public.order_lines l where l.order_id = y.id and l.removed_at is null) g
     where y.customer_id = o.customer_id and y.id <> o.id and y.status <> 'cancelled' and g.n > 0 and g.goods = v_goods
       and y.created_at > now() - interval '30 minutes'
     order by y.created_at desc limit 1;
    if old_o.at is not null then
      raise exception 'HH86_NGHI_TRUNG'
        using detail = json_build_object('at', old_o.at, 'amount', old_o.goods, 'kind', 'order', 'status', old_o.status)::text;
    end if;
  end loop;
  return null;
end $$;
revoke all on function private.order_lines_dup_check() from public, anon, authenticated;
create trigger z_dup_check after insert on public.order_lines referencing new table as new_rows
  for each statement execute function private.order_lines_dup_check();

-- 2. Điều chỉnh đơn: mã lần gửi và số gốc lúc mở ô ------------------------------------------------------------------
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
revoke all on function private.adjustments_base_check() from public, anon, authenticated;
create trigger a0_base_check before insert on public.order_adjustments for each row execute function private.adjustments_base_check();

-- Mã lần gửi và số gốc không đổi sau khi ghi (duyệt / từ chối không được sửa).
create or replace function private.adjustments_req_keep() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.req_id is distinct from old.req_id or new.base_qty is distinct from old.base_qty or new.base_goods is distinct from old.base_goods then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return new;
end $$;
revoke all on function private.adjustments_req_keep() from public, anon, authenticated;
create trigger a0_req_keep before update on public.order_adjustments for each row execute function private.adjustments_req_keep();
