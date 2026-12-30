#!/bin/bash
# Bài thử luật XEM hỏi vai một lần (20261230100000_luat_xem_nhanh.sql) trên CỤM PostgreSQL TẠM, số giả, không nối mạng. docs/luat-quyen-nhanh.md
#   1. Chụp cấu trúc trước và sau: chỉ biểu thức USING của đúng 32 luật SELECT được khác.
#   2. Từng vai, từng bảng và khung nhìn: so nội dung mọi dòng đọc được, trước và sau.
#   3. Ca phá: cố ý viết sai từng luật, bài so ở mục 2 phải thấy.
#   4. Chốt của migration dừng khi gặp luật lạ, không sửa gì; quay_lai.sql đưa mọi luật về y như cũ.
# Chạy: bash supabase/tests/luat_quyen/chay.sh        HH86_PGBIN=<thư mục bin> để dùng bản PostgreSQL khác.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); H="$ROOT/supabase/tests/luat_quyen"; MIG="$ROOT/supabase/migrations/20261230100000_luat_xem_nhanh.sql"
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-luat-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"; PORT=$((56000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres -E UTF8 --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null; STARTED=1
P() { local d=$1; shift; sudo -u postgres psql -X -q -At -h "$DATA" -p "$PORT" -d "$d" -v ON_ERROR_STOP=1 "$@"; }
P postgres -c "create database cu"; P cu < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do [[ "$(basename "$f")" < 20261230100000 ]] || continue; P cu < "$f" >/dev/null 2>"$DATA/../hh86-luat-loi.$$" || { echo "LỖI dựng $(basename "$f")"; tail -3 "/tmp/hh86-luat-loi.$$"; rm -f "/tmp/hh86-luat-loi.$$"; exit 2; }; done; rm -f "/tmp/hh86-luat-loi.$$"
for f in du_lieu.sql du_lieu_kho.sql; do P cu < "$ROOT/supabase/tests/tu_kiem/$f" >/dev/null; done
P cu < "$H/du_lieu.sql" >/dev/null
# Chốt: một luật lạ thì migration dừng, và chạy như một giao dịch thì không luật nào bị đổi.
P postgres -c "create database la template cu"; P la -c "alter policy orders_select on public.orders using (private.has_role('owner'))"
LUAT="select md5(string_agg(p::text, '|' order by tablename, policyname)) from pg_policies p"
a=$(P la -c "$LUAT"); loi=$(P la --single-transaction < "$MIG" 2>&1 || true); b=$(P la -c "$LUAT"); CHOT=0; [ "$a" = "$b" ] && grep -q 'HH86_LUAT_KHAC' <<< "$loi" && grep -q 'ở: orders$' <<< "$loi" && CHOT=1
KQ=$(cat "$H/truoc.sql" "$MIG" "$H/sau.sql" "$H/quay_lai.sql" "$H/cuoi.sql" | P cu -v chot="$CHOT" 2>&1) || { echo "$KQ" | tail -15; echo "LỖI: bài thử dừng giữa chừng"; exit 2; }
echo "$KQ"; grep -q '^TỔNG: đạt [0-9]*, trượt 0$' <<< "$KQ"
