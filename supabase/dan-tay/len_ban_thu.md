# Tệp `len_ban_thu.sql`: đưa máy chủ bản thử lên đủ

**ĐÃ DÁN ở bản thử 27/12/2026, không dán lại.** Tệp dừng ở `20261228470000`; phần cửa cho Claude đi bằng tệp riêng (`cua_ke_hoach.md`). Tệp chỉ chạy được ở **bản thử**; dán nhầm vào bản chính thì tự dừng.

## Thứ tự, không đổi được

1. **`Code.gs` phiên bản 5** cho dự án sao lưu của bản thử (cách dán ở `sao-luu-tu-dong/README.md`; chỉ khi bản thử đang có sao lưu tự động). Làm sau thì mỗi đêm nhận email "không kiểm được" đến khi dán xong.
2. **Tệp SQL này.**
3. **App mới.** Đưa app lên trước tệp SQL thì app không tải được đơn.

Mỗi bước chủ duyệt riêng.

**Tệp làm gì:** thêm công nợ nhà cung cấp, kho, tự kiểm tồn kho và nợ nhà cung cấp mỗi đêm, chăm khách (đang tắt), ô màu khách, tính giá thực khi Sửa ghi sai, sửa phiếu không chiết khấu, máy chủ so số người dùng đã thấy trước khi ghi đè, hỏi lại khi ghi trùng cước gửi/hoàn, và các lỗi máy chủ: chuyển kg giữa hai dòng (cả khi kèm giao thiếu), bù kiểm đếm nhầm lô, nhiều dòng hàng hoàn một lần, duyệt và điều chỉnh theo số cũ (27/12/2026). Phần nào bản thử đã có (tự kiểm, ô màu) thì tự bỏ qua. Dữ liệu đang có giữ nguyên từng dòng. Kho chưa bật cho sản phẩm nào.

## Cách làm bước 2

1. Sao lưu bản thử trước.
2. Mở Supabase, chọn project **bản thử** (mã `dvqauolygeecxtdzzcqy`, xem trên địa chỉ trang), vào **SQL Editor**, mở một tab mới còn trống. Nên làm trên máy tính vì tệp dài.
3. Chép **nguyên** tệp, dán vào, vai để là `postgres`, bấm **Run** một lần. Nếu Supabase hỏi lại vì có lệnh thay đổi thì đồng ý.
4. Hiện bảng 11 dòng, dòng đầu ghi **ĐÃ LÊN ĐỦ** là xong. Dòng cuối (tồn kho, nợ nhà cung cấp) phải ghi "Đạt / Đạt"; không đạt thì tệp tự hủy. Chụp màn hình gửi trợ lý.
5. Sau đó mới đưa app mới lên (duyệt riêng). Trong lúc chờ, app cũ vẫn ghi được: các lệnh ghi của app cũ (`9cd7d82`) đã thử trên máy chủ mới bằng số giả (`supabase/tests/so_goc_kiem_thu.sql` mục 1).

**Đọc bảng:** dòng Migration phải ghi "Thêm 29", có sẵn `20261223100000_tu_kiem` và `20261224100000_mau_khach_tiem_nang` (bản thử đã có ô màu từ 24/12/2026). Khác vậy thì chụp gửi trợ lý. sáu dòng tổng nợ, số đơn, tiền đơn, số lần thu, tiền thu, số khách phải ghi "Bằng nhau". Dòng Tự kiểm ở bản thử ghi "Không kiểm được" là đúng dự kiến, vì nhật ký từng bị xóa.

**Hiện chữ đỏ:** tệp đã tự dừng và không đổi gì. Chụp dòng chữ đỏ gửi trợ lý. Riêng `HH86_LEN_DANG_BAN`: đang có người dùng app, chờ một phút rồi bấm Run lại. Báo "query too large" cũng là chưa chạy gì.

## Quay lại

Không có tệp gỡ, vì gỡ là xóa bảng. Lên rồi mà muốn dừng dùng kho thì không bật sản phẩm nào, chăm khách thì để tắt. Muốn về đúng như cũ thì khôi phục từ bản sao lưu ở bước 1, chủ duyệt riêng.

**Không nằm trong tệp:** `20261221100000_thu_hoi_maintain.sql` (chủ bảo để sau, 22/12/2026).

**Lên rồi thì** `nhap-so/xoa_ban_thu.sql` tự dừng vì thấy bảng mới; muốn dùng lại phải được duyệt thêm các bảng đó.

## Dựng lại

Tệp do máy dựng. Có thêm hoặc sửa migration thì chạy lệnh sau, tệp được dựng lại rồi tự thử:

```bash
bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi
```

`node scripts/kiem_dan_tay.mjs` báo khi tệp lệch với migration.
