#!/bin/bash
# Bộ thử ngẫu nhiên (property test, 15/12/2026). Dựng CSDL TẠM cục bộ từ stub + migrations + dữ liệu giả; KHÔNG chạy trên bản chạy thử hay bản thật.
# Chạy: bash supabase/tests/ngau_nhien/chay.sh [số chuỗi mỗi tiến trình=100] [số tiến trình=4] [hạt giống=1]
# Có kho và không kho song song (22/12/2026, xem kho_doi.cjs): HH86_NN_KHO=1 bash supabase/tests/ngau_nhien/chay.sh 250 4 1
# Kết quả (kể cả chuỗi tối thiểu tái hiện) ở thư mục tạm in ra cuối cùng, file ket_qua.json.
set -u
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd)
N=${1:-100}; W=${2:-4}; SEED=${3:-1}
P() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$1"; }
# Tên CSDL tạm (đổi bằng HH86_NN_TEN để chạy hai lượt cùng lúc).
PFX=${HH86_NN_TEN:-hh86_nn}
MAU=${PFX}_mau
sudo -u postgres dropdb --if-exists $MAU 2>/dev/null; sudo -u postgres createdb $MAU
P $MAU < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do P $MAU < "$f" >/dev/null || { echo "LỖI dựng: $(basename $f)"; exit 2; }; done
P $MAU < "$DIR/chuan_bi.sql" >/dev/null || { echo "LỖI chuẩn bị"; exit 2; }
# Chỉ để chứng minh bộ thử bắt được lỗi (21/12/2026): HH86_NN_LOI=<file.sql> cài tạm một lỗi vào CSDL tạm sau migration. Không dùng khi chạy thật.
if [ -n "${HH86_NN_LOI:-}" ]; then echo "CẢNH BÁO: đang cài lỗi giả từ $HH86_NN_LOI"; P $MAU < "$HH86_NN_LOI" >/dev/null || { echo "LỖI cài lỗi giả"; exit 2; }; fi
DBS=""
for i in $(seq 1 $W); do sudo -u postgres dropdb --if-exists ${PFX}_$i 2>/dev/null; sudo -u postgres createdb -T $MAU ${PFX}_$i; [ -z "${HH86_NN_KHO:-}" ] || { sudo -u postgres dropdb --if-exists ${PFX}_${i}_k 2>/dev/null; sudo -u postgres createdb -T $MAU ${PFX}_${i}_k; }; DBS="$DBS${DBS:+,}${PFX}_$i"; done
OUT=$(mktemp -d)
node "$DIR/chay.cjs" "$N" "$DBS" "$SEED" "$OUT"; rc=$?
for i in $(seq 1 $W); do sudo -u postgres dropdb --if-exists ${PFX}_$i 2>/dev/null; sudo -u postgres dropdb --if-exists ${PFX}_${i}_k 2>/dev/null; done
sudo -u postgres dropdb --if-exists $MAU 2>/dev/null
echo "Kết quả: $OUT/ket_qua.json"
exit $rc
