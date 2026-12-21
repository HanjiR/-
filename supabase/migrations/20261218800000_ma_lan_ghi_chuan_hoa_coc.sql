-- Codex 0785853..27d793e lỗi 6 (18/12/2026): trừ cọc không ghi đơn đích -> chốt deposit_uses_guard tự điền đơn của khoản cọc
-- vào dòng đã lưu; gửi lại cùng mã (đơn đích vẫn trống) bị so với dòng đã tự điền nên báo "HH86_REQ_ID_CONFLICT" sai.
-- Sửa: hàm kiểm mã chuẩn hóa đơn đích của trừ cọc như chốt tự điền TRƯỚC khi so. Chỉ thay hàm, không đổi bảng, quyền, công thức tiền.
-- (Ngày thu của khoản trả: app luôn gửi ngày đã chốt lúc mở ô, nên gửi lại qua nửa đêm vẫn cùng ngày; máy chủ không đổi.)
create or replace function private.req_id_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hit  boolean := false;
  same boolean;
  pay_order uuid;
begin
  if new.req_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
  if tg_table_name = 'payments' then
    select true, (x.customer_id = new.customer_id and x.amount = new.amount and x.paid_on = new.paid_on and x.method = new.method
                  and x.order_id is not distinct from new.order_id and x.is_deposit = new.is_deposit and private.same_text(x.note, new.note))
      into hit, same from public.payments x where x.req_id = new.req_id;
  elsif tg_table_name = 'order_expenses' then
    select true, (x.order_id = new.order_id and x.kind = new.kind and x.amount = new.amount and private.same_text(x.note, new.note))
      into hit, same from public.order_expenses x where x.req_id = new.req_id;
  elsif tg_table_name = 'monthly_expenses' then
    select true, (x.month = date_trunc('month', new.month)::date and x.category_id = new.category_id and x.amount = new.amount
                  and private.same_text(x.note, new.note))
      into hit, same from public.monthly_expenses x where x.req_id = new.req_id;
  elsif tg_table_name = 'deposit_uses' then
    -- Như chốt deposit_uses_guard tự điền: không gửi đơn đích thì lấy đơn của khoản cọc. Chuẩn hóa TRƯỚC khi so với dòng cũ
    -- (dòng cũ đã lưu đơn đã tự điền), để gửi lại y nguyên không bị coi là "nội dung khác".
    select p.order_id into pay_order from public.payments p where p.id = new.payment_id;
    select true, (x.payment_id = new.payment_id and x.amount = new.amount
                  and x.order_id is not distinct from coalesce(new.order_id, pay_order)
                  and private.same_text(x.note, new.note))
      into hit, same from public.deposit_uses x where x.req_id = new.req_id;
  elsif tg_table_name = 'refunds' then
    select true, (x.customer_id = new.customer_id and x.kind = new.kind and x.payment_id is not distinct from new.payment_id
                  and x.amount = new.amount and x.method = new.method and private.same_text(x.reason, new.reason)
                  and private.same_text(x.note, new.note))
      into hit, same from public.refunds x where x.req_id = new.req_id;
  else
    raise exception 'HH86_REQ_ID_TABLE';
  end if;
  if coalesce(hit, false) then
    if coalesce(same, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
    raise exception 'HH86_REQ_ID_CONFLICT';
  end if;
  return new;
end $$;
revoke all on function private.req_id_first() from public, anon, authenticated;
