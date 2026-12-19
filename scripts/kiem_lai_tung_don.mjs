// Bộ thử logic "Lãi lỗ từng đơn trong Báo cáo" (17/12/2026, chủ duyệt): lãi mỗi đơn trong Danh sách đơn, bộ lọc "Bán lỗ",
// khối "Lãi lỗ các đơn giao trong kỳ". Chỉ dữ liệu giả. Chạy: node scripts/kiem_lai_tung_don.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

const line = (id, sku, qty, price, cost) => ({ id, sku, unit: "kg", qty, price, amount: qty * price, cost: cost === null ? null : { cost } });
const base = (id, no, status, extra) => Object.assign({ id, no, status, deliveryOn: null, orderedOn: null, createdAt: null, cancelledAt: null,
  goods: 1000000, surcharge: 0, total: 1000000, shippingCost: null, expenses: [], lines: [line("l" + no, "SP01", 10, 100000, 80000)],
  adjustments: [], reversals: [], returned: [] }, extra || {});
// t1: đơn biếu (giả) chiết khấu 100%: 1 kg × 230.000 (vốn 170.000) + 1 kg × 170.000 (vốn 125.000), tiền hàng còn 0 → lỗ 295.000.
// t2: 10 kg × 100.000, vốn 80.000, cước HH86 chịu 30.000 → lãi 170.000.  t3: thiếu giá vốn → N/A, không coi là lỗ.
// t4: trả 2 kg đã duyệt → 800.000 − 640.000 = lãi 160.000.  t5: chờ giao (dù lỗ) không tính.  t6: đã giao tháng trước, lỗ.  t7: đã hủy.
// t8: đã giao, lỗ nhỏ vì chi phí phát sinh 250.000 → 1.000.000 − 800.000 − 250.000 = lỗ 50.000.
const D = { customers: [
  { id: "c1", orders: [
    base("t1", 1, "delivered", { deliveryOn: "2026-12-17", goods: 0, total: 0, lines: [line("l1a", "CM-3", 1, 230000, 170000), line("l1b", "CM-5", 1, 170000, 125000)] }),
    base("t2", 2, "delivered", { deliveryOn: "2026-12-16", shippingCost: 30000 }),
    base("t3", 3, "delivered", { deliveryOn: "2026-12-16", lines: [line("l3", "SP01", 10, 100000, null)] }),
  ] },
  { id: "c2", orders: [
    base("t4", 4, "delivered", { deliveryOn: "2026-12-15", adjustments: [{ id: "a4", lineId: "l4", sku: "SP01", price: 100000, qty: -2, goods: -200000, surcharge: 0, status: "approved" }] }),
    base("t5", 5, "confirmed", { deliveryOn: "2026-12-18", goods: 0 }),
    base("t6", 6, "delivered", { deliveryOn: "2026-11-30", goods: 0 }),
    base("t7", 7, "cancelled", { deliveryOn: "2026-12-10", cancelledAt: "2026-12-10T03:00:00Z", goods: 0 }),
    base("t8", 8, "delivered", { deliveryOn: "2026-12-17", expenses: [{ amount: 250000 }] }),
  ] },
] };
const F = "2026-12-14", T = "2026-12-20";
const all = r => r.days.flatMap(d => d.orders);
const nos = r => all(r).map(x => x.order.no).sort((a, b) => a - b);
const pr = (r, no) => (all(r).find(x => x.order.no === no) || {}).profit;

const del = L.orderList(D, F, T, "delivered");
ok("Đơn biếu chiết khấu 100% (#1): lỗ 295.000", pr(del, 1) === -295000, pr(del, 1));
ok("#2 lãi 170.000 (đã trừ cước HH86 chịu)", pr(del, 2) === 170000, pr(del, 2));
ok("#3 thiếu giá vốn: N/A (null), không phải 0", pr(del, 3) === null, pr(del, 3));
ok("#4 có trả hàng đã duyệt: lãi 160.000", pr(del, 4) === 160000, pr(del, 4));
ok("#8 chi phí phát sinh làm lỗ 50.000", pr(del, 8) === -50000, pr(del, 8));
ok("Lãi trong danh sách = đúng số \"Giá vốn & lãi\" của đơn", all(del).every(x => x.profit === L.orderProfit(D, x.order).profit));
ok("Bộ lọc Đã giao không đổi: 1,2,3,4,8", nos(del).join() === "1,2,3,4,8", nos(del));

const loss = L.orderList(D, F, T, "loss");
ok("Bộ lọc Bán lỗ: chỉ đơn đã giao lỗ trong kỳ (#1, #8); không lấy đơn chờ giao, đơn hủy, đơn ngoài kỳ, đơn thiếu giá vốn", nos(loss).join() === "1,8", nos(loss));
ok("Bộ lọc Bán lỗ được nhận (không về Đã giao)", loss.filter === "loss");
ok("Bán lỗ xếp theo ngày giao", loss.days.map(d => d.day).join() === "2026-12-17");
const allDec = L.orderList(D, "2026-12-01", "2026-12-31", "all");
ok("Bộ lọc Tất cả: có đơn chờ giao #5 và đơn hủy #7 trong danh sách", nos(allDec).includes(5) && nos(allDec).includes(7), nos(allDec));
ok("Bộ lọc Tất cả: đơn chờ giao #5 và đơn hủy #7 không có lãi (null), dù tiền hàng 0", pr(allDec, 5) === null && pr(allDec, 7) === null, [pr(allDec, 5), pr(allDec, 7)]);
ok("Bộ lọc Bán lỗ cả tháng 12: không lấy #5 (chờ giao), #7 (đã hủy)", !nos(L.orderList(D, "2026-12-01", "2026-12-31", "loss")).some(n => n === 5 || n === 7));
ok("Khối kỳ cả tháng 12: không đếm #5, #7 (5 đơn giao trong tháng)", L.periodOrderProfit(D, "2026-12-01", "2026-12-31").orders === 5);
// Đơn có tiền hàng mà không có dòng nào (dữ liệu bị cắt): N/A, không ra "lãi = toàn bộ tiền hàng".
const cut = { customers: [{ id: "c9", orders: [base("t9", 9, "delivered", { deliveryOn: "2026-12-17", goods: 200000, lines: [] })] }] };
ok("Đơn có tiền hàng mà không có dòng (bị cắt): lãi N/A, không phải +200.000", L.orderProfit(cut, cut.customers[0].orders[0]).profit === null);
ok("Đơn bị cắt: không lọt vào Bán lỗ, khối kỳ đếm là thiếu giá vốn", L.orderList(cut, F, T, "loss").count === 0 && L.periodOrderProfit(cut, F, T).missing === 1);

const p = L.periodOrderProfit(D, F, T);
ok("Khối kỳ: cộng lãi các đơn đủ giá vốn = −295.000 + 170.000 + 160.000 − 50.000 = −15.000", p.total === -15000, p);
ok("Khối kỳ: 5 đơn giao, 2 đơn lỗ, tổng lỗ 345.000, 1 đơn thiếu giá vốn", p.orders === 5 && p.lossN === 2 && p.loss === 345000 && p.missing === 1, p);
const w = L.periodOrderProfit(D, "2026-12-17", "2026-12-17");
ok("Khối kỳ một ngày (17/12): 2 đơn, lỗ 345.000", w.orders === 2 && w.total === -345000 && w.lossN === 2, w);
const e = L.periodOrderProfit(D, "2026-10-01", "2026-10-31");
ok("Kỳ không có đơn: số 0", e.orders === 0 && e.total === 0 && e.lossN === 0 && e.missing === 0, e);

// Người không tải giá vốn (bán hàng): không đơn nào thành lỗ, mọi đơn là thiếu giá vốn.
const noCost = { customers: D.customers.map(c => ({ id: c.id, orders: c.orders.map(o => Object.assign({}, o, { lines: o.lines.map(l => Object.assign({}, l, { cost: undefined })) })) })) };
ok("Không có giá vốn: bộ lọc Bán lỗ rỗng", L.orderList(noCost, F, T, "loss").count === 0);
const pn = L.periodOrderProfit(noCost, F, T);
ok("Không có giá vốn: khối kỳ không có lỗ, 5 đơn thiếu giá vốn", pn.lossN === 0 && pn.missing === 5 && pn.total === 0, pn);
ok("Mọi đơn trong kỳ đều thiếu giá vốn: số đơn thiếu = số đơn giao (app ghi \"Chưa đủ giá vốn để xác định\")", pn.orders === 5 && pn.missing === pn.orders, pn);
ok("Danh sách bộ lọc có \"loss\" ở cuối, các bộ lọc cũ giữ thứ tự", L.ORDER_FILTERS.join() === "delivered,pending,cancelled,changed,all,loss");

console.log(`Lãi lỗ từng đơn (logic): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
