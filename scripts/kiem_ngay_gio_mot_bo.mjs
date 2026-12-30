// Bộ thử logic (30/12/2026): todayLocal (logic.js) và vnParts (app.js) dùng lại một bộ định dạng thì kết quả y hệt cách cũ (dựng mới mỗi lần gọi).
// So với hai bản đối chứng: cách cũ chép nguyên, và phép cộng 7 giờ tự tính. Chạy lại cả bài ở nhiều múi giờ của máy. Chỉ dữ liệu giả.
// Chạy: node scripts/kiem_ngay_gio_mot_bo.mjs    (HH86_APP: thư mục app khác)
import { createRequire } from "module";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url), path = require("path"), fs = require("fs");
const MUI = ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles", "Pacific/Kiritimati", "Asia/Kathmandu", "Pacific/Pago_Pago"];
if (!process.env.HH86_MUI_CON) {
  let rc = 0;
  for (const TZ of MUI) try { process.stdout.write(execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ, HH86_MUI_CON: "1" } })); } catch (e) { rc = 1; process.stdout.write(String(e.stdout || e.message)); }
  console.log(rc ? "Ngày giờ một bộ định dạng: KHÔNG ĐẠT" : `Ngày giờ một bộ định dạng: đạt ở ${MUI.length} múi giờ của máy`); process.exit(rc);
}
const APP = path.resolve(process.env.HH86_APP || new URL("../app", import.meta.url).pathname), LG = fs.readFileSync(path.join(APP, "js/logic.js"), "utf8"), AP = fs.readFileSync(path.join(APP, "js/app.js"), "utf8");
let pass = 0, fail = 0;
const ok = (ten, dung, ct) => { if (dung) pass++; else { fail++; console.log(`KHÔNG ĐẠT (máy ở ${process.env.TZ}): ${ten}`, ct === undefined ? "" : JSON.stringify(ct)); } };
// Nạp logic.js với Date tùy chọn (để đặt "bây giờ"); lấy đúng đoạn vnParts trong app.js, từ ghi chú đầu đoạn tới hàm kế tiếp.
const nap = (src, D = Date) => { const g = {}; new Function("globalThis", "window", "module", "Date", src)(g, g, undefined, D); return g.HH86Logic; };
const doan = src => { const i = src.indexOf("  // Giờ và ngày theo giờ Việt Nam từ một mốc thời gian của máy chủ."), j = src.indexOf("  const fmtDate = "); if (i < 0 || j < i) throw new Error("không thấy đoạn vnParts trong app.js"); return src.slice(i, j); };
const napGio = src => new Function(src + "\nreturn vnParts;")();
// Cách cũ (bản f011240), chép nguyên.
const cuNgay = now => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now || new Date());
const cuGio = ts => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit",
  day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ts)).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` }; };
const tinh = ms => { const s = new Date(ms + 7 * 3600e3).toISOString(); return { date: s.slice(0, 10), hm: s.slice(11, 16) }; };

// Mốc: quanh 0 giờ Việt Nam của mọi ngày 2024 đến 2030 (gồm 29/2, cuối tháng, cuối năm), quanh 0 giờ UTC, và mốc ngẫu nhiên có hạt giống.
const MOC = [];
for (let d = Date.UTC(2024, 0, 1); d < Date.UTC(2031, 0, 1); d += 864e5) MOC.push(d - 7 * 3600e3 - 1, d - 7 * 3600e3, d - 7 * 3600e3 + 59999, d - 1, d);
let h = 20261230; const nn = () => (h = (h * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = 0; i < 3000; i++) MOC.push(Date.UTC(2020, 0, 1) + Math.floor(nn() * 15 * 365 * 864e5));
const lech = (ngay, gio) => MOC.find(ms => { const c = cuGio(ms), t = tinh(ms), n = ngay(new Date(ms)), g = gio(ms); return n !== cuNgay(new Date(ms)) || n !== t.date || g.date !== c.date || g.hm !== c.hm || g.hm !== t.hm || g.date !== t.date; });
const L = nap(LG), vnParts = napGio(doan(AP));
ok(`${MOC.length} mốc: ngày và giờ y như cách cũ và như tự cộng 7 giờ`, lech(L.todayLocal, vnParts) === undefined, lech(L.todayLocal, vnParts));
for (const [s, date, hm] of [["2026-12-31T16:59:59Z", "2026-12-31", "23:59"], ["2026-12-31T17:00:00Z", "2027-01-01", "00:00"], ["2028-02-28T17:00:00.250000+00:00", "2028-02-29", "00:00"], ["2026-11-30T23:59:00+07:00", "2026-11-30", "23:59"], ["2026-12-30T05:00:00-08:00", "2026-12-30", "20:00"]])
  ok("mốc viết tay " + s, JSON.stringify(vnParts(s)) === JSON.stringify({ date, hm }) && L.todayLocal(new Date(s)) === date && L.dateOf(s) === date, [vnParts(s), L.todayLocal(new Date(s))]);
// Gọi xen kẽ không ảnh hưởng nhau; giờ hỏng vẫn báo lỗi như cũ, và lần gọi sau vẫn đúng.
const nem = f => { try { f(); return ""; } catch (e) { return e.name; } };
for (const [ten, moi, cu] of [["todayLocal", L.todayLocal, cuNgay], ["vnParts", vnParts, cuGio]]) ok(ten + ": giờ hỏng thì báo lỗi y như cũ", nem(() => moi(new Date("hỏng"))) === "RangeError" && nem(() => cu(new Date("hỏng"))) === "RangeError");
ok("sau lần lỗi vẫn đúng", L.todayLocal(new Date(MOC[1])) === cuNgay(new Date(MOC[1])) && vnParts(MOC[1]).hm === "00:00");
// App để mở qua 0 giờ: không truyền gì thì lấy "bây giờ" ở mỗi lần gọi, không giữ ngày lúc mở app.
const GIO = src => { let gio = Date.UTC(2026, 11, 31, 16, 59, 59); class D extends Date { constructor(...a) { super(...(a.length ? a : [gio])); } static now() { return gio; } }
  const X = nap(src, D), kq = [X.todayLocal()]; gio += 1000; kq.push(X.todayLocal(), X.todayLocal(null)); gio += 864e5; kq.push(X.todayLocal()); return kq.join(); };
const QUA = "2026-12-31,2027-01-01,2027-01-01,2027-01-02"; ok("mở app qua 0 giờ và qua năm: sang ngày mới", GIO(LG) === QUA, GIO(LG));
// Dùng lại thật: gọi nhiều lần không dựng thêm bộ nào.
{ const goc = Intl.DateTimeFormat; let n = 0; Intl.DateTimeFormat = function (...a) { n++; return new goc(...a); };
  try { const X = nap(LG), v = napGio(doan(AP)), dau = n; for (let i = 0; i < 50; i++) { X.todayLocal(); X.dateOf(MOC[i]); v(MOC[i]); } ok("150 lần gọi không dựng thêm bộ định dạng nào", dau > 0 && n === dau, [dau, n]); } finally { Intl.DateTimeFormat = goc; } }

// Ca phá: cố ý làm sai thì phép so phải thấy. Mỗi ca thay đúng một chỗ trong mã app; không thấy chỗ thay thì trượt.
const thay = (src, a, b) => { if (src.split(a).length !== 2) throw new Error("ca phá không thấy đúng một chỗ: " + a); return src.replace(a, b); };
const pha = (ten, f) => { let thay1; try { thay1 = f(); } catch (e) { ok("ca phá " + ten, false, e.message); return; } ok("ca phá bị thấy: " + ten, thay1); };
if (!process.env.HH86_APP) {
  const DA = doan(AP);
  if (process.env.TZ !== "Asia/Ho_Chi_Minh") {
    pha("ngày theo múi giờ của máy", () => lech(nap(thay(LG, `"en-CA", { timeZone: TZ, `, `"en-CA", { `)).todayLocal, vnParts) !== undefined);
    pha("giờ theo múi giờ của máy", () => lech(L.todayLocal, napGio(thay(DA, `timeZone: "Asia/Ho_Chi_Minh", `, ""))) !== undefined);
  }
  pha("múi giờ lệch một tiếng", () => lech(nap(thay(LG, `const TZ = "Asia/Ho_Chi_Minh"`, `const TZ = "Asia/Singapore"`)).todayLocal, vnParts) !== undefined);
  pha("nửa đêm ghi 24:00", () => lech(L.todayLocal, napGio(thay(DA, `hourCycle: "h23"`, `hourCycle: "h24"`))) !== undefined);
  pha("ngày viết kiểu khác", () => lech(nap(thay(LG, `new Intl.DateTimeFormat("en-CA"`, `new Intl.DateTimeFormat("en-GB"`)).todayLocal, vnParts) !== undefined);
  pha("giữ luôn ngày lúc mở app", () => GIO(thay(LG, "DAY_FMT.format(now || new Date())", "DAY_FMT.format(now || MO_APP)").replace("const DAY_FMT", "const MO_APP = new Date(); const DAY_FMT")) !== QUA);
}
console.log(`  Máy ở ${process.env.TZ}: ${pass} đạt, ${fail} không đạt`); process.exit(fail ? 1 : 0);
