// Bộ thử trình duyệt "phiếu và QR do máy chủ tính" (17/12/2026; Codex soát d210c5c..0514ca9 lỗi 1, 4; chủ duyệt).
// Dữ liệu app đã tải là ảnh chụp CŨ (dòng đơn 10 kg × 100.000, công nợ 1.000.000, đã trả 0), còn máy chủ ở thời điểm mở phiếu:
// đã trả hàng 4 kg và có người thu 250.000, còn phải thu 350.000. Phiếu và QR phải lấy đúng số máy chủ trả (hàm hh86_phieu),
// không tự ghép từ dữ liệu đã tải. Gọi hàm lỗi hoặc trả thiếu số thì không hiện phiếu và QR, báo "Chưa tải được phiếu, thử lại".
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_phieu_may_chu.cjs
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8788;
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
  receivable_balances: [{ id: "r1", order_id: "o1", customer_id: "c1", source_kind: "order", arisen_on: old, due_on: due,
    goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000, goods_paid: 0, surcharge_paid: 0, voided_at: null }],
});
// Phiếu máy chủ trả (ở thời điểm mở phiếu).
const PH = extra => Object.assign({ order_id: "o1", order_no: 101, status: "delivered", delivered_at: old + "T03:00:00Z", delivery_on: old,
  surcharge_bp: 0, discount: 0, adjusted: true, bears_goods: 0, price_change: 0, discount_applied: 0, rounding: 0,
  lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả", slip_name: null, unit: "kg", qty: 6, price: 100000, gross: 600000, amount: 600000 }],
  goods: 600000, surcharge: 0, total: 600000, paid: 250000, outstanding: 350000, due_on: due, has_receivable: true, lines_match: true,
  qr: true, qr_amount: 350000 }, extra || {});
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function setup(browser, rpc) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], calls = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_phieu") { calls.push(JSON.parse(req.postData() || "{}")); return rpc(rt, calls.length); }
      if (fn === "hh86_cai_dat_rieng" || fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: fn === "hh86_hang_hoan_tu" ? null : [] });
    }
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    const tbl = u.pathname.split("/").pop();
    const prof = { id: U, full_name: "Người thử", role: "owner", is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (tbl === "settings") return rt.fulfill({ json: single ? T.settings : [T.settings] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-slip="o1"]');
  await pg.click('[data-slip="o1"]');
  await pg.waitForSelector("#slip:not([hidden])", { timeout: 10000 });
  await pg.waitForTimeout(700);
  return { pg, errs, calls };
}
const look = async pg => ({
  txt: await pg.$eval("#slip", e => e.innerText).catch(() => ""),
  amt: await pg.$eval("#slip [data-slip-payamount]", e => e.textContent).catch(() => null),
  qr: await pg.$eval("#slip [data-slip-qr]", e => e.getAttribute("aria-label")).catch(() => null),
  lines: await pg.$$eval("#slip [data-slip-line]", els => els.map(e => e.innerText)).catch(() => []),
});

async function caseServer(browser) {
  const R = "[số máy chủ khác dữ liệu đã tải]";
  const { pg, errs, calls } = await setup(browser, rt => rt.fulfill({ json: PH() }));
  const x = await look(pg);
  ok(`${R} gọi hàm phiếu đúng đơn`, calls.length >= 1 && calls[0].p_order === "o1", calls);
  ok(`${R} QR đòi đúng số còn phải thu máy chủ trả (350.000)`, /350\.000/.test(x.qr || "") && /350\.000/.test(x.amt || ""), { amt: x.amt, qr: x.qr });
  ok(`${R} QR không đòi số từ dữ liệu đã tải (1.000.000 hay 600.000)`, !/1\.000\.000|600\.000/.test((x.qr || "") + (x.amt || "")), { amt: x.amt, qr: x.qr });
  ok(`${R} dòng hàng theo máy chủ: 6 kg`, x.lines.length === 1 && /\b6 kg/.test(x.lines[0]) && !/10 kg/.test(x.lines.join(" ")), x.lines);
  ok(`${R} đã trả theo máy chủ (250.000)`, /250\.000/.test(x.txt), x.txt.slice(0, 600));
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// Ảnh phiếu (canvas) không được có hai chữ đè nhau hay tràn mép (27/12/2026): khách trả một phần, dòng "Tình trạng" dài hơn chỗ còn lại.
async function caseSlipImage(browser) {
  for (const [ten, tong, tra, them] of [["số nhỏ", 600000, 250000, {}], ["số triệu", 6000000, 2500000, {}], ["số chục triệu, có thu thêm, chiết khấu, đổi giá, làm tròn", 125000000, 52500000, { surcharge_bp: 450, surcharge: 5625000, discount: 1000000, discount_applied: 1000000, price_change: -2000000, rounding: 1 }],
    ["đã trả đủ", 600000, 600000, { qr: false, qr_amount: null }], ["chưa trả", 600000, 0, {}]]) for (const phong of ["", "DejaVu Sans"]) {
    const nhan = `[ảnh phiếu, ${ten}${phong ? ", phông rộng" : ""}]`, no = tong + (them.surcharge || 0) - tra, gia = tong + (them.discount_applied || 0) - (them.price_change || 0) - (them.rounding || 0);
    const { pg, errs } = await setup(browser, rt => rt.fulfill({ json: PH(Object.assign({ goods: tong, total: tong + (them.surcharge || 0), paid: tra, outstanding: no, qr_amount: no,
      lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả tên khá dài để xuống dòng", slip_name: null, unit: "kg", qty: 1, price: gia, gross: gia, amount: tong }] }, them)) }));
    if (phong) await pg.evaluate(f => { document.body.style.fontFamily = `"${f}"`; }, phong);
    await pg.evaluate(() => { const P = CanvasRenderingContext2D.prototype, cu = P.fillText; window.__chu = [];
      P.fillText = function (s, x, y) { const w = this.measureText(s).width, c = parseFloat(this.font.match(/([\d.]+)px/)[1]), l = this.textAlign === "right" ? x - w : this.textAlign === "center" ? x - w / 2 : x; window.__chu.push({ s, l, r: l + w, t: y, b: y + c }); return cu.apply(this, arguments); };
      const td = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function () { window.__rong = this.width / 3; return window.__anh = td.apply(this, arguments); }; });
    await pg.click("#slip [data-slip-save]"); await pg.waitForFunction(() => window.__anh, null, { timeout: 5000 }).catch(() => null);
    const k = await pg.evaluate(() => { const c = window.__chu.filter(x => x.s.trim()), de = []; c.forEach((a, i) => c.slice(i + 1).forEach(b => { if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) de.push([a.s, b.s]); })); return { n: c.length, de, tran: c.filter(x => x.l < 0 || x.r > window.__rong).map(x => x.s), chu: c.map(x => x.s).join(" | ") }; });
    ok(`${nhan} không chữ nào đè nhau, không tràn mép`, k.n > 15 && !k.de.length && !k.tran.length, { de: k.de, tran: k.tran, n: k.n });
    if (tra && no) ok(`${nhan} tình trạng còn đủ hai số`, /Tình trạng/.test(k.chu) && k.chu.replace(/ \| /g, " ").includes(`còn lại ${no.toLocaleString("vi-VN")} đ`.replace(/\u00a0/g, " ")) && k.chu.includes(`Đã trả ${tra.toLocaleString("vi-VN")}`), k.chu.slice(0, 900));
    ok(`${nhan} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
    if (process.env.ANH && tra && no) require("fs").writeFileSync(`${process.env.ANH}/phieu_${tong}_${phong ? "rong" : "thuong"}.png`, Buffer.from((await pg.evaluate(() => window.__anh)).split(",")[1], "base64"));
    await pg.close();
  }
}
async function caseNoQr(browser) {
  const R = "[máy chủ không cho QR (đã thu đủ)]";
  const { pg } = await setup(browser, rt => rt.fulfill({ json: PH({ paid: 600000, outstanding: 0, qr: false, qr_amount: null }) }));
  const x = await look(pg);
  ok(`${R} không có QR, không có số chuyển khoản`, x.qr === null && x.amt === null, x);
  ok(`${R} phiếu vẫn hiện, ghi đã trả đủ`, x.lines.length === 1 && /thanh toán đủ/i.test(x.txt), x.txt.slice(0, 400));
  await pg.close();
}
async function caseError(browser) {
  const R = "[gọi hàm lỗi rồi thử lại]";
  const { pg, errs, calls } = await setup(browser, (rt, n) => n === 1 ? rt.fulfill({ status: 500, json: { code: "XX000", message: "lỗi giả" } }) : rt.fulfill({ json: PH() }));
  let x = await look(pg);
  ok(`${R} không hiện phiếu, không có QR`, x.qr === null && x.amt === null && x.lines.length === 0, x);
  ok(`${R} báo "Chưa tải được phiếu, thử lại" và có nút thử lại`, /Chưa tải được phiếu, thử lại/.test(x.txt) && !!(await pg.$("#slip [data-slip-retry]")), x.txt.slice(0, 300));
  ok(`${R} không có nút lưu ảnh phiếu`, !(await pg.$("#slip [data-slip-save]")));
  await pg.click("#slip [data-slip-retry]"); await pg.waitForTimeout(700);
  x = await look(pg);
  ok(`${R} bấm thử lại: phiếu hiện, QR 350.000`, calls.length === 2 && /350\.000/.test(x.amt || "") && !!x.qr, { calls: calls.length, amt: x.amt });
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseBad(browser) {
  const R = "[máy chủ trả thiếu số]";
  const bad = PH(); delete bad.outstanding;
  const { pg } = await setup(browser, rt => rt.fulfill({ json: bad }));
  const x = await look(pg);
  ok(`${R} không hiện phiếu và QR, báo chưa tải được`, x.qr === null && x.lines.length === 0 && /Chưa tải được phiếu/.test(x.txt), x);
  await pg.close();
}
async function caseQrFlagWithoutAmount(browser) {
  const R = "[máy chủ báo QR nhưng còn phải thu 0]";
  const { pg } = await setup(browser, rt => rt.fulfill({ json: PH({ paid: 600000, outstanding: 0, qr: true, qr_amount: 0 }) }));
  const x = await look(pg);
  ok(`${R} không vẽ QR 0 đồng`, x.qr === null && x.amt === null, x);
  await pg.close();
}

// Codex 0514ca9..2316084 lỗi 5: tăng giá 20.000 trên đơn có chiết khấu 10.000 (2 kg × 100.000). Mã cũ gộp đổi giá vào chiết khấu: "−-10.000".
async function casePriceUp(browser) {
  const R = "[tăng giá + chiết khấu]";
  const { pg, errs } = await setup(browser, rt => rt.fulfill({ json: PH({ discount: 10000, price_change: 20000, discount_applied: 10000,
    lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả", slip_name: null, unit: "kg", qty: 2, price: 100000, gross: 200000, amount: 210000 }],
    goods: 210000, total: 210000, paid: 0, outstanding: 210000, qr_amount: 210000 }) }));
  const x = await look(pg);
  ok(`${R} không có chiết khấu âm hay "−-"`, !/−\s*-|--|−−/.test(x.txt) && !/chiết khấu[^\n]*-\d/i.test(x.txt), x.txt.slice(0, 700));
  const pc = await pg.$eval("#slip [data-slip-pc]", e => e.innerText).catch(() => "");
  ok(`${R} dòng đổi giá riêng: +20.000`, /Đổi giá/.test(pc) && /\+20\.000/.test(pc), pc);
  const dc = await pg.$eval("#slip [data-slip-disc]", e => e.innerText).catch(() => "");
  ok(`${R} dòng chiết khấu: −10.000`, /−10\.000/.test(dc), dc);
  ok(`${R} dòng hàng in theo giá: 200.000`, x.lines.length === 1 && /200\.000/.test(x.lines[0]), x.lines);
  ok(`${R} tiền hàng 210.000`, /210\.000/.test(x.txt), null);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function casePriceDownOnly(browser) {
  const R = "[giảm giá, không chiết khấu]";
  const { pg } = await setup(browser, rt => rt.fulfill({ json: PH({ price_change: -30000, discount_applied: 0,
    lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả", slip_name: null, unit: "kg", qty: 1, price: 100000, gross: 100000, amount: 70000 }],
    goods: 70000, total: 70000, paid: 0, outstanding: 70000, qr_amount: 70000 }) }));
  const x = await look(pg);
  const pc = await pg.$eval("#slip [data-slip-pc]", e => e.innerText).catch(() => "");
  ok(`${R} dòng đổi giá −30.000`, /−30\.000/.test(pc), pc);
  ok(`${R} không có dòng chiết khấu`, !(await pg.$("#slip [data-slip-disc]")) && !/Chiết khấu/i.test(x.txt), x.txt.slice(0, 600));
  await pg.close();
}
// Codex 2316084..0785853 lỗi 4: giao 2 kg × 100.000, giảm giá 20.000, trả 1 kg. Số đúng của máy chủ mới (bài thử SQL ca 11b):
// đổi giá −10.000, chiết khấu 0. Phiếu phải in dòng đổi giá −10.000 và KHÔNG in dòng chiết khấu.
async function casePriceDownAfterReturn(browser) {
  const R = "[giảm giá rồi trả 1 kg]";
  const { pg, errs } = await setup(browser, rt => rt.fulfill({ json: PH({ price_change: -10000, discount_applied: 0,
    lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả", slip_name: null, unit: "kg", qty: 1, price: 100000, gross: 100000, amount: 90000 }],
    goods: 90000, total: 90000, paid: 0, outstanding: 90000, qr_amount: 90000 }) }));
  const x = await look(pg);
  const pc = await pg.$eval("#slip [data-slip-pc]", e => e.innerText).catch(() => "");
  ok(`${R} vẫn in dòng đổi giá −10.000`, /Đổi giá/.test(pc) && /−10\.000/.test(pc), pc);
  ok(`${R} không có dòng chiết khấu giả`, !(await pg.$("#slip [data-slip-disc]")) && !/Chiết khấu/i.test(x.txt), x.txt.slice(0, 600));
  ok(`${R} dòng hàng in theo giá 100.000, tiền hàng 90.000`, x.lines.length === 1 && /100\.000/.test(x.lines[0]) && /90\.000/.test(x.txt), x.lines);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
// Codex 0514ca9..2316084 lỗi 6: đơn chưa giao / không có khoản phải thu: không "Đã thanh toán đủ", không lưu ảnh phiếu, báo trạng thái thật.
async function caseNotDelivered(browser) {
  const R = "[đơn chưa giao]";
  const { pg } = await setup(browser, rt => rt.fulfill({ json: PH({ status: "confirmed", delivered_at: null, has_receivable: false, paid: 0, outstanding: 0, qr: false, qr_amount: null }) }));
  const x = await look(pg);
  ok(`${R} không ghi "Đã thanh toán đủ"`, !/thanh toán đủ/i.test(x.txt), x.txt.slice(0, 600));
  ok(`${R} báo đơn chưa giao`, /chưa giao/i.test(x.txt), x.txt.slice(0, 600));
  ok(`${R} không có nút lưu ảnh phiếu`, !(await pg.$("#slip [data-slip-save]")));
  ok(`${R} không có QR`, x.qr === null && x.amt === null, x);
  await pg.close();
}
async function caseNoReceivable(browser) {
  const R = "[đã giao, máy chủ không có khoản phải thu]";
  const { pg } = await setup(browser, rt => rt.fulfill({ json: PH({ has_receivable: false, paid: 0, outstanding: 0, qr: false, qr_amount: null }) }));
  const x = await look(pg);
  ok(`${R} không ghi "Đã thanh toán đủ"`, !/thanh toán đủ/i.test(x.txt), x.txt.slice(0, 600));
  ok(`${R} báo chưa có khoản phải thu`, /chưa có khoản phải thu/i.test(x.txt), x.txt.slice(0, 600));
  ok(`${R} không có nút lưu ảnh phiếu`, !(await pg.$("#slip [data-slip-save]")));
  await pg.close();
}

// Codex 0785853..27d793e lỗi 9: lệch làm tròn là khóa riêng "rounding" của máy chủ (bài thử SQL ca 13), không phải đổi giá hay chiết khấu.
// 13c: 0,3 kg × 101 đ (tiền theo giá 30), chiết khấu còn 1 (tỷ lệ gốc), làm tròn +1, tiền hàng 30.
async function caseRoundingDisc(browser) {
  const R = "[chiết khấu + lệch làm tròn]";
  const { pg, errs } = await setup(browser, rt => rt.fulfill({ json: PH({ discount: 1, price_change: 0, discount_applied: 1, rounding: 1,
    lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả", slip_name: null, unit: "kg", qty: 0.3, price: 101, gross: 30, amount: 30 }],
    goods: 30, total: 30, paid: 0, outstanding: 30, qr_amount: 30 }) }));
  const x = await look(pg);
  ok(`${R} không có dòng đổi giá`, !(await pg.$("#slip [data-slip-pc]")) && !/Đổi giá/.test(x.txt), x.txt.slice(0, 600));
  const ap = await pg.$eval("#slip [data-slip-atprice]", e => e.innerText).catch(() => "");
  ok(`${R} dòng tiền hàng theo giá = tổng các dòng hàng (30), không cộng phần làm tròn`, /(^|\s)30(\s|$|\s?đ)/.test(ap.split("\n").pop().trim()) && !/31/.test(ap), ap);
  const rd = await pg.$eval("#slip [data-slip-round]", e => e.innerText).catch(() => "");
  ok(`${R} dòng làm tròn riêng +1`, /Làm tròn/.test(rd) && /\+1\b/.test(rd), rd);
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}
async function caseRoundingOnly(browser) {
  const R = "[chỉ lệch làm tròn, lịch sử không đổi giá]";
  const { pg } = await setup(browser, rt => rt.fulfill({ json: PH({ rounding: 1,
    lines: [{ line_id: "l1", sku: "SP01", name: "Mực giả", slip_name: null, unit: "kg", qty: 0.3, price: 101, gross: 30, amount: 31 }],
    goods: 31, total: 31, paid: 0, outstanding: 31, qr_amount: 31 }) }));
  const x = await look(pg);
  ok(`${R} không có dòng đổi giá hay chiết khấu`, !(await pg.$("#slip [data-slip-pc]")) && !(await pg.$("#slip [data-slip-disc]")), x.txt.slice(0, 500));
  await pg.close();
}
async function caseNoRounding(browser) {
  const R = "[máy chủ thiếu khóa làm tròn]";
  const bad = PH(); delete bad.rounding;
  const { pg } = await setup(browser, rt => rt.fulfill({ json: bad }));
  const x = await look(pg);
  ok(`${R} không hiện phiếu và QR`, x.qr === null && x.lines.length === 0 && /Chưa tải được phiếu/.test(x.txt), x.txt.slice(0, 300));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const c of [caseServer, caseSlipImage, caseNoQr, caseError, caseBad, caseQrFlagWithoutAmount, casePriceUp, casePriceDownOnly, casePriceDownAfterReturn, caseNotDelivered, caseNoReceivable, caseRoundingDisc, caseRoundingOnly, caseNoRounding]) { try { await c(browser); } catch (e) { fail++; console.log("LỖI:", c.name, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Bộ thử trình duyệt Phiếu và QR do máy chủ tính: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
