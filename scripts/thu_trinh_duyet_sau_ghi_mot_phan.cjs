// Bộ thử trình duyệt "sau ghi một phần hoặc chưa rõ" (Codex 0514ca9..2316084 lỗi 4, 9; 18/12/2026).
// Máy chủ giả CÓ LƯU (may_chu_gia.cjs).
//  E. Sửa đơn: thêm dòng Tôm giả ghi được, sửa dòng Mực giả bị máy chủ hủy: ô đóng, tải lại, MỞ LẠI bằng dữ liệu máy chủ
//     (dòng Tôm giả đã có ID máy chủ, Mực giả về số trên máy chủ), báo phần đã có; lưu tiếp không thêm dòng trùng.
//  C. Giá vốn + chi phí đơn mất phản hồi (chưa rõ): ô KHÓA CỨNG với đúng số đã gửi (Codex 2316084..0785853 lỗi 1, chủ DUYỆT);
//     gửi lại y nguyên: máy chủ một dòng, ô mở lại theo máy chủ, ô số tiền chi phí trống (khoản đã có nằm trong danh sách).
//  P. Ô Khách đã trả mất phản hồi: đối chiếu xong ô cập nhật số mới nhưng VẪN KHÓA; gửi lại y nguyên vẫn chỉ một khoản.
// Dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_sau_ghi_mot_phan.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const gia = require("./may_chu_gia.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8795;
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
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: global.NT_HOOK ? global.NT_HOOK(req) : m.nghiTrung(req.postDataJSON()) });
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


const waitReopen = pg => pg.waitForFunction(() => { const e = document.querySelector("#oform:not([hidden]) p.error"); return e && /mở lại/i.test(e.textContent); }, null, { timeout: 10000 }).catch(() => {});

async function caseEdit(browser) {
  let tries = 0;
  const m = gia(T, { reject: (meth, tbl) => meth === "PATCH" && tbl === "order_lines" && ++tries === 1 ? BUSY : null });
  const { pg, errs } = await open(browser, m);
  const R = "[E. sửa đơn: thêm dòng xong, sửa dòng hỏng]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-oedit="o1"]');
  await pg.click('[data-oedit="o1"]'); await pg.waitForSelector('#oform:not([hidden]) [data-oqty="0"]');
  await pg.selectOption("#oedit-add", "SP02"); await pg.click("[data-oadd]"); await pg.waitForSelector('[data-oqty="1"]');
  await pg.fill('[data-oqty="1"]', "2"); await pg.fill('[data-oqty="0"]', "8");
  await pg.click("#oform-save");
  await waitReopen(pg); await pg.waitForTimeout(300);
  const msg = await formMsg(pg);
  const o1Lines = () => m.db.order_lines.filter(r => r.order_id === "o1");
  ok(`${R} máy chủ có đúng 2 dòng của đơn #101 (Mực giả + Tôm giả mới)`, o1Lines().length === 2, o1Lines().length);
  ok(`${R} báo phần đã có trên máy chủ (thêm dòng Tôm giả)`, /đã ghi/i.test(msg) && /Tôm giả/.test(msg), msg);
  ok(`${R} báo ô đã mở lại theo máy chủ`, /mở lại/i.test(msg), msg);
  const q0 = await pg.$eval('[data-oqty="0"]', e => e.value).catch(() => null);
  ok(`${R} ô mở lại: Mực giả về số trên máy chủ (10, không phải số đang nhập 8)`, q0 === "10", q0);
  const nq = (await pg.$$("[data-oqty]")).length;
  ok(`${R} ô mở lại có dòng Tôm giả của máy chủ (2 dòng)`, nq === 2, nq);
  const newMark = await pg.$("#oform:not([hidden]) .badge.new");
  ok(`${R} dòng Tôm giả không còn là dòng "mới" (đã có ID máy chủ)`, !newMark, null);
  const en = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
  ok(`${R} ô mở lại cho lưu tiếp`, !!en, null);
  if (en) { await pg.fill('[data-oqty="0"]', "8"); await saveOform(pg); }
  ok(`${R} lưu tiếp: không thêm dòng trùng`, o1Lines().length === 2, o1Lines().map(r => r.sku));
  const l1 = m.db.order_lines.find(r => r.id === "l1");
  ok(`${R} lưu tiếp: Mực giả thành 8`, l1 && Number(l1.qty_ordered) === 8, l1);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseCostUnknown(browser) {
  let drops = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "order_expenses" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[C. chi phí đơn mất phản hồi]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-ocost="o2"]');
  await pg.click('[data-ocost="o2"]'); await pg.waitForSelector("#oform:not([hidden]) #ocost-amount");
  await pg.fill("#ocost-amount", "20000");
  await pg.click("#oform-save");
  await pg.waitForSelector("#oform [data-pend-resend]", { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(500);
  const msg0 = await formMsg(pg);
  const lk = await pg.evaluate(() => ({ amt: document.getElementById("ocost-amount").value, dis: document.getElementById("ocost-amount").disabled, save: document.getElementById("oform-save").disabled })).catch(() => null);
  ok(`${R} chưa rõ: ô khóa cứng với đúng số đã gửi (20.000), nút Lưu khóa`, /chưa rõ/i.test(msg0) && lk && lk.amt === "20000" && lk.dis && lk.save, { msg0, lk });
  await pg.click("#oform [data-pend-resend]");
  await waitReopen(pg); await pg.waitForTimeout(500);
  const msg = await formMsg(pg);
  ok(`${R} gửi lại y nguyên: báo đã ghi, ô mở lại theo máy chủ`, /đã ghi chi phí/i.test(msg) && !(await pg.$("#oform [data-pend-resend]")), msg);
  const amt = await pg.$eval("#ocost-amount", e => e.value).catch(() => null);
  ok(`${R} ô mở lại: ô số tiền chi phí trống (không gửi lại số cũ)`, amt === "", amt);
  const txt = await pg.$eval("#oform", e => e.innerText).catch(() => "");
  ok(`${R} ô mở lại: khoản 20.000 đã có trên máy chủ hiện trong ô`, /20\.000/.test(txt), txt.slice(0, 400));
  ok(`${R} máy chủ: 1 dòng`, m.db.order_expenses.length === 1, m.db.order_expenses.length);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function casePay(browser) {
  let drops = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "payments" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[P. khoản trả mất phản hồi, ô còn mở]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])");
  await pg.fill("#pay-amount", "300000"); await pg.click('#pay-method [data-pm="cash"]');
  await pg.click("#pay-save");
  await pg.waitForFunction(() => /đã tải lại/i.test(document.getElementById("pay-error").textContent), null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const st = await pg.evaluate(() => ({ open: !document.getElementById("pay").hidden, dis: document.getElementById("pay-save").disabled, msg: document.getElementById("pay-error").textContent,
    amt: document.getElementById("pay-amount").value, amtDis: document.getElementById("pay-amount").disabled, rs: !!document.querySelector("#pay [data-pend-resend]") }));
  ok(`${R} ô còn mở, đối chiếu xong VẪN KHÓA (nút lưu, ô số tiền), còn nút Gửi lại y nguyên`, st.open && st.dis === true && st.amtDis === true && st.rs, st);
  ok(`${R} báo đã tải lại số mới`, /đã tải lại/i.test(st.msg), st.msg);
  ok(`${R} giữ đúng số đã gửi`, st.amt === "300000", st.amt);
  if (st.rs) { await pg.click("#pay [data-pend-resend]"); await pg.waitForSelector("#pay[hidden]", { state: "attached", timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(500); }
  ok(`${R} gửi lại y nguyên: máy chủ vẫn 1 khoản`, m.db.payments.length === 1, m.db.payments);
  const closed = await pg.evaluate(() => document.getElementById("pay").hidden);
  ok(`${R} gửi lại được coi là thành công (ô đóng)`, closed, null);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseEdit, caseCostUnknown, casePay]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Sau ghi một phần hoặc chưa rõ: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
