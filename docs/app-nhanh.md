# App nhanh hơn khi nhiều đơn, đợt 1

Ghi 30/12/2026. Chủ DUYỆT ngày 30/12/2026: viết và thử trên nhánh `claude/app-nhanh`, tách từ `f011240`. **Chưa gộp, chưa đưa lên bản thử hay bản chính.** Chỉ số giả. Không migration. Không đổi cách tính tiền, nợ, lãi, kho, không đổi bố cục.

Đây là số 2 và số 6 ở mục 5 của `docs/do-tai-lon.md` (nhánh `claude/do-tai-lon`).

## 1. Đổi gì

| Mục | Trước | Nay | Mã |
|---|---|---|---|
| Ngày, giờ Việt Nam | Mỗi lần gọi dựng một bộ định dạng mới | Dựng một lần, dùng lại. "Bây giờ" vẫn lấy ở mỗi lần gọi nên app mở qua 0 giờ vẫn sang ngày mới | `todayLocal` ở `app/js/logic.js`, `vnParts` ở `app/js/app.js` |
| Xếp danh sách Đã mua | Tính lại trạng thái khách ở mỗi lần so hai khách | Tính một lần cho mỗi khách rồi mới xếp | `boughtRows` ở `app/js/logic.js` |
| Máy chủ ngắt lượt tải vì quá 8 giây (57014) | "Có lỗi chưa rõ nguyên nhân…" | "Máy chủ trả lời quá lâu nên đã ngắt lượt tải này, chưa hiện số nào. Bấm Tải lại trang." | `loadReason` ở `app/js/app.js` |

**Câu báo mới chỉ dùng khi tải số liệu cả app** (lúc mở app, và lúc tải lại sau khi ghi). Lần **ghi** bị ngắt vẫn báo như cũ, vì ở đó "chưa hiện số nào, tải lại" là chỉ sai việc. Các ô đọc riêng (phiếu, kho, lịch sử…) cũng giữ câu cũ.

Lúc mở app bị ngắt, dưới câu báo có thêm nút "Tải lại trang". Trước đây màn đó không có nút nào, mà app cài trên điện thoại thì không có nút tải lại của trình duyệt.

## 2. Đo trước và sau

Số giữa của ba lượt, xen kẽ app cũ và app mới trên cùng một cụm PostgreSQL 16 tạm, vai chủ. Đơn vị mili giây. Điện thoại là giả lập (CPU chậm 4 lần, 10 Mbps).

| | 1.000 đơn, máy tính | 1.000 đơn, điện thoại | 10.000 đơn, máy tính | 10.000 đơn, điện thoại |
|---|---|---|---|---|
| Mở Khách | 379 → 47 | 1.993 → 161 | 183 → 95 | 1.132 → 428 |
| Tìm khách, phím chậm nhất | 454 → 51 | 3.545 → 291 | 437 → 237 | 1.866 → 1.014 |
| Hôm nay | 252 → 43 | 1.181 → 152 | 215 → 164 | 1.059 → 729 |
| Lưu một đơn | 1.842 → 1.304 | 4.502 → 2.153 | 11.518 → 10.779 | 16.835 → 15.386 |

- Bộ 1.000 đơn và 10.000 đơn là hai bộ số giả khác nhau, nên không so ngang hai mức với nhau.
- **Lưu đơn ở 10.000 đơn chưa nhanh** vì phần lớn là máy chủ hỏi quyền từng dòng. Việc đó nằm ở nhánh `claude/luat-quyen-nhanh`, chưa có trong nhánh này. Chưa đo hai nhánh chung.
- Tổng nợ và tiền hàng tháng trên màn khớp PostgreSQL ở cả 24 lượt. Lượt đo này bỏ hạn 8 giây để app cũ và mới cùng chạy hết.

## 3. Bài thử

**Mới, đều có ca phá (cố ý làm sai thì phải trượt):**

- `node scripts/kiem_ngay_gio_mot_bo.mjs`: hơn 15.000 mốc giờ (quanh 0 giờ Việt Nam mọi ngày 2024 đến 2030, cuối tháng, cuối năm, 29/2, mốc ngẫu nhiên), so với cách cũ và với phép cộng 7 giờ, chạy ở 6 múi giờ của máy.
- `node scripts/kiem_xep_khach.mjs`: 420 bộ khách giả ngẫu nhiên, thứ tự và trạng thái y hệt cách cũ, có nhiều khách trùng cả hạng lẫn tên.
- `node scripts/thu_trinh_duyet_qua_han.cjs`: 39 mục ở 1440 và 390. Chạy với app cũ thì trượt 12 mục.

**So cả màn (chạy một lần, không lưu trong repo):** app cũ và mới, 260 khách giả ngẫu nhiên, hai khổ màn, vai chủ và bán hàng: Hôm nay, Khách, tìm khách, Tiềm năng, hồ sơ, Báo cáo. 38 lượt màn, giống từng ký tự.

**Bài có sẵn, chạy lại trên app mới, đều đạt:**

- 20 bộ logic `scripts/kiem_*.mjs`.
- 53 bộ trình duyệt dùng máy chủ giả, gồm Cần thu hôm nay, Khách tiềm năng, Báo cáo khoảng ngày, Bố cục, Danh sách đơn, Lịch sử, Nợ đầu kỳ, Tải lại thất bại.
- Trình duyệt nối PostgreSQL thật: Hai máy 692, Kho 259, nhà cung cấp 513.
- Gõ số nào, tiền theo số đó: Chrome 390 1.764, Chrome 1440 1.764, chạm 390 1.837. Số mục của bộ chạm xê dịch vài mục vì lượt nào máy bận thì làm lại và đếm thêm; app cũ chạy cùng lúc ra 1.839, tên các mục như nhau.

**Chưa chạy:** WebKit (máy này không có) và iPhone thật; điện thoại thật; Supabase thật; các bài SQL của máy chủ (nhánh này không đổi gì ở `supabase/`).

## 4. Còn chậm, chưa làm

- Mỗi khách đang nợ còn quét lại cả danh sách lần trao đổi (`customerContacts`), mỗi khách chưa mua quét cả danh sách khoản nợ (`isLead`): số 3 trong tài liệu đo tải.
- Mỗi lần ghi còn tải lại toàn bộ số liệu: số 4.
- Báo cáo năm và hồ sơ khách rất nhiều đơn còn vẽ hết mọi dòng: số 5.
