#!/bin/bash
# Bài thử hàm tự kiểm mỗi đêm public.hh86_tu_kiem() (23/12/2026) trên CỤM PostgreSQL TẠM, BIỆT LẬP. Mọi tên, số tiền là giả. Không nối mạng.
# Chạy: bash supabase/tests/tu_kiem/chay.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-tukiem-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((57000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
M="$ROOT/supabase/migrations"; TD="$ROOT/supabase/tests/tu_kiem"
chay() { sudo -u postgres psql -X -q -h "$DATA" -p "$PORT" -d "$1" -v ON_ERROR_STOP=1; }
# HH86_TK_SQL=<file.sql>: chỉ để đối chứng, dựng hàm tự kiểm bản cũ thay cho bản trong thư mục migrations.
# HH86_TK_BO_GIA_THUC=1: chỉ để đối chứng, bỏ 20261225300000, 20261228100000, 20261228460000 (tự kiểm còn tính theo công thức cũ của Sửa ghi sai).
ap() { local d=$1 f; shift; for f in "$@"; do
  case "$f" in *_tu_kiem.sql) f=${HH86_TK_SQL:-$f};; *_tu_kiem_gia_thuc.sql|*_tu_kiem_chuyen_kg.sql|*_tu_kiem_chuyen_kg_kem.sql) [ -n "${HH86_TK_BO_GIA_THUC:-}" ] && continue;; esac
  chay "$d" < "$f" >/dev/null 2>&1 || { echo "LỖI dựng $d: $(basename "$f")"; exit 2; }; done; }
nap() { chay "$1" < "$TD/$2" >/dev/null || { echo "LỖI nạp $2"; exit 2; }; }
dung() { sudo -u postgres createdb -h "$DATA" -p "$PORT" "$1"; chay "$1" < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1; }
# goc: mọi migration + dữ liệu chính. kho: như goc, thêm dữ liệu kho, NCC, giao thẳng, chiết khấu, giao nhầm.
dung goc; ap goc "$M"/*.sql; nap goc du_lieu.sql
sudo -u postgres createdb -h "$DATA" -p "$PORT" -T goc kho; nap kho du_lieu_kho.sql
# ngay: như kho, để chạy từng việc ngày thường (ngay_thuong.sql), tự kiểm sau từng việc.
sudo -u postgres createdb -h "$DATA" -p "$PORT" -T kho ngay
# cu: máy chủ đang có tới 20261224100000, đã ghi Sửa ghi sai theo cách cũ, rồi mới áp các file của nhánh kho và mọi file sau đó.
truoc=(); sau=()
for f in "$M"/*.sql; do b=$(basename "$f"); case "$b" in *_ncc*|*_kho_*) sau+=("$f");; *) if [[ "${b%%_*}" > 20261224100000 ]]; then sau+=("$f"); else truoc+=("$f"); fi;; esac; done
dung cu; ap cu "${truoc[@]}"; nap cu du_lieu.sql; nap cu du_lieu_cu.sql; ap cu "${sau[@]}"
# trong: chỉ có migrations. macu: như trong, thay ba hàm kho bằng bản trước khi sửa (ma_cu.sql).
dung trong; ap trong "$M"/*.sql; sudo -u postgres createdb -h "$DATA" -p "$PORT" -T trong macu; nap macu ma_cu.sql
PGH="$DATA" PGPT="$PORT" node "$TD/kiem.mjs"
