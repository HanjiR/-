// Thử một lần ghi xong ĐÚNG LÚC app đang tải lại số liệu (Antigravity 910b12d mục 1) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Lượt tải đã đọc bảng khách, bảng liên hệ rồi mới tới lần ghi: gán số vừa tải là đè lại số cũ. App phải đọc lại rồi mới gán.
//   Bốn chỗ: tích màu, thông tin khách, liên hệ có hẹn trả, khách mới. Thêm: 504 thì nút màu khóa tới khi đọc lại xong; phản hồi về sau lượt tải thì không thêm hai lần.
// Chạy: node scripts/thu_trinh_duyet_ghi_giua_luot_tai.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8836), CO = [[1440, 900], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const cho = ms => new Promise(z => setTimeout(z, ms));
function duLieu(T) {
  T.receivable_balances.length = 0;
  ["moi", "a", "b", "no"].forEach((id, i) => T.customers.push({ id, code: "KH-060" + i, name: "Mẫu Khách " + id, group_code: "HST", owner_id: M.U, status: "active", phone: "09770000" + (10 + i), other_contact: null, area: null, note: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null }));
  T.customers.forEach(c => { c.lead_color = null; });
  T.receivable_balances.push({ id: "rno", order_id: null, customer_id: "no", source_kind: "opening", arisen_on: M.ad(M.today, -20), due_on: M.ad(M.today, 9), goods_due: 650000, surcharge_due: 0, total_outstanding: 650000, goods_paid: 0, surcharge_paid: 0, voided_at: null });
}
// Ngày Việt Nam ngay lúc điền, như app. M.today chốt lúc bài bắt đầu: chạy vắt qua 0 giờ thì thành hôm qua, app từ chối đúng vì hẹn trả đã qua ngày (30/12/2026).
const homNay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
// Sát 0 giờ thì chờ sang ngày: ghi hẹn hôm trước mà xem hôm sau thì "Cần thu hôm nay" đúng là không còn khách đó (chỉ tính hẹn đúng hôm nay, chủ duyệt 24/12/2026).
const quaNuaDem = async () => { const con = 86400e3 - (Date.now() + 7 * 3600e3) % 86400e3; if (con < 60e3) await cho(con + 500); };
const chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText);
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  // giu.bat: lượt tải tới bảng giá vốn (đọc sau cùng, khi bảng khách và liên hệ đã đọc xong) thì dừng tới khi giu.mo(). Khách "moi" tích màu luôn trả 504, để có lượt tải lại.
  const mo = async (w, h) => { const giu = { bat: false, dung: 0, luot: 0, mo: () => { giu.bat = false; giu.tha.splice(0).forEach(f => f()); }, tha: [], ghi: [], chamLh: 0 }; let pg = null;
    pg = await M.mo(browser, PORT, w, h, { truoc: duLieu, nut: async (b, pt, than, q) => {
      if (b === "product_costs" && pt === "GET") { giu.luot++; if (giu.bat) { giu.dung++; await new Promise(z => giu.tha.push(z)); } return null; }
      if (b === "customers" && pt === "POST") { giu.ghi.push(than); const c = Object.assign({ id: "kmoi", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null, other_contact: null, note: null, lead_color: null }, than); pg.T.customers.push(c); return { status: 201, json: c }; }
      if (b !== "customers" || !q.get("id")) return null;
      const c = pg.T.customers.find(y => "eq." + y.id === q.get("id")); if (pt === "PATCH" && giu.hongTt && !("lead_color" in than)) { giu.hongTt = false; giu.ghi.push(than); return { status: 504, json: {} }; }
      if (pt === "PATCH") { giu.ghi.push(Object.assign({ id: c.id }, than)); Object.assign(c, than); if (c.id === "moi") return { status: 504, json: {} }; }
      return { status: 200, json: { id: c.id, name: c.name, other_contact: c.other_contact, area: c.area, note: c.note, lead_color: c.lead_color } };
    }, sau: async (b, pt) => { if (b === "contacts" && pt === "POST" && giu.chamLh) await cho(giu.chamLh); return null; } });
    pg.giu = giu; await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="lead"]'); return pg; };
  const li = id => `li[data-id="${id}"]`, bat = (pg, id) => pg.$$eval(`${li(id)} [data-color][aria-pressed="true"]`, xs => xs.map(x => x.dataset.color).join());
  // Bắt đầu một lượt tải lại và dừng nó ở giữa.
  const dungGiua = async pg => { pg.giu.bat = true; pg.giu.dung = 0; await pg.click(`${li("moi")} [data-color="hot_b"]`); for (let i = 0; i < 60 && !pg.giu.dung; i++) await cho(50); if (!pg.giu.dung) throw new Error("lượt tải không tới chỗ dừng"); };
  const tha = async pg => { pg.giu.mo(); await cho(900); };

  for (const [w, h] of CO) {
    await thu(`màu ${w}`, async () => { const p = await mo(w, h); await dungGiua(p); await p.click(`${li("a")} [data-color="hot_a"]`); await cho(250); const giua = await bat(p, "a"); await tha(p);
      ok(`${w} tích màu xong giữa lượt tải: màu còn nguyên`, giua === "hot_a" && await bat(p, "a") === "hot_a" && p.T.customers.find(c => c.id === "a").lead_color === "hot_a", [giua, await bat(p, "a")]);
      const n = p.giu.ghi.length; await p.click(`${li("a")} [data-color="hot_a"]`); await cho(300); ok(`${w}: bấm lại thì đúng là bỏ tích`, p.giu.ghi.length === n + 1 && p.giu.ghi[n].lead_color === null, p.giu.ghi.slice(n)); ok(`${w} màu: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    await thu(`thông tin ${w}`, async () => { const p = await mo(w, h); await dungGiua(p); await p.click(`${li("b")} :is(.nm, .card-top)`); await p.click("#sheet [data-cinfo]"); await p.fill("#cinfo-area", "Khu Mẫu Nam"); await p.fill("#cinfo-ten", "Tên Mẫu Vừa Đổi"); await p.fill("#cinfo-note", "Ghi chú mới"); await p.click("#cinfo-save"); await cho(400); await tha(p);
      ok(`${w} lưu thông tin khách giữa lượt tải: khu vực, ghi chú còn nguyên`, /Khu Mẫu Nam[\s\S]*Ghi chú mới/.test(await chu(p, "#sheet .cinfo").catch(() => "")) && /Khu Mẫu Nam/.test(await chu(p, li("b"))), await chu(p, li("b"))); ok(`${w} đổi tên giữa lượt tải: tên mới còn nguyên`, /Tên Mẫu Vừa Đổi/.test(await chu(p, li("b"))) && /Tên Mẫu Vừa Đổi/.test(await chu(p, "#sheet .sheet-head")), await chu(p, li("b"))); ok(`${w} thông tin: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    // Lần lưu trước trả 504 rồi máy chủ mới ghi xong, SAU khi lượt tải lại đã đọc bảng khách. Bấm Lưu lần nữa: app đọc thấy đã lưu, không gửi nữa; lượt tải về sau không được đè số cũ.
    await thu(`đã lưu từ lần trước ${w}`, async () => { const p = await mo(w, h); await p.click(`${li("b")} :is(.nm, .card-top)`); await p.click("#sheet [data-cinfo]"); await p.fill("#cinfo-area", "Khu Mẫu Đông"); await p.fill("#cinfo-note", "Ghi chú muộn"); p.giu.hongTt = true; p.giu.bat = true; p.giu.dung = 0; await p.click("#cinfo-save"); for (let i = 0; i < 60 && !p.giu.dung; i++) await cho(50);
      ok(`${w} lần đầu 504: ô còn mở, báo chưa rõ`, p.giu.dung === 1 && /Chưa rõ/.test(await chu(p, "#cinfo-error"))); Object.assign(p.T.customers.find(c => c.id === "b"), { area: "Khu Mẫu Đông", note: "Ghi chú muộn" }); const n = p.giu.ghi.length; await p.click("#cinfo-save"); await cho(400); const giua = await chu(p, li("b")); await tha(p);
      ok(`${w} lần trước đã lưu: không gửi lần nữa, số mới còn nguyên sau khi tải xong`, p.giu.ghi.length === n && /Khu Mẫu Đông/.test(giua) && /Khu Mẫu Đông/.test(await chu(p, li("b"))) && /Khu Mẫu Đông[\s\S]*Ghi chú muộn/.test(await chu(p, "#sheet .cinfo").catch(() => "")), [giua, await chu(p, li("b"))]); ok(`${w} lần trước đã lưu: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    await thu(`hẹn trả ${w}`, async () => { await quaNuaDem(); const p = await mo(w, h); await p.click('.tab[data-screen="today"]'); const o = () => chu(p, '[data-kpi="collect"]'), t0 = await o(); await p.click('.tab[data-screen="customers"]'); await dungGiua(p); await p.click('[data-ctab="bought"]'); await p.click(`${li("no")} :is(.nm, .card-top)`); await p.click("#sheet [data-talk]"); await p.click(`#cresp-kinds [data-kind="debt"]`);
      await p.selectOption("#cresp-code", { index: 1 }); await p.fill("#cresp-said", "Hôm nay chị trả"); await p.fill("#cresp-promise", homNay()); await p.click("#cresp-save"); await cho(500); await tha(p); ok(`${w} ghi hẹn trả giữa lượt tải: Lịch sử trao đổi còn dòng vừa ghi`, (await chu(p, "#sheet .contact-list")).split("Hôm nay chị trả").length === 2, await chu(p, "#sheet .contact-list")); await p.click("#sheet [data-close]"); await p.click('.tab[data-screen="today"]');
      ok(`${w} ghi hẹn trả giữa lượt tải: Cần thu hôm nay có khách đó`, /(^|\s)0\s*đ/.test(t0) && /650\.000/.test(await o()), [t0, await o()]); ok(`${w} hẹn trả: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    await thu(`khách mới ${w}`, async () => { const p = await mo(w, h); await dungGiua(p); await p.click('.tab[data-screen="order"]'); await p.click("#pick-customer"); await p.click("#new-customer-open"); await p.fill("#nc-name", "Tiệm Giả Lập Xanh"); await p.fill("#nc-phone", "0988111222"); await p.selectOption("#nc-group", { index: 1 }); await p.click("#nc-save"); await cho(400); await tha(p);
      const don = await chu(p, "#screen-order"); await p.click('.tab[data-screen="customers"]'); await p.fill("#search", "Giả Lập Xanh"); await cho(200); ok(`${w} thêm khách giữa lượt tải: khách còn trong danh sách, đơn đang nhập vẫn là khách đó`, await p.locator(li("kmoi")).count() === 1 && /Tiệm Giả Lập Xanh/.test(don), don.slice(0, 200)); ok(`${w} khách mới: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    await thu(`khóa màu ${w}`, async () => { const p = await mo(w, h); await dungGiua(p); const n = p.giu.ghi.length; ok(`${w} 504: báo chưa rõ ngay, không đợi tải lại`, /Chưa rõ/.test(await chu(p, "#customer-notice")));
      await p.click(`${li("moi")} [data-color="hot_a"]`, { force: true }).catch(() => {}); await cho(250); ok(`${w} 504: nút màu của khách đó khóa tới khi đọc lại xong`, p.giu.ghi.length === n && await p.locator(`${li("moi")} .lead-colors.busy`).count() === 1, p.giu.ghi.slice(n)); await tha(p);
      ok(`${w} 504: đọc lại xong thì mở khóa, hiện đúng màu trên máy chủ, còn lời báo`, await p.locator(".lead-colors.busy").count() === 0 && await bat(p, "moi") === "hot_b" && /Chưa rõ/.test(await chu(p, "#customer-notice") + await chu(p, "#late"))); ok(`${w} 504: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
    await thu(`phản hồi về sau ${w}`, async () => { const p = await mo(w, h); await p.click('[data-ctab="bought"]'); await p.click(`${li("no")} :is(.nm, .card-top)`); await p.click("#sheet [data-talk]"); await p.click(`#cresp-kinds [data-kind="debt"]`); await p.fill("#cresp-said", "Ghi một lần"); await p.selectOption("#cresp-code", { index: 1 }); p.giu.chamLh = 2500; await p.click("#cresp-save"); await cho(200); await p.click("#cresp-cancel"); await p.click("#sheet [data-close]"); await p.click('[data-ctab="lead"]');
      await p.click(`${li("moi")} [data-color="hot_b"]`); await cho(3600); await p.click('[data-ctab="bought"]'); await p.click(`${li("no")} :is(.nm, .card-top)`); const s = await chu(p, "#sheet .contact-list"); ok(`${w}: lượt tải đã thấy dòng liên hệ, phản hồi về sau thì không hiện hai lần`, s.split("Ghi một lần").length === 2, s); ok(`${w} phản hồi về sau: không lỗi trang`, !p.loi.length, p.loi); await p.close(); });
  }
  await thu("số lượt đọc", async () => { const p = await mo(1440, 900), n0 = p.giu.luot; await p.click(`${li("moi")} [data-color="hot_b"]`); await cho(1500); const n1 = p.giu.luot; ok("không có lần ghi xen vào thì chỉ tải một lượt", n1 - n0 === 1, [n0, n1]);
    await dungGiua(p); await p.click(`${li("a")} [data-color="hot_a"]`); await cho(250); const n2 = p.giu.luot; await tha(p); ok("có một lần ghi xen vào thì đọc lại đúng một lượt", p.giu.luot - n2 === 1, [n2, p.giu.luot]); await p.close(); });
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Ghi giữa lượt tải: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
