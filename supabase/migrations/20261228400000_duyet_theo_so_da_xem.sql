-- Duyệt điều chỉnh theo đúng số người duyệt đã xem (Codex soát 59e8932 lỗi 1, chủ DUYỆT sửa 27/12/2026; docs/plan.md).
-- Lỗi: hộp hỏi "Vẫn duyệt?" đang mở, máy khác ghi thêm một lần trả hàng; bấm Vẫn ghi thì vẫn duyệt, khách bị trừ nợ hai lần (334.400 còn 125.400).
-- App có đọc lại trước khi hỏi, nhưng từ lúc đọc tới lúc máy chủ ghi vẫn hở. Nay máy chủ khóa đơn, so rồi mới duyệt, trong cùng một giao dịch.
-- App cũ duyệt bằng lệnh sửa thẳng bảng order_adjustments: vẫn chạy như trước. Không đổi công thức tiền, không đổi quyền, không sửa dữ liệu đang có.

-- Số đã xem của một đơn, dùng cho điều chỉnh. Một đối tượng, chỉ so các khóa có gửi:
--   giao   thời điểm giao của đơn (orders.delivered_at): đưa về rồi giao lại y hệt thì thời điểm này khác, dù kg và tiền không đổi
--   lich   mọi điều chỉnh của đơn: ["mã:trạng thái", …]; thêm, duyệt, từ chối đều làm danh sách khác đi, dù tổng kg, tiền tình cờ bằng nhau
-- p_req: bỏ qua các bản ghi mang mã lần gửi này (các bản ghi trước của cùng một lần gửi). Nơi gọi đã khóa các dòng của đơn và đã kiểm quyền.
create function private.dieu_chinh_khop(p_order uuid, p jsonb, p_req uuid default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}' or exists (select 1 from jsonb_object_keys(p) k where k not in ('giao', 'lich'))
     or (p ? 'lich' and jsonb_typeof(p -> 'lich') <> 'array') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  if p ? 'giao' and (p ->> 'giao')::timestamptz is distinct from (select o.delivered_at from public.orders o where o.id = p_order) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'lich' and exists (
       select 1 from (select a.id || ':' || a.status as x from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
                       where l.order_id = p_order and (p_req is null or a.req_id is distinct from p_req)) a
         full join (select e as x from jsonb_array_elements_text(p -> 'lich') e) e on e.x = a.x
        where a.x is null or e.x is null) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
end $$;

-- Khóa các dòng của đơn (cùng khóa với ghi điều chỉnh và hủy giao, cùng thứ tự) rồi mới so: lần ghi nào xong trước lúc khóa đều thấy, lần ghi sau phải chờ.
create function private.duyet_khop(p_ids uuid[], p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare oid uuid; n integer; m integer;
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  select count(*), count(distinct l.order_id), min(l.order_id::text)::uuid into n, m, oid
    from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where a.id = any (p_ids);
  if n = 0 or n <> cardinality(p_ids) or m <> 1 then
    raise exception 'HH86_BAD_INPUT';
  end if;
  perform 1 from public.order_lines l where l.order_id = oid order by l.id for update;
  perform private.dieu_chinh_khop(oid, p);
end $$;

-- Duyệt một yêu cầu điều chỉnh (p_ids: đủ các bản ghi của yêu cầu, một danh sách mã). p_so_goc bắt buộc có cả giao và lich: đơn như người duyệt đang thấy.
-- Khác thì HH86_DU_LIEU_DA_DOI, yêu cầu vẫn chờ duyệt. Yêu cầu đã được máy khác xử lý cũng là "khác": không bao giờ duyệt hai lần.
create function public.hh86_ghi_duyet_dieu_chinh(p_ids jsonb, p_so_goc jsonb) returns json
language plpgsql security invoker set search_path = '' as $$
declare ids uuid[]; n integer;
begin
  if jsonb_typeof(p_ids) is distinct from 'array' or p_so_goc is null or not (p_so_goc ? 'giao' and p_so_goc ? 'lich') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  ids := array(select distinct e::uuid from jsonb_array_elements_text(p_ids) e);
  perform private.duyet_khop(ids, p_so_goc);
  -- Quyền từng dòng và mọi chốt của bảng (trần số lượng, quá hạn, duyệt đủ nhóm, kho, nhà cung cấp) chạy như lệnh duyệt trước nay.
  update public.order_adjustments set status = 'approved' where id = any (ids);
  get diagnostics n = row_count;
  if n <> cardinality(ids) then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  return json_build_object('status', 'approved');
end $$;

revoke all on function private.dieu_chinh_khop(uuid, jsonb, uuid), private.duyet_khop(uuid[], jsonb) from public, anon, authenticated;
grant execute on function private.duyet_khop(uuid[], jsonb) to authenticated;
revoke all on function public.hh86_ghi_duyet_dieu_chinh(jsonb, jsonb) from public, anon;
grant execute on function public.hh86_ghi_duyet_dieu_chinh(jsonb, jsonb) to authenticated;
