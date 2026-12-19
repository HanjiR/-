// Máy chủ giả cho hàm hh86_phieu (17/12/2026): dựng câu trả lời từ bảng giả của bài thử trình duyệt
// (orders, order_lines, receivable_balances, products). Chỉ dùng cho bài thử không kiểm số phiếu; số thật do máy chủ tính.
module.exports = function phieuGia(T, body) {
  const id = body && body.p_order, o = (T.orders || []).find(x => x.id === id);
  if (!o) return null;
  const rb = (T.receivable_balances || []).find(r => r.order_id === id && !r.voided_at && (r.source_kind || "order") === "order");
  const lines = (T.order_lines || []).filter(l => l.order_id === id && !l.removed_at).map(l => {
    const p = (T.products || []).find(x => x.sku === l.sku) || { name: l.sku, slip_name: null };
    return { line_id: l.id, sku: l.sku, name: p.name, slip_name: p.slip_name || null, unit: l.unit, qty: l.qty_ordered, price: l.unit_price, gross: l.line_amount, amount: l.line_amount };
  });
  const goods = rb ? Number(rb.goods_due) : o.goods_total, surcharge = rb ? Number(rb.surcharge_due) : o.surcharge_total;
  const paid = rb ? Number(rb.goods_paid) + Number(rb.surcharge_paid) : 0, outstanding = goods + surcharge - paid;
  const qr = o.status === "delivered" && !!rb && outstanding > 0;
  return { order_id: o.id, order_no: o.order_no, status: o.status, delivered_at: o.delivered_at, delivery_on: o.delivery_on,
    surcharge_bp: o.surcharge_bp, discount: o.discount_total || 0, lines, bears_goods: 0, adjusted: false, price_change: 0, discount_applied: o.discount_total || 0, rounding: 0,
    goods, surcharge, total: goods + surcharge, paid, outstanding, due_on: rb ? rb.due_on : null, has_receivable: !!rb,
    lines_match: true, qr, qr_amount: qr ? outstanding : 0 };
};
