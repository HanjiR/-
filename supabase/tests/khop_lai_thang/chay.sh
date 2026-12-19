#!/bin/bash
# So lãi tháng giữa app và máy chủ (soát chéo Codex mục 2, 14/12/2026). Dựng CSDL TẠM cục bộ từ stub + migrations, chỉ dữ liệu giả.
# Không chạy trên bản chạy thử hay bản thật. Chạy: bash supabase/tests/khop_lai_thang/chay.sh
set -u
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
DB=hh86_khop_lai
P="sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d $DB"
sudo -u postgres dropdb --if-exists $DB 2>/dev/null; sudo -u postgres createdb $DB
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P < "$f" >/dev/null || { echo "LỖI dựng: $(basename $f)"; exit 2; }; done
$P < "$DT/du_lieu_gia.sql" >/dev/null || { echo "LỖI dữ liệu giả"; exit 2; }
$P < "$DIR/kich_ban.sql" >/dev/null || { echo "LỖI kịch bản"; exit 2; }
OUT=$(mktemp); $P < "$DIR/xuat.sql" > "$OUT" || { echo "LỖI xuất"; exit 2; }
node "$DIR/so_sanh.cjs" "$OUT"; rc=$?
rm -f "$OUT"; sudo -u postgres dropdb --if-exists $DB 2>/dev/null
exit $rc
