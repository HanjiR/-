#!/bin/bash
# Bài thử trình duyệt màn Nhà cung cấp và dòng "Trả NCC" ở đối chiếu tuần (N3, 22/12/2026): app THẬT, hàm SQL THẬT trên một CỤM PostgreSQL
# TẠM, BIỆT LẬP (không nối mạng, xong thì xóa). Mọi tên, số tiền là dữ liệu giả. Nội dung: scripts/thu_trinh_duyet_ncc.cjs.
# Chạy: bash scripts/thu_trinh_duyet_ncc.sh       (ANH=<thư mục> để chụp ảnh; HH86_APP=<thư mục app> để thử bản app khác)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-ncc-data-XXXXXX)
STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((53000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" hh86_ncc
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d hh86_ncc"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
export PG_PSQL="[\"sudo\",\"-u\",\"postgres\",\"psql\",\"-h\",\"$DATA\",\"-p\",\"$PORT\",\"-d\",\"hh86_ncc\"]"
node "$ROOT/scripts/${BAI:-thu_trinh_duyet_ncc}.cjs"   # BAI: bài khác dùng chung cụm tạm này (hai_may)
