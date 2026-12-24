# Công nợ nhà cung cấp: thiết kế (chủ DUYỆT 22/12/2026)

**N1, N2 và N3 đã viết và thử trên máy chủ tạm, chưa chạy lên bản thử hay bản chính.** N3 (màn hình, đối chiếu tuần) chờ Codex soát. Codex soát lần 1 (22/12/2026) nêu 9 lỗi; đã sửa 23/12/2026 (mục cuối), chờ soát lại. Số trong ví dụ là số giả. "NCC" là xưởng giao hàng cho mình, sau này là nơi bán nguyên liệu.

## 1. Việc gì làm đổi nợ NCC

**Còn nợ NCC = nợ đầu kỳ + hàng đã nhận − hàng trả lại − tiền đã trả ± điều chỉnh.** Số âm là mình đang trả trước.

| Việc | Nợ NCC |
|---|---|
| Nhập lô, chọn NCC | Tăng: số lượng × giá lô |
| Giao thẳng từ xưởng cho khách (kho bước 2) | Tăng như nhập lô |
| Nhận hàng của sản phẩm chưa bật kho | Tăng, ghi tay số tiền và ghi chú. **Sau này nguyên liệu cũng đi đường này** |
| Trả hàng cho xưởng | Giảm: số lượng × giá đúng lô đó. Không trả quá số xưởng đã giao |
| Xưởng giao thẳng nhầm sang sản phẩm chưa theo dõi kho | Hiện "chờ giá"; chủ điền giá thì tăng: số lượng × giá đó |
| Sửa giá lô, bỏ lần nhập | Tự chỉnh theo phần chênh |
| Trả tiền NCC; NCC hoàn tiền lại | Giảm; tăng |
| NCC bớt tiền, tính thêm | Điều chỉnh, bắt buộc lý do |
| Tồn đầu kho, đếm kho, chuyển loại, hỏng, biếu, mẫu, vay, trả hàng vay | **Không đổi** |
| Khách trả hàng, hủy đơn, đưa về chưa giao | **Không đổi**, kể cả đơn giao thẳng; chỉ giảm khi mình thật sự trả hàng cho xưởng |

Ví dụ: nhập 10 kg giá 400.000 đ, nợ 4.000.000 đ. Trả lại 2 kg lỗi, còn 3.200.000 đ. Trả tiền 2.000.000 đ, còn 1.200.000 đ.

- **Lô chưa có giá** thì chưa tính được nợ. App hiện "1 lô chờ giá" cạnh số nợ, không coi là 0 đồng. Điền giá xong thì nợ tự tăng.
- **Giá lô phải là giá xưởng tính cho mình.** Tiền xe trả cho người khác thì ghi chi phí như hiện nay, không cộng vào giá lô.
- **Trả hết một lô thì nợ của lô đó về đúng 0**, không lệch đồng lẻ do làm tròn.

## 2. Nợ đầu kỳ, không tính hai lần

Mỗi NCC có một **ngày bắt đầu** và một số **nợ đầu kỳ**: số còn nợ tính đến hết ngày hôm trước, kèm ghi chú bằng chứng. Không nợ thì ghi 0; đang trả trước thì ghi số âm. Anh tự nhập, công cụ không tự chép từ Sheet.

- **Tồn đầu kho không bao giờ tạo nợ.** Hàng cũ chưa trả tiền đã nằm trong nợ đầu kỳ.
- Lô có ngày nhập **trước** ngày bắt đầu không tạo nợ; từ ngày đó trở đi thì có. Tiền trả cũng vậy: trước ngày bắt đầu thì app không nhận.
- Trả xưởng hàng thuộc tồn đầu: app hỏi NCC nào rồi giảm nợ của NCC đó.

## 3. Trả tiền NCC

- **Trả một phần, trả trước đều được.** Trừ vào tổng nợ của NCC, không phải chọn từng lô. Trả dư thì lần nhập sau tự trừ.
- **Bấm hai lần chỉ ghi một dòng**, như khoản thu của khách. Cùng NCC, cùng ngày, cùng số tiền thì app hỏi lại "có phải khoản khác không".
- **Ghi sai thì "Bỏ dòng"**, có lý do; dòng cũ vẫn giữ. Không sửa, không xóa.

**Tách hẳn khỏi khách hàng:** bảng riêng, không đụng khoản phải thu, khoản thu, cọc.

**Không trừ lãi hai lần:** lãi đã trừ giá vốn khi bán, nên trả tiền NCC **không vào lãi**. App nhắc ngay ở ô trả tiền: đừng ghi khoản này vào Chi phí tháng. Tiền NCC bớt cho mình cũng không tự vào lãi; muốn lãi đúng thì sửa giá vốn.

**Có vào tiền ra:** đối chiếu tiền tuần thêm dòng "Trả NCC" (tiền mặt, chuyển khoản). Không thêm thì số app và số ngân hàng lệch nhau.

## 4. Bảng, quyền, nguyên liệu sau này

**Ba bảng mới**, sao lưu từ 36 lên 39 bảng:
- **Nhà cung cấp:** tên, số điện thoại (không bắt buộc), ngày bắt đầu, đang dùng hay ẩn.
- **Sổ NCC:** mỗi việc ở mục 1 là một dòng: NCC, ngày, loại, số tiền cộng hoặc trừ, lô nếu có, tiền mặt hay chuyển khoản, ghi chú, người ghi.
- **Hàng giao nhầm chờ giá** (23/12/2026): hàng xưởng giao thẳng nhưng là sản phẩm chưa theo dõi kho: dòng đơn, sản phẩm, số lượng, các lần điền giá.

Bảng lô thêm một ô "NCC". Dòng nợ do máy chủ ghi **cùng lúc** với lần nhập, trả hàng hay sửa giá: được cả hai hoặc không gì cả.

**Nguyên liệu:** sổ NCC chỉ cần biết nợ ai, bao nhiêu, vì sao; không bắt buộc có lô thành phẩm. Ngay bây giờ ghi tay được tiền mua thịt, gia vị. Sau này có kho nguyên liệu thì chỉ nối thêm một nguồn, không làm lại sổ. Lượt này **không** làm kho nguyên liệu và sản xuất. Lưu ý: tiền nguyên liệu ghi ở đây **chưa vào lãi** cho đến khi có giá vốn sản xuất.

## 5. Màn hình (điện thoại trước)

| Việc | Thao tác |
|---|---|
| Xem nợ | Mục **NCC**: tổng nợ, rồi từng NCC với số còn nợ; chạm vào xem các dòng và số dư sau mỗi dòng |
| Nhập lô | Như thiết kế kho, thêm ô NCC, điền sẵn NCC lần trước |
| Trả tiền | Chạm NCC, **Trả tiền**, số tiền (có nút "Trả hết"), tiền mặt hay chuyển khoản, Lưu |
| Ghi nợ tay, điều chỉnh | Trong NCC, nút **Ghi thêm**, số tiền, lý do, Lưu |

## 6. Chia bước

| Bước | Làm | Bài thử chính |
|---|---|---|
| N1 | Hai bảng, quyền, sao lưu; nợ đầu kỳ, ghi tay, trả tiền, bỏ dòng | Nợ = tổng các dòng; bấm hai lần, hai người cùng ghi; bán hàng không xem được |
| N2 | Nối với kho: nhập, giao thẳng, trả xưởng, sửa giá, bỏ lần ghi, chuyển vay thành mua | Từng dòng của bảng mục 1; chuỗi ngẫu nhiên so với cách tính độc lập; **nợ khách, thu, lãi không đổi một đồng** |
| N3 | Màn NCC; dòng "Trả NCC" ở đối chiếu tuần | Điện thoại 390px; tiền ra khớp tổng tiền đã trả |

## Đã chốt (chủ DUYỆT 22/12/2026, cả 6 đề xuất)

1. **Thứ tự:** sau kho bước 2, trước màn hình kho.
2. **Trả tiền** trừ vào tổng nợ của NCC, không chọn từng lô.
3. **Chỉ chủ ghi; kế toán xem;** bán hàng và marketing không thấy gì.
4. **Nợ đầu kỳ:** mỗi NCC một số tổng, kèm ghi chú bằng chứng.
5. **Hạn trả NCC:** chưa làm.
6. **Hàng vay mà trả bằng tiền:** có nút "Chuyển vay thành mua" (ở N2): hết nợ hàng, thành nợ tiền theo giá chủ nhập.

Quy tắc "nợ NCC = tổng các dòng trong sổ NCC" đã ghi vào `docs/quy-tac-so-lieu.md` (A13).

## N1: những điểm rõ thêm

- **Nợ đầu kỳ ghi sai:** bỏ dòng cũ rồi ghi lại. Mỗi NCC chỉ có một dòng nợ đầu kỳ còn hiệu lực. **Ngày bắt đầu** không đổi được sau khi thêm.
- **Bỏ dòng** thì dòng đối ứng mang ngày của dòng gốc, để tiền ra của đúng tuần đó về đúng.
- **Hai NCC không được trùng tên**, không phân biệt chữ hoa.
- **Ẩn NCC** chỉ để gọn danh sách; nợ vẫn tính, vẫn ghi được.
- **Tháng đã chốt lãi** vẫn ghi lùi ngày trả NCC được, vì khoản này không vào lãi.

## N2: những điểm rõ thêm

- **Nợ của một lô = làm tròn((đã nhận − đã trả) × giá lô đang dùng).** Mỗi việc chỉ ghi phần chênh, nên trả lắt nhắt hết lô vẫn về đúng 0.
- **Không chọn NCC** khi nhập hay giao thẳng thì không ai bị ghi nợ. Lô có NCC thì chỉ trả được cho đúng NCC đó.
- **Chọn nhầm NCC:** bỏ lần nhập rồi nhập lại. Lô đã bán bớt, hoặc đã đếm kho sau đó, thì không bỏ được: ghi điều chỉnh ở cả hai NCC, có lý do.
- **Lô nhập trước ngày bắt đầu của NCC** không tạo nợ, nhưng trả lô đó cho xưởng thì vẫn giảm nợ.
- **Dòng nợ theo lô** không bỏ được ở sổ NCC; phải sửa ở kho, để kho và nợ luôn khớp.
- **Chuyển vay thành mua** lấy cả phần hàng còn nợ của lần vay đó, tồn không đổi; giá vốn của lô vay thành giá mua. Bỏ được: hết nợ tiền, lại còn nợ hàng, nhưng giá lô giữ nguyên giá vừa nhập.
- **Giao thẳng rồi đưa về chưa giao:** vẫn nợ xưởng. Hàng chưa từng tới thì bỏ phần nhập, nợ tự giảm.

**Rõ thêm từ kho bước 2:** giao thẳng mà xưởng giao thiếu hoặc ghi sai số thì số nhận của lô đổi theo, nên nợ NCC cũng đổi theo đúng số thật nhận.

## N3: những điểm rõ thêm (làm xong 22/12/2026, chờ Codex soát)

- **Vào màn NCC:** Báo cáo, nút **Nợ NCC**. Chủ ghi, kế toán chỉ xem, bán hàng và marketing không thấy nút.
- **Tổng nợ** chỉ cộng những nơi mình đang nợ. Tiền trả trước ghi thành dòng riêng, không trừ vào tổng, để không che mất khoản phải trả.
- **Sổ của từng NCC** xếp mới nhất ở trên; số dư sau mỗi dòng do máy chủ cộng theo ngày, rồi theo thứ tự ghi. Dòng bỏ và dòng gốc đều còn, gạch ngang.
- **Ghi thêm** có sáu việc: mua hàng không qua kho, tăng nợ, giảm nợ, NCC trả lại tiền, nợ đầu kỳ, đầu kỳ đang trả trước. Hai việc cuối chỉ hiện khi NCC chưa có nợ đầu kỳ còn hiệu lực.
- **Trả nhiều hơn số nợ** vẫn ghi được; app báo trước phần dư thành tiền trả trước.
- **Nghi trùng:** cùng NCC, cùng loại, cùng ngày, cùng số tiền thì máy chủ hỏi lại, kể cả mua hàng không qua kho và điều chỉnh.
- **Đối chiếu tuần:** "Trả NCC" đã trừ tiền NCC trả lại, nên có thể là tiền vào. Bỏ một dòng trả tiền của tuần đã đối chiếu thì app báo số tuần đó đã thay đổi.
- **Chưa có ở N3:** ô chọn NCC khi nhập lô (đi cùng màn hình kho); đổi tên, số điện thoại, ẩn NCC (máy chủ làm được, chưa có nút).
- **Khi đưa lên:** chạy migration trước, app sau.

## Sửa sau khi Codex soát (23/12/2026, chờ soát lại)

1. **Trả xưởng không quá số đã nhận.** Hàng dư do đếm kho không phải hàng xưởng giao, nên không trả cho xưởng được. Ví dụ: nhập 10, đếm được 12 thì chỉ trả tối đa 10. Muốn bỏ lần nhập mà đã trả một phần thì bỏ lần trả trước.
2. **Lô giao thẳng chỉ dùng cho đúng dòng đơn của nó**, kể cả khi đơn có dòng khác cùng sản phẩm lấy từ kho.
3. **Giao nhầm sang sản phẩm chưa theo dõi kho** không còn mất nợ. Ví dụ: giao thẳng 4 kg giá 400.000, thật ra 1 kg là hàng khác. Nợ hiện 1.200.000 và "1 kg chờ giá"; điền 300.000 thì nợ thành 1.500.000. Xưởng không tính tiền thì điền 0. Sửa giá phải có lý do. Sản phẩm **đang** theo dõi kho thì vẫn là lô chờ giá như cũ.
4. **Mua hàng không qua kho, tăng nợ, giảm nợ** cũng qua chốt nghi trùng.
5. **Trả tiền theo số nợ đã cũ thì không ghi.** Màn hình đọc số nợ và sổ trong một lần. App gửi kèm số nợ đang hiện; máy chủ thấy khác thì từ chối, app hiện số mới, giữ nội dung đang nhập, anh xem lại rồi bấm Lưu lần nữa.
6. **Đối chiếu tuần** báo khớp hay lệch theo số máy chủ vừa lưu. Danh sách các lần trả và hai tổng "Trả NCC" cùng một lần đọc.
7. **App mở qua nửa đêm** thì ngày mặc định và ngày muộn nhất là ngày mới, cả ở Nhập đơn.
8. **`sao_luu.py xuat`** đọc mọi bảng trong một lần, như sao lưu tự động.
9. Ô nhập của màn NCC không còn trùng mã với ô "Thêm khách mới".

## Sửa sau lần Codex soát `7334225` (23/12/2026, chờ soát lại)

1. **Sửa giá bán của dòng gộp:** hai xưởng cùng giao nhầm một sản phẩm, cùng giá bán thì hồ sơ gộp một dòng. Chỉ sửa giá bán (hoặc đổi sản phẩm) thì mỗi xưởng giữ đúng số kg và giá mua của mình. Sửa **số lượng** thì chọn từng xưởng, xem mục dưới.
2. **Lô "khách trả hàng" của lần trả ghi nhầm** (đã bỏ dòng hàng về, hoặc đơn hủy vì hàng chưa đi) không trả xưởng được nữa, kể cả khi lô đó đã bán hết.
3. **Giao thẳng** so dòng trùng theo mã dòng, không phân biệt chữ hoa, chữ thường.
4. **Trả tiền bắt buộc kèm số nợ đang hiện.** Thiếu thì máy chủ không ghi. Nợ do kho ghi và khoản trả tiền của cùng một NCC phải chờ nhau, nên số nợ lúc so luôn là số cuối cùng.
5. **Điền giá mua lần đầu là 0:** món chuyển sang mục "Hàng giao nhầm không tính tiền", vẫn có nút Sửa giá.
6. **Điền giá cùng lúc với sửa đơn** không còn khóa chết. Thứ tự khóa chung: dòng đơn, khách, sản phẩm, NCC (nhiều NCC thì theo mã), món giao nhầm.
7. **Lưu đối chiếu rồi chuyển tuần khác:** lời báo hiện trên thanh, ghi rõ tuần nào, không hiện ở tuần đang mở.
8. **Đơn "đã giao ngay" nhập dở qua nửa đêm:** bấm Lưu thì app đổi ngày giao, hạn trả sang ngày mới, chưa lưu, nhắc xem lại; bấm lần nữa mới lưu. Đơn hẹn ngày giao thì giữ ngày đã chọn.

## Hai điểm chủ chốt sau khi sửa 8 lỗi (23/12/2026, chủ DUYỆT, chờ Codex soát)

1. **Sửa số kg của dòng gộp hàng hai xưởng:** mỗi xưởng một ô, ghi rõ tên xưởng và số đang ghi. Sửa ô nào thì hàng và nợ của xưởng đó đổi. Ví dụ: Bảy 1 kg, Tám 1 kg; sửa Bảy còn 0,5 thì chỉ nợ Bảy giảm. Chuyển 1 kg từ Bảy sang Tám cũng ghi được dù tổng không đổi. Dòng chỉ có một xưởng vẫn một ô như trước, kể cả khi gộp thêm hàng lấy từ kho. App chưa xem được xưởng (mất mạng) thì không cho lưu, có nút Xem lại. Bán hàng không được xem xưởng nên vẫn một ô; đề nghị của bán hàng chờ duyệt.
2. **Hàng khách trả đã trả tiếp cho xưởng** thì không bỏ dòng hàng về, không hủy đơn vì hàng chưa đi được: phải bỏ lần trả xưởng trước. Hàng về lại lô xưởng đã giao thì chỉ chặn việc bỏ dòng hàng về, khi lô không còn đủ số đang bỏ và lần trả xưởng ghi sau lúc hàng về; hủy đơn thì không chặn. "Đưa về chưa giao" vốn đã không dùng được cho đơn có điều chỉnh. Lần trả xưởng ghi trước một lần đếm kho thì hiện không bỏ được, nên dòng hàng về đó cũng không bỏ được.

## Sau lần Codex soát `7334225..7fe4cc7` (24/12/2026, chờ soát lại)

1. **Lỗi 1, tiền khách lệch khi sửa lên rồi sửa về trên đơn có chiết khấu:** đã sửa theo **cách 1** (chủ DUYỆT 24/12/2026), xem cuối mục này.
2. **Lỗi 2, đã sửa:** một xưởng về 0 kg rồi sửa tiếp thì phần thêm là của xưởng còn hàng. Khi chỉ còn một xưởng thì vẫn là một ô, nên muốn ghi hàng trở lại cho xưởng đã về 0 thì chưa làm được từ ô này.
3. **Lỗi 3, giữ nguyên, thêm bài thử:** hàng về lại lô xưởng, trả tiếp cho xưởng, rồi hủy đơn vì hàng chưa đi. Nhập 10 kg × 100.000, trả xưởng 2: sau khi hủy, tồn 8 kg, nợ xưởng 800.000, nợ khách và lãi tháng về đúng như trước khi có đơn. Chốt hủy đơn chỉ dành cho **lô riêng** của hàng khách trả, vì ở đó hủy đơn làm số trả xưởng lớn hơn số đã nhận.
4. **Lỗi 4, đã sửa:** hàng giao thẳng chưa chọn nhà cung cấp là ô riêng "Hàng giao thẳng, chưa chọn nhà cung cấp", không lẫn với hàng lấy kho.
5. **Lỗi 5:** ghi ở "Việc để làm sau" trong `docs/plan.md`.

### Đề xuất cho lỗi 1 (chủ DUYỆT cách 1 ngày 24/12/2026)

**Lỗi:** Sửa ghi sai thêm hàng thì phần thêm bị trừ chiết khấu của dòng gốc; bớt hàng thì bớt theo giá bình quân đang ghi. Hàng giao nhầm vốn không được trừ chiết khấu, nên thêm vào rẻ, bớt ra đắt. Lỗi có từ trước phần kho. Đã đo trên máy chủ tạm:

| Ca (chiết khấu cả đơn 400.000) | Trước | Lần 1 | Lần 2 |
|---|---:|---:|---:|
| Hai xưởng, chuyển 0,5 kg sang rồi chuyển lại | 3.600.000 | 3.577.500 | 3.562.500 |
| Một dòng giao nhầm, thêm 0,5 kg rồi bớt 0,5 kg | 3.600.000 | 3.802.500 | 3.585.000 |
| Hàng gốc, thêm 0,5 kg rồi bớt 0,5 kg | 3.600.000 | 3.825.000 | 3.600.000 (đúng) |

**Cách 1 (đề nghị chọn).** Hai quy tắc ở máy chủ:
- Thêm vào mức giá đang có thì tính theo đúng giá thực của mức đó (đã gồm chiết khấu, đổi giá nếu có). Giá thực được giữ nguyên qua các lần thêm bớt, nên sửa về số cũ thì tiền về đúng số cũ.
- Chuyển giữa hai xưởng (cùng lần gửi, cùng sản phẩm, cùng giá) thì tiền phần thêm bằng đúng tiền phần bớt, kể cả khi hai dòng có giá thực khác nhau.

**Cách 2 (đơn giản hơn).** Chỉ đổi phần thêm sang giá bình quân lúc đó. Hai ca trên đúng, nhưng còn lệch vài đồng do làm tròn khi sửa nhiều lần, và chuyển giữa hai dòng có giá thực khác nhau vẫn đổi tiền.

Thử bằng mô phỏng 200.000 ca ngẫu nhiên (một đoạn mã riêng, chưa phải mã máy chủ): cách 1 không ca nào lệch; cách 2 lệch hơn nửa số ca sửa nhiều lần (nhiều nhất 10 đồng) và khoảng nửa số ca chuyển.

**Ảnh hưởng tới đơn đã có (cả hai cách):**
- Không tính lại đơn cũ. Tiền, nợ khách, phiếu, tháng đã chốt giữ nguyên; chỉ các lần Sửa ghi sai ghi sau này tính theo cách mới.
- Đơn từng sửa lên rồi sửa về mà đã lệch thì vẫn lệch. Có thể làm một danh sách chỉ đọc cho chủ xem, sửa từng đơn bằng dòng điều chỉnh.
- Thêm kg vào dòng **giao nhầm** của đơn có chiết khấu: phần thêm không còn được trừ chiết khấu (0,5 kg × 450.000 là 225.000, trước là 202.500). Dòng hàng gốc như cũ. Sản phẩm hoặc giá chưa có trên dòng cũng như cũ.
- Đề nghị của bán hàng: phần thêm phải tính lại lúc duyệt, như phần bớt hiện nay.

**Phải sửa cùng lúc:** các hàm tính tiền điều chỉnh, hàm phiếu và phần xem trước của app. Không thêm bảng, cột, quyền. Vì là hàm đang chạy ở app thật nên phải là migration mới, và chỉ đưa lên khi chủ đồng ý.

### Đã viết cách 1 (24/12/2026, chờ soát, chưa đưa lên bản thử hay bản chính)

Migration `20261224100000_gia_thuc_sua_ghi_sai.sql`: chỉ sửa hàm, không thêm bảng, cột, quyền. **Đưa lên riêng được, không phải chờ kho:** file chỉ dùng các hàm có trước phần kho; đã dựng một máy chủ tạm chưa có kho, chạy file này, thử đạt, rồi chạy tiếp các file kho lên trên cũng được. Nếu lên trước kho thì sau này các file kho có số nhỏ hơn file này, phải cho phép chạy file có số nhỏ hơn. App và máy chủ phải lên cùng đợt: app cũ vẫn ghi đúng tiền (máy chủ tính), chỉ số xem trước là số cũ.

**Đã giảm giá rồi mới thêm kg: phần thêm có được giảm theo.** Ví dụ 10 kg × 100.000 = 1.000.000, giảm giá 50.000 còn 950.000, tức 95.000 một kg:

| Việc | Cách mới | Trước đây |
|---|---:|---:|
| Thêm 2 kg | thêm 190.000, thành 1.140.000 | thêm 200.000, thành 1.150.000 |
| Bớt lại 2 kg | về đúng 950.000 | còn 958.333 |

Muốn 2 kg thêm tính đủ giá thì sau khi thêm ghi một dòng Đổi giá cộng 10.000.

**Kiểm (24/12/2026):** bài thử mới 56/56 (mã `cae0be4` trượt 35); 31 bộ SQL, kho 61/61, máy chủ giả so với thật 53/53 và 44/44, chín bộ nhiều phiên, màn NCC 162/162, 47 bộ trình duyệt và logic đều đạt; 280 chuỗi có kho (đã bật chiết khấu, 62 lần chuyển kg ở đơn có chiết khấu) và 120 chuỗi thường không vỡ quy tắc nào. Cùng bộ chuỗi trên máy chủ cũ báo tiền khách đổi ở 11/60 chuỗi. Chưa thử trên Supabase thật và điện thoại thật.

**Các điểm cần biết:**
- Đơn cũ: thử trên 136 đơn có sửa ghi sai dày đặc và 375 đơn ngẫu nhiên ghi bằng mã cũ, chạy migration rồi so: tiền, từng dòng điều chỉnh và phiếu giữ nguyên từng đồng, cả ở máy chủ lẫn app.
- Đề nghị của bán hàng đang chờ lúc đưa lên: tính theo cách mới khi chủ duyệt.
- Duyệt muộn một lần chuyển kg: tiền chuyển là số của dòng cho đi **lúc duyệt**, nên vẫn không đổi tổng tiền.
- Vừa chuyển vừa tăng tổng trong một lần gửi: phần chuyển bằng đúng tiền bớt, phần dư theo giá thực của dòng nhận.
- Hai lần gửi riêng (bớt ở dòng này, lần khác thêm ở dòng kia) không coi là chuyển: mỗi lần theo giá thực của dòng mình.
- Đơn không chiết khấu trước đây cũng có thể lệch 1 đồng khi số kg lẻ; nay hết.
- Mức giá chỉ còn vài gam thì giá thực suy từ số tiền đã làm tròn, nên thêm nhiều kg vào có thể chênh vài đồng so với đơn giá; bớt lại vẫn về đúng số cũ.
