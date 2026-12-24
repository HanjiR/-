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

// ===== Codex soát b324109 (16/12/2026) =====
const T = n => "2026-12-02T0" + n + ":00:00Z";
// Mục 1 (tràn): 2 kg × 100.000 + Sửa ghi sai 2 kg × 200.000, đã trả 1 kg ở mức 100.000. Trả tiếp 2 kg: lấy 1 kg mức 100.000 rồi tràn 1 kg
// sang mức 200.000: −300.000 (máy chủ, bộ thử SQL 5A).
const o5 = { goods: 200000, surcharge: 0, discount: 0, lines: [line1(2, 100000)], adjustments: [
  adj("entry_fix", 2, 200000, 400000, { id: "e1", at: T(1) }), adj("return", -1, 100000, -100000, { id: "r1", at: T(2) })] };
ok("5A.01 Xem trước trả 2 kg: tràn sang mức sau, −300.000", tryv(() => L.adjustGoods(o5, { lineId: "l1", kind: "return", qty: -2 })) === -300000,
  tryv(() => L.adjustGoods(o5, { lineId: "l1", kind: "return", qty: -2 })));
// Phiếu sau khi máy chủ ghi lần trả tràn (một bản ghi, đơn giá ghi là mức bắt đầu 100.000): còn 1 kg × 200.000, không có dòng âm.
const o5b = { ...o5, adjustments: [...o5.adjustments, adj("return", -2, 100000, -300000, { id: "r2", at: T(3) })] };
const e5 = L.effectiveLines(o5b);
ok("5A.02 Phiếu sau lần trả tràn: còn 1 kg × 200.000 = 200.000, không dòng âm", e5.rows.length === 1 && e5.rows[0].qty === 1 && e5.rows[0].price === 200000
  && e5.rows[0].amount === 200000 && e5.goods === 200000, e5.rows);
// Mục 5: 3,5 kg × 100.000, giảm giá 2.000, thêm 3,5 kg × 101.000. Trả 1 kg: −99.429. Đã trả 0,5 kg (−49.714) thì 0,5 kg tiếp: −49.715
// (cộng dồn từ giá trị gốc của mức: tổng vẫn −99.429).
const o5c = { goods: 350000, surcharge: 0, discount: 0, lines: [line1(3.5, 100000)], adjustments: [
  adj("price_change", 0, 100000, -2000, { id: "p1", at: T(1) }), adj("entry_fix", 3.5, 101000, 353500, { id: "e1", at: T(2) })] };
ok("5B.01 Xem trước trả 1 kg: −99.429", tryv(() => L.adjustGoods(o5c, { lineId: "l1", kind: "return", qty: -1 })) === -99429);
const o5d = { ...o5c, adjustments: [...o5c.adjustments, adj("return", -0.5, 100000, -49714, { id: "r1", at: T(3) })] };
ok("5B.02 Lần đầu 0,5 kg −49.714; lần sau 0,5 kg −49.715: cộng lại bằng trả một lần", tryv(() => L.adjustGoods(o5c, { lineId: "l1", kind: "return", qty: -0.5 })) === -49714
  && tryv(() => L.adjustGoods(o5d, { lineId: "l1", kind: "return", qty: -0.5 })) === -49715, tryv(() => L.adjustGoods(o5d, { lineId: "l1", kind: "return", qty: -0.5 })));
// Mục 2: yêu cầu trả 1 kg ở mức 100.000 đang chờ: vẫn còn hai mức ĐÃ DUYỆT, app vẫn chặn đổi giá cả dòng.
const o5e = { goods: 100000, surcharge: 0, discount: 0, lines: [line1(1, 100000)], adjustments: [
  adj("entry_fix", 1, 200000, 200000, { id: "e1", at: T(1) }), adj("return", -1, 100000, -100000, { id: "r1", at: T(2), status: "pending" })] };
ok("5D.01 Yêu cầu trả đang chờ: vẫn tính hai mức giá (chặn đổi giá)", tryv(() => L.activePrices(o5e, "l1").length) === 2, tryv(() => L.activePrices(o5e, "l1")));
// Mục 3: 3 kg × 100.000, chiết khấu 30.000; trả 1 kg (−90.000); hàng hỏng khách chịu 1 kg (+90.000); giảm giá 160.000; trả tiếp 1,5 kg (−15.000);
// bỏ dòng khách chịu (−90.000). Phiếu đúng: 0,5 kg, tiền trước chiết khấu 10.000, chiết khấu 5.000, ròng 5.000.
const o5f = { goods: 270000, surcharge: 0, discount: 30000, lines: [line1(3, 100000)], adjustments: [
  adj("return", -1, 100000, -90000, { id: "r1", at: T(1) }), adj("customer_bears", 1, 100000, 90000, { id: "b1", at: T(2) }),
  adj("price_change", 0, 100000, -160000, { id: "p1", at: T(3) }), adj("return", -1.5, 100000, -15000, { id: "r2", at: T(4) }),
  adj("customer_bears", -1, 100000, -90000, { id: "b2", at: T(5) })],
  returned: [{ id: "g1", lineId: "l1", adjustmentId: "r1", chargeAdjustmentId: "b1", qty: 1, voidedAt: T(5), payer: "customer", condition: "discard" }] };
const e5f = L.effectiveLines(o5f), s5f = e5f.rows.reduce((x, r) => x + r.amount, 0);
ok("5E.01 Bỏ dòng khách chịu: 0,5 kg, 10.000 trước chiết khấu, chiết khấu 5.000, ròng 5.000",
  e5f.rows.length === 1 && e5f.rows[0].qty === 0.5 && e5f.rows[0].amount === 10000 && e5f.discount === 5000 && e5f.goods === 5000 && s5f - e5f.discount === e5f.goods,
  { rows: e5f.rows, d: e5f.discount, g: e5f.goods });
// Trước khi bỏ dòng khách chịu (cùng chuỗi, chưa có b2): 1,5 kg; tiền hàng ròng 95.000; chiết khấu không âm, khớp.
const o5g = { ...o5f, adjustments: o5f.adjustments.slice(0, 4), returned: [{ ...o5f.returned[0], voidedAt: null }] };
const e5g = L.effectiveLines(o5g), s5g = e5g.rows.reduce((x, r) => x + r.amount, 0);
ok("5E.02 Trước khi bỏ: khách chịu hoàn đúng phần của lần trả nguồn (chiết khấu không âm, khớp tiền hàng)",
  e5g.discount >= 0 && s5g - e5g.discount === e5g.goods && e5g.goods === 95000, { rows: e5g.rows, d: e5g.discount, g: e5g.goods });

// ===== Codex soát ab63667 (16/12/2026) =====
// Mục 1: duyệt muộn không đổi thứ tự mức. 1 kg × 150.000; xin thêm 1 kg × 100.000 (ghi lúc 1, duyệt lúc 6); thêm 1 kg × 300.000 (lúc 2);
// thêm 1 kg × 100.000 (lúc 3); trả 2 kg (lúc 4, máy chủ ghi −450.000). Còn 2 kg × 100.000: trả hết 2 kg xem trước −200.000.
const o6 = { goods: 150000, surcharge: 0, discount: 0, lines: [line1(1, 150000)], adjustments: [
  adj("entry_fix", 1, 100000, 100000, { id: "e0", at: T(1), approvedAt: T(6) }), adj("entry_fix", 1, 300000, 300000, { id: "e1", at: T(2) }),
  adj("entry_fix", 1, 100000, 100000, { id: "e2", at: T(3) }), adj("return", -2, 150000, -450000, { id: "r1", at: T(4) })] };
ok("6A.01 Duyệt muộn: trả hết 2 kg xem trước −200.000", tryv(() => L.adjustGoods(o6, { lineId: "l1", kind: "return", qty: -2 })) === -200000,
  tryv(() => L.adjustGoods(o6, { lineId: "l1", kind: "return", qty: -2 })));
const e6 = tryv(() => L.effectiveLines(o6));
ok("6A.02 Phiếu: 2 kg × 100.000 = 200.000", e6 && e6.rows && e6.rows.length === 1 && e6.rows[0].qty === 2 && e6.rows[0].price === 100000 && e6.rows[0].amount === 200000, e6);
// Hàm chia lại dòng âm vẫn chạy (không lỗi pgRound): dữ liệu cũ có lần trả ghi tiền lớn hơn giá trị mức.
const o6b = { goods: 100000, surcharge: 0, discount: 0, lines: [line1(1, 100000)], adjustments: [
  adj("entry_fix", 1, 200000, 200000, { id: "e1", at: T(1) }), adj("return", -0.5, 100000, -200000, { id: "r1", at: T(2) })] };
const e6b = tryv(() => L.effectiveLines(o6b));
ok("6A.03 Phiếu có mức âm: chia lại không lỗi, tổng dòng − chiết khấu = tiền hàng", e6b && e6b.rows && !e6b.rows.some(r => r.amount < 0)
  && e6b.rows.reduce((x, r) => x + r.amount, 0) - e6b.discount === e6b.goods, e6b);

// Mục 3 (chủ chọn: theo thứ tự tràn): 1 kg × 100.000 + Sửa ghi sai 1 kg × 200.000; trả 2 kg một lần (−300.000); hàng hỏng khách chịu.
const o7 = { goods: 100000, surcharge: 0, discount: 0, lines: [line1(1, 100000)], adjustments: [
  adj("entry_fix", 1, 200000, 200000, { id: "e1", at: T(1) }), adj("return", -2, 100000, -300000, { id: "r1", at: T(2) })], returned: [] };
ok("7A.01 Xem trước hỏng 1 kg khách chịu: 100.000 (mức đầu của lần trả)", tryv(() => L.bearsGoods(o7, "r1", 1)) === 100000, tryv(() => L.bearsGoods(o7, "r1", 1)));
const o7b = { ...o7, adjustments: [...o7.adjustments, adj("customer_bears", 1, 100000, 100000, { id: "b1", at: T(3) })],
  returned: [{ id: "g1", lineId: "l1", adjustmentId: "r1", chargeAdjustmentId: "b1", qty: 1, voidedAt: null, payer: "customer", condition: "discard" }] };
ok("7A.02 Đã chịu 1 kg, xem trước kg tiếp: 200.000", tryv(() => L.bearsGoods(o7b, "r1", 1)) === 200000, tryv(() => L.bearsGoods(o7b, "r1", 1)));
const o7c = { ...o7b, adjustments: [...o7b.adjustments, adj("customer_bears", 1, 100000, 200000, { id: "b2", at: T(4) })],
  returned: [...o7b.returned, { id: "g2", lineId: "l1", adjustmentId: "r1", chargeAdjustmentId: "b2", qty: 1, voidedAt: null, payer: "customer", condition: "discard" }] };
const e7c = tryv(() => L.effectiveLines(o7c)), r7 = p => e7c.rows && e7c.rows.find(r => r.price === p);
ok("7A.03 Phiếu hỏng cả 2 kg: 1 kg × 100.000 = 100.000 và 1 kg × 200.000 = 200.000", e7c.rows && e7c.rows.length === 2 && r7(100000) && r7(100000).qty === 1
  && r7(100000).amount === 100000 && r7(200000) && r7(200000).qty === 1 && r7(200000).amount === 200000 && e7c.goods === 300000, e7c.rows);
// Bỏ dòng hỏng thứ hai (máy chủ ghi −200.000): còn 1 kg × 100.000.
const o7d = { ...o7c, adjustments: [...o7c.adjustments, adj("customer_bears", -1, 100000, -200000, { id: "b3", at: T(5) })],
  returned: [o7c.returned[0], { ...o7c.returned[1], voidedAt: T(5) }] };
const e7d = tryv(() => L.effectiveLines(o7d));
ok("7A.04 Bỏ dòng hỏng thứ hai: còn 1 kg × 100.000", e7d.rows && e7d.rows.length === 1 && e7d.rows[0].qty === 1 && e7d.rows[0].price === 100000 && e7d.rows[0].amount === 100000, e7d.rows);
// Chiết khấu 30.000: mức 100.000 còn 70.000, mức 200.000 còn 140.000; trả 2 kg (−210.000); hỏng 1 kg: khách chịu 70.000; phiếu 100.000 − 30.000.
const o7e = { goods: 70000, surcharge: 0, discount: 30000, lines: [line1(1, 100000)], adjustments: [
  adj("entry_fix", 1, 200000, 140000, { id: "e1", at: T(1) }), adj("return", -2, 100000, -210000, { id: "r1", at: T(2) })], returned: [] };
ok("7D.01 Có chiết khấu, xem trước hỏng 1 kg: 70.000", tryv(() => L.bearsGoods(o7e, "r1", 1)) === 70000, tryv(() => L.bearsGoods(o7e, "r1", 1)));
const o7f = { ...o7e, adjustments: [...o7e.adjustments, adj("customer_bears", 1, 100000, 70000, { id: "b1", at: T(3) }), adj("customer_bears", 1, 100000, 140000, { id: "b2", at: T(4) })],
  returned: [{ id: "g1", lineId: "l1", adjustmentId: "r1", chargeAdjustmentId: "b1", qty: 1, voidedAt: null }, { id: "g2", lineId: "l1", adjustmentId: "r1", chargeAdjustmentId: "b2", qty: 1, voidedAt: null }] };
const e7f = tryv(() => L.effectiveLines(o7f)), s7f = e7f.rows ? e7f.rows.reduce((x, r) => x + r.amount, 0) : null;
ok("7D.02 Có chiết khấu, hỏng 2 kg: phiếu 100.000 + 200.000, chiết khấu 90.000, tiền hàng 210.000", e7f.rows && e7f.rows.length === 2 && s7f === 300000
  && e7f.discount === 90000 && e7f.goods === 210000, e7f);

// Codex cb1b061 (chủ duyệt "mỗi dòng một giá"): app chặn trước khi gửi, cùng quy tắc với máy chủ (bộ thử SQL 8A).
const one = (o, rows) => tryv(() => L.onePriceViolation(o, rows));
const r8 = (sku, price, qty, kind) => ({ order_line_id: "l1", kind: kind || "entry_fix", sku, unit_price: price, qty_change: qty });
const o8 = { goods: 200000, surcharge: 0, discount: 0, lines: [line1(2, 100000)], adjustments: [] };
ok("8A.01 Thêm 1 kg × 200.000 vào dòng 100.000: chặn", one(o8, [r8("SP01", 200000, 1)]) === true, one(o8, [r8("SP01", 200000, 1)]));
ok("8A.05 Sửa giá 1 kg trong 2 kg: chặn", one(o8, [r8("SP01", 100000, -1), r8("SP01", 120000, 1)]) === true);
ok("8A.07 Sửa giá cả dòng 2 kg: được", one(o8, [r8("SP01", 100000, -2), r8("SP01", 120000, 2)]) === false);
ok("8A.10 Thêm cùng giá đang có: được", one(o8, [r8("SP01", 100000, 1)]) === false);
ok("8A.11 Giao nhầm 1 kg sang sản phẩm khác: được", one(o8, [{ order_line_id: "l1", kind: "wrong_item", qty_change: -1 }, r8("SP02", 90000, 1, "wrong_item")]) === false);
const o8b = { ...o8, adjustments: [adj("wrong_item", -1, 100000, -100000), adj("wrong_item", 1, 90000, 90000, { sku: "SP02" })] };
ok("8A.12 Giao nhầm tiếp sang SP02 giá khác trên cùng dòng: chặn",
  one(o8b, [{ order_line_id: "l1", kind: "wrong_item", qty_change: -1 }, r8("SP02", 95000, 1, "wrong_item")]) === true);
ok("8A.12b Giao nhầm tiếp sang SP02 cùng giá 90.000: được",
  one(o8b, [{ order_line_id: "l1", kind: "wrong_item", qty_change: -1 }, r8("SP02", 90000, 1, "wrong_item")]) === false);
// Dòng cũ đã có hai mức (dữ liệu tạo trước quy tắc): sửa mức 200.000 về 100.000 thì còn một mức, được; đổi sang giá thứ ba thì chặn.
const o8c = { ...o8, adjustments: [adj("entry_fix", 1, 200000, 200000)] };
ok("8A.15 Dòng cũ hai mức: gộp về một giá, được", one(o8c, [r8("SP01", 200000, -1), r8("SP01", 100000, 1)]) === false);
ok("8A.16 Dòng cũ hai mức: sửa một mức sang giá thứ ba, chặn", one(o8c, [r8("SP01", 200000, -1), r8("SP01", 150000, 1)]) === true);

// Bộ thử ngẫu nhiên lượt 5 (16/12/2026): đơn 2 cái × 80.000, chiết khấu 1.000 (dòng này chịu 174), trả 1 cái, hỏng khách chịu 1 cái, hủy đơn,
// rồi bỏ dòng hàng hỏng. Máy chủ không ghi điều chỉnh vào đơn đã hủy (quy tắc 14/12), chỉ bỏ khoản nợ hàng hỏng riêng.
// Số liệu của đơn phải coi phần khách chịu đó là đã bỏ: còn 1 cái × 80.000 (máy chủ: 1 cái, giá trị 79.826), không phải 2 cái.
const l9 = { id: "l1", sku: "SP03", unit: "piece", qty: 2, price: 80000, amount: 160000 };
const a9 = (kind, qty, goods, extra) => Object.assign({ lineId: "l1", sku: "SP03", kind, qty, price: 80000, goods, surcharge: 0, status: "approved" }, extra);
const o9 = { status: "cancelled", goods: 159652, surcharge: 0, discount: 348, lines: [l9], adjustments: [
  a9("return", -1, -79826, { id: "r1", at: T(1) }), a9("customer_bears", 1, 79826, { id: "b1", at: T(2) })],
  returned: [{ id: "g1", lineId: "l1", adjustmentId: "r1", chargeAdjustmentId: "b1", qty: 1, voidedAt: T(3), payer: "customer", condition: "discard" }] };
const e9 = tryv(() => L.effectiveLines(o9)), s9 = e9.rows ? e9.rows.reduce((x, r) => x + r.amount, 0) : null;
ok("9.01 Đơn đã hủy, đã bỏ dòng hàng hỏng: phiếu còn 1 cái × 80.000", e9.rows && e9.rows.length === 1 && e9.rows[0].qty === 1 && e9.rows[0].amount === 80000, e9.rows);
ok("9.02 Tổng dòng − chiết khấu = tiền hàng, chiết khấu không âm", e9.rows && s9 - e9.discount === e9.goods && e9.discount >= 0 && e9.goods === 79826, { s9, d: e9.discount, g: e9.goods });
// Đơn đã giao: bỏ dòng hàng hỏng có điều chỉnh ngược lại (−1): kết quả như trước (còn 1 cái).
const o9b = { ...o9, status: "delivered", adjustments: [...o9.adjustments, a9("customer_bears", -1, -79826, { id: "b2", at: T(3) })] };
const e9b = tryv(() => L.effectiveLines(o9b));
ok("9.03 Đơn đã giao, bỏ dòng có điều chỉnh ngược: còn 1 cái, tiền hàng 79.826", e9b.rows && e9b.rows.length === 1 && e9b.rows[0].qty === 1 && e9b.goods === 79826, e9b);
// Đơn đã hủy, dòng hàng hỏng CHƯA bỏ: vẫn tính 2 cái.
const o9c = { ...o9, returned: [{ ...o9.returned[0], voidedAt: null }] };
const e9c = tryv(() => L.effectiveLines(o9c));
ok("9.04 Đơn đã hủy, dòng hàng hỏng còn: 2 cái", e9c.rows && e9c.rows.reduce((x, r) => x + r.qty, 0) === 2, e9c.rows);

// Codex soát dcef83a mục 1: một lần ghi có bản ghi bớt chờ duyệt và bản ghi thêm đã duyệt: đã duyệt thực tế có hai mức → chặn.
const oA = { goods: 100000, surcharge: 0, discount: 0, lines: [line1(1, 100000)], adjustments: [] };
ok("9A.01 Bớt 100.000 (chờ) + thêm 200.000 (đã duyệt): chặn",
  one(oA, [Object.assign(r8("SP01", 100000, -1), { status: "pending" }), Object.assign(r8("SP01", 200000, 1), { status: "approved" })]) === true);
ok("9A.03 Bớt 100.000 (đã duyệt) + thêm 200.000 (chờ): được",
  one(oA, [Object.assign(r8("SP01", 100000, -1), { status: "approved" }), Object.assign(r8("SP01", 200000, 1), { status: "pending" })]) === false);
// Lượt 7: máy chủ cấp cho mỗi điều chỉnh giờ riêng tăng dần theo thứ tự ghi (kể cả nhiều bản ghi trong một lệnh); mã không quyết định thứ tự.
// Mã cố định ngược thứ tự ghi (bản ghi bớt có mã nhỏ hơn): vẫn thêm trước, bớt sau. Còn 3 kg × 250.000.
const Z = n => "2026-12-02T05:00:00.00000" + n + "Z";
const oB = { goods: 560000, surcharge: 0, discount: 0, lines: [line1(2, 280000)], adjustments: [
  adj("entry_fix", 1, 280000, 280000, { id: "a9", at: Z(1), approvedAt: Z(1) }), adj("entry_fix", -3, 280000, -840000, { id: "a1", at: Z(2), approvedAt: Z(2) }),
  adj("entry_fix", 3, 250000, 750000, { id: "a2", at: Z(3), approvedAt: Z(3) })] };
ok("9B.01 Một lệnh nhiều bản ghi: còn một mức 250.000", tryv(() => L.activePrices(oB, "l1").join()) === "250000", tryv(() => L.activePrices(oB, "l1")));
const eB = tryv(() => L.effectiveLines(oB));
ok("9B.02 Một lệnh nhiều bản ghi: phiếu 3 kg × 250.000 = 750.000", eB.rows && eB.rows.filter(r => r.qty > 0).length === 1 && eB.rows.find(r => r.qty > 0).qty === 3
  && eB.rows.find(r => r.qty > 0).price === 250000 && eB.goods === 750000, eB.rows);

// 9D (Codex 19f9b16 mục 2): giờ tròn giây ("…07:00:00+00:00") và giờ có phần lẻ ("…07:00:00.000123+00:00") phải so theo thời gian thật.
// 2 kg × 100.000; trả 1 kg (tròn giây), giảm giá 20.000 (sau 123 micro giây); xem trước trả 0,5 kg: giảm 40.000 như máy chủ.
const oD = { goods: 200000, surcharge: 0, discount: 0, lines: [line1(2, 100000)], adjustments: [
  adj("return", -1, 100000, -100000, { id: "d1", at: "2026-12-16T07:00:00+00:00", approvedAt: "2026-12-16T07:00:00+00:00" }),
  adj("price_change", 0, 100000, -20000, { id: "d2", at: "2026-12-16T07:00:00.000123+00:00", approvedAt: "2026-12-16T07:00:00.000123+00:00" })] };
const gD = tryv(() => L.adjustGoods(oD, { lineId: "l1", kind: "return", sku: "SP01", price: 100000, qty: -0.5 }));
ok("9D.01 Giờ tròn giây trước giờ có phần lẻ: xem trước trả 0,5 kg giảm 40.000", gD === -40000, gD);
ok("9D.02 Cùng một thời điểm viết hai cách (Z và +00:00, có/không phần lẻ 0) là bằng nhau", tryv(() => L.tsKey("2026-12-16T07:00:00Z") === L.tsKey("2026-12-16T07:00:00.000000+00:00")
  && L.tsKey("2026-12-16T14:00:00+07:00") === L.tsKey("2026-12-16T07:00:00+00") && L.tsKey("2026-12-16 07:00:00.5+00") < L.tsKey("2026-12-16T07:00:00.500001Z")) === true,
  tryv(() => [L.tsKey("2026-12-16T07:00:00Z"), L.tsKey("2026-12-16T07:00:00.000000+00:00")]));
// 9B với giờ duyệt đầu tròn giây: thêm 1 kg (tròn giây), bớt 3 kg (+1 µs), thêm 3 kg × 250.000 (+2 µs): còn 3 kg, không phải 4 kg.
const T0 = "2026-12-02T05:00:00+00:00", T1 = "2026-12-02T05:00:00.000001+00:00", T2 = "2026-12-02T05:00:00.000002+00:00";
const oB2 = { goods: 560000, surcharge: 0, discount: 0, lines: [line1(2, 280000)], adjustments: [
  adj("entry_fix", 1, 280000, 280000, { id: "a9", at: T0, approvedAt: T0 }), adj("entry_fix", -3, 280000, -840000, { id: "a1", at: T1, approvedAt: T1 }),
  adj("entry_fix", 3, 250000, 750000, { id: "a2", at: T2, approvedAt: T2 })] };
const eB2 = tryv(() => L.effectiveLines(oB2));
ok("9B.03 Giờ đầu tròn giây: còn một mức 3 kg × 250.000", tryv(() => L.activePrices(oB2, "l1").join()) === "250000"
  && eB2.rows && eB2.rows.filter(r => r.qty > 0).map(r => r.qty + "×" + r.price).join() === "3×250000", eB2.rows);
// 9C (bộ ngẫu nhiên lượt 6, hạt giống 1061281): hai dòng cùng sản phẩm; dòng 2 cùng giá 33.333 nên phiếu gộp mức đó vào dòng hiển thị của dòng 2.
// Dòng 1: 1 cái × 101.000, Sửa ghi sai thêm 1 × 101.000, trả 2, Sửa ghi sai thêm 1 × 33.333, khách chịu 1 (101.000), đổi giá −10.000.
// Máy chủ ghi đổi giá vào mức 33.333 của dòng 1 (dòng hiển thị gộp); app trước đây dồn nhầm vào mức 101.000.
const a9c = (kind, qty, price, goods, at) => adj(kind, qty, price, goods, { sku: "T-3", at, approvedAt: at });
// Codex b9c7341 mục 7: goods của đơn là tiền các dòng gốc (101.000 + 99.999 = 200.999); điều chỉnh cộng thêm khi dựng phiếu.
const oC = { goods: 200999, surcharge: 0, discount: 0,
  lines: [{ id: "l1", sku: "T-3", unit: "piece", qty: 1, price: 101000, amount: 101000 }, { id: "l2", sku: "T-3", unit: "piece", qty: 3, price: 33333, amount: 99999 }],
  adjustments: [a9c("entry_fix", 1, 101000, 101000, "2026-12-10T01:00:00Z"), a9c("return", -2, 101000, -202000, "2026-12-10T02:00:00Z"),
    a9c("entry_fix", 1, 33333, 33333, "2026-12-10T03:00:00Z"), a9c("customer_bears", 1, 101000, 101000, "2026-12-10T04:00:00Z"),
    a9c("price_change", 0, 33333, -10000, "2026-12-10T05:00:00Z")] };
const eC = tryv(() => L.effectiveLines(oC)), rC = p => (eC.rows || []).find(r => r.price === p) || {};
ok("9C.01 Đổi giá vào đúng mức 33.333 của dòng gộp", rC(33333).qty === 4 && rC(33333).amount === 4 * 33333 - 10000, eC.rows);
ok("9C.02 Mức 101.000 (khách chịu) giữ nguyên 101.000", rC(101000).qty === 1 && rC(101000).amount === 101000, eC.rows);
const sumC = (eC.rows || []).reduce((x, r) => x + r.amount, 0), wantC = 200999 + 101000 - 202000 + 33333 + 101000 - 10000;
ok("9C.03 Tổng các dòng − chiết khấu = tiền hàng = tổng dự kiến 224.332", sumC - eC.discount === eC.goods && eC.goods === wantC && eC.total === wantC,
  { sum: sumC, discount: eC.discount, goods: eC.goods, total: eC.total, want: wantC });

// ===== Codex soát 3f471f7..d210c5c lỗi 2 (17/12/2026): hai lời hứa giá cùng ngày =====
// Hai lời hứa còn mở cho cùng khách, cùng sản phẩm, cùng ngày hứa. App phải chọn theo thứ tự cố định:
// ngày hứa, rồi lúc ghi (created_at), rồi mã (id); lấy lời hứa sau cùng. Đảo thứ tự đầu vào phải ra cùng một giá.
{
  const pr = (id, price, on, at) => ({ id, customer_id: "c1", kind: "price", sku: "SP01", promised_price: price, promised_on: on, status: "open", created_at: at });
  const promisedOf = list => { const r = raw(); r.promises = list; const D = L.buildModel(r, "2026-12-10"); const p = D.customers[0].promised.SP01; return p ? p.price : null; };
  const sets = {
    "cùng ngày, khác lúc ghi": [pr("p-b", 95000, "2026-12-05", "2026-12-05T02:00:00Z"), pr("p-a", 90000, "2026-12-05", "2026-12-05T08:00:00Z")],
    "cùng ngày, cùng lúc ghi, khác mã": [pr("p-2", 88000, "2026-12-05", "2026-12-05T02:00:00Z"), pr("p-1", 87000, "2026-12-05", "2026-12-05T02:00:00Z")],
    "ba lời hứa, hai cùng ngày": [pr("p-x", 99000, "2026-12-04", "2026-12-09T02:00:00Z"), pr("p-y", 91000, "2026-12-06", "2026-12-06T01:00:00Z"), pr("p-z", 92000, "2026-12-06", "2026-12-06T01:00:01Z")],
  };
  const want = { "cùng ngày, khác lúc ghi": 90000, "cùng ngày, cùng lúc ghi, khác mã": 88000, "ba lời hứa, hai cùng ngày": 92000 };
  for (const [name, list] of Object.entries(sets)) {
    const a = promisedOf(list.slice()), b = promisedOf(list.slice().reverse());
    let same = true;
    for (let k = 0; k < 10; k++) { let seed = k + 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      if (promisedOf(list.slice().sort(() => rnd() - 0.5)) !== a) same = false; }
    ok(`2.01 Giá hứa (${name}): đảo thứ tự đầu vào ra cùng một giá`, a === b && same, [a, b]);
    ok(`2.02 Giá hứa (${name}): lấy lời hứa sau cùng theo ngày hứa, lúc ghi, mã = ${want[name]}`, a === want[name] && b === want[name], [a, b]);
  }
}

// ===== Cách 1 (chủ DUYỆT 24/12/2026; lỗi 1 Codex 7334225..7fe4cc7): Sửa ghi sai theo giá thực, chuyển kg không đổi tiền =====
// Số mong đợi giống supabase/tests/gia_thuc_sua_ghi_sai_kiem_thu.sql (máy chủ thật).
{
  let gio = 0;
  // Mã cũ chưa có adjustBatch: cộng từng dòng riêng như ô xem trước cũ, để thấy đúng số tiền lệch.
  const lo = L.adjustBatch || ((o, rows) => rows.map(r => L.adjustGoods(o, { lineId: r.order_line_id, kind: r.kind, sku: r.sku, price: r.unit_price, qty: r.qty_change })));
  const don = (lines, discount) => { const o = { goods: 0, surcharge: 0, discount, adjustments: [], lines: lines.map(([qty, price], i) => ({ id: "l" + (i + 1), sku: "A", unit: "kg", qty, price, amount: Math.round(qty * price) })) };
    o.goods = o.lines.reduce((x, l) => x + l.amount, 0) - discount; return o; };
  // Một lần gửi: tính bằng L.adjustBatch (như ô xem trước) rồi ghi vào đơn như máy chủ ghi.
  const gui = (o, rows) => { const at = `2026-12-24T01:00:${String(++gio).padStart(2, "0")}Z`;
    const g = lo(o, rows.map(([line, kind, sku, price, qty]) => ({ order_line_id: line, kind, sku, unit_price: price, qty_change: qty })));
    rows.forEach(([lineId, kind, sku, price, qty], i) => o.adjustments.push({ id: `g${gio}-${i}`, lineId, kind, sku, price, qty, goods: g[i], surcharge: 0, status: "approved", at, by: "chu", approvedAt: at.replace("Z", `.00000${i + 1}Z`) }));
    return g; };
  const giam = (o, goods) => { const at = `2026-12-24T01:00:${String(++gio).padStart(2, "0")}Z`; o.adjustments.push({ id: "p" + gio, lineId: "l1", kind: "price_change", sku: "A", price: 100000, qty: 0, goods, surcharge: 0, status: "approved", at, by: "chu", approvedAt: at }); };
  const tien = o => L.effectiveLines(o).goods, khop = o => { const e = L.effectiveLines(o); return e.rows.reduce((x, r) => x + r.amount, 0) - e.discount === e.goods && e.discount >= 0; };
  const thu = (ten, f) => { let r; try { r = f(); } catch (e) { r = [false, e.message]; } ok(ten, r[0], r[1]); };
  thu("C1.01 Hàng giao nhầm ở đơn có chiết khấu: +0,5 rồi −0,5 về đúng số cũ", () => { const o = don([[5, 400000]], 200000);
    gui(o, [["l1", "wrong_item", "A", 400000, -1], ["l1", "wrong_item", "B", 450000, 1]]); const t0 = tien(o), a = gui(o, [["l1", "entry_fix", "B", 450000, 0.5]]), b = gui(o, [["l1", "entry_fix", "B", 450000, -0.5]]);
    return [a[0] === 225000 && b[0] === -225000 && tien(o) === t0 && khop(o), [a, b, tien(o), t0]]; });
  thu("C1.02 Chuyển qua lại giữa hai dòng, kể cả hết cả dòng: tiền đơn không đổi", () => { const o = don([[4, 100000], [4, 100000]], 80000); giam(o, -60001); const t0 = tien(o), ra = [];
    for (const [x, y, q] of [["l1", "l2", 1.5], ["l2", "l1", 1.5], ["l1", "l2", 4], ["l2", "l1", 3.333]]) { gui(o, [[x, "entry_fix", "A", 100000, -q], [y, "entry_fix", "A", 100000, q]]); ra.push(tien(o), khop(o)); }
    return [ra.every(x => x === t0 || x === true), [t0, ra]]; });
  thu("C1.03 10 kg × 100.000 đã giảm 50.000: thêm 2 kg là 190.000, bớt lại về đúng 950.000", () => { const o = don([[10, 100000]], 0); giam(o, -50000);
    const a = gui(o, [["l1", "entry_fix", "A", 100000, 2]]), t1 = tien(o); gui(o, [["l1", "entry_fix", "A", 100000, -2]]); return [a[0] === 190000 && t1 === 1140000 && tien(o) === 950000 && khop(o), [a, t1, tien(o)]]; });
  thu("C1.04 Mức về 0 rồi thêm lại số lẻ: về đúng số cũ", () => { const o = don([[3.333, 100001], [2, 77777]], 33333), t0 = tien(o); gui(o, [["l1", "entry_fix", "A", 100001, -3.333]]); gui(o, [["l1", "entry_fix", "A", 100001, 3.333]]);
    return [tien(o) === t0 && khop(o), [tien(o), t0]]; });
  thu("C1.05 Dòng ghi theo cách cũ (lệch sẵn) giữ nguyên tiền, thêm rồi bớt không lệch thêm", () => { const o = don([[5, 400000]], 200000); gui(o, [["l1", "wrong_item", "A", 400000, -1], ["l1", "wrong_item", "B", 450000, 1]]);
    gui(o, [["l1", "entry_fix", "B", 450000, 0.5]]); o.adjustments[2].goods = 202500; const t0 = tien(o); gui(o, [["l1", "entry_fix", "B", 450000, 0.7]]); gui(o, [["l1", "entry_fix", "B", 450000, -0.7]]);
    return [tien(o) === t0 && o.adjustments[2].goods === 202500 && khop(o), [tien(o), t0]]; });
}

console.log(`Giá từng mức, phiếu, thứ tự (logic): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
