-- Lượt 9 (Codex soát 2a2d04a, 16/12/2026). Chỉ đổi hàm và quy tắc tự động; KHÔNG thêm cột, KHÔNG đổi cấu trúc bảng, KHÔNG đổi quyền.
--
-- Mục 1. Hai yêu cầu Sửa ghi sai gửi trong cùng một giao dịch (cùng loại, cùng đơn, cùng người, cùng giờ ghi) được coi là một lần gửi.
-- Nếu trong đó có cả bớt và thêm trên CÙNG dòng đơn, cùng sản phẩm, cùng đơn giá, thì duyệt chung một lệnh cho kết quả tùy thứ tự
-- Postgres chọn (ví dụ 180.000 hoặc 173.333). Không xác định được thứ tự nên máy chủ từ chối: HH86_ADJUST_GROUP_ORDER.
-- App không bao giờ gửi như vậy: Sửa ghi sai cùng giá chỉ tạo một bản ghi; đổi giá thì bớt ở giá cũ, thêm ở giá mới (khác đơn giá).
-- Áp cho lệnh duyệt (đổi trạng thái sang duyệt). Lệnh ghi thẳng bản ghi đã duyệt giữ thứ tự người ghi đưa vào nên không bị chặn.
-- Mục 2. Từ chối không đổi số tiền nên không khóa dòng đơn và không cần giờ lớn hơn lịch sử: dùng giờ thông thường (private.tick).
-- Chỉ khi trạng thái mới là 'approved' mới khóa dòng đơn và cấp giờ lớn hơn giờ duyệt đã lưu. Tránh khóa chéo giữa phiên đang duyệt
-- và phiên khác đang từ chối trên cùng đơn.

create or replace function private.adj_stamp() returns trigger language plpgsql security definer set search_path to '' as $$
declare
  m timestamptz;
begin
  if new.approved_at is not null and (tg_op = 'INSERT' or new.approved_at is distinct from old.approved_at) then
    if new.status = 'approved' then
      perform private.lock_order_lines((select l.order_id from public.order_lines l where l.id = new.order_line_id));
      select max(x.approved_at) into m from public.order_adjustments x
       where x.order_line_id = new.order_line_id and x.id <> new.id and x.status = 'approved';
      new.approved_at := private.tick_after(m);
    else
      new.approved_at := private.tick();
    end if;
  end if;
  return new;
end $$;

-- Có cả bớt và thêm trên cùng dòng, cùng sản phẩm, cùng đơn giá trong các bản ghi vừa được duyệt bởi một lệnh không?
create or replace function private.adjust_order_unknown(p_ids uuid[]) returns boolean language sql stable set search_path to '' as $$
  select exists (
    select 1 from public.order_adjustments a
     where a.id = any(p_ids) and a.qty_change is not null and a.qty_change <> 0
     group by a.order_line_id, a.sku, a.unit_price
    having bool_or(a.qty_change > 0) and bool_or(a.qty_change < 0));
$$;
revoke all on function private.adjust_order_unknown(uuid[]) from public, anon, authenticated;

create or replace function private.adjust_one_group_check() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if (select count(distinct (l.order_id, n.kind, n.created_at, n.created_by))
        from new_rows n join old_rows o on o.id = n.id join public.order_lines l on l.id = n.order_line_id
       where o.status = 'pending' and n.status <> 'pending') > 1 then
    raise exception 'HH86_ADJUST_GROUP_MIXED'
      using hint = 'Mỗi lần duyệt hoặc từ chối chỉ gồm một lần gửi. Duyệt từng yêu cầu một.';
  end if;
  if private.adjust_order_unknown(array(select n.id from new_rows n join old_rows o on o.id = n.id
                                         where n.status = 'approved' and o.status <> 'approved')) then
    raise exception 'HH86_ADJUST_GROUP_ORDER'
      using hint = 'Có cả bớt và thêm cùng dòng, cùng đơn giá trong một lần duyệt nên không xác định được thứ tự. Từ chối rồi gửi lại thành một yêu cầu.';
  end if;
  return null;
end $$;
