// Bộ thử trình duyệt "Lãi lỗ từng đơn trong Báo cáo" (17/12/2026, chủ duyệt): chủ thấy lãi/lỗ mỗi đơn, lãi lỗ cộng theo ngày,
// bộ lọc "Bán lỗ", khối "Lãi lỗ các đơn giao trong kỳ" (cả kỳ Tuần); kế toán, bán hàng không thấy gì mới. Máy chủ giả, dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_lai_tung_don.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8781;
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
const U = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const cust = (id, code, name) => ({ id, code, name, group_code: "HST", owner_id: U, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const order = (id, no, day, extra) => Object.assign({ id, order_no: no, customer_id: "c1", status: "delivered", delivery_on: day, delivery_place: null, delivered_at: day + "T03:00:00Z", delivered_by: U, shipping_payer: null, shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, proposed_surcharge_bp: null, profit_approved_at: day + "T04:00:00Z", profit_approved_by: U, created_by: U, created_at: day + "T01:00:00Z", ordered_on: day, delivery_date_reason: null }, extra || {});
const line = (id, oid, sku, qty, price) => ({ id, order_id: oid, sku, unit: "kg", qty_ordered: qty, unit_price: price, line_amount: qty * price, removed_at: null, price_source: "manual" });
const cost = (id, lid, sku, c) => ({ id, order_line_id: lid, sku, unit_cost: c, source: "product", kind: "auto", note: null, created_at: today + "T01:00:00Z", created_by: U, adjustment_id: null });
// Hôm nay: #301 đơn biếu chiết khấu 100% (1 kg × 230.000 vốn 170.000 + 1 kg × 170.000 vốn 125.000) → lỗ 295.000;
// #302 10 kg × 100.000 vốn 80.000 → lãi 200.000; #303 thiếu giá vốn → N/A; #304 chờ giao (không tính).
// Codex 5ebca6e mục 3: hôm qua #305 lãi 0 (đủ giá vốn) và #306 thiếu giá vốn → "Chưa ghi nhận đơn lỗ trong các đơn đủ giá vốn";
// hai hôm trước chỉ có #307 thiếu giá vốn → "Chưa đủ giá vốn để xác định".
const d1 = new Date(now + 7 * 3600e3 - 864e5).toISOString().slice(0, 10), d2 = new Date(now + 7 * 3600e3 - 2 * 864e5).toISOString().slice(0, 10);
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_threshold: 100000000, revenue_alert_bp: 1000, today_limit: 10, min_margin_per_kg: null, refund_approval_threshold: null, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }, { sku: "SP02", name: "Tôm giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }, { id: 2, group_code: "HST", sku: "SP02", price: 170000, effective_from: "2026-01-01" }],
  customers: [cust("c1", "KH-0001", "Khách Mẫu Một")],
  orders: [order("o1", 301, today, { goods_total: 0, grand_total: 0, discount_total: 400000 }), order("o2", 302, today), order("o3", 303, today),
    order("o4", 304, today, { status: "confirmed", delivered_at: null, delivered_by: null, goods_total: 0, grand_total: 0 }),
    order("o5", 305, d1), order("o6", 306, d1), order("o7", 307, d2)],
  order_lines: [line("l1a", "o1", "SP01", 1, 230000), line("l1b", "o1", "SP02", 1, 170000), line("l2", "o2", "SP01", 10, 100000), line("l3", "o3", "SP01", 10, 100000), line("l4", "o4", "SP01", 10, 100000),
    line("l5", "o5", "SP01", 10, 100000), line("l6", "o6", "SP01", 10, 100000), line("l7", "o7", "SP01", 10, 100000)],
  order_line_costs: [cost(1, "l1a", "SP01", 170000), cost(2, "l1b", "SP02", 125000), cost(3, "l2", "SP01", 80000), cost(4, "l4", "SP01", 300000), cost(5, "l5", "SP01", 100000)],
  product_costs: [],
};
const mine = (tbl, rows) => rows;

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

async function run(browser, role) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], writes = [];
  // "switch": chủ đang chọn bộ lọc "Bán lỗ" thì đăng xuất, kế toán đăng nhập ngay trên cùng trang (Codex 5ebca6e mục 4).
  let who = role === "switch" ? "owner" : role;
  const uid = () => (who === "owner" ? U : U2);
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname === "/auth/v1/token") {
      who = "accountant";
      const n = Math.floor(Date.now() / 1000);
      return rt.fulfill({ json: { access_token: "x.eyJzdWIiOiIyIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r2",
        user: { id: U2, aud: "authenticated", role: "authenticated", email: "ketoan@vidu.test" } } });
    }
    if (u.pathname === "/auth/v1/logout") return rt.fulfill({ status: 204, body: "" });
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: uid(), aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_lan_chot_thang") return rt.fulfill({ json: [] });
      if (fn === "hh86_gia_von_hang_hoan") return rt.fulfill({ json: who === "owner" || who === "accountant" ? [{ id: "g3", unit_cost: 80000 }] : [] });
      if (fn === "hh86_hang_hoan_tu") return rt.fulfill({ json: new Date(now - 30 * 864e5).toISOString() });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: null });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") { writes.push({ method: req.method(), tbl }); return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] }); }
    const prof = { id: uid(), full_name: who === "accountant" && role === "switch" ? "Kế toán thử" : "Người thử", role: who, is_active: true };
    const people = [{ id: U, full_name: "Người thử" }, { id: U2, full_name: role === "switch" ? "Kế toán thử" : "Chủ Thử Hai" }];
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : u.searchParams.get("id") ? [prof] : people });
    // Như máy chủ thật: chi phí phát sinh, giá vốn chỉ chủ và kế toán đọc được.
    if (["order_expenses", "product_costs", "order_line_costs"].includes(tbl) && who !== "owner" && who !== "accountant") return rt.fulfill({ json: [] });
    return rt.fulfill({ json: mine(tbl, T[tbl] !== undefined ? T[tbl] : [], who) });
  });
  await pg.addInitScript(() => {
    if (sessionStorage.getItem("t.daDat")) return;
    sessionStorage.setItem("t.daDat", "1");
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const found = [];
  const look = async label => { await pg.waitForTimeout(150); found.push(...await scan(pg, `[${role}] ${label}`)); };
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
  const le = await pg.$("#load-error:not([hidden])");
  if (le) throw new Error("app báo lỗi khi mở: " + await le.textContent() + " " + errs.join(" | "));
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  const R = `[${role}]`, owner = role === "owner";
  const listed = () => pg.$$eval("#rep-orders-list [data-rorder]", els => els.map(e => e.textContent.match(/#(\d+)/)[1]).sort().join(","));
  if (role === "switch") {
    await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
    await pg.click('[data-period="day"]'); await pg.waitForTimeout(150);
    await pg.click('[data-ofilter="loss"]'); await pg.waitForTimeout(150);
    ok(`${R} chủ chọn "Bán lỗ": chỉ #301`, (await listed()) === "301", await listed());
    await pg.click("#logout");
    await pg.waitForSelector("#screen-login:not([hidden])", { timeout: 15000 });
    await pg.fill("#login-email", "ketoan@vidu.test"); await pg.fill("#login-password", "matkhau-gia");
    await pg.click("#login-submit");
    await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 });
    ok(`${R} đã vào bằng tài khoản kế toán`, ((await txt("#who")) || "").includes("Kế toán"), await txt("#who"));
    await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
    await pg.click('[data-period="day"]'); await pg.waitForTimeout(200); await look("Kế toán sau khi chủ chọn Bán lỗ");
    const chips2 = await pg.$$eval("[data-ofilter]", els => els.map(e => e.dataset.ofilter).join());
    ok(`${R} kế toán: không có nút "Bán lỗ", bộ lọc về "Đã giao"`, chips2 === "delivered,pending,cancelled,changed,all"
      && (await pg.$eval('[data-ofilter="delivered"]', e => e.classList.contains("active"))), chips2);
    ok(`${R} kế toán: danh sách là đơn đã giao (không phải danh sách bán lỗ của chủ)`, (await listed()) === "301,302,303", await listed());
    ok(`${R} kế toán: không thấy chữ lãi/lỗ, khối lãi lỗ, lãi lỗ theo ngày`, !(await pg.$("[data-rdo-profit]")) && !(await pg.$("[data-pprofit]")) && !(await pg.$("[data-rdo-dayprofit]")));
    ok(`${R} kế toán: không còn chữ "Lỗ 295.000" ở đâu trên trang`, !((await pg.evaluate(() => document.body.innerText)) || "").includes("295.000"));
    ok(`${R} không lỗi trên trang`, !errs.length, errs);
    ok(`${R} không có chữ lạ`, !found.length, found);
    return pg.close();
  }
  await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
  await pg.click('[data-period="day"]'); await pg.waitForTimeout(150); await look("Báo cáo ngày");
  const chips = await pg.$$eval("[data-ofilter]", els => els.map(e => e.dataset.ofilter).join());
  if (owner) {
    ok(`${R} 6 nút lọc, thêm "Bán lỗ" ở cuối`, chips === "delivered,pending,cancelled,changed,all,loss" && (await txt('[data-ofilter="loss"]')) === "Bán lỗ", chips);
    const blk = (await txt("[data-pprofit]")) || "";
    ok(`${R} khối "Lãi lỗ các đơn giao trong kỳ": cộng 2 đơn đủ giá vốn = lỗ 95.000 (chữ đỏ)`, blk.includes("Lãi lỗ các đơn giao trong kỳ") && blk.includes("Cộng lãi các đơn (2 đơn)")
      && ((await txt("[data-pprofit-total]")) || "").includes("95.000") && (await pg.$eval("[data-pprofit-total]", e => e.classList.contains("loss-text"))), blk);
    ok(`${R} khối kỳ: "1 đơn · lỗ 295.000", 1 đơn thiếu giá vốn, ghi rõ không thay cho Lãi theo tháng`, ((await txt("[data-ploss]")) || "") === "1 đơn · lỗ 295.000 đ"
      && ((await txt("[data-pprofit-missing]")) || "").includes("1 đơn thiếu giá vốn") && blk.includes("Không thay cho \"Lãi theo tháng\""), blk);
    ok(`${R} #301 đơn biếu: chữ đỏ "Lỗ 295.000"`, (await txt('[data-rorder="o1"] [data-rdo-profit="loss"]')) === "Lỗ 295.000 đ" && (await pg.$eval('[data-rorder="o1"] [data-rdo-profit]', e => e.classList.contains("loss-text"))));
    ok(`${R} #302: "Lãi 200.000"`, (await txt('[data-rorder="o2"] [data-rdo-profit="gain"]')) === "Lãi 200.000 đ");
    ok(`${R} #303 thiếu giá vốn: "N/A", không ghi lỗ`, ((await txt('[data-rorder="o3"] [data-rdo-profit="na"]')) || "").includes("N/A") && !((await txt('[data-rorder="o3"]')) || "").includes("Lỗ"));
    ok(`${R} dòng ngày: lỗ 95.000 · 1 đơn thiếu giá vốn`, ((await txt("[data-rdo-dayprofit]")) || "") === "lỗ 95.000 đ · 1 đơn thiếu giá vốn", await txt("[data-rdo-dayprofit]"));
    await pg.click("#report-prev"); await pg.waitForTimeout(150); await look("Hôm qua");
    ok(`${R} hôm qua (#305 lãi 0, #306 thiếu giá vốn): "Chưa ghi nhận đơn lỗ trong các đơn đủ giá vốn"`,
      (await txt("[data-ploss-none]")) === "Chưa ghi nhận đơn lỗ trong các đơn đủ giá vốn" && ((await txt("[data-pprofit-missing]")) || "").includes("1 đơn thiếu giá vốn"), await txt("[data-pprofit]"));
    await pg.click("#report-prev"); await pg.waitForTimeout(150); await look("Hai hôm trước");
    ok(`${R} hai hôm trước (chỉ #307, thiếu giá vốn): "Chưa đủ giá vốn để xác định", tổng N/A`,
      (await txt("[data-ploss-none]")) === "Chưa đủ giá vốn để xác định" && ((await txt("[data-pprofit-total]")) || "").includes("N/A"), await txt("[data-pprofit]"));
    await pg.click("#report-next"); await pg.click("#report-next"); await pg.waitForTimeout(150);
    await pg.click("[data-ploss]"); await pg.waitForTimeout(150); await look("Bấm số đơn lỗ");
    ok(`${R} bấm "1 đơn · lỗ": mở bộ lọc Bán lỗ, chỉ #301`, (await pg.$eval('[data-ofilter="loss"]', e => e.classList.contains("active"))) && (await listed()) === "301", await listed());
    ok(`${R} bộ lọc Bán lỗ ghi rõ cách lọc`, ((await txt("#rep-orders")) || "").includes("Đơn đã giao có lãi âm"));
    await pg.click('[data-ofilter="all"]'); await pg.waitForTimeout(120);
    ok(`${R} Tất cả: đơn chờ giao #304 không có chữ lãi/lỗ (dù giá vốn cao)`, (await listed()) === "301,302,303,304" && !(await pg.$('[data-rorder="o4"] [data-rdo-profit]')), await listed());
    await pg.click('[data-period="week"]'); await pg.waitForTimeout(150); await look("Báo cáo tuần");
    ok(`${R} kỳ Tuần cũng có khối lãi lỗ các đơn, cùng số`, ((await txt("[data-ploss]")) || "") === "1 đơn · lỗ 295.000 đ" && ((await txt("[data-pprofit-total]")) || "").includes("95.000"));
    await pg.click('[data-period="month"]'); await pg.waitForTimeout(150); await pg.click('[data-ofilter="delivered"]'); await pg.waitForTimeout(120); await look("Báo cáo tháng");
    ok(`${R} kỳ Tháng: dòng ngày (chưa mở) có lãi lỗ cộng của ngày`, ((await txt(`[data-rday="${today}"]`)) || "").includes("lỗ 95.000"), await txt(`[data-rday="${today}"]`));
    await pg.click('[data-period="month"]'); await pg.click("#report-prev"); await pg.waitForTimeout(150);
    // Nếu hôm qua hoặc hai hôm trước rơi vào tháng trước (đầu tháng) thì tháng trước có đơn thiếu giá vốn.
    const prevHas = d2.slice(0, 7) !== today.slice(0, 7);
    ok(`${R} tháng trước: khối vẫn hiện, không có đơn lỗ`, (prevHas ? /^(Chưa ghi nhận đơn lỗ trong các đơn đủ giá vốn|Chưa đủ giá vốn để xác định)$/ : /^Không có đơn nào lỗ\.$/).test((await txt("[data-ploss-none]")) || "")
      && ((await txt("[data-pprofit-total]")) || "").match(/N\/A|0 đ/), await txt("[data-pprofit]"));
  } else {
    ok(`${R} 5 nút lọc như cũ, không có "Bán lỗ"`, chips === "delivered,pending,cancelled,changed,all", chips);
    ok(`${R} không thấy khối lãi lỗ, chữ lãi/lỗ từng đơn, lãi lỗ theo ngày`, !(await pg.$("[data-pprofit]")) && !(await pg.$("[data-rdo-profit]")) && !(await pg.$("[data-rdo-dayprofit]")));
    ok(`${R} danh sách vẫn đủ đơn đã giao`, (await listed()) === "301,302,303", await listed());
    await pg.click('[data-period="week"]'); await pg.waitForTimeout(150);
    await pg.click('[data-period="month"]'); await pg.waitForTimeout(150); await look("Báo cáo tháng");
    ok(`${R} kỳ Tuần, Tháng: vẫn không thấy gì mới`, !(await pg.$("[data-pprofit]")) && !(await pg.$("[data-rdo-dayprofit]")) && !((await txt("#rep-orders")) || "").match(/\b(lỗ|Lỗ) \d/));
  }
  ok(`${R} không ghi gì lên máy chủ`, !writes.length, writes);
  ok(`${R} không lỗi trên trang`, !errs.length, errs);
  ok(`${R} không có chữ lạ (undefined, null, NaN, tên khóa)`, !found.length, found);
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const role of ["owner", "accountant", "sales", "switch"]) await run(browser, role); }
  catch (e) { fail++; console.log("LỖI:", e.message); }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Lãi lỗ từng đơn: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
