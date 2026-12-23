#!/bin/bash
# Bài thử hàm tự kiểm mỗi đêm public.hh86_tu_kiem() (23/12/2026) trên CỤM PostgreSQL TẠM, BIỆT LẬP. Mọi tên, số tiền là giả. Không nối mạng.
# Chạy: bash supabase/tests/tu_kiem/chay.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-tukiem-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((57000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" goc
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d goc -v ON_ERROR_STOP=1"
$P < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
# HH86_TK_SQL=<file.sql>: chỉ để đối chứng, dựng hàm tự kiểm bản cũ thay cho bản trong thư mục migrations.
for f in "$ROOT"/supabase/migrations/*.sql; do case "$f" in *_tu_kiem.sql) f=${HH86_TK_SQL:-$f};; esac; $P < "$f" >/dev/null 2>&1 || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P < "$ROOT/supabase/tests/tu_kiem/du_lieu.sql" >/dev/null || { echo "LỖI nạp dữ liệu giả"; exit 2; }
PGH="$DATA" PGPT="$PORT" node "$ROOT/supabase/tests/tu_kiem/kiem.mjs"
