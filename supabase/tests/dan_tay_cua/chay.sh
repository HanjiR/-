#!/bin/bash
# Bài thử các tệp dán đưa cửa cho Claude lên máy chủ (supabase/dan-tay/cua_*.sql) trên CỤM PostgreSQL TẠM, BIỆT LẬP. Dữ liệu giả. Không nối mạng, không gọi Supabase.
# Dựng như bản thử (thiếu 20261221100000, tự cấp quyền cho bảng mới) và như bản chính (đủ, không tự cấp quyền) sau lần lên 27/12/2026.
# "postgres" KHÔNG phải superuser như Supabase, cả tệp gửi trong một lần như SQL Editor.
# Chạy: bash supabase/tests/dan_tay_cua/chay.sh          kiểm tệp trong repo còn khớp migration, rồi thử
#       bash supabase/tests/dan_tay_cua/chay.sh --ghi    dựng lại tệp, rồi thử        HH86_PGBIN=<thư mục bin> để chọn phiên bản PostgreSQL
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-dancua-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; mkdir -m 755 "$DATA/tep"; sudo chown postgres "$DATA"; PORT=$((46000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U supabase_admin -E UTF8 --auth-local=trust --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
A="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U supabase_admin"; P="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U postgres"
ap() { local d=$1 f=$2 b; b=$(basename "$f" .sql); $P -d "$d" < "$f" >/dev/null 2>"$DATA/tep/loi" || { echo "LỖI dựng $d: $b"; tail -3 "$DATA/tep/loi"; exit 2; }
  $A -d "$d" -c "insert into supabase_migrations.schema_migrations (version, name) values ('${b%%_*}', '${b#*_}')"; }
$A -d postgres -c "create role postgres login createrole createdb bypassrls"
for k in thu chinh; do
  $A -d postgres -c "create database nen_$k owner postgres"; $A -d nen_$k < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql"
  $A -d nen_$k -c "grant anon, authenticated, service_role to postgres" -c "alter schema public owner to postgres" -c "grant all on schema auth to postgres" -c "grant all on all tables in schema auth to postgres" \
    -c "create schema supabase_migrations authorization postgres" -c "set role postgres" -c "create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text, created_by text, idempotency_key text unique, rollback text[])"
done
$P -d nen_thu -c "alter default privileges in schema public grant all on tables to anon, authenticated, service_role" -c "alter default privileges in schema public grant execute on functions to anon, authenticated, service_role" -c "alter default privileges in schema public grant all on sequences to anon, authenticated, service_role"
for k in thu chinh; do for f in "$ROOT"/supabase/migrations/*.sql; do v=$(basename "$f" | cut -c1-14)
  [[ "$v" > 20261228470000 || ( $k = thu && $v = 20261221100000 ) ]] || ap nen_$k "$f"; done; done
PGH="$DATA" PGPT="$PORT" GHI="${1:-}" node "$ROOT/supabase/tests/dan_tay_cua/kiem.mjs"
