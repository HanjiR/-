// Bộ thử logic thứ tự lần liên hệ (24/12/2026): Lịch sử trao đổi và màn Hôm nay xếp theo thời gian thật, không so chữ (quy tắc A7).
// Chỉ dữ liệu giả. Chạy: node scripts/kiem_gio_lien_he.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url), path = require("path");
require(path.resolve(process.env.HH86_APP || new URL("../app", import.meta.url).pathname, "js/logic.js"));
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const lh = (id, cid, contacted_at, x) => Object.assign({ id, customer_id: cid, contacted_at, task_group: "care", action: "response", call_back_on: null, promised_pay_on: null, outcome: null }, x);
// Mỗi cặp: lần cũ, lần mới. So chữ thì cả hai cặp đều ra ngược.
const CAP = [["có và không có phần lẻ giây", "2026-12-23T07:00:00+00:00", "2026-12-23T07:00:00.250000+00:00"], ["khác múi giờ", "2026-12-23T08:00:00+07:00", "2026-12-23T02:30:00+00:00"], ["giờ thường", "2026-12-22T01:00:00+00:00", "2026-12-23T01:00:00+00:00"]];
const D = { today: "2026-12-24", customers: CAP.map((_, i) => ({ id: "k" + i, name: "Mẫu " + i, status: "prospect", debt: 0, debtDue: null })).concat([0, 1].map(i => ({ id: "n" + i, name: "Mẫu Nợ " + i, status: "prospect", debt: 100000, debtDue: "2026-12-20" }))) };
for (const dao of [false, true]) {
  const C = CAP.flatMap(([, cu, moi], i) => [lh("cu" + i, "k" + i, cu, { call_back_on: "2026-12-24" }), lh("moi" + i, "k" + i, moi, { call_back_on: "2026-12-30" })])
    .concat([0, 1].flatMap(i => [lh("ncu" + i, "n" + i, CAP[i][1], { task_group: "debt", promised_pay_on: "2026-12-24" }), lh("nmoi" + i, "n" + i, CAP[i][2], { task_group: "debt", promised_pay_on: "2026-12-31" })]));
  if (dao) C.reverse();
  const giu = JSON.stringify(C), tk = L.todayTasks(D, C, 0, 150), viec = [...tk.active, ...tk.hidden], ten = dao ? " (máy chủ trả ngược)" : "";
  CAP.forEach(([t], i) => {
    const h = L.customerContacts(C, "k" + i); ok(`lịch sử, ${t}: lần mới đứng trước${ten}`, h.map(x => x.id).join() === `moi${i},cu${i}`, h.map(x => x.id));
    ok(`Hôm nay, ${t}: theo ngày hẹn của lần mới, chưa nhắc${ten}`, !viec.some(x => x.c.id === "k" + i), viec.map(x => x.c.id));
  });
  for (const i of [0, 1]) ok(`Hôm nay, ngày hẹn trả, ${CAP[i][0]}: lấy lời hẹn mới${ten}`, L.contactInfo(L.customerContacts(C, "n" + i)).promise === "2026-12-31" && !viec.some(x => x.c.id === "n" + i));
  ok("không sửa dữ liệu vào" + ten, JSON.stringify(C) === giu);
}
// Dòng thời gian (Antigravity 910b12d mục 3): các việc cùng ngày xếp theo thời gian thật; ngày vẫn là tiêu chí đầu.
{
  const c = { id: "k", orders: [{ id: "o1", no: 1, status: "delivered", createdAt: "2026-12-20T01:00:00+00:00", deliveredAt: "2026-12-23T07:00:00.500000+00:00", adjustments: [], reversals: [], returned: [], shippings: [] }], payments: [] };
  const D3 = { contacts: [lh("a", "k", "2026-12-23T07:00:00+00:00"), lh("b", "k", "2026-12-23T07:00:00.250000+00:00"), lh("c", "k", "2026-12-23T15:30:00+07:00"), lh("d", "k", "2026-12-23T09:00:00+00:00"), lh("e", "k", "2026-12-22T20:00:00+00:00")],
    payments: [{ id: "p", customer_id: "k", paid_on: "2026-12-21", created_at: "2026-12-23T10:00:00+00:00", order_id: null }], depositUses: [], balanceChecks: [] };
  for (const dao of [false, true]) { if (dao) D3.contacts.reverse(); const e = L.customerEvents(D3, c).map(x => x.x ? x.x.id : x.type).join(); ok("Dòng thời gian: cùng ngày xếp theo giờ thật" + (dao ? " (máy chủ trả ngược)" : ""), e === "d,c,delivered,b,a,e,payment,order", e); }
  const d = L.timelineDays(L.customerEvents(D3, c), 99).days.map(x => x.date).join(); ok("Dòng thời gian: mỗi ngày một nhóm, ngày mới trước", d === "2026-12-23,2026-12-21,2026-12-20", d);
}
console.log(`Bộ thử logic giờ liên hệ: ${pass} đạt, ${fail} không đạt.`); process.exit(fail ? 1 : 0);
