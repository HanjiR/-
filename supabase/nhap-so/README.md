# Nhập lịch sử đơn và thu tiền từ đầu sổ

Kế hoạch và quyết định: `docs/plan.md` mục 5 (22/12/2026). **Chưa chạy trên bản thử hay bản chính.** Mỗi lần chạy phải có chủ duyệt.

- `nhap_so.mjs`: đọc các tab CSV, kiểm từng ô, tính lại độc lập, viết ra **một tệp SQL một giao dịch**. Tự nó không nối tới máy chủ nào.
- `xoa_ban_thu.sql`: xóa sạch dữ liệu giả trên **bản thử** trước khi nhập thử. Đã khai mã máy chủ của hai bản (22/12/2026), máy chủ khác mã bản thử thì tự dừng. **Chưa chạy**, chủ duyệt riêng. Chỉ tắt đúng 2 tài khoản thử; có tài khoản nào khác thì dừng.
- Bài thử: `bash supabase/tests/nhap_so/chay.sh` (cụm PostgreSQL tạm, dữ liệu giả).

**Dữ liệu thật không bao giờ vào repo:** thư mục CSV, tệp số PTKD, tệp SQL, bảng che đều phải nằm ngoài repo; script từ chối đường dẫn trong repo.

## Các tab (mỗi tab một tệp `<tên tab>.csv`, dòng đầu là tên cột)

Đúng đủ các cột dưới đây, không thêm cột khác. `*` là bắt buộc. Ngày: `dd/mm/yyyy` hoặc `yyyy-mm-dd`. Tiền: số nguyên đồng, viết `1200000` hoặc `1.200.000`. Số lẻ (kg, %): dấu phẩy; Sheet dùng dấu chấm thì thêm `--thap-phan .`.

**App_NhomKhach**: `ma_nhom`* (chữ thường, `_`), `ten`*, `so_ngay_no`* (số nguyên), `chu_ky_ngay` (số nguyên).

**App_KhachHang**: `ma_kh`* (không khoảng trắng), `ten`*, `ma_nhom`*, `sdt`, `so_ngay_no` (trống = theo nhóm), `thu_them_phan_tram` (cho đơn **mới** sau khi nhập; trống = 4,5% mặc định).

**App_SanPham**: `sku`* (chữ in hoa, số, `-`), `ten`*, `don_vi`* (`kg` / `cai`), `gia_von_mac_dinh`* (đơn mới sau khi nhập dùng giá này).

**App_NoDauKy** (không có thì bỏ tệp): `ma_no`*, `ma_kh`*, `so_tien`*, `ngay_phat_sinh`* (**trước ngày bắt đầu sổ**), `han_tra`*, `nguon_bang_chung`* (`sao_ke` / `zalo` / `phieu_giao`), `ghi_chu_bang_chung`*, `ghi_chu`.

**App_DonHang** (mỗi dòng một sản phẩm; đơn nhiều sản phẩm lặp `ma_don`, các cột chung phải giống nhau)

| Cột | Kiểu | Bắt buộc |
|---|---|---|
| `ma_don`, `ma_kh`, `sku` | mã | Có |
| `trang_thai` | `da_giao` / `chua_giao` | Có |
| `ngay_giao` | ngày | Có nếu `da_giao` |
| `ngay_dat` | ngày | Không; trống = ngày giao |
| `so_luong` | số > 0, tối đa 3 số lẻ | Có |
| `don_gia`, `gia_von` | số nguyên, đồng mỗi kg hoặc mỗi cái | Có |
| `thu_them_phan_tram` | số; **không thu thì ghi 0** | Có |
| `chiet_khau_don` | số nguyên, cho cả đơn | Không |
| `han_tra` | ngày; trống = theo khách | Không |
| `cuoc_hh86_chiu` | số nguyên | Không |
| `lo_hang`, `ghi_chu` | chữ | Không |
| `nguon` | chữ: mã giao dịch hoặc dòng trong Sổ | Có |

**App_ThuTien**

| Cột | Kiểu | Bắt buộc |
|---|---|---|
| `ma_thu`, `ma_kh` | mã | Có |
| `loai` | `thu` / `coc` (`tru_coc` bị từ chối, xem dưới) | Có |
| `ngay` | ngày | Có |
| `so_tien` | số nguyên > 0 | Có |
| `hinh_thuc` | `tien_mat` / `chuyen_khoan` | Có |
| `ma_don` | mã; trống = trừ nợ cũ nhất. Dòng `thu`: đơn phải **đã giao** tính đến `ngay`; tiền nhận trước khi giao thì ghi `coc`. Phải ghi rõ khi khách có nhiều khoản nợ cùng ngày mà tiền không đủ trả hết | Tùy ca |
| `ma_coc` | giữ cột, luôn để trống | Không |
| `chung_tu`, `ghi_chu` | chữ | Không |
| `nguon` | chữ: mã giao dịch hoặc số dòng trong Sổ, **riêng cho từng khoản** | Có |

**Chép trùng một khoản tiền.** Hai dòng cùng khách và số tiền:
- cùng cả ngày, loại, và trùng `chung_tu` hoặc `nguon`: từ chối, **trừ khi** hai dòng ghi rõ hai `ma_don` khác nhau (một lần chuyển chia đều cho hai đơn), thì xử lý như dòng dưới;
- chỉ cùng ngày và loại, hoặc chỉ cùng `chung_tu` hay `nguon`: dừng và liệt kê. Đúng là hai khoản thật thì thêm `--giao-dich-that T1,T2` (lặp lại cho từng nhóm).

Vì vậy `nguon` phải là mã giao dịch hoặc số dòng riêng của từng khoản, không ghi chung chung một chữ cho mọi dòng.

**Chưa nhập được** (chờ kênh PTKD): trả hàng, điều chỉnh, hoàn tiền, cước hoàn. Số âm bị từ chối.

**Trừ cọc (`tru_coc`): không nhập bằng kịch bản**, kể cả của hôm nay. Sổ có trừ cọc thì **để riêng dòng đó và báo lại, không tự đổi thành `thu`** (đổi thành thu là cộng tiền hai lần: cọc đã nhận rồi). Lần trừ cọc phát sinh sau khi nhập thì ghi trong app.

Cùng một ngày, máy chủ ghi theo thứ tự: cọc, giao đơn, thu tiền. Cùng ngày, cùng loại thì theo **thứ tự dòng trong tab**, ở bản gốc và bản che như nhau.

## Số PTKD chốt (tệp JSON ngoài repo, ví dụ số giả)

```json
{ "den_ngay": "18/12/2026", "tien_hang": 1000000, "gia_von": 800000, "lai_gop": 200000, "phai_thu": 500000,
  "phai_thu_gom_no_dau_ky": null, "da_thu": 400000, "coc_con": 0, "tra_truoc": 0, "sai_so": 0 }
```

- `phai_thu_gom_no_dau_ky`: `true` đã gồm nợ đầu kỳ, `false` chưa gồm, `null` chưa biết. `null` thì báo cả hai cách tính và **không cho nhập thật**.
- `da_thu`, `coc_con`, `tra_truoc` (đến hết `den_ngay`): **bắt buộc khi nhập thật**, `null` thì chỉ chạy thử được.
  - `da_thu`: tổng các dòng `thu`, **không gồm cọc**. `coc_con`: tiền cọc còn giữ, chưa trừ vào nợ. `tra_truoc`: tiền khách trả dư, chưa trừ vào đơn nào (không gồm cọc).
  - Ba số này phải lấy từ sao kê hoặc sổ, **không cộng lại từ chính tab App_ThuTien**, thì mới phát hiện được dòng chép trùng.
- `sai_so`: số đồng được phép lệch (số PTKD làm tròn đến 10.000 đ thì ghi `5000`).
- Phải thu của máy chủ **gồm cả khoản thu thêm** chưa thu.
- **Nhập thật: mọi đơn đã giao và mọi khoản tiền phải có ngày không sau `den_ngay`.** Dòng sau đó không có số nào để so, chép thừa vẫn "khớp". Có dòng nào thì xin PTKD chốt lại số. Chạy thử thì chỉ báo có bao nhiêu dòng.

## Cách chạy

`--bat-dau-so` bắt buộc: một ngày chung cho cả sổ. Mọi `ngay_dat`, `ngay_giao`, `ngay` trong tab phải từ ngày đó trở đi; mọi nợ đầu kỳ phải phát sinh **trước** ngày đó; ngày đó không được sau ngày chốt PTKD. Ngày trong ví dụ là giả.

Kiểm tab, không viết gì:

```bash
node supabase/nhap-so/nhap_so.mjs kiem --vao ~/so-csv --bat-dau-so 20/11/2026 --ptkd ~/so-csv-ptkd.json
```

Viết SQL chạy thử, đã che khách (dùng cho bản thử). SQL này **luôn hủy ở cuối** và trả số đối chiếu trong lỗi `HH86_NHAP_THU_XONG_DA_HUY`:

```bash
node supabase/nhap-so/nhap_so.mjs sql --vao ~/so-csv --bat-dau-so 20/11/2026 --ptkd ~/so-csv-ptkd.json --che --bang-che ~/bang-che.json --ra ~/nhap-thu.sql
```

Thêm `--that` thì SQL lưu thật. Lệch mô hình, lệch PTKD, hoặc các bảng không trống thì tự hủy hết. `--che` bỏ tên khách, số điện thoại, mã đơn, ghi chú; giữ số tiền, ngày, sản phẩm, nhóm khách.
