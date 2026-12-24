// Chỉ chạy qua chay.sh. Mỗi ca một cơ sở dữ liệu chép từ "trong" (chưa có khách) hoặc "mau" (dữ liệu giả), đúng các migration của bản chính.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const { PGH, PGPT, TEP_PHU } = process.env, ROOT = new URL("../../../", import.meta.url), doc = f => readFileSync(new URL(f, ROOT), "utf8");
let dat = 0, truot = 0, so = 0;
const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 900))); };
const doi = (u, db) => ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-U", u, "-d", db];
const chay = (u, db, args, input) => { const r = spawnSync("sudo", [...doi(u, db), ...args], { encoding: "utf8", input, maxBuffer: 1e9 }); return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() }; };
const sql = (db, q, u = "supabase_admin") => { const r = chay(u, db, ["-c", q]); if (!r.ok) throw new Error(r.err.slice(0, 400)); return r.out; };
const dan = (db, tep, u = "postgres") => chay(u, db, ["-c", tep]);   // -c: cả tệp gửi trong MỘT lần, như SQL Editor
const GOC = doc("supabase/dan-tay/o_mau_khach_ban_chinh.sql"), MIG = doc("supabase/migrations/20261224100000_mau_khach_tiem_nang.sql"), HD = doc("supabase/dan-tay/o_mau_khach_ban_chinh.md");
const CHINH = "7720368535670470033", THU = "7709921036448056681", MA = sql("trong", "select system_identifier::text from pg_control_system()");
const TEP = GOC.replace(CHINH, MA), GO = HD.match(/```sql\n([\s\S]*?)```/)[1].replace(CHINH, MA);   // chỉ để thử: coi cụm tạm là đúng máy chủ
const moi = (mau = "mau", tt) => { const db = "ca_" + ++so; sql("postgres", `create database ${db} template ${mau} owner postgres`); if (tt) sql(db, tt); return db; };
// Mọi thứ của cơ sở dữ liệu: dữ liệu từng bảng, cột, ràng buộc, quyền, luật theo dòng, trigger, hàm, bộ đếm, sổ migration.
const chupHet = db => { const x = sql(db, `select x from (
  select c.oid::regclass::text || query_to_xml('select count(*), md5(string_agg(t::text, ''|'' order by t::text)) from ' || c.oid::regclass || ' t', false, true, '')::text || coalesce(c.relacl::text, '') || c.relrowsecurity x from pg_class c where c.relkind = 'r' and c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace, 'supabase_migrations'::regnamespace)
  union all select a.attrelid::regclass::text || '.' || a.attname || format_type(a.atttypid, a.atttypmod) || a.attnotnull || coalesce(a.attacl::text, '') || coalesce(col_description(a.attrelid, a.attnum), '') from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and a.attnum > 0 and not a.attisdropped
  union all select conrelid::regclass::text || conname || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all select polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') from pg_policy
  union all select pg_get_triggerdef(oid) || tgenabled::text from pg_trigger where not tgisinternal
  union all select p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '') || p.proowner::regrole || p.prosecdef || coalesce(p.proconfig::text, '') from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select s.oid::regclass::text || coalesce(pg_sequence_last_value(s.oid)::text, '') from pg_class s where s.relkind = 'S') t order by 1`); if (x.split("\n").length < 100) throw new Error("bản chụp cơ sở dữ liệu trống, bài thử vô nghĩa"); return x; };
const bang = r => Object.fromEntries(r.out.split("\n").map(x => x.split("|")));
const SO_KHACH = Number(sql("mau", "select count(*) from public.customers"));
console.log(sql("mau", "select version()").split(" on ")[0], "· migration:", sql("mau", "select count(*) from supabase_migrations.schema_migrations"), "· khách giả:", SO_KHACH);

const than = GOC.slice(GOC.indexOf("KHÔNG sửa tay.\n") + "KHÔNG sửa tay.\n".length, GOC.indexOf("\n-- <<<")).trim();
ok("Phần giữa giống từng chữ migration trong repo", than.length > 1000 && MIG.trim().endsWith(than) && MIG.trim().slice(0, -than.length).split("\n").every(x => !x || x.startsWith("--")));
ok("Dựng đúng 73 migration như bản chính, mới nhất là tự kiểm", sql("mau", "select count(*), max(version) from supabase_migrations.schema_migrations") === "73|20261223100000", sql("mau", "select count(*), max(version) from supabase_migrations.schema_migrations"));
ok("Dữ liệu giả có khách để so", SO_KHACH > 0);

const chup = chupHet;

// Chạy đúng
const xuat = db => JSON.parse(sql(db, "set role service_role; select public.hh86_sao_luu_xuat()")), kiem = db => JSON.parse(sql(db, "set role service_role; select public.hh86_tu_kiem()"));
const a = moi(), truoc = chup(a), sl0 = xuat(a), tk0 = kiem(a), r1 = dan(a, TEP), b1 = bang(r1);
console.log(r1.out || r1.err);
const DUNG = n => ({ "KẾT QUẢ, BẢN CHÍNH": "ĐÃ THÊM Ô MÀU", "Số khách trước khi thêm": String(n), "Số khách sau khi thêm": n + " (đúng: bằng nhau)", "Khách đã có màu": "0 (đúng: chưa khách nào)", "Thông tin cũ của khách": "Giữ nguyên", "Sổ migration 20261224100000": "Đã ghi" });
ok("Chạy đúng: bảng 6 dòng, đủ kết quả", r1.ok && JSON.stringify(b1) === JSON.stringify(DUNG(SO_KHACH)), r1);
const ten = sql("mau", "select string_agg(v, chr(10)) from (select name v from public.customers union select phone from public.customers where phone is not null) t").split("\n");
ok("Bảng kết quả không có tên khách, số điện thoại", ten.length > 0 && !ten.some(x => r1.out.includes(x)));
{ const d = moi(); const m = dan(d, MIG); sql(d, "insert into supabase_migrations.schema_migrations (version, name) values ('20261224100000', 'mau_khach_tiem_nang')");
  ok("Kết quả giống hệt khi áp migration bình thường: bảng, cột, quyền, luật, hàm, bộ đếm, dữ liệu, sổ", m.ok && chup(a) === chup(d) && chup(a) !== truoc, m); }
ok("Sổ migration: đúng một dòng mới, chỉ version và name", sql(a, "select version, name, statements is null, created_by is null from supabase_migrations.schema_migrations where version > '20261223100000'") === "20261224100000|mau_khach_tiem_nang|t|t");
for (const [t, db] of [["Chưa có khách nào", moi("trong")], ["Chưa dán tự kiểm (72 migration)", moi("trong72")]]) { const r = dan(db, TEP); ok(`${t}: vẫn thêm được`, r.ok && JSON.stringify(bang(r)) === JSON.stringify(DUNG(0)), r); }
{ const db = moi(), r = dan(db, TEP.replace(/\n/g, "\r\n")); ok("Chép từ máy Windows (xuống dòng kiểu khác): vẫn thêm được", r.ok && bang(r)["KẾT QUẢ, BẢN CHÍNH"] === "ĐÃ THÊM Ô MÀU", r); }
{ const db = moi("trong"); dan(db, TEP); const r = chay("supabase_admin", db, ["-f", "-"], doc("supabase/tests/mau_khach_tiem_nang_kiem_thu.sql")); ok("Bộ thử quyền tích màu có sẵn đạt hết sau khi dán", r.ok && !/KHÔNG ĐẠT|\|f\||^f\|/m.test(r.out) && /đạt|\|t/i.test(r.out), [r.out.slice(-500), r.err.slice(0, 300)]); console.log("Bộ thử quyền tích màu:", r.out.split("\n").slice(-1)[0]); }

// Phải tự dừng, không đổi gì
// boDem = false: ca cố ý chèn lệnh sửa khách vào tệp; hủy giao dịch không lùi bộ đếm nhật ký, nên không so bộ đếm.
const dung = (t, db, tep, dau, u, boDem = true) => { const chup = d => chupHet(d).split("\n").filter(l => boDem || !/_seq\d*$/.test(l)).join("\n"), x = chup(db), r = dan(db, tep, u); ok(`${t}: tự dừng, báo rõ`, !r.ok && dau.test(r.err) && !r.out, r); ok(`${t}: không đổi gì`, chup(db) === x); };
dung("Dán lần hai", a, TEP, /HH86_MAU_DA_CO: ô màu ĐÃ CÓ RỒI, không cần chạy lại/);
dung("Dán lần hai khi đã có khách được tích màu", moi(a, "update public.customers set lead_color = 'hot_a' where id = (select min(id::text)::uuid from public.customers)"), TEP, /HH86_MAU_DA_CO/);
dung("Máy chủ khác", moi(), GOC, /HH86_MAU_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH\. Đã dừng/);
dung("Dán nhầm vào bản thử", moi(), GOC.replace(THU, MA), /không phải BẢN CHÍNH, ĐÂY LÀ BẢN THỬ/);
dung("Chọn nhầm vai khác postgres", moi(), TEP, /HH86_MAU_SAI_VAI/, "supabase_admin");
dung("Luật bảng khách khác bản trong repo", moi("mau", "do $$ begin execute replace(pg_get_functiondef('private.customers_guard()'::regprocedure), 'HH86_CODE_IMMUTABLE', 'HH86_KHAC'); end $$"), TEP, /HH86_MAU_KHAC_LUAT/);
dung("Không có luật bảng khách", moi("mau", "drop trigger c_guard on public.customers; drop function private.customers_guard()"), TEP, /HH86_MAU_KHAC_LUAT/);
dung("Có cột mà chưa ghi sổ", moi("mau", "alter table public.customers add column lead_color text"), TEP, /HH86_MAU_LECH_SO: ô màu đã có mà sổ migration chưa ghi/);
dung("Đã ghi sổ mà chưa có cột", moi("mau", "insert into supabase_migrations.schema_migrations (version, name) values ('20261224100000', 'x')"), TEP, /HH86_MAU_LECH_SO: ô màu chưa có mà sổ migration đã ghi/);
dung("Thiếu migration 22/12", moi("mau", "delete from supabase_migrations.schema_migrations where version = '20261222600000'"), TEP, /HH86_MAU_THIEU_BAN_TRUOC/);
dung("Không có sổ migration", moi("mau", "alter schema supabase_migrations rename to khac; create schema supabase_migrations authorization postgres"), TEP, /HH86_MAU_KHONG_CO_SO/);
dung("Lỗi giữa chừng: sau khi thêm cột", moi(), TEP.replace("create or replace function private.customers_guard() returns trigger\nlanguage plpgsql", "create or replace function private.customers_guard() returns trigger\nlanguage plpgsqll"), /language "plpgsqll" does not exist/);
dung("Lỗi giữa chừng: lúc ghi sổ", moi("mau", "create function public.hong() returns trigger language plpgsql as 'begin raise exception ''HONG_SO''; end'; create trigger hong before insert on supabase_migrations.schema_migrations for each row execute function public.hong()"), TEP, /HONG_SO/);
dung("Khách tự có màu", moi(), TEP.replace("add column lead_color text", "add column lead_color text default 'hot_a'"), /HH86_MAU_CO_SAN_MAU/);
dung("Thông tin khách bị đổi", moi(), TEP.replace("-- <<<", "-- <<<\nupdate public.customers set note = 'x';"), /HH86_MAU_KHACH_DOI/, "postgres", false);
dung("Số khách bị đổi", moi(), TEP.replace("-- <<<", "-- <<<\ninsert into public.customers select (jsonb_populate_record(c, jsonb_build_object('id', gen_random_uuid(), 'code', 'KH-9999', 'phone', '0900999999'))).* from public.customers c limit 1;"), /HH86_MAU_KHACH_DOI/, "postgres", false);
dung("Chép sót chữ trong luật mới", moi(), TEP.replace("'note', 'lead_color']", "'note']"), /HH86_MAU_LUAT_MOI_SAI/);
{ const db = moi(), x = chup(db), giu = spawn("sudo", [...doi("supabase_admin", db), "-c", "begin; update public.customers set note = note; select pg_sleep(5); rollback;"]);
  await new Promise(z => setTimeout(z, 1200)); const r = dan(db, TEP.replace("lock_timeout = '10s'", "lock_timeout = '1500ms'")); ok("Đang có người ghi khách: tự dừng, báo rõ", !r.ok && /HH86_MAU_DANG_BAN/.test(r.err) && !r.out, r);
  await new Promise(z => giu.on("close", z)); ok("Đang có người ghi khách: không đổi gì", chup(db) === x); const r2 = dan(db, TEP); ok("Chạy lại lúc rảnh: thêm được", r2.ok, r2); }

// Tự kiểm mỗi đêm và sao lưu
{ const tk1 = kiem(a); ok("Tự kiểm mỗi đêm: đạt cả trước và sau, kết quả giống hệt", tk0.ket_qua === "dat" && Object.keys(tk0.dieu).length === 8 && JSON.stringify(tk0) === JSON.stringify(tk1), [tk0, tk1]);
  const m = moi(a, "update public.customers set lead_color = 'hot_b' where id = (select min(id::text)::uuid from public.customers)"); ok("Tự kiểm vẫn đạt khi đã có khách được tích màu", JSON.stringify(kiem(m)) === JSON.stringify(tk0));
  const khop = d => d.fingerprint.length === Object.keys(d.tables).length && d.fingerprint.every(f => f.bang in d.tables && JSON.parse(d.tables[f.bang]).length === Number(f.so_dong));   // đúng các bước Code.gs kiểm trước khi lưu tệp
  const sl1 = xuat(a), sl2 = xuat(m), KH = d => JSON.parse(d.tables.customers);
  ok("Sao lưu: qua được bước kiểm của Code.gs, số bảng và số dòng như trước", khop(sl0) && khop(sl1) && khop(sl2) && Object.keys(sl1.tables).length === Object.keys(sl0.tables).length && JSON.stringify(sl0.fingerprint.map(f => [f.bang, f.so_dong])) === JSON.stringify(sl1.fingerprint.map(f => [f.bang, f.so_dong])));
  ok("Sao lưu: tổng nợ, tổng thu không đổi", JSON.stringify(sl0.totals) === JSON.stringify(sl1.totals) && !!sl0.totals);
  ok("Sao lưu: chỉ mã băm bảng khách đổi (thêm cột)", sl0.fingerprint.filter((f, i) => f.ma_bam !== sl1.fingerprint[i].ma_bam).map(f => f.bang).join() === "customers");
  ok("Sao lưu: màu có trong tệp", KH(sl1).every(c => c.lead_color === null) && KH(sl2).filter(c => c.lead_color === "hot_b").length === 1);
  const dich = moi("trong"); dan(dich, TEP);   // máy chủ mới, đã có ô màu
  const nap = (d, nen) => { const j = `${TEP_PHU}/sl${++so}.json`; writeFileSync(j, JSON.stringify(d)); const p = spawnSync("python3", [`${TEP_PHU}/sao_luu.py`, "khoi_phuc", j, j + ".sql"], { encoding: "utf8" }); if (p.status) throw new Error(p.stderr); const db = moi(nen); return [db, chay("supabase_admin", db, ["-f", "-"], readFileSync(j + ".sql", "utf8"))]; };
  const lech = (d, db) => { const y = xuat(db).fingerprint; return d.fingerprint.filter((f, i) => f.ma_bam !== y[i].ma_bam || f.so_dong !== y[i].so_dong).map(f => f.bang).join(); };
  { const [db, r] = nap(sl2, dich); ok("Khôi phục bản sao lưu mới: không lỗi, mọi bảng khớp, còn màu", r.ok && lech(sl2, db) === "", [r.err.slice(0, 300), r.ok && lech(sl2, db)]); ok("Khôi phục xong tự kiểm đạt", r.ok && kiem(db).ket_qua === "dat"); }
  { const [db, r] = nap(sl0, dich); ok("Khôi phục bản sao lưu TRƯỚC khi có ô màu: không lỗi, khách đủ, chưa có màu", r.ok && lech(sl0, db) === "customers" && JSON.stringify(KH(xuat(db))) === JSON.stringify(KH(sl1)), [r.err.slice(0, 300), r.ok && lech(sl0, db)]); }
}
// Đoạn gỡ trong hướng dẫn
{ const db = moi(a), g = dan(db, GO); ok("Đoạn gỡ: chạy được, mọi thứ như trước khi thêm", g.ok && chup(db) === truoc && g.out === "ĐÃ GỠ Ô MÀU|" + SO_KHACH, g); const r = dan(db, TEP); ok("Gỡ xong thêm lại được", r.ok && JSON.stringify(bang(r)) === JSON.stringify(DUNG(SO_KHACH)), r); }
dung("Đoạn gỡ khi đã có khách được tích màu", moi(a, "update public.customers set lead_color = 'hot_a' where id = (select min(id::text)::uuid from public.customers)"), GO, /HH86_MAU_DANG_DUNG/);
dung("Đoạn gỡ dán nhầm máy chủ", a, HD.match(/```sql\n([\s\S]*?)```/)[1], /HH86_MAU_KHONG_PHAI_BAN_CHINH/);
console.log(`Bộ thử tệp dán ô màu cho bản chính: ${dat}/${dat + truot} đạt`); process.exit(truot ? 1 : 0);
