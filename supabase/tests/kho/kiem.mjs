// Bài thử kho thành phẩm bước 1. Chạy qua chay.sh (cụm tạm). Mọi số là giả.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const { PGH, PGPT } = process.env, ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const ARG = d => ["-u", "postgres", "psql", "-X", "-q", "-At", "-h", PGH, "-p", PGPT, "-d", d];
let dat = 0, hong = 0; const ok = (name, c, d) => { if (c) dat++; else { hong++; console.log("KHÔNG ĐẠT: " + name + (d === undefined ? "" : " (" + String(d).slice(0, 600) + ")")); } };
const q = (d, sql) => { const r = spawnSync("sudo", [...ARG(d), "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8", maxBuffer: 1 << 28 }); if (r.status) throw new Error(r.stderr + sql.slice(0, 300)); return r.stdout.trim(); };
const tao = (mau, d) => { const r = spawnSync("sudo", ["-u", "postgres", "createdb", "-h", PGH, "-p", PGPT, "-T", mau, d], { encoding: "utf8" }); if (r.status) throw new Error(r.stderr); return d; };
const CHU = "00000000-0000-0000-0000-00000000000a", id = n => "80000000-0000-0000-0000-" + String(n).padStart(12, "0");

// Một phiên psql giữ liền, gửi từng lệnh, nhận chữ trả về tới dấu mốc.
class Phien {
  constructor(d) { this.buf = ""; this.n = 0; this.p = spawn("sudo", [...ARG(d), "-v", "ON_ERROR_STOP=0"]); const f = c => { this.buf += c; this.xem(); }; this.p.stdout.on("data", f); this.err = ""; this.p.stderr.on("data", c => this.err += c); }
  xem() { if (!this.cho) return; const i = this.buf.indexOf(this.cho.moc); if (i < 0) return; const o = this.buf.slice(0, i).trim(), c = this.cho; this.buf = this.buf.slice(i + c.moc.length + 1); this.cho = null; c.z(o); }
  chay(sql) { const moc = "@@" + ++this.n + "@@"; return new Promise(z => { this.cho = { moc, z }; this.p.stdin.write(sql + "\n\\echo " + moc + "\n"); this.xem(); }); }
  dong() { this.p.stdin.end(); }
}
const dangNhap = `select set_config('request.jwt.claim.sub', '${CHU}', false); set role authenticated;`;
// Gọi một hàm ghi, luôn trả JSON {ok, v, err}.
const BOC = `create function public.t_goi(s text) returns json language plpgsql as $$ declare v json; begin execute 'select ' || s into v; return json_build_object('ok', true, 'v', v);
  exception when others then return json_build_object('ok', false, 'err', sqlerrm); end $$; grant execute on function public.t_goi(text) to authenticated;`;
const goi = async (p, s) => JSON.parse(await p.chay(`select public.t_goi($q$${s}$q$);`));

console.log("== A. Phần tiền không đổi");
{ const HAM = `select md5(string_agg(pg_get_functiondef(p.oid) || coalesce(p.proacl::text, ''), '|' order by p.oid::regprocedure::text)) || ' ' || count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind = 'f' and p.proname not like 'stock\\_%' and p.proname not like 'hh86\\_kho\\_%' and p.proname not like 'supplier\\_%' and p.proname not like 'hh86\\_ncc\\_%' and p.proname not in ('hh86_sao_luu_xuat', 'week_cash', 'hh86_tien_tuan', 'cash_checks_guard', 'hh86_tu_kiem', 'adjustments_base_check') and p.proname not like 't\\_%'`;   // t_… là hàm của dữ liệu giả; hh86_tu_kiem (chỉ đọc) có thêm hai điều của kho từ 20261226100000
  const COT = `select md5(string_agg(c.relname || a.attname || format_type(a.atttypid, a.atttypmod) || a.attnotnull || coalesce(pg_get_expr(d.adbin, d.adrelid), ''), '|' order by c.relname, a.attnum)) || ' ' || count(*)
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and c.relname not like 'stock\\_%' and c.relname not like 'supplier%' and not (c.relname = 'cash_checks' and a.attname in ('supplier_transfer_app', 'supplier_cash_app')) and not (c.relname = 'order_adjustments' and a.attname = 'nguon')`;
  const CHOT = `select string_agg(c.relname || '.' || t.tgname || ' ' || md5(pg_get_triggerdef(t.oid)), E'\\n' order by c.relname, t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal and c.relname not like 'stock\\_%' and c.relname not like 'supplier%'`;
  const LUAT = `select md5(string_agg(p::text, '|' order by tablename, policyname)) || ' ' || count(*) from pg_policies p where tablename not like 'stock\\_%' and tablename not like 'supplier%'`;
  const RB = `select md5(string_agg(conrelid::regclass || conname || pg_get_constraintdef(oid), '|' order by conrelid::regclass::text, conname)) || ' ' || count(*) from pg_constraint where conrelid <> 0 and conrelid::regclass::text not like 'supplier%' and conrelid::regclass::text not like 'public.supplier%' and conrelid::regclass::text not like 'stock\\_%' and conrelid::regclass::text not like 'public.stock\\_%' and conname <> 'order_adjustments_nguon'`;
  for (const [ten, s] of [["Mọi hàm (trừ hàm sao lưu, tự kiểm, ba hàm tiền tuần của N3 và chốt số gốc của điều chỉnh) giống từng chữ, quyền gọi như cũ, gồm orders_after", HAM], ["Cột của mọi bảng cũ (trừ hai cột Trả NCC của cash_checks, cột nguồn của order_adjustments)", COT], ["Quyền xem, ghi từng dòng của mọi bảng cũ", LUAT], ["Ràng buộc của mọi bảng cũ", RB]]) { const a = q("truoc_kho", s), b = q("sau_kho", s); ok(ten, a === b && !a.endsWith(" 0"), a + " / " + b); }
  // Chốt số gốc của điều chỉnh: chỉ thêm đúng một dòng so nguồn hàng (Antigravity soát b0efd1b mục A-4, 26/12/2026). Từ 20261227100000 cả hai bản cùng dùng một hàm.
  { const G = `select pg_get_functiondef(p.oid) || coalesce(p.proacl::text, '') from pg_proc p where p.oid = 'private.adjustments_base_check()'::regprocedure`, a = q("truoc_kho", G), b = q("sau_kho", G), them = "\n         and x.nguon is not distinct from new.nguon";
    ok("Chốt số gốc của điều chỉnh: chỉ thêm dòng so nguồn hàng, còn lại giống từng chữ", b === a || b.replace(them, "") === a, b); }
  const a = new Set(q("truoc_kho", CHOT).split("\n")), b = q("sau_kho", CHOT).split("\n"), them = b.filter(x => !a.has(x));
  const CHO = ["order_adjustments.zz_stock_ins", "order_adjustments.zz_stock_upd", "order_adjustments.zz_supplier_ins", "order_adjustments.zz_supplier_upd", "order_adjustments.zy_stock_source_ins", "order_adjustments.zy_stock_source_upd", "order_adjustments.a0_stock_source_keep", "orders.zz_stock", "products.c_stock_unit", "returned_goods.zz_stock_ins", "returned_goods.zz_stock_upd"];
  ok("Chốt của bảng cũ: chỉ thêm chốt khóa đơn vị, ba chỗ gắn (kho, NCC) và chốt nguồn hàng ghi thêm, không đổi chốt nào", b.length === a.size + CHO.length && them.map(x => x.split(" ")[0]).sort().join() === CHO.sort().join(), them.join(";")); }

console.log("== B. Hai người ghi cùng lúc");
{ const d = tao("goc", "dong_thoi"); q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('K-1', 'Giả 1', 'kg'), ('K-2', 'Giả 2', 'kg'), ('K-3', 'Giả 3', 'kg');`);
  const p1 = new Phien(d), p2 = new Phien(d); await p1.chay(dangNhap); await p2.chay(dangNhap);
  const ton = s => q(d, `select coalesce(sum(qty), 0)::float8 from public.stock_moves where sku = '${s}'`);
  // Phiên 1 ghi trong giao dịch chưa chốt; phiên 2 ghi (phải chờ khóa); rồi phiên 1 chốt.
  const cung = async (a, b) => { await p1.chay("begin;"); const x = await goi(p1, a); const h = goi(p2, b); let cho = false;
    for (let i = 0; i < 40 && !cho; i++) { await new Promise(z => setTimeout(z, 25)); cho = q(d, `select count(*) from pg_stat_activity where datname = '${d}' and wait_event_type = 'Lock'`) !== "0"; }
    await p1.chay("commit;"); return [x, await h, cho]; };
  let [a, b, c] = await cung(`public.hh86_kho_bat('${id(1)}', 'K-1', '[{"qty":10,"cost":1000}]')`, `public.hh86_kho_bat('${id(2)}', 'K-1', '[{"qty":10,"cost":1000}]')`);
  ok("Hai người cùng bật: một người được, tồn 10", a.ok && !b.ok && b.err === "HH86_STOCK_ALREADY_ON" && ton("K-1") === "10" && c, JSON.stringify([a, b, c]));
  [a, b, c] = await cung(`public.hh86_kho_nhap_lo('${id(3)}', 'K-1', 5, 1100)`, `public.hh86_kho_nhap_lo('${id(3)}', 'K-1', 5, 1100)`);
  ok("Bấm Lưu hai lần cùng lúc, cùng mã: chỉ một lô", a.ok && b.ok && b.v.repeat === true && ton("K-1") === "15" && c, JSON.stringify([a, b, c]));
  [a, b, c] = await cung(`public.hh86_kho_xuat_khac('${id(4)}', 'gift', 'K-1', 12, 'giả')`, `public.hh86_kho_xuat_khac('${id(5)}', 'spoiled', 'K-1', 12, 'giả')`);
  ok("Hai người cùng xuất 12 kg khi còn 15: cả hai ghi, tồn −9, không lô nào âm", a.ok && b.ok && b.v.thieu && ton("K-1") === "-9" && c && q(d, "select count(*) from (select 1 from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0) x") === "0", JSON.stringify([a, b, c]));
  await goi(p1, `public.hh86_kho_nhap_lo('${id(6)}', 'K-1', 9, 1100)`);
  [a, b, c] = await cung(`public.hh86_kho_kiem_dem('${id(7)}', '[{"sku":"K-1","counted":4,"seen":0}]')`, `public.hh86_kho_kiem_dem('${id(8)}', '[{"sku":"K-1","counted":4,"seen":0}]')`);
  ok("Hai người cùng đếm ra 4: chỉ bù một lần, người sau được báo số đã đổi", a.ok && !b.ok && b.err === "HH86_STOCK_CHANGED" && ton("K-1") === "4", JSON.stringify([a, b]));
  await goi(p1, `public.hh86_kho_vay('${id(9)}', 'K-1', 5, 'Xưởng giả')`); const lo = q(d, "select id from public.stock_lots where source = 'borrow'");
  [a, b] = await cung(`public.hh86_kho_tra_vay('${id(10)}', '${lo}', 4)`, `public.hh86_kho_tra_vay('${id(11)}', '${lo}', 4)`);
  ok("Hai người cùng trả 4 kg cho lần vay 5 kg: chỉ một lần được", a.ok && !b.ok && b.err === "HH86_STOCK_BORROW_OVER" && ton("K-1") === "5", JSON.stringify([a, b]));
  [a, b] = await cung(`public.hh86_kho_bo('${id(12)}', '${id(10)}', 'giả')`, `public.hh86_kho_bo('${id(13)}', '${id(10)}', 'giả')`);
  ok("Hai người cùng bỏ một lần ghi: chỉ bỏ một lần", a.ok && !b.ok && b.err === "HH86_STOCK_VOIDED" && ton("K-1") === "9", JSON.stringify([a, b]));
  await goi(p1, `public.hh86_kho_bat('${id(20)}', 'K-2', '[{"qty":5,"cost":1000}]')`); await goi(p1, `public.hh86_kho_bat('${id(21)}', 'K-3', '[{"qty":5,"cost":1000}]')`);
  const dem = (n, x, y) => `public.hh86_kho_kiem_dem('${id(n)}', '[{"sku":"${x}","counted":4,"seen":5},{"sku":"${y}","counted":4,"seen":5}]')`;
  [a, b] = await Promise.all([goi(p1, dem(22, "K-2", "K-3")), goi(p2, dem(23, "K-3", "K-2"))]);
  ok("Hai người đếm hai sản phẩm ngược thứ tự: không khóa chéo", [a, b].filter(x => x.ok).length === 1 && [a, b].some(x => x.err === "HH86_STOCK_CHANGED") && ton("K-2") === "4" && ton("K-3") === "4", JSON.stringify([a, b]));
  const cl = (n, x, y) => `public.hh86_kho_chuyen_loai('${id(n)}', '${x}', '${y}', 1, null, true)`;
  const hong = [];
  for (let v = 0; v < 60; v++) { const r = await Promise.all([goi(p1, cl(1000 + 2 * v, "K-2", "K-3")), goi(p2, cl(1001 + 2 * v, "K-3", "K-2"))]); if (!r[0].ok || !r[1].ok) hong.push(r); }
  ok("Hai người chuyển loại ngược chiều cùng lúc, 60 lượt: không khóa chéo, tổng giữ nguyên", !hong.length && ton("K-2") === "4" && ton("K-3") === "4", JSON.stringify(hong[0]));
  // Codex soát b0efd1b mục 6 (26/12/2026): hai máy ghi giống hệt, khác mã, cùng lúc: người sau phải chờ khóa sản phẩm rồi mới kiểm, nên được hỏi.
  for (const [ten, n, l] of [["nhập", 30, (m, k) => `public.hh86_kho_nhap_lo('${id(m)}', 'K-2', 7, 1100${k})`], ["vay", 34, (m, k) => `public.hh86_kho_vay('${id(m)}', 'K-2', 7, 'Bạn giả'${k})`], ["xuất khác", 38, (m, k) => `public.hh86_kho_xuat_khac('${id(m)}', 'gift', 'K-2', 7, 'giả'${k})`],
    ["chuyển loại", 42, (m, k) => `public.hh86_kho_chuyen_loai('${id(m)}', 'K-2', 'K-3', 7${k})`], ["trả vay", 46, (m, k) => `public.hh86_kho_tra_vay('${id(m)}', (select lot_id from public.stock_moves where op_id = '${id(34)}'), 2${k})`],
    ["trả xưởng", 50, (m, k) => `public.hh86_kho_tra_xuong('${id(m)}', (select lot_id from public.stock_moves where op_id = '${id(30)}'), 2, 'giả'${k})`]]) {
    const so = () => q(d, `select count(distinct op_id) from public.stock_moves where op_id in ('${id(n)}', '${id(n + 1)}')`); [a, b, c] = await cung(l(n, ""), l(n + 1, "")); const s1 = so(), y = await goi(p2, l(n + 1, ", p_dup_ok => true")), z = await goi(p2, l(n + 1, ""));
    ok(`Hai máy ${ten} giống hệt cùng lúc, khác mã: ghi một, máy sau được hỏi; Vẫn ghi thì ghi; gửi lại báo đã ghi`, a.ok && c && !b.ok && b.err === "HH86_NGHI_TRUNG" && s1 === "1" && y.ok && !y.v.repeat && so() === "2" && z.ok && z.v.repeat === true, JSON.stringify([a, b, c, s1, y, z])); }
  p1.dong(); p2.dong(); }

console.log("== B2. Hai người cùng giao đơn");
{ const d = tao("goc", "giao_cung"), K = "81000000-0000-0000-0000-000000000001", D = n => "82000000-0000-0000-0000-" + String(n).padStart(12, "0"), L = n => "83000000-0000-0000-0000-" + String(n).padStart(12, "0");
  const M = 60;   // số cặp đơn ngược thứ tự
  q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('G-1', 'Giả 1', 'kg'), ('G-2', 'Giả 2', 'kg'), ('G-3', 'Giả 3', 'kg'), ('G-9', 'Chưa bật kho (giả)', 'kg');
    insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g_kho', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status) select ('81000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'G-' || i, 'Khách giả ' || i, 'g_kho', '${CHU}', '0900 000 00' || i, 'active' from generate_series(1, 2) i;
    -- Đơn lẻ: G-1, G-2, G-3. Đơn chẵn: ngược lại. Mỗi dòng 1 kg. Hai khách khác nhau, để chỉ còn kho là chỗ chung.
    insert into public.orders (id, customer_id, status, delivery_on) select ('82000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, ('81000000-0000-0000-0000-' || lpad((1 + i % 2)::text, 12, '0'))::uuid, 'confirmed', private.vn_today() from generate_series(1, ${2 * M + 20}) i;
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source, created_at) select ('83000000-0000-0000-0000-' || lpad((i * 10 + j)::text, 12, '0'))::uuid, ('82000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'G-' || case when i % 2 = 1 then j else 4 - j end, 1, 100000, 'manual', now() from generate_series(1, ${2 * M + 20}) i, generate_series(1, 3) j order by i, j;`);
  const p1 = new Phien(d), p2 = new Phien(d); await p1.chay(dangNhap); await p2.chay(dangNhap);
  const ton = () => q(d, "select string_agg(private.stock_balance(sku)::float8::text, ' ' order by sku) from public.stock_products"), sach = () => q(d, `select (select count(*) from (select 1 from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0) x) + (select count(*) from (select sku from public.stock_moves where lot_id is null group by sku having sum(qty) < 0) x join lateral private.stock_open_lots(x.sku) o on true)
     + (select count(*) from public.orders o cross join lateral private.stock_order_want(o.id) w where w.want <> coalesce((select -sum(m.qty) from public.stock_moves m where m.order_line_id = w.line_id and m.sku = w.sku), 0))`) === "0";
  const CHAY = `create function public.t_giao(o uuid) returns json language plpgsql as $$ declare n int; begin update public.orders set status = 'delivered' where id = o; get diagnostics n = row_count; return json_build_object('ok', true, 'n', n); exception when others then return json_build_object('ok', false, 'err', sqlerrm); end $$; grant execute on function public.t_giao(uuid) to authenticated;`; q(d, CHAY);
  const giao = async (p, n) => JSON.parse(await p.chay(`select public.t_giao('${D(n)}');`));
  for (const k of [1, 2, 3]) await goi(p1, `public.hh86_kho_bat('${id(3000 + k)}', 'G-${k}', '[{"qty":100,"cost":1000},{"qty":100,"cost":2000}]')`);
  // Một đơn, hai người cùng bấm.
  await p1.chay("begin;"); const a = await giao(p1, 1), hb = giao(p2, 1); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); const b = await hb;
  ok("Hai người cùng bấm Đã giao một đơn: chỉ trừ một lần", a.ok && ton() === "199 199 199" && q(d, `select count(*) from public.stock_moves where order_line_id = '${L(11)}'`) === "1", JSON.stringify([a, b]) + ton());
  // Các cặp đơn ngược thứ tự sản phẩm, cùng lúc.
  const hong = []; for (let v = 1; v <= M; v++) { const r = await Promise.all([giao(p1, 2 * v), giao(p2, 2 * v + 1)]); if (!r[0].ok || !r[1].ok) hong.push(r); }
  ok(`${M} cặp đơn cùng nhiều sản phẩm theo thứ tự ngược nhau: không khóa chéo, trừ đủ`, !hong.length && ton() === [1, 2, 3].map(() => 200 - 1 - 2 * M).join(" ") && sach(), JSON.stringify(hong[0]) + ton());
  // Giao đơn cùng lúc với nhập lô, kiểm đếm, chuyển loại.
  const N0 = 2 * M + 2, viec = [`public.hh86_kho_nhap_lo('${id(3010)}', 'G-3', 5, 1500)`, `public.hh86_kho_chuyen_loai('${id(3011)}', 'G-3', 'G-1', 2)`, `public.hh86_kho_xuat_khac('${id(3012)}', 'gift', 'G-2', 90, 'giả')`, `public.hh86_kho_chuyen_loai('${id(3013)}', 'G-1', 'G-3', 2)`]; const h2 = [];
  for (const [i, s] of viec.entries()) { const r = await Promise.all([giao(p1, N0 + i), goi(p2, s)]); if (!r[0].ok || !r[1].ok) h2.push(r); }
  ok("Giao đơn cùng lúc với nhập lô, chuyển loại, xuất khác: đều ghi được, không khóa chéo", !h2.length && sach(), JSON.stringify(h2));
  // Đếm trong lúc đơn khác đang giao: số trên màn hình đã đổi thì phải xem lại, không ghi đè.
  const G = N0 + 4, t0 = Number(ton().split(" ")[0]); await p1.chay("begin;"); await giao(p1, G); const hd = goi(p2, `public.hh86_kho_kiem_dem('${id(3014)}', '[{"sku":"G-1","counted":3,"seen":${t0}}]')`); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); const dd = await hd;
  ok("Đếm kho đúng lúc có đơn vừa giao: báo số đã đổi, không ghi", !dd.ok && dd.err === "HH86_STOCK_CHANGED" && Number(ton().split(" ")[0]) === t0 - 1, JSON.stringify(dd));
  // Giao thẳng và bấm Đã giao cùng một đơn.
  const T = N0 + 5, thang = `public.hh86_kho_giao_thang('${id(3015)}', '${D(T)}', jsonb_build_array(jsonb_build_object('line_id', '${L(T * 10 + 1)}', 'cost', 1234)), thu.thay('${D(T)}'))`;
  await p1.chay("begin;"); const x1 = await goi(p1, thang), h3 = giao(p2, T); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); const x2 = await h3;
  ok("Giao thẳng cùng lúc với nút Đã giao: một khoản nợ, trừ một lần", x1.ok && q(d, `select count(*) from public.receivables where order_id = '${D(T)}'`) === "1" && q(d, `select count(*) from public.stock_moves where kind = 'sale' and source_id = '${D(T)}'`) === "3" && sach(), JSON.stringify([x1, x2]));
  // Đúng phần tiền như nút Đã giao: hai đơn giống hệt, một đơn giao thẳng, một đơn bấm nút.
  const U = N0 + 8; await goi(p1, `public.hh86_kho_giao_thang('${id(3016)}', '${D(U)}', jsonb_build_array(jsonb_build_object('line_id', '${L(U * 10 + 1)}', 'cost', 1234)), thu.thay('${D(U)}'))`); await giao(p1, U + 2);
  const anh = n => q(d, `select (select (to_jsonb(o) - array['id', 'order_no', 'created_at', 'delivered_at'])::text from public.orders o where o.id = '${D(n)}') || (select string_agg((to_jsonb(r) - array['id', 'order_id', 'created_at'])::text, '|') from public.receivables r where r.order_id = '${D(n)}') || (select string_agg(l.sku || l.qty_delivered || l.delivery_status, '|' order by l.id) from public.order_lines l where l.order_id = '${D(n)}')`);
  ok("Giao thẳng cho ra đơn, khoản nợ, dòng đơn giống hệt nút Đã giao", anh(U) === anh(U + 2) && anh(U).length > 200, anh(U) + "\n" + anh(U + 2));
  // Câu hỏi "Hàng có về kho không?" (22/12/2026): hai người trả lời cùng lúc; trả lời cùng lúc với đếm kho.
  const huy = (n, m) => `public.hh86_ghi_huy_giao('${id(m)}', '${D(n)}', 'undo_delivery', 'Giả', null, null, 'approved', null)`, soTon = s => Number(q(d, `select private.stock_balance('${s}')`));
  const demHet = async m => goi(p1, `public.hh86_kho_kiem_dem('${id(m)}', (select jsonb_agg(jsonb_build_object('sku', sku, 'counted', greatest(ton, 0), 'seen', ton)) from public.hh86_kho_ton()))`);
  const tra = (n, m, a) => `public.hh86_kho_tra_loi('${id(m)}', '${D(n)}', (select jsonb_agg(jsonb_build_object('key', key, 'answer', '${a}', 'seen', count_id)) from public.hh86_kho_can_xem() where order_id = '${D(n)}'))`;
  const V = N0 + 10; await giao(p1, V); const v0 = await demHet(3020), v1 = await goi(p1, huy(V, 3021)), t1 = soTon("G-1");
  await p1.chay("begin;"); const y1 = await goi(p1, tra(V, 3022, "yes")), hy = goi(p2, tra(V, 3023, "yes")); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); const y2 = await hy;
  ok("Hai người cùng trả lời Có: chỉ cộng một lần", v0.ok && v1.ok && y1.ok && !y2.ok && y2.err === "HH86_STOCK_REVIEW" && soTon("G-1") === t1 + 1 && sach(), JSON.stringify([v0, v1, y1, y2]));
  const W = N0 + 12; await giao(p1, W); await demHet(3030); await goi(p1, huy(W, 3031)); const t2 = soTon("G-1");
  await p1.chay("begin;"); const z1 = await demHet(3032), hz = goi(p2, tra(W, 3033, "yes")); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); const z2 = await hz;
  ok("Trả lời đúng lúc đang đếm kho lại: từ chối, không cộng", z1.ok && !z2.ok && z2.err === "HH86_STOCK_CHANGED" && soTon("G-1") === t2, JSON.stringify([z1, z2]));
  ok("Giao, đếm, đưa về đồng thời xong: sổ kho vẫn sạch, câu hỏi còn đủ ba dòng", sach() && q(d, `select count(*) from private.stock_review_list('${D(W)}') where state = 'ask'`) === "3");
  p1.dong(); p2.dong(); }

console.log("== B3. Hai người cùng ghi sổ NCC");
{ const d = "giao_cung", p1 = new Phien(d), p2 = new Phien(d); await p1.chay(dangNhap); await p2.chay(dangNhap);
  const n1 = await goi(p1, `public.hh86_ncc_them('${id(5001)}', 'Xưởng giả', null, private.vn_today(), 1000000, 'Giả')`), N = n1.v.supplier_id, no = () => q(d, `select private.supplier_balance('${N}')`);
  const cung = async (a, b) => { await p1.chay("begin;"); const x = await goi(p1, a), h = goi(p2, b); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); return [x, await h]; };
  const tra = (m, a, thay) => `public.hh86_ncc_ghi('${id(m)}', '${N}', 'payment', ${a}, null, 'cash', p_seen => ${thay})`;
  let r = await cung(tra(5010, 100000, 1000000), tra(5010, 100000, 1000000)); ok("Trả tiền NCC, gửi hai lần cùng lúc cùng mã: một dòng", r[0].ok && r[1].ok && r[1].v.repeat && no() === "900000", JSON.stringify(r));
  r = await cung(tra(5011, 200000, 900000), tra(5012, 200000, 700000)); ok("Hai người cùng ghi một khoản trả: người sau được hỏi lại", r[0].ok && !r[1].ok && r[1].err === "HH86_NGHI_TRUNG" && no() === "700000", JSON.stringify(r));
  const D = r[0].v.dong[0]; r = await cung(`public.hh86_ncc_bo('${id(5013)}', ${D}, 'Giả')`, `public.hh86_ncc_bo('${id(5014)}', ${D}, 'Giả')`); ok("Hai người cùng bỏ một dòng: bỏ một lần", r[0].ok && !r[1].ok && r[1].err === "HH86_NCC_VOIDED" && no() === "900000", JSON.stringify(r));
  const D0 = q(d, `select id from public.supplier_moves where op_id = '${id(5001)}'`); await goi(p1, `public.hh86_ncc_bo('${id(5015)}', ${D0}, 'Giả')`);
  r = await cung(`public.hh86_ncc_dau_ky('${id(5016)}', '${N}', 300000, 'Giả')`, `public.hh86_ncc_dau_ky('${id(5017)}', '${N}', 300000, 'Giả')`); ok("Hai người cùng ghi nợ đầu kỳ: chỉ một", r[0].ok && !r[1].ok && r[1].err === "HH86_NCC_OPENING_EXISTS" && no() === "200000", JSON.stringify(r));
  r = await cung(`public.hh86_ncc_them('${id(5018)}', 'Xưởng B', null, private.vn_today(), 0)`, `public.hh86_ncc_them('${id(5019)}', 'xưởng b', null, private.vn_today(), 0)`); ok("Hai người cùng thêm một NCC: chỉ một", r[0].ok && !r[1].ok && r[1].err === "HH86_NCC_NAME_EXISTS", JSON.stringify(r));
  // Nối với kho: số nợ sau mỗi lần phải đúng dù hai việc trên cùng một lô chạy sát nhau.
  const N2 = r[0].v.supplier_id, no2 = () => q(d, `select private.supplier_balance('${N2}')`), lo = m => q(d, `select lot_id from public.stock_moves where op_id = '${id(m)}' and kind in ('purchase', 'borrow_in') limit 1`);
  const nhap = (m, a) => `public.hh86_kho_nhap_lo('${id(m)}', 'G-1', ${a}, 100000, null, null, null, '${N2}')`;
  r = await cung(nhap(5030, 10), nhap(5030, 10)); ok("Nhập lô có NCC, gửi hai lần cùng lúc: nợ một lần", r[0].ok && r[1].ok && no2() === "1000000", JSON.stringify(r) + no2());
  const A = lo(5030);
  r = await cung(`public.hh86_kho_tra_xuong('${id(5031)}', '${A}', 4, 'Giả')`, `public.hh86_kho_sua_gia_lo('${id(5032)}', '${A}', 90000, 'Giả')`); ok("Người trả xưởng, người sửa giá cùng một lô: nợ 6 × 90.000", r[0].ok && r[1].ok && no2() === "540000", JSON.stringify(r) + no2());
  r = await cung(`public.hh86_kho_sua_gia_lo('${id(5033)}', '${A}', 80000, 'Giả')`, `public.hh86_kho_bo('${id(5034)}', '${id(5031)}', 'Giả')`); ok("Người sửa giá, người bỏ lần trả: nợ 10 × 80.000", r[0].ok && r[1].ok && no2() === "800000", JSON.stringify(r) + no2());
  r = await cung(nhap(5035, 1), `public.hh86_ncc_ghi('${id(5036)}', '${N2}', 'payment', 100000, null, 'cash', p_seen => 900000)`); ok("Người nhập hàng, người trả tiền cùng một NCC: không mất dòng nào", r[0].ok && r[1].ok && no2() === "800000", JSON.stringify(r) + no2());
  await goi(p1, `public.hh86_kho_vay('${id(5037)}', 'G-1', 3, 'Quán giả')`); const V = lo(5037), mua = m => `public.hh86_kho_chuyen_mua('${id(m)}', '${V}', '${N2}', 50000, thu.con('${V}'))`;
  r = await cung(mua(5038), mua(5039)); ok("Hai người cùng chuyển một lần vay thành mua: chỉ một", r[0].ok && !r[1].ok && r[1].err === "HH86_STOCK_BORROW_OVER" && no2() === "950000", JSON.stringify(r) + no2());
  // Codex soát b0efd1b mục 5 (26/12/2026): vay 5, trả 2, máy hai hiện còn 3; đúng lúc máy một bỏ lần trả thì máy hai bấm chuyển thành mua: phải chờ, rồi bị từ chối.
  { await goi(p1, `public.hh86_kho_vay('${id(5090)}', 'G-1', 5, 'Quán giả C')`); const W = lo(5090), t0 = no2(); await goi(p1, `public.hh86_kho_tra_vay('${id(5091)}', '${W}', 2)`);
    r = await cung(`public.hh86_kho_bo('${id(5092)}', '${id(5091)}', 'Giả')`, `public.hh86_kho_chuyen_mua('${id(5093)}', '${W}', '${N2}', 50000, 3)`); ok("Bỏ lần trả vay cùng lúc với chuyển thành mua: số còn vay đã khác thì không ghi nợ", r[0].ok && !r[1].ok && r[1].err === "HH86_STOCK_BORROW_CHANGED" && no2() === t0, JSON.stringify(r) + no2());
    r = await goi(p2, `public.hh86_kho_chuyen_mua('${id(5094)}', '${W}', '${N2}', 50000, 5)`); ok("… xem lại đúng 5 thì ghi", r.ok && Number(no2()) === Number(t0) + 250000, JSON.stringify(r) + no2()); await goi(p1, `public.hh86_kho_bo('${id(5095)}', '${id(5094)}', 'Giả')`); }
  r = await cung(`public.hh86_kho_bo('${id(5040)}', '${id(5038)}', 'Giả')`, `public.hh86_kho_bo('${id(5041)}', '${id(5038)}', 'Giả')`); ok("Hai người cùng bỏ lần chuyển đó: bỏ một lần", r[0].ok && !r[1].ok && r[1].err === "HH86_STOCK_VOIDED" && no2() === "800000", JSON.stringify(r) + no2());
  // Hàng xưởng giao nhầm sang sản phẩm chưa bật kho (Codex mục 3): người điền giá, người khai thêm, cùng lúc.
  q(d, `create function public.t_nham(l uuid, n numeric) returns json language plpgsql as $$ begin insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values (l, 'wrong_item', null, null, -n, 'Giả', 'approved'), (l, 'wrong_item', 'G-9', 100000, n, 'Giả', 'approved'); return '{}'; end $$; grant execute on function public.t_nham(uuid, numeric) to authenticated;`);
  const OD = "82000000-0000-0000-0000-" + String(139).padStart(12, "0"), LD = "83000000-0000-0000-0000-" + String(1391).padStart(12, "0"), no0 = Number(no2()); const g0 = [await goi(p1, `public.hh86_kho_giao_thang('${id(5050)}', '${OD}', jsonb_build_array(jsonb_build_object('line_id', '${LD}', 'cost', 100000, 'supplier_id', '${N2}')), thu.thay('${OD}'))`), await goi(p1, `public.t_nham('${LD}', 0.25)`)];
  const mon = q(d, `select id from public.supplier_items where order_line_id = '${LD}' and root_id is null`), gia = (m, c, g) => `public.hh86_ncc_gia('${id(m)}', ${mon}, ${c}, ${g})`;
  r = await cung(gia(5051, 40000, "null"), `public.t_nham('${LD}', 0.25)`); ok("Người điền giá, người khai giao nhầm thêm: nợ = 0,5 × 100.000 + 0,5 × 40.000", g0.every(x => x.ok) && r[0].ok && r[1].ok && Number(no2()) === no0 + 70000, JSON.stringify([g0, r]) + no2());
  r = await cung(`public.t_nham('${LD}', 0.25)`, gia(5052, 60000, "'Giả'")); ok("… ngược thứ tự: nợ = 0,25 × 100.000 + 0,75 × 60.000", r[0].ok && r[1].ok && Number(no2()) === no0 + 70000, JSON.stringify(r) + no2());
  r = await cung(gia(5053, 20000, "'Giả'"), gia(5053, 20000, "'Giả'")); ok("… điền giá gửi hai lần cùng mã: một lần", r[0].ok && r[1].ok && r[1].v.repeat && Number(no2()) === no0 + 40000, JSON.stringify(r) + no2());

  // Codex soát 7334225 mục 4 (23/12/2026): trả tiền và nợ do kho ghi phải xếp hàng trên cùng một NCC; thiếu số app đang hiện thì không ghi.
  const s2 = N2, het = (m, a, thay) => `public.hh86_ncc_ghi('${id(m)}', '${s2}', 'payment', ${a}, null, 'cash', p_seen => ${thay})`, no3 = () => Number(no2()), ngu = ms => new Promise(z => setTimeout(z, ms));
  const thieu = await goi(p1, `public.hh86_ncc_ghi('${id(5060)}', '${s2}', 'payment', 1000, null, 'cash')`); ok("Trả tiền thiếu số app đang hiện: không ghi, trả về số máy chủ", !thieu.ok && thieu.err === "HH86_NCC_CHANGED", JSON.stringify(thieu));
  let n0 = no3(), xong = false; await p1.chay("begin;"); let kq = await goi(p1, nhap(5061, 3)), hen = goi(p2, het(5062, n0, n0)).then(x => (xong = true, x)); await ngu(300); let doi = !xong; await p1.chay("commit;"); let b2 = await hen;
  ok("Kho đang ghi thêm nợ, người khác bấm Trả hết: phải chờ, rồi báo nợ đã đổi, không ghi", kq.ok && doi && !b2.ok && b2.err === "HH86_NCC_CHANGED" && no3() === n0 + 300000, JSON.stringify([kq, doi, b2, no3()]));
  n0 = no3(); xong = false; await p1.chay("begin;"); kq = await goi(p1, het(5063, n0, n0)); hen = goi(p2, nhap(5064, 2)).then(x => (xong = true, x)); await ngu(300); doi = !xong; await p1.chay("commit;"); b2 = await hen;
  ok("Đang Trả hết, kho nhận hàng: kho chờ khoản trả xong rồi mới ghi nợ; còn nợ đúng phần mới", kq.ok && kq.v.con_no === 0 && doi && b2.ok && no3() === 200000, JSON.stringify([kq, doi, b2, no3()]));
  // Nhiều NCC trong một đơn, hai đơn ngược thứ tự, cùng lúc với trả tiền: khóa NCC theo một thứ tự nên không khóa chéo.
  const s1 = N, CAP = 40, oid = n => "84000000-0000-0000-0000-" + String(n).padStart(12, "0"), lid = n => "85000000-0000-0000-0000-" + String(n).padStart(12, "0");
  q(d, "insert into public.products (sku, name, base_unit) values ('G-91', 'Giả 91', 'kg'), ('G-92', 'Giả 92', 'kg');");
  await goi(p1, `public.hh86_kho_bat('${id(5065)}', 'G-91', '[]')`); await goi(p1, `public.hh86_kho_bat('${id(5066)}', 'G-92', '[]')`);
  q(d, `insert into public.orders (id, customer_id, status, delivery_on) select ('84000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, ('81000000-0000-0000-0000-' || lpad((1 + i % 2)::text, 12, '0'))::uuid, 'confirmed', private.vn_today() from generate_series(1, ${2 * CAP}) i;
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) select ('85000000-0000-0000-0000-' || lpad((i * 10 + j)::text, 12, '0'))::uuid, ('84000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, case when i % 2 = 0 then 'G-' || j else 'G-9' || j end, 2, 100000, 'manual' from generate_series(1, ${2 * CAP}) i, generate_series(1, 2) j;`);
  const thangHai = (m, n, a, b) => `public.hh86_kho_giao_thang('${id(m)}', '${oid(n)}', '[{"line_id":"${lid(n * 10 + 1)}","cost":1000,"supplier_id":"${a}"},{"line_id":"${lid(n * 10 + 2)}","cost":1000,"supplier_id":"${b}"}]', thu.thay('${oid(n)}'))`;
  const h4 = [], tr1 = [Number(no()), no3()]; for (let v = 1; v <= CAP; v++) { const r4 = await Promise.all([goi(p1, thangHai(5100 + 2 * v, 2 * v - 1, s1, s2)), goi(p2, thangHai(5101 + 2 * v, 2 * v, s2, s1))]); if (!r4[0].ok || !r4[1].ok) h4.push(r4); }
  ok(`${CAP} cặp đơn giao thẳng, hai NCC ngược thứ tự: không khóa chéo, nợ đủ`, !h4.length && Number(no()) === tr1[0] + CAP * 4000 && no3() === tr1[1] + CAP * 4000, JSON.stringify(h4[0]) + [tr1, no(), no3()]);

  // Codex soát 7334225 mục 6: một người khai giao nhầm (giữ dòng đơn, đang chờ sản phẩm người thứ ba giữ), một người điền giá đúng món đó.
  const p3 = new Phien(d); await p3.chay(dangNhap); n0 = no3();
  await p3.chay("begin;"); await goi(p3, `public.hh86_kho_nhap_lo('${id(5070)}', 'G-1', 1, 1000)`);
  hen = goi(p1, `public.t_nham('${LD}', 0.25)`); await ngu(400); const hen2 = goi(p2, gia(5071, 30000, "'Giả'")); await ngu(400); await p3.chay("commit;");
  const [e1, e2] = await Promise.all([hen, hen2]); ok("Điền giá đúng lúc khai giao nhầm trên cùng dòng đơn: không khóa chết; cả 1 kg đã thành hàng nhầm, nợ = 1 × 30.000", e1.ok && e2.ok && no3() === n0 - 0.25 * 100000 - 0.75 * 20000 + 30000, JSON.stringify([e1, e2, n0, no3()])); p3.dong();
  // Antigravity soát 6d8caa8 mục A1 (25/12/2026): một người đang giao lại đơn, một người bỏ lần giao thẳng của chính đơn đó: phải chờ, rồi bị từ chối.
  const o9 = 2 * CAP + 9; q(d, `insert into public.orders (id, customer_id, status, delivery_on) values ('${oid(o9)}', '81000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today());
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) select ('85000000-0000-0000-0000-' || lpad((${o9 * 10} + j)::text, 12, '0'))::uuid, '${oid(o9)}', 'G-9' || j, 2, 100000, 'manual' from generate_series(1, 2) j;
    create function public.t_giao_lai(o uuid) returns void language sql as $$ update public.orders set status = 'delivered' where id = o $$; grant execute on function public.t_giao_lai(uuid) to authenticated;`);
  const g9 = [await goi(p1, thangHai(5080, o9, s1, s2)), await goi(p1, `public.hh86_ghi_huy_giao('${id(5081)}', '${oid(o9)}', 'undo_delivery', 'Giả', null, null, 'approved', null)`)], n9 = [no(), no3()];
  xong = false; await p1.chay("begin;"); kq = await goi(p1, `public.t_giao_lai('${oid(o9)}')`); hen = goi(p2, `public.hh86_kho_bo('${id(5082)}', '${id(5080)}', 'Giả')`).then(x => (xong = true, x)); await ngu(300); doi = !xong; await p1.chay("commit;"); b2 = await hen;
  ok("Người giao lại, người bỏ lần giao thẳng của đơn đó: người bỏ phải chờ rồi bị từ chối, nợ hai xưởng giữ nguyên", g9.every(x => x.ok) && kq.ok && doi && !b2.ok && b2.err === "HH86_STOCK_DIRECT_DELIVERED" && no() === n9[0] && no3() === n9[1], JSON.stringify([g9, kq, doi, b2, n9, no(), no3()]));
  // Codex soát b0efd1b mục 2 (26/12/2026): app đang hiện 5; máy một đang sửa đơn thành 8, máy hai bấm giao thẳng: phải chờ, rồi bị từ chối; xem lại đúng 8 thì giao.
  { const m = o9 + 1; q(d, `insert into public.orders (id, customer_id, status, delivery_on) values ('${oid(m)}', '81000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today());
      insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${lid(m * 10 + 1)}', '${oid(m)}', 'G-91', 5, 100000, 'manual');
      create function public.t_sua_dong(l uuid, n numeric) returns void language sql as $$ update public.order_lines set qty_ordered = n where id = l $$; grant execute on function public.t_sua_dong(uuid, numeric) to authenticated;`);
    const hien = () => q(d, `select thu.thay('${oid(m)}')`), h5 = hien(), n5 = no(), t5 = q(d, "select count(*) from public.stock_moves"), th = (o, h) => `public.hh86_kho_giao_thang('${id(o)}', '${oid(m)}', '[{"line_id":"${lid(m * 10 + 1)}","cost":1000,"supplier_id":"${s1}"}]', '${h}')`;
    xong = false; await p1.chay("begin;"); kq = await goi(p1, `public.t_sua_dong('${lid(m * 10 + 1)}', 8)`); hen = goi(p2, th(5096, h5)).then(x => (xong = true, x)); await ngu(300); doi = !xong; await p1.chay("commit;"); b2 = await hen;
    ok("Đơn vừa đổi 5 thành 8 ở máy khác: giao thẳng phải chờ rồi bị từ chối, không ghi kho, không ghi nợ", kq.ok && doi && !b2.ok && b2.err === "HH86_STOCK_ORDER_CHANGED" && no() === n5 && q(d, "select count(*) from public.stock_moves") === t5, JSON.stringify([kq, doi, b2, n5, no()]));
    b2 = await goi(p2, th(5097, hien())); ok("… xem lại đúng 8 thì giao, nợ xưởng 8 kg", b2.ok && Number(no()) === Number(n5) + 8000, JSON.stringify([b2, n5, no()])); }
  p1.dong(); p2.dong(); }

console.log("== B4. Hai người cùng chuyển kg giữa hai dòng của một đơn (Codex soát 14db74e lỗi 1, 27/12/2026)");
{ const d = tao("goc", "chuyen_kg"), O = "84000000-0000-0000-0000-000000000001", L = i => "85000000-0000-0000-0000-00000000000" + i;
  q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('C-1', 'Giả', 'kg'); insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g_ck', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('81000000-0000-0000-0000-000000000001', 'C-1', 'Khách giả', 'g_ck', '${CHU}', '0900 000 009', 'active'); insert into public.orders (id, customer_id, status, delivery_on, surcharge_bp) values ('${O}', '81000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today(), 450);
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${L(1)}', '${O}', 'C-1', 4, 500000, 'manual'), ('${L(2)}', '${O}', 'C-1', 4, 500000, 'manual');
    select set_config('request.jwt.claim.sub', '${CHU}', false); update public.orders set status = 'delivered' where id = '${O}'; insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('${L(1)}', 'price_change', -100000, 'Giả', 'approved');
    create function public.t_chuyen(m uuid) returns json language plpgsql as $$ begin insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, base_qty, base_goods)
      values (m, '${L(1)}', 'entry_fix', 'C-1', 500000, 1, 'Giả', 'approved', 4, 1900000), (m, '${L(2)}', 'entry_fix', 'C-1', 500000, -1, 'Giả', 'approved', 4, 2000000); return json_build_object('n', 2); end $$; grant execute on function public.t_chuyen(uuid) to authenticated;`);
  const p1 = new Phien(d), p2 = new Phien(d); await p1.chay(dangNhap); await p2.chay(dangNhap);
  const cung = async (a, b) => { await p1.chay("begin;"); const x = await goi(p1, a), h = goi(p2, b); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); return [x, await h]; };
  const so = () => q(d, `select total_outstanding from public.receivable_balances where order_id = '${O}' and voided_at is null`);
  let r = await cung(`public.t_chuyen('${id(9001)}')`, `public.t_chuyen('${id(9002)}')`); ok("Hai người cùng chuyển 1 kg, thêm trước bớt sau: một lần được, người sau được báo số đã đổi, nợ 4.075.500", r[0].ok && !r[1].ok && r[1].err === "HH86_DU_LIEU_DA_DOI" && so() === "4075500", JSON.stringify(r) + so());
  r = await cung(`public.t_chuyen('${id(9001)}')`, `public.t_chuyen('${id(9001)}')`); ok("Gửi lại cùng mã: báo đã ghi, không ghi đôi", r.every(x => x.err === "HH86_REQ_ID_DONE") && so() === "4075500", JSON.stringify(r) + so());
  ok("Tự kiểm sau đó: đạt", JSON.parse(q(d, "select public.hh86_tu_kiem()")).dieu.A1.ket_qua === "dat"); p1.dong(); p2.dong(); }
console.log("== B5. Hai người cùng trả lời Có, hàng về kho (Codex soát 14db74e lỗi 2, 27/12/2026)");
{ const d = tao("goc", "tra_loi_co"), O = i => "84000000-0000-0000-0000-00000000000" + i, L = i => "85000000-0000-0000-0000-00000000000" + i;
  q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('C-1', 'Giả', 'kg'); insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g_ck', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('81000000-0000-0000-0000-000000000001', 'C-1', 'Khách giả', 'g_ck', '${CHU}', '0900 000 009', 'active');`);
  const p1 = new Phien(d), p2 = new Phien(d); await p1.chay(dangNhap); await p2.chay(dangNhap);
  const cung = async (a, b) => { await p1.chay("begin;"); const x = await goi(p1, a), h = goi(p2, b); await new Promise(z => setTimeout(z, 150)); await p1.chay("commit;"); return [x, await h]; };
  const lo = () => q(d, "select string_agg(q::float8::text, ' ' order by r, s) from (select l.received_on r, l.seq s, sum(m.qty) q from public.stock_lots l join public.stock_moves m on m.lot_id = l.id group by l.id) x");
  await goi(p1, `public.hh86_kho_bat('${id(9101)}', 'C-1', '[{"qty":5,"cost":90000}]')`); await goi(p1, `public.hh86_kho_nhap_lo('${id(9102)}', 'C-1', 5, 190000)`);
  q(d, `select set_config('request.jwt.claim.sub', '${CHU}', false); insert into public.orders (id, customer_id, status, delivery_on) select x::uuid, '81000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today() from unnest(array['${O(1)}', '${O(2)}']) x;
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${L(1)}', '${O(1)}', 'C-1', 5, 500000, 'manual'), ('${L(2)}', '${O(2)}', 'C-1', 3, 500000, 'manual');
    update public.orders set status = 'delivered' where id = '${O(1)}'; update public.orders set status = 'delivered' where id = '${O(2)}';
    insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status) values ('${id(9103)}', '${L(1)}', 'return', -5, 'Giả', 'approved'); insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition) values ('${O(1)}', '${L(1)}', '${id(9103)}', 5, 'resell');`);
  await goi(p1, `public.hh86_kho_kiem_dem('${id(9104)}', '[{"sku":"C-1","counted":7,"seen":7}]')`); await goi(p1, `public.hh86_ghi_huy_giao('${id(9105)}', '${O(2)}', 'undo_delivery', 'Giả', null, null, 'approved', null)`);
  const truoc = lo(), [k, c] = q(d, "select key || ' ' || count_id from private.stock_review_list('" + O(2) + "')").split(" "), co = n => `public.hh86_kho_tra_loi('${id(n)}', '${O(2)}', '[{"key":"${k}","answer":"yes","seen":${c}}]')`;
  let r = await cung(co(9106), co(9107)); ok("Đưa về sau khi đếm: từng lô đứng yên; hai người cùng trả lời Có: chỉ một lần được, lô A 5, lô B 5", truoc === "5 2" && r[0].ok && !r[1].ok && lo() === "5 5", JSON.stringify(r) + truoc + " / " + lo());
  r = await cung(co(9106), co(9106)); ok("Gửi lại cùng mã: nhận lại kết quả, không cộng thêm", r.every(x => x.ok && x.v.repeat) && lo() === "5 5", JSON.stringify(r) + lo());
  ok("Tự kiểm sau đó: đạt", JSON.parse(q(d, "select public.hh86_tu_kiem()")).ket_qua === "dat"); p1.dong(); p2.dong(); }
console.log("== B6. Hai người cùng ghi nhiều dòng hàng về (Codex soát 14db74e lỗi 3, 27/12/2026)");
{ const d = tao("goc", "hang_ve_nhieu"), O = i => "84000000-0000-0000-0000-00000000000" + i, L = i => "85000000-0000-0000-0000-00000000000" + i, A = i => "86000000-0000-0000-0000-0000000000" + i;
  q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('C-1', 'Giả', 'kg'), ('C-2', 'Giả', 'kg'); insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g_ck', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status) select ('81000000-0000-0000-0000-00000000000' || i)::uuid, 'C-' || i, 'Khách giả ' || i, 'g_ck', '${CHU}', '0900 000 01' || i, 'active' from generate_series(1, 2) i;`);
  const p1 = new Phien(d), p2 = new Phien(d); await p1.chay(dangNhap); await p2.chay(dangNhap);
  for (const i of [1, 2]) await goi(p1, `public.hh86_kho_bat('${id(9200 + i)}', 'C-${i}', '[{"qty":50,"cost":90000}]')`);
  q(d, `select set_config('request.jwt.claim.sub', '${CHU}', false); insert into public.orders (id, customer_id, status, delivery_on) values ('${O(1)}', '81000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today()), ('${O(2)}', '81000000-0000-0000-0000-000000000002', 'confirmed', private.vn_today());
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${L(1)}', '${O(1)}', 'C-1', 20, 500000, 'manual'), ('${L(2)}', '${O(2)}', 'C-2', 20, 500000, 'manual');
    update public.orders set status = 'delivered' where id = '${O(1)}'; update public.orders set status = 'delivered' where id = '${O(2)}';
    insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status) values ('${A(11)}', '${L(1)}', 'return', -20, 'Giả', 'approved'); insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status) values ('${A(12)}', '${L(2)}', 'return', -20, 'Giả', 'approved');
    -- Một câu, hai đơn, hai sản phẩm; dao = 1 thì gửi ngược thứ tự.
    create function public.t_ve(g uuid, dao int, n numeric) returns json language plpgsql as $$ begin insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition)
      select case when i = 1 then g else gen_random_uuid() end, o, l, a, n, 'resell' from (values (1, '${O(1)}'::uuid, '${L(1)}'::uuid, '${A(11)}'::uuid), (2, '${O(2)}'::uuid, '${L(2)}'::uuid, '${A(12)}'::uuid)) x(i, o, l, a) order by case when dao = 1 then -i else i end; return json_build_object('n', 2); end $$;
    grant execute on function public.t_ve(uuid, int, numeric) to authenticated;`);
  const ton = () => q(d, "select string_agg(private.stock_balance(sku)::float8::text, ' ' order by sku) from public.stock_products"), hong = [];
  for (let v = 0; v < 15; v++) { const r = await Promise.all([goi(p1, `public.t_ve('${id(9300 + 2 * v)}', 0, 0.5)`), goi(p2, `public.t_ve('${id(9301 + 2 * v)}', 0, 0.5)`)]); if (!r.every(x => x.ok)) hong.push(r); }
  ok("Hai người cùng ghi hàng về cho hai đơn, 15 lượt: không khóa chéo, cộng đủ", !hong.length && ton() === "45 45", JSON.stringify(hong[0]) + ton());
  let r = await goi(p1, `public.t_ve('${id(9300)}', 0, 0.5)`); ok("Gửi lại cùng mã: cả câu bị từ chối, kho không đổi", !r.ok && ton() === "45 45", JSON.stringify(r) + ton());
  // Gửi ngược thứ tự đơn: chốt hàng về khóa từng đơn theo thứ tự gửi (có từ trước), nên có thể một câu bị từ chối trọn vẹn; không bao giờ ghi nửa câu.
  let duoc = 0; const la = []; for (let v = 0; v < 8; v++) { r = await Promise.all([goi(p1, `public.t_ve('${id(9400 + 2 * v)}', 0, 0.5)`), goi(p2, `public.t_ve('${id(9401 + 2 * v)}', 1, 0.5)`)]); duoc += r.filter(x => x.ok).length; la.push(...r.filter(x => !x.ok && !/deadlock/.test(x.err))); }
  ok("Hai người gửi ngược thứ tự đơn: câu nào được thì kho cộng đủ, câu nào không thì không cộng gì", !la.length && duoc >= 8 && ton() === `${45 + duoc / 2} ${45 + duoc / 2}`, JSON.stringify(la[0]) + duoc + " " + ton());
  ok("Tự kiểm sau đó: đạt", JSON.parse(q(d, "select public.hh86_tu_kiem()")).ket_qua === "dat"); p1.dong(); p2.dong(); }
console.log("== B7. Chuyển kg kèm giao thiếu, hai người ghi cùng lúc (Codex soát f7c470b, 27/12/2026)");
{ const d = tao("goc", "chuyen_kem"), O = i => "84000000-0000-0000-0000-00000000000" + i, L = (o, i) => `85000000-0000-0000-0000-0000000000${o}${i}`;
  q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('C-1', 'Giả', 'kg'); insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g_ck', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('81000000-0000-0000-0000-000000000001', 'C-1', 'Khách giả', 'g_ck', '${CHU}', '0900 000 011', 'active');
    select set_config('request.jwt.claim.sub', '${CHU}', false);`);
  for (let o = 1; o <= 9; o++) q(d, `select set_config('request.jwt.claim.sub', '${CHU}', false); insert into public.orders (id, customer_id, status, delivery_on, surcharge_bp) values ('${O(o)}', '81000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today(), 450);
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${L(o, 1)}', '${O(o)}', 'C-1', 4, 500000, 'manual'), ('${L(o, 2)}', '${O(o)}', 'C-1', 4, 500000, 'manual'); update public.orders set status = 'delivered' where id = '${O(o)}';
    insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('${L(o, 1)}', 'price_change', -100000, 'Giả', 'approved');`);
  q(d, `create function public.t_kem(r uuid, o int, thu int[]) returns json language plpgsql as $$ begin insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, reason, status, base_qty, base_goods)
      select r, ('85000000-0000-0000-0000-0000000000' || o || x.l)::uuid, x.k, 'C-1', 500000, x.q, 'Giả', 'approved', 4, case x.l when 1 then 1900000 else 2000000 end from (values (1, 1, 'entry_fix', 1), (2, 2, 'entry_fix', -1), (3, 1, 'short', -1)) x(i, l, k, q) order by array_position(thu, x.i); return json_build_object('ok', 1); end $$;
    grant execute on function public.t_kem(uuid, int, int[]) to authenticated;`);
  const p1 = new Phien(d), p2 = new Phien(d); await p1.chay(dangNhap); await p2.chay(dangNhap);
  const no = o => q(d, `select total_outstanding || ' ' || (select count(*) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = '${O(o)}') from public.receivable_balances where order_id = '${O(o)}'`), T = ["{1,2,3}", "{3,1,2}", "{2,3,1}", "{3,2,1}"], hong = [];
  for (let o = 1; o <= 4; o++) { const r = await Promise.all([goi(p1, `public.t_kem('${id(9500 + o)}', ${o}, '${T[o - 1]}')`), goi(p2, `public.t_kem('${id(9600 + o)}', ${o}, '${T[4 - o]}')`)]);
    if (r.filter(x => x.ok).length !== 1 || !/HH86_DU_LIEU_DA_DOI/.test(r.find(x => !x.ok)?.err) || no(o) !== "3573900 4") hong.push([o, r, no(o)]); }
  ok("Hai người cùng sửa một đơn: đúng một lần được ghi, lần kia báo số đã đổi, nợ 3.573.900", !hong.length, JSON.stringify(hong));
  const g = await Promise.all([goi(p1, `public.t_kem('${id(9700)}', 5, '{1,2,3}')`), goi(p2, `public.t_kem('${id(9700)}', 5, '{1,2,3}')`)]); ok("Gửi hai lần cùng mã cùng lúc: chỉ ghi một lần", g.filter(x => x.ok).length === 1 && /HH86_REQ_ID_DONE/.test(g.find(x => !x.ok).err) && no(5) === "3573900 4", JSON.stringify(g) + no(5));
  const h = await Promise.all([goi(p1, `public.t_kem('${id(9710)}', 6, '{3,1,2}')`), goi(p2, `public.t_kem('${id(9711)}', 7, '{2,3,1}')`)]); ok("Hai đơn của cùng khách, cùng lúc: cả hai được ghi, đúng số", h.every(x => x.ok) && no(6) === "3573900 4" && no(7) === "3573900 4", JSON.stringify(h) + no(6) + no(7));
  ok("Tự kiểm sau đó: đạt", JSON.parse(q(d, "select public.hh86_tu_kiem()")).ket_qua === "dat", q(d, "select public.hh86_tu_kiem()")); p1.dong(); p2.dong(); }
console.log("== C. Chuỗi ngẫu nhiên so với mô hình độc lập");
// Mô hình biết: tồn từng sản phẩm, tổng từng lần ghi, số còn nợ từng lần vay, và lần nào được phép. Việc chia lô kiểm bằng bất biến
// (lô không âm; còn nợ lô thì mọi lô đã hết; dòng gán lô tổng 0); thứ tự lô cụ thể kiểm ở kho_kiem_thu.sql.
const N = Number(process.env.HH86_KHO_N || 400), S0 = Number(process.env.HH86_KHO_SEED || 20261222), dem = {};
const chuoi = async hat => {
  let s = hat >>> 0; const R = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const I = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[I(0, a.length - 1)];
  const d = tao("goc", "nn_" + hat); q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('N-1', 'Giả', 'kg'), ('N-2', 'Giả', 'kg'), ('N-3', 'Giả', 'kg'), ('N-4', 'Giả', 'kg');`);
  const p = new Phien(d); await p.chay(dangNhap); const kn = new Phien(d);
  const sp = {}, op = new Map(); let n = hat * 1000, loi = null; const f = g => (g / 1000).toFixed(3);   // mô hình tính bằng gam, số nguyên
  // Số lấy lại được của một lô = mọi dòng của lô, trừ phần các lần xuất thường đang giữ (phần đó chuyển sang lô khác được). Tính theo từng lần ghi, đọc thẳng từ bảng.
  const CON = `(select coalesce(sum(y.q), 0) from (select sum(z.qty) q, coalesce(z.for_op, z.op_id) g from public.stock_moves z where z.lot_id = o.lot_id group by 2) y where y.q > 0 or exists (select 1 from public.stock_moves w where w.op_id = y.g and w.kind in ('supplier_return', 'transfer_out')))`;
  const loCua = vo => kn.chay(`select lot_id from public.stock_moves where op_id = '${vo}' and for_op is null;`);
  const gam = async vo => Number(await kn.chay(`select (${CON} * 1000)::bigint from public.stock_moves o where o.op_id = '${vo}' and o.for_op is null;`));
  const kt = async (viec) => { const t = JSON.parse(await kn.chay(`select json_build_object(
      'ton', (select coalesce(json_object_agg(sku, q), '{}') from (select s.sku, (coalesce(sum(m.qty), 0) * 1000)::bigint q from public.stock_products s left join public.stock_moves m using (sku) group by 1) x),
      'lo_am', (select count(*) from (select 1 from public.stock_moves where lot_id is not null group by lot_id having sum(qty) < 0) x),
      'no_duong', (select count(*) from (select 1 from public.stock_moves where lot_id is null group by sku having sum(qty) > 0) x),
      'no_ma_con_lo', (select count(*) from (select sku from public.stock_moves where lot_id is null group by sku having sum(qty) < 0) x join lateral private.stock_open_lots(x.sku) o on true),
      'chuyen_lech', (select count(*) from (select 1 from public.stock_moves where kind like 'transfer%' group by op_id having sum(qty) <> 0) x),
      'gan_lech', (select count(*) from (select 1 from public.stock_moves where kind = 'assign' group by op_id, for_op having sum(qty) <> 0) x),
      'lan', (select coalesce(json_object_agg(o, q), '{}') from (select coalesce(for_op, op_id) o, (sum(qty) * 1000)::bigint q from public.stock_moves group by 1) x));`));
    for (const k in sp) if (Number(t.ton[k]) !== sp[k].ton) return `${viec}: tồn ${k} máy chủ ${t.ton[k]}, mô hình ${sp[k].ton}`;
    for (const k of ["lo_am", "no_duong", "no_ma_con_lo", "chuyen_lech", "gan_lech"]) if (t[k] !== 0) return `${viec}: ${k} = ${t[k]}`;
    for (const [o, x] of op) if (Number(t.lan[o] || 0) !== (x.bo ? 0 : x.q)) return `${viec}: lần ${o} máy chủ ${t.lan[o]}, mô hình ${x.bo ? 0 : x.q}`;
    return null; };
  for (let i = 0; i < N && !loi; i++) {
    const o = id(++n), k = pick(["N-1", "N-2", "N-3", "N-4"]), m = sp[k], g = I(1, 30000); let sql, cho, lam = () => {}, viec = pick(["bat", "nhap", "nhap", "nhap", "xuat", "xuat", "xuat", "xuat", "vay", "tra", "tra", "dem", "trax", "trax", "chuyen", "chuyen", "bo", "bo", "bo", "bo"]);
    if (viec === "bat") { const l = Array.from({ length: I(0, 3) }, () => I(1, 9000)); sql = `public.hh86_kho_bat('${o}', '${k}', '${JSON.stringify(l.map(x => ({ qty: x / 1000, cost: I(1, 9) * 1000 })))}')`;
      cho = m ? "HH86_STOCK_ALREADY_ON" : null; lam = () => { const q = l.reduce((a, b) => a + b, 0); sp[k] = { ton: q, dem: 0 }; if (q) op.set(o, { k, q, i, loai: viec }); }; }
    else if (viec === "nhap") { sql = `public.hh86_kho_nhap_lo('${o}', '${k}', ${f(g)}, ${I(1, 9) * 1000})`; cho = m ? null : "HH86_STOCK_OFF"; lam = () => { m.ton += g; op.set(o, { k, q: g, i, loai: viec }); }; }
    else if (viec === "xuat") { sql = `public.hh86_kho_xuat_khac('${o}', '${pick(["spoiled", "gift", "sample"])}', '${k}', ${f(g)}, 'giả')`; cho = m ? null : "HH86_STOCK_OFF"; lam = () => { m.ton -= g; op.set(o, { k, q: -g, i, loai: viec }); }; }
    else if (viec === "vay") { sql = `public.hh86_kho_vay('${o}', '${k}', ${f(g)}, 'Người ${n}')`; cho = m ? null : "HH86_STOCK_OFF"; lam = () => { m.ton += g; op.set(o, { k, q: g, i, loai: viec, con: g, ten: "Người " + n }); }; }
    else if (viec === "tra") { const v = [...op.entries()].filter(([, x]) => x.loai === "vay"); if (!v.length) continue; const [vo, x] = pick(v), con = x.bo ? 0 : x.con, r = R() < 0.7 && con ? I(1, con) : g;
      const lo = await kn.chay(`select id from public.stock_lots where party = '${x.ten}';`); sql = `public.hh86_kho_tra_vay('${o}', '${lo}', ${f(r)})`; cho = r > con ? "HH86_STOCK_BORROW_OVER" : null;
      lam = () => { sp[x.k].ton -= r; x.con -= r; op.set(o, { k: x.k, q: -r, i, loai: viec, vo }); }; }
    else if (viec === "dem") { if (!m || R() < 0.5) continue; const that = R() < 0.3 ? Math.max(0, m.ton) : I(0, 40000), lech = R() < 0.15 ? 1 : 0; sql = `public.hh86_kho_kiem_dem('${o}', '[{"sku":"${k}","counted":${f(that)},"seen":${f(m.ton + lech)}}]')`;
      cho = lech ? "HH86_STOCK_CHANGED" : null; lam = () => { op.set(o, { k, q: that - m.ton, i, loai: viec }); m.ton = that; m.dem = i; }; }
    else if (viec === "trax") { const v = [...op.entries()].filter(([, x]) => x.loai === "nhap"); if (!v.length) continue; const [vo] = pick(v), con = await gam(vo), x = op.get(vo), duoc = (x.bo ? 0 : x.q) - [...op.values()].filter(y => y.loai === "trax" && y.vo2 === vo && !y.bo).reduce((a, y) => a - y.q, 0), r = R() < 0.7 && con ? I(1, con) : g;
      sql = `public.hh86_kho_tra_xuong('${o}', '${await loCua(vo)}', ${f(r)}, 'giả')`; cho = r > duoc ? "HH86_STOCK_LOT_RECEIVED" : r > con ? "HH86_STOCK_LOT_USED" : null; lam = () => { sp[x.k].ton -= r; op.set(o, { k: x.k, q: -r, i, loai: viec, vo2: vo }); }; }
    else if (viec === "chuyen") { const k2 = pick(["N-1", "N-2", "N-3", "N-4"]), c = R() < 0.7 && m && m.ton > 0 ? I(1, m.ton) : g; sql = `public.hh86_kho_chuyen_loai('${o}', '${k}', '${k2}', ${f(c)})`;
      cho = k === k2 ? "HH86_STOCK_SKU" : !m || !sp[k2] ? "HH86_STOCK_OFF" : c > m.ton ? "HH86_STOCK_NOT_ENOUGH" : null; lam = () => { m.ton -= c; sp[k2].ton += c; op.set(o, { k, k2, c, q: 0, i, loai: viec }); }; }
    else { const v = [...op.entries()]; if (!v.length) continue; const [t, x] = v[Math.max(0, v.length - 1 - I(0, 12))], dm = Math.max(sp[x.k].dem, x.k2 ? sp[x.k2].dem : 0), thieu = !x.bo && ["nhap", "vay", "chuyen"].includes(x.loai) && await kn.chay(`select coalesce(bool_or(o.qty > ${CON}), false) from public.stock_moves o where o.op_id = '${t}' and o.for_op is null and o.qty > 0;`) === "t"; sql = `public.hh86_kho_bo('${o}', '${t}', 'giả')`;
      cho = ["bat", "dem"].includes(x.loai) ? "HH86_STOCK_NO_VOID" : x.bo ? "HH86_STOCK_VOIDED" : dm > x.i ? "HH86_STOCK_COUNTED" : x.loai === "vay" && x.con !== x.q ? "HH86_STOCK_BORROW_RETURNED" : thieu || (x.loai === "nhap" && [...op.values()].some(y => y.vo2 === t && !y.bo)) ? "HH86_STOCK_LOT_USED" : null;
      lam = () => { x.bo = true; sp[x.k].ton -= x.q; if (x.k2) { sp[x.k].ton += x.c; sp[x.k2].ton -= x.c; } if (x.vo) op.get(x.vo).con -= x.q; }; }
    let r = await goi(p, sql); if (r.err === "HH86_NGHI_TRUNG") { dem["nghi trùng, vẫn ghi"] = (dem["nghi trùng, vẫn ghi"] || 0) + 1; r = await goi(p, sql.replace(/\)$/, ", p_dup_ok => true)")); }   // như app: hỏi, bấm Vẫn ghi, cùng mã
    dem[viec + (cho ? " bị chặn" : "")] = (dem[viec + (cho ? " bị chặn" : "")] || 0) + 1;
    if (r.ok !== !cho || (cho && r.err !== cho)) { loi = `${viec}: máy chủ ${JSON.stringify(r)}, mô hình ${cho} | ${sql}`; break; }
    if (!cho) lam();
    if (r.ok && R() < 0.2) { const l = await goi(p, sql); if (!l.ok || !l.v.repeat) { loi = `${viec}: gửi lại không nhận ra: ${JSON.stringify(l)}`; break; } }
    loi = await kt(viec);
  }
  p.dong(); kn.dong(); ok(`Hạt giống ${hat}: ${N} thao tác, tồn, từng lần ghi và bất biến lô đều khớp`, !loi, loi); return d;
};
const dbs = await Promise.all([0, 1, 2, 3].map(i => chuoi(S0 + i)));
console.log("   " + Object.entries(dem).sort().map(([k, v]) => k + " " + v).join(", "));
ok("Chuỗi có đủ mọi loại việc, cả được lẫn bị chặn", ["bat", "nhap", "xuat", "vay", "tra", "dem", "trax", "chuyen", "bo", "bo bị chặn", "tra bị chặn", "dem bị chặn", "trax bị chặn", "chuyen bị chặn"].every(k => dem[k] > 0), JSON.stringify(dem));

console.log("== C2. Bấm Đã giao chậm hơn bao nhiêu");
{ // Ba cơ sở dữ liệu: chưa có kho; có bảng kho nhưng sản phẩm chưa bật; bật cả 5 sản phẩm, mỗi sản phẩm 40 lô và 4.000 dòng cũ.
  const CHUAN = `insert into public.products (sku, name, base_unit) select 'D-' || i, 'Giả ' || i, 'kg' from generate_series(1, 5) i; insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g_do', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('84000000-0000-0000-0000-000000000001', 'DO-1', 'Khách giả', 'g_do', '${CHU}', '0900 000 009', 'active');
    insert into public.orders (id, customer_id, status, delivery_on) select ('85000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, '84000000-0000-0000-0000-000000000001', 'confirmed', private.vn_today() from generate_series(1, 120) i;
    insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) select ('85000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'D-' || j, 1.5, 100000, 'manual' from generate_series(1, 120) i, generate_series(1, 5) j;`;
  const LICHSU = `set request.jwt.claim.sub = '${CHU}'; select public.hh86_kho_bat(gen_random_uuid(), 'D-' || i, (select jsonb_agg(jsonb_build_object('qty', 110, 'cost', 1000 + k)) from generate_series(1, 40) k)) from generate_series(1, 5) i;
    insert into public.stock_moves (op_id, op_hash, kind, moved_on, sku, lot_id, qty, reason) select gen_random_uuid(), 'x', 'gift', private.vn_today(), l.sku, l.id, -1, 'giả' from public.stock_lots l, generate_series(1, 100); analyze;`;
  const DO = `create function public.t_do(a int, b int) returns numeric language plpgsql as $$ declare t timestamptz := clock_timestamp(); begin for i in a .. b loop update public.orders set status = 'delivered' where id = ('85000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid; end loop; return round(extract(epoch from clock_timestamp() - t) * 1000 / (b - a + 1), 2); end $$; grant execute on function public.t_do(int, int) to authenticated;`;
  // Cùng dữ liệu nền ở cả ba bên; chạy xen kẽ ba lượt, bỏ lượt đầu, lấy số giữa.
  const ds = [["truoc_kho", "do_0", ""], ["goc_trong", "do_1", ""], ["goc_trong", "do_2", LICHSU]]; tao("khoi_phuc", "goc_trong");
  const NEN = readFileSync(join(ROOT, "supabase/tests/dong_thoi/du_lieu_gia.sql"), "utf8"), ph = [];
  for (const [mau, dd, them] of ds) { tao(mau, dd); q(dd, NEN); q(dd, CHUAN + DO); if (them) q(dd, them); q(dd, "analyze"); const p = new Phien(dd); await p.chay(dangNhap); ph.push(p); }
  const kq = [[], [], []]; for (let v = 0; v < 6; v++) for (let i = 0; i < 3; i++) kq[i].push(Number((await ph[i].chay(`select public.t_do(${v * 20 + 1}, ${v * 20 + 20});`)).split("\n").pop()));
  ph.forEach(p => p.dong()); const giua = a => { const x = a.slice(1).sort((m, n) => m - n); return x[2]; }, [k0, k1, k2] = kq.map(giua);
  console.log(`   mỗi lần bấm Đã giao, đơn 5 sản phẩm, tính ở máy chủ: chưa có kho ${k0} ms; có kho, chưa bật ${k1} ms; bật cả 5 ${k2} ms`);
  ok("Đo được cả ba, và phần kho thêm dưới 100 ms mỗi lần giao", [k0, k1, k2].every(x => x > 0) && k2 - k0 < 100 && q("do_2", "select count(distinct op_id) from public.stock_moves where kind = 'sale'") === "600", JSON.stringify(kq)); }

console.log("== D. Sao lưu rồi khôi phục");
// Lượt 1: chuỗi ngẫu nhiên của kho. Lượt 2: có đơn, dòng kho gắn đơn, câu hỏi và câu trả lời.
tao("khoi_phuc", "khoi_phuc_2");
for (const [nguon, dich, soBang, sku] of [[dbs[0], "khoi_phuc", 4, "N-1"], ["giao_cung", "khoi_phuc_2", 5, "G-1"]]) { const T = mkdtempSync(join(tmpdir(), "hh86-kho-sl-")); try {
    const xuat = JSON.parse(q(nguon, "select public.hh86_sao_luu_xuat()"));
    // sao_luu.py đọc mỗi bảng dưới dạng chữ JSON, như bản xuất tự động đã ghi.
    writeFileSync(join(T, "a.json"), JSON.stringify(xuat));
    const r = spawnSync("python3", [join(ROOT, "supabase/sao-luu/sao_luu.py"), "khoi_phuc", join(T, "a.json"), join(T, "b.sql")], { encoding: "utf8" }); ok("Sinh được tệp khôi phục", r.status === 0, r.stderr);
    q(dich, readFileSync(join(T, "b.sql"), "utf8"));
    const van = d => q(d, `select string_agg((f ->> 'bang') || ' ' || (f ->> 'so_dong') || ' ' || (f ->> 'ma_bam'), E'\\n') from json_array_elements(public.hh86_sao_luu_xuat() -> 'fingerprint') f`), a = van(nguon), b = van(dich);
    ok("Khôi phục khớp dấu vân tay cả 43 bảng", a === b && a.split("\n").length === 43, a.split("\n").filter((x, i) => x !== b.split("\n")[i]).join("; "));
    ok(`… trong đó ${soBang} bảng kho đều có dòng`, a.split("\n").filter(x => /^stock_\w+ [1-9]/.test(x)).length === soBang, a);
    if (soBang === 5) ok("… và ba bảng NCC đều có dòng", a.split("\n").filter(x => /^supplier\w+ [1-9]/.test(x)).length === 3, a);
    q(dich, BOC); const p = new Phien(dich); await p.chay(dangNhap);
    const k = await goi(p, `public.hh86_kho_nhap_lo('${id(9001)}', '${sku}', 1, 1000, p_dup_ok => true)`); p.dong(); ok("Sau khôi phục nhập lô tiếp được, số tự tăng không trùng", k.ok, JSON.stringify(k));
  } finally { rmSync(T, { recursive: true, force: true }); } }

console.log("== E. sao_luu.py xuất trong lúc có người nhập kho (Codex soát a378963 mục 8)");
// Chạy đúng hàm export() của sao_luu.py; chỉ thay lệnh gọi Supabase bằng psql trên cơ sở dữ liệu tạm. Sau MỖI lệnh đọc, một người khác nhập một lô có NCC.
{ const d = tao("goc", "xuat_py"), T = mkdtempSync(join(tmpdir(), "hh86-kho-py-")), ncc = "a0000000-0000-0000-0000-0000000000e1"; try {
    q(d, BOC + ` insert into public.products (sku, name, base_unit) values ('E-1', 'Giả', 'kg');`); const p = new Phien(d); await p.chay(dangNhap);
    await goi(p, `public.hh86_ncc_them('${ncc}', 'Xưởng giả E', null, private.vn_today(), 0)`); await goi(p, `public.hh86_kho_bat('${id(9500)}', 'E-1', '[]')`); p.dong();
    const ma = q(d, "select id from public.suppliers where name = 'Xưởng giả E'"), ghi = `begin; select set_config('request.jwt.claim.sub', '${CHU}', true); set local role authenticated; select public.hh86_kho_nhap_lo(gen_random_uuid(), 'E-1', 1, 1000, null, null, null, '${ma}', true); commit;`;
    writeFileSync(join(T, "chay.py"), `import sys, json, subprocess
sys.path.insert(0, ${JSON.stringify(join(ROOT, "supabase/sao-luu"))}); sys.dont_write_bytecode = True
import sao_luu
def chay(s): return subprocess.run(["sudo"] + ${JSON.stringify(ARG(d))} + ["-v", "ON_ERROR_STOP=1"], input=s, text=True, capture_output=True, check=True).stdout
def goi(sql):
    dau, _, hoi = sql.rstrip().rstrip(";").rpartition(";")
    r = json.loads(chay(dau + ";select coalesce(json_agg(x), '[]') from (" + hoi + ") x;"))
    chay(${JSON.stringify(ghi)})
    return r
sao_luu.api_query = goi
sao_luu.export(sys.argv[1])
`);
    const r = spawnSync("python3", [join(T, "chay.py"), join(T, "x.json")], { encoding: "utf8", maxBuffer: 1 << 28 }); ok("sao_luu.py xuất được", r.status === 0, r.stderr.slice(-600));
    const x = JSON.parse(readFileSync(join(T, "x.json"), "utf8")), b = n => JSON.parse(x.tables[n] || "[]"), nhap = b("stock_lots").filter(l => l.supplier_id).length, no = b("supplier_moves").filter(m => m.lot_id).length;
    ok("Bản xuất cùng một thời điểm: số lô có NCC = số dòng nợ của lô", nhap === no, [nhap, no]);
    const lech = x.fingerprint.filter(f => b(f.bang).length !== Number(f.so_dong)).map(f => f.bang); ok("… và số dòng từng bảng đúng dấu vân tay, đủ 43 bảng", !lech.length && x.fingerprint.length === 43, lech.join());
    ok("… giữ nguyên chữ số của Postgres (1.000, không thành 1)", nhap === 0 || /"qty":\s*1\.000/.test(x.tables.stock_moves));
    writeFileSync(join(T, "b.sql"), ""); const k = spawnSync("python3", [join(ROOT, "supabase/sao-luu/sao_luu.py"), "khoi_phuc", join(T, "x.json"), join(T, "b.sql")], { encoding: "utf8" }); ok("Tệp đó sinh được lệnh khôi phục", k.status === 0, k.stderr);
  } finally { rmSync(T, { recursive: true, force: true }); } }

console.log("== Tự kiểm mỗi đêm sau khi nhiều người ghi cùng lúc (25/12/2026)");
for (const d of q("goc", "select datname from pg_database where datname in ('dong_thoi', 'giao_cung') or datname like 'nn\\_%' order by 1").split("\n")) {
  const k = JSON.parse(q(d, "select public.hh86_tu_kiem()")).dieu; ok(`${d}: tồn kho (B1) và nợ NCC (A13) đều đạt`, k.B1.ket_qua === "dat" && k.A13.ket_qua === "dat", JSON.stringify(k)); }

console.log(`Đạt ${dat}, không đạt ${hong}`); process.exit(hong ? 1 : 0);
