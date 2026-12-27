#!/bin/bash
# Bài thử CỬA THẬT cho Claude (docs/cua-duet.md mục 9) trên CỤM PostgreSQL TẠM: hàm đọc số so với mã app, quyền, công tắc, và Worker cua-claude nối vào máy chủ giả. Dữ liệu giả.
# Không ra mạng, không gọi Supabase. Chạy: bash supabase/tests/cua_claude/chay.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); H="$ROOT/supabase/tests/cua_claude"
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-cua-XXXXXX); STARTED=0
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
for d in cu kho; do $P -c "create database $d template mau"; $P -d $d < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null; done
$P -d kho < "$ROOT/supabase/tests/tu_kiem/du_lieu_kho.sql" >/dev/null
export PGH=$DATA PGPT=$PORT
$P -c "create database nhap template kho"
LOI=0; node "$H/kiem.mjs" || LOI=1; node "$H/don_nhap.mjs" || LOI=1; exit $LOI
