# Tệp SQL để chủ tự dán

Dùng khi phiên làm việc không có khóa quản lý Supabase. **Chỉ dán khi chủ đã duyệt đúng tệp đó cho đúng máy chủ đó.**

## `tu_kiem_ban_thu.sql`: thêm hàm máy chủ tự kiểm lên **bản thử** (chủ duyệt 23/12/2026; **đã dán 23/12/2026**)

1. Mở Supabase, chọn project **bản thử** (mã `dvqauolygeecxtdzzcqy`, xem trên địa chỉ trang), vào **SQL Editor**, mở một tab mới còn trống.
2. Chép **nguyên** tệp, dán vào, vai để là `postgres`, bấm **Run** một lần.
3. Hiện bảng 14 dòng là đã xong. Chụp màn hình gửi trợ lý.

**Đọc bảng:** "Đạt" là tốt. "KHÔNG ĐẠT" là có số liệu cần xem. "KHÔNG KIỂM ĐƯỢC" là thiếu nhật ký nên chưa kết luận được. Hai trường hợp sau hàm vẫn được giữ, chưa sửa gì vội. Bản thử đã từng xóa dữ liệu giả thì dòng LAI "KHÔNG KIỂM ĐƯỢC" là đúng dự kiến.

**Hiện chữ đỏ:** tệp đã tự dừng, không đổi gì. Chụp dòng chữ đỏ gửi trợ lý. Nhầm máy chủ, chạy lần hai, sai vai, hay lỗi giữa chừng đều dừng như vậy.

## `tu_kiem_ban_chinh.sql`: cùng hàm đó lên **bản chính** (chủ duyệt 23/12/2026; **chưa dán**)

1. Mở Supabase, chọn project **HH86 chính thức** (mã `gxzivzfmajnqfpwasiuf`, xem trên địa chỉ trang), vào **SQL Editor**, mở một tab mới còn trống.
2. Chép **nguyên** tệp, dán vào, vai để là `postgres`, bấm **Run** một lần.
3. Hiện bảng 14 dòng, dòng đầu ghi "KẾT QUẢ CHUNG, BẢN CHÍNH" là đã xong. Chụp màn hình gửi trợ lý.

Cách đọc bảng và chữ đỏ như trên, chỉ khác một điểm: bản chính chưa từng xóa nhật ký, nên dòng LAI phải là **Đạt**. Không phải thì gửi trợ lý xem, chưa sửa gì vội. Dán nhầm vào bản thử thì tệp tự dừng, chưa đổi gì.

## `len_ban_thu.sql`: đưa máy chủ **bản thử** lên đủ (**đã dán 27/12/2026**)

Hướng dẫn ở `len_ban_thu.md`.

## `cua_ke_hoach_ban_thu.sql`, `cua_ke_hoach_ban_chinh.sql`: mở cửa cho kênh PTKD đọc số (soạn 27/12/2026; bản thử đã dán, bản chính dùng tệp gộp ở dưới)

Từng bước ở `cua_ke_hoach.md`.

## Chung cho hai tệp tự kiểm

**Sửa migration `20261223100000_tu_kiem.sql` thì phải chép lại vào cả hai tệp.** `node scripts/kiem_dan_tay.mjs` báo khi lệch, và báo khi hai tệp khác nhau ngoài các chỗ cho phép (mã máy chủ, chữ BẢN THỬ / BẢN CHÍNH).

**Bài thử:** `bash supabase/tests/dan_tay/chay.sh` (cụm PostgreSQL tạm, dữ liệu giả).

### Gỡ hàm (chỉ khi chủ duyệt)

Chỉ gỡ hàm và dòng sổ, không đụng dữ liệu nào khác. Dán vào SQL Editor của đúng máy chủ cần gỡ:

```sql
begin;
drop function public.hh86_tu_kiem();
delete from supabase_migrations.schema_migrations where version = '20261223100000' and name = 'tu_kiem';
commit;
```

## `cua_tat_ca_ban_chinh.sql`: bản chính, cả cửa đọc số và đơn nháp trong một tệp (soạn 28/12/2026; **chưa dán, chờ chủ duyệt**)

Gồm cả phần sửa ngày 28/12/2026 (ba migration, bảng kết quả ghi "Thêm 3"). Từng bước ở `cua_tat_ca.md`.

## `cua_sua_loi_ban_thu.sql`: chỉ bản thử, bốn chỗ sửa của cửa (soạn 28/12/2026; **chưa dán, chờ chủ duyệt**)

Bảng kết quả ghi "Thêm 1". Từng bước ở `cua_sua_loi.md`.
