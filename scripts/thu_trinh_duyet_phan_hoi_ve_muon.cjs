// Bộ thử "phản hồi về muộn và rời phiên" (Codex soát giao diện máy tính 785524d..0ce183f, 6 lỗi, 22/12/2026).
// App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs). Máy chủ giả GHI ĐƯỢC khoản thu, đối chiếu, giao đơn và giữ lại phản hồi tới khi bài thử cho về.
// Chạy: node scripts/thu_trinh_duyet_phan_hoi_ve_muon.cjs   (HH86_APP=thư mục app khác để thử trên bản cũ; HH86_MUC=2,S5 chỉ chạy các mục đó)
// Mục M1..M6: Codex soát 785524d..0ce183f. Mục S1..S7: Codex soát 0ce183f..3f8d9da (22/12/2026).
// Mục T1..T6: Codex soát 3f8d9da..e80de0e (22/12/2026): lần làm trước về sau lần làm lại, tải lại hỏng, thanh báo khi đang cuộn.
const { chromium } = require("playwright");
const { taoMay, mo, ghiThu, today, ad } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8798;
const MUC = (process.env.HH86_MUC || "1,2,3,4,5,6,S1,S2,S3,S4,S5,S6,S7,T1,T2,T3,T4,T5,T6,U1,U2,U3,X2,X3,X6").split(",");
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

// ---------- Mục 1. Phản hồi về muộn không được đổi hồ sơ hay ô đang mở; lời báo ghi tên khách ở chỗ luôn thấy ----------
// Việc làm cho khách A: bấm gì, bảng nào, lời báo khi được / không được.
const VIEC = {
  khop: { kh: "c1", bang: "balance_checks", lam: pg => pg.click("#sheet [data-bok]"), duoc: /số dư khớp/, khong: /Chưa ghi được/ },
  lech: { kh: "c1", bang: "balance_checks", lam: async pg => { await pg.click("#sheet [data-bbad]"); await pg.fill("#sheet .bcheck-note", "Khách nói lệch 10 nghìn"); await pg.click("#sheet [data-bsave]"); }, duoc: /Đã ghi lệch/, khong: /Chưa ghi được/ },
  giao: { kh: "c3", bang: "orders", lam: async pg => { await pg.click('#sheet [data-deliver="o2_0"]'); await pg.click('#sheet [data-deliver="o2_0"]'); }, duoc: /Đã ghi: đơn #\d+ giao lúc/, khong: /Chưa ghi được đã giao/ },
  // Ghi khoản thu của A, bấm Quay lại trong lúc đang gửi.
  thu: { kh: "c1", bang: "payments", lam: async pg => { await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.click("#pay-cancel"); }, duoc: /Đã ghi khoản trả 100\.000/, khong: /Chưa ghi được khoản trả/ },
};
const TU_CHOI = { status: 400, json: { code: "P0001", message: "HH86_MONTH_CLOSED", details: null, hint: null } };
const oTien = pg => pg.evaluate(() => { const p = document.getElementById("pay"); return { mo: !p.hidden, kh: p.dataset.id, ma: p.dataset.reqId, soDu: p.dataset.soDu, so: document.getElementById("pay-amount").value,
  pt: document.getElementById("pay-method").dataset.value, ten: (document.getElementById("pay-name") || {}).textContent, luu: !document.getElementById("pay-save").disabled, dau: (document.querySelector("#sheet .sheet-head strong") || {}).textContent, hs: !document.getElementById("sheet").hidden }; });
const thanh = async pg => await pg.locator("#late").count() && await pg.isVisible("#late") ? khongSoDu((await pg.innerText("#late")).replace(/\s+/g, " ")) : "";
const khongSoDu = chu => { ok("S2 mọi lời báo từng hiện trên thanh đều không nêu số nợ, tiền trả trước, cọc còn giữ", !NEU_SO_DU.test(chu), chu); return chu; };
async function motViec(browser, w, h, ten, kieu) {
  const V = VIEC[ten], R = `M1 ${w} ${ten} ${kieu}`;
  await thu(R, async () => {
    const giu = khoa(), chan = async (bang, pt, x) => { if (bang === V.bang && pt !== "GET" && !(x && x.customer_id === "c2")) { await giu.p; return true; } };
    const pg = await mo(browser, PORT, w, h, kieu === "duoc" ? { sau: async (...a) => { await chan(...a); } }
      : { nut: async (...a) => await chan(...a) ? (kieu === "mat" ? { status: 502 } : TU_CHOI) : null });
    await vaoKhach(pg, V.kh); await V.lam(pg);
    if (w < 1200) await pg.click("#sheet [data-close]");
    await pg.click('li.card[data-id="c2"]'); await pg.click('#sheet [data-pay="c2"]');
    await pg.fill("#pay-amount", "123000"); await pg.click('#pay-method [data-pm="transfer"]');
    const truoc = await oTien(pg); giu.mo();
    const thay = await cho(pg, () => { const e = document.getElementById("late"); return e && !e.hidden; }, null, 3000);
    await pg.waitForTimeout(300);
    const sau = await oTien(pg), chu = await thanh(pg);
    ok(`${R}: hồ sơ và ô thu tiền của khách đang mở giữ nguyên (khách, số đang gõ, mã, số dư lúc mở)`, JSON.stringify(sau) === JSON.stringify(truoc) && sau.mo && sau.dau === TEN.c2, { truoc, sau });
    ok(`${R}: lời báo ghi tên khách ở thanh luôn thấy`, thay && chu.includes("Khách " + TEN[V.kh]) && (kieu === "duoc" ? V.duoc : kieu === "mat" ? /Chưa rõ/ : V.khong).test(chu), chu);
    if (thay) ok(`${R}: thanh báo nằm trên cùng, không che số tiền và nút ghi`, await pg.evaluate(() => { const g = (e, w) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x && !!x.closest(w); };
      return g(document.querySelector("#late p"), "#late") && g(document.getElementById("pay-amount"), "#pay") && g(document.getElementById("pay-save"), "#pay"); }));
    // Bấm lưu: khoản thu phải vào đúng khách đang hiện trên ô, và chỉ một khoản.
    // 24/12/2026: trước đây chờ cứng 0,5 giây; máy bận thì lời báo hiện sau mốc đó và bài trượt oan. Giờ chờ tới khi hiện, rồi nửa giây sau kiểm lại:
    // lời báo phải CÒN đó (không bị phản hồi muộn xóa) và vẫn chỉ có một khoản.
    await pg.click("#pay-save"); await cho(pg, () => /Đã ghi khoản trả 123\.000/.test(document.getElementById("sheet").innerText), null, 15000); await pg.waitForTimeout(500);
    const cua = pg.T.payments.filter(p => p.amount === 123000).map(p => p.customer_id);
    ok(`${R}: lưu tiếp thì ghi đúng khách trên ô`, cua.join() === "c2" && /Đã ghi khoản trả 123\.000/.test(await pg.innerText("#sheet")), cua);
    if (thay) { await pg.click("#late [data-late]"); ok(`${R}: bấm Đã xem thì thanh mất`, !(await thanh(pg))); }
    ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
}
async function muc1(browser) {
  const ds = [];
  for (const ten of Object.keys(VIEC)) for (const kieu of ["duoc", "khong"]) ds.push([1440, 900, ten, kieu]);
  ds.push([1440, 900, "thu", "mat"], [390, 844, "giao", "duoc"], [390, 844, "khop", "khong"], [390, 844, "thu", "duoc"], [390, 844, "thu", "mat"], [1200, 720, "giao", "khong"]);
  const chay = async () => { while (ds.length) await motViec(browser, ...ds.shift()); };
  await Promise.all([chay(), chay(), muc1b(browser)]);
}
async function muc1b(browser) {
  // Chỉ sang hồ sơ khách khác, không mở ô nào: hồ sơ đang xem giữ nguyên. Ở lại đúng khách: báo ngay trong hồ sơ, không có thanh.
  for (const o of ["khac", "cung"]) await thu("M1.hs " + o, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { sau: ten => ten === "balance_checks" ? giu.p : null });
    await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bok]"); if (o === "khac") await pg.click('li.card[data-id="c2"]');
    giu.mo(); await pg.waitForTimeout(500);
    const dau = await pg.innerText("#sheet .sheet-head strong"), chu = await thanh(pg);
    if (o === "khac") ok("M1.hs khac: hồ sơ đang xem không nhảy, báo trên thanh", dau === TEN.c2 && chu.includes(TEN.c1), [dau, chu]);
    else ok("M1.hs cung: báo trong hồ sơ, không có thanh", dau === TEN.c1 && !chu && /số dư khớp/.test(await pg.innerText("#sheet .notice")), [dau, chu]);
    await pg.close();
  });
  // Nút trên hồ sơ khách khác không bị khóa vì đơn của khách A đang chờ.
  await thu("M1.khoa", async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { sau: ten => ten === "orders" ? giu.p : null });
    await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); await pg.click('li.card[data-id="c6"]');
    ok("M1.khoa: đơn khách 3 đang chờ thì vẫn giao được đơn khách khác", await pg.isEnabled('#sheet [data-deliver="o5_0"]'));
    await pg.click('li.card[data-id="c3"]'); ok("M1.khoa: đơn đang chờ thì nút của nó khóa", await pg.isDisabled('#sheet [data-deliver="o2_0"]'));
    giu.mo(); await pg.waitForSelector("#sheet .notice"); ok("M1.khoa: xong thì hồ sơ hết nút giao đơn đó", await pg.locator('#sheet [data-deliver="o2_0"]').count() === 0); await pg.close();
  });
  // Giao đơn ở Hôm nay rồi sang khách khác mở ô thu tiền.
  for (const kieu of ["duoc", "khong"]) await thu("M1.homnay " + kieu, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt) => { if (ten === "orders" && pt === "PATCH") { await giu.p; return kieu === "khong" ? TU_CHOI : null; } } });
    const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut);
    await vaoKhach(pg, "c2"); await pg.click('#sheet [data-pay="c2"]'); giu.mo(); await pg.waitForTimeout(700);
    const o = await oTien(pg), chu = await thanh(pg);
    ok(`M1.homnay ${kieu}: ô đang mở giữ nguyên, thanh báo ghi tên khách`, o.mo && o.kh === "c2" && o.dau === TEN.c2 && chu.includes(TEN.c3) && (kieu === "duoc" ? VIEC.giao.duoc : VIEC.giao.khong).test(chu), [o, chu]); await pg.close();
  });
  // Khoản thu của A chưa rõ, đóng ô khóa, sang B mở ô trong lúc còn đang tải lại để đối chiếu: ô của B không bị đóng, xong thì mở khóa nút ghi.
  await thu("M1.doichieu", async () => {
    let lan = 0, cham = null; const pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt) => { if (ten === "payments" && pt === "POST" && !lan++) { cham = khoa(); return { status: 502 }; } if (pt === "GET" && cham && ten === "contacts") await cham.p; } });
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save");
    await pg.click("#pay [data-pend-close]"); await pg.click('li.card[data-id="c2"]'); await pg.click('#sheet [data-pay="c2"]'); await pg.fill("#pay-amount", "55000");
    const khoaLuu = await pg.isDisabled("#pay-save"); cham.mo(); cham = null; await pg.waitForTimeout(800);
    const o = await oTien(pg); ok("M1.doichieu: đang đối chiếu thì nút ghi khóa", khoaLuu);
    ok("M1.doichieu: đối chiếu xong ô của khách khác vẫn mở, giữ số đang gõ, ghi được", o.mo && o.kh === "c2" && o.dau === TEN.c2 && o.so === "55000" && o.luu, o);
    ok("M1.doichieu: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
  // Hẹn gọi lại cho A, đang gửi thì bấm Hủy và mở ô hẹn cho B.
  for (const kieu of ["duoc", "khong"]) await thu("M1.hen " + kieu, async () => {
    const giu = khoa(); let lan = 0; const pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt) => { if (ten === "contacts" && pt === "POST" && !lan++) { await giu.p; return kieu === "khong" ? TU_CHOI : null; } } });
    const [a, b] = await pg.$$eval("#today-list [data-task]:has([data-remind])", es => es.slice(0, 2).map(e => e.dataset.task)); const mohen = async id => { const s = `#today-list [data-task="${id}"]`; if (!(await pg.isVisible(s + " [data-schedule]"))) await pg.click(s + " [data-toggle]"); await pg.click(s + " [data-schedule]"); };
    await mohen(a); await pg.click("#csched-save"); await pg.click("#csched-cancel"); await mohen(b); await pg.fill("#csched-next", "Đang gõ cho khách sau"); const ten = await pg.innerText("#csched-name");
    giu.mo(); await pg.waitForTimeout(600);
    const chu = await thanh(pg), tenA = pg.T.customers.find(c => c.id === a).name;
    ok(`M1.hen ${kieu}: ô hẹn của khách đang mở giữ nguyên`, await pg.isVisible("#csched") && await pg.innerText("#csched-name") === ten && await pg.inputValue("#csched-next") === "Đang gõ cho khách sau" && !(await pg.isVisible("#csched-error")));
    ok(`M1.hen ${kieu}: thanh báo ghi tên khách trước`, chu.includes(tenA), chu); await pg.close();
  });
  // Lưu đơn, đang gửi thì sang mở ô thu tiền của khách khác: thông báo "Đã lưu đơn" không che lên ô đó.
  await thu("M1.donmoi", async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt, x) => { if (pt === "POST" && ten === "orders") { await giu.p; return { status: 201, json: { order_no: 999 } }; }
      if (pt === "POST" && ten === "order_lines") return { status: 201, json: x.map(l => ({ id: l.id })) };
      if (pt === "PATCH" && ten === "orders") return { status: 200, json: { order_no: 999, grand_total: 397100 } }; } });
    await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); await pg.click('[data-pick="c1"]'); await pg.click('[data-sku="SP01"]'); await pg.click("#save-order");
    await vaoKhach(pg, "c2"); await pg.click('#sheet [data-pay="c2"]'); giu.mo(); await pg.waitForTimeout(800);
    const o = await oTien(pg), chu = await thanh(pg);
    ok("M1.donmoi: ô đang mở không bị che, thanh báo ghi tên khách và số đơn", o.mo && o.dau === TEN.c2 && !(await pg.isVisible("#saved")) && chu.includes(TEN.c1) && /Đã lưu đơn #999/.test(chu), [o, chu]);
    await pg.click("#pay-cancel"); await pg.click('.tab[data-screen="order"]'); ok("M1.donmoi: đơn đã lưu không còn trên màn Nhập đơn (không lưu lần hai)", await pg.locator("#order-lines [data-remove]").count() === 0);
    ok("M1.donmoi: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
  // Ô mở khi không có hồ sơ nào bên cạnh (như Hoàn tiền trong Báo cáo), người dùng ở nguyên trong ô tới lúc xong: vẫn mở hồ sơ kèm lời báo như
  // trước. Đã bấm Quay lại, sang màn khác: không mở hồ sơ, chỉ báo trên thanh.
  for (const kieu of ["ở lại", "đi"]) await thu("M1.bc " + kieu, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { sau: (bang, pt) => bang === "payments" && pt === "POST" ? giu.p : null });
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.evaluate(() => { document.getElementById("sheet").hidden = true; });
    await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save");
    if (kieu === "đi") { await pg.click("#pay-cancel"); await pg.click('.tab[data-screen="report"]'); }
    giu.mo(); await pg.waitForTimeout(600); const hs = await pg.isVisible("#sheet"), chu = await thanh(pg);
    if (kieu === "đi") ok("M1.bc đi: không mở hồ sơ, báo trên thanh kèm tên khách", !hs && chu.includes(TEN.c1) && VIEC.thu.duoc.test(chu), [hs, chu]);
    else ok("M1.bc ở lại: mở hồ sơ khách kèm lời báo, không có thanh", hs && !chu && VIEC.thu.duoc.test(await pg.innerText("#sheet .notice")), [hs, chu]); await pg.close();
  });
  // Lời báo dài (chờ đối chiếu nợ đầu kỳ, lỗi máy chủ) không che đầu ô, nút Đóng của hồ sơ và nút của ô; bấm Đã xem thì ô về chỗ cũ.
  for (const [w, h] of [[390, 844], [390, 667], [1200, 720], [1440, 900]]) await thu("M1.dai " + w + "x" + h, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, w, h, { nut: async (bang, pt, x) => { if (bang === "balance_checks" && pt === "POST") { await giu.p; return { status: 400, json: { code: "XX000", message: "Lỗi giả rất dài để thử thanh báo nhiều dòng. ".repeat(w < 1200 ? 6 : 12), details: null, hint: null } }; } } });
    await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bok]"); if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click('li.card[data-id="c2"]'); await pg.click('#sheet [data-pay="c2"]');
    const top0 = await pg.$eval("#pay .sheet-body", e => e.getBoundingClientRect().top); giu.mo(); await pg.waitForSelector("#late:not([hidden])"); await pg.waitForTimeout(200);
    const thay = o => pg.evaluate(o => { const e = document.querySelector(o); const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x && (x === e || e.contains(x)); }, o);
    if (w >= 1200) { await pg.evaluate(() => { document.querySelector("#late p").append(" Lời báo giả rất dài để thử thanh nhiều dòng.".repeat(12)); }); await pg.waitForTimeout(150); }
    const cao = await pg.$eval("#late", e => e.offsetHeight); ok(`M1.dai ${w}x${h}: thanh cao mà vẫn thấy tên ô và tên khách trong ô`, cao > 70 && await thay("#pay .sheet-head strong") && await thay("#pay-name"), cao);
    await pg.click("#pay-cancel"); ok(`M1.dai ${w}x${h}: vẫn thấy và bấm được nút Đóng của hồ sơ`, await thay("#sheet [data-close]"));
    await pg.click('#sheet [data-pay="c2"]'); await pg.click("#late [data-late]"); await pg.waitForTimeout(200); ok(`M1.dai ${w}x${h}: bấm Đã xem thì ô về chỗ cũ`, Math.abs(await pg.$eval("#pay .sheet-body", e => e.getBoundingClientRect().top) - top0) < 1); await pg.close();
  });
  // Mọi ô ghi tiền hiện tên khách.
  await thu("M1.ten", async () => {
    const pg = await mo(browser, PORT, 1440, 900, { truoc: T => { T.deposits_held = [{ payment_id: "pc", customer_id: "c1", order_id: null, paid_on: "2026-12-01", amount: 300000, used: 0, pending: 0, held: 300000, refunded: 0, refund_pending: 0 }]; } });
    await vaoKhach(pg, "c1");
    for (const [nut, o] of [["data-pay", "pay"], ["data-deposit", "pay"], ["data-duse", "duse"], ["data-refund", "refund"]]) {
      await pg.click(`#sheet [${nut}]`); ok(`M1.ten ${nut}: ô hiện tên khách`, (await pg.innerText("#" + o)).includes(TEN.c1)); await pg.click(`#${o}-cancel`); }
    await pg.close();
  });
}

// ---------- Mục 5. Ghi chú "Lệch" đang gõ: giữ riêng từng khách ----------
async function muc5(browser) {
  const ghi = "Khách nói đã trả thêm 500 nghìn ngày 02", o = "#sheet .bcheck-note", giaTri = async pg => await pg.locator(o).count() ? await pg.inputValue(o) : null;
  for (const [w, h] of [[1440, 900], [390, 844]]) await thu(`M5 ${w}`, async () => {
    let chan = true; const pg = await mo(browser, PORT, w, h, { nut: (ten, pt) => ten === "balance_checks" && pt === "POST" && chan ? TU_CHOI : null });
    const sang = async id => { if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click(`li.card[data-id="${id}"]`); };
    await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bbad]"); await pg.fill(o, ghi);
    await sang("c2"); ok(`M5 ${w}: khách khác không thấy ghi chú của khách trước`, await giaTri(pg) === null);
    await pg.click("#sheet [data-bbad]"); await pg.fill(o, "Ghi chú của khách hai");
    await sang("c1"); ok(`M5 ${w}: quay lại thì ghi chú còn đúng nội dung`, await giaTri(pg) === ghi, await giaTri(pg));
    await pg.click("#sheet [data-bsave]"); await pg.waitForSelector("#sheet .bcheck .error");
    ok(`M5 ${w}: ghi không được: ghi chú còn đúng nội dung`, await giaTri(pg) === ghi, await giaTri(pg));
    await sang("c2"); ok(`M5 ${w}: ghi chú khách hai còn đúng nội dung`, await giaTri(pg) === "Ghi chú của khách hai", await giaTri(pg));
    await pg.click("#sheet [data-bcancel]"); await sang("c1"); await sang("c2"); ok(`M5 ${w}: bấm Quay lại thì bỏ ghi chú`, await giaTri(pg) === null);
    chan = false; await sang("c1"); await pg.click("#sheet [data-bsave]"); await pg.waitForSelector("#sheet .notice");
    ok(`M5 ${w}: ghi được: máy chủ nhận đúng nội dung ghi chú`, pg.T.balance_checks.length === 1 && pg.T.balance_checks[0].note === ghi && pg.T.balance_checks[0].customer_id === "c1", pg.T.balance_checks);
    await pg.click("#sheet [data-bbad]"); ok(`M5 ${w}: ghi xong thì ô mới trống`, await giaTri(pg) === "");
    ok(`M5 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Đang gửi thì sang khách khác, máy chủ từ chối: ghi chú còn nguyên khi mở lại, kèm lời báo.
  await thu("M5 muộn", async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: async (ten, pt) => { if (ten === "balance_checks" && pt === "POST") { await giu.p; return TU_CHOI; } } });
    await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bbad]"); await pg.fill(o, ghi); await pg.click("#sheet [data-bsave]"); await pg.click('li.card[data-id="c2"]'); giu.mo(); await pg.waitForTimeout(500);
    await pg.click('li.card[data-id="c1"]'); ok("M5 muộn: mở lại thì còn đúng ghi chú và lời báo", await giaTri(pg) === ghi && await pg.locator("#sheet .bcheck .error").count() === 1, await giaTri(pg));
    ok("M5 muộn: bấm ghi lại được", await pg.locator("#sheet [data-bsave]").count() === 1 && await pg.isEnabled("#sheet [data-bsave]")); await pg.close();
  });
}

// ---------- Mục 3. Lời báo "Còn nợ …" không được đứng cạnh số nợ mới ----------
// Người khác ghi thêm khoản thu ở máy khác; app tải lại dữ liệu khi giao đơn ở Hôm nay (một việc khác, khách khác).
const nguoiKhacThu = (pg, id, amount) => ghiThu(pg.T, { req_id: "khac-" + amount, customer_id: id, amount, method: "cash", status: "confirmed", is_deposit: false, order_id: null, paid_on: "2026-12-22", so_du_luc_mo: noCua(pg, id) });
const thuTien = async (pg, id, so) => { await pg.click(`#sheet [data-pay="${id}"]`); await pg.fill("#pay-amount", String(so)); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForSelector("#sheet .notice"); };
async function muc3(browser) {
  for (const kieu of ["doi", "nguyen"]) await thu("M3 " + kieu, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: (ten, pt) => ten === "contacts" && pt === "POST" ? giu.p : ten === "orders" && pt === "PATCH" ? giu.p : null });
    const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut);
    await vaoKhach(pg, "c1"); await thuTien(pg, "c1", 100000);
    const no1 = noCua(pg, "c1"), bao = await pg.innerText("#sheet .notice"); ok(`M3 ${kieu}: vừa thu xong thì báo đúng số còn nợ`, bao.includes("Còn nợ " + tien(no1)), bao);
    if (kieu === "doi") nguoiKhacThu(pg, "c1", 50000);
    giu.mo(); await pg.waitForTimeout(900);
    const no2 = noCua(pg, "c1"), chu = await pg.innerText("#sheet");
    ok(`M3 ${kieu}: hồ sơ hiện số nợ hiện tại`, (await pg.innerText("#sheet .debt-big")).includes(tien(no2)));
    if (kieu === "doi") ok("M3 doi: số nợ đã đổi thì không còn lời báo số nợ cũ", no1 !== no2 && !chu.includes(tien(no1)), await pg.locator("#sheet .notice").allInnerTexts());
    else ok("M3 nguyen: số nợ không đổi thì giữ lời báo", chu.includes("Còn nợ " + tien(no1)));
    ok(`M3 ${kieu}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Ô thu mở khi không có hồ sơ bên cạnh (như từ Báo cáo): ghi xong mở hồ sơ kèm lời báo, sau đó nợ đổi thì lời báo cũng phải bỏ; không đổi thì giữ.
  for (const kieu of ["doi", "nguyen"]) await thu("M3 bc " + kieu, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: (ten, pt) => ten === "orders" && pt === "PATCH" ? giu.p : null });
    const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut);
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.evaluate(() => { document.getElementById("sheet").hidden = true; });
    await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForSelector("#sheet .notice");
    const no1 = noCua(pg, "c1"); ok(`M3 bc ${kieu}: ghi xong mở hồ sơ kèm đúng số còn nợ`, (await pg.innerText("#sheet .notice")).includes("Còn nợ " + tien(no1)));
    if (kieu === "doi") nguoiKhacThu(pg, "c1", 50000);
    giu.mo(); await pg.waitForTimeout(900); const no2 = noCua(pg, "c1"), chu = await pg.innerText("#sheet");
    ok(`M3 bc ${kieu}: hồ sơ hiện số nợ hiện tại`, (await pg.innerText("#sheet .debt-big")).includes(tien(no2)));
    if (kieu === "doi") ok("M3 bc doi: nợ đã đổi thì không còn lời báo số nợ cũ", no1 !== no2 && !chu.includes(tien(no1)), await pg.locator("#sheet .notice").allInnerTexts());
    else ok("M3 bc nguyen: nợ không đổi thì giữ lời báo", chu.includes("Còn nợ " + tien(no1)));
    ok(`M3 bc ${kieu}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("M3 khac", async () => {   // lời báo không nêu số dư thì không mất
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: (ten, pt) => ten === "orders" && pt === "PATCH" ? giu.p : null });
    const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut);
    await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bok]"); await pg.waitForSelector("#sheet .notice"); nguoiKhacThu(pg, "c1", 50000); giu.mo();
    await pg.waitForTimeout(900);
    ok("M3 khac: lời báo không nêu số dư thì giữ", /số dư khớp/.test(await pg.innerText("#sheet .notice"))); await pg.close();
  });
}

// ---------- Mục 4. Ô ghi tiền đang mở mà nợ của khách đổi ----------
const coc = (free, id = "pc") => ({ payment_id: id, customer_id: "c1", order_id: null, paid_on: "2026-12-01", amount: 300000, used: 300000 - free, pending: 0, held: free, refunded: 0, refund_pending: 0 });
const O4 = {   // ô, nút mở, gõ gì, số đổi, câu báo
  pay: { o: "pay", nut: "data-pay", go: { "pay-amount": "345000" }, doi: pg => nguoiKhacThu(pg, "c1", 50000), bao: /Nợ của Quán Mẫu Sóng Biển vừa đổi từ 1\.567\.500 đ sang 1\.517\.500 đ/ },
  duse: { o: "duse", nut: "data-duse", go: { "duse-amount": "120000" }, doi: pg => nguoiKhacThu(pg, "c1", 50000), bao: /Nợ của Quán Mẫu Sóng Biển vừa đổi từ 1\.567\.500 đ sang 1\.517\.500 đ/ },
  coc: { o: "pay", nut: "data-deposit", go: { "pay-amount": "345000" }, doi: pg => { pg.T.customer_credits[0].credit = 20000; }, bao: /Tiền trả trước của .* vừa đổi từ 70\.000 đ sang 20\.000 đ/ },
  refund: { o: "refund", nut: "data-refund", go: { "refund-amount": "60000", "refund-reason": "Khách xin lại (giả)" }, doi: pg => { pg.T.customer_credits[0].credit = 20000; }, bao: /Tiền trả trước của .* vừa đổi từ 70\.000 đ sang 20\.000 đ/ },
  refundcoc: { o: "refund", nut: "data-refund", truoc: pg => pg.selectOption("#refund-from", "pc"), go: { "refund-amount": "60000" }, doi: pg => { pg.T.deposits_held = [coc(100000)]; }, bao: /Tiền cọc còn giữ của .* vừa đổi từ 300\.000 đ sang 100\.000 đ/ },
};
async function muc4(browser) {
  for (const [ten, x] of Object.entries(O4)) await thu("M4 " + ten, async () => {
    const giu = khoa(), gui = [], pg = await mo(browser, PORT, 1440, 900, { truoc: T => { T.deposits_held = [coc(300000)]; T.customer_credits = [{ customer_id: "c1", credit: 70000, refund_pending: 0 }]; },
      nut: (bang, pt, than) => { if (["payments", "refunds", "deposit_uses"].includes(bang) && pt === "POST") gui.push(than); return bang === "orders" && pt === "PATCH" ? giu.p : null; } });
    const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut);
    await vaoKhach(pg, "c1"); await pg.click(`#sheet [${x.nut}]`); if (x.truoc) await x.truoc(pg);
    for (const [id, v] of Object.entries(x.go)) await pg.fill("#" + id, v);
    const trang = () => pg.evaluate(([o, ids]) => { const e = document.getElementById(o); return JSON.stringify([e.dataset.reqId, e.dataset.soDu, e.dataset.coc || "", ids.map(i => document.getElementById(i).value)]); }, [x.o, Object.keys(x.go)]);
    const truoc = await trang(); x.doi(pg); giu.mo(); await pg.waitForTimeout(900);
    const p = pg.locator(`#${x.o}-moved`), chu = await p.count() && await p.isVisible() ? await p.innerText() : "";
    ok(`M4 ${ten}: trong ô báo đổi từ bao nhiêu sang bao nhiêu, bảo mở lại ô`, x.bao.test(chu) && /mở lại ô/.test(chu), chu);
    ok(`M4 ${ten}: số đang gõ, số dư lúc mở ô, mã lần ghi giữ nguyên`, await trang() === truoc && await pg.isVisible("#" + x.o), [truoc, await trang()]);
    ok(`M4 ${ten}: nút ghi khóa, Enter cũng không gửi`, await pg.isDisabled(`#${x.o}-save`)); await pg.press(`#${x.o}-amount`, "Enter"); await pg.waitForTimeout(150); ok(`M4 ${ten}: không gửi gì lên máy chủ`, gui.length === 0, gui);
    await pg.click(`#${x.o}-cancel`); await pg.click(`#sheet [${x.nut}]`);
    ok(`M4 ${ten}: mở lại ô thì hết báo, nút ghi dùng được`, !(await p.count() && await p.isVisible()) && await pg.isEnabled(`#${x.o}-save`));
    if (ten === "pay") { ok("M4 pay: mở lại ô thì tự điền số nợ mới", await pg.inputValue("#pay-amount") === "1.517.500"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForTimeout(500); ok("M4 pay: ghi được theo số mới", gui.length === 1 && gui[0].so_du_luc_mo === 1517500 && noCua(pg, "c1") === 0, gui); }
    ok(`M4 ${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Nợ khách khác đổi thì ô không báo gì; nợ đổi rồi đổi lại như cũ thì ô dùng tiếp được.
  await thu("M4 yên", async () => {
    const g = [khoa(), khoa()]; let lan = 0; const pg = await mo(browser, PORT, 1440, 900, { nut: (bang, pt) => bang === "orders" && pt === "PATCH" ? g[lan++].p : null });
    for (const id of ["c3", "c6"]) { const nut = `[data-dcust="${id}"] [data-ddeliver]`; await pg.click(nut); await pg.click(nut); }
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "5000"); const r = pg.T.receivable_balances.find(b => b.customer_id === "c1" && b.total_outstanding > 0);
    r.total_outstanding -= 1000; g[0].mo(); await pg.waitForTimeout(700); const co = await pg.isVisible("#pay-moved"); r.total_outstanding += 1000; g[1].mo(); await pg.waitForTimeout(700);
    ok("M4 yên: nợ trở lại như lúc mở ô thì hết báo, ghi được, số đang gõ còn", co && !(await pg.isVisible("#pay-moved")) && await pg.isEnabled("#pay-save") && await pg.inputValue("#pay-amount") === "5.000"); await pg.close();
  });
  // Nợ đổi trong lúc khoản thu đang gửi, rồi khoản thu đó bị từ chối: ô báo ngay, không mở nút ghi trên số cũ.
  await thu("M4 đang gửi", async () => {
    const giao = khoa(), t = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "orders" && pt === "PATCH") await giao.p; if (bang === "payments" && pt === "POST") { await t.p; return TU_CHOI; } } });
    const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut); await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save");
    nguoiKhacThu(pg, "c1", 50000); giao.mo(); await pg.waitForTimeout(700); t.mo(); await pg.waitForSelector("#pay-error:not([hidden])");
    ok("M4 đang gửi: bị từ chối thì báo cả nợ đã đổi, nút ghi khóa", await pg.isVisible("#pay-moved") && await pg.isDisabled("#pay-save")); await pg.close();
  });
}

// ---------- Mục 6. Đang gõ mà màn hình vẽ lại (kéo qua 1200px, tải lại dữ liệu): giữ con trỏ và vùng chọn ----------
const conTro = pg => pg.evaluate(() => { const e = document.activeElement; return [e.id || e.className, e.value, e.selectionStart, e.selectionEnd]; });
async function muc6(browser) {
  const chon = (pg, o, a, b) => pg.evaluate(([o, a, b]) => { const e = document.querySelector(o); e.focus(); e.setSelectionRange(a, b); }, [o, a, b]);
  await thu("M6 báo cáo", async () => {
    const pg = await mo(browser, PORT, 1440, 900); await pg.click('.tab[data-screen="report"]'); await pg.fill("#rep-dfilter", "Quán Mẫu");
    for (const [w, a, b] of [[1000, 2, 5], [1440, 4, 4], [390, 0, 8], [1300, 1, 3]]) { await chon(pg, "#rep-dfilter", a, b); await pg.setViewportSize({ width: w, height: 900 }); await pg.waitForTimeout(250);
      const c = await conTro(pg); ok(`M6 báo cáo: sang ${w}px còn con trỏ, chữ và vùng chọn ${a}-${b} ở ô tìm đơn`, c.join() === ["rep-dfilter", "Quán Mẫu", a, b].join(), c); }
    await pg.setViewportSize({ width: 1000, height: 900 }); await pg.waitForTimeout(250); await pg.keyboard.press("End"); await pg.keyboard.type(" Số"); ok("M6 báo cáo: gõ tiếp được ngay", await pg.inputValue("#rep-dfilter") === "Quán Mẫu Số");
    ok("M6 báo cáo: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("M6 khách", async () => {
    const pg = await mo(browser, PORT, 1440, 900); await pg.click('.tab[data-screen="customers"]'); await pg.fill("#search", "Mẫu"); await chon(pg, "#search", 1, 2);
    await pg.setViewportSize({ width: 1000, height: 900 }); await pg.waitForTimeout(250); let c = await conTro(pg); ok("M6 khách: ô tìm khách giữ con trỏ và vùng chọn", c.join() === "search,Mẫu,1,2", c); await pg.close();
  });
  await thu("M6 tải lại", async () => {   // việc trước ghi xong, dữ liệu tải lại trong lúc đang gõ ở ô tìm đơn
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: (bang, pt) => bang === "orders" && pt === "PATCH" ? giu.p : null });
    const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut); await pg.click('.tab[data-screen="report"]'); await pg.fill("#rep-dfilter", "Quán"); await chon(pg, "#rep-dfilter", 1, 3);
    giu.mo(); await pg.waitForTimeout(900); const c = await conTro(pg); ok("M6 tải lại: ô tìm đơn giữ con trỏ và vùng chọn", c.join() === "rep-dfilter,Quán,1,3", c); await pg.close();
  });
}
const BAI = { 1: muc1, 2: muc2, 3: muc3, 4: muc4, 5: muc5, 6: muc6 };

// ========== Codex soát 0ce183f..3f8d9da: 7 lỗi ==========
// QUY TẮC LỜI BÁO (Codex e80de0e..8083164 lỗi 2, 22/12/2026; S5, T1, T2, T3 đổi kỳ vọng theo): mỗi lần gửi một dòng, có giờ (đúng một lần trong dòng), xếp theo lúc bắt đầu; chỉ
// cùng mã lần ghi mới thay nhau. Lần cũ đã có lần làm sau: DA_LAM_SAU ở cuối dòng; "đã ghi" thì chỉ nói lúc mấy giờ, không nói trạng thái hiện tại.
const DA_LAM_SAU = /Sau đó đã có lần làm khác, mời mở hồ sơ xem lại trạng thái hiện tại\.$/, GIO = /^\d\d:\d\d /, LUC = viec => new RegExp("Lúc \\d\\d:\\d\\d đã ghi được: " + viec);
// d: các dòng trên thanh; can: từng dòng phải khớp mẫu nào, theo đúng thứ tự gửi. Chỉ dòng của lần gửi cuối (cuoi = true) được nói như trạng thái hiện tại.
const dungThuTu = (d, can, cuoi) => d.length === can.length && d.every((x, i) => GIO.test(x) !== /: Lúc \d\d:\d\d đã ghi được/.test(x) && can[i].test(x) && DA_LAM_SAU.test(x) === !(cuoi !== false && i === d.length - 1));
const dong = pg => pg.$$eval("#late .late-row p", es => es.map(e => e.textContent.replace(/\s+/g, " ").trim()));
// S1. Hai lần duyệt nối nhau. Từ 27/12/2026 (Antigravity soát 59e8932 mục 4) nút duyệt khóa tới khi tải lại xong, đổi màn rồi quay lại cũng vậy, nên hai lượt tải không
// còn xen nhau được: khoản thứ hai chỉ duyệt được sau khi khoản trước tải xong. Lời báo nào vẫn đúng khách nấy.
const KHOA_DUYET = pg => pg.$$eval("#today-approve [data-approve], #today-approve [data-reject]", es => es.length > 0 && es.every(e => e.disabled));
const CHO_DUYET = [["p_an", "c3", 310000, TEN.c3], ["p_binh", "c4", 420000, "Bếp Thử Nghiệm"]];
async function duyetXen(browser, w, h, kieu, hong) {
  const R = `S1 ${w} ${kieu}${hong ? " hỏng" : ""}`;
  await thu(R, async () => {
    const giu = khoa(); let chan = false; const pg = await mo(browser, PORT, w, h, { truoc: T => { T.payments = T.payments.filter(p => p.id !== "pcho").concat(CHO_DUYET.map(([id, c, so]) => (
      { id, customer_id: c, order_id: null, paid_on: "2026-12-22", amount: so, method: "transfer", status: "pending", is_deposit: false, created_at: "2026-12-22T01:00:00Z", created_by: "u" }))); },
      nut: async (bang, pt, than) => { if (bang === "payments" && pt === "PATCH") { if (hong) return TU_CHOI; pg.T.payments.find(p => p.id === lan).status = than.status; chan = lan === "p_an"; return { status: 200, json: { id: lan } }; }
        if (bang === "contacts" && pt === "GET" && chan) { chan = false; await giu.p; } } });
    let lan = null; const duyet = async (ten, id) => { lan = id; await pg.locator("#today-approve .approve-item", { hasText: ten }).locator("[data-approve]").click(); };
    const ve = async () => { await pg.click('.tab[data-screen="customers"]'); await pg.click('.tab[data-screen="today"]'); };
    if (hong) chan = true;
    await duyet(TEN.c3, "p_an"); await pg.waitForTimeout(250); await ve();   // lần duyệt An đã ghi xong, lượt tải lại của An còn treo
    ok(`${R}: lượt tải của khoản trước còn treo thì mọi nút duyệt còn khóa`, await KHOA_DUYET(pg));
    if (kieu === "đi") await pg.click('.tab[data-screen="customers"]'); giu.mo(); await pg.waitForTimeout(700); const d0 = kieu === "đi" ? [] : await pg.$$eval("#today-approve .notice", es => es.map(e => e.textContent.trim()));
    if (kieu === "đi") await pg.click('.tab[data-screen="today"]'); await duyet("Bếp Thử Nghiệm", "p_binh"); if (kieu === "đi") await pg.click('.tab[data-screen="customers"]'); await pg.waitForTimeout(700);
    if (kieu !== "đi") {   // còn đứng ở Hôm nay: mỗi lần một lời báo tại chỗ, lần sau thay lần trước
      const d1 = await pg.$$eval("#today-approve .notice", es => es.map(e => e.textContent.trim())); ok(`${R}: lời báo tại chỗ đúng khoản vừa duyệt`, d0.length === 1 && d0[0].includes("310.000") && d0[0].includes(TEN.c3) && d1.length === 1 && d1[0].includes("420.000") && d1[0].includes("Bếp Thử Nghiệm"), [d0, d1]);
      ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); return pg.close();
    }
    const d = await dong(pg);
    const cua = (ten, so) => d.filter(x => x.includes("Khách " + ten + ":") && x.includes(so));
    ok(`${R}: đủ hai lời báo, mỗi lời đúng tên khách và số tiền của khách đó`, d.length === 2 && cua(TEN.c3, "310.000").length === 1 && cua("Bếp Thử Nghiệm", "420.000").length === 1 && d.every(x => hong ? /Chưa lưu được/.test(x) : /Đã xác nhận khoản thu/.test(x)), d);
    ok(`${R}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
}
BAI.S1 = async browser => { await duyetXen(browser, 1440, 900, "đi"); await duyetXen(browser, 1440, 900, "ở lại"); await duyetXen(browser, 390, 844, "đi"); await duyetXen(browser, 1440, 900, "đi", true); };
// S2. Thanh báo không bao giờ nêu số nợ, tiền trả trước, cọc còn giữ: nó ở lại tới khi bấm "Đã xem", số có thể đã đổi.
const NEU_SO_DU = /(còn nợ|khoản nợ|đang nợ|trả trước|còn giữ|đang giữ|hiện có)[^.]*?\d|\d[\d.]* đ (đang giữ|ghi thành tiền trả trước|đã trừ vào nợ cũ)/i;
// Máy chủ giả cho đơn mới: tạo đơn, dòng hàng, giao; tổng đơn 500.000 thêm vào công nợ.
function mayDon(giuGiao, soDuDoi) {
  let don = null; return pgT => async (bang, pt, x, q) => { const T = pgT();
    if (bang === "orders" && pt === "POST") { don = x; return { status: 201, json: { order_no: 999 } }; }
    if (bang === "order_lines" && pt === "POST") { don.lines = x; return { status: 201, json: x.map(l => ({ id: l.id })) }; }
    if (bang === "orders" && pt === "PATCH" && don && q.get("id") === "eq." + don.id) { await giuGiao; const mau = T.orders.find(o => o.status === "delivered"), giao = x.status === "delivered";
      T.orders.push(Object.assign({}, mau, { id: don.id, order_no: 999, customer_id: don.customer_id, status: x.status, delivery_on: "2026-12-22", delivered_at: giao ? new Date().toISOString() : null, goods_total: 500000, surcharge_total: 0, grand_total: 500000, created_at: new Date().toISOString() }));
      don.lines.forEach(l => T.order_lines.push({ id: l.id, order_id: don.id, sku: l.sku, unit: "kg", qty_ordered: l.qty_ordered, unit_price: l.unit_price, line_amount: 500000, removed_at: null, price_source: "group", created_at: new Date().toISOString() }));
      if (giao) T.receivable_balances.push({ id: "rmoi", order_id: don.id, customer_id: don.customer_id, source_kind: "order", arisen_on: "2026-12-22", due_on: "2027-01-05", goods_due: 500000, surcharge_due: 0, total_outstanding: 500000, goods_paid: 0, surcharge_paid: 0, voided_at: null });
      return { status: 200, json: { order_no: 999, grand_total: 500000 } }; }
    if (bang === "receivable_balances" && pt === "GET" && q.get("customer_id")) { const c = q.get("customer_id").slice(3), rs = T.receivable_balances.filter(b => b.customer_id === c && b.total_outstanding > 0).map(b => ({ total_outstanding: b.total_outstanding + (soDuDoi ? 1000 : 0) })); return { status: 200, json: rs }; }
    return null; };
}
async function luuDonRoiDi(browser, w, h, tra, them = {}) {   // lưu đơn cho khách 3 (không nợ gì), trong lúc chờ mở ô thu tiền của khách 2
  const giu = khoa(); let pg = null; const nut = mayDon(giu.p, them.doi)(() => pg.T); pg = await mo(browser, PORT, w, h, Object.assign({}, them.tuy, { nut: (...a) => pg ? nut(...a) : null }));
  await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); await pg.click('[data-pick="c3"]'); await pg.click('[data-sku="SP01"]');
  if (tra === null) await pg.uncheck("#delivered-now");
  else { await pg.check("#delivered-now"); if (tra) { await pg.check("#paid-now"); await pg.fill("#paid-amount", String(tra)); await pg.click('#paid-method [data-pm="cash"]'); } }
  await pg.click("#save-order"); await vaoKhach(pg, "c2"); await pg.click('#sheet [data-pay="c2"]'); giu.mo(); await pg.waitForSelector("#late:not([hidden])"); await pg.waitForTimeout(300); return pg;
}
BAI.S2 = async browser => {
  for (const [w, h] of [[1440, 900], [390, 844]]) await thu("S2 trả một phần " + w, async () => {
    const pg = await luuDonRoiDi(browser, w, h, 200000), d = await dong(pg);
    ok(`S2 trả một phần ${w}: thanh báo nêu số đơn, tổng tiền đơn và khoản đã trả`, d.length === 1 && d[0].includes(TEN.c3) && /#999/.test(d[0]) && /500\.000/.test(d[0]) && /200\.000/.test(d[0]), d);
    ok(`S2 trả một phần ${w}: khách còn nợ 300.000 nhưng thanh báo không nêu số nợ`, noCua(pg, "c3") === 300000 && !NEU_SO_DU.test(d[0]) && !/300\.000/.test(d[0]), d);
    await pg.click("#pay-cancel"); if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click('li.card[data-id="c3"]');
    await pg.click('#sheet [data-pay="c3"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForSelector("#sheet .notice"); await pg.click("#sheet [data-close]");
    const d2 = await dong(pg); ok(`S2 trả một phần ${w}: thu hết rồi thì thanh báo không còn câu nào nói khách còn nợ`, noCua(pg, "c3") === 0 && d2.length === 1 && !/còn nợ|300\.000/.test(d2[0]), d2);
    ok(`S2 trả một phần ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  for (const [ten, tra, them, can] of [["chưa trả", 0, {}, /tổng tiền đơn 500\.000/], ["trả dư", 700000, {}, /700\.000/], ["chờ giao", null, {}, /chờ giao/], ["nợ vừa đổi", 200000, { doi: true }, /CHƯA ghi khoản khách trả 200\.000/]])
    await thu("S2 " + ten, async () => { const pg = await luuDonRoiDi(browser, 1440, 900, tra, them), d = await dong(pg);
      ok(`S2 ${ten}: báo rõ việc đã xảy ra, không nêu số nợ hay tiền trả trước`, d.length === 1 && can.test(d[0]) && !NEU_SO_DU.test(d[0]), d); await pg.close(); });
  // Giao đơn có cọc, từ hồ sơ và từ Hôm nay.
  for (const tu of ["hồ sơ", "Hôm nay"]) await thu("S2 giao từ " + tu, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { truoc: T => { T.deposits_held = [{ payment_id: "pc", customer_id: "c3", order_id: "o2_0", paid_on: "2026-12-01", amount: 300000, used: 0, pending: 0, held: 300000, refunded: 0, refund_pending: 0 }]; }, nut: (bang, pt) => bang === "orders" && pt === "PATCH" ? giu.p : null });
    if (tu === "hồ sơ") { await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); } else { const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut); await pg.click('.tab[data-screen="customers"]'); }
    await pg.click('li.card[data-id="c2"]'); giu.mo(); await pg.waitForTimeout(800); const d = await dong(pg);
    ok(`S2 giao từ ${tu}: báo đã giao và có cọc chưa trừ, không nêu số nợ, số cọc`, d.length === 1 && VIEC.giao.duoc.test(d[0]) && /Trừ cọc vào nợ/.test(d[0]) && !NEU_SO_DU.test(d[0]) && !/300\.000/.test(d[0]), d); await pg.close();
  });
};
// S3. Ghi không được, rồi tải lại cũng không được: không bao giờ báo "Đã ghi".
BAI.S3 = async browser => {
  const MA = m => ({ status: 400, json: { code: "P0001", message: m, details: null, hint: null } });
  for (const [ten, dong2, loi] of [["đã rời ô", true, TU_CHOI], ["số dư đổi, còn ở ô", false, MA("HH86_SO_DU_DOI")], ["số dư đổi, đã rời ô", true, MA("HH86_SO_DU_DOI")], ["nghi trùng, đã đóng ô", null, MA("HH86_NGHI_TRUNG")]]) await thu("S3 " + ten, async () => {
    const giu = khoa(); let hong = false; const pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu.p; hong = true; return loi; } if (hong && pt === "GET") return { status: 500 }; } });
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save");
    if (dong2 !== false) await pg.click("#pay-cancel"); if (dong2) await pg.click('li.card[data-id="c2"]'); giu.mo();
    const co = await cho(pg, () => { const e = document.getElementById("data-error"); return !e.hidden; }); const chu = await pg.innerText("#data-error");
    ok(`S3 ${ten}: tải lại lỗi thì báo chưa ghi được, không báo "Đã ghi"`, co && /Chưa ghi được/.test(chu) && !/Đã ghi/.test(chu), chu); await pg.close();
  });
  await thu("S3 đóng ô chưa rõ", async () => {
    let hong = false; const pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") return { status: 502 }; if (hong && pt === "GET") return { status: 500 }; } });
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForSelector("#pay [data-pend-close]"); await pg.waitForTimeout(400); hong = true; await pg.click("#pay [data-pend-close]");
    await cho(pg, () => !document.getElementById("data-error").hidden); const chu = await pg.innerText("#data-error"); ok("S3 đóng ô chưa rõ: báo chưa rõ, không báo \"Đã ghi\"", /Chưa rõ/.test(chu) && !/^Đã ghi/.test(chu), chu); await pg.close();
  });
};
// S4. Lượt đối chiếu sau khoản chưa rõ bị hỏng; sau đó một việc khác tải lại được: hết đối chiếu, nút ghi dùng lại được.
BAI.S4 = async browser => {
  const dung = async (them) => { const x = { hong: false, lan: 0 }; const giu = khoa(); x.giu = giu;
    x.pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST" && !x.lan++) { if (them) await them(x); x.hong = true; return { status: 502 }; }
      if (bang === "orders" && pt === "PATCH") { await giu.p; x.hong = false; return null; } if (x.hong && pt === "GET") return { status: 500 }; } }); return x; };
  await thu("S4 khách khác", async () => {
    const x = await dung(), pg = x.pg, nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut);   // giao đơn ở Hôm nay, phản hồi còn treo
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save");
    await cho(pg, () => !document.getElementById("data-error").hidden); x.giu.mo(); await cho(pg, () => document.getElementById("data-error").hidden); await pg.waitForTimeout(300);
    const kh = await pg.evaluate(() => ({ mo: !document.getElementById("pay").hidden, luu: document.getElementById("pay-save").disabled, gui: !!document.querySelector("#pay [data-pend-resend]"), so: document.getElementById("pay-amount").value, loi: document.getElementById("pay-error").textContent }));
    ok("S4: ô có lần ghi chưa rõ vẫn khóa, còn nút gửi lại y nguyên, báo đã tải lại số mới", kh.mo && kh.luu && kh.gui && kh.so === "1567500" && !/Chưa rõ khoản trả/.test(kh.loi), kh);
    await pg.click("#pay [data-pend-close]"); await pg.waitForTimeout(500); if (await pg.locator("#late [data-late]").count()) await pg.click("#late [data-late]");
    await pg.click('li.card[data-id="c2"]'); await pg.click('#sheet [data-pay="c2"]'); await pg.fill("#pay-amount", "70000"); await pg.click('#pay-method [data-pm="cash"]');
    ok("S4 khách khác: việc khác tải lại được rồi thì nút ghi dùng được", await pg.isEnabled("#pay-save") && !/đối chiếu/.test(await pg.locator("#pay-error").textContent()));
    if (await pg.isEnabled("#pay-save")) { await pg.click("#pay-save"); await pg.waitForTimeout(500); } ok("S4 khách khác: ghi được đúng khách", pg.T.payments.some(p => p.customer_id === "c2" && p.amount === 70000)); ok("S4 khách khác: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("S4 ô đang mở", async () => {   // ô của khách khác mở sẵn lúc đối chiếu còn hỏng: việc khác tải lại được thì mở khóa tại chỗ, giữ số đang gõ
    const x = await dung(), pg = x.pg, nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut);
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await cho(pg, () => !document.getElementById("data-error").hidden);
    // Màn đang ẩn số cũ nên không bấm bằng chuột được: gọi đúng nút trong trang.
    await pg.evaluate(() => { document.getElementById("pay").hidden = true; document.querySelector('li.card[data-id="c2"]').click(); document.querySelector('#sheet [data-refund], #sheet [data-pay="c2"]').click(); });
    const khoa1 = await pg.$eval("#pay-save", e => e.disabled); await pg.evaluate(() => { document.getElementById("pay-amount").value = "61000"; }); const t0 = await oTien(pg); x.giu.mo(); await cho(pg, () => document.getElementById("data-error").hidden); await pg.waitForTimeout(300); const o = await oTien(pg);
    ok("S4 ô đang mở: đang chờ đối chiếu thì khóa; tải lại được thì mở khóa, giữ nguyên khách, số đang gõ, mã, số dư lúc mở", khoa1 && o.luu && o.mo && o.kh === "c2" && o.so === "61000" && o.ma === t0.ma && o.soDu === t0.soDu, [khoa1, t0, o]); await pg.close();
  });
};
// S6. Sửa đơn của khách A không được, đang tải lại thì đóng tấm, mở tấm sửa đơn của khách B và gõ: tấm của B giữ nguyên.
BAI.S6 = async browser => {
  for (const [w, h] of [[1440, 900], [390, 844]]) await thu("S6 " + w, async () => {
    const giu = khoa(); let hong = false; const pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "orders" && pt === "PATCH") { hong = true; return TU_CHOI; } if (hong && bang === "contacts" && pt === "GET") await giu.p; } });
    const moTam = async id => { await vaoKhach(pg, id); await pg.click("#sheet [data-oedit]"); };
    const giao = () => pg.evaluate(() => ({ dau: document.getElementById("oform-body") ? document.getElementById("oform-body").innerText.slice(0, 160) : "", ck: (document.getElementById("oedit-discount") || {}).value, ngay: (document.getElementById("oedit-date") || {}).value, tro: document.activeElement.id, mo: !document.getElementById("oform").hidden, loi: (document.querySelector("#oform .error") || {}).textContent || "" }));
    await moTam("c3"); await pg.fill("#oedit-discount", "50000"); await pg.click("#oform-save"); await pg.waitForTimeout(400); await pg.click("#oform [data-oclose]"); if (w < 1200) await pg.click("#sheet [data-close]");
    await moTam("c6"); await pg.fill("#oedit-date", "2027-01-20"); await pg.fill("#oedit-discount", "12000"); const t0 = await giao(); giu.mo(); await pg.waitForTimeout(700); const t1 = await giao(), d = await dong(pg);
    ok(`S6 ${w}: tấm của khách đang sửa giữ nguyên nội dung đang gõ và con trỏ`, t0.mo && JSON.stringify(t0) === JSON.stringify(t1), [t0, t1]);
    ok(`S6 ${w}: lời báo hỏng nằm trên thanh, đúng khách, đúng đơn`, d.length === 1 && d[0].includes(TEN.c3) && /Đơn #205/.test(d[0]) && /Chưa lưu được/.test(d[0]), d);
    ok(`S6 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("S6 cùng tấm", async () => {   // vẫn ở tấm đó: báo ngay trong tấm, giữ nội dung đã gõ
    const pg = await mo(browser, PORT, 1440, 900, { nut: (bang, pt) => bang === "orders" && pt === "PATCH" ? TU_CHOI : null }); await vaoKhach(pg, "c3"); await pg.click("#sheet [data-oedit]"); await pg.fill("#oedit-discount", "50000"); await pg.click("#oform-save"); await pg.waitForSelector("#oform .error");
    ok("S6 cùng tấm: báo trong tấm, giữ số đã gõ, lưu lại được, không có thanh", /Chưa lưu được/.test(await pg.innerText("#oform .error")) && await pg.inputValue("#oedit-discount") === "50.000" && await pg.isEnabled("#oform-save") && !(await dong(pg)).length); await pg.close();
  });
};
// S7. Thanh báo không che nút nào ở đầu màn chính; đang cuộn thì nội dung không nhảy; bấm "Đã xem" thì về chỗ cũ.
BAI.S7 = async browser => {
  const thay = (pg, chon) => pg.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.offsetWidth).map(e => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2;
    const tren = document.elementFromPoint(x, r.top + 3), giua = document.elementFromPoint(x, r.top + r.height / 2); return { t: e.textContent.trim().slice(0, 24), thay: [tren, giua].every(k => k && (k === e || e.contains(k) || k.contains(e))), top: Math.round(r.top), phai: Math.round(r.right) }; }), chon);
  const hien = pg => pg.evaluate(() => { const l = document.getElementById("late"); return l.hidden ? [0, 0] : [l.offsetHeight, l.getBoundingClientRect().left]; });
  const duaLen = async pg => { await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.click("#pay-cancel"); await pg.click("#sheet [data-close]"); };
  for (const [w, h] of [[390, 844], [1280, 800], [1440, 900], [1920, 1080]]) await thu("S7 " + w, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu.p; return TU_CHOI; } } }); await duaLen(pg);
    await pg.click('.tab[data-screen="report"]'); await pg.evaluate(() => window.scrollTo(0, 0)); const truoc = await thay(pg, "#screen-report button, #logout, .tab"); giu.mo(); await cho(pg, () => !document.getElementById("late").hidden); await pg.waitForTimeout(300);
    const [cao, trai] = await hien(pg);   // máy tính: thanh nằm bên phải thanh mục, dải tên bản nằm ngay dưới thanh
    for (const [man, nut] of [["report", "#screen-report button"], ["customers", "#screen-customers button, #search"], ["today", "#screen-today button"], ["order", "#screen-order button"]]) {
      await pg.click(`.tab[data-screen="${man}"]`); await pg.evaluate(() => window.scrollTo(0, 0)); await pg.waitForTimeout(80);
      const ds = await thay(pg, nut + ", #logout, .tab, .sb-brand"), che = ds.filter(x => x.top < cao && x.phai > trai); ok(`S7 ${w} ${man}: không nút nào ở đầu màn nằm dưới thanh báo`, cao > 0 && ds.length > 4 && !che.length, [cao, che]);
      const dau = ds.filter(x => x.top < 260); ok(`S7 ${w} ${man}: nút đầu màn đều thấy và bấm được`, dau.length && dau.every(x => x.thay), dau.filter(x => !x.thay)); }
    await pg.click("#late [data-late]"); await pg.click('.tab[data-screen="report"]'); await pg.evaluate(() => window.scrollTo(0, 0)); await pg.waitForTimeout(150);
    ok(`S7 ${w}: bấm Đã xem thì màn về đúng chỗ cũ`, JSON.stringify(await thay(pg, "#screen-report button, #logout, .tab")) === JSON.stringify(truoc));
    ok(`S7 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("S7 đăng xuất", async () => {
    const giu = khoa(), pg = await mo(browser, PORT, 390, 844, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu.p; return TU_CHOI; } } }); await duaLen(pg); giu.mo(); await cho(pg, () => !document.getElementById("late").hidden); await pg.waitForTimeout(200);
    await pg.evaluate(() => { Storage.prototype.removeItem = () => {}; });   // máy không xóa được phiên: app khóa tại chỗ, không tải lại trang
    await pg.click("#logout", { timeout: 3000 }); ok("S7 đăng xuất: bấm được khi đang có thanh báo", await cho(pg, () => document.getElementById("app-shell").hidden)); await pg.waitForTimeout(200);
    ok("S7 đăng xuất: thanh báo mất, không còn khoảng trống trên đầu màn", await pg.evaluate(() => document.getElementById("late").hidden && getComputedStyle(document.body).paddingTop === "0px" && !document.getElementById("screen-login").hidden)); ok("S7 đăng xuất: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
  for (const [w, h] of [[390, 844], [1440, 700]]) await thu("S7 cuộn " + w, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu.p; return TU_CHOI; } } }); await duaLen(pg); await pg.click('.tab[data-screen="report"]'); await pg.evaluate(() => window.scrollTo(0, 300));
    const vt = () => pg.evaluate(() => Math.round(document.querySelector("main").getBoundingClientRect().top)); const a = await vt(); giu.mo(); await cho(pg, () => !document.getElementById("late").hidden); await pg.waitForTimeout(300); const b = await vt(); await pg.click("#late [data-late]"); await pg.waitForTimeout(200); const c = await vt();
    ok(`S7 cuộn ${w}: thanh hiện hay mất thì nội dung dưới tay đứng yên`, a < -100 && Math.abs(a - b) <= 1 && Math.abs(a - c) <= 1, [a, b, c]); await pg.close();
  });
};
// S5. Hai khoản của cùng một khách cùng hỏng: hai dòng, dòng nào nêu số tiền của khoản đó. Cùng một việc làm lại thì chỉ còn kết quả mới nhất.
BAI.S5 = async browser => {
  for (const [w, h] of [[1440, 900], [390, 844]]) await thu("S5 " + w, async () => {
    const giu = khoa(), pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu.p; return TU_CHOI; } } });
    const sang = async id => { if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click(`li.card[data-id="${id}"]`); };
    await vaoKhach(pg, "c1");
    for (const so of ["100000", "200000"]) { await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", so); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.click("#pay-cancel"); }
    await sang("c2"); giu.mo(); await pg.waitForTimeout(900); const d = await dong(pg);
    ok(`S5 ${w}: hai khoản cùng hỏng thì có đủ hai dòng, mỗi dòng nêu số tiền của khoản đó`, d.length === 2 && d.every(x => x.includes(TEN.c1) && /Chưa ghi được khoản trả/.test(x)) && /100\.000/.test(d[0]) && /200\.000/.test(d[1]), d);
    ok(`S5 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("S5 làm lại", async () => {   // giao đơn hỏng (báo trên thanh), làm lại thì được: lần đầu còn dòng của nó, nói rõ đã có lần làm sau
    let lan = 0; const g = [khoa(), khoa()], pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "orders" && pt === "PATCH") { const i = lan++; await g[i].p; return i ? null : TU_CHOI; } } });
    for (const i of [0, 1]) { await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); await pg.click('li.card[data-id="c2"]'); g[i].mo(); await pg.waitForTimeout(700);
      const d = await dong(pg); ok(`S5 làm lại lần ${i + 1}: mỗi lần một dòng, đúng thứ tự, nêu số đơn`, dungThuTu(d, [VIEC.giao.khong, VIEC.giao.duoc].slice(0, i + 1)) && d.every(x => /[Đđ]ơn #\d+/.test(x)), d); }
    await pg.close();
  });
};
// T1. Lần làm trước về sau lần làm lại: không thay kết quả của lần sau; một lần đã được thì không báo là chưa được.
// ds: kết quả từng lần giao (null: được); ve: thứ tự phản hồi về; cho: lời phải còn lại.
const CO = { duoc: /Đã ghi: đơn #\d+ giao lúc/, khong: /Chưa ghi được đã giao/ };
const GIAO_LUC = LUC("đánh dấu giao đơn #\\d+");
BAI.T1 = async browser => {
  const giaoHomNay = async pg => { const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut); };
  const chan = (g, ds) => { let lan = 0; return async (bang, pt) => { if (bang === "orders" && pt === "PATCH") { const i = lan++; await g[i].p; return ds[i]; } }; };
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const [ten, ds, ve, can] of [
    ["lần đầu hỏng về sau lần hai được", [TU_CHOI, null], [1, 0], [CO.khong, CO.duoc]], ["lần đầu hỏng về trước", [TU_CHOI, null], [0, 1], [CO.khong, CO.duoc]],
    ["lần đầu được về sau, lần hai bị từ chối vì đã giao", [null, TU_CHOI], [1, 0], [GIAO_LUC, CO.khong]], ["lần đầu được về trước, lần hai bị từ chối", [null, TU_CHOI], [0, 1], [GIAO_LUC, CO.khong]],
    ["cả hai lần đều hỏng", [TU_CHOI, TU_CHOI], [1, 0], [CO.khong, CO.khong]]]) await thu(`T1 giao ${w} ${ten}`, async () => {
    const g = [khoa(), khoa()], pg = await mo(browser, PORT, w, h, { nut: chan(g, ds) });
    await giaoHomNay(pg); await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click('li.card[data-id="c2"]');
    for (const i of ve) { g[i].mo(); await pg.waitForTimeout(600); } const d = await dong(pg);
    ok(`T1 giao ${w} ${ten}: mỗi lần một dòng, xếp theo lúc bấm, chỉ lần cuối nói như hiện tại`, dungThuTu(d, can), d); ok(`T1 giao ${w} ${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  await thu("T1 trong hồ sơ", async () => {   // vẫn đứng ở hồ sơ khách: lời báo thành công trong hồ sơ không bị lần cũ thay
    const g = [khoa(), khoa()], pg = await mo(browser, PORT, 1440, 900, { nut: chan(g, [TU_CHOI, null]) }); await giaoHomNay(pg); await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg);
    g[1].mo(); await pg.waitForSelector("#sheet .notice"); const a = await pg.innerText("#sheet .notice"); g[0].mo(); await pg.waitForTimeout(600); const b = await pg.innerText("#sheet .notice");
    ok("T1 trong hồ sơ: lời báo đã giao còn nguyên, lần đầu hỏng nằm trên thanh, nói rõ đã có lần làm sau", /giao lúc/.test(a) && a === b && dungThuTu(await dong(pg), [CO.khong], false), [a, b, await dong(pg)]); await pg.close();
  });
  await thu("T1 việc khác", async () => {   // hai việc khác nhau của cùng khách: việc cũ về sau không xóa lời báo của việc mới, nằm thêm trên thanh
    const g = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "orders" && pt === "PATCH") { await g.p; return TU_CHOI; } } }); await giaoHomNay(pg); await vaoKhach(pg, "c3");
    await pg.click("#sheet [data-bok]"); await pg.waitForSelector("#sheet .notice"); g.mo(); await pg.waitForTimeout(600); const n = await pg.innerText("#sheet .notice"), d = await dong(pg);
    ok("T1 việc khác: hồ sơ giữ lời báo của việc làm sau, việc trước báo trên thanh", /số dư khớp/.test(n) && d.length === 1 && CO.khong.test(d[0]), [n, d]); await pg.close();
  });
  for (const roi of [true, false]) await thu("T1 duyệt " + roi, async () => {   // duyệt cùng một khoản hai lần: lần đầu hỏng, tải lại xong mới duyệt lại được (27/12/2026)
    const g = khoa(); let lan = 0, giu = false; const pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "payments" && pt === "PATCH") { if (!lan++) { giu = true; return TU_CHOI; } return { status: 200, json: { id: "pcho" } }; } if (giu && bang === "contacts" && pt === "GET") { giu = false; await g.p; } } });
    const duyet = () => pg.locator("#today-approve .approve-item", { hasText: "1.000.000" }).locator("[data-approve]").click({ timeout: 3000 });
    await duyet(); await pg.waitForTimeout(400); await pg.click('.tab[data-screen="customers"]'); await pg.click('.tab[data-screen="today"]'); ok(`T1 duyệt ${roi}: đang tải lại thì nút còn khóa`, await KHOA_DUYET(pg) && lan === 1);
    if (roi) await pg.click('.tab[data-screen="customers"]'); g.mo(); await pg.waitForTimeout(600); const d0 = await pg.locator("#today-approve .notice").allInnerTexts(); if (roi) await pg.click('.tab[data-screen="today"]'); await duyet(); if (roi) await pg.click('.tab[data-screen="customers"]'); await pg.waitForTimeout(600);
    if (!roi) { const d1 = await pg.locator("#today-approve .notice").allInnerTexts(); ok("T1 duyệt còn ở Hôm nay: báo chưa lưu được, duyệt lại xong thì báo đã xác nhận", lan === 2 && d0.length === 1 && /Chưa lưu được/.test(d0[0]) && d1.length === 1 && /Đã xác nhận/.test(d1[0]), [lan, d0, d1]); return pg.close(); }
    const d = roi ? await dong(pg) : await pg.locator("#today-approve .notice").allInnerTexts();
    ok(`T1 duyệt ${roi ? "đã rời màn" : "còn ở Hôm nay"}: hai lời báo theo thứ tự bấm, lời cuối là đã xác nhận`, lan === 2 && d.length === 2 && /Chưa lưu được/.test(d[0]) && DA_LAM_SAU.test(d[0]) && /Đã xác nhận/.test(d[1]) && !DA_LAM_SAU.test(d[1]), [lan, d]); await pg.close();
  });
};
// T2. Đối chiếu số dư hai lần liền nhau: thanh báo và hồ sơ giữ kết quả của lần đối chiếu mới nhất, dù lần trước tải lại xong sau.
BAI.T2 = async browser => {
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const [ten, ve] of [["lần trước xong sau", [1, 0]], ["lần trước xong trước", [0, 1]]]) for (const roi of [true, false]) await thu(`T2 ${w} ${ten} ${roi}`, async () => {
    // Giữ một câu đọc của mỗi lượt tải lại: lượt i thuộc lần đối chiếu thứ i.
    const g = [khoa(), khoa()]; let gui = 0, doc = 0; const pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "balance_checks" && pt === "POST") gui++; if (gui && bang === "contacts" && pt === "GET" && doc < 2) await g[doc++].p; } });
    await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bok]"); await pg.waitForTimeout(400);
    if (w < 1200) await pg.click("#sheet [data-close]"); else await pg.click('li.card[data-id="c2"]'); await pg.click('li.card[data-id="c1"]');   // rời đi rồi quay lại
    await pg.click("#sheet [data-bbad]"); await pg.fill("#sheet .bcheck-note", "Lệch giả 20.000"); await pg.click("#sheet [data-bsave]"); await pg.waitForTimeout(400);
    if (roi) { if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click('li.card[data-id="c2"]'); }
    for (const i of ve) { g[i].mo(); await pg.waitForTimeout(600); } const d = roi ? await dong(pg) : await pg.$$eval("#sheet .notice", es => es.map(e => e.textContent));
    ok(`T2 ${w} ${ten}, ${roi ? "đã sang khách khác" : "còn ở hồ sơ"}: lời báo hiện tại là của lần Lệch, lần Khớp chỉ nói lúc mấy giờ`, gui === 2 && doc === 2 && (roi ? dungThuTu(d, [LUC('đối chiếu số dư, kết quả "Khớp"'), /Đã ghi lệch/]) : d.length === 1 && /Đã ghi lệch/.test(d[0])), [gui, doc, d]);
    ok(`T2 ${w} ${ten} ${roi}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};
// T3. Sửa đơn không được, đang tải lại: nút Lưu vẫn khóa khi tấm vẽ lại; đóng tấm rồi mở lại và lưu được thì lời báo hỏng cũ không thay "Đã sửa đơn".
BAI.T3 = async browser => {
  const dung = async (w, h, them) => { const g = [khoa(), khoa()], x = { g, gui: 0, doc: 0 }; x.pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => {
    if (bang === "orders" && pt === "PATCH") return x.gui++ ? null : TU_CHOI; if (x.gui && pt === "GET" && bang === "contacts" && x.doc < 2) await g[x.doc++].p; if (them && x.gui && pt === "GET" && x.hong) return { status: 500 }; } }); return x; };
  const moTam = async (pg, w) => { await pg.click("#sheet [data-oedit]"); await pg.waitForSelector("#oedit-discount"); };
  for (const [w, h] of [[1440, 900], [390, 844]]) await thu("T3 còn trong tấm " + w, async () => {
    const x = await dung(w, h), pg = x.pg; await vaoKhach(pg, "c3"); await moTam(pg); await pg.fill("#oedit-discount", "50000"); await pg.click("#oform-save"); await pg.waitForTimeout(400);
    const sp = await pg.$eval("#oedit-add", e => [...e.options].map(o => o.value).filter(Boolean)[0]); await pg.selectOption("#oedit-add", sp); await pg.waitForTimeout(100);
    const khoa1 = await pg.isDisabled("#oform-save"); await pg.evaluate(() => document.getElementById("oform-body").requestSubmit()); await pg.waitForTimeout(200); const gui1 = x.gui;
    ok(`T3 ${w}: đang tải lại thì nút Lưu khóa, kể cả khi tấm vẽ lại và khi bấm Enter`, khoa1 && gui1 === 1, [khoa1, gui1]);
    x.g[0].mo(); await pg.waitForTimeout(600); const loi = await pg.locator("#oform .error").allInnerTexts();
    ok(`T3 ${w}: tải xong thì báo trong tấm, mở khóa, giữ số đang gõ và sản phẩm đang chọn`, /Chưa lưu được/.test(loi.join()) && await pg.isEnabled("#oform-save") && await pg.inputValue("#oedit-discount") === "50.000" && await pg.inputValue("#oedit-add") === sp, loi);
    x.g[1].mo(); await pg.click("#oform-save"); await pg.waitForTimeout(700); const n = await pg.locator("#sheet .notice").allInnerTexts();
    ok(`T3 ${w}: lưu lại được thì báo đã sửa đơn, không còn lời báo hỏng nào`, x.gui === 2 && /Đã sửa đơn #205/.test(n.join()) && !(await dong(pg)).length, [x.gui, n, await dong(pg)]); ok(`T3 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const ve of [[1, 0], [0, 1]]) await thu(`T3 đóng rồi mở lại ${w} ${ve}`, async () => {
    const x = await dung(w, h), pg = x.pg; await vaoKhach(pg, "c3"); await moTam(pg); await pg.fill("#oedit-discount", "50000"); await pg.click("#oform-save"); await pg.waitForTimeout(400); await pg.click("#oform [data-oclose]");
    await moTam(pg); await pg.fill("#oedit-discount", "50000"); await pg.click("#oform-save"); await pg.waitForTimeout(400);
    for (const i of ve) { x.g[i].mo(); await pg.waitForTimeout(600); } const n = (await pg.locator("#sheet .notice").allInnerTexts()).join(), d = await dong(pg);
    ok(`T3 đóng rồi mở lại ${w}, thứ tự ${ve}: hồ sơ báo đã sửa đơn, lần hỏng nằm trên thanh và nói rõ đã có lần làm sau`, x.gui === 2 && /Đã sửa đơn #205/.test(n) && !/Chưa/.test(n) && dungThuTu(d, [/Đơn #205\. Chưa lưu được/], false), [x.gui, n, d]); await pg.close();
  });
  await thu("T3 tải lại hỏng", async () => {   // tải lại cũng hỏng: tấm không kẹt
    const x = await dung(1440, 900, true), pg = x.pg; x.hong = true; await vaoKhach(pg, "c3"); await moTam(pg); await pg.fill("#oedit-discount", "50000"); await pg.click("#oform-save"); await pg.waitForTimeout(300); x.g[0].mo(); await cho(pg, () => !document.getElementById("data-error").hidden); await pg.waitForTimeout(300);
    ok("T3 tải lại hỏng: nút Lưu mở khóa, tấm báo chưa lưu được", !(await pg.$eval("#oform-save", e => e.disabled)) && /Chưa lưu được/.test(await pg.locator("#oform .error").allTextContents().then(a => a.join()))); await pg.close();
  });
};
// T4. Máy chủ trả lại lần ghi cũ ĐÃ BỊ TỪ CHỐI, rồi tải lại cũng hỏng: thanh lỗi nói là bị từ chối, không nói "Đã ghi".
BAI.T4 = async browser => {
  const coc = T => { T.deposits_held = [{ payment_id: "pcoc", customer_id: "c1", order_id: null, paid_on: "2026-12-01", amount: 700000, used: 0, pending: 0, held: 700000, refunded: 0, refund_pending: 0 }];
    T.payments.push({ id: "pcoc", customer_id: "c1", order_id: null, paid_on: "2026-12-01", amount: 700000, method: "cash", status: "confirmed", is_deposit: true, created_at: "2026-12-01T01:00:00Z", created_by: null }); };
  const O = [["Khách đã trả", "payments", "pay", async pg => { await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "200000"); await pg.click('#pay-method [data-pm="cash"]'); }],
    ["Tiền cọc", "payments", "pay", async pg => { await pg.click('#sheet [data-deposit="c1"]'); await pg.fill("#pay-amount", "200000"); await pg.click('#pay-method [data-pm="cash"]'); }],
    ["Trừ cọc", "deposit_uses", "duse", async pg => { await pg.click('#sheet [data-duse="c1"]'); await pg.fill("#duse-amount", "100000"); }],
    ["Hoàn tiền", "refunds", "refund", async pg => { await pg.click('#sheet [data-refund="c1"]'); await pg.fill("#refund-amount", "50000"); await pg.fill("#refund-reason", "Khách xin lại (giả)"); }],
    ["Trả hàng", "hh86_ghi_tra_hang", "oform", async pg => { await pg.locator("#sheet [data-oadj]").first().click(); await pg.click('[data-okind="return"]'); await pg.fill("#oadj-qty", "1"); await pg.selectOption("#of-code", { index: 1 }); await pg.waitForTimeout(100); await pg.selectOption("#of-shipcase", { index: 0 }); }],
    ["Hủy giao", "hh86_ghi_huy_giao", "oform", async pg => { await pg.locator("#sheet [data-orev]").first().click(); await pg.selectOption("#of-code", { index: 1 }); await pg.waitForTimeout(100); await pg.selectOption("#of-shipcase", { index: 0 }); }]];
  for (const [ten, bang0, o, dien] of O) for (const guiLai of [true, false]) await thu(`T4 ${ten} ${guiLai}`, async () => {
    // guiLai: lần đầu chưa rõ (502), bấm Gửi lại y nguyên. Không thì máy chủ trả kết quả cũ ngay lần bấm Lưu.
    let lan = 0, hong = false; const rpc = bang0.startsWith("hh86_"), pg = await mo(browser, PORT, 1440, 900, { truoc: coc, nut: (bang, pt, than, q) => {
      if (bang === bang0 && pt === "POST") { if (!lan++ && guiLai) return { status: 502 }; if (!rpc) return { status: 400, json: { code: "P0001", message: "HH86_REQ_ID_DONE", details: null, hint: null } }; hong = true; return { status: 200, json: { id: "cu", status: "rejected", repeat: true } }; }
      if (bang === bang0 && pt === "GET" && q.get("req_id")) { hong = true; return { status: 200, json: { id: "cu", status: "rejected" } }; }
      if (hong && pt === "GET") return { status: 500 }; } });
    await vaoKhach(pg, "c1"); await dien(pg); await pg.click(`#${o}-save`);
    if (guiLai) { await pg.waitForSelector(`#${o} [data-pend-resend]:not([disabled])`); await pg.waitForTimeout(300); await pg.click(`#${o} [data-pend-resend]`); }
    const co = await cho(pg, () => !document.getElementById("data-error").hidden), chu = await pg.innerText("#data-error");
    ok(`T4 ${ten}, ${guiLai ? "gửi lại y nguyên" : "lần đầu"}: thanh lỗi nói đã bị từ chối, không nói "Đã ghi"`, co && /ĐÃ BỊ TỪ CHỐI/.test(chu) && !/Đã ghi,/.test(chu), chu); ok(`T4 ${ten} ${guiLai}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};
// T5. Đóng ô chưa rõ rồi tải lại không được: không nơi nào nói "Đã tải lại"; nhắc đúng khoản chưa rõ. Tải lại được thì vẫn nói như cũ.
BAI.T5 = async browser => {
  const DA_TAI = /[Đđ]ã tải lại/, chuTrang = pg => pg.evaluate(() => [...document.querySelectorAll("#late, #data-error, #sheet .notice, #monthly-body .notice, #monthly-body .error, #opening-body .notice, #opening-body .error, #oform .error")].filter(e => !e.hidden && !e.closest(".sheet[hidden]")).map(e => e.textContent).join(" | "));
  const VI = [["ô tiền", "payments", async pg => { await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "200000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); }, "#pay", /200\.000/],
    ["tấm đơn", "hh86_ghi_huy_giao", async pg => { await vaoKhach(pg, "c1"); await pg.locator("#sheet [data-orev]").first().click(); await pg.selectOption("#of-code", { index: 1 }); await pg.waitForTimeout(100); await pg.selectOption("#of-shipcase", { index: 0 }); await pg.click("#oform-save"); }, "#oform", /Đơn #200/]];
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const [ten, bang0, lam, o, nhac] of VI) for (const duoc of [true, false]) await thu(`T5 ${w} ${ten} ${duoc}`, async () => {
    let hong = false; const pg = await mo(browser, PORT, w, h, { nut: (bang, pt) => { if (bang === bang0 && pt === "POST") return { status: 502 }; if (hong && pt === "GET") return { status: 500 }; } });
    await lam(pg); await pg.waitForSelector(`${o} [data-pend-close]:not([disabled])`); await pg.waitForTimeout(500); hong = !duoc; await pg.click(`${o} [data-pend-close]`); await pg.waitForTimeout(900); const chu = await chuTrang(pg);
    if (duoc) ok(`T5 ${w} ${ten}: tải lại được thì báo đã tải lại`, DA_TAI.test(chu), chu);
    else ok(`T5 ${w} ${ten}: tải lại hỏng thì không nói đã tải lại, nhắc đúng khoản chưa rõ`, !DA_TAI.test(chu) && /Chưa rõ/.test(chu) && (await dong(pg)).some(d => nhac.test(d) && d.includes(TEN.c1)), [chu, await dong(pg)]);
    ok(`T5 ${w} ${ten} ${duoc}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  const manPhu = async (pg, s) => { await pg.click('.tab[data-screen="report"]'); await pg.click(`[data-go="${s}"]`); await pg.waitForTimeout(250); };
  const loaiChi = T => { T.expense_categories = [{ id: 1, name: "Điện mẫu", is_salary: false, note_required: false, sort_order: 1, is_active: true }]; };
  for (const [ten, bang0, truoc, lam, man] of [
    ["Chi phí tháng", "monthly_expenses", loaiChi, async pg => { await manPhu(pg, "monthly"); await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-amount", "150000"); await pg.click("[data-mx-add]"); }, "#screen-monthly"],
    ["Nợ đầu kỳ", "hh86_ghi_no_dau_ky", null, async pg => { await manPhu(pg, "opening"); await pg.selectOption("#od-cid", "c2"); await pg.fill("#od-amount", "7850000"); await pg.fill("#od-arisen", ad(today, -30)); await pg.fill("#od-due", ad(today, -10)); await pg.selectOption("#od-src", "bank"); await pg.fill("#od-ev", "Sao kê mẫu"); await pg.click("[data-od-add]"); }, "#screen-opening"]])
    for (const duoc of [true, false]) await thu(`T5 ${ten} ${duoc}`, async () => {
      let hong = false, gui = 0; const pg = await mo(browser, PORT, 1440, 900, Object.assign({ nut: (bang, pt) => { if (bang === bang0 && pt === "POST") { gui++; return { status: 502 }; } if (hong && pt === "GET") return { status: 500 }; } }, truoc ? { truoc } : {}));
      await lam(pg); await pg.waitForSelector(`${man} [data-pend-close]:not([disabled])`); await pg.waitForTimeout(500); hong = !duoc; await pg.click(`${man} [data-pend-close]`); await pg.waitForTimeout(900); const chu = await pg.locator(man).textContent();
      ok(`T5 ${ten}: ${duoc ? "tải lại được thì báo đã tải lại, kiểm danh sách" : "tải lại hỏng thì báo chưa rõ, không nói đã tải lại"}`, gui === 1 && DA_TAI.test(chu) === duoc && (duoc || /Chưa rõ/.test(chu)), [gui, chu.slice(0, 400)]);
      ok(`T5 ${ten} ${duoc}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    });
  await thu("T5 đơn bị người khác sửa", async () => {
    let hong = false; const pg = await mo(browser, PORT, 1440, 900, { nut: (bang, pt) => { if (bang === "order_adjustments" && pt === "POST") { hong = true; return { status: 400, json: { code: "P0001", message: "HH86_DU_LIEU_DA_DOI", details: null, hint: null } }; } if (hong && pt === "GET") return { status: 500 }; } });
    await vaoKhach(pg, "c1"); await pg.locator("#sheet [data-oadj]").first().click(); await pg.click('[data-okind="short"]'); await pg.fill("#oadj-qty", "1"); await pg.fill("#oadj-reason", "Thiếu giả"); await pg.click("#oform-save"); await cho(pg, () => !document.getElementById("data-error").hidden); await pg.waitForTimeout(300); const chu = await chuTrang(pg);
    ok("T5 đơn bị người khác sửa, tải lại hỏng: nói đơn đã bị sửa, không nói đã tải lại", hong && /người khác sửa/.test(chu) && !DA_TAI.test(chu), chu); await pg.close();
  });
};
// T6. Thanh báo hiện khi mới cuộn vài pixel: nút đầu trang không nằm dưới thanh. Máy tính, Nhập đơn: tổng tiền và nút Lưu bên phải không nhảy, không bị che.
BAI.T6 = async browser => {
  const treo = async (w, h) => { const giu = khoa(), pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu.p; return TU_CHOI; } } });   // ba khoản cùng hỏng: thanh dài
    await vaoKhach(pg, "c1"); for (const so of ["100000", "200000", "300000"]) { await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", so); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.click("#pay-cancel"); }
    await pg.click("#sheet [data-close]"); return { giu, pg }; };
  const hien = async (x, vt) => { x.giu.mo(); await cho(x.pg, () => document.querySelectorAll("#late .late-row").length === 3); await x.pg.waitForTimeout(400); return vt(); };
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const y of [6, 40]) for (const man of ["report", "customers", "order"]) await thu(`T6 gần đầu ${w} ${y} ${man}`, async () => {
    const x = await treo(w, h), pg = x.pg; await pg.click(`.tab[data-screen="${man}"]`); await pg.evaluate(() => { document.querySelector("main").style.minHeight = "3000px"; }); await pg.evaluate(y => window.scrollTo(0, y), y); await pg.waitForTimeout(80);
    const nut = () => pg.evaluate(m => { const l = document.getElementById("late").getBoundingClientRect(); return [...document.querySelectorAll(`#screen-${m} button, #screen-${m} input`)].filter(e => e.offsetWidth).slice(0, 12).map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim().slice(0, 20) || e.id, tren: r.top, che: l.height > 0 && r.top < l.bottom - 1 && r.bottom > l.top && r.right > l.left && r.left < l.right }; }); }, man);
    const a = await nut(), b = await hien(x, nut), che = b.filter((e, i) => a[i] && a[i].tren >= 0 && e.che);
    ok(`T6 gần đầu ${w} ${man}, đã cuộn ${y}px: nút nào đang thấy thì thanh hiện lên vẫn thấy`, b.length > 0 && !che.length, che.slice(0, 4)); ok(`T6 gần đầu ${w} ${y} ${man}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080]]) for (const nhieu of [false, true]) await thu(`T6 cột phải ${w} ${nhieu}`, async () => {
    const x = await treo(w, h), pg = x.pg; await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); await pg.click('[data-pick="c3"]'); const sku = await pg.$$eval("[data-sku]", es => es.map(e => e.dataset.sku)); for (const s of nhieu ? sku : sku.slice(0, 1)) await pg.click(`[data-sku="${s}"]`);
    if (nhieu) await pg.check("#delivered-now").then(() => pg.check("#paid-now")).catch(() => null);
    await pg.evaluate(() => { document.querySelector("main").style.minHeight = "3000px"; }); await pg.evaluate(() => window.scrollTo(0, 600)); await pg.waitForTimeout(150);
    const vt = () => pg.evaluate(() => { const l = document.getElementById("late").getBoundingClientRect(), s = document.querySelector(".or-side").getBoundingClientRect(), n = document.getElementById("save-order").getBoundingClientRect(), d = document.elementFromPoint(n.left + n.width / 2, n.top + n.height / 2);
      return { cot: [s.top, s.bottom, n.top].map(Math.round), chong: l.height > 0 && l.right > s.left + 1 && l.bottom > s.top, bam: !!d && !!d.closest("#save-order"), trong: n.bottom <= innerHeight }; });
    const a = await vt(), b = await hien(x, vt); ok(`T6 cột phải ${w} ${nhieu ? "đơn dài" : "đơn ngắn"}: thanh hiện thì cột tổng tiền và nút Lưu đứng yên, không bị che`, JSON.stringify(a.cot) === JSON.stringify(b.cot) && !b.chong && b.bam, [a, b]);
    await pg.evaluate(() => window.scrollTo(0, 0)); await pg.waitForTimeout(150); const c = await vt(); ok(`T6 cột phải ${w} ${nhieu}: về đầu trang nút Lưu vẫn trong màn hình, bấm được`, c.trong && c.bam && !c.chong, c);
    for (let i = 0; i < 3; i++) await pg.click("#late [data-late]"); ok(`T6 cột phải ${w} ${nhieu}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};

// ========== Codex soát e80de0e..8083164, lỗi 2: mỗi lần gửi một dòng ==========
BAI.U1 = async browser => {
  const sangKhac = async (pg, w) => { if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click('li.card[data-id="c2"]'); };
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    // a) Giao đơn (được, lượt tải lại treo), đưa về chưa giao, giao lại bị từ chối. Đơn đang CHƯA giao: không dòng nào được nói "Đã ghi: ... giao lúc".
    for (const roi of [true, false]) await thu(`U1a ${w} ${roi}`, async () => {
      const g = khoa(); let lan = 0, giu = false; const pg = await mo(browser, PORT, w, h, { nut: async (bang, pt, x) => { if (bang === "orders" && pt === "PATCH" && x && x.status === "delivered") return lan++ ? TU_CHOI : (giu = true, null); if (giu && bang === "contacts" && pt === "GET") { giu = false; await g.p; } } });
      await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); await pg.waitForTimeout(400);
      const o = pg.T.orders.find(x => x.id === "o2_0"), da = o.status; o.status = "confirmed"; o.delivered_at = null;   // nơi khác đưa đơn về chưa giao
      if (w < 1200) await pg.click("#sheet [data-close]"); else await sangKhac(pg, w); await pg.click('.tab[data-screen="today"]');
      const nut = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(nut); await pg.click(nut); await pg.waitForTimeout(500);
      if (roi) await pg.click('.tab[data-screen="report"]'); g.mo(); await pg.waitForTimeout(900);
      const d = await dong(pg), nay = await pg.locator("#today-notice").textContent();
      ok(`U1a ${w} ${roi}: lần giao đầu chỉ nói lúc mấy giờ đã ghi, không nói đơn đang đã giao`, da === "delivered" && lan === 2 && d.some(x => GIAO_LUC.test(x) && DA_LAM_SAU.test(x)) && !CO.duoc.test(d.join() + nay), [da, lan, d, nay]);
      ok(`U1a ${w} ${roi}: lần giao sau báo chưa ghi được, còn nguyên`, CO.khong.test(d.slice(1).join() + nay), [d, nay]); ok(`U1a ${w} ${roi}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    });
    // b) Khớp (được), Lệch (được), Khớp (bị từ chối); mọi thứ tự tải lại xong.
    for (const ve of [[1, 0], [0, 1]]) for (const roi of [true, false]) await thu(`U1b ${w} ${ve} ${roi}`, async () => {
      const g = [khoa(), khoa()]; let gui = 0, doc = 0; const pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "balance_checks" && pt === "POST" && ++gui === 3) return TU_CHOI; if (gui && gui < 3 && bang === "contacts" && pt === "GET" && doc < 2) await g[doc++].p; } });
      const quay = async () => { await sangKhac(pg, w); if (w < 1200) await pg.click("#sheet [data-close]"); await pg.click('li.card[data-id="c1"]'); };
      await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bok]"); await pg.waitForTimeout(350); await quay(); await VIEC.lech.lam(pg); await pg.waitForTimeout(350); await quay();
      await pg.click("#sheet [data-bok]"); await pg.waitForTimeout(350); const loi = await pg.locator("#sheet .bcheck .error").allInnerTexts(); if (roi) await sangKhac(pg, w);
      for (const i of ve) { g[i].mo(); await pg.waitForTimeout(500); } const d = await dong(pg), n = (await pg.locator("#sheet .notice").allInnerTexts()).join();
      ok(`U1b ${w} ${ve} ${roi}: Khớp rồi Lệch, mỗi lần một dòng theo thứ tự bấm, chỉ nói lúc mấy giờ`, gui === 3 && dungThuTu(d, [LUC('đối chiếu số dư, kết quả "Khớp"'), LUC('đối chiếu số dư, kết quả "Lệch"')], false) && !/Đã ghi/.test(n), [gui, d, n]);
      ok(`U1b ${w} ${ve} ${roi}: lần Khớp sau cùng báo chưa ghi được`, /Chưa ghi được/.test(loi.join()), loi); ok(`U1b ${w} ${ve} ${roi}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    });
    // c) Hai chi phí khác nhau của cùng một đơn: khoản đầu bị từ chối, khoản sau ghi được. Lời báo hỏng không được mất, nêu đúng khoản.
    for (const ve of [[1, 0], [0, 1]]) for (const roi of [true, false]) await thu(`U1c ${w} ${ve} ${roi}`, async () => {
      const g = [khoa(), khoa()]; let gui = 0, doc = 0; const ma = [], pg = await mo(browser, PORT, w, h, { nut: async (bang, pt, x) => { if (bang === "order_expenses" && pt === "POST") { ma.push(x.req_id); return gui++ ? { status: 201, json: { id: "cp-mau" } } : TU_CHOI; } if (gui && bang === "contacts" && pt === "GET" && doc < 2) await g[doc++].p; } });
      const chi = async (so, chu) => { await pg.click("#sheet [data-ocost]"); await pg.waitForSelector("#ocost-amount"); await pg.selectOption("#ocost-kind", { index: 1 }); await pg.fill("#ocost-amount", so); await pg.fill("#ocost-note", chu); await pg.click("#oform-save"); await pg.waitForTimeout(400); };
      await vaoKhach(pg, "c1"); await chi("31000", "Chi phí mẫu A"); await pg.click("#oform [data-oclose]"); await chi("47000", "Chi phí mẫu B");
      if (roi && await pg.locator("#oform").isHidden()) await sangKhac(pg, w); for (const i of ve) { g[i].mo(); await pg.waitForTimeout(600); }
      const d = await dong(pg), n = (await pg.locator("#sheet .notice").allInnerTexts()).join();
      ok(`U1c ${w} ${ve} ${roi}: khoản 31.000 bị từ chối vẫn còn dòng của nó`, gui === 2 && ma[0] !== ma[1] && d.length >= 1 && /31\.000/.test(d[0]) && /Chưa lưu được/.test(d[0]) && DA_LAM_SAU.test(d[0]), [gui, d, n]);
      ok(`U1c ${w} ${ve} ${roi}: khoản sau báo đã lưu`, /Đã (lưu|ghi)/.test(d.slice(1).join() + n), [d, n]); ok(`U1c ${w} ${ve} ${roi}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    });
  }
};
// U2. Quy tắc theo mã lần ghi: gửi lại y nguyên (cùng mã) thì thay; "chưa rõ" của lần khác không bao giờ mất; dừng ở kiểm nội dung thì không tính là một lần gửi.
BAI.U2 = async browser => {
  await thu("U2 cùng mã", async () => {   // khoản thu chưa rõ, gửi lại y nguyên thì được: không còn dòng chưa rõ
    let lan = 0; const pg = await mo(browser, PORT, 1440, 900, { nut: (bang, pt) => bang === "payments" && pt === "POST" && !lan++ ? { status: 502 } : null });
    await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "81000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.waitForSelector("[data-pend-bar] button"); await pg.click("[data-pend-bar] [data-pend-resend], [data-pend-bar] button.primary"); await pg.waitForTimeout(800);
    const d = await dong(pg), n = (await pg.locator("#sheet .notice").allInnerTexts()).join(); ok("U2 cùng mã: gửi lại được thì chỉ còn lời đã ghi", lan === 2 && /Đã ghi khoản trả 81\.000/.test(n + d.join()) && !/Chưa rõ/.test(n + d.join()), [lan, d, n]); await pg.close();
  });
  await thu("U2 chưa rõ", async () => {   // giao đơn chưa rõ, báo ngay trong hồ sơ; giao lại được: lời "chưa rõ" chuyển lên thanh, không mất
    let lan = 0; const pg = await mo(browser, PORT, 1440, 900, { nut: (bang, pt) => bang === "orders" && pt === "PATCH" && !lan++ ? { status: 502 } : null });
    await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); await pg.waitForTimeout(500); const a = (await pg.locator("#sheet .notice").allInnerTexts()).join(); await VIEC.giao.lam(pg); await pg.waitForTimeout(700);
    const d = await dong(pg), n = (await pg.locator("#sheet .notice").allInnerTexts()).join(); ok("U2 chưa rõ: hồ sơ báo đã giao, lần chưa rõ còn trên thanh", lan === 2 && !!a && CO.duoc.test(n) && dungThuTu(d, [/Đơn #\d+\./], false), [lan, a, n, d]); await pg.close();
  });
  await thu("U2 chưa gửi", async () => {   // giao đơn được, báo trên thanh; mở Sửa giá vốn, nhập thiếu, app nhắc tại tấm: dòng cũ không đổi thành "đã có lần làm khác"
    const g = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "orders" && pt === "PATCH") await g.p; } });
    await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); await pg.click('li.card[data-id="c2"]'); g.mo(); await pg.waitForTimeout(700); const a = await dong(pg);
    await pg.click('li.card[data-id="c3"]'); await pg.click("#sheet [data-ocost]"); await pg.waitForSelector("#ocost-amount"); await pg.fill("#oform-body [data-ccnote]", "Chỉ có ghi chú"); await pg.locator("#oform-body [data-ccost]").first().fill(""); await pg.click("#oform-save"); await pg.waitForTimeout(300);
    const loi = (await pg.locator("#oform .error").allInnerTexts()).join(), d = await dong(pg); ok("U2 chưa gửi: nhắc nhập liệu không tính là một lần làm", !!loi && a.length === 1 && CO.duoc.test(a[0]) && JSON.stringify(a) === JSON.stringify(d), [loi, a, d]); await pg.close();
  });
  await thu("U2 chưa kịp thấy", async () => {   // hai việc khác nhau cùng đang gửi, cùng báo trong một hồ sơ: lời hỏng vừa hiện bị lời sau thay chỗ thì chuyển lên thanh
    const g = [khoa(), khoa()], pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "orders" && pt === "PATCH") { await g[0].p; return TU_CHOI; } if (bang === "balance_checks" && pt === "POST") await g[1].p; } });
    await pg.click('[data-dcust="c3"] [data-ddeliver]'); await pg.click('[data-dcust="c3"] [data-ddeliver]'); await vaoKhach(pg, "c3"); await pg.click("#sheet [data-bok]"); await pg.waitForTimeout(200);
    g[0].mo(); await pg.waitForTimeout(500); g[1].mo(); await pg.waitForTimeout(700); const d = await dong(pg), n = (await pg.locator("#sheet .notice").allInnerTexts()).join();
    ok("U2 chưa kịp thấy: hồ sơ báo đối chiếu, lần giao hỏng còn trên thanh", /số dư khớp/.test(n) && d.length === 1 && CO.khong.test(d[0]), [n, d]); ok("U2: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
};
// U3. Đóng thanh báo: trở về đúng chỗ đang cuộn trước khi thanh hiện, kể cả khi mới cuộn một chút; một hay hai dòng, đóng lần lượt.
BAI.U3 = async browser => {
  const CAO = "main { min-height: 3000px; }";
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const so of [1, 2]) for (const y of [0, 8, 30, 55, 120, 400]) await thu(`U3 ${w} ${so} dòng, cuộn ${y}`, async () => {
    const giu = [khoa(), khoa()]; let lan = 0; const pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu[lan++].p; return TU_CHOI; } } });
    await pg.addStyleTag({ content: CAO }); await vaoKhach(pg, "c1");
    for (let i = 0; i < so; i++) { await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", String(100000 * (i + 1))); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.click("#pay-cancel"); }
    await pg.click("#sheet [data-close]"); await pg.click('.tab[data-screen="report"]'); await pg.evaluate(v => window.scrollTo(0, v), y); await pg.waitForTimeout(150);
    const vt = () => pg.evaluate(() => [Math.round(window.scrollY), Math.round(document.querySelector("main").getBoundingClientRect().top)]), a = await vt();
    for (let i = 0; i < so; i++) { giu[i].mo(); await pg.waitForTimeout(400); } const b = await vt(), n = await pg.locator("#late [data-late]").count();
    for (let i = 0; i < so; i++) { await pg.click("#late [data-late]"); await pg.waitForTimeout(150); } const c = await vt();
    ok(`U3 ${w} ${so} dòng, cuộn ${y}: đóng thanh thì về đúng chỗ cũ`, n === so && a[0] === y && JSON.stringify(a) === JSON.stringify(c), [a, b, c]); await pg.close();
  });
  await thu("U3 về đầu trang rồi cuộn lại", async () => {   // thanh hiện lúc đang cuộn giữa màn (có bù), người dùng về đầu trang rồi cuộn 30: đóng thanh thì vẫn ở 30
    const giu = khoa(), pg = await mo(browser, PORT, 1440, 900, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu.p; return TU_CHOI; } } }); await pg.addStyleTag({ content: CAO }); await vaoKhach(pg, "c1");
    await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.click("#pay-cancel"); await pg.click('.tab[data-screen="report"]');
    const cuon = async v => { await pg.evaluate(x => window.scrollTo(0, x), v); await pg.waitForTimeout(150); }; await cuon(400); giu.mo(); await pg.waitForTimeout(500); const b = await pg.evaluate(() => window.scrollY); await cuon(0); await cuon(30);
    await pg.click("#late [data-late]"); await pg.waitForTimeout(150); const c = await pg.evaluate(() => window.scrollY); ok("U3 về đầu trang rồi cuộn lại: đóng thanh không làm mất chỗ đang cuộn", b > 400 && c === 30, [b, c]); await pg.close();
  });
};

// ========== Codex soát 8083164..a073733 (22/12/2026): X2 lời báo khi chưa rõ, X3 ô khóa hiện đúng số đã gửi, X6 cuộn sau khi thanh hiện ==========
// X2. MỌI chỗ ghi: phản hồi mất (502, 504, đứt mạng) thì máy chủ có thể đã ghi: phải báo chưa rõ và bảo kiểm lại, không nói "chưa ghi được", "thử lại".
const mo2 = async (pg, s) => { await pg.click('.tab[data-screen="report"]'); await pg.click(`[data-go="${s}"]`); await pg.waitForTimeout(250); };
const viecDau = (pg, nut) => pg.locator(`#today-list ${nut}`).first().click();
const GHI = {
  "duyệt khoản thu": { bang: "payments", pt: "PATCH", lam: pg => pg.locator("#today-approve [data-approve]").first().click(), ghi: (T, x) => { T.payments.find(p => p.id === "pcho").status = x.status; }, neu: /1\.000\.000/ },
  "từ chối khoản thu": { bang: "payments", pt: "PATCH", lam: pg => pg.locator("#today-approve [data-reject]").first().click(), ghi: (T, x) => { T.payments.find(p => p.id === "pcho").status = x.status; }, neu: /1\.000\.000/ },
  "giao từ Hôm nay": { bang: "orders", pt: "PATCH", lam: async pg => { const n = '[data-dcust="c3"] [data-ddeliver]'; await pg.click(n); await pg.click(n); }, ghi: T => { const o = T.orders.find(x => x.id === "o2_0"); o.status = "delivered"; o.delivered_at = new Date().toISOString(); }, neu: /Đơn #\d+/ },
  "giao từ hồ sơ": { bang: "orders", pt: "PATCH", lam: async pg => { await vaoKhach(pg, "c3"); await VIEC.giao.lam(pg); }, ghi: T => { const o = T.orders.find(x => x.id === "o2_0"); o.status = "delivered"; o.delivered_at = new Date().toISOString(); }, neu: /Đơn #\d+/ },
  "số dư khớp": { bang: "balance_checks", pt: "POST", lam: async pg => { await vaoKhach(pg, "c1"); await VIEC.khop.lam(pg); } },
  "số dư lệch": { bang: "balance_checks", pt: "POST", lam: async pg => { await vaoKhach(pg, "c1"); await VIEC.lech.lam(pg); } },
  "đã nhắc": { bang: "contacts", pt: "POST", mem: true, lam: pg => viecDau(pg, "[data-remind]") },
  "hẹn ngày": { bang: "contacts", pt: "POST", mem: true, lam: async pg => { await viecDau(pg, "[data-toggle]"); await viecDau(pg, "[data-schedule]"); await pg.click("#csched-save"); } },
  "phản hồi": { bang: "contacts", pt: "POST", mem: true, lam: async pg => { await viecDau(pg, "[data-toggle]"); await viecDau(pg, "[data-respond]"); await pg.fill("#cresp-said", "Lời khách mẫu"); await pg.click("#cresp-save"); } },
  "chốt tháng": { bang: "month_closes", pt: "POST", lam: async pg => { await mo2(pg, "monthly"); await pg.locator("[data-mx-month]").first().click(); await pg.waitForTimeout(250); await pg.click("[data-mx-close]"); await pg.click("[data-mx-close]"); } },
  "đối chiếu tuần": { bang: "cash_checks", pt: "POST", lam: async pg => { await mo2(pg, "recon"); await pg.fill("#rc-transfer", "1000"); await pg.fill("#rc-cash", "0"); await pg.fill("#rc-note", "Lệch mẫu"); await pg.click("#rc-save"); } },
  "cài đặt": { bang: "settings", pt: "PATCH", lam: async pg => { await mo2(pg, "settings"); await pg.fill("#s-alert", "80"); await pg.fill("#s-threshold", "2500000000"); await pg.click("#set-money button.primary"); } },
  "ẩn sản phẩm": { bang: "products", pt: "PATCH", lam: async pg => { await mo2(pg, "settings"); await pg.locator("#set-products [data-stoggle]").first().click(); } },
  "thêm khách": { bang: "customers", pt: "POST", mem: true, lam: async pg => { await pg.click('.tab[data-screen="order"]'); await pg.click("#pick-customer"); await pg.click("#new-customer-open"); await pg.fill("#nc-name", "Khách Mẫu Mới Tinh"); await pg.fill("#nc-phone", "0900111222"); await pg.selectOption("#nc-group", { index: 1 }); await pg.click("#nc-save"); if (!(await pg.locator("#nc-warning").isHidden())) await pg.click("#nc-save"); } },
};
const loiBao = async pg => (await pg.evaluate(() => [...document.querySelectorAll(".error, .notice, #late p, #data-error, #today-notice")].filter(e => !e.closest("[hidden]") && e.getClientRects().length).map(e => e.textContent.replace(/\s+/g, " ").trim()).filter(Boolean)));
const BAO_SAI = /Chưa (ghi|lưu|thêm) được|[Tt]hử lại|Bấm lưu lại/;
BAI.X2 = async browser => {
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const ten in GHI) for (const kieu of w < 1200 ? ["504 đã ghi"] : ["504 đã ghi", "502 chưa ghi", "đứt mạng", "mất mạng hẳn", "bị từ chối"]) await thu(`X2 ${w} ${ten} ${kieu}`, async () => {
    const v = GHI[ten]; let gui = 0; const pg = await mo(browser, PORT, w, h, { nut: (bang, pt, x) => { if (bang === "hh86_so_lieu_thang") return { status: 200, json: {} }; if (bang !== v.bang || pt !== v.pt) return null; gui++;
      if (kieu === "bị từ chối") return TU_CHOI; if (kieu === "504 đã ghi" && v.ghi) v.ghi(pg.T, x); return { status: kieu === "502 chưa ghi" ? 502 : 504 }; } });
    if (/mạng/.test(kieu)) await pg.route("https://mock.supabase.co/rest/**", rt => { const u = new URL(rt.request().url()); if (u.pathname.endsWith("/" + v.bang) && rt.request().method() === v.pt) { gui++; return rt.abort(); } return gui && kieu === "mất mạng hẳn" ? rt.abort() : rt.fallback(); });
    await v.lam(pg); await pg.waitForTimeout(kieu === "mất mạng hẳn" ? 1000 : 700); const d = await loiBao(pg), noi = d.join(" | ");
    // Mất mạng hẳn: báo ngay, không đợi lượt tải lại (thử lại nhiều giây); tải thua rồi thì lời báo vẫn còn (số cũ ẩn thì lên thanh).
    let d2 = d; if (kieu === "mất mạng hẳn") { await pg.waitForFunction(m => m || document.body.classList.contains("stale-data"), !!v.mem, { timeout: 25000 }).catch(() => null); await pg.waitForTimeout(v.mem ? 9000 : 400); d2 = await loiBao(pg);
      ok(`X2 ${w} ${ten} ${kieu}: tải lại thua rồi lời báo vẫn còn`, /Chưa rõ/.test(d2.join(" ")) && !BAO_SAI.test(d2.filter(x => /Chưa rõ/.test(x)).join(" ")), d2); }
    if (kieu === "bị từ chối") ok(`X2 ${w} ${ten} ${kieu}: vẫn báo chắc chắn là không được, không nói chưa rõ`, gui === 1 && d.length > 0 && !/Chưa rõ/.test(noi) && (ten === "chốt tháng" || /Chưa (ghi|lưu|thêm) được/.test(noi)), [gui, d]);
    else { ok(`X2 ${w} ${ten} ${kieu}: báo chưa rõ, bảo kiểm lại, không nói chưa ghi hay thử lại`, gui === 1 && /Chưa rõ/.test(noi) && /kiểm tra/i.test(noi) && !BAO_SAI.test(noi), [gui, d]);
      if (v.neu) ok(`X2 ${w} ${ten} ${kieu}: nêu đúng khoản, đơn nào`, v.neu.test(noi), d);
      if (kieu === "mất mạng hẳn") ok(`X2 ${w} ${ten} ${kieu}: ${v.mem ? "không ẩn màn đang làm" : "ẩn số cũ"}`, await pg.evaluate(() => document.body.classList.contains("stale-data")) === !v.mem); }
    ok(`X2 ${w} ${ten} ${kieu}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  // Đúng ca Codex: duyệt An 100.000 (504, đã ghi), tải lại, duyệt Bình 200.000: lời của An lên thanh, vẫn là chưa rõ.
  await thu("X2 An rồi Bình", async () => {
    const dong2 = [["p_an", "c3", 100000], ["p_binh", "c4", 200000]]; let lan = 0; const pg = await mo(browser, PORT, 1440, 900, { truoc: T => { T.payments = T.payments.filter(p => p.id !== "pcho").concat(dong2.map(([id, c, so]) => (
      { id, customer_id: c, order_id: null, paid_on: today, amount: so, method: "transfer", status: "pending", is_deposit: false, created_at: today + "T01:00:00Z", created_by: "u" }))); },
      nut: (bang, pt, x) => { if (bang === "payments" && pt === "PATCH") { const i = lan++; pg.T.payments.find(p => p.id === dong2[i][0]).status = x.status; return i ? { status: 200, json: { id: "p_binh" } } : { status: 504 }; } } });
    const duyet = so => pg.locator("#today-approve .approve-item", { hasText: so }).locator("[data-approve]").click();
    await duyet("100.000"); await pg.waitForTimeout(600); const con = await pg.locator("#today-approve .approve-item").count(); await duyet("200.000"); await pg.waitForTimeout(600); const d = await dong(pg);
    ok("X2 An rồi Bình: đã tải lại, khoản của An không còn chờ duyệt", con === 1, con); ok("X2 An rồi Bình: thanh nói khoản 100.000 của An chưa rõ, không nói chưa lưu được", d.length === 1 && d[0].includes(TEN.c3) && /Khoản 100\.000 đ\. Chưa rõ/.test(d[0]) && !BAO_SAI.test(d[0]), d); await pg.close();
  });
  // Đối chiếu chưa rõ rồi bấm lại: lời chưa rõ lên thanh, không mất.
  for (const nut of ["[data-bok]", "[data-bbad]"]) await thu("X2 đối chiếu lại " + nut, async () => {
    let lan = 0; const pg = await mo(browser, PORT, 1440, 900, { nut: (bang, pt) => bang === "balance_checks" && pt === "POST" && !lan++ ? { status: 504 } : null });
    await vaoKhach(pg, "c1"); await pg.click("#sheet [data-bok]"); await pg.waitForTimeout(600); await pg.click("#sheet " + nut); await pg.waitForTimeout(600); const d = await dong(pg);
    ok(`X2 đối chiếu lại ${nut}: lời chưa rõ của lần đầu còn trên thanh`, d.length === 1 && /Chưa rõ/.test(d[0]), d); ok("X2 đối chiếu lại: không lỗi trang", !pg.loi.length, pg.loi); await pg.close();
  });
};
BAI.X3 = async browser => {
  const chu = (pg, c) => pg.locator(c).evaluate(e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(e));
  const dan = (pg, x) => pg.evaluate(c => { document.activeElement.select(); document.execCommand("insertText", false, c); }, x);
  // Ô nào, mở ra sao, ô tiền nào, bấm lưu ở đâu, bảng nào. Đang chờ thì dán thêm vào ô (chữ sai, hoặc số khác), rồi máy chủ báo 504.
  const O = {
    "chi phí đơn": ["order_expenses", "#ocost-amount", "#oform-body", async pg => { await vaoKhach(pg, "c1"); await pg.click("#sheet [data-ocost]"); await pg.selectOption("#ocost-kind", { index: 1 }); await pg.fill("#ocost-note", "Ghi chú mẫu"); }, "#oform-save"],
    "khoản thu": ["payments", "#pay-amount", "#pay", async pg => { await vaoKhach(pg, "c1"); await pg.click('#sheet [data-pay="c1"]'); await pg.click('#pay-method [data-pm="cash"]'); }, "#pay-save"],
    "chi phí tháng": ["monthly_expenses", "#mx-amount", "#monthly-body", async pg => { await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="monthly"]'); await pg.selectOption("#mx-cat", "1"); await pg.fill("#mx-note", "Tháng mẫu"); }, "[data-mx-add]"],
    "nợ đầu kỳ": ["hh86_ghi_no_dau_ky", "#od-amount", "#od-add", async pg => { await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="opening"]'); await pg.waitForSelector("#od-cid"); await pg.selectOption("#od-cid", "c2"); await pg.fill("#od-arisen", ad(today, -30)); await pg.fill("#od-due", ad(today, -10)); await pg.selectOption("#od-src", "bank"); await pg.fill("#od-ev", "Sao kê mẫu"); }, "[data-od-add]"],
  };
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const ten in O) for (const them of ["200,000", "40000"]) await thu(`X3 ${w} ${ten} ${them}`, async () => {
    const [bang, o, khung, moO, luu] = O[ten], g = khoa(), gui = [], pg = await mo(browser, PORT, w, h, { truoc: T => { T.expense_categories = [{ id: 1, name: "Điện mẫu", is_salary: false, note_required: false, sort_order: 1, is_active: true }]; },
      nut: async (b, pt, x) => { if (b === bang && pt === "POST") { gui.push(x.amount || x.p_amount); if (gui.length === 1) await g.p; return { status: 504 }; } } });
    await moO(pg); await pg.fill(o, "35000"); await pg.click(luu); await pg.waitForTimeout(150);
    const dan1 = await pg.locator(o).isEnabled(); if (dan1) { await pg.click(o); await dan(pg, them); } g.mo(); await pg.waitForSelector(`${khung} [data-pend-bar]`); await pg.waitForTimeout(500);
    const x = [await chu(pg, o), await pg.locator(o).isDisabled(), await pg.locator(`${khung} [data-money-err]`).count(), (await pg.innerText(`${khung} .pend-view`)).replace(/\s+/g, " ")];
    ok(`X3 ${w} ${ten}, dán ${them}: ô khóa hiện đúng số đã gửi, không còn báo sai`, x[0] === "35.000" && x[1] && x[2] === 0 && /35\.000/.test(x[3]), [dan1, x]);
    await pg.click(`${khung} [data-pend-resend]`); await pg.waitForTimeout(500); ok(`X3 ${w} ${ten}, dán ${them}: gửi lại đúng số cũ`, JSON.stringify(gui) === "[35000,35000]", gui); ok(`X3 ${w} ${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};
// X6. Thanh hiện lúc ở đầu trang, người dùng cuộn xuống rồi mới bấm Đã xem: nội dung đang xem đứng yên.
BAI.X6 = async browser => {
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const so of [1, 2]) for (const [dau, sau] of [[0, 400], [30, 260], [0, 1500], [400, 900], [400, 250]]) await thu(`X6 ${w} ${so} ${dau} ${sau}`, async () => {
    const giu = [khoa(), khoa()]; let lan = 0; const pg = await mo(browser, PORT, w, h, { nut: async (bang, pt) => { if (bang === "payments" && pt === "POST") { await giu[lan++].p; return TU_CHOI; } } });
    await pg.addStyleTag({ content: "main { min-height: 3000px; }" }); await vaoKhach(pg, "c1");
    for (let i = 0; i < so; i++) { await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", String(100000 * (i + 1))); await pg.click('#pay-method [data-pm="cash"]'); await pg.click("#pay-save"); await pg.click("#pay-cancel"); }
    await pg.click("#sheet [data-close]"); await pg.click('.tab[data-screen="report"]'); const cuon = async v => { await pg.evaluate(x => window.scrollTo(0, x), v); await pg.waitForTimeout(120); }; await cuon(dau);
    for (let i = 0; i < so; i++) { giu[i].mo(); await pg.waitForTimeout(350); } const cao = await pg.$eval("#late", e => e.offsetHeight);
    for (let y = dau; y !== sau; ) { y = y < sau ? Math.min(sau, y + 90) : Math.max(sau, y - 90); await cuon(y); }   // cuộn từng đoạn như người dùng
    const cho1 = () => pg.evaluate(() => Math.round(document.querySelector("main").getBoundingClientRect().top)), t = [await cho1()];
    for (let i = 0; i < so; i++) { await pg.click("#late [data-late]"); await pg.waitForTimeout(150); t.push(await cho1()); }
    ok(`X6 ${w} ${so} dòng, thanh hiện ở ${dau}, cuộn tới ${sau}: đóng thanh thì nội dung đứng yên`, cao > 30 && t.every(x => Math.abs(x - t[0]) <= 1), [cao, t]); ok(`X6 ${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
};

(async () => {
  const may = taoMay(); await new Promise(r => may.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const m of MUC) if (BAI[m]) await BAI[m](browser); }
  finally { await browser.close(); may.closeAllConnections(); may.close(); }
  let p = 0, f = 0;
  for (const m of Object.keys(kq).sort()) { p += kq[m][0]; f += kq[m][1]; console.log(`  ${m}: ${kq[m][0]}/${kq[m][0] + kq[m][1]}`); }
  console.log(`Bộ thử trình duyệt Phản hồi về muộn, rời phiên: ${p}/${p + f} đạt`);
  process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
