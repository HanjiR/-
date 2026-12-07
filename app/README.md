# App HH86 – cách 2 (trang tĩnh + Supabase)

Bước 0: màn đăng nhập, danh sách khách, nhập đơn. Giao diện theo bản mẫu đã duyệt ở `prototype/`.

## Cách hoạt động

- Điện thoại tải các file trong thư mục này, rồi đọc và ghi dữ liệu thẳng với Supabase.
- Ai được xem hoặc ghi gì đều do Supabase quyết (luật RLS trong `supabase/migrations/`). App không tự quyết quyền.
- App chỉ dùng **khóa công khai** của Supabase. Khóa này được thiết kế để nằm trong app. Không có khóa bí mật nào ở đây.
- Không có nút đăng ký. Tài khoản do chủ tạo trên Supabase.
- Mọi chữ trên giao diện nằm trong `messages/vi.js`.

## Các file

| File | Nội dung |
|---|---|
| `index.html`, `styles.css` | Khung giao diện |
| `js/logic.js` | Phần tính toán: tiền hàng, khoản thu thêm, chu kỳ mua, khách trùng |
| `js/app.js` | Đăng nhập, nạp dữ liệu, 2 màn hình, lưu đơn, thêm khách |
| `messages/vi.js` | Chữ tiếng Việt |
| `vendor/supabase-js-2.120.0.js` | Thư viện kết nối Supabase (bản 2.120.0, giấy phép MIT trong `supabase-js-LICENSE.txt`) |
| `vendor/qrcode-generator-2.0.4.js` | Thư viện vẽ mã QR chuyển khoản trên Phiếu giao hàng, chạy ngay trong app, không gọi dịch vụ ngoài (bản 2.0.4, giấy phép MIT trong `qrcode-generator-LICENSE.txt`; chủ duyệt 07/12/2026) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Để cài app lên màn hình chính điện thoại |
| `build.mjs` | Đóng gói vào `dist/app` và ghi `config.js` từ biến môi trường |

## Đóng gói

Cần 2 biến môi trường. Trên Cloudflare, chủ dán chúng vào phần cài đặt; không dán vào code hay chat.

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`: khóa công khai, bắt đầu bằng `sb_publishable_`

```bash
node app/build.mjs
```

Script dừng lại nếu khóa là khóa bí mật (`sb_secret_…`, `service_role`). Sau khi đóng gói, nó quét lại toàn bộ file đầu ra; thấy thứ giống khóa bí mật thì xóa đầu ra.

## Lưu đơn

Một đơn được lưu qua 3 lần gọi:
1. Tạo đơn ở trạng thái Nháp.
2. Thêm các dòng sản phẩm.
3. Chuyển đơn sang Đã xác nhận.

Máy chủ tự tính lại tiền. Sau khi lưu, app so tổng do máy chủ tính với tổng trên màn hình và báo nếu hai số khác nhau. Nếu lỗi giữa chừng, đơn còn ở trạng thái Nháp và app báo số đơn để chủ kiểm tra.

## Giới hạn đã biết (Bước 0)

- App tải toàn bộ khách, đơn và dòng đơn mỗi lần mở. Cách này ổn ở quy mô dữ liệu giả. Trước khi dùng dữ liệu thật phải chuyển sang tải theo trang, vì Supabase trả tối đa 1.000 dòng mỗi lần.
- Chưa có màn quên mật khẩu. Chủ đặt lại mật khẩu trên Supabase.
