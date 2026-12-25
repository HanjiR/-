#!/bin/bash
# Bài thử phần chăm khách (docs/cua-duet.md mục 8) trên CỤM PostgreSQL TẠM. Dữ liệu giả. Không nối mạng, không gọi Supabase.
# Chạy: bash supabase/tests/cham_khach/chay.sh [loc]    (loc = chỉ bộ lọc; HH86_PGBIN=<thư mục bin> để chọn phiên bản PostgreSQL)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); H="$ROOT/supabase/tests/cham_khach"
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-cs-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"; PORT=$((57000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=trust --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
P="sudo -u postgres psql -X -q -At -h $DATA -p $PORT -v ON_ERROR_STOP=1"
$P -c "create database mau"
$P -d mau < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do $P -d mau < "$f" >/dev/null 2>&1 || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -c "create database mc template mau"; $P -d mc < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null
$P -c "create database loc template mau"; $P -d loc < "$H/du_lieu_ten.sql"
export PGH=$DATA PGPT=$PORT
KQ=0; pids=()
PGDB=loc node "$H/loc.mjs" & pids+=($!)
PGDB=loc node "$H/loc.mjs" cau_gia_2.txt & pids+=($!)
PGDB=loc node "$H/loc.mjs" cau_gia_3.txt & pids+=($!)
PGDB=loc node "$H/loc.mjs" cau_gia_4.txt & pids+=($!)
[ "${1:-}" = loc ] || { PGDB=mc node "$H/may_chu.mjs" & pids+=($!); }
for p in "${pids[@]}"; do wait "$p" || KQ=1; done
exit $KQ
