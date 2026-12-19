// Máy chủ Supabase giả CÓ LƯU (Codex 0514ca9..2316084 mục 6, 18/12/2026): dùng chung cho các bộ thử trình duyệt.
// Khác các máy chủ giả cũ (trả kết quả cố định): mỗi lần ghi (POST, PATCH) được áp vào db; GET đọc lại từ db,
// lọc theo tham số như PostgREST (cột=eq.x, is.null, in.(...)); câu trả lời của lần ghi là đúng các dòng vừa ghi.
// Ràng buộc duy nhất của mã lần ghi (req_id) trên payments, order_expenses, monthly_expenses (migration 20261218100000_ma_lan_ghi.sql),
// deposit_uses, refunds (20261218300000_ma_lan_ghi_coc_hoan.sql). Máy chủ kiểm mã TRƯỚC mọi chốt (20261218400000_ma_lan_ghi_kiem_truoc.sql):
// mã đã có, nội dung giống -> 400 P0001 "HH86_REQ_ID_DONE"; nội dung khác -> 400 P0001 "HH86_REQ_ID_CONFLICT"; không ghi gì.
// Như máy chủ thật, các dòng trong CÙNG một lần gửi (mảng) được kiểm lần lượt: dòng sau trùng mã dòng trước cũng bị chặn,
// và cả lần gửi bị hủy (không ghi dòng nào).
// Dùng:
//   const gia = require("./may_chu_gia.cjs");
//   const m = gia({ orders: [...], order_lines: [...] }, { drop: (method, table, body, rows) => true|false, reject: (...) => resp|null });
//   trong pg.route: return m.handle(rt, req, u)   (rt đã qua mock_dem nếu cần số đếm)
//   drop: lần ghi ĐÃ áp vào db nhưng phản hồi bị mất (trả 502, như cổng nối hỏng) — "chưa rõ" thật.
//   reject: máy chủ từ chối, không ghi gì (trả đúng câu trả lời hàm đưa ra).
//   delay: số mili giây chờ trước khi xử lý lần ghi (máy chủ chậm).
//   shape: đã ghi, nhưng đổi câu trả lời (ví dụ bỏ một trường) để thử app đọc thiếu trường.
//   late: (method, table, body) => số mili giây | 0. Khác 0: trả NGAY 504 (cổng hết giờ) nhưng giao dịch chỉ hoàn tất SAU số mili giây đó
//         (lần tải lại để đối chiếu ngay sau 504 chưa thấy dòng; Codex 2316084..0785853 mục III).
const REQ_UNIQUE = new Set(["payments", "order_expenses", "monthly_expenses", "deposit_uses", "refunds"]);
// Các trường so khi gửi lại cùng mã (như hàm private.req_id_first của máy chủ).
const REQ_FIELDS = {
  payments: ["customer_id", "amount", "paid_on", "method", "order_id", "is_deposit", "note"],
  order_expenses: ["order_id", "kind", "amount", "note"],
  monthly_expenses: ["month", "category_id", "amount", "note"],
  deposit_uses: ["payment_id", "amount", "order_id", "note"],
  refunds: ["customer_id", "kind", "payment_id", "amount", "method", "reason", "note"],
};
const norm = v => v === undefined || v === null ? null : typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : String(v);
const pgErr = msg => ({ status: 400, json: { code: "P0001", message: msg, details: null, hint: null } });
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

// Kiểu khóa như SQL thật (Codex 0785853..27d793e lỗi 3): bảng khóa số (bigint/smallint identity) trả id là SỐ, bảng còn lại trả uuid (chuỗi).
const NUM_ID = new Set(["settings", "product_costs", "group_prices", "payment_allocations", "order_line_costs", "expense_categories", "month_closes", "backup_log", "audit_log"]);
module.exports = function mayChuGia(tables, opts) {
  opts = opts || {};
  const db = JSON.parse(JSON.stringify(tables));
  let seq = 0;
  const log = [];
  let numSeq = 1000;
  const lateRuns = [];   // giao dịch còn chạy sau 504 (opts.late)
  const newId = tbl => NUM_ID.has(tbl) ? ++numSeq : require("crypto").randomUUID();
  const defaults = {
    // Như cột paid_on mặc định private.vn_today(): ngày của MÁY CHỦ lúc ghi (opts.today để thử qua nửa đêm).
    payments: () => ({ status: "confirmed", is_deposit: false, order_id: null, paid_on: opts.today ? opts.today() : new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), req_id: null }),
    order_expenses: () => ({ note: null, req_id: null }),
    monthly_expenses: () => ({ note: null, req_id: null }),
    deposit_uses: () => ({ customer_id: null, order_id: null, status: "approved", note: null, req_id: null }),
    refunds: () => ({ payment_id: null, note: null, status: "approved", req_id: null }),
    order_lines: () => ({ removed_at: null, price_source: "group", line_amount: null }),
    // Như bảng contacts thật (migration phan1_lan_lien_he): các cột được phép trống trả null.
    contacts: () => ({ contacted_at: new Date().toISOString(), channel: "call", response_code: null, customer_said: null, next_step: null, call_back_on: null,
      promised_pay_on: null, outcome: null, lost_reason: null, care_step: null, created_by: opts.uid || null }),
    orders: () => ({ status: "draft", order_no: 9000 + (++seq), goods_total: 0, surcharge_total: 0, grand_total: 0, discount_total: 0, surcharge_bp: 0,
      delivery_on: null, delivery_place: null, delivered_at: null, delivered_by: null, shipping_payer: "unknown", shipping_cost: null,
      cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, cancelled_by: null,
      proposed_surcharge_bp: null, profit_approved_at: null, profit_approved_by: null, ordered_on: new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10),
      delivery_date_reason: null, created_by: opts.uid || null }),
  };
  const custOfPay = id => ((db.payments || []).find(p => p.id === id) || {}).customer_id;
  function dupOf(tbl, r, rows) {
    const since = Date.now() - 30 * 60e3, amt = Number(r.amount);
    const hit = rows.filter(x => x.created_at && Date.parse(x.created_at) > since && Number(x.amount) === amt && (
      tbl === "payments" ? x.customer_id === r.customer_id && !!x.is_deposit === !!r.is_deposit
      : tbl === "refunds" ? x.customer_id === r.customer_id
      : tbl === "deposit_uses" ? custOfPay(x.payment_id) === custOfPay(r.payment_id)
      : tbl === "order_expenses" ? x.order_id === r.order_id && x.kind === r.kind
      : String(x.month).slice(0, 7) === String(r.month).slice(0, 7) && String(x.category_id) === String(r.category_id)))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    if (!hit) return null;
    const kind = tbl === "payments" ? (hit.is_deposit ? "deposit" : "payment") : { refunds: "refund", deposit_uses: "deposit_use", order_expenses: "order_expense", monthly_expenses: "monthly_expense" }[tbl];
    return { at: hit.created_at, amount: Number(hit.amount), kind, status: hit.status || null };
  }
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
    // Như khóa theo khách của máy chủ thật: lần ghi vào bảng tiền chờ các giao dịch "late" (còn chạy sau 504) xong rồi mới kiểm.
    if (m === "POST" && REQ_UNIQUE.has(tbl) && lateRuns.length) await Promise.all(lateRuns.slice());
    if (m === "POST" && opts.late) {
      const ms = opts.late(m, tbl, body);
      if (ms) {
        const run = new Promise(done => setTimeout(() => { const rows = (Array.isArray(body) ? body : [body]).map(r => Object.assign({ id: newId(tbl), created_at: new Date().toISOString() }, defaults[tbl] ? defaults[tbl]() : {}, r));
          if (!rows.some(r => r.req_id && db[tbl].some(x => x.req_id === r.req_id))) db[tbl].push(...rows);
          lateRuns.splice(lateRuns.indexOf(run), 1); done(); }, ms));
        lateRuns.push(run);
        return rt.fulfill({ status: 504, headers: { "content-type": "text/html" }, body: "<html><body>504 Gateway Time-out</body></html>" });
      }
    }
    let out;
    if (m === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      out = rows.map(r => Object.assign({ id: newId(tbl), created_at: new Date().toISOString() }, defaults[tbl] ? defaults[tbl]() : {}, r));
      // Như chốt deposit_uses_guard: không gửi đơn đích thì máy chủ điền đơn của khoản cọc (Codex 27d793e mục III);
      // hàm kiểm mã chuẩn hóa như vậy TRƯỚC khi so (migration 20261218800000_ma_lan_ghi_chuan_hoa_coc.sql).
      if (tbl === "deposit_uses") out.forEach(r => { if (!r.order_id) { const p = (db.payments || []).find(x => x.id === r.payment_id); r.order_id = p && p.order_id || null; } });
      if (REQ_UNIQUE.has(tbl)) {
        const seen = db[tbl].slice();
        for (const r of out) {
          const x = r.req_id && seen.find(y => y.req_id === r.req_id);
          if (x) return rt.fulfill(pgErr(REQ_FIELDS[tbl].every(k => norm(x[k]) === norm(r[k])) ? "HH86_REQ_ID_DONE" : "HH86_REQ_ID_CONFLICT"));
          // Chốt nghi trùng trong giao dịch ghi (migration 20261219100000_nghi_trung_trong_giao_dich.sql): mã mới, chưa xác nhận
          // (dup_ok khác true) mà có khoản cùng khách / đơn + loại / tháng + loại, cùng số tiền trong 30 phút -> từ chối, kèm khoản cũ.
          const dup = r.req_id && r.dup_ok !== true ? dupOf(tbl, r, seen) : null;
          if (dup) return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_NGHI_TRUNG", details: JSON.stringify(dup), hint: null } });
          seen.push(r);
        }
      }
      // Như chốt của order_line_costs: máy chủ tự điền mã hàng theo dòng đơn; chủ ghi thì nguồn là "owner".
      if (tbl === "order_line_costs") out.forEach(r => { if (!r.sku) { const l = (db.order_lines || []).find(x => x.id === r.order_line_id); r.sku = l ? l.sku : null; }
        if (!r.source) r.source = "owner"; if (r.kind === undefined) r.kind = null; if (r.adjustment_id === undefined) r.adjustment_id = null; });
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
  // Cảnh báo nghi trùng như hàm public.hh86_nghi_trung (18/12/2026): cùng loại, cùng khách / đơn / tháng + loại, cùng số tiền,
  // ghi trong 30 phút gần nhất (dòng không có created_at là dòng cũ của dữ liệu mẫu: không tính).
  function nghiTrung(b) {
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
      const g = (db.order_lines || []).filter(l => l.order_id === o.id && !l.removed_at).reduce((x, l) => x + Number(l.line_amount || 0), 0) - Number(o.discount_total || 0);
      if (g === amt) out.push({ at: o.created_at, amount: g, kind: L, status: o.status });
    });
    return out.sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 5);
  }
  return { db, log, handle, nghiTrung };
};
