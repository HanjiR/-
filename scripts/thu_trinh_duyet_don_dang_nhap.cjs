// Bộ thử "Đơn đang nhập khi số liệu nền đổi, và các lỗi Codex soát a073733..dbd7a88" (23/12/2026). App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// L1: khoản trả ngay gửi đi đúng số đang hiện; tổng đổi vì số liệu nền thì báo và chưa gửi.
// L2: giá vốn trong đơn đang nhập theo số mới, chỉ dòng chủ tự sửa mới gửi giá vốn riêng.
// G1, G2 (Codex dbd7a88..06f4f03): giá vốn chủ sửa, ghi chú so với số máy chủ VỪA ĐIỀN cho đúng dòng, không so với số app đang có.
// G3: số trả ngay gửi đi luôn bằng số đang hiện trong ô, kể cả khi thu thêm đổi đi đổi lại lúc con trỏ nằm trong ô.
// G4: sửa giá vốn về số ban đầu thì coi như chưa sửa; đổi khách thì ghi chú của khách cũ không đi theo.
// G6: tải lại số liệu không thay chữ, không làm mất vùng bôi đen của ô đang có con trỏ, ở mọi ô của màn Nhập đơn.
// G5: Chi phí tháng: rời màn lúc đang ghi thì lần ghi giữ nguyên mã, "chưa rõ" không thành "thử lại", không mất lời báo.
// H1 đến H7: bảy lỗi Codex soát 06f4f03..7b50231, mỗi mục đúng ca tái hiện của lỗi cùng số.
// R1: chỗ tự rà thấy, cùng gốc với lỗi 2 (màn Đối chiếu tuần, Nợ đầu kỳ giữ số đọc trước lần ghi về muộn).
// M8: lời báo của lần ghi ở Đối chiếu tuần, Cài đặt khi rời màn, đổi tuần, làm phần khác.
// N1: chốt tháng đọc lại số ngay trước lệnh chốt (Codex 7b50231..5c95a8b).
// N2: lời báo sau khi lưu đối chiếu theo dòng máy chủ vừa ghi.
// N3: Cài đặt lưu nhiều lệnh mà chỉ ghi được một phần.
// N4: danh sách khoản thu ở Đối chiếu tuần theo kịp tổng; đã lưu mà đọc lại hỏng thì vẫn báo đã lưu.
// N5: phản hồi giá vốn thiếu trường ghi chú.
// N6: chốt tháng, số vừa đổi mà tải lại hỏng thì vẫn nói chưa chốt.
// N7: Cài đặt ghi một phần, lệnh sau chưa rõ, tải lại cũng hỏng.
// N8: khoản thu hoàn tất muộn sau 504, tổng tiền tuần phải theo kịp danh sách.
// XT: xáo trộn ngẫu nhiên có hạt giống: đổi giá vốn, thu thêm, khách, ghi chú, trả ngay, phản hồi và lượt tải lại sớm hay muộn, 504, bấm Lưu.
//     Chạy lại một ca: HH86_MUC=XT HH86_HAT=<số>; số ca: HH86_CA=<số>.
// L3: đọc số liệu hỏng không xóa, không nối "thử lại" vào lời báo chưa rõ của lần ghi (Chi phí tháng, Đối chiếu tuần).
// L4: đối chiếu số dư chưa rõ thì khóa nút tới khi tải lại xong.
// L5: lần ghi khác xong thì nút Lưu đơn mở lại đúng trạng thái.
// L7: số tiền vượt mức số nguyên giữ đúng được thì báo tại ô, không tính, không gửi.
// L8: lời nhắc chi phí: 600 ms đầu nút đồng ý khóa thấy rõ rồi tự mở, không có lúc nào nút trông bấm được mà bấm không ăn.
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
// Giá vốn máy chủ tự điền cho dòng mới: giá vốn riêng của khách (T.rieng, mẫu) trước, rồi giá vốn sản phẩm mới nhất.
const dien = (T, cid, sku) => { const m = T.rieng && T.rieng[cid + ":" + sku], pc = T.product_costs.filter(x => x.sku === sku).pop(); return m ? { unit_cost: m[0], note: m[1] } : pc ? { unit_cost: pc.cost, note: null } : {}; };
async function moMay(browser, w, h, tuy = {}) {
  const gui = []; let chan = false, dong = [], don = null, von = [];
  const pg = await mo(browser, PORT, w, h, { role: tuy.role, auth: tuy.auth, truoc: T => {
      Object.assign(T.settings[0] || T.settings, { default_surcharge_bp: tuy.bp === undefined ? 0 : tuy.bp }); T.customers.forEach(c => { c.surcharge_bp = null; });
      T.group_prices.forEach(x => { if (x.sku === SKU) x.price = GIA; }); T.product_costs.forEach(x => { if (x.sku === SKU) x.cost = 60000; });
      if (tuy.truoc) tuy.truoc(T); },
    nut: async (bang, pt, x, q) => {
      if (pt === "GET" && bang === "order_line_costs" && q.get("order_line_id")) { if (tuy.docVon) { const r = await tuy.docVon(); if (r) return r; } return { status: 200, json: von.filter(r => q.get("order_line_id").includes(r.order_line_id)) }; }
      if (pt === "GET") { if (chan && bang === "contacts") { chan = false; await tuy.giu.p; } return null; }
      if (tuy.nut) { const r = await tuy.nut(bang, pt, x, gui); if (r) return r; }
      if (bang === "settings" && pt === "PATCH") { Object.assign(pg.T.settings[0] || pg.T.settings, x); chan = !!tuy.giu; return tuy.cd === "504" ? { status: 504 } : { status: 200, json: { id: 1 } }; }
      if (bang === "product_costs" && pt === "POST") { x.forEach(r => pg.T.product_costs.push(Object.assign({ id: 900 + pg.T.product_costs.length }, r))); chan = !!tuy.giu; return tuy.cd === "504" ? { status: 504 } : { status: 201, json: x.map((r, i) => ({ id: i + 1 })) }; }
      if (!/^(orders|order_lines|order_line_costs|order_expenses|payments)$/.test(bang) || (pt !== "POST" && pt !== "PATCH")) return null;
      gui.push([bang, pt, x]);
      if (bang === "orders" && pt === "POST") { don = x; return { status: 201, json: { order_no: 999 } }; }
      if (bang === "order_lines") { dong = x; von = x.map((r, i) => Object.assign({ id: i + 1, order_line_id: r.id }, dien(pg.T, don.customer_id, r.sku))).filter(r => r.unit_cost !== undefined); pg.von = von; if (tuy.sauDong) await tuy.sauDong(pg); return { status: 201, json: x.map(r => ({ id: r.id })) }; }
      if (bang === "orders") { const hang = dong.reduce((s, r) => s + r.qty_ordered * r.unit_price, 0) - (don.discount_total || 0), bp = don.surcharge_bp !== undefined ? don.surcharge_bp : (pg.T.settings[0] || pg.T.settings).default_surcharge_bp;
        return { status: 200, json: { order_no: 999, grand_total: hang + Math.round(hang * bp / 10000) } }; }
      if (bang === "order_line_costs") x.forEach(r => von.push(Object.assign({ id: von.length + 1 }, r)));
      if (bang === "payments") return { status: 201, json: { status: "confirmed" } };
      return { status: 201, json: Array.isArray(x) ? x.map((r, i) => ({ id: i + 1 })) : { id: "mau-1" } };
    } });
  pg.gui = gui; pg.cua = b => gui.filter(g => g[0] === b && g[1] === "POST").map(g => g[2]); return pg;
}
const nhap = async (pg, sp = [SKU]) => { await sang(pg, "order"); await pg.click("#pick-customer"); await pg.click(`[data-pick="${KH}"]`); for (const s of sp) await pg.click(`[data-sku="${s}"]`); };
const luuXong = async pg => { await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); };
const doiGiaVon = async (pg, c) => { await caiDat(pg); await go(pg, `[data-scost="${SKU}"]`, String(c)); await pg.locator(`[data-scost="${SKU}"]`).locator('xpath=ancestor::*[contains(@class,"block")][1]').locator("button[data-sset]").first().click(); };
const lai = pg => soCua(pg, "#totals [data-profit-total]"), dauVon = pg => pg.locator("#order-lines .cost-head").first().innerText();
const doiTiLe = async (pg, c) => { await caiDat(pg); await pg.fill("#s-rate", String(c)); await pg.fill("#s-alert", "80"); await pg.fill("#s-threshold", "2500000000"); await pg.click("#set-money button.primary"); };
// Tháng trước đã chốt (dữ liệu mẫu), để thử Mở lại tháng.
const T0 = today.slice(0, 7), THANG_TRUOC = new Date(Date.UTC(+T0.slice(0, 4), +T0.slice(5) - 2, 1)).toISOString().slice(0, 7);
const DA_CHOT = T => { T.month_closes = [{ id: "mc1", month: THANG_TRUOC + "-01", action: "close", reason: null, orders_count: 1, revenue: 1000000, cost: 500000, gross: 500000, order_expenses: 0, profit_after: 500000, general_expenses: 0, salary_total: 0, net: 500000, missing_cost_lines: 0, unapproved_orders: 0, created_at: THANG_TRUOC + "-28T02:00:00Z", created_by: "u" }]; };
const BAI = {};

BAI.L1 = async browser => {
  const traNgay = async pg => { await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]'); };
  const loi = pg => pg.locator("#save-error").innerText().catch(() => ""), thuTien = pg => pg.cua("payments").map(x => x.amount);
  // Đúng ca Codex: trả ngay 100.000, đổi thu thêm 4,5% (504), quay lại lúc còn tải, gõ chi phí 12.000, Lưu, tải xong rồi mới đồng ý.
  for (const [w, h] of CO) await thu(`L1 ${w} Codex`, async () => {
    const giu = khoa(), pg = await moMay(browser, w, h, { cd: "504", giu }); await nhap(pg); await traNgay(pg); ok(`L1 ${w}: ô trả ngay điền sẵn 100.000`, await hien(pg, "#paid-amount") === "100.000");
    await doiTiLe(pg, 4.5); await pg.waitForTimeout(300); await sang(pg, "order"); await go(pg, "#exp-amount", "12000"); await pg.click("#save-order"); await pg.waitForSelector("#exp-ask:not([hidden])"); giu.mo(); await pg.waitForTimeout(800);
    await pg.click("#exp-ask-yes"); await pg.waitForTimeout(500); const d = await loi(pg);
    ok(`L1 ${w}: tổng đã đổi thì chưa gửi gì, báo từ 100.000 thành 104.500`, !pg.gui.length && /4,5%/.test(d) && /100\.000/.test(d) && /104\.500/.test(d) && /Chưa lưu gì/.test(d), [pg.gui.length, d]);
    ok(`L1 ${w}: ô trả ngay và tổng hiện số mới, chi phí nằm trong đơn một lần`, await hien(pg, "#paid-amount") === "104.500" && await soCua(pg, "#grand-total") === 104500 && await pg.locator("#expense-list [data-exprm]").count() === 1);
    await luuXong(pg); ok(`L1 ${w}: xem lại rồi lưu thì ghi thu đúng số đang hiện`, thuTien(pg).join() === "104500" && pg.cua("order_expenses").length === 1 && pg.cua("orders").length === 1, [thuTien(pg), pg.cua("order_expenses")]); ok(`L1 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Lưu xong trước khi số liệu mới về: màn hiện 100.000 thì ghi thu đúng 100.000, báo lệch tổng.
  for (const [w, h] of CO) await thu(`L1 ${w} lưu trước khi tải xong`, async () => {
    const giu = khoa(), pg = await moMay(browser, w, h, { cd: "504", giu }); await nhap(pg); await traNgay(pg); await doiTiLe(pg, 4.5); await pg.waitForTimeout(300); await sang(pg, "order"); const thay = so(await hien(pg, "#paid-amount"));
    await pg.click("#save-order"); await pg.waitForTimeout(500); giu.mo(); await pg.waitForSelector("#saved:not([hidden])"); ok(`L1 ${w}: ghi thu đúng số đang hiện (100.000), không phải tổng máy chủ`, thay === 100000 && thuTien(pg).join() === "100000", [thay, thuTien(pg)]);
    ok(`L1 ${w}: có cảnh báo lệch tổng`, /104\.500.*khác số trên màn hình.*100\.000/.test((await pg.locator("#saved").innerText()).replace(/\s+/g, " ")), await pg.locator("#saved").innerText()); await pg.close();
  });
  // Khách đưa đúng số gõ tay: không đổi theo tổng.
  await thu("L1 gõ tay", async () => {
    const pg = await moMay(browser, 1440, 900, { cd: "504" }); await nhap(pg); await traNgay(pg); await go(pg, "#paid-amount", "90000"); await doiTiLe(pg, 4.5); await pg.waitForTimeout(700); await sang(pg, "order"); await pg.click("#save-order"); await pg.waitForTimeout(200);
    ok("L1 gõ tay: vẫn báo tổng đổi trước", !pg.gui.length && /104\.500/.test(await loi(pg))); await luuXong(pg); ok("L1 gõ tay: ghi thu đúng số gõ tay", thuTien(pg).join() === "90000", thuTien(pg)); await pg.close();
  });
  // Con trỏ còn nằm trong ô trả ngay (ô không tự vẽ lại) lúc tổng đổi.
  await thu("L1 con trỏ trong ô trả ngay", async () => {
    const giu = khoa(), pg = await moMay(browser, 1440, 900, { cd: "504", giu }); await nhap(pg); await traNgay(pg); await doiTiLe(pg, 4.5); await pg.waitForTimeout(300); await sang(pg, "order"); await pg.click("#paid-amount"); giu.mo(); await pg.waitForTimeout(600);
    await pg.click("#save-order"); await pg.waitForTimeout(300); ok("L1 con trỏ trong ô: chưa gửi, ô hiện số mới", !pg.gui.length && await hien(pg, "#paid-amount") === "104.500", [pg.gui.length, await hien(pg, "#paid-amount")]); await luuXong(pg); ok("L1 con trỏ trong ô: ghi đúng số đang hiện", thuTien(pg).join() === "104500", thuTien(pg)); await pg.close();
  });
  // Không hỏi thừa: đơn trống lúc đổi; tự sửa tỉ lệ; đổi khách; tỉ lệ không đổi.
  await thu("L1 không hỏi thừa", async () => {
    let pg = await moMay(browser, 1440, 900, {}); await sang(pg, "order"); await doiTiLe(pg, 4.5); await pg.waitForTimeout(600); await nhap(pg); await luuXong(pg); ok("L1: đơn chưa có hàng lúc đổi thì lưu thẳng", pg.cua("orders").length === 1); await pg.close();
    pg = await moMay(browser, 1440, 900, {}); await nhap(pg); await go(pg, "#surcharge-rate", "3"); await doiTiLe(pg, 4.5); await pg.waitForTimeout(600); await sang(pg, "order"); await luuXong(pg); ok("L1: đơn tự đặt tỉ lệ thì lưu thẳng, giữ tỉ lệ đó", pg.cua("orders")[0].surcharge_bp === 300, pg.cua("orders")[0]); await pg.close();
    pg = await moMay(browser, 1440, 900, { truoc: T => { T.customers.find(c => c.id === "c4").surcharge_bp = 200; } }); await nhap(pg); await pg.click("#pick-customer"); await pg.click('[data-pick="c4"]'); await luuXong(pg); ok("L1: đổi khách có tỉ lệ khác thì lưu thẳng", pg.cua("orders").length === 1); await pg.close();
    pg = await moMay(browser, 1440, 900, {}); await nhap(pg); await traNgay(pg); await doiGiaVon(pg, 70000); await pg.waitForTimeout(600); await sang(pg, "order"); await luuXong(pg); ok("L1: chỉ đổi giá vốn thì lưu thẳng, trả ngay 100.000", thuTien(pg).join() === "100000"); await pg.close();
  });
};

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
    ok(`L2 đang gõ ${o}: chữ và con trỏ còn nguyên`, await hien(pg, o) === thay && await pg.evaluate(c => document.activeElement === document.querySelector(c), o), await hien(pg, o)); ok(`L2 đang gõ ${o}: giá vốn dòng đó theo số mới (đang gõ chính ô giá vốn thì theo số đang gõ)`, (o === '[data-cost="0"]' ? /123\.456/ : /70\.000/).test(await dauVon(pg)), await dauVon(pg));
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

BAI.L3 = async browser => {
  const HONG = { status: 503, json: { message: "upstream" } }, chu = async (pg, o) => (await pg.locator(o).innerText()).replace(/\s+/g, " ");
  // Mở lại tháng đã chốt: 504. Hai lượt đọc số liệu (một lượt chậm từ trước, một lượt sau khi ghi) cùng hỏng, về theo cả hai thứ tự.
  for (const [w, h] of CO) for (const dao of [false, true]) await thu(`L3 ${w} mở lại tháng ${dao}`, async () => {
    const g1 = khoa(), g2 = khoa(); let lan = 0, ghi = false;
    const pg = await moMay(browser, w, h, { truoc: DA_CHOT,
      nut: async (bang, pt) => { if (bang === "month_closes" && pt === "POST") { ghi = true; return { status: 504 }; } if (bang === "hh86_so_lieu_thang") { await (lan++ ? g2 : g1).p; return HONG; } return null; } });
    await sang(pg, "report"); await pg.click('[data-go="monthly"]'); await pg.waitForSelector("#mx-reason"); await pg.fill("#mx-reason", "Lý do mẫu"); await pg.click("[data-mx-reopen]"); await pg.click("[data-mx-reopen]"); await pg.waitForTimeout(800);
    const xem = async khi => { const d = await chu(pg, "#monthly-body"); ok(`L3 ${w} ${dao} ${khi}: còn lời báo chưa rõ, không có chữ thử lại`, ghi && /Chưa rõ đã ghi hay chưa/.test(d) && !/thử lại/i.test(d), d.slice(0, 500)); };
    await xem("trước khi đọc hỏng"); const [a, b] = dao ? [g2, g1] : [g1, g2]; a.mo(); await pg.waitForTimeout(3500); await xem("một lượt hỏng"); b.mo(); await pg.waitForTimeout(3500); await xem("hai lượt hỏng");
    ok(`L3 ${w} ${dao}: vẫn báo không tải được số liệu, đúng một lần`, ((await chu(pg, "#monthly-body")).match(/Không tải được số liệu tháng/g) || []).length === 1); ok(`L3 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Đối chiếu tuần: lưu 504 rồi đọc lại số tuần cũng hỏng.
  for (const [w, h] of CO) await thu(`L3 ${w} đối chiếu tuần`, async () => {
    let ghi = false; const pg = await moMay(browser, w, h, { nut: async (bang, pt) => { if (bang === "cash_checks" && pt === "POST") { ghi = true; return { status: 504 }; } return bang === "hh86_tien_tuan" && ghi ? HONG : null; } });
    await sang(pg, "report"); await pg.click('[data-go="recon"]'); await pg.fill("#rc-transfer", "1000"); await pg.fill("#rc-cash", "0"); await pg.fill("#rc-note", "Lệch mẫu"); await pg.click("#rc-save"); await pg.waitForTimeout(4500); const d = await chu(pg, "#rc-cash-body");
    ok(`L3 ${w} đối chiếu tuần: còn lời báo chưa rõ, có báo đọc hỏng, không có chữ thử lại`, ghi && /Chưa rõ đã ghi hay chưa/.test(d) && /Chưa tính được/.test(d) && !/thử lại/i.test(d), d); await pg.close();
  });
  // Không có lần ghi nào: đọc hỏng vẫn báo như cũ, kèm "thử lại"; mở lại được thì hết báo.
  await thu("L3 chỉ đọc hỏng", async () => {
    let hong = true; const pg = await moMay(browser, 1440, 900, { nut: async bang => bang === "hh86_so_lieu_thang" ? hong ? HONG : { status: 200, json: {} } : null }); await sang(pg, "report"); await pg.click('[data-go="monthly"]'); await pg.waitForTimeout(3500);
    ok("L3: chỉ đọc hỏng thì vẫn bảo thử lại", /Không tải được số liệu tháng.*thử lại/i.test(await chu(pg, "#monthly-body")), await chu(pg, "#monthly-body")); hong = false; await sang(pg, "report"); await pg.click('[data-go="monthly"]'); await pg.waitForTimeout(500); ok("L3: đọc lại được thì hết báo", !/Không tải được/.test(await chu(pg, "#monthly-body"))); await pg.close();
  });
};

BAI.L4 = async browser => {
  for (const [w, h] of CO) for (const kieu of ["khớp", "lệch"]) await thu(`L4 ${w} ${kieu}`, async () => {
    const giu = khoa(); let ghi = 0, cho = false; const pg = await moMay(browser, w, h, { nut: async (bang, pt, x) => { if (bang === "balance_checks" && pt === "POST") { ghi++; cho = true;
      pg.T.balance_checks.unshift(Object.assign({ id: "bc" + ghi, balance_app: 500000, created_at: new Date().toISOString(), created_by: "u" }, x)); return { status: 504 }; } return null; } });
    await pg.route("https://mock.supabase.co/rest/v1/contacts**", async rt => { if (cho && rt.request().method() === "GET") { cho = false; await giu.p; } return rt.fallback(); });
    await sang(pg, "customers"); await pg.click('li.card[data-id="c1"]'); const nut = kieu === "khớp" ? "#sheet [data-bok]" : "#sheet [data-bsave]";
    if (kieu === "lệch") { await pg.click("#sheet [data-bbad]"); await pg.fill("#sheet .bcheck-note", "Lệch mẫu"); } await pg.click(nut); await pg.waitForTimeout(400);
    const bao = (await pg.locator("#sheet .bcheck").innerText()).replace(/\s+/g, " "); ok(`L4 ${w} ${kieu}: báo chưa rõ ngay, nút đang khóa`, /Chưa rõ/.test(bao) && await pg.isDisabled(nut), bao);
    await pg.click(nut, { force: true }).catch(() => null); await pg.waitForTimeout(200); ok(`L4 ${w} ${kieu}: bấm lần nữa khi còn tải thì không ghi thêm`, ghi === 1, ghi);
    giu.mo(); await pg.waitForTimeout(700); ok(`L4 ${w} ${kieu}: tải xong thì nút mở lại, lời báo còn`, await pg.isEnabled(nut) && /Chưa rõ/.test(await pg.locator("#sheet .bcheck").innerText()) && ghi === 1); ok(`L4 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};

BAI.L5 = async browser => {
  for (const [w, h] of CO) for (const kieu of ["504", "bị từ chối", "ghi được"]) await thu(`L5 ${w} ${kieu}`, async () => {
    const giu = khoa(), cham = khoa(); let cho = false; const pg = await moMay(browser, w, h, { nut: async (bang, pt) => { if (bang === "contacts" && pt === "POST") { if (kieu !== "504") await cham.p; else cho = true;
      return kieu === "504" ? { status: 504 } : kieu === "bị từ chối" ? { status: 400, json: { code: "P0001", message: "HH86_MAU", details: null, hint: null } } : null; } return null; } });
    await pg.route("https://mock.supabase.co/rest/v1/orders**", async rt => { if (cho && rt.request().method() === "GET") { cho = false; await giu.p; } return rt.fallback(); });
    await nhap(pg); await sang(pg, "today"); await pg.locator("#today-list [data-remind]").first().click(); await pg.waitForTimeout(250); await sang(pg, "order"); await pg.waitForTimeout(100); giu.mo(); cham.mo(); await pg.waitForTimeout(800);
    ok(`L5 ${w} ${kieu}: xong lần nhắc thì nút Lưu đơn mở lại, không phải sửa ô nào`, await pg.isEnabled("#save-order")); await luuXong(pg); ok(`L5 ${w} ${kieu}: lưu được đơn`, pg.cua("orders").length === 1); await pg.close();
  });
  await thu("L5 đơn trống", async () => { const pg = await moMay(browser, 1440, 900, {}); await sang(pg, "order"); await sang(pg, "today"); await pg.locator("#today-list [data-remind]").first().click(); await pg.waitForTimeout(500); await sang(pg, "order"); ok("L5: đơn trống thì nút Lưu vẫn khóa", await pg.isDisabled("#save-order")); await pg.close(); });
};

BAI.L7 = async browser => {
  const LON = "9007199254740993", CHAM = "9.007.199.254.740.993", dan = (pg, o, c) => pg.evaluate(([x, y]) => { const e = document.querySelector(x); e.focus(); e.select(); document.execCommand("insertText", false, y); }, [o, c]);
  const bao = (pg, o) => pg.$eval(o, e => { const n = e.nextElementSibling; return n && n.hasAttribute("data-money-err") ? n.textContent : ""; });
  for (const [w, h] of CO) await thu(`L7 ${w} nhập đơn`, async () => {
    const pg = await moMay(browser, w, h, {}); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]'); await pg.selectOption("#shipping-payer", "shop");
    for (const o of ["#exp-amount", '[data-price="0"]', '[data-cost="0"]', "#order-discount", "#paid-amount", "#shipping-cost"]) { const l0 = await lai(pg), cu = await hien(pg, o); await dan(pg, o, LON); await pg.waitForTimeout(100);
      ok(`L7 ${w} ${o}: giữ nguyên số đã dán, báo quá lớn, không tính vào lãi`, await hien(pg, o) === CHAM && /quá lớn/.test(await bao(pg, o)) && await lai(pg) === l0, [await hien(pg, o), await bao(pg, o), await lai(pg)]);
      await pg.click("#save-order"); await pg.waitForTimeout(150); ok(`L7 ${w} ${o}: bấm Lưu thì không hỏi, không gửi gì`, !pg.gui.length && await pg.isHidden("#exp-ask")); await dan(pg, o, cu.replace(/\./g, "") || "0"); if (!cu) await pg.fill(o, ""); await pg.keyboard.press("Tab"); await pg.waitForTimeout(100); }
    await dan(pg, "#exp-amount", LON); await pg.keyboard.press("End"); await pg.keyboard.press("Backspace"); ok(`L7 ${w}: xóa bớt một chữ số thì chấm lại, hết báo`, await hien(pg, "#exp-amount") === "900.719.925.474.099" && await bao(pg, "#exp-amount") === "", await hien(pg, "#exp-amount"));
    await dan(pg, "#exp-amount", "9007199254740991"); ok(`L7 ${w}: số lớn nhất còn đúng thì vẫn nhận`, await bao(pg, "#exp-amount") === "" && await pg.$eval("#exp-amount", e => e.value) === "9007199254740991"); ok(`L7 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("L7 khách trả", async () => {
    const pg = await moMay(browser, 1440, 900, {}); await sang(pg, "customers"); await pg.click('li.card[data-id="c1"]'); await pg.click('#sheet [data-pay="c1"]'); await dan(pg, "#pay-amount", LON); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForTimeout(300);
    ok("L7 ô Khách đã trả: báo quá lớn, không gửi", /quá lớn/.test(await bao(pg, "#pay-amount")) && !pg.cua("payments").length, [await bao(pg, "#pay-amount"), pg.cua("payments")]); await pg.close();
  });
};

BAI.L8 = async browser => {
  for (const [w, h] of CO) await thu(`L8 ${w}`, async () => {
    const pg = await moMay(browser, w, h, {}); await nhap(pg); await pg.fill("#exp-amount", "12000");
    // Bấm bằng chuột theo tọa độ: một lần lúc vừa hỏi, một lần ngay khi nút mở (không chờ thêm).
    const nut = "#exp-ask-yes"; await pg.click("#save-order"); await pg.waitForTimeout(60); const mau = () => pg.$eval(nut, e => [e.disabled, getComputedStyle(e).backgroundColor]), [k0, m0] = await mau();
    const b = await pg.locator(nut).boundingBox(), bam = () => pg.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await bam(); await pg.waitForTimeout(80);
    ok(`L8 ${w}: ngay sau khi hỏi thì nút đang khóa, bấm không gửi gì`, k0 === true && !pg.gui.length, [k0, pg.gui.length]); await pg.waitForFunction(s => !document.querySelector(s).disabled, nut, { timeout: 1500 }); const [, m1] = await mau();
    ok(`L8 ${w}: nút khóa nhìn khác hẳn nút mở`, m0 !== m1, [m0, m1]); await bam(); await pg.waitForSelector("#saved:not([hidden])"); ok(`L8 ${w}: nút vừa mở là bấm được ngay: một đơn, một chi phí 12.000`, pg.cua("orders").length === 1 && pg.cua("order_expenses").map(x => x.amount).join() === "12000", pg.cua("order_expenses")); await pg.close();
  });
  await thu("L8 hỏi lại", async () => {   // quay lại rồi hỏi lại: lại khóa đủ thời gian, đồng hồ lần trước không mở sớm
    const pg = await moMay(browser, 1440, 900, {}); await nhap(pg); await pg.fill("#exp-amount", "12000"); await pg.click("#save-order"); await pg.waitForTimeout(400); await pg.click("#exp-ask-no"); await pg.click("#save-order"); await pg.waitForTimeout(300);
    ok("L8 hỏi lại: nút vẫn đang khóa", await pg.isDisabled("#exp-ask-yes")); await pg.waitForTimeout(500); ok("L8 hỏi lại: rồi tự mở", await pg.isEnabled("#exp-ask-yes")); await pg.close();
  });
};

const vonLuu = pg => { const r = pg.von.filter(x => x.order_line_id === pg.cua("order_lines")[0][0].id).pop(); return r && [r.unit_cost, r.note]; };   // giá vốn cuối cùng của dòng đầu trên máy chủ giả
BAI.G1 = async browser => {
  for (const [w, h] of CO) await thu(`G1 ${w}`, async () => {   // đúng ca Codex: chỉ sửa ghi chú, đổi giá vốn 70.000 (504), lưu trước khi tải lại xong
    const giu = khoa(), pg = await moMay(browser, w, h, { cd: "504", giu }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cnote="0"]', "Nguyên liệu mẫu"); await doiGiaVon(pg, 70000); await pg.waitForTimeout(300); await sang(pg, "order");
    await pg.click("#save-order"); await pg.waitForTimeout(500); giu.mo(); await pg.waitForSelector("#saved:not([hidden])"); ok(`G1 ${w}: ghi chú được lưu với giá vốn máy chủ điền 70.000`, String(vonLuu(pg)) === "70000,Nguyên liệu mẫu", vonLuu(pg)); ok(`G1 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("G1 đọc lại hỏng", async () => {
    for (const [ten, r] of [["504", { status: 504 }], ["403", { status: 403, json: { code: "42501", message: "permission denied", details: null, hint: null } }], ["sai kiểu", { status: 200, json: null }]]) {
      const pg = await moMay(browser, 1440, 900, { docVon: () => r.json === null ? { status: 200, json: { a: 1 } } : r }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "65000"); await pg.click("#save-order"); await pg.waitForSelector("#save-error:not([hidden])", { timeout: 20000 }); const d = await pg.locator("#save-error").innerText();
      ok(`G1 đọc lại hỏng ${ten}: dừng ở bước giá vốn, đơn chưa xác nhận, nói rõ đã ghi gì`, !pg.cua("order_line_costs").length && !pg.gui.some(g => g[1] === "PATCH") && /Đã ghi: tạo đơn; dòng đơn/.test(d) && /Chưa ghi được bước "giá vốn": không đọc lại được giá vốn/.test(d) && !/thử lại|Chưa rõ/i.test(d) && await pg.isDisabled("#save-order"), d); await pg.close(); }
  });
  await thu("G1 không sửa gì", async () => { let doc = 0; const pg = await moMay(browser, 1440, 900, { docVon: () => { doc++; return null; } }); await nhap(pg); await luuXong(pg); ok("G1: không sửa giá vốn thì không đọc thêm, không ghi thêm", !doc && !pg.cua("order_line_costs").length, doc); await pg.close(); });
};
BAI.G2 = async browser => {
  for (const [w, h] of CO) for (const chu of [false, true]) await thu(`G2 ${w} ${chu}`, async () => {   // đúng ca Codex: chủ sửa 65.000, máy chủ điền 60.000, trong lúc chờ giá vốn mặc định thành 65.000 và app tải được số mới
    // Lần ghi cài đặt trước đó còn treo: phản hồi về lúc đơn vừa thêm dòng nên app tải lại đúng giữa hai bước lưu.
    const cho = khoa(), pg = await moMay(browser, w, h, { sauDong: async pg => { pg.T.product_costs.push({ id: 990, sku: SKU, cost: 65000, effective_from: today }); cho.mo(); await pg.waitForTimeout(900); },
      nut: async (bang, pt) => { if (bang === "settings" && pt === "PATCH") { await cho.p; return { status: 200, json: { id: 1 } }; } return null; } });
    await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "65000"); if (chu) await go(pg, '[data-cnote="0"]', "Ghi chú mẫu"); await doiTiLe(pg, 0); await pg.waitForTimeout(100); await sang(pg, "order"); await pg.click("#save-order");
    await pg.waitForSelector("#saved:not([hidden])"); ok(`G2 ${w} ${chu}: giá vốn chủ sửa 65.000 được ghi`, String(vonLuu(pg)) === "65000," + (chu ? "Ghi chú mẫu" : ""), vonLuu(pg)); await pg.close();
  });
};

// Khách có giá vốn riêng: ghi vào lịch sử đơn mẫu như máy chủ thật (app tự nhớ từ đó) và vào T.rieng cho máy chủ giả tự điền.
const datRieng = (T, cid, von, note) => { const o = T.orders.find(x => x.customer_id === cid), id = "rieng" + cid;
  T.order_lines.push({ id, order_id: o.id, sku: SKU, unit: "kg", qty_ordered: 1, unit_price: GIA, line_amount: GIA, removed_at: null, price_source: "group", created_at: today + "T01:00:00Z" });
  T.order_line_costs.push({ id: 1e6 + Number(cid.slice(1)), order_line_id: id, sku: SKU, unit_cost: von, source: "owner", kind: "change", note, created_at: today + "T01:00:00Z", created_by: "u", adjustment_id: null }); (T.rieng = T.rieng || {})[cid + ":" + SKU] = [von, note]; };
BAI.G4 = async browser => {
  const HAI = { truoc: T => { datRieng(T, KH, 60000, "Nguyên liệu A"); datRieng(T, "c4", 83000, "Nguyên liệu B"); } }, doiKhach = async (pg, id) => { await pg.click("#pick-customer"); await pg.click(`[data-pick="${id}"]`); }, o1 = '[data-cost="0"]', o2 = '[data-cnote="0"]';
  const mo1 = async (w, h, tuy) => { const pg = await moMay(browser, w, h, tuy || HAI); await nhap(pg); await pg.click('[data-ctoggle="0"]'); return pg; };
  for (const [w, h] of CO) await thu(`G4 ${w}`, async () => {   // đúng ca Codex: 60.000 → 65.000 → 60.000, đổi sang khách B
    const pg = await mo1(w, h); ok(`G4 ${w}: giá vốn riêng của khách A`, await hien(pg, o1) === "60.000" && await hien(pg, o2) === "Nguyên liệu A", [await hien(pg, o1), await hien(pg, o2)]);
    await go(pg, o1, "65000"); await go(pg, o1, "60000"); await doiKhach(pg, "c4"); ok(`G4 ${w}: sang khách B thì giá vốn và ghi chú của B`, await hien(pg, o1) === "83.000" && await hien(pg, o2) === "Nguyên liệu B", [await hien(pg, o1), await hien(pg, o2)]);
    await luuXong(pg); ok(`G4 ${w}: máy chủ giữ giá vốn của B, không ghi thêm`, String(vonLuu(pg)) === "83000,Nguyên liệu B" && !pg.cua("order_line_costs").length, vonLuu(pg)); ok(`G4 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("G4 sửa thật", async () => {
    const pg = await mo1(1440, 900); await go(pg, o1, "65000"); await go(pg, o2, "Ghi chú cho A"); await doiKhach(pg, "c4"); ok("G4: giá vốn chủ sửa thật đi theo dòng hàng, ghi chú của A thì không", await hien(pg, o1) === "65.000" && await hien(pg, o2) === "Nguyên liệu B", [await hien(pg, o1), await hien(pg, o2)]);
    await luuXong(pg); ok("G4: ghi 65.000 cho B, không mang ghi chú của A", String(vonLuu(pg)) === "65000,Nguyên liệu B", vonLuu(pg)); await pg.close();
  });
  await thu("G4 ghi chú", async () => {
    let pg = await mo1(1440, 900); await go(pg, o2, "Ghi chú cho A"); await doiKhach(pg, "c4"); ok("G4: chỉ ghi chú, đổi khách thì theo khách mới", await hien(pg, o2) === "Nguyên liệu B"); await luuXong(pg); ok("G4: không ghi thêm gì cho B", !pg.cua("order_line_costs").length); await pg.close();
    pg = await mo1(1440, 900); await go(pg, o2, "Ghi chú cho A"); await doiKhach(pg, KH); ok("G4: chọn lại đúng khách đó thì ghi chú còn", await hien(pg, o2) === "Ghi chú cho A"); await go(pg, o2, "Nguyên liệu A"); await luuXong(pg); ok("G4: ghi chú sửa về như cũ thì không ghi thêm", !pg.cua("order_line_costs").length); await pg.close();
    pg = await moMay(browser, 1440, 900, HAI); await sang(pg, "order"); await pg.click(`[data-sku="${SKU}"]`); await pg.click('[data-ctoggle="0"]'); await go(pg, o2, "Ghi trước khi chọn khách"); await doiKhach(pg, KH); await luuXong(pg); ok("G4: ghi chú gõ trước khi chọn khách thì giữ, kèm giá vốn riêng của khách", String(vonLuu(pg)) === "60000,Ghi trước khi chọn khách", vonLuu(pg)); await pg.close();
  });
};
BAI.G6 = async browser => {
  const O = [['[data-cost="0"]', 0, 1], ['[data-cnote="0"]', 2, 5], ['[data-price="0"]', 1, 3], ["#paid-amount", 0, 1], ["#order-discount", 0, 1], ["#shipping-cost", 0, 2], ["#delivery-place", 1, 4], ["#exp-amount", 1, 3], ["#exp-note", 0, 3]];
  for (const [w, h] of CO) for (const [o, a, b] of O) await thu(`G6 ${w} ${o}`, async () => {
    const giu = khoa(), pg = await moMay(browser, w, h, { cd: "504", giu, truoc: T => { T.rieng = {}; } }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cnote="0"]', "Ghi chú mẫu"); await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]');
    await pg.selectOption("#shipping-payer", "shop"); await pg.fill("#shipping-cost", "25000"); await pg.fill("#order-discount", "5000"); await doiGiaVon(pg, 70000); await pg.waitForTimeout(300); await sang(pg, "order"); await pg.fill("#exp-amount", "12000"); await pg.fill("#exp-note", "Xăng xe");
    await pg.evaluate(([o, a, b]) => { const e = document.querySelector(o); e.focus(); e.setSelectionRange(a, b, "backward"); }, [o, a, b]); const cu = await hien(pg, o); giu.mo(); await pg.waitForTimeout(700);
    const s = await pg.evaluate(o => { const e = document.querySelector(o); return [document.activeElement === e, e.selectionStart, e.selectionEnd]; }, o); ok(`G6 ${w} ${o}: chữ và vùng chọn còn nguyên`, cu !== "" && await hien(pg, o) === cu && s.join() === `true,${a},${b}`, [cu, await hien(pg, o), s]);
    ok(`G6 ${w} ${o}: giá vốn trong đơn đã theo số mới`, /70\.000/.test(await dauVon(pg)), await dauVon(pg));
    if (o === '[data-cost="0"]') { await pg.keyboard.type("8"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(150); ok(`G6 ${w}: gõ 8 thay chữ số đang bôi đen thì ra 80.000`, await hien(pg, o) === "80.000" && /80\.000/.test(await dauVon(pg)), await hien(pg, o)); }
    ok(`G6 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("G6 rời ô không sửa", async () => {
    const giu = khoa(), pg = await moMay(browser, 1440, 900, { cd: "504", giu }); await nhap(pg); await doiGiaVon(pg, 70000); await pg.waitForTimeout(300); await sang(pg, "order"); await pg.click('[data-ctoggle="0"]'); await pg.click('[data-cost="0"]'); giu.mo(); await pg.waitForTimeout(600);
    await pg.keyboard.press("Tab"); await pg.waitForTimeout(100); ok("G6: rời ô không sửa gì thì ô hiện số mới 70.000", await hien(pg, '[data-cost="0"]') === "70.000", await hien(pg, '[data-cost="0"]')); await luuXong(pg); ok("G6: và không tính là chủ tự sửa", !pg.cua("order_line_costs").length); await pg.close();
  });
};
const chuLate = pg => pg.evaluate(() => { const e = document.getElementById("late"); return e.hidden ? "" : e.innerText.replace(/\s+/g, " "); }), chuThang = async pg => (await pg.locator("#monthly-body").innerText()).replace(/\s+/g, " ");
const LOAI_CHI = T => { T.expense_categories = [{ id: 1, name: "Điện nước", scope: "month", note_required: false, is_active: true, sort_order: 1 }]; T.monthly_expenses = []; };
BAI.G5 = async browser => {
  const denThang = async pg => { await sang(pg, "report"); await pg.click('[data-go="monthly"]'); await pg.waitForSelector("#mx-amount"); };
  // Máy chủ giả có nhớ mã lần ghi: gửi lại cùng mã thì HH86_REQ_ID_DONE. kieu: cách lần ghi đầu trả lời.
  const mo5 = async (w, h, kieu, cho) => { const gui = []; const pg = await moMay(browser, w, h, { truoc: LOAI_CHI, nut: async (bang, pt, x, g) => {
      if (bang !== "monthly_expenses" || pt !== "POST") return null; gui.push(x); const cu = pg.T.monthly_expenses.find(r => r.req_id === x.req_id); if (cu) return { status: 409, json: { code: "P0001", message: "HH86_REQ_ID_DONE", details: null, hint: null } };
      if (gui.length === 1) await cho.p; if (gui.length === 1 && kieu === "từ chối") return { status: 400, json: { code: "42501", message: "permission denied", details: null, hint: null } };
      pg.T.monthly_expenses.push(Object.assign({ id: "mx" + gui.length, created_at: new Date().toISOString(), created_by: "u" }, x)); return gui.length === 1 && kieu !== "ghi được" ? { status: Number(kieu) || 599 } : { status: 201, json: { id: "mx" + gui.length } }; } });
    if (kieu === "mất mạng") await pg.route("https://mock.supabase.co/rest/v1/monthly_expenses**", async rt => { if (rt.request().method() !== "POST" || gui.length) return rt.fallback(); const x = rt.request().postDataJSON(); gui.push(x); await cho.p; pg.T.monthly_expenses.push(Object.assign({ id: "mx1", created_at: new Date().toISOString(), created_by: "u" }, x)); return rt.abort("failed"); });
    // đọc lại dòng theo mã (sau HH86_REQ_ID_DONE) trả đúng một đối tượng
    await pg.route("https://mock.supabase.co/rest/v1/monthly_expenses?*req_id=eq.*", rt => rt.request().method() === "GET" ? rt.fulfill({ json: { id: "mx1" } }) : rt.fallback()); pg.mx = gui; return pg; };
  const them = async pg => { await denThang(pg); await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-amount", "500000"); await pg.click("[data-mx-add]"); await pg.waitForTimeout(150); };
  for (const [w, h] of CO) for (const kieu of ["502", "503", "504", "mất mạng"]) for (const quay of [true, false]) await thu(`G5 ${w} ${kieu} ${quay}`, async () => {
    const cho = khoa(), pg = await mo5(w, h, kieu, cho), R = `G5 ${w} ${kieu} ${quay ? "đã quay lại" : "còn ở màn khác"}`; await them(pg); await sang(pg, "customers"); await pg.waitForTimeout(100); if (quay) { await denThang(pg); ok(`${R}: ô thêm còn khóa với đúng số đang gửi`, await pg.isDisabled("#mx-amount") && await hien(pg, "#mx-amount") === "500.000"); }
    cho.mo(); await pg.waitForTimeout(kieu === "503" ? 4500 : 900); const late = await chuLate(pg);
    if (!quay) { ok(`${R}: thanh báo chưa rõ, nêu tháng, khoản, số tiền, không bảo thử lại`, /Chi phí tháng \d+\/\d{4}: Chưa rõ khoản Điện nước 500\.000/.test(late) && !/thử lại/i.test(late), late); await denThang(pg); await pg.waitForTimeout(300); }
    const d = await chuThang(pg); ok(`${R}: màn Chi phí tháng báo chưa rõ, ô thêm khóa, không bảo thử lại`, /Chưa rõ khoản Điện nước 500\.000/.test(d) && !/thử lại/i.test(d) && await pg.isDisabled("#mx-amount") && await pg.locator("[data-pend-resend]").count() === 1, d.slice(0, 500));
    await pg.click("[data-pend-resend]"); await pg.waitForTimeout(900); ok(`${R}: gửi lại đúng mã cũ, máy chủ vẫn chỉ một khoản, hết lời báo chưa rõ`, pg.mx.length === 2 && pg.mx[0].req_id === pg.mx[1].req_id && pg.T.monthly_expenses.length === 1 && /Đã thêm Điện nước/.test(await chuThang(pg)) && !/Chưa rõ/.test(await chuThang(pg) + await chuLate(pg)), [pg.mx.map(x => x.req_id), await chuLate(pg)]);
    ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  for (const kieu of ["ghi được", "từ chối"]) await thu("G5 " + kieu, async () => {
    const cho = khoa(), pg = await mo5(1440, 900, kieu, cho); await them(pg); await sang(pg, "customers"); cho.mo(); await pg.waitForTimeout(900); const late = await chuLate(pg);
    ok(`G5 ${kieu} lúc ở màn khác: thanh báo đúng kết quả`, kieu === "ghi được" ? /Đã thêm Điện nước: 500\.000/.test(late) : /Chưa thêm được khoản Điện nước 500\.000/.test(late), late); await denThang(pg); ok(`G5 ${kieu}: ô thêm mở, trống`, await pg.isEnabled("#mx-amount") && await hien(pg, "#mx-amount") === ""); await pg.close();
  });
  await thu("G5 đã thấy chưa rõ rồi mới rời", async () => {   // như bấm Đóng (quyết định 19/12/2026): ô mở, nhưng lời báo chưa rõ lên thanh
    const cho = khoa(), pg = await mo5(1440, 900, "504", cho); await them(pg); cho.mo(); await pg.waitForTimeout(700); ok("G5: đang ở màn thì chưa lên thanh", await chuLate(pg) === ""); await sang(pg, "customers"); ok("G5: rời đi thì lời chưa rõ lên thanh", /Chưa rõ khoản Điện nước 500\.000/.test(await chuLate(pg)), await chuLate(pg)); await denThang(pg); ok("G5: ô thêm mở, trống", await pg.isEnabled("#mx-amount") && await hien(pg, "#mx-amount") === ""); await pg.close();
  });
  await thu("G5 mở lại tháng", async () => {
    const cho = khoa(), pg = await moMay(browser, 1440, 900, { truoc: DA_CHOT, nut: async (bang, pt) => { if (bang === "month_closes" && pt === "POST") { await cho.p; return { status: 504 }; } return null; } }); await sang(pg, "report"); await pg.click('[data-go="monthly"]'); await pg.fill("#mx-reason", "Lý do mẫu"); await pg.click("[data-mx-reopen]"); await pg.click("[data-mx-reopen]"); await pg.waitForTimeout(100); await sang(pg, "customers"); cho.mo(); await pg.waitForTimeout(900);
    ok("G5 mở lại tháng 504 lúc ở màn khác: thanh báo chưa rõ", /Chi phí tháng \d+\/\d{4}: Mở lại tháng: Chưa rõ đã ghi hay chưa/.test(await chuLate(pg)), await chuLate(pg)); await pg.close();
  });
};
const loiLuu = pg => pg.locator("#save-error").innerText().catch(() => "");
BAI.G3 = async browser => {
  const traNgay = async pg => { await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]'); };
  for (const [w, h] of CO) for (const phim of [false, true]) await thu(`G3 ${w} ${phim}`, async () => {   // đúng ca Codex: 0% → 4,5% (thấy 104.500) → 0% trong lúc con trỏ ở ô trả ngay
    const giu = khoa(); let lan = 0; const pg = await moMay(browser, w, h, { cd: "504", nut: async (bang, pt, x) => { if (bang === "settings" && pt === "PATCH") { lan++; Object.assign(pg.T.settings[0] || pg.T.settings, x); return { status: lan === 1 ? 200 : 504, json: { id: 1 } }; } return null; } });
    await nhap(pg); await traNgay(pg); await doiTiLe(pg, 4.5); await pg.waitForTimeout(700); await sang(pg, "order"); ok(`G3 ${w}: thấy 104.500`, await hien(pg, "#paid-amount") === "104.500");
    let cho = true; await pg.route("https://mock.supabase.co/rest/v1/contacts**", async rt => { if (cho && lan === 2 && rt.request().method() === "GET") { cho = false; await giu.p; } return rt.fallback(); });
    await doiTiLe(pg, 0); await pg.waitForTimeout(300); await sang(pg, "order"); await pg.click("#paid-amount"); await pg.keyboard.press("Control+A"); giu.mo(); await pg.waitForTimeout(700);
    ok(`G3 ${w}: tải lại không thay chữ, không mất vùng chọn trong ô trả ngay`, await hien(pg, "#paid-amount") === "104.500" && await pg.$eval("#paid-amount", e => e.selectionEnd - e.selectionStart) === 7);
    const luu = () => phim ? pg.evaluate(() => document.getElementById("save-order").click()) : pg.click("#save-order"); await luu(); await pg.waitForTimeout(400); const d = await loiLuu(pg);
    ok(`G3 ${w} ${phim}: lần Lưu đầu chưa gửi gì, ô thành 100.000, có báo`, !pg.gui.length && await hien(pg, "#paid-amount") === "100.000" && /104\.500/.test(d) && /100\.000/.test(d) && /Chưa lưu gì/.test(d), [pg.gui.length, await hien(pg, "#paid-amount"), d]);
    await pg.waitForTimeout(700);   // C07 (29/12/2026): bấm lại trong 600 ms đầu là bấm đúp, app bỏ qua; người đọc lời báo xong mới bấm
    await luu(); await pg.waitForSelector("#saved:not([hidden])"); ok(`G3 ${w} ${phim}: xem lại rồi lưu thì ghi thu 100.000`, pg.cua("payments").map(x => x.amount).join() === "100000", pg.cua("payments")); ok(`G3 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("G3 xóa trống ô", async () => {   // ô trống mà gửi tổng đơn là gửi số không hiện trên màn
    const pg = await moMay(browser, 1440, 900, {}); await nhap(pg); await traNgay(pg); await pg.fill("#paid-amount", ""); await pg.click("#save-order"); await pg.waitForTimeout(300); ok("G3 ô trống: chưa gửi, điền lại 100.000 và báo", !pg.gui.length && await hien(pg, "#paid-amount") === "100.000" && /ô trống/.test(await loiLuu(pg)), await loiLuu(pg));
    await luuXong(pg); ok("G3 ô trống: lần sau ghi đúng số đang hiện", pg.cua("payments").map(x => x.amount).join() === "100000"); await pg.close();
  });
  await thu("G3 đổi rồi trả lại lúc ở màn khác", async () => {   // người dùng chưa hề thấy tỉ lệ giữa chừng thì không hỏi thừa
    const pg = await moMay(browser, 1440, 900, {}); await nhap(pg); await traNgay(pg); await doiTiLe(pg, 4.5); await pg.waitForTimeout(700); await sang(pg, "today"); await pg.locator("#today-list [data-remind]").first().click(); await pg.waitForTimeout(700); await doiTiLe(pg, 0); await pg.waitForTimeout(700);
    await sang(pg, "order"); await luuXong(pg); ok("G3: lưu thẳng, ghi 100.000", pg.cua("payments").map(x => x.amount).join() === "100000"); await pg.close();
  });
};

BAI.H1 = async browser => {
  const traNgay = async pg => { await pg.check("#paid-now"); await pg.click('#paid-method [data-pm="cash"]'); }, thu5 = pg => pg.cua("payments").map(x => x.amount).join();
  for (const [w, h] of CO) await thu(`H1 ${w}`, async () => {
    const pg = await moMay(browser, w, h, {}); await nhap(pg); await traNgay(pg); await pg.fill("#exp-amount", "12000"); await pg.click("#save-order"); await pg.waitForSelector("#exp-ask:not([hidden])"); await pg.fill("#paid-amount", ""); await pg.waitForTimeout(650); await pg.click("#exp-ask-yes"); await pg.waitForTimeout(500);
    const d = await loiLuu(pg); ok(`H1 ${w}: chưa gửi gì, báo ô trống, điền lại 100.000`, !pg.gui.length && /ô trống/.test(d) && /Chưa lưu gì/.test(d) && await hien(pg, "#paid-amount") === "100.000", [pg.gui.length, d]);
    ok(`H1 ${w}: khoản chi phí đã vào đơn đúng một lần`, await pg.locator("#expense-list [data-exprm]").count() === 1 && await hien(pg, "#exp-amount") === ""); await luuXong(pg); ok(`H1 ${w}: bấm Lưu lại thì ghi thu 100.000, một chi phí`, thu5(pg) === "100000" && pg.cua("order_expenses").length === 1); ok(`H1 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Mọi cách vẽ lại đơn sau khi xóa trống: ô vẫn trống, bấm Lưu mới báo.
  for (const [ten, lam] of [["Thêm chi phí", async pg => { await pg.fill("#exp-amount", "12000"); await pg.click("#exp-add"); }], ["tăng số lượng", pg => pg.click('[data-step="0"] >> nth=1')], ["sang màn khác", async pg => { await sang(pg, "today"); await sang(pg, "order"); }]]) await thu("H1 " + ten, async () => {
    const pg = await moMay(browser, 1440, 900, {}); await nhap(pg); await traNgay(pg); await pg.fill("#paid-amount", ""); await lam(pg); await pg.waitForTimeout(100); ok(`H1 ${ten}: ô trả ngay vẫn trống`, await hien(pg, "#paid-amount") === "", await hien(pg, "#paid-amount")); await pg.click("#save-order"); await pg.waitForTimeout(300);
    ok(`H1 ${ten}: bấm Lưu thì báo, chưa gửi`, !pg.gui.length && /ô trống/.test(await loiLuu(pg))); await pg.close();
  });
  await thu("H1 chữ sai", async () => { const pg = await moMay(browser, 1440, 900, {}); await nhap(pg); await traNgay(pg); await pg.fill("#exp-amount", "12000"); await pg.click("#save-order"); await pg.evaluate(() => { const e = document.getElementById("paid-amount"); e.focus(); e.select(); document.execCommand("insertText", false, "200000 VND"); }); await pg.waitForTimeout(650);
    if (await pg.isVisible("#exp-ask-yes")) await pg.click("#exp-ask-yes"); await pg.waitForTimeout(300); ok("H1 chữ sai: giữ nguyên chữ, báo tại ô, chưa gửi", !pg.gui.length && await hien(pg, "#paid-amount") === "200000 VND", [pg.gui.length, await hien(pg, "#paid-amount")]); await pg.close(); });
};
// Số liệu tháng do máy chủ giả tính: lãi các đơn 500.000 trừ chi phí tháng đang có trên máy chủ.
const soThang = T => { const g = T.monthly_expenses.reduce((s, x) => s + x.amount, 0); return { status: 200, json: { revenue: 1000000, cost: 500000, gross: 500000, order_expenses: 0, profit_after: 500000, general_expenses: g, salary_total: 0, net: 500000 - g, missing_cost_lines: 0, unapproved_orders: 0, missing_list: [], unapproved_list: [], orders_count: 1 } }; };
const moThang = async pg => { await sang(pg, "report"); await pg.click('[data-go="monthly"]'); await pg.waitForSelector("#mx-label"); }, laiThang = pg => pg.locator("#mx-figures [data-mx-net]").innerText({ timeout: 300 }).catch(() => "");
BAI.H2 = async browser => {
  // docHong: đọc số liệu hỏng từ sau lần ghi. Ghi chi phí xong lúc đang ở màn khác, quay lại mà đọc hỏng.
  const mo2 = async (w, h, tt) => { const pg = await moMay(browser, w, h, { truoc: LOAI_CHI, nut: async (bang, pt, x) => {
    if (bang === "hh86_so_lieu_thang") return tt.hong ? { status: 503, json: { message: "upstream" } } : soThang(pg.T);
    if (bang === "month_closes" && pt === "POST") { pg.chot = (pg.chot || 0) + 1; return { status: 201, json: { id: 1 } }; }
    if (bang === "monthly_expenses" && pt === "POST") { if (tt.cho) await tt.cho.p; pg.T.monthly_expenses.push(Object.assign({ id: "mx" + Date.now(), created_at: new Date().toISOString(), created_by: "u" }, x)); return tt.ma ? { status: tt.ma } : { status: 201, json: { id: "mx1" } }; } return null; } }); return pg; };
  const them = async pg => { await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-amount", "200000"); await pg.click("[data-mx-add]"); await pg.waitForTimeout(100); };
  for (const [w, h] of CO) for (const ma of [0, 504]) for (const roi of [true, false]) await thu(`H2 ${w} ${ma} ${roi}`, async () => {
    const tt = { cho: khoa(), ma }, R = `H2 ${w} ${ma ? "ghi chưa rõ" : "ghi được"}, ${roi ? "rời màn" : "ở lại"}`, pg = await mo2(w, h, tt); await moThang(pg); await pg.waitForSelector("[data-mx-close]:not([disabled])"); ok(`${R}: ban đầu lãi 500.000`, /^500\.000/.test(await laiThang(pg)), await laiThang(pg));
    await them(pg); if (roi) await sang(pg, "customers"); tt.hong = true; tt.cho.mo(); await pg.waitForTimeout(500); if (roi) await moThang(pg); await pg.waitForTimeout(3500); const d = await chuThang(pg);
    ok(`${R}: đọc hỏng thì không hiện số cũ, không có nút Chốt bấm được, có báo`, await laiThang(pg) === "" && await pg.locator("[data-mx-close]:not([disabled])").count() === 0 && /Không tải được số liệu tháng/.test(d), [await laiThang(pg), d.slice(-300)]);
    tt.hong = false; await moThang(pg); await pg.waitForSelector("[data-mx-close]:not([disabled])"); ok(`${R}: đọc lại được thì lãi 300.000, chốt được`, /^300\.000/.test(await laiThang(pg)), await laiThang(pg)); ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Lần ghi ở nơi khác (đơn đang lưu) xong trong lúc đang mở màn Chi phí tháng: số tự đọc lại; đọc hỏng thì không cho chốt theo số cũ.
  for (const hong of [false, true]) await thu("H2 lưu đơn xong muộn " + hong, async () => {
    const g = khoa(), tt = {}; let lan = 0; const pg = await moMay(browser, 1440, 900, { truoc: LOAI_CHI, sauDong: async () => { await g.p; }, nut: async bang => bang === "hh86_so_lieu_thang" ? (lan++, tt.hong ? { status: 503, json: { message: "upstream" } } : soThang(pg.T)) : null });
    await nhap(pg); await pg.click("#save-order"); await pg.waitForTimeout(150); await moThang(pg); await pg.waitForSelector("[data-mx-close]:not([disabled])"); await pg.click("[data-mx-close]"); ok("H2: đang hỏi bấm lần nữa để chốt", /Bấm lần nữa/.test(await pg.locator("[data-mx-close]").innerText()));
    const l0 = lan; pg.T.monthly_expenses.push({ id: "k", month: THANG_TRUOC + "-01", category_id: 1, amount: 100000, created_at: new Date().toISOString(), created_by: "u" }); tt.hong = hong; g.mo(); await pg.waitForTimeout(hong ? 4500 : 1200);
    if (hong) ok("H2 lưu đơn xong muộn, đọc hỏng: không chốt được theo số cũ", await laiThang(pg) === "" && await pg.locator("[data-mx-close]").count() === 0, await laiThang(pg));
    else ok("H2 lưu đơn xong muộn: đọc lại số 400.000, hỏi lại từ đầu", lan > l0 && /^400\.000/.test(await laiThang(pg)) && !/Bấm lần nữa/.test(await pg.locator("[data-mx-close]").innerText()), [lan, l0, await laiThang(pg)]); await pg.close();
  });
};
BAI.H6 = async browser => {
  // Thêm chi phí 504 (ô khóa), rồi Chốt tháng 504, rồi bấm Đóng ở thanh khóa: lời báo chưa rõ của lần Chốt phải còn.
  for (const [w, h] of CO) for (const hong of [false, true]) await thu(`H6 ${w} ${hong}`, async () => {
    let doc = false; const pg = await moMay(browser, w, h, { truoc: LOAI_CHI, nut: async (bang, pt) => { if (bang === "hh86_so_lieu_thang") return soThang(pg.T); if (doc && pt === "GET" && bang === "orders") return { status: 500 }; return pt === "POST" && (bang === "month_closes" || bang === "monthly_expenses") ? { status: 504 } : null; } }), R = `H6 ${w} ${hong ? "tải lại hỏng" : "tải lại được"}`;
    const chua = s => (s.match(/Chưa rõ đã ghi hay chưa/g) || []).length;
    await moThang(pg); await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-amount", "200000"); await pg.click("[data-mx-add]"); await pg.waitForSelector("[data-pend-close]"); await pg.waitForTimeout(500);
    await pg.click("[data-mx-close]"); await pg.click("[data-mx-close]"); await pg.waitForTimeout(700); ok(`${R}: Chốt tháng 504 thì báo chưa rõ`, chua(await pg.locator("#monthly-body [role=alert]").allInnerTexts().then(a => a.join(" "))) === 1);
    doc = hong; await pg.click("[data-pend-close]"); await pg.waitForTimeout(hong ? 4500 : 900); const d = (await pg.locator("#monthly-body [role=alert]").allInnerTexts()).join(" ");
    ok(`${R}: bấm Đóng ô thêm, lời báo chưa rõ của lần Chốt còn trên màn`, chua(d) >= 1 && await pg.locator("[data-pend-close]").count() === 0, d);
    await sang(pg, "customers"); ok(`${R}: rời màn thì lời báo đó lên thanh, nêu đúng việc Chốt tháng`, /Chốt tháng: Chưa rõ đã ghi hay chưa/.test(await chuLate(pg)), await chuLate(pg)); ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Chỉ có lần thêm chưa rõ: Đóng thì lời báo của nó hết như trước, có câu nhắc kiểm danh sách.
  await thu("H6 chỉ lần thêm", async () => { const pg = await moMay(browser, 1440, 900, { truoc: LOAI_CHI, nut: async (bang, pt) => bang === "hh86_so_lieu_thang" ? soThang(pg.T) : pt === "POST" && bang === "monthly_expenses" ? { status: 504 } : null });
    await moThang(pg); await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-amount", "200000"); await pg.click("[data-mx-add]"); await pg.waitForSelector("[data-pend-close]"); await pg.click("[data-pend-close]"); await pg.waitForTimeout(800); const d = await chuThang(pg);
    ok("H6 chỉ lần thêm: hết báo chưa rõ, có câu nhắc kiểm danh sách", !/Chưa rõ khoản/.test(d) && await pg.locator("#monthly-body .notice").count() === 1, d.slice(0, 300)); await pg.close(); });
};
// Đăng xuất khi lần ghi, hoặc lần tải lại sau khi ghi, chưa về. Trang chưa kịp tải lại (máy chủ đăng xuất chậm) thì phản hồi về không được vẽ vào màn đã xóa.
BAI.H7 = async browser => {
  const moDc = async pg => { await sang(pg, "report"); await pg.click('[data-go="recon"]'); await pg.fill("#rc-transfer", "1000"); await pg.fill("#rc-cash", "0"); await pg.fill("#rc-note", "Lệch mẫu"); };
  const hoSo = async pg => { await sang(pg, "customers"); await pg.click('li.card[data-id="c1"]'); };
  const VIEC = {
    "thêm chi phí tháng": ["monthly_expenses", async pg => { await moThang(pg); await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-amount", "200000"); await pg.click("[data-mx-add]"); }],
    "chốt tháng": ["month_closes", async pg => { await moThang(pg); await pg.waitForSelector("[data-mx-close]:not([disabled])"); await pg.click("[data-mx-close]"); await pg.click("[data-mx-close]"); }],
    "cài đặt tiền": ["settings", async pg => { await caiDat(pg); await pg.fill("#s-rate", "3"); await pg.fill("#s-alert", "80"); await pg.fill("#s-threshold", "2500000000"); await pg.click("#set-money button.primary"); }],
    "ẩn sản phẩm": ["products", async pg => { await caiDat(pg); await pg.locator(`[data-stoggle="${SKU}"]`).first().click(); }],
    "đối chiếu tuần": ["cash_checks", async pg => { await moDc(pg); await pg.click("#rc-save"); }],
    "lưu đơn": ["orders", async pg => { await nhap(pg); await pg.click("#save-order"); }],
    "khách trả": ["payments", async pg => { await hoSo(pg); await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); }],
    "nhắc khách": ["contacts", async pg => { await sang(pg, "today"); await pg.locator("#screen-today [data-remind]").first().click(); }],
    "nợ đầu kỳ": ["hh86_ghi_no_dau_ky", async pg => { await sang(pg, "report"); await pg.click('[data-go="opening"]'); await pg.selectOption("#od-cid", KH); await pg.fill("#od-amount", "300000"); const d = THANG_TRUOC + "-10"; await pg.fill("#od-arisen", d); await pg.fill("#od-due", d); await pg.selectOption("#od-src", { index: 1 }); await pg.fill("#od-ev", "Sổ mẫu"); await pg.click("[data-od-add]"); }],
  };
  const ca = []; for (const v of Object.keys(VIEC)) for (const giu of ["ghi", "tải lại"]) for (const ma of [201, 504]) if (!(v === "lưu đơn" && giu === "tải lại" && ma === 504)) ca.push([v, giu, ma]);   // tạo đơn 504 thì app không tải lại
  const mot = async ([v, giu, ma]) => thu(`H7 ${v}, ${giu}, ${ma}`, async () => {
    const [bg, lam] = VIEC[v], g = khoa(), kt = khoa(); let da = false, toi = false;
    const pg = await moMay(browser, 1440, 900, { truoc: LOAI_CHI, auth: async p2 => { if (/logout/.test(p2)) await kt.p; }, nut: async (bang, pt) => {
      if (bang === "hh86_so_lieu_thang" && !da) return soThang(pg.T);
      if (bang === bg && pt !== "GET") { da = true; if (giu === "ghi") { toi = true; await g.p; } if (bg === "orders" && ma !== 504) return null; return ma === 504 ? { status: 504 } : { status: 201, json: bg === "contacts" ? { id: "ct9", customer_id: "c1", contacted_at: new Date().toISOString(), created_by: "u", channel: "call", action: "reminded", task_group: "debt", response_code: null } : { id: "x1", sku: SKU, status: "confirmed", order_no: 999, repeat: false } }; }
      if (bang === "hh86_so_lieu_thang") { toi = true; await g.p; return soThang(pg.T); } return null; } });
    // giữ mọi lần đọc sau khi đã ghi
    await pg.route("https://mock.supabase.co/rest/v1/**", async rt => { if (da && giu === "tải lại" && rt.request().method() === "GET") { toi = true; await g.p; } return rt.fallback(); });
    await lam(pg); for (let i = 0; i < 60 && !toi; i++) await pg.waitForTimeout(50); ok(`H7 ${v}, giữ ${giu}, ${ma}: tới đúng chỗ giữ`, toi);
    const l0 = pg.loi.length; await pg.$eval("#logout", e => e.click()); await pg.waitForTimeout(150); g.mo(); await pg.waitForTimeout(700); ok(`H7 ${v}, giữ ${giu}, ${ma}: đăng xuất rồi phản hồi về, không lỗi trang`, pg.loi.length === 0 && l0 === 0, pg.loi);
    ok(`H7 ${v}, giữ ${giu}, ${ma}: không vẽ lại gì vào màn đã xóa`, await pg.$eval("#app-shell", e => e.hidden && !e.childElementCount)); kt.mo(); await pg.close();
  });
  await Promise.all([0, 1, 2, 3].map(async k => { for (let i = k; i < ca.length; i += 4) await mot(ca[i]); }));
};
BAI.H3 = async browser => {
  // Máy chủ trả 200 nhưng thiếu dòng giá vốn của sản phẩm có giá vốn: dừng ở bước giá vốn, không báo đã lưu.
  for (const [w, h] of CO) for (const o of ["cnote", "cost"]) await thu(`H3 ${w} ${o}`, async () => {
    const pg = await moMay(browser, w, h, { docVon: () => ({ status: 200, json: [] }) }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, `[data-${o}="0"]`, o === "cost" ? "65000" : "Ghi chú mẫu"); await pg.click("#save-order"); await pg.waitForTimeout(900); const d = await loiLuu(pg);
    ok(`H3 ${w} sửa ${o}, đọc về thiếu dòng: dừng ở bước giá vốn, đơn chưa xác nhận, có báo`, /Chưa ghi được bước "giá vốn": không đọc lại được giá vốn/.test(d) && !pg.cua("order_line_costs").length && !pg.gui.some(g => g[1] === "PATCH") && await pg.isHidden("#saved"), d); await pg.close();
  });
  // Sản phẩm chưa có giá vốn, chỉ gõ ghi chú: báo trước khi tạo đơn, không tự điền số; nhập giá vốn rồi thì lưu cả hai.
  for (const [w, h] of CO) await thu(`H3 ${w} chưa có giá vốn`, async () => {
    const pg = await moMay(browser, w, h, { truoc: T => { T.product_costs = T.product_costs.filter(x => x.sku !== SKU); } }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cnote="0"]', "Ghi chú mẫu"); await pg.click("#save-order"); await pg.waitForTimeout(500); const d = await loiLuu(pg);
    ok(`H3 ${w} chưa có giá vốn: báo cần giá vốn, chưa gửi gì, ô giá vốn vẫn trống, ghi chú còn`, !pg.gui.length && /cần nhập giá vốn/.test(d) && await hien(pg, '[data-cost="0"]') === "" && await hien(pg, '[data-cnote="0"]') === "Ghi chú mẫu", [pg.gui.length, d]);
    await go(pg, '[data-cost="0"]', "55000"); await luuXong(pg); ok(`H3 ${w}: nhập giá vốn rồi thì ghi cả giá vốn và ghi chú`, String(vonLuu(pg)) === "55000,Ghi chú mẫu", vonLuu(pg)); ok(`H3 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("H3 không ghi chú", async () => { const pg = await moMay(browser, 1440, 900, { truoc: T => { T.product_costs = T.product_costs.filter(x => x.sku !== SKU); } }); await nhap(pg); await luuXong(pg); ok("H3: chưa có giá vốn, không gõ ghi chú thì lưu bình thường", !pg.cua("order_line_costs").length); await pg.close(); });
};
BAI.H4 = async browser => {
  const doiNote = (T, n) => { T.rieng[KH + ":" + SKU][1] = n; T.order_line_costs.find(x => x.order_line_id === "rieng" + KH).note = n; };
  for (const [w, h] of CO) for (const n of ["Ghi chú mới", null]) await thu(`H4 ${w} ${n}`, async () => {   // app chưa biết ghi chú đã đổi trên máy chủ
    const pg = await moMay(browser, w, h, { truoc: T => datRieng(T, KH, 70000, "Ghi chú cũ") }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "65000"); doiNote(pg.T, n); await luuXong(pg);
    ok(`H4 ${w}: chỉ sửa giá vốn thì giữ ghi chú đang có trên máy chủ (${n})`, String(vonLuu(pg)) === "65000," + (n || ""), vonLuu(pg)); await pg.close();
  });
  for (const [w, h] of CO) await thu(`H4 ${w} tải lại`, async () => {
    const pg = await moMay(browser, w, h, { truoc: T => datRieng(T, KH, 70000, "Ghi chú cũ") }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "65000"); doiNote(pg.T, "Ghi chú mới"); await doiTiLe(pg, 0); await pg.waitForTimeout(700); await sang(pg, "order");
    ok(`H4 ${w}: tải lại thì ô ghi chú theo ghi chú mới, giá vốn chủ sửa còn nguyên`, await hien(pg, '[data-cnote="0"]') === "Ghi chú mới" && await hien(pg, '[data-cost="0"]') === "65.000", [await hien(pg, '[data-cnote="0"]'), await hien(pg, '[data-cost="0"]')]);
    await go(pg, '[data-cnote="0"]', "Ghi chú tự gõ"); doiNote(pg.T, "Ghi chú khác"); await luuXong(pg); ok(`H4 ${w}: đã tự gõ ghi chú thì ghi đúng chữ đã gõ`, String(vonLuu(pg)) === "65000,Ghi chú tự gõ", vonLuu(pg)); await pg.close();
  });
};
BAI.H5 = async browser => {
  const doiKhach = async (pg, id) => { await pg.click("#pick-customer"); await pg.click(`[data-pick="${id}"]`); await pg.waitForTimeout(100); };
  for (const [w, h] of CO) for (const [id, von] of [["c1", 70000], ["c2", 60000]]) await thu(`H5 ${w} ${id}`, async () => {   // c1 có giá vốn riêng 70.000, c2 theo giá vốn sản phẩm
    const pg = await moMay(browser, w, h, { truoc: T => datRieng(T, "c1", 70000, "Riêng mẫu") }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await pg.fill('[data-cost="0"]', ""); await pg.keyboard.press("Tab"); await pg.waitForTimeout(100); ok(`H5 ${w} ${id}: ô giá vốn đã trống, lãi N/A`, await hien(pg, '[data-cost="0"]') === "" && /N\/A/.test(await pg.locator("#totals").innerText())); await doiKhach(pg, id);
    ok(`H5 ${w}: xóa trống giá vốn rồi đổi khách ${id} thì lấy giá vốn của khách đó`, so(await hien(pg, '[data-cost="0"]')) === von && !/N\/A/.test(await pg.locator("#totals").innerText()) && Number.isFinite(await lai(pg)) && await lai(pg) > 0, [await hien(pg, '[data-cost="0"]'), await pg.locator("#totals").innerText()]);
    await luuXong(pg); ok(`H5 ${w}: không ghi thêm giá vốn riêng`, !pg.cua("order_line_costs").length, vonLuu(pg)); await pg.close();
  });
  await thu("H5 giá vốn đã sửa", async () => { const pg = await moMay(browser, 1440, 900, { truoc: T => datRieng(T, "c1", 70000, "Riêng mẫu") }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "65000"); await doiKhach(pg, "c1"); ok("H5: giá vốn chủ gõ số thì vẫn đi theo như trước", await hien(pg, '[data-cost="0"]') === "65.000", await hien(pg, '[data-cost="0"]')); await pg.close(); });
};
// R1 (tự rà cùng gốc với lỗi 2): khoản thu gửi từ hồ sơ khách, về muộn lúc đang mở màn Đối chiếu tuần hoặc Nợ đầu kỳ: số trên màn tự đọc lại, đang gõ dở không mất.
BAI.R1 = async browser => {
  const NO = { id: "nd1", customer_id: "c1", source_kind: "opening", goods_amount: 900000, arisen_on: THANG_TRUOC + "-01", due_on: THANG_TRUOC + "-20", evidence_source: "notebook", evidence_note: "Sổ mẫu", note: null, created_at: THANG_TRUOC + "-02T01:00:00Z", created_by: "u", voided_at: null, void_reason: null };
  const moR = async (w, h, tt) => { const pg = await moMay(browser, w, h, { truoc: T => { T.receivables = [NO]; T.receivable_balances.push({ id: "nd1", order_id: null, customer_id: "c1", source_kind: "opening", arisen_on: NO.arisen_on, due_on: NO.due_on, goods_due: 900000, surcharge_due: 0, total_outstanding: 900000, goods_paid: 0, surcharge_paid: 0, voided_at: null }); },
    nut: async (bang, pt) => {
      if (bang === "hh86_tien_tuan") return tt.hong ? { status: 503, json: { message: "upstream" } } : { status: 200, json: [{ pay_cash: tt.xong ? 250000 : 0 }] };
      if (bang === "payments" && pt === "POST") { await tt.g.p; tt.xong = true; Object.assign(pg.T.receivable_balances.find(x => x.id === "nd1"), { total_outstanding: 650000, goods_paid: 250000 }); return tt.ma ? { status: tt.ma } : { status: 201, json: { status: "confirmed" } }; } return null; } });
    await sang(pg, "customers"); await pg.click('li.card[data-id="c1"]'); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "250000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForTimeout(200); await pg.click("#pay-cancel"); await pg.waitForTimeout(100);
    if (!await pg.isHidden("#sheet")) await pg.evaluate(() => { document.getElementById("sheet").hidden = true; }); await sang(pg, "report"); return pg; };
  const tong = pg => pg.locator("#rc-sum-c").innerText({ timeout: 300 }).then(so).catch(() => null);
  for (const [w, h] of CO) for (const ma of [0, 504]) await thu(`R1 ${w} đối chiếu tuần ${ma}`, async () => {
    const tt = { g: khoa(), ma }, R = `R1 ${w} đối chiếu tuần, khoản thu về muộn ${ma || 201}`, pg = await moR(w, h, tt); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); ok(`${R}: ban đầu 0`, await tong(pg) === 0); await pg.fill("#rc-transfer", "0"); await pg.fill("#rc-cash", "250000"); await pg.fill("#rc-note", "đang gõ"); await pg.focus("#rc-note");
    tt.g.mo(); await pg.waitForTimeout(ma ? 2500 : 1200); ok(`${R}: số theo app là số mới 250.000`, await tong(pg) === 250000, await tong(pg)); ok(`${R}: đang gõ gì còn nguyên, con trỏ còn ở ghi chú, chênh lệch tính lại`, await hien(pg, "#rc-cash") === "250.000" && await hien(pg, "#rc-note") === "đang gõ" && await pg.evaluate(() => document.activeElement.id) === "rc-note" && !/250/.test(await pg.locator("#rc-diff").innerText()), [await hien(pg, "#rc-cash"), await pg.locator("#rc-diff").innerText()]); ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("R1 đối chiếu tuần đọc hỏng", async () => {
    const tt = { g: khoa() }, pg = await moR(1440, 900, tt); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); await pg.fill("#rc-cash", "250000"); tt.hong = true; tt.g.mo(); await pg.waitForTimeout(4500);
    ok("R1 đối chiếu tuần, đọc lại hỏng: không hiện số cũ, không lưu được theo số cũ, có báo", await tong(pg) === null && await pg.locator("#rc-save").count() === 0 && /Chưa tính được/.test(await pg.locator("#rc-cash-body").innerText())); tt.hong = false; await sang(pg, "report"); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); ok("R1: mở lại đọc được thì số đang gõ còn", await tong(pg) === 250000 && await hien(pg, "#rc-cash") === "250.000", await hien(pg, "#rc-cash")); await pg.close();
  });
  for (const [w, h] of CO) await thu(`R1 ${w} nợ đầu kỳ`, async () => {
    const tt = { g: khoa() }, R = `R1 ${w} nợ đầu kỳ`, pg = await moR(w, h, tt); await pg.click('[data-go="opening"]'); await pg.waitForSelector('[data-od-void="nd1"]'); await pg.fill("#od-amount", "123000"); await pg.fill("#od-note", "đang gõ"); tt.g.mo(); await pg.waitForTimeout(1500);
    ok(`${R}: khoản vừa có tiền trừ vào thì hiện còn nợ mới, hết nút Bỏ khoản`, await pg.locator('[data-od-void="nd1"]').count() === 0 && /650\.000/.test(await pg.locator("[data-od-out]").innerText()), await pg.locator('[data-od-row="nd1"]').innerText());
    ok(`${R}: ô đang gõ còn nguyên`, await hien(pg, "#od-amount") === "123.000" && await hien(pg, "#od-note") === "đang gõ"); ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};
// M8 (chủ: "Sửa luôn", 23/12/2026): Đối chiếu tuần và Cài đặt, lần ghi chưa rõ mà rời màn thì lời báo vẫn còn trên thanh, nêu đúng tuần, đúng phần.
BAI.M8 = async browser => {
  const nhan = pg => pg.locator("#rc-label").innerText(), dem = (s, r) => (s.match(new RegExp(r.source, "g")) || []).length, CHUA = /Chưa rõ đã ghi hay chưa/;
  const denDc = async pg => { await sang(pg, "report"); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); };
  const VIEC = {
    "đối chiếu tuần": ["cash_checks", async pg => { await denDc(pg); const n = await nhan(pg); await pg.fill("#rc-transfer", "1000"); await pg.fill("#rc-cash", "0"); await pg.fill("#rc-note", "Lệch mẫu"); await pg.click("#rc-save"); return n; }, /Đã lưu/],
    "Tiền và nhắc việc": ["settings", async pg => { await caiDat(pg); await pg.fill("#s-rate", "3"); await pg.fill("#s-alert", "80"); await pg.fill("#s-threshold", "2500000000"); await pg.click("#set-money button.primary"); return "Tiền và nhắc việc"; }, /Đã lưu/],
    "Giá vốn": ["product_costs", async pg => { await caiDat(pg); await go(pg, `[data-scost="${SKU}"]`, "65000"); await pg.click('[data-sset="costs"]'); return "Giá vốn"; }, /Đã lưu 1 giá vốn/],
    "Sản phẩm": ["products", async pg => { await caiDat(pg); await pg.click(`[data-stoggle="${SKU}"]`); return "Sản phẩm"; }, /Đã ẩn/],
  };
  const may8 = (w, h, bg, g, ma) => moMay(browser, w, h, { truoc: LOAI_CHI, nut: async (bang, pt) => { if (bang !== bg || pt === "GET") return null; if (g) await g.p; return ma === 201 ? { status: 201, json: { id: bg === "cash_checks" ? "22222222-2222-4222-8222-222222222222" : 1, sku: SKU } } : ma === 400 ? { status: 400, json: { code: "23514", message: "check", details: null, hint: null } } : { status: 504 }; } });
  for (const [w, h] of CO) for (const v of Object.keys(VIEC)) {
    const [bg, lam, XONG] = VIEC[v], R = `M8 ${w} ${v}`;
    // Rời màn trước khi máy chủ trả lời.
    for (const ma of [504, 201, 400]) await thu(`${R} ${ma} về muộn`, async () => {
      const g = khoa(), pg = await may8(w, h, bg, g, ma), ten = await lam(pg); await pg.waitForTimeout(150); await sang(pg, "customers"); g.mo(); await pg.waitForTimeout(900); const d = await chuLate(pg);
      ok(`${R}: rời màn rồi ${ma} về: thanh báo đúng kết quả, nêu đúng chỗ`, d.includes(ten) && (ma === 504 ? CHUA : ma === 201 ? XONG : /Chưa lưu được/).test(d) && (ma === 504 || !CHUA.test(d)) && !/Khách/.test(d), d);
      await sang(pg, "report"); await pg.click(`[data-go="${bg === "cash_checks" ? "recon" : "settings"}"]`); await pg.waitForTimeout(300); ok(`${R} ${ma}: quay lại màn thì lời báo còn trên thanh, không lặp ở màn`, (await chuLate(pg)) === d && !CHUA.test(await pg.locator(bg === "cash_checks" ? "#rc-cash-body" : "#settings-body").innerText())); ok(`${R} ${ma}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    });
    // Đã thấy lời báo tại màn rồi mới rời; và làm việc khác ngay tại màn.
    await thu(`${R} đã thấy rồi rời`, async () => {
      const pg = await may8(w, h, bg, null, 504), ten = await lam(pg); await pg.waitForTimeout(900); const o = bg === "cash_checks" ? "#rc-cash-body" : "#settings-body"; ok(`${R}: đang ở màn thì báo tại màn, chưa lên thanh`, dem(await pg.locator(o).innerText(), CHUA) === 1 && await chuLate(pg) === "", await chuLate(pg));
      await sang(pg, "customers"); const d = await chuLate(pg); ok(`${R}: rời màn thì lời chưa rõ lên thanh, đúng một dòng`, d.includes(ten) && dem(d, CHUA) === 1, d); await pg.close();
    });
  }
  await thu("M8 đổi tuần", async () => {   // như nhánh kho ad426fc: đổi tuần trong lúc chờ thì báo trên thanh, số đang nhập ở tuần đang mở còn nguyên
    for (const ma of [504, 201]) { const g = khoa(), pg = await may8(1440, 900, "cash_checks", g, ma), n = await VIEC["đối chiếu tuần"][1](pg); await pg.waitForTimeout(100); await pg.click("#rc-prev"); await pg.waitForSelector("#rc-form"); await pg.fill("#rc-transfer", "123456"); g.mo(); await pg.waitForTimeout(1200); const d = await chuLate(pg), m = await pg.locator("#rc-cash-body").innerText();
      ok(`M8 đổi tuần ${ma}: báo trên thanh, ghi rõ tuần đã lưu, tuần đang mở không có lời báo đó`, d.includes(n) && (ma === 504 ? CHUA : /Đã lưu/).test(d) && !/Đã lưu đối chiếu|Chưa rõ/.test(m) && await nhan(pg) !== n, [d, n]); ok(`M8 đổi tuần ${ma}: số đang nhập còn nguyên, lưu được`, await hien(pg, "#rc-transfer") === "123.456" && await pg.isEnabled("#rc-save"), await hien(pg, "#rc-transfer")); await pg.close(); }
    const pg = await may8(1440, 900, "cash_checks", null, 504), n = await VIEC["đối chiếu tuần"][1](pg); await pg.waitForTimeout(900); await pg.click("#rc-prev"); await pg.waitForTimeout(300); ok("M8: đã thấy chưa rõ rồi đổi tuần thì lời báo lên thanh", (await chuLate(pg)).includes(n) && CHUA.test(await chuLate(pg)), await chuLate(pg)); await pg.close();
  });
  await thu("M8 phần khác", async () => {   // Giá vốn chưa rõ, rồi lưu phần khác ngay tại màn: lời chưa rõ không được mất
    const pg = await may8(1440, 900, "product_costs", null, 504); await VIEC["Giá vốn"][1](pg); await pg.waitForTimeout(900); await pg.click(`[data-stoggle="${SKU}"]`); await pg.waitForTimeout(700); const d = await chuLate(pg); ok("M8: lưu phần khác thì lời chưa rõ của Giá vốn lên thanh", d.includes("Giá vốn") && CHUA.test(d), d); await pg.close();
  });
};
// N1 (Codex 7b50231..5c95a8b): máy chủ ghi xong khoản chi phí SAU khi app đã nhận 504 và đã đọc lại; hoặc số đổi từ máy khác. Bấm chốt thì đọc lại ngay trước.
BAI.N1 = async browser => {
  const mo3 = async (w, h, tt) => { const pg = await moMay(browser, w, h, { truoc: LOAI_CHI, nut: async (bang, pt, x) => {
    if (bang === "hh86_so_lieu_thang") { tt.doc = (tt.doc || 0) + 1; if (tt.giu) await tt.giu.p; return tt.hong ? { status: tt.hong, json: { message: "upstream" } } : soThang(pg.T); }
    if (bang === "month_closes" && pt === "POST") { pg.chot = (pg.chot || 0) + 1; if (tt.lot) pg.xong(); return { status: 201, json: { id: 1, net: soThang(pg.T).json.net } }; }
    if (bang === "monthly_expenses" && pt === "POST") { pg.xong = () => pg.T.monthly_expenses.push(Object.assign({ id: "mx" + Date.now(), created_at: new Date().toISOString(), created_by: "u" }, x)); return { status: 504 }; } return null; } }); await moThang(pg); await pg.waitForSelector("[data-mx-close]:not([disabled])"); return pg; };
  const them = async pg => { await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-amount", "200000"); await pg.click("[data-mx-add]"); await pg.waitForTimeout(700); await pg.waitForSelector("[data-mx-close]:not([disabled])"); };
  const chot = async pg => { await pg.click("[data-mx-close]"); await pg.waitForTimeout(100); await pg.click("[data-mx-close]"); };
  for (const [w, h] of CO) await thu(`N1 ${w}`, async () => {
    const tt = {}, R = `N1 ${w}`, pg = await mo3(w, h, tt); await them(pg); ok(`${R}: 504, đọc lại xong vẫn thấy lãi 500.000`, /^500\.000/.test(await laiThang(pg)), await laiThang(pg)); pg.xong();
    await chot(pg); await pg.waitForTimeout(700); let d = await chuThang(pg); ok(`${R}: máy chủ ghi xong sau đó: bấm chốt thì chưa chốt, báo số đổi, hiện số mới`, !pg.chot && /Chưa chốt: số liệu tháng vừa đổi, lãi\/lỗ thực từ 500\.000.* thành 300\.000/.test(d) && /^300\.000/.test(await laiThang(pg)), [pg.chot, d.slice(-260)]);
    ok(`${R}: hỏi lại từ đầu`, !/Bấm lần nữa/.test(await pg.locator("[data-mx-close]").innerText())); await chot(pg); await pg.waitForTimeout(700); d = await chuThang(pg); ok(`${R}: xem số mới rồi chốt thì gửi đúng một lệnh`, pg.chot === 1 && /Đã chốt/.test(d) && !/đúng lúc chốt/.test(d), [pg.chot, d.slice(-260)]); ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  for (const ma of [503, 504]) await thu(`N1 đọc hỏng ${ma}`, async () => { const tt = {}, pg = await mo3(1440, 900, tt); await pg.click("[data-mx-close]"); tt.hong = ma; await pg.click("[data-mx-close]"); await pg.waitForTimeout(3500); const d = await chuThang(pg); ok(`N1 đọc lại hỏng ${ma}: không gửi lệnh chốt, báo chưa chốt, không báo "chưa rõ đã ghi"`, !pg.chot && /Chưa chốt: không đọc lại được/.test(d) && !/Chưa rõ đã ghi/.test(d), [pg.chot, d.slice(-260)]); await pg.close(); });
  await thu("N1 rời màn", async () => { const tt = {}, pg = await mo3(390, 844, tt); await them(pg); pg.xong(); await pg.click("[data-mx-close]"); tt.giu = khoa(); await pg.click("[data-mx-close]"); await sang(pg, "customers"); tt.giu.mo(); await pg.waitForTimeout(800); const d = await chuLate(pg); ok("N1: rời màn lúc đang kiểm, số đã đổi: chưa chốt, báo trên thanh", !pg.chot && /Chốt tháng/i.test(d) && /Chưa chốt: số liệu tháng vừa đổi/.test(d), [pg.chot, d]); await pg.close(); });
  await thu("N1 lọt đúng lúc chốt", async () => { const tt = { lot: true }, pg = await mo3(1440, 900, tt); await them(pg); await chot(pg); await pg.waitForTimeout(700); const d = await chuThang(pg); ok("N1: số đổi đúng lúc lệnh chốt chạy: nói rõ số đã lưu khác số vừa xem", pg.chot === 1 && /Đã chốt .*đúng lúc chốt: lãi\/lỗ thực đã lưu là 300\.000.*vừa xem là 500\.000/.test(d), d.slice(-300)); await pg.close(); });
};
// N2 (Codex 7b50231..5c95a8b): khoản thu ghi xong SAU khi app đã đọc tiền tuần. Lời báo sau khi lưu đối chiếu phải theo dòng máy chủ vừa ghi.
BAI.N2 = async browser => {
  const COT = (x, thu) => ({ id: "33333333-3333-4333-8333-333333333333", week_start: x.week_start, transfer_actual: x.transfer_actual, cash_actual: x.cash_actual, pay_transfer_app: 0, pay_cash_app: thu, deposit_transfer_app: 0, deposit_cash_app: 0, refund_transfer_app: 0, refund_cash_app: 0, ship_transfer_app: 0, ship_cash_app: 0, supplier_transfer_app: 0, supplier_cash_app: 0 });
  const mo4 = async (w, h, tt) => { const pg = await moMay(browser, w, h, { nut: async (bang, pt, x) => {
    if (bang === "hh86_tien_tuan") return { status: 200, json: [{ pay_cash: tt.app || 0 }] };
    if (bang === "cash_checks" && pt === "POST") { if (tt.giu) await tt.giu.p; const r = COT(x, tt.that); if (tt.thieu) delete r[tt.thieu]; return { status: 201, json: r }; } return null; } }); await sang(pg, "report"); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); return pg; };
  const luu = async (pg, tien) => { await pg.fill("#rc-transfer", "0"); await pg.fill("#rc-cash", tien); await pg.fill("#rc-note", "Đã kiểm"); await pg.click("#rc-save"); }, chu = pg => pg.locator("#rc-cash-body").innerText();
  for (const [w, h] of CO) for (const roi of [false, true]) for (const [app, that, tien, mau, ten] of [[0, 250000, "0", /Đã lưu, nhưng tiền theo app vừa đổi.*tiền mặt.*lệch −250\.000/i, "app thấy khớp, máy chủ lệch 250.000"], [0, 250000, "250000", /Đã lưu, nhưng tiền theo app vừa đổi.*tiền mặt[^·]*khớp/i, "app thấy lệch, máy chủ khớp"], [250000, 250000, "250000", /Đã lưu: tiền tuần này khớp/, "khớp thật"], [250000, 250000, "0", /Đã lưu đối chiếu có lệch/, "lệch thật"]])
    await thu(`N2 ${w} ${ten} ${roi}`, async () => { const tt = { app, that, giu: roi ? khoa() : null }, pg = await mo4(w, h, tt); await luu(pg, tien); if (roi) { await sang(pg, "customers"); tt.giu.mo(); } await pg.waitForTimeout(700); const d = roi ? await chuLate(pg) : await chu(pg);
      ok(`N2 ${w} ${ten}, ${roi ? "đã rời màn" : "ở màn"}: báo theo số máy chủ ghi`, mau.test(d) && (/khớp thật/.test(ten) || !/tiền tuần này khớp/.test(d)), d.slice(-500)); ok(`N2 ${w} ${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); });
  for (const thieu of ["pay_cash_app", "ship_transfer_app", "supplier_cash_app", "cash_actual"]) await thu("N2 thiếu " + thieu, async () => { const pg = await mo4(1440, 900, { app: 0, that: 0, thieu }); await luu(pg, "0"); await pg.waitForTimeout(700); const d = await chu(pg); ok(`N2: trả về thiếu ${thieu} thì không nói khớp`, /Đã lưu, nhưng chưa đọc được kết quả so/.test(d) && !/tiền tuần này khớp/.test(d), d.slice(-400)); await pg.close(); });
};
// N3 (Codex 7b50231..5c95a8b): một lần Lưu trong Cài đặt có nhiều lệnh ghi, chỉ ghi được một phần: nói đúng phần nào đã ghi, phần nào chưa hoặc chưa rõ, số tải lại.
BAI.N3 = async browser => {
  const LOI = { "40P01": { status: 409, json: { code: "40P01", message: "deadlock detected", details: null, hint: null } }, 504: { status: 504 } };
  const PHAN = {
    "giá vốn và lãi tối thiểu": { bang: ["product_costs", "settings"], nhap: async pg => { await go(pg, `[data-scost="${SKU}"]`, "65000"); await pg.fill("#s-minmargin", "20000"); }, nut: "costs", ten: "Giá vốn", b: ["giá vốn", "lãi tối thiểu"], doc: pg => pg.locator("#set-costs").innerText(), moi: /65\.000/ },
    "nhóm khách": { bang: ["customer_groups"], nhap: async pg => { for (const g of ["HST", "NH", "LE"]) await pg.fill(`[data-scycle="${g}"]`, "21"); }, nut: "groups", ten: "Nhóm", b: ["Hải sản tươi", "Khách lẻ", "Nhà hàng"], doc: async pg => pg.$$eval("[data-scycle]", xs => xs.map(x => x.value).join()), moi: /^21,/ },
    "tên sản phẩm": { bang: ["products"], nhap: async pg => { await pg.fill('[data-sname="SP01"]', "Tên mới A"); await pg.fill('[data-sname="SP02"]', "Tên mới B"); }, nut: "names", ten: "Sản phẩm", b: ["SP01 · Tên mới A", "SP02 · Tên mới B"], doc: async pg => pg.$$eval("[data-sname]", xs => xs.map(x => x.value).join()), moi: /^Tên mới A,/ },
    "loại chi phí": { bang: ["expense_categories"], truoc: T => { T.expense_categories = [1, 2].map(i => ({ id: i, name: "Loại " + i, is_salary: false, note_required: false, is_active: true, sort_order: i })); }, nhap: async pg => { await pg.fill('[data-ecname="1"]', "Loại A"); await pg.fill('[data-ecname="2"]', "Loại B"); }, nut: "ecats", ten: "Loại chi phí chung", b: ["Loại A", "Loại B"], doc: async pg => pg.$$eval("[data-ecname]", xs => xs.map(x => x.value).join()), moi: /^Loại A,/ } };
  const mot = async (ten, w, h, loi, hongLan, roi) => {
    const P = PHAN[ten], g = roi ? khoa() : null; let lan = 0; const R = `N3 ${w} ${ten}, lệnh ${hongLan} ${loi}, ${roi ? "rời màn" : "ở màn"}`;
    const pg = await moMay(browser, w, h, { truoc: T => { LOAI_CHI(T); if (P.truoc) P.truoc(T); }, nut: async (bang, pt, x) => { if (pt === "GET" || !P.bang.includes(bang)) return null; lan++; if (lan === hongLan) { if (g) await g.p; return LOI[loi]; }
      if (bang === "customer_groups") pg.T.customer_groups.forEach(y => { if (lan === 1 && y.code === pg.dau) Object.assign(y, x); }); if (bang === "products") Object.assign(pg.T.products[0], x); if (bang === "expense_categories") Object.assign(pg.T.expense_categories[0], x); if (bang === "product_costs") x.forEach(r => pg.T.product_costs.push(Object.assign({ id: 900 }, r)));
      return { status: pt === "POST" ? 201 : 200, json: Array.isArray(x) ? [{ id: 900 }] : { id: 1, code: "HST", sku: "SP01" } }; } });
    pg.dau = "HST"; await caiDat(pg); await P.nhap(pg); await pg.click(`#settings-body [data-sset="${P.nut}"]`); if (roi) { await pg.waitForTimeout(200); await sang(pg, "customers"); g.mo(); } await pg.waitForTimeout(900);
    const d = roi ? await chuLate(pg) : await pg.locator("#settings-body .error").allInnerTexts().then(x => x.join(" ")), da = P.b.slice(0, hongLan - 1), hong = P.b[hongLan - 1], con = P.b.slice(hongLan);
    ok(`${R}: nói đúng phần đã ghi, phần hỏng, phần chưa làm`, (da.length ? d.includes(`Đã ghi: ${da.join("; ")}.`) : !/Đã ghi/.test(d)) && d.includes(loi === "504" ? `Chưa rõ bước "${hong}"` : `Chưa ghi được bước "${hong}"`) && (con.length ? d.includes(`Chưa làm: ${con.join("; ")}.`) : !/Chưa làm/.test(d)) && (!da.length || !/chưa lưu gì/.test(d)) && (!roi || d.includes(P.ten)), d);
    if (roi) await caiDat(pg); if (da.length) ok(`${R}: màn hiện số máy chủ đang có`, P.moi.test(await P.doc(pg)), (await P.doc(pg)).slice(0, 200)); ok(`${R}: dừng ở lệnh hỏng, không lỗi trang`, lan === hongLan && !pg.loi.length, [lan, pg.loi]); await pg.close();
  };
  const ca = Object.keys(PHAN).flatMap(t2 => ["40P01", "504"].flatMap(l => [1, 2].flatMap(n => [true, false].map((roi, i) => [t2, ...CO[(i + n) % 2], l, n, roi])))).concat([["giá vốn và lãi tối thiểu", 390, 844, "40P01", 2, true], ["giá vốn và lãi tối thiểu", 1440, 900, "40P01", 2, true]]);
  await Promise.all([0, 1, 2].map(async k => { for (let i = k; i < ca.length; i += 3) await thu("N3 " + ca[i].join(" "), () => mot(...ca[i])); }));
};
// N4 (Codex 7b50231..5c95a8b L1, L3): danh sách khoản thu ở Đối chiếu tuần theo kịp tổng tiền; đã lưu mà lượt đọc lại hỏng thì vẫn báo đã lưu.
BAI.N4 = async browser => {
  const thu4 = { id: "pmoi", customer_id: "c1", order_id: null, paid_on: today, amount: 250000, method: "cash", status: "confirmed", is_deposit: false, created_at: today + "T01:00:00Z", created_by: "u" }, moRc = async pg => { await sang(pg, "report"); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); };
  for (const [w, h] of CO) await thu(`N4 ${w} danh sách`, async () => {   // tiền tuần đọc xong trước, dữ liệu chung về sau
    const g = khoa(), gd = khoa(); let xong = false, giuDoc = false; const pg = await moMay(browser, w, h, { truoc: T => { T.payments = []; }, nut: async (bang, pt) => { if (bang === "hh86_tien_tuan") return { status: 200, json: [{ pay_cash: xong ? 250000 : 0 }] }; if (bang === "payments" && pt === "POST") { await g.p; xong = true; pg.T.payments.push(thu4); giuDoc = true; return { status: 201, json: { status: "confirmed" } }; } return null; } });
    await pg.route("**/rest/v1/contacts*", async r => { if (giuDoc) await gd.p; await r.fallback(); });
    await sang(pg, "customers"); await pg.click('li.card[data-id="c1"]'); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "250000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForTimeout(200); await pg.click("#pay-cancel"); await pg.evaluate(() => { document.getElementById("sheet").hidden = true; });
    await moRc(pg); await pg.click('#rc-cash-body details summary'); await pg.fill("#rc-transfer", "0"); await pg.fill("#rc-cash", "123456"); await pg.fill("#rc-note", "đang gõ"); await pg.focus("#rc-note"); g.mo(); await pg.waitForTimeout(700); const tong = async () => soCua(pg, "#rc-sum-c"), ds = () => pg.locator("#rc-cash-body details").first().innerText(); ok(`N4 ${w}: tổng đã là số mới trong lúc dữ liệu chung chưa về`, await tong() === 250000, await tong());
    gd.mo(); await pg.waitForTimeout(1200); ok(`N4 ${w}: dữ liệu chung về thì danh sách có khoản thu, vẫn đang mở`, /250\.000/.test(await ds()) && await pg.$eval("#rc-cash-body details", e => e.open), await ds());
    ok(`N4 ${w}: đang gõ gì còn nguyên, con trỏ còn ở ghi chú`, await hien(pg, "#rc-cash") === "123.456" && await hien(pg, "#rc-note") === "đang gõ" && await pg.evaluate(() => document.activeElement.id) === "rc-note", await hien(pg, "#rc-cash")); ok(`N4 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  for (const [w, h] of CO) await thu(`N4 ${w} đã lưu, đọc lại hỏng`, async () => {
    let hong = false; const pg = await moMay(browser, w, h, { nut: async (bang, pt, x) => { if (bang === "hh86_tien_tuan") return hong ? { status: 503, json: { message: "upstream" } } : { status: 200, json: [{ pay_cash: 250000 }] };
      if (bang === "cash_checks" && pt === "POST") { hong = true; return { status: 201, json: Object.assign({ id: "33333333-3333-4333-8333-333333333333", pay_transfer_app: 0, pay_cash_app: 250000, deposit_transfer_app: 0, deposit_cash_app: 0, refund_transfer_app: 0, refund_cash_app: 0, ship_transfer_app: 0, ship_cash_app: 0, supplier_transfer_app: 0, supplier_cash_app: 0 }, x) }; } return null; } });
    await moRc(pg); await pg.fill("#rc-transfer", "0"); await pg.fill("#rc-cash", "250000"); await pg.click("#rc-save"); await pg.waitForTimeout(4000); const d = await pg.locator("#rc-cash-body").innerText(); ok(`N4 ${w}: vẫn báo đã lưu, kèm báo chưa đọc lại được`, /Đã lưu: tiền tuần này khớp/.test(d) && /Chưa tính được/.test(d), d); await pg.close();
  });
};
// N5 (Codex 7b50231..5c95a8b): phản hồi giá vốn có dòng nhưng thiếu trường ghi chú (hoặc sai kiểu): coi là chưa đọc được, không hiểu thành ghi chú trống rồi ghi đè.
BAI.N5 = async browser => {
  for (const [w, h] of CO) for (const kieu of ["thiếu", "sai kiểu", "null"]) await thu(`N5 ${w} ${kieu}`, async () => {
    const pg = await moMay(browser, w, h, { docVon: () => ({ status: 200, json: pg.von.map(r => { const y = Object.assign({}, r); if (kieu === "thiếu") delete y.note; else y.note = kieu === "null" ? null : 5; return y; }) }) }); await nhap(pg); await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "65000"); await pg.click("#save-order"); await pg.waitForTimeout(900); const d = await loiLuu(pg);
    if (kieu === "null") ok(`N5 ${w}: ghi chú trống thật thì lưu bình thường`, pg.cua("order_line_costs").length === 1 && await pg.isVisible("#saved"), d);
    else ok(`N5 ${w} ghi chú ${kieu}: dừng ở bước giá vốn, không ghi giá vốn, đơn chưa xác nhận`, /Chưa ghi được bước "giá vốn": không đọc lại được giá vốn/.test(d) && !pg.cua("order_line_costs").length && !pg.gui.some(x => x[1] === "PATCH") && await pg.isHidden("#saved"), d); await pg.close();
  });
};
// N6 (soát 438455e..2a2a7d6, lỗi 1): bấm chốt, số vừa đổi, rồi tải lại dữ liệu cũng hỏng: vẫn phải nói chưa chốt, không nói đã ghi.
BAI.N6 = async browser => {
  for (const [w, h] of CO) for (const roi of [false, true]) await thu(`N6 ${w} ${roi}`, async () => {
    let doi = false, hong = false, chot = 0; const g = khoa(), pg = await moMay(browser, w, h, { truoc: LOAI_CHI, nut: async (bang, pt) => {
      if (bang === "hh86_so_lieu_thang") { if (doi && roi) await g.p; const r = soThang(pg.T); if (doi) { r.json.net -= 200000; hong = true; } return r; } if (bang === "month_closes" && pt === "POST") { chot++; return { status: 201, json: { id: 1 } }; } return null; } });
    await pg.route("**/rest/v1/contacts*", r => hong ? r.fulfill({ status: 503, contentType: "application/json", body: '{"message":"upstream"}' }) : r.fallback());
    await moThang(pg); await pg.waitForSelector("[data-mx-close]:not([disabled])"); await pg.click("[data-mx-close]"); doi = true; await pg.click("[data-mx-close]"); if (roi) { await sang(pg, "customers"); g.mo(); } await pg.waitForSelector("#data-error:not([hidden])", { timeout: 15000 }); await pg.waitForTimeout(300);
    const d = await pg.locator("#data-error").innerText(); ok(`N6 ${w} ${roi ? "đã rời màn" : "ở màn"}: tải lại hỏng: báo chưa chốt, không báo đã ghi, chưa gửi lệnh chốt`, !chot && /Chưa chốt: số liệu tháng vừa đổi, lãi\/lỗ thực từ .* thành /.test(d) && /Chưa tải lại được/.test(d) && !/Đã ghi/.test(d), [chot, d]); ok(`N6 ${w} ${roi}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};
// N7 (soát 438455e..2a2a7d6, lỗi 2): Cài đặt ghi được một phần, lệnh sau chưa rõ, tải lại cũng hỏng: thanh lỗi vẫn nêu từng phần.
BAI.N7 = async browser => {
  for (const [w, h] of CO) for (const ma of [504, 409]) for (const hongLan of [1, 2]) await thu(`N7 ${w} ${ma} ${hongLan}`, async () => {
    let lan = 0, hong = false; const pg = await moMay(browser, w, h, { truoc: LOAI_CHI, nut: async (bang, pt) => { if (pt === "GET" || !["product_costs", "settings"].includes(bang)) return null; if (++lan === hongLan) { hong = true; return ma === 504 ? { status: 504 } : { status: 409, json: { code: "40P01", message: "deadlock detected", details: null, hint: null } }; } return { status: 201, json: Array.isArray(pg.T.product_costs) && bang === "product_costs" ? [{ id: 900 }] : { id: 1 } }; } });
    await pg.route("**/rest/v1/contacts*", r => hong ? r.fulfill({ status: 503, contentType: "application/json", body: '{"message":"upstream"}' }) : r.fallback());
    await caiDat(pg); await go(pg, `[data-scost="${SKU}"]`, "65000"); await pg.fill("#s-minmargin", "20000"); await pg.click('#settings-body [data-sset="costs"]');
    if (ma === 409 && hongLan === 1) { await pg.waitForTimeout(900); ok(`N7 ${w}: hỏng hẳn ngay lệnh đầu: không cần tải lại, báo tại màn`, await pg.isHidden("#data-error") && /Chưa ghi được bước "giá vốn"/.test(await pg.locator("#settings-body").innerText())); return pg.close(); }
    await pg.waitForSelector("#data-error:not([hidden])", { timeout: 15000 }); await pg.waitForTimeout(300); const d = await pg.locator("#data-error").innerText();
    ok(`N7 ${w} lệnh ${hongLan} ${ma}, tải lại hỏng: nêu phần đã ghi, phần hỏng, phần chưa làm`, (hongLan === 2 ? /Đã ghi: giá vốn\./.test(d) && d.includes(ma === 504 ? 'Chưa rõ bước "lãi tối thiểu"' : 'Chưa ghi được bước "lãi tối thiểu"') : /Chưa rõ bước "giá vốn"/.test(d) && /Chưa làm: lãi tối thiểu\./.test(d) && !/Đã ghi:/.test(d)) && /Chưa tải lại được/.test(d), d); ok(`N7 ${w} ${ma} ${hongLan}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};
// N8 (soát 438455e..2a2a7d6, lỗi 3): khoản thu nhận 504, máy chủ ghi xong muộn, rơi vào giữa lượt đọc tổng tuần và lượt tải dữ liệu chung: tổng phải theo kịp danh sách.
BAI.N8 = async browser => {
  const thu8 = { id: "pmuon", customer_id: "c1", order_id: null, paid_on: today, amount: 250000, method: "cash", status: "confirmed", is_deposit: false, created_at: today + "T01:00:00Z", created_by: "u" }, moRc = async pg => { await sang(pg, "report"); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); };
  for (const [w, h] of CO) for (const hong of [false, true]) await thu(`N8 ${w} ${hong}`, async () => {
    const g = khoa(), gd = khoa(), gt = khoa(); let xong = false, giuDoc = false, giuTong = false, ghi = 0; const pg = await moMay(browser, w, h, { truoc: T => { T.payments = []; }, nut: async (bang, pt) => {
      if (bang === "hh86_tien_tuan") { const v = xong ? 250000 : 0; if (giuTong) { await gt.p; if (hong) return { status: 400, json: { code: "XX000", message: "loi", details: null, hint: null } }; } return { status: 200, json: [{ pay_cash: v }] }; }
      if (bang === "cash_checks" && pt === "POST") { ghi++; return { status: 504 }; } if (bang === "payments" && pt === "POST") { await g.p; giuDoc = true; return { status: 504 }; } return null; } });
    await pg.route("**/rest/v1/contacts*", async r => { if (giuDoc) await gd.p; await r.fallback(); });
    await pg.route("**/rest/v1/payments*", async r => { if (giuDoc && r.request().method() === "GET") await gd.p; await r.fallback(); });
    await sang(pg, "customers"); await pg.click('li.card[data-id="c1"]'); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "250000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForTimeout(200); await pg.click("#pay-cancel"); await pg.evaluate(() => { document.getElementById("sheet").hidden = true; });
    await moRc(pg); g.mo(); await pg.waitForTimeout(700); await pg.fill("#rc-transfer", "0"); await pg.fill("#rc-cash", "0"); await pg.fill("#rc-note", "đang gõ"); await pg.focus("#rc-note"); const R = `N8 ${w}${hong ? " đọc tổng hỏng" : ""}`, tong = () => soCua(pg, "#rc-sum-c");
    ok(`${R}: 504 xong, tổng vẫn 0, lưu được`, await tong() === 0 && await pg.isEnabled("#rc-save"), await tong()); xong = true; pg.T.payments.push(thu8); giuTong = true; gd.mo(); await pg.waitForTimeout(900);
    ok(`${R}: dữ liệu chung về có khoản thu, tổng đang đọc lại: chưa cho lưu theo tổng cũ`, /250\.000/.test(await pg.locator("#rc-cash-body details").first().textContent()) && await pg.isDisabled("#rc-save")); await pg.focus("#rc-note"); await pg.keyboard.press("Enter"); await pg.evaluate(() => document.getElementById("rc-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }))); await pg.waitForTimeout(200); ok(`${R}: ép gửi cũng không ghi`, ghi === 0, ghi);
    await pg.focus("#rc-note"); await pg.keyboard.press("End"); await pg.keyboard.type(" thêm"); gt.mo(); await pg.waitForTimeout(700);
    if (hong) { ok(`${R}: không giữ tổng cũ, báo chưa tính được`, !await pg.$("#rc-form") && /Chưa tính được/.test(await pg.locator("#rc-cash-body").innerText())); }
    else { ok(`${R}: tổng và chênh lệch theo số mới`, await tong() === 250000 && /−250\.000/.test(await pg.locator("#rc-diff").innerText()), [await tong(), await pg.locator("#rc-diff").innerText()]); ok(`${R}: chữ gõ cả trong lúc chờ còn nguyên, con trỏ còn ở ghi chú, lưu được`, await hien(pg, "#rc-note") === "đang gõ thêm" && await hien(pg, "#rc-cash") === "0" && await pg.evaluate(() => document.activeElement.id) === "rc-note" && await pg.isEnabled("#rc-save"), await hien(pg, "#rc-note")); }
    ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  for (const ma of [201, 504]) await thu(`N8 số lượt đọc ${ma}`, async () => { let doc = 0; const pg = await moMay(browser, 1440, 900, { nut: async (bang, pt, x) => { if (bang === "hh86_tien_tuan") { doc++; return { status: 200, json: [{ pay_cash: 0 }] }; } if (bang === "cash_checks" && pt === "POST") return ma === 504 ? { status: 504 } : { status: 201, json: Object.assign({ id: "33333333-3333-4333-8333-333333333333", pay_transfer_app: 0, pay_cash_app: 0, deposit_transfer_app: 0, deposit_cash_app: 0, refund_transfer_app: 0, refund_cash_app: 0, ship_transfer_app: 0, ship_cash_app: 0, supplier_transfer_app: 0, supplier_cash_app: 0 }, x) }; return null; } });
    await moRc(pg); await pg.fill("#rc-transfer", "0"); await pg.fill("#rc-cash", "0"); doc = 0; await pg.click("#rc-save"); await pg.waitForTimeout(1500); ok(`N8: lưu đối chiếu (${ma}) xong chỉ đọc lại tổng một lần, nút Lưu mở lại`, doc === 1 && await pg.isEnabled("#rc-save"), doc); await pg.close(); });
};
// Mỗi ca tự nhớ điều người dùng đã làm và điều máy chủ đã có, KHÔNG đọc trạng thái bên trong app, rồi so với những gì máy chủ giả nhận được.
const ngauNhien = hat => () => { hat = (hat + 0x6D2B79F5) | 0; let x = Math.imul(hat ^ (hat >>> 15), 1 | hat); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
async function motCa(browser, hat) {
  const r = ngauNhien(hat * 7919), chon = a => a[Math.floor(r() * a.length)], nk = [], SK2 = "SP02", dem = [];
  let traLoi = null, taiLai = null, chanTai = false, pg = null, giua = 0;   // giua: giá vốn sản phẩm đổi đúng lúc máy chủ vừa điền xong dòng hàng; còn lại: khóa đang giữ phản hồi của lần ghi cài đặt / lượt tải lại sau nó
  const rieng = { c3: null, c4: [83000, "Nguyên liệu B"] }, tuDien = new Set([60000, 83000]);   // mọi giá vốn tự điền từng có
  pg = await moMay(browser, ...chon(CO), { sauDong: async pg => { if (giua) { pg.T.product_costs.push({ id: 990, sku: SKU, cost: giua, effective_from: today }); tha(); } await new Promise(res => setTimeout(res, giua || r() < 0.3 ? 700 : 0)); }, truoc: T => { datRieng(T, "c4", 83000, "Nguyên liệu B"); }, nut: async (bang, pt, x) => {
    if (pt === "GET") return null; if (bang !== "settings" && bang !== "product_costs") return null;
    if (bang === "settings") Object.assign(pg.T.settings[0] || pg.T.settings, x); else x.forEach(k => pg.T.product_costs.push(Object.assign({ id: 900 + pg.T.product_costs.length }, k)));
    const cd = dem.shift(); if (traLoi) await traLoi.p; chanTai = !!taiLai; return cd ? { status: 504 } : { status: 201, json: bang === "settings" ? { id: 1 } : x.map((_, i) => ({ id: i + 1 })) }; } });
  await pg.route("https://mock.supabase.co/rest/v1/contacts**", async rt => { if (chanTai && rt.request().method() === "GET") { chanTai = false; const k = taiLai; if (k) await k.p; } return rt.fallback(); });
  const y = { khach: KH, von: null, note: null, tra: false, soTra: null, bp: 0, nhuCu: false }, tha = () => { if (traLoi) traLoi.mo(); if (taiLai) taiLai.mo(); traLoi = taiLai = null; };
  const moVon = async () => { await sang(pg, "order"); if (await pg.isHidden('[data-cost="0"]')) await pg.click('[data-ctoggle="0"]'); };
  const caiDatGhi = async (lam, giu) => { tha(); await pg.waitForTimeout(500); dem.push(r() < 0.5); const c = giu ? r() * 0.7 : r(); if (c < 0.35) traLoi = khoa(); else if (c < 0.7) taiLai = khoa(); await lam(); await pg.waitForTimeout(r() < 0.5 ? 60 : 400); await sang(pg, "order"); };
  const buoc = {
    giaVon: async () => { const v = chon([60000, 65000, 70000, 72000]); nk.push("giá vốn SP " + v); tuDien.add(v); await caiDatGhi(() => doiGiaVon(pg, v)); },
    thuThem: async (v = chon([0, 4.5, 3]), giu) => { nk.push("thu thêm " + v); y.bp = v; await caiDatGhi(() => doiTiLe(pg, v), giu); },
    khach: async () => { const k = chon(["c3", "c4"]); nk.push("khách " + k); await sang(pg, "order"); await pg.click("#pick-customer"); await pg.click(`[data-pick="${k}"]`); if (k !== y.khach) y.note = null; y.khach = k; },
    suaVon: async () => { const v = chon([65000, 71000, 60000, 83000]); nk.push("sửa giá vốn " + v); await moVon(); const cu = so(await hien(pg, '[data-cost="0"]')); await go(pg, '[data-cost="0"]', String(v)); if (v !== cu) { y.von = v; y.nhuCu = tuDien.has(v); } else nk.push("(như đang hiện)"); },
    ghiChu: async () => { const v = "Ghi chú " + Math.floor(r() * 90 + 10); nk.push(v); await moVon(); await go(pg, '[data-cnote="0"]', v); y.note = v; },
    traNgay: async () => { await sang(pg, "order"); y.tra = !y.tra; y.soTra = null; nk.push("trả ngay " + y.tra); await pg.setChecked("#paid-now", y.tra); if (y.tra) await pg.click('#paid-method [data-pm="cash"]'); },
    soTra: async () => { if (!y.tra) return; await sang(pg, "order"); y.soTra = chon([90000, 200000]); nk.push("gõ trả " + y.soTra); await go(pg, "#paid-amount", String(y.soTra)); },
    conTro: async () => { if (!y.tra) return; nk.push("con trỏ ở ô trả"); await sang(pg, "order"); await pg.click("#paid-amount"); if (r() < 0.5) await pg.keyboard.press("Control+A"); },
    // Thu thêm đổi rồi (thường) về lại mức cũ, con trỏ nằm trong ô trả ngay lúc số mới về.
    doiLucTro: async () => { if (!y.tra) await buoc.traNgay(); const cu = y.bp, tro = async () => { nk.push("con trỏ ở ô trả lúc số mới về"); await pg.click("#paid-amount"); tha(); await pg.waitForTimeout(400); };
      await buoc.thuThem(cu === 3 ? 4.5 : 3, true); await tro(); if (r() < 0.7) { await buoc.thuThem(cu, true); await tro(); } },
    tha: async () => { nk.push("phản hồi, tải lại về"); tha(); await pg.waitForTimeout(400); },
  };
  await nhap(pg, [SKU, SK2]); const n = 3 + Math.floor(r() * 6); for (let i = 0; i < n; i++) await buoc[chon(Object.keys(buoc))]();
  // Khoảng nửa số ca kết thúc bằng tình huống nhạy cảm, ngay trước khi bấm Lưu.
  const cuoiCa = r(); if (cuoiCa < 0.25) await buoc.doiLucTro();
  else if (cuoiCa < 0.5) { if (r() < 0.7) await buoc.suaVon(); tha(); await pg.waitForTimeout(500); traLoi = khoa(); dem.push(false); await doiTiLe(pg, y.bp); giua = y.von || 70000; nk.push("giá vốn SP thành " + giua + " giữa lúc lưu"); }
  let thay = null, xong = false; if (await pg.isHidden("#screen-order")) await sang(pg, "order");   // đang ở màn Nhập đơn thì không bấm lại thẻ: bấm là vẽ lại, che mất ô còn số cũ
  for (let i = 0; i < 6 && !xong; i++) {
    thay = { tra: y.tra ? so(await hien(pg, "#paid-amount")) : null, tong: await soCua(pg, "#grand-total") }; const c = r(); nk.push("Lưu"); if (c < 0.3 && !giua) setTimeout(tha, 60 + r() * 250);
    if (r() < 0.3) { thay = await pg.evaluate(tra => { const z = e => Number(e.replace(/[^\d]/g, "")), v = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get, k = { tra: tra ? z(v.call(document.getElementById("paid-amount"))) : null, tong: z(document.getElementById("grand-total").textContent) }; document.getElementById("save-order").click(); return k; }, y.tra); } else {
      thay = await pg.evaluate(tra => new Promise(res => { const b = document.getElementById("save-order"); b.addEventListener("click", () => { const z = e => Number(e.replace(/[^\d]/g, "")), v = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get;
        window.__thay = { tra: tra ? z(v.call(document.getElementById("paid-amount"))) : null, tong: z(document.getElementById("grand-total").textContent) }; }, { capture: true, once: true }); res(null); }), y.tra); await pg.click("#save-order"); thay = await pg.evaluate(() => window.__thay); }
    await pg.waitForTimeout(500); if (pg.gui.length) { tha(); await pg.waitForSelector("#saved:not([hidden])", { timeout: 15000 }); xong = true; } else { const d = await pg.locator("#save-error").innerText().catch(() => ""); if (!/Chưa lưu gì/.test(d)) { ok(`XT ${hat}: không gửi thì phải báo`, false, [nk, d]); break; } }
  }
  const T = `XT ${hat}`, thu5 = pg.cua("payments"), dong = pg.cua("order_lines")[0] || [], them5 = pg.cua("order_line_costs").flat(), dau = dong[0] && pg.von.find(v => v.order_line_id === dong[0].id), cuoi = dong[0] && pg.von.filter(v => v.order_line_id === dong[0].id).pop();
  ok(`${T}: lưu được đúng một đơn`, xong && pg.cua("orders").length === 1, nk); if (!xong) return pg.close();
  ok(`${T}: số thu bằng số đang hiện lúc bấm Lưu`, y.tra ? thu5.length === 1 && thu5[0].amount === thay.tra && (y.soTra === null || thay.tra === y.soTra) : !thu5.length, [nk, thay, thu5]);
  // Giá vốn: chủ gõ số khác mọi số tự điền thì phải đúng số đó. Gõ trùng một số tự điền nào đó thì có thể là "sửa về như cũ": được lấy số máy chủ điền.
  ok(`${T}: giá vốn lưu đúng số chủ sửa hoặc số máy chủ điền`, y.von === null ? cuoi.unit_cost === dau.unit_cost : cuoi.unit_cost === y.von || (y.nhuCu && cuoi.unit_cost === dau.unit_cost), [nk, y, dau, cuoi]);
  ok(`${T}: ghi chú đúng của khách này`, (cuoi.note || "") === (y.note !== null ? y.note : (rieng[y.khach] || [])[1] || ""), [nk, y, dau, cuoi]);
  ok(`${T}: không ghi thêm dòng giá vốn nào ngoài ý chủ`, them5.length <= 1 && them5.every(v => v.order_line_id === dong[0].id && (y.von !== null || y.note !== null)), [nk, y, them5]);
  const tongMay = (dong.reduce((s, d) => s + d.qty_ordered * d.unit_price, 0)), bp = (pg.T.settings[0] || pg.T.settings).default_surcharge_bp, tong = tongMay + Math.round(tongMay * bp / 10000);
  ok(`${T}: tổng máy chủ khác tổng đã thấy thì có báo lệch tổng`, tong === thay.tong || /khác số trên màn hình/.test(await pg.locator("#saved").innerText()), [nk, tong, thay]); ok(`${T}: không lỗi trang`, !pg.loi.length, [nk, pg.loi]); await pg.close();
}
BAI.XT = async browser => {
  const mot = Number(process.env.HH86_HAT), ds = mot ? [mot] : Array.from({ length: Number(process.env.HH86_CA) || 40 }, (_, i) => i + 1);
  await Promise.all([0, 1, 2].map(async () => { while (ds.length) { const h = ds.shift(); await thu("XT " + h, () => motCa(browser, h)); } }));
};

(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch(), chon = process.env.HH86_MUC ? process.env.HH86_MUC.split(",") : Object.keys(BAI);
  try { for (const k of chon) { const [p0, f0] = [p, f]; await BAI[k](browser); console.log(`  ${k}: ${p - p0}/${p - p0 + f - f0}`); } } finally { await browser.close(); may.close(); }
  console.log(`Bộ thử trình duyệt Đơn đang nhập khi số liệu đổi: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})();
