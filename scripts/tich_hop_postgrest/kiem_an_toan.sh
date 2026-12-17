#!/bin/bash
# Kiểm bài thử tích hợp PostgREST không đụng thứ có sẵn (Codex 3f471f7 mục 3, 17/12/2026).
# Trước khi chạy chay.sh: tạo một CSDL "canh gác" trùng tên cũ (hh86_pgrst, có một bảng đánh dấu) trên cụm PostgreSQL của máy,
# và ghi lại mật khẩu (dạng băm) của mọi vai trò có sẵn. Sau khi chạy: CSDL canh gác phải còn nguyên, không vai trò nào bị đổi
# mật khẩu, không có vai trò hay CSDL mới nào sót lại trên cụm của máy. Chỉ dọn đúng CSDL canh gác do chính bài này tạo.
# Chạy: POSTGREST_BIN=... bash scripts/tich_hop_postgrest/kiem_an_toan.sh
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
Q="sudo -u postgres psql -X -tA -d postgres -c"
if $Q "select 1 from pg_database where datname = 'hh86_pgrst'" | grep -q 1; then echo "DỪNG: đã có CSDL hh86_pgrst, không đụng tới."; exit 2; fi
sudo -u postgres createdb hh86_pgrst && sudo -u postgres psql -X -q -d hh86_pgrst -c "create table canh_gac (x int); insert into canh_gac values (42);"
before_roles=$($Q "select rolname || ':' || coalesce(rolpassword, '') from pg_authid order by 1" | md5sum)
before_dbs=$($Q "select datname from pg_database order by 1")
bash "$DIR/chay.sh" > /tmp/hh86_an_toan.out 2>&1; rc=$?
pass=0; fail=0
ok() { if [ "$2" = 1 ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1"; fi; }
ok "bài thử tích hợp chạy đạt" $([ $rc = 0 ] && echo 1 || echo 0)
ok "CSDL có sẵn trùng tên (hh86_pgrst) còn nguyên, dữ liệu còn" $(sudo -u postgres psql -X -tA -d hh86_pgrst -c "select x from canh_gac" 2>/dev/null | grep -qx 42 && echo 1 || echo 0)
ok "không vai trò có sẵn nào bị đổi mật khẩu, không vai trò mới sót lại" $([ "$before_roles" = "$($Q "select rolname || ':' || coalesce(rolpassword, '') from pg_authid order by 1" | md5sum)" ] && echo 1 || echo 0)
ok "không CSDL mới sót lại trên cụm của máy" $([ "$before_dbs" = "$($Q "select datname from pg_database order by 1")" ] && echo 1 || echo 0)
sudo -u postgres dropdb hh86_pgrst   # chỉ dọn CSDL canh gác do chính bài này tạo
echo "Tích hợp PostgREST không đụng thứ có sẵn: $pass/$((pass+fail)) đạt"
[ $fail = 0 ]
