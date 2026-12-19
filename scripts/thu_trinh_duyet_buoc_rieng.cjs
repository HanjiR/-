// Bộ thử trình duyệt "bước đã ghi riêng cho từng lần ghi; mở phiếu không báo Đã ghi" (Codex d210c5c..0514ca9 lỗi 7, 9; 17/12/2026).
// Ca 1: lưu đơn mới (máy chủ chậm, đã tạo đơn rồi bước dòng đơn bị hủy) trong lúc đó sửa một đơn khác và lưu xong.
//   Thông báo của mỗi lần ghi chỉ kể đúng các bước của chính nó.
// Ca 2: mở phiếu khi dữ liệu đã tải lệch và máy chủ không tải lại được: không được báo "Đã ghi" (không có gì vừa ghi).
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_buoc_rieng.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8793;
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
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }, { sku: "SP02", name: "Tôm giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: base.group_prices.concat([{ id: 2, group_code: "HST", sku: "SP02", price: 50000, effective_from: "2026-01-01" }]),
  // Đơn #101 chưa giao (chỉ đơn chưa giao mới sửa được dòng).
  orders: [Object.assign({}, base.orders[0], { status: "confirmed", delivery_on: due, delivered_at: null, delivered_by: null, goods_total: 1500000, grand_total: 1500000 })],
  order_lines: base.order_lines.concat([{ id: "l2", order_id: "o1", sku: "SP02", unit: "kg", qty_ordered: 10, unit_price: 50000, line_amount: 500000, removed_at: null, price_source: "group", created_at: old + "T03:00:00Z" }]),
  receivable_balances: [],
});
const GW = code => ({ status: code, headers: { "content-type": "text/html" }, body: `<html><body>${code} Gateway</body></html>` });

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function setup(browser, handler) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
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



const BUSY = rt => rt.fulfill({ status: 409, json: { code: "40001", message: "could not serialize access due to concurrent update", details: null, hint: null } });
async function caseConcurrent(browser) {
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop(), m = req.method();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (m === "POST" && tbl === "orders") { await new Promise(r => setTimeout(r, 4000)); return rt.fulfill({ status: 201, json: { id: "new", order_no: 9001 } }); }
    if (m === "POST" && tbl === "order_lines") return BUSY(rt);
    if (m === "PATCH" && tbl === "order_lines") return rt.fulfill({ json: { id: "l1" } });
    if (m !== "GET") return rt.fulfill({ json: single ? { id: "x" } : [{ id: "x" }] });
    return serve(rt, req, u, T);
  });
  const R = "[hai lần ghi chồng nhau]";
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
  await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
  await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
  await pg.fill('[data-qty="0"]', "1"); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(100);
  await pg.click("#save-order");                       // lần ghi A: đang chờ máy chủ tạo đơn
  await pg.waitForTimeout(300);
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-oedit="o1"]');
  await pg.click('[data-oedit="o1"]'); await pg.waitForSelector('#oform:not([hidden]) [data-oqty="0"]');
  await pg.fill('[data-oqty="0"]', "8");
  await pg.click("#oform-save");                       // lần ghi B: sửa dòng, xong ngay
  await pg.waitForSelector("#oform", { state: "hidden", timeout: 10000 }).catch(() => {});
  await pg.waitForFunction(() => { const e = document.getElementById("save-error"); return e && !e.hidden && e.textContent.trim(); }, null, { timeout: 15000 }).catch(() => {});
  const msg = await pg.$eval("#save-error", e => e.textContent).catch(() => "");
  ok(`${R} lần ghi A kể đúng bước đã ghi của nó ("tạo đơn")`, /đã ghi:[^.]*tạo đơn/i.test(msg), msg);
  ok(`${R} lần ghi A không kể bước của lần ghi B ("sửa dòng")`, !/sửa dòng/i.test(msg), msg);
  ok(`${R} lần ghi A báo bước hỏng là dòng đơn`, /dòng đơn/i.test(msg), msg);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// Mở phiếu: dữ liệu đã tải lệch (dòng đơn 1.500.000, công nợ 600.000), tải lại hỏng. Không có gì vừa ghi.
async function caseSlipNoWrite(browser) {
  let loaded = false;
  const T2 = Object.assign({}, T, {
    orders: [Object.assign({}, T.orders[0], { status: "delivered", delivered_at: old + "T03:00:00Z", delivered_by: U })],
    receivable_balances: [{ id: "r1", order_id: "o1", customer_id: "c1", source_kind: "order", arisen_on: old, due_on: due, goods_due: 600000, surcharge_due: 0, total_outstanding: 600000, goods_paid: 0, surcharge_paid: 0, voided_at: null }],
  });
  const PH = { order_id: "o1", order_no: 101, status: "delivered", delivered_at: old + "T03:00:00Z", delivery_on: old, surcharge_bp: 0, discount: 0, adjusted: false, bears_goods: 0,
    lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả", slip_name: null, unit: "kg", qty: 6, price: 100000, gross: 600000, amount: 600000 }],
    goods: 600000, surcharge: 0, total: 600000, paid: 0, outstanding: 600000, due_on: due, has_receivable: true, lines_match: true, qr: true, qr_amount: 600000 };
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    if (loaded && req.method() === "GET") return rt.fulfill({ status: 503, body: "" });
    return serve(rt, req, u, T2);
  });
  await pg.route("https://mock.supabase.co/rest/v1/rpc/hh86_phieu", rt => rt.fulfill({ json: PH }));
  const R = "[mở phiếu, không có gì vừa ghi]";
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-slip="o1"]');
  loaded = true;
  await pg.click('[data-slip="o1"]');
  // Đợi phiếu hiện ra hoặc thông báo lỗi tải lại (supabase-js tự thử lại khi gặp 503).
  await pg.waitForFunction(() => !document.getElementById("data-error").hidden || document.querySelector("#slip:not([hidden]) [data-slip-line], #slip:not([hidden]) [data-slip-mismatch]"), null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(500);
  const txt = await visibleText(pg);
  ok(`${R} không báo "Đã ghi"`, !/đã ghi/i.test(txt), txt.slice(0, 400));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseConcurrent, caseSlipNoWrite]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Bước đã ghi riêng từng lần ghi: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
