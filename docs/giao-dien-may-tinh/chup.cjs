// BẢN NHÁP bố cục máy tính (22/12/2026): mở app THẬT trong app/ (không sửa tệp nào ở đó) với máy chủ giả và dữ liệu giả,
// chèn nhap.css cùng vài phép xếp lại khối, rồi chụp ảnh vào anh/. Mọi tên, số điện thoại, số tiền là dữ liệu giả.
// Chạy: node docs/giao-dien-may-tinh/chup.cjs
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const GOC = path.join(__dirname, "..", ".."), APP = path.join(GOC, "app"), ANH = path.join(__dirname, "anh");
const dem = require(path.join(GOC, "scripts", "mock_dem.cjs"));
const CSS = fs.readFileSync(path.join(__dirname, "nhap.css"), "utf8");

// Chép tạm trong bộ nhớ: thêm ô cột cho dòng khách và số điện thoại cho dòng việc. Dừng nếu app.js đã đổi chỗ này.
function thay(s, tu, den) { if (s.split(tu).length !== 2) throw new Error("app.js đã đổi, xem lại bản nháp: " + tu.slice(0, 60)); return s.replace(tu, () => den); }
function vaApp(s) {
  s = thay(s, '<div class="card-top"><span class="card-name">${esc(c.name)}</span>${debt}</div>',
    `<div class="cells"><span class="nm"><b>\${esc(c.name)}</b><small>\${esc(c.code)}</small></span><span class="c-extra">\${esc(groupOf(c).name)}</span>
      <span class="c-extra">\${esc(c.phone || t("common.na"))}</span><span class="n">\${debt}</span><span class="n">\${c.debt > 0 ? fmtDate(c.debtDue) : "–"}</span>
      <span class="n c-extra">\${fmtDate(c.lastBuy)}</span><span class="n c-extra">\${next}</span><span>\${badgeHtml(st.badges)}</span></div>
      <div class="card-top"><span class="card-name">\${esc(c.name)}</span>\${debt}</div>`);
  return thay(s, '<div class="task-top"><span class="card-name">${esc(c.name)}</span>${c.debt > 0 ?',
    '<div class="task-top"><span class="card-name">${esc(c.name)}<span class="tel-wide">${esc(c.phone)}</span></span>${c.debt > 0 ?');
}
const taoMay = nhap => http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const e = path.extname(f);
  r.setHeader("content-type", { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" }[e] || "text/html");
  let b = fs.readFileSync(f);
  if (nhap && p === "/js/app.js") b = vaApp(b.toString("utf8"));
  if (nhap && p === "/styles.css") b = b.toString("utf8") + "\n" + CSS;
  r.end(b);
});

// ---------- dữ liệu giả ----------
const U = "11111111-1111-1111-1111-111111111111";
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const ad = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const TEN = ["Quán Mẫu Sóng Biển", "Nhà hàng Giả Định", "Chị Mẫu Một", "Bếp Thử Nghiệm", "Anh Mẫu Hai", "Quán Ví Dụ 24h", "Cô Mẫu Ba", "Nhà hàng Mẫu Gió Khơi",
  "Đại lý Giả Phố Cũ", "Chị Mẫu Tư", "Quán Thử Bờ Kè", "Anh Mẫu Năm", "Tiệm Ví Dụ Góc Phố", "Bếp Mẫu Nhà Lá", "Cô Mẫu Sáu", "Nhà hàng Thử Hải Âu",
  "Chị Mẫu Bảy", "Quán Giả Ngã Ba", "Anh Mẫu Tám", "Đại lý Mẫu Chợ Đêm", "Cô Mẫu Chín", "Quán Mẫu Cây Bàng"];
const SP = [["SP01", "Chả mực mẫu loại 1", 380000, 300000], ["SP02", "Chả mực mẫu loại 2", 320000, 255000], ["SP03", "Chả cá mẫu", 180000, 135000],
  ["SP04", "Mực ống mẫu", 260000, 205000], ["SP05", "Tôm nõn mẫu", 420000, 345000], ["SP06", "Nem hải sản mẫu", 150000, 112000]];
const T = { customers: [], orders: [], order_lines: [], order_line_costs: [], receivable_balances: [], payments: [], payment_allocations: [], contacts: [] };
let no = 200;
TEN.forEach((name, i) => {
  const id = "c" + (i + 1), g = i % 5 === 4 ? "LE" : i % 3 === 1 ? "NH" : "HST";
  T.customers.push({ id, code: "KH-" + String(i + 1).padStart(4, "0"), name, group_code: g, owner_id: U, status: "active", phone: "09000000" + String(i + 10), area: null,
    delivery_place: "Địa chỉ mẫu số " + (i + 1), manual_cycle_days: null, pay_days: null, surcharge_bp: null });
  const start = [2, 5, 1, 12, 9, 3, 30, 6, 4, 16, 0, 8][i % 12], n = 2 + i % 3;
  for (let k = 0; k < n; k++) {
    const day = ad(today, -(start + k * (7 + i % 4))), oid = `o${i}_${k}`, o = no++, late = i % 4 === 0 && k === 0;
    const cho = k === 0 && (i === 2 || i === 5 || i === 10), ls = [[(i + k) % 6, 3 + (i * 3 + k) % 8], [(i + k + 2) % 6, 2 + (i + k) % 5]];
    let goods = 0;
    ls.forEach(([s, q], j) => { const amt = q * SP[s][2]; goods += amt; const lid = oid + "_" + j;
      T.order_lines.push({ id: lid, order_id: oid, sku: SP[s][0], unit: "kg", qty_ordered: q, unit_price: SP[s][2], line_amount: amt, removed_at: null, price_source: "group", created_at: day + "T02:00:00Z" });
      T.order_line_costs.push({ id: lid + "c", order_line_id: lid, sku: SP[s][0], unit_cost: SP[s][3], source: "default", kind: "initial", note: null, created_at: day + "T02:00:00Z", created_by: U, adjustment_id: null }); });
    const sur = Math.round(goods * 450 / 10000);
    T.orders.push({ id: oid, order_no: o, customer_id: id, status: cho ? "confirmed" : "delivered", delivery_on: cho ? ad(today, i === 10 ? -1 : 0) : day, delivery_place: null,
      delivered_at: cho ? null : day + "T03:00:00Z", delivered_by: cho ? null : U, shipping_payer: "customer", shipping_cost: null, surcharge_bp: 450, goods_total: goods, surcharge_total: sur,
      grand_total: goods + sur, discount_total: 0, created_at: day + "T02:00:00Z", profit_approved_at: day + "T04:00:00Z" });
    if (cho) return;
    const con = (k === 0 && i % 3 !== 2) || (late && k < 2), due = late ? ad(today, -3 - i % 5) : ad(day, 14);
    T.receivable_balances.push({ id: "r" + oid, order_id: oid, customer_id: id, source_kind: "order", arisen_on: day, due_on: due, goods_due: goods, surcharge_due: sur,
      total_outstanding: con ? goods + sur : 0, goods_paid: con ? 0 : goods, surcharge_paid: con ? 0 : sur, voided_at: null });
    if (!con) { T.payments.push({ id: "p" + oid, customer_id: id, order_id: null, paid_on: ad(day, 5) > today ? today : ad(day, 5), amount: goods + sur, method: k % 2 ? "cash" : "transfer", status: "confirmed", is_deposit: false, created_at: day + "T05:00:00Z", created_by: U });
      T.payment_allocations.push({ id: "a" + oid, payment_id: "p" + oid, receivable_id: "r" + oid, goods_part: goods, surcharge_part: sur, release_id: null }); }
  }
});
T.payments.push({ id: "pcho", customer_id: "c8", order_id: null, paid_on: today, amount: 1000000, method: "transfer", status: "pending", is_deposit: false, created_at: today + "T01:00:00Z", created_by: U });
T.contacts.push({ id: "ct1", customer_id: "c1", contacted_at: ad(today, -4) + "T03:00:00Z", task_group: "debt", action: "reminded", channel: "call", response_code: null, customer_said: null, next_step: null, call_back_on: null, promised_pay_on: null, outcome: null, lost_reason: null, created_by: U });
Object.assign(T, {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 2, revenue_alert_bp: null, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: null, bank_account_no: null, bank_account_name: null },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 14, is_active: true }, { code: "LE", name: "Khách lẻ", default_cycle_days: 30, default_pay_days: 0, is_active: true }, { code: "NH", name: "Nhà hàng", default_cycle_days: 10, default_pay_days: 14, is_active: true }],
  products: SP.map(s => ({ sku: s[0], name: s[1], slip_name: null, base_unit: "kg", is_active: true })),
  group_prices: SP.flatMap((s, i) => ["HST", "LE", "NH"].map((g, j) => ({ id: i * 3 + j + 1, group_code: g, sku: s[0], price: s[2], effective_from: "2026-01-01" }))),
  product_costs: SP.map((s, i) => ({ id: i + 1, sku: s[0], cost: s[3], effective_from: "2026-01-01" })) });
const RPC = { hh86_cai_dat_rieng: { min_margin_per_kg: null, refund_approval_threshold: null, revenue_threshold: null }, hh86_hang_hoan_tu: null, hh86_gia_von_hang_hoan: [], hh86_lan_chot_thang: [], hh86_nghi_trung: [] };

async function mo(browser, cong, w, h, dpr) {
  const pg = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, locale: "vi-VN" });
  const loi = []; pg.on("pageerror", e => loi.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => {
    const rt = dem(rt0), u = new URL(rt.request().url()), ten = u.pathname.split("/").pop();
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (rt.request().method() !== "GET" && !u.pathname.includes("/rpc/")) return rt.fulfill({ status: 403, json: { message: "bản nháp không ghi" } });
    if (u.pathname.includes("/rpc/")) return rt.fulfill({ json: ten in RPC ? RPC[ten] : null });
    if (ten === "profiles") { const p = { id: U, full_name: "Chủ (mẫu)", role: "owner", is_active: true }; return rt.fulfill({ json: /pgrst\.object/.test(rt.request().headers().accept || "") ? p : [p] }); }
    return rt.fulfill({ json: T[ten] !== undefined ? T[ten] : [] });
  });
  await pg.addInitScript(U => { const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: U } })); }, U);
  await pg.goto(`http://localhost:${cong}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 });
  pg.loi = loi; return pg;
}
// Xếp lại khối ở cỡ máy tính (bước 2 sẽ làm thẳng trong index.html / phần vẽ của app.js).
const xep = pg => pg.evaluate(() => {
  const b = document.getElementById("env-banner"); b.hidden = false; b.textContent = "BẢN NHÁP GIAO DIỆN · DỮ LIỆU GIẢ";
  if (innerWidth < 1200) return;
  const $ = id => document.getElementById(id), hop = (cls, els) => { const d = document.createElement("div"); d.className = cls; els.filter(Boolean).forEach(e => d.append(e)); return d; };
  if (!document.querySelector(".sb-brand")) {
    const s = document.createElement("div"); s.className = "sb-brand"; s.textContent = "HH86 Food"; document.querySelector(".tabbar").prepend(s);
    const td = $("screen-today"), phai = ["today-approve", "today-recon", "today-monthly", "today-deliver", "today-settings"].map($);
    const trai = [...td.children].filter(e => !phai.includes(e)); trai.splice(0, 2, hop("td-head", trai.slice(0, 2)));
    td.append(hop("td-main", trai), hop("td-side", phai));
    $("customers-title").after(hop("cu-tools", [$("search"), $("group-filters"), $("customer-count")]));
    const od = $("screen-order"), all = [...od.children], i = all.indexOf($("delivered-now").closest(".block"));
    const giua = all.slice(4, i), chiPhi = $("expense-block");
    od.append(hop("or-main", all.slice(1, 4).concat(hop("or-extra", giua.filter(e => e !== chiPhi)), chiPhi)), hop("or-side", all.slice(i)));
  }
  const ds = $("customer-list");
  if (!ds.querySelector(".cells-head")) { const h = document.createElement("li"); h.className = "cells-head";
    h.innerHTML = [["Khách"], ["Nhóm", 1], ["Điện thoại", 1], ["Đang nợ", 0, 1], ["Hạn trả", 0, 1], ["Mua gần nhất", 1, 1], ["Dự kiến mua lại", 1, 1], ["Tình trạng"]]
      .map(([x, e, n]) => `<span class="${e ? "c-extra " : ""}${n ? "n" : ""}">${x}</span>`).join(""); ds.prepend(h); }
  const rb = $("report-body");
  if (rb.children.length > 3 && !rb.querySelector(".rp-cols")) {
    const lai = $("report-profit"), kids = [...rb.children].slice(1), trai = ["rep-orders", "rep-cr"].map($).filter(Boolean);
    const basis = kids[kids.length - 1], con = kids.filter(e => !trai.includes(e) && e !== basis), rong = innerWidth >= 1700;
    const c3 = rong ? [lai, $("report-costadj")].filter(Boolean) : [];
    basis.before(hop("rp-cols", [hop("", trai), hop("", con.filter(e => !c3.includes(e)))].concat(rong ? [hop("", c3)] : [])));
  }
});
async function cacMan(pg, chup) {
  const w = pg.viewportSize().width, rong = w >= 1200, tab = s => pg.click(`.tab[data-screen="${s}"]`);
  await xep(pg); await chup("1-hom-nay");
  if (rong) { await pg.click("[data-task] [data-toggle]"); await pg.click("[data-profile]"); await chup("1b-hom-nay-mo-ho-so"); await pg.click("#sheet [data-close]"); }
  await tab("customers"); await xep(pg); await chup("2-khach-hang");
  await pg.click('li.card[data-id="c1"]');
  if (rong) await pg.evaluate(() => document.querySelector('li.card[data-id="c1"]').classList.add("sel"));
  await chup("2b-khach-hang-mo-ho-so");
  await pg.click("#sheet [data-pay]"); await chup("2c-ghi-tien");
  await pg.click("#pay-cancel"); await pg.click("#sheet [data-close]");
  await tab("order"); await pg.click("#pick-customer"); await pg.click('[data-pick="c1"]');
  for (const s of ["SP01", "SP03", "SP06"]) await pg.click(`[data-sku="${s}"]`);
  await xep(pg); await pg.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await chup("3-nhap-don");
  await tab("report"); await xep(pg); await chup("4-bao-cao");
}
module.exports = { taoMay, mo, cacMan, xep };
if (require.main === module) (async () => {
  const may = taoMay(true), cu = taoMay(false); await new Promise(r => may.listen(8790, r)); await new Promise(r => cu.listen(8791, r));
  const browser = await chromium.launch(); let hong = 0;
  try {
    await Promise.all([[1440, 900, 2], [1920, 1080, 1], [390, 844, 2]].map(async ([w, h, dpr]) => {
      const pg = await mo(browser, 8790, w, h, dpr), hinh = {};
      await cacMan(pg, async ten => { await pg.waitForTimeout(150);
        const tran = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        const de = await pg.evaluate(() => [...document.querySelectorAll(".td-main, .td-side, .or-main, .or-side, .rp-cols > div")].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className || "cột báo cáo"));
        if (de.length) { hong++; console.log("KHỐI TRÀN SANG CỘT BÊN", w, ten, de); }
        if (tran > 0) { if (w >= 1200) hong++; console.log(w >= 1200 ? "TRÀN NGANG" : "Tràn ngang có sẵn trong app hiện tại:", w, ten, tran + "px"); }
        hinh[ten] = await pg.screenshot({ path: path.join(ANH, `${w}-${ten}.png`) }); });
      if (pg.loi.length) { hong++; console.log("LỖI TRANG", w, pg.loi); }
      if (w === 390) { // Điện thoại: so từng ảnh với app hiện tại, phải giống hệt.
        const p0 = await mo(browser, 8791, w, h, dpr);
        await cacMan(p0, async ten => { await p0.waitForTimeout(150); const s = await p0.screenshot(); const nhu = Buffer.compare(s, hinh[ten]) === 0;
          if (!nhu) hong++; console.log("390", ten, nhu ? "giống hệt app hiện tại" : "KHÁC app hiện tại"); });
      }
      await pg.close();
    }));
  } finally { await browser.close(); may.close(); cu.close(); }
  console.log(hong ? "CÓ VẤN ĐỀ: " + hong : "Chụp xong."); process.exit(hong ? 1 : 0);
})();
