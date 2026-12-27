# Bấm thử phần kho trên điện thoại

Dùng sau khi phần kho đã lên **bản thử**. Không làm trên bản chính.

Các số dưới đây là số app thật sự hiện khi chạy trọn 12 bước, đúng thứ tự, trên máy chủ giả với màn 390 × 844 (mã `14db74e`, 27/12/2026). Chưa chạy trên điện thoại thật và chưa chạy trên bản thử.

**Trước khi bấm**
- Dải trên cùng phải ghi đang ở **bản thử**. Không phải thì dừng.
- Đăng nhập bằng tài khoản chủ. Cần có sẵn một **khách giả**.
- Làm đúng thứ tự, không bỏ bước, vì số của bước sau tính từ bước trước.
- Dữ liệu thử không xóa được. Muốn làm lại từ đầu thì đặt mã và tên mới (ví dụ THU-C, THU-D, Xưởng thử 2).
- Mỗi lúc chỉ mở app trên một máy.
- Số nào khác thì dừng ở bước đó, chụp màn hình và báo theo mẫu báo lỗi.

"A" là Hàng thử A, "B" là Hàng thử B. Ba số của kho viết theo thứ tự **Trong kho / Khách đã đặt / Còn bán được**.

| # | Bấm gì, nhập số nào | Màn phải hiện |
|---|---|---|
| 1 | **Báo cáo → Cài đặt**, phần Sản phẩm: thêm mã `THU-A` tên `Hàng thử A`, rồi mã `THU-B` tên `Hàng thử B`, đều là kg. Sau đó **Báo cáo → Nợ NCC → + Thêm nhà cung cấp**: tên `Xưởng thử`, ô nợ sẵn để trống, Lưu. | "Đã thêm Hàng thử A", "Đã thêm Hàng thử B". Xưởng thử nợ **0 đ**. |
| 2 | **Kho → Thêm sản phẩm**: chọn A, số lượng `20`, giá vốn `100000`, Lưu. Làm lại với B: tích "Trong kho đang không có hàng này", Lưu. | A: **20 / 0 / 20 kg**. B: **0 / 0 / 0 kg**. |
| 3 | **Nhập lô**: A, số lượng `10`, giá vốn `110000`, nhà cung cấp Xưởng thử, Lưu. Xem lại **Nợ NCC**. | A: **30 / 0 / 30 kg**. Nợ Xưởng thử: **1.100.000 đ**. |
| 4 | **Nhập đơn**: khách giả, A, số lượng `5`, đơn giá `150000`. **Bỏ tích "Đã giao luôn"** (app tích sẵn). Lưu đơn. | A: **30 / 5 / 25 kg**. Chưa giao nên "Trong kho" chưa trừ. |
| 5 | **Khách hàng →** khách giả: ở đơn vừa tạo bấm **Đã giao**, rồi bấm lần nữa để xác nhận. | A: **25 / 0 / 25 kg**. |
| 6 | Tạo thêm một đơn như bước 4, số lượng `3`. Kho phải hiện A **25 / 3 / 22 kg**. Vào hồ sơ khách, bấm **Giao thẳng từ xưởng**: sửa giá vốn từ 110.000 thành `105000`, chọn Xưởng thử, **Xem lại**, **Xác nhận đã giao**. | Màn xem lại: "Từ xưởng, giá vốn 105.000 đ/kg, Xưởng thử". Sau đó A: **25 / 0 / 25 kg** (kho không trừ). Nợ Xưởng thử: **1.415.000 đ**. |
| 7 | **Thử mất mạng.** Kho → **Xuất khác**: Hỏng, A, số lượng `2`, lý do `Thử`. **Bật chế độ máy bay**, bấm Lưu. Đợi app báo, tắt chế độ máy bay, có mạng lại thì bấm **Gửi lại y nguyên**. | Lúc mất mạng: "Chưa rõ đã ghi được hay chưa". Sau khi gửi lại, A: **23 / 0 / 23 kg**. Ra 21 kg là bị trừ hai lần: báo ngay. |
| 8 | Trong Kho bấm vào A, ở lô **nhập · Xưởng thử** bấm **Trả xưởng**: số lượng `1`, lý do `Thử`, Lưu. | Trước khi lưu: "Trả được tối đa 10 kg". Sau đó lô còn **9 kg**, A: **22 / 0 / 22 kg**. Nợ Xưởng thử: **1.305.000 đ**. |
| 9 | **Vay hàng**: A, số lượng `4`, vay của `Bạn hàng thử`, Lưu. Ở mục Hàng đang vay bấm **Trả hàng vay** `1`, Lưu. Rồi bấm **Chuyển vay thành mua**: Xưởng thử, giá vốn `100000`, Lưu. | A lần lượt trong kho **26**, **25**, **25 kg**. Sau khi trả: "Còn nợ 3 kg". Cuối cùng mục Hàng đang vay biến mất. Nợ Xưởng thử: **1.605.000 đ**. |
| 10 | **Chuyển loại**: từ A sang B, số lượng `2`, Lưu. Xem số. Rồi bấm vào A, ở dòng trên cùng bấm **Bỏ lần ghi**, lý do `Thử`, xác nhận. | Sau khi chuyển: A **23 kg**, B **2 kg**. Sau khi bỏ: A **25 kg**, B **0 kg**. Dòng cũ vẫn còn, có ghi đã bỏ. |
| 11 | **Kiểm đếm**: ô của A gõ `24`, ô của B để trống, **Lưu số đếm**. | Trước khi lưu: "App đang ghi 25 kg", "Thiếu 1 kg". Sau đó A: **24 / 0 / 24 kg**. |
| 12 | **Nợ NCC → Xưởng thử → Trả tiền**: `605000`, tiền mặt, **Lưu khoản trả**. | Nợ Xưởng thử: từ **1.605.000 đ** còn **1.000.000 đ**. Kho vẫn là A **24**, B **0**. |

**Đối chiếu cuối**
- Kho A: 20 + 10 − 5 − 2 − 1 + 4 − 1 − 1 = **24 kg** (chuyển vay thành mua, giao thẳng và chuyển loại đã bỏ không làm đổi số này).
- Nợ Xưởng thử: 1.100.000 + 315.000 − 110.000 + 300.000 − 605.000 = **1.000.000 đ**.

**Nhìn thêm trên máy thật** (máy chủ giả không thử được): bàn phím có che ô nhập hay nút Lưu không; gõ tiếng Việt vào tên và lý do có mất chữ không; màn có phải kéo ngang không.
