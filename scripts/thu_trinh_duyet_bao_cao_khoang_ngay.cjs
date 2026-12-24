// Bộ thử "Báo cáo: Chọn ngày" (chủ yêu cầu 22/12/2026): báo cáo theo khoảng Từ ngày – Đến ngày. App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// Số của khoảng phải bằng tổng các ngày xem bằng nút "Ngày" cũ, và bằng tổng tính thẳng từ dữ liệu gốc; khoảng đúng một tháng ra y như nút "Tháng".
// Chạy: node scripts/thu_trinh_duyet_bao_cao_khoang_ngay.cjs
const { chromium } = require("playwright"); const { taoMay, mo, today, ad, U } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8806;
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); } };
const thu = async (ten, viec) => { try { await viec(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).split("\n")[0]); } };
const vn = d => d.split("-").reverse().join("/"), so = s => Number((String(s || "").match(/-?[\d.]+(?= đ)/) || ["0"])[0].replace(/\./g, ""));
const dauThang = d => d.slice(0, 8) + "01", cuoiThang = d => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const nay1 = dauThang(today), truoc2 = ad(nay1, -1), truoc1 = dauThang(truoc2);   // tháng này, tháng trước
const TU = ad(truoc2, -14), DEN = ad(today, -1) >= nay1 ? ad(today, -1) : today;   // cắt giữa hai tháng
// Có đơn HH86 chịu cước, có đơn bán lỗ, có đơn đúng ngày đầu và ngày cuối của khoảng, đơn ngay ngoài hai đầu; chi phí chung hai tháng.
const duLieu = T => {
  const giao = T.orders.filter(o => o.status === "delivered");
  [[0, TU], [1, DEN], [2, ad(TU, -1)], [3, ad(DEN, 1)], [4, nay1], [5, truoc2]].forEach(([i, d]) => { giao[i].delivery_on = d; });
  giao.forEach((o, i) => { if (i % 3 === 0) { o.shipping_payer = "shop"; o.shipping_cost = 20000 + i * 1000; } });
  T.order_line_costs.filter(c => c.order_line_id === giao[1].id + "_0").forEach(c => { c.unit_cost = 900000; });
  T.expense_categories = [{ id: 1, name: "Điện mẫu", is_salary: false, note_required: false, sort_order: 1, is_active: true }];
  T.monthly_expenses = [[truoc1, 3500000], [nay1, 2100000]].map(([m, a], i) => ({ id: "m" + i, month: m, category_id: 1, amount: a, note: "Mẫu", created_at: today + "T01:00:00Z", created_by: U }));
};
// Tính thẳng từ dữ liệu gốc, không qua app.
const goc = (T, a, b) => { const ds = T.orders.filter(o => o.status === "delivered" && o.delivery_on >= a && o.delivery_on <= b), von = o => T.order_lines.filter(l => l.order_id === o.id).reduce((s, l) => s + l.qty_ordered * T.order_line_costs.find(c => c.order_line_id === l.id).unit_cost, 0);
  return { don: ds.length, hang: ds.reduce((s, o) => s + o.goods_total, 0), cuoc: ds.reduce((s, o) => s + (o.shipping_cost || 0), 0), cuocN: ds.filter(o => o.shipping_cost).length, lai: ds.reduce((s, o) => s + o.goods_total - von(o) - (o.shipping_cost || 0), 0) }; };
// Đọc số đang hiện trên màn.
const doc = pg => pg.evaluate(() => { const b = document.getElementById("report-body"), chu = s => (b.querySelector(s) || { textContent: "" }).textContent.replace(/\s+/g, " ");
  const cuoc = [...b.querySelectorAll(".block")].find(x => /^Cước HH86 chịu/.test(x.textContent.trim()));
  return { stat: chu(".stat"), hang: chu("[data-rep-goods]"), cuoc: cuoc ? cuoc.textContent.replace(/\s+/g, " ") : "", lai: chu("[data-pprofit-total]"), trong: !b.textContent.trim(), nhan: document.getElementById("report-label").textContent }; });
const soLieu = x => ({ don: Number((x.stat.match(/(\d+) đơn đã giao/) || [0, 0])[1]), hang: so(x.hang), cuoc: so(x.cuoc), cuocN: Number((x.cuoc.match(/· (\d+) đơn/) || [0, 0])[1]), lai: (/^\s*[-−]/.test(x.lai) ? -1 : 1) * Math.abs(so(x.lai)) });
const chon = async (pg, a, b) => { if (!await pg.isVisible("#report-range")) await pg.click('[data-period="range"]'); await pg.fill("#report-from", a); await pg.fill("#report-to", b); await pg.waitForTimeout(80); };
const than = pg => pg.evaluate(() => document.getElementById("report-body").innerHTML);

(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const moBC = async (w, h, them) => { const pg = await mo(browser, PORT, w, h, Object.assign({ truoc: duLieu }, them)); await pg.click('.tab[data-screen="report"]'); return pg; };
  try {
    for (const [w, h] of [[390, 844], [1440, 900]]) {
      await thu(`${w} cộng ngày`, async () => {
        const pg = await moBC(w, h);
        // Đi từng ngày bằng nút "Ngày" và "Kỳ trước" cũ, từ hôm nay về đầu khoảng.
        await pg.click('[data-period="day"]'); const cong = { don: 0, hang: 0, cuoc: 0, cuocN: 0, lai: 0 };
        for (let d = today; d >= TU; d = ad(d, -1)) { if (d <= DEN) { const x = await doc(pg), s = soLieu(x); if (!x.nhan.includes(vn(d))) throw new Error("sai ngày " + d + " " + x.nhan); for (const k in cong) cong[k] += s[k]; } if (d > TU) await pg.click("#report-prev"); }
        await chon(pg, TU, DEN); const x = await doc(pg), s = soLieu(x), g = goc(pg.T, TU, DEN);
        ok(`${w}: khoảng cắt giữa hai tháng: số đơn, tiền hàng, cước, lãi bằng tổng các ngày`, JSON.stringify(s) === JSON.stringify(cong), [s, cong]);
        ok(`${w}: và bằng tổng tính thẳng từ dữ liệu gốc (gồm ngày đầu, ngày cuối; không gồm ngày liền ngoài)`, JSON.stringify(s) === JSON.stringify(g) && g.don > 5 && g.cuocN > 1, [s, g]);
        ok(`${w}: nhãn ghi rõ từ ngày đến ngày theo ngày/tháng/năm`, x.nhan.includes(`Từ ${vn(TU)} đến ${vn(DEN)}`), x.nhan);
        const ngay = await pg.$$eval("#rep-orders [data-rdo-day]", es => es.map(e => e.dataset.rdoDay)); ok(`${w}: danh sách đơn chỉ có ngày trong khoảng, có cả hai đầu`, ngay.length && ngay.every(d => d >= TU && d <= DEN) && ngay.includes(TU) && ngay.includes(DEN), ngay);
        ok(`${w}: không còn nút Kỳ trước, Kỳ sau khi tự chọn khoảng`, !await pg.isVisible("#report-prev") && !await pg.isVisible("#report-next"));
        ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
      });
      await thu(`${w} lãi theo tháng`, async () => {
        const pg = await moBC(w, h), the = () => pg.$$eval("#report-profit [data-pmonth]", es => es.map(e => { const tag = e.querySelector("[data-pcut]"); const c = !!tag; if (tag) tag.remove(); return { thang: e.dataset.pmonth, cat: c, chu: e.textContent.replace(/\s+/g, "") }; }));
        await pg.click('[data-period="month"]'); const nay = await the(), tNay = await than(pg); await pg.click("#report-prev"); const truoc = await the(), tTruoc = await than(pg);
        await chon(pg, TU, DEN); const canh = await pg.locator("[data-pwhole]").allInnerTexts(), x = await the();
        ok(`${w}: Lãi theo tháng là số trọn tháng, y như nút Tháng, từng tháng ghi "số cả tháng"`, x.length === 2 && x[0].chu === truoc[0].chu && x[1].chu === nay[0].chu && x[0].cat && x[1].cat, [x, truoc, nay]);
        ok(`${w}: có câu nói rõ không phải số của riêng khoảng đã chọn`, canh.length === 1 && canh[0].includes("trọn tháng") && canh[0].includes(vn(TU)) && canh[0].includes(vn(DEN)), canh);
        await chon(pg, truoc1, truoc2); ok(`${w}: khoảng đúng tháng trước ra y như nút Tháng, không có câu cảnh báo`, (await than(pg)) === tTruoc && !(await pg.locator("[data-pwhole], [data-pcut]").count()));
        await chon(pg, nay1, cuoiThang(today)); ok(`${w}: khoảng đúng tháng này ra y như nút Tháng`, (await than(pg)) === tNay);
        await chon(pg, truoc1, DEN); const y = await the(); ok(`${w}: chỉ tháng bị cắt mới ghi "số cả tháng"`, y.length === 2 && !y[0].cat && y[1].cat === (DEN !== cuoiThang(today)), y);
        ok(`${w} lãi: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
      });
      await thu(`${w} ngày sai`, async () => {
        const pg = await moBC(w, h), loi = async () => [await pg.isVisible("#report-range-error") ? await pg.innerText("#report-range-error") : "", await than(pg), await pg.innerText("#report-label")];
        await pg.click('[data-period="week"]'); const tuan = await than(pg); await pg.click('[data-period="range"]'); const sau = await pg.evaluate(() => [document.getElementById("report-from").value, document.getElementById("report-to").value]);
        const wd = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7, dau = ad(today, -wd); ok(`${w}: lần đầu bấm Chọn ngày thì điền sẵn khoảng đang xem`, sau[0] === dau && sau[1] === ad(dau, 6) && tuan.length > 0, sau);
        for (const [ten, a, b, can] of [["trống Từ ngày", "", DEN, /Chọn đủ/], ["trống Đến ngày", TU, "", /Chọn đủ/], ["trống cả hai", "", "", /Chọn đủ/], ["từ sau đến", DEN, TU, /đang sau/], ["năm gõ dở", "0202-12-01", DEN, /Năm phải từ 2000/], ["năm quá xa", TU, "9999-12-31", /Năm phải từ 2000/]]) {
          await chon(pg, TU, DEN); await chon(pg, a, b); const x = await loi(); ok(`${w} ${ten}: báo rõ, không hiện số nào, không ghi nhãn khoảng nào`, can.test(x[0]) && x[1] === "" && x[2] === "", x.map(y => String(y).slice(0, 120))); }
        await pg.fill("#report-to", DEN); await pg.waitForTimeout(80); const y = await loi(); ok(`${w}: sửa lại đúng thì hết báo, có số`, !y[0] && y[1].length > 100, y[0]);
        // Đang ở Chọn ngày, xóa cả hai ngày rồi bấm lại Chọn ngày (Codex 8083164..a073733 lỗi 5): vẫn nhắc chọn đủ, không lỗi; sang Tháng rồi quay lại thì điền sẵn tháng.
        await chon(pg, "", ""); await pg.click('[data-period="range"]'); await pg.waitForTimeout(80); let z = await loi(); ok(`${w}: xóa cả hai ngày rồi bấm lại Chọn ngày: vẫn nhắc, không lỗi trang`, /Chọn đủ/.test(z[0]) && z[1] === "" && !pg.loi.length, [z[0], pg.loi]);
        await pg.click('[data-period="month"]'); await pg.click('[data-period="range"]'); await pg.waitForTimeout(80); z = await loi(); ok(`${w}: sang Tháng rồi quay lại thì điền sẵn cả tháng`, !z[0] && await pg.inputValue("#report-from") === nay1 && await pg.inputValue("#report-to") === cuoiThang(today), z[0]);
        await chon(pg, DEN, DEN); const mot = soLieu(await doc(pg)); ok(`${w}: từ ngày bằng đến ngày là đúng một ngày`, JSON.stringify(mot) === JSON.stringify(goc(pg.T, DEN, DEN)) && mot.don > 0, mot);
        await chon(pg, "", DEN); await pg.click('.tab[data-screen="order"]'); await pg.click("#screen-order button:has-text('Tìm đơn')"); ok(`${w}: đang chọn ngày dở mà bấm Tìm đơn thì ô tìm vẫn mở`, await pg.isVisible("#rep-dfilter"));
        ok(`${w} ngày sai: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
      });
      await thu(`${w} bố cục`, async () => {
        const pg = await moBC(w, h); await pg.click('[data-period="month"]'); const cu = await than(pg); await chon(pg, TU, DEN);
        const o = await pg.$$eval("#report-periods button, #report-range input", es => es.map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.dataset.period, l: r.left, r: r.right, h: r.height, t: Math.round(r.top) }; })), nut = o.filter(x => !/report/.test(x.id)), lich = o.filter(x => /report/.test(x.id));
        ok(`${w}: đủ 6 nút kỳ, thứ tự cũ giữ nguyên, thấy trọn trong màn`, nut.map(x => x.id).join() === "day,week,month,quarter,year,range" && nut.every(x => x.l >= 0 && x.r <= w && x.h >= 34), nut);
        ok(`${w}: hai ô lịch cạnh nhau, đủ to để bấm, không tràn`, lich.length === 2 && lich[0].t === lich[1].t && lich.every(x => x.h >= 44 && x.r - x.l >= 150 && x.r <= w) && lich[0].r <= lich[1].l && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), lich);
        await pg.click('[data-period="month"]'); ok(`${w}: bấm lại Tháng thì về như cũ, ô lịch ẩn`, (await than(pg)) === cu && !await pg.isVisible("#report-range") && await pg.isVisible("#report-prev"));
        await pg.click('[data-period="range"]'); const giu = await pg.inputValue("#report-from"); ok(`${w}: quay lại Chọn ngày thì còn khoảng đã chọn`, giu === TU, giu); await pg.close();
      });
    }
    // Nút Ngày, Tuần (chủ đồng ý sửa 22/12/2026): "Lãi theo tháng" là số trọn tháng, có ghi rõ; trước đó cộng đơn của ngày, tuần rồi trừ chi phí chung cả tháng.
    for (const [w, h, role] of [[390, 844, "owner"], [1440, 900, "owner"], [1440, 900, "accountant"]]) await thu(`${w} ${role} Ngày, Tuần`, async () => {
      const ten = `${w} ${role}`, pg = await moBC(w, h, { role }), the = () => pg.$$eval("#report-profit [data-pmonth]", es => es.map(e => { const tag = e.querySelector("[data-pcut]"), c = !!tag; if (tag) tag.remove(); return { thang: e.dataset.pmonth, cat: c, chu: e.textContent.replace(/\s+/g, "") }; }));
      await pg.click('[data-period="month"]'); const cua = {}; for (let i = 0; i < 2; i++) { const x = await the(); cua[x[0].thang] = x[0].chu; ok(`${ten}: nút Tháng không có câu nhắc`, x.length === 1 && !x[0].cat && !(await pg.locator("[data-pwhole]").count())); await pg.click("#report-prev"); }
      const dung = (x, thang) => x.map(y => y.thang).join() === thang.join() && x.every(y => y.cat && y.chu === cua[y.thang]), cau = async () => (await pg.locator("[data-pwhole]").allInnerTexts()).join("|");
      await pg.click('[data-period="day"]'); let x = await the(), c = await cau();
      ok(`${ten}: nút Ngày ra số trọn tháng, y như nút Tháng, ghi "số cả tháng"`, dung(x, [today.slice(0, 7)]), [x, cua]);
      ok(`${ten}: nút Ngày có câu nói rõ không phải riêng ngày đang xem`, c.includes("trọn tháng") && c.includes("riêng ngày " + vn(today)) && /Lãi lỗ các đơn/.test(c) === (role === "owner"), c);
      // Lùi từng tuần tới tuần vắt qua hai tháng, hoặc hết tháng này nếu tháng bắt đầu đúng thứ Hai.
      await pg.click('[data-period="week"]'); let vat = 0;
      for (let d = today; ; d = ad(d, -7)) { const wd = (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7, a = ad(d, -wd), b = ad(a, 6); if (b < truoc1) break;
        const thang = [...new Set([a, b].map(z => z.slice(0, 7)))]; x = await the(); c = await cau();
        if (thang.every(m => cua[m])) { if (thang.length === 2) vat++; ok(`${ten}: tuần ${vn(a)}: ${thang.length} tháng, mỗi tháng số trọn tháng, có câu nói rõ`, dung(x, thang) && c.includes(vn(a)) && c.includes(vn(b)), [x, c]); }
        await pg.click("#report-prev"); }
      const thu2 = new Date(nay1 + "T00:00:00Z").getUTCDay() === 1; ok(`${ten}: đã thử tuần vắt qua hai tháng`, vat >= 1 || thu2, vat);
      for (const k of ["quarter", "year"]) { await pg.click(`[data-period="${k}"]`); x = await the(); ok(`${ten}: ${k}: mỗi tháng y như nút Tháng, không câu nhắc`, x.length === (k === "year" ? 12 : 3) && x.every(y => !y.cat && (!cua[y.thang] || y.chu === cua[y.thang])) && !(await cau()), x.map(y => y.thang)); }
      ok(`${ten} Ngày, Tuần: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); });
    await thu("kế toán", async () => { const pg = await moBC(1440, 900, { role: "accountant" }); await chon(pg, TU, DEN); const c = await pg.locator("[data-pwhole]").allInnerTexts();
      ok("Kế toán: câu nhắc trọn tháng không chỉ tới khối chỉ chủ thấy", c.length === 1 && !/Lãi lỗ các đơn/.test(c[0]) && !(await pg.locator("#report-pprofit").count()), c); await pg.close(); });
    await thu("bán hàng", async () => { const pg = await moBC(390, 844, { role: "sales" }); await chon(pg, TU, DEN); ok("Bán hàng: chọn khoảng được, không thấy lãi, giá vốn", soLieu(await doc(pg)).don > 0 && !(await pg.locator("#report-pprofit, #report-profit").count())); await pg.close(); });
  } finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử trình duyệt Báo cáo chọn khoảng ngày: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
