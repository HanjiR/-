# HH86 Food — Quy tắc làm việc cho AI

App quản lý khách hàng, đơn hàng, công nợ của HH86 Food. Kế hoạch và mọi quyết định nằm ở `docs/plan.md`. Đọc file đó trước khi làm bất cứ việc gì.
Các bất biến về tiền, kho và quy trình cho mọi thay đổi lớn nằm ở `docs/quy-tac-so-lieu.md`. Mọi thay đổi chạm tiền, kho, bảng hoặc quyền phải giữ đúng file đó.

## Quy tắc

1. **Giao diện tiếng Việt.** Mọi chữ hiện trên giao diện nằm trong file ngôn ngữ riêng (ví dụ `messages/vi.json`), không viết thẳng vào code. Chưa làm nút chuyển sang tiếng Anh.
2. **Giải thích trước khi làm thay đổi lớn.** Nói bằng lời đơn giản: sắp làm gì, vì sao, ảnh hưởng đến đâu.
3. **Không để lộ bí mật.**
   - Không đưa khóa, mật khẩu, token vào code, không in ra màn hình hay log.
   - Bí mật chỉ nằm trong `.env.local`. Mọi file `.env*` đều nằm trong `.gitignore`, trừ `.env.example` (chỉ có tên biến, không có giá trị).
   - Cần khóa thì hướng dẫn chủ tự dán vào đúng chỗ. Không bao giờ xin chủ gửi khóa qua chat.
4. **Làm từng bước nhỏ theo `docs/plan.md`.** Xong mỗi bước thì dừng lại, đưa danh sách "Kiểm tra", và chờ chủ xác nhận rồi mới sang bước sau.
5. **Chỉ dùng dữ liệu giả.** Code, tài liệu và repo không được chứa tên khách, số điện thoại hay số tiền thật.
6. **Không xóa dữ liệu.**
   - Sai thì sửa bằng một dòng điều chỉnh, và có nhật ký thay đổi.
   - Tiền lưu bằng **số nguyên, đơn vị đồng**. Không dùng số thập phân cho tiền.
7. **AI chỉ soạn nháp.** Mọi thứ AI đọc ra từ chat chỉ được lưu sau khi chủ duyệt.
8. **Không bao giờ ghi vào Google Sheet "Sổ khách hàng" cũ.** Chỉ được đọc.
9. **Dừng và hỏi chủ trước** khi làm bất cứ việc gì liên quan đến: chi phí, quyền truy cập, dữ liệu thật, lịch chạy tự động, hoặc đưa app lên mạng.
10. **Ghi lại quyết định ngay.** Khi một quyết định thay đổi, cập nhật `docs/plan.md` ngay lúc đó và ghi rõ ngày (dd/mm/yyyy).
11. **Commit trước mỗi thay đổi lớn và báo chủ.** Thay đổi lớn là thay đổi về bảng dữ liệu, phân quyền hoặc giao diện. Trước khi làm, commit phần đang có để quay lại được, rồi báo chủ mã commit đó.

## Mẫu báo lỗi

Khi chủ báo lỗi, hoặc khi AI báo lỗi cho chủ, dùng mẫu sau:

- **Ở màn hình nào / làm thao tác gì:** …
- **Mong đợi:** điều lẽ ra phải xảy ra.
- **Thực tế:** điều đã xảy ra.
- **Ảnh chụp màn hình:** khoanh đỏ chỗ sai. Ảnh chỉ được chứa dữ liệu giả; nếu lỡ có dữ liệu thật thì che đi trước khi gửi.
