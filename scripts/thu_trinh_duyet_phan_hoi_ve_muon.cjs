// Bộ thử "phản hồi về muộn và rời phiên" (Codex soát giao diện máy tính 785524d..0ce183f, 6 lỗi, 22/12/2026).
// App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs). Máy chủ giả GHI ĐƯỢC khoản thu, đối chiếu, giao đơn và giữ lại phản hồi tới khi bài thử cho về.
// Chạy: node scripts/thu_trinh_duyet_phan_hoi_ve_muon.cjs   (HH86_APP=thư mục app khác để thử trên bản cũ; HH86_MUC=2,5 chỉ chạy các mục đó)
const { chromium } = require("playwright");
const { taoMay, mo, ghiThu } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8798;
const MUC = (process.env.HH86_MUC || "1,2,3,4,5,6").split(",");
const kq = {};
const ok = (ten, dung, them) => { const m = ten.slice(0, 2); kq[m] = kq[m] || [0, 0]; kq[m][dung ? 0 : 1]++;
  if (!dung) console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); };
const khoa = () => { let mo; const p = new Promise(r => { mo = r; }); return { p, mo }; };
const thu = async (ten, viec) => { try { await viec(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).split("\n")[0]); } };
const cho = (pg, f, arg, ms) => pg.waitForFunction(f, arg, { timeout: ms || 4000 }).then(() => true, () => false);
const vaoKhach = async (pg, id) => { await pg.click('.tab[data-screen="customers"]'); await pg.click(`li.card[data-id="${id}"]`); };
const TEN = { c1: "Quán Mẫu Sóng Biển", c2: "Nhà hàng Giả Định", c3: "Chị Mẫu Một" };
const noCua = (pg, id) => pg.T.receivable_balances.filter(b => b.customer_id === id).reduce((s, b) => s + b.total_outstanding, 0);
const tien = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// ---------- Mục 2. Rời phiên: nội dung hồ sơ và mọi ô phải mất NGAY, không đợi mạng ----------
const conSot = pg => pg.evaluate(() => ({ chu: [...document.querySelectorAll("#app-shell, .sheet")].map(e => e.textContent.trim()).join("").length,
  thay: /Mẫu|Lãi|Giá vốn|\d{3}\.\d{3}/.test(document.body.innerText.replace(/BẢN .*|HH86.*/g, "")) }));
async function muc2(browser) {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    // a. Bấm Đăng xuất, máy chủ chưa trả lời. Hồ sơ (có giá vốn, lãi) và ô ghi tiền đang mở.
    await thu(`M2.a ${w}`, async () => {
      const giu = khoa(), pg = await mo(browser, PORT, w, h, { auth: p => p.endsWith("/logout") ? giu.p : null });
      await vaoKhach(pg, "c1");
      ok(`M2.a ${w}: hồ sơ của chủ có lãi`, /lãi/i.test(await pg.textContent("#sheet")));
      if (w < 1200) await pg.evaluate(() => document.getElementById("logout").click()); else await pg.click("#logout");
      await pg.waitForTimeout(150);
      const x = await conSot(pg); ok(`M2.a ${w}: đang chờ đăng xuất: hồ sơ, mọi ô không còn chữ nào`, x.chu === 0 && !x.thay, x);
      ok(`M2.a ${w}: không lỗi trang`, !pg.loi.length, pg.loi); giu.mo(); await pg.close();
    });
    // b. Mất phiên (tab khác đăng xuất): trang phải tải lại. Ghi lại nội dung còn trên trang đúng lúc bắt đầu tải lại (mạng chậm thì
    // người dùng còn nhìn thấy trang đó tới khi trang mới về).
    await thu(`M2.b ${w}`, async () => {
      const pg = await mo(browser, PORT, w, h);
      await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]');
      await pg.evaluate(() => addEventListener("beforeunload", () => sessionStorage.setItem("thu.luc-roi", [...document.querySelectorAll("#app-shell, .sheet")].map(e => e.textContent.trim()).join("").length)));
      const p2 = await pg.context().newPage(); await p2.goto(`http://localhost:${PORT}/manifest.webmanifest`);
      await p2.evaluate(() => new BroadcastChannel("sb-mock-auth-token").postMessage({ event: "SIGNED_OUT", session: null }));
      await pg.waitForTimeout(1500);
      const x = await pg.evaluate(() => sessionStorage.getItem("thu.luc-roi")); ok(`M2.b ${w}: mất phiên: lúc trang bắt đầu tải lại không còn chữ nào`, x === "0", x);
      ok(`M2.b ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    });
  }
  // c. Đăng xuất khi một lần ghi đang chờ: phản hồi về sau không hiện gì, không lỗi.
  for (const viec of ["giao", "khop", "thu"]) await thu("M2.c " + viec, async () => {
    const giu = khoa(), ra = khoa(), pg = await mo(browser, PORT, 1440, 900, { auth: p => p.endsWith("/logout") ? ra.p : null, sau: () => giu.p });
    await vaoKhach(pg, viec === "giao" ? "c3" : "c1");
    if (viec === "giao") { await pg.click('#sheet [data-deliver="o2_0"]'); await pg.click('#sheet [data-deliver="o2_0"]'); }
    if (viec === "khop") await pg.click("#sheet [data-bok]");
    if (viec === "thu") { await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForTimeout(100); }
    await pg.evaluate(() => document.getElementById("logout").click()); await pg.waitForTimeout(100);
    giu.mo(); await pg.waitForTimeout(400);
    const x = await conSot(pg); ok(`M2.c ${viec}: phản hồi về sau khi đăng xuất không hiện lại gì`, x.chu === 0 && !x.thay, x);
    ok(`M2.c ${viec}: không lỗi trang`, !pg.loi.length, pg.loi); ra.mo(); await pg.close();
  });
}
const BAI = { 2: muc2 };

(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r));
  const browser = await chromium.launch();
  try { await Promise.all(MUC.filter(m => BAI[m]).map(m => BAI[m](browser))); }
  finally { await browser.close(); may.closeAllConnections(); may.close(); }
  let p = 0, f = 0;
  for (const m of Object.keys(kq).sort()) { p += kq[m][0]; f += kq[m][1]; console.log(`  ${m}: ${kq[m][0]}/${kq[m][0] + kq[m][1]}`); }
  console.log(`Bộ thử trình duyệt Phản hồi về muộn, rời phiên: ${p}/${p + f} đạt`);
  process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
