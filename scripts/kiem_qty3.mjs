// Bộ thử logic Codex soát 70a3fe3..ae40cd8 lỗi 6 (20/12/2026): L.qty3 đổi mọi dạng số ô nhập chấp nhận về đúng 3 chữ số thập phân
// như cột numeric(12, 3) của máy chủ (nửa làm tròn ra xa số 0). Chạy: node scripts/kiem_qty3.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const C = [
  ["0.5005", 0.501], [".5005", 0.501], ["5.005e-1", 0.501], ["5005e-4", 0.501], ["+0.5005", 0.501], ["0.5005E0", 0.501],
  ["0.5004999", 0.5], ["1.0005", 1.001], ["2.4445", 2.445], ["2.4444", 2.444], ["10", 10], ["10.", 10], ["0", 0], ["0.0004", 0],
  ["0.0005", 0.001], ["1e3", 1000], ["1.5e-3", 0.002], ["1e-9", 0], ["  3.25  ", 3.25], ["-0.5005", -0.501], ["-0.0004", 0],
  [0.5005, 0.501], [1.0005, 1.001], [2.675, 2.675], [12345678.9995, 12345679], ["999999999.9995", 1000000000],
];
for (const [x, want] of C) { const got = L.qty3(x); ok(`qty3(${JSON.stringify(x)}) = ${want}`, got === want && !Object.is(got, -0), got); }
for (const x of ["", " ", ".", "e3", "abc", "1,5", "1.2.3", "--1", null, undefined, NaN, Infinity, "1e400"]) ok(`qty3(${JSON.stringify(x)}) = NaN`, Number.isNaN(L.qty3(x)), L.qty3(x));
// R03 (Codex soát ae40cd8..f9b676b): hàng theo miếng làm tròn số nguyên MỘT lần trên số nhập (không qua 3 chữ số trước).
for (const [x, want] of [["1.4999", 1], ["1.4995", 1], ["1.5", 2], ["2.4999", 2], ["2.5", 3], [".5", 1], ["0.4999", 0], ["1.49999999", 1], ["15e-1", 2], ["3", 3], ["0", 0], [1.4999, 1]])
  { const got = L.qtyWhole(x); ok(`qtyWhole(${JSON.stringify(x)}) = ${want}`, got === want, got); }
for (const x of ["", "abc", null]) ok(`qtyWhole(${JSON.stringify(x)}) = NaN`, Number.isNaN(L.qtyWhole(x)), L.qtyWhole(x));
// So với phép làm tròn của PostgreSQL round(x::numeric, 3) trên chuỗi thập phân ngẫu nhiên (tính tay bằng BigInt).
const ref = s => { const [a, b = ""] = s.split("."); const f = (b + "0000").slice(0, 4); let k = BigInt(a + f.slice(0, 3)); if (+f[3] >= 5) k += 1n; return Number(k) / 1000; };
let bad = 0;
for (let i = 0; i < 20000; i++) {
  const s = String(Math.floor(Math.random() * 1000)) + "." + String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
  // cùng giá trị viết dạng mũ: dời dấu chấm đến vị trí k của dãy chữ số, bù bằng số mũ (giá trị = dãy chữ số × 10^-6)
  const sh = s.replace(".", ""), k = 1 + Math.floor(Math.random() * sh.length);
  const exp = sh.slice(0, k) + "." + sh.slice(k) + "e" + (sh.length - k - 6);
  if (L.qty3(s) !== ref(s) || L.qty3(exp) !== ref(s)) { if (bad++ < 3) console.log("lệch", s, exp, L.qty3(s), L.qty3(exp), ref(s)); }
}
ok("20.000 số ngẫu nhiên (dạng thường và dạng mũ) khớp làm tròn của máy chủ", bad === 0, bad);
console.log(`Bộ thử L.qty3, L.qtyWhole: ${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
