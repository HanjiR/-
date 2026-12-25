#!/bin/bash
# Bài thử bản gộp kho + NCC + chăm khách (24/12/2026) trên CỤM PostgreSQL TẠM. Dữ liệu giả, không nối mạng.
#   1. Thứ tự migration: chạy từ số 0; chạy trên máy chủ đã có tới 20261224100000 rồi mới thêm các file kho số nhỏ hơn; như vậy nhưng thiếu
#      20261221100000 và 20261223100000 (bản thử). Ba cách phải ra cùng cấu trúc, hàm, quyền, dữ liệu gốc.
#   2. Quyền từng vai (quyen.sql), chạy trên cả ba cách.
# Chạy: bash supabase/tests/gop_kho/chay.sh        HH86_PGBIN=<thư mục bin> để dùng bản PostgreSQL khác.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); M="$ROOT/supabase/migrations"
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-gop-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
mkdir -m 755 "$DATA/ra"; chmod 755 "$DATA"; sudo chown postgres "$DATA"; PORT=$((58000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres -E UTF8 --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null; STARTED=1
P() { local d=$1; shift; sudo -u postgres psql -X -q -At -h "$DATA" -p "$PORT" -d "$d" -v ON_ERROR_STOP=1 "$@"; }
DAT=0; TRUOT=0; ok() { if [ "$2" = 1 ]; then DAT=$((DAT+1)); echo "ĐẠT   $1"; else TRUOT=$((TRUOT+1)); echo "TRƯỢT $1 ${3:-}"; fi; }
ap() { local d=$1 f loi; shift; for f in "$@"; do loi=$(P "$d" < "$f" 2>&1 >/dev/null | grep -m1 ERROR || true); [ -z "$loi" ] || { echo "LỖI dựng $d ở $(basename "$f"): $loi"; exit 2; }; done; }
tao() { P postgres -c "create database $1"; P "$1" < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
  # Như Supabase thật: bảng, hàm, số tự tăng mới tự cấp hết cho anon và authenticated; migration phải tự thu hồi, không thì quyen.sql báo.
  for x in tables functions sequences; do P "$1" -c "alter default privileges for role postgres in schema public grant all on $x to anon, authenticated, service_role"; done; }

MOC=20261224100000; coroi=(); them=(); thu=(); themthu=()
for f in "$M"/*.sql; do b=$(basename "$f"); so=${b%%_*}
  case "$b" in *_ncc*|*_kho_*) them+=("$f"); themthu+=("$f"); continue;; esac
  if [[ "$so" > "$MOC" ]]; then them+=("$f"); themthu+=("$f")
  else coroi+=("$f"); case "$so" in 20261221100000|20261223100000) themthu+=("$f");; *) thu+=("$f");; esac; fi; done
[ "${#them[@]}" -ge 11 ] && [ $((${#thu[@]} + 2)) = "${#coroi[@]}" ] || { echo "Danh sách migration không như mong đợi"; exit 2; }
echo "== Dựng: từ số 0 (${#coroi[@]} + ${#them[@]} file), có sẵn tới $MOC rồi thêm ${#them[@]}, bản thử thiếu 2 rồi thêm ${#themthu[@]}"
tao tu0; ap tu0 "$M"/*.sql
tao chinh; ap chinh "${coroi[@]}"; ap chinh "${them[@]}"
tao thu; ap thu "${thu[@]}"; ap thu "${themthu[@]}"

# So từng loại đối tượng, không kể số thứ tự cột (cột thêm sau nằm cuối bảng, app và hàm luôn gọi cột theo tên).
cat > "$DATA/ra/so.sql" <<'SQL'
select 'cột', table_schema, table_name, column_name, data_type, udt_name, numeric_precision, numeric_scale, is_nullable, column_default, is_identity, identity_generation, is_generated, generation_expression from information_schema.columns where table_schema in ('public', 'private') order by 1, 2, 3, 4;
select 'quan hệ', n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.reloptions, r.rolname, (select string_agg(a::text, ' ' order by a::text) from unnest(c.relacl) a) from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_roles r on r.oid = c.relowner where n.nspname in ('public', 'private') order by 2, 3;
select 'quyền cột', attrelid::regclass, attname, (select string_agg(a::text, ' ' order by a::text) from unnest(attacl) a) from pg_attribute join pg_class c on c.oid = attrelid where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and attacl is not null order by attrelid::regclass::text, 3;
select 'ràng buộc', conrelid::regclass, conname, pg_get_constraintdef(oid), convalidated from pg_constraint where connamespace in ('public'::regnamespace, 'private'::regnamespace) order by conrelid::regclass::text, 3;
select 'chỉ mục', tablename, indexname, indexdef from pg_indexes where schemaname in ('public', 'private') order by 2, 3;
select 'view', viewname, definition from pg_views where schemaname in ('public', 'private') order by 2;
select 'trigger', tgrelid::regclass, tgname, pg_get_triggerdef(oid), tgenabled from pg_trigger where not tgisinternal order by tgrelid::regclass::text, 3;
select 'quyền dòng', tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies where schemaname in ('public', 'private') order by 2, 3;
select 'hàm', p.oid::regprocedure, r.rolname, (select string_agg(a::text, ' ' order by a::text) from unnest(p.proacl) a), pg_get_functiondef(p.oid) from pg_proc p join pg_roles r on r.oid = p.proowner where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) order by p.oid::regprocedure::text;
select 'schema', nspname, (select string_agg(a::text, ' ' order by a::text) from unnest(nspacl) a) from pg_namespace where nspname in ('public', 'private') order by 2;
select 'quyền mặc định', defaclnamespace::regnamespace, defaclobjtype, (select string_agg(a::text, ' ' order by a::text) from unnest(defaclacl) a) from pg_default_acl order by defaclnamespace::regnamespace::text, 3;
select 'ghi chú', objoid::regclass, objsubid <> 0, description from pg_description where classoid = 'pg_class'::regclass and objoid::regclass::text !~ '^(pg_|information_schema)' order by objoid::regclass::text, 4;
SQL
for d in tu0 chinh thu; do P "$d" < "$DATA/ra/so.sql" | sed -E "s/^(AS .function.select ')[-0-9 :.+]+('::timestamptz)/\\1(giờ áp)\\2/" > "$DATA/ra/$d.txt"   # hh86_hang_hoan_tu ghi cứng giờ áp migration (cố ý)
  # dữ liệu gốc do migration nạp (vai trò, cài đặt, nhóm khách…): bỏ giờ ghi
  P "$d" -c "select 'dữ liệu', c.relname, (xpath('/row/x/text()', query_to_xml(format('select string_agg((to_jsonb(t) - ''created_at'' - ''updated_at'' - ''id'')::text, '' '' order by (to_jsonb(t) - ''created_at'' - ''updated_at'' - ''id'')::text) x from public.%I t', c.relname), true, true, '')))[1]::text from pg_class c where relnamespace = 'public'::regnamespace and relkind = 'r' and relname <> 'audit_log' order by 2" > "$DATA/ra/$d.dl"
  P "$d" -c "select attrelid::regclass, string_agg(attname, ',' order by attnum) from pg_attribute join pg_class c on c.oid = attrelid where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and attnum > 0 and not attisdropped group by 1 order by 1::text" > "$DATA/ra/$d.cot"; done
[ "$(grep -c '^hàm|' "$DATA/ra/tu0.txt")" -ge 150 ] && [ "$(grep -c '^quyền dòng|' "$DATA/ra/tu0.txt")" -ge 40 ] && grep -q '^dữ liệu|roles|.*owner' "$DATA/ra/tu0.dl" && r=1 || r=0; ok "Phép so có đủ hàm, quyền dòng, dữ liệu gốc để so" $r "$(grep -c '^hàm|' "$DATA/ra/tu0.txt") $(grep -c '^quyền dòng|' "$DATA/ra/tu0.txt")"
for d in chinh thu; do ten=$([ $d = chinh ] && echo "có sẵn tới $MOC" || echo "bản thử thiếu 2 file")
  l=$(diff "$DATA/ra/tu0.txt" "$DATA/ra/$d.txt" | head -20 || true); [ -z "$l" ] && r=1 || r=0; ok "$ten: cùng cấu trúc, ràng buộc, hàm, trigger, quyền như chạy từ số 0" $r "$l"
  l=$(diff "$DATA/ra/tu0.dl" "$DATA/ra/$d.dl" | head -6 || true); [ -z "$l" ] && r=1 || r=0; ok "$ten: cùng dữ liệu gốc" $r "$l"
  l=$(diff "$DATA/ra/tu0.cot" "$DATA/ra/$d.cot" | grep '^>' | cut -d'|' -f1 | tr '\n' ' ' || true); echo "      (thứ tự cột khác ở: ${l:-không bảng nào})"; done
# Cùng một chuỗi ghi trên ba cơ sở dữ liệu phải ra cùng số; rồi quét quyền trên từng cái.
for d in tu0 chinh thu; do for f in du_lieu.sql du_lieu_kho.sql; do P "$d" < "$ROOT/supabase/tests/tu_kiem/$f" >/dev/null; done
  P "$d" -c "select (select md5(string_agg(goods_change || ' ' || surcharge_change || ' ' || coalesce(qty_change, 0), ',' order by h.id)) from public.order_adjustments a join public.audit_log h on h.table_name = 'order_adjustments' and h.row_key = a.id::text and h.action = 'insert'), (select sum(total_outstanding) from public.receivable_balances),
    (select md5(string_agg(kind || sku || qty, ',' order by id)) from public.stock_moves), (select md5(string_agg(kind || amount, ',' order by id)) from public.supplier_moves), public.hh86_tu_kiem() ->> 'ket_qua'" > "$DATA/ra/$d.so"
  [ "$(cat "$DATA/ra/$d.so")" = "$(cat "$DATA/ra/tu0.so")" ] && grep -q '|dat$' "$DATA/ra/$d.so" && r=1 || r=0; ok "$d: ghi cùng chuỗi việc ra cùng tiền, tồn, nợ NCC; tự kiểm đạt" $r "$(cat "$DATA/ra/$d.so")"
  kq=$(P "$d" < "$ROOT/supabase/tests/gop_kho/quyen.sql" 2>&1 || true); n=$(grep -c '^ĐẠT' <<< "$kq" || true); t=$(grep -vc '^ĐẠT' <<< "$kq" || true)
  [ "$n" -ge 19 ] && [ "$t" = 0 ] && r=1 || r=0; ok "$d: quyền từng vai ($n mục)" $r "$(grep -v '^ĐẠT' <<< "$kq" | head -5)"; done
echo "TỔNG: đạt $DAT, trượt $TRUOT"; [ "$TRUOT" = 0 ]
