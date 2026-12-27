// Bộ thử logic: đơn khách đã trả lại hết hàng không tính vào "số đơn" ở Báo cáo (27/12/2026, chủ chọn "Bỏ ra").
// Đơn vẫn nằm trong danh sách; tiền, kg, cước, lãi không đổi. Chỉ dữ liệu giả. Chạy: node scripts/kiem_don_tra_het.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const ln = (id, qty, price, sku = "SP01", unit = "kg") => ({ id, sku, unit, qty, price, amount: qty * price, cost: { cost: 60000 } });
const adj = (id, lineId, qty, goods, x) => Object.assign({ id, lineId, cost: { cost: 60000 }, sku: "SP01", kind: "return", price: 100000, qty, goods, surcharge: 0, status: "approved", at: "2026-12-0" + (id % 9 + 1) + "T03:00:00Z" }, x || {});
const don = (no, x) => Object.assign({ id: "d" + no, no, status: "delivered", deliveryOn: "2026-12-05", orderedOn: null, createdAt: null, cancelledAt: null, shippingCost: 0,
  goods: 1000000, surcharge: 0, total: 1000000, lines: [ln("l" + no, 10, 100000)], adjustments: [], reversals: [], returned: [], expenses: [] }, x || {});
const het = (no, x) => don(no, Object.assign({ adjustments: [adj(no * 10, "l" + no, -10, -1000000)] }, x || {}));
const D = o => ({ customers: [{ id: "c1", orders: o }] }), F = "2026-12-01", T = "2026-12-31";
const R = o => L.report(D(o), F, T), S = (o, f) => L.orderList(D(o), F, T, f || "delivered"), muc = r => r.days.flatMap(d => d.orders), so = r => muc(r).map(x => x.order.no).sort((a, b) => a - b).join();

ok("Không trả hàng: đếm", R([don(1)]).orders === 1 && S([don(1)]).count === 1);
const mot = don(2, { adjustments: [adj(1, "l2", -9.999, -999900)] });
ok("Trả một phần (còn 0,001 kg): vẫn đếm", R([mot]).orders === 1 && R([mot]).returnedAll === 0 && S([mot]).count === 1, R([mot]).orders);
ok("Trả hết một lần: không đếm, có ghi số đơn trả hết", R([het(3)]).orders === 0 && R([het(3)]).returnedAll === 1 && S([het(3)]).count === 0, [R([het(3)]).orders, S([het(3)]).count]);
const nhieu = don(4, { adjustments: [adj(1, "l4", -3.3, -330000), adj(2, "l4", -6.7, -670000)] });
ok("Trả hết qua nhiều lần: không đếm", R([nhieu]).orders === 0 && S([nhieu]).count === 0);
ok("Trả hết nhưng lần trả còn chờ duyệt: vẫn đếm", R([het(5, { adjustments: [adj(1, "l5", -10, -1000000, { status: "pending" })] })]).orders === 1);
const hai = don(6, { goods: 1500000, lines: [ln("l6", 10, 100000), ln("m6", 5, 100000, "SP02")], adjustments: [adj(1, "l6", -10, -1000000)] });
ok("Đơn hai dòng, trả hết một dòng: vẫn đếm", R([hai]).orders === 1 && S([hai]).count === 1);
const hop = don(7, { goods: 300000, lines: [ln("l7", 3, 100000, "SP09", "piece")] });
ok("Đơn chỉ có hàng theo hộp (0 kg): vẫn đếm", R([hop]).orders === 1 && S([hop]).count === 1);
ok("Đơn biếu 0 đồng: vẫn đếm", R([don(8, { goods: 0, discount: 1000000 })]).orders === 1);
const nham = don(9, { adjustments: [adj(1, "l9", -10, -1000000), adj(2, "l9", 10, 900000, { sku: "SP02", kind: "wrong_item", price: 90000 })] });
ok("Giao nhầm, ghi sang hàng khác: vẫn đếm", R([nham]).orders === 1 && S([nham]).count === 1);
ok("Đơn không có dòng nào (dữ liệu bị cắt): vẫn đếm như cũ, không coi là trả hết", R([don(10, { lines: [] })]).orders === 1 && S([don(10, { lines: [] })]).count === 1);

// Cả kỳ: hai đơn thường, một đơn trả một phần, một đơn trả hết có cước HH86 chịu; thêm đơn chờ giao và đơn hủy.
const ky = [don(11), don(12, { deliveryOn: "2026-12-06" }), mot, het(13, { shippingCost: 40000 }), don(14, { status: "confirmed" }), don(15, { status: "cancelled", cancelledAt: "2026-12-05T03:00:00Z" })];
const r = R(ky), s = S(ky), tat = S(ky, "all"), doi = S(ky, "changed"), lo = S(ky, "loss");
ok("Cả kỳ: 3 đơn, 1 đơn trả hết", r.orders === 3 && r.returnedAll === 1, [r.orders, r.returnedAll]);
ok("Cả kỳ: kg, tiền hàng, cước, số đơn có cước không đổi", r.kg === 20.001 && r.goods === 2000100 && r.shipping === 40000 && r.shippingOrders === 1, r);
ok("Đơn trả hết vẫn nằm trong danh sách Đã giao, Có điều chỉnh, Tất cả, Bán lỗ", so(s) === "2,11,12,13" && so(doi) === "2,13" && so(tat) === "2,11,12,13,14,15" && so(lo) === "13", [so(s), so(doi), so(tat), so(lo)]);
ok("Đơn trả hết được đánh dấu, đơn khác không", muc(tat).every(x => !!x.returnedAll === (x.order.no === 13)));
ok("Số đơn của danh sách: Đã giao khớp Báo cáo; Tất cả đếm cả chờ giao và hủy, bỏ đơn trả hết", s.count === r.orders && s.returnedAll === 1 && tat.count === 5, [s.count, tat.count]);
const n = s.days.find(d => d.day === "2026-12-05"); ok("Ngày 05/12: kg và tiền hàng gồm đủ các đơn", n.kg === 10.001 && n.goods === 1000100, n);
ok("Lãi lỗ kỳ không đổi: vẫn gồm cước của đơn trả hết", (p => p.orders === 4 && p.lossN === 1 && p.loss === 40000)(L.periodOrderProfit(D(ky), F, T)), L.periodOrderProfit(D(ky), F, T));
ok("Đơn đã hủy, trả hết hàng: không phải đơn đã giao nên không đánh dấu", muc(S([het(16, { status: "cancelled", cancelledAt: "2026-12-05T03:00:00Z" })], "cancelled")).every(x => !x.returnedAll));

console.log(`${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
