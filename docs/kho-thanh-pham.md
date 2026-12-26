# Kho thành phẩm: thiết kế (chủ DUYỆT 22/12/2026)

Bước 1, 2 và màn Kho (bước 3, 24/12/2026) đã viết và thử trên máy chủ tạm, **chưa chạy lên bản thử hay bản chính**. Bước 4 trở đi chưa làm. Số trong ví dụ là số giả.

## 1. Thêm gì, và vì sao không đụng tiền, công nợ

**Năm bảng mới, không thêm cột vào bảng nào đang có** (sửa 25/12/2026: lỗi A3 cần thêm cột `nguon` vào bảng điều chỉnh đơn, xem `plan.md`, chủ duyệt cách làm 25/12/2026, chưa lên máy chủ nào)**:** *sản phẩm theo dõi kho* (mã, ngày bắt đầu); *lô* (sản phẩm, ngày nhập, hạn dùng nếu có); *giá vốn lô* (để riêng, vì bán hàng không được xem); *biến động* (ngày, sản phẩm, lô, số cộng hoặc trừ, lý do, nguồn, người ghi); *câu hỏi hàng về* (thêm 22/12/2026, xem mục Bước 2). Tồn = cộng các dòng biến động. Không sửa, không xóa; ghi sai thì thêm dòng đối ứng.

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

**Giao thẳng từ xưởng** (chủ duyệt thêm 22/12/2026; đã làm ở bước 2). Một thao tác ghi cả nhập và xuất. Lô đó **dành riêng cho đúng đơn**: đơn khác và xuất khác không lấy được, đơn đó không lấy lô trong kho, nên giá vốn lô đúng. Tồn trong kho không đổi. Khách trả hàng thì hàng về đúng lô đó và thành hàng trong kho bình thường.

**Trả hàng cho xưởng** (chủ duyệt thêm 22/12/2026; đã làm ở bước 1). Loại riêng, bắt buộc lý do. Chọn đúng lô nào thì trừ đúng lô đó, đúng giá vốn lô đó. Phần giảm nợ xưởng: xem `docs/cong-no-ncc.md`.

**Chuyển loại** (chủ duyệt thêm 22/12/2026; đã làm ở bước 1). Một thao tác trừ loại này, cộng loại kia, được cả hai hoặc không gì cả. Lấy lô cũ trước; giá vốn, ngày nhập, hạn dùng của từng lô đi theo. Ví dụ chuyển 6 kg gồm 4 kg giá 400.000 đ và 2 kg giá 410.000 đ: loại kia có thêm đúng hai lô đó.

Kho chỉ **đọc** đơn, không ghi vào đơn, khoản nợ hay khoản thu, nên không đổi được số tiền nào. Mỗi lần giao chỉ trừ một lần. Thiếu hàng không phải lỗi: vẫn giao, tồn âm hiện đỏ. **Rủi ro còn lại:** kho ghi cùng lúc với đơn, nên nếu mã kho có lỗi thì lần giao đó không lưu được (không ghi nửa chừng). Bước 2 phải thử kỹ chỗ này.

## 2. Ngày bắt đầu và tồn đầu kỳ

- **Bật từng sản phẩm.** Bật = nhập tồn đầu kỳ theo từng lô (ví dụ 10 kg giá 380.000 đ, 20 kg giá 400.000 đ). Ngày bật là ngày bắt đầu, không chọn ngày tương lai.
- **Trước khi đếm:** bấm Đã giao cho mọi đơn hàng đã rời kho, và ghi hết "Hàng hoàn về" còn treo. Đếm xong thì bật ngay, rồi mới giao tiếp. Áp dụng cho **mọi lần đếm**: còn đơn đến ngày giao mà chưa bấm giao thì app liệt kê và nhắc trước khi cho đếm, vì hàng đã đi mà chưa bấm giao sẽ bị trừ hai lần (chủ duyệt thêm 22/12/2026; làm ở bước 3).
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

Mục **Kho** mở ra thấy ngay **ba số** của từng sản phẩm (chủ duyệt thêm 22/12/2026), âm thì đỏ; chạm vào để xem lô và biến động.

| | Tồn trong kho | Khách đã đặt, chưa giao | Còn bán được |
|---|---|---|---|
| Có 25 kg, khách đặt 10 kg | 25 | 10 | 15 |
| Bấm Đã giao 10 kg đó | 15 | 0 | 15 |

"Đã đặt" chỉ đếm từ đơn, không ghi vào kho. Đơn giao thẳng từ xưởng không tính vào "đã đặt".

| Việc | Thao tác |
|---|---|
| Nhập lô | Sản phẩm, số lượng, giá vốn (điền sẵn giá lô gần nhất), Lưu. Ngày mặc định hôm nay; hạn dùng không bắt buộc |
| Kiểm đếm | Danh sách sản phẩm, gõ số đếm được, app hiện chênh lệch, Lưu. Thiếu trừ lô cũ trước, dư cộng vào lô mới nhất |
| Xuất khác | Hỏng / Biếu / Mẫu, sản phẩm, số lượng, ghi chú lý do bắt buộc, Lưu |
| Báo cáo | Chọn ngày hoặc tháng: tồn đầu, nhập, xuất đơn, hàng về, xuất khác, chênh lệch đếm, tồn cuối. Máy chủ tính |

Lúc nhập đơn và lúc bấm giao: một dòng vàng "Còn bán được 5 kg, đơn cần 8 kg", vẫn lưu và giao được.

**Tránh sửa trùng tệp.** Nhánh `claude/giao-dien-may-tinh` đang sửa `app.js`, `index.html`, `styles.css`, `vi.js` và cuối `plan.md`; không đụng `supabase/`. Vì vậy kho dùng tệp riêng: `app/js/kho.js`, `app/kho.css`, `app/messages/kho.vi.js`, migration mới. Bước 1, 2 làm ngay được. Vài dòng nối vào `index.html`, `app.js` (nút Kho, cảnh báo) làm **sau khi nhánh kia được gộp**.

## 5. Chia bước, bài thử, và nhập tiền trước

| Bước | Làm | Bài thử chính |
|---|---|---|
| 1 | Bảng, quyền, sao lưu (31 lên 36 bảng, thêm 3 bảng NCC là 39); nhập lô, tồn đầu, kiểm đếm, xuất khác, vay và trả, trả xưởng, chuyển loại | Tồn = tổng biến động; không sửa, xóa được; thiếu lý do bị từ chối; bán hàng không thấy giá vốn |
| 2 | Ba chỗ gắn ở mục 1; giao thẳng từ xưởng | Từng dòng của bảng mục 1; bấm giao hai lần, hai người giao cùng lúc; đơn cũ không trừ; **chạy cùng một chuỗi việc có kho và không kho: nợ, thu, lãi giống từng đồng** |
| 3 | Bản mẫu bấm thử, rồi màn Kho với ba số tồn; nhắc đơn chưa bấm giao trước khi đếm | Điện thoại 390px; bấm Lưu hai lần chỉ ghi một dòng |
| 4 | Báo cáo, cảnh báo thiếu hàng theo số còn bán được | Tồn cuối kỳ này = tồn đầu kỳ sau; tổng các ngày = tháng |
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
8. **Bốn chỗ thêm:** trả xưởng, chuyển loại (mục 1), nhắc trước khi đếm (mục 2), ba số tồn (mục 4).

## Bước 1: những điểm rõ thêm so với thiết kế

- **Tồn đầu kỳ và ngày bắt đầu** luôn là hôm nay, app không cho chọn ngày.
- **"Bỏ lần ghi"** (mới): ghi sai thì bấm bỏ, máy chủ thêm dòng đối ứng, hàng về đúng lô cũ. Không bỏ được tồn đầu kỳ, lần kiểm đếm, và mọi lần ghi **trước lần đếm gần nhất** (số đếm đã bù phần sai, bỏ nữa là bù hai lần).
  - **Lần xưởng giao thẳng** (chủ DUYỆT 26/12/2026): xét từng lô. Lô nào đã có hàng về kho (khách trả, đưa về chưa giao, hủy vì hàng chưa đi) rồi mới kiểm đếm thì khóa cả lần ghi. Ghi nhầm thì điều chỉnh nợ xưởng ở màn Nhà cung cấp, có lý do. Kiểm đếm lúc hàng chưa về kho lần nào thì vẫn bỏ được.
- **Ghi giống hệt trong 30 phút thì app hỏi lại** (chủ DUYỆT 26/12/2026): nhập lô, vay, trả vay, trả xưởng, xuất khác, chuyển loại. Không tính ghi chú, lý do; bỏ qua lần đã bị bỏ. Bấm "Vẫn ghi" thì ghi. Kiểm đếm không cần, vì đã so số trên màn.
- **Chuyển vay thành mua** gửi kèm số còn vay đang hiện; **giao thẳng** gửi kèm các dòng, số lượng, giá, tổng tiền đang hiện (không so tiền cọc). Máy khác vừa đổi thì máy chủ không ghi, mời xem lại (26/12/2026).
- **Không nhập lô lùi về trước lần đếm gần nhất**, cùng lý do.
- **Kiểm đếm** gửi kèm số tồn đang hiện trên màn hình; số đó đã đổi thì máy chủ không ghi, yêu cầu xem lại.
- **Dư lúc đếm mà chưa có lô nào** thì thành một lô chưa có giá vốn.
- **Giá lô sửa được**, có lý do, giữ lại giá cũ; không đụng giá vốn trên đơn.
- **Đơn vị của sản phẩm đã bật kho thì khóa.** Đây là chốt duy nhất thêm vào bảng cũ (bảng sản phẩm).
- **Trả xưởng:** chỉ lô tồn đầu hoặc lô nhập; không quá số xưởng đã giao trừ số đã trả (`HH86_STOCK_LOT_RECEIVED`). Hàng dư do đếm kho cộng vào lô để có giá vốn, nhưng không tính là hàng xưởng giao (sửa 23/12/2026). Lô có từ hàng khách trả mà lần trả đó đã bỏ thì không trả xưởng được. Ngược lại, hàng khách trả đã trả tiếp cho xưởng thì phải bỏ lần trả xưởng trước, rồi mới bỏ được dòng hàng về hoặc hủy đơn vì hàng chưa đi (`HH86_STOCK_GOODS_SENT`, chủ DUYỆT 23/12/2026). Riêng hàng về lại đúng lô xưởng đã giao thì hủy đơn không bị chặn, vì tồn, nợ và lãi vẫn khớp (kiểm 24/12/2026). Lô đó sổ đang ghi đã xuất cho việc khác thì việc kia tự chuyển sang lô khác, vì hàng trả đi thật là của lô này. Hàng vay thì dùng "trả hàng vay".
- **Chuyển loại:** hai loại phải cùng đơn vị (kg sang kg) và đều đã bật kho; không chuyển quá số đang có, vì phần thiếu không có giá vốn để đi theo.
- **Lô nhập đã trả xưởng hoặc chuyển loại** thì muốn bỏ lần nhập phải bỏ lần kia trước, nếu số còn lại không đủ. Đã trả xưởng một phần thì luôn phải bỏ lần trả trước, kể cả khi đếm kho làm lô có dư.
- **Danh sách lý do biến động nằm ở một chỗ** (`private.stock_kinds`). Thêm một loại xuất khác chỉ cần một dòng.
- **`xoa_ban_thu.sql` giữ nguyên bản chủ đã duyệt.** Trên bản đã có bảng kho nó tự dừng, không xóa gì. Vì vậy trên bản thử phải xóa và nhập thử sổ **trước** khi thêm bảng kho.

## Bước 2: những điểm rõ thêm so với thiết kế

- **Sửa đơn sau khi đã đếm kho thì tồn không đổi** (mới). Ví dụ: giao 5 kg, thật ra chỉ đi 4 kg; đếm kho đã thấy dư 1 kg và bù rồi; hôm sau mới ghi "giao thiếu 1 kg". Cộng nữa là cộng hai lần. Kho ghi thêm một dòng bù ngược, tồn giữ nguyên, giá vốn của đơn vẫn đúng 4 kg. Áp dụng cho giao thiếu, giao nhầm, sửa ghi sai, đưa về chưa giao, hủy vì hàng chưa đi. Hàng khách trả về thì luôn cộng.
- **App hỏi thay vì bắt đếm lại** (chủ DUYỆT 22/12/2026). Đơn giao trước lần đếm rồi "Đưa về chưa giao": máy chủ không biết hàng về thật hay chỉ sửa sổ, nên hỏi "Hàng có về kho sau lần kiểm ngày … không?"
  - **Có:** cộng lại đúng số, đúng lô, đúng giá vốn. **Không:** giữ nguyên. **Chưa rõ:** giữ nguyên, đơn nằm ở danh sách **"Cần xem lại kho"** tới khi trả lời.
  - Đã trả lời Không mà hàng về muộn thì đổi sang Có được. Bấm nhầm Có thì không đổi lại được: đếm kho lại.
  - Có lần đếm mới thì ngày trong câu hỏi đổi theo lần đếm đó. Hàng về trước lần đếm mới thì chọn Không, vì số đếm đã gồm hàng đó. Màn hình còn hiện lần đếm cũ thì máy chủ từ chối, yêu cầu xem lại.
  - Đơn đã giao lại trước khi trả lời: câu hỏi vẫn còn, vì vẫn cần biết hàng có về rồi mới đi lại hay không.
  - **Hàng hỏng ghi cho lần đưa về đó** chỉ trừ khi trả lời Có (cộng hàng về, rồi trừ phần hỏng). Chưa trả lời hoặc Không thì tồn giữ đúng số đếm. Hàng đã ở trong kho lúc đếm, sau đó mới bỏ vì hỏng, thì ghi ở "Xuất khác: hỏng".
  - Không hỏi khi: hủy vì hàng chưa đi (hàng vẫn ở kho lúc đếm), giao thẳng từ xưởng, hoặc chưa đếm lần nào từ lúc giao.
  - Phần máy chủ đã xong; màn hình làm ở bước 3.
- **Giao thẳng mà xưởng giao thiếu, ghi sai:** sửa luôn số nhận của lô đó, tồn trong kho không đổi. Xưởng giao nhầm sang sản phẩm khác thì thành một lô riêng chưa có giá, chờ điền giá. Sản phẩm kia **chưa theo dõi kho** thì kho không ghi, nhưng sổ NCC hiện "chờ giá" để không mất nợ (23/12/2026, `docs/cong-no-ncc.md`).
- **Khách đang giữ bao nhiêu hàng xưởng, bao nhiêu hàng kho** (26/12/2026): máy chủ tính, đã trừ hàng khách trả; app chỉ hiện. Bớt quá số còn lại của một nguồn thì từ chối.
- **Bớt số của phần giao thẳng** thì nợ xưởng giảm đúng số bớt, kể cả khi hàng khách trả đã bán tiếp cho đơn khác (26/12/2026).
- **Đơn có hai dòng cùng sản phẩm, một dòng giao thẳng, một dòng lấy kho:** lô giao thẳng chỉ cho đúng dòng của nó. Kho hết hàng thì dòng kia ghi thiếu, chờ nhập bù (sửa 23/12/2026).
- **Giao thẳng rồi "Đưa về chưa giao":** hàng thành hàng trong kho bình thường. Hàng chưa từng tới thì bỏ lần nhập đó.
- **Giao thẳng tính cho cả dòng đơn.** Một dòng nửa lấy ở xưởng, nửa lấy trong kho thì tách thành hai dòng.
- **Hàng về nhiều hơn số kho đã xuất** thì chỉ cộng lại bằng số đã xuất.
- **Đơn giao nhầm sản phẩm rồi hủy vì giao không thành:** ô "Hàng hoàn về" chỉ ghi được sản phẩm gốc của dòng, nên app hỏi cùng câu trên cho sản phẩm giao nhầm, kể cả khi chưa đếm kho lần nào.
- **Dòng kho do đơn sinh ra thì sửa ở đơn**, không bỏ được ở kho.
- **Tốc độ:** đo trên máy chủ tạm, đơn 5 sản phẩm đều bật kho, mỗi sản phẩm đã có hơn 4.000 dòng cũ: bấm Đã giao chậm thêm khoảng 0,02 đến 0,03 giây. Sản phẩm chưa bật kho: không chậm đáng kể.

## Bước 3: những điểm rõ thêm so với thiết kế

Viết ngày 24/12/2026, chờ soát. Chưa triển khai.

- **Tệp:** `app/js/kho.js`, `app/kho.css`, `app/messages/kho.vi.js`, migration `20261224300000_kho_xem.sql` (hai hàm chỉ đọc, không thêm bảng). Nhánh giao diện đã gộp vào nhánh này ở N3, nên đã nối vài dòng vào `app.js` và `index.html`.
- **Chỗ mở:** mục Kho ở thanh chính (từ 24/12/2026). Chủ thấy hết; kế toán thấy hết nhưng không có nút ghi; bán hàng chỉ thấy số tồn; marketing không có nút.
- **"Khách đã đặt"** đếm đơn đã xác nhận mà chưa bấm giao, kể cả đơn hẹn ngày sau. Không đếm đơn nháp.
- **Nhắc trước khi đếm:** đơn đến ngày giao, quá ngày, hoặc chưa ghi ngày, mà có sản phẩm sắp đếm. Áp dụng cả lúc Kiểm đếm và lúc Thêm sản phẩm. Trong lúc đếm mà có thêm đơn như vậy thì nhắc lại.
- **Kiểm đếm:** để trống là chưa đếm; hết sạch thì gõ 0. Có người ghi kho giữa chừng thì không lưu số nào, hiện số mới, giữ các số đã gõ để xem lại.
- **Cần xem lại kho:** "Có" cần bấm xác nhận thêm một lần vì không đổi lại được. "Không" lưu ngay, sau này đổi sang "Có" được. "Chưa rõ" không ghi gì.
- **Số lượng:** số lẻ dùng dấu phẩy. "1.250" bị từ chối vì không rõ là 1.250 hay 1,25.
- **Mất mạng lúc Lưu:** ô khóa, chỉ gửi lại y nguyên hoặc đóng; gửi lại không ghi thêm dòng.
- **Bản bấm thử:** `node prototype/kho/dong_goi.cjs` ra một tệp HTML, là app thật với máy chủ giả trong trang.

**Chủ duyệt nốt bốn điểm còn lại (24/12/2026):**

1. **Giao thẳng từ xưởng** (đã làm): nút trong hồ sơ đơn, cạnh Đã giao, chỉ chủ, chỉ khi đơn có sản phẩm đang theo dõi kho. Chọn dòng đi từ xưởng, nhà cung cấp, giá vốn, hạn dùng → Xem lại → Xác nhận đã giao. Đơn sang Đã giao và khách có nợ như nút Đã giao. Bấm hai lần chỉ có một lệnh; mất mạng thì ô khóa, gửi lại đúng mã cũ. Dòng bỏ chọn thì lấy hàng trong kho.
2. **Giá vốn theo lô:** hiện trong hồ sơ đơn, cạnh giá vốn của đơn, chỉ chủ và kế toán. Chỉ hiển thị, không đổi cách tính lãi.
3. **Bán hàng** xem thêm "Khách đã đặt" và "Còn bán được". Giá vốn, lô, nhà cung cấp, khách của đơn vẫn bị máy chủ chặn. Hàm đọc riêng `hh86_kho_con_ban` (migration `20261224400000_kho_con_ban.sql`) chỉ trả ba con số.
4. **Kho** là mục riêng ở thanh chính ("dùng nhiều đó, đưa ra thanh ngoài"), giữa Nhập đơn và Báo cáo; nút Kho trong Báo cáo đã bỏ. Chủ, kế toán, bán hàng thấy năm mục; marketing vẫn bốn mục.
