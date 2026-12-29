// Bộ thử "Bấm đúp vào Lưu đơn khi số vừa đổi" (C07, 29/12/2026, Codex soát 59be613..4a5bedf, SAI TIỀN THU). App THẬT, máy chủ giả, dữ liệu giả.
// Lời báo "số đã đổi, bấm Lưu lần nữa" không được để cú thứ hai của một lần bấm đúp thành đồng ý.
// D1: mọi lý do dừng x mọi cách bấm hai lần (chuột, chạm cảm ứng, Enter, phím cách; cách nhau 50 đến 400 ms) -> 0 lệnh ghi, còn lời báo; bấm lại sau đó -> ghi đúng MỘT lần, đúng số.
// D2: nhấn từ lúc còn chờ rồi thả muộn; giữ phím Enter; bấm liên tục nhiều cú; nút trông khóa rồi tự sáng.
// D3: đơn cũ và đơn mới; đang gửi; 502, 503, 504; số liệu nền đổi trong lúc chờ. D4: số gõ tay giữ nguyên, không dừng thừa.
// Bấm bằng tọa độ (chuột, ngón tay) hoặc phím thật, không gọi click() của nút, không chờ nút sáng hộ.
// Chạy: node scripts/thu_trinh_duyet_bam_luu_hai_lan.cjs · một mục: HH86_MUC=D1 · trên bản khác: HH86_APP=<thư mục app>
const { chromium } = require("playwright");
const { taoMay, mo, today } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8893;
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them).slice(0, 500) : ""); } };
const thu = async (ten, viec) => { if (process.env.HH86_CA && !ten.includes(process.env.HH86_CA)) return; try { await viec(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).split("\n")[0]); } };
const nghi = ms => new Promise(r => setTimeout(r, ms));
const hien = (pg, o) => pg.$eval(o, e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(e));
const go = async (pg, o, c) => { await pg.click(o); await pg.keyboard.press("Control+A"); if (c) await pg.keyboard.type(c); else await pg.keyboard.press("Delete"); };
const CO = [[390, 844], [1440, 900]], KG = '[data-qty="0"]', GIA = '[data-price="0"]', TRA = "#paid-amount";

// tuy.cho(bang, pt): chờ rồi trả { status } thay cho máy chủ, hoặc null.
async function moDon(browser, w, h, tuy = {}) {
  const gui = []; let dong = [], don = {};
  const pg = await mo(browser, PORT, w, h, { truoc: T => { T.customers.forEach(c => { c.surcharge_bp = null; }); Object.assign(T.settings[0] || T.settings, { default_surcharge_bp: 0 }); T.group_prices.forEach(x => { if (x.sku === "SP01") x.price = 100000; }); },
    nut: async (bang, pt, x) => {
      if (bang === "settings" && pt === "PATCH") { if (tuy.giuCaiDat) await tuy.giuCaiDat; Object.assign(pg.T.settings[0] || pg.T.settings, x); return { status: 200, json: { id: 1 } }; }
      if (pt !== "POST" && pt !== "PATCH" || !/^(orders|order_lines|order_line_costs|order_expenses|payments)$/.test(bang)) return null;
      gui.push([bang, pt, x]); const r = tuy.cho && await tuy.cho(bang, pt); if (r) return r;
      if (bang === "orders" && pt === "POST") { don = x; await nghi(450);   // máy chủ thật cũng mất chừng này; trả lời tức thì thì cú thứ hai rơi vào tờ "Đã lưu"
        return { status: 201, json: { order_no: 999 } }; }
      if (bang === "order_lines") { dong = x; return { status: 201, json: x.map(y => ({ id: y.id })) }; }
      if (bang === "orders") { const g = dong.reduce((s, y) => s + y.qty_ordered * y.unit_price, 0) - (don.discount_total || 0); return { status: 200, json: { order_no: 999, grand_total: g + Math.round(g * (don.surcharge_bp ?? (pg.T.settings[0] || pg.T.settings).default_surcharge_bp) / 10000) } }; }
      return { status: 201, json: Array.isArray(x) ? x.map((y, i) => ({ id: i + 1 })) : { id: "mau-1", status: "confirmed" } };
    } });
  pg.gui = gui; pg.cua = b => gui.filter(g => g[0] === b && g[1] === "POST").map(g => g[2]); await nhap(pg, "c3", tuy.tra); return pg;
}
async function nhap(pg, kh, tra) {
  await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); await pg.click(`[data-pick="${kh}"]`); await pg.click('[data-sku="SP01"]');
  if (tra !== false) { await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]'); }
}
const giua = async (pg, o = "#save-order") => { const b = await pg.locator(o).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const loi = pg => pg.locator("#save-error").innerText(), xong = pg => pg.waitForSelector("#saved:not([hidden])", { timeout: 4000 });
const thuTien = pg => pg.cua("payments").map(x => x.amount).join();
// Một cú bấm. Phím thì trước đó con trỏ phải ở nút Lưu (Tab tới, như người dùng bàn phím).
const CU = {
  "chuột": async pg => { const [x, y] = pg.toa; await pg.mouse.move(x, y); await pg.mouse.down(); await nghi(15); await pg.mouse.up(); },
  "chuột nhấp đúp": async (pg, lan) => { const [x, y] = pg.toa; await pg.mouse.move(x, y); await pg.mouse.down({ clickCount: lan }); await pg.mouse.up({ clickCount: lan }); },
  "chạm": async pg => { const [x, y] = pg.toa; await pg.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await nghi(20); await pg.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); },
  "Enter": pg => pg.keyboard.press("Enter"), "phím cách": pg => pg.keyboard.press("Space"),
};
async function sanSang(pg, cu) {
  await pg.locator("#save-order").scrollIntoViewIfNeeded(); if (cu === "chạm") { pg.cdp = await pg.context().newCDPSession(pg); await pg.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 }); }
  if (cu === "Enter" || cu === "phím cách") { for (let i = 0; i < 60 && await pg.evaluate(() => document.activeElement.id) !== "save-order"; i++) await pg.keyboard.press("Tab"); }
  pg.toa = await giua(pg);
}
async function haiCu(pg, cu, cach) { await sanSang(pg, cu); await CU[cu](pg, 1); await nghi(cach); await CU[cu](pg, 2); await nghi(250); }

// Lý do dừng: [cách dựng, số thu đúng sau khi đồng ý, chữ phải có trong lời báo]. Đơn gốc: 1 kg x 100.000, Trả ngay tự điền 100.000.
const LY = {
  "số lượng": [pg => go(pg, KG, "3"), "300000", /100\.000.*300\.000/s],
  "đơn giá": [pg => go(pg, GIA, "120000"), "120000", /100\.000.*120\.000/s],
  "chiết khấu": [pg => go(pg, "#order-discount", "20000"), "80000", /100\.000.*80\.000/s],
  "thu thêm": [pg => go(pg, "#surcharge-rate", "10"), "110000", /100\.000.*110\.000/s],
  "ô trả ngay để trống": [async pg => { await go(pg, TRA, ""); }, "100000", /100\.000/],
  "ô giá khác số trong đơn": [async pg => { await pg.$eval(GIA, e => { e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "200000"); }); pg.giuO = true; }, "200000", /200\.000/],
};
const BAI = {};
BAI.D1 = async b => {
  for (const [w, h] of CO) for (const [ly, [dung, so, chu]] of Object.entries(LY)) for (const [cu, cach] of [["chuột", 50], ["chuột nhấp đúp", 100], ["chuột", 200], ["chuột", 400], ["chạm", 80], ["chạm", 300], ["Enter", 60], ["Enter", 350], ["phím cách", 150]]) {
    const phim = cu === "Enter" || cu === "phím cách"; if (phim && ly !== "ô trả ngay để trống") continue;   // tới nút bằng phím Tab thì đã rời ô: chỉ ca ô trống còn dừng (và ca thu thêm đổi do nền ở D3)
    const t = `D1 ${w} ${ly}, ${cu} hai lần cách ${cach} ms`; await thu(t, async () => {
      const pg = await moDon(b, w, h); await dung(pg); await haiCu(pg, cu, cach);
      ok(`${t}: 0 lệnh ghi`, !pg.gui.length, pg.gui.map(g => g[0])); ok(`${t}: lời báo còn đó, đúng số cũ và mới`, chu.test(await loi(pg)) && /Chưa lưu gì/.test(await loi(pg)), await loi(pg));
      if (!pg.gui.length) { await nghi(700); await CU[cu](pg, 1); await xong(pg); ok(`${t}: xác nhận sau đó thì một đơn, một khoản thu ${so}`, pg.cua("orders").length === 1 && thuTien(pg) === so, [pg.cua("orders").length, thuTien(pg)]); }
      ok(`${t}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); });
  }
  // Khoản chi phí đang gõ dở: cú hai không thành đồng ý; đồng ý thật thì một chi phí. Đồng ý chi phí mà số trả ngay cũng vừa đổi: bấm đúp nút đồng ý vẫn dừng.
  for (const [w, h] of CO) for (const [cu, cach] of [["chuột", 60], ["chuột", 400], ["chạm", 150]]) { const t = `D1 ${w} chi phí, ${cu} cách ${cach} ms`; await thu(t, async () => {
    const pg = await moDon(b, w, h); await go(pg, "#exp-amount", "12000"); await haiCu(pg, cu, cach); ok(`${t}: hỏi, 0 lệnh ghi`, !pg.gui.length && await pg.isVisible("#exp-ask"), pg.gui.map(g => g[0]));
    await nghi(700); pg.toa = await giua(pg, "#exp-ask-yes"); await CU[cu](pg, 1); await nghi(cach); await CU[cu](pg, 2); await xong(pg); ok(`${t}: đồng ý bấm đúp: một đơn, một chi phí, một khoản thu`, pg.cua("orders").length === 1 && pg.cua("order_expenses").map(x => x.amount).join() === "12000" && thuTien(pg) === "100000", pg.gui.map(g => g[0])); await pg.close(); }); }
  for (const [w, h] of CO) await thu(`D1 ${w} chi phí rồi số lại đổi`, async () => {
    const pg = await moDon(b, w, h), t = `D1 ${w} chi phí, số trả ngay đổi lúc đang hỏi`; await go(pg, "#exp-amount", "12000"); await sanSang(pg, "chuột"); await CU["chuột"](pg); await nghi(700);
    await pg.$eval(GIA, e => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "200000"); });
    pg.toa = await giua(pg, "#exp-ask-yes"); await CU["chuột"](pg); await nghi(80); pg.toa = await giua(pg); await CU["chuột"](pg); await nghi(300);
    ok(`${t}: bấm đúp nút đồng ý thì dừng, 0 lệnh ghi, khoản chi phí đã vào đơn một lần`, !pg.gui.length && /Chưa lưu gì/.test(await loi(pg)) && await pg.locator("#expense-list [data-exprm]").count() === 1, [pg.gui.map(g => g[0]), await loi(pg)]);
    await nghi(700); await CU["chuột"](pg); await xong(pg); ok(`${t}: xác nhận thì ghi một lần, thu 200.000`, pg.cua("orders").length === 1 && pg.cua("order_expenses").length === 1 && thuTien(pg) === "200000", [thuTien(pg)]); await pg.close(); });
};
BAI.D2 = async b => {
  for (const [w, h] of CO) await thu(`D2 ${w}`, async () => {
    const khoa = pg => pg.$eval("#save-order", e => [e.disabled, e.getAttribute("aria-disabled"), getComputedStyle(e).backgroundColor]), t = `D2 ${w}`;
    let pg = await moDon(b, w, h); await go(pg, KG, "3"); await sanSang(pg, "chuột"); const sang = await khoa(pg); await CU["chuột"](pg); await nghi(60); const cho = await khoa(pg); ok(`${t}: đang chờ thì nút nhìn khác hẳn`, sang[2] !== cho[2] && cho[1] === "true", [sang, cho]);
    await nghi(240); await pg.mouse.down(); await nghi(500); await pg.mouse.up(); await nghi(200); ok(`${t}: nhấn lúc còn chờ, thả sau khi hết giờ: không ghi`, !pg.gui.length, pg.gui.map(g => g[0]));
    await nghi(700); ok(`${t}: hết chờ thì nút tự sáng lại`, JSON.stringify(await khoa(pg)) === JSON.stringify(sang), await khoa(pg)); await CU["chuột"](pg); await xong(pg); ok(`${t}: rồi bấm là ghi một lần`, pg.cua("orders").length === 1 && thuTien(pg) === "300000", thuTien(pg)); await pg.close();
    pg = await moDon(b, w, h); await go(pg, KG, "3"); await sanSang(pg, "chuột"); for (let i = 0; i < 12; i++) { await CU["chuột"](pg); await nghi(120); } ok(`${t}: bấm liên tục 12 cú trong gần 2 giây: không ghi`, !pg.gui.length && /300\.000/.test(await loi(pg)), pg.gui.map(g => g[0]));
    await nghi(700); await CU["chuột"](pg); await xong(pg); ok(`${t}: ngừng tay rồi bấm lại thì ghi một lần`, pg.cua("orders").length === 1 && thuTien(pg) === "300000", thuTien(pg)); await pg.close();
    pg = await moDon(b, w, h); await go(pg, TRA, ""); await sanSang(pg, "Enter"); await pg.keyboard.down("Enter"); for (let i = 0; i < 30; i++) { await nghi(35); await pg.keyboard.down("Enter"); } await pg.keyboard.up("Enter"); await nghi(100); ok(`${t}: giữ phím Enter hơn 1 giây: không ghi`, !pg.gui.length && /100\.000/.test(await loi(pg)), pg.gui.map(g => g[0]));
    await nghi(700); await pg.keyboard.press("Enter"); await xong(pg); ok(`${t}: thả ra, bấm Enter lại thì ghi một lần`, pg.cua("orders").length === 1 && thuTien(pg) === "100000", thuTien(pg)); await pg.close(); });
};
BAI.D3 = async b => {
  for (const [w, h] of CO) {
    // Đơn A vừa báo; sang đơn B ngay. B không bị khóa theo A. B vừa báo thì giờ chờ của B đủ 600 ms, hẹn giờ của A không mở sớm.
    await thu(`D3 ${w} đơn cũ, đơn mới`, async () => {
      const t = `D3 ${w} đơn cũ, đơn mới`, pg = await moDon(b, w, h); await go(pg, KG, "3"); await sanSang(pg, "chuột"); await CU["chuột"](pg); const t0 = Date.now(); ok(`${t}: A dừng`, !pg.gui.length && /300\.000/.test(await loi(pg)));
      await pg.evaluate(() => { document.querySelector('.tab[data-screen="customers"]').click(); document.querySelector('#customer-list [data-id="c4"]').click(); }); await pg.waitForSelector('#sheet [data-order]'); await pg.evaluate(() => document.querySelector("#sheet [data-order]").click()); await pg.evaluate(() => document.querySelector('[data-sku="SP01"]').click());
      const khoaB = await pg.$eval("#save-order", e => [e.disabled, e.getAttribute("aria-disabled")]); ok(`${t}: đơn B không mang giờ chờ của đơn A`, khoaB[0] === false && khoaB[1] === null, [khoaB, Date.now() - t0]);
      await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]'); await go(pg, KG, "2"); await sanSang(pg, "chuột"); await CU["chuột"](pg); await nghi(420); await CU["chuột"](pg); await nghi(200); ok(`${t}: B vừa báo thì cú hai vẫn không ghi`, !pg.gui.length && /200\.000/.test(await loi(pg)), pg.gui.map(g => g[0]));
      await nghi(700); await CU["chuột"](pg); await xong(pg); ok(`${t}: ghi đúng đơn B, khách B, một lần`, pg.cua("orders").map(x => x.customer_id).join() === "c4" && thuTien(pg) === "200000", [pg.cua("orders"), thuTien(pg)]); await pg.close(); });
    // Hẹn giờ của A nổ đúng lúc B đang gửi: nút vẫn khóa, bấm thêm không ghi thêm.
    await thu(`D3 ${w} hẹn giờ cũ lúc đang gửi`, async () => {
      const t = `D3 ${w} hẹn giờ cũ lúc đang gửi`, pg = await moDon(b, w, h, { cho: async (bang, pt) => { if (bang === "orders" && pt === "POST") await nghi(1500); return null; } }); await go(pg, KG, "3"); await sanSang(pg, "chuột"); await CU["chuột"](pg);
      await pg.evaluate(() => { document.querySelector('.tab[data-screen="customers"]').click(); document.querySelector('#customer-list [data-id="c4"]').click(); }); await pg.waitForSelector('#sheet [data-order]'); await pg.evaluate(() => { document.querySelector("#sheet [data-order]").click(); }); await pg.evaluate(() => document.querySelector('[data-sku="SP01"]').click());
      await sanSang(pg, "chuột"); await CU["chuột"](pg); let mo = 0; const toa = pg.toa; for (let i = 0; i < 9; i++) { await nghi(110); if (!await pg.isDisabled("#save-order")) mo++; pg.toa = toa; await CU["chuột"](pg); }
      ok(`${t}: suốt lúc gửi nút khóa`, mo === 0, mo); await xong(pg); ok(`${t}: đúng một đơn`, pg.cua("orders").length === 1, pg.cua("orders").length); await pg.close(); });
    // Đồng ý rồi máy chủ trả 502, 503, 504: khóa như cũ, hết giờ chờ cũng không mở, bấm đúp không ghi thêm.
    for (const st of [502, 503, 504]) await thu(`D3 ${w} ${st}`, async () => {
      const t = `D3 ${w} đồng ý rồi ${st}`, pg = await moDon(b, w, h, { cho: async (bang, pt) => bang === "orders" && pt === "POST" ? { status: st } : null }); await go(pg, KG, "3"); await sanSang(pg, "chuột"); await CU["chuột"](pg); await nghi(750); await CU["chuột"](pg); await nghi(60); await CU["chuột"](pg); await nghi(900); await CU["chuột"](pg); await CU["chuột"](pg); await nghi(200);
      ok(`${t}: một lần gửi, nút khóa, không ghi thu`, pg.cua("orders").length === 1 && await pg.isDisabled("#save-order") && !pg.cua("payments").length, [pg.gui.map(g => g[0]), await loi(pg)]); await pg.close(); });
    // Số liệu nền: tỉ lệ thu thêm đổi 0 → 4,5% ngay trong lúc chờ. Đồng ý số cũ không phải đồng ý số mới: phải báo lại.
    for (const cu of ["chuột", "Enter", "phím cách"]) await thu(`D3 ${w} nền, ${cu}`, async () => {
      let nha; const t = `D3 ${w} số liệu nền đổi lúc đang chờ, ${cu}`, pg = await moDon(b, w, h, { giuCaiDat: new Promise(r => { nha = r; }) });
      await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="settings"]'); await pg.waitForSelector("#s-rate"); await pg.fill("#s-rate", "4.5"); await pg.fill("#s-alert", "80"); await pg.fill("#s-threshold", "2500000000"); await pg.click("#set-money button.primary"); await pg.click('.tab[data-screen="order"]');
      await go(pg, KG, "3"); await sanSang(pg, "chuột"); await CU["chuột"](pg); ok(`${t}: báo 100.000 thành 300.000`, !pg.gui.length && /100\.000.*300\.000/s.test(await loi(pg)), await loi(pg)); nha();
      await pg.waitForFunction(() => /313\.500/.test(document.getElementById("grand-total").innerText), null, { timeout: 5000 }); await nghi(700); await sanSang(pg, cu); await CU[cu](pg, 1); await nghi(120); await CU[cu](pg, 2); await nghi(200);
      ok(`${t}: báo lại 313.500, bấm đúp vẫn 0 lệnh ghi`, !pg.gui.length && /313\.500/.test(await loi(pg)) && /Chưa lưu gì/.test(await loi(pg)), [pg.gui.map(g => g[0]), await loi(pg)]);
      await nghi(700); await CU[cu](pg, 1); await xong(pg); ok(`${t}: xác nhận thì thu 313.500 một lần`, thuTien(pg) === "313500", thuTien(pg)); await pg.close(); });
    // Qua ngày: app báo ngày giao đã đổi cũng không để cú hai thành đồng ý.
    await thu(`D3 ${w} qua ngày`, async () => {
      const t = `D3 ${w} qua ngày`, pg = await moDon(b, w, h); await sanSang(pg, "chuột"); await pg.evaluate(() => { const D0 = Date, lech = 86400000; window.Date = class extends D0 { constructor(...a) { if (a.length) super(...a); else super(D0.now() + lech); } static now() { return D0.now() + lech; } }; });
      await CU["chuột"](pg); await nghi(90); await CU["chuột"](pg); await nghi(250); const l = await loi(pg); ok(`${t}: báo ngày giao đổi, 0 lệnh ghi`, !pg.gui.length && /ngày/i.test(l), [pg.gui.map(g => g[0]), l]); await pg.close(); });
  }
};
BAI.D4 = async b => {
  for (const [w, h] of CO) for (const cu of ["chuột", "chạm"]) await thu(`D4 ${w} ${cu}`, async () => {
    const t = `D4 ${w} ${cu}`; let pg = await moDon(b, w, h); await go(pg, TRA, "100000"); await go(pg, KG, "3"); await haiCu(pg, cu, 120); await xong(pg); ok(`${t}: trả ngay gõ tay 100.000, sửa 3 kg, bấm đúp: lưu thẳng, một đơn, thu 100.000`, pg.cua("orders").length === 1 && thuTien(pg) === "100000", [pg.cua("orders").length, thuTien(pg)]); await pg.close();
    pg = await moDon(b, w, h); await go(pg, TRA, "100000"); await pg.$eval(GIA, e => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "200000"); }); await haiCu(pg, cu, 120); ok(`${t}: dừng vì giá đổi thì số gõ tay còn nguyên`, !pg.gui.length && await hien(pg, TRA) === "100.000", [pg.gui.length, await hien(pg, TRA)]);
    await nghi(700); await CU[cu](pg, 1); await xong(pg); ok(`${t}: đồng ý thì thu đúng số gõ tay 100.000`, thuTien(pg) === "100000", thuTien(pg)); await pg.close();
    pg = await moDon(b, w, h, { tra: false }); await go(pg, KG, "3"); await haiCu(pg, cu, 60); await xong(pg); ok(`${t}: không có gì phải báo thì bấm đúp lưu ngay, một đơn`, pg.cua("orders").length === 1, pg.cua("orders").length); await pg.close(); });
};
(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  try { for (const [ten, bai] of Object.entries(BAI)) if (!process.env.HH86_MUC || process.env.HH86_MUC === ten) await bai(browser); } finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử trình duyệt Bấm Lưu hai lần: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
