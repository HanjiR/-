#!/bin/bash
# ĐO TẢI LỚN (30/12/2026): app THẬT, hàm SQL THẬT, số GIẢ, cụm PostgreSQL TẠM, biệt lập, không nối mạng, xong thì xóa. Kết quả: docs/do-tai-lon.md.
# Chạy: bash scripts/do_tai_lon.sh 1000 150        <số đơn> <số khách có mua>      KQ=<tệp ghi kết quả JSON>   HH86_APP=<thư mục app khác>
# Đây là bài ĐO, không phải bài đạt/trượt; riêng tổng tiền trên màn lệch PostgreSQL thì thoát mã 1.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); DON=${1:-1000}; KHACH=${2:-150}
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
if [ -n "${CUM:-}" ]; then read -r DATA PORT <<< "$CUM"   # đo lại trên cụm đã dựng sẵn bằng GIU=1
  export PG_PSQL="[\"sudo\",\"-u\",\"postgres\",\"psql\",\"-h\",\"$DATA\",\"-p\",\"$PORT\",\"-d\",\"postgres\"]" DON KHACH; exec node "$ROOT/scripts/do_tai_lon.cjs"; fi
DATA=$(mktemp -d /tmp/hh86-tai-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"; PORT=$((45000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres -E UTF8 --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off -c shared_buffers=256MB" start >/dev/null
STARTED=1
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d postgres -v ON_ERROR_STOP=1"
$P < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P < "$f" >/dev/null 2>"$DATA/loi" || { echo "LỖI dựng: $(basename "$f")"; tail -3 "$DATA/loi"; exit 2; }; done
T0=$(date +%s); $P -v don="$DON" -v khach="$KHACH" -v ngay=30 < "$ROOT/scripts/do_tai_lon/du_lieu.sql" >/dev/null; echo "Nạp $DON đơn giả: $(( $(date +%s) - T0 )) giây"
[ -n "${GIU:-}" ] && { echo "$DATA $PORT"; trap - EXIT; exit 0; }
export PG_PSQL="[\"sudo\",\"-u\",\"postgres\",\"psql\",\"-h\",\"$DATA\",\"-p\",\"$PORT\",\"-d\",\"postgres\"]" DON KHACH
node "$ROOT/scripts/do_tai_lon.cjs"
