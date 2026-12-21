// Bộ thử trình duyệt "ghi thất bại rồi tải lại cũng thất bại" (Codex 3f471f7 mục 4, 17/12/2026).
// Chủ sửa cước giao của đơn #101 (tấm "Cước giao"). Sau đó lần tải lại thất bại (dữ liệu chưa đủ). Thông báo phải theo đúng kết quả ghi:
//  - máy chủ từ chối (HH86_ORDER_LOCKED): hiện đúng lỗi từ máy chủ, KHÔNG được hiện "Đã ghi";
//  - mất kết nối giữa lúc ghi (chưa rõ máy chủ đã nhận chưa): báo "chưa rõ đã ghi được hay chưa", không hiện "Đã ghi";
//  - ghi được: "Đã ghi, nhưng chưa tải lại được số nợ".
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_ghi_that_bai_tai_lai.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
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
  orders: [{ id: "o1", order_no: 101, customer_id: "c1", status: "delivered", delivery_on: old, delivery_place: null, delivered_at: old + "T03:00:00Z", delivered_by: U, shipping_payer: "shop", shipping_cost: 20000, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, cancelled_by: null, proposed_surcharge_bp: null, profit_approved_at: null, profit_approved_by: null, created_by: U, created_at: old + "T03:00:00Z", ordered_on: old, delivery_date_reason: null }],
  order_lines: [{ id: "l1", order_id: "o1", sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "group", created_at: old + "T03:00:00Z" }],
};
// Ảnh chụp dữ liệu theo số lần đã thu: 0 → nợ 1.000.000; 1 → 800.000; 2 → 500.000.
const snap = n => {
  const paid = [0, 200000, 500000][n];
  return Object.assign({}, base, {
    receivable_balances: [{ id: "r1", order_id: "o1", customer_id: "c1", source_kind: "order", arisen_on: old, due_on: due, goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000 - paid, goods_paid: paid, surcharge_paid: 0, voided_at: null }],
    payments: [200000, 300000].slice(0, n).map((a, i) => ({ id: "p" + i, customer_id: "c1", order_id: null, paid_on: today, amount: a, method: "cash", status: "confirmed", is_deposit: false, created_at: today + "T0" + (3 + i) + ":00:00Z", created_by: U })),
    payment_allocations: n ? [{ id: "a1", payment_id: "p0", receivable_id: "r1", goods_part: 200000, surcharge_part: 0, release_id: null }].concat(n > 1 ? [{ id: "a2", payment_id: "p1", receivable_id: "r1", goods_part: 300000, surcharge_part: 0, release_id: null }] : []) : [],
  });
};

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


async function run(browser, mode) {
  let wrote = false;
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop();
    if (req.method() !== "GET") {
      wrote = true;
      if (mode === "failed") return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_ORDER_LOCKED", details: null, hint: null } });
      if (mode === "unknown") return rt.abort("connectionreset");
      return rt.fulfill({ json: { id: "o1" } });
    }
    if (wrote && tbl === "receivable_balances")
      return rt.fulfill({ status: 200, headers: { "content-type": "application/json", "content-range": "0-0/*" }, body: "[]" });
    return serve(rt, req, u, snap(0));
  });
  const R = `[${mode}]`;
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-oshipcost="o1"]');
  await pg.click('[data-oshipcost="o1"]'); await pg.waitForSelector("#oform:not([hidden]) #of-shipcost");
  await pg.fill("#of-shipcost", "40000"); await pg.click("#oform-save");
  await pg.waitForSelector("body.stale-data", { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const txt = await visibleText(pg);
  ok(`${R} tải lại thất bại: ẩn số cũ`, await pg.$("body.stale-data") !== null);
  if (mode === "failed") {
    ok(`${R} KHÔNG hiện "Đã ghi"`, !/Đã ghi/.test(txt), txt.slice(0, 400));
    ok(`${R} hiện đúng lỗi từ máy chủ: "Đơn đã giao hoặc đã hủy nên không sửa được."`, txt.includes("Đơn đã giao hoặc đã hủy nên không sửa được."), txt.slice(0, 400));
    ok(`${R} nói rõ chưa ghi được`, /Chưa ghi được/.test(txt), txt.slice(0, 400));
  } else if (mode === "unknown") {
    ok(`${R} KHÔNG hiện "Đã ghi"`, !/Đã ghi/.test(txt), txt.slice(0, 400));
    ok(`${R} báo chưa rõ đã ghi được hay chưa`, /Chưa rõ đã ghi được hay chưa/.test(txt), txt.slice(0, 400));
  } else {
    ok(`${R} ghi được: "Đã ghi, nhưng chưa tải lại được số nợ"`, /Đã ghi, nhưng chưa tải lại được số nợ/.test(txt), txt.slice(0, 400));
  }
  ok(`${R} có nút tải lại trang`, !!(await pg.$("#data-error [data-reload-page]")));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const m of ["failed", "unknown", "ok"]) { try { await run(browser, m); } catch (e) { fail++; console.log("LỖI:", m, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Ghi thất bại rồi tải lại thất bại: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
