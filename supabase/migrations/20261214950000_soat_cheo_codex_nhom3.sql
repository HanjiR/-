-- Soát chéo đợt Codex, nhóm 3 (14/12/2026). Chỉ sửa hàm, không đổi bảng, không đổi quyền.

-- ===== Mục 11: ghi khoản chi đầu tiên và đổi dấu "Lương" cùng lúc =====
-- Trước: ghi khoản chi không khóa loại chi phí, nên lần đổi dấu "Lương" chạy cùng lúc không thấy khoản chi chưa chốt và vẫn qua.
-- Nay: ghi khoản chi khóa dòng loại chi phí; đổi dấu cũng khóa dòng đó rồi mới kiểm "đã có khoản chi chưa" (đọc lại sau khi chờ).
create or replace function private.monthly_expenses_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  cat    public.expense_categories;
  total  bigint;
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_EXPENSE_LOCKED' using hint = 'Không sửa chi phí đã ghi. Ghi sai thì thêm dòng điều chỉnh.';
  end if;
  new.note := nullif(btrim(new.note), '');
  if new.month > date_trunc('month', private.vn_today())::date then
    raise exception 'HH86_MONTH_FUTURE';
  end if;
  if private.month_is_closed(new.month) then
    raise exception 'HH86_MONTH_CLOSED' using hint = 'Tháng đã chốt. Mở lại tháng rồi mới ghi thêm.';
  end if;
  -- Codex mục 11: khóa dòng loại chi phí trước khi ghi. Lần đổi dấu "Lương" cùng lúc phải chờ, rồi thấy khoản chi này mà chặn.
  -- Cũng làm hai dòng điều chỉnh âm cùng lúc của cùng loại không cùng qua kiểm "tổng không âm".
  select * into cat from public.expense_categories c where c.id = new.category_id for update;
  if new.amount > 0 and not cat.is_active then
    raise exception 'HH86_CATEGORY_HIDDEN';
  end if;
  if cat.note_required and new.note is null then
    raise exception 'HH86_CATEGORY_NOTE_REQUIRED';
  end if;
  -- Dòng điều chỉnh không được làm tổng của loại đó trong tháng thành số âm.
  select coalesce(sum(e.amount), 0) into total from public.monthly_expenses e
   where e.month = new.month and e.category_id = new.category_id;
  if total + new.amount < 0 then
    raise exception 'HH86_EXPENSE_NEGATIVE';
  end if;
  return new;
end $$;

create or replace function private.expense_categories_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.name := btrim(new.name);
  if tg_op = 'UPDATE' and new.is_salary is distinct from old.is_salary then
    perform 1 from public.expense_categories c where c.id = old.id for update;
    if exists (select 1 from public.monthly_expenses e where e.category_id = old.id) then
      raise exception 'HH86_SALARY_FLAG_LOCKED' using hint = 'Loại này đã có khoản chi. Muốn đổi nhóm Lương thì tạo loại mới.';
    end if;
  end if;
  return new;
end $$;

-- ===== Mục 12: hai người cùng ghi tiền thu (hoặc cùng giao hai đơn) của một khách bị khóa chéo =====
-- Trước: lúc ghi khoản thu (hoặc khoản nợ khi giao), máy chủ kiểm khóa ngoại trước (giữ khóa nhẹ trên khách), rồi mới khóa
-- hẳn khách để trừ nợ. Hai phiên chen nhau: cả hai giữ khóa nhẹ, cùng chờ nhau khóa hẳn -> một phiên bị hủy ("deadlock").
-- Nay: khóa hẳn khách NGAY TRƯỚC khi ghi dòng, nên phiên sau chờ phiên trước xong rồi mới chạy. Không đổi số liệu nào.
create or replace function private.lock_customer_first() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.customer_id is not null then
    perform 1 from public.customers c where c.id = new.customer_id for update;
  end if;
  return new;
end $$;
revoke all on function private.lock_customer_first() from public, anon;
create trigger b_lock_customer before insert or update on public.payments
  for each row execute function private.lock_customer_first();
create trigger b_lock_customer before insert on public.receivables
  for each row execute function private.lock_customer_first();
