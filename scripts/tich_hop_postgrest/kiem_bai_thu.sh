#!/bin/bash
# Kiểm chính hai bài thử PostgreSQL/PostgREST (Codex 3f471f7..d210c5c lỗi 5, 7, 9; 17/12/2026). Chỉ dữ liệu giả.
#  A. kiem_an_toan.sh chạy hoàn toàn trong cụm tạm: mọi lệnh cơ sở dữ liệu của nó phải chỉ vào thư mục tạm (-h/-D /tmp/hh86-…),
#     không lệnh nào tới cụm PostgreSQL có sẵn của máy.
#  B. Thiếu PostgREST: chay.sh và kiem_an_toan.sh báo BỎ QUA với mã thoát riêng (77), không tính là đạt (mã 0).
#  C. Máy có sẵn biến PGRST_* (ví dụ giới hạn 1 dòng, khóa ký sai): PostgREST của bài thử chạy với môi trường sạch, vẫn đạt.
#  D. Không tạo được thư mục tạm: bài thử dừng ngay, không chạy lệnh dọn hay lệnh cơ sở dữ liệu nào (chỉ dọn thứ đã tạo thành công).
#     Ở ca này lệnh sudo bị thay bằng bản giả chỉ ghi lại, không chạy thật, để mã cũ (nếu lỗi) cũng không gây hại.
#  E. (Codex d210c5c..0514ca9 lỗi 8) Chạy bằng TÀI KHOẢN THƯỜNG có sudo (không phải root): thư mục điều khiển bài thử (cấu hình,
#     nhật ký, lệnh bọc) thuộc người chạy, tách khỏi thư mục dữ liệu của postgres; cả chay.sh và kiem_an_toan.sh đều đạt.
#     E1. Tài khoản HH86_NGUOI_THUONG (mặc định ubuntu) nếu đã có sẵn sudo không cần mật khẩu (bài thử KHÔNG cấp thêm quyền nào);
#         chưa có thì BỎ QUA E1 (báo rõ, không tính là đạt).
#     E2. Đang chạy bằng root: chạy lại hai script sau khi BỎ quyền vượt phân quyền tệp của root (capsh bỏ cap_dac_override,
#         cap_dac_read_search, cap_fowner): như tài khoản thường, không ghi được vào thư mục của postgres; sudo vẫn dùng được.
#  F. (lỗi 11) Cổng thử bị một chương trình khác chiếm (máy chủ giả trả lời mọi yêu cầu): chay.sh phải nhận ra tiến trình đang
#     phục vụ cổng không phải PostgREST vừa khởi động, dừng với lỗi, không chạy bài thử app vào chương trình lạ.
#  G. (lỗi 8) Ba script bật set -e (set -euo pipefail).
# Chạy: POSTGREST_BIN=... bash scripts/tich_hop_postgrest/kiem_bai_thu.sh
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
BIN=${POSTGREST_BIN:-$(command -v postgrest || true)}
if [ -z "$BIN" ] || [ ! -x "$BIN" ]; then echo "BỎ QUA: không có postgrest (đặt POSTGREST_BIN)."; exit 77; fi
W=$(mktemp -d /tmp/hh86-kiem-XXXXXX) || { echo "LỖI: không tạo được thư mục tạm"; exit 2; }
trap 'rm -rf "$W"' EXIT
pass=0; fail=0
ok() { if [ "$2" = 1 ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1"; if [ -n "${3:-}" ]; then echo "   $3"; fi; fi; return 0; }
REAL_SUDO=$(command -v sudo)

# A. Ghi lại mọi lệnh sudo của kiem_an_toan.sh (lệnh vẫn chạy thật).
mkdir -p "$W/a"; cat > "$W/a/sudo" <<S
#!/bin/bash
echo "\$*" >> "$W/a.log"
exec "$REAL_SUDO" "\$@"
S
chmod +x "$W/a/sudo"
rcA=0; PATH="$W/a:$PATH" POSTGREST_BIN="$BIN" bash "$DIR/kiem_an_toan.sh" > "$W/a.out" 2>&1 || rcA=$?
ok "A. kiem_an_toan.sh chạy đạt" $([ $rcA = 0 ] && echo 1 || echo 0) "$(tail -3 "$W/a.out" | tr '\n' ' ')"
bad=$(grep -E '(^| |/)(psql|createdb|dropdb|createuser|dropuser|pg_ctl|initdb|pg_ctlcluster)( |$)' "$W/a.log" 2>/dev/null | grep -vE '(-h|-D) /tmp/hh86-' || true)
ok "A. mọi lệnh cơ sở dữ liệu của kiem_an_toan.sh chỉ vào cụm tạm (không tới cụm của máy)" $([ -z "$bad" ] && [ -s "$W/a.log" ] && echo 1 || echo 0) "$(echo "$bad" | head -3 | tr '\n' ';')"

# B. Thiếu PostgREST.
rc1=0; POSTGREST_BIN=/khong/co/postgrest PATH="/usr/bin:/bin" bash "$DIR/chay.sh" > "$W/b1.out" 2>&1 || rc1=$?
ok "B. chay.sh thiếu PostgREST: BỎ QUA, mã thoát 77 (không phải 0)" $([ $rc1 = 77 ] && grep -q "BỎ QUA" "$W/b1.out" && echo 1 || echo 0) "mã $rc1"
rc2=0; POSTGREST_BIN=/khong/co/postgrest PATH="/usr/bin:/bin" bash "$DIR/kiem_an_toan.sh" > "$W/b2.out" 2>&1 || rc2=$?
ok "B. kiem_an_toan.sh thiếu PostgREST: BỎ QUA, mã thoát 77, không báo đạt" $([ $rc2 = 77 ] && grep -q "BỎ QUA" "$W/b2.out" && ! grep -q "đạt" "$W/b2.out" && echo 1 || echo 0) "mã $rc2: $(tail -1 "$W/b2.out")"

# C. Biến PGRST_* của máy không được lọt vào PostgREST của bài thử.
rcC=0; PGRST_DB_MAX_ROWS=1 PGRST_JWT_SECRET=khoa_sai_cua_may_khong_dung_aaaaaaaaaaaaaaaa PGRST_DB_SCHEMAS=khong_co \
  POSTGREST_BIN="$BIN" bash "$DIR/chay.sh" > "$W/c.out" 2>&1 || rcC=$?
ok "C. máy có PGRST_DB_MAX_ROWS=1, PGRST_JWT_SECRET, PGRST_DB_SCHEMAS khác: chay.sh vẫn đạt" $([ $rcC = 0 ] && echo 1 || echo 0) "$(tail -2 "$W/c.out" | tr '\n' ' ')"

# D. Không tạo được thư mục tạm.
mkdir -p "$W/d"; cat > "$W/d/mktemp" <<'S'
#!/bin/bash
exit 1
S
cat > "$W/d/sudo" <<S
#!/bin/bash
echo "\$*" >> "$W/d.log"
exit 1
S
chmod +x "$W/d/mktemp" "$W/d/sudo"
for s in chay.sh kiem_an_toan.sh; do
  : > "$W/d.log"
  rcD=0; PATH="$W/d:$PATH" POSTGREST_BIN="$BIN" bash "$DIR/$s" > "$W/d.out" 2>&1 || rcD=$?
  ok "D. $s: không tạo được thư mục tạm thì dừng (mã khác 0), không chạy lệnh dọn hay lệnh cơ sở dữ liệu nào" \
    $([ $rcD != 0 ] && [ $rcD != 77 ] && [ ! -s "$W/d.log" ] && echo 1 || echo 0) "mã $rcD; lệnh đã gọi: $(head -4 "$W/d.log" | tr '\n' ';')"
done
# E. Tài khoản thường có sudo.
NU=${HH86_NGUOI_THUONG:-ubuntu}
NODEDIR=$(dirname "$(command -v node)")
if id "$NU" >/dev/null 2>&1 && [ "$(id -u "$NU")" != 0 ] && "$REAL_SUDO" -u "$NU" "$REAL_SUDO" -n true 2>/dev/null; then
  E=$(mktemp -d /tmp/hh86-kiemE-XXXXXX); chmod 755 "$E"; cp "$BIN" "$E/postgrest"; chmod 755 "$E/postgrest"
  for s in chay.sh kiem_an_toan.sh; do
    rcE=0
    "$REAL_SUDO" -u "$NU" env -i PATH="$NODEDIR:/usr/local/bin:/usr/bin:/bin" HOME="$E" NODE_PATH="${NODE_PATH:-}:/opt/node-tools/node_modules" \
      PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-}" POSTGREST_BIN="$E/postgrest" bash "$DIR/$s" > "$E/$s.out" 2>&1 || rcE=$?
    ok "E1. $s chạy bằng tài khoản thường $NU (có sudo) đạt" $([ $rcE = 0 ] && echo 1 || echo 0) "mã $rcE: $(tail -3 "$E/$s.out" | tr '\n' ' ')"
  done
  rm -rf "$E"
else echo "BỎ QUA ca E1: tài khoản $NU không có sẵn sudo không cần mật khẩu (bài thử không cấp thêm quyền)."; fi
if [ "$(id -u)" = 0 ] && command -v capsh >/dev/null; then
  for s in chay.sh kiem_an_toan.sh; do
    rcE=0
    capsh --drop=cap_dac_override,cap_dac_read_search,cap_fowner -- -c 'POSTGREST_BIN="$1" bash "$2"' _ "$BIN" "$DIR/$s" > "$W/e2-$s.out" 2>&1 || rcE=$?
    ok "E2. $s chạy như tài khoản thường (root bỏ quyền vượt phân quyền tệp) đạt" $([ $rcE = 0 ] && echo 1 || echo 0) "mã $rcE: $(tail -3 "$W/e2-$s.out" | tr '\n' ' ')"
  done
  ok "E2. không để lại thư mục tạm của bài thử" $(ls -d /tmp/hh86-pgrst-* /tmp/hh86-antoan-* >/dev/null 2>&1 && echo 0 || echo 1) "$(ls -d /tmp/hh86-pgrst-* /tmp/hh86-antoan-* 2>/dev/null | head -3 | tr '\n' ' ')"
else echo "BỎ QUA ca E2: không chạy bằng root hoặc thiếu capsh."; fi

# F. Cổng thử bị chương trình khác chiếm: máy chủ lạ nghe mọi cổng PostgREST của bài thử có thể chọn, trả lời mọi yêu cầu.
cat > "$W/la.cjs" <<'J'
const http = require("http"), fs = require("fs"), log = process.argv[2];
let n = 0;
for (let p = 57000; p < 59000; p++) {
  const s = http.createServer((q, r) => { fs.appendFileSync(log, q.method + " " + q.url + "\n"); r.setHeader("content-type", "application/json"); r.end("[]"); });
  s.on("error", () => {}); s.listen(p, "127.0.0.1", () => { if (++n === 1) fs.writeFileSync(log + ".san", "1"); });
}
J
: > "$W/la.log"; node "$W/la.cjs" "$W/la.log" & LA=$!
for i in $(seq 1 50); do [ -f "$W/la.log.san" ] && break; sleep 0.1; done; sleep 1
rcF=0; POSTGREST_BIN="$BIN" bash "$DIR/chay.sh" > "$W/f.out" 2>&1 || rcF=$?
kill $LA 2>/dev/null || true; wait $LA 2>/dev/null || true
ok "F. cổng bị chương trình lạ chiếm: chay.sh dừng với lỗi (mã khác 0 và 77)" $([ $rcF != 0 ] && [ $rcF != 77 ] && echo 1 || echo 0) "mã $rcF"
ok "F. báo rõ tiến trình phục vụ cổng không phải PostgREST vừa khởi động" $(grep -qi "không phải PostgREST vừa khởi động" "$W/f.out" && echo 1 || echo 0) "$(tail -2 "$W/f.out" | tr '\n' ' ')"
ok "F. không chạy bài thử app vào chương trình lạ (không yêu cầu /rest/v1 nào tới nó)" $(grep -q "/rest/v1" "$W/la.log" && echo 0 || echo 1) "$(grep -c /rest/v1 "$W/la.log") yêu cầu"

# G. set -e.
for s in chay.sh kiem_an_toan.sh kiem_bai_thu.sh; do
  ok "G. $s bật set -euo pipefail" $(grep -qx 'set -euo pipefail' "$DIR/$s" && echo 1 || echo 0)
done
echo "Bài thử PostgreSQL an toàn (kiểm chính bài thử): $pass/$((pass+fail)) đạt"
[ $fail = 0 ] || exit 1
