# Cơ sở dữ liệu HH86 (Supabase)

- `migrations/`: các file tạo và thay đổi bảng, chạy theo thứ tự số trong tên file. Đã chạy rồi thì **không sửa file cũ**; muốn thay đổi thì thêm file mới.
- `tests/buoc0_kiem_thu.sql`: bộ kiểm thử phân quyền và cách tính tiền.
- `tests/phan2_kiem_thu.sql`: bộ kiểm thử phần 2 (sửa, bỏ sản phẩm, hủy có lý do, điều chỉnh trong và quá 30 ngày) theo từng vai trò.
- `tests/phan3_kiem_thu.sql`: bộ kiểm thử phần 3 (chỉ định đơn khi ghi thu, tiền cọc, trừ cọc có duyệt, xác nhận khoản thu của bán hàng) theo từng vai trò; có nhóm thử khách có nợ đầu kỳ (mục 8, chặn lỗi trừ nợ đầu kỳ trước đơn được chọn quay lại).
- `tests/phan4_kiem_thu.sql`: bộ kiểm thử phần 4 (đối chiếu tiền tuần, đối chiếu số dư với khách, cài đặt chung, bảng giá, sản phẩm, nhóm khách) theo từng vai trò.
- `tests/chiet_khau_kiem_thu.sql`: bộ kiểm thử chiết khấu theo đơn (cột `orders.discount_total`): tiền hàng sau chiết khấu, thu thêm, khoản nợ, quyền từng vai trò, khóa khi đã giao.
- `tests/gia_von_kiem_thu.sql`: bộ kiểm thử giá vốn (`product_costs`): chỉ chủ thêm, không sửa dòng cũ, ngày đã qua tự thành hôm nay, chỉ chủ xem (từ 06/12/2026 kế toán không còn xem), bán hàng và marketing không thấy.
- `tests/gia_von_dong_don_kiem_thu.sql`: bộ kiểm thử giá vốn theo dòng đơn, giá vốn riêng theo khách, chi phí phát sinh, duyệt lãi, sao lưu (76 mục).
- `tests/phieu_giao_kiem_thu.sql`: bộ kiểm thử Tên in trên phiếu, ghi chú nội bộ và ghi chú in phiếu (31 mục).
- `tests/chi_phi_thang_kiem_thu.sql`: bộ kiểm thử ngày tự điền theo giờ Việt Nam (mọi phút 00:00–06:59), loại chi phí chung, chi phí chung theo tháng, tháng theo giờ Việt Nam (23:30 cuối tháng, 00:30 đầu tháng), chốt tháng, mở lại, quyền, sao lưu 26 bảng (89 mục).
- `tests/ngay_giao_kiem_thu.sql`: bộ kiểm thử ngày phát sinh công nợ theo giờ Việt Nam khi thiếu ngày giao, và ngày giao của đơn đã giao không ai sửa được (14 mục).
- `tests/sua_ghi_sai_kiem_thu.sql`: bộ kiểm thử "Sửa ghi sai": tăng số lượng, sai đơn giá, sai sản phẩm và số lượng, thêm sản phẩm quên ghi, giá vốn theo ngày giao, tháng đã chốt, chặn bỏ quá số, quyền từng vai trò, nhật ký, sao lưu (35 mục).
- `tests/tien_du_kiem_thu.sql`: bộ kiểm thử tiền dư khi trả hàng (Bước 1): khách đã trả đủ rồi trả hàng, tiền dư tự trừ nợ khác, sửa ghi sai chỉ chuyển phần chênh, trả một phần, chưa trả (không chuyển), tiền cọc quay về cọc, bán hàng chờ duyệt rồi kế toán duyệt, không ai tự ghi/sửa/xóa, quyền xem, nhật ký, sao lưu 27 bảng (44 mục).
- `tests/huy_giao_kiem_thu.sql`: bộ kiểm thử "Hủy việc giao nhầm" (Bước 2): đưa về chưa giao, giao lại (ngày = ngày bấm giao, chủ sửa phải có lý do, hạn trả hàng tính từ lần giao sau cùng), hủy cả đơn đã giao (tiền đã trả thành trả trước, cọc về cọc), bán hàng gửi chờ duyệt, chủ duyệt/từ chối, kế toán chỉ xem, đơn có điều chỉnh, tháng đã chốt, chặn sửa tay, nhật ký, sao lưu 28 bảng (74 mục).
- `tests/hoan_tien_kiem_thu.sql`: bộ kiểm thử "Hoàn tiền cho khách": chủ hoàn có hiệu lực ngay; kế toán theo ngưỡng (trống thì luôn chờ duyệt, hoàn cọc luôn chờ duyệt); bán hàng, marketing, người chưa đăng nhập bị chặn; không hoàn quá số đang có (tính cả lần chờ); phần chờ hoàn được giữ, không tự trừ vào nợ; từ chối thì tiền quay lại và tự trừ nợ; không sửa, không xóa; đối chiếu tiền tuần trừ tiền hoàn; ai thấy gì; nhật ký; sao lưu 29 bảng (76 mục).
- `tests/phan1_kiem_thu.sql`: bộ kiểm thử bảng lần liên hệ và quyền của từng vai trò (chủ, kế toán, bán hàng A/B, marketing, chưa đăng nhập). Cả hai bộ thử chạy trong một giao dịch rồi `ROLLBACK` ở cuối, nên không để lại dữ liệu. Chỉ chạy trên cơ sở dữ liệu thử có dữ liệu giả.

## Bước 0

| File | Nội dung |
|---|---|
| `20261204144726_buoc0_bang.sql` | 17 bảng theo `docs/schema-buoc0.md`; bật khóa quyền (RLS) cho mọi bảng |
| `20261204144731_buoc0_quy_tac.sql` | Chặn xóa, nhật ký thay đổi, tự tính tiền, khóa đơn đã giao, tự sinh công nợ, trừ nợ cũ nhất trước |
| `20261204144735_buoc0_phan_quyen.sql` | Ai xem và ghi được gì; người chưa đăng nhập không có quyền gì |
| `20261204145614_buoc0_bao_mat_hieu_nang.sql` | Khóa hàm `rls_auto_enable` với người dùng app; viết lại 3 luật bảng khách cho nhanh; thêm 8 chỉ mục |
| `20261204190000_sao_luu_tu_dong.sql` | 3 hàm cho sao lưu tự động (xuất dữ liệu, số tổng, ghi nhật ký). Chỉ khóa bí mật gọi được |
| `20261205100000_don_giao_va_cuoc.sql` | Bảng đơn thêm giờ và người xác nhận giao (hệ thống tự ghi, không sửa được) và chi phí cước khi HH86 chịu |
| `20261205120000_tra_ngay_va_tra_truoc.sql` | Tiền khách trả ngay trừ vào chính đơn đó trước, dư thì trừ nợ cũ nhất trước; hết nợ thì phần dư thành tiền trả trước, tự trừ vào khoản nợ sau |
| `20261205140000_phan1_lan_lien_he.sql` | Phần 1: bảng "lần liên hệ" (`contacts`: Đã nhắc, Hẹn ngày, Ghi phản hồi; không sửa, không xóa; bán hàng chỉ thấy và ghi khách mình phụ trách; kế toán chỉ ghi nhóm công nợ) và ô `settings.hide_days` (số ngày tạm ẩn, mặc định 2, chỉ chủ sửa) |
| `20261205160000_phan2_sua_huy_dieu_chinh.sql` | Phần 2: `orders.cancel_reason` (bắt buộc khi hủy hoặc xin hủy); `order_lines.removed_at/removed_by` (bỏ sản phẩm khỏi đơn chưa giao bằng cách ghi "đã bỏ", không xóa, không tính tiền, không giao); trả hàng, giao nhầm quá 30 ngày kể từ ngày giao chỉ chủ duyệt |
| `20261205170000_sao_luu_them_lan_lien_he.sql` | Sao lưu hằng ngày thêm bảng `contacts`. **Chỉ áp dụng sau khi chủ đã dán Code.gs phiên bản 2.** |
| `20261205180000_phan3_tien_coc.sql` | Phần 3: bảng `deposit_uses` (lần trừ cọc), bảng xem `deposits_held` (cọc đang giữ), cọc chỉ gắn đơn chưa giao, cọc chỉ vào nợ qua lần trừ đã duyệt; sửa lỗi tiền chỉ định đơn bị trừ vào nợ đầu kỳ trước; sao lưu 19 bảng. |
| `20261205190000_phan4_doi_chieu_cai_dat.sql` | Phần 4: bảng `cash_checks` (đối chiếu tiền tuần), `balance_checks` (đối chiếu số dư với khách), hàm `hh86_tien_tuan`, cột `settings.today_limit`; bảng giá: không sửa dòng cũ, giá mới dùng ngay, đổi nhiều lần trong ngày được; sao lưu 21 bảng. |
| `20261206100000_chiet_khau_don.sql` | Chủ chọn 2bA: thêm cột `orders.discount_total` (chiết khấu riêng của đơn). Tiền hàng của đơn = tổng dòng − chiết khấu; thu thêm và khoản nợ tính trên số sau chiết khấu. Kế toán không đổi được; đơn đã giao thì khóa. Không thêm bảng (vẫn 21 bảng). |
| `20261206120000_gia_von.sql` | Chủ chọn A: giá vốn sửa trong Cài đặt. Đổi quy tắc bảng `product_costs` giống bảng giá bán: không sửa dòng cũ (lỗi `HH86_COST_LOCKED`), ngày đã qua tự thành hôm nay, một ngày đổi nhiều lần được. Không thêm bảng, không thêm cột. |
| `20261206140000_gia_von_dong_don.sql` | Chủ duyệt 06/12/2026: bảng `order_line_costs` (giá vốn từng dòng đơn, máy chủ tự điền giá vốn riêng của khách hoặc của sản phẩm; chủ chỉnh là thêm dòng; đơn đã giao phải có lý do) và `order_expenses` (chi phí phát sinh: xốp, đá, túi/hộp, tem/nhãn, khác), cả hai chỉ chủ xem và ghi, không sửa không xóa; cột `orders.profit_approved_at/by` (duyệt lãi, không chặn giao); cột `settings.min_margin_per_kg`; kế toán thôi xem giá vốn; sao lưu 23 bảng. |
| `20261206160000_phieu_giao_ten_in.sql` | Chủ duyệt 06/12/2026 (phần 2, phiếu giao): cột `products.slip_name` (Tên in trên phiếu gửi khách sỉ, chỉ chủ sửa), `order_lines.internal_note` (ghi chú nội bộ, không in) và `order_lines.slip_note` (ghi chú in phiếu). Không thêm bảng, không đổi quyền. |
| `20261206180000_chi_phi_thang.sql` | Chủ duyệt 06/12/2026 (phần 3, Chi phí tháng): ngày tự điền của `orders.ordered_on`, `payments.paid_on`, `promises.promised_on` theo giờ Việt Nam (chỉ đổi mặc định, không sửa dữ liệu cũ); bảng `expense_categories` (loại chi phí chung, chủ tự thêm/sửa/ẩn, có sẵn 8 loại), `monthly_expenses` (chi phí chung theo tháng, không sửa không xóa, tháng đã chốt không ghi thêm), `month_closes` (chốt/mở lại tháng, máy chủ tự tính và lưu số liệu lúc chốt, mở lại phải có lý do), cả ba chỉ chủ; hàm `hh86_so_lieu_thang` (chỉ chủ); tháng của đơn theo ngày giao (giờ Việt Nam); sao lưu 26 bảng. |
| `20261206200000_ngay_phat_sinh_gio_vn.sql` | Chủ duyệt 06/12/2026: khi đơn được giao mà thiếu ngày giao, ngày phát sinh công nợ lấy theo giờ Việt Nam (trước đây theo giờ quốc tế). Chỉ đổi một dòng trong quy tắc đơn hàng; không sửa dữ liệu cũ, không đổi quyền, không thêm bảng hay cột. |
| `20261206220000_sua_ghi_sai.sql` | Chủ duyệt 06/12/2026: loại điều chỉnh "Sửa ghi sai" (`entry_fix`) cho đơn đã giao: sửa số lượng (tăng hoặc giảm), sản phẩm, đơn giá, thêm sản phẩm quên ghi; dòng đơn gốc giữ nguyên. Chủ và kế toán duyệt ngay, bán hàng chờ duyệt; tháng đã chốt vẫn sửa được. Cột `order_line_costs.adjustment_id`: máy chủ tự ghi giá vốn sản phẩm đúng theo ngày giao (cả Giao nhầm từ nay). `month_figures` dùng giá vốn đó. Không thêm bảng, không đổi quyền, không sửa dữ liệu cũ. |
| `20261206230000_tien_du_tra_truoc.sql` | Bước 1, chủ duyệt 06/12/2026: khi đơn đã trả tiền bị giảm (trả hàng, giao thiếu, sửa ghi sai, đổi giá giảm), phần khách đã trả dư tự thành tiền trả trước (tiền cọc thì quay về cọc đang giữ). Bảng mới `credit_releases` lưu vết (chỉ máy chủ ghi, không sửa, không xóa, xem theo quyền xem khách); cột `payment_allocations.release_id` cho dòng trừ ngược (số âm), dòng cũ giữ nguyên. Sao lưu 27 bảng. Không sửa dữ liệu cũ. |
| `20261207000000_huy_viec_giao.sql` | Bước 2, chủ duyệt 06/12/2026: bảng mới `delivery_reversals` (yêu cầu Hủy việc giao: đưa về chưa giao / hủy cả đơn, lý do, người, giờ, duyệt; không sửa, không xóa). Khoản nợ thêm `voided_at`, `voided_by`, `voided_reversal_id` (khoản nợ đã bỏ tính bằng 0, dòng vẫn giữ); mỗi đơn chỉ một khoản nợ đang tính (chỉ mục duy nhất có điều kiện thay cho ràng buộc cũ). Chỉ máy chủ, khi yêu cầu được duyệt, mới đổi trạng thái đơn đã giao. `orders.delivery_date_reason`: chủ sửa ngày giao lại phải có lý do. `credit_releases.reversal_id`. Hàm `hh86_thang_da_chot`. Sao lưu 28 bảng. Không sửa dữ liệu cũ. |
| `20261207100000_hoan_tien.sql` | Hoàn tiền cho khách, chủ duyệt 07/12/2026: bảng mới `refunds` (hoàn từ tiền trả trước hoặc một khoản cọc, số tiền, tiền mặt/chuyển khoản, lý do, ghi chú tùy chọn, người, giờ; chỉ chủ duyệt/từ chối dòng đang chờ; không sửa, không xóa). `settings.refund_approval_threshold` (trống = mọi lần kế toán hoàn chờ chủ duyệt; hoàn cọc luôn chờ). Tiền trả trước (`customer_credits`, thêm `refund_pending`) và cọc đang giữ (`deposits_held`, thêm `refunded`, `refund_pending`) trừ các lần hoàn có hiệu lực và đang chờ; máy chủ chỉ trừ tiền trả trước vào nợ trong phần còn trống. Đối chiếu tiền tuần thêm `refund_transfer_app`, `refund_cash_app`; số thực có = thu trừ hoàn, được phép âm. Sao lưu 29 bảng. Không sửa dữ liệu cũ. |
| `ban-chay-thu/chep_bu_gia_von_20261206.sql` | CHỈ bản chạy thử: chép bù giá vốn cho dòng đơn cũ theo giá vốn tại ngày đặt; đơn cũ đã giao coi như đã duyệt lãi. Không chạy trên dự án chính thức. |

## Dữ liệu giả (chỉ cho project chạy thử)

- `seed/buoc0_du_lieu_gia.sql`: 15 khách hư cấu, 60 đơn, vài khoản nợ quá hạn, 1 đơn cỗ/tiệc có cọc, 1 điều chỉnh giao thiếu, 2 khoản thu chờ xác nhận. Mọi khách do tài khoản chủ phụ trách.
- File này được sinh bởi `seed/tao_du_lieu_gia.py`, không sửa tay. Muốn đổi dữ liệu giả thì sửa file `.py` rồi sinh lại.
- Dữ liệu đã nạp **không xóa được**, nên chỉ nạp vào project chạy thử, không bao giờ nạp vào project dữ liệu thật. File tự dừng nếu cơ sở dữ liệu đã có khách.

## Sao lưu và thử khôi phục (`sao-luu/sao_luu.py`)

- `xuat`: xuất toàn bộ dữ liệu các bảng ra một file JSON, kèm "dấu vân tay" (số dòng và mã băm) của từng bảng tại lúc xuất. Phần tài khoản đăng nhập chỉ lấy mã, **không lấy email hay mật khẩu**.
- `khoi_phuc`: sinh file SQL để nạp lại dữ liệu vào một cơ sở dữ liệu mới đã chạy đủ các file trong `migrations/`.
- So dấu vân tay của bản khôi phục với bản gốc. Phải khớp cả 17 bảng.
- File sao lưu **không** đưa vào repo, **không** gửi qua tin nhắn hay email. Khi có dữ liệu thật, file chỉ nằm trong Google Drive riêng của chủ (mục 6 của `docs/plan.md`).

Khi bị chặn, cơ sở dữ liệu trả về mã lỗi dạng `HH86_…`. App sẽ dịch các mã này sang tiếng Việt bằng file ngôn ngữ.
