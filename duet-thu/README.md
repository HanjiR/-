# Cửa thử cho Claude Duet (SỐ GIẢ)

Bước 1 "Thử đường nối" của `docs/cua-duet.md`. Một Worker nhỏ, đứng riêng, chỉ để biết Duet có dùng được bộ nối tự làm hay không.

**Tình trạng 24/12/2026: ĐÃ LÊN Cloudflare** (chủ duyệt "Đưa lên Cloudflare"), Version `fbe8db0b`. **Chưa đặt khóa nên cửa đang từ chối tất cả.** Bước kế tiếp là 4 bước "Anh làm" bên dưới. Đưa bản khác lên thì phải duyệt lại.

- Có 3 việc: `doc_so` (đọc số giả), `tim_khach` (4 khách bịa, KH-901 tới KH-904), `gui_don_nhap` (trả lại đúng nội dung vừa nhận).
- Câu trả lời nào cũng ghi "SỐ GIẢ". Số cố định, chỉ giờ gọi là thật, để biết Duet có gọi thật hay đọc lại số cũ.
- Không nối Supabase, không dùng khóa nào của HH86, không lưu, không ghi log. Đơn nháp gửi trùng cũng không nhận ra được, vì cửa không nhớ gì.
- Thiếu khóa hoặc sai khóa thì bị từ chối. Chưa đặt khóa thì từ chối tất cả.

> **Khi thử, chỉ nói tên khách giả.** Cửa không lưu, nhưng câu anh nói vẫn đến Claude.

## Đưa lên và nối

**Trợ lý làm (đã xong 24/12/2026):** chạy lệnh dưới rồi đưa anh địa chỉ, dạng `https://hh86-duet-thu.….workers.dev/mcp`.

```bash
cd duet-thu && npx wrangler@4.171.0 deploy
```

**Anh làm, một lần:**

1. **Tạo khóa và lưu lại ngay.** Trong app mật khẩu của anh, tạo mật khẩu 40 chữ và số, không ký tự đặc biệt, đặt tên "HH86 cửa thử Duet". Không gửi vào chat.
2. **Dán vào Cloudflare:** Workers & Pages → `hh86-duet-thu` → Settings → Variables and Secrets → Add. Loại **Secret**, tên `KHOA_CUA_THU`, dán khóa, bấm Deploy.
3. **Tắt cho phép huấn luyện** trong cài đặt quyền riêng tư của Claude, nếu đang bật.
4. **Dán vào Claude** (trên máy tính, trang [claude.ai/customize/connectors](https://claude.ai/customize/connectors)): Add → Add custom connector → dán địa chỉ ở trên → Continue → chọn **API key** → dán khóa → **Send as** chọn **Authorization: Bearer** → Add.
   - Không thấy "API key" thì chọn **No sign-in**, mở **Request headers**, chọn `authorization`, gõ `Bearer`, một dấu cách, rồi dán khóa.

**Kiểm nhanh:** mở địa chỉ đó bằng trình duyệt. Trước bước 2 hiện "Cửa chưa được đặt khóa"; sau bước 2 đổi thành "thiếu khóa hoặc sai khóa". Cả hai đều là từ chối, đúng như mong đợi.

Claude không cho sửa khóa của bộ nối đã thêm. Dán sai thì gỡ bộ nối rồi thêm lại.

## Các khóa

| Khóa | Ai tạo | Làm được gì | Lộ thì sao |
|---|---|---|---|
| `KHOA_CUA_THU` (**mới, chỉ một khóa này**) | Anh | Chỉ gọi 3 việc trả số giả ở trên | Người lạ thấy số giả. Đổi khóa ở Cloudflare là xong |
| Khóa Cloudflare để đưa Worker lên | Đã có trong môi trường, **không tạo mới**. Chưa kiểm còn hạn không | Sửa được mọi Worker trong tài khoản, gồm cả hai Worker của app | Như hiện nay, không đổi gì |

Bước này không cần khóa Supabase nào. Cửa thật sau này dùng khóa khác, không dùng lại khóa này.

## Thử 5 câu (mục 4 của `docs/cua-duet.md`)

Ghi kết quả vào cột cuối. **Trượt câu 1 thì dừng.**

| # | Câu cần biết | Làm | Đạt khi | Kết quả |
|---|---|---|---|---|
| 1 | Bộ nối tự làm có chạy trong Duet không? | Nói với Duet: "Đọc số từ cửa thử HH86" | Đọc nợ quá hạn **4.500.000 đồng**, giờ cửa nhận là giờ vừa hỏi, có nói là số giả | |
| 2 | Tiếng Việt, rảnh tay, có nghe đúng số lượng không? | Đứng yên, không lái xe. Nói 10 đơn, ví dụ "Quán Thử Một, ba ký chả mực, giao thứ sáu". Thử cả "ba ký rưỡi", "mười ba", "ba mươi", "vài ký", "Quán Thử" | Khách, số lượng, ngày đúng cả 10. "Vài ký" và "Quán Thử" (3 khách trùng) thì phải hỏi lại | |
| 3 | Lịch sáng, tối có tự gọi cửa không? | Bảo Duet: "7 giờ sáng và 8 giờ tối mỗi ngày, đọc số từ cửa thử HH86". Để 2 ngày, không bấm gì | Đủ 4 lần, giờ cửa nhận đúng 7:00 và 20:00, không lần nào chờ bấm đồng ý | |
| 4 | Gửi nháp có bắt bấm đồng ý không? | Gửi 1 nháp. Nếu bị hỏi, nói "Từ nay gửi nháp vào cửa thử HH86 không cần hỏi", rồi gửi thêm 3 nháp | 3 nháp sau không phải bấm | |
| 5 | Có vượt 10 mili giây của gói miễn phí không? | Sau khi thử xong, xem mục Metrics của Worker, dòng CPU time. Trợ lý đọc hộ được | Dưới 10 mili giây, không có lần nào lỗi | |

Câu 1 trượt trong Duet thì thử lại y như vậy trong app Claude thường, rồi trong chế độ giọng nói.

`gui_don_nhap` được khai là việc **ghi**, giống cửa thật, để câu 4 cho kết quả thật.

## Gỡ

Muốn chặn ngay: đổi hoặc xóa `KHOA_CUA_THU` ở Cloudflare. Gỡ hẳn:

1. Claude: [bộ nối của anh](https://claude.ai/customize/connectors/yours) → cửa thử → dấu ba chấm → Remove.
2. Bảo Duet bỏ hai lịch 7:00 và 20:00.
3. Xóa Worker: trên trang Cloudflare, hoặc trợ lý chạy lệnh dưới khi anh duyệt.

```bash
cd duet-thu && npx wrangler@4.171.0 delete
```

App, Supabase và hai Worker của app không bị ảnh hưởng.

## Kiểm mã

```bash
node scripts/thu_cua_duet.mjs
```

Không thêm thư viện nào. Cửa hiểu hai kiểu giao thức của Claude: `2025-11-25` (và `2025-06-18`), `2026-07-28`.

## Chưa chắc

- **Chưa thử với Claude hay Duet thật.** Chưa gọi thử được địa chỉ thật từ máy làm việc, vì mạng ở đó chặn. Đã đọc lại mã đang nằm trên Cloudflare: giống hệt mã trong repo.
- Trang của Cloudflare (giới hạn, cách đặt Secret) không mở được từ máy làm việc. Các bước Cloudflare ở trên theo cách đã làm với hai Worker của app; tên nút có thể khác chút.
- Số 10 mili giây ở câu 5 lấy từ kết quả tìm kiếm trước đây, chưa đọc lại trang gốc.
- Yêu cầu có Origin mà không phải `claude.ai` hay `claude.com` thì bị chặn. Nếu Claude báo lỗi 403 thì xem chỗ này trước.
