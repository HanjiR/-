-- Khóa khách TRƯỚC khi chốt số dư (21/12/2026, chủ DUYỆT vòng cuối sau Codex soát 6731abf..c065b3c lỗi 1).
-- Lỗi: chốt a0_req_id_first đọc số dư (private.so_du_khach) khi mới giữ khóa tư vấn theo khách (hh86_nghi_trung), chưa giữ khóa DÒNG
-- khách. Các việc khác đổi công nợ (bỏ nợ đầu kỳ, giao đơn, điều chỉnh, duyệt/từ chối khoản chờ) chỉ giữ khóa dòng khách, không giữ khóa
-- tư vấn đó, nên khi chúng chưa commit, lần ghi tiền vẫn đọc số dư CŨ, qua chốt, rồi mới chờ khóa dòng khách ở trigger b_lock_customer.
-- Sửa: chốt lấy khóa dòng khách (select ... for update trên public.customers, đúng khóa các việc kia dùng) ngay sau các khóa tư vấn và
-- TRƯỚC khi đọc số dư. Đọc số dư sau khi có khóa thì thấy mọi việc đổi công nợ đã commit trước đó (READ COMMITTED: mỗi câu lệnh một
-- ảnh chụp mới).
-- Bốn đường đổi công nợ đều giữ khóa dòng khách tới lúc commit:
--   - bỏ nợ đầu kỳ: public.hh86_bo_no_dau_ky khóa khách rồi khoản nợ;
--   - giao đơn, sửa khoản nợ: trigger b_lock_customer trước khi thêm/sửa receivables;
--   - điều chỉnh (trả hàng, sửa giá, hủy đơn đã giao, bỏ cước): private.release_overpaid / bước bỏ khoản nợ khóa khách trong cùng giao dịch;
--   - duyệt/từ chối khoản chờ: payments (b_lock_customer trước khi sửa), deposit_uses (c_guard khóa khách khi sửa);
--     hoàn tiền: THÊM ở đây. Trước đây refunds_guard không khóa khách khi duyệt/từ chối; chỉ khi từ chối hoàn tiền trả trước VÀ khách
--     còn nợ thì bước tự trừ vào nợ mới khóa gián tiếp. Từ chối làm tiền trả trước (hoặc cọc còn lại) tăng lại, nên phải khóa khách.
-- Thứ tự khóa thống nhất: khóa tư vấn mã lần ghi (hh86_req_id) -> khóa tư vấn theo khách (hh86_nghi_trung) -> khóa dòng khách -> các
-- dòng khác (khoản nợ, dòng hàng...). Các việc chỉ giữ khóa dòng khách không lấy khóa tư vấn sau đó, nên không khóa chết.
-- Không đổi bảng, không đổi quyền, không đổi cách tính tiền.
create or replace function private.req_id_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hit  boolean := false;
  same boolean;
  pay_order uuid;
  cust uuid;
  old_row record;
  allowed boolean;
  that bigint;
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
    -- Khóa dòng khách (cùng khóa với bỏ nợ đầu kỳ, giao đơn, điều chỉnh, duyệt khoản chờ) TRƯỚC khi đọc số dư (Codex c065b3c lỗi 1).
    if tg_table_name in ('payments', 'deposit_uses', 'refunds') and cust is not null then
      perform 1 from public.customers c where c.id = cust for update;
    end if;
  end if;
  -- Số dư lúc mở ô (21/12/2026, chủ DUYỆT sau Codex soát aa5488b..6731abf): SAU khi kiểm mã lần ghi (mã đã ghi thì đã trả DONE ở trên,
  -- không so số dư) và SAU khi khóa theo khách, so số dư app thấy lúc mở ô với số dư thật; lệch thì không ghi gì. Rồi mới kiểm nghi trùng.
  if tg_table_name in ('payments', 'deposit_uses', 'refunds') then
    if new.so_du_luc_mo is null then raise exception 'HH86_SO_DU_THIEU'; end if;
    if tg_table_name = 'payments' then
      that := private.so_du_khach(cust, not coalesce(new.is_deposit, false));   -- khoản thu: công nợ; cọc: tiền trả trước
    else
      that := private.so_du_khach(cust, tg_table_name = 'deposit_uses');        -- trừ cọc: công nợ; hoàn tiền: tiền trả trước
    end if;
    if that <> new.so_du_luc_mo then raise exception 'HH86_SO_DU_DOI'; end if;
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

-- Duyệt / từ chối hoàn tiền: khóa khách trước (như khoản thu và trừ cọc).
create trigger b_lock_customer before update on public.refunds
  for each row execute function private.lock_customer_first();
