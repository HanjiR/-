# Bản thử: sửa bốn chỗ của cửa kế hoạch và đơn nháp

Tệp: `cua_sua_loi_ban_thu.sql`. **Chỉ cho bản thử.** Bản chính không cần tệp này, vì tệp gộp `cua_tat_ca_ban_chinh.sql` đã có sẵn phần sửa.

**CHƯA ĐƯỢC DÁN.** Chỉ dán khi anh gõ duyệt.

**Tệp sửa gì** (không đổi đơn, tiền, nợ, kho, công tắc hay nháp đang có):

1. Hai khách có mã gần giống (KH0201 và KH-0201) hoặc trùng tên gọi tắt: Agent phải hỏi lại, không tự chọn.
2. Kế toán không còn đọc được nội dung đơn nháp trong Lịch sử thao tác.
3. Tên gọi tắt trùng tên thật, kể cả tên thật cũ, thì không đưa cho Agent.
4. Số đơn trong tháng của cửa không đếm đơn khách đã trả lại hết, giống màn Báo cáo.

## Bước 1. Xem trước (chỉ đọc)

Mở Supabase, project **bản thử** (`dvqauolygeecxtdzzcqy`), **SQL Editor**, tab mới, dán câu này, bấm **Run**:

```sql
select count(*) filter (where version <= '20261229200000') as "Đã có",
  count(*) filter (where version > '20261229200000') as "Mới hơn"
from supabase_migrations.schema_migrations;
```

Phải ra **104, 0**. Khác vậy thì chưa dán, chụp gửi trợ lý.

## Bước 2. Dán tệp

Chép **nguyên** tệp, dán vào tab mới, vai `postgres`, bấm **Run** một lần. Hiện bảng 11 dòng, dòng đầu **ĐÃ LÊN ĐỦ**, dòng Migration ghi "Thêm 1" là xong. Chụp gửi trợ lý. Chữ đỏ nghĩa là tệp đã tự dừng, không đổi gì.

## Bước 3. App và Worker

Có thêm câu báo "hơn một khách cùng khớp". App và Worker cũ vẫn chạy đúng, chỉ nói câu chung. Đưa bản mới lên là việc duyệt riêng.

## Cần biết

Bản thử từng xóa nhật ký, nên tên thật cũ trước lần xóa đó không còn để so.

## Dựng lại

Sửa migration thì chạy `bash supabase/tests/dan_tay_cua/chay.sh --ghi`.
