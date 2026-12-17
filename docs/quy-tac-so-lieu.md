# Quy tắc số liệu — HH86 Food

Ghi 17/12/2026. File này là các điều **luôn phải đúng** (bất biến) về tiền và kho, và quy trình bắt buộc cho mọi thay đổi lớn.
Mọi thay đổi chạm vào tiền, kho, bảng dữ liệu hay quyền phải giữ đúng các điều dưới đây. Có điều nào cần đổi thì hỏi chủ, chủ "duyệt" rồi mới sửa file này, ghi ngày.

Chi tiết từng quyết định nằm ở `docs/plan.md`. File này chỉ giữ phần cốt lõi, ngắn, để soát nhanh.

---

## A. Bất biến về tiền

1. **Công nợ = tổng phải thu của các đơn đã giao − phần tiền đã phân bổ vào đơn ± điều chỉnh đã duyệt.**
   - Đơn chưa giao, đơn đã hủy không tạo nợ (trừ phần chi phí đã ghi riêng theo quy tắc hủy).
   - Điều chỉnh chờ duyệt hoặc bị từ chối không làm đổi nợ.
2. **Mỗi đồng tiền thu vào nằm đúng một chỗ:**
   tiền thu = phân bổ vào đơn + trả trước còn lại + cọc chưa dùng + đã hoàn cho khách + đang giữ chờ duyệt.
   Không đồng nào bị đếm hai lần, không đồng nào bị mất.
3. **Lãi tháng của máy chủ = lãi tháng app hiện**, từng dòng (tiền hàng, giá vốn, cước, chi phí, hàng hoàn hỏng, chi phí chung). Lệch dù 1 đồng là lỗi. Bộ thử `supabase/tests/khop_lai_thang/` kiểm điều này.
4. **Tiền hàng ròng của một dòng đơn và số lượng không bao giờ âm** (sau chiết khấu, đổi giá, trả hàng).
5. **Hàng hoàn về không vượt số đã giao, tính theo từng nguồn** (từng dòng đơn, từng mức giá, từng lần giao). Hai lần trả cộng lại cũng không vượt.
6. **Không xóa. Chỉ điều chỉnh.** Sai thì ghi một dòng điều chỉnh (đối ứng) và có nhật ký thay đổi: ai, lúc nào, vì sao.
7. **Giờ Việt Nam** (`Asia/Ho_Chi_Minh`) cho mọi ngày, tháng, kỳ báo cáo, ngày chốt. Máy chủ lưu giờ có múi giờ; so giờ theo thời gian thật, không so chuỗi.
8. **Tiền là số nguyên, đơn vị đồng.** Không dùng số thập phân cho tiền. Chỗ nào phải chia (chiết khấu, thu thêm theo %) thì làm tròn theo một quy tắc duy nhất, máy chủ và app giống nhau, và phần dư dồn vào "miếng cuối" để tổng khớp.
9. **App không được tính từ dữ liệu có thể bị cắt ở 1.000 dòng.** Mọi lần tải cả bảng đi theo trang, có số đếm thật từ máy chủ; tải thiếu, trùng dòng hay không có số đếm thì app dừng, báo "Dữ liệu tải về chưa đủ", không hiện số nào (lỗi `HH86_DATA_INCOMPLETE`).

Nguyên tắc chủ đặt: **thà chặn nhầm còn hơn tính sai tiền.** Khi không chắc thứ tự hay số liệu, máy chủ từ chối với mã lỗi rõ ràng, không đoán.

---

## B. Quy tắc Kho

(Áp dụng khi làm phần kho thành phẩm; xem mục 3.3 của `docs/plan.md`.)

1. **Tồn cuối = tồn đầu + nhập − xuất ± chênh lệch kiểm đếm − hao hụt**, theo từng sản phẩm, từng kỳ. **Tồn không bao giờ âm**: lệnh nào làm tồn âm thì bị chặn.
2. **Mỗi lần xuất gắn với đúng một nguồn:** một đơn giao, hoặc một phiếu hao hụt. Không có xuất "trống".
3. **Hủy hoặc trả là một dòng đối ứng**, không sửa hay xóa dòng cũ (giống quy tắc tiền).
4. **Giá vốn của đơn lấy theo lô, nhập trước xuất trước (FIFO).** Mỗi dòng xuất ghi rõ lấy từ lô nào, bao nhiêu, giá bao nhiêu.
5. **Giá vốn kho phải khớp với giá vốn trong lãi tháng.** Tổng giá vốn các dòng xuất cho đơn giao trong tháng = dòng giá vốn của lãi tháng. Lệch là lỗi.
6. **Hàng hoàn về:** còn bán lại được thì **nhập lại kho** (về đúng lô, đúng giá vốn đã xuất); hỏng thì ghi **hao hụt** (không nhập kho bán được).

---

## C. Quy trình cho mọi thay đổi lớn

Thay đổi lớn: chạm tiền, kho, bảng dữ liệu, quyền, hoặc giao diện (xem quy tắc 11 trong `CLAUDE.md`).

1. **Viết bất biến trước.** Trước khi sửa mã, ghi rõ điều gì phải luôn đúng sau thay đổi (thêm vào file này hoặc vào mục tương ứng của `docs/plan.md`).
2. **Bài thử tái hiện trước.** Viết bài thử cho đúng tình huống lỗi hoặc tính năng; chạy trên mã cũ phải **thất bại**. Rồi mới sửa, chạy lại phải đạt.
3. **Mở rộng bộ ngẫu nhiên.** Thêm loại thao tác mới vào bộ thử ngẫu nhiên (`supabase/tests/hoi_quy_ngau_nhien_kiem_thu.sql`), chạy đủ số chuỗi; mọi bất biến ở mục A, B phải giữ.
4. **Codex soát độc lập.** Chủ đưa commit cho Codex soát; AI đưa sẵn đoạn chữ để chủ dán. Mọi lỗi Codex tìm ra đi lại từ bước 2.
5. **Chỉ lên bản chính khi Codex ghi "không thấy lỗi mới nặng" trên đúng commit sẽ đưa lên.** Commit khác (dù chỉ khác một dòng mã) thì soát lại.
6. **Chạy thử nhỏ song song với Sổ Google.** Trước khi dùng hẳn, chạy một nhóm nhỏ song song: số trên app so với Sổ "Sổ khách hàng" (chỉ đọc Sổ, **không bao giờ ghi vào Sổ**). Lệch thì dừng, tìm nguyên nhân.

Đưa lên bản chính, đụng dữ liệu thật, đổi quyền, đổi bảng, thêm thư viện: luôn hỏi chủ và chờ "duyệt" (quy tắc 9 trong `CLAUDE.md`).
