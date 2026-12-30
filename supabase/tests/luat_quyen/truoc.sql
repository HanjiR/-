-- Chạy trên luật cũ: hàm so và bản chụp trước.
create table thu.kq (n serial, ten text, dat boolean, them text);
create function thu.ok(ten text, dat boolean, them text default '') returns void language sql as $$ insert into thu.kq (ten, dat, them) values (ten, coalesce(dat, false), them) $$;
create view thu.nguoi as select id, full_name as ten from public.profiles union all select '00000000-0000-0000-0000-0000000000ff', 'không có hồ sơ' union all select null, 'chưa đăng nhập (anon)' union all select null, 'phiên không mã người';
-- Mọi bảng, khung nhìn trong public: số dòng và dấu nội dung của MỌI dòng người đó đọc được. Chỉ lấy các cột vai đó được cấp quyền đọc (settings,
-- returned_goods có cột giấu, đọc cả dòng thì lỗi quyền và bài so sẽ không thấy gì); không cột nào được đọc thì ghi mã lỗi.
create function thu.doc(chi text default null) returns table (nguoi text, bang text, dong bigint, dau text) language plpgsql as $$
declare u record; b text; cot text;
begin
  for u in select * from thu.nguoi loop for b in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm') and (chi is null or relname = chi) loop
    perform set_config('request.jwt.claim.sub', coalesce(u.id::text, ''), true); nguoi := u.ten; bang := b; dong := null;
    if u.ten like '%(anon)' then set local role anon; else set local role authenticated; end if;
    select string_agg(quote_ident(attname), ', ' order by attnum) into cot from pg_attribute where attrelid = format('public.%I', b)::regclass and attnum > 0 and not attisdropped and has_column_privilege(current_user, attrelid, attnum, 'select');
    begin execute format('select count(*), md5(coalesce(string_agg(t::text, chr(10) order by t::text), '''')) from (select %s from public.%I) t', coalesce(cot, '*'), b) into dong, dau;
    exception when insufficient_privilege then dau := sqlstate; end;
    reset role; perform set_config('request.jwt.claim.sub', '', true); return next;
  end loop; end loop;
end $$;
create function thu.chup() returns table (loai text, ten text, nd text) language sql as $$
  select 'luật', tablename || '.' || policyname, concat_ws('|', schemaname, permissive, roles, cmd, qual, 'check', with_check) from pg_policies
  union all select 'hàm', p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner from pg_proc p where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'bảng', c.oid::regclass::text, concat_ws('|', c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.reloptions, c.relacl, c.relowner, case when c.relkind = 'v' then pg_get_viewdef(c.oid) end) from pg_class c where relnamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'cột', a.attrelid::regclass || '.' || a.attname, concat_ws('|', a.attnum, a.atttypid::regtype, a.attnotnull, a.attacl, a.attgenerated, pg_get_expr(d.adbin, d.adrelid)) from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and a.attnum > 0
  union all select 'trigger', tgrelid::regclass || '.' || tgname, pg_get_triggerdef(oid) || tgenabled::text from pg_trigger where not tgisinternal
  union all select 'ràng buộc', conrelid::regclass || '.' || conname, pg_get_constraintdef(oid) || convalidated::text from pg_constraint where connamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'schema', nspname, nspacl::text from pg_namespace where nspname in ('public', 'private')
  union all select 'quyền mặc định', oid::text, defaclacl::text from pg_default_acl $$;
create table thu.ds (bang text primary key, nhom int);
insert into thu.ds select b, 1 from unnest('{contacts,credit_releases,delivery_reversals,deposit_uses,orders,payments,promises,receivables,refunds,return_shippings,returned_goods,order_lines,order_adjustments,payment_allocations,balance_checks}'::text[]) b
  union all select b, 2 from unnest('{group_prices,settings,cash_checks,expense_categories,order_expenses,order_line_costs,product_costs,stock_lot_costs,stock_lots,stock_moves,stock_products,stock_reviews,supplier_items,supplier_moves,suppliers,audit_log,month_closes}'::text[]) b;
create table thu.doc_cu as select * from thu.doc(); create table thu.chup_cu as select * from thu.chup();
-- Bài so có đủ dữ liệu để thấy sai không.
select thu.ok('mười một hồ sơ (bảy vai, hai bán hàng, ba tài khoản khóa) và ba kiểu không có hồ sơ', (select count(*) = 14 and count(distinct nguoi) = 14 from (select distinct nguoi from thu.doc_cu) x) and (select count(distinct role) = 7 from public.profiles where is_active));
select thu.ok('32 bảng có luật sửa đều có dòng để chủ đọc', count(*) = 32, string_agg(d.bang, ', ') filter (where c.dong is null or c.dong = 0)) from thu.ds d join thu.doc_cu c on c.bang = d.bang and c.nguoi like 'Chủ%' and c.dong > 0;
select thu.ok('luật cũ: tài khoản khóa, trợ lý, người lạ, chưa đăng nhập không đọc được dòng nào ở mọi bảng', coalesce(sum(dong), 0) = 0, string_agg(nguoi || ' ' || bang, ', ') filter (where dong > 0)) from thu.doc_cu where nguoi ~ 'khóa|trợ lý|hồ sơ|anon|phiên';
select thu.ok('luật cũ, 15 bảng theo khách: hai bán hàng thấy khác nhau và không thấy hết', count(*) = 15, string_agg(d.bang, ', ')) from thu.ds d join thu.doc_cu a on a.bang = d.bang and a.nguoi = 'bán hàng 1' join thu.doc_cu b on b.bang = d.bang and b.nguoi = 'bán hàng 2' join thu.doc_cu c on c.bang = d.bang and c.nguoi like 'Chủ%'
  where d.nhom = 1 and a.dong > 0 and b.dong > 0 and a.dau <> b.dau and a.dong + b.dong < c.dong;
-- Số lần gọi hàm quyền khi chủ đọc bảng dòng đơn.
create function thu.lan_goi(b text) returns bigint language plpgsql as $$ declare n bigint; m bigint; begin
  select coalesce(sum(calls), 0) into n from pg_stat_xact_user_functions where funcname in ('can_see_order', 'can_see_customer', 'can_see_line', 'can_see_receivable', 'has_role');
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true); set local role authenticated; execute format('select count(*) from public.%I', b) into m; reset role;
  select coalesce(sum(calls), 0) - n into n from pg_stat_xact_user_functions where funcname in ('can_see_order', 'can_see_customer', 'can_see_line', 'can_see_receivable', 'has_role'); return n; end $$;
set track_functions = 'all';
select thu.ok('luật cũ hỏi quyền ở từng dòng (cách đếm đúng)', count(*) = 32 and bool_and(n >= c.dong), string_agg(bang || ' ' || n || '/' || c.dong, ', ') filter (where n < c.dong)) from (select bang, thu.lan_goi(bang) n from thu.ds) x join thu.doc_cu c using (bang) where c.nguoi like 'Chủ%';
begin;
