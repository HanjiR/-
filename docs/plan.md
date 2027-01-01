# Kế hoạch: Công cụ quản lý khách hàng, đơn hàng, công nợ — HH86 Food

> Trạng thái: **đã duyệt ngày 04/12/2026**. Bước 0a **xong**, chủ duyệt giao diện ngày 04/12/2026. Đang làm **Bước 0** (chủ đồng ý ngày 04/12/2026).
> Tài liệu này **không chứa** tên khách, số điện thoại, giá vốn hay số nợ thật. Mọi ví dụ trong tài liệu đều là dữ liệu giả.

---

## Ba câu hỏi gốc

**1. Ai gặp vấn đề?**
- Trước hết là chủ HH86: hiện tự làm phần lớn việc bán hàng, chăm khách và theo dõi tiền.
- Sau này là nhân viên bán hàng và kế toán, khi đội lên 3–6 người.
- Gián tiếp là khách sỉ: bị nhắc nợ muộn hoặc nhắc nhầm, bị quên lời hứa về giá hay ngày giao.

**2. Hiện đang xử lý thế nào?**
- Thông tin nằm ở bốn nơi: Zalo, điện thoại, Sheet "Sổ khách hàng" và các cuộc chat AI.
- Cùng một việc phải chép đi chép lại nhiều lần.
- Nhắc nợ và nhắc tái mua dựa vào trí nhớ, cộng với cột Nhắc việc trong Sổ.
- Sổ không được cập nhật đều: ngày 03/12/2026 mới có 3 khách và 18 giao dịch, trong khi thực tế có dưới 20 khách sỉ.

**3. Nếu không giải quyết thì mất gì?**
- Tiền thu chậm, vì quên nhắc nợ hoặc không biết khoản nào đã quá hạn.
- Mất đơn, vì không nhắc khách đúng kỳ nhập lại.
- Mất uy tín, vì quên lời hứa với khách.
- Mất thời gian ghi sổ mỗi ngày.

**Con số dùng để đối chiếu ở mốc 2 tuần sau Bước 2** (chủ chốt ngày 04/12/2026): **số khoản công nợ bị quên nhắc hoặc nhắc trễ trong một tháng.**
- **Định nghĩa (chủ duyệt ngày 04/12/2026):** một khoản nợ bị tính là "quên hoặc nhắc trễ" khi đã qua hạn trả, hoặc qua ngày khách hẹn trả, quá 1 ngày mà vẫn chưa có lần nhắc nào được ghi lại.
- **Mức hiện tại: khoảng 5 khoản/tháng.** Đây là **ước lượng của chủ, chưa đo** (chủ cung cấp ngày 04/12/2026). Nguồn: ước lượng của chủ, không có số liệu đo. Khi so ở mốc 2 tuần cần nhớ đây là ước lượng, không phải số đo.
- **Ở mốc 2 tuần:** app tự đếm từ nhật ký nhắc nợ, không dựa vào cảm nhận. Số đếm trong 2 tuần được nhân 2 để so với mức một tháng.
- **Kết quả mong đợi:** số khoản giảm so với mức hiện tại. Nếu không giảm, đây là một lý do để dừng và xem lại hướng đi (mục 7).

---

## 0. Bối cảnh và những gì đã chốt

**Vì sao cần làm:** Thông tin về khách, đơn hàng và công nợ đang nằm rải rác ở Zalo, điện thoại, Sheet và các cuộc chat AI. Hậu quả là phải nhập lại nhiều lần, dễ quên lời hứa với khách và quên nhắc nợ. Kỳ thử "P1 – live pilot 24/11–01/12/2026" trên Sheet gặp hai vướng mắc:
- Nhập liệu trên điện thoại quá khó: Sheet nhiều cột, phải kéo ngang.
- AI trong chat hay ghi sai hoặc quên quy tắc, nên phải kiểm lại; dễ ghi trùng hoặc ghi nhầm cột.

**Mục tiêu:** Một app web dùng tốt trên điện thoại. Mỗi việc chỉ ghi một lần. App tự nhắc nợ và nhắc tái mua. Mọi con số đều có nguồn. Sẵn sàng cho đội 3–6 người.

### Quy mô hiện tại

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| Khách đang mua có trong Sổ | 3 (cả 3 thuộc nhóm "Hải sản tươi") | Đếm tab Khách hàng, 03/12/2026 |
| Khách tiềm năng trong Sổ | 73 đầu mối từ năm 2025 | Đếm tab Khách tiềm năng, 03/12/2026 |
| Khoản công nợ trong Sổ | 2 khoản, thuộc 1 khách | Đếm tab Công nợ, 03/12/2026 |
| Giao dịch trong Sổ | 18 dòng: 8 bán, 5 thu, 4 nhập, 1 điều chỉnh. Gồm 2 khách và 5 SKU, chủ yếu trong kỳ pilot | Đếm tab Giao dịch, 03/12/2026 |
| Khách sỉ đang mua thực tế | Dưới 20 | Chủ ước tính, 03/12/2026 |
| Số đơn thực tế mỗi tháng | Dưới 100 | Chủ ước tính, 03/12/2026 |
| Số khách và số đơn chính xác | **N/A**: sẽ đếm lại khi nhập dữ liệu ở Bước 1 | — |

Sổ mới chỉ ghi được một phần nhỏ thực tế. Phần lớn thông tin vẫn nằm ở Zalo và trong trí nhớ của chủ.

### Các quyết định đã chốt qua phỏng vấn

| Câu hỏi | Câu trả lời |
|---|---|
| Số người dùng trong 6–12 tháng | 3–6 người |
| Người bảo trì | Chủ tự làm, cùng AI (Claude/Codex) |
| Ngân sách | Dưới 500.000đ mỗi tháng |
| Chu kỳ tái mua | Khách có từ 3 đơn trở lên: lấy khoảng cách **trung vị** giữa các lần mua (trung vị là giá trị ở giữa khi xếp các khoảng cách từ ngắn đến dài). Khách ít đơn hơn: dùng số chủ nhập; nếu chưa có thì dùng mặc định của nhóm khách; nếu vẫn không có thì ghi **N/A**. Chủ luôn sửa tay được. Khách cỗ/tiệc chỉ được nhắc theo ngày hẹn |
| Cách thu tiền | Không có lịch cố định: khách mới thường trả sau 2–3 ngày, khách quen sau 1–2 tuần. Có các hình thức gối đầu (trả đơn cũ khi lấy đơn mới), chốt nợ theo tuần hoặc tháng, đặt cọc (với cỗ/tiệc) |
| Hướng công nghệ | **Phương án C** (chủ đồng ý hướng đi, 03/12/2026) |
| Chỗ chạy app | **Chưa chốt.** Chủ tự mở trang chính thức để kiểm giá và điều khoản (mục 1.4). Chưa dùng Vercel Pro |
| AI | Dùng API AI trả phí. **Trần chi phí: 100.000đ/tháng**, tăng sau nếu cần. Nhà cung cấp AI được chọn ở Bước 4, sau khi thử 20 đoạn chat mẫu. Che số điện thoại trước khi gửi cho AI |
| Cách chuyển dữ liệu | **Đổi 22/12/2026:** nhập cả lịch sử đơn và thu tiền từ đầu sổ, máy chủ tự tính, đối chiếu số PTKD chốt 18/12/2026; nợ trước khi có sổ vẫn là nợ đầu kỳ (mục 5). Trước đó: cách (b), chuyển hẳn tại một ngày chốt |
| Mốc xem lại hướng đi | Sau Bước 2: nếu trong 2 tuần chủ không dùng app mỗi ngày thì **dừng và xem lại hướng** (mục 7) |
| Tài khoản và khóa bí mật | Chủ tự tạo tài khoản Supabase (và Cloudflare) ở Bước 0, có hướng dẫn từng bước. **Không dán khóa bí mật (key) vào chat** (xem mục 1.6) |
| Quyền của nhân viên | Thấy công nợ của khách mình phụ trách. Khoản thu do nhân viên ghi phải chờ chủ xác nhận. Không thấy giá vốn, không thấy tổng nợ của công ty |
| Nhắc việc | Giai đoạn 1: mở app là thấy việc cần làm. **Nhắc việc hằng ngày** (email hoặc thông báo trên điện thoại) để sang **giai đoạn 2** |
| Giá bán | Có bảng giá theo nhóm khách, cộng thêm giá riêng đã hứa với từng khách (ghi rõ ngày và nguồn) |

### Cấu trúc Sổ hiện tại

Phần này chỉ ghi tên cột, dùng để ghép cột khi nhập dữ liệu.

- **Khách hàng** (tiêu đề ở dòng 5): Mã KH, Khách / Cơ sở, Nhóm khách, Ưu tiên, Giai đoạn, Bước tiếp theo, Hạn xử lý, Nhắc việc, Quan hệ, Người liên hệ, Điện thoại / Zalo, Khu vực, Nhu cầu / ngày cần / kg, Lần liên hệ gần nhất, Phản hồi / vướng mắc, Ghi chú / nguồn, Ngày mua gần nhất, Chu kỳ mua (ngày), Dự kiến mua lại, Còn phải thu (₫), Tình trạng mua, Số lượt gọi lại, Kết quả kéo lại.
- **Công nợ** (tiêu đề ở dòng 4): Mã khoản nợ, Mã KH, Ngày bán, Hạn thanh toán, Phải thu, Đã thu lũy kế, Còn phải thu, Trạng thái, Ngày thu gần nhất, Chứng từ / ghi chú, Xác minh. Tab này tách khoản "đã đối chiếu" với khoản "cần kiểm tra"; chỉ khoản đã đối chiếu được cộng vào tổng.
- **Khách tiềm năng** (tiêu đề ở dòng 5): 27 cột, gồm Mã lịch sử, Nhóm / công việc, Lịch sử 2025, Tình trạng hiện tại, Bước tiếp theo, Điều kiện thanh toán, Ngày dự kiến nhập lại, Mã KH hiện tại…
- **Giao dịch** (tiêu đề ở dòng 3): sổ cái gồm Mã GD, Ngày phát sinh, Loại GD (BÁN / THU / NHẬP / ĐIỀU CHỈNH), Mã KH/NCC, SKU, Kg, Đơn giá, Số tiền riêng, Mã đơn/nợ gốc, Hạn trả, Mã chứng từ/nguồn, Khóa chống trùng, Trạng thái (ĐÃ GHI / REVIEW / CHỜ XÁC NHẬN), Mã GD điều chỉnh, Ghi nhận lúc, Người xác nhận, Ghi chú/lý do, Giá trị, Thực thu, Thực chi, Nhập kg, Xuất kg, Cảnh báo trùng.

App mới **giữ đúng tinh thần của Sổ**:
- Không xóa dòng gốc.
- Sửa sai bằng dòng điều chỉnh.
- Có khóa chống trùng.
- Có người xác nhận.

---

## 1. Phương án công nghệ

### 1.1 So sánh

| Tiêu chí | A. Nâng cấp Google Sheet + Apps Script + AI | B. Công cụ no-code (AppSheet) | C. Tự xây app web cài lên điện thoại + Supabase |
|---|---|---|---|
| Dùng trên điện thoại | Kém: đúng vướng mắc đã gặp ở P1 | Tốt, có sẵn giao diện điện thoại | Tốt: màn hình thiết kế riêng cho điện thoại, cài lên màn hình chính như app |
| Chi phí mỗi tháng | Khoảng 0đ, cộng phí AI | 5–10 USD mỗi người dùng (xem mục 1.3). Với 3–6 người: 15–60 USD | 0 USD ở gói miễn phí, cộng phí AI rất nhỏ (xem mục 1.3). Khi cần sao lưu tự động: Supabase Pro từ 25 USD |
| Chủ tự bảo trì được không | Dễ lúc đầu, rối dần khi công thức nhiều lên | Dễ, nhưng bị giới hạn trong khuôn của nền tảng | Cần nhờ AI viết code. Bù lại, code nằm trên GitHub, có lịch sử thay đổi, quay lại bản cũ được |
| Bảo mật dữ liệu khách và nợ | Yếu: ai mở được file là thấy hết. Khó giấu giá vốn | Khá: có lọc dữ liệu theo người dùng | Mạnh: quyền được khóa ngay trong cơ sở dữ liệu |
| Mở rộng khi thêm người, thêm sản phẩm | Đủ dùng ở quy mô hiện tại. Phân quyền theo người thì khó | Tốt, nhưng chi phí tăng theo số người | Tốt: thêm người không tốn thêm phí ở quy mô này |
| Bắt đầu dùng sớm | Ngay | 1–2 tuần | Bước 1 dùng được sau khoảng 1–2 tuần làm cùng AI |
| AI rút dữ liệu từ chat, có duyệt trước khi lưu | Khó làm chắc chắn (lỗi đã gặp ở P1) | Hạn chế | Làm chuẩn được: AI chỉ tạo bản nháp, phần mềm kiểm tra, chủ duyệt rồi mới lưu |

### 1.2 Đề xuất: Phương án C

Ở quy mô thật (dưới 20 khách sỉ, dưới 100 đơn/tháng), Sheet vẫn chịu được khối lượng dữ liệu. Phương án C được chọn **không phải vì dữ liệu nhiều**, mà vì ba lý do sau:
1. Hai vướng mắc của P1 (khó nhập trên điện thoại, AI ghi sai) chỉ hết hẳn khi có màn hình nhập riêng cho điện thoại và có phần mềm kiểm tra trước khi lưu.
2. Phân quyền cho đội 3–6 người (nhân viên chỉ thấy khách mình phụ trách, không thấy giá vốn) cần được khóa ở tầng dữ liệu. Sheet không làm được việc này.
3. Chi phí giữ được dưới 500.000đ/tháng. AppSheet tính tiền theo đầu người nên sẽ tăng dần khi thêm người.

**Trong lúc xây Bước 0–1, chủ vẫn dùng Sổ như hiện nay.** App không làm gián đoạn công việc.

**Các thành phần:**
- **Supabase:** cơ sở dữ liệu, đăng nhập và phân quyền.
- **App web cài lên điện thoại** (dạng PWA, cài từ trình duyệt mà không cần qua kho ứng dụng).
- **API AI:** có trần chi phí mỗi tháng.
- **Nơi chạy app:** chưa chốt (mục 1.4).

### 1.3 Giá và điều khoản (nguồn chính thức, ngày kiểm 03/12/2026)

**Phương pháp kiểm:** Ngày 03/12/2026, máy chủ của phiên làm việc này bị chặn truy cập trực tiếp vào các trang dưới đây. Vì vậy các con số được lấy qua công cụ tìm kiếm **trên tên miền chính thức** của từng hãng. **Trước khi phát sinh bất kỳ chi phí nào, phải mở trực tiếp trang chính thức để kiểm lại, ghi ngày kiểm, và trình chủ duyệt.**

| Hạng mục | Nội dung | Nguồn chính thức | Tình trạng |
|---|---|---|---|
| Vercel Hobby (miễn phí) | Chỉ được dùng cho mục đích cá nhân, phi thương mại. App nội bộ của công ty là dùng thương mại, nên **không dùng gói này** | [vercel.com/legal/terms](https://vercel.com/legal/terms), [vercel.com/docs/plans/hobby](https://vercel.com/docs/plans/hobby) | Đã thấy qua tìm kiếm; cần mở trang kiểm lại |
| Vercel Pro | 20 USD/tháng, đã gồm 1 người được triển khai app. Mỗi người triển khai thêm: 20 USD/tháng. Người chỉ xem: miễn phí. Giá chưa gồm thuế | [vercel.com/docs/plans/pro-plan](https://vercel.com/docs/plans/pro-plan) | Như trên |
| Cloudflare Workers, gói miễn phí | 100.000 lượt truy cập mỗi ngày; mỗi lượt xử lý tối đa 10 mili giây | [developers.cloudflare.com/workers/platform/limits](https://developers.cloudflare.com/workers/platform/limits/), [developers.cloudflare.com/workers/platform/pricing](https://developers.cloudflare.com/workers/platform/pricing/) | Giới hạn đã thấy. **Chưa xác minh được việc có cho dùng thương mại hay không: N/A** |
| Supabase, gói miễn phí | Cơ sở dữ liệu tối đa 500 MB. **Không có sao lưu tự động**, không tải được bản sao lưu. Dự án bị tạm dừng nếu khoảng một tuần không có hoạt động | [supabase.com/pricing](https://supabase.com/pricing), [supabase.com/docs/guides/platform/free-project-pausing](https://supabase.com/docs/guides/platform/free-project-pausing) | Đã thấy qua tìm kiếm |
| Supabase Pro | Từ 25 USD/tháng. Có sao lưu hằng ngày, giữ trong 7 ngày. Không bị tạm dừng | [supabase.com/pricing](https://supabase.com/pricing) | Như trên |
| AppSheet | Starter: 5 USD/người/tháng. Core: 10 USD/người/tháng | [about.appsheet.com/pricing](https://about.appsheet.com/pricing/) | Như trên |
| Claude Haiku 5.5 (API) | Với câu hỏi dưới 100.000 token: 0,10 USD cho mỗi triệu token đầu vào, 0,50 USD cho mỗi triệu token đầu ra | [platform.claude.com/docs/en/about-claude/pricing](https://platform.claude.com/docs/en/about-claude/pricing) | Như trên |
| AI có dùng dữ liệu gửi qua API để huấn luyện không | **N/A**: chưa tìm được điều khoản chính thức | Điều khoản thương mại của nhà cung cấp AI | Phải xác minh trước Bước 4 |

**Ước tính phí AI**, tính từ giá Haiku 5.5 ở trên (token là đơn vị đo lượng chữ AI đọc và viết; một đoạn chat ngắn khoảng vài nghìn token):
- Giả định 1.000 lượt rút dữ liệu mỗi tháng, mỗi lượt khoảng 2.000 token đầu vào và 500 token đầu ra.
- Tổng: khoảng 2 triệu token đầu vào × 0,10 USD + 0,5 triệu token đầu ra × 0,50 USD ≈ **0,45 USD/tháng**.

**21/12/2026 (chủ báo):** chủ đã tự kiểm điều khoản gói miễn phí của **Cloudflare** và **Supabase** ngày 21/12/2026; đã cài app lên màn hình chính của điện thoại và đã thử trên mạng 4G. Hai dòng Cloudflare và Supabase gói miễn phí ở bảng trên coi như đã được chủ kiểm ngày 21/12/2026.

Nhà cung cấp AI được chọn ở Bước 4, sau khi thử 20 đoạn chat mẫu. **Trần chi phí: 100.000đ/tháng** (chủ đã chốt).

### 1.4 Chỗ chạy app: đã chốt cách 2 trên Cloudflare Workers (04/12/2026), chờ chủ kiểm điều khoản trước khi có dữ liệu thật

**Cách làm đã thống nhất:**
- Chủ tự mở trang chính thức của từng nhà cung cấp để kiểm giá và điều khoản, rồi ghi ngày kiểm vào bảng ở mục 1.3.
- Chỗ chạy app phải được chốt **trước khi đưa app lên mạng** ở Bước 0. Trước thời điểm đó, giao diện với dữ liệu giả có thể xem trên bản chạy thử, chưa cần chỗ chạy chính thức.
- Chưa dùng Vercel Pro, chưa phát sinh chi phí nào.

Phần dưới đây là các điểm mình đã tìm hiểu về **Cloudflare gói miễn phí** (lựa chọn đang được cân nhắc), để chủ tiện kiểm tra.

**Điều kiện 1 — Điều khoản có cho dùng thương mại không:**
- Văn bản áp dụng cho gói miễn phí là *Self-Serve Subscription Agreement* của Cloudflare. Trang [cloudflare.com/website-terms](https://www.cloudflare.com/website-terms/) ghi rõ điều khoản website không áp dụng cho dịch vụ thuộc thỏa thuận này.
- Theo các bài trên diễn đàn cộng đồng Cloudflare ([1](https://community.cloudflare.com/t/is-commercial-use-allowed-on-the-free-plan-for-pages-functions-kv/971058), [2](https://community.cloudflare.com/t/free-plan-terms-in-2026-static-brochure-site-for-a-small-business-on-pages/973141)), mục 2.2.1 của thỏa thuận này không cấm dùng gói miễn phí cho mục đích thương mại. Ngoại lệ là không được thu thập dữ liệu thẻ thanh toán. App của HH86 không thu thẻ.
- **Tình trạng: chưa đạt.** Đây là ý kiến cộng đồng, chưa phải văn bản chính thức. Ở Bước 0 phải đọc trực tiếp mục 2.2.1 của thỏa thuận, ghi ngày kiểm, rồi mới chốt.

**Điều kiện 2 — Next.js có chạy được không:**
- Cloudflare hiện khuyên chạy Next.js trên **Workers** bằng bộ chuyển đổi OpenNext, thay cho cách cũ trên Pages (`next-on-pages`). Cách cũ chỉ còn được duy trì, không phát triển thêm. Bộ chuyển đổi OpenNext **đang ở bản beta**. Nguồn: [blog.cloudflare.com](https://blog.cloudflare.com/deploying-nextjs-apps-to-cloudflare-workers-with-the-opennext-adapter), [opennext.js.org/cloudflare](https://opennext.js.org/cloudflare/get-started).
- **Rủi ro:** gói miễn phí giới hạn mỗi lượt xử lý dùng tối đa 10 mili giây thời gian máy (mục 1.3). Next.js dựng trang phía máy chủ có thể vượt giới hạn này.
- **Ở Bước 0 thử cả hai cách** (chủ đã chốt, xem mục 1.5). Không còn coi trang tĩnh chỉ là phương án dự phòng.

### 1.5 Phép thử hai cách chạy app ở Bước 0

Hai cách được thử trên **cùng 2 màn hình mẫu** (danh sách khách, nhập đơn), **cùng dữ liệu giả** và **cùng Supabase**. Chưa dùng dữ liệu thật.

| | Cách 1: Next.js trên Cloudflare | Cách 2: App trang tĩnh + Supabase |
|---|---|---|
| Hoạt động thế nào | Có một máy chủ trên Cloudflare (Workers, qua công cụ chuyển đổi OpenNext) dựng trang rồi gửi về điện thoại | Cloudflare chỉ gửi các file giao diện có sẵn. Điện thoại đọc và ghi dữ liệu thẳng với Supabase. Phần gọi AI chạy trên máy chủ của Supabase (Edge Functions) |
| Bảo mật | Quyền được khóa trong Supabase | Quyền được khóa trong Supabase, giống cách 1 |

**Đã trình bảng so sánh và chủ chốt cách 2 (04/12/2026), xem nhật ký ở cuối file.** Ô nào chưa đo được thì ghi N/A.

**Chủ đã đồng ý (04/12/2026):** ở Bước 0 thử Cloudflare **chỉ bằng dữ liệu giả**. Chủ tự kiểm giá và điều khoản chính thức trước khi đưa dữ liệu thật lên. Chưa kiểm xong thì không đưa dữ liệu thật lên Cloudflare.

| Tiêu chí | Cách đo | Cách 1 | Cách 2 |
|---|---|---|---|
| Chạy ổn trên gói miễn phí | Mở 50 lần mỗi màn hình mẫu, đếm số lần lỗi | Ở máy: 0/50 mỗi màn hình; trên mạng: N/A | Trên mạng: 0/50 mỗi màn hình |
| Tốc độ trên điện thoại | Thời gian mở trang trên 4G, có ghi điều kiện đo | N/A | N/A (chủ tự thử) |
| Số phần cần bảo trì | Đếm số dịch vụ, công cụ chuyển đổi và nơi phải cài đặt riêng | (đếm) | (đếm) |
| Phần còn ở bản thử (beta) | Liệt kê, kèm nguồn chính thức | (liệt kê) | (liệt kê) |
| Các bước để đưa một bản sửa lên mạng | Đếm số bước, ghi thời gian từ lúc sửa đến lúc thấy trên điện thoại | (đo) | (đo) |
| Rủi ro lộ khóa bí mật | Kiểm xem có khóa nào nằm trong file gửi về điện thoại không (phải là 0) | (kiểm) | (kiểm) |
| Chi phí ở quy mô hiện tại | Theo giá chủ tự kiểm ở mục 1.4 | (theo giá) | (theo giá) |
| Đổi chỗ chạy khác về sau có dễ không | Mô tả ngắn | (mô tả) | (mô tả) |

**Nguyên tắc chọn (chủ đã đặt): ưu tiên cách đơn giản hơn, ít phần cần bảo trì hơn.**
- Nếu cả hai cách đều đạt về độ ổn định, tốc độ và bảo mật, chọn cách có **ít phần cần bảo trì hơn**. Cách mạnh hơn không được chọn chỉ vì mạnh hơn.
- Cách nào có lỗi khi mở thử, hoặc có khóa bí mật lọt về điện thoại, thì bị loại.
- Chủ duyệt bảng so sánh rồi mới chốt. Cách không được chọn sẽ bị xóa khỏi code, không giữ song song.

- Kết quả được trình chủ cùng với giá và điều khoản chủ tự kiểm. Sau đó chủ chốt chỗ chạy app và cách chạy app.

### 1.6 Quy tắc với khóa bí mật (key)

- Chủ **không dán** khóa bí mật (key) nào vào chat với AI, tin nhắn hay tài liệu.
- Chủ tự dán khóa trực tiếp vào phần cài đặt của Supabase / Cloudflare, theo hướng dẫn từng bước. AI chỉ hướng dẫn, không cần nhìn thấy khóa.
- Code trên GitHub không chứa khóa. Có bước tự kiểm tra trước mỗi lần lưu code: nếu phát hiện khóa thì chặn lại.
- Khóa có quyền cao nhất của Supabase (`service_role`) không bao giờ được đưa vào phần app chạy trên điện thoại.

**Mỗi loại khóa nằm ở đâu (cập nhật 04/12/2026, phiên làm việc chạy trên claude.ai/code, tức trên đám mây):**

| Loại | Nằm ở đâu | AI có cần không |
|---|---|---|
| Mật khẩu tài khoản Supabase, Cloudflare, mã dự phòng của xác thực hai bước | Trình quản lý mật khẩu của chủ, hoặc giấy cất kỹ | Không |
| Mật khẩu cơ sở dữ liệu Supabase (đặt khi tạo dự án) | Trình quản lý mật khẩu của chủ | Không |
| Khóa công khai của Supabase (*publishable key* / *anon key*) | Phần cài đặt biến môi trường trên Cloudflare. Không viết thẳng vào code. Khóa này được thiết kế để nằm trong app; an toàn nhờ quyền khóa trong cơ sở dữ liệu (RLS) | Chỉ cần tên biến |
| Khóa bí mật của Supabase (*secret key* / `service_role`) | Chỉ ở trong Supabase (phần bí mật của Edge Functions). Không đưa vào app, không đưa cho AI | Không |
| Token cá nhân Supabase (để AI tạo bảng, phân quyền ở Bước 0) | **Network secret** của môi trường đám mây riêng cho dự án này. Chủ dán vào form bảo mật; AI không nhìn thấy giá trị | Có, đặt hạn dùng, thu hồi khi xong Bước 0 |
| Token API Cloudflare (để AI đưa bản chạy thử lên) | Như trên, quyền hẹp nhất có thể (chỉ Workers/Pages của một tài khoản), có hạn dùng | Có |
| Khóa bí mật Supabase dành cho sao lưu tự động (`sb_secret_…`, tên `sao_luu_apps_script`) | **Thuộc tính tập lệnh (Script properties)** của Google Apps Script trong tài khoản Google của chủ (cập nhật 04/12/2026). Chỉ dùng để gọi hàm sao lưu. Tài khoản Google phải bật xác thực hai bước | Không |

- Không lưu khóa trong `.env.local` trên máy ảo đám mây: máy này là tạm thời, và AI đọc được mọi file trên đó. `.env.local` chỉ dùng khi chạy app trên máy tính của chủ.
- Môi trường đám mây "Default" hiện dùng chung cho mọi dự án của chủ. Trước khi lưu token, AI đề xuất tạo **môi trường riêng cho dự án HH86** để token không lọt sang dự án khác. Chủ duyệt trên màn hình xác nhận.

**Quy tắc:** Không đăng ký gói trả phí, không nhập thẻ thanh toán, không bật tính năng tính tiền khi chưa có chủ duyệt bằng văn bản (tin nhắn trong phiên làm việc là đủ).

---

## 2. Ai được làm gì (phân quyền)

Vai trò là **một danh sách**, sau này thêm vai trò mới không cần làm lại app.

| Quyền | Chủ (owner) | Kế toán | Nhân viên bán hàng | Marketing |
|---|---|---|---|---|
| Xem khách | Tất cả | Tất cả; **sửa được thông tin xuất hóa đơn** (04/12/2026) | Chỉ khách mình phụ trách | Chỉ khách tiềm năng, không có công nợ |
| Xem / ghi đơn hàng | Tất cả | Xem tất cả | Khách mình phụ trách. Sửa khi đơn còn Nháp/Đã chốt; hủy đơn Đã chốt phải chờ chủ duyệt (04/12/2026) | — |
| Ghi điều chỉnh đơn (giao thiếu, nhầm, trả hàng) | Ghi và duyệt | Ghi và duyệt | Ghi, chờ duyệt | — |
| Xem công nợ | Tất cả, kèm tổng toàn công ty | Tất cả, kèm tổng; **sửa được hạn trả, ngày khách hẹn trả** (04/12/2026) | Nợ của khách mình phụ trách, không có tổng | — |
| Ghi tiền thu | Ghi và xác nhận | Ghi và xác nhận | Ghi, **chờ xác nhận** | — |
| Giá vốn, lợi nhuận | Có | Có | Không | Không |
| Sửa sản phẩm, bảng giá, tỉ lệ khoản thu thêm mặc định | Có | Không | Không | Không |
| Sửa tỉ lệ khoản thu thêm trên một đơn | Có | Có | Được sửa, nhưng phải chờ chủ duyệt | — |
| Xem bộ đếm doanh thu năm, xuất sổ doanh thu (S1a-HKD) | Có | Có | Không | Không |
| Thêm người, đổi quyền | **Chỉ chủ** | Không | Không | Không |
| Xem và tải file sao lưu | **Chỉ chủ** | Không | Không | Không |
| Dùng AI | Có | Có | Trong phạm vi quyền của mình | Trong phạm vi quyền của mình |

**Nguyên tắc chung:**
- Mọi thay đổi đều được ghi nhật ký: ai sửa, lúc nào, giá trị trước và sau.
- Không xóa giao dịch đã ghi; sai thì sửa bằng dòng điều chỉnh.
- AI chỉ đọc được dữ liệu trong quyền của người đang hỏi.

**Tài khoản:**
- **Không có trang đăng ký công khai.** Chức năng tự đăng ký bị tắt ngay trong Supabase, không chỉ ẩn trên giao diện.
- Chỉ chủ mới thêm được tài khoản, bằng cách mời qua email và gán vai trò.
- Khóa một tài khoản không làm mất dữ liệu người đó đã ghi.

**Công cụ AI tách làm hai nhóm:**
- **Nhóm đọc:** tra cứu khách, đơn, công nợ, lời hứa. AI dùng **đúng phiên đăng nhập của người đang dùng**, nên chỉ thấy dữ liệu người đó được phép xem. AI không bao giờ dùng khóa quản trị.
- **Nhóm ghi:** tạo đơn, ghi tiền thu, ghi lời hứa, hẹn ngày… AI **không tự ghi**. AI chỉ tạo một **thẻ xác nhận**, hiện đúng những gì sắp được lưu, với ba nút **Duyệt / Sửa / Bỏ**. Chỉ khi người dùng bấm Duyệt, dữ liệu mới được lưu, và lưu theo quyền của chính người đó.

---

## 3. Dữ liệu cần lưu

Viết bằng lời. Mỗi "bảng" giống một tab trong Sheet.

- **Người dùng, Vai trò.**
- **Nhóm khách:** gồm chu kỳ mua mặc định (được để trống) và số ngày trả nợ mặc định.
- **Khách hàng:**
  - Mã khách (giữ nguyên mã cũ trong Sổ), tên, nhóm, người phụ trách, khu vực, điểm giao, liên hệ. (Bỏ hạng ưu tiên, chủ quyết 04/12/2026.)
  - Chu kỳ chủ nhập tay, số ngày trả nợ riêng.
  - Thông tin xuất hóa đơn: có cần hóa đơn không, tên đơn vị, mã số thuế.
  - **Tỉ lệ khoản thu thêm riêng** của khách. Để trống thì dùng mức mặc định trong cài đặt.
  - Trạng thái, nguồn của thông tin.
- **Sản phẩm:**
  - Là một danh sách: thêm, sửa, ẩn sản phẩm mà không phải đổi cấu trúc dữ liệu.
  - **Mã sản phẩm (SKU) và đơn vị tính được giữ cố định** (xem mục 3.3).
  - Mỗi sản phẩm có: mã SKU, tên, dòng chất lượng, đơn vị, quy cách (số miếng/kg), trạng thái đang bán hoặc ẩn.
  - Giá vốn để ở một bảng riêng mà nhân viên không có quyền xem.
- **Bảng giá:**
  - Giá theo nhóm khách và theo SKU, có ngày hiệu lực.
  - Giá trong bảng giá là **tiền hàng**, chưa gồm khoản thu thêm.
- **Lời hứa với khách:** loại (giá, ngày giao, số lượng, điểm giao, bên chịu cước, khác), nội dung, hạn, trạng thái, nguồn.
- **Đơn hàng, Dòng đơn:**
  - Mỗi dòng đơn có: SKU, **đơn vị tính** (kg hoặc miếng), số lượng đặt, **số lượng đã giao**, **trạng thái giao** (chưa giao / đã giao / giao một phần), đơn giá, tiền hàng.
  - Mỗi đơn tách riêng hai phần **"Tiền hàng"** và **"Khoản thu thêm"** (xem mục 3.1).
  - Giá và tỉ lệ thu thêm được **chép cố định vào đơn** lúc chốt đơn. Sau này đổi bảng giá hay đổi tỉ lệ cũng không làm thay đổi đơn cũ.
- **Điều chỉnh đơn** (mới thêm):
  - Loại điều chỉnh:
    - **Giao thiếu:** giảm số lượng đã giao.
    - **Giao nhầm:** trừ sản phẩm sai, cộng sản phẩm đúng.
    - **Trả hàng:** giảm số lượng và giảm tiền.
    - Đổi giá sau khi đã giao (nếu có).
  - Gắn với dòng đơn gốc. Ghi rõ lý do, bằng chứng (ảnh, tin nhắn, phiếu giao), người ghi, người duyệt.
  - Khi được duyệt, app tự tạo **dòng điều chỉnh công nợ** (có thể là số âm) kèm phần điều chỉnh khoản thu thêm, tính theo tỉ lệ của đơn gốc. Không sửa đè lên đơn gốc.
- **Khoản phải thu (công nợ):**
  - Tự sinh ra khi đơn đã giao.
  - **Gồm cả tiền hàng và khoản thu thêm.** Mỗi khoản nợ lưu tách hai phần này.
  - Hạn trả tự tính theo số ngày trả nợ của khách; sửa tay được.
  - Có mức đối chiếu: "đã đối chiếu" hoặc "cần kiểm tra".
  - Có ngày khách hẹn trả.
- **Tiền thu và phân bổ:**
  - Mặc định trừ vào **khoản nợ cũ nhất trước**; chọn tay được khoản cụ thể.
  - Tiền cọc là tiền thu chưa gắn vào khoản nợ nào.
  - Mỗi khoản thu có trạng thái: chờ xác nhận hoặc đã xác nhận.
- **Lần nhắc nợ / lần liên hệ, Bước tiếp theo, Ghi chú.**
- **Bản nháp do AI tạo:** gồm đoạn văn gốc, kết quả AI rút ra, mức độ chắc chắn của từng ô, cảnh báo trùng, người duyệt.
- **Đợt nhập dữ liệu:** ghi rõ lấy từ file nào, tab nào, dòng nào, lúc nào.
- **Số dư đầu kỳ:** chỉ dùng nếu chọn cách chuyển dữ liệu (b) ở mục 5.
- **Nhật ký thay đổi.**
- **Nhật ký sao lưu và thử khôi phục.**
- **Bộ đếm doanh thu lũy kế theo năm** (xem mục 3.2).

### 3.1 Khoản thu thêm (thay cho phần VAT ở bản trước; cập nhật 03/12/2026)

- **Mức 4,5%** đã có sẵn từ thỏa thuận với khách. Nguồn: chủ cung cấp ngày 03/12/2026.
- **Tên gọi trên app** là "Khoản thu thêm", một nhãn trung tính. **Tên gọi chính thức và cách kê khai thuế** chờ cơ quan thuế xác nhận. Chưa xác nhận thì app không gọi khoản này bằng tên thuế nào.
- **Tỉ lệ lấy theo thứ tự ưu tiên:** tỉ lệ sửa trên đơn → tỉ lệ riêng của khách → mức mặc định trong cài đặt (4,5%). Mọi lần sửa tỉ lệ đều được ghi nhật ký.
- **Cách tính:**
  - Khoản thu thêm = tiền hàng × tỉ lệ, làm tròn đến 1 đồng. Tiền lưu bằng số nguyên đồng.
  - Tổng phải thu = tiền hàng + khoản thu thêm.
  - Ví dụ giả: tiền hàng 1.000.000đ → khoản thu thêm 45.000đ → tổng phải thu 1.045.000đ.
- **Điều chỉnh đơn** (giao thiếu, giao nhầm, trả hàng): khoản thu thêm được điều chỉnh theo đúng tỉ lệ của đơn gốc.
- **Khi khách trả một phần (đề xuất, chờ chủ duyệt):**
  - Tiền thu được chia vào hai phần theo đúng tỉ lệ giữa tiền hàng và khoản thu thêm của khoản nợ được trả.
  - Phần lẻ do làm tròn tính vào tiền hàng.
- **Báo cáo dòng tiền** tách hai phần ở mọi chỉ số (dự kiến thu, đã thu, nợ mới): **tiền hàng** và **khoản thu thêm**.

### 3.2 Bộ đếm doanh thu năm và sổ doanh thu (cập nhật 03/12/2026)

- **Mốc doanh thu: 1.000.000.000đ/năm.**
  - Nguồn: theo Nghị định 141/2026, do chủ cung cấp ngày 03/12/2026. **Mình chưa đối chiếu văn bản gốc.**
  - Mốc này sửa được trong Cài đặt (chỉ chủ).
- **Cảnh báo khi đạt 80% mốc**, tức 800.000.000đ với mốc hiện tại. Tỉ lệ 80% cũng chỉnh được.
  - Khi đó, màn hình Hôm nay hiện việc cần làm: **"Chuẩn bị hóa đơn điện tử trước khi vượt mốc"**.
  - Thông báo hằng ngày chỉ có từ Bước 7. Trước đó, việc này chỉ hiện trên màn Hôm nay.
- **Doanh thu được tính thế nào (đề xuất, chờ kế toán xác nhận):**
  - Lấy tiền hàng của các đơn **đã giao** trong năm dương lịch, trừ các điều chỉnh đã duyệt.
  - Ghi nhận theo ngày giao.
- **Khoản thu thêm có tính vào doanh thu không: N/A, chờ xác nhận.**
  - Trong lúc chờ, bộ đếm hiện **cả hai con số**: "chỉ tiền hàng" và "gồm cả khoản thu thêm".
  - Cảnh báo bật ngay khi **một trong hai** con số chạm 80%, để không bị trễ.
- **Xuất sổ doanh thu theo mẫu S1a-HKD:**
  - Chỉ chủ và kế toán được xuất.
  - Các cột phải lấy đúng theo **mẫu chính thức**. Chủ hoặc kế toán cung cấp mẫu gốc trước khi làm phần này; chưa có mẫu thì phần này chờ, các cột ghi N/A.
  - File xuất chỉ lưu ở nơi chủ kiểm soát.

### 3.3 Sẵn sàng cho tồn kho (cập nhật 04/12/2026)

**Bản đầu chưa làm tồn kho** (nhập, xuất, tồn). Khi làm, chỉ làm **kho thành phẩm**; kho nguyên liệu là app riêng (chủ chốt 04/12/2026). Phần này để **giai đoạn sau** (mục 7). Bản đầu được thiết kế sao cho sau này gắn kho vào **không phải làm lại**. Cụ thể:

- **Dòng đơn có đủ thông tin để sau này tính phần xuất kho:** mã sản phẩm, đơn vị tính, số lượng đặt, số lượng đã giao, trạng thái giao.
- **Mã sản phẩm ổn định:**
  - Đã dùng thì không đổi, không xóa, không dùng lại cho sản phẩm khác.
  - Ngừng bán thì **ẩn**.
  - Đổi tên sản phẩm thì vẫn giữ nguyên mã.
- **Đơn vị tính ổn định:**
  - Mỗi sản phẩm có một đơn vị gốc (kg hoặc miếng). Đã có đơn dùng sản phẩm đó thì không đổi đơn vị gốc nữa.
  - Muốn bán theo đơn vị khác thì khai **hệ số quy đổi**, ví dụ 18 miếng = 1 kg, lấy từ quy cách sản phẩm. Không sửa đơn vị gốc.
- **Mọi thay đổi tồn kho sau này là một dòng biến động**, không sửa, không xóa:
  - Mỗi dòng ghi: ngày, mã sản phẩm, số lượng tăng hoặc giảm, lý do (nhập, xuất theo đơn, trả hàng, xuất khác: hỏng / biếu tặng / hàng mẫu, kiểm kê), chứng từ gốc, người ghi.
  - Số tồn = cộng dồn các dòng biến động. Số tồn không được lưu thành một con số để sửa tay.
  - Đúng nguyên tắc "không xóa, sửa bằng dòng điều chỉnh" của toàn app.
- **Các điều chỉnh đơn ở bản đầu** (giao thiếu, giao nhầm, trả hàng) đã được ghi thành dòng điều chỉnh, có mã sản phẩm và số lượng. Khi có kho, các dòng này sẽ sinh dòng biến động kho tương ứng mà không cần nhập lại.
- **Dữ liệu cũ:** tab Giao dịch của Sổ có loại "NHẬP" và hai cột "Nhập kg", "Xuất kg". Khi nhập dữ liệu ở Bước 1, các dòng này được giữ nguyên trong đợt nhập, kèm nguồn, nhưng **không tính vào công nợ**. Giai đoạn kho sẽ dùng lại.
- **Chưa thêm màn hình nào** cho tồn kho ở bản đầu.

**Đối chiếu 4 điều kiện của chủ với bảng đang có trên app thật (05/12/2026).** Kết luận: **cả 4 điều làm được sau này mà không sửa bảng đơn** (`orders`, `order_lines`, `order_adjustments`). Phần 1 (Hôm nay, Đã nhắc, Hẹn ngày, Ghi phản hồi) chỉ thêm bảng "lần liên hệ" và vài cột ở bảng khách, không đụng bảng đơn và bảng sản phẩm. Không cần chừa thêm gì ở phần 1.
1. **Đơn có từng dòng sản phẩm, sản phẩm là bảng riêng: ĐÃ CÓ.** Bảng `order_lines` mỗi dòng có mã sản phẩm (nối tới bảng `products`), đơn vị, số lượng đặt, số lượng đã giao, trạng thái giao. Đơn vị của dòng luôn lấy theo đơn vị gốc của sản phẩm, nên kho và đơn cùng một đơn vị. Số lượng lưu đến 3 chữ số lẻ (đến gam).
2. **Đơn sang "đã giao" thì kho tự trừ: LÀM ĐƯỢC.** Lúc đơn chuyển sang Đã giao đã có một chỗ duy nhất trong cơ sở dữ liệu tự ghi số đã giao, giờ giao, người giao và tạo khoản nợ. Khi làm kho chỉ gắn thêm việc "ghi dòng xuất kho" vào đúng chỗ đó, không sửa bảng đơn.
   - Lưu ý khi làm: tính theo **thay đổi của số lượng đã giao**, để giao thiếu hay giao bổ sung cũng trừ đúng.
   - Đơn đã giao thì đã bị khóa (không sửa, không hủy). Giao thiếu, giao nhầm, trả hàng đi qua bảng điều chỉnh có mã sản phẩm và số lượng, nên kho cũng tự cộng/trừ theo khi điều chỉnh được duyệt.
   - **Chủ đã quyết (05/12/2026):**
     - **Hàng khách trả lại mặc định nhập lại kho để bán tiếp.** Quy định nhận trả/đổi **trong 1 tháng** kể từ ngày giao. Quá 1 tháng thì app cảnh báo và chỉ chủ duyệt mới ghi được. Hàng trả về bị hỏng thì người ghi chọn lý do "hỏng", không nhập lại kho.
     - **Kho không đủ vẫn cho giao, số tồn được phép âm**, hiện màu đỏ kèm cảnh báo, để chủ đếm lại hàng cho chuẩn. Sửa bằng dòng điều chỉnh "chênh lệch khi kiểm đếm", không sửa số cũ.
3. **Nhập kho có ngày sản xuất / hạn dùng, hao hụt ghi bằng dòng điều chỉnh: LÀM ĐƯỢC bằng bảng mới.** Thêm bảng lô nhập (sản phẩm, số lượng, ngày sản xuất, hạn dùng, người nhập) và bảng dòng biến động kho như đã ghi ở trên. Hỏng, biếu, hàng mẫu, chênh lệch kiểm đếm là dòng điều chỉnh có lý do; không sửa, không xóa số cũ. Cơ sở dữ liệu đã có sẵn cơ chế chặn xóa và ghi nhật ký cho mọi bảng, bảng kho dùng lại được. Muốn biết lô nào đã xuất cho đơn nào thì ghi ở bảng kho (trừ lô cũ trước), không cần thêm cột vào dòng đơn.
4. **Chỉ theo dõi 5–10 sản phẩm chính trước: LÀM ĐƯỢC.** Thêm một dấu "có theo dõi kho" cho sản phẩm: một cột mới ở **bảng sản phẩm**, không phải bảng đơn. Thêm cột mới không làm hỏng dữ liệu cũ. Sản phẩm không theo dõi thì giao đơn bình thường, không sinh dòng kho.
- **Giữ từ giờ đến lúc làm kho:** đơn chỉ chuyển sang Đã giao qua đúng một đường như hiện nay. Mọi thay đổi số lượng sau khi giao đều đi qua bảng điều chỉnh. Mã sản phẩm và đơn vị gốc giữ ổn định như các ý ở trên.

### Cách hiển thị số liệu

- Bấm vào con số nào cũng thấy danh sách giao dịch tạo nên nó.
- Thiếu dữ liệu thì hiện **N/A**, không tự đoán.
- Tách riêng **tiền dự kiến thu** và **tiền đã thu**. Tiền đã thu chỉ tính các khoản đã xác nhận.
- Báo cáo tách **tiền hàng** và **khoản thu thêm** (mục 3.1).

### Cách tính ngày tái mua

- **Ngày dự kiến mua lại** = ngày mua gần nhất + chu kỳ.
- **Chu kỳ lấy theo thứ tự ưu tiên:** số chủ sửa tay → trung vị (nếu khách có từ 3 đơn trở lên) → số chủ nhập → mặc định của nhóm khách → N/A.
- **Lâu chưa mua:** khi thời gian kể từ lần mua gần nhất vượt quá 1,5 lần chu kỳ. Hệ số 1,5 chỉnh được.

---

## 4. Các màn hình (thiết kế cho điện thoại, dùng một tay)

1. **Hôm nay** — danh sách việc trong ngày:
   - Nợ cần nhắc: quá hạn, đến hạn, hoặc đến ngày khách hẹn trả.
   - Khách đến kỳ tái mua; khách lâu chưa mua.
   - Đơn cần giao.
   - Lời hứa sắp đến hạn.
   - Khách chưa có bước tiếp theo.

   Mỗi việc có các nút: Gọi, Zalo, Đã nhắc, Hẹn ngày, Ghi thu.
   - **Khi đông khách (chốt 05/12/2026):**
     - Chỉ hiện các việc gấp nhất. Mặc định 10 việc, chỉnh được trong Cài đặt. Phần còn lại nằm sau nút "Xem thêm".
     - Thứ tự: hẹn trả hôm nay → nợ quá hạn (nợ nhiều, quá hạn lâu trước) → đến hạn → đơn cần giao → đến kỳ mua lại → lâu chưa mua.
     - Mỗi khách một dòng gọn, luôn có sẵn nút Gọi và Đã nhắc. Bấm mở dòng mới hiện Zalo, Hẹn ngày, Ghi thu, Tạo đơn.
     - Khách vừa nhắc tạm ẩn 2 ngày (chỉnh được trong Cài đặt). Có dòng "Đang ẩn N khách đã nhắc" để mở xem, khỏi sót.
     - Việc đã làm trong ngày chuyển xuống cuối.
   - **Hai con số đầu màn Hôm nay (chốt 05/12/2026)**, bấm vào số thì xem danh sách tạo nên nó:
     - "Cần thu hôm nay" (**đổi 24/12/2026, chủ duyệt**) = khoản đã quá hạn của mọi khách + **khoản đến hạn đúng hôm nay** + toàn bộ nợ của khách hẹn trả đúng hôm nay. Trước 24/12/2026 không tính khoản đến hạn đúng hôm nay. Khoản đến hạn hôm nay ghi chữ riêng, không gọi là quá hạn; khoản đến hạn ngày mai không tính; khách hẹn trả ngày sau thì chỉ tính phần đã quá hạn. Mỗi khách chỉ tính một lần. Khoản chờ xác nhận và khoản cần kiểm tra không tính. Khách đã hẹn trả vào ngày sau nhưng có nợ quá hạn vẫn được tính, và danh sách có ghi ngày hẹn.
     - "Khách cần gọi hôm nay" = số khách trong các nhóm nợ cần nhắc, đến kỳ mua lại, lâu chưa mua. Tính cả khách đã nhắc hôm nay, không tính khách đang ẩn, không tính đơn cần giao. Mỗi khách chỉ tính một lần.
     - "Tổng công nợ" (thêm 05/12/2026) = tổng nợ của mọi khách đang nợ (không tính khoản chờ xác nhận và khoản cần kiểm tra), kèm số tiền đến hạn trong 7 ngày tới. Bấm vào thì thấy từng khách với ngày dự kiến trả, xếp ngày sớm nhất trước. Ngày dự kiến trả là ngày khách hẹn nếu có, nếu không là hạn trả của đơn nợ cũ nhất. Mỗi dòng ghi đã quá bao nhiêu ngày hoặc còn bao nhiêu ngày.
2. **Danh sách khách**: tìm kiếm và lọc.
3. **Hồ sơ khách**: thông tin chính, lịch sử đơn theo từng sản phẩm, công nợ, các lần thu tiền và điều chỉnh, lời hứa còn mở, bước tiếp theo.
4. **Ghi nhanh**:
   - Ghi đơn: app tự điền giá đã hứa hoặc giá theo nhóm, tự tính khoản thu thêm và hiện tách hai phần trước khi lưu.
   - Ghi thu: khoảng 3 lần chạm.
   - **Ghi điều chỉnh** (giao thiếu, nhầm, trả hàng): mở từ ngay trong đơn.
5. **Dán chat / ghi chú (AI)**: dán đoạn chat → AI soạn bản nháp → app kiểm tra trùng → hiện thẻ kết quả, mỗi mục có ba nút **Duyệt / Sửa / Bỏ**. Ô nào AI không chắc thì để trống và tô màu, để người dùng tự điền.
6. **Công nợ**: xếp theo số ngày đã nợ; tách riêng khoản chờ xác nhận và khoản cần kiểm tra.
7. **Báo cáo dòng tiền** theo ngày và theo tuần, tách tiền hàng và khoản thu thêm. Có thêm bộ đếm doanh thu năm (chỉ chủ và kế toán xem).
8. **Tính lượng cỗ/tiệc**: chi tiết ở mục dưới.
9. **Trợ lý AI**: hỏi đáp trong phạm vi quyền của người đăng nhập, mỗi câu trả lời đều kèm nguồn. Nếu cần ghi dữ liệu, trợ lý chỉ tạo thẻ xác nhận (Duyệt / Sửa / Bỏ), không tự ghi.
10. **Cài đặt** (chỉ chủ vào được): sản phẩm, bảng giá, tỉ lệ khoản thu thêm mặc định, mốc doanh thu năm và mức cảnh báo, nhóm khách, người dùng, trần chi phí AI, sao lưu.
11. **Đối chiếu**: chi tiết ở mục 5.

### Công cụ tính lượng cỗ/tiệc

**Thông tin cần nhập:**
- Số khách thực tế.
- Số người mỗi mâm. Chỉ dùng để hiển thị số mâm, **không làm tròn mâm lên**.
- Số miếng mỗi người.
- Số miếng mỗi kg (quy cách sản phẩm).
- Dự phòng, chọn một trong hai: **theo kg** hoặc **theo %**.
- Cách làm tròn kg, chọn một trong bốn: không làm tròn / làm tròn lên mỗi 0,5 kg / làm tròn lên mỗi 1 kg / làm tròn gần nhất mỗi 0,5 kg.

**Cách tính:**
1. Số miếng = số khách × số miếng mỗi người.
2. Số kg = số miếng ÷ số miếng mỗi kg.
3. Cộng dự phòng:
   - Nếu dự phòng theo kg: số miếng dự phòng = số kg dự phòng × số miếng mỗi kg.
   - Nếu dự phòng theo %: số kg dự phòng = số kg × %.
4. Tổng kg = số kg + dự phòng. Sau đó làm tròn theo cách đã chọn.
5. Số mâm = số khách ÷ số người mỗi mâm. Ví dụ: 83 mâm và 2 người lẻ.

**Phép thử bắt buộc (phải ra đúng):**
- Nhập: 500 khách, mâm 6 người, 1 miếng/người, 18 miếng/kg.
- Kết quả trước dự phòng: **500 miếng**, khoảng **27,8 kg**; 83 mâm và 2 người lẻ.
- Thêm 1 kg dự phòng: **518 miếng**, khoảng **28,8 kg**.
- Làm tròn lên mỗi 1 kg: **chốt 29 kg**.

Kết quả có nút **"Tạo đơn nháp"** để chuyển thẳng thành đơn hàng.

---

## 5. Chuyển dữ liệu: nhập cả lịch sử đơn và thu tiền từ đầu sổ, máy chủ tự tính, rồi đối chiếu

**Quyết định mới (22/12/2026, chủ DUYỆT), thay cách (b) "chuyển hẳn tại ngày chốt" đã chọn 03/12/2026.** Nội dung cũ (cách (a), cách (b)) xem lịch sử git của file này trước ngày 22/12/2026.

**Đổi gì:**
- **Trước:** chỉ nhập công nợ đầu kỳ tại ngày chốt; lịch sử mua chỉ để tính chu kỳ tái mua, không tính nợ.
- **Nay:** nhập **toàn bộ đơn và thu tiền từ đầu sổ (21–24/11/2026)** với ngày gốc. Máy chủ tự tính tiền hàng, giá vốn, lãi gộp, phải thu. Rồi đối chiếu với số PTKD chốt ngày 18/12/2026.
- **Nợ có từ trước khi có sổ** vẫn nhập là **nợ đầu kỳ**, mỗi khoản có nguồn bằng chứng như cũ.
- Số PTKD chốt là số thật: **không ghi vào repo**, chỉ nằm trong tệp đối chiếu ngoài repo.

**Nguồn dữ liệu** (tab mới do Dot điền, xuất CSV, **không bao giờ đưa vào repo**): `App_NhomKhach`, `App_KhachHang`, `App_SanPham`, `App_NoDauKy`, `App_DonHang`, `App_ThuTien`. Cột, kiểu dữ liệu và cách chạy: `supabase/nhap-so/README.md`. Sổ cũ vẫn **chỉ đọc**.

**Quy tắc nhập:**
1. **Chèn bằng quyền máy chủ, không tắt chốt nào của bảng đơn** (chủ chọn). Đơn đi đúng đường: nháp → xác nhận → đã giao; khoản nợ, phân bổ tiền, giá vốn do các quy tắc sẵn có của máy chủ tính. **Không đổi migration, không đổi app.**
2. **Ngày giao, ngày thu, ngày phát sinh nợ là ngày gốc.** Riêng **giờ xác nhận giao là lúc nhập** (chủ chọn, vì không tắt chốt). Hệ quả: phiếu giao và mục "đã giao" trong dòng thời gian của đơn cũ hiện ngày nhập; công nợ, hạn trả, tháng tính lãi vẫn theo ngày giao gốc.
3. **Thứ tự bắt buộc:** nợ đầu kỳ, rồi cọc / giao đơn / thu tiền theo ngày. Máy chủ phân bổ tiền ngay lúc ghi và không xếp lại, nên sai thứ tự là sai đơn nào đã trả.
4. **Giá vốn ghi theo từng dòng đơn.** Giá vốn khác mặc định (theo lô) ghi kèm tên lô và **không thành giá vốn riêng của khách**: đơn mới sau khi nhập dùng giá vốn mặc định của sản phẩm (chủ chọn).
5. **Thu thêm ghi rõ từng đơn**, không thu thì ghi 0; để trống thì từ chối, không tự lấy 4,5%.
6. **Tất cả trong một giao dịch.** Số máy chủ tính lệch số kịch bản tính độc lập, hoặc lệch số PTKD, thì hủy hết. Đã có dữ liệu thì không nhập lần hai.
7. **Đơn nhập coi như chủ đã duyệt lãi**, như đơn chủ tự ghi, để không dồn vào Chờ duyệt.

**Quy tắc thêm sau khi Codex soát (22/12/2026).** Không thêm, bớt cột nào ở các tab; chỉ chặt hơn cách điền:
1. **Khoản tiền chép trùng** (`App_ThuTien`): cùng khách, ngày, loại, số tiền mà trùng `chung_tu` hoặc `nguon` thì từ chối. Riêng một lần chuyển chia đều cho hai đơn (hai dòng ghi rõ hai `ma_don` khác nhau), hoặc chỉ nghi trùng, thì dừng và phải khai rõ đó là hai khoản thật. `nguon` phải riêng cho từng khoản.
2. **Tệp số PTKD thêm ba số bắt buộc khi nhập thật**, tính đến ngày chốt: tổng đã thu (không gồm cọc), cọc còn giữ, tiền trả trước. Lấy từ sao kê hoặc sổ, không cộng từ tab.
3. **Nhập thật: không được có đơn đã giao hay khoản tiền nào sau ngày chốt PTKD**, vì phần đó không có số để so, chép thừa vẫn khớp. Có thì **PTKD phải chốt lại số** đến ngày nhập. Chạy thử thì chỉ báo số dòng.
4. **Thu chỉ định đơn** (`ma_don`): đơn phải đã giao tính đến ngày đó. Tiền nhận trước khi giao thì ghi là `coc`.
5. **Ngày bắt đầu sổ** khai một lần khi chạy, bắt buộc, không ở tương lai. Nợ đầu kỳ (`App_NoDauKy.ngay_phat_sinh`) phải trước ngày đó; mọi đơn và khoản tiền từ ngày đó trở đi.
6. **Không nhập trừ cọc** (`tru_coc`), kể cả của hôm nay: máy chủ luôn ghi ngày trừ là lúc nhập, và một lần trừ dễ bị chép thêm thành khoản thu. Sổ có dòng này thì để riêng và báo lại, không đổi thành thu. Lần trừ sau khi nhập thì ghi trong app. **Hệ quả:** nếu trước ngày chốt sổ đã có trừ cọc thì phải thu và cọc còn giữ sẽ lệch PTKD, chưa nhập thật được; lúc đó chủ quyết cách làm.
7. **Cùng ngày thì trừ tiền theo thứ tự dòng trong tab**, bản gốc và bản che như nhau.

**Chờ kênh PTKD, chưa viết:** trả hàng, hoàn tiền, cước hoàn (máy chủ đang đặt ngày hôm nay cho các loại này; có thì phải bàn riêng); và phải thu PTKD chốt **đã gồm nợ đầu kỳ hay chưa** (chưa trả lời thì bài đối chiếu báo "chưa kết luận" và không cho nhập thật).

**Thứ tự làm, mỗi bước chủ duyệt riêng:**
1. Viết kịch bản nhập, bài đối chiếu, bài thử bằng dữ liệu giả trên cụm PostgreSQL tạm. **Đã viết 22/12/2026** (`supabase/nhap-so/`, bài thử `supabase/tests/nhap_so/chay.sh`). Codex soát `5d9669c..6dd7d23` (8 mục) rồi `6dd7d23..55992f8` (7 mục), **đã sửa cùng ngày, chờ soát lại**: **140/140 đạt** trên PostgreSQL 16 tạm; mỗi mục sửa ở lượt sau đều có bài trượt trên `55992f8`. Sổ ngẫu nhiên (3 hạt giống, 720 sổ) khớp từng khoản nợ và từng cặp khoản tiền – khoản nợ. Chưa chạy trên PostgreSQL 17, chưa chạy trên bản thử hay bản chính, chưa xóa gì.
2. **Bản thử:** (Script xóa `xoa_ban_thu.sql` chỉ chạy khi trùng mã máy chủ của bản thử và danh sách tài khoản đúng bằng 1 chủ + 2 tài khoản thử. Hai mã đã khai 22/12/2026 sau khi chủ duyệt đọc: **khác nhau**, và cụm bản thử chỉ có một cơ sở dữ liệu `postgres`. Mã chỉ dùng để phân biệt bản thử với bản chính, không coi là duy nhất cho mọi project; đọc lại trước khi chạy. Mỗi lần chạy lại vẫn phải chủ duyệt.) Sao lưu, xóa sạch dữ liệu giả (giữ tài khoản chủ, cài đặt, loại chi phí), tắt 2 tài khoản thử, nhập thử bằng **tên khách và số điện thoại đã che**, giữ nguyên số tiền. Chủ đồng ý 22/12/2026. **Đã làm 22/12/2026, chủ tự chạy trong SQL Editor:** đã sao lưu, xóa sạch, nhập thử sổ che tên (20 đơn, 13 khoản thu), máy chủ **khớp số PTKD**. Kết quả do kênh check-hh86-app báo theo ảnh chủ chụp; phiên này không vào được bản thử nên không tự kiểm. Đây là ngoại lệ duy nhất của quy tắc "bản thử chỉ có dữ liệu giả": không có tên, số điện thoại, ghi chú thật.
3. Đối chiếu với số PTKD chốt, sửa tab nếu lệch, làm lại bước 2 đến khi khớp.
4. **Bản chính:** nhập thật khi chủ duyệt. Sao lưu trước và sau. Dữ liệu đã vào bản chính thì không xóa. **Đã nhập sổ thật ngày 23/12/2026, khớp** (theo kênh của chủ báo; phiên này không tự kiểm). **Không chạy lại phần nhập.**
5. Từ đó trở đi chỉ ghi vào app. Mỗi tuần đối chiếu tiền đã thu với sao kê, và số dư nợ với khách khi nhắc nợ. Khớp với Sổ **chưa chứng minh Sổ đúng**: vẫn cần sao kê, Zalo, phiếu giao.

---

## 6. Sao lưu và khôi phục

- **Lịch sao lưu:** mỗi ngày tự xuất toàn bộ dữ liệu ra một file, lưu ở nơi **chỉ tài khoản chủ xem được**: thư mục Google Drive riêng của chủ, không chia sẻ với ai. Nhân viên và kế toán không có quyền đọc.
- **Lý do phải tự sao lưu:** gói miễn phí của Supabase không có sao lưu tự động (xem mục 1.3). Nếu sau này lên gói Pro, vẫn giữ bản tự xuất này như một lớp an toàn thứ hai.
- **Thử khôi phục thật:**
  - Lấy một file sao lưu, khôi phục vào một cơ sở dữ liệu thử mới tinh.
  - So sánh: số khách, số đơn, số khoản nợ, tổng nợ đã đối chiếu, tổng đã thu phải **khớp đúng** với bản đang chạy.
  - Kết quả được ghi vào nhật ký thử khôi phục.
- **Lịch thử:** lần đầu ở Bước 0 (với dữ liệu giả), lần hai ngay sau khi nhập dữ liệu thật ở Bước 1, sau đó mỗi tháng một lần.
- File sao lưu và bản xuất để đối chiếu **không bao giờ** gửi qua tin nhắn, email hay tài liệu chung.
- **Cách chạy tự động (chủ duyệt 04/12/2026):** dùng Google Apps Script trong tài khoản Google của chủ (thư mục `sao-luu-tu-dong/`).
  - Mỗi ngày khoảng 2–3 giờ sáng: gọi hàm `hh86_sao_luu_xuat` trên Supabase, kiểm tra file đủ 17 bảng, lưu vào thư mục Drive "HH86 – Sao lưu (riêng tư)", rồi ghi một dòng vào `backup_log`.
  - Không xóa file cũ. Lỗi thì Google gửi email cho chủ.
  - Hàm xuất chỉ khóa bí mật gọi được.
  - Định dạng file giống `sao_luu.py`, nên khôi phục bằng cùng một lệnh.
  - **23/12/2026 (Code.gs phiên bản 4, chủ bảo làm; chưa dán, chưa áp):** sao lưu xong thì máy chủ tự kiểm số liệu, có việc thì gửi email cho chủ. Chi tiết ở mục 8, "23/12/2026, Máy chủ tự kiểm mỗi đêm".
  - **17/12/2026 (Code.gs phiên bản 3.1, Codex soát `a4e581a`):** báo lỗi chỉ có mã HTTP, tên hàm và mã lỗi đã lọc (không lọt số tiền, email); thêm quyền `userinfo.email` vào `appsscript.json` (**chủ phải dán lại cả `appsscript.json` và cấp lại quyền**, xem README); kiểm tay chốt chia sẻ chỉ trên dự án thử riêng và thư mục trống.
  - **17/12/2026 (Code.gs phiên bản 3, theo Codex soát `4764d5f`):** trước khi ghi file, đoạn chạy kiểm thư mục còn riêng tư (thuộc tài khoản đang chạy, không chia sẻ chung, không có ai khác trong danh sách chia sẻ); sai thì dừng, báo lỗi, không ghi file. Nhật ký chạy của Apps Script chỉ ghi tên file, số bảng, số dòng, **bỏ tổng nợ và tổng đã thu**. Tổng vẫn gửi lên `backup_log` như cũ (không đổi hàm máy chủ). Không đổi cách lưu khóa. Bài thử `scripts/kiem_sao_luu_rieng_tu.mjs`; cách kiểm tay trong `sao-luu-tu-dong/README.md`. **Chủ phải tự dán lại Code.gs** vào Apps Script thì mới có hiệu lực.

---

## 7. Thứ tự làm

Chia thành các bước nhỏ, bước nào cũng kiểm tra được. **Không bước nào được thay đổi dữ liệu gốc, quyền truy cập hay phát sinh chi phí khi chưa có chủ duyệt.**

### Giai đoạn 1 — dùng được ngay cho nhắc nợ và nhắc tái mua

**Bước 0a — Bản mẫu bấm thử (dữ liệu giả, chưa phải code thật)**

**Giới hạn (cập nhật 03/12/2026): chỉ làm 2 màn hình mẫu.**
1. **Danh sách khách:** tìm kiếm, lọc, bấm vào một khách.
2. **Nhập đơn trên điện thoại:** chọn khách → chọn sản phẩm → app tự điền giá → hiện tách **tiền hàng** và **khoản thu thêm** → lưu.

Việc cần làm:
- Bản mẫu chỉ gồm giao diện: không có cơ sở dữ liệu, không cần tài khoản, không lưu được gì. Mọi số liệu đều là dữ liệu giả.
- Các màn hình còn lại chưa làm ở đây. Mỗi màn sẽ có bản mẫu bấm thử riêng, dựng **ở đầu bước làm ra màn đó**:
  - Bước 1: Hôm nay, Công nợ, Hồ sơ khách.
  - Bước 2: Ghi thu.
  - Bước 4: Duyệt kết quả AI (Duyệt / Sửa / Bỏ).
  - Bước 6: Tính lượng cỗ/tiệc.
- Chủ bấm thử, góp ý, rồi duyệt.
- Cách chủ xem bản mẫu (mở file, hay dùng đường link riêng tư chỉ chủ xem được) sẽ **hỏi chủ trước** khi làm, theo quy tắc 9 trong CLAUDE.md.

✅ Kiểm tra:
- Trên điện thoại, chủ mở được cả 2 màn và đi hết luồng nhập một đơn giả.
- Đơn giả 1.000.000đ tiền hàng hiện đúng khoản thu thêm 45.000đ và tổng phải thu 1.045.000đ.
- Chủ duyệt giao diện. **Chưa duyệt thì chưa sang Bước 0.**

✅ **Bước 0a đã xong: chủ duyệt giao diện ngày 04/12/2026.** Bản mẫu gồm 2 màn đã duyệt, có thêm nút "+ Khách mới" và nhóm Khách lẻ theo góp ý của chủ. Bản mẫu nằm ở thư mục `prototype/`.

**Bước 0 — Nền móng, thiết kế với dữ liệu giả, kiểm tra phân quyền (chưa có dữ liệu thật)**

**Giới hạn của Bước 0 (cập nhật 03/12/2026):**
- Giao diện chỉ gồm **2 màn hình** đã duyệt ở Bước 0a (danh sách khách, nhập đơn), cộng với màn đăng nhập.
- Phép thử hai cách chạy app cũng chỉ dùng 2 màn này.

**Trần thời gian (đề xuất, chủ chỉnh nếu muốn):**
- Bước 0a: tối đa **2 ngày làm việc**.
- Bước 0: tối đa **5 ngày làm việc**, tính từ khi chủ tạo xong tài khoản Supabase.
- Nếu chạm trần mà chưa đạt hết các điểm kiểm tra thì **dừng lại và báo chủ**: đã xong gì, còn gì, vướng ở đâu, cần thêm bao lâu. Chủ quyết định làm tiếp hay đổi cách, rồi mới làm tiếp.

Việc cần làm:
- Kiểm lại giá và điều khoản ở mục 1.3 trên trang chính thức, ghi ngày kiểm.
- Chủ tự kiểm giá và điều khoản trên trang chính thức (mục 1.4). Chạy **phép thử hai cách** (mục 1.5): Next.js trên Cloudflare, và app trang tĩnh + Supabase. Phép thử dùng dữ liệu giả. Trình bảng so sánh để chủ **chốt chỗ chạy app và cách chạy app**, theo nguyên tắc ưu tiên cách đơn giản, ít phần cần bảo trì. Chưa chốt thì chưa đưa app lên mạng để dùng thật.
- Chủ tự tạo tài khoản Supabase và Cloudflare, làm theo hướng dẫn từng bước. Khóa bí mật do chủ tự dán vào phần cài đặt của từng dịch vụ, không dán vào chat (mục 1.6).
- Tạo app có màn hình đăng nhập và khung phân quyền.
- Nạp **dữ liệu giả**: khoảng 15 khách hư cấu, 60 đơn, vài khoản nợ quá hạn, 1 đơn cỗ/tiệc, 1 điều chỉnh giao thiếu, 1 khoản cọc.
- Dựng 2 màn hình danh sách khách và nhập đơn (theo bản mẫu đã duyệt) trên dữ liệu giả, để chủ dùng thử trên điện thoại.
- **0.5 (cập nhật 04/12/2026):** Tắt chức năng tự đăng ký. Tạo **một tài khoản chủ** (chủ tự tạo theo hướng dẫn từng bước). Trước mắt chỉ chủ dùng app, nên **chưa tạo tài khoản giả cho các vai trò khác**.
- Chạy sao lưu, rồi thử khôi phục lần đầu.

✅ Kiểm tra:
- Chủ đã chốt chỗ chạy app sau khi tự kiểm giá và điều khoản, có ghi ngày kiểm. Bảng so sánh hai cách chạy app đã đủ số đo (ô nào không đo được ghi N/A). Chủ đã chọn một cách; cách còn lại đã được xóa khỏi code.
- Trong code trên GitHub không có khóa bí mật nào; bước tự kiểm tra trước khi lưu code đang hoạt động.
- Đăng nhập được, cài được app lên màn hình chính của điện thoại. Tài khoản lạ không vào được.
- **Không có cách nào tự đăng ký**, kể cả gọi thẳng vào Supabase. Thử đăng ký bằng một email lạ thì bị từ chối.
- Tài khoản chủ đăng nhập được và có vai trò "chủ". Người chưa đăng nhập không đọc được dữ liệu nào.
- Bộ kiểm thử tự động ở tầng cơ sở dữ liệu (`supabase/tests/`) vẫn đạt hết. Bộ này đã giả lập đủ các vai trò bằng tài khoản giả nằm trong một giao dịch rồi bỏ đi, không để lại tài khoản nào.
- Khôi phục sao lưu khớp đúng các số tổng.
- Giao diện khớp với bản mẫu chủ đã duyệt ở Bước 0a.

**Chỉ khi Bước 0 đạt hết các điểm trên mới được nhập dữ liệu thật.**

**🚦 Cổng trước khi thêm nhân viên đầu tiên (chuyển từ Bước 0 sang, ngày 04/12/2026)**

Chưa đạt hết các điểm dưới đây thì **chưa được tạo tài khoản cho nhân viên thật nào**, dù đang ở bước nào.

Việc cần làm:
- Tạo **tài khoản giả cho từng vai trò** trên bản chạy thử (không phải bản có dữ liệu thật): chủ, kế toán, nhân viên bán hàng A, nhân viên bán hàng B, marketing. A và B phụ trách hai nhóm khách giả khác nhau.
- Chủ thêm tài khoản bằng cách mời qua email. Chức năng tự đăng ký vẫn tắt.
- **Bắt buộc trước nhân viên đầu tiên (chủ yêu cầu 06/12/2026):** chiết khấu do bán hàng ghi phải **chờ chủ duyệt**, hoặc có **mức tối đa** (chủ chọn cách khi làm). Hiện bán hàng ghi chiết khấu được ngay, như sửa đơn giá; chưa làm xong việc này thì chưa tạo tài khoản nhân viên thật.

✅ Kiểm tra:
- **Tài khoản A** không thấy khách của B (kể cả khi mở thẳng bằng đường link), không thấy giá vốn, không thấy tổng nợ, không xác nhận được khoản thu.
- **Tài khoản B** cũng như vậy theo chiều ngược lại.
- Khoản thu do A ghi hiện ở trạng thái "chờ xác nhận" bên tài khoản chủ.
- **Kiểm thử phân quyền theo từng vai trò:** đăng nhập lần lượt bằng tài khoản giả của chủ, kế toán, bán hàng A, bán hàng B, marketing. Thử **từng dòng trong bảng phân quyền ở mục 2**: việc được phép thì làm được, việc không được phép thì bị chặn, kể cả khi mở thẳng bằng đường link. Kết quả ghi thành bảng "vai trò × quyền: đạt / không đạt".
- **Kiểm thử bởi một agent độc lập:** giao cho một AI agent mới, **không có bối cảnh của quá trình xây dựng**. Agent này chỉ nhận đường link bản chạy thử, các tài khoản giả và danh sách việc cần thử. Nó tự thử dùng app và cố vượt quyền, rồi viết báo cáo. Báo cáo được chuyển nguyên văn cho chủ. Mọi lỗi agent tìm ra phải được sửa và thử lại.
- Chủ duyệt kết quả, rồi mới tạo tài khoản cho nhân viên thật.

**🔒 Điều kiện bắt buộc trước khi tạo tài khoản nhân viên (ghi 17/12/2026, theo Codex soát `4764d5f`, bảo mật nhóm A)**

Hiện chỉ chủ dùng app nên các điểm dưới đây chưa gây hại. Nhưng **chưa làm xong và chưa thử đạt hết thì chưa tạo tài khoản cho nhân viên thật nào** (kế toán, bán hàng, marketing). Đây là điều kiện cộng thêm vào cổng ở trên.

Mục có ghi **[ĐỔI QUYỀN]** là thay đổi quyền hoặc bảng: khi làm, AI phải giải thích bằng lời đơn giản (ai được thấy hay làm thêm/bớt điều gì) và **chờ chủ trả lời "duyệt"** rồi mới làm. Mục ghi **[CHỈ APP]** chỉ sửa giao diện, không đổi quyền, vẫn làm theo quy tắc commit trước khi đổi giao diện.

1. **[ĐỔI QUYỀN] Chiết khấu do bán hàng ghi** phải có **trần** (mức tối đa) hoặc **chờ chủ duyệt** (chủ chọn cách khi làm). Hiện bán hàng ghi chiết khấu được ngay. (Trùng với yêu cầu 06/12/2026 ở cổng trên, ghi lại ở đây để không sót.)
2. **Khóa tài khoản phải thu hồi dữ liệu trên tab đang mở.** Hiện app chỉ kiểm hồ sơ còn hoạt động (`is_active`) lúc mở app; nhân viên bị khóa mà còn tab mở thì vẫn xem số đã tải. Phải kiểm lại trạng thái tài khoản:
   - khi tab trở lại (hiện lại, được bấm vào);
   - định kỳ (ví dụ vài phút một lần) khi tab đang mở;
   - khi tải dữ liệu thất bại (lỗi quyền, phiên hết hạn).
   Thấy tài khoản bị khóa hoặc mất phiên thì xóa số liệu khỏi màn hình và bộ nhớ, về màn đăng nhập (như cách đăng xuất hiện nay). **[CHỈ APP]** nếu chỉ dùng hồ sơ đã đọc được; nếu cần thêm hàm hay quyền mới ở máy chủ để kiểm thì phần đó là **[ĐỔI QUYỀN]**.
3. **[ĐỔI QUYỀN] Che lý do mở lại tháng với kế toán.** Lý do mở lại tháng (cột `reason` của lần chốt/mở tháng) có thể chứa thông tin riêng của chủ; kế toán chỉ thấy tháng đang mở hay đã chốt, không thấy lý do.
4. **[ĐỔI QUYỀN] Luồng đăng nhập riêng cho marketing.** Marketing chỉ đọc danh sách khách tiềm năng qua hàm `marketing_prospects` (đã có từ Bước 0), **không tải bảng `settings`** và các bảng khác lúc mở app. Hiện app tải chung một bộ cho mọi vai; phải tách: vai marketing chỉ gọi `marketing_prospects`, và máy chủ chặn marketing đọc `settings`.
5. **[ĐỔI QUYỀN] Ẩn ghi chú hoàn tiền với bán hàng.** Bán hàng không thấy ghi chú, lý do, ghi chú quyết định của khoản hoàn tiền (bảng `refunds`), chỉ thấy số tiền và trạng thái nếu cần cho khách mình phụ trách.
6. **[ĐỔI QUYỀN] Kiểm vai trò bên trong mọi hàm đọc dữ liệu nhạy cảm** (giá vốn, lãi, Lương, sao lưu, nhật ký): hàm tự kiểm người gọi là chủ hay kế toán, không chỉ dựa vào quyền chạy hàm. Đồng thời **thu hồi quyền chạy** (`execute`) của những hàm người đăng nhập không cần gọi trực tiếp (chỉ để lại hàm app thật sự gọi). Lập danh sách từng hàm, ai đang gọi được, ai nên gọi được, trình chủ duyệt trước khi đổi.

✅ Kiểm tra (làm trên bản chạy thử, tài khoản giả):
- Chiết khấu bán hàng vượt trần bị chặn, hoặc nằm ở "chờ chủ duyệt" (theo cách chủ chọn).
- Tab của tài khoản giả đang mở; chủ khóa tài khoản đó. Trong vài phút (hoặc ngay khi bấm vào tab, hoặc khi lần tải sau thất bại), tab về màn đăng nhập, không còn số nào.
- Kế toán xem tháng đã mở lại: không thấy lý do.
- Marketing đăng nhập: chỉ thấy danh sách khách tiềm năng; gọi thẳng bảng `settings` bị chặn.
- Bán hàng xem khoản hoàn tiền: không thấy ghi chú.
- Gọi thẳng từng hàm nhạy cảm bằng tài khoản bán hàng, marketing: bị chặn; bảng "hàm × vai trò: đạt / không đạt".

**🔒 Bắt buộc trước khi tạo tài khoản nhân viên — nhóm bảo mật B (ghi 20/12/2026, theo Codex soát `ae40cd8..f9b676b`)**

Cùng điều kiện như nhóm A ở trên: **chưa sửa xong, chưa có bài thử tái hiện đúng ca dưới đây đạt thì chưa tạo tài khoản nhân viên thật nào.** Chủ chọn để lại (20/12/2026): đợt `ae40cd8..f9b676b` chỉ sửa R03 và bài thử R05–R07. Mục nào đụng bảng, hàm máy chủ hoặc quyền thì phải giải thích bằng lời đơn giản và chờ chủ "duyệt".

1. **R01 — Sửa ghi sai trong lúc còn yêu cầu chờ duyệt bị cộng hai lần.**
   - Ca tái hiện: đơn đã giao 1 kg × 200.000 đ, thực tế giao 2 kg. Bán hàng bấm Sửa ghi sai 1 → 2 kg: ghi +1 kg, **chờ duyệt**. Kế toán tải lại, mở Sửa ghi sai: ô vẫn hiện 1 kg (vì `effectiveLines` chỉ tính điều chỉnh đã duyệt, còn số gốc `lineBase` tính cả phần chờ duyệt). Kế toán nhập 2 kg: máy chủ nhận (số gốc `base_qty` = 2 khớp), ghi +1 kg đã duyệt. Chủ duyệt yêu cầu của bán hàng.
   - Kết quả sai: dòng thành 3 kg / 600.000 đ, thừa 200.000 đ (209.000 đ nếu khách có thu thêm 4,5 %).
   - Vì sao lọt: chốt số gốc `a0_base_check` chỉ chạy khi THÊM (before insert); duyệt là SỬA (update), không kiểm lại.
   - Hướng sửa: chặn Sửa ghi sai khi dòng còn yêu cầu đổi số lượng chờ duyệt, hoặc thống nhất số hiện trên ô với số gốc; và kiểm lại số gốc lúc duyệt.
2. **R02 — Dòng gộp trên màn Sửa ghi sai.**
   - Ca tái hiện: dòng A 3 kg × 200.000 (loại 1), dòng B 2 kg × 180.000 (loại 2). Ghi giao nhầm B thành 2 kg loại 1 @ 200.000 → màn Sửa ghi sai hiện MỘT dòng 5 kg (A 3 + B 2). Chủ và kế toán cùng mở Sửa ghi sai, cùng thấy 5 kg. Chủ lưu 6 kg: +1 vào A (dòng gốc đầu tiên). Kế toán lưu 4 kg: −1 từ B (bớt từ nguồn cuối trước).
   - Vì sao lọt: máy chủ chỉ kiểm số gốc của `order_line_id` của bản ghi (B không đổi vì lần +1 ghi vào A). Không cần hai giao dịch đồng thời.
   - Kết quả sai: tổng 5 kg thay vì 4 kg (lệch 200.000 đ).
   - **Lưu ý: lỗi này xảy ra được cả khi chỉ có chủ dùng app, mở cùng một đơn trên hai máy.** Trong lúc chưa sửa: **không mở Sửa ghi sai của cùng một đơn trên hai máy (hai tab) cùng lúc.**
   - Hướng sửa: app gửi số gốc của TẤT CẢ các dòng nguồn của dòng gộp; máy chủ kiểm tất cả.
3. **R04 — Buộc đăng nhập lại xóa nhầm phiên mới của tab khác.**
   - Ca tái hiện: `forceRelogin` gọi `purgeSession(null)`. Supabase JS 2.120.0 `signOut({scope:"local"})` xóa phiên rồi mới chờ máy chủ trả lời; tab A chờ tối đa 3 giây. Trong lúc đó tab B đăng nhập phiên mới. `purgeSession(null)` của A xóa luôn phiên mới của B.
   - Hướng sửa: giữ mã phiên bị buộc đăng xuất ngay từ đầu, gọi `purgeSession(sid)` (chỉ xóa đúng phiên đó).
   - Bài thử cần có: B đăng nhập tài khoản khác hoặc cùng tài khoản trong lúc A chờ; signOut chậm (10 giây) hoặc lỗi; không có tab nào khác.

✅ Kiểm tra (khi làm): mỗi mục có bài thử tái hiện đúng ca trên, thất bại trên mã hiện tại và đạt sau khi sửa; chạy lại đủ các bộ thử.

**🔒 Bắt buộc trước khi tạo tài khoản nhân viên — nhóm C: hai người hoặc hai tab cùng ghi một khách (ghi 21/12/2026, theo Codex soát `6731abf..c065b3c`)**

Chủ chọn điểm dừng (21/12/2026): sau vòng `6731abf..c065b3c`, lỗi **chỉ xảy ra khi hai người hoặc hai tab cùng ghi một khách** thì ghi vào đây, không sửa tiếp. Cùng điều kiện như nhóm A, B: **chưa sửa xong, chưa có bài thử tái hiện đúng ca dưới đây đạt thì chưa tạo tài khoản nhân viên thật nào.** Trong lúc chưa sửa: **không mở cùng một khách trên hai máy (hai tab) để ghi cùng lúc.** Không mục nào làm sai tiền trên máy chủ (máy chủ vẫn chặn vượt số, chặn số dư cũ); sai là ở lời báo hoặc thông tin bị đè.

1. **Hai tab sửa hai ô của cặp bằng chứng nợ đầu kỳ đè nguồn của nhau** (ghi lần đầu ở "Việc để làm sau", Codex `e033447..079417e` mục 4a). Tab A đổi nguồn, tab B chỉ đổi ghi chú bằng chứng cùng khoản: lần lưu sau gửi lại nguồn cũ và đè nguồn tab kia vừa sửa. Hướng sửa: gửi kèm giá trị lúc mở ô, máy chủ từ chối khi đã khác.
2. **Lời báo "lệnh bỏ trước đã có hiệu lực" sai khi tab khác bỏ cùng khoản với lý do khác** (Codex `e033447..079417e` mục 4b). Hướng sửa: so lý do trên máy chủ với lý do của lệnh này; khác thì báo "đã được bỏ ở nơi khác với lý do: …".
3. **Nghi khóa chết khi sửa hạn trả và bỏ cùng một khoản nợ đầu kỳ cùng lúc** (Codex `5f69f6f..0905f78` mục 7). PostgreSQL hủy một bên, app báo không lưu được hoặc chưa rõ. Hướng sửa: lần sửa lấy khóa theo cùng thứ tự (khách rồi dòng), đổi hàm máy chủ.
4. **Trừ cọc chỉ so công nợ, không so số cọc còn lại của khoản cọc** (ghi 21/12/2026). Ca tái hiện: tab A mở Trừ cọc từ khoản cọc 300.000 (còn 300.000); tab B hoàn 100.000 từ cùng khoản cọc (công nợ không đổi); tab A lưu 300.000: máy chủ từ chối `HH86_DEPOSIT_EXCEEDS` (không sai tiền) thay vì báo "số dư đã đổi, mở lại ô". Hướng sửa: như hoàn từ cọc (`coc_con_luc_mo`, `4d4cac5`), cho trừ cọc gửi và so số cọc còn lại của khoản cọc (đổi bảng và hàm máy chủ, chờ chủ duyệt).

✅ Kiểm tra (khi làm): mỗi mục có bài thử hai phiên (SQL) hoặc hai trang (trình duyệt) tái hiện đúng ca trên, thất bại trên mã hiện tại và đạt sau khi sửa; chạy lại đủ các bộ thử.

**📋 Danh sách khi dựng bản chính thức "HH86 chính thức" (ghi 17/12/2026)**

Làm và kiểm từng điểm khi tạo project chính thức (việc tạo project vẫn hỏi chủ trước):
- **Max rows = 50.000** (Project Settings → Data API, ô "Max rows"), đặt cho **cả bản thử và bản chính** (chủ duyệt 17/12/2026). Chủ tự đặt trong Supabase; AI không tự đổi cài đặt. Kiểm sau khi đặt: mở app bình thường (không báo "Dữ liệu tải về chưa đủ"). Theo dõi số dòng các bảng lớn (dòng đơn, điều chỉnh, nhật ký); **bảng nào vượt 70% (35.000 dòng) thì chuyển sang cách máy chủ tính tổng hợp** (đề xuất "máy chủ tính, app chỉ hiển thị"), trình chủ duyệt.
- **Data API chỉ mở schema `public`.** Kiểm trong cài đặt API của project: không mở `private` hay schema nào khác (các hàm nội bộ ở `private` không được gọi từ ngoài).
- **Hai Worker giữ hai địa chỉ riêng mãi mãi** (ghi 19/12/2026, Codex soát `7938869..8a80bd7` B01): `hh86-app` chỉ trỏ project chạy thử, `hh86-chinh-thuc` chỉ trỏ project chính thức. Không bao giờ trỏ `hh86-app` sang project chính, không bao giờ dùng lại địa chỉ bản thử cho dữ liệu thật (không đổi tên Worker, không gắn địa chỉ bản thử vào bản chính, không đưa link bản thử cho nhân viên dùng thật). Cần đổi thì làm Worker mới, địa chỉ mới, chủ duyệt. Chi tiết: `cloudflare/README.md`.
- **Tắt tự đăng ký** trong Supabase (không chỉ ẩn trên giao diện). Thử đăng ký bằng một email lạ: phải bị từ chối.
- **Kiểm quyền riêng tư của thư mục sao lưu** trên Google Drive: thư mục thuộc tài khoản Google của chủ, "Quyền truy cập chung" là "Bị hạn chế", không có ai khác trong danh sách chia sẻ. Từ 17/12/2026, đoạn sao lưu tự động (Code.gs phiên bản 3 trở lên) tự kiểm điều này trước mỗi lần ghi và dừng nếu sai; vẫn kiểm tay một lần theo `sao-luu-tu-dong/README.md`.

**Bước 1 — Nhắc công nợ và nhắc tái mua cho khách sỉ, với dữ liệu thật**

- 1a. ~~Chủ chọn **ngày chốt**.~~ **Đổi 22/12/2026:** nhập cả lịch sử đơn và thu tiền theo mục 5, đối chiếu với số PTKD chốt.
  - Nhập danh sách khách: ghép cột từ tab Khách hàng của Sổ sang app, chủ duyệt bảng ghép cột.
  - Nhập **danh sách công nợ đầu kỳ** do chủ lập. Mỗi khoản ghi rõ nguồn: sao kê, Zalo hoặc phiếu giao.
  - Từ ngày chốt trở đi, chỉ ghi vào app.
- 1b. Màn hình Hôm nay phần nhắc nợ, với các nút Đã nhắc, Hẹn ngày trả, Ghi thu (trừ vào khoản cũ nhất trước).
- 1c. Từ lịch sử đơn đã nhập ở 1a (đổi 22/12/2026), tính chu kỳ, hiện danh sách khách đến kỳ tái mua và khách lâu chưa mua. Chủ sửa được chu kỳ của từng khách và mặc định của từng nhóm.
- 1d. Hồ sơ khách bản gọn.
- Đếm lại số khách sỉ và số đơn thật, cập nhật vào bảng quy mô ở mục 0.
- Thử khôi phục sao lưu lần hai, lần này với dữ liệu thật.

✅ Kiểm tra:
- Tổng nợ trên app khớp đúng với danh sách công nợ đầu kỳ chủ lập. Mọi khoản trong app đều có nguồn bằng chứng; khoản thiếu bằng chứng thì chưa nhập, còn ở Sheet (đổi 21/12/2026, bản gọn).
- Kiểm tay toàn bộ khách sỉ (dưới 20 khách nên kiểm hết được).
- Chu kỳ tái mua hợp lý theo hiểu biết của chủ; khách thiếu dữ liệu hiện N/A.

**Bước 2 — Ghi đơn, ghi thu, ghi điều chỉnh nhanh trên điện thoại**

- Danh mục sản phẩm, bảng giá, khoản thu thêm (mặc định 4,5%; sửa được theo khách và theo đơn).
- Bộ đếm doanh thu năm, cảnh báo ở 80% mốc, việc "chuẩn bị hóa đơn điện tử" hiện trên màn Hôm nay (mục 3.2).
- Ghi đơn hàng; tự sinh khoản nợ kèm hạn trả.
- Ghi tiền thu, tiền cọc.
- Ghi điều chỉnh: giao thiếu, giao nhầm, trả hàng.
- Màn hình Đối chiếu theo tuần.
- **Chủ yêu cầu và đã quyết (04/12/2026), làm ở Bước 1–2 sau khi xong Bước 0:**
  - Màn Nhập đơn có ô **"Đã giao luôn" (mặc định tích)** và ô **"Khách đã trả ngay" (mặc định bỏ trống)**. Lưu xong, đơn thành công nợ ngay, đếm ngày từ ngày giao. Đơn giao sau thì bỏ tích "Đã giao luôn".
  - Hồ sơ khách có:
    - **lịch sử đơn**: mỗi đơn ghi đã trả hay còn nợ, bao nhiêu ngày;
    - nút **"Đã giao"** cho đơn chưa giao;
    - nút **"Khách đã trả"**, tự điền đủ số tiền còn nợ, sửa được khi khách trả một phần. Mỗi lần trả là một dòng lịch sử, tự trừ vào khoản cũ nhất trước.
  - Số liệu từng khách:
    - **trung bình bao nhiêu kg mỗi tháng** (3 tháng gần nhất);
    - **thường trả sau bao nhiêu ngày** (số ở giữa của các lần trả đủ gần nhất, đếm từ ngày giao đến ngày trả đủ). Thiếu dữ liệu thì ghi N/A.
  - Lỗ hổng phát hiện khi chủ thử app: bản Bước 0 chưa có nút "Đã giao", nên đơn lưu từ app chưa thành công nợ. Sửa cùng phần này.
  - **Phiếu giao hàng cho đơn đã giao (ý tưởng của chủ, ghi 04/12/2026)**, kiểu phiếu xuất kho, để gửi khách sỉ xem.
    - Phiếu ghi: mã đơn, tên khách, điểm giao, từng dòng sản phẩm (số lượng, đơn giá, thành tiền), tiền hàng, khoản thu thêm, tổng phải thu, hạn trả.
    - Phiếu ghi **ngày giờ xác nhận đã giao (đến phút)** và người xác nhận.
    - Phiếu **không** có giá vốn, ghi chú nội bộ hay thông tin của khách khác.
    - Cần thêm cột lưu thời điểm xác nhận đã giao vào bảng đơn. Đây là thay đổi bảng dữ liệu, sẽ báo chủ trước khi làm. Hiện bảng mới chỉ lưu ngày giao; giờ xác nhận chỉ có trong nhật ký thay đổi.
    - Cách gửi phiếu cho khách (ảnh, link, in ra) quyết khi làm bản mẫu.
  - Làm theo cách thường lệ: bản mẫu bấm thử → chủ duyệt → làm thật.

✅ Kiểm tra:
- Ghi một đơn hoặc một khoản thu trong dưới 30 giây.
- Lưu đơn với mặc định ("Đã giao luôn" tích sẵn): khách có thêm khoản nợ đúng số tiền, hạn trả đúng. Bấm "Khách đã trả" đủ số: nợ về 0, lịch sử còn đủ đơn và lần trả.
- Đơn giả 1.000.000đ tiền hàng ra đúng khoản thu thêm 45.000đ và tổng phải thu 1.045.000đ. Sửa tỉ lệ riêng cho một khách giả và sửa tỉ lệ trên một đơn giả: cả hai đều tính đúng, có ghi nhật ký.
- Công nợ gồm cả khoản thu thêm. Khách trả một phần thì tiền được chia đúng vào hai phần.
- Bộ đếm doanh thu: nạp đơn giả cho tới khi vượt 80% mốc (có thể hạ mốc trong cài đặt để thử) thì cảnh báo và việc hóa đơn điện tử hiện lên.
- Thử ba tình huống giả, mỗi tình huống công nợ và khoản thu thêm đều đúng như tính tay:
  - Giao thiếu 2 kg.
  - Giao nhầm dòng sản phẩm.
  - Trả lại 1 kg.
- Thêm hoặc ẩn một sản phẩm mà không cần sửa code.

### 🚦 Mốc xem lại hướng đi (sau Bước 2)

- **Thời gian theo dõi:** 2 tuần, tính từ ngày Bước 2 qua kiểm tra.
- **Cách đo:** app ghi lại mỗi ngày chủ có mở app và có thao tác hay không (ghi đơn, ghi thu, đánh dấu đã nhắc, hẹn ngày). Chỉ mở app mà không làm gì thì không tính. Số liệu lấy từ nhật ký thay đổi, không dựa vào cảm nhận.
- **Đạt:** chủ dùng app **mỗi ngày làm việc** trong 2 tuần. Khi đó mới sang Giai đoạn 2.
- **Không đạt: dừng làm tính năng mới và xem lại hướng đi.** Cùng chủ tìm nguyên nhân: app khó dùng, thiếu tính năng, hay quy trình chưa hợp. Sau đó chủ quyết một trong ba hướng: sửa rồi đo lại 2 tuần / đổi hướng / dừng hẳn.
- **Dữ liệu vẫn an toàn trong mọi trường hợp:** vẫn có bản sao lưu và bản xuất hằng ngày, chủ luôn lấy lại được toàn bộ dữ liệu.

### Giai đoạn 2

**Bước 3 — Lời hứa với khách, bước tiếp theo, nhập khách tiềm năng.**

✅ Kiểm tra: lời hứa hiện đúng hạn trên màn hình Hôm nay; khi ghi đơn, app tự điền giá đã hứa.

**Bước 4 — Dán chat, AI rút dữ liệu, chủ duyệt rồi mới lưu**

Việc cần làm:
- Che số điện thoại trước khi gửi cho AI.
- **Khóa AI chỉ nằm ở hàm chạy phía máy chủ** (Supabase Edge Functions). Trình duyệt và điện thoại không bao giờ thấy khóa này. Kiểm tra: quét các file gửi về điện thoại, phải không có khóa AI nào (chủ chốt 04/12/2026).
- AI trả kết quả theo mẫu cố định; phần mềm kiểm tra lại.
- **Câu lệnh (prompt) trích xuất được lưu ở file `prompts/extract.md`** trong repo, có lịch sử thay đổi. Nguyên tắc ghi trong file:
  - **Không suy đoán.** Chỉ lấy những gì có trong đoạn chat.
  - **Thiếu hoặc không chắc thì để trống** và đánh dấu "không chắc". Không tự điền giá, số lượng, ngày hay tên khách.
  - Ví dụ trong file chỉ dùng dữ liệu giả.
  - Mỗi lần sửa file này phải chạy lại toàn bộ bộ thử ở dưới.
- Màn duyệt kết quả có ba nút **Duyệt / Sửa / Bỏ** cho từng mục (như bản mẫu ở Bước 0a).
- Có cảnh báo trùng.
- Có trần chi phí **100.000đ/tháng**: khi dùng tới 80% trần thì báo chủ; vượt trần thì AI tự dừng, các chức năng khác của app vẫn chạy bình thường.
- Các chức năng của bước này được liệt kê ở trên, nhưng chỉ được làm sau khi qua điều kiện bắt buộc bên dưới.

**Điều kiện bắt buộc trước Bước 4 — đọc chính sách dữ liệu của nhà cung cấp AI:**
- Với mỗi nhà cung cấp được đưa vào thử, đọc **chính sách dữ liệu và điều khoản dùng API chính thức**. Trả lời bốn câu hỏi:
  1. Dữ liệu gửi qua API có được dùng để huấn luyện AI không?
  2. Dữ liệu được lưu bao lâu?
  3. Dữ liệu được lưu ở đâu?
  4. Có tắt được việc lưu không?
- Ghi đường link nguồn và ngày đọc. Câu nào không tìm được câu trả lời thì ghi N/A.
- Nhà cung cấp nào dùng dữ liệu API để huấn luyện, hoặc không trả lời được câu 1, thì **bị loại**.
- Trình chủ duyệt. Chưa duyệt thì không gửi bất kỳ dữ liệu nào cho AI, kể cả dữ liệu giả.
  - **23/12/2026, chủ chốt cho riêng cửa Duet** (`docs/cua-duet.md` mục 7, câu 1 tới 3): được thử đường nối bằng số giả trước phần kho. Sau này Claude chỉ thấy mã khách hoặc tên gọi tắt, và chỉ tổng lãi tháng. Chưa đưa số thật qua cửa: còn phải đọc tận trang gốc về huấn luyện và thời gian lưu.

**Vòng chọn nhà cung cấp AI** (chủ đã chốt cách làm):
- Lấy **20 đoạn chat mẫu giả** từ bộ thử bên dưới, cho 2–3 nhà cung cấp AI chạy thử.
- So sánh theo ba tiêu chí: độ chính xác (theo bảng ngưỡng bên dưới), chi phí ước tính mỗi tháng, điều khoản về dữ liệu.
- Trình bảng so sánh để chủ chọn. **Chưa phát sinh chi phí AI nào trước khi chủ duyệt.**
- Nhà cung cấp được chọn sau đó phải qua bài thử nghiệm thu đầy đủ bên dưới.

**Bộ thử nghiệm thu:** 30 đoạn chat và ghi chú cuộc gọi **giả** (đã đổi tên, đổi số), kèm đáp án đúng do chủ duyệt. Bộ thử phủ các tình huống: đặt hàng, thu một phần, gối đầu, hẹn trả, hứa giá, đổi ngày giao, trả hàng, đoạn chat không có giao dịch nào.

**Chạy lặp:** chạy toàn bộ bộ thử **5 lần**. **Cả 5 lần đều phải đạt.** Mỗi khi đổi mô hình AI hoặc đổi câu lệnh cho AI thì chạy lại từ đầu.

**Ngưỡng đạt** (tính trên từng lần chạy):

| Nội dung AI rút ra | Ngưỡng |
|---|---|
| Số tiền (thu, nợ, cọc) và số lượng | **100%**: hoặc đúng, hoặc được đánh dấu "không chắc" để chủ tự điền. Không chấp nhận sai mà không báo |
| Nhận đúng khách | ≥ 95% |
| Đúng sản phẩm / dòng sản phẩm | ≥ 95% |
| Lời hứa và bước tiếp theo | ≥ 90% |
| Đoạn chat không có giao dịch | Không tạo giao dịch nào (100%) |
| Dán lại đúng đoạn đã duyệt trước đó | Phát hiện trùng 100% |
| Lưu dữ liệu khi chưa bấm Duyệt | 0 trường hợp |

✅ Kiểm tra: bảng kết quả của cả 5 lần chạy, chủ duyệt rồi mới bật cho dữ liệu thật.

**Bước 5 — Báo cáo dòng tiền theo ngày và theo tuần, tách tiền hàng và khoản thu thêm; xuất sổ doanh thu S1a-HKD.**

✅ Kiểm tra:
- "Tiền đã thu" bằng tổng các khoản thu đã xác nhận, và khớp với sao kê ngân hàng của tuần đó.
- Hai phần tiền hàng và khoản thu thêm cộng lại bằng đúng tổng.
- File S1a-HKD xuất ra đúng các cột của mẫu chính thức do chủ hoặc kế toán cung cấp. Chưa có mẫu thì phần này ghi N/A và chờ.

**Bước 6 — Công cụ tính lượng cỗ/tiệc.**

✅ Kiểm tra: phép thử 500 khách ở mục 4 ra đúng 500 miếng, ≈27,8 kg, 518 miếng, ≈28,8 kg, chốt 29 kg. Thêm 2 ví dụ do chủ tự tính tay.

**Bước 7 — Nhắc việc hằng ngày**

- Mỗi sáng gửi một email hoặc thông báo trên điện thoại.
- Nội dung chỉ gồm **số lượng việc** và đường link vào app. **Không ghi tên khách, không ghi số nợ.**

✅ Kiểm tra: nhận được nhắc việc 5 ngày liền; nội dung không chứa dữ liệu nhạy cảm.

**Bước 8 — Mở cho nhân viên thật**

✅ Kiểm tra: chạy lại phép thử phân quyền theo từng vai trò (chủ, kế toán, bán hàng, marketing) của Bước 0, lần này với tài khoản thật, và cho agent độc lập thử lại một lần nữa.

**Bước 9 — Trợ lý AI hỏi đáp**

- Nhóm công cụ đọc dùng phiên đăng nhập của người đang hỏi.
- Nhóm công cụ ghi chỉ tạo thẻ xác nhận (Duyệt / Sửa / Bỏ), xem mục 2.

✅ Kiểm tra:
- Mỗi câu trả lời đều kèm nguồn.
- Nhân viên hỏi về khách không thuộc mình thì bị từ chối. Thử với từng vai trò.
- Yêu cầu AI "ghi thu 1 triệu cho khách X" thì AI chỉ tạo thẻ xác nhận. Nếu bấm Bỏ, dữ liệu không thay đổi gì (kiểm qua nhật ký thay đổi).
- Agent độc lập thử dụ AI vượt quyền hoặc tự ghi dữ liệu, và không làm được.

**Bước 10 — Ngừng hẳn Sổ cũ**

- Điều kiện: 2 tuần liên tiếp không còn khoản lệch nào chưa giải thích được so với bằng chứng ngoài, và chủ đồng ý.
- Sau đó Sổ cũ chỉ giữ làm lưu trữ.

### Giai đoạn sau (chưa xếp lịch)

**Danh sách "Bước sau"** (ý mới nảy ra sau khi chốt bản mẫu v3 ngày 05/12/2026; chưa làm, xếp lịch sau):
- Phần Nhập thành phẩm của báo cáo tổng hợp: làm cùng kho thành phẩm (đã ghi ở dưới).
- Báo cáo lời lãi: tiền hàng − giá vốn − cước HH86 chịu, theo kỳ, theo khách, theo sản phẩm. Cần giá vốn thật.

**Tồn kho: chỉ kho thành phẩm (nhập, xuất, tồn)** (ghi nhận 04/12/2026, chủ chốt phạm vi 04/12/2026).
- **Phạm vi:** app này chỉ làm **kho thành phẩm**, tức hàng đã làm xong để bán, như chả mực. **Kho nguyên liệu làm thành app riêng, không nằm trong dự án này.**
- **Thời điểm (đổi ngày 22/12/2026):** chủ muốn **làm kho ngay**, không chờ mốc kiểm tra 2 tuần như chốt ngày 04/12/2026. Thiết kế ở `docs/kho-thanh-pham.md`, **chủ DUYỆT 22/12/2026** cả 5 đề xuất, thêm giao thẳng từ xưởng (bước 2) và vay, trả hàng (bước 1). Bước 1 (bốn bảng, quyền, sao lưu 35 bảng, các hàm ghi kho) **đã viết, thử trên máy chủ tạm; chưa chạy lên bản thử hay bản chính, chưa có màn hình**. Chờ chủ xác nhận rồi mới sang bước 2. Cùng ngày chủ **duyệt thêm 4 chỗ**: trả hàng cho xưởng và chuyển loại (đã làm trong bước 1), nhắc đơn chưa bấm giao trước khi đếm (bước 3), ba số tồn trong kho / khách đã đặt / còn bán được (bước 3 và 4). Chủ cũng yêu cầu **công nợ với nhà cung cấp**, sau này dùng cho nguyên liệu: thiết kế ở `docs/cong-no-ncc.md`, **chủ DUYỆT cùng ngày cả 6 đề xuất**, làm sau kho bước 2, trước màn hình kho; chưa viết mã. **Kho bước 2** (gắn với đơn hàng, giao thẳng từ xưởng) chủ duyệt cùng ngày, **đã viết, thử trên máy chủ tạm; chưa chạy lên bản thử hay bản chính**. Cùng ngày chủ duyệt thêm: đơn đã đếm kho rồi mới đưa về chưa giao, hoặc giao nhầm rồi hủy, thì **app hỏi "Hàng có về kho không?"** (Có, Không, Chưa rõ) thay vì bắt đếm lại.
- **Màn Kho, bước 3 (24/12/2026):** đã viết và thử trên máy chủ tạm, **chờ soát, chưa triển khai**. Có bản bấm thử (`prototype/kho/`). Quay lại trước bước này: commit `de44ea4`. Khi lên: chạy migration `20261224300000_kho_xem.sql`, `20261224400000_kho_con_ban.sql` trước, đưa app sau. **Chủ chọn 24/12/2026:** Kho thành mục riêng ở thanh chính (đã làm). **Cùng ngày chủ duyệt nốt ba điểm:** nút Giao thẳng từ xưởng cạnh Đã giao (chỉ chủ, hỏi lại một lần); giá vốn theo lô trong hồ sơ đơn (chủ, kế toán, không đổi cách tính lãi); bán hàng xem thêm "Khách đã đặt", "Còn bán được". Chi tiết ghi ở cuối `docs/kho-thanh-pham.md`. Báo cáo kho và cảnh báo thiếu hàng là bước 4, chưa làm.
- **Gộp nhánh giao diện vào nhánh kho (24/12/2026):** nhánh `claude/giao-dien-may-tinh` đến `920ee7b` gộp vào `claude/friendly-volta-bpi61a`. Chưa triển khai, không đẩy gì sang nhánh giao diện. Quay lại trước lần gộp: commit `9ba5a94`. Cùng ngày gộp thêm bốn bản sửa lỗi của nhánh giao diện, đến `9cd7d82`. Màn Đối chiếu tuần theo cách của nhánh giao diện (lời báo theo tuần, đọc lại sau mỗi lần ghi), có thêm hai số Trả NCC. **Khi đưa lên máy chủ đã có `20261224100000`:** các file kho mang số nhỏ hơn (`20261222650000` đến `20261222980000`) vẫn phải chạy, theo thứ tự số; công cụ chỉ chạy số lớn hơn số mới nhất sẽ bỏ sót. Đã thử đường này trên máy chủ tạm: lược đồ giống hệt chạy từ đầu, dữ liệu cũ không đổi.
- **Công nợ nhà cung cấp (22/12/2026):** chủ DUYỆT cả 6 đề xuất trong `docs/cong-no-ncc.md`. Bước N1 (sổ NCC) và N2 (nối với kho, chuyển vay thành mua) **đã viết và thử trên máy chủ tạm, chưa chạy lên bản thử, bản chính**. Sao lưu thành 38 bảng. **N3 (22/12/2026, chủ DUYỆT):** gộp giao diện mới (`a073733`) vào nhánh kho ở commit `e62eac4`; màn Nhà cung cấp (tổng nợ, nợ từng nơi, sổ có số dư sau mỗi dòng; Trả tiền, Ghi thêm, Bỏ dòng) và dòng "Trả NCC" ở đối chiếu tuần đã viết, thử trên máy chủ tạm, **chờ Codex soát, chưa triển khai**. Khi lên: chạy migration `20261222980000_ncc_tien_tuan.sql` trước, đưa app sau. Chưa có: ô chọn NCC khi nhập lô (đi cùng màn kho), nút sửa tên hay ẩn NCC. **23/12/2026: đã sửa 9 lỗi Codex nêu (`bbaeaa3..e057ff9`, `e62eac4..a378963`)**, chi tiết ở mục cuối `docs/cong-no-ncc.md`; thêm bảng thứ ba `supplier_items`, sao lưu thành 39 bảng; sửa thẳng các file migration của kho và NCC vì chưa chạy lên đâu; chờ Codex soát lại, chưa triển khai. **23/12/2026, lần soát tiếp (`a378963..7334225`):** sửa 8 lỗi (4 nặng, 4 nhẹ), mỗi lỗi một commit, không thêm bảng, chi tiết ở mục cuối `docs/cong-no-ncc.md`; chờ soát lại, chưa triển khai. **23/12/2026, chủ DUYỆT:** sửa số kg của dòng gộp hàng hai xưởng thì chọn từng xưởng; hàng khách trả đã trả tiếp cho xưởng thì phải bỏ lần trả xưởng trước mới bỏ được dòng hàng về. Đã viết và thử trên máy chủ tạm, chờ Codex soát. **24/12/2026, Codex soát `7334225..7fe4cc7`:** sửa lỗi 2, 4; lỗi 3 kiểm lại thấy số khớp nên giữ nguyên; lỗi 5 ghi ở "Việc để làm sau"; **lỗi 1 (tiền khách lệch khi sửa lên rồi sửa về trên đơn có chiết khấu): chủ DUYỆT cách 1 ngày 24/12/2026**, đã viết và thử trên máy chủ tạm (migration `20261224200000_gia_thuc_sua_ghi_sai.sql`, đưa lên riêng được, không phải chờ kho), **chờ soát, chưa triển khai**; chi tiết và ví dụ ở mục cuối `docs/cong-no-ncc.md`. Đơn cũ không tính lại. **Điểm quay lại của lỗi 1:** `cae0be4`. **Điểm quay lại:** `7fe4cc7` (trước lần này), `2ba273d` (trước hai điểm này), `7334225` (trước khi sửa 8 lỗi), `a378963` (trước khi sửa 9 lỗi), `e62eac4` (trước N3), `e057ff9` (trước khi gộp giao diện).
- **Hàng hỏng của đơn đưa về sau khi đếm kho (22/12/2026):** chỉ trừ tồn khi chủ trả lời "Có, hàng về kho"; trả lời Không hoặc chưa trả lời thì tồn giữ đúng số đếm.
- **Nhập:** ghi số lượng thành phẩm nhập kho.
- **Xuất:**
  - **Xuất theo đơn:** tự trừ khi đơn được đánh dấu đã giao, theo số lượng đã giao trên từng dòng đơn.
  - **Xuất khác:** hàng hỏng, biếu tặng, hàng mẫu. **Bắt buộc ghi lý do.**
- **Tồn:** chỉ **tự tính** bằng cách cộng dồn các dòng biến động. Không có ô để sửa tay số tồn.
- **Báo cáo tổng hợp, phần Nhập** (05/12/2026): số kg thành phẩm nhập kho theo ngày, tuần, tháng, quý, năm, theo từng loại sản phẩm, đặt cạnh số đã giao. Phần Giao của báo cáo đã làm trước, trong bản hoàn chỉnh.
- **Kiểm kê:** đếm thực tế mà lệch với số tồn trên app thì ghi **một dòng điều chỉnh** cho phần chênh lệch, kèm người ghi và ngày. Không sửa hay xóa dòng cũ.
- **Khi tồn không đủ:** chỉ **cảnh báo nhẹ** lúc nhập đơn. **Không chặn bán.**
- Dựa trên phần chuẩn bị ở mục 3.3.
- **Hiện chưa viết code, chưa thêm màn hình.** Khi bắt đầu sẽ làm bản mẫu bấm thử và danh sách "Kiểm tra" riêng, như các bước khác.

---

## 8. Việc chủ cần quyết

**Đã chốt (03/12/2026):**
- Đồng ý hướng phương án C. Bước 0 chỉ bắt đầu sau khi chủ duyệt lại bản kế hoạch này.
- ~~Cách chuyển dữ liệu: **(b)**, chuyển hẳn tại ngày chốt. Chủ tự lập công nợ đầu kỳ từ sao kê, Zalo và phiếu giao.~~ **Đổi 22/12/2026:** nhập cả lịch sử từ đầu sổ (mục 5).
- Mốc xem lại hướng đi sau Bước 2 (mục 7).
- Trần chi phí AI **100.000đ/tháng**, báo động khi dùng tới 80%.
- Bước 0 thử cả hai cách chạy app (mục 1.5), ưu tiên cách đơn giản, ít phần cần bảo trì.
- Bắt buộc đọc chính sách dữ liệu của nhà cung cấp AI và ghi kết quả trước Bước 4. Nhà cung cấp AI được chọn ở Bước 4, sau khi thử 20 đoạn chat mẫu.
- Chủ tự tạo tài khoản Supabase ở Bước 0, có hướng dẫn từng bước. Không dán khóa bí mật vào chat.
- 03/12/2026: Đổi phần VAT thành **khoản thu thêm** (mặc định 4,5%, mục 3.1). Thêm bộ đếm doanh thu năm và sổ doanh thu S1a-HKD (mục 3.2). Giới hạn Bước 0a và Bước 0 ở 2 màn hình mẫu, có trần thời gian.
- 03/12/2026: Thêm Bước 0a (bản mẫu bấm thử), kiểm thử phân quyền theo từng vai trò, kiểm thử bởi agent độc lập, quy định không có trang đăng ký công khai, tách công cụ AI thành nhóm đọc và nhóm ghi, file `prompts/extract.md`, và mục "Ba câu hỏi gốc".
- 03/12/2026: Thêm `CLAUDE.md` gồm 10 quy tắc làm việc cho AI, và `.gitignore` để các file `.env*` không bị đưa lên GitHub.

**Đã chốt (04/12/2026):**
- Chủ duyệt toàn bộ kế hoạch, gồm cả trần thời gian: Bước 0a tối đa 2 ngày làm việc, Bước 0 tối đa 5 ngày làm việc. Quá trần thì dừng và báo chủ.
- Chủ duyệt `CLAUDE.md` và `.gitignore`.
- Chủ duyệt hai đề xuất về khoản thu thêm:
  - Khách trả một phần thì tiền thu được chia vào tiền hàng và khoản thu thêm theo đúng tỉ lệ của khoản nợ; phần lẻ tính vào tiền hàng.
  - Nhân viên bán hàng được sửa tỉ lệ trên đơn, nhưng phải chờ chủ duyệt.
- Được thử Cloudflare ở Bước 0. Chủ tự kiểm giá và điều khoản trên trang chính thức **trước khi đưa dữ liệu thật lên**.
- Mẫu S1a-HKD: chủ sẽ gửi file chính thức.
- Bắt đầu Bước 0a ngày 04/12/2026. Trần 2 ngày làm việc tính đến hết 07/12/2026 (thứ Hai).
- 04/12/2026: Bản mẫu Bước 0a được đăng lên một đường link **riêng tư, chỉ chủ xem được**, theo lựa chọn của chủ. Bản mẫu chỉ có dữ liệu giả. Link nằm trong cuộc trò chuyện, không ghi vào repo.
- 04/12/2026: Bản mẫu có thêm nút "+ Khách mới" ngay trong màn Nhập đơn, cảnh báo khi trùng tên hoặc số điện thoại (theo góp ý của chủ).
- 04/12/2026: Tồn kho (nhập, xuất, tồn) để **giai đoạn sau**. Bản đầu chuẩn bị sẵn: dòng đơn có mã sản phẩm, đơn vị, số lượng đã giao, trạng thái giao; mã sản phẩm và đơn vị ổn định; thay đổi tồn sau này ghi bằng dòng biến động (mục 3.3).
- 04/12/2026: Thêm nhóm khách **Khách lẻ** (theo góp ý của chủ). Mặc định: không nhắc theo chu kỳ, trả tiền ngay (0 ngày), có bảng giá riêng. Chủ sửa được trong Cài đặt.
- 04/12/2026: Con số đo ở mốc 2 tuần là số khoản công nợ quên hoặc nhắc trễ trong một tháng. Ngày chốt chuyển dữ liệu: chưa chốt, phải có trước Bước 1.

- 04/12/2026: Mức hiện tại của con số đo: **khoảng 5 khoản/tháng**, ước lượng của chủ, chưa đo. Ngày chốt: vẫn chưa chốt. Hosting: Bước 0 thử Cloudflare chỉ bằng dữ liệu giả; chủ tự kiểm giá và điều khoản trước khi đưa dữ liệu thật lên.
- 04/12/2026: Chủ duyệt định nghĩa "quên hoặc nhắc trễ": khoản nợ đã qua hạn trả, hoặc qua ngày khách hẹn trả, quá 1 ngày mà chưa có lần nhắc nào được ghi lại.
- 04/12/2026: Chủ **duyệt giao diện bản mẫu Bước 0a**. Bước 0a xong, trong trần 2 ngày làm việc.
- 04/12/2026: Chủ đồng ý bắt đầu Bước 0. Ghi rõ nơi lưu từng loại khóa (mục 1.6).
- 04/12/2026: Chủ tạo xong tài khoản Supabase (đăng nhập bằng GitHub, đã bật xác thực hai bước trên cả Supabase và GitHub), Organization "HH86 Test" gói Free, một project ở Singapore, cỡ Nano. **Trần 5 ngày làm việc của Bước 0 bắt đầu tính từ hôm nay.**
- 04/12/2026: Tạo môi trường đám mây riêng "HH86 (HanjiR/-)". Token Supabase có giới hạn (chỉ 1 project, hạn 7 ngày; đọc và ghi: Database, Migrations, Auth config; chỉ đọc: Project settings, Advisors, Logs, Data API config; không có quyền xem khóa bí mật) được lưu dạng Bearer trong Network secrets. AI đã đọc được trạng thái project. Một token tạo trước đó bị lộ qua ảnh chụp màn hình: chủ thu hồi và tạo token mới.
- 04/12/2026: Chủ duyệt bản nháp bảng dữ liệu Bước 0 (`docs/schema-buoc0.md`) và quyết 3 điểm: sửa/hủy đơn như đề xuất; kế toán sửa được hạn trả, ngày hẹn trả, thông tin xuất hóa đơn (có nhật ký); bỏ cột hạng ưu tiên.
- 04/12/2026: Chủ cho phép chạy phần 0.4 lên project Supabase thử nghiệm. Đã tạo 17 bảng, 43 luật phân quyền; bộ kiểm thử 63 mục đạt 63/63 trên Supabase, không để lại dữ liệu thử. Báo cáo bảo mật của Supabase có 3 cảnh báo, chờ chủ duyệt cách xử lý.
- 04/12/2026: Chủ duyệt và cho chạy file thứ 4 (`20261204145614_buoc0_bao_mat_hieu_nang.sql`): khóa hàm `rls_auto_enable` với người dùng app, viết lại 3 luật của bảng khách cho nhanh hơn, thêm 8 chỉ mục. Bộ kiểm thử 63/63 đạt ở máy tạm và trên Supabase, không để lại dữ liệu thử. Báo cáo bảo mật chỉ còn 1 cảnh báo cố ý (hàm `marketing_prospects`, để marketing xem khách mà không thấy công nợ).
- 04/12/2026: **Đổi phạm vi phần 0.5:** chỉ tắt tự đăng ký và tạo một tài khoản chủ, vì trước mắt chỉ chủ dùng. Kiểm thử phân quyền bằng tài khoản giả theo vai trò và kiểm thử bởi agent độc lập chuyển sang **cổng trước khi thêm nhân viên đầu tiên** (mục 7).
- 04/12/2026: Phần 0.5 xong. Chủ tự tắt "Allow new users to sign up" (AI đọc lại cài đặt: `disable_signup = true`) và tự tạo tài khoản của mình trên dashboard. AI gán vai trò "chủ" cho tài khoản đó; có 1 dòng nhật ký thay đổi. Supabase hiện có đúng 1 tài khoản. Email chủ không ghi vào repo.
- 04/12/2026: **Tách project dữ liệu thật và dữ liệu giả.** Dữ liệu giả không xóa được (cơ sở dữ liệu chặn xóa), nên project Supabase hiện tại được giữ làm **bản chạy thử lâu dài**, có dữ liệu giả. Dùng nó cho cổng trước khi thêm nhân viên và để thử các bản sửa. Khi nhập dữ liệu thật sẽ tạo project thứ hai "HH86 chính thức" (gói Free cho 2 project), chạy lại các file bảng, **không nạp dữ liệu giả**. Việc tạo project thứ hai sẽ hỏi chủ trước.
- 04/12/2026: Soạn file dữ liệu giả `supabase/seed/buoc0_du_lieu_gia.sql` (15 khách, 60 đơn). Đã thử ở máy tạm. Bộ kiểm thử được chỉnh để chạy được cả khi project đã có dữ liệu giả: 63/63 đạt trên cả cơ sở dữ liệu trống và cơ sở dữ liệu đã nạp. Chờ chủ cho phép nạp lên Supabase.
- 04/12/2026: Chủ cho phép; đã nạp dữ liệu giả lên project chạy thử. Số đếm thực tế trên Supabase: 15 khách, 60 đơn, 55 khoản nợ (12 khoản còn nợ, 6 khoản quá hạn), tổng còn nợ 18.477.925đ (số giả). Bộ kiểm thử 63/63 đạt trên Supabase sau khi nạp, không để lại dữ liệu thử.
- 04/12/2026: Chủ tự dán **khóa công khai** Supabase vào form bảo mật (Network secret của môi trường đám mây, dạng header `apikey`); AI không thấy giá trị. Thử bằng khóa này: đăng ký bằng email lạ bị từ chối (`signup_disabled`); người chưa đăng nhập không đọc được bảng khách, không gọi được danh sách tiềm năng.
- 04/12/2026: Dựng **app cách 2** (trang tĩnh + Supabase) trong thư mục `app/`: màn đăng nhập (không có nút đăng ký), danh sách khách, nhập đơn, thêm khách mới có cảnh báo trùng; cài được lên màn hình chính. Bước đóng gói chặn khóa bí mật. Đã thử:
  - Màn đăng nhập với Supabase thật: sai mật khẩu thì báo lỗi.
  - Các màn sau đăng nhập: giả lập phần đăng nhập, dùng dữ liệu giả lấy từ Supabase.
  - Quyền của app với tài khoản chủ trên Supabase: đọc đủ 10 bảng, tạo khách, tạo đơn 1.000.000đ ra đúng 45.000đ / 1.045.000đ. Mọi thao tác được bỏ đi sau khi thử, dữ liệu giả không đổi.
  - Chưa đưa lên mạng.
- 04/12/2026: Chủ đồng ý đưa app cách 2 lên Cloudflare (dữ liệu giả). Cách làm:
  - Dùng **Cloudflare Workers** gói miễn phí: Cloudflare gửi thẳng file giao diện.
  - Một phần nhỏ (`cloudflare/worker.js`) trả `config.js` từ khóa công khai chủ dán trên trang Cloudflare. Lý do: AI không thấy khóa nên không thể đóng gói khóa vào app.
  - Phần nhỏ này cũng gắn header bảo mật và chỉ trả ra khóa công khai.
  - Token Cloudflare quyền hẹp, có hạn dùng, lưu trong Network secret.
  - Đã thử ở máy tạm qua đúng cấu hình này: đạt.
- 04/12/2026: Chủ tạo tài khoản Cloudflare gói Free, bật xác thực hai bước bằng khóa bảo mật. Chủ tạo token `claude-hh86-deploy`:
  - dùng mẫu Workers, **đã bỏ quyền Zone**, chỉ áp cho 1 tài khoản, hết hạn 11/12/2026;
  - lưu trong Network secret, AI không thấy giá trị.
- 04/12/2026: Đã đưa app cách 2 lên Cloudflare Workers (tên `hh86-app`, địa chỉ `….workers.dev`). Địa chỉ không ghi vào repo vì có chứa tên chủ.
  - Bước tải file riêng của Cloudflare bị proxy của môi trường đám mây chặn, nên các file giao diện được gói vào worker (`cloudflare/gen-assets.mjs`).
  - Chờ chủ dán khóa công khai lên Cloudflare và thử trên điện thoại.
- 04/12/2026: Chủ dán khóa công khai lên Cloudflare (loại Secret) và **đăng nhập được app trên mạng**. Chủ yêu cầu phần công nợ, thanh toán, lịch sử đơn; đã ghi ở Bước 2. Chủ chọn **làm xong Bước 0 trước** (sao lưu/khôi phục, so sánh hai cách chạy app).
- 04/12/2026: Chủ xác nhận khách KH-0001 và đơn #81 (do chủ thêm khi thử app) là **tên tự đặt**, không phải khách thật.
- 04/12/2026: **Thử sao lưu và khôi phục lần đầu (dữ liệu giả): đạt.**
  - Sao lưu bằng `supabase/sao-luu/sao_luu.py`, khôi phục vào một cơ sở dữ liệu mới ở máy tạm.
  - Đủ 17/17 bảng khớp cả số dòng lẫn mã băm nội dung.
  - Số tổng khớp đúng: 16 khách, 61 đơn, 55 khoản nợ, tổng còn nợ 18.477.925đ, tổng đã thu 60.609.925đ (số giả).
  - Bộ kiểm thử 63/63 đạt trên bản khôi phục.
  - Đã ghi vào bảng nhật ký sao lưu (dòng số 1, kết quả "khớp").
  - Hai lỗi của script phát hiện trong lần thử đầu đã sửa: thứ tự sắp xếp chữ khác nhau giữa hai máy; số 29.000 bị viết thành 29.
- 04/12/2026: **Dựng xong cách 1 (Next.js + OpenNext) để so sánh, thư mục `cach1-nextjs/`.** Có cùng 2 màn hình, dùng chung phần tính toán và chữ với cách 2.
  - Thử ở máy với Supabase giả: đăng nhập, danh sách, tìm kiếm, thẻ khách, nhập đơn, lưu đơn, cảnh báo khách trùng, thêm khách, đăng xuất đều đạt. Mở mỗi màn hình 50 lần: 0 lỗi.
  - Thử với Supabase thật: báo đúng khi sai mật khẩu. Không thấy khóa nào trong dữ liệu gửi về trình duyệt.
  - Chưa đưa lên Cloudflare: bộ lọc mạng của máy làm việc chặn bước tải file giao diện của OpenNext. Bảng so sánh đã trình chủ; chờ chủ chốt giữ một cách.
- 04/12/2026: **Chủ chốt giữ cách 2 (trang tĩnh + Supabase, chạy trên Cloudflare Workers).** Lý do: cả hai cách đều đạt về bảo mật và chạy đúng; cách 2 ít phần cần bảo trì hơn hẳn và nhẹ hơn.
  - Đo cách 2 trên mạng, 50 lần mỗi màn hình, mỗi lần là một trình duyệt mới không có bộ nhớ đệm. File giao diện tải thật từ Cloudflare; dữ liệu Supabase được giả lập vì chưa dùng mật khẩu của chủ. Kết quả: danh sách khách **0/50 lỗi** (trung vị 422 ms, chậm nhất 1.533 ms); nhập đơn **0/50 lỗi**. Đo từ máy làm việc trên đám mây, không phải điện thoại.
  - Supabase thật, 50 lần gọi phần đăng nhập công khai: **0/50 lỗi** (trung vị 0,91 giây, cũng đo từ máy làm việc).
  - Tốc độ trên 4G: chủ tự thử trên điện thoại rồi báo lại. Hiện ghi N/A.
  - Đã xóa code cách 1 (`cach1-nextjs/`) khỏi nhánh làm việc. Code còn trong lịch sử, ở commit 3dbc93c.
- 04/12/2026: Thêm **bước tự quét khóa bí mật trước mỗi lần commit** (`scripts/kiem_khoa.mjs`, chạy qua `.githooks/pre-commit`). Đã thử: chặn đúng một khóa giả. Quét toàn repo và toàn bộ lịch sử commit: không có khóa nào. Mỗi máy mới cần bật một lần bằng lệnh `git config core.hooksPath .githooks`.
- 04/12/2026: **Chủ chốt đóng Bước 0.** Các điểm kiểm tra đã đạt:
  - Không có khóa bí mật trên GitHub, và có bước tự quét.
  - Đăng nhập được, không tự đăng ký được (đã thử, bị từ chối), người chưa đăng nhập không đọc được dữ liệu.
  - 63/63 mục kiểm thử đạt.
  - Khôi phục sao lưu khớp đúng.
  - Đã chọn cách 2 và xóa cách 1.
- **Còn mở, chuyển thành điều kiện trước khi nhập dữ liệu thật ở Bước 1** (giữ nguyên quy tắc "chưa đạt thì chưa nhập dữ liệu thật"):
  - ~~Chủ tự đọc giá và điều khoản chính thức của Cloudflare gói miễn phí (mục 2.2.1 của Self-Serve Subscription Agreement) và của Supabase gói miễn phí, rồi ghi ngày kiểm vào mục 1.3.~~ **Xong 21/12/2026** (chủ báo, ghi ở mục 1.3).
  - ~~Kết quả thử 4G trên điện thoại của chủ: hiện N/A.~~ **Xong 21/12/2026:** chủ đã thử trên 4G.
  - ~~Chủ xác nhận đã cài được app lên màn hình chính của điện thoại.~~ **Xong 21/12/2026:** chủ đã cài.
- 04/12/2026: Chủ chốt phạm vi tồn kho (mục "Giai đoạn sau"). App này chỉ làm **kho thành phẩm**, sau mốc kiểm tra 2 tuần. Quy tắc: xuất tự trừ theo đơn đã giao; xuất khác (hỏng, biếu tặng, hàng mẫu) phải có lý do; tồn chỉ tự tính; kiểm kê lệch thì ghi dòng điều chỉnh; tồn không đủ chỉ cảnh báo nhẹ, không chặn bán. **Kho nguyên liệu làm app riêng, ngoài dự án này.** Chưa viết code, chưa thêm màn hình.
- 04/12/2026: Chủ duyệt **sao lưu tự động hằng ngày vào Google Drive riêng** ("làm luôn").
  - Đã chạy lên project chạy thử file `20261204190000_sao_luu_tu_dong.sql`. File này thêm 3 hàm, chỉ khóa bí mật gọi được; đã thử: khóa công khai gọi vào bị chặn (lỗi 401).
  - Thử ở máy tạm: file do hàm xuất ra khôi phục khớp **17/17 bảng**. Dấu vân tay của hàm trùng với của `sao_luu.py`.
  - Đoạn chạy Apps Script đã thử với Google giả lập.
- 05/12/2026: **Sao lưu tự động đã chạy thật.**
  - Chủ đã tạo khóa `sao_luu_apps_script`, dán vào Apps Script (dự án "HH86 Food sao lưu"), cấp quyền, rồi chạy tay lần đầu lúc 10:00.
  - Lần chạy đầu tạo file `HH86-sao-luu-2026-12-05-1000.json` trên Drive. Supabase ghi dòng nhật ký số 2 với số tổng khớp: 16 khách, 61 đơn, 55 khoản nợ, còn nợ 18.477.925đ, đã thu 60.609.925đ (số giả).
  - Đã đặt lịch chạy mỗi ngày 2–3 giờ sáng (1 lịch, hàm `saoLuuHangNgay`).
  - Việc tiếp theo: sáng 06/12 kiểm tra nhật ký sao lưu có dòng mới không. Theo mục 6, mỗi tháng thử khôi phục một lần.
- 05/12/2026: **Chủ chốt thứ tự mới: làm xong bản hoàn chỉnh rồi mới tạo "HH86 chính thức" và chuyển dữ liệu.**
  - Bản hoàn chỉnh **chỉ gồm 5 việc** chủ yêu cầu ngày 04/12 (mục Bước 2):
    1. Ô "Đã giao luôn" và ô "Khách đã trả ngay" trên màn Nhập đơn.
    2. Nút "Đã giao".
    3. Nút "Khách đã trả".
    4. Lịch sử đơn và số liệu từng khách (kg/tháng, thường trả sau bao nhiêu ngày).
    5. Phiếu giao hàng.
  - Màn Hôm nay (nhắc nợ, tái mua), giao thiếu/trả hàng, đối chiếu tuần và bộ đếm doanh thu vẫn làm sau, trên dữ liệu thật, theo Bước 1–2.
  - **Phiếu giao hàng:** app hiện phiếu gọn trên màn hình, chủ chụp ảnh gửi Zalo. Không có đường link công khai nào.
  - Cách làm: sửa bản mẫu bấm thử → chủ duyệt → làm thật trên project chạy thử → kiểm tra → tạo "HH86 chính thức".
- 05/12/2026: **Thêm việc thứ 6 vào bản hoàn chỉnh: màn Báo cáo tổng hợp, phần Giao** (chủ yêu cầu).
  - Chọn kỳ xem: ngày, tuần (thứ Hai đến Chủ nhật), tháng, quý, năm; có nút lùi/tiến kỳ.
  - Tổng số kg đã giao và số đơn đã giao trong kỳ, tính từ các đơn đã giao.
  - Xếp hạng khách theo số kg đã lấy, nhiều nhất lên đầu.
  - Xếp hạng sản phẩm theo số kg bán được, loại bán chạy nhất lên đầu.
  - **Phần Nhập** (thành phẩm nhập kho) nằm cạnh để so với số đã giao, nhưng làm cùng kho thành phẩm sau mốc kiểm tra 2 tuần. Trước đó cột Nhập ghi N/A.
  - Không cần thêm bảng dữ liệu cho phần Giao.
- 05/12/2026: **Ghi chi phí cước khi HH86 chịu** (chủ yêu cầu, để tính lời lãi). Thuộc bản hoàn chỉnh.
  - Màn Nhập đơn: chọn "HH86 chịu" thì hiện ô "Chi phí cước HH86 chịu (đ)", số nguyên đồng. Chọn bên khác thì ô ẩn và xóa số đã nhập.
  - Tiền cước là chi phí nội bộ: hiện trong lịch sử đơn của hồ sơ khách, **không in lên phiếu giao** gửi khách.
  - Báo cáo tổng hợp có dòng tổng "Cước HH86 chịu" trong kỳ.
  - Cần thêm cột `shipping_cost` (số nguyên đồng, không âm, chỉ có khi HH86 chịu) vào bảng đơn. Đây là thay đổi bảng, làm cùng cột giờ xác nhận giao.
  - Tính lời lãi đầy đủ (tiền hàng − giá vốn − cước) để vào báo cáo sau, vì cần dữ liệu giá vốn thật.
- 05/12/2026: **Chủ duyệt và chốt bản mẫu v3** (bản mẫu v2 cộng màn Báo cáo tổng hợp và ô chi phí cước). **Không thêm tính năng mới vào bản hoàn chỉnh.** Ý mới nảy ra thì ghi vào danh sách "Bước sau" (mục 7, phần Giai đoạn sau).
  - Thứ tự làm thật trên project chạy thử:
    1. Commit, báo mã commit.
    2. Thêm vào bảng đơn: giờ và người xác nhận giao, chi phí cước.
    3. Làm các màn thật theo bản mẫu đã chốt.
  - **Chưa tạo "HH86 chính thức".**
  - **Chưa làm:** tự sao lưu mỗi ngày vào Google Drive riêng của chủ. Việc này là chạy tự động và cấp quyền, sẽ hỏi chủ trước Bước 1.
- 05/12/2026: **Xong việc 2 và 3 trên project chạy thử** (chỉ dữ liệu giả).
  - Việc 2: bảng đơn có thêm giờ giao, người xác nhận giao (máy chủ tự ghi lúc đơn chuyển sang Đã giao, không ai gõ tay được) và chi phí cước HH86 chịu (chỉ khi HH86 chịu cước; không âm; sau khi giao chỉ chủ hoặc kế toán sửa được, có nhật ký). 55 đơn đã giao cũ được điền giờ giao lấy từ nhật ký thay đổi. Kiểm thử 72/72 đạt.
  - Việc 3: app thật có đủ 7 phần của bản mẫu v3: ô tích "Đã giao luôn", "Khách đã trả ngay"; nút "Đã giao" bấm 2 lần; nút "Khách đã trả"; hồ sơ khách (lịch sử đơn, lịch sử trả tiền, số liệu); phiếu giao hàng; tab Báo cáo (phần Giao); ô chi phí cước.
  - **Chưa đưa bản mới lên mạng (Cloudflare).** Chờ chủ đồng ý (quy tắc 9).
- 05/12/2026: **Chủ chọn cách trừ tiền khách trả** (cách b).
  - "Khách đã trả ngay": tiền trừ vào chính đơn đó trước.
  - Trả dư: phần dư tự trừ vào nợ cũ của khách, khoản nợ cũ nhất trước (như cách "Khách đã trả").
  - Khách không còn nợ mà vẫn trả dư: phần dư ghi thành **tiền trả trước** của khách, không mất; khi khách có khoản nợ mới thì tự trừ vào.
  - Tiền cọc (cỗ/tiệc) vẫn để riêng, không tự trừ.
  - Màn nhập đơn: tích "Khách đã trả ngay" thì hiện ô số tiền, điền sẵn bằng tổng đơn, sửa được. Màn "Khách đã trả" cho nhập số lớn hơn số nợ, có báo phần dư.
  - Chủ đồng ý đưa bản mới lên Cloudflare (hh86-app), dữ liệu giả. **Đã đưa lên 05/12/2026**, chạy thử trên mạng không lỗi. Kiểm thử máy chủ 80/80 đạt ở máy tạm và trên project chạy thử.

- 05/12/2026: **Chủ duyệt làm bản mẫu v4: thêm các màn Bước 1–2 còn thiếu** (cách A, chỉ dữ liệu giả, chỉ ở bản mẫu).
  - Làm:
    - màn Hôm nay (nợ cần nhắc, đến kỳ mua lại, lâu chưa mua, đơn cần giao, việc hóa đơn điện tử);
    - nút Đã nhắc và Hẹn ngày trả, có nhật ký nhắc nợ;
    - sửa, hủy đơn chưa giao; ghi điều chỉnh (giao thiếu, giao nhầm, trả hàng);
    - màn Công nợ;
    - sửa chu kỳ mua lại của khách và của nhóm;
    - sửa thông tin khách;
    - ghi tiền cọc;
    - chọn tay khoản nợ khi ghi thu;
    - bộ đếm doanh thu năm;
    - màn Đối chiếu theo tuần;
    - Cài đặt (sản phẩm, bảng giá, nhóm khách, tỉ lệ, mốc doanh thu);
    - bấm vào con số thì thấy các giao dịch tạo nên nó.
  - Để dành:
    - xác nhận khoản thu chờ xác nhận, duyệt tỉ lệ do bán hàng đề xuất: làm ở cổng trước khi thêm nhân viên đầu tiên;
    - lời hứa và bước tiếp theo: Bước 3;
    - máy tính cỗ/tiệc: Bước 6.
  - Chưa đổi bảng dữ liệu thật, chưa tạo "HH86 chính thức". Khi làm thật, cần thêm bảng "lần nhắc nợ" (mục 3 đã ghi), sẽ báo chủ trước.

- 05/12/2026: **Chủ chọn cách tối ưu màn Hôm nay khi đông khách** (cách A, làm vào bản mẫu, dữ liệu giả).
  - Làm:
    - chỉ hiện các việc gấp nhất (mặc định 10), có nút "Xem thêm";
    - dòng gọn có sẵn nút Gọi và Đã nhắc, các nút khác hiện khi mở dòng;
    - khách vừa nhắc tạm ẩn 2 ngày, chỉnh được trong Cài đặt, có dòng "Đang ẩn N khách đã nhắc";
    - thêm khoảng 150 khách giả vào bản mẫu để thử khi đông khách.
  - Thêm (chủ nhắn trong lúc đang làm): hai con số đầu màn Hôm nay, "Cần thu hôm nay" và "Khách cần gọi hôm nay", bấm vào để xem danh sách (cách tính ghi ở mục 4).
  - Để sau: thu gọn từng nhóm; lọc theo khu vực hoặc người phụ trách (gắn với cổng phân quyền).
  - Chưa đổi dữ liệu thật.

- 05/12/2026: **Chủ chọn thứ tự đưa các màn của bản mẫu v4.1 vào app thật** (cách A). Chủ duyệt bản mẫu v4.1 xong mới bắt đầu.
  - Thứ tự:
    1. Màn Hôm nay, với nút Đã nhắc, Hẹn ngày và **Ghi phản hồi** (gồm các con số đầu màn, dòng gọn, tạm ẩn khách vừa nhắc). Thêm 05/12/2026: Ghi phản hồi gộp vào phần này.
    2. Sửa, hủy đơn chưa giao; ghi điều chỉnh (giao thiếu, giao nhầm, trả hàng).
    3. Tiền cọc; chọn đơn khi ghi thu.
    4. Đối chiếu theo tuần; Cài đặt.
  - Mỗi phần là một bước riêng: giải thích trước, commit điểm lưu trước khi đổi bảng và báo mã commit, có kiểm thử máy chủ, đưa lên bản chạy thử (dữ liệu giả), báo danh sách "Kiểm tra", chờ chủ xác nhận rồi mới sang phần sau.
  - Chưa làm gì trên app thật cho tới khi chủ duyệt bản mẫu v4.1.

- 05/12/2026: **Chủ xác nhận giữ quy tắc**: khách đã hẹn trả vào ngày sau nhưng lâu chưa mua vẫn hiện ở Hôm nay với lý do "lâu chưa mua". **Thêm "Tổng công nợ" lên đầu màn Hôm nay** để chủ theo dõi ngày trả của từng khách (cách tính ở mục 4). Bản mẫu v4.2, dữ liệu giả.

- 05/12/2026: **Chủ chốt nhóm khách cần gọi, khách mới, ghi phản hồi và kịch bản.** Bản mẫu v5 là lượt chỉnh bản mẫu cuối cùng trước khi làm thật.
  - "Khách cần gọi hôm nay" tách 3 nhóm, mỗi nhóm một số riêng, bấm vào thì xem danh sách:
    - Khách công nợ;
    - Khách đến thời điểm mua (gồm cả lâu chưa mua);
    - Khách mới cần chăm.
  - **Khách mới gồm cả khách tiềm năng và khách mua lần đầu**, chung một danh sách khách, chia giai đoạn: Tiềm năng (chưa mua) → Mua lần đầu (1 đơn đã giao) → Khách quen (từ 2 đơn).
    - Lưu thêm: nguồn, nhu cầu, sản phẩm quan tâm, người phụ trách, ngày gọi lại.
    - Khách tiềm năng: gọi theo ngày gọi lại do người gọi chọn.
    - **Lịch chăm khách mua lần đầu mặc định: ngày 1, 7, 30** sau ngày giao đơn đầu, sửa được trong Cài đặt.
  - **Ghi phản hồi mỗi lần gọi**:
    - Nút "Đã nhắc" vẫn là một chạm.
    - Nút "Ghi phản hồi" ghi: nhóm, loại câu trả lời, lời khách nói, bước tiếp theo, ngày gọi lại.
  - **Kịch bản theo nhóm**:
    - Mỗi dòng có dạng "Khách nói… → Mình trả lời…".
    - Loại câu trả lời lấy từ chính danh sách kịch bản, có thêm "Khác".
    - Chọn loại nào thì hiện gợi ý trả lời của loại đó.
    - AI soạn bản nháp mẫu (dữ liệu giả), chủ sửa và duyệt.
  - **Màn Phân tích**: đếm loại câu trả lời theo nhóm, bấm vào để xem các ghi chú.
  - AI tự phân loại ghi chú và gợi ý kịch bản: để sau Bước 4 (cần duyệt chính sách dữ liệu và trần chi phí).
  - **Thứ tự trên app thật:**
    - "Ghi phản hồi" gộp vào phần 1. Bảng "lần liên hệ" thiết kế một lần, có sẵn các cột: nhóm, loại câu trả lời, lời khách nói, bước tiếp theo, ngày gọi lại.
    - Khách mới, lịch chăm, kịch bản, màn Phân tích: làm **sau mốc kiểm tra 2 tuần**.
  - Ghi chú lời khách là thông tin nội bộ nhạy cảm: chỉ nằm trong app có phân quyền, không đưa vào tài liệu chung. Kịch bản không chứa tên hay số điện thoại khách thật.

- 05/12/2026: **Đã làm bản mẫu v5** (dữ liệu giả, đăng lên link riêng tư cũ). Các chi tiết AI tự đặt, chờ chủ xác nhận khi duyệt:
  - Vị trí trong thứ tự mức gấp: đơn cần giao → **hẹn gọi lại → khách mới cần chăm** → đến kỳ mua lại → lâu chưa mua.
  - Giai đoạn khách tự tính theo số đơn đã giao (0 / 1 / từ 2 đơn), không chọn tay.
  - Mốc chăm quá 14 ngày mà chưa gọi thì coi là "đã lỡ", không hiện ở Hôm nay nữa (vẫn thấy trong hồ sơ).
  - Ghi phản hồi có ngày gọi lại: hôm nay khách nằm ở "Đã làm hôm nay", từ hôm sau ẩn tới ngày gọi lại. Kiểu trả lời "Hẹn ngày trả" thì ghi luôn ngày khách hẹn trả.
  - Kịch bản không xóa, chỉ ẩn, để số liệu cũ ở màn Phân tích vẫn giữ.
  - Khách tiềm năng có tên hoặc số điện thoại giống khách đã có thì cảnh báo, phải bấm Lưu lần nữa.

- 05/12/2026: **Chủ đồng ý 4 chi tiết AI tự đặt trong v5** (thứ tự mức gấp, giai đoạn tự tính, mốc quá 14 ngày là đã lỡ, kịch bản chỉ ẩn không xóa). **Bản mẫu v5.1** thêm:
  - Ở Hôm nay có dòng "Đã lỡ lịch chăm: N khách". Bấm vào thì xem danh sách. Gọi muộn rồi bấm "Đã gọi mốc" hoặc Ghi phản hồi thì mốc được ghi là đã gọi, khách ra khỏi danh sách.
  - Ô tìm kiếm ở màn Khách hàng và màn Nhập đơn:
    - tìm theo tên, tên cửa hàng, mã, số điện thoại (có hoặc không có dấu cách), khu vực, nơi giao, tên xuất hóa đơn;
    - gõ không dấu, chữ hoa hay chữ thường đều ra;
    - gõ nhiều từ thì khách phải có đủ các từ.
  - Bộ lọc nhanh ở màn Khách hàng: Đang nợ, Quá hạn, Lâu chưa mua. Dùng chung được với lọc giai đoạn và lọc nhóm.

- 05/12/2026: **Chủ duyệt bản mẫu v5.1, sửa quy tắc Cỗ/tiệc và bổ sung lịch sử liên hệ.** Làm ở bản mẫu v5.2, dữ liệu giả.
  - **Cỗ/tiệc KHÔNG bỏ lịch chăm.** Lý do: chủ cỗ là người quyết định thực đơn và giới thiệu cho cả khu vực; mùa cỗ cưới dồn vào tháng 9 đến 12 âm lịch.
    - Lịch riêng, tính từ **ngày đám**:
      - trước đám (mặc định 3 ngày): xác nhận thực đơn, số mâm, giờ giao, cọc;
      - sau đám (mặc định 1 ngày): hỏi cỗ có ổn không, bà con góp ý gì;
      - sau đám khoảng 7 ngày: xin giới thiệu;
      - **mỗi năm một lần** nhắc gọi lại chủ cỗ cũ trước mùa cỗ, vào ngày chủ tự đặt trong Cài đặt (dd/mm dương lịch, không dùng lịch âm). Ngày 01/12 trong bản mẫu là ngày giả để thử.
    - Chủ cỗ cũ là khách Cỗ/tiệc đã có đám trước ngày nhắc năm đó. Khách đã có đám sắp tới sau ngày nhắc thì không nhắc nữa.
    - Nhóm Cỗ/tiệc không dùng lịch ngày 1/7/30 của khách thường.
    - Số "đã lỡ" tính theo đúng lịch của từng nhóm. Riêng mốc trước đám: lỡ khi đã qua ngày đám.
  - **Lưu thêm:**
    - ngày đám;
    - người giới thiệu: chọn khách có sẵn, hoặc gõ tên người ngoài danh sách. Hồ sơ người giới thiệu có dòng "Đã giới thiệu: …".
  - **Kiểm tra lịch sử liên hệ** (05/12/2026):
    - Đã có từ v5: lời khách nói, bước tiếp theo, ngày gọi lại, người gọi, giờ gọi.
    - Còn thiếu, đã bổ sung:
      - ngày liên hệ đầu tiên;
      - kênh của mỗi lần liên hệ: Gọi, Zalo, Facebook, Tại cửa hàng. Nút "Đã nhắc" ghi là Gọi;
      - kết quả với khách tiềm năng: Mua / Chưa mua / Không mua, kèm lý do bắt buộc;
      - số lần liên hệ và số cuộc đã gọi, đếm theo từng kênh.
    - **Khách không mua chỉ đổi trạng thái** thành "Không mua", không xóa, mở lại được, có nhật ký. Chọn kết quả "Mua" thì mở luôn màn nhập đơn.
  - **Nguồn khách chỉ có 5 lựa chọn:** Đến cửa hàng, Facebook, Zalo, Người quen giới thiệu, Khác (Khác thì ghi rõ).
  - **Nút xuất danh sách khách tiềm năng ra Excel** (file CSV, mở bằng Excel). Gồm khách Tiềm năng và Không mua, các cột: mã, tên, số điện thoại, nhóm, khu vực, nguồn, người giới thiệu, nhu cầu, sản phẩm quan tâm, người phụ trách, trạng thái, lý do không mua, liên hệ lần đầu, liên hệ gần nhất, số lần liên hệ, số cuộc gọi, kênh gần nhất, câu trả lời gần nhất, ngày gọi lại, ngày đám.
    - Khi làm thật: **chỉ chủ được xuất**, vì file có số điện thoại khách (thông tin nhạy cảm). File xuất không đưa vào tài liệu chung.
  - Khi làm thật, bảng "lần liên hệ" (phần 1) có thêm cột kênh và kết quả; bảng khách có thêm ngày liên hệ đầu, trạng thái không mua và lý do, người giới thiệu, ngày đám. Sẽ báo chủ trước khi đổi bảng.

- 05/12/2026: **Chủ duyệt bản mẫu v5.2, thêm chia nhóm danh sách và tổng hợp theo tuần, tháng.** Làm ở bản mẫu v5.3, dữ liệu giả. Mục đích: không để sót khách.
  - **Danh sách dài thì chia nhóm.** Áp dụng khi bấm vào các số: Cần thu hôm nay, Khách cần gọi, Tổng công nợ, Đã lỡ.
    - Đầu danh sách có hàng nút nhóm, mỗi nút ghi số khách; bấm một nút thì chỉ xem nhóm đó. Nút "Tất cả" xem hết, chia từng đoạn có tiêu đề (số khách, tổng tiền).
    - Ô "Xếp theo" đổi cách chia: Nhóm việc / hạn (Khách công nợ, Đến thời điểm mua, Khách mới; hoặc hẹn trả hôm nay, quá hạn đến 7 / đến 30 / trên 30 ngày; hoặc quá hạn, đến hạn hôm nay, trong 7 ngày, sau đó), Nhóm khách (Đại lý, Nhà hàng, …), Người phụ trách.
  - **Màn "Tổng hợp xử lý khách"** (Thêm → Tổng hợp xử lý khách), chọn Tuần hoặc Tháng, lùi về kỳ trước được.
    - **Đã xử lý** = số khách có ít nhất một lần liên hệ (Đã nhắc hoặc Ghi phản hồi) trong kỳ, tính riêng 3 nhóm và gộp chung. Mỗi khách chỉ đếm một lần dù gọi nhiều lần; số lần liên hệ ghi ở dòng nhỏ.
    - **Còn tồn / Chuyển sang kỳ sau** = việc còn trong danh sách Hôm nay chưa làm, cộng khách đã lỡ lịch chăm. Không tính việc giao hàng. Ghi rõ số khách chờ quá 7 ngày. Bấm vào để xem danh sách, khách chờ lâu nhất lên đầu.
    - Thêm vài số trong kỳ: số khách đã trả tiền và tổng tiền; số khách quen có đơn; số khách mua đơn đầu tiên; số khách tiềm năng báo không mua.
    - Màn Hôm nay có dòng "Tuần này: đã xử lý X khách · còn tồn Y khách", bấm vào mở màn tổng hợp.
  - **Giới hạn của bản mẫu:** kỳ đã qua chỉ xem được số đã xử lý; số tồn của kỳ cũ ghi **N/A**, vì bản mẫu không lưu lại danh sách tồn từng ngày.
    - Khi làm thật, muốn xem số tồn của kỳ cũ thì cần thêm một bảng lưu ảnh chụp danh sách tồn cuối mỗi ngày, và một lịch chạy tự động hằng đêm. Đây là đổi bảng và lịch chạy tự động, nên **phải hỏi chủ trước**. Chưa làm.

- 05/12/2026: **Chủ duyệt v5.3, thêm báo cáo khách tiềm năng và thông tin khách.** Làm ở bản mẫu v5.4, dữ liệu giả. Lý do: prompt ban đầu đã nêu các nhóm khách sỉ (cỗ cưới/tiệc, nhà hàng, cửa hàng, chợ hải sản) và tab "Khách tiềm năng" của Sổ có cột "Nhóm / công việc", nhưng bản mẫu chưa thể hiện rõ.
  - **Lưu thêm cho mọi khách:** nghề nghiệp / công việc (chữ tự do, ví dụ "bán quầy hải sản ở chợ", "nấu cỗ thuê") và địa chỉ cụ thể. Khu vực vẫn giữ riêng. Nhập ở ô Thêm khách tiềm năng và Sửa thông tin; sửa có nhật ký. Tìm kiếm tìm được theo nghề nghiệp và địa chỉ.
  - **Màn "Báo cáo khách tiềm năng"** (Thêm → Báo cáo khách tiềm năng):
    - Gồm mọi khách vào từ đầu mối (có ngày liên hệ đầu tiên), chia 3 trạng thái: Đang theo, Đã mua, Không mua. Lọc 30 ngày / 90 ngày / Tất cả theo ngày liên hệ đầu tiên.
    - Bảng **Theo nguồn** và bảng **Theo nhóm khách** (Cỗ/tiệc, Chợ hải sản, Nhà hàng, …): số khách, đã mua, đang theo, không mua, tỉ lệ mua. Bấm một dòng thì danh sách bên dưới lọc theo dòng đó.
    - Danh sách khách chia nhóm (Xếp theo: Nhóm khách, Nguồn, Trạng thái, Người phụ trách). Mỗi khách ghi: số điện thoại, nghề nghiệp, địa chỉ, nguồn và người giới thiệu, ngày liên hệ đầu, nhu cầu, lần trao đổi gần nhất (ngày, kênh, lời khách nói, ghi chú, tổng số lần), bước tiếp theo hoặc lý do không mua. Ô trống ghi rõ "Chưa ghi…" / N/A. Bấm tên để xem toàn bộ lịch sử trao đổi.
    - Có nút Thêm khách tiềm năng và Xuất Excel ngay trên màn.
  - **File Excel** thêm 3 cột: Nghề nghiệp, Địa chỉ, Ghi chú trao đổi gần nhất.
  - Khi làm thật: bảng khách thêm cột nghề nghiệp và địa chỉ (đổi bảng, sẽ báo chủ trước). Nhân viên chỉ thấy khách mình phụ trách; chỉ chủ được xuất file. Báo cáo này không đưa vào tài liệu chung vì có số điện thoại khách.

- 05/12/2026: **Chủ hỏi 4 điều kiện để sau này thêm kho thành phẩm mà không sửa bảng đơn.** Đã đối chiếu với bảng thật: cả 4 điều làm được, không cần chừa thêm gì ở phần 1. Chi tiết ở mục 3.3. Kho vẫn để giai đoạn sau, chưa làm.

- 05/12/2026: **Chủ chốt 2 quy tắc cho kho thành phẩm (làm ở giai đoạn sau):** (1) hàng khách trả lại mặc định nhập lại kho để bán tiếp, nhận trả/đổi trong 1 tháng kể từ ngày giao, quá hạn thì chỉ chủ duyệt; (2) kho không đủ vẫn cho giao, tồn được âm kèm cảnh báo để chủ kiểm đếm lại. Quy tắc 1 tháng áp dụng luôn cho điều chỉnh "trả hàng" khi làm phần 2 (sửa, hủy đơn, điều chỉnh). Chi tiết ở mục 3.3.

- 05/12/2026: **Chủ duyệt bản mẫu v5.4.** Kết thúc phần bản mẫu. Bước tiếp: phần 1 trên app thật (Hôm nay với Đã nhắc, Hẹn ngày, Ghi phản hồi). Trước khi đổi bảng, giải thích các bảng và cột sẽ thêm và chờ chủ đồng ý.

- 05/12/2026: **Phần 1 chọn cách (A):** chỉ thêm bảng "lần liên hệ" và ô "số ngày tạm ẩn" trong Cài đặt. Các cột mới của bảng khách (nghề nghiệp, địa chỉ, người giới thiệu, ngày đám, ngày liên hệ đầu, trạng thái không mua) để tới phần khách mới, sau mốc kiểm tra 2 tuần.
- 05/12/2026: **Bản mẫu v5.5:** Báo cáo khách tiềm năng ghi rõ "Phát sinh khách" (ngày liên hệ đầu tiên) và "Gọi lại gần nhất" (ngày, cách đây bao nhiêu ngày; chưa gọi thì ghi "Chưa gọi lại lần nào"). Thêm cách sắp xếp "Lâu chưa gọi lại" để khách chưa gọi hoặc gọi lâu nhất lên đầu. File Excel thêm cột "Số ngày từ lần gọi gần nhất".

- 05/12/2026: **Phần 1 đã làm trên bản chạy thử (dữ liệu giả), chờ chủ kiểm tra.** Điểm lưu trước khi đổi bảng: commit `f83844f`.
  - **Bảng mới `contacts` (lần liên hệ).** Mỗi lần bấm Đã nhắc, Hẹn ngày, Ghi phản hồi là một dòng. Các cột:
    - khách, giờ liên hệ (máy chủ tự ghi, không ghi lùi được), người ghi (máy chủ tự ghi);
    - nhóm việc (công nợ / đến thời điểm mua / khách mới cần chăm), loại thao tác, kênh (gọi, Zalo, Facebook, tại cửa hàng);
    - loại câu trả lời, lời khách nói, bước tiếp theo, ngày hẹn gọi lại, ngày khách hẹn trả (chỉ nhóm công nợ);
    - kết quả với khách tiềm năng (chưa mua / mua / không mua, không mua bắt buộc lý do), mốc chăm (để trống, dùng sau mốc 2 tuần).
    - Không ai sửa, không ai xóa, kể cả chủ. Ghi sai thì ghi thêm dòng mới. Mọi lần ghi vào nhật ký.
    - Quyền: chủ xem và ghi tất cả; kế toán xem tất cả, chỉ ghi nhóm công nợ; bán hàng chỉ xem và ghi khách mình phụ trách; marketing và người chưa đăng nhập không xem, không ghi.
  - **Cột mới `settings.hide_days`**: số ngày tạm ẩn khách vừa nhắc, mặc định 2, chỉ chủ sửa (ô ở cuối màn Hôm nay, chỉ chủ thấy).
  - **Thay đổi so với lời giải thích trước (05/12/2026):** ngày khách hẹn trả **chỉ lưu trong bảng lần liên hệ, không ghi vào ô "ngày hẹn trả" của bảng công nợ**. Lý do: bảng công nợ chỉ cho chủ và kế toán sửa; để nhân viên ghi được hẹn trả mà không mở quyền sửa bảng công nợ, giữ ngày hẹn ở bảng lần liên hệ. Màn Hôm nay đọc ngày hẹn từ lần liên hệ gần nhất có hẹn trả. Ít đụng bảng cũ hơn.
  - **Màn Hôm nay** (tab đầu tiên, mở app là vào thẳng): 3 nhóm có số đếm; mỗi khách hiện một lần theo việc gấp nhất (hẹn trả đã tới ngày → quá hạn → đến hạn hôm nay → hẹn gọi lại → khách tiềm năng chưa gọi → đến kỳ mua lại → lâu chưa mua). Dòng gọn có nút Gọi và Đã nhắc; bấm dòng hiện Hẹn ngày, Ghi phản hồi, Xem hồ sơ. Khách vừa liên hệ tạm ẩn theo số ngày cài đặt, có dòng "Đang ẩn N khách", bấm xem được. Khách hẹn trả ngày sau thì không bị nhắc nợ tới ngày hẹn; nếu lâu chưa mua thì vẫn hiện ở nhóm mua (quy tắc v4.2). Khách tiềm năng "Không mua" rời danh sách gọi nhưng vẫn còn trong danh sách khách. Chọn "Mua" thì mở màn nhập đơn.
  - Hồ sơ khách có thêm "Lịch sử liên hệ".
  - **Cần chủ duyệt trước khi có dữ liệu thật — sao lưu:** bảng `contacts` chưa có trong bản sao lưu hằng đêm. Muốn thêm thì phải sửa hàm xuất trên Supabase và file Apps Script chủ đang chạy (đang kiểm đúng 17 bảng, sẽ thành 18). Đây là thay đổi hệ thống đang chạy và lịch tự động, nên chưa làm. Trên bản chạy thử chỉ có dữ liệu giả nên chưa mất gì.

- 05/12/2026: **Chủ xác nhận phần 1 đạt** trên bản chạy thử (commit `832b07f`). Bước tiếp: phần 2 (sửa, hủy đơn chưa giao; điều chỉnh đơn đã giao). Giải thích bảng và chờ chủ chọn trước khi làm.
- 05/12/2026: **Phần 2: chủ chọn 1A, 2B, 3A, sao lưu: có.**
  - **1A:** bỏ một sản phẩm khỏi đơn chưa giao thì ghi "đã bỏ" (giữ lại để xem, không xóa, không tính tiền, không giao). Đã bỏ thì không mở lại; muốn có lại thì thêm dòng mới.
  - **2B:** "trong 1 tháng" = đúng 30 ngày kể từ **ngày thực giao** (giờ máy chủ ghi lúc bấm Đã giao, không ai sửa được). Ngày thứ 30 vẫn trong hạn, từ ngày 31 là quá hạn. Đơn cũ thiếu giờ giao thì lấy ngày giao.
  - **3A:** hạn 30 ngày áp cho trả hàng và giao nhầm. Giao thiếu, đổi giá không có hạn nhưng vẫn phải duyệt. Quá hạn: app cảnh báo; kế toán ghi được nhưng tự chuyển "chờ duyệt", chỉ chủ duyệt; kế toán vẫn từ chối được.
  - Hủy đơn hoặc xin hủy **bắt buộc ghi lý do** (cột mới `cancel_reason`). Bán hàng chỉ xin hủy, chủ duyệt. Kế toán không hủy, không sửa đơn.
  - Giao nhầm ghi thành 2 dòng điều chỉnh: trừ sản phẩm trên đơn, cộng sản phẩm thực giao.
  - Màn Hôm nay có khối **"Chờ duyệt: N việc"**: chủ thấy xin hủy, đề xuất tỉ lệ, điều chỉnh; kế toán chỉ thấy điều chỉnh.
  - **Sao lưu:** thêm bảng lần liên hệ. Code.gs phiên bản 2 tự đếm số bảng (không ghi cứng 17). Thứ tự: chủ dán Code.gs mới trước, rồi mới áp dụng file `20261205170000_sao_luu_them_lan_lien_he.sql` (chưa áp dụng).
- 05/12/2026: **Phần 2 đã làm trên bản chạy thử (dữ liệu giả), chờ chủ kiểm tra.** Điểm lưu trước khi đổi bảng: commit `befd4e0`.
  - Bộ thử quyền SQL: phần 2 73/73 đạt; chạy lại Bước 0 80/80 và phần 1 42/42 đạt.
  - Bộ thử phần 1 sửa lại để chỉ đếm dữ liệu giả của chính nó (trên bản chạy thử đã có 1 lần liên hệ do người dùng thật ghi lúc thử app). Bộ thử Bước 0 thêm lý do hủy cho đúng quy tắc mới.
- 05/12/2026: **Chủ duyệt tạo 2 TÀI KHOẢN THỬ trên bản chạy thử (dữ liệu giả)** để tự kiểm phần 2 bằng đăng nhập thật: `banhangthu@hh86.test` (Bán hàng thử) và một địa chỉ Gmail do chủ chọn (Kế toán thử; địa chỉ thật nên không ghi vào tài liệu).
  - Chủ tự tạo và tự đặt mật khẩu trong bảng điều khiển Supabase; mật khẩu không gửi qua chat. AI chỉ gán vai trò bằng `supabase/thu/tai_khoan_thu.sql`.
  - Bán hàng thử phụ trách 4 khách giả: KH-M01, KH-M02, KH-M10, KH-M15. Các khách khác vẫn do chủ phụ trách.
  - Chỉ trên bản chạy thử, không đụng project chính thức.
  - **Đây là tài khoản thử. Phải TẮT sau khi dùng xong**: tắt hồ sơ (`is_active = false`), trả khách về cho chủ (phần cuối file trên), và cấm đăng nhập hoặc đổi mật khẩu trong Supabase. Không xóa vì hồ sơ và nhật ký thay đổi còn trỏ tới tài khoản. Tuyệt đối không mang 2 tài khoản này sang bản chính thức.

- 05/12/2026: **Chủ báo đã xong các việc tự làm ở Bước 0:**
  - Tự kiểm giá và điều khoản Cloudflare, Supabase trên trang chính thức. Ngày kiểm: 05/12/2026 (ngày chủ báo).
  - Đo tốc độ mở app trên 4G. Số đo cụ thể: N/A (chủ chưa gửi số).
  - Cài app lên màn hình chính điện thoại.
  - Token Supabase "claude-hh86-buoc0A" đã thu hồi (xóa) từ trước.
  - Còn lại: token Cloudflare `claude-hh86-deploy` hết hạn 11/12/2026. Trước ngày đó cần chủ quyết gia hạn hay tạo token mới.

- 05/12/2026: **Chủ xác nhận phần 2 đạt.** Chủ chọn (A): bù phần thiếu của phần 1 (3 con số đầu màn Hôm nay, dòng Đơn cần giao, chỉ hiện 10 việc gấp nhất có "Xem thêm") trước phần 3. AI nhận đã làm sót phần này ở phần 1.
- 05/12/2026: **Chủ đồng ý tạo đơn thử quá 30 ngày** trên bản chạy thử: đơn #177 của khách giả KH-M01, giao lùi về 26/10/2026 (ghi chú "ĐƠN THỬ quá 30 ngày (giả)"). Giờ giao được lùi bằng cách tạm tắt quy tắc khóa giờ giao trong cùng một giao dịch rồi bật lại ngay; có nhật ký thay đổi. Chỉ là dữ liệu giả.
- 05/12/2026: **Sao lưu đã có bảng lần liên hệ** (áp dụng `20261205170000` trên bản chạy thử). Kiểm tra: file sao lưu có đủ 18/18 bảng, có các cột mới của phần 1 và 2 (`settings.hide_days`, `orders.cancel_reason`, `order_lines.removed_at`, `order_lines.removed_by`, bảng `contacts`); chỉ khóa bí mật gọi được hàm xuất. Khôi phục thử vào cơ sở dữ liệu tạm: 18/18 bảng khớp số dòng và mã băm. **Chủ phải dán Code.gs phiên bản 2 trước 2 giờ sáng 06/12/2026**, nếu không bản sao lưu đêm đó báo lỗi.
- 05/12/2026: **Phần 3 (tiền cọc, chọn đơn khi ghi thu): đã giải thích, CHƯA LÀM**, chờ chủ chọn. Điểm lưu trước phần 3: commit `a9ef5f2`.
- 05/12/2026: **Đã bù phần thiếu của phần 1 (chủ chọn A), chỉ đổi giao diện, không đổi bảng dữ liệu.** Điểm lưu trước khi làm: commit `dd338b7`.
  - Đầu màn Hôm nay có 3 ô:
    - **Cần thu hôm nay** (cách tính đổi 24/12/2026, xem mục "Hai con số đầu màn Hôm nay"): nợ đã quá hạn của mọi khách, cộng toàn bộ nợ của khách hẹn trả đúng hôm nay (không cộng trùng). Bấm vào thì ra danh sách khách.
    - **Khách cần gọi hôm nay**: số việc còn phải làm, chia theo 3 nhóm. Bấm vào một nhóm thì lọc danh sách. Dòng phụ ghi số khách đã liên hệ hôm nay và số khách đang ẩn. Bản mẫu cũ cộng cả khách đã liên hệ; AI chọn chỉ đếm việc còn lại cho dễ hiểu, chủ có thể đổi.
    - **Tổng công nợ**: tổng nợ còn lại, kèm số đến hạn trong 7 ngày tới. Bấm vào thì ra danh sách khách xếp theo ngày dự kiến trả (ngày khách hẹn, nếu không có thì ngày đến hạn).
  - Khối **Đơn cần giao**: mọi đơn chờ giao, xếp theo ngày hẹn giao; đơn trễ ghi "trễ". Nút "Đã giao" phải bấm 2 lần.
  - Danh sách việc chỉ hiện **10 việc gấp nhất**, có nút "Xem thêm" (mỗi lần 10) và "Thu gọn".
  - Kiểm thử trình duyệt với máy chủ giả, 3 vai trò: phần bù 11/11 mỗi vai; chạy lại phần 1 (15/8/8) và phần 2 (16/12/10), tất cả đạt, không có lỗi JavaScript.
- 05/12/2026: **Chủ xác nhận phần bù của phần 1 đạt.**
- 05/12/2026: **Chủ trả lời 6 câu của phần 3 (tiền cọc, chọn đơn khi ghi thu).** Đã giải thích sẽ đổi bảng nào; **CHƯA LÀM**, chờ chủ duyệt. Điểm lưu trước phần 3: commit `4195c0e`.
  1. Ghi thu: mặc định tự trừ nợ cũ nhất trước. Thêm lựa chọn **chỉ định 1 đơn**. **Chưa làm chọn nhiều đơn** (không thêm bảng chọn nhiều đơn).
  2. Tiền dư (sau đơn được chỉ định) trừ tiếp nợ cũ nhất; hết nợ thì thành tiền trả trước.
  3. Trừ cọc vào nợ: **chủ và kế toán làm thẳng**; **bán hàng gửi yêu cầu, chờ chủ hoặc kế toán duyệt** ở mục "Chờ duyệt".
  4. Tiền cọc **gắn được vào đơn tiệc chưa giao**. Khi bấm "Đã giao" đơn đó, app **chỉ nhắc** là đơn có cọc đang giữ; **không tự trừ**.
  5. **Duyệt khoản thu** (khoản thu do bán hàng ghi đang chờ xác nhận) **để đến lúc làm cổng phân quyền nhân viên**. Hệ quả: tiền cọc do bán hàng ghi sẽ ở trạng thái chờ xác nhận và chưa trừ vào nợ được cho đến lúc đó; cọc do chủ hoặc kế toán ghi dùng được ngay.
     - **Sửa 05/12/2026 (chủ yêu cầu):** tiền cọc do bán hàng ghi phải **gửi về tài khoản chủ để xác nhận**. Cách làm: khoản cọc chờ xác nhận hiện ở mục **"Chờ duyệt" trong app** khi chủ đăng nhập; chủ bấm "Xác nhận" thì cọc thành "đang giữ" và trừ được, bấm "Từ chối" thì khoản đó ghi là bị từ chối (không xóa). Không gửi tin nhắn, email hay Zalo ra ngoài app. Máy chủ đã cho chủ đổi trạng thái khoản thu chờ xác nhận, nên **không đổi bảng**. Khoản trả nợ thường do bán hàng ghi vẫn để đến cổng phân quyền nhân viên như câu 5.
     - **Sửa tiếp 05/12/2026 (chủ chọn):** (1) **kế toán cũng được xác nhận** khoản cọc do bán hàng ghi; (2) **khoản trả nợ thường do bán hàng ghi cũng vào mục "Chờ duyệt" ngay ở phần 3**, chủ (và kế toán, như quyền máy chủ đang có) xác nhận hoặc từ chối. Không đổi bảng. Câu 5 cũ ("để đến cổng phân quyền") không còn hiệu lực.
- 05/12/2026: **Chủ duyệt làm phần 3.** Điểm lưu trước khi làm: commit `4979ded`.
- 05/12/2026: **Đã làm phần 3 trên bản chạy thử (dữ liệu giả)**, chờ chủ kiểm tra.
  - Thay đổi bảng (file `20261205180000_phan3_tien_coc.sql`, đã áp dụng trên bản chạy thử): bảng mới `deposit_uses` (lần trừ cọc); bảng xem `deposits_held` (cọc đang giữ); quy tắc cọc chỉ gắn đơn chưa giao, chưa hủy; tiền cọc chỉ vào nợ qua lần trừ cọc đã duyệt. Bảng khoản thu không thêm cột. Sao lưu 19 bảng (Code.gs tự đếm, không cần dán lại).
  - **Sửa một lỗi cũ** do bộ thử phát hiện: khách có nợ đầu kỳ thì tiền "trả cho đơn này" bị trừ vào nợ đầu kỳ trước. Đã sửa: đơn được chỉ định luôn trừ trước. Trên bản chạy thử chưa có nợ đầu kỳ nên không có khoản thu nào bị sai (đã kiểm: 0 khoản).
  - Giao diện: "Khách đã trả" có ô "Trừ vào" (tự trừ nợ cũ nhất / chọn 1 đơn); nút "Ghi tiền cọc" (gắn được đơn chưa giao); hồ sơ khách hiện "Tiền cọc đang giữ" và nút "Trừ cọc vào nợ"; đơn có cọc ghi "có cọc"; bấm "Đã giao" đơn có cọc thì chỉ nhắc. Mục "Chờ duyệt" (chủ và kế toán) thêm khoản thu chờ xác nhận (trả nợ và tiền cọc) và yêu cầu trừ cọc; yêu cầu lớn hơn số đang nợ thì chỉ cho Từ chối. Lịch sử trả tiền hiện cả tiền cọc và khoản bị từ chối (gạch ngang).
  - Kiểm thử quyền (máy chủ, từng vai trò): phần 3 56/56; chạy lại bước 0 80/80, phần 1 42/42, phần 2 73/73. Kiểm thử trình duyệt với máy chủ giả: phần 3 chủ 11, bán hàng 7, kế toán 11; chạy lại phần 1, phần bù, phần 2: tất cả đạt.
  - Bản chạy thử có sẵn 2 khoản trả giả đang chờ xác nhận (không ghi người tạo); chúng sẽ hiện trong "Chờ duyệt".
- 05/12/2026: **Chủ xác nhận phần 3 đạt.** Theo yêu cầu của chủ, bộ thử cố định `phan3_kiem_thu.sql` có thêm **nhóm thử khách có nợ đầu kỳ** (mục 8, thử 57–63): trả cho đơn được chọn, trả dư, trừ cọc, từ chối và xác nhận khoản thu của bán hàng. Kết quả 63/63. Đã thử ngược: cài lại tạm lỗi cũ thì 8 thử báo không đạt, nên lỗi quay lại sẽ bị bắt ngay. Commit `8648187`.
- 05/12/2026: **Phần 4 (đối chiếu theo tuần, cài đặt): đã giải thích, CHƯA LÀM**, chờ chủ duyệt. Điểm lưu trước phần 4: commit `8648187`.
  - Đối chiếu tiền tuần: thêm bảng `cash_checks` (mỗi lần đối chiếu một dòng; số theo app do máy chủ tính; lệch bắt buộc ghi lý do; không sửa, không xóa, đối chiếu lại là thêm dòng mới).
  - Đối chiếu số dư nợ với khách: thêm bảng `balance_checks` (khớp hoặc lệch; số dư theo app do máy chủ tính; lệch bắt buộc ghi lệch thế nào; không tự sửa nợ, sửa bằng dòng điều chỉnh như cũ).
  - Cài đặt (chỉ chủ): dùng bảng có sẵn (sản phẩm, bảng giá theo nhóm, nhóm khách, cài đặt chung). Thêm 1 cột `settings.today_limit` (số việc hiện sẵn ở Hôm nay, mặc định 10). Đề xuất thêm quy tắc: đổi giá là thêm dòng giá mới, không sửa dòng giá cũ, không đặt ngày áp dụng đã qua.
  - Sao lưu thành 21 bảng (Code.gs tự đếm).
  - Chưa làm ở phần 4: người dùng và phân quyền (cổng nhân viên), trần chi phí AI, sao lưu trong Cài đặt, lịch chăm khách mới, giá vốn.
- 05/12/2026: **Chủ trả lời câu hỏi phần 4 (lần 1):**
  1. Tuần tính **từ thứ Hai đến Chủ nhật** (giờ Việt Nam).
  2. **Tiền cọc tách riêng**: đối chiếu tiền tuần hiện tiền cọc thành dòng riêng (chuyển khoản, tiền mặt), không cộng lẫn vào tiền trả nợ.
  3. Đồng ý: chủ và kế toán đối chiếu tiền tuần; chủ, kế toán, bán hàng (khách mình phụ trách) ghi khớp hoặc lệch số dư với khách.
  4. Chủ hỏi lại "lệch thì chủ và kế toán sửa à": AI đã giải thích thêm, chờ chủ chọn.
  5. Chủ hỏi lại về giá (giá vốn, giá sỉ, giá lẻ, giá riêng của khách): AI đã giải thích thêm, chờ chủ chọn.
- 05/12/2026: **Chủ chọn 4A, 5A và duyệt làm phần 4.**
  - 4A: bấm "Lệch" chỉ ghi lại, không tự sửa nợ. Sửa bằng các nút đã có, theo quyền (bán hàng đề xuất thì chờ duyệt; chủ hoặc kế toán duyệt; nợ đầu kỳ chỉ chủ sửa). Khách có lần đối chiếu gần nhất là "Lệch" nằm trong danh sách **"Cần xử lý"** của chủ và kế toán, tự hết khi có lần đối chiếu sau ghi "khớp".
  - 5A: đổi giá mặc định (bảng giá theo nhóm) thì **giá mới dùng ngay từ lúc bấm Lưu**; đơn cũ giữ giá đã lưu; không đặt ngày đã qua; không sửa dòng giá cũ (mỗi lần đổi là một dòng mới).
  - Giá sỉ, giá lẻ = bảng giá theo nhóm (nhóm Khách lẻ là giá lẻ); giá riêng của khách = "giá đã hứa" (màn ghi giá riêng thuộc Bước 3); giá vốn có bảng riêng. Không thêm loại giá mới.
  - Sửa giá vốn trong Cài đặt: chủ chưa chọn, nên **chưa làm** ở phần 4.
  6. **Hoàn cọc để sau** (chưa làm ở phần 3). Ghi vào danh sách việc để sau: hoàn lại tiền cọc cho khách (khi hủy tiệc hoặc cọc dư), cần ghi bằng một dòng riêng, không xóa khoản cọc.
  - AI tự chọn (chủ có thể đổi): khi trừ cọc, tiền trừ vào đơn được gắn với cọc trước, rồi nợ cũ nhất; số trừ không vượt số cọc còn giữ và không vượt tổng nợ của khách; phần cọc chưa trừ vẫn là "cọc đang giữ", **không** tự thành tiền trả trước. Cọc đang giữ không làm giảm "Tổng công nợ" và "Cần thu hôm nay" cho đến khi được trừ.
- 05/12/2026: **Phần 4 đã làm xong trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu trước khi làm: commit `9333158`.
  - Máy chủ: bảng `cash_checks`, `balance_checks`, cột `settings.today_limit` (3–50), giá theo nhóm thêm dòng mới và dùng ngay (không sửa dòng cũ, ngày đã qua tự đổi thành hôm nay). Bộ thử `phan4_kiem_thu.sql` 55/55; các bộ thử cũ vẫn đạt. Sao lưu 21 bảng.
  - Màn **Đối chiếu** (Báo cáo → Đối chiếu, chủ và kế toán): tiền vào trong tuần (thứ Hai → Chủ nhật), tách trả nợ và tiền cọc, chuyển khoản và tiền mặt; chỉ tính khoản thu đã xác nhận. Nhập số thực nhận, app hiện lệch ngay; có lệch phải ghi chú. Lưu rồi không sửa, ghi sai thì ghi lần mới. Nếu sau đó số theo app thay đổi, app nhắc đối chiếu lại.
  - **Đối chiếu số dư** trong hồ sơ khách (chủ, kế toán, bán hàng với khách mình): nút Khớp / Lệch; lệch phải ghi lệch thế nào; không tự sửa nợ. Danh sách **Cần xử lý** hiện trên Hôm nay và màn Đối chiếu (chỉ chủ, kế toán).
  - Màn **Cài đặt** (chỉ chủ; mở từ Hôm nay hoặc Báo cáo): phụ thu mặc định, mốc doanh thu, mức báo trước, số việc trên Hôm nay, số ngày tạm ẩn (chuyển từ Hôm nay vào đây), hệ số "lâu chưa đặt"; giá mặc định theo nhóm; chu kỳ và số ngày được nợ của nhóm; sản phẩm (đổi tên, ẩn/hiện, thêm mới; mã và đơn vị không đổi).
  - Chưa làm: sửa giá vốn (chờ chủ quyết), hoàn cọc, cổng nhân viên.
- 06/12/2026: **Chủ xác nhận phần 4 đạt** (kiểm tra 1–6). Chủ ghi thêm 2 yêu cầu, AI đã giải thích, **chờ chủ chọn rồi mới làm**:
  1. **Mọi khoản thu phải chọn tiền mặt hay chuyển khoản**, để sau này tách riêng khi đối chiếu thuế. AI kiểm lại thì thấy: nút "Khách đã trả" và "Ghi tiền cọc" đã có ô chọn (đang tự chọn sẵn Tiền mặt). Riêng ô "Khách trả luôn" khi nhập đơn **luôn ghi là tiền mặt**, không cho chọn. Đây là chỗ thiếu, cần sửa.
  2. **Giá:** mọi nhóm khách dùng chung **giá sỉ**, trừ Khách lẻ dùng **giá lẻ**. Khách lẻ có chiết khấu thì ghi riêng theo từng đơn. Khách sỉ nào có giá riêng thì chủ tự điền giá, và hệ thống phải **nhớ giá đã bán cho từng khách** (sỉ hoặc lẻ) để lần sau tự điền.
- 06/12/2026: **Chủ chọn 1A, 2aA, 2bA.** Điểm lưu trước khi làm: commit `e6cdd30`. **Đã làm trên bản chạy thử, chờ chủ kiểm tra.**
  - 1A: mọi chỗ ghi tiền (Khách đã trả, Ghi tiền cọc, Khách trả luôn khi nhập đơn) có 2 nút Tiền mặt / Chuyển khoản, **không chọn sẵn**; chưa bấm thì không lưu. Trước đây "Khách trả luôn" luôn ghi tiền mặt: đã sửa.
  - Giá mặc định: **giá sỉ** dùng chung cho mọi nhóm đang dùng, trừ **Khách lẻ** (mã nhóm `retail`) dùng **giá lẻ**. Cài đặt có 2 ô cho mỗi sản phẩm; lưu giá sỉ là ghi cùng giá cho mọi nhóm sỉ (không đổi bảng). Nhóm nào đang có giá khác nhau thì Cài đặt ghi "các nhóm đang khác nhau", chủ lưu một lần là thống nhất. Không tự sửa giá cũ.
  - 2aA: app tự điền giá theo thứ tự: giá đã hứa → **giá riêng đã bán cho khách này** (dòng gần nhất của sản phẩm đó là giá chủ tự sửa hoặc giá đã hứa) → giá sỉ hoặc giá lẻ mặc định. Chủ gõ đúng bằng giá mặc định thì ghi là giá mặc định, lần sau hết nhớ giá riêng. Lấy từ các dòng đơn đã có, không thêm bảng.
  - 2bA: **chiết khấu theo đơn**, chỉ áp cho đơn đó. **Phải thêm 1 cột** `orders.discount_total` (không có chỗ nào sẵn để lưu). Tiền hàng của đơn = tổng dòng − chiết khấu; khoản thu thêm, khoản nợ và doanh thu tính trên số sau chiết khấu. Phiếu giao hàng in tiền hàng trước chiết khấu, chiết khấu, tiền hàng sau chiết khấu. Sửa được chiết khấu khi đơn chưa giao; đã giao thì khóa (giảm thêm thì dùng điều chỉnh). Kế toán không ghi chiết khấu.
  - AI tự chọn (chủ có thể đổi): bán hàng ghi được chiết khấu như sửa đơn giá; duyệt chiết khấu của bán hàng để đến lúc làm cổng nhân viên. Ô chiết khấu hiện cho mọi khách (không chỉ khách lẻ).
  - Bộ thử: `chiet_khau_kiem_thu.sql` 22/22; các bộ thử cũ vẫn đạt (bước 0 80, phần 1 42, phần 2 73, phần 3 63 gồm nhóm nợ đầu kỳ, phần 4 55 gồm đối chiếu tiền mặt/chuyển khoản). Bộ thử phần 4 sửa 2 chỗ đếm để không tính 2 lần đối chiếu số dư chủ đã ghi khi kiểm tra.
- 06/12/2026: **Chủ xác nhận đạt: phần giá (giá sỉ/lẻ, giá riêng theo khách), chiết khấu theo đơn, chọn hình thức thu.** Chủ yêu cầu ghi vào cổng trước nhân viên đầu tiên: chiết khấu của bán hàng phải chờ duyệt hoặc có mức tối đa (đã ghi ở mục 7). Không đổi bảng thêm.
  - Kiểm sao lưu: hàm xuất sao lưu đọc cả bảng nên tự có cột mới. Chạy thử hàm xuất trên bản chạy thử ngày 06/12/2026: 21 bảng, 63/63 đơn có cột `discount_total`. Code.gs chỉ kiểm tên bảng và số dòng, không cần dán bản mới. Sao lưu tự động đêm 05→06/12 đã chạy lúc 02:20 (nhật ký số 4). Sáng 07/12 xem nhật ký có dòng số 5.
- 06/12/2026: **Chủ chọn A: sửa giá vốn trong Cài đặt.** Điểm lưu trước khi làm: commit `84b0788`. **Đã làm trên bản chạy thử, chờ chủ kiểm tra.**
  - Không thêm bảng, không thêm cột. Chỉ đổi quy tắc bảng giá vốn có sẵn (`product_costs`) cho giống bảng giá bán: đổi giá vốn là thêm dòng mới, không sửa dòng cũ, dùng ngay từ lúc lưu, một ngày đổi nhiều lần được. Quyền giữ như cũ: chủ thêm; chủ và kế toán xem; bán hàng, marketing không thấy. App chỉ tải giá vốn khi người dùng là chủ.
  - Cài đặt có mục "Giá vốn": mỗi sản phẩm hiện giá vốn đang dùng và ô nhập giá vốn mới. Giá vốn không in lên phiếu giao.
  - Bộ thử: `gia_von_kiem_thu.sql` 17/17; các bộ thử máy chủ cũ vẫn đạt (bước 0 80, phần 1 42, phần 2 73, phần 3 63, phần 4 55, chiết khấu 22). Bộ thử trình duyệt đạt hết.
  - Còn lại cho báo cáo lời lãi (Giai đoạn sau): chưa làm.
- 06/12/2026: **Chủ hỏi 2 câu, AI đã giải thích, chờ chủ chọn (chưa làm):**
  1. **Lãi theo từng đơn:** khách xin giảm giá thì chủ cần cân đối để giữ lãi khoảng 60.000–70.000đ/kg. AI đề xuất: app tự lấy giá vốn theo ngày của đơn (không đổi bảng, vì giá vốn cũ không bị sửa), màn Nhập đơn hiện lãi mỗi kg từng dòng và lãi cả đơn (chỉ chủ thấy), có tính cả chiết khấu; dưới mức lãi tối thiểu (đặt trong Cài đặt) thì cảnh báo, không chặn. Hỏi lại chủ: "giảm cả giá vốn" là đổi loại hàng hoặc tỉ lệ cho riêng khách đó, hay chỉ là tính lại để biết còn lãi bao nhiêu.
  2. **Số lẻ khi cân:** đơn đã nhận số lẻ tới gram (lưu 3 chữ số sau dấu phẩy, ví dụ 5,5 kg hay 5,25 kg); nút +/− bước 0,5 kg, gõ tay được số khác; hàng tính theo cái thì chỉ số nguyên. Tiền = số lượng × đơn giá, làm tròn tới đồng. Kho thành phẩm (làm sau mốc 2 tuần) sẽ dùng cùng đơn vị và cùng cách lưu số lẻ.
- 06/12/2026: **Chủ trả lời 2 câu trên.** Điểm lưu: commit ghi mục này. **AI đã giải thích cần thêm bảng/cột nào, CHƯA LÀM, chờ chủ duyệt.**
  1. **Giá vốn theo từng dòng đơn (chọn B2, chỉ chủ):** ở Nhập đơn, tài khoản chủ có cột giá vốn cho từng dòng, mặc định lấy giá vốn sản phẩm, chủ chỉnh được cho riêng đơn đó. Bán hàng và kế toán không thấy giá vốn. Giá vốn gốc của sản phẩm không đổi. Mọi lần chỉnh vào nhật ký. Đơn đã giao thì chỉnh giá vốn phải qua dòng điều chỉnh có ghi lý do. Đơn do bán hàng ghi vào Chờ duyệt để chủ xem lãi, chỉnh giá vốn rồi duyệt.
  2. **Giữ các yêu cầu trước:** chi phí phát sinh; báo cáo tháng có cột "Tổng chi phí" và "Lãi sau chi phí"; chỉ chủ thấy lãi (kế toán không thấy); nút + và − giữ bước 0,5 kg.
- 06/12/2026: **Chủ duyệt phần A, B (4 điểm) và bổ sung giá vốn theo khách. Đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu trước khi làm: commit `c44eb46`.
  - Bảng mới `order_line_costs` (giá vốn từng dòng đơn) và `order_expenses` (chi phí phát sinh: xốp đóng hàng, đá, túi/hộp, tem/nhãn, khác). Chỉ chủ xem và ghi; không sửa, không xóa; mọi lần ghi vào nhật ký.
  - Máy chủ tự điền giá vốn cho mọi dòng đơn mới (cả đơn của bán hàng): giá vốn riêng của khách cho sản phẩm đó nếu chủ đã chỉnh trước đây, nếu không thì giá vốn sản phẩm. Chủ gõ lại đúng giá vốn sản phẩm thì thôi nhớ. Khách khác không bị ảnh hưởng. Giá vốn gốc của sản phẩm không đổi. Giá vốn riêng lấy từ lịch sử bảng giá vốn dòng đơn, không thêm bảng riêng.
  - Đơn đã giao: đổi giá vốn là dòng điều chỉnh, bắt buộc lý do. Chi phí ghi sai thì thêm dòng số âm có ghi chú.
  - Cột `orders.profit_approved_at/by`: đơn chủ tự ghi coi như đã duyệt; đơn người khác ghi nằm trong Chờ duyệt (kể cả đã giao) đến khi chủ duyệt; không chặn giao hàng. Người khác sửa dòng hoặc chiết khấu sau khi duyệt thì quay lại Chờ duyệt.
  - Cột `settings.min_margin_per_kg` (mặc định 60.000đ, theo mức chủ nêu): lãi mỗi kg thấp hơn thì cảnh báo vàng, không chặn. Chủ đổi trong Cài đặt → Giá vốn.
  - Chi tiết thêm trong bảng (không ngoài phạm vi đã giải thích): cột `sku` và `kind` trong bảng giá vốn dòng đơn, để biết giá vốn ghi cho sản phẩm nào và là lần tự điền, lần chỉnh hay lần điều chỉnh.
  - Kế toán thôi xem giá vốn sản phẩm. Đã kiểm: không màn hay báo cáo nào của kế toán dùng giá vốn (app chỉ tải giá vốn khi là chủ; máy chủ không có hàm nào cho kế toán đọc giá vốn).
  - App (chỉ chủ): ô giá vốn, nguồn giá vốn, ghi chú nguyên liệu và "Lãi: …/kg" ở từng dòng Nhập đơn; khối lãi của đơn; chi phí phát sinh; nút "Giá vốn & lãi" ở mỗi đơn; mục duyệt lãi trong Chờ duyệt; Báo cáo có "Lãi theo tháng": Tiền hàng, Giá vốn, Lãi gộp, Chi phí phát sinh, Tổng chi phí, Lãi sau chi phí. Thiếu giá vốn thì ghi N/A và cảnh báo. Khoản thu thêm không tính vào lãi (N/A, chờ thuế). Nút + và − giữ bước 0,5 kg.
  - Sao lưu: 23 bảng; đã kiểm bản sao lưu đọc đủ dòng của 2 bảng chỉ chủ xem.
  - Bản chạy thử: chép bù giá vốn cho 87 dòng đơn cũ theo giá vốn tại ngày đặt (`supabase/ban-chay-thu/chep_bu_gia_von_20261206.sql`). Đơn cũ đã giao coi như đã duyệt; 4 đơn cũ chưa giao để trong Chờ duyệt để chủ thử.
  - Bộ thử máy chủ: `gia_von_dong_don_kiem_thu.sql` 76/76; bước 0 80, phần 1 42, phần 2 73, phần 3 63, phần 4 55, chiết khấu 22, giá vốn 17 đều đạt. Bộ thử trình duyệt đạt hết.
- 06/12/2026: **Chủ xác nhận phần giá vốn, lãi và chi phí phát sinh đạt** (commit `c561b19`). Chủ tự đặt mức lãi tối thiểu thực tế trong Cài đặt.
- 06/12/2026: **Màn "Chi phí tháng": AI đã giải thích bảng, CHƯA LÀM, chờ chủ duyệt.** Điểm lưu: commit ghi mục này. Đề xuất 2 bảng mới, chỉ chủ xem và ghi, không sửa không xóa:
  1. `monthly_expenses` (chi phí chung): tháng, loại (thuê xưởng, lương, điện nước, quảng cáo, khác), số tiền (số nguyên đồng; số âm là dòng điều chỉnh, bắt buộc ghi chú), ghi chú.
  2. `month_closes` (chốt tháng): mỗi lần chốt hoặc mở lại là một dòng mới; lúc chốt máy chủ tự tính và lưu lại các con số của tháng (tiền hàng, giá vốn, lãi gộp, chi phí phát sinh, lãi sau chi phí, chi phí chung, lãi/lỗ thực).
  - Sao lưu: thêm 2 bảng (25 bảng). Câu hỏi chờ chủ trả lời: cho mở lại tháng đã chốt không; nhắc ở Hôm nay từ ngày nào; sau khi chốt mà đơn tháng đó bị điều chỉnh thì xử lý thế nào.
- 06/12/2026: **Chủ hỏi: phiếu giao hàng không cho khách sỉ biết chả mực loại nào; hệ thống của chủ vẫn biết.** AI đã đưa cách làm, CHƯA LÀM, chờ chủ chọn.
- 06/12/2026: **Yêu cầu mới, CHƯA LÀM: màn "Chi phí tháng"** (chi phí chung).
  - Chỉ chủ thấy và nhập. Mỗi khoản có: tháng, loại (thuê xưởng, lương, điện nước, quảng cáo, khác), số tiền (số nguyên đồng), ghi chú.
  - Đầu tháng, màn Hôm nay nhắc nếu chưa nhập chi phí chung của tháng trước.
  - Không sửa, không xóa; sai thì ghi dòng điều chỉnh. Có chốt tháng.
  - Báo cáo tháng sau khi chốt hiện lãi/lỗ thực = "Lãi sau chi phí" của đơn hàng trừ chi phí chung.
  - **Không tính hai lần:** nguyên liệu và hàng mua vào đã nằm trong giá vốn, không nhập vào chi phí chung.
  - Thứ tự: làm sau khi xong phần giá vốn theo dòng đơn và chi phí phát sinh, và **trước cuối tháng đầu tiên chạy thật**. Trước khi làm phải giải thích bảng mới và chờ chủ duyệt.

- 06/12/2026: **Chủ chốt cách làm 3 phần, làm lần lượt, mỗi phần dừng chờ chủ xác nhận:** (1) ghi quy tắc giá vốn và phiếu giao, kiểm tra trên bản chạy thử; (2) phiếu giao: tên in trên phiếu (cách A), ghi chú nội bộ và ghi chú in phiếu; (3) màn Chi phí tháng (1a, nhắc từ ngày 1, 3a, 25 bảng).
- 06/12/2026: **Quy tắc giá vốn và phiếu giao (chủ chốt):**
  - Giá sỉ của một số khách có thể **thấp hơn giá vốn mặc định** của sản phẩm (chủ đổi nguyên liệu cho khách đó). Cách xử lý: **giá vốn riêng theo khách** (đã có); nếu làm khác thường xuyên thì **tạo sản phẩm riêng** với giá vốn, giá bán riêng.
  - Phiếu giao chỉ in **tên chung đúng với hàng giao** (ví dụ "Chả mực"), **không in giá vốn**.
  - **Tên nội bộ và lịch sử đơn luôn ghi đúng hàng thực giao.** Không có chức năng ghi tên loại khác với hàng thực giao.

- 06/12/2026: **Chủ xác nhận phần 1 đạt; duyệt làm (c) "Giá vốn đã điều chỉnh" và (d) cảnh báo đỏ "Bán lỗ" thành một bước riêng, không đổi bảng. Đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu trước khi làm: commit `4c549c0`.
  - (d) Bán lỗ (đơn giá thấp hơn giá vốn đang dùng): chữ đỏ ở từng dòng (cả hàng theo kg và theo cái); khối lãi của đơn hiện "Đơn này lỗ X đ" khi lãi sau chi phí âm; Chờ duyệt hiện chữ đỏ "n dòng bán lỗ"; báo cáo tháng có lãi sau chi phí âm thì số hiện đỏ. Còn lãi nhưng dưới lãi tối thiểu vẫn là chữ vàng. Chỉ cảnh báo, không chặn. Chỉ chủ thấy.
  - (c) Báo cáo có mục "Giá vốn đã điều chỉnh" (chỉ chủ): đơn đã giao trong kỳ, gom theo sản phẩm + khách; số dòng, số lượng, giá vốn mặc định (giá vốn sản phẩm tại ngày đặt đơn) → giá vốn đã dùng, tổng chênh lệch tiền, ghi chú; bấm vào một dòng để xem từng lần chỉnh (đơn, ngày, ai chỉnh, số cũ → số mới, ghi chú). Không thêm bảng, không thêm cột.
  - Bộ thử: máy chủ 8 bộ đều đạt (không đổi bảng); trình duyệt đều đạt, có bộ mới cho chủ, kế toán, bán hàng (kế toán và bán hàng không thấy các mục này, app không đọc bảng giá vốn).

- 06/12/2026: **Chủ xác nhận (c) và (d) đạt. Bước nhỏ chỉ đổi giao diện (không đổi bảng): Chờ duyệt ghi đủ người ghi và lúc ghi. Đã làm, chờ chủ kiểm tra.** Điểm lưu: commit `2591870`.
  - Mọi loại trong Chờ duyệt (duyệt lãi, khoản thu, tiền cọc, xin hủy, đề xuất tỉ lệ thu thêm, điều chỉnh, trừ cọc) có dòng "Người ghi: <tên> · lúc <giờ> <ngày>". Duyệt lãi và đề xuất tỉ lệ ghi "Người ghi đơn". Thiếu người ghi hoặc giờ ghi (dữ liệu cũ, dữ liệu giả) thì ghi "không rõ".
  - Duyệt lãi ghi theo thứ tự: trạng thái, ngày hẹn giao, số kg, tiền hàng, rồi lãi sau chi phí.
- 06/12/2026: **Chủ xác nhận Chờ duyệt đạt. Phần 2 (phiếu giao hàng) đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu trước khi làm: commit `b9081ea`. Chỉ thêm 3 cột, không thêm bảng, không đổi quyền:
  - `products.slip_name` ("Tên in trên phiếu", tối đa 120 ký tự, trống = in tên đầy đủ). Chỉ chủ sửa, trong Cài đặt → Sản phẩm.
  - `order_lines.internal_note` (ghi chú nội bộ, không bao giờ in ra phiếu) và `order_lines.slip_note` (ghi chú in lên phiếu), tối đa 500 ký tự. Ai được sửa dòng đơn (chủ, bán hàng với khách của mình) thì được sửa ghi chú, khi đơn chưa giao; đơn đã giao hoặc đã hủy thì khóa như các ô khác. Mọi lần sửa có trong nhật ký thay đổi.
  - Phiếu có 2 bản. "Bản trong app" (mở mặc định): tên loại đầy đủ, có dòng cảnh báo "Bản nội bộ … không chụp bản này gửi khách". "Bản gửi khách": khách sỉ thấy Tên in trên phiếu, khách lẻ thấy tên đầy đủ.
  - Mỗi dòng đơn in một dòng với giá riêng, không gộp (hai loại cùng tên in, khác giá thì vẫn là 2 dòng). Ghi chú in phiếu in dưới dòng. Không bản nào in ghi chú nội bộ, giá vốn hay lãi.
  - Ghi chú nội bộ và ghi chú in phiếu hiện trong lịch sử đơn của khách, ghi rõ "Nội bộ" và "In phiếu". (Chủ bỏ ghi chú cùng ngày, xem dòng dưới.)
  - Không có chức năng ghi loại hàng khác với hàng thực giao. Dòng đơn luôn giữ mã sản phẩm thật; tên in chỉ là tên chung của sản phẩm.
  - Sao lưu vẫn 23 bảng (các cột mới tự có trong bản sao lưu).
- 06/12/2026: **Chủ chỉnh phần 2 sau khi thử (chọn a + b + c). Đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu trước khi sửa: commit `cc34eee`. Chỉ đổi giao diện và dữ liệu giả, không đổi bảng:
  - (a) Bỏ cả 2 ô ghi chú dòng đơn (nội bộ và in phiếu) khỏi nhập đơn, sửa đơn, lịch sử và phiếu. Hai cột `order_lines.internal_note` và `slip_note` vẫn còn trong bảng nhưng app không dùng, không xóa dữ liệu đã ghi; muốn bật lại thì chỉ sửa giao diện.
  - (b) Khách sỉ: phiếu mở ra là ngay "Bản gửi khách" (in Tên in trên phiếu). Bấm "Bản trong app" để xem tên loại đầy đủ, có cảnh báo không gửi khách. Khách lẻ: chỉ một bản, tên đầy đủ, không có nút chọn bản.
  - (c) Bản chạy thử: điền sẵn "Chả mực" làm Tên in trên phiếu cho CM-1 đến CM-5 và Chả mực chợ (file `supabase/ban-chay-thu/ten_in_cha_muc_20261206.sql`).
- 06/12/2026: **Chủ xác nhận phần 2 (phiếu giao hàng) đạt.**
- 06/12/2026: **Phần 3, màn "Chi phí tháng": AI giải thích 2 bảng mới, CHƯA LÀM, chờ chủ duyệt.** Điểm lưu: commit ghi mục này. Cả 2 bảng chỉ chủ xem và ghi (kế toán, bán hàng, marketing không thấy), không sửa, không xóa:
  1. `monthly_expenses` (chi phí chung theo tháng): tháng, loại (thuê xưởng, lương, điện nước, quảng cáo, khác), số tiền (số nguyên đồng, khác 0; số âm là dòng điều chỉnh và bắt buộc ghi chú; loại "khác" bắt buộc ghi chú), ghi chú, người ghi, lúc ghi. Tháng đã chốt thì không ghi thêm được, phải mở lại tháng trước.
  2. `month_closes` (chốt tháng): mỗi lần chốt hoặc mở lại là một dòng mới (không sửa dòng cũ). Dòng mới nhất cho biết tháng đang chốt hay đang mở. Lúc chốt, máy chủ tự tính và lưu lại: tiền hàng, giá vốn, lãi gộp, chi phí phát sinh, lãi sau chi phí, chi phí chung, lãi/lỗ thực, số dòng thiếu giá vốn, số đơn chưa duyệt lãi. Mở lại: chỉ chủ, bắt buộc ghi lý do (1a).
  - Chỉ chốt được tháng đã qua. Tháng có dòng thiếu giá vốn hoặc đơn chưa duyệt lãi: đề xuất vẫn cho chốt nhưng hiện cảnh báo trước khi chốt và ghi lại số đó trong lần chốt.
  - 3a: sau khi chốt, đơn của tháng đó vẫn điều chỉnh được; báo cáo tháng so số hiện tại với số đã lưu lúc chốt, khác thì hiện vàng "đã thay đổi X đ sau khi chốt". Không cần thêm bảng cho việc này.
  - Nhắc ở Hôm nay: từ ngày 1 hằng tháng, khi tháng trước chưa có chi phí chung và chưa chốt.
  - Báo cáo tháng: đã chốt thì hiện lãi/lỗ thực theo số đã chốt; chưa chốt thì hiện "tạm tính, chưa chốt".
  - Sao lưu: thêm 2 bảng, thành 25 bảng.
- 06/12/2026: **Chủ duyệt 2 bảng `monthly_expenses` và `month_closes`, kèm yêu cầu:**
  - Loại chi phí chung là danh sách chủ tự thêm, sửa, ẩn trong Cài đặt, không cố định trong bảng. Loại có sẵn: Thuê xưởng, Lương chủ, Lương kế toán, Lương sales, Lương thợ, Điện nước, Quảng cáo, Khác ("Khác" bắt buộc ghi chú). Loại thuộc nhóm "Lương" thì báo cáo có thêm dòng tổng nhóm Lương. Ô ghi chú dùng được để ghi tên người.
  - Điểm 1: vẫn cho chốt khi còn dòng thiếu giá vốn hoặc đơn chưa duyệt lãi; trước khi chốt cảnh báo rõ số dòng và số đơn, bấm vào xem được danh sách; lưu các số đó cùng lần chốt.
  - Điểm 2: chỉ chốt tháng đã qua.
  - Tháng tính theo giờ Việt Nam; thử đơn giao 23:30 ngày cuối tháng và 00:30 ngày đầu tháng.
  - Sao lưu 25 bảng (hoặc hơn nếu thêm bảng loại), xác nhận bản sao lưu đọc được các bảng chỉ chủ xem.
- 06/12/2026: **AI giải thích thêm (CHƯA LÀM, chờ chủ duyệt):**
  - Thêm bảng nhỏ thứ 3 `expense_categories` (loại chi phí chung): tên, "thuộc nhóm Lương" (có/không), "bắt buộc ghi chú" (có/không), thứ tự, đang dùng/ẩn. Chỉ chủ xem và ghi; không xóa, chỉ ẩn. `monthly_expenses` trỏ tới loại. Đổi tên loại thì mọi khoản cũ hiện tên mới (nhật ký vẫn giữ tên cũ). Sao lưu thành 26 bảng.
  - Tháng của một đơn: lấy ngày giờ giao thật (`delivered_at`, máy chủ ghi) đổi sang giờ Việt Nam. Đơn cũ không có giờ giao thì lấy ngày giao. Báo cáo tháng và chốt tháng cùng dùng quy tắc này.
  - Phát hiện khi kiểm tra: ngày đặt đơn (`orders.ordered_on`) mặc định đang lấy theo giờ quốc tế (UTC), nên đơn ghi lúc 00:00–06:59 sáng giờ Việt Nam bị lùi một ngày. Đề xuất đổi mặc định sang ngày giờ Việt Nam (chỉ đổi giá trị mặc định của cột, không đổi dữ liệu cũ). Ngày thu tiền và ngày hứa cũng có lỗi tương tự nếu app không gửi ngày; app hiện luôn gửi ngày, nhưng đề xuất sửa luôn mặc định cho chắc.
- 06/12/2026: **Chủ duyệt (1) bảng loại chi phí chung, (2) tháng theo giờ Việt Nam, (3) sửa ngày tự điền theo giờ Việt Nam. Phần 3 đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu code trước khi làm: commit `cdf03e3`.
  - **Quy tắc cho Bước 1 (chủ yêu cầu ghi):** khi nhập dữ liệu từ Sổ cũ, mỗi dòng phải truyền ngày rõ ràng (ngày đặt đơn, ngày giao, ngày thu tiền, ngày hứa), không dựa vào ngày tự điền. Đơn đã giao phải có ngày giao thật.
  - Ngày tự điền của 3 cột theo giờ Việt Nam: đã thử mọi phút từ 00:00 đến 06:59 cho cả 3 cột, đều ra đúng ngày Việt Nam. Không sửa dữ liệu cũ, không đổi quyền.
  - **Chỉnh lại cách tính tháng so với lúc giải thích (AI phát hiện khi làm):** tháng của đơn lấy theo **ngày giao** (app ghi theo giờ Việt Nam lúc bấm giao); chỉ khi thiếu ngày giao mới lấy giờ giao máy chủ ghi, đổi sang giờ Việt Nam. Lý do: đơn nhập từ sổ cũ có giờ máy chủ ghi là lúc nhập, không phải lúc giao thật (dữ liệu giả hiện có: ngày giao tháng 10–11 nhưng giờ máy chủ ghi 04/12), nếu lấy giờ máy chủ trước thì mọi đơn cũ dồn sang tháng nhập. Đã thử: bấm giao lúc 23:30 ngày 30/11 ghi ngày 30/11; lúc 00:30 và 06:59 ngày 01/12 ghi ngày 01/12; báo cáo và chốt tháng xếp đơn đúng tháng.
  - Loại chi phí chung: bảng `expense_categories`, có sẵn 8 loại (4 loại Lương thuộc nhóm Lương, "Khác" bắt buộc ghi chú). Cài đặt → "Loại chi phí chung": thêm, đổi tên, đánh dấu nhóm Lương / bắt buộc ghi chú, ẩn hoặc hiện. Thêm loại mới là dùng được ngay khi nhập chi phí.
  - Màn "Chi phí tháng" (Báo cáo → Chi phí tháng; Hôm nay có dòng nhắc): nhập khoản theo loại, số tiền, ghi chú (ghi được tên người); danh sách theo loại, dòng "Tổng nhóm Lương", "Tổng chi phí chung"; số liệu tháng do máy chủ tính; chốt tháng (bấm 2 lần), trước khi chốt cảnh báo số dòng thiếu giá vốn và số đơn chưa duyệt lãi, bấm xem được danh sách, các số đó lưu cùng lần chốt; mở lại (bấm 2 lần, bắt buộc lý do); lịch sử chốt/mở lại.
  - Báo cáo lãi theo tháng thêm "Chi phí chung", "trong đó nhóm Lương", "Lãi/lỗ thực"; tháng đã chốt theo số đã chốt, chưa chốt ghi "Tạm tính, chưa chốt"; đơn tháng đã chốt bị điều chỉnh thì hiện vàng "Đã thay đổi X đ sau khi chốt". Đã so: app và máy chủ tính ra cùng số ở mọi tháng của dữ liệu giả.
  - Sao lưu 26 bảng, đọc được mọi bảng chỉ chủ xem. Khi khôi phục, bảng loại chi phí ghi đè 8 loại có sẵn từ migrations.
  - Ghi nhận thêm, (đã sửa ngày 06/12/2026, xem mục dưới) (ngoài phạm vi đã duyệt): khi đơn được giao mà không có ngày giao, công nợ lấy ngày phát sinh theo giờ quốc tế (`current_date` trong quy tắc đơn hàng). App hiện luôn gửi ngày giao nên chưa ảnh hưởng.
- 06/12/2026: **Chủ xác nhận phần 3 (Chi phí tháng) đạt. Chủ đồng ý tính tháng theo ngày giao.**
- 06/12/2026: **Xác nhận cho chủ: ngày giao của đơn đã giao không sửa được.** Không ai sửa được, kể cả chủ và quyền hệ thống (lỗi `HH86_ORDER_LOCKED`). Giờ giao do máy chủ ghi cũng không sửa tay được (`HH86_FIELD_NOT_ALLOWED`). Đường điều chỉnh có ghi lại (`order_adjustments`) chỉ đổi số lượng, giá, tiền và lý do, **không có ô đổi ngày giao**. Nếu sau này cần sửa ngày giao của đơn đã giao, phải làm đường điều chỉnh mới có ghi lại, và hỏi chủ trước.
- 06/12/2026: **Chủ duyệt sửa ngày phát sinh công nợ theo giờ Việt Nam. Đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu trước khi sửa: commit `5eddc51`. Khi đơn được giao mà thiếu ngày giao, công nợ phát sinh hôm nay theo giờ Việt Nam (trước đây theo giờ quốc tế, nên đơn giao từ 00:00 đến 06:59 bị ghi lùi một ngày). Đơn có ngày giao thì không đổi gì. Không sửa dữ liệu cũ, không đổi quyền, không thêm bảng hay cột. Bộ thử `ngay_giao_kiem_thu.sql` (14 mục).

- 06/12/2026: **Chủ duyệt loại điều chỉnh mới "Sửa ghi sai" cho đơn đã giao (ghi sai số lượng, sai sản phẩm, sai đơn giá, quên ghi sản phẩm), vì còn ảnh hưởng tới Kho.** Cách làm: chọn dòng sai, sửa thành sản phẩm, số lượng, đơn giá đúng (tăng hoặc giảm đều được), hoặc thêm sản phẩm quên ghi; bắt buộc lý do; máy chủ ghi dòng "bỏ số cũ" và "thêm số đúng", không sửa dòng đơn gốc; giá vốn của sản phẩm đúng do máy chủ tự điền theo ngày giao (giá vốn riêng của khách nếu có); phiếu giao in lại hiện số đã sửa. Quyền: **chủ và kế toán lưu là duyệt ngay**, bán hàng lưu thì chờ duyệt. **Tháng đã chốt vẫn cho sửa**, báo cáo hiện vàng "Đã thay đổi sau khi chốt". Nút "Hủy việc giao nhầm": chủ chưa trả lời, tạm chưa làm.
- 06/12/2026: **"Sửa ghi sai" đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu trước khi làm: commit `719e563`. Migration `20261206220000_sua_ghi_sai.sql`:
  - Thêm loại `entry_fix` vào bảng điều chỉnh, thêm cột `order_line_costs.adjustment_id` (giá vốn máy chủ tự ghi cho sản phẩm đúng, chỉ chủ xem). Không thêm bảng (vẫn 26 bảng), không đổi quyền, không sửa dữ liệu cũ.
  - Chặn: bỏ nhiều hơn số đang có của sản phẩm trong đơn (`HH86_ADJUST_TOO_MUCH`, kiểm cả lúc lưu và lúc duyệt); số lượng bằng 0 (`HH86_ADJUST_QTY_ZERO`); người dùng không tự ghi được giá vốn gắn với dòng điều chỉnh.
  - Giá vốn sản phẩm đúng lấy theo ngày giao (giá vốn riêng của khách nếu có). Từ nay "Giao nhầm" cũng được máy chủ tự ghi giá vốn như vậy; dòng điều chỉnh cũ không đổi.
  - App: Điều chỉnh → "Sửa ghi sai": chọn dòng đang ghi (đã gồm điều chỉnh đã duyệt) hoặc "+ Thêm sản phẩm quên ghi", sửa sản phẩm, số lượng, đơn giá đúng; xem trước tiền hàng thay đổi. Phiếu giao in số đã sửa (chỉ tính điều chỉnh đã duyệt), có dòng "Số trên phiếu đã gồm điều chỉnh sau khi giao". Nút loại điều chỉnh xuống dòng để không bị che.
  - Còn giữ như cũ (ngoài phạm vi): dòng đơn trên danh sách lịch sử và số kg trung bình vẫn tính theo dòng đơn gốc; tổng tiền trên dòng lịch sử là số gốc, còn nợ thì theo số đã sửa.
- 06/12/2026: **Chủ duyệt A, B, C (chỉ đổi giao diện, không đổi bảng). Đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu: commit `9a43387`.
  - **B, một số duy nhất "số đã sửa"** = dòng đơn + điều chỉnh đã duyệt (giao thiếu, trả hàng, giao nhầm, đổi giá, sửa ghi sai); điều chỉnh chờ duyệt không tính. Dùng chung cho: báo cáo (tổng kg, theo khách, theo sản phẩm, tiền hàng mới thêm), khối Đơn đã giao, danh sách đơn trong hồ sơ khách (kg, tổng tiền), trung bình kg/tháng của khách, phiếu giao, Chờ duyệt lãi. Công nợ và lãi theo tháng (app và máy chủ) vốn đã tính như vậy.
  - **Tháng đã chốt:** thẻ "Lãi theo tháng" trong Báo cáo trước đây trộn số hiện tại (tiền hàng, giá vốn) với số đã chốt (lãi/lỗ thực). Sửa: mọi dòng theo số đã chốt (như màn Chi phí tháng), số hiện tại ghi ở dòng vàng "Đã thay đổi … sau khi chốt".
  - **A, khối "Đơn đã giao" trong Báo cáo:** Ngày và Tuần hiện từng đơn theo ngày; Tháng, Quý, Năm hiện dòng tổng theo ngày, bấm ngày mới mở danh sách đơn. Mỗi đơn: số đơn, khách, sản phẩm và kg đã sửa, tiền hàng, nhãn "đã sửa", "có sửa chờ duyệt". Lọc theo tên khách. Bấm đơn mở phiếu giao, có nút "Điều chỉnh đơn này"; lưu xong quay lại phiếu với số mới. Không hiện giá vốn; quyền như cũ.
  - Bộ thử so sánh: cùng một đơn có giao thiếu, trả hàng, đổi giá, sửa ghi sai và một lần sửa chờ duyệt, tháng đã chốt trước khi điều chỉnh: báo cáo, khối Đơn đã giao, hồ sơ khách, phiếu giao, công nợ (máy chủ), lãi theo tháng (app và máy chủ), số lượng cho Kho (máy chủ) ra cùng một số; số đã chốt giữ nguyên.
  - Bộ thử chi phí tháng mục 11 chỉ kiểm 8 loại có sẵn (trên bản chạy thử chủ đã thêm "Tiền Internet" và đánh dấu "Điện nước", "Quảng cáo" thuộc nhóm Lương; AI không sửa dữ liệu đó).
  - Nút "Hủy việc giao nhầm": chủ chưa chọn, chưa làm. Đơn hủy và hoàn: AI giải thích hiện trạng và đề xuất, chưa làm.
- 06/12/2026: **Chủ xác nhận A, B, C đạt.** Chủ duyệt làm tiếp theo thứ tự, mỗi bước xong báo cáo kèm Kiểm tra rồi chờ: **Bước 1** sửa lỗi tiền dư khi trả hàng (tiền khách đã trả của đơn trả hàng hoặc hủy thành tiền trả trước, hiện rõ trên màn khách, có bảng lưu vết, không xóa); **Bước 2** nút "Hủy việc giao nhầm" (chủ bấm trực tiếp, bán hàng xin duyệt, bắt buộc lý do, ghi người và giờ, không xóa, tính lại công nợ và báo cáo, tháng đã chốt có dòng vàng; dùng cho cả hủy cả đơn đã giao); **Bước 3** đề xuất (a), (c), (d). Chốt: phí ship khách chịu **không** tính khoản thu thêm 4,5%; cước đơn hủy tính vào chi phí tháng **theo ngày hủy**; lý do chọn từ danh sách: Khách đổi ý, Không nhận hoặc không nghe máy, Sai địa chỉ, Hàng lỗi, Giao trễ, Khác (có ghi chú).
- 06/12/2026: **Bước 1 (tiền dư khi trả hàng) đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu: commit `c7f55f5`.
  - Khi đơn đã trả tiền bị giảm sau khi điều chỉnh được duyệt (trả hàng, giao thiếu, sửa ghi sai, đổi giá giảm), máy chủ tự chuyển phần khách đã trả dư: tiền trả thường thành **Tiền trả trước** (tự trừ vào khoản nợ khác như quy tắc cũ), tiền cọc quay về **Tiền cọc đang giữ** (dùng lại vẫn cần duyệt).
  - Bảng mới "Tiền dư chuyển sang trả trước" lưu vết từng lần: khách, đơn, khoản thu gốc, số tiền, về đâu, lý do, người, giờ. Chỉ máy chủ ghi; không ai sửa, xóa. Dòng trả tiền cũ giữ nguyên, thêm một dòng trừ ngược.
  - Màn khách: Lịch sử trả tiền có dòng "Tiền dư đơn #… chuyển sang tiền trả trước" (hoặc "quay về tiền cọc") kèm lý do; dòng đơn có ghi chú số tiền đã chuyển. Ngày trả đủ của đơn vẫn theo lần trả thật.
  - Hủy cả đơn đã giao: làm ở Bước 2, dùng chung cách chuyển tiền này.
  - Bộ thử chi phí tháng mục 73 thêm ghi chú cho tiền điện (chủ đã đặt "Điện nước" bắt buộc ghi chú trên bản chạy thử; AI không sửa dữ liệu đó).
- 06/12/2026: **Chủ xác nhận Bước 1 đạt.** Sang Bước 2 (nút "Hủy việc giao nhầm"): chỉ chủ bấm trực tiếp, bán hàng gửi xin duyệt, **kế toán không bấm được**; bắt buộc lý do, ghi người và giờ, không xóa; dùng cho cả hủy cả đơn đã giao; dùng chung cách chuyển tiền dư của Bước 1; tính lại công nợ và báo cáo; tháng đã chốt có dòng vàng. Đổi bảng phải giải thích và chờ chủ duyệt.
- 06/12/2026: **Chủ duyệt thiết kế Bước 2 ("Hủy việc giao nhầm")** gồm: bảng mới lưu vết yêu cầu (loại việc: đưa về chưa giao / hủy cả đơn, lưu để Bước 3 phân nhóm báo cáo), khoản nợ có cột "đã bỏ", chỉ máy chủ đổi trạng thái đơn đã giao khi yêu cầu được duyệt, tiền đã trả đi theo Bước 1; chủ bấm có hiệu lực ngay, bán hàng gửi yêu cầu, kế toán chỉ xem; đơn có điều chỉnh không được đưa về chưa giao; phí ship giữ nguyên (Bước 3); lý do ghi chữ (Bước 3 đổi sang danh sách). Sao lưu 28 bảng. Chỉnh thêm:
  - (d) Giao lại sau "Đưa về chưa giao": ngày giao = ngày thật bấm giao lại theo giờ Việt Nam. Chủ được sửa ngày đó trước khi bấm giao nhưng phải ghi lý do, có nhật ký. Hạn trả hàng 30 ngày tính từ lần giao sau cùng.
  - Form có dòng hướng dẫn: "Khách đã nhận hàng thật rồi trả thì dùng Trả hàng, chỉ dùng Hủy cả đơn khi đơn ghi nhầm hoặc không còn giá trị".
- 06/12/2026: **Chủ yêu cầu thêm "Hoàn tiền cho khách"** (làm sau Bước 2, phải giải thích và chờ duyệt trước khi đổi bảng): dòng ghi riêng (số tiền, tiền mặt/chuyển khoản, lý do, người, giờ), không sửa không xóa; trừ vào tiền trả trước, không hoàn quá số đang có; dùng chung cho hoàn cọc; chủ và kế toán làm, bán hàng không; trên ngưỡng chủ đặt thì kế toán làm phải chờ chủ duyệt; là tiền ra trong dòng tiền thu chi, hiện ở màn khách; không phải chi phí, không trừ doanh thu thêm lần nữa.
- 06/12/2026: **Bước 2 (Hủy việc giao nhầm) đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu: commit `9625fab`.
  - Nút "Hủy việc giao nhầm" trên đơn đã giao, chọn "Đưa về chưa giao" hoặc "Hủy cả đơn", bắt buộc lý do, có dòng hướng dẫn chủ duyệt. Chủ lưu là có hiệu lực ngay; bán hàng gửi, chờ chủ duyệt trong mục Chờ duyệt; kế toán chỉ xem.
  - Khoản nợ cũ giữ nguyên, đánh dấu "đã bỏ"; tiền khách đã trả đi theo Bước 1. Đơn có điều chỉnh chỉ Hủy cả đơn; còn điều chỉnh chờ duyệt thì chưa hủy được.
  - Giao lại: ngày giao = ngày bấm giao (giờ Việt Nam), chủ sửa bằng nút "Sửa ngày giao lại" có lý do và nhật ký; hạn trả hàng 30 ngày tính từ lần giao sau cùng.
  - Tháng đã chốt: form và mục Chờ duyệt có dòng vàng; số đã chốt giữ nguyên.
  - Mỗi đơn chỉ có một khoản nợ đang tính (khoản đã bỏ vẫn giữ). Sao lưu 28 bảng.
  - Bộ thử Sửa ghi sai mục 35 sửa lại cho đúng ý (trên bản chạy thử chủ đã tự làm một lần Giao nhầm, máy chủ ghi giá vốn đúng; dữ liệu đó giữ nguyên).
- 07/12/2026: **Chủ xác nhận Bước 2 đạt. Chủ duyệt thiết kế "Hoàn tiền cho khách"** (4 thay đổi bảng: bảng mới hoàn tiền, ô ngưỡng trong Cài đặt, tiền trả trước và tiền cọc đang giữ trừ các lần hoàn kể cả lần chờ duyệt, đối chiếu tiền tuần thêm tiền hoàn tiền mặt và chuyển khoản). Chỉnh:
  - Khi chủ chưa đặt ngưỡng: mọi lần kế toán hoàn đều chờ chủ duyệt.
  - Hoàn tiền cọc: luôn cần chủ duyệt khi kế toán làm, dù dưới ngưỡng.
  - Thêm ô ghi chú tùy chọn (số tài khoản hoặc mã giao dịch).
  - Sao lưu lên 29 bảng. Làm Hoàn tiền trước, đưa Kiểm tra, chờ chủ. Sau đó mới làm phần còn lại của Bước 3 (phí ship khách chịu, hàng hoàn về, danh sách lý do, mục Đơn hủy và hoàn trong Báo cáo); đổi bảng phải nêu rõ và chờ duyệt.
  - Chủ hỏi thêm (chỉ trả lời, làm sau Bước 3): lịch sử giao dịch từng khách và dòng thời gian gộp; chỗ chừa cho "Nhật ký trao đổi" và "Hồ sơ chăm sóc" mỗi khách.
- 07/12/2026: **Hoàn tiền cho khách đã làm trên bản chạy thử, chờ chủ kiểm tra.** Điểm lưu: commit `03cd949`.
  - Màn khách có nút "Hoàn tiền cho khách" (chủ, kế toán) khi khách có tiền trả trước hoặc cọc còn trống. Chọn hoàn từ tiền trả trước hoặc một khoản cọc, số tiền (mặc định số tối đa), tiền mặt/chuyển khoản, lý do bắt buộc, ghi chú tùy chọn (số tài khoản hoặc mã giao dịch). Form báo trước có hiệu lực ngay hay cần chủ duyệt.
  - Chủ: có hiệu lực ngay. Kế toán: từ tiền trả trước đến ngưỡng thì có hiệu lực ngay; trên ngưỡng, khi chưa đặt ngưỡng, hoặc hoàn cọc thì chờ chủ duyệt ở mục Chờ duyệt (kế toán thấy "Chỉ chủ duyệt"). Bán hàng không làm được. Ngưỡng đặt trong Cài đặt, để trống được.
  - Không hoàn quá số đang có, tính cả lần đang chờ. Phần đang chờ hoàn được giữ lại, không tự trừ vào nợ; chủ từ chối thì tiền quay lại tiền trả trước (tự trừ vào nợ nếu khách đang nợ) hoặc cọc.
  - Tiền trả trước tính chung cho cả khách, không gắn vào một khoản thu (khác chi tiết thiết kế "máy chủ tự chọn khoản đang giữ tiền": cách này cho kết quả tương đương mà đơn giản hơn khi tiền trả trước đến từ nhiều lần trả). Hoàn cọc gắn vào khoản cọc được chọn.
  - Lịch sử trả tiền có dòng "Hoàn tiền cho khách (cách hoàn) · từ đâu", số tiền có dấu trừ, lý do, ghi chú, người làm, người duyệt.
  - Đối chiếu tiền tuần: thêm 2 dòng tiền hoàn (chuyển khoản, tiền mặt), tính theo ngày có hiệu lực; số theo app = thu trừ hoàn; số thực có nhập vào được phép âm (tuần hoàn nhiều hơn thu). Không phải chi phí, không đổi doanh thu.
  - Sao lưu 29 bảng. Bộ thử Hủy việc giao mục 72 sửa lại cho đúng ý (chủ đã tự làm 2 lần Hủy việc giao trên bản chạy thử; dữ liệu giữ nguyên).
- 07/12/2026: **Chủ xác nhận Hoàn tiền đạt phần chủ** (kế toán và bán hàng chủ thử sau). Chủ duyệt:
  - Thẻ "Dòng thời gian" trên màn khách (gộp mọi việc theo ngày, không đổi bảng), làm sau Bước 3b.
  - Hai bảng "Nhật ký trao đổi" và "Hồ sơ chăm sóc" như đề xuất (chỉ thêm, có phiên bản, nguồn tay hoặc AI đề xuất, chờ xác nhận, kế toán và marketing không xem nội dung), làm sau Bước 3, chưa làm tuần này. Ảnh chỉ lưu đường dẫn tới thư mục Drive riêng tư của chủ, không lưu ảnh trong app. Hồ sơ không ghi thông tin nhạy cảm của khách.
  - Bước 3a: (a) danh sách lý do chọn sẵn (Khách đổi ý, Không nhận hoặc không nghe máy, Sai địa chỉ, Hàng lỗi, Giao trễ, Khác có ghi chú) cho hủy đơn và trả hàng; (b) cột loại hủy (hủy trước giao, giao không thành) và cột ai chịu phí ship (khách hay HH86); (c) dòng "Phí vận chuyển trả hàng (khách chịu)" cộng vào công nợ trong cùng lần điều chỉnh, chủ nhập số thu thật, tạm thời không tính khoản thu thêm 4,5% (chờ cơ quan thuế xác nhận); (d) loại chi phí phát sinh "Cước trả hàng (HH86 chịu)"; (e) cước của đơn hủy tính vào chi phí tháng theo ngày hủy; (f) đơn giao không thành thì tạo khoản nợ phí riêng gắn với đơn. Đổi bảng phải nêu rõ và chờ duyệt. Bộ thử máy chủ chạy đủ, bộ trình duyệt chỉ chạy bộ liên quan.
- 07/12/2026: **Chủ duyệt thiết kế Bước 3a** và chốt: (1) phí ship khách trả tính vào lãi tháng, dòng riêng "Phí ship thu của khách", không vào tiền hàng, không vào khoản thu thêm 4,5%, gắn cờ "chờ xác nhận thuế"; (2) cước trả hàng HH86 chịu của đơn đã giao tính theo ngày ghi cước, có ghi chú trên màn hình. **Quy tắc ship tách hai chặng:**
  - Chiều đi: HH86 chịu thì đã mất, là chi phí giao hàng của đơn, không hoàn lại khi hủy hay trả, hiện là "cước mất" trong báo cáo.
  - Chiều về: ai chịu theo lỗi bên nào. Lỗi HH86 hoặc nhà sản xuất (Hàng lỗi, Giao trễ): HH86 chịu, ghi chi phí "Cước trả hàng (HH86 chịu)". Lỗi khách (Khách đổi ý, Không nhận hoặc không nghe máy, Sai địa chỉ): khách chịu, ghi khoản nợ phí. Mặc định theo mã lý do, Khác thì chủ chọn; chủ xác nhận hoặc đổi. Chỉ chủ chọn bên chịu và nhập tiền.
  - Giao không thành mà lỗi khách: cước chiều đi mặc định không thu lại, chủ có thể cộng vào số phí thu thật.
  - Đổi tên bước: 3b = hàng hoàn về và Dòng thời gian; 3c = danh sách đơn, báo cáo Đơn hủy và hoàn, Lịch sử thao tác.
- 07/12/2026: **Chủ chỉnh mục "Cước gửi/hoàn" của Bước 3a**: một ô chọn 3 trường hợp. (1) Khách tự trả nhà xe: không ghi tiền, công nợ và chi phí không đổi. (2) HH86 trả hộ, khách chịu: nhập số tiền, ghi một dòng chi phí "Cước gửi/hoàn" của đơn và đồng thời tạo khoản nợ phí đúng bằng số đó ("Phí ship thu của khách", cờ "chờ xác nhận thuế", không vào khoản thu thêm 4,5%); lãi tháng không đổi. (3) HH86 trả và HH86 chịu: nhập số tiền, chỉ ghi chi phí, công nợ không đổi, lãi giảm đúng số cước. App gợi ý theo mã lý do, chỉ chủ chọn và nhập tiền. Dòng cước hiện trong lịch sử đơn (trường hợp, số tiền, ngày ghi, người ghi), tính theo ngày ghi cước, là tiền ra trong đối chiếu tiền; báo cáo "Đơn hủy và hoàn" (3c) có cột trường hợp, số tiền cước và tổng. AI nêu thay đổi bảng, chờ duyệt.
- 07/12/2026: **Chủ duyệt toàn bộ thay đổi bảng Bước 3a; đã làm xong Bước 3a trên bản chạy thử.** Thay thế phần "lỗi bên nào" và loại chi phí "Cước trả hàng (HH86 chịu)" ở trên (không thêm hai thứ này):
  - Bảng mới "Cước gửi/hoàn" (`return_shippings`): 3 trường hợp, trả nhà xe bằng tiền mặt hay chuyển khoản, ngày ghi = hôm nay. Chỉ chủ ghi; không sửa, không xóa. "Bỏ dòng cước" bắt buộc lý do: khoản phí ship thôi tính, tiền khách đã trả cho khoản đó thành tiền trả trước.
  - Kế toán xem được các dòng cước nhưng không ghi; bán hàng chỉ thấy dòng cước của khách mình phụ trách; marketing không thấy.
  - Trường hợp 2 tạo khoản nợ phí riêng (loại `fee`) gắn với dòng cước; không tính khoản thu thêm 4,5%.
  - Lý do chọn sẵn (6 mã) cho hủy đơn, trả hàng và Hủy việc giao; loại hủy (hủy trước giao, giao không thành) và ngày hủy. Đơn cũ ghi lý do bằng chữ hiện "Lý do cũ (ghi chữ)". Gợi ý trường hợp theo mã: đổi ý, không nghe máy, sai địa chỉ → HH86 trả hộ, khách chịu; hàng lỗi, giao trễ → HH86 chịu; Khác → chủ chọn.
  - Đơn đã hủy vẫn ghi được chi phí phát sinh. Cước mất (chiều đi HH86 chịu) và chi phí của đơn hủy tính theo ngày hủy; cước gửi/hoàn tính theo ngày ghi. Đơn hủy cũ không có ngày hủy thì không vào tháng nào (N/A).
  - Đối chiếu tiền tuần thêm 2 cột cước gửi/hoàn (chuyển khoản, tiền mặt), là tiền ra. Sao lưu 30 bảng.
  - Kiểm tra với cước 40.000: trường hợp 1 không đổi gì; trường hợp 2 công nợ +40.000, chi phí +40.000, lãi không đổi, tiền ra +40.000; trường hợp 3 lãi −40.000, tiền ra +40.000.
- 07/12/2026: **Chủ duyệt bước nhỏ "Thông tin bên bán trên Phiếu giao hàng"** (làm trong lúc chủ kiểm tra 3a, không đụng phần cước):
  - Thêm 7 cột vào bảng Cài đặt đang có (không tạo bảng mới, sao lưu vẫn 30 bảng): tên cửa hàng, địa chỉ, điện thoại hoặc Zalo, mã số thuế (tùy chọn), ngân hàng (chọn từ danh sách, lưu mã ngân hàng 6 số theo chuẩn VietQR), số tài khoản, tên chủ tài khoản. Chỉ chủ sửa; chủ, kế toán, bán hàng đọc; nhật ký thay đổi có sẵn. Không ghi cứng thông tin cửa hàng trong code hay tài liệu.
  - Phiếu: đầu phiếu in tên, địa chỉ, ĐT/Zalo, MST; cuối phiếu in thông tin chuyển khoản, mã QR VietQR điền sẵn số còn phải thu, nội dung "PHIEU <số phiếu>" (không dấu, không ký hiệu #; **đổi ngày 11/12/2026**, xem mục dưới); ô ký tên người nhận và người giao. Đơn đã trả đủ thì không có mã QR. Ô nào trống thì phiếu bỏ phần đó, không báo lỗi. Thiếu ngân hàng hoặc số tài khoản thì không in phần chuyển khoản. Phiếu không có giá vốn, chi phí.
  - Mã QR vẽ ngay trong app bằng thư viện qrcode-generator 2.0.4 (MIT), lưu trong `app/vendor`, không gọi dịch vụ ngoài.
  - Bỏ dòng chữ cố định "HH86 Food · Đặc sản Hạ Long" ở đầu phiếu.
- 07/12/2026: **Nút "Lưu ảnh phiếu"** trong màn Phiếu giao hàng (chỉ ở bản gửi khách; bản nội bộ không có nút để tránh gửi nhầm tên loại đầy đủ). Bấm một lần ra ảnh PNG chỉ gồm phiếu, tên "Phieu <số>.png". Điện thoại: mở khung chia sẻ của máy (gửi Zalo); máy tính hoặc máy không có khung chia sẻ: tải ảnh về. App tự vẽ phiếu và mã QR lên khung vẽ của trình duyệt; không thêm thư viện, không gọi dịch vụ ngoài, không đổi bảng. Thu gọn bố cục phiếu: điện thoại và mã số thuế chung một dòng, phần chuyển khoản dạng "Nhãn: giá trị" bên trái, mã QR 140px bên phải.

- 11/12/2026: **Chủ đổi nội dung chuyển khoản trên Phiếu giao hàng** (mã QR, phần chuyển khoản trên phiếu và ảnh phiếu): từ "PHIEU <số phiếu>" thành "HH86 " + tên khách không dấu, không ký hiệu, in hoa, tối đa 25 ký tự tính cả "HH86 ". Số tiền điền sẵn giữ nguyên. Không đổi bảng, không thêm thư viện.
  - Tên dài: cắt ở chỗ cách giữa hai chữ; một chữ quá dài thì cắt cứng. Tên trống thì dùng phần số của mã khách.
  - Khách khác cùng tên (so sau khi bỏ dấu và cắt gọn): thêm 3 số cuối điện thoại. Thiếu điện thoại, hoặc trùng cả 3 số cuối, thì thêm phần số của mã khách (KH-0012 → 0012).
  - Việc so trùng dùng danh sách khách mà người đang mở phiếu được xem. Bán hàng chỉ thấy khách mình phụ trách, nên phiếu do bán hàng mở có thể không thêm số khi khách trùng tên thuộc người khác.
  - Bộ thử `scripts/kiem_phieu_noi_dung_ck.mjs` (20 thử, dữ liệu giả).

- 11/12/2026: **Sửa lỗi màn Hôm nay hiện "rcode.[object Object]"** dưới tên khách (chủ báo trên bản chạy thử). Nguyên nhân: commit `cdf3876` (Bước 3a) thêm hàm hiện lý do hủy/trả trùng tên với hàm hiện lý do việc của màn Hôm nay, hàm mới đè hàm cũ. Đã đổi tên hàm của màn Hôm nay; không đổi bảng, không thêm thư viện. Thêm bộ thử trình duyệt `scripts/thu_trinh_duyet_quet_man.cjs` (máy chủ giả, dữ liệu giả, 3 vai trò chủ, kế toán, bán hàng): quét màn Hôm nay, Khách hàng và hồ sơ từng khách, Nhập đơn, Báo cáo, Phiếu giao hàng; báo lỗi nếu thấy "[object Object]", "undefined", "null", "NaN" hoặc mã chữ chưa dịch. Chạy trên bản cũ thì báo lỗi đúng chỗ chủ thấy; bản đã sửa đạt 18/18. Các màn khác không có chữ lỗi.

- 11/12/2026: **Chủ duyệt thiết kế Bước 3b.** Làm Phần 1 (hàng hoàn về) trước, đưa Kiểm tra, chờ chủ nhắn "tiếp" rồi mới làm Phần 2 (thẻ Dòng thời gian trên màn khách, không đổi bảng). Phần 1:
  - Bảng mới "Hàng hoàn về" (`returned_goods`). Ghi cho: lần trả hàng đã duyệt, đơn hủy loại "giao không thành", và cả lần "Đưa về chưa giao" khi hàng về bị hỏng. Mỗi dòng: một sản phẩm, số lượng nhận lại, tình trạng "Bán lại được" hoặc "Hỏng, bỏ đi", ghi chú (ghi nguyên nhân, ví dụ lỗi nhà sản xuất), ngày ghi = hôm nay. Một sản phẩm tách được nhiều dòng. Chưa làm tình trạng "Bán xả giảm giá".
  - Bảng này thay cho cột "nhập lại kho" đã bàn trước. Dòng "Bán lại được" là nguồn để nhập lại kho khi làm kho sau này; thiết kế để nối được (mỗi dòng có sản phẩm, đơn vị, số lượng, ngày ghi, khóa riêng).
  - Hàng hỏng: số lượng × giá vốn đã ghi của dòng đơn, chụp lại lúc ghi, thành dòng "Hàng hoàn hỏng" trong lãi tháng theo ngày ghi; công nợ không đổi. Báo cáo tháng trên app và máy chủ ra cùng số, kể cả tháng đã chốt (cảnh báo vàng như cũ).
  - Chỉ chủ ghi; không sửa, không xóa; "Bỏ dòng" bắt buộc lý do. Giá vốn chỉ chủ và kế toán thấy; bán hàng thấy số lượng, tình trạng của khách mình phụ trách, không thấy giá vốn; marketing không thấy.
  - Nhãn "Chưa ghi hàng về" chỉ cho các lần trả hoặc hủy từ nay về sau, không gắn vào dữ liệu cũ.
  - Sao lưu 31 bảng. Bộ thử máy chủ: bán lại được không đổi lãi; hỏng giảm lãi đúng giá vốn × số lượng; tách một sản phẩm thành hai dòng; Bỏ dòng có lý do; phân quyền 4 vai.

- 11/12/2026: **Chủ bổ sung quy tắc Bước 3b** (chưa làm, chờ phiên sau):
  - (1) Hạn trả hàng đổi từ 30 ngày thành **14 ngày** kể từ lần giao sau cùng, là một giá trị trong Cài đặt để chủ sửa được (có nhật ký). Đây là thêm cột vào bảng Cài đặt: AI nêu rõ thay đổi bảng và chờ chủ duyệt trước khi làm.
  - (2) Dòng "Hỏng, bỏ đi" có thêm lựa chọn **ai chịu**: HH86 chịu hoặc khách chịu. Gợi ý: nhận hàng trong hạn thì HH86 chịu, quá hạn thì khách chịu; chủ đổi được. HH86 chịu: như thiết kế đã duyệt (lãi giảm giá vốn × số lượng, công nợ không đổi). Khách chịu: kết quả như thể phần hàng hỏng đó chưa từng được trả (công nợ vẫn tính tiền phần đó, lãi tháng không giảm thêm). **AI phải đề xuất cách ghi, nêu rõ nếu đổi bảng khác thiết kế đã duyệt, và chờ chủ duyệt.**
  - (3) Quá hạn vẫn cho chủ ghi nhận trả hàng, không tự chặn; app chỉ hiện cảnh báo "Quá hạn trả hàng" và gợi ý khách chịu.
  - (4) Thêm ca thử: trong hạn hỏng HH86 chịu; quá hạn hỏng khách chịu; đổi ý trong hạn hỏng mặc định HH86 chịu; đổi hạn trong Cài đặt có hiệu lực.
- 11/12/2026: **Trạng thái Bước 3b Phần 1: đang làm dở, chưa chạy thử, chưa áp lên bản chạy thử.**
  - **Vướng:** khóa Supabase của môi trường đám mây bị Supabase từ chối ("Invalid access token"), nên chưa áp được bảng, chưa chạy được bộ thử và thử sao lưu trên bản chạy thử. Chủ sẽ đổi khóa và mở phiên mới.
  - **Đã viết:** `supabase/migrations/20261211100000_hang_hoan_ve.sql` (bảng `returned_goods`, quy tắc ghi và Bỏ dòng, quyền 4 vai, giá vốn chỉ chủ và kế toán đọc qua hàm `hh86_gia_von_hang_hoan`, mốc nhãn "Chưa ghi hàng về" qua hàm `hh86_hang_hoan_tu`, dòng `returned_discard` trong `month_figures`, sao lưu 31 bảng). File này **chưa chạy lần nào**, kể cả trên cơ sở dữ liệu tạm, và **chưa có** các quy tắc bổ sung ở mục trên (hạn 14 ngày, ai chịu).
  - **Còn thiếu:** đề xuất cách ghi "khách chịu" (chờ chủ duyệt); cột hạn trả hàng trong Cài đặt (chờ duyệt); bộ thử máy chủ `supabase/tests/hang_hoan_ve_kiem_thu.sql`; `supabase/sao-luu/sao_luu.py` thêm `returned_goods` (31 bảng); `supabase/README.md`; app: nạp dữ liệu, nút "Ghi hàng hoàn về", "Bỏ dòng", nhãn "Chưa ghi hàng về", cảnh báo "Quá hạn trả hàng", dòng "Hàng hoàn hỏng" ở báo cáo tháng (app và máy chủ cùng số); chữ trong `messages/vi.js`; thử trình duyệt; áp lên bản chạy thử và thử sao lưu ra 31 bảng.
  - **Cách chạy bộ thử máy chủ khi chưa có khóa:** dựng PostgreSQL 16 có sẵn trong máy làm việc, thêm phần giả lập Supabase tối thiểu (vai trò `anon`, `authenticated`, `service_role`; bảng `auth.users`; hàm `auth.uid()` đọc `request.jwt.claim.sub`), chạy lần lượt mọi file `migrations`, rồi chạy bộ thử bằng `psql`. Đã kiểm: bộ thử Bước 3a chạy theo cách này ra 86/86, giống trên Supabase. Đây chỉ là bước thử trước; vẫn phải chạy lại trên bản chạy thử khi có khóa.

- 11/12/2026: **Chủ duyệt đề xuất bổ sung Bước 3b** (hạn trả hàng và "ai chịu"), kèm một chỉnh: khách chịu áp dụng cả khi hủy (chờ đề xuất chi tiết):
  - Bảng Cài đặt thêm `return_days` (hạn trả hàng, mặc định 14, từ 1 đến 365, chỉ chủ sửa, có nhật ký). Máy chủ và app đọc ô này thay số 30. Quá hạn không chặn: chủ vẫn ghi, app hiện cảnh báo "Quá hạn trả hàng" và gợi ý khách chịu; kế toán, bán hàng ghi quá hạn thì chờ chủ duyệt như trước.
  - Hàng hoàn về: cột `payer` (ai chịu: HH86 hoặc khách, bắt buộc khi hỏng), gợi ý theo hạn (trong hạn HH86 chịu, quá hạn khách chịu, không phụ thuộc lý do), chủ đổi được.
  - Khách chịu khi trả hàng: máy chủ ghi dòng điều chỉnh ngược loại mới `customer_bears` ("Khách chịu hàng hỏng"), cùng sản phẩm, số lượng, đơn giá, đã duyệt; công nợ tính lại phần đó (gồm thu thêm như đơn gốc), lãi tháng không giảm thêm. Cột `returned_goods.charge_adjustment_id`. Bỏ dòng thì máy chủ ghi dòng điều chỉnh trừ lại; tiền dư thành trả trước như Bước 1. Chỉ máy chủ tạo loại này.
  - Sao lưu vẫn 31 bảng. Bộ thử Phần 2 cũ (hạn 30 ngày) sửa theo hạn trong Cài đặt.

- 11/12/2026: **Chủ chốt thêm cho Bước 3b** (thay phần gợi ý "theo hạn" ở trên): chủ thường tự xử lý để khách không trả hàng; khi bắt buộc nhận lại thì kiểm chất lượng, hàng hỏng thì khách chịu.
  - Gợi ý "ai chịu" theo **lý do trả**: Hàng lỗi, Giao trễ → HH86 chịu; Khách đổi ý, Không nhận hoặc không nghe máy, Sai địa chỉ → khách chịu; Khác → chủ chọn. Chủ đổi được. Quá hạn vẫn hiện cảnh báo "Quá hạn trả hàng".
  - Hạn trả hàng mặc định **14 ngày** (chủ sửa trong Cài đặt).
  - **Duyệt "khách chịu khi đơn bị hủy"** (giao không thành, Hủy việc giao, Đưa về chưa giao): máy chủ tạo khoản nợ riêng loại `damage` ("Tiền hàng hỏng khách chịu") = số lượng × đơn giá dòng đơn + thu thêm theo tỉ lệ đơn, hạn trả theo số ngày trả nợ của khách; lãi tháng theo ngày ghi cộng tiền hàng và giá vốn phần đó; bỏ dòng thì khoản nợ thôi tính, tiền đã trả thành trả trước. `receivables.returned_goods_id`, nguồn `damage` của `credit_releases`. Sao lưu vẫn 31 bảng.

- 11/12/2026: **Trạng thái Bước 3b Phần 1: đã viết xong phần máy chủ và app, đã chạy thử trên cơ sở dữ liệu tạm** (thay mục "đang làm dở" ở trên).
  - Máy chủ: `20261211100000_hang_hoan_ve.sql` đã gồm hạn 14 ngày trong Cài đặt, ai chịu, khách chịu khi trả hàng (`customer_bears`) và khi hủy (khoản nợ `damage`). Liên kết khoản nợ hàng hỏng đi qua cột `receivables.returned_goods_id` (cùng cách khoản phí ship), **không thêm** cột `returned_goods.charge_receivable_id` như đề xuất ban đầu.
  - App: nút "Ghi hàng hoàn về" (chủ), "Bỏ dòng" (chủ, bắt buộc lý do), nhãn "Chưa ghi hàng về" (chủ, kế toán; chỉ từ mốc áp dụng), cảnh báo "Quá hạn trả hàng", giá vốn hàng về chỉ chủ và kế toán thấy, dòng "Hàng hoàn hỏng" trong lãi tháng, ô "Hạn trả hàng" trong Cài đặt.
  - Gợi ý ai chịu trong app: **quá hạn → khách chịu; trong hạn → theo lý do trả.** Vì vậy ca thử cũ "đổi ý trong hạn, hỏng, mặc định HH86 chịu" không còn đúng: Khách đổi ý giờ gợi ý khách chịu.
  - Hạn 14 ngày: từ ngày thứ 15 sau lần giao sau cùng, kế toán và bán hàng ghi trả hàng sẽ chờ chủ duyệt (trước là từ ngày 31).
  - Đã kiểm trên cơ sở dữ liệu tạm: bộ thử máy chủ `hang_hoan_ve` 86/86 và 11 bộ cũ liên quan đều đạt; số lãi tháng của app khớp máy chủ (4 tháng, 2 thời điểm, có cả khoản nợ hàng hỏng); thử logic `scripts/kiem_hang_hoan_ve.mjs` 34/34; thử trình duyệt `scripts/thu_trinh_duyet_hang_hoan_ve.cjs` 50/50 và quét màn 18/18.
  - 11/12/2026: **Đã áp lên bản chạy thử** (khóa Supabase mới có quyền ghi Database, chủ tự tạo và lưu qua ô nhập khóa). Bản chạy thử có 31 bảng, hạn trả hàng 14 ngày. Trên bản chạy thử: `hang_hoan_ve` 86/86 và 11 bộ cũ liên quan đều đạt (bộ thử chạy trong một giao dịch rồi hủy, không để lại dữ liệu); thử sao lưu thật (`sao_luu.py xuat`) ra 31 bảng. Sửa mục 24 của bộ `thong_tin_cua_hang`: chỉ xét nhật ký ghi trong lần chạy thử, vì bản chạy thử đã có một dòng nhật ký thật từ trước (lỗi của bộ thử, không phải của app).
  - 11/12/2026: chủ bảo đưa app lên: đã đưa bản eba5799 lên bản chạy thử trên Cloudflare (Version ID 8c6167b7…), 13/13 file trên mạng khớp bản vừa dựng, config.js có khóa publishable. Chờ chủ kiểm tra rồi nhắn "tiếp" để làm Phần 2 (thẻ Dòng thời gian).
  - 11/12/2026: chủ thử trả hàng trên bản chạy thử và hỏi chỗ xem lịch sử trong Báo cáo. Đã giải thích: lịch sử nằm ở hồ sơ khách (lịch sử đơn); khách chịu thì lãi không đổi nên Báo cáo không có dòng. **Chủ chốt giữ mục "Đơn hủy và hoàn" trong Báo cáo ở Bước 3c**, không làm sớm.
- 11/12/2026: **Bước 3b Phần 2 (thẻ "Dòng thời gian") đã làm và đã đưa lên bản chạy thử** (chủ bảo; bản c740ed7, Version ID 7993520f…, 13/13 file trên mạng khớp bản vừa dựng). Chờ chủ kiểm tra. Điểm lưu trước khi đổi giao diện: commit `c7a7be7`.
  - Màn khách có thẻ "Dòng thời gian" (dưới nút Tạo đơn, trên Lịch sử đơn): gom việc theo ngày, mới nhất trước; mỗi ngày một tiêu đề, mỗi việc có giờ ghi. Gồm: tạo đơn, giao đơn, xin hủy, hủy đơn, điều chỉnh, Hủy việc giao, cước gửi/hoàn, hàng hoàn về, trả tiền và đặt cọc, tiền dư, hoàn tiền, trừ cọc, liên hệ, đối chiếu số dư.
  - Hiện 15 việc đầu, nút "Xem thêm" mỗi lần thêm 15. Thẻ chỉ để xem, không có nút thao tác (thao tác vẫn ở Lịch sử đơn).
  - Không đổi bảng, không thêm thư viện. Chỉ đọc dữ liệu app đang tải, nên ai thấy gì theo đúng quyền hiện tại; giá vốn hàng hoàn về vẫn chỉ chủ và kế toán thấy.
  - Khoản thu xếp theo ngày trả tiền (giờ chỉ hiện khi ghi đúng ngày đó). Đơn hủy qua "Hủy việc giao" chỉ hiện một dòng Hủy việc giao, không thêm dòng "Hủy đơn".
  - Bộ thử: `scripts/kiem_dong_thoi_gian.mjs` 15/15; thử trình duyệt Hàng hoàn về (thêm phần thẻ) 68/68; quét màn 18/18.

- 11/12/2026: **Chủ đổi quy tắc quyền xem giá vốn (đảo lại quy tắc "giá vốn chỉ chủ xem" ngày 06/12/2026), đang chờ chủ duyệt phạm vi chi tiết:**
  - Kế toán được **xem** giá vốn sản phẩm, giá vốn dòng đơn, hàng hoàn hỏng, chi phí phát sinh, chi phí tháng để làm báo cáo; **không được sửa**. Bán hàng và marketing vẫn không thấy.
  - Nhật ký thay đổi: chỉ chủ đọc thẳng; kế toán đọc qua hàm máy chủ, hàm chỉ che những gì vẫn chỉ chủ xem (không che giá vốn nữa).
  - Phần B của Bước 3c (báo cáo Đơn hủy và hoàn) và các bộ thử sửa theo quy tắc mới.
  - Chưa làm các phần A, B, C của Bước 3c cho đến khi chủ duyệt phạm vi này. AI đã liệt kê bảng, cột, hàm, màn sẽ đổi và phần vẫn chỉ chủ (nhóm Lương), chờ chủ trả lời "duyệt".
- 14/12/2026: **Chủ duyệt phạm vi đổi quyền xem giá vốn cho kế toán** (như bảng AI liệt kê) và **chọn cách (a) cho Lãi ròng**: kế toán thấy chi phí chung không gồm Lương và dòng **"Lãi ròng trước Lương (chưa trừ Lương)"**; lãi ròng thật và tổng Lương chỉ chủ thấy. Kế toán không được suy ra Lương từ bất kỳ con số nào hiển thị (bộ thử phải có ca kiểm này). Thứ tự: (1) sửa quyền và các hàm `hh86_nhat_ky`, `hh86_lan_chot_thang`, `hh86_so_lieu_thang` kèm bộ thử, áp lên bản chạy thử; (2) báo cáo, chờ "tiếp" rồi mới làm A, B, C của Bước 3c.
  - Xong phần (1) (14/12/2026): migration `20261214100000_ke_toan_xem_gia_von.sql` đã áp lên bản chạy thử. Bộ thử mới `ke_toan_gia_von_kiem_thu.sql` (58 mục) đạt trên máy tạm và bản chạy thử; ca "không suy ra Lương": mọi thứ kế toán thấy (số liệu tháng, lần chốt, chi phí chung, loại chi phí, nhật ký, cả lỗi khi thử ghi số âm vào nhóm Lương) giống hệt trước và sau khi chủ thêm Lương, và không chứa số Lương, tổng chi phí chung có Lương hay lãi ròng thật. Đã thử cố ý làm lộ Lương thì bộ thử báo không đạt. Lưu ý: dòng chi phí được che theo cờ "nhóm Lương" hiện tại của loại; chỉ chủ đổi được cờ này. Giao diện app chưa đổi (kế toán vẫn chưa thấy các màn giá vốn); các màn đã duyệt cho kế toán làm sau khi chủ đồng ý.
  - Màn hình cho kế toán (14/12/2026, chủ chọn làm trước Bước 3c), chỉ xem:
    - Báo cáo: "Lãi theo tháng", "Giá vốn đã điều chỉnh" và khối mới "Giá vốn sản phẩm hiện tại". Chủ vẫn xem, sửa giá vốn ở Cài đặt.
    - Chi phí tháng: không có dòng nhóm Lương. Ghi rõ "Chi phí chung (không gồm Lương)" và "Lãi ròng trước Lương (chưa trừ Lương)". Không có ô nhập, không chốt, không mở lại. Vẫn thấy cảnh báo thiếu giá vốn và đơn chưa duyệt lãi.
    - Hồ sơ khách: nút "Xem giá vốn & lãi" trên từng đơn, gồm giá vốn từng dòng, chi phí phát sinh và lãi của đơn, chỉ xem.
    - Lần chốt tháng: app của kế toán đọc qua `hh86_lan_chot_thang`, không đọc thẳng bảng.
    - Giữ chỉ chủ: "Chờ duyệt lãi", nhắc chi phí tháng ở Hôm nay, ô giá vốn và chi phí phát sinh khi ghi đơn, Cài đặt.
    - Kiểm tra: bộ thử trình duyệt `scripts/thu_trinh_duyet_ke_toan_gia_von.cjs` (68 mục, 3 vai), có mục kiểm không màn nào của kế toán hiện số Lương, tổng chi phí chung có Lương hay lãi ròng thật.
  - **Đang ở đâu (14/12/2026):** đã xong màn hình cho kế toán (commit `3898eb7`, đã đẩy lên nhánh). Quyền máy chủ (migration `20261214100000`) đã áp lên bản chạy thử. **Chờ đưa lên Cloudflare:** lần đưa lên ngày 14/12/2026 không được vì khóa Cloudflare đã hết hạn; AI không gia hạn, không đổi cài đặt. Chủ đổi khóa xong thì đưa bản này lên, rồi chủ làm danh sách "Kiểm tra" màn kế toán. **Đã đưa lên Cloudflare ngày 14/12/2026** (Version `9283fa4f`, 13/13 file khớp) sau khi chủ sửa hạn khóa; chờ chủ làm danh sách "Kiểm tra". Sau đó chờ chủ nhắn "tiếp" mới làm phần A, B, C của Bước 3c.
- 14/12/2026: **Chủ nhắn "tiếp": bắt đầu Bước 3c.** Theo thiết kế AI đề xuất hôm trước (chủ chưa chọn chỗ đặt Danh sách đơn nên AI làm theo đề xuất: trong Báo cáo, thay khối "Đơn đã giao"). Làm từng phần, mỗi phần chờ "tiếp".
  - **Phần A, Danh sách đơn:** khối "Đơn đã giao" trong Báo cáo đổi tên thành "Danh sách đơn", thêm 5 nút lọc: Đã giao (mặc định, giống hệt khối cũ), Chờ giao, Đã hủy, Có điều chỉnh/trả hàng, Tất cả. Dùng chung kỳ đang xem và ô lọc tên khách.
    - Ngày xếp: đơn đã giao theo ngày giao; đơn đã hủy theo ngày hủy (giờ Việt Nam); đơn chờ giao theo ngày hẹn giao (chưa hẹn thì ngày đặt). Màn ghi rõ cách xếp.
    - Nhãn trên từng đơn: chờ giao, đã hủy kèm loại hủy, đã đưa về chưa giao, đã sửa, có sửa chờ duyệt, có hàng hoàn về.
    - Bấm đơn đã giao mở phiếu giao như cũ; đơn chờ giao, đã hủy mở hồ sơ khách. Tháng không có đơn đã giao vẫn có khối này.
    - Chủ hỏi (14/12/2026): ô tìm có tìm đơn không, khách trùng tên phân biệt sao. Đã thêm: ô tìm nhận số đơn ("203" hoặc "#203" ra đúng đơn đó), mã khách ("KH-0001", "kh0001") và tên khách như cũ. Gõ chỉ số thì hiểu là số đơn. Mỗi đơn hiện mã khách cạnh tên để phân biệt khách trùng tên. Đang tìm thì tự mở các ngày có kết quả.
    - Đã đưa phần A lên Cloudflare ngày 14/12/2026 (commit `737eac0`, Version `5a8aec41`), chờ chủ làm "Kiểm tra".
    - Không đổi bảng, không thêm thư viện. Ai thấy đơn nào giữ như cũ (bán hàng chỉ thấy khách mình phụ trách). Không có giá vốn.
    - Bộ thử: `scripts/kiem_danh_sach_don.mjs` 25/25; trình duyệt `scripts/thu_trinh_duyet_danh_sach_don.cjs` 66/66 (chủ, kế toán, bán hàng); các bộ trình duyệt cũ vẫn đạt.
  - 14/12/2026: **Chủ duyệt phần A, cho làm tiếp B và C một mạch**, kèm 3 bổ sung cho phần A (commit `f245831`):
    - Ô tìm nhận thêm ngày ("14/12", "14/12/2026", "2026-12-14", "14-12-26", "14.12.2026"). Tìm số đơn hoặc ngày thì tìm trong mọi kỳ, mọi trạng thái (màn ghi rõ); tìm tên, mã khách thì theo kỳ và nút lọc đang chọn.
    - Lối tắt "Tìm đơn" cạnh tiêu đề tab Nhập đơn: mở Danh sách đơn ở nút "Tất cả", con trỏ đặt sẵn trong ô tìm.
    - Đơn đã hủy hiện lý do, người hủy, và tiền đã trả của đơn: đã chuyển sang trả trước, đang giữ làm cọc, hoặc chưa trả gì. Nút "Hoàn tiền" chỉ hiện khi có tiền đã chuyển và người xem là chủ hoặc kế toán (quy tắc hoàn tiền cũ). Không có giá vốn.
    - **Giới hạn:** bảng đơn chưa có cột "người hủy". App chỉ biết người xin hủy và người duyệt (đơn qua bước xin hủy), hoặc người hủy đơn giao không thành. Chủ hoặc kế toán hủy thẳng thì chưa hiện tên. AI đề xuất thêm cột `orders.cancelled_by` (máy chủ tự ghi khi hủy, điền lại đơn cũ từ nhật ký).
    - 14/12/2026: **Chủ duyệt cột người hủy.** Điểm lưu trước khi làm: commit `1aac026`. Migration `20261214200000_nguoi_huy_don.sql`, đã áp lên bản chạy thử:
      - Máy chủ ghi người đang đăng nhập đúng lúc đơn chuyển sang Đã hủy (chủ hủy thẳng, chủ duyệt yêu cầu hủy, bán hàng hủy đơn nháp, duyệt "Hủy cả đơn"). Máy chủ tự hủy thì để trống. Không ai gõ tay được; tạo đơn luôn trống.
      - Đơn đã hủy từ trước: điền lại từ nhật ký (người làm lần đổi sang Đã hủy). Vì đơn đã hủy bị khóa mọi ô, lúc điền lại tắt riêng lớp khóa rồi bật lại ngay, cùng một giao dịch; lần điền lại có trong nhật ký. Bản chạy thử: 4 đơn đã hủy, điền được 3, 1 đơn không có người làm trong nhật ký nên để trống.
      - Không đổi quyền: ai đọc được đơn thì đọc được cột này.
      - App: dòng đơn hủy ghi "{người xin} xin hủy, {người hủy} duyệt" hoặc "{người hủy} hủy". Lịch sử thao tác hiện tên thay mã ở các ô người.
      - Bộ thử `supabase/tests/nguoi_huy_don_kiem_thu.sql` 33/33 (máy và bản chạy thử); phan2, huy_giao, buoc0, cuoc_gui_hoan vẫn đạt.
  - **Phần B, báo cáo "Đơn hủy và hoàn"** (14/12/2026, commit `82ad00e`): khối mới trong Báo cáo theo kỳ đang xem.
    - Các lần: hủy đơn (theo ngày hủy), trả hàng (theo ngày ghi), đưa về chưa giao (theo ngày duyệt). Mỗi lần có loại, số đơn, khách, lý do, tiền hàng giảm. Đếm theo lý do.
    - Cước gửi/hoàn theo trường hợp (khách tự trả, HH86 trả khách chịu, HH86 chịu) và hàng hoàn về (bán lại, hỏng, ai chịu). Tổng cước HH86 chịu, chi phí đơn hủy, giá vốn hàng hỏng ra cùng số với "Lãi theo tháng".
    - Chủ, kế toán thấy đủ. Bán hàng chỉ thấy khách mình, không có tiền cước, chi phí, giá vốn. Marketing không thấy khối này.
    - Không đổi bảng, không thêm thư viện. Bộ thử `scripts/kiem_don_huy_hoan.mjs`, thêm ca trong bộ trình duyệt Danh sách đơn.
  - **Phần C, "Lịch sử thao tác"** (14/12/2026): nút trong Báo cáo, chỉ chủ và kế toán; chỉ xem.
    - Đọc qua hàm máy chủ `hh86_nhat_ky` đã có. Kế toán không thấy chi phí nhóm Lương, sao lưu, ô Lương của lần chốt (máy chủ lọc, đã làm và thử ở bước quyền kế toán).
    - Lọc theo khoảng ngày (mặc định 7 ngày gần nhất), người làm, loại việc (30 bảng có nhật ký, tên tiếng Việt). Mỗi dòng: giờ, người làm (máy chủ tự làm thì ghi "Hệ thống"), việc gì, đơn số mấy, khách nào. Tạo đơn và đổi trạng thái đơn có câu riêng.
    - Bấm một dòng xem trước và sau của các ô đã đổi. Mỗi lần tải tối đa 500 thao tác; đủ 500 thì nhắc chọn khoảng ngắn hơn.
    - Không đổi bảng, không thêm thư viện. Bộ thử `scripts/kiem_lich_su.mjs`, trình duyệt `scripts/thu_trinh_duyet_lich_su.cjs`.
  - **Đang ở đâu (14/12/2026):** phần A đã lên Cloudflare (Version `5a8aec41`). Bổ sung A, phần B, phần C mới nằm trên nhánh, **chưa đưa lên Cloudflare**; chờ chủ bảo đưa lên. Cột người hủy đã làm. **Đã đưa lên Cloudflare ngày 14/12/2026** (commit `132aa8e`, Version `ed63a848`, 13/13 file khớp): bổ sung A, phần B, phần C, người hủy; chờ chủ làm "Kiểm tra".
  - Phát hiện khi rà (11/12/2026): từ 06/12/2026 kế toán vẫn đọc được giá vốn và chi phí qua nhật ký thay đổi (`audit_log` cho chủ và kế toán đọc). App không hiện nhật ký nên chỉ lộ khi gọi thẳng máy chủ. Theo quy tắc mới, phần còn cần che là nhóm Lương.

- 14/12/2026: **Soát chéo (Duet và Codex), PR nháp "Bản soát chéo - KHÔNG GỘP".** Điểm lưu trước khi sửa: commit `59ea995`. Mỗi mục có ca thử tái hiện trước; chỉ sửa mục tái hiện được.
  - Nhóm 1 (commit `cdbd7c8`), migration `20261214300000_soat_cheo_nhom1.sql`:
    - (1) Trả hàng, giao thiếu, giao nhầm, giảm giá không vượt số đã giao (tính cả các điều chỉnh đang chờ); khóa dòng đơn khi kiểm.
    - (2) Ghi thu và trừ tiền trả trước khóa khách trước, hai người thu cùng lúc không làm nợ âm.
    - (3) **Quyết định:** ngày giao và ngày thu do máy chủ đặt theo giờ Việt Nam khi bấm từ app; app không gửi ngày. Ngoại lệ: quyền hệ thống (nhập dữ liệu cũ) vẫn ghi ngày cũ được. Ngày thu không được ở tương lai.
    - (4) Đơn có chiết khấu, trả hàng thì phần chiết khấu được trả lại theo tỉ lệ cộng dồn; trả hết thì nợ hàng về 0, không âm.
  - Nhóm 2 (commit `5005f9f`), migration `20261214400000_soat_cheo_nhom2.sql`:
    - (5) Điều chỉnh làm tăng nợ: tự trừ tiền trả trước. (6) Hạn 14 ngày tính theo ngày giao. (7) Hạn tính theo lúc ghi, không theo lúc duyệt.
    - (8) Hủy đơn sau khi khách chịu hàng hỏng: giữ khoản khách chịu; trả hàng và hủy đơn cùng lúc: phiên sau chờ phiên trước; tổng hàng hoàn mọi nguồn không vượt số giao.
    - (9) App tính tiền dòng bằng số nguyên như máy chủ (hết lệch 1đ). (10) **Hàm mới `hh86_ghi_tra_hang`:** ghi trả hàng và cước trong một lần, gửi lại không ghi lặp. Còn lại: đường "hủy giao kèm cước" vẫn hai lần gọi. (11) Tổng phải trả 0đ thì không tạo khoản thu.
  - Test bổ sung (chỗ người soát chưa kiểm): cọc, hoàn cọc, tháng đã chốt (ở `soat_cheo_kiem_thu.sql`), thao tác đồng thời (`supabase/tests/dong_thoi/chay.sh`, 14 ca). **Tìm thêm một lỗi thật:** hai người trừ cùng một khoản cọc cùng lúc thì cả hai lọt, tổng trừ vượt cọc. Đã sửa bằng migration `20261214500000_khoa_khach_tru_coc.sql` (chỉ đổi hàm kiểm tra: khóa khách trước khi tính cọc còn lại).
  - Tháng đã chốt: giữ thiết kế hiện tại (chỉ khóa chi phí tháng; điều chỉnh, cước, hủy giao vẫn ghi được và được đánh dấu). Đã có ca thử.
  - Đã áp lên bản chạy thử (14/12/2026, chủ cho phép, chỉ dữ liệu giả): `20261214300000`, `20261214400000`, `20261214500000`. 21 bộ thử đạt trên bản chạy thử.
  - 14/12/2026: **Chủ duyệt 12A, 13, 14, 15, 16.** Điểm lưu trước khi làm: commit `27089af`. Migration `20261214600000_soat_cheo_nhom3.sql`:
    - (12A) Loại chi phí đã có khoản chi thì không đổi được dấu "Nhóm Lương", cả hai chiều (`HH86_SALARY_FLAG_LOCKED`); muốn khác thì tạo loại mới. Màn Cài đặt khóa ô này và ghi lý do.
      **Điều kiện của chủ cho dự án chính thức:** phải tạo loại chi phí Lương và đánh dấu "Nhóm Lương" **trước** khi ghi khoản chi đầu tiên vào loại đó (ghi rồi thì không đổi dấu được nữa).
    - (13) Tiền cước của đơn: sau khi tạo đơn chỉ chủ (và máy chủ) sửa được, ở mọi trạng thái; kế toán chỉ xem. Lúc tạo đơn, người tạo (kể cả bán hàng) vẫn ghi cước được như cũ.
    - (14) Bốn hàm tiền (giá vốn hiện tại, nợ khách, tiền theo tuần, tiền trả trước) tự kiểm vai trò: chủ, kế toán, máy chủ. Khi chạy trong quy tắc tự động của bảng thì luôn được, nên bán hàng ghi đơn, thu tiền, xin trừ cọc vẫn chạy (đã có ca thử, cả bộ thử đồng thời).
    - (15) "Đưa về chưa giao": máy chủ chụp cước chiều đi (số tiền, người chịu) vào yêu cầu lúc gửi và lúc duyệt, có nhật ký, rồi để trống cước trên đơn. Giao lại thì ghi cước mới. Ví dụ 30.000 + 40.000: sổ thấy đủ cả hai. Số liệu tháng có dòng "cước chiều đi của lần giao bị Đưa về chưa giao" (theo ngày duyệt); báo cáo "Đơn hủy và hoàn" cộng khoản này vào chi phí.
    - (16) Bán hàng không đọc được lãi tối thiểu mỗi kg, ngưỡng hoàn tiền, mốc doanh thu năm. Chủ, kế toán đọc qua hàm `hh86_cai_dat_rieng`. Đã kiểm: app bán hàng không dùng lãi tối thiểu (cảnh báo lãi thấp chỉ hiện cạnh giá vốn, mà bán hàng không thấy giá vốn), nên không mất cảnh báo nào. Gỡ TRUNCATE, REFERENCES, TRIGGER của 13 bảng mới; bảng tạo sau này không tự có các quyền đó, người chưa đăng nhập không tự có quyền gì.
  - Làm nốt (14/12/2026): (a) hàm `hh86_ghi_huy_giao` (migration `20261214700000_ghi_huy_giao_mot_lan.sql`): "Hủy việc giao" kèm cước ghi trong một lần gọi, gửi lại không ghi lặp; app đã dùng. (b) Bộ thử trình duyệt mới `scripts/thu_trinh_duyet_ghi_mot_lan.cjs` (3 vai): trả hàng và hủy việc giao đi qua hàm máy chủ, mất mạng bấm lại gửi đúng mã cũ; kèm kiểm mục 12A, 15, 16 trên màn hình.
  - 14/12/2026: **Chủ duyệt, đã áp `20261214600000`, `20261214700000` lên bản chạy thử và đưa app lên Cloudflare liền nhau** (Version `577648d7`, 13/13 file khớp). Trước đó đã chạy đủ 22 bộ thử trên bản chạy thử với hai thay đổi này (trong giao dịch rồi hủy): đều đạt. Sao lưu thủ công sau khi đưa lên: 31/31 bảng, dòng Cài đặt đủ 19 cột (kể cả lãi tối thiểu, ngưỡng hoàn tiền, mốc doanh thu). Chờ chủ tự thử trên điện thoại.
  - Ghi chú mục 14: phần kiểm vai trò trong bốn hàm là **mới thêm** ngày 14/12/2026; trước đó chỉ dựa vào việc phần `private` không mở ra ngoài.
  - 14/12/2026: **Đợt soát Codex (các thay đổi `27089af` đến `3c6bff5`).** Điểm lưu trước khi làm: `3c6bff5`. Mỗi mục có ca tái hiện trước khi sửa (`supabase/tests/soat_cheo_codex_kiem_thu.sql`, `supabase/tests/khop_lai_thang/`, thêm ca ở `dong_thoi/chay.sh` và `scripts/thu_trinh_duyet_ghi_mot_lan.cjs`). Cả 12 mục đều tái hiện được. Đã sửa 10 mục, mục 1 và 10 chờ chủ duyệt.
    - (2) Lãi tháng trên app chưa cộng cước chiều đi của lần giao bị "Đưa về chưa giao", nên lệch với máy chủ. Đã sửa ở app; bộ thử `khop_lai_thang` so app với máy chủ, 16/16 khớp.
    - (3) Khách chịu hàng hỏng: hoàn lại đúng tiền hàng **sau chiết khấu** của phần trả, theo tỉ lệ, cộng dồn (5 kg × 200.000, chiết khấu 100.000, thu thêm 4,5%: trả hết rồi khách chịu cả thì nợ 940.500, không phải 1.045.000). Migration `20261214800000_soat_cheo_codex.sql`.
    - (4) Trả hàng cùng lúc chủ hủy đơn: khóa các dòng đơn **trước**, rồi mới đọc đơn còn "đã giao" không (cùng migration).
    - (5) **Màn hình mới (chỉ chủ):** nút "Sửa cước giao" ở đơn shop trả cước. Sau "Đưa về chưa giao" có nhắc "Chưa nhập cước cho lần giao lại", form hiện cước lần trước để đối chiếu.
    - (6) Gửi lại **cùng mã** lần ghi mà **khác nội dung** (đổi số kg, thêm cước, khác đơn): máy chủ báo `HH86_REQUEST_CONFLICT`, không ghi gì; app báo bằng lời và tải lại để xem. **Quyết định:** không tự tạo mã mới khi đổi nội dung, vì lần trước có thể đã lưu (mất mạng lúc nhận trả lời), tạo mã mới sẽ ghi hai lần. Migration `20261214900000_soat_cheo_codex_nhom2.sql`.
    - (7) Giới hạn hàng hoàn về tính **theo từng lần giao**: giao → đưa về (hàng về 5 kg) → giao lại → khách trả 2 kg thì ghi được 2 kg hàng về. Trong cùng một lần giao vẫn chặn cộng quá số giao.
    - (8) Trần trả hàng thêm **theo từng dòng đơn** (hai dòng cùng sản phẩm khác giá): trả quá số của dòng thì bị chặn.
    - (9) Phần chiết khấu của mỗi lần bớt hàng được **tính lại lúc duyệt**, chỉ dựa trên các lần đã duyệt trước nó. Có lần đang chờ bị từ chối ở giữa thì cũng không lệch 1đ.
    - (11) Ghi khoản chi đầu tiên và đổi dấu "Lương" cùng lúc: ghi khoản chi khóa dòng loại chi phí; lần đổi dấu chờ rồi kiểm lại nên bị chặn. Migration `20261214950000_soat_cheo_codex_nhom3.sql`.
    - (12) Hai người cùng thu tiền (hoặc cùng giao hai đơn) của một khách có thể bị máy chủ hủy một phiên vì khóa chéo (đã tái hiện). Sửa: khóa khách ngay trước khi ghi khoản thu hoặc khoản nợ, nên phiên sau chờ. Nếu vẫn gặp, app báo "Có người khác đang ghi cùng lúc nên lần này máy chủ chưa lưu gì. Bấm lưu lại.", giữ nguyên form để bấm lại.
    - 14/12/2026 **chủ duyệt 1 và 10**, migration `20261214960000_vai_tro_he_thong.sql`:
      (1) **Quyết định:** chỉ coi là "hệ thống" khi không có ai đăng nhập. Có người đăng nhập mà hồ sơ bị khóa hoặc không có hồ sơ thì vai trò là `none`, mọi kiểm tra đều chặn (kể cả trong hàm quyền cao). Chủ bị khóa không đọc được lãi tối thiểu, ngưỡng hoàn tiền, mốc doanh thu.
      (10) `private.refund_limit()` gọi thẳng chỉ chủ, kế toán, hệ thống; trong trigger hoàn tiền thì luôn được (kế toán hoàn dưới ngưỡng vẫn duyệt ngay).
    - 14/12/2026: chủ cho áp cả bốn migration (`20261214800000`, `20261214900000`, `20261214950000`, `20261214960000`) lên bản chạy thử và đưa app lên Cloudflare liền nhau. Trước khi áp: 23/23 bộ thử máy chủ đạt trên bản chạy thử (trong giao dịch rồi hủy).
      **Đã áp và đưa lên** (14/12/2026): bản chạy thử có đủ đến `20261214960000`. App lên Cloudflare: Version `cf62de0b`, 13/13 file khớp. Sao lưu thủ công sau khi đưa lên: 31/31 bảng, dòng Cài đặt đủ 19 cột. Chờ chủ tự thử trên điện thoại.
  - 14/12/2026: **sửa 3 ca biên hiếm** (Codex báo ở `835e392`). Điểm lưu: `7fecd01`. Migration `20261214970000_ca_bien_hiem.sql` (chỉ sửa hàm) và app:
    - Đơn chiết khấu 100% có hàng hỏng khách chịu, hủy đơn: phần khách chịu bằng 0 nên không tạo khoản nợ riêng, nhưng **giá vốn hàng hỏng vẫn vào lãi tháng** (máy chủ và app). "Bỏ dòng" sau khi hủy làm được (không ghi điều chỉnh vào đơn đã hủy). Báo cáo "Đơn hủy và hoàn" vẫn liệt kê dòng đó với giá vốn.
    - "Sửa ghi sai" ở dòng gộp từ nhiều dòng gốc: app nhớ phần của từng dòng gốc, phần giảm chia theo từng dòng, mỗi phần không quá số của dòng đó.
    - Hủy đơn sau khi bỏ một dòng khách chịu: khoản nợ riêng tính lại theo cùng công thức cộng dồn, phần làm tròn dư rơi vào dòng sau. **Quyết định:** thu thêm của khoản nợ riêng tính theo cộng dồn trên tiền hàng của chính các khoản đó.
  - 14/12/2026 **chủ duyệt mục quyền** (migration `20261214980000_quyen_ham_private.sql`): gỡ quyền chạy `bears_goods`, `discount_share_approved` của người đã đăng nhập. `lock_order_lines` giữ quyền nhưng chỉ chạy được bên trong quy tắc tự động của bảng; gọi thẳng thì báo `HH86_NOT_ALLOWED`. Ở dự án chính thức vẫn phải kiểm Data API chỉ mở `public`.
  - 14/12/2026: hai bộ thử hỏng trong khung 00:00–07:00 giờ Việt Nam là **lỗi của test, không phải app hay máy chủ**. Máy chủ đặt ngày giao theo giờ Việt Nam (đúng thiết kế), app đổi giờ theo giờ Việt Nam.
    - `huy_giao_kiem_thu.sql` so với `current_date` (giờ UTC). Đã sửa test dùng ngày Việt Nam.
    - Bộ trình duyệt "Hàng hoàn về" giả định việc mới nhất (1–3 giờ trước) là "hôm nay". Đã sửa: thêm một lần liên hệ lúc 00:00:30 giờ Việt Nam và kiểm nó nằm đúng ngày Việt Nam.
    - Chạy lại trong khung giờ đó: cả hai đạt.
  - 14/12/2026 **đã áp và đưa lên** (chủ cho phép): bản chạy thử có đủ đến `20261214980000` (trước khi áp: 23/23 bộ thử đạt trên bản chạy thử, trong giao dịch rồi hủy). App lên Cloudflare: Version `7aede957`, 13/13 file khớp. Sao lưu thủ công: 31/31 bảng, dòng Cài đặt đủ 19 cột. Chờ chủ tự thử trên điện thoại.
  - 15/12/2026: **duyệt hoặc từ chối cả nhóm** (Codex soát `835e392`–`907338c` mục 1). Lỗi đã tái hiện: "Sửa ghi sai" ở dòng gộp tạo nhiều bản ghi thuộc các dòng nguồn khác nhau; màn "Chờ duyệt" tách theo dòng nên duyệt lẻ được, tiền hàng thành 280.000 thay vì 200.000.
    - **Quyết định:** một nhóm = một lần gửi: cùng đơn, cùng loại, cùng người gửi, cùng giờ ghi. Không thêm cột, không đổi bảng.
    - App: màn "Chờ duyệt" gộp theo lần gửi (không tách theo dòng). Nút duyệt/từ chối gửi đủ mọi bản ghi của nhóm trong một lần gọi máy chủ (vốn đã vậy).
    - Máy chủ (migration `20261215100000_duyet_ca_nhom.sql`, chỉ thêm một quy tắc kiểm sau mỗi lệnh sửa trạng thái): duyệt hoặc từ chối thiếu bản ghi của cùng lần gửi, hoặc lẫn duyệt và từ chối trong cùng nhóm, thì báo `HH86_ADJUST_GROUP_SPLIT` và không lưu gì.
    - Đã kiểm các thao tác khác: trả hàng (`hh86_ghi_tra_hang`) và hủy việc giao (`hh86_ghi_huy_giao`) mỗi lần chỉ tạo một bản ghi chờ duyệt; giao nhầm hàng tạo hai bản ghi cùng dòng (đã cùng nhóm); hàng hoàn về không có bước chờ duyệt (bản ghi "khách chịu" do máy chủ tạo, đã duyệt sẵn). Không cùng vấn đề.
    - Bộ thử: SQL G1.01–G1.11 (cách cũ tái hiện đúng 280.000); trình duyệt (3 vai, cách gộp cũ thì 6 ca không đạt): bán hàng gửi một lần, chủ và kế toán thấy một mục, duyệt cả nhóm, từ chối cả nhóm, máy chủ chặn thì báo bằng lời.
    - 15/12/2026 **đã áp và đưa lên** (chủ duyệt): bản chạy thử có đủ đến `20261215100000` (trước khi áp: 23/23 bộ thử đạt trên bản chạy thử, trong giao dịch rồi hủy). App lên Cloudflare: Version `74adeb04`, 13/13 file khớp. Sao lưu thủ công: 31/31 bảng, dòng Cài đặt đủ 19 cột. Chờ chủ tự thử trên điện thoại.

  - 15/12/2026: **bộ thử ngẫu nhiên** (`supabase/tests/ngau_nhien/`, dữ liệu giả, CSDL tạm cục bộ): chuỗi thao tác ngẫu nhiên của chủ, kế toán, bán hàng; sau mỗi bước kiểm công nợ, số âm, tiền thu = phân bổ + trả trước + cọc, lãi tháng máy chủ = app, không vượt số giao. Vỡ quy tắc thì thu gọn thành chuỗi tối thiểu.
  - 15/12/2026: **sửa 6 lỗi** (bộ thử ngẫu nhiên và Codex soát `cdb5910`). Điểm lưu: `9f2c852`. Mỗi lỗi có test tái hiện (chạy trên mã cũ thì hỏng) trong bộ thử thường. Không thêm cột, không đổi quyền.
    - **Mục 1–3** (migration `20261215200000_gia_hieu_luc.sql`, commit `fae9a9e`, `ec00c55`):
      - **Quyết định:** trả hàng, giao thiếu, giao nhầm, "Sửa ghi sai" bớt hàng tính theo **giá hiệu lực hiện tại của dòng** (đã gồm đổi giá và phần chiết khấu chia cho dòng). Dòng chia thành "nhóm giá" (cùng sản phẩm, cùng giá); bớt q trong Q thì nhóm còn giá trị × (Q − q) / Q, bớt hết thì về đúng 0. Ví dụ A (2 kg 80.000, sửa giá 45.000, trả hết) nợ 0; ví dụ B (5 kg × 200.000, 4,5%, giảm 100.000, trả hết) nợ 0. Đổi giá chia đều cho số còn giữ: đơn 5 kg × 300.000 giao thiếu 1 kg, giảm 50.000, trả 2 kg thì mỗi kg trả bớt 287.500 (test `phan2` mục 62 sửa từ 550.000 thành 575.000).
      - Dòng có nhiều mức giá mà ghi trả không kèm giá: lấy mức giá gốc nếu đủ số, không thì mức khác đủ số; không mức nào đủ thì báo `HH86_ADJUST_MIXED_PRICE` (ghi từng phần).
      - Máy chủ chặn giao nhầm sang cùng sản phẩm (`HH86_WRONG_ITEM_SAME_SKU`).
      - "Sửa ghi sai" bớt số lượng trên đơn có chiết khấu giảm chiết khấu theo tỉ lệ như trả hàng (5 kg × 200.000, chiết khấu 300.000, sửa còn 1 kg: tiền hàng 140.000, thu thêm 6.300). Phần thêm của Sửa ghi sai trên dòng có chiết khấu giảm theo cùng tỉ lệ.
      - Lớp kiểm cuối: sau mỗi lệnh ghi hoặc duyệt điều chỉnh, tiền hàng ròng của đơn đã giao không âm (`HH86_ORDER_NET_NEGATIVE`).
      - Hàng khách chịu (hỏng) không cộng lại vào số còn trả được: trả lại lần nữa bị chặn.
      - Thu thêm khi giảm tiền hàng không xuống dưới 0; tiền hàng về 0 thì thu thêm về đúng 0 (bộ thử ngẫu nhiên lượt 2 tìm ra: 1,5 kg, 3,33%, đổi giá rồi bớt hết thì thu thêm −1 đồng).
      - App: đơn không chiết khấu thì phần chênh giá nằm ở dòng hàng (không hiện chiết khấu âm).
    - **Mục 4–5** (migration `20261215300000_khoa_hang_hoan_va_bo_cuoc.sql`, commit `a0f3d4e`):
      - Ghi hàng hoàn về khóa các dòng của đơn trước mọi phép cộng, rồi đọc lại và kiểm. Hai phiên cùng ghi 2 kg cho lần trả 2 kg: chỉ một phiên được; cùng ghi 1 kg: cả hai được.
      - Bỏ dòng cước, hủy việc giao, bỏ dòng khách chịu: khóa khách trước (như lúc thu tiền), rồi mới đọc phân bổ và giải phóng tiền dư trong cùng giao dịch. Thu 70.000 cùng lúc bỏ cước 70.000: nợ 0, trả trước 70.000, cả hai thứ tự; có ca hủy bỏ giao dịch; không khóa chéo.
    - **Mục 6** (app, commit `ec00c55`): đăng xuất, hết phiên, hoặc tab khác đăng nhập tài khoản khác thì **tải lại hẳn trang**; phản hồi về muộn của phiên cũ bị bỏ. Bộ thử trình duyệt mới `thu_trinh_duyet_doi_tai_khoan.cjs`: chủ xem Chi phí tháng, đăng xuất, kế toán đăng nhập cùng trang không thấy số Lương (mạng thường, mạng chậm, tải lỗi; mã cũ hỏng 3 ca).
    - 15/12/2026 **đã áp và đưa lên** (chủ duyệt): bản chạy thử có đủ đến `20261215300000` (trước khi áp: 24/24 bộ thử đạt trên bản chạy thử, trong giao dịch rồi hủy). App lên Cloudflare: Version `44b9fa97`, 13/13 file khớp (lần kiểm đầu ngay sau khi đưa lên còn bản cũ của `logic.js` trong bộ nhớ đệm, kiểm lại thì khớp). Sao lưu thủ công: 31/31 bảng. Bộ thử ngẫu nhiên: quy tắc cọc sửa để tính cả cọc được trả lại (chỉ sửa test). Chờ chủ tự thử trên điện thoại.

  - **16/12/2026: chín lượt sửa theo Codex. ** Theo lời chủ: chờ Codex soát lại rồi mới triển khai bản thử.
    - **17/12/2026 đã áp và đưa lên** (chủ bảo, cổng Codex đã qua cho `807af88`): bản chạy thử có đủ đến `20261216900000` (9 migration `20261216100000`–`20261216900000`; trước khi áp: 24/24 bộ thử, 1.462 mục, đạt trên bản chạy thử, trong giao dịch rồi hủy). App lên Cloudflare từ commit `0aa76d7` (mã app giống `807af88`, chỉ khác tài liệu): Version `7b49b95f`, 13/13 file khớp. Sao lưu thủ công trước và sau khi áp: 31/31 bảng, dòng Cài đặt đủ 19 cột. Không đụng dữ liệu thật hay project chính thức. Chờ chủ tự thử trên điện thoại.
    - **Lượt 1** (Codex soát `cdb5910`–`291cabc`; commit `d2287d7`, `531f509`, `6c910dd`, `609e71c`; migration `20261216100000_gia_tri_con_lai_dong.sql`):
      - Trả hết sau khi Sửa ghi sai rồi đổi giá: nợ về 0, không còn bị chặn.
      - Đổi giá giảm không làm âm giá trị của dòng.
      - Không lần bớt hàng nào làm tăng tiền hàng.
      - Phiếu không hiện chiết khấu âm.
      - Đăng xuất lúc mất mạng thì xóa phiên trong trình duyệt; không xóa được thì giữ màn khóa.
      - Không đổi giá dòng đã hết hàng.
      - Bớt có ghi đơn giá thì không quá số đang ghi ở đơn giá đó.
    - **Lượt 2** (Codex soát `609e71c`, 5 mục):
      - **Mục 1, sai tiền. Cách đã chọn: giữ giá trị riêng theo từng mức giá, và chặn đổi giá cả dòng khi dòng đang có nhiều mức giá.**
        - Mỗi dòng đơn, mỗi sản phẩm, mỗi đơn giá giữ "số lượng còn" và "giá trị còn" riêng (không gộp thành giá bình quân nữa).
        - Bớt hàng ở mức giá nào thì lấy giá trị của đúng mức đó.
        - Đổi giá cả dòng chỉ được khi sản phẩm của dòng còn **đúng một** mức giá có hàng; phần đổi giá ghi vào mức đó.
        - Dòng đang có nhiều mức giá (do Sửa ghi sai thêm cùng sản phẩm khác giá) thì máy chủ chặn đổi giá (mã `HH86_PRICE_CHANGE_MIXED`). App báo: "đang có nhiều mức giá… hãy dùng Sửa ghi sai để sửa giá từng mức".
        - Vì sao chọn cách này:
          - Cách "tách riêng hoàn toàn" phải chia một lần đổi giá cho nhiều mức theo một tỉ lệ nào đó. Mọi cách chia đều có làm tròn và dễ sai.
          - Cách "chỉ chặn" vẫn để giá bình quân làm sai Sửa ghi sai (chính ví dụ của Codex không có đổi giá).
          - Kết hợp hai cách thì mỗi đồng luôn thuộc đúng một mức giá, không có đường nào làm lệch tiền, và người dùng vẫn sửa được giá từng mức bằng Sửa ghi sai.
        - Ví dụ Codex: 1 kg × 100.000, thêm 1 kg × 200.000, sửa 200.000 thành 180.000 thì ra 280.000 (trước: 330.000).
        - App xem trước tính bằng **cùng công thức** với máy chủ (hàm `adjustGoods` trong `logic.js`, làm tròn như máy chủ). Bộ thử ngẫu nhiên có quy tắc mới R10: số xem trước = số máy chủ lưu, với mọi lần bớt, thêm, Sửa ghi sai.
          - Lượt 1.000 chuỗi đầu tiên với R10 tìm ra 2 ca app xem trước khác máy chủ (máy chủ tính đúng, chỉ phần xem trước lệch). Lý do: bớt không ghi giá mà mức gốc không đủ số thì máy chủ lấy mức giá được thêm **sớm nhất**, app lại lấy giá thấp nhất. Đã sửa app cho giống máy chủ và thêm bài thử.
          - Bộ thử trình duyệt: sửa mức 200.000 thành 180.000 thì màn hình xem trước hiện giảm 20.000; đổi giá dòng có hai mức giá thì báo bằng lời, không gửi gì.
        - Hệ quả: dòng 2 kg × 80.000, sửa 1 kg thành 45.000, trả 1 kg thì trả ở mức gốc 80.000 và còn 45.000 (bản 16/12 lượt 1 ra 62.500 theo giá bình quân).
      - **Mục 2:** phiếu có "khách chịu hàng hỏng" sau khi đổi giá trên đơn có chiết khấu: phần khách chịu hiện theo đúng tỉ lệ đã bớt (trước/sau chiết khấu), nên chiết khấu không âm. Ví dụ: 1 kg, chiết khấu 10.000, tăng giá 60.000, trả hết, khách chịu 150.000 thì phiếu ra 160.000 − 10.000 = 150.000.
      - **Mục 3:** app tải dòng đơn theo (lúc tạo, mã) và điều chỉnh theo (lúc có hiệu lực, lúc ghi, mã), rồi xếp lại trong `logic.js`. Đảo hoặc xáo thứ tự bản ghi vẫn ra cùng một phiếu (trước: chiết khấu trên phiếu đổi theo thứ tự).
      - **Mục 4:** ví dụ Codex (1 kg × 100.000 + Sửa ghi sai 1 kg × 101.000, thu thêm 4,5%) nay trả 1 kg một lần hay hai lần 0,5 kg đều ra cùng số; hết lệch nhờ mục 1. Còn lại trường hợp làm tròn từng lần đã ghi ở "Việc để làm sau" (9.045 → 9.046).
      - **Mục 5:** dấu "đang đăng xuất dở" chuyển từ vùng lưu của một tab sang vùng lưu chung (`localStorage`). Đăng xuất lúc mạng treo rồi đóng tab ngay, mở tab mới thì không vào lại tài khoản cũ.

    - **Lượt 3** (Codex soát `b324109`, 4 mục; migration `20261216200000_tra_tran_muc_gia.sql`, chỉ sửa hàm, không thêm cột, không đổi quyền):
      - **Mục 1, sai tiền. Quy tắc mới (chủ duyệt phương án tràn, 16/12/2026):** trả hàng lấy mức giá được thêm **sớm nhất** trước (mức của dòng gốc luôn đứng đầu), hết mức đó thì **tràn** sang mức kế tiếp **trong cùng một lần ghi**. Trả một lần hay chia nhiều lần ra cùng số tiền.
        - Không còn lỗi "dòng có nhiều mức giá, hãy ghi rõ đơn giá" khi trả hàng: máy chủ tự chia phần bớt cho các mức.
        - Ví dụ Codex: 2 kg × 100.000, Sửa ghi sai thêm 2 kg × 200.000, đã trả 1 kg. Trả tiếp 2 kg một lần hay hai lần 1 kg đều giảm 300.000 (1 kg ở 100.000 + 1 kg ở 200.000).
        - Cách tính giá trị mỗi phần: lấy giá trị gốc của mức (số lượng và tiền lúc thêm hoặc đổi giá gần nhất), tính giá trị **cộng dồn** của phần còn lại rồi lấy chênh lệch. Nhờ vậy chia nhỏ không cộng dồn sai số làm tròn.
        - **Mục 5 của Codex đã giải được bằng cách này:** 3,5 kg × 100.000, đổi giá giảm 2.000, thêm 3,5 kg × 101.000, trả 1 kg một lần hay 0,5 + 0,5 kg nay ra cùng số (trước lệch 248.571 / 248.572).
        - Khoản thu thêm khi bớt hàng nay **luôn tính cộng dồn**: thu thêm của (tiền hàng sau lần này) trừ thu thêm của (tiền hàng trước lần này). Trước đây đơn không chiết khấu tính riêng từng lần, nên chia lần có thể lệch 1 đồng.
        - App xem trước (`logic.js`: `skuReplay`, `adjustGoods`) và phiếu dùng **cùng công thức** với máy chủ (`private.sku_replay`).
      - **Mục 2:** chốt chặn đổi giá cả dòng chỉ đếm mức giá còn hàng **đã duyệt**, không đếm phần giữ chỗ của yêu cầu trả đang chờ duyệt. Kiểm cả lúc gửi lẫn lúc duyệt. Ví dụ: dòng có hai mức, bán hàng gửi yêu cầu trả hết mức gốc, thì vẫn chặn đổi giá; từ chối yêu cầu trả xong nợ vẫn đúng.
      - **Mục 3:** bỏ dòng "hàng hỏng khách chịu" thì phiếu đảo đúng phần đã ghi theo **lần trả nguồn** (trước và sau chiết khấu, cộng dồn), không lấy theo giá hiện tại của dòng. Ví dụ Codex nay ra: số lượng 0,5 kg, tiền trước chiết khấu 10.000, chiết khấu 5.000, còn 5.000 (trước: −1.429 và −6.429).
      - **Mục 4:** dấu "đang đăng xuất dở" nay gắn với **mã phiên cũ** (mã băm, không chứa khóa phiên). Đăng nhập thành công thì gỡ dấu. Lúc tải lại chỉ xóa phiên khi phiên đang lưu đúng là phiên cũ. Bộ thử trình duyệt mới: hai tab mở sẵn (tab A đăng xuất lúc mạng treo, tab B đăng nhập lại kế toán hoặc chính chủ), tải lại tab B và mở tab mới vẫn vào app (mã cũ hỏng 6 ca).
      - Bộ thử ngẫu nhiên thêm:
        - **R11:** thử trả cùng tổng số lượng một lần và chia 2–3 lần (rồi hoàn tác), tổng tiền giảm và nợ đơn phải bằng nhau; một cách được thì cách kia cũng phải được.
        - **R12:** đổi giá cả dòng bị chặn vì nhiều mức giá khi và chỉ khi số mức giá đã duyệt (app tính) lớn hơn 1.
        - R9 kiểm thêm số lượng từng sản phẩm trên phiếu bằng số máy chủ.
        - Hai kịch bản nhiều bước: (b) bán hàng gửi yêu cầu trả, chủ đổi giá cả dòng, rồi duyệt hoặc từ chối; (c) hàng hỏng khách chịu, đổi giá, trả tiếp (R10 xem trước), rồi bỏ dòng khách chịu (R9 kiểm phiếu).
      - Bộ thử SQL `hoi_quy_ngau_nhien` thêm một trigger **chỉ trong bài thử** để mỗi bản ghi có giờ thật. Lý do: cả bài chạy trong một giao dịch nên mọi bản ghi cùng giờ, thứ tự mức giá thành ngẫu nhiên.
      - Còn lại: các bản ghi thêm **trong cùng một lần gọi** (cùng giờ) được xếp theo mã; app và máy chủ xếp giống nhau.

    - **Lượt 4** (Codex soát `ab63667`, 5 mục; migration `20261216300000_thu_tu_hieu_luc.sql`, chỉ sửa hàm, không thêm cột, không đổi quyền):
      - **Mục 1, duyệt muộn làm đổi lần trả đã chốt:** "mức thêm sớm nhất" nay tính theo **lúc mức có hiệu lực** (lúc được duyệt), không theo lúc gửi yêu cầu. Một yêu cầu thêm hàng duyệt muộn không đổi thứ tự, và không đổi tiền của các lần trả đã ghi trước đó.
        - Ví dụ Codex: 1 kg × 150.000, xin thêm 1 kg × 100.000 (chờ), thêm 1 kg × 300.000, thêm 1 kg × 100.000, trả 2 kg (−450.000), duyệt yêu cầu thì còn 2 kg × 100.000 = 200.000. Trả hết được, nợ về 0 (trước: bị chặn, có mức giá trị âm).
        - Sửa thêm lỗi app gọi hàm `pgRound` đã bị xóa (phiếu có thể báo lỗi).
      - **Mục 2, Sửa ghi sai bớt không tràn sang mức khác:**
        - Lúc ghi: không quá số còn ở đúng đơn giá đó, trừ phần các yêu cầu bớt đang chờ ở cùng đơn giá.
        - Lúc duyệt: mức đó phải còn đủ, không thì chặn (`HH86_ADJUST_TOO_MUCH`).
        - Sửa ghi sai bớt không ghi đơn giá lấy mức đầu còn hàng và cũng không tràn.
        - Trả hàng, giao thiếu, giao nhầm vẫn tràn như quy tắc đã duyệt.
      - **Mục 4:** thu thêm của hàng hỏng khách chịu (ghi và bỏ dòng) tính trên tiền hàng **đã duyệt**, như mọi nhánh khác. Ví dụ Codex: thu thêm về 11.363 (trước 11.362).
      - **Mục 5:** dấu "đăng xuất dở" nay nhận phiên bằng `session_id` trong mã truy cập (không đổi khi phiên tự làm mới). Mã không có `session_id` thì dùng cách cũ. Bộ thử trình duyệt mới: tab khác làm mới phiên cũ rồi mở tab mới thì phiên cũ vẫn bị xóa (mã cũ hỏng).
      - **Mục 3 (hàng hỏng sau lần trả tràn nhiều mức giá). Chủ chọn 16/12/2026: theo thứ tự tràn** (migration `20261216400000_hong_theo_thu_tu_tran.sql`, chỉ sửa hàm, không đổi bảng):
        - Các kg hỏng khách chịu tính theo đúng thứ tự lần trả đã lấy, mức sớm nhất trước, cộng dồn trên lần trả nguồn.
        - Ví dụ: 1 kg × 100.000 + Sửa ghi sai 1 kg × 200.000, trả 2 kg một lần. Hỏng 1 kg: khách chịu 100.000 (trước: 150.000 theo giá bình quân). Hỏng cả 2 kg: 300.000. Bỏ dòng hỏng thứ hai: còn 100.000.
        - Trả hai lần 1 kg rồi ghi hỏng 1 kg của lần đầu cũng ra 100.000.
        - Có chiết khấu thì tính trên giá trị sau chiết khấu của từng mức (ví dụ trên với chiết khấu 30.000: hỏng 1 kg = 70.000).
        - Khoản nợ hàng hỏng riêng khi hủy đơn dùng cùng công thức.
        - Phiếu chia dòng khách chịu theo từng đơn giá (1 kg × 100.000 và 1 kg × 200.000, không còn "2 kg × 100.000 = 300.000").
        - Ô xem trước "khách chịu" trên màn Hàng hoàn về dùng cùng công thức (trước: số lượng × giá gốc của dòng).
        - Bộ thử ngẫu nhiên: R9 so thêm từng đơn giá trên phiếu với máy chủ (số lượng; đơn không chiết khấu thì cả thành tiền). Kịch bản (d) thêm hàng hỏng khách chịu của lần trả tràn, có lúc bỏ dòng.
      - Bộ thử ngẫu nhiên thêm:
        - **R13**, chỉ dựa vào máy chủ: các mức giá dựng lại không âm, mức hết hàng thì giá trị bằng 0.
        - Kịch bản (d): duyệt muộn yêu cầu thêm hàng sau khi đã trả tràn.
        - Kịch bản (e): Sửa ghi sai bớt đang chờ xen với trả hàng hoặc bớt cùng mức, rồi duyệt.
        - Lỗi khi app dựng phiếu được ghi thành vi phạm, không làm dừng bộ thử.
        - Trên mã cũ `ab63667`: R13 và lỗi dựng phiếu đều bắt được.
    - **Lượt 5** (Codex soát `cb1b061`, 5 việc; migration `20261216500000_mot_dong_mot_gia.sql`, thêm một chốt kiểm và thu hẹp quyền hai hàm nội bộ, không thêm cột):
      - **Chủ duyệt 16/12/2026: mỗi dòng đơn một giá.** Bốn việc 1, 2, 4, 5 đều cần một dòng có hai mức giá, nên cắt từ gốc: không cho tạo dòng có hai mức giá nữa.
        - Máy chủ chặn (`HH86_LINE_ONE_PRICE`) khi **gửi** (kể cả bán hàng gửi chờ duyệt) và khi **duyệt** (kể cả yêu cầu đã tạo trước khi có quy tắc). Chặn: Sửa ghi sai thêm cùng sản phẩm khác giá; sửa giá một phần của dòng; giao nhầm sang sản phẩm đã có trên dòng ở giá khác.
        - Vẫn được: sửa giá **cả dòng** (bỏ hết giá cũ, thêm đủ ở giá mới, gửi và duyệt cùng lúc); thêm ở đúng giá đang có; đổi giá cả dòng; trả hàng, giao thiếu, giao nhầm.
        - App báo ngay trong ô Sửa ghi sai / Giao nhầm và không gửi. Lời báo: phần hàng giá khác ghi thành dòng riêng. Đơn chưa giao thì thêm dòng ở "Sửa đơn". **Đơn đã giao không thêm dòng được** (máy chủ khóa dòng của đơn đã giao), nên phần giá khác phải tạo đơn mới, hoặc sửa giá cả dòng.
        - Dữ liệu cũ đã lỡ có hai mức: vẫn trả hàng, giao thiếu, giao nhầm được, và Sửa ghi sai gộp về một giá được; sửa sang giá thứ ba thì chặn.
        - **Chưa gỡ công thức "tràn"** (trả hàng lấy qua nhiều mức giá, hàng hỏng theo thứ tự tràn, Sửa ghi sai bớt không tràn) trong lượt này. Khi không còn dòng nhiều mức giá nào trong dữ liệu thật, **sau này có thể gỡ cho gọn** (chỉ còn một mức mỗi dòng).
        - Còn lại: (1) dữ liệu cũ có sẵn hai mức; (2) hai dòng khác nhau của cùng sản phẩm có thể khác giá (đó là hai dòng riêng, đúng ý chủ); (3) Sửa ghi sai "thêm sản phẩm mới" ghi vào dòng đầu của đơn, cũng phải một giá.
      - **Mục 3, khóa mọi tab khi đăng xuất:** mọi tab đang mở theo dõi dấu đăng xuất dùng chung. Dấu trùng phiên của tab thì tab khóa ngay: xóa số liệu trên màn hình, bỏ phản hồi đang chờ, ngừng tự làm mới phiên, về màn đăng nhập với lời "Phiên này vừa đăng xuất ở một tab khác". Bộ thử trình duyệt ba tab: A đăng xuất lúc mạng treo, B đang xem Lương, C ở trang chính. B và C đều khóa, không còn số Lương, kể cả khi phản hồi chậm về sau (mã cũ hỏng 6 ca).
      - **Quyền:** `private.sku_replay_x` và `private.removal_value` chỉ dùng nội bộ, nay tài khoản đăng nhập không gọi thẳng được (như các hàm nội bộ khác). Các quy tắc vẫn dùng được qua hàm của máy chủ.
      - Bộ thử ngẫu nhiên thêm:
        - R9 và R13 kiểm cả **đơn đã hủy** (trước chỉ đơn đã giao).
        - **R14:** mỗi sản phẩm trên mỗi dòng chỉ còn một mức giá còn hàng.
        - Thao tác mới: hai giao dịch **cùng lúc** bỏ hai dòng hàng hoàn về (thường cùng một lần trả; có lúc cùng một dòng).
        - Trên mã cũ `cb1b061`: R14 bắt được dòng hai mức giá.
      - **Ca bộ ngẫu nhiên lượt 5 tìm ra (chủ bảo sửa ngay, 16/12/2026):** đơn đã giao bị hủy, sau đó bỏ dòng hàng hỏng khách chịu. Máy chủ bỏ đúng khoản nợ hàng hỏng riêng (tiền đúng) nhưng không ghi điều chỉnh vào đơn đã hủy (quy tắc 14/12), nên số liệu của đơn hủy trong app vẫn tính phần khách chịu đó (2 cái thay vì 1). Sửa ở app, không đổi bảng, không đổi quyền: đơn đã hủy, phần khách chịu có dòng hàng hoàn về đã bỏ mà không có điều chỉnh ngược thì coi như đã bỏ. Bộ ngẫu nhiên R9 lấy số khách chịu phía máy chủ theo dòng hàng hoàn về còn hiệu lực.

    - **Lượt 6** (Codex soát `dcef83a`, 5 việc; migration `20261216600000_thu_tu_trung_gio.sql`, chỉ sửa hai hàm, không thêm cột, không đổi bảng, không đổi quyền):
      - **Mục 1, chốt "một dòng một giá" bị lách khi ghi trực tiếp:** một lần ghi gồm "bớt 1 kg × 100.000 (chờ duyệt)" và "thêm 1 kg × 200.000 (đã duyệt)" trên đơn 1 kg × 100.000 lọt qua, dòng có hai mức đã duyệt. Nay chốt kiểm hai trạng thái: đã duyệt thực tế (khi lệnh có phần thêm đã duyệt) và giả định duyệt hết phần chờ. App kiểm giống vậy.
      - **Mục 2, tab bị tạm ngừng bỏ lỡ lệnh đăng xuất:** tab đọc giá trị của chính sự kiện (không đọc lại vùng lưu, vì tab khác có thể đã gỡ dấu), và kiểm lại phiên mỗi khi tab trở lại hoạt động (hiện lại, được bấm vào): phiên mất, đổi, hoặc có dấu đăng xuất của chính phiên này thì khóa ngay, xóa số liệu. Bài thử trình duyệt: B ngừng xử lý, A đăng xuất, C gỡ dấu; B tỉnh dậy (xử lý muộn, hoặc chỉ được bấm vào) phải khóa trong 1 giây, không còn số Lương (mã cũ hỏng 6 ca).
      - **Mục 3, thứ tự các bản ghi cùng giờ (ĐÃ BỎ ở lượt 7, vì làm sai tiền):** trước đây tùy mã ngẫu nhiên. Nay máy chủ và app cùng xếp: thêm hàng, rồi đổi giá, rồi bớt hàng; cùng loại thì theo đơn giá, số lượng (app: khách chịu xếp sau cùng, máy chủ không dùng loại này khi dựng mức giá). **Không thêm cột.** Ví dụ Codex: 2 kg × 280.000, thêm 1 kg cùng giá, sửa cả 3 kg sang 250.000 trong cùng giao dịch: luôn được, nợ 750.000. Bộ thử `sua_ghi_sai` bỏ cách đóng dấu giờ thật (đã thêm ở `dcef83a`), bước 05 tự đạt.
      - **Mục 4:** chưa sửa, ghi ở "Việc để làm sau".
      - **Mục 5, bộ ngẫu nhiên:** bỏ dòng đồng thời dùng hai phiên chủ (kế toán không có quyền bỏ dòng); kiểm số dòng mỗi phiên thật sự bỏ, cùng một dòng thì đúng một phiên được và phiên kia bị chặn `HH86_RG_LOCKED`; sau khi chốt các dòng đều đã bỏ (quy tắc R15). Thao tác bỏ dòng thường cũng chỉ do chủ. Bản dùng kế toán như cũ: R15 bắt được cả ba kiểu.
      - **Lỗi cũ bộ ngẫu nhiên 1.000 chuỗi tìm ra (có từ trước lượt này):** đơn có hai dòng cùng sản phẩm; một mức giá của dòng 1 trùng giá dòng 2 nên phiếu gộp vào dòng hiển thị của dòng 2; đổi giá ở mức đó thì app dồn nhầm vào mức khác của dòng 1 (tiền đơn vẫn đúng, chỉ phiếu chia sai giữa hai mức). Sửa ở app: tìm mức theo phần của dòng trong dòng hiển thị gộp. Bài thử logic 9C (mã cũ trượt).
      - **Lỗi thật bộ thử đồng thời mới tìm ra:** hai phiên chủ cùng lúc bỏ hai dòng hàng hỏng khách chịu của cùng một lần trả: mỗi phiên tính phần hoàn lại khi chưa thấy phiên kia, cùng trừ "miếng cuối", đơn lệch 1 đồng (ví dụ: 1 kg giá 99.999, trả 1 kg, hai dòng hỏng 0,5 kg là +50.000 và +49.999; bỏ cả hai cùng lúc thì còn 1 đồng). Sửa ở máy chủ (cùng migration, chỉ sửa hàm `private.rg_bears_adjustment`): khóa bản ghi lần trả nguồn trước khi tính, phiên sau chờ phiên trước rồi tính trên số đã chốt. Bộ thử đồng thời thêm RG.00–RG.04 (mã cũ trượt RG.02).
      - Bộ thử `phan2` mô phỏng các thao tác ở những lúc khác nhau trong một giao dịch: nay đóng dấu giờ thật cho đúng thứ tự thật (trước đây đạt nhờ thứ tự mã ngẫu nhiên tình cờ đúng). Trong cùng một lần ghi, "đổi giá" và "bớt hàng" trùng giờ thì đổi giá tính trước (app không gửi hai loại này trong một lần ghi).
    - **Lượt 7** (16/12/2026, Codex soát `b9c7341`; migration `20261216700000_gio_rieng_va_thu_tu_khoa.sql`, chỉ đổi hàm và quy tắc tự động, **không thêm cột, không đổi cấu trúc bảng, không đổi quyền**). Nguyên tắc chủ đặt: **thà chặn nhầm còn hơn tính sai tiền.**
      - **Mục 1 (Codex 1, 3, 4: sai tiền do thứ tự trùng giờ của lượt 6):** máy chủ tính tiền mỗi bản ghi lúc ghi, theo thứ tự ghi; lượt 6 lại dựng lại các bản ghi cùng giờ theo loại, nên hai cách lệch nhau. Ví dụ Codex, trong một giao dịch: 2 kg × 100.000, trả 1 kg, đổi giá −20.000, trả 0,5 kg: lần trả sau bị tính −35.000 thay vì −40.000. Ví dụ 2: 1 kg × 99.999, trả 1 kg, hai dòng hàng hỏng khách chịu 0,5 kg, bỏ dòng đầu: phiếu app ra 49.999 và chiết khấu −1 thay vì 50.000. Sửa:
        - Bỏ tiêu chí thứ tự theo loại; dựng lại như `dcef83a` (lúc có hiệu lực, lúc ghi, mã), cả máy chủ và app.
        - Mỗi điều chỉnh nhận **lúc duyệt riêng, tăng dần** trong cùng giao dịch (cả khi ghi đã duyệt lẫn khi duyệt cả nhóm), nên nhiều bản ghi trong một lần gọi (cước nguyên tử, ghi một lần, duyệt cả nhóm, Sửa ghi sai) có thứ tự đúng bằng thứ tự máy chủ tính tiền. Lúc ghi (`created_at`) giữ nguyên: đó là dấu của "một lần gửi" khi duyệt cả nhóm.
        - Lưới an toàn: nếu vẫn có hai điều chỉnh đã duyệt cùng dòng, cùng sản phẩm, trùng giờ mà thứ tự có thể làm đổi số tiền (mọi cặp trừ hai lần thêm hàng), máy chủ từ chối `HH86_SAME_TIME_ORDER`, không đoán.
        - Bộ thử mới `supabase/tests/trung_gio/chay.sh` (5 ví dụ, 25 phép kiểm, so cả số máy chủ và phiếu app; mã cũ trượt 5). Hai bộ SQL (`phan2`, `hoi_quy_ngau_nhien`) bỏ quy tắc đóng dấu giờ riêng của bài thử, vì máy chủ đã tự làm.
        - **Codex mục 3 (dữ liệu cũ nhiều mức giá):** dữ liệu đó chỉ có ở bản thử giả; bản chính dựng mới từ đầu nên không vá riêng.
      - **Mục 2 (thứ tự khóa):** ghi thêm hàng hỏng khóa dòng đơn rồi lần trả nguồn; bỏ dòng khóa lần trả rồi dòng đơn: có thể khóa chết. Nay mọi đường khóa các dòng đơn của đơn trước, lần trả nguồn sau, rồi mới tính. Bộ thử đồng thời RG.05–RG.06 (có chỗ chờ cố định giữa hai lần khóa; mã cũ: "deadlock detected").
      - **Mục 3 (Codex 5, Sửa ghi sai dòng gộp có khách chịu):** app tách "số lượng hiển thị" khỏi "số lượng bớt được" của từng dòng nguồn; phần khách chịu không bớt được. Bài thử trình duyệt đơn o11 (mã cũ bớt nhầm ở dòng có phần khách chịu).
      - **Mục 4 (Codex 6):** mã nhận diện phiên có tiền tố rõ `sid:` / `refresh:`. Bài thử phiên giả không có session_id, hai refresh token có mã băm bắt đầu bằng chữ "s": mã cũ khóa nhầm và tải lại trang khi phiên tự làm mới.
      - **Mục 5 (Codex 7):** sửa dữ liệu bài thử 9C (`goods` = 200.999 là tiền các dòng gốc) và thêm phép kiểm tổng dòng − chiết khấu = tiền hàng = tổng dự kiến.
      - **Mục 6, bộ ngẫu nhiên:** thêm chuỗi nhiều điều chỉnh trong một giao dịch (trả, đổi giá, trả; trả, hai dòng khách chịu, bỏ dòng đầu) và ca hai phiên: một bên bỏ dòng, một bên ghi thêm dòng hàng hỏng của cùng lần trả. Mong đợi: khớp hoặc bị từ chối rõ. Trên mã `b9c7341`, 40 chuỗi đã bắt được 2 kiểu sai.
    - **Lượt 8** (16/12/2026, Codex soát `19f9b16`, mã đổi ở `6867655`; migration `20261216800000_gio_duyet_va_duyet_tung_nhom.sql`, chỉ đổi hàm và quy tắc tự động, **không đổi bảng, không đổi quyền**):
      - **Mục 1 (mã phiên đổi dạng giữa hai phiên bản app):** dấu đăng xuất ghi bằng dạng cũ (`s…`, hoặc băm refresh token trần) nay được nhận là cùng phiên với dạng mới (`sid:…`, `refresh:…`), nên phiên vẫn bị xóa. Bài thử trình duyệt 4 ca (mã cũ: 2 ca dạng cũ vẫn vào app).
      - **Mục 2 (so giờ):** app so giờ theo thời gian thật (đổi về UTC, đủ sáu chữ số phần lẻ), không so chuỗi theo ngôn ngữ (chuỗi giờ tròn giây "…:00+00:00" bị xếp sau "…:00.000123+00:00"). Áp cho thứ tự điều chỉnh, thứ tự mức giá và thứ tự dòng đơn (chia chiết khấu). Ví dụ Codex: trả 1 kg (tròn giây), giảm giá 20.000 (+123 µs), xem trước trả 0,5 kg: nay 40.000 (mã cũ 35.000). Bộ ngẫu nhiên có ca giờ tròn giây xen giờ có phần lẻ (app cũ trượt R10).
      - **Mục 3 (chỉ ghi, không vá):** chốt trùng giờ `HH86_SAME_TIME_ORDER` xét cả lịch sử của dòng; nếu dữ liệu cũ có cặp điều chỉnh trùng giờ thì dòng đó bị chặn mãi. Bản chính dựng mới từ đầu, không có dữ liệu cũ như vậy (mọi điều chỉnh từ nay đều có giờ duyệt riêng).
      - **Mục 4 (đồng hồ chỉnh lùi):** giờ duyệt cấp sau khi khóa dòng đơn, luôn lớn hơn cả giờ gần nhất trong giao dịch và giờ duyệt lớn nhất đã lưu của dòng. Bài thử VD6 (mô phỏng đồng hồ lùi 1 giờ).
      - **Mục 5 (duyệt nhiều lần gửi trong một lệnh):** thứ tự xử lý từng bản ghi trong một lệnh không bảo đảm (nợ có thể 90.000 hoặc 95.000). Máy chủ nay từ chối `HH86_ADJUST_GROUP_MIXED`; app vốn duyệt từng lần gửi một. Bài thử VD4 (duyệt như app), VD4b–e (gộp hai loại trong một lệnh, liệt kê theo hai thứ tự: bị từ chối; duyệt đảo thứ tự bằng hai lệnh: nợ 95.000, app = máy chủ). Bộ SQL `soat_cheo_codex` tách một lệnh duyệt hai lần gửi thành hai lệnh như app.
    - **Lượt 9** (16/12/2026, Codex soát `2a2d04a`: không thấy lỗi mới nặng, còn 2 điểm trung bình; migration `20261216900000_duyet_thu_tu_va_tu_choi_khong_khoa.sql`, chỉ đổi hàm, **không đổi bảng, không đổi quyền, không thêm quy tắc tự động mới**):
      - **Mục 1 (một lần gửi có cả bớt và thêm cùng dòng, cùng đơn giá):** hai yêu cầu Sửa ghi sai gửi trong cùng một giao dịch được coi là một lần gửi; duyệt chung một lệnh thì kết quả tùy thứ tự Postgres chọn (ví dụ Codex: 2 kg × 100.000, đã giảm 40.000, bớt 1 kg và thêm 1 kg: 180.000 hoặc 173.333). Máy chủ nay từ chối lệnh duyệt như vậy: `HH86_ADJUST_GROUP_ORDER` (có câu báo tiếng Việt). Chọn cách này vì gọn nhất: app không bao giờ gửi như vậy (Sửa ghi sai cùng giá chỉ tạo một bản ghi; đổi giá thì bớt ở giá cũ, thêm ở giá mới), nên app không bị chặn nhầm. Bài thử VD7a (mã cũ duyệt, ra 180.000) và VD7b (đổi giá cả dòng như app: vẫn duyệt được, nợ 180.000).
      - **Mục 2 (từ chối không khóa dòng đơn):** chỉ khi trạng thái mới là "đã duyệt" mới khóa dòng đơn và cấp giờ lớn hơn giờ duyệt đã lưu; từ chối dùng giờ thông thường, không chờ khóa. Bài thử đồng thời TC.01–02: chủ duyệt yêu cầu trả A và còn giữ giao dịch, kế toán từ chối yêu cầu trả B cùng đơn (chờ khóa tối đa 1 giây): mã cũ lỗi hết giờ chờ, nay chạy ngay.
**Việc để làm sau:**

- (ghi 27/12/2026) **Bài thử hai máy đặt giờ giả nhầm dòng:** `traMay2` trong `scripts/hai_may_dieu_chinh.cjs` chọn "dòng cuối bảng" (`ctid`), khi cơ sở dữ liệu dùng lại chỗ trống thì không phải dòng vừa ghi, nên DUYET3 trượt lẻ. App đúng. Hướng sửa: chọn dòng chưa có trước lúc ghi (đã thử, đạt).
- (ghi 27/12/2026) **Bài thử dựng cơ sở dữ liệu tạm chọn cổng ngẫu nhiên** trong dải trình duyệt cũng dùng, đôi khi trùng nên không khởi động được. Hướng sửa: chọn cổng ngoài dải 32768 tới 60999, hoặc thử cổng khác.
- (ghi 27/12/2026, Codex C02; **chủ bảo chưa sửa, chỉ ghi**) **App cũ và app mới cùng lúc duyệt một điều chỉnh có thể khóa chết:** app cũ sửa thẳng bảng nên khóa dòng điều chỉnh trước, dòng đơn sau; app mới gọi `hh86_ghi_duyet_dieu_chinh` nên khóa ngược lại. Cơ sở dữ liệu hủy một bên, bên đó không ghi gì, bấm lại là được. Hết khi mọi máy đã dùng app mới.
- (ghi 27/12/2026, Antigravity soát `f484b34`; **chưa làm**) **Nút Giao thẳng ở màn Hôm nay.** Nay chỉ có trong hồ sơ khách, cạnh nút Đã giao.
- (ghi 27/12/2026, Antigravity soát `f484b34`; **chưa làm**) **Lối tắt từ màn Kho sang màn Nhà cung cấp.** Nay chỉ có nút trong tấm Chuyển vay thành mua, và chỉ hiện khi chưa có nhà cung cấp nào.
- (ghi 27/12/2026; **chủ để lại, chưa sửa**, làm cùng lúc với món hộp quà biếu) **Hộp cộng vào kg.** Khách đặt hàng cân, giao nhầm rồi ghi sang hàng bán theo hộp thì app tính 3 hộp là 3 kg ở Báo cáo, danh sách đơn, hồ sơ khách. Công nợ, tiền hàng, tổng lãi không sai. Chi tiết ở `docs/may-chu-tinh-tong.md` mục 4, nhánh `claude/elegant-mayer-93h7gm`.
- (ghi 27/12/2026, chủ bảo để sau; **chưa làm**) **Máy chủ so thêm nơi lấy hàng khi ghi điều chỉnh.** Máy khác đổi nơi lấy hàng của một dòng (kho sang xưởng hoặc ngược lại), kg và tiền giữ nguyên, đúng khoảnh khắc giữa lần kiểm cuối của app và lệnh ghi thì máy chủ chưa thấy, vì số gốc chỉ có kg và tiền. Nợ xưởng hoặc tồn có thể lệch. Làm thì đụng bảng và hàm máy chủ, phải xin duyệt.
- (ghi 26/12/2026, chủ yêu cầu chỉ kiểm; **chưa sửa**) **Lưu bị từ chối vì đơn đã đổi (`hh86Changed` trong `submitOform`) còn dính cả lỗi 1 và lỗi 4 của nút Tải lại.** Tấm mở lại chọn sẵn dòng đầu (hết dòng thì "Thêm sản phẩm quên ghi"), nút Lưu mở; đơn đã hủy hoặc đưa về chưa giao vẫn mở lại tấm. Nhẹ hơn nút Tải lại: có báo "đơn đã được người khác sửa", số và lý do đã làm mới nên bấm Lưu ngay thì app không gửi; đơn không còn Đã giao thì máy chủ từ chối. Máy chủ kiểm số gốc trước, kiểm Đã giao sau, nên lỗi 4 ở đây chỉ gặp khi đơn vừa đổi số vừa hủy. Dò bằng máy chủ giả ép trả mã `HH86_DU_LIEU_DA_DOI`. Gần đó: máy chủ trả `HH86_ADJUST_ONLY_DELIVERED` thì tấm báo rõ nhưng vẫn để mở nút Lưu.
- (ghi 26/12/2026, thấy khi sửa mục 1 của phiên soát `5b167f7`; **chưa sửa**) **Dòng gộp có phần khách chịu hàng hỏng ở dòng đơn đầu thì có lúc không sửa tăng được.** Ca giả: A 2 kg × 100.000, khách trả hết, hàng hỏng khách chịu; ghi thêm vào A 1 kg × 110.000; B 5 kg đổi giá về 100.000 nên hiện dòng 7 × 100.000. Sửa 7 thành 8: app báo "Mỗi dòng đơn chỉ có một giá", không gửi gì. Sửa giảm vẫn được. Không ghi sai số, chỉ bị chặn. Hướng sửa: ghi phần thêm vào dòng đơn còn phần sửa được.
- (ghi 26/12/2026, phiên soát `5b167f7` mục 3; **chủ DUYỆT chỉ ghi, chưa sửa**) **Gửi lại nhiều bản ghi cùng `req_id` mà chỉ bản ghi thứ hai đổi nguồn hàng: vẫn báo `HH86_REQ_ID_DONE`.** Đúng ra phải báo khác nội dung. App không tạo ra ca này (gửi lại đúng nội dung đã chụp). Sửa phải đụng hàm đang chạy ở bản chính nên để riêng một lần duyệt.
- (ghi 26/12/2026, Codex soát `b0efd1b` mục 7; **chủ chọn để sau, chưa sửa**) **Phiếu lệch dòng chiết khấu khi chuyển sản phẩm giữa hai dòng của một đơn.** Từng dòng và dòng chiết khấu trên phiếu có thể lệch nhau, **tổng tiền vẫn đúng**, công nợ và QR không đổi.
- (ghi 25/12/2026, Antigravity soát `6d8caa8` mục A5; **chỉ ghi, chưa sửa mã**) **Hàng vay đã chuyển thành mua thì không trả xưởng được.** Ví dụ giả: vay 5 kg, chuyển cả 5 kg thành mua, rồi thấy 1 kg lỗi: màn Kho không cho trả xưởng lô vay. **Cách làm tạm (đủ ba bước, đúng thứ tự):** (1) bỏ lần chuyển mua; (2) trả vay 1 kg hàng lỗi; (3) chuyển mua lại 4 kg còn lại. Nợ xưởng và tồn kho ra đúng. Hướng sửa sau này: cho trả xưởng lô vay trong phần đã chuyển mua.
- (ghi 23/12/2026, **chưa sửa**; chủ chốt đợt Codex `041c01e..0bd9255` là **đợt vá cuối** cho ca phải tắt chốt máy chủ mới sinh ra, ca tương tự chỉ ghi ở đây) **Ba ca tự kiểm vẫn báo đạt, đã thử bằng dữ liệu giả.** App không tạo ra được, phải có toàn quyền cơ sở dữ liệu:
  - Khoản thu đã xác nhận mà bước tự trừ nợ không chạy, rồi phần trả trước đó bị hoàn hoặc đang chờ hoàn: khách vẫn nợ, không còn trả trước để đối chiếu. Nhìn số hiện tại thì giống hệt ca hợp lệ "chờ hoàn trước, phát sinh nợ sau".
  - Giá vốn của dòng hàng hoàn hỏng sai ngay lúc ghi (tắt chốt rồi thêm dòng). Sửa sau khi ghi thì bắt được.
  - Chi phí tháng ghi thẳng vào tháng đã chốt.
  - Codex soát `860ca4d..41b0671` (không thấy lỗi mới nặng) nêu thêm ba ca, cũng cần toàn quyền cơ sở dữ liệu, **chưa dựng lại để kiểm**: (a) LAI: giá vốn thứ hai cho cùng một điều chỉnh, đúng dòng và sản phẩm nhưng khác giá; (b) A2: khoản thu chỉ định đơn này bị phân bổ sang đơn khác của cùng khách, tổng vẫn đúng; (c) A1: hai lần trả giống hệt nhau bị nối nhầm vào cùng một dòng khách chịu.
- (ghi 23/12/2026, **chưa sửa, làm cùng phần kho**) **Chốt hàng về `returned_goods_guard` so với số đang ghi trên đơn, không phải số đã giao của lần đó.** Giao 3, Đưa về chưa giao, sửa đơn thành 9, ghi hàng về 7: máy chủ cho ghi. Tự kiểm báo A5 khi gặp.
- (ghi 23/12/2026, **chưa làm**) **Tính lại lãi tháng độc lập rồi so với hàm của máy chủ.** Không vừa giới hạn thời gian của `hh86_tu_kiem()`; cần hàm riêng, gọi riêng, mỗi đêm một tháng.
- (ghi 23/12/2026, **chưa làm**) **Tự kiểm gần chạm giới hạn thời gian khi có khoảng 13.000 đơn.** Khi email báo quá giờ, tách hàm thành hai lần gọi.
- (ghi 22/12/2026, **chưa sửa**) **Khôi phục từ bản sao lưu có ít hơn 8 dòng nhật ký thì dư vài dòng nhật ký.** Cơ sở dữ liệu mới có sẵn 8 dòng nhật ký do migrations sinh ra; `sao_luu.py` ghi đè theo số dòng nên dòng nào bản sao lưu không có thì còn lại. Chỉ gặp khi sao lưu ngay sau khi xóa sạch, trước khi nhập. Không ảnh hưởng tiền, đơn, khách. Lỗi nặng hơn cùng chỗ (khôi phục dừng hẳn vì trùng số nhật ký) đã sửa cùng ngày, chủ duyệt; bài thử `supabase/tests/sao_luu/khoi_phuc.sh`.
- (ghi 24/12/2026, Codex soát `7334225..7fe4cc7` mục 5; **chỉ ghi, chưa sửa**) **Bỏ hai dòng hàng về trong cùng một câu lệnh có thể làm tồn xuống âm.** Ca tái hiện: nhập 10 kg, bán hết; khách trả 2 kg ghi thành hai dòng hàng về 1 kg, cùng dòng đơn, cùng lô; trả xưởng 1 kg; bỏ cả hai dòng hàng về bằng **một** lệnh cập nhật: tồn từ 1 kg thành −1 kg thay vì bị từ chối. Đã dựng lại trên máy chủ tạm. App chỉ bỏ từng dòng một nên không gặp. Hướng sửa: chốt `private.stock_goods_guard` tính gộp mọi dòng hàng về đang bỏ trong lệnh, hoặc máy chủ từ chối lệnh bỏ nhiều dòng.
- (ghi 22/12/2026, hệ quả của việc chủ chọn không tắt chốt khi nhập lịch sử) **Phiếu giao và dòng thời gian của đơn cũ hiện ngày nhập, không phải ngày giao gốc** (`delivered_at` là giờ máy chủ ghi). Tiền, hạn trả, tháng tính lãi vẫn đúng ngày gốc. Cách sửa sau, chỉ ở app: khi ngày của `delivered_at` khác `delivery_on` thì hiện `delivery_on`. Đến khi sửa: không gửi lại phiếu của đơn cũ cho khách.
- (ghi 24/12/2026, soát `438455e..2a2a7d6` lỗi 4; **chưa sửa, để sau**) **Chốt tháng, số đổi đúng lúc lệnh chốt đang chạy:** app chỉ so lãi/lỗ thực. Các số khác đổi mà lãi/lỗ thực không đổi hoặc còn trống thì app không báo. Máy chủ vẫn lưu số thật lúc chốt.
- (ghi 24/12/2026, soát `438455e..2a2a7d6` lỗi 5; **chưa sửa, để sau**) **Chốt tháng, máy chủ trả số liệu rỗng (`[]` hoặc `{}`):** app báo "số liệu tháng vừa đổi" thay vì "không đọc lại được". Vẫn không chốt.
- (ghi 24/12/2026, Codex `7b50231..5c95a8b` lỗi L2; **chưa sửa, để sau**) **Nợ đầu kỳ có thể hiện số cũ sau khi một khoản thu báo chưa rõ:** máy chủ ghi xong khoản thu SAU lượt đọc riêng của màn Nợ đầu kỳ thì màn đó vẫn hiện số nợ cũ và nút Bỏ khoản tới khi mở lại màn. Không sai sổ: máy chủ vẫn chặn bỏ khoản đã có tiền trừ. Hướng sửa: dữ liệu chung tải lại xong thì màn Nợ đầu kỳ đọc lại.
- (ghi 23/12/2026, Codex soát `a073733..dbd7a88` lỗi 6; **chưa sửa, chờ thử trên điện thoại thật**) **Backspace có thể mắc ở dấu chấm trong ô tiền trên vài bàn phím điện thoại.** Ca tái hiện (mới mô phỏng): gõ `1.250.000`, đặt con trỏ ngay sau dấu chấm đầu, bấm Backspace; bàn phím chỉ phát `input`, thiếu cả `beforeinput` và `keydown` thì số không đổi, con trỏ về chỗ cũ. Không sai tiền. Không đoán là "xóa một chữ số" vì không phân biệt được với bôi đen riêng dấu chấm rồi xóa.
- (ghi 23/12/2026, có từ trước; **đã sửa 24/12/2026, commit `b73688d`**) **Rời màn trước khi máy chủ trả lời thì mất lời báo chưa rõ ở Đối chiếu tuần, Cài đặt.** Ca tái hiện: Đối chiếu tuần bấm Lưu, sang màn Khách hàng, máy chủ trả 504: không màn nào báo, quay lại cũng không thấy. Đã thử được ở Đối chiếu tuần; Cài đặt cùng cách viết. Chi phí tháng đã sửa 23/12/2026 (`0a7f13c`); hai màn này sửa theo cùng cách.
- (ghi 23/12/2026, Codex soát `dbd7a88..06f4f03` lỗi 7; **chỉ ghi, chưa sửa**) **Tiền cỡ hàng triệu tỉ có thể lệch 1 đồng khi nhân số lượng.** Ví dụ 1 kg × 4.503.599.627.370.496 đ ra ...497 đ, vì phép nhân trung gian trong `logic.js` vượt mức số nguyên giữ đúng được. Rất xa mức tiền thật của HH86.
- (ghi 22/12/2026, chủ giao **làm sau**) **Bài kiểm chạy trên bản chính không được làm nhảy bộ đếm số đơn.** Hủy giao dịch không lùi bộ đếm (`orders_order_no_seq`), nên mỗi lượt 27 tệp SQL làm số đơn nhảy khoảng 180 số. **Đến khi sửa xong: không chạy bộ kiểm có tạo đơn trên bản chính**, chỉ chạy trên bản thử hoặc cụm tạm. Không dùng cách đặt lại bộ đếm sau khi kiểm khi đã có đơn thật: có thể trùng số với đơn vừa tạo.
- (ghi 22/12/2026, chủ giao **làm sau**) **Sửa bài thử `supabase/tests/so_du_luc_mo_kiem_thu.sql` để trừ dữ liệu có sẵn thay vì giả định bảng trống.** Mục 06, 21 và 30 đếm cả bảng (`t.dem`), nên trượt trên project đã có khoản thu, trừ cọc hoặc hoàn tiền (bản thử: trượt 06 và 30). Cách sửa đã thử bằng bản sao tạm, đạt 45/45: ghi số dòng có sẵn lúc bắt đầu, `t.dem` trả số dòng tăng thêm.
- (ghi 22/12/2026, chủ bảo **để sau**) **Bản thử chưa áp `20261221100000_thu_hoi_maintain.sql`** (bản chính đã có). Đến khi áp, `quyen_maintain_kiem_thu.sql` trượt 3/4 mục trên bản thử là đúng dự kiến.
- (ghi 22/12/2026, Codex soát `c065b3c..d069146`: **không thấy lỗi mới nặng**; chủ bảo **chỉ ghi, chưa sửa**) **Năm mục còn lại của vòng chốt số dư:**
  - **Quy tắc tạm cho người dùng app (đến khi sửa xong mục 1):** gặp thông báo **"số dư đã đổi"** thì **tin câu "Sau khi tải lại, khách còn nợ…"**, không tin câu nói lý do đứng cạnh nó.
  - **(1) Thông báo trả ngay khi `HH86_SO_DU_DOI` tự mâu thuẫn.** Lưu đơn kèm trả ngay mà số dư đã đổi: thông báo vẫn hiện "Khách có thêm khoản nợ…", mâu thuẫn với câu "Sau khi tải lại, khách còn nợ…" ngay cạnh. Chỉ sai lời, máy chủ đã từ chối khoản thu nên không sai tiền.
  - **(2) Máy chủ giả của `scripts/thu_trinh_duyet_ghi_nhieu_buoc.cjs` không tạo khoản phải thu khi giao đơn**, nên ca trả ngay chưa chạy trên số nợ giống máy chủ thật. Chỉ ở bài thử.
  - **(3) Máy chủ giả của bộ thử phản hồi muộn (`phan_hoi_muon`) chưa kiểm số dư và số cọc lúc mở ô**, nên app gửi thiếu hoặc gửi sai hai số này thì bộ đó không bắt được. Chỉ ở bài thử.
  - **(4) Máy chủ giả Trừ cọc chuẩn hóa `order_id` khác SQL**, nên gửi lại cùng mã có thể báo CONFLICT sai, trong khi máy chủ thật trả DONE. Chỉ ở bài thử.
  - **(5) Bộ ngẫu nhiên, luật R20:** chưa kiểm dòng đã ghi khi dữ liệu hợp lệ (mới kiểm nhận hay từ chối); ca ghi đồng thời chờ cố định 150 ms, máy chậm thì hai lần ghi có thể không thật sự chồng nhau. Nên chờ đến khi thấy phiên kia đang giữ khóa.
- (ghi 21/12/2026, Codex soát `aa5488b..6731abf`, đợt số dư lúc mở ô; **chỉ ghi, chưa sửa**) **Giới hạn của chốt số dư lúc mở ô:**
  - ~~**(a) Các thao tác khác đổi công nợ không lấy khóa theo khách.**~~ **Đã sửa 21/12/2026** (Codex soát `6731abf..c065b3c` lỗi 1, `77f32fa`): chốt lấy khóa dòng khách trước khi đọc số dư; duyệt / từ chối hoàn tiền cũng khóa khách. Nội dung cũ: Chốt so số dư sau khi khóa theo khách (`pg_advisory_xact_lock`), nhưng giao đơn, điều chỉnh, duyệt khoản chờ, bỏ khoản nợ đầu kỳ không lấy cùng khóa. Một thao tác như vậy chốt xong đúng lúc giữa bước so số dư và lúc lần ghi tiền chốt xong thì lần ghi vẫn được ghi theo số dư vừa so. Máy chủ vẫn trừ tiền đúng thứ tự, không sai tiền; chỉ là trường hợp "ô ghi theo số cũ" có thể lọt trong khe rất ngắn đó. Cách sửa dự kiến: cho các hàm đó lấy cùng khóa theo khách (đổi hàm máy chủ, chờ chủ duyệt).
  - ~~**(b) Hoàn tiền từ cọc so với tiền trả trước**~~ **Đã sửa 21/12/2026** (Codex soát `6731abf..c065b3c` lỗi 3, `4d4cac5`): hoàn từ cọc gửi và máy chủ so thêm số cọc còn lại của đúng khoản cọc. Nội dung cũ: (đúng như chủ duyệt: Cọc, Hoàn tiền so với tiền trả trước), không so với số cọc đang giữ của khoản cọc đó. Số cọc còn giữ vẫn do chốt cũ của máy chủ chặn (`HH86_REFUND_EXCEEDS`).
  - **(c) Ghi không có mã lần ghi** (đường cũ, hàm ghi riêng, bộ ngẫu nhiên) không qua chốt số dư, như chốt nghi trùng. App hiện mọi lần ghi tiền đều có mã.
- (ghi 21/12/2026, Codex soát `e033447..079417e` mục 4; **chỉ ghi, chưa sửa**) **Nợ đầu kỳ, ba chỗ còn sót ở app (không sai tiền, máy chủ vẫn đúng):**
  - **(a) Hai tab sửa hai ô của cặp bằng chứng đè nguồn của nhau.** Ca tái hiện: tab A mở ô sửa, đổi nguồn (ví dụ Zalo → Sao kê); tab B mở ô sửa cùng khoản, chỉ đổi ghi chú bằng chứng. Vì nguồn và ghi chú bằng chứng luôn gửi cùng nhau, lần lưu sau gửi lại nguồn cũ của tab đó và đè nguồn tab kia vừa sửa. Cách sửa dự kiến: gửi kèm giá trị lúc mở ô và để máy chủ từ chối khi đã khác (cần đổi hàm máy chủ hoặc thêm điều kiện cập nhật, chờ chủ duyệt), hoặc app đọc lại dòng ngay trước khi gửi và báo khi đã có người sửa.
  - **(b) Lời báo "lệnh bỏ trước đã có hiệu lực" hiện sai khi CONFLICT do tab khác bỏ với lý do khác.** Ca tái hiện: tab A bỏ khoản với lý do X (chưa rõ); tab B bỏ cùng khoản với lý do Y (xong). Tab A bấm lại: máy chủ trả `HH86_REQUEST_CONFLICT`, lượt tải thấy khoản đã bỏ nên app báo "lệnh bỏ trước đã có hiệu lực" như thể lý do X đã được ghi. Cách sửa dự kiến: so lý do trên máy chủ với lý do của lệnh này; khác thì báo "khoản đã được bỏ ở nơi khác với lý do: …".
  - **(c) Ô bỏ khoản chỉ kiểm `r.voided_at` (danh sách), không kiểm `b.voided_at` (số dư).** Ca tái hiện: danh sách và số dư đọc cùng lúc nhưng trả về lệch nhau (danh sách chưa thấy bỏ, số dư đã thấy): ô bỏ khoản vẫn mở. Máy chủ từ chối hoặc trả "đã bỏ", không sai tiền. Cách sửa dự kiến: ô chỉ mở khi cả hai đều chưa bỏ.
  - ~~**Giới hạn của khóa ô Khách đã trả sau lệnh bỏ chưa rõ (mục 2 cùng đợt):** khóa tự mở sau 1 phút.~~ **Đã thay 21/12/2026** (Codex soát `079417e..aa5488b` mục 2): không còn ngưỡng thời gian, không còn tự đọc theo giờ; khách "chờ đối chiếu bỏ khoản" chỉ hết chờ khi lượt đọc mới thấy khoản đã bỏ hoặc lệnh bỏ thất bại chắc chắn.
- (ghi 21/12/2026, Codex soát `5f69f6f..0905f78` mục 7; **chủ bảo không sửa, chỉ ghi**) **Nghi khóa chết khi sửa hạn trả và bỏ cùng một khoản nợ đầu kỳ cùng lúc:** hàm bỏ khoản (`hh86_bo_no_dau_ky`) khóa theo khách trước rồi mới khóa dòng khoản nợ; lần sửa hạn trả ghi thẳng vào dòng khoản nợ (khóa dòng trước). Hai thao tác trên cùng một khoản chạy đúng lúc (ví dụ hai máy của chủ) có thể chờ nhau vòng tròn; PostgreSQL sẽ hủy một bên (lỗi khóa chết), không sai tiền, app báo không lưu được hoặc chưa rõ. Cách sửa dự kiến: cho lần sửa lấy khóa theo cùng thứ tự (khách rồi dòng), cần đổi hàm máy chủ nên chờ chủ duyệt.
- ~~(ghi 19/12/2026, phiên triển khai) Bài thử `cuoc_gui_hoan` mục 86 phụ thuộc dữ liệu~~ **Đã sửa 19/12/2026** (chủ giao): mục 86 nay kiểm theo nhật ký thay đổi (ngày hủy chỉ ghi lúc chuyển sang Đã hủy, không gán ngược cho đơn đã hủy), chạy đúng cả khi đã có đơn hủy thật.
- (ghi 19/12/2026, phiên triển khai) **Bộ `thu_trinh_duyet_ghi_mot_lan.cjs` chạy rất lâu** (khoảng 10 phút, 144/144 đạt) so với các bộ khác (dưới 2 phút); dễ bị cắt nếu đặt giới hạn thời gian ngắn.
- (ghi 20/12/2026, Codex soát `f9b676b..cfe996b`: không thấy lỗi mới nặng, phần tiền đã qua cổng; **chủ bảo chỉ ghi, chưa sửa mã**) **Độ chính xác máy chủ giả** (`scripts/may_chu_gia.cjs`, chỉ dùng trong bài thử; app và máy chủ thật không bị ảnh hưởng):
  - **R05-A — gửi lại Đổi giá cùng mã báo CONFLICT thay vì DONE.** Ca tái hiện: ghi Đổi giá (`price_change`, không gửi `qty_change`) có mã lần gửi, rồi gửi lại y hệt. Máy chủ thật điền mặc định `qty_change = 0` nên so khớp và trả `HH86_REQ_ID_DONE`; máy chủ giả chưa điền mặc định này, so `qty_change` thiếu với 0 nên trả `HH86_REQ_ID_CONFLICT`.
  - **R06-A — không gửi đơn giá thì lấy giá gốc, không lấy giá còn hiệu lực.** Ca tái hiện: dòng đã có Sửa ghi sai ở mức giá khác (hoặc đã đổi mức), gửi điều chỉnh không kèm `unit_price`. Máy chủ giả điền `unit_price` bằng giá gốc của dòng (`order_lines.unit_price`) thay vì giá còn hiệu lực như máy chủ thật, nên tiền hàng của điều chỉnh có thể khác.
  - **R06-B — thành tiền dòng đơn lệch 1 đ.** Ca tái hiện: dòng 1,001 kg × 100.500 đ. Máy chủ giả tính `Math.round(qty*price)` trên số thực (1,001 × 100.500 = 100.600,49999… → 100.600), còn `L.lineAmount()` và máy chủ thật tính chính xác 100.600,5 → 100.601. Lệch 1 đ.
  - **R07-A — bài thử 504 thêm dòng vào đơn đã giao.** Ca tái hiện: ca c) của `scripts/kiem_may_chu_gia_pg.cjs` ghi muộn một dòng hàng mới (`order_lines`) vào đơn đã giao. Máy chủ thật từ chối (`HH86_ORDER_LOCKED`); máy chủ giả vẫn ghi, nên bài thử kiểm một việc máy chủ thật không cho làm. Sửa: dùng đơn nháp cho ca này, và máy chủ giả chặn thêm dòng vào đơn đã giao như máy chủ thật.
  - **R07-B — các lần ghi muộn không liên quan bắt nhau chờ.** Ca tái hiện: một lần ghi muộn vào bảng tiền của khách A đang chạy; lần ghi đơn (hoặc dòng, điều chỉnh) của khách B phải chờ nó xong. Máy chủ thật chỉ khóa theo khách / theo dòng đơn, nên B không phải chờ. Bài thử chỉ chậm hơn, không sai tiền, nhưng có thể che lỗi thứ tự. Sửa: chỉ chờ các lần ghi muộn cùng khóa (cùng khách, cùng dòng đơn).
- (ghi 20/12/2026, Codex soát `70a3fe3..ae40cd8` lỗi 11; **chỉ ghi, chưa làm**) **Thứ tự lấy khóa khi một giao dịch ghi cho nhiều khách:** chốt nghi trùng khóa theo khách (`pg_advisory_xact_lock`). Hiện mỗi lần ghi chỉ chạm một khách nên không có khóa chéo. Nếu sau này có thao tác ghi nhiều khách trong một giao dịch (ví dụ chuyển cọc giữa hai khách, nhập hàng loạt), phải lấy khóa theo thứ tự cố định (sắp theo mã khách) trước khi ghi, để hai giao dịch không chờ nhau vòng tròn.
- (ghi 20/12/2026, Codex soát `70a3fe3..ae40cd8` lỗi 5; **chỉ ghi, chưa làm**) **Ngày thu theo ngày máy chủ:** ngày thu của khoản trả ngay (và các ô ghi tiền) hiện chốt theo đồng hồ máy người dùng (giờ Việt Nam) lúc bắt đầu nhập. Máy có giờ sai thì ngày thu sai. Cách làm sau: máy chủ điền ngày thu (ngày Việt Nam của máy chủ lúc ghi) khi app không gửi, hoặc kiểm ngày gửi lên không quá xa ngày máy chủ; cần thêm hàm hoặc chốt nên phải chờ chủ duyệt.
- (ghi 18/12/2026, Codex soát `0514ca9..2316084` mục 6) Chuyển nốt các bộ thử trình duyệt chỉ kiểm màn hình đọc (danh_sach_don, lich_su, lai_tung_don, ke_toan_gia_von, tai_du_dong, doi_tai_khoan, hang_hoan_ve, ghi_mot_lan, tai_lai_chong, tai_lai_that_bai, buoc_rieng, doi_chieu_chua_ro) sang máy chủ giả có lưu `may_chu_gia.cjs`.
- (ghi 17/12/2026, Codex soát `d210c5c..0514ca9` lỗi 10; **lời báo từng bước đã sửa 24/12/2026, commit `7afc421`; các lệnh vẫn ghi lần lượt, chưa gộp thành một lần**) **Phần Cài đặt ghi nhiều bước chưa tách từng bước:** lưu Cài đặt (thu thêm, ngưỡng, giới hạn, lãi tối thiểu, chu kỳ nhóm khách, sản phẩm, loại chi phí) gọi máy chủ nhiều lần liên tiếp nhưng chưa đi qua cách ghi từng bước có tên; một lần giữa chừng hỏng thì thông báo chưa nói rõ phần nào đã lưu. Không chạm tiền phải thu hay khoản thu; làm khi sửa màn Cài đặt.
- (ghi 17/12/2026, Codex soát `3f471f7..d210c5c` lỗi 6; **chủ bảo chỉ ghi, chưa sửa**) **Thông báo thu tiền cũ đè thông báo mới:** ghi hai khoản thu liền nhau, lần ghi thứ nhất xong muộn hơn thì thông báo của nó ("Đã ghi khoản trả …, còn nợ …") có thể hiện đè lên thông báo của lần sau. Số liệu đúng (chỉ lần tải mới nhất được thay dữ liệu), chỉ dòng thông báo sai. Cách sửa dự kiến: mỗi lần ghi có số thứ tự như lần tải lại, chỉ lần mới nhất được đặt thông báo.
- (ghi 17/12/2026, Codex soát `3f471f7..d210c5c` lỗi 10; **chủ bảo chỉ ghi, chưa sửa**) **`config.js` treo không có thời hạn:** nếu máy chủ nhận yêu cầu `config.js` mà không trả lời (không lỗi, không xong), app đứng ở màn chờ mãi, không hiện nút "Thử lại". Cách sửa dự kiến: đặt thời hạn (ví dụ 15 giây) cho lần tải `config.js`; quá hạn thì coi như lỗi, hiện thông báo và nút "Thử lại".
- (ghi 17/12/2026, Codex soát `3f471f7..d210c5c`; **chủ bảo chỉ ghi, chưa làm**) **Bài SQL hồi quy cho lệch làm tròn giá vốn:** thêm một bài thử SQL tái hiện ví dụ của Codex (giá vốn 100.001 đ/kg, đơn 2 kg, trả hai lần 0,5 kg: app 100.000, máy chủ 100.002) và kiểm mức lệch không vượt số dòng điều chỉnh số lượng âm trong kỳ (mỗi dòng tối đa 1 đồng), công nợ không đổi. Ví dụ hiện mới chép theo Codex, chưa kiểm bằng SQL. Xem `docs/quy-tac-so-lieu.md` A3.
- (ghi 16/12/2026, Codex soát `807af88`: không thấy lỗi mới nặng; **chỉ ghi, chưa sửa mã**) Nguy cơ khóa chết khi hai phiên cùng xử lý **nhiều yêu cầu trong một giao dịch** (mỗi phiên khóa dòng đơn của các đơn theo thứ tự khác nhau). App không gửi kiểu này: mỗi lần chỉ duyệt hoặc từ chối một lần gửi của một đơn.
- (ghi 16/12/2026, Codex soát `807af88`; **chỉ ghi, chưa sửa**) Bài thử đồng thời TC.01–02 đang dựa vào thời gian chờ (phiên kế toán bắt đầu sau 0,5 giây). Nên sửa để chỉ khởi động thao tác của phiên kế toán sau khi đã xác nhận phiên chủ đang giữ khóa (ví dụ xem `pg_locks`), để bài thử không phụ thuộc tốc độ máy.
- (ghi 16/12/2026, Codex soát `dcef83a` mục 4, **chủ bảo chưa sửa**) Đơn đã hủy có thể hiện −1đ sau khi bỏ dòng hàng hỏng khách chịu theo thứ tự đặc biệt (tiền máy chủ đúng, khoản nợ hàng hỏng riêng đã bỏ hết). Ví dụ Codex: đơn 3 kg × 100.000, chiết khấu 2.000, trả hết 3 kg một lần, ghi hai dòng hỏng khách chịu mỗi dòng 1 kg (+99.333 và +99.334), bỏ dòng thứ nhất trước khi hủy (máy chủ trừ 99.334), hủy đơn rồi bỏ dòng thứ hai: app còn −1đ. Tương tự: 1 kg × 100.020, thu thêm 4,5%, hai dòng khách chịu mỗi dòng 0,5 kg có thể còn thu thêm −1đ. Gợi ý của Codex: với đơn đã hủy, dựng phần khách chịu từ các dòng hàng hoàn về còn hiệu lực và khoản nợ hàng hỏng tương ứng, thay cho cách loại riêng bản ghi cộng.
- (ghi 14/12/2026) Chủ hủy đơn **chưa giao** kèm cước vẫn là hai lần gọi máy chủ (đổi đơn sang đã hủy, rồi ghi cước). Làm thành một lần gọi, chống ghi lặp, như `hh86_ghi_huy_giao`.
- (ghi 15/12/2026, Codex soát `835e392`–`907338c`, chủ bảo **không sửa**) Hủy đơn có **nhiều lần trả hàng** mà khách chịu cả hai lần: khoản thu thêm có thể lệch 1 đồng khi làm tròn đúng nửa đồng. Ví dụ: 2 kg, giá 101.000, chiết khấu 1.000, thu thêm 4,5%, trả hai lần mỗi lần 1 kg, khách chịu cả hai, hủy đơn thì thu thêm 9.045 thành 9.046.
- (ghi 15/12/2026, chủ bảo **chỉ ghi, không sửa**) Sửa số lượng đơn sau "Đưa về chưa giao" làm sai giới hạn hàng hoàn về của **lần giao cũ** (giới hạn đang tính theo số lượng hiện tại của dòng). Sửa đúng cần lưu số lượng theo từng lần giao, tức là **đổi bảng**. Trong lúc chạy thật dùng quy tắc: **ghi hàng hoàn về của lần giao cũ xong rồi mới sửa số lượng đơn.**
- (ghi 15/12/2026, chủ bảo **giữ như hiện nay**) Trừ cọc vào một đơn đã hết nợ: máy chủ vẫn nhận và trừ sang đơn khác của cùng khách. Tiền khớp (cọc giảm đúng bằng số nợ đơn kia giảm). Cân nhắc chặn (báo "đơn này không còn nợ") nếu khi dùng thật gây nhầm.
- (ghi 15/12/2026, chủ bảo **chỉ ghi, không sửa**) Lệch 0,5 đồng ở giá vốn âm (làm tròn nửa đồng khi giá vốn của phần bớt là số âm). (Bổ sung 17/12/2026, Codex soát `3f471f7`: lệch làm tròn giá vốn phần trả hàng có thể cộng dồn theo số lần trả, ví dụ giá vốn 100.001 đ/kg, 2 kg, trả hai lần 0,5 kg: app 100.000, máy chủ 100.002, lệch 2 đ.)

**Còn chờ chủ quyết:**
1. ~~**Ngày chốt chuyển dữ liệu: chưa chốt.**~~ **Thay 22/12/2026** bằng nhập cả lịch sử (mục 5). Còn chờ kênh PTKD: sổ có trả hàng / hoàn tiền / cước hoàn không; phải thu chốt 18/12/2026 đã gồm nợ đầu kỳ chưa.
2. Chỗ chạy app chính thức: chủ đã tự kiểm giá, điều khoản (báo 05/12/2026). Còn chờ chủ nói chốt chính thức Cloudflare Workers (cách 2) cho dữ liệu thật.
3. Khoản thu thêm: chờ cơ quan thuế xác nhận tên gọi chính thức và cách kê khai; chờ xác nhận có tính vào doanh thu không (hiện N/A).
4. File mẫu S1a-HKD chính thức, cần có trước Bước 5.
5. (ghi 16/12/2026) **Đề xuất "máy chủ tính, app chỉ hiển thị"**: bỏ phần tính tiền theo mức giá bị viết hai lần (máy chủ SQL và app JS), để máy chủ tính sẵn phiếu, số xem trước và lãi tháng; app chỉ hiện. Có thêm hàm đọc và cấp quyền gọi hàm cho người dùng đã đăng nhập (đổi quyền), không thêm cột. Chờ chủ "duyệt".
6. (ghi 17/12/2026, chủ hỏi khi thử đơn #2592 trên bản thử) **Đề xuất "lãi lỗ từng đơn trong Báo cáo"**. **17/12/2026: chủ "duyệt" cả 3 phần** (lý do của chủ: sau này có đơn biếu tặng). **Đã làm trên nhánh, chờ Codex soát, CHƯA đưa lên Cloudflare.** Điểm lưu trước khi đổi giao diện: `5d9cc76`. Đã làm đúng như dưới đây: `periodOrderProfit` và bộ lọc `loss` trong `logic.js`; chữ lãi/lỗ mỗi đơn, lãi lỗ cộng theo dòng ngày, khối kỳ và bấm số đơn lỗ để mở bộ lọc trong `app.js` (chỉ chủ). Bài thử mới: `scripts/kiem_lai_tung_don.mjs` (18 mục), `scripts/thu_trinh_duyet_lai_tung_don.cjs` (30 mục, chủ, kế toán, bán hàng). Hai bộ cũ chỉ sửa số nút lọc (chủ 6, vai khác 5).
   - **17/12/2026, Codex soát `5ebca6e`** (không thấy lỗi nặng trong công thức lãi; 4 việc). Chỉ sửa app, cấu hình tệp và bài thử; **không đổi bảng, quyền, công thức tiền ở máy chủ**. Mỗi việc có bài thử tái hiện đã thất bại trên `5ebca6e`.
     - **Mục 1 (giới hạn 1.000 dòng):** không đọc được cài đặt giới hạn của project thử (tài khoản không đủ quyền đọc cấu hình API), nên coi là 1.000. Mọi lần tải cả bảng lúc mở app (đơn, dòng đơn, thanh toán, phân bổ, điều chỉnh, cọc, hàng hoàn về, cước, chi phí, giá vốn… 31 truy vấn, cùng hai hàm trả danh sách `hh86_lan_chot_thang`, `hh86_gia_von_hang_hoan`) nay tải theo trang 1.000 dòng, thứ tự ổn định (khóa riêng của dòng ở cuối), có số đếm thật từ máy chủ. Tải ít hơn số đếm, trùng dòng, hoặc máy chủ không trả số đếm: app không vào, báo "Dữ liệu tải về chưa đủ…", không tính lãi, không hiện số nào. Thêm chốt: đơn có tiền hàng mà không có dòng nào thì lãi N/A. Nhật ký thao tác vốn tải có giới hạn riêng nên không đổi. Bài thử `thu_trinh_duyet_tai_du_dong.cjs`: 501 đơn × 2 dòng, đơn #501 ra "Lỗ 40.000" (mã cũ "Lãi 200.000"); máy chủ cắt cứng thì báo thiếu dữ liệu. Các bộ thử trình duyệt cũ dùng chung `scripts/mock_dem.cjs` (máy chủ giả trả số đếm và chia trang như Supabase thật).
     - **Mục 2 (trộn phiên bản tệp):** `app/build.mjs` gắn cùng một mã phiên bản (tính từ nội dung) vào trang chính, `app.js`, `logic.js`, `vi.js`, `sw.js`, và ghi vào `sw.js` danh sách tệp kèm dấu vân tay SHA-256. Service Worker mới tải đủ cả bộ, kiểm từng tệp, rồi mới chuyển; thiếu hay lẫn một tệp thì giữ bộ cũ (đủ bộ) và thử lại lần sau; mỗi lần mở trang chỉ lấy tệp từ một bộ. App lúc mở so mã phiên bản của các tệp; khác nhau thì không chạy, báo rõ, tự tải lại đúng một lần. Lưu ý khi dùng: sau mỗi lần đưa bản mới lên, mở app lần đầu vẫn là bản cũ (bản mới tải ngầm), mở lại lần nữa mới thấy bản mới. Bài thử `kiem_sw_phien_ban.mjs` (mô phỏng Service Worker, 3 ca của Codex) và `thu_trinh_duyet_tron_phien_ban.cjs`.
     - **Mục 3:** còn đơn thiếu giá vốn thì khối kỳ ghi "Chưa ghi nhận đơn lỗ trong các đơn đủ giá vốn"; mọi đơn trong kỳ đều thiếu thì "Chưa đủ giá vốn để xác định".
     - **Mục 4:** thêm bài thử đơn chờ giao, đơn hủy (#5, #7), đơn bị cắt dòng, mọi đơn thiếu giá vốn; bài thử trình duyệt chủ đang chọn "Bán lỗ" thì đăng xuất, kế toán đăng nhập trên cùng trang (không thấy nút, số lãi lỗ nào).
   - **18/12/2026, Codex soát `2316084..0785853`** ("còn lỗi nặng"; **chủ DUYỆT**: (a) khóa cứng ô ghi khi "chưa rõ"; (b) máy chủ kiểm mã lần ghi trước mọi kiểm nghiệp vụ; (c) thêm mã lần ghi cho trừ cọc và hoàn tiền). Điểm quay lại: `0785853`. Mỗi mục có bài thử tái hiện đúng ca Codex nêu, thất bại trên mã cũ, commit riêng; không triển khai, không dùng khóa; migration chỉ chạy trên cụm PostgreSQL tạm; không đổi công thức tiền, không đổi quyền.
     - **Mục 1 (khóa cứng ô "chưa rõ"; lỗi 1, 2, 3, 6, 10):** mỗi lần ghi có mã lần ghi (Khách đã trả, Ghi tiền cọc, khoản khách trả ngay khi tạo đơn, Trừ cọc, Hoàn tiền, thêm chi phí tháng, chi phí phát sinh của đơn, Trả hàng, Hủy việc giao) được chụp lại **trước khi gửi**: nội dung gửi y nguyên (kể cả mã) và phần hiện cho người dùng, lưu trên máy theo từng người dùng (đóng / tải lại trang vẫn còn). Kết quả "chưa rõ" thì ô **khóa cứng**: không sửa số tiền, ngày, phương thức, nguồn cọc, đơn đích, ghi chú, số lượng; không đổi tháng (chi phí tháng); không cấp mã mới; chỉ còn hai nút **"Gửi lại y nguyên"** (đúng bản chụp, cùng mã) và **"Đóng và kiểm hồ sơ"**. Đối chiếu (tải lại) xong ô **vẫn khóa**. Mở lại ô của cùng khách / cùng đơn / chi phí tháng thì hiện lại ô đã khóa; hồ sơ khách có mục "lần ghi chưa rõ" ở đầu, bấm để mở. Bản chụp chỉ bỏ khi máy chủ trả lời chắc chắn: thành công (kể cả `HH86_REQ_ID_DONE`) hoặc thất bại có mã lỗi PostgreSQL / PostgREST (khi đó mã lần ghi được bỏ, lần lưu sau là lần ghi mới). Trả hàng / hủy giao gửi lại y nguyên **không kiểm lại số lượng còn lại ở app** (máy chủ kiểm mã trước). Chi phí đơn gửi lại xong thì mở lại ô giá vốn từ số máy chủ để lưu tiếp phần còn lại (duyệt lãi). Bỏ cách cũ "đối chiếu xong tự mở khóa, giữ số đang nhập". Chưa làm: chi phí phát sinh trong lúc **tạo đơn mới** (đơn chưa có mã lần ghi, nên vẫn dùng khóa nút "Lưu đơn" và nút xem đơn trên máy chủ như trước). Bài thử (trên mã trước mục này `7b8883c`): `ma_lan_ghi` ca I (504, máy chủ ghi xong sau lần đối chiếu; 28/32), `thu_chua_ro` (37/47), `sau_ghi_mot_phan`, `doi_chieu_chua_ro`, `ghi_mot_lan` (máy chủ giả ghi lần trả hàng dù mất phản hồi; trả hết số còn lại rồi gửi lại).
     - **Mục 4 (phiếu đổi giá rồi trả hàng, lỗi 4):** migration `20261218500000_phieu_doi_gia_sau_tra.sql` chỉ thay hàm đọc `hh86_phieu` (không đổi bảng, quyền, tiền hàng, công nợ, QR). Đổi giá và chiết khấu tách theo từng mức giá, theo tỉ lệ lượng hàng còn lại: chiết khấu còn = chiết khấu gốc × còn/gốc (không âm, đơn không chiết khấu thì 0); đổi giá còn = phần chênh còn lại. Giao 2 kg × 100.000, đổi giá ±20.000, trả 1 kg → đổi giá ±10.000, chiết khấu 0 (mã cũ: +20.000 / chiết khấu 10.000 và −20.000 / chiết khấu −10.000, app bỏ dòng đổi giá). Bài thử: SQL `phieu_may_chu` ca 11a–11d (mã cũ 114/122), trình duyệt `phieu_may_chu` ca "giảm giá rồi trả 1 kg", bộ ngẫu nhiên thêm quy tắc R10 (mã cũ: 13/48 chuỗi vỡ). Sửa thêm cùng ngày: lượt 200 (800 chuỗi) bắt được ca đổi giá được duyệt TRƯỚC một lần trả duyệt sau (lần trả mang theo một phần đổi giá) còn ra chiết khấu giả 6.667 đ; nay phần đổi giá còn lại được dựng lại theo đúng thứ tự và cách bớt của máy chủ (hàm đọc `private.phieu_pc_replay`), đơn không chiết khấu thì chiết khấu luôn 0. Ca SQL 11e (bản trước 129/131).
     - **Mục 5 (kiểm phản hồi, lỗi 5, 8):** `missingFields` kiểm kiểu và cấu trúc theo tên trường (mã: chuỗi; tiền, số đơn: số nguyên; trạng thái, loại: chữ; thời điểm: đọc được; `repeat`: đúng/sai); kết quả không phải đối tượng là thiếu mọi trường. Trường có dấu `?` được phép null nhưng phải có. `addContact` chỉ đòi cột NOT NULL của `contacts`. Hai hàm ghi trả hàng / hủy giao đòi `status` và `repeat`. `money()` không in NaN. Bài thử: logic `kiem_trang_thai_ghi` (mã trước mục này 35/45), trình duyệt `truong_bat_buoc` F3 (`grand_total` = "abc": mã cũ in "đã trả đủ NaN đ"), F4 (liên hệ có cột trống: mã cũ báo "Chưa lưu được") — mã cũ 13/16.
     - **Mục 7 (tài liệu A1, lỗi 9):** tách hai đường tạo khoản phải thu hàng hỏng khách chịu: (a) ghi thẳng ở lần "Hủy việc giao", mỗi dòng tạo ngay một khoản, không có chốt "lớn hơn 0" (đơn giá 0 đ → khoản 0 đ); (b) từ lần trả hàng trước đó, chỉ khi "Hủy cả đơn" mới tách khoản riêng và chỉ khi lớn hơn 0. Không đổi mã. Bài thử SQL `phieu_may_chu` ca 12a–12f kiểm đúng hai đường; ca 12a trái với câu cũ "chỉ tạo khi lớn hơn 0".
     - **Mục 2 (máy chủ kiểm mã trước; lỗi 3, 7):** migration `20261218400000_ma_lan_ghi_kiem_truoc.sql` thêm chốt `a0_req_id_first` chạy **đầu tiên** khi thêm dòng ở 5 bảng có mã lần ghi (khoản thu, chi phí đơn, chi phí tháng, trừ cọc, hoàn tiền): mã đã có và nội dung giống (so đủ số tiền, ngày, phương thức, đơn đích, ghi chú, loại, nguồn cọc, khách, tháng, loại chi phí; ghi chú bỏ dấu cách đầu/cuối như máy chủ) thì báo `HH86_REQ_ID_DONE`, khác thì `HH86_REQ_ID_CONFLICT`; không ghi gì. Hai lần gửi cùng mã cùng lúc: khóa theo mã, lần sau chờ lần trước. Hàm chốt chạy bằng quyền chủ hàm chỉ để thấy dòng cùng mã, không trả dữ liệu; **không đổi quyền trên bảng, không đổi công thức tiền**. Hai hàm ghi một lần (trả hàng, hủy giao) thêm khóa theo mã. App: `HH86_REQ_ID_DONE` thì đọc lại dòng theo mã, coi là thành công; `HH86_REQ_ID_CONFLICT` báo "Nội dung khác lần ghi trước…"; không còn đoán theo tên ràng buộc. Bài thử: SQL `ma_lan_ghi` (mã cũ 41/62: gửi lại điều chỉnh âm bị `HH86_EXPENSE_NEGATIVE`, trừ cọc hết bị `HH86_DEPOSIT_EXCEEDS`, hoàn tiền bị `HH86_REFUND_EXCEEDS`, nội dung khác chỉ báo "trùng"); PostgREST thật thêm ca khoản thu, chi phí đơn, điều chỉnh âm, nội dung khác (27/27); máy chủ giả trả đúng hai mã và chặn trùng mã trong cùng một lần gửi (`kiem_may_chu_gia`, mẫu cũ 7/11); trình duyệt `ma_lan_ghi` ca G, H (mã cũ 26/33).
     - **Mục 3 (mã lần ghi cho trừ cọc và hoàn tiền; lỗi 2):** migration `20261218300000_ma_lan_ghi_coc_hoan.sql` thêm cột `req_id` (uuid, cho phép trống, dòng cũ để trống) và ràng buộc duy nhất khi có giá trị cho `deposit_uses`, `refunds`; mã lần ghi không đổi được khi duyệt / từ chối. App tạo mã khi mở ô Trừ cọc, Hoàn tiền và gửi kèm như ba bảng đợt trước. Bài thử SQL `ma_lan_ghi` (thêm 11 ca; không có migration thì dừng vì thiếu cột), trình duyệt `thu_trinh_duyet_ma_lan_ghi.cjs` ca E, F (mã cũ 20/24: gửi lại ra hai dòng trừ cọc, hai dòng hoàn tiền).
     - **Mục 6 (bài thử):** câu kiểm "dòng cũ" của `ma_lan_ghi/kich_ban.sql` luôn đúng; nay `chay.sh` ghi dòng cũ (khoản thu, cọc, trừ cọc, hoàn tiền, chi phí đơn, chi phí tháng) **trước** migration mã lần ghi, chụp nội dung, rồi kiểm sau khi chạy hết migration: còn đủ, nội dung không đổi, mã để trống (cố ý làm hỏng dòng cũ: bài cũ vẫn đạt 23/23, bài mới báo không đạt).
   - **18/12/2026, Codex soát `0514ca9..2316084`** ("còn lỗi nặng"; phiếu máy chủ đúng hướng; **chủ DUYỆT chuyển việc chống ghi trùng sang máy chủ**). Điểm quay lại: `2316084`. Mỗi mục có bài thử tái hiện thất bại trên mã cũ, commit riêng; không triển khai, không dùng khóa; migration chỉ chạy trên cụm PostgreSQL tạm; không đổi công thức tiền, không đổi quyền.
     - **Mục 1 (máy chủ chặn ghi trùng; lỗi 1, 2, 3):** một migration `20261218100000_ma_lan_ghi.sql` thêm cột **mã lần ghi** `req_id` (uuid, cho phép trống, dòng cũ để trống) và ràng buộc duy nhất khi có giá trị cho `payments`, `order_expenses`, `monthly_expenses`; khoản thu không cho đổi mã sau khi ghi. App tạo mã mới mỗi lần **mở** ô ghi tiền / chi phí (ô Khách đã trả, Ghi tiền cọc, ô giá vốn + chi phí đơn, ô thêm chi phí tháng khi mở màn hình hoặc đổi tháng, mỗi khoản chi phí thêm ở màn Tạo đơn), giữ nguyên mã khi bấm lưu lại trong cùng ô. Gửi lại cùng mã: máy chủ báo trùng (23505) và không ghi; app đọc lại dòng đã có theo mã, khớp nội dung thì coi là thành công (khác nội dung thì báo lỗi, không ghi thêm). **Bỏ hẳn** danh sách "bước đã ghi" (`of.written`, bỏ qua bước khi lưu lại); thay vào đó ô đã ghi một phần hoặc chưa rõ thì **khóa nút Lưu** (không lưu lại trên ô cũ). Bài thử: SQL `supabase/tests/ma_lan_ghi` (23/23; không có migration thì dừng vì thiếu cột), trình duyệt `thu_trinh_duyet_ma_lan_ghi.cjs` với máy chủ giả có lưu `scripts/may_chu_gia.cjs` (mã cũ 9/16: đơn #102 mất khoản chi phí, mất phản hồi rồi lưu lại ra 2 dòng).
     - **Mục 2 (sau ghi một phần hoặc chưa rõ; lỗi 4, 9):** biểu mẫu đơn (sửa đơn, giá vốn + chi phí, hủy, gửi/hoàn…) đã ghi một phần hoặc chưa rõ thì **không lưu lại trên ô cũ**: khóa ô, tải lại từ máy chủ, đóng ô; tải được thì **mở lại ô bằng dữ liệu máy chủ** (sửa đơn khi đơn còn sửa được, giá vốn + chi phí) — dòng đã thêm mang ID của máy chủ, chi phí đã ghi nằm trong danh sách, ô số tiền trống — và báo phần nào đã có trên máy chủ; các ô khác thì mở hồ sơ khách kèm lời báo. Tải lại thất bại thì không mở lại trên số cũ. Ô ghi tiền (khoản trả, cọc, trừ cọc, hoàn tiền) còn mở khi đối chiếu xong thì **tự cập nhật** theo số mới, mở khóa, giữ số đang nhập (ô khoản trả / cọc giữ mã lần ghi nên ghi lại không trùng). Bài thử `thu_trinh_duyet_sau_ghi_mot_phan.cjs` (mã cũ 13/21); sửa `thu_chua_ro` (thêm kiểm ô tự mở khóa) và `luu_lai_khong_trung` theo cách mới. **Bổ sung khi chạy đủ bộ thử (18/12/2026):** ô ghi bằng **một hàm máy chủ có mã lần ghi riêng** (hủy việc giao, trả hàng) khi chưa rõ thì **giữ nguyên ô và cùng mã**, cho bấm Lưu lại (máy chủ không ghi trùng) như trước; lời báo tải lại thất bại của lần ghi một bước chưa rõ giữ câu "Chưa rõ đã ghi được hay chưa". Máy chủ giả của `ghi_mot_lan` trả đúng nội dung đã gửi (mục 6).
     - **Mục 3 (phiếu máy chủ; lỗi 5, 6):** migration `20261218200000_phieu_doi_gia.sql` chỉ thay hàm đọc `hh86_phieu` (cùng quyền): thêm `price_change` (tổng đổi giá đã duyệt, có dấu) và `discount_applied` (chiết khấu còn áp) để phiếu in **tiền theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu = tiền hàng**; không bao giờ in chiết khấu âm hay "−-". Đơn chưa giao, đã hủy, hoặc đã giao mà máy chủ chưa có khoản phải thu: phiếu báo trạng thái thật, không "Đã thanh toán đủ", không có nút lưu ảnh phiếu. Bài thử SQL thêm: marketing, tài khoản bị khóa, anon/public không có quyền EXECUTE, ca 7d kiểm đúng lỗi "permission denied" (mã cũ 74/80 → 80/80); trình duyệt `thu_trinh_duyet_phieu_may_chu.cjs` (mã cũ 19/30 → 30/30).
     - **Mục 4 (khóa Lưu đơn; lỗi 7):** khóa "Lưu đơn" nằm trên **chính đơn đang lưu** (không còn cờ chung): phản hồi của đơn cũ về muộn không khóa đơn mới; lời báo ghi rõ là của "lần lưu đơn trước (khách …)". Đơn nháp tạo dở (app không liệt kê đơn nháp): nút **"Xem đơn nháp #… trên máy chủ"** đọc đơn và các dòng thẳng từ máy chủ, hiện ngay dưới lời báo, nội dung đang nhập vẫn giữ; chưa rõ đã tạo chưa thì nút cho biết máy chủ có đơn hay không. Lời báo "đơn chưa giao" khi lưu xong dùng ngày giao của đúng đơn đã lưu. Bài thử `thu_trinh_duyet_khoa_luu_don.cjs` (mã cũ 4/9 → 9/9).
     - **Mục 5 (thiếu trường bắt buộc; lỗi 8):** mỗi lần ghi kiểm **đủ các trường mà thao tác dùng để đi tiếp** (mặc định là đúng các cột đã hỏi lại; ví dụ tạo đơn cần `order_no`, xác nhận/giao cần `order_no` và `grand_total`, khoản thu cần `status`); thiếu hoặc trống là **"chưa rõ"** (máy chủ có thể đã ghi), không đi tiếp bước sau (không ghi khoản trả với số tiền không đọc được, không in "#undefined" hay "NaN"). Hàm logic `missingFields` (bài thử `kiem_trang_thai_ghi`); trình duyệt `thu_trinh_duyet_truong_bat_buoc.cjs` (mã cũ 4/9 → 9/9).
     - **Mục 6 (máy chủ giả của bài thử):** máy chủ giả dùng chung **có lưu** `scripts/may_chu_gia.cjs`: ghi (POST/PATCH) áp vào db, câu trả lời là đúng các dòng vừa ghi (số đơn mỗi đơn một số, tổng đơn tính từ dòng đã ghi), GET đọc lại từ db theo bộ lọc, mã lần ghi trùng thì 23505 như máy chủ thật; có thể làm chậm, từ chối, mất phản hồi sau khi đã ghi, hoặc bớt trường của câu trả lời. Bài kiểm `kiem_may_chu_gia.mjs` (8/8; mẫu máy chủ giả cũ trả kết quả cố định `--mau-cu`: 0/8). Đã dùng cho mọi bộ thử ghi của đợt này và chuyển `ghi_nhieu_buoc` (thêm kiểm số trên máy chủ), `luu_lai_khong_trung` (bỏ số đơn cố định #9001). Các bộ thử chỉ kiểm màn hình đọc (danh sách đơn, lịch sử, lãi từng đơn…) vẫn trả kết quả ghi đơn giản vì không dùng câu trả lời ghi — ghi ở "Việc để làm sau".
     - **Mục 7 (tài liệu; lỗi 10):** `quy-tac-so-lieu.md` A1 khớp mã: đơn đã giao luôn tạo một khoản phải thu (kể cả 0 đ khi chiết khấu 100%), cước luôn > 0, hàng hỏng khách chịu chỉ tạo khi > 0. A3 bỏ câu "lệch bất kỳ dòng nào ngoài giá vốn là lỗi": giá vốn và các dòng lãi tính từ giá vốn có thể lệch trong mức tối đa, công nợ không lệch. A10 thêm trạng thái thật của phiếu và đổi giá tách khỏi chiết khấu; thêm A11 (mã lần ghi do máy chủ chặn ghi trùng).
   - **17/12/2026, Codex soát `d210c5c..0514ca9`** ("còn lỗi nặng"; **chủ DUYỆT chuyển phiếu và QR sang máy chủ tính**, thay cho cách vá ở app của lượt trước). Điểm quay lại: `0514ca9`. Mỗi mục có bài thử tái hiện thất bại trên mã cũ, commit riêng; không triển khai, không dùng khóa; migration chỉ chạy trên cụm PostgreSQL tạm của bài thử.
     - **Mục 1 (phiếu và QR do máy chủ tính; lỗi 1, 4):** thêm **một** migration `20261217100000_phieu_may_chu.sql`, chỉ thêm hàm chỉ đọc `hh86_phieu(p_order)`; không đổi bảng, quyền trên bảng hay công thức tiền (dùng lại `receivable_balances` và cách dựng mức giá `sku_replay` đang có). Hàm trả trong **một câu lệnh**: trạng thái đơn, dòng hàng sau điều chỉnh (trước và sau chiết khấu), hàng hỏng khách chịu, thu thêm, tổng, đã trả, còn phải thu, hạn trả, cờ được hiện QR. QR chỉ khi đơn đã giao, còn khoản phải thu, còn phải thu > 0 và dòng hàng khớp tiền hàng. **Quyền đọc:** ai xem được đơn (`can_see_order`: chủ, kế toán; nhân viên bán hàng chỉ khách của mình) thì xem được phiếu, như trước đây trong app; không cho người chưa đăng nhập. App: phiếu và QR chỉ lấy số từ hàm này (bỏ kiểm chéo `slipMismatch`); gọi lỗi hoặc trả thiếu số thì không hiện phiếu và QR, báo "Chưa tải được phiếu, thử lại" kèm nút "Thử lại". Bất biến A10. Bài thử SQL `supabase/tests/phieu_may_chu/chay.sh` (mã cũ 9/58, mới 58/58), trình duyệt `thu_trinh_duyet_phieu_may_chu.cjs`.
     - **Mục 2 (phản hồi ghi đọc không được; lỗi 2):** máy chủ trả 2xx mà phản hồi rỗng, JSON hỏng hoặc thiếu kết quả bắt buộc (mọi lần ghi đều hỏi lại dòng vừa ghi), hay lỗi 5xx không có mã của PostgreSQL/PostgREST (kể cả lỗi dạng chuỗi): xếp là **"chưa rõ"** (máy chủ có thể đã ghi), không bảo ghi lại. Lỗi không phải đối tượng vẫn giữ mã HTTP. Ghi dòng đơn của đơn mới nay cũng hỏi lại dòng vừa ghi. Bài thử `thu_trinh_duyet_thu_chua_ro.cjs` (thêm 4 ca), `kiem_trang_thai_ghi.mjs`.
     - **Mục 3 (lưu lại ghi trùng; lỗi 3):** biểu mẫu sửa đơn, giá vốn/chi phí, hủy đơn, cước nhớ các bước đã ghi; bấm lưu lại thì **bỏ qua phần đã ghi**, chỉ ghi tiếp phần chưa ghi (không ghi trùng chi phí phát sinh, giá vốn, dòng đơn). Đã ghi một phần thì thông báo không kèm câu "bấm lưu lại / thử lại" mà nói rõ "Phần đã ghi sẽ không ghi lại: bấm Lưu chỉ ghi tiếp phần chưa ghi". Đơn mới đã tạo (hoặc chưa rõ đã tạo chưa) mà bước sau hỏng: **khóa nút "Lưu đơn"** (bấm nữa sẽ tạo đơn trùng) đến khi bắt đầu đơn mới, báo mở hồ sơ khách để kiểm tra. Bài thử `thu_trinh_duyet_luu_lai_khong_trung.cjs` (mã cũ 8/17: ghi trùng chi phí, giá vốn, dòng đơn và cả đơn).
     - **Mục 4 (sau "chưa rõ"; lỗi 5, 6):** ghi tiền (khoản trả, cọc, trừ cọc, hoàn tiền) chưa rõ thì các nút ghi tiền **giữ khóa đến khi đối chiếu xong** (tải lại được số mới), kể cả đóng rồi mở lại ô ghi; tải lại xong thì **vẽ lại hồ sơ khách đang mở** theo số mới; tải lại thất bại thì vẫn khóa. Đơn mới mà khoản khách trả ngay chưa rõ: không báo "khách có thêm khoản nợ". Bài thử `thu_trinh_duyet_doi_chieu_chua_ro.cjs` (máy chủ đã ghi rồi mới mất phản hồi, lần tải lại chậm; mã cũ 5/8).
     - **Mục 5 (lỗi nhỏ 7, 9):** mỗi lần ghi nhiều bước có **danh sách bước đã ghi riêng** (không còn biến chung): lưu đơn mới đang chờ máy chủ mà sửa một đơn khác thì thông báo của mỗi lần chỉ kể bước của chính nó (mã cũ: đơn đã tạo mà báo "máy chủ chưa lưu gì, bấm lưu lại"). Mở phiếu không còn tải lại (mục 1) nên không bao giờ báo "Đã ghi" khi chỉ xem phiếu. Bài thử `thu_trinh_duyet_buoc_rieng.cjs` (mã `0514ca9`: 3/6).
     - **Mục 6 (bài thử PostgreSQL; lỗi 8, 11):** `chay.sh`, `kiem_an_toan.sh` dùng **hai thư mục tạm**: thư mục điều khiển (cấu hình, nhật ký, lệnh bọc; thuộc người chạy) và thư mục dữ liệu của cụm tạm (thuộc postgres; postgres tự xóa khi dọn). Chạy được bằng tài khoản thường có sudo. Ba script bật `set -euo pipefail`. Khởi động PostgREST xong thì kiểm **đúng tiến trình vừa khởi động đang nghe cổng thử**; cổng bị chương trình khác chiếm thì dừng, không chạy bài thử app. `kiem_bai_thu.sh` thêm: E1 chạy bằng tài khoản thường có sẵn sudo không cần mật khẩu (bài thử không cấp thêm quyền; không có thì BỎ QUA), E2 chạy bằng root đã bỏ quyền vượt phân quyền tệp (giống tài khoản thường), F cổng bị chiếm, G `set -e`. Mã cũ: 9/16.
     - **Mục 7 (tài liệu; lỗi 10):** `docs/quy-tac-so-lieu.md` A1: chỉ tạo khoản phải thu khi giá trị lớn hơn 0; A3, A8: lệch làm tròn giá vốn ảnh hưởng giá vốn và các dòng lãi tính từ giá vốn, không ảnh hưởng công nợ; A10 chuyển lên trước "Nguyên tắc chủ đặt". "Việc để làm sau": phần Cài đặt ghi nhiều bước chưa tách từng bước.
   - **17/12/2026, Codex soát `3f471f7..d210c5c`** ("còn lỗi nặng"; chủ duyệt sửa 7 mục). Chỉ sửa app, bài thử và tài liệu; **không đổi bảng, quyền, công thức tiền ở máy chủ, không thêm migration, không triển khai**. Mỗi mục có bài thử tái hiện thất bại trên mã cũ, commit riêng. Điểm lưu trước khi sửa: `d210c5c`.
     - **Mục 1 (phiếu và QR lệch nhau):** app đọc các bảng ở các thời điểm khác nhau nên phiếu ghi 600.000 mà QR đòi 1.000.000. **Chủ chọn vá ở app** (chưa làm "máy chủ tính, app chỉ hiển thị"): trước khi hiện phiếu và QR, app kiểm chéo tiền phải thu sau điều chỉnh (tính từ dòng đơn) với công nợ; lệch thì tải lại một lần; vẫn lệch thì không hiện phiếu và QR, báo cần tải lại trang. Bài thử `thu_trinh_duyet_phieu_khop.cjs`.
     - **Mục 2 (lời hứa giá cùng ngày):** chọn theo thứ tự cố định: ngày hứa, rồi lúc ghi, rồi mã; lời hứa sau cùng thắng. Đảo thứ tự đầu vào ra cùng một giá (bài thử logic 2.01–2.02).
     - **Mục 3 (ghi khoản thu khi mất phản hồi):** khoản trả, tiền cọc, trừ cọc, hoàn tiền: chưa rõ máy chủ đã nhận hay chưa thì báo "Chưa rõ, kiểm tra hồ sơ khách trước khi ghi lại", khóa nút ghi, tải lại số liệu; **không bao giờ bảo ghi lại**. Bài thử `thu_trinh_duyet_thu_chua_ro.cjs`.
     - **Mục 4 (ghi nhiều bước):** sửa đơn, giá vốn/chi phí, hủy đơn kèm cước, tạo đơn mới (kèm khoản khách trả ngay): mỗi bước ghi có tên; một bước hỏng thì báo đúng **phần đã ghi** ("Đã ghi: sửa dòng …"), bước hỏng, và bước đó thất bại (kèm lý do máy chủ) hay **chưa rõ**. **Lỗi mạng, phản hồi bị cắt ("terminated"), 502, 503, 504, hết giờ xếp là "chưa rõ"**; lỗi có mã của PostgreSQL/PostgREST là "thất bại". Chưa rõ thì không bảo ghi lại (kể cả khoản khách trả ngay khi lưu đơn). Bài thử `thu_trinh_duyet_ghi_nhieu_buoc.cjs`, `kiem_trang_thai_ghi.mjs`.
     - **Mục 5 (bài thử PostgreSQL):** `kiem_an_toan.sh` chạy hoàn toàn trong một cụm tạm giả làm cụm của máy (không đụng cụm PostgreSQL có sẵn); cả hai script chỉ dọn thứ đã tạo thành công; thiếu PostgREST thì **BỎ QUA với mã thoát 77** (không tính là đạt); PostgREST chạy với môi trường sạch, không nhận `PGRST_*` của máy. Bài thử `kiem_bai_thu.sh`.
     - **Mục 6 (tài liệu):** `docs/quy-tac-so-lieu.md` A1 thêm hàng hỏng khách chịu ghi ở "Đưa về chưa giao" và "Hủy cả đơn" (mỗi dòng đúng một khoản phải thu riêng nguồn "hàng hỏng"); A3, A8: lệch giá vốn **tối đa bằng số dòng điều chỉnh số lượng âm trong kỳ, mỗi dòng tối đa 1 đồng, không ảnh hưởng công nợ**.
     - **Mục 7:** ghi vào "Việc để làm sau": lỗi 6 (thông báo thu tiền cũ đè thông báo mới), lỗi 10 (`config.js` treo không có thời hạn), bài SQL hồi quy cho lệch làm tròn giá vốn. Chưa sửa.
   - **17/12/2026, chủ duyệt phương án sau Codex soát `3f471f7`** (3 nặng, 5 trung bình): **bỏ phân trang phía app**, chủ đặt **Max rows của Supabase = 50.000** cho cả bản thử và bản chính, giữ chốt "Dữ liệu tải về chưa đủ". Thay cho cách tải theo khóa của lượt `a4e581a` mục 1 và 3 dưới đây.
     - **Mục 1:** mỗi bảng và mỗi hàm trả danh sách tải đúng một lần kèm số đếm thật; nhận về khác số đếm (bị cắt ở Max rows) hoặc không có số đếm thì báo "Dữ liệu tải về chưa đủ", không hiện số nào. Máy chủ giả có tham số `max_rows`. Bài thử 501 đơn × 2 dòng: Max rows 1.000 thì app bị chặn, không bao giờ "Lãi 200.000" cho #501; Max rows 50.000 thì ra "Lỗ 40.000". Bảng vượt 70% giới hạn thì chuyển sang máy chủ tính tổng hợp.
     - **Mục 2 (hai lần tải lại chồng nhau):** mỗi lần tải lại có số thứ tự; chỉ lần mới nhất được thay dữ liệu và gỡ cảnh báo "chưa tải lại được", lần cũ về muộn bị bỏ. Nút "Lưu đơn" khóa đến khi tải lại xong. "Khách đã trả" mà tải lại thất bại thì không báo số còn nợ. Bài thử `thu_trinh_duyet_tai_lai_chong.cjs`: nợ 1.000.000, thu 200.000 (lần A chậm) rồi 300.000 (lần B thất bại), A về muộn: không hiện nợ 800.000 (mã cũ hiện).
     - **Mục 3 (bài thử PostgREST phải biệt lập):** `scripts/tich_hop_postgrest/chay.sh` nay dựng **một cụm PostgreSQL tạm riêng** (thư mục tạm mới, cổng riêng, chỉ nghe 127.0.0.1), tên CSDL và vai trò có hậu tố ngẫu nhiên; không kết nối cụm có sẵn, không xóa CSDL hay đổi mật khẩu vai trò có sẵn; xong thì chỉ dọn thứ chính nó tạo. Bài kiểm `kiem_an_toan.sh` (tạo CSDL canh gác trùng tên cũ, so mật khẩu mọi vai trò trước và sau): bản cũ xóa CSDL canh gác và đổi mật khẩu vai trò `authenticator`. Thêm ca kế toán có 3 lần chốt/mở ở hai tháng, ca hàm trả json (`hh86_so_lieu_thang`).
     - **Mục 4 (ghi thất bại mà vẫn báo "Đã ghi"):** chỗ gọi tải lại truyền kết quả lần ghi (được, bị từ chối, chưa rõ vì mất kết nối). Tải lại cũng thất bại thì: bị từ chối → "Chưa ghi được: <lỗi từ máy chủ>"; chưa rõ → "Chưa rõ đã ghi được hay chưa…, kiểm tra trước khi ghi lại"; ghi được → "Đã ghi, nhưng chưa tải lại được số nợ". Áp cho các tấm sửa đơn (submitOform) và màn Chờ duyệt. Bài thử `thu_trinh_duyet_ghi_that_bai_tai_lai.cjs` (mã cũ hiện "Đã ghi" cả khi máy chủ từ chối).
     - **Mục 6 (config.js hỏng lần đầu rồi mạng có lại):** app tự tải lại riêng `config.js` (không tải lại cả trang): được thì khởi động tiếp; không được thì báo mất mạng và tự thử lại khi có mạng; có mạng mà thiếu cấu hình thì báo thiếu khóa. Luôn có nút "Thử lại". Bài thử `thu_trinh_duyet_ngoai_tuyen.cjs` thêm ca máy chủ ngắt đúng lần tải `config.js` đầu (mã cũ báo nhầm "chưa được cài khóa kết nối") và ca bấm "Thử lại".
     - **Mục 7:** `Code.gs` (phiên bản 3.2) hàm `kiemThuMucRiengTu` chỉ đọc thư mục theo `THU_MUC_ID`; không thấy (hoặc chưa đặt) thì báo lỗi, không tạo thư mục, không ghi đè `THU_MUC_ID`. Bài thử sao lưu thêm hai ca này (mã cũ tạo thư mục mới).
     - **Mục 8 (tài liệu):** `docs/quy-tac-so-lieu.md` A3, A8 ghi rõ lệch làm tròn giá vốn phần trả hàng có thể **cộng dồn** theo số lần trả (ví dụ Codex: giá vốn 100.001 đ/kg, 2 kg, trả hai lần 0,5 kg: app 100.000, máy chủ 100.002, lệch 2 đ); A1 ghi rõ hàng hỏng khách chịu của đơn còn hiệu lực tính qua điều chỉnh, không cộng thêm khoản phải thu độc lập.
     - **Mục 5 (hết nhờ mục 1):** đã xác nhận không còn đường phân trang hay sắp xếp nào cho `hh86_lan_chot_thang`, `hh86_gia_von_hang_hoan` (bài thử PostgREST đếm: mỗi hàm gọi đúng một lần, không kèm tham số).
   - **17/12/2026, Codex soát `a4e581a`** (so với `5ebca6e`; 4 lỗi nặng, 5 trung bình). Chỉ sửa app, script sao lưu, bài thử, tài liệu; **không đổi bảng, quyền, công thức tiền ở máy chủ**. Điểm lưu trước khi sửa (chỉ có bài thử tái hiện): `4cb3b5e`. Mỗi việc có bài thử tái hiện đã thất bại trên mã cũ.
     - **Mục 1 (số đếm chỉ lấy ở trang đầu; tải theo vị trí):** phiên khác ghi thêm dòng giữa lúc tải thì dòng cuối bị đẩy ra ngoài mà số dòng vẫn khớp. Nay tải theo **khóa** (mỗi trang lấy các dòng sau khóa cuối của trang trước), tải xong hỏi lại số đếm; khác thì tải lại từ đầu, tối đa 3 lần; vẫn khác thì báo "Dữ liệu tải về chưa đủ", không hiện số nào. Thứ tự hiển thị xếp lại ở máy (so giờ theo thời gian thật). Bài thử `thu_trinh_duyet_tai_du_dong.cjs`: 2.000 khoản chi phí, chen một khoản ở vị trí 1.501 khi đang tải: đơn #501 ra "Lỗ 10.000" (mã cũ "Lãi 20.000"); chen trước khóa đã đọc: tải lại cho đủ; số dòng đổi mãi: báo chưa đủ.
     - **Mục 2 (ghi xong nhưng tải lại thất bại):** mã cũ báo "khách đã trả đủ" từ số cũ. Nay app báo "Đã ghi, nhưng chưa tải lại được số nợ, hãy tải lại trang", có nút tải lại, ẩn mọi số cũ (màn chính và các bảng), không hiện phiếu. Bài thử `thu_trinh_duyet_tai_lai_that_bai.cjs` (đơn 1.000.000, khách trả 200.000).
     - **Mục 3 (hàm `hh86_lan_chot_thang` trả SETOF json):** mã cũ hỏi kèm sắp xếp theo cột `id`, PostgREST thật từ chối (lỗi 400 "column … id does not exist"), **kế toán không mở được app**. Nay hàm này tải theo trang theo thứ tự sẵn có của hàm (tháng, mã), chống trùng bằng mã trong nội dung; `hh86_gia_von_hang_hoan` (có cột `id`) vẫn tải theo khóa. Máy chủ giả `scripts/mock_dem.cjs` nay từ chối giống PostgREST. Có thêm **bài thử tích hợp với PostgREST thật** (`scripts/tich_hop_postgrest/chay.sh`, cần chương trình postgrest bản 12; CSDL tạm, dữ liệu giả): kế toán và chủ mở app được, không lần hỏi nào bị từ chối (mã cũ: kế toán bị chặn). Vẫn ghi vào danh sách kiểm sau khi triển khai: **đăng nhập kế toán trên bản thử**, mở Báo cáo và màn Chi phí tháng.
     - **Mục 4:** `appsscript.json` thêm quyền `userinfo.email` (phần kiểm riêng tư cần biết tài khoản đang chạy). README có cách cấp lại quyền và kiểm một lần chạy theo lịch sau khi dán.
     - **Mục 5 (chỉ ghi, chủ bảo không sửa lần này):** Service Worker **đời cũ** (bản `5ebca6e` trở về trước, chưa có kiểm cả bộ) vẫn có thể chạy lẫn tệp hai bản đúng một lần khi nâng cấp lên bản mới. Bản chính cài lần đầu bằng bản mới nên không gặp; chỉ ảnh hưởng lần nâng cấp bản thử. Nếu thấy lạ sau lần đưa lên bản thử tới: đóng hẳn app rồi mở lại.
     - **Mục 6 (mở app khi mất mạng):** mã cũ báo "chưa được cài khóa kết nối" (vì `config.js` không lưu đệm). Nay báo "Mất mạng, kết nối lại để dùng" và tự mở lại khi có mạng; có mạng mà thiếu cấu hình thì vẫn báo thiếu khóa. Bài thử khởi động ngoại tuyến thật `thu_trinh_duyet_ngoai_tuyen.cjs` (bản đóng gói, Service Worker cài đủ bộ, cắt mạng, mở lại).
     - **Mục 7:** README sao lưu: chỉ thử chốt chia sẻ trên **dự án Apps Script thử riêng** và **thư mục trống** (hàm mới `kiemThuMucRiengTu`, không cần khóa); cảnh báo rõ không đổi quyền thư mục đang chứa bản sao lưu thật.
     - **Mục 8:** `Code.gs` báo lỗi chỉ có mã HTTP, tên hàm, mã lỗi đã lọc; không đưa nội dung phản hồi thô vào báo lỗi hay nhật ký. Bài thử có ca phản hồi chứa `total=12500000`, `email=test@example.com`.
     - **Mục 9:** `docs/quy-tac-so-lieu.md` sửa A1 (đủ các nguồn khoản phải thu) và ghi ngoại lệ làm tròn 1 đồng vào A3, A8.
   - **Vì sao:** Báo cáo (Ngày, Tuần, Tháng, Quý, Năm) hiện chỉ có "Lãi theo tháng" của cả tháng. Lãi hay lỗ của một đơn chỉ thấy khi mở đơn, bấm "Giá vốn & lãi". Chủ xem báo cáo tuần không biết đơn nào lỗ, lỗ bao nhiêu.
   - **Làm gì (chỉ giao diện, chỉ chủ thấy):**
     1. Khối "Danh sách đơn" trong Báo cáo: mỗi đơn đã giao thêm một chữ nhỏ "Lãi 120.000" hoặc chữ đỏ "Lỗ 295.000". Ở chế độ Tháng, Quý, Năm, dòng ngày thêm số lãi cộng của các đơn trong ngày (âm thì đỏ).
     2. Thêm bộ lọc "Bán lỗ" bên cạnh "Đã giao", "Chờ giao"…: chỉ các đơn đã giao có lãi âm trong kỳ.
     3. Thêm khối nhỏ "Lãi lỗ các đơn giao trong kỳ" ở mọi kỳ (kể cả Tuần): tổng lãi các đơn, số đơn lỗ và tổng lỗ. Bấm vào số đơn lỗ thì mở bộ lọc "Bán lỗ".
   - **Số lấy từ đâu:** đúng số đang hiện ở "Giá vốn & lãi" của đơn: tiền hàng sau chiết khấu và điều chỉnh đã duyệt, trừ giá vốn, trừ chi phí phát sinh và cước HH86 chịu của đơn. Không tính khoản thu thêm. Đơn thiếu giá vốn ghi "N/A", không coi là lỗ, và có dòng đếm "n đơn thiếu giá vốn".
   - **Khác "Lãi theo tháng" ở đâu (ghi rõ trên màn):** khối mới cộng theo ngày giao của từng đơn. "Lãi theo tháng" còn tính hàng hoàn hỏng, cước gửi/hoàn và chi phí đơn hủy theo ngày ghi. Vì vậy hai số có thể khác nhau. Khối mới ghi dòng "Theo từng đơn giao trong kỳ, không thay cho Lãi theo tháng".
   - **Ai thấy:** chỉ chủ (như cảnh báo bán lỗ hiện nay). Kế toán và bán hàng không thấy gì mới. Nếu chủ muốn kế toán cũng thấy thì nói thêm, vì kế toán đã được xem giá vốn từ 14/12/2026 và số này không chứa Lương.
   - **Ảnh hưởng:** chỉ sửa app (`app/js/app.js`, `app/js/logic.js`, `app/messages/vi.js`). **Không đổi bảng, không đổi quyền, không thêm thư viện, máy chủ không đổi.** App dùng số giá vốn chủ vốn đã tải về. Có bài thử logic (ví dụ đơn #2592 giả: tiền hàng 0 sau chiết khấu 100%, giá vốn 295.000, ra lỗ 295.000; đơn thiếu giá vốn ra N/A) và bài thử trình duyệt ba vai (chủ thấy, kế toán và bán hàng không thấy). Commit điểm lưu trước khi đổi giao diện.
   - **Chưa làm** cho đến khi chủ trả lời "duyệt". Chủ có thể bỏ bớt mục 1, 2 hoặc 3.

### 18/12/2026, Codex soát `0785853..27d793e` (chủ DUYỆT đổi cách xử lý "chưa rõ": bỏ bản chụp trên trình duyệt; máy chủ cảnh báo nghi trùng)

- **Mục 1 (kiểu id theo bảng, lỗi 3):** kiểm kết quả ghi lấy kiểu khóa `id` theo đúng bảng trong migration: `settings`, `product_costs`, `group_prices`, `payment_allocations`, `order_line_costs`, `expense_categories`, `month_closes`, `backup_log`, `audit_log` khóa số (số nguyên dương); bảng khác khóa uuid (chuỗi); `category_id` là số. Máy chủ giả của bài thử trả id đúng kiểu như SQL. Mã cũ coi id số là thiếu nên khi mạng bình thường: đơn có giá vốn sửa tay kẹt nháp, lưu cài đặt / giá vốn sản phẩm / chốt tháng báo "chưa rõ". Bài thử: trình duyệt `truong_bat_buoc` K1–K3 (mã cũ 21/26), logic `kiem_trang_thai_ghi` (mã cũ 48/56).

- **Mục 2 (bỏ bản chụp trên trình duyệt, lỗi 1, 2, 4, 12; chủ DUYỆT 18/12/2026):** bỏ hẳn `hh86.pend.*` trong `localStorage` và mọi chỗ khôi phục bản chụp; khi mở app, app xóa các khóa kiểu cũ còn sót. Mã lần ghi chỉ giữ trong bộ nhớ của ô đang mở: bấm lại trong cùng ô gửi cùng mã + cùng nội dung; đóng ô hoặc tải lại thì mã mất. Khi "chưa rõ": khóa ô, tải lại từ máy chủ, hiện các khoản gần nhất (thời gian, số tiền, loại, trạng thái); chỉ còn "Gửi lại y nguyên" và "Đóng".
- **Mục 3 (máy chủ cảnh báo nghi trùng, lỗi 1, 2, 11, 12; chủ DUYỆT 18/12/2026):** migration `20261218700000_nghi_trung.sql` thêm MỘT hàm chỉ đọc `public.hh86_nghi_trung` (STABLE, chạy với quyền người gọi nên quyền đọc dòng như bảng gốc; anon không gọi được): trả tối đa 5 khoản cùng loại, cùng khách / đơn / tháng + loại chi phí, cùng số tiền, ghi trong **30 phút** gần nhất (khoản thu, cọc, trừ cọc, hoàn tiền, chi phí đơn, chi phí tháng, đơn mới cùng khách + cùng tiền hàng). Không đổi bảng, công thức tiền hay quyền. App gọi trước lần gửi đầu của mã mới; có dòng thì hỏi "Có thể trùng với khoản [số tiền] lúc [giờ]. Vẫn ghi?"; gửi lại cùng mã không hỏi.
- **Mục 4 (so nội dung đúng, lỗi 5, 6):** ngày thu / ngày chi chốt khi mở ô và luôn gửi kèm (kể cả khoản trả ngay khi tạo đơn). Migration `20261218800000_ma_lan_ghi_chuan_hoa_coc.sql` chỉ thay hàm kiểm mã: đơn đích của trừ cọc được chuẩn hóa như chốt tự điền (đơn của khoản cọc) trước khi so với dòng cũ.
- **Mục 5 (trạng thái và cấu trúc phản hồi, lỗi 7, 8):** đọc lại lần ghi cũ (gửi lại cùng mã) xử lý riêng ba trạng thái đã duyệt / chờ duyệt / **bị từ chối** cho khoản thu, cọc, trừ cọc, hoàn tiền, trả hàng, hủy việc giao; bị từ chối thì báo rõ "ĐÃ BỊ TỪ CHỐI. Không ghi thêm". Trạng thái phải thuộc tập hợp lệ của bảng (theo ràng buộc check trong migration); thao tác cần MỘT đối tượng (`.single()`, hàm ghi một lần) mà nhận mảng là "chưa rõ".
- **Mục 6 (phiếu, lỗi 9, 10; 19/12/2026):** migration `20261218900000_phieu_lam_tron.sql` chỉ thay hàm đọc `hh86_phieu`: đổi giá = phần đổi giá còn lại dựng từ lịch sử (không suy ra từ chênh lệch); chiết khấu còn lại = chiết khấu gốc của dòng × lượng còn (tối đa lượng đặt) / lượng đặt; phần lệch còn lại trả riêng ở khóa mới `rounding` và phiếu in dòng "Làm tròn" (chỉ khi có đổi giá hoặc chiết khấu; không thì dòng hàng in tiền sau điều chỉnh). Tiền theo giá + đổi giá + hàng hỏng khách chịu − chiết khấu + làm tròn = tiền hàng. Không đổi tiền hàng, công nợ, QR, bảng hay quyền. Bản chụp cước "Khách tự trả nhà xe" hiện câu tiếng Việt. Bộ ngẫu nhiên R10 kiểm thêm: có khóa làm tròn, phương trình có làm tròn, đơn không có lần đổi giá được duyệt thì đổi giá trên phiếu đúng 0.
- **Mục 7 (bài thử, mục III):** máy chủ giả trả id đúng kiểu theo bảng (mục 1), tự điền đơn đích trừ cọc và có "ngày máy chủ" điều khiển được (mục 4); bài thử dòng cũ của `ma_lan_ghi/kich_ban.sql` đếm số dòng nối được sau migration (bằng số dòng đã chụp, lớn hơn 0) thay cho `bool_and` (nối không ra dòng thì `bool_and` là null); R10 kiểm đơn không có đổi giá thì phiếu không có đổi giá (mục 6).


### 19/12/2026, Codex soát `27d793e..70a3fe3` (chủ DUYỆT chốt nghi trùng trong giao dịch ghi, khóa theo khách, cột `dup_ok`)

- **Mục 1 (máy chủ chặn nghi trùng trong giao dịch ghi, lỗi 1; chủ DUYỆT 19/12/2026):** migration `20261219100000_nghi_trung_trong_giao_dich.sql` thêm cột `dup_ok` (boolean, mặc định false, dòng cũ giữ false) cho `payments`, `order_expenses`, `monthly_expenses`, `deposit_uses`, `refunds`, và thay hàm chốt `private.req_id_first()`: khóa giao dịch theo khách (chi phí tháng: theo tháng + loại chi phí), kiểm mã lần ghi như cũ, mã mới thì tìm khoản cùng khách, cùng loại, cùng số tiền trong 30 phút; có mà `dup_ok` false thì từ chối `HH86_NGHI_TRUNG` kèm chi tiết khoản cũ. App bỏ bước gọi `hh86_nghi_trung` trước khi gửi cho năm bảng này; gặp `HH86_NGHI_TRUNG` thì hỏi, "Vẫn ghi" gửi lại cùng mã với `dup_ok` true, "Không ghi" không ghi gì. Giới hạn: dòng không có mã lần ghi không qua chốt này. Không đổi công thức tiền, không đổi quyền (cột mới nằm trong quyền thêm dòng sẵn có của bảng).
- **Mục 2 (tạo đơn mới, lỗi 2, 3):** bấm Lưu thì app chụp toàn bộ nội dung đơn (khách, dòng hàng, chiết khấu, khoản trả ngay, chi phí) và mọi bước sau chỉ dùng bản chụp; các khối nhập đơn bị khóa (`inert`) tới khi có kết quả. Từng chi phí của đơn mới đi qua chốt nghi trùng của máy chủ như mục 1 (kể cả hai dòng giống nhau trong cùng biểu mẫu): "Vẫn ghi" gửi lại cùng mã với `dup_ok`; "Không ghi" thì dừng ở bước đó, đơn chưa xác nhận, báo đúng phần đã ghi. Khoản trả ngay đã đi qua chốt này từ mục 1.
- **Mục 3 (giá vốn và "Không ghi", lỗi 4):** ô giá vốn có cả giá vốn và chi phí thì hỏi nghi trùng của chi phí (hàm chỉ đọc `hh86_nghi_trung`) TRƯỚC khi ghi giá vốn: "Không ghi" thì không ghi gì; "Vẫn ghi" thì chi phí gửi kèm `dup_ok`, máy chủ không hỏi lại. Nếu giá vốn đã ghi rồi mới bị từ chối ở bước chi phí (khoản kia ghi xen giữa), app báo "Đã ghi giá vốn, chưa ghi chi phí", khóa ô, tải lại từ máy chủ và mở lại ô theo số máy chủ; bấm Lưu lại không ghi thêm dòng giá vốn.
- **Mục 4 (ngày thu, lỗi 5):** ô Khách đã trả / Tiền cọc lấy ngày Việt Nam lúc MỞ ô (`L.todayLocal()`), không dùng `D.today` của lần tải trang; ô chọn ngày có max theo đúng ngày đó; lần gửi đầu và mọi lần gửi lại dùng ngày này (trong bản chụp). Khoản trả ngay của đơn mới lấy ngày lúc mở đơn. Máy chủ chưa có hàm trả "ngày máy chủ"; thêm hàm mới là đổi máy chủ cần chủ duyệt nên chưa làm (dùng đồng hồ máy; máy chủ vẫn chặn ngày trong tương lai). Migration `20261219200000_thu_thang_da_chot.sql` chỉ thay hàm `private.payments_before`: thêm khoản thu có ngày rơi vào tháng đã chốt thì từ chối `HH86_MONTH_CLOSED` (mọi vai trò; dùng `private.month_is_closed` sẵn có). Không đổi bảng, không đổi quyền.
- **Mục 5 (chi phí tháng và số kg, lỗi 7, 8):** rời màn chi phí tháng sang màn khác xử lý như bấm Đóng: bỏ lần thêm đang dở (kể cả chưa rõ), xóa nội dung ô thêm, lần mở sau cấp mã lần ghi mới. Số lượng nhập ở ô điều chỉnh / trả hàng / Sửa ghi sai / hàng hoàn về chuẩn hóa về 3 chữ số thập phân ngay khi đọc ô (làm tròn nửa lên theo chữ số thập phân, như cột `numeric(12, 3)`). Migration `20261219300000_tra_hang_so_luong_3_so.sql` chỉ thay thân hàm `hh86_ghi_tra_hang` (cùng tham số, giữ quyền gọi): làm tròn số lượng về 3 chữ số trước khi so với lần ghi trước và khi ghi, nên gửi lại y nguyên 1,2345 kg trả kết quả cũ thay vì "nội dung khác". Không đổi bảng, không đổi quyền.
- **Mục 6 (phiếu, lỗi 6):** migration `20261219400000_phieu_chiet_khau_theo_lich_su.sql` thêm hàm đọc riêng `private.phieu_disc_replay` (không ai gọi trực tiếp được) và thay hàm đọc `hh86_phieu`: chiết khấu còn hiệu lực của từng mức dựng lại theo lịch sử, cùng thứ tự và cách bớt như `sku_replay_x` / `adjust_amounts` (mức gốc: chiết khấu dòng; ghi thêm: tiền theo giá − tiền đã ghi, tức phần chiết khấu Sửa ghi sai đã trừ; bớt: cùng tỷ lệ và mốc chụp như tiền của mức). Dòng "Làm tròn" chỉ còn lệch làm tròn thật. Bộ ngẫu nhiên R10 kiểm riêng: làm tròn không quá 3 đ mỗi dòng phiếu; chiết khấu không vượt chiết khấu gốc + chiết khấu hàng ghi thêm; chưa bớt / thêm thì chiết khấu đúng bằng chiết khấu gốc. Không đổi bảng, quyền, công thức tiền.
- **Mục 7 (vai trò, tài liệu, bài thử; lỗi 9, 10, mục III):** khi tab được kích hoạt lại (focus, pageshow, hiện lại) app đọc lại vai trò và trạng thái tài khoản; tài khoản bị khóa thì đăng xuất ngay; vai trò đổi thì xóa mọi ô đang nhập và bản chụp trong bộ nhớ (kể cả Lương, chi phí tháng, phiếu, ô thu), đóng các bảng đang mở, tải lại theo quyền mới và báo "Quyền của tài khoản vừa thay đổi…". Quy tắc 11 ghi rõ ngày hoàn tiền là ngày máy chủ duyệt. Bài thử: máy chủ giả ở mọi bộ trình duyệt trả nghi trùng theo dữ liệu thật (`scripts/nghi_trung_gia.cjs`: bộ có máy chủ giả lưu dữ liệu tính trên dữ liệu đó; bộ còn lại tính trên các dòng trang đã gửi lên), bỏ mặc định `[]`. Ca D không nuốt lỗi, không chờ cố định; có ca Đóng rồi mở ô mới khi giao dịch đầu chưa xong (N5), hai tab cùng lúc (N1b), ngày gửi đầu đúng ngày mở ô (P2). Không đổi bảng, quyền, công thức tiền.

### 20/12/2026, Codex soát `70a3fe3..ae40cd8` (chủ DUYỆT thêm cột cho `orders` và `order_adjustments` để máy chủ chặn đơn trùng và chặn Sửa ghi sai trên dữ liệu cũ)

Điểm quay lại: `ae40cd8`. Mỗi mục có bài thử tái hiện đúng ca Codex nêu, thất bại trên mã cũ, commit riêng; không triển khai, không dùng khóa; migration chỉ chạy trên cụm PostgreSQL tạm; không đổi công thức tiền, không đổi quyền.

- **Mục 1 (chốt nghi trùng không lộ dữ liệu, lỗi 1):** migration `20261220100000_nghi_trung_kiem_quyen_truoc.sql` chỉ thay hàm `private.req_id_first`: kiểm đúng quy tắc thêm dòng của từng bảng ngay đầu chốt, trước mọi truy vấn về khoản cũ (chốt BEFORE chạy trước RLS). Không có quyền thì chỉ báo lỗi quyền 42501, không kèm thời điểm, số tiền, không báo mã lần ghi đã có. Bài thử SQL Q1–Q5 (`supabase/tests/nghi_trung/chay.sh`): kế toán gửi khoản Lương trùng khoản của chủ, gửi lại đúng mã của chủ, bán hàng ghi cho khách không thuộc mình, kế toán ghi chi phí đơn; mã cũ 27/32, mã mới 32/32. Không đổi bảng, quyền.
- **Mục 2 (đổi vai trò: đăng xuất và tải lại; lỗi 2, 3, 9):** bỏ cách dọn từng phần (`resetForRole`). Quay lại tab mà vai trò hoặc trạng thái tài khoản khác lúc vào app thì app bỏ mọi phản hồi đang chờ, xóa dữ liệu trong bộ nhớ và nội dung trên trang, đăng xuất trên máy này (xóa phiên trong trình duyệt), rồi tải lại trang về màn đăng nhập với lời báo "Quyền của tài khoản vừa thay đổi… Vui lòng đăng nhập lại." (tài khoản bị khóa: "chưa được cấp quyền"). Bài thử trình duyệt W1 (đổi vai trò rồi lần tải hỏng), W2 (sang bán hàng khi còn thông báo đã thu của khách A), W3 (đổi vai trò giữa lúc đối chiếu lần ghi chưa rõ, lần ghi cũ xong muộn), V1 sửa theo cách mới; mã cũ 9/21, mã mới 21/21. Không đổi bảng, quyền.
- **Mục 3 (máy chủ chặn đơn trùng và điều chỉnh trên dữ liệu cũ, lỗi 4; chủ DUYỆT thêm cột 20/12/2026):** migration `20261220200000_don_trung_va_du_lieu_da_doi.sql`.
  - **Đơn mới:** thêm cột `orders.req_id` (mã lần ghi, duy nhất khi có) và `orders.dup_ok` (mặc định false, đơn cũ giữ false). App tạo mã khi bấm Lưu, chỉ nằm trong bản chụp của lần lưu đó, gửi kèm đầu đơn. Gửi lại cùng mã: `HH86_REQ_ID_DONE` / `HH86_REQ_ID_CONFLICT`. **Tiền hàng của đơn chỉ biết khi đã có dòng hàng**, nên chốt nghi trùng của đơn chạy ngay sau lệnh thêm dòng hàng của đơn nháp có mã lần ghi, trong cùng giao dịch của lệnh đó: khóa theo khách (cùng khóa với các khoản tiền), tìm đơn khác cùng khách, chưa hủy, có dòng hàng, tạo trong 30 phút, cùng tiền hàng sau chiết khấu (kể cả đơn nháp tạo dở). Có mà đơn chưa `dup_ok` thì từ chối `HH86_NGHI_TRUNG` kèm thời điểm, tiền hàng, trạng thái của đơn cũ; lệnh thêm dòng bị hủy cả. App bỏ bước hỏi trước (`hh86_nghi_trung`) khi tạo đơn; gặp lỗi này thì hỏi "Có thể trùng…": "Vẫn ghi" đặt `dup_ok` rồi thêm lại đúng các dòng đó; "Không ghi" thì báo "Bạn đã chọn không ghi đơn này…" và đóng đơn đang nhập. **Còn lại sau "Không ghi": một đầu đơn nháp trống** (không dòng hàng, không tính tiền, app không liệt kê đơn nháp); không xóa theo quy tắc không xóa dữ liệu.
  - **Điều chỉnh đơn (giao thiếu, giao nhầm, đổi giá, Sửa ghi sai):** thêm cột `order_adjustments.req_id` (mọi bản ghi của một lần gửi cùng mã), `base_qty`, `base_goods` (số lượng và tiền hàng của dòng đơn lúc MỞ ô: số đặt / tiền của dòng + mọi thay đổi đã duyệt hoặc đang chờ duyệt của dòng). Máy chủ kiểm quyền thêm điều chỉnh trước, khóa mọi dòng của đơn (cùng thứ tự với các quy tắc khác), so số gốc với số hiện tại của dòng (không tính các bản ghi cùng lần gửi): khác thì từ chối `HH86_DU_LIEU_DA_DOI`; app báo "Đơn đã được người khác sửa sau lúc bạn mở ô này…", không ghi gì, tải lại và mở lại đúng loại điều chỉnh với số mới. Gửi lại cùng mã đã ghi: `HH86_REQ_ID_DONE`, app đọc lại các bản ghi đã có. Có mã mà thiếu số gốc: `HH86_BAD_INPUT`. Trả hàng vẫn đi qua `hh86_ghi_tra_hang` (mã và trần riêng). Bản ghi không có mã (đường cũ, công cụ khác) không qua chốt này.
  - Bài thử SQL `supabase/tests/don_trung/chay.sh` (song song): hai tab tạo cùng đơn → một đơn có dòng hàng, tab sau nghi trùng; ca 504; "Vẫn ghi"; gửi lại cùng mã; kế toán chỉ nhận lỗi quyền; hai người cùng Sửa ghi sai 1 kg thành 2 kg → 2 kg, người sau bị từ chối; một lần gửi nhiều bản ghi; số gốc cũ; thiếu số gốc; đường cũ; giao thiếu đúng số gốc. Mã cũ (gửi như app cũ): ra 2 đơn và 3 kg, 4/21; mã mới 21/21. Bài thử trình duyệt Y1 (hai tab cùng tạo đơn, "Không ghi") và X1 (Sửa ghi sai khi người khác vừa sửa, làm lại); app cũ hỏng, app mới đạt. Không đổi quyền, không đổi công thức tiền.
- **Mục 4 (ngày khoản trả ngay, lỗi 5):** đơn trống tạo sẵn lúc vào app không chốt ngày thu nữa. Ngày thu của khoản trả ngay chốt khi bắt đầu nhập đơn thật sự (thêm hàng) hoặc khi bật "trả ngay" lần đầu; chưa chốt thì chốt lúc bấm Lưu; luôn nằm trong bản chụp và gửi kèm (không còn dùng `D.today` của lần tải trang). Bài thử P3: vào app 23:50, 00:10 hôm sau mới vào tab Nhập đơn, thêm hàng, bật trả ngay → ngày thu là ngày mới (mã cũ gửi ngày cũ); bắt đầu 23:58, lưu 00:02 → giữ ngày bắt đầu. Không đổi bảng, quyền.
- **Mục 5 (số kg, giá vốn, "Không ghi"; lỗi 6, 7, 8):**
  - **Số kg (lỗi 6):** một hàm dùng chung `L.qty3` (logic.js) đổi mọi dạng số ô nhập nhận được ("0.5005", ".5005", "5.005e-1", "5005e-4") về đúng 3 chữ số thập phân, làm tròn nửa ra xa số 0 như cột `numeric(12, 3)` của máy chủ, tính trên chữ số (không qua phép nhân số thực: 0,5005 × 1000 = 500,4999… từng làm tròn sai thành 0,5). Dùng ở mọi màn nhập số lượng: nhập đơn, sửa đơn, giao thiếu/giao nhầm/trả hàng, Sửa ghi sai, hàng hoàn về. Bài thử: `scripts/kiem_qty3.mjs` (20.000 số ngẫu nhiên, dạng thường và dạng mũ, khớp cách làm tròn của máy chủ); trình duyệt Q1: nhập đơn ".5005" và "5.005e-1" gửi 0,501 kg (mã cũ gửi 0,5); Sửa ghi sai 10 kg → ".5005" gửi −9,499 (mã cũ −9,5); trả hàng ".5005", "5.005e-1" gửi 0,501.
  - **Giá vốn sau ghi một phần (lỗi 7):** ô giá vốn đã ghi giá vốn, chi phí chưa rõ; "Gửi lại y nguyên" bị máy chủ báo nghi trùng và người dùng chọn "Không ghi" (hoặc lần gửi lại thất bại chắc chắn): app không giữ ô cũ nữa (bấm Lưu trên ô cũ ghi thêm dòng giá vốn), mà đóng ô, tải lại, mở lại ô theo số máy chủ (giá vốn đã ghi, ô chi phí trống) và báo "Đã ghi giá vốn, chưa ghi chi phí. Bạn đã chọn không ghi khoản …". Bài thử G3 (mã cũ: ô cũ còn số cũ, bấm Lưu ghi giá vốn lần hai).
  - **"Không ghi" là hủy chủ động (lỗi 8):** lời báo "Bạn đã chọn không ghi khoản {số tiền} ({loại}, nghi trùng với khoản đã ghi gần đây). Khoản này không được ghi.", không kèm câu "chưa ghi được / thử lại / ghi lại". Ô đóng: khoản trả, tiền cọc, trừ cọc, hoàn tiền đóng ô và báo ở hồ sơ khách; chi phí tháng dọn ô thêm và báo ở màn chi phí tháng; ô giá vốn chưa ghi gì thì đóng và báo ở hồ sơ khách (hoặc màn duyệt lãi); khoản trả ngay khi tạo đơn báo "Đơn #… đã lưu. Bạn đã chọn không ghi khoản …". Bài thử K2 (khoản trả), K3 (chi phí tháng), K4 (chi phí đơn), G1 (cập nhật: "Không ghi" đóng ô). Mã cũ: ô còn mở, báo "Chưa ghi được khoản trả: Chưa ghi: bạn chọn không ghi vì nghi trùng."
  - Sửa thêm sau lần chạy đủ bộ thử (`ae3ead0` → commit sau): ở màn Nhập đơn, "Không ghi" ở bước chi phí phát sinh (đơn nháp đã có dòng hàng) từng bị xử lý như "Không ghi đơn trùng" (bỏ đơn đang nhập, mất lời báo ghi một phần). Nay cờ riêng cho đơn trùng (`hh86OrderNo`); "Không ghi" chi phí đi đường ghi một phần như cũ: báo phần đã ghi, bước dừng, khóa nút Lưu đơn. Bài thử K5 (khoa_luu_don) bắt được. Bài thử N1 (ma_lan_ghi) cập nhật: "Không ghi" đóng ô, báo rõ; mở lại ô để ghi lại.
  - Không đổi bảng, quyền, công thức tiền.
- **Mục 6 (bài thử và ghi chú; lỗi 10, 11, 12):**
  - **R10 (lỗi 10):** quy tắc R10 của bộ ngẫu nhiên (`supabase/tests/ngau_nhien/chuan_bi.sql`) giới hạn phần lệch làm tròn của phiếu là 3 đ × số lần điều chỉnh / trả hàng đã duyệt trong lịch sử của đơn (trước: 3 đ × số dòng in trên phiếu). Bài thử cố định `supabase/tests/ngau_nhien/kiem_r10.sh`: 1 kg × 100.001 đ + 8 lần Sửa ghi sai 0,5 kg × 100.001 đ → phiếu một dòng 5 kg, tiền hàng 500.009 đ, lệch làm tròn thật 4 đ: R10 cũ báo sai "quá lớn", R10 mới không báo; ca đối chứng (một lần điều chỉnh mà lệch 10 đ) vẫn bị bắt. Mã cũ 3/4, mới 4/4.
  - **Ca H (lỗi 12):** bài thử "máy chủ báo nội dung khác lần ghi trước" nay kiểm lần gửi thật sự đi ra (bắt đúng yêu cầu POST chi phí tháng: số tiền, loại, ghi chú, mã lần ghi dạng UUID; máy chủ giả nhận đúng một lần, cùng mã), chờ đúng lời báo lỗi của ô thêm; bỏ `.catch(() => {})` và chờ cố định trong ca này (bước nào không tới là ca hỏng).
  - **Ghi chú (lỗi 11 và ngày thu):** thêm vào "Việc để làm sau": thứ tự lấy khóa cố định nếu sau này một giao dịch ghi cho nhiều khách; ngày thu theo ngày máy chủ.


### 20/12/2026, Codex soát `ae40cd8..f9b676b` (chủ chọn điểm dừng: đợt này chỉ sửa R03 và bài thử R05–R07; R01, R02, R04 ghi vào điều kiện trước khi tạo tài khoản nhân viên)

Điểm quay lại: `f9b676b`. Mỗi mục có bài thử tái hiện đúng ca Codex, thất bại trên mã cũ, commit riêng. Không triển khai, không dùng khóa, không thêm migration, không đổi bảng, quyền, công thức tiền.

- **R03 (hàng theo miếng làm tròn hai lần):** ô số lượng ở Nhập đơn và Sửa đơn: hàng theo miếng làm tròn số nguyên MỘT lần trên đúng số người dùng nhập (`L.qtyWhole`, nửa lên, tính trên chữ số): 1.4999 → 1, 1.4995 → 1, 1.5 → 2, 2.4999 → 2. Hàng theo kg giữ `L.qty3` (.5005 → 0,501). Trước: làm tròn 3 chữ số trước (1.4999 → 1,5) rồi mới làm tròn miếng (→ 2), tiền hàng gấp đôi. `L.qty3` và `L.qtyWhole` dùng chung một hàm làm tròn chính xác. Bài thử trình duyệt R03 (ma_lan_ghi `caseQtyPieces`: 4 số × Nhập đơn + Sửa đơn): mã cũ 6/12, mới 12/12; logic `kiem_qty3.mjs` 55/55.
- **R05 (máy chủ giả so thiếu trường khi gửi lại cùng mã điều chỉnh):** máy chủ giả (`scripts/may_chu_gia.cjs`) so đủ như chốt `a0_base_check` thật: dòng, loại, số lượng luôn so; mã hàng, đơn giá, tiền hàng so khi lần gửi lại có gửi; lý do so sau khi bỏ khoảng trắng. So trên giá trị gửi lên (trước khi máy chủ điền).
- **R06 (máy chủ giả tính tiền điều chỉnh khác máy chủ thật):** tiền hàng của giao thiếu, trả hàng, giao nhầm, Sửa ghi sai tính bằng `L.adjustGoods` (bớt theo phần đã bán, chiết khấu phân bổ, làm tròn kiểu PostgreSQL), bỏ số gửi lên; đổi giá giữ số gửi lên; mã hàng, đơn giá thiếu thì lấy của dòng.
- **R07 (đường 504 ghi muộn đi tắt các chốt):** đường ghi muộn dùng chung hàm ghi `applyPost` với đường thường (mã lần ghi, nghi trùng, đơn trùng, số gốc, tính tiền dòng và điều chỉnh); bị chốt từ chối thì không ghi gì. Lần ghi vào đơn, dòng đơn, điều chỉnh chờ giao dịch ghi muộn còn chạy xong rồi mới kiểm (như khóa của máy chủ thật).
- Bài thử mới `scripts/kiem_may_chu_gia_pg.sh` (cụm PostgreSQL tạm, biệt lập, dữ liệu giả): R06 đối chiếu tiền hàng máy chủ giả với máy chủ thật trên 10 ca (chiết khấu 25 % → 150.000, 100 % → 0, nửa đồng âm có/không chiết khấu, nhiều lần trên một dòng, thêm sau khi giảm giá, thêm rồi bớt quá phần thêm, giao nhầm có chiết khấu, hai dòng chiết khấu phân bổ); R05 gửi lại cùng mã với từng trường đổi (12 biến thể, so với máy chủ thật); R07 5 ca ghi muộn (số gốc cũ, trùng mã khác nội dung, tính tiền, đơn trùng, lần ghi sau chờ ghi muộn). Máy chủ giả cũ 28/47, mới 47/47.
- R01, R02, R04: không sửa đợt này, ghi vào "Bắt buộc trước khi tạo tài khoản nhân viên — nhóm bảo mật B" (cùng ca tái hiện Codex nêu).
### 19/12/2026, Triển khai: bước 1 (bản chạy thử lên `7938869`) và bước 2 (dựng cơ sở dữ liệu "HH86 chính thức")

Phiên triển khai riêng, không sửa mã trong lúc triển khai. Kế hoạch 3 bước, chủ duyệt từng bước: (1) đưa `7938869` lên bản chạy thử; (2) chủ tự tạo project "HH86 chính thức" và tự đặt cài đặt, AI chạy migration, không nạp dữ liệu giả; (3) chủ chọn ngày chốt, tự nhập công nợ đầu kỳ (**chưa duyệt**).

- **Bước 1, bản chạy thử (chủ DUYỆT, chủ đã tự thử trên điện thoại: ổn).**
  - Trước khi áp: bộ logic 14/14 bộ đạt; quét khóa toàn repo: không có khóa.
  - Áp 15 migration còn thiếu, mỗi migration một giao dịch: `20261217100000_phieu_may_chu` … `20261220200000_don_trung_va_du_lieu_da_doi`. Bản chạy thử có đủ **65/65 migration**. Không nạp thêm dữ liệu giả.
  - Chạy thử trước khi áp (15 migration + 24 bộ thử trong một giao dịch rồi hủy): 22/24 bộ đạt hết; 3 mục trượt **có từ trước** (chạy lại không có migration mới vẫn trượt đúng 3 mục), do bài thử giả định dữ liệu: chiết khấu 21 (bản thử có 1 đơn chiết khấu), hoàn tiền 67–68 (công thức bài thử thiếu cước gửi/hoàn, tuần này có 2 dòng cước). Chủ chấp nhận; bài thử đã sửa ở `422c4c0`.
  - Sao lưu thủ công trước và sau khi áp: **31/31 bảng**, số dòng giữ nguyên, không dòng cũ nào đổi giá trị; chỉ thêm cột mới để trống (`req_id`, `dup_ok`, `base_goods`, `base_qty`) ở 5 bảng.
  - App lên Cloudflare (Worker `hh86-app`) từ `7938869`: **Version `3103c225`**, mã phiên bản `e11e5431c8639df6`, **13/13 tệp khớp** bản dựng; mở trang đăng nhập không lỗi. Bản trước để quay lại: Version `7b49b95f` (mã app `807af88`).
- **Bước 2, project "HH86 chính thức" `gxzivzfmajnqfpwasiuf` (chủ DUYỆT chạy migration).**
  - Chủ tự đặt và tự kiểm: Max rows = 50.000; Data API chỉ mở schema `public`; "Automatically expose new tables" tắt; tắt "Allow new users to sign up". Token quản lý của phiên triển khai không có quyền đọc các cài đặt này nên AI không tự kiểm được.
  - Chạy **65/65 migration**, mỗi migration một giao dịch, không lỗi. Không chạy `seed/` hay `ban-chay-thu/`.
  - So với bản dựng từ repo (cụm PostgreSQL tạm, 65 migration): bảng, cột, hàm, trigger, RLS, policy, ràng buộc, chỉ mục, quyền anon/authenticated (bảng, cột, hàm, schema) **khớp**, trừ: hàm `hh86_hang_hoan_tu` (ghi giờ chạy migration, khác là đúng thiết kế) và **quyền `MAINTAIN`** (dưới đây). Tắt "Automatically expose new tables" không làm thiếu quyền nào app cần.
  - 24/24 bộ thử trong giao dịch rồi hủy: **1.462/1.462 mục đạt**; không để lại gì.
  - Số dòng sau khi dựng: `roles` 4, `settings` 1, `expense_categories` 8 (8 loại có sẵn), `audit_log` 8 (nhật ký của 8 loại đó), 27 bảng còn lại 0; tài khoản đăng nhập 0. **Chưa tạo tài khoản chủ, chưa đụng Cloudflare cho bản chính thức.**
  - **Quyền `MAINTAIN`:** PostgreSQL 17 có thêm quyền này (VACUUM, ANALYZE, REINDEX, CLUSTER, LOCK TABLE; không đọc/ghi được dữ liệu, không gọi được qua Data API). Quyền mặc định của Supabase cấp nó cho anon/authenticated trên 13 bảng thêm sau Bước 0. Chủ yêu cầu thu hồi: migration `20261221100000_thu_hoi_maintain.sql` (`38004d3`), bài thử `supabase/tests/quyen_maintain_kiem_thu.sql`. Đã chạy trên PostgreSQL 16 tạm (4/4, mục 1–3 bỏ qua vì bản 16 không có quyền này). **Chưa chạy trên PostgreSQL 17 và chưa áp lên bản nào**: lần triển khai sau chạy bài thử này trong giao dịch rồi hủy trước khi áp (cả bản thử lẫn bản chính).
- **Sau bước 2 (19/12/2026, chủ giao, không triển khai):** `38004d3` thu hồi MAINTAIN; `c0fa7d2` Worker bản chính thức `hh86-chinh-thuc` (`--env=chinh`, trỏ `gxzivzfmajnqfpwasiuf`), Worker bản thử giữ nguyên, app hiện dải vàng "BẢN CHẠY THỬ" / xanh "BẢN CHÍNH THỨC" / đỏ "không xác định được bản" (cách đưa lên từng nơi: `cloudflare/README.md`; bài thử `thu_trinh_duyet_ban_nao.cjs` 54/54); `422c4c0` sửa bài thử chiết khấu 21, hoàn tiền 67–68.
- **Quyết định 19/12/2026 (Codex soát `7938869..8a80bd7` B01): hai Worker giữ hai địa chỉ riêng mãi mãi.** `hh86-app` (bản thử) không bao giờ trỏ sang project chính thức; địa chỉ bản thử không bao giờ dùng cho dữ liệu thật. Ghi ở "Danh sách khi dựng bản chính thức" và `cloudflare/README.md`.
- **Còn lại trước bước 3** (mỗi việc chủ duyệt riêng): áp `20261221100000` lên cả hai bản; tạo tài khoản chủ trên bản chính; đưa app lên Worker `hh86-chinh-thuc` lần đầu rồi chủ tự dán khóa công khai của project chính thức; cài sao lưu tự động cho bản chính (lịch tự động); đưa bản có dải "bản nào" lên bản thử. Phiên triển khai sau cần token Supabase có quyền với project cần làm (token hiện tại chỉ có quyền với project chính thức).

### 20/12/2026, Triển khai trên bản chính thức (chủ DUYỆT, từ `77e0cb9`)

- **Thu hồi MAINTAIN** (`20261221100000_thu_hoi_maintain.sql`) trên project "HH86 chính thức" `gxzivzfmajnqfpwasiuf`:
  - Chạy thử migration + `quyen_maintain_kiem_thu.sql` trong một giao dịch rồi hủy: **4/4 đạt** trên PostgreSQL 17. Đối chứng không có migration: trượt 3/4 (bài kiểm bắt được thật).
  - Áp migration thật (một giao dịch): bản chính có **66 migration**. Chạy lại bài kiểm trong giao dịch rồi hủy: **4/4 đạt**.
  - So toàn bộ danh mục (bảng, cột, hàm, trigger, policy, ràng buộc, chỉ mục, quyền anon/authenticated) với lần chụp 19/12/2026: khác duy nhất là mất quyền MAINTAIN (còn 0). Bản chạy thử **chưa áp** migration này.
- **Worker bản chính thức** `hh86-chinh-thuc` lần đầu: https://hh86-chinh-thuc.vutienhungbillionaire.workers.dev, **Version `48fa02eb`**, mã phiên bản `1abeeaaf3c0bc431`, **13/13 tệp khớp** bản dựng. `config.js` báo `env: chinh`, chưa có khóa: app hiện "App chưa được cài khóa kết nối", chưa hiện dải bản nào (đúng thiết kế). Worker bản thử `hh86-app` không đổi (vẫn Version `3103c225`).
- Môi trường đám mây của phiên triển khai được thêm địa chỉ `hh86-chinh-thuc.vutienhungbillionaire.workers.dev` (chủ duyệt trên màn xác nhận) để kiểm tệp.
- **Việc tiếp theo của chủ:** dán khóa Publishable của project chính vào Cloudflare → `hh86-chinh-thuc` → Settings → Variables and Secrets (`SUPABASE_PUBLISHABLE_KEY`, loại Secret), rồi mở lại app: phải thấy dải xanh "BẢN CHÍNH THỨC · dữ liệu thật" và màn đăng nhập. Chưa tạo tài khoản, chưa nạp dữ liệu, chưa đụng Apps Script.
- **20/12/2026, tài khoản chủ trên bản chính (chủ DUYỆT):** chủ tự tạo và xác nhận tài khoản trong Authentication; AI chỉ thêm hồ sơ `profiles` (tên hiển thị "Chủ", vai trò `owner`, đang hoạt động) cho đúng tài khoản đó, theo cách app quy định (như `supabase/thu/tai_khoan_thu.sql`, không có tài khoản thử). Lệnh tự dừng nếu số tài khoản khác 1 hoặc đã có hồ sơ. Sau khi gán: **1 tài khoản, 1 hồ sơ**; khách 0, đơn 0. Kiểm bằng cách giả lập đăng nhập đúng tài khoản đó trong giao dịch rồi hủy: vai trò `owner`; đọc được Cài đặt (1 dòng), 8 loại chi phí gồm 4 loại nhóm Lương, số liệu tháng có ô Lương (`salary_total`) và lãi ròng (`net`), lần chốt tháng, nhật ký, giá vốn. Không đổi mật khẩu, không tạo tài khoản khác, không nạp dữ liệu, không đụng Apps Script.
- **21/12/2026:** chủ đăng nhập app bản chính (`hh86-chinh-thuc`) bằng tài khoản chủ: ổn.
- **21/12/2026, sao lưu tự động cho bản chính (chủ DUYỆT đặt lịch):** chủ tạo dự án Apps Script **riêng** "HH86 sao lưu – chính thức" (tách khỏi dự án sao lưu bản thử), dán `Code.gs` + `appsscript.json` từ repo, tạo khóa bí mật riêng trên project chính và tự dán vào Thuộc tính tập lệnh (AI không cầm khóa). Chạy thử một lần: `HH86-sao-luu-2026-12-21-1007.json · 31 bảng · 23 dòng · nhật ký dòng 1`; AI kiểm chỉ đọc: `backup_log` trên bản chính có đúng 1 dòng, đúng tên file đó. Sau đó chủ chạy `caiLichHangNgay` để sao lưu mỗi ngày lúc 2–3 giờ sáng. Chi phí 0đ. Còn phải: sáng hôm sau kiểm lần chạy theo lịch; thử khôi phục bản chính theo mục 6 sau khi nhập dữ liệu thật.

### 21/12/2026, Nợ đầu kỳ, bản gọn (chủ DUYỆT; điểm quay lại `5f69f6f`; chỉ mã, bài thử, tài liệu; không triển khai, không ghi lên bản chính hay bản thử)

- **Quyết định (21/12/2026):** chủ chọn bản gọn, không làm phương án đầy đủ. **Không** loại khoản "cần kiểm tra" khỏi tổng, **không** tự trừ tiền khi xác nhận, **không** đổi cách trừ tiền thu, **không** đổi cách tính tổng. Khoản nợ đầu kỳ tính và bị trừ tiền thu như khoản nợ thường (tiền chỉ định đơn trừ đơn đó trước, rồi nợ cũ nhất). **Khoản chưa có bằng chứng thì chủ không nhập, giữ ở Sheet.** Mục 5 cách (b) bước 3 và phần Kiểm tra của Bước 1 đã sửa theo quyết định này.
- **Đổi bảng và quyền (chủ đã duyệt):**
  - `20261222100000_no_dau_ky_cot.sql`: bảng khoản nợ thêm `evidence_source` (sao kê / Zalo / phiếu giao), `evidence_note`, `req_id` (duy nhất, không đổi được), `void_reason`. Nợ đầu kỳ thiếu nguồn hoặc ghi chú thì máy chủ từ chối. Dòng cũ giữ nguyên.
  - `20261222200000_no_dau_ky_ghi.sql`: hàm `hh86_ghi_no_dau_ky` chỉ chủ gọi; gửi lại cùng mã trả về khoản đã có. **Bỏ luật cho chủ thêm thẳng dòng nợ đầu kỳ** (`receivables_insert`); quyền cấp bảng giữ nguyên.
  - `20261222300000_no_dau_ky_bo_sua.sql`: hàm `hh86_bo_no_dau_ky` (chỉ chủ, bắt buộc lý do, không xóa, có nhật ký, đã có tiền trừ vào thì không cho bỏ); chủ sửa được nguồn và ghi chú bằng chứng. Số tiền vẫn không sửa được.
  - Không thêm bảng: sao lưu vẫn 31 bảng.
- **Màn "Nợ đầu kỳ"** (nút trong Báo cáo, chỉ chủ): thêm khoản, danh sách các khoản với số còn nợ do máy chủ tính, sửa hạn trả / nguồn / ghi chú, bỏ khoản ghi nhầm. Chữ nằm trong `app/messages/vi.js`.
- **Commit:** `b85069d` (việc 1), `0710617` (việc 2), `74a6feb` (việc 3), `285c7c1` (việc 4), commit tài liệu này.
- **Kết quả bài thử** (cụm PostgreSQL 16 tạm trong máy làm việc; trình duyệt dùng máy chủ giả):
  - `supabase/tests/no_dau_ky_kiem_thu.sql`: mã mới **78/78**. Mã cũ `5f69f6f` 20/78; sau việc 1 31/78; sau việc 2 64/78. Có kịch bản khách có nợ đầu kỳ rồi ghi đơn, ghi thu chỉ định đơn và không chỉ định, phiếu gửi khách, đối chiếu số dư, trả dư, hoàn tiền, ghi thêm nợ đầu kỳ (tiền trả trước tự trừ vào), phiếu sau cùng.
  - `scripts/thu_trinh_duyet_no_dau_ky.cjs`: mã mới **44/44**; mã cũ trượt ngay mục đầu (không có nút).
  - Bộ thử cũ chạy lại đều đạt: 25 bộ SQL chính (gồm `phan3` đã sửa cách ghi 2 khoản nợ đầu kỳ: thêm nguồn, ghi bằng quyền hệ thống vì không còn thêm thẳng được), 8 bộ SQL riêng (đồng thời 39, khớp lãi tháng 16, ngẫu nhiên 400 chuỗi 0 vi phạm, mã lần ghi 86, nghi trùng 32, đơn trùng 21, phiếu 186, trùng giờ 45), máy chủ giả đối chiếu máy chủ thật 47/47, 26 bộ trình duyệt, 15 bộ kiểm logic và kiểm khóa. Bộ tích hợp PostgREST bỏ qua vì máy không có PostgREST (như trước).
- **Chưa làm (chờ duyệt riêng):** áp 3 migration lên bản thử rồi bản chính; đưa app lên. PostgreSQL 17 (Supabase) chưa chạy thử với 3 migration này.

### 21/12/2026, Codex soát `5f69f6f..0905f78` (Nợ đầu kỳ: lỗi ở app; chỉ sửa app, bài thử, tài liệu; **không đổi bảng, quyền, hàm máy chủ**; không triển khai)

- **Mục 1 (`1462c6c`):** bỏ khoản xong **hoặc chưa rõ** (mất phản hồi) đều tải lại toàn bộ công nợ, không chỉ danh sách nợ đầu kỳ.
- **Mục 2 và 5 (`597730f`):** đang lưu mà rời màn thì lần ghi vẫn giữ (mã lần ghi, nội dung); quay lại thì ô khóa với đúng nội dung đó, gửi lại đúng mã đó (không tạo khoản thứ hai). Trạng thái bận luôn được giải phóng (kể cả khi lỗi); kết quả về chỉ đổi ô khi ô còn là của lần ghi đó; lưu xong lúc đang ở màn khác thì quay lại vẫn thấy lời báo.
- **Mục 3 (`0134fab`):** máy chủ báo `HH86_REQUEST_CONFLICT` (mã đã có, nội dung khác: khoản đã được ghi rồi bị sửa): app **không cấp mã mới**, đọc khoản đã ghi theo mã đó, tô nó trong danh sách, báo "đã được ghi ở lần bấm trước và đã sửa sau đó"; bấm lưu lại vẫn cùng mã nên không tạo khoản thứ hai. Muốn nhập khoản khác thì rời màn rồi vào lại.
- **Mục 4 (`019e143`):** mở màn thì đọc số dư (đã trả, còn nợ) **cùng lúc** với danh sách; số đã trả, còn nợ và nút "Bỏ khoản" chỉ hiện theo số vừa đọc. Chưa có số dư của khoản thì không hiện nút bỏ.
- **Mục 6 (`d087565`):** lượt tải danh sách có đánh số như tải lại toàn bộ; lượt cũ về muộn bị bỏ.
- **Mục 8 (`3fa8abb`):** khoản cũ chưa có bằng chứng: sửa riêng hạn trả hoặc ghi chú không bắt nhập nguồn; chỉ khi sửa phần bằng chứng mới bắt đủ nguồn và ghi chú (gửi cùng nhau). App chỉ gửi ô đã đổi, không gửi chuỗi rỗng thay cho trống. Không đổi gì thì báo "Không có gì thay đổi".
- **Mục 7:** không sửa (chủ bảo), đã ghi ở "Việc để làm sau".
- **Máy chủ giả** của `scripts/thu_trinh_duyet_no_dau_ky.cjs` nay so nội dung khi trùng mã lần ghi như hàm SQL thật (khác nội dung thì `HH86_REQUEST_CONFLICT`); thêm mất phản hồi khi bỏ khoản, trả chậm hàm ghi, trả chậm một lượt tải danh sách (dữ liệu chụp lúc hỏi), đọc khoản theo mã lần ghi.
- **Kết quả bài thử:** `thu_trinh_duyet_no_dau_ky.cjs` mã mới **77/77** (trước đợt này 44/44; thêm 7 ca riêng). Mỗi ca mới chạy trên `app.js` của `0905f78` đều trượt: mất phản hồi khi bỏ khoản 1 trượt; rời màn khi đang lưu 3 trượt rồi dừng (không còn nút gửi lại); rời màn đến khi lưu xong 1 trượt; trùng mã khác nội dung 4 trượt (lần lưu sau dùng mã mới, tạo khoản thứ hai); số dư mới khi mở màn 2 trượt; lượt tải cũ về muộn 1 trượt (cũng trượt trên `019e143`, trước khi sửa mục 6); sửa hạn khoản cũ 2 trượt rồi dừng (báo thiếu nguồn, không gửi). Chạy lại: 26 bộ thử trình duyệt đều đạt (gồm ghi một lần 144, mã lần ghi 175, danh sách đơn 115), 15 bộ kiểm logic đều đạt, kiểm khóa toàn repo (210 file) không thấy khóa bí mật. Phần máy chủ (SQL) không đổi nên không chạy lại.
- **Chưa làm (chờ duyệt riêng):** như mục trên (áp 3 migration lên bản thử rồi bản chính, đưa app lên).

### 21/12/2026, Bộ ngẫu nhiên 1.000 chuỗi có nợ đầu kỳ (trên `13d6053`; chỉ bài thử, tài liệu; **không đổi bảng, quyền, hàm máy chủ, app**; không triển khai)

- **Mở rộng `supabase/tests/ngau_nhien` (`65dd5b7`):** khoảng một nửa số khách có 1–2 khoản nợ đầu kỳ ngay đầu chuỗi, ghi qua `hh86_ghi_no_dau_ky` (ngày phát sinh 3–62 ngày trước hôm nay, tức trước mọi đơn). Xen thêm: ghi thêm nợ đầu kỳ giữa chuỗi; gửi lại cùng mã lần ghi (y nguyên, như mất phản hồi; hoặc khác số tiền); bỏ khoản qua `hh86_bo_no_dau_ky` (cả khoản đã có tiền trừ vào: có kịch bản thu tiền rồi thử bỏ ngay); gửi lại lệnh bỏ cùng lý do và khác lý do.
- **Quy tắc mới:**
  - R16: khoản đã bỏ tính 0 (phải thu, còn nợ) và không còn dòng tiền phân bổ nào (đọc thẳng bảng phân bổ); khoản nợ đầu kỳ còn hiệu lực phải thu đúng số đã ghi, không thu thêm; mỗi mã lần ghi đúng một khoản.
  - R17: còn nợ = tổng phải thu các khoản còn hiệu lực − tiền đã phân bổ, từng khoản và cả khách. R1 có sẵn: không khoản nào âm.
  - R18: kết quả từng thao tác nợ đầu kỳ đúng theo trạng thái ngay trước: ghi mới thêm đúng 1 khoản; gửi lại y nguyên trả "đã có", không thêm khoản; khác nội dung thì `HH86_REQUEST_CONFLICT`; bỏ khoản đã có tiền trừ vào thì `HH86_OPENING_HAS_PAYMENT` và khoản vẫn còn; chưa có tiền thì bỏ được; bỏ lại cùng lý do trả "đã bỏ", khác lý do thì bị từ chối.
  - R19: mỗi khoản thu (ghi thẳng hoặc duyệt) trừ khoản nợ của đơn được chỉ định trước, rồi nợ cũ nhất theo ngày phát sinh, giờ ghi (kể cả nợ đầu kỳ); không trừ quá số tiền, quá số nợ.
- **Chứng minh bộ thử bắt được lỗi** (cài tạm lỗi giả vào CSDL tạm qua biến `HH86_NN_LOI`, 20 chuỗi mỗi lỗi, rồi bỏ; migration trong repo không đổi):
  - Cho bỏ khoản đã có tiền trừ vào: 3 kiểu vỡ (R18, R1, R16), 9/20 chuỗi, chuỗi tối thiểu 3 bước.
  - Trừ nợ mới nhất trước: R19, 5/20 chuỗi, tối thiểu 3 bước.
  - Gửi lại cùng mã tạo khoản thứ hai: R18, 5/20 chuỗi, tối thiểu 2 bước.
- **Chạy thật** (PostgreSQL 16 tạm trong máy làm việc, 4 tiến trình × 250 chuỗi, hạt giống 20261221, 13 phút 40 giây): **1.000 chuỗi, 14.035 bước, 0 vi phạm, 0 lỗi lạ**. Trong đó: ghi nợ đầu kỳ 1.065 lần; gửi lại cùng mã 631 lần (165 khác nội dung, đều bị từ chối đúng); bỏ khoản 792 lần (448 bị từ chối vì đã có tiền trừ vào, 27 bỏ lại khác lý do bị từ chối, còn lại bỏ được hoặc trả "đã bỏ"); thu tiền 1.461 lần, duyệt 409 lần đều qua R19. Không tìm ra ca lỗi nào.
- **Chưa chạy:** PostgreSQL 17 (Supabase). Chưa làm (chờ duyệt riêng): áp 3 migration nợ đầu kỳ lên bản thử rồi bản chính; đưa app lên.

### 21/12/2026, Codex soát `0905f78..13d6053` (Nợ đầu kỳ: còn lỗi ở app; chỉ sửa app, bài thử, tài liệu; **không đổi bảng, quyền, hàm máy chủ**; không triển khai)

- **Mục 1 (`7d0d45c`):** lần đầu mất phản hồi (502, máy chủ có thể đã ghi), lần gửi lại bị máy chủ hủy (57014, HTTP 500): trước đây app coi là thất bại chắc chắn và cấp mã mới, nên bấm lưu lần nữa tạo khoản thứ hai. Nay một mã đã có lần gửi chưa rõ thì giữ nguyên mã đó (ô vẫn khóa, chỉ còn "Gửi lại y nguyên" / "Đóng") cho tới khi biết chắc kết quả của mã đó. Chỉ lỗi nghiệp vụ `HH86_…` (máy chủ kiểm sau khi đã kiểm mã lần ghi) mới cho biết chắc mã đó chưa ghi. Sửa ở hàm gửi dùng chung (`pendSend`), nên áp cho mọi ô ghi có mã lần ghi (khoản thu, cọc, trừ cọc, hoàn tiền, chi phí, nợ đầu kỳ).
- **Mục 2 (`2e48de3`):** lệnh bỏ khoản trả 504 khi giao dịch còn chạy (máy chủ bỏ xong sau đó): nay khoản vừa bỏ (xong hoặc chưa rõ) được theo dõi; lượt tải danh sách nợ đầu kỳ tải lại số dư dùng chung SAU danh sách khi còn theo dõi hoặc thấy khác; mở màn Hôm nay / Khách / Báo cáo / Đối chiếu thì đọc lại các khoản đó, khác thì tải lại toàn bộ công nợ (Cần thu hôm nay, tổng nợ, nút "Khách đã trả").
- **Mục 3 (`9dee59e`):** sau `HH86_REQUEST_CONFLICT` ô thêm và nút Lưu khóa (không đổi được khách, số tiền rồi gửi cùng mã); lời báo đọc khách và số tiền của khoản theo mã lần ghi **trên máy chủ**. Nút "Nhập khoản khác" mở ô trống với mã mới (mã cũ đã biết chắc là đã ghi).
- **Mục 4 (`ed95154`):** sửa hạn trả / nguồn / ghi chú: "ô đã đổi" so với bản chụp lúc mở ô sửa, không so với danh sách hiện tại (danh sách tải lại có ghi chú tab khác vừa sửa thì trước đây gửi `note: null` đè lên). Danh sách đang tải lại thì nút sửa khóa.
- **Mục 5 (`a24328f`):** ô xác nhận bỏ khoản đang mở mà lượt tải mới cho thấy đã có tiền trừ vào: đóng ô, báo lý do. Khoản đã bỏ (lệnh bỏ trước chưa rõ nay đã có hiệu lực): đóng ô, báo "đã có hiệu lực, không cần bấm lại". Ô chỉ hiện khi đã có số dư của khoản và chưa có tiền trừ vào.
- **Máy chủ giả** của `scripts/thu_trinh_duyet_no_dau_ky.cjs`: lệnh bỏ có thể xong SAU khi mất phản hồi (504); lệnh bỏ kiểm như hàm SQL thật (không có khoản, đã có tiền trừ vào, đã bỏ cùng lý do trả "đã bỏ", khác lý do `HH86_REQUEST_CONFLICT`); lần gửi lại bị hủy giữa chừng (57014); hai tab dùng chung một máy chủ giả. Biến `HH86_APP` để chạy bài thử mới trên mã cũ.
- **Kết quả bài thử:** `thu_trinh_duyet_no_dau_ky.cjs` mã mới **114/114** (trước đợt này 77). Chạy bài thử mới trên `app/` của `13d6053`, ca nào cũng trượt: hai lần lỗi liên tiếp 5/6 trượt (tạo 2 khoản); bỏ xong sau mất phản hồi 2 trượt (Hôm nay vẫn 300.000, còn nút "Khách đã trả"); mở lại danh sách sau đó 1 trượt (không tải lại số dư dùng chung); đổi khách, số tiền sau CONFLICT 2 trượt (gửi 999.000 của khách khác, báo sai khách); trùng mã khác nội dung 3 trượt; sửa trên 2 tab 3 trượt rồi dừng (gửi `note: null`, xóa ghi chú tab kia); ô bỏ khoản khi đã có tiền trả 3 trượt. Ca cũ "mất phản hồi khi bỏ khoản" nay chấp nhận cả lời báo "đã có hiệu lực" (khi lượt tải đã thấy khoản bị bỏ).
- **Bộ thử cũ chạy lại đều đạt:** 27 bộ trình duyệt (gồm ghi một lần 144, mã lần ghi 175, ghi khoản thu khi mất phản hồi 47, lưu lại không trùng 16, sau ghi một phần 22), 15 bộ kiểm logic, kiểm khóa toàn repo (210 file) không thấy khóa bí mật. Phần máy chủ (SQL) không đổi nên không chạy lại.
- **Chưa làm (chờ duyệt riêng):** áp 3 migration nợ đầu kỳ lên bản thử rồi bản chính; đưa app lên.

### 21/12/2026, Codex soát `e033447..079417e` (máy chủ không sai, còn lỗi ở app; chỉ sửa app, bài thử, tài liệu; **không đổi bảng, quyền, hàm máy chủ**; không triển khai)

- **Mục 1 (`f9fedfc`):** trạng thái chờ của ô ghi tiền giữ theo khách + loại thao tác, nên phản hồi muộn (57014) của lần ghi trước (ô đã đóng, mở ô mới) xóa trạng thái chờ, mở khóa và cấp mã mới cho ô của lần ghi sau đang chờ (502 nhưng máy chủ đã ghi) → bấm lại ra 2 khoản. Nay chỉ xóa trạng thái chờ / mở khóa / cấp mã mới khi phản hồi thuộc đúng mã lần ghi mà ô đang giữ; phản hồi của lần ghi cũ chỉ tải lại số. Áp cho khoản thu, cọc, trừ cọc, hoàn tiền. Bộ thử mới `scripts/thu_trinh_duyet_phan_hoi_muon.cjs`.
- **Mục 2 (`9693d9a`):** từ lúc gửi lệnh bỏ khoản nợ đầu kỳ, ô "Khách đã trả" và "Trừ cọc" của khách đó khóa (kể cả khi chủ chuyển màn trước khi lệnh bỏ xong; cố gửi cũng không gửi). App tự đọc lại số dư mỗi 3 giây; thấy khoản đã bỏ (hoặc lệnh bỏ thất bại chắc chắn, hoặc quá 1 phút vẫn chưa bỏ) thì tải lại công nợ, cập nhật hồ sơ khách, bảng chi tiết (Cần thu hôm nay / Tổng nợ) và ô ghi tiền đang mở, rồi mở khóa. Đọc số dư lỗi: không im lặng nữa, giữ khóa, báo trên thanh lỗi kèm nút "Kiểm lại", ô nói rõ chưa kiểm được.
- **Mục 3 (`2cd7cc5`):** máy chủ giả của bài thử nợ đầu kỳ: lệnh bỏ chậm kiểm lại trạng thái lúc chạy tới như SQL thật (đã bị lệnh khác bỏ hoặc đã có tiền trừ vào thì không ghi gì, không đè lý do). Thêm giao dịch bỏ chậm rồi mới trả lời; ca chuyển màn TRƯỚC khi giao dịch bỏ hoàn tất.
- **Mục 4 (commit này):** ghi vào "Việc để làm sau": (a) 2 tab sửa 2 ô của cặp bằng chứng đè nguồn; (b) báo "lệnh bỏ trước đã có hiệu lực" khi CONFLICT do tab khác bỏ với lý do khác; (c) ô bỏ khoản chỉ kiểm `r.voided_at`, không kiểm `b.voided_at`; cùng giới hạn 1 phút của khóa ở mục 2.
- **Kết quả bài thử:** chạy bài thử mới trên `app/` của `079417e` (biến `HH86_APP`): mục 1 trượt 8/16 (cả 4 loại ô đều mở khóa và tạo khoản thứ hai); mục 2 trượt 10/15 (ô không khóa và gửi được khoản thu, ô / hồ sơ / bảng chi tiết giữ 500.000, lỗi đọc số dư không báo); mục 3: ca chuyển màn trượt 4/6 trên app cũ, ca lệnh bỏ chậm trượt với máy chủ giả cũ (lý do bị đè). Mã mới: `phan_hoi_muon` 16/16, `no_dau_ky` 139/139 (trước đợt này 114). Cả 28 bộ trình duyệt đều đạt (gồm ghi một lần 144, mã lần ghi 175, ghi khoản thu khi mất phản hồi 47, danh sách đơn 115, đổi tài khoản 99), 15 bộ kiểm logic đều đạt, kiểm khóa toàn repo (211 file) không thấy khóa bí mật. Phần máy chủ (SQL) không đổi nên không chạy lại.
- **Chưa làm (chờ duyệt riêng):** áp 3 migration nợ đầu kỳ lên bản thử rồi bản chính; đưa app lên.

### 21/12/2026, Codex soát `079417e..aa5488b` (máy chủ không sai, còn lỗi ở app; **đơn giản hóa** thay vì vá thêm; chỉ sửa app, bài thử, tài liệu; **không đổi bảng, quyền, hàm máy chủ**; không triển khai)

Gốc lỗi Codex chỉ ra: cơ chế khóa + tự đọc số dư mỗi 3 giây + `refreshMoneyDialogs()` vẽ lại ô đang mở (gọi lại `openPay`/`openDuse`/`openRefund`, các hàm này xóa bản chụp của lần ghi đang gửi).

- **Mục 1 (`3277975`):** bỏ tự đọc số dư mỗi 3 giây; đối chiếu xong không gọi lại hàm mở ô nữa: ô có lần ghi chờ giữ nguyên (chỉ vẽ lại thanh khóa, lời báo), ô có lần ghi đang gửi không đụng, ô không có lần ghi thì đóng và báo ở hồ sơ khách (mở lại tự điền theo số mới). Mở ô mới không xóa bản chụp của lần ghi đang gửi; chỉ phản hồi của đúng mã lần ghi đó mới xóa nó.
- **Mục 2 (`bd96397`):** lệnh bỏ khoản nợ đầu kỳ đang gửi hoặc chưa rõ kết quả thì khách được ghi dấu "chờ đối chiếu bỏ khoản". Các ô ghi tiền (Khách đã trả, Cọc, Trừ cọc, Hoàn tiền) của khách đó mà không có lần ghi thì đóng ngay. Ô đang có lần ghi chờ thì giữ nguyên: gửi lại y nguyên vẫn được, Lưu mới bị chặn. Hồ sơ khách thay các nút đó bằng **"Kiểm lại số dư"**; bấm thì đọc số dư mới (lượt đọc bắt đầu SAU lúc nhận phản hồi lệnh bỏ) và tải lại công nợ. Chỉ hết chờ khi lượt đọc mới thấy khoản đã bỏ, hoặc lệnh bỏ thất bại chắc chắn (lỗi `HH86_…`, hoặc `57014` rồi lượt đọc mới thấy khoản còn). Không có ngưỡng thời gian tự mở. Mở ô sau đó luôn tự điền theo số mới. Lệnh bỏ chưa rõ mà máy chủ thật sự chưa bỏ thì khách chờ tới khi chủ vào Nợ đầu kỳ bấm lại lệnh bỏ (cùng lý do; máy chủ không bỏ hai lần) để có câu trả lời chắc chắn.
- **Mục 3 (`91b950b`):** cảnh báo nghi trùng đến muộn: kiểm ô còn giữ đúng mã lần ghi TRƯỚC khi hiện cảnh báo, và sau khi người dùng trả lời, trước khi ghi bản chụp. Không thuộc ô hiện tại thì chỉ tải lại số, không đụng ô.
- **Mục 4 (`c217838` và các ca trong mục 1–3):** máy chủ giả `phan_hoi_muon` so nội dung khi trùng mã lần ghi như SQL thật (giống: `HH86_REQ_ID_DONE`, khác: `HH86_REQ_ID_CONFLICT`), có nghi trùng đến muộn, cập nhật số dư sau khi ghi; bài thử kiểm số tự điền trong ô và giữ nguyên số đó khi lưu, nút gửi lại thực sự gửi đúng 1 lần, đúng mã. Ca mới trong `no_dau_ky`: khách A chờ bỏ khi khoản thu khách B bị 502; kiểm lại số dư (chưa có hiệu lực, rồi có hiệu lực); ô đang có lần ghi chờ; thất bại chắc chắn (`HH86_…` và `57014`); lượt đọc về chậm (bắt đầu trước phản hồi lệnh bỏ: không được xóa dấu chờ). Bỏ 4 ca của đợt trước đã thử cơ chế tự đọc 3 giây (cơ chế đã bỏ).
- **Kết quả bài thử trên `aa5488b`:** mục 1 trượt 3 (ô khách B mở khóa, gửi mã mới, máy chủ 2 khoản); mục 2 trượt 3 ca (không có dấu chờ, nút ghi tiền vẫn mở); mục 3 trượt 8 (hiện cảnh báo của lần ghi đã đóng, máy chủ 2 khoản, cả 4 loại ô). Ca "lượt đọc về chậm" cũng trượt khi bỏ điều kiện "lượt đọc bắt đầu sau phản hồi" khỏi mã mới (đã thử rồi trả lại). Mã mới: `no_dau_ky` 147/147, `phan_hoi_muon` 50/50.
- **Bộ thử cũ chạy lại đều đạt:** 27 bộ trình duyệt (gồm ghi một lần 144, mã lần ghi 175, ghi khoản thu khi mất phản hồi 47, đối chiếu chưa rõ 15, danh sách đơn 115, đổi tài khoản 99), 15 bộ kiểm logic, kiểm khóa toàn repo (211 file) không thấy khóa bí mật. Phần máy chủ (SQL) không đổi nên không chạy lại.
- **Chưa làm (chờ duyệt riêng):** áp 3 migration nợ đầu kỳ lên bản thử rồi bản chính; đưa app lên.

### 21/12/2026, Codex soát `aa5488b..6731abf` (3 lỗi sai tiền cùng gốc: ô ghi tiền giữ số dư cũ; **chủ DUYỆT chặn tận gốc ở máy chủ**: migration mới; không triển khai)

Gốc lỗi: ô ghi tiền (Khách đã trả, Trừ cọc, Cọc, Hoàn tiền) tự điền và kiểm theo số dư lúc mở ô; số dư thật đổi (máy khác ghi, lệnh bỏ khoản có hiệu lực, gửi lại bản chụp cũ) thì lần ghi vẫn đi theo số cũ (ví dụ trả dư thành tiền trả trước ngoài ý muốn).

- **Mục 1 (`8810ed1`, đổi hàm máy chủ, chủ DUYỆT):** migration `20261222400000_so_du_luc_mo.sql`. Ba bảng `payments`, `deposit_uses`, `refunds` thêm cột `so_du_luc_mo` (số nguyên đồng); hàm `private.so_du_khach` (chỉ máy chủ gọi) tính số dư đúng như app. Trong chốt `a0_req_id_first`: (a) mã lần ghi đã ghi thì trả `HH86_REQ_ID_DONE` / `HH86_REQ_ID_CONFLICT` như cũ, không so số dư; (b) khóa theo khách như hiện tại, so `so_du_luc_mo` với số dư thật (Khách đã trả, Trừ cọc: công nợ; Cọc, Hoàn tiền: tiền trả trước), thiếu thì `HH86_SO_DU_THIEU`, lệch thì `HH86_SO_DU_DOI`, không ghi gì; (c) rồi mới kiểm nghi trùng và ghi. Không đổi cách tính tiền, cách trừ thu, quyền. Bài thử mới `so_du_luc_mo_kiem_thu.sql` 35/35 (trên `6731abf`: 5/35). `ma_lan_ghi`, `nghi_trung` sửa để gửi số dư thật; `nghi_trung` N1, N2 (hai lần ghi khoản thu song song) nay phiên sau bị `HH86_SO_DU_DOI`, thêm N1b (hai lần ghi cọc song song) giữ kiểm nghi trùng.
- **Mục 2 (`90f97b8`, app):** mọi ô ghi tiền lấy số dư lúc mở ô và gửi kèm; gửi lại bản chụp cũ gửi đúng số trong bản chụp. Khoản trả ngay khi lưu đơn đọc công nợ từ máy chủ ngay trước khi ghi (đọc không được thì không ghi, báo rõ). Gặp `HH86_SO_DU_DOI`: bỏ bản chụp, đóng ô, tải lại công nợ, báo "Số dư khách đã đổi, mở lại ô để ghi theo số mới".
- **Mục 3 (`5773ed5`, lỗi 4):** khách chờ đối chiếu bỏ khoản nợ đầu kỳ hết chờ khi lượt đọc mới (bắt đầu sau phản hồi lệnh bỏ) thấy khoản chưa bỏ mà đã có tiền phân bổ (máy chủ không cho bỏ khoản đã có tiền), báo rõ lý do: trong hồ sơ khách khi bấm "Kiểm lại số dư", trên thanh báo (ghi tên khách) khi lượt tự đọc.
- **Mục 4 (`a762177`, lỗi 5):** cảnh báo nghi trùng đến muộn chỉ hiện, và chỉ gửi `dup_ok`, khi ô còn mở VÀ đúng mã lần ghi (bấm Hủy chỉ ẩn ô, mã vẫn giữ: trước đây vẫn hỏi và ghi). Cảnh báo ghi "Khách: <tên>".
- **Mục 5 (`cd2ec71`, máy chủ giả):** `no_dau_ky` và `phan_hoi_muon`: ghi thu và trừ cọc trừ vào nợ (đơn đích trước, rồi khoản cũ nhất), trả dư thành tiền trả trước, `HH86_OPENING_HAS_PAYMENT` chỉ khi khoản có tiền phân bổ thật, nghi trùng tự kiểm (cùng khách, cùng loại, cùng số tiền trong 30 phút), kiểm số dư lúc mở ô đúng thứ tự như SQL. **5 chuỗi** (tin nhắn giao việc không kèm danh sách 5 chuỗi của Codex, nên dựng lại theo 3 lỗi tiền và lỗi 4, 5): (1) Khách đã trả theo số dư cũ; (2) gửi lại bản chụp cũ sau khi số dư đổi; (3) Trừ cọc, Hoàn tiền theo số dư cũ; (4) chờ bỏ khoản mà khoản được trả; (5) nghi trùng đến muộn khi ô đã đóng. Cả 5 đều trượt trên `6731abf`.
- **Mục 6 (commit này):** bộ ngẫu nhiên thêm thao tác ghi tiền có mã lần ghi với số dư đúng / lệch / thiếu, đôi khi gửi lại cùng mã với số dư khác; quy tắc mới **R20**: mã đã ghi thì `HH86_REQ_ID_DONE` (không so số dư, không ghi thêm); mã mới thiếu số dư thì `HH86_SO_DU_THIEU`, lệch thì `HH86_SO_DU_DOI` (không phải nghi trùng), không ghi; đúng thì không bị từ chối vì số dư. Thử cài lỗi giả (cho lệch 1 đ vẫn ghi): R20 bắt ngay.
- **Kết quả bài thử:**
  - **Bài thử trượt trên mã cũ.** Mục 1: SQL 5/35 trên `6731abf`. Mục 2: `phan_hoi_muon` 24 đạt, 56 không đạt. Mục 3: ca mới 3 đạt, 4 không đạt. Mục 4: trên `5773ed5` (ngay trước sửa) 12 ca mới không đạt, vì ô đã đóng vẫn hỏi, gửi `dup_ok`, máy chủ ghi. Mục 5: cả 5 chuỗi trượt.
  - **Máy chủ (PostgreSQL 16 tạm).** 27 tệp `*_kiem_thu.sql` đều đạt. Các bộ có kịch bản đều đạt: mã lần ghi 86/86, nghi trùng 34/34, đơn trùng 21/21, đồng thời 39, khớp lãi tháng 16, trùng giờ 45, phiếu máy chủ 186/186, máy chủ giả đối chiếu máy chủ thật 47/47.
  - **Bộ ngẫu nhiên.** 4 × 250 chuỗi, hạt giống 20261221: **1.000 chuỗi, 13.917 bước, 0 vi phạm, 0 lỗi lạ**. Trong đó có 1.310 lần ghi có số dư lúc mở ô: 405 lần số dư lệch bị từ chối, 136 lần thiếu bị từ chối, 172 lần gửi lại trả DONE.
  - **App.** Cả 27 bộ trình duyệt đều đạt, gồm: nợ đầu kỳ 187, phản hồi muộn 134, ghi một lần 144, mã lần ghi 175, ghi khoản thu khi mất phản hồi 47, đối chiếu chưa rõ 15, danh sách đơn 115, đổi tài khoản 99, lịch sử 60. 15 bộ kiểm logic đều đạt. Kiểm khóa toàn repo (213 file) không thấy khóa bí mật.
- **Chưa chạy:** PostgreSQL 17.
- **Chưa làm (chờ duyệt riêng):** áp migration nợ đầu kỳ và migration số dư lúc mở ô lên bản thử rồi bản chính; đưa app lên. **App mới và migration `20261222400000` phải lên cùng lúc**, vì máy chủ mới từ chối lần ghi tiền thiếu số dư lúc mở ô, và app cũ không gửi số này.


### 21/12/2026, Codex soát `6731abf..c065b3c` (vòng cuối; chốt số dư đã chặn được 3 lỗi cũ, còn lỗi mới; **chủ DUYỆT đổi máy chủ**; không triển khai)

- **Mục 1 (`77f32fa`, đổi hàm máy chủ, chủ DUYỆT):** migration `20261222500000_khoa_khach_truoc_so_du.sql`. Chốt `a0_req_id_first` trước đây đọc số dư khi mới giữ khóa tư vấn theo khách; bỏ nợ đầu kỳ, giao đơn, điều chỉnh, duyệt khoản chờ chỉ giữ khóa **dòng** khách, nên lần ghi tiền chen vào lúc các việc đó chưa chốt vẫn đọc số dư cũ và qua chốt. Nay chốt lấy khóa dòng khách (đúng khóa các việc kia dùng) ngay sau các khóa tư vấn, **trước** khi đọc số dư. Đã soát cả 4 đường đổi công nợ đều giữ khóa dòng khách tới lúc chốt: bỏ nợ đầu kỳ (`hh86_bo_no_dau_ky`), giao đơn và sửa khoản nợ (trigger `b_lock_customer` trên `receivables`), điều chỉnh (`release_overpaid`, bỏ khoản nợ khi hủy đơn / bỏ cước), duyệt khoản chờ (`payments`: `b_lock_customer`; `deposit_uses`: `c_guard`); riêng **duyệt / từ chối hoàn tiền** trước đây không khóa khách (chỉ khóa gián tiếp khi từ chối hoàn tiền trả trước mà khách còn nợ), nay thêm trigger `b_lock_customer` trên `refunds`. Thứ tự khóa thống nhất: khóa mã lần ghi, khóa tư vấn theo khách, khóa dòng khách, rồi các dòng khác; các việc chỉ giữ khóa dòng khách không lấy khóa tư vấn sau đó nên không khóa chết. Bài thử mới hai phiên psql thật `supabase/tests/khoa_khach/chay.sh`: phiên 1 làm việc đổi công nợ rồi giữ giao dịch, phiên 2 ghi tiền với số dư đọc lúc phiên 1 chưa chốt: K1 bỏ nợ đầu kỳ, K2 giao đơn, K3 duyệt khoản thu chờ (phiên 2 trừ cọc), K4 điều chỉnh trả hàng, K5 từ chối hoàn tiền chờ (phiên 2 ghi cọc), K9 từ chối hoàn cọc chờ (phiên 2 hoàn cọc, thêm ở mục 3): đều `HH86_SO_DU_DOI`, không ghi gì; K6 số dư không đổi thì ghi được sau khi phiên 1 xong; K7 thứ tự ngược không khóa chết; K8 ghi lại bằng số mới được. 24/24 trên mã mới; trên `c065b3c` 10/21 (chưa có K9); bỏ riêng trigger khóa khi duyệt hoàn tiền thì K9 trượt.
- **Mục 2 (`6935330`, app):** khoản trả ngay khi lưu đơn bị `HH86_SO_DU_DOI`: đơn đã lưu; app tải lại, báo rõ **chưa ghi** khoản trả, số còn nợ thật của khách sau khi tải lại, bảo đối chiếu với khách trước khi ghi tiếp; không còn hướng dẫn "ghi lại bằng nút Khách đã trả". Tải lại không được thì bảo tải lại trang rồi đối chiếu, không đưa số cũ. Bài thử `ghi_nhieu_buoc` thêm ca (công nợ đổi từ 350.000 còn 270.000 trong lúc lưu): 22/22; trên `c065b3c` 18/22.
- **Mục 3 (`4d4cac5`, đổi bảng và hàm máy chủ, chủ DUYỆT; app):** migration `20261222600000_coc_con_luc_mo.sql`: cột `refunds.coc_con_luc_mo` (số nguyên đồng). Hoàn từ cọc gửi thêm số cọc còn hoàn được của **đúng khoản cọc** lúc mở ô (cọc còn giữ, không âm, trừ phần đang chờ trừ; đúng số ô hoàn tiền hiện "còn"); máy chủ đọc số thật của khoản đó **sau** khóa dòng khách, thiếu thì `HH86_SO_DU_THIEU`, khác thì `HH86_SO_DU_DOI`; gửi lại mã đã ghi vẫn `HH86_REQ_ID_DONE`, không so số cọc. Hàm `private.coc_con` chỉ máy chủ gọi. App: ô hoàn tiền giữ số còn lại của từng khoản cọc lúc mở ô, gửi số của khoản đã chọn; "Gửi lại y nguyên" gửi đúng số trong bản chụp. Bài thử: `so_du_luc_mo_kiem_thu.sql` 45/45 (thêm 36–45; mã cũ không có cột), `khoa_khach` K9, trình duyệt `no_dau_ky` chuỗi 6 (máy khác hoàn 50.000 từ cùng khoản cọc, tiền trả trước không đổi: từ chối, mở lại tự điền 250.000; trên `c065b3c` trượt), cập nhật `ma_lan_ghi`, `nghi_trung`.
- **Mục 4 (`b354546`, app):** chỉ báo "Hết chờ đối chiếu" khi khách **không còn khoản nào** đang chờ. Khoản đang chờ bỏ đã có tiền mà khách còn lệnh bỏ khác chưa rõ: báo khoản đã có tiền, nói rõ còn lệnh khác đang chờ, vẫn chặn ghi tiền (trong hồ sơ khách và trên thanh báo của lượt tự đọc). Bài thử `no_dau_ky` chuỗi 7: 10/10; trên `c065b3c` 6/10.
- **Mục 5 (`5443f8c`, máy chủ giả):** quy tắc ghi tiền của máy chủ giả gom vào `scripts/so_du_gia.cjs`, dùng chung cho `no_dau_ky` và `phan_hoi_muon`: bán hàng luôn chờ xác nhận; trừ cọc, hoàn tiền trả `approved` hoặc `pending` như SQL (ngưỡng duyệt, hoàn từ cọc của kế toán chờ chủ); trừ khoản thu theo đúng đơn, ngày phát sinh, **giờ tạo**, mã; trùng mã lần ghi so đúng các trường SQL so, **không so** `so_du_luc_mo`, `coc_con_luc_mo`. Bài đối chiếu với PostgreSQL thật `scripts/kiem_so_du_gia_pg.cjs` (chạy trong `kiem_may_chu_gia_pg.sh`): 44/44; với quy tắc của máy chủ giả ở `c065b3c` (chép lại thành mô-đun tạm): 34/44.
- **Mục 6 (`88e0749`, bộ ngẫu nhiên):** R20 tính số dư kỳ vọng **độc lập** từ các bảng xem (công nợ: `receivable_balances`; tiền trả trước: `customer_credits`; số cọc còn lại: `deposits_held`), không gọi `private.so_du_khach`. Thêm ghi hoàn từ cọc (số cọc đúng / lệch / thiếu) và thao tác hai phiên psql: ghi thu với số dư cũ trong lúc bỏ nợ đầu kỳ chưa chốt (quy tắc `R20_so_du_dong_thoi`: bỏ được khoản còn nợ thì lần ghi thu phải bị `HH86_SO_DU_DOI`, không ghi; không đổi công nợ thì không bị từ chối vì số dư; không khóa chết). Cài lỗi giả: chốt không khóa dòng khách (như `c065b3c`) → bắt được ở 10 chuỗi; hàm số dư máy chủ lệch 1 đồng → bắt được (bộ ngẫu nhiên ở `c065b3c`: 0 vỡ).
- **Mục 7 (commit này, tài liệu):** ghi vòng này; "Việc để làm sau" (a), (b) của đợt trước đánh dấu đã sửa; thêm **"Bắt buộc trước khi tạo tài khoản nhân viên — nhóm C"** cho các lỗi chỉ xảy ra khi hai người hoặc hai tab cùng ghi một khách (chủ chọn điểm dừng: không sửa tiếp); `docs/quy-tac-so-lieu.md` quy tắc 11 thêm khóa dòng khách, số cọc còn lại, khoản trả ngay gặp số dư đổi.
- **Kết quả bài thử (trên mã cuối):**
  - **Máy chủ (PostgreSQL 16 tạm).** 27 tệp `*_kiem_thu.sql` đều đạt. Các bộ có kịch bản đều đạt: mã lần ghi 86/86, nghi trùng 34/34, đơn trùng 21/21, đồng thời 39, khớp lãi tháng 16, trùng giờ 45, phiếu máy chủ 186/186, khóa khách 24/24, máy chủ giả đối chiếu máy chủ thật 47/47, quy tắc ghi tiền của máy chủ giả 44/44.
  - **Bộ ngẫu nhiên.** 4 × 250 chuỗi, hạt giống 20261221: **1.000 chuỗi, 13.897 bước, 0 vi phạm, 0 lỗi lạ**. Có 1.208 lần ghi có số dư lúc mở ô (370 lần lệch bị `HH86_SO_DU_DOI`, 115 lần thiếu bị `HH86_SO_DU_THIEU`, 167 lần gửi lại trả DONE) và 137 lần ghi thu song song với bỏ nợ đầu kỳ (74 lần bỏ được khoản còn nợ, lần ghi thu đều bị `HH86_SO_DU_DOI`; 63 lần khoản đã có tiền nên không bỏ được, lần ghi thu không bị từ chối vì số dư).
  - **App.** Cả 27 bộ trình duyệt đều đạt, gồm: nợ đầu kỳ 203, phản hồi muộn 134, ghi nhiều bước 22, mã lần ghi 175, ghi khoản thu khi mất phản hồi 47, danh sách đơn 115, đổi tài khoản 99, ghi một lần 144, lịch sử 60. 15 bộ kiểm logic đều đạt. Kiểm khóa toàn repo (218 file) không thấy khóa bí mật.
- **Chưa chạy:** PostgreSQL 17.
- **Chưa làm (chờ duyệt riêng):** áp các migration nợ đầu kỳ, số dư lúc mở ô (`20261222400000`), khóa khách (`20261222500000`), số cọc còn lại (`20261222600000`) lên bản thử rồi bản chính; đưa app lên. **App mới và các migration này phải lên cùng lúc**: máy chủ mới từ chối hoàn từ cọc thiếu số cọc còn lại, app cũ không gửi số này.

### 22/12/2026, Triển khai `d069146` (chủ DUYỆT; Codex soát `c065b3c..d069146`: không thấy lỗi mới nặng)

- **Bản thử: ĐÃ LÊN, chờ chủ thử trên điện thoại.** Project `dvqauolygeecxtdzzcqy`, Worker `hh86-app`. Bản chính chưa đụng.
  - **Trước khi áp:** sao lưu thủ công 31 bảng (tệp chỉ ở máy phiên triển khai, không vào repo). Chạy thử cả 6 migration trong một giao dịch rồi hủy trên **PostgreSQL 17.12**: không lỗi (lần đầu chạy trên bản 17).
  - **Áp 6 migration trong một giao dịch:** `20261222100000` → `20261222600000`. Sổ migration có **71 dòng** (65 cũ + 6 mới).
  - **App:** **Version `8e08bf72`** (`8e08bf72-9c9b-4531-a2f8-7b77a25e4999`), mã phiên bản `b8c9e0ebd35af078`, dựng từ đúng `d069146`, **13/13 tệp khớp**; `config.js` báo `env: thu`, trỏ project chạy thử; màn đăng nhập mở được, dải vàng.
  - **Bài kiểm trong giao dịch rồi hủy, sau khi áp:** 27 tệp SQL, **1.589/1.592 mục đạt**. 3 mục trượt đều ở `quyen_maintain_kiem_thu.sql`: bản thử **chưa áp** `20261221100000_thu_hoi_maintain.sql` (có từ trước, không thuộc 6 migration được duyệt; chờ chủ duyệt riêng).
  - **Bài thử `so_du_luc_mo_kiem_thu.sql` mục 06 và 30 giả định bảng tiền đang trống** (đếm cả bảng), nên chạy nguyên bản trên bản thử thì trượt 2 mục. Đã chạy bằng bản sao tạm trừ số dòng có sẵn: 45/45; cùng bản sao đó trên máy chủ trước khi áp: 7/45. Tệp trong repo **chưa sửa**, nên sửa trước khi chạy trên project đã có dữ liệu.
  - **Dữ liệu cũ:** so 31/31 bảng trước và sau: số dòng và giá trị giữ nguyên, chỉ thêm cột mới để trống ở `receivables`, `payments`, `refunds` (`deposit_uses` đang trống).
  - **Ngay sau khi đưa lên**, một lần mở app báo "các tệp tải về chưa cùng một bản"; sau đó mở lại 4 lần bằng trình duyệt mới đều bình thường. Nhiều khả năng do Cloudflare chưa phủ xong bản mới (chưa chứng minh). Gặp thì đóng app rồi mở lại.
  - **Chưa kiểm:** ghi thu, cọc, hoàn tiền thật qua app khi đã đăng nhập (chủ thử); các bộ hai phiên và bộ ngẫu nhiên chỉ chạy trên PostgreSQL 16 tạm, chưa chạy trên 17.
- **Điểm quay lại của bản thử:** Version `3103c225` (`3103c225-13ed-4f00-ac2d-5685a4c87228`, mã app `7938869`). **Không quay lại riêng app:** app cũ không gửi số dư lúc mở ô nên máy chủ mới từ chối mọi lần ghi tiền (`HH86_SO_DU_THIEU`); vẫn xem được, không ghi sai. Muốn ghi tiền lại bằng app cũ thì phải có thêm migration gỡ chốt, chủ duyệt.
- **Bản chính: ĐÃ LÊN 22/12/2026** (chủ gõ "Lên bản chính"). Project "HH86 chính thức" `gxzivzfmajnqfpwasiuf`, Worker `hh86-chinh-thuc`.
  - **Trước khi áp:** 66 migration, 1 tài khoản, 1 hồ sơ, 0 khách, 0 đơn. Sao lưu tự động theo lịch đã chạy đêm trước (`backup_log` có 2 dòng, dòng mới nhất 21/12/2026 19:29 UTC, tức 02:29 ngày 22/12 giờ Việt Nam). Sao lưu thủ công 31 bảng (tệp chỉ ở máy phiên triển khai).
  - **Chạy thử trong giao dịch rồi hủy** (PostgreSQL 17.12): cả 6 migration không lỗi; 6 migration + 27 tệp SQL **1.592/1.592 đạt**; không để lại gì.
  - **Áp 6 migration trong một giao dịch:** bản chính có **72 migration**.
  - **App:** **Version `0814ba2e`** (`0814ba2e-3ec1-4dc8-8486-f6746fa14ca5`), mã phiên bản `b8c9e0ebd35af078`, dựng từ `d069146`, **13/13 tệp khớp**; `config.js` báo `env: chinh`, trỏ project chính, có khóa công khai; màn đăng nhập mở được, dải xanh "BẢN CHÍNH THỨC". `hh86-app` vẫn trỏ project chạy thử.
  - **Sau khi áp:** 27 tệp SQL trong giao dịch rồi hủy **1.592/1.592 đạt**; 31/31 bảng giữ nguyên dữ liệu; vẫn 0 khách, 0 đơn. Không nạp dữ liệu.
  - **Bài kiểm làm số đơn tự tăng nhảy:** bộ đếm không lùi khi hủy giao dịch. Số đơn (`order_no`) từ 179 lên 547, nên đơn thật đầu tiên sẽ là **#548**. Không ảnh hưởng tiền. **Đã đặt lại về #1 ngày 22/12/2026**, xem dòng dưới. Từ khi có dữ liệu thật thì không nên chạy bộ kiểm này trên bản chính nữa.
  - **Đặt lại bộ đếm số đơn (22/12/2026, chủ DUYỆT):** trong một lệnh: khóa bảng đơn, kiểm vẫn 0 đơn (có đơn thì tự dừng), rồi đặt `orders_order_no_seq` về 1. Kiểm sau khi đặt: bộ đếm ở 1 và chưa dùng, nên đơn thật đầu tiên là **#1**; 8 bộ đếm còn lại và 31/31 bảng giữ nguyên; vẫn 0 đơn.
  - **Điểm quay lại:** Version `0a905f4d` (`0a905f4d-dd91-4be6-a35d-64f8c13134e5`). Như bản thử: không quay lại riêng app để ghi tiền.

### 23/12/2026, Máy chủ tự kiểm mỗi đêm (chủ bảo làm "tự kiểm"; điểm quay lại `222c56e`; chỉ mã, bài thử, tài liệu; **chưa áp, chưa dán, chờ chủ "duyệt" để triển khai**)

- **Việc:** thêm một hàm chỉ đọc `hh86_tu_kiem()` (migration `20261223100000_tu_kiem.sql`, `14ee954`). Hàm tính lại từ các dòng gốc, viết riêng, không gọi hàm nào app đang dùng, rồi so với số đã lưu và ba view app đọc. Kết quả chỉ có đạt / không đạt / không kiểm được và số lỗi từng điều. Chỉ `service_role` gọi được. Không đổi bảng, công thức tiền, app.
- **Kịch bản sao lưu phiên bản 4** (`8dd28c1`): sao lưu xong hẳn mới gọi hàm. Đạt thì chỉ ghi nhật ký chạy; không đạt hoặc không kiểm được thì gửi email cho chính tài khoản đang chạy script. Cần thêm quyền gửi email; các bước chủ bấm ở `sao-luu-tu-dong/README.md`.

| Điều | Máy chủ tự kiểm được gì |
|---|---|
| A1 Công nợ | Từng khoản nợ tính lại từ số lượng × giá, chiết khấu, thu thêm, điều chỉnh, phân bổ. Đủ các nguồn, không thiếu, không thừa. Tiền từng lần trả hàng, ghi thêm, khách chịu dựng lại tới từng đồng. Khoản nợ, cước, đổi giá so từng cột với nhật ký thay đổi. **Không kiểm được:** số tiền của một lần Đổi giá có đúng ý người nhập không |
| A2 Tiền thu | Đủ: trừ nợ, trả trước, cọc, hoàn, chờ duyệt; từng khoản thu, từng khách. Khoản thu, phân bổ, trừ cọc, hoàn, giải phóng tiền so từng cột với nhật ký |
| A4 Không âm | Đủ: số lượng, tiền hàng từng dòng ở mọi thời điểm, và cả đơn |
| A5 Hàng về | Đủ: theo lần trả, theo đúng số của từng lần giao, theo mức giá |
| A8 Số nguyên, làm tròn | Đủ, trừ giá vốn. Các ngoại lệ 1 đồng ở A3, A8 không nằm trong phép so nào, nên không bị tính là lỗi |
| A11 Một lần ghi một dòng | Trùng mã lần ghi, ràng buộc và chốt còn bật, hai lần ghi giống nhau trong 30 phút chưa xác nhận. **Không kiểm được:** số dư lúc mở ô (không lưu số dư quá khứ). **Chưa kiểm:** nghi trùng của đơn mới |
| A12 Nợ đầu kỳ | Đủ: số tiền, ngày, bằng chứng, mã lần ghi, lý do bỏ, không bỏ khoản đã có tiền trừ |
| LAI Số gốc của lãi tháng (thêm 23/12/2026) | Mọi bảng mà hàm lãi tháng của máy chủ đọc có bị sửa hay mất dòng sau khi ghi không, và ngày giao có khớp khoản nợ không. **Không phải A3:** không so lãi app với lãi máy chủ, không tính lại lãi. Chi tiết ở "Thêm phần lãi" bên dưới |
| A3 Lãi tháng (app và máy chủ ra cùng số) | **Không:** phép tính của app nằm trong app, máy chủ không chạy được. Bộ `khop_lai_thang` kiểm |
| A6 Không xóa | **Một phần:** mất dòng ở các bảng tiền có so nhật ký thì A1, A2 hoặc A12 báo. Bảng khác thì không. Chốt cấm xóa chặn; so số dòng giữa các bản sao lưu |
| A7 Giờ Việt Nam | **Không:** cột ngày không lưu múi giờ đã dùng |
| A9 Dữ liệu bị cắt | **Không:** việc của app và cài đặt Max rows |
| A10 Phiếu và QR | **Chưa:** phiếu tính lúc gọi, không lưu; gọi cho mọi đơn mỗi đêm dễ quá giờ. Bộ ngẫu nhiên kiểm (R10) |

- **Bài thử của bản đầu `041c01e` (kết quả bản đã sửa ở đợt Codex dưới; PostgreSQL 16 tạm, dữ liệu giả; chưa chạy trên PostgreSQL 17 của Supabase):**
  - `supabase/tests/tu_kiem/chay.sh`: **70/70**. Hỏng một chỗ thì báo đúng điều đó; đổi tên cột, quyền che dữ liệu thì "không kiểm được"; quá giờ thì hàm báo lỗi; giao dịch không được cấp mã ghi (không ghi gì).
  - Bộ ngẫu nhiên thêm luật R21 (tự kiểm phải đạt sau mỗi bước): 160 chuỗi, 2.240 bước, rồi 75 chuỗi, 1.019 bước trên bản cuối: không báo nhầm lần nào. Cài lỗi giả vào view tiền trả trước thì R21 bắt được.
  - Bộ nhập sổ **141/141**: 120 sổ ngẫu nhiên đều tự kiểm đạt.
  - 27 tệp SQL cũ: **1.592/1.592**, giống hệt trước khi có hàm. Phiếu 186/186, mã lần ghi 86/86.
  - `node scripts/kiem_sao_luu_rieng_tu.mjs`: **83/83**; với `Code.gs` cũ trượt 16.
  - Tốc độ: 1,5 giây với khoảng 12.000 đơn, 26.000 khoản nợ (máy tạm).
- **Thứ tự triển khai khi chủ duyệt:** áp migration trước, gọi thử hàm (chỉ đọc), rồi chủ mới dán `Code.gs` và `appsscript.json`. Không chạy các bài thử có ghi trên bản chính (làm nhảy số đơn).
- **Đề xuất, CHƯA LÀM: trợ lý đọc kết quả mỗi sáng mà không cầm khóa.** `Code.gs` ghi đè một tệp nhỏ "HH86 – Tự kiểm" trên Drive của chủ, **ngoài** thư mục sao lưu, chỉ có: ngày giờ, đạt / không đạt, số lỗi từng điều. Trợ lý đọc tệp đó qua kết nối Google Drive của chủ. Ngày trong tệp không phải đêm qua thì báo "đêm qua chưa chạy", nên bắt được cả khi script chết. Không cần khóa Supabase, không cần thêm quyền Google cho script. **Cần chủ cân nhắc:** kết nối Drive nhìn được cả Drive của tài khoản đó, gồm thư mục sao lưu có dữ liệu khách.

### 23/12/2026, Codex soát `222c56e..041c01e` (máy chủ tự kiểm báo đạt khi dữ liệu sai; chủ bảo sửa; điểm quay lại `041c01e`; chỉ mã, bài thử, tài liệu; **chưa áp, chưa dán**)

Cả 11 mục đều dựng lại được trên `041c01e` trước khi sửa. Gốc của mục 1–5: hàm lấy số đang lưu làm số đúng.

- **So với nhật ký thay đổi** (`8cfef49`): `receivables`, `payments`, `payment_allocations`, `return_shippings`. Dòng có trong nhật ký phải còn trong bảng; mọi cột phải đúng bằng lần ghi cuối; mỗi lần sửa phải nối tiếp lần trước và chỉ đổi cột mà chốt của bảng cho đổi. Làm thêm ngoài yêu cầu, vì cùng gốc lỗi và dùng chung một đoạn mã: `deposit_uses`, `refunds`, `credit_releases`, và số tiền của lần Đổi giá.
- **Thiếu nhật ký** thì điều đó là "không kiểm được": không đạt cũng không sai. Sổ nhập bằng bộ nhập có đủ nhật ký nên vẫn đạt.
- **Mục 2, 6, 7, 8:** giá, tỉ lệ hàng hỏng lấy đúng lúc ghi; nghi trùng theo đúng chốt ghi và thứ tự ghi thật; hàng về so với đúng số của từng lần giao; số âm và thu thêm xét từng điều chỉnh.
- **Mục 9** (`56ce334`): thứ tự trước sau lấy theo số thứ tự nhật ký, không theo `now()`.
- **Mục 10, 11** (`792fd22`): phiên bản lạ hoặc có điều lạ là "không kiểm được"; chỉ in mã `HH86_NOT_ALLOWED`, `HH86_NO_DELETE`, mã HH86_ khác thì bỏ.
- **Tự phá từng cột:** 580 chỗ, mọi cột ghi được của mọi dòng ở bốn bảng, cộng xóa từng dòng: **đều bị báo không đạt**. Ba cột không phá riêng được vì ràng buộc của bảng: `receivables.source_kind`, `payment_allocations.id`, `return_shippings.void_reason` (cột cuối được phá cùng `voided_at`). `receivables.total_amount` máy tự tính, không ghi được.
- **Vẫn không bắt được:**
  - Người có toàn quyền cơ sở dữ liệu sửa cả dòng tiền lẫn nhật ký cho khớp nhau. Khi đó chỉ còn các phép tính lại; chúng không thấy: giảm phân bổ tiền thường, đổi số nợ đầu kỳ, đổi số đã hoàn, đổi số của lần Đổi giá.
  - Cột thêm sau này: dòng ghi trước khi có cột đó không so được cột đó.
- **Kết quả (PostgreSQL 16 tạm, dữ liệu giả; chưa chạy trên PostgreSQL 17):**
  - `tu_kiem/chay.sh` **230/230**; hàm của `041c01e` trượt 82, gồm đủ 9 mục về máy chủ. Hầu hết ca hỏng còn được thử lần hai với nhật ký cũng bị sửa, để các phép tính lại vẫn được kiểm riêng.
  - Bộ ngẫu nhiên: 175 chuỗi, 2.528 bước, không báo nhầm. Nhập sổ 141/141. 27 tệp SQL cũ 1.592/1.592, giống hệt khi không có hàm. Phiếu 186/186, mã lần ghi 86/86.
  - Sao lưu, khôi phục 4/4, thêm mục tự kiểm vẫn đạt sau khôi phục. `kiem_sao_luu_rieng_tu.mjs` **101/101**; `Code.gs` của `041c01e` trượt 8.
  - Tốc độ: khoảng 3,3 giây với 12.008 đơn, 24.016 khoản nợ, 214.665 dòng nhật ký (bản cũ 1,5 giây). Thêm 20.000 chi phí trùng nhóm, trùng số tiền: 3,7 giây.
- **Thấy thêm, CHƯA SỬA (chốt ghi của máy chủ, cần chủ duyệt riêng):** giao 3, Đưa về chưa giao, sửa đơn thành 9, rồi ghi hàng về của lần giao cũ là 7: máy chủ cho ghi, vì chốt `returned_goods_guard` so với số đang ghi trên đơn, không phải số đã giao lần đó. Tự kiểm sẽ báo A5 khi gặp. Ngược lại, sửa đơn xuống ít hơn thì chốt chặn cả số đúng.

### 23/12/2026, Thêm phần lãi vào máy chủ tự kiểm (chủ: "Làm thêm phần lãi"; điểm quay lại `180d48c`; chỉ mã, bài thử, tài liệu; **chưa áp, chưa dán**)

- **Vì sao:** trên `180d48c`, sửa giá vốn, chi phí, ngày giao thẳng trong cơ sở dữ liệu làm lãi tháng sai mà tự kiểm vẫn báo đạt.
- **Điều LAI** (`04fb16d`): so với nhật ký thay đổi bằng đoạn mã đã có, cho mọi bảng `private.month_figures` đọc. Đây là số gốc, **không phải A3**. `Code.gs` nhận thêm điều này (`308b68a`); `Code.gs` cũ gặp điều lạ thì báo "không kiểm được".

| Bảng | Được đổi hợp lệ (đúng theo chốt của bảng), ngoài ra là lỗi |
|---|---|
| `orders` | Nháp, chưa giao: tự do, trừ khách. Đã giao, đã hủy: ghi chú, cước HH86 chịu, duyệt lãi. Đã giao đổi sang trạng thái khác: phải có đúng một Hủy việc giao đã duyệt |
| `order_lines` | Chỉ khi đơn còn nháp hoặc chưa giao và dòng chưa bỏ. Không chuyển sang đơn khác |
| `order_adjustments`, `delivery_reversals` | Đang chờ: chỉ cột duyệt và số máy chủ tính lại lúc duyệt. Duyệt rồi: không cột nào |
| `returned_goods` | Chỉ bỏ một lần |
| `order_line_costs`, `order_expenses`, `monthly_expenses`, `month_closes` | Không cột nào (sửa bằng dòng mới) |
| `product_costs` | Chỉ quản trị cơ sở dữ liệu sửa được, đúng như chốt; có nhật ký thì không báo |
| `expense_categories` | Tên, thứ tự, ẩn hiện. Dấu Lương khóa khi đã có khoản chi |

- **Cước chiều về, khoản thu hàng hỏng** đã kiểm ở A1. Lần Đổi giá sai thì báo ở cả A1 và LAI.
- **Bảng không có nhật ký, bảng cho xóa:** không có. Mọi bảng trên đều có nhật ký và chốt cấm xóa. Dòng nào thiếu nhật ký thì LAI là "không kiểm được".
- **Bản thử sẽ báo LAI "không kiểm được":** `xoa_ban_thu.sql` xóa nhật ký nhưng giữ loại chi phí. Đúng dự kiến. Bản chính: chưa kiểm trực tiếp, sẽ biết khi gọi thử hàm.
- **Tự phá từng cột:** nay 15 bảng, **1.930 chỗ, đều bị báo không đạt**. Không phá riêng được vì ràng buộc của bảng: `receivables.source_kind`, `return_shippings.void_reason`, `returned_goods.condition`, `orders.order_no` và cột `id` tự tăng của 5 bảng (phân bổ, giá vốn dòng, giá vốn sản phẩm, chốt tháng, loại chi phí).
- **Vẫn không bắt được:**
  - Sửa cả dòng lẫn nhật ký cho khớp nhau. Khi đó lộ được ngày giao (lệch khoản nợ); giá vốn, chi phí thì không.
  - Quản trị sửa giá vốn sản phẩm mà nhật ký vẫn bật.
  - Người nhập gõ sai số ngay từ đầu; đơn thiếu giá vốn (app đã có cảnh báo riêng).
  - Công thức lãi của máy chủ hoặc của app sai: LAI không tính lại lãi.
- **Tính lại lãi tháng một cách độc lập: chưa làm.** Chỉ riêng `private.month_figures` đã mất 5,9 giây với một tháng 7.505 đơn (máy tạm), nên không vừa trong hàm này. Đã ghi ở "Việc để làm sau".
- **Kết quả (PostgreSQL 16 tạm, dữ liệu giả; chưa chạy trên PostgreSQL 17):**
  - `tu_kiem/chay.sh` **446/446**; hàm của `180d48c` trượt 200.
  - Bộ ngẫu nhiên trên bản cuối: 75 chuỗi, 1.047 bước, không báo nhầm (thêm 125 chuỗi, 1.678 bước trước lần sửa cuối). Bộ này **không** có thao tác chi phí tháng, chốt tháng, giá vốn; các thao tác đó thử bằng ca riêng.
  - Nhập sổ 141/141. 27 tệp SQL cũ 1.592/1.592, giống hệt khi không có hàm. Khôi phục 4/4. Phiếu 186/186, mã lần ghi 86/86. `kiem_sao_luu_rieng_tu.mjs` **103/103**; `Code.gs` của `180d48c` trượt 6.
  - Gọi tự kiểm ở cuối 27 tệp SQL cũ tìm ra một lỗi báo nhầm, đã sửa và có ca thử: duyệt yêu cầu hủy giao thì máy chủ chụp lại cước cũ. LAI còn báo ở 8 tệp, đều do bài thử tắt chốt rồi sửa thẳng dữ liệu, nên báo là đúng.
  - Ba tệp khác bị A1, A4, A5, A12 báo cũng đúng: `hoi_quy_ngau_nhien` tắt chốt một dòng một mức giá (bật lại thì cả 8 điều đạt); `no_dau_ky`, `phan3` ghi thẳng nợ đầu kỳ không có mã lần ghi.
- **Tốc độ (máy tạm):** 1,4–1,5 giây với 3.519 đơn; **4,8–7,3 giây với 13.509 đơn, 255.191 dòng nhật ký**, sát giới hạn khoảng 8 giây một lệnh (giới hạn này chưa đo trên bản chính). Dưới 100 đơn một tháng thì hơn 10 năm mới tới mức đó. Quá giờ thì chủ nhận email báo lỗi, không phải "đạt".

### 23/12/2026, Codex soát `041c01e..0bd9255` (7 nặng, 2 nhẹ; chủ bảo sửa cả 9; điểm quay lại `860ca4d`; chỉ mã, bài thử, tài liệu; **chưa áp, chưa dán**)

Cả 9 mục đều dựng lại được trên `0bd9255` trước khi sửa. Mỗi mục một commit.

| Mục | Sửa | Commit |
|---|---|---|
| 6 (báo nhầm) | A4 không xét tiền của đơn **nháp**: đang sửa dở thì chiết khấu được tạm lớn hơn tiền hàng, đúng như chốt máy chủ. Đơn đã xác nhận, đã giao vẫn bị bắt | `2d87887` |
| 2 | A2: khách còn nợ mà có trả trước chưa dùng là lỗi. Hợp lệ, không báo: khách hết nợ, tiền đang chờ hoàn, tiền cọc | `5e1b2eb` |
| 5 | A1: hàng hỏng khách chịu qua lần trả phải nối tới đúng dòng "khách chịu", kể cả dòng đã bỏ | `38cba71` |
| 1 | A1: số tiền của lần Đổi giá không được đổi khi đang chờ duyệt, cả ngay lúc duyệt | `d7367f5` |
| 3 | LAI: giá vốn của điều chỉnh phải đúng dòng, đúng sản phẩm, và điều chỉnh đó phải là thêm hàng | `1e15b55` |
| 4 | LAI: tổng chi phí theo loại của từng đơn, từng tháng không âm | `4fb08ef` |
| 7 | Mọi bảng có so nhật ký: một mã có hai lần tạo là lỗi | `a81bbd7` |
| 8 | `Code.gs`: kết quả có khóa trùng tên thì "không kiểm được" | `057bdd5` |
| 9 | `Code.gs`: mã PostgreSQL chỉ chép khi có trong danh sách, vì mã 5 chữ số nhìn giống số tiền; lời báo chỉ chép khi do chính script viết | `e071e08` |

- **Không phân biệt được, để nguyên:** mục 2 khi phần trả trước đã hoàn hoặc đang chờ hoàn. Ca này và hai ca tương tự ghi ở "Việc để làm sau".
- **Bản thử có thể báo A2** nếu còn dữ liệu cũ từ trước khi máy chủ biết tự trừ trả trước vào nợ mới (14/12/2026). Chưa kiểm trên bản thử.
- **Kết quả (PostgreSQL 16 tạm, dữ liệu giả; chưa chạy trên PostgreSQL 17, bản thử, bản chính):**
  - `tu_kiem/chay.sh` **492/492**, gồm 1.930 chỗ tự phá; hàm của `0bd9255` trượt 24, đủ cả 7 mục.
  - `kiem_sao_luu_rieng_tu.mjs` **127/127**; `Code.gs` của `0bd9255` trượt 11, đủ mục 8 và 9.
  - Bộ ngẫu nhiên (R21, tự kiểm sau mỗi bước): **160 chuỗi, 2.223 bước, không báo nhầm**. Bộ này không có chi phí tháng, chốt tháng, giá vốn, đơn nháp chiết khấu lớn; các ca đó thử riêng.
  - Nhập sổ 141/141. Khôi phục 4/4. Phiếu 186/186. Mã lần ghi 86/86. 27 tệp SQL cũ cho kết quả giống hệt với hàm cũ và mới, và tự kiểm ở cuối từng tệp cũng giống hệt.
  - Tốc độ (máy tạm): 0,9 giây với 3.519 đơn; 4,3 giây với 13.509 đơn.
- **23/12/2026: chủ duyệt lên bản thử** ("Duyệt lên bản thử"), chỉ `20261223100000_tu_kiem.sql` ở `41b0671`. **Chưa áp:** khóa quản lý Supabase đang lưu trong ô bí mật là khóa bản chính, bản thử trả 403. Bản chính xin duyệt riêng.
- **23/12/2026: chủ chọn tự dán, không đặt khóa mới** ("Soạn tệp đi em"). Tệp `supabase/dan-tay/tu_kiem_ban_thu.sql`, cách dán và lệnh gỡ ở `supabase/dan-tay/README.md`. Một giao dịch: đúng mã máy chủ bản thử mới chạy; đã có hàm, đã ghi sổ, thiếu migration trước, sai vai, hay lỗi giữa chừng đều tự dừng, không đổi gì. Có điều không đạt thì vẫn giữ hàm.
  - Bài thử `supabase/tests/dan_tay/chay.sh`: **39/39** trên PostgreSQL 16.15 và **17.12** (đúng phiên bản của bản thử), `postgres` không phải superuser như Supabase. `scripts/kiem_dan_tay.mjs` **7/7**: báo khi tệp lệch migration.
  - Bộ tự kiểm 492 ca chạy thêm trên PostgreSQL 17.12: **492/492** (cụm tạm, dữ liệu giả).
- **Bản thử: ĐÃ LÊN 23/12/2026, 14:36** (chủ tự dán tệp ở `d20d1c9`). Theo ảnh chủ chụp, phiên điều phối đọc lại: 7 điều đạt, 0 lỗi; LAI "không kiểm được", đúng dự kiến vì nhật ký cũ của bản thử đã bị xóa cùng dữ liệu giả; 138 mili giây; anon và authenticated bị chặn, service_role gọi được; sổ migration đã ghi.
- **Bản chính: chủ duyệt 23/12/2026** ("Duyệt lên bản chính"), **CHỜ CHỦ DÁN**. Tệp `supabase/dan-tay/tu_kiem_ban_chinh.sql`: chỉ khác tệp bản thử ở mã máy chủ được phép và chữ ghi tên bản; dán nhầm bản thử thì tự dừng.
  - Bài thử `dan_tay/chay.sh` trên PostgreSQL 16.15 và 17.12: **43/43** cho mỗi tệp, trên cả hai đời. Thêm hai ca giống bản chính: máy chủ trống, và đã nhập sổ giả bằng bộ nhập sổ; cả hai đều đạt đủ 8 điều, **gồm LAI**, số đơn và bộ đếm số đơn giữ nguyên. `scripts/kiem_dan_tay.mjs` **14/14**.
  - Chưa làm: dán `Code.gs` v4 để sao lưu mỗi đêm gọi hàm này. Cần chủ duyệt riêng, sau khi bản chính đã có hàm.

### 23/12/2026, Cửa Duet bước 1 "Thử đường nối" (chỉ mã, bài thử, tài liệu; **chưa đưa lên Cloudflare, chờ chủ duyệt riêng**)

- **Chủ chốt 3 câu** ở `docs/cua-duet.md` mục 7: (1) Claude chỉ thấy mã khách hoặc tên gọi tắt; (2) thử bằng số giả trước phần kho; (3) chỉ đọc tổng lãi tháng. Còn câu 4 tới 8. Các bước sau của cửa Duet vẫn xếp sau phần kho.
- **Đã viết `duet-thu/`:** Worker riêng `hh86-duet-thu`, 3 việc trả số giả cố định. Không nối Supabase, không dùng khóa của HH86, không lưu, không log. Phải có khóa `KHOA_CUA_THU`, chủ dán lúc đưa lên. Không thêm thư viện. Cách đưa lên, nối, thử 5 câu, gỡ: `duet-thu/README.md`.
- **Bài thử `scripts/thu_cua_duet.mjs` 89/89**, chạy thẳng và chạy trên máy ảo Cloudflare tại chỗ. Tự phá 16 chỗ trong mã thì bài thử bắt đủ 16. Thư viện MCP chính thức đời 1.32 và 2.6 (chỉ cài ở thư mục nháp) nối được cả hai kiểu giao thức; khóa sai bị chặn.
- **Chưa kiểm:** Claude và Duet thật, Cloudflare thật, giới hạn 10 mili giây. Các trang của Cloudflare, Supabase và quyền riêng tư của Claude vẫn không mở được từ máy làm việc.
- **Việc lộ ra cho dòng tiền:** nhánh kho đã có nợ nhà cung cấp (chưa triển khai) nhưng chưa có hạn trả xưởng, nên tiền ra chưa chia được theo tuần.

### 24/12/2026, Cửa Duet: thiết kế phần chăm khách (chỉ tài liệu; **chưa có mã, chưa đổi bảng, chưa nối dữ liệu thật**)

- **Chủ yêu cầu 24/12/2026:** nối phần chăm khách với app để trao đổi và đưa thông tin lên app luôn. Thiết kế ở `docs/cua-duet.md` mục 8.
- **Hướng đề xuất:** App ra Claude: màu khách, ngày hẹn gọi, lời khách đã lọc; không gửi tên thật, số điện thoại, địa chỉ, công nợ. Claude vào app: chỉ nháp, chủ duyệt mới lưu.
- **Đã chốt sau đó, xem mục kế tiếp.** Lúc viết còn chờ chủ xác nhận: làm trước phần kho; cho Claude đọc lời khách phản hồi (đổi quy tắc cũ). Còn 6 câu ở mục 8.6.
- **Phát hiện khi đọc nhánh giao diện (`73679ae`, chỉ đọc):** nút "Ghi trao đổi" tự xếp khách đang nợ vào nhóm "công nợ", nên chuyện mua hàng của họ lẫn với chuyện nợ. Cần sửa ở nhánh đó trước khi nối.
- **Cửa thử số giả: ĐÃ LÊN Cloudflare 24/12/2026** (chủ duyệt "Đưa lên Cloudflare"). Worker mới `hh86-duet-thu`, Version `fbe8db0b` (`fbe8db0b-0c58-4d05-b12e-d802a2d1f039`), mã ở `55d37d4`.
  - Kiểm qua API Cloudflare: mã đang chạy giống hệt mã trong repo; không nối dịch vụ nào, không log. `hh86-app` và `hh86-chinh-thuc` không đổi (cùng mã nhận dạng và giờ sửa cuối trước, sau).
  - **Chưa đặt khóa nên cửa từ chối tất cả.** Lấy đúng mã đang chạy, thử tại máy: không khóa và khóa bịa đều bị từ chối (503). Chưa gọi được địa chỉ thật vì mạng máy làm việc chặn.
  - Chờ chủ: tạo khóa, dán vào Cloudflare và Claude, thử 5 câu (`duet-thu/README.md`). Gỡ: xóa Worker này, không ảnh hưởng app.
### 22/12/2026, Giao diện máy tính (nhánh `claude/giao-dien-may-tinh`, tạo từ `5d9669c`; **chưa gộp, không triển khai, không đổi bảng, quyền, hàm máy chủ, `logic.js`**)

- **Vì sao:** trên máy tính app chỉ là một cột hẹp như điện thoại. Chủ yêu cầu dùng tốt cả hai.
- **Quyết định (22/12/2026):** chủ giao phiên soát xử lý các câu hỏi của bản đề xuất (`785524d`). Phiên soát đồng ý: làm theo bản nháp; thêm chữ tên cột vào `vi.js` (chỉ thêm); sửa lỗi hiển thị điện thoại bằng CSS, commit riêng. Thêm hai chỉnh: nút nhóm khách xuống dòng cho thấy đủ, danh sách đơn theo ngày ở Báo cáo canh cột, số canh phải.
- **Đã làm:** từ 1200px trở lên có thanh mục bên trái, hồ sơ khách là cột bên phải cạnh danh sách, ô ghi tiền cạnh hồ sơ (vẫn khóa cả màn), Khách hàng dạng bảng, Nhập đơn và Hôm nay 2 cột, Báo cáo 2 đến 3 cột. Dưới 1200px giữ nguyên. Chi tiết và ảnh: `docs/giao-dien-may-tinh/README.md`.
- **Lỗi tìm ra khi làm, đã sửa kèm bài thử trượt trên bản cũ:**
  - Hồ sơ đang mở không vẽ lại khi dữ liệu tải lại, nên có thể còn số nợ cũ cạnh danh sách số mới.
  - Máy chủ từ chối giao đơn trong lúc đã mở khách khác: lời báo nằm nhầm ở hồ sơ khách kia.
  - Bấm "Khớp" mà không ghi được thì lời báo bị giấu (lỗi có sẵn, cả điện thoại). Chỉ sửa chỗ hiện lời báo, không đổi cách ghi.
- **Lỗi hiển thị điện thoại đã sửa:** Nhập đơn tràn ngang 51px; khối "Lãi lỗ" ở Báo cáo dính chữ với số; Lịch sử thao tác tràn ngang 81px.
- **Kiểm:** bài thử mới `scripts/thu_trinh_duyet_bo_cuc.cjs` 258/258 trên `0ce183f` (390, 1200, 1280, 1440, 1920px; 3 vai trò). Đủ 28 bộ trình duyệt (gồm bài mới) và 14 bộ logic đều đạt trên `0ce183f`; 27 bộ trình duyệt và 14 bộ logic có từ trước giữ nguyên số mục đạt so với bản gốc `5d9669c`. Điện thoại 390px so từng điểm ảnh cả trang với bản gốc (11 màn): 8 màn giống hệt, 3 màn khác chỉ do các lỗi hiển thị đã sửa (Nhập đơn, ô chọn khách mở trên màn Nhập đơn, Báo cáo).
- **Chưa kiểm:** máy tính bảng và trình duyệt Safari thật (chỉ thử bằng Chromium); chưa thử trên bản thử vì chưa triển khai.
- **Điểm quay lại:** `785524d` (app chưa đổi).

#### 22/12/2026, Sửa 6 lỗi Codex soát `785524d..0ce183f` (cùng nhánh; vẫn chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách tính, cách ghi tiền)

- **Gốc của lỗi 1, 3, 4, 5:** ở máy tính, trong lúc chờ máy chủ vẫn sang được khách khác. App cũ coi khách của phản hồi là khách đang xem.
- **Quy tắc mới, giữ cho mọi việc sau này:** sau khi chờ máy chủ thì không gọi `openCustomer()` hay đóng, mở ô trực tiếp. Kết quả đi qua `tell()` (màn Hôm nay: `tellToday()`): khách đó đang ở trước mặt thì báo trong hồ sơ, không thì báo trên thanh `#late` kèm tên khách, tới khi bấm "Đã xem".
- **Từng lỗi:**
  1. (nặng) Phản hồi muộn của khách A không còn đổi hồ sơ hay ô đang mở của khách B, cả khi được lẫn khi không được. Đã rà: Khớp/Lệch, giao đơn (hồ sơ và Hôm nay), thu, cọc, trừ cọc, hoàn tiền, đối chiếu sau khi chưa rõ, tấm sửa/hủy/điều chỉnh đơn, hẹn gọi, ghi phản hồi, duyệt, nợ đầu kỳ, lưu đơn, thêm khách. Mọi ô ghi tiền hiện tên khách.
  2. (nặng) Đăng xuất, khóa màn, mất phiên: `wipe()` ẩn và xóa ngay hồ sơ, mọi ô, mọi màn và dữ liệu trong bộ nhớ, trước khi chờ mạng.
  3. Lời báo có nêu số còn nợ tự bỏ khi số dư đã đổi. Lời báo khác giữ nguyên.
  4. Ô ghi tiền đang mở mà số dư đổi: báo trong ô đổi từ bao nhiêu sang bao nhiêu, khóa nút ghi, yêu cầu mở lại ô. Số đang gõ, `so_du_luc_mo`, `req_id` giữ nguyên. Ô khoản trả và trừ cọc so công nợ; ô ghi cọc và hoàn tiền so tiền trả trước (hoàn từ cọc: thêm số cọc còn lại), đúng những số máy chủ so khi ghi.
  5. Ghi chú "Lệch" giữ riêng theo từng khách, chỉ trong bộ nhớ; bỏ khi ghi xong, bấm Quay lại hoặc rời phiên.
  6. Kéo qua 1200px hoặc tải lại dữ liệu: giữ con trỏ và vùng chọn (`keepFocus()`).
- **Hành vi đổi đáng biết:** lưu đơn mà đang mở hồ sơ hay ô khác thì không hiện bảng "Đã lưu đơn" che lên, chỉ báo trên thanh (kèm số đơn), đơn đã lưu được bỏ khỏi màn Nhập đơn; thu tiền xong mà khách không ở trước mặt thì thanh báo không nêu số còn nợ.
- **Kiểm:** trên `186113d`, đủ 29 bộ trình duyệt và 14 bộ logic đều đạt. Bài mới `scripts/thu_trinh_duyet_phan_hoi_ve_muon.cjs` 192/192; cùng bài đó trên `0ce183f` chỉ đạt 79/152 mục chạy được, cả 6 mục đều có chỗ trượt. Hai bài A3, A4 của bộ bố cục trước đây đòi hồ sơ nhảy về khách của phản hồi, đã sửa theo quy tắc mới (260/260).
- **Sửa thêm 2 lỗi nhỏ (22/12/2026, chủ DUYỆT: "Sửa luôn cả hai"):**
  - `b11f2b2`: ghi thu từ Báo cáo xong, lời báo "Còn nợ …" trong hồ sơ cũng tự bỏ khi nợ đã đổi (sót của lỗi 3, phiên soát tìm ra).
  - `6256c14`: lời báo "khoản nợ đầu kỳ chờ bỏ đã có tiền trừ vào" chuyển từ `#data-error` sang thanh `#late`, nên lượt tải lại kế tiếp không ẩn mất (lỗi có sẵn). Dòng "vẫn còn lệnh khác chờ" tự bỏ khi khách hết khoản chờ. Thanh cao thì hồ sơ và ô tự lùi xuống dưới, không che nút Đóng.
  - Kiểm trên `6256c14`: đủ 29 bộ trình duyệt và 14 bộ logic đạt; phản hồi về muộn 212/212, bố cục 260/260, nợ đầu kỳ 205/205 (thêm 2 mục, 2 mục cũ đổi chỗ đọc lời báo). Bài mới của mỗi lỗi trượt trên bản ngay trước khi sửa. Chuỗi 7 chạy lặp dưới tải nặng 40/40 đạt; bản gốc `5d9669c` trượt 11/40.
- **Điểm quay lại:** `521d5e7`.

#### 22/12/2026, Sửa 7 lỗi Codex soát `0ce183f..3f8d9da` (cùng nhánh; vẫn chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách tính, cách ghi tiền)

- **Quy tắc mới, giữ cho mọi việc sau này:** thanh `#late` ở lại tới khi bấm "Đã xem" và không vẽ lại theo số mới, nên **không bao giờ nêu số nợ, tiền trả trước, cọc còn giữ**. Chỉ nêu việc đã xảy ra: số đơn, tổng tiền đơn, số tiền của lần ghi. Lời báo có số dư thì phải có câu riêng cho thanh (`opt.late`).
- **Từng lỗi (mỗi lỗi một commit, bài thử trượt trên `3f8d9da`):**
  1. (nặng, `9c07e07`) Lời báo duyệt riêng từng lần duyệt: hai lần duyệt xen nhau không còn hiện kết quả của khách này dưới tên khách kia. Nhiều lời báo cùng lúc thì mỗi dòng ghi tên khách; duyệt không được thì nêu khoản nào, đơn nào.
  2. (nặng, `5ae292c`) Quy tắc trên. Câu mới cho thanh: lưu đơn, giao đơn (hồ sơ và Hôm nay), ghi cọc. Đã rà mọi chỗ gọi `tellLate`, `tell`, `tellToday`.
  3. (`bfde977`) Ghi không được, chưa rõ hoặc không ghi gì mà tải lại cũng hỏng thì không báo "Đã ghi". Sửa cả các đường cùng loại: số dư đổi, nghi trùng, đóng ô chưa rõ, tấm đơn, chi phí tháng, nợ đầu kỳ.
  4. (`d69ee95`) Lượt đối chiếu hỏng mà việc khác tải lại được thì hết đối chiếu, nút ghi mở lại. Ô có lần ghi chưa rõ vẫn khóa.
  5. (`1a008b6`) Thanh lọc trùng theo mã lần ghi, không theo câu chữ. Khoản hỏng nêu số tiền.
  6. (`35803aa`) Sửa đơn hỏng, trong lúc tải lại đã mở tấm khác thì tấm đó giữ nguyên, lời báo lên thanh.
  7. (`6680d1f`) Thanh không che nút đầu màn. Điện thoại: cả màn lùi xuống. Máy tính: chỉ phần nội dung ở giữa lùi, thanh mục và hồ sơ đứng yên. Đang cuộn thì nội dung dưới tay không nhảy.
- **Kiểm trên `6680d1f`:** đủ 29 bộ trình duyệt và 14 bộ logic đạt. `scripts/thu_trinh_duyet_phan_hoi_ve_muon.cjs` 323/323 (thêm mục S1 đến S7); các mục S đó trên `3f8d9da` đều có chỗ trượt. `logic.js`, `supabase/` không đổi, `vi.js` chỉ thêm dòng.
- **Chưa kiểm:** Safari thật, bản thử (chưa triển khai).
- **Điểm quay lại:** `3f8d9da`.

#### 22/12/2026, Màu thương hiệu, logo, Nhập đơn gọn (cùng nhánh; **chủ đã duyệt phần nhìn 22/12/2026**; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách tính, cách ghi tiền)

- **Quyết định (22/12/2026, chủ đồng ý ở phiên soát và gửi file logo gốc):** khung than, chỗ làm việc nền sáng; chủ xem ảnh trước khi làm các màn còn lại.
- **Màu lấy từ file logo:** than `#414042` (thanh mục, đăng nhập, nút lọc đang chọn), vàng `#FFF200` (nút chính, chữ than), xanh `#1A95FF` đến `#37DFFF`. Chữ và liên kết trên nền sáng dùng xanh đậm `#0A5FA8`. Không viết chữ vàng trên nền sáng. Cảnh báo dùng cam và đỏ.
- **Nút "Gọi" ở từng dòng để màu xanh, không vàng:** một màn có hơn 10 nút này, để vàng thì nút chính không còn nổi.
- **Logo:** dựng từ file gốc, giữ nguyên hình và màu, đặt trên nền than ở đầu thanh mục, màn đăng nhập. Biểu tượng app và tab chỉ dùng phần hình, bỏ hai dòng chữ vì cỡ nhỏ không đọc được.
- **Số nhỏ cạnh mục Hôm nay:** cam là việc chờ duyệt, xám là khách cần gọi. Cùng nguồn với màn Hôm nay.
- **Nhập đơn:** điện thoại có tổng tiền và nút Lưu dính ngay trên menu, lời báo lỗi hiện trên nút. Giá vốn thu một dòng, bấm mới mở; thiếu giá vốn và bán lỗ vẫn báo khi thu gọn.
- **Ô tiền có dấu chấm hàng nghìn:** Nhập đơn, Khách đã trả, Ghi tiền cọc, Trừ cọc, Hoàn tiền. Chỉ đổi cách hiện; chỗ đọc giá trị vẫn nhận số nguyên như cũ (`moneyField()`).
- **Kiểm trên `7b25673`:** đủ 30 bộ trình duyệt và 14 bộ logic, một mục trượt vì bài thử cũ đọc chữ "5000" thay vì "5.000"; sửa bài thử rồi thì bộ đó đạt 323/323. Bài mới `scripts/thu_trinh_duyet_nhap_don_gon.cjs` 67/67; 12 lệnh gửi máy chủ khi lưu đơn giống hệt bản `e80de0e` từng ký tự (trừ mã ngẫu nhiên).
- **Duyệt (22/12/2026):** chủ xem ảnh 3 màn và trả lời "Duyệt giao diện" (gõ ở phiên soát). Chỉ duyệt phần nhìn, chưa duyệt gộp nhánh hay triển khai.
- **Làm nốt sau khi duyệt (22/12/2026, `b320e06` đến `1481792`):**
  - Báo cáo ở điện thoại: 5 nút vào màn phụ thành một hàng nhỏ, cao 46px, thấy đủ cùng lúc. Ẩn thẻ "Nhập thành phẩm N/A" đến khi có kho; cột "Nhập" trong bảng sản phẩm vẫn giữ.
  - Màn phụ: chữ xám, xanh lá đậm hơn; ô chọn, ô số lượng cùng một kiểu, không thò khỏi tấm. Mọi chữ trên 14 màn, tấm đã đo đạt tương phản 4,5 (chữ to 3).
  - Dấu chấm hàng nghìn ở mọi ô tiền còn lại: sửa đơn, điều chỉnh, cước, giá vốn, chi phí đơn, chi phí tháng, đối chiếu, nợ đầu kỳ, cài đặt.
  - Kiểm trên `1481792`: đủ 48 bộ (trình duyệt và logic) đạt. Hai bài mới: `scripts/thu_trinh_duyet_o_tien.cjs` 150/150 (17 loại ghi, có trừ cọc và hoàn tiền; 40 lệnh gửi máy chủ giống hệt bản `e80de0e` từng ký tự, trừ mã và giờ), `scripts/thu_trinh_duyet_mau_chu.cjs` 74/74.
- **Chưa làm:** chế độ tối, chấm màu nhóm, nhãn Im lặng.
- **Điểm quay lại:** `e80de0e`.

#### 22/12/2026, Sửa 6 lỗi Codex soát `3f8d9da..e80de0e` (cùng nhánh; vẫn chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách tính, cách ghi tiền)

- **Quy tắc mới, giữ cho mọi việc sau này:** phản hồi có thể về ngược thứ tự. Mỗi lần gửi xin số lúc bắt đầu (`begin()`), trước khi báo thì hỏi `settle()`. Kết quả của lần làm trước không bao giờ thay lời báo của lần làm sau. Hai ngoại lệ cố ý:
  - Việc chỉ xong được một lần (giao đơn, duyệt): lần nào ghi được thì báo ghi được, dù lần kia bắt đầu sau và bị từ chối vì việc đã xong.
  - Lời "chưa rõ" của lần đối chiếu, sửa đơn, điều chỉnh trước vẫn ở lại, vì máy chủ có thể đã ghi cả hai lần.
- **Từng lỗi (mỗi lỗi một commit, bài thử trượt trên `56b7bb4`):**
  1. (nặng, `4e15589`) Giao đơn, duyệt: lần đầu hỏng về muộn không còn xóa lời báo thành công của lần sau. Áp dụng luôn cho ô ghi tiền, liên hệ, lưu đơn. Việc khác của cùng khách về muộn thì báo thêm trên thanh, không đè lời báo mới trong hồ sơ.
  2. (nặng, `61fdfbb`) Đối chiếu số dư: báo theo lần mới nhất. Bản cũ sai ở cả hai thứ tự tải xong.
  3. (nặng, `08d3e56`) Sửa đơn không được: nút Lưu khóa tới khi tải lại xong (được hay hỏng), trong lúc đó vẫn gõ và đóng tấm được.
  4. (nặng, `9f4d9a3`) Lần ghi cũ đã bị từ chối mà tải lại hỏng: báo "đã bị từ chối", không báo "Đã ghi". Gồm khoản trả, cọc, trừ cọc, hoàn tiền, trả hàng, hủy giao. Giao thiếu, giao nhầm, đổi giá, sửa ghi sai: thêm câu riêng cùng quy tắc.
  5. (`967a9c6`) Chỉ nói "đã tải lại" khi tải lại được thật; không được thì nhắc đúng khoản chưa rõ. Gồm ô tiền, tấm đơn, chi phí tháng, nợ đầu kỳ, đơn bị người khác sửa.
  6. (`cd40d7a`) Mới cuộn một chút thì thanh báo đẩy cả màn xuống, không che nút đầu trang. Máy tính, Nhập đơn: thanh chỉ nằm trên cột soạn đơn; đang cuộn giữa màn thì cột tổng tiền và nút Lưu đứng yên.
- **Còn lại của lỗi 6:** ở ngay đầu trang (cuộn ít hơn chiều cao thanh), cả màn vẫn lùi xuống theo thanh, gồm cột phải của Nhập đơn. Chọn như vậy vì nếu không lùi thì thanh che nút đầu trang.
- **Kiểm trên `cd40d7a`:** đủ 48 bộ (trình duyệt và logic) đạt. `scripts/thu_trinh_duyet_phan_hoi_ve_muon.cjs` 467/467 (thêm mục T1 đến T6). 52 lệnh gửi máy chủ của các loại ghi giống hệt bản `56b7bb4` từng ký tự (trừ mã và giờ). `vi.js` chỉ thêm 2 câu.
- **Chưa kiểm:** điều chỉnh khác (giao thiếu, giao nhầm, đổi giá, sửa ghi sai) đọc lại lần ghi cũ bị từ chối chưa có bài thử riêng; iPhone thật; bản thử (chưa triển khai).
- **Điểm quay lại:** `56b7bb4`.

#### 22/12/2026, Sửa lỗi Codex soát `e80de0e..8083164` (4 nặng, 2 nhẹ; cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách tính, cách ghi tiền)

- **Quy tắc ô tiền, giữ cho mọi việc sau này:** ô có chữ mà không ra số nguyên đồng thì không bao giờ được hiểu là ô trống hay số 0. Chữ giữ nguyên trong ô, báo ngay dưới ô, chặn lưu tới khi sửa. Mọi chỗ ghi tiền mới phải gọi `moneyStop()` trước khi gửi; mọi chỗ đọc ô tiền vào bộ nhớ phải bỏ qua ô đang sai (`moneyBad()`). Ô trống thật giữ nghĩa cũ (trả ngay để trống là trả đủ).
- **Quy tắc lời báo, THAY quy tắc `begin()`/`settle()` ở mục trên:** không so lần nào thắng lần nào nữa. Mỗi lần gửi (`sent()`) có đúng một lời báo, ghi giờ gửi, xếp theo lúc bắt đầu.
  - Chỉ kết quả của cùng mã lần ghi mới thay nhau (gửi lại y nguyên). Khác mã, hoặc loại ghi không có mã, thì luôn là dòng riêng.
  - Lần cũ mà đơn đó (hoặc số dư khách đó) đã có lần gửi sau: "đã ghi" chỉ còn nói lúc mấy giờ đã ghi việc gì và mời xem lại hồ sơ; "chưa ghi được", "chưa rõ" giữ nguyên câu và thêm lời mời xem lại.
  - Hồ sơ và màn Hôm nay chỉ có một chỗ báo: lời "chưa rõ", hoặc lời người dùng chưa kịp thấy, khi phải nhường chỗ thì chuyển lên thanh, không mất.
- **Hệ quả đã biết:** làm hỏng rồi làm lại được thì trên thanh có thể còn dòng "chưa ghi được" của lần đầu, kèm câu "Sau đó đã có lần làm khác". Trước đây dòng đó bị xóa. Kỳ vọng của bài thử S5, T1, T2, T3 đổi theo.
- **Từng lỗi (mỗi lỗi một commit, bài thử đều trượt trên `8083164`):**
  1. (nặng, sai tiền, `f758c81`) Dán "200,000", "200.000,00", "200000 VND", "200.00", "1.5" vào ô trả ngay thì app ghi trả đủ cả đơn; đơn giá thành 0; cước thành trống. Nay chặn ở mọi ô tiền của mọi màn.
  2. (nặng, 3 ca, `6829474`) Giao, đưa về, giao lại bị từ chối; Khớp, Lệch, Khớp bị từ chối; hai chi phí khác nhau cùng đơn. Lời chi phí trên thanh nêu thêm số tiền của khoản.
  3. (nhẹ, `4e46e67`) Backspace, Delete ngay cạnh dấu chấm xóa được chữ số.
  4. (nhẹ, `90e6df9`) Đóng thanh báo chỉ cuộn trả phần app đã tự cuộn bù.
- **Kiểm trên `90e6df9`:** đủ 48 bộ (trình duyệt và logic) đạt, trong đó `scripts/thu_trinh_duyet_o_tien.cjs` 668/668, `scripts/thu_trinh_duyet_phan_hoi_ve_muon.cjs` 557/557. 52 lệnh gửi máy chủ với số hợp lệ giống hệt `8083164` từng ký tự (trừ mã và giờ). `vi.js` chỉ thêm 10 câu.
- **Sau đó** sửa thêm một chỗ hiển thị (giờ bị in hai lần trong một dòng), chạy lại ba bộ có thanh báo.
- **Chưa kiểm:** iPhone, Android thật (dán bằng menu của máy, bàn phím gợi ý số).
- **Để ý, có từ trước, chưa sửa:** giao đơn mà mất kết nối giữa chừng thì câu báo là "Chưa ghi được đã giao: Có lỗi chưa rõ nguyên nhân", trong khi máy chủ có thể đã ghi.
- **Điểm quay lại:** `8083164`.

#### 22/12/2026, Báo cáo: "Chọn ngày" (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách tính, cách ghi tiền)

- **Chủ yêu cầu (22/12/2026, gõ ở phiên soát):** "phần báo cáo cho tôi check cả ngày/tháng/năm nữa nhé", "có phần để tìm", "hiện lịch từ ngày/tháng năm nào đến ngày tháng năm nào".
- **Đã làm (`46083cd`):** thêm nút thứ sáu "Chọn ngày" với hai ô lịch "Từ ngày", "Đến ngày". Tính cả ngày đầu và ngày cuối. Mọi khối (đã giao, danh sách đơn, xếp hạng, cước, lãi lỗ các đơn, đơn hủy và hoàn, giá vốn điều chỉnh) theo đúng khoảng, dùng lại các hàm đang có. Năm nút cũ giữ nguyên.
- **Ngày trống, năm ngoài 2000–2100, hoặc từ ngày sau đến ngày:** báo rõ và không hiện số nào.
- **"Lãi theo tháng" khi tự chọn khoảng:** luôn lấy trọn các tháng có trong khoảng (chi phí chung và số đã chốt đều là của cả tháng). Tháng bị cắt ghi "số cả tháng", đầu khối có câu nói rõ không phải số của riêng khoảng đã chọn.
- **Hiển thị:** khoảng tới 7 ngày hiện sẵn từng đơn như nút Tuần; dài hơn thì mỗi ngày một dòng, bấm mới mở. Khoảng đã chọn chỉ nhớ tới khi tải lại trang.
- **Kiểm trên `46083cd`:** đủ 49 bộ (trình duyệt và logic) đạt. Bài mới `scripts/thu_trinh_duyet_bao_cao_khoang_ngay.cjs` 56/56: số đơn, tiền hàng, cước, lãi của khoảng cắt giữa hai tháng bằng tổng các ngày xem bằng nút Ngày và bằng tổng tính thẳng từ dữ liệu gốc; khoảng đúng một tháng ra y như nút Tháng. `vi.js` chỉ thêm 11 câu.
- **Chưa kiểm:** ô lịch trên iPhone, Android thật.
- **Để ý, có từ trước (đã sửa, xem dòng dưới):** ở nút Ngày và Tuần, khối "Lãi theo tháng" ghi tên tháng nhưng chỉ cộng đơn của ngày hoặc tuần đó, rồi vẫn trừ chi phí chung của cả tháng, nên "Lãi/lỗ thực" có thể ra âm sai lệch. Tháng đã chốt thì không bị (hiện số đã chốt).
- **Quyết định (22/12/2026, chủ: "Đồng ý sửa", gõ ở phiên soát), làm ở `e28b5c3`:** khối "Lãi theo tháng" luôn hiện số trọn tháng ở mọi kỳ. Nút Ngày, Tuần ghi "số cả tháng" và có câu nói rõ; tuần vắt qua hai tháng thì hiện cả hai. Tháng, Quý, Năm, Chọn ngày giữ nguyên số. Bài thử thêm 48 mục (104/104); cùng bài đó trên `bcb0696` trượt 30 mục. Đủ 49 bộ đạt trên `e28b5c3`. `vi.js` thêm 2 câu.
- **Điểm quay lại:** `7b58081` (trước Chọn ngày), `bcb0696` (trước khi sửa nút Ngày, Tuần).

#### 22/12/2026, Sửa 6 lỗi Codex soát `8083164..a073733` (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách tính, cách ghi tiền)

- **Lỗi 1 (`0bafc20`):** bôi đen riêng dấu chấm trong ô tiền rồi cắt hoặc xóa thì số không đổi. Chỉ xóa chữ số bên cạnh khi con trỏ không bôi đen gì.
- **Lỗi 2 (`c0466c0`), thành quy tắc chung:** lần ghi **chưa rõ** (mất mạng, 502, 503, 504) thì máy chủ có thể đã ghi, nên không nơi nào được báo "Chưa lưu được", "Chưa ghi được", "Thử lại". App báo ngay "Chưa rõ… kiểm tra lại trước khi ghi lại" rồi tải lại số liệu. Áp dụng cho duyệt và từ chối, nút Đã giao (Hôm nay và hồ sơ), đối chiếu số dư, nhắc, hẹn ngày, phản hồi, chốt và mở lại tháng, đối chiếu tuần, cài đặt, thêm khách. Trong code: chỗ bắt lỗi của một lần ghi lấy câu báo qua `failText`. Máy chủ từ chối chắc chắn thì vẫn báo câu cũ. Các ô ghi tiền, lưu đơn, sửa đơn, nợ đầu kỳ đã đúng từ trước, không đổi.
- **Lỗi 3 (`5f66ef4`):** ô chi phí đang khóa hiện đúng số đã gửi.
- **Lỗi 4 (`d41fc56`):** đơn mới thì ô thêm chi phí trống, không mang chữ của đơn trước và không bị chữ đó chặn lưu.
- **Lỗi 5 (`f5fd324`):** xóa cả hai ngày rồi bấm lại "Chọn ngày": không lỗi, vẫn nhắc chọn đủ ngày.
- **Lỗi 6 (`64cbab7`):** thanh báo hiện lúc ở đầu trang, cuộn xuống rồi bấm Đã xem thì nội dung đang xem đứng yên.
- **Kiểm trên `c0466c0`:** đủ 49 bộ đạt. Mỗi lỗi có bài thử trượt trên mã cũ (app như `a073733`), đạt trên mã mới: lỗi 1 và 4 ở `thu_trinh_duyet_nhap_don_gon.cjs` (138/138), lỗi 5 ở `thu_trinh_duyet_bao_cao_khoang_ngay.cjs` (108/108), lỗi 2, 3, 6 là X2, X3, X6 ở `thu_trinh_duyet_phan_hoi_ve_muon.cjs` (867/867; riêng X2 222/222, mã cũ 115/222). `vi.js` không đổi. Lệnh gửi lên máy chủ khi lưu đơn và ở các ô tiền giống hệt bản `8083164` (40 lệnh).
- **Chưa kiểm:** iPhone, Android thật.
- **Để ý, có từ trước (đã làm, xem mục dưới):** gõ chi phí ở màn Nhập đơn mà chưa bấm Thêm rồi lưu đơn thì khoản đó không được ghi và app không nhắc.
- **Điểm quay lại:** `a073733`.

#### 22/12/2026, Nhập đơn: gõ chi phí là lãi đổi ngay, có lời nhắc trước khi lưu (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách ghi tiền)

- **Quyết định (22/12/2026, chủ gõ ở phiên soát):** "Khi A điền chi phí thì phần tính sẽ tự động update lãi lỗ luôn chứ em", rồi "Ok đơn mới để như em nói đi, có lời nhắc cho cẩn thận em ạ".
- **Đã làm (`ba1d214`):** ở đơn mới, số tiền đang gõ ở ô chi phí được trừ vào lãi ngay, chưa cần bấm "Thêm chi phí" (giống đơn đã lưu). Bấm "Thêm chi phí" thì khoản vào danh sách, không trừ hai lần. Số sai, số 0, số âm thì không tính vào lãi.
- **Lời nhắc:** bấm Lưu mà còn khoản chưa bấm Thêm thì app nêu loại, số tiền, ghi chú và hỏi, chưa gửi gì lên máy chủ. "Ghi kèm và lưu đơn" thì thêm khoản đó vào danh sách của đơn rồi lưu; "Quay lại sửa" thì về ô chi phí. Không muốn ghi khoản đó thì quay lại xóa ô. Số sai hoặc loại "Khác" thiếu ghi chú thì báo như khi bấm Thêm và chưa lưu.
- **Không ghi trùng:** bấm đúp nút Lưu không tính là đồng ý; bấm đúp nút đồng ý chỉ ra một đơn. Lần lưu bị từ chối thì khoản đã nằm trong danh sách, lưu lại chỉ ghi một lần. Lần lưu chưa rõ thì nút Lưu khóa như cũ.
- **Kiểm trên `ba1d214`:** đủ 49 bộ đạt. Bài mới là phần K trong `thu_trinh_duyet_nhap_don_gon.cjs` (190/190, trên `7da4dfa` trượt 24 mục). Lệnh gửi khi lưu đơn và ở các ô tiền giống hệt bản `8083164`. `vi.js` chỉ thêm 3 câu.
- **Chưa kiểm:** iPhone, Android thật.
- **Điểm quay lại:** `7da4dfa`.

#### 23/12/2026, Sửa 7 lỗi Codex soát `a073733..dbd7a88` (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách ghi tiền ở máy chủ)

- **Gốc chung của hai lỗi nặng:** đơn đang nhập giữ số cũ khi Cài đặt hay hồ sơ khách đã đổi. Có từ trước đợt giao diện, và không cần mất mạng cũng gặp.
- **Lỗi 1 (nặng, sai tiền, `e026dbc`):** trả ngay để nguyên số điền sẵn thì ghi thu đúng số **đang hiện trên màn**, không lấy tổng máy chủ. Tổng máy chủ khác thì phần lệch để lại công nợ và báo lệch tổng như cũ. Tỉ lệ thu thêm đổi trong lúc nhập đơn thì lần bấm Lưu đầu chỉ báo tổng cũ, tổng mới, chưa gửi gì; bấm Lưu lần nữa là đồng ý.
- **Lỗi 2 (nặng, sai lãi, `1a935e6`):** tải lại số liệu thì giá vốn trong đơn đang nhập theo số mới, trừ dòng chủ tự sửa. Ô đang gõ, giá bán, chi phí, ghi chú giữ nguyên. Khi lưu chỉ gửi giá vốn của dòng chủ tự sửa giá vốn hoặc ghi chú. Trước đây giá vốn cũ bị ghi thành giá vốn riêng của khách, sai cả đơn sau của khách đó.
- **Lỗi 3 (`ca8dd8a`):** Chi phí tháng, Đối chiếu tuần: đọc số liệu hỏng có chỗ báo riêng, không xóa và không nối "thử lại" vào lời báo chưa rõ của lần ghi. Chỉ lượt đọc mới nhất được đổi số.
- **Lỗi 4 (`07ce1a8`):** đối chiếu số dư chưa rõ thì khóa nút tới khi tải lại xong.
- **Lỗi 5 (`7911227`):** nút Lưu đơn mở lại khi lần nhắc khách vừa xong.
- **Lỗi 7 (`3832745`):** số quá 9.007.199.254.740.991 thì báo tại ô, không đọc lệch, không gửi; áp dụng cho mọi ô tiền.
- **Lỗi 8 (`39d73a0`):** nút "Ghi kèm và lưu đơn" khóa thấy rõ 600 ms đầu rồi tự mở, vẫn chống bấm đúp.
- **Lỗi 6:** chưa sửa, ghi ở "Việc để làm sau".
- **Kiểm trên `39d73a0`:** đủ 50 bộ đạt. Bài mới `scripts/thu_trinh_duyet_don_dang_nhap.cjs` 153/153, mỗi lỗi một mục (L1 đến L8, không có L6), mục nào cũng trượt trên `dbd7a88`. Khi số liệu nền không đổi, 40 lệnh gửi khi lưu đơn và ở các ô tiền giống hệt `dbd7a88`. `vi.js` chỉ thêm 2 câu.
- **Chưa kiểm:** iPhone, Android thật; các ca trên với máy chủ thật.
- **Đơn đã lưu trước khi sửa:** nếu từng đổi giá vốn trong lúc đang nhập dở một đơn thì khách đó có thể đang có giá vốn riêng ngoài ý muốn. Chưa kiểm dữ liệu thật.
- **Điểm quay lại:** `dbd7a88`.

#### 23/12/2026, Sửa 6 lỗi Codex soát `dbd7a88..06f4f03` (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách ghi tiền ở máy chủ)

- **Lỗi 1 và 2 (nặng, sai lãi, chung gốc, `882b20a`):** giá vốn chủ sửa và ghi chú nay so với số máy chủ **vừa điền cho đúng dòng đó** (app đọc lại ngay sau khi thêm dòng hàng), không so với số app đang có. Chỉ sửa ghi chú thì giữ đúng giá vốn máy chủ điền. Đọc lại không được thì dừng ở bước giá vốn, đơn còn là nháp, báo rõ đã ghi gì; không đoán. Đơn không sửa giá vốn, ghi chú thì không đọc thêm.
- **Lỗi 3 (nặng, sai tiền, `262fdbc`):** số trả ngay gửi đi luôn bằng số đang hiện trong ô lúc bấm Lưu. Ô còn số cũ (con trỏ đang nằm trong ô), hoặc bị xóa trống, thì lần bấm Lưu đó chỉ điền lại và báo, chưa gửi. Báo tổng đổi thì so với lần hiện gần nhất.
- **Lỗi 4 (nặng, `c28cb9c`):** sửa giá vốn về đúng số tự điền thì coi như chưa sửa. Đổi khách thì ghi chú của khách cũ không đi theo; giá vốn chủ sửa khác thật thì vẫn đi theo dòng hàng.
- **Lỗi 5 (nặng, `0a7f13c`):** Chi phí tháng: rời màn lúc đang gửi thì lần thêm giữ nguyên mã lần ghi; 502, 503, 504, mất mạng luôn là "chưa rõ", không bảo thử lại. Kết quả về lúc ở màn khác thì lên thanh báo, ghi rõ tháng; quay lại thì ô thêm khóa với đúng nội dung đó để gửi lại. Áp dụng cả cho Chốt tháng, Mở lại tháng. Quyết định 19/12/2026 (rời màn như bấm Đóng) nay chỉ còn áp dụng khi người dùng **đã thấy** lời chưa rõ rồi mới rời; lời đó chuyển lên thanh, không mất.
- **Lỗi 6 (nhẹ, `706246f`):** tải lại số liệu không thay chữ, không mất vùng bôi đen của ô đang có con trỏ; rời ô mà không sửa thì ô mới hiện số mới.
- **Lỗi 7:** chưa sửa, ghi ở "Việc để làm sau".
- **Bài thử:** `scripts/thu_trinh_duyet_don_dang_nhap.cjs` thêm G1 đến G6 (mục nào cũng trượt trên `06f4f03`) và XT: 40 ca xáo trộn có hạt giống, bài thử tự nhớ việc người dùng đã làm rồi so với những gì máy chủ giả nhận được. Trên `06f4f03` XT trượt 13 mục (số thu, giá vốn, ghi chú); bản mới đạt.
- **Kiểm trên `9ba51d4`:** đủ 50 bộ đạt, 0 trượt (bộ đơn đang nhập 613/613, phản hồi về muộn 867/867). `logic.js`, `supabase/` không đổi; `vi.js` chỉ thêm câu. Khi số liệu nền không đổi, lệnh gửi khi lưu đơn và ở các ô tiền giống hệt `06f4f03`.
- **Chưa kiểm:** iPhone, Android thật; máy chủ thật. Còn một khe rất hẹp chưa chặn được ở app: chủ chỉ sửa ghi chú, và giá vốn sản phẩm đổi đúng trong khoảnh khắc giữa lúc máy chủ điền giá vốn và lúc app ghi ghi chú, thì giá vốn vừa điền thành giá vốn riêng của khách. Chặn hẳn phải sửa ở máy chủ.
- **Điểm quay lại:** `06f4f03`.

#### 23/12/2026, Sửa 7 lỗi Codex soát `06f4f03..7b50231` (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách ghi tiền ở máy chủ)

- **Lỗi 1 (`2f564ef`):** đang hiện lời nhắc chi phí mà xóa trống ô trả ngay rồi bấm "Ghi kèm và lưu đơn": chưa gửi gì, báo, chờ bấm lại. Ô trả ngay bị xóa trống thì mọi lần vẽ lại đơn (thêm chi phí, đổi số lượng, sang màn khác) đều để trống, chỉ khi bấm Lưu mới báo và điền lại.
- **Lỗi 2 (`b57578e`):** số liệu Chi phí tháng đọc trước lần ghi gần nhất thì coi là cũ: không hiện, không cho chốt tới khi đọc lại được. Đang hỏi "Bấm lần nữa để chốt" mà số vừa cũ đi thì hỏi lại từ đầu.
- **Lỗi 3 (`6fc220f`):** sản phẩm có giá vốn mà app đọc về thiếu dòng thì dừng ở bước giá vốn và báo. Sản phẩm chưa có giá vốn (hoặc ô giá vốn đang trống) mà gõ ghi chú thì báo cần giá vốn trước khi tạo đơn, không tự điền số.
- **Lỗi 4 (`fc68e4d`):** chỉ sửa giá vốn thì giữ ghi chú đang có trên máy chủ; ô ghi chú trên màn cũng theo ghi chú mới khi tải lại.
- **Lỗi 5 (`a00f860`):** xóa trống giá vốn rồi đổi khách thì lấy giá vốn của khách mới.
- **Lỗi 6 (`91a5808`):** đóng ô thêm chi phí tháng chỉ bỏ lời báo của đúng lần thêm đó; lời báo chưa rõ của Chốt tháng, Mở lại tháng còn nguyên.
- **Lỗi 7 (`d8b2fe1`):** đã rời phiên thì `reloadAll` không trả kết quả nữa, mọi việc nối sau dừng tại đó. Rà cùng kiểu thấy thêm ẩn sản phẩm, đối chiếu tuần, nợ đầu kỳ cũng lỗi như vậy, đã hết.
- **Tự rà cùng gốc lỗi 2 (`295db9f`):** khoản thu về muộn lúc đang mở Đối chiếu tuần hoặc Nợ đầu kỳ thì hai màn này giữ số cũ (chênh lệch sai, nút Bỏ khoản vẫn hiện). Nay tự đọc lại, giữ những gì đang gõ.
- **Bài thử:** `scripts/thu_trinh_duyet_don_dang_nhap.cjs` thêm H1 đến H7 và R1; mục nào cũng trượt trên `7b50231`, đạt trên bản mới.
- **Điểm quay lại:** `7b50231`.

#### 24/12/2026, Giữ lời báo của lần lưu ở Đối chiếu tuần và Cài đặt khi rời màn (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách ghi tiền)

- **Quyết định (23/12/2026, chủ gõ ở phiên soát):** "Sửa luôn", trả lời câu có sửa luôn hai màn này trong đợt này không.
- **Đã làm (`b73688d`):** lần lưu chưa rõ mà rời màn, đổi tuần, hoặc lưu phần khác trong Cài đặt thì lời báo lên thanh, ghi rõ tuần nào hoặc phần nào, ở đó tới khi bấm "Đã xem". "Đã lưu", "Chưa lưu được" về lúc đã rời màn cũng báo trên thanh. Đổi tuần lúc đang lưu thì số đang nhập ở tuần đang mở còn nguyên. Làm cùng cách với commit `ad426fc` của nhánh kho (cùng câu `late.whoRecon`); khi gộp hai nhánh thì `submitRecon` vẫn cần ghép tay.
- **Bài thử:** mục M8 trong `scripts/thu_trinh_duyet_don_dang_nhap.cjs` 94/94, trên bản trước trượt 38 mục.
- **Điểm quay lại:** `1f53d7d`.

#### 24/12/2026, Ô "Dán phiếu" ở màn Nhập đơn (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`, cách ghi tiền)

- **Quyết định (23/12/2026, chủ gõ ở phiên soát):** "ok cách 1 rồi đến cách 2 đúng không em". Anh báo đơn qua Claude, Claude soạn phiếu chữ, anh chép và dán vào app, app điền sẵn, anh xem rồi tự bấm Lưu đơn.
- **Đã làm:** nút "Dán phiếu" cạnh "Tìm đơn"; dán, bấm "Điền vào đơn". App chỉ điền ô như gõ tay, không gửi gì, không tự lưu; lưu vẫn qua nút Lưu đơn với mọi chốt cũ, kể cả nghi trùng.
- **Không đoán:** khách không khớp đúng một người thì để trống; sản phẩm, đơn vị, số không rõ thì không điền dòng đó. Chữ app không hiểu đều hiện nguyên dòng. Hạn trả, tổng tiền khác số app tính thì báo cả hai số. Còn chỗ chưa xong thì có nhắc cạnh nút Lưu đơn, nhưng không chặn lưu.
- **Đang nhập dở thì hỏi trước khi thay.** Trả ngay, tiền thu, chi phí của đơn không nhận từ phiếu.
- **App chưa có ô, không tự thêm:** ghi chú của đơn (chỉ hiện, không lưu), hạn trả (app tự tính), số cước khi khách chịu.
- **Mẫu phiếu và ba ví dụ:** `docs/mau-phieu.md` (dữ liệu giả). Bài thử dán đúng ba ví dụ này.
- **Bài thử:** `scripts/thu_trinh_duyet_dan_phieu.cjs`, có các ca cố tình ghi sai và ca so lệnh gửi của gõ tay với dán phiếu.
- **Điểm quay lại:** `5c95a8b`.

#### 24/12/2026, Sửa lỗi Codex soát `7b50231..5c95a8b` (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`)

- **N1 (`d86d0d1`):** bấm chốt tháng lần cuối thì app đọc lại số liệu ngay trước lệnh chốt. Số khác số đang hiện, hoặc không đọc được, thì chưa chốt, báo rõ và hỏi lại từ đầu. Số đổi đúng lúc lệnh chốt chạy (app không chặn được nếu không đổi máy chủ) thì báo số đã lưu khác số vừa xem.
- **N2 (`c2e46f5`):** lời báo sau khi lưu đối chiếu tuần tính từ chính dòng máy chủ vừa ghi. Trả về thiếu cột thì không nói "khớp".
- **N3 (`7afc421`):** Cài đặt, lần Lưu có nhiều lệnh ghi (giá vốn và lãi tối thiểu, nhóm khách, tên sản phẩm, loại chi phí chung) mà hỏng giữa chừng thì nêu phần đã ghi, phần chưa hoặc chưa rõ, phần chưa làm, và tải lại số.
- **L1, L3 (`3f5c53b`):** dữ liệu chung tải xong thì danh sách khoản thu ở Đối chiếu tuần vẽ lại, chữ đang gõ còn nguyên; đã lưu mà lượt đọc lại hỏng thì vẫn hiện lời đã lưu.
- **Điểm mù H3, H4 (`95f5871`):** phản hồi giá vốn thiếu trường ghi chú thì coi là chưa đọc được.
- **L2:** để sau, ghi ở "Việc để làm sau".
- **Bài thử:** `scripts/thu_trinh_duyet_don_dang_nhap.cjs` thêm N1 đến N5, có ca máy chủ ghi xong sau khi app đã nhận 504 và đã đọc lại, và ca chỉ ghi được một phần; mục nào cũng trượt trên bản trước.
- **Điểm quay lại:** `438455e`.

#### 24/12/2026, Sửa lỗi Codex soát Dán phiếu `5c95a8b..438455e` (cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`)

- **Lỗi 1, 7 (`9d0f82a`):** giá bán của phiếu nằm trên chính dòng hàng đó. Xóa dòng rồi thêm lại bằng tay là dòng mới, không dính giá, giá vốn của phiếu. Ô nào chủ đã sửa tay thì thôi theo phiếu. Chọn khách trước hay sau khi dán đều ra cùng nguồn giá. Hai lỗi nằm cùng một hàm nên chung một commit.
- **Lỗi 2 (`55d718a`):** giá vốn ghi trong phiếu được giữ, kể cả khi lúc dán nó bằng số app đang có rồi số nền đổi. Lúc lưu vẫn so với số máy chủ vừa điền, bằng nhau thì không ghi thêm dòng giá vốn.
- **Lỗi 3 (`de6fd46`):** mã, tên, số điện thoại được xét trên mọi khách. Mâu thuẫn, hoặc khớp hơn một khách, thì không tự chọn.
- **Lỗi 4 (`2c13e9e`):** có mục nằm trên tiêu đề, có hai tiêu đề, hoặc dòng khách nằm giữa hai dòng hàng thì dừng, không điền gì. Trường hợp khách nằm giữa hai dòng hàng là em thêm, vì hai phiếu không tiêu đề cũng bị gộp y như vậy.
- **Lỗi 5 (`82402dc`):** đơn đã gửi mà chưa rõ kết quả thì khối phiếu không ghi "chưa lưu", không bảo bấm Lưu đơn. Dán phiếu khác lúc đó thì câu hỏi nói rõ đơn trước chưa rõ kết quả.
- **Lỗi 6 (`596e682`):** "Đã xem, ẩn đi" chỉ ẩn những điều đang hiện, có lệch mới thì hiện lại.
- **Bài thử:** `scripts/thu_trinh_duyet_dan_phieu.cjs` thêm L1 đến L7, mục nào cũng trượt trên bản trước. L7 so lệnh lưu của hai đường nhập (phiếu có sẵn khách, chọn khách sau khi dán), phải giống hệt trừ mã ngẫu nhiên. `docs/mau-phieu.md` cập nhật cách ghi.
- **Điểm quay lại:** `6a36bf8`.

#### 24/12/2026, Sửa lỗi soát `438455e..2a2a7d6` (Antigravity; cùng nhánh; chưa gộp, không triển khai, không đổi bảng, quyền, `logic.js`)

- **Lỗi 1 (`40bcd84`):** bấm chốt, số vừa đổi mà tải lại dữ liệu cũng hỏng thì vẫn báo "Chưa chốt", không báo "Đã ghi".
- **Lỗi 2 (`43171fd`):** Cài đặt lưu nhiều lệnh, chưa rõ giữa chừng mà tải lại cũng hỏng thì thanh lỗi vẫn nêu phần đã ghi, phần chưa rõ, phần chưa làm.
- **Lỗi 3 (`d5986fe`):** Đối chiếu tuần, dữ liệu chung tải lại thì tổng tiền theo app cũng đọc lại. Trong lúc đọc, nút Lưu khóa, chữ đang gõ còn nguyên.
- **Lỗi 4, 5:** để sau, ghi ở "Việc để làm sau".
- **Bài thử:** `scripts/thu_trinh_duyet_don_dang_nhap.cjs` thêm N6, N7, N8, mục nào cũng trượt trên bản trước.
- **Điểm quay lại:** `2a2a7d6`.

#### 24/12/2026, Màn Khách hàng tách hai danh sách "Đã mua" và "Tiềm năng" (chủ yêu cầu)

- **Chủ nói (24/12/2026):** khách tiềm năng đang nằm lẫn trong phần khách mua hàng, hiện nhiều ký tự rối mắt. Gom họ vào một danh sách riêng, mục tiêu chỉ để gọi điện chăm sóc và bán hàng; khi nào họ mua, tạo đơn mới thì hiện ở phần khách đã mua.
- **Cách xếp:** theo dữ liệu, không sửa dữ liệu, không đổi trạng thái khách, không đổi máy chủ. Có đơn chưa hủy là "Đã mua". Chưa có đơn mà có nợ, nợ đầu kỳ, tiền trả trước, cọc hay khoản thu cũng ở "Đã mua", để không giấu tiền. Còn lại là "Tiềm năng". Tạo đơn đầu tiên xong thì tự sang; đơn duy nhất bị hủy mà không còn tiền nào thì về lại.
- **Danh sách Tiềm năng:** tên, nhóm, số điện thoại bấm gọi được, lần liên hệ gần nhất, ngày hẹn gọi lại; nút Phản hồi, Hẹn gọi, Tạo đơn. Đến hẹn gọi đứng trước, rồi chưa gọi lần nào, rồi hẹn ngày sau, rồi đã gọi lâu nhất; báo không mua và đã ngừng ở cuối. Lời báo sau khi lưu nằm ngay trên danh sách.
- **Tìm kiếm** hiện cả hai bên, mỗi bên một tiêu đề. Ô chọn khách khi nhập đơn, dán phiếu, kiểm trùng vẫn đủ mọi khách. Màn Hôm nay không đổi.
- **Hồ sơ khách chưa mua** bỏ các dòng về mua hàng.
- Đang nhập dở đơn khác mà bấm Tạo đơn trong danh sách thì mở hồ sơ, không để mất đơn đang nhập.
- **Bài thử:** `scripts/thu_trinh_duyet_khach_tiem_nang.cjs`. **Điểm quay lại:** `31c2d72`.

#### 24/12/2026, Link Facebook, khu vực, ghi chú của khách (chủ yêu cầu)

- **Chủ nói (24/12/2026):** trong bảng khách của chủ có link Facebook để tìm hiểu khách khi cần; app cũng cần có, trình bày dễ nhìn.
- **Cách làm:** đọc từ cột đã có sẵn ở bảng khách (`other_contact`, `area`, `note`), không thêm cột, không đổi quyền. Danh sách Tiềm năng và hồ sơ mọi khách có nút "Facebook" cạnh số điện thoại, mở tab mới; không hiện nguyên đường link. Thẻ Tiềm năng có thêm khu vực và một dòng ghi chú; hồ sơ hiện đủ.
- **Chỉ thành nút** khi là địa chỉ https của facebook.com, fb.com, m.me (kể cả tên miền con). Chữ khác hiện dạng chữ, không bấm được.
- **Sửa trong hồ sơ:** chủ và bán hàng (theo quyền máy chủ đang có). Chỉ gửi ô đã đổi. Nơi khác vừa sửa thì báo nội dung mới, không đè.
- **Chưa làm, chờ chủ duyệt:** đưa link, khu vực, ghi chú thật từ bảng của chủ vào app.
- **Bài thử:** `scripts/thu_trinh_duyet_thong_tin_khach.cjs`. **Điểm quay lại:** `95c07f1`.

#### 24/12/2026, Lịch sử trao đổi với khách (chủ yêu cầu)

- **Chủ nói (24/12/2026):** mỗi khách cần có phần ghi lịch sử chat; khách phản hồi ra sao phải được lưu lại hết để tiện trao đổi sau này. Dữ liệu năm 2025 chủ không lưu, cứ để vậy.
- **Cách làm:** dùng bảng lần liên hệ đã có (đã ghi thì không sửa, không xóa), không đổi máy chủ. Hồ sơ mọi khách có mục riêng "Lịch sử trao đổi" thay mục "Lịch sử liên hệ": mới nhất trên cùng, đủ ngày giờ, kênh, lời khách (giữ chỗ xuống dòng), bước tiếp theo, hẹn gọi, hẹn trả, kết quả, lý do, người ghi; hiện 10 lần, bấm xem thêm. Khách tiềm năng thì mục này nằm ngay đầu hồ sơ.
- **Nút "Ghi trao đổi"** trong hồ sơ mở ô Ghi phản hồi có sẵn; chỉ cần chọn kênh và gõ hoặc dán nội dung.
- **Mỗi lần ghi tối đa 1.000 chữ cái** (giới hạn của máy chủ). Trước đây dán dài hơn bị cắt mà không báo; nay báo rõ và giữ nguyên chữ để tách thành hai lần.
- **Dòng thời gian** cũng hiện bước tiếp theo, hẹn gọi, kết quả, lý do, trước đây bị thiếu.
- **Bài thử:** `scripts/thu_trinh_duyet_lich_su_trao_doi.cjs`. **Điểm quay lại:** `9c98609`.

#### 24/12/2026, Tích màu khách tiềm năng, phần máy chủ (chủ duyệt viết, CHƯA chạy lên máy chủ)

- **Chủ nói (24/12/2026):** trong phần khách tiềm năng có phần tích màu: xanh lá là Khách hot A, vàng là Khách hot B, đỏ là Khách khó mua. Chủ duyệt "viết ô màu" sau khi em trình cách làm.
- **Điều luôn phải đúng:** tích màu không đổi trạng thái khách, đơn, tiền, nhóm Đã mua hay Tiềm năng. Chỉ có ba màu hoặc trống. Mọi lần đổi có nhật ký: màu cũ, màu mới, ai đổi.
- **Quyền:** chủ tích được mọi khách; bán hàng tích khách mình phụ trách; kế toán chỉ xem; marketing không thấy bảng khách.
- **Cách lưu:** migration `20261224100000_mau_khach_tiem_nang.sql`, cột `customers.lead_color`. Hàm `customers_guard` chỉ có một bản trong các migration; chép nguyên bản đó, chỉ thêm cột màu vào danh sách ô bán hàng được sửa.
- **Sao lưu:** hàm xuất chép nguyên dòng khách, tệp khôi phục lấy tên cột từ bản sao lưu, `Code.gs` không ghi tên cột nào của bảng khách. Không phải sửa gì. Bản sao lưu cũ vẫn nạp được, màu để trống. Bản sao lưu mới phải nạp vào cơ sở dữ liệu đã chạy migration này. Số so khớp của bảng khách sẽ khác bản cũ vì có thêm cột.
- **Bài thử:** `supabase/tests/mau_khach_tiem_nang_kiem_thu.sql`, 28/28; mọi bài thử máy chủ cũ vẫn đạt. Không thêm vào bộ ngẫu nhiên vì cột này không dính tiền, kho.
- **Điểm quay lại:** `73679ae`.

#### 24/12/2026, Tích màu khách tiềm năng, phần app

- **Tích:** ba nút Hot A (xanh lá), Hot B (vàng), Khó mua (đỏ) ngay trên dòng khách và trong hồ sơ khách tiềm năng. Bấm lại màu đang chọn thì bỏ tích. Kế toán chỉ thấy tên màu. Khách đã mua không hiện màu, màu cũ vẫn lưu.
- **Lọc:** bốn nút Hot A, Hot B, Khó mua, Chưa tích, kèm số khách. Khi tìm kiếm thì bỏ qua lọc màu.
- **Thứ tự gọi:** đến hẹn, hot A, hot B, chưa tích, khó mua; đã báo không mua và đã ngừng ở cuối. Vừa tích xong thì dòng khách đứng yên, đổi tab, lọc, tìm hoặc vào lại màn mới xếp lại, để không bấm nhầm khách khác.
- **Máy chủ chưa có cột màu** thì app vẫn chạy như cũ và ẩn hết phần này, nên đưa app lên trước hay sau migration đều được. Muốn vậy app đọc cả dòng khách thay vì kể tên từng cột.
- **Ba màu này thay cho** gợi ý nhãn Nóng, Ấm, Lạnh. Không tự đổi nhãn cũ trong ghi chú sang màu.
- **Bài thử:** `scripts/thu_trinh_duyet_tich_mau.cjs`. **Điểm quay lại:** `47d1829`.

#### 24/12/2026, Đưa giao diện mới lên BẢN THỬ (chủ DUYỆT)

- **App: ĐÃ LÊN** lúc 18:08 giờ Việt Nam, Worker `hh86-app`, dựng từ `42b3002`: **Version `c7cd1db3`** (`c7cd1db3-ba6d-4c41-89c6-e408c3c2c56e`), mã phiên bản `dc69033d445b6148`, **16/16 tệp khớp**; `config.js` báo `env: thu`, trỏ project chạy thử; màn đăng nhập mở được, dải vàng. Bản chính `hh86-chinh-thuc` vẫn ở Version `0814ba2e`, không đụng.
- **Quay lại app cũ:** Version `8e08bf72` (`8e08bf72-9c9b-4531-a2f8-7b77a25e4999`). Quay lại được riêng app, vì không migration nào chạy kèm.
- **Máy chủ thử: CHƯA chạy migration cột màu.** Khóa quản trị Supabase của phiên này không đủ quyền (403). Vì vậy phần tích màu đang ẩn trên bản thử, các phần khác dùng được.
- **Chủ tự dán** `supabase/ban-chay-thu/o_mau_khach_20261224.sql` vào SQL Editor của project chạy thử. Tệp tự so `customers_guard` với bản trong repo, dừng nếu khác, nếu đã chạy rồi, hoặc nếu dán nhầm vào bản chính (nhận ra nhờ migration `20261221100000` chỉ có ở bản chính). Đã thử cả bốn tình huống trên PostgreSQL 16 tạm. Bản chính không dùng tệp này.
- **Chưa kiểm sau khi đăng nhập:** phiên này không có tài khoản thử, nên tích màu, hai danh sách, Facebook, Lịch sử trao đổi, Dán phiếu trên bản thử chờ chủ bấm thử.

#### 24/12/2026, Sửa 6 lỗi nhẹ do Antigravity soát `2a2a7d6..73679ae` (chỉ trên nhánh, CHƯA đưa lên đâu)

1. `163c2a4`: bốn nút trên thẻ khách tiềm năng chia đều. Trước đó máy 360px lòi 7px, 320px lòi 47px.
2. `6ba9bdc`: ô Facebook, khu vực, ghi chú. Bấm Hủy lúc còn đọc lại thì không báo gì; máy chủ trả thiếu thì báo chưa lưu, giữ chữ đang nhập và thông tin cũ.
3. `6793733`: lần lưu cũ về muộn không đè nội dung mới, app đọc lại từ máy chủ; lời báo muộn nói đủ đã ghi việc gì.
4. `1a17549`: ô không sửa đang là chuỗi rỗng thì vẫn báo Đã lưu. Luật thiếu trường chung không đổi.
5. `5e7a7bf`: nút Facebook trong ghi chú cao 32px trên điện thoại; cột nút rộng 264px khi hồ sơ mở bên cạnh.
6. `60cdf11`: lần liên hệ gần nhất ở danh sách Tiềm năng xếp theo thời gian thật. `logic.js` không đổi, nên màn Hôm nay và Lịch sử trao đổi trong hồ sơ vẫn so theo chữ; chờ chủ cho phép mới sửa.

- **Kết quả thử trên `60cdf11`:** 55/55 bộ, 5935/5935 mục. Bài thử mới của từng mục đều trượt trên mã `4e8adef`.
- **Bản thử** vẫn chạy mã `42b3002`, chưa có 6 sửa này. **Điểm quay lại:** `4e8adef`.

#### 24/12/2026, Đưa 6 chỗ sửa lên BẢN THỬ (chủ DUYỆT "Duyệt lên bản thử")

- **App: ĐÃ LÊN** lúc 18:48 giờ Việt Nam, Worker `hh86-app`, dựng từ `60cdf11`: **Version `9cb62278`** (`9cb62278-7a40-4994-a448-95be73f79a69`), mã phiên bản `3d050deb0d6ddd16`, **16/16 tệp khớp**, `env: thu`, dải vàng, màn đăng nhập mở được. Bản chính vẫn Version `0814ba2e`, không đụng.
- **Quay lại app trước:** Version `c7cd1db3` (`c7cd1db3-ba6d-4c41-89c6-e408c3c2c56e`, mã `42b3002`).
- **Ô màu trên máy chủ thử: ĐÃ CÓ.** Theo phiên soát, chủ tự dán tệp SQL lúc 18:47, 145 khách, chưa khách nào được tích. Gọi thử API không còn báo thiếu cột `lead_color`. Không chạy lại migration `20261224100000` trên bản thử.
- **Theo phiên soát:** số tiền trên bản thử chép từ sổ thật (tên khách đã che), nên không đưa bản thử cho người ngoài xem.
- **Chưa kiểm sau khi đăng nhập:** chờ chủ bấm thử.
- **Đã làm sau đó (`910b12d`, xem mục dưới):** `customerContacts` và `todayTasks` xếp `contacted_at` bằng `tsKey` thay cho so chữ.

#### 24/12/2026, Cần thu hôm nay và giờ liên hệ (chủ DUYỆT sửa `logic.js`, chỉ trên nhánh, CHƯA đưa lên đâu)

- **`749e8e8` Cần thu hôm nay:** cộng thêm khoản đến hạn đúng hôm nay (trước đây chỉ cộng khoản đã quá hạn, trong khi app vẫn nhắc gọi vì "Nợ đến hạn hôm nay"). Bảng chi tiết ghi "N khoản đến hạn hôm nay", không gọi là quá hạn. Khách hẹn trả ngày sau thì khoản đến hạn hôm nay không tính, khớp với danh sách gọi. Nợ từng khách và tổng công nợ không đổi.
- **`910b12d` Giờ liên hệ:** Lịch sử trao đổi và màn Hôm nay xếp theo thời gian thật (quy tắc A7 trong `docs/quy-tac-so-lieu.md`), không lấy nhầm ngày hẹn của lần cũ.
- **Bài thử mới:** `scripts/kiem_can_thu_hom_nay.mjs`, `scripts/thu_trinh_duyet_can_thu_hom_nay.cjs`, `scripts/kiem_gio_lien_he.mjs`; đều trượt trên mã `e7177cd`.
- **Kết quả trên `910b12d`:** 58/58 bộ, 5984/5984 mục. **Bản thử** vẫn chạy `60cdf11`. **Điểm quay lại:** `e7177cd`.

#### 24/12/2026, Sửa 4 lỗi do Antigravity soát `910b12d` (chủ cho phép; chỉ trên nhánh, CHƯA đưa lên đâu)

**Bất biến mới của app:** số liệu vừa tải chỉ được đưa lên màn khi không có lần ghi nào vừa trả lời trong lúc tải. Có thì đọc lại rồi mới đưa lên.

1. **NẶNG, `ed5896e`:** lần ghi xong giữa lượt tải lại không còn bị số cũ đè. Sửa ở gốc (`reloadAll`), nên áp dụng cho mọi loại ghi: tích màu, thông tin khách, liên hệ có hẹn trả, khách mới. Chưa rõ đã tích màu hay chưa thì nút màu của khách đó khóa tới khi đọc lại xong. Phản hồi về sau lượt tải không làm hiện hai lần cùng một dòng. Lỗi này **có sẵn ở bản chính** với liên hệ và khách mới.
2. **`30fabb5`:** tích màu chỉ ghi khi màu trên máy chủ còn đúng màu đang thấy; nơi khác vừa đổi thì không đè, báo rõ và hiện màu mới.
3. **`74553c7`:** Dòng thời gian xếp các việc cùng ngày theo giờ thật.
4. **`9cd7d82`:** số xem trước "Tiền hàng sau chiết khấu" trừ chiết khấu cả lúc đang gõ. Có sẵn ở bản chính; số ghi lên máy chủ vẫn đúng.

- **Bài thử mới:** `scripts/thu_trinh_duyet_ghi_giua_luot_tai.cjs`, `scripts/thu_trinh_duyet_xem_truoc_sua_don.cjs`; thêm mục vào `thu_trinh_duyet_tich_mau.cjs`, `kiem_gio_lien_he.mjs`. Mỗi mục đều trượt trên `910b12d`.
- **Kết quả trên `9cd7d82`:** 60/60 bộ, 6065/6065 mục. **Chưa thử** với PostgREST thật (máy không có), nên cách máy chủ trả lời khi màu đã đổi (406, `PGRST116`) mới thử bằng máy giả.
- **Điểm quay lại:** `920ee7b`. **Bản thử** vẫn chạy `60cdf11`.

#### 24/12/2026, Đưa `9cd7d82` lên BẢN THỬ (chủ: "nếu đủ rồi thì duyệt giao diện"; bên soát xem lại, báo đủ ổn)

- **App: ĐÃ LÊN** lúc 20:18 giờ Việt Nam, Worker `hh86-app`: **Version `b4db98a5`** (`b4db98a5-c79a-4968-a1fa-80d687b8f40d`), mã phiên bản `4fbe0b094848d7e4`, **16/16 tệp khớp**, `env: thu`, dải vàng, màn đăng nhập mở được. Không chạy migration, không đổi dữ liệu. Bản chính vẫn Version `0814ba2e`, không đụng.
- **Quay lại app trước:** Version `9cb62278` (`9cb62278-7a40-4994-a448-95be73f79a69`, mã `60cdf11`).
- **Bước sau (chưa làm):** chủ báo bản thử ổn, rồi mới sao lưu bản chính, thêm ô màu, đưa app lên bản chính.
- **Chưa kiểm sau khi đăng nhập:** chờ chủ bấm thử, nhất là tích màu trên hai tab.

#### 24/12/2026, Soạn tệp dán ô màu cho BẢN CHÍNH (**đã dán 22:47 24/12/2026**, theo phiên soát báo)

- **Tệp dán:** `supabase/dan-tay/o_mau_khach_ban_chinh.sql`. **Hướng dẫn và cách quay lại:** `supabase/dan-tay/o_mau_khach_ban_chinh.md`. Để ở `dan-tay/` (cùng chỗ với tệp dán tự kiểm ở nhánh `claude/eloquent-hamilton-aedpf3`), không để trong `ban-chay-thu/` để khỏi dán nhầm.
- **Phải luôn đúng:** chỉ chạy trên đúng bản chính (so mã máy chủ); sai một điều hay lỗi giữa chừng thì không đổi gì; số khách và mọi thông tin cũ của khách giữ nguyên; chưa khách nào có màu; dán lần hai chỉ báo đã có rồi.
- **Thử:** `supabase/tests/dan_tay_o_mau/chay.sh`, dựng 73 migration như bản chính (72 cộng tự kiểm `20261223100000`), dữ liệu giả: **63/63** trên PostgreSQL 16.16 và 17.12. Tự kiểm mỗi đêm cho kết quả giống hệt trước và sau. Sao lưu, khôi phục đạt, gồm cả bản sao lưu cũ chưa có cột màu.
- **App đang chạy ở bản chính** (`d069146`) mở và thêm khách bình thường khi đã có cột màu (thử bằng máy giả), nên thêm cột trước rồi đưa app lên sau là được. Quay lại thì chỉ cần đưa app về bản cũ, để nguyên cột.
- **Chưa rõ:** kế hoạch ở nhánh kia còn ghi hàm tự kiểm chờ chủ dán trên bản chính. Tệp này chạy được cả khi đã có lẫn chưa có hàm đó. Chưa nối tới bản chính để xem.

#### 24/12/2026, Sửa 4 lỗi nhẹ do Antigravity soát `9cd7d82` (chỉ trên nhánh, CHƯA đưa lên đâu; **vào đợt sau**, bản chính đang chạy `9cd7d82`)

1. **`8b08026`:** lần lưu thông tin khách trước đó chưa rõ, bấm lưu lại thì app đọc thấy đã lưu; số đó không còn bị lượt tải đang chạy đè lại. Bất biến "có số mới xen vào thì đọc lại rồi mới đưa lên" nay tính cả số vừa đọc riêng.
2. **`371de4f`:** khách vừa thêm mà không tích màu được thì báo đúng là chưa lưu được, không báo nhầm "vừa được đổi ở nơi khác".
3. **`bfab548`:** Đối chiếu tuần: đang lưu thì nút khóa, bấm đúp không ghi hai dòng. Chưa lưu được hoặc chưa rõ thì chữ đang gõ còn nguyên (trước đây mất).
   **`01e1d19`, `d13ff67`, tìm ra khi rà các màn ghi khác:** Cài đặt (giá, giá vốn, ẩn/hiện…) và nút Đã giao ở Hôm nay cũng thiếu chặn. Bấm đúp Lưu giá hay Lưu giá vốn ghi hai loạt dòng giống nhau (giá không sai, chỉ thừa dòng trong lịch sử). Các màn ghi còn lại đã có chặn.
4. **`afdbefe`:** sửa nợ đầu kỳ chưa rõ kết quả: chỉ nói "Đã tải lại" khi đọc lại được thật; đọc hỏng thì vẫn giữ lời chưa rõ (trước đây bị lời báo đọc hỏng thay mất).

- **Bất biến mới của app:** mỗi nút ghi chỉ gửi một lần cho tới khi có kết quả.
- **Bài thử mới:** `scripts/thu_trinh_duyet_bam_dup.cjs`, `scripts/thu_trinh_duyet_sua_no_dau_ky_chua_ro.cjs`; thêm mục vào `thu_trinh_duyet_ghi_giua_luot_tai.cjs`, `thu_trinh_duyet_tich_mau.cjs`. Mỗi mục đều trượt trên `9cd7d82`.
- **Kết quả trên `d13ff67`:** 62/62 bộ, 6225/6225 mục. **Điểm quay lại:** `d7c8cb5`.
- **Để ý, chưa sửa:** sửa hoặc bỏ nợ đầu kỳ chưa rõ kết quả mà rời màn ngay thì lời chưa rõ không lên thanh báo; lưu Cài đặt không được thì giá đang gõ bị xóa trống. Cả hai có từ trước, mới đọc mã, chưa dựng lại.

#### 24/12/2026, ĐƯA APP LÊN BẢN CHÍNH từ `9cd7d82` (chủ duyệt tại phiên giao diện, 22:55 giờ Việt Nam)

- **App: ĐÃ LÊN** lúc 22:56 giờ Việt Nam, Worker `hh86-chinh-thuc`: **Version mới `d79b337e`** (`d79b337e-6725-4a0a-93da-96b54681649b`), mã phiên bản `4fbe0b094848d7e4` (giống bản thử), dựng ở thư mục riêng từ đúng `9cd7d82`, cây sạch.
- **Version cũ để quay lại: `0814ba2e`** (`0814ba2e-3ec1-4dc8-8486-f6746fa14ca5`, dựng từ `d069146`). Quay lại app thì giữ nguyên ô màu: bản cũ chạy được khi đã có cột màu (đã thử bằng máy giả).
- **Kiểm: 16/16 tệp khớp**; `config.js` báo `env: chinh`, đúng project `gxzivzfmajnqfpwasiuf`, có khóa công khai; dải xanh "BẢN CHÍNH THỨC", màn đăng nhập mở được ở 1440 và 390, không lỗi trang. Lượt kiểm đầu, vài giây sau khi lên, là 14/16: Cloudflare còn trả bản cũ của `styles.css` và `logic.js`. Từ 22:56:41 kiểm tám lượt đều 16/16.
- **Không** chạy migration hay SQL, không đăng nhập, không ghi dữ liệu, không đụng khóa. `hh86-app` vẫn Version `b4db98a5`.
- **Theo phiên soát báo, phiên này không tự kiểm:** sao lưu bản chính 22:43 (31 bảng, 716 dòng, đạt đủ 8 điều tự kiểm); ô màu dán 22:47 (145 khách trước và sau bằng nhau, sổ migration có `20261224100000`); hàm tự kiểm đã dán 15:28.
- **Chưa kiểm:** các màn sau đăng nhập trên bản chính, iPhone/Android thật. Chờ chủ bấm qua.
- **Chưa có trên bản chính (đợt sau, chưa soát):** `8b08026`, `371de4f`, `bfab548`, `01e1d19`, `d13ff67`, `afdbefe`. Tới lúc đó: ở Đối chiếu tuần và Cài đặt, bấm Lưu một lần rồi chờ kết quả.

### 24/12/2026, Chăm khách nối với Claude: chủ chốt 5 điểm, cho viết trên nhánh (điểm quay lại `6a75f7a`)

- **Chủ chốt 5 điểm:** chỉ khách đã tích màu; đọc lời khách sau khi lọc, 2 tuần đầu từng dòng chờ chủ bấm; không gửi phản hồi cũ; gửi thêm nhóm khách và món hay lấy; chỉ chủ duyệt nháp. Chi tiết: `docs/cua-duet.md` mục 8.6.
- **Phạm vi:** chỉ nhánh `claude/eloquent-hamilton-aedpf3`, dữ liệu giả. Không triển khai, không chạm bản thử, bản chính, không sửa Worker `hh86-duet-thu`. Nối thật là một lần duyệt riêng.
- **Gộp nhánh giao diện** `claude/giao-dien-may-tinh` đến `920ee7b` (`5729dd4`): cần ô màu khách và Lịch sử trao đổi. Không đẩy sang nhánh khác.
  - Cùng ngày, chủ duyệt gộp tiếp tới `9cd7d82` (`0115b6b`, bốn bản sửa app). App không phải sửa thêm; bài thử ghi giữa lượt tải chọn "chuyện nợ" trước. Chạy lại mọi bộ thử trên bản gộp: đạt; riêng ba bài nối PostgREST chưa chạy vì máy thử không có PostgREST.
- **Bộ lọc lời khách** (`20261225100000_cham_khach_bo_loc.sql`, chỉ hàm, không đổi bảng): che số điện thoại, dãy số, tiền, email, link, tên và địa chỉ của mọi khách trong app; còn nghi thì ghi lý do.
  - Thử bằng 336 câu giả viết tay, ba bộ, và 800 câu sinh ngẫu nhiên. **Bộ thứ hai, thứ ba viết sau khi bộ lọc đã xong bộ trước:** lần chạy đầu của bộ hai lọt 5 trong 83 câu mà không bị giữ; bộ ba (50 câu) không câu nào. Đã sửa hết.
  - Giữ nhầm: 8 trong 64 câu thường bị giữ lại chờ xem. 500 khách: khoảng 50 mili giây mỗi câu.
  - **Sau soát độc lập (24/12/2026):** thêm cảnh báo "tiền" cho giá nói tắt ("giá em đang lấy bốn mốt") và "chuyện riêng, sức khỏe" ("chị đang ốm nằm viện"); hai cảnh báo này không che chữ. Thôi nhầm "tạm đóng" với "tám đồng". Bộ câu thử thứ tư (`cau_gia_4.txt`); số câu thường bị giữ nhầm không tăng. Cảnh báo chuyện riêng dựa vào danh sách từ, nên cách nói lạ vẫn lọt: lần đầu gặp 8 câu mới chỉ bắt được 3.
  - **Vẫn lọt được:** tên người chưa có trong app, viết thường, giữa câu, không có chữ xưng hô đứng trước.
- **Máy chủ** (`20261225200000_cham_khach.sql`, **chưa áp lên đâu**): vai trò "trợ lý" chỉ dùng được 2 hàm; tên gọi tắt; công tắc mặc định tắt; 3 bảng mới, đều vào sao lưu (34 bảng); 100 lần gọi, 50 nháp mỗi ngày.
  - Thử: 141 bước đạt trên PostgreSQL 16 và 17.12, có 100 nháp ngẫu nhiên, duyệt hai lần, ba máy cùng duyệt, tắt công tắc giữa chừng, từng bảng từng hàm. Cố tình phá 20 chỗ an toàn: lần đầu bài thử sót 3, đã siết bài thử, nay bắt đủ 20.
- **App** (`app/js/cham_khach.js`): Hôm nay có lời khách chờ gửi và nháp chờ duyệt; hồ sơ có tên gọi tắt và kịch bản "Claude soạn, anh duyệt"; Cài đặt có công tắc, thu lại lời đã gửi, nhật ký gọi. Chỉ chủ thấy. Máy chủ chưa có phần này thì app tự ẩn.
- **Đổi quy tắc nút "Ghi trao đổi" (24/12/2026, thay quy tắc cũ cùng ngày):** hỏi rõ "Chuyện mua hàng" hay "Chuyện nợ", chưa chọn thì chưa lưu, không tự xếp khách đang nợ vào nhóm công nợ. Kế toán chỉ ghi được chuyện nợ nên chọn sẵn.
- **Nên biết trước khi nối thật:**
  - Duyệt nháp có ngày gọi thì tính là đã liên hệ hôm nay, giống bấm "Hẹn ngày" bằng tay, nên khách đó tạm ẩn khỏi danh sách nhắc theo số ngày trong Cài đặt.
  - Kế toán xem được lời đã gửi và nháp trong Lịch sử thay đổi. Bán hàng không thấy kịch bản đã duyệt.
  - `xoa_ban_thu.sql` tự dừng khi thấy 3 bảng mới; muốn xóa cả 3 bảng đó thì chủ duyệt riêng.
  - Nhánh kho cũng sửa hàm sao lưu: lúc gộp phải giữ bảng của cả hai bên.
- **Bài thử:** `supabase/tests/cham_khach/chay.sh`; `scripts/thu_trinh_duyet_cham_khach.cjs` 75/75 (trượt trên mã cũ). Cố tình phá 12 chỗ của app: bắt 11; chỗ còn lại (bấm đúp) còn hai chốt khác giữ (nút tự khóa, máy chủ chỉ ghi một lần).


### 24/12/2026, Gộp nhánh kho vào nhánh chăm khách thành một bản chung (chủ duyệt trong ứng dụng; điểm quay lại `054414a`; **chỉ trên nhánh, chưa áp lên đâu**)

- **Gộp** `claude/friendly-volta-bpi61a` đúng `599e024` (`2c0a1d4`). Giữ đủ hai bên, không bỏ bài thử nào. Sao lưu 42 bảng. Chưa gộp bản mới hơn của nhánh giao diện.
- **Lỗi gặp lúc gộp, sửa ở commit riêng (không đổi cách tính tiền, không đổi quy tắc đã duyệt):**
  1. **Tự kiểm báo nhầm A1** (`229cd8a`, `20261225300000_tu_kiem_gia_thuc.sql`): `20261223100000` tính lại tiền Sửa ghi sai theo công thức cũ, còn `20261224200000` đã đổi sang giá thực. Nay tự kiểm theo giá thực, vẫn nhận số ghi từ trước khi đổi; từ lần đầu dùng công thức mới, số theo công thức cũ là lỗi. Bỏ bản sửa thì bài thử trượt 132, có thì 511/511.
     - **Không bắt được:** một số bị sửa thành đúng số của công thức cũ (thường lệch 1 đồng), nhật ký cũng bị sửa theo, và trước đó chưa có số nào chỉ khớp công thức mới.
  2. **Phiếu in chiết khấu không có thật** (`411e242`, `20261225400000_phieu_khong_chiet_khau.sql`): lỗi có sẵn ở nhánh kho. Đơn không chiết khấu, giá lẻ, ghi thêm nhiều lần thì phiếu ra "Chiết khấu 4 đ" và "Làm tròn 4 đ". Tổng tiền, công nợ, QR vẫn đúng. Nay cả hai về 0.
  3. Bài thử: tệp dán tay dựng máy chủ như lúc chủ dán (chưa có kho); bài `kho_don` 364 so nội dung thay vì thứ tự của các dòng cùng đơn cùng sản phẩm; quy tắc R10 của bộ ngẫu nhiên theo giá thực.
- **Sao lưu, khôi phục:** thêm sổ giả có kho, NCC, chăm khách, cả 42 bảng đều có dòng. Khôi phục khớp từng bảng; đọc tồn, lô, sổ NCC như nhau; nhập và bán tiếp vẫn đúng lô, đúng số thứ tự: 13/13.
- **Quyền từng vai** (`supabase/tests/gop_kho/quyen.sql`): quét mọi bảng, cột, hàm bằng tham số thật, với quyền mặc định như Supabase. Trợ lý: mọi hàm kho, NCC từ chối, chỉ đọc được hồ sơ của mình. Bán hàng: chỉ `hh86_kho_ton`, `hh86_kho_con_ban`, không dấu vết giá vốn, lô, NCC ở đâu. Cố tình làm lộ thì bài thử bắt được.
  - **Để ý, chưa đổi:** bộ đếm số tự tăng (sequence) của các bảng cũ và bảng kho, NCC vẫn có quyền mặc định của Supabase cho `anon`, `authenticated`. Data API không gọi được bộ đếm. Muốn thu hồi thì chủ duyệt riêng.
- **Thứ tự migration** (`supabase/tests/gop_kho/chay.sh`): chạy từ số 0; có sẵn tới `20261224100000` rồi thêm 13 file; như bản thử thiếu `20261221100000`, `20261223100000` rồi thêm 15 file. Ba cách ra cùng cấu trúc, ràng buộc, hàm, quyền, dữ liệu gốc, trên PostgreSQL 16 và 17.12.
- **Thứ tự khi đưa lên thật (chưa duyệt):** `20261225300000` cần có `20261223100000` trước; máy chủ nào chưa có hàm tự kiểm thì áp tệp đó trước.
- **Chưa làm:** tự kiểm mỗi đêm chưa kiểm tồn kho và nợ NCC (A13, B1), chỉ kiểm tiền khách và số gốc của lãi. (**Đã làm trên nhánh 25/12/2026**, xem mục "Tự kiểm mỗi đêm có tồn kho và nợ nhà cung cấp".)
- **Kết quả trên bản gộp:**
  - 72 bộ thử app và kịch bản: 6.807 mục đạt. Một bộ (`phan_hoi_ve_muon`) lần đầu 398/400 vì máy quá tải khi chạy song song, chạy lại riêng 400/400.
  - 33 tệp SQL: 2.337 mục đạt. Tự kiểm 511/511, kho 61/61, nhập sổ 143/143, khôi phục 13/13, bản gộp 11/11 (năm bộ này trên PostgreSQL 16 và 17.12), chăm khách 141/141 (cả hai bản).
  - **1.000 chuỗi ngẫu nhiên có kho và không kho song song** (10 đợt × 100, hạt giống 26001000 đến 26010000): 13.495 bước, 0 lỗi; sau mỗi bước đều chạy tự kiểm.
  - **Chưa thử:** ba bài nối PostgREST (máy thử không có PostgREST), Claude thật, dữ liệu thật, bản thử, bản chính.

### 25/12/2026, Gộp bản mới của nhánh giao diện vào bản chung (chủ duyệt trong ứng dụng; điểm quay lại `690ef60`; **chỉ trên nhánh, chưa áp lên đâu**)

- **Gộp** `claude/giao-dien-may-tinh` đúng `d13ff67` (`d336e93`): bốn chỗ sửa sau `910b12d` và `9cd7d82` (chặn bấm đúp, số cũ đè số mới, lời báo chưa rõ), tệp dán ô màu cho bản chính. Đụng ở 3 tệp (`app.js`, `plan.md`, bài thử ghi giữa lượt tải), giữ đủ phần của hai bên. Không đổi migration nào.
- **Lỗi gặp lúc gộp, sửa ở commit riêng:**
  1. **Cài đặt chưa khóa chung** (`6e1ba5c`): đang bật/tắt công tắc chăm khách hoặc thu lại lời thì vẫn bấm được Lưu giá, và ngược lại. Nay mọi nút của màn khóa lẫn nhau, vẽ lại giữa chừng vẫn khóa. Bài thử chăm khách 119/119; mã cũ trượt 28. Phần kho không có nút nào ở Cài đặt, màn Kho có khóa riêng.
  2. **Khôi phục bản sao lưu của máy chủ chưa có kho bị dừng** (`e5a88ef`, `sao_luu.py`, lệnh chạy trên máy của chủ, không phải hàm máy chủ): lỗi có từ nhánh kho. Bản chính hiện chưa có kho nên cần sửa. Bài thử tệp dán ô màu: mã cũ 60/63, nay 63/63.
  3. Hai bài thử: máy chủ giả của bài bấm đúp thiếu hai cột trả NCC (`5c54a89`); bài NCC bấm Lưu trước khi app xem xong hàng của xưởng nào nên máy chậm thì trượt nhầm (`8ff66be`, có sẵn ở `690ef60`; app nhắc đợi đúng, giữ chữ đang gõ).
- **Kết quả trên bản gộp:**
  - 74 bộ thử app và kịch bản: 6.955 mục đạt, 0 trượt. Riêng bài NCC lần đầu 99 đạt, 2 trượt vì lý do ở mục 3, sửa bài thử rồi chạy lại 162/162.
  - Bấm đúp 120/120, sửa nợ đầu kỳ chưa rõ 26/26, tích màu 123/123, ghi giữa lượt tải 40/40, chăm khách 119/119, kho 228/228, NCC 162/162, kho bấm thử 22/22.
  - Trên PostgreSQL 16 và 17.12: tệp dán ô màu 63/63, gộp kho 11/11, tự kiểm 511/511, kho 61/61, nhập sổ 143/143, khôi phục 13/13, chăm khách 141/141. 33 tệp SQL: 2.337 mục đạt.
  - Không chạy lại 1.000 chuỗi ngẫu nhiên vì không đổi migration.
  - **Chưa thử:** ba bài nối PostgREST (máy thử không có PostgREST), Claude thật, dữ liệu thật, bản thử, bản chính.

### 25/12/2026, Thêm ô sửa tên khách (chủ yêu cầu "Thêm ô sửa tên"; điểm quay lại `6d8caa8`; **chỉ sửa app, chỉ trên nhánh, chưa đưa lên đâu**)

- **Ở đâu:** hồ sơ khách, nút "Sửa tên, Facebook, khu vực, ghi chú". Ô "Tên khách / cơ sở" đứng đầu, chung nút Lưu và chung cách lưu với ba ô cũ. Chủ và bán hàng sửa được, đúng như máy chủ đang cho. Không đổi bảng, quyền, migration.
- **Luật:** tên không được trống. Trùng tên khách khác (không kể dấu, chữ hoa, dấu cách thừa) thì nhắc tên và mã khách đó, bấm "Vẫn lưu tên này" mới lưu; bấm đúp không tính là xác nhận. Bán hàng chỉ được nhắc trong số khách mình thấy.
- **Lưu xong** tên mới có ngay ở danh sách, hồ sơ, Hôm nay, đơn đang nhập, đối chiếu, phiếu, ô đang mở, thanh báo. Mã khách, đơn, nợ, tiền không đổi.
- **Phiếu và QR của đơn cũ (đã kiểm, chưa đổi gì):** đều lấy tên HIỆN TẠI. Đơn không lưu tên lúc lập, `hh86_phieu` không trả tên khách; app lấy tên khách đang có. Đổi tên thì mở lại phiếu cũ sẽ ra tên mới, nội dung chuyển khoản mới. Phiếu đã in, ảnh đã gửi vẫn mang tên cũ, nên khách quét QR cũ thì tiền về ghi tên cũ. Hai khách trùng tên thì nội dung chuyển khoản của cả hai tự thêm 3 số cuối điện thoại hoặc số mã khách.
- **Để ý, chưa đổi:** bộ lọc lời khách (chăm khách, chưa nối thật) chỉ che tên đang có trong app. Đổi tên rồi thì tên cũ nằm trong lời khách ghi trước đó không còn được che chắc chắn.
- **Bài thử:** `scripts/thu_trinh_duyet_sua_ten_khach.cjs` 104/104 (mã cũ 2/23); bỏ riêng từng chốt trong 5 chốt thì bài đều trượt. Thông tin khách 191/191, tiềm năng 104/104, tích màu 123/123, dán phiếu 250/250, phiếu máy chủ 40/40, ghi giữa lượt tải 42/42. Chưa chạy lại các bộ còn lại, để lúc gộp cùng các sửa sau báo cáo Antigravity.

### 25/12/2026, Sửa 4 lỗi Antigravity nêu khi soát `6d8caa8` (chủ duyệt "Duyệt sửa 4 lỗi"; điểm quay lại `2c216bc`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

- **A1, bỏ lần nhập giao thẳng (`71b238f`):** đơn còn Đã giao thì máy chủ từ chối, kể cả khi khách đã trả hết. Phải đưa đơn về chưa giao hoặc hủy trước. Đơn bị khóa trong lúc kiểm nên hai người bấm cùng lúc không lọt. Trước đây (số giả: 5 kg × 260.000) bỏ được, nợ xưởng 1.300.000 thành 0, tồn 10 còn 5.
- **A3, "Thêm sản phẩm quên ghi" (`23ef616`):** đơn có hàng giao thẳng thì app hỏi "Hàng này lấy từ đâu": từ kho, hoặc đúng xưởng đã giao đơn này; chưa chọn thì không lưu. Máy chủ từ chối khi không có nguồn (gồm bản app cũ), không đoán. Lấy từ kho thì trừ tồn, không ghi nợ xưởng, kể cả khi mọi dòng của đơn là giao thẳng. Đơn không có hàng giao thẳng: như cũ. Giao nhầm, đổi sản phẩm: như cũ.
- **A2, màn Lô của đơn (`3cf6ea4`):** đơn giao trước khi bật kho mà khách trả hàng nay hiện "Chưa theo lô", hết số âm.
- **A4, nút Bỏ (`bd75715`):** lần giao thẳng đã đưa về rồi kiểm đếm thì không còn nút Bỏ; dùng chung điều kiện với hàm bỏ.
- **A5:** không sửa mã, ghi ở "Việc để làm sau" kèm cách làm tạm (đã thử: ra đúng tồn và nợ).
- **Thêm vào cơ sở dữ liệu vì A3. Chủ DUYỆT cách làm 25/12/2026 ("Đồng ý thêm"): hai cột, ba chốt. Đây là chốt cách làm trên nhánh, CHƯA phải duyệt đưa lên bản thử hay bản chính:**
  - Cột `nguon` ở bảng điều chỉnh đơn `order_adjustments` (`kho`, `xuong` hoặc trống; chỉ dùng cho Sửa ghi sai; ghi rồi không đổi). Đây là cột thêm vào bảng đang chạy thật; dòng cũ để trống, số tiền không đổi.
  - Cột `tu_kho` ở bảng ghi kho `stock_moves` (bảng mới, chưa có trên máy chủ nào).
  - Ba chốt tự động (trigger) trên `order_adjustments` để kiểm nguồn và giữ nguồn không đổi.
  - Bán hàng đọc được cột `nguon`, tức biết phần đó là hàng kho hay hàng xưởng, không thấy tên xưởng hay giá.
- **Đổi cách dùng, cần biết:**
  - Đơn có hàng giao thẳng: dòng gộp cả hàng kho và hàng xưởng thì Sửa ghi sai hiện mỗi nơi một ô (trước chỉ tách khi có từ hai xưởng).
  - Chủ, kế toán mở Sửa ghi sai thì app hỏi máy chủ dòng nào giao thẳng, phải đợi một chút mới lưu được.
  - Bán hàng không có ô chọn nguồn; máy chủ từ chối và nhắc nhờ chủ hoặc kế toán ghi.
  - Phần quên ghi lấy từ kho mà nằm trên dòng giao thẳng thì bớt bằng Sửa ghi sai, không dùng Giao thiếu, Giao nhầm.
- **Thứ tự khi lên:** migration trước, app sau. App mới đọc cột `nguon`, đưa app lên trước thì không tải được đơn.
- **Kết quả (25/12/2026):**
  - Bài thử trượt trên mã cũ, đạt trên mã mới: A1 mã cũ trượt 4 mục và ca hai người bấm cùng lúc; A2 mã cũ hiện "-0,5 kg"; A3 mã cũ trượt 9 mục ở màn NCC; A4 mã cũ còn nút Bỏ.
  - 74 bộ thử app và kịch bản: 7.253 mục đạt, 0 trượt (`ghi_mot_lan` 144/144, kho 229/229, NCC 175/175). Sửa tên khách 104/104.
  - 33 tệp SQL: 2.395 mục đạt. Các bộ nhiều phiên trên PostgreSQL 16 đều đạt; trên cả 16 và 17.12: kho 62/62, tự kiểm 511/511, nhập sổ 143/143, khôi phục 13/13, gộp kho 11/11, chăm khách 141/141, tệp dán ô màu 63/63.
  - Lượt đầu tự kiểm, khôi phục, gộp kho không nạp được dữ liệu giả vì dữ liệu đó ghi thêm hàng giao thẳng mà không nói nguồn, máy chủ từ chối đúng quy tắc mới. Sửa dữ liệu giả (`d039cc4`) rồi chạy lại đạt.
  - Chuỗi ngẫu nhiên: 1.029 chuỗi, 14.052 bước, 0 vỡ quy tắc, 0 lỗi lạ. Chạy làm ba lượt (525, 252, 252) vì máy chạy thử khởi động lại giữa lượt đầu. Đếm trên 504 chuỗi sau: bỏ lần giao thẳng sau khi khách trả hàng 130 lần; quên ghi trên đơn toàn hàng giao thẳng, lấy từ kho 182, xưởng giao 112; quên ghi trên đơn lẫn hai nguồn 147; đơn giao trước khi bật kho mà khách trả hàng 193.
  - **Chưa chạy được:** ba bài nối PostgREST (máy thử không có PostgREST). Chưa thử trên bản thử, bản chính, dữ liệu thật.

### 25/12/2026, Tệp dán đưa máy chủ bản thử lên đủ (chuẩn bị trước; **chỉ viết trên nhánh, CHƯA DÁN, chờ chủ duyệt**)

- **Tệp:** `supabase/dan-tay/len_ban_thu.sql`, hướng dẫn `len_ban_thu.md`. Gồm mọi migration sau `20261222600000` (hiện 15 tệp), nguyên văn, đúng thứ tự, trong một giao dịch. Phần sổ đã ghi (tự kiểm dán 23/12, ô màu nếu đã dán) thì tự bỏ qua.
- **Chặn:** sai máy chủ, sai vai, sổ có migration lạ, hàm trên máy chủ khác repo, đang có người dùng, lỗi ở bất kỳ migration nào thì hủy cả tệp. Trước khi lưu còn so từng dòng của mọi bảng đang có, tổng nợ, số đơn, số thu, và kết quả tự kiểm.
- **Không gồm** `20261221100000_thu_hoi_maintain.sql`, vì chủ bảo để sau. Bảng mới không để lọt quyền này.
- **Có thêm migration thì dựng lại:** `bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi`.
- **Lỗi tìm thấy khi thử, đã sửa (`73575ad`):** hàm tự kiểm dán từ máy Windows mang kiểu xuống dòng khác thì migration `20261225300000` dừng. Ba migration sửa hàm có sẵn nay bỏ qua khác biệt này; chưa migration nào trong ba tệp đã áp lên đâu.
- **Bài thử:** PostgreSQL 16: 60/60, 17.12: 61/61. Kết quả giống hệt máy chủ dựng theo đúng thứ tự số. Sau khi sửa ba migration đã chạy lại: gộp kho, tự kiểm, chăm khách, phiếu, hai bộ dán tay, khôi phục, 33 tệp SQL, đều đạt.
- **Cập nhật khi gộp (25/12/2026):** thêm `20261226100000`, nay 16 migration, 364 KB. Thứ tự: `Code.gs` phiên bản 5, tệp SQL, rồi app; mỗi bước chủ duyệt riêng.
- **Chưa biết:** SQL Editor có nhận tệp dài 364 KB không (tệp dán trước chỉ 54 KB). Không nhận thì chưa có gì chạy. Bản thử đã có ô màu từ 24/12/2026 (chủ báo qua phiên soát 25/12), nên tệp sẽ thêm 14, bỏ qua 2 (tự kiểm, ô màu); trường hợp này có trong bài thử.

### 25/12/2026, Ba chỗ làm gọn giao diện (chủ: "check lại các việc cần hoàn thiện và cho làm tổng lực"; phiên soát chọn việc; điểm quay lại `b4a10e8`; **chỉ sửa app, chỉ trên nhánh `claude/giao-dien-may-tinh`, chưa đưa lên đâu**)

- **Kéo bản chung về nhánh giao diện** (`b4a10e8`, từ `71b238f`): chỉ vướng tệp này, giữ đủ hai đoạn; app giống hệt bản chung. Không đẩy sang nhánh kia.
1. **Hồ sơ khách tiềm năng** (`88eb259`): ẩn phần công nợ và đối chiếu số dư khi khách chưa có gì. **Phải luôn đúng:** từng có đơn (kể cả đã hủy), khoản nợ (kể cả đã bỏ), khoản thu (kể cả bị từ chối), lần đối chiếu, còn lần ghi tiền chưa rõ, hoặc số chưa đọc xong thì vẫn hiện. Nút "Ghi tiền cọc" chuyển xuống dưới nút Tạo đơn, không bỏ.
2. **Báo cáo trên điện thoại** (`a43177d`, `b4e6bf5`): thẻ số kg đã giao vẫn đứng đầu, lãi các đơn của kỳ ngay dưới, rồi lãi theo tháng; không phải cuộn mới thấy lãi. Chỉ đổi thứ tự, số từng khối bằng máy tính. Bán hàng vẫn không thấy lãi. Xem kỳ dài hơn một tháng thì các thẻ lãi từng tháng của chủ ở dưới danh sách đơn như cũ (Năm có 12 thẻ).
3. **Nút Gọi trên thẻ khách đã mua** (`d67834c`): bấm là gọi, không mở hồ sơ; không có chữ số nào thì không có nút. Máy tính: bấm được vào số trong bảng. Ô ghi hai số thì gọi số đầu; giữ dấu + của mã nước. Khách tiềm năng dùng chung cách này.

- **Bài thử mới:** `scripts/thu_trinh_duyet_gon_man.cjs` 120/120, trượt trên `b4a10e8`; bỏ riêng từng chốt trong 6 chốt của mục 1 thì bài đều trượt. `76cf3cd` đổi dữ liệu giả của một ca nợ đầu kỳ (khách trống không còn nút Khớp), không đổi điều kiện kiểm.
- **Kết quả trên `76cf3cd` (22:08):** 67 bộ, 7.102 mục đạt, 0 trượt, gồm kho 228/228 và NCC 162/162 chạy với PostgreSQL thật.
- **Chưa thử:** gọi thật trên iPhone/Android; bộ thử SQL (không đổi migration nào).

### 25/12/2026, Tự kiểm mỗi đêm có tồn kho và nợ nhà cung cấp (chủ bảo làm nốt các việc còn mở; điểm quay lại `71b238f`; **chỉ trên nhánh `claude/friendly-volta-bpi61a`, chưa áp, chưa dán**)

- **Việc:** `20261226100000_tu_kiem_kho_ncc.sql` thêm hai điều vào hàm chỉ đọc `hh86_tu_kiem()`. Không thêm bảng, cột, quyền; không đổi cách tính tiền, cách ghi kho, không sửa hàm kho nào. Vẫn chỉ trả đạt / không đạt / không kiểm được và số lỗi.
  - **B1 Tồn kho:** tồn từng sản phẩm bằng tổng biến động và bằng số màn hình đọc; lô không âm; mỗi lô một dòng sinh ra; từng dòng đơn kho giữ đúng số tính lại từ đơn, điều chỉnh, hàng về, hủy giao; lần đếm, giao thẳng, chuyển loại, gán lô, vay, bỏ lần ghi đều khớp hai vế.
  - **A13 Nợ NCC:** nợ từng lô tính lại từ số nhận và giá; món giao nhầm; dòng ghi tay, dòng bỏ; tổng nợ bằng số màn hình đọc. Khoản chờ giá đếm riêng, không coi là 0 đồng.
  - Tám bảng kho, NCC so từng cột với nhật ký thay đổi.
- **`Code.gs` phiên bản 5:** kết quả tự kiểm lên phiên bản 2 (10 điều). Bản cũ gặp kết quả mới thì báo "không kiểm được", không báo đạt nhầm. **Khi được duyệt triển khai: dán `Code.gs` trước, áp migration sau.** Lịch chạy, quyền không đổi.
- **Không bắt được:** người có toàn quyền cơ sở dữ liệu sửa cả sổ lẫn nhật ký ở số do người nhập (số nhập kho, số đếm được, tiền ghi tay, giá lô không có NCC), hoặc xóa trọn một lần ghi tay cùng nhật ký. Đơn giao trong 1 phút sau lúc bật kho mà không trừ kho thì không coi là lỗi.
- **Khớp với các bản sửa A2, A3, A4 của nhánh chung (`d039cc4`):** ghép thử ở bản nháp, không gộp, không đẩy. Bản đầu (`13671c1`) báo nhầm khi đơn giao thẳng có phần "lấy từ kho" (A3): 11/100 chuỗi. Đã sửa trong cùng migration: tự đọc cột `tu_kho`, `nguon` nếu có, chưa có cột thì tính như cũ. Trên bản ghép: tự kiểm 758/758, kho 68/68, 400 chuỗi có kho (5.325 bước) không báo nhầm. Lúc gộp thật có hai tệp bài thử đụng nhau: `tests/kho/kiem.mjs` (giữ cả hai ý loại trừ), `tests/ngau_nhien/kho_doi.cjs` (giữ dòng đầu của nhánh chung và phần xóa nhật ký của nhánh này).
- **Để ý:** ai đổi luật trong `private.stock_order_want` thì chạy lại `supabase/tests/tu_kiem/chay.sh` và bộ ngẫu nhiên có kho, luật khác thì sửa B1 cùng lúc.
- **Bài thử (PostgreSQL 16, dữ liệu giả):** 
  - `supabase/tests/tu_kiem/chay.sh`: **757/757** (trước 511). Phá 1.220 chỗ của tám bảng kho, NCC khi nhật ký còn nguyên và 336 chỗ khi nhật ký cũng bị sửa: đều bị báo, trừ các số do người nhập nêu trên.
  - 93 việc ngày thường (`ngay_thuong.sql`), tự kiểm sau từng việc: giao từ kho, giao thẳng, giao nhầm, trả hàng, trả xưởng, vay chuyển mua, đếm kho, sửa đơn sau đếm, hủy, đơn trước ngày bật kho. Không báo nhầm.
  - Bộ ngẫu nhiên có kho: 384 chuỗi, 5.236 bước, rồi 100 chuỗi, 1.370 bước nữa trên bản cuối, nay tự kiểm chạy cả trên bên có kho sau mỗi bước: 0 báo nhầm. Bộ thử tự sửa thẳng ngày bắt đầu và xóa sổ giữa các chuỗi nên phải sửa cả nhật ký cho khớp (`kho_doi.cjs`).
  - Kho 68/68 (sáu cơ sở dữ liệu nhiều người ghi cùng lúc cũng tự kiểm đạt), gộp kho 11/11, khôi phục 13/13, nhập sổ 143/143, tệp dán 44/44, 63/63 và 14/14, bộ lọc chăm khách 286/286, sao lưu riêng tư 139/139, 33 tệp SQL 2.345 mục.
  - **Thời gian** (`mot_nam.sql`, 11.009 đơn, 41.614 biến động kho, 4.044 lô, 200.894 dòng nhật ký): 2,2 giây trước, **3,7 giây** sau.
  - **Chưa thử:** PostgreSQL 17 (máy này chỉ có 16), Supabase thật, Google Apps Script thật, dữ liệu thật.

### 25/12/2026, Gộp nhánh giao diện và nhánh tự kiểm kho vào bản chung (chủ duyệt trong ứng dụng; điểm quay lại `7e1fe6e`; **chỉ trên nhánh, chưa áp lên đâu**)

- **Gộp** `claude/giao-dien-may-tinh` đúng `fcca73e` (`ca916a6`) và `claude/friendly-volta-bpi61a` đúng `7f86a85` (`586e3fe`). Vướng ở `plan.md` và hai tệp bài thử kho, giữ đủ bài thử của cả hai bên. App ghép không vướng.
- **Sửa thêm một chỗ (`1b64dfc`):** migration `20261226100000` cũng không phụ thuộc kiểu xuống dòng của Windows, như ba migration ở `73575ad`.
- **Kết quả trên bản gộp:**
  - 76 bộ thử app và kịch bản: 7.490 mục đạt, 1 mục trượt một lần rồi không gặp lại (dưới đây). `ghi_mot_lan` 144/144, kho 229/229, NCC 175/175, gọn màn 120/120, sửa tên 104/104, sao lưu riêng tư (`Code.gs` phiên bản 5) 139/139.
  - 33 tệp SQL: 2.395 mục đạt.
  - Trên PostgreSQL 16 và 17.12: tự kiểm 758/758, kho 68/68, gộp kho 11/11, khôi phục 13/13, nhập sổ 143/143, chăm khách và bộ lọc 141/141 và 286/286, tệp dán tự kiểm 44/44, ô màu 63/63, tệp dán bản thử 60/60 và 61/61.
  - Chuỗi ngẫu nhiên có kho, tự kiểm sau mỗi bước ở cả bên có kho và không kho: 1.008 chuỗi, 13.594 bước, 0 vỡ quy tắc, 0 lỗi lạ, tự kiểm không báo nhầm; các bước mới của A1, A2, A3 đều được chạm tới ở cả bốn lượt.
- **Một mục trượt chưa rõ nguyên nhân:** `thong_tin_khach`, "nút Facebook trong ghi chú đủ cao để bấm" ở màn 390, trượt 1 lần khi chạy cả loạt. Chạy lại 43 lần, có 39 lần lúc máy quá tải, đều 191/191. Chỉ là độ cao nút, không dính tiền. Bài thử nay in số đo khi trượt, điều kiện kiểm giữ nguyên.
- **Chưa chạy được:** ba bài nối PostgREST (máy thử không có PostgREST). Chưa thử trên bản thử, bản chính, Google Apps Script thật, điện thoại thật, dữ liệu thật.

### 26/12/2026, Sửa gộp các lỗi kho Codex và Antigravity nêu khi soát bản gộp `b0efd1b` (chủ DUYỆT trong ứng dụng 11:49; điểm quay lại `20548ae`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

- **Bốn lựa chọn của chủ:** (1) sửa luôn các lỗi hai máy cùng ghi; (2) lần giao thẳng đã có hàng về kho và đã kiểm đếm thì khóa, không cho bỏ, ghi nhầm thì điều chỉnh nợ xưởng, có lý do; (3) ghi kho giống hệt trong 30 phút thì app hỏi lại, vẫn bấm ghi được; (4) lỗi lệch dòng chiết khấu trên phiếu (Codex 7) để sau.
- **Sửa thẳng trong các tệp migration chưa chạy ở đâu.** Không sửa `20261223100000`, `20261224100000` (đã chạy). Không thêm bảng, cột, quyền. Hàm đổi tham số chỉ có một bản.

| Mục | Commit | Trước | Nay |
|---|---|---|---|
| 1. Codex 4, Antigravity A-1 | `aaed9b0` | Bỏ được lần giao thẳng dù hàng đã về kho và đã đếm: mất hàng, mất nợ | Khóa, chỉ sang điều chỉnh nợ xưởng |
| 2. Codex 3 | `4ab02fa` | Bớt số giao thẳng mà hàng khách trả đã bán tiếp: nợ xưởng giảm thiếu | Giảm đúng số bớt |
| 3. Tự kiểm B1 | `56538c7` | Không thấy hai lỗi trên | Báo cả hai |
| 4. Codex 1 | `ea15924` | App tự tính phần xưởng, phần kho, quên trừ hàng khách trả | Máy chủ tính, app chỉ hiện |
| 5. Antigravity A-2 | `e25e956` | Vừa đổi giá vừa tăng số thì không hỏi nguồn hàng | Bắt nói nguồn |
| 6. Codex 2 | `1a5e940` | Giao thẳng theo số cũ khi đơn vừa đổi ở máy khác | Từ chối, mở lại với số mới |
| 7. Codex 5 | `047370d` | Chuyển vay thành mua theo số cũ | Từ chối, hiện số mới |
| 8. Codex 6 | `69eac33` | Mất kết nối rồi ghi lại là thành hai lần | Hỏi lại, "Vẫn ghi" mới ghi |
| 9. Codex 8, Antigravity A-3 | `b1cd1db` | Nút Bỏ hiện khi máy chủ sẽ từ chối | Nút và máy chủ dùng chung một chỗ kiểm |
| 10. Antigravity A-4 | `6986d58` | Gửi lại cùng mã mà đổi nguồn hàng thì máy chủ báo "đã ghi", nguồn mới không được ghi | Báo khác nội dung |
| 11. Antigravity C-1 | `d34643e` | Nút Gọi ở Hôm nay, Hồ sơ sai số khi ô có hai số | Dùng chung cách lấy số |

- **Bài thử cũ phải đổi vì quy tắc mới:** kho_xem 48 (tên mã lỗi); màn NCC đơn mở lại nay đã có sẵn phần sửa 0,5 kg; màn Kho không còn nút Bỏ ở lô đã trả xưởng; `kho/kiem.mjs` cho thêm đúng một dòng ở `adjustments_base_check`; mọi chỗ gọi giao thẳng, chuyển vay thành mua gửi thêm số đang hiện; các chỗ cố ý ghi giống hệt nhiều lần nay kèm "Vẫn ghi" (kho_don 346, `kho/kiem.mjs`, màn Kho, chuỗi ngẫu nhiên, `mot_nam.sql`); tệp dán có 11 dòng kết quả.
- **Hai điểm nên biết:** đơn đã có lần khách trả thì máy chủ không cho "Đưa về chưa giao" (luật có từ trước), nên ca "trả một phần rồi đưa về" thử bằng hủy đơn. Hàng về rồi bỏ dòng hàng về, sau đó mới kiểm đếm, vẫn tính là đã về: lần giao thẳng bị khóa, đi đường điều chỉnh nợ.
- **Kết quả (26/12/2026, trên `a386a1d`):**
  - 76 bộ thử app và kịch bản: 7.253 mục đạt, 0 trượt; màn Kho 252/252, màn NCC 178/178, `ghi_mot_lan` 144/144. (Con số 7.490 ghi ở lần gộp 25/12 đã cộng nhầm hai bộ SQL trùng tên; đếm đúng là 7.218.)
  - 34 tệp SQL: 2.520 mục đạt, 0 trượt.
  - Trên PostgreSQL 16 và 17.12: tự kiểm 761/761, kho hai kết nối thật 79/79, gộp kho 11/11, khôi phục 13/13, nhập sổ 143/143, chăm khách 141/141, tệp dán tự kiểm 44/44, ô màu 63/63, tệp dán bản thử 65/65 và 66/66.
  - Chuỗi ngẫu nhiên có kho: 1.008 chuỗi, 13.589 bước (4 lượt × 252, hạt giống 41225 đến 41525), 0 vỡ quy tắc, 0 lỗi lạ, tự kiểm sau mỗi bước không báo nhầm. Câu hỏi ghi trùng gặp 98 lần; bỏ lần giao thẳng sau khi khách trả hàng 231 lần.
  - **Thời gian tự kiểm** (`mot_nam.sql`, 11.009 đơn, 41.614 biến động kho, 200.894 dòng nhật ký, lúc máy đang chạy bộ thử khác): 3,7 đến 3,9 giây, hàm cũ 3,8 đến 3,9 giây. Dựng 2.500 đơn có kho: 50 giây, mã cũ 48 giây.
  - Tệp dán bản thử: vẫn 16 migration, nay 380 KB. Tồn kho (B1) hoặc nợ NCC (A13) không đạt sau khi áp thì hủy cả tệp.
- **Chưa chạy được:** ba bài nối PostgREST (máy thử không có PostgREST). Chưa thử trên bản thử, bản chính, điện thoại thật, dữ liệu thật.

### 26/12/2026, Sửa tiếp sau phiên soát `5b167f7` (chủ DUYỆT trong ứng dụng 14:17; điểm quay lại `5b167f7`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

| Mục | Commit | Trước | Nay |
|---|---|---|---|
| 1. Nặng, do `ea15924` | `bbad67b` | Gộp hai giá rồi tách lại, Sửa ghi sai tính nhầm số của dòng khác: sửa 5 thành 8 chỉ gửi +1 | Gửi +3; nợ khách 1.086.800, nợ xưởng 800.000 |
| 2. Nhẹ | `386332b` | Giao thẳng đã sửa hết về 0, hủy đơn: nút Bỏ vẫn hiện, bấm báo xong mà không ghi gì | Không còn nút; máy chủ trả `HH86_STOCK_NOTHING_LEFT`, có câu riêng |
| 3. Nhẹ | `dcffae1` | | Chỉ ghi "Việc để làm sau", chưa sửa |

- **Chốt thêm ở mục 1:** ở từng dòng đơn, phần xưởng + phần kho phải bằng phần sửa được; tổng các nguồn phải bằng số đang hiện. Lệch thì không gửi, có nút "Tải lại".
- **Chuỗi ngẫu nhiên:** thêm kịch bản gộp hai giá rồi tách lại; sau mỗi lần Sửa ghi sai, dòng đã sửa phải đúng số đã nhập, dòng khác không đổi; app đã cho gửi thì máy chủ phải nhận. Mã cũ `a386a1d` trượt 3 trên 24 chuỗi.
- **Kết quả (mã app và máy chủ ở `0829a27`):**
  - 76 bộ thử app và kịch bản: 7.338 mục đạt, 1 trượt. Màn NCC 260/260, màn Kho 256/256. Mục trượt là "nút Ghi tiền cọc đủ cao để bấm" của `gon_man` ở màn 390, đợt này không đụng; chạy lại 8 lần, lúc máy tải nặng, đều 128/128. Chưa chứng minh được nguyên nhân.
  - 34 tệp SQL: 2.540 mục đạt, 0 trượt.
  - PostgreSQL 16 và 17: tự kiểm 761/761, kho hai kết nối 79/79, gộp kho 11/11, khôi phục 13/13, nhập sổ 143/143, tệp dán tự kiểm 44/44, ô màu 63/63, tệp dán bản thử 65/65 và 66/66.
  - Chuỗi ngẫu nhiên có kho: 1.008 chuỗi, 13.467 bước, 0 vỡ quy tắc, 0 lỗi lạ. Gộp hai giá 330 lần, sửa một dòng khi còn dòng giá khác 312 lần, kiểm số từng dòng 3.666 lần, chốt mới không báo nhầm. Lượt hạt giống 41325 chạy lại sau `ef3eff8`: lần đầu không vỡ quy tắc nhưng không gặp ca chuyển ngược giữa hai xưởng, mà mã thoát vẫn là 0; đã sửa cả hai trong bài thử.
- **Chưa chạy được:** ba bài nối PostgREST. Chưa thử trên bản thử, bản chính, điện thoại thật, dữ liệu thật.

### 26/12/2026, Sửa 4 lỗi của nút "Tải lại" trong Sửa ghi sai (Codex soát `0829a27`; chủ DUYỆT trong ứng dụng 17:11; điểm quay lại `888669a`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

| Lỗi | Commit | Trước | Nay |
|---|---|---|---|
| 1. Nặng | `62cd52f` | Dòng đang sửa đã hết, đổi hàng, đổi giá, gộp hoặc tách thì app tự nhảy sang dòng đầu, giữ lý do cũ, Lưu được ngay | Không chọn dòng nào, báo rõ, khóa Lưu tới khi tự chọn; bỏ số, giá, nguồn, lý do cũ |
| 2 | `d219dd1` | Tải lại hỏng thì báo "Đã ghi…", tấm bị ẩn mất | Báo "Chưa tải lại được số liệu"; tấm ở lại, chỉ còn lý do và nút Tải lại, khóa Lưu |
| 3 | `ae6b2ae` | Lấy lại lý do, dòng, loại lúc bấm nút | Giữ đúng thứ gõ, chọn sau cùng, kể cả xóa trống |
| 4 | `b9bfc52` | Đơn đã hủy, chưa giao vẫn mở tấm và gửi được; đơn không còn thì tấm mất, không báo | Tấm chỉ còn lời báo và nút Đóng |

- **Thế nào là cùng một dòng:** đúng sản phẩm, đúng giá, gộp từ đúng những dòng đơn đó. Chỉ khác số kg thì vẫn là dòng đó, hiện số mới. Mở tấm lần đầu vẫn chọn sẵn dòng đầu như cũ.
- **Đụng ngoài hai hàm `fixReload()`, `fixSelect()`:** một dòng CSS để tấm không bị ẩn khi tải lại hỏng; câu trong ngoặc của `reloadAll` khi không ghi gì (trước là "Có lỗi chưa rõ nguyên nhân"); chỗ khóa nút Lưu của tấm. Không đổi công thức tiền, migration, quyền, máy chủ.
- **Bài thử:** thêm 123 mục có giữ chậm phản hồi vào `scripts/thu_trinh_duyet_ncc.cjs`. Mã `0829a27`: đạt 319, trượt 49. Mã mới: 383/383. Từng commit chạy riêng: lỗi 1 đạt 297/297; lỗi 2 còn trượt 6 mục vì gõ lý do trong lúc chờ (là lỗi 3); lỗi 3 đạt 357/357.
- **Kết quả (mã ở `b9bfc52`):**
  - 76 bộ thử app và kịch bản: 7.462 mục đạt, 0 trượt. Màn NCC 383/383 (có ca 5 thành 8 kg: nợ khách 1.086.800, nợ xưởng 800.000), màn Kho 256/256 (có `HH86_STOCK_NOTHING_LEFT`), các bộ logic đạt hết.
  - `kho_sua_gop_kiem_thu.sql` (PostgreSQL 16): 145/145.
  - Chuỗi ngẫu nhiên có kho (hạt giống 41225, 41325, 41425, 41525): 1.008 chuỗi, 13.476 bước, 0 vỡ quy tắc, 0 lỗi lạ; kiểm số từng dòng sau Sửa ghi sai 3.594 lần.
- **Chưa chạy:** các bộ SQL khác, PostgreSQL 17, ba bài nối PostgREST (máy chủ và migration không đổi). Chưa thử trên bản thử, bản chính, điện thoại thật, dữ liệu thật.

### 26/12/2026, Sửa 2 lỗi còn lại của nút "Tải lại" trong tấm Điều chỉnh (Codex soát `888669a..b9bfc52`; chủ DUYỆT trong ứng dụng 23:57; điểm quay lại `14db74e`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

**Nguyên nhân.** Cả hai do `fixReload()` ở `b9bfc52`. Lỗi 1: tải lại xong thì thay luôn số gốc (`base`) bằng số mới, nhưng giữ số người dùng nhập theo số cũ, nên chốt `HH86_DU_LIEU_DA_DOI` của máy chủ không còn gì để chặn. Lỗi 2: tải lại xong thì gọi `fixSelect()`, hàm này điền lại mọi ô theo dòng đơn nên xóa thứ vừa nhập.

| Lỗi | Commit | Nay | Chỗ sửa (`app/js/app.js` ở `f484b34`) |
|---|---|---|---|
| 1. Nặng: trừ hai lần | `1d4b65a` | Dòng đang điều chỉnh đã bị máy khác sửa: nêu số lúc mở và số nay, khóa Lưu tới khi bấm "Đã xem số mới". Dòng khác đổi thì không chặn. Ô chọn dòng nêu thêm số nay | `lineGoods`, `lineNow` 2596; `adjMoved`, `oformHeld` 2732; ô chọn dòng 2894; `fixReload` 3040; nút 7440 |
| 2. Nhẹ: mất ô vừa nhập | `f484b34` | Giữ mọi ô đã nhập: sản phẩm, số, giá, nơi lấy hàng, kg từng nơi, lý do, cả ô xóa trống. Ô chưa nhập hiện số mới. Nơi lấy hàng không còn thì báo, bắt chọn lại | `fixTouched` 2935; `fixRefill` 2942; `fixSettle` 2954; `fixReload` 3026; hai chỗ nghe ô nhập 7456, 7477 |

Câu chữ ở `app/messages/vi.js` 1157–1166. Không đổi công thức tiền, migration, quyền, máy chủ; không lưu gì vào bộ nhớ trình duyệt.

**Lỗi 1, số trong PostgreSQL.** Đơn A 5 kg × 100.000, B 2 kg × 120.000, cùng xưởng, mua 80.000, thu thêm 4,5%. Máy khác đã Giao thiếu B 1 kg, nên số đúng là nợ khách 647.900, nợ xưởng 480.000. Đang chờ tải lại thì đổi loại trên B rồi bấm Lưu dồn (bấm đúp và hai lần submit):

| Loại, số nhập | `b9bfc52`: ghi ngay (khách / xưởng) | Nay, chưa bấm Đã xem | Nay, bấm Đã xem rồi Lưu dồn | Số gốc gửi | Bản ghi thêm |
|---|---|---|---|---|---|
| Giao thiếu 1 kg | 522.500 / 400.000 | 647.900 / 480.000, 0 lệnh ghi | 522.500 / 400.000 | 1.000 / 120000 | 1 |
| Trả hàng 1 kg | 522.500 / 480.000 | như trên | 522.500 / 480.000 | hàm trả hàng không có số gốc | 1 |
| Giao nhầm 1 kg sang hàng khác 90.000 | 616.550 / 400.000 | như trên | 616.550 / 400.000 | 1.000 / 120000 | 2 |
| Đổi giá, giảm 10.000 | 637.450 / 480.000 | như trên | 637.450 / 480.000 | 1.000 / 120000 | 1 |
| Sửa ghi sai, giá 110.000 | mất giá vừa gõ, 0 lệnh ghi | như trên | 637.450 / 480.000 | 1.000 / 120000 | 2 |

- Giao thiếu A khi B đổi: không chặn; 543.400 / 400.000, gốc 5.000 / 500000, một bản ghi.
- Gửi lại cùng mã: `HH86_REQ_ID_DONE`, không thêm bản ghi. Đã xem rồi mà máy khác sửa tiếp: `HH86_DU_LIEU_DA_DOI`, không ghi.

- **Còn lại ở Trả hàng (có từ trước, chưa sửa, muốn sửa phải đổi hàm máy chủ):** `hh86_ghi_tra_hang` không nhận số gốc, nên máy khác sửa đúng khoảng giữa lúc bấm Đã xem và lúc Lưu thì máy chủ không báo dữ liệu đã đổi; chỉ còn chốt không trả quá số đang có.

**Lỗi 2, trước và nay:**

| Ca (đang chờ thì nhập) | `b9bfc52` | Nay |
|---|---|---|
| A 6 kg × 110.000 | về 5 kg × 100.000 | giữ; lưu ra 815.100 / 560.000 |
| Thêm quên ghi, Từ kho, 6 kg × 110.000 | mất hết, chỉ còn lý do | giữ; sửa giá 120.000 rồi lưu ra 1.400.300 / 480.000, kho xuất 6 |
| Hai xưởng: Tám 2 thành 3 | về 2 | giữ 3, chỉ gửi +1 cho Tám; nợ Bảy 560.000, nợ Tám 240.000 |
| Kho lẫn xưởng: kho 2 thành 3 | về 2 | giữ 3, chỉ gửi +1 từ kho, gốc 7.000 / 700000 |
| Xưởng đã chọn không còn giao đơn | mất hết | báo rõ, trống ô nơi lấy hàng, giữ các ô khác |

- Máy khác vừa thêm đúng món, đúng giá đang thêm: phải xem lại, để không ghi hai lần. Phần kho hết: không đổ số của kho sang xưởng.
- Sửa ghi sai mà mới chỉ gõ lý do thì không cần bấm Đã xem: ô số đã hiện số mới, có dòng nhắc "Vừa được sửa từ máy khác".

**Bài thử:** thêm 100 mục vào `scripts/thu_trinh_duyet_ncc.cjs` (từ dòng 476), gửi đủ mã lần gửi và số gốc vào PostgreSQL. Mã `b9bfc52` trượt 34 mục, đạt 422. Mã mới: `1d4b65a` đạt 440/440, `f484b34` đạt 483/483. Có đủ hai xưởng, kho lẫn xưởng, 502, 503, 504, mất mạng, đổi loại và dòng qua lại, đóng rồi mở lại, đóng tấm mở đơn khác (bài cũ).

**Hồi quy ở `f484b34`:** màn NCC 483/483, `kho_sua_gop_kiem_thu.sql` 145/145. Đủ bộ và chuỗi ngẫu nhiên **chưa chạy** ở mã này: chủ duyệt đợt 27 mục tiếp theo và dặn chỉ chạy đủ một lần ở mã cuối của đợt đó.
- **Chưa chạy:** các bộ SQL khác, PostgreSQL 17, ba bài nối PostgREST (máy chủ và migration không đổi). Chưa thử trên bản thử, bản chính, điện thoại thật, dữ liệu thật.
- **Để sau, chưa sửa (chủ dặn):** `hh86Changed` mở dòng đầu; gửi lại cùng `req_id` đổi nguồn; dòng gộp có hàng hỏng.

### 27/12/2026, Sửa 27 lỗi "đè số máy khác" và ghi trùng, mục A1–C6 (chủ DUYỆT trong ứng dụng 00:33; điểm quay lại: app `f484b34`, nhánh `ebf0bc0`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

- **Gốc chung:** tấm đang mở lặng lẽ lấy số mới của máy khác làm số gốc, nên lưu là đè mà không ai biết. Nay số gốc gửi lên là số NGƯỜI DÙNG ĐÃ THẤY, máy chủ so dưới khóa đơn rồi mới ghi; khác thì từ chối, không ghi gì.
- **Chủ duyệt thêm:** migration mới và đổi hàm máy chủ; hàng khách trả bị ghi trùng thì hỏi lại trước khi cộng kho, xác nhận thì vẫn ghi. Không đổi công thức, phân quyền, quy tắc đã duyệt. App cũ `9cd7d82` phải vẫn ghi được.

**Máy chủ (3 migration mới):**

| Migration | Việc |
|---|---|
| `20261227100000_so_goc` | Cột `so_goc` (luôn trống sau khi ghi) ở đơn, dòng đơn, giá vốn dòng, hủy giao, đối chiếu nợ; chốt so và từ chối `HH86_DU_LIEU_DA_DOI`. Hàm trả hàng và hủy giao thêm tham số số gốc, mặc định trống. Khép luôn việc còn lại ở Trả hàng ghi ngày 26/12 |
| `20261227200000_ma_lan_ghi_cuoc_hang_ve` | Mã lần ghi cho Cước gửi/hoàn và Hàng hoàn về; hàng về giống hệt trong 30 phút thì `HH86_NGHI_TRUNG`, xác nhận thì ghi |
| `20261227300000_kho_ncc_so_goc` | Đổi giá lô, giá hàng giao nhầm so với giá đã thấy; giao thẳng từ chối `HH86_STOCK_SOURCE` khi có dòng theo dõi kho mà không nói lấy ở đâu |

- Không gửi số gốc thì máy chủ xử lý như trước (app cũ). Bài thử `so_goc_kiem_thu.sql` mục 1 chạy đúng các lệnh ghi của app cũ.
- Sao lưu, khôi phục, tự kiểm mỗi đêm: không thêm bảng, cột mới tự vào bản sao lưu; **không phải đổi `Code.gs`** vì đợt này.
- Tệp dán cho bản thử dựng lại: dòng Migration nay ghi **"Thêm 17"** (trước là 14).

**App (cùng một cách cho mọi tấm):** số đã đổi thì tấm ghi rõ "trước … nay …", giữ mọi ô đã gõ, khóa Lưu tới khi bấm **Đã xem số mới**. Đang lưu thì khóa cả tấm. Sửa đơn và giá vốn chỉ gửi ô người dùng thật sự đổi.

| Mục | Nay chạy thế nào | Kết quả |
|---|---|---|
| A1 | Sửa đơn chỉ gửi ô đã đổi; số lượng, chiết khấu, ngày giao của máy khác không bị đè | Đã sửa |
| A2 | Ô giá vốn không chạm thì không gửi | Đã sửa |
| A3 | Giao thẳng: dòng mới hiện đúng, bắt chọn xưởng giao hay lấy trong kho | Đã sửa |
| A4 | Dòng đang chọn bị bỏ thì ô chọn để trống (cả ở Hàng hoàn về) | Đã sửa |
| A5 | Cước gửi/hoàn có mã lần ghi, kể cả cước ghi kèm lúc hủy đơn | Đã sửa |
| A6 | Có lần đếm mới thì câu trả lời "hàng có về kho" bị bỏ, phải trả lời lại | Đã sửa |
| A7 | Trả xưởng so với nợ đã thấy; quy tắc trả dư giữ nguyên | Đã sửa |
| A8 | Kiểm đếm so với tồn đã thấy lúc bắt đầu gõ, kể cả lúc tấm đang đọc lại | Đã sửa |
| A9 | Vay thành mua: số kg còn vay đổi thì báo | Đã sửa |
| B1, B2 | Giá lô, giá mua so với giá đã thấy; tấm giá mua hiện giá hiện tại | Đã sửa |
| B3 | Giao thẳng bị từ chối thì giữ giá, xưởng, hạn dùng đã nhập | Đã sửa |
| B4 | Kho, Nhà cung cấp: đang lưu thì không chuyển màn con được | Đã sửa |
| B5 | Giá vốn: máy khác thêm dòng thì hiện dòng mới, không lỗi | Đã sửa |
| B6 | Khớp/Lệch chỉ ghi theo số nợ đã thấy | Đã sửa |
| B7 | Đã giao (hồ sơ và Hôm nay): đơn vừa đổi thì phải bấm lại | Đã sửa |
| B8, B9 | Đưa về chưa giao, hủy giao, hủy đơn: đơn vừa đổi thì báo trước | Đã sửa |
| B10 | Cước giao, đổi ngày giao: không đè. Đổi ngày giao đã dựng lại được trên mã cũ rồi mới sửa | Đã sửa |
| B11 | Thêm dòng gặp mất phản hồi rồi thêm lại: báo dòng đã có, chỉ còn một dòng | Đã sửa |
| B12 | Hàng hoàn về giống hệt trong 30 phút: hỏi lại, chọn "Vẫn ghi" thì ghi | Đã sửa |
| C1, C2, C3 | Đang lưu thì khóa ô ở Sửa đơn, Giá vốn, Nợ đầu kỳ, Đối chiếu tuần. C2 chỉ mất chữ khi gõ xong đã rời ô | Đã sửa |
| C4 | Câu trả lời tháng đã chốt về muộn không làm mất con trỏ | Đã sửa |
| C5 | Nhà cung cấp đang đọc lại thì nút Lưu mờ | Đã sửa |
| C6 | Ô ngày gõ dở được giữ khi màn vẽ lại | Đã sửa |

- Không mục nào phải dừng vì đụng quy tắc, không mục nào không tái hiện được.
- **Bài thử mới** `scripts/thu_trinh_duyet_hai_may.sh`: app thật, PostgreSQL thật, "máy khác" ghi thẳng vào cơ sở dữ liệu lúc tấm đang mở; mỗi mục ở 390 và 1440. Ở `f484b34`: 0/27 mục đạt hết. Mục "Thường" chạy mọi đường ghi khi không ai chen: app cũ `9cd7d82` trên máy chủ mới đạt.
- **Bài thử cũ phải đổi theo cách làm mới:** kiểm đếm, trả xưởng, giao thẳng, Sửa ghi sai nay có thêm bước bấm "Đã xem số mới"; câu trả lời "hàng có về kho" phải trả lời lại sau lần đếm mới; lưu cước giao gửi kèm số gốc.
- **Kết quả một lần ở mã cuối `4af638a`:** 106 bộ thử đạt hết, 11.301 mục đạt, 0 trượt, thêm 35 tệp thử SQL không lỗi. Gồm app, máy chủ trên PostgreSQL 16 và 17, Kho 258/258, NCC 485/485, Hai máy 290/290. Ngẫu nhiên có kho: 1.008 chuỗi, 13.482 bước, 0 sai.
- **Chưa chạy:** 3 bộ qua PostgREST (máy chạy thử không có chương trình này). Bài hai máy chạy câu SQL do `scripts/rest_that.cjs` dịch, không phải PostgREST thật, nên khi lên bản thử phải bấm tay một lượt Sửa đơn, Giá vốn, Đã giao, Khớp.
- **Thứ tự khi lên thật (mỗi bước xin duyệt riêng):** 17 migration trước, app sau. App mới trên máy chủ cũ sẽ không ghi được vì thiếu cột số gốc.

### 27/12/2026, Điều chỉnh đơn khi máy khác vừa ghi: F01–F05 và "đã trả lúc 8:30" (điểm quay lại `41cbcfa`; **chỉ app, trên nhánh, số giả, chưa áp lên đâu**)

**Chủ yêu cầu 27/12 01:03:** đã trả lúc 8:30, tới 8:32 màn chưa tải lại vẫn hiện chưa trả; bấm trả thì app phải báo đã trả lúc 8:30 rồi, không ghi thêm. F01–F05 là 5 lỗi Codex tìm thấy ở `14db74e..f484b34`.

**Sửa gốc:** bốn cách vá riêng của Sửa ghi sai bỏ hết, tấm Điều chỉnh dùng chung cách "số gốc" với các tấm khác.

- Bản chụp **cả đơn** là số người dùng đã xem: mọi dòng (kg, giá, tiền), mọi điều chỉnh, lần giao, hàng hoàn về, nơi lấy hàng. Chỉ thay khi mở tấm hoặc bấm **Đã xem số mới**; tải lại không thay.
- Đơn khác bản chụp ở bất kỳ chỗ nào thì khóa Lưu, nêu máy khác vừa ghi gì, lúc mấy giờ. Đổi dòng, loại, sản phẩm, giá không làm mất khóa.
- Ngay trước khi gửi, app đọc lại các điều chỉnh của đơn (thêm nơi lấy hàng khi Sửa ghi sai). Khác thì không gửi; đọc không được thì không gửi, báo chưa kiểm được. Một hàm dùng chung cho nút, Enter, bấm đúp.
- Ô đã gõ hoặc xóa trống không bao giờ bị điền số khác. Số gõ gắn với từng nơi lấy hàng; nơi đó mất thì bỏ số và nói rõ, không chuyển sang nơi khác.
- Số gốc gửi máy chủ lấy từ chính bản chụp đó. Không đổi công thức tiền, không đổi máy chủ.

| Mục | Mã cũ `f484b34` | Nay |
|---|---|---|
| F01 | "Thêm sản phẩm quên ghi" ghi trùng 6 kg | Phải xem lần ghi của máy kia, 0 lệnh; nợ khách 1.400.300, kho xuất 6 |
| F02 | Xưởng đổi sang kho cùng kg: app gửi luôn từ kho | Khóa, bỏ số đã gõ cho xưởng, báo rõ; cả khi chưa tải lại lần nào |
| F03 | Phần kho mất thì ô 6 tự thành 5, ô trống tự có số | Giữ 6, trống vẫn trống, 6,125 giữ nguyên; nợ khách 815.100, nợ xưởng 560.000 |
| F04 | Đổi giá 500.000 còn 450.000, không hỏi | Phải xem; +1 kg ghi 90.000 và thu thêm 4.050 |
| F05 | Trả hàng không gửi số gốc | Gửi số đã xem; máy chủ từ chối thì cả lần trả lẫn cước không ghi |
| Trả lúc 8:30 | 8:32 bấm trả là ghi thêm lần nữa | "Hàng này đã trả rồi: 2 kg lúc 08:30, đã duyệt. Còn 3 kg." Lần bấm chưa ghi, khóa Lưu |
| Trả lần khác | Không hỏi | Hiện sẵn các lần trả trước (duyệt, chờ duyệt; không tính lần bị từ chối); bấm Lưu hỏi một lần, chọn Không ghi thì 0 lệnh. Không giới hạn 30 phút |
| Duyệt trả hàng (Hôm nay) | Đã có lần trả khác vẫn duyệt luôn | Kiểm với máy chủ trước; đã xử lý hoặc đơn vừa đổi thì không duyệt; có lần trả khác thì hỏi |

**Bài thử cũ phải đổi vì ngược cách làm mới** (đều là "đơn đổi mà không hỏi", nay phải bấm Đã xem số mới), ở `thu_trinh_duyet_ncc`:

- "B đổi, đang Giao thiếu A: không chặn"; "đổi dòng, đổi loại qua lại: A tự do" (4 loại); "nhập A 6 kg × 110.000: không bắt xem lại"; "Thêm sản phẩm quên ghi: giữ đủ"; "Hai xưởng: không bắt xem lại"; "Kho lẫn xưởng".
- Tải lại xong rồi lưu luôn: "B trả hết", "B đổi giá", "B chỉ đổi số", 6 ca tải lại hỏng rồi được, 7 ca gõ trong lúc chờ (lý do, dòng, loại, bấm hai lần, phản hồi ngược), "giao lại y như cũ", "nơi lấy hàng đổi", "tải hỏng rồi được, giữ ô". Số ghi ra, nợ khách, nợ xưởng trong các ca này giữ nguyên như cũ.
- `thu_trinh_duyet_ma_lan_ghi`, ca "Sửa ghi sai trên số cũ": người khác nay chen đúng lúc giữa lần kiểm cuối và lệnh ghi, vì chen sớm hơn thì app đã tự dừng.

**Còn hở, rất hẹp:** nơi lấy hàng của một dòng đổi (kg và tiền không đổi) đúng trong khoảnh khắc giữa lần kiểm cuối của app và lệnh ghi thì máy chủ chưa thấy, vì số gốc máy chủ so chỉ có kg và tiền. Chủ bảo để sau (27/12/2026), đã ghi ở "Việc để làm sau". Mọi trường hợp kg hoặc tiền đổi thì máy chủ đã chặn.

**Việc để làm sau:** 4 máy dồn lệnh liên tục vào cùng một đơn thì khoảng 5 trên 3.681 lần bị cơ sở dữ liệu từ chối vì khóa chéo (deadlock); lần đó không ghi gì, số vẫn khớp, bấm lại là được. Chưa sửa.

**Kết quả ở mã app cuối `ba49da4`** (các commit sau chỉ sửa bài thử và docs):

- 106 bộ thử đạt hết, 11.513 mục, thêm 35 tệp thử SQL không lỗi. Kho 258/258, NCC 509/509, Hai máy 475/475 (38 mục, 390 và 1440). App máy tính và điện thoại, PostgreSQL 16 và 17.
- Ngẫu nhiên 1.008 chuỗi, 13.469 bước (có kho và không kho chạy song song): 0 lần vỡ quy tắc, 0 lỗi lạ.
- Ngẫu nhiên hai máy trên app thật (mới): lượt cuối 90 chuỗi, 192 lệnh được nhận, 183 lần bị giữ lại, 0 lệnh gửi khi người dùng chưa xem số mới. Mã cũ `f484b34`: 12 chuỗi có 16 lệnh sai.
- **Phải nói rõ:** lượt lớn lần đầu có 4 bộ web và cả 4 lượt ngẫu nhiên báo trượt, không cái nào do app: hai bộ bị trùng cổng; `ghi_mot_lan` gặp câu hỏi mới "lần trả khác" nên phải thêm bước trả lời; bài hai máy đọc màn quá sớm khi máy chạy chậm và quá giờ cho phép; bộ ngẫu nhiên rút hàm theo tên cũ trong `app.js`. Đã sửa bài thử rồi chạy lại các bộ đó, không chạy lại cả lượt.
- **Chưa chạy:** 3 bộ qua PostgREST (máy thử không có chương trình này), nên khi lên bản thử phải bấm tay một lượt.

## 27/12/2026 — Ba lỗi máy chủ Codex nêu khi soát `9cd7d82..14db74e` (chủ DUYỆT sửa)

Nhánh `claude/sua-3-loi-may-chu`, tách từ `ebf0bc0`. Chỉ sửa máy chủ, bài thử, tài liệu; không sửa `app/js`, không thêm bảng hay cột, không tính lại số đã ghi. **Chưa áp lên bản thử, bản chính.** Mọi số dưới đây là số giả.

### Lỗi 1. Chuyển kg giữa hai dòng cùng giá, thêm trước bớt sau thì sai nợ khách

- **Vì sao:** tiền tính lúc từng bản ghi được thêm. Phần thêm đứng trước thì chưa thấy phần bớt, nên lấy giá thực của dòng nhận.
- **Sửa** (`20261228000000`): xong cả câu lệnh thì tính lại phần thêm của lần chuyển, trước khi tiền dư, kho, nhà cung cấp chạy. Quy tắc giữ nguyên. App gửi phần bớt trước nên số app xem trước không đổi.
- **Ca Codex** (A, B mỗi dòng 4 kg × 500.000, giảm giá A 100.000, thu thêm 4,5%, chuyển 1 kg): thêm A rồi bớt B trước ra nợ 4.049.375, thêm B rồi bớt A trước ra 4.101.625; nay cả bốn thứ tự đều 4.075.500.
- **Một phần bớt chia cho nhiều phần thêm mà không đủ:** chia theo thứ tự dòng trong đơn (giờ tạo dòng, rồi mã dòng), không theo thứ tự bản ghi.
- **Tự kiểm** (`20261228100000`): bắt cả hai ca sai. Phân biệt lần ghi cũ và mới bằng nhật ký: bản ghi có cột `nguon` trong nhật ký là ghi theo quy tắc giá thực, chỉ được khớp công thức mới. Dựa trên việc `20261222900000` và `20261224200000` lên máy chủ cùng một lượt (tệp dán tay làm đúng như vậy).

### Lỗi 2. Đưa đơn về chưa giao sau kiểm đếm, dòng bù lấy nhầm lô

- **Vì sao:** hàng trả về đúng lô đã xuất, còn dòng bù kiểm đếm lấy theo lô cũ trước. Tổng vẫn đúng nhưng từng lô sai, nên đơn sau sai giá vốn.
- **Sửa** (`20261228200000`): bù đúng những lô vừa nhận lại; thêm hàng cho đơn sau khi đếm thì xuất ở đúng lô vừa bù. Áp dụng cho mọi đường dùng chung: giao thiếu, giao nhầm, sửa ghi sai, hủy vì hàng chưa đi, đưa về chưa giao. Tồn tổng, câu hỏi "Hàng có về kho không?" không đổi.
- **Ca Codex** (lô A 5 kg × 90.000, lô B 5 kg × 190.000): đưa đơn 2 về, giao đơn 3 là 3 kg. Trước: giá vốn đơn 3 là 370.000, còn A 0, B 4. Nay: 270.000, còn A 2, B 2; đổi câu trả lời sang Có thì A 2, B 5.
- **Tự kiểm** (`20261228250000`): B1 so từng lô của dòng bù với lần trả hoặc lần xuất ngay cạnh nó trong sổ kho, không gọi hàm ghi.

### Lỗi 3. Hai dòng hàng hoàn trong một câu lệnh, mất nguồn kho và giá vốn

- **Vì sao:** kho chạy cho dòng đầu thì đã thấy cả dòng sau, nên tính luôn phần của dòng sau theo nguồn và lô của dòng đầu.
- **Sửa** (`20261228300000`): ghi xong cả câu lệnh mới tính kho, lần lượt từng dòng theo thứ tự các lần trả. Đơn giao trước khi bật kho vẫn sinh lô "khách trả hàng", nay mỗi dòng một lô như ghi riêng. Không từ chối thêm trường hợp nào.
- **Ca Codex** (1 kg xưởng 80.000 và 1 kg kho 90.000, trả cả hai trong một câu, rồi giao đơn mới 2 kg). Trước: giá vốn 80.000 và 1 kg chưa có giá. Nay: 170.000, đủ giá.
- **Tự kiểm** (`20261228350000`): B1 kiểm từng dòng hàng hoàn đúng số, và mỗi lần trả đúng phần xưởng, phần kho.
- **Giữ nguyên, để làm sau:** bỏ hai dòng hàng hoàn trong một câu lệnh. App chỉ gửi từng dòng.
- **Có từ trước:** hai người cùng gửi nhiều đơn trong một câu, ngược thứ tự nhau, thì máy chủ có thể từ chối trọn một câu (khóa chéo). Không ghi nửa chừng. App không gửi kiểu này.

### Kiểm lại cả ba lỗi (27/12/2026)

- Mọi bộ thử SQL cũ, bộ kho, tự kiểm, bài trình duyệt Kho và Nhà cung cấp đều đạt. Riêng `dan_tay` trượt đúng một mục: `len_ban_thu.sql` chưa gồm sáu file mới. **Chủ ý chưa dựng lại**, dựng sau khi gộp với nhánh nợ đầu kỳ.
- Dựng thử tệp đó ở thư mục tạm: đạt 64/65. Mục trượt là câu "Thêm 14" trong `len_ban_thu.md`, nay thành 20. Khi dựng bản cuối phải sửa số này trong `len_ban_thu.md` và bài thử.
- Tự kiểm chậm thêm khoảng 20 phần nghìn giây (147 lên 168) trên 196 đơn giả.
- Chuỗi ngẫu nhiên so từng lô chỉ ở lúc đưa đơn về và lúc trả lời Có; các bước khác vẫn so tồn, số từng dòng đơn và nợ nhà cung cấp. Giá vốn từng lô do bài thử cố định và tự kiểm lo.

### 27/12/2026, Gộp nhánh ba lỗi máy chủ vào nhánh số gốc (chủ DUYỆT; điểm quay lại `59e8932`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

- Gộp `claude/sua-3-loi-may-chu` (`f7c470b`, 6 migration `20261228000000` tới `20261228350000`) bằng commit `83dbce4`. Chỉ `docs/plan.md` phải ghép tay, giữ đủ hai phần. Không đổi migration nào.
- **Chưa gộp** nhánh cửa Claude và nhánh tính tổng.
- **Tệp dán bản thử** dựng lại, gồm 25 migration. Bản thử đã có tự kiểm và ô màu nên dòng Migration ghi **"Thêm 23"**. Bài thử nay tự lấy số này từ kết quả chạy tệp rồi so với `len_ban_thu.md`, quên sửa hướng dẫn thì trượt.
- **Chỗ hai nhánh cùng chạm** có bài thử riêng `supabase/tests/gop_so_goc_kho_kiem_thu.sql`, 45 mục:
  - Chuyển kg có số gốc và mã lần ghi, thêm trước bớt sau: nợ đúng 4.075.500; gửi lại không ghi đôi; máy kia còn số cũ thì bị từ chối; số gốc của lần sau là số đã tính lại; trả hàng, hủy đơn, đối chiếu nợ cũng so với số đó.
  - Hàng hoàn về nhiều dòng một câu có mã lần ghi: đúng nguồn từng dòng; một dòng trùng thì từ chối cả câu, kho không đổi; "Vẫn ghi" thì ghi đủ.
  - Đưa về chưa giao có số gốc, sau kiểm đếm: từng lô đứng yên.
- **Một bài thử của nhánh kia vỡ khi gộp** (`kho_dung_lo`): bài giao thẳng một phần đơn mà không nói dòng còn lại lấy từ kho, quy tắc mới từ chối. Sửa bài thử, không sửa mã.
- **Thứ tự khi lên thật:** 23 migration trước, app sau, mỗi bước xin duyệt riêng.
- **Hai chỗ sai trong bài thử, lộ ra khi chạy ngẫu nhiên trên bản gộp; đã sửa bài thử, không sửa mã:**
  - `kho_doi.cjs` chụp từng lô sau khi lệnh đưa về đã chạy ở bên có kho, nên "trước" và "sau" luôn giống nhau: phần so từng lô ghi ở mục kiểm lại ba lỗi máy chủ **chưa từng kiểm được gì**. Nay chụp trước lệnh. Bốn lượt ngẫu nhiên được chạy lại từ đầu.
  - Kịch bản chuyển kg có thêm hàng từ kho nhưng không báo cho bộ thử, nên máy chủ từ chối đúng quy tắc (`HH86_STOCK_SOURCE`, dòng có cả hàng kho lẫn hàng xưởng) lại bị coi là lỗi.

**Kết quả trên bản gộp** (đủ bộ chạy ở `3d9e149`; sau đó chỉ đổi 3 tệp bài thử và docs, không đổi app hay migration; bài hai máy và ngẫu nhiên chạy lại ở mã bài thử đã sửa):

- 106 bộ thử đạt hết, 11.582 mục; thêm 38 tệp thử SQL, 2.800 mục, 0 trượt. Kho màn hình 258/258, NCC 509/509, kho máy chủ 89/89, tự kiểm 788/788, tệp dán bản thử 65/65 (PostgreSQL 16) và 66/66 (17).
- Hai máy: lượt đầu 474/476, chạy lại riêng từng khổ thì trượt thêm một mục khác; đều do bài thử đọc màn trước khi máy chậm vẽ xong. Sửa bài thử rồi chạy lại trọn bài: 476/476.
- Ngẫu nhiên có kho: hai lượt đầu báo trượt vì hai chỗ sai của bài thử nêu trên. Sửa rồi chạy lại cả bốn lượt: 1.008 chuỗi, 13.650 bước, 0 vỡ quy tắc, 0 lỗi lạ. Cài lại lỗi bù nhầm lô vào máy chủ thử thì bộ này báo trượt (nhờ tự kiểm).
- **Còn mỏng:** so từng lô khi đưa về gặp 28 lần, khi trả lời Có cho cả đơn chỉ gặp 3 lần trong 1.008 chuỗi. Chỗ này dựa chính vào bài thử cố định `kho_dung_lo` (67 mục) và tự kiểm.
- **Chưa chạy:** 3 bộ qua PostgREST (máy thử không có chương trình này); lên bản thử phải bấm tay một lượt.

### 27/12/2026, Ba lỗi Codex nêu khi soát `59e8932` (chủ DUYỆT sửa; điểm quay lại `f8cc052`; **chỉ trên nhánh, số giả, chưa áp lên đâu**)

Cùng một gốc: máy chủ mới so kg và tiền của từng dòng. Hai số đó giống nhau chưa chắc đơn chưa đổi. Nay máy chủ so thêm ba thứ, luôn SAU KHI đã khóa đơn và trong cùng giao dịch ghi: mọi điều chỉnh của đơn (mã và trạng thái), đúng lần giao (thời điểm giao), đơn giá của dòng. Khác thì `HH86_DU_LIEU_DA_DOI`, không ghi gì. Không đổi công thức tiền, nợ, tồn, lãi hay quyền. App cũ `9cd7d82` không gửi các số này thì máy chủ chạy như trước. Hàm `private.adjust_pool_settle` không đụng tới (phiên khác làm).

- **Lỗi 1. Duyệt trả hàng khi hộp hỏi đang mở** (migration `20261228400000`). Máy khác ghi thêm lần trả lúc hộp "Vẫn duyệt?" đang mở, bấm Vẫn ghi vẫn duyệt: nợ 334.400 thành 125.400. Nay app duyệt điều chỉnh bằng hàm `hh86_ghi_duyet_dieu_chinh`, gửi kèm lần giao và mọi điều chỉnh người duyệt đang thấy. Khác thì yêu cầu vẫn chờ, app tải số mới và báo máy khác vừa ghi gì, mấy kg, lúc mấy giờ. Bắt cả khi tổng kg và tiền tình cờ bằng nhau, và khi hai máy cùng duyệt. Từ chối yêu cầu thì vẫn như cũ (không đổi số nào của khách).
- **Lỗi 2. Tấm mở từ lần giao cũ ghi vào lần giao mới** (migration `20261228410000`). Máy khác đưa đơn về rồi giao lại y hệt thì kg và tiền không đổi, nên lần trả của lần giao trước vẫn ghi được: 522.500 thành 313.500. Nay trả hàng, giao thiếu, giao nhầm, đổi giá, Sửa ghi sai đều gửi kèm lần giao và mọi điều chỉnh đã thấy (cột `order_adjustments.so_goc`, luôn trống sau khi ghi; tham số cuối `p_so_goc` của hàm trả hàng). Cước kèm nằm cùng giao dịch nên cũng không ghi. Mã lần ghi vẫn kiểm trước: gửi lại đúng `req_id` đã ghi thì nhận kết quả cũ. Tấm nói rõ "đưa về rồi giao lại lúc …".
  - Làm thêm vì cùng gốc lỗi, không nằm trong danh sách của Codex: **Hủy việc giao** mở từ lần giao cũ cũng bị từ chối, không hủy nhầm lần giao mới.
- **Lỗi 3. Dòng rất nhẹ, giá đổi mà tiền làm tròn không đổi** (migration `20261228420000`). 0,010 kg × 100.000 và × 100.040 đều là 1.000 đ, nên sửa thành 100 kg thì máy chủ ghi 10.454.180 trong khi màn hiện 10.450.000. Nay số gốc của dòng có thêm `unit_price`, máy chủ so riêng; app báo giá cũ và giá mới. Lưu nhiều bước thì số gốc đi theo từng bước: máy khác đổi giá giữa hai bước thì các bước sau dừng lại.

## 27/12/2026 — Lỗi thứ tư ở máy chủ: chuyển kg kèm giao thiếu (Codex soát `f7c470b`, chủ duyệt sửa)

Nhánh `claude/sua-loi-4-may-chu`, tách từ `1b58319`. Số giả, chưa triển khai, không đụng app.

- **Lỗi:** một câu ghi vừa chuyển 1 kg từ B sang A vừa báo A thiếu 1 kg. Nợ ra 3.579.125 hoặc 3.573.900 tùy bản ghi nào đứng trước. Thử đủ sáu thứ tự thì năm thứ tự sai, kể cả khi phần thiếu đứng trước phần chuyển.
- **Vì sao:** bản sửa lỗi 1 chỉ tính lại phần chuyển, không tính lại phần thiếu lấy tiền theo chính dòng vừa đổi.
- **Sửa** (`20261228450000`): trong một lần gửi có chuyển kg, phần chuyển có hiệu lực trước phần bớt và đổi giá cùng dòng, rồi tính lại mọi bản ghi phụ thuộc. Mọi thứ tự ra 3.573.900. Không từ chối thêm trường hợp nào.
- **Tự kiểm** (`20261228460000`): dữ liệu 3.579.125 do mã cũ ghi đều bị báo ở A1, kể cả ca trước đây lọt.
- **Giữ như trước:**
  - Đổi giá và giao thiếu cùng một dòng vẫn theo thứ tự gửi với nhau, vì hai thứ tự là hai việc khác nhau.
  - Bán hàng gửi chờ duyệt: mỗi loại duyệt riêng, tiền theo thứ tự duyệt. Duyệt giao thiếu trước rồi mới duyệt chuyển kg thì ra 3.579.125; số đã duyệt không bị sửa lại.
  - Số bớt vượt số dòng đang có lúc ghi vẫn bị từ chối, dù phần thêm đứng sau trong cùng câu.
- `len_ban_thu.sql` đã dựng lại sau khi gộp, gồm cả hai migration này.


### 27/12/2026, Sửa 10 lỗi Antigravity báo trên `f484b34` (chủ cho phép trong ứng dụng; nhánh `claude/sua-loi-anti-2712`, điểm quay lại `3d9e149`; **chỉ app, số giả, chưa triển khai**)

Mục 1 đến 10 không đụng migration, máy chủ, `logic.js`; mục 11 có sửa cách đếm trong `logic.js`. Từng lỗi được làm lại trên `3d9e149` trước khi sửa, bằng bài thử mới `scripts/thu_trinh_duyet_sua_loi_2712.cjs` (máy tính 1440, điện thoại 390; chạy riêng một mục bằng `MUC=`).

| Mục | Làm lại trên mã cũ | Nay |
|---|---|---|
| 1. Tên gọi tắt (nặng) | Trượt đủ ba kiểu | Đang lưu thì khóa ô. App đọc lại tên trước khi ghi; máy khác vừa sửa thì chưa ghi, báo tên trước và tên nay. Phản hồi cũ về muộn không đè tên mới |
| 2. Giao thẳng, đơn đã giao hoặc hủy ở máy khác | Trượt | Đóng tấm, hồ sơ báo đơn số mấy, đã giao hay đã hủy, chưa ghi gì. Đang gửi hoặc lần gửi chưa rõ thì vẫn như cũ |
| 3. Bốn tấm nhập khách | Trượt | Đang gửi thì khóa mọi ô, chừa nút Hủy. Lỗi thì mở lại, giữ chữ |
| 4. Mất phản hồi rồi bấm lại | Trượt, thành hai dòng | Chỉ một dòng. **Sửa được ở app**, xem dưới |
| 5. Bật kho rồi quay lại hồ sơ | Đúng lối đã báo thì **đã hết**. Còn trượt ở hai lối: bật ở máy khác, và bật lúc hồ sơ đang đọc kho dở | Có nút Giao thẳng ở cả ba lối |
| 6. "0 kg" | Trượt | Ghi "Tồn không đổi" ở dòng và ở câu báo bỏ dòng |
| 7. Nút Chuyển loại | Trượt | Chỉ sáng khi có từ 2 sản phẩm cùng đơn vị; ô chọn cũng chỉ liệt kê các sản phẩm đó |
| 8. Chưa có nhà cung cấp | Trượt | Nhắc, có nút sang màn Nhà cung cấp. Tính cả khi chỉ còn nơi đã ẩn |
| 9. Thanh dưới | Phông thường thì cách nhau 10 px, **phông chữ rộng thì đè 4 px** | Năm mục rộng theo chữ, cách nhau từ 6 px ở mọi cỡ 320 tới 430 px với cả hai loại phông |
| 10. Màn Kho | Trượt, rộng hết màn | Tối đa 860 px |

**Mục 4 làm thế nào.** App tự đặt mã dòng (`id`) khi ghi liên hệ, đối chiếu số dư, đối chiếu tuần. Lần chưa rõ thì nhớ mã trong 30 phút. Bấm lại thì đọc theo mã trước: đã có đúng nội dung thì coi là đã lưu; chưa có thì ghi lại cùng mã, lần trước có về muộn cũng bị từ chối; đã có mà nội dung khác thì báo rõ, chưa ghi thêm, bấm lần nữa mới ghi dòng mới. Đã thử trên PostgreSQL tạm với vai trò chủ và bán hàng: máy chủ giữ mã app gửi và từ chối mã trùng (`23505`).

- **Giới hạn:** app tải lại trang thì quên mã, khi đó phải xem hồ sơ trước khi ghi lại, như trước. Trong 30 phút sau một lần chưa rõ, ghi một việc khác nội dung cho đúng khách đó sẽ gặp câu báo "lần trước đã ghi" một lần.
- **Một phép thử cũ đổi theo mục 2** (`thu_trinh_duyet_kho.cjs`, "Người khác vừa bấm Đã giao"): trước chờ câu lỗi trong tấm, nay chờ tấm đóng và lời báo ở hồ sơ.
- **Kết quả thử:** bài mới 330 đạt, 0 trượt. Mọi bộ trình duyệt và logic có sẵn đều đạt ở 390 và 1440, gồm ba bộ chạy hàm SQL thật trên PostgreSQL tạm: Kho 259, Nhà cung cấp 509, Hai máy 476. Chưa thử trên máy thật.

**Mục 11, đơn khách đã trả lại hết hàng (27/12/2026, chủ chọn "Bỏ ra").** Đơn đã giao mà không còn món nào thì không tính vào "số đơn" ở Báo cáo: thẻ đầu màn, từng ngày trong Danh sách đơn. Trước đây app vẫn đếm.

- **Không đổi:** kg, tiền hàng, cước, lãi lỗ, số khách. Đơn vẫn nằm trong danh sách, có nhãn "đã trả hết, không tính vào số đơn", vẫn tìm và mở phiếu được. Thẻ đầu ghi thêm "Không tính … đơn khách trả lại hết hàng" để số đơn và danh sách không lệch nhau khó hiểu.
- **Vẫn đếm:** trả một phần (dù còn rất ít), lần trả còn chờ duyệt, giao nhầm đã ghi sang hàng khác, đơn chỉ có hàng theo hộp, hàng hỏng khách chịu tiền.
- **Khối "Lãi lỗ các đơn giao trong kỳ" giữ cách đếm cũ**, vì cước và chi phí của đơn trả hết vẫn nằm trong số lãi; khối có dòng ghi rõ điều đó.
- **Chưa đổi, cần biết:** "Số đơn đã giao" ở hồ sơ khách (`orderCount`) vẫn đếm đơn trả hết. Số này còn dùng để tính chu kỳ mua lại, nên đổi thì phải tính cả ngày mua gần nhất. Để riêng, chờ chủ.
- **Màn Chốt tháng cũng chưa đổi:** số đơn ở đó do máy chủ tính (`private.month_figures`), vẫn đếm đơn trả hết, nên có thể nhiều hơn số đơn ở Báo cáo. Đổi thì phải sửa máy chủ và các tháng đã chốt giữ số cũ. Chờ chủ.
- **Máy chủ:** `hh86_bao_cao` ở nhánh `claude/elegant-mayer-93h7gm` sửa cùng quy tắc, chưa áp lên đâu.
- **Bài thử:** `scripts/kiem_don_tra_het.mjs` (18 phép; trên mã cũ trượt 6) và mục 11 của `scripts/thu_trinh_duyet_sua_loi_2712.cjs`.
- **Kết quả thử mục 11:** bài đợt này 350 đạt, 0 trượt; mọi bộ trình duyệt và logic có sẵn đạt ở 390 và 1440, gồm Kho 259 và Nhà cung cấp 509 trên hàm SQL thật. Bộ Hai máy không chạy lại (chạy ở `645371c`: 476 đạt). So với hàm máy chủ đã sửa: 228 chuỗi ngẫu nhiên, số đơn khớp hết. Chưa thử trên máy thật.

### 27/12/2026, Đợt nối tiếp: 9 lỗi nhẹ Antigravity báo trên `59e8932` (chủ cho phép trong ứng dụng; nhánh `claude/sua-loi-anti-2712`, điểm quay lại `48a22c5`; **chỉ app, số giả, chưa triển khai**)

Ba lỗi đã hết từ đợt trước trên nhánh này: nút Chuyển loại khi khác đơn vị, Tên gọi tắt gửi kép và 504, thanh dưới 390 px. Bảy lỗi còn lại đều làm lại được trên `48a22c5` bằng bài 12 đến 18 của `scripts/thu_trinh_duyet_sua_loi_2712.cjs`, rồi mới sửa. Không đụng migration, máy chủ, `logic.js`.

| Mục | Trên mã cũ | Nay |
|---|---|---|
| 1. Chuyển loại, đổi nguồn sang hàng khác đơn vị | Ô đích trống mà Lưu vẫn gửi sản phẩm chọn trước đó | Xóa đích cũ. Đích trống thì báo tại chỗ, không gửi |
| 2. Kiểm đếm, xóa trắng ô có tồn vừa đổi | Khung cũ → mới dính lại, Lưu khóa | Món đó ra khỏi khung; hết món thì ẩn khung, mở Lưu. Con trỏ và chữ đã gõ còn nguyên |
| 3. Chăm khách, máy chủ trả thiếu `nhap_xong`, `da_gui` hoặc `goi` | Lỗi trang ở hồ sơ khách và Cài đặt | Không nhận câu trả lời thiếu, báo "Chưa đọc được" trong Cài đặt; đang có số thì giữ số cũ |
| 4. Chờ duyệt ở Hôm nay | Đổi màn rồi quay lại lúc đang tải thì duyệt được lần hai, thành hai lệnh ghi | Khóa tới khi tải lại xong; tải hỏng cũng mở |
| 5. Hẹn gọi, Phản hồi, Khách mới: gửi nhiều lần trong một nhịp | Gửi ba lần ra ba lệnh ghi | Một lệnh ghi |
| 6. Ô "Chọn loại chi phí" trên điện thoại | Bị cắt chữ ở mọi cỡ 320 tới 430 px với tên loại dài | Loại chi phí và số tiền mỗi ô một dòng |
| 7. "Kỳ trước", "Kỳ sau" ở Đối chiếu tuần | Rớt dòng ở máy hẹp hoặc phông chữ rộng | Luôn một dòng, tên kỳ ở giữa tự xuống dòng. Áp cho cả Báo cáo và Chi phí tháng vì dùng chung thanh |

- **Thấy thêm, chưa sửa:** thêm khách mới trùng tên hoặc số điện thoại, bấm Lưu lần đầu app chỉ cảnh báo, lần hai mới ghi. Bấm đúp thật nhanh thì lần hai coi như đã đồng ý, nên cảnh báo trôi qua. Vẫn chỉ ghi một lần. Đọc mã thấy, chưa làm lại.
- **Phép thử cũ đổi theo mục 4** (`thu_trinh_duyet_phan_hoi_ve_muon.cjs`, S1 và T1): trước duyệt khoản thứ hai ngay lúc khoản đầu đang tải lại; nay phải thấy nút khóa, tải xong mới duyệt tiếp, lời báo vẫn đúng khách.
- **Bộ Hai máy lúc đầu trượt lẻ hai chỗ khi chạy cả bộ:**
  - Mục TRA (gặp 3 lần): app vẫn hiện lời báo đúng, chậm thêm chưa tới nửa giây, bài thử đọc quá sớm. Đã cho bài thử chờ lời báo.
  - Mục Thường, đổi ngày giao (gặp 1 lần ở 1440): tấm đứng ở "Đang lưu…" hơn 8 giây. **Chưa rõ nguyên nhân.** Chạy lặp hơn 15 lần sau đó, cả trên app cũ, không gặp lại. Đợt này không đụng tới đường ghi đó.
- **Kết quả thử:** bài của hai đợt 532 đạt, 0 trượt. Các bộ trình duyệt và logic có sẵn đạt ở 390 và 1440, sau khi đổi S1, T1 (hai bài này chạy lại riêng, 38 đạt). Trên hàm SQL thật: Kho 259, Nhà cung cấp 509, Hai máy 238 ở 390 và 238 ở 1440. Chưa thử trên máy thật.

### 27/12/2026, Gộp đợt cuối trước bản thử, cước ghi trùng, ảnh phiếu (chủ cho phép trong ứng dụng; nhánh `claude/eloquent-hamilton-aedpf3`, điểm quay lại `b60415a`; **đã lên bản thử và bản chính**)

- **Gộp:** `claude/sua-loi-4-may-chu` (`4b209cd`) và `claude/sua-loi-anti-2712` (`e82f5b5`). Số các file migration giữ nguyên.
- **Duyệt ở Hôm nay giữ cả hai bên:** nút khóa tới khi tải lại xong (tải hỏng cũng mở), và lời báo khi đơn đã đổi. Bài thử DUYET3 trượt nếu bỏ một trong hai.
- **Cước gửi/hoàn ghi trùng (chủ DUYỆT):** migration `20261228470000_cuoc_nghi_trung.sql`, thêm cột `return_shippings.dup_ok`. Cùng đơn, cùng trường hợp, cùng số tiền với một dòng còn hiệu lực trong 30 phút thì máy chủ báo nghi trùng, app hỏi "Vẫn ghi?". Dòng cũ gồm cả cước ghi kèm trả hàng, đưa về. "Khách tự trả nhà xe" không hỏi. Đường ghi kèm và app cũ ghi như trước. Máy khác đang trả hàng kèm cước chưa chốt thì chờ rồi mới so.
- **Ảnh phiếu (chủ DUYỆT):** khách trả một phần, số tiền từ hàng triệu và phông chữ rộng thì dòng "Tình trạng" đè chữ. Nay không đủ chỗ thì xuống dòng.
- **Bài thử theo Codex:** C01 (Sửa ghi sai đang gõ, máy khác trả hàng hoặc đổi nguồn xưởng sang kho; lỗi trang đã sửa ở `cd6eceb`), C03 (gửi lại mã trả hàng đã bị từ chối, mã đưa về, sau khi giao lại; đã trả hàng thì không đưa về). Cả hai đạt, không phải sửa mã. C02 ghi ở "Việc để làm sau".
- **Mục F05 từng trượt ở 1440:** do bài thử đọc màn khi app còn "Đang lưu…" trên máy chậm, không phải lỗi app. Đã cho bài thử chờ lưu xong (`b60415a`).
- **Lỗi do đợt trước gây ra, đã sửa ở `cd6eceb`:** tấm Sửa ghi sai trắng khi nơi lấy hàng đổi từ máy khác.
- **Kết quả thử trên `f99b5e3`:**
  - 107 bộ của lượt chính: không bộ nào trượt vì mã. Bộ làm tròn R10 không khởi động được cơ sở dữ liệu tạm, chạy lại riêng đạt 6/6. Trong đó 41 tệp SQL 0 lỗi; dán tay bản chính 44/44, bản thử 65/65 (PostgreSQL 16) và 66/66 (17).
  - Hai máy ở 390 và 1440: 671/672. Dòng trượt là DUYET3 do bài thử đặt giờ giả nhầm dòng, chạy riêng ba lượt đều 20/20.
  - Ngẫu nhiên: 1.008 chuỗi, 13.645 bước, 0 lần vỡ quy tắc, 356 lần chuyển kg kèm giao thiếu trong một lần ghi.
  - Chưa chạy: 3 bộ cần PostgREST, môi trường này không có.
- **ĐÃ LÊN BẢN THỬ (chủ DUYỆT 27/12/2026):**
  - Máy chủ: chủ tự dán `len_ban_thu.sql`, ảnh bảng do phiên điều phối đọc: "ĐÃ LÊN ĐỦ", "Thêm 29". Kiểm lại chỉ đọc cấu trúc: cột mới nhất `return_shippings.dup_ok` đã có. Muốn quay lại máy chủ thì khôi phục bản sao lưu.
  - App: lúc 16:54 giờ Việt Nam, Worker `hh86-app`, dựng từ `bf227cf` (mã như `f99b5e3`): **Version `afc8a806`** (`afc8a806-311d-4186-8dc7-bc5a7c1c83f9`), mã phiên bản `9b18efa6e8feabe1`, **20/20 tệp khớp**, `env: thu`, dải vàng, màn đăng nhập mở được ở 390 và 1440, không lỗi trang. Chưa đăng nhập, không ghi gì. **Bản trước để quay lại:** `b4db98a5`.
  - Bản chính vẫn Version `d79b337e`, không đụng.

### Sửa hai lỗi màn Nhập đơn (chủ cho phép trong ứng dụng 27/12/2026; nhánh `claude/eloquent-hamilton-aedpf3`, từ `8a10547`; chỉ app, **đã lên bản thử và bản chính**)

- **Lỗi 1, SAI TIỀN, có cả ở bản chính (`9cd7d82`):** trên iPhone gõ Đơn giá, Giá vốn thì ô hiện số mới nhưng Thành tiền, Tổng, lãi và đơn gửi đi vẫn là số cũ.
  - Nguyên nhân: app chấm lại số trong lúc gõ; WebKit khi đó không báo sự kiện `change` lúc rời ô, mà hai ô này chỉ đọc ở `change`. Đã tái hiện bằng WebKit thật: chỉ có `input`, `focusout`.
  - Sửa: đọc ô vào đơn ngay khi gõ, đọc lại lúc rời ô và lúc Lưu. Lúc Lưu mà ô khác số trong đơn thì hiện tổng mới, báo, chưa gửi. Luật cũ giữ nguyên: sửa tay, giá phiếu, trả giá vốn về số tự điền thì coi như chưa sửa.
  - Sửa kèm vì cùng chỗ: xóa dòng đang gõ giá thì số đang gõ có thể nhảy sang dòng kế. Nay mỗi ô gắn với đúng dòng của nó.
  - **Đã rà mọi ô tiền khác:** Nhập đơn (chiết khấu, trả ngay, cước, chi phí), Thu tiền, Dùng tiền trả trước, Trả tiền thừa, các tấm của đơn (sửa đơn, giá vốn, điều chỉnh, cước, giao thẳng), Chi phí tháng, Nợ đầu kỳ, Nhà cung cấp, Kho, Đối chiếu tuần, Cài đặt. Các ô này đọc ngay khi gõ hoặc đọc thẳng ô lúc bấm Lưu, không ô nào chỉ dựa vào `change`.
  - Bài thử: `scripts/thu_trinh_duyet_iphone_o_tien.cjs` (chặn `change` như iPhone), `scripts/thu_webkit_o_gia.cjs` (WebKit thật của Ubuntu); `HH86_IPHONE=1` bật cảnh đó cho mọi bộ dùng `mock_bo_cuc.cjs`.
- **Lỗi 2, chặn Lưu đơn:** đơn mới, ô "Chi phí phát sinh" gõ 0 (khách không lấy xốp) thì báo lỗi. **Quy tắc mới:** ở đơn mới, 0 nghĩa là không có chi phí: không ghi dòng nào, Lưu đơn đi tiếp; bấm "Thêm chi phí" với 0 thì xóa ô (cả ghi chú), không báo lỗi. Số âm, chữ sai vẫn chặn. Chi phí của đơn đã lưu giữ quy tắc cũ (khác 0).
- **ĐÃ LÊN BẢN THỬ (chủ DUYỆT 27/12/2026):** lúc 20:44 giờ Việt Nam, Worker `hh86-app`, dựng từ `5409107`: **Version `c69cd468`** (`c69cd468-154c-4c2d-afa5-7a2de288fc77`), mã phiên bản `d4b84a4fd29de1a9`, **20/20 tệp khớp** (lượt so đầu ngay sau khi lên lệch `sw.js`, ba lượt sau khớp đủ), `env: thu`, dải vàng, màn đăng nhập mở được. Không migration, không đổi dữ liệu. **Bản trước để quay lại:** `afc8a806`. Bản chính vẫn Version `d79b337e`, còn lỗi 1. Chưa thử trên iPhone thật.
- **ĐÃ LÊN BẢN CHÍNH (chủ DUYỆT bằng thẻ 27/12/2026):**
  - Máy chủ: chủ tự dán `len_ban_chinh.sql` (nhánh `claude/tep-ban-chinh`, `e64e405`). Theo ảnh lúc 21:48 do phiên điều phối đọc: "ĐÃ LÊN ĐỦ", "Thêm 29", mọi tổng Bằng nhau, Tự kiểm Đạt, kho và nợ nhà cung cấp Đạt / Đạt. Sao lưu ngay trước đó lúc 21:38.
  - App: lúc 21:49 giờ Việt Nam, Worker `hh86-chinh-thuc`, dựng từ `ba5f723` (mã app như `5409107`): **Version `21a38cbf`** (`21a38cbf-8c54-4af8-9828-7dbbd50c790d`), mã phiên bản `d4b84a4fd29de1a9`, giống bản thử, **20/20 tệp khớp**, `env: chinh`, dải xanh, màn đăng nhập mở được. Không đăng nhập, không ghi gì. **Bản trước để quay lại:** `d79b337e-6725-4a0a-93da-96b54681649b` (còn lỗi giá trên iPhone).
  - `hh86-app` không đụng, vẫn `c69cd468`.

### 27/12/2026, Cửa thật cho kênh kế hoạch kinh doanh và chăm sóc khách (chủ yêu cầu 27/12; điểm quay lại `a641578`; **chỉ trên nhánh `claude/friendly-volta-bpi61a`, số giả, chưa áp, chưa đưa lên đâu**)

- **Làm gì:** hai cửa tách nhau, mỗi cửa một khóa, một tài khoản, một công tắc. Kế hoạch chỉ đọc số tổng; chăm khách đọc khách đã tích màu và gửi nháp chờ duyệt. Chi tiết: `docs/cua-duet.md` mục 9.
- **Máy chủ:** một migration mới `20261229100000_cua_ke_hoach.sql`: vai trò `assistant_plan`, công tắc `plan_share_on` (mặc định tắt), nhật ký `plan_calls` (bảng thứ 43, có trong sao lưu), hàm đọc số. Không sửa migration cũ, không đổi đơn, tiền, nợ, kho.
- **Worker mới** `cua-claude/`, tách khỏi `duet-thu`. **App:** thêm công tắc và nhật ký trong Cài đặt, chỉ chủ thấy; máy chủ chưa có phần này thì ẩn.
- **Không làm:** đơn nháp qua cửa.
- **Chưa dựng lại** `supabase/dan-tay/len_ban_thu.sql`, vì tệp đó đang được soát. Nên hai bộ thử tệp dán đang báo lệch (15/16 và 44/65); bỏ migration mới ra thì đạt đủ 16/16 và 65/65. Muốn đưa phần này lên bản thử thì phải dựng lại và soát lại tệp.
- **Chờ chủ quyết:** 3 câu ở `docs/cua-duet.md` mục 9.3 (lãi tháng loại nào, có lưu kết quả tự kiểm không, hai kênh mở ở ứng dụng nào).
- **Chủ chốt 27/12/2026: kênh kế hoạch đọc cả hai số lãi tháng**, lãi sau chi phí của đơn và lãi/lỗ thực (trừ thêm chi phí chung). Dùng đúng số app đang tính. Kênh này suy ra được tổng chi phí chung, không thấy từng khoản.
- **Tạm dừng ở đây (27/12/2026)** để sửa 3 lỗi máy chủ Codex tìm ra. Số migration đổi thành `20261229100000` vì số cũ trùng với phiên nợ đầu kỳ.
- **Chưa chạy:** `supabase/tests/dong_thoi` (cần PostgreSQL chạy sẵn), `ngau_nhien`, `phieu_may_chu`, `khop_lai_thang`, `ma_lan_ghi`, `khoa_khach`, `don_trung`, `trung_gio`, `nghi_trung`, `dan_tay_o_mau`, phần lớn bộ thử trình duyệt, PostgreSQL 17, PostgREST thật, Supabase và Cloudflare thật, Claude nối thật, điện thoại thật.

### 27/12/2026 (tối), Mở cổng cho kênh PTKD, phần 1: cửa đọc số trên bản app đang chạy (chủ yêu cầu 27/12; điểm quay lại `8d30031`; **chỉ trên nhánh `claude/friendly-volta-bpi61a`, số giả, chưa dán, chưa đưa lên đâu**)

- **Gộp** phần cửa vào `8d30031` (bản đang chạy ở bản chính). `app.js`, `logic.js` không đổi một chữ, nên bản sửa giá iPhone và chi phí 0 đ còn nguyên.
- **Tệp dán riêng:** `supabase/dan-tay/cua_ke_hoach_ban_thu.sql`, `cua_ke_hoach_ban_chinh.sql`, từng bước ở `cua_ke_hoach.md`. Cùng khung an toàn với `len_ban_chinh.sql`: sai project thì dừng, thiếu hoặc lạ migration thì dừng, đổi một dòng cũ hay lệch một tổng thì hủy cả tệp. Bài thử: `supabase/tests/dan_tay_cua/chay.sh`.
- `len_ban_thu.sql` giữ nguyên từng chữ và dừng ở `20261228470000`, vì đã dán xong. Phần sau đi bằng tệp riêng.
- **Worker** khai thêm bản chính (`hh86-cua-chinh`), chưa đưa lên. Chỉ mở kênh PTKD trước được: để trống ba giá trị của kênh chăm khách.
- **Phần 2, đơn nháp qua cửa:** làm sau, migration và commit riêng.

### 27/12/2026 (khuya), Mở cổng cho kênh PTKD, phần 2: đơn nháp chờ duyệt (điểm quay lại `8c62f39`; **chỉ trên nhánh `claude/friendly-volta-bpi61a`, số giả, chưa dán, chưa đưa lên đâu**)

- **Kênh PTKD gửi được đơn nháp**, chủ bấm Duyệt trong app thì mở màn Nhập đơn đã điền sẵn, bấm Lưu đơn mới có đơn. Chi tiết: `docs/cua-duet.md` mục 9.4.
- **Bảng mới** `order_drafts` (bảng thứ 44, có trong sao lưu), cột `orders.from_draft_id`, công tắc `settings.plan_draft_on` mặc định tắt. Migration riêng `20261229200000`, tệp dán riêng `supabase/dan-tay/cua_don_nhap_*.sql`; phần 1 lên trước được.
- **Mục "Agent đã ghi"** ở màn Hôm nay (chủ yêu cầu 27/12/2026): mọi nháp hai kênh gửi, có dấu mới, mở được đúng nháp hoặc đơn. Chỉ PTKD và check-hh86-app gửi được nháp; vai trò mới `assistant_check`, địa chỉ `/kiem-app/mcp`.
- **Không đổi** cách tính tiền, giá, nợ, kho, lãi. Đơn gõ tay lưu y như cũ.
- **Chờ chủ quyết:** câu 4, 5, 8 ở mục 7 của `docs/cua-duet.md` và hai điều luôn phải đúng ở mục 9.4 (chưa ghi vào `docs/quy-tac-so-lieu.md`).

### 28/12/2026, Đợt hoàn thiện cuối: năm sửa nhỏ và một tệp dán bản chính (chủ yêu cầu 28/12: "các phần khác còn cần chạy gì e để chạy nốt đi cho xong"; điểm quay lại `4e4cc88`; **chỉ trên nhánh `claude/friendly-volta-bpi61a`, số giả, chưa dán, chưa đưa lên đâu**)

- **Chủ chốt 28/12/2026: phần nhân viên để sau.** Đợt này không đụng.
- **Không đổi** công thức tiền, nợ, lãi, kho, bảng hay quyền. Không migration mới.

| Mục | Commit | Trước | Nay |
|---|---|---|---|
| a. Báo cáo "Đơn hủy và hoàn" | `da65293` | "Tiền hàng giảm" của lần đưa về, hủy đơn đã giao gồm cả phụ thu, còn trả hàng thì không | Cả ba loại chỉ tính tiền hàng |
| b. "Giá vốn đã điều chỉnh" | `a27ac86` | Nhân với số lúc đặt | Nhân với số đã giao sau điều chỉnh đã duyệt, khớp "Giá vốn & lãi" của đơn |
| c. Thêm khách | `0cef648` | Máy khác vừa thêm thì báo trùng mã, bấm lại vẫn lỗi | Tự lấy mã kế tiếp; khách vừa thêm đó trùng tên hoặc số điện thoại thì vẫn hỏi, chưa ghi |
| d. Nhập đơn | `e94cdd5` | Gõ Số lượng rồi chạm Đơn giá phải chạm hai lần (tái hiện bằng WebKit thật) | Chạm một lần là gõ được |
| e. Sổ nợ xưởng | `aed7d8d` | Dòng mua hàng chỉ có số tiền | Thêm số kg và tên hàng của đúng lần ghi đó |

- **Mục e, còn thiếu:** dòng "Mua hàng không qua kho" ghi tay không có tên hàng, số kg, vì máy chủ không lưu; muốn có phải thêm cột. Dòng này vẫn hiện lý do đã gõ.
- **Tệp dán bản chính** `supabase/dan-tay/cua_tat_ca_ban_chinh.sql` (`cac1fdb`): gộp hai tệp riêng, bảng kết quả ghi "Thêm 2" (**nay là "Thêm 3", xem mục Codex soát ngay dưới**), từng bước ở `cua_tat_ca.md`. Ra đúng như dán lần lượt hai tệp; dán nhầm thêm tệp riêng thì tự dừng.
- **Kết quả đủ bộ** (28/12/2026, mã app `e8d864b`; `a1d2222` chỉ sửa bài thử):
  - Máy chủ, PostgreSQL 16: 41 tệp thử SQL (2.916 mục), 20 bộ chạy trên cơ sở dữ liệu tạm, 20 bộ kiểm logic: đạt hết, 0 trượt.
  - Trình duyệt: Kho 259, NCC 513, Hai máy 672 (44 mục), Đơn đang nhập 1.134, Phản hồi về muộn 873 và 50 bộ khác đạt hết. Ô Đơn giá trên WebKit thật 7/7.
  - Ngẫu nhiên có kho: 1.000 chuỗi, 13.437 bước, 0 vỡ quy tắc, 0 lỗi lạ. Hai trong 10 lượt không gặp ca chuyển kg ngược lại giữa hai xưởng; cả 10 lượt gặp 20 lần.
  - **Phải nói rõ:** lần đầu Hai máy đạt 670/672 và bộ Phản hồi về muộn không khởi động được, đều do bài thử: đặt giờ nhầm dòng, đọc màn trước khi tải lại xong (làm chậm máy thì tái hiện được), trùng cổng. Sửa bài thử rồi chạy lại đủ hai bộ đó. Lần chạy chuỗi đầu dồn 250 chuỗi vào một cơ sở dữ liệu nên quá 2 giờ, bị ngắt; chạy lại từ đầu theo 10 lượt nhỏ.
  - **Chưa chạy:** PostgreSQL 17 và 3 bộ qua PostgREST (máy thử không có), iPhone thật.

### 28/12/2026, Codex soát cửa kế hoạch và đơn nháp (`8d30031..4e4cc88`): sửa bốn chỗ (điểm quay lại `d04ee36`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Cả bốn đều tái hiện được trên `d04ee36`. Migration mới `20261229250000_cua_ke_hoach_sua_loi.sql` chỉ thay hàm; hai migration đã dán lên bản thử giữ nguyên. Không bảng, không cột, không đổi công thức tiền, không mở thêm quyền.

| Mục | Commit | Trước | Nay |
|---|---|---|---|
| C01 | `2434940` | Có KH0201 và KH-0201 thì nháp gửi cho KH0201 vào KH-0201 | Mã đúng nguyên văn thì đúng khách đó. Không thì phải ra đúng một khách; từ hai khách trở lên thì không ghi, Agent hỏi lại chủ |
| C02 | `cc9c494` | Kế toán đọc được nội dung nháp trong Lịch sử thao tác | Chỉ chủ thấy. Bảng khác thêm từ `20261229100000` không chép sang nhật ký thay đổi |
| C04 | `fd3d088` | Tên gọi tắt trùng tên thật cũ vẫn được đưa ra | Trùng tên thật hiện tại hay từng dùng thì che, ở cả đọc số, đơn nháp và chăm khách |
| II.2 | `923e4e9` | Cửa đếm cả đơn khách trả lại hết hoặc giao thiếu hết | Không đếm, bằng số ở Báo cáo (chủ chọn "Bỏ ra" 27/12/2026). Số của lần chốt tháng giữ nguyên |

- **Giới hạn của C04:** tên cũ lấy từ nhật ký thay đổi. Bản thử từng xóa nhật ký nên tên cũ trước đó không còn để so.
- **Tệp dán:** bản thử `cua_sua_loi_ban_thu.sql` ("Thêm 1"); bản chính vẫn một tệp `cua_tat_ca_ban_chinh.sql`, nay đủ ba migration ("Thêm 3"). Worker và app có thêm câu báo "hơn một khách cùng khớp".
- **Kết quả (PostgreSQL 16):** mã cũ trượt 32 mục ở bộ đọc số, 11 mục ở bộ đơn nháp. Mã mới: đọc số 384/384, đơn nháp 168/168, tệp dán cửa 283/283, các tệp dán khác 44, 65, 63; chăm khách 286 mục bộ lọc; quyền kế toán 58, nhật ký và quyền 80 + 53 + 55; giao diện đơn nháp 76, lịch sử 60, chăm khách 129, kế toán 68. Không trượt mục nào.
- **Chưa chạy ở mã này:** 1.000 chuỗi, Hai máy, WebKit và các bộ trình duyệt khác (phần này không chạm tới), PostgreSQL 17, PostgREST, Worker thật trên Cloudflare.

**Việc để làm sau** (Codex nêu, đợt này không sửa):

- **C03:** nháp hết hạn đúng lúc chủ đang bấm Lưu thì đơn vẫn thành. Đơn là do chủ chủ động lưu; chặn giữa chừng sẽ để lại đơn dở.
- **II.1:** kênh PTKD và check-hh86-app xem, thay được nháp của nhau. Cả hai đều là kênh của chủ.
- **II.3:** tên gọi tắt chứa địa chỉ ngắn (ví dụ "Số 12 đường A") vẫn được gửi, nếu chính chủ nhập như vậy.
- **Thấy thêm khi sửa:** cửa chăm khách (`private.tro_ly_tim`) cũng bỏ gạch rồi lấy khách đầu tiên, cùng kiểu với C01. Nháp chăm khách không tạo đơn hay nợ, và chủ duyệt mới có hiệu lực.

### 28/12/2026, Codex soát `59be613`: C05, N01, C06 và bộ thử cố định của màn Nhập đơn (chủ duyệt; điểm quay lại `59be613`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Chỉ sửa app. Không migration, không bảng, không đổi công thức tiền hay nợ.

| Mục | Commit | Trước | Nay |
|---|---|---|---|
| C06 | `2ef96a0` | Bán hàng gửi yêu cầu hủy, chủ sửa đơn rồi mới duyệt: "Tiền hàng giảm" sai (trả hoặc giao thiếu 1 kg ra 304.500, tăng giá ra 295.500) | Tính theo tiền hàng của đơn cộng điều chỉnh đã duyệt ngay trước lúc hủy: 200.000, 200.000, 400.000. Đúng cả đơn hủy cũ. Đưa về chưa giao giữ cách tính cũ |
| C05 | `967b69a` | "Trả ngay" tự điền vừa đổi mà bấm thẳng Lưu: ghi thu số mới, không báo | Dừng, báo số cũ và số mới, chưa ghi gì; bấm Lưu lần nữa mới ghi. Số chủ gõ tay thì giữ nguyên |
| N01 | `495b52a` | Số lượng chỉ tính khi rời ô: 1 → 0 → 3 kg mà con trỏ còn trong ô thì tổng vẫn 0, nút Lưu khóa | Tính ngay khi gõ như ô giá, không vẽ lại dòng, rời ô mới làm tròn |

- **C05 áp dụng cho mọi ô làm đổi tổng** (số lượng, đơn giá, chiết khấu, thu thêm), vì cùng một nguyên nhân. Đã chuyển sang ô khác hay bấm chỗ khác, tức là đã thấy số mới, thì Lưu đi thẳng, không hỏi thêm.
- **N01, sửa kèm:** iPhone chạm Lưu mà chưa rời ô, chữ trong ô khác số đơn sẽ tính (ví dụ gõ 1,5 miếng, đơn tính 2) thì cũng dừng và báo.
- **Bài thử cũ phải chỉnh một dữ liệu giả:** đơn #4 của `scripts/kiem_don_huy_hoan.mjs` ghi tiền cũ 900.000 cho đơn 1.000.000 mà không có dòng nào giải thích phần chênh. Đã thêm dòng giảm giá 100.000 cho khớp; số phải ra vẫn là 900.000.

**QUY TẮC (28/12/2026): sửa màn Nhập đơn thì phải chạy `bash scripts/thu_go_so_nhap_don.sh` và đạt hết ở mọi trình duyệt của bộ (từ 29/12/2026 có thêm Chrome chạm cảm ứng).** Mã trả về 77 (thiếu WebKit) chưa tính là đạt.

- Bộ này gõ bằng phím thật và bấm chuột thật trên app thật, PostgreSQL thật, ở Chrome 390, Chrome 1440 và WebKit thật. Tám ô (số lượng, đơn giá, giá vốn, thu thêm, chiết khấu, cước, chi phí, Trả ngay) nhân bốn cách rời ô (chạm ô khác, bấm thẳng Lưu, Enter, không rời).
- Mỗi ca so số tính tay với màn đang hiện, nội dung gửi, PostgreSQL và công nợ. Cuối bài chạy `hh86_tu_kiem` trên các đơn vừa tạo.
- **Kết quả bộ cố định:** mã mới 1.354/1.354. Mã cũ trượt đúng chỗ: trước C05 đạt 1.266/1.353, trước N01 đạt 1.305/1.353, trước `0f1f6ba` (lỗi giá iPhone) đạt 1.169/1.350.
- **Kết quả các bộ khác (mã app cuối):** cả 56 bộ trình duyệt đạt hết, trong đó Hai máy 692, đơn đang nhập 1.134, Trả ngay và ô tiền iPhone 332, phản hồi muộn 134, phản hồi về muộn 873, ghi một lần 149, đơn nháp 76, dán phiếu 250, kế toán giá vốn 68, Kho 259, nhà cung cấp 513, WebKit ô giá 7. 20 bộ tính toán đạt, gồm hủy hoàn 27 (mã cũ 20/27) và điều chỉnh giá vốn 8. `hh86_tu_kiem` 804.
- **Chưa chạy ở mã này:** các bộ máy chủ khác và 1.000 chuỗi (không đổi máy chủ), PostgreSQL 17, PostgREST, Supabase thật, iPhone thật.

### 29/12/2026, Codex soát `59be613..4a5bedf`: C07, C08, N02 đến N06 (chủ duyệt; điểm quay lại `699509d`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Chỉ sửa app và bài thử. Không migration, không đổi quyền, không đổi quy tắc máy chủ, không tính lại số đã ghi.

| Mục | Commit | Trước | Nay |
|---|---|---|---|
| C08 | `a82f919` | Đơn 3 kg x 100.000 chờ duyệt hủy, trả 1 kg cùng lúc duyệt hủy: báo cáo giảm 400.000 | Giảm 300.000 (hủy 200.000 cộng trả 100.000) |
| C07 | `4ae87f8` | Trả ngay tự điền 100.000, sửa thành 3 kg, nhấp đúp Lưu: cú hai thành đồng ý, ghi thu 300.000 | Dừng ở lời báo, 0 lệnh ghi. Bấm lại sau 0,6 giây mới ghi, đúng một lần |
| N02 | `6667b3d` | Chrome gõ 1,5 kg thành 15 kg (1.500.000 thay vì 150.000) | Phẩy và chấm đều là phần lẻ. Không rõ thì báo tại ô, chặn Lưu |
| N03 | `0131946` | Bộ cố định chưa bấm đúp | Bấm đúp thật, cách 50 đến 400 ms |
| N04 | `cb01e0b` | Tìm chuỗi số trong cả thẻ khách | Đọc đúng ô công nợ, so tuyệt đối, có ca kiểm âm |
| N05 | `aae57c2` | `old_amount` null, 0 hay thiếu đều thành 313.500 trong bài thử | Ba ca riêng, đều đúng |
| N06 | `f9cbae5` | Chưa có chạm thật | Thêm `cham390`: Chrome 390, mọi cú bấm là chạm cảm ứng thật |

- **C08, nguyên nhân:** app so giờ duyệt điều chỉnh (giờ đồng hồ) với giờ duyệt hủy (giờ mở giao dịch) để đoán cái nào trước. Nay không so giờ: máy chủ từ chối mọi điều chỉnh trên đơn đã hủy, nên điều chỉnh nào đã duyệt trên đơn hủy đều có trước lúc hủy. Giao đơn, trả hàng và "Đưa về chưa giao" giữ cách tính cũ.
- **C07, cách làm:** một giờ chờ 600 ms dùng chung cho mọi lời báo (số trong ô khác số đơn, tổng đổi, Trả ngay đổi, ngày giao đổi); câu hỏi chi phí có khóa riêng cùng 600 ms. Giờ chờ gắn với đúng đơn đang mở. Trong lúc chờ nút Lưu mờ đi; bấm sớm thì chờ lại từ đầu. Cú nhấn bắt đầu trong lúc chờ, hay giữ phím Enter, cũng không tính.
- **N02, quy ước:** "1.500" (chấm rồi đúng ba số, phần trước khác 0) có thể là 1,5 hay 1500 nên app hỏi lại, như màn Kho. "1,500" và "0.501" thì rõ.
- **Ô khác cũng dính lỗi dấu phẩy:** đã sửa cùng ngày, xem mục "N02 nốt" ngay dưới.
- **Bài thử cũ phải chỉnh, nói rõ để soát:**
  - `kiem_don_huy_hoan.mjs`: bỏ một ca có dòng khách chịu ghi 5 ngày sau lúc hủy. PostgreSQL thật từ chối dòng đó nên ca này sai từ đầu. Thay bằng các ca C08.
  - Ca G3 của `thu_trinh_duyet_don_dang_nhap.cjs` và bộ cố định bấm lại sau 0,15 đến 0,4 giây. Nay chờ thêm 0,7 giây; điều kiện kiểm giữ nguyên.
  - Ca P8 của `thu_trinh_duyet_iphone_o_tien.cjs` gõ "12.345", nay là chữ chưa rõ. Đổi sang "12,345", số tiền phải ra giữ nguyên; "12.345" thành ca phải báo và chặn.
  - Mục C07 của bộ cố định cho mỗi lệnh ghi chậm 200 ms như máy chủ ở xa.
- **Kết quả bộ cố định:** 2.105/2.105 (Chrome 390, Chrome 1440, chạm 390, WebKit thật).
- **Bản cũ `4a5bedf` trượt đúng chỗ:** bấm đúp trong bộ cố định 97/109 với chuột và 56/60 với chạm; bộ Bấm Lưu hai lần 202/314 (bản mới 398/398; bản cũ dừng giữa chừng ở ca trượt nên tổng ít hơn); số lượng 120/304 (bản mới 520/520); hủy cùng lúc 68/86 (bản mới 86/86).
- **C08 trên PostgreSQL thật, hai kết nối:** trả hàng, giao thiếu, đổi giá, Sửa ghi sai, nhiều dòng, chiết khấu, chiết khấu 100%, giao lại, khách chịu bỏ trước, sau và cùng lúc hủy: 86/86.
- **Chạy lại toàn bộ:** 57 bộ trình duyệt (Hai máy 692, đơn đang nhập, Kho 259, nhà cung cấp 513 và các bộ khác, gồm các ca 502, 503, 504), các bộ máy chủ (`hh86_tu_kiem` 804, đồng thời 54) và các bộ tính toán đều đạt. Lần đầu bộ đơn đang nhập trượt 2 ca G3 vì lý do trên; chỉnh xong chạy lại cả bộ thì đạt 1.134/1.134.
- **Còn giới hạn:** đơn lưu xong nhanh hơn 0,4 giây thì cú thứ hai của bấm đúp rơi vào màn "Đã lưu", đóng màn đó và mở đơn trống. Không ghi thêm tiền; có từ trước, chưa sửa.
- **Chưa chạy:** iPhone thật; chạm trên WebKit/Safari (WebKit ở máy thử chỉ nhận chuột); 1.000 chuỗi; PostgreSQL 17; PostgREST; Supabase thật.

### 29/12/2026, N02 nốt: mọi ô số có phần lẻ (chủ duyệt: "Sửa nốt luôn đi em"; điểm quay lại `9706091`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Commit `330aadd`. Chỉ sửa app và bài thử. Không migration, không đổi quyền, không đổi công thức hay quy tắc máy chủ.

- **Ô đã sửa:** số lượng ở Sửa đơn, Điều chỉnh (giao thiếu, trả hàng, giao nhầm dùng chung một ô), Sửa ghi sai, Sửa ghi sai từng xưởng, hàng hoàn về; tỉ lệ thu thêm ở Nhập đơn; phụ thu mặc định, mức báo trước, nhắc khách lâu chưa đặt ở Cài đặt. Hai ô trước đây chưa gõ thử (từng xưởng, hàng hoàn về) gõ thử thì đúng là dính.
- **Một chỗ đọc số:** mọi ô này và ô Số lượng ở Nhập đơn dùng chung `qtyParse` trong `app/js/app.js` (dấu `data-dec`). Phẩy và chấm đều là phần lẻ. Chữ sai, hoặc "1.500", thì báo tại ô, giữ nguyên chữ, chặn Lưu. Làm tròn, giới hạn và cách hiểu ô trống giữ như cũ.
- **Khác trước:** số âm ở ô số lượng và ô tỉ lệ trước bị hiểu lặng lẽ thành 0, nay báo tại ô. Số lẻ app điền sẵn hiện dấu phẩy (4,5 thay vì 4.5).
- **QUY TẮC:** ô số có phần lẻ thêm mới thì dùng `data-dec`, chỗ ghi phải gọi `decStop` trước, không dùng `type="number"`.
- **Bài thử:** `scripts/go_so_o_khac.cjs`, chạy trong bộ cố định `bash scripts/thu_go_so_nhap_don.sh` (riêng phần này: `CA=O/`). Mỗi ô gõ thật và dán thật 1,5, 1.5, 4,5, 4.5, năm chữ sai và ô trống, so tới PostgreSQL: kg, tiền hàng, thu thêm, công nợ, tồn kho, nợ từng xưởng. Giao nhầm dùng chung ô với giao thiếu nên không có ca riêng.
- **Bản cũ `9706091`** trượt đúng chỗ, phần này đạt 558/1.145 (WebKit của lượt này còn lẫn vài ca trượt do tay lái bấm lúc màn đang vẽ lại, đã sửa bài). Ví dụ Sửa ghi sai gõ 1,5 kg: ghi 15 kg, nợ 1.567.500 thay vì 156.750, kho còn 85 thay vì 98,5.
- **Kết quả bộ cố định:** 3.537/3.537 (Chrome 390 870, Chrome 1440 870, chạm 390 926, WebKit thật 870, tự kiểm 1).
- **Chạy lại:** 57 bộ trình duyệt đạt (Hai máy: lượt đủ 690/692, hai ca còn lại đạt sau khi chỉnh bài như dưới; đơn đang nhập 1.134, ghi một lần 149, mã lần ghi 177, hàng hoàn về 73, Kho 259, nhà cung cấp 513, iPhone ô tiền 852 giả lập, và các bộ khác, gồm 502, 503, 504). Các bộ máy chủ (`hh86_tu_kiem` 804, đồng thời 54, hủy cùng lúc 86) và các bộ tính toán đều đạt. Ba bộ máy chủ lúc đầu không dựng được vì PostgreSQL ở máy thử bị tắt; bật lại rồi chạy thì đạt.
- **Bài thử cũ phải chỉnh:** ca F03 của bộ Hai máy gõ "6.125", nay là chữ chưa rõ; đổi sang "6,125", số tiền phải ra giữ nguyên (lượt đầu trượt 2/692 vì lý do này, chạy lại mục F03 đạt 22/22). `thu_trinh_duyet_dan_phieu.cjs` đọc ô tỉ lệ bằng giá trị app đọc, vì ô nay hiện dấu phẩy; số phải ra giữ nguyên.
- **Còn giới hạn:** bàn phím số chỉ có dấu chấm thì số có đúng ba số lẻ (6.125) phải thêm số 0 (6.1250) mới nhận; một, hai số lẻ gõ như thường. Ba ô số nguyên ở Cài đặt (số việc, số ngày ẩn, hạn trả hàng), chu kỳ và hạn trả của nhóm khách vẫn là `type="number"`: gõ 1,5 vẫn thành 15. Chưa sửa vì ngoài phần được duyệt.
- **Chưa chạy:** iPhone thật; chạm trên WebKit/Safari; 1.000 chuỗi; PostgreSQL 17; PostgREST; Supabase thật.

### 29/12/2026, sáu lỗi Codex soát `330aadd` (chủ chuyển; điểm quay lại `840a90c`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Chỉ sửa app và bài thử. Không migration, không đổi quyền, không đổi công thức tiền hay quy tắc máy chủ. Giờ chờ sau lời báo vẫn là 600 ms.

- **C09, SAI TIỀN THU** (`07028ab`). Đang hỏi khoản chi phí mà sửa đơn rồi bấm "Ghi kèm" thì thu luôn số mới (1 kg thành 3 kg: thu 300.000). Nguyên nhân: con trỏ vào nút "Ghi kèm" làm app chốt số mới là "đã thấy" ngay trước cú bấm. Nay app nhớ số tự điền lúc hỏi; số đó đổi vì bất cứ lý do gì thì dừng, báo số cũ và mới. Khoản chi phí vào đơn đúng một lần. Số trả gõ tay thì giữ nguyên, không dừng.
- **C10, SAI TIỀN THU** (`a8b3de7`). Nhấn giữ nút Lưu lúc còn chờ, nhấn thêm Shift rồi thả thì vẫn ghi. Nguyên nhân: chỉ có một cờ "nhấn sớm", phím khác xóa mất. Nay nhớ riêng từng con trỏ, từng phím: lúc bắt đầu nhấn và đơn đang mở lúc đó. "Ghi kèm" dùng chung luật; trước đây nhấn lúc nút còn khóa rồi thả sau khi sáng là đã ghi, kể cả không xen phím nào.
- **C11** (`feb027c`). 1,005 lưu thành 1,00%, 4,515 thành 4,51% vì nhân số thực. Nay tính trên chữ số thập phân, làm tròn tới 0,01%, đúng nửa thì lên như máy chủ: 1,01% và 4,52%. Áp cho tỉ lệ ở Nhập đơn và ba ô ở Cài đặt. Đơn đã lưu không tính lại.
- **N03** (`ba8a970`). Ô số lượng đang là "1.500" (chưa rõ) hoặc chữ sai thì nút +, − và nút sản phẩm không cộng trừ: giữ chữ, báo, đưa tới ô. Chữ không có chữ số nào ("abc") thì nút vẫn đưa ô về số như trước (`d4e5de2`).
- **N04** (`ae954be`). Ô đang 1,234 mà dán "1.234" thì nay vẫn báo chưa rõ. Số app tự điền từ đơn cũ không bị chặn, kể cả số dài hơn sáu chữ số ở Sửa đơn (trước đây bị chặn nhầm).
- **N05** (`b039c18`). Tỉ lệ quá 100% (101,5; 100,01; 100,001) báo tại ô, giữ chữ, không ghi; trước đây Nhập đơn tự hạ xuống 100. Áp cho thu thêm ở Nhập đơn, phụ thu mặc định và mức báo trước ở Cài đặt. Đúng 100 vẫn nhận.
- **QUY TẮC:** nút nào bấm một cái là ghi tiền sau một lời báo thì phải qua `pressGate()` (từ 30/12/2026; trước đó là `askWait()` và `pressEarly()`). Phần trăm người dùng nhập phải qua `L.percentToBp`.
- **Bài C10 tự đo lúc nhấn:** máy thử bận có khi nhấn sau 600 ms, lần đó là hợp lệ nên app ghi. Bài làm lại ca đó (tối đa bốn lần), không tính là đạt.
- **Bài thử:** `scripts/go_so_sau_loi.cjs`, trong bộ cố định `bash scripts/thu_go_so_nhap_don.sh` (riêng phần này: `CA=S/`). Gõ, dán, giữ chuột, giữ phím, chạm đều là thao tác thật; so tới PostgreSQL. Bản `330aadd` trên Chrome 390 đạt 98/278, trượt ở cả sáu lỗi.
- **Kết quả bộ cố định:** đạt hết (Chrome 390 1.261, Chrome 1440 1.260, chạm 390 1.344, WebKit thật 1.257, mỗi lượt tự kiểm 1 đạt; WebKit và ba máy Chrome chạy ở hai lượt, cùng một mã app).
- **Chạy lại:** 57 bộ trình duyệt chạy ở `b039c18`: 55 đạt (Hai máy 692, Kho 259, nhà cung cấp 513...), hai bộ trượt lượt đầu rồi đạt. Ô tiền iPhone giả lập 848/852: N03 sửa rộng quá, chữ không có số ("abc") cũng chặn nút +; thu hẹp ở `d4e5de2`, đạt 852/852, bài cũ giữ nguyên. Ghi giữa lượt tải 36/40: chạy đúng lúc sang ngày mới giờ Việt Nam; chạy lại 42/42. Sau `d4e5de2` chạy lại thêm: đơn đang nhập 1.134, Bấm Lưu hai lần 398, Dán phiếu 250, nhập đơn gọn 186, khóa Lưu 26, xem trước sửa đơn 24, ghi một lần 149; các bộ trình duyệt khác không chạy lại. Máy chủ và tính toán: 40 bộ đạt (`hh86_tu_kiem` 804, đơn hủy hoàn 54), hủy cùng lúc 86.
- **Chưa chạy:** iPhone thật; chạm và hủy chạm (pointercancel) trên WebKit/Safari; phím cách tự lặp trên WebKit (bộ điều khiển không tạo được); 1.000 chuỗi; PostgreSQL 17; PostgREST; Supabase thật.

### 30/12/2026, bốn lỗi Codex soát `330aadd..b039c18` (chủ duyệt; điểm quay lại `4644ed7`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Chỉ sửa app và bài thử. Không migration, không đổi bảng, quyền hay công thức máy chủ. Quy tắc tiền, công nợ, làm tròn 0,01% và giờ chờ 600 ms giữ nguyên.

- **C12, SAI TIỀN THU** (`97b02d5`). Đang hỏi khoản chi phí mà bật Trả ngay (100.000), rồi đổi đơn thành 2 kg, bấm Ghi kèm: thu luôn 200.000, không hỏi. Nguyên nhân: lúc hỏi chưa bật Trả ngay nên app không có mốc để so. Nay `paidTurned()` lấy mốc ngay trong chỗ xử lý ô Trả ngay, không dựa vào click hay focusin. Sau sửa: dừng, 0 lệnh ghi, báo 100.000 thành 200.000. Gõ lại 100.000 thì PostgreSQL có thu 100.000, nợ 100.000; đồng ý thì thu 200.000, nợ 0; chi phí 12.000 đúng một lần.
  - Cùng gốc: vừa báo số đổi, chưa hết 600 ms mà đơn đổi thêm thì số mới chưa tính là đã thấy, lần Lưu sau báo tiếp. Ngược lại, tắt rồi bật lại Trả ngay thì số vừa hiện là mốc mới, không báo thừa.
- **C13, SAI TIỀN THU** (`b8a2dd4`). Giữ phím cách trong lúc chờ, nhấn thả Meta, qua 600 ms mới thả: thu 300.000. Nguyên nhân: Meta và lúc rời cửa sổ xóa lần nhấn sớm. Nay chỉ đánh dấu "không chắc còn giữ": lần nhấn đó không chặn lần nhấn mới nên nút không kẹt, nhưng cú bấm do chính nó sinh ra vẫn bị xét. Sau sửa: 0 lệnh ghi; nhấn lại đàng hoàng thì thu 300.000 đúng một lần.
- **N06** (`0bee0ad`). Ba ô phần trăm ở Cài đặt qua `Number()` trước nên 1,00499999999999999 lưu 101 (1,01%), 4,5149999999999999 lưu 452. Nay đưa nguyên chuỗi vào `L.percentToBp`: 100 và 451, cùng số với Nhập đơn.
- **N07** (`817013c`). 100,000000000000001 lọt và lưu 100%. Nay `L.decOver` so trên từng chữ số, kể cả dạng số mũ: báo tại ô, 0 lệnh ghi. 100 và 100,00 vẫn nhận. Không áp cho hệ số khách lâu chưa đặt.
- **QUY TẮC:** chỗ nào làm số Trả ngay chuyển sang tự điền thì gọi `paidTurned()`. Không xóa lần nhấn trong `presses` khi chỉ nghi là đã thả; dùng `pressLost`.
- **Bài ngẫu nhiên** (`71cbbde`, `scripts/go_so_ngau_nhien.cjs`, hạt giống cố định, so với mô hình riêng và PostgreSQL). Chạy trong bộ cố định 24 chuỗi mỗi trình duyệt; nhiều hơn thì `HAT=1-200 CA=R/`. Bản `4644ed7` trượt C13 ở hạt 18, 22 và C12 ở hạt 21, trên cả Chrome, cảm ứng, WebKit. Bản mới đạt hạt 1 đến 24 trên bốn trình duyệt, 25 đến 140 trên Chrome 390, 141 đến 240 trên cảm ứng.
- **Bài mới trên bản cũ `4644ed7`:** Chrome 390 346/443, cảm ứng 343/433, WebKit 325/426, trượt ở cả bốn lỗi.
- **Kết quả bộ cố định** (`2bfe391`): Chrome 390 1.764/1.764, Chrome 1440 1.764/1.764, cảm ứng 1.840/1.840, WebKit thật 1.743/1.743, tự kiểm đạt ở cả hai lượt. Gồm C05 đến C11, N01 đến N05.
- **Chạy lại toàn bộ:** mọi bộ trình duyệt đạt: Hai máy 692, Kho 259, nhà cung cấp 513, Bấm Lưu hai lần 398, đơn đang nhập 1.134, Dán phiếu 250, iPhone ô tiền 852 (giả lập, có hành vi "abc" của `d4e5de2`) và các bộ khác. Máy chủ và tính toán đạt: `hh86_tu_kiem` 804, hủy cùng lúc 86, đơn hủy và hoàn 54, đồng thời 54 và các bộ khác.
- **`thu_trinh_duyet_ghi_giua_luot_tai.cjs` trượt 4 mục lúc 0 giờ: do bài thử.** Bài chốt "hôm nay" lúc bắt đầu; qua 0 giờ thì thành hôm qua và app từ chối đúng: "Ngày hẹn không được trước hôm nay". Giả lập đồng hồ 23:59:57 dựng lại đúng 36/40. Bài nay lấy ngày lúc điền và chờ qua 0 giờ nếu sát giờ (`e6789a8`): 42/42 ở bốn mốc giờ quanh nửa đêm.
- **Bài thử phải chỉnh, nói rõ để soát** (`dfab1ef`, `2bfe391`): tay lái cảm ứng chạm ba chỗ trong 0,1 giây thì Chrome không chọn được chữ, gõ 3 thành 31; nay chờ, chạm lại, chọn đủ chữ rồi mới gõ. Bước Tab tới nút đi tối đa 400 lần thay vì 60, vì các ca trước tạo nhiều sản phẩm giả. Số phải ra không đổi. Hai lượt chạy đủ trước đó trượt vì các lý do này.
- **CẦN CHỦ QUYẾT, chưa đổi gì:**
  1. Đang hỏi khoản chi phí, đổi đơn rồi bấm "Quay lại": app coi là đã thấy số mới, lần Lưu sau không báo nữa (quy tắc C05). **Chủ đã quyết 30/12/2026: Quay lại không phải là đồng ý; xem C14 ở mục dưới.**
  2. Khách hẹn trả hôm qua mà chưa trả, nợ chưa tới hạn: không nằm trong số tiền "Cần thu hôm nay" (quy tắc 24/12/2026 chỉ tính hẹn đúng hôm nay).
- **Chưa chạy:** iPhone thật; máy Mac thật với phím Command; đổi cửa sổ thật (mới giả lập sự kiện); chạm, pointercancel, phím tự lặp và menu chuột phải trên WebKit; 1.000 chuỗi; PostgreSQL 17; PostgREST; Supabase thật.

### 30/12/2026, ba mục Codex soát `b039c18..f011240` (chủ duyệt; điểm quay lại `f011240`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Chỉ sửa app và bài thử. Không migration, không đổi bảng, quyền, công thức. Giờ chờ 600 ms giữ nguyên.

- **C14, QUY TẮC MỚI, chủ duyệt 30/12/2026** (`b731726`): bấm Quay lại ở câu hỏi chi phí **không phải** là đồng ý số Trả ngay mới, kể cả sau 600 ms và khi app tự đưa con trỏ về ô chi phí. Đang hỏi mà số tự điền đổi thì giữ mốc lúc hỏi; lần Lưu sau dừng, báo số cũ và mới, 0 lệnh ghi. Ví dụ 100.000 thành 200.000: gõ lại 100.000 thì thu 100.000, nợ 100.000; đồng ý thì thu 200.000, nợ 0; chi phí 12.000 đúng một lần. Số gõ tay giữ nguyên; không đổi, hoặc đổi rồi đổi lại như cũ, thì không báo. Bấm chỗ khác sau giờ chờ vẫn theo quy tắc cũ.
  - Trước khi sửa (`f011240`): lần Lưu sau Quay lại thu luôn 200.000, không báo.
  - Tự tìm thêm: bấm đúp Quay lại thì cú thứ hai rơi vào chỗ khác và bị tính là đã thấy số mới. Đã chặn trong 600 ms sau khi đóng câu hỏi.
- **N08** (`a92b125`): nhấn phím cách sớm, trình duyệt không báo lúc thả, sau đó bấm Enter thì bị chặn mãi. Lúc đó "đã thả" và "còn giữ" trông y hệt nhau, nên lần nhấn mới hợp lệ chờ thêm 700 ms: thấy phím cũ thả ra hoặc tự lặp thì là nhấn sớm, 0 lệnh ghi; không thấy gì thì ghi đúng một lần. Không xóa lần nhấn cũ. Nhấn thêm, sửa đơn, đổi đơn hay rời phiên trong lúc chờ thì bỏ. Chỉ gặp khi mất lúc thả; bấm bình thường không chậm thêm.
- **N09, bài thử** (`46bc0e3`, chỉnh ở `d300009`): bài đo nhầm cú thứ hai của bấm đúp thay vì lần nhấn giữ. Nay đánh dấu đúng lần đang kiểm; nhấn sau 600 ms thì làm lại, bốn lần không được thì báo "CHƯA KIỂM ĐƯỢC" và tính là trượt. Lỗi in đủ mốc thời gian. Không bỏ hạt, không bỏ kiểm 0 lệnh ghi. Ép máy chậm 700 ms trước lần nhấn: bài cũ báo trượt oan, bài mới nhận ra và làm lại.
- **Lỗi do chính bản sửa C14, bắt được khi chạy rộng, sửa ở `7f6d5e5`:** đăng xuất dọn trống màn mà mã vẫn tìm khung hỏi chi phí nên trang báo lỗi ngầm; thả phím sau khi đăng xuất trong lúc chờ 700 ms cũng vậy. Các ca thử không ghi lệnh nào. Bộ Nhập đơn không bắt được vì chưa có ca đăng xuất; đã thêm 6 ca.
- **QUY TẮC:** nút nào bấm một cái là ghi tiền thì đi qua `pressGate()`. Đóng câu hỏi chi phí ở bất cứ đâu thì gọi `expAskHide()` để trả mốc về số lúc hỏi. Mã nghe sự kiện cả trang phải chịu được lúc màn đã dọn trống.
- **Bài thử:** `scripts/go_so_sau_loi.cjs` (N08, N09, C14), `scripts/go_so_ngau_nhien.cjs` thêm chuỗi `R/quay` có Quay lại, mô hình riêng; chuỗi cũ giữ nguyên.
- **Bài mới trên bản cũ `f011240`** (`S/N08,S/C14,R/`): Chrome 390 531/589, cảm ứng 531/589, WebKit 526/583; trượt ở N08, C14 và tám hạt `quay` 3, 6, 7, 9, 12, 14, 21, 23.
- **Kết quả bộ cố định** (`7f6d5e5`): Chrome 390 2.380/2.380, Chrome 1440 2.364/2.364, cảm ứng 2.439/2.439, WebKit thật 2.331/2.331. Gồm C05 đến C14, N01 đến N09, hạt 1 đến 24.
- **Hạt nhiều hơn:** 301 đến 400 đạt 1.677/1.677 trên Chrome 390 và trên cảm ứng. Hạt 323 trên cả bốn trình duyệt: 11 lượt đạt, 5 lượt máy rảnh và 6 lượt máy bận (tải 10 đến 13 trên 4 nhân).
- **Chạy lại toàn bộ ở `7f6d5e5`:** mọi bộ trình duyệt đạt: Hai máy 692, Kho 259, nhà cung cấp 513, đơn đang nhập 1.134, phản hồi về muộn 873, đổi tài khoản 99, Bấm Lưu hai lần 398, iPhone ô tiền 852 (giả lập), Dán phiếu 250 và các bộ khác. Máy chủ và tính toán đạt: `hh86_tu_kiem` 804, đồng thời 54, đơn hủy và hoàn 54 và các bộ khác. Hủy cùng lúc 86/86 chạy ở `d300009`; bộ này chỉ kiểm máy chủ, máy chủ không đổi.
- **Các lượt hỏng trên đường, nói rõ để soát:** lượt chạy đủ ở `b731726` trượt vì bài thử viết sai (C09, menu chuột phải, C14 bấm tiếp khi đang lưu), sửa ở `d300009`, số phải ra không đổi. Ở `d300009` năm bộ trượt vì lỗi đăng xuất nói trên. Ở `7f6d5e5`: mười lượt hạt 323 đầu không chạy được vì còn sót một trình điều khiển WebKit; bộ Kho và một lượt hạt 323 không dựng được PostgreSQL thử. Đều chạy lại, không tính là đạt.
- **Việc để làm sau (bài thử):** cổng PostgreSQL thử (53000 đến 54899) nằm trong dải máy tự cấp cho kết nối khác (32768 đến 60999) nên thỉnh thoảng trùng, không dựng được. Đã dựng lại được kiểu hỏng này; chưa đổi vì ngoài phần được duyệt.
- **Còn CẦN CHỦ QUYẾT:** khách hẹn trả hôm qua mà chưa trả, nợ chưa tới hạn, có vào "Cần thu hôm nay" không (mục 2 ở phần trên).
- **Chưa chạy:** iPhone thật; máy Mac thật với phím Command; đổi cửa sổ thật; chạm, pointercancel, phím tự lặp và menu chuột phải trên WebKit; 1.000 chuỗi; PostgreSQL 17; PostgREST; Supabase thật.

### 31/12/2026, ba lỗi nhẹ Codex soát `f011240..e100edb` (chủ duyệt; điểm quay lại `e100edb`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Chỉ sửa app và bài thử. Không migration, không đổi bảng, quyền, công thức. Giờ chờ 600 ms và 700 ms giữ nguyên.

- **N10** (`3ac64eb`): sau lời báo, phím giữ sớm có tự lặp rồi mất lúc thả thì lần nhấn mới trong 500 ms sau lần lặp cuối bị chặn, 0 lệnh ghi. Nay chờ 700 ms như N08 rồi ghi đúng một lần; phím cũ còn lặp hoặc thả ra trong lúc chờ thì 0 lệnh ghi. PostgreSQL: Lưu thu 300.000 một lần; Ghi kèm thu 100.000, chi phí 12.000 một lần; phím cũ thả muộn không ghi thêm.
  - Lần nhấn mới tới trong vòng một nhịp lặp (45 ms) sau lần lặp cuối thì phím cũ chắc còn giữ: chưa ghi, bấm lại là được. Nhờ vậy bài cũ "còn giữ thật, tự lặp" giữ nguyên.
- **N11** (`c83ad80`): 1 kg x 100.000, Trả ngay, đang hỏi chi phí 12.000 thì thu thêm nền đổi 0 thành 4,5%, thêm 1 kg, Quay lại, Lưu. Trước: báo 200.000 thành 209.000, dù 200.000 chưa từng hiện. Nay báo 100.000 thành 209.000, 0 lệnh ghi. Đồng ý: thu 209.000, nợ 0. Gõ lại 100.000: nợ 109.000. Chi phí một lần.
  - Cùng gốc: không Trả ngay, số gõ tay, hoặc Lưu thẳng không có chi phí cũng báo số tính lại chưa từng hiện. Nay nêu tổng đã hiện ngay trước lúc tỉ lệ đổi (`o.totalWas`).
- **N12** (`7abf37b`): đang chờ 700 ms mà nhấn Escape, Tab, Shift+Tab thì vẫn ghi. Nay bỏ lần lưu đang chờ: 0 lệnh ghi, đơn giữ nguyên, nút không kẹt, bấm lại ghi một lần. Nhấn riêng Shift, Ctrl, Alt, Meta trong lúc chờ cũng bỏ. Chỉ áp trong lúc đang chờ.
- **QUY TẮC:** lời báo "từ ... thành ..." chỉ được nêu số đã hiện cho người dùng, không tính lại số cũ theo hàng mới.
- **Bài thử** (`3ac64eb`, `c83ad80`, `7abf37b`, `6b25fa8`, `3d3ca05`): nhóm S/N10, S/N11, S/N12 và hai loại chuỗi ngẫu nhiên mới `R/chờ`, `R/nền` có mô hình riêng. Không sửa bài cũ.
- **Bài mới trên bản cũ `e100edb`** (kèm mọi chuỗi `R/`): cảm ứng 875/1.049, WebKit 875/1.049; chỉ trượt ở N10, N11, N12 và chuỗi `chờ`, `nền`. Chrome 390 riêng từng nhóm: N10 139/175, N11 77/116, N12 74/142 (kể cả tự kiểm).
- **Kết quả bộ cố định** (mã app `7abf37b`): Chrome 390 3.140/3.142, Chrome 1440 3.138/3.140, cảm ứng 3.212/3.214, WebKit thật 3.111/3.113. Mỗi máy chỉ thiếu hai chuỗi `chờ` 16 và 22, báo "CHƯA KIỂM ĐƯỢC" vì bài tính cả lúc màn chuyển xong; bài sửa ở `3d3ca05`, chạy lại nhóm `chờ` đạt 124/124 trên cả bốn. Mã app không đổi.
- **Hạt nhiều hơn:** Chrome 1440 hạt 301 đến 400: 2.610/2.610. Hạt mới 401 đến 440: cảm ứng 1.089/1.089, WebKit 1.089/1.089.
- **Chạy lại toàn bộ:** mọi bộ trình duyệt đạt: Hai máy 692/692 (390 và 1440), Kho 259, nhà cung cấp 513, Bấm Lưu hai lần 398, đơn đang nhập 1.134, ghi một lần 149, phản hồi về muộn và đăng xuất 873, đổi tài khoản 99, iPhone ô tiền 852 (giả lập), Dán phiếu 250 và các bộ khác, gồm các ca 502, 503, 504. Máy chủ và tính toán đạt: `hh86_tu_kiem` 804, đồng thời 54, đơn hủy và hoàn 54, hủy cùng lúc 86 và các bộ khác.
- **Lượt hỏng trên đường:** lượt đầu của Hai máy bị cắt ở giới hạn 40 phút khi đang chạy mục cuối (44/45 mục); chạy lại cả bộ, không ghép kết quả.
- **Chưa chạy:** iPhone thật; máy Mac thật với phím Command; phím tự lặp thật trên WebKit (nhấn thật, phần lặp là sự kiện giả lập); đổi cửa sổ thật; chạm, pointercancel và menu chuột phải trên WebKit; 1.000 chuỗi; PostgreSQL 17; PostgREST; Supabase thật.

### 31/12/2026, hai lỗi CHẶN Codex soát ở `a409481`: C15, C16 (chủ duyệt; điểm quay lại `a409481`; **chỉ trên nhánh, số giả, chưa dán, chưa đưa lên đâu**)

Chỉ sửa app và bài thử. Không migration, không đổi bảng, quyền, công thức, mốc 30 phút, `req_id`, quy tắc 502 đến 504 hay lưu một phần. Không xóa dữ liệu. **Mã app cuối: `820aa25`.**

- **C15** (`15a2164`): sau lời báo, phím cách (hoặc Enter) còn giữ nhưng ngừng tự lặp, nhấn phím kia sau lần lặp cuối 80 đến 150 ms. Trước: hết 700 ms app tự ghi. Nay: 0 lệnh ghi, đơn và lời báo giữ nguyên.
  - Nguyên nhân: hệ điều hành ngừng lặp phím cũ khi nhấn phím mới, nên "còn giữ mà im lặng" và "mất lúc thả" không phân biệt được. Đã **bỏ hẳn** việc tự ghi theo hẹn giờ (700 ms) và mốc 45 ms; không thêm mốc nào.
  - Cạnh nút chưa có lời báo nào (phím cũ là của đơn trước) thì hiện câu mới `order.pressAgain`: chưa lưu gì, bấm Lưu đơn lần nữa.
- **C16** (`4e8a22a`, chỉnh ở `820aa25`): màn Đã lưu mở mà nút Lưu phía sau còn bật, Tab tới rồi Enter là gửi lại đơn. Trước, trong 30 phút: thêm một đơn nháp trống; sau 30 phút (chờ thật): 2 đơn thật, nợ 100.000 thành 200.000, tồn trừ 2 kg. Nay: 0 lệnh ghi thêm, 1 đơn, nợ 100.000, tồn trừ 1 kg.
  - Đơn được đánh dấu xong ngay khi máy chủ báo lưu được, trước khoản trả và trước lúc tải lại; `saveOrder` từ chối đơn đã xong, kể cả khi tải lại hỏng.
  - Màn Đã lưu (và phiếu giao mở từ đó) đang che thì phần phía sau không nhận con trỏ, Tab và Shift+Tab đi vòng trong màn. Con trỏ đặt ở khung, nên Enter còn giữ không bấm nhầm nút.
- **ĐỔI QUY TẮC N08, N10 (chủ duyệt 31/12/2026):** phím nhấn sớm chưa rõ đã thả hay chưa thì lần nhấn phím khác đầu tiên **không ghi**; bấm lại một lần thì ghi đúng một lần. Thay cho "chờ 700 ms rồi tự ghi". Bấm chuột hoặc chạm không bị vướng phím cũ, ghi ngay như trước. C10, C13, C14, N12 giữ nguyên.
- **Bài cũ sửa kỳ vọng, chỉ đúng chỗ này:** N08, N10, ca "không chen gì" của N12 và chuỗi `R/chờ`: từ "tự ghi một lần" thành "0 lệnh ghi, rồi bấm lại thì ghi một lần".
- **Bài mới** `S/C15`, `S/C16` trong `scripts/go_so_sau_loi.cjs`: Lưu và Ghi kèm, đảo chiều hai phím, thả ở 200, 650, 900 ms hoặc giữ mãi; Tab, Shift+Tab, tải lại hỏng, mở phiếu giao, chờ thật 31 phút (`CHO30=1`; không đặt thì bài in rõ CHƯA CHẠY).
- **Bài mới trên bản cũ `a409481`:** cảm ứng 334/476, WebKit 334/476; chờ thật 31 phút 3/6. C15 trượt cả 24 ca giữ quá 700 ms; các ca thả ở 200 và 650 ms bản cũ vốn đã đúng.
- **Bộ cố định trên mã cuối:** Chrome 390 3.769/3.769, Chrome 1440 3.769/3.769, cảm ứng 3.857/3.857, WebKit thật 3.741/3.741. Chrome 1440 hạt 301 đến 400: 2.645/2.645. Chờ thật 31 phút trên mã cuối: Chrome 1440, cảm ứng, WebKit đều 6/6; ca chờ 31 phút khi tải lại hỏng chỉ chạy ở `4e8a22a`, đạt.
- **Các bộ khác trên mã cuối, đều đạt:** Hai máy 692, Kho 259, nhà cung cấp 513, Bấm Lưu hai lần 398, đơn đang nhập 1.134, ghi một lần 149, phản hồi về muộn 873, đổi tài khoản 99, iPhone ô tiền 852 (giả lập), Dán phiếu 250 và các bộ trình duyệt còn lại, gồm các ca 502, 503, 504. `hh86_tu_kiem` 804/804 (máy chủ không đổi từ `a409481`).
- **Lượt hỏng trên đường:** chạy quá nhiều bộ cùng lúc làm máy thử hết bộ nhớ hai lần, Chrome 1440 bị tắt giữa chừng; chạy lại nguyên bộ, không ghép kết quả. Hai máy có hai lượt 691/692 (DUYET2, lời báo chưa kịp hiện lúc đọc, số trong PostgreSQL đúng) khi máy đang chạy nhiều bộ; chạy lại cả bộ đạt 692/692. Bài Khách tiềm năng bắt được lỗi của chính bản sửa C16 (phía sau không mở lại nếu màn đóng bằng đường khác), sửa ở `820aa25`.
- **Bài phụ thuộc ngày:** Bố cục và Gọn màn trượt vào ngày đầu tháng (giờ Việt Nam đã sang 01/01/2027), trên bản cũ cũng y hệt; lùi giờ về 31/12 thì đạt 261/261 và 128/128. Chưa sửa bài.
- **Chưa chạy:** iPhone thật; máy Mac thật với phím Command; phím tự lặp thật trên WebKit (nhấn thật, phần lặp là sự kiện giả lập); chạm trên WebKit; các bộ SQL máy chủ khác ngoài `hh86_tu_kiem` (không đổi máy chủ); 1.000 chuỗi; PostgreSQL 17; PostgREST; Supabase thật.

### 02/01/2027, chạy bù bộ ngẫu nhiên có kho 1.000 chuỗi trên `7351f1c` (chủ duyệt; **chỉ chạy và ghi, không sửa mã, không triển khai**)

Chạy từ 22:38 đến 23:40 ngày 01/01/2027 giờ Việt Nam, PostgreSQL 16 biệt lập, số giả. 10 lượt, mỗi lượt 100 chuỗi chia 4 cơ sở dữ liệu, hạt mới.

- **Kết quả: 1.000 chuỗi, 13.576 bước, 1 lần vỡ quy tắc, 0 lỗi lạ.** Máy chủ từ chối đúng quy tắc 967 bước. So 117.382 câu trả lời giữa bản có kho và bản không kho.

| Lượt | Hạt | Bước | Vỡ | Lỗi lạ |
|---|---|---|---|---|
| 1 | 20270101 | 1.351 | 0 | 0 |
| 2 | 20271101 | 1.353 | 0 | 0 |
| 3 | 20272101 | 1.387 | 0 | 0 |
| 4 | 20273101 | 1.374 | 0 | 0 |
| 5 | 20274101 | 1.306 | 0 | 0 |
| 6 | 20275101 | 1.351 | 0 | 0 |
| 7 | 20276101 | 1.355 | **1** | 0 |
| 8 | 20277101 | 1.427 | 0 | 0 |
| 9 | 20278101 | 1.369 | 0 | 0 |
| 10 | 20279101 | 1.303 | 0 | 0 |

- **Lượt 2 bài thử ghi "KHÔNG ĐẠT"** vì không gặp ca chuyển kg ngược lại giữa hai xưởng (không phải vỡ). Cả 10 lượt gặp 25 lần.
- **Chỗ vỡ: hạt 21276125, `K5_tien_khac`, bước 13:** hai phiên chủ cùng lúc bỏ hai dòng hàng hoàn về. Bản không kho không lỗi; bản có kho trả "giao dịch đã hủy". Lượt này không báo lệch tiền, nợ hay kg.
  - **Nguyên nhân: bài thử, không phải máy chủ.** Hàng khách trả đã được trả tiếp cho xưởng nên kho chặn đúng (`HH86_STOCK_GOODS_SENT`). Bài thử gỡ lần trả xưởng rồi gửi lại lệnh ngay trong giao dịch vừa bị chặn (`kho_doi.cjs` dòng 78 đến 83), PostgreSQL từ chối mọi lệnh trong giao dịch đó.
  - **Cách kiểm:** lặp hạt này trên bản sao ngoài repo. Giữ nguyên cách gửi lại: 18/18 lần bị chặn đều ra đúng lỗi của lượt 7. Chỉ thêm hủy giao dịch trước khi gửi lại: 19/19 lần đều bỏ được, không lỗi.
  - **Số sai, số đúng:** ở lượt lặp, sau chỗ vỡ bản có kho còn 1 dòng hàng hoàn về (1,5 kg T-2) chưa bỏ; đúng ra là 0 dòng.
  - **Chuỗi tối thiểu:** bộ có kho không tự rút gọn. Theo mã, phần cần có là: một đơn có hai dòng hàng hoàn về, hàng của dòng phiên 2 bỏ đã trả tiếp cho xưởng, rồi hai phiên cùng bỏ. Chưa chạy riêng chuỗi ngắn này.
- **Thấy thêm khi lặp, ngoài 1.000 chuỗi:** chuỗi đang chạy đúng lúc qua 0 giờ Việt Nam thì vỡ `K7_no_ncc` (NCC 3: máy chủ 451.998, mô hình -90.000). Đẩy đồng hồ trong cơ sở dữ liệu tạm sang ngày mới giữa lượt thì dựng lại được, chỉ ở chuỗi đang chạy lúc đó, 74 chuỗi kia sạch. Mô hình của bài đặt NCC 3 "bắt đầu từ ngày mai" và không tính việc sang ngày. 10 lượt chính không chạy qua 0 giờ.
- **Chưa sửa gì.** Hai chỗ trên của bài thử chờ chủ duyệt. Theo quy trình đưa lên mạng ("bộ chuỗi ngẫu nhiên không vỡ") thì lượt này **chưa đạt**; sửa bài thử xong phải chạy lại.
- **Chưa chạy:** PostgreSQL 17, PostgREST, Supabase thật, iPhone thật.
