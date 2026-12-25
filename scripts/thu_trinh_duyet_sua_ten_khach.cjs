// Thử ô "Tên khách / cơ sở" ở chỗ sửa thông tin khách (chủ yêu cầu 25/12/2026) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Tên bắt buộc có chữ; trùng tên khách khác thì nhắc rõ khách nào, bấm lần nữa mới lưu; nơi khác vừa sửa thì không đè; 504, bấm đúp, về muộn, đăng xuất giữa chừng.
//   Lưu xong tên mới có ngay ở mọi chỗ đang hiện; mã khách, đơn, nợ, tiền không đổi. Phiếu và QR của đơn cũ theo tên hiện tại.
// Chạy: node scripts/thu_trinh_duyet_sua_ten_khach.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs"), phieuGia = require("./phieu_gia.cjs");
const PORT = Number(process.env.HH86_PORT || 8840), CO = [[1440, 900], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const cho = ms => new Promise(z => setTimeout(z, ms));
const chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText).catch(() => "");
const khach = (id, code, name) => ({ id, code, name, group_code: "HST", owner_id: M.U, status: "active", phone: "0933000" + code.slice(-3), other_contact: null, area: "Khu Mẫu", note: "Ghi chú mẫu", delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
function duLieu(T) {
  T.customers.push(khach("a", "KH-0200", "Quán Mẫu Cũ"), khach("b", "KH-0201", "Tiệm Đỏ Mẫu"), khach("x", "KH-0202", "<b>Thử</b> Mẫu"));
  Object.assign(T.settings, { bank_bin: "970436", bank_account_no: "0000000000", bank_account_name: "TEN MAU" });
}

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  // dk.doc: số lần đọc lại một khách; dk.gui: các lần ghi; dk.ma: máy chủ trả lỗi gì; dk.ghiThat: trả lỗi mà thật ra đã ghi; dk.giu: giữ phản hồi lần ghi tới khi dk.tha().
  const mo = async (w, h, tuy = {}) => { const dk = { doc: 0, gui: [], ma: 0, ghiThat: false, giu: false, cho: [], tha: () => { dk.giu = false; dk.cho.splice(0).forEach(f => f()); } }; let pg = null;
    pg = await M.mo(browser, PORT, w, h, Object.assign({ truoc: duLieu, nut: async (b, pt, than, q) => {
      if (b === "hh86_phieu") return { status: 200, json: phieuGia(pg.T, than) };
      if (b !== "customers" || !q.get("id")) return null; const c = pg.T.customers.find(y => "eq." + y.id === q.get("id"));
      if (pt === "GET") dk.doc++;
      else { dk.gui.push(than); if (!dk.ma || dk.ghiThat) Object.assign(c, than); const kq = { id: c.id, name: c.name, other_contact: c.other_contact || null, area: c.area, note: c.note || null }, ma = dk.ma; if (dk.giu) await new Promise(z => dk.cho.push(z));
        return ma ? { status: ma, json: ma === 504 ? {} : { code: "P0001", message: "HH86_FIELD_NOT_ALLOWED" } } : { status: 200, json: kq }; }
      return { status: 200, json: { id: c.id, name: c.name, other_contact: c.other_contact || null, area: c.area, note: c.note || null } };
    } }, tuy)); pg.dk = dk; return pg; };
  const li = id => `#customer-list li[data-id="${id}"]`, ten = "#cinfo-ten", luu = async (p, ms = 350) => { await p.click("#cinfo-save"); await cho(ms); };
  const hoSo = async (p, id) => { if (await p.isVisible("#sheet [data-close]")) await p.click("#sheet [data-close]"); await p.click('.tab[data-screen="customers"]'); await p.click(`[data-ctab="${/^c\d/.test(id) ? "bought" : "lead"}"]`); await p.click(`${li(id)} :is(.nm, .card-top)`); };
  const sua = async (p, id) => { await hoSo(p, id); await p.click("#sheet [data-cinfo]"); };
  const goc = (p, id) => p.T.customers.find(c => c.id === id);

  for (const [w, h] of CO) {
    await thu(`lưu ${w}`, async () => {
      const p = await mo(w, h); await hoSo(p, "a"); ok(`${w}: nút mở nói là sửa được tên`, /Sửa tên/.test(await chu(p, "#sheet [data-cinfo]"))); await p.click("#sheet [data-cinfo]");
      ok(`${w}: ô tên đứng đầu, có nhãn, điền sẵn tên đang có`, await p.inputValue(ten) === "Quán Mẫu Cũ" && await p.$eval("#cinfo-form :is(input, textarea)", e => e.id) === "cinfo-ten" && /Tên khách \/ cơ sở/.test(await chu(p, "#cinfo-form")));
      ok(`${w}: ô sửa không tràn ngang`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.fill(ten, "  Quán   Mẫu Mới "); await luu(p);
      ok(`${w}: chỉ gửi đúng cột tên, bỏ dấu cách thừa`, JSON.stringify(p.dk.gui) === '[{"name":"Quán Mẫu Mới"}]', p.dk.gui);
      ok(`${w}: hồ sơ, danh sách có tên mới ngay, mã khách giữ nguyên, có lời báo`, /Quán Mẫu Mới/.test(await chu(p, "#sheet .sheet-head")) && /KH-0200/.test(await chu(p, "#sheet .card-sub")) && /Đã lưu thông tin khách/.test(await chu(p, "#sheet .notice")) && /Quán Mẫu Mới/.test(await chu(p, li("a"))) && !/Mẫu Cũ/.test(await p.innerText("body")));
      await p.click("#sheet [data-cinfo]"); await p.fill(ten, "Quán Mẫu Ba"); await p.fill("#cinfo-area", ""); await p.fill("#cinfo-note", ""); await luu(p);
      ok(`${w}: sửa cùng lúc nhiều ô thì gửi chung một lần; ba ô kia vẫn được để trống`, JSON.stringify(p.dk.gui[1]) === '{"name":"Quán Mẫu Ba","area":null,"note":null}', p.dk.gui[1]);
      await p.click("#sheet [data-cinfo]"); await p.fill("#cinfo-area", "Khu Khác"); await luu(p); ok(`${w}: không đổi tên thì không gửi tên`, JSON.stringify(p.dk.gui[2]) === '{"area":"Khu Khác"}', p.dk.gui[2]);
      await p.click("#sheet [data-close]"); await p.fill("#search", "mau ba"); await cho(150); ok(`${w}: tìm theo tên mới ra khách đó`, await p.locator(li("a")).count() === 1); ok(`${w} lưu: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    await thu(`mọi chỗ ${w}`, async () => {
      const p = await mo(w, h), no = JSON.stringify([p.T.orders, p.T.receivable_balances, p.T.payments]); await sua(p, "c1"); const cu = await p.inputValue(ten), tien = await chu(p, li("c1") + " .money"); await p.click("#cinfo-cancel"); await p.click("#sheet [data-close]");
      if (w === 1440) { await p.click('.tab[data-screen="today"]'); const viec = p.locator("#today-list li", { hasText: cu }).first(); if (!await viec.locator("[data-profile]").isVisible()) await viec.locator(".card-name").click(); await viec.locator("[data-profile]").click(); await p.click("#sheet [data-cinfo]"); } else await sua(p, "c1");
      await p.fill(ten, "Nhà Hàng Tên Mới"); await luu(p); if (w === 1440) { const nay = await chu(p, "#screen-today"); ok(`${w}: màn Hôm nay đang mở phía sau đổi tên ngay`, nay.includes("Nhà Hàng Tên Mới") && !nay.includes(cu), nay.slice(0, 200)); }
      await p.click("#sheet [data-close]"); const thay = async (cho0, s) => { const x = await chu(p, s); ok(`${w}: ${cho0} hiện tên mới, không còn tên cũ`, x.includes("Nhà Hàng Tên Mới") && !x.includes(cu), x.slice(0, 160)); };
      await p.click('.tab[data-screen="customers"]'); await p.click('[data-ctab="bought"]'); await thay("danh sách khách", "#customer-list"); ok(`${w}: số nợ của khách không đổi`, await chu(p, li("c1") + " .money") === tien, tien);
      await p.click('.tab[data-screen="order"]'); await p.click("#pick-customer"); await thay("ô chọn khách", "#picker-list"); await p.click('#picker-list [data-pick="c1"]'); await thay("đơn đang nhập", "#order-customer");
      await p.click('.tab[data-screen="report"]'); await p.click('[data-go="recon"]'); await p.waitForSelector("#rc-balance-body [data-rcust]"); await thay("đối chiếu công nợ", "#rc-balance-body");
      await hoSo(p, "c1"); await p.$eval("#sheet [data-slip]", b => b.click()); await p.waitForSelector("#slip-paper"); const ph = await chu(p, "#slip-paper"); ok(`${w}: phiếu và nội dung chuyển khoản của đơn cũ theo tên hiện tại`, /Nhà Hàng Tên Mới/.test(ph) && /HH86 NHA HANG TEN MOI/.test(ph) && !ph.includes(cu), ph.slice(0, 400));
      ok(`${w}: chỉ một lần ghi, chỉ cột tên; mã khách, đơn, nợ, khoản thu y nguyên`, p.dk.gui.length === 1 && Object.keys(p.dk.gui[0]).join() === "name" && goc(p, "c1").code === "KH-0001" && JSON.stringify([p.T.orders, p.T.receivable_balances, p.T.payments]) === no, p.dk.gui); ok(`${w} mọi chỗ: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    await thu(`trống ${w}`, async () => {
      const p = await mo(w, h); await sua(p, "a");
      for (const x of ["", "   ", "\u00a0 "]) { await p.fill(ten, x); const nhac = await p.isVisible("#cinfo-ten-error"); await p.fill("#cinfo-area", "Khu Khác"); await luu(p); ok(`${w} tên ${JSON.stringify(x)}: báo ngay ở ô, không đọc, không gửi, ô vẫn mở`, nhac && /không được để trống/.test(await chu(p, "#cinfo-ten-error")) && !p.dk.gui.length && !p.dk.doc && await p.isVisible("#cinfo") && await p.$eval(ten, e => e === document.activeElement)); }
      await p.fill(ten, "Q"); ok(`${w}: gõ chữ thì hết nhắc`, !await p.isVisible("#cinfo-ten-error")); await luu(p); ok(`${w}: có tên rồi thì lưu được`, p.dk.gui.length === 1 && goc(p, "a").name === "Q" && !await p.isVisible("#cinfo")); ok(`${w} trống: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    await thu(`trùng ${w}`, async () => {
      const p = await mo(w, h); await sua(p, "a"); await p.fill(ten, "tiem  do MẪU"); await p.$eval("#cinfo-save", b => { b.click(); b.click(); }); await cho(150); const x = await chu(p, "#cinfo-dup");
      ok(`${w} trùng tên (khác dấu, chữ hoa): nhắc đúng khách kèm mã, chưa gửi, kể cả bấm đúp`, /Tiệm Đỏ Mẫu · KH-0201/.test(x) && !/KH-0200/.test(x) && !p.dk.gui.length && !p.dk.doc && await p.isVisible("#cinfo"), x); ok(`${w}: nút đổi thành Vẫn lưu tên này`, /Vẫn lưu tên này/.test(await chu(p, "#cinfo-save")));
      await p.fill(ten, "<b>thử</b> mẫu"); ok(`${w}: sửa tên thì bỏ lời nhắc cũ, nút về Lưu`, !await p.isVisible("#cinfo-dup") && await chu(p, "#cinfo-save") === "Lưu"); await cho(700); await luu(p); ok(`${w}: tên khác cũng trùng thì hỏi lại từ đầu; thẻ HTML chỉ là chữ`, /<b>Thử<\/b> Mẫu · KH-0202/.test(await chu(p, "#cinfo-dup")) && !p.dk.gui.length);
      await cho(700); await luu(p); ok(`${w}: chủ xác nhận thì lưu đúng một lần`, p.dk.gui.length === 1 && goc(p, "a").name === "<b>thử</b> mẫu" && !await p.isVisible("#cinfo"), p.dk.gui);
      await p.click("#sheet [data-cinfo]"); await p.fill("#cinfo-note", "Khác"); await luu(p); ok(`${w}: tên đang trùng mà chỉ sửa ghi chú thì không hỏi`, p.dk.gui.length === 2 && JSON.stringify(p.dk.gui[1]) === '{"note":"Khác"}', p.dk.gui);
      await p.click("#sheet [data-cinfo]"); await p.fill(ten, "<B>Thử</B> mẫu"); await luu(p); ok(`${w}: chỉ đổi chữ hoa của chính mình mà vẫn trùng khách kia thì vẫn nhắc`, await p.isVisible("#cinfo-dup")); await p.click("#cinfo-cancel"); await p.click("#sheet [data-cinfo]"); ok(`${w}: Hủy rồi mở lại thì không còn lời nhắc`, !await p.isVisible("#cinfo-dup") && await chu(p, "#cinfo-save") === "Lưu"); ok(`${w} trùng: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    await thu(`nơi khác sửa ${w}`, async () => {
      const p = await mo(w, h); await sua(p, "a"); await p.fill(ten, "Tên Của Em"); goc(p, "a").name = "Tên Nơi Khác"; await luu(p); const e = await chu(p, "#cinfo-error");
      ok(`${w} nơi khác vừa sửa tên: không đè, nói tên mới, giữ chữ đang nhập`, !p.dk.gui.length && /Chưa lưu gì\. Tên khách \/ cơ sở vừa được sửa ở nơi khác, nay là: “Tên Nơi Khác”/.test(e) && await p.inputValue(ten) === "Tên Của Em", e);
      await luu(p); ok(`${w}: xem rồi bấm Lưu lần nữa thì ghi`, p.dk.gui.length === 1 && goc(p, "a").name === "Tên Của Em" && /Tên Của Em/.test(await chu(p, li("a")))); ok(`${w} nơi khác sửa: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    await thu(`lỗi ${w}`, async () => {
      const p = await mo(w, h); await sua(p, "a"); await p.fill(ten, "Tên Chưa Rõ"); p.dk.ma = 504; p.dk.ghiThat = true; await luu(p, 1200); const e = await chu(p, "#cinfo-error"); ok(`${w} 504: báo chưa rõ, giữ chữ, nút bấm lại được`, /Chưa rõ/i.test(e) && !/Chưa lưu được/.test(e) && await p.inputValue(ten) === "Tên Chưa Rõ" && !await p.isDisabled("#cinfo-save"), e);
      p.dk.ma = 0; await luu(p); ok(`${w} 504 mà thật ra đã ghi: bấm lại thì không ghi lần hai, tên mới hiện`, p.dk.gui.length === 1 && !await p.isVisible("#cinfo") && /Tên Chưa Rõ/.test(await chu(p, li("a"))) && /Tên Chưa Rõ/.test(await chu(p, "#sheet .sheet-head")), p.dk.gui);
      await p.click("#sheet [data-cinfo]"); await p.fill(ten, "Tên Thứ Hai"); p.dk.ma = 504; p.dk.ghiThat = false; await luu(p, 1200); p.dk.ma = 0; await luu(p); ok(`${w} 504 mà chưa ghi: bấm lại thì ghi`, p.dk.gui.length === 3 && goc(p, "a").name === "Tên Thứ Hai" && /Tên Thứ Hai/.test(await chu(p, li("a"))), p.dk.gui);
      await p.click("#sheet [data-cinfo]"); await p.fill(ten, "Tên Bị Từ Chối"); p.dk.ma = 400; await luu(p); ok(`${w} máy chủ từ chối: báo lý do, giữ chữ, tên cũ còn nguyên`, /Chưa lưu được: Bạn không được sửa/.test(await chu(p, "#cinfo-error")) && await p.inputValue(ten) === "Tên Bị Từ Chối" && /Tên Thứ Hai/.test(await chu(p, li("a")))); ok(`${w} lỗi: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    await thu(`bấm đúp ${w}`, async () => {
      const p = await mo(w, h); await sua(p, "a"); await p.fill(ten, "Tên Bấm Đúp"); p.dk.giu = true; await p.$eval("#cinfo-save", b => { b.click(); b.click(); }); await cho(200); await p.focus(ten); await p.keyboard.press("Enter"); await p.evaluate(() => document.getElementById("cinfo-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))); await cho(150);
      ok(`${w} bấm đúp, nhấn Enter lúc đang gửi: chỉ một lần ghi, nút khóa`, p.dk.gui.length === 1 && p.dk.doc === 1 && await p.isDisabled("#cinfo-save"), [p.dk.doc, p.dk.gui.length]); p.dk.tha(); await cho(300); ok(`${w} bấm đúp: có kết quả thì đóng ô, tên mới hiện`, !await p.isVisible("#cinfo") && /Tên Bấm Đúp/.test(await chu(p, li("a")))); ok(`${w} bấm đúp: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    // Kết quả về muộn: đã bấm Hủy, sang chỗ khác đang hiện tên khách đó. Chỗ đó cũng phải đổi tên, không mất chữ đang gõ.
    await thu(`về muộn ${w}`, async () => {
      const p = await mo(w, h), muon = async moi => { await p.click("#sheet [data-cinfo]"); await p.fill(ten, moi); p.dk.giu = true; await p.click("#cinfo-save"); await cho(200); await p.click("#cinfo-cancel"); }; await hoSo(p, "c1");
      await muon("Tên Muộn Một"); await p.click("#sheet [data-pay]"); await p.fill("#pay-amount", "123000"); p.dk.tha(); await cho(300); ok(`${w} về muộn lúc đang mở ô thu tiền: tên trên ô đổi, số đang gõ còn, thanh báo có tên mới`, /Tên Muộn Một/.test(await chu(p, "#pay-name")) && (await p.inputValue("#pay-amount")).replace(/\D/g, "") === "123000" && /Tên Muộn Một[\s\S]*Đã lưu thông tin khách/.test(await chu(p, "#late")), [await chu(p, "#pay-name"), await chu(p, "#late")]); await p.click("#pay-cancel");
      await muon("Tên Muộn Hai"); await p.$eval("#sheet [data-slip]", b => b.click()); await p.waitForSelector("#slip-paper"); p.dk.tha(); await cho(300); const ph = await chu(p, "#slip-paper"); ok(`${w} về muộn lúc đang xem phiếu: tên và nội dung chuyển khoản cùng đổi`, /Tên Muộn Hai/.test(ph) && /HH86 TEN MUON HAI/.test(ph) && !/Muộn Một|MUON MOT/.test(ph), ph.slice(0, 300)); await p.click("#slip [data-close-slip]");
      ok(`${w} thanh báo: lời cũ của khách này cũng theo tên mới`, !/Tên Muộn Một/.test(await chu(p, "#late")), await chu(p, "#late"));
      await muon("Tên Muộn Ba"); await p.click("#sheet [data-close]"); await p.click('.tab[data-screen="order"]'); await p.click("#pick-customer"); await p.click('#picker-list [data-pick="c1"]'); p.dk.tha(); await cho(300); ok(`${w} về muộn lúc đang nhập đơn cho khách đó: tên trên đơn đổi`, /Tên Muộn Ba/.test(await chu(p, "#order-customer")), await chu(p, "#order-customer")); ok(`${w} về muộn: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    });

    await thu(`rời phiên ${w}`, async () => { const p = await mo(w, h); await sua(p, "a"); await p.fill(ten, "Tên Lúc Thoát"); p.dk.giu = true; await p.click("#cinfo-save"); await cho(200); await p.evaluate(() => document.getElementById("logout").click()); await cho(100); p.dk.tha(); await cho(900);
      ok(`${w} đăng xuất lúc đang gửi: không hiện lại dữ liệu, không lỗi trang`, !p.loi.length && !/Tên Lúc Thoát|Quán Mẫu Cũ/.test(await p.innerText("body")), p.loi); await p.close(); });
  }

  await thu("quyền", async () => { for (const [role, co] of [["owner", true], ["sales", true], ["accountant", false], ["marketing", false]]) { const p = await mo(1440, 900, { role }); if (await p.isVisible('.tab[data-screen="customers"]')) { await hoSo(p, "a"); ok(`${role}: ${co ? "có" : "không có"} nút sửa tên`, await p.locator("#sheet [data-cinfo]").count() === (co ? 1 : 0)); if (role === "sales") { await p.click("#sheet [data-cinfo]"); await p.fill(ten, "Tên Bán Hàng Sửa"); await luu(p); ok("bán hàng: lưu được tên, như máy chủ đang cho", JSON.stringify(p.dk.gui) === '[{"name":"Tên Bán Hàng Sửa"}]' && !await p.isVisible("#cinfo"), p.dk.gui); } } else ok(`${role}: không có màn khách`, !co); await p.close(); } });
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Sửa tên khách: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
