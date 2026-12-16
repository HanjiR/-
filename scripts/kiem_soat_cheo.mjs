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

// Mục 11: "đã trả ngay" với tổng phải trả 0: không gửi khoản thu (máy chủ không nhận khoản thu 0 đ).
const pn = typeof L.paidNowAmount === "function" ? L.paidNowAmount : (pa, g) => (pa === null ? g : pa);
ok("11.01 Tổng 0, để mặc định (bằng tổng đơn): số gửi = 0 → bỏ qua", pn(null, 0) === 0, pn(null, 0));
ok("11.02 App có hàm quyết định có gửi khoản thu không", typeof L.paidNowAmount === "function");
ok("11.03 Tổng 500.000, để mặc định: gửi 500.000", pn(null, 500000) === 500000);
ok("11.04 Khách đưa 300.000: gửi 300.000", pn(300000, 500000) === 300000);
ok("11.05 Tổng âm hay số lạ: không gửi", pn(null, -5) === 0 && pn(null, NaN) === 0);

// Mục 6, 7: quá hạn trả tính theo ngày giao và ngày người bán ghi.
ok("6.10 Giao 01/12, ghi 15/12 (14 ngày): chưa quá hạn", !L.isLateAdjustment("return", "2026-12-01", "2026-12-15", 14));
ok("6.11 Giao 01/12, ghi 16/12: quá hạn", L.isLateAdjustment("return", "2026-12-01", "2026-12-16", 14));
ok("7.10 Ngày dùng để xét hạn lúc duyệt = ngày ghi (theo giờ Việt Nam), không phải hôm duyệt", typeof L.lateCheckDate === "function"
  && L.lateCheckDate("2026-12-12T16:30:00Z", "2026-12-20") === "2026-12-12" && L.lateCheckDate(null, "2026-12-20") === "2026-12-20");

// Mục 15: báo cáo "Đơn hủy và hoàn" tính cước chiều đi của lần giao bị "Đưa về chưa giao" (theo ngày duyệt), như số liệu tháng.
const D15 = { shippings: [], customers: [{ id: "c1", orders: [Object.assign({ id: "o5", no: 5, status: "delivered", deliveryOn: "2026-11-20", deliveredAt: "2026-11-20T03:00:00Z",
  goods: 1000000, surcharge: 0, total: 1000000, discount: 0, shippingCost: 40000, lines: [], adjustments: [], returned: [], shippings: [], expenses: [],
  reversals: [{ id: "r5", kind: "undo_delivery", status: "approved", reasonCode: "changed_mind", reason: "", oldAmount: 1000000, oldShip: 30000,
    at: "2026-11-16T03:00:00Z", decidedAt: "2026-11-16T03:10:00Z" }] })] }] };
const r15 = L.cancelReturnReport(D15, "2026-11-01", "2026-11-30");
const e15 = r15.events.find(e => e.type === "undo_delivery");
ok("15.20 Lần đưa về chưa giao: cước mất 30.000 (cước lần giao lại 40.000 nằm ở đơn)", e15 && e15.lostShip === 30000 && e15.cost === 30000, e15 && { lostShip: e15.lostShip, cost: e15.cost });
ok("15.21 Tổng chi phí đơn hủy và lần giao bị đưa về = 30.000", r15.totals.cancelledCost === 30000, r15.totals.cancelledCost);

// Codex soát cdb5910–291cabc mục 3 (16/12/2026): phiếu có chiết khấu, đổi giá rồi trả hết không được hiện chiết khấu âm;
// dòng số lượng 0 không hiện tiền. Số tiền của điều chỉnh là số máy chủ tính (giá trị còn lại của dòng).
const chk = (tag, o, want) => {
  const e = L.effectiveLines(o), sum = e.rows.reduce((x, r) => x + r.amount, 0);
  ok(`${tag} tổng dòng − chiết khấu = tiền hàng`, sum - e.discount === e.goods, { sum, discount: e.discount, goods: e.goods });
  ok(`${tag} chiết khấu không âm`, e.discount >= 0, e.discount);
  ok(`${tag} không có dòng số lượng 0 mà còn tiền`, !e.rows.some(r => r.qty === 0 && r.amount !== 0), e.rows);
  if (want) ok(`${tag} ${want.name}`, want.f(e), e);
};
const adj = (kind, qty, price, goods, extra) => Object.assign({ lineId: "l1", sku: "SP01", kind, qty, price, goods, surcharge: 0, status: "approved" }, extra || {});
// 1 kg × 100.000, chiết khấu 10.000, giảm giá 30.000, trả hết (máy chủ: −60.000).
chk("C3.A", { goods: 90000, surcharge: 0, discount: 10000, lines: [{ id: "l1", sku: "SP01", unit: "kg", qty: 1, price: 100000, amount: 100000 }],
  adjustments: [adj("price_change", 0, 100000, -30000), adj("return", -1, 100000, -60000)] },
  { name: "chiết khấu 0, tiền hàng 0, không còn dòng", f: e => e.discount === 0 && e.goods === 0 && e.rows.length === 0 });
// 2 kg × 100.000, chiết khấu 20.000, giảm giá 40.000, trả 1 kg (máy chủ: −70.000): còn 1 kg 80.000, chiết khấu 10.000.
chk("C3.B", { goods: 180000, surcharge: 0, discount: 20000, lines: [{ id: "l1", sku: "SP01", unit: "kg", qty: 2, price: 100000, amount: 200000 }],
  adjustments: [adj("price_change", 0, 100000, -40000), adj("return", -1, 100000, -70000)] },
  { name: "còn 1 kg 80.000, chiết khấu 10.000, tiền hàng 70.000", f: e => e.rows.length === 1 && e.rows[0].qty === 1 && e.rows[0].amount === 80000 && e.discount === 10000 && e.goods === 70000 });
// Không chiết khấu (mục 1): 2 kg × 80.000, Sửa ghi sai thành 100.000, giảm 40.000 (máy chủ ghi ở mức giá còn hàng 100.000), trả hết (−160.000).
chk("C3.C", { goods: 160000, surcharge: 0, discount: 0, lines: [{ id: "l1", sku: "SP01", unit: "kg", qty: 2, price: 80000, amount: 160000 }],
  adjustments: [adj("entry_fix", -2, 80000, -160000), adj("entry_fix", 2, 100000, 200000), adj("price_change", 0, 100000, -40000), adj("return", -2, 100000, -160000)] },
  { name: "tiền hàng 0, không còn dòng", f: e => e.goods === 0 && e.rows.length === 0 });
// Không chiết khấu, dòng hai mức giá: 2 kg × 80.000, Sửa ghi sai 1 kg thành 45.000, trả 1 kg ghi giá 80.000.
// Từ Codex 609e71c mục 1: mỗi mức giá giữ giá trị riêng, máy chủ ghi −80.000; còn 1 kg × 45.000.
chk("C3.D", { goods: 160000, surcharge: 0, discount: 0, lines: [{ id: "l1", sku: "SP01", unit: "kg", qty: 2, price: 80000, amount: 160000 }],
  adjustments: [adj("entry_fix", -1, 80000, -80000), adj("entry_fix", 1, 45000, 45000), adj("return", -1, 80000, -80000)] },
  { name: "còn 1 kg, 45.000, chiết khấu 0", f: e => e.rows.length === 1 && e.rows[0].qty === 1 && e.rows[0].amount === 45000 && e.discount === 0 });

// Bộ thử ngẫu nhiên 16/12: 3 cái × 33.333 giảm giá 99.999 (giá trị 0), Sửa ghi sai thêm 1 cái 80.000, trả 1 cái ở mức 33.333
// (từ Codex 609e71c mục 1: mức giá đó còn giá trị 0, máy chủ ghi 0).
chk("C3.E", { goods: 99999, surcharge: 0, discount: 0, lines: [{ id: "l1", sku: "SP01", unit: "piece", qty: 3, price: 33333, amount: 99999 }],
  adjustments: [adj("price_change", 0, 33333, -99999), adj("entry_fix", 1, 80000, 80000), adj("return", -1, 33333, 0)] },
  { name: "không dòng âm: 2 cái × 33.333 còn 0 và 1 cái 80.000", f: e => e.rows.every(r => r.amount >= 0) && e.goods === 80000 && e.rows.reduce((x, r) => x + r.amount, 0) === 80000 });

console.log(`Soát chéo (logic): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
