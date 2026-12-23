// Bộ thử "Đơn đang nhập khi số liệu nền đổi, và các lỗi Codex soát a073733..dbd7a88" (23/12/2026). App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// L2: giá vốn trong đơn đang nhập theo số mới, chỉ dòng chủ tự sửa mới gửi giá vốn riêng.
// Chạy: node scripts/thu_trinh_duyet_don_dang_nhap.cjs · chỉ một mục: HH86_MUC=L2 · chạy trên bản khác: HH86_APP=<thư mục app>
const { chromium } = require("playwright");
const { taoMay, mo, today } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8807;
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); } };
const thu = async (ten, viec) => { try { await viec(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).split("\n")[0]); } };
const khoa = () => { let mo2; const p2 = new Promise(r => { mo2 = r; }); return { p: p2, mo: mo2 }; };
const hien = (pg, chon) => pg.$eval(chon, e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(e));   // chữ người dùng nhìn thấy
const so = s => Number(String(s).replace(/−/g, "-").replace(/[^\d-]/g, "")), soCua = async (pg, chon) => so(await pg.locator(chon).innerText());
const go = async (pg, chon, chu) => { await pg.click(chon); await pg.keyboard.press("Control+A"); await pg.keyboard.type(chu); await pg.keyboard.press("Tab"); await pg.waitForTimeout(80); };
const sang = (pg, s) => pg.click(`.tab[data-screen="${s}"]`);
const caiDat = async pg => { await sang(pg, "report"); await pg.click('[data-go="settings"]'); await pg.waitForTimeout(200); };
const CO = [[1440, 900], [390, 844]], KH = "c3", SKU = "SP01", GIA = 100000;
// Máy chủ giả có nhớ: đổi cài đặt, giá vốn thì ghi thật vào T rồi mới trả lời (cd: "504" là mất phản hồi sau khi đã ghi). Đơn mới: máy chủ tự tính
// tổng theo tỉ lệ đang có trên máy chủ, như bản thật. tuy.giu: giữ lượt tải lại đầu tiên sau lần ghi cài đặt tới khi mở khóa.
async function moMay(browser, w, h, tuy = {}) {
  const gui = []; let chan = false, dong = [], don = null;
  const pg = await mo(browser, PORT, w, h, { role: tuy.role, truoc: T => {
      Object.assign(T.settings[0] || T.settings, { default_surcharge_bp: tuy.bp === undefined ? 0 : tuy.bp }); T.customers.forEach(c => { c.surcharge_bp = null; });
      T.group_prices.forEach(x => { if (x.sku === SKU) x.price = GIA; }); T.product_costs.forEach(x => { if (x.sku === SKU) x.cost = 60000; });
      if (tuy.truoc) tuy.truoc(T); },
    nut: async (bang, pt, x) => {
      if (pt === "GET") { if (chan && bang === "contacts") { chan = false; await tuy.giu.p; } return null; }
      if (tuy.nut) { const r = await tuy.nut(bang, pt, x, gui); if (r) return r; }
      if (bang === "settings" && pt === "PATCH") { Object.assign(pg.T.settings[0] || pg.T.settings, x); chan = !!tuy.giu; return tuy.cd === "504" ? { status: 504 } : { status: 200, json: { id: 1 } }; }
      if (bang === "product_costs" && pt === "POST") { x.forEach(r => pg.T.product_costs.push(Object.assign({ id: 900 + pg.T.product_costs.length }, r))); chan = !!tuy.giu; return tuy.cd === "504" ? { status: 504 } : { status: 201, json: x.map((r, i) => ({ id: i + 1 })) }; }
      if (!/^(orders|order_lines|order_line_costs|order_expenses|payments)$/.test(bang) || (pt !== "POST" && pt !== "PATCH")) return null;
      gui.push([bang, pt, x]);
      if (bang === "orders" && pt === "POST") { don = x; return { status: 201, json: { order_no: 999 } }; }
      if (bang === "order_lines") { dong = x; return { status: 201, json: x.map(r => ({ id: r.id })) }; }
      if (bang === "orders") { const hang = dong.reduce((s, r) => s + r.qty_ordered * r.unit_price, 0) - (don.discount_total || 0), bp = don.surcharge_bp !== undefined ? don.surcharge_bp : (pg.T.settings[0] || pg.T.settings).default_surcharge_bp;
        return { status: 200, json: { order_no: 999, grand_total: hang + Math.round(hang * bp / 10000) } }; }
      if (bang === "payments") return { status: 201, json: { status: "confirmed" } };
      return { status: 201, json: Array.isArray(x) ? x.map((r, i) => ({ id: i + 1 })) : { id: "mau-1" } };
    } });
  pg.gui = gui; pg.cua = b => gui.filter(g => g[0] === b && g[1] === "POST").map(g => g[2]); return pg;
}
const nhap = async (pg, sp = [SKU]) => { await sang(pg, "order"); await pg.click("#pick-customer"); await pg.click(`[data-pick="${KH}"]`); for (const s of sp) await pg.click(`[data-sku="${s}"]`); };
const luuXong = async pg => { await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); };
const doiGiaVon = async (pg, c) => { await caiDat(pg); await go(pg, `[data-scost="${SKU}"]`, String(c)); await pg.locator(`[data-scost="${SKU}"]`).locator('xpath=ancestor::*[contains(@class,"block")][1]').locator("button[data-sset]").first().click(); };
const lai = pg => soCua(pg, "#totals [data-profit-total]"), dauVon = pg => pg.locator("#order-lines .cost-head").first().innerText();
const BAI = {};

BAI.L2 = async browser => {
  for (const [w, h] of CO) for (const cd of ["504", "ghi được"]) await thu(`L2 ${w} ${cd}`, async () => {
    const pg = await moMay(browser, w, h, { cd }); await nhap(pg); ok(`L2 ${w}: lúc đầu giá vốn 60.000, lãi 40.000`, await lai(pg) === 40000, await lai(pg));
    await doiGiaVon(pg, 70000); await pg.waitForTimeout(700); await sang(pg, "order");
    ok(`L2 ${w} ${cd}: quay lại đơn thì giá vốn 70.000, lãi 30.000`, await lai(pg) === 30000 && /70\.000/.test(await dauVon(pg)), [await lai(pg), await dauVon(pg)]);
    await luuXong(pg); ok(`L2 ${w} ${cd}: không gửi giá vốn riêng của khách`, !pg.cua("order_line_costs").length, pg.cua("order_line_costs")); ok(`L2 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Lưu ngay khi lượt tải lại còn chờ: app chưa có số mới nhưng cũng không được ghi số cũ thành giá vốn riêng.
  await thu("L2 lưu lúc đang tải lại", async () => {
    const giu = khoa(), pg = await moMay(browser, 1440, 900, { cd: "504", giu }); await nhap(pg); await doiGiaVon(pg, 70000); await pg.waitForTimeout(300); await sang(pg, "order");
    await pg.click("#save-order"); await pg.waitForTimeout(200); giu.mo(); await pg.waitForSelector("#saved:not([hidden])"); ok("L2: lưu lúc đang tải lại, không gửi giá vốn riêng", !pg.cua("order_line_costs").length, pg.cua("order_line_costs")); await pg.close();
  });
  // Chủ tự sửa giá vốn, hoặc chỉ ghi chú: giữ đúng cái chủ gõ, vẫn gửi.
  await thu("L2 chủ tự sửa", async () => {
    const pg = await moMay(browser, 1440, 900, { cd: "504" }); await nhap(pg, [SKU, "SP02"]); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "65000"); await doiGiaVon(pg, 70000); await pg.waitForTimeout(700); await sang(pg, "order");
    ok("L2: giá vốn chủ tự sửa giữ nguyên 65.000", await hien(pg, '[data-cost="0"]') === "65.000", await hien(pg, '[data-cost="0"]')); await luuXong(pg); const v = pg.cua("order_line_costs")[0] || [];
    ok("L2: chỉ gửi dòng chủ tự sửa, đúng số chủ gõ", v.length === 1 && v[0].unit_cost === 65000, v); await pg.close();
  });
  await thu("L2 chỉ ghi chú", async () => {
    const pg = await moMay(browser, 1440, 900, { cd: "504" }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await pg.fill('[data-cnote="0"]', "Nguyên liệu mẫu"); await pg.keyboard.press("Tab"); await doiGiaVon(pg, 70000); await pg.waitForTimeout(700); await sang(pg, "order");
    ok("L2: chỉ ghi chú thì giá vốn theo số mới, ghi chú còn", await hien(pg, '[data-cost="0"]') === "70.000" && await hien(pg, '[data-cnote="0"]') === "Nguyên liệu mẫu"); await luuXong(pg); const v = pg.cua("order_line_costs")[0] || [];
    ok("L2: gửi ghi chú kèm giá vốn đang hiện", v.length === 1 && v[0].unit_cost === 70000 && v[0].note === "Nguyên liệu mẫu", v); await pg.close();
  });
  // Lượt tải về đúng lúc đang gõ trong đơn: ô đang gõ, con trỏ, chi phí đang gõ còn nguyên; giá vốn các dòng vẫn đổi.
  for (const o of ['[data-price="0"]', '[data-cost="0"]', '[data-qty="0"]', "#exp-amount", "#delivery-place"]) await thu("L2 đang gõ " + o, async () => {
    const giu = khoa(), pg = await moMay(browser, 1440, 900, { cd: "504", giu }); await nhap(pg, [SKU, "SP02"]); await pg.click('[data-ctoggle="0"]'); await doiGiaVon(pg, 70000); await pg.waitForTimeout(300); await sang(pg, "order");
    if (await pg.isHidden('[data-cost="0"]')) await pg.click('[data-ctoggle="0"]'); const chu = o === "#delivery-place" ? "Chỗ mẫu" : o === '[data-qty="0"]' ? "3" : "123456", thay = o === "#delivery-place" || o === '[data-qty="0"]' ? chu : "123.456";
    await pg.click(o); await pg.keyboard.press("Control+A"); await pg.keyboard.type(chu); giu.mo(); await pg.waitForTimeout(600);
    ok(`L2 đang gõ ${o}: chữ và con trỏ còn nguyên`, await hien(pg, o) === thay && await pg.evaluate(c => document.activeElement === document.querySelector(c), o), await hien(pg, o)); ok(`L2 đang gõ ${o}: giá vốn dòng đó theo số mới`, /70\.000/.test(await dauVon(pg)), await dauVon(pg));
    await pg.keyboard.press("Tab"); await pg.waitForTimeout(150); if (o === '[data-price="0"]') ok("L2: rời ô đang gõ thì giá mới vào đơn", (await pg.locator("#order-lines .line-amount b").first().innerText()).startsWith("123.456"));
    if (o === '[data-cost="0"]') ok("L2: rời ô đang gõ thì giá vốn chủ gõ vào đơn", /123\.456/.test(await dauVon(pg)), await dauVon(pg)); ok(`L2 đang gõ ${o}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Lưu bị từ chối trong khi số liệu đã đổi: đơn mở lại với số mới.
  await thu("L2 lưu bị từ chối", async () => {
    const giu = khoa(), cho = khoa(); let lan = 0; const pg = await moMay(browser, 1440, 900, { cd: "504", giu, nut: async (bang, pt) => { if (bang === "orders" && pt === "POST" && !lan++) { await cho.p; return { status: 400, json: { code: "P0001", message: "HH86_MAU", details: null, hint: null } }; } } });
    await nhap(pg); await doiGiaVon(pg, 70000); await pg.waitForTimeout(300); await sang(pg, "order"); await pg.click("#save-order"); await pg.waitForTimeout(150); giu.mo(); await pg.waitForTimeout(500); cho.mo(); await pg.waitForTimeout(400);
    ok("L2: lưu bị từ chối thì đơn mở lại với giá vốn mới", await lai(pg) === 30000 && await pg.isEnabled("#save-order"), await lai(pg)); await pg.close();
  });
};

(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch(), chon = process.env.HH86_MUC ? process.env.HH86_MUC.split(",") : Object.keys(BAI);
  try { for (const k of chon) { const [p0, f0] = [p, f]; await BAI[k](browser); console.log(`  ${k}: ${p - p0}/${p - p0 + f - f0}`); } } finally { await browser.close(); may.close(); }
  console.log(`Bộ thử trình duyệt Đơn đang nhập khi số liệu đổi: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})();
