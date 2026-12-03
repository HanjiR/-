# Kế hoạch: Công cụ quản lý khách hàng, đơn hàng, công nợ — HH86 Food

> Tài liệu này **không chứa** tên khách, số điện thoại, giá vốn hay số nợ thật. Mọi ví dụ đều là dữ liệu giả.

---

## 0. Bối cảnh và những gì đã chốt qua phỏng vấn

**Vì sao làm:** Thông tin khách, đơn, công nợ đang nằm rải rác (Zalo, điện thoại, Sheet, các cuộc chat AI) nên phải nhập lại nhiều lần, dễ quên lời hứa và quên nhắc nợ. Kỳ thử "P1 – live pilot 24/11–01/12/2026" trên Sheet cho thấy hai điểm vướng: **nhập trên điện thoại quá khó** (Sheet nhiều cột, phải kéo ngang) và **AI trong chat hay sai hoặc quên quy tắc** (phải kiểm lại, dễ ghi trùng hoặc ghi nhầm cột).

**Mục tiêu:** Một app web dùng tốt trên điện thoại. Mỗi việc chỉ ghi một lần. App tự nhắc nợ và nhắc tái mua. Mọi con số đều có nguồn. Sẵn sàng cho đội 3–6 người.

| Câu hỏi | Câu trả lời |
|---|---|
| Quy mô | Trên 200 khách sỉ hoặc trên 800 đơn/tháng |
| Số người dùng trong 6–12 tháng | 3–6 người |
| Người bảo trì | Bạn tự làm cùng AI (Claude/Codex) |
| Ngân sách | Dưới 500.000đ/tháng |
| Chu kỳ tái mua | Khách có từ 3 đơn trở lên: lấy **khoảng cách trung vị** giữa các lần mua. Khách ít đơn hơn: dùng số bạn nhập, nếu không có thì dùng mặc định của nhóm khách, nếu vẫn không có thì ghi **N/A**. Bạn luôn sửa tay được. Khách cỗ/tiệc **không** nhắc theo chu kỳ, chỉ nhắc theo ngày hẹn bạn đặt |
| Cách thu tiền | Không có lịch cố định. Khách mới thường trả sau 2–3 ngày, khách quen 1–2 tuần. Có các kiểu: gối đầu, chốt nợ theo tuần/tháng, đặt cọc (cỗ/tiệc) |
| AI | Dùng API AI trả phí, có **trần chi phí tháng**. Che bớt số điện thoại trước khi gửi |
| Quyền nhân viên | Thấy công nợ của khách mình phụ trách. Ghi tiền thu thì ở trạng thái "chờ chủ xác nhận". Không thấy giá vốn và tổng nợ cả công ty |
| Thông báo | Giai đoạn đầu chỉ cần mở app là thấy, chưa gửi thông báo |
| Giá bán | Bảng giá theo nhóm khách, cộng giá riêng đã hứa cho từng khách (có ngày và nguồn) |
| Chạy song song | Ghi vào app. App xuất bản sao sang **một file Sheet riêng** để đối chiếu. Sổ cũ chỉ được đọc, không bị sửa |

**Sổ hiện tại (chỉ ghi lại cấu trúc):** Ngoài 4 tab chính còn có tab "Bắt đầu". Cụ thể:
- **Khách hàng:** khoảng 300 dòng, cột A–W, có cột "Nhắc việc" tự tính, có phân nhóm A/B/C.
- **Công nợ:** cột A–K. Mỗi khoản nợ có một mã. Đã tách khoản "đã đối chiếu" với khoản "chưa xác minh / cần kiểm tra"; chỉ khoản đã đối chiếu mới được cộng vào tổng.
- **Khách tiềm năng:** cột A–AA, các đầu mối từ năm 2025.
- **Giao dịch:** đã có thiết kế sổ cái tốt, gồm các cột Mã GD, Ngày phát sinh, Loại GD, Mã KH/NCC, SKU, Kg, Đơn giá, Số tiền riêng, Mã đơn/nợ gốc, Hạn trả, Mã chứng từ/nguồn, Khóa chống trùng, Trạng thái, Mã GD điều chỉnh, Ghi nhận lúc, Người xác nhận, Ghi chú/lý do, Giá trị, Thực thu, Thực chi, Nhập kg, Xuất kg, Cảnh báo trùng.

App mới **giữ đúng tinh thần đó**: không xóa dòng gốc, sửa sai bằng dòng điều chỉnh, có khóa chống trùng, có người xác nhận.

---

## 1. So sánh phương án công nghệ

| Tiêu chí | A. Nâng cấp Google Sheet + Apps Script + AI | B. Công cụ no-code (AppSheet, Glide…) | C. Tự xây app web (PWA) + cơ sở dữ liệu Supabase |
|---|---|---|---|
| Dùng trên điện thoại | Kém. Pilot P1 đã cho thấy điều này | Tốt, có sẵn giao diện điện thoại | Tốt, thiết kế riêng cho điện thoại và "cài" được lên màn hình chính |
| Chi phí/tháng | ~0đ + phí AI | Tính theo đầu người. Với 3–6 người dễ vượt 500.000đ (*ước tính, cần kiểm tra bảng giá hiện hành*) | ~0đ ở gói miễn phí + phí AI (trần ~200.000đ). Khi đội lớn, nâng gói cơ sở dữ liệu (~25 USD/tháng, *cần kiểm tra*) |
| Tự bảo trì được không | Dễ lúc đầu, nhưng rối khi công thức nhiều lên | Dễ, nhưng bị giới hạn bởi tính năng của nền tảng | Cần nhờ AI viết code. Bù lại, code nằm trên GitHub, có lịch sử thay đổi, quay lại bản cũ được |
| Bảo mật dữ liệu khách và nợ | Yếu. Ai mở được file thì thấy hết cột. Khó giấu giá vốn với nhân viên | Khá. Có lọc theo người dùng | Mạnh. Quyền được đặt **ngay trong cơ sở dữ liệu**: nhân viên không thể lấy dữ liệu ngoài quyền, kể cả khi giao diện có lỗi |
| Mở rộng khi thêm người, thêm sản phẩm | Kém khi có trên 800 đơn/tháng và nhiều người ghi cùng lúc | Khá, nhưng chi phí tăng theo số người | Tốt. Sản phẩm là một danh sách; thêm người không tốn thêm tiền ở quy mô này |
| Bắt đầu dùng sớm | Ngay | 1–2 tuần | Bước 1 dùng được sau khoảng 1–2 tuần làm cùng AI |
| AI rút dữ liệu từ chat, có duyệt | Khó làm chắc chắn (đúng như lỗi đã gặp ở P1) | Hạn chế | Làm chuẩn được: AI chỉ tạo **bản nháp**, phần mềm tự kiểm tra trùng và đúng định dạng, bạn bấm duyệt rồi mới lưu |

### Đề xuất: Phương án C

Lý do, nói đơn giản:
1. Hai điểm vướng của P1 (khó nhập trên điện thoại, AI ghi sai) chỉ được giải quyết tận gốc khi có **màn hình nhập riêng cho điện thoại** và **phần mềm kiểm tra trước khi lưu**, thay vì trông vào việc AI nhớ quy tắc.
2. Quy mô trên 200 khách sỉ, trên 800 đơn/tháng, 3–6 người là quá sức Sheet. No-code thì tính tiền theo đầu người, dễ vượt ngân sách 500.000đ.
3. Việc phân quyền (nhân viên không thấy giá vốn, chỉ thấy khách mình phụ trách) cần được khóa ở tầng dữ liệu. Supabase làm được việc này sẵn.
4. Bạn đã quen GitHub và đã dùng AI viết code. Mọi thay đổi đều có lịch sử và quay lại được.

**Thành phần:**
- **Cơ sở dữ liệu, đăng nhập, phân quyền:** Supabase. Máy chủ chọn đặt tại Singapore cho nhanh.
- **App web dạng PWA:** "cài" lên màn hình điện thoại như một app bình thường.
- **AI:** API của một nhà cung cấp lớn, có trần chi phí.
- **Nơi chạy app:** Cần bạn duyệt một điểm. **Gói miễn phí (Hobby) của Vercel chỉ cho dùng phi thương mại** (*cần kiểm tra lại điều khoản hiện hành*), mà app nội bộ của công ty là dùng thương mại. Có hai cách:
  - (a) Cloudflare Pages, gói miễn phí cho phép dùng thương mại (*cần kiểm tra*).
  - (b) Vercel Pro, khoảng 20 USD/tháng.

  Kế hoạch mặc định chọn (a) để giữ trong ngân sách. Website hiện tại vẫn để nguyên trên Vercel.

**Rủi ro cần biết:**
- Gói miễn phí của Supabase không có sao lưu tự động. App sẽ **tự xuất bản sao hằng ngày** sang Sheet riêng hoặc Google Drive.
- Dự án ở gói miễn phí sẽ tạm dừng nếu 7 ngày không ai dùng. Với việc dùng hằng ngày thì không ảnh hưởng.

---

## 2. Ai được làm gì (phân quyền)

Vai trò là **một danh sách**, sau này thêm vai trò mới không cần làm lại phần mềm.

| Quyền | Chủ (owner) | Kế toán | Nhân viên bán hàng | Marketing |
|---|---|---|---|---|
| Xem khách | Tất cả | Tất cả | Chỉ khách mình phụ trách | Chỉ khách tiềm năng, không có công nợ |
| Xem / ghi đơn | Tất cả | Xem tất cả | Khách mình phụ trách | — |
| Xem công nợ | Tất cả + tổng toàn công ty | Tất cả + tổng | Nợ của khách mình phụ trách, không có tổng | — |
| Ghi tiền thu | Ghi và xác nhận | Ghi và xác nhận | Ghi ở trạng thái **chờ xác nhận** | — |
| Giá vốn, lợi nhuận | Có | Có | Không | Không |
| Sửa danh mục sản phẩm, bảng giá | Có | Không | Không | Không |
| Thêm người, đổi quyền | **Chỉ chủ** | Không | Không | Không |
| Dùng AI rút dữ liệu / trợ lý | Có | Có | Có, trong phạm vi quyền của mình | Có, trong phạm vi quyền của mình |

**Nguyên tắc chung:**
- Mọi thay đổi đều được ghi nhật ký: ai sửa, lúc nào, giá trị trước và sau.
- Không xóa giao dịch đã ghi. Sửa sai bằng dòng điều chỉnh.
- Trợ lý AI chỉ đọc được dữ liệu trong quyền của người đang hỏi.
- Giá vốn để ở một bảng riêng mà nhân viên không có quyền đọc.

---

## 3. Dữ liệu cần lưu

Viết bằng lời. Mỗi "bảng" giống một tab trong Sheet.

- **Người dùng và Vai trò:** tên, vai trò, trạng thái hoạt động.
- **Nhóm khách:** nhà hàng, chợ hải sản, cửa hàng, cỗ cưới/tiệc, đại lý/đối tác, khách lẻ online… Mỗi nhóm có *chu kỳ mặc định* (có thể để trống) và *số ngày trả nợ mặc định*.
- **Khách hàng:** mã khách (giữ mã cũ của Sổ), tên, nhóm, người phụ trách, khu vực, điểm giao, liên hệ, hạng A/B/C, chu kỳ nhập tay, số ngày trả nợ riêng, trạng thái (đang mua / tiềm năng / ngừng), nguồn.
- **Sản phẩm:** một danh sách gồm mã SKU, tên, dòng chất lượng, đơn vị (kg / hộp / gói), quy cách (số miếng/kg nếu có), **đang bán / ẩn**. Thêm, sửa, ẩn sản phẩm không cần đổi cấu trúc dữ liệu. Giá vốn lưu ở bảng riêng.
- **Bảng giá:** giá theo nhóm khách và theo SKU, kèm ngày hiệu lực.
- **Lời hứa:** khách, loại lời hứa (giá / ngày giao / số lượng / điểm giao / bên chịu cước / khác), nội dung, hạn, trạng thái (mở / đã giữ / đã đổi), nguồn.
- **Đơn hàng và Dòng đơn:** ngày đặt, ngày giao hẹn, điểm giao, bên chịu cước, trạng thái (nháp → đã chốt → đã giao → hủy). Mỗi dòng đơn gồm SKU, số lượng, đơn vị, đơn giá, thành tiền.
- **Khoản phải thu (công nợ):** sinh ra khi đơn được giao. Gồm số tiền, hạn trả (tự tính theo số ngày trả nợ của khách, sửa được), mức đối chiếu (đã đối chiếu / chưa xác minh — giữ như Sổ hiện tại), ngày hẹn trả.
- **Tiền thu:** ngày, số tiền, hình thức thanh toán, người ghi, trạng thái (chờ xác nhận / đã xác nhận).
  - Phần **phân bổ** cho biết tiền thu trả cho khoản nợ nào. Mặc định trừ **khoản cũ nhất trước** (phù hợp kiểu gối đầu); có thể chọn tay khoản cụ thể.
  - **Tiền cọc** là tiền thu chưa gắn với khoản nợ nào.
- **Lần nhắc nợ / liên hệ:** ngày, kênh, kết quả, ngày hẹn trả mới. Nhờ đó app biết "đã nhắc chưa".
- **Bước tiếp theo:** mỗi khách có một việc kế tiếp và một ngày hẹn.
- **Ghi chú / tương tác:** nội dung tóm tắt và nguồn (Zalo / điện thoại / gặp trực tiếp).
- **Bản nháp từ AI:** đoạn văn gốc, kết quả AI rút ra, cảnh báo trùng, người duyệt, trạng thái.
- **Đợt nhập dữ liệu:** dữ liệu được lấy từ file nào, tab nào, dòng nào, vào lúc nào. Dùng để truy nguồn.
- **Nhật ký thay đổi.**

**Số nào cũng có nguồn:**
- Mỗi con số trên màn hình đều bấm vào được để xem nó lấy từ các giao dịch nào.
- Thiếu dữ liệu thì hiện **N/A**.
- Báo cáo tách riêng **tiền dự kiến thu** (nợ đến hạn) và **tiền đã thu** (chỉ tính khoản đã xác nhận).

**Cách tính "đến kỳ tái mua":**
- Ngày dự kiến mua lại = ngày mua gần nhất + chu kỳ.
- Chu kỳ lấy theo thứ tự ưu tiên: số bạn sửa tay → trung vị (nếu khách có từ 3 đơn) → số bạn nhập cho khách → mặc định của nhóm → N/A.
- "Lâu chưa mua" = đã quá 1,5 lần chu kỳ. Hệ số 1,5 chỉnh được.
- Khách cỗ/tiệc: chỉ nhắc theo ngày hẹn.
- App hiện thêm dòng sản phẩm khách hay lấy và số kg trung bình mỗi lần.

---

## 4. Các màn hình (thiết kế cho điện thoại, dùng một tay)

1. **Hôm nay:** các thẻ việc xếp theo mức ưu tiên.
   - Nhắc nợ: quá hạn, đến hạn hôm nay, đến ngày hẹn trả.
   - Đến kỳ tái mua.
   - Lâu chưa mua.
   - Đơn cần giao hôm nay hoặc ngày mai.
   - Lời hứa sắp tới hạn.
   - Khách chưa có bước tiếp theo.

   Mỗi thẻ có các nút: Gọi, Mở Zalo, "Đã nhắc", "Hẹn ngày", "Ghi thu".
2. **Danh sách khách:** tìm theo tên, mã khách hoặc số điện thoại; lọc theo nhóm, người phụ trách, hạng A/B/C.
3. **Hồ sơ khách:** tóm tắt (đang nợ, chu kỳ, ngày dự kiến mua lại, sản phẩm hay lấy), lịch sử đơn theo sản phẩm, công nợ và tiền thu, lời hứa còn mở, ghi chú, bước tiếp theo.
4. **Ghi nhanh:** chọn khách → thêm sản phẩm bằng nút bấm → app tự điền giá đã hứa hoặc giá theo nhóm → lưu. Ghi tiền thu chỉ trong 3 lần chạm.
5. **Dán chat / ghi chú (AI):**
   - Dán đoạn văn → AI rút ra bản nháp gồm khách, sản phẩm, số lượng, lời hứa, tiền thu, tiền còn nợ, bước tiếp theo.
   - Mỗi mục có ô tích chọn.
   - App cảnh báo trùng (cùng khách, cùng ngày, cùng số tiền).
   - Bạn sửa nếu cần, bấm **Duyệt** rồi mới lưu.
6. **Công nợ:** danh sách nợ theo tuổi nợ (0–7 ngày, 8–14 ngày, 15–30 ngày, trên 30 ngày); khoản chờ xác nhận; khoản chưa xác minh.
7. **Báo cáo dòng tiền:** theo ngày hoặc tuần, gồm đã thu, dự kiến thu, doanh số đã giao, nợ mới phát sinh. Mỗi số đều có nguồn.
8. **Tính lượng cho cỗ/tiệc:**
   - Nhập: số khách, số người mỗi mâm, số miếng mỗi người, số miếng mỗi kg, % dự phòng (mặc định 5%).
   - Cách tính: số mâm = số khách chia số người mỗi mâm, làm tròn lên. Tổng số miếng = số mâm × số người mỗi mâm × số miếng mỗi người. Số kg = tổng số miếng ÷ số miếng mỗi kg. Cộng phần dự phòng, rồi làm tròn lên mỗi nấc 0,5 kg.
   - Có nút "tạo đơn nháp" từ kết quả.
9. **Trợ lý AI:** hỏi nhanh, ví dụ "chuẩn bị cuộc gọi với khách X", "tuần này ai nợ quá hạn?". Trợ lý **chỉ đọc**, trả lời kèm nguồn, chỉ trong quyền của người hỏi.
10. **Cài đặt (chỉ chủ):** sản phẩm, bảng giá, nhóm khách, người dùng và vai trò, trần chi phí AI, xuất dữ liệu.
11. **Đối chiếu với Sổ cũ:** bảng so lệch số nợ và số đơn theo từng khách giữa app và Sổ.

---

## 5. Chạy song song và chuyển dữ liệu từ Sổ khách hàng

1. **Sổ cũ chỉ được đọc.** App không bao giờ ghi vào file Sổ khách hàng.
2. **Lấy dữ liệu:**
   - Bạn tải từng tab về dạng CSV (hoặc cấp quyền chỉ-đọc), đưa vào màn hình nhập dữ liệu.
   - App hiện bảng **ghép cột** (cột Sổ → trường trong app) để bạn duyệt. Bảng này được làm khi bắt đầu Bước 1, vì dòng tiêu đề của các tab Khách hàng, Công nợ, Khách tiềm năng nằm dưới phần ghi chú đầu tab.
   - Mỗi dòng được nhập đều mang theo nguồn (tab và số dòng) và mã gốc.
3. **Thứ tự chuyển:**
   1. Khách hàng và Công nợ (Bước 1).
   2. Giao dịch, để tính chu kỳ (Bước 1).
   3. Khách tiềm năng (Bước 3).
4. **Khoản "chưa xác minh / cần kiểm tra"** được chuyển sang với nguyên trạng thái đó và **không cộng vào tổng** cho đến khi bạn xác nhận.
5. **Trong thời gian song song:**
   - Mọi việc mới đều ghi vào app.
   - App xuất **bản sao vào một file Sheet riêng** ("HH86 – Bản sao từ app"), cập nhật hằng ngày.
   - Mỗi tuần, màn hình Đối chiếu liệt kê các khách bị lệch để bạn xử lý.
6. **Tiêu chí bỏ hẳn Sổ cũ:** 2 tuần liên tiếp không còn lệch chưa giải thích được, và bạn đồng ý. Sau đó Sổ cũ chỉ còn là kho lưu trữ.

---

## 6. Thứ tự làm — từng bước nhỏ, bước nào cũng kiểm tra được

Mỗi bước kết thúc bằng một buổi bạn tự dùng thử trên điện thoại. Không bước nào được thay đổi dữ liệu gốc, quyền truy cập hay chi phí khi chưa có bạn duyệt.

**Bước 0 — Nền móng (2–3 ngày)**
- Tạo dự án Supabase. Bạn tự tạo tài khoản; mình hướng dẫn từng bước.
- Tạo app trống có đăng nhập. Chỉ tài khoản chủ vào được.
- Đặt sẵn khung phân quyền theo vai trò ngay từ đầu.

✅ *Kiểm tra:* Đăng nhập được trên điện thoại. "Cài" được lên màn hình chính. Tài khoản lạ không vào được.

**Bước 1 — Nhắc công nợ và nhắc tái mua cho khách sỉ (dùng thật ngay)**
- 1a. Nhập Khách hàng và Công nợ từ CSV, có bảng ghép cột, đánh dấu nguồn.
- 1b. Màn hình **Hôm nay**, phần nhắc nợ: quá hạn, đến hạn, đến ngày hẹn trả. Có các nút "Đã nhắc", "Hẹn ngày trả", "Ghi thu" (tiền trừ khoản cũ nhất trước).
- 1c. Nhập Giao dịch → tính chu kỳ (theo thứ tự ưu tiên ở mục 3) → phần **đến kỳ tái mua** và **lâu chưa mua**. Cho sửa chu kỳ tay; đặt chu kỳ mặc định theo nhóm.
- 1d. Hồ sơ khách bản gọn: nợ, lịch sử mua theo sản phẩm, chu kỳ, các lần nhắc.

✅ *Kiểm tra:*
- Tổng nợ đã đối chiếu trên app **khớp đúng** với dòng "Tổng đã đối chiếu còn phải thu" của tab Công nợ.
- Đối chiếu tay 10 khách ngẫu nhiên.
- Số khách bị đánh dấu quá hạn khớp với cột Nhắc việc trong Sổ.
- Với 5 khách quen, chu kỳ app tính ra hợp lý theo hiểu biết của bạn. Khách thiếu dữ liệu hiện N/A.

**Bước 2 — Ghi đơn và ghi tiền thu nhanh trên điện thoại, kèm bản sao để đối chiếu**
- Danh mục sản phẩm và bảng giá (theo nhóm, cộng giá riêng của từng khách).
- Form ghi đơn và ghi tiền thu. Tiền cọc. Đơn tự sinh khoản nợ và hạn trả.
- Xuất bản sao hằng ngày sang Sheet riêng. Màn hình Đối chiếu tuần.

✅ *Kiểm tra:* Ghi một đơn hoặc một khoản thu trong dưới 30 giây. Sau 1 tuần, bảng đối chiếu không còn lệch chưa giải thích được. Thêm hoặc ẩn một sản phẩm mà không cần sửa code.

**Bước 3 — Lời hứa và bước tiếp theo**
- Ghi lời hứa (giá, ngày giao, số lượng, điểm giao, bên chịu cước).
- Thẻ "lời hứa sắp tới hạn" và "khách chưa có bước tiếp theo".
- Nhập tab Khách tiềm năng.

✅ *Kiểm tra:* Lời hứa được tạo hiện đúng hạn trên màn hình Hôm nay. Khi ghi đơn, app tự điền giá đã hứa.

**Bước 4 — Dán chat, AI rút dữ liệu, bạn duyệt rồi mới lưu**
- Che bớt số điện thoại trước khi gửi cho AI.
- Kết quả trả về theo mẫu cố định, phần mềm kiểm tra lại.
- Cảnh báo trùng. Trần chi phí tháng: vượt thì tự dừng và báo bạn.

✅ *Kiểm tra:* Dùng 20 đoạn chat mẫu (đã đổi tên và số) để đo tỉ lệ rút đúng. Không có gì được lưu khi chưa bấm Duyệt. Dán lại cùng một đoạn thì app báo trùng.

**Bước 5 — Báo cáo dòng tiền theo ngày và tuần**

✅ *Kiểm tra:* Số "đã thu" bằng đúng tổng các khoản thu đã xác nhận. Bấm vào số nào cũng thấy danh sách nguồn.

**Bước 6 — Công cụ tính lượng cho cỗ/tiệc**

✅ *Kiểm tra:* Tính tay 3 ví dụ và so với kết quả của app. Tạo được đơn nháp từ kết quả.

**Bước 7 — Mở cho nhân viên**
- Thêm người dùng và gán khách phụ trách.
- Tiền thu do nhân viên ghi ở trạng thái chờ chủ xác nhận.

✅ *Kiểm tra:* Đăng nhập bằng tài khoản nhân viên thử: không thấy khách của người khác, không thấy giá vốn, không thấy tổng nợ. Thử cố mở bằng đường link trực tiếp cũng bị chặn.

**Bước 8 — Trợ lý AI hỏi đáp (chỉ đọc)**

✅ *Kiểm tra:* Câu trả lời nào cũng kèm nguồn. Nhân viên hỏi về khách không thuộc mình thì bị từ chối.

**Bước 9 — Chuyển hẳn khỏi Sổ cũ** khi đạt tiêu chí ở mục 5.6 và bạn đồng ý.

---

## 7. Việc cần bạn duyệt trước khi bắt đầu Bước 0

1. Đồng ý chọn phương án C.
2. Chọn nơi chạy app: Cloudflare Pages miễn phí (mặc định) hay Vercel Pro (khoảng 20 USD/tháng).
3. Chọn nhà cung cấp API AI và mức trần chi phí tháng (đề xuất 200.000đ).
4. Tự tạo tài khoản Supabase (và Cloudflare nếu chọn). Mình hướng dẫn, không thao tác thay.
