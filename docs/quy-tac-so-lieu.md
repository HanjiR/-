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
   - **nợ hàng hỏng khách chịu ghi ở lần "Hủy việc giao"** (sửa 17/12/2026, Codex soát `d210c5c`): hàng hỏng khách chịu ghi khi **"Đưa về chưa giao"** (đơn quay về chưa giao) hoặc **"Hủy cả đơn"**, và hàng hỏng khách chịu của đơn đã hủy. Lúc đó đơn không còn tạo nợ tiền hàng, nên mỗi dòng hàng hỏng khách chịu tạo **đúng một** khoản phải thu riêng (nguồn "hàng hỏng"); bỏ dòng hàng hỏng thì bỏ khoản đó (dòng đối ứng).
   "Còn hiệu lực" là chưa bị bỏ (bỏ bằng dòng đối ứng, không xóa). Đơn chưa giao, đơn đã hủy không tạo nợ tiền hàng.
   **Khi nào tạo khoản phải thu** (sửa 18/12/2026 cho khớp mã, Codex soát `2316084`):
   - **đơn đã giao: luôn tạo đúng một khoản phải thu lúc giao**, kể cả khi tổng phải thu là 0 đ (ví dụ chiết khấu 100%); khoản 0 đ không làm đổi công nợ và không có QR (A10);
   - **cước gửi/hoàn khách chịu**: số tiền cước luôn lớn hơn 0 (máy chủ chặn cước 0 đ hay âm), nên khoản phải thu cước luôn lớn hơn 0;
   - **hàng hỏng khách chịu** (khoản riêng nguồn "hàng hỏng") có **hai đường tạo khác nhau** (sửa 18/12/2026, Codex soát `0785853`, lỗi 9):
     - **(a) Ghi thẳng ở lần "Hủy việc giao"** (dòng hàng trả về không gắn lần trả, nghĩa là ghi trong ô hủy giao, chọn "bỏ" và "khách chịu"): **mỗi dòng hàng trả về tạo ngay đúng một khoản**, số tiền = làm tròn(số lượng × đơn giá của dòng hàng) + phụ phí. Đường này **không có chốt "lớn hơn 0"**: dòng hàng có đơn giá 0 đ thì khoản tạo ra là 0 đ (không đổi công nợ, không có QR).
     - **(b) Từ một lần trả hàng trước đó** (dòng hàng trả về gắn với lần trả): khi đơn còn giao, phần khách chịu nằm **trong** điều chỉnh của đơn, không có khoản riêng. Chỉ khi **"Hủy cả đơn"** được duyệt ("Đưa về chưa giao" bị chặn khi đơn đã có điều chỉnh được duyệt, nên không đi đường này) thì máy chủ tính lại tổng phần khách chịu của các dòng hàng trả về đó và **chỉ tạo khoản riêng khi lớn hơn 0**; 0 đ thì không tạo.
     Bài thử: `supabase/tests/phieu_may_chu/kich_ban.sql` ca 12a–12f.
   Không có khoản phải thu âm.
   **Hàng hỏng khách chịu không được đếm hai lần** (sửa 17/12/2026, Codex soát `3f471f7`): khi đơn vẫn còn (đã giao), phần hàng hỏng khách chịu được tính **qua điều chỉnh** trên đơn (dòng điều chỉnh cộng lại tiền của phần hàng trả về mà khách chịu) — nó nằm trong phải thu của chính đơn đó, **không cộng thêm một khoản phải thu độc lập**. Chỉ khi đơn không còn phải thu tiền hàng (đơn "Đưa về chưa giao", "Hủy cả đơn", hoặc đã hủy) thì phần khách chịu mới đứng thành khoản phải thu riêng (nguồn "hàng hỏng").
   Điều chỉnh chờ duyệt hoặc bị từ chối không làm đổi nợ.
2. **Mỗi đồng tiền thu vào nằm đúng một chỗ:**
   tiền thu = phân bổ vào đơn + trả trước còn lại + cọc chưa dùng + đã hoàn cho khách + đang giữ chờ duyệt.
   Không đồng nào bị đếm hai lần, không đồng nào bị mất.
3. **Lãi tháng của máy chủ = lãi tháng app hiện**, từng dòng (tiền hàng, giá vốn, cước, chi phí, hàng hoàn hỏng, chi phí chung). Lệch là lỗi. Bộ thử `supabase/tests/khop_lai_thang/` kiểm điều này.
   **Ngoại lệ đã biết, chủ bảo chỉ ghi, không sửa (15/12/2026; ghi lại 17/12/2026 theo Codex soát `d210c5c`):** giá vốn của phần bớt được làm tròn về đồng **ở từng dòng điều chỉnh**, nên khi giá vốn mỗi đơn vị không chia chẵn, giá vốn tháng của app và máy chủ có thể lệch. **Lệch tối đa bằng số dòng điều chỉnh số lượng âm trong kỳ (trả hàng, thiếu hàng, giao nhầm…), mỗi dòng tối đa 1 đồng. Lệch này ảnh hưởng giá vốn và mọi dòng lãi tính từ giá vốn (lãi gộp, lãi sau chi phí của đơn, lãi tháng, lãi ròng), không ảnh hưởng công nợ** (công nợ không dùng giá vốn) (ghi rõ 17/12/2026, Codex soát `0514ca9`). Ví dụ (Codex soát `3f471f7`, chưa kiểm bằng SQL): giá vốn 100.001 đ/kg, đơn 2 kg, trả hai lần mỗi lần 0,5 kg (2 dòng âm): app ra 100.000, máy chủ ra 100.002, lệch 2 đ = 2 dòng × 1 đ. Trường hợp giá vốn âm rơi đúng nửa đồng cũng thuộc loại này. Xem `docs/plan.md`, mục "Việc để làm sau". Các dòng được phép lệch theo ngoại lệ này: **giá vốn và mọi dòng lãi tính từ giá vốn** (lãi gộp, lãi sau chi phí của đơn, lãi tháng, lãi ròng), mỗi dòng không quá mức tối đa nói trên; **công nợ không bao giờ lệch**. Lệch vượt mức tối đa đó, hoặc lệch ở dòng không tính từ giá vốn (tiền hàng, thu thêm, cước, chi phí, chi phí chung, công nợ), dù 1 đồng vẫn là lỗi. (sửa 18/12/2026, Codex soát `2316084`)
4. **Tiền hàng ròng của một dòng đơn và số lượng không bao giờ âm** (sau chiết khấu, đổi giá, trả hàng).
5. **Hàng hoàn về không vượt số đã giao, tính theo từng nguồn** (từng dòng đơn, từng mức giá, từng lần giao). Hai lần trả cộng lại cũng không vượt.
6. **Không xóa. Chỉ điều chỉnh.** Sai thì ghi một dòng điều chỉnh (đối ứng) và có nhật ký thay đổi: ai, lúc nào, vì sao.
7. **Giờ Việt Nam** (`Asia/Ho_Chi_Minh`) cho mọi ngày, tháng, kỳ báo cáo, ngày chốt. Máy chủ lưu giờ có múi giờ; so giờ theo thời gian thật, không so chuỗi.
8. **Tiền là số nguyên, đơn vị đồng.** Không dùng số thập phân cho tiền. Chỗ nào phải chia (chiết khấu, thu thêm theo %) thì làm tròn theo một quy tắc duy nhất, máy chủ và app giống nhau, và phần dư dồn vào "miếng cuối" để tổng khớp.
   **Ngoại lệ làm tròn 1 đồng đã biết** (chủ bảo chỉ ghi, chưa sửa; chi tiết và ví dụ ở `docs/plan.md`, mục "Việc để làm sau"):
   - giá vốn của phần bớt làm tròn ở từng dòng điều chỉnh: lệch tối đa bằng số dòng điều chỉnh số lượng âm trong kỳ, mỗi dòng tối đa 1 đồng; ảnh hưởng giá vốn và các dòng lãi tính từ giá vốn, không ảnh hưởng công nợ (ví dụ giá vốn 100.001 đ/kg, 2 kg, trả hai lần 0,5 kg: app 100.000, máy chủ 100.002, lệch 2 đ), gồm cả trường hợp giá vốn âm đúng nửa đồng (xem A3);
   - hủy đơn có nhiều lần trả hàng mà khách chịu cả hai lần: khoản thu thêm có thể lệch 1 đồng khi làm tròn đúng nửa đồng (ví dụ 9.045 thành 9.046);
   - đơn đã hủy có thể hiện −1 đồng sau khi bỏ dòng hàng hỏng khách chịu theo một thứ tự đặc biệt (tiền ở máy chủ đúng).
   Các mức lệch này có thể cộng dồn khi một đơn có nhiều lần trả. Ngoài các trường hợp này, lệch 1 đồng là lỗi.
9. **App không được tính từ dữ liệu bị cắt.** (sửa 17/12/2026, chủ duyệt) Supabase cắt mỗi lần trả dữ liệu ở **Max rows** (mặc định 1.000). Max rows phải đặt **50.000** (Project Settings → Data API) cho cả bản thử và bản chính. App không phân trang: mỗi bảng tải một lần kèm số đếm thật; số dòng nhận về khác số đếm, hoặc không có số đếm, thì app dừng, báo "Dữ liệu tải về chưa đủ", không hiện số nào (lỗi `HH86_DATA_INCOMPLETE`). Đơn có tiền hàng mà không có dòng nào thì lãi N/A. **Bảng nào vượt 70% giới hạn (35.000 dòng) thì chuyển sang cách máy chủ tính tổng hợp** trước khi chạm giới hạn.

10. **Phiếu và QR do máy chủ tính** (17/12/2026, chủ duyệt sau Codex soát `0514ca9`). Mọi con số trên phiếu giao hàng và mã QR (các dòng hàng sau chiết khấu, thu thêm, tổng, đã trả, còn phải thu) lấy từ **một lần gọi** hàm máy chủ `hh86_phieu`, tính trong **một câu lệnh** (cùng một thời điểm dữ liệu). App không tự ghép số phiếu từ dữ liệu đã tải. Luôn đúng: tổng = tiền hàng + thu thêm; còn phải thu = tổng − đã phân bổ (đúng bằng công nợ của đơn); tổng các dòng hàng (kể cả phần hàng hỏng khách chịu) = tiền hàng của khoản phải thu. **Chỉ được hiện QR khi** đơn đã giao, còn khoản phải thu chưa bị bỏ, còn phải thu > 0 và các dòng khớp tiền hàng; QR đòi đúng số còn phải thu. Đơn đã hủy, chưa giao, hoặc không còn khoản phải thu: không có QR, không ghi "Đã thanh toán đủ" (phiếu báo trạng thái thật của đơn) và không lưu ảnh phiếu gửi khách. Gọi hàm lỗi: không hiện phiếu và QR. **Đổi giá và chiết khấu là hai số riêng của máy chủ** (18/12/2026, Codex soát `2316084`): tiền theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu + làm tròn = tiền hàng; phiếu không bao giờ in chiết khấu âm. **Không suy ra đổi giá hay chiết khấu từ chênh lệch làm tròn** (19/12/2026, Codex soát `27d793e`): đổi giá là phần đổi giá còn lại dựng từ lịch sử (đơn không có lần đổi giá được duyệt thì đổi giá 0), chiết khấu còn lại **dựng theo từng lần điều chỉnh và trả hàng như công thức điều chỉnh của máy chủ** (19/12/2026, Codex soát `70a3fe3`, lỗi 6: hàng ghi thêm bằng Sửa ghi sai mang phần chiết khấu đã trừ khi ghi; bớt hàng thì chiết khấu của mức giảm cùng tỷ lệ với tiền của mức; chiết khấu 100% vẫn khớp), phần lệch là số riêng "làm tròn", chỉ vài đồng (bộ thử ngẫu nhiên kiểm làm tròn không quá 3 đ mỗi dòng phiếu).

11. **Một lần ghi tiền hay chi phí chỉ tạo một dòng, do máy chủ chặn** (18/12/2026, chủ duyệt sau Codex soát `2316084`). Khoản thu (`payments`), chi phí đơn (`order_expenses`), chi phí tháng (`monthly_expenses`), trừ cọc (`deposit_uses`), hoàn tiền (`refunds`) mang **mã lần ghi** (`req_id`), có ràng buộc duy nhất trên máy chủ. App tạo mã khi **mở** ô ghi, giữ mã khi bấm lưu lại trong cùng ô; mở ô khác, đơn khác là mã mới. **Máy chủ kiểm mã trước mọi chốt nghiệp vụ** (chốt `a0_req_id_first`, 18/12/2026, Codex soát `0785853`): mã đã có và nội dung giống (số tiền, ngày, phương thức, đơn đích, ghi chú, loại, nguồn cọc, khách, tháng, loại chi phí) thì báo `HH86_REQ_ID_DONE`, không ghi thêm, app đọc lại dòng đã có và coi là thành công, kể cả khi chốt nghiệp vụ nay sẽ từ chối (điều chỉnh âm, hết cọc); mã đã có mà nội dung khác thì báo `HH86_REQ_ID_CONFLICT` ("nội dung khác lần ghi trước"), không ghi gì, không coi là thành công. App không đoán theo tên ràng buộc trong lời báo. Hai hàm ghi một lần (trả hàng, hủy giao) kiểm mã trước khi ghi và khóa theo mã khi hai lần gửi cùng lúc. Lần ghi có mã mà kết quả **chưa rõ** thì ô khóa với đúng nội dung đã gửi, app tải lại từ máy chủ và hiện các khoản gần nhất của khách (hoặc đơn, tháng + loại chi phí): thời gian, số tiền, loại, trạng thái, để người dùng tự xem đã có chưa; chỉ còn "Gửi lại y nguyên" (cùng mã, cùng nội dung) và "Đóng". **Mã lần ghi và nội dung chỉ giữ trong bộ nhớ của ô đang mở** (chủ duyệt 18/12/2026, Codex soát `27d793e`): không lưu gì vào trình duyệt (`localStorage`); đóng ô, tải lại trang, đăng nhập lại thì mã mất, app xóa mọi bản chụp kiểu cũ `hh86.pend.*` còn sót (không lộ Lương, giá vốn). **Máy chủ chặn nghi trùng trong chính giao dịch ghi** (chủ DUYỆT 19/12/2026, Codex soát `70a3fe3`, lỗi 1; thay cách hỏi trước bằng `hh86_nghi_trung`): năm bảng trên có cột `dup_ok` (đúng/sai, mặc định sai; dòng cũ giữ sai). Chốt `a0_req_id_first` khóa giao dịch theo khách (`pg_advisory_xact_lock`; chi phí tháng khóa theo tháng + loại chi phí), kiểm mã lần ghi như trên, rồi với mã mới tìm khoản cùng khách, cùng loại, cùng số tiền ghi trong 30 phút gần nhất (khoản thu: cùng khách, cùng là cọc hay không; chi phí đơn: cùng đơn, cùng loại; chi phí tháng: cùng tháng, cùng loại chi phí; trừ cọc, hoàn tiền: cùng khách). Có khoản giống mà `dup_ok` sai thì từ chối `HH86_NGHI_TRUNG`, chi tiết khoản cũ (giờ, số tiền, loại, trạng thái) nằm trong phần chi tiết lỗi; không ghi gì. Hai giao dịch cùng khách chạy song song thì giao dịch sau chờ giao dịch trước xong rồi mới kiểm, nên ca 504 (lần đầu chưa xong, mở ô mới ghi lại) cũng bị chặn. App gặp `HH86_NGHI_TRUNG` thì hỏi "Có thể trùng với khoản … lúc …. Vẫn ghi?": "Không ghi" thì không ghi gì và đóng ô; "Vẫn ghi" thì gửi lại **cùng mã lần ghi** với `dup_ok` đúng. Gửi lại cùng mã đã ghi vẫn báo `HH86_REQ_ID_DONE` như trên. Dòng không mang mã lần ghi (ghi từ đường cũ, hàm ghi riêng) không qua chốt nghi trùng. Hàm chỉ đọc `hh86_nghi_trung` còn dùng cho đơn mới (cùng khách, cùng tiền hàng). Ngày thu / ngày chi chốt lúc mở ô (ngày Việt Nam theo đồng hồ máy lúc mở ô, không dùng ngày của lần tải trang; ô chọn ngày không cho chọn sau ngày đó) và luôn gửi kèm, nên gửi lại qua nửa đêm vẫn cùng nội dung. **Khoản thu (kể cả tiền cọc) có ngày thu rơi vào tháng đã chốt bị máy chủ từ chối** `HH86_MONTH_CLOSED` như chi phí tháng (19/12/2026, Codex soát `70a3fe3`, lỗi 5); mở lại tháng rồi mới ghi lùi ngày được; trừ cọc không ghi đơn đích thì máy chủ chuẩn hóa đơn đích như chốt tự điền trước khi so. Ô ghi nhiều bước đã ghi một phần mà bước hỏng không có mã lần ghi thì không lưu lại trên ô cũ: tải lại và mở lại ô bằng dữ liệu máy chủ. Kết quả ghi thiếu trường bước sau cần là "chưa rõ", không đi tiếp. **Thiếu gồm cả sai kiểu, sai cấu trúc** (18/12/2026, Codex soát `0785853`, lỗi 5, 8): kết quả không phải đối tượng, `{}` từ hàm ghi (HTTP 200), số tiền không phải số nguyên (ví dụ `grand_total` là chữ), trạng thái rỗng, `repeat` không phải đúng/sai. Chỉ cột NOT NULL theo migration là bắt buộc khác null; cột được phép trống (ví dụ lời khách, ngày hẹn của lần liên hệ) null là bình thường. App không bao giờ in NaN: số tiền đọc không được thì in "N/A".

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
