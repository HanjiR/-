// Bộ thử trình duyệt "Danh sách đơn" (Bước 3c phần A, 14/12/2026): khối trong Báo cáo có 5 nút lọc (Đã giao mặc định, Chờ giao, Đã hủy,
// Có điều chỉnh/trả hàng, Tất cả), ô tìm (số đơn, ngày, tên, mã khách), lối tắt Tìm đơn, chi tiết đơn hủy, nút Hoàn tiền;
// báo cáo "Đơn hủy và hoàn" (phần B) theo quyền; ô lọc tên khách, bấm đơn đã giao mở phiếu giao, đơn khác mở hồ sơ khách; bán hàng chỉ thấy khách mình.
// Máy chủ Supabase là máy chủ giả trong bộ thử. Mọi tên, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_danh_sach_don.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8769;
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
const cur = today.slice(0, 7);
const prev = (() => { const [y, m] = cur.split("-").map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); })();
const prev2 = (() => { const [y, m] = cur.split("-").map(Number); return new Date(Date.UTC(y, m - 3, 1)).toISOString().slice(0, 7); })();
const cust = (id, code, name, owner) => ({ id, code, name, group_code: "HST", owner_id: owner, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const order = (id, no, cid, day, extra) => Object.assign({ id, order_no: no, customer_id: cid, status: "delivered", delivery_on: day, delivery_place: null, delivered_at: day + "T03:00:00Z", delivered_by: U, shipping_payer: null, shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, proposed_surcharge_bp: null, profit_approved_at: day + "T04:00:00Z", profit_approved_by: U, created_by: U, created_at: day + "T01:00:00Z", ordered_on: day, delivery_date_reason: null }, extra || {});
const line = (id, oid) => ({ id, order_id: oid, sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "manual" });
const pend = { status: "confirmed", delivered_at: null, delivered_by: null };
// Tháng này: #201 đã giao; #202 chờ giao; #203 hủy (giao không thành); #204 đã giao có trả hàng 2 kg; #205 đã giao của khách người khác phụ trách.
// Tháng trước: chỉ có #206 đã hủy (để thử tháng không có đơn đã giao nào).
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_threshold: 100000000, revenue_alert_bp: 1000, today_limit: 10, min_margin_per_kg: null, refund_approval_threshold: null, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [cust("c1", "KH-0001", "Khách Mẫu Một", U), cust("c2", "KH-0002", "Khách Người Khác", U2)],
  orders: [order("o1", 201, "c1", today), order("o2", 202, "c1", today, pend),
    order("o3", 203, "c1", today, { status: "cancelled", delivered_at: null, cancel_reason: "Không nghe máy", cancel_reason_code: "no_answer", cancel_kind: "failed_delivery", cancelled_at: today + "T05:00:00Z", cancel_requested_at: today + "T04:30:00Z", cancel_requested_by: U, cancelled_by: U2 }),
    order("o7", 64, "c1", prev2 + "-03"),
    order("o4", 204, "c1", today), order("o5", 205, "c2", today),
    order("o6", 206, "c1", prev + "-15", { status: "cancelled", delivered_at: null, cancel_reason: "Khách đổi ý", cancel_reason_code: "changed_mind", cancel_kind: "before_delivery", cancelled_at: prev + "-15T05:00:00Z", cancelled_by: U })],
  order_lines: ["o1", "o2", "o3", "o4", "o5", "o6", "o7"].map((o, i) => line("l" + (i + 1), o)),
  // #203 đã trả 300.000 trước khi hủy: máy chủ chuyển sang trả trước; khách có 300.000 trả trước (hoàn được).
  credit_releases: [{ id: "cr1", customer_id: "c1", receivable_id: null, order_id: "o3", payment_id: null, goods_part: 300000, surcharge_part: 0, to_deposit: false, source: "cancel", reason: "Đơn hủy", created_at: today + "T05:00:01Z", created_by: U }],
  customer_credits: [{ customer_id: "c1", credit: 300000, refund_pending: 0 }],
  // Phần B: #203 có cước 25.000 HH86 trả và chịu, chi phí đá 13.000, hàng về 1 kg hỏng HH86 chịu (giá vốn 80.000).
  return_shippings: [{ id: "s3", order_id: "o3", customer_id: "c1", adjustment_id: null, reversal_id: null, payer_case: "shop_absorbed", amount: 25000, method: "cash", recorded_on: today, note: null, voided_at: null, voided_by: null, void_reason: null, created_at: today + "T05:10:00Z", created_by: U }],
  returned_goods: [{ id: "g3", order_id: "o3", customer_id: "c1", order_line_id: "l3", adjustment_id: null, reversal_id: null, sku: "SP01", unit: "kg", qty: 1, condition: "discard", payer: "shop", charge_adjustment_id: null, recorded_on: today, note: null, voided_at: null, voided_by: null, void_reason: null, created_at: today + "T05:20:00Z", created_by: U }],
  order_expenses: [{ id: 1, order_id: "o3", kind: "ice", amount: 13000, note: null, created_at: today + "T02:00:00Z" }],
  order_adjustments: [{ id: "a4", order_line_id: "l4", kind: "return", sku: "SP01", unit_price: 100000, qty_change: -2, goods_change: -200000, surcharge_change: 0, reason: "Lý do giả", reason_code: "changed_mind", status: "approved", created_at: today + "T06:00:00Z", created_by: U, approved_by: U }],
};
const mine = (tbl, rows, role) => {
  if (role !== "sales" || !Array.isArray(rows)) return rows;
  const myC = new Set(T.customers.filter(c => c.owner_id === U).map(c => c.id)), myO = new Set(T.orders.filter(o => myC.has(o.customer_id)).map(o => o.id));
  if (tbl === "customers") return rows.filter(c => myC.has(c.id));
  if (tbl === "orders") return rows.filter(o => myC.has(o.customer_id));
  if (tbl === "order_lines") return rows.filter(l => myO.has(l.order_id));
  return rows;
};

const BAD = /\[object [A-Za-z]+\]|\bundefined\b|\bnull\b|\bNaN\b|\b(?:rdo|ckind|report|common)\.[A-Za-z_.]+/;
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
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_lan_chot_thang") return rt.fulfill({ json: [] });
      if (fn === "hh86_gia_von_hang_hoan") return rt.fulfill({ json: role === "owner" || role === "accountant" ? [{ id: "g3", unit_cost: 80000 }] : [] });
      if (fn === "hh86_hang_hoan_tu") return rt.fulfill({ json: new Date(now - 30 * 864e5).toISOString() });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: null });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") { writes.push({ method: req.method(), tbl }); return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] }); }
    const prof = { id: U, full_name: "Người thử", role, is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : u.searchParams.get("id") ? [prof] : [prof, { id: U2, full_name: "Chủ Thử Hai" }] });
    // Như máy chủ thật: chi phí phát sinh, giá vốn chỉ chủ và kế toán đọc được.
    if (["order_expenses", "product_costs", "order_line_costs"].includes(tbl) && role !== "owner" && role !== "accountant") return rt.fulfill({ json: [] });
    return rt.fulfill({ json: mine(tbl, T[tbl] !== undefined ? T[tbl] : [], role) });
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
  if (le) throw new Error("app báo lỗi khi mở: " + await le.textContent() + " " + errs.join(" | "));
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  const R = `[${role}]`;
  const listed = () => pg.$$eval("#rep-orders-list [data-rorder]", els => els.map(e => e.textContent.match(/#(\d+)/)[1]).sort().join(","));
  const pick = async f => { await pg.click(`[data-ofilter="${f}"]`); await pg.waitForTimeout(120); };
  const other = role === "sales" ? "" : ",205";

  await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
  if (role === "marketing") {
    await pg.click('[data-period="day"]').catch(() => {}); await pg.waitForTimeout(150);
    ok(`${R} không thấy báo cáo Đơn hủy và hoàn`, !(await pg.$("#rep-cr")));
    ok(`${R} không lỗi trên trang`, !errs.length, errs);
    return pg.close();
  }
  await pg.click('[data-period="day"]'); await pg.waitForTimeout(150); await look("Báo cáo ngày, mặc định");
  // Chủ có thêm nút "Bán lỗ" (17/12/2026); các vai khác giữ 5 nút.
  ok(`${R} tiêu đề "Danh sách đơn", ${role === "owner" ? 6 : 5} nút lọc, mặc định Đã giao`, (await txt("#rep-orders .block-title")) === "Danh sách đơn"
    && (await pg.$$("[data-ofilter]")).length === (role === "owner" ? 6 : 5) && (await pg.$eval('[data-ofilter="delivered"]', e => e.classList.contains("active"))));
  ok(`${R} Đã giao: như khối cũ (đơn đã giao hôm nay${role === "sales" ? ", chỉ khách mình" : ""})`, (await listed()) === "201,204" + other, await listed());
  ok(`${R} Đã giao: đơn trả hàng có nhãn "đã sửa", số đã gồm trả hàng (800.000)`, ((await txt('[data-rorder="o4"]')) || "").includes("đã sửa") && ((await txt('[data-rorder="o4"] [data-rdo-goods]')) || "").includes("800.000"));
  // Phần B: báo cáo Đơn hủy và hoàn của hôm nay (#203 hủy, #204 trả 2 kg).
  const costRole = role === "owner" || role === "accountant";
  ok(`${R} Đơn hủy và hoàn: 2 lần (hủy #203, trả hàng #204), tiền hàng giảm 1.200.000`, ((await txt("[data-cr-count]")) || "") === "2"
    && ((await txt("[data-cr-goods]")) || "").includes("1.200.000"));
  ok(`${R} các lần: Giao không thành #203 (lý do), Trả hàng #204`, ((await txt('[data-cr-event="failed_delivery"]')) || "").includes("#203")
    && ((await txt('[data-cr-event="failed_delivery"]')) || "").includes("Không nhận hoặc không nghe máy") && ((await txt('[data-cr-event="return"]')) || "").includes("#204"));
  ok(`${R} hàng hoàn về: 1 kg hỏng, HH86 chịu`, ((await txt('[data-cr-rg="discard"]')) || "").includes("HH86 chịu"));
  if (costRole) {
    ok(`${R} thấy cước HH86 trả 25.000, chi phí đơn hủy 13.000, hàng hỏng 80.000`, ((await txt("[data-cr-shiptotal]")) || "").includes("25.000")
      && ((await txt("[data-cr-cexp]")) || "").includes("13.000") && ((await txt("[data-cr-discard]")) || "").includes("80.000"));
  } else {
    ok(`${R} bán hàng không thấy số tiền cước, chi phí, giá vốn`, !(await pg.$("[data-cr-shiptotal]")) && !(await pg.$("[data-cr-cexp]")) && !(await pg.$("[data-cr-discard]"))
      && !(await pg.$("[data-cr-rgcost]")) && !(await pg.$("[data-cr-ecost]")) && !((await txt("[data-cr-ship]")) || "").includes("25.000") && !((await txt("#rep-cr")) || "").includes("Giá vốn"));
  }
  await pg.click('#rep-cr [data-crorder="o3"]'); await pg.waitForTimeout(200);
  ok(`${R} bấm số đơn hủy trong báo cáo: mở hồ sơ khách`, await pg.$eval("#sheet", e => !e.hidden));
  await pg.click("#sheet [data-close]"); await pg.waitForTimeout(100);
  await pick("pending"); await look("Lọc Chờ giao");
  ok(`${R} Chờ giao: chỉ #202, có nhãn "chờ giao"`, (await listed()) === "202" && ((await txt('[data-rorder="o2"] [data-rdo-kind]')) || "") === "chờ giao", await listed());
  ok(`${R} ghi rõ cách xếp ngày`, ((await txt("#rep-orders")) || "").includes("Xếp theo ngày hẹn giao."));
  await pg.click('[data-rorder="o2"]'); await pg.waitForTimeout(200);
  ok(`${R} bấm đơn chờ giao: mở hồ sơ khách, không mở phiếu giao`, (await pg.$eval("#sheet", e => !e.hidden)) && (await pg.$eval("#slip", e => e.hidden))
    && ((await txt("#sheet-body")) || "").includes("Khách Mẫu Một"));
  await pg.click("#sheet [data-close]"); await pg.waitForTimeout(100);
  await pick("cancelled"); await look("Lọc Đã hủy");
  const x3 = (await txt('[data-rorder="o3"]')) || "";
  ok(`${R} Đã hủy: chỉ #203, ghi "đã hủy" và loại hủy "Giao không thành"`, (await listed()) === "203" && x3.includes("đã hủy") && x3.includes("Giao không thành"), x3);
  ok(`${R} #203: lý do, người xin hủy, tiền đã chuyển sang trả trước`, x3.includes("Lý do: Không nhận hoặc không nghe máy") && x3.includes("Người thử xin hủy, Chủ Thử Hai duyệt")
    && x3.includes("Đã chuyển 300.000") && x3.includes("sang trả trước"), x3);
  const canRef = role === "owner" || role === "accountant";
  ok(`${R} nút Hoàn tiền ${canRef ? "có" : "không có"}`, !!(await pg.$('[data-rorder="o3"] [data-rrefund]')) === canRef);
  if (canRef) {
    await pg.click('[data-rorder="o3"] [data-rrefund]'); await pg.waitForTimeout(150);
    ok(`${R} bấm Hoàn tiền: mở ô hoàn tiền đúng khách, tối đa 300.000, không mở phiếu giao`, (await pg.$eval("#refund", e => !e.hidden))
      && ((await txt("#refund-name")) || "") === "Khách Mẫu Một" && (await pg.$eval("#refund-amount", e => e.value)) === "300000" && (await pg.$eval("#slip", e => e.hidden)));
    await pg.evaluate(() => { document.getElementById("refund").hidden = true; });
  }
  // Người hủy (cột cancelled_by): #206 do Người thử hủy thẳng, tìm theo số đơn (mọi kỳ).
  await pg.fill("#rep-dfilter", "#206"); await pg.waitForTimeout(250);
  const x6 = (await txt('[data-rorder="o6"]')) || "";
  ok(`${R} #206 hủy thẳng: ghi "Người thử hủy"`, x6.includes("Người thử hủy") && !x6.includes("xin hủy"), x6);
  await pg.fill("#rep-dfilter", ""); await pg.waitForTimeout(150);
  await pick("changed");
  ok(`${R} Có điều chỉnh, trả hàng: #203 (có hàng hoàn về) và #204 (trả hàng)`, (await listed()) === "203,204", await listed());
  await pick("all"); await look("Lọc Tất cả");
  ok(`${R} Tất cả: đủ đơn hôm nay`, (await listed()) === "201,202,203,204" + other, await listed());
  await pg.fill("#rep-dfilter", "khach nguoi"); await pg.waitForTimeout(120);
  ok(`${R} ô lọc tên khách vẫn dùng được cùng nút lọc`, (await listed()) === (role === "sales" ? "" : "205"), await listed());
  for (const q of ["#204", "204"]) { await pg.fill("#rep-dfilter", q); await pg.waitForTimeout(120);
    ok(`${R} tìm "${q}": chỉ đơn #204`, (await listed()) === "204", await listed()); }
  // Số đơn và ngày: tìm trong mọi kỳ, mọi trạng thái (đơn #64 giao tháng trước, đang xem kỳ ngày hôm nay).
  for (const q of ["64", "#64", "03/" + prev2.slice(5) + "/" + prev2.slice(0, 4)]) { await pg.fill("#rep-dfilter", q); await pg.waitForTimeout(120);
    ok(`${R} tìm "${q}" khi đang xem hôm nay: ra đơn #64 của hai tháng trước, báo đang tìm mọi kỳ`, (await listed()) === "64"
      && !(await pg.$eval("#rep-scope", e => e.hidden)) && ((await txt("#rep-scope")) || "").includes("mọi kỳ"), await listed()); }
  await pg.fill("#rep-dfilter", "khach mau"); await pg.waitForTimeout(120);
  ok(`${R} tìm tên thì vẫn trong kỳ đang xem, không báo mọi kỳ`, !(await listed()).split(",").includes("64") && (await pg.$eval("#rep-scope", e => e.hidden)), await listed());
  await pg.fill("#rep-dfilter", "kh-0001"); await pg.waitForTimeout(120);
  ok(`${R} tìm mã khách "kh-0001": chỉ đơn của KH-0001`, (await listed()) === "201,202,203,204", await listed());
  ok(`${R} mỗi đơn hiện mã khách cạnh tên`, ((await txt('[data-rorder="o1"] [data-rdo-code]')) || "") === "KH-0001");
  await pg.fill("#rep-dfilter", ""); await pg.waitForTimeout(80);
  await pg.click('[data-rorder="o1"]'); await pg.waitForTimeout(200);
  ok(`${R} bấm đơn đã giao: mở phiếu giao như trước`, await pg.$eval("#slip", e => !e.hidden));
  await pg.keyboard.press("Escape").catch(() => {}); await pg.evaluate(() => { document.getElementById("slip").hidden = true; });
  // Tháng trước: không có đơn đã giao nào nhưng vẫn lọc được đơn đã hủy.
  await pg.click('[data-screen="report"]');
  await pg.click('[data-period="month"]'); await pg.click("#report-prev"); await pg.waitForTimeout(150);
  await pick("delivered"); await look("Tháng trước, Đã giao (trống)");
  ok(`${R} tháng không có đơn đã giao: vẫn có Danh sách đơn, báo không có đơn`, !!(await pg.$("#rep-orders")) && ((await txt("#rep-orders-list")) || "").includes("Không có đơn nào khớp."));
  await pick("cancelled");
  const pd = await pg.$$eval("[data-rday]", els => els.map(e => e.dataset.rday));
  ok(`${R} tháng trước, Đã hủy: một ngày (ngày hủy 15)`, pd.length === 1 && pd[0] === prev + "-15", pd);
  await pg.fill("#rep-dfilter", "#206"); await pg.waitForTimeout(120);
  ok(`${R} kỳ tháng: đang tìm thì tự mở ngày có kết quả`, (await listed()) === "206", await listed());
  await pg.fill("#rep-dfilter", ""); await pg.waitForTimeout(80);
  await pg.click(`[data-rday="${prev}-15"]`); await pg.waitForTimeout(100);
  ok(`${R} mở ngày thấy #206 "Hủy trước giao"`, (await listed()) === "206" && ((await txt('[data-rorder="o6"]')) || "").includes("Hủy trước giao"));
  ok(`${R} tháng trước: #206 chưa trả tiền nên không có tiền chuyển, không có nút Hoàn tiền trên dòng này`,
    ((await txt('[data-rorder="o6"]')) || "").includes("Chưa trả tiền, không có tiền chuyển") && !(await pg.$('[data-rorder="o6"] [data-rrefund]')));
  ok(`${R} danh sách đơn không có giá vốn`, !((await txt("#rep-orders")) || "").includes("Giá vốn"));
  // Lối tắt "Tìm đơn" ở tab Nhập đơn.
  await pg.click('[data-screen="order"]'); await pg.waitForTimeout(120);
  await pg.click("#order-find"); await pg.waitForTimeout(200);
  ok(`${R} lối tắt Tìm đơn: mở Báo cáo, nút lọc Tất cả, con trỏ ở ô tìm`, (await pg.$eval("#screen-report", e => !e.hidden))
    && (await pg.$eval('[data-ofilter="all"]', e => e.classList.contains("active"))) && (await pg.evaluate(() => document.activeElement && document.activeElement.id)) === "rep-dfilter");
  await look("Sau lối tắt Tìm đơn");
  ok(`${R} không ghi gì lên máy chủ`, !writes.length, writes);
  ok(`${R} không lỗi trên trang`, !errs.length, errs);
  ok(`${R} không có chữ lạ (undefined, null, NaN, tên khóa)`, !found.length, found);
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const role of ["owner", "accountant", "sales", "marketing"]) await run(browser, role); }
  catch (e) { fail++; console.log("LỖI:", e.message); }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Danh sách đơn: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
