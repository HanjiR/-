// Bộ thử logic báo cáo "Đơn hủy và hoàn" (Bước 3c phần B, 14/12/2026): loại, ngày, tiền hàng giảm, lý do,
// và các tổng (cước HH86 trả, chi phí đơn hủy, hàng hoàn hỏng) ra cùng số với "Lãi theo tháng". Chỉ dữ liệu giả.
// Chạy: node scripts/kiem_don_huy_hoan.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

const line = (id, qty, price, cost) => ({ id, sku: "SP01", unit: "kg", qty, price, amount: qty * price, cost: cost === null ? null : { cost, source: "product" } });
const base = (id, no, status, extra) => Object.assign({ id, no, status, deliveryOn: "2026-11-10", deliveredAt: "2026-11-10T03:00:00Z", orderedOn: "2026-11-09",
  goods: 1000000, surcharge: 0, total: 1000000, discount: 0, shippingCost: null, lines: [line("l" + no, 10, 100000, 80000)], adjustments: [], reversals: [], returned: [],
  shippings: [], expenses: [], cancelledAt: null, cancelKind: null, cancelReasonCode: null, cancelReason: null }, extra || {});
const sh = (id, oid, kase, amount, date, extra) => Object.assign({ id, order_id: oid, payer_case: kase, amount, recorded_on: date, voided_at: null }, extra || {});
const toModel = r => ({ id: r.id, payerCase: r.payer_case, amount: r.amount, date: r.recorded_on, at: r.recorded_on + "T05:00:00Z", voidedAt: r.voided_at });
// Tháng 11/2026:
//  #1 hủy trước giao 05/11 (Khách đổi ý), cước chiều đi 30.000, chi phí phát sinh 12.000.
//  #2 giao không thành, hủy 23:30 ngày 30/11 giờ VN (vẫn tháng 11), cước 25.000 HH86 trả và chịu; hàng về hỏng 2 kg HH86 chịu (giá vốn 80.000).
//  #3 đã giao 10/11, trả 3 kg ngày 12/11 (Hàng lỗi); cước hoàn 40.000 HH86 trả hộ khách chịu; hàng về 1 kg bán lại, 2 kg hỏng khách chịu.
//  #4 giảm giá 100.000 ngày 11/11, hủy đơn đã giao qua "Hủy việc giao" ngày 15/11 (tiền cũ 900.000). #5 đưa về chưa giao ngày 16/11 (tiền cũ 500.000).
//  #6 hủy ngày 02/12 (tháng sau): không vào tháng 11. Một dòng cước đã bỏ: không tính.
const S = [sh("s2", "o2", "shop_absorbed", 25000, "2026-11-30"), sh("s3", "o3", "shop_billed", 40000, "2026-11-12"),
  sh("s9", "o3", "shop_absorbed", 99000, "2026-11-12", { voided_at: "2026-11-13T00:00:00Z" }), sh("s6", "o6", "customer_paid", null, "2026-12-02")];
const shipsOf = oid => S.filter(x => x.order_id === oid).map(toModel);
const D = { shippings: S, customers: [{ id: "c1", orders: [
  base("o1", 1, "cancelled", { cancelledAt: "2026-11-05T03:00:00Z", cancelKind: "before_delivery", cancelReasonCode: "changed_mind", shippingCost: 30000,
    expenses: [{ kind: "ice", amount: 12000 }], deliveredAt: null }),
  base("o2", 2, "cancelled", { cancelledAt: "2026-11-30T16:30:00Z", cancelKind: "failed_delivery", cancelReasonCode: "no_answer", deliveredAt: null, shippings: shipsOf("o2"),
    returned: [{ id: "g2", sku: "SP01", unit: "kg", qty: 2, condition: "discard", payer: "shop", cost: 80000, date: "2026-11-30", voidedAt: null }] }),
  base("o3", 3, "delivered", { shippings: shipsOf("o3"),
    adjustments: [{ id: "a3", lineId: "l3", kind: "return", sku: "SP01", price: 100000, qty: -3, goods: -300000, surcharge: 0, status: "approved", at: "2026-11-12T02:00:00Z", reasonCode: "defective", reason: "" }],
    returned: [{ id: "g3", sku: "SP01", unit: "kg", qty: 1, condition: "resell", payer: null, cost: 80000, date: "2026-11-12", voidedAt: null },
      { id: "g4", sku: "SP01", unit: "kg", qty: 2, condition: "discard", payer: "customer", cost: 80000, date: "2026-11-12", voidedAt: null }] }),
  base("o4", 4, "cancelled", { adjustments: [{ id: "a4", lineId: "l4", kind: "price_change", sku: "SP01", price: 100000, qty: 0, goods: -100000, surcharge: 0, status: "approved", at: "2026-11-11T02:00:00Z" }], cancelledAt: "2026-11-15T04:00:00Z", reversals: [{ id: "r4", kind: "cancel_order", status: "approved", reasonCode: "wrong_order", reason: "", oldAmount: 900000, at: "2026-11-15T03:00:00Z", decidedAt: "2026-11-15T04:00:00Z" }] }),
  base("o5", 5, "confirmed", { reversals: [{ id: "r5", kind: "undo_delivery", status: "approved", reasonCode: "wrong_customer", reason: "", oldAmount: 500000, at: "2026-11-16T03:00:00Z", decidedAt: "2026-11-16T03:10:00Z" }] }),
  base("o6", 6, "cancelled", { cancelledAt: "2026-12-02T03:00:00Z", cancelKind: "before_delivery", cancelReasonCode: "changed_mind", shippings: shipsOf("o6"), deliveredAt: null }),
] }] };
const x = L.cancelReturnReport(D, "2026-11-01", "2026-11-30");
const types = x.events.map(e => e.type + "#" + e.order.no);
ok("Đủ 5 lần hủy, trả trong tháng 11, mới nhất trước", types.join() === "failed_delivery#2,undo_delivery#5,cancel_delivered#4,return#3,before_delivery#1", types);
ok("Hủy 23:30 ngày 30/11 giờ VN vào ngày 30/11", x.events[0].date === "2026-11-30");
ok("Hủy đơn đã giao qua Hủy việc giao: tiền hàng giảm = tiền cũ 900.000", x.events.find(e => e.order.no === 4).goods === 900000);
ok("Trả hàng: tiền hàng giảm 300.000, lý do Hàng lỗi", (e => e.goods === 300000 && e.reasonCode === "defective")(x.events.find(e => e.type === "return")));
ok("Tổng tiền hàng giảm = 1.000.000 + 1.000.000 + 900.000 + 300.000 + 500.000", x.totals.goods === 3700000, x.totals.goods);
ok("Theo lý do: mỗi lý do 1 lần", x.totals.byReason.length === 5 && x.totals.byReason.every(b => b.n === 1));
ok("Cước: 2 dòng (bỏ dòng đã hủy, dòng tháng sau)", x.shippings.length === 2 && x.totals.ship === 65000 && x.totals.shipBilled === 40000, x.totals);
ok("Chi phí đơn hủy = 30.000 + 12.000 (đơn #1)", x.totals.cancelledCost === 42000);
ok("Hàng hỏng HH86 chịu = 2 × 80.000; bán lại 1 dòng, khách chịu 1 dòng", x.totals.discard === 160000 && x.totals.resellQty === 1 && x.totals.customerBears === 1);
const pr = L.monthlyProfit(D, "2026-11-01", "2026-11-30")[0];
ok("Khớp Lãi theo tháng: cước gửi/hoàn", pr.returnShip === x.totals.ship, [pr.returnShip, x.totals.ship]);
ok("Khớp Lãi theo tháng: cước mất và chi phí của đơn hủy", pr.cancelledExp === x.totals.cancelledCost, [pr.cancelledExp, x.totals.cancelledCost]);
ok("Khớp Lãi theo tháng: hàng hoàn hỏng", pr.discard === x.totals.discard, [pr.discard, x.totals.discard]);
const dec = L.cancelReturnReport(D, "2026-12-01", "2026-12-31");
ok("Tháng 12: chỉ đơn #6 và dòng cước khách tự trả (không có tiền)", dec.events.map(e => e.order.no).join() === "6" && dec.shippings.length === 1 && dec.totals.ship === 0);
const day = L.cancelReturnReport(D, "2026-11-12", "2026-11-12");
ok("Kỳ một ngày (12/11): lần trả hàng, cước, 2 dòng hàng về", day.events.length === 1 && day.shippings.length === 1 && day.returned.length === 2);

// 28/12/2026: đơn có phụ thu. "Tiền hàng giảm" chỉ gồm tiền hàng ở cả ba loại; số tiền cũ máy chủ chụp (old_amount) là tiền hàng cộng phụ thu.
// Phụ thu 1,5%. P1: đưa về, tiền cũ 1.015.000, sau đó đơn được sửa còn 5 kg. P2: hủy đơn đã giao sau khi trả 2 kg, tiền cũ 812.000. P3: trả 1 kg.
{ const o = (id, no, st, g, x) => Object.assign({ id, order_no: no, customer_id: "c1", status: st, goods_total: g, surcharge_total: g * 0.015, grand_total: g * 1.015, surcharge_bp: 150 }, x),
    dong = (id, oid, q) => ({ id, order_id: oid, sku: "SP01", unit: "kg", qty_ordered: q, unit_price: 100000, line_amount: q * 100000, created_at: "2026-11-09T01:00:00Z" }),
    tra = (id, lid, q) => ({ id, order_line_id: lid, kind: "return", sku: "SP01", unit_price: 100000, qty_change: -q, goods_change: -q * 100000, surcharge_change: -q * 1500, status: "approved", created_at: "2026-11-12T02:00:00Z", approved_at: "2026-11-12T02:00:00Z" }),
    lui = (id, oid, kind, so) => ({ id, order_id: oid, kind, status: "approved", old_amount: so, created_at: "2026-11-15T03:00:00Z", decided_at: "2026-11-15T03:00:00Z" });
  const raw = { orders: [o("p1", 11, "confirmed", 500000), o("p2", 12, "cancelled", 1000000, { cancelled_at: "2026-11-15T03:00:00Z" }), o("p3", 13, "delivered", 1000000, { delivery_on: "2026-11-10" })],
    lines: [dong("k1", "p1", 5), dong("k2", "p2", 10), dong("k3", "p3", 10)], adjustments: [tra("t2", "k2", 2), tra("t3", "k3", 1)],
    reversals: [lui("r1", "p1", "undo_delivery", 1015000), lui("r2", "p2", "cancel_order", 812000)],
    voidedRecs: [{ id: "n1", voided_reversal_id: "r1", surcharge_amount: 15000 }, { id: "n2", voided_reversal_id: "r2", surcharge_amount: 15000 }] };
  const h = L.buildHistory(raw, {}), rp = L.cancelReturnReport({ customers: [{ id: "c1", orders: h.orders.c1 }] }, "2026-11-01", "2026-11-30");
  const so = (t, n) => (rp.events.find(e => e.type === t && e.order.no === n) || {}).goods;
  ok("Có phụ thu, đưa về chưa giao: tiền hàng giảm 1.000.000, không gồm phụ thu", so("undo_delivery", 11) === 1000000, so("undo_delivery", 11));
  ok("Có phụ thu, hủy đơn đã giao sau khi trả 2 kg: 800.000", so("cancel_delivered", 12) === 800000, so("cancel_delivered", 12));
  ok("Có phụ thu, trả hàng: 100.000 và 200.000 như cũ", so("return", 13) === 100000 && so("return", 12) === 200000);
  ok("Có phụ thu: tổng tiền hàng giảm 2.100.000", rp.totals.goods === 2100000, rp.totals.goods); }

// C06 (28/12/2026, Codex soát 59be613): bán hàng gửi yêu cầu hủy, chủ sửa đơn RỒI MỚI duyệt. old_amount chụp lúc gửi nên không theo lần sửa đó.
// Số tính tay: đơn 3 kg x 100.000, thu thêm 4,5% (13.500), old_amount 313.500 lúc gửi 14/11; sửa 15/11 08:00, duyệt hủy 15/11 10:00.
{ const THIEU = Symbol("thiếu trường"), thu = (ten, dc, dung, them = {}) => {
    const raw = { orders: [{ id: "q", order_no: 21, customer_id: "c1", status: "cancelled", goods_total: them.tien ?? 300000, discount_total: them.ck || 0, surcharge_total: them.phu ?? 13500, grand_total: 313500, surcharge_bp: 450, cancelled_at: "2026-11-15T03:00:00.5+00:00" }],
      lines: [{ id: "kq", order_id: "q", sku: "SP01", unit: "kg", qty_ordered: 3, unit_price: 100000, line_amount: 300000, created_at: "2026-11-09T01:00:00Z" }],
      adjustments: dc.map(([kind, kg, tien, phu, duyet, st], i) => ({ id: "d" + i, order_line_id: "kq", kind, sku: "SP01", unit_price: 100000, qty_change: kg, goods_change: tien, surcharge_change: phu, status: st || "approved", created_at: duyet, approved_at: st ? null : duyet })),
      reversals: [{ id: "r", order_id: "q", kind: "cancel_order", status: "approved", ...(them.cu === THIEU ? {} : { old_amount: "cu" in them ? them.cu : 313500 }), created_at: "2026-11-14T03:00:00Z", decided_at: "2026-11-15T03:00:00.5+00:00" }], voidedRecs: [{ id: "n", voided_reversal_id: "r", surcharge_amount: 13500 }] };
    // N05: bài thử phải đưa vào ĐÚNG thứ định thử. Trước đây viết "them.cu || 313500" nên null, 0 và thiếu đều lặng lẽ thành 313.500.
    if ("cu" in them) { const v = raw.reversals[0]; ok(`${ten}: dữ liệu giả đúng là ${String(them.cu)}`, them.cu === THIEU ? !("old_amount" in v) : "old_amount" in v && v.old_amount === them.cu, v);
      const doc = L.buildHistory(raw, {}).orders.c1[0].reversals[0].oldAmount; ok(`${ten}: app đọc ra ${them.cu === THIEU ? null : them.cu}`, doc === (them.cu === THIEU ? null : them.cu), doc); }
    const g = L.cancelReturnReport({ customers: [{ id: "c1", orders: L.buildHistory(raw, {}).orders.c1 }] }, "2026-11-01", "2026-11-30").events.find(e => e.type === "cancel_delivered").goods;
    ok(`C06 ${ten}: tiền hàng giảm ${dung}`, g === dung, g); }, T = "2026-11-15T01:00:00+00:00";
  thu("không sửa gì", [], 300000);
  thu("chờ duyệt thì trả 1 kg", [["return", -1, -100000, -4500, T]], 200000);
  thu("chờ duyệt thì ghi giao thiếu 1 kg", [["short", -1, -100000, -4500, T]], 200000);
  thu("chờ duyệt thì tăng giá 100.000", [["price_change", 0, 100000, 4500, T]], 400000);
  thu("sửa cả trước lúc gửi và lúc chờ", [["return", -1, -100000, -4500, "2026-11-12T01:00:00Z"], ["return", -1, -100000, -4500, T]], 100000, { cu: 209000 });
  thu("có chiết khấu 30.000, trả 1 kg lúc chờ (còn 2 kg x 90.000)", [["return", -1, -90000, -4050, T]], 180000, { tien: 270000, ck: 30000, phu: 12150, cu: 282150 });
  thu("điều chỉnh bị từ chối thì không tính", [["return", -1, -100000, -4500, T, "rejected"]], 300000);
  thu("N05 old_amount 0 mà đơn có tiền hàng (số hỏng), không sửa gì", [], 300000, { cu: 0 });
  for (const [ten, cu] of [["old_amount null (đơn hủy trước khi có cột)", null], ["old_amount 0 (đơn chiết khấu hết)", 0], ["thiếu hẳn old_amount", THIEU]]) {
    thu(`N05 ${ten}, không sửa gì`, [], cu === 0 ? 0 : 300000, cu === 0 ? { tien: 0, ck: 300000, phu: 0, cu } : { cu }); if (cu !== 0) thu(`N05 ${ten}, chờ duyệt thì trả 1 kg`, [["return", -1, -100000, -4500, T]], 200000, { cu }); }
  // C08 (29/12/2026): dữ liệu giả cũ ở đây có một dòng khách chịu ghi 5 ngày SAU lúc hủy. Máy chủ không bao giờ để có dòng đó (kiểm bằng PostgreSQL thật ở
  // scripts/kiem_huy_cung_luc.cjs: từ chối, HH86_ADJUST_ONLY_DELIVERED). Còn điều chỉnh mang giờ sau lúc duyệt hủy vài giây là có thật: duyệt cùng lúc, có trước khi hủy.
  thu("C08 trả 1 kg cùng lúc duyệt hủy, giờ duyệt trả SAU giờ duyệt hủy", [["return", -1, -100000, -4500, "2026-11-15T03:00:01.2+00:00"]], 200000);
  thu("C08 tăng giá cùng lúc duyệt hủy", [["price_change", 0, 100000, 4500, "2026-11-15T03:00:02+00:00"]], 400000);
  thu("C08 khách chịu 1 kg rồi bỏ cùng lúc duyệt hủy", [["return", -1, -100000, -4500, T], ["customer_bears", 1, 100000, 4500, "2026-11-15T01:30:00Z"], ["customer_bears", -1, -100000, -4500, "2026-11-15T03:00:01Z"]], 200000);
  thu("C08 khách chịu 1 kg, bỏ sau khi hủy (máy chủ không ghi điều chỉnh)", [["return", -1, -100000, -4500, T], ["customer_bears", 1, 100000, 4500, "2026-11-15T01:30:00Z"]], 300000);
  thu("đơn cũ không có số tiền cũ", [["return", -1, -100000, -4500, T]], 200000, { cu: null }); }

console.log(`Bộ thử Đơn hủy và hoàn: ${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
