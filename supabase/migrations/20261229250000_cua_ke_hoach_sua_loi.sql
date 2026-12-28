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
