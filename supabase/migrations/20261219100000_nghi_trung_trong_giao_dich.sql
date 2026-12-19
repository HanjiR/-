-- Chốt nghi trùng trong giao dịch ghi tiền (19/12/2026, chủ DUYỆT sau Codex soát 27d793e..70a3fe3 lỗi 1).
-- Trước: app gọi hh86_nghi_trung (chỉ đọc) TRƯỚC khi gửi; hai lần ghi cùng lúc (hai tab, hoặc lần đầu còn chạy sau 504 rồi mở ô mới
-- ghi lại) cùng kiểm lúc chưa có dòng nào nên đều lọt.
-- Nay: máy chủ kiểm trong CHÍNH giao dịch ghi, trong chốt a0_req_id_first (chạy đầu tiên):
--   1. kiểm mã lần ghi như cũ (HH86_REQ_ID_DONE / HH86_REQ_ID_CONFLICT; gửi lại cùng mã vẫn trả dòng cũ);
--   2. mã mới: khóa giao dịch theo khách (chi phí tháng: theo tháng + loại chi phí), rồi tìm khoản cùng khách, cùng loại, cùng số tiền
--      ghi trong 30 phút (chi phí đơn: cùng đơn + loại; chi phí tháng: cùng tháng + loại); có mà cột dup_ok = false thì từ chối
--      "HH86_NGHI_TRUNG", chi tiết (detail) là khoản cũ: thời điểm, số tiền, loại, trạng thái.
--   Người dùng chọn "Vẫn ghi": app gửi lại CÙNG mã lần ghi với dup_ok = true.
-- Thêm cột dup_ok (boolean, mặc định false) ở 5 bảng; dòng cũ giữ mặc định. Không đổi quyền (quyền thêm dòng theo bảng như cũ),
-- không đổi công thức tiền. Lần ghi không có mã lần ghi (công cụ khác, bài thử cũ) không qua chốt này như trước.
alter table public.payments add column dup_ok boolean not null default false;
alter table public.order_expenses add column dup_ok boolean not null default false;
alter table public.monthly_expenses add column dup_ok boolean not null default false;
alter table public.deposit_uses add column dup_ok boolean not null default false;
alter table public.refunds add column dup_ok boolean not null default false;
comment on column public.payments.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';
comment on column public.order_expenses.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';
comment on column public.monthly_expenses.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';
comment on column public.deposit_uses.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';
comment on column public.refunds.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';
create or replace function private.req_id_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hit  boolean := false;
  same boolean;
  pay_order uuid;
  cust uuid;
  old_row record;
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
  -- Mã mới: chốt nghi trùng TRONG giao dịch ghi (Codex 27d793e..70a3fe3 lỗi 1, chủ DUYỆT 19/12/2026).
  -- Khóa theo khách (chi phí tháng: theo tháng + loại) để hai lần ghi cùng lúc lần lượt kiểm; lần sau thấy lần trước khi lần trước
  -- đã xong (kể cả khi lần trước còn chạy lúc lần sau được gửi, ví dụ sau 504).
  if tg_table_name = 'monthly_expenses' then
    perform pg_advisory_xact_lock(hashtext('hh86_nghi_trung'), hashtext('m' || date_trunc('month', new.month)::date::text || ':' || new.category_id::text));
  else
    if tg_table_name in ('payments', 'refunds') then
      cust := new.customer_id;
    elsif tg_table_name = 'deposit_uses' then
      select p.customer_id into cust from public.payments p where p.id = new.payment_id;
    else
      select o.customer_id into cust from public.orders o where o.id = new.order_id;
    end if;
    perform pg_advisory_xact_lock(hashtext('hh86_nghi_trung'), hashtext('c' || coalesce(cust::text, '')));
  end if;
  if new.dup_ok then return new; end if;   -- người dùng đã xác nhận "Vẫn ghi"
  if tg_table_name = 'payments' then
    select x.created_at as at, x.amount, case when x.is_deposit then 'deposit' else 'payment' end as kind, x.status into old_row
      from public.payments x
     where x.customer_id = new.customer_id and x.amount = new.amount and x.is_deposit = new.is_deposit
       and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  elsif tg_table_name = 'order_expenses' then
    select x.created_at as at, x.amount, 'order_expense'::text as kind, null::text as status into old_row
      from public.order_expenses x
     where x.order_id = new.order_id and x.kind = new.kind and x.amount = new.amount
       and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  elsif tg_table_name = 'monthly_expenses' then
    select x.created_at as at, x.amount, 'monthly_expense'::text as kind, null::text as status into old_row
      from public.monthly_expenses x
     where x.month = date_trunc('month', new.month)::date and x.category_id = new.category_id and x.amount = new.amount
       and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  elsif tg_table_name = 'deposit_uses' then
    select x.created_at as at, x.amount, 'deposit_use'::text as kind, x.status into old_row
      from public.deposit_uses x join public.payments p on p.id = x.payment_id
     where p.customer_id = cust and x.amount = new.amount
       and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  else
    select x.created_at as at, x.amount, 'refund'::text as kind, x.status into old_row
      from public.refunds x
     where x.customer_id = new.customer_id and x.amount = new.amount
       and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  end if;
  if old_row.at is not null then
    -- Chỉ báo thời điểm, số tiền, loại, trạng thái của khoản cũ (không ghi chú, không giá vốn).
    raise exception 'HH86_NGHI_TRUNG'
      using detail = json_build_object('at', old_row.at, 'amount', old_row.amount, 'kind', old_row.kind, 'status', old_row.status)::text;
  end if;
  return new;
end $$;
revoke all on function private.req_id_first() from public, anon, authenticated;
