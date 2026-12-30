# Đo tải lớn: app chịu được bao nhiêu đơn

Ghi 30/12/2026. Chủ yêu cầu app "chạy mượt, không sai tiền… dùng được khối lượng lớn". **Bước này chỉ đo, chưa sửa app, chưa đụng bản thử hay bản chính.** Đo trên mã `4644ed7`.

## 1. Kết luận

1. **Tiền không sai.** Tổng nợ, tiền hàng và lãi trên màn khớp PostgreSQL từng đồng ở 1.000, 10.000 và 30.000 đơn.
2. **Bản đang có không mở được ở 30.000 đơn.** Hai câu đọc `receivable_balances` và `order_lines` quá hạn 8 giây nên bị máy chủ ngắt. Ước lượng bắt đầu hỏng quanh **14.000 đơn** (khoảng 16 tháng nếu 30 đơn/ngày).
3. **Không có chỗ nào âm thầm thiếu dữ liệu** trong các bảng đã thử. App dừng, không hiện số nào. Riêng khi máy chủ ngắt vì quá 8 giây thì câu báo còn mơ hồ: "Có lỗi chưa rõ nguyên nhân".
4. **Chậm từ sớm.** Ở 10.000 đơn, lưu một đơn mất 12 giây trên máy tính, 17 giây trên điện thoại giả lập, vì mỗi lần ghi app tải lại toàn bộ dữ liệu.
5. **Chưa cần chuyển sang hai hàm tính tổng** ở `claude/elegant-mayer-93h7gm`. Ba chỗ sửa nhỏ (mục 5, số 1 đến 3) có lợi nhất. Phải bớt tải bảng dòng đơn trước khoảng **11.700 đơn**.

## 2. Cách đo

App thật trên Chromium, hàm và luật quyền thật từ `supabase/migrations`, PostgreSQL 16 tạm trên máy đo (4 CPU), số giả. Câu đọc bảng viết theo cách PostgREST làm: vai `authenticated`, luật từng dòng, đếm đủ số dòng, cắt ở 50.000 dòng, ngắt sau 8 giây. Đăng nhập vai chủ.

- **Máy tính:** màn 1440, mạng giả 50 Mbps, trễ 20 ms.
- **Điện thoại:** màn 390, CPU làm chậm 4 lần, mạng giả 10 Mbps, trễ 60 ms.
- Mỗi số phần lớn là một lần đo, hai lần chạy có thể lệch 10–20%. Máy chủ ở đây **không phải Supabase thật**, nên số giây ở máy chủ thật có thể nhanh hoặc chậm hơn.

**Tỉ lệ dữ liệu là giả định của người viết bài đo, không lấy từ số thật:** 30 đơn/ngày; 3 dòng hàng/đơn; 150, 400, 800 khách có mua, thêm một phần ba là khách tiềm năng; một khách chiếm 5% số đơn; 1/2 đơn có một khoản thu; 1/10 đơn trả hàng; 1/11 sửa ghi sai; 1/101 hủy; 1/10 có chi phí; mỗi đơn một lần trao đổi; 1/5 đơn xưởng giao thẳng; 12 mặt hàng đều có kho; 4 xưởng.

| Số dòng thật sự có | 1.000 đơn | 10.000 đơn | 30.000 đơn |
|---|---|---|---|
| Khoảng thời gian tương ứng | 1 tháng | 11 tháng | 33 tháng |
| `order_lines`, `order_line_costs` (mỗi bảng) | 3.000 | 30.000 | 90.000 |
| `payment_allocations` | 1.214 | 14.772 | 43.388 |
| `orders`, `contacts` (mỗi bảng) | 1.000 | 10.000 | 30.000 |
| `payments` | 506 | 5.186 | 15.583 |
| Dung lượng cơ sở dữ liệu (riêng nhật ký `audit_log`) | 42 MB (19) | 284 MB (186) | 818 MB (559) |

Chạy lại: `bash scripts/do_tai_lon.sh 10000 400` (thêm `PROF=1` để xem hàm nào chậm, `CAT=1` để thử cắt từng bảng, `TRAN=0 HAN=0` để bỏ giới hạn). Nạp 10.000 đơn mất khoảng 6 phút, 30.000 đơn khoảng 30 phút.

## 3. Số đo được

Cột 30.000 đơn đo khi **đã bỏ hai giới hạn** (50.000 dòng và 8 giây). Để nguyên giới hạn thì app không mở được. Thời gian là mili giây, trừ chỗ ghi khác.

| | 1.000 | 10.000 | 30.000 | 1.000 | 10.000 | 30.000 |
|---|---|---|---|---|---|---|
| | **Máy tính** | | | **Điện thoại giả lập** | | |
| Mở app tới lúc dùng được | 1,9 giây | 12,5 giây | 40,2 giây | 5,0 giây | 17,6 giây | 66,8 giây |
| Bấm Lưu đơn tới lúc màn vẽ lại | 1,7 giây | 12,3 giây | 37,4 giây | 3,7 giây | 16,8 giây | 58,4 giây |
| Mở Hôm nay | 164 | 224 | 2.294 | 792 | 971 | 11.997 |
| Mở Khách | 310 | 181 | 2.151 | 1.524 | 874 | 9.642 |
| Tìm khách, một phím (lần chậm nhất) | 347 | 434 | 2.069 | 1.681 | 1.608 | 13.078 |
| Hồ sơ khách nhiều đơn nhất (50, 500, 1.500 đơn) | 67 | 391 | 2.229 | 290 | 1.670 | 7.358 |
| Báo cáo tháng | 209 | 234 | 722 | 962 | 945 | 4.512 |
| Báo cáo năm | 244 | 774 | 2.505 | 1.105 | 3.332 | 9.939 |
| Nhập đơn: gõ một phím | 6 | 12 | 15 | 24 | 29 | 43 |
| Nhập đơn: bấm + | 8 | 8 | 14 | 27 | 29 | 62 |

| | 1.000 | 10.000 | 30.000 |
|---|---|---|---|
| Tải về lúc mở (đã nén / chưa nén) | 0,9 / 5,3 MB | 4,9 / 39 MB | 14 / 115 MB |
| Tải lại sau mỗi lần ghi (đã nén) | 0,45 MB | 4,4 MB | 13,5 MB |
| Bộ nhớ JavaScript sau khi mở | 6 MB | 29 MB | 83 MB |
| Cộng thời gian các câu đọc ở máy chủ | 2,3 giây | 22,7 giây | 69,2 giây |

Màn Khách ở 1.000 đơn chậm hơn ở 10.000 đơn: đo lại vẫn vậy, chưa tìm hiểu vì sao.

**Nhập đơn vẫn mượt ở mọi mức.** Chỗ chậm là lúc mở app, lúc lưu, và các danh sách.

### Khớp tiền

Số trên màn so với ba cách tính trong PostgreSQL: `receivable_balances`; cộng thẳng từ khoản nợ, điều chỉnh và phân bổ; hàm `hh86_bao_cao`, `hh86_tong_no` của nhánh kia cài vào cụm tạm. Ví dụ 30.000 đơn, máy tính (số giả):

| | Trên màn | PostgreSQL |
|---|---|---|
| Tổng nợ | 1.032.318.768 | 1.032.318.768 |
| Tiền hàng tháng này | 1.293.683.000 | 1.293.683.000 |
| Lãi các đơn tháng này | 681.578.560 | 681.578.560 |

Cả ba mức, cả hai cỡ màn đều khớp, không lệch đồng nào. Lãi so với `hh86_bao_cao`, không có phép cộng thẳng thứ hai. Phép cộng thẳng tổng nợ ở mức 10.000 lúc đầu lệch 105.000 đồng do câu cộng của bài đo tính cả điều chỉnh của đơn đã hủy việc giao; sửa câu cộng rồi chạy lại thì khớp.

## 4. Giới hạn nào chạm trước

| Thứ tự | Giới hạn | Khi nào | App báo gì |
|---|---|---|---|
| 1 | Bảng vượt 70% của 50.000 dòng (mốc đã hẹn ở A9): `order_lines`, `order_line_costs` | khoảng 11.700 đơn (ước lượng theo 3 dòng/đơn) | Không báo, chỉ là mốc phải đổi cách |
| 2 | Câu đọc quá 8 giây: `order_lines`, `receivable_balances` | khoảng 14.000 đơn (ước lượng, chia theo số đo 10.000 và 30.000) | **Dừng**, nhưng ghi "Có lỗi chưa rõ nguyên nhân. Thử lại, nếu vẫn lỗi thì báo chủ." |
| 3 | 50.000 dòng: `order_lines`, `order_line_costs` | khoảng 16.700 đơn (ước lượng) | **Dừng và nói rõ:** "Dữ liệu tải về chưa đủ… App không hiện số nào để tránh tính sai tiền." |
| 4 | 50.000 dòng: `payment_allocations` | khoảng 34.600 đơn (ước lượng) | Như trên |

- **Đo được:** ở 30.000 đơn, để nguyên giới hạn, app dừng ở số 2. Sau khi sửa thử luật quyền thì qua được số 2, rồi dừng ở số 3.
- **Đo được:** cho máy chủ trả thiếu đúng một dòng ở từng bảng trong 21 bảng có từ hai dòng trở lên: cả 21 lần app đều dừng và báo rõ. Các bảng còn lại trong bộ giả rỗng hoặc một dòng nên chưa thử, nhưng đi qua cùng một hàm kiểm (`app/js/app.js:485`).
- **Đo được:** đang mở app mà lượt tải lại sau khi lưu đơn bị thiếu dòng: app báo "Đã ghi, nhưng chưa tải lại được số nợ", không vẽ số mới.
- **Chỉ đọc mã:** sổ biến động kho một mặt hàng hiện tối đa 1.000 dòng (`app/js/kho.js:371`). Nút "Xem thêm (n dòng cũ hơn)" vẫn còn nên không âm thầm, nhưng bấm nữa không ra thêm. Nhật ký thay đổi có báo khi chạm giới hạn.

**Không thấy lỗi CHẶN loại "thiếu mà không báo".**

## 5. Các chỗ chậm, xếp theo ảnh hưởng

"Thử" là sửa trên bản sao tạm rồi đo, không có trong nhánh này.

### Số 1. Luật quyền hỏi lại vai của người xem ở từng dòng (máy chủ)

`private.can_see_order(order_id)`, `can_see_customer`, `can_see_receivable`, `can_see_line` chạy một lần cho mỗi dòng, mỗi lần lại đọc bảng `profiles`. 15 luật xem dùng cách này, thêm 18 luật chỉ hỏi `has_role`.

**Sửa gọn nhất:** một migration, không đổi ai được xem gì, chỉ hỏi vai chủ/kế toán một lần cho cả câu:

```sql
alter policy order_lines_select on public.order_lines
  using ((select private.has_role('owner', 'accountant')) or private.can_see_order(order_id));
```

| Thử | Trước | Sau |
|---|---|---|
| Cộng các câu đọc, 10.000 đơn (mới sửa 15 luật) | 22,7 giây | 3,0 giây |
| Mở app máy tính, 10.000 đơn | 12,5 giây | 4,3 giây |
| Mở app máy tính, 30.000 đơn | 40,2 giây | 9,4 giây |
| Lưu đơn máy tính, 10.000 đơn | 12,3 giây | 4,1 giây |

Đã so nội dung 42 bảng và khung nhìn với 7 vai (chủ, kế toán, hai bán hàng, marketing, trợ lý, người lạ) trước và sau khi đổi: **294 cặp, không cặp nào khác**. Bộ này chỉ là so nhanh trên 1.000 đơn; trước khi dùng thật vẫn phải chạy các bài thử quyền sẵn có. Vai bán hàng vẫn hỏi từng dòng nên chưa nhanh lên; để làm cùng đợt tối ưu nhân viên.

**Đây là thay đổi về quyền: phải được chủ duyệt.**

### Số 2. Hàm lấy ngày dựng lại bộ định dạng mỗi lần gọi (app)

`app/js/logic.js:7` (`todayLocal`) và `app/js/app.js:30` (`vnParts`) tạo `Intl.DateTimeFormat` mới mỗi lần. `D.today` (`app/js/app.js:592`) gọi nó mỗi lần đọc, và chỗ sắp xếp khách (`app/js/app.js:968`) tính lại trạng thái của khách ở mỗi lần so sánh. Ở 1.000 đơn, chỗ này chiếm khoảng 90% thời gian vẽ màn Khách.

**Sửa gọn nhất:** tạo bộ định dạng một lần để dùng lại; tính thứ hạng mỗi khách một lần trước khi sắp xếp. Khoảng 5 dòng, không đụng công thức tiền. "Hôm nay" vẫn tính theo giờ hiện tại nên để app qua nửa đêm vẫn đúng.

| Thử, điện thoại giả lập | Trước | Sau |
|---|---|---|
| Mở Khách, 1.000 đơn | 1.652 | 147 |
| Tìm khách một phím, 1.000 đơn | 2.059 | 208 |
| Lưu đơn, 1.000 đơn | 4,4 giây | 2,6 giây |
| Mở Khách, 30.000 đơn (cả hai lần đo đều đã có số 1) | 9.081 | 1.259 |

### Số 3. Lọc lại cả danh sách cho từng khách (app)

- `customerContacts` (`app/js/logic.js:1529`) quét mọi lần trao đổi cho mỗi khách đang nợ, gọi từ `promiseOf` (`app/js/app.js:1936`), hai lần mỗi lượt vẽ Hôm nay. Ở 30.000 đơn, sau khi đã sửa số 1 và 2, nó chiếm khoảng 1,05 trong 1,28 giây của màn Hôm nay.
- `isLead` (`app/js/app.js:706`) quét mọi khoản nợ cho mỗi khách chưa mua.

**Sửa gọn nhất:** gom sẵn theo mã khách một lần sau khi tải (và cập nhật khi vừa ghi thêm lần trao đổi). Chưa thử.

### Số 4. Mỗi lần ghi tải lại toàn bộ (app)

`reloadAll` (`app/js/app.js:1861`) gọi `loadData` (`app/js/app.js:505`): 39 đến 40 câu, 4,4 MB ở 10.000 đơn. Sau khi sửa số 1 và 2, đây là phần lớn nhất còn lại: điện thoại giả lập ở 10.000 đơn vẫn mất 9,1 giây để lưu đơn.

**Sửa:** sau khi ghi chỉ tải lại phần của khách vừa ghi và các bảng nhỏ. Đụng chốt "không hiện số cũ" và khóa chống ghi trùng nên phải làm riêng, cẩn thận, không gộp vào đợt sửa nhỏ.

### Số 5. Vẽ quá nhiều dòng một lúc (app)

- Hồ sơ khách (`renderSheet`, `app/js/app.js:1320`): vẽ hết mọi đơn, 28.500 phần tử với khách 1.500 đơn, và vẽ lại lần hai khi đọc xong kho (`stockRead`, `app/js/app.js:2547`).
- Báo cáo năm (`renderReport`, `app/js/app.js:6814`): 87.000 phần tử ở 30.000 đơn; `effectiveLines` (`app/js/logic.js:743`) tính lại cho cùng một đơn ở nhiều khối.

**Sửa:** hiện 50 đơn mới nhất kèm nút "Xem thêm"; nhớ kết quả `effectiveLines` theo đơn trong một lượt vẽ.

### Số 6. Câu báo khi quá 8 giây (app)

Mã lỗi `57014` nên có câu riêng, ví dụ "Máy chủ đọc quá lâu nên đã dừng. App không hiện số nào để tránh tính sai tiền."

## 6. Có cần hai hàm ở nhánh `claude/elegant-mayer-93h7gm` chưa?

**Chưa.** Hai hàm chạy nhanh (30.000 đơn: báo cáo tháng khoảng 0,07 giây, tổng nợ khoảng 1 giây), nhưng dùng chúng bây giờ không bớt được gì: app vẫn phải tải `order_lines`, `order_line_costs` cho hồ sơ khách, giá đã bán, giá vốn đã dùng và lãi từng đơn.

**Sửa ở app cũng chưa đủ một mình:** số 1 nằm ở máy chủ và là phần lợi nhất.

| Mốc | Việc |
|---|---|
| Trước khi lên bản chính | Số 1 (chủ duyệt vì chạm quyền), 2, 3, 6 |
| Kế tiếp | Số 5, rồi số 4 |
| Trước 35.000 dòng `order_lines` (khoảng 11.700 đơn) | Thôi tải cả bảng dòng đơn và giá vốn. Lúc đó mới cần hai hàm kia, **cộng thêm** hàm trả đơn theo khách, giá đã bán gần nhất và lãi từng đơn (số 5, 6 trong bảng của `docs/may-chu-tinh-tong.md` ở nhánh đó) |

## 7. Ước lượng, chưa đo

- Các mốc 11.700, 14.000, 16.700, 34.600 đơn suy từ tỉ lệ giả định. Đơn thật nhiều dòng hơn 3 thì mốc tới sớm hơn. Mốc 14.000 còn tùy tốc độ máy chủ Supabase thật.
- **Lượng tải mỗi tháng:** ở mức 10.000 đơn, nếu cả nhà ghi 60 lần/ngày thì riêng tải lại khoảng 8 GB/tháng (60 × 4,4 MB × 30).
- **Dung lượng cơ sở dữ liệu:** khoảng 27 KB/đơn, hai phần ba là nhật ký thay đổi. Quá 500 MB ở khoảng 18.000 đơn. Cần đối chiếu với gói Supabase đang dùng; bài này không xem được gói.
- Chưa đo: nhiều người ghi cùng lúc, vai bán hàng và kế toán, điện thoại thật, iPhone (Safari), Supabase thật.
