#!/bin/bash
# Bài thử tệp dán tay supabase/dan-tay/len_ban_thu.sql trên CỤM PostgreSQL TẠM, BIỆT LẬP. Dữ liệu giả. Không nối mạng, không gọi Supabase.
# Dựng như bản thử theo sổ trong docs/plan.md: mọi migration tới 20261222600000 TRỪ 20261221100000 (chủ để sau), cộng tự kiểm 20261223100000; ô màu 20261224100000 thử cả hai trường hợp.
# "postgres" KHÔNG phải superuser như Supabase, cả tệp gửi trong một lần như SQL Editor.
# Chạy: bash supabase/tests/dan_tay_ban_thu/chay.sh          kiểm tệp trong repo còn khớp migration, rồi thử
#       bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi    dựng lại tệp (khi có thêm migration), rồi thử        HH86_PGBIN=<thư mục bin> để chọn phiên bản PostgreSQL
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-len-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; mkdir -m 755 "$DATA/tep"; sudo chown postgres "$DATA"; PORT=$((58000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U supabase_admin -E UTF8 --auth-local=trust --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
A="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U supabase_admin"
$A -d postgres -c "create role postgres login createrole createdb bypassrls" -c "create database trong owner postgres"
$A -d trong < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql"
# Như Supabase thật: bảng, hàm, số tự tăng mới tự cấp hết cho anon và authenticated; migration phải tự thu hồi.
$A -d trong -c "grant anon, authenticated, service_role to postgres" -c "alter schema public owner to postgres" -c "grant all on schema auth to postgres" -c "grant all on all tables in schema auth to postgres" \
  -c "create schema supabase_migrations authorization postgres" -c "set role postgres" -c "alter default privileges in schema public grant all on tables to anon, authenticated, service_role" \
  -c "alter default privileges in schema public grant execute on functions to anon, authenticated, service_role" -c "alter default privileges in schema public grant all on sequences to anon, authenticated, service_role" \
  -c "create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text, created_by text, idempotency_key text unique, rollback text[])"
$A -d postgres -c "create database chuan template trong owner postgres"
ap() { local d=$1 f=$2 b; b=$(basename "$f" .sql); sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U postgres -d "$d" < "$f" >/dev/null 2>"$DATA/tep/loi" || { echo "LỖI dựng $d: $b"; tail -3 "$DATA/tep/loi"; exit 2; }
  $A -d "$d" -c "insert into supabase_migrations.schema_migrations (version, name) values ('${b%%_*}', '${b#*_}')"; }
for f in "$ROOT"/supabase/migrations/*.sql; do b=$(basename "$f" .sql); [[ "${b%%_*}" > 20261222600000 || "${b%%_*}" = 20261221100000 ]] || ap trong "$f"; done
$A -d postgres -c "create database thieu_tu_kiem template trong owner postgres"
ap trong "$ROOT"/supabase/migrations/20261223100000_tu_kiem.sql
$A -d postgres -c "create database mau template trong owner postgres"
$A -d mau < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả"; exit 2; }
$A -d postgres -c "create database nen_do template thieu_tu_kiem owner postgres"
$A -d nen_do < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả để đo"; exit 2; }
for f in "$ROOT"/supabase/migrations/*.sql; do [[ $f == */20261221100000_* || "$(basename "$f" | cut -c1-14)" > 20261228470000 ]] || ap chuan "$f"; done   # tệp này dừng ở DEN (tao.mjs)
PGH="$DATA" PGPT="$PORT" GHI="${1:-}" node "$ROOT/supabase/tests/dan_tay_ban_thu/kiem.mjs"
