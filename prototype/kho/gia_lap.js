// Bản bấm thử màn Kho (24/12/2026): máy chủ GIẢ chạy ngay trong trang. App là mã thật ở app/; ở đây chỉ thay đường mạng.
// Kho được mô phỏng đơn giản (lô cũ xuất trước, bỏ lần ghi, kiểm đếm, hàng vay, một câu hỏi "hàng có về kho không"); luật thật nằm ở các hàm SQL.
// Mọi tên, số đều là giả. Không gửi gì ra mạng, tải lại trang là về như đầu.
(() => {
  "use strict";
  const TODAY = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), ad = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const { T, RPC, U, page } = window.HH86_GIA, r3 = n => Math.round(n * 1000) / 1000, uid = () => crypto.randomUUID();
  const loi = (m, d) => { throw { status: 400, json: { code: "P0001", message: m, details: d || null, hint: null } }; };
  // ---------- Kho giả ----------
  const K = { on: {}, lots: [], moves: [], done: {}, hoi: [], ncc: [{ id: uid(), name: "Xưởng Mẫu Một", is_active: true }, { id: uid(), name: "Xưởng Mẫu Hai", is_active: true }] };
  let seq = 0;
  const sp = s => T.products.find(p => p.sku === s), sum = (f, k = "qty") => r3(K.moves.filter(f).reduce((s, m) => s + m[k], 0));
  const ton = s => sum(m => m.sku === s), con = l => sum(m => m.lot === l.id), nccTen = id => (K.ncc.find(n => n.id === id) || {}).name || null;
  const bat = s => { if (!K.on[s]) loi("HH86_STOCK_OFF"); }, lo = id => K.lots.find(l => l.id === id) || loi("HH86_STOCK_LOT");
  const them = (sku, source, x) => { const l = Object.assign({ id: uid(), sku, source, received_on: TODAY, expires_on: null, party: null, note: null, supplier_id: null, cost: null, order_no: null, seq: ++seq }, x); K.lots.push(l); return l; };
  const ghi = (op, kind, sku, qty, lot, x) => { if (qty) K.moves.push(Object.assign({ id: ++seq, op, kind, sku, qty: r3(qty), lot: lot ? lot.id : null, on: TODAY, at: new Date().toISOString(), reason: null }, x)); };
  // Xuất: lô cũ trước, thiếu thì phần còn lại chưa có lô (tồn âm). Nhập: bù phần chưa có lô trước.
  const xuat = (op, kind, sku, qty, x) => { let q = qty; const lay = []; for (const l of K.lots.filter(l => l.sku === sku).sort((a, b) => a.received_on.localeCompare(b.received_on) || a.seq - b.seq)) { const c = con(l), n = r3(Math.min(c, q)); if (n > 0) { ghi(op, kind, sku, -n, l, x); lay.push([l, n]); q = r3(q - n); } } if (q > 0) ghi(op, kind, sku, -q, null, x); return lay; };
  const bu = (op, l) => { const no = -sum(m => m.sku === l.sku && !m.lot), n = r3(Math.min(no, con(l))); if (n > 0) { ghi(op, "assign", l.sku, n, null); ghi(op, "assign", l.sku, -n, l); } };
  const conNo = l => r3(sum(m => m.op === l.op && m.lot === l.id && m.kind === "borrow_in") - K.moves.filter(m => m.no === l.id).reduce((s, m) => s + m.tra, 0));
  const sauDem = op => { const cuoi = Math.max(...K.moves.filter(m => m.op === op).map(m => m.id)), sk = K.moves.filter(m => m.op === op).map(m => m.sku); return K.moves.some(m => m.counted !== undefined && m.id > cuoi && sk.includes(m.sku)); };
  const tay = ["purchase", "borrow_in", "borrow_return", "borrow_buy", "spoiled", "gift", "sample", "supplier_return", "transfer_out", "transfer_in"], daBo = op => K.moves.some(m => m.vi === op);
  const NCC = id => { if (id && !K.ncc.some(n => n.id === id)) loi("HH86_SUPPLIER_NOT_FOUND"); };
  // Bấm giao: đơn sang Đã giao, có khoản nợ; hàng đang theo dõi thì trừ kho, dòng giao thẳng thì nhập rồi xuất đúng lô của nó (tồn không đổi).
  const giaoDon = (o, op, xuong) => { if (!["draft", "confirmed"].includes(o.status)) loi("HH86_STOCK_ORDER"); Object.assign(o, { status: "delivered", delivered_at: new Date().toISOString(), delivered_by: U });
    const ls = T.order_lines.filter(l => l.order_id === o.id && !l.removed_at && K.on[l.sku]); ls.forEach(l => { const x = (xuong || []).find(r => r.line_id === l.id), g = { order_no: o.order_no, dl: l.id };
      if (!x) return void xuat(op, "sale", l.sku, l.qty_ordered, g); const lot = them(l.sku, "direct", { cost: x.cost, expires_on: x.expires_on, supplier_id: x.supplier_id, order_no: o.order_no }); ghi(op, "direct_in", l.sku, l.qty_ordered, lot, { order_no: o.order_no }); ghi(uid(), "sale", l.sku, -l.qty_ordered, lot, g); });
    T.receivable_balances.push({ id: "r" + o.id, order_id: o.id, customer_id: o.customer_id, source_kind: "order", arisen_on: TODAY, due_on: ad(TODAY, 14), goods_due: o.goods_total, surcharge_due: o.surcharge_total, total_outstanding: o.grand_total, goods_paid: 0, surcharge_paid: 0, voided_at: null }); return ls.map(l => l.sku); };
  const HAM = {
    hh86_kho_giao_thang: x => { x.p_lines.forEach(r => { NCC(r.supplier_id); if (!(r.cost >= 0)) loi("HH86_STOCK_COST"); }); return giaoDon(T.orders.find(o => o.id === x.p_order) || loi("HH86_STOCK_ORDER"), x.p_op, x.p_lines); },
    hh86_kho_bat: x => { if (K.on[x.p_sku]) loi("HH86_STOCK_ALREADY_ON"); K.on[x.p_sku] = TODAY; x.p_lots.forEach(l => ghi(x.p_op, "opening", x.p_sku, l.qty, them(x.p_sku, "opening", { cost: l.cost, expires_on: l.expires_on }))); return [x.p_sku]; },
    hh86_kho_nhap_lo: x => { bat(x.p_sku); NCC(x.p_supplier); const l = them(x.p_sku, "purchase", { cost: x.p_cost, received_on: x.p_received_on, expires_on: x.p_expires_on, note: x.p_note, supplier_id: x.p_supplier }); ghi(x.p_op, "purchase", x.p_sku, x.p_qty, l, { on: x.p_received_on, reason: x.p_note }); bu(x.p_op, l); return [x.p_sku]; },
    hh86_kho_vay: x => { bat(x.p_sku); const l = them(x.p_sku, "borrow", { op: x.p_op, party: x.p_party, cost: x.p_cost, received_on: x.p_received_on, expires_on: x.p_expires_on, note: x.p_note }); ghi(x.p_op, "borrow_in", x.p_sku, x.p_qty, l, { on: x.p_received_on, reason: x.p_note }); bu(x.p_op, l); return [x.p_sku]; },
    hh86_kho_tra_vay: x => { const l = lo(x.p_lot); if (x.p_qty > conNo(l)) loi("HH86_STOCK_BORROW_OVER"); xuat(x.p_op, "borrow_return", l.sku, x.p_qty, { reason: x.p_note }); const m = K.moves.find(m => m.op === x.p_op); m.no = l.id; m.tra = x.p_qty; return [l.sku]; },
    hh86_kho_chuyen_mua: x => { const l = lo(x.p_lot), n = conNo(l); NCC(x.p_supplier); if (n <= 0) loi("HH86_STOCK_BORROW_OVER"); l.cost = x.p_cost; l.supplier_id = x.p_supplier; K.moves.push({ id: ++seq, op: x.p_op, kind: "borrow_buy", sku: l.sku, qty: 0, lot: l.id, on: TODAY, at: new Date().toISOString(), reason: x.p_note, no: l.id, tra: n }); return [l.sku]; },
    hh86_kho_xuat_khac: x => { bat(x.p_sku); if (!x.p_reason) loi("HH86_STOCK_REASON"); xuat(x.p_op, x.p_kind, x.p_sku, x.p_qty, { reason: x.p_reason }); return [x.p_sku]; },
    hh86_kho_chuyen_loai: x => { bat(x.p_from); bat(x.p_to); if (x.p_qty > ton(x.p_from)) loi("HH86_STOCK_NOT_ENOUGH"); xuat(x.p_op, "transfer_out", x.p_from, x.p_qty, { reason: x.p_note }).forEach(([g, n]) => { const l = them(x.p_to, "transfer", { cost: g.cost, received_on: g.received_on, expires_on: g.expires_on }); ghi(x.p_op, "transfer_in", x.p_to, n, l, { reason: x.p_note }); bu(x.p_op, l); }); return [x.p_from, x.p_to]; },
    hh86_kho_tra_xuong: x => { const l = lo(x.p_lot); if (x.p_qty > traDuoc(l)) loi("HH86_STOCK_LOT_RECEIVED"); if (!x.p_reason) loi("HH86_STOCK_REASON"); const n = Math.min(con(l), x.p_qty); ghi(x.p_op, "supplier_return", l.sku, -n, l, { reason: x.p_reason, tx: l.id }); if (x.p_qty > n) { const c = K.moves.length; xuat(x.p_op, "supplier_return", l.sku, r3(x.p_qty - n), { reason: x.p_reason }); K.moves.slice(c).forEach(m => { m.tx = l.id; }); } return [l.sku]; },
    hh86_kho_sua_gia_lo: x => { const l = lo(x.p_lot); if (l.cost !== null && !x.p_note) loi("HH86_STOCK_REASON"); l.cost = x.p_cost; return [l.sku]; },
    hh86_kho_bo: x => { const ds = K.moves.filter(m => m.op === x.p_target); if (!ds.length) loi("HH86_STOCK_OP"); if (daBo(x.p_target)) loi("HH86_STOCK_VOIDED"); if (sauDem(x.p_target)) loi("HH86_STOCK_COUNTED");
      if (ds.some(m => m.qty > 0 && m.kind !== "assign" && con(lo(m.lot)) < m.qty)) loi("HH86_STOCK_LOT_USED"); if (ds[0].kind === "borrow_in" && K.moves.some(m => m.no === ds[0].lot)) loi("HH86_STOCK_BORROW_RETURNED");
      ds.forEach(m => { K.moves.push({ id: ++seq, op: x.p_op, kind: m.kind, sku: m.sku, qty: -m.qty, lot: m.lot, on: TODAY, at: new Date().toISOString(), reason: x.p_reason, vi: x.p_target, no: m.no, tra: m.tra ? -m.tra : undefined, tx: m.tx }); }); return [...new Set(ds.map(m => m.sku))]; },
    hh86_kho_kiem_dem: x => { x.p_rows.forEach(r => { bat(r.sku); if (r.seen !== ton(r.sku)) loi("HH86_STOCK_CHANGED"); }); x.p_rows.forEach(r => { const book = ton(r.sku), d = r3(r.counted - book), c = { counted: r.counted, book, reason: x.p_note };
      if (d < 0) xuat(x.p_op, "count", r.sku, -d); else if (d > 0) { const l = them(r.sku, "count", { cost: (gia(r.sku) || {}).cost }); ghi(x.p_op, "count", r.sku, d, l); bu(x.p_op, l); }
      K.moves.push(Object.assign({ id: ++seq, op: x.p_op, kind: "count", sku: r.sku, qty: 0, lot: null, on: TODAY, at: new Date().toISOString() }, c)); }); return x.p_rows.map(r => r.sku); },
    hh86_kho_tra_loi: x => x.p_rows.map(r => { const h = K.hoi.find(h => h.key === r.key) || loi("HH86_STOCK_REVIEW"); if (r.answer === "yes") { K.hoi.splice(K.hoi.indexOf(h), 1); const l = them(h.sku, "order_return", { cost: (gia(h.sku) || {}).cost, order_no: h.order_no }); ghi(x.p_op, "count", h.sku, h.qty, l, { ve: true, order_no: h.order_no }); bu(x.p_op, l); } else h.state = "no"; return h.sku; }),
  };
  const gia = s => K.lots.filter(l => l.sku === s && ["opening", "purchase"].includes(l.source)).pop();
  const traDuoc = l => ["opening", "purchase"].includes(l.source) ? Math.max(0, r3(sum(m => m.lot === l.id && ["opening", "purchase"].includes(m.kind)) + K.moves.filter(m => m.tx === l.id).reduce((s, m) => s + m.qty, 0))) : 0;
  const dong = st => T.order_lines.filter(l => !l.removed_at && st.includes((T.orders.find(o => o.id === l.order_id) || {}).status)), khach = o => T.customers.find(c => c.id === o.customer_id).name;
  const daDat = s => r3(dong(["confirmed"]).filter(l => l.sku === s).reduce((n, l) => n + l.qty_ordered, 0));
  const DOC = {
    hh86_kho_con_ban: () => Object.keys(K.on).map(sku => ({ sku, ton: ton(sku), dat: daDat(sku), con_ban: r3(ton(sku) - daDat(sku)) })),
    hh86_kho_don: x => T.order_lines.filter(l => l.order_id === x.p_order).map(l => { const ms = K.moves.filter(m => m.dl === l.id), q = f => r3(-ms.filter(f).reduce((s, m) => s + m.qty, 0)), gv = m => m.lot ? lo(m.lot).cost : null, co = m => gv(m) !== null && gv(m) !== undefined;
      return { order_line_id: l.id, sku: l.sku, qty: q(() => true), lot_cost: Math.round(-ms.filter(co).reduce((s, m) => s + m.qty * gv(m), 0)), qty_no_cost: q(m => !co(m)) }; }).filter(r => r.qty),
    hh86_kho_ton: () => Object.keys(K.on).map(sku => ({ sku, ton: ton(sku), started_on: K.on[sku] })),
    hh86_kho_xem: () => ({ hom_nay: TODAY,
      san_pham: T.products.filter(p => K.on[p.sku]).map(p => { const t = ton(p.sku), dat = daDat(p.sku), g = gia(p.sku), n = K.lots.filter(l => l.sku === p.sku && l.source === "purchase").pop(), c = K.moves.filter(m => m.sku === p.sku && m.counted !== undefined).pop();
        return { sku: p.sku, name: p.name, unit: p.base_unit, started_on: K.on[p.sku], ton: t, dat, con_ban: r3(t - dat), gia: g ? g.cost : null, ncc: n ? n.supplier_id : null, dem_ngay: c ? c.on : null }; }),
      chua_bat: T.products.filter(p => !K.on[p.sku]).map(p => ({ sku: p.sku, name: p.name, unit: p.base_unit })),
      don_cho: T.orders.filter(o => o.status === "confirmed" && (!o.delivery_on || o.delivery_on <= TODAY)).map(o => ({ order_id: o.id, order_no: o.order_no, customer: khach(o), delivery_on: o.delivery_on,
        hang: T.order_lines.filter(l => l.order_id === o.id && !l.removed_at).map(l => ({ sku: l.sku, name: sp(l.sku).name, unit: sp(l.sku).base_unit, qty: l.qty_ordered })) })),
      vay: K.lots.filter(l => l.source === "borrow" && conNo(l) > 0).map(l => ({ lot_id: l.id, sku: l.sku, party: l.party, received_on: l.received_on, con_no: conNo(l) })), can_xem: K.hoi, ncc: K.ncc }),
    hh86_kho_mo: x => { bat(x.p_sku); const g = {}, ds = []; K.moves.filter(m => m.sku === x.p_sku).forEach(m => { if (m.kind === "assign") return; const c = g[m.op]; if (c) { c.qty = r3(c.qty + m.qty); if (m.counted !== undefined) { c.counted = m.counted; c.book = m.book; c.bu = false; } return; }
        const d = m.lot ? lo(m.lot) : {}, kia = K.moves.find(y => y.op === m.op && y.sku !== m.sku), no = m.no ? lo(m.no) : null;
        ds.push(g[m.op] = { op: m.op, kind: m.kind, qty: m.qty, moved_on: m.on, created_at: m.at, created_by: U, reason: m.reason, counted: m.counted === undefined ? null : m.counted, book: m.book === undefined ? null : m.book, la_bo: !!m.vi, da_bo: daBo(m.op), bu: m.kind === "count" && m.counted === undefined && !!m.ve, hang_ve: !!m.ve, order_no: m.order_no || null,
          doi_voi: /^transfer/.test(m.kind) && kia ? sp(kia.sku).name : no ? no.party : m.kind === "borrow_in" ? d.party : ["purchase", "supplier_return"].includes(m.kind) ? nccTen(d.supplier_id) : null, bo_duoc: tay.includes(m.kind) && !m.vi && !daBo(m.op) && !sauDem(m.op) }); });
      let t = 0; ds.forEach(d => { d.sau = t = r3(t + d.qty); }); ds.reverse();
      return { sku: x.p_sku, ton: ton(x.p_sku), lo: K.lots.filter(l => l.sku === x.p_sku).sort((a, b) => a.received_on.localeCompare(b.received_on) || a.seq - b.seq).map(l => Object.assign({}, l, { supplier: nccTen(l.supplier_id), con: con(l), nhan: 0, tra_duoc: traDuoc(l) })), bien_dong: ds.slice(0, x.p_limit), tong: ds.length }; },
  };
  const ghiKho = (ten, x) => { const nd = ten + JSON.stringify(x), cu = K.done[x.p_op]; if (cu && cu.nd !== nd) loi("HH86_REQUEST_CONFLICT"); const skus = cu ? cu.skus : [...new Set(HAM[ten](x))]; K.done[x.p_op] = { nd, skus };
    return { op: x.p_op, repeat: !!cu, ton: skus.map(sku => ({ sku, ton: ton(sku) })), thieu: skus.some(s => ton(s) < 0) }; };
  // Dữ liệu đầu: ba sản phẩm đang theo dõi, một lần đếm hôm nay, một lô vay, một câu hỏi chờ trả lời.
  (() => { const [a, b, c] = T.products.map(p => p.sku), op = uid;
    HAM.hh86_kho_bat({ p_op: op(), p_sku: a, p_lots: [{ qty: 10, cost: 300000, expires_on: ad(TODAY, 20) }, { qty: 15, cost: 310000, expires_on: ad(TODAY, 35) }] }); HAM.hh86_kho_bat({ p_op: op(), p_sku: b, p_lots: [{ qty: 12, cost: 255000, expires_on: null }] }); HAM.hh86_kho_bat({ p_op: op(), p_sku: c, p_lots: [] });
    const giao = T.orders.find(o => o.status === "delivered"); xuat(op(), "sale", a, 4, { order_no: giao.order_no, dl: (T.order_lines.find(l => l.order_id === giao.id && l.sku === a) || {}).id });
    HAM.hh86_kho_kiem_dem({ p_op: op(), p_rows: [{ sku: a, counted: 20.5, seen: 21 }], p_note: "Đếm cuối ngày (mẫu)" }); K.hoi.push({ key: "mau:1", kind: "undo", state: "ask", order_id: giao.id, order_no: giao.order_no, customer: khach(giao), sku: a, qty: 4, count_id: seq, counted_on: TODAY, since: TODAY });
    HAM.hh86_kho_nhap_lo({ p_op: op(), p_sku: a, p_qty: 8, p_cost: 305000, p_received_on: TODAY, p_expires_on: null, p_note: null, p_supplier: K.ncc[0].id }); HAM.hh86_kho_vay({ p_op: op(), p_sku: b, p_qty: 5, p_party: "Bạn hàng Mẫu", p_cost: null, p_received_on: TODAY, p_expires_on: null, p_note: null });
    HAM.hh86_kho_xuat_khac({ p_op: op(), p_kind: "gift", p_sku: a, p_qty: 0.5, p_reason: "Biếu khách quen (mẫu)" }); })();

  // ---------- Đường mạng giả ----------
  let role = "owner", mat = "";
  const tra = (status, json, h) => new Response(status === 204 ? null : JSON.stringify(json), { status, headers: Object.assign({ "content-type": "application/json" }, h) });
  function dap(url, pt, than, headers) {
    const u = new URL(url), ten = u.pathname.split("/").pop();
    if (u.pathname.startsWith("/auth/v1/user")) return tra(200, { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" });
    if (u.pathname.startsWith("/auth/")) return tra(200, {});
    let kq;
    if (ten in DOC) kq = DOC[ten](than); else if (ten in HAM) kq = ghiKho(ten, than);
    else if (u.pathname.includes("/rpc/")) kq = ten in RPC ? RPC[ten] : null;
    else if (pt === "PATCH" && ten === "orders" && than.status === "delivered") { const o = T.orders.find(o => "eq." + o.id === u.searchParams.get("id")); giaoDon(o, uid()); return tra(200, { id: o.id }); }
    else if (pt !== "GET" && pt !== "HEAD") return tra(403, { code: "42501", message: window.HH86_MESSAGES["thu.chiKho"] });
    else if (ten === "profiles") { const p = { id: U, full_name: window.HH86_MESSAGES["thu." + role], role, is_active: true }; kq = /pgrst\.object/.test(headers.get("accept") || "") ? p : [p]; }
    else kq = T[ten] !== undefined ? T[ten] : [];
    if (kq === null && /count=exact/.test(headers.get("prefer") || "")) kq = [];
    if (!Array.isArray(kq)) return tra(200, kq);
    const p = page(kq, url, 1000); return tra(200, p.rows, { "content-range": p.range + "/" + p.total });
  }
  window.fetch = async (vao, x = {}) => { const url = typeof vao === "string" ? vao : vao.url, headers = new Headers(x.headers || (vao.headers || {})), ten = new URL(url).pathname.split("/").pop();
    await new Promise(r => setTimeout(r, ten in HAM ? 350 : 60)); const m = ten in HAM ? mat : ""; if (m) { mat = ""; ve(); }
    if (m === "truoc") throw new TypeError("Failed to fetch"); let kq; try { kq = dap(url, x.method || "GET", x.body ? JSON.parse(x.body) : {}, headers); } catch (e) { if (!e || !e.json) throw e; kq = tra(e.status, e.json); }
    if (m === "sau") throw new TypeError("Failed to fetch"); return kq; };
  // Vùng lưu tạm trong bộ nhớ: khung xem không cho dùng localStorage thì app vẫn chạy, và không ghi gì lên máy.
  const kho = () => { const m = new Map(); return { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k), clear: () => m.clear() }; };
  for (const n of ["localStorage", "sessionStorage"]) Object.defineProperty(window, n, { value: kho(), configurable: true });
  const gio = Math.floor(Date.now() / 1000); localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 86400, expires_at: gio + 86400, refresh_token: "r", user: { id: U } }));
  // ---------- Thanh bấm thử ----------
  const M = k => window.HH86_MESSAGES["thu." + k], hash = (location.hash || "").slice(1); if (["owner", "accountant", "sales"].includes(hash)) role = hash;
  function ve() { const b = document.getElementById("thu-thanh"); b.innerHTML = `<b>${M("tieuDe")}</b> <label>${M("vai")} <select id="thu-vai">${["owner", "accountant", "sales"].map(r => `<option value="${r}"${r === role ? " selected" : ""}>${M(r)}</option>`).join("")}</select></label> <label><input type="checkbox" id="thu-mat"${mat ? " checked" : ""}> ${M("mat")}</label>`; }
  document.addEventListener("DOMContentLoaded", () => { const b = document.createElement("div"); b.id = "thu-thanh"; document.body.prepend(b); ve();
    b.addEventListener("change", e => { if (e.target.id === "thu-mat") mat = e.target.checked ? "sau" : ""; else if (e.target.id === "thu-vai") { location.hash = e.target.value; location.reload(); } });
    const cho = setInterval(() => { const n = document.getElementById("tab-kho"); if (n.hidden || document.getElementById("app-shell").hidden) return; clearInterval(cho); n.click(); }, 100); });
})();
