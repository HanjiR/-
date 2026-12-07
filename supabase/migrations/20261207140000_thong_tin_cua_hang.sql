-- HH86 Food — Thông tin cửa hàng cho Phiếu giao hàng (chủ duyệt 07/12/2026).
-- Thêm 7 cột vào bảng Cài đặt đang có (không tạo bảng mới, sao lưu vẫn 30 bảng):
--   tên cửa hàng, địa chỉ, điện thoại hoặc Zalo, mã số thuế (tùy chọn), ngân hàng (mã ngân hàng 6 số theo chuẩn VietQR,
--   chọn từ danh sách trong app), số tài khoản, tên chủ tài khoản.
-- Tất cả để trống được; trống thì phiếu bỏ phần đó. Quyền giữ như bảng Cài đặt: chỉ chủ sửa; chủ, kế toán, bán hàng đọc.
-- Nhật ký thay đổi: bảng Cài đặt đã có z_audit từ Bước 0. Không sửa dữ liệu cũ, không ghi thông tin thật vào đây.

alter table public.settings
  add column shop_name         text check (shop_name is null or (length(shop_name) between 1 and 120 and btrim(shop_name) = shop_name)),
  add column shop_address      text check (shop_address is null or (length(shop_address) between 1 and 300 and btrim(shop_address) = shop_address)),
  add column shop_phone        text check (shop_phone is null or (length(shop_phone) between 1 and 60 and btrim(shop_phone) = shop_phone)),
  add column shop_tax_code     text check (shop_tax_code is null or shop_tax_code ~ '^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$'),
  add column bank_bin          text check (bank_bin is null or bank_bin ~ '^[0-9]{6}$'),
  add column bank_account_no   text check (bank_account_no is null or bank_account_no ~ '^[0-9A-Za-z]{1,19}$'),
  add column bank_account_name text check (bank_account_name is null or (length(bank_account_name) between 1 and 100 and btrim(bank_account_name) = bank_account_name));

comment on column public.settings.shop_name is 'Tên cửa hàng in ở đầu Phiếu giao hàng. Trống thì không in. Chỉ chủ sửa.';
comment on column public.settings.shop_address is 'Địa chỉ cửa hàng in ở đầu phiếu. Trống thì không in.';
comment on column public.settings.shop_phone is 'Điện thoại hoặc Zalo của cửa hàng in ở đầu phiếu. Trống thì không in.';
comment on column public.settings.shop_tax_code is 'Mã số thuế (tùy chọn): 10 số, 10 số-3 số, hoặc 12 số. Trống thì không in.';
comment on column public.settings.bank_bin is 'Mã ngân hàng 6 số theo chuẩn VietQR, chủ chọn từ danh sách trong app. Dùng tạo mã QR chuyển khoản trên phiếu.';
comment on column public.settings.bank_account_no is 'Số tài khoản nhận chuyển khoản (chữ số, chữ cái, tối đa 19 ký tự). Thiếu ngân hàng hoặc số tài khoản thì phiếu không in phần chuyển khoản.';
comment on column public.settings.bank_account_name is 'Tên chủ tài khoản in dưới mã QR.';

-- Chuẩn hóa trước khi lưu: bỏ khoảng trắng thừa, ô trống thành rỗng (null), số tài khoản bỏ dấu cách và dấu chấm.
-- Báo lỗi bằng mã riêng để app hiện câu dễ hiểu.
create or replace function private.settings_shop_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.shop_name         := nullif(btrim(regexp_replace(coalesce(new.shop_name, ''), '\s+', ' ', 'g')), '');
  new.shop_address      := nullif(btrim(regexp_replace(coalesce(new.shop_address, ''), '\s+', ' ', 'g')), '');
  new.shop_phone        := nullif(btrim(regexp_replace(coalesce(new.shop_phone, ''), '\s+', ' ', 'g')), '');
  new.shop_tax_code     := nullif(regexp_replace(coalesce(new.shop_tax_code, ''), '\s', '', 'g'), '');
  new.bank_bin          := nullif(btrim(coalesce(new.bank_bin, '')), '');
  new.bank_account_no   := nullif(regexp_replace(coalesce(new.bank_account_no, ''), '[\s.]', '', 'g'), '');
  new.bank_account_name := nullif(btrim(regexp_replace(coalesce(new.bank_account_name, ''), '\s+', ' ', 'g')), '');
  if new.shop_tax_code is not null and new.shop_tax_code !~ '^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$' then
    raise exception 'HH86_SHOP_TAX_CODE_INVALID';
  end if;
  if new.bank_bin is not null and new.bank_bin !~ '^[0-9]{6}$' then
    raise exception 'HH86_SHOP_BANK_INVALID';
  end if;
  if new.bank_account_no is not null and new.bank_account_no !~ '^[0-9A-Za-z]{1,19}$' then
    raise exception 'HH86_SHOP_ACCOUNT_INVALID';
  end if;
  if length(new.shop_name) > 120 or length(new.shop_address) > 300 or length(new.shop_phone) > 60 or length(new.bank_account_name) > 100 then
    raise exception 'HH86_SHOP_TOO_LONG';
  end if;
  return new;
end $$;

create trigger c_shop_guard before update on public.settings
  for each row execute function private.settings_shop_guard();
