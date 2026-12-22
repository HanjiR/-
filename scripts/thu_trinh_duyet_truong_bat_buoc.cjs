// Bộ thử trình duyệt "thiếu trường bắt buộc là chưa rõ" (Codex 0514ca9..2316084 lỗi 8; 18/12/2026). Máy chủ giả CÓ LƯU (may_chu_gia.cjs).
// Máy chủ ĐÃ ghi nhưng câu trả lời thiếu trường mà bước sau cần: app coi là "chưa rõ", không đi tiếp bước sau, không in "#undefined"/"NaN".
//  F1. Giao ngay + khách trả ngay: câu trả lời bước giao thiếu grand_total → không ghi khoản trả (số tiền không đọc được).
//  F2. Tạo đơn: câu trả lời thiếu order_no → không ghi tiếp dòng đơn.
// Dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_truong_bat_buoc.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const gia = require("./may_chu_gia.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8797;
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
const ord = (id, no) => ({ id, order_no: no, customer_id: "c1", status: "delivered", delivery_on: old, delivery_place: null, delivered_at: old + "T03:00:00Z", delivered_by: U, shipping_payer: "unknown", shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, cancelled_by: null, proposed_surcharge_bp: null, profit_approved_at: old + "T05:00:00Z", profit_approved_by: U, created_by: U, created_at: old + "T03:00:00Z", ordered_on: old, delivery_date_reason: null });
const line = (id, oid) => ({ id, order_id: oid, sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "group", created_at: old + "T03:00:00Z" });
const T = {
  profiles: [{ id: U, full_name: "Người thử", role: "owner", is_active: true }],
  settings: [{ id: 1, default_surcharge_bp: 0, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" }],
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [{ id: "c1", code: "KH-0001", name: "Khách Mẫu Một", group_code: "HST", owner_id: U, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: 7, surcharge_bp: 0 }],
  orders: [ord("o1", 101), ord("o2", 102)],
  order_lines: [line("l1", "o1"), line("l2", "o2")],
  order_line_costs: [{ id: "k1", order_line_id: "l1", unit_cost: 70000, note: null, created_at: old + "T04:00:00Z", created_by: U }, { id: "k2", order_line_id: "l2", unit_cost: 70000, note: null, created_at: old + "T04:00:00Z", created_by: U }],
  order_expenses: [], monthly_expenses: [], month_closes: [], payments: [], receivable_balances: [],
  expense_categories: [{ id: 7, name: "Điện nước (giả)", is_salary: false, note_required: false, sort_order: 1, is_active: true }],
};


T.products = [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }, { sku: "SP02", name: "Tôm giả", slip_name: null, base_unit: "kg", is_active: true }];
T.group_prices = T.group_prices.concat([{ id: 2, group_code: "HST", sku: "SP02", price: 50000, effective_from: "2026-01-01" }]);
const due = new Date(now + 7 * 3600e3 + 4 * 864e5).toISOString().slice(0, 10);
T.orders = [Object.assign(ord("o1", 101), { status: "confirmed", delivery_on: due, delivered_at: null, delivered_by: null, profit_approved_at: null, profit_approved_by: null }), ord("o2", 102)];
T.receivable_balances = [{ id: "rb2", order_id: "o2", customer_id: "c1", source_kind: "order", arisen_on: old, due_on: due, goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000, goods_paid: 0, surcharge_paid: 0, voided_at: null }];

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };
const BUSY = { status: 409, json: { code: "40001", message: "could not serialize access due to concurrent update", details: null, hint: null } };
async function open(browser, m) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: global.NT_HOOK ? global.NT_HOOK(req) : m.nghiTrung(req.postDataJSON()) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng") return rt.fulfill({ json: { min_margin_per_kg: null, refund_approval_threshold: null, revenue_threshold: 100000000 } });
      if (fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: fn === "hh86_hang_hoan_tu" || fn === "hh86_thang_da_chot" ? null : [] });
    }
    return m.handle(rt, req, u);
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  return { pg, errs };
}
async function toCustomer(pg) {
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-ocost="o1"]');
}
const formMsg = pg => pg.$eval("#oform p.error", e => e.textContent).catch(() => "");
async function saveOform(pg) {
  await pg.click("#oform-save");
  await pg.waitForFunction(() => { const b = document.getElementById("oform-save"); return document.querySelector("#oform p.error") || document.getElementById("oform").hidden || (b && !b.disabled); }, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(800);
}
async function costExpense(pg, oid, amount) {
  if (await pg.$("#sheet[hidden]")) await toCustomer(pg);
  await pg.click(`[data-ocost="${oid}"]`); await pg.waitForSelector("#oform:not([hidden]) #ocost-amount");
  await pg.fill("#ocost-amount", String(amount));
  await saveOform(pg);
}


async function open(browser, m) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: global.NT_HOOK ? global.NT_HOOK(req) : m.nghiTrung(req.postDataJSON()) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng") return rt.fulfill({ json: { min_margin_per_kg: null, refund_approval_threshold: null, revenue_threshold: 100000000 } });
      if (fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: fn === "hh86_hang_hoan_tu" || fn === "hh86_thang_da_chot" ? null : [] });
    }
    return m.handle(rt, req, u);
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  return { pg, errs };
}
async function toCustomer(pg) {
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-ocost="o1"]');
}


async function startOrder(pg, paidNow) {
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
  await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
  await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
  await pg.fill('[data-qty="0"]', "1"); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(150);
  if (paidNow) { await pg.check("#paid-now"); await pg.waitForTimeout(100); await pg.click('#paid-method [data-pm="cash"]'); }
}
async function saveAndRead(pg) {
  await pg.click("#save-order");
  await pg.waitForFunction(() => !document.getElementById("save-error").hidden || !document.getElementById("saved").hidden, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(500);
  return pg.evaluate(() => ({ err: document.getElementById("save-error").hidden ? "" : document.getElementById("save-error").textContent,
    saved: document.getElementById("saved").hidden ? "" : document.getElementById("saved").innerText, body: document.body.innerText }));
}
async function caseGrand(browser) {
  const m = gia(T, { shape: (meth, tbl, body, out) => meth === "PATCH" && tbl === "orders" && body && body.status ? out.map(r => { delete r.grand_total; return r; }) : out });
  const { pg, errs } = await open(browser, m);
  const R = "[F1. bước giao thiếu grand_total, khách trả ngay]";
  await startOrder(pg, true);
  const x = await saveAndRead(pg);
  const pays = m.log.filter(e => e.m === "POST" && e.tbl === "payments");
  ok(`${R} không ghi khoản trả (số tiền không đọc được)`, pays.length === 0, pays.map(e => e.body));
  ok(`${R} báo chưa rõ`, /chưa rõ/i.test(x.err + x.saved), (x.err + x.saved).slice(0, 400));
  ok(`${R} không in "undefined" hay "NaN"`, !/undefined|NaN/.test(x.body), (x.err + x.saved).slice(0, 400));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseOrderNo(browser) {
  const m = gia(T, { shape: (meth, tbl, body, out) => meth === "POST" && tbl === "orders" ? out.map(r => { delete r.order_no; return r; }) : out });
  const { pg, errs } = await open(browser, m);
  const R = "[F2. tạo đơn thiếu order_no]";
  await startOrder(pg, false);
  const x = await saveAndRead(pg);
  const lines = m.log.filter(e => e.m === "POST" && e.tbl === "order_lines");
  ok(`${R} không ghi tiếp dòng đơn`, lines.length === 0, lines.length);
  ok(`${R} báo chưa rõ`, /chưa rõ/i.test(x.err), x.err);
  ok(`${R} không in "undefined" hay "NaN"`, !/undefined|NaN/.test(x.body), x.err);
  ok(`${R} khóa nút Lưu đơn (đơn có thể đã tạo)`, await pg.$eval("#save-order", b => b.disabled), null);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

// Codex 2316084..0785853 lỗi 5, 8: kiểm KIỂU, không chỉ có/không. grand_total là chuỗi "abc" (máy chủ hỏng, cổng trung gian đổi kiểu…):
// mã cũ coi là đủ, tính tiền trả ngay ra NaN. Phải là "chưa rõ", không ghi khoản trả, không in NaN.
async function caseGrandText(browser) {
  const m = gia(T, { shape: (meth, tbl, body, out) => meth === "PATCH" && tbl === "orders" && body && body.status ? out.map(r => { r.grand_total = "abc"; return r; }) : out });
  const { pg, errs } = await open(browser, m);
  const R = "[F3. bước giao trả grand_total = \"abc\", khách trả ngay]";
  await startOrder(pg, true);
  const x = await saveAndRead(pg);
  const pays = m.log.filter(e => e.m === "POST" && e.tbl === "payments");
  ok(`${R} không ghi khoản trả`, pays.length === 0, pays.map(e => e.body));
  ok(`${R} báo chưa rõ`, /chưa rõ/i.test(x.err + x.saved), (x.err + x.saved).slice(0, 400));
  ok(`${R} không in "undefined" hay "NaN"`, !/undefined|NaN/.test(x.body), (x.err + x.saved).slice(0, 400));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// addContact: máy chủ ghi đúng, các cột được phép trống trả null (như bảng thật). Mã cũ đòi MỌI cột đã hỏi lại phải khác null nên
// báo "chưa rõ"/không ghi được dù đã ghi. Phải báo đã ghi, thêm đúng một lần liên hệ.
async function caseContact(browser) {
  const T2 = JSON.parse(JSON.stringify(T));
  T2.receivable_balances[0].due_on = old;
  T2.contacts = [];
  const m = gia(T2, { uid: U });
  const { pg, errs } = await open(browser, m);
  const R = "[F4. ghi \"Đã nhắc\", các cột được phép trống trả null]";
  await pg.click('[data-screen="today"]').catch(() => {});
  await pg.waitForSelector('li.task[data-task="c1"] [data-remind]', { timeout: 10000 });
  await pg.click('li.task[data-task="c1"] [data-remind]');
  await pg.waitForTimeout(1200);
  const txt = await pg.evaluate(() => document.body.innerText);
  const posts = m.log.filter(e => e.m === "POST" && e.tbl === "contacts");
  ok(`${R} gửi đúng một lần`, posts.length === 1, posts.length);
  ok(`${R} báo đã ghi, không báo lỗi/chưa rõ`, /Đã ghi nhắc/.test(txt) && !/chưa rõ|Chưa lưu được/i.test(txt), txt.slice(0, 600));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

// Codex 0785853..27d793e lỗi 3: bảng khóa số (order_line_costs, product_costs, settings, month_closes…) trả id là SỐ như SQL thật.
// Mã cũ đòi mọi id là chữ nên coi là "chưa rõ" khi mạng bình thường: đơn kẹt nháp, cài đặt và chốt tháng báo lỗi.
const noUnknown = txt => !/chưa rõ|Chưa lưu được|Không ghi được/i.test(txt);
async function caseNumIdOrderCost(browser) {
  const m = gia(T, { uid: U });
  const { pg, errs } = await open(browser, m);
  const R = "[K1. tạo đơn, chủ sửa giá vốn: order_line_costs trả id số]";
  await startOrder(pg, false);
  await pg.click('[data-ctoggle="0"]');   // giá vốn thu gọn, bấm mới mở (22/12/2026)
  await pg.fill('[data-cost="0"]', "65000"); await pg.dispatchEvent('[data-cost="0"]', "change"); await pg.waitForTimeout(150);
  const x = await saveAndRead(pg);
  const costs = m.log.filter(e => e.m === "POST" && e.tbl === "order_line_costs");
  const conf = m.log.filter(e => e.m === "PATCH" && e.tbl === "orders" && e.body && e.body.status);
  ok(`${R} có ghi giá vốn`, costs.length === 1, costs.length);
  ok(`${R} đơn không kẹt nháp (đi tiếp bước xác nhận/giao)`, conf.length === 1, m.log.map(e => e.m + " " + e.tbl));
  ok(`${R} báo đã lưu, không "chưa rõ"`, !!x.saved && noUnknown(x.err + x.saved), (x.err + x.saved).slice(0, 300));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseNumIdSettings(browser) {
  const m = gia(T, { uid: U });
  const { pg, errs } = await open(browser, m);
  const R = "[K2. cài đặt: settings và product_costs trả id số]";
  await pg.click('[data-screen="report"]'); await pg.click('[data-go="settings"]'); await pg.waitForSelector("#s-returndays");
  await pg.fill("#s-returndays", "20"); await pg.click('[data-sset="money"]'); await pg.waitForTimeout(900);
  let txt = await pg.evaluate(() => document.body.innerText);
  ok(`${R} lưu hạn trả hàng: thành công`, m.db.settings[0].return_days === 20 && noUnknown(txt) && /Đã lưu/i.test(txt), [m.db.settings[0].return_days, txt.match(/.*(lưu|lỗi|rõ).*/gi)]);
  await pg.fill('[data-scost="SP01"]', "70000"); await pg.click('[data-sset="costs"]'); await pg.waitForTimeout(900);
  txt = await pg.evaluate(() => document.body.innerText);
  ok(`${R} lưu giá vốn sản phẩm: thành công`, (m.db.product_costs || []).length === 1 && noUnknown(txt), txt.slice(0, 400));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseNumIdMonthClose(browser) {
  const m = gia(T, { uid: U });
  const { pg, errs } = await open(browser, m);
  const R = "[K3. chốt tháng: month_closes trả id số]";
  await pg.click('[data-screen="report"]'); await pg.click('[data-go="monthly"]'); await pg.waitForSelector("[data-mx-close]");
  await pg.click("[data-mx-close]"); await pg.waitForTimeout(200); await pg.click("[data-mx-close]"); await pg.waitForTimeout(900);
  const txt = await pg.evaluate(() => document.body.innerText);
  ok(`${R} ghi một lần chốt`, (m.db.month_closes || []).length === 1, m.db.month_closes);
  ok(`${R} không báo "chưa rõ"`, noUnknown(txt), txt.slice(0, 400));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseGrand, caseOrderNo, caseGrandText, caseContact, caseNumIdOrderCost, caseNumIdSettings, caseNumIdMonthClose]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Thiếu trường bắt buộc: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
