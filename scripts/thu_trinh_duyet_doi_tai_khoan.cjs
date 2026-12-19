// Bộ thử trình duyệt "Đăng xuất rồi đổi tài khoản" (15/12/2026, mục 6): chủ xem Chi phí tháng, đăng xuất, kế toán đăng nhập
// ngay trên cùng trang. Kế toán không được thấy số Lương hay tổng chi phí chung có Lương của chủ, kể cả khi mạng chậm
// (phản hồi của chủ về sau khi đã đăng xuất) hoặc khi số liệu của kế toán tải lỗi.
// Máy chủ Supabase là máy chủ giả trong bộ thử. Mọi tên, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_doi_tai_khoan.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8771;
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
const UO = "11111111-1111-1111-1111-111111111111", UK = "22222222-2222-2222-2222-222222222222";
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const cur = today.slice(0, 7);
const prev = (() => { const [y, m] = cur.split("-").map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); })();
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  customers: [{ id: "c1", code: "KH-0001", name: "Khách Mẫu Một", group_code: "HST", owner_id: UO, status: "active", phone: "0901111111", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null }],
};
const COST = {
  expense_categories: [{ id: 1, name: "Thuê xưởng", is_salary: false, note_required: false, sort_order: 10, is_active: true }, { id: 2, name: "Lương thợ", is_salary: true, note_required: false, sort_order: 20, is_active: true }],
};
const ME = [
  { id: 1, month: prev + "-01", category_id: 1, amount: 3100000, note: null, created_at: prev + "-20T01:00:00Z", created_by: UO },
  { id: 2, month: prev + "-01", category_id: 2, amount: 7777000, note: "Thợ giả", created_at: prev + "-20T01:00:00Z", created_by: UO },
];
const fig = () => ({ month: prev + "-01", orders_count: 0, revenue: 0, ship_fee_income: 0, cost: 0, gross: 0, order_expenses: 0, delivered_expenses: 0, cancelled_orders: 0,
  cancelled_lost_ship: 0, cancelled_other_expenses: 0, return_shipping: 0, returned_discard: 0, damage_revenue: 0, damage_cost: 0, profit_after: 0,
  general_expenses: 10877000, salary_total: 7777000, net: -10877000, net_before_salary: -3100000, salary_hidden: false, missing_cost_lines: 0, unapproved_orders: 0, missing_list: [], unapproved_list: [] });
const figK = () => { const f = fig(); delete f.salary_total; delete f.net; return Object.assign(f, { general_expenses: 3100000, net_before_salary: -3100000, salary_hidden: true }); };
// Số chỉ chủ được thấy: Lương, tổng chi phí chung có Lương, lãi/lỗ thực.
const SECRET = ["7.777.000", "10.877.000"];

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

// mode: "thuong" (mạng bình thường), "cham" (số liệu tháng của chủ về chậm 2,5 giây, sau khi đã đăng xuất),
//       "loi" (số liệu tháng của kế toán tải lỗi).
async function run(browser, mode) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  let who = "owner";               // tài khoản máy chủ giả đang đăng nhập
  const role = () => who;
  const uid = () => (who === "owner" ? UO : UK);
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    const r = role();                // vai lúc yêu cầu được gửi
    if (u.pathname === "/auth/v1/token") {
      who = "accountant";
      const n = Math.floor(Date.now() / 1000);
      return rt.fulfill({ json: { access_token: "x.eyJzdWIiOiIyIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r2",
        user: { id: UK, aud: "authenticated", role: "authenticated", email: "ketoan@vidu.test" } } });
    }
    if (u.pathname === "/auth/v1/logout") return rt.fulfill({ status: 204, body: "" });
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: uid(), aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_so_lieu_thang") {
        if (r === "owner") {
          if (mode === "cham") await new Promise(res => setTimeout(res, 2500));
          return rt.fulfill({ json: fig() }).catch(() => {});
        }
        if (mode === "loi") return rt.fulfill({ status: 500, json: { message: "Lỗi giả" } });
        return rt.fulfill({ json: figK() });
      }
      if (fn === "hh86_lan_chot_thang") return rt.fulfill({ json: [] });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      if (fn === "hh86_hang_hoan_tu") return rt.fulfill({ json: new Date(now - 30 * 864e5).toISOString() });
      return rt.fulfill({ json: r === "owner" || fn !== "hh86_gia_von_hang_hoan" ? null : [] });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] });
    const prof = { id: uid(), full_name: r === "owner" ? "Chủ thử" : "Kế toán thử", role: r, is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (COST[tbl]) return rt.fulfill({ json: COST[tbl] });
    if (tbl === "monthly_expenses") return rt.fulfill({ json: r === "owner" ? ME : ME.filter(e => e.category_id !== 2) });
    if (tbl === "month_closes") return rt.fulfill({ json: [] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  // Phiên chủ có sẵn lúc mở trang lần đầu (chỉ lần đầu; tải lại trang thì không đặt lại).
  await pg.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const M = `[${mode}]`;
  const body = () => pg.evaluate(() => document.body.innerText);
  const leaks = async () => { const b = await body(); return SECRET.filter(s => b.includes(s)); };

  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 });
  // Chủ mở Chi phí tháng (tháng trước).
  await pg.click('[data-screen="report"]'); await pg.waitForSelector('#report-tools [data-go="monthly"]');
  await pg.click('#report-tools [data-go="monthly"]'); await pg.waitForSelector("#monthly-body");
  if (mode !== "cham") {
    await pg.waitForFunction(() => !!document.querySelector("#mx-figures [data-mx-net]"));
    const b = await body();
    ok(`${M} chủ thấy tổng có Lương 10.877.000`, b.includes("10.877.000"));
  }
  // Đăng xuất (mạng chậm: lúc số liệu của chủ chưa về).
  await pg.click("#logout");
  await pg.waitForSelector("#screen-login:not([hidden])", { timeout: 15000 });
  await pg.waitForTimeout(300);
  ok(`${M} màn đăng nhập không còn số của chủ`, (await leaks()).length === 0, await leaks());
  // Kế toán đăng nhập trên cùng trang.
  await pg.fill("#login-email", "ketoan@vidu.test"); await pg.fill("#login-password", "matkhau-gia");
  await pg.click("#login-submit");
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 });
  ok(`${M} đã vào bằng tài khoản kế toán`, ((await pg.textContent("#who")) || "").includes("Kế toán"), await pg.textContent("#who"));
  // Kế toán mở Chi phí tháng: ngay lúc mở và sau khi phản hồi chậm (nếu có) đã về.
  await pg.click('[data-screen="report"]'); await pg.waitForSelector('#report-tools [data-go="monthly"]');
  await pg.click('#report-tools [data-go="monthly"]'); await pg.waitForSelector("#monthly-body");
  ok(`${M} kế toán, vừa mở Chi phí tháng: không thấy số của chủ`, (await leaks()).length === 0, await leaks());
  await pg.waitForTimeout(3000);
  ok(`${M} kế toán, sau 3 giây: không thấy số của chủ`, (await leaks()).length === 0, await leaks());
  const b = await body();
  if (mode === "loi") ok(`${M} số liệu tháng lỗi thì báo lỗi, không hiện số cũ`, b.includes("Lỗi giả") || /không tải được|lỗi/i.test(b), b.slice(0, 300));
  else ok(`${M} kế toán thấy tổng không gồm Lương 3.100.000`, b.includes("3.100.000"), b.slice(0, 300));
  ok(`${M} không có lỗi trang`, errs.length === 0, errs);
  await ctx.close();
}

// Codex 16/12/2026 mục 4: đăng xuất lúc mất mạng (máy chủ đăng nhập không trả lời, phiên đã hết hạn nên thư viện phải gọi mạng).
// "matmang": phiên trong trình duyệt phải bị xóa; tải lại trang và cả khi có mạng lại vẫn ở màn đăng nhập, không mở lại tài khoản chủ.
// "khongxoa": trình duyệt không cho xóa phiên: app giữ màn khóa kèm thông báo, không hiện dữ liệu, tải lại trang vẫn khóa.
// "dongtab" (Codex 609e71c mục 5): mạng treo, bấm Đăng xuất rồi đóng tab ngay (chưa kịp xóa phiên); mở tab mới khi có mạng lại:
// không được vào lại tài khoản cũ.
async function offline(browser, mode) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  let pg = await ctx.newPage();
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  let net = true;
  const hung = [];
  await ctx.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (!net && u.pathname.startsWith("/auth/") && mode === "dongtab") return new Promise(res => hung.push(() => { rt.abort("internetdisconnected").catch(() => {}); res(); }));
    if (!net && u.pathname.startsWith("/auth/")) return rt.abort("internetdisconnected");
    if (u.pathname === "/auth/v1/token") {     // làm mới phiên (khi có mạng): vẫn là chủ
      const n = Math.floor(Date.now() / 1000);
      return rt.fulfill({ json: { access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r3",
        user: { id: UO, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } } });
    }
    if (u.pathname === "/auth/v1/logout") return rt.fulfill({ status: 204, body: "" });
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: UO, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) return rt.fulfill({ json: u.pathname.endsWith("hh86_so_lieu_thang") ? fig() : u.pathname.endsWith("hh86_tien_tuan") ? [{}] : null });
    const tbl = u.pathname.split("/").pop(), single = /pgrst\.object/.test(req.headers()["accept"] || "");
    const prof = { id: UO, full_name: "Chủ thử", role: "owner", is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (COST[tbl]) return rt.fulfill({ json: COST[tbl] });
    if (tbl === "monthly_expenses") return rt.fulfill({ json: ME });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await ctx.addInitScript(m => {
    if (m === "khongxoa") {                  // trình duyệt không cho xóa phiên
      const rm = Storage.prototype.removeItem;
      Storage.prototype.removeItem = function (k) { if (/auth-token/.test(k)) return; return rm.call(this, k); };
      const st = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (/auth-token/.test(k) && localStorage.getItem(k) && sessionStorage.getItem("seeded")) return; return st.call(this, k, v); };
    }
    // Đánh dấu đã đặt phiên mẫu: tab mới (dongtab) dùng vùng lưu chung, để không đặt lại phiên mới cho tab sau.
    const mark = m === "dongtab" ? localStorage : sessionStorage;
    if (mark.getItem("seeded")) return;
    mark.setItem("seeded", "1");
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  }, mode);
  const M = `[${mode}]`;
  const hasToken = () => pg.evaluate(() => Object.keys(localStorage).some(k => /^sb-.*-auth-token/.test(k)));
  const appOpen = () => pg.evaluate(() => !document.getElementById("app-shell").hidden);
  const leaks = async () => { const b = await pg.evaluate(() => document.body.innerText); return SECRET.filter(x => b.includes(x)); };
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 });
  await pg.click('[data-screen="report"]'); await pg.waitForSelector('#report-tools [data-go="monthly"]');
  await pg.click('#report-tools [data-go="monthly"]'); await pg.waitForFunction(() => !!document.querySelector("#mx-figures [data-mx-net]"));
  // Mất mạng, và phiên đã hết hạn (thư viện đăng nhập phải gọi mạng để làm mới) rồi bấm Đăng xuất.
  net = false;
  await pg.evaluate(() => { const k = Object.keys(localStorage).find(x => /^sb-.*-auth-token$/.test(x)); const v = JSON.parse(localStorage.getItem(k)); v.expires_at = 1; localStorage.setItem(k, JSON.stringify(v)); });
  await pg.click("#logout");
  if (mode === "dongtab") {
    await pg.waitForTimeout(300);
    ok(`${M} lúc đóng tab: phiên chưa xóa (đăng xuất đang chờ mạng)`, await hasToken());
    await pg.close();
    net = true; hung.splice(0).forEach(f => f());
    pg = await ctx.newPage();
    pg.on("pageerror", e => errs.push(e.message));
    await pg.goto(`http://localhost:${PORT}/`);
    await pg.waitForSelector("#app-shell:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
    await pg.waitForTimeout(2500);
    ok(`${M} mở tab mới: không vào lại tài khoản cũ, không còn số của chủ`, !(await appOpen()) && (await leaks()).length === 0, await leaks());
    ok(`${M} mở tab mới: phiên cũ đã xóa`, !(await hasToken()));
    await pg.reload();
    await pg.waitForSelector("#app-shell:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
    await pg.waitForTimeout(1500);
    ok(`${M} tải lại tab mới: vẫn ở màn đăng nhập`, !(await appOpen()));
    ok(`${M} không có lỗi trang`, errs.length === 0, errs);
    await ctx.close();
    return;
  }
  const seen = await pg.waitForSelector("#screen-login:not([hidden])", { timeout: 15000 }).then(() => true, () => false);
  ok(`${M} sau khi đăng xuất: hiện màn đăng nhập (hoặc màn khóa)`, seen);
  await pg.waitForTimeout(1500);
  ok(`${M} sau khi đăng xuất: không ở trong app, không còn số của chủ`, !(await appOpen()) && (await leaks()).length === 0, await leaks());
  if (mode === "matmang") {
    ok(`${M} phiên trong trình duyệt đã xóa`, !(await hasToken()));
  } else {
    const msg = (await pg.textContent("#login-error").catch(() => "")) || "";
    ok(`${M} màn khóa có thông báo chưa đăng xuất hẳn`, /đăng xuất/i.test(msg) && !(await pg.$("#login-error[hidden]")), msg);
    ok(`${M} màn khóa không cho đăng nhập tiếp`, await pg.$eval("#login-submit", b => b.disabled));
  }
  // Có mạng lại, tải lại trang: vẫn không mở lại tài khoản chủ.
  net = true;
  await pg.reload();
  await pg.waitForSelector("#app-shell:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
  await pg.waitForTimeout(2000);
  ok(`${M} có mạng lại, tải lại trang: không tự mở lại tài khoản chủ`, !(await appOpen()) && (await leaks()).length === 0, await leaks());
  ok(`${M} không có lỗi trang`, errs.length === 0, errs);
  await ctx.close();
}

// Codex b324109 mục 4 (16/12/2026): dấu "đăng xuất dở" chỉ được xóa đúng phiên cũ.
// Tab B mở sẵn màn đăng nhập; tab A (chủ) đăng xuất lúc mạng treo rồi đóng; tab B đăng nhập ("ketoan": kế toán; "lai": chủ đăng nhập lại),
// tải lại trang: vẫn ở trong app với phiên mới, không bị xóa.
// Codex ab63667 mục 5: "lammoi": chủ mở hai tab; tab A đăng xuất lúc mạng treo rồi đóng; tab B tự làm mới phiên CŨ (refresh token đổi,
// session_id giữ nguyên); mở tab mới: phiên cũ phải bị xóa (không vào app). Mã thử có session_id như Supabase thật.
const tok = (sub, sid) => "x." + Buffer.from(JSON.stringify({ sub, session_id: sid })).toString("base64url") + ".x";
const subOf = h => { try { return JSON.parse(Buffer.from(String(h).replace(/^Bearer /, "").split(".")[1], "base64url").toString()).sub; } catch (_) { return null; } };
async function twoTabs(browser, mode) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const errs = [], hung = [];
  let net = true, slow = false;
  const tblOf = u => u.pathname.split("/").pop();
  const isK = req => /eyJzdWIiOiIyIn0/.test(req.headers()["authorization"] || "") || subOf(req.headers()["authorization"] || "") === "2";
  await ctx.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (!net && u.pathname.startsWith("/auth/")) return new Promise(res => hung.push(() => { rt.abort("internetdisconnected").catch(() => {}); res(); }));
    const n = Math.floor(Date.now() / 1000);
    if (u.pathname === "/auth/v1/token") {
      const k = mode === "ketoan" && u.searchParams.get("grant_type") === "password";
      const pw = u.searchParams.get("grant_type") === "password";
      return rt.fulfill({ json: { access_token: tok(k ? "2" : "1", pw ? "s-moi" : "s-cu"), token_type: "bearer", expires_in: 3600, expires_at: n + 3600,
        refresh_token: u.searchParams.get("grant_type") === "password" ? "r-moi" : "r3",
        user: { id: k ? UK : UO, aud: "authenticated", role: "authenticated", email: k ? "ketoan@vidu.test" : "chu@vidu.test" } } });
    }
    if (u.pathname === "/auth/v1/logout") return rt.fulfill({ status: 204, body: "" });
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: isK(req) ? UK : UO, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      if (u.pathname.endsWith("hh86_so_lieu_thang") && slow) await new Promise(res => setTimeout(res, 2500));
      if (u.pathname.endsWith("hh86_lan_chot_thang")) return rt.fulfill({ json: [] }).catch(() => {});
      return rt.fulfill({ json: u.pathname.endsWith("hh86_so_lieu_thang") ? (isK(req) ? figK() : fig()) : u.pathname.endsWith("hh86_tien_tuan") ? [{}] : null }).catch(() => {});
    }
    if (tblOf(u) === "month_closes") return rt.fulfill({ json: [] });
    const tbl = u.pathname.split("/").pop(), single = /pgrst\.object/.test(req.headers()["accept"] || "");
    const prof = isK(req) ? { id: UK, full_name: "Kế toán thử", role: "accountant", is_active: true } : { id: UO, full_name: "Chủ thử", role: "owner", is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (COST[tbl]) return rt.fulfill({ json: COST[tbl] });
    if (tbl === "monthly_expenses") return rt.fulfill({ json: isK(req) ? ME.filter(e => e.category_id !== 2) : ME });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  const M = `[haitab-${mode}]`;
  const open = async () => { const pg = await ctx.newPage(); pg.on("pageerror", e => errs.push(e.message)); await pg.goto(`http://localhost:${PORT}/`);
    await pg.waitForSelector("#app-shell:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 }); await pg.waitForTimeout(800); return pg; };
  const inApp = pg => pg.evaluate(() => !document.getElementById("app-shell").hidden);
  const setOld = pg => pg.evaluate(x => { const at = x.at, n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: at, token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r-chu", user: { id: x.uo } })); }, { at: tok("1", "s-cu"), uo: UO });
  let pB, pC3;
  const ngung = mode === "ngung" || mode === "ngung2", three = mode === "batab" || ngung;
  if (ngung) await ctx.addInitScript(() => {
    const orig = window.addEventListener.bind(window); window.__q = []; window.__pause = false;
    window.addEventListener = (t, f, o) => orig(t, t === "storage" ? (e => (window.__pause ? window.__q.push(() => f(e)) : f(e))) : f, o);
    window.__resume = () => { window.__pause = false; window.__q.splice(0).forEach(g => g()); };
  });
  const leaks = async pg => { const b = await pg.evaluate(() => document.body.textContent + " " + document.body.innerText); return SECRET.filter(x => b.includes(x)); };
  if (mode === "dangcu") {
    // Codex 19f9b16 mục 1: dấu đăng xuất do bản app trước ghi (mã phiên dạng cũ: "s" + băm session_id, hoặc băm refresh token trần),
    // phiên trong trình duyệt đọc theo dạng mới (sid:/refresh:). Mở app: phải nhận là CÙNG phiên, xóa phiên, không vào app.
    const H = str => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
      for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
    const cases = [["dấu cũ s+session_id, phiên có session_id", tok("1", "s-cu"), "r-chu", "s" + H("s-cu")],
      ["dấu cũ băm refresh token, phiên không có session_id", "x.eyJzdWIiOiIxIn0.x", "r-gia-56", H("r-gia-56")],
      ["dấu mới sid:, phiên có session_id", tok("1", "s-cu"), "r-chu", "sid:" + H("s-cu")],
      ["dấu mới refresh:, phiên không có session_id", "x.eyJzdWIiOiIxIn0.x", "r-gia-56", "refresh:" + H("r-gia-56")]];
    for (const [label, at, rt, sid] of cases) {
      const p0 = await open();
      await p0.evaluate(x => { const n = Math.floor(Date.now() / 1000);
        localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: x.at, token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: x.rt, user: { id: x.uo } }));
        localStorage.setItem("hh86.logoutPending", JSON.stringify({ sid: x.sid })); }, { at, rt, sid, uo: UO });
      await p0.close();
      const pX = await open();
      const left = await pX.evaluate(() => Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)));
      ok(`${M} ${label}: xóa phiên, không vào app`, !(await inApp(pX)) && !left, { inApp: await inApp(pX), left });
      await pX.evaluate(() => localStorage.clear()); await pX.close();
    }
    ok(`${M} không có lỗi trang`, errs.length === 0, errs);
    await ctx.close();
    return;
  }
  if (mode === "khongsid") {
    // Codex b9c7341 mục 6: phiên giả KHÔNG có session_id (nhận diện bằng refresh token). Hai refresh token được chọn để mã băm của chúng
    // bắt đầu bằng chữ "s" (như mã của session_id trước đây). Phiên tự làm mới (refresh token đổi) rồi tab được bấm vào lại:
    // không được khóa nhầm. Phiên bị xóa hẳn thì vẫn khóa.
    const setTok = (pg, rt) => pg.evaluate(x => { const n = Math.floor(Date.now() / 1000);
      localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600,
        refresh_token: x.rt, user: { id: x.uo } })); }, { rt, uo: UO });
    const p0 = await open(); await setTok(p0, "r-gia-56"); await p0.close();
    const pK = await open();
    const st0 = await pK.evaluate(() => localStorage.getItem("sb-mock-auth-token") || "");
    ok(`${M} phiên không có session_id: vào app (phiên còn đúng refresh token đã đặt)`, await inApp(pK) && st0.includes("r-gia-56"), st0.slice(0, 200));
    await setTok(pK, "r-gia-151");
    // Khóa nhầm thì app xóa màn hình rồi tải lại trang (và vào lại app bằng phiên còn đó): dấu đặt trên trang phải còn nguyên.
    await pK.evaluate(() => { window.__con = 1; window.dispatchEvent(new Event("focus")); }); await pK.waitForTimeout(1000);
    ok(`${M} phiên tự làm mới (refresh token đổi), tab được bấm vào lại: vẫn trong app, không khóa nhầm (không tải lại trang)`,
      await inApp(pK) && await pK.evaluate(() => window.__con === 1));
    await pK.evaluate(() => localStorage.removeItem("sb-mock-auth-token"));
    await pK.evaluate(() => window.dispatchEvent(new Event("focus"))); await pK.waitForTimeout(1000);
    ok(`${M} phiên bị xóa hẳn: khóa`, !(await inApp(pK)));
    ok(`${M} không có lỗi trang`, errs.length === 0, errs);
    await ctx.close();
    return;
  }
  if (mode === "lammoi") {
    // Chủ có phiên (đặt sẵn). Từ Codex cb1b061 mục 3, tab app đang mở sẽ khóa ngay khi tab khác đăng xuất, nên "tab B tự làm mới phiên
    // cũ" ở đây là một trang cùng địa chỉ không chạy app (giả lập lần làm mới về muộn ghi lại phiên cũ sau khi tab A đã đóng).
    const p0 = await open(); await setOld(p0); await p0.close();
    pB = await ctx.newPage(); await pB.goto(`http://localhost:${PORT}/manifest.webmanifest`);
  } else if (three) {
    // Codex cb1b061 mục 3: ba tab cùng phiên chủ. B mở sẵn Chi phí tháng có Lương; C ở trang chính. A đăng xuất lúc mạng treo.
    const p0 = await open(); await setOld(p0); await p0.close();
    pB = await open();
    ok(`${M} tab B: chủ trong app`, await inApp(pB));
    await pB.click('[data-screen="report"]'); await pB.waitForSelector('#report-tools [data-go="monthly"]');
    await pB.click('#report-tools [data-go="monthly"]'); await pB.waitForSelector("#monthly-body");
    await pB.waitForFunction(() => !!document.querySelector("#mx-figures [data-mx-net]"), null, { timeout: 15000 }).catch(() => {});
    ok(`${M} tab B: chủ đang xem Lương (10.877.000)`, (await leaks(pB)).length > 0);
    pC3 = await open();
    ok(`${M} tab C: chủ trong app`, await inApp(pC3));
  } else {
    // Tab B mở trước, chưa có phiên: màn đăng nhập.
    pB = await open();
    ok(`${M} tab B mở sẵn màn đăng nhập`, !(await inApp(pB)));
    // Chủ có phiên (đặt sẵn), mở tab A: vào app.
    await setOld(pB);
  }
  const pA = await open();
  ok(`${M} tab A: chủ trong app`, await inApp(pA));
  // Mạng treo, phiên hết hạn, chủ bấm Đăng xuất ở tab A rồi đóng tab ngay.
  net = false;
  await pA.evaluate(() => { const k = Object.keys(localStorage).find(x => /^sb-.*-auth-token$/.test(x)); const v = JSON.parse(localStorage.getItem(k)); v.expires_at = 1; localStorage.setItem(k, JSON.stringify(v)); });
  if (mode === "batab") {
    // Tab B đang chờ số liệu tháng (phản hồi về chậm, sau lúc đăng xuất): phản hồi đó phải bị bỏ.
    slow = true;
    await pB.click('#report-tools [data-go="monthly"]').catch(() => {});
    await pB.waitForTimeout(200);
  }
  // Codex dcef83a mục 2 ("ngung"): tab B bị trình duyệt tạm ngừng (đóng băng) trước khi A đăng xuất.
  // Trình duyệt thử không thật sự đóng băng sự kiện, nên giả lập: các sự kiện "storage" của tab B được giữ lại, B tỉnh dậy mới xử lý.
  if (ngung) await pB.evaluate(() => { window.__pause = true; });
  await pA.click("#logout"); await pA.waitForTimeout(300);
  if (ngung) {
    // C nhận thông báo, tải lại, xóa phiên và gỡ dấu đăng xuất.
    await pC3.waitForSelector("#screen-login:not([hidden])", { timeout: 15000 }).catch(() => {});
    ok(`${M} tab C bị khóa`, !(await inApp(pC3)));
    await pC3.waitForTimeout(500);
    ok(`${M} dấu đăng xuất đã được tab C gỡ, phiên cũ đã xóa`, await pC3.evaluate(() => !localStorage.getItem("hh86.logoutPending")
      && !Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k))));
    // B tỉnh dậy, người dùng quay lại tab B.
    // "ngung": B xử lý muộn các sự kiện đã giữ (không có sự kiện tab hiện lại). "ngung2": B mất hẳn các sự kiện; người dùng bấm vào tab (focus).
    if (mode === "ngung") await pB.evaluate(() => window.__resume());
    else await pB.evaluate(() => { window.__q.length = 0; window.__pause = false; window.dispatchEvent(new Event("focus")); });
    // "Khóa ngay": kiểm sau 1 giây (không chờ thư viện đăng nhập tự phát hiện phiên mất vào lúc nào đó).
    await pB.waitForTimeout(1000);
    const leakNow = await leaks(pB);
    ok(`${M} tab B tỉnh dậy: sau 1 giây không còn số Lương`, leakNow.length === 0, leakNow);
    ok(`${M} tab B tỉnh dậy: bị khóa, báo đăng xuất ở tab khác`, !(await inApp(pB)) && await pB.evaluate(() => document.getElementById("login-error").textContent.includes("tab khác")),
      await pB.evaluate(() => document.getElementById("login-error").textContent));
    ok(`${M} tab B tỉnh dậy: không còn số Lương trên trang`, (await leaks(pB)).length === 0, await leaks(pB));
  }
  if (mode === "batab") {
    for (const [nm, pg] of [["B", pB], ["C", pC3]]) {
      await pg.waitForSelector("#screen-login:not([hidden])", { timeout: 15000 }).catch(() => {});
      ok(`${M} tab ${nm} bị khóa ngay (màn đăng nhập, không trong app)`, !(await inApp(pg)) && await pg.evaluate(() => !document.getElementById("screen-login").hidden));
      ok(`${M} tab ${nm} báo đã đăng xuất ở tab khác`, await pg.evaluate(() => document.getElementById("login-error").textContent.includes("tab khác")),
        await pg.evaluate(() => document.getElementById("login-error").textContent));
      ok(`${M} tab ${nm}: không còn số Lương trên trang`, (await leaks(pg)).length === 0, await leaks(pg));
    }
    ok(`${M} phiên cũ đã bị xóa khỏi trình duyệt`, !(await pB.evaluate(() => Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)))));
    await pB.waitForTimeout(3000);
    ok(`${M} tab B sau 3 giây (phản hồi chậm đã về): vẫn khóa, không có số Lương`, !(await inApp(pB)) && (await leaks(pB)).length === 0, await leaks(pB));
    slow = false;
  }
  // Ba tab: tab B, C tải lại ngay, xóa phiên cũ rồi gỡ dấu, nên ở đây kiểm phiên cũ đã bị xóa.
  if (!three) ok(`${M} dấu đăng xuất dở đã ghi (gắn với phiên cũ, không chứa mã phiên)`, await pA.evaluate(() => { const v = localStorage.getItem("hh86.logoutPending") || "";
    return v !== "" && v !== "1" && !v.includes("r-chu"); }));
  await pA.close();
  net = true; hung.splice(0).forEach(f => f());
  if (three) {
    const pD = await open();
    ok(`${M} mở tab mới khi có mạng lại: không vào app`, !(await inApp(pD)));
    ok(`${M} không có lỗi trang`, errs.length === 0, errs);
    await ctx.close();
    return;
  }
  if (mode === "lammoi") {
    // Tab B làm mới phiên cũ khi có mạng lại: Supabase ghi refresh token mới, cùng session_id.
    await pB.evaluate(x => { const at = x.at, n = Math.floor(Date.now() / 1000);
      localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: at, token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r-lammoi", user: { id: x.uo } })); }, { at: tok("1", "s-cu"), uo: UO });
    const pC = await open();
    ok(`${M} mở tab mới sau khi phiên cũ được làm mới: phiên cũ bị xóa, không vào app`, !(await inApp(pC))
      && !(await pC.evaluate(() => Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)))));
    ok(`${M} không có lỗi trang`, errs.length === 0, errs);
    await ctx.close();
    return;
  }
  // Tab B đăng nhập.
  await pB.fill("#login-email", mode === "ketoan" ? "ketoan@vidu.test" : "chu@vidu.test"); await pB.fill("#login-password", "matkhau-gia");
  await pB.click("#login-submit");
  await pB.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 }).catch(() => {});
  ok(`${M} tab B đăng nhập vào app`, await inApp(pB));
  await pB.reload();
  await pB.waitForSelector("#app-shell:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
  await pB.waitForTimeout(1500);
  ok(`${M} tải lại tab B: vẫn trong app, phiên mới không bị xóa`, await inApp(pB) && await pB.evaluate(() => Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k))));
  // Mở thêm một tab: cũng vào app với phiên mới.
  const pC = await open();
  ok(`${M} mở tab mới: vào app với phiên mới`, await inApp(pC));
  ok(`${M} không có lỗi trang`, errs.length === 0, errs);
  await ctx.close();
}

(async () => {
  await new Promise(res => srv.listen(PORT, res));
  const browser = await chromium.launch();
  try {
    for (const m of ["thuong", "cham", "loi"]) await run(browser, m);
    for (const m of ["matmang", "khongxoa", "dongtab"]) await offline(browser, m);
    for (const m of ["ketoan", "lai", "lammoi", "batab", "ngung", "ngung2", "khongsid", "dangcu"]) await twoTabs(browser, m);
  } finally { await browser.close(); srv.close(); }
  console.log(`Đổi tài khoản: ${pass} đạt, ${fail} không đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
