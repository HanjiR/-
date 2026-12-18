// Máy chủ Supabase giả CÓ LƯU (Codex 0514ca9..2316084 mục 6, 18/12/2026): dùng chung cho các bộ thử trình duyệt.
// Khác các máy chủ giả cũ (trả kết quả cố định): mỗi lần ghi (POST, PATCH) được áp vào db; GET đọc lại từ db,
// lọc theo tham số như PostgREST (cột=eq.x, is.null, in.(...)); câu trả lời của lần ghi là đúng các dòng vừa ghi.
// Ràng buộc duy nhất của mã lần ghi (req_id) trên payments, order_expenses, monthly_expenses (migration 20261218100000_ma_lan_ghi.sql),
// deposit_uses, refunds (20261218300000_ma_lan_ghi_coc_hoan.sql): gửi lại cùng mã thì 409, mã 23505, tên ràng buộc <bảng>_req_id_key, không ghi gì.
// Dùng:
//   const gia = require("./may_chu_gia.cjs");
//   const m = gia({ orders: [...], order_lines: [...] }, { drop: (method, table, body, rows) => true|false, reject: (...) => resp|null });
//   trong pg.route: return m.handle(rt, req, u)   (rt đã qua mock_dem nếu cần số đếm)
//   drop: lần ghi ĐÃ áp vào db nhưng phản hồi bị mất (trả 502, như cổng nối hỏng) — "chưa rõ" thật.
//   reject: máy chủ từ chối, không ghi gì (trả đúng câu trả lời hàm đưa ra).
//   delay: số mili giây chờ trước khi xử lý lần ghi (máy chủ chậm).
//   shape: đã ghi, nhưng đổi câu trả lời (ví dụ bỏ một trường) để thử app đọc thiếu trường.
const REQ_UNIQUE = new Set(["payments", "order_expenses", "monthly_expenses", "deposit_uses", "refunds"]);
const RESERVED = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);
const GW = { status: 502, headers: { "content-type": "text/html" }, body: "<html><body>502 Bad Gateway</body></html>" };

function match(row, sp) {
  for (const [k, v] of sp.entries()) {
    if (RESERVED.has(k)) continue;
    const val = row[k];
    if (v.startsWith("eq.")) { if (val === null || val === undefined || String(val) !== v.slice(3)) return false; }
    else if (v === "is.null") { if (val !== null && val !== undefined) return false; }
    else if (v.startsWith("in.(")) { const xs = v.slice(4, -1).split(",").map(s => s.replace(/^"|"$/g, "")); if (!xs.includes(String(val))) return false; }
    else if (v.startsWith("neq.")) { if (String(val) === v.slice(4)) return false; }
  }
  return true;
}

module.exports = function mayChuGia(tables, opts) {
  opts = opts || {};
  const db = JSON.parse(JSON.stringify(tables));
  let seq = 0;
  const log = [];
  const defaults = {
    payments: () => ({ status: "confirmed", is_deposit: false, order_id: null, paid_on: new Date().toISOString().slice(0, 10), req_id: null }),
    order_expenses: () => ({ note: null, req_id: null }),
    monthly_expenses: () => ({ note: null, req_id: null }),
    deposit_uses: () => ({ customer_id: null, order_id: null, status: "approved", note: null, req_id: null }),
    refunds: () => ({ payment_id: null, note: null, status: "approved", req_id: null }),
    order_lines: () => ({ removed_at: null, price_source: "group", line_amount: null }),
    orders: () => ({ status: "draft", order_no: 9000 + (++seq), goods_total: 0, surcharge_total: 0, grand_total: 0, discount_total: 0, surcharge_bp: 0,
      delivery_on: null, delivery_place: null, delivered_at: null, delivered_by: null, shipping_payer: "unknown", shipping_cost: null,
      cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, cancelled_by: null,
      proposed_surcharge_bp: null, profit_approved_at: null, profit_approved_by: null, ordered_on: new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10),
      delivery_date_reason: null, created_by: opts.uid || null }),
  };
  async function handle(rt, req, u) {
    const tbl = u.pathname.split("/").pop(), m = req.method(), sp = u.searchParams;
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (!db[tbl]) db[tbl] = [];
    if (m === "GET" || m === "HEAD") {
      if (tbl === "settings") { const st = Array.isArray(db.settings) ? db.settings : [db.settings]; return rt.fulfill({ json: single ? st[0] : st }); }
      const rows = db[tbl].filter(r => match(r, sp));
      if (single) return rows.length === 1 ? rt.fulfill({ json: rows[0] }) : rt.fulfill({ status: 406, json: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null } });
      return rt.fulfill({ json: rows });
    }
    const body = req.postDataJSON();
    log.push({ m, tbl, body });
    if (opts.delay) { const ms = opts.delay(m, tbl, body, db); if (ms) await new Promise(r => setTimeout(r, ms)); }
    if (opts.reject) { const r = opts.reject(m, tbl, body, db); if (r) return rt.fulfill(r); }
    let out;
    if (m === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      if (REQ_UNIQUE.has(tbl)) {
        for (const r of rows) if (r.req_id && db[tbl].some(x => x.req_id === r.req_id))
          return rt.fulfill({ status: 409, json: { code: "23505", message: `duplicate key value violates unique constraint "${tbl}_req_id_key"`, details: `Key (req_id)=(${r.req_id}) already exists.`, hint: null } });
      }
      out = rows.map(r => Object.assign({ id: tbl + "-" + (++seq), created_at: new Date().toISOString() }, defaults[tbl] ? defaults[tbl]() : {}, r));
      if (tbl === "order_lines") out.forEach(r => { if (r.line_amount === null) r.line_amount = Math.round(Number(r.qty_ordered) * Number(r.unit_price)); });
      db[tbl].push(...out);
    } else if (m === "PATCH") {
      out = db[tbl].filter(r => match(r, sp));
      out.forEach(r => { Object.assign(r, body);
        // Máy chủ thật tính tiền đơn khi xác nhận/giao: tổng các dòng còn lại − chiết khấu (bài thử không có thu thêm).
        if (tbl === "orders" && body.status) { const g = db.order_lines.filter(l => l.order_id === r.id && !l.removed_at).reduce((x, l) => x + Number(l.line_amount || 0), 0) - Number(r.discount_total || 0);
          r.goods_total = g; r.grand_total = g + Number(r.surcharge_total || 0); } if (tbl === "order_lines" && ("qty_ordered" in body || "unit_price" in body)) r.line_amount = Math.round(Number(r.qty_ordered) * Number(r.unit_price)); });
    } else return rt.fulfill({ status: 405, json: { code: "PGRST000", message: "method" } });
    if (opts.drop && opts.drop(m, tbl, body, out)) return rt.fulfill(GW);
    // shape: máy chủ ĐÃ ghi nhưng câu trả lời khác (thiếu trường…): hàm nhận bản sao các dòng, trả các dòng sẽ gửi về.
    if (opts.shape) out = opts.shape(m, tbl, body, JSON.parse(JSON.stringify(out))) || out;
    if (single) return out.length === 1 ? rt.fulfill({ status: m === "POST" ? 201 : 200, json: out[0] }) : rt.fulfill({ status: 406, json: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null } });
    return rt.fulfill({ status: m === "POST" ? 201 : 200, json: out });
  }
  return { db, log, handle };
};
