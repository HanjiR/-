#!/bin/bash
# Bài thử SQL "máy chủ chặn ghi trùng" (cột mã lần ghi req_id, 18/12/2026; Codex soát 0514ca9..2316084 lỗi 1, 2, 3).
# Chạy trong MỘT CỤM PostgreSQL TẠM, BIỆT LẬP (initdb vào thư mục tạm mới, cổng riêng, chỉ nghe 127.0.0.1): migrations chỉ chạy ở đây,
# không đụng cụm có sẵn của máy, không đẩy lên Supabase. Chỉ dữ liệu giả. Chỉ dọn thứ chính lượt này đã tạo.
# Chạy: bash supabase/tests/ma_lan_ghi/chay.sh
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
CTL=$(mktemp -d /tmp/hh86-malg-XXXXXX)          # thư mục điều khiển (nhật ký, kết quả), của người chạy
DATA=$(mktemp -d /tmp/hh86-malg-data-XXXXXX)    # thư mục dữ liệu và ổ cắm của postgres
STARTED=0
don() {
  [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true
  sudo -u postgres rm -rf "$DATA" || true; rm -rf "$CTL"
}
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((54000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" hh86_malg
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d hh86_malg"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
# Migration trước mốc mã lần ghi chạy trước, rồi ghi dòng "cũ" (du_lieu_cu.sql), rồi mới chạy các migration còn lại: kiểm được dòng
# có sẵn trước khi thêm cột còn nguyên (Codex soát 2316084..0785853 mục III).
MOC=20261218100000
for f in "$ROOT"/supabase/migrations/*.sql; do [ "$(basename "$f" | cut -c1-14)" \< "$MOC" ] || continue
  $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "$DT/du_lieu_gia.sql" >/dev/null
$P -v ON_ERROR_STOP=1 < "$DIR/du_lieu_cu.sql" >/dev/null || { echo "LỖI ghi dòng cũ"; exit 2; }
for f in "$ROOT"/supabase/migrations/*.sql; do [ "$(basename "$f" | cut -c1-14)" \< "$MOC" ] && continue
  $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "$DIR/kich_ban.sql" > "$CTL/out.txt" 2>&1 || { echo "LỖI kịch bản:"; tail -5 "$CTL/out.txt"; exit 2; }
$P -tA -c "select case when ok then '' else 'KHÔNG ĐẠT: ' || name || coalesce(' · ' || detail, '') end from t.results order by n" | grep -v '^$' || true
read -r pass total < <($P -tA -F' ' -c "select count(*) filter (where ok), count(*) from t.results")
echo "Máy chủ chặn ghi trùng (SQL): $pass/$total đạt"
[ "$pass" = "$total" ] && [ "$total" -gt 0 ]
