// Bộ thử trình duyệt "Tải đủ dòng" (Codex 5ebca6e mục 1, 17/12/2026): máy chủ Supabase trả tối đa 1.000 dòng mỗi lần.
// App phải tải theo trang cho đủ (đơn #501 lỗ 40.000), hoặc nếu máy chủ trả thiếu thì báo rõ và không hiện số nào,
// tuyệt đối không ra "Lãi 200.000" từ dữ liệu thiếu. Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_tai_du_dong.cjs
// Codex a4e581a mục 1 (17/12/2026): có phiên khác ghi thêm dòng GIỮA LÚC đang tải. 2.000 dòng chi phí phát sinh; đơn #501
// bán 100.000, vốn 80.000, chi phí 30.000 (dòng chi phí khóa lớn nhất). Sau khi trang đầu được trả, thêm một khoản (khóa ở vị trí
// 1.501): app phải ra "Lỗ 10.000" hoặc báo thiếu dữ liệu, không bao giờ "Lãi 20.000". Thêm ca dòng mới chen trước khóa đã đọc
// (phải tải lại từ đầu) và ca số dòng đổi mãi (tải lại tối đa 3 lần rồi báo "chưa đủ").
const { chromium } = require("playwright");
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8782;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const ext = path.extname(f);
  r.setHeader("content-type", ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".png" ? "image/png" : ext === ".webmanifest" ? "application/manifest+json" : "text/html");
  r.end(fs.readFileSync(f));
});

// ---------- dữ liệu giả ----------
const U = "11111111-1111-1111-1111-111111111111";
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const old = new Date(now + 7 * 3600e3 - 10 * 864e5).toISOString().slice(0, 10);
const CAP = 1000;
const pad = n => String(n).padStart(4, "0");
// 501 đơn × 2 dòng = 1.002 dòng đơn, 1.002 dòng giá vốn. #1–#500 giao 10 ngày trước; #501 giao hôm nay:
// 2 dòng × 1 kg × 100.000 = 200.000, vốn 2 × 120.000 = 240.000 → lỗ 40.000. Thiếu 2 dòng cuối thì app cũ ra "Lãi 200.000".
const orders = [], lines = [], costs = [];
for (let n = 1; n <= 501; n++) {
  const day = n === 501 ? today : old, id = "o" + pad(n);
  orders.push({ id, order_no: n, customer_id: "c1", status: "delivered", delivery_on: day, delivery_place: null, delivered_at: day + "T03:00:00Z", delivered_by: U, shipping_payer: null, shipping_cost: null, surcharge_bp: 0, goods_total: 200000, surcharge_total: 0, grand_total: 200000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, proposed_surcharge_bp: null, profit_approved_at: day + "T04:00:00Z", profit_approved_by: U, created_by: U, created_at: day + "T01:00:00Z", ordered_on: day, delivery_date_reason: null });
  for (const s of ["a", "b"]) {
    const lid = "l" + pad(n) + s;
    lines.push({ id: lid, order_id: id, sku: "SP01", unit: "kg", qty_ordered: 1, unit_price: 100000, line_amount: 100000, removed_at: null, price_source: "manual", created_at: day + "T01:00:00Z" });
    costs.push({ id: costs.length + 1, order_line_id: lid, sku: "SP01", unit_cost: n === 501 ? 120000 : 80000, source: "product", kind: "auto", note: null, created_at: day + "T01:00:00Z", created_by: U, adjustment_id: null });
  }
}
// Bộ dữ liệu cho các ca "ghi thêm giữa lúc tải": #1 (10 ngày trước) và #501 (hôm nay, 1 kg × 100.000, vốn 80.000).
// 2.000 khoản chi phí: khóa 10, 20, …, 20.000; 1.999 khoản đầu 1 đ của đơn #1, khoản cuối (khóa 20.000) 30.000 đ của #501.
const R_orders = [orders[0], Object.assign({}, orders[500], { goods_total: 100000, grand_total: 100000 })];
const R_lines = [lines[0], lines[1], lines[1000]];   // #501 chỉ còn 1 dòng 1 kg × 100.000
const R_costs = [costs[0], costs[1], Object.assign({}, costs[1000], { unit_cost: 80000 })];
const R_exp = [];
for (let i = 1; i <= 2000; i++) R_exp.push({ id: i * 10, order_id: i === 2000 ? "o0501" : "o0001", kind: "other", amount: i === 2000 ? 30000 : 1, note: null, created_at: old + "T02:00:00Z" });
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_threshold: 100000000, revenue_alert_bp: 1000, today_limit: 10, min_margin_per_kg: null, refund_approval_threshold: null, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [{ id: "c1", code: "KH-0001", name: "Khách Mẫu Một", group_code: "HST", owner_id: U, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null }],
  orders, order_lines: lines, order_line_costs: costs, product_costs: [],
};

const BAD = /\[object [A-Za-z]+\]|\bundefined\b|\bnull\b|\bNaN\b|\b(?:rdo|ckind|report|common|ppr)\.[A-Za-z_.]+/;
async function scan(pg, label) {
  return pg.evaluate(([src, label]) => {
    const re = new RegExp(src), out = [];
    const visible = el => { for (let e = el; e; e = e.parentElement) { if (e.hidden || getComputedStyle(e).display === "none") return false; } return true; };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      if (n.parentElement && /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue;
      const m = n.textContent.match(re);
      if (m && visible(n.parentElement)) out.push(`${label}: chữ "${m[0]}" trong "${n.textContent.trim().slice(0, 80)}"`);
    }
    return out;
  }, [BAD.source, label]);
}

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

// mode "page": như PostgREST thật (mỗi lần tối đa 1.000 dòng, theo offset/limit, đếm khi được hỏi).
// mode "lie": máy chủ cắt cứng ở 1.000 dòng (trang sau rỗng) nhưng số đếm vẫn là số thật.
async function run(browser, mode) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const race = mode.startsWith("race");
  const TT = race ? Object.assign({}, T, { orders: R_orders, order_lines: R_lines, order_line_costs: R_costs, order_expenses: R_exp.slice() }) : T;
  let inserted = false, extra = 0;
  // Ghi thêm một khoản 1 đ của đơn #1 với khóa cho trước, chen đúng chỗ theo khóa (như máy chủ thật: dòng mới có thể có khóa ở giữa).
  const insertExp = id => { TT.order_expenses.push({ id, order_id: "o0001", kind: "other", amount: 1, note: null, created_at: old + "T02:30:00Z" }); TT.order_expenses.sort((a, b) => a.id - b.id); };
  const errs = [], writes = [];
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await pg.route("https://mock.supabase.co/**", async rt0 => { const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    let rows;
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_hang_hoan_tu") return rt.fulfill({ json: null });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      if (fn === "hh86_cai_dat_rieng") return rt.fulfill({ json: {} });
      if (fn === "hh86_lan_chot_thang" || fn === "hh86_gia_von_hang_hoan") rows = [];
      else return rt.fulfill({ json: null });
    } else {
      const tbl = u.pathname.split("/").pop();
      if (req.method() !== "GET" && req.method() !== "HEAD") { writes.push(tbl); return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] }); }
      const prof = { id: U, full_name: "Người thử", role: "owner", is_active: true };
      if (tbl === "profiles") rows = [prof];
      else rows = TT[tbl] !== undefined ? TT[tbl] : [];
      if (single) return rt.fulfill({ json: Array.isArray(rows) ? rows[0] : rows });
      if (!Array.isArray(rows)) rows = [rows];
    }
    const wantCount = /count=exact/.test(req.headers()["prefer"] || "");
    const tblName = u.pathname.split("/").pop();
    // Như PostgREST: lọc theo khóa, sắp xếp, rồi cắt tối đa 1.000 dòng. "lie": máy chủ chỉ "thấy" 1.000 dòng đầu.
    const pgd = dem.page(mode === "lie" ? dem.shape(rows, new URLSearchParams("order=" + (u.searchParams.get("order") || ""))).slice(0, CAP) : rows, req.url(), CAP);
    if (mode === "lie") pgd.total = dem.shape(rows, u.searchParams).length;   // số đếm vẫn là số thật
    const body = JSON.stringify(pgd.rows);
    // Phiên khác ghi thêm khoản chi phí ngay sau khi máy chủ trả trang đầu (lần hỏi có số đếm, không lọc theo khóa).
    if (tblName === "order_expenses" && wantCount && !/=gt\./.test(u.search) && u.searchParams.get("limit") !== "1") {
      if (mode === "race_after" && !inserted) { inserted = true; insertExp(15005); }
      if (mode === "race_before" && !inserted) { inserted = true; insertExp(5005); }
      if (mode === "race_forever") insertExp(9 - (extra++ % 9));
    }
    return rt.fulfill({ status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-expose-headers": "content-range", "content-range": `${pgd.range}/${wantCount ? pgd.total : "*"}` }, body });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const R = `[${mode}]`;
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 20000 });
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  if (mode === "page") {
    ok(`${R} vào được app`, !!(await pg.$("#app-shell:not([hidden])")), await txt("#load-error"));
    if (await pg.$("#app-shell:not([hidden])")) {
      await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
      await pg.click('[data-period="day"]'); await pg.waitForTimeout(200);
      ok(`${R} đơn #501 (vốn 240.000, tiền hàng 200.000): "Lỗ 40.000 đ", không phải lãi 200.000`, (await txt('[data-rorder="o0501"] [data-rdo-profit]')) === "Lỗ 40.000 đ", await txt('[data-rorder="o0501"]'));
      ok(`${R} khối kỳ hôm nay: 1 đơn lỗ 40.000`, (await txt("[data-ploss]")) === "1 đơn · lỗ 40.000 đ", await txt("[data-pprofit]"));
      await pg.click('[data-period="month"]'); await pg.waitForTimeout(200);
      const sum = (await txt("#report-body")) || "";
      ok(`${R} báo cáo tháng đếm đủ 501 đơn đã giao (nếu cùng tháng) hoặc ít nhất có #501`, /501 đơn đã giao|1 đơn đã giao/.test(sum), sum.slice(0, 200));
      const shown = await pg.evaluate(() => (document.querySelector("#rep-orders-list") || {}).textContent || "");
      ok(`${R} không có số lãi sai +200.000 cho #501`, !/Lãi 200\.000/.test(await txt('[data-rorder="o0501"]') || "") && !/Lãi 200\.000/.test(shown));
    }
  } else if (race) {
    const shell = !!(await pg.$("#app-shell:not([hidden])"));
    const le = (await txt("#load-error")) || "";
    if (mode === "race_forever") ok(`${R} số dòng đổi mãi trong lúc tải: báo "chưa đủ", không vào màn có số`, !shell && /chưa đủ/.test(le), { shell, le });
    else ok(`${R} vào được app sau khi tải lại cho đủ`, shell, le);
    if (shell) {
      await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
      await pg.click('[data-period="day"]'); await pg.waitForTimeout(200);
      const p501 = await txt('[data-rorder="o0501"] [data-rdo-profit]');
      ok(`${R} đơn #501 (bán 100.000, vốn 80.000, chi phí 30.000): "Lỗ 10.000 đ", không bao giờ "Lãi 20.000"`, p501 === "Lỗ 10.000 đ", await txt('[data-rorder="o0501"]'));
    }
  } else {
    const shell = !!(await pg.$("#app-shell:not([hidden])"));
    const le = (await txt("#load-error")) || "";
    ok(`${R} máy chủ trả thiếu dòng: app báo rõ dữ liệu chưa đủ, không vào màn có số`, !shell && /chưa đủ/.test(le), { shell, le });
    if (shell) {
      await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
      await pg.click('[data-period="day"]'); await pg.waitForTimeout(200);
      ok(`${R} (app cũ) đơn #501 hiện số sai từ dữ liệu thiếu`, false, await txt('[data-rorder="o0501"]'));
    }
  }
  ok(`${R} không ghi gì lên máy chủ`, !writes.length, writes);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const m of ["page", "lie", "race_after", "race_before", "race_forever"]) await run(browser, m); }
  catch (e) { fail++; console.log("LỖI:", e.message); }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Tải đủ dòng: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
