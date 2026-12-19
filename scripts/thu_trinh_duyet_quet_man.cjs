// Bộ thử trình duyệt: quét các màn chính, báo lỗi nếu thấy chữ lỗi lập trình hiện ra giao diện
// ("[object Object]", "undefined", "null", "NaN", mã chữ chưa dịch như "rcode.xxx"). Thêm ngày 11/12/2026.
// Ngoài ra kiểm nội dung chuyển khoản trên Phiếu giao hàng ("HH86 <tên khách>").
// Máy chủ Supabase là máy chủ giả trong bộ thử; không gọi máy chủ thật. Mọi tên, số điện thoại, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_quet_man.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const phieuGia = require("./phieu_gia.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8766;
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
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const cust = (id, code, name, phone, status, group) => ({ id, code, name, group_code: group || "HST", owner_id: U, status: status || "active", phone, area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const order = (id, no, cid, day, extra) => Object.assign({ id, order_no: no, customer_id: cid, status: "delivered", delivery_on: day, delivery_place: null, delivered_at: day + "T03:00:00Z", delivered_by: U, shipping_payer: null, shipping_cost: null, surcharge_bp: 450, goods_total: 1000000, surcharge_total: 45000, grand_total: 1045000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, proposed_surcharge_bp: null, profit_approved_at: null, profit_approved_by: null, created_by: U, created_at: day + "T01:00:00Z", ordered_on: day, delivery_date_reason: null }, extra || {});
const line = (id, oid) => ({ id, order_id: oid, sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "manual" });
const recv = (id, oid, cid, arisen, due) => ({ id, order_id: oid, customer_id: cid, source_kind: "order", arisen_on: arisen, due_on: due, goods_due: 1000000, surcharge_due: 45000, total_outstanding: 1045000, goods_paid: 0, surcharge_paid: 0, voided_at: null });
const d40 = addDays(today, -40), d10 = addDays(today, -10);
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 90, revenue_threshold: null, revenue_alert_bp: null, today_limit: 10, min_margin_per_kg: null, refund_approval_threshold: null, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }, { code: "LE", name: "Khách lẻ", default_cycle_days: 30, default_pay_days: 0, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [
    cust("c1", "KH-0001", "Chị Hoa", "0901234567"),                 // nợ quá hạn → màn Hôm nay
    cust("c2", "KH-0002", "chị hoa", "0912345888"),                 // trùng tên → phiếu thêm 3 số cuối
    cust("c3", "KH-0003", "Nhà hàng hải sản tươi sống Ánh Dương Bãi Cháy", "0903333333"),
    cust("c4", "KH-0004", "Anh Tiềm Năng", "0904444444", "prospect"), // khách tiềm năng chưa gọi
    cust("c5", "KH-0005", "Cô Hủy Đơn", "", "active"),              // đơn đã hủy có mã lý do
  ],
  orders: [order("o1", 101, "c1", d40), order("o2", 102, "c2", d10), order("o3", 103, "c3", d10),
    order("o5", 105, "c5", d10, { status: "cancelled", delivered_at: null, delivered_by: null, cancel_reason: "Khách đổi ý", cancel_reason_code: "changed_mind", cancel_kind: "before_delivery", cancelled_at: d10 + "T05:00:00Z" })],
  order_lines: [line("l1", "o1"), line("l2", "o2"), line("l3", "o3"), line("l5", "o5")],
  receivable_balances: [recv("r1", "o1", "c1", d40, addDays(d40, 7)), recv("r2", "o2", "c2", d10, addDays(d10, 30)), recv("r3", "o3", "c3", d10, addDays(d10, 30))],
};
const RPC = { hh86_so_lieu_thang: { revenue: 0, cost: 0, gross: 0, order_expenses: 0, profit_after: 0, general_expenses: 0, salary_total: 0, net: 0 }, hh86_tien_tuan: [{}], hh86_thang_da_chot: false };

// ---------- quét chữ lỗi ----------
// Chỉ quét chữ đang hiện và các thuộc tính người dùng thấy/nghe (aria-label, title, placeholder, alt, value của ô chọn).
const BAD = /\[object [A-Za-z]+\]|\bundefined\b|\bnull\b|\bNaN\b|\b(?:rcode|ckind|reason|rev\.kind|slip|order|today|role|error|common)\.[A-Za-z_.]+/;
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
    document.querySelectorAll("[aria-label],[title],[placeholder],[alt]").forEach(el => {
      if (!visible(el)) return;
      for (const a of ["aria-label", "title", "placeholder", "alt"]) {
        const v = el.getAttribute(a); const m = v && v.match(re);
        if (m) out.push(`${label}: thuộc tính ${a} có "${m[0]}" ("${v.slice(0, 80)}")`);
      }
    });
    return out;
  }, [BAD.source, label]);
}

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail ? JSON.stringify(detail) : ""); } };

async function run(browser, role) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const u = new URL(rt.request().url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) }); const fn = u.pathname.split("/").pop();
      if (fn === "hh86_phieu") return rt.fulfill({ json: phieuGia(T, JSON.parse(rt.request().postData() || "{}")) });
      return rt.fulfill({ json: fn in RPC ? RPC[fn] : null }); }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(rt.request().headers()["accept"] || "");
    const prof = { id: U, full_name: "Người thử", role, is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(U => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "r", user: { id: U } }));
  }, U);
  const base = `http://localhost:${PORT}/`;
  const home = async () => {
    await pg.goto(base);
    await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
    if (await pg.$("#screen-login:not([hidden])")) throw new Error("app hiện màn đăng nhập");
    const le = await pg.$("#load-error:not([hidden])");
    if (le) throw new Error("app báo lỗi khi mở: " + await le.textContent() + " " + errs.join(" | "));
  };
  const found = [];
  const step = async (label, fn) => {
    try { await fn(); await pg.waitForTimeout(150); found.push(...await scan(pg, `[${role}] ${label}`)); }
    catch (e) { found.push(`[${role}] ${label}: không mở được (${e.message.split("\n")[0]})`); }
  };

  await home();
  // Màn Hôm nay: có việc cho khách nợ quá hạn, mở rộng từng việc.
  await step("Hôm nay", async () => { await pg.waitForSelector("[data-task]"); });
  const tasks = await pg.$$eval("[data-task] .task-main .small", els => els.map(e => e.textContent));
  ok(`[${role}] Hôm nay có dòng lý do`, tasks.length > 0, tasks);
  await step("Hôm nay (mở việc)", async () => { await pg.click("[data-task] [data-toggle]"); });
  // Khách hàng: danh sách và hồ sơ từng khách.
  await step("Khách hàng", async () => { await pg.click('[data-screen="customers"]'); await pg.waitForSelector("li.card[data-id]"); });
  const ids = await pg.$$eval("li.card[data-id]", els => els.map(e => e.dataset.id));
  for (const id of ids) {
    await step(`Hồ sơ khách ${id}`, async () => { await home(); await pg.click('[data-screen="customers"]'); await pg.click(`li.card[data-id="${id}"]`); await pg.waitForTimeout(200); });
  }
  // Nhập đơn.
  await step("Nhập đơn", async () => { await home(); await pg.click('[data-screen="order"]'); });
  // Báo cáo.
  await step("Báo cáo", async () => { await home(); await pg.click('[data-screen="report"]'); await pg.waitForTimeout(300); });
  // Phiếu giao hàng: bản gửi khách và bản trong app; kiểm nội dung chuyển khoản.
  const expect = { o1: "HH86 CHI HOA 567", o2: "HH86 CHI HOA 888", o3: "HH86 NHA HANG HAI SAN" };
  for (const [cid, oid] of [["c1", "o1"], ["c2", "o2"], ["c3", "o3"]]) {
    await step(`Phiếu #${oid} (gửi khách)`, async () => {
      await home(); await pg.click('[data-screen="customers"]'); await pg.click(`li.card[data-id="${cid}"]`);
      await pg.click(`[data-slip="${oid}"]`); await pg.waitForSelector("[data-slip-pay]");
    });
    const info = await pg.textContent("[data-slip-payinfo]").catch(() => null);
    ok(`[${role}] Phiếu ${oid} nội dung chuyển khoản`, info === expect[oid] && info.length <= 25, info);
    await step(`Phiếu #${oid} (trong app)`, async () => { await pg.click('[data-slip-mode="app"]'); });
  }
  ok(`[${role}] không thấy chữ lỗi trên các màn`, found.length === 0, found);
  ok(`[${role}] không có lỗi JavaScript`, errs.length === 0, errs);
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const role of ["owner", "accountant", "sales"]) await run(browser, role); }
  finally { await browser.close(); srv.closeAllConnections(); srv.close(); }
  console.log(`Bộ thử trình duyệt quét màn: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
