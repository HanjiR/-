#!/bin/bash
# Bài thử tệp dán tay supabase/dan-tay/o_mau_khach_ban_chinh.sql trên CỤM PostgreSQL TẠM, BIỆT LẬP. Dữ liệu giả. Không nối mạng, không gọi Supabase.
# Dựng tới đúng các migration bản chính: mọi migration tới 20261222600000 (72), cộng tự kiểm 20261223100000 (73).
# "postgres" KHÔNG phải superuser như Supabase, cả tệp gửi trong một lần như SQL Editor.
# Tự kiểm, bộ dữ liệu giả của nó và sao_luu.py lấy từ cây làm việc; chưa có thì lấy từ nhánh HH86_NHANH_TU_KIEM (mặc định origin/claude/eloquent-hamilton-aedpf3).
# Chạy: bash supabase/tests/dan_tay_o_mau/chay.sh      (HH86_PGBIN=<thư mục bin> để chọn phiên bản PostgreSQL khác)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); NHANH=${HH86_NHANH_TU_KIEM:-origin/claude/eloquent-hamilton-aedpf3}
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-mau-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; mkdir -m 755 "$DATA/tep"
lay() { if git -C "$ROOT" cat-file -e "$NHANH:$1" 2>/dev/null; then git -C "$ROOT" show "$NHANH:$1" > "$DATA/tep/$2"; elif [ -f "$ROOT/$1" ]; then cp "$ROOT/$1" "$DATA/tep/$2"; else echo "LỖI: không thấy $1"; exit 2; fi; }
if [ -f "$ROOT/supabase/migrations/20261223100000_tu_kiem.sql" ]; then NHANH=HEAD; fi
lay supabase/migrations/20261223100000_tu_kiem.sql tu_kiem.sql; lay supabase/tests/tu_kiem/du_lieu.sql du_lieu.sql; lay supabase/sao-luu/sao_luu.py sao_luu.py
sudo chown postgres "$DATA"; PORT=$((58000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U supabase_admin --auth-local=trust --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
A="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U supabase_admin"
$A -d postgres -c "create role postgres login createrole createdb bypassrls" -c "create database trong owner postgres"
$A -d trong < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql"
$A -d trong -c "grant anon, authenticated, service_role to postgres" -c "alter schema public owner to postgres" -c "grant all on schema auth to postgres" -c "grant all on all tables in schema auth to postgres" \
  -c "create schema supabase_migrations authorization postgres" -c "set role postgres" -c "alter default privileges in schema public grant all on tables to service_role" \
  -c "alter default privileges in schema public grant execute on functions to anon, authenticated, service_role" \
  -c "create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text, created_by text, idempotency_key text unique, rollback text[])"
P="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1 -U postgres -d trong"
ap() { $P < "$1" >/dev/null 2>"$DATA/tep/loi" || { echo "LỖI dựng: $2"; tail -3 "$DATA/tep/loi"; exit 2; }; $P -c "insert into supabase_migrations.schema_migrations (version, name) values ('${2%%_*}', '${2#*_}')"; }
for f in "$ROOT"/supabase/migrations/*.sql; do b=$(basename "$f" .sql); [[ "${b%%_*}" > 20261222600000 ]] || ap "$f" "$b"; done
$A -d postgres -c "create database trong72 template trong owner postgres"
ap "$DATA/tep/tu_kiem.sql" 20261223100000_tu_kiem
# "trong": chưa có khách. "mau": bộ dữ liệu giả của bài thử tự kiểm (khách, đơn, thu tiền, cọc, nợ đầu kỳ, chi phí).
$A -d postgres -c "create database mau template trong owner postgres"
$A -d mau < "$DATA/tep/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả"; exit 2; }
PGH="$DATA" PGPT="$PORT" TEP_PHU="$DATA/tep" node "$ROOT/supabase/tests/dan_tay_o_mau/kiem.mjs"
