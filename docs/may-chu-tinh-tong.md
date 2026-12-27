# Máy chủ tính tổng, app chỉ hiển thị

Ghi 27/12/2026. Chủ bảo làm ngày 26/12/2026 ("Tính tổng sang máy chủ là sao em nhỉ, cần thiết thì làm luôn sao phải đợi lâu thế").
**Mới xong phần đầu, chỉ trên nhánh, số giả. App vẫn hiện số cũ. Chưa chạy lên bản thử hay bản chính.**

## 1. Vì sao

Hiện nay app tải hết đơn, khoản thu, điều chỉnh về máy rồi tự cộng. Hai điều dở:

- **Một công thức viết hai lần** (máy chủ và app), nên thỉnh thoảng lệch nhau, mỗi lần lệch lại phải dò xem bên nào sai.
- **Dữ liệu càng nhiều thì tải càng nặng.** Khi một bảng gần giới hạn tải về, app buộc phải chuyển sang cách này (`quy-tac-so-lieu.md` A9).

Chuyển xong thì máy chủ cộng sẵn một số chuẩn, app chỉ hiện số đó.

## 2. Các con số app đang tự tính

Xếp theo thứ tự nên chuyển: ảnh hưởng tiền trước. "Đã có" là hàm máy chủ có từ trước, "mới" là hàm của bước này.

| # | Con số | Hiện ở màn | App tính bằng | Hàm máy chủ | Đã từng lệch chưa | Nếu sai |
|---|---|---|---|---|---|---|
| 1 | Tổng nợ, nợ từng khách, quá hạn, đến hạn, cần thu hôm nay, dự kiến 7 ngày | Hôm nay, Khách, hồ sơ, Đối chiếu | `debtSchedule`, `todayCollect`, phần nợ trong `buildModel` | **Mới: `hh86_tong_no`** | Số nợ từng khoản do máy chủ tính sẵn, app chỉ cộng: chưa thấy lệch | Nặng: đòi sai tiền khách |
| 2 | Tiền hàng, số đơn, số kg, cước theo ngày, tuần, tháng; xếp hạng khách, sản phẩm | Báo cáo | `report`, `orderList` | **Mới: `hh86_bao_cao`** | **Có, mới thấy ở bước này: hộp bị cộng vào kg** (mục 4) | Nặng ở tiền hàng, nhẹ ở kg |
| 3 | Lãi các đơn giao trong kỳ, số đơn lỗ, lãi từng ngày | Báo cáo (chủ) | `periodOrderProfit`, `orderProfit` | **Mới: `hh86_bao_cao`** | Lệch 1 đồng do làm tròn, đã biết (mục 4) | Nặng: quyết định sai giá |
| 4 | Lãi theo tháng, chi phí chung, lãi/lỗ thực | Báo cáo, Chi phí tháng | `monthlyProfit`, `monthGeneral` | Đã có: `hh86_so_lieu_thang`. Màn Chi phí tháng đã dùng, màn Báo cáo thì chưa | Có: thiếu cước của lần "Đưa về chưa giao" (sửa 14/12); nút Ngày, Tuần trừ chi phí cả tháng (sửa 22/12) | Nặng |
| 5 | Tiền hàng, từng mức giá, chiết khấu còn lại của đơn sau điều chỉnh | Hồ sơ khách, danh sách đơn, Chờ duyệt, Sửa ghi sai | `effectiveLines`, `skuReplay` | Đã có cho từng đơn: `hh86_phieu` (phiếu và QR đã dùng). Chưa có hàm trả nhiều đơn một lần | Có, nhiều nhất: các lỗi mức giá, làm tròn, thứ tự trùng giờ (15 đến 19/12) | Nặng |
| 6 | Lãi của từng đơn, lãi mỗi kg | Giá vốn & lãi, danh sách đơn, Chờ duyệt | `orderProfit`, `profitOf` | Chưa có hàm riêng. Cách tính đã nằm trong `hh86_bao_cao`, tách ra được | Như số 3 | Nặng |
| 7 | Báo cáo hủy và hoàn: cước, chi phí đơn hủy, hàng hỏng | Báo cáo | `cancelReturnReport` | Chưa có. Ba số tổng theo tháng đã nằm trong `hh86_so_lieu_thang` | Chưa thấy | Vừa |
| 8 | Giá vốn đã điều chỉnh | Báo cáo | `costAdjustments` | Chưa có | Chưa thấy | Vừa |
| 9 | Tiền cọc đang giữ của khách, tổng nợ các xưởng | Hồ sơ khách, NCC | `depositFree`, phép cộng trong `app.js` | Từng dòng do máy chủ tính (`deposits_held`, `hh86_ncc_xem`), app chỉ cộng | Chưa thấy | Vừa |
| 10 | Kg trung bình mỗi tháng, chu kỳ mua, thường trả sau mấy ngày, việc cần gọi | Khách, hồ sơ, Hôm nay | `kgPerMonth`, `cycleOf`, `payAfter`, `todayTasks` | Chưa có | Kg trung bình cũng bị lỗi hộp cộng vào kg | Nhẹ: chỉ để nhắc việc |

Tiền theo tuần (Đối chiếu), số kho, phiếu và QR đã do máy chủ tính từ trước.

**Thứ tự đề xuất:** 1, 2, 3 và 4 (đợt này) → 5 và 6 → 7, 8, 9 → 10.

## 3. Những chỗ nên giữ ở app

- **Số xem trước khi đang gõ:** tổng đơn mới, thu thêm, thành tiền từng dòng, tiền giảm khi trả hàng hay sửa ghi sai, lãi khi đang chỉnh giá vốn. Gõ tới đâu phải hiện tới đó, hỏi máy chủ từng chữ thì chậm và mất mạng là đứng. Lúc lưu, máy chủ vẫn tính lại và số của máy chủ mới là số được ghi.
- **Chênh lệch ở ô Đối chiếu khi đang gõ số thực nhận:** một phép trừ, tổng thì đã lấy từ máy chủ.
- **Lọc, tìm, sắp xếp danh sách đang hiện:** không phải tiền.

## 4. Kết quả so máy chủ với app

**402 chuỗi việc ngẫu nhiên** (300 không kho, 102 có kho), 884.170 phép so, đủ năm vai (chủ, kế toán, hai bán hàng, marketing), sáu kỳ mỗi lượt (ngày, tuần, tháng này, tháng trước, quý, khoảng bất kỳ).

- **Công nợ, quá hạn, đến hạn, cần thu, tiền hàng, cước: khớp hết, không lệch đồng nào.**
- Báo cáo trọn tháng khớp phần các đơn đã giao trong số liệu tháng có sẵn của máy chủ, từng đồng.
- Số tính tay và quyền từng vai: 28/28.
- Cài thử 8 lỗi giả vào hàm (tính nhầm hạn, lấy ngày hẹn cũ, bỏ lọc quyền, tính cả khoản chờ duyệt…): bài thử bắt đủ 8.

Hai chỗ lệch:

1. **App cộng hộp vào kg.** Khách đặt hàng cân, giao nhầm rồi ghi sang hàng bán theo hộp (hoặc Sửa ghi sai như vậy) thì app tính 3 hộp là 3 kg: sai ở Báo cáo, danh sách đơn, hồ sơ khách và kg trung bình mỗi tháng.
   **Công nợ, tiền hàng, tổng lãi và phiếu không sai**; riêng dòng "lãi mỗi kg" của đơn đó cũng chia nhầm theo số hộp (đọc mã thấy, `orderProfit`). Máy chủ đúng, vì đơn vị là của sản phẩm. `quy-tac-so-lieu.md` chưa có dòng nào nói về cộng kg. Chỗ sai ở app: `effKg` gọi `effectiveLines` không kèm đơn vị, nên sản phẩm lạ mặc định là kg.
2. **Lệch làm tròn giá vốn 1 đồng, đã ghi ở A3, chủ đã bảo chỉ ghi, không sửa.** Điều mới biết: khách trả lại hết hàng thì app ghi lãi 0 đồng, máy chủ có thể ghi −1 đồng, nên **số đơn lỗ ở máy chủ có thể nhiều hơn**.
   Nguyên nhân: phần trả hàng rơi đúng nửa đồng thì app làm tròn đều hai chiều, máy chủ luôn làm tròn lên. Thử trên máy tạm cho máy chủ làm tròn như app: hết lệch hoàn toàn (25 chuỗi).

Hàm mới giữ đúng cách làm tròn của máy chủ hiện nay (`private.month_figures`) để lãi các đơn khớp lãi tháng từng đồng.

## 5. Hai hàm mới

Migration `20261228500000_may_chu_tinh_tong.sql`. Chỉ đọc, không thêm bảng hay cột, không đổi hàm cũ.

- `hh86_tong_no()`: các số ở dòng 1 của bảng trên, kèm từng khách đang nợ.
- `hh86_bao_cao(từ ngày, đến ngày)`: các số ở dòng 2 và 3. Một hàm dùng cho cả ngày, tuần, tháng, quý, năm, khoảng tự chọn.

**Ai xem được gì:** như app hiện nay. Chủ và kế toán thấy mọi khách, bán hàng chỉ khách mình, marketing không thấy số nào. Lãi các đơn chỉ chủ thấy.
**Migration có cấp quyền gọi hai hàm này cho người đã đăng nhập**, nên chạy lên bản thử hay bản chính đều phải chủ duyệt riêng.

**Tốc độ** (12.000 đơn giả, 36.000 dòng hàng): tổng nợ 0,2 giây; báo cáo một tháng 0,05 giây; cả năm 0,3 giây.

## 6. Câu hỏi cho chủ

1. **Lỗi hộp cộng vào kg** (27/12/2026: để lại, làm cùng lúc với món hộp quà biếu)**:** sửa ngay ở app, hay để tới lúc app chuyển sang số máy chủ? Đề xuất sửa ngay, vì hồ sơ khách và kg trung bình chưa chuyển ở đợt này.
2. **Làm tròn giá vốn:** có đổi máy chủ sang làm tròn đều hai chiều như app không? Đề xuất đổi, làm trước khi app chuyển sang số máy chủ. Đây là đổi công thức; tháng đã chốt giữ số cũ nhưng có thể hiện dòng vàng "đã thay đổi" vài đồng.
3. ~~Khách trả lại hết hàng có tính vào "số đơn" không?~~ **Đã trả lời 27/12/2026: chủ chọn "Bỏ ra".** `hh86_bao_cao` không tính đơn đó vào `so_don` (cả kỳ, từng ngày, từng khách), đếm riêng ở `so_don_tra_het`. Tiền, kg, cước, lãi vẫn tính. Trả một phần vẫn đếm. App sửa cùng quy tắc ở nhánh `claude/sua-loi-anti-2712`.
   Số đơn ở Chốt tháng (`private.month_figures`) **chưa đổi**, vẫn đếm cả đơn trả hết: `orders_count` = `so_don` + `so_don_tra_het`.

## 7. Bước sau (chưa làm)

1. Chủ trả lời câu 2; hộp cộng vào kg làm cùng món hộp quà biếu.
2. Chủ duyệt chạy migration lên bản thử.
3. App hiện số máy chủ ở Hôm nay và Báo cáo. Vài ngày đầu app vẫn tự tính ngầm để so, lệch thì báo; không lấy được số máy chủ thì ghi rõ là chưa có số, không âm thầm hiện số cũ.
4. Chuyển tiếp nhóm 5 và 6.
