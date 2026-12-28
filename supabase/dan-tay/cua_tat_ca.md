# Bản chính: mở cửa đọc số và đơn nháp bằng một tệp

Tệp: `cua_tat_ca_ban_chinh.sql`. Gộp cửa đọc số, đơn nháp và bốn chỗ sửa ngày 28/12/2026 (ba migration), dán một lần.

**CHƯA ĐƯỢC DÁN.** Chỉ dán khi anh đã thử ổn ở bản thử và gõ duyệt riêng cho bản chính.

**Tệp làm gì:** thêm vai trò trợ lý, hai công tắc (đều đang **tắt**), nhật ký gọi, hàm đọc số, chỗ giữ đơn nháp và thông báo "Agent đã ghi". Đơn, tiền, nợ, kho giữ nguyên. Dán xong mọi cửa vẫn đóng, app đang chạy vẫn dùng bình thường.

## Bước 1. Xem trước (chỉ đọc)

Mở Supabase, chọn project **HH86 chính thức** (`gxzivzfmajnqfpwasiuf`), vào **SQL Editor**, mở tab mới còn trống. Dán câu này, bấm **Run**:

```sql
select count(*) filter (where version <= '20261228470000') as "Đã có",
  count(*) filter (where version > '20261228470000') as "Mới hơn"
from supabase_migrations.schema_migrations;
```

Phải ra **103, 0**. Khác vậy thì chưa dán, chụp gửi trợ lý.

## Bước 2. Dán tệp

1. Sao lưu bản chính trước. Lúc dán, không ai đang ghi trên app.
2. Chép **nguyên** tệp, dán vào tab mới, vai để là `postgres`, bấm **Run** một lần. Supabase hỏi lại thì đồng ý.
3. Hiện bảng 11 dòng, dòng đầu ghi **ĐÃ LÊN ĐỦ** là xong. Chụp gửi trợ lý.

**Đọc bảng:** dòng Migration ghi "Thêm 3". Sáu dòng tổng ghi "Bằng nhau". Tự kiểm, tồn kho và nợ nhà cung cấp đều ghi "Đạt". Bảng không hiện số tiền, tên khách hay số điện thoại.

**Hiện chữ đỏ:** tệp đã tự dừng và không đổi gì. Chụp dòng chữ đỏ gửi trợ lý. Riêng `HH86_LEN_DANG_BAN` là đang có người dùng app: chờ một phút rồi bấm Run lại.

## Sau khi dán

1. Tài khoản kênh PTKD: Bước 3 của `cua_ke_hoach.md`. Tài khoản kênh check-hh86-app: Bước 4 của `cua_don_nhap.md`. Mật khẩu, khóa của bản chính phải khác bản thử.
2. App mới, rồi Worker của bản chính: hai việc duyệt riêng.
3. Anh tự bật từng công tắc: **Hôm nay → Cài đặt**.

## Dừng hoặc quay lại

Tắt công tắc trong app là cửa đóng ngay. Không có tệp gỡ, vì gỡ là xóa dữ liệu.

## Dựng lại

Tệp do máy dựng. Sửa migration thì chạy `bash supabase/tests/dan_tay_cua/chay.sh --ghi`.
