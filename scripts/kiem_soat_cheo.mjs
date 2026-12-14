// Bộ thử logic soát chéo (14/12/2026): các lỗi người soát báo ở phía app. Chỉ dữ liệu giả.
// Chạy: node scripts/kiem_soat_cheo.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

// Mục 9: tiền = số lượng × đơn giá, làm tròn như máy chủ (Postgres round: nửa lên, xa số 0), tính bằng số nguyên.
ok("9.01 0,009 kg × 1.500 = 14 (máy chủ 13,5 → 14)", L.lineAmount(0.009, 1500) === 14, L.lineAmount(0.009, 1500));
ok("9.02 −0,009 kg × 1.500 = −14 (đối xứng)", L.lineAmount(-0.009, 1500) === -14, L.lineAmount(-0.009, 1500));
ok("9.03 1,005 kg × 1.000 = 1.005", L.lineAmount(1.005, 1000) === 1005, L.lineAmount(1.005, 1000));
ok("9.04 2,345 kg × 333 = 781 (780,885)", L.lineAmount(2.345, 333) === 781, L.lineAmount(2.345, 333));
ok("9.05 0,001 kg × 500 = 1 (0,5 → 1)", L.lineAmount(0.001, 500) === 1, L.lineAmount(0.001, 500));
ok("9.06 Số lớn: 999,999 kg × 999.999 = 999.998.000 (999.998.000,001)", L.lineAmount(999.999, 999999) === 999998000, L.lineAmount(999.999, 999999));
let worst = 0;
for (let g = 1; g <= 3000; g++) for (const p of [1500, 2500, 333, 999, 12345]) {
  const q = g / 1000, want = Math.sign(g * p) * Math.floor((Math.abs(g * p) + 500) / 1000);
  if (L.lineAmount(q, p) !== want) worst++;
}
ok("9.07 15.000 cặp số lượng (0,001–3 kg) × giá: khớp phép tính số nguyên", worst === 0, worst);

// Mục 4: app hiện đơn có chiết khấu sau khi trả hàng (máy chủ đã chia chiết khấu vào tiền giảm).
const o = { goods: 900000, surcharge: 40500, discount: 100000,
  lines: [{ id: "l1", sku: "SP01", unit: "kg", qty: 10, price: 100000, amount: 1000000 }],
  adjustments: [{ lineId: "l1", sku: "SP01", price: 100000, qty: -4, goods: -360000, surcharge: -16200, status: "approved", kind: "return" }] };
let ef = L.effectiveLines(o);
ok("4.10 Trả 4 kg: dòng còn 6 kg, 600.000 (theo giá dòng)", ef.rows.length === 1 && ef.rows[0].qty === 6 && ef.rows[0].amount === 600000, ef.rows);
ok("4.11 Chiết khấu còn 60.000, tiền hàng 540.000, thu thêm 24.300, tổng 564.300", ef.discount === 60000 && ef.goods === 540000 && ef.surcharge === 24300 && ef.total === 564300, ef);
ok("4.12 Tiền gộp = tiền hàng + chiết khấu = tổng các dòng", ef.goods + ef.discount === ef.rows.reduce((s, r) => s + r.amount, 0));
o.adjustments.push({ lineId: "l1", sku: "SP01", price: 100000, qty: -6, goods: -540000, surcharge: -24300, status: "approved", kind: "return" });
ef = L.effectiveLines(o);
ok("4.13 Trả hết: không còn dòng, chiết khấu 0, tổng 0", ef.rows.length === 0 && ef.discount === 0 && ef.total === 0, ef);
ok("4.14 Đơn không chiết khấu: chiết khấu 0", L.effectiveLines({ goods: 100, surcharge: 0, lines: [], adjustments: [] }).discount === 0);

console.log(`Soát chéo (logic): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
