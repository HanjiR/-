// Thử bấm đúp nút ghi (Antigravity 9cd7d82 lỗi 3) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Đối chiếu tuần, Cài đặt (giá, giá vốn, ẩn/hiện), Đã giao ở Hôm nay: đang gửi thì nút khóa, bấm nữa không gửi thêm. Hỏng hoặc 504 thì nút mở lại, ô Đối chiếu còn nguyên chữ đang gõ.
// Chạy: node scripts/thu_trinh_duyet_bam_dup.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT. Chỉ một phần: PHAN=doichieu hoặc PHAN=khac.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8838), PHAN = process.env.PHAN || "";
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const cho = ms => new Promise(z => setTimeout(z, ms));
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  // dk.ma: máy chủ trả gì (0 là ghi được). dk.tha(): thả các lần ghi đang giữ.
  const mo = async (w, h) => { const dk = { ma: 0, giu: true, cho: [], gui: [], tha: () => { dk.giu = false; dk.cho.splice(0).forEach(f => f()); } }; let pg = null;
    pg = await M.mo(browser, PORT, w, h, { nut: async (b, pt, than, q) => {
      if (b === "hh86_tien_tuan") return { status: 200, json: [{ pay_transfer: 0, pay_cash: 0, deposit_transfer: 0, deposit_cash: 0, refund_transfer: 0, refund_cash: 0, ship_transfer: 0, ship_cash: 0, supplier_transfer: 0, supplier_cash: 0, supplier_rows: [] }] };
      if (!["POST", "PATCH"].includes(pt) || !["cash_checks", "group_prices", "product_costs", "products", "orders"].includes(b)) return null;
      dk.gui.push({ b, than }); if (dk.giu) await new Promise(z => dk.cho.push(z)); if (dk.ma) return { status: dk.ma, json: { message: "máy chủ giả từ chối" } };
      if (b === "orders") return null;
      if (b === "cash_checks") { const x = Object.assign({ id: "cc" + dk.gui.length, pay_transfer_app: 0, pay_cash_app: 0, deposit_transfer_app: 0, deposit_cash_app: 0, refund_transfer_app: 0, refund_cash_app: 0, ship_transfer_app: 0, ship_cash_app: 0, supplier_transfer_app: 0, supplier_cash_app: 0, created_at: new Date().toISOString(), created_by: M.U }, than); pg.T.cash_checks = [x, ...(pg.T.cash_checks || [])]; return { status: 201, json: x }; }
      if (b === "products") { const p = pg.T.products.find(x => "eq." + x.sku === q.get("sku")); Object.assign(p, than); return { status: 200, json: { sku: p.sku } }; }
      return { status: 201, json: than.map((_, i) => ({ id: 9000 + i })) };
    } }); pg.dk = dk; return pg; };
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  // Hai lần bấm liền nhau trong cùng một nhịp, rồi bấm thêm một lần nữa lúc còn đang gửi.
  const dup = async (pg, s) => { await pg.$eval(s, b => { b.click(); b.click(); }); await cho(150); await pg.$eval(s, b => b.click()).catch(() => null); await cho(100); };
  const giaTri = (pg, s) => pg.$eval(s, e => e.value.replace(/\D/g, "") || e.value), khoa = (pg, s) => pg.$eval(s, b => b.disabled);

  for (const [w, h] of [[1440, 900], [390, 844]]) {
    if (PHAN !== "khac") for (const ma of [0, 504, 400]) await thu(`đối chiếu ${w} ${ma}`, async () => {
      const p = await mo(w, h), R = `${w} đối chiếu tuần, máy chủ trả ${ma || "đã ghi"}`; p.dk.ma = ma; await p.click('.tab[data-screen="report"]'); await p.click('[data-go="recon"]'); await p.waitForSelector("#rc-form"); await p.fill("#rc-transfer", "1000"); await p.fill("#rc-cash", "0"); await p.fill("#rc-note", "Lệch mẫu");
      await dup(p, "#rc-save"); ok(`${R}: bấm đúp chỉ gửi một lần`, p.dk.gui.length === 1, p.dk.gui.length); ok(`${R}: đang gửi thì nút khóa`, await khoa(p, "#rc-save")); await p.focus("#rc-note"); await p.keyboard.press("Enter"); await p.evaluate(() => document.getElementById("rc-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))); await cho(100); ok(`${R}: đang gửi mà nhấn Enter cũng không gửi thêm`, p.dk.gui.length === 1, p.dk.gui.length);
      await p.dk.tha(); await cho(1500); ok(`${R}: có kết quả thì nút mở lại`, !await khoa(p, "#rc-save")); const chu = await p.innerText("#rc-cash-body");
      ok(`${R}: báo đúng kết quả`, (ma === 0 ? /Đã lưu đối chiếu có lệch/ : ma === 504 ? /Chưa rõ đã ghi hay chưa/ : /Chưa lưu được/).test(chu), chu.slice(-300));
      if (ma) { ok(`${R}: chữ đang gõ còn nguyên`, await giaTri(p, "#rc-transfer") === "1000" && await giaTri(p, "#rc-cash") === "0" && await giaTri(p, "#rc-note") === "Lệch mẫu", [await giaTri(p, "#rc-transfer"), await giaTri(p, "#rc-note")]); p.dk.ma = 0; await p.click("#rc-save"); await cho(900); ok(`${R}: bấm lưu lại thì gửi đúng một lần nữa, lưu được`, p.dk.gui.length === 2 && /Đã lưu đối chiếu có lệch/.test(await p.innerText("#rc-cash-body")), p.dk.gui.length); }
      else ok(`${R}: một lần đối chiếu, ô nhập trống lại`, p.T.cash_checks.length === 1 && await giaTri(p, "#rc-note") === "", p.T.cash_checks.length);
      ok(`${R}: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    if (PHAN !== "doichieu") {
      for (const [ten, nut, o, bang, xong] of [["giá bán", '[data-sset="prices"]', "[data-swholesale]", "group_prices", /Đã lưu/], ["giá vốn", '[data-sset="costs"]', "[data-scost]", "product_costs", /Đã lưu/], ["ẩn sản phẩm", "[data-stoggle]", null, "products", null]]) for (const ma of [0, 504]) await thu(`cài đặt ${ten} ${w} ${ma}`, async () => {
        const p = await mo(w, h), R = `${w} cài đặt ${ten}, máy chủ trả ${ma || "đã ghi"}`; p.dk.ma = ma; await p.click('.tab[data-screen="report"]'); await p.click('[data-go="settings"]'); await p.waitForSelector(nut); if (o) await p.locator(o).first().fill("123000"); await dup(p, nut);
        ok(`${R}: bấm đúp chỉ gửi một lần`, p.dk.gui.length === 1 && p.dk.gui[0].b === bang, p.dk.gui.map(x => x.b)); ok(`${R}: đang gửi thì mọi nút ghi của màn khóa`, await p.$$eval("#settings-body button", bs => bs.length > 5 && bs.every(b => b.disabled)));
        p.dk.tha(); await cho(1500); ok(`${R}: có kết quả thì nút mở lại`, await p.$$eval("#settings-body button", bs => bs.length > 5 && bs.every(b => !b.disabled))); const chu = await p.innerText("#settings-body"); if (ma || xong) ok(`${R}: báo đúng kết quả`, (ma ? /Chưa rõ đã ghi hay chưa/ : xong).test(chu)); ok(`${R}: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
      for (const ma of [0, 400]) await thu(`đã giao ${w} ${ma}`, async () => { const p = await mo(w, h), R = `${w} Đã giao ở Hôm nay, máy chủ trả ${ma || "đã ghi"}`; p.dk.ma = ma; const s = '#today-deliver [data-dorder="o2_0"] [data-ddeliver]'; await p.click(s); await dup(p, s); await p.$eval(s, b => b.click()).catch(() => null); await cho(100);
        ok(`${R}: bấm nhiều lần chỉ gửi một lần`, p.dk.gui.length === 1, p.dk.gui.length); ok(`${R}: đang gửi thì nút của đơn đó khóa`, await khoa(p, s)); p.dk.tha(); await cho(1200); ok(`${R}: ${ma ? "nút mở lại" : "đơn rời danh sách chờ giao"}`, ma ? !await khoa(p, s) : await p.locator(s).count() === 0); ok(`${R}: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    }
  }
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Bấm đúp${PHAN ? " (" + PHAN + ")" : ""}: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
