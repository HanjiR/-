# App HH86 – cách 2 (trang tĩnh + Supabase)

Bước 0: màn đăng nhập, danh sách khách, nhập đơn. Giao diện theo bản mẫu đã duyệt ở `prototype/`.

## Cách hoạt động

- Điện thoại tải các file trong thư mục này, rồi đọc và ghi dữ liệu thẳng với Supabase.
- Ai được xem hoặc ghi gì đều do Supabase quyết (luật RLS trong `supabase/migrations/`). App không tự quyết quyền.
- App chỉ dùng **khóa công khai** của Supabase. Khóa này được thiết kế để nằm trong app. Không có khóa bí mật nào ở đây.
- Không có nút đăng ký. Tài khoản do chủ tạo trên Supabase.
- Mọi chữ trên giao diện nằm trong `messages/vi.js` (màn Kho: `messages/kho.vi.js`).

## Các file

| File | Nội dung |
|---|---|
| `index.html`, `styles.css` | Khung giao diện |
| `js/logic.js` | Phần tính toán: tiền hàng, khoản thu thêm, chu kỳ mua, khách trùng |
| `js/app.js` | Đăng nhập, nạp dữ liệu, 2 màn hình, lưu đơn, thêm khách |
| `js/cham_khach.js` | Chăm khách nối với Claude: lời khách chờ gửi, duyệt nháp, tên gọi tắt, công tắc (chỉ chủ; máy chủ chưa có phần này thì tự ẩn) |
| `messages/vi.js` | Chữ tiếng Việt |
| `js/kho.js`, `kho.css`, `messages/kho.vi.js` | Màn Kho (bước 3) |
| `vendor/supabase-js-2.120.0.js` | Thư viện kết nối Supabase (bản 2.120.0, giấy phép MIT trong `supabase-js-LICENSE.txt`) |
| `vendor/qrcode-generator-2.0.4.js` | Thư viện vẽ mã QR chuyển khoản trên Phiếu giao hàng, chạy ngay trong app, không gọi dịch vụ ngoài (bản 2.0.4, giấy phép MIT trong `qrcode-generator-LICENSE.txt`; chủ duyệt 07/12/2026) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Để cài app lên màn hình chính điện thoại |
| `build.mjs` | Đóng gói vào `dist/app`; khi chạy ở máy thì ghi thêm `config.js` từ biến môi trường (xem "Đóng gói") |

## Đóng gói

`build.mjs` đóng gói app vào `dist/app` và gắn mã phiên bản. Có **hai cách**, chọn bằng biến `HH86_CONFIG_FROM_SERVER`.

### Biến môi trường

| Biến | Giá trị | Dùng khi nào |
|---|---|---|
| `HH86_CONFIG_FROM_SERVER` | `1` hoặc để trống | `1`: đóng gói để đưa lên Cloudflare. **Không** ghi `config.js`, không cần khóa; `config.js` do `cloudflare/worker.js` trả về từ cài đặt của từng Worker (xem `cloudflare/README.md`). Để trống: đóng gói chạy ở máy, ghi `config.js` từ 3 biến dưới. |
| `SUPABASE_URL` | `https://<mã project>.supabase.co` | Chỉ khi chạy ở máy (`HH86_CONFIG_FROM_SERVER` trống). |
| `SUPABASE_PUBLISHABLE_KEY` | khóa công khai `sb_publishable_…` | Chỉ khi chạy ở máy. Chủ tự đặt trong `.env.local`; không dán vào code hay chat. |
| `HH86_ENV` | `thu` (bản chạy thử) hoặc `chinh` (bản chính thức) | Chỉ khi chạy ở máy. Ghi vào `config.js` thành `env`, để app hiện dải "BẢN CHẠY THỬ" (vàng) hay "BẢN CHÍNH THỨC" (xanh). Chỉ được nhận khi khớp `SUPABASE_URL` theo `cloudflare/du-an.mjs`; thiếu, sai chữ, hoặc lệch địa chỉ thì `env` để trống và app hiện dải đỏ "KHÔNG XÁC ĐỊNH ĐƯỢC ĐANG Ở BẢN NÀO". Trên Cloudflare, `HH86_ENV` nằm trong `cloudflare/wrangler.jsonc`, không đặt ở đây. |

### Đóng gói để đưa lên Cloudflare

```bash
HH86_CONFIG_FROM_SERVER=1 node app/build.mjs
```

Cách này chỉ cần thư mục `app/`. Các bước tiếp theo (gói vào worker, đưa lên đúng Worker) ở `cloudflare/README.md`.

### Đóng gói chạy ở máy

```bash
HH86_ENV=thu node app/build.mjs
```

(`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` lấy từ `.env.local` của chủ.)

**Cần giữ cả `cloudflare/du-an.mjs`** cạnh thư mục `app/` (đúng cấu trúc repo: `app/build.mjs` đọc `../cloudflare/du-an.mjs` để xét `HH86_ENV`). Chép riêng thư mục `app/` ra chỗ khác rồi đóng gói kiểu này sẽ báo lỗi không tìm thấy `du-an.mjs`. Đóng gói cho Cloudflare (`HH86_CONFIG_FROM_SERVER=1`) không đọc file này.

### Chốt an toàn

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
