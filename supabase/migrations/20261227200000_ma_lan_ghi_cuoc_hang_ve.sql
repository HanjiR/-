-- Mã lần ghi cho Cước gửi/hoàn và Hàng hoàn về (chủ DUYỆT 27/12/2026, mục A5 và B12 trong docs/plan.md).
-- Lỗi: ghi cước mất phản hồi (504) rồi ghi lại thì thành hai dòng, chi phí và nợ phí tính hai lần. Hàng hoàn về ghi trùng thì kho cộng hai lần.
-- Nay, như khoản thu và chi phí (20261218100000, 20261218400000, 20261220100000):
--   1. req_id: gửi lại cùng mã, cùng nội dung thì HH86_REQ_ID_DONE, không ghi thêm; khác nội dung thì HH86_REQ_ID_CONFLICT;
--   2. riêng hàng hoàn về: cùng đơn, cùng dòng hàng, cùng số lượng, cùng tình trạng với một dòng còn hiệu lực ghi trong 30 phút thì HH86_NGHI_TRUNG kèm thời điểm
--      và số lượng của dòng cũ; app hỏi lại, "Vẫn ghi" thì gửi cùng mã với dup_ok = true.
-- Không gửi req_id (app cũ; cước ghi kèm trong hàm trả hàng, hủy giao vốn đã có mã riêng) thì ghi như trước.
alter table public.return_shippings add column req_id uuid;
alter table public.return_shippings add constraint return_shippings_req_id_key unique (req_id);
alter table public.returned_goods add column req_id uuid;
alter table public.returned_goods add constraint returned_goods_req_id_key unique (req_id);
alter table public.returned_goods add column dup_ok boolean not null default false;
comment on column public.return_shippings.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
comment on column public.returned_goods.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo dòng mới.';
comment on column public.returned_goods.dup_ok is 'Người ghi đã xác nhận "Vẫn ghi" khi máy chủ báo nghi trùng (HH86_NGHI_TRUNG).';

-- returned_goods cấp quyền theo từng cột (20261211100000): hai cột mới phải cấp riêng. Ai đọc, ai ghi được dòng nào vẫn theo RLS như trước.
grant select (req_id, dup_ok), insert (req_id, dup_ok) on public.returned_goods to authenticated;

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
  if tg_table_name = 'return_shippings' then return new; end if;
  -- Khóa theo đơn: hai lần ghi cùng lúc lần lượt kiểm, lần sau thấy lần trước.
  perform pg_advisory_xact_lock(hashtext('hh86_nghi_trung'), hashtext('r' || new.order_id::text));
  if new.dup_ok then return new; end if;
  select x.created_at as at, x.qty into old_row from public.returned_goods x
   where x.order_id = new.order_id and x.order_line_id = new.order_line_id and x.qty = new.qty and x.condition = new.condition and x.voided_at is null
     and x.created_at > now() - interval '30 minutes' order by x.created_at desc limit 1;
  if old_row.at is not null then
    raise exception 'HH86_NGHI_TRUNG' using detail = json_build_object('at', old_row.at, 'qty', old_row.qty, 'kind', 'returned')::text;
  end if;
  return new;
end $$;
revoke all on function private.req_hoan_first() from public, anon, authenticated;
create trigger a0_req_id_first before insert on public.return_shippings for each row when (new.req_id is not null) execute function private.req_hoan_first();
create trigger a0_req_id_first before insert on public.returned_goods for each row when (new.req_id is not null) execute function private.req_hoan_first();
