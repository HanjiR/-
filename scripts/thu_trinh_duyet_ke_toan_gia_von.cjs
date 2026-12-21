// Bộ thử trình duyệt "Kế toán xem giá vốn" (chủ duyệt 14/12/2026, cách (a)): kế toán xem Lãi theo tháng, Giá vốn đã điều chỉnh,
// Chi phí tháng (chỉ xem, không có Lương, "Lãi ròng trước Lương (chưa trừ Lương)"), giá vốn và lãi từng đơn, Giá vốn sản phẩm hiện tại.
// Chủ vẫn thấy đủ; bán hàng không thấy gì. Màn hình không có số Lương, tổng chi phí chung có Lương hay lãi ròng thật khi là kế toán.
// Máy chủ Supabase là máy chủ giả trong bộ thử, trả dữ liệu đúng như quyền của máy chủ thật. Mọi tên, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_ke_toan_gia_von.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8768;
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
const cur = today.slice(0, 7);
const prev = (() => { const [y, m] = cur.split("-").map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); })();
const cust = (id, code, name, phone) => ({ id, code, name, group_code: "HST", owner_id: U, status: "active", phone, area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const order = (id, no, cid, day, extra) => Object.assign({ id, order_no: no, customer_id: cid, status: "delivered", delivery_on: day, delivery_place: null, delivered_at: day + "T03:00:00Z", delivered_by: U, shipping_payer: null, shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, proposed_surcharge_bp: null, profit_approved_at: day + "T04:00:00Z", profit_approved_by: U, created_by: U, created_at: day + "T01:00:00Z", ordered_on: day, delivery_date_reason: null }, extra || {});
const line = (id, oid) => ({ id, order_id: oid, sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "manual" });
const recv = (id, oid, cid, arisen) => ({ id, order_id: oid, customer_id: cid, source_kind: "order", arisen_on: arisen, due_on: arisen, goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000, goods_paid: 0, surcharge_paid: 0, voided_at: null });
// Mỗi đơn: tiền hàng 1.000.000, giá vốn 10 kg × 80.000 = 800.000, chi phí phát sinh 13.000 → lãi sau chi phí 187.000.
// Tháng trước (đã chốt): thuê xưởng 3.100.000 + Lương 7.777.000. Tháng này: thuê xưởng 3.000.000 + Lương 7.777.000.
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_threshold: 100000000, revenue_alert_bp: 1000, today_limit: 10, min_margin_per_kg: null, refund_approval_threshold: null, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [cust("c1", "KH-0001", "Khách Mẫu Một", "0901111111")],
  orders: [order("o1", 101, "c1", prev + "-10"), order("o2", 102, "c1", today, { profit_approved_at: null, profit_approved_by: null })],
  order_lines: [line("l1", "o1"), line("l2", "o2")],
  receivable_balances: [recv("r1", "o1", "c1", prev + "-10"), recv("r2", "o2", "c1", today)],
};
const COST = {
  product_costs: [{ id: 1, sku: "SP01", cost: 80000, effective_from: "2026-01-01" }],
  order_line_costs: ["l1", "l2"].map((l, i) => ({ id: i + 1, order_line_id: l, sku: "SP01", unit_cost: 80000, source: "product", kind: "initial", note: null, created_at: prev + "-10T01:00:00Z", created_by: U, adjustment_id: null })),
  order_expenses: [{ id: 1, order_id: "o1", kind: "ice", amount: 13000, note: null, created_at: prev + "-10T02:00:00Z" }, { id: 2, order_id: "o2", kind: "ice", amount: 13000, note: "Đá giả", created_at: today + "T02:00:00Z" }],
  expense_categories: [{ id: 1, name: "Thuê xưởng", is_salary: false, note_required: false, sort_order: 10, is_active: true }, { id: 2, name: "Lương thợ", is_salary: true, note_required: false, sort_order: 20, is_active: true }],
};
const ME = [
  { id: 1, month: prev + "-01", category_id: 1, amount: 3100000, note: null, created_at: prev + "-20T01:00:00Z", created_by: U },
  { id: 2, month: prev + "-01", category_id: 2, amount: 7777000, note: "Thợ giả", created_at: prev + "-20T01:00:00Z", created_by: U },
  { id: 3, month: cur + "-01", category_id: 1, amount: 3000000, note: null, created_at: today + "T01:00:00Z", created_by: U },
  { id: 4, month: cur + "-01", category_id: 2, amount: 7777000, note: "Thợ giả", created_at: today + "T01:00:00Z", created_by: U },
];
const CLOSE = { id: 1, month: prev + "-01", action: "close", reason: null, orders_count: 1, revenue: 1000000, cost: 800000, gross: 200000, order_expenses: 13000, profit_after: 187000,
  general_expenses: 10877000, salary_total: 7777000, net: -10690000, missing_cost_lines: 0, unapproved_orders: 0, created_at: prev + "-28T10:00:00Z", created_by: U };
// Bản che Lương máy chủ trả cho kế toán: chi phí chung không gồm Lương, lãi ròng trước Lương; không có tổng Lương, lãi ròng thật.
const hide = f => { const g = Object.assign({}, f); const gen = f.general_expenses - f.salary_total; delete g.salary_total; delete g.net;
  return Object.assign(g, { general_expenses: gen, net_before_salary: f.profit_after - gen, salary_hidden: true }); };
const fig = m => { const gen = m === prev ? 3100000 : 3000000;
  return { month: m + "-01", orders_count: 1, revenue: 1000000, ship_fee_income: 0, cost: 800000, gross: 200000, order_expenses: 13000, delivered_expenses: 13000, cancelled_orders: 0,
    cancelled_lost_ship: 0, cancelled_other_expenses: 0, return_shipping: 0, returned_discard: 0, damage_revenue: 0, damage_cost: 0, profit_after: 187000,
    general_expenses: gen + 7777000, salary_total: 7777000, net: 187000 - gen - 7777000, missing_cost_lines: 0, unapproved_orders: m === cur ? 1 : 0, missing_list: [], unapproved_list: [] }; };
// Số chỉ chủ được thấy: số Lương, tổng chi phí chung có Lương, lãi ròng thật (hai tháng).
const SECRET = ["7.777.000", "10.877.000", "10.777.000", "10.690.000", "10.590.000"];

const BAD = /\[object [A-Za-z]+\]|\bundefined\b|\bnull\b|\bNaN\b|\b(?:mx|pr|cost|costnow|cadj|report|settings|common)\.[A-Za-z_.]+/;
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

async function run(browser, role) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], writes = [], reads = [];
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  const costRole = role === "owner" || role === "accountant";
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop(); reads.push("rpc:" + fn);
      if (fn === "hh86_so_lieu_thang") {
        if (!costRole) return rt.fulfill({ status: 400, json: { message: "HH86_OWNER_ONLY" } });
        const f = fig(String((req.postDataJSON() || {}).p_month || "").slice(0, 7));
        return rt.fulfill({ json: role === "owner" ? Object.assign(f, { net_before_salary: f.profit_after - (f.general_expenses - f.salary_total), salary_hidden: false }) : hide(f) });
      }
      if (fn === "hh86_lan_chot_thang") return rt.fulfill(role === "accountant" ? { json: [hide(CLOSE)] } : { status: 400, json: { message: "HH86_FIELD_NOT_ALLOWED" } });
      if (fn === "hh86_gia_von_hang_hoan") return rt.fulfill({ json: [] });
      if (fn === "hh86_hang_hoan_tu") return rt.fulfill({ json: new Date(now - 30 * 864e5).toISOString() });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: null });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") { writes.push({ method: req.method(), tbl }); return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] }); }
    reads.push(tbl);
    const prof = { id: U, full_name: "Người thử", role, is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    // Như máy chủ thật: giá vốn, chi phí cho chủ và kế toán; chi phí nhóm Lương, lần chốt tháng (đọc thẳng) chỉ chủ.
    if (COST[tbl]) return rt.fulfill({ json: costRole ? COST[tbl] : [] });
    if (tbl === "monthly_expenses") return rt.fulfill({ json: role === "owner" ? ME : role === "accountant" ? ME.filter(e => e.category_id !== 2) : [] });
    if (tbl === "month_closes") return rt.fulfill({ json: role === "owner" ? [CLOSE] : [] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const found = [], shown = [];
  const look = async label => {
    await pg.waitForTimeout(150); found.push(...await scan(pg, `[${role}] ${label}`));
    shown.push(await pg.evaluate(() => document.body.innerText));
  };
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
  const le = await pg.$("#load-error:not([hidden])");
  if (le) throw new Error("app báo lỗi khi mở: " + await le.textContent() + " " + errs.join(" | "));
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  const has = async sel => !!(await pg.$(sel));
  const R = `[${role}]`;

  // Hôm nay: nhắc chi phí tháng và "Chờ duyệt lãi" chỉ chủ.
  await look("Hôm nay");
  const appr = (await txt("#today-approve")) || "";
  ok(`${R} Chờ duyệt lãi ${role === "owner" ? "có" : "không có"} đơn #102`, appr.includes("#102") === (role === "owner"), appr);

  // Báo cáo tháng này.
  await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
  await pg.click('[data-period="month"]'); await pg.waitForTimeout(150);
  await look("Báo cáo tháng này");
  ok(`${R} Lãi theo tháng ${costRole ? "có" : "không có"}`, (await has("#report-profit")) === costRole);
  ok(`${R} Giá vốn đã điều chỉnh ${costRole ? "có" : "không có"}`, (await has("#report-costadj")) === costRole);
  ok(`${R} Giá vốn sản phẩm hiện tại ${role === "accountant" ? "có" : "không có"}`, (await has("#report-costnow")) === (role === "accountant"));
  ok(`${R} nút Chi phí tháng ${costRole ? "có" : "không có"}, nút Cài đặt ${role === "owner" ? "có" : "không có"}`,
    (await has('#report-tools [data-go="monthly"]')) === costRole && (await has('#report-tools [data-go="settings"]')) === (role === "owner"));
  if (costRole) {
    const card = await txt(`[data-pmonth="${cur}"]`), net = await txt(`[data-pmonth="${cur}"] [data-pnet]`), gen = await txt(`[data-pmonth="${cur}"] [data-pgeneral]`);
    ok(`${R} tiêu đề Lãi theo tháng ghi "chủ và kế toán thấy"`, ((await txt("#report-profit .block-title")) || "").includes("chủ và kế toán thấy"));
    ok(`${R} lãi sau chi phí tháng này 187.000`, card && card.includes("187.000"), card);
    if (role === "accountant") {
      ok(`${R} nhãn "Lãi ròng trước Lương (chưa trừ Lương)", không có "Lãi/lỗ thực"`, card.includes("Lãi ròng trước Lương (chưa trừ Lương)") && !card.includes("Lãi/lỗ thực"), card);
      ok(`${R} chi phí chung không gồm Lương = 3.000.000; lãi ròng trước Lương = −2.813.000`, gen.includes("3.000.000") && net.includes("2.813.000"), [gen, net]);
      ok(`${R} không có dòng "trong đó nhóm Lương"`, !(await has("[data-psalary]")));
      const cn = await txt('[data-costnow="SP01"]');
      ok(`${R} giá vốn sản phẩm hiện tại: Mực giả 80.000/kg`, cn && cn.includes("Mực giả") && cn.includes("80.000") && cn.includes("kg"), cn);
    } else {
      ok(`${R} chủ thấy chi phí chung có Lương 10.777.000, nhóm Lương 7.777.000, lãi/lỗ thực −10.590.000`,
        gen.includes("10.777.000") && (await txt(`[data-pmonth="${cur}"] [data-psalary]`) || "").includes("7.777.000") && net.includes("10.590.000") && card.includes("Lãi/lỗ thực"), [gen, net]);
    }
    // Tháng trước (đã chốt): theo số đã chốt.
    await pg.click("#report-prev"); await pg.waitForTimeout(150); await look("Báo cáo tháng trước (đã chốt)");
    const pn = await txt(`[data-pmonth="${prev}"] [data-pnet]`), pgen = await txt(`[data-pmonth="${prev}"] [data-pgeneral]`);
    ok(`${R} tháng đã chốt: ${role === "owner" ? "lãi/lỗ thực −10.690.000" : "chi phí chung 3.100.000, lãi ròng trước Lương −2.913.000"}`,
      role === "owner" ? pn.includes("10.690.000") && pgen.includes("10.877.000") : pn.includes("2.913.000") && pgen.includes("3.100.000"), [pgen, pn]);
    ok(`${R} tháng đã chốt không báo "đã thay đổi"`, !(await has(`[data-pmonth="${prev}"] [data-pchanged]`)));

    // Màn Chi phí tháng (mở ở tháng trước).
    await pg.click('#report-tools [data-go="monthly"]'); await pg.waitForSelector("#monthly-body #mx-figures");
    await pg.waitForFunction(() => !!document.querySelector("#mx-figures [data-mx-net]")); await look("Chi phí tháng, tháng trước");
    const mnet = await txt("#mx-figures [data-mx-net]"), mtot = await txt("[data-mx-total]"), hist = await txt("[data-mx-hist]");
    if (role === "accountant") {
      ok(`${R} Chi phí tháng: chỉ thấy Thuê xưởng, không thấy loại Lương`, (await has('[data-mx-cat="1"]')) && !(await has('[data-mx-cat="2"]')) && !(await has("[data-mx-salary]")));
      ok(`${R} Chi phí tháng: tổng không gồm Lương 3.100.000, ghi rõ "không gồm Lương"`, mtot.includes("3.100.000") && mtot.includes("không gồm Lương"), mtot);
      ok(`${R} Chi phí tháng: lãi ròng trước Lương −2.913.000 có nhãn đầy đủ`, mnet.includes("2.913.000")
        && ((await txt("#mx-figures")) || "").includes("Lãi ròng trước Lương (chưa trừ Lương)"), mnet);
      ok(`${R} Chi phí tháng: lịch sử chốt ghi lãi ròng trước Lương`, hist && hist.includes("lãi ròng trước Lương") && hist.includes("2.913.000"), hist);
      ok(`${R} Chi phí tháng: chỉ xem (không ô nhập, không chốt, không mở lại)`, (await has("[data-mx-viewonly]")) && !(await has("#mx-amount"))
        && !(await has("[data-mx-close]")) && !(await has("[data-mx-reopen]")) && !(await has("#mx-reason")));
      await pg.click(`[data-mx-month="${cur}"]`); await pg.waitForFunction(m => document.querySelector("#mx-label") && document.querySelector("#mx-figures [data-mx-net]"), cur);
      await pg.waitForTimeout(200); await look("Chi phí tháng, tháng này");
      ok(`${R} Chi phí tháng này: chỉ xem, lãi ròng trước Lương −2.813.000`, !(await has("#mx-amount")) && ((await txt("#mx-figures [data-mx-net]")) || "").includes("2.813.000"));
    } else {
      ok(`${R} Chi phí tháng: chủ thấy nhóm Lương, tổng 10.877.000, lãi/lỗ thực −10.690.000, nút mở lại`, (await has("[data-mx-salary]")) && mtot.includes("10.877.000")
        && mnet.includes("10.690.000") && (await has("[data-mx-reopen]")), [mtot, mnet]);
    }
  } else {
    ok(`${R} không gọi số liệu tháng, lần chốt`, !reads.some(x => /so_lieu_thang|lan_chot_thang/.test(x)), reads);
  }

  // Hồ sơ khách: giá vốn và lãi từng đơn.
  await pg.click('[data-screen="customers"]'); await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector("#sheet-body .hist-list");
  await look("Hồ sơ khách");
  ok(`${R} nút Giá vốn & lãi (sửa) ${role === "owner" ? "có" : "không có"}`, (await has("[data-ocost]")) === (role === "owner"));
  ok(`${R} nút Xem giá vốn & lãi ${role === "accountant" ? "có" : "không có"}`, (await has('[data-oprofit="o2"]')) === (role === "accountant"));
  if (role === "accountant") {
    await pg.click('[data-oprofit="o2"]'); await pg.waitForSelector('[data-cost-view="o2"]'); await look("Hồ sơ khách, mở giá vốn đơn #102");
    const cv = await txt('[data-cost-view="o2"]');
    ok(`${R} đơn #102: giá vốn 80.000/kg, đá 13.000, lãi sau chi phí 187.000, chỉ xem`, cv.includes("80.000") && cv.includes("13.000") && cv.includes("187.000")
      && cv.includes("Chỉ xem") && !(await pg.$('[data-cost-view="o2"] input')), cv);
    await pg.click('[data-cost-view="o2"] [data-profit]');
    ok(`${R} bấm vào khối giá vốn không mở phiếu giao`, await pg.$eval("#slip", e => e.hidden));
    await pg.click('[data-oprofit="o2"]'); await pg.waitForTimeout(100);
    ok(`${R} bấm lần nữa thì ẩn`, !(await has('[data-cost-view="o2"]')));
  }

  // Ghi đơn mới: ô giá vốn, chi phí phát sinh chỉ chủ.
  await pg.click('[data-close]').catch(() => {});
  await pg.click('[data-screen="order"]'); await pg.waitForTimeout(150);
  ok(`${R} màn ghi đơn: khối chi phí phát sinh ${role === "owner" ? "hiện" : "ẩn"}`, (await pg.$eval("#expense-block", e => !e.hidden)) === (role === "owner"));

  ok(`${R} kế toán không bao giờ đọc thẳng bảng lần chốt`, role !== "accountant" || !reads.includes("month_closes"), reads);
  ok(`${R} ${role === "accountant" ? "đọc lần chốt qua hàm đã che Lương" : "không gọi hàm lần chốt"}`, reads.includes("rpc:hh86_lan_chot_thang") === (role === "accountant"));
  ok(`${R} bán hàng không tải giá vốn, chi phí`, role !== "sales" || !reads.some(x => ["product_costs", "order_line_costs", "order_expenses", "expense_categories", "monthly_expenses", "month_closes"].includes(x)), reads);
  ok(`${R} không ghi gì lên máy chủ`, !writes.length, writes);
  if (role !== "owner") ok(`${R} không màn nào có số Lương, tổng chi phí chung có Lương, lãi ròng thật`, SECRET.every(x => shown.every(s => !s.includes(x))),
    SECRET.filter(x => shown.some(s => s.includes(x))));
  ok(`${R} không lỗi trên trang`, !errs.length, errs);
  ok(`${R} không có chữ lạ (undefined, null, NaN, tên khóa)`, !found.length, found);
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const role of ["accountant", "owner", "sales"]) await run(browser, role); }
  catch (e) { fail++; console.log("LỖI:", e.message); }
  await browser.close(); srv.close();
  console.log(`Đạt ${pass}/${pass + fail}`);
  process.exit(fail ? 1 : 0);
})();
