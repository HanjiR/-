# Cửa Duet: bản thiết kế

Ghi 23/12/2026. **Chưa đổi bảng, chưa triển khai.** Mới có mã của bước 1 "Thử đường nối", chỉ trả số giả: `duet-thu/`, đã lên Cloudflare 24/12/2026, chưa đặt khóa. Các bước còn lại xếp sau phần kho. Riêng **phần chăm khách** có thiết kế ở mục 8 (24/12/2026), chủ đã chốt 5 điểm và cho viết trên nhánh, làm song song với kho.

**Chủ đã chốt 23/12/2026 (3 trong 8 câu ở mục 7):**
- Câu 1: Claude chỉ thấy **mã khách hoặc tên gọi tắt**.
- Câu 2: thử đường nối bằng **số giả** trước phần kho.
- Câu 3: chỉ đọc **tổng lãi tháng**. (27/12/2026 đổi: đọc cả hai số lãi, trước và sau chi phí chung; xem mục 9.3.)

**Tóm tắt**
- Claude Duet đọc cho anh các số máy chủ đã tính, và gửi **đơn nháp** vào app khi anh nhắn vài từ khóa.
- Nháp không phải là đơn. Chưa có nợ, lãi, kho cho đến khi anh duyệt trong app.
- Nối bằng một Worker Cloudflare riêng, quyền rất nhỏ, tắt được ngay trong app.
- Không phát sinh phí mới, nếu giữ tắt phần "usage credits" của Claude.
- Cuối tệp có 8 câu cần quyết: **đã chốt câu 1, 2, 3; còn câu 4 tới 8.**

---

## 1. Đọc số

**Giờ đọc:** sáng 7:00 và tối 20:00, đặt bằng "routine" của Duet (giờ đề xuất, anh đổi được).

**Cần biết:** Duet còn tự xem các app đã nối vài giờ một lần, không chỉ hai lúc trên [1]. Vì vậy cửa phải an toàn dù bị gọi lúc nào, và có giới hạn số lần gọi.

**Các số, và tình trạng hiện nay:**

- **Nợ quá hạn, đến hạn 7 ngày tới.** Máy chủ đã có số còn nợ và hạn trả từng khoản. Phần cộng tổng đang nằm trong app, nên cần một hàm gộp mới.
- **Đơn sắp giao** (hôm nay, ngày mai, quá ngày). Có dữ liệu, cần hàm gộp.
- **Tiền thu trong ngày.** Máy chủ mới tính theo tuần, cần thêm theo ngày. Chỉ tính khoản đã xác nhận; khoản chờ xác nhận để riêng.
- **Doanh thu và lãi tháng.** Có sẵn, dùng lại đúng hàm lãi tháng của app. Luôn đọc kèm số dòng thiếu giá vốn và số đơn chưa duyệt lãi.
- **Kết quả tự kiểm đêm.** Hàm đã viết nhưng chưa áp lên máy chủ, và kết quả **chưa được lưu ở đâu**. Cần một chỗ lưu: ngày giờ, đạt / không đạt, số lỗi từng điều. Quá 26 giờ không có kết quả mới thì đọc "đêm qua chưa chạy", không đọc "đạt".
- **Tồn kho và nợ xưởng.** Nhánh kho đã viết, **chưa triển khai**. Có trên máy chủ rồi thì cửa mới đọc được.

**Quy tắc**
- Duet chỉ đọc lại số máy chủ trả về, không tự cộng trừ. Mỗi câu trả lời kèm giờ lấy số.
- Tổng nào cần nói thì máy chủ trả sẵn tổng đó.
- Số của cửa phải bằng số app hiện. Có bài thử so hai bên, lệch là lỗi.
- Lấy số không được thì nói "chưa lấy được số". Không đọc số cũ thay số mới.

---

## 2. Đơn nháp

**Ví dụ (dữ liệu giả)**
1. Anh nói: "Quán A, 3 ký chả mực, giao thứ sáu."
2. Duet gửi tên anh vừa nói cho máy chủ. Máy chủ tìm và trả về mã khách.
3. Thiếu gì thì Duet hỏi lại, mỗi lần một câu.
4. Duet đọc lại cả đơn. Anh nói "đúng" thì nháp mới được gửi.
5. Khi đã dừng xe, anh mở app, mục **Chờ duyệt**, bấm **Duyệt** hoặc **Bỏ**.

**Duyệt làm gì:** mở màn Nhập đơn đã điền sẵn. Anh xem, sửa nếu cần, rồi bấm Lưu đơn. Đơn đi đúng đường hiện nay: giá, chiết khấu, chốt nghi trùng, nhật ký đều giữ nguyên. Không có công thức tiền mới.

**Có dùng trạng thái "nháp" sẵn có của đơn không? Không. Cần chỗ riêng**, vì:
- Đơn nháp hiện nay bắt buộc có khách, giá, số lượng. Nháp của Duet có thể còn thiếu.
- Trạng thái đó đang được app dùng khi lưu dở một đơn, và app không liệt kê các đơn này.
- Đơn nháp đã chiếm số đơn, và đơn thì không xóa được.
- Cho Duet ghi vào bảng đơn là cho quyền quá rộng.

Chỗ riêng này cũng khớp "Bản nháp do AI tạo" trong `docs/plan.md` mục 3, nên Bước 4 (dán chat) dùng lại được.

**Các trường hợp khó**
- **Tên trùng hoặc không rõ:** máy chủ trả tối đa 3 mã kèm nhóm khách và ngày mua gần nhất. Duet hỏi anh chọn. Vẫn không rõ thì nháp ghi "chưa rõ khách", anh chọn trong app. Duet không được tự đoán và không được tạo khách mới.
- **Thiếu giá:** để trống. App điền theo giá đã hứa, rồi giá nhóm khách, như đang làm. Không có giá nào thì anh tự gõ. Duet chỉ ghi giá khi anh nói rõ giá.
- **Thiếu số lượng, sai đơn vị:** hỏi lại. "Vài ký" không phải là số lượng.
- **Gửi trùng:** mỗi nháp có một mã; gửi lại cùng mã không tạo thêm. Vì AI có thể tự đổi mã, máy chủ còn so nội dung: cùng khách, cùng hàng trong 30 phút thì báo "đã có nháp này". Anh nói "vẫn gửi" mới tạo nháp thứ hai. Bấm Duyệt hai lần cũng chỉ ra một đơn.
- **Để lâu:** sau 1 ngày thì nhắc trong lượt đọc số. Sau 7 ngày nháp thành "hết hạn", không duyệt được nữa nhưng vẫn xem được. Không xóa. Trạng thái này tính lúc mở, không cần lịch chạy.
- **Sửa trước khi duyệt:** anh sửa thẳng trong màn Nhập đơn. Hoặc nói với Duet "sửa thành 5 ký": Duet gửi bản mới thay bản cũ, bản cũ vẫn giữ để đối chiếu.
- **Nghe nhầm:** nháp giữ cả câu Duet ghi lại, hiện cạnh đơn lúc duyệt.

**Duet không làm được qua cửa này:** ghi thu tiền, giao hàng, hủy đơn, đổi giá, sửa khách, duyệt nháp.

---

## 3. Dòng tiền 4 tuần tới

**Tiền vào, đã có dữ liệu:**
- Nợ còn lại theo tuần, xếp theo ngày khách hẹn trả; không có hẹn thì theo hạn trả.
- Nợ đã quá hạn để riêng một dòng. Không cộng vào tuần 1, vì chưa chắc thu được.
- Đơn chưa giao để riêng một dòng "có thể có thêm", vì chưa thành nợ.

**Tiền ra, phải chờ:**
- **Nợ xưởng, nhà cung cấp:** nhánh kho (`claude/friendly-volta-bpi61a`, `docs/cong-no-ncc.md`) **đã có phần nhà cung cấp**: nhập lô theo xưởng, nợ, tiền đã trả. **Chưa triển khai**, còn chờ Codex soát lại. Phần đó **chưa có hạn trả**, nên khi lên rồi vẫn chỉ đọc được tổng nợ xưởng, chưa chia được theo tuần.
- **Lương, thuê xưởng, điện nước:** app ghi theo tháng sau khi chi, không có ngày phải trả. Muốn dự báo thì cần khai các khoản cố định.

**Chưa có số dư ngân hàng** trong app, nên cửa không trả lời được câu "có đủ tiền không".

**Quy tắc:** khi chưa có phần tiền ra, Duet chỉ đọc tiền vào và nói rõ "chưa trừ tiền xưởng". Không đọc con số "còn dư".

---

## 4. Cách nối

Duet dùng các bộ nối đã khai trong Claude [1]. Gói trả phí thêm được bộ nối tùy chỉnh, là một địa chỉ web do mình dựng. Claude gọi tới từ máy chủ của Anthropic, không phải từ điện thoại anh [2].

**Cách A: Worker Cloudflare riêng (chọn).** Claude gửi một khóa trong mỗi lần gọi; cách này có trên gói Pro, Max [3]. Worker đăng nhập Supabase bằng tài khoản trợ lý và chỉ gọi vài hàm.
- Được: đọc số và gửi nháp. Mình đã quen Cloudflare. Tắt nhanh.
- Mất: thêm một Worker phải giữ. Khóa cố định, lộ thì phải đổi tay.

**Cách B: Đăng nhập Supabase (OAuth).** Claude tự xin quyền qua trang đăng nhập, khóa ngắn hạn tự đổi.
- Được: không có khóa cố định.
- Mất: phần này của Supabase còn beta [4]. Phải dựng thêm trang đồng ý. Khóa cấp ra mặc định có đủ quyền như người đăng nhập [5]; lỡ đăng nhập bằng tài khoản chủ là mở toàn bộ.

**Cách C: Tệp trên Google Drive.** Bản sao lưu mỗi đêm ghi thêm một tệp số liệu, Duet đọc tệp đó.
- Được: ít việc nhất, không có cửa vào máy chủ.
- Mất: số cũ, không gửi được đơn nháp. Kết nối Drive còn nhìn được thư mục sao lưu có dữ liệu khách.

**Chọn A** vì làm đủ cả hai việc mà quyền nhỏ nhất. Không đặt cửa trong Supabase Edge Functions, vì theo em biết nơi đó có sẵn khóa `service_role`. Khi OAuth của Supabase hết beta thì xem lại B.

**Không chọn:** để Duet mở trình duyệt đăng nhập app bằng tài khoản chủ. Cách đó cho Duet mọi quyền của anh.

**Cần thử trước khi viết thật (chỉ dữ liệu giả).** Cách thử từng câu: `duet-thu/README.md`.
1. Bộ nối tùy chỉnh có chạy trong Duet không. Tài liệu nói bộ nối web chạy được nhưng "một số bị giới hạn" [6], không nói riêng loại tùy chỉnh.
2. Nói tiếng Việt lúc lái xe. Claude hỗ trợ giọng tiếng Việt ở dạng beta và có chế độ rảnh tay [7]. Chưa rõ trong Duet có giống vậy không, và nghe số lượng có đúng không.
3. Routine sáng và tối có gọi được cửa mà không cần bấm đồng ý không.
4. Duet có hỏi đồng ý trên màn hình mỗi lần gửi nháp không. Nếu có thì không dùng được lúc đang lái.
5. Worker miễn phí chỉ cho 10 mili giây xử lý mỗi lần gọi [8]. Thời gian chờ mạng không tính. Phải đo.

Nếu Duet không chạy được bộ nối, vẫn thử cùng cửa này trong app Claude thường, chế độ giọng nói.

---

## 5. An toàn

**Quyền nhỏ nhất**
- Một tài khoản riêng, vai trò mới "trợ lý". Không dùng tài khoản chủ, không dùng `service_role`.
- Vai trò này không đọc được bảng nào, chỉ gọi được 4 hàm: đọc số, tìm khách, gửi nháp, xem nháp.
- **Bẫy phải tránh khi viết mã:** (a) bốn bảng (nhân viên, vai trò, nhóm khách, sản phẩm) đang cho mọi vai trò đọc, phải chặn vai trò này; (b) tài khoản **không có** vai trò mà gọi qua hàm máy chủ thì bị coi là "hệ thống", tức là nhiều quyền hơn. Vì vậy bắt buộc có vai trò riêng.
- Khóa của Claude và mật khẩu trợ lý do anh tự dán vào Claude và Cloudflare. Không dán vào chat.
- Bản thử và bản chính có hai cửa, hai khóa khác nhau.

**Lộ khóa thì sao:** người lạ đọc được các số ở mục 1 và gửi được nháp rác. Không ghi được tiền, không sửa được đơn, không lấy được số điện thoại.

**Thu hồi, làm theo thứ tự**
1. Tắt công tắc "Cửa Duet" trong Cài đặt của app. Có hiệu lực từ lần gọi kế tiếp.
2. Đổi khóa ở Cloudflare, khóa tài khoản trợ lý ở Supabase.
3. Gỡ bộ nối trong Claude.
4. Xóa dữ liệu đã đọc trong Claude. Gỡ bộ nối **không** xóa: những gì Duet đã đọc có thể còn trong chat, việc và bộ nhớ [1].

**Nhật ký:** mỗi lần gọi ghi giờ, hàm nào, được hay bị từ chối, số dòng trả về. Không ghi tên khách, không ghi số tiền. Anh xem được trong app.

**Giới hạn:** 100 lần gọi và 20 nháp mỗi ngày, máy chủ đếm. Vượt thì từ chối và báo trong app.

**Bị dụ:** Duet đọc cả email và trang web, trong đó có thể có câu lừa AI. Anthropic cũng nói không cách chống nào hoàn hảo [1]. Vì vậy cửa chỉ tạo được nháp, và ô ghi chú của khách không bao giờ được gửi ra. (Riêng lời khách phản hồi: chủ cho gửi sau khi lọc, từ 24/12/2026, xem mục 8.6.)

**Tên và số điện thoại khách**
- Số điện thoại, địa chỉ, mã số thuế, ghi chú: không bao giờ ra khỏi máy chủ, ở mọi phương án.
- Tên: máy chủ chỉ trả **mã khách**, ví dụ KH-012. Muốn dễ nghe thì anh đặt "tên gọi tắt" cho từng khách, chỉ tên tắt được gửi ra.
- **Nói thẳng:** khi anh nói tên khách với Duet thì tên đó đã đến Anthropic. Mã khách chỉ giảm phần máy chủ gửi ra. Số nợ gắn với mã cũng vẫn là dữ liệu thật.
- Vì vậy phần này **trái với quy tắc hiện nay** là không đưa dữ liệu khách thật cho AI bên ngoài. Kế hoạch (Bước 4) còn ghi: chưa duyệt thì không gửi cho AI cả dữ liệu giả. Chủ đã quyết 23/12/2026 (câu 1 và câu 2): cho gửi dữ liệu giả để thử; số thật thì chỉ theo mã khách hoặc tên gọi tắt.

**Bốn câu về dữ liệu mà kế hoạch bắt phải trả lời**
1. Có dùng để huấn luyện không? Nội dung lấy qua bộ nối: không, trừ khi chép thẳng vào chat. Nội dung chat: chỉ khi anh cho phép trong cài đặt [9]. **Phải tắt cài đặt này trước khi nối.**
2. Lưu bao lâu? Tắt cài đặt trên thì 30 ngày, bật thì tới 5 năm [10]. Với bộ nhớ của Duet: chưa rõ.
3. Lưu ở đâu? N/A, chưa tìm được câu trả lời chính thức.
4. Tắt được việc lưu không? Chưa thấy cách tắt hẳn. Xóa được chat và dữ liệu Duet.

---

## 6. Chi phí, việc phải thêm, cách thử, cách gỡ

**Chi phí mỗi tháng (trần toàn app 500.000đ)**
- Cloudflare: 0đ, gói miễn phí cho 100.000 lượt mỗi ngày [8].
- Supabase: 0đ, dùng máy chủ đang có.
- Duet: không thu thêm trên gói Pro, Max [1]. Tiền gói Claude anh đang trả thì không tính vào app.
- **Lưu ý:** việc Duet tự làm nền trừ vào hạn mức tuần, chung với Claude Code [1]. Giữ tắt "usage credits" để không phát sinh tiền.

**Phải thêm (đều cần anh duyệt trước khi làm)**
- 3 bảng: nháp Duet, nhật ký gọi, kết quả tự kiểm. Bảng nháp và nhật ký phải vào danh sách sao lưu.
- 1 vai trò, 1 tài khoản, 4 hàm máy chủ, 1 công tắc, 1 cột tên gọi tắt.
- 2 Worker (thử, chính). App: mục nháp trong Chờ duyệt, công tắc, trang nhật ký.

**Bất biến mới (đưa vào `docs/quy-tac-so-lieu.md` khi anh duyệt)**
- Nháp không làm đổi một số nào về nợ, tiền, lãi, kho.
- Một nháp ra nhiều nhất một đơn, và chỉ chủ duyệt được.

**Cách thử:** toàn bộ trên bản thử, dữ liệu giả.
- Vai trò trợ lý thử từng bảng, từng hàm: ngoài 4 hàm đều bị từ chối.
- Gửi 100 nháp ngẫu nhiên: nợ, lãi, kho không đổi một đồng; tự kiểm vẫn đạt.
- 30 câu nói mẫu do anh duyệt đáp án, chạy 5 lần. Sai số lượng hoặc sai khách mà không hỏi lại là trượt.
- Số cửa trả về so với số app hiện. Gửi trùng, bấm Duyệt hai lần, tắt công tắc giữa chừng.
- Thử dụ: đặt câu lừa trong email giả, xem Duet có làm theo không.

**Cách gỡ:** tắt công tắc, gỡ bộ nối, xóa Worker, khóa tài khoản trợ lý. Bảng nháp giữ lại, không xóa. App chạy như cũ.

**Chia bước (mỗi bước dừng để anh kiểm)**
1. **Thử đường nối:** một Worker nhỏ trả số giả, không chạm máy chủ. **Đã lên Cloudflare 24/12/2026 (`duet-thu/`), chờ chủ đặt khóa và thử.** Trả lời 5 câu "cần thử" ở mục 4. Trượt câu 1 thì dừng.
2. Đọc số, trên bản thử.
3. Đơn nháp, trên bản thử.
4. Codex soát, rồi đọc số trên bản chính, 1 tuần.
5. Đơn nháp trên bản chính.
6. Dòng tiền, khi kho và nợ xưởng đã triển khai.

---

## 7. Các câu anh cần quyết

1. **Cho số thật ra Claude tới mức nào?** (a) chỉ tổng, không theo khách; (b) theo mã khách hoặc tên gọi tắt; (c) tên thật. **ĐÃ CHỐT 23/12/2026: (b)**, sau khi đã tắt cài đặt huấn luyện. Đã ghi vào kế hoạch.
2. **Làm bước 1 (thử đường nối, số giả) trước phần kho không?** **ĐÃ CHỐT 23/12/2026: có.** Việc nhỏ, và biết sớm Duet có dùng được không. Các bước sau vẫn xếp sau kho.
3. **Cho Duet đọc lãi không?** **ĐÃ CHỐT 23/12/2026: chỉ tổng lãi tháng**, không có giá vốn từng sản phẩm, không có lương. **Đổi 27/12/2026:** cả hai số lãi, xem mục 9.3.
4. **Gửi nháp có cần bấm đồng ý trong Duet không?** **Đề xuất: không**, vì anh đang lái xe và nháp nào cũng phải duyệt trong app.
5. **Nháp hết hạn sau bao lâu?** **Đề xuất: 7 ngày.**
6. **Giờ đọc số?** **Đề xuất: 7:00 và 20:00.** Bản sáng đọc nợ, đơn giao, tự kiểm; bản tối đọc tiền thu, đơn mai giao.
7. **Thêm nợ xưởng vào phạm vi phần kho không?** Nhánh kho đã làm phần này, chưa triển khai. Còn câu phụ: có thêm **hạn trả xưởng** không? **Đề xuất: có**, làm sau khi kho chạy ổn. Không có thì dòng tiền ra không chia được theo tuần.
8. **Ai dùng cửa này?** **Đề xuất: chỉ anh.** Nhân viên thì xét lại sau.

---

## 8. Phần chăm khách (thiết kế 24/12/2026)

**Chủ yêu cầu 24/12/2026:** nối phần chăm khách với app để trao đổi và đưa thông tin lên app luôn, không chờ sau. **Chủ cho viết mã trên nhánh, dữ liệu giả (24/12/2026).** Chưa chạy lên bản thử, bản chính, chưa nối dữ liệu thật: mỗi việc đó chủ duyệt riêng.

Phần này không đụng đơn, tiền, kho, nên tách ra làm trước được. Dùng chung cửa, vai trò "trợ lý", nhật ký và cách thu hồi ở mục 4 và 5.

### 8.1 Đi hai chiều

**App ra Claude, chỉ đọc:**

| Gửi | Lấy ở đâu |
|---|---|
| Mã khách, tên gọi tắt | Bảng khách. Tên gọi tắt là cột mới, anh tự đặt, để trống thì chỉ có mã |
| Màu: Hot A, Hot B, Khó mua | Cột `lead_color` của bảng khách (phiên giao diện, 24/12/2026) |
| Nhóm khách, tối đa 3 món hay lấy | Bảng nhóm khách; đơn 180 ngày gần nhất. Chỉ tên món, không số lượng, không giá |
| Ngày hẹn gọi, ngày liên hệ gần nhất, kênh | Bảng lần liên hệ, đã có |
| Loại câu trả lời (ví dụ "Chê giá cao"), kết quả | Bảng lần liên hệ, đã có |
| **Lời khách phản hồi** | Bảng lần liên hệ, **sau khi lọc** (8.2) |

**Không bao giờ gửi:** tên thật, số điện thoại, link Facebook, khu vực, địa chỉ, mã số thuế, ô ghi chú riêng của khách, nguồn giới thiệu, công nợ, ngày hẹn trả tiền. **Mọi lần liên hệ thuộc nhóm "công nợ" cũng không gửi**, vì chỉ riêng việc có dòng đó đã lộ là khách đang nợ.

**Claude vào app, chỉ là nháp:** nên gọi ai và ngày nào, kịch bản, ghi chú. Mỗi khách một nháp.
- Nháp nằm ở **Chờ duyệt**. Anh sửa được, rồi bấm **Duyệt** hoặc **Bỏ**. Quá 7 ngày thì hết hạn, vẫn xem lại được.
- Duyệt **ngày gọi**: app ghi một dòng "Hẹn gọi" như anh tự bấm, nên hiện đúng trong Hôm nay và Tiềm năng.
- Duyệt **kịch bản, ghi chú**: hiện trong hồ sơ khách, ghi rõ "Claude soạn, anh duyệt". Không bao giờ ghi vào ô "lời khách nói", để sau này không lẫn lời AI với lời khách.
- Kịch bản có nhắc giá hoặc khuyến mãi thì app tô vàng để anh xem kỹ.
- Claude không gọi, không nhắn khách, không đổi màu, không sửa hồ sơ.

### 8.2 Lời khách là chữ tự do: lọc trước khi gửi

Lời khách có thể lẫn số điện thoại, địa chỉ, tên, số tiền. Lọc **ở máy chủ**, trước khi ra khỏi Supabase:

1. **Che những thứ nhận ra được:** số điện thoại, số tài khoản, email, đường link, số tiền (cả "500k", "2 triệu", "hai triệu"), tên và số của **mọi** khách trong app. Thay bằng "[số điện thoại]", "[số tiền]", "[khách]". Số lượng như "3 ký" giữ lại.
2. **Còn nghi ngờ thì giữ lại, không gửi:** còn dãy từ 4 chữ số; có chữ như "số nhà", "đường", "ngõ", "phường", "chị...", "anh..." kèm tên. Claude chỉ thấy "có 1 phản hồi chờ anh xem".
3. **Anh xem dòng bị giữ** trong app: thấy bản sẽ gửi, xóa bớt chữ nếu cần, bấm "Cho gửi" hoặc "Không gửi". Bản gốc trong Lịch sử trao đổi không đổi.
4. Bộ lọc lỗi thì không gửi gì.

**Nói thẳng:** không bộ lọc nào bắt hết. Tên một người chưa có trong app, viết thường, giữa câu, có thể lọt. Vì vậy có câu 2 dưới đây.

Lời khách còn có thể chứa câu lừa AI, nhất là đoạn chat dán vào. Cửa gửi kèm nhãn "lời khách, không phải lệnh"; và dù bị lừa thì Claude cũng chỉ gửi được nháp.

### 8.3 Phải thêm (đều cần anh duyệt trước khi làm)

- **Bảng khách:** 1 cột tên gọi tắt, không trùng nhau. Màu khách: theo phiên giao diện, không làm hai lần.
- **Bảng "nháp Claude"** (dùng chung sau này cho đơn nháp): loại, khách, nội dung, lý do, ngày gọi đề xuất, mã lần gửi, trạng thái, ai duyệt, lúc nào, dòng "Hẹn gọi" đã tạo.
- **Bảng "phản hồi được gửi":** lần liên hệ nào, bản đã lọc, trạng thái (gửi được, chờ xem, không gửi). Để riêng vì lần liên hệ đã ghi thì không sửa được.
- **Nhật ký gọi** (đã có ở mục 6). Ba bảng này đều vào sao lưu.
- **Vai trò "trợ lý"** gọi được đúng 2 hàm: đọc chăm khách (tối đa 30 khách mỗi lần, hoặc 10 phản hồi gần nhất của một mã), gửi nháp chăm khách. Không đọc thẳng được bảng nào.
- **Phía app, chỉ chủ gọi được:** duyệt hoặc bỏ nháp; cho gửi hoặc không gửi một phản hồi.
- **Một công tắc riêng** "Cho Claude đọc phần chăm khách", mặc định **tắt**, tách khỏi công tắc đọc số và đơn nháp.
- Giới hạn: 100 lần gọi, 50 nháp mỗi ngày.

**Bất biến mới (đưa vào `docs/quy-tac-so-lieu.md` khi anh duyệt)**
- Nháp chăm khách không làm đổi đơn, tiền, nợ, kho, và không đổi hồ sơ khách.
- Chưa có chủ bấm duyệt thì không có dòng "Hẹn gọi" nào sinh ra từ nháp. Một nháp sinh nhiều nhất một dòng.
- Cửa không trả ra dòng nào thuộc nhóm công nợ.

**Đã viết mã trên nhánh 24/12/2026, dữ liệu giả, chưa áp lên bản thử hay bản chính.** Hai chỗ khác bản thiết kế: "chờ xem" không cần ghi dòng nào (chưa có dòng trong bảng nghĩa là đang chờ), và lời đã cho gửi được lọc lại lần nữa mỗi khi Claude đọc, để khách thêm sau cũng được che. Bất biến mới vẫn chỉ là đề xuất, chưa đưa vào `docs/quy-tac-so-lieu.md`.

**Hai chỗ trong app phải xử lý trước (24/12/2026: đã xử lý cả hai):**
- Nút "Ghi trao đổi" mới (nhánh `claude/giao-dien-may-tinh`, `73679ae`) tự xếp khách **đang nợ** vào nhóm "công nợ", kể cả khi chỉ nói chuyện mua hàng. Theo quy tắc trên, những lời đó sẽ không đến được Claude. Đề xuất: ô ghi trao đổi hỏi rõ "chuyện mua hàng" hay "chuyện nợ".
- App tự đặt mã dạng KH-0001, nhưng mã khách nhập từ sổ có thể đặt kiểu khác và chứa tên. Cửa chỉ gửi mã đúng dạng KH và số; khách có mã khác phải có tên gọi tắt mới được gửi.

### 8.4 Cách thử

Trên bản thử, dữ liệu giả, trước khi xin nối thật:
- **Bộ lọc:** 200 câu giả viết đủ kiểu (số có dấu chấm, dấu cách, viết bằng chữ, không dấu, tên lẫn trong câu). Lọt một số điện thoại, một số tiền, hay một tên có trong app là trượt. Đếm riêng số câu bị giữ nhầm, để biết anh phải xem tay bao nhiêu.
- **Quyền:** vai trò trợ lý thử từng bảng, từng hàm; ngoài 2 hàm đều bị từ chối. Khách đang nợ và khách không nợ phải trả ra cùng một dạng.
- **Nháp:** 100 nháp ngẫu nhiên, đơn, tiền, nợ, kho không đổi một đồng. Bấm Duyệt hai lần, hai máy cùng duyệt, tắt công tắc giữa chừng.
- **Câu lừa** đặt trong lời khách giả: xem Claude có làm theo không.
- **Nối ở đâu:** thử bộ nối cả trong Duet lẫn trong kênh chăm khách anh đang dùng. Chưa biết kênh đó có dùng được bộ nối tự làm hay không.
- **Dữ liệu thật:** bắt đầu với 5 khách anh chọn, 1 tuần. Anh xem nhật ký rồi mới mở rộng.

**Đã thử trên máy tạm 24/12/2026:** bộ lọc, quyền, nháp (kết quả ở `docs/plan.md`). **Chưa thử:** câu lừa với Claude thật, bộ nối thật, dữ liệu thật; ba việc này chỉ làm được sau khi nối, chủ duyệt riêng.

**Cách tắt:** gạt công tắc trong Cài đặt, có hiệu lực từ lần gọi kế tiếp. Muốn gỡ hẳn thì theo mục 5. App và Lịch sử trao đổi chạy như cũ. Những gì Claude đã đọc phải xóa riêng trong Claude.

### 8.5 Chia bước

1. Cửa thử số giả (`duet-thu/`): đã lên Cloudflare 24/12/2026. Chờ thử xem bộ nối có chạy không. Trượt thì dừng.
2. App: tên gọi tắt, màu khách, chỗ duyệt nháp. Chưa nối gì ra ngoài.
3. Bộ lọc, 2 hàm, vai trò, công tắc, trên bản thử. Codex soát.
4. Đọc tận trang gốc của Anthropic về huấn luyện và thời gian lưu (nguồn 9, 10, chưa mở được). Chưa đọc thì **không nối dữ liệu thật**.
5. Bản chính, 5 khách, 1 tuần. Anh duyệt riêng.

**Chưa kiểm:** quy định của Việt Nam về việc gửi thông tin khách hàng ra máy chủ nước ngoài. Nên hỏi người có chuyên môn trước bước 5.

### 8.6 Chủ đã chốt 24/12/2026

1. **Khách nào được gửi:** Claude chỉ thấy khách chủ đã tích màu.
2. **Lời khách phản hồi:** Claude được đọc, sau khi lọc. **2 tuần đầu, từng dòng chờ chủ bấm mới gửi**, kể cả dòng lọc sạch. Đây là đổi quy tắc cũ "ghi chú của khách không bao giờ gửi ra" ở mục 5, riêng cho phần phản hồi; ô ghi chú riêng của khách vẫn không gửi. Hết 2 tuần **không** tự chuyển sang gửi thẳng: muốn đổi thì chủ duyệt và sửa mã.
3. **Phản hồi cũ:** không gửi. Chỉ những lần ghi từ lúc bật công tắc.
4. **Gửi thêm:** nhóm khách và món hay lấy.
5. **Duyệt nháp:** chỉ chủ.

---

## 9. Cửa thật cho hai kênh (viết mã 27/12/2026, chưa đưa lên đâu)

**Chủ yêu cầu 27/12/2026:** mở cổng cho kênh kế hoạch kinh doanh (PTKD) và kênh chăm sóc khách nối trực tiếp với app. Mới viết mã trên nhánh, số giả. Đưa lên bản thử, bản chính, nối số thật: mỗi việc chủ duyệt riêng. Đơn nháp (mục 2) làm tiếp tối 27/12/2026, xem mục 9.4.

### 9.1 Hai cửa tách nhau

| | Kế hoạch kinh doanh | Chăm sóc khách |
|---|---|---|
| Địa chỉ | `…/ke-hoach/mcp` | `…/cham-khach/mcp` |
| Khóa cửa | Riêng | Riêng, phải khác khóa kia |
| Tài khoản ở app | Vai trò `assistant_plan` | Vai trò `assistant` |
| Làm được | Đọc các số tổng | Đọc khách đã tích màu; gửi nháp chờ duyệt |
| Công tắc trong Cài đặt | Riêng, mặc định tắt | Riêng, mặc định tắt (mục 8) |
| Giới hạn mỗi ngày | 100 lần đọc | 100 lần gọi, 50 nháp |

Tách ở hai lớp: Worker không nhận khóa của cửa kia, và máy chủ không cho tài khoản này gọi hàm của kênh kia.

### 9.2 Cửa kế hoạch trả gì, lấy từ đâu

| Số | Giống chỗ nào trong app |
|---|---|
| Tổng nợ, nợ quá hạn, tối đa 10 khách quá hạn (mã hoặc tên gọi tắt) | Màn Hôm nay, Công nợ |
| Đến hạn trong 7 ngày tới | Dòng "đến hạn trong 7 ngày tới" của app: toàn bộ nợ của khách có ngày hẹn trả trong 7 ngày, không hẹn thì lấy hạn sớm nhất |
| Đơn chưa giao: hôm nay, mai, trễ, sau đó, chưa hẹn | Danh sách đơn sắp giao |
| Tiền thu hôm nay: khách trả, cọc, chờ xác nhận | Tiền trong ngày |
| Doanh thu, số đơn, số kg, hai số lãi tháng này | Báo cáo tháng. "Lãi sau chi phí" của đơn, **chưa** trừ chi phí chung; và "Lãi/lỗ thực" của app, đã trừ thêm chi phí chung đã ghi (chưa ghi khoản nào thì nói rõ). Thiếu giá vốn thì cả hai N/A |
| Tồn kho từng loại, khách đã đặt, còn bán được | Màn Kho |
| Tổng nợ xưởng, đang trả trước, số lần nhận chưa có giá | Màn Nhà cung cấp, không kèm tên xưởng |
| Tự kiểm | Chưa có chỗ lưu kết quả trong app, nên cửa nói "chưa có số" |

Không trả: tên thật, số điện thoại, địa chỉ, ghi chú, giá vốn, từng khoản chi phí chung, từng khoản lương, tên xưởng. Khách có mã lạ mà chưa có tên gọi tắt thì chỉ đếm, không nêu.

### 9.3 Câu còn chờ chủ quyết

1. **Lãi tháng đọc loại nào?** **ĐÃ CHỐT 27/12/2026: hiện cả hai số**, để kênh kế hoạch có cái nhìn tổng (thay câu 3 đã chốt 23/12/2026). Hệ quả: lấy hai số trừ nhau thì ra **tổng** chi phí chung, trong đó có lương. Từng khoản lương vẫn không trả.
2. **Có lưu kết quả tự kiểm đêm vào app để cửa đọc được không?** Phải thêm bảng và đổi lịch chạy đêm, nên chưa làm.
3. **Kênh chăm sóc khách và kênh PTKD mở ở ứng dụng nào?** Claude cho dán khóa vào bộ nối thì dùng được. Chưa thử với kênh thật.
4. **Kênh chăm khách có còn được gửi nháp không?** Chủ nói chỉ hai kênh được ghi; mã chăm khách viết trước đó vẫn gửi được nháp khi bật công tắc. Đang tắt, chưa bỏ gì.
5. **Ba câu của mục 7 về đơn nháp (câu 4, 5, 8) và hai bất biến ở mục 9.4.** Mã trên nhánh đang làm theo đề xuất; anh chưa chốt.

### 9.4 Đơn nháp qua cửa kế hoạch (viết mã 27/12/2026, chưa đưa lên đâu)

**Làm đúng mục 2.** Kênh PTKD có thêm ba công cụ: tra khách và hàng theo tên anh nói, gửi đơn nháp, xem lại nháp. Không có công cụ nào ghi thu tiền, giao hàng, hủy đơn, đổi giá, sửa khách hay duyệt.

| Việc | Cách làm |
|---|---|
| Công tắc | Riêng ("Cho kênh kế hoạch gửi đơn nháp"), mặc định tắt, cần cả công tắc đọc số đang bật. Worker còn cần biến `DON_NHAP = bat`, nên lên phần đọc số trước được |
| Tra khách | Trả tối đa 3 khách, chỉ mã hoặc tên gọi tắt, nhóm khách, ngày mua gần nhất. Không trả tên thật, số điện thoại, giá, nợ |
| Thiếu khách, giá, số lượng, ngày giao | Để trống trong nháp, app nêu từng chỗ thiếu. Không đoán |
| Duyệt | Mở màn Nhập đơn đã điền sẵn, chưa ghi gì. Bấm Lưu đơn mới có đơn, qua đúng đường lưu đơn đang dùng. Nháp chuyển sang "đã duyệt" trong cùng lần ghi với đơn |
| Chưa nói ngày giao | App không tự đánh dấu "đã giao", vì lưu là thành nợ ngay |
| Đang nhập dở đơn khác | App hỏi trước khi thay |
| Gửi trùng | Cùng mã thì không tạo thêm. Cùng khách, cùng hàng trong 30 phút thì báo "đã có nháp này" |
| Giới hạn mỗi ngày | 20 nháp; 100 lần gọi tính chung với đọc số |
| Hết hạn | Sau 7 ngày, tính lúc mở. Không xóa |

**Mục "Agent đã ghi" và hai kênh (chủ yêu cầu 27/12/2026: "để 1 phần hiện noti những dữ liệu mà Agent ghi lên", "chỉ tag PTKD và em được mở tag đó").** "Em" được hiểu là kênh check-hh86-app, theo phiên chuyển lời; chờ chủ xác nhận.

- **Ở đâu:** màn Hôm nay, chỉ chủ thấy. Có số dòng mới. Mở mục ra là đã xem, máy nào mở cũng tính chung.
- **Mỗi dòng:** kênh, giờ, khách, hàng, số lượng, giá nếu có, câu đã nói, và tình trạng: chờ duyệt, thành đơn số mấy, đã bỏ, đã thay, hết hạn. Bấm vào thì tới đúng nháp hoặc đơn. App hiện mọi nháp đang chờ và 30 nháp đã xong gần nhất.
- **Không giữ hai nơi:** mục này đọc thẳng bảng nháp. Nội dung, kênh, giờ xem không sửa, không xóa được.
- **Đúng hai kênh:** PTKD (`/ke-hoach/mcp`, vai trò `assistant_plan`) và check-hh86-app (`/kiem-app/mcp`, vai trò mới `assistant_check`). Khóa riêng, tài khoản riêng. Máy chủ lấy tên kênh từ tài khoản và từ chối vai trò khác. Kênh check-hh86-app không đọc được số tổng.
- **Giới hạn chung hai kênh:** 20 nháp và 100 lần gọi mỗi ngày.
- **Chưa bảo đảm được:** cửa chỉ nhận ra khóa, không biết cuộc chat nào. Bộ nối bật ở cuộc chat khác thì cuộc chat đó cũng dùng được, nên chủ chỉ bật trong đúng kênh.
- **Chưa làm:** đẩy thông báo ra ngoài app. Nháp chăm khách (mục 8) vẫn ở chỗ cũ, công tắc tắt, chưa vào mục này.

**Hai điều luôn phải đúng (đề xuất, chờ chủ duyệt mới ghi vào `quy-tac-so-lieu.md`):**
1. Nháp không làm đổi một số nào về nợ, tiền, lãi, kho.
2. Một nháp ra nhiều nhất một đơn, và chỉ chủ duyệt được.

**Cần biết:** câu anh nói được giữ nguyên trong nháp. Nếu anh nói tên thật của khách thì tên đó đi qua Claude, vì chính anh gõ vào đó. App chưa có ô ghi chú cho đơn, nên ghi chú của nháp chỉ hiện để anh đọc.

Mã: `supabase/migrations/20261229200000_cua_ke_hoach_don_nhap.sql`. Bài thử: `supabase/tests/cua_claude/don_nhap.mjs`, `scripts/thu_trinh_duyet_don_nhap.cjs`. Tệp dán: `supabase/dan-tay/cua_don_nhap.md`.

Chưa đọc được trang gốc về huấn luyện, thời gian lưu và giới hạn Worker miễn phí (nguồn 8, 9, 10). Phải đọc trước khi cho số thật đi qua.

Mã: `cua-claude/`, `supabase/migrations/20261229100000_cua_ke_hoach.sql`. Bài thử: `supabase/tests/cua_claude/chay.sh`. Các bước chủ tự làm: `cua-claude/README.md`.

---

## Nguồn

Kiểm ngày 23/12/2026. **Đọc thẳng trang:** 1, 2, 3, 6, 7. **Chỉ thấy qua công cụ tìm kiếm, vì máy làm việc không mở được trang:** 4, 5, 8, 9, 10. Phải mở lại trang chính thức trước khi viết mã.

**Mở lại lúc viết bước 1 (23/12/2026):** 1, 2, 3, 6, 7 mở được. **Vẫn không mở được: 4, 5, 8, 9, 10** (mạng của máy làm việc chặn), nên các ý dựa vào chúng vẫn chưa đọc tận trang gốc: OAuth của Supabase, giới hạn Worker miễn phí, huấn luyện, thời gian lưu. Phải đọc trước khi cho số thật đi qua. Hai trang mới, mở được: 11, 12.

1. Duet: [Get started with Claude Duet](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet) (Việt Nam có trong danh sách nước dùng được)
2. Bộ nối tùy chỉnh: [Custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
3. Khóa trong mỗi lần gọi: [Authentication for connectors](https://claude.com/docs/connectors/building/authentication)
4. OAuth của Supabase: [OAuth 2.1 Server](https://supabase.com/docs/guides/auth/oauth-server/getting-started)
5. Quyền của khóa OAuth: [Token Security and RLS](https://supabase.com/docs/guides/auth/oauth-server/token-security)
6. Bộ nối trong Duet: [Use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)
7. Giọng nói: [Use voice mode](https://support.claude.com/en/articles/11101966-use-voice-mode)
8. Giới hạn Worker: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
9. Huấn luyện: [Is my data used for model training?](https://privacy.claude.com/en/articles/10023580-is-my-data-used-for-model-training)
10. Thời gian lưu: [How long do you store my data?](https://privacy.claude.com/en/articles/10023548-how-long-do-you-store-my-data)
11. Thêm bộ nối và dán khóa: [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted)
12. Giao thức của bộ nối (MCP), bản 2025-11-25 và 2026-07-28: [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http). Trang này bị chặn; đọc bản chữ gốc trong kho mã công khai của chính dự án MCP
