# Trước ngày mở tài khoản nhân viên

Ghi 27/12/2026, trên mã `968ebc6`. **Chỉ là tài liệu và bài thử: chưa sửa mã app, chưa sửa máy chủ, chưa áp lên đâu.** Mọi số và tên trong bài thử là giả.

**Kết luận: chưa mở được tài khoản cho nhân viên thật.** Phân quyền chính (ai thấy khách nào, đơn nào, giá vốn, Lương) đã đúng cho cả năm vai. Còn 14 việc ở mục 2, trong đó 4 việc mức cao, Chủ đã trả lời hết các câu hỏi ngày 27/12/2026; cách làm cũng đã được xác nhận (mục 1). Từng phần đổi bảng hoặc đổi quyền vẫn trình chủ "duyệt" trước khi sửa.

| Mục | Hôm nay | Bằng chứng chạy thật |
|---|---|---|
| R01 Sửa ghi sai khi còn yêu cầu chờ duyệt | **Còn** | Đơn đúng ra 2 kg, 400.000 đ thành 3 kg, 600.000 đ, trên máy chủ và trên app |
| R02 Dòng gộp ở Sửa ghi sai | **Hết với app mới**, còn với màn bản cũ chưa tải lại | App mới: người lưu sau bị từ chối. Màn cũ: ra 5 kg thay vì 4 kg |
| R04 Đăng nhập lại xóa phiên tab khác | **Còn** | Tab 2 vừa đăng nhập xong thì bị mất phiên |
| C1 Đè nguồn nợ đầu kỳ | **Còn** | Nguồn "sao kê" bị trả về "zalo", không báo gì |
| C2 Lời báo "lệnh bỏ trước đã có hiệu lực" | **Còn** | Máy khác bỏ với lý do khác mà app vẫn nói là lệnh của mình |
| C3 Khóa chết khi sửa hạn trả và bỏ khoản cùng lúc | **Còn** (trước chỉ nghi, nay tái hiện được) | `deadlock detected`; bỏ khoản xong, sửa hạn bị hủy, tiền đúng |
| C4 Trừ cọc báo sai lý do | **Còn** | "Số trừ lớn hơn số cọc còn giữ"; tiền đúng |
| A1 Chiết khấu của bán hàng | **Còn** | Bán hàng tự bán dưới giá sỉ được, bằng chiết khấu hoặc hạ đơn giá, có hiệu lực ngay |
| A2 Khóa tài khoản khi tab đang mở | **Một phần** | Bấm lại vào tab: đã về đăng nhập. Tab để yên 30 phút: vẫn xem được |
| A3 Lý do mở lại tháng | **Còn** | Kế toán đọc được qua hai hàm |
| A4 Luồng riêng cho marketing | **Một phần** | Máy chủ đã chặn Cài đặt và bảng giá. App marketing không mở được |
| A5 Ghi chú hoàn tiền | **Còn** | Bán hàng thấy lý do ngay trên hồ sơ khách |
| A6 Kiểm vai trong hàm nhạy cảm, thu hồi quyền thừa | **Một phần** | Hàm giá vốn, lãi, Lương, sao lưu, nhật ký đều đã chặn. Hàm nội bộ và quyền thừa chưa dọn |
| Sửa đơn phải có vết và lý do (chủ thêm 27/12/2026) | **Một phần** | Mọi lần sửa đơn đã đo đều có vết. Sửa đơn đã chốt (số lượng, đơn giá, chiết khấu, ngày giao) không bị hỏi lý do |
| Cổng 04/12: A không thấy khách B, khoản thu chờ xác nhận, bảng vai trò x quyền | **Đạt** | Mục 3 |
| Cổng 04/12: tắt tự đăng ký, mời qua email, agent độc lập thử | **Chưa thử** | Mục 4 |

---

## 1. Chủ đã quyết gì

### Chủ đã trả lời (27/12/2026): bán hàng được giảm giá tới đâu

Nguyên văn của chủ:

> Có mức trần

> Giá sỉ tối thiểu mà tôi đang bán đã là giá trần rồi em. Còn thấp hơn thì mình phải chỉnh cốt xuống em à, mục tiêu là đảm bảo lợi nhuận tối thiểu và tuỳ vào từng trường hợp khách để co biên lợi nhuận hợp lý

> Là giá tối thiểu rồi

(Câu cuối trả lời câu hỏi: giá sỉ mỗi món trong app đã là giá sỉ tối thiểu chưa, hay cần thêm ô riêng.)

**Đã chốt:** mức giảm sâu nhất là giá sỉ đang có trong Cài đặt, không thêm ô riêng, không dùng phần trăm.

**Chủ chốt thêm (27/12/2026), theo đề xuất:**

- **Khách đang có giá riêng thấp hơn giá sỉ:** bán hàng được ghi tiếp giá đó nếu giá do chính chủ đặt hoặc duyệt, và không được thấp hơn nữa. Giá do bán hàng tự hứa với khách thì không tính.
- **Lãi tối thiểu:** dùng ô "lãi tối thiểu mỗi kg" đang có trong Cài đặt, số do chủ đặt. Vẫn chỉ cảnh báo, không chặn chủ. Ô này chưa áp cho hàng bán theo cái.
- **Kế toán** không được giảm giá đơn đã giao xuống dưới giá sỉ. Dưới giá sỉ thì chỉ chủ duyệt.

**Cách làm chi tiết, chủ xác nhận đúng 27/12/2026:**

1. So **giá thực của từng món** với giá sỉ của món đó. Giá thực là giá sau khi chia chiết khấu cả đơn về từng dòng. Không bù món này cho món kia.
2. Bằng hoặc cao hơn giá sỉ: bán hàng ghi được ngay. Thấp hơn: bán hàng không tự ghi được, chuyển chủ quyết cho từng khách.
3. Lúc quyết, chủ thấy giá vốn, lãi của đơn, và chỉnh được giá vốn riêng cho khách đó (đã có trong app). Bán hàng chỉ thấy "chờ chủ duyệt giá", không thấy giá vốn, lãi hay lý do dính tới giá vốn.
4. Khách lẻ cũng dùng giá sỉ làm mức thấp nhất, không phải giá lẻ.
5. Món chưa có giá sỉ thì cũng chuyển chủ quyết.

### Chủ đã trả lời sáu câu còn lại (27/12/2026)

- **Câu 3, sửa khi còn yêu cầu chờ duyệt (R01), sửa có lý do.** Nguyên văn: "chờ duyệt vẫn sửa được và lưu vết lịch sử sửa của đơn đó, mọi việc sửa đều cần có vết và lý do sửa." **Không theo đề xuất khóa ô của AI.**
- **Câu 4 (R02):** ngày mở tài khoản, mọi máy phải tải lại app. Lên app mới trước, vài ngày sau máy chủ mới từ chối màn cũ.
- **Câu 5 (A5):** bán hàng thấy số tiền, ngày, trạng thái khoản hoàn của khách mình; không thấy lý do, ghi chú.
- **Câu 6 (A4):** marketing chỉ thấy hồ sơ của mình và danh sách khách tiềm năng. Không đọc tên nhân viên, sản phẩm, nhóm khách.
- **Câu 7:** làm màn "Nhân viên" chỉ chủ thấy: đổi vai trò, khóa, giao khách. Mời người mới vẫn làm trong Supabase. Màn này **chưa có thiết kế**.
- **Câu 8 (A2):** tab để yên thì 5 phút kiểm lại tài khoản một lần.

**Cách làm câu 3, chủ xác nhận đúng 27/12/2026:**

1. **Lần sửa mới thay yêu cầu đang chờ, không cộng thêm vào.** Ví dụ bán hàng xin sửa 1 thành 2 kg, đang chờ; kế toán sửa thành 2 kg: đơn là 2 kg, yêu cầu cũ chuyển thành "đã được thay", không duyệt được nữa. Cả hai vẫn nằm trong lịch sử, có người, giờ, lý do.
2. Với Giao thiếu, trả hàng, Giao nhầm, Đổi giá: màn hiện yêu cầu đang chờ và hỏi "thay yêu cầu này" hay "đây là lần khác". Vì thiếu hai lần thật cũng có.
3. **Lý do bắt buộc từ lúc đơn đã chốt trở đi**, cho mọi người, kể cả chủ. Đơn nháp thì chỉ lưu vết, không hỏi lý do. App có vài lý do bấm sẵn để đỡ phải gõ.

Riêng A3, A6 đã có quy tắc trong `docs/plan.md`, nhưng là đổi quyền nên vẫn cần chủ trả lời "duyệt" trước khi làm.

---

## 2. Còn phải sửa gì, xếp theo mức nguy hiểm

Mỗi mục trả lời năm câu. **(đo)** là đã chạy thật đợt này. **(cách sửa)** là điều bản sửa phải bảo đảm: **chưa làm, chưa chạy**, khi làm phải có bài thử riêng.

### Mức cao: sai tiền, mất tiền, hoặc người đã nghỉ vẫn xem được số

#### 2.1. R01, sửa ghi sai bị cộng hai lần

- **Vì sao:** ô nhập chỉ tính phần đã duyệt (hiện 1 kg), máy chủ tính cả phần chờ duyệt (2 kg) nên thấy khớp và nhận.
- **Cách sửa (theo câu trả lời của chủ, không khóa ô):**
  - Màn hiện rõ yêu cầu đang chờ: ai gửi, giờ, sửa gì, lý do.
  - Lưu lần sửa mới thì trong **cùng một giao dịch** máy chủ đánh dấu yêu cầu cũ là đã được thay, ghi nó được thay bởi lần nào, rồi mới ghi lần mới. Không xóa gì.
  - App gửi kèm mã các yêu cầu đang chờ mà người sửa đã thấy. Máy chủ thấy còn yêu cầu chờ mà lần gửi không nhắc tới thì từ chối, báo mở lại ô. Màn bản cũ rơi vào trường hợp này.
- **Đã thử:** trên máy chủ tạm, từ chối yêu cầu cũ và ghi lần mới trong một giao dịch: đơn 2 kg, 400.000 đ, còn đủ hai dòng lịch sử. Phần kiểm mã yêu cầu đã thấy thì chưa thử.
- **Đụng:** `order_adjustments` thêm cột (được thay bởi lần nào); `private.adjustments_base_check`; hàm lưu một lần sửa; app. **Đổi quyền nhỏ:** người sửa được đóng yêu cầu đang chờ của người khác trên đơn mình được sửa. Bán hàng thay yêu cầu thì lần mới vẫn chờ duyệt.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Sai: 3 kg thay vì 2 kg (đo). Sửa: máy chủ khóa đơn rồi mới xem yêu cầu nào còn chờ. Hai người cùng thay một yêu cầu thì người sau bị báo mở lại ô (cách sửa) |
| Màn cũ | Chủ duyệt trên màn chưa thấy lần sửa của kế toán: đã bị từ chối, đúng. Màn bản app cũ: sai, 3 kg (đo) |
| Bấm hai lần | Mỗi lần gửi có mã riêng; gửi lại cùng mã phải ra kết quả cũ, không tự thay chính mình (cách sửa) |
| Đổi thứ tự | Chủ duyệt trước, kế toán lưu sau trên tấm cũ: bị từ chối, đúng (đo) |
| Hỏng giữa chừng | Đóng yêu cầu cũ và ghi lần mới nằm trong một giao dịch: hỏng thì yêu cầu cũ vẫn còn chờ như trước (cách sửa) |

#### 2.2. A1, bán hàng giảm giá không giới hạn

- **Vì sao:** máy chủ chỉ chặn chiết khấu lớn hơn tiền hàng (`private.orders_before`), không so với giá sỉ.
- **Đã đo:** đơn 2 kg, giá 110.000 đ, giá sỉ 100.000 đ. Bán hàng chiết khấu còn 95.000 đ/kg, chiết khấu 90%, hạ đơn giá còn 99.000 đ hay 1.000 đ: đều có hiệu lực ngay. Giảm vừa đúng 100.000 đ cũng ghi được, và **phải giữ như vậy** sau khi sửa.
- **Cách sửa, theo câu trả lời của chủ:**
  - Máy chủ tính giá thực từng dòng (tiền dòng trừ phần chiết khấu chia về dòng đó) rồi so với giá sỉ × số lượng. Chia chiết khấu theo đúng cách app đang chia, lệch làm tròn không bị coi là dưới sàn.
  - Kiểm **mọi đường** làm giá thực thấp đi: đơn giá, chiết khấu, thêm bớt dòng, đổi số lượng, và lúc chốt; sau khi giao là Đổi giá, Giao nhầm, Sửa ghi sai.
  - Trước khi giao: đơn dưới giá sỉ do bán hàng ghi nằm ở "chờ chủ duyệt giá", chưa chốt, chưa giao được. Chủ duyệt đúng giá đang thấy; đơn đổi sau đó thì lần duyệt hết hiệu lực.
  - Sau khi giao: yêu cầu của bán hàng hôm nay đã "chờ duyệt" (đo với Đổi giá). Nhưng kế toán giảm 100.000 đ còn 90.000 đ thì có hiệu lực ngay (đo). Phải sửa: dưới giá sỉ thì chỉ chủ duyệt, kể cả yêu cầu do kế toán ghi.
  - Mức thấp nhất của một khách là giá sỉ, hoặc giá riêng thấp hơn mà chủ đã đặt hay duyệt cho khách đó. Máy chủ phải biết giá riêng đó do ai đặt.
  - Giá sỉ đổi về sau không làm đơn cũ thành sai; chỉ kiểm lại khi có người sửa đơn.
- **Đụng:** chỗ lưu lần duyệt giá (cột mới ở `orders` hoặc bảng riêng, chọn khi làm); trigger của `orders`, `order_lines`, `order_adjustments`; đọc `group_prices`; app. **Đổi quyền: bán hàng và kế toán làm được ít hơn.** Lời từ chối gửi cho bán hàng không được chứa giá vốn hay lãi.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Chưa đo. Một máy thêm chiết khấu, một máy bớt hàng, từng việc đều trên sàn mà gộp lại thì dưới: phải khóa đơn rồi tính trên số mới nhất (cách sửa) |
| Màn cũ | Giá sỉ đọc ở máy chủ lúc ghi, không tin số màn gửi lên. Chủ duyệt trên màn cũ mà đơn đã đổi thì bị từ chối (cách sửa) |
| Bấm hai lần | Chiết khấu, đơn giá là đặt thành một số nên không giảm thêm. Gửi xin duyệt hai lần chỉ ra một yêu cầu (cách sửa) |
| Đổi thứ tự | Giảm giá trước rồi bớt hàng, hay ngược lại, đều kiểm trên cả đơn sau lần ghi cuối. Sửa đơn sau khi chủ duyệt thì phải duyệt lại (cách sửa) |
| Hỏng giữa chừng | App lưu đơn nhiều bước: đơn dở dang dưới sàn thì chưa chốt được (cách sửa) |

#### 2.3. R02, màn bản app cũ vẫn lọt

- **Vì sao:** app mới gửi kèm lịch sử sửa của cả đơn; bản cũ không gửi, và máy chủ vẫn nhận để không làm hỏng bản đang chạy.
- **Cách sửa:** sau khi mọi máy đã tải lại, máy chủ bắt buộc phải có phần đó khi ghi điều chỉnh và khi duyệt. Màn cũ nhận lời báo "tải lại trang".
- **Đụng:** `private.adjustments_base_check`, đường duyệt thẳng trên `order_adjustments`. Không đổi quyền.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | App mới, bấm cùng lúc: máy sau chờ rồi bị từ chối, đúng (đo) |
| Màn cũ | Màn bản cũ: cả hai ghi được, 5 kg thay vì 4 kg (đo) |
| Bấm hai lần | Như 2.1 |
| Đổi thứ tự | App mới, ai lưu trước cũng được, người sau bị từ chối (đo) |
| Hỏng giữa chừng | Bật quá sớm thì màn cũ không ghi được, nhưng không sai số. Lùi lại bằng cách bỏ điều kiện (cách sửa) |

#### 2.4. A2, tài khoản đã khóa mà tab còn mở

- **Vì sao:** `recheckRole` (`app/js/app.js:411`) chỉ chạy khi người dùng quay lại tab, không chạy định kỳ, không chạy khi ghi hay tải bị từ chối.
- **Đã tốt:** tài khoản bị khóa đọc thẳng cả 45 bảng đều không ra dòng nào (đo). Số còn thấy là số đã tải từ trước.
- **Cách sửa:** kiểm mỗi 5 phút (chủ chọn) và kiểm ngay sau lỗi quyền hoặc hết phiên. **Phải làm cùng 2.7**, vì kiểm nhiều hơn thì lỗi R04 cũng dễ gặp hơn.
- **Đụng:** chỉ app.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Không ghi số liệu. Mỗi máy tự về màn đăng nhập (cách sửa) |
| Màn cũ | Tab để yên 30 phút vẫn hiện danh sách khách (đo) |
| Bấm hai lần | Đang kiểm thì không kiểm chồng, mã hiện có đã giữ điều này |
| Đổi thứ tự | Khóa rồi mở lại giữa hai lần kiểm: vẫn dùng tiếp, không sai (cách sửa) |
| Hỏng giữa chừng | Ghi bị từ chối vì mất quyền: hôm nay vẫn ở hồ sơ khách (đo). Mất mạng: không đăng xuất, lần sau kiểm lại |

### Mức vừa: lộ thông tin riêng, hoặc nhân viên không làm việc được

#### 2.5. A5, bán hàng thấy lý do hoàn tiền

- **Cách sửa:** cho bán hàng đọc khoản hoàn qua một hàm không có `reason`, `note`, `decision_note`; đóng đường đọc thẳng bảng. App bỏ dòng lý do với bán hàng. Chỉ giấu trên màn thì chưa đủ, vì gọi thẳng vẫn đọc được.
- **Đụng:** quyền đọc bảng `refunds`, một hàm mới, app. **Đổi quyền: bán hàng thấy ít hơn.** Phải kiểm lại công nợ, cọc còn lại và phiếu của bán hàng vẫn đúng.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Chỉ là đọc, không ảnh hưởng |
| Màn cũ | Màn bản cũ còn đọc thẳng bảng sẽ không thấy khoản hoàn, có thể hiện thiếu. Nên lên app trước, đóng bảng sau (cách sửa) |
| Bấm hai lần | Không áp dụng |
| Đổi thứ tự | Đóng bảng trước khi lên app là hỏng màn; phải đúng thứ tự trên |
| Hỏng giữa chừng | Hàm đọc lỗi thì app báo chưa tải đủ, không hiện công nợ thiếu khoản hoàn (cách sửa) |

#### 2.6. A3, kế toán thấy lý do mở lại tháng

- **Cách sửa:** `hh86_lan_chot_thang` và `hh86_nhat_ky` bỏ `reason` khi người gọi không phải chủ. Phải sửa **cả hai**; hàm che Lương trong nhật ký (`private.hide_salary`) hiện không bỏ cột này.
- **Đụng:** hai hàm đọc. Không đổi bảng. **Đổi quyền: kế toán thấy ít hơn.**

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Chỉ là đọc, không ảnh hưởng |
| Màn cũ | Che ở máy chủ nên màn cũ tải lại cũng không thấy. Số đã tải sẵn còn tới khi tải lại (cách sửa) |
| Bấm hai lần | Không áp dụng |
| Đổi thứ tự | Lên máy chủ trước hay app trước đều được, app phải chịu được lý do trống (cách sửa) |
| Hỏng giữa chừng | Sửa hai hàm trong cùng một lần áp, không để một đường còn hở (cách sửa) |

#### 2.7. R04, xóa nhầm phiên của tab khác

- **Cách sửa:** `forceRelogin` (`app/js/app.js:424`) nhớ mã phiên ngay từ đầu và chỉ xóa đúng phiên đó, như nút Đăng xuất đang làm. Đã thử trên bản sao app: 3/3 ca đạt.
- **Đụng:** chỉ app, hai dòng.

| Câu hỏi | Trả lời |
|---|---|
| Hai tab cùng lúc | Tab 2 mất phiên, dù đăng nhập tài khoản khác hay cùng tài khoản (đo) |
| Màn cũ | Tab chưa tải lại vẫn còn lỗi tới khi tải lại |
| Bấm hai lần | Chưa đo. Xóa đúng một mã phiên nên lần hai không xóa gì thêm (cách sửa) |
| Đổi thứ tự | Không có tab nào khác: phiên cũ bị xóa, về màn đăng nhập, đúng (đo) |
| Hỏng giữa chừng | Máy chủ trả lời đăng xuất chậm 10 giây: đúng là lúc xảy ra lỗi (đo); trên bản sao đã vá thì đạt |

#### 2.8. A4, marketing không mở được app

- **Vì sao:** app tải chung một bộ cho mọi vai. Marketing không đọc được Cài đặt nên app dừng với "Có lỗi chưa rõ nguyên nhân".
- **Cách sửa:** vai marketing chỉ tải hồ sơ mình và `marketing_prospects`, có một màn danh sách riêng. Đóng thêm ba bảng ở dòng dưới (chủ chọn câu 6).
- **Đụng:** app; quyền đọc `profiles`, `products`, `customer_groups`. **Đổi quyền: marketing thấy ít hơn.**
- Có thể làm sau nếu chưa định mở tài khoản marketing.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Marketing không ghi được gì (đo) |
| Màn cũ | App cũ không mở được cho marketing, không lộ số (đo với app hiện nay) |
| Bấm hai lần | Không áp dụng |
| Đổi thứ tự | Đổi vai khi đang mở: phải về đăng nhập rồi tải lại đúng bộ của vai mới (cách sửa) |
| Hỏng giữa chừng | Tải danh sách lỗi thì báo lỗi, không hỏi sang bảng khác (cách sửa) |

#### 2.9. A6, hàm nội bộ và quyền gọi thừa

- **Đã hết:** hàm giá vốn, lãi, Lương, sao lưu, nhật ký đều tự kiểm vai (bảng hàm ở mục 3).
- **Phát hiện mới:** vài hàm nội bộ không kiểm người gọi. Bán hàng A gọi thẳng thì đọc được tiền hàng, giá và tiền cọc còn lại của khách B, marketing cũng vậy. **Chỉ gọi được nếu Supabase mở schema `private` ra ngoài.** `docs/plan.md` yêu cầu chỉ mở `public`, nên đây là lớp chặn thứ hai. Đợt này không nối Supabase nên chưa kiểm được cài đặt thật.
- **Cách sửa, trình chủ duyệt danh sách:**
  - Đã thấy lộ, cần kiểm người gọi trong hàm: `order_net_approved`, `deposit_free`, `sku_replay`, `order_sku_qty`. Ba hàm đầu đang được trigger dùng bằng quyền người gọi, thu hồi thẳng sẽ hỏng việc ghi.
  - Không thấy chỗ nào dùng bằng quyền người gọi, có thể thu hồi: `assert_money_reader`, `bucket_state`, `bucket_take`, `discount_share`, `line_discount`, `order_net_goods`, `order_sku_qty`, `order_sku_qty_cap`, `price_qty`, `same_text`.
  - App hiện không gọi: `hh86_ncc_so`, `hh86_ncc_sua`. Hỏi lại trước khi thu hồi, vì có thể để dành cho màn sau. **Các hàm `hh86_kho_...` đều đang dùng** (app ghép tên lúc chạy, `app/js/kho.js:266`), đừng thu hồi vì tìm tên không thấy.
  - Danh sách này từ đọc mã, **chưa thử thu hồi**.
- **Đụng:** quyền chạy hàm, thân bốn hàm. **Đổi quyền.**

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Không ảnh hưởng |
| Màn cũ | Màn bản cũ có thể gọi hàm mà bản mới không gọi; phải dò cả bản đang chạy (cách sửa) |
| Bấm hai lần | Không áp dụng |
| Đổi thứ tự | Thêm kiểm trong hàm trước, thu hồi sau (cách sửa) |
| Hỏng giữa chừng | Thu hồi nhầm thì việc ghi bị từ chối cả lần, không sai số; cấp lại quyền là xong (cách sửa) |

#### 2.14. Sửa đơn phải có vết và lý do (chủ thêm 27/12/2026)

- **Đã có:** mọi bảng đơn, tiền, kho đều ghi nhật ký (ai, giờ, trước, sau). Điều chỉnh đơn đã giao bắt buộc có lý do.
- **Còn thiếu:** sửa số lượng, đơn giá, chiết khấu, ngày giao của đơn đã chốt mà không có lý do vẫn ghi được (đo).
- **Cách sửa:** máy chủ đòi lý do khi đơn đã chốt mà đổi các ô trên hoặc thêm bớt dòng; ghi lý do cùng lần sửa. Hồ sơ đơn có mục "Lịch sử sửa": ai, giờ, từ mấy thành mấy, lý do. Bán hàng xem được lịch sử của đơn mình phụ trách, nhưng không có giá vốn, lãi.
- **Đụng:** chỗ lưu lý do (cột mới hoặc bảng riêng, chọn khi làm); trigger `orders`, `order_lines`; hàm đọc lịch sử một đơn; app. **Đổi quyền: bán hàng thấy thêm lịch sử sửa đơn của mình.**

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Mỗi lần ghi được là một dòng lịch sử riêng; lần bị từ chối thì không có dòng (cách sửa) |
| Màn cũ | Màn bản cũ không gửi lý do nên sẽ bị từ chối. Bật cùng đợt với 2.3, sau khi mọi máy đã tải lại (cách sửa) |
| Bấm hai lần | Lần hai không đổi gì thì không thêm dòng lịch sử (cách sửa) |
| Đổi thứ tự | Lịch sử xếp theo giờ máy chủ, không theo giờ máy người dùng (cách sửa) |
| Hỏng giữa chừng | Lý do và lần sửa ghi trong cùng một giao dịch, không có lần sửa thiếu lý do (cách sửa) |

### Mức thấp: tiền không sai, lời báo sai hoặc phải làm lại

#### 2.10. C1, đè nguồn của nợ đầu kỳ

- **Cách sửa:** làm chung với 2.11: một hàm máy chủ cho mọi lần sửa nợ đầu kỳ, nhận giá trị lúc mở ô, khác thì từ chối và app hiện giá trị mới.
- **Đụng:** hàm mới trên `receivables`; app (`odEditSave`, `app/js/app.js:6943`). Đường sửa thẳng bảng chỉ đóng sau khi app mới đã lên.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Người sau đè nguồn của người trước, không ai được báo (đo) |
| Màn cũ | Chính là ca này: tab B mở từ trước (đo) |
| Bấm hai lần | Lần hai gửi giá trị cũ thì bị coi là đã đổi; phải nhận ra "đã đúng giá trị này" và báo xong (cách sửa) |
| Đổi thứ tự | Ai lưu trước cũng được, người sau thấy giá trị mới rồi quyết (cách sửa) |
| Hỏng giữa chừng | Nguồn và ghi chú ghi trong một lệnh, không có nửa cặp (cách sửa) |

#### 2.11. C3, khóa chết khi sửa hạn trả và bỏ khoản

- **Vì sao:** bỏ khoản khóa khách trước rồi mới tới khoản; sửa hạn khóa khoản trước rồi mới tới khách.
- **Cách sửa:** sửa hạn đi qua hàm ở 2.10, khóa khách trước. Trigger không chữa được, vì lúc trigger chạy thì dòng đã bị khóa.
- **Đụng:** như 2.10.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Một bên bị hủy với `deadlock detected`, tiền không sai (đo) |
| Màn cũ | Màn cũ còn sửa thẳng bảng thì vẫn gặp, tới khi đóng đường đó |
| Bấm hai lần | Bấm lại sau khi bị hủy: khoản đã bỏ thì báo đã bỏ, không sửa nữa (cách sửa) |
| Đổi thứ tự | Sửa hạn trước rồi bỏ: cả hai xong. Bỏ trước: lần sửa bị từ chối rõ lý do (cách sửa) |
| Hỏng giữa chừng | Bên bị hủy không ghi gì, không có nửa chừng |

#### 2.12. C4, trừ cọc báo sai lý do

- **Cách sửa:** app gửi số cọc còn lại lúc mở ô, máy chủ thấy khác thì báo "số đã đổi, mở lại ô", như đã làm với hoàn cọc.
- **Đụng:** thêm cột `coc_con_luc_mo` ở `deposit_uses`; `private.deposit_uses_guard`; app.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Bị từ chối, không trừ quá số cọc; chỉ sai lời báo (đo) |
| Màn cũ | Không gửi số lúc mở thì vẫn bị chặn như hôm nay (cách sửa) |
| Bấm hai lần | Dùng mã lần gửi đang có, không trừ hai lần; đợt này không đo riêng |
| Đổi thứ tự | Trừ cọc trước rồi hoàn: lần hoàn bị so số, luật đã có |
| Hỏng giữa chừng | Từ chối là không ghi gì (đo) |

#### 2.13. C2, lời báo nhận nhầm lệnh của mình

- **Cách sửa:** app đọc lý do đang lưu trên máy chủ. Trùng lý do của mình thì báo như cũ; khác thì báo "Khoản này đã được bỏ ở nơi khác với lý do: …".
- **Đụng:** chỉ app (`app/js/app.js:6661`) và lời báo.

| Câu hỏi | Trả lời |
|---|---|
| Hai máy cùng ghi | Khoản chỉ bị bỏ một lần, lời báo sai (đo) |
| Màn cũ | Lời báo sai tới khi tải lại |
| Bấm hai lần | Cùng lý do: vẫn báo đã có hiệu lực, không bỏ lần hai (cách sửa) |
| Đổi thứ tự | Ai bỏ trước thì lý do của người đó được giữ (cách sửa) |
| Hỏng giữa chừng | Đúng là ca này: mạng hỏng, chưa rõ lệnh của mình đã ghi chưa (đo) |

### Nên làm theo thứ tự nào

1. **Chỉ app, không đổi quyền:** R04, A2, C2.
2. **Máy chủ:** R01 cùng 2.14 (đều cần lịch sử sửa đơn), rồi C1 + C3, rồi C4.
3. **Đổi quyền, sau khi chủ trả lời "duyệt":** A1, A5, A3, A6, A4 và màn Nhân viên.
4. **Lên app mới, mọi máy tải lại, vài ngày sau** mới bật R02, bắt buộc lý do, và đóng các đường ghi cũ.
5. Chạy lại toàn bộ bài thử, rồi cho agent độc lập thử trên bản chạy thử.

---

## 3. Bảng vai trò x quyền

Từng phép thử đăng nhập bằng đúng vai rồi gọi thẳng máy chủ, không qua màn app. "Đạt (được)" là được phép và làm được; "đạt (chặn)" là không được phép và bị chặn. Có hai chữ trong ngoặc là quyền đó có nhiều phép thử ra hai kiểu. Tổng: 417 phép thử đạt, 25 không đạt (A1: 9, A3: 2, A4: 3, A5: 2, A6: 9).

| Quyền | Chủ | Kế toán | Bán hàng A | Bán hàng B | Marketing |
|---|---|---|---|---|---|
| Xem khách mình phụ trách | đạt (được) | đạt (được) | đạt (được) | đạt (được) | đạt (chặn) |
| Xem khách người khác phụ trách | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Marketing: chỉ khách tiềm năng, không công nợ | đạt (được, chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (được, chặn) |
| Sửa thông tin xuất hóa đơn | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xem đơn khách mình phụ trách | đạt (được) | đạt (được) | đạt (được) | đạt (được) | đạt (chặn) |
| Xem đơn khách người khác | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Ghi đơn cho khách mình phụ trách | đạt (được) | đạt (chặn) | đạt (được) | đạt (được) | đạt (chặn) |
| Ghi đơn cho khách người khác | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Hủy đơn đã chốt | đạt (được, chờ duyệt) | đạt (chặn) | đạt (chặn, chờ duyệt) | đạt (chặn, chờ duyệt) | đạt (chặn) |
| Ghi điều chỉnh đơn (khách mình) | đạt (được) | đạt (được) | đạt (chờ duyệt) | đạt (chờ duyệt) | đạt (chặn) |
| Ghi điều chỉnh đơn (khách người khác) | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Duyệt điều chỉnh | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xem công nợ khách mình phụ trách | đạt (được) | đạt (được) | đạt (được) | đạt (được) | đạt (chặn) |
| Xem công nợ khách người khác | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xem tổng nợ toàn công ty | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Sửa hạn trả, ngày khách hẹn trả | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Ghi tiền thu (khách mình) | đạt (được) | đạt (được) | đạt (chờ duyệt) | đạt (chờ duyệt) | đạt (chặn) |
| Ghi tiền thu (khách người khác) | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xác nhận tiền thu | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Hoàn tiền cho khách | đạt (được) | đạt (chờ duyệt) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xem giá vốn, lợi nhuận | đạt (được, chặn) | đạt (được, chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xem Lương | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Sửa sản phẩm, bảng giá, tỉ lệ thu thêm mặc định | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Sửa tỉ lệ thu thêm trên một đơn | đạt (được) | đạt (được) | đạt (chờ duyệt, chặn) | đạt (chờ duyệt, chặn) | đạt (chặn) |
| Xem mốc doanh thu năm | đạt (được) | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Thêm người, đổi quyền | đạt (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xem và tải sao lưu, nhật ký gốc | đạt (được, chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| Xóa dữ liệu (không ai được) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| A1. Bán hàng giảm giá tới đúng giá sỉ | đạt (được) | đạt (chặn) | đạt (được) | đạt (được) | đạt (chặn) |
| A1. Bán hàng giảm giá xuống dưới giá sỉ phải bị chặn hoặc chờ chủ | đạt (được) | đạt (chặn) | **KHÔNG ĐẠT** (được) | **KHÔNG ĐẠT** (được) | đạt (chặn) |
| Ghi giá đã hứa dưới giá sỉ cho khách mình | đạt (được) | đạt (chặn) | đạt (được) | đạt (được) | đạt (chặn) |
| Giảm giá đơn đã giao xuống dưới giá sỉ | đạt (được) | **KHÔNG ĐẠT** (được) | đạt (chờ duyệt) | đạt (chờ duyệt) | đạt (chặn) |
| A3. Lý do mở lại tháng chỉ chủ thấy | đạt (được) | **KHÔNG ĐẠT** (được) | đạt (chặn) | đạt (chặn) | đạt (chặn) |
| A4. Marketing không đọc được bảng Cài đặt, bảng giá | đạt (được) | đạt (được) | đạt (được) | đạt (được) | đạt (chặn) |
| A4. Marketing không đọc tên nhân viên, sản phẩm, nhóm khách | đạt (được) | đạt (được) | đạt (được) | đạt (được) | **KHÔNG ĐẠT** (được) |
| A5. Bán hàng không thấy lý do, ghi chú hoàn tiền | đạt (được) | đạt (được) | **KHÔNG ĐẠT** (được) | **KHÔNG ĐẠT** (được) | đạt (chặn) |
| A6. Hàm nội bộ không trả số của khách người khác | đạt (được) | đạt (được) | **KHÔNG ĐẠT** (được) | **KHÔNG ĐẠT** (được) | **KHÔNG ĐẠT** (được) |

**Trên app thật**, năm vai cùng mở: chủ và kế toán thấy đủ khách; bán hàng A, B chỉ thấy khách mình; bán hàng không có nút hay chữ nào về lãi, giá vốn, Lương, Chờ duyệt; kế toán không thấy số Lương; khoản thu bán hàng ghi hiện "chờ xác nhận" ở chủ và kế toán. Không đạt: bán hàng thấy lý do hoàn tiền (A5), marketing không mở được app (A4).

Tài khoản **đã khóa** và tài khoản **chưa có hồ sơ**: đọc thẳng cả 45 bảng, không ra dòng nào.

### Hàm x vai trò

- **chặn:** hàm từ chối. **rỗng:** chạy nhưng không trả gì.
- **không chặn ở cửa hàm:** vai này qua được bước kiểm vai, dừng ở bước sau vì bài thử gửi dữ liệu trống. Với chủ, kế toán là đúng ý.
- `hh86_ghi_duyet_dieu_chinh` và `hh86_nghi_trung` chạy bằng quyền của chính người gọi, nên quyền từng bảng vẫn chặn. Bán hàng, marketing duyệt điều chỉnh đã thử riêng ở bảng trên: bị chặn.
- `hh86_hang_hoan_tu` chỉ trả một mốc thời gian, không có số của ai.
- `hh86_phieu` gọi với mã trống nên cả chủ cũng bị từ chối; phiếu với mã đơn thật đã thử ở bảng trên.

| Hàm | Chủ | Kế toán | Bán hàng A | Bán hàng B | Marketing | Đã khóa | Chưa có hồ sơ |
|---|---|---|---|---|---|---|---|
| `hh86_bo_no_dau_ky` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_cai_dat_rieng` | đọc được | đọc được | rỗng | rỗng | rỗng | rỗng | rỗng |
| `hh86_cham_khach` | đọc được | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_cham_khach_cong_tac` | đọc được | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ghi_duyet_dieu_chinh` | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm |
| `hh86_ghi_huy_giao` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ghi_no_dau_ky` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ghi_tra_hang` | không chặn ở cửa hàm | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn |
| `hh86_gia_von_hang_hoan` | rỗng | rỗng | chặn | chặn | chặn | chặn | chặn |
| `hh86_hang_hoan_tu` | đọc được | đọc được | đọc được | đọc được | đọc được | đọc được | đọc được |
| `hh86_kho_bat` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_bo` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_can_xem` | rỗng | rỗng | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_chuyen_loai` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_chuyen_mua` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_con_ban` | rỗng | rỗng | rỗng | rỗng | chặn | chặn | chặn |
| `hh86_kho_don` | rỗng | rỗng | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_dong_xuong` | rỗng | rỗng | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_giao_thang` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_kiem_dem` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_mo` | không chặn ở cửa hàm | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_nhap_lo` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_sua_gia_lo` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_ton` | rỗng | rỗng | rỗng | rỗng | chặn | chặn | chặn |
| `hh86_kho_tra_loi` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_tra_vay` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_tra_xuong` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_vay` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_xem` | đọc được | đọc được | chặn | chặn | chặn | chặn | chặn |
| `hh86_kho_xuat_khac` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_lan_chot_thang` | đọc được | đọc được | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_bo` | đọc được | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_dau_ky` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_ghi` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_gia` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_mo` | không chặn ở cửa hàm | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_so` | rỗng | rỗng | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_sua` | không chặn ở cửa hàm | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_them` | đọc được | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_ncc_xem` | đọc được | đọc được | chặn | chặn | chặn | chặn | chặn |
| `hh86_nghi_trung` | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm | không chặn ở cửa hàm |
| `hh86_nhap_duyet` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_nhat_ky` | rỗng | rỗng | chặn | chặn | chặn | chặn | chặn |
| `hh86_phan_hoi_duyet` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_phieu` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_sao_luu_ghi_nhat_ky` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_sao_luu_xuat` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_so_lieu_thang` | đọc được | đọc được | chặn | chặn | chặn | chặn | chặn |
| `hh86_so_tong` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_thang_da_chot` | đọc được | đọc được | đọc được | đọc được | đọc được | rỗng | rỗng |
| `hh86_tien_tuan` | đọc được | đọc được | chặn | chặn | chặn | chặn | chặn |
| `hh86_tro_ly_doc` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_tro_ly_gui_nhap` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `hh86_tu_kiem` | chặn | chặn | chặn | chặn | chặn | chặn | chặn |
| `marketing_prospects` | đọc được | rỗng | rỗng | rỗng | đọc được | rỗng | rỗng |

---

## 4. Chưa thử, phải làm trước khi mở tài khoản

- **Cài đặt trên Supabase:** đã tắt tự đăng ký, mời qua email chạy được, Data API chỉ mở `public`. Đợt này không nối Supabase.
- **Agent độc lập** thử vượt quyền trên bản chạy thử (cổng 04/12/2026).
- **Cửa mạng thật của Supabase (PostgREST)** và PostgreSQL 17. Đợt này dùng cửa giả `scripts/rest_that.cjs` trước PostgreSQL 16 thật.
- **Hai dòng ở bảng quyền trong `docs/plan.md`** không tìm thấy trong app hôm nay nên không thử được: "Dùng AI" theo vai, xuất sổ S1a.
- **Máy thật, điện thoại thật** của nhân viên.

## 5. Chạy lại bài thử

```
bash scripts/thu_truoc_nhan_vien.sh                                  # tất cả, khoảng 30 giây
BAI=quyen bash scripts/thu_truoc_nhan_vien.sh                        # bảng vai trò x quyền
BAI=tai_hien MUC=R01 bash scripts/thu_truoc_nhan_vien.sh             # một mục ở máy chủ
BAI=trinh_duyet MUC=R04 bash scripts/thu_truoc_nhan_vien.sh          # một mục trên app thật
```

**Bài thử cố ý trượt trên mã hôm nay** (thoát 1), mỗi dòng "KHÔNG ĐẠT" là một việc còn phải sửa. Vì vậy chưa đưa vào bộ chạy chung. Sửa xong mục nào thì mục đó phải đạt. Bài A1 lấy giá sỉ làm mức thấp nhất: đúng giá sỉ phải ghi được, dưới giá sỉ thì bán hàng phải bị chặn hoặc chờ duyệt. Khi làm bản sửa phải thêm ca nhiều dòng (dồn chiết khấu qua dòng khác), khách có giá riêng do chủ đặt và do bán hàng tự hứa, kế toán duyệt yêu cầu dưới giá sỉ, Giao nhầm và Sửa ghi sai.
