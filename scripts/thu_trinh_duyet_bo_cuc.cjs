// Bộ thử bố cục (22/12/2026): app THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs), ở cỡ máy tính và điện thoại.
// Phần A: hồ sơ khách mở cùng danh sách ở máy tính thì số trên hồ sơ phải đổi theo dữ liệu mới.
// Chạy: node scripts/thu_trinh_duyet_bo_cuc.cjs   (HH86_APP=thư mục app khác để thử trên bản cũ)
const { chromium } = require("playwright");
const { taoMay, mo } = require("./mock_bo_cuc.cjs");
const PORT = 8799;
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
  // A3. Bấm giao đơn trong hồ sơ khách 3, đang chờ thì mở khách 1; máy chủ từ chối: lời báo phải nằm ở hồ sơ khách 3.
  await thu("A3", async () => {
    const giu = khoa();
    const pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt) => { if (ten === "orders" && pt === "PATCH") { await giu.p; return { status: 403 }; } } });
    await tab(pg, "customers"); await pg.click('li.card[data-id="c3"]');
    await pg.click('#sheet [data-deliver="o2_0"]'); await pg.click('#sheet [data-deliver="o2_0"]');
    await pg.click('li.card[data-id="c1"]'); giu.mo();
    await pg.waitForSelector("#sheet .notice", { timeout: 4000 });
    ok("A3: lời báo giao không được nằm ở hồ sơ đúng khách", (await pg.innerText("#sheet .sheet-head strong")) === "Chị Mẫu Một", await pg.innerText("#sheet .sheet-head strong"));
    ok("A3: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
}

(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r));
  const browser = await chromium.launch();
  try { await Promise.all([phanA(browser)]); }
  finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử trình duyệt Bố cục máy tính và điện thoại: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
