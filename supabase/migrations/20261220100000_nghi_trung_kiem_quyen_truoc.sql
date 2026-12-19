-- Chốt nghi trùng kiểm quyền trước (20/12/2026, Codex soát 70a3fe3..ae40cd8 lỗi 1). CHỈ THAY HÀM, không đổi bảng, không đổi quyền.
-- Lỗi: chốt a0_req_id_first (security definer) chạy TRƯỚC bước kiểm quyền thêm dòng (RLS kiểm sau các chốt BEFORE). Người không
-- được thêm dòng (ví dụ kế toán gửi khoản Lương, bán hàng ghi cho khách không thuộc mình) vẫn nhận HH86_NGHI_TRUNG kèm thời điểm,
-- số tiền của khoản cũ, hoặc HH86_REQ_ID_DONE khi đoán đúng mã lần ghi.
-- Nay: kiểm đúng quy tắc thêm dòng của từng bảng ngay đầu chốt (khoản thu, trừ cọc: chủ, kế toán, hoặc bán hàng với khách của mình;
-- chi phí đơn, chi phí tháng: chỉ chủ; hoàn tiền: chủ, kế toán), trước mọi truy vấn về khoản cũ. Không có quyền thì báo lỗi quyền
-- như RLS (mã 42501), không kèm gì khác. Quy tắc RLS của bảng giữ nguyên và vẫn kiểm lần nữa sau các chốt.
create or replace function private.req_id_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hit  boolean := false;
  same boolean;
  pay_order uuid;
  cust uuid;
  old_row record;
  allowed boolean;
begin
  if new.req_id is null then return new; end if;
  -- Kiểm quyền TRƯỚC mọi truy vấn hay phản hồi về khoản cũ (Codex soát 70a3fe3..ae40cd8 lỗi 1, 20/12/2026).
  -- Chốt này chạy trước bước kiểm quyền thêm dòng của bảng (RLS kiểm sau các chốt BEFORE), nên phải tự kiểm đúng như quy tắc
  -- thêm dòng của từng bảng. Không có quyền: chỉ báo lỗi quyền như RLS (42501), không kèm thông tin khoản nào, không báo mã đã có.
  if tg_table_name = 'payments' then
    allowed := private.has_role('owner', 'accountant') or (private.has_role('sales') and private.can_see_customer(new.customer_id));
  elsif tg_table_name = 'deposit_uses' then
    select p.customer_id into cust from public.payments p where p.id = new.payment_id;
    -- Thà chặn nhầm: bán hàng phải thấy cả khách ghi trên dòng (nếu có) và khách của khoản cọc.
    allowed := private.has_role('owner', 'accountant')
               or (private.has_role('sales') and private.can_see_customer(coalesce(new.customer_id, cust))
                   and (cust is null or private.can_see_customer(cust)));
  elsif tg_table_name in ('order_expenses', 'monthly_expenses') then
    allowed := private.has_role('owner');
  elsif tg_table_name = 'refunds' then
    allowed := private.has_role('owner', 'accountant');
  else
    raise exception 'HH86_REQ_ID_TABLE';
  end if;
  if not coalesce(allowed, false) then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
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
