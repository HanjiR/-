# Kho thành phẩm: thiết kế (chủ DUYỆT 22/12/2026)

Bước 1 đã viết và thử trên máy chủ tạm, **chưa chạy lên bản thử hay bản chính**. Bước 2 trở đi chưa làm. Số trong ví dụ là số giả.

## 1. Thêm gì, và vì sao không đụng tiền, công nợ

**Bốn bảng mới, không thêm cột vào bảng nào đang có:** *sản phẩm theo dõi kho* (mã, ngày bắt đầu); *lô* (sản phẩm, ngày nhập, hạn dùng nếu có); *giá vốn lô* (để riêng, vì bán hàng không được xem); *biến động* (ngày, sản phẩm, lô, số cộng hoặc trừ, lý do, nguồn, người ghi). Tồn = cộng các dòng biến động. Không sửa, không xóa; ghi sai thì thêm dòng đối ứng.

**Ba chỗ gắn, đều là đoạn mới chạy sau phần tiền.** Hàm `orders_after` (chỗ duy nhất tạo khoản nợ khi đơn sang Đã giao) giữ nguyên từng chữ.

| Việc trong app | Kho |
|---|---|
| Đơn sang Đã giao | Trừ, lô cũ trước |
| Giao thiếu, giao nhầm, sửa ghi sai (đã duyệt) | Cộng hoặc trừ đúng số lượng điều chỉnh |
| Trả hàng; hủy cả đơn vì giao không thành | Chỉ cộng khi ghi "Hàng hoàn về: bán lại được", về đúng lô cũ. Ghi hỏng thì không cộng. Chưa ghi thì app nhắc như hiện nay |
| Đưa về chưa giao; hủy cả đơn vì hàng chưa đi | Cộng lại hết; phần ghi hỏng thì trừ ra |
| Hủy đơn chưa từng trừ kho | Không cộng; phần ghi hỏng thì trừ ra |
| Bỏ dòng hàng hoàn về | Ghi dòng đối ứng |
| Đổi giá, khách chịu hàng hỏng, thu tiền, cọc | Không đụng kho |

**Vay và trả hàng** (chủ duyệt thêm 22/12/2026). Hai loại riêng, không phải bán, không đụng tiền hay công nợ. Vay: tạo một lô, bắt buộc ghi vay của ai; giá vốn bổ sung sau được. Trả: chọn lần vay, không trả quá số còn nợ; hàng trả lấy lô cũ trước. Cho người khác vay thì chưa làm.

**Giao thẳng từ xưởng** (chủ duyệt thêm 22/12/2026; làm ở bước 2). Một thao tác ghi cả nhập và xuất. Lô đó **dành riêng cho đúng đơn**: đơn khác và xuất khác không lấy được, đơn đó không lấy lô trong kho, nên giá vốn lô đúng. Tồn trong kho không đổi. Khách trả hàng thì hàng về đúng lô đó và thành hàng trong kho bình thường.

Kho chỉ **đọc** đơn, không ghi vào đơn, khoản nợ hay khoản thu, nên không đổi được số tiền nào. Mỗi lần giao chỉ trừ một lần. Thiếu hàng không phải lỗi: vẫn giao, tồn âm hiện đỏ. **Rủi ro còn lại:** kho ghi cùng lúc với đơn, nên nếu mã kho có lỗi thì lần giao đó không lưu được (không ghi nửa chừng). Bước 2 phải thử kỹ chỗ này.

## 2. Ngày bắt đầu và tồn đầu kỳ

- **Bật từng sản phẩm.** Bật = nhập tồn đầu kỳ theo từng lô (ví dụ 10 kg giá 380.000 đ, 20 kg giá 400.000 đ). Ngày bật là ngày bắt đầu, không chọn ngày tương lai.
- **Trước khi đếm:** bấm Đã giao cho mọi đơn hàng đã rời kho, và ghi hết "Hàng hoàn về" còn treo. Đếm xong thì bật ngay, rồi mới giao tiếp.
- **Đơn có ngày giao trước ngày bắt đầu thì không trừ kho.** Phải so **ngày giao gốc**, không so giờ bấm giao: đơn nhập lịch sử có giờ bấm giao là lúc nhập, so nhầm là trừ hai lần.
- Đơn cũ mà sau ngày bắt đầu khách mới trả hàng: hàng về thật nên vẫn cộng, thành lô "hàng về từ đơn cũ", giá vốn lấy theo đơn đó. Các sửa khác trên đơn cũ không đụng kho; app nhắc đếm lại nếu hàng có về thật.
- Đơn đã từng trừ kho, đưa về chưa giao rồi giao lại thì luôn trừ, dù ngày giao bị sửa lùi.

## 3. Giá vốn theo lô và lãi

**Đơn đã ghi: lãi không đổi một đồng.** Lãi tháng đang lấy giá vốn ghi ở từng dòng đơn. Kho không sửa giá đó, kể cả khi nhập lô muộn hay sửa giá lô.

**Đơn mới:** lô cũ xuất trước. Ví dụ giao 15 kg, lô 380.000 đ còn 10 kg: giá vốn = 10 × 380.000 + 5 × 400.000 = 5.800.000 đ. Đề xuất đi hai chặng:
- **Chặng A (làm trước):** kho tính giá vốn theo lô và hiện **cạnh** giá vốn trên đơn, kèm số chênh. Lãi vẫn như hiện nay.
- **Chặng B (duyệt riêng, khi số chênh đã hợp lý):** từ một ngày chọn trước, lúc giao máy chủ ghi giá vốn lô vào dòng đơn, chốt một lần. Giá anh tự chỉnh vẫn thắng. Đơn trước ngày đó giữ nguyên.

Cần biết: (1) quy tắc B5 "giá vốn kho khớp lãi tháng" chỉ đạt từ chặng B; (2) một dòng lấy từ hai lô thì giá mỗi kg phải làm tròn, lệch tối đa nửa đồng mỗi kg; (3) giao khi thiếu lô thì phần thiếu tạm dùng giá trên đơn, nhập lô sau thì kho tự gán lô, lãi không tự đổi.

## 4. Màn hình (điện thoại trước)

Mục **Kho** mở ra thấy ngay tồn từng sản phẩm, âm thì đỏ; chạm vào để xem lô và biến động.

| Việc | Thao tác |
|---|---|
| Nhập lô | Sản phẩm, số lượng, giá vốn (điền sẵn giá lô gần nhất), Lưu. Ngày mặc định hôm nay; hạn dùng không bắt buộc |
| Kiểm đếm | Danh sách sản phẩm, gõ số đếm được, app hiện chênh lệch, Lưu. Thiếu trừ lô cũ trước, dư cộng vào lô mới nhất |
| Xuất khác | Hỏng / Biếu / Mẫu, sản phẩm, số lượng, ghi chú lý do bắt buộc, Lưu |
| Báo cáo | Chọn ngày hoặc tháng: tồn đầu, nhập, xuất đơn, hàng về, xuất khác, chênh lệch đếm, tồn cuối. Máy chủ tính |

Lúc nhập đơn và lúc bấm giao: một dòng vàng "Kho còn 5 kg, đơn cần 8 kg", vẫn lưu và giao được.

**Tránh sửa trùng tệp.** Nhánh `claude/giao-dien-may-tinh` đang sửa `app.js`, `index.html`, `styles.css`, `vi.js` và cuối `plan.md`; không đụng `supabase/`. Vì vậy kho dùng tệp riêng: `app/js/kho.js`, `app/kho.css`, `app/messages/kho.vi.js`, migration mới. Bước 1, 2 làm ngay được. Vài dòng nối vào `index.html`, `app.js` (nút Kho, cảnh báo) làm **sau khi nhánh kia được gộp**.

## 5. Chia bước, bài thử, và nhập tiền trước

| Bước | Làm | Bài thử chính |
|---|---|---|
| 1 | Bảng, quyền, sao lưu (31 lên 35 bảng); nhập lô, tồn đầu, kiểm đếm, xuất khác, vay và trả | Tồn = tổng biến động; không sửa, xóa được; thiếu lý do bị từ chối; bán hàng không thấy giá vốn |
| 2 | Ba chỗ gắn ở mục 1; giao thẳng từ xưởng | Từng dòng của bảng mục 1; bấm giao hai lần, hai người giao cùng lúc; đơn cũ không trừ; **chạy cùng một chuỗi việc có kho và không kho: nợ, thu, lãi giống từng đồng** |
| 3 | Bản mẫu bấm thử, rồi màn Kho | Điện thoại 390px; bấm Lưu hai lần chỉ ghi một dòng |
| 4 | Báo cáo, cảnh báo thiếu hàng | Tồn cuối kỳ này = tồn đầu kỳ sau; tổng các ngày = tháng |
| 5 | Chặng B (duyệt riêng) | Lãi đơn cũ không đổi; giá vốn kho khớp lãi tháng |

Mỗi bước dừng cho anh kiểm, chỉ dùng dữ liệu giả trên máy chủ tạm. Từ bước 2, bộ thử ngẫu nhiên có thêm thao tác kho. Codex soát trước khi lên bản chính.

**Nhập tiền trước, kho sau là thứ tự nên theo.** Công cụ nhập sổ chỉ chạy khi bảng sản phẩm và đơn còn trống, mà bật kho thì cần có sản phẩm. Bật kho trước là không nhập sổ được nữa. Khi sổ đã nhập xong:

1. Sao lưu, thêm bảng kho. Chưa bật sản phẩm nào thì kho không ghi dòng nào.
2. So nợ, thu, lãi trước và sau: phải giống từng đồng.
3. Đếm kho, bật 1 đến 2 sản phẩm chạy vài ngày, rồi bật tiếp. Đơn lịch sử giữ nguyên.

## Đã chốt (chủ DUYỆT 22/12/2026)

1. **Tồn được âm**, cảnh báo đỏ, không chặn. Đã sửa B1 trong `docs/quy-tac-so-lieu.md`.
2. **Giá vốn lô:** chặng A trước; chặng B (vào lãi) duyệt riêng.
3. **Hàng hỏng, biếu, mẫu:** trước mắt chỉ hiện giá trị ở báo cáo kho, không trừ vào lãi tháng.
4. **Bản chính:** nhập xong sổ tiền rồi mới bật kho.
5. **Chỉ chủ ghi kho;** kế toán xem hết; bán hàng chỉ xem số tồn.
6. **Giao thẳng từ xưởng** và 7. **Vay, trả hàng:** như mục 1.

## Bước 1: những điểm rõ thêm so với thiết kế

- **Tồn đầu kỳ và ngày bắt đầu** luôn là hôm nay, app không cho chọn ngày.
- **"Bỏ lần ghi"** (mới): ghi sai thì bấm bỏ, máy chủ thêm dòng đối ứng, hàng về đúng lô cũ. Không bỏ được tồn đầu kỳ, lần kiểm đếm, và mọi lần ghi **trước lần đếm gần nhất** (số đếm đã bù phần sai, bỏ nữa là bù hai lần).
- **Không nhập lô lùi về trước lần đếm gần nhất**, cùng lý do.
- **Kiểm đếm** gửi kèm số tồn đang hiện trên màn hình; số đó đã đổi thì máy chủ không ghi, yêu cầu xem lại.
- **Dư lúc đếm mà chưa có lô nào** thì thành một lô chưa có giá vốn.
- **Giá lô sửa được**, có lý do, giữ lại giá cũ; không đụng giá vốn trên đơn.
- **Đơn vị của sản phẩm đã bật kho thì khóa.** Đây là chốt duy nhất thêm vào bảng cũ (bảng sản phẩm).
- **Danh sách lý do biến động nằm ở một chỗ** (`private.stock_kinds`). Thêm một loại xuất khác chỉ cần một dòng.
- **`xoa_ban_thu.sql` giữ nguyên bản chủ đã duyệt.** Trên bản đã có bảng kho nó tự dừng, không xóa gì. Vì vậy trên bản thử phải xóa và nhập thử sổ **trước** khi thêm bảng kho.
