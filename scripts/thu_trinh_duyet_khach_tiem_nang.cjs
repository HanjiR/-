// Thử màn Khách hàng hai danh sách "Đã mua" và "Tiềm năng" (chủ yêu cầu 24/12/2026) bằng máy chủ giả, dữ liệu giả, ở 1440×900, 1280×800, 390×844.
//   Xếp theo dữ liệu: có đơn chưa hủy là Đã mua; chưa có đơn mà có tiền (nợ, trả trước, cọc, khoản thu) cũng ở Đã mua, không giấu tiền.
//   Tạo đơn đầu tiên thì tự sang Đã mua. Tiềm năng: gọi, ghi phản hồi, hẹn gọi, tạo đơn; không có số mua, nợ, "N/A".
//   Tìm kiếm thấy cả hai bên. Ô chọn khách của đơn vẫn đủ mọi khách. Màn Hôm nay không đổi.
// Chạy: node scripts/thu_trinh_duyet_khach_tiem_nang.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8831), CO = [[1440, 900], [1280, 800], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const vn = iso => iso.split("-").reverse().join("/"), ngay = n => M.ad(M.today, n);
const TEN = ["Bếp Tiệc Mẫu A", "Quầy Hải Sản Mẫu B", "Cỗ Cưới Mẫu C", "Nhà Hàng Thử D", "Tiệm Cơm Mẫu E", "Chị Mẫu F", "Khách Ngừng Mẫu G", "Quán Mẫu H"];
const TIEN = ["credit", "deposit", "payment", "opening", "openingPaid", "rejected", "cancelled", "confirmed", "prospectBought"];
// t0..t7: chưa mua. t0 chưa gọi; t1 đến hẹn hôm qua; t2 hẹn 3 ngày nữa; t3 gọi 9 ngày trước; t4 không số, chưa gọi; t5 báo không mua; t6 đã ngừng; t7 đến hẹn hôm nay.
// m_*: chưa có đơn giao nhưng có tiền hoặc có đơn, để xem xếp vào đâu.
function duLieu(T) {
  const khach = (id, code, name, i, x) => T.customers.push(Object.assign({ id, code, name, group_code: ["HST", "NH", "LE"][i % 3], owner_id: null, status: "active", phone: "09110000" + (20 + i), area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null }, x));
  TEN.forEach((n, i) => khach("t" + i, "KH-01" + String(i).padStart(2, "0"), n, i, i === 4 ? { phone: null } : i === 6 ? { status: "stopped" } : i === 0 ? { status: "prospect" } : {}));
  TIEN.forEach((k, i) => khach("m_" + k, "KH-02" + String(i).padStart(2, "0"), "Mẫu Tiền " + i, i, { phone: "09220000" + (20 + i), status: k === "prospectBought" ? "prospect" : "active" }));
  const lh = (cid, n, cb, o) => T.contacts.push(Object.assign({ id: "x" + cid, customer_id: cid, contacted_at: ngay(-n) + "T03:00:00Z", task_group: "care", action: "response", channel: "call", response_code: null, customer_said: "Hỏi giá", next_step: null, call_back_on: cb, promised_pay_on: null, outcome: null, lost_reason: null, created_by: M.U }, o));
  lh("t1", 3, ngay(-1)); lh("t2", 1, ngay(3)); lh("t3", 9, null); lh("t5", 2, null, { outcome: "lost", lost_reason: "Đã có mối" }); lh("t7", 5, M.today);
  T.customer_credits.push({ customer_id: "m_credit", credit: 150000, refund_pending: 0 });
  T.deposits_held = [{ payment_id: "pcoc", customer_id: "m_deposit", order_id: null, paid_on: ngay(-2), amount: 200000, used: 0, pending: 0, held: 200000, refunded: 0, refund_pending: 0 }];
  const thu = (id, cid, status) => T.payments.push({ id, customer_id: cid, order_id: null, paid_on: ngay(-2), amount: 100000, method: "cash", status, is_deposit: false, created_at: ngay(-2) + "T01:00:00Z", created_by: M.U });
  thu("pm", "m_payment", "pending"); thu("pr", "m_rejected", "rejected");
  const no = (cid, con) => T.receivable_balances.push({ id: "r" + cid, order_id: null, customer_id: cid, source_kind: "opening", arisen_on: ngay(-20), due_on: ngay(5), goods_due: 300000, surcharge_due: 0, total_outstanding: con, goods_paid: 300000 - con, surcharge_paid: 0, voided_at: null });
  no("m_opening", 300000); no("m_openingPaid", 0);
  const don = (cid, status, n) => T.orders.push({ id: "o" + cid, order_no: 900 + n, customer_id: cid, status, delivery_on: ngay(status === "delivered" ? -3 : 1), delivery_place: null, delivered_at: status === "delivered" ? ngay(-3) + "T03:00:00Z" : null, delivered_by: null, shipping_payer: "customer", shipping_cost: null, surcharge_bp: 450, goods_total: 0, surcharge_total: 0, grand_total: 0, discount_total: 0, created_at: ngay(-3) + "T02:00:00Z", profit_approved_at: null });
  don("m_cancelled", "cancelled", 1); don("m_confirmed", "confirmed", 2); don("m_prospectBought", "delivered", 3);
}
const ds = pg => pg.$$eval("#customer-list li[data-id]", xs => xs.map(x => x.dataset.id)), chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText);
const so = pg => pg.$$eval("#customer-tabs .count", xs => xs.map(x => Number(x.textContent)));
const tran = pg => pg.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll("#screen-customers *")].filter(e => e.offsetParent && !e.closest(".chips") && (e.getBoundingClientRect().right > w + 1 || (e.matches("button, a, .nm b, .cells > span") && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline"))).map(e => e.className + ":" + e.textContent.trim().slice(0, 30)); });
const LEAD = ["t1", "t7", "t0", "t4", "t2", "t3", "t6", "t5"];

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  // Máy chủ thật tự điền kênh "call" khi hẹn gọi không gửi kênh; máy giả cũng vậy.
  const moKH = async (w, h, tuy = {}) => { const pg = await M.mo(browser, PORT, w, h, Object.assign({}, tuy, { nut: async (b, pt, than, q) => { const x = tuy.nut ? await tuy.nut(b, pt, than, q) : null; if (!x && b === "contacts" && pt === "POST" && !than.channel) {
    const y = Object.assign({ id: "ctm" + pg.T.contacts.length, contacted_at: new Date().toISOString(), created_by: M.U, channel: "call", response_code: null, customer_said: null, next_step: null, call_back_on: null, promised_pay_on: null, outcome: null, lost_reason: null }, than); if (tuy.cham) await new Promise(z => setTimeout(z, tuy.cham)); pg.T.contacts.unshift(y); return { status: 201, json: y }; } return x; }, truoc: T => { duLieu(T); if (tuy.them) tuy.them(T); } })); await pg.click('.tab[data-screen="customers"]'); await pg.waitForSelector("#customer-list li[data-id]"); return pg; };
  const tn = pg => pg.click('[data-ctab="lead"]');

  // Antigravity 2a2a7d6..73679ae mục 1: lề của .secondary đè lề hẹp của hàng nút, nút Gọi bị ép nhỏ, nút Tạo đơn lòi khỏi hàng ở máy hẹp.
  // Antigravity 2a2a7d6..73679ae mục 6: lần liên hệ gần nhất phải theo thời gian thật, không theo thứ tự chữ.
  await thu("giờ liên hệ", async () => {
    const G = [["có và không có phần lẻ giây", "T07:00:00+00:00", "T07:00:00.250000+00:00"], ["khác múi giờ", "T08:00:00+07:00", "T02:30:00+00:00"]];
    const pg = await M.mo(browser, PORT, 1440, 900, { truoc: T => G.forEach(([, cu, moi], i) => { T.customers.push({ id: "g" + i, code: "KH-030" + i, name: "Mẫu Giờ " + i, group_code: "HST", owner_id: null, status: "active", phone: null, area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
      [[cu, "Lần cũ", ngay(-1)], [moi, "Lần mới", ngay(4)]].forEach(([gio, noi, hen], k) => T.contacts.push({ id: `g${i}${k}`, customer_id: "g" + i, contacted_at: ngay(-2) + gio, task_group: "care", action: "response", channel: "call", response_code: null, customer_said: noi, next_step: null, call_back_on: hen, promised_pay_on: null, outcome: null, lost_reason: null, created_by: M.U })); }) });
    await pg.click('.tab[data-screen="customers"]'); await tn(pg); for (let i = 0; i < G.length; i++) { const c = await chu(pg, `li[data-id="g${i}"]`); ok(`giờ ${G[i][0]}: hiện lần mới và ngày hẹn của lần mới`, /Lần mới/.test(c) && c.includes(vn(ngay(4))) && !/Đến hẹn gọi/.test(c), c); } await pg.close();
  });
  for (const [w, h] of [[320, 640], [360, 780], [390, 844], [430, 932], [1280, 800]]) await thu(`hàng nút ${w}`, async () => {
    const pg = await moKH(w, h); await tn(pg); const x = await pg.$eval('li[data-id="t1"] .lead-act', a => ({ n: a.children.length, du: a.scrollWidth - a.clientWidth, rong: [...a.children].map(e => e.getBoundingClientRect().width), cao: [...a.children].map(e => e.offsetHeight), chu: [...a.children].every(e => e.scrollWidth <= e.clientWidth) }));
    ok(`${w}: hàng nút nằm gọn trong thẻ, không cắt chữ`, x.n === (w < 1200 ? 4 : 3) && x.du <= 0 && x.chu, x); if (w > 320) ok(`${w}: các nút chia đều`, Math.max(...x.rong) - Math.min(...x.rong) <= 1, x.rong); ok(`${w}: các nút cao bằng nhau, đủ bấm`, new Set(x.cao).size === 1 && x.cao[0] >= (w < 1200 ? 40 : 36), x.cao); await pg.close();
  });
  for (const [w, h] of CO) await thu(`hai danh sách ${w}`, async () => {
    const pg = await moKH(w, h), mua = await ds(pg);
    ok(`${w}: mở màn thì ở Đã mua, có số đếm hai bên`, await pg.getAttribute('[data-ctab="bought"]', "aria-pressed") === "true" && JSON.stringify(await so(pg)) === "[29,10]" && mua.length === 29, await so(pg));
    ok(`${w}: có tiền hoặc đơn chưa hủy thì ở Đã mua, kể cả chưa mua lần nào`, ["credit", "deposit", "payment", "opening", "openingPaid", "confirmed", "prospectBought"].every(k => mua.includes("m_" + k)) && !mua.some(x => /^t\d/.test(x)), mua.filter(x => x[0] !== "c"));
    ok(`${w}: đã mua thì không còn nhãn Tiềm năng`, !/Tiềm năng/.test(await chu(pg, '#customer-list li[data-id="m_prospectBought"]')));
    await tn(pg); const d = await ds(pg); ok(`${w} Tiềm năng: đơn đã hủy, khoản thu bị từ chối thì vẫn là tiềm năng`, d.includes("m_cancelled") && d.includes("m_rejected") && d.length === 10, d);
    ok(`${w} Tiềm năng: đến hẹn trước, rồi chưa gọi, hẹn sau, đã gọi lâu; không mua và ngừng ở cuối`, d.filter(x => x[0] === "t").join() === LEAD.join(), d);
    const c = await chu(pg, "#customer-list"); ok(`${w} Tiềm năng: không có N/A, nợ, ngày mua`, !/N\/A|–|Không nợ|Đang nợ|Mua gần nhất|Dự kiến mua lại|Hạn trả| đ\b/.test(c), c.slice(0, 400));
    const t1 = await chu(pg, 'li[data-id="t1"]'); ok(`${w} Tiềm năng: tên, nhóm, số gọi được, lần liên hệ, ngày hẹn`, [TEN[1], "Nhà hàng", "0911000021", vn(ngay(-3)), vn(ngay(-1)), "Đến hẹn gọi"].every(x => t1.includes(x)) && await pg.getAttribute('li[data-id="t1"] a.lead-tel', "href") === "tel:0911000021", t1);
    ok(`${w} Tiềm năng: chưa có số thì ghi rõ, không có liên kết gọi`, /Chưa có số/.test(await chu(pg, 'li[data-id="t4"]')) && await pg.locator('li[data-id="t4"] a').count() === 0 && /Chưa gọi lần nào/.test(await chu(pg, 'li[data-id="t0"]')));
    ok(`${w} Tiềm năng: không tràn, không cắt chữ`, !(await tran(pg)).length, await tran(pg));
    ok(`${w} Tiềm năng: nút bấm đủ cao`, await pg.$$eval(".lead-act > *", (xs, m) => xs.every(x => x.offsetHeight >= m), w === 390 ? 40 : 36));
    await pg.$eval('li[data-id="t1"] a.lead-tel', a => { a.addEventListener("click", e => e.preventDefault()); a.click(); }); ok(`${w}: bấm số điện thoại không mở hồ sơ`, !await pg.isVisible("#sheet"));
    await pg.click('li[data-id="t0"] :is(.nm, .card-top)'); const s = await chu(pg, "#sheet-body"); ok(`${w} hồ sơ khách chưa mua: không có N/A và các dòng về mua hàng, có nhãn Tiềm năng thấy được`, !/N\/A|Dự kiến mua lại|Mua gần nhất|Chu kỳ|Hay lấy|Số đơn đã giao/.test(s) && /Tiềm năng/.test(s) && /Tỉ lệ thu thêm/.test(s) && await pg.$eval("#sheet-body .badge.prospect", e => getComputedStyle(e).backgroundColor) !== "rgba(0, 0, 0, 0)", s.slice(0, 500));
    ok(`${w}: mở hồ sơ thì danh sách không tràn`, w === 390 || !(await tran(pg)).length, await tran(pg)); await pg.click("#sheet [data-close]");
    await pg.click('[data-ctab="bought"]'); await pg.click('li[data-id="c1"]'); ok(`${w} hồ sơ khách đã mua: giữ đủ các dòng như cũ`, ["Dự kiến mua lại", "Mua gần nhất", "Chu kỳ", "Hay lấy", "Số đơn đã giao"].every(x => s !== x) && /Dự kiến mua lại[\s\S]*Hay lấy/.test(await chu(pg, "#sheet-body"))); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });

  for (const [w, h] of [CO[0], CO[2]]) await thu(`tìm và lọc ${w}`, async () => {
    const pg = await moKH(w, h), muc = () => pg.$$eval("#customer-list [data-csect]", xs => xs.map(x => x.dataset.csect + ":" + x.querySelector(".count").textContent)), vt = async () => (await pg.locator("#search").boundingBox()).y, y0 = await vt();
    await pg.fill("#search", "mẫu b"); ok(`${w} tìm: khách tiềm năng thấy ngay khi đang ở Đã mua, có tiêu đề danh sách`, (await muc()).includes("lead:1") && (await ds(pg)).includes("t1"), [await muc(), await ds(pg)]);
    await pg.fill("#search", "mẫu"); const m = await muc(); ok(`${w} tìm: khớp cả hai bên thì hiện cả hai, mỗi bên một tiêu đề`, m.length === 2 && m[0].startsWith("bought:") && m[1].startsWith("lead:") && !await pg.isVisible("#customer-tabs"), m); ok(`${w} tìm: ô tìm không nhảy chỗ`, await vt() === y0);
    await pg.fill("#search", "0911000021"); ok(`${w} tìm theo số điện thoại`, (await ds(pg)).join() === "t1"); await pg.fill("#search", "không có ai"); ok(`${w} tìm: không thấy thì nói rõ`, /Không có khách nào khớp/.test(await chu(pg, "#customer-list")));
    await pg.fill("#search", ""); ok(`${w}: xóa ô tìm thì về danh sách cũ`, (await ds(pg)).length === 29 && await pg.isVisible("#customer-tabs")); await pg.click('#group-filters [data-group="NH"]'); const x = await so(pg); await tn(pg); ok(`${w} lọc nhóm: số đếm và danh sách theo nhóm`, (await ds(pg)).length === x[1] && x[1] > 0 && x[1] < 10 && (await pg.$$eval("#customer-list li[data-id]", xs => xs.every(e => /Nhà hàng/.test(e.innerText)))), x);
    await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); ok(`${w}: ô chọn khách của đơn vẫn đủ mọi khách`, await pg.locator("#picker-list [data-pick]").count() === 39, await pg.locator("#picker-list [data-pick]").count()); await pg.close();
  });

  for (const [w, h] of [CO[0], CO[2]]) await thu(`gọi, hẹn ${w}`, async () => {
    const pg = await moKH(w, h); await tn(pg);
    await pg.click('li[data-id="t0"] [data-lsched]'); await pg.fill("#csched-date", ngay(2)); await pg.click("#csched-save"); await pg.waitForTimeout(300); let k = await chu(pg, 'li[data-id="t0"]');
    ok(`${w}: hẹn gọi xong thì dòng khách đổi ngay, báo tại danh sách, không đẩy lên thanh`, k.includes(vn(ngay(2))) && k.includes(vn(M.today)) && /Đã lưu lần liên hệ với Bếp Tiệc Mẫu A/.test(await chu(pg, "#customer-notice")) && !await pg.isVisible("#late"), [k, await chu(pg, "#customer-notice")]);
    ok(`${w}: đã hẹn thì xếp theo ngày hẹn`, (await ds(pg)).filter(x => x[0] === "t").join() === "t1,t7,t4,t0,t2,t3,t6,t5", await ds(pg)); await pg.click('li[data-id="t1"] [data-lresp]'); await pg.fill("#cresp-said", "Để tuần sau"); await pg.click("#cresp-save"); await pg.waitForTimeout(300); const g = pg.T.contacts[0];
    ok(`${w}: ghi phản hồi đúng khách, đúng nhóm việc, lời báo thay lời cũ`, g.customer_id === "t1" && g.task_group === "care" && g.customer_said === "Để tuần sau" && /Quầy Hải Sản Mẫu B/.test(await chu(pg, "#customer-notice")) && !/Đến hẹn gọi/.test(await chu(pg, 'li[data-id="t1"]')), g);
    await pg.click('.tab[data-screen="today"]'); await pg.click('.tab[data-screen="customers"]'); ok(`${w}: rời màn rồi quay lại thì lời báo cũ không còn`, !await pg.isVisible("#customer-notice")); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    const p2 = await moKH(w, h, { nut: async (b, pt) => b === "contacts" && pt === "POST" ? { status: 504 } : null }); await tn(p2); await p2.click('li[data-id="t0"] [data-lsched]'); await p2.click("#csched-save"); await p2.waitForTimeout(900); const bao = await p2.evaluate(() => ["#csched-error", "#customer-notice", "#late"].map(s => document.querySelector(s)).filter(e => e.offsetParent || getComputedStyle(e).position === "fixed").map(e => e.innerText).join(" ")); ok(`${w}: mất phản hồi khi lưu hẹn thì vẫn báo chưa rõ`, /[Cc]hưa rõ/.test(bao), bao); await p2.close();
    const p3 = await moKH(w, h, { cham: 600 }); await tn(p3); await p3.click('li[data-id="t0"] [data-lsched]'); await p3.click("#csched-save"); await p3.waitForTimeout(100); await p3.evaluate(() => { document.getElementById("csched").hidden = true; }); await p3.click('.tab[data-screen="report"]'); await p3.waitForTimeout(900); ok(`${w}: rời màn trước khi lưu xong thì báo trên thanh`, /Bếp Tiệc Mẫu A/.test(await chu(p3, "#late")), await chu(p3, "#late")); await p3.close();
  });

  for (const [w, h] of [CO[0], CO[2]]) await thu(`tạo đơn ${w}`, async () => {
    let T, dong = []; const pg = await moKH(w, h, { them: x => { T = x; }, nut: async (b, pt, than, q) => { const xs = than ? [].concat(than) : [];
      if (b === "orders" && pt === "POST") { T.orders.push(Object.assign({ order_no: 999, status: "draft", goods_total: 380000, surcharge_total: 17100, grand_total: 397100, discount_total: 0, created_at: new Date().toISOString(), delivered_at: null, profit_approved_at: null }, than)); return { status: 201, json: { order_no: 999, grand_total: 397100 } }; }
      if (b === "orders" && pt === "PATCH") { Object.assign(T.orders.find(o => "eq." + o.id === q.get("id")), than, { delivered_at: new Date().toISOString() }); return { status: 200, json: { order_no: 999, grand_total: 397100 } }; }
      if (b === "order_lines" && pt === "POST") { dong = xs; return { status: 201, json: xs.map(r => ({ id: r.id })) }; } if (b === "order_line_costs" && pt === "GET" && q.get("order_line_id")) return { status: 200, json: dong.map((r, i) => ({ id: i + 1, order_line_id: r.id, unit_cost: 300000, note: null })) }; return null; } });
    await tn(pg); await pg.click('li[data-id="t0"] [data-lorder]'); ok(`${w}: bấm Tạo đơn thì sang Nhập đơn, đã chọn khách`, await pg.isVisible("#screen-order") && /KH-0100/.test(await chu(pg, "#order-customer"))); await pg.click('[data-sku="SP01"]');
    await pg.click('.tab[data-screen="customers"]'); await pg.click('li[data-id="t3"] [data-lorder]'); ok(`${w}: đang nhập dở đơn khác thì mở hồ sơ, không làm mất đơn`, await pg.isVisible("#sheet") && await pg.isVisible("#screen-customers")); await pg.click("#sheet [data-close]"); await pg.click('.tab[data-screen="order"]'); ok(`${w}: đơn đang nhập còn nguyên`, /KH-0100/.test(await chu(pg, "#order-customer")) && await pg.locator("#order-lines > .line").count() === 1);
    await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); await pg.waitForTimeout(300); await pg.evaluate(() => { document.getElementById("saved").hidden = true; }); await pg.click('.tab[data-screen="customers"]'); const a = await so(pg); await pg.click('[data-ctab="bought"]'); const co = (await ds(pg)).includes("t0"); await tn(pg);
    ok(`${w}: tạo đơn đầu tiên xong thì khách tự sang Đã mua`, co && !(await ds(pg)).includes("t0") && JSON.stringify(a) === "[30,9]", a); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });

  await thu("Hôm nay và vai khác", async () => {
    const pg = await M.mo(browser, PORT, 1440, 900, { truoc: duLieu }); const x = await pg.$$eval("#today-list [data-task]", xs => xs.map(e => e.dataset.task)).then(async a => { while (await pg.isVisible("#today-more")) await pg.click("#today-more"); return pg.$$eval("#today-list [data-task]", xs => xs.map(e => e.dataset.task)); });
    ok("Hôm nay: chỉ khách tiềm năng đến hẹn (và khách đánh dấu tiềm năng chưa gọi) hiện, không đổ cả danh sách vào", x.filter(i => /^t\d/.test(i)).sort().join() === "t0,t1,t7", x); await pg.close();
    for (const [role, n] of [["accountant", 1], ["sales", 3]]) { const p = await M.mo(browser, PORT, 1440, 900, { truoc: duLieu, role }); await p.click('.tab[data-screen="customers"]'); await tn(p); ok(`${role}: chỉ hiện nút được phép ghi`, await p.locator('li[data-id="t0"] .lead-act button').count() === n, await p.locator('li[data-id="t0"] .lead-act button').count()); await p.close(); }
  });
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Khách hàng Đã mua, Tiềm năng: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
