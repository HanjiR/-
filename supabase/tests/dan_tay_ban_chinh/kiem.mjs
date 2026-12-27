// Chỉ chạy qua chay.sh. Đuôi _kin: như bản chính (bảng mới không tự cấp quyền); _mo: đối chứng, tự cấp hết. mau_*: có dữ liệu giả. chuan_*: áp mọi migration theo đúng thứ tự số.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dungTep, TEP, TRUOC } from "./tao.mjs";
import { conThieu, THU, CHINH } from "../dan_tay_ban_thu/tao.mjs";
const { PGH, PGPT, GHI } = process.env, ROOT = new URL("../../../", import.meta.url), doc = f => readFileSync(new URL(f, ROOT), "utf8");
let dat = 0, truot = 0, so = 0;
const ok = (ten, d, them) => { d ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 1200))); };
const doi = (u, db) => ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-U", u, "-d", db];
const chay = (u, db, args, input) => { const r = spawnSync("sudo", [...doi(u, db), ...args], { encoding: "utf8", input, maxBuffer: 1e9 }); return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() }; };
const sql = (db, q, u = "supabase_admin") => { const r = chay(u, db, ["-c", q]); if (!r.ok) throw new Error(r.err.slice(0, 600)); return r.out; };
// Đọc tệp vào biến rồi gửi MỘT câu lệnh, như SQL Editor (tệp dài hơn giới hạn một tham số dòng lệnh).
const dan = (db, tep, u = "postgres") => { const f = `/tmp/hh86-chinh-${process.pid}-${++so}.sql`; writeFileSync(f, tep, { mode: 0o644 }); const r = chay(u, db, ["-f", "-"], `\\set t \`cat ${f}\`\n:t\n;\n`); spawnSync("rm", ["-f", f]); return r; };
const moi = (mau = "mau_kin", tt) => { const db = "ca_" + ++so; sql("postgres", `create database ${db} template ${mau} owner postgres`); if (tt) sql(db, tt); return db; };

const DUNG = dungTep(); if (GHI === "--ghi") { writeFileSync(new URL(TEP, ROOT), DUNG); console.log(`Đã dựng ${TEP}: ${Math.round(Buffer.byteLength(DUNG) / 1024)} KB`); }
const GOC = existsSync(new URL(TEP, ROOT)) ? doc(TEP) : "", MIG = conThieu(), N = MIG.length, HD = doc("supabase/dan-tay/len_ban_chinh.md");
ok("Tệp trong repo khớp len_ban_thu.sql hiện có (lệch thì chạy lại với --ghi)", GOC === DUNG);
ok("Đủ mọi migration sau 22/12, nguyên văn, không thừa", GOC.split("insert into pg_temp.hh86_len_mig").length === N + 1 && MIG.every(m => GOC.includes(`('${m.so}', '${m.ten}', $hh86_mig$${m.sql}$hh86_mig$);`)));
ok("Mã máy chủ cùng số với xoa_ban_thu.sql", [THU, CHINH].every(m => GOC.includes(`constant text := '${m}'`) && doc("supabase/nhap-so/xoa_ban_thu.sql").includes(m)));
const MA = sql("nen_kin", "select system_identifier::text from pg_control_system()"), T = GOC.replace(CHINH, MA);   // chỉ để thử: coi cụm tạm là bản chính
console.log(sql("nen_kin", "select version()").split(" on ")[0], "·", N, "migration trong tệp");

const cauTruc = db => sql(db, `select x from (
  select 'cột ' || table_name || '.' || column_name || udt_name || is_nullable || coalesce(column_default, '') || coalesce(generation_expression, '') || is_identity x from information_schema.columns where table_schema in ('public', 'private')
  union all select 'bảng ' || c.oid::regclass::text || c.relkind::text || c.relrowsecurity || c.relforcerowsecurity || coalesce(c.reloptions::text, '') || c.relowner::regrole || coalesce((select string_agg(a::text, ' ' order by a::text) from unnest(c.relacl) a), '') from pg_class c where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'quyền cột ' || a.attrelid::regclass || a.attname || a.attacl::text from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and a.attacl is not null
  union all select 'ràng buộc ' || conrelid::regclass || conname || pg_get_constraintdef(oid) from pg_constraint where connamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'chỉ mục ' || indexdef from pg_indexes where schemaname in ('public', 'private')
  union all select 'view ' || viewname || definition from pg_views where schemaname in ('public', 'private')
  union all select 'quyền dòng ' || tablename || policyname || permissive || roles::text || cmd || coalesce(qual, '') || coalesce(with_check, '') from pg_policies where schemaname in ('public', 'private')
  union all select 'trigger ' || pg_get_triggerdef(oid) || tgenabled::text from pg_trigger where not tgisinternal
  union all select 'hàm ' || p.oid::regprocedure || md5(regexp_replace(pg_get_functiondef(p.oid), '''[-0-9 :.+]+''::timestamptz', '(giờ áp)', 'g')) || p.proowner::regrole || coalesce((select string_agg(a::text, ' ' order by a::text) from unnest(p.proacl) a), '') from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
  union all select 'sổ ' || version || name from supabase_migrations.schema_migrations
  union all select 'ghi chú ' || objoid::regclass || (objsubid <> 0) || description from pg_description d where classoid = 'pg_class'::regclass and exists (select 1 from pg_class c where c.oid = d.objoid and c.relnamespace = 'public'::regnamespace)) t order by 1`);
const BANG = "select string_agg(format('select %L || count(*) || coalesce(md5(string_agg(t::text, ''|'' order by t::text)), '''') from public.%I t', relname, relname), ' union all ' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'";
const duLieu = db => sql(db, sql(db, BANG));
const chup = db => cauTruc(db) + "\n" + duLieu(db), khac = (a, b) => { const x = new Set(a.split("\n")), y = new Set(b.split("\n")); return [[...x].filter(l => !y.has(l)).slice(0, 4), [...y].filter(l => !x.has(l)).slice(0, 4)]; };
const bang = r => Object.fromEntries(r.out.split("\n").map(x => { const [a, ...c] = x.split("|"); return [a, c]; }));
const SAU = ["Tổng nợ khách (đồng)", "Số đơn", "Tổng tiền đơn (đồng)", "Số lần thu", "Tổng tiền thu (đồng)", "Số khách"];
const du = (r, cu) => { const b = bang(r); return r.ok && r.out.split("\n").length === 11 && b["KẾT QUẢ, BẢN CHÍNH"]?.[2] === "ĐÃ LÊN ĐỦ" && b["Migration vừa thêm / có sẵn"][2].startsWith(`Thêm ${N - cu}.`) && SAU.every(k => b[k][2] === "Bằng nhau")
  && b["Tự kiểm"][1] === "Đạt" && b["Tự kiểm"][2] === "Đạt" && b["Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)"].slice(1).join("|") === "Đạt / Đạt|Đạt"; };
const TONG = "select (select count(*) from public.orders), (select sum(grand_total) from public.orders), (select sum(total_outstanding) from public.receivable_balances), (select count(*) from public.payments), (select sum(amount) from public.payments), (select count(*) from public.customers)";

// 1. Lên đủ, trên từng tình trạng bản chính có thể đang có.
const a = moi(), tong0 = sql(a, TONG), t0 = Date.now(), r1 = dan(a, T), ms = Date.now() - t0;
console.log(r1.out || r1.err); console.log(`Chạy cả tệp: ${ms} ms`);
ok("Như bản chính (đã có tự kiểm và ô màu): lên đủ, sáu tổng bằng nhau, tự kiểm Đạt trước và sau", du(r1, 2) && bang(r1)["Tự kiểm"][0] === "Đạt", r1);
ok("Sáu tổng tự đo ngoài tệp cũng bằng nhau, và khác 0", sql(a, TONG) === tong0 && tong0.split("|").every(x => Number(x) > 0), [tong0, sql(a, TONG)]);
ok("Hướng dẫn ghi đúng số migration sẽ thêm", r1.out.includes(`|Thêm ${N - 2}. Có sẵn, bỏ qua: 20261223100000_tu_kiem, 20261224100000_mau_khach_tiem_nang`) && HD.includes(`"Thêm ${N - 2}"`) && HD.includes(`"Thêm ${N - 1}"`), r1.out);
ok("Cấu trúc, quyền, hàm, sổ giống hệt máy chủ dựng theo đúng thứ tự số", cauTruc(a) === cauTruc("chuan_kin"), khac(cauTruc(a), cauTruc("chuan_kin")));
for (const [ten, db, n, k] of [["chưa có tự kiểm", moi("thieu_tu_kiem"), 1, "kin"], ["đã nhập sổ giả bằng bộ nhập sổ", moi("so"), 2, "kin"], ["chưa có khách", moi("nen_kin"), 2, "kin"], ["bảng mới tự cấp quyền", moi("mau_mo"), 2, "mo"]]) {
  const x = sql(db, TONG), r = dan(db, T); ok(`${ten}: lên đủ`, du(r, n), r); ok(`${ten}: sáu tổng bằng nhau`, sql(db, TONG) === x); if (r.ok) ok(`${ten}: cấu trúc giống hệt`, cauTruc(db) === cauTruc("chuan_" + k), khac(cauTruc(db), cauTruc("chuan_" + k))); }
{ const db = moi(), r = dan(db, T.replace(/\n/g, "\r\n")); ok("Chép từ máy Windows: vẫn lên đủ, cấu trúc giống hệt", du(r, 2) && cauTruc(db) === cauTruc("chuan_kin"), r); }
{ const db = moi("mau_kin", "do $$ begin execute replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(10), chr(13) || chr(10)); execute replace(pg_get_functiondef('private.customers_guard()'::regprocedure), chr(10), chr(13) || chr(10)); end $$"), r = dan(db, T);
  ok("Tự kiểm và ô màu trước đây dán từ máy Windows: vẫn lên đủ", du(r, 2), r); }
const kin = r => { const tien = tong0.split("|").filter((_, i) => [1, 2, 4].includes(i)), chu = sql("mau_kin", "select name from public.customers union select phone from public.customers where phone is not null").split("\n"); return ![...tien, ...chu].some(x => x && r.out.includes(x)); };
ok("Bảng kết quả không có số tiền, tên khách, số điện thoại", kin(r1));
// Quyền: tắt "tự cấp quyền" thì app vẫn đủ quyền cần, và không ai được thêm quyền gì so với khi bật.
const QUYEN = v => `select x from (select c.relname || ' ' || p x from pg_class c, unnest(array['select', 'insert', 'update', 'delete']) p where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and has_table_privilege('${v}', c.oid, p)
  union all select a.attrelid::regclass || '.' || a.attname || ' ' || p from pg_attribute a join pg_class c on c.oid = a.attrelid, unnest(array['select', 'insert', 'update']) p where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped and has_column_privilege('${v}', c.oid, a.attnum, p)
  union all select p.oid::regprocedure::text from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege('${v}', p.oid, 'execute')) t order by 1`;
// Bảng mới và hàm. Cột mới trên bảng cũ theo quyền sẵn có của cả bảng đó, tệp này không quyết định.
const CU = new Set(sql("nen_kin", "select relname from pg_class where relnamespace = 'public'::regnamespace").split("\n"));
for (const v of ["anon", "authenticated"]) { const them = k => { const c = new Set(sql("nen_" + k, QUYEN(v)).split("\n")); return sql("chuan_" + k, QUYEN(v)).split("\n").filter(x => !c.has(x) && !CU.has(x.split(/[ .]/)[0])).join("\n"); }, x = them("kin"), y = them("mo");
  ok(`Quyền ở bảng mới, hàm mới của ${v} giống nhau dù Supabase tự cấp quyền hay không`, x === y && (v === "anon" || x.includes("supplier")), khac(x, y)); if (v === "anon") ok("Người chưa đăng nhập không có quyền nào ở bảng mới, hàm mới", x === "" && y === "", [x, y]); }
if (Number(sql("nen_kin", "show server_version_num")) >= 170000) { const m = sql(a, "select count(*) from pg_class c, lateral aclexplode(c.relacl) x where c.relnamespace = 'public'::regnamespace and x.privilege_type = 'MAINTAIN' and x.grantee::regrole::text in ('anon', 'authenticated')"); ok("Không bảng nào để lọt quyền MAINTAIN cho anon, authenticated", m === "0", m); }
{ const m = sql(a, "select coalesce(string_agg(c.relname, ', '), '') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity"); ok("Mọi bảng đều bật khóa theo dòng", m === "", m); }
{ const r = chay("supabase_admin", a, ["-c", "set role service_role; select public.hh86_sao_luu_xuat() is not null, public.hh86_tu_kiem() ->> 'ket_qua'"]); ok("Sau khi lên: khóa sao lưu gọi được hàm xuất và tự kiểm", r.ok && r.out === "t|dat", r); }
{ const db = moi(a), r = chay("supabase_admin", db, ["-f", "-"], doc("supabase/tests/tu_kiem/du_lieu_kho.sql")); ok("Sau khi lên: ghi được cả chuỗi kho, nhà cung cấp, giao thẳng; tự kiểm đạt", r.ok && sql(db, "set role service_role; select public.hh86_tu_kiem() ->> 'ket_qua'") === "dat", r.err.slice(0, 400)); }
{ const db = moi("nen_kin"); dan(db, T); for (const f of ["kho", "kho_don", "kho_xem", "ncc", "mau_khach_tiem_nang", "gia_thuc_sua_ghi_sai", "so_goc"]) { const r = chay("supabase_admin", db, ["-f", "-"], doc(`supabase/tests/${f}_kiem_thu.sql`)); ok(`Bộ SQL ${f} đạt hết sau khi dán`, r.ok && /^\d+\|0$/m.test(r.out), [r.err.slice(0, 300), r.out.slice(-300)]); } }

// 2. Phải tự dừng, không đổi gì.
const dungLai = (t, db, tep, dau, u) => { const x = chup(db), r = dan(db, tep, u); ok(`${t}: tự dừng, báo rõ`, !r.ok && dau.test(r.err) && !r.out, [r.err.slice(0, 500), r.out.slice(0, 200)]); const y = chup(db); ok(`${t}: không đổi gì`, x === y, khac(x, y)); };
const sauMig = (so, them) => { const m = MIG.find(x => x.so === so); return T.replace(m.sql, () => m.sql + "\n" + them); };
const cuoi = MIG[N - 1].so, giua = "20261227100000", thay = (tep, a, b) => { if (tep.split(a).length !== 2) throw new Error("không có đúng một chỗ: " + a); return tep.replace(a, () => b); };
dungLai("Dán lần hai", a, T, /HH86_LEN_DA_DU: BẢN CHÍNH ĐÃ CÓ ĐỦ/);
dungLai("Máy chủ khác", moi(), GOC, /HH86_LEN_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH\. Đã dừng/);
dungLai("Dán nhầm vào bản thử", moi(), GOC.replace(THU, MA), /không phải BẢN CHÍNH, ĐÂY LÀ BẢN THỬ/);
dungLai("Tệp bản thử dán nhầm vào bản chính", moi(), doc("supabase/dan-tay/len_ban_thu.sql").replace(CHINH, MA), /không phải bản thử, ĐÂY LÀ BẢN CHÍNH/);
dungLai("Chọn nhầm vai", moi(), T, /HH86_LEN_SAI_VAI/, "supabase_admin");
for (const v of ["20261221100000", TRUOC[0], TRUOC[71]]) dungLai(`Sổ thiếu ${v}`, moi("mau_kin", `delete from supabase_migrations.schema_migrations where version = '${v}'`), T, new RegExp(`HH86_LEN_THIEU_BAN_TRUOC.*${v}\\. Đã dừng`));
dungLai("Sổ có migration lạ", moi("mau_kin", "insert into supabase_migrations.schema_migrations (version, name) values ('20261299000000', 'la')"), T, /HH86_LEN_CO_BAN_LA.*20261299000000/);
dungLai("Hàm cũ trên máy chủ khác bản trong repo", moi("mau_kin", "do $$ begin execute replace(pg_get_functiondef('private.customers_guard()'::regprocedure), 'HH86_CODE_IMMUTABLE', 'HH86_KHAC'); end $$"), T, /HH86_LEN_KHAC_HAM.*private\.customers_guard\(\)/);
dungLai("Tự kiểm chưa đạt từ trước (nhật ký từng bị xóa)", moi("mau_kin", "set session_replication_role = replica; delete from public.audit_log"), T, /HH86_LEN_TU_KIEM_TRUOC.*LAI/);
dungLai("Lỗi ở migration giữa chừng", moi(), sauMig(giua, "select 1/0;"), new RegExp(`HH86_LEN_LOI: lỗi ở migration ${giua}_.*division by zero`));
dungLai("Lỗi ở migration cuối", moi(), sauMig(cuoi, "select khong_co();"), new RegExp(`HH86_LEN_LOI: lỗi ở migration ${cuoi}_`));
dungLai("Lỡ sửa một dòng đơn", moi(), sauMig(cuoi, "alter table public.orders disable trigger user; update public.orders set note = 'x' where id = (select min(id::text)::uuid from public.orders); alter table public.orders enable trigger user;"), /HH86_LEN_DU_LIEU_DOI: bảng orders có 1 dòng cũ/);
dungLai("Lỡ xóa một dòng nhật ký", moi(), sauMig(cuoi, "alter table public.audit_log disable trigger user; delete from public.audit_log where id = (select min(id) from public.audit_log); alter table public.audit_log enable trigger user;"), /HH86_LEN_DU_LIEU_DOI: bảng audit_log có 1 dòng cũ/);
dungLai("Lỡ đổi cách tính công nợ", moi(), sauMig(cuoi, "do $x$ declare d text := pg_get_viewdef('public.receivable_balances'::regclass); begin execute 'alter view public.receivable_balances rename to rb_cu'; execute 'create view public.receivable_balances as select ' || (select string_agg(case when attname = 'total_outstanding' then 'total_outstanding + 1 as total_outstanding' else quote_ident(attname) end, ', ' order by attnum) from pg_attribute where attrelid = 'public.rb_cu'::regclass and attnum > 0) || ' from public.rb_cu'; end $x$;"), /HH86_LEN_SO_LECH/);
dungLai("Chép sót chữ trong một hàm", moi(), thay(T, MIG[N - 1].sql, MIG[N - 1].sql.replace("'30 minutes'", "'3 minutes'")), /HH86_LEN_(HAM_MOI_SAI|LOI)/);
const KIEM1 = "kiem1 := public.hh86_tu_kiem();";
for (const [d, v] of [["B1", "khong_dat"], ["A13", "khong_kiem_duoc"]]) dungLai(`Tự kiểm ${d} không đạt sau khi áp`, moi(), thay(T, KIEM1, `kiem1 := jsonb_set(public.hh86_tu_kiem(), '{dieu,${d},ket_qua}', '"${v}"');`), new RegExp(`HH86_LEN_KHO_NCC_HONG.*${d} ${v}`));
dungLai("Tự kiểm đang đạt mà thành không đạt", moi(), thay(T, KIEM1, "kiem1 := jsonb_set(public.hh86_tu_kiem(), '{dieu,A1,ket_qua}', '\"khong_dat\"');"), /HH86_LEN_TU_KIEM_HONG.*A1/);
dungLai("Chưa có tự kiểm từ trước, sau khi áp không đạt", moi("thieu_tu_kiem"), thay(T, KIEM1, "kiem1 := jsonb_set(jsonb_set(public.hh86_tu_kiem(), '{dieu,A2,ket_qua}', '\"khong_dat\"'), '{ket_qua}', '\"khong_dat\"');"), /HH86_LEN_TU_KIEM_HONG: sau khi áp tự kiểm không đạt: A2 khong_dat/);
{ const db = moi(), x = chup(db), giu = spawn("sudo", [...doi("supabase_admin", db), "-c", "begin; update public.customers set note = note; select pg_sleep(6); rollback;"]);
  await new Promise(z => setTimeout(z, 1200)); const r = dan(db, thay(T, "lock_timeout = '10s'", "lock_timeout = '1500ms'")); ok("Đang có người dùng: tự dừng, báo rõ", !r.ok && /HH86_LEN_DANG_BAN/.test(r.err) && !r.out, r);
  await new Promise(z => giu.on("close", z)); ok("Đang có người dùng: không đổi gì", chup(db) === x); const r2 = dan(db, T); ok("Chạy lại lúc rảnh: lên đủ", du(r2, 2), r2); }
// Câu xem trước trong hướng dẫn: chỉ đọc, chạy đúng.
{ const q = /```sql\n([\s\S]*?)```/.exec(HD)?.[1] || "", x = chup("mau_kin"), y = chup("thieu_tu_kiem"), r = chay("postgres", "mau_kin", ["-c", q]), r2 = chay("postgres", "thieu_tu_kiem", ["-c", q]);
  ok("Câu xem trước: đúng với cả hai tình trạng", r.out === "72|72|Đã có|Đã có|0" && r2.out === "72|72|Chưa có|Đã có|0", [r, r2]); ok("Câu xem trước: không đổi gì", chup("mau_kin") === x && chup("thieu_tu_kiem") === y); }
console.log(`Bộ thử tệp dán cho bản chính: ${dat}/${dat + truot} đạt`); process.exit(truot ? 1 : 0);
