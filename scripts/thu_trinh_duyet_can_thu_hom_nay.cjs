// Thử ô "Cần thu hôm nay" ở màn Hôm nay (định nghĩa đổi 24/12/2026, chủ duyệt) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Khoản đến hạn đúng hôm nay được cộng và có chữ riêng, không gọi là quá hạn. Số trên ô bằng tổng bảng chi tiết. Tổng công nợ không đổi.
// Chạy: node scripts/thu_trinh_duyet_can_thu_hom_nay.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8835);
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const ngay = n => M.ad(M.today, n), vn = s => s.split("-").reverse().join("/"), so = s => Number((s.match(/[\d.]+(?=\s*đ)/) || ["0"])[0].replace(/\./g, ""));
const KH = { nay: [[0, 100000]], ca: [[-10, 200000], [0, 30000], [1, 999000]], mai: [[1, 400000]], hennay: [[0, 10000], [20, 40000]], hensau: [[0, 800000]] };
function duLieu(T) {
  T.receivable_balances.length = 0;   // chỉ giữ các khoản dưới đây để so được từng số
  Object.entries(KH).forEach(([id, ds], i) => {
    T.customers.push({ id, code: "KH-050" + i, name: "Mẫu Thu " + id, group_code: "NH", owner_id: M.U, status: "active", phone: "09660000" + (10 + i), other_contact: null, area: null, note: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
    ds.forEach(([n, tien], k) => T.receivable_balances.push({ id: `r${id}${k}`, order_id: null, customer_id: id, source_kind: "opening", arisen_on: ngay(-30), due_on: ngay(n), goods_due: tien, surcharge_due: 0, total_outstanding: tien, goods_paid: 0, surcharge_paid: 0, voided_at: null }));
  });
  [["hennay", 0], ["hensau", 5]].forEach(([id, n]) => T.contacts.push({ id: "h" + id, customer_id: id, contacted_at: ngay(-3) + "T03:00:00Z", task_group: "debt", action: "response", channel: "call", response_code: null, customer_said: null, next_step: null, call_back_on: null, promised_pay_on: ngay(n), outcome: null, lost_reason: null, created_by: M.U }));
}
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  for (const [w, h] of [[1440, 900], [390, 844]]) try {
    const pg = await M.mo(browser, PORT, w, h, { truoc: duLieu }), chu = s => pg.$eval(s, e => e.innerText); await pg.click('.tab[data-screen="today"]');
    const o = await chu('[data-kpi="collect"]'); ok(`${w} ô số: cộng khoản đến hạn hôm nay, không cộng khoản ngày mai và khách hẹn trả ngày sau`, so(o) === 380000 && /3 khách/.test(o), o);
    const no = await chu('[data-kpi="debt"]'); ok(`${w}: Tổng công nợ giữ nguyên`, so(no) === 2579000 && /5 khách/.test(no), no);
    await pg.click('[data-kpi="collect"]'); const d = id => chu(`#tdetail [data-tcust="${id}"]`).catch(() => "");
    ok(`${w} chi tiết: khách chỉ có khoản đến hạn hôm nay ghi chữ riêng, không gọi là quá hạn`, so(await d("nay")) === 100000 && /1 khoản đến hạn hôm nay/.test(await d("nay")) && !/quá hạn|N\/A|null|NaN/.test(await d("nay")), await d("nay"));
    ok(`${w} chi tiết: có cả hai loại thì ghi đủ hai phần`, so(await d("ca")) === 230000 && (await d("ca")).includes(`1 khoản quá hạn · quá hạn sớm nhất ${vn(ngay(-10))} (10 ngày) · 1 khoản đến hạn hôm nay`), await d("ca"));
    ok(`${w} chi tiết: khách hẹn trả hôm nay lấy toàn bộ nợ, một dòng`, so(await d("hennay")) === 50000 && /tính toàn bộ nợ/.test(await d("hennay")) && await pg.locator('#tdetail [data-tcust="hennay"]').count() === 1, await d("hennay"));
    ok(`${w} chi tiết: không có khách đến hạn ngày mai, khách hẹn trả ngày sau`, await pg.locator('#tdetail :is([data-tcust="mai"], [data-tcust="hensau"])').count() === 0 && await pg.locator("#tdetail [data-tcust]").count() === 3);
    const b = await chu("#tdetail-body"); ok(`${w} chi tiết: tổng bằng số trên ô, chú thích đúng cách tính mới`, so(await chu("#tdetail-body p.row")) === 380000 && /khoản đến hạn đúng hôm nay/.test(b) && /hẹn trả ngày sau thì chỉ tính phần đã quá hạn/.test(b), b.slice(-260));
    ok(`${w}: chữ không tràn, không lỗi trang`, await pg.$$eval("#tdetail-body *", xs => xs.every(e => e.getBoundingClientRect().right <= document.documentElement.clientWidth + 1)) && !pg.loi.length, pg.loi); await pg.close();
  } catch (e) { ok(`${w}: chạy hết bài`, false, String(e.message).slice(0, 300)); }
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Cần thu hôm nay: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
