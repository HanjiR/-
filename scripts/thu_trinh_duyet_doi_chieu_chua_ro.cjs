// Bộ thử trình duyệt "đối chiếu sau khi ghi chưa rõ" (Codex d210c5c..0514ca9 lỗi 5, 6; 17/12/2026).
// Máy chủ giả ĐÃ ghi khoản trả 200.000 rồi mới mất phản hồi; lần tải lại sau đó chậm (dữ liệu đổi giữa hai lần đọc).
// Mong đợi: tải lại xong thì hồ sơ khách đang mở vẽ lại theo số mới (còn nợ 800.000); nút ghi khoản trả giữ khóa đến khi
// đối chiếu xong (kể cả đóng rồi mở lại ô ghi); đơn mới có khoản trả chưa rõ thì không báo "khách có thêm khoản nợ".
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_doi_chieu_chua_ro.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8792;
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



const sheetText = pg => pg.$eval("#sheet", e => e.innerText).catch(() => "");
async function casePay(browser) {
  let paid = 0, slow = false, posts2 = 0;
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop();
    if (req.method() !== "GET") {
      if (tbl === "payments" && !paid) { paid = 1; slow = true; return rt.abort("connectionreset"); }   // máy chủ đã ghi, phản hồi mất
      // Gửi lại y nguyên (cùng mã): máy chủ đã có khoản này -> trả dòng cũ (app coi là thành công).
      if (tbl === "payments") { posts2++; return rt.fulfill({ status: 201, json: { status: "confirmed" } }); }
      return rt.fulfill({ json: [] });
    }
    if (slow) await new Promise(r => setTimeout(r, 2500));   // lần tải lại để đối chiếu còn đang chạy
    return serve(rt, req, u, snap(paid));
  });
  const R = "[khoản trả chưa rõ, máy chủ đã ghi]";
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  const before = await sheetText(pg);
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])");
  await pg.fill("#pay-amount", "200000"); await pg.click('#pay-method [data-pm="cash"]');
  await pg.click("#pay-save");
  await pg.waitForSelector("#pay-error:not([hidden])", { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(300);
  // Đang đối chiếu: đóng ô ghi (nút "Đóng và kiểm hồ sơ" của ô đã khóa) rồi mở lại: nút ghi vẫn phải khóa.
  ok(`${R} chưa rõ: nút Hủy của ô bị khóa, chỉ còn hai nút của thanh khóa`, await pg.$eval("#pay-cancel", b => b.disabled) && !!(await pg.$("#pay [data-pend-close]")));
  await pg.click("#pay [data-pend-close]");
  await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]', { timeout: 20000 });
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])");
  const dis1 = await pg.$eval("#pay-save", b => b.disabled);
  ok(`${R} đang đối chiếu: mở lại ô ghi, nút ghi vẫn khóa`, dis1 === true, dis1);
  // Đóng ô là mã lần ghi mất (chủ duyệt 18/12/2026): mở lại là ô mới (không còn thanh khóa), đóng bằng nút Hủy.
  ok(`${R} mở lại sau khi đóng: ô mới, không còn bản chụp cũ`, !(await pg.$("#pay [data-pend-close]")));
  await pg.click("#pay-cancel");
  // Đợi tải lại xong.
  await pg.waitForFunction(() => /800\.000/.test(document.getElementById("sheet").innerText), null, { timeout: 40000 }).catch(() => {});
  const after = await sheetText(pg);
  const de = await pg.$eval("#data-error", e => e.hidden ? "" : e.textContent).catch(() => "");
  ok(`${R} tải lại không báo lỗi`, !de, de);
  ok(`${R} hồ sơ khách trước khi ghi có nợ 1.000.000`, /1\.000\.000/.test(before), before.slice(0, 200));
  ok(`${R} tải lại xong: hồ sơ khách đang mở vẽ lại, hiện khoản trả 200.000 và còn nợ 800.000`, /800\.000/.test(after) && /200\.000/.test(after), after.slice(0, 400));
  // Chủ duyệt 18/12/2026 (Codex soát 27d793e): đóng ô là mã lần ghi mất; không còn sổ "lần ghi chưa rõ" trong hồ sơ, không lưu gì trên trình duyệt.
  ok(`${R} đóng ô: không còn sổ lần ghi chưa rõ trong hồ sơ, không lưu gì vào trình duyệt`, !(await pg.$("#sheet [data-pend-open]")) &&
    (await pg.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("hh86.pend")).length)) === 0);
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])");
  const lk = await pg.evaluate(() => ({ save: document.getElementById("pay-save").disabled, amt: document.getElementById("pay-amount").value, amtDis: document.getElementById("pay-amount").disabled, rs: !!document.querySelector("#pay [data-pend-resend]") }));
  ok(`${R} đối chiếu xong: mở lại là ô MỚI, không khóa, không giữ khoản 200.000 cũ`, !lk.save && !lk.amtDis && !lk.rs && lk.amt !== "200000", lk);
  ok(`${R} không gửi thêm lần nào`, posts2 === 0, posts2);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseOrderPayUnknown(browser) {
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") {
      if (tbl === "payments") return rt.abort("connectionreset");
      return rt.fulfill({ status: req.method() === "POST" ? 201 : 200, json: single ? { id: "new", order_no: 9001, grand_total: 100000, status: "delivered" } : [{ id: "x" }] });
    }
    return serve(rt, req, u, snap(0));
  });
  const R = "[đơn mới giao, khoản khách trả ngay chưa rõ]";
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
  await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
  await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
  await pg.fill('[data-qty="0"]', "1"); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(100);
  await pg.check("#paid-now"); await pg.waitForTimeout(100);
  const pm = await pg.$('[data-pm="cash"]'); if (pm) await pm.click();
  await pg.click("#save-order");
  await pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 }).catch(() => {});
  const txt = await pg.$eval("#saved", e => e.innerText).catch(() => "");
  ok(`${R} báo khoản trả chưa rõ`, /chưa rõ khoản/i.test(txt), txt.slice(0, 300));
  ok(`${R} không báo "khách có thêm khoản nợ"`, !/có thêm khoản nợ/i.test(txt), txt.slice(0, 300));
  // Chủ duyệt 18/12/2026 (Codex soát 27d793e): không lưu bản chụp trên trình duyệt; báo người dùng xem các khoản gần nhất trong hồ sơ,
  // ghi lại sẽ được máy chủ cảnh báo nghi trùng.
  ok(`${R} báo xem các khoản gần nhất trong hồ sơ khách trước khi ghi lại`, /khoản gần nhất/i.test(txt) && /nghi trùng/i.test(txt), txt.slice(0, 400));
  const pendStore = await pg.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("hh86.pend")).length);
  ok(`${R} không lưu bản chụp vào trình duyệt`, pendStore === 0, pendStore);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [casePay, caseOrderPayUnknown]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Đối chiếu sau khi ghi chưa rõ: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
