// Bộ thử trình duyệt "ghi nhiều bước" (Codex 3f471f7..d210c5c lỗi 4, 17/12/2026).
// Một lần bấm Lưu có thể ghi nhiều bước (sửa từng dòng đơn, tạo đơn rồi ghi khoản trả…). Khi một bước hỏng:
//  - phải báo đúng phần ĐÃ ghi (không nói chung "chưa lưu được");
//  - lỗi mạng, 502, 504, "terminated" là "chưa rõ" (máy chủ có thể đã nhận), không phải "thất bại";
//  - chưa rõ thì không bảo ghi lại.
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_ghi_nhieu_buoc.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const gia = require("./may_chu_gia.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

// HH86_APP: thư mục app khác (để chạy bài thử mới trên mã cũ).
const APP = process.env.HH86_APP || path.join(__dirname, "..", "app");
const PORT = 8790;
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


// Sửa đơn #101: đổi số lượng cả hai dòng. Bước 1 (dòng Mực giả) ghi được; bước 2 (dòng Tôm giả) hỏng theo "fail".
async function caseEdit(browser, name, fail) {
  let patches = 0;
  // Codex 0514ca9..2316084 mục 6: máy chủ giả CÓ LƯU (ghi vào db, GET đọc lại từ db); chỉ bước hỏng được chặn trước khi ghi.
  const m = gia(Object.assign({ profiles: [prof] }, T));
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop();
    if (req.method() === "PATCH" && tbl === "order_lines" && ++patches === 2) return fail(rt);
    return m.handle(rt, req, u);
  });
  const R = `[sửa đơn, bước 2 ${name}]`;
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-oedit="o1"]');
  await pg.click('[data-oedit="o1"]'); await pg.waitForSelector('#oform:not([hidden]) [data-oqty="1"]');
  await pg.fill('[data-oqty="0"]', "8"); await pg.fill('[data-oqty="1"]', "6");
  await pg.click("#oform-save");
  await pg.waitForSelector("#oform p.error", { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(600);
  const msg = await pg.$eval("#oform p.error", e => e.textContent).catch(() => "");
  const l1 = m.db.order_lines.find(l => l.id === "l1"), l2 = m.db.order_lines.find(l => l.id === "l2");
  ok(`${R} máy chủ: dòng Mực giả đã thành 8, dòng Tôm giả vẫn 10`, l1 && Number(l1.qty_ordered) === 8 && l2 && Number(l2.qty_ordered) === 10, [l1, l2]);
  return { pg, errs, R, msg, patches };
}
async function caseEdit504(browser) {
  const x = await caseEdit(browser, "504", rt => rt.fulfill(GW(504)));
  ok(`${x.R} báo phần đã ghi (dòng Mực giả)`, /đã ghi/i.test(x.msg) && /Mực giả/.test(x.msg), x.msg);
  ok(`${x.R} bước hỏng (dòng Tôm giả) là "chưa rõ"`, /chưa rõ/i.test(x.msg) && /Tôm giả/.test(x.msg), x.msg);
  ok(`${x.R} không nói chung "chưa lưu được" / "chưa ghi được"`, !/chưa lưu được|chưa ghi được/i.test(x.msg), x.msg);
  ok(`${x.R} không lỗi trên trang`, !x.errs.length, x.errs.slice(0, 3));
  await x.pg.close();
}
async function caseEdit502(browser) {
  const x = await caseEdit(browser, "502", rt => rt.fulfill(GW(502)));
  ok(`${x.R} 502 là "chưa rõ", vẫn báo phần đã ghi`, /chưa rõ/i.test(x.msg) && /đã ghi/i.test(x.msg) && !/chưa ghi được/i.test(x.msg), x.msg);
  await x.pg.close();
}
async function caseEditMat(browser) {
  const x = await caseEdit(browser, "mất kết nối", rt => rt.abort("connectionreset"));
  ok(`${x.R} mất kết nối là "chưa rõ", vẫn báo phần đã ghi`, /chưa rõ/i.test(x.msg) && /đã ghi/i.test(x.msg) && /Mực giả/.test(x.msg), x.msg);
  await x.pg.close();
}
async function caseEditTuChoi(browser) {
  const x = await caseEdit(browser, "máy chủ từ chối", rt => rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_MONTH_CLOSED", details: null, hint: null } }));
  ok(`${x.R} báo phần đã ghi (dòng Mực giả)`, /đã ghi/i.test(x.msg) && /Mực giả/.test(x.msg), x.msg);
  ok(`${x.R} bước Tôm giả: chưa ghi được, kèm lý do`, /chưa ghi được/i.test(x.msg) && /Tôm giả/.test(x.msg) && !/chưa rõ/i.test(x.msg), x.msg);
  await x.pg.close();
}

// Đơn mới, khách trả ngay: tạo và xác nhận đơn được, bước ghi khoản trả gặp 502.
async function caseOrderPay(browser) {
  const m = gia(Object.assign({ profiles: [prof] }, T));
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop();
    if (req.method() === "POST" && tbl === "payments") return rt.fulfill(GW(502));
    return m.handle(rt, req, u);
  });
  const R = "[đơn mới, ghi khoản trả gặp 502]";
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
  ok(`${R} báo khoản trả "chưa rõ" đã ghi hay chưa`, /chưa rõ khoản/i.test(txt), txt.slice(0, 300));
  ok(`${R} không nói "chưa ghi được khoản" và không bảo ghi lại`, !/chưa ghi được khoản/i.test(txt) && !/hãy ghi lại/i.test(txt), txt.slice(0, 300));
  const created = m.db.orders.find(o => o.id !== "o1");
  ok(`${R} máy chủ: đơn mới đã giao, tổng 100.000 tính từ dòng đã ghi; phiếu báo đúng số đơn`, !!created && created.status === "delivered" && created.grand_total === 100000 && txt.includes("#" + created.order_no), [created && created.order_no, txt.slice(0, 120)]);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

// Codex 6731abf..c065b3c lỗi 2: khoản trả ngay bị máy chủ từ chối HH86_SO_DU_DOI (công nợ của khách đổi ở nơi khác trong lúc lưu:
// khách có khoản nợ đầu kỳ 350.000, khoản này vừa giảm còn 270.000). Sau khi tải lại, báo đúng số còn nợ thật (270.000), nói rõ CHƯA
// ghi khoản trả, không bảo "ghi lại bằng nút Khách đã trả", bảo đối chiếu với khách trước khi ghi tiếp.
async function caseOrderPayBalance(browser) {
  const rb = { id: "r9", customer_id: "c1", order_id: null, source_kind: "opening", arisen_on: old, due_on: due, promised_pay_on: null, reconcile_status: null,
    goods_due: 350000, surcharge_due: 0, goods_paid: 0, surcharge_paid: 0, goods_outstanding: 350000, surcharge_outstanding: 0, total_outstanding: 350000, voided_at: null };
  const m = gia(Object.assign({ profiles: [prof] }, T, { receivable_balances: [rb] }));
  let sent = null;
  const { pg, errs } = await setup(browser, async (rt, req, u) => {
    const tbl = u.pathname.split("/").pop();
    if (req.method() === "POST" && tbl === "payments") {
      sent = JSON.parse(req.postData() || "null");
      // Ở nơi khác vừa có khoản thu 80.000 trừ vào khoản nợ đầu kỳ: máy chủ thấy công nợ đã khác số app gửi lên.
      m.db.receivable_balances[0] = Object.assign({}, rb, { goods_paid: 80000, goods_outstanding: 270000, total_outstanding: 270000 });
      return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_SO_DU_DOI", details: null, hint: null } });
    }
    return m.handle(rt, req, u);
  });
  const R = "[đơn mới, khoản trả ngay gặp HH86_SO_DU_DOI]";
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
  ok(`${R} app gửi khoản trả kèm công nợ đọc ngay trước khi ghi (350.000)`, !!sent && Number(sent.so_du_luc_mo) === 350000, sent);
  ok(`${R} báo rõ CHƯA ghi khoản khách trả`, /chưa ghi khoản khách trả/i.test(txt), txt.slice(0, 400));
  ok(`${R} báo số còn nợ thật sau khi tải lại (270.000), không phải số cũ`, /còn nợ 270\.000/.test(txt) && !/350\.000/.test(txt), txt.slice(0, 400));
  ok(`${R} không bảo ghi lại bằng nút "Khách đã trả"`, !/ghi lại bằng nút/i.test(txt) && !/hãy ghi lại/i.test(txt), txt.slice(0, 400));
  ok(`${R} bảo đối chiếu với khách trước khi ghi tiếp`, /đối chiếu với khách/i.test(txt) && /trước khi ghi tiếp/i.test(txt), txt.slice(0, 400));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseEdit504, caseEdit502, caseEditMat, caseEditTuChoi, caseOrderPay, caseOrderPayBalance]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Ghi nhiều bước: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
