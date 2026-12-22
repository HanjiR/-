// Bộ thử "Ô tiền có dấu chấm ở mọi màn" (22/12/2026). App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// Mỗi ca điền một ô ghi bằng bàn phím rồi bấm lưu, giữ lại NGUYÊN VĂN lệnh gửi máy chủ và so với nội dung phải gửi. Ô phải hiện dấu chấm.
// So với bản cũ: HH86_APP=<app cũ> HH86_CU=1 HH86_GHI=<tệp>, rồi chạy lại trên bản mới với HH86_GHI=<tệp khác> và so hai tệp.
// Chạy: node scripts/thu_trinh_duyet_o_tien.cjs
const { chromium } = require("playwright"), fs = require("fs");
const { taoMay, mo, today, ad, U } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8798, CU = process.env.HH86_CU === "1", GHI = process.env.HH86_GHI;
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); } };
const hien = (pg, c) => pg.locator(c).evaluate(e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(e));   // chữ người dùng nhìn thấy
const cham = s => String(s).replace(/\B(?=(\d{3})+$)/g, ".");
const go = async (pg, c, so) => { await pg.click(c); await pg.keyboard.press("Control+A"); await pg.keyboard.type(String(so)); await pg.keyboard.press("Tab"); await pg.waitForTimeout(60); if (!CU) ok(`${pg.ca}: ô ${c} hiện dấu chấm`, await hien(pg, c) === cham(so), await hien(pg, c)); };
const hoSo = async (pg, id) => { await pg.click('.tab[data-screen="customers"]'); await pg.click(`li.card[data-id="${id}"]`); await pg.waitForSelector("#sheet:not([hidden])"); };
const manPhu = async (pg, s) => { await pg.click('.tab[data-screen="report"]'); await pg.click(`[data-go="${s}"]`); await pg.waitForTimeout(250); };
const don = (pg, id) => pg.T.orders.find(o => o.customer_id === id && o.status === "delivered").id;
const chinh = async (pg, kieu) => { await hoSo(pg, "c1"); await pg.click(`#sheet [data-oadj="${don(pg, "c1")}"]`); await pg.click(`#oform-body [data-okind="${kieu}"]`); };
const luu = pg => pg.click("#oform-save");
const coc = T => { T.payments.push({ id: "pcoc", customer_id: "c1", order_id: null, paid_on: today, amount: 700000, method: "cash", status: "confirmed", is_deposit: true, created_at: today + "T01:00:00Z", created_by: U });
  T.deposits_held = [{ payment_id: "pcoc", customer_id: "c1", order_id: null, paid_on: today, amount: 700000, used: 0, pending: 0, held: 700000, refunded: 0, refund_pending: 0 }]; };
const loaiChi = T => { T.expense_categories = [{ id: 1, name: "Điện mẫu", is_salary: false, note_required: false, sort_order: 1, is_active: true }]; };
const cuoc = T => T.orders.filter(o => o.customer_id === "c1").forEach(o => { o.shipping_payer = "shop"; o.shipping_cost = 20000; });
// Mỗi ca: tên, sửa dữ liệu trước khi mở, thao tác, các đoạn phải có trong lệnh gửi đi.
const CA = [
  ["Sửa đơn: đơn giá, chiết khấu", null, async pg => { await hoSo(pg, "c3"); await pg.click("#sheet [data-oedit]"); await go(pg, '[data-oprice="0"]', 1234500); await go(pg, "#oedit-discount", 25000); await luu(pg); }, ['"unit_price":1234500', '"discount_total":25000']],
  ["Cước HH86 chịu", cuoc, async pg => { await hoSo(pg, "c1"); await pg.click("#sheet [data-oshipcost]"); if (!CU) ok("Cước: số cũ điền sẵn có dấu chấm", await hien(pg, "#of-shipcost") === "20.000"); await go(pg, "#of-shipcost", 35000); await luu(pg); }, ['"shipping_cost":35000']],
  ["Giá vốn và chi phí của đơn đã có", null, async pg => { await hoSo(pg, "c1"); await pg.click("#sheet [data-ocost]"); await go(pg, "#oform-body .cost-row >> nth=0 >> [data-ccost]", 1111000); await pg.fill("#oform-body .cost-row >> nth=0 >> [data-ccnote]", "Lý do mẫu"); await pg.selectOption("#ocost-kind", { index: 1 }); await go(pg, "#ocost-amount", 45000); await pg.fill("#ocost-note", "Ghi chú mẫu"); await luu(pg); }, ['"unit_cost":1111000', '"amount":45000']],
  ["Chi phí đơn số âm (dòng sửa sai)", null, async pg => { await hoSo(pg, "c1"); await pg.click("#sheet [data-ocost]"); await pg.selectOption("#ocost-kind", { index: 1 }); await pg.click("#ocost-amount"); await pg.keyboard.type("-45000"); if (!CU) ok("Chi phí âm hiện đúng", await hien(pg, "#ocost-amount") === "-45.000"); await pg.fill("#ocost-note", "Sửa sai mẫu"); await luu(pg); }, ['"amount":-45000']],
  ["Điều chỉnh: đổi giá", null, async pg => { await chinh(pg, "price_change"); await pg.click('[data-odir="down"]'); await go(pg, "#oadj-amount", 1500); await pg.fill("#oadj-reason", "Lý do mẫu"); await luu(pg); }, [/"(unit_price|goods_change)":-?\d+/]],
  ["Điều chỉnh: giao nhầm hàng", null, async pg => { await chinh(pg, "wrong_item"); await pg.fill("#oadj-qty", "1"); await pg.selectOption("#oadj-tosku", "SP06"); await go(pg, "#oadj-toprice", 1150000); await pg.fill("#oadj-reason", "Lý do mẫu"); await luu(pg); }, ['1150000']],
  ["Điều chỉnh: sửa ghi sai", null, async pg => { await chinh(pg, "entry_fix"); await go(pg, "#oadj-fixprice", 1395000); await pg.fill("#oadj-reason", "Lý do mẫu"); await luu(pg); }, ['1395000']],
  ["Trả hàng kèm cước", null, async pg => { await chinh(pg, "return"); await pg.fill("#oadj-qty", "1"); await pg.selectOption("#of-code", "changed_mind"); await pg.selectOption("#of-shipcase", "shop_billed"); await go(pg, "#of-shipamount", 60000); await pg.click('#oform-body [data-oshipm="cash"]'); await luu(pg); }, ['"amount":60000']],
  ["Chi phí tháng", loaiChi, async pg => { await manPhu(pg, "monthly"); await pg.selectOption("#mx-cat", "1"); await go(pg, "#mx-amount", 12500000); await pg.fill("#mx-note", "Tháng mẫu"); await pg.click("[data-mx-add]"); }, ['"amount":12500000']],
  ["Đối chiếu tiền tuần", null, async pg => { await manPhu(pg, "recon"); await go(pg, "#rc-transfer", 3250000); await go(pg, "#rc-cash", 0); await pg.fill("#rc-note", "Lệch mẫu"); await pg.click("#rc-save"); }, ['"transfer_actual":3250000', '"cash_actual":0']],
  ["Cài đặt: mốc doanh thu, ngưỡng hoàn tiền", null, async pg => { await manPhu(pg, "settings"); await pg.fill("#s-alert", "80"); await go(pg, "#s-threshold", 2500000000); await go(pg, "#s-refund", 300000); await pg.click('#set-money [data-set-save], #set-money button.primary'); }, ['"revenue_threshold":2500000000', '"refund_approval_threshold":300000', '"default_surcharge_bp":450']],
  ["Cài đặt: giá bán", T => { T.customer_groups.push({ code: "retail", name: "Khách lẻ mẫu", default_cycle_days: 30, default_pay_days: 0, is_active: true }); }, async pg => { await manPhu(pg, "settings"); await go(pg, '[data-swholesale="SP01"]', 395000); await go(pg, '[data-sretail="SP02"]', 1335000); await pg.click('#set-prices button.primary'); }, ['"price":395000', '"price":1335000']],
  ["Cài đặt: giá vốn, lãi tối thiểu", null, async pg => { await manPhu(pg, "settings"); await go(pg, '[data-scost="SP01"]', 305000); await go(pg, "#s-minmargin", 65000); await pg.click('#set-costs button.primary'); }, ['"cost":305000', '"min_margin_per_kg":65000']],
  ["Nợ đầu kỳ", null, async pg => { await manPhu(pg, "opening"); await pg.selectOption("#od-cid", "c2"); await go(pg, "#od-amount", 7850000); await pg.fill("#od-arisen", ad(today, -30)); await pg.fill("#od-due", ad(today, -10)); await pg.selectOption("#od-src", "bank"); await pg.fill("#od-ev", "Sao kê mẫu"); await pg.click("[data-od-add]"); }, ['"p_amount":7850000']],
  ["Ghi tiền cọc", null, async pg => { await hoSo(pg, "c1"); await pg.click('#sheet [data-deposit="c1"]'); await go(pg, "#pay-amount", 1250000); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); }, ['"amount":1250000', '"is_deposit":true']],
  ["Trừ cọc vào nợ", coc, async pg => { await hoSo(pg, "c1"); await pg.click('#sheet [data-duse="c1"]'); await go(pg, "#duse-amount", 123000); await pg.click("#duse-save"); }, ['"amount":123000']],
  ["Hoàn tiền", coc, async pg => { await hoSo(pg, "c1"); await pg.click('#sheet [data-refund="c1"]'); await go(pg, "#refund-amount", 150000); await pg.fill("#refund-reason", "Khách xin lại (mẫu)"); await pg.click('#refund-method [data-pm="cash"]').catch(() => null); await pg.click("#refund-save"); }, ['"amount":150000']],
];
(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const loc = process.env.HH86_CA; if (GHI) fs.writeFileSync(GHI, "");
  try {
    for (const [w, h] of [[1440, 900], [390, 844]]) for (const [ten, truoc, viec, can] of CA) {
      if (loc && !ten.includes(loc)) continue;
      const gui = []; let pg; const ca = ten + " " + w;
      try {
        pg = await mo(browser, PORT, w, h, { truoc: T => truoc && truoc(T), nut: (bang, pt, x) => {
          if (pt === "GET" || pt === "HEAD" || (/^hh86_/.test(bang) && !/^hh86_ghi|^hh86_sua/.test(bang))) return null;
          gui.push(`${pt} ${bang} ${JSON.stringify(x)}`);
          return { status: pt === "POST" && !/^hh86_/.test(bang) ? 201 : 200, json: Array.isArray(x) ? x.map((r, i) => ({ id: r.id || (/product_costs|group_prices|order_line_costs/.test(bang) ? i + 900 : "mau-" + i), status: "approved" })) : { id: "mau-1", status: "confirmed", repeat: false } }; } });
        pg.ca = ca; pg.setDefaultTimeout(2500); await viec(pg); await pg.waitForTimeout(500);
        const noi = gui.join("\n"); ok(`${ca}: gửi đúng số nguyên`, gui.length && can.every(c => c instanceof RegExp ? c.test(noi) : noi.includes(c)), gui.length ? gui : await pg.$$eval(".error:not([hidden])", es => es.map(e => e.textContent).filter(Boolean)));
        ok(`${ca}: không số nào gửi thành chữ hay có dấu chấm`, !/"(amount|unit_price|unit_cost|price|cost|p_amount|goods_change|shipping_cost|discount_total|transfer_actual|cash_actual|revenue_threshold|refund_approval_threshold|min_margin_per_kg)":("|-?\d+\.)/.test(noi));
        ok(`${ca}: không lỗi trang`, !pg.loi.length, pg.loi);
      } catch (e) { ok(`${ca}: chạy hết bài`, false, String(e.message).split("\n").slice(0, 3)); }
      if (GHI) fs.appendFileSync(GHI, gui.map(x => `${ca} | ${x.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<mã>").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<giờ>")}`).join("\n") + "\n");
      if (pg) await pg.close();
    }
  } finally { await browser.close(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử trình duyệt Ô tiền có dấu chấm ở mọi màn: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
