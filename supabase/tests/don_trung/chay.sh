#!/usr/bin/env bash
# Bài thử máy chủ chặn đơn trùng và chặn điều chỉnh trên dữ liệu cũ (20/12/2026, chủ DUYỆT, Codex soát 70a3fe3..ae40cd8 lỗi 4;
# migration 20261220200000_don_trung_va_du_lieu_da_doi.sql). Chạy trong MỘT CỤM PostgreSQL TẠM, BIỆT LẬP (initdb vào thư mục tạm mới,
# cổng riêng, chỉ nghe 127.0.0.1); xóa khi xong. Không chạm Supabase. Dữ liệu giả.
#  D1. Hai tab tạo cùng một đơn (cùng khách, cùng 2 kg × 100.000), song song, mã lần ghi khác nhau: chỉ MỘT đơn có dòng hàng; lệnh thêm
#      dòng của tab sau bị từ chối HH86_NGHI_TRUNG kèm tiền hàng của đơn cũ; đầu đơn của tab sau còn là nháp trống.
#  D2. "Vẫn ghi": đặt dup_ok rồi thêm lại dòng: ghi được.
#  D3. Gửi lại cùng mã lần ghi của đầu đơn: HH86_REQ_ID_DONE; cùng mã, nội dung khác: HH86_REQ_ID_CONFLICT.
#  D4. Ca 504: lần thêm dòng đầu còn chạy 3 giây, ô mới tạo lại đơn (mã mới): bị từ chối SAU khi lần đầu xong.
#  D5. Kế toán (không được tạo đơn) gửi đầu đơn có mã: chỉ lỗi quyền.
#  A1. Hai người cùng Sửa ghi sai 1 kg thành 2 kg (song song, số gốc lúc mở ô 1 kg / 100.000): đơn còn 2 kg, người sau bị từ chối
#      HH86_DU_LIEU_DA_DOI.
#  A2. Gửi lại cùng mã của người đầu: HH86_REQ_ID_DONE, vẫn 2 kg. A3. Cùng mã, nội dung khác: HH86_REQ_ID_CONFLICT.
#  A4. Một lần gửi nhiều bản ghi cùng dòng (bớt rồi thêm, cùng mã, cùng số gốc): ghi được cả hai.
#  A5. Đổi giá với số gốc cũ (trước lần A4): HH86_DU_LIEU_DA_DOI. A6. Có mã mà thiếu số gốc: HH86_BAD_INPUT.
#  A7. Không có mã (đường cũ): không qua chốt. A8. Giao thiếu với số gốc đúng: ghi được.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
CTL=$(mktemp -d /tmp/hh86-dtr-XXXXXX)
DATA=$(mktemp -d /tmp/hh86-dtr-data-XXXXXX)
STARTED=0
don() {
  [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true
  sudo -u postgres rm -rf "$DATA" || true; rm -rf "$CTL"
}
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"; chmod 777 "$CTL"
PORT=$((54000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" hh86_dtr
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d hh86_dtr"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "$DT/du_lieu_gia.sql" >/dev/null

pass=0; fail=0
ok() { if [ "$2" = "t" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1 ($3)"; fi; }
q() { $P -Atc "$1"; }
as() { echo "select set_config('request.jwt.claim.sub', '$1', false); set role authenticated;"; }
run() { printf '%s\n%s\n' "$(as "$1")" "$2" | $P -v ON_ERROR_STOP=0 2>&1 || true; }
O=00000000-0000-0000-0000-00000000000a; K=00000000-0000-0000-0000-00000000000b
C1=10000000-0000-0000-0000-0000000000a1
# Phiên 1 giữ giao dịch $3 giây rồi commit; phiên 2 bắt đầu sau 0,5 giây (lệnh tự commit từng câu, như app gửi từng bước).
song_song() {
  ( printf '%s\nbegin;\n%s\nselect pg_sleep(%s);\ncommit;\n' "$(as "$1")" "$2" "$5" | $P -v ON_ERROR_STOP=0 >"$CTL/s1.out" 2>&1; date +%s.%N > "$CTL/s1.end" ) &
  sleep 0.5
  ( printf '%s\n%s\n' "$(as "$3")" "$4" | $P -v ON_ERROR_STOP=0 >"$CTL/s2.out" 2>&1; date +%s.%N > "$CTL/s2.end" ) &
  wait
}
# Mã cũ (chưa có cột mới): gửi như app cũ (không mã lần ghi, không số gốc), để thấy đúng ca Codex nêu (2 đơn, 3 kg).
MOI=$(q "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'req_id'")
[ "$MOI" = 1 ] || echo "(mã cũ: chưa có cột req_id / base_qty, gửi như app cũ)"
HEAD() { if [ "$MOI" = 1 ]; then echo "insert into public.orders (id, customer_id, status, delivery_on, req_id) values ('$1', '$C1', 'draft', private.vn_today(), '$2');";
  else echo "insert into public.orders (id, customer_id, status, delivery_on) values ('$1', '$C1', 'draft', private.vn_today());"; fi; }
LINE() { echo "insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('$1', 'T-CM-1', 2, 100000, 'manual');"; }
OA=40000000-0000-0000-0000-0000000000a1; OB=40000000-0000-0000-0000-0000000000b1
RA=41000000-0000-0000-0000-0000000000a1; RB=41000000-0000-0000-0000-0000000000b1
withlines() { q "select count(*) from public.orders o where o.customer_id = '$C1' and o.id::text like '40000000%' and exists (select 1 from public.order_lines l where l.order_id = o.id)"; }

# D1: tab 1 tạo đầu đơn rồi thêm dòng trong giao dịch kéo dài 2 giây; tab 2 (sau 0,5 giây) tạo đầu đơn rồi thêm dòng
run $O "$(HEAD $OA $RA)" >/dev/null
song_song $O "$(LINE $OA)" $O "$(HEAD $OB $RB)
$(LINE $OB)" 2
ok "D1 hai tab tạo cùng đơn: chỉ MỘT đơn có dòng hàng" "$([ "$(withlines)" = 1 ] && echo t || echo f)" "$(withlines)"
ok "D1 tab đầu ghi được" "$(grep -q ERROR "$CTL/s1.out" && echo f || echo t)" "$(grep -m1 ERROR "$CTL/s1.out" || true)"
ok "D1 tab sau bị từ chối HH86_NGHI_TRUNG kèm tiền hàng 200.000 của đơn cũ" "$(grep -q 'ERROR:  HH86_NGHI_TRUNG' "$CTL/s2.out" && grep -q '"amount" : 200000' "$CTL/s2.out" && echo t || echo f)" "$(cat "$CTL/s2.out" | tail -4)"
ok "D1 đầu đơn của tab sau còn là nháp trống" "$(q "select status = 'draft' and not exists (select 1 from public.order_lines l where l.order_id = o.id) from public.orders o where o.id = '$OB'")" ""

# D2
run $O "update public.orders set dup_ok = true where id = '$OB';" >/dev/null
OUT=$(run $O "$(LINE $OB)")
ok "D2 Vẫn ghi (dup_ok) rồi thêm lại dòng: ghi được, 2 đơn có dòng" "$([ "$(withlines)" = 2 ] && echo t || echo f)" "$OUT"

# D3
OUT=$(run $O "$(HEAD $OA $RA)")
ok "D3 gửi lại đầu đơn cùng mã: HH86_REQ_ID_DONE" "$(echo "$OUT" | grep -q HH86_REQ_ID_DONE && echo t || echo f)" "$OUT"
OUT=$(run $O "$(HEAD 40000000-0000-0000-0000-0000000000c1 $RA)")
ok "D3 cùng mã, đơn khác: HH86_REQ_ID_CONFLICT" "$(echo "$OUT" | grep -q HH86_REQ_ID_CONFLICT && echo t || echo f)" "$OUT"

# D4: ca 504 (số khác để không đụng D1)
LINE3() { echo "insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('$1', 'T-CM-1', 3, 100000, 'manual');"; }
OC=40000000-0000-0000-0000-0000000000d1; OD=40000000-0000-0000-0000-0000000000e1
run $O "$(HEAD $OC 41000000-0000-0000-0000-0000000000d1)" >/dev/null
song_song $O "$(LINE3 $OC)" $O "$(HEAD $OD 41000000-0000-0000-0000-0000000000e1)
$(LINE3 $OD)" 3
ok "D4 ca 504: ô mới tạo lại đơn bị từ chối nghi trùng" "$(grep -q 'ERROR:  HH86_NGHI_TRUNG' "$CTL/s2.out" && echo t || echo f)" "$(tail -3 "$CTL/s2.out")"
ok "D4 bị từ chối SAU khi lần đầu xong (chờ khóa theo khách)" "$(awk -v a="$(cat "$CTL/s1.end")" -v b="$(cat "$CTL/s2.end")" 'BEGIN{print (b >= a - 0.05) ? "t" : "f"}')" "s1 $(cat "$CTL/s1.end"), s2 $(cat "$CTL/s2.end")"

# D5
OUT=$(run $K "$(HEAD 40000000-0000-0000-0000-0000000000f1 $RA)")
ok "D5 kế toán gửi đầu đơn có mã (mã của chủ): chỉ lỗi quyền, không HH86_REQ_ID" "$(echo "$OUT" | grep -q '42501\|row-level security' && ! echo "$OUT" | grep -q HH86_REQ_ID && echo t || echo f)" "$OUT"

# A: đơn đã giao 1 kg × 100.000
OX=40000000-0000-0000-0000-0000000000a9
run $O "select public.t_giao_don_kg('$OX', 1);" >/dev/null
LX=$(q "select id from public.order_lines where order_id = '$OX'")
qty() { q "select (l.qty_ordered + coalesce(sum(a.qty_change) filter (where a.status = 'approved'), 0))::numeric(12,3) from public.order_lines l left join public.order_adjustments a on a.order_line_id = l.id where l.id = '$LX' group by l.id"; }
FIX() { if [ "$MOI" = 1 ]; then echo "insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, req_id, base_qty, base_goods) values ('$LX', 'entry_fix', 'T-CM-1', 100000, $1, '${4:-Sửa ghi sai (giả)}', 'approved', '$2', $3);";
  else echo "insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('$LX', 'entry_fix', 'T-CM-1', 100000, $1, '${4:-Sửa ghi sai (giả)}', 'approved');"; fi; }
R1=42000000-0000-0000-0000-000000000001; R2=42000000-0000-0000-0000-000000000002
song_song $O "$(FIX 1 $R1 '1, 100000')" $K "$(FIX 1 $R2 '1, 100000')" 2
ok "A1 hai người cùng sửa 1 kg thành 2 kg: đơn còn 2 kg" "$([ "$(qty)" = "2.000" ] && echo t || echo f)" "$(qty)"
ok "A1 người đầu ghi được" "$(grep -q ERROR "$CTL/s1.out" && echo f || echo t)" "$(grep -m1 ERROR "$CTL/s1.out" || true)"
ok "A1 người sau bị từ chối HH86_DU_LIEU_DA_DOI" "$(grep -q 'ERROR:  HH86_DU_LIEU_DA_DOI' "$CTL/s2.out" && echo t || echo f)" "$(tail -3 "$CTL/s2.out")"
OUT=$(run $O "$(FIX 1 $R1 '1, 100000')")
ok "A2 gửi lại cùng mã của người đầu: HH86_REQ_ID_DONE, vẫn 2 kg" "$(echo "$OUT" | grep -q HH86_REQ_ID_DONE && [ "$(qty)" = "2.000" ] && echo t || echo f)" "$OUT"
OUT=$(run $O "$(FIX 0.5 $R1 '1, 100000')")
ok "A3 cùng mã, nội dung khác: HH86_REQ_ID_CONFLICT" "$(echo "$OUT" | grep -q HH86_REQ_ID_CONFLICT && echo t || echo f)" "$OUT"
R3=42000000-0000-0000-0000-000000000003
OUT=$(run $O "insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, req_id, base_qty, base_goods) values
  ('$LX', 'entry_fix', 'T-CM-1', 100000, -0.5, 'Sửa ghi sai (giả)', 'approved', '$R3', 2, 200000),
  ('$LX', 'entry_fix', 'T-CM-1', 100000, 0.25, 'Sửa ghi sai (giả)', 'approved', '$R3', 2, 200000);")
ok "A4 một lần gửi hai bản ghi cùng dòng, cùng mã, cùng số gốc: ghi được cả hai, còn 1,75 kg" "$([ "$(qty)" = "1.750" ] && [ "$(q "select count(*) from public.order_adjustments where req_id = '$R3'")" = 2 ] && echo t || echo f)" "$OUT"
OUT=$(run $O "insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status, req_id, base_qty, base_goods) values ('$LX', 'price_change', -10000, 'Giảm giá (giả)', 'approved', '42000000-0000-0000-0000-000000000004', 2, 200000);")
ok "A5 đổi giá với số gốc cũ (2 kg / 200.000): HH86_DU_LIEU_DA_DOI" "$(echo "$OUT" | grep -q HH86_DU_LIEU_DA_DOI && echo t || echo f)" "$OUT"
OUT=$(run $O "insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status, req_id) values ('$LX', 'price_change', -10000, 'Giảm giá (giả)', 'approved', '42000000-0000-0000-0000-000000000005');")
ok "A6 có mã mà thiếu số gốc: HH86_BAD_INPUT" "$(echo "$OUT" | grep -q HH86_BAD_INPUT && echo t || echo f)" "$OUT"
G=$(q "select l.line_amount + coalesce(sum(a.goods_change), 0) from public.order_lines l left join public.order_adjustments a on a.order_line_id = l.id and a.status in ('approved','pending') where l.id = '$LX' group by l.id")
OUT=$(run $O "insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('$LX', 'short', -0.25, 'Giao thiếu (giả, đường cũ)', 'approved');")
ok "A7 không có mã (đường cũ): không qua chốt, ghi được" "$([ "$(qty)" = "1.500" ] && echo t || echo f)" "$OUT"
G=$(q "select l.line_amount + coalesce(sum(a.goods_change), 0) from public.order_lines l left join public.order_adjustments a on a.order_line_id = l.id and a.status in ('approved','pending') where l.id = '$LX' group by l.id")
OUT=$(run $O "insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status, req_id, base_qty, base_goods) values ('$LX', 'short', -0.5, 'Giao thiếu (giả)', 'approved', '42000000-0000-0000-0000-000000000006', 1.5, $G);")
ok "A8 giao thiếu với số gốc đúng (1,5 kg / $G): ghi được, còn 1 kg" "$([ "$(qty)" = "1.000" ] && echo t || echo f)" "$OUT"
ok "Cột mới: orders.dup_ok mặc định false, không trống; đơn cũ giữ false" "$(q "select (select column_default = 'false' and is_nullable = 'NO' from information_schema.columns where table_name = 'orders' and column_name = 'dup_ok') and (select bool_and(not dup_ok) from public.orders where req_id is null)")" ""

echo "Chặn đơn trùng và điều chỉnh trên dữ liệu cũ (SQL, song song): $pass/$((pass + fail)) đạt"
[ "$fail" = 0 ]
