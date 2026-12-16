#!/bin/bash
# Bản ghi trùng giờ (Codex soát b9c7341, 16/12/2026): các ví dụ ghi nhiều bản ghi trong MỘT giao dịch (cùng now()).
# Kiểm số máy chủ lưu và phiếu app dựng lại trên cùng dữ liệu. Dựng CSDL TẠM cục bộ từ stub + migrations, chỉ dữ liệu giả.
# Không chạy trên bản chạy thử hay bản thật. Chạy: bash supabase/tests/trung_gio/chay.sh
set -u
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
DB=${HH86_TG_TEN:-hh86_trung_gio}
P="sudo -u postgres psql -X -q -d $DB"
sudo -u postgres dropdb --if-exists $DB 2>/dev/null; sudo -u postgres createdb $DB
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename $f)"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "$DT/du_lieu_gia.sql" >/dev/null || { echo "LỖI dữ liệu giả"; exit 2; }
# Kịch bản: lỗi của từng giao dịch được giữ lại (máy chủ từ chối là một kết quả cần kiểm), không dừng cả kịch bản.
LOG=$(mktemp); $P < "$DIR/kich_ban.sql" > "$LOG" 2>&1
OUT=$(mktemp); $P -v ON_ERROR_STOP=1 < "$ROOT/supabase/tests/khop_lai_thang/xuat.sql" > "$OUT" || { echo "LỖI xuất"; exit 2; }
node "$DIR/so_sanh.cjs" "$OUT" "$LOG"; rc=$?
rm -f "$OUT" "$LOG"; sudo -u postgres dropdb --if-exists $DB 2>/dev/null
exit $rc
