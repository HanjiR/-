-- HH86 Food — Phần 2: sửa, hủy đơn chưa giao; điều chỉnh đơn đã giao (chủ chọn 1A, 2B, 3A ngày 05/12/2026).
-- Thêm:
--   1. orders.cancel_reason: lý do hủy, bắt buộc khi hủy hoặc xin hủy.
--   2. order_lines.removed_at / removed_by: bỏ một sản phẩm khỏi đơn chưa giao bằng cách đánh dấu "đã bỏ", không xóa.
--      Dòng đã bỏ giữ nguyên số lượng và giá để xem lại, nhưng thành tiền = 0 và không được giao.
--   3. Trả hàng, giao nhầm (đổi hàng) quá 30 ngày kể từ ngày giao: chỉ chủ duyệt.
-- Các quy tắc cũ giữ nguyên; quy tắc mới là các bộ kiểm tra chạy sau quy tắc cũ.

-- 1. Lý do hủy --------------------------------------------------------------------------
alter table public.orders add column cancel_reason text check (length(cancel_reason) <= 500);
comment on column public.orders.cancel_reason is 'Lý do hủy đơn (bắt buộc khi hủy hoặc khi bán hàng xin hủy).';

create or replace function private.orders_cancel_check() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  new.cancel_reason := nullif(btrim(new.cancel_reason), '');
  if r = 'system' then
    return new;
  end if;
  -- Hủy đơn, hoặc gửi yêu cầu hủy: phải có lý do.
  if (new.status = 'cancelled' and old.status <> 'cancelled')
     or (new.cancel_requested_at is not null and old.cancel_requested_at is null) then
    if new.cancel_reason is null then
      raise exception 'HH86_CANCEL_REASON_REQUIRED';
    end if;
  end if;
  -- Giao đơn mà mọi dòng đều đã bỏ: chặn.
  if new.status = 'delivered' and old.status <> 'delivered'
     and not exists (select 1 from public.order_lines l where l.order_id = new.id and l.removed_at is null) then
    raise exception 'HH86_EMPTY_ORDER';
  end if;
  return new;
end $$;

create trigger d_cancel_check before update on public.orders
  for each row execute function private.orders_cancel_check();

-- 2. Dòng đơn "đã bỏ" ----------------------------------------------------------------------
alter table public.order_lines
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles (id);
comment on column public.order_lines.removed_at is 'Lúc bỏ sản phẩm này khỏi đơn (chỉ khi đơn chưa giao). Trống = dòng đang dùng.';
comment on column public.order_lines.removed_by is 'Người bỏ sản phẩm. Hệ thống tự ghi.';

create or replace function private.order_lines_removed_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.removed_at := null;
    new.removed_by := null;
    return new;
  end if;
  if old.removed_at is not null then
    -- Đã bỏ thì không sửa và không mở lại (muốn có lại thì thêm dòng mới).
    -- Riêng lúc giao đơn, hệ thống đánh dấu "đã giao" cho mọi dòng chờ: dòng đã bỏ được giữ nguyên, không tính là đã giao.
    if private.only_changed(to_jsonb(old), to_jsonb(new), array['qty_delivered', 'delivery_status']) then
      new.qty_delivered := old.qty_delivered;
      new.delivery_status := old.delivery_status;
      return new;
    end if;
    raise exception 'HH86_LINE_REMOVED';
  end if;
  if new.removed_at is not null then
    new.removed_at := now();
    new.removed_by := auth.uid();
    new.line_amount := 0;
  else
    new.removed_by := null;
  end if;
  return new;
end $$;

create trigger d_removed_check before insert or update on public.order_lines
  for each row execute function private.order_lines_removed_check();
-- Bỏ dòng thì tính lại tiền của đơn.
create trigger y_after_removed after update of removed_at on public.order_lines
  for each row execute function private.order_lines_after();

-- Không ghi điều chỉnh vào dòng đã bỏ.
create or replace function private.adjustments_removed_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.order_lines l where l.id = new.order_line_id and l.removed_at is not null) then
    raise exception 'HH86_LINE_REMOVED';
  end if;
  return new;
end $$;
create trigger d_removed_check before insert on public.order_adjustments
  for each row execute function private.adjustments_removed_check();

-- 3. Trả hàng, giao nhầm quá 30 ngày: chỉ chủ duyệt -------------------------------------------
-- Tính từ ngày thực giao (giờ xác nhận đã giao, máy chủ tự ghi, không ai sửa được), theo giờ Việt Nam.
-- Đúng 30 ngày vẫn trong hạn; từ ngày thứ 31 là quá hạn. Đơn cũ thiếu giờ giao thì lấy ngày giao dự kiến.
-- Giao thiếu và đổi giá không có hạn, vẫn phải duyệt như cũ.
create or replace function private.adjustment_is_late(lid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((now() at time zone 'Asia/Ho_Chi_Minh')::date
           - coalesce((o.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date, o.delivery_on) > 30, false)
    from public.order_lines l join public.orders o on o.id = l.order_id
   where l.id = lid
$$;
revoke all on function private.adjustment_is_late(uuid) from public;
grant execute on function private.adjustment_is_late(uuid) to authenticated;

create or replace function private.adjustments_late_check() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if new.kind not in ('return', 'wrong_item') or r in ('owner', 'system')
     or not private.adjustment_is_late(new.order_line_id) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Kế toán ghi trả hàng quá hạn: vẫn lưu, nhưng chờ chủ duyệt.
    new.status := 'pending';
    new.approved_by := null;
    new.approved_at := null;
    return new;
  end if;
  if new.status = 'approved' and old.status <> 'approved' then
    raise exception 'HH86_LATE_RETURN_OWNER_ONLY';
  end if;
  return new;
end $$;
create trigger e_late_check before insert or update on public.order_adjustments
  for each row execute function private.adjustments_late_check();

revoke all on function private.orders_cancel_check() from public;
revoke all on function private.order_lines_removed_check() from public;
revoke all on function private.adjustments_removed_check() from public;
revoke all on function private.adjustments_late_check() from public;
