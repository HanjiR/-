#!/bin/bash
# Bài thử kịch bản nhập lịch sử từ sổ (22/12/2026) trên CỤM PostgreSQL TẠM, BIỆT LẬP. Mọi tên, số tiền là giả. Không nối mạng.
# Chạy: bash supabase/tests/nhap_so/chay.sh      (HH86_NS_N=<số sổ ngẫu nhiên, mặc định 120> HH86_NS_SEED=<hạt giống>)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-nhapso-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((55000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" goc
# goc_chua_kho: mọi migration trừ các file NCC và kho (tên có _ncc hoặc _kho_), cửa kế hoạch (đọc số kho), luật xem 30/12 (sửa cả luật bảng kho) (22/12/2026, gộp nhánh kho 24/12/2026). xoa_ban_thu.sql chủ đã duyệt đọc nên giữ nguyên, thử trên bản này;
# trên bản đã có kho thì script phải tự dừng vì có bảng chưa phân loại.
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d goc -v ON_ERROR_STOP=1"
$P < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
CHU="insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'); insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner');"
for f in "$ROOT"/supabase/migrations/*.sql; do
  if [ "$(basename "$f")" = 20261222650000_ncc.sql ]; then sudo -u postgres createdb -h "$DATA" -p "$PORT" -T goc goc_chua_kho; SAU=1; fi
  if [ -n "${SAU:-}" ]; then case "$f" in *_ncc*|*_kho_*|*_cua_ke_hoach*|*_luat_xem_nhanh.sql) ;; *) $P -d goc_chua_kho < "$f" >/dev/null 2>&1 || { echo "LỖI dựng bản chưa kho: $(basename "$f")"; exit 2; } ;; esac; fi
  $P < "$f" >/dev/null 2>&1 || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
echo "$CHU" | $P; echo "$CHU" | $P -d goc_chua_kho
PGH="$DATA" PGPT="$PORT" node "$ROOT/supabase/tests/nhap_so/kiem.mjs"
