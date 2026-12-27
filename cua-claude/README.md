# Cửa thật cho Claude (ba kênh)

Thiết kế: `docs/cua-duet.md` mục 9. **Tình trạng 27/12/2026: chỉ có mã trên nhánh, CHƯA đưa lên đâu, chưa nối gì.** Worker này tách khỏi `duet-thu` và hai Worker của app.

- `/ke-hoach/mcp`: kênh kế hoạch kinh doanh, chỉ đọc số tổng. Có `DON_NHAP = bat` thì thêm tra khách, gửi đơn nháp, xem nháp; nháp chờ chủ duyệt trong app.
- `/kiem-app/mcp`: kênh check-hh86-app, chỉ tra mã, gửi và xem đơn nháp; không đọc số tổng. Chỉ kênh này và PTKD gửi được đơn nháp.
- `/cham-khach/mcp`: kênh chăm sóc khách, đọc khách đã tích màu và gửi nháp chờ chủ duyệt.
- Không lưu, không ghi log. Thiếu một cài đặt, các kênh chung khóa hay chung tài khoản, hoặc lỡ dán khóa quản trị Supabase: cửa từ chối tất cả.

## Thứ tự nối (bản thử trước, bản chính sau; mỗi bước chờ chủ duyệt)

**A. Máy chủ:** làm bước 1 tới 3 của `supabase/dan-tay/cua_ke_hoach.md`: xem trước, dán tệp SQL, tạo tài khoản cho kênh PTKD. Kênh chăm khách cũng cần một tài khoản riêng: làm lại đúng bước 3 với email khác và đổi `'assistant_plan'` thành `'assistant'`.

**B. Trợ lý làm sau khi được duyệt:** đưa Worker lên rồi gửi anh địa chỉ. Bản thử: `cd cua-claude && npx wrangler@4.171.0 deploy --env=""`. Bản chính: `… deploy --env chinh`.

**C. Anh tự làm, không gửi khóa hay mật khẩu nào vào chat:**

1. **Dán 7 giá trị** vào Cloudflare: Workers & Pages → `hh86-cua-thu` (bản chính: `hh86-cua-chinh`) → Settings → Variables and Secrets, loại **Secret**:

| Tên | Là gì |
|---|---|
| `SUPABASE_KHOA_CONG_KHAI` | Khóa công khai (publishable) của đúng bản đó. Không bao giờ dán khóa secret hay service_role |
| `KHOA_KE_HOACH`, `KHOA_CHAM_KHACH` | Hai khóa cửa, mỗi khóa 40 chữ và số, tự tạo trong app mật khẩu |
| `EMAIL_KE_HOACH`, `MAT_KHAU_KE_HOACH` | Tài khoản trợ lý kế hoạch |
| `EMAIL_CHAM_KHACH`, `MAT_KHAU_CHAM_KHACH` | Tài khoản trợ lý chăm khách |

   Chỉ mở kênh PTKD trước thì bỏ trống ba giá trị `…_CHAM_KHACH`: kênh chăm khách tự từ chối mọi lần gọi.

2. **Tắt cho phép huấn luyện** trong cài đặt quyền riêng tư của Claude, nếu đang bật.
3. **Thêm bộ nối trong Claude**, mỗi kênh một cái: Add custom connector → dán địa chỉ (`…/ke-hoach/mcp` hoặc `…/cham-khach/mcp`) → API key → dán đúng khóa của kênh đó → Send as **Authorization: Bearer**.
4. **Bật công tắc** trong app: Hôm nay → Cài đặt, hai công tắc riêng.
5. **Thử:** trong kênh PTKD hỏi "đọc số kế hoạch kinh doanh". Tổng công nợ phải bằng số ở màn Hôm nay.

**D. Đơn nháp, làm sau khi đọc số đã chạy ổn:** theo `supabase/dan-tay/cua_don_nhap.md`. Chỉ thêm biến `DON_NHAP` (loại Text, giá trị `bat`) và bật công tắc thứ hai trong app; kênh PTKD không cần khóa hay tài khoản mới. Kênh check-hh86-app: thêm `KHOA_KIEM_APP`, `EMAIL_KIEM_APP`, `MAT_KHAU_KIEM_APP` (loại Secret), theo bước 4 của tệp đó.

Bản thử và bản chính không dùng chung khóa, tài khoản hay bộ nối.

## Ngắt

- Nhanh nhất: tắt công tắc trong app, có hiệu lực từ lần gọi kế tiếp.
- Nghi lộ khóa: đổi khóa cửa trong Cloudflare, rồi thêm lại bộ nối.
- Những gì Claude đã đọc nằm trong lịch sử chat của Claude, phải xóa ở đó.

## Thử

`bash supabase/tests/cua_claude/chay.sh` (cơ sở dữ liệu tạm, số giả, không ra mạng).
