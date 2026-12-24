# Mẫu phiếu để dán vào app

Dùng khi anh báo đơn qua Claude: Claude soạn phiếu theo mẫu này, anh chép, mở màn **Nhập đơn**, bấm **Dán phiếu**, dán, bấm **Điền vào đơn**. App chỉ điền các ô. Anh xem lại rồi tự bấm **Lưu đơn**.

Mọi tên, mã, số điện thoại, số tiền trong file này là giả.

## Mẫu

Mỗi mục một dòng, dạng `Tên mục: nội dung`. Mục nào không có thì bỏ cả dòng. Một phiếu là một đơn, dán từng phiếu một. Có dòng tiêu đề `PHIẾU ĐƠN HH86` thì tiêu đề nằm trên cùng, các mục ở dưới. Có mục nằm trên tiêu đề, có hai tiêu đề, hoặc dòng khách nằm giữa hai dòng hàng thì app coi là hai phiếu dán liền: dừng lại, không điền gì.

| Mục | Cách ghi | Không ghi thì |
| --- | --- | --- |
| `Khách` | Mã (`KH-0001`) hoặc đúng tên trong app | Tự bấm chọn khách |
| `SĐT` | Số điện thoại của khách, để chắc đúng người | Khớp theo mã hoặc tên |
| `Hàng` | `tên hoặc mã sản phẩm \| số lượng kèm đơn vị \| giá … \| vốn …`. Nhiều mặt hàng thì nhiều dòng `Hàng`, mỗi sản phẩm một dòng | Phải có ít nhất một dòng |
| `giá`, `vốn` trong dòng Hàng | `giá 380.000`, `giá 380k`, `vốn 300.000` | Theo giá, giá vốn app tự điền |
| `Giao` | `ngay` (đã giao hôm nay) hoặc đủ ngày/tháng/năm `05/01/2027` | Đã giao hôm nay |
| `Nơi giao` | Chữ tự do | Theo hồ sơ khách |
| `Cước` | `khách chịu` hoặc `HH86 chịu 50.000` | Chưa rõ |
| `Chiết khấu` | Số tiền, `20.000` | Không có |
| `Thu thêm` | Phần trăm, `4,5%`; không thu thì `0%` | Theo khách hoặc Cài đặt |
| `Ghi chú` | Chữ tự do | |
| `Hạn trả` | Đủ ngày/tháng/năm, chỉ để so | Không so |
| `Tổng tiền` | Tổng phải thu, chỉ để so | Không so |

**Khách:** mã, tên và số điện thoại ghi trong phiếu phải cùng chỉ một khách. Mâu thuẫn, hoặc khớp hơn một khách, thì app không tự chọn, báo rõ để anh bấm chọn.

**Cách ghi số:** `380.000`, `380000`, `380k`, `1,5tr` cho tiền; `10 kg`, `1,5 kg`, `1.5 kg`, `5 miếng` cho số lượng. App hỏi lại, không tự đoán, khi gặp `380`, `380,000`, `1.250k`, `1.500 kg`, hoặc số lượng không có đơn vị.

**Giá vốn ghi trong phiếu** là giá vốn của đơn này: sau đó giá vốn sản phẩm trong Cài đặt đổi thì đơn đang nhập vẫn giữ số của phiếu.

## App hiện chưa có ô cho các mục này

- **Ghi chú của đơn:** app hiện ghi chú ra cho anh đọc, **không lưu**.
- **Hạn trả:** app tự tính theo ngày giao và số ngày nợ của khách. Hạn trả trong phiếu khác thì app báo cả hai ngày, không đổi hạn.
- **Số cước khi khách chịu:** app chỉ có ô số cước khi HH86 chịu.
- **Tiền thu, trả ngay:** không nhận từ phiếu, anh tự ghi.
- **Chi phí của đơn (đá, xốp, túi…):** không nhận từ phiếu, anh tự ghi ở ô chi phí.

## Ví dụ 1: đơn ngắn, giao ngay

```
PHIẾU ĐƠN HH86
Khách: KH-0001
Hàng: Chả mực mẫu loại 1 | 10 kg
Giao: ngay
```

Giá, giá vốn, nơi giao, thu thêm lấy theo app.

## Ví dụ 2: đủ mục, hai mặt hàng, giao sau

```
PHIẾU ĐƠN HH86
Khách: KH-0002
SĐT: 0900000011
Hàng: Chả mực mẫu loại 1 | 10 kg | giá 390.000 | vốn 301.000
Hàng: Chả cá mẫu | 1,5 kg | giá 180k
Giao: 05/01/2027
Nơi giao: Kho mẫu số 9
Cước: HH86 chịu 50.000
Chiết khấu: 20.000
Thu thêm: 2,5%
Ghi chú: Gọi trước khi giao
Hạn trả: 19/01/2027
Tổng tiền: 4.253.750
```

App báo hạn trả và tổng tiền khớp với phiếu, và nhắc rằng ghi chú không được lưu.

## Ví dụ 3: có chỗ ghi sai, app hỏi lại

```
PHIẾU ĐƠN HH86
Khách: KH-0003
Hàng: Chả mực mẫu loại 2 | 2 kg | giá 320k
Hàng: Tôm nõn mẫu | 1.500 kg | giá 420.000
Hàng: Mực ống mẫu | 3 kg | giá 260
Giao: ngay
Cước: HH86 chịu 30k
nhớ giao sớm giúp anh
```

App chỉ điền dòng chả mực và cước. Ba dòng còn lại hiện nguyên văn kèm lý do: `1.500 kg` không rõ là một cân rưỡi hay một nghìn rưỡi cân, `260` không rõ là đồng hay nghìn đồng, câu cuối app không hiểu.
