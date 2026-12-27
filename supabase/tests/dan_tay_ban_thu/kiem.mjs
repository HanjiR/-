// Chỉ chạy qua chay.sh. "trong": như bản thử, chưa có khách. "mau": thêm dữ liệu giả. "chuan": áp mọi migration theo đúng thứ tự số (trừ MAINTAIN).
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dung, TEP, THU, CHINH, MOC } from "./tao.mjs";
const { PGH, PGPT, GHI } = process.env, ROOT = new URL("../../../", import.meta.url), doc = f => readFileSync(new URL(f, ROOT), "utf8");
let dat = 0, truot = 0, so = 0;
const ok = (ten, d, them) => { d ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 1200))); };
const doi = (u, db) => ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-U", u, "-d", db];
const chay = (u, db, args, input) => { const r = spawnSync("sudo", [...doi(u, db), ...args], { encoding: "utf8", input, maxBuffer: 1e9 }); return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() }; };
const sql = (db, q, u = "supabase_admin") => { const r = chay(u, db, ["-c", q]); if (!r.ok) throw new Error(r.err.slice(0, 600)); return r.out; };
// Đọc tệp vào biến rồi gửi MỘT câu lệnh, như SQL Editor (tệp dài hơn giới hạn một tham số dòng lệnh).
const dan = (db, tep, u = "postgres") => { const f = `/tmp/hh86-len-${process.pid}-${++so}.sql`; writeFileSync(f, tep, { mode: 0o644 }); const r = chay(u, db, ["-f", "-"], `\\set t \`cat ${f}\`\n:t\n;\n`); spawnSync("rm", ["-f", f]); return r; };
const moi = (mau = "mau", tt) => { const db = "ca_" + ++so; sql("postgres", `create database ${db} template ${mau} owner postgres`); if (tt) sql(db, tt); return db; };

const apTep = (db, m) => { const r = chay("postgres", db, ["-f", "-"], m.sql); if (!r.ok) throw new Error(m.so + ": " + r.err.slice(0, 500)); };
const K = dung(sql, apTep, "nen_do"), cu = existsSync(new URL(TEP, ROOT)) ? doc(TEP) : "";
if (GHI === "--ghi") { writeFileSync(new URL(TEP, ROOT), K.tep); console.log(`Đã dựng ${TEP}: ${K.mig.length} migration, ${Math.round(Buffer.byteLength(K.tep) / 1024)} KB`); }
const GOC = GHI === "--ghi" ? K.tep : cu;
ok("Tệp trong repo khớp mọi migration hiện có (lệch thì chạy lại với --ghi)", GOC === K.tep);
ok("Tệp dưới 900 KB", Buffer.byteLength(GOC) < 900 * 1024);
console.log(sql("mau", "select version()").split(" on ")[0], "· thêm", K.mig.length, "migration · bảng được thêm dòng:", K.them.join(", ") || "không", "· hàm cũ bị thay:", Object.keys(K.cho).length, "· hàm mới hoặc đổi:", K.moi.length);
const MA = sql("trong", "select system_identifier::text from pg_control_system()"), T = GOC.replace(THU, MA);   // chỉ để thử: coi cụm tạm là bản thử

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
const N = K.mig.length, O_MAU = "20261224100000", du = (r, cu) => { const b = bang(r); return r.ok && r.out.split("\n").length === 11 && b["Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)"].slice(1).join("|") === "Đạt / Đạt|Đạt" && b["KẾT QUẢ, BẢN THỬ"][2] === "ĐÃ LÊN ĐỦ" && b["Migration vừa thêm / có sẵn"][2].startsWith(`Thêm ${N - cu}`) && !/KHÁC NHAU/.test(r.out) && (r.out.match(/Bằng nhau/g) || []).length === 6; };
const apOMau = db => { apTep(db, K.mig.find(m => m.so === O_MAU)); sql(db, `insert into supabase_migrations.schema_migrations (version, name) values ('${O_MAU}', 'mau_khach_tiem_nang')`); return db; };

// 1. Chạy đúng, trên từng tình trạng bản thử có thể đang có.
const chuan = cauTruc("chuan"), a = moi(), t0 = Date.now(), r1 = dan(a, T), ms = Date.now() - t0;
console.log(r1.out || r1.err); console.log(`Chạy cả tệp: ${ms} ms`);
ok("Có dữ liệu, đã dán tự kiểm: lên đủ, số trước và sau bằng nhau", du(r1, 1), r1);
ok("Có dữ liệu thật sự để so (đơn, nợ, thu khác 0)", ["Tổng nợ khách (đồng)", "Số đơn", "Số lần thu"].every(k => Number(bang(r1)[k]?.[0]) > 0));
ok("Tự kiểm đạt cả trước và sau", /^Tự kiểm\|Đạt\|Đạt/m.test(r1.out));
if (r1.ok) ok("Cấu trúc, ràng buộc, quyền, hàm, trigger, sổ giống hệt máy chủ dựng theo đúng thứ tự số", cauTruc(a) === chuan, khac(cauTruc(a), chuan));
for (const [ten, db, n] of [["đã dán cả tự kiểm và ô màu", apOMau(moi()), 2], ["chưa dán tự kiểm", moi("thieu_tu_kiem"), 0], ["chưa có khách", moi("trong"), 1]]) {
  const r = dan(db, T); ok(`${ten}: lên đủ`, du(r, n), r); if (n === 2) { console.log("Như bản thử hiện nay:", r.out.split("\n")[1]); ok(`${ten}: đúng câu ghi trong hướng dẫn`, r.out.includes(`|Thêm ${N - 2}. Có sẵn, bỏ qua: 20261223100000_tu_kiem, 20261224100000_mau_khach_tiem_nang`) && doc("supabase/dan-tay/len_ban_thu.md").includes(`"Thêm ${N - 2}"`), "hướng dẫn phải ghi Thêm " + (N - 2)); } if (r.ok) ok(`${ten}: cấu trúc giống hệt`, cauTruc(db) === chuan, khac(cauTruc(db), chuan)); }
{ const db = moi(), r = dan(db, T.replace(/\n/g, "\r\n")); ok("Chép từ máy Windows (xuống dòng kiểu khác): vẫn lên đủ, cấu trúc giống hệt", du(r, 1) && cauTruc(db) === chuan, r); }
{ const db = moi("mau", "do $$ begin execute replace(pg_get_functiondef('public.hh86_tu_kiem()'::regprocedure), chr(10), chr(13) || chr(10)); end $$"), r = dan(db, T); ok("Tự kiểm trước đây dán từ máy Windows: vẫn lên đủ, cấu trúc giống hệt", du(r, 1) && cauTruc(db) === chuan, r); }
{ const db = moi("mau", "set session_replication_role = replica; delete from public.audit_log"), r = dan(db, T); ok("Nhật ký từng bị xóa như bản thử (tự kiểm: không kiểm được): vẫn lên đủ", du(r, 1) && /^Tự kiểm\|Không kiểm được\|Không kiểm được/m.test(r.out), r); }
ok("Bảng kết quả không có tên khách, số điện thoại", !sql("mau", "select name from public.customers union select phone from public.customers where phone is not null").split("\n").some(x => x && r1.out.includes(x)));
if (Number(sql("mau", "show server_version_num")) >= 170000) { const m = sql(a, `select count(*) from pg_class c, lateral aclexplode(c.relacl) x where c.relnamespace = 'public'::regnamespace and x.privilege_type = 'MAINTAIN' and x.grantee::regrole::text in ('anon', 'authenticated') and c.oid not in (select ('public.' || quote_ident(b))::regclass from unnest('{${sql("mau", "select string_agg(relname, ',') from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')")}}'::text[]) b)`); ok("Bảng mới không để lọt quyền MAINTAIN cho anon, authenticated", m === "0", m); }
// Máy chủ vừa lên chạy được chuỗi việc có kho, nhà cung cấp, giao thẳng; các bộ thử SQL của phần mới đạt.
{ const db = moi(a), r = chay("supabase_admin", db, ["-f", "-"], doc("supabase/tests/tu_kiem/du_lieu_kho.sql")); ok("Sau khi lên: ghi được cả chuỗi kho, nhà cung cấp, giao thẳng, quên ghi lấy từ kho; tự kiểm đạt", r.ok && sql(db, "set role service_role; select public.hh86_tu_kiem() ->> 'ket_qua'") === "dat", r.err.slice(0, 400)); }
{ const db = moi("trong"); dan(db, T); for (const f of ["kho", "kho_don", "kho_xem", "ncc", "mau_khach_tiem_nang", "gia_thuc_sua_ghi_sai"]) { const r = chay("supabase_admin", db, ["-f", "-"], doc(`supabase/tests/${f}_kiem_thu.sql`)); ok(`Bộ SQL ${f} đạt hết sau khi dán`, r.ok && /^\d+\|0$/m.test(r.out), [r.err.slice(0, 300), r.out.slice(-300)]); } }

// 2. Phải tự dừng, không đổi gì.
const dungLai = (t, db, tep, dau, u) => { const x = chup(db), r = dan(db, tep, u); ok(`${t}: tự dừng, báo rõ`, !r.ok && dau.test(r.err) && !r.out, [r.err.slice(0, 500), r.out.slice(0, 200)]); const y = chup(db); ok(`${t}: không đổi gì`, x === y, khac(x, y)); };
const sauMig = (so, them) => { const m = K.mig.find(x => x.so === so); return T.replace(m.sql, () => m.sql + "\n" + them); };
const cuoi = K.mig[N - 1].so, giua = "20261224200000";
dungLai("Dán lần hai", a, T, /HH86_LEN_DA_DU/);
dungLai("Máy chủ khác", moi(), GOC, /HH86_LEN_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử\. Đã dừng/);
dungLai("Dán nhầm vào bản chính", moi(), GOC.replace(CHINH, MA), /không phải bản thử, ĐÂY LÀ BẢN CHÍNH/);
dungLai("Chọn nhầm vai", moi(), T, /HH86_LEN_SAI_VAI/, "supabase_admin");
{ const db = moi("mau", "alter schema supabase_migrations rename to khac"), r = dan(db, T); ok("Không có sổ migration: tự dừng, báo rõ", !r.ok && /HH86_LEN_KHONG_CO_SO/.test(r.err), r); sql(db, "alter schema khac rename to supabase_migrations"); ok("Không có sổ migration: không đổi gì", chup(db) === chup("mau")); }
dungLai("Thiếu migration 22/12", moi("mau", `delete from supabase_migrations.schema_migrations where version = '${MOC}'`), T, /HH86_LEN_THIEU_BAN_TRUOC/);
dungLai("Sổ có migration lạ", moi("mau", "insert into supabase_migrations.schema_migrations (version, name) values ('20261299000000', 'la')"), T, /HH86_LEN_CO_BAN_LA.*20261299000000/);
dungLai("Hàm cũ trên máy chủ khác bản trong repo", moi("mau", "do $$ begin execute replace(pg_get_functiondef('private.customers_guard()'::regprocedure), 'HH86_CODE_IMMUTABLE', 'HH86_KHAC'); end $$"), T, /HH86_LEN_KHAC_HAM.*private\.customers_guard\(\)/);
dungLai("Có ô màu mà sổ chưa ghi", moi("mau", "alter table public.customers add column lead_color text"), T, new RegExp(`HH86_LEN_LOI: lỗi ở migration ${O_MAU}`));
dungLai("Sổ ghi đã có ô màu mà thực ra chưa có", moi("mau", `insert into supabase_migrations.schema_migrations (version, name) values ('${O_MAU}', 'x')`), T, /HH86_LEN_LOI.*lead_color/);
dungLai("Lỗi ở migration giữa chừng", moi(), sauMig(giua, "select 1/0;"), new RegExp(`HH86_LEN_LOI: lỗi ở migration ${giua}_.*division by zero`));
dungLai("Lỗi ở migration cuối", moi(), sauMig(cuoi, "select khong_co();"), new RegExp(`HH86_LEN_LOI: lỗi ở migration ${cuoi}_`));
dungLai("Migration lỡ sửa một dòng đơn", moi(), sauMig(cuoi, "alter table public.orders disable trigger user; update public.orders set note = 'x' where id = (select min(id::text)::uuid from public.orders); alter table public.orders enable trigger user;"), /HH86_LEN_DU_LIEU_DOI: bảng orders có 1 dòng cũ/);
dungLai("Migration lỡ thêm khách", moi(), sauMig(cuoi, "insert into public.customers select (jsonb_populate_record(c, jsonb_build_object('id', gen_random_uuid(), 'code', 'KH-9999', 'phone', '0900999999'))).* from public.customers c limit 1;"), /HH86_LEN_DU_LIEU_DOI: bảng customers có 0 dòng cũ bị đổi, 1 dòng lạ/);
dungLai("Migration lỡ đổi cách tính công nợ", moi(), sauMig(cuoi, "do $x$ declare d text := pg_get_viewdef('public.receivable_balances'::regclass); begin execute 'alter view public.receivable_balances rename to rb_cu'; execute 'create view public.receivable_balances as select ' || (select string_agg(case when attname = 'total_outstanding' then 'total_outstanding + 1 as total_outstanding' else quote_ident(attname) end, ', ' order by attnum) from pg_attribute where attrelid = 'public.rb_cu'::regclass and attnum > 0) || ' from public.rb_cu'; end $x$;"), /HH86_LEN_SO_LECH/);
dungLai("Chép sót chữ trong một hàm", moi(), T.replace("'note', 'lead_color']", "'note']"), /HH86_LEN_HAM_MOI_SAI.*customers_guard/);
for (const [d, v] of [["B1", "khong_dat"], ["A13", "khong_kiem_duoc"]]) dungLai(`Tự kiểm ${d} không đạt sau khi áp`, moi(), sauMig(cuoi, "").replace("kiem1 := public.hh86_tu_kiem();", `kiem1 := jsonb_set(public.hh86_tu_kiem(), '{dieu,${d},ket_qua}', '"${v}"');`), new RegExp(`HH86_LEN_KHO_NCC_HONG.*${d} ${v}`));
dungLai("Tự kiểm đang đạt mà thành không đạt", moi(), sauMig(cuoi, "").replace("kiem1 := public.hh86_tu_kiem();", "kiem1 := jsonb_set(public.hh86_tu_kiem(), '{dieu,A1,ket_qua}', '\"khong_dat\"');"), /HH86_LEN_TU_KIEM_HONG.*A1/);
{ const db = moi(), x = chup(db), giu = spawn("sudo", [...doi("supabase_admin", db), "-c", "begin; update public.customers set note = note; select pg_sleep(6); rollback;"]);
  await new Promise(z => setTimeout(z, 1200)); const r = dan(db, T.replace("lock_timeout = '10s'", "lock_timeout = '1500ms'")); ok("Đang có người dùng: tự dừng, báo rõ", !r.ok && /HH86_LEN_DANG_BAN/.test(r.err) && !r.out, r);
  await new Promise(z => giu.on("close", z)); ok("Đang có người dùng: không đổi gì", chup(db) === x); const r2 = dan(db, T); ok("Chạy lại lúc rảnh: lên đủ", du(r2, 1), r2); }
console.log(`Bộ thử tệp dán cho bản thử: ${dat}/${dat + truot} đạt`); process.exit(truot ? 1 : 0);
