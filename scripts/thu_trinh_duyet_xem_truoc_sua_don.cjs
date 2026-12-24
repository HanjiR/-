// Thử số xem trước "Tiền hàng sau chiết khấu" trong ô Sửa đơn (Antigravity 910b12d mục 4) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Lúc đang gõ và sau khi vẽ lại phải ra cùng một số: tổng các dòng còn lại trừ chiết khấu. Chỉ là số xem trước, không đổi số ghi lên máy chủ.
// Chạy: node scripts/thu_trinh_duyet_xem_truoc_sua_don.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8837);
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const san of [0, 40000]) try {
    const pg = await M.mo(browser, PORT, w, h, { truoc: T => { T.orders.find(o => o.id === "o2_0").discount_total = san; } }), ten = `${w}, chiết khấu có sẵn ${san}`;
    await pg.click('.tab[data-screen="customers"]'); await pg.click('#customer-list li[data-id="c3"]'); await pg.click("#sheet [data-oedit]"); await pg.waitForSelector("#oedit-goods");
    const so = async s => Number((await pg.innerText(s)).replace(/\D/g, "")), dong = async () => (await pg.$$eval("[data-lamt]", xs => xs.map(x => Number(x.textContent.replace(/\D/g, ""))))).reduce((a, b) => a + b, 0), go = async (s, v) => { await pg.fill(s, String(v)); await pg.waitForTimeout(50); };
    const t0 = await dong(); ok(`${ten}: lúc mở ô đã trừ chiết khấu`, await so("#oedit-goods") === t0 - san, [t0, await so("#oedit-goods")]);
    await go('[data-oqty="0"]', 7); const t1 = await dong(); ok(`${ten}: gõ số lượng vẫn trừ chiết khấu`, t1 !== t0 && await so("#oedit-goods") === t1 - san, [t1, await so("#oedit-goods")]);
    await go("#oedit-discount", 25000); ok(`${ten}: gõ chiết khấu thì số đổi ngay`, await so("#oedit-goods") === t1 - 25000, [t1, await so("#oedit-goods")]);
    await go('[data-oprice="0"]', 300000); const t2 = await dong(); ok(`${ten}: gõ đơn giá vẫn trừ chiết khấu`, t2 !== t1 && await so("#oedit-goods") === t2 - 25000, [t2, await so("#oedit-goods")]);
    await go("#oedit-discount", ""); ok(`${ten}: xóa chiết khấu thì bằng tổng các dòng`, await so("#oedit-goods") === t2, [t2, await so("#oedit-goods")]);
    ok(`${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  } catch (e) { ok(`${w} ${san}: chạy hết bài`, false, String(e.message).slice(0, 300)); }
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Xem trước sửa đơn: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
