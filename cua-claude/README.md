# Cửa thật cho Claude (hai kênh)

Thiết kế: `docs/cua-duet.md` mục 9. **Tình trạng 27/12/2026: chỉ có mã trên nhánh, CHƯA đưa lên đâu, chưa nối gì.** Worker này tách khỏi `duet-thu` và hai Worker của app.

- `/ke-hoach/mcp`: kênh kế hoạch kinh doanh, một công cụ, chỉ đọc số tổng.
- `/cham-khach/mcp`: kênh chăm sóc khách, đọc khách đã tích màu và gửi nháp chờ chủ duyệt.
- Không lưu, không ghi log. Thiếu một cài đặt, hai kênh chung khóa hay chung tài khoản, hoặc lỡ dán khóa quản trị Supabase: cửa từ chối tất cả.

## Thứ tự nối vào bản thử (mỗi bước chờ chủ duyệt)

**Trợ lý làm sau khi được duyệt:** đưa phần máy chủ lên bản thử (kho, chăm khách, rồi `20261229100000`); đưa Worker lên (`cd cua-claude && npx wrangler@4.171.0 deploy`); gửi anh địa chỉ.

**Anh tự làm, không gửi khóa hay mật khẩu nào vào chat:**

1. **Tạo 4 mật khẩu** trong app mật khẩu, mỗi cái 40 chữ và số: khóa cửa kế hoạch, khóa cửa chăm khách, mật khẩu tài khoản trợ lý kế hoạch, mật khẩu tài khoản trợ lý chăm khách. Cả 4 phải khác nhau.
2. **Tạo 2 tài khoản trợ lý** trong Supabase bản thử: Authentication → Users → Add user, hai email khác nhau. Sau đó gán vai trò `assistant_plan` và `assistant` cho đúng tài khoản; trợ lý đưa anh câu lệnh lúc đó.
3. **Dán 7 giá trị** vào Cloudflare: Workers & Pages → `hh86-cua-thu` → Settings → Variables and Secrets, loại **Secret**:

| Tên | Là gì |
|---|---|
| `SUPABASE_KHOA_CONG_KHAI` | Khóa công khai (publishable) của bản thử. Không bao giờ dán khóa secret hay service_role |
| `KHOA_KE_HOACH`, `KHOA_CHAM_KHACH` | Hai khóa cửa |
| `EMAIL_KE_HOACH`, `MAT_KHAU_KE_HOACH` | Tài khoản trợ lý kế hoạch |
| `EMAIL_CHAM_KHACH`, `MAT_KHAU_CHAM_KHACH` | Tài khoản trợ lý chăm khách |

4. **Tắt cho phép huấn luyện** trong cài đặt quyền riêng tư của Claude, nếu đang bật.
5. **Thêm 2 bộ nối trong Claude**, mỗi kênh một cái: Add custom connector → dán địa chỉ → API key → dán đúng khóa của kênh đó → Send as **Authorization: Bearer**.
6. **Bật công tắc** trong app: Báo cáo → Cài đặt, hai công tắc riêng.

## Ngắt

- Nhanh nhất: tắt công tắc trong app, có hiệu lực từ lần gọi kế tiếp.
- Nghi lộ khóa: đổi khóa cửa trong Cloudflare, rồi thêm lại bộ nối.
- Những gì Claude đã đọc nằm trong lịch sử chat của Claude, phải xóa ở đó.

## Thử

`bash supabase/tests/cua_claude/chay.sh` (cơ sở dữ liệu tạm, số giả, không ra mạng).
