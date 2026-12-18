// Bộ thử trình duyệt "khóa Lưu đơn gắn với đúng đơn" (Codex 0514ca9..2316084 lỗi 7; 18/12/2026). Máy chủ giả CÓ LƯU (may_chu_gia.cjs).
//  K1. Lưu đơn A (máy chủ chậm, bước xác nhận bị hủy); trong lúc chờ, mở đơn mới B. Phản hồi của A không được khóa nút Lưu của B;
//      lưu B được, máy chủ có cả hai đơn.
//  K2. Đơn A tạo dở (nháp) bị khóa: có nút xem đơn nháp (đọc từ máy chủ; nội dung đang nhập vẫn giữ) trước khi bỏ nội dung.
// Dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_khoa_luu_don.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : []);
const dem = require("./mock_dem.cjs");
const gia = require("./may_chu_gia.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8796;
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
  settings: [{ default_surcharge_bp: 0, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" }],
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
  await pg.route("https://mock.supabase.co/**", async rt0 => { const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng" || fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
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
  await pg.route("https://mock.supabase.co/**", async rt0 => { const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng" || fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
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

async function startOrder(pg) {
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
  await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
  await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
  await pg.fill('[data-qty="0"]', "1"); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(150);
}
const confirmKey = (m, tbl, body) => m === "PATCH" && tbl === "orders" && body && body.status;
async function caseOther(browser) {
  let n = 0;
  const m = gia(T, { delay: (meth, tbl, body) => confirmKey(meth, tbl, body) && n === 0 ? 2500 : 0,
    reject: (meth, tbl, body) => confirmKey(meth, tbl, body) && ++n === 1 ? BUSY : null });
  const { pg, errs } = await open(browser, m);
  const R = "[K1. phản hồi đơn cũ không khóa đơn mới]";
  await startOrder(pg);
  await pg.click("#save-order");
  await pg.waitForTimeout(600);           // A đang chờ bước xác nhận
  await startOrder(pg);                    // mở đơn mới B
  await pg.waitForFunction(() => !document.getElementById("save-error").hidden, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(400);
  const st = await pg.evaluate(() => ({ dis: document.getElementById("save-order").disabled, msg: document.getElementById("save-error").textContent }));
  ok(`${R} nút Lưu của đơn B không bị khóa`, st.dis === false, st);
  ok(`${R} lời báo ghi rõ là của lần lưu trước`, /lần lưu đơn trước/i.test(st.msg), st.msg);
  if (!st.dis) { await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(300); }
  const orders = m.db.orders.filter(o => o.id !== "o1" && o.id !== "o2");
  ok(`${R} máy chủ có 2 đơn mới (A nháp, B đã giao)`, orders.length === 2 && orders.some(o => o.status === "delivered"), orders.map(o => o.status));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseDraft(browser) {
  const m = gia(T, { reject: (meth, tbl, body) => confirmKey(meth, tbl, body) ? BUSY : null });
  const { pg, errs } = await open(browser, m);
  const R = "[K2. xem đơn nháp tạo dở]";
  await startOrder(pg);
  await pg.click("#save-order");
  await pg.waitForFunction(() => !document.getElementById("save-error").hidden, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const dis = await pg.$eval("#save-order", b => b.disabled);
  ok(`${R} nút Lưu đơn A bị khóa (bấm lần nữa sẽ tạo đơn trùng)`, dis === true, dis);
  const btn = await pg.$("#save-error [data-view-draft]");
  ok(`${R} có nút xem đơn nháp`, !!btn, await pg.$eval("#save-error", e => e.innerHTML).catch(() => ""));
  const draft = m.db.orders.find(o => o.status === "draft");
  if (btn) { await btn.click(); await pg.waitForSelector("#save-error [data-draft-view]:not([hidden])", { timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(200); }
  const view = await pg.$eval("#save-error [data-draft-view]", e => e.hidden ? "" : e.innerText).catch(() => "");
  ok(`${R} xem được đơn nháp #${draft && draft.order_no} (đọc từ máy chủ, có dòng Mực giả 1 kg)`, !!draft && view.includes("#" + draft.order_no) && /Nháp/.test(view) && /Mực giả: 1 kg/.test(view), view);
  const q = await pg.$eval('[data-qty="0"]', e => e.value).catch(() => null);
  ok(`${R} nội dung đơn đang nhập vẫn giữ`, q === "1", q);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseOther, caseDraft]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Khóa Lưu đơn theo đơn: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
