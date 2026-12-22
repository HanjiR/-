# Bố cục máy tính (22/12/2026) — ĐÃ LÀM trên nhánh `claude/giao-dien-may-tinh`, CHƯA gộp, CHƯA đưa lên

Đề xuất và ảnh nháp ở commit `785524d`. Ngày 22/12/2026 chủ giao phiên soát xử lý các câu hỏi của đề xuất; phiên soát đồng ý cả 3 việc và thêm 2 chỉnh (nút nhóm khách xuống dòng, danh sách ngày ở Báo cáo canh cột).
Ảnh trong `anh/` chụp thẳng app thật với dữ liệu giả. Chụp lại: `node docs/giao-dien-may-tinh/chup.cjs`. Kiểm bố cục: `node scripts/thu_trinh_duyet_bo_cuc.cjs`.

## Nguyên tắc

- Màn rộng **từ 1200px** dùng bố cục máy tính. Hẹp hơn (điện thoại, máy tính bảng) giữ bố cục cũ. Mốc này nằm ở hai chỗ phải giống nhau: `isWide()` trong `app/js/app.js` và `@media` trong `app/styles.css`.
- Không đổi cách tính tiền, cách ghi tiền, `req_id`, `so_du_luc_mo`, `logic.js`, `supabase/`. Không bỏ hay đổi lời báo. `vi.js` chỉ thêm chữ (tên thương hiệu ở cột trái, tên cột).
- `index.html` giữ thứ tự khối của điện thoại. Máy tính chuyển khối vào cột bằng `applyLayout()`; kéo cửa sổ hẹp lại thì khối về đúng chỗ cũ, nội dung đang gõ còn nguyên.

## Bốn màn

| Màn | Bố cục máy tính | Ảnh |
|---|---|---|
| Khung chung | Điều hướng ở cột trái; tên người dùng và Đăng xuất ở góc dưới trái | mọi ảnh |
| Hôm nay | Trái: 3 con số, bộ lọc, danh sách cần gọi (có số điện thoại). Phải: chờ duyệt, nhắc chi phí tháng, đơn cần giao, cài đặt. Hồ sơ mở đè đúng cột phải | `1440-1-…`, `1440-1b-…` |
| Khách hàng | Bảng 8 cột. Mở hồ sơ thì bảng còn 4 cột (từ 1700px vẫn đủ 8), nút nhóm xuống dòng thấy đủ, hàng đang mở được tô | `1440-2-…`, `1440-2b-…` |
| Ghi tiền | Ô ghi mở sát cạnh hồ sơ, vẫn thấy số nợ. Cả màn vẫn khóa | `1440-2c-…` |
| Nhập đơn | Trái: khách, sản phẩm, dòng hàng, giao hàng, chiết khấu, thu thêm, chi phí. Phải: đã giao / đã trả, tổng tiền, lời báo lỗi, nút Lưu đơn, đứng yên khi cuộn | `1440-3-…` |
| Báo cáo | Trái: danh sách đơn (dòng ngày canh cột: ngày, số đơn, kg, tiền hàng, lãi; số canh phải), đơn hủy và hoàn. Phải: xếp hạng khách, sản phẩm, lãi. Từ 1700px là 3 cột | `1440-4-…` |

Các màn phụ (Đối chiếu, Chi phí tháng, Lịch sử thao tác, Nợ đầu kỳ, Cài đặt) nằm trong khung mới, giữ nội dung và thứ tự.

## Các điểm an toàn

1. **Ô ghi tiền vẫn khóa cả màn**: không đổi được khách giữa lúc đang ghi.
2. **Hồ sơ đang mở vẽ lại mỗi khi dữ liệu tải lại** (`refreshSheet()`), giữ lời báo, chỗ cuộn và ghi chú "Lệch" đang gõ dở. Bài thử phần A trượt trên bản chưa sửa.
3. Bấm sang mục khác ở cột trái thì hồ sơ đóng.
4. **Phản hồi về muộn không đổi hồ sơ hay ô đang mở** (22/12/2026, Codex soát `785524d..0ce183f`). Kết quả của khách không ở trước mặt nằm trên thanh vàng trên cùng, ghi tên khách, tới khi bấm "Đã xem". Mọi ô ghi tiền hiện tên khách.
5. **Ô ghi tiền đang mở mà số dư của khách đổi**: ô báo đổi từ bao nhiêu sang bao nhiêu, khóa nút ghi, yêu cầu mở lại ô. Không tự đổi số đang gõ.
6. **Đăng xuất, khóa màn, mất phiên**: xóa ngay nội dung hồ sơ và mọi ô, trước khi chờ mạng.
7. **Thanh báo `#late`** (22/12/2026, Codex soát `0ce183f..3f8d9da`): không bao giờ nêu số nợ, tiền trả trước, cọc còn giữ; mỗi lần ghi một dòng (lọc theo mã lần ghi); không che nút nào ở đầu màn.

## Lỗi hiển thị điện thoại đã sửa (chỉ CSS)

- Nhập đơn tràn ngang 51px vì nút "Tìm đơn".
- Báo cáo: khối "Lãi lỗ các đơn giao trong kỳ" dính chữ với số.
- Lịch sử thao tác tràn ngang 81px vì ô "Loại việc" (lỗi có sẵn, bài thử mới tìm ra).
