// Bộ thử logic "Danh sách đơn" (Bước 3c phần A, 14/12/2026): lọc đơn theo trạng thái và kỳ, ngày xếp của từng loại đơn.
// Chỉ dữ liệu giả. Chạy: node scripts/kiem_danh_sach_don.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

const line = (id, qty, price) => ({ id, sku: "SP01", unit: "kg", qty, price, amount: qty * price });
const base = (id, no, status, extra) => Object.assign({ id, no, status, deliveryOn: null, orderedOn: null, createdAt: null, cancelledAt: null,
  goods: 1000000, surcharge: 0, total: 1000000, lines: [line("l" + no, 10, 100000)], adjustments: [], reversals: [], returned: [] }, extra || {});
// d1: đã giao 05/12, không sửa. d2: đã giao 06/12, có trả hàng 2 kg đã duyệt. p1: chờ giao, hẹn 20/12. p2: chờ giao, chưa hẹn ngày, đặt 08/12.
// p3: đã đưa về chưa giao (Hủy việc giao), hẹn 09/12. x1: hủy lúc 23:30 ngày 10/12 giờ VN (16:30 UTC). x2: hủy, không có giờ hủy, ngày hẹn 11/12.
// g1: đã giao 30/11 (ngoài kỳ), có hàng hoàn về ngày 03/12.
const D = { customers: [
  { id: "c1", orders: [
    base("d1", 1, "delivered", { deliveryOn: "2026-12-05" }),
    base("d2", 2, "delivered", { deliveryOn: "2026-12-06", adjustments: [{ id: "a2", lineId: "l2", sku: "SP01", price: 100000, qty: -2, goods: -200000, surcharge: 0, status: "approved" }] }),
    base("p1", 3, "confirmed", { deliveryOn: "2026-12-20" }),
  ] },
  { id: "c2", orders: [
    base("p2", 4, "confirmed", { orderedOn: "2026-12-08" }),
    base("p3", 5, "confirmed", { deliveryOn: "2026-12-09", undone: true, reversals: [{ id: "r5", kind: "undo_delivery", status: "approved" }] }),
    base("x1", 6, "cancelled", { deliveryOn: "2026-12-01", cancelledAt: "2026-12-10T16:30:00Z" }),
    base("x2", 7, "cancelled", { deliveryOn: "2026-12-11" }),
    base("g1", 8, "delivered", { deliveryOn: "2026-11-30", returned: [{ id: "g", voidedAt: null }] }),
  ] },
] };
const nos = r => r.days.flatMap(d => d.orders.map(x => x.order.no)).sort((a, b) => a - b);
const dayOf = (r, no) => (r.days.find(d => d.orders.some(x => x.order.no === no)) || {}).day;
const F = "2026-12-01", T = "2026-12-31";

const del = L.orderList(D, F, T, "delivered");
ok("Đã giao (mặc định): chỉ đơn đã giao trong kỳ, như khối cũ", nos(del).join() === "1,2", nos(del));
ok("Bộ lọc lạ thì về Đã giao", L.orderList(D, F, T, "xyz").filter === "delivered" && nos(L.orderList(D, F, T, "xyz")).join() === "1,2");
ok("Đã giao: số đã gồm trả hàng đã duyệt (8 kg, 800.000)", (() => { const x = del.days.flatMap(d => d.orders).find(x => x.order.no === 2); return x.kg === 8 && x.goods === 800000 && x.adjusted; })());
ok("Ngày mới nhất trước", del.days.map(d => d.day).join() === "2026-12-06,2026-12-05");
const pend = L.orderList(D, F, T, "pending");
ok("Chờ giao: đơn chưa giao, chưa hủy (kể cả đơn đưa về chưa giao)", nos(pend).join() === "3,4,5", nos(pend));
ok("Chờ giao: xếp theo ngày hẹn giao", dayOf(pend, 3) === "2026-12-20" && dayOf(pend, 5) === "2026-12-09");
ok("Chờ giao chưa hẹn ngày: xếp theo ngày đặt", dayOf(pend, 4) === "2026-12-08");
ok("Chờ giao: đánh dấu loại pending", pend.days.every(d => d.orders.every(x => x.kind === "pending")));
const can = L.orderList(D, F, T, "cancelled");
ok("Đã hủy: đủ 2 đơn", nos(can).join() === "6,7", nos(can));
ok("Đã hủy: xếp theo ngày hủy giờ Việt Nam (23:30 ngày 10/12)", dayOf(can, 6) === "2026-12-10");
ok("Đã hủy không có giờ hủy: lấy ngày hẹn giao", dayOf(can, 7) === "2026-12-11");
ok("Đơn hủy tính theo ngày hủy, không theo ngày hẹn giao (hẹn 01/12, hủy 10/12; kỳ 01/12–05/12 không có)",
  !nos(L.orderList(D, "2026-12-01", "2026-12-05", "cancelled")).includes(6));
const chg = L.orderList(D, F, T, "changed");
ok("Có điều chỉnh, trả hàng: đơn có điều chỉnh, Hủy việc giao, hàng hoàn về (trong kỳ)", nos(chg).join() === "2,5", nos(chg));
ok("Đơn có hàng hoàn về nhưng giao ngoài kỳ thì không vào kỳ này", !nos(chg).includes(8) && nos(L.orderList(D, "2026-11-01", "2026-11-30", "changed")).join() === "8");
const all = L.orderList(D, F, T, "all");
ok("Tất cả: đủ 7 đơn trong kỳ", nos(all).join() === "1,2,3,4,5,6,7" && all.count === 7, nos(all));
ok("Tất cả: mỗi đơn đúng một lần", all.days.flatMap(d => d.orders).length === 7);
ok("Kỳ ngày: chỉ đúng ngày đó", nos(L.orderList(D, "2026-12-09", "2026-12-09", "all")).join() === "5");
ok("Có đủ 6 bộ lọc theo đúng thứ tự (thêm \"loss\" ở cuối, 17/12/2026)", L.ORDER_FILTERS.join() === "delivered,pending,cancelled,changed,all,loss");

// Ô tìm: số đơn, mã khách, tên khách. Hai khách trùng tên phân biệt bằng mã khách.
const o203 = { no: 203 }, o2030 = { no: 2030 }, k1 = { name: "Nhà hàng Biển Xanh", code: "KH-0001" }, k2 = { name: "Nhà hàng Biển Xanh", code: "KH-0002" };
ok("Tìm \"203\": đúng đơn #203", L.orderMatches(o203, k1, "203") && !L.orderMatches(o2030, k1, "203"));
ok("Tìm \"#203\" và \"# 203\": đúng đơn #203", L.orderMatches(o203, k1, "#203") && L.orderMatches(o203, k1, "# 203") && !L.orderMatches(o2030, k1, "#203"));
ok("Tìm số không khớp số đơn thì không lấy theo mã khách (\"0001\" là đơn số 1)", !L.orderMatches(o203, k1, "0001") && L.orderMatches({ no: 1 }, k2, "0001"));
ok("Tìm mã khách: \"KH-0001\", \"kh0001\", \"kh 0001\" chỉ ra khách KH-0001", ["KH-0001", "kh0001", "kh 0001"].every(q => L.orderMatches(o203, k1, q) && !L.orderMatches(o203, k2, q)));
ok("Tìm tên không dấu vẫn ra (cả hai khách trùng tên)", L.orderMatches(o203, k1, "bien xanh") && L.orderMatches(o203, k2, "biển xanh"));
ok("Ô trống thì lấy hết", L.orderMatches(o203, k1, "") && L.orderMatches(o203, k1, "   "));
ok("Không khớp gì thì không lấy", !L.orderMatches(o203, k1, "lẩu dê") && !L.orderMatches(o203, k1, "-"));

// Bổ sung 14/12/2026: tìm theo ngày; số đơn và ngày tìm trong mọi kỳ.
const od = { no: 64, orderedOn: "2026-12-12", deliveryOn: "2026-12-14", cancelledAt: "2026-12-14T17:30:00Z" }; // hủy 00:30 ngày 15/12 giờ VN
ok("\"64\" và \"#64\" là số đơn", L.parseQuery("64").kind === "number" && L.parseQuery("#64").no === 64);
ok("Ngày \"14/12\", \"14/12/2026\", \"14-12-26\", \"2026-12-14\" đều là ngày 14/12", ["14/12", "14/12/2026", "14-12-26", "2026-12-14", "14.12.2026"].every(q => { const p = L.parseQuery(q); return p.kind === "date" && p.d === 14 && p.m === 12; }));
ok("Ngày sai (32/12, 14/13) không hiểu là ngày", L.parseQuery("32/12").kind === "text" && L.parseQuery("14/13").kind === "text");
ok("Tìm ngày khớp ngày đặt, ngày giao, ngày hủy (giờ VN)", ["12/12", "14/12", "15/12/2026"].every(q => L.orderMatches(od, k1, q)) && !L.orderMatches(od, k1, "13/12"));
ok("Ngày có năm khác thì không khớp", !L.orderMatches(od, k1, "14/12/2025") && L.orderMatches(od, k1, "14/12/2026"));
ok("Số đơn và ngày tìm trong mọi kỳ; tên khách thì không", L.wideQuery("#64") && L.wideQuery("14/12") && !L.wideQuery("bien xanh") && !L.wideQuery(""));

console.log(`Bộ thử Danh sách đơn: ${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
