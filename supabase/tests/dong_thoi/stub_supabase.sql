-- Giả lập phần Supabase tối thiểu để chạy migrations và bộ thử trên máy làm việc.
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; end if; end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.role() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;
-- Chỉ cho bài thử (26/12/2026): đơn, số còn vay như app đang hiện, để gọi hh86_kho_giao_thang (p_seen) và hh86_kho_chuyen_mua (p_con) như app gọi.
create schema thu;
create function thu.thay(p_order uuid) returns jsonb language plpgsql security definer as $$ begin return (select jsonb_build_object('total', o.grand_total, 'lines',
  (select jsonb_agg(jsonb_build_object('line_id', l.id, 'sku', l.sku, 'qty', l.qty_ordered, 'price', l.unit_price, 'kho', exists (select 1 from public.stock_products s where s.sku = l.sku)) order by l.id) from public.order_lines l where l.order_id = o.id and l.removed_at is null)) from public.orders o where o.id = p_order); end $$;
create function thu.con(p_lot uuid) returns numeric language plpgsql security definer as $$ begin return private.stock_borrow_left(p_lot); end $$;
grant usage on schema thu to public;
