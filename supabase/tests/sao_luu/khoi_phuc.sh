#!/bin/bash
# Bài thử sao lưu – khôi phục (22/12/2026) trên CỤM PostgreSQL TẠM. Dữ liệu giả, không nối mạng.
# Xuất bằng hh86_sao_luu_xuat(), sinh SQL bằng sao_luu.py khoi_phuc, nạp vào cơ sở dữ liệu MỚI dựng từ migrations, rồi so số dòng, mã băm từng bảng và tổng nợ.
# Chạy: bash supabase/tests/sao_luu/khoi_phuc.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); PY=${HH86_SAO_LUU_PY:-$ROOT/supabase/sao-luu/sao_luu.py}
PGBIN=${HH86_PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
[ -x "$PGBIN/initdb" ] || { echo "BỎ QUA: không có initdb."; exit 77; }
DATA=$(mktemp -d /tmp/hh86-saoluu-XXXXXX); STARTED=0
don() { [ "$STARTED" = 1 ] && sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true; sudo rm -rf "$DATA"; }
trap don EXIT
mkdir -m 755 "$DATA/so"; chmod 755 "$DATA"; sudo chown postgres "$DATA"; PORT=$((56000 + RANDOM % 900))
sudo -u postgres "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
sudo -u postgres "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -w -o "-p $PORT -k $DATA -c listen_addresses= -c fsync=off" start >/dev/null; STARTED=1
P() { local d=$1; shift; sudo -u postgres psql -X -q -At -h "$DATA" -p "$PORT" -d "$d" -v ON_ERROR_STOP=1 "$@"; }
taodb() { sudo -u postgres createdb -h "$DATA" -p "$PORT" ${2:+-T "$2"} "$1"; }
taodb moi; P moi < "$ROOT/supabase/tests/dong_thoi/stub_supabase.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do P moi < "$f" >/dev/null 2>&1 || { echo "LỖI dựng: $(basename "$f")"; exit 2; }; done
taodb goc moi

# Sổ giả: 1 nợ đầu kỳ, 2 đơn, 2 khoản thu, 1 khoản cọc
cd "$DATA/so"
echo 'ma_nhom,ten,so_ngay_no,chu_ky_ngay
nha_hang,Nhà hàng,7,7' > App_NhomKhach.csv
echo "ma_kh,ten,ma_nhom,sdt,so_ngay_no,thu_them_phan_tram
KH-A,Quán O'Mẫu,nha_hang,,,0" > App_KhachHang.csv
echo 'sku,ten,don_vi,gia_von_mac_dinh
CM-1,Chả mực (giả),kg,50000' > App_SanPham.csv
echo 'ma_no,ma_kh,so_tien,ngay_phat_sinh,han_tra,nguon_bang_chung,ghi_chu_bang_chung,ghi_chu
N1,KH-A,300000,01/11/2026,10/11/2026,zalo,giả,' > App_NoDauKy.csv
echo 'ma_don,ma_kh,ngay_dat,ngay_giao,trang_thai,sku,so_luong,don_gia,gia_von,thu_them_phan_tram,chiet_khau_don,han_tra,cuoc_hh86_chiu,lo_hang,ghi_chu,nguon
D1,KH-A,,21/11/2026,da_giao,CM-1,"2,5",100000,60000,"4,5",,,,Lô 60,,G1
D2,KH-A,,25/11/2026,da_giao,CM-1,29,100000,50000,0,,,,,,G2' > App_DonHang.csv
echo 'ma_thu,loai,ngay,ma_kh,so_tien,hinh_thuc,ma_don,ma_coc,chung_tu,ghi_chu,nguon
T1,thu,22/11/2026,KH-A,400000,chuyen_khoan,,,,,G3
T2,thu,26/11/2026,KH-A,100000,tien_mat,D2,,,,G4
C1,coc,26/11/2026,KH-A,70000,tien_mat,,,,,G5' > App_ThuTien.csv
# nợ = 300.000 + 261.250 + 2.900.000 − 500.000 = 2.961.250
echo '{"den_ngay":"26/11/2026","tien_hang":3150000,"gia_von":1600000,"lai_gop":1550000,"phai_thu":2961250,"phai_thu_gom_no_dau_ky":true,"da_thu":500000,"coc_con":70000,"tra_truoc":0,"sai_so":0}' > "$DATA/so/pt.json"
CHU="insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'); insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner');"
P goc -c "$CHU"
node "$ROOT/supabase/nhap-so/nhap_so.mjs" sql --vao "$DATA/so" --bat-dau-so 20/11/2026 --ptkd "$DATA/so/pt.json" --that --ra "$DATA/so/nhap.sql" >/dev/null
P goc < "$DATA/so/nhap.sql" >/dev/null
# Phần chăm khách (24/12/2026): mỗi bảng mới có ít nhất một dòng, có tên gọi tắt, công tắc đang bật
cat > "$DATA/so/cham.sql" <<'SQL'
insert into auth.users values ('00000000-0000-0000-0000-0000000000f1', 'troly@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-0000000000f1', 'Trợ lý (giả)', 'assistant');
update public.customers set nickname = 'Mẫu nhỏ', lead_color = 'hot_a' where code = (select min(code) from public.customers);
update public.settings set care_share_on = true;
insert into public.contacts (id, customer_id, task_group, action, customer_said) select '00000000-0000-0000-0000-0000000000f2', id, 'buy', 'response', 'Chê gói to' from public.customers order by code limit 1;
insert into public.contact_shares (contact_id, status, shared_text, flags, decided_by) values ('00000000-0000-0000-0000-0000000000f2', 'shared', 'Chê gói to', '{ten}', '00000000-0000-0000-0000-00000000000a');
insert into public.assistant_drafts (req_id, customer_id, call_on, script) select gen_random_uuid(), id, current_date + 3, 'Hỏi "gói nhỏ"' || chr(10) || 'được chưa' from public.customers order by code limit 1;
insert into public.assistant_calls (fn, result, row_count) values ('doc', 'ok', 1), ('nhap', 'dang_tat', 0);
insert into public.plan_calls (result, row_count) values ('ok', 3), ('dang_tat', 0);
insert into public.order_drafts (req_id, channel, customer_id, lines, said, note) select gen_random_uuid(), 'ptkd', id, jsonb_build_array(jsonb_build_object('sku', (select min(sku) from public.products), 'unit', 'kg', 'qty', 1.5, 'price', null)), 'Câu "giả"' || chr(10) || 'hai dòng', 'Giả' from public.customers order by code limit 1;
insert into public.order_drafts (req_id, channel, lines, said) select gen_random_uuid(), 'check_app', jsonb_build_array(jsonb_build_object('sku', (select min(sku) from public.products), 'unit', 'kg', 'qty', null, 'price', 380000)), 'Chưa rõ khách';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.orders (id, customer_id, from_draft_id) select '00000000-0000-0000-0000-0000000000f9', customer_id, id from public.order_drafts where customer_id is not null;
SQL
P goc < "$DATA/so/cham.sql" >/dev/null
# Sổ thứ hai (gộp nhánh kho, 24/12/2026): có kho, nhà cung cấp, trả NCC, giao thẳng, chiết khấu, giao nhầm; MỌI bảng đều có dòng.
taodb kho moi
for f in du_lieu.sql du_lieu_kho.sql; do P kho < "$ROOT/supabase/tests/tu_kiem/$f" >/dev/null; done
P kho < "$DATA/so/cham.sql" >/dev/null
P kho >/dev/null <<'SQL'
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.group_prices (group_code, sku, price, effective_from) values ('t_rest', 'T-1', 123000, '2026-11-01');
insert into public.promises (customer_id, kind) values (t.k(1), 'other');
insert into public.balance_checks (customer_id, result) values (t.k(1), 'ok');
insert into public.cash_checks (week_start, transfer_actual, cash_actual) values ('2026-11-02', 0, 0);
insert into public.backup_log (totals) values ('{}');
SQL
DAT=0; TRUOT=0; ok() { if [ "$2" = 1 ]; then DAT=$((DAT+1)); echo "ĐẠT   $1"; else TRUOT=$((TRUOT+1)); echo "TRƯỢT $1 ${3:-}"; fi; }
python3 "$PY" dau_van_tay sql > "$DATA/so/vt.sql"
NO="select coalesce(sum(total_outstanding), 0)::bigint from public.receivable_balances"
[ "$(P goc -c "$NO")" = 2961250 ] || { echo "Sổ giả sai tổng nợ"; exit 2; }
for n in goc kho; do
  P "$n" -c "select public.hh86_sao_luu_xuat()" > "$DATA/so/$n.json"
  python3 "$PY" khoi_phuc "$DATA/so/$n.json" "$DATA/so/$n.sql" >/dev/null
  taodb "kp_$n" moi
  if loi=$(P "kp_$n" < "$DATA/so/$n.sql" 2>&1 >/dev/null); then ok "$n: nạp vào cơ sở dữ liệu mới không lỗi" 1; else ok "$n: nạp vào cơ sở dữ liệu mới không lỗi" 0 "${loi:0:200}"; fi
  P "$n" < "$DATA/so/vt.sql" | sort > "$DATA/so/a"; P "kp_$n" < "$DATA/so/vt.sql" | sort > "$DATA/so/b"
  lech=$(diff "$DATA/so/a" "$DATA/so/b" | grep '^[<>]' | cut -d'|' -f1,2 | tr '\n' ' ' || true)
  SB=$(P "$n" -c "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'")
  [ "$(wc -l < "$DATA/so/a")" = "$SB" ] && [ -z "$lech" ] && r=1 || r=0; ok "$n: mọi bảng ($SB) khớp số dòng và mã băm" $r "$lech"
  a=$(P "kp_$n" -c "insert into public.assistant_calls (fn, result) values ('doc', 'ok') returning id"); [ "$a" = 3 ] && r=1 || r=0; ok "$n: nhật ký gọi đánh số tiếp sau khôi phục" $r "$a"
  a=$(P "kp_$n" -c "begin; insert into public.order_drafts (req_id, channel, lines, said) values (gen_random_uuid(), 'ptkd', '[{}]', 'x') returning draft_no; rollback"); [ "$a" = 3 ] && r=1 || r=0; ok "$n: đơn nháp đánh số tiếp, đơn vẫn nối đúng nháp" $r "$a"
  if [ "$n" = kho ]; then
    r=$(cut -d'|' -f1,2 "$DATA/so/a" | grep '|0$' | tr '\n' ' ' || true); [ -z "$r" ] && k=1 || k=0; ok "$n: mọi bảng đều có dòng để so" $k "$r"
    # Mọi màn đọc của kho và NCC cho cùng câu trả lời; rồi cùng làm tiếp như nhau (nhập lô, bán, trả NCC) thì vẫn ra như nhau: số tự tăng, thứ tự lô còn đúng.
    cat > "$DATA/so/doc.sql" <<'SQL'
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false) \gset x_
set role authenticated;
select 'xem', coalesce(json_agg(x), '[]') from public.hh86_kho_xem() x;
select 'ton', coalesce(json_agg(x), '[]') from public.hh86_kho_ton() x;
select 'conban', coalesce(json_agg(x), '[]') from public.hh86_kho_con_ban() x;
select 'ncc', coalesce(json_agg(x), '[]') from public.hh86_ncc_xem() x;
select 'so', s.name, (select json_agg(x) from public.hh86_ncc_so(s.id) x), (select json_agg(x) from public.hh86_ncc_mo(s.id) x) from public.suppliers s order by s.name;
select 'mo', p.sku, (select json_agg(x) from public.hh86_kho_mo(p.sku) x) from public.stock_products p order by p.sku;
SQL
    cat > "$DATA/so/tiep.sql" <<'SQL'
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false) \gset x_
set role authenticated;
select 1 from public.hh86_kho_nhap_lo('f0000000-0000-0000-0000-000000000900', 'T-1', 5, 45000, null, null, null, (select id from public.suppliers where name = 'Xưởng giả Hai'));
insert into public.orders (id, customer_id, delivery_on) values ('d0000000-0000-0000-0000-000000000900', 'c0000000-0000-0000-0000-000000000002', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('e0000000-0000-0000-0000-000000000900', 'd0000000-0000-0000-0000-000000000900', 'T-1', 30, 100000, 'manual');
update public.orders set status = 'delivered' where id = 'd0000000-0000-0000-0000-000000000900';
reset role;
select m.kind, m.sku, m.qty, m.id, l.seq from public.stock_moves m left join public.stock_lots l on l.id = m.lot_id order by m.id desc limit 12;
select max(id) from public.supplier_moves;
select order_no from public.orders where id = 'd0000000-0000-0000-0000-000000000900';
select public.hh86_tu_kiem() ->> 'ket_qua';
SQL
    a=$(P "$n" < "$DATA/so/doc.sql" 2>&1); b=$(P "kp_$n" < "$DATA/so/doc.sql" 2>&1); [ "$a" = "$b" ] && [ "${#a}" -gt 3000 ] && ! grep -q ERROR <<< "$a" && r=1 || r=0; ok "$n: tồn, lô, còn bán được, sổ nhà cung cấp đọc ra như nhau" $r "${a:0:300}"
  fi
  a=$(P "$n" -c "$NO"); b=$(P "kp_$n" -c "$NO"); [ "$a" = "$b" ] && r=1 || r=0; ok "$n: tổng nợ khớp ($a)" $r "khôi phục ra $b"
  a=$(P "$n" -c "select public.hh86_tu_kiem() ->> 'ket_qua'"); b=$(P "kp_$n" -c "select public.hh86_tu_kiem() ->> 'ket_qua'"); [ "$a$b" = datdat ] && r=1 || r=0; ok "$n: tự kiểm đạt cả trước và sau khôi phục" $r "$a / $b"
  if [ "$n" = kho ]; then a=$(P "$n" < "$DATA/so/tiep.sql" 2>&1 || true); b=$(P "kp_$n" < "$DATA/so/tiep.sql" 2>&1 || true)
    [ "$a" = "$b" ] && grep -q '^sale|T-1' <<< "$a" && ! grep -q ERROR <<< "$a" && r=1 || r=0; ok "$n: nhập lô, bán tiếp sau khôi phục: cùng lô, cùng số thứ tự, tự kiểm vẫn đạt" $r "$(diff <(echo "$a") <(echo "$b") | head -5) ${a:0:300}"; fi
done
echo "TỔNG: đạt $DAT, trượt $TRUOT"; [ "$TRUOT" = 0 ]
