# Luật xem hỏi vai một lần cho cả câu

Ghi 30/12/2026. Chủ DUYỆT ngày 30/12/2026: viết và thử trên nhánh `claude/luat-quyen-nhanh` (tách từ `e6789a8`). **Chưa áp lên bản thử hay bản chính; mỗi lần đưa lên phải duyệt riêng.** Chỉ số giả.

Migration: `supabase/migrations/20261230100000_luat_xem_nhanh.sql`. Lý do và số đo gốc: `docs/do-tai-lon.md` ở nhánh `claude/do-tai-lon`, mục 5 số 1.

## 1. Đổi gì

Khi app đọc một bảng, máy chủ hỏi "người này là vai gì" lại ở **từng dòng**. Nay hỏi **một lần cho cả câu**. Chỉ đổi điều kiện (`USING`) của 32 luật XEM. Ai xem được gì vẫn như cũ. Không đổi luật ghi, sửa, xóa, hàm, bảng, cột hay quyền cấp.

| Nhóm | Bảng | Luật mới |
|---|---|---|
| 1. Theo khách (15) | `contacts`, `credit_releases`, `delivery_reversals`, `deposit_uses`, `orders`, `payments`, `promises`, `receivables`, `refunds`, `return_shippings`, `returned_goods`, `order_lines`, `order_adjustments`, `payment_allocations`, `balance_checks` | Là chủ hoặc kế toán (hỏi một lần), **hoặc** đúng luật cũ |
| 2. Theo vai (17) | `group_prices`, `settings`, `cash_checks`, `expense_categories`, `order_expenses`, `order_line_costs`, `product_costs`, `stock_lot_costs`, `stock_lots`, `stock_moves`, `stock_products`, `stock_reviews`, `supplier_items`, `supplier_moves`, `suppliers`, `audit_log`, `month_closes` | Đúng luật cũ, bọc trong `(select …)` |

**Vì sao nghĩa không đổi.** Vai chỉ phụ thuộc người đang đăng nhập, không phụ thuộc dòng. Với chủ và kế toán, luật cũ của nhóm 1 luôn đúng khi dòng cha có thật; `order_id`, `order_line_id`, `receivable_id` đều bắt buộc có và có khóa ngoại nên dòng cha luôn có. Vai khác vẫn xét từng dòng như cũ.

**Chốt an toàn.** Migration so 32 luật đang có với bản đã soát. Khác một luật thì dừng với `HH86_LUAT_KHAC` và nêu tên bảng. Phải chạy cả file trong một giao dịch để dừng là không đổi gì.

### Để nguyên, không sửa

- `backup_log`: luật này gồm cả ghi, sửa, xóa (`for all`).
- `monthly_expenses`: có phần xét nhóm Lương theo từng dòng, không nằm trong 32 luật đã đo; bảng nhỏ.
- `customer_groups`, `products`, `profiles`, `roles`: hỏi `my_role() is not null`, không phải `has_role`; bảng nhỏ.
- `customers`: đã hỏi một lần từ trước.
- **Vai bán hàng không nhanh lên:** vẫn phải xét từng khách. Đo thẳng bằng SQL ở 10.000 đơn, đọc dòng đơn mất 2,9 giây trước, 2,7 giây sau. Để làm cùng đợt tối ưu nhân viên.

## 2. Đo ở 10.000 đơn, trước và sau

Cùng một cụm PostgreSQL 16 tạm, cùng mã app `e6789a8`, vai chủ, mỗi số một lần đo. Điện thoại là giả lập (CPU chậm 4 lần, 10 Mbps). Không phải Supabase thật.

| | Trước | Sau |
|---|---|---|
| Cộng thời gian các câu đọc ở máy chủ | 24,9 giây | 1,3 giây |
| Câu chậm nhất (`receivable_balances`; hạn là 8 giây) | 5,9 giây | 0,2 giây |
| Mở app, máy tính | 13,2 giây | 2,6 giây |
| Lưu một đơn, máy tính | 13,0 giây | 2,1 giây |
| Mở app, điện thoại giả lập | 19,5 giây | 8,9 giây |
| Lưu một đơn, điện thoại giả lập | 16,9 giây | 7,7 giây |

Tổng nợ, tiền hàng, lãi tháng trên màn khớp PostgreSQL từng đồng ở cả hai lượt. Phần còn lại trên điện thoại là tải dữ liệu về và tính trong app.

## 3. Bài thử

`bash supabase/tests/luat_quyen/chay.sh`: **21/21**, trên PostgreSQL 16 và 17.12.

- **Cấu trúc:** chỉ đúng 32 luật khác trước, và chỉ khác `USING`.
- **So từng dòng:** 14 người × 47 bảng và khung nhìn = 658 cặp, nội dung đọc được y như cũ. Gồm đủ bảy vai, hai bán hàng, ba tài khoản bị khóa (chủ, kế toán, bán hàng), người không có hồ sơ, chưa đăng nhập, và phiên không có mã người.
- **Số lần hỏi quyền:** chủ đọc một bảng thì hỏi nhiều nhất 2 lần, không tăng theo số dòng.
- **Ca phá:** cố ý viết sai từng luật (mở cho mọi người, đóng hết, thêm bán hàng, bỏ phần xét từng khách, quên kế toán, mở cho tài khoản bị khóa…). Phép so thấy đủ ở mọi bảng.
- **Quay lại:** mọi luật và mọi thứ đọc được về y như cũ.

**Đính chính:** phép so nhanh "294 cặp, không cặp nào khác" trong `docs/do-tai-lon.md` có chỗ hở. `settings` và `returned_goods` có cột bị giấu, đọc cả dòng thì chỉ nhận lỗi quyền nên hai bảng đó thật ra chưa được so. Bài thử này chỉ đọc các cột được cấp nên đã so đủ.

**Bài thử có sẵn, chạy lại trên bản mới, đều đạt:**

| Bộ | Kết quả |
|---|---|
| 41 bài SQL `supabase/tests/*_kiem_thu.sql` | 2.916 mục đạt, 0 trượt; từng bài cùng số với `e6789a8` |
| Tự kiểm mỗi đêm | 804 |
| Kho nhiều người ghi; gộp kho và quyền từng vai; nhập số | 93; 11; 143 |
| Chăm khách (máy chủ; bộ lọc hai khổ) | 141; 220 và 286 |
| Cửa Claude; đơn nháp qua cửa kế hoạch | 384; 168 |
| Mã lần ghi; phiếu và QR; lãi tháng; trùng giờ | 86; 186; 16; 45 |
| Nghi trùng; đơn trùng; khóa khách; đồng thời | 34; 21; 24; 54 |
| Bốn bộ tệp dán (tự kiểm, bản thử, cửa, ô màu); sao lưu và khôi phục | 44 và 44, 65, 283, 63; 15 |
| Ngẫu nhiên | 400 chuỗi thường và 200 chuỗi có kho: 0 chuỗi vỡ quy tắc |
| Trình duyệt nối PostgreSQL thật: Hai máy, Kho, NCC | 692; 259; 513 |
| Hủy cùng lúc; máy chủ giả so với SQL | 86; 44 |

Hai bài Kho và Nhập số dựng thêm một bản "chưa có kho". Migration này sửa cả luật bảng kho nên không chạy được trên bản đó; đã thêm tên file vào danh sách bỏ qua sẵn có, như các file cần bảng kho khác. Không bỏ mục kiểm nào, số mục đạt vẫn bằng bản cũ.

**Chưa chạy:** Supabase thật; PostgREST thật (máy này không có chương trình); bộ gõ số Nhập đơn; các bộ trình duyệt dùng máy chủ giả (không đi qua luật quyền, app không đổi); 1.000 chuỗi ngẫu nhiên; các bài cũ trên PostgreSQL 17. Tệp dán tay chưa có migration này.

## 4. Quay lại luật cũ

Chạy `supabase/tests/luat_quyen/quay_lai.sql`. File đưa đúng 32 luật về như trước, trong một giao dịch, không đụng dữ liệu, chạy lại nhiều lần được. App không cần đổi gì vì app không biết luật nào đang dùng. Nếu có sổ migration thì xóa dòng `20261230100000` trong sổ để sau này áp lại được.

Làm trên bản thử hay bản chính thì cần chủ duyệt riêng, như lúc áp.
