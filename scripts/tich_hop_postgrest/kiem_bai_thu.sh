#!/bin/bash
# Kiểm chính hai bài thử PostgreSQL/PostgREST (Codex 3f471f7..d210c5c lỗi 5, 7, 9; 17/12/2026). Chỉ dữ liệu giả.
#  A. kiem_an_toan.sh chạy hoàn toàn trong cụm tạm: mọi lệnh cơ sở dữ liệu của nó phải chỉ vào thư mục tạm (-h/-D /tmp/hh86-…),
#     không lệnh nào tới cụm PostgreSQL có sẵn của máy.
#  B. Thiếu PostgREST: chay.sh và kiem_an_toan.sh báo BỎ QUA với mã thoát riêng (77), không tính là đạt (mã 0).
#  C. Máy có sẵn biến PGRST_* (ví dụ giới hạn 1 dòng, khóa ký sai): PostgREST của bài thử chạy với môi trường sạch, vẫn đạt.
#  D. Không tạo được thư mục tạm: bài thử dừng ngay, không chạy lệnh dọn hay lệnh cơ sở dữ liệu nào (chỉ dọn thứ đã tạo thành công).
#     Ở ca này lệnh sudo bị thay bằng bản giả chỉ ghi lại, không chạy thật, để mã cũ (nếu lỗi) cũng không gây hại.
# Chạy: POSTGREST_BIN=... bash scripts/tich_hop_postgrest/kiem_bai_thu.sh
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
BIN=${POSTGREST_BIN:-$(command -v postgrest || true)}
if [ -z "$BIN" ] || [ ! -x "$BIN" ]; then echo "BỎ QUA: không có postgrest (đặt POSTGREST_BIN)."; exit 77; fi
W=$(mktemp -d /tmp/hh86-kiem-XXXXXX) || { echo "LỖI: không tạo được thư mục tạm"; exit 2; }
trap 'rm -rf "$W"' EXIT
pass=0; fail=0
ok() { if [ "$2" = 1 ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1"; [ -n "${3:-}" ] && echo "   $3"; fi; }
REAL_SUDO=$(command -v sudo)

# A. Ghi lại mọi lệnh sudo của kiem_an_toan.sh (lệnh vẫn chạy thật).
mkdir -p "$W/a"; cat > "$W/a/sudo" <<S
#!/bin/bash
echo "\$*" >> "$W/a.log"
exec "$REAL_SUDO" "\$@"
S
chmod +x "$W/a/sudo"
PATH="$W/a:$PATH" POSTGREST_BIN="$BIN" bash "$DIR/kiem_an_toan.sh" > "$W/a.out" 2>&1; rcA=$?
ok "A. kiem_an_toan.sh chạy đạt" $([ $rcA = 0 ] && echo 1 || echo 0) "$(tail -3 "$W/a.out" | tr '\n' ' ')"
bad=$(grep -E '(^| |/)(psql|createdb|dropdb|createuser|dropuser|pg_ctl|initdb|pg_ctlcluster)( |$)' "$W/a.log" 2>/dev/null | grep -vE '(-h|-D) /tmp/hh86-' || true)
ok "A. mọi lệnh cơ sở dữ liệu của kiem_an_toan.sh chỉ vào cụm tạm (không tới cụm của máy)" $([ -z "$bad" ] && [ -s "$W/a.log" ] && echo 1 || echo 0) "$(echo "$bad" | head -3 | tr '\n' ';')"

# B. Thiếu PostgREST.
POSTGREST_BIN=/khong/co/postgrest PATH="/usr/bin:/bin" bash "$DIR/chay.sh" > "$W/b1.out" 2>&1; rc1=$?
ok "B. chay.sh thiếu PostgREST: BỎ QUA, mã thoát 77 (không phải 0)" $([ $rc1 = 77 ] && grep -q "BỎ QUA" "$W/b1.out" && echo 1 || echo 0) "mã $rc1"
POSTGREST_BIN=/khong/co/postgrest PATH="/usr/bin:/bin" bash "$DIR/kiem_an_toan.sh" > "$W/b2.out" 2>&1; rc2=$?
ok "B. kiem_an_toan.sh thiếu PostgREST: BỎ QUA, mã thoát 77, không báo đạt" $([ $rc2 = 77 ] && grep -q "BỎ QUA" "$W/b2.out" && ! grep -q "đạt" "$W/b2.out" && echo 1 || echo 0) "mã $rc2: $(tail -1 "$W/b2.out")"

# C. Biến PGRST_* của máy không được lọt vào PostgREST của bài thử.
PGRST_DB_MAX_ROWS=1 PGRST_JWT_SECRET=khoa_sai_cua_may_khong_dung_aaaaaaaaaaaaaaaa PGRST_DB_SCHEMAS=khong_co \
  POSTGREST_BIN="$BIN" bash "$DIR/chay.sh" > "$W/c.out" 2>&1; rcC=$?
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
  PATH="$W/d:$PATH" POSTGREST_BIN="$BIN" bash "$DIR/$s" > "$W/d.out" 2>&1; rcD=$?
  ok "D. $s: không tạo được thư mục tạm thì dừng (mã khác 0), không chạy lệnh dọn hay lệnh cơ sở dữ liệu nào" \
    $([ $rcD != 0 ] && [ $rcD != 77 ] && [ ! -s "$W/d.log" ] && echo 1 || echo 0) "mã $rcD; lệnh đã gọi: $(head -4 "$W/d.log" | tr '\n' ';')"
done
echo "Bài thử PostgreSQL an toàn (kiểm chính bài thử): $pass/$((pass+fail)) đạt"
[ $fail = 0 ]
