// Bộ thử "Màu và chữ dễ đọc ở mọi màn, hàng nút Báo cáo" (22/12/2026). App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// Mọi chữ đang thấy phải đạt tương phản WCAG AA: 4,5 (chữ to: 3), tính trên màu nền thật phía sau. HH86_ANH=<thư mục> thì chụp lại từng màn.
// Chạy: node scripts/thu_trinh_duyet_mau_chu.cjs
const { chromium } = require("playwright"); const { taoMay, mo, today, U } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8799, ANH = process.env.HH86_ANH;
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); } };
const quet = () => {
  const so = s => { const m = s.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m; }, tron = (a, b) => a.slice(0, 3).map((x, i) => x * a[3] + b[i] * (1 - a[3]));
  const sang = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const nen = e => { const ds = []; for (let x = e; x; x = x.parentElement) { const c = so(getComputedStyle(x).backgroundColor); if (c[3] > 0) { ds.push(c); if (c[3] === 1) break; } } let r = [255, 255, 255]; for (const c of ds.reverse()) r = tron(c, r); return r; };
  const xau = {}; let n = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const e = w.currentNode.parentElement, chu = w.currentNode.data.trim(); if (!chu || !e.checkVisibility() || /SCRIPT|STYLE|OPTION/.test(e.tagName) || e.closest(":disabled")) continue; n++;
    const s = getComputedStyle(e), b = nen(e), l1 = sang(tron(so(s.color), b)), l2 = sang(b), tl = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05), co = parseFloat(s.fontSize), to = co >= 24 || (co >= 18.66 && +s.fontWeight >= 700);
    if (tl < (to ? 3 : 4.5)) xau[`${s.color} trên ${b.map(Math.round)}`] = [tl.toFixed(2), chu.slice(0, 30)]; }
  return { n, xau, tran: document.documentElement.scrollWidth > innerWidth + 1 };
};
const duLieu = T => { const thang = new Date(Date.now() - 25 * 864e5).toISOString().slice(0, 7);
  T.expense_categories = [{ id: 1, name: "Điện mẫu", is_salary: false, note_required: false, sort_order: 1, is_active: true }, { id: 2, name: "Lương mẫu", is_salary: true, note_required: false, sort_order: 2, is_active: true }];
  T.monthly_expenses = [{ id: "m1", month: thang + "-01", category_id: 1, amount: 3500000, note: "Mẫu", created_at: today + "T01:00:00Z", created_by: U }];
  T.balance_checks = [{ id: "b1", customer_id: "c2", balance_app: 1, result: "mismatch", note: "Lệch mẫu", created_at: today + "T01:00:00Z", created_by: U }]; };
(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  try { for (const [w, h] of [[390, 844], [1440, 900]]) {
    const pg = await mo(browser, PORT, w, h, { truoc: duLieu, dpr: ANH ? 2 : 1 });
    const xem = async ten => { await pg.waitForTimeout(200); const k = await pg.evaluate(quet); ok(`${w} ${ten}: chữ đủ tương phản (${k.n} chỗ)`, k.n > 5 && !Object.keys(k.xau).length, k.xau); ok(`${w} ${ten}: không tràn ngang`, !k.tran); if (ANH) await pg.screenshot({ path: `${ANH}/p_${w}_${ten}.png` }); };
    try {
      await xem("homnay"); for (const s of ["customers", "order", "report"]) { await pg.click(`.tab[data-screen="${s}"]`); await xem(s); }
      // Hàng nút Báo cáo: đủ 7 nút (thêm Nợ NCC 22/12/2026, Kho 24/12/2026), một hàng, nằm trọn trong màn, đủ cao để bấm; số liệu lên đầu; không còn thẻ "Nhập thành phẩm".
      const o = await pg.$$eval("#report-tools button", es => es.map(e => { const r = e.getBoundingClientRect(); return { t: Math.round(r.top), h: r.height, l: r.left, r: r.right, cat: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 }; }));
      ok(`${w} Báo cáo: 7 nút một hàng, thấy đủ, không cắt chữ`, o.length === 7 && new Set(o.map(x => x.t)).size === 1 && o.every(x => x.l >= 0 && x.r <= w && !x.cat), o);
      if (w < 1200) { ok("390 Báo cáo: nút cao từ 44px", o.every(x => x.h >= 44)); ok("390 Báo cáo: số kg đã giao nằm trong nửa trên màn", await pg.$eval("[data-rep-kg]", e => e.getBoundingClientRect().bottom) < h / 2); }
      ok(`${w} Báo cáo: một thẻ số liệu, không có thẻ Nhập thành phẩm`, await pg.locator("#report-body .stat").count() === 1 && !/Nhập thành phẩm/.test(await pg.innerText("#report-body")));
      for (const s of ["recon", "monthly", "history", "opening", "ncc", "settings"]) { await pg.click('.tab[data-screen="report"]'); await pg.click(`#report-tools [data-go="${s}"]`); await xem(s); }
      for (const [nut, ten, kh] of [["[data-oedit]", "suadon", "c3"], ["[data-ocost]", "giavon", "c1"], ["[data-oadj]", "dieuchinh", "c1"], ["[data-orev]", "huygiao", "c1"], ['[data-pay="c1"]', "tra", "c1"]]) {
        await pg.click('.tab[data-screen="customers"]'); await pg.click(`li.card[data-id="${kh}"]`); await pg.click(`#sheet ${nut}`); await xem(ten);
        const lo = await pg.$$eval("#oform-body input, #oform-body select, #oform-body textarea", es => { const b = document.getElementById("oform-body").getBoundingClientRect(); return es.filter(e => e.checkVisibility() && e.getBoundingClientRect().right > b.right + 1).map(e => e.id); }); ok(`${w} ${ten}: không ô nào thò khỏi tấm`, !lo.length, lo);
        await pg.reload(); await pg.waitForSelector("#app-shell:not([hidden])"); }
      ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi);
    } catch (e) { ok(`${w}: chạy hết bài`, false, String(e.message).split("\n")[0]); }
    await pg.close(); } }
  finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử trình duyệt Màu và chữ dễ đọc, hàng nút Báo cáo: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
