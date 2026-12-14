#!/bin/bash
# Bộ thử thao tác đồng thời (soát chéo 14/12/2026): hai phiên cùng ghi một lúc, kiểm máy chủ không để số sai.
# Dựng một cơ sở dữ liệu TẠM trên máy làm việc (Postgres cục bộ) từ stub Supabase + toàn bộ migrations, chỉ dữ liệu giả.
# Không chạy trên bản chạy thử hay bản thật. Chạy: bash supabase/tests/dong_thoi/chay.sh
set -u
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd)
DB=hh86_dong_thoi
P="sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d $DB"
pass=0; fail=0
ok() { if [ "$2" = "t" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1 ($3)"; fi; }
q() { $P -Atc "$1"; }
as() { echo "select set_config('request.jwt.claim.sub', '$1', false); set role authenticated;"; }

dung() {
  sudo -u postgres dropdb --if-exists $DB 2>/dev/null; sudo -u postgres createdb $DB
  $P < "$DIR/stub_supabase.sql" >/dev/null 2>&1
  for f in "$ROOT"/supabase/migrations/*.sql; do $P < "$f" >/dev/null || { echo "LỖI dựng: $(basename $f)"; exit 2; }; done
  $P < "$DIR/du_lieu_gia.sql" >/dev/null || { echo "LỖI dữ liệu giả"; exit 2; }
}
# Chạy hai đoạn SQL song song: đoạn 1 giữ giao dịch $3 giây rồi mới chốt, đoạn 2 bắt đầu sau 0,5 giây.
song_song() {
  ( printf '%s\nbegin;\n%s\nselect pg_sleep(%s);\ncommit;\n' "$(as "$1")" "$2" "$5" | $P >/tmp/dt1.out 2>&1 ) &
  sleep 0.5
  ( printf '%s\nbegin;\n%s\ncommit;\n' "$(as "$3")" "$4" | $P >/tmp/dt2.out 2>&1 ) &
  wait
}
O=00000000-0000-0000-0000-00000000000a; K=00000000-0000-0000-0000-00000000000b; A=00000000-0000-0000-0000-00000000000c
C1=10000000-0000-0000-0000-0000000000a1

# ---- Mục 2: hai người cùng thu tiền một khoản nợ 100.000 -------------------------------------------------------
dung
song_song $O "insert into public.payments (customer_id, amount, method, status) values ('$C1', 100000, 'cash', 'confirmed');" \
          $K "insert into public.payments (customer_id, amount, method, status) values ('$C1', 100000, 'transfer', 'confirmed');" 2
ok "2.01 Hai người thu cùng lúc: nợ khách không âm" "$(q "select coalesce(min(total_outstanding), 0) >= 0 from public.receivable_balances where customer_id = '$C1'")" "$(q "select string_agg(total_outstanding::text, ',') from public.receivable_balances where customer_id = '$C1'")"
ok "2.02 Tổng đã trừ vào nợ = 100.000, phần còn lại thành trả trước 100.000" "$(q "select (select sum(goods_part + surcharge_part) from public.payment_allocations) = 100000 and private.credit_free('$C1') = 100000")" "$(q "select sum(goods_part + surcharge_part) from public.payment_allocations")"
ok "2.03 Phiên sau không lỗi (chờ phiên trước xong)" "$(grep -q ERROR /tmp/dt2.out && echo f || echo t)" "$(cat /tmp/dt2.out | head -2)"

# ---- Mục 2: tiền trả trước tự trừ vào nợ mới, cùng lúc với một lần thu ------------------------------------------
dung
q "insert into public.payments (customer_id, amount, method, status) values ('$C1', 200000, 'cash', 'confirmed')" >/dev/null   # trả 200.000: trừ nợ 100.000, dư 100.000
q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; select private.apply_customer_credit('$C1')" >/dev/null 2>&1
# Đơn mới 100.000 giao (máy chủ tự trừ trả trước), cùng lúc kế toán thu 100.000.
song_song $O "select t_giao_don('20000000-0000-0000-0000-0000000000d2');" \
          $K "insert into public.payments (customer_id, amount, method, status) values ('$C1', 100000, 'transfer', 'confirmed');" 2
ok "2.04 Giao đơn (trừ trả trước) cùng lúc thu tiền: nợ không âm" "$(q "select coalesce(min(total_outstanding), 0) >= 0 from public.receivable_balances where customer_id = '$C1'")" "$(q "select string_agg(total_outstanding::text, ',') from public.receivable_balances where customer_id = '$C1'")"
ok "2.05 Tiền khách: đã trả 300.000 = nợ 200.000 + trả trước 100.000" "$(q "select (select coalesce(sum(total_outstanding),0) from public.receivable_balances where customer_id = '$C1') = 0 and private.credit_free('$C1') = 100000")" "trả trước $(q "select private.credit_free('$C1')")"

# ---- Mục 8b: bán hàng ghi trả hàng cùng lúc chủ hủy cả đơn ------------------------------------------------------
dung
L1=$(q "select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000d1'")
song_song $A "insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code) values ('$L1', 'return', -1, 'Lý do giả', 'changed_mind');" \
          $O "insert into public.delivery_reversals (order_id, customer_id, kind, reason, status) values ('20000000-0000-0000-0000-0000000000d1', '$C1', 'cancel_order', 'Hủy (giả)', 'approved');" 2
ok "8.20 Trả hàng và hủy đơn cùng lúc: không có cả đơn đã hủy lẫn trả hàng đang chờ" "$(q "select not (exists (select 1 from public.orders where id = '20000000-0000-0000-0000-0000000000d1' and status = 'cancelled') and exists (select 1 from public.order_adjustments where order_line_id = '$L1' and status = 'pending'))")" "trạng thái $(q "select status from public.orders where id = '20000000-0000-0000-0000-0000000000d1'"), chờ $(q "select count(*) from public.order_adjustments where order_line_id = '$L1' and status = 'pending'")"
ok "8.21 Phiên sau bị chặn với lý do có trả hàng đang chờ" "$(grep -q HH86_REVERSAL_ADJ_PENDING /tmp/dt2.out && echo t || echo f)" "$(grep -m1 ERROR /tmp/dt2.out)"

# ---- Mục 1: hai người cùng ghi trả 6 kg trên dòng 10 kg ----------------------------------------------------------
dung
q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; select public.t_giao_don_kg('20000000-0000-0000-0000-0000000000d3', 10)" >/dev/null
L3=$(q "select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000d3'")
song_song $O "insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('$L3', 'return', -6, 'Lý do giả', 'changed_mind', 'approved');" \
          $K "insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('$L3', 'return', -6, 'Lý do giả', 'changed_mind', 'approved');" 2
ok "1.30 Hai người cùng ghi trả 6 kg (dòng 10 kg): đơn không âm" "$(q "select private.order_sku_qty('20000000-0000-0000-0000-0000000000d3', 'T-CM-1') >= 0")" "còn $(q "select private.order_sku_qty('20000000-0000-0000-0000-0000000000d3', 'T-CM-1')") kg"

echo "Thao tác đồng thời: $pass đạt, $fail không đạt"
sudo -u postgres dropdb --if-exists $DB 2>/dev/null
[ $fail -eq 0 ]
