# Mở đường gửi đơn nháp cho hai kênh: PTKD và check-hh86-app

Hai tệp: `cua_don_nhap_ban_thu.sql` và `cua_don_nhap_ban_chinh.sql`.

**Bản thử: đã dán (27/12/2026). Bản chính: nay dùng một tệp gộp `cua_tat_ca_ban_chinh.sql`, làm theo `cua_tat_ca.md`, không dán tệp bản chính ở đây nữa.** Chỉ dán sau khi cửa đọc số (`cua_ke_hoach.md`) đã lên cùng máy chủ đó. Làm trọn ở bản thử trước. Mỗi bước anh duyệt riêng.

**Tệp làm gì:** thêm chỗ giữ đơn nháp, một công tắc riêng (đang **tắt**) và các hàm tra mã, gửi nháp, xem nháp, xem thông báo "Agent đã ghi". Đơn, tiền, nợ, kho đang có giữ nguyên. Cửa đọc số đang bật thì vẫn chạy, còn đơn nháp vẫn đóng.

## Bước 1. Xem trước (chỉ đọc)

SQL Editor, tab mới, dán câu này, bấm **Run**:

```sql
select count(*) filter (where version <= '20261229100000') as "Đã có",
  count(*) filter (where version > '20261229100000') as "Mới hơn"
from supabase_migrations.schema_migrations;
```

- Bản thử (`dvqauolygeecxtdzzcqy`): phải ra **103, 0**.
- Bản chính (HH86 chính thức, `gxzivzfmajnqfpwasiuf`): phải ra **104, 0**.

Khác vậy thì chưa dán, chụp gửi trợ lý.

## Bước 2. Dán tệp SQL

1. Sao lưu máy chủ đó trước. Lúc dán, không ai đang ghi trên app.
2. Chép **nguyên** tệp của đúng máy chủ, dán vào tab mới, vai `postgres`, bấm **Run** một lần. Supabase hỏi lại thì đồng ý.
3. Hiện bảng 11 dòng, dòng đầu ghi **ĐÃ LÊN ĐỦ** là xong. Dòng Migration ghi "Thêm 1". Chụp gửi trợ lý.

Chữ đỏ nghĩa là tệp đã tự dừng, không đổi gì: chụp gửi trợ lý.

## Bước 3. App, cửa, công tắc

Kênh PTKD dùng lại tài khoản và khóa đang có. Kênh check-hh86-app cần tài khoản và khóa riêng (bước 4).

1. Trợ lý đưa app mới lên, rồi Worker mới. Hai việc duyệt riêng.
2. Anh vào Cloudflare → Worker của cửa → Settings → Variables and Secrets, thêm biến loại **Text**: tên `DON_NHAP`, giá trị `bat`.
3. Trong app: **Hôm nay → Cài đặt → Cho Agent gửi đơn nháp**, bấm Bật.
4. Thử ở bản thử: nói với kênh PTKD một đơn. App, màn Hôm nay phải hiện nháp; mục **Agent đã ghi** báo mới; bấm **Duyệt** thì mở màn Nhập đơn đã điền sẵn; bấm **Lưu đơn** mới có đơn.

## Bước 4. Kênh check-hh86-app (làm lúc nào cũng được, bỏ qua thì kênh này đóng)

1. Supabase → **Authentication** → **Users** → tạo một người dùng mới, email riêng, mật khẩu 40 chữ và số, đánh dấu **Auto Confirm User**.
2. SQL Editor, dán câu dưới, thay `DIEN_EMAIL_O_DAY` bằng email vừa tạo. Chỉ điền email, không điền mật khẩu.

```sql
do $$
declare v_email text := lower(btrim('DIEN_EMAIL_O_DAY')); v_id uuid; v_cu text;
begin
  select u.id into v_id from auth.users u where lower(u.email) = v_email;
  if v_id is null then raise exception 'Trong Supabase chưa thấy tài khoản có email này. Chưa đổi gì.'; end if;
  select p.role into v_cu from public.profiles p where p.id = v_id;
  if v_cu is not null then raise exception 'Tài khoản này đã có vai trò %. Chưa đổi gì.', v_cu; end if;
  insert into public.profiles (id, full_name, role) values (v_id, 'Trợ lý check-hh86-app (Claude)', 'assistant_check');
end $$;
select full_name as "Tên", role as "Vai trò", is_active as "Đang dùng" from public.profiles where role = 'assistant_check' order by created_at desc limit 1;
```

3. Cloudflare, cùng Worker, thêm ba giá trị loại **Secret**: `KHOA_KIEM_APP` (khóa mới, 40 chữ và số, không trùng khóa khác), `EMAIL_KIEM_APP`, `MAT_KHAU_KIEM_APP`.
4. Trong Claude thêm bộ nối riêng, địa chỉ `…/kiem-app/mcp`, dán khóa của kênh này.

**Cần biết:** cửa nhận ra kênh qua khóa, không biết anh đang ở cuộc chat nào. Anh chỉ bật mỗi bộ nối trong đúng kênh của nó.

## Dừng hoặc quay lại

Tắt công tắc đơn nháp trong app: từ lần gọi kế tiếp cửa không nhận nháp, đọc số vẫn chạy. Nháp đang chờ vẫn duyệt hoặc bỏ được. Không có tệp gỡ, vì gỡ là xóa dữ liệu.

## Dựng lại

Sửa migration thì chạy `bash supabase/tests/dan_tay_cua/chay.sh --ghi`.
