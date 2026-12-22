# Đề xuất bố cục máy tính (22/12/2026) — CHỜ CHỦ DUYỆT

Bước 1 của việc làm lại giao diện. **Chưa sửa gì trong `app/`.** Ảnh trong `anh/` chụp từ app thật với dữ liệu giả, chèn thêm `nhap.css`.
Chụp lại: `node docs/giao-dien-may-tinh/chup.cjs`

## Nguyên tắc

- Màn rộng **từ 1200px** dùng bố cục máy tính. Hẹp hơn (điện thoại, máy tính bảng) giữ bố cục hiện tại.
- Không đổi cách tính tiền, cách ghi tiền, `req_id`, `so_du_luc_mo`, `logic.js`, `supabase/`. Không bỏ hay đổi lời báo.

## Bốn màn (ảnh 1440px)

| Màn | Bố cục máy tính | Ảnh |
|---|---|---|
| Khung chung | Điều hướng ở cột trái; tên người dùng và Đăng xuất ở góc dưới trái | mọi ảnh |
| Hôm nay | Trái: 3 con số, bộ lọc, danh sách cần gọi (mỗi khách một dòng, có số điện thoại). Phải: chờ duyệt, nhắc chi phí tháng, đơn cần giao, cài đặt. Hồ sơ mở đè đúng cột phải, danh sách không nhảy | `1440-1-…`, `1440-1b-…` |
| Khách hàng | Bảng 8 cột: khách, nhóm, điện thoại, đang nợ, hạn trả, mua gần nhất, dự kiến mua lại, tình trạng. Thứ tự xếp như hiện tại. Mở hồ sơ thì bảng còn 4 cột (từ 1700px vẫn đủ 8) | `1440-2-…`, `1440-2b-…` |
| Ghi tiền | Ô ghi mở sát cạnh hồ sơ, vẫn thấy số nợ. Cả màn vẫn khóa như hiện tại | `1440-2c-…` |
| Nhập đơn | Trái: khách, sản phẩm, dòng hàng, giao hàng, chiết khấu, thu thêm, chi phí. Phải: đã giao / đã trả, tổng tiền, nút Lưu đơn, đứng yên khi cuộn | `1440-3-…` |
| Báo cáo | Kỳ và các nút trên một hàng. Trái: danh sách đơn, đơn hủy và hoàn. Phải: xếp hạng khách, sản phẩm, lãi. Từ 1700px tách thành 3 cột | `1440-4-…` |

Các màn phụ (Đối chiếu, Chi phí tháng, Lịch sử thao tác, Nợ đầu kỳ, Cài đặt) chưa có ảnh nháp: bước 2 đặt trong khung mới, giữ nội dung và thứ tự.

## Điểm cần giữ an toàn ở bước 2

1. **Ô ghi tiền vẫn khóa cả màn.** Nếu để bấm được danh sách phía sau thì có thể đang ghi cho khách A mà hồ sơ đã sang khách B.
2. **Hồ sơ nay mở cùng lúc với danh sách**, nên khi dữ liệu tải lại (ví dụ bấm "Đã giao" ở Hôm nay) phải vẽ lại hồ sơ đang mở. Hiện `reloadAll` không vẽ lại vì trên điện thoại hồ sơ che hết màn. Có bài thử riêng cho việc này.
3. Bấm sang mục khác ở cột trái thì đóng hồ sơ đang mở.

## Cần chủ đồng ý thêm

- **Thêm vài chữ vào `app/messages/vi.js`** (tên cột như "Tình trạng"). Chỉ thêm, không sửa chữ cũ.
- **Hai lỗi hiển thị có sẵn trên điện thoại**, sửa bằng CSS: (a) màn Nhập đơn rộng quá 51px ở màn 390px vì nút "Tìm đơn" quá to (`390-3-…`); (b) khối "Lãi lỗ các đơn giao trong kỳ" ở Báo cáo dính chữ với số.

## Đã kiểm ở bản nháp

- 390px: 6 ảnh giống hệt app hiện tại từng điểm ảnh (so phần nhìn thấy khi mở màn).
- 1200, 1280, 1366, 1440, 1920px: không tràn ngang, không khối nào đè cột bên.
- Chưa chạy bộ thử của app vì `app/` chưa đổi; bước 2 chạy đủ.
