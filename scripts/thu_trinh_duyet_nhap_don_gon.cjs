// Bộ thử "Nhập đơn gọn và ô tiền có dấu chấm" (22/12/2026). App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// Phần G: nội dung GỬI ĐI phải y nguyên từng ký tự như trước khi có dấu chấm; chạy phần này trên bản cũ bằng HH86_APP=<app cũ> HH86_CU=1 để so,
// HH86_GHI=<tệp> ghi lại từng lệnh gửi đi (mã ngẫu nhiên thay bằng <mã>) để so từng ký tự giữa hai bản.
// Chạy: node scripts/thu_trinh_duyet_nhap_don_gon.cjs
const { chromium } = require("playwright");
const { taoMay, mo } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8797, CU = process.env.HH86_CU === "1";
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); } };
const thu = async (ten, viec) => { try { await viec(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).split("\n")[0]); } };
const hien = (pg, chon) => pg.$eval(chon, e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(e));   // chữ người dùng nhìn thấy
const doc = (pg, chon) => pg.$eval(chon, e => e.value);   // giá trị app đọc
const moDon = async (pg, sp) => { await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); await pg.click('[data-pick="c3"]'); for (const s of sp) await pg.click(`[data-sku="${s}"]`); };
const moGiaVon = async (pg, i) => { if (!CU) await pg.click(`[data-ctoggle="${i}"]`); };
const go = async (pg, chon, chu) => { await pg.click(chon); await pg.keyboard.press("Control+A"); await pg.keyboard.type(chu); await pg.keyboard.press("Tab"); await pg.waitForTimeout(80); };

// ---------- G. Lưu một đơn đủ các ô tiền, chặn lại xem từng lệnh gửi đi ----------
async function guiDi(browser, w, h) {
  await thu("G " + w, async () => {
    const gui = []; const pg = await mo(browser, PORT, w, h, { nut: (bang, pt, x, q) => {
      // Như máy chủ thật (private.order_lines_auto_cost): thêm dòng hàng là giá vốn sản phẩm được điền ngay cho dòng đó.
      if (pt === "GET" && bang === "order_line_costs" && q.get("order_line_id")) return { status: 200, json: gui.filter(g => g[0] === "order_lines").flatMap(g => JSON.parse(g[1])).map((r, i) => { const c = pg.T.product_costs.find(k => k.sku === r.sku); return c && { id: i + 1, order_line_id: r.id, unit_cost: c.cost, note: null }; }).filter(Boolean) };
      if (pt === "GET") return bang === "receivable_balances" && q.get("customer_id") ? { status: 200, json: [{ total_outstanding: 2000000 }] } : null;
      if (pt !== "POST" && pt !== "PATCH") return null; if (!["orders", "order_lines", "order_line_costs", "order_expenses", "payments"].includes(bang)) return null;
      gui.push([bang, JSON.stringify(x)]);
      if (bang === "orders") return { status: pt === "POST" ? 201 : 200, json: { order_no: 999, grand_total: 2000000 } };
      if (bang === "payments") return { status: 201, json: { status: "confirmed" } };
      return { status: 201, json: Array.isArray(x) ? x.map((r, i) => ({ id: r.id || i + 1 })) : { id: "mau-1" } }; } });
    await moDon(pg, ["SP01", "SP03"]);
    await go(pg, '[data-price="0"]', "1375000"); await go(pg, '[data-price="1"]', "90500");
    await moGiaVon(pg, 0); await go(pg, '[data-cost="0"]', "1100000"); await pg.fill('[data-cnote="0"]', "Nguyên liệu mẫu"); await pg.keyboard.press("Tab");
    await pg.selectOption("#shipping-payer", "shop"); await go(pg, "#shipping-cost", "35000"); await go(pg, "#order-discount", "15000");
    await pg.selectOption("#exp-kind", { index: 0 }); await go(pg, "#exp-amount", "12000"); await pg.fill("#exp-note", "Túi mẫu"); await pg.click("#exp-add");
    await pg.check("#delivered-now"); await pg.check("#paid-now"); await go(pg, "#paid-amount", "1250000"); await pg.click('#paid-method [data-pm="cash"]');
    if (!CU) ok(`G ${w}: các ô hiện dấu chấm`, JSON.stringify(await Promise.all(['[data-price="0"]', '[data-price="1"]', '[data-cost="0"]', "#shipping-cost", "#order-discount", "#paid-amount"].map(c => hien(pg, c)))) === JSON.stringify(["1.375.000", "90.500", "1.100.000", "35.000", "15.000", "1.250.000"]));
    await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])").catch(async () => ok(`G ${w}: lưu được đơn`, false, await pg.locator("#save-error").innerText().catch(() => ""))); const cua = b => gui.filter(x => x[0] === b).map(x => x[1]);
    if (process.env.HH86_GHI) require("fs").appendFileSync(process.env.HH86_GHI, gui.map(x => w + " " + x.join(" ").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<mã>")).join("\n") + "\n");
    const don = cua("orders")[0], dong = cua("order_lines")[0], von = cua("order_line_costs")[0], phi = cua("order_expenses")[0], thuT = cua("payments")[0];
    ok(`G ${w}: đơn gửi đúng chiết khấu, cước, dạng số nguyên`, /"shipping_cost":35000[,}]/.test(don) && /"discount_total":15000[,}]/.test(don), don);
    ok(`G ${w}: dòng hàng gửi đúng đơn giá`, /"unit_price":1375000[,}]/.test(dong) && /"unit_price":90500[,}]/.test(dong), dong);
    ok(`G ${w}: giá vốn, ghi chú gửi đúng, chỉ dòng đã sửa`, /"unit_cost":1100000[,}]/.test(von) && /"note":"Nguyên liệu mẫu"/.test(von) && JSON.parse(von).length === 1, von);
    ok(`G ${w}: chi phí phát sinh gửi đúng`, /"amount":12000[,}]/.test(phi) && /"note":"Túi mẫu"/.test(phi), phi);
    ok(`G ${w}: khoản khách trả gửi đúng`, /"amount":1250000[,}]/.test(thuT) && /"so_du_luc_mo":2000000[,}]/.test(thuT), thuT);
    ok(`G ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("G hồ sơ " + w, async () => {   // ghi khoản trả từ hồ sơ: để nguyên số tự điền, rồi một khoản gõ tay
    const gui = []; const pg = await mo(browser, PORT, w, h, { nut: (bang, pt, x) => { if (bang === "payments" && pt === "POST") gui.push(JSON.stringify(x)); return null; } });
    await pg.click('.tab[data-screen="customers"]'); await pg.click('li.card[data-id="c1"]');
    await pg.click('#sheet [data-pay="c1"]'); if (!CU) ok(`G hồ sơ ${w}: số nợ tự điền có dấu chấm`, await hien(pg, "#pay-amount") === "1.567.500", await hien(pg, "#pay-amount"));
    await go(pg, "#pay-amount", "567500"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForSelector("#sheet .notice");
    await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="transfer"]'); await pg.click("#pay-save"); await pg.waitForTimeout(600);
    ok(`G hồ sơ ${w}: hai khoản gửi đúng số nguyên và số dư lúc mở`, gui.length === 2 && /"amount":567500[,}]/.test(gui[0]) && /"so_du_luc_mo":1567500[,}]/.test(gui[0]) && /"amount":1000000[,}]/.test(gui[1]) && /"so_du_luc_mo":1000000[,}]/.test(gui[1]), gui);
    ok(`G hồ sơ ${w}: khách hết nợ`, pg.T.receivable_balances.filter(b => b.customer_id === "c1").every(b => b.total_outstanding === 0)); await pg.close();
  });
}
// ---------- C. Gõ, xóa, dán trong ô tiền ----------
async function goTien(browser) {
  await thu("C", async () => {
    const pg = await mo(browser, PORT, 1440, 900); await pg.click('.tab[data-screen="customers"]'); await pg.click('li.card[data-id="c1"]'); await pg.click('#sheet [data-pay="c1"]');
    const o = "#pay-amount", ca = async (ten, viec, thay, gt) => { await pg.fill(o, ""); await viec(); const x = [await hien(pg, o), await doc(pg, o)]; ok("C " + ten, x[0] === thay && x[1] === gt, x); }, phim = k => pg.keyboard.press(k);
    const dan = chu => pg.evaluate(c => document.execCommand("insertText", false, c), chu);
    await ca("gõ liền", async () => { await pg.click(o); await pg.keyboard.type("1567500"); }, "1.567.500", "1567500");
    await ca("gõ kèm dấu chấm", async () => { await pg.click(o); await pg.keyboard.type("1.500.000"); }, "1.500.000", "1500000");
    await ca("gõ lẫn chữ", async () => { await pg.click(o); await pg.keyboard.type("12a00e0"); }, "12.000", "12000");
    await ca("xóa cuối", async () => { await pg.click(o); await pg.keyboard.type("1567500"); await phim("Backspace"); }, "156.750", "156750");
    await ca("sửa ở giữa, con trỏ không nhảy", async () => { await pg.click(o); await pg.keyboard.type("1567500"); for (let i = 0; i < 4; i++) await phim("ArrowLeft"); await phim("Backspace"); await pg.keyboard.type("89"); }, "15.689.500", "15689500");
    await ca("số 0 ở đầu", async () => { await pg.click(o); await pg.keyboard.type("0050000"); }, "50.000", "50000");
    await ca("số âm vẫn là số âm (không biến thành dương)", async () => { await pg.click(o); await pg.keyboard.type("-5000"); }, "-5.000", "-5000");
    await ca("dán có dấu chấm", async () => { await pg.click(o); await dan("1.250.000"); }, "1.250.000", "1250000");
    await ca("dán số lẻ: không đoán thành số lớn", async () => { await pg.click(o); await dan("12.5"); }, "12.5", "12.5");
    await ca("dán có chữ đ", async () => { await pg.click(o); await dan("1.250.000 đ"); }, "1.250.000", "1250000");
    await ca("dán chèn vào số đang có", async () => { await pg.click(o); await pg.keyboard.type("1000"); await dan("500"); }, "1.000.500", "1000500");
    await ca("chọn hết rồi dán thay", async () => { await pg.click(o); await pg.keyboard.type("1000"); await phim("Control+A"); await dan("2.500.000"); }, "2.500.000", "2500000");
    // Xóa ngay cạnh dấu chấm (Codex e80de0e..8083164 lỗi 3): dấu chấm do app thêm, nên phải xóa chữ số bên cạnh.
    const toi = n => pg.evaluate(([c, i]) => document.querySelector(c).setSelectionRange(i, i), [o, n]), tro = () => pg.$eval(o, e => e.selectionStart);
    await ca("Backspace ngay sau dấu chấm", async () => { await pg.click(o); await pg.keyboard.type("1567500"); await toi(6); await phim("Backspace"); }, "156.500", "156500"); ok("C Backspace sau dấu chấm: con trỏ đúng chỗ", await tro() === 3 || await tro() === 4, await tro());
    await ca("Backspace hai lần liền qua dấu chấm", async () => { await pg.click(o); await pg.keyboard.type("1567500"); await toi(6); await phim("Backspace"); await phim("Backspace"); }, "15.500", "15500");
    await ca("Delete ngay trước dấu chấm", async () => { await pg.click(o); await pg.keyboard.type("1567500"); await toi(5); await phim("Delete"); }, "156.700", "156700");
    await ca("Delete hai lần liền qua dấu chấm", async () => { await pg.click(o); await pg.keyboard.type("1567500"); await toi(1); await phim("Delete"); await phim("Delete"); }, "17.500", "17500");
    // Dán thật bằng Ctrl+V (có beforeinput), và sửa tay chữ sai. Không bao giờ đoán số (Codex e80de0e..8083164 lỗi 1).
    await pg.context().grantPermissions(["clipboard-read", "clipboard-write"]); const dan2 = async c => { await pg.evaluate(x => navigator.clipboard.writeText(x), c); await phim("Control+V"); };
    const sai = () => pg.locator("#pay [data-money-err]").count();
    for (const c of ["200,000", "200.000,00", "200000 VND", "200.00", "1.5", "200\t300", "abc"]) { await ca(`Ctrl+V "${c}": giữ nguyên chữ`, async () => { await pg.click(o); await pg.keyboard.type("919600"); await phim("Control+A"); await dan2(c); }, c.replace("\t", "\t"), /^\d+\.\d+$/.test(c) ? c : ""); ok(`C Ctrl+V "${c}": báo tại ô`, await sai() === 1); }
    await ca("Ctrl+V 200 000", async () => { await pg.click(o); await dan2(" 200 000 đ\n"); }, "200.000", "200000"); ok("C Ctrl+V số đúng: không báo", await sai() === 0);
    await ca("Ctrl+V chèn 1.5 vào giữa số: không ra số khác", async () => { await pg.click(o); await pg.keyboard.type("2000"); await dan2("1.5"); }, "2.0001.5", "");
    await ca("chữ sai rồi tự xóa dấu phẩy: ra đúng số đang thấy", async () => { await pg.click(o); await dan2("200,000"); for (let i = 0; i < 3; i++) await phim("ArrowLeft"); await phim("Backspace"); }, "200.000", "200000");
    await ca("chữ sai rồi gõ thêm: vẫn là chữ sai, không tự bỏ dấu phẩy", async () => { await pg.click(o); await dan2("200,00"); await pg.keyboard.type("0"); }, "200,000", ""); ok("C chữ sai rồi gõ thêm: vẫn báo", await sai() === 1);
    await ca("để trống", async () => {}, "", "");
    // Bôi đen riêng dấu chấm rồi cắt hoặc xóa: số không đổi (Codex 8083164..a073733 lỗi 1). Lượt hai: trình duyệt không báo beforeinput.
    const boi = (a, b) => pg.evaluate(([c, x, y]) => document.querySelector(c).setSelectionRange(x, y), [o, a, b]), so = async () => { await pg.click(o); await pg.keyboard.type("1250000"); };
    for (const cu of [false, true]) { const luot = cu ? " (không có beforeinput)" : "";
      if (cu) await pg.evaluate(() => addEventListener("beforeinput", e => e.stopImmediatePropagation(), true));
      for (const k of ["Control+X", "Backspace", "Delete"]) for (const v of [1, 5]) await ca(`bôi đen dấu chấm thứ ${v === 1 ? 1 : 2}, ${k}${luot}`, async () => { await so(); await boi(v, v + 1); await phim(k); }, "1.250.000", "1250000");
      await ca("bôi đen dấu chấm rồi Backspace hai lần: lần hai mới xóa chữ số" + luot, async () => { await so(); await boi(5, 6); await phim("Backspace"); await phim("Backspace"); }, "125.000", "125000");
      await ca("bôi đen dấu chấm và một chữ số, cắt" + luot, async () => { await so(); await boi(1, 3); await phim("Control+X"); }, "150.000", "150000");
      await ca("bôi đen hết, cắt" + luot, async () => { await so(); await boi(0, 9); await phim("Control+X"); }, "", "");
      await ca("không bôi đen, Backspace cạnh dấu chấm vẫn xóa chữ số" + luot, async () => { await so(); await toi(6); await phim("Backspace"); }, "125.000", "125000");
    }
    ok("C: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
}
// ---------- X. Chi phí gõ dở của đơn trước không sang đơn mới (Codex 8083164..a073733 lỗi 4) ----------
async function chiPhiDo(browser, w, h) {
  for (const so of ["200,000", "35000"]) for (const duong of ["hồ sơ khách khác", "lưu xong nhập đơn mới"]) await thu(`X ${w} ${so} ${duong}`, async () => {
    let don = 0; const pg = await mo(browser, PORT, w, h, { nut: (bang, pt, x) => { if (pt !== "POST" && pt !== "PATCH" || !/^(orders|order_lines|order_line_costs)$/.test(bang)) return null;
      if (bang === "orders" && pt === "POST") don++; return bang === "orders" ? { status: pt === "POST" ? 201 : 200, json: { order_no: 990 + don, grand_total: 380000 } } : { status: 201, json: x.map((r, i) => ({ id: r.id || i + 1 })) }; } }), ten = `X ${w}, ${so}, ${duong}`;
    await moDon(pg, ["SP01"]);
    if (duong === "lưu xong nhập đơn mới") { await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); await pg.evaluate(() => { document.getElementById("exp-note").value = "Ghi chú mẫu cũ"; }); }
    await pg.evaluate(c => { const e = document.getElementById("exp-amount"); e.focus(); document.execCommand("insertText", false, c); document.getElementById("exp-note").value = "Ghi chú mẫu cũ"; }, so);
    if (duong === "lưu xong nhập đơn mới") await pg.click("#saved [data-again]");
    else { await pg.click('.tab[data-screen="customers"]'); await pg.click('li.card[data-id="c2"]'); await pg.click('#sheet [data-order="c2"]'); }
    await pg.waitForTimeout(150); const x = [await hien(pg, "#exp-amount"), await hien(pg, "#exp-note"), await pg.locator("#screen-order [data-money-err]").count(), await pg.isVisible("#exp-error")];
    ok(`${ten}: đơn mới có ô chi phí trống, không báo sai`, JSON.stringify(x) === JSON.stringify(["", "", 0, false]), x);
    const truoc = don; if (duong !== "hồ sơ khách khác") { await pg.click("#pick-customer"); await pg.click('[data-pick="c2"]'); } await pg.click('[data-sku="SP01"]'); await pg.click("#save-order"); await pg.waitForTimeout(700);
    ok(`${ten}: lưu được đơn mới`, don === truoc + 1, [truoc, don]); ok(`${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu(`X ${w} cùng đơn`, async () => {   // vẫn đơn đó: sang màn khác rồi quay lại, đổi khách thì chi phí gõ dở còn, và vẫn chặn lưu
    const pg = await mo(browser, PORT, w, h); await moDon(pg, ["SP01"]); await pg.evaluate(() => { const e = document.getElementById("exp-amount"); e.focus(); document.execCommand("insertText", false, "200,000"); });
    await pg.click('.tab[data-screen="report"]'); await pg.click('.tab[data-screen="order"]'); ok(`X ${w} cùng đơn: chi phí gõ dở còn nguyên`, await hien(pg, "#exp-amount") === "200,000", await hien(pg, "#exp-amount")); await pg.close();
  });
}
// ---------- K. Đơn mới: gõ chi phí là lãi đổi ngay; lưu thì nhắc khoản chưa bấm Thêm rồi mới gửi (chủ chốt 22/12/2026) ----------
async function chiPhiGo(browser, w, h) {
  const moK = async (tuy = {}) => { const gui = [], pg = await mo(browser, PORT, w, h, { role: tuy.role, nut: (bang, pt, x) => {
      if (pt !== "POST" && pt !== "PATCH" || !/^(orders|order_lines|order_line_costs|order_expenses)$/.test(bang)) return null; gui.push([bang, pt, x]);
      const h1 = tuy.hong && tuy.hong(bang, pt, gui.filter(g => g[0] === bang && g[1] === pt).length); if (h1) return h1;
      if (bang === "orders") return { status: pt === "POST" ? 201 : 200, json: { order_no: 999, grand_total: 380000 } };
      return { status: 201, json: Array.isArray(x) ? x.map((r, i) => ({ id: r.id || i + 1 })) : { id: "mau-1" } }; } });
    pg.gui = gui; await moDon(pg, ["SP01"]); return pg; };
  const lai = pg => pg.$eval("#totals [data-profit-total]", e => Number(e.textContent.replace(/−/g, "-").replace(/[^\d-]/g, ""))), goChu = (pg, o, c) => pg.locator(o).pressSequentially(c);
  const hoi = pg => pg.evaluate(() => { const e = document.getElementById("exp-ask"); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { chu: e.textContent.replace(/\s+/g, " "), trong: r.top >= 0 && r.bottom <= innerHeight + 1 && r.height > 0 }; });
  const luu = pg => pg.click("#save-order", { timeout: 1500 }), dongY = async pg => { await pg.waitForTimeout(650); await pg.click("#exp-ask-yes", { timeout: 1500 }); await pg.waitForSelector("#saved:not([hidden])", { timeout: 3000 }).catch(() => null); };
  const phi = pg => pg.gui.filter(g => g[0] === "order_expenses").map(g => g[2].kind + " " + g[2].amount), don = pg => pg.gui.filter(g => g[0] === "orders" && g[1] === "POST").length;
  await thu(`K ${w} lãi`, async () => {
    const pg = await moK(), l0 = await lai(pg); await goChu(pg, "#exp-amount", "20000"); const l1 = await lai(pg);
    ok(`K ${w}: gõ 20.000 là lãi giảm đúng 20.000, chưa bấm Thêm`, l1 === l0 - 20000, [l0, l1]);
    await pg.click("#exp-add"); const l2 = await lai(pg); ok(`K ${w}: bấm Thêm thì khoản vào danh sách, lãi không trừ hai lần`, l2 === l0 - 20000 && await pg.locator("#expense-list [data-exprm]").count() === 1 && await hien(pg, "#exp-amount") === "", l2);
    await goChu(pg, "#exp-amount", "5000"); ok(`K ${w}: khoản thứ hai đang gõ cũng tính ngay`, await lai(pg) === l0 - 25000, await lai(pg));
    await pg.fill("#exp-amount", ""); ok(`K ${w}: xóa ô thì lãi trở lại`, await lai(pg) === l0 - 20000, await lai(pg));
    for (const sai of ["200,000", "-5000", "0"]) { await pg.evaluate(c => { const e = document.getElementById("exp-amount"); e.focus(); e.select(); document.execCommand("insertText", false, c); }, sai);
      ok(`K ${w}: số sai "${sai}" không tính vào lãi`, await lai(pg) === l0 - 20000, await lai(pg)); await luu(pg); await pg.waitForTimeout(150); ok(`K ${w}: số sai "${sai}" thì báo, chưa lưu, chưa hỏi`, !pg.gui.length && !await hoi(pg) && (await pg.isVisible("#exp-error") || await pg.locator("#expense-block [data-money-err]").count() > 0), pg.gui.length); }
    ok(`K ${w} lãi: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); });
  await thu(`K ${w} nhắc`, async () => {
    const pg = await moK(); await pg.selectOption("#exp-kind", "ice"); await goChu(pg, "#exp-amount", "12000"); await pg.fill("#exp-note", "Đá mẫu"); await luu(pg); await pg.waitForTimeout(150); let x = await hoi(pg);
    ok(`K ${w}: bấm Lưu thì nhắc đúng loại, số tiền, ghi chú, thấy ngay trên màn, chưa gửi gì`, !!x && x.trong && /Đá 12\.000 đ · Đá mẫu/.test(x.chu) && !pg.gui.length, [x, pg.gui.length]);
    if (process.env.HH86_ANH) await pg.screenshot({ path: `${process.env.HH86_ANH}/nhac_${w}.png` });
    await pg.click("#exp-ask-no", { timeout: 1500 }); ok(`K ${w}: Quay lại sửa thì còn nguyên khoản đang gõ, con trỏ ở ô đó, nút Lưu trở lại`, !await hoi(pg) && await hien(pg, "#exp-amount") === "12.000" && await pg.evaluate(() => document.activeElement.id) === "exp-amount" && await pg.isVisible("#save-order") && !pg.gui.length);
    await luu(pg); await pg.waitForTimeout(100); await pg.press("#exp-amount", "End"); await goChu(pg, "#exp-amount", "0"); ok(`K ${w}: sửa số trong lúc đang hỏi thì lời nhắc số cũ đóng lại`, !await hoi(pg) && await pg.isVisible("#save-order"));
    await luu(pg); x = await hoi(pg); ok(`K ${w}: hỏi lại theo số mới`, !!x && /120\.000 đ/.test(x.chu), x); await dongY(pg);
    ok(`K ${w}: đồng ý thì ghi đúng một đơn, một chi phí`, don(pg) === 1 && JSON.stringify(phi(pg)) === '["ice 120000"]' && pg.gui.find(g => g[0] === "order_expenses")[2].note === "Đá mẫu", [don(pg), phi(pg)]);
    ok(`K ${w} nhắc: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); });
  await thu(`K ${w} thiếu ghi chú`, async () => {
    const pg = await moK(); await pg.selectOption("#exp-kind", "other"); await goChu(pg, "#exp-amount", "9000"); await luu(pg); await pg.waitForTimeout(150);
    ok(`K ${w}: loại Khác thiếu ghi chú thì báo như bấm Thêm, chưa lưu, con trỏ ở ô ghi chú`, !pg.gui.length && !await hoi(pg) && /phải có ghi chú/.test(await pg.locator("#exp-error").innerText()) && await pg.evaluate(() => document.activeElement.id) === "exp-note");
    await pg.fill("#exp-note", "Mẫu"); await luu(pg); await dongY(pg); ok(`K ${w}: thêm ghi chú rồi lưu được`, don(pg) === 1 && phi(pg).join() === "other 9000", phi(pg)); await pg.close(); });
  await thu(`K ${w} bấm đúp`, async () => {
    const pg = await moK(); await goChu(pg, "#exp-amount", "20000"); await pg.click("#exp-add"); await goChu(pg, "#exp-amount", "7000");
    const cho = await pg.locator("#save-order").boundingBox(); await pg.locator("#save-order").dblclick({ timeout: 1500 }); await pg.waitForTimeout(200); await pg.mouse.click(cho.x + cho.width / 2, cho.y + cho.height / 2); const x = await hoi(pg);
    ok(`K ${w}: bấm đúp nút Lưu thì vẫn chỉ hỏi, chưa gửi gì`, !!x && !pg.gui.length, [x, pg.gui.length]); await pg.waitForTimeout(650); await pg.locator("#exp-ask-yes").dblclick({ timeout: 1500 }); await pg.waitForSelector("#saved:not([hidden])"); await pg.waitForTimeout(300);
    ok(`K ${w}: bấm đúp nút đồng ý thì một đơn, hai chi phí đúng (đã thêm và đang gõ)`, don(pg) === 1 && phi(pg).join() === "foam 20000,foam 7000", [don(pg), phi(pg)]); await pg.close(); });
  await thu(`K ${w} hỏng rồi lưu lại`, async () => {
    const pg = await moK({ hong: (bang, pt, lan) => bang === "orders" && pt === "POST" && lan === 1 ? { status: 400, json: { code: "P0001", message: "HH86_MAU", details: null, hint: null } } : null });
    await goChu(pg, "#exp-amount", "7000"); await luu(pg); await dongY(pg).catch(() => null); await pg.waitForTimeout(300); const ds = await pg.locator("#expense-list [data-exprm]").count();
    ok(`K ${w}: lần lưu bị từ chối thì khoản nằm một lần trong danh sách, ô gõ trống`, ds === 1 && await hien(pg, "#exp-amount") === "", ds); await luu(pg); await pg.waitForSelector("#saved:not([hidden])");
    ok(`K ${w}: lưu lại thì ghi đúng một chi phí`, phi(pg).join() === "foam 7000", phi(pg)); await pg.close(); });
  await thu(`K ${w} chưa rõ`, async () => {
    const pg = await moK({ hong: bang => bang === "order_expenses" ? { status: 504 } : null }); await goChu(pg, "#exp-amount", "7000"); await luu(pg); await pg.waitForTimeout(650); await pg.click("#exp-ask-yes", { timeout: 1500 }); await pg.waitForTimeout(900);
    const n = phi(pg).length; ok(`K ${w}: chi phí chưa rõ thì báo chưa rõ, khóa nút Lưu, không gửi thêm`, n === 1 && don(pg) === 1 && await pg.isDisabled("#save-order") && /[Cc]hưa rõ/.test(await pg.locator("#save-error").innerText()), [n, don(pg)]); await pg.close(); });
  await thu(`K ${w} không có chi phí, nhân viên`, async () => {
    for (const role of ["owner", "sales"]) { const pg = await moK({ role }); await luu(pg); await pg.waitForSelector("#saved:not([hidden])"); ok(`K ${w} ${role}: không gõ chi phí thì lưu thẳng, không hỏi`, don(pg) === 1 && !phi(pg).length); await pg.close(); } });
}
// ---------- V. Giá vốn thu gọn một dòng ----------
async function giaVon(browser, w, h) {
  await thu("V " + w, async () => {
    const pg = await mo(browser, PORT, w, h, { truoc: T => { T.product_costs = T.product_costs.filter(x => x.sku !== "SP03"); } }); await moDon(pg, ["SP01", "SP02", "SP03"]);
    const dau = i => pg.locator("#order-lines .cost-head").nth(i).innerText();
    ok(`V ${w}: thu gọn sẵn, không ô nào mở`, await pg.locator("#order-lines [data-cost]:visible").count() === 0 && /Giá vốn 300\.000 đ\/kg/.test(await dau(0)) && /Lãi: 80\.000 đ\/kg/.test(await dau(0)), await dau(0));
    ok(`V ${w}: thiếu giá vốn vẫn báo khi thu gọn`, /Chưa có giá vốn/.test(await dau(2)) && await pg.locator("#order-lines .cost-head .warn-text").nth(0).isVisible(), await dau(2));
    await go(pg, '[data-price="1"]', "1000"); ok(`V ${w}: bán lỗ vẫn báo đỏ khi thu gọn`, /Bán lỗ/.test(await dau(1)) && await pg.locator("#order-lines [data-loss]").isVisible(), await dau(1));
    await pg.click('[data-ctoggle="0"]'); await go(pg, '[data-cost="0"]', "250000"); await pg.fill('[data-cnote="0"]', "Ghi chú mẫu"); await pg.click('[data-ctoggle="0"]');
    if (await pg.isVisible('[data-cost="0"]')) await pg.click('[data-ctoggle="0"]');
    ok(`V ${w}: sửa rồi thu gọn: số mới, lãi mới và ghi chú còn`, /250\.000/.test(await dau(0)) && /130\.000/.test(await dau(0)) && /Ghi chú mẫu/.test(await dau(0)), await dau(0));
    await pg.click('[data-remove="1"]'); ok(`V ${w}: bỏ một dòng, dòng khác giữ đúng giá vốn`, /250\.000/.test(await dau(0)) && /Chưa có giá vốn/.test(await dau(1)));
    ok(`V ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
}
// ---------- D. Điện thoại: tổng tiền và nút Lưu dính đáy ----------
async function dinhDay(browser, w, h) {
  await thu("D " + w, async () => {
    const pg = await mo(browser, PORT, w, h); const hop = c => pg.$eval(c, e => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; });
    await pg.click('.tab[data-screen="order"]'); ok(`D ${w}: chưa có gì thì nút Lưu khóa, nói rõ cần gì`, await pg.isDisabled("#save-order") && await pg.isVisible("#save-hint") && !(await pg.isVisible("#save-total")));
    await moDon(pg, ["SP01", "SP02", "SP03", "SP04"]); const menu = await hop(".tabbar"), cao = await pg.evaluate(() => document.documentElement.scrollHeight);
    const trungNhau = [], che = [];
    for (let y = 0; y <= cao; y += 200) { await pg.evaluate(y => scrollTo(0, y), y); const n = await hop("#save-order"), b = await hop("#save-bar"); if (n.t < 0 || n.b > menu.t + 1 || b.b > menu.t + 1) che.push([y, n, menu.t]);
      if (await pg.innerText("#save-total b") !== await pg.evaluate(() => document.getElementById("grand-total").textContent)) trungNhau.push(y); }
    ok(`D ${w}: cuộn tới đâu nút Lưu cũng nằm trọn trên menu`, !che.length, che.slice(0, 2)); ok(`D ${w}: tổng trên thanh bằng tổng của đơn`, !trungNhau.length);
    // Bấm vào ô nào thì ô đó không nằm dưới thanh hay menu.
    const khuat = []; for (const c of ['[data-price="3"]', "#delivery-place", "#order-discount", "#exp-amount", "#exp-note", "#surcharge-rate"]) { await pg.evaluate(() => scrollTo(0, 0)); await pg.focus(c); await pg.waitForTimeout(60); const o = await hop(c), b = await hop("#save-bar"); if (o.b > b.t + 1 || o.t < 0) khuat.push([c, o, b.t]); }
    ok(`D ${w}: ô đang nhập không bị thanh che`, !khuat.length, khuat);
    await pg.evaluate(() => scrollTo(0, 99999)); await pg.waitForTimeout(60); const tt = await hop("#totals"), b = await hop("#save-bar"); ok(`D ${w}: cuối trang thấy trọn khối tổng tiền phía trên thanh`, tt.b <= b.t + 1, [tt, b]);
    await pg.check("#paid-now"); await pg.evaluate(() => scrollTo(0, 0)); await pg.click("#save-order"); const l = await hop("#save-error"); ok(`D ${w}: bấm Lưu ở đầu màn, lời báo lỗi hiện ngay trên nút`, await pg.isVisible("#save-error") && l.t > 0 && l.b <= (await hop("#save-order")).t + 1, l);
    ok(`D ${w}: không tràn ngang`, await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await pg.close();
  });
}
// ---------- N. Số nhỏ cạnh mục Hôm nay ----------
async function soDem(browser) {
  for (const [w, h] of [[390, 844], [1440, 900]]) await thu("N " + w, async () => {
    const pg = await mo(browser, PORT, w, h), so = () => pg.$$eval("#tab-counts .tab-n", es => es.map(e => [e.classList.contains("ap") ? "duyệt" : "gọi", e.textContent, e.getAttribute("aria-label")]));
    const a = await so(), goi = (await pg.innerText('[data-tg="all"] .count')).trim(); ok(`N ${w}: bằng số trên màn Hôm nay`, a.length === 2 && a[0][0] === "duyệt" && a[0][1] === "1" && a[1][1] === goi && /khách cần gọi/.test(a[1][2]), [a, goi]);
    await pg.locator("#today-list [data-remind], #today-list .task-actions button").first().click(); await pg.waitForTimeout(700); const b = await so(), goi2 = (await pg.innerText('[data-tg="all"] .count')).trim();
    ok(`N ${w}: ghi "Đã nhắc" xong thì số đổi theo`, b[1][1] === goi2 && +goi2 === +goi - 1, [b, goi2]);
    const r = await pg.$eval("#tab-counts", e => { const x = e.getBoundingClientRect(), c = e.parentElement.getBoundingClientRect(); return x.left >= c.left - 1 && x.right <= c.right + 1 && x.top >= c.top; }); ok(`N ${w}: số nằm gọn trong mục`, r); await pg.close();
  });
  await thu("N bán hàng", async () => { const pg = await mo(browser, PORT, 1440, 900, { role: "sales" }); ok("N bán hàng: không thấy số chờ duyệt", await pg.locator("#tab-counts .ap").count() === 0 && await pg.locator("#tab-counts .call").count() === 1); await pg.close(); });
}
(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  try { await guiDi(browser, 1440, 900); await guiDi(browser, 390, 844);
    if (!CU) { await goTien(browser); await giaVon(browser, 1440, 900); await giaVon(browser, 390, 844); await chiPhiDo(browser, 1440, 900); await chiPhiDo(browser, 390, 844); await chiPhiGo(browser, 1440, 900); await chiPhiGo(browser, 390, 844); await dinhDay(browser, 390, 844); await dinhDay(browser, 360, 640); await soDem(browser); } }
  finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử trình duyệt Nhập đơn gọn, ô tiền có dấu chấm: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
