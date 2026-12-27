// Máy chủ giả và dữ liệu giả cho bài thử bố cục (scripts/thu_trinh_duyet_bo_cuc.cjs) và script chụp ảnh (docs/giao-dien-may-tinh/chup.cjs).
// Mở app THẬT trong app/. Mọi tên, số điện thoại, số tiền là dữ liệu giả. Mỗi trang có bản dữ liệu riêng (taoDuLieu).
const http = require("http"), fs = require("fs"), path = require("path");
const dem = require("./mock_dem.cjs");
const APP = process.env.HH86_APP || path.join(__dirname, "..", "app");
const taoMay = () => http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  r.setHeader("content-type", { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" }[path.extname(f)] || "text/html");
  r.end(fs.readFileSync(f));
});

const U = "11111111-1111-1111-1111-111111111111";
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const ad = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const TEN = ["Quán Mẫu Sóng Biển", "Nhà hàng Giả Định", "Chị Mẫu Một", "Bếp Thử Nghiệm", "Anh Mẫu Hai", "Quán Ví Dụ 24h", "Cô Mẫu Ba", "Nhà hàng Mẫu Gió Khơi",
  "Đại lý Giả Phố Cũ", "Chị Mẫu Tư", "Quán Thử Bờ Kè", "Anh Mẫu Năm", "Tiệm Ví Dụ Góc Phố", "Bếp Mẫu Nhà Lá", "Cô Mẫu Sáu", "Nhà hàng Thử Hải Âu",
  "Chị Mẫu Bảy", "Quán Giả Ngã Ba", "Anh Mẫu Tám", "Đại lý Mẫu Chợ Đêm", "Cô Mẫu Chín", "Quán Mẫu Cây Bàng"];
const SP = [["SP01", "Chả mực mẫu loại 1", 380000, 300000], ["SP02", "Chả mực mẫu loại 2", 320000, 255000], ["SP03", "Chả cá mẫu", 180000, 135000],
  ["SP04", "Mực ống mẫu", 260000, 205000], ["SP05", "Tôm nõn mẫu", 420000, 345000], ["SP06", "Nem hải sản mẫu", 150000, 112000]];
function taoDuLieu() {
  const T = { customers: [], orders: [], order_lines: [], order_line_costs: [], receivable_balances: [], payments: [], payment_allocations: [], contacts: [], balance_checks: [], customer_credits: [] };
  let no = 200;
  TEN.forEach((name, i) => {
    const id = "c" + (i + 1), g = i % 5 === 4 ? "LE" : i % 3 === 1 ? "NH" : "HST";
    T.customers.push({ id, code: "KH-" + String(i + 1).padStart(4, "0"), name, group_code: g, owner_id: U, status: "active", phone: "09000000" + String(i + 10), area: null,
      delivery_place: "Địa chỉ mẫu số " + (i + 1), manual_cycle_days: null, pay_days: null, surcharge_bp: null });
    const start = [2, 5, 1, 12, 9, 3, 30, 6, 4, 16, 0, 8][i % 12], n = 2 + i % 3;
    for (let k = 0; k < n; k++) {
      const day = ad(today, -(start + k * (7 + i % 4))), oid = `o${i}_${k}`, o = no++, late = i % 4 === 0 && k === 0;
      const cho = k === 0 && (i === 2 || i === 5 || i === 10), ls = [[(i + k) % 6, 3 + (i * 3 + k) % 8], [(i + k + 2) % 6, 2 + (i + k) % 5]];
      let goods = 0;
      ls.forEach(([s, q], j) => { const amt = q * SP[s][2]; goods += amt; const lid = oid + "_" + j;
        T.order_lines.push({ id: lid, order_id: oid, sku: SP[s][0], unit: "kg", qty_ordered: q, unit_price: SP[s][2], line_amount: amt, removed_at: null, price_source: "group", created_at: day + "T02:00:00Z" });
        T.order_line_costs.push({ id: lid + "c", order_line_id: lid, sku: SP[s][0], unit_cost: SP[s][3], source: "product", kind: "initial", note: null, created_at: day + "T02:00:00Z", created_by: U, adjustment_id: null }); });
      const sur = Math.round(goods * 450 / 10000);
      T.orders.push({ id: oid, order_no: o, customer_id: id, status: cho ? "confirmed" : "delivered", delivery_on: cho ? ad(today, i === 10 ? -1 : 0) : day, delivery_place: null,
        delivered_at: cho ? null : day + "T03:00:00Z", delivered_by: cho ? null : U, shipping_payer: "customer", shipping_cost: null, surcharge_bp: 450, goods_total: goods, surcharge_total: sur,
        grand_total: goods + sur, discount_total: 0, created_at: day + "T02:00:00Z", profit_approved_at: day + "T04:00:00Z" });
      if (cho) return;
      const con = (k === 0 && i % 3 !== 2) || (late && k < 2), due = late ? ad(today, -3 - i % 5) : ad(day, 14);
      T.receivable_balances.push({ id: "r" + oid, order_id: oid, customer_id: id, source_kind: "order", arisen_on: day, due_on: due, goods_due: goods, surcharge_due: sur,
        total_outstanding: con ? goods + sur : 0, goods_paid: con ? 0 : goods, surcharge_paid: con ? 0 : sur, voided_at: null });
      if (!con) { T.payments.push({ id: "p" + oid, customer_id: id, order_id: null, paid_on: ad(day, 5) > today ? today : ad(day, 5), amount: goods + sur, method: k % 2 ? "cash" : "transfer", status: "confirmed", is_deposit: false, created_at: day + "T05:00:00Z", created_by: U });
        T.payment_allocations.push({ id: "a" + oid, payment_id: "p" + oid, receivable_id: "r" + oid, goods_part: goods, surcharge_part: sur, release_id: null }); }
    }
  });
  T.payments.push({ id: "pcho", customer_id: "c8", order_id: null, paid_on: today, amount: 1000000, method: "transfer", status: "pending", is_deposit: false, created_at: today + "T01:00:00Z", created_by: U });
  T.contacts.push({ id: "ct1", customer_id: "c1", contacted_at: ad(today, -4) + "T03:00:00Z", task_group: "debt", action: "reminded", channel: "call", response_code: null, customer_said: null, next_step: null, call_back_on: null, promised_pay_on: null, outcome: null, lost_reason: null, created_by: U });
  Object.assign(T, {
    settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 2, revenue_alert_bp: null, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: null, bank_account_no: null, bank_account_name: null },
    customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 14, is_active: true }, { code: "LE", name: "Khách lẻ", default_cycle_days: 30, default_pay_days: 0, is_active: true }, { code: "NH", name: "Nhà hàng", default_cycle_days: 10, default_pay_days: 14, is_active: true }],
    products: SP.map(s => ({ sku: s[0], name: s[1], slip_name: null, base_unit: "kg", is_active: true })),
    group_prices: SP.flatMap((s, i) => ["HST", "LE", "NH"].map((g, j) => ({ id: i * 3 + j + 1, group_code: g, sku: s[0], price: s[2], effective_from: "2026-01-01" }))),
    product_costs: SP.map((s, i) => ({ id: i + 1, sku: s[0], cost: s[3], effective_from: "2026-01-01" })) });
  return T;
}
const RPC = { hh86_cai_dat_rieng: { min_margin_per_kg: null, refund_approval_threshold: null, revenue_threshold: null }, hh86_hang_hoan_tu: null, hh86_gia_von_hang_hoan: [], hh86_lan_chot_thang: [], hh86_nghi_trung: [], hh86_kho_ton: [], hh86_kho_don: [] };

// Ghi một khoản thu như máy chủ: so số dư lúc mở ô, trừ nợ cũ nhất trước, dư thì thành tiền trả trước. Trả { status, json }.
function ghiThu(T, x) {
  const cua = () => T.receivable_balances.filter(b => b.customer_id === x.customer_id && b.total_outstanding > 0).sort((a, b) => a.due_on.localeCompare(b.due_on));
  const tra = (T.customer_credits.find(c => c.customer_id === x.customer_id) || { credit: 0 }).credit, no = cua().reduce((s, b) => s + b.total_outstanding, 0);
  const cu = T.payments.find(p => p.req_id === x.req_id);
  if (cu) return { status: 409, json: { code: "P0001", message: "HH86_REQ_ID_DONE", details: null, hint: null } };
  if (x.so_du_luc_mo !== (x.is_deposit ? tra : no)) return { status: 400, json: { code: "P0001", message: "HH86_SO_DU_DOI", details: null, hint: null } };
  T.payments.push(Object.assign({ id: "p" + (T.payments.length + 1), created_at: new Date().toISOString(), created_by: U }, x));
  let con = x.is_deposit ? 0 : x.amount;
  for (const b of cua()) { const bot = Math.min(con, b.total_outstanding); b.total_outstanding -= bot; b.goods_paid += bot; con -= bot; }
  if (con > 0) T.customer_credits = [{ customer_id: x.customer_id, credit: tra + con, refund_pending: 0 }, ...T.customer_credits.filter(c => c.customer_id !== x.customer_id)];
  return { status: 201, json: { status: x.status } };
}
// tuy: { dpr, role, truoc(T): sửa dữ liệu trước khi mở; nut(ten, phuongThuc, noiDung): chạy TRƯỚC khi máy chủ ghi, Promise để giữ hoặc
// trả { status, json? } để từ chối; sau(ten, phuongThuc, noiDung): chạy SAU khi máy chủ đã ghi, Promise để giữ phản hồi (phản hồi muộn),
// trả { status } để làm mất phản hồi; auth(duongDan): Promise để giữ lệnh đăng xuất }
async function mo(browser, cong, w, h, tuy = {}) {
  const T = taoDuLieu(), role = tuy.role || "owner"; if (tuy.truoc) tuy.truoc(T);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: tuy.dpr || 1, locale: "vi-VN" });
  const pg = await ctx.newPage(); pg.on("close", () => ctx.close().catch(() => null));
  const loi = []; pg.on("pageerror", e => loi.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => {
    const rt = dem(rt0), u = new URL(rt.request().url()), ten = u.pathname.split("/").pop();
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) { if (tuy.auth) await tuy.auth(u.pathname); return rt.fulfill({ json: {} }); }
    const pt = rt.request().method(), than = pt === "POST" || pt === "PATCH" ? rt.request().postDataJSON() : null;
    if (tuy.nut) { const x = await tuy.nut(ten, pt, than, u.searchParams); if (x) return rt.fulfill({ status: x.status, json: x.json || { message: "máy chủ giả từ chối" } }); }
    const xong = async kq => { const x = tuy.sau && await tuy.sau(ten, pt, than); return rt.fulfill(x ? { status: x.status, json: { message: "mất phản hồi" } } : kq); };
    if (pt === "POST" && ten === "payments") return xong(ghiThu(T, than));
    if (pt === "POST" && ten === "balance_checks") { const x = Object.assign({ id: "bc" + (T.balance_checks.length + 1), balance_app: 0, created_at: new Date().toISOString(), created_by: U }, than);
      T.balance_checks.unshift(x); return xong({ status: 201, json: { id: x.id } }); }
    if (pt === "POST" && ten === "contacts") { const x = Object.assign({ id: "ct" + (T.contacts.length + 1), channel: "call", contacted_at: new Date().toISOString(), created_by: U }, rt.request().postDataJSON());
      for (const k of ["response_code", "customer_said", "next_step", "call_back_on", "promised_pay_on", "outcome", "lost_reason"]) if (x[k] === undefined) x[k] = null;
      T.contacts.unshift(x); return xong({ status: 201, json: x }); }
    if (pt === "PATCH" && ten === "orders") { const x = T.orders.find(o => "eq." + o.id === u.searchParams.get("id")); Object.assign(x, rt.request().postDataJSON());
      if (x.status === "delivered" && !x.delivered_at) { x.delivered_at = new Date().toISOString(); x.delivered_by = U;
        T.receivable_balances.push({ id: "r" + x.id, order_id: x.id, customer_id: x.customer_id, source_kind: "order", arisen_on: x.delivery_on, due_on: ad(today, 14), goods_due: x.goods_total,
          surcharge_due: x.surcharge_total, total_outstanding: x.grand_total, goods_paid: 0, surcharge_paid: 0, voided_at: null }); }
      return xong({ json: { id: x.id } }); }
    if (pt !== "GET" && !u.pathname.includes("/rpc/")) return rt.fulfill({ status: 403, json: { message: "máy chủ giả không ghi" } });
    if (u.pathname.includes("/rpc/")) return rt.fulfill({ json: ten in RPC ? RPC[ten] : null });
    if (ten === "profiles") { const p = { id: U, full_name: role === "owner" ? "Chủ (mẫu)" : "Nhân viên (mẫu)", role, is_active: true }; return rt.fulfill({ json: /pgrst\.object/.test(rt.request().headers().accept || "") ? p : [p] }); }
    // Đọc đúng một dòng theo id (.eq("id", …).single()): trả dòng đó, không thấy thì 406 như máy chủ thật.
    if (Array.isArray(T[ten]) && /pgrst\.object/.test(rt.request().headers().accept || "") && u.searchParams.get("id")) { const x = T[ten].find(y => "eq." + y.id === u.searchParams.get("id"));
      return rt.fulfill(x ? { json: x } : { status: 406, json: { code: "PGRST116", message: "không có dòng nào" } }); }
    return rt.fulfill({ json: T[ten] !== undefined ? T[ten] : [] });
  });
  await pg.addInitScript(([U, han]) => { const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: han, expires_at: n + han, refresh_token: "r", user: { id: U } })); }, [U, tuy.han || 3600]);   // han: phiên sống bao lâu (giây)
  // Giả iPhone (27/12/2026): WebKit không báo "change" cho ô mà app tự viết lại chữ trong lúc gõ, tức mọi ô tiền. HH86_IPHONE=1 bật cho cả một bộ thử.
  if (tuy.iphone || process.env.HH86_IPHONE) await pg.addInitScript(() => addEventListener("change", e => { if (e.target.matches && e.target.matches("input[data-money]")) e.stopImmediatePropagation(); }, true));
  await pg.goto(`http://localhost:${cong}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 });
  pg.setDefaultTimeout(6000); pg.loi = loi; pg.T = T; return pg;
}
module.exports = { taoMay, mo, ghiThu, today, ad, U, taoDuLieu, RPC };
