#!/usr/bin/env bash
# Bài thử chốt nghi trùng TRONG giao dịch ghi (19/12/2026, chủ DUYỆT sau Codex soát 27d793e..70a3fe3 lỗi 1).
# Chạy trong MỘT CỤM PostgreSQL TẠM, BIỆT LẬP (initdb vào thư mục tạm mới, cổng riêng, chỉ nghe 127.0.0.1); xóa khi xong.
# Không chạm Supabase. Dữ liệu giả.
#  N1. Hai giao dịch song song, cùng khách, cùng số tiền, mã lần ghi khác nhau: chỉ MỘT dòng; giao dịch sau bị từ chối HH86_NGHI_TRUNG.
#  N2. Ca 504: giao dịch đầu chưa xong (còn chạy 3 giây), mở ô mới ghi lại (mã mới): bị từ chối SAU khi giao dịch đầu hoàn tất.
#  N3. Gửi lại cùng mã (giao dịch đầu đã xong): HH86_REQ_ID_DONE (trả dòng cũ), không phải nghi trùng.
#  N4. Có xác nhận (dup_ok = true, cùng mã của lần bị từ chối): ghi được dòng thứ hai.
#  N5. Chi phí tháng song song cùng tháng + loại + số tiền: một dòng; chi phí đơn song song cùng đơn + loại + số tiền: một dòng.
#  N6. Khác khách / khác số tiền / khác loại (cọc với khoản thu): không bị chặn.
#  N7. Trừ cọc và hoàn tiền: cùng khách, cùng số tiền, mã mới -> HH86_NGHI_TRUNG; chi tiết lỗi có thời điểm và số tiền của khoản cũ.
#  N8. Dòng cũ: cột dup_ok mặc định false.
#  Từ 21/12/2026 (số dư lúc mở ô): N1, N2 phiên sau đọc số dư trước khi phiên đầu xong -> HH86_SO_DU_DOI (chốt số dư trước nghi trùng);
#      N1b: hai lần ghi cọc song song (tiền trả trước không đổi) -> phiên sau HH86_NGHI_TRUNG.
#  T1-T4 (Codex 70a3fe3 lỗi 5, migration 20261219200000): khoản thu có ngày thu rơi vào tháng đã chốt bị từ chối HH86_MONTH_CLOSED
#      (chủ và bán hàng); ngày hôm nay vẫn ghi được; mở lại tháng thì ghi lùi ngày được.
#  Q1-Q5 (Codex 70a3fe3..ae40cd8 lỗi 1, migration 20261220100000): người không có quyền thêm dòng chỉ nhận lỗi quyền (42501), không
#      thấy gì về khoản cũ (không HH86_NGHI_TRUNG, không số tiền, không thời điểm, không HH86_REQ_ID_DONE / CONFLICT):
#      Q1 kế toán gửi khoản Lương trùng khoản Lương của chủ; Q2 kế toán gửi lại đúng mã lần ghi của chủ; Q3 bán hàng ghi khoản thu
#      cho khách không thuộc mình, trùng khoản của chủ; Q4 kế toán ghi chi phí đơn trùng khoản của chủ; Q5 người có quyền vẫn bị chặn nghi trùng.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
CTL=$(mktemp -d /tmp/hh86-ngt-XXXXXX)
DATA=$(mktemp -d /tmp/hh86-ngt-data-XXXXXX)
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
sudo -u postgres createdb -h "$DATA" -p "$PORT" hh86_ngt
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d hh86_ngt"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "$DT/du_lieu_gia.sql" >/dev/null
# Số dư lúc mở ô (21/12/2026): mọi lần ghi tiền có mã lần ghi phải gửi so_du_luc_mo. Bài thử đọc số dư thật NGAY TRONG câu lệnh ghi
# (như app vừa mở ô); hai phiên song song thì phiên sau đọc số dư TRƯỚC khi phiên đầu xong (xem N1, N2).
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
O=00000000-0000-0000-0000-00000000000a; K=00000000-0000-0000-0000-00000000000b
C1=10000000-0000-0000-0000-0000000000a1; O1=20000000-0000-0000-0000-0000000000d1
# Hai phiên song song: phiên 1 giữ giao dịch $5 giây rồi commit; phiên 2 bắt đầu sau 0,5 giây. Ghi giờ kết thúc từng phiên.
song_song() {
  ( printf '%s\nbegin;\n%s\nselect pg_sleep(%s);\ncommit;\n' "$(as "$1")" "$2" "$5" | $P -v ON_ERROR_STOP=0 >"$CTL/s1.out" 2>&1; date +%s.%N > "$CTL/s1.end" ) &
  sleep 0.5
  ( printf '%s\nbegin;\n%s\ncommit;\n' "$(as "$3")" "$4" | $P -v ON_ERROR_STOP=0 >"$CTL/s2.out" 2>&1; date +%s.%N > "$CTL/s2.end" ) &
  wait
}
pay() { echo "insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo${4:+, dup_ok}) values ('$C1', $1, '$2', 'confirmed', '$3', public.t_so_du('$C1', true)${4:+, $4});"; }
dep() { echo "insert into public.payments (customer_id, amount, method, status, is_deposit, req_id, so_du_luc_mo) values ('$C1', $1, 'cash', 'confirmed', true, '$2', public.t_so_du('$C1', false));"; }
R1=31000000-0000-0000-0000-000000000001; R2=31000000-0000-0000-0000-000000000002; R3=31000000-0000-0000-0000-000000000003
R4=31000000-0000-0000-0000-000000000004

# N1
song_song $O "$(pay 77000 cash $R1)" $K "$(pay 77000 transfer $R2)" 2
ok "N1 hai giao dịch song song cùng khách, cùng 77.000, mã khác: chỉ MỘT dòng" "$(q "select count(*) = 1 from public.payments where amount = 77000")" "$(q "select count(*) from public.payments where amount = 77000")"
ok "N1 phiên đầu ghi được" "$(grep -q ERROR "$CTL/s1.out" && echo f || echo t)" "$(grep -m1 ERROR "$CTL/s1.out" || true)"
# Từ 21/12/2026: phiên sau đọc công nợ lúc phiên đầu chưa xong; sau khi khóa theo khách, công nợ thật đã đổi -> HH86_SO_DU_DOI
# (chốt số dư chạy TRƯỚC chốt nghi trùng). Nghi trùng song song vẫn kiểm ở N1b (tiền cọc: tiền trả trước không đổi).
ok "N1 phiên sau bị từ chối vì số dư đã đổi (HH86_SO_DU_DOI)" "$(grep -q 'ERROR:  HH86_SO_DU_DOI' "$CTL/s2.out" && echo t || echo f)" "$(head -3 "$CTL/s2.out")"
song_song $O "$(dep 66000 31000000-0000-0000-0000-000000000016)" $K "$(dep 66000 31000000-0000-0000-0000-000000000017)" 2
ok "N1b hai lần ghi cọc song song cùng 66.000 (tiền trả trước không đổi): chỉ MỘT dòng" "$(q "select count(*) = 1 from public.payments where amount = 66000")" "$(q "select count(*) from public.payments where amount = 66000")"
ok "N1b phiên sau bị từ chối nghi trùng (HH86_NGHI_TRUNG)" "$(grep -q 'ERROR:  HH86_NGHI_TRUNG' "$CTL/s2.out" && echo t || echo f)" "$(head -3 "$CTL/s2.out")"
ok "N1b lỗi kèm khoản cũ: 66.000 và thời điểm" "$(grep -q 'DETAIL:  {"at" : "[0-9-]*T\{0,1\}[ 0-9:.+-]*", "amount" : 66000' "$CTL/s2.out" && echo t || echo f)" "$(grep DETAIL "$CTL/s2.out" || true)"

# N2: giao dịch đầu chạy 3 giây (504 ở app), ô mới ghi lại sau 0,5 giây với mã mới
song_song $O "$(pay 88000 cash $R3)" $O "$(pay 88000 cash $R4)" 3
ok "N2 ca 504: chỉ MỘT dòng 88.000" "$(q "select count(*) = 1 from public.payments where amount = 88000")" "$(q "select count(*) from public.payments where amount = 88000")"
ok "N2 lần ghi lại (ô mới, đọc số dư lúc lần đầu chưa xong) bị từ chối vì số dư đã đổi" "$(grep -q 'ERROR:  HH86_SO_DU_DOI' "$CTL/s2.out" && echo t || echo f)" "$(head -3 "$CTL/s2.out")"
ok "N2 lần ghi lại chỉ trả lời SAU khi giao dịch đầu hoàn tất (chờ khóa theo khách)" "$(awk -v a="$(cat "$CTL/s1.end")" -v b="$(cat "$CTL/s2.end")" 'BEGIN{print (b >= a - 0.05) ? "t" : "f"}')" "s1 $(cat "$CTL/s1.end"), s2 $(cat "$CTL/s2.end")"

# N3: gửi lại cùng mã R3
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(pay 88000 cash $R3)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N3 gửi lại cùng mã: HH86_REQ_ID_DONE (dòng cũ), không phải nghi trùng" "$(echo "$OUT" | grep -q 'HH86_REQ_ID_DONE' && echo t || echo f)" "$OUT"

# N4: xác nhận "Vẫn ghi": cùng mã R4 (lần bị từ chối không ghi gì), dup_ok = true
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(pay 88000 cash $R4 true)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N4 có xác nhận: ghi được dòng thứ hai (cùng mã của lần bị từ chối)" "$(q "select count(*) = 2 and bool_or(dup_ok) and count(*) filter (where dup_ok) = 1 from public.payments where amount = 88000")" "$OUT"
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(pay 88000 cash $R4 true)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N4 gửi lại lần đã xác nhận: HH86_REQ_ID_DONE, vẫn 2 dòng" "$(echo "$OUT" | grep -q HH86_REQ_ID_DONE && q "select count(*) = 2 from public.payments where amount = 88000")" "$OUT"

# N5: chi phí tháng, chi phí đơn song song
CAT=$(q "select id from public.expense_categories where not is_salary order by id limit 1")
ME() { echo "insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, $CAT, 123000, '$1');"; }
song_song $O "$(ME 31000000-0000-0000-0000-000000000005)" $O "$(ME 31000000-0000-0000-0000-000000000006)" 2
ok "N5 chi phí tháng song song cùng tháng + loại + 123.000: một dòng, phiên sau nghi trùng" "$(q "select count(*) = 1 from public.monthly_expenses where amount = 123000")$(grep -q 'HH86_NGHI_TRUNG' "$CTL/s2.out" && echo '' || echo x)" "$(head -2 "$CTL/s2.out")"
OE() { echo "insert into public.order_expenses (order_id, kind, amount, req_id) values ('$O1', 'ice', 45000, '$1');"; }
song_song $O "$(OE 31000000-0000-0000-0000-000000000007)" $O "$(OE 31000000-0000-0000-0000-000000000008)" 2
ok "N5 chi phí đơn song song cùng đơn + loại + 45.000: một dòng, phiên sau nghi trùng" "$(q "select count(*) = 1 from public.order_expenses where amount = 45000")$(grep -q 'HH86_NGHI_TRUNG' "$CTL/s2.out" && echo '' || echo x)" "$(head -2 "$CTL/s2.out")"
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(OE 31000000-0000-0000-0000-000000000009 | sed "s/'ice'/'foam'/")" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N6 chi phí đơn khác loại (foam) cùng số tiền: ghi được" "$(q "select count(*) = 1 from public.order_expenses where amount = 45000 and kind = 'foam'")" "$OUT"

# N6: khác số tiền, cọc với khoản thu
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(pay 77001 cash 31000000-0000-0000-0000-000000000010)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N6 khác số tiền (77.001): ghi được" "$(q "select count(*) = 1 from public.payments where amount = 77001")" "$OUT"
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(dep 77000 31000000-0000-0000-0000-000000000011)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N6 tiền cọc 77.000 (khác loại với khoản thu 77.000): ghi được" "$(q "select count(*) = 1 from public.payments where amount = 77000 and is_deposit")" "$OUT"

# N7: trừ cọc, hoàn tiền (giao thêm một đơn 100.000 để khách còn nợ)
printf '%s\nselect public.t_giao_don_kg('"'20000000-0000-0000-0000-0000000000e1'"', 10);\n' "$(as $O)" | $P -v ON_ERROR_STOP=1 >/dev/null
DEP=$(q "select id from public.payments where amount = 77000 and is_deposit")
DUSE() { echo "insert into public.deposit_uses (payment_id, amount, status, req_id, so_du_luc_mo) values ('$DEP', 5000, 'approved', '$1', public.t_so_du('$C1', true));"; }
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(DUSE 31000000-0000-0000-0000-000000000012)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
OUT2=$(printf '%s\n%s\n' "$(as $O)" "$(DUSE 31000000-0000-0000-0000-000000000013)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N7 trừ cọc lần 2 cùng khách, cùng 5.000, mã mới: HH86_NGHI_TRUNG, vẫn 1 dòng" "$(echo "$OUT2" | grep -q HH86_NGHI_TRUNG && q "select count(*) = 1 from public.deposit_uses where amount = 5000")" "$OUT | $OUT2"
RF() { echo "insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('$C1', 'deposit', '$DEP', 3000, 'cash', 'Hoàn (giả)', 'approved', '$1', public.t_so_du('$C1', false), public.t_coc('$DEP'));"; }
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(RF 31000000-0000-0000-0000-000000000014)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
OUT2=$(printf '%s\n%s\n' "$(as $O)" "$(RF 31000000-0000-0000-0000-000000000015)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "N7 hoàn tiền lần 2 cùng khách, cùng 3.000, mã mới: HH86_NGHI_TRUNG kèm số tiền cũ, vẫn 1 dòng" "$(echo "$OUT2" | grep -q 'HH86_NGHI_TRUNG' && echo "$OUT2" | grep -q '"amount" : 3000' && q "select count(*) = 1 from public.refunds where amount = 3000")" "$OUT | $OUT2"

# N8
ok "N8 cột dup_ok có ở 5 bảng, mặc định false, không trống" "$(q "select count(*) = 5 from information_schema.columns where table_schema = 'public' and column_name = 'dup_ok' and column_default = 'false' and is_nullable = 'NO' and table_name in ('payments','order_expenses','monthly_expenses','deposit_uses','refunds')")" ""
ok "N8 dòng cũ (không có mã lần ghi, dữ liệu giả có sẵn) giữ mặc định false" "$(q "select coalesce(bool_and(not dup_ok), true) from public.payments where req_id is null")" ""

# T1-T4: khoản thu vào tháng đã chốt
PM=$(q "select (date_trunc('month', private.vn_today()) - interval '1 month')::date")
PD=$(q "select '$PM'::date + 14")
printf '%s\ninsert into public.month_closes (month, action) values ('"'$PM'"', '"'close'"');\n' "$(as $O)" | $P -v ON_ERROR_STOP=1 >/dev/null
payd() { echo "insert into public.payments (customer_id, amount, method, status, paid_on, req_id, so_du_luc_mo) values ('$C1', $1, 'cash', 'confirmed', '$2', '$3', public.t_so_du('$C1', true));"; }
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(payd 61001 "$PD" 32000000-0000-0000-0000-000000000001)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "T1 chủ ghi khoản thu ngày $PD (tháng đã chốt): HH86_MONTH_CLOSED, không có dòng" "$(echo "$OUT" | grep -q HH86_MONTH_CLOSED && q "select count(*) = 0 from public.payments where amount = 61001")" "$OUT"
OUT=$(printf '%s\n%s\n' "$(as $K)" "$(payd 61002 "$PD" 32000000-0000-0000-0000-000000000002)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "T2 vai khác ($K) ghi khoản thu vào tháng đã chốt: HH86_MONTH_CLOSED" "$(echo "$OUT" | grep -q HH86_MONTH_CLOSED && q "select count(*) = 0 from public.payments where amount = 61002")" "$OUT"
SA=00000000-0000-0000-0000-00000000000c
OUT=$(printf '%s\n%s\n' "$(as $SA)" "$(payd 61005 "$PD" 32000000-0000-0000-0000-000000000005)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "T2 bán hàng (không đọc bảng chốt tháng) ghi khoản thu vào tháng đã chốt: HH86_MONTH_CLOSED" "$(echo "$OUT" | grep -q HH86_MONTH_CLOSED && q "select count(*) = 0 from public.payments where amount = 61005")" "$OUT"
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(payd 61003 "$(q "select private.vn_today()")" 32000000-0000-0000-0000-000000000003)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "T3 ngày hôm nay: ghi được" "$(q "select count(*) = 1 from public.payments where amount = 61003")" "$OUT"
printf '%s\ninsert into public.month_closes (month, action, reason) values ('"'$PM'"', '"'reopen'"', '"'Mở lại (giả)'"');\n' "$(as $O)" | $P -v ON_ERROR_STOP=1 >/dev/null
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(payd 61004 "$PD" 32000000-0000-0000-0000-000000000004)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "T4 mở lại tháng: ghi lùi ngày được" "$(q "select count(*) = 1 from public.payments where amount = 61004")" "$OUT"

# Q1-Q5: kiểm quyền TRƯỚC mọi truy vấn về khoản cũ
noleak() { echo "$1" | grep -q -- '42501\|row-level security' && ! echo "$1" | grep -q -- "HH86_NGHI_TRUNG\|HH86_REQ_ID\|DETAIL\|$2" && echo t || echo f; }
SAL=$(q "select id from public.expense_categories where is_salary order by id limit 1")
MS() { echo "insert into public.monthly_expenses (month, category_id, amount, req_id) values (date_trunc('month', current_date)::date, $SAL, 456789, '$1');"; }
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(MS 33000000-0000-0000-0000-000000000001)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "Q1 chủ ghi khoản Lương 456.789: ghi được" "$(q "select count(*) = 1 from public.monthly_expenses where amount = 456789")" "$OUT"
OUT=$(printf '%s\n%s\n' "$(as $K)" "$(MS 33000000-0000-0000-0000-000000000002)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "Q1 kế toán gửi khoản Lương trùng: chỉ lỗi quyền, không thấy số tiền / thời điểm khoản của chủ" "$(noleak "$OUT" 456789)" "$OUT"
OUT=$(printf '%s\n%s\n' "$(as $K)" "$(MS 33000000-0000-0000-0000-000000000001)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "Q2 kế toán gửi lại đúng mã lần ghi của chủ: chỉ lỗi quyền, không HH86_REQ_ID_DONE" "$(noleak "$OUT" 456789)" "$OUT"
ok "Q1-Q2 máy chủ vẫn chỉ 1 dòng Lương 456.789" "$(q "select count(*) = 1 from public.monthly_expenses where amount = 456789")" ""
C2=10000000-0000-0000-0000-0000000000a2
q "insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values ('$C2', 'KH-T02', 'Nhà hàng Mẫu A2', 't_rest', '$O', '0900 000 102', 'active', 0);" >/dev/null
PC2() { echo "insert into public.payments (customer_id, amount, method, status, req_id, so_du_luc_mo) values ('$C2', 654321, 'cash', 'confirmed', '$1', public.t_so_du('$C2', true));"; }
OUT=$(printf '%s\n%s\n' "$(as $O)" "$(PC2 33000000-0000-0000-0000-000000000003)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
OUT2=$(printf '%s\n%s\n' "$(as $SA)" "$(PC2 33000000-0000-0000-0000-000000000004)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "Q3 bán hàng ghi khoản thu cho khách không thuộc mình, trùng khoản của chủ: chỉ lỗi quyền" "$(noleak "$OUT2" 654321)" "$OUT | $OUT2"
OUT2=$(printf '%s\n%s\n' "$(as $SA)" "$(PC2 33000000-0000-0000-0000-000000000003)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "Q3 bán hàng gửi lại mã lần ghi của chủ (khách không thuộc mình): chỉ lỗi quyền" "$(noleak "$OUT2" 654321)" "$OUT2"
OEK() { echo "insert into public.order_expenses (order_id, kind, amount, req_id) values ('$O1', 'ice', 45000, '$1');"; }
OUT=$(printf '%s\n%s\n' "$(as $K)" "$(OEK 33000000-0000-0000-0000-000000000005)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "Q4 kế toán ghi chi phí đơn trùng khoản 45.000 của chủ: chỉ lỗi quyền" "$(noleak "$OUT" 45000)" "$OUT"
OUT=$(printf '%s\n%s\n' "$(as $SA)" "$(pay 77000 cash 33000000-0000-0000-0000-000000000006)" | $P -v ON_ERROR_STOP=0 2>&1 || true)
ok "Q5 bán hàng ghi cho khách của mình trùng 77.000: vẫn HH86_NGHI_TRUNG" "$(echo "$OUT" | grep -q HH86_NGHI_TRUNG && echo t || echo f)" "$OUT"

echo "Chốt nghi trùng trong giao dịch (SQL, song song): $pass/$((pass + fail)) đạt"
[ "$fail" = 0 ]
