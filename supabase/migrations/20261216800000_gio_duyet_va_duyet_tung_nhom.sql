-- Lượt 8 (Codex soát 19f9b16, 16/12/2026). Chỉ đổi hàm và quy tắc tự động; KHÔNG thêm cột, KHÔNG đổi cấu trúc bảng, KHÔNG đổi quyền.
--
-- Mục 4. Giờ duyệt riêng (private.tick) chỉ tăng dần trong MỘT giao dịch. Nếu đồng hồ máy chủ bị chỉnh lùi, giao dịch sau có thể nhận
-- giờ duyệt nhỏ hơn giờ đã lưu, và lúc dựng lại thứ tự bị đảo (sai tiền). Nay: khóa các dòng đơn của đơn (cùng thứ tự với mọi đường ghi),
-- rồi cấp giờ duyệt lớn hơn cả giờ gần nhất trong giao dịch và giờ duyệt lớn nhất đã lưu của dòng đơn đó.
-- Mục 5. Một lệnh duyệt (hoặc từ chối) gồm NHIỀU lần gửi (ví dụ trả hàng và đổi giá) thì Postgres xử lý từng bản ghi theo thứ tự không
-- bảo đảm, nên kết quả có thể khác nhau (nợ 90.000 hoặc 95.000). App luôn duyệt từng lần gửi một. Máy chủ nay từ chối lệnh như vậy:
-- HH86_ADJUST_GROUP_MIXED.

create or replace function private.tick_after(p_min timestamptz) returns timestamptz language plpgsql volatile set search_path to '' as $$
declare
  v    timestamptz := clock_timestamp();
  last text := current_setting('hh86.tick', true);
begin
  if last is not null and last <> '' and v <= last::timestamptz then
    v := last::timestamptz + interval '1 microsecond';
  end if;
  if p_min is not null and v <= p_min then
    v := p_min + interval '1 microsecond';
  end if;
  perform set_config('hh86.tick', v::text, true);
  return v;
end $$;
revoke all on function private.tick_after(timestamptz) from public, anon, authenticated;

create or replace function private.adj_stamp() returns trigger language plpgsql security definer set search_path to '' as $$
declare
  m timestamptz;
begin
  if new.approved_at is not null and (tg_op = 'INSERT' or new.approved_at is distinct from old.approved_at) then
    perform private.lock_order_lines((select l.order_id from public.order_lines l where l.id = new.order_line_id));
    select max(x.approved_at) into m from public.order_adjustments x where x.order_line_id = new.order_line_id and x.id <> new.id;
    new.approved_at := private.tick_after(m);
  end if;
  return new;
end $$;

create or replace function private.adjust_one_group_check() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if (select count(distinct (l.order_id, n.kind, n.created_at, n.created_by))
        from new_rows n join old_rows o on o.id = n.id join public.order_lines l on l.id = n.order_line_id
       where o.status = 'pending' and n.status <> 'pending') > 1 then
    raise exception 'HH86_ADJUST_GROUP_MIXED'
      using hint = 'Mỗi lần duyệt hoặc từ chối chỉ gồm một lần gửi. Duyệt từng yêu cầu một.';
  end if;
  return null;
end $$;
revoke all on function private.adjust_one_group_check() from public, anon, authenticated;
create trigger z_group_one after update on public.order_adjustments
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.adjust_one_group_check();
