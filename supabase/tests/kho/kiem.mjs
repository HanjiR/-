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
    where n.nspname in ('public', 'private') and p.prokind = 'f' and p.proname not like 'stock\\_%' and p.proname not like 'hh86\\_kho\\_%' and p.proname <> 'hh86_sao_luu_xuat' and p.proname not like 't\\_%'`;   // t_… là hàm của dữ liệu giả
  const COT = `select md5(string_agg(c.relname || a.attname || format_type(a.atttypid, a.atttypmod) || a.attnotnull || coalesce(pg_get_expr(d.adbin, d.adrelid), ''), '|' order by c.relname, a.attnum)) || ' ' || count(*)
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and c.relname not like 'stock\\_%'`;
  const CHOT = `select string_agg(c.relname || '.' || t.tgname || ' ' || md5(pg_get_triggerdef(t.oid)), E'\\n' order by c.relname, t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal and c.relname not like 'stock\\_%'`;
  const LUAT = `select md5(string_agg(p::text, '|' order by tablename, policyname)) || ' ' || count(*) from pg_policies p where tablename not like 'stock\\_%'`;
  const RB = `select md5(string_agg(conrelid::regclass || conname || pg_get_constraintdef(oid), '|' order by conrelid::regclass::text, conname)) || ' ' || count(*) from pg_constraint where conrelid <> 0 and conrelid::regclass::text not like 'stock\\_%' and conrelid::regclass::text not like 'public.stock\\_%'`;
  for (const [ten, s] of [["Mọi hàm (trừ hàm sao lưu) giống từng chữ, quyền gọi như cũ, gồm orders_after", HAM], ["Cột của mọi bảng cũ", COT], ["Quyền xem, ghi từng dòng của mọi bảng cũ", LUAT], ["Ràng buộc của mọi bảng cũ", RB]]) { const a = q("truoc_kho", s), b = q("goc", s); ok(ten, a === b && !a.endsWith(" 0"), a + " / " + b); }
  const a = new Set(q("truoc_kho", CHOT).split("\n")), b = q("goc", CHOT).split("\n"), them = b.filter(x => !a.has(x));
  ok("Chốt của bảng cũ: chỉ thêm đúng một chốt khóa đơn vị ở bảng sản phẩm", them.length === 1 && them[0].startsWith("products.c_stock_unit ") && b.length === a.size + 1, them.join(";")); }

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
  const cl = (n, x, y) => `public.hh86_kho_chuyen_loai('${id(n)}', '${x}', '${y}', 1)`;
  const hong = [];
  for (let v = 0; v < 60; v++) { const r = await Promise.all([goi(p1, cl(1000 + 2 * v, "K-2", "K-3")), goi(p2, cl(1001 + 2 * v, "K-3", "K-2"))]); if (!r[0].ok || !r[1].ok) hong.push(r); }
  ok("Hai người chuyển loại ngược chiều cùng lúc, 60 lượt: không khóa chéo, tổng giữ nguyên", !hong.length && ton("K-2") === "4" && ton("K-3") === "4", JSON.stringify(hong[0]));
  p1.dong(); p2.dong(); }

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
    else if (viec === "trax") { const v = [...op.entries()].filter(([, x]) => x.loai === "nhap"); if (!v.length) continue; const [vo] = pick(v), con = await gam(vo), r = R() < 0.7 && con ? I(1, con) : g, x = op.get(vo);
      sql = `public.hh86_kho_tra_xuong('${o}', '${await loCua(vo)}', ${f(r)}, 'giả')`; cho = r > con ? "HH86_STOCK_LOT_USED" : null; lam = () => { sp[x.k].ton -= r; op.set(o, { k: x.k, q: -r, i, loai: viec }); }; }
    else if (viec === "chuyen") { const k2 = pick(["N-1", "N-2", "N-3", "N-4"]), c = R() < 0.7 && m && m.ton > 0 ? I(1, m.ton) : g; sql = `public.hh86_kho_chuyen_loai('${o}', '${k}', '${k2}', ${f(c)})`;
      cho = k === k2 ? "HH86_STOCK_SKU" : !m || !sp[k2] ? "HH86_STOCK_OFF" : c > m.ton ? "HH86_STOCK_NOT_ENOUGH" : null; lam = () => { m.ton -= c; sp[k2].ton += c; op.set(o, { k, k2, c, q: 0, i, loai: viec }); }; }
    else { const v = [...op.entries()]; if (!v.length) continue; const [t, x] = v[Math.max(0, v.length - 1 - I(0, 12))], dm = Math.max(sp[x.k].dem, x.k2 ? sp[x.k2].dem : 0), thieu = !x.bo && ["nhap", "vay", "chuyen"].includes(x.loai) && await kn.chay(`select coalesce(bool_or(o.qty > ${CON}), false) from public.stock_moves o where o.op_id = '${t}' and o.for_op is null and o.qty > 0;`) === "t"; sql = `public.hh86_kho_bo('${o}', '${t}', 'giả')`;
      cho = ["bat", "dem"].includes(x.loai) ? "HH86_STOCK_NO_VOID" : x.bo ? "HH86_STOCK_VOIDED" : dm > x.i ? "HH86_STOCK_COUNTED" : x.loai === "vay" && x.con !== x.q ? "HH86_STOCK_BORROW_RETURNED" : thieu ? "HH86_STOCK_LOT_USED" : null;
      lam = () => { x.bo = true; sp[x.k].ton -= x.q; if (x.k2) { sp[x.k].ton += x.c; sp[x.k2].ton -= x.c; } if (x.vo) op.get(x.vo).con -= x.q; }; }
    const r = await goi(p, sql); dem[viec + (cho ? " bị chặn" : "")] = (dem[viec + (cho ? " bị chặn" : "")] || 0) + 1;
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

console.log("== D. Sao lưu rồi khôi phục");
{ const T = mkdtempSync(join(tmpdir(), "hh86-kho-sl-")); try {
    const xuat = JSON.parse(q(dbs[0], "select public.hh86_sao_luu_xuat()"));
    // sao_luu.py đọc mỗi bảng dưới dạng chữ JSON, như bản xuất tự động đã ghi.
    writeFileSync(join(T, "a.json"), JSON.stringify(xuat));
    const r = spawnSync("python3", [join(ROOT, "supabase/sao-luu/sao_luu.py"), "khoi_phuc", join(T, "a.json"), join(T, "b.sql")], { encoding: "utf8" }); ok("Sinh được tệp khôi phục", r.status === 0, r.stderr);
    q("khoi_phuc", readFileSync(join(T, "b.sql"), "utf8"));
    const van = d => q(d, `select string_agg((f ->> 'bang') || ' ' || (f ->> 'so_dong') || ' ' || (f ->> 'ma_bam'), E'\\n') from json_array_elements(public.hh86_sao_luu_xuat() -> 'fingerprint') f`), a = van(dbs[0]), b = van("khoi_phuc");
    ok("Khôi phục khớp dấu vân tay cả 35 bảng", a === b && a.split("\n").length === 35, a.split("\n").filter((x, i) => x !== b.split("\n")[i]).join("; "));
    ok("… trong đó bốn bảng kho đều có dòng", a.split("\n").filter(x => /^stock_\w+ [1-9]/.test(x)).length === 4, a);
    q("khoi_phuc", BOC); const p = new Phien("khoi_phuc"); await p.chay(dangNhap);
    const k = await goi(p, `public.hh86_kho_nhap_lo('${id(1)}', 'N-1', 1, 1000)`); p.dong(); ok("Sau khôi phục nhập lô tiếp được, số tự tăng không trùng", k.ok, JSON.stringify(k));
  } finally { rmSync(T, { recursive: true, force: true }); } }

console.log(`Đạt ${dat}, không đạt ${hong}`); process.exit(hong ? 1 : 0);
