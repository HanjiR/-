// Bộ thử trình duyệt "Lịch sử thao tác" (Bước 3c phần C, 14/12/2026): chủ và kế toán có nút trong Báo cáo, xem nhật ký theo ngày, người, loại việc;
// bấm một dòng xem trước và sau; kế toán không thấy dòng Lương (máy chủ đã lọc); bán hàng, marketing không có nút.
// Máy chủ Supabase là máy chủ giả trong bộ thử. Mọi tên, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_lich_su.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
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
const U = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const cust = (id, code, name, owner) => ({ id, code, name, group_code: "HST", owner_id: owner, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_threshold: 100000000, revenue_alert_bp: 1000, today_limit: 10, min_margin_per_kg: null, refund_approval_threshold: null, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  customers: [cust("c1", "KH-0001", "Khách Mẫu Một", U)],
};
const at = h => new Date(Date.parse(today + "T00:00:00+07:00") + h * 3600e3).toISOString();
const ordNew = { id: "o9", order_no: 301, customer_id: "c1", status: "confirmed", goods_total: 1000000, note: null, created_at: "x", created_by: U };
// Nhật ký giả, mới nhất trước. Dòng Lương chỉ máy chủ trả cho chủ (máy chủ thật đã lọc cho kế toán).
const LOG = [
  { id: 6, table_name: "receivables", row_key: "r1", action: "update", old_data: { id: "r1", customer_id: "c1", status: "open" }, new_data: { id: "r1", customer_id: "c1", status: "paid" }, actor: null, at: at(11) },
  { id: 5, table_name: "monthly_expenses", row_key: "5", action: "insert", old_data: null, new_data: { id: 5, category_id: 9, amount: 7000000, month: today.slice(0, 7) + "-01" }, actor: U, at: at(10) },
  { id: 4, table_name: "payments", row_key: "p1", action: "insert", old_data: null, new_data: { id: "p1", customer_id: "c1", amount: 500000, method: "cash", is_deposit: false, note: null }, actor: U2, at: at(9) },
  { id: 3, table_name: "order_lines", row_key: "l9", action: "update", old_data: { id: "l9", order_id: "o9", qty_ordered: 10 }, new_data: { id: "l9", order_id: "o9", qty_ordered: 12 }, actor: U, at: at(8.5) },
  { id: 2, table_name: "orders", row_key: "o9", action: "update", old_data: ordNew, new_data: Object.assign({}, ordNew, { status: "delivered", delivered_by: U2 }), actor: U, at: at(8) },
  { id: 1, table_name: "orders", row_key: "o9", action: "insert", old_data: null, new_data: ordNew, actor: U, at: at(-20) },
];
const BAD = /\[object [A-Za-z]+\]|\bundefined\b|\bnull\b|\bNaN\b|\b(?:hist|report|common|mx)\.[A-Za-z_.]+/;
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
  const errs = [], calls = [];
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  const costRole = role === "owner" || role === "accountant";
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_nhat_ky") {
        const a = JSON.parse(req.postData() || "{}"); calls.push(a);
        if (!costRole) return rt.fulfill({ status: 400, json: { message: "HH86_FIELD_NOT_ALLOWED" } });
        let rows = LOG.filter(r => (role === "owner" || r.table_name !== "monthly_expenses")
          && new Date(r.at) >= new Date(a.p_from) && new Date(r.at) < new Date(a.p_to)
          && (!a.p_table || r.table_name === a.p_table) && (!a.p_actor || r.actor === a.p_actor));
        if (a.p_table === "contacts") rows = Array.from({ length: a.p_limit }, (_, i) => ({ id: 100 + i, table_name: "contacts", row_key: "k" + i, action: "insert", old_data: null, new_data: { id: "k" + i, customer_id: "c1" }, actor: U, at: at(1) }));
        return rt.fulfill({ json: rows });
      }
      if (fn === "hh86_lan_chot_thang") return rt.fulfill({ json: [] });
      if (fn === "hh86_hang_hoan_tu") return rt.fulfill({ json: new Date(now - 30 * 864e5).toISOString() });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: null });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] });
    const prof = { id: U, full_name: "Người thử", role, is_active: true }, prof2 = { id: U2, full_name: "Người Thứ Hai", role: "sales", is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : u.searchParams.get("id") ? [prof] : [prof, prof2] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const found = [];
  const look = async label => { await pg.waitForTimeout(150); found.push(...await scan(pg, `[${role}] ${label}`)); };
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
  const le = await pg.$("#load-error:not([hidden])");
  if (le) throw new Error("app báo lỗi khi mở: " + await le.textContent() + " " + errs.join(" | ") + " " + await pg.evaluate(() => String(window.__lastErr || "")));
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  const R = `[${role}]`;
  const lines = () => pg.$$eval("#history-body [data-hist-row]", els => els.map(e => e.dataset.histRow).join(","));
  const settle = async () => { await pg.waitForTimeout(200); await pg.waitForFunction(() => !/Đang tải/.test(document.getElementById("history-body").textContent)); };

  await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
  const btn = await pg.$('#report-tools [data-go="history"]');
  if (!costRole) {
    ok(`${R} không có nút Lịch sử thao tác`, !btn);
    ok(`${R} màn lịch sử ẩn, không gọi nhật ký`, await pg.$eval("#screen-history", e => e.hidden) && !calls.length);
    ok(`${R} không lỗi trên trang`, !errs.length, errs);
    return pg.close();
  }
  ok(`${R} có nút "Lịch sử thao tác"`, !!btn && (await btn.textContent()).trim() === "Lịch sử thao tác");
  await btn.click(); await pg.waitForSelector("#screen-history:not([hidden])"); await settle(); await look("Lịch sử, mặc định");
  ok(`${R} tiêu đề, tab Báo cáo vẫn sáng`, (await txt("#history-title")) === "Lịch sử thao tác");
  const c0 = calls[calls.length - 1] || {};
  ok(`${R} mặc định 7 ngày gần nhất, giới hạn 500, không lọc người hay loại`, c0.p_from === addDays(today, -6) + "T00:00:00+07:00" && c0.p_to === addDays(today, 1) + "T00:00:00+07:00"
    && c0.p_limit === 500 && !("p_table" in c0) && !("p_actor" in c0), c0);
  const want = role === "owner" ? "6,5,4,3,2,1" : "6,4,3,2,1";
  ok(`${R} các dòng (mới nhất trước${role === "owner" ? "" : ", không có dòng Lương"})`, (await lines()) === want, await lines());
  ok(`${R} đếm ${want.split(",").length} thao tác`, (await txt("[data-hist-count]")) === `${want.split(",").length} thao tác`);
  ok(`${R} ghi chú quyền đúng vai trò`, ((await txt("#history-body")) || "").includes(role === "owner" ? "Bấm vào một dòng" : "Mục chỉ chủ được xem (Lương, sao lưu) đã ẩn")
    && (role === "owner") === !((await txt("#history-body")) || "").includes("đã ẩn"));
  ok(`${R} chia theo ngày (hôm nay, hôm qua)`, (await pg.$$("[data-hist-day]")).length === 2);
  ok(`${R} tạo đơn: "Tạo đơn #301 · Khách Mẫu Một", có giờ và người làm`, /^\d\d:\d\d · Người thử · Tạo đơn #301 · Khách Mẫu Một$/.test((await txt('[data-hist-open="1"]')) || ""), await txt('[data-hist-open="1"]'));
  ok(`${R} đổi trạng thái: "Đơn #301: Đã chốt, chờ giao → Đã giao"`, ((await txt('[data-hist-open="2"]')) || "").includes("Đơn #301: Đã chốt, chờ giao → Đã giao · Khách Mẫu Một"));
  ok(`${R} dòng hàng: "Sửa Dòng hàng của đơn · đơn #301"`, ((await txt('[data-hist-open="3"]')) || "").includes("Sửa Dòng hàng của đơn · đơn #301 · Khách Mẫu Một"));
  ok(`${R} người khác làm: tên người đó; tiền khách trả`, ((await txt('[data-hist-open="4"]')) || "").includes("Người Thứ Hai · Thêm Tiền khách trả · Khách Mẫu Một"));
  ok(`${R} máy chủ tự làm: "Hệ thống"`, ((await txt('[data-hist-open="6"]')) || "").includes("Hệ thống · Sửa Khoản nợ"));
  // Bấm một dòng: hiện trước và sau.
  ok(`${R} chưa bấm: không có chi tiết`, !(await pg.$("[data-hist-detail]")));
  await pg.click('[data-hist-open="2"]'); await pg.waitForTimeout(120); await look("chi tiết đổi trạng thái");
  ok(`${R} bấm dòng sửa: chỉ ô đổi, có nhãn tiếng Việt, trước → sau, ô người hiện tên`, (await txt('[data-hist-row="2"] [data-hist-detail]')) === "Trạng thái: confirmed → deliveredNgười giao: trống → Người Thứ Hai", await txt('[data-hist-row="2"] [data-hist-detail]'));
  await pg.click('[data-hist-open="4"]'); await pg.waitForTimeout(120);
  const d4 = (await txt('[data-hist-row="4"] [data-hist-detail]')) || "";
  ok(`${R} bấm dòng khác: dòng trước đóng; dòng thêm hiện các ô có giá trị`, !(await pg.$('[data-hist-row="2"] [data-hist-detail]')) && d4.includes("Số tiền: 500000") && d4.includes("Tiền cọc: không") && !d4.includes("Ghi chú"), d4);
  await pg.click('[data-hist-open="4"]'); await pg.waitForTimeout(120);
  ok(`${R} bấm lại: đóng`, !(await pg.$("[data-hist-detail]")));
  // Lọc theo người, loại việc, ngày.
  const nOpt = await pg.$$eval("#hist-actor option", o => o.length);
  ok(`${R} chọn người: Mọi người + 2 người`, nOpt === 3);
  await pg.selectOption("#hist-actor", U2); await settle();
  ok(`${R} lọc người: gửi p_actor, còn 1 dòng`, calls[calls.length - 1].p_actor === U2 && (await lines()) === "4");
  await pg.selectOption("#hist-actor", ""); await settle();
  ok(`${R} chọn loại việc: 41 loại (24/12/2026: kho, NCC, lời khách gửi Claude, nháp của Claude; 27/12/2026: đơn nháp) + Mọi loại, nhãn tiếng Việt`, (await pg.$$eval("#hist-table option", o => o.length)) === 42 && (await pg.$$eval("#hist-table option", o => o.every(x => !/_/.test(x.textContent)))) && ((await txt('#hist-table option[value="orders"]')) === "Đơn hàng") && ((await txt('#hist-table option[value="order_drafts"]')) === "Đơn nháp"));
  await pg.selectOption("#hist-table", "orders"); await settle();
  ok(`${R} lọc loại: gửi p_table, bỏ p_actor, còn 2 dòng`, calls[calls.length - 1].p_table === "orders" && !("p_actor" in calls[calls.length - 1]) && (await lines()) === "2,1");
  await pg.fill("#hist-from", today); await pg.dispatchEvent("#hist-from", "change"); await settle();
  ok(`${R} đổi ngày đầu: chỉ hôm nay`, calls[calls.length - 1].p_from === today + "T00:00:00+07:00" && (await lines()) === "2");
  await pg.fill("#hist-to", addDays(today, -3)); await pg.dispatchEvent("#hist-to", "change"); await settle();
  const cl = calls[calls.length - 1];
  ok(`${R} ngày cuối trước ngày đầu: kéo ngày đầu theo, không có thao tác`, cl.p_from === addDays(today, -3) + "T00:00:00+07:00" && cl.p_to === addDays(today, -2) + "T00:00:00+07:00"
    && !!(await pg.$("[data-hist-empty]")), cl);
  // Đủ 500 dòng: nhắc chọn khoảng ngắn hơn.
  await pg.fill("#hist-to", today); await pg.dispatchEvent("#hist-to", "change"); await settle();
  await pg.selectOption("#hist-table", "contacts"); await settle(); await look("đủ 500 dòng");
  ok(`${R} đủ 500 dòng: có nhắc chọn khoảng ngắn hơn`, ((await txt("[data-hist-limit]")) || "").includes("Chỉ hiện 500 thao tác mới nhất"));
  await pg.selectOption("#hist-table", "orders"); await settle();
  ok(`${R} ít hơn 500: không nhắc`, !(await pg.$("[data-hist-limit]")));
  await pg.click("#history-back"); await pg.waitForTimeout(150);
  ok(`${R} nút quay lại về Báo cáo`, await pg.$eval("#screen-history", e => e.hidden) && !(await pg.$eval("#screen-report", e => e.hidden)));
  ok(`${R} không chữ lạ trên màn`, !found.length, found);
  ok(`${R} không lỗi trên trang`, !errs.length, errs);
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const role of ["owner", "accountant", "sales", "marketing"]) await run(browser, role); }
  catch (e) { fail++; console.log("LỖI:", e.message); }
  await browser.close(); srv.close();
  console.log(`Lịch sử thao tác (trình duyệt): ${pass} đạt, ${fail} không đạt`);
  process.exit(fail ? 1 : 0);
})();
