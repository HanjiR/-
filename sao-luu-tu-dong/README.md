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

## Cập nhật Code.gs lên phiên bản 3.1 (17/12/2026)

Phiên bản 3 (Codex soát `4764d5f`): kiểm thư mục còn riêng tư trước khi ghi file, bỏ số tiền khỏi nhật ký chạy.
Phiên bản 3.1 (Codex soát `a4e581a`): báo lỗi chỉ có mã HTTP, tên hàm và mã lỗi đã lọc (không đưa nội dung phản hồi thô của Supabase vào báo lỗi hay email); xin thêm quyền đọc email tài khoản (`userinfo.email`), vì phần kiểm riêng tư cần biết tài khoản đang chạy là ai.
Không đổi khóa, không đổi lịch.

1. Dán lại `Code.gs` như các bước 1–5 ở phần phiên bản 2.
2. Dán lại `appsscript.json`: bên trái bấm **Cài đặt dự án** (bánh răng) → tích **Hiện tệp kê khai "appsscript.json" trong trình chỉnh sửa**. Về trình chỉnh sửa, bấm **appsscript.json**, chọn hết (**Ctrl + A**), xóa, dán toàn bộ nội dung file `sao-luu-tu-dong/appsscript.json` trong repo này, bấm **Lưu**.
3. **Cấp lại quyền:** chọn hàm **saoLuuHangNgay**, bấm **Chạy**. Google hiện hộp "Cần cấp quyền" vì có quyền mới (xem địa chỉ email của bạn): bấm **Xem lại quyền**, chọn đúng tài khoản Google đang chạy sao lưu, bấm **Cho phép**. Không cấp lại thì lần chạy theo lịch đêm đó sẽ báo lỗi (không mất dữ liệu, chỉ thiếu bản sao lưu đêm đó).
4. Nhật ký thực thi phải có dòng dạng `Đã sao lưu: HH86-sao-luu-… · 31 bảng · … dòng · nhật ký dòng …`, **không** có số tiền.
5. **Kiểm một lần chạy theo lịch:** sáng hôm sau mở Apps Script → **Lần thực thi** (biểu tượng danh sách bên trái): lần chạy lúc 2–3 giờ sáng của hàm `saoLuuHangNgay` phải ở trạng thái **Đã hoàn tất**, và thư mục sao lưu có thêm một file mới đúng giờ đó. Nếu báo lỗi quyền thì làm lại bước 3.

### Bài thử

- Tự động (trong repo, không cần Google): `node scripts/kiem_sao_luu_rieng_tu.mjs`. Chạy `Code.gs` với Drive và Supabase giả: 8 kiểu thư mục bị chia sẻ (người xem, người sửa, công khai, ai có đường link, trong tổ chức, thư mục của người khác, Drive dùng chung, kết hợp) và một thư mục riêng tư; mỗi kiểu bị chia sẻ phải dừng, không ghi file, không ghi `backup_log`, báo lỗi không lộ email người được chia sẻ; nhật ký chạy không có số tiền; Supabase trả lỗi kèm số tiền hay email thì báo lỗi không chứa chúng; `appsscript.json` có quyền `userinfo.email`.
- Kiểm tay chốt chia sẻ trên Google.

  > ⚠️ **Tuyệt đối không đổi quyền chia sẻ của thư mục "HH86 – Sao lưu (riêng tư)" đang chứa bản sao lưu thật**, kể cả "thử một chút rồi tắt": trong lúc bật, file sao lưu có thể bị mở hoặc bị lập chỉ mục. Chỉ thử trên **một dự án Apps Script thử riêng** và **một thư mục trống** như dưới đây. Dự án thử **không cần và không được dán khóa Supabase**.

  1. Trên Google Drive, tạo một thư mục **trống** mới, đặt tên ví dụ "HH86 thử chốt chia sẻ (trống)". Mở thư mục, copy mã thư mục ở cuối địa chỉ trang (phần sau `folders/`).
  2. Vào script.google.com → **Dự án mới**, đặt tên "HH86 thử chốt chia sẻ". Dán toàn bộ `Code.gs` (như bước dán ở trên). **Không** dán khóa, **không** chạy `caiLichHangNgay`, **không** chạy `saoLuuHangNgay`.
  3. Trong dự án thử: **Cài đặt dự án** → **Thuộc tính tập lệnh** → thêm thuộc tính `THU_MUC_ID` = mã thư mục trống vừa copy. Lưu.
  4. Chọn hàm **kiemThuMucRiengTu**, bấm **Chạy** (cấp quyền nếu được hỏi). Mong đợi: nhật ký "Thư mục sao lưu đang riêng tư." Hàm này chỉ đọc thư mục theo `THU_MUC_ID`: gõ sai mã hay chưa đặt mã thì báo lỗi "Không tìm thấy thư mục…" / "Chưa đặt THU_MUC_ID…", **không tự tạo thư mục mới** và không đổi `THU_MUC_ID`.
  5. Mở thư mục **trống** → **Chia sẻ** → "Quyền truy cập chung" chọn **Bất kỳ ai có đường liên kết**. Chạy lại **kiemThuMucRiengTu**: phải báo lỗi đỏ "Thư mục sao lưu đang bật chia sẻ chung …".
  6. Đổi lại thành **Bị hạn chế**. (Tùy chọn) thêm một tài khoản Google khác của chủ làm **Người xem** của thư mục trống, chạy lại: phải báo lỗi "đang chia sẻ cho 1 người khác ngoài chủ". Xóa người đó, chạy lại: báo "đang riêng tư".
  7. Xong thì xóa dự án thử và thư mục trống (không đụng dự án sao lưu thật).
