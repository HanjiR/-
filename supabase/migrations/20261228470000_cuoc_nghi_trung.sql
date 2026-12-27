-- Cước gửi/hoàn: hỏi lại khi có thể ghi trùng (chủ DUYỆT 27/12/2026; docs/plan.md).
-- Lỗi: hai lần ghi 30.000 "HH86 trả hộ, khách chịu" với hai mã lần ghi khác nhau thì máy chủ nhận cả hai, khách nợ phí 60.000.
-- Nay, như Hàng hoàn về (20261227200000): cùng đơn, cùng trường hợp, cùng số tiền với một dòng còn hiệu lực ghi trong 30 phút thì HH86_NGHI_TRUNG kèm giờ và
-- số tiền của dòng cũ; app hỏi lại, "Vẫn ghi" thì gửi cùng mã với dup_ok = true. Dòng cũ gồm cả cước ghi kèm trả hàng, đưa về, hủy đơn.
-- "Khách tự trả nhà xe" không có số tiền: không hỏi. Không gửi req_id (app cũ; cước ghi kèm trong hàm trả hàng, đưa về) thì ghi như trước.
alter table public.return_shippings add column dup_ok boolean not null default false;
comment on column public.return_shippings.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';

-- Chép nguyên hàm của 20261227200000, chỉ thêm phần nghi trùng của cước.
create or replace function private.req_hoan_first() returns trigger language plpgsql security definer set search_path = '' as $$
declare hit boolean; same boolean; old_row record;
begin
  -- Chốt này chạy trước bước kiểm quyền thêm dòng (RLS): chỉ chủ ghi, người khác chỉ nhận lỗi quyền, không biết mã đã có hay chưa.
  if not private.has_role('owner') then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(new.req_id::text));
  if tg_table_name = 'return_shippings' then
    select true, x.order_id = new.order_id and x.payer_case = new.payer_case and x.amount is not distinct from new.amount and x.method is not distinct from new.method
                 and x.adjustment_id is not distinct from new.adjustment_id and x.reversal_id is not distinct from new.reversal_id and private.same_text(x.note, new.note)
      into hit, same from public.return_shippings x where x.req_id = new.req_id;
  else
    select true, x.order_id = new.order_id and x.order_line_id = new.order_line_id and x.adjustment_id is not distinct from new.adjustment_id
                 and x.reversal_id is not distinct from new.reversal_id and x.qty = new.qty and x.condition = new.condition
                 and x.payer is not distinct from new.payer and private.same_text(x.note, new.note)
      into hit, same from public.returned_goods x where x.req_id = new.req_id;
  end if;
  if coalesce(hit, false) then
    if coalesce(same, false) then raise exception 'HH86_REQ_ID_DONE'; end if;
    raise exception 'HH86_REQ_ID_CONFLICT';
  end if;
  -- Khóa theo đơn: hai lần ghi cùng lúc lần lượt kiểm, lần sau thấy lần trước.
  perform pg_advisory_xact_lock(hashtext('hh86_nghi_trung'), hashtext('r' || new.order_id::text));
  if new.dup_ok then return new; end if;
  if tg_table_name = 'return_shippings' then
    -- Khóa các dòng của đơn như lúc trả hàng, đưa về: cước ghi kèm ở máy khác chưa chốt thì chờ, để thấy dòng đó.
    perform private.lock_order_lines(new.order_id);
    select x.created_at as at, x.amount into old_row from public.return_shippings x
     where x.order_id = new.order_id and x.payer_case = new.payer_case and x.amount = new.amount and x.voided_at is null
       and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
    if old_row.at is not null then
      raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('at', old_row.at, 'amount', old_row.amount, 'kind', 'shipping')::text;
    end if;
    return new;
  end if;
  select x.created_at as at, x.qty into old_row from public.returned_goods x
   where x.order_id = new.order_id and x.order_line_id = new.order_line_id and x.qty = new.qty and x.condition = new.condition and x.voided_at is null
     and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  if old_row.at is not null then
    raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('at', old_row.at, 'qty', old_row.qty, 'kind', 'returned')::text;
  end if;
  return new;
end $$;
