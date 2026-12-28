// Chỉ chạy qua chay.sh. nen_thu, nen_chinh: hai máy chủ sau lần lên 27/12/2026, chưa có khách. Mỗi phần cửa (GOI) thử trên cả hai, phần sau dán tiếp lên phần trước.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { GOI, GOP, dungCap, migCua, tepCua, TRUOC } from "./tao.mjs";
import { THU, CHINH, DEN } from "../dan_tay_ban_thu/tao.mjs";
const { PGH, PGPT, GHI } = process.env, ROOT = new URL("../../../", import.meta.url), doc = f => readFileSync(new URL(f, ROOT), "utf8");
let dat = 0, truot = 0, so = 0;
const ok = (ten, d, them) => { d ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 1200))); };
const doi = (u, db) => ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-U", u, "-d", db];
const chay = (u, db, args, input) => { const r = spawnSync("sudo", [...doi(u, db), ...args], { encoding: "utf8", input, maxBuffer: 1e9 }); return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() }; };
const sql = (db, q, u = "supabase_admin") => { const r = chay(u, db, ["-c", q]); if (!r.ok) throw new Error(r.err.slice(0, 600)); return r.out; };
// Đọc tệp vào biến rồi gửi MỘT câu lệnh, như SQL Editor.
const dan = (db, tep, u = "postgres") => { const f = `/tmp/hh86-dancua-${process.pid}-${++so}.sql`; writeFileSync(f, tep, { mode: 0o644 }); const r = chay(u, db, ["-f", "-"], `\\set t \`cat ${f}\`\n:t\n;\n`); spawnSync("rm", ["-f", f]); return r; };
const nhan = (mau, db) => sql("postgres", `create database ${db} template ${mau} owner postgres`), moi = (mau, tt) => { const db = "ca_" + ++so; nhan(mau, db); if (tt) sql(db, tt); return db; };
const ap = (db, m) => { const r = chay("postgres", db, ["-f", "-"], m.sql); if (!r.ok) throw new Error(m.so + ": " + r.err.slice(0, 500)); sql(db, `insert into supabase_migrations.schema_migrations (version, name) values ('${m.so}', '${m.ten}')`); };
const apTep = (db, m) => { const r = chay("postgres", db, ["-f", "-"], m.sql); if (!r.ok) throw new Error(m.so + ": " + r.err.slice(0, 500)); };
const nap = (db, ...f) => { for (const x of f) { const r = chay("supabase_admin", db, ["-f", "-"], doc(x)); if (!r.ok) throw new Error(x + ": " + r.err.slice(0, 500)); } };
const cauTruc = db => sql(db, `select x from (
  select 'cột ' || table_name || '.' || column_name || udt_name || is_nullable || coalesce(column_default, '') || coalesce(generation_expression, '') || is_identity x from information_schema.columns where table_schema in ('public', 'private')
  union all select 'bảng ' || c.oid::regclass::text || c.relkind::text || c.relrowsecurity || c.relforcerowsecurity || coalesce(c.reloptions::text, '') || c.relowner::regrole || coalesce((select string_agg(a::text, ' ' order by a::text) from unnest(c.relacl) a), '') from pg_class c where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'ràng buộc ' || conrelid::regclass || conname || pg_get_constraintdef(oid) from pg_constraint where connamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'chỉ mục ' || indexdef from pg_indexes where schemaname in ('public', 'private')
  union all select 'view ' || viewname || definition from pg_views where schemaname in ('public', 'private')
  union all select 'quyền dòng ' || tablename || policyname || permissive || roles::text || cmd || coalesce(qual, '') || coalesce(with_check, '') from pg_policies where schemaname in ('public', 'private')
  union all select 'trigger ' || pg_get_triggerdef(oid) || tgenabled::text from pg_trigger where not tgisinternal
  union all select 'hàm ' || p.oid::regprocedure || md5(regexp_replace(pg_get_functiondef(p.oid), '''[-0-9 :.+]+''::timestamptz', '(giờ áp)', 'g')) || p.proowner::regrole || coalesce((select string_agg(a::text, ' ' order by a::text) from unnest(p.proacl) a), '') from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
  union all select 'sổ ' || version || name from supabase_migrations.schema_migrations) t order by 1`);
const BANG = "select string_agg(format('select %L || count(*) || coalesce(md5(string_agg(t::text, ''|'' order by t::text)), '''') from public.%I t', relname, relname), ' union all ' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'";
const chup = db => cauTruc(db) + "\n" + sql(db, sql(db, BANG)), khac = (a, b) => { const x = new Set(a.split("\n")), y = new Set(b.split("\n")); return [[...x].filter(l => !y.has(l)).slice(0, 4), [...y].filter(l => !x.has(l)).slice(0, 4)]; };
const bang = r => Object.fromEntries(r.out.split("\n").map(x => { const [a, ...c] = x.split("|"); return [a, c]; }));
const TONG = "select (select count(*) from public.orders), (select sum(grand_total) from public.orders), (select sum(total_outstanding) from public.receivable_balances), (select count(*) from public.payments), (select sum(amount) from public.payments), (select count(*) from public.customers)";
const motCho = (t, a, b) => { if (t.split(a).length !== 2) throw new Error("không có đúng một chỗ: " + a.slice(0, 120)); return t.replace(a, () => b); };

const MA = sql("nen_thu", "select system_identifier::text from pg_control_system()");
console.log(sql("nen_thu", "select version()").split(" on ")[0]);
nhan("nen_thu", "do_0"); nap("do_0", "supabase/tests/tu_kiem/du_lieu.sql", "supabase/tests/tu_kiem/du_lieu_kho.sql");
for (const k of ["thu", "chinh"]) { nhan("nen_" + k, "mau_" + k); nap("mau_" + k, "supabase/tests/tu_kiem/du_lieu.sql", "supabase/tests/tu_kiem/du_lieu_kho.sql"); }

for (const [gi, g] of [...GOI, GOP].entries()) {
  const tiep = g.tu !== DEN;   // dán tiếp lên phần trước; tệp gộp thì dán thẳng lên máy chủ chưa có cửa nào
  const mig = migCua(g), N = mig.length, HD = existsSync(new URL(`supabase/dan-tay/${g.ma}.md`, ROOT)) ? doc(`supabase/dan-tay/${g.ma}.md`) : "";
  const doDb = "do_" + (gi + 1); nhan("do_0", doDb); if (tiep) for (const x of GOI.slice(0, gi)) for (const m of migCua(x)) ap(doDb, m);
  const K = dungCap(sql, apTep, doDb, g);
  console.log(`== ${g.ma}: ${N} migration · bảng cũ được thêm dòng: ${K.them.join(", ") || "không"} · hàm cũ bị thay: ${Object.keys(K.cho).join(", ")} · hàm mới hoặc đổi: ${K.moi.length}`);
  ok(`${g.ma}: có migration, đúng khoảng`, N > 0 && mig[N - 1].so === g.den);
  for (const k of g.chi || ["thu", "chinh"]) {
    const T0 = tepCua(g, k), t = `${g.ma}, bản ${k}`, CHO = k === "thu" ? THU : CHINH, KIA = k === "thu" ? CHINH : THU;
    if (GHI === "--ghi") { writeFileSync(new URL(T0, ROOT), K[k]); console.log(`Đã dựng ${T0}: ${Math.round(Buffer.byteLength(K[k]) / 1024)} KB`); }
    const GOC = existsSync(new URL(T0, ROOT)) ? doc(T0) : ""; ok(`${t}: tệp trong repo khớp migration (lệch thì chạy lại với --ghi)`, GOC === K[k]); if (!GOC) continue;
    ok(`${t}: chứa nguyên văn migration, không thừa; mã máy chủ như xoa_ban_thu.sql`, GOC.split("insert into pg_temp.hh86_len_mig").length === N + 1 && mig.every(m => GOC.includes(`('${m.so}', '${m.ten}', $hh86_mig$${m.sql}$hh86_mig$);`)) && [THU, CHINH].every(m => GOC.includes(`constant text := '${m}'`) && doc("supabase/nhap-so/xoa_ban_thu.sql").includes(m)));
    const T = GOC.replace(CHO, MA), mau = tiep ? `sau_${gi - 1}_${k}` : "mau_" + k, nen = tiep ? `trong_${gi - 1}_${k}` : "nen_" + k;   // chỉ để thử: coi cụm tạm là đúng máy chủ
    const du = r => { const b = bang(r); return r.ok && r.out.split("\n").length === 11 && b[k === "thu" ? "KẾT QUẢ, BẢN THỬ" : "KẾT QUẢ, BẢN CHÍNH"]?.[2] === "ĐÃ LÊN ĐỦ" && b["Migration vừa thêm / có sẵn"][2] === `Thêm ${N}` && (r.out.match(/Bằng nhau/g) || []).length === 6 && !/KHÁC NHAU/.test(r.out) && b["Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)"].slice(1).join("|") === "Đạt / Đạt|Đạt"; };
    // 1. Lên đủ
    const chuan = moi(mau); for (const m of mig) ap(chuan, m);
    const a = `sau_${gi}_${k}`; nhan(mau, a); const x0 = sql(a, TONG), r1 = dan(a, T); console.log(r1.out || r1.err);
    ok(`${t}: lên đủ, tự kiểm Đạt trước và sau`, du(r1) && /^Tự kiểm\|Đạt\|Đạt/m.test(r1.out), r1);
    ok(`${t}: sáu tổng tự đo ngoài tệp bằng nhau, khác 0`, sql(a, TONG) === x0 && x0.split("|").every(v => Number(v) > 0), x0);
    ok(`${t}: cấu trúc, quyền, hàm, sổ giống hệt dựng theo đúng thứ tự số`, cauTruc(a) === cauTruc(chuan), khac(cauTruc(a), cauTruc(chuan)));
    ok(`${t}: hướng dẫn ghi đúng số migration`, HD.includes(`"Thêm ${N}"`));
    ok(`${t}: bảng kết quả không có tên khách, số điện thoại${k === "chinh" ? ", số tiền" : ""}`, ![...sql(a, "select name from public.customers union select phone from public.customers where phone is not null").split("\n"), ...(k === "chinh" ? x0.split("|").filter((_, i) => [1, 2, 4].includes(i)) : [])].some(v => v && r1.out.includes(v)));
    { const b = `trong_${gi}_${k}`; nhan(nen, b); const r = dan(b, T); ok(`${t}: chưa có khách vẫn lên đủ`, du(r), r); }
    { const db = moi(mau), r = dan(db, T.replace(/\n/g, "\r\n")); ok(`${t}: chép từ máy Windows vẫn lên đủ, cấu trúc giống hệt`, du(r) && cauTruc(db) === cauTruc(chuan), r); }
    { const db = moi(mau, "set session_replication_role = replica; delete from public.audit_log where table_name not like 'stock%' and table_name not like 'supplier%'"); if (k === "thu") { const r = dan(db, T); ok(`${t}: nhật ký từng bị xóa trước khi có kho (như bản thử) vẫn lên đủ`, du(r) && /^Tự kiểm\|Không kiểm được\|Không kiểm được/m.test(r.out), r); } }
    ok(`${t}: mọi công tắc cửa đang tắt`, sql(a, "select plan_share_on or care_share_on or coalesce((to_jsonb(s) ->> 'plan_draft_on')::boolean, false) from public.settings s") === "f");
    if (tiep) { const db = moi(mau, "set session_replication_role = replica; update public.settings set plan_share_on = true"), r = dan(db, T); ok(`${t}: cửa đọc số đang bật thì vẫn bật, đơn nháp vẫn tắt`, du(r) && sql(db, "select plan_share_on, plan_draft_on from public.settings") === "t|f", r); }
    ok(`${t}: người chưa đăng nhập không có quyền gì mới; mọi bảng bật khóa theo dòng`, sql(a, "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and (not relrowsecurity or ((relname like 'plan\\_%' or relname = 'order_drafts') and (has_table_privilege('anon', oid, 'select, insert, update, delete') or has_table_privilege('authenticated', oid, 'select, insert, update, delete'))))") === "0" && sql(a, "select count(*) from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'hh86\\_ke\\_hoach%' or proname like 'hh86\\_don\\_nhap%') and has_function_privilege('anon', oid, 'execute')") === "0");
    ok(`${t}: sao lưu, tự kiểm chạy được bằng khóa sao lưu`, sql(a, "set role service_role; select public.hh86_sao_luu_xuat() is not null, public.hh86_tu_kiem() ->> 'ket_qua'") === "t|dat");

    // 2. Phải tự dừng, không đổi gì
    const dungLai = (ten, db, tep, dau, u) => { const x = chup(db), r = dan(db, tep, u); ok(`${t}, ${ten}: tự dừng, báo rõ`, !r.ok && dau.test(r.err) && !r.out, [r.err.slice(0, 500), r.out.slice(0, 200)]); const y = chup(db); ok(`${t}, ${ten}: không đổi gì`, x === y, khac(x, y)); };
    const them = s => { const m = mig[N - 1]; return motCho(T, m.sql, m.sql + "\n" + s); }, cuoi = mig[N - 1].so, ds = TRUOC(g, k);
    dungLai("dán lần hai", a, T, /HH86_LEN_DA_DU/);
    dungLai("máy chủ khác", moi(mau), GOC, k === "thu" ? /không phải bản thử\. Đã dừng/ : /không phải BẢN CHÍNH\. Đã dừng/);
    dungLai("dán nhầm sang bản kia", moi(mau), GOC.replace(KIA, MA), k === "thu" ? /ĐÂY LÀ BẢN CHÍNH/ : /ĐÂY LÀ BẢN THỬ/);
    dungLai("chọn nhầm vai", moi(mau), T, /HH86_LEN_SAI_VAI/, "supabase_admin");
    for (const v of [g.tu, ds[0], ds[Math.floor(ds.length / 2)]]) dungLai(`sổ thiếu ${v}`, moi(mau, `delete from supabase_migrations.schema_migrations where version = '${v}'`), T, new RegExp(`HH86_LEN_THIEU_BAN_TRUOC.*${v}`));
    dungLai("sổ có migration lạ", moi(mau, "insert into supabase_migrations.schema_migrations (version, name) values ('20261299000000', 'la')"), T, /HH86_LEN_CO_BAN_LA.*20261299000000/);
    const f = Object.keys(K.cho)[0]; dungLai("hàm cũ trên máy chủ khác bản trong repo", moi(mau, `do $$ declare d text := pg_get_functiondef('${f}'::regprocedure); begin execute regexp_replace(d, '(AS \\$function\\$)', E'\\\\1\\n-- khác\\n'); end $$`), T, /HH86_LEN_KHAC_HAM/);
    dungLai("lỗi ở migration", moi(mau), them("select 1/0;"), new RegExp(`HH86_LEN_LOI: lỗi ở migration ${cuoi}_.*division by zero`));
    dungLai("lỡ sửa một dòng đơn", moi(mau), them("alter table public.orders disable trigger user; update public.orders set note = 'x' where id = (select min(id::text)::uuid from public.orders); alter table public.orders enable trigger user;"), /HH86_LEN_DU_LIEU_DOI: bảng orders có 1 dòng cũ/);
    dungLai("lỡ đổi cách tính công nợ", moi(mau), them("do $x$ begin execute 'alter view public.receivable_balances rename to rb_cu'; execute 'create view public.receivable_balances as select ' || (select string_agg(case when attname = 'total_outstanding' then 'total_outstanding + 1 as total_outstanding' else quote_ident(attname) end, ', ' order by attnum) from pg_attribute where attrelid = 'public.rb_cu'::regclass and attnum > 0) || ' from public.rb_cu'; end $x$;"), /HH86_LEN_SO_LECH/);
    dungLai("tự kiểm đang đạt mà thành không đạt", moi(mau), motCho(T, "kiem1 := public.hh86_tu_kiem();", "kiem1 := jsonb_set(public.hh86_tu_kiem(), '{dieu,A1,ket_qua}', '\"khong_dat\"');"), /HH86_LEN_TU_KIEM_HONG.*A1/);
    if (k === "chinh") dungLai("tự kiểm chưa đạt từ trước", moi(mau, "set session_replication_role = replica; delete from public.audit_log"), T, /HH86_LEN_TU_KIEM_TRUOC.*LAI/);
    { const db = moi(mau), x = chup(db), giu = spawn("sudo", [...doi("supabase_admin", db), "-c", "begin; update public.customers set note = note; select pg_sleep(6); rollback;"]);
      await new Promise(z => setTimeout(z, 1200)); const r = dan(db, motCho(T, "lock_timeout = '10s'", "lock_timeout = '1500ms'")); ok(`${t}, đang có người dùng: tự dừng, báo rõ`, !r.ok && /HH86_LEN_DANG_BAN/.test(r.err) && !r.out, r);
      await new Promise(z => giu.on("close", z)); ok(`${t}, đang có người dùng: không đổi gì`, chup(db) === x); ok(`${t}: chạy lại lúc rảnh thì lên đủ`, du(dan(db, T))); }
  }
}

{ const HD = doc("supabase/dan-tay/cua_don_nhap.md"), [xem] = [...HD.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1]);
  for (const k of ["thu", "chinh"]) { const n = TRUOC(GOI[1], k).length, r = chay("postgres", `sau_0_${k}`, ["-c", xem]); ok(`Đơn nháp, câu xem trước, bản ${k}: đúng số`, r.ok && r.out === `${n}|0` && HD.includes(`**${n}, 0**`), [r, n]); }
  const gan = [...HD.matchAll(/```sql\n([\s\S]*?)```/g)][1][1], id = "00000000-0000-0000-0000-0000000000e2", db = moi("sau_1_chinh", `insert into auth.users (id, email) values ('${id}', 'kiem@vidu.test')`), g = e => chay("postgres", db, ["-f", "-"], motCho(gan, "DIEN_EMAIL_O_DAY", e)), x = chup(db);
  ok("Gán kênh check-hh86-app: chưa điền, sai email, email của chủ đều dừng, không đổi gì", !chay("postgres", db, ["-f", "-"], gan).ok && !g("sai@vidu.test").ok && /đã có vai trò owner/.test(g("chu@vidu.test").err) && chup(db) === x); const r = g(" Kiem@vidu.test "); ok("Gán kênh check-hh86-app: đúng tài khoản, đúng vai trò; gán lần hai dừng", r.ok && r.out === "Trợ lý check-hh86-app (Claude)|assistant_check|t" && !g("kiem@vidu.test").ok, r); }
// Tệp sửa lỗi cho bản thử (28/12/2026): bản thử đang bật cả hai công tắc và đã có nháp thì giữ nguyên.
{ const HD = doc("supabase/dan-tay/cua_sua_loi.md"), [xem] = [...HD.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1]), n = TRUOC(GOI[2], "thu").length, r = chay("postgres", "sau_1_thu", ["-c", xem]);
  ok("Tệp sửa lỗi, câu xem trước: đúng số", r.ok && r.out === `${n}|0` && HD.includes(`**${n}, 0**`), [r, n]);
  const db = moi("sau_1_thu", "set session_replication_role = replica; update public.settings set plan_share_on = true, plan_draft_on = true; insert into public.order_drafts (req_id, channel, lines, said) values (gen_random_uuid(), 'ptkd', '[{\"sku\": \"T-1\", \"unit\": \"kg\", \"qty\": 3, \"price\": null}]', 'Giả')"), q = "select md5(string_agg(d::text, '|')) from public.order_drafts d", x = sql(db, q);
  const d = dan(db, doc(tepCua(GOI[2], "thu")).replace(THU, MA)); ok("Tệp sửa lỗi: hai công tắc đang bật vẫn bật, nháp đang chờ còn nguyên", d.ok && sql(db, "select plan_share_on, plan_draft_on from public.settings") === "t|t" && sql(db, q) === x, d); }
// Tệp gộp bản chính (28/12/2026): ra đúng như dựng lần lượt từng phần; dán lẫn với tệp riêng thì không bao giờ áp hai lần.
{ const ma = f => doc(f).replace(CHINH, MA), G = ma(tepCua(GOP, "chinh")), [T1, T2] = GOI.slice(0, 2).map(g => ma(tepCua(g, "chinh"))), GD = `sau_${GOI.length}_chinh`;
  const du = moi("sau_1_chinh"); for (const m of migCua(GOI[2])) ap(du, m);
  ok("Tệp gộp: cấu trúc, quyền, hàm, sổ giống hệt dán từng phần", cauTruc(GD) === cauTruc(du), khac(cauTruc(GD), cauTruc(du)));
  for (const [ten, T] of [["tệp cửa đọc số", T1], ["tệp đơn nháp", T2]]) { const x = chup(GD), r = dan(GD, T); ok(`Đã dán tệp gộp mà dán thêm ${ten}: tự dừng, không đổi gì`, !r.ok && /HH86_LEN_/.test(r.err) && chup(GD) === x, r); }
  for (const [ten, mau] of [["tệp cửa đọc số", "sau_0_chinh"], ["cả hai tệp riêng", "sau_1_chinh"]]) { const db = moi(mau), x = chup(db), r = dan(db, G); ok(`Lỡ dán ${ten} trước rồi mới dán tệp gộp: hoặc thêm đúng phần còn thiếu, hoặc dừng không đổi gì`, r.ok ? cauTruc(db) === cauTruc(du) && /ĐÃ LÊN ĐỦ/.test(r.out) : /HH86_LEN_/.test(r.err) && chup(db) === x, r); console.log(`Tệp gộp sau ${ten}:`, r.ok ? "thêm phần còn thiếu" : r.err.slice(0, 200)); }
  const HD = doc("supabase/dan-tay/cua_tat_ca.md"), [xem] = [...HD.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1]), n = TRUOC(GOP, "chinh").length, x = chup("mau_chinh"), r = chay("postgres", "mau_chinh", ["-c", xem]);
  ok("Tệp gộp, câu xem trước: đúng số, không đổi gì", r.ok && r.out === `${n}|0` && HD.includes(`**${n}, 0**`) && chup("mau_chinh") === x, [r, n]); }
// 3. Các câu trong hướng dẫn: xem trước (chỉ đọc) và gán vai trò trợ lý.
{ const HD = doc("supabase/dan-tay/cua_ke_hoach.md"), [xem, gan] = [...HD.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1]);
  for (const [k, n] of [["thu", TRUOC(GOI[0], "thu").length], ["chinh", TRUOC(GOI[0], "chinh").length]]) { const x = chup("mau_" + k), r = chay("postgres", "mau_" + k, ["-c", xem]); ok(`Câu xem trước, bản ${k}: đúng số, không đổi gì`, r.ok && r.out === `${n}|0` && chup("mau_" + k) === x && HD.includes(`**${n}, 0**`), [r, n]); }
  const ID = "00000000-0000-0000-0000-0000000000", db = moi("sau_0_chinh", `insert into auth.users (id, email) values ('${ID}e1', 'troly@vidu.test')`), dien = (e, v) => motCho(motCho(gan, "DIEN_EMAIL_O_DAY", e), "'assistant_plan'; ", `'${v}'; `), g1 = (e, v, d = db) => chay("postgres", d, ["-f", "-"], dien(e, v));
  let x = chup(db); for (const [ten, r, dau] of [["chưa điền email", chay("postgres", db, ["-f", "-"], gan), /chưa thấy tài khoản/], ["email không có", g1("sai@vidu.test", "assistant_plan"), /chưa thấy tài khoản/], ["lỡ điền email của chủ", g1("chu@vidu.test", "assistant_plan"), /đã có vai trò owner/], ["vai trò không cho phép", g1("troly@vidu.test", "owner"), /chỉ gán được/]]) ok(`Gán vai trò, ${ten}: dừng, không đổi gì`, !r.ok && dau.test(r.err) && chup(db) === x, r);
  const r = g1(" TroLy@vidu.test ", "assistant_plan"); ok("Gán vai trò: đúng tài khoản, đúng vai trò", r.ok && r.out === "Trợ lý kế hoạch (Claude)|assistant_plan|t", r);
  ok("Gán lần hai: dừng", !g1("troly@vidu.test", "assistant_plan").ok);
  const la = q => chay("supabase_admin", db, ["-f", "-"], `select set_config('request.jwt.claim.sub', '${ID}e1', false) \\g /dev/null\nset role authenticated; ${q}`);
  ok("Tài khoản vừa gán: cửa đang tắt thì bị từ chối, bật thì đọc được, không đọc được bảng khách", la("select public.hh86_ke_hoach_doc() ->> 'loi'").out === "dang_tat" && (sql(db, "set session_replication_role = replica; update public.settings set plan_share_on = true"), Number(la("select public.hh86_ke_hoach_doc() -> 'no' ->> 'tong'").out) > 0) && la("select count(*) from public.customers").out === "0"); }
console.log(`Bộ thử tệp dán cửa cho Claude: ${dat}/${dat + truot} đạt`); process.exit(truot ? 1 : 0);
