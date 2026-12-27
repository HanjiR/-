#!/bin/bash
# Bài thử tệp dán tay supabase/dan-tay/len_ban_chinh.sql trên CỤM PostgreSQL TẠM, BIỆT LẬP. Dữ liệu giả. Không nối mạng, không gọi Supabase.
# Dựng như bản chính theo docs/plan.md: đủ 72 migration tới 20261222600000 (có cả 20261221100000), tự kiểm 20261223100000, ô màu 20261224100000; "Automatically expose new tables" TẮT
# (bảng mới không tự cấp quyền cho ai). plan.md có chỗ còn ghi tự kiểm "chờ dán", nên thử cả khi chưa có. "postgres" KHÔNG phải superuser, cả tệp gửi trong một lần như SQL Editor.
# Chạy: bash supabase/tests/dan_tay_ban_chinh/chay.sh          kiểm tệp trong repo còn khớp, rồi thử
#       bash supabase/tests/dan_tay_ban_chinh/chay.sh --ghi    dựng lại tệp từ len_ban_thu.sql, rồi thử        HH86_PGBIN=<thư mục bin> để chọn phiên bản PostgreSQL
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-chinh-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; mkdir -m 755 "$DATA/tep" "$DATA/so"; sudo chown postgres "$DATA"; PORT=$((47000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U supabase_admin -E UTF8 --auth-local=trust --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
A="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U supabase_admin"
P="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U postgres"
ap() { local d=$1 f=$2 b; b=$(basename "$f" .sql); $P -d "$d" < "$f" >/dev/null 2>"$DATA/tep/loi" || { echo "LỖI dựng $d: $b"; tail -3 "$DATA/tep/loi"; exit 2; }
  $A -d "$d" -c "insert into supabase_migrations.schema_migrations (version, name) values ('${b%%_*}', '${b#*_}')"; }
nhan() { $A -d postgres -c "create database $2 template $1 owner postgres"; }
M="$ROOT/supabase/migrations"
$A -d postgres -c "create role postgres login createrole createdb bypassrls"
# nen_kin: như bản chính (không tự cấp quyền). nen_mo: đối chứng, tự cấp hết quyền cho bảng, hàm, số tự tăng mới.
for k in kin mo; do
  $A -d postgres -c "create database nen_$k owner postgres"; $A -d nen_$k < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql"
  $A -d nen_$k -c "grant anon, authenticated, service_role to postgres" -c "alter schema public owner to postgres" -c "grant all on schema auth to postgres" -c "grant all on all tables in schema auth to postgres" \
    -c "create schema supabase_migrations authorization postgres" -c "set role postgres" -c "create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text, created_by text, idempotency_key text unique, rollback text[])"
done
$P -d nen_mo -c "alter default privileges in schema public grant all on tables to anon, authenticated, service_role" -c "alter default privileges in schema public grant execute on functions to anon, authenticated, service_role" -c "alter default privileges in schema public grant all on sequences to anon, authenticated, service_role"
for k in kin mo; do
  for f in "$M"/*.sql; do b=$(basename "$f"); [[ "${b%%_*}" > 20261222600000 ]] || ap nen_$k "$f"; done
  nhan nen_$k chuan_$k; for f in "$M"/*.sql; do b=$(basename "$f"); [[ "${b%%_*}" > 20261222600000 ]] && ap chuan_$k "$f"; done
done
nhan nen_kin thieu_tu_kiem; ap thieu_tu_kiem "$M"/20261224100000_*.sql
for k in kin mo; do ap nen_$k "$M"/20261223100000_*.sql; ap nen_$k "$M"/20261224100000_*.sql; done
for d in kin mo; do nhan nen_$d mau_$d; $A -d mau_$d < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả"; exit 2; }; done
$A -d thieu_tu_kiem < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả"; exit 2; }
# "so": như bản chính sau khi nhập sổ, bằng bộ nhập sổ thật, sổ GIẢ, một tài khoản chủ.
nhan nen_kin so
$A -d so -c "insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'); insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner');"
pushd "$DATA/so" >/dev/null
printf 'ma_nhom,ten,so_ngay_no,chu_ky_ngay\nnha_hang,Nhà hàng,7,7\n' > App_NhomKhach.csv
printf "ma_kh,ten,ma_nhom,sdt,so_ngay_no,thu_them_phan_tram\nKH-A,Quán O'Mẫu,nha_hang,,,0\n" > App_KhachHang.csv
printf 'sku,ten,don_vi,gia_von_mac_dinh\nCM-1,Chả mực (giả),kg,50000\n' > App_SanPham.csv
printf 'ma_no,ma_kh,so_tien,ngay_phat_sinh,han_tra,nguon_bang_chung,ghi_chu_bang_chung,ghi_chu\nN1,KH-A,300000,01/11/2026,10/11/2026,zalo,giả,\n' > App_NoDauKy.csv
printf 'ma_don,ma_kh,ngay_dat,ngay_giao,trang_thai,sku,so_luong,don_gia,gia_von,thu_them_phan_tram,chiet_khau_don,han_tra,cuoc_hh86_chiu,lo_hang,ghi_chu,nguon\nD1,KH-A,,21/11/2026,da_giao,CM-1,"2,5",100000,60000,"4,5",,,,Lô 60,,G1\nD2,KH-A,,25/11/2026,da_giao,CM-1,29,100000,50000,0,,,,,,G2\n' > App_DonHang.csv
printf 'ma_thu,loai,ngay,ma_kh,so_tien,hinh_thuc,ma_don,ma_coc,chung_tu,ghi_chu,nguon\nT1,thu,22/11/2026,KH-A,400000,chuyen_khoan,,,,,G3\nT2,thu,26/11/2026,KH-A,100000,tien_mat,D2,,,,G4\nC1,coc,26/11/2026,KH-A,70000,tien_mat,,,,,G5\n' > App_ThuTien.csv
echo '{"den_ngay":"26/11/2026","tien_hang":3150000,"gia_von":1600000,"lai_gop":1550000,"phai_thu":2961250,"phai_thu_gom_no_dau_ky":true,"da_thu":500000,"coc_con":70000,"tra_truoc":0,"sai_so":0}' > pt.json
popd >/dev/null
node "$ROOT/supabase/nhap-so/nhap_so.mjs" sql --vao "$DATA/so" --bat-dau-so 20/11/2026 --ptkd "$DATA/so/pt.json" --that --ra "$DATA/so/nhap.sql" >/dev/null
$P -d so < "$DATA/so/nhap.sql" >/dev/null 2>"$DATA/tep/loi" || { echo "LỖI nhập sổ giả"; tail -3 "$DATA/tep/loi"; exit 2; }
PGH="$DATA" PGPT="$PORT" GHI="${1:-}" node "$ROOT/supabase/tests/dan_tay_ban_chinh/kiem.mjs"
