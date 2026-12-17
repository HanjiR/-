# Sao lưu tự động hằng ngày (Google Apps Script)

Mỗi ngày khoảng 2–3 giờ sáng (giờ Việt Nam), đoạn chạy này lấy toàn bộ dữ liệu từ Supabase rồi lưu thành một file trong thư mục **"HH86 – Sao lưu (riêng tư)"** trên Google Drive của chủ.

- Đoạn chạy nằm trong tài khoản Google của chủ. Dữ liệu đi thẳng từ Supabase sang Drive, không qua AI, không qua GitHub.
- Thư mục sao lưu không chia sẻ với ai. **Không chia sẻ thư mục này.** Từ phiên bản 3 (17/12/2026), trước khi ghi file đoạn chạy tự kiểm: thư mục phải thuộc tài khoản đang chạy sao lưu, không bật chia sẻ chung (công khai, ai có đường link, trong tổ chức), và không có ai khác trong danh sách người xem hay người sửa. Sai một điều thì dừng, báo lỗi (Google gửi email), **không ghi file**.
- Nhật ký chạy (Nhật ký thực thi) chỉ ghi tên file, số bảng, số dòng. Không ghi số tiền. Tổng nợ, tổng đã thu vẫn được gửi lên bảng `backup_log` trên Supabase như trước (chỉ chủ xem được); phần này không đổi.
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

## Cập nhật Code.gs lên phiên bản 2 (05/12/2026)

Phiên bản 2 tự đếm số bảng, không ghi cứng "17 bảng". Sau này thêm bảng mới (ví dụ bảng lần liên hệ) thì không phải sửa file này nữa.
Chỉ thay nội dung file `Code.gs`. Không đụng vào khóa, không đặt lại lịch.

1. Mở trang script.google.com bằng tài khoản Google đang chạy sao lưu, bấm vào dự án sao lưu HH86.
2. Bên trái bấm **Code.gs**.
3. Bấm vào ô soạn thảo, nhấn **Ctrl + A** (máy Mac: **Cmd + A**) để chọn hết, rồi nhấn **Delete**.
4. Mở file `sao-luu-tu-dong/Code.gs` trong repo này, chép **toàn bộ** nội dung, dán vào ô vừa xóa.
5. Bấm biểu tượng **Lưu** (hình đĩa mềm) hoặc nhấn **Ctrl + S**.
6. Thử chạy một lần: ở thanh trên cùng, chọn hàm **saoLuuHangNgay**, bấm **Chạy**.
7. Xem **Nhật ký thực thi** ở dưới: phải có dòng `Đã sao lưu: HH86-sao-luu-… · 18 bảng · …`
   (từ 05/12/2026 hàm xuất trên Supabase đã có thêm bảng lần liên hệ, nên là 18 bảng, không còn 17;
   sau phần 3 có thêm bảng lần trừ cọc nên là 19 bảng; sau phần 4 có thêm 2 bảng đối chiếu nên là 21 bảng; từ 06/12/2026 có thêm 2 bảng giá vốn dòng đơn và chi phí phát sinh nên là 23 bảng; sau phần Chi phí tháng (06/12/2026) có thêm 3 bảng loại chi phí chung, chi phí chung theo tháng, chốt tháng nên là **26 bảng**. Code.gs phiên bản 2 tự đếm, không cần dán lại).
   Nếu có chữ lỗi màu đỏ thì chụp màn hình phần nhật ký (che khóa nếu lỡ hiện) và gửi lại.
8. Mở thư mục **HH86 – Sao lưu (riêng tư)** trên Google Drive: phải có thêm một file mới, giờ trong tên file đúng lúc vừa chạy.

**Phải dán trước 2 giờ sáng** kể từ ngày hàm xuất có 18 bảng: Code.gs cũ chỉ chấp nhận đúng 17 bảng, nên đêm đó sẽ báo lỗi
(không mất dữ liệu, chỉ thiếu bản sao lưu đêm đó, và Google gửi email báo lỗi).

Không cần chạy lại `caiLichHangNgay`: lịch 2 giờ sáng vẫn giữ nguyên.

## Cập nhật Code.gs lên phiên bản 3 (17/12/2026)

Phiên bản 3: kiểm thư mục còn riêng tư trước khi ghi file, và bỏ số tiền khỏi nhật ký chạy. Không đổi khóa, không đổi lịch, không cần cấp thêm quyền (quyền Drive đã có).

1. Dán lại `Code.gs` như các bước 1–5 ở phần phiên bản 2.
2. Chạy thử hàm **saoLuuHangNgay** một lần. Nhật ký thực thi phải có dòng dạng `Đã sao lưu: HH86-sao-luu-… · 31 bảng · … dòng · nhật ký dòng …`, **không** có số tiền.

### Bài thử

- Tự động (trong repo, không cần Google): `node scripts/kiem_sao_luu_rieng_tu.mjs`. Chạy `Code.gs` với Drive và Supabase giả, thử 8 kiểu thư mục bị chia sẻ (người xem, người sửa, công khai, ai có đường link, trong tổ chức, thư mục của người khác, Drive dùng chung, kết hợp) và một thư mục riêng tư. Mỗi kiểu bị chia sẻ phải dừng, không ghi file, không ghi `backup_log`, báo lỗi không lộ email người được chia sẻ; nhật ký chạy không có số tiền.
- Kiểm tay trên Google (làm một lần sau khi dán phiên bản 3; chỉ cần dữ liệu giả):
  1. Mở thư mục **HH86 – Sao lưu (riêng tư)** trên Drive → **Chia sẻ** → mục "Quyền truy cập chung" chọn **Bất kỳ ai có đường liên kết**.
  2. Về Apps Script, chạy **saoLuuHangNgay**. Mong đợi: báo lỗi đỏ "Thư mục sao lưu đang bật chia sẻ chung …", và trong thư mục **không** có file mới.
  3. Đổi lại "Quyền truy cập chung" thành **Bị hạn chế**. Chạy lại: thành công, có một file mới.
  4. (Tùy chọn) Thêm một tài khoản Google khác của chủ làm **Người xem**, chạy lại: phải báo lỗi "đang chia sẻ cho 1 người khác ngoài chủ", không có file mới. Xóa người đó, chạy lại: thành công.
