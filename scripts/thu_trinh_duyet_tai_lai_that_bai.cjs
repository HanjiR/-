// Bộ thử trình duyệt "Ghi xong nhưng tải lại thất bại" (Codex a4e581a mục 2, 17/12/2026).
// Chủ nhập đơn 10 kg × 100.000 = 1.000.000, tích "Đã giao luôn" và "Khách đã trả ngay" 200.000 tiền mặt. Máy chủ ghi được,
// nhưng lần tải lại sau đó báo "dữ liệu chưa đủ" (HH86_DATA_INCOMPLETE). App KHÔNG được báo "khách đã trả đủ"; phải báo
// "Đã ghi, nhưng chưa tải lại được số nợ, hãy tải lại trang" và ẩn các số cũ. Ca đối chứng: tải lại được thì báo còn nợ 800.000.
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_tai_lai_that_bai.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8783;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const ext = path.extname(f);
  r.setHeader("content-type", ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".png" ? "image/png" : ext === ".webmanifest" ? "application/manifest+json" : "text/html");
  r.end(fs.readFileSync(f));
});

const U = "11111111-1111-1111-1111-111111111111";
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const due = new Date(now + 7 * 3600e3 + 7 * 864e5).toISOString().slice(0, 10);
function data() {
  return {
    settings: { default_surcharge_bp: 0, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
    customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
    products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
    group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
    customers: [{ id: "c1", code: "KH-0001", name: "Khách Mẫu Một", group_code: "HST", owner_id: U, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: 7, surcharge_bp: 0 }],
    orders: [], order_lines: [], receivable_balances: [], payments: [],
  };
}

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function run(browser, mode) {
  const T = data();
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], writes = [];
  let wrote = false, orderId = null;
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng" || fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: fn === "hh86_hang_hoan_tu" ? null : [] });
    }
    const tbl = u.pathname.split("/").pop();
    if (req.method() !== "GET" && req.method() !== "HEAD") {
      wrote = true;
      const body = req.postDataJSON();
      writes.push({ method: req.method(), tbl });
      if (tbl === "orders" && req.method() === "POST") orderId = body.id;
      // Ca đối chứng: máy chủ thật sẽ có đơn mới đã giao, khách trả 200.000, còn nợ 800.000.
      if (mode === "ok" && tbl === "payments") {
        T.orders.push({ id: orderId, order_no: 9001, customer_id: "c1", status: "delivered", delivery_on: today, delivery_place: null, delivered_at: today + "T03:00:00Z", delivered_by: U, shipping_payer: "unknown", shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, cancelled_by: null, proposed_surcharge_bp: null, profit_approved_at: null, profit_approved_by: null, created_by: U, created_at: today + "T03:00:00Z", ordered_on: today, delivery_date_reason: null });
        T.order_lines.push({ id: "l-new", order_id: orderId, sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "group", created_at: today + "T03:00:00Z" });
        T.receivable_balances.push({ id: "r-new", order_id: orderId, customer_id: "c1", source_kind: "order", arisen_on: today, due_on: due, goods_due: 1000000, surcharge_due: 0, total_outstanding: 800000, goods_paid: 200000, surcharge_paid: 0, voided_at: null });
        T.payments.push({ id: "p-new", customer_id: "c1", order_id: orderId, paid_on: today, amount: 200000, method: "cash", status: "confirmed", is_deposit: false, created_at: today + "T03:00:01Z", created_by: U });
      }
      return rt.fulfill({ json: single ? { id: "new", order_no: 9001, grand_total: 1000000, status: "confirmed" } : [{ id: "new" }] });
    }
    // Ca hỏng: sau khi đã ghi, máy chủ trả dòng đơn mà không có số đếm (app phải coi là dữ liệu chưa đủ).
    if (mode === "fail" && wrote && tbl === "order_lines")
      return rt.fulfill({ status: 200, headers: { "content-type": "application/json", "content-range": "0-0/*" }, body: "[]" });
    const prof = { id: U, full_name: "Người thử", role: "owner", is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (tbl === "settings") return rt.fulfill({ json: single ? T.settings : [T.settings] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const R = `[${mode}]`;
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden])", { timeout: 20000 });
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  const visible = sel => pg.$eval(sel, el => { for (let e = el; e; e = e.parentElement) { if (e.hidden || getComputedStyle(e).display === "none") return false; } return true; }).catch(() => false);
  await pg.click('[data-screen="customers"]'); await pg.click('[data-ctab="lead"]');   // khách giả chưa có đơn nên nằm ở Tiềm năng (24/12/2026)
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
  await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
  await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
  await pg.fill('[data-qty="0"]', "10"); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(100);
  if (!(await pg.isChecked("#delivered-now"))) await pg.check("#delivered-now");
  await pg.check("#paid-now"); await pg.waitForSelector("#paid-amount-row:not([hidden])");
  await pg.fill("#paid-amount", "200000"); await pg.dispatchEvent("#paid-amount", "input"); await pg.dispatchEvent("#paid-amount", "change");
  await pg.click('[data-pm="cash"]'); await pg.waitForTimeout(100);
  await pg.click("#save-order");
  await pg.waitForSelector("#saved:not([hidden])", { timeout: 15000 });
  await pg.waitForTimeout(200);
  const saved = (await txt("#saved-body")) || "";
  ok(`${R} đã gửi lên máy chủ: đơn, dòng đơn, khoản thu`, ["orders", "order_lines", "payments"].every(t => writes.some(w => w.tbl === t)), writes);
  if (mode === "fail") {
    ok(`${R} KHÔNG báo "khách đã trả đủ"`, !/trả đủ/.test(saved), saved);
    ok(`${R} báo "Đã ghi, nhưng chưa tải lại được số nợ, hãy tải lại trang"`, /Đã ghi, nhưng chưa tải lại được số nợ, hãy tải lại trang/.test(saved), saved);
    ok(`${R} không hiện số nợ hay hạn trả nào trong thông báo đã lưu`, !/còn nợ|hạn trả|1\.000\.000|800\.000/.test(saved), saved);
    ok(`${R} không có nút xem phiếu (phiếu cần số mới)`, !(await pg.$("#saved-body [data-slip-saved]")));
    ok(`${R} có nút tải lại trang`, !!(await pg.$("#saved-body [data-reload-page]")));
    ok(`${R} các số cũ bị ẩn (danh sách khách, màn chính)`, !(await visible("#customer-list")) && !(await visible("main")));
    ok(`${R} dòng báo lỗi dữ liệu hiện rõ`, /chưa tải lại được/.test((await txt("#data-error")) || "") && (await visible("#data-error")), await txt("#data-error"));
  } else {
    ok(`${R} tải lại được: báo trả 200.000, còn nợ 800.000`, /Khách trả 200\.000 đ, đơn này còn nợ 800\.000 đ/.test(saved), saved);
    ok(`${R} không báo lỗi tải lại`, !/chưa tải lại được/.test(saved) && !(await visible("#data-error")));
  }
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const m of ["fail", "ok"]) { try { await run(browser, m); } catch (e) { fail++; console.log("LỖI:", m, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Tải lại thất bại sau khi ghi: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
