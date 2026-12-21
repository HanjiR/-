#!/bin/bash
# Đối chiếu máy chủ giả với máy chủ thật trên một CỤM PostgreSQL TẠM, BIỆT LẬP (Codex soát ae40cd8..f9b676b, R05–R07, 20/12/2026).
# Dựng: stub Supabase + mọi migration + dữ liệu giả của bộ ngẫu nhiên (chuan_bi.sql); rồi chạy scripts/kiem_may_chu_gia_pg.cjs.
# Chạy: bash scripts/kiem_may_chu_gia_pg.sh            (MCG=<tệp> để thử một bản máy chủ giả khác)
# Rồi chạy scripts/kiem_so_du_gia_pg.cjs: quy tắc ghi tiền chung của máy chủ giả (scripts/so_du_gia.cjs) so với SQL thật.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-mcg-data-XXXXXX)
STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((54000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" hh86_mcg
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d hh86_mcg"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "$ROOT/supabase/tests/ngau_nhien/chuan_bi.sql" >/dev/null
export PG_PSQL="[\"sudo\",\"-u\",\"postgres\",\"psql\",\"-h\",\"$DATA\",\"-p\",\"$PORT\",\"-d\",\"hh86_mcg\"]"
rc=0
node "$ROOT/scripts/kiem_may_chu_gia_pg.cjs" || rc=1
# Quy tắc ghi tiền của máy chủ giả trong các bộ thử trình duyệt (Codex 6731abf..c065b3c lỗi 5). SDG=<tệp> để thử bản quy tắc khác.
node "$ROOT/scripts/kiem_so_du_gia_pg.cjs" || rc=1
exit $rc
