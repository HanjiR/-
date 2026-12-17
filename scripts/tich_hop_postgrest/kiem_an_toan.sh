#!/bin/bash
# Kiểm bài thử tích hợp PostgREST không đụng thứ có sẵn (Codex 3f471f7 mục 3; làm lại theo Codex 3f471f7..d210c5c lỗi 5, 7; 17/12/2026).
#
# Chạy HOÀN TOÀN trong một cụm PostgreSQL tạm "giả làm cụm của máy" (initdb vào thư mục tạm mới, cổng riêng, chỉ nghe 127.0.0.1):
# không kết nối, không tạo, không xóa gì trên cụm PostgreSQL có sẵn của máy.
# Trong cụm giả đó tạo một CSDL "canh gác" trùng tên cũ (hh86_pgrst, có bảng đánh dấu) và một vai trò có sẵn trùng tên cũ
# (authenticator, có mật khẩu). Khi chạy chay.sh, lệnh sudo được bọc để mọi kết nối KHÔNG ghi rõ cụm (lẽ ra sẽ tới cụm của máy)
# đều rơi vào cụm giả này. Sau khi chạy: CSDL canh gác còn nguyên, không vai trò nào bị đổi mật khẩu, không có vai trò hay CSDL
# mới sót lại, và mọi lệnh cơ sở dữ liệu của chay.sh đều chỉ vào cụm tạm của chính nó.
# Chỉ dọn thứ chính lượt này đã tạo thành công: dừng cụm giả (nếu đã khởi động), xóa thư mục tạm (nếu đã tạo).
# Thiếu PostgREST: BỎ QUA với mã thoát 77 (không tính là đạt).
# Chạy: POSTGREST_BIN=... bash scripts/tich_hop_postgrest/kiem_an_toan.sh
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
SKIP=77
BIN=${POSTGREST_BIN:-$(command -v postgrest || true)}
if [ -z "$BIN" ] || [ ! -x "$BIN" ]; then echo "BỎ QUA: không có postgrest (đặt POSTGREST_BIN)."; exit $SKIP; fi
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit $SKIP; }
REAL_SUDO=$(command -v sudo)

A=$(mktemp -d /tmp/hh86-antoan-XXXXXX 2>/dev/null) || A=""
case "$A" in /tmp/hh86-antoan-*) [ -d "$A" ] || A="" ;; *) A="" ;; esac
[ -n "$A" ] || { echo "LỖI: không tạo được thư mục tạm, dừng (không dọn gì)."; exit 2; }
STARTED=0
don() {   # chỉ dọn đúng thứ chính lượt này đã tạo thành công
  [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$A/data" -m immediate stop >/dev/null 2>&1
  sudo rm -rf "$A"
}
trap don EXIT
chmod 755 "$A" && sudo chown postgres "$A" || { echo "LỖI: không chuẩn bị được thư mục tạm"; exit 2; }
PORT=$((53000 + RANDOM % 2000))
sudo -u postgres "$PGBIN/initdb" -D "$A/data" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null || { echo "LỖI initdb"; exit 2; }
sudo -u postgres "$PGBIN/pg_ctl" -D "$A/data" -l "$A/pg.log" -w -o "-p $PORT -k $A -c listen_addresses=127.0.0.1" start >/dev/null \
  || { echo "LỖI khởi động cụm tạm"; exit 2; }
STARTED=1
Q="sudo -u postgres psql -X -tA -h $A -p $PORT -d postgres -c"
sudo -u postgres createdb -h "$A" -p "$PORT" hh86_pgrst || { echo "LỖI tạo CSDL canh gác"; exit 2; }
sudo -u postgres psql -X -q -h "$A" -p "$PORT" -d hh86_pgrst -c "create table canh_gac (x int); insert into canh_gac values (42);" >/dev/null
$Q "create role authenticator login password 'mat_khau_canh_gac_gia'" >/dev/null
roles() { $Q "select rolname || ':' || coalesce(rolpassword, '') from pg_authid order by 1" | md5sum; }
dbs() { $Q "select datname from pg_database order by 1"; }
before_roles=$(roles); before_dbs=$(dbs)

# Bọc sudo cho chay.sh: ghi lại lệnh; kết nối không ghi rõ cụm thì rơi vào cụm giả này (PGHOST/PGPORT), không tới cụm của máy.
mkdir "$A/boc"
cat > "$A/boc/sudo" <<S
#!/bin/bash
echo "\$*" >> "$A/lenh.log"
if [ "\${1:-}" = "-u" ]; then u=\$2; shift 2; exec "$REAL_SUDO" -u "\$u" env PGHOST="$A" PGPORT="$PORT" "\$@"; fi
exec "$REAL_SUDO" "\$@"
S
chmod 755 "$A/boc/sudo"
PATH="$A/boc:$PATH" POSTGREST_BIN="$BIN" bash "$DIR/chay.sh" > "$A/chay.out" 2>&1; rc=$?
if [ $rc = $SKIP ]; then echo "BỎ QUA: chay.sh báo bỏ qua ($(tail -1 "$A/chay.out"))."; exit $SKIP; fi
pass=0; fail=0
ok() { if [ "$2" = 1 ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "KHÔNG ĐẠT: $1"; [ -n "${3:-}" ] && echo "   $3"; fi; }
ok "bài thử tích hợp chạy đạt" $([ $rc = 0 ] && echo 1 || echo 0) "$(tail -3 "$A/chay.out" | tr '\n' ' ')"
ok "CSDL có sẵn trùng tên (hh86_pgrst) còn nguyên, dữ liệu còn" \
  $(sudo -u postgres psql -X -tA -h "$A" -p "$PORT" -d hh86_pgrst -c "select x from canh_gac" 2>/dev/null | grep -qx 42 && echo 1 || echo 0)
ok "không vai trò có sẵn nào bị đổi mật khẩu (kể cả authenticator), không vai trò mới sót lại" $([ "$before_roles" = "$(roles)" ] && echo 1 || echo 0)
ok "không CSDL mới sót lại" $([ "$before_dbs" = "$(dbs)" ] && echo 1 || echo 0)
bad=$(grep -E '(^| |/)(psql|createdb|dropdb|createuser|dropuser|pg_ctl|initdb|pg_ctlcluster)( |$)' "$A/lenh.log" 2>/dev/null | grep -vE '(-h|-D) /tmp/hh86-pgrst-' || true)
ok "mọi lệnh cơ sở dữ liệu của chay.sh chỉ vào cụm tạm của chính nó" $([ -z "$bad" ] && [ -s "$A/lenh.log" ] && echo 1 || echo 0) "$(echo "$bad" | head -3 | tr '\n' ';')"
ok "chay.sh không để lại thư mục tạm" $(ls -d /tmp/hh86-pgrst-* >/dev/null 2>&1 && echo 0 || echo 1)
echo "Tích hợp PostgREST không đụng thứ có sẵn: $pass/$((pass+fail)) đạt"
[ $fail = 0 ]
