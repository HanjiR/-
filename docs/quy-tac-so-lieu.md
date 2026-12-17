# Quy tắc số liệu — HH86 Food

Ghi 17/12/2026. File này là các điều **luôn phải đúng** (bất biến) về tiền và kho, và quy trình bắt buộc cho mọi thay đổi lớn.
Mọi thay đổi chạm vào tiền, kho, bảng dữ liệu hay quyền phải giữ đúng các điều dưới đây. Có điều nào cần đổi thì hỏi chủ, chủ "duyệt" rồi mới sửa file này, ghi ngày.

Chi tiết từng quyết định nằm ở `docs/plan.md`. File này chỉ giữ phần cốt lõi, ngắn, để soát nhanh.

---

## A. Bất biến về tiền

1. **Công nợ = tổng các khoản phải thu còn hiệu lực − phần tiền đã phân bổ vào các khoản đó ± điều chỉnh đã duyệt.** (sửa 17/12/2026, Codex soát `a4e581a`)
   Khoản phải thu đến từ đủ các nguồn sau, không bỏ nguồn nào:
   - **đơn đã giao** (tiền hàng + khoản thu thêm, sau chiết khấu);
   - **nợ đầu kỳ** (danh sách công nợ chủ lập lúc chuyển dữ liệu, mỗi khoản có nguồn);
   - **nợ cước riêng** (cước gửi/hoàn HH86 trả hộ, khách chịu);
   - **nợ hàng hỏng khi hủy đơn hoặc trả hàng** (phần hàng hỏng khách chịu).
   "Còn hiệu lực" là chưa bị bỏ (bỏ bằng dòng đối ứng, không xóa). Đơn chưa giao, đơn đã hủy không tạo nợ tiền hàng.
   Điều chỉnh chờ duyệt hoặc bị từ chối không làm đổi nợ.
2. **Mỗi đồng tiền thu vào nằm đúng một chỗ:**
   tiền thu = phân bổ vào đơn + trả trước còn lại + cọc chưa dùng + đã hoàn cho khách + đang giữ chờ duyệt.
   Không đồng nào bị đếm hai lần, không đồng nào bị mất.
3. **Lãi tháng của máy chủ = lãi tháng app hiện**, từng dòng (tiền hàng, giá vốn, cước, chi phí, hàng hoàn hỏng, chi phí chung). Lệch là lỗi. Bộ thử `supabase/tests/khop_lai_thang/` kiểm điều này.
   **Ngoại lệ đã biết, chủ bảo chỉ ghi, không sửa (15/12/2026):** giá vốn của phần bớt là số âm và rơi đúng nửa đồng thì có thể lệch **0,5 đồng** (làm ra 1 đồng) do làm tròn. Xem `docs/plan.md`, mục "Việc để làm sau". Ngoài trường hợp này, lệch dù 1 đồng vẫn là lỗi.
4. **Tiền hàng ròng của một dòng đơn và số lượng không bao giờ âm** (sau chiết khấu, đổi giá, trả hàng).
5. **Hàng hoàn về không vượt số đã giao, tính theo từng nguồn** (từng dòng đơn, từng mức giá, từng lần giao). Hai lần trả cộng lại cũng không vượt.
6. **Không xóa. Chỉ điều chỉnh.** Sai thì ghi một dòng điều chỉnh (đối ứng) và có nhật ký thay đổi: ai, lúc nào, vì sao.
7. **Giờ Việt Nam** (`Asia/Ho_Chi_Minh`) cho mọi ngày, tháng, kỳ báo cáo, ngày chốt. Máy chủ lưu giờ có múi giờ; so giờ theo thời gian thật, không so chuỗi.
8. **Tiền là số nguyên, đơn vị đồng.** Không dùng số thập phân cho tiền. Chỗ nào phải chia (chiết khấu, thu thêm theo %) thì làm tròn theo một quy tắc duy nhất, máy chủ và app giống nhau, và phần dư dồn vào "miếng cuối" để tổng khớp.
   **Ngoại lệ làm tròn 1 đồng đã biết** (chủ bảo chỉ ghi, chưa sửa; chi tiết và ví dụ ở `docs/plan.md`, mục "Việc để làm sau"):
   - giá vốn âm đúng nửa đồng: lệch 0,5 đồng (xem A3);
   - hủy đơn có nhiều lần trả hàng mà khách chịu cả hai lần: khoản thu thêm có thể lệch 1 đồng khi làm tròn đúng nửa đồng (ví dụ 9.045 thành 9.046);
   - đơn đã hủy có thể hiện −1 đồng sau khi bỏ dòng hàng hỏng khách chịu theo một thứ tự đặc biệt (tiền ở máy chủ đúng).
   Ngoài các trường hợp này, lệch 1 đồng là lỗi.
9. **App không được tính từ dữ liệu bị cắt.** (sửa 17/12/2026, chủ duyệt) Supabase cắt mỗi lần trả dữ liệu ở **Max rows** (mặc định 1.000). Max rows phải đặt **50.000** (Project Settings → Data API) cho cả bản thử và bản chính. App không phân trang: mỗi bảng tải một lần kèm số đếm thật; số dòng nhận về khác số đếm, hoặc không có số đếm, thì app dừng, báo "Dữ liệu tải về chưa đủ", không hiện số nào (lỗi `HH86_DATA_INCOMPLETE`). Đơn có tiền hàng mà không có dòng nào thì lãi N/A. **Bảng nào vượt 70% giới hạn (35.000 dòng) thì chuyển sang cách máy chủ tính tổng hợp** trước khi chạm giới hạn.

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
