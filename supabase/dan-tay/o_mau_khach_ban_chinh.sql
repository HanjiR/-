-- CHỈ DÀNH CHO BẢN CHÍNH (project "HH86 chính thức", dữ liệu thật). Thêm ô màu cho khách tiềm năng (migration 20261224100000).
-- CHƯA ĐƯỢC DÁN: chỉ dán khi chủ đã báo bản thử ổn, đã sao lưu bản chính, và đã gõ "duyệt" riêng cho tệp này.
-- Cách làm: chép NGUYÊN tệp này, dán vào SQL Editor của project "HH86 chính thức" (một tab mới, còn trống), vai "postgres", bấm Run một lần.
-- Tệp thêm MỘT cột trống ở bảng khách, cho bán hàng được sửa cột đó, và ghi một dòng sổ migration. Không sửa hay xóa dữ liệu nào.
-- Nhầm máy chủ, chạy lần hai, hoặc có lỗi giữa chừng: tự dừng, không đổi gì. Cách quay lại: o_mau_khach_ban_chinh.md.
begin;
set local lock_timeout = '10s';
do $kiem_truoc$
declare
  ma_ban_thu   constant text := '7709921036448056681';   -- mã máy chủ của bản thử, cùng số với tệp dán tự kiểm
  ma_ban_chinh constant text := '7720368535670470033';   -- mã máy chủ của bản chính, cùng số với tệp dán tự kiểm
  ma_day  text := (select system_identifier::text from pg_control_system());
  co_cot  boolean;
  co_so   boolean;
begin
  if ma_day is distinct from ma_ban_chinh then
    raise exception 'HH86_MAU_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH%. Đã dừng, chưa đổi gì.',
      case when ma_day = ma_ban_thu then ', ĐÂY LÀ BẢN THỬ' else '' end;
  end if;
  if current_user <> 'postgres' then
    raise exception 'HH86_MAU_SAI_VAI: hãy chọn vai "postgres" trong SQL Editor rồi chạy lại. Đã dừng, chưa đổi gì.';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise exception 'HH86_MAU_KHONG_CO_SO: không thấy sổ migration. Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  co_cot := exists (select 1 from pg_attribute where attrelid = 'public.customers'::regclass and attname = 'lead_color' and not attisdropped);
  co_so  := exists (select 1 from supabase_migrations.schema_migrations where version = '20261224100000');
  if co_cot and co_so then
    raise exception 'HH86_MAU_DA_CO: ô màu ĐÃ CÓ RỒI, không cần chạy lại. Lần này không đổi gì.';
  end if;
  if co_cot or co_so then
    raise exception 'HH86_MAU_LECH_SO: ô màu % mà sổ migration %. Đã dừng, chưa đổi gì, báo lại để xem.',
      case when co_cot then 'đã có' else 'chưa có' end, case when co_so then 'đã ghi' else 'chưa ghi' end;
  end if;
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261222600000') then
    raise exception 'HH86_MAU_THIEU_BAN_TRUOC: chưa có migration 20261222600000 (lần lên bản chính 22/12/2026). Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  -- Giữ bảng khách trong lúc làm (dưới một giây), để số khách trước và sau so được với nhau. Đang có người ghi thì chờ tối đa 10 giây.
  begin
    lock table public.customers in access exclusive mode;
  exception when lock_not_available then
    raise exception 'HH86_MAU_DANG_BAN: bảng khách đang có người dùng. Đã dừng, chưa đổi gì. Chờ một phút rồi bấm Run lại.';
  end;
  if (select string_agg(md5(replace(p.prosrc, chr(13), '')), ',') from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname = 'customers_guard')
     is distinct from '780e1e9200241559c4d61d701b9151ad' then
    raise exception 'HH86_MAU_KHAC_LUAT: luật sửa bảng khách trên máy chủ khác bản trong repo. Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  perform set_config('hh86.mau_truoc', (select jsonb_build_object('khach', count(*), 'van_tay', md5(coalesce(string_agg(to_jsonb(c)::text, '|' order by c.id), '')))
                                          from public.customers c)::text, false);
end $kiem_truoc$;

-- >>> Từ đây tới dấu <<< giống từng chữ supabase/migrations/20261224100000_mau_khach_tiem_nang.sql (trừ phần ghi chú đầu tệp đó). KHÔNG sửa tay.
alter table public.customers add column lead_color text
  constraint customers_lead_color_check check (lead_color in ('hot_a', 'hot_b', 'kho_mua'));
comment on column public.customers.lead_color is 'Màu tích cho khách tiềm năng: hot_a = xanh lá, Khách hot A; hot_b = vàng, Khách hot B; kho_mua = đỏ, Khách khó mua; trống = chưa tích.';

create or replace function private.customers_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  r text := private.effective_role();
begin
  if tg_op = 'INSERT' then
    if r = 'sales' then
      -- Bán hàng thêm khách mới: khách thuộc về chính mình; các thông số tiền do chủ đặt.
      new.owner_id := auth.uid();
      new.surcharge_bp := null;
      new.pay_days := null;
      new.manual_cycle_days := null;
    end if;
    return new;
  end if;

  if new.code <> old.code then
    raise exception 'HH86_CODE_IMMUTABLE';
  end if;

  if r = 'accountant' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['needs_invoice', 'invoice_name', 'tax_code']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  if r = 'sales' and not private.only_changed(to_jsonb(old), to_jsonb(new),
       array['name', 'phone', 'other_contact', 'area', 'delivery_place', 'note', 'lead_color']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  return new;
end $$;
-- <<<

insert into supabase_migrations.schema_migrations (version, name) values ('20261224100000', 'mau_khach_tiem_nang');

-- Kiểm lại trước khi lưu. Sai một điều thì hủy hết.
do $kiem_sau$
declare
  truoc jsonb := current_setting('hh86.mau_truoc')::jsonb;
  sau   jsonb := (select jsonb_build_object('khach', count(*), 'van_tay', md5(coalesce(string_agg((to_jsonb(c) - 'lead_color')::text, '|' order by c.id), '')), 'co_mau', count(c.lead_color))
                    from public.customers c);
begin
  if sau -> 'khach' is distinct from truoc -> 'khach' or sau -> 'van_tay' is distinct from truoc -> 'van_tay' then
    raise exception 'HH86_MAU_KHACH_DOI: thông tin khách trước và sau không giống nhau. Đã hủy, chưa đổi gì, báo lại để xem.';
  end if;
  if (sau ->> 'co_mau')::bigint <> 0 then
    raise exception 'HH86_MAU_CO_SAN_MAU: có khách mang màu ngay khi vừa thêm ô. Đã hủy, chưa đổi gì, báo lại để xem.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'private.customers_guard()'::regprocedure) is distinct from 'd75a59019c4b400c37d51c556643aece' then
    raise exception 'HH86_MAU_LUAT_MOI_SAI: luật sửa bảng khách sau khi thêm không đúng bản trong repo. Đã hủy, chưa đổi gì. Chép lại NGUYÊN tệp rồi thử lại.';
  end if;
  perform set_config('hh86.mau_sau', sau::text, false);   -- giữ tới câu cuối, sau khi đã lưu
end $kiem_sau$;
notify pgrst, 'reload schema';
commit;

-- Bảng kết quả (SQL Editor chỉ hiện câu cuối này). Chỉ có số khách, không có tên khách hay số tiền.
with k as (select current_setting('hh86.mau_truoc')::jsonb t, current_setting('hh86.mau_sau')::jsonb s)
select b.muc as "Mục", b.kq as "Kết quả"
  from k, lateral (values
    (1, 'KẾT QUẢ, BẢN CHÍNH', case when exists (select 1 from pg_attribute where attrelid = 'public.customers'::regclass and attname = 'lead_color' and not attisdropped)
                                   then 'ĐÃ THÊM Ô MÀU' else 'CHƯA THÊM' end),
    (2, 'Số khách trước khi thêm', t ->> 'khach'),
    (3, 'Số khách sau khi thêm', (s ->> 'khach') || case when s -> 'khach' = t -> 'khach' then ' (đúng: bằng nhau)' else ' (KHÁC NHAU)' end),
    (4, 'Khách đã có màu', (s ->> 'co_mau') || case when s ->> 'co_mau' = '0' then ' (đúng: chưa khách nào)' else ' (KHÔNG ĐÚNG)' end),
    (5, 'Thông tin cũ của khách', case when s -> 'van_tay' = t -> 'van_tay' then 'Giữ nguyên' else 'KHÁC TRƯỚC' end),
    (6, 'Sổ migration 20261224100000', case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261224100000' and name = 'mau_khach_tiem_nang')
                                            then 'Đã ghi' else 'CHƯA GHI' end)
  ) b(tt, muc, kq)
 order by b.tt;
