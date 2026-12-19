// Máy chủ giả cho hàm chỉ đọc public.hh86_nghi_trung (Codex 27d793e..70a3fe3 mục III, 19/12/2026): trả các khoản nghi trùng theo
// DỮ LIỆU THẬT của bộ thử, không trả [] mặc định. Cùng loại, cùng khách / đơn / tháng + loại, cùng số tiền, ghi trong 30 phút gần nhất
// (dòng không có created_at là dòng cũ của dữ liệu mẫu: không tính). Dữ liệu giả.
//   nghiTrung(db, body): tính trên một bộ bảng (db.payments, db.orders, ...), như máy chủ giả có lưu (may_chu_gia.cjs).
//   ghiNhan(): cho bộ thử có máy chủ giả KHÔNG lưu: ghi nhận các dòng trình duyệt gửi lên trong phiên trang này (POST vào bảng tiền,
//              đơn, dòng đơn), rồi tính nghi trùng trên đúng các dòng đó (observe(req, url) ở đầu route; rows(body) để trả lời).
function nghiTrung(db, b) {
  b = b || {};
  const since = Date.now() - 30 * 60e3, recent = r => !!r.created_at && Date.parse(r.created_at) > since, amt = Number(b.p_amount);
  const L = b.p_loai, out = [];
  const custOfUse = u => u.customer_id || ((db.payments || []).find(p => p.id === u.payment_id) || {}).customer_id;
  if (L === "payment" || L === "deposit") (db.payments || []).filter(p => p.customer_id === b.p_customer && Number(p.amount) === amt && !!p.is_deposit === (L === "deposit") && recent(p))
    .forEach(p => out.push({ at: p.created_at, amount: Number(p.amount), kind: L, status: p.status || "confirmed" }));
  if (L === "deposit_use") (db.deposit_uses || []).filter(u => custOfUse(u) === b.p_customer && Number(u.amount) === amt && recent(u))
    .forEach(u => out.push({ at: u.created_at, amount: Number(u.amount), kind: L, status: u.status }));
  if (L === "refund") (db.refunds || []).filter(f => f.customer_id === b.p_customer && Number(f.amount) === amt && recent(f))
    .forEach(f => out.push({ at: f.created_at, amount: Number(f.amount), kind: L, status: f.status }));
  if (L === "order_expense") (db.order_expenses || []).filter(e => e.order_id === b.p_order && Number(e.amount) === amt && (!b.p_kind || e.kind === b.p_kind) && recent(e))
    .forEach(e => out.push({ at: e.created_at, amount: Number(e.amount), kind: L, status: null }));
  if (L === "monthly_expense") (db.monthly_expenses || []).filter(e => String(e.month).slice(0, 7) === String(b.p_month).slice(0, 7) && String(e.category_id) === String(b.p_category) && Number(e.amount) === amt && recent(e))
    .forEach(e => out.push({ at: e.created_at, amount: Number(e.amount), kind: L, status: null }));
  if (L === "order") (db.orders || []).filter(o => o.customer_id === b.p_customer && o.status !== "cancelled" && recent(o)).forEach(o => {
    const g = (db.order_lines || []).filter(l => l.order_id === o.id && !l.removed_at)
      .reduce((x, l) => x + Number(l.line_amount !== undefined && l.line_amount !== null ? l.line_amount : Math.round(Number(l.qty_ordered) * Number(l.unit_price))), 0) - Number(o.discount_total || 0);
    if (g === amt) out.push({ at: o.created_at, amount: g, kind: L, status: o.status || "draft" });
  });
  return out.sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 5);
}
const SEEN = new Set(["payments", "order_expenses", "monthly_expenses", "deposit_uses", "refunds", "orders", "order_lines"]);
function ghiNhan() {
  const db = {};
  return {
    db,
    observe(req, u) {
      if (req.method() !== "POST" || !u.pathname.startsWith("/rest/v1/")) return;
      const tbl = u.pathname.split("/").pop(); if (!SEEN.has(tbl)) return;
      let body; try { body = req.postDataJSON(); } catch (_) { return; }
      const now = new Date().toISOString();
      (Array.isArray(body) ? body : [body]).forEach(r => { if (r && typeof r === "object") (db[tbl] = db[tbl] || []).push(Object.assign({ created_at: now }, r)); });
    },
    rows(b) { return nghiTrung(db, b); },
  };
}
module.exports = { nghiTrung, ghiNhan };
// Dùng ở bộ thử có route riêng: mỗi trang (page) một bộ ghi nhận. NT_SEE(req) ở đầu route; NT_ROWS(req) trả lời hh86_nghi_trung.
const PAGES = new WeakMap();
function pageOf(req) { try { return req.frame().page(); } catch (_) { return null; } }
function recOf(req) { const p = pageOf(req) || "khac"; if (typeof p !== "object") return null; if (!PAGES.has(p)) PAGES.set(p, ghiNhan()); return PAGES.get(p); }
function see(req) { const r = recOf(req); if (r) r.observe(req, new URL(req.url())); }
function rowsFor(req) { const r = recOf(req); let b = {}; try { b = req.postDataJSON() || {}; } catch (_) {} return r ? r.rows(b) : []; }
module.exports.see = see; module.exports.rowsFor = rowsFor;
