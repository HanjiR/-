-- Quyền từng vai sau khi gộp kho + NCC + chăm khách (24/12/2026). Chạy qua chay.sh, sau du_lieu.sql + du_lieu_kho.sql của tu_kiem.
-- Quét mọi bảng, view và mọi hàm public đang có trong cơ sở dữ liệu, nên bảng hay hàm thêm sau này cũng tự bị kiểm.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'troly@vidu.test'), ('00000000-0000-0000-0000-0000000000f2', 'banhang@vidu.test'), ('00000000-0000-0000-0000-0000000000f3', 'ketoan@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-0000000000f1', 'Trợ lý (giả)', 'assistant'), ('00000000-0000-0000-0000-0000000000f2', 'Bán hàng (giả)', 'sales'), ('00000000-0000-0000-0000-0000000000f3', 'Kế toán (giả)', 'accountant');
-- Mọi khách, đơn giao cho người bán hàng này: thấy được nhiều nhất có thể rồi mới tìm dấu vết giá vốn. Công tắc trợ lý đang bật.
begin; set local session_replication_role = replica;
update public.customers set owner_id = '00000000-0000-0000-0000-0000000000f2'; update public.settings set care_share_on = true; commit;

create table t.kq (n serial, ten text, dat boolean, them text);
create function t.ok(p text, d boolean, x text default null) returns void language sql as $$ insert into t.kq (ten, dat, them) values (p, coalesce(d, false), left(x, 600)) $$;
create function t.vao(uid text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true); if uid is null then set local role anon; else set local role authenticated; end if; end $$;
-- Chạy một câu với một vai, trả chữ kết quả hoặc 'LỖI …'; mọi thay đổi bị hủy.
create function t.thu(uid text, cau text) returns text language plpgsql as $$
declare r text; begin
  begin perform t.vao(uid); execute cau into r; raise exception using errcode = 'ZZ001', message = coalesce(r, '(rỗng)');
  exception when sqlstate 'ZZ001' then r := sqlerrm; when others then r := 'LỖI ' || sqlerrm; end;
  return r; end $$;
-- Mọi cách gọi một hàm với tham số thật: mã đơn, sản phẩm, lô, NCC, khách lấy từ dữ liệu; loại khác một giá trị hợp lý.
create function t.cach_goi(f oid) returns setof text language plpgsql as $$
declare p record; ds text[] := array['']; gt text[]; moi text[]; a text; g text; begin
  for p in select x.ty, coalesce(pr.proargnames[x.i], '') ten, x.i from pg_proc pr, unnest(pr.proargtypes::oid[]) with ordinality x(ty, i) where pr.oid = f order by x.i loop
    gt := case when p.ten = 'p_order' then (select array_agg(quote_literal(id) || '::uuid') from public.orders)
      when p.ten = 'p_sku' or p.ten in ('p_from', 'p_to') and p.ty = 'text'::regtype then (select array_agg(quote_literal(sku) || '::text') from public.stock_products)
      when p.ten = 'p_supplier' then (select array_agg(quote_literal(id) || '::uuid') from public.suppliers)
      when p.ten = 'p_lot' then (select array_agg(quote_literal(id) || '::uuid') from public.stock_lots)
      when p.ten = 'p_customer' then (select array_agg(quote_literal(id) || '::uuid') from public.customers)
      when p.ty = 'uuid'::regtype then array['gen_random_uuid()']
      when p.ty = 'boolean'::regtype then array['true']
      when p.ty = 'date'::regtype then array['date_trunc(''month'', private.vn_today())::date']
      when p.ty = any (array['numeric', 'bigint', 'integer']::regtype[]) then array['1::' || format_type(p.ty, null)]
      when p.ty = 'text'::regtype then array['''Giả''::text']
      else array['null::' || format_type(p.ty, null)] end;
    moi := '{}';
    foreach a in array ds loop foreach g in array gt loop moi := moi || (a || case when a = '' then '' else ', ' end || g); exit when cardinality(moi) >= 60; end loop; exit when cardinality(moi) >= 60; end loop;
    ds := moi;
  end loop;
  foreach a in array ds loop return next format('select coalesce(string_agg(x::text, chr(10)), '''') from %s(%s) x', f::regproc, a); end loop;
end $$;

-- Dấu vết: giá vốn (các số chỉ dùng làm giá vốn), giá trị kho, tên nhà cung cấp, người cho vay, mã lô, mã NCC, tên trường.
create table t.dau (kieu text, chu text);
insert into t.dau select 'giá vốn', '\m' || c || '\M' from (select distinct unit_cost::text c from public.stock_lot_costs union select distinct unit_cost::text from public.order_line_costs union select distinct cost::text from public.product_costs) x
  where c not in (select unit_price::text from public.order_lines union select unit_price::text from public.order_adjustments where unit_price is not null) and length(c) >= 5;
insert into t.dau select 'NCC', name from public.suppliers union select 'NCC', id::text from public.suppliers union select 'lô', id::text from public.stock_lots union select 'người cho vay', 'Quán giả'
  union select 'tên trường', '(cost|gia_von|von|lot|supplier|ncc)"? ?:';
do $$ begin perform t.ok('Có đủ dấu vết để tìm', (select count(*) from t.dau where kieu = 'giá vốn') >= 8 and (select count(*) from t.dau where kieu = 'lô') >= 5 and (select count(*) from t.dau where kieu = 'NCC') >= 4, (select string_agg(chu, ' ') from t.dau)); end $$;

create table t.quet (vai text, loai text, ten text, kq text);
do $$ declare v record; b record; f record; c text; r text; begin
  for v in select * from (values ('trợ lý', '00000000-0000-0000-0000-0000000000f1'), ('bán hàng', '00000000-0000-0000-0000-0000000000f2'), ('kế toán', '00000000-0000-0000-0000-0000000000f3'),
      ('chủ', '00000000-0000-0000-0000-00000000000a'), ('người lạ', '00000000-0000-0000-0000-0000000000ff'), ('chưa đăng nhập', null)) x(vai, uid) loop
    for b in select c.oid::regclass::text ten from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p') loop
      insert into t.quet values (v.vai, 'bảng', b.ten, t.thu(v.uid, format('select string_agg(x::text, chr(10)) from %s x', b.ten)));
      insert into t.quet values (v.vai, 'cột', b.ten, (select string_agg(a.attname || '=' || t.thu(v.uid, format('select string_agg(distinct x.%I::text, '' '') from %s x', a.attname, b.ten)), chr(10))
        from pg_attribute a where a.attrelid = b.ten::regclass and a.attnum > 0 and not a.attisdropped));
    end loop;
    for f in select p.oid, p.proname::text ten from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype loop
      for c in select * from t.cach_goi(f.oid) loop insert into t.quet values (v.vai, 'hàm', f.ten, t.thu(v.uid, c)); end loop;
    end loop;
  end loop; end $$;

do $$ declare x text; n int; begin
  -- Bài thử tự chứng minh là tìm được: chủ, kế toán đọc ra đủ dấu vết.
  perform t.ok('Chủ đọc được: tìm ra mọi loại dấu vết', (select count(distinct d.kieu) from t.dau d where exists (select 1 from t.quet q where q.vai = 'chủ' and q.kq ~ d.chu)) = 5);
  perform t.ok('Kế toán đọc được giá vốn, NCC', (select count(distinct d.kieu) from t.dau d where exists (select 1 from t.quet q where q.vai = 'kế toán' and q.kq ~ d.chu)) >= 4);
  -- Bán hàng: đọc được đơn, tồn, còn bán được, nhưng không dấu vết nào ở bất cứ bảng, cột, hàm nào.
  select string_agg(distinct q.loai || ' ' || q.ten || ' [' || d.kieu || ']', ', ') into x from t.quet q join t.dau d on q.kq ~ d.chu where q.vai = 'bán hàng' and q.kq not like 'LỖI %';
  perform t.ok('Bán hàng: không bảng, cột, hàm nào lộ giá vốn, lô, NCC', x is null, x);
  perform t.ok('Bán hàng: vẫn đọc được đơn của mình', exists (select 1 from t.quet where vai = 'bán hàng' and loai = 'bảng' and ten = 'orders' and length(kq) > 200 and kq not like 'LỖI %'));
  perform t.ok('Bán hàng: xem được tồn và còn bán được', (select count(*) from t.quet where vai = 'bán hàng' and ten in ('hh86_kho_ton', 'hh86_kho_con_ban') and kq like '%T-1%') = 2);
  select string_agg(distinct ten, ', ') into x from t.quet where vai = 'bán hàng' and ten ~ 'hh86_(kho|ncc)_' and ten not in ('hh86_kho_ton', 'hh86_kho_con_ban') and kq not like 'LỖI %HH86_NOT_ALLOWED%';
  perform t.ok('Bán hàng: mọi hàm kho, NCC khác đều từ chối', x is null, x);
  -- Trợ lý, người lạ, chưa đăng nhập.
  foreach x in array array['trợ lý', 'người lạ', 'chưa đăng nhập'] loop
    perform t.ok(x || ': mọi hàm kho, NCC đều từ chối', not exists (select 1 from t.quet where vai = x and ten ~ 'hh86_(kho|ncc)_' and kq !~ '^LỖI .*(HH86_NOT_ALLOWED|permission denied)')
      and (select count(distinct ten) from t.quet where vai = x and ten ~ 'hh86_(kho|ncc)_') >= 25, (select string_agg(distinct ten || ': ' || left(kq, 60), ', ') from t.quet where vai = x and ten ~ 'hh86_(kho|ncc)_' and kq !~ '^LỖI .*(HH86_NOT_ALLOWED|permission denied)'));
    perform t.ok(x || ': không đọc được dòng nào của kho, NCC, giá vốn, đơn, tiền', not exists (select 1 from t.quet where vai = x and loai = 'bảng' and ten ~ 'stock_|supplier|cost|order|payment|receivable|expense|customer|refund|deposit|credit|audit|backup'
      and kq <> '(rỗng)' and kq not like 'LỖI %permission denied%'), (select string_agg(ten || ': ' || left(kq, 60), ', ') from t.quet where vai = x and loai = 'bảng' and ten ~ 'stock_|supplier|cost|order|payment|receivable|expense|customer|refund|deposit|credit|audit|backup' and kq <> '(rỗng)' and kq not like 'LỖI %permission denied%'));
    perform t.ok(x || ': không dấu vết giá vốn, lô, NCC ở đâu cả', not exists (select 1 from t.quet q join t.dau d on q.kq ~ d.chu where q.vai = x and q.kq not like 'LỖI %'), (select string_agg(distinct q.ten || ' [' || d.kieu || ']', ', ') from t.quet q join t.dau d on q.kq ~ d.chu where q.vai = x and q.kq not like 'LỖI %'));
  end loop;
  select string_agg(ten || ' = ' || left(kq, 50), ', ' order by ten) into x from (select distinct ten, kq from t.quet where vai = 'trợ lý' and loai = 'bảng' and kq <> '(rỗng)' and kq not like 'LỖI %') y;
  perform t.ok('Trợ lý: bảng duy nhất đọc được là hồ sơ của chính mình', (select count(distinct ten) from t.quet where vai = 'trợ lý' and loai = 'bảng' and kq <> '(rỗng)' and kq not like 'LỖI %' and ten <> 'profiles') = 0, x);
  -- Không ai ghi thẳng bảng kho, NCC, kể cả chủ: chỉ qua hàm.
  select string_agg(vai || ' ' || ten || ' ' || cach, ', ') into x from (select v.vai, b.ten, c.cach, t.thu(v.uid, c.cau) kq
    from (values ('trợ lý', '00000000-0000-0000-0000-0000000000f1'), ('bán hàng', '00000000-0000-0000-0000-0000000000f2'), ('kế toán', '00000000-0000-0000-0000-0000000000f3'), ('chủ', '00000000-0000-0000-0000-00000000000a')) v(vai, uid)
    cross join (select oid::regclass::text ten, relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname ~ '^(stock_|supplier)') b
    cross join lateral (values ('sửa', format('with x as (update %s set created_at = created_at returning 1) select count(*) from x', b.ten)), ('xóa', format('with x as (delete from %s returning 1) select count(*) from x', b.ten)),
      ('thêm', format('with x as (insert into %s default values returning 1) select count(*) from x', b.ten))) c(cach, cau)) y where kq not like 'LỖI %permission denied%';
  perform t.ok('Không vai nào ghi thẳng bảng kho, NCC', x is null, x);
  -- (Bộ đếm số tự tăng của mọi bảng, cũ và mới, còn quyền mặc định của Supabase; Data API không gọi được, ghi ở plan.md 24/12/2026.)
  -- Quyền đang cấp trên các bảng mới: người đăng nhập nhiều nhất là SELECT (rồi còn quyền dòng), chưa đăng nhập không có gì.
  select string_agg(c.relname || ': ' || r.rolname || ' ' || a.privilege_type, ', ') into x from pg_class c, aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee
   where c.relnamespace = 'public'::regnamespace and c.relkind <> 'S' and c.relname ~ '^(stock_|supplier|contact_shares|assistant_)' and (a.grantee = 0 or r.rolname = 'anon' or r.rolname = 'authenticated' and a.privilege_type <> 'SELECT');
  perform t.ok('Bảng kho, NCC, chăm khách: không cấp thừa quyền nào', x is null, x);
end $$;
select case when dat then 'ĐẠT   ' else 'TRƯỢT ' end || ten || case when dat then '' else ' ' || coalesce(them, '') end from t.kq order by n;
