-- Soát chéo, làm nốt (14/12/2026): ghi "Hủy việc giao" (đưa về chưa giao hoặc hủy cả đơn) kèm cước trong MỘT lần gọi máy chủ,
-- cùng một giao dịch, như hh86_ghi_tra_hang (mục 10). Gửi lại cùng mã thì trả kết quả cũ, không ghi lặp.
-- Chạy theo quyền người gọi: mọi quy tắc của hai bảng vẫn áp dụng như khi ghi từng bảng. Không đổi bảng, không đổi quyền bảng.
create or replace function public.hh86_ghi_huy_giao(p_id uuid, p_order uuid, p_kind text, p_reason text, p_code text,
                                                    p_cancel_kind text, p_status text, p_ship jsonb)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  st  text;
  cid uuid;
begin
  select d.status into st from public.delivery_reversals d where d.id = p_id and d.order_id = p_order;
  if st is not null then
    return json_build_object('status', st, 'repeat', true);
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
revoke all on function public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb) to authenticated;
comment on function public.hh86_ghi_huy_giao(uuid, uuid, text, text, text, text, text, jsonb) is
  'Ghi Hủy việc giao và cước trong một giao dịch (14/12/2026). Quyền người gọi; gửi lại cùng mã không ghi lặp.';
