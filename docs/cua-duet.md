# Cửa Duet: bản thiết kế

Ghi 23/12/2026. **Chưa đổi bảng, chưa triển khai.** Mới có mã của bước 1 "Thử đường nối", chỉ trả số giả: `duet-thu/`, chưa đưa lên Cloudflare. Các bước còn lại xếp sau phần kho.

**Chủ đã chốt 23/12/2026 (3 trong 8 câu ở mục 7):**
- Câu 1: Claude chỉ thấy **mã khách hoặc tên gọi tắt**.
- Câu 2: thử đường nối bằng **số giả** trước phần kho.
- Câu 3: chỉ đọc **tổng lãi tháng**.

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

**Bị dụ:** Duet đọc cả email và trang web, trong đó có thể có câu lừa AI. Anthropic cũng nói không cách chống nào hoàn hảo [1]. Vì vậy cửa chỉ tạo được nháp, và ô ghi chú của khách không bao giờ được gửi ra.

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
1. **Thử đường nối:** một Worker nhỏ trả số giả, không chạm máy chủ. **Đã viết mã ở `duet-thu/` (23/12/2026), chờ duyệt đưa lên.** Trả lời 5 câu "cần thử" ở mục 4. Trượt câu 1 thì dừng.
2. Đọc số, trên bản thử.
3. Đơn nháp, trên bản thử.
4. Codex soát, rồi đọc số trên bản chính, 1 tuần.
5. Đơn nháp trên bản chính.
6. Dòng tiền, khi kho và nợ xưởng đã triển khai.

---

## 7. Các câu anh cần quyết

1. **Cho số thật ra Claude tới mức nào?** (a) chỉ tổng, không theo khách; (b) theo mã khách hoặc tên gọi tắt; (c) tên thật. **ĐÃ CHỐT 23/12/2026: (b)**, sau khi đã tắt cài đặt huấn luyện. Đã ghi vào kế hoạch.
2. **Làm bước 1 (thử đường nối, số giả) trước phần kho không?** **ĐÃ CHỐT 23/12/2026: có.** Việc nhỏ, và biết sớm Duet có dùng được không. Các bước sau vẫn xếp sau kho.
3. **Cho Duet đọc lãi không?** **ĐÃ CHỐT 23/12/2026: chỉ tổng lãi tháng**, không có giá vốn từng sản phẩm, không có lương.
4. **Gửi nháp có cần bấm đồng ý trong Duet không?** **Đề xuất: không**, vì anh đang lái xe và nháp nào cũng phải duyệt trong app.
5. **Nháp hết hạn sau bao lâu?** **Đề xuất: 7 ngày.**
6. **Giờ đọc số?** **Đề xuất: 7:00 và 20:00.** Bản sáng đọc nợ, đơn giao, tự kiểm; bản tối đọc tiền thu, đơn mai giao.
7. **Thêm nợ xưởng vào phạm vi phần kho không?** Nhánh kho đã làm phần này, chưa triển khai. Còn câu phụ: có thêm **hạn trả xưởng** không? **Đề xuất: có**, làm sau khi kho chạy ổn. Không có thì dòng tiền ra không chia được theo tuần.
8. **Ai dùng cửa này?** **Đề xuất: chỉ anh.** Nhân viên thì xét lại sau.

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
