#!/bin/bash
# Bài thử hai tệp dán tay supabase/dan-tay/tu_kiem_ban_thu.sql và tu_kiem_ban_chinh.sql trên CỤM PostgreSQL TẠM, BIỆT LẬP. Dữ liệu giả. Không nối mạng, không gọi Supabase.
# Giống Supabase: "postgres" KHÔNG phải superuser, cả tệp gửi trong một lần như SQL Editor.
# Chạy: bash supabase/tests/dan_tay/chay.sh      (HH86_PGBIN=<thư mục bin> để chọn phiên bản PostgreSQL khác)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
node "$ROOT/scripts/kiem_dan_tay.mjs"
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-dan-XXXXXX); STARTED=0
SO=""
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA" ${SO:+"$SO"}; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((58000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U supabase_admin --auth-local=trust --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
A="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U supabase_admin"
$A -d postgres -c "create role postgres login createrole createdb bypassrls" -c "create database mau owner postgres"
$A -d mau < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql"
$A -d mau -c "grant anon, authenticated, service_role to postgres" -c "alter schema public owner to postgres" -c "grant all on schema auth to postgres" -c "grant all on all tables in schema auth to postgres" \
  -c "create schema supabase_migrations authorization postgres" -c "set role postgres" -c "alter default privileges in schema public grant all on tables to service_role" \
  -c "alter default privileges in schema public grant execute on functions to anon, authenticated, service_role" \
  -c "create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text, created_by text, idempotency_key text unique, rollback text[])"
P="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U postgres -d mau"
for f in "$ROOT"/supabase/migrations/*.sql; do
  b=$(basename "$f" .sql); [ "$b" = 20261223100000_tu_kiem ] && continue
  # Như hai máy chủ thật lúc chủ dán tệp: có tới 20261224100000, chưa có kho, nhà cung cấp, chăm khách.
  case "$b" in *_ncc*|*_kho_*) continue;; esac; [[ "${b%%_*}" > 20261224100000 ]] && continue
  $P < "$f" >/dev/null 2>"$DATA/loi" || { echo "LỖI dựng: $b"; tail -3 "$DATA/loi"; exit 2; }
  $P -c "insert into supabase_migrations.schema_migrations (version, name) values ('${b%%_*}', '${b#*_}')"
done
# "trong": giống bản chính lúc chưa nhập, chỉ có một tài khoản chủ. "so": nhập sổ GIẢ bằng bộ nhập sổ thật, vai postgres như SQL Editor.
$A -d postgres -c "create database trong template mau owner postgres"
$A -d trong -c "insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'); insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner');"
$A -d postgres -c "create database so template trong owner postgres"
SO=$(mktemp -d /tmp/hh86-dan-so-XXXXXX); chmod 755 "$SO"
pushd "$SO" >/dev/null
echo 'ma_nhom,ten,so_ngay_no,chu_ky_ngay
nha_hang,Nhà hàng,7,7' > App_NhomKhach.csv
echo "ma_kh,ten,ma_nhom,sdt,so_ngay_no,thu_them_phan_tram
KH-A,Quán O'Mẫu,nha_hang,,,0" > App_KhachHang.csv
echo 'sku,ten,don_vi,gia_von_mac_dinh
CM-1,Chả mực (giả),kg,50000' > App_SanPham.csv
echo 'ma_no,ma_kh,so_tien,ngay_phat_sinh,han_tra,nguon_bang_chung,ghi_chu_bang_chung,ghi_chu
N1,KH-A,300000,01/11/2026,10/11/2026,zalo,giả,' > App_NoDauKy.csv
echo 'ma_don,ma_kh,ngay_dat,ngay_giao,trang_thai,sku,so_luong,don_gia,gia_von,thu_them_phan_tram,chiet_khau_don,han_tra,cuoc_hh86_chiu,lo_hang,ghi_chu,nguon
D1,KH-A,,21/11/2026,da_giao,CM-1,"2,5",100000,60000,"4,5",,,,Lô 60,,G1
D2,KH-A,,25/11/2026,da_giao,CM-1,29,100000,50000,0,,,,,,G2' > App_DonHang.csv
echo 'ma_thu,loai,ngay,ma_kh,so_tien,hinh_thuc,ma_don,ma_coc,chung_tu,ghi_chu,nguon
T1,thu,22/11/2026,KH-A,400000,chuyen_khoan,,,,,G3
T2,thu,26/11/2026,KH-A,100000,tien_mat,D2,,,,G4
C1,coc,26/11/2026,KH-A,70000,tien_mat,,,,,G5' > App_ThuTien.csv
# nợ = 300.000 + 261.250 + 2.900.000 − 500.000 = 2.961.250
echo '{"den_ngay":"26/11/2026","tien_hang":3150000,"gia_von":1600000,"lai_gop":1550000,"phai_thu":2961250,"phai_thu_gom_no_dau_ky":true,"da_thu":500000,"coc_con":70000,"tra_truoc":0,"sai_so":0}' > "$SO/pt.json"
popd >/dev/null
node "$ROOT/supabase/nhap-so/nhap_so.mjs" sql --vao "$SO" --bat-dau-so 20/11/2026 --ptkd "$SO/pt.json" --that --ra "$SO/nhap.sql" >/dev/null
sudo -u postgres psql -X -q -At -h "$DATA" -p "$PORT" -v ON_ERROR_STOP=1 -U postgres -d so < "$SO/nhap.sql" >/dev/null 2>"$DATA/loi" || { echo "LỖI nhập sổ giả"; tail -3 "$DATA/loi"; exit 2; }
$A -d mau < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả"; exit 2; }
KQ=0
for ban in thu chinh; do HH86_DAN=$ban PGH="$DATA" PGPT="$PORT" node "$ROOT/supabase/tests/dan_tay/kiem.mjs" || KQ=1; done
exit $KQ
