# Tệp `len_ban_chinh.sql`: đưa máy chủ BẢN CHÍNH lên đủ

**CHƯA ĐƯỢC DÁN.** Bản chính có sổ thật. Chỉ dán khi chủ gõ "duyệt" riêng cho đúng tệp này. Dán nhầm vào bản thử thì tệp tự dừng.

## Trước khi dán, đủ cả bốn

1. Bản thử đã lên đủ bằng `len_ban_thu.sql`, app mới đã chạy ở đó và chủ đã dùng thử ổn.
2. Dự án sao lưu của **bản chính** đã dán `Code.gs` phiên bản 5 (cách dán ở `sao-luu-tu-dong/README.md`). Làm sau thì mỗi đêm nhận email "không kiểm được" đến khi dán xong.
3. Vừa chạy sao lưu bản chính, tệp sao lưu có đủ, tự kiểm Đạt.
4. Không ai đang ghi trên app.

**Thứ tự không đổi được:** `Code.gs`, tệp SQL này, rồi mới tới app mới. App lên trước thì không tải được đơn. Mỗi bước chủ duyệt riêng.

## Xem trước (chỉ đọc, không đổi gì)

Dán câu này vào SQL Editor của **HH86 chính thức**, bấm Run, chụp gửi trợ lý:

```sql
select count(*) filter (where version <= '20261222600000') as "Migration tới 22/12",
  72 as "Phải có",
  case when bool_or(version = '20261223100000') then 'Đã có' else 'Chưa có' end as "Tự kiểm",
  case when bool_or(version = '20261224100000') then 'Đã có' else 'Chưa có' end as "Ô màu",
  count(*) filter (where version > '20261222600000' and version not in ('20261223100000', '20261224100000')) as "Mới hơn"
from supabase_migrations.schema_migrations;
```

Đúng như kế hoạch ghi thì ra: 72, 72, Đã có, Đã có, 0. Khác vậy thì chưa dán, để trợ lý xem.

## Cách dán

1. Mở Supabase, chọn project **HH86 chính thức** (mã `gxzivzfmajnqfpwasiuf`, xem trên địa chỉ trang), vào **SQL Editor**, mở một tab mới còn trống. Làm trên máy tính vì tệp dài.
2. Chép **nguyên** tệp, dán vào, vai để là `postgres`, bấm **Run** một lần. Nếu Supabase hỏi lại vì có lệnh thay đổi thì đồng ý.
3. Hiện bảng 11 dòng, dòng đầu ghi **ĐÃ LÊN ĐỦ** là xong. Chụp màn hình gửi trợ lý.

**Đọc bảng:**

- Dòng Migration ghi "Thêm 29", có sẵn `20261223100000_tu_kiem` và `20261224100000_mau_khach_tiem_nang`. Nếu trước đó chưa dán tự kiểm thì ghi "Thêm 30".
- Sáu dòng tổng nợ, số đơn, tiền đơn, số lần thu, tiền thu, số khách phải ghi "Bằng nhau". Ba dòng tiền ghi "(không hiện)" để ảnh chụp không lộ số thật; máy vẫn so từng đồng, lệch một đồng là hủy hết.
- Dòng Tự kiểm phải là Đạt. Dòng tồn kho và nợ nhà cung cấp phải là "Đạt / Đạt".

**Hiện chữ đỏ:** tệp đã tự dừng và không đổi gì. Chụp dòng chữ đỏ gửi trợ lý.

| Chữ đỏ có | Nghĩa là |
|---|---|
| `HH86_LEN_KHONG_PHAI_BAN_CHINH` | Mở nhầm project |
| `HH86_LEN_DA_DU` | Đã lên đủ rồi, không cần làm gì |
| `HH86_LEN_SAI_VAI` | Chưa chọn vai `postgres` |
| `HH86_LEN_DANG_BAN` | Có người đang ghi, chờ một phút rồi bấm Run lại |
| `HH86_LEN_TU_KIEM_TRUOC` | Tự kiểm chưa đạt từ trước khi lên. Phải tìm ra nguyên nhân trước |
| Mã khác, hoặc chữ tiếng Anh | Gửi trợ lý xem, chưa làm gì thêm |

"Query too large" cũng là chưa chạy gì.

## Tệp làm gì

Thêm công nợ nhà cung cấp, kho, tự kiểm hai phần đó mỗi đêm, chăm khách (đang tắt), giá thực khi Sửa ghi sai, máy chủ so số người dùng đã thấy trước khi ghi đè, hỏi lại khi ghi trùng cước, và các lỗi máy chủ đã sửa tới 27/12/2026. Dữ liệu đang có giữ nguyên từng dòng, không xóa dòng nào. Kho chưa bật cho sản phẩm nào.

Khác tệp bản thử ở bốn điểm: chỉ nhận mã máy chủ bản chính; sổ phải có đủ 72 migration tới 22/12; tự kiểm phải Đạt cả trước và sau; bảng kết quả không hiện số tiền.

## Quay lại

Không có tệp gỡ, vì gỡ là xóa bảng. Lên rồi mà muốn dừng thì không bật kho cho sản phẩm nào, chăm khách để tắt. App cũ (`9cd7d82`) vẫn ghi được trên máy chủ mới (thử bằng số giả). Muốn về đúng như cũ thì khôi phục từ bản sao lưu, chủ duyệt riêng; những gì ghi sau lúc sao lưu sẽ mất.

## Dựng lại

Tệp do máy dựng từ `len_ban_thu.sql`. Có thêm hoặc sửa migration thì dựng tệp bản thử trước, rồi chạy:

```bash
bash supabase/tests/dan_tay_ban_chinh/chay.sh --ghi
```
