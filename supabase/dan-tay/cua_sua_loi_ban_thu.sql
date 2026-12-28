-- CHỈ DÀNH CHO BẢN THỬ (project dvqauolygeecxtdzzcqy, dữ liệu giả). Thêm bốn chỗ sửa của cửa kế hoạch và đơn nháp (Codex soát 28/12/2026). Công tắc mặc định TẮT.
-- CHƯA ĐƯỢC DÁN: chỉ dán khi chủ đã gõ "duyệt" riêng cho đúng tệp này. Cách làm và cách đọc kết quả: cua_sua_loi.md.
-- Thứ tự: tệp này trước, app mới sau.
-- Cách làm: chép NGUYÊN tệp, dán vào SQL Editor của project bản thử (một tab mới, còn trống), vai "postgres", bấm Run một lần.
-- Không sửa, không xóa dòng dữ liệu nào đang có.
-- Nhầm máy chủ, chạy lần hai, hoặc lỗi giữa chừng: tự dừng, cả tệp không đổi gì.
-- TỆP DO MÁY DỰNG, KHÔNG sửa tay. Dựng lại: bash supabase/tests/dan_tay_cua/chay.sh --ghi
begin;
set local lock_timeout = '10s';
create temp table hh86_len_mig (so text primary key, ten text not null, noi_dung text not null, da_co boolean) on commit drop;
create temp table hh86_len_cot (bang text, cot text) on commit drop;
create temp table hh86_len_dong (bang text, ma text) on commit drop;

-- Các migration, nguyên văn từng chữ như supabase/migrations.
insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('20261229250000', 'cua_ke_hoach_sua_loi', $hh86_mig$-- Sửa bốn chỗ của cửa kế hoạch và đơn nháp (28/12/2026; Codex soát 8d30031..4e4cc88). Chưa chạy lên đâu.
-- 20261229100000 và 20261229200000 đã dán lên bản thử nên giữ nguyên; tệp này chỉ thay hàm. Không bảng, không cột, không đổi dữ liệu, không mở thêm quyền.
-- Hàm dài thì thay đúng đoạn cần sửa trong bản ĐANG CÓ; không thấy đúng một chỗ thì dừng, không đổi gì.

-- 1. C01: gửi nháp phải ra đúng MỘT khách ------------------------------------------------------------------------------------
-- Trước đây bỏ dấu gạch rồi lấy dòng đầu, nên có cả KH0201 và KH-0201 thì nháp vào nhầm khách. Nay mã đúng nguyên văn thì lấy đúng khách đó;
-- không thì mới so bỏ gạch hoặc tên gọi tắt, từ hai khách trở lên thì trả lỗi 'nhieu_khach', không ghi, không tự chọn.
do $$
declare d text; m text; cu constant text := '    select k.id into cid from private.ke_hoach_khach() k
     where upper(replace(k.ma, ''-'', '''')) = upper(replace(p_khach, ''-'', '''')) or private.cs_bo_dau(k.ten_goi) = private.cs_bo_dau(p_khach) order by k.ma nulls last limit 1;
    if cid is null then tu_choi := ''khong_thay''; end if;';
begin
  select replace(pg_get_functiondef('public.hh86_ke_hoach_gui_don(uuid, text, jsonb, text, date, text, bigint, boolean)'::regprocedure), chr(13), '') into d;
  if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ chọn khách'; end if;
  m := replace(d, cu, '    select k.id into cid from private.ke_hoach_khach() k where k.ma = upper(p_khach);
    if cid is null then
      select case when count(*) = 1 then min(k.id::text)::uuid end, case count(*) when 0 then ''khong_thay'' when 1 then null else ''nhieu_khach'' end into cid, tu_choi from private.ke_hoach_khach() k
       where upper(replace(k.ma, ''-'', '''')) = upper(replace(p_khach, ''-'', '''')) or private.cs_bo_dau(k.ten_goi) = private.cs_bo_dau(p_khach);
    end if;');
  execute m;
end $$;

-- 2. C02: nội dung đơn nháp chỉ chủ thấy --------------------------------------------------------------------------------------
-- Bảng nháp đã khóa với mọi vai trò, nhưng trigger nhật ký chép nội dung (câu chủ nói, ghi chú, giá) sang audit_log và kế toán đọc được qua hàm này.
-- Bảng khác thêm từ 20261229100000: plan_calls không ghi vào audit_log.
do $$
declare d text; m text; cu constant text := 'a.table_name <> ''backup_log''';
begin
  select replace(pg_get_functiondef('public.hh86_nhat_ky(timestamptz, timestamptz, text, uuid, integer)'::regprocedure), chr(13), '') into d;
  if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ lọc nhật ký'; end if;
  m := replace(d, cu, 'a.table_name not in (''backup_log'', ''order_drafts'')');
  execute m;
end $$;
comment on function public.hh86_nhat_ky(timestamptz, timestamptz, text, uuid, integer) is
  'Nhật ký thay đổi (mới nhất trước). Chủ: đủ. Kế toán: bỏ chi phí nhóm Lương (theo loại hiện tại), sao lưu và đơn nháp của Agent; lần chốt tháng bỏ ô chi phí chung, Lương, lãi ròng.';

-- 3. C04: tên gọi tắt trùng tên thật, hiện tại hay TỪNG dùng, thì không đưa ra ngoài --------------------------------------------------
-- Tên cũ lấy từ nhật ký thay đổi của chính khách đó. So bỏ dấu, bỏ hoa thường, bỏ khoảng trắng và dấu câu như lúc chủ đặt tên gọi tắt.
-- Dùng ở cả ba nơi trả tên gọi tắt: đọc số, đơn nháp, chăm khách. Nhật ký từng bị xóa (bản thử) thì không còn tên cũ để so.
create function private.ten_goi_ra_ngoai(p_id uuid, p_goi text, p_ten text) returns text
language sql stable security definer set search_path = '' as $$
  with g as (select regexp_replace(private.cs_bo_dau(p_goi), '[^a-z0-9]', '', 'g') as goi)
  select p_goi from g
   where g.goi <> regexp_replace(private.cs_bo_dau(p_ten), '[^a-z0-9]', '', 'g')
     and not exists (select 1 from public.audit_log a cross join lateral (values (a.old_data ->> 'name'), (a.new_data ->> 'name')) t(ten)
                      where a.table_name = 'customers' and a.row_key = p_id::text and regexp_replace(private.cs_bo_dau(t.ten), '[^a-z0-9]', '', 'g') = g.goi)
$$;
revoke all on function private.ten_goi_ra_ngoai(uuid, text, text) from public, anon, authenticated;
do $$
declare d text; f regprocedure; cu constant text := 'case when private.cs_bo_dau(btrim(c.nickname)) <> private.cs_bo_dau(btrim(c.name)) then c.nickname end';
begin
  foreach f in array array['private.ke_hoach_so()', 'private.ke_hoach_khach()', 'private.tro_ly_khach()']::regprocedure[] loop
    select replace(pg_get_functiondef(f), chr(13), '') into d;
    if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ che tên gọi tắt ở %', f; end if;
    execute replace(d, cu, 'private.ten_goi_ra_ngoai(c.id, c.nickname, c.name)');
  end loop;
end $$;

-- 4. Số đơn đã giao trong tháng: đơn khách trả lại hết, hoặc giao thiếu hết, thì không đếm (chủ chọn "Bỏ ra" 27/12/2026) ------------------
-- Như returnedAll trong app/js/logic.js: có dòng hàng mà không món nào còn số lượng sau điều chỉnh đã duyệt. Đơn không có dòng nào thì vẫn đếm.
-- Chỉ số của cửa. private.month_figures (chốt tháng) giữ nguyên; tiền, kg, lãi giữ nguyên.
do $$
declare d text; m text; cu constant text := '''so_don'', f->''orders_count''';
begin
  select replace(pg_get_functiondef('private.ke_hoach_so()'::regprocedure), chr(13), '') into d;
  if (length(d) - length(replace(d, cu, ''))) <> length(cu) then raise exception 'HH86_CUA: không tìm thấy đúng một chỗ đếm đơn'; end if;
  m := replace(d, cu, '''so_don'', (select count(*) from giao g where not exists (select 1 from public.order_lines l where l.order_id = g.id and l.removed_at is null)
                  or exists (select 1 from (select l.id, l.sku, l.qty_ordered as q from public.order_lines l where l.order_id = g.id and l.removed_at is null
                                            union all select l.id, a.sku, a.qty_change from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = g.id and l.removed_at is null and a.status = ''approved'') x
                              group by x.id, x.sku having sum(x.q) > 0))');
  execute m;
end $$;
$hh86_mig$);

do $len$
declare
  ma_ban_thu   constant text := '7709921036448056681';   -- mã máy chủ của bản thử, cùng số với supabase/nhap-so/xoa_ban_thu.sql
  ma_ban_chinh constant text := '7720368535670470033';   -- mã máy chủ của bản chính
  ma_day  text := (select system_identifier::text from pg_control_system());
  -- Hàm đang có mà migration sẽ thay: mã băm được phép trước khi áp (5 hàm).
  ham_truoc constant jsonb := '{"hh86_ke_hoach_gui_don(uuid,text,jsonb,text,date,text,bigint,boolean)":["ae3bb8fb334ec64301c849b536647978","3467bcd2430468f1f76367dd58b68792"],"hh86_nhat_ky(timestamp with time zone,timestamp with time zone,text,uuid,integer)":["b9764577402ff6135fee2cd99cb52727","cc5a3427bfbe102e82e5600a0f6dcce5"],"private.ke_hoach_khach()":["f6dba42d5a5b5d07823c8c612e3866a0","7ad6314947aee52ec47e1defb304a0cf"],"private.ke_hoach_so()":["7629a2529dd9c812200c36a2d19b2820","4b9f458b81bd6939cb2d82cbd0fbcf5a"],"private.tro_ly_khach()":["fd63d26591f78c30eee7fdf4a5032cbd","208182d94a4debf6503f47cf7f530dc1"]}';
  -- Mọi hàm mới hoặc đã đổi: mã băm phải có sau khi áp (6 hàm).
  ham_sau constant jsonb := '{"hh86_ke_hoach_gui_don(uuid,text,jsonb,text,date,text,bigint,boolean)":"3467bcd2430468f1f76367dd58b68792","hh86_nhat_ky(timestamp with time zone,timestamp with time zone,text,uuid,integer)":"cc5a3427bfbe102e82e5600a0f6dcce5","private.ke_hoach_khach()":"7ad6314947aee52ec47e1defb304a0cf","private.ke_hoach_so()":"4b9f458b81bd6939cb2d82cbd0fbcf5a","private.ten_goi_ra_ngoai(uuid,text,text)":"8bebe8bf90986f746b105c6b79e1ffd9","private.tro_ly_khach()":"208182d94a4debf6503f47cf7f530dc1"}';
  -- Bảng đang có được migration thêm dòng (vai trò, cài đặt, nhật ký…). Bảng khác không được thêm, sửa, mất dòng nào.
  duoc_them constant text[] := '{}';
  la text; b record; m record; so_moi int := 0; so_cu int := 0; truoc jsonb; sau jsonb; kiem0 jsonb; kiem1 jsonb; bo text[]; mat bigint; them bigint;
begin
  if ma_day is distinct from ma_ban_thu then
    raise exception 'HH86_LEN_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử%. Đã dừng, chưa đổi gì.', case when ma_day = ma_ban_chinh then ', ĐÂY LÀ BẢN CHÍNH' else '' end;
  end if;
  if current_user <> 'postgres' then
    raise exception 'HH86_LEN_SAI_VAI: hãy chọn vai "postgres" trong SQL Editor rồi chạy lại. Đã dừng, chưa đổi gì.';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise exception 'HH86_LEN_KHONG_CO_SO: không thấy sổ migration. Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  select string_agg(x, ', ' order by x) into la from unnest('{20261204144726,20261204144731,20261204144735,20261204145614,20261204190000,20261205100000,20261205120000,20261205140000,20261205160000,20261205170000,20261205180000,20261205190000,20261206100000,20261206120000,20261206140000,20261206160000,20261206180000,20261206200000,20261206220000,20261206230000,20261207000000,20261207100000,20261207120000,20261207140000,20261211100000,20261214100000,20261214200000,20261214300000,20261214400000,20261214500000,20261214600000,20261214700000,20261214800000,20261214900000,20261214950000,20261214960000,20261214970000,20261214980000,20261215100000,20261215200000,20261215300000,20261216100000,20261216200000,20261216300000,20261216400000,20261216500000,20261216600000,20261216700000,20261216800000,20261216900000,20261217100000,20261218100000,20261218200000,20261218300000,20261218400000,20261218500000,20261218700000,20261218800000,20261218900000,20261219100000,20261219200000,20261219300000,20261219400000,20261220100000,20261220200000,20261222100000,20261222200000,20261222300000,20261222400000,20261222500000,20261222600000,20261222650000,20261222700000,20261222800000,20261222900000,20261222950000,20261222980000,20261223100000,20261224100000,20261224200000,20261224300000,20261224400000,20261225100000,20261225200000,20261225300000,20261225400000,20261226100000,20261227100000,20261227200000,20261227300000,20261228000000,20261228100000,20261228200000,20261228250000,20261228300000,20261228350000,20261228400000,20261228410000,20261228420000,20261228450000,20261228460000,20261228470000,20261229100000,20261229200000}'::text[]) x where not exists (select 1 from supabase_migrations.schema_migrations s where s.version = x);
  if la is not null then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ thiếu migration phải có trước tệp này: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;
  select string_agg(s.version, ', ' order by s.version) into la from supabase_migrations.schema_migrations s
   where s.version > '20261229200000' and not exists (select 1 from pg_temp.hh86_len_mig x where x.so = s.version);
  if la is not null then
    raise exception 'HH86_LEN_CO_BAN_LA: sổ có migration không nằm trong tệp này: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;
  update pg_temp.hh86_len_mig x set da_co = exists (select 1 from supabase_migrations.schema_migrations s where s.version = x.so);
  if not exists (select 1 from pg_temp.hh86_len_mig where not da_co) then
    raise exception 'HH86_LEN_DA_DU: bản thử ĐÃ CÓ ĐỦ, không cần chạy lại. Lần này không đổi gì.';
  end if;

  -- Giữ mọi bảng trong lúc làm, để số trước và sau so được với nhau.
  begin
    for b in select c.oid::regclass as ten from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname loop
      execute format('lock table %s in access exclusive mode', b.ten);
    end loop;
  exception when lock_not_available or deadlock_detected then
    raise exception 'HH86_LEN_DANG_BAN: đang có người dùng app. Đã dừng, chưa đổi gì. Chờ một phút rồi bấm Run lại.';
  end;
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each(ham_truoc) k
    left join pg_proc p on p.oid = to_regprocedure(k.key)
   where (p.oid is not null and not k.value ? md5(replace(p.prosrc, chr(13), '')))
      or (p.oid is null and not exists (select 1 from pg_temp.hh86_len_mig where da_co));
  if la is not null then
    raise exception 'HH86_LEN_KHAC_HAM: hàm trên máy chủ khác bản trong repo: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;

  -- Số trước khi áp.
  insert into pg_temp.hh86_len_cot select c.relname, a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r';
  for b in select distinct bang from pg_temp.hh86_len_cot loop
    execute format('insert into pg_temp.hh86_len_dong select %L, md5(to_jsonb(t)::text) from public.%I t', b.bang, b.bang);
  end loop;
  truoc := jsonb_build_object('don', (select count(*) from public.orders), 'tien_don', (select coalesce(sum(grand_total), 0) from public.orders), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances),
    'so_thu', (select count(*) from public.payments), 'tien_thu', (select coalesce(sum(amount), 0) from public.payments), 'khach', (select count(*) from public.customers));
  if to_regprocedure('public.hh86_tu_kiem()') is not null then kiem0 := public.hh86_tu_kiem(); end if;

  for m in select * from pg_temp.hh86_len_mig order by so loop
    if m.da_co then so_cu := so_cu + 1; continue; end if;
    begin
      execute replace(m.noi_dung, chr(13), '');   -- bỏ kiểu xuống dòng của Windows
    exception when others then
      raise exception 'HH86_LEN_LOI: lỗi ở migration %_%: % (%). Đã hủy cả tệp, chưa đổi gì, báo lại để xem.', m.so, m.ten, sqlerrm, sqlstate;
    end;
    insert into supabase_migrations.schema_migrations (version, name) values (m.so, m.ten);
    so_moi := so_moi + 1;
  end loop;

  -- Kiểm lại trước khi lưu. Sai một điều thì hủy hết.
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each_text(ham_sau) k left join pg_proc p on p.oid = to_regprocedure(k.key)
   where p.oid is null or md5(replace(p.prosrc, chr(13), '')) <> k.value;
  if la is not null then
    raise exception 'HH86_LEN_HAM_MOI_SAI: hàm sau khi áp không đúng bản trong repo: %. Đã hủy, chưa đổi gì. Chép lại NGUYÊN tệp rồi thử lại.', la;
  end if;
  for b in select c.bang from pg_temp.hh86_len_cot c group by c.bang order by c.bang loop
    select coalesce(array_agg(a.attname::text), '{}') into bo from pg_attribute a
     where a.attrelid = to_regclass(format('public.%I', b.bang)) and a.attnum > 0 and not a.attisdropped and not exists (select 1 from pg_temp.hh86_len_cot c where c.bang = b.bang and c.cot = a.attname);
    execute format('with cu as (select ma from pg_temp.hh86_len_dong where bang = %L), moi as (select md5((to_jsonb(t) - $1)::text) ma from public.%I t)
      select (select count(*) from (select ma from cu except all select ma from moi) x), (select count(*) from (select ma from moi except all select ma from cu) x)', b.bang, b.bang) into mat, them using bo;
    if mat > 0 or (them > 0 and not b.bang = any (duoc_them)) then
      raise exception 'HH86_LEN_DU_LIEU_DOI: bảng % có % dòng cũ bị đổi, % dòng lạ. Đã hủy, chưa đổi gì, báo lại để xem.', b.bang, mat, them;
    end if;
  end loop;
  sau := jsonb_build_object('don', (select count(*) from public.orders), 'tien_don', (select coalesce(sum(grand_total), 0) from public.orders), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances),
    'so_thu', (select count(*) from public.payments), 'tien_thu', (select coalesce(sum(amount), 0) from public.payments), 'khach', (select count(*) from public.customers));
  if sau is distinct from truoc then
    raise exception 'HH86_LEN_SO_LECH: tổng nợ, số đơn hoặc số thu trước và sau không bằng nhau. Đã hủy, chưa đổi gì, báo lại để xem.';
  end if;
  kiem1 := public.hh86_tu_kiem();
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each(kiem0 -> 'dieu') k where k.value ->> 'ket_qua' = 'dat' and kiem1 -> 'dieu' -> k.key ->> 'ket_qua' is distinct from 'dat';
  if la is not null then
    raise exception 'HH86_LEN_TU_KIEM_HONG: trước khi áp tự kiểm đạt, sau khi áp không đạt ở: %. Đã hủy, chưa đổi gì, báo lại để xem.', la;
  end if;
  -- Tồn kho (B1), nợ nhà cung cấp (A13) phải đạt ngay sau khi áp (chủ DUYỆT 26/12/2026).
  if so_moi > 0 then
    select string_agg(k || ' ' || coalesce(kiem1 -> 'dieu' -> k ->> 'ket_qua', 'không có'), ', ' order by k) into la from unnest(array['A13', 'B1']) k where kiem1 -> 'dieu' -> k ->> 'ket_qua' is distinct from 'dat';
    if la is not null then
      raise exception 'HH86_LEN_KHO_NCC_HONG: tự kiểm tồn kho (B1) hoặc nợ nhà cung cấp (A13) không đạt sau khi áp: %. Đã hủy, chưa đổi gì, báo lại để xem.', la;
    end if;
  end if;
  perform set_config('hh86.len_ban_thu', jsonb_build_object('kho', (select string_agg(case kiem1 -> 'dieu' -> k ->> 'ket_qua' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, ' / ' order by tt) from unnest(array['B1', 'A13']) with ordinality u(k, tt)), 'truoc', truoc, 'sau', sau, 'moi', so_moi, 'cu', so_cu, 'kiem0', kiem0 ->> 'ket_qua', 'kiem1', kiem1 ->> 'ket_qua',
    'ds_cu', (select string_agg(so || '_' || ten, ', ' order by so) from pg_temp.hh86_len_mig where da_co))::text, false);   -- giữ tới câu cuối, sau khi đã lưu
end $len$;
notify pgrst, 'reload schema';
commit;

-- Bảng kết quả (SQL Editor chỉ hiện câu cuối này). Không có tên khách.
with k as (select d, d -> 'truoc' t, d -> 'sau' s from (select current_setting('hh86.len_ban_thu')::jsonb d) x)
select b.muc as "Mục", b.truoc as "Trước", b.sau as "Sau", b.kl as "Kết luận"
  from k, lateral (
    select 1 tt, 'KẾT QUẢ, BẢN THỬ' muc, null truoc, null sau, case when (select count(*) from supabase_migrations.schema_migrations where version > '20261229200000') = 1 then 'ĐÃ LÊN ĐỦ' else 'CHƯA ĐỦ' end kl
    union all select 2, 'Migration vừa thêm / có sẵn', d ->> 'cu', (1)::text, 'Thêm ' || (d ->> 'moi') || coalesce('. Có sẵn, bỏ qua: ' || (d ->> 'ds_cu'), '')
    union all select 2 + v.tt, v.ten, t ->> v.k, s ->> v.k, case when t -> v.k = s -> v.k then 'Bằng nhau' else 'KHÁC NHAU' end
      from (values (1, 'Tổng nợ khách (đồng)', 'no'), (2, 'Số đơn', 'don'), (3, 'Tổng tiền đơn (đồng)', 'tien_don'), (4, 'Số lần thu', 'so_thu'), (5, 'Tổng tiền thu (đồng)', 'tien_thu'), (6, 'Số khách', 'khach')) v(tt, ten, k)
    union all select 9, 'Dữ liệu cũ, mọi bảng', null, null, 'Giữ nguyên từng dòng'
    union all select 10, 'Tự kiểm', case d ->> 'kiem0' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' when 'khong_kiem_duoc' then 'Không kiểm được' else 'Chưa có' end,
      case d ->> 'kiem1' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, 'Bản thử từng xóa nhật ký nên "Không kiểm được" là đúng dự kiến'
    union all select 11, 'Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)', null, d ->> 'kho', case when d ->> 'kho' = 'Đạt / Đạt' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
  ) b
 order by b.tt;
