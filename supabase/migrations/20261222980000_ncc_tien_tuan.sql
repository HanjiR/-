-- N3 (chủ DUYỆT 22/12/2026, docs/cong-no-ncc.md): đối chiếu tiền tuần thêm dòng "Trả NCC".
-- Tiền ra = tiền đã trả NCC trừ tiền NCC trả lại, theo ngày của dòng trong sổ, tách tiền mặt và chuyển khoản. Dòng bỏ giữ ngày và cách trả của
-- dòng gốc, dấu ngược, nên cộng thẳng là đúng. Có thể âm khi trong tuần NCC trả lại nhiều hơn mình trả.
-- Các số cũ (khoản thu, cọc, hoàn tiền, cước) giữ nguyên cách tính. Lần đối chiếu đã lưu trước đây có số Trả NCC bằng 0.

alter table public.cash_checks add column supplier_transfer_app bigint not null default 0;
alter table public.cash_checks add column supplier_cash_app bigint not null default 0;
comment on column public.cash_checks.supplier_transfer_app is 'Tiền trả NCC bằng chuyển khoản trong tuần (đã trừ tiền NCC trả lại) theo app, máy chủ tính lúc ghi.';
comment on column public.cash_checks.supplier_cash_app is 'Tiền trả NCC bằng tiền mặt trong tuần (đã trừ tiền NCC trả lại) theo app, máy chủ tính lúc ghi.';
comment on column public.cash_checks.transfer_actual is 'Chuyển khoản thực có trong tuần theo sao kê: tiền vào (gồm cọc) trừ tiền hoàn, cước gửi/hoàn và tiền trả NCC. Có thể âm. Người đối chiếu nhập.';
comment on column public.cash_checks.cash_actual is 'Tiền mặt thực có trong tuần: tiền vào (gồm cọc) trừ tiền hoàn, cước gửi/hoàn và tiền trả NCC. Có thể âm. Người đối chiếu nhập.';

drop function public.hh86_tien_tuan(date);
drop function private.week_cash(date);
CREATE FUNCTION private.week_cash(ws date)
 RETURNS TABLE(pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint, refund_transfer bigint, refund_cash bigint, ship_transfer bigint, ship_cash bigint, supplier_transfer bigint, supplier_cash bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.assert_money_reader();
  return query
  select coalesce(sum(amount) filter (where not is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where not is_deposit and method = 'cash'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'transfer'), 0)::bigint,
         coalesce(sum(amount) filter (where is_deposit and method = 'cash'), 0)::bigint,
         (select coalesce(sum(rf.amount) filter (where rf.method = 'transfer'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6),
         (select coalesce(sum(rf.amount) filter (where rf.method = 'cash'), 0)::bigint
            from public.refunds rf where rf.status = 'approved' and rf.refunded_on between ws and ws + 6),
         (select coalesce(sum(s.amount) filter (where s.method = 'transfer'), 0)::bigint
            from public.return_shippings s where s.voided_at is null and s.recorded_on between ws and ws + 6),
         (select coalesce(sum(s.amount) filter (where s.method = 'cash'), 0)::bigint
            from public.return_shippings s where s.voided_at is null and s.recorded_on between ws and ws + 6),
         (select coalesce(-sum(m.amount) filter (where m.method = 'transfer'), 0)::bigint
            from public.supplier_moves m where m.kind in ('payment', 'refund') and m.moved_on between ws and ws + 6),
         (select coalesce(-sum(m.amount) filter (where m.method = 'cash'), 0)::bigint
            from public.supplier_moves m where m.kind in ('payment', 'refund') and m.moved_on between ws and ws + 6)
    from public.payments
   where status = 'confirmed' and paid_on between ws and ws + 6;
end
$function$;
revoke all on function private.week_cash(date) from public;
grant execute on function private.week_cash(date) to authenticated;

create function public.hh86_tien_tuan(ws date)
returns table (pay_transfer bigint, pay_cash bigint, deposit_transfer bigint, deposit_cash bigint,
               refund_transfer bigint, refund_cash bigint, ship_transfer bigint, ship_cash bigint, supplier_transfer bigint, supplier_cash bigint, supplier_rows json)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  -- supplier_rows: các lần trả NCC, NCC trả lại tiền trong tuần (bỏ dòng đã bỏ). Đọc cùng một lúc với hai tổng nên cộng lại luôn bằng nhau.
  return query select w.*, (select coalesce(json_agg(json_build_object('id', m.id, 'moved_on', m.moved_on, 'kind', m.kind, 'amount', m.amount, 'method', m.method, 'name', s.name) order by m.moved_on, m.id), '[]')
                              from public.supplier_moves m join public.suppliers s on s.id = m.supplier_id
                             where m.kind in ('payment', 'refund') and m.moved_on between ws and ws + 6 and m.for_id is null
                               and not exists (select 1 from public.supplier_moves v where v.for_id = m.id))
                 from private.week_cash(ws) w;
end $$;
revoke all on function public.hh86_tien_tuan(date) from public, anon;
grant execute on function public.hh86_tien_tuan(date) to authenticated;

create or replace function private.cash_checks_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  w     record;
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_CHECK_LOCKED' using hint = 'Kết quả đối chiếu đã ghi không sửa được. Đối chiếu lại thì ghi thêm lần mới.';
  end if;
  if new.week_start > today then
    raise exception 'HH86_WEEK_IN_FUTURE';
  end if;
  select * into w from private.week_cash(new.week_start);
  new.pay_transfer_app := w.pay_transfer;
  new.pay_cash_app := w.pay_cash;
  new.deposit_transfer_app := w.deposit_transfer;
  new.deposit_cash_app := w.deposit_cash;
  new.refund_transfer_app := w.refund_transfer;
  new.refund_cash_app := w.refund_cash;
  new.ship_transfer_app := w.ship_transfer;
  new.ship_cash_app := w.ship_cash;
  new.supplier_transfer_app := w.supplier_transfer;
  new.supplier_cash_app := w.supplier_cash;
  new.note := nullif(btrim(new.note), '');
  if (new.transfer_actual <> w.pay_transfer + w.deposit_transfer - w.refund_transfer - w.ship_transfer - w.supplier_transfer
      or new.cash_actual <> w.pay_cash + w.deposit_cash - w.refund_cash - w.ship_cash - w.supplier_cash)
     and new.note is null then
    raise exception 'HH86_NOTE_REQUIRED' using hint = 'Lệch thì cần ghi lý do.';
  end if;
  return new;
end $$;
