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
# Như trên, nhưng đoạn 1 hủy bỏ (rollback) thay vì chốt.
song_song_bo() {
  ( printf '%s\nbegin;\n%s\nselect pg_sleep(%s);\nrollback;\n' "$(as "$1")" "$2" "$5" | $P >/tmp/dt1.out 2>&1 ) &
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

# ---- Bổ sung (người soát chưa kiểm): cọc và hoàn tiền cùng lúc --------------------------------------------------
# Khách A1 nợ 200.000 (đơn d1 100.000 + đơn d4 100.000), có khoản cọc 150.000 (không gắn đơn).
coc() {
  dung
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; select public.t_giao_don('20000000-0000-0000-0000-0000000000d4')" >/dev/null
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; insert into public.payments (id, customer_id, amount, method, status, is_deposit) values ('30000000-0000-0000-0000-0000000000c1', '$C1', 150000, 'cash', 'confirmed', true)" >/dev/null
}
DU="insert into public.deposit_uses (payment_id, amount, status) values ('30000000-0000-0000-0000-0000000000c1', 100000, 'approved');"
coc
song_song $O "$DU" $K "$DU" 2
ok "C.01 Hai người cùng trừ cọc 100.000 (cọc 150.000): tổng trừ không vượt cọc" "$(q "select coalesce(sum(amount), 0) <= 150000 from public.deposit_uses where status in ('approved', 'pending')")" "đã trừ $(q "select sum(amount) from public.deposit_uses")"
ok "C.02 Nợ khách không âm" "$(q "select coalesce(min(total_outstanding), 0) >= 0 from public.receivable_balances where customer_id = '$C1'")" ""
coc
song_song $O "$DU" $K "insert into public.refunds (kind, payment_id, customer_id, amount, reason, status) values ('deposit', '30000000-0000-0000-0000-0000000000c1', '$C1', 100000, 'Hoàn cọc (giả)', 'pending');" 2
ok "C.03 Trừ cọc 100.000 cùng lúc hoàn cọc 100.000 (cọc 150.000): trừ + hoàn không vượt cọc" "$(q "select (select coalesce(sum(amount), 0) from public.deposit_uses where status in ('approved', 'pending')) + (select coalesce(sum(amount), 0) from public.refunds where status in ('approved', 'pending')) <= 150000")" "trừ $(q "select coalesce(sum(amount),0) from public.deposit_uses"), hoàn $(q "select coalesce(sum(amount),0) from public.refunds")"

# Khách A1 có tiền trả trước 150.000 (trả 250.000, nợ 100.000).
du() {
  dung
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; insert into public.payments (customer_id, amount, method, status) values ('$C1', 250000, 'cash', 'confirmed')" >/dev/null
}
HT="insert into public.refunds (kind, customer_id, amount, reason, status) values ('credit', '$C1', 100000, 'Hoàn tiền dư (giả)', 'pending');"
du
song_song $O "$HT" $K "$HT" 2
ok "H.01 Hai người cùng hoàn 100.000 tiền dư (đang có 150.000): tổng hoàn không vượt" "$(q "select coalesce(sum(amount), 0) <= 150000 from public.refunds where status in ('approved', 'pending')")" "hoàn $(q "select sum(amount) from public.refunds")"
du
song_song $O "$HT" $K "select t_giao_don('20000000-0000-0000-0000-0000000000d5');" 2
ok "H.02 Hoàn 100.000 tiền dư cùng lúc giao đơn mới 100.000 (tự trừ tiền dư): tiền dư không âm" "$(q "select private.credit_free('$C1') >= 0")" "tiền dư còn $(q "select private.credit_free('$C1')"), hoàn $(q "select coalesce(sum(amount),0) from public.refunds")"
ok "H.03 Đơn mới: phần đã trừ tiền dư + phần hoàn không vượt 150.000" "$(q "select (select coalesce(sum(goods_part + surcharge_part), 0) from public.payment_allocations pa join public.receivables r on r.id = pa.receivable_id where r.order_id = '20000000-0000-0000-0000-0000000000d5') + (select coalesce(sum(amount), 0) from public.refunds) <= 150000")" ""

# ---- Codex mục 4: chủ hủy đơn trước, bán hàng ghi trả hàng ngay sau (trong lúc lệnh hủy chưa xong) -------------------
dung
L1=$(q "select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000d1'")
song_song $O "insert into public.delivery_reversals (order_id, customer_id, kind, reason, cancel_kind, status) values ('20000000-0000-0000-0000-0000000000d1', '$C1', 'cancel_order', 'Hủy (giả)', 'failed_delivery', 'approved');" \
          $A "insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code) values ('$L1', 'return', -1, 'Lý do giả', 'changed_mind');" 2
ok "C4.01 Hủy đơn rồi trả hàng sát sau: không có điều chỉnh nào trên đơn đã hủy" "$(q "select not exists (select 1 from public.order_adjustments where order_line_id = '$L1')")" "điều chỉnh: $(q "select count(*) from public.order_adjustments where order_line_id = '$L1'"), trạng thái đơn $(q "select status from public.orders where id = '20000000-0000-0000-0000-0000000000d1'")"
ok "C4.02 Phiên sau bị chặn: đơn không còn ở trạng thái đã giao" "$(grep -q HH86_ADJUST_ONLY_DELIVERED /tmp/dt2.out && echo t || echo f)" "$(grep -m1 ERROR /tmp/dt2.out)"

# ---- Codex mục 11: hai máy của chủ cùng lúc ghi khoản chi đầu tiên và đổi dấu "Lương" của cùng một loại chi phí -----------
loai() { q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; insert into public.expense_categories (name) values ('Loại trống (giả)') returning id" | tail -1; }
THANG="date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date"
dung
CAT=$(loai)
song_song $O "insert into public.monthly_expenses (month, category_id, amount) values ($THANG, $CAT, 1000000);" \
          $O "update public.expense_categories set is_salary = true where id = $CAT;" 2
ok "E.01 Ghi khoản chi đầu tiên trước, đổi dấu Lương sát sau: không có loại vừa có khoản chi vừa bị đổi dấu" "$(q "select not (exists (select 1 from public.monthly_expenses where category_id = $CAT) and (select is_salary from public.expense_categories where id = $CAT))")" "is_salary $(q "select is_salary from public.expense_categories where id = $CAT"), khoản chi $(q "select count(*) from public.monthly_expenses where category_id = $CAT")"
ok "E.02 Phiên đổi dấu bị chặn: loại đã có khoản chi" "$(grep -q HH86_SALARY_FLAG_LOCKED /tmp/dt2.out && echo t || echo f)" "$(grep -m1 ERROR /tmp/dt2.out)"
dung
CAT=$(loai)
song_song $O "update public.expense_categories set is_salary = true where id = $CAT;" \
          $O "insert into public.monthly_expenses (month, category_id, amount) values ($THANG, $CAT, 1000000);" 2
ok "E.03 Đổi dấu Lương trước (loại còn trống), ghi khoản chi sau: cả hai đều được" "$(q "select (select is_salary from public.expense_categories where id = $CAT) and exists (select 1 from public.monthly_expenses where category_id = $CAT)")" "$(grep -m1 ERROR /tmp/dt1.out /tmp/dt2.out)"

# ---- Codex mục 12: hai người cùng ghi tiền thu của một khách, có thể khóa chéo -----------------------------------------
# Khe hở rất ngắn (giữa lúc kiểm khóa ngoại và lúc khóa khách để trừ nợ). Bộ thử chèn một quãng chờ 1 giây vào đúng khe đó
# (chỉ trên cơ sở dữ liệu tạm này) để hai phiên chắc chắn chen nhau như khi máy chủ bận.
dung
$P >/dev/null <<'SQL'
create function public.t_cham() returns trigger language plpgsql as $f$ begin perform pg_sleep(1); return null; end $f$;
create trigger x_cham after insert on public.payments for each row execute function public.t_cham();
SQL
song_song $O "insert into public.payments (customer_id, amount, method, status) values ('$C1', 60000, 'cash', 'confirmed');" \
          $K "insert into public.payments (customer_id, amount, method, status) values ('$C1', 60000, 'transfer', 'confirmed');" 0
ok "P.01 Hai người cùng thu tiền một khách: không khóa chéo (cả hai lần thu đều ghi được)" "$(grep -q -i deadlock /tmp/dt1.out /tmp/dt2.out && echo f || echo t)" "$(grep -h -m1 -i deadlock /tmp/dt1.out /tmp/dt2.out)"
ok "P.02 Đủ hai lần thu, nợ không âm, đã trừ 100.000 và trả trước 20.000" "$(q "select (select count(*) from public.payments where amount = 60000) = 2 and (select coalesce(min(total_outstanding), 0) >= 0 from public.receivable_balances where customer_id = '$C1') and (select sum(goods_part + surcharge_part) from public.payment_allocations) = 100000 and private.credit_free('$C1') = 20000")" "thu $(q "select count(*) from public.payments where amount = 60000") lần, trừ $(q "select sum(goods_part + surcharge_part) from public.payment_allocations"), trả trước $(q "select private.credit_free('$C1')")"

# Hai người cùng bấm "Đã giao" hai đơn của cùng một khách (mỗi lần giao tạo khoản nợ rồi tự trừ trả trước): cùng khe hở.
dung
$P >/dev/null <<'SQL'
create function public.t_cham() returns trigger language plpgsql as $f$ begin perform pg_sleep(1); return null; end $f$;
create function public.t_xac_nhan(oid uuid) returns void language plpgsql as $f$
begin
  insert into public.orders (id, customer_id, status, delivery_on) values (oid, '10000000-0000-0000-0000-0000000000a1', 'draft', private.vn_today());
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values (oid, 'T-CM-1', 1, 100000, 'manual');
  update public.orders set status = 'confirmed' where id = oid;
end $f$;
grant execute on function public.t_xac_nhan(uuid) to authenticated;
SQL
q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; select public.t_xac_nhan('20000000-0000-0000-0000-0000000000e1'); select public.t_xac_nhan('20000000-0000-0000-0000-0000000000e2')" >/dev/null
q "create trigger x_cham after insert on public.receivables for each row execute function public.t_cham()" >/dev/null
song_song $O "update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e1';" \
          $A "update public.orders set status = 'delivered' where id = '20000000-0000-0000-0000-0000000000e2';" 0
ok "P.03 Hai người cùng giao hai đơn của một khách: không khóa chéo, cả hai đơn đã giao" "$(q "select (select count(*) from public.orders where id in ('20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e2') and status = 'delivered') = 2")" "$(grep -h -m1 ERROR /tmp/dt1.out /tmp/dt2.out)"

# ---- 15/12/2026 mục 4: hai phiên cùng ghi hàng hoàn về cho một lần trả 2 kg (dòng 5 kg) -------------------------------
hh_dung() {
  dung
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; select public.t_giao_don_kg('20000000-0000-0000-0000-0000000000f1', 5)" >/dev/null
  LF=$(q "select id from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000f1'")
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status) values ('40000000-0000-0000-0000-0000000000f1', '$LF', 'return', -2, 'Lý do giả', 'changed_mind', 'approved')" >/dev/null
}
RG="insert into public.returned_goods (order_id, adjustment_id, qty, condition) values ('20000000-0000-0000-0000-0000000000f1', '40000000-0000-0000-0000-0000000000f1'"
hh_dung
song_song $O "$RG, 2, 'resell');" $O "$RG, 2, 'resell');" 2
ok "H4.01 Hai phiên cùng ghi 2 kg cho lần trả 2 kg: chỉ một phiên được" "$(q "select (select coalesce(sum(qty), 0) from public.returned_goods where voided_at is null) = 2")" "đã ghi $(q "select coalesce(sum(qty), 0) from public.returned_goods where voided_at is null") kg"
ok "H4.02 Phiên sau bị chặn vì vượt số của lần trả" "$(grep -q HH86_RG_QTY_TOO_MUCH /tmp/dt2.out && echo t || echo f)" "$(grep -m1 ERROR /tmp/dt2.out)"
hh_dung
song_song $O "$RG, 1, 'resell');" $O "$RG, 1, 'resell');" 2
ok "H4.03 Hai phiên cùng ghi 1 kg: cả hai được (đủ 2 kg)" "$(q "select (select coalesce(sum(qty), 0) from public.returned_goods where voided_at is null) = 2")" "$(grep -h -m1 ERROR /tmp/dt1.out /tmp/dt2.out)"
hh_dung
song_song_bo $O "$RG, 2, 'resell');" $O "$RG, 2, 'resell');" 2
ok "H4.04 Phiên trước hủy bỏ: phiên sau ghi 2 kg được" "$(q "select (select coalesce(sum(qty), 0) from public.returned_goods where voided_at is null) = 2")" "$(grep -m1 ERROR /tmp/dt2.out)"

# ---- 15/12/2026 mục 5: thu tiền cùng lúc với bỏ dòng cước (khách chỉ còn nợ cước 70.000) ----------------------------------
cuoc_dung() {
  dung
  q "insert into public.payments (customer_id, amount, method, status) values ('$C1', 100000, 'cash', 'confirmed')" >/dev/null   # trả hết đơn 100.000
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; insert into public.return_shippings (id, order_id, payer_case, amount, method) values ('40000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000d1', 'shop_billed', 70000, 'cash')" >/dev/null
}
THU="insert into public.payments (customer_id, amount, method, status) values ('$C1', 70000, 'transfer', 'confirmed');"
BO="update public.return_shippings set void_reason = 'Ghi nhầm (giả)' where id = '40000000-0000-0000-0000-0000000000c1';"
# Số kiểm: tổng nợ, trả trước, tiền còn kẹt ở khoản nợ đã bỏ (phân bổ ròng; lúc giải phóng máy chủ ghi một phân bổ âm).
KET="(select coalesce(sum(pa.goods_part + pa.surcharge_part), 0) from public.payment_allocations pa join public.receivables r on r.id = pa.receivable_id where r.voided_at is not null)"
kq() { echo "nợ $(q "select coalesce(sum(total_outstanding), 0) from public.receivable_balances where customer_id = '$C1'"), trả trước $(q "select private.credit_free('$C1')"), kẹt $(q "select $KET"); $(grep -h -m1 -i 'ERROR\|deadlock' /tmp/dt1.out /tmp/dt2.out)"; }
# Đạt khi đúng số và không phiên nào báo lỗi (kể cả khóa chéo).
dat() { grep -q -i 'ERROR\|deadlock' /tmp/dt1.out /tmp/dt2.out && { echo f; return; }; q "select (select coalesce(sum(total_outstanding), 0) from public.receivable_balances where customer_id = '$C1') = $1 and private.credit_free('$C1') = $2 and ($KET) = 0"; }
cuoc_dung
song_song $K "$THU" $O "$BO" 2
ok "C5.01 Thu 70.000 trước, bỏ cước sát sau: nợ 0, trả trước 70.000, không tiền kẹt" "$(dat 0 70000)" "$(kq)"
cuoc_dung
song_song $O "$BO" $K "$THU" 2
ok "C5.02 Bỏ cước trước, thu 70.000 sát sau: nợ 0, trả trước 70.000" "$(dat 0 70000)" "$(kq)"
cuoc_dung
song_song_bo $K "$THU" $O "$BO" 2
ok "C5.03 Lần thu bị hủy bỏ, bỏ cước vẫn xong: nợ 0, trả trước 0" "$(dat 0 0)" "$(kq)"
cuoc_dung
song_song_bo $O "$BO" $K "$THU" 2
ok "C5.04 Lệnh bỏ cước bị hủy bỏ, lần thu trừ vào cước: nợ 0, trả trước 0" "$(dat 0 0)" "$(kq)"

# ---- Codex dcef83a mục 5 (16/12/2026): hai phiên CHỦ cùng lúc bỏ hai dòng hàng hỏng khách chịu của cùng một lần trả ----------
# Đơn 1 kg × 100.000, giảm giá 1 đồng (99.999), trả 1 kg; hai dòng hỏng khách chịu 0,5 kg (+50.000 và +49.999). Bỏ cả hai cùng lúc:
# phần khách chịu phải về đúng 0 (trước khi sửa: mỗi phiên đều trừ 49.999 vì chưa thấy phiên kia, còn dư 1 đồng).
hong_dung() {
  dung
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated;
     select public.t_giao_don('20000000-0000-0000-0000-0000000000e1');
     insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status)
       select id, 'price_change', -1, 'Giảm giá (giả)', 'approved' from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000e1';
     insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
       select '40000000-0000-0000-0000-0000000000e1', id, 'return', -1, 'Trả (giả)', 'changed_mind', 'approved' from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000e1';
     insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer)
       select x.id::uuid, '20000000-0000-0000-0000-0000000000e1', l.id, '40000000-0000-0000-0000-0000000000e1', 0.5, 'discard', 'customer'
         from public.order_lines l, (values ('40000000-0000-0000-0000-0000000000f1'), ('40000000-0000-0000-0000-0000000000f2')) x(id)
        where l.order_id = '20000000-0000-0000-0000-0000000000e1' order by x.id;" >/dev/null
}
BEARS="(select coalesce(sum(a.goods_change), 0) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = '20000000-0000-0000-0000-0000000000e1' and a.kind = 'customer_bears')"
hk() { echo "khách chịu còn $(q "select $BEARS"), nợ đơn $(q "select goods_due from public.receivable_balances where order_id = '20000000-0000-0000-0000-0000000000e1' and source_kind = 'order'"), dòng chưa bỏ $(q "select count(*) from public.returned_goods where order_id = '20000000-0000-0000-0000-0000000000e1' and voided_at is null"); $(grep -h -m1 'ERROR' /tmp/dt1.out /tmp/dt2.out)"; }
hong_dung
ok "RG.00 Dựng: khách chịu 99.999 (50.000 + 49.999)" "$(q "select $BEARS = 99999")" "$(hk)"
song_song $O "update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '40000000-0000-0000-0000-0000000000f1';" \
          $O "update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '40000000-0000-0000-0000-0000000000f2';" 2
ok "RG.01 Hai phiên chủ cùng lúc bỏ hai dòng: cả hai dòng đã bỏ, không lỗi" "$(grep -q ERROR /tmp/dt1.out /tmp/dt2.out && echo f || q "select count(*) = 0 from public.returned_goods where order_id = '20000000-0000-0000-0000-0000000000e1' and voided_at is null")" "$(hk)"
ok "RG.02 Phần khách chịu về đúng 0, nợ đơn 0" "$(q "select $BEARS = 0 and (select goods_due from public.receivable_balances where order_id = '20000000-0000-0000-0000-0000000000e1' and source_kind = 'order') = 0")" "$(hk)"
hong_dung
song_song $O "update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '40000000-0000-0000-0000-0000000000f1';" \
          $O "update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '40000000-0000-0000-0000-0000000000f1';" 2
ok "RG.03 Hai phiên chủ cùng bỏ MỘT dòng: phiên sau bị chặn HH86_RG_LOCKED" "$(grep -q HH86_RG_LOCKED /tmp/dt2.out && ! grep -q ERROR /tmp/dt1.out && echo t || echo f)" "$(hk)"
ok "RG.04 Chỉ trừ một lần: khách chịu còn 50.000 (dòng còn lại)" "$(q "select $BEARS = 50000")" "$(hk)"

# Codex b9c7341 mục 2 (thứ tự khóa): phiên B bỏ dòng hàng hỏng khách chịu cũ, phiên A ghi thêm 0,5 kg hàng hỏng của CÙNG lần trả.
# Để luôn ra đúng thứ tự xen kẽ, bài thử cài một quy tắc chỉ để thử: phiên B (đặt t.ngu = 1) ngủ 1,5 giây ngay trước khi ghi điều chỉnh
# khách chịu, tức là sau khi đã khóa lần trả nguồn. Mã cũ: B giữ lần trả rồi chờ dòng đơn, A giữ dòng đơn rồi chờ lần trả: khóa chết.
hong_mot() {
  dung
  q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated;
     select public.t_giao_don('20000000-0000-0000-0000-0000000000e1');
     insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
       select '40000000-0000-0000-0000-0000000000e1', id, 'return', -1, 'Trả (giả)', 'changed_mind', 'approved' from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000e1';
     insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer)
       select '40000000-0000-0000-0000-0000000000f1', '20000000-0000-0000-0000-0000000000e1', l.id, '40000000-0000-0000-0000-0000000000e1', 0.5, 'discard', 'customer'
         from public.order_lines l where l.order_id = '20000000-0000-0000-0000-0000000000e1';" >/dev/null
  q "create function public.t_ngu() returns trigger language plpgsql as \$\$ begin
       if new.kind = 'customer_bears' and current_setting('t.ngu', true) = '1' then perform pg_sleep(1.5); end if; return new; end \$\$;
     create trigger a_t_ngu before insert on public.order_adjustments for each row execute function public.t_ngu();" >/dev/null
}
hong_mot
song_song $O "select set_config('t.ngu', '1', false); update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '40000000-0000-0000-0000-0000000000f1';" \
          $O "insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer)
                select '40000000-0000-0000-0000-0000000000f3', '20000000-0000-0000-0000-0000000000e1', l.id, '40000000-0000-0000-0000-0000000000e1', 0.5, 'discard', 'customer'
                  from public.order_lines l where l.order_id = '20000000-0000-0000-0000-0000000000e1';" 0
ok "RG.05 Ghi thêm và bỏ dòng cùng lần trả cùng lúc: không khóa chết, cả hai chạy được" "$(grep -q ERROR /tmp/dt1.out /tmp/dt2.out && echo f || echo t)" "$(hk)"
ok "RG.06 Dòng cũ đã bỏ, dòng mới còn; khách chịu = phần của dòng còn lại, nợ đơn khớp" "$(q "select (select count(*) from public.returned_goods where id = '40000000-0000-0000-0000-0000000000f1' and voided_at is not null) = 1
   and (select count(*) from public.returned_goods where id = '40000000-0000-0000-0000-0000000000f3' and voided_at is null) = 1
   and $BEARS = 50000 and (select goods_due from public.receivable_balances where order_id = '20000000-0000-0000-0000-0000000000e1' and source_kind = 'order') = 50000")" "$(hk)"

# Codex 2a2d04a mục 2: phiên chủ duyệt yêu cầu trả A và còn giữ giao dịch; cùng lúc phiên kế toán TỪ CHỐI yêu cầu trả B của cùng đơn.
# Từ chối không đổi số tiền nên không được chờ khóa dòng đơn (dễ khóa chéo). Phiên kế toán đặt chờ khóa tối đa 1 giây: mã cũ lỗi hết giờ chờ.
dung
q "select set_config('request.jwt.claim.sub', '$O', false); set role authenticated; select public.t_giao_don_kg('20000000-0000-0000-0000-0000000000e2', 10)" >/dev/null
for x in a b; do
  q "select set_config('request.jwt.claim.sub', '$A', false); set role authenticated;
     insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status)
       select '40000000-0000-0000-0000-0000000000${x}2', id, 'return', -1, 'Trả (giả)', 'changed_mind', 'pending' from public.order_lines where order_id = '20000000-0000-0000-0000-0000000000e2';" >/dev/null
done
song_song $O "update public.order_adjustments set status = 'approved' where id = '40000000-0000-0000-0000-0000000000a2';" \
          $K "set local lock_timeout = '1s'; update public.order_adjustments set status = 'rejected' where id = '40000000-0000-0000-0000-0000000000b2';" 3
ok "TC.01 Chủ đang duyệt A (giữ giao dịch), kế toán từ chối B cùng đơn: không phải chờ khóa, không lỗi" "$(grep -q ERROR /tmp/dt2.out && echo f || echo t)" "$(grep -h -m1 ERROR /tmp/dt2.out)"
ok "TC.02 A đã duyệt, B đã từ chối" "$(q "select (select status from public.order_adjustments where id = '40000000-0000-0000-0000-0000000000a2') = 'approved'
   and (select status from public.order_adjustments where id = '40000000-0000-0000-0000-0000000000b2') = 'rejected'")" "$(q "select string_agg(status::text, ',' order by id) from public.order_adjustments where id in ('40000000-0000-0000-0000-0000000000a2','40000000-0000-0000-0000-0000000000b2')")"

# ---- Số gốc và mã lần ghi (chủ DUYỆT 27/12/2026): hai máy cùng thấy một số rồi cùng lưu -------------------------
# Đơn 9f chưa giao, 1 kg × 100.000. GOC: số cả hai máy đã thấy.
OF=20000000-0000-0000-0000-00000000009f; LF=30000000-0000-0000-0000-00000000009f
GOC="{\"tong\":100000,\"dong\":[{\"id\":\"$LF\",\"sku\":\"T-CM-1\",\"qty\":\"1.000\",\"goods\":100000}]}"
don_moi() { dung; q "insert into public.orders (id, customer_id, status, delivery_on) values ('$OF', '$C1', 'confirmed', private.vn_today()); insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('$LF', '$OF', 'T-CM-1', 1, 100000, 'manual');" >/dev/null; }
don_moi
song_song $O "update public.order_lines set qty_ordered = 7, so_goc = '$GOC' where id = '$LF';" $A "update public.order_lines set unit_price = 110000, so_goc = '$GOC' where id = '$LF';" 2
ok "SG.01 Hai máy cùng sửa một dòng: máy sau bị từ chối, giữ 7 kg × 100.000" "$(grep -q HH86_DU_LIEU_DA_DOI /tmp/dt2.out && q "select qty_ordered = 7 and unit_price = 100000 from public.order_lines where id = '$LF'" || echo f)" "$(head -3 /tmp/dt2.out)"
don_moi
song_song $O "update public.order_lines set qty_ordered = 7, so_goc = '$GOC' where id = '$LF';" $A "update public.orders set status = 'delivered', so_goc = '$GOC' where id = '$OF';" 2
ok "SG.02 Đang sửa số lượng thì máy kia bấm Đã giao theo số cũ: từ chối, đơn chưa giao" "$(grep -q HH86_DU_LIEU_DA_DOI /tmp/dt2.out && q "select status = 'confirmed' from public.orders where id = '$OF'" || echo f)" "$(head -3 /tmp/dt2.out)"
don_moi
song_song $O "update public.order_lines set qty_ordered = 7 where id = '$LF';" $A "update public.orders set status = 'delivered', so_goc = '$GOC' where id = '$OF';" 2
ok "SG.03 Như trên, máy đang sửa là app cũ (không gửi số gốc): vẫn không giao theo số cũ, không khóa chết" "$(grep -q HH86_DU_LIEU_DA_DOI /tmp/dt2.out && ! grep -q ERROR /tmp/dt1.out && q "select status = 'confirmed' from public.orders where id = '$OF'" || echo f)" "$(hk)"
don_moi
T="insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source, so_goc) values ('$OF', 'T-CM-1', 2, 100000, 'manual', '$GOC');"
song_song $O "$T" $O "$T" 2
ok "SG.04 Thêm cùng một dòng hai lần cùng lúc: chỉ một dòng được thêm" "$(grep -q HH86_DU_LIEU_DA_DOI /tmp/dt2.out && q "select count(*) = 2 from public.order_lines where order_id = '$OF'" || echo f)" "$(head -3 /tmp/dt2.out)"
don_moi
q "update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'failed_delivery' where id = '$OF'" >/dev/null
T="insert into public.return_shippings (order_id, payer_case, amount, method, req_id) values ('$OF', 'shop_absorbed', 20000, 'cash', '40000000-0000-0000-0000-00000000009f');"
song_song $O "$T" $O "$T" 2
ok "SG.05 Cùng một lần ghi cước gửi hai lần cùng lúc: một dòng, lần sau báo đã ghi" "$(grep -q HH86_REQ_ID_DONE /tmp/dt2.out && q "select count(*) = 1 from public.return_shippings where order_id = '$OF'" || echo f)" "$(head -3 /tmp/dt2.out)"
T() { echo "insert into public.returned_goods (order_id, order_line_id, qty, condition, req_id) values ('$OF', '$LF', 0.5, 'resell', '40000000-0000-0000-0000-0000000000$1');"; }
song_song $O "$(T 97)" $O "$(T 98)" 2
ok "SG.06 Hai máy cùng ghi một lần hàng về: máy sau được hỏi lại, một dòng" "$(grep -q HH86_NGHI_TRUNG /tmp/dt2.out && q "select count(*) = 1 from public.returned_goods where order_id = '$OF'" || echo f)" "$(head -3 /tmp/dt2.out)"

# ---- Duyệt, điều chỉnh theo đúng số đã xem (Codex soát 59e8932, 27/12/2026) ------------------------------------
# Đơn 9f: 5 kg × 100.000, đã giao, có yêu cầu trả 2 kg chờ duyệt (a9). XEM: số cả hai máy đã thấy.
YC=40000000-0000-0000-0000-0000000000a9
TRA_KHAC="insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('$LF', 'return', -1.8, 'Trả (giả)', 'other', 'approved');"
don_giao() { dung; q "insert into public.orders (id, customer_id, status, delivery_on) values ('$OF', '$C1', 'confirmed', private.vn_today()); insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('$LF', '$OF', 'T-CM-1', 5, 100000, 'manual'); update public.orders set status = 'delivered' where id = '$OF';
  insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code) values ('$YC', '$LF', 'return', -2, 'Trả (giả)', 'other');" >/dev/null
  XEM=$(q "select jsonb_build_object('giao', delivered_at, 'lich', jsonb_build_array('$YC:pending')) from public.orders where id = '$OF'"); DUYET="select public.hh86_ghi_duyet_dieu_chinh('[\"$YC\"]', '$XEM');"; }
con() { q "select 5 + coalesce(sum(qty_change) filter (where status = 'approved'), 0) from public.order_adjustments where order_line_id = '$LF'"; }
don_giao; song_song $O "$TRA_KHAC" $O "$DUYET" 2
ok "SX.01 Máy khác đang ghi trả 1,8 kg (chưa chốt) thì bấm duyệt trả 2 kg: chờ rồi từ chối, còn 3,2 kg" "$(grep -q HH86_DU_LIEU_DA_DOI /tmp/dt2.out && [ "$(con)" = 3.200 ] && echo t || echo f)" "$(con) $(head -3 /tmp/dt2.out)"
don_giao; song_song_bo $O "$TRA_KHAC" $O "$DUYET" 2
ok "SX.02 Lần trả kia bị hủy bỏ: duyệt được, còn 3 kg" "$([ "$(con)" = 3.000 ] && echo t || echo f)" "$(con) $(head -3 /tmp/dt2.out)"
don_giao; song_song $O "$DUYET" $K "$DUYET" 2
ok "SX.03 Hai máy cùng duyệt một yêu cầu: duyệt đúng một lần, máy sau bị từ chối, không khóa chết" "$(grep -q HH86_DU_LIEU_DA_DOI /tmp/dt2.out && ! grep -q ERROR /tmp/dt1.out && [ "$(con)" = 3.000 ] && echo t || echo f)" "$(con) $(hk)"
don_giao; song_song $O "$DUYET" $K "set local lock_timeout = '1s'; update public.order_adjustments set status = 'rejected' where id = '$YC';" 2
ok "SX.04 Đang duyệt thì máy kia từ chối đúng yêu cầu đó: chỉ một kết quả" "$([ "$(con)" = 3.000 ] && grep -q ERROR /tmp/dt2.out && echo t || echo f)" "$(con) $(hk)"

# Trả hàng gửi đúng số của lần giao cũ trong lúc máy khác đang đưa đơn về rồi giao lại y hệt (lỗi 2).
don_moi() { dung; q "insert into public.orders (id, customer_id, status, delivery_on) values ('$OF', '$C1', 'confirmed', private.vn_today()); insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('$LF', '$OF', 'T-CM-1', 5, 100000, 'manual'); update public.orders set status = 'delivered' where id = '$OF';" >/dev/null
  XEM=$(q "select jsonb_build_object('giao', delivered_at, 'lich', '[]'::jsonb) from public.orders where id = '$OF'"); }
VE_GIAO="insert into public.delivery_reversals (order_id, kind, reason, status) values ('$OF', 'undo_delivery', 'Giả', 'approved'); update public.orders set status = 'delivered' where id = '$OF';"
tra2() { echo "select public.hh86_ghi_tra_hang('$YC', '$LF', 2, 'Trả (giả)', 'other', 'approved', null, 5, 500000, '$XEM');"; }
don_moi; song_song $O "$VE_GIAO" $O "$(tra2)" 2
ok "SX.05 Máy khác đang đưa về và giao lại y hệt (chưa chốt), máy này trả 2 kg theo lần giao cũ: chờ rồi từ chối, còn 5 kg" "$(grep -q HH86_DU_LIEU_DA_DOI /tmp/dt2.out && [ "$(con)" = 5 ] && echo t || echo f)" "$(con) $(hk)"
don_moi; song_song $O "$(tra2)" $O "$VE_GIAO" 2
ok "SX.06 Trả trước, đưa về sau: lần trả được ghi đúng một lần, không khóa chết" "$([ "$(q "select count(*) from public.order_adjustments where order_line_id = '$LF'")" = 1 ] && ! grep -qi deadlock /tmp/dt1.out /tmp/dt2.out && echo t || echo f)" "$(con) $(hk)"

# Cước gửi/hoàn ghi trùng từ hai máy cùng lúc (20261228470000, 27/12/2026): hai lần ghi riêng, và một lần ghi kèm trả hàng.
cuoc() { echo "insert into public.return_shippings (order_id, payer_case, amount, method, req_id) values ('$OF', 'shop_billed', 30000, 'cash', '40000000-0000-0000-0000-0000000000$1');"; }
phi() { q "select coalesce(sum(goods_due), 0) from public.receivable_balances where order_id = '$OF' and source_kind = 'fee'"; }
TRA_CUOC="select public.hh86_ghi_tra_hang('$YC', '$LF', 2, 'Trả (giả)', 'other', 'approved', '{\"payer_case\": \"shop_billed\", \"amount\": 30000, \"method\": \"cash\"}');"
don_moi; song_song $O "$(cuoc b1)" $O "$(cuoc b2)" 2
ok "SX.07 Hai máy cùng ghi cước 30.000: máy sau được hỏi lại, khách nợ phí 30.000" "$(grep -q HH86_NGHI_TRUNG /tmp/dt2.out && [ "$(phi)" = 30000 ] && echo t || echo f)" "$(phi) $(hk)"
don_moi; song_song $O "$TRA_CUOC" $O "$(cuoc b2)" 2
ok "SX.08 Máy khác đang trả hàng kèm cước 30.000 (chưa chốt): máy này chờ rồi được hỏi lại" "$(grep -q HH86_NGHI_TRUNG /tmp/dt2.out && [ "$(phi)" = 30000 ] && echo t || echo f)" "$(phi) $(hk)"
don_moi; song_song $O "$(cuoc b1)" $O "$TRA_CUOC" 2
ok "SX.09 Ghi cước trước, trả hàng kèm cước sau: đường ghi kèm giữ như trước, không khóa chết" "$([ "$(phi)" = 60000 ] && [ "$(con)" = 3.000 ] && ! grep -qi deadlock /tmp/dt1.out /tmp/dt2.out && echo t || echo f)" "$(phi) $(con) $(hk)"

echo "Thao tác đồng thời: $pass đạt, $fail không đạt"
sudo -u postgres dropdb --if-exists $DB 2>/dev/null
[ $fail -eq 0 ]
