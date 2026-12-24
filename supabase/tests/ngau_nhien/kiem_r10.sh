#!/bin/bash
# Bài thử cố định cho quy tắc R10 của bộ ngẫu nhiên (Codex soát 70a3fe3..ae40cd8 lỗi 10, 20/12/2026): giới hạn phần lệch làm tròn của
# phiếu tính theo SỐ LẦN điều chỉnh / trả hàng trong lịch sử của đơn, không theo số dòng in trên phiếu.
# Từ 24/12/2026 (giá thực khi Sửa ghi sai, chủ duyệt cách 1) Sửa ghi sai thêm không còn lệch cộng dồn, nên:
# Ca 1: đơn 1 kg × 100.001 đ KHÔNG chiết khấu, 8 lần Sửa ghi sai thêm 0,5 kg: phiếu 5 kg, 500.005 đ, chiết khấu 0, làm tròn 0.
# Ca 2: 8 lần giao nhầm sang sản phẩm khác, mỗi lần 0,5 kg × 100.001 đ (máy chủ làm tròn 50.000,5 → 50.001): dòng 4 kg lệch thật 4 đ.
# Giới hạn cũ (3 đ × 1 dòng phiếu) báo sai; giới hạn mới (3 đ × số lần) không báo. Ca đối chứng: lệch làm tròn giả lớn vẫn bị bắt.
# Chạy trong MỘT CỤM PostgreSQL TẠM, BIỆT LẬP (như phieu_may_chu/chay.sh). Chỉ dữ liệu giả.
# Chạy: bash supabase/tests/ngau_nhien/kiem_r10.sh
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$DIR/../../.." && pwd); DT="$ROOT/supabase/tests/dong_thoi"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
CTL=$(mktemp -d /tmp/hh86-r10-XXXXXX)
DATA=$(mktemp -d /tmp/hh86-r10-data-XXXXXX)
STARTED=0
don() {
  [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true
  sudo rm -rf "$DATA"; rm -rf "$CTL"
}
trap don EXIT
chmod 755 "$DATA"; sudo chown postgres "$DATA"
PORT=$((54000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" start >/dev/null
STARTED=1
sudo -u postgres createdb -h "$DATA" -p "$PORT" hh86_r10
P="sudo -u postgres psql -X -q -h $DATA -p $PORT -d hh86_r10"
$P < "$DT/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 < "$f" >/dev/null || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
$P -v ON_ERROR_STOP=1 < "${R10_CHUAN_BI:-$DIR/chuan_bi.sql}" >/dev/null
pass=0; fail=0
Q() { $P -tA -c "set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a'; $1"; }   # đọc phiếu với vai chủ
ok() { if [ "$2" = "t" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1 ${3:-}"; fi; }
C1=11111111-0000-0000-0000-000000000001; O1=21111111-0000-0000-0000-000000000001; L1=31111111-0000-0000-0000-000000000001
$P -v ON_ERROR_STOP=1 >/dev/null <<SQL
select nn.khach('$C1', 0);
insert into public.orders (id, customer_id, status, delivery_on) values ('$O1', '$C1', 'draft', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('$L1', '$O1', 'T-1', 1, 100001, 'manual');
update public.orders set status = 'confirmed' where id = '$O1';
update public.orders set status = 'delivered' where id = '$O1';
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status)
  select '$L1', 'entry_fix', 'T-1', 100001, 0.5, 'Ghi thêm (giả) ' || g, 'approved' from generate_series(1, 8) g;
SQL
G=$(Q "select (public.hh86_phieu('$O1')::jsonb->>'goods')")
R=$(Q "select (public.hh86_phieu('$O1')::jsonb->>'rounding')")
N=$(Q "select jsonb_array_length(public.hh86_phieu('$O1')::jsonb->'lines')")
D=$(Q "select (public.hh86_phieu('$O1')::jsonb->>'discount_applied')")
ok "ca 1: 8 lần Sửa ghi sai, tiền hàng đúng 5 kg × giá = 500.005 đ, in 1 dòng" "$([ "$G" = 500005 ] && [ "$N" = 1 ] && echo t)" "($G, dòng $N)"
ok "ca 1: đơn không chiết khấu thì phiếu không in chiết khấu, không lệch làm tròn" "$([ "$D" = 0 ] && [ "$R" = 0 ] && echo t)" "(chiết khấu $D, làm tròn $R)"
V=$($P -tA -c "select nn.phieu_may_chu('$C1')::text")
ok "ca 1: R10 không báo gì" "$([ "$V" = "[]" ] && echo t)" "$V"
C3=13333333-0000-0000-0000-000000000003; O3=21111111-0000-0000-0000-000000000003; L3=31111111-0000-0000-0000-000000000003
$P -v ON_ERROR_STOP=1 >/dev/null <<SQL
select nn.khach('$C3', 0);
insert into public.orders (id, customer_id, status, delivery_on) values ('$O3', '$C3', 'draft', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('$L3', '$O3', 'T-1', 10, 100000, 'manual');
update public.orders set status = 'confirmed' where id = '$O3';
update public.orders set status = 'delivered' where id = '$O3';
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status)
  select '$L3', 'wrong_item', x.sku, x.gia, x.sl, 'Giao nhầm (giả) ' || g, 'approved' from generate_series(1, 8) g cross join (values ('T-1', 100000, -0.5), ('T-2', 100001, 0.5)) x(sku, gia, sl);
SQL
R=$(Q "select (public.hh86_phieu('$O3')::jsonb->>'rounding')")
ok "ca 2: 8 lần giao nhầm, lệch làm tròn thật 4 đ" "$([ "$R" = 4 ] && echo t)" "(làm tròn $R)"
V=$($P -tA -c "select nn.phieu_may_chu('$C3')::text")
ok "ca 2: R10 không báo sai cho lệch làm tròn thật" "$([ "$V" = "[]" ] && echo t)" "$V"
# Đối chứng: đơn có MỘT lần điều chỉnh mà tiền lệch 10 đ (giả lập bằng cách sửa thẳng tiền của bản ghi trong CSDL tạm) vẫn bị R10 bắt.
C2=12222222-0000-0000-0000-000000000002; O2=21111111-0000-0000-0000-000000000002; L2=31111111-0000-0000-0000-000000000002
$P -v ON_ERROR_STOP=1 >/dev/null <<SQL
select nn.khach('$C2', 0);
insert into public.orders (id, customer_id, status, delivery_on) values ('$O2', '$C2', 'draft', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('$L2', '$O2', 'T-1', 5, 100001, 'manual');
update public.orders set status = 'confirmed' where id = '$O2';
update public.orders set status = 'delivered' where id = '$O2';
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('$L2', 'entry_fix', 'T-1', 100001, 0.5, 'Ghi thêm (giả)', 'approved');
alter table public.order_adjustments disable trigger user;
update public.order_adjustments set goods_change = goods_change + 10 where order_line_id = '$L2';
alter table public.order_adjustments enable trigger user;
SQL
R2=$(Q "select (public.hh86_phieu('$O2')::jsonb->>'rounding')")
V2=$($P -tA -c "select nn.phieu_may_chu('$C2')::text")
ok "đối chứng: 1 lần điều chỉnh mà lệch làm tròn $R2 đ (quá 3 đ × 1 lần) vẫn bị R10 bắt" "$(echo "$V2" | grep -q 'quá lớn' && echo t)" "$V2"
echo "Quy tắc R10 (làm tròn theo số lần điều chỉnh): $pass/$((pass+fail)) đạt"
[ "$fail" = 0 ]
