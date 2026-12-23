#!/bin/bash
# Bài thử tệp dán tay supabase/dan-tay/tu_kiem_ban_thu.sql trên CỤM PostgreSQL TẠM, BIỆT LẬP. Dữ liệu giả. Không nối mạng, không gọi Supabase.
# Giống Supabase: "postgres" KHÔNG phải superuser, cả tệp gửi trong một lần như SQL Editor.
# Chạy: bash supabase/tests/dan_tay/chay.sh      (HH86_PGBIN=<thư mục bin> để chọn phiên bản PostgreSQL khác)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
node "$ROOT/scripts/kiem_dan_tay.mjs"
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-dan-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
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
  $P < "$f" >/dev/null 2>"$DATA/loi" || { echo "LỖI dựng: $b"; tail -3 "$DATA/loi"; exit 2; }
  $P -c "insert into supabase_migrations.schema_migrations (version, name) values ('${b%%_*}', '${b#*_}')"
done
$A -d mau < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả"; exit 2; }
PGH="$DATA" PGPT="$PORT" node "$ROOT/supabase/tests/dan_tay/kiem.mjs"
