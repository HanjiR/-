-- Codex soát 15/12/2026 mục 1: mọi bản ghi điều chỉnh của MỘT lần gửi được duyệt hoặc từ chối cùng nhau.
-- "Sửa ghi sai" trên dòng gộp từ nhiều dòng nguồn tạo nhiều bản ghi thuộc các dòng khác nhau trong một lần gửi.
-- Duyệt lẻ một phần làm công nợ lệch (ví dụ 280.000 thay vì 200.000).
-- Một lần gửi = cùng đơn, cùng loại, cùng người gửi, cùng giờ ghi (một lần gửi ghi mọi bản ghi cùng một giờ).
-- Không thêm cột, không đổi bảng: chỉ thêm một quy tắc kiểm sau mỗi lệnh sửa trạng thái.
-- Mỗi lần duyệt hoặc từ chối phải gồm đủ cả nhóm và cùng một quyết định; thiếu hoặc lẫn thì máy chủ trả HH86_ADJUST_GROUP_SPLIT
-- và không lưu gì.

create or replace function private.adjust_group_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Các bản ghi vừa được quyết định (đang chờ → duyệt/từ chối) trong lệnh này, kèm đơn của chúng.
  if exists (
    with dec as (
      select n.id, n.kind, n.created_at, n.created_by, n.status, l.order_id
        from new_rows n join old_rows o on o.id = n.id join public.order_lines l on l.id = n.order_line_id
       where o.status = 'pending' and n.status <> 'pending'
    )
    -- Còn bản ghi cùng lần gửi đang chờ: duyệt hoặc từ chối lẻ.
    select 1 from dec d
     where exists (select 1 from public.order_adjustments x join public.order_lines xl on xl.id = x.order_line_id
                    where x.status = 'pending' and xl.order_id = d.order_id and x.kind = d.kind
                      and x.created_at = d.created_at and x.created_by is not distinct from d.created_by)
    union all
    -- Cùng lần gửi mà lệnh này vừa duyệt phần này vừa từ chối phần kia.
    select 1 from dec d join dec e on e.order_id = d.order_id and e.kind = d.kind and e.created_at = d.created_at
                                   and e.created_by is not distinct from d.created_by and e.status <> d.status
  ) then
    raise exception 'HH86_ADJUST_GROUP_SPLIT'
      using hint = 'Các bản ghi của cùng một lần gửi phải được duyệt hoặc từ chối cùng nhau, trong một lần.';
  end if;
  return null;
end $$;

revoke all on function private.adjust_group_check() from public, anon, authenticated;

create trigger z_group_check after update on public.order_adjustments
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.adjust_group_check();
