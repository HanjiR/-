// Bộ thử trình duyệt "lưu lại không ghi trùng" (Codex d210c5c..0514ca9 lỗi 3, 17/12/2026).
// Máy chủ giả GHI THẬT (đếm từng dòng đã ghi) rồi mới trả lỗi ở một bước sau. Bấm lưu lại (nếu còn bấm được): phần đã ghi phải bị loại,
// không ghi trùng chi phí, giá vốn, dòng đơn hay cả đơn. Khi đã ghi một phần thì không hướng dẫn "lưu lại" toàn bộ.
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_luu_lai_khong_trung.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const gia = require("./may_chu_gia.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8791;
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



// Lỗi "hai người ghi cùng lúc" (máy chủ hủy bước này, không ghi gì): lời nhắc chuẩn của app là "Bấm lưu lại".
const BUSY_RESP = { status: 409, json: { code: "40001", message: "could not serialize access due to concurrent update", details: null, hint: null } };
// Câu bảo lưu lại / thử lại cả biểu mẫu.
const RESAVE = /bấm lưu lại|hãy lưu lại|lưu lại\.|thử lại/i;

// Codex 0514ca9..2316084 mục 6: máy chủ giả CÓ LƯU (may_chu_gia.cjs): ghi vào db, GET đọc lại từ db, câu trả lời đúng với nội dung đã gửi.
// failAt(khóa, db): bước nào máy chủ hủy (không ghi). db.approve / db.confirm: số lần ghi duyệt lãi lỗ / xác nhận đơn đã qua.
function server(failAt, tables) {
  const keyOf = (m, tbl, body) => m + " " + tbl + (body && body.profit_approved_at ? " approve" : body && body.status ? " status" : "");
  const n = { approve: 0, confirm: 0 };
  const g = gia(Object.assign({ profiles: [prof] }, tables || T), { reject: (m, tbl, body, db) => {
    const k = keyOf(m, tbl, body);
    if (failAt(k, db)) return BUSY_RESP;
    if (k === "PATCH orders approve") n.approve++;
    if (k === "PATCH orders status") n.confirm++;
    return null;
  } });
  // Số dòng MỚI do app ghi vào máy chủ (bảng ban đầu có sẵn vài dòng).
  const base = {}; for (const k of ["order_line_costs", "order_expenses", "order_lines", "orders"]) base[k] = (g.db[k] || []).length;
  const db = { get approve() { return n.approve; }, get confirm() { return n.confirm; } };
  for (const k of Object.keys(base)) Object.defineProperty(db, k, { get: () => ({ length: (g.db[k] || []).length - base[k] }) });
  return { db, handler: (rt, req, u) => g.handle(rt, req, u), raw: g.db };
}
async function open(browser, handler) {
  const x = await setup(browser, handler);
  await x.pg.goto(`http://localhost:${PORT}/`);
  await x.pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await x.pg.click('[data-screen="customers"]');
  await x.pg.click('li.card[data-id="c1"]'); await x.pg.waitForSelector('#sheet:not([hidden]) [data-oedit="o1"]');
  return x;
}
const formMsg = pg => pg.$eval("#oform p.error", e => e.textContent).catch(() => "");
async function saveOform(pg) {
  await pg.click("#oform-save");
  // Ghi một phần: chờ ô đóng, tải lại và mở lại theo máy chủ (Codex 0514ca9..2316084 lỗi 4).
  await pg.waitForFunction(() => { const e = document.querySelector("#oform p.error"); return !e || !/đang tải lại/i.test(e.textContent); }, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForFunction(() => { const b = document.getElementById("oform-save"); return document.querySelector("#oform p.error") || document.getElementById("oform").hidden || (b && !b.disabled); }, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(700);
}

// Giá vốn + chi phí phát sinh: giá vốn ghi được, chi phí ghi được, bước "duyệt lãi lỗ" bị máy chủ hủy (không ghi). Bấm lưu lại.
async function caseCost(browser) {
  let approveTries = 0;
  const s = server(k => k === "PATCH orders approve" && ++approveTries === 1);
  const { pg, errs } = await open(browser, s.handler);
  const R = "[giá vốn + chi phí, bước duyệt hỏng]";
  await pg.click('[data-ocost="o1"]'); await pg.waitForSelector('#oform:not([hidden]) [data-ccost="l1"]');
  await pg.fill('[data-ccost="l1"]', "70000");
  await pg.fill("#ocost-amount", "20000");
  await saveOform(pg);
  const m1 = await formMsg(pg);
  ok(`${R} báo phần đã ghi (giá vốn, chi phí phát sinh)`, /đã ghi/i.test(m1) && /giá vốn/i.test(m1) && /chi phí phát sinh/i.test(m1), m1);
  ok(`${R} không hướng dẫn lưu lại toàn bộ`, !RESAVE.test(m1.replace(/không ghi lại|chỉ ghi tiếp[^.]*/gi, "")), m1);
  ok(`${R} nói rõ ô đã mở lại theo số trên máy chủ`, /mở lại theo số mới trên máy chủ/i.test(m1), m1);
  ok(`${R} lần đầu: 1 dòng giá vốn, 1 khoản chi phí`, s.db.order_line_costs.length === 1 && s.db.order_expenses.length === 1, [s.db.order_line_costs.length, s.db.order_expenses.length]);
  const open2 = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
  if (open2) await saveOform(pg);
  ok(`${R} lưu lại: KHÔNG ghi thêm chi phí phát sinh`, s.db.order_expenses.length === 1, s.db.order_expenses.length);
  ok(`${R} lưu lại: KHÔNG ghi thêm giá vốn`, s.db.order_line_costs.length === 1, s.db.order_line_costs.length);
  // Codex 0514ca9..2316084 lỗi 4: không lưu lại trên ô cũ; ô mở lại theo máy chủ nên lưu tiếp không ghi lại phần đã có.
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// Sửa đơn: thêm dòng Tôm giả (ghi được), sửa dòng Mực giả bị máy chủ hủy. Bấm lưu lại: không thêm dòng Tôm giả lần nữa.
async function caseEditAdd(browser) {
  let tries = 0;
  const T2 = Object.assign({}, T, { order_lines: [T.order_lines[0]] });
  const s = server(k => k === "PATCH order_lines" && ++tries === 1, T2);
  const { pg, errs } = await open(browser, s.handler);
  const R = "[sửa đơn: thêm dòng xong, sửa dòng hỏng]";
  await pg.click('[data-oedit="o1"]'); await pg.waitForSelector('#oform:not([hidden]) [data-oqty="0"]');
  await pg.selectOption("#oedit-add", "SP02"); await pg.click("[data-oadd]"); await pg.waitForSelector('[data-oqty="1"]');
  await pg.fill('[data-oqty="1"]', "2"); await pg.fill('[data-oqty="0"]', "8");
  await saveOform(pg);
  const m1 = await formMsg(pg);
  ok(`${R} lần đầu: thêm đúng 1 dòng`, s.db.order_lines.length === 1, s.db.order_lines.length);
  ok(`${R} không hướng dẫn lưu lại toàn bộ`, !RESAVE.test(m1.replace(/không ghi lại|chỉ ghi tiếp[^.]*/gi, "")), m1);
  const open2 = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
  if (open2) await saveOform(pg);
  ok(`${R} lưu lại: KHÔNG thêm dòng Tôm giả lần nữa`, s.db.order_lines.length === 1, s.db.order_lines.length);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// Đơn mới: tạo đơn, dòng đơn ghi được; bước xác nhận đơn bị máy chủ hủy. Bấm "Lưu đơn" lần nữa sẽ tạo thêm một đơn trùng.
async function caseNewOrder(browser) {
  let tries = 0;
  const s = server(k => k === "PATCH orders status" && ++tries === 1);
  const { pg, errs } = await open(browser, s.handler);
  const R = "[đơn mới: tạo đơn xong, xác nhận hỏng]";
  await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
  await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
  await pg.fill('[data-qty="0"]', "1"); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(100);
  await pg.click("#save-order");
  await pg.waitForSelector("#save-error:not([hidden])", { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(500);
  const m1 = await pg.$eval("#save-error", e => e.textContent).catch(() => "");
  ok(`${R} báo đơn đã tạo (số máy chủ cấp) và phần đã ghi`, s.raw.orders.some(o => o.id !== "o1" && m1.includes("#" + o.order_no)) && /đã ghi/i.test(m1), m1);
  ok(`${R} không hướng dẫn lưu lại`, !RESAVE.test(m1.replace(/không bấm lưu đơn lần nữa[^.]*|không ghi lại/gi, "")), m1);
  const dis = await pg.$eval("#save-order", b => b.disabled).catch(() => null);
  ok(`${R} khóa nút "Lưu đơn" (bấm lần nữa sẽ tạo đơn trùng)`, dis === true, dis);
  await pg.$eval("#save-order", b => b.click()).catch(() => {});
  await pg.waitForTimeout(800);
  ok(`${R} không tạo đơn thứ hai`, s.db.orders.length === 1, s.db.orders.length);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseCost, caseEditAdd, caseNewOrder]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Lưu lại không ghi trùng: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
