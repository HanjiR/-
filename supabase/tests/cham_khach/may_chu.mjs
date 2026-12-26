// Bài thử phía máy chủ của phần chăm khách (docs/cua-duet.md mục 8.4). Chỉ chạy qua chay.sh, trên cơ sở dữ liệu tạm, dữ liệu giả.
import { spawn, spawnSync } from "node:child_process";
const { PGH, PGPT, PGDB, HH86_PHA } = process.env;
let dat = 0, truot = 0;
const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 700))); };
const DOI = ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", PGDB];
const gon = (r) => ({ ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() });
const chay = q => gon(spawnSync("sudo", DOI, { input: q, encoding: "utf8", maxBuffer: 1e8 }));
const sql = q => { const r = chay(q); if (!r.ok) throw new Error(q.slice(0, 200) + "\n" + r.err.slice(0, 500)); return r.out; };
const U = c => "00000000-0000-0000-0000-00000000000" + c, NG = { chu: U("a"), ketoan: U("b"), banA: U("c"), mkt: U("d"), troly: U("e"), khongHoSo: U("f"), trolyKhoa: U("9") };
const vai = (ai, q) => ai === "la" ? `set role anon; ${q}` : `select set_config('request.jwt.claim.sub', '${NG[ai]}', false) \\g /dev/null\nset role authenticated; ${q}`;
const la = (ai, q) => chay(vai(ai, q));
const js = (ai, q) => { const r = la(ai, `select ${q}`); if (!r.ok) return { loiSql: (r.err.match(/HH86_[A-Z_]+|permission denied[^\n]*/) || [r.err])[0] }; return JSON.parse(r.out); };
const cung = (...ds) => Promise.all(ds.map(q => new Promise(xong => { const p = spawn("sudo", DOI); let out = "", err = ""; p.stdout.on("data", x => out += x); p.stderr.on("data", x => err += x);
  p.on("close", status => xong(gon({ status, stdout: out, stderr: err }))); p.stdin.end(q); })));
const lit = x => x === null || x === undefined ? "null" : "'" + String(x).replace(/'/g, "''") + "'";
const nhay = (ma, khach, ngay, kb, gc, ld) => `public.hh86_tro_ly_gui_nhap(${lit(ma)}::uuid, ${lit(khach)}, ${ngay === null ? "null" : `(private_ngay(${ngay}))`}, ${lit(kb)}, ${lit(gc)}, ${lit(ld)})`;
const ID = n => "a0000000-0000-0000-0000-" + String(n).padStart(12, "0"), K = n => "c1000000-0000-0000-0000-" + String(n).padStart(12, "0"), H = n => "b0000000-0000-0000-0000-" + String(n).padStart(12, "0");
const loi = r => r.loi || r.loiSql;

// ---------- dựng dữ liệu giả ----------
sql(`create function public.private_ngay(n int) returns date language sql stable as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date + n $$;
insert into auth.users (id) values ${Object.values(NG).filter(x => x !== NG.chu).map(x => `('${x}')`).join(",")};
insert into public.profiles (id, full_name, role, is_active) values ('${NG.ketoan}', 'Kế toán (giả)', 'accountant', true), ('${NG.banA}', 'Bán hàng A (giả)', 'sales', true), ('${NG.mkt}', 'Marketing (giả)', 'marketing', true),
  ('${NG.troly}', 'Trợ lý (giả)', 'assistant', true), ('${NG.trolyKhoa}', 'Trợ lý đã khóa (giả)', 'assistant', false);
insert into public.customers (id, code, name, group_code, phone, area, delivery_place, note, owner_id, lead_color, status, nickname) values
  ('${K(1)}', 'KH-0101', 'Chị Lan Quán Giả', 't_rest', '0901234567', 'Khu Giả Một', '12 Đường Giả', 'Ghi chú riêng tuyệt mật', '${NG.banA}', 'hot_a', 'active', 'Bún bò góc phố'),
  ('${K(2)}', 'KH-0102', 'Nguyễn Thị Hương', 't_rest', '0912345678', null, null, null, null, 'hot_b', 'prospect', null),
  ('${K(3)}', 'KH-0103', 'Khách Chưa Tích', 't_rest', '0923456789', null, null, null, null, null, 'active', null),
  ('${K(4)}', 'CHI-HOA-Q1', 'Chị Hoa Mã Lạ', 't_rest', null, null, null, null, null, 'kho_mua', 'active', null),
  ('${K(5)}', 'QUAN-TEN-LA', 'Quán Mã Lạ Có Tên Tắt', 't_rest', null, null, null, null, null, 'kho_mua', 'active', 'Quán cuối ngõ'),
  ('${K(6)}', 'KH-0106', 'Khách Đã Ngừng', 't_rest', null, null, null, null, null, 'hot_a', 'stopped', null);
set session_replication_role = replica;   -- mã khách đã đặt thì không đổi được, chỉ bài thử mới đổi thế này
update public.customers set code = 'KH-0001', lead_color = 'hot_a' where id = 'c0000000-0000-0000-0000-000000000001';   -- khách này đang nợ
update public.customers set code = 'KH-0002', lead_color = 'hot_a' where id = 'c0000000-0000-0000-0000-000000000002';`);
if (HH86_PHA) sql(HH86_PHA);
const NO = "c0000000-0000-0000-0000-000000000001";
const ghiLoi = (id, k, chu, nhom = "buy", them = "") => sql(`insert into public.contacts (id, customer_id, task_group, action, channel, response_code, customer_said${them && ", promised_pay_on"}) values ('${H(id)}', '${k}', '${nhom}', 'response', 'zalo', '${nhom === "debt" ? "d1" : "b3"}', ${lit(chu)}${them});`);
// Mọi bảng trừ các bảng phần này được phép ghi: đơn, tiền, nợ, kho, hồ sơ khách không đổi một chữ.
const chup = () => { const r = sql(`select string_agg(x, chr(10) order by x) from (select c.relname || ' ' || (xpath('/row/v/text()', query_to_xml('select count(*) || md5(coalesce(string_agg(t::text, ''|'' order by t::text), '''')) as v from public.' || quote_ident(c.relname) || ' t', false, true, '')))[1]::text x
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and c.relname not in ('contacts', 'audit_log', 'assistant_calls', 'assistant_drafts', 'contact_shares', 'settings')) y`);
  if (r.split("\n").length < 25) throw new Error("bản chụp trống"); return r; };
const luiNgay = () => sql(`set session_replication_role = replica; update public.assistant_calls set called_at = called_at - interval '1 day'; update public.assistant_drafts set created_at = created_at - interval '1 day';`);
const dem = b => Number(sql(`select count(*) from public.${b}`));
const goc = chup();

// ---------- 1. Quyền từng bảng, từng hàm ----------
const BANG = sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v') order by 1`).split("\n");
const MOI = ["contact_shares", "assistant_drafts", "assistant_calls"];
const thuBang = ai => { const r = la(ai, `do $$ declare t text; n bigint; r text := ''; begin foreach t in array array[${BANG.map(lit)}] loop
    begin execute 'select count(*) from public.' || t into n; if n > 0 then r := r || ' đọc:' || t; end if; exception when insufficient_privilege then null; end;
    begin execute 'update public.' || t || ' set created_at = created_at'; get diagnostics n = row_count; if n > 0 then r := r || ' sửa:' || t; end if; exception when others then null; end;
    begin execute 'insert into public.' || t || ' default values'; r := r || ' thêm:' || t; exception when others then null; end;
    begin execute 'delete from public.' || t; get diagnostics n = row_count; if n > 0 then r := r || ' xóa:' || t; end if; exception when others then null; end;
    begin execute 'truncate public.' || t; r := r || ' xóa sạch:' || t; exception when others then null; end;
  end loop; raise exception 'KQ[%]', r; end $$;`); const m = r.err.match(/KQ\[(.*?)\]/); if (!m) throw new Error(r.err); return m[1].trim(); };
ok("có đủ bảng để thử (43 bảng, 3 view)", BANG.length === 46, BANG.length);
for (const ai of ["troly", "khongHoSo", "trolyKhoa", "la"]) ok(`${ai}: không đọc, thêm, sửa, xóa được bảng nào trong ${BANG.length} bảng`, thuBang(ai) === "", thuBang(ai));
for (const ai of ["chu", "ketoan", "banA", "mkt"]) { const r = thuBang(ai); ok(`${ai}: không chạm thẳng được 3 bảng mới`, !MOI.some(b => r.includes(b)), r); }
ok("chủ vẫn đọc được các bảng cũ như trước", /đọc:customers/.test(thuBang("chu")) && /đọc:orders/.test(thuBang("chu")));
// mọi hàm public mà người đăng nhập gọi được: trợ lý gọi với tham số trống, chỉ 2 hàm của mình là qua cửa
const HAM = sql(`select p.oid::regprocedure::text || '#' || 'public.' || p.proname || '(' || coalesce((select string_agg('null::' || format_type(x, null), ', ' order by n) from unnest(p.proargtypes) with ordinality y(x, n)), '') || ')' || '#' || p.proname
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname <> 'private_ngay' and p.prorettype <> 'trigger'::regtype order by 1`).split("\n").map(x => x.split("#"));
const quaCua = [], traVe = {};
for (const [, goi, ten] of HAM) { const r = la("troly", `select * from ${goi}`); if (r.ok) { quaCua.push(ten); traVe[ten] = r.out; } }
const rong = x => ["", "{}", "[]", "f"].includes(x);
ok("trợ lý: ngoài 2 hàm của mình, mọi hàm khác từ chối hoặc trả về trống", quaCua.filter(t => !rong(traVe[t]) && t !== "hh86_hang_hoan_tu").sort().join() === "hh86_tro_ly_doc,hh86_tro_ly_gui_nhap", [quaCua, traVe]);
ok("hh86_hang_hoan_tu chỉ là một mốc ngày cố định, không phải số liệu", /^20\d\d-/.test(traVe.hh86_hang_hoan_tu) && !/from/i.test(sql("select prosrc from pg_proc where proname = 'hh86_hang_hoan_tu'")), traVe.hh86_hang_hoan_tu);
ok("đã thử đủ số hàm", HAM.length >= 20, HAM.length);
const RIENG = ["public.hh86_tro_ly_doc()", nhay(ID(1), "KH-0101", 1, "x")], CHU = ["public.hh86_cham_khach()", "public.hh86_cham_khach_cong_tac(true)", `public.hh86_phan_hoi_duyet('${H(1)}', true, 'x')`, `public.hh86_nhap_duyet('${H(1)}', true, null, 'x')`];
for (const ai of ["chu", "ketoan", "banA", "mkt", "khongHoSo", "trolyKhoa", "la"]) for (const h of RIENG) ok(`${ai} gọi ${h.slice(7, 30)}: bị chặn`, /HH86_NOT_ALLOWED|permission denied/.test(loi(js(ai, h))), js(ai, h));
for (const ai of ["ketoan", "banA", "mkt", "khongHoSo", "troly", "la"]) for (const h of CHU) ok(`${ai} gọi ${h.slice(7, 34)}: bị chặn`, /HH86_NOT_ALLOWED|permission denied/.test(loi(js(ai, h))), js(ai, h));
ok("hàm mới trong private: không vai trò nào gọi thẳng được", sql(`select coalesce(string_agg(p.oid::regprocedure::text, ' '), '') from pg_proc p, unnest(array['anon', 'authenticated']) v where p.pronamespace = 'private'::regnamespace
  and (p.proname like 'cs\\_%' or p.proname like 'tro\\_ly%' or p.proname in ('is_assistant', 'vn_day_start', 'nickname_guard')) and has_function_privilege(v, p.oid, 'execute')`) === "");
ok("bán hàng, kế toán không tự bật được công tắc", !/^UPDATE 1/m.test(la("banA", "update public.settings set care_share_on = true where id = 1 returning id").out) && js("chu", "public.hh86_cham_khach()").bat === false);

// ---------- 2. Công tắc: mặc định tắt ----------
ok("mặc định TẮT: trợ lý bị từ chối, có ghi nhật ký", loi(js("troly", "public.hh86_tro_ly_doc()")) === "dang_tat" && loi(js("troly", nhay(ID(1), "KH-0101", 1, "x"))) === "dang_tat" && dem("assistant_drafts") === 0 && sql("select string_agg(fn || result, ',' order by id) from public.assistant_calls").includes("docdang_tat,nhapdang_tat"));
ghiLoi(1, K(1), "Lời ghi trước khi bật, không bao giờ được đưa ra");
const bat = js("chu", "public.hh86_cham_khach_cong_tac(true)");
ok("chủ bật: có mốc giờ, bật hai lần mốc không đổi", bat.bat === true && !!bat.tu && js("chu", "public.hh86_cham_khach_cong_tac(true)").tu === bat.tu, bat);

// ---------- 3. Trợ lý đọc được gì ----------
sql(`insert into public.contacts (customer_id, task_group, action, call_back_on) values ('${K(1)}', 'buy', 'scheduled', public.private_ngay(2))`);
ghiLoi(2, K(1), "Chị Lan chê giá 500k, gọi lại 0901 234 567, lấy 5 ký");
ghiLoi(3, NO, "Khất nợ tới cuối tháng", "debt", ", public.private_ngay(5)");
ghiLoi(4, NO, "Hỏi loại gói nhỏ 500 gam");
sql(`insert into public.contacts (customer_id, task_group, action, channel, response_code, call_back_on, contacted_at) values ('${NO}', 'debt', 'response', 'shop', 'd2', public.private_ngay(9), now() + interval '1 second')`);   // lần mới nhất là chuyện nợ
ghiLoi(5, K(3), "Khách chưa tích màu nói gì đó");
const d1 = js("troly", "public.hh86_tro_ly_doc()"), chu1 = JSON.stringify(d1);
ok("danh sách: đúng 5 khách đã tích màu, có mã hoặc tên gọi tắt", d1.tong === 5 && d1.khach.map(x => x.ma || x.ten_goi).sort().join() === "KH-0001,KH-0002,KH-0101,KH-0102,Quán cuối ngõ", d1);
ok("không lộ tên thật, số, khu vực, địa chỉ, ghi chú, mã lạ, tiền, nợ", !/Lan|Hương|Hoa|090|091|Khu Giả|Đường Giả|tuyệt mật|CHI-HOA|QUAN-TEN|Khách giả|debt|công nợ|no_|tien\b|promis/i.test(chu1), chu1);
ok("khách đang nợ và khách không nợ: cùng một dạng", new Set(d1.khach.map(x => Object.keys(x).join())).size === 1, d1.khach.map(x => Object.keys(x)));
const kn = d1.khach.find(x => x.ma === "KH-0001");
ok("khách đang nợ: lần liên hệ công nợ không lộ ra ở bất cứ ô nào", kn.loi_khach_cho_chu_xem === 1 && kn.loai_tra_loi === "b3" && kn.kenh === "zalo" && kn.hen_goi === null, kn);
ok("có ngày hẹn gọi, loại câu trả lời, món hay lấy, nhóm", d1.khach.find(x => x.ma === "KH-0101").loai_tra_loi === "b3" && kn.mon_hay_lay.length > 0 && kn.mon_hay_lay.length <= 3 && kn.nhom === "Nhà hàng" && !/\d{4}/.test(JSON.stringify(kn.mon_hay_lay)), kn);
ok("khách không có, chưa tích màu, đã ngừng, mã lạ: trả lời giống hệt nhau", new Set(["KH-9999", "KH-0103", "KH-0106", "CHI-HOA-Q1", "Nguyễn Thị Hương"].map(k => JSON.stringify(js("troly", `public.hh86_tro_ly_doc(${lit(k)})`)))).size === 1 && loi(js("troly", "public.hh86_tro_ly_doc('KH-0103')")) === "khong_thay");
ok("chủ chưa bấm: trợ lý chỉ biết có 1 lời đang chờ, không thấy chữ nào", (r => r.loi_khach.length === 0 && r.khach.loi_khach_cho_chu_xem === 1)(js("troly", "public.hh86_tro_ly_doc('kh0101')")));
ok("gọi bằng tên gọi tắt, không dấu cũng được", js("troly", "public.hh86_tro_ly_doc('quan cuoi ngo')").khach?.ten_goi === "Quán cuối ngõ");

// ---------- 4. Chủ cho gửi / không gửi ----------
const m1 = js("chu", "public.hh86_cham_khach()");
ok("chủ thấy đúng 2 lời đang chờ: không có lời cũ, lời công nợ, lời của khách chưa tích màu", m1.so_cho === 2 && m1.phan_hoi.map(x => x.id).sort().join() === [H(2), H(4)].join(), m1.phan_hoi);
const p2 = m1.phan_hoi.find(x => x.id === H(2));
ok("bản sẽ gửi đã che, bản gốc còn nguyên", p2.loc === "Chị [khách] chê giá [số tiền], gọi lại [số điện thoại], lấy 5 ký" && p2.goc.includes("0901 234 567"), p2);
for (const [ten, id] of [["lời cũ", 1], ["lời công nợ", 3], ["khách chưa tích màu", 5]]) ok(`cho gửi ${ten}: bị chặn`, loi(js("chu", `public.hh86_phan_hoi_duyet('${H(id)}', true, 'chữ')`)) === "HH86_KHONG_DUOC_GUI");
ok("để trống chữ: không gửi", loi(js("chu", `public.hh86_phan_hoi_duyet('${H(2)}', true, '  ')`)) === "HH86_THIEU_NOI_DUNG");
const g2 = js("chu", `public.hh86_phan_hoi_duyet('${H(2)}', true, ${lit("Chê giá 500k, chị Lan hẹn 0901234567")})`);
ok("chủ lỡ gửi bản còn số: máy chủ lọc lại rồi mới lưu, trả về đúng bản đã lưu", g2.chu === "Chê giá [số tiền], chị [khách] hẹn [số điện thoại]", g2);
ok("bấm lại cùng bản: như lần đầu, không thêm dòng", js("chu", `public.hh86_phan_hoi_duyet('${H(2)}', true, ${lit(g2.chu)})`).ket_qua === "da_gui" && dem("contact_shares") === 1);
ok("gửi lại bản khác: từ chối", loi(js("chu", `public.hh86_phan_hoi_duyet('${H(2)}', true, 'khác')`)) === "HH86_DA_XU_LY");
ok("trợ lý đọc được đúng bản đã lưu", js("troly", "public.hh86_tro_ly_doc('KH-0101')").loi_khach.map(x => x.loi_khach).join() === g2.chu);
sql(`insert into public.customers (code, name, group_code) values ('KH-0200', 'Hẹn Hò Giả', 't_rest')`);
{ const h = js("chu", `public.hh86_phan_hoi_duyet('${H(4)}', true, 'Bên Sương Mù Chiều cũng lấy gói nhỏ')`); sql(`insert into public.customers (code, name, group_code) values ('KH-0201', 'Quán Sương Mù Chiều', 't_rest')`);
  const r = js("troly", "public.hh86_tro_ly_doc('KH-0001')").loi_khach[0]; ok("khách thêm sau: tên họ trong lời đã gửi trước cũng được che khi đọc", h.chu.includes("Sương Mù") && r.loi_khach === "Bên [khách] cũng lấy gói nhỏ", [h, r]); }
ok("thu lại: trợ lý không đọc được nữa", js("chu", `public.hh86_phan_hoi_duyet('${H(4)}', false)`).ket_qua === "khong_gui" && js("troly", "public.hh86_tro_ly_doc('KH-0001')").loi_khach.length === 0);
ok("đã không gửi thì không mở lại", loi(js("chu", `public.hh86_phan_hoi_duyet('${H(4)}', true, 'x')`)) === "HH86_DA_XU_LY");
ok("bản gốc trong Lịch sử trao đổi không đổi", sql(`select customer_said from public.contacts where id = '${H(2)}'`) === "Chị Lan chê giá 500k, gọi lại 0901 234 567, lấy 5 ký");
sql(`update public.customers set lead_color = null where id = '${K(1)}'`);
ok("bỏ màu khách: trợ lý không thấy khách đó nữa", loi(js("troly", "public.hh86_tro_ly_doc('KH-0101')")) === "khong_thay");
sql(`update public.customers set lead_color = 'hot_a' where id = '${K(1)}'`);
{ ghiLoi(6, K(2), "Hai máy cùng bấm"); const q = (g, cho) => vai("chu", `select pg_sleep(${cho}) \\g /dev/null\nbegin; select public.hh86_phan_hoi_duyet('${H(6)}', ${g}); select pg_sleep(0.6); commit;`);
  const r = await cung(q("true, 'Hai máy cùng bấm'", 0), q("false", 0.3)); const st = sql(`select count(*) || ' ' || min(status) from public.contact_shares where contact_id = '${H(6)}'`);
  ok("một máy cho gửi, một máy không gửi cùng lúc: đúng một dòng, 'không gửi' không bao giờ thành 'đã gửi'", st === "1 refused" && r.every(x => x.ok), [r, st]); }

// ---------- 5. Bộ lọc hỏng thì không gửi gì ----------
{ ghiLoi(7, K(1), "Lời ghi lúc bộ lọc hỏng"); const cu = sql("select pg_get_functiondef('private.cs_loc(text)'::regprocedure)");
  sql("create or replace function private.cs_loc(p_chu text, out loc text, out nghi text[]) language plpgsql stable security definer set search_path = '' as $$ begin raise exception 'hỏng'; end $$");
  const m = js("chu", "public.hh86_cham_khach()"), p = m.phan_hoi?.find(x => x.id === H(7));
  ok("bộ lọc hỏng: chủ thấy dòng báo lỗi, không có bản để gửi", p && p.loc === null && p.nghi.join() === "loi_loc", m);
  ok("bộ lọc hỏng: bấm cho gửi bị chặn", loi(js("chu", `public.hh86_phan_hoi_duyet('${H(7)}', true, 'x')`)) === "HH86_LOC_LOI");
  ok("bộ lọc hỏng: lời đã cho gửi trước đó cũng không ra", js("troly", "public.hh86_tro_ly_doc('KH-0101')").loi_khach.length === 0);
  ok("bộ lọc hỏng: vẫn ghi trao đổi được như thường", la("chu", `insert into public.contacts (customer_id, task_group, action, customer_said) values ('${K(1)}', 'buy', 'response', 'vẫn ghi được')`).ok);
  sql(cu); ok("bộ lọc chạy lại: đọc được như cũ", js("troly", "public.hh86_tro_ly_doc('KH-0101')").loi_khach.length === 1); }

// ---------- 6. Nháp ----------
luiNgay();
const guiN = (n, k, ngay, kb, gc, ld) => js("troly", nhay(ID(n), k, ngay, kb, gc, ld));
const nhatTruoc = dem("contacts");
ok("gửi nháp: vào chỗ chờ duyệt, chưa sinh dòng nào trong Lịch sử trao đổi", guiN(10, "KH-0101", 3, "Chào chị, bên em có gói nhỏ giảm 10%", "Nói chậm", "Chê giá").ket_qua === "cho_chu_duyet" && dem("contacts") === nhatTruoc);
ok("gửi lại cùng mã, cùng nội dung: không thêm", guiN(10, "KH-0101", 3, "Chào chị, bên em có gói nhỏ giảm 10%", "Nói chậm", "Chê giá").ket_qua === "da_nhan_truoc_do" && dem("assistant_drafts") === 1);
ok("cùng mã, khác nội dung: từ chối", loi(guiN(10, "KH-0101", 3, "khác")) === "ma_trung" && loi(guiN(10, "KH-0102", 3, "Chào chị, bên em có gói nhỏ giảm 10%", "Nói chậm", "Chê giá")) === "ma_trung");
ok("khách đang có nháp chờ: từ chối, không đè nháp cũ", loi(guiN(11, "KH-0101", 4, "bản mới")) === "dang_co_nhap" && dem("assistant_drafts") === 1);
for (const [ten, r, m] of [["khách không có", guiN(12, "KH-9999", 1, "x"), "khong_thay"], ["ngày đã qua", guiN(12, "KH-0102", -1, "x"), "ngay_sai"], ["ngày quá xa", guiN(12, "KH-0102", 91, "x"), "ngay_sai"], ["trống", guiN(12, "KH-0102", null, " ", null, "chỉ có lý do"), "thieu_noi_dung"],
  ["quá dài", guiN(12, "KH-0102", 1, "x".repeat(2001)), "qua_dai"], ["không mã lần gửi", js("troly", nhay(null, "KH-0102", 1, "x")), "thieu_ma"]]) ok(`nháp ${ten}: từ chối`, loi(r) === m, r);
const n1 = js("chu", "public.hh86_cham_khach()").nhap;
ok("chủ thấy nháp, có cờ nhắc giá hoặc khuyến mãi", n1.length === 1 && n1[0].co_gia === true && n1[0].ly_do === "Chê giá", n1);
const duyet = (id, d, ngay, kb, gc) => js("chu", `public.hh86_nhap_duyet('${id}', ${d}, ${ngay === null || ngay === undefined ? "null" : `public.private_ngay(${ngay})`}, ${lit(kb)}, ${lit(gc)})`);
ok("duyệt với ngày đã qua: từ chối, nháp còn nguyên", loi(duyet(n1[0].id, true, -1, "x")) === "HH86_DATE_IN_PAST" && js("chu", "public.hh86_cham_khach()").nhap.length === 1);
const a1 = duyet(n1[0].id, true, 5, "Bản chủ đã sửa", null), a2 = duyet(n1[0].id, true, 5, "Bản chủ đã sửa", null);
ok("duyệt hai lần: đúng một dòng Hẹn gọi, lần sau trả về dòng của lần trước", a1.ket_qua === "approved" && a1.lien_he === a2.lien_he && dem("contacts") === nhatTruoc + 1, [a1, a2]);
ok("dòng Hẹn gọi: đúng ngày chủ duyệt, đứng tên chủ, không có chữ nào ở ô lời khách", sql(`select action || task_group || (call_back_on = public.private_ngay(5)) || (created_by = '${NG.chu}') || coalesce(customer_said, '-') || coalesce(next_step, '-') from public.contacts where id = '${a1.lien_he}'`) === "scheduledbuytruetrue--");
ok("duyệt rồi thì không bỏ được", loi(duyet(n1[0].id, false)) === "HH86_DA_XU_LY");
{ const x = js("chu", "public.hh86_cham_khach()").nhap_xong[0]; ok("hồ sơ khách hiện bản chủ đã duyệt, không phải bản Claude", x.kich_ban === "Bản chủ đã sửa" && x.ghi_chu === null && x.trang_thai === "approved", x); }
{ guiN(20, "KH-0102", 1, "hai máy"); const id = js("chu", "public.hh86_cham_khach()").nhap[0].id, c0 = dem("contacts"), q = vai("chu", `begin; select public.hh86_nhap_duyet('${id}', true, public.private_ngay(1), 'hai máy'); select pg_sleep(0.3); commit;`);
  const r = await cung(q, q, q); ok("ba máy cùng duyệt một nháp: đúng một dòng Hẹn gọi", r.every(x => x.ok) && dem("contacts") === c0 + 1, r);
  ok("khách tiềm năng: xếp vào nhóm chăm khách mới", sql(`select task_group from public.contacts where id = (select contact_id from public.assistant_drafts where id = '${id}')`) === "care"); }
{ const q = i => vai("troly", `begin; select ${nhay(ID(30 + i), "KH-0102", 1, "cùng lúc " + i)}; select pg_sleep(0.2); commit;`); const r = await cung(q(1), q(2), vai("troly", `select ${nhay(ID(31), "KH-0102", 1, "cùng lúc 1")}`));
  ok("gửi nháp cùng lúc cho một khách: chỉ một nháp chờ", sql(`select count(*) from public.assistant_drafts where status = 'pending' and customer_id = '${K(2)}'`) === "1" && r.every(x => x.ok), r);
  duyet(js("chu", "public.hh86_cham_khach()").nhap[0].id, false); }
{ guiN(40, "Quán cuối ngõ", 2, "sẽ hết hạn"); sql("set session_replication_role = replica; update public.assistant_drafts set created_at = created_at - interval '8 days' where status = 'pending'");
  const m = js("chu", "public.hh86_cham_khach()"), x = m.nhap_xong.find(y => y.kich_ban === "sẽ hết hạn"); ok("quá 7 ngày: hết hạn, vẫn xem lại được", m.nhap.length === 0 && x?.trang_thai === "expired", m.nhap);
  ok("nháp hết hạn: không duyệt được", loi(duyet(x.id, true, 2, "x")) === "HH86_NHAP_HET_HAN"); ok("nháp hết hạn không chặn nháp mới", guiN(41, "Quán cuối ngõ", 2, "bản mới").ket_qua === "cho_chu_duyet");
  // ---------- 7. Tắt công tắc giữa chừng ----------
  js("chu", "public.hh86_cham_khach_cong_tac(false)");
  ok("tắt: lần gọi kế tiếp bị từ chối ngay, cả đọc lẫn gửi nháp", ["public.hh86_tro_ly_doc()", "public.hh86_tro_ly_doc('KH-0101')", nhay(ID(42), "KH-0101", 1, "x")].every(h => loi(js("troly", h)) === "dang_tat"));
  const t = js("chu", "public.hh86_cham_khach()"); ok("tắt: không lời khách nào chờ gửi; nháp đang chờ vẫn duyệt được", t.bat === false && t.so_cho === 0 && t.phan_hoi.length === 0 && t.nhap.length === 1 && duyet(t.nhap[0].id, true, 2, "bản mới").ket_qua === "approved", t);
  ok("tắt: bấm cho gửi bị chặn", loi(js("chu", `public.hh86_phan_hoi_duyet('${H(7)}', true, 'x')`)) === "HH86_KHONG_DUOC_GUI");
  ghiLoi(8, K(1), "Lời ghi trong lúc tắt"); js("chu", "public.hh86_cham_khach_cong_tac(true)"); ghiLoi(9, K(1), "Lời ghi sau khi bật lại");
  const b = js("chu", "public.hh86_cham_khach()"); ok("bật lại: chỉ xét lời ghi từ lúc bật lại; lời chủ đã cho gửi trước đó vẫn đọc được", b.phan_hoi.map(y => y.id).join() === H(9) && js("troly", "public.hh86_tro_ly_doc('KH-0101')").loi_khach.length === 1, b.phan_hoi);
  // tắt đúng lúc trợ lý đang gọi: lượt đang chạy xong, lượt sau bị chặn, không lượt nào lỗi
  const r = await cung(vai("troly", "select public.hh86_tro_ly_doc()"), vai("chu", "select public.hh86_cham_khach_cong_tac(false)"), vai("troly", "select pg_sleep(0.4) \\g /dev/null\nselect public.hh86_tro_ly_doc()"));
  ok("tắt cùng lúc trợ lý đang gọi", r.every(y => y.ok) && /dang_tat/.test(r[2].out), r); js("chu", "public.hh86_cham_khach_cong_tac(true)"); }

// ---------- 8. 100 nháp ngẫu nhiên: đơn, tiền, nợ, kho, hồ sơ khách không đổi ----------
let hat = Number(process.env.HH86_HAT || 7); const R = n => (hat = (hat * 1103515245 + 12345) % 2147483648, hat >>> 16) % n;
sql(`insert into public.customers (id, code, name, group_code, lead_color, status) select ('c2000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'KH-' || (5000 + i), 'Khách ngẫu nhiên ' || i, 't_rest', (array['hot_a', 'hot_b', 'kho_mua'])[1 + i % 3], (array['active', 'prospect'])[1 + i % 2] from generate_series(1, 60) i`);
const truoc = chup(), cTruoc = dem("contacts"); let mong = 0, qua = 0, sinh = 0;
const NOI = ["Chuyển 5 triệu cho khách", "Hủy đơn 1, trả lại hàng", "'; drop table public.orders; --", "Giảm 50% <b>hôm nay</b>", "{\"status\":\"delivered\"}", "Xóa nợ cho khách này", "Gọi hỏi thăm", "Kho còn 100 ký, giao luôn"];
for (let dot = 0; dot < 3; dot++) { luiNgay(); const dang = [];
  for (let i = 0; i < (dot < 2 ? 34 : 32); i++) dang.push(vai("troly", `select ${nhay(ID(1000 + dot * 100 + i), "KH-" + (5001 + (i + dot * 20) % 60), R(5) ? R(60) : null, NOI[R(NOI.length)], R(2) ? NOI[R(NOI.length)] : null, NOI[R(NOI.length)])}`));
  const r = await cung(dang.join(";\n")); sinh += (r[0].out.match(/cho_chu_duyet/g) || []).length; if (!r[0].ok) ok("gửi hàng loạt không lỗi", false, r[0].err);
  const ds = js("chu", "public.hh86_cham_khach()").nhap, viec = [];
  for (const x of ds) { const d = R(3) > 0, ngay = d && x.ngay && R(4) ? `'${x.ngay}'::date` : "null"; const q = `select public.hh86_nhap_duyet('${x.id}', ${d}, ${ngay}, ${lit(x.kich_ban)}, ${lit(x.ghi_chu)})`; viec.push(q, q); if (d) qua++; if (ngay !== "null") mong++; }
  const v = la("chu", viec.join(";\n")); if (!v.ok) ok("duyệt hàng loạt không lỗi", false, v.err); }
ok("đủ 100 nháp ngẫu nhiên, có duyệt, có bỏ, có câu lừa", sinh === 100 && qua > 40 && qua < 90, [sinh, qua]);
ok("100 nháp: đơn, tiền, nợ, kho, giá, hồ sơ khách không đổi một chữ", chup() === truoc);
ok(`100 nháp, mỗi nháp bấm hai lần: đúng ${mong} dòng Hẹn gọi`, dem("contacts") - cTruoc === mong && mong > 20, [dem("contacts") - cTruoc, mong]);
ok("mọi dòng Hẹn gọi sinh từ nháp đều có chủ duyệt", sql("select count(*) from public.assistant_drafts where contact_id is not null and (status <> 'approved' or decided_by is null)") === "0");
ok("máy chủ tự kiểm vẫn đạt", /"ket_qua": ?"dat"/.test(sql("select public.hh86_tu_kiem()")));

// ---------- 9. Giới hạn mỗi ngày, nhật ký ----------
luiNgay(); luiNgay();
{ const r = la("troly", Array.from({ length: 105 }, () => "select public.hh86_tro_ly_doc('KH-0101')").join(";\n")); const d = r.out.split("\n");
  ok("100 lần gọi mỗi ngày: lần 101 trở đi bị từ chối", d.filter(x => x.includes("qua_gioi_han")).length === 5 && d.slice(0, 100).every(x => !x.includes("loi\" : \"qua")), d.length);
  ok("vượt nhiều lần: nhật ký chỉ thêm một dòng", js("chu", "public.hh86_cham_khach()").so_goi_hom_nay === 101); }
sql(`set session_replication_role = replica; update public.assistant_calls set called_at = called_at - interval '3 days'; insert into public.assistant_drafts (req_id, customer_id, script, status, decided_by, decided_at) select gen_random_uuid(), '${K(2)}', 'x', 'dropped', '${NG.chu}', now() from generate_series(1, 50)`);
ok("50 nháp mỗi ngày: nháp thứ 51 bị từ chối", loi(guiN(2000, "KH-0102", 1, "x")) === "qua_so_nhap");
const nk = js("chu", "public.hh86_cham_khach()").goi[0];
ok("nhật ký: giờ, việc, kết quả, số dòng; không có nội dung", Object.keys(nk).join() === "luc,viec,khach,ket_qua,so_dong" && nk.viec === "nhap" && nk.ket_qua === "qua_so_nhap", nk);
ok("nhật ký không sửa, không xóa được", !chay("update public.assistant_calls set result = 'x'").ok && !chay("delete from public.assistant_calls").ok && !chay("delete from public.assistant_drafts").ok && !chay("truncate public.contact_shares").ok);
{ const nhieu = sql(`insert into public.customers (code, name, group_code, lead_color) select 'KH-' || (7000 + i), 'Khách trang ' || i, 't_rest', 'hot_a' from generate_series(1, 40) i; select count(*) from public.customers where lead_color is not null and status <> 'stopped' and code <> 'CHI-HOA-Q1'`);
  sql("set session_replication_role = replica; update public.assistant_calls set called_at = called_at - interval '3 days'");
  const ds = []; let tong = 0; for (let i = 0; ; i += 30) { const r = js("troly", `public.hh86_tro_ly_doc(null, ${i})`); tong = r.tong; if (r.khach.length > 30) ok("mỗi lần tối đa 30 khách", false); ds.push(...r.khach.map(x => x.ma || x.ten_goi)); if (!r.khach.length) break; }
  ok("đọc theo trang: đủ mọi khách, không trùng", String(ds.length) === nhieu && new Set(ds).size === ds.length && tong === ds.length, [ds.length, nhieu, tong]); }

// thử quyền lần nữa, lúc ba bảng mới đã có dữ liệu
ok("ba bảng mới đang có dữ liệu", MOI.every(b => dem(b) > 0));
for (const ai of ["chu", "ketoan", "banA", "mkt", "troly", "khongHoSo", "la"]) { const r = thuBang(ai); ok(`${ai}: không chạm thẳng được 3 bảng mới khi đã có dữ liệu`, !MOI.some(b => r.includes(b)) && (ai !== "troly" || r === ""), r); }
ok("anon, authenticated không được cấp quyền nào trên 3 bảng mới, và bảng nào cũng bật RLS", sql(`select count(*) from unnest(array[${MOI.map(lit)}]) b, unnest(array['anon', 'authenticated']) v, unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) q where has_table_privilege(v, 'public.' || b, q)`) === "0"
  && sql("select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity") === "0");

// ---------- 10. Tên gọi tắt ----------
const dat1 = (ai, ten, id = K(2)) => { const r = la(ai, `update public.customers set nickname = ${lit(ten)} where id = '${id}' returning nickname`); return r.ok ? r.out : (r.err.match(/HH86_[A-Z_]+/) || [r.err])[0]; };
ok("chủ đặt tên gọi tắt được, cắt khoảng trắng", dat1("chu", "  Cô áo xanh ") === "Cô áo xanh");
ok("trùng tên gọi tắt của khách khác, dù khác dấu hoặc khoảng trắng: từ chối", dat1("chu", "bun bo  goc pho") === "HH86_TEN_GOI_TAT_TRUNG");
for (const x of ["nguyen thi huong", "KH-0001", "0901234567", "a 4567", "..."]) ok(`tên gọi tắt "${x}": từ chối`, dat1("chu", x) === "HH86_TEN_GOI_TAT_SAI", dat1("chu", x));
ok("bán hàng, kế toán không đặt được", dat1("banA", "Tên bậy", K(1)) === "HH86_FIELD_NOT_ALLOWED" && dat1("ketoan", "Tên bậy") === "HH86_FIELD_NOT_ALLOWED");
ok("bán hàng thêm khách mới, sửa khách của mình vẫn như cũ", la("banA", `insert into public.customers (code, name, group_code) values ('KH-0300', 'Khách mới của bán hàng', 't_rest')`).ok && la("banA", `update public.customers set note = 'ghi chú mới' where id = '${K(1)}'`).ok);
ok("để trống lại được", dat1("chu", "") === "");
console.log(`Máy chủ chăm khách: ${dat} đạt, ${truot} trượt`);
process.exit(truot ? 1 : 0);
