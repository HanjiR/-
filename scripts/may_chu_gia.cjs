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
const REQ_UNIQUE = new Set(["payments", "order_expenses", "monthly_expenses", "deposit_uses", "refunds", "return_shippings", "returned_goods"]);
// Bảng có chốt khóa khác (đơn trùng theo khách, số gốc theo dòng đơn): lần ghi chờ giao dịch ghi muộn còn chạy (R07).
const LOCKED = new Set(["orders", "order_lines", "order_adjustments"]);
// Các trường so khi gửi lại cùng mã (như hàm private.req_id_first của máy chủ).
const REQ_FIELDS = {
  payments: ["customer_id", "amount", "paid_on", "method", "order_id", "is_deposit", "note"],
  order_expenses: ["order_id", "kind", "amount", "note"],
  monthly_expenses: ["month", "category_id", "amount", "note"],
  deposit_uses: ["payment_id", "amount", "order_id", "note"],
  refunds: ["customer_id", "kind", "payment_id", "amount", "method", "reason", "note"],
  // migration 20261227200000_ma_lan_ghi_cuoc_hang_ve.sql
  return_shippings: ["order_id", "payer_case", "amount", "method", "note"],
  returned_goods: ["order_id", "order_line_id", "adjustment_id", "reversal_id", "qty", "condition", "payer", "note"],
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
  const lateLog = [];    // kết quả các giao dịch ghi muộn: bảng, lỗi chốt (nếu bị từ chối)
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
    if (tbl === "return_shippings") {   // 20261228470000; "Khách tự trả" không có số tiền thì không hỏi
      const x = r.amount ? rows.filter(y => y.created_at && Date.parse(y.created_at) > since && !y.voided_at && y.order_id === r.order_id && y.payer_case === r.payer_case && Number(y.amount) === amt).pop() : null;
      return x ? { at: x.created_at, amount: Number(x.amount), kind: "shipping" } : null;
    }
    if (tbl === "returned_goods") {
      const x = rows.filter(y => y.created_at && Date.parse(y.created_at) > since && !y.voided_at && y.order_line_id === r.order_line_id && Number(y.qty) === Number(r.qty) && y.condition === r.condition).pop();
      return x ? { at: x.created_at, qty: Number(x.qty), kind: "returned" } : null;
    }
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
  const fail = r => ({ err: r });
  // Số gốc của đơn, như private.don_khop (migration 20261227100000_so_goc.sql): chỉ so các mục được gửi. Trả câu trả lời từ chối, hoặc null.
  function gocSai(tbl, r, goc) {
    if (goc === undefined || goc === null) return null;
    if (tbl === "balance_checks" || tbl === "order_adjustments") return null;   // số nợ do bài thử tự dựng; điều chỉnh: xem dieuChinhSai
    const l0 = (db.order_lines || []).find(x => x.id === (tbl === "order_line_costs" ? r.order_line_id : r.id));
    const o = (db.orders || []).find(x => x.id === (tbl === "orders" ? r.id : tbl === "order_lines" ? r.order_id || (l0 && l0.order_id) : l0 && l0.order_id)); if (!o) return pgErr("HH86_BAD_INPUT");
    const ls = (db.order_lines || []).filter(x => x.order_id === o.id && !x.removed_at), n = v => v === null || v === undefined ? null : Number(v), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const dong = l => { const a = (db.order_adjustments || []).filter(x => x.order_line_id === l.id && ["approved", "pending"].includes(x.status));
      return [l.id, l.sku, Math.round(Number(l.qty_ordered) * 1000) + a.reduce((s, x) => s + Math.round(Number(x.qty_change || 0) * 1000), 0), Number(l.line_amount || 0) + a.reduce((s, x) => s + Number(x.goods_change || 0), 0)]; };
    const gia = l => { const c = (db.order_line_costs || []).filter(x => x.order_line_id === l.id && x.sku === l.sku && !x.adjustment_id).sort((a, b) => a.id - b.id).pop(); return c ? Number(c.unit_cost) : null; };
    const xep = xs => xs.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const nay = { giao: () => (goc.giao ? Date.parse(goc.giao) : null) === (o.delivered_at ? Date.parse(o.delivered_at) : null), tong: () => eq(n(goc.tong), n(o.grand_total)), chiet_khau: () => eq(n(goc.chiet_khau), n(o.discount_total || 0)), cuoc: () => eq(n(goc.cuoc), n(o.shipping_cost)), ngay: () => eq(goc.ngay || null, o.delivery_on || null),
      ly_do_ngay: () => (goc.ly_do_ngay || "") === (o.delivery_date_reason || ""), dong: () => eq(xep(goc.dong.map(d => [d.id, d.sku, Math.round(Number(d.qty) * 1000), Number(d.goods)])), xep(ls.map(dong)))
        && goc.dong.every(d => !("unit_price" in d) || n(d.unit_price) === n((ls.find(l => l.id === d.id) || {}).unit_price)),
      gia_von: () => eq(xep(Object.entries(goc.gia_von).map(([k, v]) => [k, n(v)])), xep(ls.map(l => [l.id, gia(l)]))) };
    if (!Object.keys(goc).length || Object.keys(goc).some(k => !nay[k])) return pgErr("HH86_BAD_INPUT");
    return Object.keys(goc).every(k => nay[k]()) ? null : pgErr("HH86_DU_LIEU_DA_DOI");
  }
  // Như private.dieu_chinh_khop (migration 20261228400000): lần giao và mọi điều chỉnh của đơn như người dùng đã thấy; bỏ qua các bản ghi cùng mã lần gửi.
  const cungLuc = (a, b) => (a ? Date.parse(a) : null) === (b ? Date.parse(b) : null);
  function dieuChinhSai(oid, goc, req) {
    if (!goc || !Object.keys(goc).length || Object.keys(goc).some(k => !["giao", "lich"].includes(k)) || ("lich" in goc && !Array.isArray(goc.lich))) return pgErr("HH86_BAD_INPUT");
    const o = (db.orders || []).find(x => x.id === oid), ls = new Set((db.order_lines || []).filter(l => l.order_id === oid).map(l => l.id));
    const nay = (db.order_adjustments || []).filter(a => ls.has(a.order_line_id) && !(req && a.req_id === req)).map(a => a.id + ":" + a.status);
    return ("giao" in goc && !cungLuc(goc.giao, o && o.delivered_at)) || ("lich" in goc && JSON.stringify([...new Set(goc.lich)].sort()) !== JSON.stringify(nay.sort())) ? pgErr("HH86_DU_LIEU_DA_DOI") : null;
  }
  // Tiền hàng của một điều chỉnh như máy chủ thật: dựng đơn (dòng, chiết khấu, các điều chỉnh đã có) bằng L.buildModel rồi gọi L.adjustGoods.
  // truoc: các bản ghi đứng trước trong cùng lần gửi (chuyển kg giữa hai dòng thì phần thêm lấy đúng tiền phần bớt).
  function serverGoods(l, r, truoc) {
    require("../app/js/logic.js"); const L = globalThis.HH86Logic;
    const o = (db.orders || []).find(x => x.id === l.order_id); if (!o) return Math.round(Number(r.qty_change) * Number(r.unit_price));
    const lines = (db.order_lines || []).filter(x => x.order_id === o.id), ids = new Set(lines.map(x => x.id));
    const st = Array.isArray(db.settings) ? db.settings[0] : db.settings;
    const prods = [...new Set(lines.map(x => x.sku).concat(r.sku))].map(sku => Object.assign({ sku, name: sku, slip_name: null, base_unit: "kg", is_active: true },
      (db.products || []).find(p => p.sku === sku) || {}, { is_active: true }));
    const raw = { settings: Object.assign({ default_surcharge_bp: 0, long_ago_factor_pct: 100, hide_days: 0 }, st || {}), groups: [], products: prods, groupPrices: [],
      customers: [{ id: o.customer_id, code: "X", name: "X", group_code: null, owner_id: null, status: "active" }], promises: [],
      orders: [Object.assign({ discount_total: 0, surcharge_bp: 0, goods_total: 0, surcharge_total: 0, grand_total: 0 }, o)], lines, balances: [], profiles: [],
      payments: [], allocations: [], credits: [], adjustments: (db.order_adjustments || []).concat(truoc || []).filter(a => ids.has(a.order_line_id)), releases: [], reversals: [], refunds: [],
      productCosts: [], lineCosts: [], expenses: [], shippings: [], feeLinks: [], returned: [], damageLinks: [], rgCosts: {} };
    const D = L.buildModel(raw, new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10));
    const m = D.customers.flatMap(c => c.orders).find(x => x.id === o.id);
    const g = m && L.adjustGoods(m, { lineId: l.id, kind: r.kind, sku: r.sku, price: Number(r.unit_price), qty: Number(r.qty_change), goods: r.goods_change, id: r.id, at: r.created_at, by: r.created_by, status: r.status });
    return g === null || g === undefined ? Math.round(Number(r.qty_change) * Number(r.unit_price)) : g;
  }
  // Ghi (POST) một lần: kiểm như các chốt của máy chủ thật rồi áp vào db. Trả { out } (các dòng vừa ghi) hoặc { err } (câu trả lời lỗi,
  // không ghi gì). Dùng chung cho đường thường và đường ghi muộn sau 504 (R07).
  let gioCuoi = 0;
  function applyPost(tbl, body0) {
      if (!db[tbl]) db[tbl] = [];
      const rows0 = Array.isArray(body0) ? body0 : [body0];
      for (const r of rows0) { const x = gocSai(tbl, r, r.so_goc); if (x) return fail(x); }
      const rows = rows0.map(({ so_goc, ...r }) => r);   // cột so_goc luôn trống sau khi ghi
      // Một lần gửi: một giờ ghi, như now() của một giao dịch; hai lần gửi không bao giờ trùng giờ.
      gioCuoi = Math.max(Date.now(), gioCuoi + 1); const gioGui = new Date(gioCuoi).toISOString();
      let out = rows.map(r => Object.assign({ id: newId(tbl), created_at: gioGui }, defaults[tbl] ? defaults[tbl]() : {}, r));
      // Như chốt deposit_uses_guard: không gửi đơn đích thì máy chủ điền đơn của khoản cọc (Codex 27d793e mục III);
      // hàm kiểm mã chuẩn hóa như vậy TRƯỚC khi so (migration 20261218800000_ma_lan_ghi_chuan_hoa_coc.sql).
      if (tbl === "deposit_uses") out.forEach(r => { if (!r.order_id) { const p = (db.payments || []).find(x => x.id === r.payment_id); r.order_id = p && p.order_id || null; } });
      if (REQ_UNIQUE.has(tbl)) {
        const seen = db[tbl].slice();
        for (const r of out) {
          const x = r.req_id && seen.find(y => y.req_id === r.req_id);
          if (x) return fail(pgErr(REQ_FIELDS[tbl].every(k => norm(x[k]) === norm(r[k])) ? "HH86_REQ_ID_DONE" : "HH86_REQ_ID_CONFLICT"));
          // Chốt nghi trùng trong giao dịch ghi (migration 20261219100000_nghi_trung_trong_giao_dich.sql): mã mới, chưa xác nhận
          // (dup_ok khác true) mà có khoản cùng khách / đơn + loại / tháng + loại, cùng số tiền trong 30 phút -> từ chối, kèm khoản cũ.
          const dup = r.req_id && r.dup_ok !== true ? dupOf(tbl, r, seen) : null;
          if (dup) return fail({ status: 400, json: { code: "P0001", message: "HH86_NGHI_TRUNG", details: JSON.stringify(dup), hint: null } });
          seen.push(r);
        }
      }
      // Như chốt của order_line_costs: máy chủ tự điền mã hàng theo dòng đơn; chủ ghi thì nguồn là "owner".
      if (tbl === "order_line_costs") out.forEach(r => { if (!r.sku) { const l = (db.order_lines || []).find(x => x.id === r.order_line_id); r.sku = l ? l.sku : null; }
        if (!r.source) r.source = "owner"; if (r.kind === undefined) r.kind = null; if (r.adjustment_id === undefined) r.adjustment_id = null; });
      if (tbl === "order_lines") out.forEach(r => { if (r.line_amount === null) r.line_amount = Math.round(Number(r.qty_ordered) * Number(r.unit_price)); });
      // Như chốt z_dup_check (migration 20261220200000): ngay sau lệnh thêm dòng hàng của đơn nháp có mã lần ghi, chưa "Vẫn ghi":
      // đơn khác cùng khách, chưa hủy, có dòng, tạo trong 30 phút, cùng tiền hàng sau chiết khấu -> từ chối cả lệnh, kèm đơn cũ.
      if (tbl === "order_lines") {
        const goodsOf = (oid, extra) => (db.order_lines || []).concat(extra || []).filter(l => l.order_id === oid && !l.removed_at).reduce((x, l) => x + Number(l.line_amount || 0), 0);
        for (const oid of [...new Set(out.map(r => r.order_id))]) {
          const o = (db.orders || []).find(x => x.id === oid);
          if (!o || !o.req_id || o.status !== "draft" || o.dup_ok === true) continue;
          const g = goodsOf(oid, out) - Number(o.discount_total || 0), since = Date.now() - 30 * 60e3;
          const hit = (db.orders || []).filter(y => y.id !== oid && y.customer_id === o.customer_id && y.status !== "cancelled" && y.created_at && Date.parse(y.created_at) > since
            && (db.order_lines || []).some(l => l.order_id === y.id && !l.removed_at) && goodsOf(y.id) - Number(y.discount_total || 0) === g)
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
          if (hit) return fail({ status: 400, json: { code: "P0001", message: "HH86_NGHI_TRUNG", hint: null,
            details: JSON.stringify({ at: hit.created_at, amount: goodsOf(hit.id) - Number(hit.discount_total || 0), kind: "order", status: hit.status }) } });
        }
      }
      if (tbl === "orders") {
        for (const r of out) { const x = r.req_id && (db.orders || []).find(y => y.req_id === r.req_id);
          if (x) return fail(pgErr(x.id === r.id && x.customer_id === r.customer_id ? "HH86_REQ_ID_DONE" : "HH86_REQ_ID_CONFLICT")); }
        out.forEach(r => { if (r.dup_ok === undefined) r.dup_ok = false; if (r.req_id === undefined) r.req_id = null; });
      }
      // Như chốt a0_base_check (migration 20261220200000): giao thiếu, giao nhầm, đổi giá, Sửa ghi sai có mã lần gửi: mã đã có ở lần gửi
      // trước -> DONE / CONFLICT; số gốc lúc mở ô khác số hiện tại của dòng (số lượng, tiền hàng; đã duyệt hoặc chờ duyệt) -> HH86_DU_LIEU_DA_DOI.
      // Như máy chủ thật: thay đổi tiền hàng của điều chỉnh số lượng = số lượng × đơn giá (giá của dòng nếu không gửi).
      if (tbl === "order_adjustments") {
        // Giá trị GỬI LÊN của từng dòng (trước khi máy chủ điền mã hàng, đơn giá, tiền hàng): chốt mã lần gửi so trên các giá trị này.
        const sent = rows.map(r => Object.assign({}, r));
        const KINDS = ["entry_fix", "short", "wrong_item", "price_change"];
        const prev = (db.order_adjustments || []).slice();
        for (const [i, r] of out.entries()) {
          if (!r.req_id || !KINDS.includes(r.kind)) continue;
          if (prev.some(x => x.req_id === r.req_id)) {
            // R05 (Codex soát ae40cd8..f9b676b): so ĐỦ các trường như private.adjustments_base_check: dòng đơn, loại, số lượng luôn so;
            // mã hàng, đơn giá, tiền hàng so khi lần gửi lại có gửi; lý do so sau khi bỏ khoảng trắng (rỗng = không có).
            const q = sent[i], has = v => v !== undefined && v !== null;
            const same = prev.some(x => x.req_id === r.req_id && x.order_line_id === q.order_line_id && x.kind === q.kind && Number(x.qty_change) === Number(q.qty_change)
              && (!has(q.sku) || x.sku === q.sku) && (!has(q.unit_price) || Number(x.unit_price) === Number(q.unit_price))
              && (!has(q.goods_change) || Number(x.goods_change) === Number(q.goods_change)) && norm(x.reason) === norm(q.reason));
            return fail(pgErr(same ? "HH86_REQ_ID_DONE" : "HH86_REQ_ID_CONFLICT"));
          }
          if (r.base_qty === undefined || r.base_qty === null || r.base_goods === undefined || r.base_goods === null) return fail(pgErr("HH86_BAD_INPUT"));
          const l = (db.order_lines || []).find(x => x.id === r.order_line_id); if (!l) return fail(pgErr("HH86_BAD_INPUT"));
          const xem = rows0[i].so_goc; if (xem !== undefined && xem !== null) { const x = dieuChinhSai(l.order_id, xem, r.req_id); if (x) return fail(x); }
          const adj = prev.filter(x => x.order_line_id === l.id && (x.status === "approved" || x.status === "pending") && x.req_id !== r.req_id);
          const q = Math.round(Number(l.qty_ordered) * 1000) + adj.reduce((s, x) => s + Math.round(Number(x.qty_change || 0) * 1000), 0);
          const g = Number(l.line_amount || 0) + adj.reduce((s, x) => s + Number(x.goods_change || 0), 0);
          if (q !== Math.round(Number(r.base_qty) * 1000) || g !== Number(r.base_goods)) return fail(pgErr("HH86_DU_LIEU_DA_DOI"));
        }
        // R06: tiền hàng của điều chỉnh tính như private.adjust_amounts (sau chốt số gốc): mã hàng, đơn giá thiếu thì lấy của dòng;
        // giao thiếu, trả hàng, giao nhầm, Sửa ghi sai: tính lại (bớt theo phần đã bán, phân bổ chiết khấu, làm tròn kiểu PostgreSQL),
        // bỏ số gửi lên; đổi giá giữ số gửi lên. Dùng L.adjustGoods (bộ ngẫu nhiên R10 đối chiếu hàm này với máy chủ thật).
        for (const r of out) {
          const l = (db.order_lines || []).find(x => x.id === r.order_line_id); if (!l) continue;
          if (r.sku === undefined || r.sku === null) r.sku = l.sku;
          if (r.unit_price === undefined || r.unit_price === null) r.unit_price = l.unit_price;
          if (["short", "return", "wrong_item", "entry_fix"].includes(r.kind)) r.goods_change = serverGoods(l, r, out.slice(0, out.indexOf(r)));
          else if (r.goods_change === undefined || r.goods_change === null) r.goods_change = 0;
        }
      }
      db[tbl].push(...out);
      return { out };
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
    // log.body là nội dung ghi thật; số gốc để riêng ở log.goc (của dòng đầu có gửi).
    const nguyen = req.postDataJSON(), bo = x => { if (!x || typeof x !== "object") return x; const { so_goc, ...r } = x; return r; }, body = Array.isArray(nguyen) ? nguyen.map(bo) : bo(nguyen);
    log.push({ m, tbl, body, goc: ([].concat(nguyen).find(x => x && x.so_goc) || {}).so_goc || null });
    if (opts.delay) { const ms = opts.delay(m, tbl, body, db); if (ms) await new Promise(r => setTimeout(r, ms)); }
    if (opts.reject) { const r = opts.reject(m, tbl, body, db); if (r) return rt.fulfill(r); }
    // Như khóa theo khách của máy chủ thật: lần ghi vào bảng tiền chờ các giao dịch "late" (còn chạy sau 504) xong rồi mới kiểm.
    // R07 (Codex soát ae40cd8..f9b676b): mọi lần ghi có chốt khóa ở máy chủ thật (bảng tiền: theo khách; đơn, dòng hàng: theo khách;
    // điều chỉnh: theo dòng đơn) chờ các giao dịch "late" còn chạy xong rồi mới kiểm.
    if (m === "POST" && (REQ_UNIQUE.has(tbl) || LOCKED.has(tbl)) && lateRuns.length) await Promise.all(lateRuns.slice());
    if (m === "POST" && opts.late) {
      const ms = opts.late(m, tbl, body);
      if (ms) {
        // R07: giao dịch ghi muộn đi qua ĐÚNG hàm ghi của đường thường (đủ các chốt: mã lần ghi, nghi trùng, đơn trùng, số gốc,
        // tính tiền); chỉ khác lúc hoàn tất và câu trả lời (504 ngay). Bị chốt từ chối thì không ghi gì, như giao dịch thật bị hủy.
        const run = new Promise(done => setTimeout(() => { const r = applyPost(tbl, nguyen); lateLog.push({ tbl, err: r.err ? r.err.json.message : null });
          lateRuns.splice(lateRuns.indexOf(run), 1); done(); }, ms));
        lateRuns.push(run);
        return rt.fulfill({ status: 504, headers: { "content-type": "text/html" }, body: "<html><body>504 Gateway Time-out</body></html>" });
      }
    }
    let out;
    if (m === "POST") {
      const r = applyPost(tbl, nguyen);
      if (r.err) return rt.fulfill(r.err);
      out = r.out;
    } else if (m === "PATCH") {
      out = db[tbl].filter(r => match(r, sp));
      for (const r of out) { const x = gocSai(tbl, r, nguyen.so_goc); if (x) return rt.fulfill(x); }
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
  // Cảnh báo nghi trùng như hàm public.hh86_nghi_trung: tính trên đúng dữ liệu máy chủ giả đang lưu (nghi_trung_gia.cjs).
  const nghiTrung = b => require("./nghi_trung_gia.cjs").nghiTrung(db, b);
  return { db, log, lateLog, handle, nghiTrung, applyPost };
};
