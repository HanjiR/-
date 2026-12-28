-- Sửa bốn chỗ của cửa kế hoạch và đơn nháp (28/12/2026; Codex soát 8d30031..4e4cc88). Chưa chạy lên đâu.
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
