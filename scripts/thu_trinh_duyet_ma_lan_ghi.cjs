// Bộ thử trình duyệt "máy chủ chặn ghi trùng bằng mã lần ghi" (Codex 0514ca9..2316084 lỗi 1, 2, 3; 18/12/2026).
// Máy chủ giả CÓ LƯU (may_chu_gia.cjs): ghi vào db, GET đọc lại từ db, mã lần ghi (req_id) trùng thì 23505 như máy chủ thật.
//  A. Ghi chi phí đơn #101 rồi đơn #102 liền nhau: cả hai khoản đều có trên máy chủ (mã cũ bỏ qua bước của đơn #102).
//  B. Chi phí đơn: máy chủ ghi xong nhưng mất phản hồi; lưu lại (nếu app còn cho) vẫn chỉ một dòng trên máy chủ.
//  C. Chi phí tháng: máy chủ ghi xong nhưng mất phản hồi; lưu lại: một dòng, app báo đã thêm, không báo lỗi.
//  D. Hai lần thêm chi phí tháng giống hệt nhau (hai lần mở ô, mã khác nhau): hai dòng.
//  E. Trừ cọc: máy chủ ghi xong nhưng mất phản hồi; gửi lại: vẫn một dòng (Codex 2316084..0785853 lỗi 2).
//  F. Hoàn tiền: máy chủ ghi xong nhưng mất phản hồi; gửi lại: vẫn một dòng.
//  G. Điều chỉnh âm chi phí tháng mất phản hồi; gửi lại: máy chủ báo HH86_REQ_ID_DONE (kiểm mã trước chốt "không âm") -> app báo đã thêm
//     (Codex 2316084..0785853 lỗi 3, 7: app không dựa vào tên ràng buộc trong lời báo).
//  H. Máy chủ báo HH86_REQ_ID_CONFLICT: app báo "nội dung khác lần ghi trước", không báo đã thêm.
//  I. Khoản trả: 504, giao dịch hoàn tất SAU lần tải lại để đối chiếu (đối chiếu chưa thấy khoản): ô VẪN KHÓA (không sửa số, không
//     ghi mới); gửi lại y nguyên sau khi máy chủ đã ghi: máy chủ báo đã có (HH86_REQ_ID_DONE), app coi là thành công, chỉ một khoản
//     (Codex 2316084..0785853 lỗi 1 và mục III).
// Dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_ma_lan_ghi.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng: máy chủ giả (may_chu_gia.cjs) trả theo dữ liệu nó đang lưu; ca riêng đặt global.NT_EMPTY để giả lúc hỏi chưa thấy gì.
const dem = require("./mock_dem.cjs");
const gia = require("./may_chu_gia.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8794;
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
  order_expenses: [], monthly_expenses: [], month_closes: [], payments: [], deposit_uses: [], refunds: [], customer_credits: [],
  receivable_balances: [{ id: "r1", order_id: "o1", customer_id: "c1", source_kind: "order", arisen_on: old, due_on: today, goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000, goods_paid: 0, surcharge_paid: 0, voided_at: null }],
  deposits_held: [{ payment_id: "pd", customer_id: "c1", order_id: null, paid_on: old, amount: 300000, used: 0, pending: 0, held: 300000, refunded: 0, refund_pending: 0 }],
  expense_categories: [{ id: 7, name: "Điện nước (giả)", is_salary: false, note_required: false, sort_order: 1, is_active: true }],
};

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function open(browser, m, pre) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  if (pre) await pre(pg);
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: global.NT_EMPTY ? [] : m.nghiTrung(req.postDataJSON()) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng" || fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: fn === "hh86_hang_hoan_tu" || fn === "hh86_thang_da_chot" ? null : [] });
    }
    return m.handle(rt, req, u);
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    // Phiên đăng nhập giả chỉ đặt MỘT lần cho mỗi tab: app đăng xuất rồi tải lại trang thì phải thấy màn đăng nhập.
    if (sessionStorage.getItem("t.seeded")) return; sessionStorage.setItem("t.seeded", "1");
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

async function caseTwoOrders(browser) {
  const m = gia(T);
  const { pg, errs } = await open(browser, m);
  const R = "[A. chi phí đơn #101 rồi #102]";
  await toCustomer(pg);
  await costExpense(pg, "o1", 20000);
  await costExpense(pg, "o2", 30000);
  const rows = m.db.order_expenses;
  ok(`${R} đơn #101 có khoản chi phí 20.000 trên máy chủ`, rows.some(r => r.order_id === "o1" && r.amount === 20000), rows);
  ok(`${R} đơn #102 có khoản chi phí 30.000 trên máy chủ`, rows.some(r => r.order_id === "o2" && r.amount === 30000), rows);
  ok(`${R} đúng 2 dòng`, rows.length === 2, rows.length);
  ok(`${R} hai lần mở ô: hai mã lần ghi khác nhau`, rows.length === 2 && rows[0].req_id && rows[1].req_id && rows[0].req_id !== rows[1].req_id, rows.map(r => r.req_id));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseOrderExpenseLost(browser) {
  let drops = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "order_expenses" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[B. chi phí đơn mất phản hồi]";
  await toCustomer(pg);
  await costExpense(pg, "o1", 20000);
  const m1 = await formMsg(pg);
  ok(`${R} lần đầu: máy chủ có 1 dòng`, m.db.order_expenses.length === 1, m.db.order_expenses.length);
  // Lưu lại trên cùng ô (nếu app còn cho bấm).
  const again = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
  if (again) await saveOform(pg);
  ok(`${R} sau lưu lại: vẫn chỉ 1 dòng`, m.db.order_expenses.length === 1, m.db.order_expenses);
  // Ô mở lại (nếu có) không còn số tiền cũ để gửi lần nữa.
  const again2 = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
  if (again2) await saveOform(pg);
  ok(`${R} thêm một lần lưu nữa: vẫn chỉ 1 dòng`, m.db.order_expenses.length === 1, m.db.order_expenses.length);
  ok(`${R} có báo cho chủ biết (lần đầu chưa rõ)`, !!m1, m1);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function toMonthly(pg) {
  await pg.click('[data-screen="report"]');
  await pg.click('[data-go="monthly"]');
  await pg.waitForSelector("#mx-cat");
  // Chờ màn chi phí tháng tải xong số liệu (vẽ lại xong) rồi mới điền: tránh điền vào ô cũ đã bị thay khi máy bận.
  await pg.waitForSelector("[data-mx-net]", { timeout: 10000 }).catch(() => {});
}
async function addMonthly(pg, amount) {
  await pg.selectOption("#mx-cat", "7");
  for (let i = 0; i < 3; i++) {
    await pg.fill("#mx-amount", String(amount));
    if (await pg.waitForFunction(v => { const e = document.getElementById("mx-amount"); return e && e.value === v; }, String(amount), { timeout: 1000 }).then(() => true).catch(() => false)) break;
  }
  await pg.click("[data-mx-add]");
  await pg.waitForFunction(() => { const b = document.querySelector("[data-mx-add]"); return b && !b.disabled; }, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(600);
}
const mxText = pg => pg.evaluate(() => { const e = document.querySelector("#screen-monthly, #mx-general"); return document.body.innerText; });
async function caseMonthlyLost(browser) {
  let drops = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "monthly_expenses" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[C. chi phí tháng mất phản hồi]";
  await toMonthly(pg);
  await addMonthly(pg, 150000);
  ok(`${R} lần đầu: máy chủ có 1 dòng`, m.db.monthly_expenses.length === 1, m.db.monthly_expenses.length);
  // Ô thêm khóa cứng (chưa rõ): gửi lại y nguyên.
  await pg.click("[data-pend-resend]:not([disabled])", { timeout: 10000 });
  await pg.waitForFunction(() => { const b = document.querySelector("[data-mx-add]"); return b && !b.disabled; }, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(800);
  ok(`${R} sau lưu lại: vẫn chỉ 1 dòng`, m.db.monthly_expenses.length === 1, m.db.monthly_expenses);
  const txt = await pg.$eval("#screen-monthly", e => e.innerText).catch(() => mxText(pg));
  ok(`${R} lưu lại: app báo đã thêm, không báo lỗi`, /đã thêm/i.test(txt) && !/trùng|conflict|lỗi/i.test((await pg.$eval("#screen-monthly p.error", e => e.textContent).catch(() => ""))), txt.slice(0, 300));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// C2 (Codex 27d793e..70a3fe3 lỗi 7): thêm chi phí tháng mất phản hồi (chưa rõ), rời sang màn khác rồi quay lại: như bấm Đóng —
// ô thêm trống, lần thêm sau dùng mã lần ghi MỚI (không báo "nội dung khác lần ghi trước").
async function caseMonthlyLeave(browser) {
  let drops = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "monthly_expenses" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[C2. rời màn chi phí tháng như bấm Đóng]";
  await toMonthly(pg);
  await addMonthly(pg, 150000);
  await pg.click('[data-screen="customers"]'); await pg.waitForTimeout(300);
  await toMonthly(pg);
  const st = await pg.evaluate(() => ({ amt: document.getElementById("mx-amount").value, bar: !!document.querySelector("#screen-monthly [data-pend-bar]"), dis: document.getElementById("mx-amount").disabled }));
  ok(`${R} quay lại: ô thêm trống, không còn thanh khóa`, st.amt === "" && !st.bar && !st.dis, st);
  await addMonthly(pg, 160000);
  const posts = m.log.filter(x => x.m === "POST" && x.tbl === "monthly_expenses").map(x => x.body);
  const err = await pg.$eval("#screen-monthly p.error", e => e.textContent).catch(() => "");
  ok(`${R} lần thêm sau: mã lần ghi mới, ghi được 160.000, không báo nội dung khác`, posts.length === 2 && posts[0].req_id !== posts[1].req_id && m.db.monthly_expenses.some(e => e.amount === 160000) && !/khác/i.test(err), { posts: posts.map(b => [b.amount, b.req_id && b.req_id.slice(0, 8)]), err });
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

async function caseMonthlyTwice(browser) {
  const m = gia(T);
  const { pg, errs } = await open(browser, m);
  const R = "[D. hai lần thêm chi phí tháng giống nhau]";
  const posts = () => m.log.filter(x => x.m === "POST" && x.tbl === "monthly_expenses").length;
  // Codex 27d793e..70a3fe3 mục III: không nuốt lỗi, không chờ cố định; chờ đúng lần gửi và câu trả lời.
  const addAndWait = async (amount, n) => {
    await pg.selectOption("#mx-cat", "7"); await pg.fill("#mx-amount", String(amount)); await pg.click("[data-mx-add]");
    for (let i = 0; i < 100 && posts() < n; i++) await pg.waitForTimeout(50);
  };
  await toMonthly(pg);
  await addAndWait(50000, 1);
  await pg.waitForFunction(() => { const b = document.querySelector("[data-mx-add]"); return b && !b.disabled; }, null, { timeout: 10000 });
  ok(`${R} lần 1: một dòng`, m.db.monthly_expenses.length === 1, m.db.monthly_expenses.length);
  await addAndWait(50000, 2);
  ok(`${R} lần 2 (mã mới, cùng tháng + loại + số tiền trong 30 phút): máy chủ từ chối nghi trùng, app hỏi`, await dupShown(pg) && m.db.monthly_expenses.length === 1, m.db.monthly_expenses.length);
  await pg.click("#dup-ask [data-dup-yes]");
  for (let i = 0; i < 100 && posts() < 3; i++) await pg.waitForTimeout(50);
  await pg.waitForFunction(() => { const b = document.querySelector("[data-mx-add]"); return b && !b.disabled; }, null, { timeout: 10000 });
  const rows = m.db.monthly_expenses;
  ok(`${R} "Vẫn ghi": hai dòng, hai mã lần ghi khác nhau, dòng sau đánh dấu đã xác nhận`, rows.length === 2 && rows[0].req_id !== rows[1].req_id && !!rows[0].req_id && rows[1].dup_ok === true && !rows[0].dup_ok, rows);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

async function caseMonthlyNegativeLost(browser) {
  let drops = 0;
  const T2 = Object.assign({}, T, { monthly_expenses: [{ id: "mx0", month: today.slice(0, 8) + "01", category_id: 7, amount: 80000, note: null, req_id: null, created_at: old + "T03:00:00Z", created_by: U }] });
  const m = gia(T2, { drop: (meth, tbl, body) => meth === "POST" && tbl === "monthly_expenses" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[G. điều chỉnh âm chi phí tháng mất phản hồi]";
  await toMonthly(pg);
  await pg.selectOption("#mx-cat", "7");
  await pg.fill("#mx-amount", "-80000"); await pg.fill("#mx-note", "Ghi nhầm (giả)");
  await pg.click("[data-mx-add]");
  await pg.waitForTimeout(1500);
  ok(`${R} lần đầu: máy chủ có thêm 1 dòng âm`, m.db.monthly_expenses.filter(r => r.amount === -80000).length === 1, m.db.monthly_expenses);
  await pg.click("[data-pend-resend]:not([disabled])", { timeout: 10000 });
  await pg.waitForTimeout(1500);
  const sent = m.log.filter(x => x.m === "POST" && x.tbl === "monthly_expenses").length;
  ok(`${R} đã gửi lại (2 lần gửi)`, sent === 2, sent);
  ok(`${R} sau gửi lại: vẫn 1 dòng âm`, m.db.monthly_expenses.filter(r => r.amount === -80000).length === 1, m.db.monthly_expenses);
  const txt = await pg.$eval("#screen-monthly", e => e.innerText).catch(() => "");
  const er = await pg.$eval("#screen-monthly p.error", e => e.textContent).catch(() => "");
  ok(`${R} app báo đã thêm, không báo lỗi`, /đã thêm/i.test(txt) && !er, { er, txt: txt.slice(0, 200) });
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// H (Codex 70a3fe3..ae40cd8 lỗi 12): kiểm lần gửi THẬT SỰ đi ra (POST chi phí tháng, đúng nội dung và mã lần ghi), chờ đúng lời báo;
// không nuốt lỗi chờ (.catch), không chờ cố định: bước nào không tới là ca hỏng.
async function caseConflict(browser) {
  const m = gia(T, { reject: (meth, tbl) => meth === "POST" && tbl === "monthly_expenses" ? { status: 400, json: { code: "P0001", message: "HH86_REQ_ID_CONFLICT", details: null, hint: null } } : null });
  const { pg, errs } = await open(browser, m);
  const R = "[H. máy chủ báo nội dung khác lần ghi trước]";
  await pg.click('[data-screen="report"]');
  await pg.click('[data-go="monthly"]');
  await pg.waitForSelector("[data-mx-net]", { timeout: 10000 });
  await pg.selectOption("#mx-cat", "7");
  await pg.fill("#mx-amount", "50000"); await pg.fill("#mx-note", "Tiền điện (giả)");
  await pg.waitForFunction(() => document.getElementById("mx-amount").value === "50000", null, { timeout: 2000 });
  const sent = pg.waitForRequest(r => r.method() === "POST" && /\/rest\/v1\/monthly_expenses/.test(r.url()), { timeout: 10000 });
  await pg.click("[data-mx-add]");
  const req = await sent, body = req.postDataJSON();
  const b = [].concat(body)[0] || {};
  ok(`${R} lần gửi thật sự đi ra: POST chi phí tháng 50.000, loại 7, ghi chú, có mã lần ghi`, b.amount === 50000 && String(b.category_id) === "7" && b.note === "Tiền điện (giả)"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(b.req_id || ""), b);
  ok(`${R} máy chủ giả nhận đúng một lần gửi, cùng mã`, m.log.filter(x => x.m === "POST" && x.tbl === "monthly_expenses").length === 1
    && m.log.find(x => x.m === "POST" && x.tbl === "monthly_expenses").body.req_id === b.req_id, m.log.filter(x => x.tbl === "monthly_expenses").length);
  await pg.waitForFunction(() => { const e = document.querySelector("#screen-monthly p.error"); return !!e && /nội dung khác lần ghi trước/i.test(e.textContent); }, null, { timeout: 10000 });
  const er = await pg.$eval("#screen-monthly p.error", e => e.textContent);
  const txt = await pg.$eval("#screen-monthly", e => e.innerText);
  ok(`${R} báo "nội dung khác lần ghi trước" (lời báo lỗi của ô thêm)`, /nội dung khác lần ghi trước/i.test(er) && !/HH86_/.test(er), er);
  ok(`${R} không báo đã thêm`, !/đã thêm/i.test(txt), txt.slice(0, 300));
  ok(`${R} máy chủ không có dòng nào`, m.db.monthly_expenses.length === 0, m.db.monthly_expenses);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function casePayLate(browser) {
  let n = 0;
  const m = gia(T, { late: (meth, tbl) => tbl === "payments" && ++n === 1 ? 4000 : 0 });
  const { pg, errs } = await open(browser, m);
  const R = "[I. khoản trả 504, máy chủ ghi xong sau lần đối chiếu]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])");
  await pg.fill("#pay-amount", "200000"); await pg.click('#pay-method [data-pm="cash"]');
  await pg.click("#pay-save");
  await pg.waitForFunction(() => /đã tải lại/i.test(document.getElementById("pay-error").textContent), null, { timeout: 3500 }).catch(() => {});
  const st = await pg.evaluate(() => ({ open: !document.getElementById("pay").hidden, save: document.getElementById("pay-save").disabled, amt: document.getElementById("pay-amount").value,
    amtDis: document.getElementById("pay-amount").disabled, rs: !!document.querySelector("#pay [data-pend-resend]"), msg: document.getElementById("pay-error").textContent }));
  ok(`${R} đối chiếu xong khi máy chủ CHƯA ghi: máy chủ 0 khoản`, m.db.payments.length === 0, m.db.payments.length);
  ok(`${R} ô vẫn khóa sau đối chiếu (nút lưu, ô số tiền), giữ đúng 200.000, còn Gửi lại y nguyên`, st.open && st.save && st.amtDis && st.amt === "200000" && st.rs, st);
  await pg.waitForTimeout(4000);   // giao dịch hoàn tất muộn
  ok(`${R} máy chủ ghi xong (muộn): 1 khoản`, m.db.payments.length === 1, m.db.payments.length);
  await pg.click("#pay [data-pend-resend]");
  await pg.waitForSelector("#pay[hidden]", { state: "attached", timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(800);
  const posts = m.log.filter(x => x.m === "POST" && x.tbl === "payments");
  ok(`${R} gửi lại y nguyên: cùng mã, cùng nội dung`, posts.length === 2 && posts[0].body.req_id === posts[1].body.req_id && JSON.stringify(posts[0].body) === JSON.stringify(posts[1].body), posts.map(x => x.body));
  ok(`${R} gửi lại: app coi là thành công (ô đóng), máy chủ vẫn 1 khoản`, await pg.$eval("#pay", e => e.hidden) && m.db.payments.length === 1, m.db.payments.length);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// Gửi lại trong ô đang mở: nút "Gửi lại y nguyên" nếu ô đang khóa chờ, không thì nút lưu của ô (khi đã mở lại).
async function resend(pg, dlg) {
  await pg.waitForFunction(d => document.querySelector(`#${d} [data-pend-resend]:not([disabled])`) || !document.getElementById(`${d}-save`).disabled, dlg, { timeout: 10000 }).catch(() => {});
  const b = await pg.$(`#${dlg} [data-pend-resend]:not([disabled])`);
  await (b ? pg.click(`#${dlg} [data-pend-resend]:not([disabled])`) : pg.click(`#${dlg}-save`));
  await pg.waitForTimeout(1200);
}
async function caseDuseLost(browser) {
  let drops = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "deposit_uses" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[E. trừ cọc mất phản hồi]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-duse="c1"]');
  await pg.click('[data-duse="c1"]'); await pg.waitForSelector("#duse:not([hidden])");
  await pg.fill("#duse-amount", "100000");
  await pg.click("#duse-save");
  await pg.waitForSelector("#duse-error:not([hidden])", { timeout: 10000 }).catch(() => {});
  ok(`${R} lần đầu: máy chủ có 1 dòng`, m.db.deposit_uses.length === 1, m.db.deposit_uses.length);
  ok(`${R} lần ghi mang mã lần ghi`, !!(m.db.deposit_uses[0] && m.db.deposit_uses[0].req_id), m.db.deposit_uses[0]);
  await resend(pg, "duse");
  ok(`${R} gửi lại: vẫn chỉ 1 dòng, trừ đúng 100.000`, m.db.deposit_uses.length === 1 && m.db.deposit_uses[0].amount === 100000, m.db.deposit_uses);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseRefundLost(browser) {
  let drops = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "refunds" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[F. hoàn tiền mất phản hồi]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-refund="c1"]');
  await pg.click('[data-refund="c1"]'); await pg.waitForSelector("#refund:not([hidden])");
  await pg.fill("#refund-amount", "50000"); await pg.fill("#refund-reason", "Khách xin lại (giả)");
  await pg.click("#refund-save");
  await pg.waitForSelector("#refund-error:not([hidden])", { timeout: 10000 }).catch(() => {});
  ok(`${R} lần đầu: máy chủ có 1 dòng`, m.db.refunds.length === 1, m.db.refunds.length);
  ok(`${R} lần ghi mang mã lần ghi`, !!(m.db.refunds[0] && m.db.refunds[0].req_id), m.db.refunds[0]);
  await resend(pg, "refund");
  ok(`${R} gửi lại: vẫn chỉ 1 dòng, hoàn đúng 50.000`, m.db.refunds.length === 1 && m.db.refunds[0].amount === 50000, m.db.refunds);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

// ---- Cảnh báo nghi trùng (Codex 0785853..27d793e lỗi 1, 2, 4, 11, 12; chủ duyệt 18/12/2026) ----
// Máy chủ giả trả các khoản cùng khách + cùng số tiền + cùng loại trong 30 phút (như hàm hh86_nghi_trung).
const dupShown = pg => pg.waitForSelector("#dup-ask [data-dup-yes]", { timeout: 5000 }).then(() => true).catch(() => false);
const payPosts = m => m.log.filter(x => x.m === "POST" && x.tbl === "payments").length;
async function payOpen(pg) {
  if (!(await pg.$('#sheet:not([hidden]) [data-pay="c1"]'))) { await pg.click('[data-screen="customers"]'); await pg.click('li.card[data-id="c1"]'); }
  await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])");
}
async function payFill(pg, amt) { await pg.fill("#pay-amount", String(amt)); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); }
const pendKeys = pg => pg.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("hh86.pend")));
// Chốt nghi trùng nằm TRONG giao dịch ghi ở máy chủ (Codex 27d793e..70a3fe3 lỗi 1, chủ DUYỆT 19/12/2026): máy chủ giả từ chối
// HH86_NGHI_TRUNG (kèm khoản cũ) như migration 20261219100000; app hỏi, "Vẫn ghi" gửi lại CÙNG mã với dup_ok = true.
const payBodies = m => m.log.filter(x => x.m === "POST" && x.tbl === "payments").map(x => x.body);
async function caseDupTwoTabs(browser) {
  const m = gia(T);
  const a = await open(browser, m), b = await open(browser, m);
  const R = "[N1. hai tab ghi cùng khoản 200.000, lần lượt]";
  await payOpen(a.pg); await payOpen(b.pg);
  await payFill(a.pg, 200000); await a.pg.waitForSelector("#pay[hidden]", { state: "attached", timeout: 10000 });
  ok(`${R} tab 1 ghi xong: 1 khoản`, m.db.payments.length === 1, m.db.payments.length);
  await payFill(b.pg, 200000);
  const shown = await dupShown(b.pg);
  const txt = shown ? await b.pg.$eval("#dup-ask", e => e.innerText) : "";
  ok(`${R} tab 2: máy chủ từ chối nghi trùng, app hỏi "Có thể trùng với khoản 200.000 lúc …", máy chủ vẫn 1 khoản`, shown && /trùng/i.test(txt) && /200\.000/.test(txt) && m.db.payments.length === 1, { txt, n: m.db.payments.length });
  const n0 = payBodies(m).length;
  if (shown) { await b.pg.click("#dup-ask [data-dup-no]"); await b.pg.waitForSelector("#dup-ask", { state: "detached", timeout: 5000 }); }
  // Codex 70a3fe3..ae40cd8 lỗi 8: "Không ghi" là hủy chủ động: ô đóng, hồ sơ khách báo "Bạn đã chọn không ghi khoản …".
  await b.pg.waitForFunction(() => document.getElementById("pay").hidden && /Bạn đã chọn không ghi khoản 200\.000/.test(document.getElementById("sheet").innerText), null, { timeout: 5000 }).catch(() => {});
  ok(`${R} chọn "Không ghi": không gửi thêm, máy chủ vẫn 1 khoản, ô đóng, báo "Bạn đã chọn không ghi khoản 200.000"`, payBodies(m).length === n0 && m.db.payments.length === 1
    && await b.pg.$eval("#pay", e => e.hidden) && /Bạn đã chọn không ghi khoản 200\.000/.test(await b.pg.$eval("#sheet", e => e.innerText)), payBodies(m).length - n0);
  // Mở lại ô, nhập lại: máy chủ lại hỏi; lần này chọn "Vẫn ghi".
  await payOpen(b.pg); await payFill(b.pg, 200000);
  ok(`${R} mở lại ô, ghi lại: máy chủ lại hỏi nghi trùng`, await dupShown(b.pg), null);
  await b.pg.click("#dup-ask [data-dup-yes]"); await b.pg.waitForSelector("#pay[hidden]", { state: "attached", timeout: 10000 });
  const bs = payBodies(m), last = bs[bs.length - 1], prev = bs[bs.length - 2];
  ok(`${R} chọn "Vẫn ghi": gửi lại CÙNG mã lần ghi với dup_ok = true, máy chủ 2 khoản`, m.db.payments.length === 2 && last.dup_ok === true && last.req_id === prev.req_id && !prev.dup_ok, bs.slice(-2));
  ok(`${R} không lỗi trên trang`, !a.errs.length && !b.errs.length, a.errs.concat(b.errs).slice(0, 3));
  await a.pg.close(); await b.pg.close();
}
// Hai tab bấm lưu CÙNG LÚC (máy chủ chậm 800 ms): chỉ một khoản; tab kia được hỏi nghi trùng (Codex 27d793e..70a3fe3 lỗi 1, mục III).
async function caseDupTwoTabsSameTime(browser) {
  const m = gia(T, { delay: (meth, tbl) => meth === "POST" && tbl === "payments" ? 800 : 0 });
  const a = await open(browser, m), b = await open(browser, m);
  const R = "[N1b. hai tab bấm lưu cùng lúc]";
  await payOpen(a.pg); await payOpen(b.pg);
  for (const x of [a, b]) { await x.pg.fill("#pay-amount", "200000"); await x.pg.click('#pay-method [data-pm="cash"]'); }
  await Promise.all([a.pg.click("#pay-save"), b.pg.click("#pay-save")]);
  const asked = await Promise.all([dupShown(a.pg), dupShown(b.pg)]);
  ok(`${R} máy chủ chỉ có MỘT khoản`, m.db.payments.length === 1, m.db.payments.length);
  ok(`${R} đúng một tab được hỏi nghi trùng`, asked.filter(Boolean).length === 1, asked);
  ok(`${R} hai lần gửi có hai mã khác nhau (hai ô khác nhau)`, new Set(payBodies(m).map(x => x.req_id)).size === 2, payBodies(m).map(x => x.req_id));
  await a.pg.close(); await b.pg.close();
}
async function caseDupReload(browser) {
  let n = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "payments" && ++n === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[N2. mất phản hồi khoản trả, tải lại trang rồi ghi lại]";
  await payOpen(pg); await payFill(pg, 200000);
  await pg.waitForSelector("#pay [data-pend-resend]", { timeout: 10000 });
  await pg.waitForSelector("#pay .pend-recent", { timeout: 10000 });   // tải lại từ máy chủ xong
  const st = await pg.evaluate(() => ({ rs: !!document.querySelector("#pay [data-pend-resend]"), cl: !!document.querySelector("#pay [data-pend-close]"), open: !!document.querySelector("#pay [data-pend-open]"),
    recent: (document.querySelector("#pay .pend-recent") || {}).innerText || "" }));
  ok(`${R} chưa rõ: chỉ còn "Gửi lại y nguyên" và "Đóng", hiện các khoản gần nhất của khách (có 200.000)`, st.rs && st.cl && !st.open && /200\.000/.test(st.recent), st);
  ok(`${R} không lưu gì của ô vào trình duyệt (hh86.pend.*)`, (await pendKeys(pg)).length === 0, await pendKeys(pg));
  await pg.reload(); await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await payOpen(pg);
  const after = await pg.evaluate(() => ({ amt: document.getElementById("pay-amount").value, dis: document.getElementById("pay-amount").disabled, rs: !!document.querySelector("#pay [data-pend-resend]") }));
  ok(`${R} sau tải lại: ô mới, không khóa, không còn bản chụp (không giữ 200.000)`, after.amt !== "200000" && !after.dis && !after.rs, after);
  await payFill(pg, 200000);
  ok(`${R} ghi lại 200.000 (mã mới): máy chủ từ chối nghi trùng, app hỏi, máy chủ vẫn 1 khoản`, (await dupShown(pg)) && m.db.payments.length === 1, m.db.payments.length);
  await pg.click("#dup-ask [data-dup-no]");
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseDupRelogin(browser) {
  let n = 0;
  const m = gia(T, { drop: (meth, tbl) => meth === "POST" && tbl === "payments" && ++n === 1 });
  const R = "[N3. hết phiên đăng nhập rồi ghi lại]";
  const a = await open(browser, m);
  await payOpen(a.pg); await payFill(a.pg, 200000);
  await a.pg.waitForSelector("#pay [data-pend-resend]", { timeout: 10000 });
  await a.pg.close();
  // Phiên mới (đăng nhập lại). Bản chụp kiểu cũ còn sót trong trình duyệt (có Lương, giá vốn): app phải xóa, không hiện lại.
  const b = await open(browser, m);
  await b.pg.evaluate(() => { localStorage.setItem("hh86.pend.mx", JSON.stringify({ key: "mx", data: { category_id: 9, amount: 15000000, note: "Lương giả" } }));
    localStorage.setItem("hh86.pend.oform", JSON.stringify({ key: "oform", data: { unit_cost: 70000 } })); });
  await b.pg.reload(); await b.pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  ok(`${R} bản chụp cũ trong trình duyệt bị xóa khi mở app (không lộ Lương, giá vốn)`, (await pendKeys(b.pg)).length === 0, await pendKeys(b.pg));
  await payOpen(b.pg); await payFill(b.pg, 200000);
  ok(`${R} ghi lại 200.000 sau khi đăng nhập lại: máy chủ từ chối nghi trùng, app hỏi, vẫn 1 khoản`, (await dupShown(b.pg)) && m.db.payments.length === 1, m.db.payments.length);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs.slice(0, 3));
  await b.pg.close();
}
// Ca 504: giao dịch đầu còn chạy (hoàn tất sau 3 giây); người dùng bấm Đóng, mở ô MỚI ghi lại cùng khoản (mã mới):
// máy chủ chờ giao dịch đầu xong (khóa theo khách) rồi từ chối nghi trùng; chỉ một khoản (Codex 27d793e..70a3fe3 lỗi 1, mục III).
async function caseDupLateNewDialog(browser) {
  let n = 0;
  const m = gia(T, { late: (meth, tbl) => tbl === "payments" && ++n === 1 ? 3000 : 0 });
  const { pg, errs } = await open(browser, m);
  const R = "[N5. 504, Đóng rồi mở ô mới khi giao dịch đầu chưa xong]";
  await payOpen(pg); await payFill(pg, 200000);
  await pg.waitForSelector("#pay [data-pend-close]:not([disabled])", { timeout: 10000 });
  await pg.click("#pay [data-pend-close]");
  await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]', { timeout: 20000 });
  await pg.waitForFunction(() => !document.getElementById("pay-save") || true);
  await payOpen(pg);
  await pg.waitForFunction(() => !document.getElementById("pay-save").disabled, null, { timeout: 20000 });
  await payFill(pg, 200000);
  const shown = await dupShown(pg);
  ok(`${R} lần ghi lại bị máy chủ từ chối nghi trùng sau khi giao dịch đầu xong; app hỏi`, shown && m.db.payments.length === 1, m.db.payments.length);
  const bs = payBodies(m);
  ok(`${R} hai lần gửi có mã khác nhau (ô mới), chỉ một khoản`, bs.length === 2 && bs[0].req_id !== bs[1].req_id && m.db.payments.length === 1, bs.map(x => x.req_id));
  if (shown) await pg.click("#dup-ask [data-dup-no]");
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function startOrder(pg) {
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
  await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
  await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
  await pg.fill('[data-qty="0"]', "1"); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(150);
}
async function caseDupOrder(browser) {
  const m = gia(T);
  const { pg, errs } = await open(browser, m);
  const R = "[N4. tạo đơn trùng sau khi tải lại]";
  // Đơn có dòng hàng (Codex 70a3fe3..ae40cd8 lỗi 4: máy chủ hỏi ngay sau lệnh thêm dòng; "Không ghi" để lại đầu đơn nháp trống).
  const newOrders = () => m.db.orders.filter(o => o.id !== "o1" && o.id !== "o2" && m.db.order_lines.some(l => l.order_id === o.id));
  await startOrder(pg); await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 }).catch(() => {});
  ok(`${R} đơn đầu đã lưu: 1 đơn mới`, newOrders().length === 1, newOrders().length);
  await pg.reload(); await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await startOrder(pg); await pg.click("#save-order");
  const shown = await dupShown(pg);
  const txt = shown ? await pg.$eval("#dup-ask", e => e.innerText) : "";
  ok(`${R} đơn giống hệt (cùng khách, cùng 100.000): hỏi TRƯỚC khi ghi dòng hàng`, shown && /100\.000/.test(txt) && newOrders().length === 1, { txt, n: newOrders().length });
  if (shown) { await pg.click("#dup-ask [data-dup-no]"); await pg.waitForTimeout(800); }
  ok(`${R} "Không ghi": không có đơn thứ hai có dòng hàng`, newOrders().length === 1, newOrders().length);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

// ---- So nội dung đúng khi gửi lại (Codex 0785853..27d793e lỗi 5, 6) ----
async function casePayMidnight(browser) {
  let n = 0, day = "2026-12-18";
  const m = gia(T, { today: () => day, drop: (meth, tbl) => meth === "POST" && tbl === "payments" && ++n === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[P1. khoản trả chưa rõ, gửi lại y nguyên sau nửa đêm]";
  await payOpen(pg); await payFill(pg, 200000);
  await pg.waitForSelector("#pay [data-pend-resend]", { timeout: 10000 }).catch(() => {});
  day = "2026-12-19";   // máy chủ đã sang ngày mới
  await resend(pg, "pay");
  await pg.waitForSelector("#pay[hidden]", { state: "attached", timeout: 10000 }).catch(() => {});
  const posts = m.log.filter(x => x.m === "POST" && x.tbl === "payments").map(x => x.body);
  const msg = await pg.$eval("#pay-error", e => e.hidden ? "" : e.textContent).catch(() => "");
  ok(`${R} hai lần gửi cùng mã, cùng ngày thu (chốt lúc mở ô, luôn gửi kèm)`, posts.length === 2 && !!posts[0].paid_on && posts[0].paid_on === posts[1].paid_on && posts[0].req_id === posts[1].req_id, posts);
  ok(`${R} gửi lại: thành công (ô đóng), không báo "nội dung khác", máy chủ 1 khoản`, await pg.$eval("#pay", e => e.hidden) && !/khác/i.test(msg) && m.db.payments.length === 1, { msg, n: m.db.payments.length });
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// P2 (Codex 27d793e..70a3fe3 lỗi 5): trang mở từ hôm qua (D.today cũ). Mở ô thu sau nửa đêm: ngày thu và giới hạn max là ngày Việt Nam
// lúc MỞ ô; mở ô lúc 23:58, bấm lưu sau nửa đêm: lần gửi đầu vẫn là ngày lúc mở ô.
async function casePayDateAtOpen(browser) {
  const m = gia(T);
  const vnDay = ms => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);
  const X = vnDay(Date.now()), T0 = Date.parse(`${X}T23:50:00+07:00`);
  const R = "[P2. ngày thu lấy lúc mở ô]";
  const { pg, errs } = await open(browser, m, async page => { await page.clock.setFixedTime(T0); });
  const d1 = vnDay(T0 + 20 * 60e3), d2 = vnDay(T0 + 24 * 3600e3 + 12 * 60e3);
  await pg.clock.setFixedTime(T0 + 20 * 60e3);          // 00:10 ngày hôm sau, trang chưa tải lại
  await payOpen(pg);
  const v = await pg.evaluate(() => ({ v: document.getElementById("pay-date").value, max: document.getElementById("pay-date").max }));
  ok(`${R} mở ô sau nửa đêm: ngày thu và max là ${d1}`, v.v === d1 && v.max === d1, v);
  await pg.click("#pay-cancel");
  await pg.clock.setFixedTime(T0 + 24 * 3600e3 + 8 * 60e3);   // 23:58 ngày d1
  await payOpen(pg);
  await pg.clock.setFixedTime(T0 + 24 * 3600e3 + 12 * 60e3);   // 00:02 ngày d2, rồi mới bấm lưu
  await payFill(pg, 200000);
  await pg.waitForSelector("#pay", { state: "hidden", timeout: 10000 }).catch(() => {});
  const posts = payBodies(m);
  ok(`${R} mở ô 23:58, lưu sau nửa đêm: lần gửi đầu ngày ${d1} (lúc mở ô), không phải ${d2}`, posts.length === 1 && posts[0].paid_on === d1, posts.map(b => b.paid_on));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

// P3 (Codex 70a3fe3..ae40cd8 lỗi 5): ngày thu của khoản trả ngay chốt khi BẮT ĐẦU nhập đơn (thêm hàng) hoặc khi bật "trả ngay" lần đầu,
// không phải lúc vào app; giữ trong bản chụp khi lưu.
async function casePayNowDate(browser) {
  const vnDay = ms => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);
  const X = vnDay(Date.now()), T0 = Date.parse(`${X}T23:50:00+07:00`);
  const R = "[P3. ngày thu của khoản trả ngay]";
  const payNow = async pg => { await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]'); };
  {
    const m = gia(T);
    const { pg, errs } = await open(browser, m, async page => { await page.clock.setFixedTime(T0); });   // vào app 23:50 ngày X
    await pg.clock.setFixedTime(T0 + 20 * 60e3);                                                     // 00:10 hôm sau mới nhập đơn
    const d1 = vnDay(T0 + 20 * 60e3);
    // Vào thẳng tab "Nhập đơn" (đơn trống tạo sẵn lúc vào app), chọn khách, thêm hàng.
    await pg.click('[data-screen="order"]'); await pg.waitForSelector("#screen-order:not([hidden])");
    await pg.click("#pick-customer"); await pg.click('[data-pick="c1"]');
    await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
    await payNow(pg);
    await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 }).catch(() => {});
    const posts = payBodies(m);
    ok(`${R} vào app 23:50 ngày ${X}, 00:10 mới nhập đơn và bật trả ngay: ngày thu ${d1}`, posts.length === 1 && posts[0].paid_on === d1, posts.map(b => b.paid_on));
    ok(`${R} không lỗi trên trang (a)`, !errs.length, errs.slice(0, 3));
    await pg.close();
  }
  {
    const m = gia(T);
    const T1 = T0 + 24 * 3600e3 + 8 * 60e3, d1 = vnDay(T1);                                          // 23:58 ngày d1
    const { pg, errs } = await open(browser, m, async page => { await page.clock.setFixedTime(T1); });
    await startOrder(pg); await payNow(pg);
    await pg.clock.setFixedTime(T1 + 4 * 60e3);                                                      // 00:02 hôm sau mới bấm Lưu
    // Codex 7334225 mục 8 (23/12/2026): lần bấm đầu chỉ đổi ngày giao trên màn sang ngày mới và nhắc xem lại; bấm lần nữa mới lưu.
    await pg.click("#save-order"); await pg.waitForSelector("#save-error:not([hidden])", { timeout: 5000 }).catch(() => {});
    ok(`${R} qua nửa đêm: nhắc xem lại ngày giao, chưa gửi gì`, /ngày mới/.test(await pg.$eval("#save-error", e => e.textContent)) && !payBodies(m).length);
    await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 }).catch(() => {});
    const posts = payBodies(m);
    ok(`${R} bắt đầu nhập 23:58 ngày ${d1}, lưu 00:02 hôm sau: ngày thu vẫn ${d1}`, posts.length === 1 && posts[0].paid_on === d1, posts.map(b => b.paid_on));
    ok(`${R} không lỗi trên trang (b)`, !errs.length, errs.slice(0, 3));
    await pg.close();
  }
}
async function caseDuseAutoOrder(browser) {
  let drops = 0;
  // Khoản cọc gắn đơn #102: trừ cọc không chọn đơn đích -> máy chủ tự điền đơn của khoản cọc (như chốt deposit_uses_guard).
  const T2 = Object.assign({}, T, { payments: [{ id: "pd", customer_id: "c1", amount: 300000, method: "cash", paid_on: old, status: "confirmed", is_deposit: true, order_id: "o2", req_id: null }],
    deposits_held: [Object.assign({}, T.deposits_held[0], { order_id: "o2" })] });
  const m = gia(T2, { drop: (meth, tbl) => meth === "POST" && tbl === "deposit_uses" && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = "[P2. trừ cọc đơn đích tự điền, gửi lại y nguyên]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-duse="c1"]');
  await pg.click('[data-duse="c1"]'); await pg.waitForSelector("#duse:not([hidden])");
  await pg.fill("#duse-amount", "100000");
  await pg.click("#duse-save");
  await pg.waitForSelector("#duse [data-pend-resend]", { timeout: 10000 }).catch(() => {});
  const first = m.log.find(x => x.m === "POST" && x.tbl === "deposit_uses");
  ok(`${R} máy chủ đã ghi 1 dòng, đơn đích tự điền #102`, m.db.deposit_uses.length === 1 && m.db.deposit_uses[0].order_id === "o2", { sent: first && first.body, db: m.db.deposit_uses });
  await resend(pg, "duse");
  await pg.waitForSelector("#duse[hidden]", { state: "attached", timeout: 10000 }).catch(() => {});
  const msg = await pg.$eval("#duse-error", e => e.hidden ? "" : e.textContent).catch(() => "");
  ok(`${R} gửi lại: thành công, không báo "nội dung khác", vẫn 1 dòng`, await pg.$eval("#duse", e => e.hidden) && !/khác/i.test(msg) && m.db.deposit_uses.length === 1, { msg, n: m.db.deposit_uses.length });
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

// ---- Đọc lại lần ghi cũ đã BỊ TỪ CHỐI (Codex 0785853..27d793e lỗi 7) ----
// Lần ghi mất phản hồi; trong lúc đó chủ / kế toán từ chối dòng đó. Gửi lại y nguyên: máy chủ báo đã có (HH86_REQ_ID_DONE), app đọc lại
// theo mã thấy trạng thái "rejected" -> phải báo rõ là BỊ TỪ CHỐI, không báo đã ghi / chờ duyệt.
async function caseRejectedOld(browser, tbl, dlg, fill) {
  let drops = 0;
  const m = gia(T, { drop: (meth, t) => meth === "POST" && t === tbl && ++drops === 1 });
  const { pg, errs } = await open(browser, m);
  const R = `[S. ${tbl}: lần ghi trước đã bị từ chối]`;
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector(`#sheet:not([hidden]) [data-${dlg === "pay" ? "pay" : dlg}="c1"]`);
  await pg.click(`[data-${dlg}="c1"]`); await pg.waitForSelector(`#${dlg}:not([hidden])`);
  await fill(pg);
  await pg.click(`#${dlg}-save`);
  await pg.waitForSelector(`#${dlg} [data-pend-resend]`, { timeout: 10000 }).catch(() => {});
  ok(`${R} máy chủ đã ghi 1 dòng`, m.db[tbl].length === 1, m.db[tbl].length);
  if (m.db[tbl][0]) m.db[tbl][0].status = "rejected";
  await resend(pg, dlg);
  await pg.waitForTimeout(800);
  const msg = await pg.evaluate(() => document.getElementById("sheet").innerText);
  ok(`${R} gửi lại: báo rõ BỊ TỪ CHỐI, không báo đã ghi / chờ duyệt`, /BỊ TỪ CHỐI/.test(msg) && m.db[tbl].length === 1, msg.slice(0, 300));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
const caseRejPay = b => caseRejectedOld(b, "payments", "pay", async pg => { await pg.fill("#pay-amount", "200000"); await pg.click('#pay-method [data-pm="cash"]'); });
const caseRejDuse = b => caseRejectedOld(b, "deposit_uses", "duse", async pg => { await pg.fill("#duse-amount", "100000"); });
const caseRejRefund = b => caseRejectedOld(b, "refunds", "refund", async pg => { await pg.fill("#refund-amount", "50000"); await pg.fill("#refund-reason", "Khách xin lại (giả)"); });

// G1, G2 (Codex 27d793e..70a3fe3 lỗi 4): ô giá vốn đổi giá vốn + chi phí trùng với khoản vừa ghi.
//  G1. Hỏi nghi trùng TRƯỚC khi ghi giá vốn; "Không ghi" thì không ghi giá vốn, không ghi chi phí; bấm Lưu lại vẫn không có dòng giá vốn thừa.
//  G2. Hàm hỏi trước không thấy (khoản kia ghi xen giữa), máy chủ từ chối chi phí SAU khi đã ghi giá vốn, chọn "Không ghi": báo đúng
//      "Đã ghi giá vốn, chưa ghi chi phí", tải lại từ máy chủ; bấm Lưu lại không ghi thêm dòng giá vốn.
async function costDupSetup(browser) {
  const m = gia(T);
  m.db.order_expenses.push({ id: "e0", order_id: "o1", kind: "foam", amount: 20000, note: null, req_id: "00000000-0000-4000-8000-0000000000e0", dup_ok: false, created_at: new Date(Date.now() - 5 * 60e3).toISOString() });
  const { pg, errs } = await open(browser, m);
  await toCustomer(pg);
  await pg.click('[data-ocost="o1"]'); await pg.waitForSelector("#oform:not([hidden]) #ocost-amount");
  await pg.fill('[data-ccost="l1"]', "75000"); await pg.fill('[data-ccnote="l1"]', "Giá nhập mới (giả)");
  await pg.selectOption("#ocost-kind", "foam"); await pg.fill("#ocost-amount", "20000");
  return { m, pg, errs };
}
const costPosts = m => m.log.filter(x => x.m === "POST" && x.tbl === "order_line_costs").length;
async function caseCostDupBefore(browser) {
  const { m, pg, errs } = await costDupSetup(browser);
  const R = "[G1. giá vốn + chi phí nghi trùng: hỏi trước khi ghi giá vốn]";
  await pg.click("#oform-save");
  const asked = await dupShown(pg);
  ok(`${R} có hỏi nghi trùng`, asked);
  ok(`${R} lúc hỏi chưa ghi giá vốn`, costPosts(m) === 0, costPosts(m));
  if (asked) await pg.click("#dup-ask [data-dup-no]");
  await pg.waitForTimeout(600);
  ok(`${R} "Không ghi": không có dòng giá vốn, chi phí mới`, costPosts(m) === 0 && m.db.order_expenses.length === 1, [costPosts(m), m.db.order_expenses.length]);
  // Codex 70a3fe3..ae40cd8 lỗi 8: "Không ghi" là hủy chủ động: ô đóng, hồ sơ khách báo rõ (không giữ ô để bấm lưu lại).
  ok(`${R} "Không ghi": ô đóng, hồ sơ khách báo "Bạn đã chọn không ghi khoản 20.000 …"`, await pg.$eval("#oform", e => e.hidden)
    && /Bạn đã chọn không ghi khoản 20\.000/.test(await pg.$eval("#sheet", e => e.innerText)), await pg.$eval("#sheet", e => e.innerText.slice(0, 200)));
  // Mở lại ô, nhập lại, lần này chọn "Vẫn ghi": đúng một dòng giá vốn, chi phí thứ hai mang dup_ok, máy chủ không hỏi lại.
  await pg.click('[data-ocost="o1"]'); await pg.waitForSelector("#oform:not([hidden]) #ocost-amount");
  await pg.fill('[data-ccost="l1"]', "75000"); await pg.fill('[data-ccnote="l1"]', "Giá nhập mới (giả)");
  await pg.selectOption("#ocost-kind", "foam"); await pg.fill("#ocost-amount", "20000");
  const again = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
  if (again) { await again.click(); if (await dupShown(pg)) await pg.click("#dup-ask [data-dup-yes]"); await pg.waitForSelector("#oform", { state: "hidden", timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(400); }
  const ex = m.db.order_expenses;
  ok(`${R} "Vẫn ghi": một dòng giá vốn, hai dòng chi phí (dòng sau dup_ok)`, costPosts(m) === 1 && ex.length === 2 && ex[1].dup_ok === true, [costPosts(m), ex.map(e => e.dup_ok)]);
  ok(`${R} không hỏi lần hai sau khi đã chọn "Vẫn ghi"`, !(await pg.$("#dup-ask")));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseCostDupAfter(browser) {
  global.NT_EMPTY = true;
  try {
    const { m, pg, errs } = await costDupSetup(browser);
    const R = "[G2. máy chủ từ chối chi phí sau khi đã ghi giá vốn]";
    await pg.click("#oform-save");
    const asked = await dupShown(pg);
    ok(`${R} máy chủ báo nghi trùng, app hỏi`, asked);
    ok(`${R} giá vốn đã ghi trước đó (1 dòng)`, costPosts(m) === 1, costPosts(m));
    if (asked) await pg.click("#dup-ask [data-dup-no]");
    await pg.waitForFunction(() => /Đã ghi giá vốn, chưa ghi chi phí/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(600);
    const txt = await pg.evaluate(() => document.body.innerText);
    ok(`${R} báo đúng "Đã ghi giá vốn, chưa ghi chi phí"`, /Đã ghi giá vốn, chưa ghi chi phí/.test(txt), txt.slice(0, 400));
    const cost = await pg.$eval('[data-ccost="l1"]', e => e.value).catch(() => null);
    ok(`${R} ô mở lại theo số máy chủ (giá vốn 75000)`, cost === "75000", cost);
    // Bấm Lưu lại (không nhập gì thêm): không ghi thêm dòng giá vốn.
    const again = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
    if (again) { await again.click(); await pg.waitForTimeout(1200); if (await pg.$("#dup-ask")) await pg.click("#dup-ask [data-dup-no]"); await pg.waitForTimeout(400); }
    ok(`${R} bấm Lưu lại: vẫn đúng 1 dòng giá vốn, 1 dòng chi phí`, costPosts(m) === 1 && m.db.order_line_costs.filter(k => k.order_line_id === "l1").length === 2 && m.db.order_expenses.length === 1,
      [costPosts(m), m.db.order_line_costs.length, m.db.order_expenses.length]);
    ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
    await pg.close();
  } finally { global.NT_EMPTY = false; }
}

// Codex 70a3fe3..ae40cd8 lỗi 6: ô số lượng nhận ".5005", "5.005e-1": đổi chính xác về 3 chữ số (0,501) trước khi gửi, như cột máy chủ.
async function caseKgForms(browser) {
  const R = "[Q1. số kg dạng .5005 / 5.005e-1]";
  for (const v of [".5005", "5.005e-1"]) {
    const m = gia(T);
    const { pg, errs } = await open(browser, m);
    await pg.click('[data-screen="customers"]');
    await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
    await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
    await pg.click('[data-sku="SP01"]'); await pg.waitForSelector('[data-qty="0"]');
    await pg.fill('[data-qty="0"]', v); await pg.dispatchEvent('[data-qty="0"]', "change"); await pg.waitForTimeout(150);
    await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 }).catch(() => {});
    const ls = m.log.filter(x => x.m === "POST" && x.tbl === "order_lines").flatMap(x => [].concat(x.body));
    ok(`${R} đơn mới nhập "${v}" kg: gửi qty_ordered 0.501, tiền 50.100`, ls.length === 1 && ls[0].qty_ordered === 0.501, ls.map(l => [l.qty_ordered, l.line_amount]));
    // Sửa ghi sai cùng dạng số: gửi đúng 0,501 kg (giảm 9,499 kg).
    await pg.click("#saved [data-tocustomers]");
    await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-oadj="o1"]');
    await pg.click('[data-oadj="o1"]'); await pg.waitForSelector("#oform:not([hidden])");
    await pg.click('[data-okind="entry_fix"]'); await pg.waitForSelector("#oadj-fixline");
    await pg.selectOption("#oadj-fixline", { index: 0 }); await pg.waitForSelector("#oadj-fixqty");
    await pg.fill("#oadj-fixqty", v); await pg.fill("#oadj-reason", "Ghi nhầm (giả)"); await pg.waitForTimeout(100);
    const a0 = m.log.filter(x => x.m === "POST" && x.tbl === "order_adjustments").length;
    await pg.click("#oform-save"); await pg.waitForSelector("#oform", { state: "hidden", timeout: 10000 }).catch(() => {});
    const ad = m.log.filter(x => x.m === "POST" && x.tbl === "order_adjustments").slice(a0).flatMap(x => [].concat(x.body));
    ok(`${R} Sửa ghi sai 10 kg → "${v}": gửi qty_change −9.499`, ad.length === 1 && ad[0].qty_change === -9.499, ad.map(r => r.qty_change));
    ok(`${R} không lỗi trên trang (${v})`, !errs.length, errs.slice(0, 3));
    await pg.close();
  }
}

// Codex 70a3fe3..ae40cd8 lỗi 7: ô giá vốn đã ghi giá vốn, chi phí chưa rõ (504, chưa ghi). Gửi lại y nguyên: máy chủ báo nghi trùng,
// chọn "Không ghi". Ô cũ không được giữ để bấm Lưu ghi thêm dòng giá vốn: đóng, tải lại, mở lại theo số máy chủ; Lưu lại không ghi thêm.
async function caseCostResendNo(browser) {
  global.NT_EMPTY = true;
  try {
    let n = 0;
    const m = gia(T, { reject: (meth, tbl) => meth === "POST" && tbl === "order_expenses" && ++n === 1 ? { status: 504, json: {} } : null });
    m.db.order_expenses.push({ id: "e0", order_id: "o1", kind: "foam", amount: 20000, note: null, req_id: "00000000-0000-4000-8000-0000000000e0", dup_ok: false, created_at: new Date(Date.now() - 5 * 60e3).toISOString() });
    const { pg, errs } = await open(browser, m);
    const R = "[G3. giá vốn đã ghi, gửi lại chi phí bị hủy \"Không ghi\"]";
    await toCustomer(pg);
    await pg.click('[data-ocost="o1"]'); await pg.waitForSelector("#oform:not([hidden]) #ocost-amount");
    await pg.fill('[data-ccost="l1"]', "75000"); await pg.fill('[data-ccnote="l1"]', "Giá nhập mới (giả)");
    await pg.selectOption("#ocost-kind", "foam"); await pg.fill("#ocost-amount", "20000");
    await pg.click("#oform-save");
    await pg.waitForSelector("#oform [data-pend-resend]:not([disabled])", { timeout: 10000 });
    ok(`${R} giá vốn đã ghi (1 lần), chi phí chưa rõ: ô khóa, có Gửi lại y nguyên`, costPosts(m) === 1, costPosts(m));
    await pg.click("#oform [data-pend-resend]");
    const asked = await dupShown(pg);
    ok(`${R} gửi lại: máy chủ báo nghi trùng, app hỏi`, asked);
    if (asked) await pg.click("#dup-ask [data-dup-no]");
    // Chờ ô mở lại xong (nút Lưu bật lại, có lời báo); không nhận lời báo hiện tạm trên ô cũ đang khóa.
    await pg.waitForFunction(() => { const e = document.querySelector("#oform:not([hidden]) p.error"), b = document.getElementById("oform-save");
      return e && /Bạn đã chọn không ghi khoản/.test(e.textContent) && b && !b.disabled; }, null, { timeout: 10000 }).catch(() => {});
    const txt = (await formMsg(pg)) || "";
    ok(`${R} báo rõ "Đã ghi giá vốn … Bạn đã chọn không ghi khoản 20.000 …", không hướng dẫn ghi lại`, /Đã ghi giá vốn/.test(txt) && /Bạn đã chọn không ghi khoản 20\.000/.test(txt) && !NO_GUIDE.test(txt), txt);
    const cost = await pg.$eval('#oform:not([hidden]) [data-ccost="l1"]', e => e.value).catch(() => null);
    const exp = await pg.$eval('#oform:not([hidden]) #ocost-amount', e => e.value).catch(() => null);
    ok(`${R} ô cũ đóng, mở lại theo số máy chủ (giá vốn 75000 đã ghi, ô chi phí trống)`, cost === "75000" && exp === "", [cost, exp]);
    const again = await pg.$("#oform:not([hidden]) #oform-save:not([disabled])");
    if (again) { await again.click(); await pg.waitForTimeout(1200); if (await pg.$("#dup-ask")) await pg.click("#dup-ask [data-dup-no]"); await pg.waitForTimeout(400); }
    ok(`${R} bấm Lưu lại: vẫn đúng 1 lần ghi giá vốn, không thêm chi phí`, costPosts(m) === 1 && m.db.order_line_costs.filter(k => k.order_line_id === "l1").length === 2 && m.db.order_expenses.length === 1,
      [costPosts(m), m.db.order_line_costs.length, m.db.order_expenses.length]);
    ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
    await pg.close();
  } finally { global.NT_EMPTY = false; }
}

// Codex 70a3fe3..ae40cd8 lỗi 8: "Không ghi" là hủy chủ động: báo "Bạn đã chọn không ghi khoản …", không hướng dẫn ghi lại, đóng ô.
const NO_GUIDE = /thử lại|ghi lại|Chưa ghi được|Chưa lưu được|bấm Lưu/i;
async function caseDupNoPay(browser) {
  global.NT_EMPTY = true;
  try {
    const m = gia(T);
    m.db.payments.push({ id: "p0", customer_id: "c1", amount: 200000, paid_on: today, method: "cash", order_id: null, is_deposit: false, note: null, status: "confirmed", req_id: "00000000-0000-4000-8000-0000000000a0", dup_ok: false, created_at: new Date(Date.now() - 5 * 60e3).toISOString(), created_by: U });
    const { pg, errs } = await open(browser, m);
    const R = "[K2. khoản trả: chọn \"Không ghi\"]";
    await payOpen(pg); await payFill(pg, 200000);
    const asked = await dupShown(pg);
    ok(`${R} máy chủ báo nghi trùng, app hỏi`, asked);
    if (asked) await pg.click("#dup-ask [data-dup-no]");
    await pg.waitForFunction(() => /Bạn đã chọn không ghi khoản/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
    const hidden = await pg.$eval("#pay", e => e.hidden);
    const msg = await pg.evaluate(() => document.getElementById("sheet").innerText);
    ok(`${R} ô Khách đã trả đóng`, hidden === true, hidden);
    ok(`${R} hồ sơ khách báo "Bạn đã chọn không ghi khoản Khoản thu 200.000…", không hướng dẫn ghi lại`, /Bạn đã chọn không ghi khoản/.test(msg) && /200\.000/.test(msg) && !NO_GUIDE.test(msg.split("\n").find(l => /Bạn đã chọn/.test(l)) || ""), msg.slice(0, 300));
    ok(`${R} không ghi gì`, m.db.payments.length === 1, m.db.payments.length);
    ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
    await pg.close();
  } finally { global.NT_EMPTY = false; }
}
async function caseDupNoMonthly(browser) {
  global.NT_EMPTY = true;
  try {
    const m = gia(T);
    const { pg, errs } = await open(browser, m);
    const R = "[K3. chi phí tháng: chọn \"Không ghi\"]";
    await toMonthly(pg); await addMonthly(pg, 150000);
    await pg.waitForFunction(() => /Đã thêm/.test(document.getElementById("monthly-body").innerText), null, { timeout: 10000 });
    await addMonthly(pg, 150000);
    const asked = await dupShown(pg);
    ok(`${R} máy chủ báo nghi trùng, app hỏi`, asked);
    if (asked) await pg.click("#dup-ask [data-dup-no]");
    await pg.waitForFunction(() => /Bạn đã chọn không ghi khoản/.test(document.getElementById("monthly-body").innerText), null, { timeout: 10000 }).catch(() => {});
    const body = await pg.evaluate(() => document.getElementById("monthly-body").innerText);
    const line = body.split("\n").find(l => /Bạn đã chọn/.test(l)) || "";
    const amt = await pg.$eval("#mx-amount", e => e.value).catch(() => null);
    ok(`${R} báo "Bạn đã chọn không ghi khoản …150.000", không hướng dẫn ghi lại`, /150\.000/.test(line) && !NO_GUIDE.test(line), line || body.slice(0, 300));
    ok(`${R} ô thêm được dọn (số tiền trống)`, amt === "", amt);
    ok(`${R} không ghi thêm (chỉ khoản đầu)`, m.db.monthly_expenses.length === 1, m.db.monthly_expenses.length);
    ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
    await pg.close();
  } finally { global.NT_EMPTY = false; }
}
async function caseDupNoCost(browser) {
  global.NT_EMPTY = true;
  try {
    const m = gia(T);
    m.db.order_expenses.push({ id: "e0", order_id: "o1", kind: "foam", amount: 20000, note: null, req_id: "00000000-0000-4000-8000-0000000000e0", dup_ok: false, created_at: new Date(Date.now() - 5 * 60e3).toISOString() });
    const { pg, errs } = await open(browser, m);
    const R = "[K4. chi phí đơn (không đổi giá vốn): chọn \"Không ghi\"]";
    await toCustomer(pg);
    await pg.click('[data-ocost="o1"]'); await pg.waitForSelector("#oform:not([hidden]) #ocost-amount");
    await pg.selectOption("#ocost-kind", "foam"); await pg.fill("#ocost-amount", "20000");
    await pg.click("#oform-save");
    const asked = await dupShown(pg);
    ok(`${R} máy chủ báo nghi trùng, app hỏi`, asked);
    if (asked) await pg.click("#dup-ask [data-dup-no]");
    await pg.waitForFunction(() => /Bạn đã chọn không ghi khoản/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
    const hidden = await pg.$eval("#oform", e => e.hidden);
    const msg = await pg.evaluate(() => document.getElementById("sheet").innerText);
    const line = msg.split("\n").find(l => /Bạn đã chọn/.test(l)) || "";
    ok(`${R} ô giá vốn đóng`, hidden === true, hidden);
    ok(`${R} hồ sơ khách báo "Bạn đã chọn không ghi khoản …20.000", không hướng dẫn ghi lại`, /20\.000/.test(line) && !NO_GUIDE.test(line), line || msg.slice(0, 300));
    ok(`${R} không ghi gì`, m.db.order_expenses.length === 1 && costPosts(m) === 0, [m.db.order_expenses.length, costPosts(m)]);
    ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
    await pg.close();
  } finally { global.NT_EMPTY = false; }
}

// R03 (Codex soát ae40cd8..f9b676b): hàng bán theo miếng làm tròn MỘT lần trên số người dùng nhập (quy tắc số nguyên cũ):
// 1.4999 → 1, 1.4995 → 1, 1.5 → 2, 2.4999 → 2. Trước: làm tròn 3 chữ số (1.4999 → 1,5) rồi làm tròn miếng (→ 2), tiền hàng gấp đôi.
// Kiểm cả màn Nhập đơn (đơn mới) và Sửa đơn (đơn chờ giao).
function tPieces() {
  const t2 = JSON.parse(JSON.stringify(T));
  t2.products.push({ sku: "SP03", name: "Hộp cá viên giả", slip_name: null, base_unit: "piece", is_active: true });
  t2.group_prices.push({ id: 3, group_code: "HST", sku: "SP03", price: 20000, effective_from: "2026-01-01" });
  t2.orders.push(Object.assign(ord("o3", 103), { status: "confirmed", delivered_at: null, delivered_by: null, delivery_on: today, goods_total: 60000, grand_total: 60000, profit_approved_at: null, profit_approved_by: null }));
  t2.order_lines.push({ id: "l3", order_id: "o3", sku: "SP03", unit: "piece", qty_ordered: 3, unit_price: 20000, line_amount: 60000, removed_at: null, price_source: "group", created_at: old + "T03:00:00Z" });
  return t2;
}
async function caseQtyPieces(browser) {
  const R = "[R03. hàng theo miếng làm tròn một lần]";
  for (const [v, want] of [["1.4999", 1], ["1.4995", 1], ["1.5", 2], ["2.4999", 2]]) {
    const m = gia(tPieces());
    const { pg, errs } = await open(browser, m);
    // Nhập đơn mới
    await pg.click('[data-screen="customers"]');
    await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-order="c1"]');
    await pg.click('[data-order="c1"]'); await pg.waitForSelector("#screen-order:not([hidden])");
    await pg.click('[data-sku="SP03"]'); await pg.waitForSelector('[data-qty="0"]');
    await pg.fill('[data-qty="0"]', v); await pg.dispatchEvent('[data-qty="0"]', "change");
    await pg.waitForFunction(w => document.querySelector('[data-qty="0"]').value === String(w), want, { timeout: 3000 }).catch(() => {});
    await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 });
    const ls = m.log.filter(x => x.m === "POST" && x.tbl === "order_lines").flatMap(x => [].concat(x.body));
    ok(`${R} Nhập đơn "${v}" miếng: gửi ${want} miếng`, ls.length === 1 && ls[0].qty_ordered === want, ls.map(l => l.qty_ordered));
    // Sửa đơn chờ giao (đơn #103 đang 3 miếng)
    await pg.click("#saved [data-tocustomers]");
    await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-oedit="o3"]');
    await pg.click('[data-oedit="o3"]'); await pg.waitForSelector('#oform:not([hidden]) [data-oqty="0"]');
    await pg.fill('[data-oqty="0"]', v);
    const n0 = m.log.length;
    await pg.click("#oform-save"); await pg.waitForSelector("#oform", { state: "hidden", timeout: 10000 });
    const ed = m.log.slice(n0).filter(x => x.m === "PATCH" && x.tbl === "order_lines" && x.body && "qty_ordered" in x.body).map(x => x.body.qty_ordered);
    ok(`${R} Sửa đơn 3 → "${v}" miếng: gửi ${want} miếng`, ed.length === 1 && ed[0] === want, ed);
    ok(`${R} không lỗi trên trang (${v})`, !errs.length, errs.slice(0, 3));
    await pg.close();
  }
}

// V1, V2 (Codex 27d793e..70a3fe3 lỗi 9): tab được kích hoạt lại thì đọc lại vai trò và trạng thái tài khoản.
//  V1. Chủ đang nhập khoản Lương ở chi phí tháng; ở chỗ khác chủ bị đổi thành kế toán. Quay lại tab: ô Lương bị xóa, app vẽ lại theo
//      vai trò mới (tên vai trò, màn Hôm nay có lời báo), không gửi gì.
//  V2. Tài khoản bị khóa: quay lại tab thì về màn đăng nhập, báo chưa được cấp quyền.
async function caseRoleChange(browser, lock) {
  const m = gia(Object.assign({}, T, { profiles: [Object.assign({}, T.profiles[0])],
    expense_categories: T.expense_categories.concat([{ id: 8, name: "Lương (giả)", is_salary: true, note_required: false, sort_order: 2, is_active: true }]) }));
  const { pg, errs } = await open(browser, m);
  const R = lock ? "[V2. tài khoản bị khóa, quay lại tab]" : "[V1. đổi vai trò khi đang nhập Lương, quay lại tab]";
  await toMonthly(pg);
  await pg.selectOption("#mx-cat", "8"); await pg.fill("#mx-amount", "5000000"); await pg.fill("#mx-note", "Lương tháng (giả)");
  const posts0 = m.log.filter(x => x.m === "POST").length;
  if (lock) m.db.profiles[0].is_active = false; else m.db.profiles[0].role = "accountant";
  await pg.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  if (lock) {
    await pg.waitForSelector("#screen-login:not([hidden])", { timeout: 10000 }).catch(() => {});
    const st = await pg.evaluate(() => ({ login: !document.getElementById("screen-login").hidden, shell: !document.getElementById("app-shell").hidden, txt: document.body.innerText }));
    ok(`${R} về màn đăng nhập, báo chưa được cấp quyền`, st.login && !st.shell && /chưa được cấp quyền/.test(st.txt), { login: st.login, shell: st.shell, txt: st.txt.slice(0, 200) });
    ok(`${R} không còn số Lương trên trang`, !/5\.000\.000|5000000/.test(st.txt));
  } else {
    // Codex 70a3fe3..ae40cd8 lỗi 2, 3, 9: vai trò đổi thì đăng xuất, xóa bộ nhớ, tải lại trang (không dọn từng phần).
    const st = await relogged(pg);
    ok(`${R} về màn đăng nhập, báo quyền vừa thay đổi`, st.login && !st.shell && /Quyền của tài khoản vừa thay đổi/.test(st.txt), { login: st.login, shell: st.shell, txt: st.txt.slice(0, 200) });
    ok(`${R} không còn số / ghi chú Lương trên trang, đã đăng xuất`, !/5\.000\.000|5000000|Lương tháng \(giả\)/.test(st.html) && !st.token, { token: st.token });
  }
  ok(`${R} không gửi gì lên máy chủ`, m.log.filter(x => x.m === "POST").length === posts0);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// ---- Máy chủ chặn đơn trùng và điều chỉnh trên dữ liệu cũ (Codex 70a3fe3..ae40cd8 lỗi 4, chủ DUYỆT 20/12/2026) ----
// Y1. Hai tab cùng tạo một đơn (cùng khách, cùng hàng): tab sau được hỏi nghi trùng (máy chủ báo, không phải app tự hỏi trước);
//     "Không ghi": chỉ một đơn có dòng hàng, lời báo "Bạn đã chọn không ghi đơn". Đầu đơn gửi kèm mã lần ghi (mỗi lần bấm Lưu một mã).
async function caseOrderTwoTabs(browser) {
  const m = gia(T);
  const a = await open(browser, m), b = await open(browser, m);
  const R = "[Y1. hai tab cùng tạo một đơn]";
  const withLines = () => m.db.orders.filter(o => o.id !== "o1" && o.id !== "o2" && m.db.order_lines.some(l => l.order_id === o.id));
  await startOrder(a.pg); await startOrder(b.pg);
  await a.pg.click("#save-order"); await a.pg.waitForSelector("#saved:not([hidden])", { timeout: 10000 });
  await b.pg.click("#save-order");
  const shown = await dupShown(b.pg);
  ok(`${R} tab sau: máy chủ báo nghi trùng, app hỏi`, shown && !m.log.some(x => x.tbl === "hh86_nghi_trung"), shown);
  if (shown) await b.pg.click("#dup-ask [data-dup-no]");
  await b.pg.waitForFunction(() => /Bạn đã chọn không ghi đơn/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
  const txt = await b.pg.evaluate(() => document.body.innerText);
  ok(`${R} "Không ghi": báo rõ đã chọn không ghi, không hướng dẫn ghi lại`, /Bạn đã chọn không ghi đơn/.test(txt) && !/bấm Lưu lại|thử lại/i.test(txt.split("Bạn đã chọn không ghi đơn")[1].slice(0, 200)), txt.slice(0, 300));
  ok(`${R} chỉ MỘT đơn có dòng hàng`, withLines().length === 1, withLines().length);
  const heads = m.log.filter(x => x.m === "POST" && x.tbl === "orders").map(x => x.body);
  ok(`${R} đầu đơn gửi kèm mã lần ghi, mỗi tab một mã`, heads.length === 2 && heads.every(h => /^[0-9a-f-]{36}$/.test(h.req_id || "")) && heads[0].req_id !== heads[1].req_id, heads.map(h => h.req_id));
  ok(`${R} không lỗi trên trang`, !a.errs.length && !b.errs.length, a.errs.concat(b.errs).slice(0, 3));
  await a.pg.close(); await b.pg.close();
}
// X1. Mở Sửa ghi sai (10 kg thành 11 kg); trong lúc đó người khác đã sửa dòng (thêm 1 kg, đã duyệt). Bấm Lưu: máy chủ từ chối, app báo
//     "Đơn đã được người khác sửa", không ghi gì, tải lại và mở lại ô với số mới (11 kg); làm lại (12 kg) thì ghi được.
async function caseAdjStale(browser) {
  const m = gia(T);
  const { pg, errs } = await open(browser, m);
  const R = "[X1. Sửa ghi sai trên số cũ (người khác vừa sửa)]";
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-oadj="o1"]');
  await pg.click('[data-oadj="o1"]'); await pg.waitForSelector("#oform:not([hidden])");
  await pg.click('[data-okind="entry_fix"]'); await pg.waitForSelector("#oadj-fixqty");
  const q0 = await pg.inputValue("#oadj-fixqty");
  await pg.fill("#oadj-fixqty", "11"); await pg.fill("#oadj-reason", "Ghi nhầm (giả)");
  // Người khác (tab khác) Sửa ghi sai dòng l1 thêm 1 kg, đã duyệt, đúng lúc giữa lần app kiểm cuối (27/12/2026) và lệnh ghi: chốt số gốc của máy chủ chặn.
  let chen = false; await pg.route("**/rest/v1/order_adjustments*", rt => { if (rt.request().method() === "POST" && !chen) { chen = true; ghiChen(); } return rt.fallback(); });
  const ghiChen = () => m.db.order_adjustments = (m.db.order_adjustments || []).concat([{ id: "x-other", order_line_id: "l1", kind: "entry_fix", sku: "SP01", unit_price: 100000,
    qty_change: 1, goods_change: 100000, surcharge_change: 0, reason: "Người khác sửa (giả)", reason_code: null, status: "approved",
    created_at: new Date().toISOString(), created_by: U, approved_by: U, approved_at: new Date().toISOString(), req_id: null }]);
  const n0 = m.log.filter(x => x.m === "POST" && x.tbl === "order_adjustments").length;
  await pg.click("#oform-save");
  await pg.waitForFunction(() => /người khác sửa/i.test(document.getElementById("oform-body").innerText), null, { timeout: 10000 });
  const posts = m.log.filter(x => x.m === "POST" && x.tbl === "order_adjustments").slice(n0).flatMap(x => [].concat(x.body));
  ok(`${R} lần gửi mang mã lần gửi và số gốc lúc mở ô (10 kg / 1.000.000)`, q0 === "10" && posts.length >= 1 && posts.every(r => /^[0-9a-f-]{36}$/.test(r.req_id || "") && Number(r.base_qty) === 10 && r.base_goods === 1000000), { q0, posts });
  ok(`${R} máy chủ không ghi thêm gì (chỉ còn bản ghi của người khác)`, m.db.order_adjustments.length === 1, m.db.order_adjustments.length);
  await pg.waitForFunction(() => document.getElementById("oadj-fixqty") && !document.getElementById("oform").hidden, null, { timeout: 10000 }).catch(() => {});
  await pg.waitForTimeout(200);
  const q1 = await pg.inputValue("#oadj-fixqty").catch(() => "");
  const msg = await pg.$eval("#oform-body", e => e.innerText).catch(() => "");
  ok(`${R} báo "đơn vừa được sửa từ máy khác", số đã gõ còn nguyên, nêu số cũ và số mới (11 kg)`, /vừa được sửa từ máy khác/i.test(msg) && /nay 11 kg/.test(msg) && q1 === "11", { q1, msg: msg.slice(0, 200) });
  await pg.fill("#oadj-fixqty", "12"); await pg.fill("#oadj-reason", "Ghi nhầm (giả)");
  ok(`${R} khóa Lưu tới khi bấm "Đã xem số mới" (27/12/2026)`, await pg.isDisabled("#oform-save")); await pg.click("[data-goc-seen]");
  await pg.click("#oform-save");
  await pg.waitForSelector("#oform", { state: "hidden", timeout: 10000 }).catch(() => {});
  const mine = m.db.order_adjustments.filter(r => r.id !== "x-other");
  ok(`${R} làm lại trên số mới: ghi được (12 kg), số gốc 11 kg`, mine.length === 1 && Number(mine[0].qty_change) === 1 && Number(mine[0].base_qty) === 11, mine);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
const caseRoleChanged = b => caseRoleChange(b, false), caseAccountLocked = b => caseRoleChange(b, true);
// Chờ app đăng xuất và tải lại trang (về màn đăng nhập), rồi đọc trạng thái trang mới.
async function relogged(pg) {
  await pg.waitForFunction(() => !document.getElementById("screen-login").hidden && document.getElementById("app-shell").hidden, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForLoadState("load").catch(() => {});
  return pg.evaluate(() => ({ login: !document.getElementById("screen-login").hidden, shell: !document.getElementById("app-shell").hidden,
    txt: document.body.innerText, html: document.body.innerHTML, token: !!localStorage.getItem("sb-mock-auth-token"),
    fresh: !window.__t_old }));
}
// Codex 70a3fe3..ae40cd8 lỗi 2, 3, 9: đổi vai trò (W1: rồi lần tải lại hỏng; W2: sang bán hàng khi còn thông báo đã thu của khách A;
// W3: giữa lúc đối chiếu một lần ghi chưa rõ) -> đều về màn đăng nhập, trang đã tải lại (không còn bộ nhớ cũ), không còn dữ liệu cũ.
async function caseRoleSwitch(browser, kind) {
  let broken = false, n = 0;
  const data = Object.assign({}, T, { profiles: [Object.assign({}, T.profiles[0])] });
  if (kind === "W2") data.customers = T.customers.map(c => Object.assign({}, c, { owner_id: "nguoi-khac" }));
  const m = gia(data, {
    reject: (meth, tbl) => broken && meth === "GET" && tbl !== "profiles" ? { status: 500, json: { code: "XX000", message: "lỗi giả", details: null, hint: null } } : null,
    late: (meth, tbl) => kind === "W3" && meth === "POST" && tbl === "payments" && ++n === 1 ? 6000 : 0 });
  const { pg, errs } = await open(browser, m);
  const R = { W1: "[W1. đổi vai trò rồi lần tải lại hỏng]", W2: "[W2. đổi sang bán hàng khi còn thông báo đã thu của khách A]",
    W3: "[W3. đổi vai trò giữa lúc đối chiếu lần ghi chưa rõ]" }[kind];
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  if (kind !== "W1") {
    await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])");
    await pg.fill("#pay-amount", "234567"); await pg.click('#pay-method [data-pm="cash"]');
    await pg.click("#pay-save");
    if (kind === "W2") await pg.waitForFunction(() => /Đã ghi khoản trả/.test(document.body.innerText), null, { timeout: 10000 });
    else await pg.waitForFunction(() => /đã tải lại|chưa rõ|chưa biết/i.test(document.getElementById("pay-error").textContent), null, { timeout: 5000 });
  }
  await pg.evaluate(() => { window.__t_old = 1; });
  const posts0 = m.log.filter(x => x.m === "POST").length;
  m.db.profiles[0].role = kind === "W1" ? "accountant" : "sales";
  if (kind === "W1") broken = true;
  await pg.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  const st = await relogged(pg);
  ok(`${R} về màn đăng nhập, báo quyền vừa thay đổi`, st.login && !st.shell && /Quyền của tài khoản vừa thay đổi/.test(st.txt), { login: st.login, shell: st.shell, txt: st.txt.slice(0, 200) });
  ok(`${R} trang đã tải lại (không còn bộ nhớ của phiên cũ), đã đăng xuất`, st.fresh && !st.token, { fresh: st.fresh, token: st.token });
  ok(`${R} không còn dữ liệu cũ trên trang (tên khách, số tiền, thông báo)`, !/Khách Mẫu Một|234\.567|234567|Đã ghi khoản trả/.test(st.html), st.txt.slice(0, 200));
  if (kind === "W3") {
    await pg.waitForTimeout(6500);   // lần ghi đầu xong muộn ở máy chủ: trang mới không được hiện gì của nó, không gửi lại
    const st2 = await pg.evaluate(() => ({ login: !document.getElementById("screen-login").hidden, html: document.body.innerHTML }));
    ok(`${R} lần ghi cũ xong muộn: vẫn màn đăng nhập, không hiện gì, không gửi thêm`, st2.login && !/Khách Mẫu Một|234\.567/.test(st2.html) && m.log.filter(x => x.m === "POST").length === posts0, st2.login);
  }
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
const caseRoleLoadFail = b => caseRoleSwitch(b, "W1"), caseRoleSalesNotice = b => caseRoleSwitch(b, "W2"), caseRoleMidReconcile = b => caseRoleSwitch(b, "W3");

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseTwoOrders, caseOrderExpenseLost, caseMonthlyLost, caseMonthlyLeave, caseMonthlyTwice, caseDuseLost, caseRefundLost, caseMonthlyNegativeLost, caseConflict, casePayLate, caseDupTwoTabs, caseDupTwoTabsSameTime, caseDupReload, caseDupRelogin, caseDupLateNewDialog, caseDupOrder, casePayMidnight, casePayDateAtOpen, casePayNowDate, caseDuseAutoOrder, caseRejPay, caseRejDuse, caseRejRefund, caseCostDupBefore, caseCostDupAfter, caseRoleChanged, caseAccountLocked, caseRoleLoadFail, caseRoleSalesNotice, caseRoleMidReconcile, caseOrderTwoTabs, caseAdjStale, caseKgForms, caseCostResendNo, caseDupNoPay, caseDupNoMonthly, caseDupNoCost, caseQtyPieces].filter(c => !process.env.CHI || process.env.CHI.split(",").includes(c.name))) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, process.env.DBG ? e.message : e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Mã lần ghi (chặn ghi trùng): ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
