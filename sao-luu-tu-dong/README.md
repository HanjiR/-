# Sao lưu tự động hằng ngày (Google Apps Script)

Mỗi ngày khoảng 2–3 giờ sáng (giờ Việt Nam), đoạn chạy này lấy toàn bộ dữ liệu từ Supabase rồi lưu thành một file trong thư mục **"HH86 – Sao lưu (riêng tư)"** trên Google Drive của chủ.

- Đoạn chạy nằm trong tài khoản Google của chủ. Dữ liệu đi thẳng từ Supabase sang Drive, không qua AI, không qua GitHub.
- Thư mục sao lưu không chia sẻ với ai. **Không chia sẻ thư mục này.**
- Không bao giờ xóa file cũ. Mỗi file của dữ liệu giả khoảng 0,6 MB.
- Chạy lỗi thì Google tự gửi email báo lỗi cho chủ.
- Mỗi lần sao lưu xong, Supabase ghi một dòng vào bảng `backup_log`.
- Khôi phục: tải file từ Drive rồi chạy `python3 supabase/sao-luu/sao_luu.py khoi_phuc <file.json> <file.sql>`. Hai cách sao lưu dùng chung một định dạng file.

## File

| File | Nội dung |
|---|---|
| `Code.gs` | Đoạn chạy: `saoLuuHangNgay` (sao lưu), `caiLichHangNgay` (đặt lịch, chạy một lần) |
| `appsscript.json` | Múi giờ Việt Nam; các quyền cần xin: Drive, gọi ra ngoài, đặt lịch |

## Khóa

- Cần **khóa bí mật** Supabase (`sb_secret_…`), vì sao lưu phải đọc được mọi bảng.
- Hàm xuất trên Supabase (`hh86_sao_luu_xuat`) chỉ khóa bí mật gọi được. Khóa công khai và người dùng app gọi vào thì bị chặn (đã thử).
- Khóa nằm ở **Thuộc tính tập lệnh** (Script properties) của Apps Script, trong tài khoản Google của chủ.
- Không dán khóa vào code, vào chat, hay vào bất kỳ file nào.
- Ai vào được tài khoản Google của chủ thì đọc được khóa này, và đằng nào cũng đọc được các file sao lưu. Vì vậy tài khoản Google phải bật xác thực hai bước.

Khi tạo project "HH86 chính thức", phải làm lại với khóa và địa chỉ của project đó.
