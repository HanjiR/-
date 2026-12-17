#!/bin/bash
# Bài thử tích hợp với PostgREST THẬT (Codex a4e581a mục 3, 17/12/2026): app mở bằng vai kế toán và chủ, tải dữ liệu qua PostgREST
# chạy ở máy làm việc, trên CSDL TẠM dựng từ stub + migrations + dữ liệu giả. Không chạm bản chạy thử hay bản thật.
# Kiểm: hàm hh86_lan_chot_thang (trả SETOF json) bị PostgREST từ chối nếu hỏi sắp xếp theo cột; app không gửi kiểu đó và vào được.
# Cần chương trình postgrest (bản 12): đặt POSTGREST_BIN=/đường/dẫn/postgrest. Không có thì BỎ QUA (ghi rõ, không coi là đạt).
# Chạy: POSTGREST_BIN=... bash scripts/tich_hop_postgrest/chay.sh
set -u
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
BIN=${POSTGREST_BIN:-$(command -v postgrest || true)}
if [ -z "$BIN" ] || [ ! -x "$BIN" ]; then echo "BỎ QUA: không có postgrest (đặt POSTGREST_BIN). Kiểm tay theo docs/plan.md."; exit 0; fi
DB=hh86_pgrst; PORT=3010
PW=$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')        # mật khẩu tạm cho vai authenticator, chỉ sống trong lần chạy
SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')    # khóa ký JWT tạm, chỉ sống trong lần chạy
P="sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d $DB"
sudo -u postgres dropdb --if-exists $DB 2>/dev/null; sudo -u postgres createdb $DB
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P < "$f" >/dev/null || { echo "LỖI dựng: $(basename $f)"; exit 2; }; done
$P < "$DT/du_lieu_gia.sql" >/dev/null || { echo "LỖI dữ liệu giả"; exit 2; }
$P >/dev/null <<SQL || { echo "LỖI chuẩn bị PostgREST"; exit 2; }
set client_min_messages = warning;
-- PostgREST 12 đặt người gọi vào request.jwt.claims (json); stub cũ chỉ đọc request.jwt.claim.sub.
create or replace function auth.uid() returns uuid language sql stable as \$\$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid \$\$;
do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator login noinherit; end if; end \$\$;
alter role authenticator password '$PW';
grant anon, authenticated to authenticator;
-- Hai lần chốt tháng giả (chủ chốt rồi mở lại tháng trước), để hàm hh86_lan_chot_thang có dòng trả về.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.month_closes (month, action) values (date_trunc('month', current_date - interval '2 month')::date, 'close');
insert into public.month_closes (month, action, reason) values (date_trunc('month', current_date - interval '2 month')::date, 'reopen', 'Lý do mở lại (giả)');
reset role;
SQL
CONF=$(mktemp); chmod 600 "$CONF"
cat > "$CONF" <<C
db-uri = "postgres://authenticator:$PW@127.0.0.1:5432/$DB"
db-schemas = "public"
db-anon-role = "anon"
db-max-rows = 1000
jwt-secret = "$SECRET"
server-port = $PORT
C
"$BIN" "$CONF" > /tmp/hh86_pgrst.log 2>&1 & PID=$!
for i in $(seq 1 50); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.2; done
PGRST_URL="http://127.0.0.1:$PORT" PGRST_SECRET="$SECRET" node "$DIR/thu.cjs"; rc=$?
kill $PID 2>/dev/null; wait $PID 2>/dev/null; rm -f "$CONF"
sudo -u postgres dropdb --if-exists $DB 2>/dev/null
exit $rc
