# Thêm ô màu khách lên bản chính (soạn 24/12/2026, **đã dán 22:47 24/12/2026, theo phiên soát báo; không dán lại**)

Tệp dán: `supabase/dan-tay/o_mau_khach_ban_chinh.sql`. Chỉ thêm một cột trống `customers.lead_color` và cho bán hàng sửa cột đó. Không đổi tiền, kho hay thông tin khách.

## Trước khi dán, đủ cả ba

1. Chủ đã bấm thử bản thử và báo ổn.
2. Bản chính đã có bản sao lưu mới, và đã kiểm là dùng được.
3. Chủ đã gõ "duyệt" riêng cho việc này.

## Cách dán

1. Mở Supabase, chọn project **HH86 chính thức** (mã `gxzivzfmajnqfpwasiuf`, xem trên địa chỉ trang), vào **SQL Editor**, mở một tab mới còn trống.
2. Chép **nguyên** tệp, dán vào, vai để là `postgres`, bấm **Run** một lần. Nên làm lúc không ai đang ghi trên app.
3. Hiện bảng 6 dòng, dòng đầu "ĐÃ THÊM Ô MÀU", số khách trước và sau bằng nhau, chưa khách nào có màu. Chụp màn hình gửi trợ lý, rồi mới đưa app mới lên.

**Hiện chữ đỏ:** tệp đã tự dừng, không đổi gì. Chụp dòng chữ đỏ gửi trợ lý.

| Chữ đỏ có | Nghĩa là |
|---|---|
| `HH86_MAU_KHONG_PHAI_BAN_CHINH` | Mở nhầm project |
| `HH86_MAU_DA_CO` | Đã thêm rồi, không cần làm gì |
| `HH86_MAU_SAI_VAI` | Chưa chọn vai `postgres` |
| `HH86_MAU_DANG_BAN` | Có người đang ghi, chờ một phút rồi bấm lại |
| `HH86_MAU_KHAC_LUAT`, mã khác, hoặc chữ tiếng Anh | Gửi trợ lý xem, chưa làm gì thêm |

## Quay lại nếu cần

**Cách thường dùng: chỉ đưa app về bản cũ, để nguyên ô màu.** App cũ không dùng tới cột này nên vẫn chạy bình thường, màu đã tích vẫn còn.

**Gỡ hẳn ô màu: chỉ khi chủ duyệt riêng**, và phải đưa app về bản cũ trước. Đoạn dưới tự dừng nếu đã có khách được tích màu, để không mất màu nào. Dán vào SQL Editor của **HH86 chính thức**, vai `postgres`:

```sql
begin;
set local lock_timeout = '10s';
do $kiem$
begin
  if (select system_identifier::text from pg_control_system()) is distinct from '7720368535670470033' then
    raise exception 'HH86_MAU_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH. Đã dừng, chưa đổi gì.';
  end if;
  lock table public.customers in access exclusive mode;
  if exists (select 1 from public.customers where lead_color is not null) then
    raise exception 'HH86_MAU_DANG_DUNG: đã có khách được tích màu, gỡ là mất màu. Đã dừng, chưa đổi gì.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'private.customers_guard()'::regprocedure) is distinct from 'd75a59019c4b400c37d51c556643aece' then
    raise exception 'HH86_MAU_KHAC_LUAT: luật sửa bảng khách đã đổi từ sau khi thêm ô màu. Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
end $kiem$;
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
       array['name', 'phone', 'other_contact', 'area', 'delivery_place', 'note']) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;

  return new;
end $$;
alter table public.customers drop column lead_color;
delete from supabase_migrations.schema_migrations where version = '20261224100000' and name = 'mau_khach_tiem_nang';
notify pgrst, 'reload schema';
commit;
select 'ĐÃ GỠ Ô MÀU' as "Kết quả", count(*) as "Số khách" from public.customers;
```

## Bài thử

`bash supabase/tests/dan_tay_o_mau/chay.sh` (cụm PostgreSQL tạm, dữ liệu giả, không nối mạng). Sửa migration `20261224100000` thì phải chép lại vào tệp dán; bài thử báo khi lệch.
