# Bước 0 — Danh sách bảng và cột (bản nháp để chủ duyệt)

> Soạn ngày 04/12/2026. **Chưa chạy lên Supabase.** Chỉ dùng cho project thử nghiệm với dữ liệu giả.
> Tên trong ngoặc `(...)` là tên kỹ thuật, chủ không cần nhớ.

## Quy tắc chung cho mọi bảng

- **Không ai xóa được dòng nào, kể cả chủ.** Việc chặn xóa nằm ngay trong cơ sở dữ liệu, không chỉ ẩn nút trên app. Muốn bỏ thì đổi trạng thái (ẩn, ngừng, hủy). Sai thì thêm dòng điều chỉnh.
- **Tiền** lưu bằng số nguyên, đơn vị đồng. Không có số lẻ.
- **Tỉ lệ** lưu bằng số nguyên phần vạn, để tránh số thập phân. Ví dụ: lưu `450` nghĩa là 4,5%; lưu `0` nghĩa là không thu thêm.
- **Số lượng** được phép lẻ tối đa 3 chữ số (ví dụ 1,250 kg). Sản phẩm tính theo miếng thì số lượng phải là số nguyên.
- Mỗi dòng đều ghi **ngày tạo** và **người tạo**. Mỗi lần sửa đều được ghi vào **Nhật ký thay đổi** (bảng 17).
- Bảng nào cũng bật **khóa quyền (RLS)**. Chưa có luật cho phép thì không ai đọc được.

---

## A. Người dùng và cài đặt

### 1. Vai trò `(roles)`
Danh sách vai trò. Thêm vai trò mới thì thêm dòng ở đây.
| Cột | Nghĩa |
|---|---|
| Mã vai trò | `owner` (chủ), `accountant` (kế toán), `sales` (bán hàng), `marketing` |
| Tên hiển thị | Ví dụ "Kế toán" |

### 2. Hồ sơ người dùng `(profiles)`
Mật khẩu và email do Supabase giữ, bảng này **không** chứa mật khẩu.
| Cột | Nghĩa |
|---|---|
| Mã người dùng | Lấy từ tài khoản đăng nhập |
| Họ tên | Tên hiển thị trên app |
| Vai trò | Một trong các vai trò ở bảng 1 |
| Đang hoạt động | Có / Bị khóa. Khóa tài khoản không làm mất dữ liệu người đó đã ghi |

### 3. Cài đặt `(settings)`
Chỉ chủ được sửa.
| Cột | Nghĩa | Giá trị ban đầu |
|---|---|---|
| Tỉ lệ thu thêm mặc định | Dùng khi khách và đơn không có tỉ lệ riêng | 450 (= 4,5%) |
| Hệ số "lâu chưa mua" | Vượt bao nhiêu lần chu kỳ thì báo | 150 (= 1,5 lần) |
| Mốc doanh thu năm | Dùng ở Bước 5 | 1.000.000.000 |
| Ngưỡng cảnh báo doanh thu | Dùng ở Bước 5 | 8000 (= 80%) |

---

## B. Khách hàng

### 4. Nhóm khách `(customer_groups)`
| Cột | Nghĩa |
|---|---|
| Mã nhóm, Tên nhóm | Nhà hàng, Chợ hải sản, Cửa hàng, Cỗ/tiệc, Đại lý, Khách lẻ |
| Chu kỳ mua mặc định (ngày) | Được để trống. Cỗ/tiệc và Khách lẻ để trống (chỉ nhắc theo ngày hẹn) |
| Số ngày trả nợ mặc định | Khách lẻ: 0 (trả ngay) |
| Đang dùng / Ẩn | |

### 5. Khách hàng `(customers)`
| Cột | Nghĩa |
|---|---|
| Mã khách | Dạng `KH-…`. Khi nhập dữ liệu thật thì giữ mã cũ trong Sổ |
| Tên khách / cơ sở | |
| Nhóm khách | Một nhóm ở bảng 4 |
| Người phụ trách | Một nhân viên bán hàng, hoặc chủ |
| Trạng thái | Tiềm năng / Đang mua / Ngừng |
| Màu tích (`lead_color`) | Cho khách tiềm năng: Khách hot A (xanh lá) / Khách hot B (vàng) / Khách khó mua (đỏ). Để trống là chưa tích. Thêm 24/12/2026, chưa chạy lên máy chủ |
| Số điện thoại, Liên hệ khác | |
| Khu vực, Điểm giao | |
| Chu kỳ chủ sửa tay (ngày) | Để trống thì app tự tính |
| Số ngày trả nợ riêng | Để trống thì theo nhóm |
| Tỉ lệ thu thêm riêng | Để trống thì theo cài đặt. `0` nghĩa là không thu |
| Cần hóa đơn?, Tên đơn vị, Mã số thuế | Thông tin xuất hóa đơn |
| Nguồn thông tin, Ghi chú | Ví dụ "chủ nhập", "từ Sổ cũ dòng 12" |

---

## C. Sản phẩm và giá

### 6. Sản phẩm `(products)`
| Cột | Nghĩa |
|---|---|
| Mã SKU | **Không bao giờ đổi, không dùng lại**, ví dụ `CM-1` |
| Tên sản phẩm | Đổi tên được, mã vẫn giữ nguyên |
| Dòng chất lượng | Ví dụ loại 1, loại 2, chợ |
| Đơn vị gốc | kg hoặc miếng. Đã có đơn thì không đổi nữa |
| Số miếng mỗi kg | Quy cách, dùng để quy đổi về sau |
| Đang bán / Ẩn | |

### 7. Giá vốn `(product_costs)` — chỉ chủ và kế toán xem được
| Cột | Nghĩa |
|---|---|
| Mã SKU, Giá vốn (đồng/đơn vị gốc), Áp dụng từ ngày | Đổi giá vốn thì thêm dòng mới |

### 8. Bảng giá theo nhóm `(group_prices)`
| Cột | Nghĩa |
|---|---|
| Nhóm khách, Mã SKU | |
| Giá bán | Là **tiền hàng**, chưa gồm khoản thu thêm, tính bằng đồng/đơn vị gốc |
| Áp dụng từ ngày | Đổi giá thì thêm dòng mới, giá cũ vẫn còn để tra lại |

### 9. Lời hứa với khách `(promises)`
Bước 0 chỉ dùng loại "giá đã hứa" để app tự điền giá. Các loại khác dùng từ Bước 3.
| Cột | Nghĩa |
|---|---|
| Khách | |
| Loại | Giá / Ngày giao / Số lượng / Điểm giao / Bên chịu cước / Khác |
| Mã SKU, Giá đã hứa | Chỉ điền khi loại là "Giá" |
| Nội dung | Ghi bằng lời |
| Ngày hứa, Hạn | |
| Trạng thái | Đang giữ / Đã làm / Hủy |
| Nguồn | Ví dụ "Zalo 10/11", "gọi điện" |

---

## D. Đơn hàng và công nợ

### 10. Đơn hàng `(orders)`
| Cột | Nghĩa |
|---|---|
| Mã đơn | Tự đánh số |
| Khách, Người tạo | |
| Ngày đặt, Ngày giao, Điểm giao | |
| Bên chịu cước | HH86 / Khách / Chưa rõ |
| Trạng thái | Nháp / Đã chốt / Đã giao / Đã hủy |
| Tỉ lệ thu thêm của đơn | **Chép cố định lúc chốt đơn**. Sau này đổi cài đặt cũng không làm đổi đơn cũ |
| Nguồn tỉ lệ | Mặc định / Riêng của khách / Sửa trên đơn |
| Tỉ lệ đề xuất chờ duyệt | Khi nhân viên bán hàng sửa tỉ lệ thì giá trị nằm ở đây cho tới khi chủ duyệt |
| Tiền hàng, Khoản thu thêm, Tổng phải thu | **App tự tính**, không gõ tay. Khoản thu thêm = tiền hàng × tỉ lệ, làm tròn đến 1 đồng |
| Ghi chú | |

### 11. Dòng đơn `(order_lines)`
| Cột | Nghĩa |
|---|---|
| Đơn hàng, Mã SKU | |
| Đơn vị | Chép từ sản phẩm lúc tạo dòng |
| Số lượng đặt | |
| Số lượng đã giao | Dùng cho tồn kho ở giai đoạn sau |
| Trạng thái giao | Chưa giao / Giao một phần / Đã giao |
| Đơn giá | **Chép cố định vào đơn** |
| Nguồn giá | Giá đã hứa / Giá theo nhóm / Sửa tay |
| Tiền hàng của dòng | App tự tính: số lượng đặt × đơn giá, làm tròn đến 1 đồng |

### 12. Điều chỉnh đơn `(order_adjustments)`
Không sửa đè lên đơn gốc. Mọi thay đổi sau khi giao đều đi qua bảng này.
| Cột | Nghĩa |
|---|---|
| Dòng đơn gốc | |
| Loại | Giao thiếu / Giao nhầm / Trả hàng / Đổi giá |
| Số lượng thay đổi | Âm là giảm, dương là tăng |
| Tiền hàng thay đổi, Khoản thu thêm thay đổi | App tự tính theo tỉ lệ của đơn gốc. Có thể là số âm |
| Lý do, Bằng chứng | Ảnh, tin nhắn, phiếu giao |
| Trạng thái | Chờ duyệt / Đã duyệt / Từ chối |
| Người ghi, Người duyệt, Lúc duyệt | |

### 13. Khoản phải thu (công nợ) `(receivables)`
| Cột | Nghĩa |
|---|---|
| Khách | |
| Sinh ra từ | Đơn đã giao / Điều chỉnh đã duyệt (Bước 1 thêm loại "nợ đầu kỳ") |
| Phần tiền hàng, Phần thu thêm | Lưu tách hai phần |
| Ngày phát sinh | |
| Hạn trả | Tự tính theo số ngày trả nợ của khách; chủ và kế toán sửa tay được |
| Ngày khách hẹn trả | |
| Mức đối chiếu | Đã đối chiếu / Cần kiểm tra |
| Đã trả, Còn nợ | **Tính từ bảng 15**, không gõ tay |

### 14. Tiền thu `(payments)`
| Cột | Nghĩa |
|---|---|
| Khách, Ngày thu, Số tiền | |
| Hình thức | Tiền mặt / Chuyển khoản |
| Là tiền cọc? | Tiền cọc là tiền thu chưa trừ vào khoản nợ nào |
| Ghi chú, Bằng chứng | |
| Trạng thái | Chờ xác nhận / Đã xác nhận / Từ chối |
| Người ghi, Người xác nhận, Lúc xác nhận | Nhân viên bán hàng ghi thì luôn ở trạng thái "Chờ xác nhận" |

### 15. Phân bổ tiền thu `(payment_allocations)`
Tự tạo khi khoản thu được xác nhận: **trừ vào khoản nợ cũ nhất trước**. Chủ hoặc kế toán chọn tay được.
| Cột | Nghĩa |
|---|---|
| Khoản thu, Khoản nợ | |
| Phần tiền hàng, Phần thu thêm | Chia theo đúng tỉ lệ giữa hai phần của khoản nợ. Phần lẻ do làm tròn tính vào tiền hàng |

---

## E. Nhật ký

### 16. Nhật ký sao lưu `(backup_log)` — chỉ chủ
| Cột | Nghĩa |
|---|---|
| Lúc sao lưu, Người làm | |
| Số tổng để đối chiếu | Ví dụ tổng nợ, số đơn, số khách |
| Kết quả thử khôi phục | Khớp / Không khớp, kèm ghi chú |

### 17. Nhật ký thay đổi `(audit_log)`
Tự ghi, không ai sửa được, kể cả chủ.
| Cột | Nghĩa |
|---|---|
| Bảng nào, Dòng nào | |
| Thao tác | Thêm / Sửa |
| Giá trị trước, Giá trị sau | |
| Ai làm, Lúc nào | |

---

## Ai xem và ghi được gì (theo mục 2 của kế hoạch)

| Bảng | Chủ | Kế toán | Bán hàng | Marketing |
|---|---|---|---|---|
| Khách hàng | Tất cả | Xem tất cả; sửa thông tin xuất hóa đơn | Chỉ khách mình phụ trách | Chỉ khách **tiềm năng**, không có cột thu thêm và hóa đơn |
| Sản phẩm, Bảng giá | Xem, sửa | Xem | Xem | Xem sản phẩm |
| Giá vốn | Xem, sửa | Xem | **Không** | **Không** |
| Lời hứa | Tất cả | Xem tất cả | Khách mình phụ trách | Không |
| Đơn, Dòng đơn | Tất cả | Xem tất cả | Khách mình phụ trách | Không |
| Điều chỉnh đơn | Ghi và duyệt | Ghi và duyệt | Ghi, chờ duyệt | Không |
| Công nợ | Tất cả, kèm tổng | Tất cả, kèm tổng; sửa hạn trả, ngày hẹn trả | Khách mình phụ trách, **không có tổng** | Không |
| Tiền thu | Ghi và xác nhận | Ghi và xác nhận | Ghi, **chờ xác nhận** | Không |
| Cài đặt | Xem, sửa | Xem | Xem tỉ lệ mặc định | Không |
| Vai trò, Hồ sơ người dùng | Thêm người, đổi quyền | Xem tên | Xem tên | Xem tên |
| Nhật ký sao lưu | Chỉ chủ | Không | Không | Không |
| Nhật ký thay đổi | Xem | Xem | Không | Không |

---

## Chưa làm ở Bước 0 (để bước sau)

| Phần | Bước |
|---|---|
| Lần nhắc nợ / lần liên hệ, Bước tiếp theo, Ghi chú | Bước 1 (cần cho con số đo "quên hoặc nhắc trễ") |
| Đợt nhập dữ liệu, Số dư đầu kỳ | Bước 1 |
| Bản nháp do AI tạo | Bước 4 |
| Bộ đếm doanh thu năm (tính từ đơn đã giao, không cần bảng riêng) | Bước 5 |
| Tồn kho (dòng biến động) | Giai đoạn sau |

---

## Chủ đã quyết (04/12/2026)

1. **Sửa và hủy đơn:** đơn Nháp hoặc Đã chốt thì người tạo được sửa. Đơn đã giao chỉ thay đổi qua Điều chỉnh. Nhân viên bán hàng hủy đơn Nháp được ngay; hủy đơn Đã chốt thì gửi yêu cầu, chủ duyệt mới hủy.
2. **Kế toán được sửa** hạn trả, ngày khách hẹn trả và thông tin xuất hóa đơn của khách. Mọi lần sửa đều ghi vào Nhật ký thay đổi.
3. **Bỏ cột hạng ưu tiên.**
