#!/bin/bash
# Bài thử tích hợp với PostgREST THẬT (Codex a4e581a mục 3; làm lại theo Codex 3f471f7 mục 3, 17/12/2026).
# App mở bằng vai kế toán và chủ, tải dữ liệu qua PostgREST chạy ở máy làm việc. Chỉ dữ liệu giả.
#
# AN TOÀN: chạy trong MỘT CỤM PostgreSQL TẠM, BIỆT LẬP (initdb vào thư mục tạm mới, cổng riêng, chỉ nghe 127.0.0.1 và ổ cắm trong thư mục
# tạm). Tên CSDL và vai trò có hậu tố ngẫu nhiên. Không kết nối tới cụm PostgreSQL có sẵn của máy, không xóa CSDL nào có sẵn, không đổi
# mật khẩu vai trò nào có sẵn. Khi xong (kể cả khi lỗi) chỉ dọn đúng thứ chính bài này tạo: dừng PostgREST, dừng cụm tạm, xóa thư mục tạm.
# Cần chương trình postgrest (bản 12): đặt POSTGREST_BIN=/đường/dẫn/postgrest. Không có thì BỎ QUA với mã thoát 77 (không coi là đạt).
# PostgREST chạy với môi trường sạch (env -i): không nhận biến PGRST_* hay PG* có sẵn của máy (Codex d210c5c lỗi 9).
# Chỉ dọn thứ đã tạo thành công (Codex d210c5c lỗi 7): không tạo được thư mục tạm thì dừng ngay, không chạy lệnh dọn nào.
# Codex d210c5c..0514ca9 lỗi 8, 11 (17/12/2026):
#  - Hai thư mục tạm riêng: thư mục ĐIỀU KHIỂN (cấu hình, nhật ký PostgREST; thuộc người chạy) và thư mục DỮ LIỆU của cụm tạm
#    (thuộc postgres, chứa dữ liệu, ổ cắm, nhật ký PostgreSQL). Nhờ vậy chạy được bằng tài khoản thường có sudo, không cần root.
#    Dọn: postgres xóa thư mục dữ liệu của nó, người chạy xóa thư mục điều khiển.
#  - set -euo pipefail: bước nào hỏng là dừng.
#  - Sau khi khởi động PostgREST: kiểm đúng tiến trình vừa khởi động là tiến trình đang nghe cổng thử (cổng có thể bị chương trình
#    khác chiếm); không đúng thì dừng, không chạy bài thử app.
# Chạy: POSTGREST_BIN=... bash scripts/tich_hop_postgrest/chay.sh
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
BIN=${POSTGREST_BIN:-$(command -v postgrest || true)}
SKIP=77   # mã thoát riêng cho BỎ QUA
if [ -z "$BIN" ] || [ ! -x "$BIN" ]; then echo "BỎ QUA: không có postgrest (đặt POSTGREST_BIN). Kiểm tay theo docs/plan.md."; exit $SKIP; fi
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit $SKIP; }
SUF=$(head -c 6 /dev/urandom | od -An -tx1 | tr -d ' \n')
DB=hh86_pgrst_$SUF; ROLE=hh86_auth_$SUF
PGPORT=$((55000 + RANDOM % 2000)); APIPORT=$((57000 + RANDOM % 2000))
PW=$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')        # mật khẩu tạm, chỉ sống trong cụm tạm
SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')    # khóa ký JWT tạm
tmpdir() { local d; d=$(mktemp -d "/tmp/$1-XXXXXX" 2>/dev/null) || return 0; case "$d" in "/tmp/$1-"*) [ -d "$d" ] && echo "$d" ;; esac; return 0; }
CTL=""; DATA=""; PID=""; STARTED=0
don() {   # chỉ dọn đúng thứ chính lượt này đã tạo thành công
  set +e
  [ -n "$PID" ] && kill "$PID" 2>/dev/null && wait "$PID" 2>/dev/null
  [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/data" -m immediate stop >/dev/null 2>&1
  [ -n "$DATA" ] && sudo -u postgres rm -rf "$DATA"
  [ -n "$CTL" ] && rm -rf "$CTL"
  return 0
}
trap don EXIT
CTL=$(tmpdir hh86-pgrst)
[ -n "$CTL" ] || { echo "LỖI: không tạo được thư mục tạm, dừng (không dọn gì)."; exit 2; }
DATA=$(tmpdir hh86-pgrst-du-lieu)
[ -n "$DATA" ] || { echo "LỖI: không tạo được thư mục tạm cho dữ liệu, dừng."; exit 2; }
chmod 755 "$DATA" && sudo chown postgres "$DATA" || { echo "LỖI: không chuẩn bị được thư mục dữ liệu tạm"; exit 2; }
sudo -u postgres "$PGBIN/initdb" -D "$DATA/data" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null || { echo "LỖI initdb"; exit 2; }
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/data" -l "$DATA/pg.log" -w \
  -o "-p $PGPORT -k $DATA -c listen_addresses=127.0.0.1" start >/dev/null || { echo "LỖI khởi động cụm tạm"; exit 2; }
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PGPORT" "$DB" || { echo "LỖI tạo CSDL tạm"; exit 2; }
P="sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -h $DATA -p $PGPORT -d $DB"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1 || { echo "LỖI dựng phần giả Supabase"; exit 2; }
for f in "$ROOT"/supabase/migrations/*.sql; do $P < "$f" >/dev/null || { echo "LỖI dựng: $(basename $f)"; exit 2; }; done
$P < "$DT/du_lieu_gia.sql" >/dev/null || { echo "LỖI dữ liệu giả"; exit 2; }
$P >/dev/null <<SQL || { echo "LỖI chuẩn bị PostgREST"; exit 2; }
set client_min_messages = warning;
-- PostgREST 12 đặt người gọi vào request.jwt.claims (json); stub cũ chỉ đọc request.jwt.claim.sub.
create or replace function auth.uid() returns uuid language sql stable as \$\$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid \$\$;
create role $ROLE login noinherit password '$PW';
grant anon, authenticated to $ROLE;
-- Ba lần chốt/mở tháng giả ở hai tháng khác nhau, để hàm hh86_lan_chot_thang trả nhiều dòng.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.month_closes (month, action) values (date_trunc('month', current_date - interval '3 month')::date, 'close');
insert into public.month_closes (month, action) values (date_trunc('month', current_date - interval '2 month')::date, 'close');
insert into public.month_closes (month, action, reason) values (date_trunc('month', current_date - interval '2 month')::date, 'reopen', 'Lý do mở lại (giả)');
reset role;
SQL
cat > "$CTL/pgrst.conf" <<C
db-uri = "postgres://$ROLE:$PW@127.0.0.1:$PGPORT/$DB"
db-schemas = "public"
db-anon-role = "anon"
db-max-rows = 50000
jwt-secret = "$SECRET"
server-port = $APIPORT
server-host = "127.0.0.1"
C
# Môi trường sạch: chỉ PATH và HOME; mọi cài đặt lấy từ file cấu hình tạm ở trên.
env -i PATH=/usr/bin:/bin HOME="$CTL" "$BIN" "$CTL/pgrst.conf" > "$CTL/pgrst.log" 2>&1 & PID=$!
for i in $(seq 1 50); do curl -s -o /dev/null "http://127.0.0.1:$APIPORT/" && break; sleep 0.2; done
# Đúng tiến trình vừa khởi động (PID) phải đang sống và đang nghe cổng thử; không thì cổng đang do chương trình khác phục vụ.
nghe() {
  if command -v lsof >/dev/null; then lsof -nP -a -p "$PID" -iTCP:"$APIPORT" -sTCP:LISTEN >/dev/null 2>&1
  elif command -v ss >/dev/null; then ss -Hltnp "sport = :$APIPORT" 2>/dev/null | grep -q "pid=$PID,"
  else return 1; fi
}
if ! kill -0 "$PID" 2>/dev/null || ! nghe; then
  echo "LỖI: tiến trình đang phục vụ cổng $APIPORT không phải PostgREST vừa khởi động (pid $PID). Dừng, không chạy bài thử app."
  tail -3 "$CTL/pgrst.log" 2>/dev/null || true
  exit 2
fi
PGRST_URL="http://127.0.0.1:$APIPORT" PGRST_SECRET="$SECRET" node "$DIR/thu.cjs"
