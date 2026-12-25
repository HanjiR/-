// Thử tích màu khách tiềm năng (chủ yêu cầu 24/12/2026: xanh lá Khách hot A, vàng Khách hot B, đỏ Khách khó mua) bằng máy chủ giả, dữ liệu giả, ở 1440×900, 1280×800, 390×844.
//   Tích trên dòng khách và trong hồ sơ, bấm lại thì bỏ; lọc theo màu có số đếm; xếp: đến hẹn, hot A, hot B, chưa tích, khó mua. Kế toán chỉ xem.
//   Máy chủ chưa có cột màu thì ẩn hết phần này, app chạy như cũ. Máy chủ lỗi thì màu giữ như cũ và báo rõ.
// Chạy: node scripts/thu_trinh_duyet_tich_mau.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8834), CO = [[1440, 900], [1280, 800], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const ngay = n => M.ad(M.today, n), NEN = { hot_a: "rgb(27, 127, 59)", hot_b: "rgb(242, 189, 0)", kho_mua: "rgb(192, 57, 43)" };
// kho: khó mua; trong: chưa tích; b, a: hot; henkho: khó mua nhưng đến hẹn hôm nay; hena: hot A đến hẹn; thoi: hot A đã báo không mua.
const KH = [["kho", "kho_mua"], ["trong", null], ["b", "hot_b"], ["a", "hot_a"], ["henkho", "kho_mua"], ["hena", "hot_a"], ["thoi", "hot_a"], ["trong2", null]];
const duLieu = coCot => T => {
  KH.forEach(([id, mau], i) => T.customers.push({ id, code: "KH-04" + String(i).padStart(2, "0"), name: "Mẫu Khách " + id, group_code: i % 2 ? "NH" : "HST", owner_id: M.U, status: "active", phone: "09550000" + (10 + i), other_contact: null, area: null, note: null, delivery_place: null,
    manual_cycle_days: null, pay_days: null, surcharge_bp: null, lead_color: mau }));
  T.customers.forEach(c => { if (!coCot) delete c.lead_color; else if (c.lead_color === undefined) c.lead_color = c.id === "c1" ? "hot_a" : null; });
  const lh = (cid, cb, o) => T.contacts.push(Object.assign({ id: "x" + cid, customer_id: cid, contacted_at: ngay(-3) + "T03:00:00Z", task_group: "care", action: "response", channel: "call", response_code: null, customer_said: "Hỏi giá", next_step: null, call_back_on: cb, promised_pay_on: null, outcome: null, lost_reason: null, created_by: M.U }, o));
  lh("henkho", M.today); lh("hena", M.today); lh("thoi", null, { outcome: "lost", lost_reason: "Đã có mối" });
};
// Máy chủ thật: điều kiện không khớp thì không sửa dòng nào, trả 406 PGRST116.
const KHONG_KHOP = { status: 406, json: { code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "Cannot coerce the result to a single JSON object" } };
const chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText), ds = pg => pg.$$eval("#customer-list li[data-id]", xs => xs.map(x => x.dataset.id).join());
const bat = (pg, goc) => pg.$$eval(goc + ' [data-color][aria-pressed="true"]', xs => xs.map(x => x.dataset.color).join()), dem = pg => pg.$$eval("#lead-colors .count", xs => xs.map(x => x.textContent).join());
const tran = pg => pg.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll("#screen-customers *, #sheet:not([hidden]) *")].filter(e => e.offsetParent && !e.closest(".chips") && (e.getBoundingClientRect().right > w + 1 || (e.matches(".color-chip") && e.scrollWidth > e.clientWidth + 1))).map(e => e.className || e.tagName).slice(0, 5); });

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  const mo = async (w, h, tuy = {}) => { const gui = [], dk = { hong: 0, cham: 0, cam: false }, doc = { n: 0, hong: false }; let pg = null;
    pg = await M.mo(browser, PORT, w, h, { truoc: duLieu(tuy.coCot !== false), role: tuy.role, nut: async (b, pt, than, q) => {
      if (b === "customers" && pt === "GET" && q.get("id")) { doc.n++; const c = pg.T.customers.find(y => "eq." + y.id === q.get("id")); return doc.hong ? { status: 503, json: {} } : { status: 200, json: { id: c.id, lead_color: c.lead_color } }; }
      if (b === "customers" && pt === "POST") { const c = Object.assign({ id: "kmoi", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null, other_contact: null, note: null, lead_color: null }, than); pg.T.customers.push(c); return { status: 201, json: c }; }
      if (b !== "customers" || pt !== "PATCH") return null;
      gui.push({ than, id: q.get("id") }); const c = pg.T.customers.find(y => "eq." + y.id === q.get("id")), hong = dk.hong, dk2 = q.get("lead_color");
      if (dk2 !== null && dk2 !== (c.lead_color ? "eq." + c.lead_color : "is.null") || dk.cam) return KHONG_KHOP; if (dk.cham) await new Promise(z => setTimeout(z, dk.cham));
      if (hong === 400) return { status: 400, json: { code: "P0001", message: "HH86_FIELD_NOT_ALLOWED" } };
      Object.assign(c, than); return hong ? { status: hong, json: {} } : { status: 200, json: { id: c.id, lead_color: c.lead_color } }; } });
    pg.gui = gui; pg.dk = dk; pg.doc = doc; await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="lead"]'); return pg; };
  const li = id => `li[data-id="${id}"]`, tich = async (pg, id, k, ms = 250) => { await pg.click(`${li(id)} [data-color="${k}"]`); await pg.waitForTimeout(ms); };
  const THU_TU = "hena,henkho,a,b,trong,trong2,kho,thoi";

  for (const [w, h] of CO) await thu(`xem ${w}`, async () => {
    const pg = await mo(w, h);
    ok(`${w}: xếp đến hẹn, hot A, hot B, chưa tích, khó mua; đã báo không mua ở cuối`, await ds(pg) === THU_TU, await ds(pg));
    ok(`${w}: màu đang chọn đúng khách`, await bat(pg, li("a")) === "hot_a" && await bat(pg, li("b")) === "hot_b" && await bat(pg, li("kho")) === "kho_mua" && await bat(pg, li("trong")) === "");
    for (const k of Object.keys(NEN)) ok(`${w}: ${k} đúng màu chủ yêu cầu`, await pg.$eval(`#customer-list [data-color="${k}"][aria-pressed="true"]`, e => getComputedStyle(e).backgroundColor) === NEN[k]);
    ok(`${w}: luôn có chữ đi kèm màu`, /Hot A\s+Hot B\s+Khó mua/.test((await chu(pg, li("trong") + " .lead-colors")).replace(/\n/g, " "))); ok(`${w}: số khách từng màu`, await dem(pg) === "3,1,2,2", await dem(pg));
    ok(`${w}: không tràn, không cắt chữ`, !(await tran(pg)).length, await tran(pg)); ok(`${w}: nút đủ cao để bấm`, await pg.$$eval("#customer-list [data-color]", (xs, m) => xs.every(x => x.offsetHeight >= m), w === 390 ? 36 : 28));
    await pg.click(`${li("trong")} :is(.nm, .card-top)`); ok(`${w} hồ sơ: có ba nút màu, không tràn`, await pg.locator("#sheet [data-color]").count() === 3 && !(await tran(pg)).length, await tran(pg)); await pg.click("#sheet [data-close]");
    await pg.click('[data-ctab="bought"]'); ok(`${w} Đã mua: không có phần tích màu, dù khách từng được tích`, await pg.locator("#customer-list [data-color]").count() === 0 && !await pg.isVisible("#lead-colors")); await pg.click('li[data-id="c1"]'); ok(`${w} hồ sơ khách đã mua: không có phần tích màu`, await pg.locator("#sheet .lead-colors").count() === 0);
    ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });

  // Antigravity 2a2a7d6..73679ae mục 5: cột nút khi hồ sơ mở bên cạnh phải dư 15% so với cỡ chữ của app, để máy hiện phông rộng hơn vẫn không lòi nút.
  for (const [w, h] of [[1200, 800], CO[0], CO[1], [1699, 900]]) await thu(`cột nút ${w}`, async () => {
    const pg = await mo(w, h); await pg.click(`${li("trong")} .nm`); const x = await pg.$$eval(`${li("trong")} :is(.lead-act, .lead-colors)`, xs => xs.map(e => { const cot = e.parentElement.clientWidth || e.parentElement.getBoundingClientRect().width, c = e.cloneNode(true); c.style.cssText = "position:absolute;width:max-content"; e.parentElement.append(c); const can = Math.round(c.getBoundingClientRect().width); c.remove(); return { cot, can }; }));
    ok(`${w}: mở hồ sơ, cột nút đủ chỗ và còn dư`, x.length === 2 && x.every(y => y.cot >= y.can * 1.15), x); ok(`${w}: mở hồ sơ, bảng không tràn`, !(await tran(pg)).length && await pg.$eval(li("trong") + " .cells", e => e.scrollWidth <= e.clientWidth && e.querySelector(".nm").getBoundingClientRect().width >= 129), await tran(pg)); await pg.close();
  });

  for (const [w, h] of [CO[0], CO[2]]) await thu(`tích ${w}`, async () => {
    const pg = await mo(w, h); await tich(pg, "trong", "hot_a");
    ok(`${w}: tích thì chỉ gửi đúng ô màu, đúng khách`, pg.gui.length === 1 && JSON.stringify(pg.gui[0]) === '{"than":{"lead_color":"hot_a"},"id":"eq.trong"}', pg.gui); ok(`${w}: màu đổi, số đếm đổi`, await bat(pg, li("trong")) === "hot_a" && await dem(pg) === "4,1,2,1", await dem(pg));
    ok(`${w}: vừa tích xong dòng khách đứng yên, không mở hồ sơ`, await ds(pg) === THU_TU && !await pg.isVisible("#sheet"), await ds(pg)); ok(`${w}: bàn phím vẫn ở nút vừa bấm`, await pg.evaluate(() => { const a = document.activeElement; return a.dataset.color === "hot_a" && a.closest("li").dataset.id === "trong"; }));
    await tich(pg, "trong", "hot_b"); ok(`${w}: đổi sang màu khác`, await bat(pg, li("trong")) === "hot_b" && pg.gui[1].than.lead_color === "hot_b"); await tich(pg, "trong", "hot_b"); ok(`${w}: bấm lại màu đang chọn thì bỏ tích`, await bat(pg, li("trong")) === "" && pg.gui[2].than.lead_color === null, pg.gui[2]);
    await tich(pg, "kho", "hot_a"); await pg.click('.tab[data-screen="today"]'); await pg.click('.tab[data-screen="customers"]'); ok(`${w}: vào lại màn thì xếp theo màu mới`, await ds(pg) === "hena,henkho,a,kho,b,trong,trong2,thoi", await ds(pg));
    await pg.click('#lead-colors [data-cf="hot_a"]'); ok(`${w} lọc: chỉ còn khách hot A, đúng số`, await ds(pg) === "hena,a,kho,thoi" && /^4 khách/.test(await chu(pg, "#customer-count")), [await ds(pg), await chu(pg, "#customer-count")]);
    await tich(pg, "kho", "kho_mua"); ok(`${w} lọc: đổi màu trong lúc lọc thì dòng chưa biến mất ngay dưới tay`, (await ds(pg)).includes("kho") && await bat(pg, li("kho")) === "kho_mua"); await pg.click('#lead-colors [data-cf="none"]'); ok(`${w} lọc: khách chưa tích`, await ds(pg) === "trong,trong2", await ds(pg));
    await pg.fill("#search", "mẫu khách"); ok(`${w} tìm: thấy khách mọi màu, không bị lọc che`, (await ds(pg)).split(",").length === 8 && !await pg.isVisible("#lead-colors"), await ds(pg)); await pg.fill("#search", ""); await pg.click('#lead-colors [data-cf="none"]'); ok(`${w} lọc: bấm lại thì bỏ lọc`, (await ds(pg)).split(",").length === 8);
    await pg.click('#group-filters [data-group="NH"]'); ok(`${w}: số đếm theo nhóm khách đang lọc`, await dem(pg) === "2,0,0,2", await dem(pg)); await pg.click('#group-filters [data-group="all"]');
    await pg.click(`${li("b")} :is(.nm, .card-top)`); await pg.click('#sheet [data-color="kho_mua"]'); await pg.waitForTimeout(250); ok(`${w} hồ sơ: tích được, danh sách đổi theo`, await bat(pg, "#sheet") === "kho_mua" && await bat(pg, li("b")) === "kho_mua"); ok(`${w}: không đổi trạng thái khách, không lỗi trang`, pg.gui.every(g => Object.keys(g.than).join() === "lead_color") && !pg.loi.length, pg.loi); await pg.close();

    const p2 = await mo(w, h); p2.dk.hong = 400; await tich(p2, "trong", "hot_a", 400); let bao = await chu(p2, "#customer-notice"); ok(`${w}: máy chủ từ chối thì màu giữ như cũ, báo rõ tên khách và lý do`, await bat(p2, li("trong")) === "" && /Chưa lưu được màu của Mẫu Khách trong: Bạn không được sửa/.test(bao), bao);
    p2.dk.hong = 0; await tich(p2, "trong", "hot_a", 300); ok(`${w}: làm lại được thì lời báo lỗi mất`, await bat(p2, li("trong")) === "hot_a" && !await p2.isVisible("#customer-notice") && !await p2.isVisible("#late")); p2.dk.hong = 504; await tich(p2, "trong", "kho_mua", 1500); bao = await chu(p2, "#customer-notice");
    ok(`${w}: mất phản hồi thì báo chưa rõ, tải lại hiện đúng màu trên máy chủ`, /Chưa rõ/i.test(bao) && /Mẫu Khách trong/.test(bao) && !/Chưa lưu được/.test(bao) && await bat(p2, li("trong")) === "kho_mua", [bao, await bat(p2, li("trong"))]);
    p2.dk.hong = 0; p2.dk.cham = 500; const n = p2.gui.length; await p2.click(`${li("trong2")} [data-color="hot_a"]`); await p2.click(`${li("trong2")} [data-color="hot_b"]`); await p2.waitForTimeout(800); ok(`${w}: bấm dồn khi đang lưu thì chỉ gửi một lần`, p2.gui.length === n + 1 && await bat(p2, li("trong2")) === "hot_a", p2.gui.slice(n));
    p2.dk.hong = 400; await p2.click(`${li("trong2")} [data-color="kho_mua"]`); await p2.click('.tab[data-screen="today"]'); await p2.waitForTimeout(800); ok(`${w}: rời màn khi đang lưu mà lỗi thì báo trên thanh`, /Chưa lưu được màu của Mẫu Khách trong2/.test(await chu(p2, "#late")), await chu(p2, "#late")); ok(`${w}: không lỗi trang khi máy chủ lỗi`, !p2.loi.length, p2.loi); await p2.close();
  });

  // Antigravity 910b12d mục 2: hai tab. Màu trên máy chủ đã khác màu đang thấy thì không được đè.
  for (const [w, h] of [CO[0], CO[2]]) await thu(`hai tab ${w}`, async () => {
    const p = await mo(w, h), kh = id => p.T.customers.find(c => c.id === id), bao = () => chu(p, "#customer-notice"); await tich(p, "trong", "hot_a"); await tich(p, "trong", "hot_b"); await tich(p, "trong", "hot_b"); ok(`${w}: bình thường không thêm lượt đọc nào, không báo gì`, p.gui.length === 3 && p.doc.n === 0 && !await p.isVisible("#customer-notice") && kh("trong").lead_color === null, [p.gui.length, p.doc.n]);
    kh("a").lead_color = "hot_b"; await tich(p, "a", "hot_a", 500); ok(`${w}: tab cũ bấm bỏ Hot A thì không xóa mất Hot B nơi khác vừa đặt`, kh("a").lead_color === "hot_b" && await bat(p, li("a")) === "hot_b", [kh("a").lead_color, await bat(p, li("a"))]); ok(`${w}: báo rõ tên khách, chưa đổi, màu mới`, /Chưa đổi màu của Mẫu Khách a: màu vừa được đổi ở nơi khác, nay là Hot B/.test(await bao()), await bao());
    await tich(p, "a", "hot_b", 400); ok(`${w}: thấy màu mới rồi bấm lại thì đổi được, lời báo cũ mất`, kh("a").lead_color === null && await bat(p, li("a")) === "" && !await p.isVisible("#customer-notice"));
    kh("trong2").lead_color = "kho_mua"; await tich(p, "trong2", "hot_a", 500); ok(`${w}: đang thấy chưa tích mà nơi khác vừa tích thì cũng không đè`, kh("trong2").lead_color === "kho_mua" && await bat(p, li("trong2")) === "kho_mua" && /nay là Khó mua/.test(await bao()), await bao());
    kh("b").lead_color = null; await tich(p, "b", "kho_mua", 500); ok(`${w}: nơi khác vừa bỏ tích thì hiện chưa tích`, kh("b").lead_color === null && await bat(p, li("b")) === "" && /nay là Chưa tích/.test(await bao()), await bao());
    kh("kho").lead_color = "hot_a"; await tich(p, "kho", "hot_a", 500); ok(`${w}: nơi khác đã đặt đúng màu vừa chọn thì hiện màu đó, không báo lỗi của khách này`, await bat(p, li("kho")) === "hot_a" && !/Mẫu Khách kho/.test(await bao() + await chu(p, "#late")), await bao());
    p.doc.hong = true; kh("hena").lead_color = "hot_b"; await tich(p, "hena", "hot_a", 9000); ok(`${w}: không đọc được màu mới thì nói rõ, không ghi đè`, kh("hena").lead_color === "hot_b" && /Chưa đổi màu của Mẫu Khách hena: màu có thể vừa được đổi/.test(await bao()), await bao()); p.doc.hong = false;
    p.dk.cam = true; await tich(p, "henkho", "hot_a", 500); ok(`${w}: máy chủ không cho sửa mà màu vẫn như đang thấy thì báo chưa lưu được, không nói nơi khác đổi`, /Chưa lưu được màu của Mẫu Khách henkho/.test(await bao()) && await bat(p, li("henkho")) === "kho_mua", await bao()); ok(`${w}: hai tab: không lỗi trang`, !p.loi.length, p.loi); await p.close();
  });

  // Antigravity 9cd7d82 lỗi 2: khách vừa thêm, chưa tải lại, mà máy chủ không cho sửa màu.
  for (const [w, h] of [CO[0], CO[2]]) await thu(`khách vừa thêm ${w}`, async () => {
    const p = await mo(w, h), bao = () => chu(p, "#customer-notice"); await p.click('.tab[data-screen="order"]'); await p.click("#pick-customer"); await p.click("#new-customer-open"); await p.fill("#nc-name", "Tiệm Giả Lập Xanh"); await p.fill("#nc-phone", "0988111222"); await p.selectOption("#nc-group", { index: 1 }); await p.click("#nc-save"); await p.waitForTimeout(400);
    await p.click('.tab[data-screen="customers"]'); await p.click('[data-ctab="lead"]'); p.dk.cam = true; const n = p.gui.length; await tich(p, "kmoi", "hot_a", 500); ok(`${w}: khách vừa thêm, không sửa được màu thì báo chưa lưu được, không nói nơi khác đổi`, p.gui.length === n + 1 && /Chưa lưu được màu của Tiệm Giả Lập Xanh/.test(await bao()) && !/nơi khác/.test(await bao()) && await bat(p, li("kmoi")) === "", await bao());
    p.dk.cam = false; await tich(p, "kmoi", "hot_a", 400); ok(`${w}: khách vừa thêm, tích màu bình thường thì được`, await bat(p, li("kmoi")) === "hot_a" && p.T.customers.find(c => c.id === "kmoi").lead_color === "hot_a"); await p.click(`${li("kmoi")} :is(.nm, .card-top)`); ok(`${w}: hồ sơ khách vừa thêm không hiện chữ lập trình`, !/undefined|null|NaN/.test(await chu(p, "#sheet"))); ok(`${w}: khách vừa thêm: không lỗi trang`, !p.loi.length, p.loi); await p.close();
  });

  await thu("quyền, máy chủ chưa có cột", async () => {
    const s = await mo(1440, 900, { role: "sales" }); await tich(s, "trong", "hot_b"); ok("bán hàng: tích được", s.gui.length === 1 && await bat(s, li("trong")) === "hot_b"); await s.close();
    const k = await mo(1440, 900, { role: "accountant" }); ok("kế toán: chỉ xem, thấy tên màu, không có nút", await k.locator("[data-color]").count() === 0 && /Khách hot A/.test(await chu(k, li("a"))) && await k.locator(li("trong") + " .lead-colors").count() === 0 && await k.isVisible("#lead-colors")); await k.close();
    for (const [w, h] of [CO[0], CO[2]]) { const p = await mo(w, h, { coCot: false }); ok(`${w} máy chủ chưa có cột màu: app vẫn tải, ẩn hết phần tích màu`, (await ds(p)).split(",").length === 8 && await p.locator(".lead-colors").count() === 0 && !await p.isVisible("#lead-colors") && !p.loi.length, p.loi);
      await p.click(`${li("a")} :is(.nm, .card-top)`); ok(`${w} chưa có cột: hồ sơ mở bình thường`, await p.isVisible("#sheet [data-talk]") && await p.locator("#sheet .lead-colors").count() === 0); await p.close(); }
  });
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Tích màu khách tiềm năng: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
