#!/bin/bash
# Bài thử kho thành phẩm bước 1 và 2 (22/12/2026) trên CỤM PostgreSQL TẠM, BIỆT LẬP. Chỉ dữ liệu giả, không nối mạng:
#   A. phần tiền, công nợ, orders_after không đổi so với trước khi thêm kho;  B. hai người ghi, hai người giao cùng lúc;
#   C. chuỗi ngẫu nhiên so với mô hình độc lập;  C2. đo thời gian bấm Đã giao;  D. sao lưu rồi khôi phục.
# Có kho và không kho giống từng đồng, chuỗi ngẫu nhiên của đơn: HH86_NN_KHO=1 bash supabase/tests/ngau_nhien/chay.sh
# Chạy: bash supabase/tests/kho/chay.sh      (HH86_KHO_N=<số thao tác mỗi hạt giống, mặc định 400> HH86_KHO_SEED=<hạt giống đầu>)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-kho-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((56000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null
STARTED=1
CDB="sudo -u postgres createdb -h $DATA -p $PORT"
$CDB goc
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d goc -v ON_ERROR_STOP=1"
$P < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do
  if [ "$(basename "$f")" = 20261222650000_ncc.sql ]; then $CDB -T goc truoc_kho; fi
  if [ "$(basename "$f")" = 20261229100000_cua_ke_hoach.sql ]; then $CDB -T goc sau_kho; fi   # phần A so "trước kho" với "sau kho", chưa có cửa kế hoạch
  $P < "$f" >/dev/null 2>&1 || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
# Các file sau phần kho mà không thuộc kho (tên không có _ncc, _kho_; gồm tự kiểm và chăm khách từ 24/12/2026): chạy cả trên bản chưa có kho, để so đúng phần kho có đổi hàm cũ nào không.
# Cũng chứng minh các file đó đưa lên riêng được khi chưa có kho.
for f in "$ROOT"/supabase/migrations/*.sql; do [ "$(basename "$f" | cut -c1-14)" \< 20261222650000 ] && continue
  case "$f" in *_kho_*|*_ncc*|*_cua_ke_hoach*|*_luat_xem_nhanh.sql) continue ;; esac   # file của kho, cửa kế hoạch (đọc số kho), luật xem 30/12 (sửa cả luật bảng kho): cần có bảng kho
  sudo -u postgres psql -X -q -h $DATA -p $PORT -d truoc_kho -v ON_ERROR_STOP=1 < "$f" >/dev/null 2>&1 || { echo "LỖI dựng trên bản chưa có kho: $(basename "$f")"; exit 2; }; done
$CDB -T goc khoi_phuc
$P < "$ROOT/supabase/tests/dong_thoi/du_lieu_gia.sql" >/dev/null
PGH="$DATA" PGPT="$PORT" node "$ROOT/supabase/tests/kho/kiem.mjs"
