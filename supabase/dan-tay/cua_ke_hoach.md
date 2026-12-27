# Mở cửa cho kênh PTKD đọc số

Hai tệp: `cua_ke_hoach_ban_thu.sql` và `cua_ke_hoach_ban_chinh.sql`.

**Bản thử: đã dán (27/12/2026). Bản chính: nay dùng một tệp gộp `cua_tat_ca_ban_chinh.sql`, làm theo `cua_tat_ca.md`, không dán tệp bản chính ở đây nữa.** Làm trọn ở bản thử trước, anh xem ổn rồi mới sang bản chính. Mỗi bước anh duyệt riêng.

**Tệp làm gì:** thêm vai trò "trợ lý kế hoạch", công tắc (đang **tắt**), nhật ký gọi và hàm đọc số. Đơn, tiền, nợ, kho giữ nguyên. Dán xong cửa vẫn đóng.

## Bước 1. Xem trước (chỉ đọc)

Mở Supabase, chọn đúng project, vào **SQL Editor**, mở một tab mới còn trống. Dán câu này, bấm **Run**:

```sql
select count(*) filter (where version <= '20261228470000') as "Đã có",
  count(*) filter (where version > '20261228470000') as "Mới hơn"
from supabase_migrations.schema_migrations;
```

- Bản thử (`dvqauolygeecxtdzzcqy`): phải ra **102, 0**.
- Bản chính (HH86 chính thức, `gxzivzfmajnqfpwasiuf`): phải ra **103, 0**.

Khác vậy thì chưa dán, chụp gửi trợ lý.

## Bước 2. Dán tệp SQL

1. Sao lưu máy chủ đó trước. Lúc dán, không ai đang ghi trên app.
2. Chép **nguyên** tệp của đúng máy chủ, dán vào tab mới, vai để là `postgres`, bấm **Run** một lần. Supabase hỏi lại thì đồng ý.
3. Hiện bảng 11 dòng, dòng đầu ghi **ĐÃ LÊN ĐỦ** là xong. Chụp gửi trợ lý.

**Đọc bảng:** dòng Migration ghi "Thêm 1". Sáu dòng tổng ghi "Bằng nhau". Dòng tồn kho và nợ nhà cung cấp ghi "Đạt / Đạt". Dòng Tự kiểm ở bản chính phải là Đạt; ở bản thử ghi "Không kiểm được" là đúng dự kiến. Bản chính không hiện số tiền trong bảng.

**Hiện chữ đỏ:** tệp đã tự dừng và không đổi gì. Chụp dòng chữ đỏ gửi trợ lý. Riêng `HH86_LEN_DANG_BAN` là đang có người dùng app: chờ một phút rồi bấm Run lại.

## Bước 3. Tạo tài khoản cho kênh PTKD

Mỗi máy chủ một tài khoản riêng, mật khẩu khác nhau.

1. Supabase → **Authentication** → **Users** → **Add user** → **Create new user**. Dùng một email riêng, **không phải email của anh**. Mật khẩu 40 chữ và số, lấy từ app mật khẩu. Đánh dấu **Auto Confirm User**.
2. Vào SQL Editor, dán câu dưới, thay `DIEN_EMAIL_O_DAY` bằng email vừa tạo, bấm **Run**. Chỉ điền email, không điền mật khẩu.

```sql
do $$
declare v_email text := lower(btrim('DIEN_EMAIL_O_DAY')); v_role text := 'assistant_plan'; v_id uuid; v_cu text;
begin
  if v_role not in ('assistant_plan', 'assistant') then raise exception 'Câu này chỉ gán được vai trò trợ lý. Chưa đổi gì.'; end if;
  select u.id into v_id from auth.users u where lower(u.email) = v_email;
  if v_id is null then raise exception 'Trong Supabase chưa thấy tài khoản có email này. Chưa đổi gì.'; end if;
  select p.role into v_cu from public.profiles p where p.id = v_id;
  if v_cu is not null then raise exception 'Tài khoản này đã có vai trò %. Chưa đổi gì.', v_cu; end if;
  insert into public.profiles (id, full_name, role) values (v_id, case v_role when 'assistant_plan' then 'Trợ lý kế hoạch (Claude)' else 'Trợ lý chăm khách (Claude)' end, v_role);
end $$;
select full_name as "Tên", role as "Vai trò", is_active as "Đang dùng" from public.profiles where role in ('assistant_plan', 'assistant') order by created_at desc limit 1;
```

Phải hiện `assistant_plan`. Tài khoản này không mở được app, không đọc được bảng nào, chỉ gọi được cửa đọc số.

## Bước 4. App mới, Worker, bộ nối

1. Trợ lý đưa app mới lên (có công tắc và nhật ký), rồi đưa Worker của cửa lên. Hai việc duyệt riêng.
2. Anh dán khóa vào Cloudflare và thêm bộ nối trong Claude: làm theo `cua-claude/README.md`.
3. Anh bật công tắc: **Hôm nay → Cài đặt → Cho kênh kế hoạch kinh doanh đọc số**.

App đang chạy vẫn dùng bình thường sau bước 2, chưa cần app mới.

## Dừng hoặc quay lại

Tắt công tắc trong app: từ lần gọi kế tiếp cửa không trả số nào. Không có tệp gỡ, vì gỡ là xóa nhật ký.

## Dựng lại

Tệp do máy dựng. Sửa migration thì chạy `bash supabase/tests/dan_tay_cua/chay.sh --ghi`.
