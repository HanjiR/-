// Bộ thử "Ô tiền của đơn đang nhập trên iPhone" (27/12/2026, SAI TIỀN). App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// App chấm lại số trong lúc gõ, nên trên iPhone (WebKit) rời ô KHÔNG có sự kiện "change". Bài này chặn "change" của mọi ô tiền để giả đúng cảnh đó
// (tuy.iphone), rồi chạy lại y như vậy khi không chặn (Chrome). Bản chạy bằng WebKit thật: scripts/thu_webkit_o_gia.cjs.
// P1: món chưa có giá. P2: món có giá sẵn rồi sửa. P3: giá vốn. P4: gõ xong bấm Lưu ngay. P5: ô khác số trong đơn lúc rời ô, lúc Lưu.
// P6: giữ luật cũ (trả về số cũ thì coi như chưa sửa, chữ sai, xóa dòng, số liệu nền đổi giữa lúc gõ). X1: chi phí phát sinh gõ 0.
// P7: "Trả ngay" tự điền đổi theo lúc đang gõ thì phải dừng và báo (C05). P8: Số lượng tính ngay khi gõ (N01).
// P9: Số lượng nhận cả phẩy và chấm; chữ không rõ thì báo tại ô, chặn Lưu, 0 lệnh ghi (N02).
// Các ô tiền ở màn khác: HH86_IPHONE=1 node scripts/thu_trinh_duyet_o_tien.cjs.
// Chạy: node scripts/thu_trinh_duyet_iphone_o_tien.cjs · một mục: HH86_MUC=P1 · trên bản khác: HH86_APP=<thư mục app>
const { chromium } = require("playwright");
const { taoMay, mo } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8871;
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); } };
const thu = async (ten, viec) => { try { await viec(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).split("\n")[0]); } };
const so = s => Number(String(s).replace(/−/g, "-").replace(/[^\d-]/g, "")), chu = (pg, o) => pg.locator(o).first().innerText();
const hien = (pg, o) => pg.$eval(o, e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(e));   // chữ người dùng nhìn thấy
const GIA = '[data-price="0"]', VON = '[data-cost="0"]', TIEN = "#order-lines .line-amount b", TONG = "#grand-total", LAI = "#totals [data-profit-total]";
const go = async (pg, o, c) => { await pg.click(o); await pg.keyboard.press("Control+A"); await pg.keyboard.type(c); };
const roi = async pg => { await pg.keyboard.press("Tab"); await pg.waitForTimeout(80); };
const cua = (pg, b) => pg.gui.filter(g => g[0] === b && g[1] === "POST").map(g => g[2]), dong = pg => cua(pg, "order_lines")[0] || [], phi = pg => cua(pg, "order_expenses");
const xong = pg => pg.waitForSelector("#saved:not([hidden])", { timeout: 3000 });
async function moDon(browser, w, h, tuy = {}, sp = ["SP01"]) {
  const gui = [], von = []; const pg = await mo(browser, PORT, w, h, { iphone: tuy.iphone, role: tuy.role, truoc: T => {
      T.customers.forEach(c => { c.surcharge_bp = null; }); Object.assign(T.settings[0] || T.settings, { default_surcharge_bp: 0 });
      if (tuy.mieng) T.products.find(x => x.sku === tuy.mieng).base_unit = "piece";
      if (tuy.chuaGia) T.group_prices = T.group_prices.filter(x => x.sku !== "SP01"); },
    nut: (bang, pt, x) => {
      if (pt === "GET" && bang === "order_line_costs" && von.length) return { status: 200, json: von };
      if (pt !== "POST" && pt !== "PATCH" || !/^(orders|order_lines|order_line_costs|order_expenses|payments)$/.test(bang)) return null;
      gui.push([bang, pt, x]);
      if (bang === "order_lines") x.forEach((r, i) => von.push({ id: i + 1, order_line_id: r.id, unit_cost: 300000, note: null }));
      if (bang === "orders") return { status: pt === "POST" ? 201 : 200, json: { order_no: 999, grand_total: (dong(pg0.pg) || []).reduce((s, r) => s + r.qty_ordered * r.unit_price, 0) } };
      return { status: 201, json: Array.isArray(x) ? x.map((r, i) => ({ id: r.id || i + 1 })) : { id: "mau-1", status: "confirmed" } }; } });
  const pg0 = { pg }; pg.gui = gui; await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); await pg.click('[data-pick="c3"]'); for (const s of sp) await pg.click(`[data-sku="${s}"]`); return pg;
}
const BAI = {};
BAI.P1 = async (b, w, h, iphone, ten) => {
  const pg = await moDon(b, w, h, { iphone, chuaGia: true }); ok(`${ten}: món chưa có giá thì ô là 0`, await hien(pg, GIA) === "0");
  await pg.click(GIA); await pg.keyboard.press("Control+A"); const thay = [];
  for (const c of "900000") { await pg.keyboard.type(c); thay.push([await hien(pg, GIA), so(await chu(pg, TIEN)), so(await chu(pg, TONG))]); }
  ok(`${ten}: gõ tới đâu Thành tiền và Tổng theo tới đó`, thay.every(([o, t, g]) => so(o) === t && t === g), thay);
  ok(`${ten}: con trỏ vẫn ở ô đang gõ`, await pg.evaluate(() => document.activeElement.dataset.price) === "0");
  ok(`${ten}: nguồn giá thành Đã sửa tay, lãi theo giá mới`, /sửa tay/i.test(await chu(pg, "#order-lines .price-source")) && so(await chu(pg, LAI)) === 600000, [await chu(pg, "#order-lines .price-source"), await chu(pg, LAI)]);
  await roi(pg); const x = [await hien(pg, GIA), so(await chu(pg, TIEN)), so(await chu(pg, TONG)), so(await chu(pg, "#save-total b"))];
  ok(`${ten}: rời ô thì ô, thành tiền, tổng, tổng cạnh nút Lưu đều đúng`, JSON.stringify(x) === '["900.000",900000,900000,900000]', x);
  await pg.click("#save-order"); await xong(pg); ok(`${ten}: gửi đúng 900.000, nguồn sửa tay`, dong(pg)[0].unit_price === 900000 && dong(pg)[0].price_source === "manual", dong(pg)); return pg;
};
BAI.P2 = async (b, w, h, iphone, ten) => {
  const pg = await moDon(b, w, h, { iphone }, ["SP01", "SP02"]); await go(pg, GIA, "350000"); ok(`${ten}: đang gõ, thành tiền và tổng theo giá mới`, so(await chu(pg, TIEN)) === 350000 && so(await chu(pg, TONG)) === 670000, [await chu(pg, TIEN), await chu(pg, TONG)]);
  await roi(pg); await pg.click('[data-step="0"][data-d="0.5"]'); await pg.waitForTimeout(80);
  ok(`${ten}: bấm tăng số lượng sau đó thì giá vừa gõ còn nguyên`, await hien(pg, GIA) === "350.000" && so(await chu(pg, TIEN)) === 525000, [await hien(pg, GIA), await chu(pg, TIEN)]);
  await go(pg, GIA, "250000"); ok(`${ten}: giá dưới giá vốn thì báo bán lỗ ngay`, /Bán lỗ.*50\.000/.test(await chu(pg, "#order-lines .cost-head")), await chu(pg, "#order-lines .cost-head"));
  await pg.click('[data-sku="SP03"]'); await pg.waitForTimeout(80); ok(`${ten}: thêm món khác trong lúc đang gõ thì giá không mất`, await hien(pg, GIA) === "250.000", await hien(pg, GIA));
  await pg.click("#save-order"); await xong(pg); ok(`${ten}: gửi đúng giá đã sửa, dòng khác giữ giá`, dong(pg).map(r => r.unit_price).join() === "250000,320000,180000", dong(pg).map(r => r.unit_price)); return pg;
};
BAI.P3 = async (b, w, h, iphone, ten) => {
  const pg = await moDon(b, w, h, { iphone }); await pg.click('[data-ctoggle="0"]'); await go(pg, VON, "310000");
  ok(`${ten}: đang gõ giá vốn thì lãi của dòng và của đơn theo ngay`, so(await chu(pg, LAI)) === 70000 && /310\.000/.test(await chu(pg, "#order-lines .cost-head")), [await chu(pg, LAI), await chu(pg, "#order-lines .cost-head")]);
  await roi(pg); ok(`${ten}: rời ô thì giá vốn vừa gõ còn nguyên`, await hien(pg, VON) === "310.000" && so(await chu(pg, LAI)) === 70000, [await hien(pg, VON), await chu(pg, LAI)]);
  await pg.click("#save-order"); await xong(pg); ok(`${ten}: gửi đúng giá vốn riêng`, JSON.stringify(cua(pg, "order_line_costs")).includes('"unit_cost":310000'), cua(pg, "order_line_costs")); return pg;
};
BAI.P4 = async (b, w, h, iphone, ten) => {
  for (const [o, c, dung] of [[GIA, "900000", pg => dong(pg)[0].unit_price === 900000], [VON, "310000", pg => JSON.stringify(cua(pg, "order_line_costs")).includes('"unit_cost":310000')]]) for (const cach of ["bấm chuột", "bấm mà ô còn con trỏ"]) {
    const pg = await moDon(b, w, h, { iphone }); if (o === VON) await pg.click('[data-ctoggle="0"]'); await go(pg, o, c);
    if (cach === "bấm chuột") await pg.click("#save-order"); else await pg.evaluate(() => document.getElementById("save-order").click());   // iPhone: chạm nút thì ô vẫn giữ con trỏ
    await xong(pg).catch(() => null); ok(`${ten} ${o} ${cach}: lưu thẳng, đúng số vừa gõ`, dong(pg).length === 1 && dung(pg), pg.gui); await pg.close(); }
};
BAI.P5 = async (b, w, h, iphone, ten) => {
  // Chữ vào ô mà app không nhận được sự kiện nào (bàn phím tự điền): không được lưu số cũ.
  const dien = (pg, o, c) => pg.$eval(o, (e, c) => { e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, c); }, c);
  let pg = await moDon(b, w, h, { iphone }); await dien(pg, GIA, "900000"); await pg.evaluate(() => document.activeElement.blur()); await pg.waitForTimeout(80);
  ok(`${ten}: rời ô thì đơn theo số trong ô`, so(await chu(pg, TIEN)) === 900000 && so(await chu(pg, TONG)) === 900000 && await hien(pg, GIA) === "900.000", [await chu(pg, TIEN), await hien(pg, GIA)]); await pg.close();
  for (const [o, c] of [[GIA, "900000"], [VON, "310000"]]) {
    pg = await moDon(b, w, h, { iphone }); if (o === VON) await pg.click('[data-ctoggle="0"]'); await dien(pg, o, c); await pg.evaluate(() => document.getElementById("save-order").click()); await pg.waitForTimeout(200);
    ok(`${ten} ${o}: lúc Lưu mà ô khác số trong đơn thì chưa gửi, hiện tổng mới, báo`, !pg.gui.length && so(await chu(pg, TONG)) === (o === GIA ? 900000 : 380000) && /Chưa lưu gì/.test(await chu(pg, "#save-error")), [pg.gui.length, await chu(pg, TONG), await chu(pg, "#save-error")]);
    await pg.click("#save-order"); await xong(pg); ok(`${ten} ${o}: bấm Lưu lần nữa thì gửi đúng số đã hiện`, o === GIA ? dong(pg)[0].unit_price === 900000 : JSON.stringify(cua(pg, "order_line_costs")).includes('"unit_cost":310000'), pg.gui); if (o === GIA) await pg.close(); }
  return pg;
};
BAI.P6 = async (b, w, h, iphone, ten) => {
  let pg = await moDon(b, w, h, { iphone }, ["SP01", "SP02"]); const nguon = await chu(pg, "#order-lines .price-source");
  await go(pg, GIA, "9"); await pg.keyboard.press("Control+A"); await pg.keyboard.type("380000"); await roi(pg); ok(`${ten}: gõ rồi trả về đúng giá cũ thì nguồn giá như cũ`, await chu(pg, "#order-lines .price-source") === nguon && so(await chu(pg, TIEN)) === 380000, await chu(pg, "#order-lines .price-source"));
  await go(pg, GIA, "400000"); await roi(pg); await go(pg, GIA, "380000"); await roi(pg); ok(`${ten}: đã sửa một lần rồi gõ lại giá cũ thì vẫn là sửa tay`, /sửa tay/i.test(await chu(pg, "#order-lines .price-source")), await chu(pg, "#order-lines .price-source"));
  await pg.click('[data-ctoggle="0"]'); await go(pg, VON, "310000"); await roi(pg); await go(pg, VON, "300000"); await roi(pg); ok(`${ten}: giá vốn về đúng số tự điền thì hết "đã sửa"`, !/sửa/i.test(await chu(pg, "#order-lines .cost-source")), await chu(pg, "#order-lines .cost-source"));
  await pg.click(GIA); await pg.keyboard.press("Control+A"); await pg.evaluate(() => document.execCommand("insertText", false, "200,000")); await roi(pg); await pg.evaluate(() => document.getElementById("save-order").click()); await pg.waitForTimeout(150);
  ok(`${ten}: chữ không ra số thì đơn giữ số cũ, báo tại ô, chưa gửi`, !pg.gui.length && so(await chu(pg, TIEN)) === 380000 && await hien(pg, GIA) === "200,000" && await pg.locator("#order-lines [data-money-err]").count() === 1, [await chu(pg, TIEN), await hien(pg, GIA)]);
  await go(pg, GIA, "777000"); await pg.evaluate(() => document.querySelector('#order-lines [data-remove="0"]').click()); await pg.waitForTimeout(100);
  ok(`${ten}: xóa dòng đang gõ thì giá đó không nhảy sang dòng còn lại`, await pg.locator("#order-lines > li").count() === 1 && await hien(pg, GIA) === "320.000" && so(await chu(pg, TONG)) === 320000, [await hien(pg, GIA), await chu(pg, TONG)]);
  ok(`${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  pg = await moDon(b, w, h, { iphone, role: "sales" }); await go(pg, GIA, "390000"); await roi(pg); await pg.click("#save-order"); await xong(pg); ok(`${ten}: nhân viên bán hàng sửa giá cũng đúng, không thấy giá vốn`, dong(pg)[0].unit_price === 390000 && !await pg.locator(VON).count(), dong(pg)); return pg;
};
BAI.X1 = async (b, w, h, iphone, ten) => {
  // Khách không lấy xốp: gõ 0 rồi Lưu, mọi loại chi phí, kể cả loại Khác không ghi chú.
  for (const loai of ["foam", "other"]) { const pg = await moDon(b, w, h, { iphone }), l0 = await chu(pg, LAI); await pg.selectOption("#exp-kind", loai); await go(pg, "#exp-amount", "0"); ok(`${ten} ${loai}: gõ 0 thì lãi không đổi`, await chu(pg, LAI) === l0);
    await pg.click("#save-order"); await xong(pg).catch(() => null); ok(`${ten} ${loai}: chi phí 0 thì lưu thẳng, không hỏi, không ghi dòng chi phí nào`, cua(pg, "orders").length === 1 && !phi(pg).length && await pg.isHidden("#exp-error") && await pg.isHidden("#exp-ask"), [pg.gui.length, await chu(pg, "#exp-error")]); await pg.close(); }
  let pg = await moDon(b, w, h, { iphone }); await go(pg, "#exp-amount", "20000"); await pg.click("#exp-add"); await go(pg, "#exp-amount", "0"); await pg.fill("#exp-note", "Khách không lấy xốp"); await pg.click("#exp-add");
  ok(`${ten}: bấm Thêm với 0 thì xóa ô, không báo lỗi, không thêm dòng`, await hien(pg, "#exp-amount") === "" && await pg.inputValue("#exp-note") === "" && await pg.isHidden("#exp-error") && await pg.locator("#expense-list [data-exprm]").count() === 1, await chu(pg, "#exp-error"));
  await pg.click("#exp-add"); ok(`${ten}: bấm Thêm khi ô trống vẫn báo như cũ`, await pg.isVisible("#exp-error"));
  for (const sai of ["-5000", "200,000", "0,5", "abc"]) { await pg.click("#exp-amount"); await pg.keyboard.press("Control+A"); await pg.evaluate(c => document.execCommand("insertText", false, c), sai);
    if (await hien(pg, "#exp-amount") === "") { ok(`${ten}: "${sai}" không vào được ô thì không gửi gì`, !pg.gui.length); continue; }
    await pg.evaluate(() => document.getElementById("save-order").click()); await pg.waitForTimeout(150); ok(`${ten}: "${sai}" vẫn chặn Lưu đơn`, !pg.gui.length && (await pg.isVisible("#exp-error") || await pg.locator("#expense-block [data-money-err]").count() > 0), [pg.gui.length, await hien(pg, "#exp-amount")]); }
  await go(pg, "#exp-amount", "0"); await pg.click("#save-order"); await xong(pg); ok(`${ten}: đã có khoản 20.000, ô đang là 0 thì chỉ ghi khoản 20.000`, phi(pg).map(x => x.amount).join() === "20000", phi(pg)); return pg;
};
// C05 (28/12/2026, Codex soát 59be613, SAI TIỀN THU): "Trả ngay" tự điền theo tổng. Con trỏ còn trong ô mà bấm thẳng Lưu thì dừng, báo số cũ và mới, 0 lệnh ghi;
// bấm Lưu lần nữa mới ghi. Sang ô khác rồi (đã thấy số mới) thì lưu thẳng. Số chủ gõ tay thì giữ nguyên.
BAI.P7 = async (b, w, h, iphone, ten) => {
  const LUONG = '[data-qty="0"]', TRA = "#paid-amount", thu = pg => cua(pg, "payments").map(x => x.amount).join(), loi = pg => chu(pg, "#save-error"), luu = async pg => { await pg.click("#save-order"); await pg.waitForTimeout(150); };
  const mot = async tay => { const pg = await moDon(b, w, h, { iphone }); await go(pg, GIA, "100000"); await roi(pg); await pg.check("#delivered-now"); await pg.check("#paid-now"); if (tay) await go(pg, TRA, tay); await pg.click('#paid-method [data-pm="cash"]'); return pg; };
  // [ô, chữ gõ, số tự điền mới]
  for (const [o, c, moi] of [[LUONG, "3", "300.000"], [GIA, "120000", "120.000"], ["#order-discount", "20000", "80.000"], ["#surcharge-rate", "10", "110.000"]]) {
    let pg = await mot(); ok(`${ten} ${o}: Trả ngay tự điền 100.000`, await hien(pg, TRA) === "100.000", await hien(pg, TRA)); await go(pg, o, c); await luu(pg);
    ok(`${ten} ${o}: con trỏ còn trong ô, bấm thẳng Lưu thì dừng, 0 lệnh ghi`, !pg.gui.length, pg.gui); ok(`${ten} ${o}: báo số cũ và số mới`, /100\.000/.test(await loi(pg)) && (await loi(pg)).includes(moi) && /Chưa lưu gì/.test(await loi(pg)) && await hien(pg, TRA) === moi, [await loi(pg), await hien(pg, TRA)]);
    await luu(pg); await xong(pg).catch(() => null); ok(`${ten} ${o}: bấm Lưu lần nữa thì thu đúng ${moi}`, thu(pg) === moi.replace(/\./g, ""), [thu(pg), await loi(pg)]); await pg.close();
    pg = await mot(); await go(pg, o, c); await pg.click("#delivery-place"); await luu(pg); await xong(pg).catch(() => null); ok(`${ten} ${o}: sang ô khác rồi mới Lưu thì lưu thẳng, thu ${moi}`, thu(pg) === moi.replace(/\./g, ""), [thu(pg), await loi(pg)]); await pg.close();
    pg = await mot("100000"); await go(pg, o, c); await luu(pg); await xong(pg).catch(() => null); ok(`${ten} ${o}: số trả ngay chủ gõ tay thì giữ 100.000, lưu thẳng`, thu(pg) === "100000", [thu(pg), await loi(pg)]); await pg.close();
  }
  const pg = await mot(); await go(pg, LUONG, "3"); await pg.keyboard.press("Enter"); await luu(pg); ok(`${ten}: Enter trong ô rồi bấm Lưu cũng dừng`, !pg.gui.length && /300\.000/.test(await loi(pg)), [pg.gui, await loi(pg)]);
  await go(pg, LUONG, "2"); await luu(pg); ok(`${ten}: đã dừng rồi sửa tiếp thì lại dừng, báo 300.000 thành 200.000`, !pg.gui.length && /300\.000.*200\.000/s.test(await loi(pg)), await loi(pg)); return pg;
};
// N01 (28/12/2026, Codex soát 59be613): Số lượng tính ngay khi gõ như ô giá; rời ô mới làm tròn; không vẽ lại dòng (ô đang gõ là đúng ô cũ, con trỏ còn).
BAI.P8 = async (b, w, h, iphone, ten) => {
  const LUONG = '[data-qty="0"]', so2 = async pg => [so(await chu(pg, TIEN)), so(await chu(pg, TONG)), so(await chu(pg, "#save-total b"))].join(), khoa = pg => pg.$eval("#save-order", e => e.disabled);
  const pg = await moDon(b, w, h, { iphone }); await go(pg, GIA, "100000"); await roi(pg); await pg.$eval(LUONG, e => { window.oCu = e; });
  await go(pg, LUONG, "0"); ok(`${ten}: gõ 0 thì tổng 0, nút Lưu khóa`, await so2(pg) === "0,0,0" && await khoa(pg), await so2(pg));
  await go(pg, LUONG, "3"); ok(`${ten}: 1 → 0 → 3, con trỏ còn trong ô: tổng 300.000, nút Lưu mở`, await so2(pg) === "300000,300000,300000" && !await khoa(pg), [await so2(pg), await khoa(pg)]);
  await pg.keyboard.press("Control+A"); const thay = []; for (const c of "12,345") { await pg.keyboard.type(c); thay.push(so(await chu(pg, TONG))); }
  ok(`${ten}: gõ 12,345 từng phím, tổng theo từng phím`, thay[0] === 100000 && thay[1] === 1200000 && thay.slice(3).join() === "1230000,1234000,1234500", thay);
  ok(`${ten}: vẫn đúng ô cũ, con trỏ còn đó, chữ chưa bị viết lại`, await pg.evaluate(() => document.activeElement === window.oCu && Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(window.oCu) === "12,345"));
  await pg.keyboard.type("6"); ok(`${ten}: gõ 12,3456 thì ô còn nguyên lúc đang gõ, tiền theo 12,346`, await hien(pg, LUONG) === "12,3456" && so(await chu(pg, TONG)) === 1234600, [await pg.inputValue(LUONG), await chu(pg, TONG)]);
  await roi(pg); ok(`${ten}: rời ô thì làm tròn 12,346, tiền không đổi`, await hien(pg, LUONG) === "12,346" && await so2(pg) === "1234600,1234600,1234600", [await pg.inputValue(LUONG), await so2(pg)]);
  await go(pg, LUONG, "2"); await pg.click("#save-order"); await xong(pg); ok(`${ten}: gõ xong bấm thẳng Lưu thì gửi 2 kg`, dong(pg)[0].qty_ordered === 2, dong(pg)); await pg.close();
  // iPhone chạm Lưu mà ô chưa rời: ô còn chữ khác số trong đơn thì dừng, báo.
  const p2 = await moDon(b, w, h, { iphone }); await go(p2, GIA, "100000"); await roi(p2); await go(p2, LUONG, "2.0004"); await p2.evaluate(() => document.getElementById("save-order").click()); await p2.waitForTimeout(150);
  ok(`${ten}: ô ghi 2.0004 mà đơn tính 2, chưa rời ô: dừng, ô thành 2, báo`, !p2.gui.length && await p2.inputValue(LUONG) === "2" && /Số lượng.*200\.000.*Chưa lưu gì/s.test(await chu(p2, "#save-error")), [p2.gui.length, await p2.inputValue(LUONG), await chu(p2, "#save-error")]); return p2;
};
// N02 (29/12/2026, Codex soát 59be613..4a5bedf, SAI TIỀN 10 LẦN): ô type="number" ở Chrome tiếng Anh nuốt dấu phẩy, 1,5 kg thành 15 kg. Giá 100.000 một kg, một miếng.
BAI.P9 = async (b, w, h, iphone, ten) => {
  const LUONG = '[data-qty="0"]', LOI = "#order-lines [data-qty-err]", dan = (pg, c) => pg.evaluate(c => document.execCommand("insertText", false, c), c);
  const mo = async sp => { const pg = await moDon(b, w, h, { iphone, mieng: "SP04" }, [sp]); await go(pg, GIA, "100000"); await roi(pg); return pg; };
  const vao = async (pg, cach, c) => { await pg.click(LUONG); await pg.keyboard.press("Control+A"); if (cach === "gõ") await pg.keyboard.type(c); else await dan(pg, c); };
  // [hàng, chữ, số gửi đi, tiền, chữ còn trong ô sau khi rời]
  for (const [sp, c, kg, tien, sau] of [["SP01", "1,5", 1.5, 150000, "1,5"], ["SP01", "1.5", 1.5, 150000, "1.5"], ["SP01", "0,5", 0.5, 50000, "0,5"], ["SP01", ",5", 0.5, 50000, "0,5"], ["SP01", "2,", 2, 200000, "2"], ["SP01", "1,250", 1.25, 125000, "1,250"], ["SP01", "0.501", 0.501, 50100, "0.501"],
    ["SP01", "2,0004", 2, 200000, "2"], ["SP01", "1500", 1500, 150000000, "1500"], ["SP04", "1,5", 2, 200000, "2"], ["SP04", "1,4999", 1, 100000, "1"], ["SP04", "3", 3, 300000, "3"]]) for (const cach of ["gõ", "dán"]) {
    const t = `${ten} ${sp === "SP04" ? "miếng" : "kg"} ${cach} "${c}"`, pg = await mo(sp); await vao(pg, cach, c); ok(`${t}: còn trong ô đã ra ${tien}`, so(await chu(pg, TIEN)) === tien && so(await chu(pg, TONG)) === tien && !await pg.locator(LOI).count(), [await chu(pg, TIEN), await hien(pg, LUONG)]);
    await roi(pg); ok(`${t}: rời ô thì ô là "${sau}", tiền không đổi`, await hien(pg, LUONG) === sau && so(await chu(pg, TONG)) === tien, [await hien(pg, LUONG), await chu(pg, TONG)]); await pg.click("#save-order"); await xong(pg); ok(`${t}: gửi ${kg}`, dong(pg)[0].qty_ordered === kg, dong(pg)); await pg.close(); }
  for (const [c, chuLoi] of [["1.500", /1,5 hay 1500/], ["12.345", /12,345 hay 12345/], ["1.234,5", /Không đọc được "1\.234,5"/], ["1,2,3", /Không đọc được/], ["1..5", /Không đọc được/], ["abc", /Không đọc được "abc"/], ["-2", /Không đọc được "-2"/], ["1 5", /Không đọc được "1 5"/]]) for (const cach of ["gõ", "dán"]) for (const luu of ["bấm", "còn trong ô"]) {
    const t = `${ten} ${cach} "${c}" rồi ${luu === "bấm" ? "rời ô, bấm Lưu" : "Lưu khi còn trong ô"}`, pg = await mo("SP01"); await vao(pg, cach, c); if (luu === "bấm") { await roi(pg); await pg.click("#save-order"); } else await pg.evaluate(() => document.getElementById("save-order").click()); await pg.waitForTimeout(150);
    ok(`${t}: báo tại ô, giữ nguyên chữ, 0 lệnh ghi`, !pg.gui.length && await hien(pg, LUONG) === c && chuLoi.test(await pg.locator(LOI).innerText().catch(() => "")) && await pg.evaluate(() => document.activeElement.dataset.qty) === "0", [pg.gui.length, await hien(pg, LUONG), await pg.locator(LOI).allInnerTexts()]);
    if (cach === "dán" && luu === "bấm") { await pg.click('[data-sku="SP02"]'); await pg.waitForTimeout(80); ok(`${t}: thêm món khác thì chữ sai và lời báo vẫn còn`, await hien(pg, LUONG) === c && await pg.locator(LOI).count() === 1, await hien(pg, LUONG)); await go(pg, LUONG, "2,5"); await roi(pg); ok(`${t}: sửa đúng thì hết báo`, !await pg.locator(LOI).count()); await pg.click("#save-order"); await xong(pg); ok(`${t}: rồi lưu 2,5 kg`, dong(pg)[0].qty_ordered === 2.5, dong(pg)); }
    await pg.close(); }
  const pg = await mo("SP01"); await vao(pg, "gõ", "abc"); await pg.click('[data-step="0"][data-d="0.5"]'); await pg.waitForTimeout(80); ok(`${ten}: chữ sai rồi bấm + thì ô về số, hết báo`, /^\d+(,5)?$/.test(await hien(pg, LUONG)) && !await pg.locator(LOI).count(), await hien(pg, LUONG)); return pg;
};
(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  try { for (const [ten, bai] of Object.entries(BAI)) { if (process.env.HH86_MUC && process.env.HH86_MUC !== ten) continue;
    for (const [w, h] of [[390, 844], [1440, 900]]) for (const iphone of [true, false]) { const t = `${ten} ${w} ${iphone ? "iPhone" : "Chrome"}`;
      await thu(t, async () => { const pg = await bai(browser, w, h, iphone, t); if (pg) { ok(`${t}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); } }); } }
  } finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử Ô tiền của đơn đang nhập trên iPhone: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
