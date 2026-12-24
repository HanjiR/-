// Bộ thử logic số "Cần thu hôm nay" (định nghĩa đổi 24/12/2026, chủ duyệt): khoản đã quá hạn + khoản đến hạn đúng hôm nay
// + toàn bộ nợ của khách hẹn trả đúng hôm nay, không cộng trùng. Chỉ dữ liệu giả. Chạy: node scripts/kiem_can_thu_hom_nay.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url), path = require("path");
require(path.resolve(process.env.HH86_APP || new URL("../app", import.meta.url).pathname, "js/logic.js"));
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const D = { today: "2026-12-24" }, no = (cid, due_on, total_outstanding) => ({ customer_id: cid, due_on, total_outstanding });
const HEN = { henNay: "2026-12-24", henNayCo: "2026-12-24", henSau: "2026-12-28", henSauQua: "2026-12-28", henCu: "2026-12-20" };
const B = [
  no("nay", "2026-12-24", 100000), no("ca", "2026-12-10", 200000), no("ca", "2026-12-24", 30000), no("ca", "2026-12-15", 5000), no("ca", "2026-12-25", 999000),
  no("mai", "2026-12-25", 400000), no("qua", "2026-12-23", 50000), no("tra", "2026-12-24", 0),
  no("henNay", "2027-01-05", 700000), no("henNayCo", "2026-12-24", 10000), no("henNayCo", "2026-12-01", 20000), no("henNayCo", "2027-01-05", 40000),
  no("henSau", "2026-12-24", 800000), no("henSauQua", "2026-12-20", 60000), no("henSauQua", "2026-12-24", 900000), no("henCu", "2026-12-24", 7000)];
const truoc = JSON.stringify(B), r = L.todayCollect(D, B, c => HEN[c] || null), x = c => r.rows.find(y => y.cid === c), debt = L.debtSchedule(D, B, c => HEN[c] || null);
ok("chỉ có khoản đến hạn hôm nay: được tính, không gọi là quá hạn", x("nay") && x("nay").amount === 100000 && x("nay").overCount === 0 && x("nay").firstDue === null && x("nay").dueCount === 1, x("nay"));
ok("vừa quá hạn vừa đến hạn hôm nay: cộng cả hai, không cộng khoản ngày mai", x("ca").amount === 235000, x("ca"));
ok("vừa quá hạn vừa đến hạn hôm nay: số khoản và ngày quá hạn chỉ nói khoản đã quá hạn", x("ca").overCount === 2 && x("ca").firstDue === "2026-12-10" && x("ca").dueCount === 1, x("ca"));
ok("chỉ có khoản đến hạn ngày mai: không tính", !x("mai"), x("mai"));
ok("chỉ có khoản quá hạn: như cũ", x("qua").amount === 50000 && x("qua").overCount === 1 && x("qua").dueCount === 0, x("qua"));
ok("khoản đến hạn hôm nay đã trả hết: không tính", !x("tra"));
ok("hẹn trả hôm nay: lấy toàn bộ nợ, kể cả chưa đến hạn", x("henNay").amount === 700000 && x("henNay").promisedToday, x("henNay"));
ok("hẹn trả hôm nay mà có khoản quá hạn, đến hạn hôm nay: không cộng trùng", x("henNayCo").amount === 70000 && r.rows.filter(y => y.cid === "henNayCo").length === 1, x("henNayCo"));
ok("hẹn trả ngày sau: khoản đến hạn hôm nay không tính, như trước", !x("henSau"), x("henSau"));
ok("hẹn trả ngày sau mà có khoản quá hạn: chỉ tính phần quá hạn, như trước", x("henSauQua").amount === 60000 && x("henSauQua").dueCount === 0, x("henSauQua"));
ok("lần hẹn trả đã lỡ: khoản đến hạn hôm nay vẫn tính", x("henCu") && x("henCu").amount === 7000, x("henCu"));
ok("tổng bằng tổng các dòng, là số nguyên đồng", r.total === r.rows.reduce((s, y) => s + y.amount, 0) && r.total === 1222000 && Number.isInteger(r.total), r.total);
ok("xếp từ nhiều đến ít", r.rows.every((y, i, a) => !i || a[i - 1].amount >= y.amount));
ok("không khách nào cần thu nhiều hơn số đang nợ", r.rows.every(y => y.amount <= debt.rows.find(z => z.cid === y.cid).debt));
ok("tổng công nợ không đổi, dữ liệu vào không bị sửa", debt.total === B.reduce((s, b) => s + b.total_outstanding, 0) && JSON.stringify(B) === truoc, debt.total);
console.log(`Bộ thử logic Cần thu hôm nay: ${pass} đạt, ${fail} không đạt.`); process.exit(fail ? 1 : 0);
