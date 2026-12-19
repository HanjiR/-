// Bộ thử logic "Hàng hoàn về" (Bước 3b, 11/12/2026): gợi ý ai chịu, nguồn ghi được, nhãn "Chưa ghi hàng về",
// lãi tháng có dòng Hàng hoàn hỏng và tiền hàng hỏng khách chịu ở đơn hủy. Chỉ dữ liệu giả. Chạy: node scripts/kiem_hang_hoan_ve.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

// 1. Gợi ý ai chịu theo lý do trả
ok("hàng lỗi → HH86", L.suggestPayer("defective") === "shop");
ok("giao trễ → HH86", L.suggestPayer("late") === "shop");
ok("khách đổi ý → khách", L.suggestPayer("changed_mind") === "customer");
ok("không nghe máy → khách", L.suggestPayer("no_answer") === "customer");
ok("sai địa chỉ → khách", L.suggestPayer("wrong_address") === "customer");
ok("khác → chủ chọn", L.suggestPayer("other") === "");
ok("không mã → chủ chọn", L.suggestPayer(null) === "");
ok("hạn mặc định 14", L.RETURN_DAYS === 14);
ok("trong hạn 14 ngày", !L.isLateAdjustment("return", "2026-11-01", "2026-11-15", 14));
ok("quá hạn ngày 15", L.isLateAdjustment("return", "2026-11-01", "2026-11-16", 14));
ok("hạn theo Cài đặt (45)", !L.isLateAdjustment("return", "2026-11-01", "2026-12-10", 45));

// Dữ liệu giả: khách K1, sản phẩm SP1 (kg) giá 100.000, giá vốn 80.000; SP2 (cái).
const base = () => ({
  settings: {}, groups: [{ code: "si", name: "Sỉ", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP1", name: "Hàng giả 1", base_unit: "kg", is_active: true }, { sku: "SP2", name: "Hàng giả 2", base_unit: "piece", is_active: true }],
  groupPrices: [], promises: [], profiles: [{ id: "u1", full_name: "Chủ thử" }],
  customers: [{ id: "c1", code: "K1", name: "Khách giả", group_code: "si", owner_id: "u1", status: "active", phone: "0900000000" }],
  orders: [], lines: [], balances: [], payments: [], allocations: [], credits: [], adjustments: [], releases: [], reversals: [], refunds: [],
  productCosts: [], lineCosts: [], expenses: [], shippings: [], feeLinks: [], returned: [], damageLinks: [], rgCosts: {},
});
const order = (id, no, status, day, extra) => Object.assign({ id, order_no: no, customer_id: "c1", status, delivery_on: day, delivered_at: day + "T03:00:00Z",
  surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, created_at: day + "T01:00:00Z" }, extra || {});
const line = (id, oid, qty) => ({ id, order_id: oid, sku: "SP1", unit: "kg", qty_ordered: qty, unit_price: 100000, line_amount: qty * 100000, removed_at: null });
const cost = (id, lid) => ({ id, order_line_id: lid, sku: "SP1", unit_cost: 80000, source: "product", kind: "initial", created_at: "2026-11-01T00:00:00Z", adjustment_id: null });

const raw = base();
// Đơn 1: giao 05/11, trả 5 kg (khách đổi ý) đã duyệt 10/12.
raw.orders.push(order("o1", 1, "delivered", "2026-11-05"));
raw.lines.push(line("l1", "o1", 10)); raw.lineCosts.push(cost(1, "l1"));
raw.adjustments.push({ id: "a1", order_line_id: "l1", kind: "return", sku: "SP1", unit_price: 100000, qty_change: -5, goods_change: -500000,
  surcharge_change: 0, reason: "Khách đổi ý", reason_code: "changed_mind", status: "approved", created_at: "2026-12-10T02:00:00Z" });
// Đơn 2: hủy giao không thành 09/12.
raw.orders.push(order("o2", 2, "cancelled", "2026-12-09", { delivered_at: null, cancel_kind: "failed_delivery", cancel_reason_code: "no_answer",
  cancelled_at: "2026-12-09T05:00:00Z" }));
raw.lines.push(line("l2", "o2", 4)); raw.lineCosts.push(cost(2, "l2"));
// Đơn 3: Đưa về chưa giao (đã duyệt) — đang chờ giao lại.
raw.orders.push(order("o3", 3, "confirmed", "2026-12-12", { delivered_at: null }));
raw.lines.push(line("l3", "o3", 2));
raw.reversals.push({ id: "r3", order_id: "o3", customer_id: "c1", kind: "undo_delivery", reason: "Giao nhầm", reason_code: "other", status: "approved",
  created_at: "2026-12-08T02:00:00Z", decided_at: "2026-12-08T02:00:00Z", old_delivered_at: "2026-12-07T03:00:00Z" });

let D = L.buildModel(raw, "2026-12-11");
const ord = id => D.customers[0].orders.find(o => o.id === id);
const s1 = L.returnSources(ord("o1"));
ok("nguồn lần trả hàng", s1.length === 1 && s1[0].type === "return" && s1[0].adjustmentId === "a1" && s1[0].lines[0].left === 5, s1);
ok("mã lý do của nguồn", s1[0].code === "changed_mind");
const s2 = L.returnSources(ord("o2"));
ok("nguồn đơn hủy giao không thành", s2.length === 1 && s2[0].type === "failed" && s2[0].lines[0].left === 4, s2);
const s3 = L.returnSources(ord("o3"));
ok("nguồn Đưa về chưa giao", s3.length === 1 && s3[0].type === "undo_delivery" && s3[0].reversalId === "r3", s3);
ok("nhãn chưa ghi (trả hàng sau mốc)", L.missingReturned(ord("o1"), "2026-12-01 00:00:00+00"));
ok("nhãn chưa ghi (hủy giao không thành)", L.missingReturned(ord("o2"), "2026-12-01 00:00:00+00"));
ok("không nhãn cho dữ liệu cũ (trước mốc)", !L.missingReturned(ord("o1"), "2026-12-11 00:00:00+00"));
ok("không nhãn khi chưa có mốc", !L.missingReturned(ord("o1"), null));
ok("không nhãn cho Đưa về chưa giao", !L.missingReturned(ord("o3"), "2026-12-01 00:00:00+00"));

// Ghi 3 kg bán lại + 2 kg hỏng HH86 chịu (tách một sản phẩm thành hai dòng).
const rg = (id, oid, lid, qty, cond, payer, extra) => Object.assign({ id, order_id: oid, customer_id: "c1", order_line_id: lid, adjustment_id: null,
  reversal_id: null, sku: "SP1", unit: "kg", qty, condition: cond, payer, recorded_on: "2026-12-11", created_at: "2026-12-11T03:00:00Z", created_by: "u1" }, extra || {});
const before = L.monthlyProfit(D, "2026-12-01", "2026-12-31")[0];
raw.returned.push(rg("g1", "o1", "l1", 3, "resell", null, { adjustment_id: "a1" }));
D = L.buildModel(raw, "2026-12-11");
const afterResell = L.monthlyProfit(D, "2026-12-01", "2026-12-31")[0];
ok("bán lại được: lãi không đổi", afterResell.profit === before.profit && afterResell.discard === 0, { before, afterResell });
ok("còn ghi được 2 kg", L.returnSources(ord("o1"))[0].lines[0].left === 2);
ok("đã ghi: hết nhãn", !L.missingReturned(ord("o1"), "2026-12-01 00:00:00+00"));
raw.returned.push(rg("g2", "o1", "l1", 2, "discard", "shop", { adjustment_id: "a1", created_at: "2026-12-11T03:01:00Z" }));
raw.rgCosts = { g1: 80000, g2: 80000 };
D = L.buildModel(raw, "2026-12-11");
const afterShop = L.monthlyProfit(D, "2026-12-01", "2026-12-31")[0];
ok("hỏng HH86 chịu: lãi giảm 2 × 80.000", afterShop.discard === 160000 && afterShop.profit === before.profit - 160000, { before, afterShop });
ok("tổng chi phí gồm hàng hỏng", afterShop.totalCost === before.totalCost + 160000);
ok("hết phần ghi được", L.returnSources(ord("o1"))[0].lines[0].left === 0);
ok("dòng hàng về có giá vốn", ord("o1").returned[1].cost === 80000 && ord("o1").returned.length === 2);
// Thiếu giá vốn (người không xem được giá vốn): lãi N/A.
raw.rgCosts = {};
D = L.buildModel(raw, "2026-12-11");
const noCost = L.monthlyProfit(D, "2026-12-01", "2026-12-31")[0];
ok("thiếu giá vốn hàng hỏng: lãi N/A", noCost.profit === null && noCost.missing === 1, noCost);
raw.rgCosts = { g1: 80000, g2: 80000 };
// Bỏ dòng hỏng: lãi về như cũ.
raw.returned[1].voided_at = "2026-12-11T04:00:00Z"; raw.returned[1].void_reason = "Ghi nhầm";
D = L.buildModel(raw, "2026-12-11");
ok("bỏ dòng: lãi về như cũ", L.monthlyProfit(D, "2026-12-01", "2026-12-31")[0].profit === before.profit);
ok("bỏ dòng: ghi lại được 2 kg", L.returnSources(ord("o1"))[0].lines[0].left === 2);

// Đơn hủy, khách chịu 1 kg hỏng: khoản nợ damage 100.000; doanh thu +100.000, giá vốn +80.000.
raw.returned.push(rg("g3", "o2", "l2", 1, "discard", "customer"));
raw.rgCosts.g3 = 80000;
raw.balances.push({ id: "b3", order_id: "o2", customer_id: "c1", source_kind: "damage", arisen_on: "2026-12-11", due_on: "2026-12-18",
  goods_due: 100000, surcharge_due: 0, total_outstanding: 100000, goods_paid: 0, surcharge_paid: 0, voided_at: null });
raw.damageLinks.push({ id: "b3", returned_goods_id: "g3" });
D = L.buildModel(raw, "2026-12-11");
const dmg = L.monthlyProfit(D, "2026-12-01", "2026-12-31")[0];
ok("khách chịu ở đơn hủy: doanh thu +100.000, giá vốn +80.000, lãi +20.000",
  dmg.dmgRev === 100000 && dmg.dmgCost === 80000 && dmg.profit === before.profit + 20000 && dmg.discard === 0, { before, dmg });
ok("khoản nợ damage gắn dòng", ord("o2").returned[0].damage && ord("o2").returned[0].damage.amount === 100000);
ok("khoản nợ damage không thành khoản nợ của đơn", ord("o2").outstanding === null);
ok("công nợ khách có khoản damage", D.customers[0].debt === 100000, D.customers[0].debt);

console.log(`Đạt ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
