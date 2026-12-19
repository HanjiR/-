-- Codex soát 27d793e..70a3fe3, lỗi 5 (19/12/2026): khoản thu ghi lùi ngày vào tháng đã chốt.
-- Trước: chốt tháng chặn chi phí tháng, nhưng khoản thu (kể cả tiền cọc) vẫn ghi được với ngày thu rơi vào tháng đã chốt.
-- Nay: khi THÊM khoản thu, ngày thu rơi vào tháng đang chốt (dòng mới nhất của tháng trong month_closes là 'close') thì từ chối
-- HH86_MONTH_CLOSED, như chi phí tháng. Duyệt / từ chối khoản thu chờ duyệt (UPDATE) không đổi.
-- CHỈ thay hàm private.payments_before (bản 20261214300000) thêm đúng một chốt; không đổi bảng, không đổi quyền, không đổi công thức tiền.
-- private.month_is_closed là SECURITY DEFINER nên chốt đúng với mọi vai trò (kể cả bán hàng không đọc được bảng chốt tháng).
-- Gửi lại cùng mã lần ghi vẫn báo HH86_REQ_ID_DONE trước (chốt a0_req_id_first chạy trước chốt này).
CREATE OR REPLACE FUNCTION private.payments_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    -- Soát chéo mục 3: không gửi ngày thì máy chủ đặt hôm nay (giờ Việt Nam); không ghi ngày trong tương lai.
    new.paid_on := coalesce(new.paid_on, private.vn_today());
    if new.paid_on > private.vn_today() then
      raise exception 'HH86_DATE_IN_FUTURE';
    end if;
    -- Codex 70a3fe3 lỗi 5: không ghi khoản thu vào tháng đã chốt.
    if private.month_is_closed(new.paid_on) then
      raise exception 'HH86_MONTH_CLOSED' using hint = 'Tháng đã chốt. Mở lại tháng rồi mới ghi thêm.';
    end if;
    if new.order_id is not null
       and not exists (select 1 from public.orders o where o.id = new.order_id and o.customer_id = new.customer_id) then
      raise exception 'HH86_CUSTOMER_MISMATCH';
    end if;
    if new.is_deposit and new.order_id is not null
       and not exists (select 1 from public.orders o where o.id = new.order_id and o.status in ('draft', 'confirmed')) then
      raise exception 'HH86_DEPOSIT_ORDER_CLOSED' using hint = 'Tiền cọc chỉ gắn vào đơn chưa giao, chưa hủy.';
    end if;
    new.note := nullif(btrim(new.note), '');
    if r in ('owner', 'accountant', 'system') and new.status = 'confirmed' then
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
    else
      -- Bán hàng ghi tiền thu: luôn chờ xác nhận.
      new.status := 'pending';
      new.confirmed_by := null;
      new.confirmed_at := null;
    end if;
    return new;
  end if;

  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'confirmed_by', 'confirmed_at', 'note']) then
    raise exception 'HH86_PAYMENT_LOCKED';
  end if;
  if new.status <> old.status then
    new.confirmed_by := auth.uid();
    new.confirmed_at := now();
  end if;
  return new;
end $function$;
