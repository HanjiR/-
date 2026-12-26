// Thử ba chỗ làm gọn màn (25/12/2026) bằng máy chủ giả, dữ liệu giả, ở 1440×900, 390×844 và máy hẹp 320, 360.
//   1. Hồ sơ khách tiềm năng chưa có khoản nào thì ẩn phần công nợ. Có bất kỳ khoản nào (kể cả đơn đã hủy, khoản đã bỏ, thu bị từ chối), hoặc số chưa đọc xong, thì vẫn hiện.
//   2. Báo cáo trên điện thoại: lãi lên đầu, ngay dưới số kg đã giao; chỉ đổi thứ tự, không đổi số; vai không xem lãi thì không thấy. Máy tính giữ nguyên.
//   3. Thẻ khách: có số thì có nút Gọi, bấm là gọi, không mở hồ sơ; không có số thì không có nút.
// Chạy: node scripts/thu_trinh_duyet_gon_man.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8842), CO = [[1440, 900], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const cho = ms => new Promise(z => setTimeout(z, ms)), ngay = n => M.ad(M.today, n);
const khach = (T, id, x) => T.customers.push(Object.assign({ id, code: "KH-09" + String(T.customers.length).padStart(2, "0"), name: "Mẫu Gọn " + id, group_code: "HST", owner_id: M.U, status: "active", phone: "0911000030", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null }, x));
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch(); const viec = [];
  const thu = (ten, f) => viec.push(async () => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } });
  const NO = "#sheet .debt-box", moTn = async (p, id) => { await p.click('.tab[data-screen="customers"]'); await p.click('[data-ctab="lead"]'); await p.click(`#customer-list li[data-id="${id}"] :is(.nm, .card-top)`); };
  // Mỗi khách một thứ từng có. Tất cả vẫn nằm ở danh sách Tiềm năng, nhưng hồ sơ phải hiện phần công nợ.
  const COGI = { huy: T => T.orders.push({ id: "ohuy", order_no: 990, customer_id: "huy", status: "cancelled", delivery_on: ngay(1), delivery_place: null, delivered_at: null, delivered_by: null, shipping_payer: "customer", shipping_cost: null, surcharge_bp: 450, goods_total: 0, surcharge_total: 0, grand_total: 0, discount_total: 0, created_at: ngay(-3) + "T02:00:00Z", profit_approved_at: null }),
    bo: T => T.receivable_balances.push({ id: "rbo", order_id: null, customer_id: "bo", source_kind: "opening", arisen_on: ngay(-20), due_on: ngay(5), goods_due: 300000, surcharge_due: 0, total_outstanding: 0, goods_paid: 0, surcharge_paid: 0, voided_at: ngay(-1) + "T02:00:00Z" }),
    tuchoi: T => T.payments.push({ id: "ptc", customer_id: "tuchoi", order_id: null, paid_on: ngay(-2), amount: 100000, method: "cash", status: "rejected", is_deposit: false, created_at: ngay(-2) + "T01:00:00Z", created_by: M.U }),
    doichieu: T => T.balance_checks.push({ id: "bcx", customer_id: "doichieu", balance_app: 0, result: "mismatch", note: "Khách nói khác (mẫu)", created_at: ngay(-1) + "T01:00:00Z", created_by: M.U }) };
  for (const [w, h] of CO) thu(`hồ sơ ${w}`, async () => {
    let giu = false, hong = false; const tha = [];
    const p = await M.mo(browser, PORT, w, h, { truoc: T => { khach(T, "sach", { status: "prospect" }); Object.keys(COGI).forEach(k => { khach(T, k); COGI[k](T); }); },
      nut: async (b, pt) => { if (pt === "GET" && b === "receivable_balances") { if (giu) await new Promise(z => tha.push(z)); if (hong) return { status: 503, json: { message: "máy chủ giả bận" } }; } return null; } });
    await moTn(p, "sach"); const s = await p.innerText("#sheet-body");
    ok(`${w}: chưa có khoản nào thì không có phần công nợ, đối chiếu số dư`, await p.locator(NO).count() === 0 && await p.locator("#sheet .bcheck").count() === 0 && !/Đang nợ|Không nợ/.test(s), s.slice(0, 300));
    ok(`${w}: các phần khác còn đủ, có nút Tạo đơn và Ghi tiền cọc`, ["Lịch sử trao đổi", "Tỉ lệ thu thêm", "Dòng thời gian", "Lịch sử đơn", "Lịch sử trả tiền"].every(x => s.includes(x)) && await p.isVisible("#sheet [data-order]") && await p.locator("#sheet [data-deposit]").count() === 1);
    ok(`${w}: nút Ghi tiền cọc đủ cao để bấm`, await p.$eval("#sheet [data-deposit]", e => e.offsetHeight >= 44)); await p.click("#sheet [data-deposit]"); ok(`${w}: bấm Ghi tiền cọc thì mở ô ghi cọc của đúng khách`, await p.isVisible("#pay") && /Mẫu Gọn sach/.test(await p.innerText("#pay"))); await p.click("#pay-cancel"); await p.click("#sheet [data-close]");
    for (const k of Object.keys(COGI)) { await moTn(p, k); ok(`${w}: khách từng có ${k} thì vẫn hiện phần công nợ, một nút cọc`, await p.isVisible(NO) && await p.locator("#sheet .bcheck").count() === 1 && await p.locator("#sheet [data-deposit]").count() === 1); await p.click("#sheet [data-close]"); }
    await p.click('[data-ctab="bought"]'); await p.click('li[data-id="c1"] :is(.nm, .card-top)'); ok(`${w}: khách đã mua như cũ`, await p.isVisible(NO)); await p.click("#sheet [data-close]");
    // Đang đọc lại số (sau khi ghi một lần đối chiếu cho khách khác): mở hồ sơ lúc này thì vẫn hiện; đọc xong thấy khách vừa có nợ thì hiện đúng số.
    await p.click('li[data-id="c2"] :is(.nm, .card-top)'); giu = true; p.T.receivable_balances.push({ id: "rmoi", order_id: null, customer_id: "sach", source_kind: "opening", arisen_on: ngay(-9), due_on: ngay(5), goods_due: 456000, surcharge_due: 0, total_outstanding: 456000, goods_paid: 0, surcharge_paid: 0, voided_at: null });
    await p.click("#sheet [data-pay], #sheet [data-deposit]"); await p.fill("#pay-amount", "100000"); await p.click('#pay-method [data-pm="cash"]').catch(() => null); await p.click("#pay-save"); for (let i = 0; i < 60 && !tha.length; i++) await cho(50); ok(`${w}: có lượt đọc lại đang chạy`, tha.length > 0);
    if (await p.isVisible("#sheet [data-close]")) await p.click("#sheet [data-close]"); await moTn(p, "sach"); ok(`${w}: số chưa đọc xong thì vẫn hiện phần công nợ`, await p.isVisible(NO)); giu = false; tha.splice(0).forEach(f => f()); await cho(1200);
    ok(`${w}: đọc xong thấy khách có nợ thì hồ sơ hiện đúng số nợ`, /456\.000/.test(await p.innerText("#sheet .debt-big"))); ok(`${w}: không lỗi trang`, !p.loi.length, p.loi); await p.close();
  });
  // Ghi cọc cho khách chưa có gì, máy chủ trả 504 và đọc lại chưa thấy: có thể đã có tiền, nên phần công nợ phải hiện lại.
  for (const [w, h] of CO) thu(`cọc chưa rõ ${w}`, async () => { let gui = 0; const p = await M.mo(browser, PORT, w, h, { truoc: T => khach(T, "sach"), nut: async (b, pt) => pt === "POST" && b === "payments" ? (gui++, { status: 504, json: {} }) : null });
    await moTn(p, "sach"); await p.click("#sheet [data-deposit]"); await p.fill("#pay-amount", "100000"); await p.click('#pay-method [data-pm="cash"]'); await p.click("#pay-save"); await cho(1500);
    ok(`${w}: ghi cọc chưa rõ kết quả thì hồ sơ hiện lại phần công nợ`, gui === 1 && await p.locator(NO).count() === 1, [gui, await p.locator(NO).count()]); ok(`${w}: ghi cọc chưa rõ: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
  for (const role of ["sales", "accountant"]) thu(`hồ sơ ${role}`, async () => { const p = await M.mo(browser, PORT, 390, 844, { role, truoc: T => { khach(T, "sach"); khach(T, "huy"); COGI.huy(T); } }); await moTn(p, "sach"); ok(`${role}: ẩn phần công nợ khi chưa có gì`, await p.locator(NO).count() === 0); await p.click("#sheet [data-close]"); await moTn(p, "huy"); ok(`${role}: từng có đơn thì hiện`, await p.isVisible(NO)); await p.close(); });
  const THU = { "report-pprofit": "lãi kỳ", "stat-row": "tổng", "report-profit": "lãi tháng", "rep-orders": "đơn", "rep-cr": "hủy hoàn", "report-costadj": "sửa giá vốn", "report-costnow": "giá vốn" };
  const khoi = p => p.$$eval("#report-body .stat-row, #report-body .block", (xs, T) => xs.filter(x => !x.parentElement.closest(".block")).map(x => T[x.id] || T[x.className] || "khác").filter((x, i, a) => x !== a[i - 1]), THU);
  const ky = async (p, k) => { await p.click(`[data-period="${k}"]`); await cho(150); };
  // Số trên điện thoại phải bằng số trên máy tính: so nội dung từng khối, không kể thứ tự.
  const noiDung = (p, bo) => p.$$eval("#report-body .stat-row, #report-body .block:not(#rep-orders)", (xs, bo) => xs.map(x => x.textContent.replace(/\s+/g, " ").trim()).sort(), bo);
  for (const [role, thang, nam] of [["owner", "tổng,lãi kỳ,lãi tháng,khác,đơn,hủy hoàn,sửa giá vốn", "tổng,lãi kỳ,khác,đơn,hủy hoàn,lãi tháng,sửa giá vốn"], ["accountant", "tổng,lãi tháng,khác,đơn,hủy hoàn,sửa giá vốn,giá vốn", "tổng,lãi tháng,khác,đơn,hủy hoàn,sửa giá vốn,giá vốn"], ["sales", "tổng,khác,đơn,hủy hoàn", "tổng,khác,đơn,hủy hoàn"]]) thu(`báo cáo ${role}`, async () => {
    const d = await M.mo(browser, PORT, 390, 844, { role }), m = await M.mo(browser, PORT, 1440, 900, { role }); for (const p of [d, m]) await p.click('.tab[data-screen="report"]');
    for (const [k, mong] of [["month", thang], ["day", thang], ["year", nam]]) { await ky(d, k); await ky(m, k); const x = (await khoi(d)).join(), can = k === "day" ? mong.replace(",khác", "") : mong, coHang = k !== "day" || x.includes("khác");
      ok(`${role} ${k}: điện thoại đúng thứ tự`, x === (coHang ? mong : can), x); const a = await noiDung(d), b = await noiDung(m); ok(`${role} ${k}: số từng khối bằng máy tính`, a.length > 1 && JSON.stringify(a) === JSON.stringify(b), [a.length, b.length]);
      if (role !== "sales" && k !== "day") { const y = await d.$eval(role === "owner" ? "#report-pprofit" : "#report-profit", e => e.getBoundingClientRect().top + scrollY); ok(`${role} ${k}: thấy lãi ngay ở màn đầu, không phải cuộn`, y < 844 - 300, y); ok(`${role} ${k}: số kg đã giao vẫn ở nửa trên màn`, await d.$eval("[data-rep-kg]", e => e.getBoundingClientRect().bottom + scrollY) < 422); }
      if (role === "sales") ok(`bán hàng ${k}: không có khối lãi, giá vốn, chữ lãi`, !/lãi|giá vốn/i.test(await d.innerText("#report-body")), (await d.innerText("#report-body")).match(/.{0,30}(lãi|giá vốn).{0,30}/i)); }
    ok(`${role}: máy tính giữ bố cục cũ`, (await khoi(m))[0] === "tổng" && await m.locator(".rp-cols").count() === 1); ok(`${role}: không tràn ngang, không lỗi trang`, await d.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !d.loi.length && !m.loi.length, [d.loi, m.loi]);
    if (role === "owner") { await d.click("#report-body [data-ofilter]:nth-child(2)"); await cho(100); await d.setViewportSize({ width: 1440, height: 900 }); await cho(400); ok("kéo rộng thành máy tính: về bố cục máy tính", await d.locator(".rp-cols").count() === 1); }
    await d.close(); await m.close(); });
  // Số trong ô điện thoại và số máy sẽ gọi; "" là không có nút.
  const SO = [["0911000041", "0911000041"], ["0911 000 042", "0911000042"], ["+84 911 000 043", "+84911000043"], ["0911.000.044 / 0922.000.044", "0911000044"], ["0911000045 - 0922000045", "0911000045"], ["Zalo: 0911-000-046", "0911000046"], [null, ""], ["", ""], ["chưa có", ""]];
  for (const [w, h] of [...CO, [320, 640], [360, 780]]) thu(`nút Gọi ${w}`, async () => {
    const p = await M.mo(browser, PORT, w, h, { truoc: T => { SO.forEach(([so], i) => { khach(T, "tn" + i, { phone: so, name: `Mẫu <b>Gọi</b> "${i}"` }); khach(T, "mua" + i, { phone: so }); T.receivable_balances.push({ id: "rm" + i, order_id: null, customer_id: "mua" + i, source_kind: "opening", arisen_on: ngay(-20), due_on: ngay(-1), goods_due: 123456000, surcharge_due: 0, total_outstanding: 123456000, goods_paid: 0, surcharge_paid: 0, voided_at: null }); }); } });
    await p.click('.tab[data-screen="customers"]'); const nut = w < 1200 ? "a.btn-call" : "a.lead-tel";
    for (const [tab, ma] of [["bought", "mua"], ["lead", "tn"]]) { await p.click(`[data-ctab="${tab}"]`); const x = await p.$$eval(`#customer-list li[data-id^="${ma}"]`, (ls, nut) => Object.fromEntries(ls.map(l => [l.dataset.id, [...l.querySelectorAll(nut)].map(a => a.getAttribute("href"))])), nut);
      ok(`${w} ${tab}: có số thì gọi đúng số, không có số thì không có nút`, SO.every(([, goi], i) => JSON.stringify(x[ma + i]) === JSON.stringify(goi ? ["tel:" + goi] : [])), x); ok(`${w} ${tab}: khách không có số thì trên thẻ không có đường gọi nào`, await p.locator(`:is(${[6, 7, 8].map(i => `li[data-id="${ma}${i}"]`)}) a[href^="tel:"]`).count() === 0);
      await p.evaluate(() => { window.goi = []; document.addEventListener("click", e => { const a = e.target.closest('a[href^="tel:"]'); if (a) { window.goi.push(a.getAttribute("href")); e.preventDefault(); } }); }); await p.locator(`li[data-id="${ma}0"] ${nut}`).click(); await cho(100); ok(`${w} ${tab}: bấm Gọi thì gọi, không mở hồ sơ`, (await p.evaluate(() => window.goi)).includes("tel:0911000041") && !await p.isVisible("#sheet"));
      if (w < 1200) { const k = await p.$$eval(`#customer-list ${nut}`, xs => xs.map(a => { const r = a.getBoundingClientRect(), l = a.closest("li").getBoundingClientRect(); return { cao: r.height, rong: r.width, trong: r.right <= l.right && r.bottom <= l.bottom, chu: a.scrollWidth <= a.clientWidth, ten: a.getAttribute("aria-label") }; })); ok(`${w} ${tab}: nút Gọi trong thẻ, đủ cỡ bấm, không cắt chữ, đọc ra tên khách`, k.length > 5 && k.every(x => x.cao >= 40 && x.rong >= 44 && x.trong && x.chu && /^Gọi Mẫu|^Gọi /.test(x.ten || "")), k.find(x => !(x.cao >= 40 && x.rong >= 44 && x.trong && x.chu))); }
      ok(`${w} ${tab}: không tràn ngang, thẻ HTML trong tên chỉ là chữ`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await p.locator("#customer-list .card-name b, #customer-list .nm b b").count() === 0);
      await p.click(`li[data-id="${ma}0"] :is(.card-name, .nm b)`); ok(`${w} ${tab}: bấm chỗ khác của thẻ thì vẫn mở hồ sơ`, await p.isVisible("#sheet")); await p.click("#sheet [data-close]"); }
    // Antigravity soát b0efd1b mục C-1 (26/12/2026): Hồ sơ và Hôm nay cũng gọi đúng số đầu, không nối dính hai số.
    await p.click('[data-ctab="bought"]'); const hs = {}; for (let i = 0; i < SO.length; i++) { await p.click(`li[data-id="mua${i}"] :is(.card-name, .nm b)`); hs[i] = await p.$$eval('#sheet a[href^="tel:"]', xs => [...new Set(xs.map(a => a.getAttribute("href")))]); await p.click("#sheet [data-close]"); }
    ok(`${w} Hồ sơ: gọi đúng số, không có số thì không có đường gọi`, SO.every(([, goi], i) => JSON.stringify(hs[i]) === JSON.stringify(goi ? ["tel:" + goi] : [])), hs);
    await p.click('.tab[data-screen="today"]'); const hn = await p.$$eval('[data-task^="mua"]', xs => Object.fromEntries(xs.map(x => [x.dataset.task.slice(3), [...x.querySelectorAll('a[href^="tel:"]')].map(a => a.getAttribute("href"))])));
    ok(`${w} Hôm nay: gọi đúng số, không có số thì không có nút`, Object.keys(hn).length === SO.length && SO.every(([, goi], i) => JSON.stringify(hn[i]) === JSON.stringify(goi ? ["tel:" + goi] : [])), hn);
    ok(`${w}: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
  await Promise.all([0, 1, 2].map(async () => { while (viec.length) await viec.shift()(); }));
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Gọn màn: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
