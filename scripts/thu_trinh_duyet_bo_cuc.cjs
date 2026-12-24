// Bộ thử bố cục (22/12/2026): app THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs), ở cỡ máy tính và điện thoại.
// Phần B: bố cục từng màn ở các cỡ. Phần A: hồ sơ khách mở cùng danh sách ở máy tính thì số trên hồ sơ phải đổi theo dữ liệu mới.
// Chạy: node scripts/thu_trinh_duyet_bo_cuc.cjs   (HH86_APP=thư mục app khác để thử trên bản cũ)
const { chromium } = require("playwright");
const { taoMay, mo } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8799;
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };
const tab = (pg, s) => pg.click(`.tab[data-screen="${s}"]`);
const khoa = () => { let mo; const p = new Promise(r => { mo = r; }); return { p, mo }; };
const thu = async (ten, viec) => { try { await viec(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).split("\n")[0]); } };

// ---------- A. Hồ sơ đang mở phải theo dữ liệu mới ----------
async function phanA(browser) {
  // A1. Bấm "Đã giao" ở Hôm nay, máy chủ trả lời chậm; trong lúc chờ mở hồ sơ khách đó và gõ dở ghi chú "Lệch".
  await thu("A1", async () => {
    const giu = khoa();
    const pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt) => { if (ten === "orders" && pt === "PATCH") await giu.p; } });
    const nut = '[data-dcust="c3"] [data-ddeliver]';
    await pg.click(nut); await pg.click(nut);
    await tab(pg, "customers"); await pg.click('li.card[data-id="c3"]');
    ok("A1: trước khi có trả lời, hồ sơ ghi không nợ", (await pg.innerText("#sheet .debt-big")).includes("Không nợ"));
    await pg.click("#sheet [data-bbad]"); await pg.fill("#sheet .bcheck-note", "Khách nói lệch 10 nghìn");
    await pg.evaluate(() => { document.getElementById("sheet-body").scrollTop = 60; });
    giu.mo();
    const no = pg.T.orders.find(o => o.id === "o2_0").grand_total;
    const dung = await pg.waitForFunction(so => document.querySelector("#sheet .debt-big").textContent.replace(/\D/g, "") === String(so), no, { timeout: 4000 }).then(() => true, () => false);
    ok("A1: hồ sơ đang mở hiện số nợ mới sau khi dữ liệu tải lại", dung, await pg.innerText("#sheet .debt-big"));
    ok("A1: số trên hồ sơ và trên danh sách là một", (await pg.innerText('li.card[data-id="c3"]')).includes(await pg.innerText("#sheet .debt-big")));
    ok("A1: hồ sơ không còn nút giao của đơn đã giao", await pg.locator('#sheet [data-deliver="o2_0"]').count() === 0);
    ok("A1: ghi chú đang gõ dở còn nguyên", await pg.inputValue("#sheet .bcheck-note") === "Khách nói lệch 10 nghìn");
    ok("A1: con trỏ vẫn ở ô ghi chú", await pg.evaluate(() => document.activeElement.className) === "bcheck-note");
    ok("A1: hồ sơ giữ chỗ đang cuộn", await pg.evaluate(() => document.getElementById("sheet-body").scrollTop) === 60);
    ok("A1: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
  // A2. Hồ sơ mở bên cạnh màn Hôm nay, bấm "Đã nhắc" ở danh sách: phần liên hệ trên hồ sơ có dòng mới.
  await thu("A2", async () => {
    const pg = await mo(browser, PORT, 1440, 900), viec = pg.locator("#today-list [data-task]:has([data-remind])").first(), id = await viec.getAttribute("data-task");
    await viec.locator("[data-toggle]").click(); await pg.click("#today-list [data-profile]");
    const truoc = await pg.locator("#sheet .contact-list li:not(.muted)").count();
    await pg.click(`#today-list [data-task="${id}"] [data-remind]`);
    const dung = await pg.waitForFunction(n => document.querySelectorAll("#sheet .contact-list li:not(.muted)").length === n + 1, truoc, { timeout: 4000 }).then(() => true, () => false);
    ok("A2: bấm Đã nhắc thì hồ sơ đang mở có thêm dòng liên hệ", dung);
    ok("A2: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
  // A3. Bấm giao đơn trong hồ sơ khách 3, đang chờ thì mở khách 1; máy chủ từ chối: hồ sơ đang xem giữ nguyên, thanh báo ghi tên khách 3.
  await thu("A3", async () => {
    const giu = khoa();
    const pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt) => { if (ten === "orders" && pt === "PATCH") { await giu.p; return { status: 403 }; } } });
    await tab(pg, "customers"); await pg.click('li.card[data-id="c3"]');
    await pg.click('#sheet [data-deliver="o2_0"]'); await pg.click('#sheet [data-deliver="o2_0"]');
    await pg.click('li.card[data-id="c1"]'); giu.mo();
    await pg.waitForSelector("#late:not([hidden])", { timeout: 4000 });
    ok("A3: lời báo giao không được ghi đúng tên khách, hồ sơ đang xem giữ nguyên", (await pg.innerText("#late")).includes("Chị Mẫu Một") && (await pg.innerText("#sheet .sheet-head strong")) === "Quán Mẫu Sóng Biển", await pg.innerText("#late"));
    ok("A3: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
}

// A4. Ghi "Khớp" / "Lệch" cho khách 1, đang chờ thì mở khách 2; máy chủ từ chối: hồ sơ khách 2 giữ nguyên, thanh báo ghi tên khách 1;
// mở lại khách 1 thì có lời báo và bấm lại được.
async function phanA4(browser) {
  for (const lech of [false, true]) await thu("A4" + (lech ? " Lệch" : " Khớp"), async () => {
    const giu = khoa(), ten = "A4 " + (lech ? "Lệch" : "Khớp");
    const pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "balance_checks" && pt === "POST") { await giu.p; return { status: 403 }; } } });
    await tab(pg, "customers"); await pg.click('li.card[data-id="c1"]');
    if (lech) { await pg.click("#sheet [data-bbad]"); await pg.fill("#sheet .bcheck-note", "Khách nói lệch 10 nghìn"); await pg.click("#sheet [data-bsave]"); } else await pg.click("#sheet [data-bok]");
    await pg.click('li.card[data-id="c2"]'); giu.mo();
    await pg.waitForSelector("#late:not([hidden])", { timeout: 4000 });
    ok(ten + ": thanh báo ghi đúng tên khách, hồ sơ đang xem giữ nguyên", (await pg.innerText("#late")).includes("Quán Mẫu Sóng Biển") && (await pg.innerText("#sheet .sheet-head strong")) === "Nhà hàng Giả Định");
    await pg.click("#late [data-late]"); await pg.click('li.card[data-id="c1"]');
    const thay = await pg.waitForSelector("#sheet .bcheck .error", { timeout: 4000 }).then(() => true, () => false);
    ok(ten + ": không ghi được thì lời báo hiện ở hồ sơ đúng khách", thay && (await pg.innerText("#sheet .sheet-head strong")) === "Quán Mẫu Sóng Biển", await pg.innerText("#sheet .sheet-head strong"));
    ok(ten + ": bấm lại được", await pg.isEnabled(lech ? "#sheet [data-bsave]" : "#sheet [data-bok]"));
    ok(ten + ": không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
}

// ---------- B. Bố cục ----------
// Khối bị cắt hoặc tràn sang bên (kiểm trong từng khối, vì tràn trong khối không làm trang tràn ngang).
const tran = pg => pg.evaluate(() => {
  const hien = e => e.getClientRects().length > 0, out = [];
  if (document.documentElement.scrollWidth > innerWidth) out.push("trang +" + (document.documentElement.scrollWidth - innerWidth));
  const cat = "main, .block, .totals, .kpi, .cells, .cells > *, .cells-head, .rdo-cols, .rdo-cols > *, .task, .td-main, .td-side, .or-main, .or-side, .or-extra, .line, .cost-row, .rp-cols > div, .rp-side > div, .stat, #sheet-body, .cu-tools, #group-filters";
  for (const e of document.querySelectorAll(cat)) if (hien(e) && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1 && !(innerWidth < 1200 && e.classList.contains("chips"))) out.push((e.id || e.className || e.tagName) + " +" + (e.scrollWidth - e.clientWidth));
  // Hai cột cạnh nhau không được đè lên nhau.
  for (const [a, b] of [[".td-main", ".td-side"], [".or-main", ".or-side"], [".rp-cols > div:first-child", ".rp-side"]]) {
    const x = document.querySelector(a), y = document.querySelector(b);
    if (x && y && hien(x) && hien(y) && x.getBoundingClientRect().right > y.getBoundingClientRect().left + 1) out.push(a + " đè " + b);
  }
  return out;
});
const hop = (pg, sel) => pg.$eval(sel, e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; });
const soHang = s => s.replace(/\s+/g, " ").match(/\d[\d./]*(?:,\d+)?/g).join("|");
const conCua = (pg, id) => pg.$$eval(`#${id} > *`, es => es.map(e => e.id || (e.querySelector("[id]") || {}).id || e.className || e.tagName));
let dongNgay = null, thuTuGoc = null;   // lấy ở điện thoại, so với máy tính
const MAN_PHU = ["recon", "monthly", "history", "opening", "settings"];

async function dienThoai(browser) {
  await thu("390", async () => {
    const pg = await mo(browser, PORT, 390, 844);
    ok("390: không có hộp cột của máy tính", await pg.locator(".w-col").count() === 0);
    const tb = await hop(pg, ".tabbar"); ok("390: thanh mục nằm ngang dưới đáy", tb.b === 844 && tb.l === 0 && tb.r === 390, tb);
    ok("390: không hiện tên thương hiệu của cột trái", !(await pg.isVisible(".sb-brand")));
    ok("390 Hôm nay: không tràn", !(await tran(pg)).length, await tran(pg));
    ok("390 Hôm nay: thứ tự khối giữ nguyên", (await conCua(pg, "screen-today")).slice(0, 11).join() === "today-title,today-date,today-approve,today-care,today-recon,today-monthly,today-kpis,today-deliver,today-groups,today-notice,today-list", await conCua(pg, "screen-today"));
    await tab(pg, "customers");
    ok("390 Khách hàng: vẫn là thẻ, không phải bảng", await pg.locator("#customer-list .card-top").count() === 22 && await pg.locator(".cells, .cells-head").count() === 0);
    ok("390 Khách hàng: không tràn", !(await tran(pg)).length, await tran(pg));
    await pg.click('li.card[data-id="c1"]');
    ok("390: hồ sơ che cả màn, bấm ra ngoài là đóng", await pg.evaluate(() => document.elementFromPoint(20, 20).id) === "sheet" && await pg.getAttribute("#sheet", "aria-modal") === "true");
    ok("390 hồ sơ: không tràn", !(await tran(pg)).length, await tran(pg));
    await pg.click("#sheet [data-close]");
    await tab(pg, "order"); thuTuGoc = await conCua(pg, "screen-order");
    ok("390 Nhập đơn: thứ tự khối giữ nguyên", thuTuGoc.join() === "order-title,phieu-result,order-customer,product-buttons,order-lines,delivery-date,discount-block,expense-block,surcharge-rate,delivered-now,totals,save-bar", thuTuGoc);
    ok("390 Nhập đơn: chưa dán phiếu thì khối kết quả và dòng nhắc của phiếu ẩn hẳn", !await pg.isVisible("#phieu-result") && !await pg.isVisible("#phieu-left"));
    await pg.click("#pick-customer"); await pg.click('[data-pick="c1"]'); for (const s of ["SP01", "SP03"]) await pg.click(`[data-sku="${s}"]`);
    ok("390 Nhập đơn: không tràn (nút Tìm đơn)", !(await tran(pg)).length, await tran(pg));
    await tab(pg, "report");
    ok("390 Báo cáo: không tràn", !(await tran(pg)).length, await tran(pg));
    dongNgay = await pg.$$eval(".rdo-head", es => es.map(e => e.textContent));
    ok("390 Báo cáo: dòng ngày vẫn là một câu", dongNgay.length > 5 && dongNgay.every(x => / · \d+ đơn · /.test(x)), dongNgay[0]);
    const kc = await pg.$$eval("#report-pprofit > .row", es => es.map(e => e.lastElementChild.getBoundingClientRect().left - e.firstElementChild.getBoundingClientRect().right));
    ok("390 Báo cáo: khối Lãi lỗ không dính chữ với số", kc.length === 2 && kc.every(x => x >= 8), kc);
    for (const s of MAN_PHU) { await tab(pg, "report"); await pg.click(`[data-go="${s}"]`); await pg.waitForTimeout(200); ok(`390 ${s}: không tràn`, !(await tran(pg)).length, await tran(pg)); }
    ok("390: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
}
async function mayTinh(browser, w, h) {
  await thu(String(w), async () => {
    const pg = await mo(browser, PORT, w, h), khong = async ten => { const x = await tran(pg); ok(`${w} ${ten}: không tràn, không cắt, không đè`, !x.length, x); };
    const tb = await hop(pg, ".tabbar"), mn = await hop(pg, "main");
    ok(`${w}: thanh mục nằm dọc bên trái, không đè nội dung`, tb.l === 0 && tb.t === 0 && tb.b === h && tb.r <= mn.l, [tb, mn]);
    ok(`${w}: nội dung dùng hết chiều ngang`, mn.r === w || w - mn.r < 20, mn);
    await khong("Hôm nay");
    const tm = await hop(pg, ".td-main"), ts = await hop(pg, ".td-side"); ok(`${w} Hôm nay: hai cột cạnh nhau`, ts.l >= tm.r && ts.l - tm.r < 40, [tm, ts]);
    ok(`${w} Hôm nay: chờ duyệt và đơn cần giao ở cột phải, danh sách gọi ở cột trái`, await pg.locator(".td-side #today-approve, .td-side #today-deliver, .td-main #today-list").count() === 3);
    await pg.click("#today-list [data-toggle]"); await pg.click("#today-list [data-profile]");
    const hs = await hop(pg, "#sheet"); ok(`${w}: hồ sơ là cột sát mép phải`, hs.r === w && hs.t === 0 && hs.b === h && w - hs.l < 480, hs);
    ok(`${w}: hồ sơ không che danh sách gọi`, (await hop(pg, "#today-list")).r <= hs.l, hs); await khong("Hôm nay có hồ sơ");
    await tab(pg, "customers");
    ok(`${w}: chuyển mục thì hồ sơ đóng`, !(await pg.isVisible("#sheet")) && !(await pg.evaluate(() => document.body.classList.contains("has-sheet"))));
    ok(`${w} Khách hàng: bảng có hàng tên cột và 22 hàng`, await pg.locator(".cells-head").count() === 1 && await pg.locator("#customer-list li.card .cells").count() === 22);
    ok(`${w} Khách hàng: đủ 8 cột`, await pg.locator(".cells-head > span:visible").count() === 8); await khong("Khách hàng");
    const phai = await pg.$$eval(".cells-head > :nth-child(4), .cells > :nth-child(4)", es => es.map(e => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().right); }));
    ok(`${w} Khách hàng: cột Đang nợ canh phải thẳng hàng`, Math.max(...phai) - Math.min(...phai) <= 1, phai);
    await pg.click('li.card[data-id="c1"]'); await khong("Khách hàng có hồ sơ");
    const hs2 = await hop(pg, "#sheet"), ds = await hop(pg, "#customer-list"); ok(`${w}: hồ sơ không che bảng khách`, ds.r <= hs2.l, [ds, hs2]);
    ok(`${w}: thấy đủ mọi nút nhóm khi mở hồ sơ`, await pg.$$eval("#group-filters .chip", (es, x) => es.length === 4 && es.every(e => { const r = e.getBoundingClientRect(), g = e.parentElement.getBoundingClientRect(); return r.right <= Math.min(x, g.right + 1) && r.bottom <= g.bottom + 1; }), hs2.l));
    ok(`${w}: ô tìm không cụt chữ gợi ý`, await pg.$eval("#search", e => { const c = document.createElement("canvas").getContext("2d"), st = getComputedStyle(e); c.font = st.font; return c.measureText(e.placeholder).width <= e.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight); }));
    ok(`${w}: hàng của khách đang mở được tô`, (await pg.$$eval("li.card.sel", es => es.map(e => e.dataset.id))).join() === "c1");
    await pg.evaluate(() => { document.getElementById("sheet-body").scrollTop = 300; });
    await pg.click('li.card[data-id="c2"]');
    ok(`${w}: bấm khách khác thì hồ sơ đổi theo, cuộn về đầu, hàng tô đổi theo`, (await pg.innerText("#sheet .sheet-head strong")) === "Nhà hàng Giả Định" && (await pg.$$eval("li.card.sel", es => es.map(e => e.dataset.id))).join() === "c2"
      && await pg.evaluate(() => document.getElementById("sheet-body").scrollTop) === 0);
    await pg.click('li.card[data-id="c1"]'); await pg.click("#sheet [data-pay]");
    const pf = await hop(pg, "#pay-form"); ok(`${w}: ô ghi tiền nằm cạnh hồ sơ, không che hồ sơ`, pf.r <= hs2.l && pf.l >= 0 && pf.b <= h, pf);
    ok(`${w}: đang ghi tiền thì khóa cả màn (danh sách, thanh mục, hồ sơ)`, await pg.evaluate(([a, b]) => [[a, 300], [60, 120], [b, 300]].every(([x, y]) => document.elementFromPoint(x, y).closest("#pay")), [mn.l + 40, hs2.l + 60]));
    await pg.click("#pay-cancel"); await pg.click("#sheet [data-close]");
    ok(`${w}: đóng hồ sơ thì không còn hàng nào tô`, await pg.locator("li.card.sel").count() === 0);
    await pg.click("#search"); await pg.keyboard.type("bờ kè"); ok(`${w}: tìm khách lọc bảng, gõ liền không mất ô`, await pg.locator("#customer-list li.card").count() === 1 && await pg.inputValue("#search") === "bờ kè");

    await tab(pg, "order"); await pg.click("#pick-customer");
    const pk = await hop(pg, "#picker .sheet-body"); ok(`${w}: ô chọn khách là hộp giữa màn`, Math.abs((pk.l + pk.r) / 2 - w / 2) < 2 && pk.t >= 0 && pk.b <= h, pk);
    await pg.click('[data-pick="c1"]'); for (const s of ["SP01", "SP02", "SP03", "SP04", "SP05", "SP06"]) await pg.click(`[data-sku="${s}"]`);
    await khong("Nhập đơn");
    const thay = async () => { const r = await hop(pg, "#save-order"); return r.t >= 0 && r.b <= h && await pg.evaluate(([x, y]) => document.elementFromPoint(x, y).id === "save-order", [(r.l + r.r) / 2, (r.t + r.b) / 2]); };
    await pg.evaluate(() => scrollTo(0, 0)); const dau = await thay(); await pg.evaluate(() => scrollTo(0, 99999)); await pg.waitForTimeout(50);
    ok(`${w} Nhập đơn: nút Lưu luôn thấy và bấm được, cả khi cuộn đầu và cuối trang`, dau && await thay(), dau);
    await pg.check("#paid-now"); await pg.click("#save-order");
    const lr = await hop(pg, "#save-error"); ok(`${w} Nhập đơn: lời báo lỗi hiện ngay trong màn`, await pg.isVisible("#save-error") && lr.t >= 0 && lr.b <= h && await pg.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest("#save-error"), [lr.l + 20, (lr.t + lr.b) / 2]), lr);
    // Kéo cửa sổ hẹp rồi rộng lại: đơn đang nhập còn nguyên, thứ tự khối về đúng bản điện thoại.
    await pg.fill("#delivery-place", "Nơi giao mẫu"); await pg.fill("#order-discount", "5000"); const tong = await pg.innerText("#grand-total");
    await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(100);
    ok(`${w}→390: thứ tự khối về đúng bản điện thoại`, (await conCua(pg, "screen-order")).join() === thuTuGoc.join() && await pg.locator(".w-col").count() === 0, await conCua(pg, "screen-order"));
    ok(`${w}→390: đang gõ ở ô nào vẫn ở ô đó`, await pg.evaluate(() => document.activeElement.id) === "order-discount");
    await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(100);
    ok(`${w}→390→${w}: đơn đang nhập còn nguyên`, await pg.inputValue("#delivery-place") === "Nơi giao mẫu" && await pg.inputValue("#order-discount") === "5.000" && await pg.innerText("#grand-total") === tong
      && await pg.locator("#order-lines .line").count() === 6 && await pg.isChecked("#paid-now")); await khong("Nhập đơn sau khi kéo cửa sổ");

    await tab(pg, "report"); await khong("Báo cáo");
    const cot = await pg.$$eval("#rep-orders-list .rdo-cols", es => es.map(e => [...e.children].map(c => { const r = document.createRange(); r.selectNodeContents(c); return Math.round(r.getBoundingClientRect().right); })));
    ok(`${w} Báo cáo: 5 cột (ngày, số đơn, kg, tiền hàng, lãi), số canh phải thẳng hàng`, cot.length === dongNgay.length + 1 && cot.every(x => x.length === 5) && [1, 2, 3, 4].every(i => cot.every(x => Math.abs(x[i] - cot[0][i]) <= 1)), cot.slice(0, 3));
    const rong = await pg.$$eval("#rep-orders-list .rdo-head", es => es.map(e => [...e.querySelectorAll(".rdo-cols > span")].map(x => x.textContent).join(" ")));
    ok(`${w} Báo cáo: số từng ngày giống hệt điện thoại`, rong.length === dongNgay.length && rong.every((x, i) => soHang(x) === soHang(dongNgay[i])), [rong[0], dongNgay[0]]);
    await pg.click("#rep-orders-list [data-rday]"); ok(`${w} Báo cáo: bấm ngày thì mở danh sách đơn`, await pg.locator(".rdo-order").count() > 0); await khong("Báo cáo mở ngày");
    for (const s of MAN_PHU) { await tab(pg, "report"); await pg.click(`[data-go="${s}"]`); await pg.waitForTimeout(200); await khong("màn " + s);
      ok(`${w} ${s}: mục Báo cáo vẫn sáng, nút quay lại dùng được`, await pg.getAttribute(".tab.active", "data-screen") === "report"); await pg.click(`#screen-${s} > .link`); ok(`${w} ${s}: quay lại Báo cáo`, await pg.isVisible("#screen-report")); }
    ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
}
// Kế toán, bán hàng ở máy tính: mở đủ 4 màn, không lộ cột lãi cho người không được xem.
async function vaiTro(browser, role) {
  await thu(role, async () => {
    const pg = await mo(browser, PORT, 1280, 720, { role });
    for (const s of ["today", "customers", "order", "report"]) { await tab(pg, s); const x = await tran(pg); ok(`${role} 1280 ${s}: không tràn`, !x.length, x); }
    ok(`${role}: danh sách đơn theo ngày chỉ có 4 cột, không có cột lãi`, await pg.$$eval("#rep-orders-list .rdo-cols", es => es.length > 1 && es.every(e => e.children.length === 4)) && await pg.locator("[data-rdo-dayprofit]").count() === 0);
    ok(`${role}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
}

(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r));
  const browser = await chromium.launch();
  try { await dienThoai(browser);   // trước, để có số của điện thoại mà so
    await Promise.all([phanA(browser), phanA4(browser), mayTinh(browser, 1200, 720), mayTinh(browser, 1280, 720), mayTinh(browser, 1440, 900), mayTinh(browser, 1920, 1080), vaiTro(browser, "accountant"), vaiTro(browser, "sales")]); }
  finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử trình duyệt Bố cục máy tính và điện thoại: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
