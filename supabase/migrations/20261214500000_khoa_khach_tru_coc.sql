-- Soát chéo, test bổ sung (14/12/2026): hai lần trừ cùng một khoản cọc ghi cùng lúc đều lọt, tổng trừ vượt số cọc.
-- Sửa: khi ghi hoặc duyệt một lần trừ cọc, khóa khách trước (giống ghi thu và hoàn tiền), rồi mới tính số cọc còn lại.
-- Chỉ đổi hàm kiểm tra, không đổi bảng, không đổi quyền.

create or replace function private.deposit_uses_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r   text := private.effective_role();
  pay record;
begin
  if tg_op = 'INSERT' then
    select * into pay from public.payments where id = new.payment_id;
    if pay.id is null or not pay.is_deposit then
      raise exception 'HH86_NOT_DEPOSIT';
    end if;
    if pay.status <> 'confirmed' then
      raise exception 'HH86_DEPOSIT_NOT_CONFIRMED' using hint = 'Khoản cọc phải được chủ hoặc kế toán xác nhận trước.';
    end if;
    new.customer_id := pay.customer_id;
    -- Hai lần trừ cọc (hoặc trừ cọc và hoàn cọc) cùng lúc: lần sau chờ lần trước xong rồi mới tính số cọc còn lại.
    perform 1 from public.customers c where c.id = new.customer_id for update;
    new.order_id := coalesce(new.order_id, pay.order_id);
    if new.order_id is not null
       and not exists (select 1 from public.orders o where o.id = new.order_id and o.customer_id = new.customer_id) then
      raise exception 'HH86_CUSTOMER_MISMATCH';
    end if;
    new.note := nullif(btrim(new.note), '');
    if new.amount > private.deposit_free(new.payment_id, new.id) then
      raise exception 'HH86_DEPOSIT_EXCEEDS' using hint = 'Số trừ lớn hơn số cọc còn giữ.';
    end if;
    if new.amount > private.customer_debt(new.customer_id) then
      raise exception 'HH86_DEPOSIT_OVER_DEBT' using hint = 'Số trừ lớn hơn số khách đang nợ.';
    end if;
    if r in ('owner', 'accountant', 'system') and new.status = 'approved' then
      new.decided_by := auth.uid();
      new.decided_at := now();
    else
      new.status := 'pending';
      new.decided_by := null;
      new.decided_at := null;
    end if;
    return new;
  end if;

  -- UPDATE: chỉ duyệt hoặc từ chối một lần trừ đang chờ; chỉ chủ, kế toán.
  if old.status <> 'pending'
     or not private.only_changed(to_jsonb(old), to_jsonb(new), array['status', 'decided_by', 'decided_at']) then
    raise exception 'HH86_DEPOSIT_USE_LOCKED';
  end if;
  if r not in ('owner', 'accountant', 'system') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  perform 1 from public.customers c where c.id = new.customer_id for update;
  if new.status = 'approved' and new.amount > private.customer_debt(new.customer_id) then
    -- Nợ có thể đã giảm từ lúc bán hàng gửi yêu cầu.
    raise exception 'HH86_DEPOSIT_OVER_DEBT' using hint = 'Khách đã trả bớt; số trừ lớn hơn số đang nợ. Từ chối và gửi lại số mới.';
  end if;
  if new.status <> old.status then
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  return new;
end $$;
