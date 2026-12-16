// Bộ thử logic Codex soát 609e71c (16/12/2026): giá trị riêng theo từng mức giá, phiếu khách chịu trên đơn có chiết khấu,
// phiếu không phụ thuộc thứ tự bản ghi. Chỉ dữ liệu giả. Chạy: node scripts/kiem_gia_tung_muc.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const tryv = f => { try { return f(); } catch (e) { return "lỗi: " + e.message; } };
const adj = (kind, qty, price, goods, extra) => Object.assign({ lineId: "l1", sku: "SP01", kind, qty, price, goods, surcharge: 0, status: "approved" }, extra || {});
const line1 = (qty, price) => ({ id: "l1", sku: "SP01", unit: "kg", qty, price, amount: L.lineAmount(qty, price) });

// Mục 1: 1 kg × 100.000, Sửa ghi sai thêm 1 kg × 200.000, rồi sửa dòng 200.000 xuống 180.000.
// Máy chủ (bộ thử SQL 4E.02) ghi −200.000 và +180.000: giảm 20.000, nợ 280.000. App xem trước phải ra đúng số đó.
const o1 = { goods: 100000, surcharge: 0, discount: 0, lines: [line1(1, 100000)], adjustments: [adj("entry_fix", 1, 200000, 200000)] };
const g1 = tryv(() => L.adjustGoods(o1, { lineId: "l1", kind: "entry_fix", sku: "SP01", price: 200000, qty: -1 }));
const g2 = tryv(() => L.adjustGoods(o1, { lineId: "l1", kind: "entry_fix", sku: "SP01", price: 180000, qty: 1 }));
ok("1.01 Bỏ 1 kg × 200.000: máy chủ ghi −200.000 (không phải −150.000 bình quân)", g1 === -200000, g1);
ok("1.02 Thêm 1 kg × 180.000: +180.000", g2 === 180000, g2);
ok("1.03 Xem trước giảm 20.000 = số máy chủ lưu", g1 + g2 === -20000, [g1, g2]);
ok("1.04 Dòng có hai mức giá còn hàng: app biết để chặn đổi giá", tryv(() => L.activePrices(o1, "l1").length) === 2, tryv(() => L.activePrices(o1, "l1")));
// Trả 1 kg không ghi đơn giá: máy chủ lấy mức giá gốc 100.000 (đủ số) → −100.000.
ok("1.05 Trả 1 kg (mức giá gốc): −100.000", tryv(() => L.adjustGoods(o1, { lineId: "l1", kind: "return", qty: -1 })) === -100000);
// Mức giá gốc đã hết: lấy mức còn hàng.
const o1b = { ...o1, adjustments: [...o1.adjustments, adj("return", -1, 100000, -100000)] };
ok("1.06 Mức gốc hết, trả 1 kg lấy mức 200.000: −200.000", tryv(() => L.adjustGoods(o1b, { lineId: "l1", kind: "return", qty: -1 })) === -200000);
ok("1.07 Còn một mức giá: đổi giá được", tryv(() => L.activePrices(o1b, "l1").join()) === "200000");
// Bộ thử ngẫu nhiên 1.000 chuỗi (16/12): mức gốc không đủ, có hai mức khác đủ số: máy chủ lấy mức được thêm SỚM NHẤT (không phải giá thấp nhất).
const o1e = { goods: 100000, surcharge: 0, discount: 0, lines: [line1(1, 100000)], adjustments: [
  adj("entry_fix", 1, 120000, 120000, { at: "2026-12-01T01:00:00Z" }), adj("return", -1, 100000, -100000, { at: "2026-12-01T02:00:00Z" }),
  adj("entry_fix", -0.5, 120000, -60000, { at: "2026-12-01T03:00:00Z" }), adj("entry_fix", 0.5, 99999, 50000, { at: "2026-12-01T03:00:00Z" })] };
ok("1.11 Mức gốc hết: bớt 0,5 kg lấy mức thêm sớm nhất 120.000 (−60.000), như máy chủ",
  tryv(() => L.adjustGoods(o1e, { lineId: "l1", kind: "wrong_item", qty: -0.5 })) === -60000, tryv(() => L.adjustGoods(o1e, { lineId: "l1", kind: "wrong_item", qty: -0.5 })));
// Có chiết khấu (máy chủ: line_discount 10.000 trên dòng 100.000): trả 0,5 kg của 1 kg → round(90.000 × 0,5) − 90.000 = −45.000;
// Sửa ghi sai thêm 1 kg × 50.000 trên dòng có chiết khấu: 50.000 − round(50.000 × 10.000 / 100.000) = 45.000.
const o1c = { goods: 90000, surcharge: 0, discount: 10000, lines: [line1(1, 100000)], adjustments: [] };
ok("1.08 Chiết khấu: trả 0,5 kg = −45.000", tryv(() => L.adjustGoods(o1c, { lineId: "l1", kind: "return", qty: -0.5 })) === -45000);
ok("1.09 Chiết khấu: Sửa ghi sai thêm 1 kg × 50.000 = 45.000", tryv(() => L.adjustGoods(o1c, { lineId: "l1", kind: "entry_fix", sku: "SP01", price: 50000, qty: 1 })) === 45000);
// Làm tròn như numeric của Postgres: 3 kg × 33.333 (99.999), trả 0,5 kg: round(99.999 × 2,5 / 3) − 99.999 = 83.333 − 99.999 = −16.666.
const o1d = { goods: 99999, surcharge: 0, discount: 0, lines: [line1(3, 33333)], adjustments: [] };
ok("1.10 Làm tròn nửa xa số 0 như máy chủ: −16.666", tryv(() => L.adjustGoods(o1d, { lineId: "l1", kind: "return", qty: -0.5 })) === -16666);

// Mục 2: 1 kg × 100.000, chiết khấu 10.000, tăng giá 60.000, trả hết (máy chủ −150.000), hàng hoàn hỏng khách chịu 150.000.
// Phiếu: 1 kg 160.000, chiết khấu 10.000, tiền hàng 150.000 (trước khi sửa: chiết khấu −50.000).
const o2 = { goods: 90000, surcharge: 0, discount: 10000, lines: [line1(1, 100000)],
  adjustments: [adj("price_change", 0, 100000, 60000), adj("return", -1, 100000, -150000), adj("customer_bears", 1, 100000, 150000)] };
const e2 = L.effectiveLines(o2), s2 = e2.rows.reduce((x, r) => x + r.amount, 0);
ok("2.01 Chiết khấu không âm (10.000)", e2.discount === 10000, e2.discount);
ok("2.02 Tổng dòng − chiết khấu = tiền hàng máy chủ (150.000)", e2.goods === 150000 && s2 - e2.discount === e2.goods, { s2, d: e2.discount, g: e2.goods });
ok("2.03 Dòng hàng không âm: 1 kg 160.000", e2.rows.length === 1 && e2.rows[0].qty === 1 && e2.rows[0].amount === 160000, e2.rows);
// Khách chịu một phần (trả 1 kg của 2 kg, khách chịu 0,5 kg = nửa phần đã bớt).
const o2b = { goods: 180000, surcharge: 0, discount: 20000, lines: [line1(2, 100000)],
  adjustments: [adj("price_change", 0, 100000, 60000), adj("return", -1, 100000, -120000), adj("customer_bears", 0.5, 100000, 60000)] };
const e2b = L.effectiveLines(o2b), s2b = e2b.rows.reduce((x, r) => x + r.amount, 0);
ok("2.04 Khách chịu một phần: chiết khấu không âm, khớp tiền hàng", e2b.discount >= 0 && s2b - e2b.discount === e2b.goods && e2b.goods === 180000,
  { s2b, d: e2b.discount, g: e2b.goods, rows: e2b.rows });

// Mục 3: phiếu không phụ thuộc thứ tự bản ghi máy chủ trả về (xếp theo lúc có hiệu lực, rồi id).
const raw = () => ({
  settings: {}, groups: [{ code: "si", name: "Sỉ", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Hàng giả 1", base_unit: "kg", is_active: true }, { sku: "SP02", name: "Hàng giả 2", base_unit: "kg", is_active: true }],
  groupPrices: [], promises: [], profiles: [{ id: "u1", full_name: "Chủ thử" }],
  customers: [{ id: "c1", code: "K1", name: "Khách giả", group_code: "si", owner_id: "u1", status: "active", phone: "0900000000" }],
  orders: [{ id: "o1", order_no: 1, customer_id: "c1", status: "delivered", delivery_on: "2026-12-01", delivered_at: "2026-12-01T03:00:00Z",
    surcharge_bp: 0, goods_total: 290000, surcharge_total: 0, grand_total: 290000, discount_total: 10000, created_at: "2026-12-01T01:00:00Z" }],
  lines: [
    { id: "l1", order_id: "o1", sku: "SP01", unit: "kg", qty_ordered: 2, unit_price: 100000, line_amount: 200000, removed_at: null, created_at: "2026-12-01T01:00:00Z" },
    { id: "l2", order_id: "o1", sku: "SP02", unit: "kg", qty_ordered: 1, unit_price: 100000, line_amount: 100000, removed_at: null, created_at: "2026-12-01T01:00:01Z" }],
  balances: [], payments: [], allocations: [], credits: [], releases: [], reversals: [], refunds: [],
  productCosts: [], lineCosts: [], expenses: [], shippings: [], feeLinks: [], returned: [], damageLinks: [], rgCosts: {},
  adjustments: [
    { id: "a3", order_line_id: "l1", kind: "entry_fix", sku: "SP01", unit_price: 120000, qty_change: 1, goods_change: 116000, surcharge_change: 0, reason: "giả",
      status: "approved", created_at: "2026-12-02T01:00:00Z", approved_at: "2026-12-02T01:00:00Z" },
    { id: "a1", order_line_id: "l1", kind: "wrong_item", sku: "SP02", unit_price: 50000, qty_change: 1, goods_change: 50000, surcharge_change: 0, reason: "giả",
      status: "approved", created_at: "2026-12-02T01:00:00Z", approved_at: "2026-12-02T01:00:00Z" },
    { id: "a2", order_line_id: "l1", kind: "wrong_item", sku: "SP01", unit_price: 100000, qty_change: -1, goods_change: -96667, surcharge_change: 0, reason: "giả",
      status: "approved", created_at: "2026-12-02T01:00:00Z", approved_at: "2026-12-02T01:00:00Z" },
    { id: "a4", order_line_id: "l2", kind: "return", sku: "SP02", unit_price: 100000, qty_change: -0.5, goods_change: -48333, surcharge_change: 0, reason: "giả",
      status: "approved", created_at: "2026-12-01T05:00:00Z", approved_at: "2026-12-03T05:00:00Z" },
    { id: "a5", order_line_id: "l2", kind: "return", sku: "SP02", unit_price: 100000, qty_change: -0.2, goods_change: -19334, surcharge_change: 0, reason: "giả",
      status: "approved", created_at: "2026-12-02T05:00:00Z", approved_at: "2026-12-02T05:00:00Z" }],
});
const slipOf = r => { const D = L.buildModel(r, "2026-12-10"); const o = D.customers[0].orders.find(x => x.id === "o1"); return JSON.stringify(L.effectiveLines(o)); };
const base = slipOf(raw());
const rev = raw(); rev.adjustments.reverse(); rev.lines.reverse();
ok("3.01 Đảo thứ tự điều chỉnh và dòng đơn: cùng một phiếu", slipOf(rev) === base, [base, slipOf(rev)]);
for (let k = 0; k < 20; k++) {
  const r = raw(); let seed = k + 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  r.adjustments.sort(() => rnd() - 0.5); r.lines.sort(() => rnd() - 0.5);
  if (slipOf(r) !== base) { ok("3.02 Xáo thứ tự ngẫu nhiên lần " + k + ": cùng một phiếu", false, [base, slipOf(r)]); break; }
  if (k === 19) ok("3.02 Xáo thứ tự ngẫu nhiên 20 lần: cùng một phiếu", true);
}

console.log(`Giá từng mức, phiếu, thứ tự (logic): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
