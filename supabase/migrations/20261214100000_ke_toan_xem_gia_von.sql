-- HH86 Food — Kế toán được XEM giá vốn và chi phí (chủ duyệt 14/12/2026), đảo lại quy tắc "giá vốn chỉ chủ xem" ngày 06/12/2026.
--
--   1. Kế toán xem (không sửa): giá vốn sản phẩm (product_costs), giá vốn dòng đơn (order_line_costs), chi phí phát sinh
--      (order_expenses), loại chi phí chung (expense_categories), chi phí chung theo tháng (monthly_expenses) TRỪ các dòng
--      thuộc nhóm Lương. Ghi, sửa vẫn chỉ chủ (các quy tắc ghi không đổi). Bán hàng, marketing vẫn không thấy.
--   2. Nhóm Lương chỉ chủ thấy, và kế toán không suy ra được tổng Lương từ bất kỳ số nào (chủ chọn cách (a)):
--      kế toán thấy chi phí chung KHÔNG gồm Lương và "Lãi ròng trước Lương" (= lãi sau chi phí − chi phí chung không gồm Lương);
--      lãi ròng thật, tổng Lương, chi phí chung gồm Lương chỉ chủ thấy.
--   3. Lần chốt tháng (month_closes) vẫn chỉ chủ đọc thẳng; kế toán đọc qua public.hh86_lan_chot_thang() (đã che Lương).
--   4. Số liệu tháng public.hh86_so_lieu_thang(): chủ và kế toán; với kế toán, phần Lương bị che như mục 2.
--   5. Nhật ký thay đổi (audit_log): chỉ chủ đọc thẳng. Kế toán đọc qua public.hh86_nhat_ky(): bỏ dòng nhật ký của chi phí
--      thuộc nhóm Lương và của sao lưu; lần chốt tháng thì bỏ các ô chi phí chung, Lương, lãi ròng. Không che giá vốn.
--   Không thêm bảng, không thêm cột, không sửa hay xóa dữ liệu. Sao lưu vẫn 31 bảng.

-- Loại chi phí có thuộc nhóm Lương không (đọc được cả khi người hỏi không đọc được bảng loại).
create or replace function private.is_salary_category(p_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.is_salary from public.expense_categories c where c.id = p_id), false)
$$;
revoke all on function private.is_salary_category(bigint) from public, anon;
grant execute on function private.is_salary_category(bigint) to authenticated;

-- 1. Quyền xem -------------------------------------------------------------------------------------------------------
drop policy product_costs_select on public.product_costs;
create policy product_costs_select on public.product_costs for select to authenticated
  using (private.has_role('owner', 'accountant'));

drop policy order_line_costs_select on public.order_line_costs;
create policy order_line_costs_select on public.order_line_costs for select to authenticated
  using (private.has_role('owner', 'accountant'));

drop policy order_expenses_select on public.order_expenses;
create policy order_expenses_select on public.order_expenses for select to authenticated
  using (private.has_role('owner', 'accountant'));

drop policy expense_categories_select on public.expense_categories;
create policy expense_categories_select on public.expense_categories for select to authenticated
  using (private.has_role('owner', 'accountant'));

drop policy monthly_expenses_select on public.monthly_expenses;
create policy monthly_expenses_select on public.monthly_expenses for select to authenticated
  using (private.has_role('owner') or (private.has_role('accountant') and not private.is_salary_category(category_id)));

-- month_closes: giữ nguyên chỉ chủ đọc thẳng (có ô Lương, lãi ròng). Nhật ký: chỉ chủ đọc thẳng.
drop policy audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using (private.has_role('owner'));

-- 2. Số liệu tháng: chủ thấy đủ; kế toán thấy bản che Lương ----------------------------------------------------------
-- Bản che Lương của một bộ số (dạng jsonb có general_expenses, salary_total, net, profit_after):
-- chi phí chung không gồm Lương, "lãi ròng trước Lương"; bỏ tổng Lương và lãi ròng thật.
create or replace function private.hide_salary(f jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select (f - 'salary_total' - 'net' - 'general_expenses') || jsonb_build_object(
    'general_expenses', case when f ? 'general_expenses' and f->>'general_expenses' is not null
                             then (f->>'general_expenses')::bigint - coalesce((f->>'salary_total')::bigint, 0) end,
    'net_before_salary', case when f->>'profit_after' is not null and f->>'general_expenses' is not null
                              then (f->>'profit_after')::bigint - ((f->>'general_expenses')::bigint - coalesce((f->>'salary_total')::bigint, 0)) end,
    'salary_hidden', true)
$$;
revoke all on function private.hide_salary(jsonb) from public;

-- Bản của chủ: thêm "lãi ròng trước Lương" để hai vai cùng có ô này; giữ đủ các ô cũ.
create or replace function private.with_net_before_salary(f jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select f || jsonb_build_object(
    'net_before_salary', case when f->>'profit_after' is not null and f->>'general_expenses' is not null
                              then (f->>'profit_after')::bigint - ((f->>'general_expenses')::bigint - coalesce((f->>'salary_total')::bigint, 0)) end,
    'salary_hidden', false)
$$;
revoke all on function private.with_net_before_salary(jsonb) from public;

create or replace function public.hh86_so_lieu_thang(p_month date) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.has_role('owner') then
    return private.with_net_before_salary(private.month_figures(p_month)::jsonb)::json;
  elsif private.has_role('accountant') then
    return private.hide_salary(private.month_figures(p_month)::jsonb)::json;
  end if;
  raise exception 'HH86_OWNER_ONLY';
end $$;
revoke all on function public.hh86_so_lieu_thang(date) from public, anon;
grant execute on function public.hh86_so_lieu_thang(date) to authenticated;

-- 3. Các lần chốt tháng: chủ thấy đủ; kế toán thấy bản che Lương ----------------------------------------------------
create or replace function public.hh86_lan_chot_thang() returns setof json
language plpgsql stable security definer set search_path = '' as $$
declare owner boolean := private.has_role('owner');
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return query
    select (case when owner then private.with_net_before_salary(to_jsonb(c)) else private.hide_salary(to_jsonb(c)) end)::json
      from public.month_closes c order by c.month, c.id;
end $$;
revoke all on function public.hh86_lan_chot_thang() from public, anon;
grant execute on function public.hh86_lan_chot_thang() to authenticated;
comment on function public.hh86_lan_chot_thang() is
  'Các lần chốt, mở lại tháng. Chủ: đủ ô. Kế toán: chi phí chung không gồm Lương, lãi ròng trước Lương; không có tổng Lương, lãi ròng thật.';

-- 4. Nhật ký thay đổi cho chủ và kế toán ---------------------------------------------------------------------------
create or replace function public.hh86_nhat_ky(p_from timestamptz default null, p_to timestamptz default null,
                                               p_table text default null, p_actor uuid default null, p_limit integer default 500)
returns table (id bigint, table_name text, row_key text, action text, old_data jsonb, new_data jsonb, actor uuid, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare owner boolean := private.has_role('owner');
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  return query
    select a.id, a.table_name, a.row_key, a.action,
           case when not owner and a.table_name = 'month_closes' then a.old_data - 'general_expenses' - 'salary_total' - 'net' else a.old_data end,
           case when not owner and a.table_name = 'month_closes' then a.new_data - 'general_expenses' - 'salary_total' - 'net' else a.new_data end,
           a.actor, a.at
      from public.audit_log a
     where (p_from is null or a.at >= p_from) and (p_to is null or a.at < p_to)
       and (p_table is null or a.table_name = p_table) and (p_actor is null or a.actor = p_actor)
       and (owner or (
             a.table_name <> 'backup_log'
             and not (a.table_name = 'monthly_expenses'
                      and (private.is_salary_category((a.new_data ->> 'category_id')::bigint)
                           or private.is_salary_category((a.old_data ->> 'category_id')::bigint)))
           ))
     order by a.at desc, a.id desc
     limit greatest(1, least(coalesce(p_limit, 500), 5000));
end $$;
revoke all on function public.hh86_nhat_ky(timestamptz, timestamptz, text, uuid, integer) from public, anon;
grant execute on function public.hh86_nhat_ky(timestamptz, timestamptz, text, uuid, integer) to authenticated;
comment on function public.hh86_nhat_ky(timestamptz, timestamptz, text, uuid, integer) is
  'Nhật ký thay đổi (mới nhất trước). Chủ: đủ. Kế toán: bỏ chi phí nhóm Lương (theo loại hiện tại) và sao lưu; lần chốt tháng bỏ ô chi phí chung, Lương, lãi ròng.';
