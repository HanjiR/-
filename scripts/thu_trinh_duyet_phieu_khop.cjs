// Bộ thử trình duyệt "phiếu và QR khớp công nợ" (Codex 3f471f7..d210c5c lỗi 1, 17/12/2026).
// app đọc các bảng ở các thời điểm khác nhau: dòng đơn + điều chỉnh (đã trả 4 kg: tiền hàng còn 600.000) đọc SAU,
// công nợ đọc TRƯỚC (vẫn 1.000.000). Mã cũ: phiếu ghi tổng 600.000 mà QR đòi 1.000.000.
// Mong đợi: trước khi hiện phiếu và QR, app kiểm chéo tiền phải thu sau điều chỉnh với công nợ; lệch thì tải lại;
// vẫn lệch thì không hiện phiếu và QR, báo cần tải lại.
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_phieu_khop.cjs
const { chromium } = require("playwright");
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8787;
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
const old = new Date(now + 7 * 3600e3 - 3 * 864e5).toISOString().slice(0, 10);
const due = new Date(now + 7 * 3600e3 + 4 * 864e5).toISOString().slice(0, 10);
const base = {
  settings: { default_surcharge_bp: 0, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [{ id: "c1", code: "KH-0001", name: "Khách Mẫu Một", group_code: "HST", owner_id: U, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: 7, surcharge_bp: 0 }],
  orders: [{ id: "o1", order_no: 101, customer_id: "c1", status: "delivered", delivery_on: old, delivery_place: null, delivered_at: old + "T03:00:00Z", delivered_by: U, shipping_payer: "unknown", shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, cancelled_by: null, proposed_surcharge_bp: null, profit_approved_at: null, profit_approved_by: null, created_by: U, created_at: old + "T03:00:00Z", ordered_on: old, delivery_date_reason: null }],
  order_lines: [{ id: "l1", order_id: "o1", sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "group", created_at: old + "T03:00:00Z" }],
};
const T = Object.assign({}, base, {
  order_adjustments: [{ id: "a1", order_line_id: "l1", kind: "return", sku: "SP01", unit_price: 100000, qty_change: -4, goods_change: -400000, surcharge_change: 0,
    reason: "Lý do giả", reason_code: "changed_mind", status: "approved", created_at: old + "T05:00:00Z", created_by: U, approved_by: U, approved_at: old + "T05:00:00Z" }],
});
// Công nợ: "cu" = chưa tính điều chỉnh (1.000.000), "moi" = đã tính (600.000).
const bal = v => [{ id: "r1", order_id: "o1", customer_id: "c1", source_kind: "order", arisen_on: old, due_on: due,
  goods_due: v, surcharge_due: 0, total_outstanding: v, goods_paid: 0, surcharge_paid: 0, voided_at: null }];

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function setup(browser, handler) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng" || fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: fn === "hh86_hang_hoan_tu" ? null : [] });
    }
    return handler(rt, req, u);
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  return { pg, errs };
}
const prof = { id: U, full_name: "Người thử", role: "owner", is_active: true };
function serve(rt, req, u, T) {
  const single = /pgrst\.object/.test(req.headers()["accept"] || "");
  const tbl = u.pathname.split("/").pop();
  if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
  if (tbl === "settings") return rt.fulfill({ json: single ? T.settings : [T.settings] });
  return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
}
const visibleText = pg => pg.evaluate(() => document.body.innerText);


async function run(browser, name, balFor) {
  let balGets = 0;
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop();
    if (tbl === "receivable_balances" && req.method() === "GET") { balGets++; return rt.fulfill({ json: bal(balFor(balGets)), headers: { "content-range": "0-0/1" } }); }
    return serve(rt, req, u, T);
  });
  const R = `[${name}]`;
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-slip="o1"]');
  const before = balGets;
  await pg.click('[data-slip="o1"]');
  await pg.waitForSelector("#slip:not([hidden])", { timeout: 10000 });
  await pg.waitForTimeout(800);
  const slipTxt = await pg.$eval("#slip", e => e.innerText);
  const amt = await pg.$eval("#slip [data-slip-payamount]", e => e.textContent).catch(() => null);
  const qr = await pg.$eval("#slip [data-slip-qr]", e => e.getAttribute("aria-label")).catch(() => null);
  return { pg, errs, R, slipTxt, amt, qr, reloads: balGets - before };
}

async function caseLechRoiKhop(browser) {
  // Lần đọc đầu: công nợ cũ; tải lại: đã khớp.
  const x = await run(browser, "lệch lần đầu, tải lại thì khớp", n => n === 1 ? 1000000 : 600000);
  ok(`${x.R} QR không bao giờ đòi 1.000.000`, !/1\.000\.000/.test(x.amt || "") && !/1\.000\.000/.test(x.qr || ""), { amt: x.amt, qr: x.qr });
  ok(`${x.R} đã tự tải lại một lần`, x.reloads === 1, x.reloads);
  ok(`${x.R} sau khi tải lại: phiếu hiện, QR đòi 600.000`, /600\.000/.test(x.amt || "") && !!x.qr, { amt: x.amt });
  ok(`${x.R} không lỗi trên trang`, !x.errs.length, x.errs.slice(0, 3));
  await x.pg.close();
}
async function caseLechMai(browser) {
  const x = await run(browser, "lệch mãi", () => 1000000);
  ok(`${x.R} không hiện mã QR`, x.qr === null, x.qr);
  ok(`${x.R} không hiện số tiền chuyển khoản`, x.amt === null, x.amt);
  ok(`${x.R} không hiện bảng phiếu (tổng 600.000)`, !(await x.pg.$("#slip [data-slip-line]")) && !/600\.000/.test(x.slipTxt), x.slipTxt.slice(0, 200));
  ok(`${x.R} báo cần tải lại`, /tải lại/i.test(x.slipTxt) && !!(await x.pg.$("#slip [data-slip-mismatch]")), x.slipTxt.slice(0, 200));
  ok(`${x.R} không có nút lưu ảnh phiếu`, !(await x.pg.$("#slip [data-slip-save]")));
  ok(`${x.R} không lỗi trên trang`, !x.errs.length, x.errs.slice(0, 3));
  await x.pg.close();
}
async function caseKhop(browser) {
  const x = await run(browser, "khớp ngay", () => 600000);
  ok(`${x.R} phiếu hiện, QR đòi 600.000`, /600\.000/.test(x.amt || "") && !!x.qr, { amt: x.amt });
  ok(`${x.R} không tải lại thừa`, x.reloads === 0, x.reloads);
  ok(`${x.R} không báo lệch`, !(await x.pg.$("#slip [data-slip-mismatch]")));
  await x.pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseLechRoiKhop, caseLechMai, caseKhop]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Phiếu và QR khớp công nợ: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
