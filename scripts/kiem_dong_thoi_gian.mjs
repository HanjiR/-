// Bộ thử logic thẻ "Dòng thời gian" (Bước 3b Phần 2, 11/12/2026): gom việc của một khách theo ngày, mới nhất trước.
// Chỉ dữ liệu giả. Chạy: node scripts/kiem_dong_thoi_gian.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

const o1 = { id: "o1", no: 1, status: "delivered", createdAt: "2026-12-01T01:00:00Z", deliveredAt: "2026-12-02T03:00:00Z",
  reversals: [], shippings: [{ id: "s1", at: "2026-12-05T02:00:00Z" }], returned: [{ id: "g1", at: "2026-12-05T03:00:00Z" }],
  adjustments: [{ id: "a1", lineId: "l1", kind: "return", at: "2026-12-05T01:00:00Z", goods: -1, surcharge: 0, status: "approved" }] };
// Đơn hủy qua Hủy việc giao: không thêm dòng "Hủy đơn" riêng (đã có dòng Hủy việc giao).
const o2 = { id: "o2", no: 2, status: "cancelled", createdAt: "2026-12-03T01:00:00Z", deliveredAt: null, cancelledAt: "2026-12-04T05:00:00Z",
  reversals: [{ id: "r2", kind: "cancel_order", status: "approved", at: "2026-12-04T05:00:00Z" }], shippings: [], returned: [], adjustments: [] };
// Đơn hủy thẳng, có xin hủy trước đó (đã hủy rồi thì không hiện "xin hủy" nữa).
const o3 = { id: "o3", no: 3, status: "cancelled", createdAt: "2026-12-03T02:00:00Z", cancelRequestedAt: "2026-12-03T03:00:00Z", cancelledAt: "2026-12-03T04:00:00Z",
  reversals: [], shippings: [], returned: [], adjustments: [] };
// 23:30 giờ Việt Nam ngày 06/12 = 16:30 UTC: phải vào ngày 06/12.
const o4 = { id: "o4", no: 4, status: "confirmed", createdAt: "2026-12-06T16:30:00Z", cancelRequestedAt: "2026-12-06T16:40:00Z", reversals: [], shippings: [], returned: [], adjustments: [] };
const c = { id: "c1", orders: [o1, o2, o3, o4], payments: [
  { release: true, at: "2026-12-05T01:00:01Z", date: "2026-12-05", amount: 5, orderNo: 1 },
  { refund: true, at: "2026-12-07T01:00:00Z", date: "2026-12-07", amount: 5, status: "approved" },
  { date: "2026-12-02", amount: 9, status: "confirmed" } ] };
const D = {
  payments: [{ id: "p1", customer_id: "c1", paid_on: "2026-12-02", created_at: "2026-12-04T01:00:00Z", amount: 9, order_id: "o1" },
    { id: "p9", customer_id: "c9", paid_on: "2026-12-02", created_at: "2026-12-02T01:00:00Z", amount: 1 }],
  depositUses: [{ id: "u1", customer_id: "c1", order_id: "o1", created_at: "2026-12-02T05:00:00Z", amount: 3, status: "pending" }],
  contacts: [{ id: "k1", customer_id: "c1", contacted_at: "2026-12-07T09:00:00Z" }, { id: "k9", customer_id: "c9", contacted_at: "2026-12-07T09:00:00Z" }],
  balanceChecks: [{ id: "b1", customer_id: "c1", created_at: "2026-12-07T10:00:00Z" }],
};
const ev = L.customerEvents(D, c);
const types = ev.map(e => e.type + ":" + e.date);
ok("chỉ việc của khách này", !ev.some(e => (e.p && e.p.customer_id === "c9") || (e.x && e.x.customer_id === "c9")), types);
ok("mới nhất trước", ev.every((e, i) => i === 0 || ev[i - 1].date > e.date || (ev[i - 1].date === e.date && ev[i - 1].at >= e.at)), types);
ok("ngày theo giờ Việt Nam (23:30 vào đúng ngày)", ev.some(e => e.type === "order" && e.o.no === 4 && e.date === "2026-12-06"), types);
ok("khoản thu theo ngày trả tiền, không theo ngày ghi", ev.find(e => e.type === "payment").date === "2026-12-02");
ok("khoản thu ghi số đơn", ev.find(e => e.type === "payment").orderNo === 1);
ok("không lấy dòng trả tiền trùng từ lịch sử trả tiền", ev.filter(e => e.type === "payment").length === 1);
ok("đủ loại việc", ["order", "delivered", "adjustment", "shipping", "returned", "reversal", "cancelled", "cancelRequest", "payment", "release", "refund", "depositUse", "contact", "balanceCheck"]
  .every(k => ev.some(e => e.type === k)), types);
ok("đơn hủy qua Hủy việc giao: không thêm dòng Hủy đơn", !ev.some(e => e.type === "cancelled" && e.o.no === 2));
ok("đơn hủy thẳng có dòng Hủy đơn", ev.some(e => e.type === "cancelled" && e.o.no === 3));
ok("đã hủy thì không hiện xin hủy", !ev.some(e => e.type === "cancelRequest" && e.o.no === 3));
ok("đang xin hủy thì hiện", ev.some(e => e.type === "cancelRequest" && e.o.no === 4));
const ord5 = ev.filter(e => e.date === "2026-12-05").map(e => e.type);
ok("trong ngày xếp theo giờ, mới trước", JSON.stringify(ord5) === JSON.stringify(["returned", "shipping", "release", "adjustment"]), ord5);
const tl = L.timelineDays(ev, 5);
ok("gom theo ngày, chỉ lấy n việc", tl.total === ev.length && tl.days.reduce((x, d) => x + d.items.length, 0) === 5 && tl.days[0].date === "2026-12-07", tl.days.map(d => d.date));
ok("ngày không lặp", new Set(tl.days.map(d => d.date)).size === tl.days.length);
ok("khách chưa có việc", L.customerEvents({}, { id: "c0", orders: [], payments: [] }).length === 0);
console.log(`Bộ thử Dòng thời gian: ${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
