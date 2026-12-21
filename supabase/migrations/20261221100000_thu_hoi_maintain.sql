-- HH86 Food — Thu hồi quyền MAINTAIN của anon và authenticated trên mọi bảng trong schema public.
-- Chủ yêu cầu 19/12/2026, sau khi so bản "HH86 chính thức" (65/65 migration) với bản dựng từ repo.
--
-- Vì sao: từ PostgreSQL 17 có thêm quyền MAINTAIN (cho chạy VACUUM, ANALYZE, REINDEX, CLUSTER, REFRESH MATERIALIZED VIEW,
-- LOCK TABLE). Quyền mặc định của Supabase cấp quyền này cho anon và authenticated trên bảng mới. Các migration cũ chỉ cấp
-- và thu hồi quyền đọc/ghi, nên 13 bảng thêm sau Bước 0 (lần liên hệ, hoàn tiền, cước gửi/hoàn…) còn MAINTAIN.
-- Quyền này không cho đọc hay ghi dữ liệu và không gọi được qua Data API, nhưng app không cần nó, nên thu hồi.
--
-- Chỉ THU HỒI, không cấp thêm gì. Quyền đọc/ghi hiện có giữ nguyên. Không đổi bảng, không đổi dữ liệu.
-- Thu hồi cả trong quyền mặc định của vai trò postgres ở schema public, để bảng tạo sau này không tự có lại MAINTAIN.
-- PostgreSQL 16 trở về trước không có quyền MAINTAIN (cụm thử tạm của repo chạy bản 16): khi đó migration không làm gì.
-- Bài thử: supabase/tests/quyen_maintain_kiem_thu.sql.

do $$
declare
  r record;
begin
  if current_setting('server_version_num')::int < 170000 then
    raise notice 'PostgreSQL dưới 17: không có quyền MAINTAIN, bỏ qua.';
    return;
  end if;

  for r in
    select c.oid, c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p', 'v', 'm', 'f')
     order by c.relname
  loop
    execute format('revoke maintain on table public.%I from anon, authenticated', r.relname);
  end loop;

  -- Quyền mặc định cho bảng do postgres tạo sau này (vai trò chạy migration). Chỉ thu hồi.
  if exists (select 1 from pg_roles where rolname = 'postgres') then
    execute 'alter default privileges for role postgres in schema public revoke maintain on tables from anon, authenticated';
  end if;
end $$;
