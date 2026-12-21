#!/usr/bin/env bash
# Bài thử khóa khách trước khi chốt số dư (21/12/2026, Codex soát 6731abf..c065b3c lỗi 1). Hai phiên psql THẬT, song song.
# Chạy trong MỘT CỤM PostgreSQL TẠM, BIỆT LẬP (initdb vào thư mục tạm mới, cổng riêng, chỉ nghe 127.0.0.1); xóa khi xong.
# Không chạm Supabase. Dữ liệu giả.
# Phiên 1 làm một việc đổi công nợ rồi GIỮ giao dịch (chưa commit) vài giây; phiên 2 ghi tiền với số dư đọc lúc phiên 1 chưa commit
# (như app mở ô trước). Phiên 2 phải chờ khóa dòng khách, đọc lại số dư sau khi phiên 1 commit, và bị từ chối HH86_SO_DU_DOI.
#  K1. Bỏ nợ đầu kỳ chưa commit, kế toán ghi khoản thu        -> HH86_SO_DU_DOI, không có khoản thu.
#  K2. Giao đơn chưa commit, kế toán ghi khoản thu            -> HH86_SO_DU_DOI.
#  K3. Duyệt khoản thu chờ chưa commit, ghi trừ cọc           -> HH86_SO_DU_DOI.
#  K4. Điều chỉnh (trả hàng đã duyệt) chưa commit, ghi khoản thu -> HH86_SO_DU_DOI.
#  K5. Từ chối hoàn tiền chờ chưa commit, ghi cọc (tiền trả trước) -> HH86_SO_DU_DOI.
#  K6. Bỏ nợ đầu kỳ chưa commit, kế toán ghi cọc (tiền trả trước không đổi) -> ghi được, sau khi phiên 1 xong.
#  K7. Thứ tự ngược: khoản thu giữ giao dịch, bỏ nợ đầu kỳ chạy sau -> cả hai xong, không khóa chết.
#  K8. Ghi lại bằng số dư mới sau K1 -> ghi được.
#  K9. Từ chối hoàn cọc đang chờ chưa commit (cọc còn lại tăng, tiền trả trước không đổi), kế toán ghi hoàn từ cùng khoản cọc với số cọc
#      còn lại cũ -> HH86_SO_DU_DOI (Codex c065b3c lỗi 3; cần khóa khách khi duyệt/từ chối hoàn tiền).
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
CTL=$(mktemp -d /tmp/hh86-kk-XXXXXX)
DATA=$(mktemp -d /tmp/hh86-kk-data-XXXXXX)
STARTED=0
don() {
  [ -n "${KEEP_OUT:-}" ] && cp "$CTL"/*.out "$KEEP_OUT"/ 2>/dev/null || true
  [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true
  sudo -u postgres rm -rf "$DATA" || true; rm -rf "$CTL"
}
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"; chmod 777 "$CTL"
PORT=$((54000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1 -c deadlock_timeout=200ms" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" hh86_kk
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d hh86_kk"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "$DT/du_lieu_gia.sql" >/dev/null
$P -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create function public.t_so_du(cust uuid, cong_no boolean) returns bigint language sql volatile security definer set search_path = '' as
  $$ select private.so_du_khach(cust, cong_no) $$;
grant execute on function public.t_so_du(uuid, boolean) to authenticated;
create function public.t_coc(p uuid) returns bigint language sql volatile security definer set search_path = '' as
  $$ select private.coc_con(p) $$;
grant execute on function public.t_coc(uuid) to authenticated;
SQL

pass=0; fail=0
ok() { if [ "$2" = "t" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1 ($3)"; fi; }
q() { $P -Atc "$1"; }
as() { echo "select set_config('request.jwt.claim.sub', '$1', false); set role authenticated;"; }
run_as() { printf '%s\n%s\n' "$(as "$1")" "$2" | $P -v ON_ERROR_STOP=1 >/dev/null; }
O=00000000-0000-0000-0000-00000000000a; K=00000000-0000-0000-0000-00000000000b; S=00000000-0000-0000-0000-00000000000c
C1=10000000-0000-0000-0000-0000000000a1
# Phiên 1 giữ giao dịch $5 giây rồi commit; phiên 2 bắt đầu sau 0,5 giây (số dư của phiên 2 đọc ngay đầu câu lệnh, lúc phiên 1 chưa commit).
song_song() {
  ( printf '%s\nbegin;\n%s\nselect pg_sleep(%s);\ncommit;\n' "$(as "$1")" "$2" "$5" | $P -v ON_ERROR_STOP=0 >"$CTL/s1.out" 2>&1 ) &
  sleep 0.5
  ( printf '%s\nbegin;\n%s\ncommit;\n' "$(as "$3")" "$4" | $P -v ON_ERROR_STOP=0 >"$CTL/s2.out" 2>&1 ) &
  wait
}
err() { grep -q "ERROR:  $2" "$CTL/$1.out" && echo t || echo f; }
clean() { grep -q ERROR "$CTL/$1.out" && echo f || echo t; }
pay() { echo "insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('$C1', $1, 'cash', 'confirmed', '$2', public.t_so_du('$C1', true));"; }
dep() { echo "insert into public.payments (customer_id, amount, method, status, is_deposit, req_id, so_du_luc_mo) values ('$C1', $1, 'cash', 'confirmed', true, '$2', public.t_so_du('$C1', false));"; }
seen() { q "select count(*) from public.payments where req_id = '$1'"; }

# Chuẩn bị: khách A1 đã nợ 100.000 (đơn d1); thêm nợ đầu kỳ 40.000 (chủ); một khoản cọc 500.000 để trừ cọc.
OP1=71000000-0000-0000-0000-000000000001; OP2=71000000-0000-0000-0000-000000000002
run_as $O "select public.hh86_ghi_no_dau_ky('$OP1', '$C1', 40000, current_date, current_date, 'bank', 'Sao kê (giả)');"
R_OP1=$(q "select id from public.receivables where req_id = '$OP1'")
run_as $O "insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-0000000000c1', '$C1', 'draft', private.vn_today() + 3);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000c1', 'T-CM-1', 1, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000c1';
  insert into public.payments (customer_id, order_id, amount, method, status, is_deposit) values ('$C1', '20000000-0000-0000-0000-0000000000c1', 500000, 'cash', 'confirmed', true);"
DEP=$(q "select id from public.payments where is_deposit and amount = 500000")

# K1
song_song $O "select public.hh86_bo_no_dau_ky('$R_OP1', 'Ghi nhầm (giả)');" $K "$(pay 11000 32000000-0000-0000-0000-000000000001)" 2
ok "K1 phiên 1 bỏ nợ đầu kỳ xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K1 phiên 2 ghi thu với số dư cũ -> HH86_SO_DU_DOI" "$(err s2 HH86_SO_DU_DOI)" "$(head -3 "$CTL/s2.out")"
ok "K1 không có khoản thu nào" "$( [ "$(seen 32000000-0000-0000-0000-000000000001)" = 0 ] && echo t || echo f)" "$(seen 32000000-0000-0000-0000-000000000001)"
# K8
run_as $K "$(pay 11000 32000000-0000-0000-0000-000000000008)" || true
ok "K8 ghi lại bằng số dư mới: ghi được" "$( [ "$(seen 32000000-0000-0000-0000-000000000008)" = 1 ] && echo t || echo f)" "$(seen 32000000-0000-0000-0000-000000000008)"

# K2
song_song $O "select public.t_giao_don('20000000-0000-0000-0000-0000000000d2');" $K "$(pay 12000 32000000-0000-0000-0000-000000000002)" 2
ok "K2 phiên 1 giao đơn xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K2 phiên 2 ghi thu với số dư cũ -> HH86_SO_DU_DOI" "$(err s2 HH86_SO_DU_DOI)" "$(head -3 "$CTL/s2.out")"
ok "K2 không có khoản thu nào" "$( [ "$(seen 32000000-0000-0000-0000-000000000002)" = 0 ] && echo t || echo f)" "$(seen 32000000-0000-0000-0000-000000000002)"

# K3: bán hàng ghi khoản thu -> chờ xác nhận; chủ duyệt (chưa commit) trong khi kế toán ghi trừ cọc.
run_as $S "insert into public.payments (customer_id, amount, method, status) values ('$C1', 13000, 'cash', 'pending');"
PEND=$(q "select id from public.payments where amount = 13000 and status = 'pending'")
song_song $O "update public.payments set status = 'confirmed' where id = '$PEND';" $K \
  "insert into public.deposit_uses (payment_id, amount, status, req_id, so_du_luc_mo) values ('$DEP', 5000, 'approved', '32000000-0000-0000-0000-000000000003', public.t_so_du('$C1', true));" 2
ok "K3 phiên 1 duyệt khoản thu chờ xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K3 phiên 2 trừ cọc với số dư cũ -> HH86_SO_DU_DOI" "$(err s2 HH86_SO_DU_DOI)" "$(head -3 "$CTL/s2.out")"
ok "K3 không có dòng trừ cọc" "$(q "select count(*) = 0 from public.deposit_uses where req_id = '32000000-0000-0000-0000-000000000003'")" ""

# K4: chủ ghi trả hàng đã duyệt trên đơn d1 (chưa commit) trong khi kế toán ghi thu.
L1=$(q "select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000d2'")
song_song $O "insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('$L1', 'return', -1, 'Lý do giả', 'changed_mind', 'approved');" \
  $K "$(pay 14000 32000000-0000-0000-0000-000000000004)" 2
ok "K4 phiên 1 điều chỉnh xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K4 phiên 2 ghi thu với số dư cũ -> HH86_SO_DU_DOI" "$(err s2 HH86_SO_DU_DOI)" "$(head -3 "$CTL/s2.out")"
ok "K4 không có khoản thu nào" "$( [ "$(seen 32000000-0000-0000-0000-000000000004)" = 0 ] && echo t || echo f)" "$(seen 32000000-0000-0000-0000-000000000004)"

run_as $O "select public.hh86_ghi_no_dau_ky('$OP2', '$C1', 30000, current_date, current_date, 'bank', 'Sao kê (giả)');"
R_OP2=$(q "select id from public.receivables where req_id = '$OP2'")
# K6: bỏ nợ đầu kỳ không đổi tiền trả trước -> ghi cọc ghi được (chờ phiên 1 xong).
song_song $O "select public.hh86_bo_no_dau_ky('$R_OP2', 'Ghi nhầm (giả)');" $K \
  "$(dep 16000 32000000-0000-0000-0000-000000000006)" 2
ok "K6 phiên 1 bỏ nợ đầu kỳ xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K6 phiên 2 ghi cọc (tiền trả trước không đổi) ghi được" "$(clean s2)" "$(head -3 "$CTL/s2.out")"

# K7: thứ tự ngược, không khóa chết.
run_as $O "select public.hh86_ghi_no_dau_ky('71000000-0000-0000-0000-000000000003', '$C1', 25000, current_date, current_date, 'bank', 'Sao kê (giả)');"
R_OP3=$(q "select id from public.receivables where req_id = '71000000-0000-0000-0000-000000000003'")
song_song $K "$(dep 17000 32000000-0000-0000-0000-000000000007)" $O "select public.hh86_bo_no_dau_ky('$R_OP3', 'Ghi nhầm (giả)');" 2
ok "K7 phiên 1 ghi cọc xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K7 phiên 2 bỏ nợ đầu kỳ xong" "$(clean s2)" "$(head -3 "$CTL/s2.out")"
ok "K7 không khóa chết" "$(grep -q deadlock "$CTL/s1.out" "$CTL/s2.out" "$DATA/pg.log" 2>/dev/null && echo f || echo t)" ""

# K5: khách có tiền trả trước (trả thừa); kế toán ghi hoàn tiền chờ duyệt; chủ từ chối (chưa commit) trong khi kế toán ghi cọc.
run_as $O "insert into public.payments (customer_id, amount, method, status) values ('$C1', 900000, 'transfer', 'confirmed');"
run_as $K "insert into public.refunds (customer_id, kind, amount, method, reason, status) values ('$C1', 'credit', 20000, 'cash', 'Hoàn (giả)', 'pending');"
RFP=$(q "select id from public.refunds where amount = 20000 and status = 'pending'")
song_song $O "update public.refunds set status = 'rejected', decision_note = 'Không hoàn (giả)' where id = '$RFP';" $K "$(dep 15000 32000000-0000-0000-0000-000000000005)" 2
ok "K5 phiên 1 từ chối hoàn tiền xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K5 phiên 2 ghi cọc với tiền trả trước cũ -> HH86_SO_DU_DOI" "$(err s2 HH86_SO_DU_DOI)" "$(head -3 "$CTL/s2.out")"
ok "K5 không có khoản cọc nào" "$( [ "$(seen 32000000-0000-0000-0000-000000000005)" = 0 ] && echo t || echo f)" "$(seen 32000000-0000-0000-0000-000000000005)"

# K9
run_as $O "insert into public.orders (id, customer_id, status, delivery_on) values ('20000000-0000-0000-0000-0000000000c2', '$C1', 'draft', private.vn_today() + 3);
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('20000000-0000-0000-0000-0000000000c2', 'T-CM-1', 1, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = '20000000-0000-0000-0000-0000000000c2';
  insert into public.payments (customer_id, order_id, amount, method, status, is_deposit) values ('$C1', '20000000-0000-0000-0000-0000000000c2', 300000, 'cash', 'confirmed', true);"
DEP2=$(q "select id from public.payments where is_deposit and amount = 300000")
run_as $K "insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status) values ('$C1', 'deposit', '$DEP2', 9000, 'cash', 'Hoàn cọc (giả)', 'pending');"
RFD=$(q "select id from public.refunds where amount = 9000 and status = 'pending'")
song_song $O "update public.refunds set status = 'rejected', decision_note = 'Không hoàn (giả)' where id = '$RFD';" $K \
  "insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('$C1', 'deposit', '$DEP2', 8000, 'cash', 'Hoàn cọc (giả)', 'pending', '32000000-0000-0000-0000-000000000009', public.t_so_du('$C1', false), public.t_coc('$DEP2'));" 2
ok "K9 phiên 1 từ chối hoàn cọc xong" "$(clean s1)" "$(head -3 "$CTL/s1.out")"
ok "K9 phiên 2 hoàn cọc với số cọc còn lại cũ -> HH86_SO_DU_DOI" "$(err s2 HH86_SO_DU_DOI)" "$(head -3 "$CTL/s2.out")"
ok "K9 không có dòng hoàn cọc mới" "$(q "select count(*) = 0 from public.refunds where req_id = '32000000-0000-0000-0000-000000000009'")" ""

echo "Khóa khách trước chốt số dư: đạt $pass / $((pass+fail))"
[ "$fail" = 0 ]
