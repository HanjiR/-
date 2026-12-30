commit;
-- 1. Cấu trúc
select thu.ok('đúng 32 luật định sửa khác trước, mọi luật, hàm, bảng, cột, quyền, trigger còn lại y như cũ',
  (select count(*) = 32 and bool_and(coalesce(a.loai, b.loai) = 'luật' and a.nd is not null and b.nd is not null and a.ten in (select bang || '.' || bang || '_select' from thu.ds)) from thu.chup_cu a full join thu.chup() b using (loai, ten) where a.nd is distinct from b.nd),
  (select string_agg(loai || ' ' || ten, ', ') from thu.chup_cu a full join thu.chup() b using (loai, ten) where a.nd is distinct from b.nd and ten not in (select bang || '.' || bang || '_select' from thu.ds)));
select thu.ok('32 luật đó chỉ khác biểu thức USING', count(*) = 32) from thu.chup_cu a join thu.chup() b using (loai, ten) join thu.ds d on ten = d.bang || '.' || d.bang || '_select'
  where loai = 'luật' and a.nd <> b.nd and a.nd like 'public|PERMISSIVE|{authenticated}|SELECT|%|check' and b.nd like 'public|PERMISSIVE|{authenticated}|SELECT|%|check';
-- 2. Từng người, từng bảng
create table thu.doc_moi as select * from thu.doc();
create function thu.khac(chi text default null) returns bigint language sql as $$ select count(*) from (select * from thu.doc_cu where chi is null or bang = chi) a full join thu.doc(chi) b using (nguoi, bang) where (a.dong, a.dau) is distinct from (b.dong, b.dau) $$;
select thu.ok('từng người × từng bảng, khung nhìn: ' || count(*) || ' cặp đọc được y như cũ (' || count(*) filter (where a.dong > 0) || ' cặp có dòng)', count(*) = 14 * (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')) and bool_and((a.dong, a.dau) is not distinct from (b.dong, b.dau)),
  string_agg(nguoi || ' ' || bang, ', ') filter (where (a.dong, a.dau) is distinct from (b.dong, b.dau))) from thu.doc_cu a full join thu.doc_moi b using (nguoi, bang);
select thu.ok('chủ đọc 32 bảng: số lần hỏi quyền không tăng theo số dòng (nhiều nhất 2 lần mỗi câu)', count(*) = 32 and max(n) <= 2, string_agg(bang || ' ' || n, ', ') filter (where n > 2)) from (select bang, thu.lan_goi(bang) n from thu.ds) x;
-- 3. Ca phá: viết sai một luật thì phép so phải thấy. Mỗi ca quay lui ngay.
create function thu.pha(b text, bieu text) returns bigint language plpgsql as $$ declare n bigint; begin
  begin execute format('alter policy %I on public.%I using (%s)', b || '_select', b, bieu); n := thu.khac(b); raise exception 'quay lui' using errcode = 'P0099'; exception when sqlstate 'P0099' then return n; end; end $$;
select thu.ok('ca phá, 32 luật mở cho mọi người: bài so thấy đủ 32', count(*) = 32 and bool_and(n > 0), string_agg(bang, ', ') filter (where n = 0)) from (select bang, thu.pha(bang, 'true') n from thu.ds) x;
select thu.ok('ca phá, 32 luật đóng hết: thấy đủ 32', count(*) = 32 and bool_and(n > 0), string_agg(bang, ', ') filter (where n = 0)) from (select bang, thu.pha(bang, 'false') n from thu.ds) x;
select thu.ok('ca phá, 15 luật theo khách ghi nhầm bán hàng vào vế xem hết: thấy đủ 15', count(*) = 15 and bool_and(n > 0), string_agg(bang, ', ') filter (where n = 0)) from (select bang, thu.pha(bang, '(select private.has_role(''owner'', ''accountant'', ''sales''))') n from thu.ds where nhom = 1) x;
select thu.ok('ca phá, 15 luật theo khách bỏ mất vế xét từng khách: thấy đủ 15', count(*) = 15 and bool_and(n > 0), string_agg(bang, ', ') filter (where n = 0)) from (select bang, thu.pha(bang, '(select private.has_role(''owner'', ''accountant''))') n from thu.ds where nhom = 1) x;
select thu.ok('ca phá, 32 luật bỏ quên kế toán: chỉ hai luật vốn của riêng chủ là không khác', count(*) filter (where n > 0) = 30 and string_agg(bang, ',' order by bang) filter (where n = 0) = 'audit_log,month_closes', string_agg(bang, ', ') filter (where n = 0)) from (select bang, thu.pha(bang, '(select private.has_role(''owner''))') n from thu.ds) x;
select thu.ok('ca phá, nhật ký và chốt tháng mở thêm cho kế toán: thấy đủ 2', count(*) = 2 and bool_and(n > 0)) from (select thu.pha(bang, '(select private.has_role(''owner'', ''accountant''))') n from thu.ds where bang in ('audit_log', 'month_closes')) x;
select thu.ok('ca phá, 32 luật mở cho ba tài khoản bị khóa: thấy đủ 32', count(*) = 32 and bool_and(n > 0), string_agg(bang, ', ') filter (where n = 0)) from (select bang, thu.pha(bang, 'auth.uid() in (''00000000-0000-0000-0000-0000000000b8'', ''00000000-0000-0000-0000-0000000000b9'', ''00000000-0000-0000-0000-0000000000ba'') or ' || (select qual from pg_policies where tablename = bang and policyname = bang || '_select')) n from thu.ds) x;
create function thu.pha_khac() returns bigint language plpgsql as $$ declare n bigint; begin
  begin alter policy orders_update on public.orders using (private.has_role('owner')); select count(*) into n from thu.chup_cu a full join thu.chup() b using (loai, ten) where a.nd is distinct from b.nd; raise exception 'quay lui' using errcode = 'P0099'; exception when sqlstate 'P0099' then return n; end; end $$;
select thu.ok('ca phá, sửa lây sang một luật ghi: phép so cấu trúc thấy (33 thay vì 32)', thu.pha_khac() = 33);
select thu.ok('sau các ca phá, luật vẫn đúng bản mới', thu.khac() = 0);
