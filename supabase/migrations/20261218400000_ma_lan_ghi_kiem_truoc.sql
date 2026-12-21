-- Máy chủ kiểm mã lần ghi TRƯỚC mọi kiểm nghiệp vụ (18/12/2026; Codex soát 2316084..0785853 lỗi 3, 7; chủ DUYỆT mục (b)).
-- Trước: mã lần ghi chỉ được kiểm bằng ràng buộc duy nhất, tức là SAU các chốt nghiệp vụ (BEFORE trigger). Gửi lại một lần ghi đã
-- thành công có thể bị chốt nghiệp vụ từ chối trước (ví dụ điều chỉnh âm của chi phí tháng: "HH86_EXPENSE_NEGATIVE", trừ cọc đã hết
-- cọc: "HH86_DEPOSIT_EXCEEDS"), app tưởng là thất bại. Khác nội dung mà cùng mã thì máy chủ cũng chỉ báo "trùng" như gửi lại đúng.
-- Nay: chốt "a0_req_id_first" chạy ĐẦU TIÊN (tên xếp trước mọi chốt khác của bảng) ở 5 bảng có mã lần ghi:
--   * không có mã: đi tiếp như cũ;
--   * mã đã có và nội dung giống (so đủ: số tiền, ngày, phương thức, đơn đích, ghi chú, loại, nguồn cọc, khách, tháng, loại chi phí):
--     báo "HH86_REQ_ID_DONE" (không ghi gì; app đọc lại dòng đã có theo mã và coi là thành công);
--   * mã đã có mà nội dung khác: báo "HH86_REQ_ID_CONFLICT" (không ghi gì; app báo "nội dung khác lần ghi trước", không coi là thành công).
-- Hai lần gửi cùng mã cùng lúc: khóa theo mã (pg_advisory_xact_lock) nên lần sau chờ lần trước xong rồi mới kiểm.
-- Hàm chốt chạy với quyền của chủ hàm (security definer) CHỈ để thấy dòng đã có cùng mã dù quyền xem dòng của người ghi hẹp hơn;
-- nó không trả dữ liệu dòng nào, chỉ báo một trong hai mã trên. Không đổi công thức tiền, không đổi quyền trên bảng.
-- Hai hàm ghi một lần (trả hàng, hủy giao) đã kiểm mã trước khi ghi; thêm khóa theo mã cho hai lần gửi cùng lúc.
create or replace function private.same_text(a text, b text) returns boolean language sql immutable set search_path = '' as $$
  select nullif(btrim(a), '') is not distinct from nullif(btrim(b), '') $$;
revoke all on function private.same_text(text, text) from public, anon;
grant execute on function private.same_text(text, text) to authenticated, service_role;

create or replace function private.req_id_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hit  boolean := false;
  same boolean;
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
    select true, (x.payment_id = new.payment_id and x.amount = new.amount and x.order_id is not distinct from new.order_id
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
create trigger a0_req_id_first before insert on public.payments for each row execute function private.req_id_first();
create trigger a0_req_id_first before insert on public.order_expenses for each row execute function private.req_id_first();
create trigger a0_req_id_first before insert on public.monthly_expenses for each row execute function private.req_id_first();
create trigger a0_req_id_first before insert on public.deposit_uses for each row execute function private.req_id_first();
create trigger a0_req_id_first before insert on public.refunds for each row execute function private.req_id_first();

create or replace function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                                    p_status text, p_ship jsonb)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  a   public.order_adjustments;
  st  text;
  oid uuid;
begin
  -- Hai lần gửi cùng mã cùng lúc: lần sau chờ lần trước xong rồi mới kiểm mã (thấy dòng đã có, trả kết quả cũ).
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_id::text));
  select * into a from public.order_adjustments x where x.id = p_id;
  if found then
    if a.order_line_id is distinct from p_line or a.kind <> 'return' or a.qty_change <> -abs(p_qty)
       or a.reason is distinct from p_reason or a.reason_code is distinct from p_code
       or not private.same_ship(p_ship, p_id, null) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', a.status, 'repeat', true);
  end if;
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
  values (p_id, p_line, 'return', -abs(p_qty), p_reason, p_code, coalesce(p_status, 'pending'))
  returning status into st;
  if p_ship is not null then
    select l.order_id into oid from public.order_lines l where l.id = p_line;
    insert into public.return_shippings (order_id, adjustment_id, payer_case, amount, method, note)
    values (oid, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;

create or replace function public.hh86_ghi_huy_giao(p_id uuid, p_order uuid, p_kind text, p_reason text, p_code text,
                                                    p_cancel_kind text, p_status text, p_ship jsonb)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  d   public.delivery_reversals;
  st  text;
  cid uuid;
begin
  -- Hai lần gửi cùng mã cùng lúc: lần sau chờ lần trước xong rồi mới kiểm mã (thấy dòng đã có, trả kết quả cũ).
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_id::text));
  select * into d from public.delivery_reversals x where x.id = p_id;
  if found then
    if d.order_id is distinct from p_order or d.kind is distinct from p_kind
       or d.reason is distinct from p_reason or d.reason_code is distinct from p_code
       or d.cancel_kind is distinct from (case when p_kind = 'cancel_order' then p_cancel_kind end)
       or not private.same_ship(p_ship, null, p_id) then
      raise exception 'HH86_REQUEST_CONFLICT';
    end if;
    return json_build_object('status', d.status, 'repeat', true);
  end if;
  select o.customer_id into cid from public.orders o where o.id = p_order;
  insert into public.delivery_reversals (id, order_id, customer_id, kind, reason, reason_code, cancel_kind, status)
  values (p_id, p_order, cid, p_kind, p_reason, p_code, case when p_kind = 'cancel_order' then p_cancel_kind end, coalesce(p_status, 'pending'))
  returning status into st;
  if p_ship is not null then
    insert into public.return_shippings (order_id, reversal_id, payer_case, amount, method, note)
    values (p_order, p_id, p_ship ->> 'payer_case', (p_ship ->> 'amount')::bigint, p_ship ->> 'method', nullif(p_ship ->> 'note', ''));
  end if;
  return json_build_object('status', st, 'repeat', false);
end $$;
