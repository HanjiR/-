# Mở thêm đường gửi đơn nháp cho kênh PTKD

Hai tệp: `cua_don_nhap_ban_thu.sql` và `cua_don_nhap_ban_chinh.sql`.

**CHƯA ĐƯỢC DÁN.** Chỉ dán sau khi cửa đọc số (`cua_ke_hoach.md`) đã lên cùng máy chủ đó. Làm trọn ở bản thử trước. Mỗi bước anh duyệt riêng.

**Tệp làm gì:** thêm chỗ giữ đơn nháp, một công tắc riêng (đang **tắt**) và các hàm tra mã, gửi nháp, xem nháp. Đơn, tiền, nợ, kho đang có giữ nguyên. Cửa đọc số đang bật thì vẫn chạy, còn đơn nháp vẫn đóng.

## Bước 1. Xem trước (chỉ đọc)

SQL Editor, tab mới, dán câu này, bấm **Run**:

```sql
select count(*) filter (where version <= '20261229100000') as "Đã có",
  count(*) filter (where version > '20261229100000') as "Mới hơn"
from supabase_migrations.schema_migrations;
```

- Bản thử (`dvqauolygeecxtdzzcqy`): phải ra **103, 0**.
- Bản chính (HH86 chính thức, `gxzivzfmajnqfpwasiuf`): phải ra **104, 0**.

Khác vậy thì chưa dán, chụp gửi trợ lý.

## Bước 2. Dán tệp SQL

1. Sao lưu máy chủ đó trước. Lúc dán, không ai đang ghi trên app.
2. Chép **nguyên** tệp của đúng máy chủ, dán vào tab mới, vai `postgres`, bấm **Run** một lần. Supabase hỏi lại thì đồng ý.
3. Hiện bảng 11 dòng, dòng đầu ghi **ĐÃ LÊN ĐỦ** là xong. Dòng Migration ghi "Thêm 1". Chụp gửi trợ lý.

Chữ đỏ nghĩa là tệp đã tự dừng, không đổi gì: chụp gửi trợ lý.

## Bước 3. App, cửa, công tắc

Không cần tài khoản hay khóa mới.

1. Trợ lý đưa app mới lên, rồi Worker mới. Hai việc duyệt riêng.
2. Anh vào Cloudflare → Worker của cửa → Settings → Variables and Secrets, thêm biến loại **Text**: tên `DON_NHAP`, giá trị `bat`.
3. Trong app: **Hôm nay → Cài đặt → Cho kênh kế hoạch gửi đơn nháp**, bấm Bật.
4. Thử ở bản thử: nói với kênh PTKD một đơn. App, màn Hôm nay phải hiện nháp; bấm **Duyệt** thì mở màn Nhập đơn đã điền sẵn; bấm **Lưu đơn** mới có đơn.

## Dừng hoặc quay lại

Tắt công tắc đơn nháp trong app: từ lần gọi kế tiếp cửa không nhận nháp, đọc số vẫn chạy. Nháp đang chờ vẫn duyệt hoặc bỏ được. Không có tệp gỡ, vì gỡ là xóa dữ liệu.

## Dựng lại

Sửa migration thì chạy `bash supabase/tests/dan_tay_cua/chay.sh --ghi`.
