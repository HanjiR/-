// Chụp ảnh app THẬT trong app/ ở 1440px, 1920px (máy tính) và 390px (điện thoại) với máy chủ giả, dữ liệu giả (scripts/mock_bo_cuc.cjs).
// Chạy: node docs/giao-dien-may-tinh/chup.cjs. Ảnh vào anh/. Kiểm bố cục nằm ở scripts/thu_trinh_duyet_bo_cuc.cjs.
const { chromium } = require("playwright");
const path = require("path");
const { taoMay, mo } = require("../../scripts/mock_bo_cuc.cjs");
const ANH = process.env.HH86_ANH || path.join(__dirname, "anh"), CO = (process.env.HH86_CO || "1440x900x2,1920x1080x1,390x844x2").split(",").map(x => x.split("x").map(Number));
const nhan = pg => pg.evaluate(() => { const b = document.getElementById("env-banner"); b.hidden = false; b.className = "banner"; b.textContent = "ẢNH CHỤP GIAO DIỆN · DỮ LIỆU GIẢ"; });
async function cacMan(pg, chup) {
  const rong = pg.viewportSize().width >= 1200, tab = s => pg.click(`.tab[data-screen="${s}"]`);
  await nhan(pg); await chup("1-hom-nay");
  if (rong) { await pg.click("[data-task] [data-toggle]"); await pg.click("[data-profile]"); await chup("1b-hom-nay-mo-ho-so"); await pg.click("#sheet [data-close]"); }
  await tab("customers"); await chup("2-khach-hang");
  await pg.click('li.card[data-id="c1"]'); await chup("2b-khach-hang-mo-ho-so");
  await pg.click("#sheet [data-pay]"); await chup("2c-ghi-tien");
  await pg.click("#pay-cancel"); await pg.click("#sheet [data-close]");
  await tab("order"); await pg.click("#pick-customer"); await pg.click('[data-pick="c1"]');
  for (const s of ["SP01", "SP03", "SP06"]) await pg.click(`[data-sku="${s}"]`);
  await pg.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await chup("3-nhap-don");
  await tab("report"); await chup("4-bao-cao");
}
module.exports = { cacMan };
if (require.main === module) (async () => {
  const may = taoMay(); await new Promise(r => may.listen(8798, r));
  const browser = await chromium.launch(); let hong = 0;
  try {
    await Promise.all(CO.map(async ([w, h, dpr]) => {
      const pg = await mo(browser, 8798, w, h, { dpr });
      await cacMan(pg, async ten => { await pg.waitForTimeout(150); await pg.screenshot({ path: path.join(ANH, `${w}-${ten}.png`) }); });
      if (pg.loi.length) { hong++; console.log("LỖI TRANG", w, pg.loi); }
      await pg.close();
    }));
  } finally { await browser.close(); may.close(); }
  console.log(hong ? "CÓ VẤN ĐỀ: " + hong : "Chụp xong."); process.exit(hong ? 1 : 0);
})();
