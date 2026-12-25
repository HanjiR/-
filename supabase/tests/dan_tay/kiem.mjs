// Chỉ chạy qua chay.sh, một lần cho mỗi tệp (HH86_DAN=thu hoặc chinh). Mỗi ca một cơ sở dữ liệu chép từ "mau" (dữ liệu giả, đủ migration trừ hàm tự kiểm).
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const { PGH, PGPT } = process.env, ROOT = new URL("../../../", import.meta.url), doc = f => readFileSync(new URL(f, ROOT), "utf8");
let dat = 0, truot = 0, so = 0;
const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 900))); };
const doi = (u, db, opt = "") => ["-u", "postgres", "env", `PGOPTIONS=${opt}`, "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-U", u, "-d", db];
const loiSql = r => { if (!r.ok && !/^ERROR:  permission denied for function/.test(r.err)) console.log("(lỗi SQL của bài thử)", r.err.slice(0, 300)); return r; };
const gon = r => ({ ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() });
const sql = (db, q, u = "supabase_admin") => loiSql(gon(spawnSync("sudo", [...doi(u, db), "-c", q], { encoding: "utf8" })));
const dan = (db, tep, u = "postgres", opt = "") => gon(spawnSync("sudo", [...doi(u, db, opt), "-c", tep], { encoding: "utf8" }));   // -c: cả tệp gửi trong MỘT lần, như SQL Editor
const CHINH = process.env.HH86_DAN === "chinh", GOC = doc(`supabase/dan-tay/tu_kiem_ban_${CHINH ? "chinh" : "thu"}.sql`);
const [MA_DUNG, MA_KIA] = CHINH ? ["7720368535670470033", "7709921036448056681"] : ["7709921036448056681", "7720368535670470033"], CHUNG = CHINH ? "KẾT QUẢ CHUNG, BẢN CHÍNH" : "KẾT QUẢ CHUNG";
const MIG = doc("supabase/migrations/20261223100000_tu_kiem.sql");
const MA = sql("mau", "select system_identifier::text from pg_control_system()").out;
const TEP = GOC.replace(MA_DUNG, MA);   // chỉ để thử: coi cụm tạm là đúng máy chủ của tệp
const moi = (tt = "select 1", mau = "mau") => { const db = "ca_" + (CHINH ? "c" : "t") + ++so, r = sql("postgres", `create database ${db} template ${mau} owner postgres`); const s = sql(db, tt); if (!r.ok || !s.ok) throw new Error(r.err + s.err); return db; };
// Mọi thứ của cơ sở dữ liệu: số dòng và vân tay từng bảng, danh sách hàm kèm quyền và nội dung, sổ migration.
const chiTiet = db => sql(db, `select replace(x, chr(10), ' ') from (
  select c.oid::regclass::text || query_to_xml('select count(*), md5(string_agg(t::text, ''|'' order by t::text)) from ' || c.oid::regclass || ' t', false, true, '')::text x from pg_class c where c.relkind = 'r' and c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace, 'supabase_migrations'::regnamespace)
  union all select p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '') from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select s.oid::regclass::text || coalesce(pg_sequence_last_value(s.oid)::text, '') from pg_class s where s.relkind = 'S') t order by 1`).out.split("\n");
const chup = db => { const x = chiTiet(db); if (x.length < 100) throw new Error("bản chụp cơ sở dữ liệu trống, bài thử vô nghĩa"); return x.join("\n"); };
const bang = r => Object.fromEntries(r.out.split("\n").map(x => { const [m, k, s] = x.split("|"); return [m, k + (s ? " / " + s : "")]; }));
console.log(sql("mau", "select version()").out.split(" on ")[0], "· postgres là superuser:", sql("mau", "select rolsuper from pg_roles where rolname = 'postgres'").out);

const a = moi(), truoc = chup(a), r1 = dan(a, TEP), b1 = bang(r1);
console.log(r1.out);
ok("Chạy đúng: không lỗi, bảng 14 dòng", r1.ok && Object.keys(b1).length === 14, r1);
ok("Chạy đúng: kết quả chung và 8 điều đều Đạt, 0 lỗi", b1[CHUNG] === "Đạt" && Object.entries(b1).filter(([k, v]) => /^(A\d+|LAI)\. /.test(k) && v === "Đạt / 0").length === 8, b1);
ok("Chạy đúng: anon, authenticated bị chặn; service_role gọi được", /^Bị chặn/.test(b1["Người lạ gọi hàm (anon)"]) && /^Bị chặn/.test(b1["Người dùng app gọi hàm (authenticated)"]) && /^Gọi được/.test(b1["Máy sao lưu gọi hàm (service_role)"]), b1);
ok("Chạy đúng: có thời gian chạy và đã ghi sổ", /^\d+ mili giây$/.test(b1["Thời gian chạy hàm"]) && b1["Sổ migration 20261223100000"] === "Đã ghi", b1);
for (const v of ["anon", "authenticated"]) { const r = sql(a, `set role ${v}; select public.hh86_tu_kiem()`); ok(`Gọi thật bằng ${v}: bị chặn`, !r.ok && /permission denied for function/.test(r.err), r); }
ok("Gọi thật bằng service_role: chạy được", /"ket_qua": "dat", "phien_ban": 1/.test(sql(a, "set role service_role; select public.hh86_tu_kiem()").out));
ok("Sổ migration: không đổi dòng nào khác", sql(a, "select count(*) from supabase_migrations.schema_migrations where version <> '20261223100000'").out === sql("mau", "select count(*) from supabase_migrations.schema_migrations").out);
ok("Sổ migration: đúng một dòng mới, dạng như các lần trước (chỉ version và name)", sql(a, "select version, name, statements is null, created_by is null, idempotency_key is null, rollback is null from supabase_migrations.schema_migrations where version > '20261222600000' and version < '20261224000000'").out === "20261223100000|tu_kiem|t|t|t|t");
{ const d = moi(); const m = dan(d, MIG); const H = "select md5(prosrc), proacl, proowner::regrole, prosecdef, provolatile, proconfig, obj_description(oid) from pg_proc where proname = 'hh86_tu_kiem'";
  ok("Hàm tạo ra giống hệt khi áp migration bình thường", m.ok && sql(a, H).out === sql(d, H).out && /^[0-9a-f]{32}\|/.test(sql(a, H).out), [m.err, sql(a, H).out, sql(d, H).out]);
  sql(d, "insert into supabase_migrations.schema_migrations (version, name) values ('20261223100000', 'tu_kiem')");
  ok("Ngoài hàm và một dòng sổ: không bảng, số đếm, hàm hay quyền nào khác thay đổi", chup(a) === chup(d) && chup(a) !== truoc, [chiTiet(a), chiTiet(d)].map((x, i, y) => x.filter(z => !y[1 - i].includes(z)))); }

const dung = (ten, db, tep, dau, u, opt) => { const t = chup(db), r = dan(db, tep, u, opt); ok(`${ten}: tự dừng, báo rõ`, !r.ok && dau.test(r.err) && !r.out, r); ok(`${ten}: không đổi gì`, chup(db) === t); return r; };
dung("Chạy lần hai", a, TEP, /HH86_DAN_DA_CO/);
dung("Máy chủ khác", moi(), GOC, CHINH ? /HH86_DAN_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH\. Đã dừng/ : /HH86_DAN_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử\. Đã dừng/);
dung(CHINH ? "Dán nhầm vào bản thử" : "Dán nhầm vào bản chính", moi(), GOC.replace(MA_KIA, MA), CHINH ? /không phải BẢN CHÍNH, ĐÂY LÀ BẢN THỬ/ : /không phải bản thử, ĐÂY LÀ BẢN CHÍNH/);
dung("Có hàm, chưa ghi sổ", moi("create function public.hh86_tu_kiem() returns int language sql as 'select 1'"), TEP, /HH86_DAN_DA_CO/);
dung("Đã ghi sổ, chưa có hàm", moi("insert into supabase_migrations.schema_migrations (version, name) values ('20261223100000', 'tu_kiem')"), TEP, /HH86_DAN_SO_DA_GHI/);
dung("Thiếu migration ngay trước", moi("update supabase_migrations.schema_migrations set version = '1' where version = '20261222600000'"), TEP, /HH86_DAN_THIEU_BAN_TRUOC/);
dung("Không có sổ migration", moi("alter schema supabase_migrations rename to khac; create schema supabase_migrations authorization postgres"), TEP, /HH86_DAN_KHONG_CO_SO/);
dung("Chọn nhầm vai khác postgres", moi(), TEP, /HH86_DAN_SAI_VAI/, "supabase_admin");
dung("Lỗi lúc tạo hàm (cú pháp)", moi(), TEP.replace("language plpgsql stable security definer", "language plpgsql stable security definerr"), /syntax error/);
dung("Lỗi lúc ghi sổ", moi("create function public.hong() returns trigger language plpgsql as 'begin raise exception ''HONG_SO''; end'; create trigger hong before insert on supabase_migrations.schema_migrations for each row execute function public.hong()"), TEP, /HONG_SO/);
dung("Quyền gọi sai", moi(), TEP.replace(/revoke execute[^\n]*\n/, ""), /HH86_DAN_SAI_QUYEN/);
{ // Hàm quá giờ khi chạy: phiên khác giữ khóa bảng nhật ký, hàm phải chờ tới hết giờ.
  const db = moi(), t = chup(db);
  const giu = spawn("sudo", [...doi("supabase_admin", db), "-c", "begin; lock table public.audit_log; select 1; select pg_sleep(6); commit;"]);
  await new Promise(x => setTimeout(x, 1500));
  const r = dan(db, TEP, "postgres", "-c statement_timeout=2500");
  ok("Hàm quá giờ khi chạy: báo lỗi, không ra bảng", !r.ok && /statement timeout/.test(r.err) && !r.out, r);
  await new Promise(x => giu.on("close", x)); ok("Hàm quá giờ khi chạy: hủy hết, không đổi gì", chup(db) === t); }

{ const db = moi("set session_replication_role = replica; update public.payments set amount = 1000 where id = t.x(20)"), r = dan(db, TEP), b = bang(r);
  ok("Dữ liệu có lỗi: vẫn giữ hàm, bảng báo KHÔNG ĐẠT đúng điều kèm số lỗi", r.ok && b[CHUNG] === "KHÔNG ĐẠT" && /^KHÔNG ĐẠT \/ [1-9]/.test(b["A2. Mỗi đồng thu nằm đúng một chỗ"]) && b["A12. Nợ đầu kỳ"] === "Đạt / 0" && b["Sổ migration 20261223100000"] === "Đã ghi", r);
  ok("Bảng kết quả không có tên khách, số tiền", !/Khách giả|\bK[12]\b|\b1000\b|700007|900000/.test(r.out)); }
{ const db = moi("set session_replication_role = replica; delete from public.audit_log where table_name = 'expense_categories'"), r = dan(db, TEP), b = bang(r);
  ok("Thiếu nhật ký loại chi phí (như sau khi xóa dữ liệu bản thử): LAI là KHÔNG KIỂM ĐƯỢC, vẫn giữ hàm", r.ok && b[CHUNG] === "KHÔNG KIỂM ĐƯỢC" && b["LAI. Số gốc của lãi tháng"] === "KHÔNG KIỂM ĐƯỢC / ?" && b["Sổ migration 20261223100000"] === "Đã ghi", r); }
for (const [ten, mau] of [["Trống, chỉ có tài khoản chủ", "trong"], ["Đã nhập sổ giả bằng bộ nhập sổ", "so"]]) {   // giống bản chính: chưa từng xóa nhật ký
  const db = moi("select 1", mau), don = sql(db, "select count(*) from public.orders").out, dem = sql(db, "select last_value, is_called from public.orders_order_no_seq").out, r = dan(db, TEP), b = bang(r);
  ok(`${ten}: 8 điều đều Đạt, gồm LAI`, don === (mau === "so" ? "2" : "0") && r.ok && b[CHUNG] === "Đạt" && b["LAI. Số gốc của lãi tháng"] === "Đạt / 0" && Object.entries(b).filter(([k, v]) => /^(A\d+|LAI)\. /.test(k) && v === "Đạt / 0").length === 8, [don, r]);
  ok(`${ten}: số đơn và bộ đếm số đơn giữ nguyên`, sql(db, "select count(*) from public.orders").out === don && sql(db, "select last_value, is_called from public.orders_order_no_seq").out === dem); }
{ const db = moi(); dan(db, TEP); const g = dan(db, doc("supabase/dan-tay/README.md").match(/```sql\n([\s\S]*?)```/)[1]);
  ok("Lệnh gỡ trong README: hàm hết, dòng sổ hết, mọi thứ khác như trước", g.ok && chup(db) === truoc, g);
  ok("Gỡ xong dán lại được", dan(db, TEP).ok); }
console.log(`\nTỔNG (tệp ${CHINH ? "BẢN CHÍNH" : "bản thử"}): đạt ${dat}, trượt ${truot}`); process.exit(truot ? 1 : 0);
