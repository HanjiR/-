-- Codex soát 27d793e..70a3fe3, lỗi 8 (19/12/2026): trả hàng với số lượng hơn 3 chữ số thập phân (ví dụ 1,2345 kg).
-- Trước: cột qty_change lưu 3 chữ số (1,235) nhưng hàm so nội dung lần gửi lại với số gửi lên (1,2345), nên gửi lại y nguyên
-- (cùng mã lần ghi) bị báo HH86_REQUEST_CONFLICT ("nội dung khác lần ghi trước").
-- Nay: hàm làm tròn số lượng về 3 chữ số thập phân trước khi so và trước khi ghi (giống cách cột tự làm tròn).
-- CHỈ thay thân hàm public.hh86_ghi_tra_hang (bản 20261218400000), cùng tên, cùng tham số: giữ nguyên quyền gọi; không đổi bảng,
-- không đổi công thức tiền.
create or replace function public.hh86_ghi_tra_hang(p_id uuid, p_line uuid, p_qty numeric, p_reason text, p_code text,
                                                    p_status text, p_ship jsonb)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  a   public.order_adjustments;
  st  text;
  oid uuid;
begin
  -- Codex 70a3fe3 lỗi 8: số lượng chuẩn hóa về 3 chữ số thập phân (như cột numeric(12, 3)) TRƯỚC khi so với lần ghi trước và khi ghi.
  p_qty := round(p_qty, 3);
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
