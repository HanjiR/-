// Bài thử cho đợt sửa lỗi 27/12/2026 (Antigravity soát f484b34; docs/plan.md mục "10 lỗi Antigravity"). App THẬT, máy chủ giả, mọi tên và số là giả.
// Chạy: node scripts/thu_trinh_duyet_sua_loi_2712.cjs. Một mục: MUC=4. Thư mục app khác: HH86_APP; cổng: HH86_PORT; chụp ảnh: ANH=<thư mục>.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8871), CO = [[1440, 900], [390, 844]], MUC = (process.env.MUC || "").split(",").filter(Boolean), ANH = process.env.ANH || "";
let dat = 0, hong = 0;
const ok = (ten, dung, ct) => { if (dung) dat++; else { hong++; console.log("KHÔNG ĐẠT: " + ten + (ct === undefined ? "" : "  " + JSON.stringify(ct).slice(0, 600))); } };
const nghi = ms => new Promise(r => setTimeout(r, ms)), chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText).catch(() => "");
const loiSql = (message, code = "P0001", status = 400) => ({ status, json: { code, message, details: null, hint: null } });
const ma = i => "30000000-0000-0000-0000-0000000000" + String(i).padStart(2, "0");
const muc = [], them = (so, ten, f) => muc.push({ so: String(so), ten, f });
let browser;
const mo = (w, h, tuy) => M.mo(browser, PORT, w, h, tuy);
// Mở hồ sơ khách từ danh sách Khách đã mua.
const hoSo = async (pg, id) => { await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="bought"]'); await pg.click(`#customer-list li[data-id="${id}"]`); await pg.waitForSelector("#sheet:not([hidden]) .hist"); };
// Tải lại ngầm: giữ lần ghi "Khớp" của đối chiếu số dư, làm việc khác, rồi thả ra thì app đọc lại số mới (như khi máy khác vừa ghi).
const giuTai = tt => { let tha; tt.giu = new Promise(r => { tha = r; }); return () => { tt.giu = null; tha(); }; };

// ---------- Kho giả: đủ để màn Kho và nút Giao thẳng chạy ----------
const khoGia = x => { const K = Object.assign({ sp: [], chua: [], vay: [], ncc: [{ id: "n1", name: "Xưởng giả Một", is_active: true }], bd: {}, ghi: [] }, x);
  K.nut = async (ten, pt, than) => {
    if (!ten.startsWith("hh86_kho_")) return null;
    if (ten === "hh86_kho_xem") return { status: 200, json: { san_pham: K.sp, chua_bat: K.chua, don_cho: [], vay: K.vay, can_xem: [], ncc: K.ncc } };
    if (ten === "hh86_kho_ton") return { status: 200, json: K.sp.map(p => ({ sku: p.sku, ton: p.ton })) };
    if (ten === "hh86_kho_con_ban") return { status: 200, json: K.sp.map(p => ({ sku: p.sku, ton: p.ton, dat: 0, con_ban: p.ton })) };
    if (ten === "hh86_kho_don") return { status: 200, json: [] };
    if (ten === "hh86_kho_mo") { const p = K.sp.find(y => y.sku === than.p_sku), bd = K.bd[than.p_sku] || []; return { status: 200, json: { sku: p.sku, ton: p.ton, tong: bd.length, lo: K.lo || [], bien_dong: bd } }; }
    K.ghi.push({ ten, than });
    if (ten === "hh86_kho_bat") { const c = K.chua.find(y => y.sku === than.p_sku); K.chua = K.chua.filter(y => y !== c); K.sp.push(sp(c.sku, c.name, c.unit, 0)); return { status: 200, json: { op: than.p_op, repeat: false, ton: [], thieu: false } }; }
    return K.tuChoi || { status: 200, json: { op: than.p_op, repeat: false, ton: [], thieu: false } };
  };
  return K; };
const sp = (sku, name, unit, ton) => ({ sku, name, unit, ton, dat: 0, con_ban: ton, gia: 300000, ncc: null, started_on: M.ad(M.today, -20), dem_ngay: null });
const xong = pg => pg.waitForFunction(() => document.getElementById("kho-body").getAttribute("aria-busy") !== "true");
const vaoKho = async pg => { await pg.click('.tab[data-screen="kho"]'); await xong(pg); };

// ---------- 1. Tên gọi tắt ----------
them(1, "Tên gọi tắt", async (w, h) => {
  const tt = { cham: [], loi: null }, ghi = [], CARE = { bat: false, tu: null, so_cho: 0, phan_hoi: [], nhap: [], da_gui: [], nhap_xong: [], goi: [], so_goi_hom_nay: 0 };
  const pg = await mo(w, h, { truoc: T => T.customers.forEach(c => { c.lead_color = c.id === "c1" || c.id === "c2" ? "hot_a" : null; c.nickname = c.id === "c1" ? "Sóng" : null; }), nut: async (ten, pt, than, q) => {
    if (ten === "hh86_cham_khach") return { status: 200, json: CARE };
    if (ten !== "customers" || !q.get("id")) return null;
    const c = pg.T.customers.find(x => "eq." + x.id === q.get("id"));
    if (pt === "GET") return tt.docHong ? { status: 500, json: { code: "XX000", message: "giả" } } : { status: 200, json: { id: c.id, nickname: c.nickname, name: c.name, lead_color: c.lead_color, other_contact: null, area: null, note: null } };
    ghi.push(than); const lan = tt.cham.shift() || 0, lo = tt.loi; tt.loi = null;
    if (lo === 400) return loiSql("HH86_NICK_TRUNG", "23505", 409);
    Object.assign(c, than); const json = { id: c.id, nickname: c.nickname }; await nghi(lan); return lo ? { status: lo } : { status: 200, json };
  } });
  const o = "#cnick-input", luu = "#cnick-save", hien = () => chu(pg, "#sheet [data-ck-nick] b"), mang = () => pg.T.customers.find(c => c.id === "c1").nickname, moO = () => pg.click("#sheet [data-ck-nickedit]");
  await hoSo(pg, "c1"); await pg.waitForSelector("#sheet [data-ck-nick]");
  tt.cham = [500]; await moO(); await pg.fill(o, "Biển"); await pg.click(luu); await nghi(150);
  ok(`${w}: đang lưu thì ô tên khóa, nút Hủy vẫn bấm được`, await pg.isDisabled(o) && await pg.isDisabled(luu) && !await pg.isDisabled("#cnick-cancel"));
  await pg.waitForSelector("#cnick", { state: "hidden" }); ok(`${w}: lưu xong hiện tên mới`, await hien() === "Biển" && mang() === "Biển", await hien());
  // Máy khác vừa sửa.
  await moO(); await pg.fill(o, "Của máy này"); pg.T.customers.find(c => c.id === "c1").nickname = "Máy khác"; const g0 = ghi.length; await pg.click(luu); await nghi(400);
  const e = await chu(pg, "#cnick-error"); ok(`${w}: máy khác vừa sửa thì chưa ghi, báo tên cũ và tên mới, giữ chữ đang gõ`, ghi.length === g0 && mang() === "Máy khác" && /Biển/.test(e) && /Máy khác/.test(e) && await pg.inputValue(o) === "Của máy này" && !await pg.isDisabled(o), [ghi.length - g0, mang(), e]);
  if (ANH) await pg.screenshot({ path: `${ANH}/m1_${w}.png` });
  await pg.click(luu).catch(() => null); await nghi(400); ok(`${w}: đã xem rồi bấm Lưu lần nữa thì ghi`, mang() === "Của máy này" && await hien() === "Của máy này" && !await pg.isVisible("#cnick"), [mang(), await hien()]);
  // Từ chối: mở khóa, giữ chữ. Mất phản hồi: lưu lại không ghi thêm.
  await pg.click("#cnick-cancel").catch(() => null); await moO().catch(() => null); await pg.fill(o, "Trùng"); tt.loi = 400; await pg.click(luu); await nghi(400); ok(`${w}: máy chủ từ chối thì mở khóa ô, giữ chữ`, await pg.isVisible("#cnick-error") && !await pg.isDisabled(o) && await pg.inputValue(o) === "Trùng");
  await pg.fill(o, "Sau 504"); tt.loi = 504; await pg.click(luu); await nghi(500); const g1 = ghi.length; await pg.click(luu); await nghi(500);
  ok(`${w}: mất phản hồi mà máy chủ đã ghi, bấm lại thì xong, không ghi lần hai, không báo nhầm là nơi khác sửa`, ghi.length === g1 && !await pg.isVisible("#cnick") && await hien() === "Sau 504", [ghi.length - g1, await chu(pg, "#cnick-error"), await hien()]);
  if (!await pg.isVisible("#cnick")) await moO(); await pg.fill(o, "Mất hồi âm"); tt.loi = 504; await pg.click(luu); await nghi(500); await pg.fill(o, "Đổi ý"); await pg.click(luu); await nghi(500);
  ok(`${w}: chưa rõ rồi đổi sang tên khác thì ghi luôn tên mới, không báo nhầm là nơi khác sửa`, mang() === "Đổi ý" && !await pg.isVisible("#cnick"), [mang(), await chu(pg, "#cnick-error")]);
  tt.docHong = true; const g2 = ghi.length; if (!await pg.isVisible("#cnick")) await moO(); await pg.fill(o, "Đọc hỏng"); await pg.click(luu); await nghi(500);
  ok(`${w}: chưa đọc lại được thì nói rõ chưa lưu gì, không gửi`, ghi.length === g2 && /Chưa lưu gì/.test(await chu(pg, "#cnick-error")) && !await pg.isDisabled(o), [ghi.length - g2, await chu(pg, "#cnick-error")]); tt.docHong = false;
  await pg.click("#cnick-cancel").catch(() => null);
  // Phản hồi cũ về muộn sau lần lưu mới.
  tt.cham = [1500, 0]; await moO().catch(() => null); await pg.fill(o, "Lần cũ"); await pg.click(luu); await nghi(300); await pg.click("#cnick-cancel"); await moO(); await pg.fill(o, "Lần mới"); await pg.click(luu); await nghi(300); if (await pg.isVisible("#cnick")) await pg.click(luu);
  await pg.waitForSelector("#cnick", { state: "hidden" }); await nghi(2200); ok(`${w}: phản hồi cũ về muộn không đè tên mới`, await hien() === "Lần mới" && mang() === "Lần mới", [await hien(), mang()]);
  // Mở lại ô cho khách khác khi lần trước còn đang gửi: ô mới không bị khóa theo.
  tt.cham = [900]; await moO(); await pg.fill(o, "Chậm"); await pg.click(luu); await nghi(200); await pg.click("#cnick-cancel"); await pg.click("#sheet [data-close]"); await hoSo(pg, "c2"); await moO();
  ok(`${w}: mở ô cho khách khác thì gõ được ngay`, !await pg.isDisabled(o) && await pg.inputValue(o) === ""); await pg.fill(o, "Đang gõ"); await nghi(1100); ok(`${w}: kết quả của khách trước không đụng ô đang mở`, await pg.isVisible("#cnick") && await pg.inputValue(o) === "Đang gõ" && !await pg.isDisabled(luu));
  return pg;
});

// ---------- 2. Giao thẳng: đơn đã giao hoặc đã hủy ở máy khác ----------
for (const [viec, tenMay] of [["delivered", "đã giao"], ["cancelled", "đã hủy"]]) for (const luc of ["đang điền", "đang xem lại", "lúc gửi"]) them(2, `Giao thẳng, đơn ${tenMay} ở máy khác, ${luc}`, async (w, h) => {
  const tt = {}, K = khoGia({ sp: M.taoDuLieu().products.map(p => sp(p.sku, p.name, "kg", 50)) });
  const pg = await mo(w, h, { nut: async (ten, pt, than, q) => { if (ten === "balance_checks" && pt === "POST" && tt.giu) await tt.giu; return K.nut(ten, pt, than, q); } });
  await hoSo(pg, "c3"); await pg.waitForSelector("#sheet [data-odirect]"); const oid = await pg.getAttribute("#sheet [data-odirect]", "data-odirect"), o = pg.T.orders.find(x => x.id === oid);
  const doi = () => { Object.assign(o, viec === "delivered" ? { status: viec, delivered_at: new Date().toISOString(), delivered_by: M.U } : { status: viec, cancelled_at: new Date().toISOString(), cancelled_by: M.U, cancel_reason: "Giả", cancel_reason_code: "other", cancel_kind: "before_delivery" }); };
  let tha = () => null; if (luc !== "lúc gửi") { tha = giuTai(tt); await pg.click("#sheet [data-bok]"); }
  await pg.click(`[data-odirect="${oid}"]`); await pg.waitForSelector("[data-gt-line]");
  if (luc !== "đang điền") { await pg.click("#oform-save"); await pg.waitForSelector("[data-gt-review]"); await nghi(700); }
  doi(); if (luc === "lúc gửi") { K.tuChoi = loiSql("HH86_STOCK_ORDER"); await pg.click("#oform-save"); } else tha();
  await nghi(1500); const s = await chu(pg, "#sheet");
  ok(`${w} ${tenMay}, ${luc}: tấm đóng, không còn nút xác nhận`, !await pg.isVisible("#oform"), await chu(pg, "#oform"));
  ok(`${w} ${tenMay}, ${luc}: hồ sơ báo đơn số mấy, ${tenMay} ở máy khác, chưa ghi gì`, new RegExp(`Đơn #${o.order_no}.*${tenMay}.*máy khác`, "s").test(s) && /chưa ghi gì/.test(s), [await chu(pg, "#sheet .notice"), await chu(pg, "#late")]);
  ok(`${w} ${tenMay}, ${luc}: lời báo nằm trong tầm nhìn, không phải cuộn`, await pg.evaluate(() => { const e = document.querySelector("#sheet .notice"), b = e && e.getBoundingClientRect(); if (!b) return false; const x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!x && (e.contains(x) || x.contains(e)) && b.top >= 0 && b.bottom <= innerHeight; }), await chu(pg, "#sheet .notice"));
  if (ANH && luc === "đang điền") await pg.screenshot({ path: `${ANH}/m2_${viec}_${w}.png` });
  ok(`${w} ${tenMay}, ${luc}: chỉ gửi khi người dùng bấm xác nhận`, K.ghi.length === (luc === "lúc gửi" ? 1 : 0), K.ghi.length); return pg;
});

// ---------- 3. Khóa ô lúc đang gửi ----------
const TAM = {
  cinfo: { mo: async pg => { await hoSo(pg, "c1"); await pg.click("#sheet [data-cinfo]"); }, dien: { "#cinfo-area": "Khu giả", "#cinfo-note": "Ghi chú giả" }, luu: "#cinfo-save", huy: "#cinfo-cancel", loi: "#cinfo-error", bang: "customers" },
  cresp: { mo: async pg => { await hoSo(pg, "c1"); await pg.click("#sheet [data-talk]"); await pg.click('#cresp-kinds [data-kind="debt"]'); await pg.click('#cresp-channels [data-ch="zalo"]'); }, dien: { "#cresp-said": "Lời giả", "#cresp-next": "Bước giả" }, luu: "#cresp-save", huy: "#cresp-cancel", loi: "#cresp-error", bang: "contacts",
    sau: async (pg, w) => ok(`${w} cresp: lỗi xong vẫn chọn được kênh, loại, câu trả lời`, await pg.$eval('#cresp-channels [data-ch="zalo"]', b => b.classList.contains("active") && !b.disabled) && !await pg.isDisabled("#cresp-code")) },
  csched: { mo: async pg => { await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="lead"]'); await pg.locator("[data-lsched]").first().click(); }, dien: { "#csched-date": M.ad(M.today, 3), "#csched-next": "Bước giả" }, luu: "#csched-save", huy: "#csched-cancel", loi: "#csched-error", bang: "contacts" },
  "new-customer": { mo: async pg => { await pg.click('.tab[data-screen="order"]'); await pg.click("#order-customer"); await pg.click("#new-customer-open"); await pg.selectOption("#nc-group", "HST"); }, dien: { "#nc-name": "Zzz Khách Giả", "#nc-phone": "0988777666" }, luu: "#nc-save", huy: "#nc-cancel", loi: "#nc-error", bang: "customers" },
};
for (const [id, x] of Object.entries(TAM)) them(3, `Khóa ô ${id}`, async (w, h) => {
  const tt = {}; let n = 0;
  const pg = await mo(w, h, { truoc: T => { T.customers.push(Object.assign({}, T.customers[0], { id: "tn1", code: "KH-0901", name: "Mẫu Tiềm Năng", status: "prospect", phone: "0955000001" })); }, nut: async (ten, pt, than, q) => {
    if (ten === "customers" && pt === "GET" && q.get("id")) { const c = pg.T.customers.find(y => "eq." + y.id === q.get("id")); return { status: 200, json: { id: c.id, name: c.name, other_contact: c.other_contact || null, area: c.area || null, note: c.note || null } }; }
    if (ten !== x.bang || (pt !== "POST" && pt !== "PATCH")) return null; n++; await nghi(tt.cham || 0); return tt.kq || null; } });
  await x.mo(pg); for (const [s, v] of Object.entries(x.dien)) await pg.fill(s, v);
  const mo1 = () => pg.$$eval(`#${id} :is(input, select, textarea, button)`, es => es.filter(e => e.checkVisibility() && !e.disabled).map(e => e.id || e.innerText)), truoc = await mo1();
  tt.cham = 700; tt.kq = loiSql("HH86_NOT_ALLOWED", "42501", 403); await pg.click(x.luu); await nghi(300); const giua = await mo1();
  ok(`${w} ${id}: đang gửi thì mọi ô khóa, chỉ còn nút Hủy`, JSON.stringify(giua) === JSON.stringify([x.huy.slice(1)]), giua); if (ANH) await pg.screenshot({ path: `${ANH}/m3_${id}_${w}.png` });
  await pg.waitForSelector(x.loi + ":not([hidden])"); const giu = await Promise.all(Object.keys(x.dien).map(s => pg.inputValue(s)));
  ok(`${w} ${id}: lỗi thì mở lại đủ ô, giữ chữ`, JSON.stringify(await mo1()) === JSON.stringify(truoc) && JSON.stringify(giu) === JSON.stringify(Object.values(x.dien)), [await mo1(), truoc, giu]); if (x.sau) await x.sau(pg, w);
  // Hủy lúc đang gửi rồi mở lại: ô mới gõ được ngay, và kết quả cũ không khóa hay mở nhầm.
  await pg.click(x.luu); await nghi(200); await pg.click(x.huy); if (id !== "new-customer") { if (await pg.isVisible("#sheet")) await pg.click("#sheet [data-close]"); await x.mo(pg); } else { await pg.click("#new-customer-open"); }
  ok(`${w} ${id}: hủy rồi mở lại thì ô không còn khóa`, !await pg.isDisabled(Object.keys(x.dien)[0]) && !await pg.isDisabled(x.luu)); await nghi(900); ok(`${w} ${id}: ô mở lại vẫn gõ được khi kết quả cũ về`, !await pg.isDisabled(Object.keys(x.dien)[0]));
  return pg;
});

them(3, "Khóa thẻ khách trùng lúc đang thêm khách", async (w, h) => {
  const pg = await mo(w, h, { nut: async (ten, pt) => { if (ten !== "customers" || pt !== "POST") return null; await nghi(900); return loiSql("HH86_NOT_ALLOWED", "42501", 403); } }), k = pg.T.customers.find(c => c.id === "c1"), x = TAM["new-customer"];
  await x.mo(pg); await pg.fill("#nc-name", k.name); await pg.fill("#nc-phone", "0988777666"); await pg.waitForSelector("#nc-warning [data-pick]"); await pg.click("#nc-save"); await nghi(100); if (await pg.isDisabled("#nc-save") === false) await pg.click("#nc-save"); await nghi(150);
  await pg.locator("#nc-warning [data-pick]").first().click(); await nghi(100); ok(`${w}: đang thêm thì bấm thẻ khách trùng không đóng tấm`, await pg.isVisible("#new-customer")); if (!await pg.isVisible("#new-customer")) return pg;
  await pg.waitForSelector("#nc-error:not([hidden])"); await pg.locator("#nc-warning [data-pick]").first().click(); await nghi(200); ok(`${w}: lỗi xong thì chọn được khách trùng`, !await pg.isVisible("#new-customer")); return pg;
});

// ---------- 4. Máy chủ ghi xong mà trả 504, bấm lại không thành hai dòng ----------
// Như máy chủ thật: ba bảng này có khóa chính id, cho gửi id khi thêm; trùng id thì 23505. them504: đã ghi rồi mới trả 504.
const LAN = {
  "hẹn gọi": { bang: "contacts", mo: async pg => { await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="lead"]'); await pg.locator("[data-lsched]").first().click(); await pg.fill("#csched-date", M.ad(M.today, 3)); }, doi: pg => pg.fill("#csched-next", "Nội dung khác"), luu: "#csched-save", loi: "#csched-error", con: "#csched" },
  "phản hồi": { bang: "contacts", mo: async pg => { await hoSo(pg, "c1"); await pg.click("#sheet [data-talk]"); await pg.click('#cresp-kinds [data-kind="debt"]'); await pg.fill("#cresp-said", " Mai trả giả "); }, doi: pg => pg.fill("#cresp-said", "Nội dung khác"), luu: "#cresp-save", loi: "#cresp-error", con: "#cresp" },
  "đối chiếu số dư, khớp": { bang: "balance_checks", mo: pg => hoSo(pg, "c1"), luu: "#sheet [data-bok]", loi: "#sheet .bcheck .error" },
  "đối chiếu số dư, lệch": { bang: "balance_checks", mo: async pg => { await hoSo(pg, "c1"); await pg.click("#sheet [data-bbad]"); await pg.fill("#sheet .bcheck-note", "Lệch giả"); }, doi: pg => pg.fill("#sheet .bcheck-note", "Nội dung khác"), luu: "#sheet [data-bsave]", loi: "#sheet .bcheck .error", con: "#sheet .bcheck-note" },
  "đối chiếu tuần": { bang: "cash_checks", mo: async pg => { await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="recon"]'); await pg.waitForSelector("#rc-form"); await pg.fill("#rc-transfer", "0"); await pg.fill("#rc-cash", "0"); }, doi: pg => pg.fill("#rc-note", "Nội dung khác"), luu: "#rc-save", loi: "#rc-cash-body .error", con: "#rc-form" },
};
for (const [ten0, x] of Object.entries(LAN)) for (const kieu of ["y nguyên", "trễ", "sửa"]) if (kieu !== "sửa" || x.doi) them(4, `504 ${ten0}, ${kieu}`, async (w, h) => {
  const SO0 = Object.fromEntries(["pay", "deposit", "refund", "ship", "supplier"].flatMap(k => [[k + "_transfer_app", 0], [k + "_cash_app", 0]]));
  const tt = { mat: true }, gui = [], pg = await mo(w, h, { truoc: T => { T.cash_checks = []; T.customers.push(Object.assign({}, T.customers[0], { id: "tn1", code: "KH-0901", name: "Mẫu Tiềm Năng", status: "prospect", phone: "0955000001" })); }, nut: async (ten, pt, than, q) => {
    if (ten === "hh86_tien_tuan") return { status: 200, json: [Object.assign({ supplier_rows: [] }, Object.fromEntries(["pay", "deposit", "refund", "ship", "supplier"].flatMap(k => [[k + "_transfer", 0], [k + "_cash", 0]])))] };
    if (ten !== x.bang || (pt === "GET" && !q.get("id"))) return null; const B = pg.T[x.bang];
    if (pt === "GET") return { status: 200, json: B.filter(r => "eq." + r.id === q.get("id")) };
    if (pt !== "POST") return null; gui.push(than);
    const { so_goc, ...cot } = than; if (cot.id && B.some(r => r.id === cot.id)) return loiSql("duplicate key value violates unique constraint", "23505", 409);
    const no = so_goc ? pg.T.receivable_balances.filter(b => b.customer_id === than.customer_id).reduce((s, b) => s + b.total_outstanding, 0) : 0; if (so_goc && so_goc.no !== no) return loiSql("HH86_DU_LIEU_DA_DOI");
    const r = Object.assign({ id: "m" + gui.length, created_at: new Date().toISOString(), created_by: M.U }, x.bang === "contacts" ? { contacted_at: new Date().toISOString(), channel: "call", response_code: null, customer_said: null, next_step: null, call_back_on: null, promised_pay_on: null, outcome: null, lost_reason: null } : x.bang === "balance_checks" ? { balance_app: no, note: null } : Object.assign({ note: null }, SO0), cot);
    const mat = tt.mat; tt.mat = false; if (mat && kieu === "trễ") { setTimeout(() => { if (!B.some(y => y.id === r.id)) B.unshift(r); else tt.va = true; }, 2500); return { status: 504 }; }   // cổng hết giờ, dòng hiện ra SAU khi app đã tải lại
    B.unshift(r); return mat ? { status: 504 } : { status: 201, json: r };
  } });
  await x.mo(pg); const n0 = pg.T[x.bang].length, them1 = () => pg.T[x.bang].length - n0; await pg.click(x.luu); await pg.waitForSelector(x.loi, { timeout: 8000 }); await nghi(kieu === "trễ" ? 1200 : 700);
  await pg.waitForFunction(s => { const b = document.querySelector(s); return b && !b.disabled; }, x.luu, { timeout: 9000 }); ok(`${w} ${ten0}: lần đầu máy chủ đã ghi mà app chưa rõ`, them1() === (kieu === "trễ" ? 0 : 1), them1());
  if (kieu === "sửa") await x.doi(pg);
  await pg.click(x.luu); await nghi(kieu === "trễ" ? 2600 : 900);
  if (kieu !== "sửa") { ok(`${w} ${ten0}, ${kieu}: bấm lại không thành hai dòng`, them1() === 1, pg.T[x.bang].slice(0, them1())); ok(`${w} ${ten0}, ${kieu}: báo đã lưu, đóng ô`, (!x.con || x.con === "#rc-form" || !await pg.isVisible(x.con)) && !/Chưa rõ|Chưa ghi được/.test(await chu(pg, "main") + await chu(pg, "#sheet .bcheck")), [await chu(pg, x.loi), await chu(pg, "#late")]); }
  else { const e = await chu(pg, x.loi); ok(`${w} ${ten0}: đổi nội dung sau lần chưa rõ thì báo lần trước ĐÃ ghi, chưa ghi thêm`, them1() === 1 && /lần trước/i.test(e) && /đã ghi/i.test(e) && await pg.isVisible(x.con), [them1(), e]); if (ANH) await pg.screenshot({ path: `${ANH}/m4_${x.bang}_${w}.png` });
    await pg.click(x.luu); await nghi(900); ok(`${w} ${ten0}: bấm Lưu lần nữa thì ghi thêm dòng mới, dòng cũ còn nguyên`, them1() === 2 && JSON.stringify(pg.T[x.bang][0]).includes("Nội dung khác") && !JSON.stringify(pg.T[x.bang][1]).includes("Nội dung khác"), pg.T[x.bang].slice(0, them1())); }
  return pg;
});

// ---------- 5. Bật theo dõi kho xong quay lại hồ sơ ----------
for (const cach of ["ở màn Kho", "ở máy khác", "lúc hồ sơ đang đọc kho"]) them(5, `Nút Giao thẳng hiện sau khi bật kho ${cach}`, async (w, h) => {
  const tt = {}, SP = M.taoDuLieu().products, K = khoGia({ chua: SP.map(p => ({ sku: p.sku, name: p.name, unit: "kg" })) });
  const pg = await mo(w, h, { nut: async (ten, pt, than, q) => { if (ten === "balance_checks" && pt === "POST" && tt.giu) await tt.giu; const kq = await K.nut(ten, pt, than, q); if (ten === "hh86_kho_ton" && tt.cham) await nghi(tt.cham); return kq; } });
  await hoSo(pg, "c3"); await nghi(300); ok(`${w} ${cach}: chưa bật kho thì chưa có nút`, !await pg.$("#sheet [data-odirect]")); const bat = async () => { await pg.click('[data-kh-open="bat"]'); await xong(pg); await pg.selectOption("#kh-sku", sku); await pg.check("#kh-none"); await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-kh-notice]"); };
  const o = pg.T.orders.find(x => x.customer_id === "c3" && x.status === "confirmed"), sku = pg.T.order_lines.find(l => l.order_id === o.id).sku;
  if (cach === "ở màn Kho") { if (w < 1200) await pg.click("#sheet [data-close]"); await vaoKho(pg); await bat(); await hoSo(pg, "c3"); }
  if (cach === "ở máy khác") { const tha = giuTai(tt); await pg.click("#sheet [data-bok]"); await K.nut("hh86_kho_bat", "POST", { p_sku: sku, p_op: "x" }); tha(); }   // app tải lại số mới mà hồ sơ vẫn mở
  if (cach === "lúc hồ sơ đang đọc kho") { tt.cham = 2500; await pg.click("#sheet [data-close]"); await hoSo(pg, "c3"); await pg.click("#sheet [data-close]"); await vaoKho(pg); await bat(); tt.cham = 0; await hoSo(pg, "c3"); await nghi(1500); }
  await nghi(1200); ok(`${w} ${cach}: quay lại hồ sơ thì có nút Giao thẳng`, !!await pg.$(`#sheet [data-odirect="${o.id}"]`), K.sp.map(p => p.sku)); return pg;
});

// ---------- 6. Dòng "Chuyển vay thành mua" không ghi 0 kg ----------
them(6, "Chuyển vay thành mua không ghi 0 kg", async (w, h) => {
  const bd = [{ op: ma(1), kind: "borrow_buy", qty: 0, sau: 5, bo_duoc: true, doi_voi: "Bên giả" }, { op: ma(2), kind: "count", qty: 0, sau: 5, counted: 5, book: 5 }, { op: ma(3), kind: "borrow_in", qty: 5, sau: 5, bo_duoc: true, doi_voi: "Bên giả" }]
    .map(x => Object.assign({ moved_on: M.today, created_at: new Date().toISOString(), created_by: M.U, reason: null, counted: null, book: null, la_bo: false, da_bo: false, order_no: null }, x));
  const K = khoGia({ sp: [sp("SP01", "Chả giả", "kg", 5)], bd: { SP01: bd } }), pg = await mo(w, h, { nut: K.nut }); await vaoKho(pg); await pg.click('[data-kh-sel="SP01"]'); await pg.waitForSelector("[data-kh-moves]"); await xong(pg);
  const d = await chu(pg, `[data-kh-move="${ma(1)}"]`); ok(`${w}: dòng Chuyển vay thành mua ghi "Tồn không đổi", không ghi 0 kg`, /Tồn không đổi/i.test(d) && !/(^|\s)[+−]?0 kg/.test(d), d);
  ok(`${w}: các dòng khác giữ như cũ`, /\+5 kg/.test(await chu(pg, `[data-kh-move="${ma(3)}"]`)) && /Đếm được 5 kg/.test(await chu(pg, `[data-kh-move="${ma(2)}"]`))); if (ANH) await pg.screenshot({ path: `${ANH}/m6_${w}.png` });
  await pg.click(`[data-kh-void="${ma(1)}"]`); await pg.fill("#kh-note", "Giả"); await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-kh-notice]"); const b = await chu(pg, "[data-kh-notice]");
  ok(`${w}: câu báo bỏ dòng không ghi 0 kg, nói tồn không đổi`, /vay thành mua/i.test(b) && /tồn không đổi/i.test(b) && !/\b0 kg/.test(b), b); return pg;
});

// ---------- 7. Nút Chuyển loại ----------
them(7, "Nút Chuyển loại", async (w, h) => {
  for (const [ten, dv, sang] of [["một sản phẩm", ["kg"], false], ["hai sản phẩm khác đơn vị", ["kg", "piece"], false], ["hai sản phẩm cùng đơn vị", ["kg", "kg"], true], ["ba sản phẩm, hai cùng đơn vị", ["piece", "kg", "piece"], true]]) {
    const K = khoGia({ sp: dv.map((u, i) => sp("SP0" + (i + 1), "Hàng giả " + (i + 1), u, 5)) }), pg = await mo(w, h, { nut: K.nut }); await vaoKho(pg);
    ok(`${w} ${ten}: nút Chuyển loại ${sang ? "sáng" : "mờ"}`, await pg.isDisabled('[data-kh-open="chuyen"]') === !sang); if (dv.length !== 3) { ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); continue; }
    await pg.click('[data-kh-open="chuyen"]'); ok(`${w} ${ten}: chỉ liệt kê sản phẩm có loại cùng đơn vị để chuyển`, JSON.stringify(await pg.$$eval("#kh-sku option", es => es.map(e => e.value))) === JSON.stringify(["", "SP01", "SP03"])); return pg; }
});

// ---------- 8. Chuyển vay thành mua khi chưa có nhà cung cấp ----------
them(8, "Chưa có nhà cung cấp", async (w, h) => {
  const vay = [{ lot_id: ma(5), sku: "SP01", party: "Bên giả", con_no: 5, received_on: M.today }];
  for (const [ten, ncc] of [["chưa có ai", []], ["chỉ còn nơi đã ẩn", [{ id: "n9", name: "Xưởng ẩn", is_active: false }]]]) {
    const K = khoGia({ sp: [sp("SP01", "Chả giả", "kg", 5)], vay, ncc }), pg = await mo(w, h, { nut: async (t, pt, than) => t === "hh86_ncc_no" || t === "hh86_ncc_xem" ? { status: 200, json: [] } : K.nut(t, pt, than) }); await vaoKho(pg); await pg.click('[data-kh-loanact="mua"]');
    const f = await chu(pg, '[data-kh-form="mua"]'); ok(`${w} ${ten}: nhắc chưa có nhà cung cấp, có nút sang màn Nhà cung cấp`, /Chưa có nhà cung cấp/i.test(f) && await pg.$('[data-kh-form="mua"] [data-go="ncc"]') !== null, f); if (ANH) await pg.screenshot({ path: `${ANH}/m8_${w}.png` });
    if (await pg.$('[data-kh-form="mua"] [data-go="ncc"]')) { const b = await pg.locator('[data-kh-form="mua"] [data-go="ncc"]').boundingBox(); ok(`${w} ${ten}: nút đủ cao để bấm`, b.height >= 44, b); await pg.click('[data-kh-form="mua"] [data-go="ncc"]'); ok(`${w} ${ten}: bấm thì sang màn Nhà cung cấp`, await pg.isVisible("#screen-ncc") && !await pg.isVisible("#screen-kho")); }
    ok(`${w} ${ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); }
  const K = khoGia({ sp: [sp("SP01", "Chả giả", "kg", 5)], vay }), pg = await mo(w, h, { nut: K.nut }); await vaoKho(pg); await pg.click('[data-kh-loanact="mua"]'); ok(`${w}: có nhà cung cấp thì như cũ, không nhắc`, !/Chưa có nhà cung cấp/i.test(await chu(pg, '[data-kh-form="mua"]')) && await pg.locator("#kh-ncc option").count() === 2); return pg;
});

// ---------- 9. Thanh dưới, 10. Bề rộng màn Kho ----------
them(9, "Thanh dưới không đè chữ", async (w, h) => {
  const K = khoGia({ sp: [sp("SP01", "Chả giả", "kg", 5)] }), pg = await mo(w, h, { nut: K.nut });
  // Chữ của từng máy rộng hẹp khác nhau (phông hệ thống), nên thử cả phông rất rộng: máy của người soát có chữ "Khách hàng" rộng hơn một phần năm màn.
  for (const phong of ["", "DejaVu Sans"]) for (const rong of w > 1000 ? [w] : [430, 412, 390, 375, 360, 320]) { await pg.setViewportSize({ width: rong, height: h }); await pg.evaluate(p => document.querySelectorAll(".tab").forEach(e => { e.style.fontFamily = p ? `"${p}"` : ""; }), phong); await nghi(80);
    // Khoảng trống thật giữa hai chữ cạnh nhau, đo bằng khung chữ; dưới 6px thì mắt thấy hai chữ dính vào nhau.
    const k = await pg.evaluate(() => { const es = [...document.querySelectorAll(".tabbar .tab")].filter(e => e.checkVisibility()), r = es.map(e => { const n = e.querySelector("[data-i18n]") || e, g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(), o = e.getBoundingClientRect(); return { chu: n.innerText.trim(), l: b.left, r: b.right, ol: o.left, or: o.right, c: b.height, cao: o.height, t: b.top, bt: b.bottom }; });
      return { ho: r.slice(1).map((x, i) => Math.round((x.l - r[i].r) * 10) / 10), tran: r.filter(x => x.l < x.ol - 0.5 || x.r > x.or + 0.5).map(x => x.chu), dong: r.map(x => Math.round(x.c)), n: r.length, thap: r.filter(x => x.cao < 44).length, hep: Math.min(...r.map(x => x.or - x.ol)), ngang: document.documentElement.scrollWidth > innerWidth }; });
    ok(`${rong} ${phong || "phông hệ thống"}: năm mục, chữ nằm trong mục, cách nhau từ 6px, một dòng`, k.n === 5 && !k.tran.length && (w > 1000 || k.ho.every(x => x >= 6)) && new Set(k.dong).size === 1 && !k.thap && !k.ngang && k.hep >= 44, k);
    if (ANH) await pg.screenshot({ path: `${ANH}/m9_${rong}${phong ? "_rong" : ""}.png` }); }
  return pg;
});
them(10, "Màn Kho rộng tối đa 860 px", async (w, h) => {
  const K = khoGia({ sp: [sp("SP01", "Chả giả", "kg", 5), sp("SP02", "Nem giả", "kg", 9)] }), pg = await mo(w, h, { nut: K.nut }); await vaoKho(pg);
  for (const rong of w > 1000 ? [1200, 1440, 1920] : [390]) { await pg.setViewportSize({ width: rong, height: h }); const b = await pg.locator("#screen-kho").boundingBox(); ok(`${rong}: màn Kho rộng ${rong > 1000 ? "860 px như các màn phụ" : "hết màn"}`, rong > 1000 ? Math.round(b.width) === 860 : b.width >= 360 && b.width <= 390, b);
    if (ANH) await pg.screenshot({ path: `${ANH}/m10_${rong}.png` }); }
  return pg;
});

// ---------- 11. Đơn khách trả lại hết hàng: không tính vào số đơn, vẫn tìm và mở được ----------
them(11, "Đơn trả lại hết hàng", async (w, h) => {
  let het, phan, ngay; const pg = await mo(w, h, { truoc: T => {
    // Ngày riêng, chỉ có hai đơn: một đơn trả hết (HH86 chịu cước), một đơn trả một phần.
    ngay = M.ad(M.today, -1); T.orders.forEach(o => { if (o.delivery_on === ngay) o.delivery_on = M.ad(M.today, -2); });
    [het, phan] = T.orders.filter(o => o.status === "delivered").slice(0, 2); [het, phan].forEach(o => { o.delivery_on = ngay; });
    Object.assign(het, { shipping_payer: "hh86", shipping_cost: 40000 }); T.order_adjustments = [];
    const tra = (o, l, q) => T.order_adjustments.push({ id: "dc" + T.order_adjustments.length, order_line_id: l.id, kind: "return", sku: l.sku, unit_price: l.unit_price, qty_change: -q, goods_change: -q * l.unit_price, surcharge_change: 0,
      status: "approved", created_at: ngay + "T06:00:00Z", decided_at: ngay + "T06:00:00Z", created_by: M.U, decided_by: M.U, note: null });
    T.order_lines.filter(l => l.order_id === het.id).forEach(l => tra(het, l, l.qty_ordered)); tra(phan, T.order_lines.find(l => l.order_id === phan.id), 1);
  } });
  const chon = async (k, d) => { await pg.click('.tab[data-screen="report"]'); await pg.click(`[data-period="${k}"]`); if (d) for (let i = 0; i < d; i++) await pg.click("#report-prev"); };
  await chon("day", 1); const the = await chu(pg, "#report-body .stat"), ds = await chu(pg, "#rep-orders-list");
  ok(`${w}: thẻ đầu chỉ đếm 1 đơn đã giao, ghi rõ 1 đơn trả lại hết`, /(^|\D)1 đơn đã giao/.test(the) && /Không tính 1 đơn khách trả lại hết hàng/.test(the), the);
  const dau = await chu(pg, "#rep-orders-list .rdo-head"); ok(`${w}: dòng ngày cũng 1 đơn, ghi rõ 1 đơn trả hết`, (w > 1000 ? await pg.$eval("#rep-orders-list button.rdo-head .rdo-cols, #rep-orders-list .rdo-head .rdo-cols", e => e.children[1].textContent) === "1" : /· 1 đơn ·/.test(dau)) && /1 đơn trả hết/.test(dau), dau);
  ok(`${w}: danh sách vẫn có cả hai đơn, đơn trả hết có nhãn`, ds.includes("#" + het.order_no) && ds.includes("#" + phan.order_no) && await pg.locator("[data-rdo-returnedall]").count() === 1, ds);
  ok(`${w}: cước của đơn trả hết vẫn tính`, /40\.000/.test(await chu(pg, "#report-body")));
  ok(`${w}: khối lãi ghi rõ gồm cả đơn trả hết`, /Gồm cả 1 đơn khách trả lại hết/.test(await chu(pg, "#report-pprofit")), await chu(pg, "#report-pprofit"));
  ok(`${w}: không tràn ngang`, await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#rep-orders-list .rdo-cols > span")].every(e => e.scrollWidth <= e.clientWidth + 1)));
  if (ANH) await pg.locator("#rep-orders").screenshot({ path: `${ANH}/m11_ds_${w}.png` }), await pg.screenshot({ path: `${ANH}/m11_${w}.png` });
  await pg.click(`[data-rorder="${het.id}"]`); await pg.waitForSelector("#slip:not([hidden])"); ok(`${w}: bấm đơn trả hết vẫn mở phiếu`, true); await pg.click("#slip [data-close-slip]");
  await chon("month"); await pg.fill("#rep-dfilter", "#" + het.order_no); await nghi(200); ok(`${w}: tìm theo số đơn vẫn ra`, await pg.locator(`[data-rorder="${het.id}"]`).count() === 1);
  // Ngày chỉ có đơn trả hết: không được báo "chưa có đơn nào được giao".
  pg.T.orders.find(o => o.id === phan.id).delivery_on = M.ad(M.today, -2); await pg.reload(); await pg.waitForSelector('.tab[data-screen="report"]'); await chon("day", 1);
  const mot = await chu(pg, "#report-body"); ok(`${w}: ngày chỉ có đơn trả hết: 0 đơn, vẫn thấy đơn và cước, không báo trống`, /(^|\D)0 đơn đã giao/.test(mot) && mot.includes("#" + het.order_no) && /40\.000/.test(mot) && !/chưa có đơn nào/.test(mot), mot.slice(0, 400));
  return pg;
});

// ========== Đợt nối tiếp (Antigravity soát 59e8932): bài 12 đến 18 là mục 1 đến 7 của đợt đó ==========
// ---------- 12. Chuyển loại: đổi nguồn sang đơn vị khác ----------
them(12, "Chuyển loại, đổi nguồn khác đơn vị", async (w, h) => {
  const K = khoGia({ sp: [sp("SP01", "Chả giả", "kg", 5), sp("SP02", "Nem giả", "kg", 9), sp("SP03", "Hộp giả một", "piece", 6), sp("SP04", "Hộp giả hai", "piece", 7), sp("SP05", "Mực giả", "kg", 8)] }), pg = await mo(w, h, { nut: K.nut });
  await vaoKho(pg); await pg.click('[data-kh-open="chuyen"]'); const gt = s => pg.$eval(s, e => e.value);
  await pg.selectOption("#kh-sku", "SP01"); await pg.selectOption("#kh-to", "SP02"); await pg.selectOption("#kh-sku", "SP05"); ok(`${w}: đổi nguồn cùng đơn vị thì giữ đích`, await gt("#kh-to") === "SP02", await gt("#kh-to"));
  await pg.selectOption("#kh-sku", "SP03"); ok(`${w}: đổi nguồn sang hàng tính miếng thì ô đích trống`, await gt("#kh-to") === "");
  await pg.fill("#kh-qty", "2"); await pg.click("[data-kh-save]"); await nghi(300); const e = await chu(pg, "[data-kh-error]");
  ok(`${w}: đích trống thì không gửi máy chủ, báo tại chỗ`, K.ghi.length === 0 && /Chọn sản phẩm chuyển sang/.test(e), [K.ghi, e]); if (ANH) await pg.screenshot({ path: `${ANH}/m12_${w}.png` });
  if (!await pg.locator("#kh-to").count()) return pg;
  ok(`${w}: giữ số lượng đã gõ`, await gt("#kh-qty") === "2"); await pg.selectOption("#kh-to", "SP04"); await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-kh-notice]");
  ok(`${w}: chọn đích cùng đơn vị thì ghi đúng`, K.ghi.length === 1 && K.ghi[0].than.p_from === "SP03" && K.ghi[0].than.p_to === "SP04" && K.ghi[0].than.p_qty === 2, K.ghi); return pg;
});
// ---------- 13. Kiểm đếm: xóa trắng ô có tồn vừa đổi ----------
them(13, "Kiểm đếm, xóa trắng ô có tồn vừa đổi", async (w, h) => {
  const K = khoGia({ sp: [sp("SP01", "Chả giả", "kg", 5), sp("SP02", "Nem giả", "kg", 9), sp("SP03", "Mực giả", "kg", 4)] }), pg = await mo(w, h, { nut: K.nut }); await vaoKho(pg);
  await pg.click('[data-kh-open="dem"]'); await xong(pg); const o = x => `[data-kh-dem="${x}"]`, khung = () => pg.locator("[data-kh-moved]").count(), khoaLuu = () => pg.isDisabled("[data-kh-save]"), dang = () => pg.evaluate(() => document.activeElement.dataset.khDem);
  await pg.fill(o("SP01"), "4"); await pg.fill(o("SP02"), "8,5"); await pg.fill(o("SP03"), "3"); [[0, 7], [2, 6]].forEach(([i, n]) => { K.sp[i].ton = K.sp[i].con_ban = n; }); K.tuChoi = loiSql("HH86_STOCK_CHANGED");
  await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-kh-moved]"); K.tuChoi = null; const g0 = K.ghi.length;
  ok(`${w}: máy khác đổi tồn hai món thì hiện khung, khóa Lưu`, /Chả giả/.test(await chu(pg, "[data-kh-moved]")) && /Mực giả/.test(await chu(pg, "[data-kh-moved]")) && await khoaLuu());
  await pg.fill(o("SP02"), "8,6"); await pg.click(o("SP01")); await pg.keyboard.press("End"); await pg.keyboard.press("Backspace"); await nghi(100); const k1 = await chu(pg, "[data-kh-moved]");
  ok(`${w}: xóa trắng một món thì khung chỉ còn món kia, Lưu còn khóa, con trỏ vẫn ở ô đó`, !/Chả giả/.test(k1) && /Mực giả/.test(k1) && await khoaLuu() && await dang() === "SP01", k1);
  await pg.click(o("SP03")); await pg.keyboard.press("End"); await pg.keyboard.press("Backspace"); await nghi(100);
  ok(`${w}: xóa trắng nốt thì ẩn khung, mở Lưu`, await khung() === 0 && !await khoaLuu()); ok(`${w}: giữ con trỏ và chữ đã gõ ở món còn lại`, await dang() === "SP03" && await pg.inputValue(o("SP02")) === "8,6");
  if (ANH) await pg.screenshot({ path: `${ANH}/m13_${w}.png` }); if (await khoaLuu()) return pg;
  await pg.keyboard.type("6"); await nghi(80); ok(`${w}: gõ lại thì so với tồn đang hiện, không khóa`, await khung() === 0 && !await khoaLuu()); await pg.keyboard.press("Backspace");
  await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-kh-notice]"); const r = K.ghi.slice(g0); ok(`${w}: lưu đúng một món còn lại`, r.length === 1 && JSON.stringify(r[0].than.p_rows) === JSON.stringify([{ sku: "SP02", counted: 8.6, seen: 9 }]), r); return pg;
});
// ---------- 14. Phần Chăm khách: máy chủ trả thiếu mảng ----------
them(14, "Chăm khách trả thiếu mảng", async (w, h) => {
  const du = () => ({ bat: false, tu: null, so_cho: 0, phan_hoi: [], nhap: [], da_gui: [], nhap_xong: [], goi: [], so_goi_hom_nay: 0 }), caiDat = async pg => { await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="settings"]'); await nghi(200); };
  for (const thieu of ["nhap_xong", "da_gui", "goi"]) for (const sau of [false, true]) {
    let hong = !sau, lan = 0; const pg = await mo(w, h, { truoc: T => T.customers.forEach(c => { c.lead_color = null; c.nickname = null; }), nut: async (ten, pt) => { if (ten === "payments" && pt === "PATCH") { pg.T.payments.find(x => x.id === "pcho").status = "confirmed"; return { status: 200, json: { id: "pcho" } }; } if (ten !== "hh86_cham_khach") return null; lan++; const x = du(); if (hong) x[thieu] = lan % 2 ? null : undefined; return { status: 200, json: x }; } });
    await nghi(300); if (sau) { hong = true; await caiDat(pg); ok(`${w} ${thieu}: lần đọc đầu đủ thì Cài đặt hiện như thường`, await pg.isVisible("[data-ck-switch]")); const n0 = lan;
      await pg.click('.tab[data-screen="today"]'); await pg.locator("#today-approve [data-approve]").first().click(); for (let i = 0; i < 80 && lan === n0; i++) await nghi(50); ok(`${w} ${thieu}: có lần đọc sau`, lan > n0); await nghi(200); }
    const nhan = `${w} thiếu ${thieu}${sau ? " ở lần đọc sau" : ""}`;
    if (await pg.isVisible("#sheet")) await pg.keyboard.press("Escape"); await hoSo(pg, "c1").catch(() => null); ok(`${nhan}: mở hồ sơ khách được`, await pg.isVisible("#sheet .hist")); if (await pg.isVisible("#sheet [data-close]")) await pg.click("#sheet [data-close]");
    await caiDat(pg); const c = await chu(pg, "#set-care"); ok(`${nhan}: Cài đặt mở được, báo chưa đọc được phần này`, await pg.isVisible("#screen-settings") && /Chưa đọc|không đọc|chưa tải/i.test(c), c); ok(`${nhan}: không lỗi trang`, !pg.loi.length, pg.loi);
    if (ANH && thieu === "goi" && !sau) await pg.screenshot({ path: `${ANH}/m14_${w}.png` }); await pg.close(); }
  return mo(w, h);
});
// ---------- 15. Duyệt ở Hôm nay: khóa tới khi tải lại xong ----------
them(15, "Duyệt, khóa tới khi tải lại xong", async (w, h) => {
  let pgCuoi; for (const hong of [false, true]) {
    const tt = {}, ghi = []; let pg; pg = await mo(w, h, { truoc: T => { const p = T.payments.find(x => x.id === "pcho"); T.payments.push(Object.assign({}, p, { id: "pcho2", customer_id: "c9", amount: 2000000 })); }, nut: async (ten, pt, than, q) => {
      if (ten === "payments" && pt === "PATCH") { const id = q.get("id").slice(3); ghi.push(id); pg.T.payments.find(x => x.id === id).status = than.status; tt.cho = true; return { status: 200, json: { id } }; }
      if (tt.cho && pt === "GET" && ten === "customers") { if (tt.giu) await tt.giu; if (hong && !tt.het) return { status: 500, json: { code: "XX000", message: "giả" } }; } return null; } });
    const tha = giuTai(tt), nut = "#today-approve [data-approve], #today-approve [data-reject]", khoa = async () => { const a = await pg.$$eval(nut, es => es.map(e => e.disabled)); return a.length > 0 && a.every(Boolean); }, ten = `${w}${hong ? " tải lại hỏng" : ""}`;
    ok(`${ten}: có hai khoản chờ duyệt, nút đang mở`, await pg.locator("#today-approve [data-approve]").count() >= 2 && !await khoa());
    await pg.locator("#today-approve li", { hasText: "1.000.000" }).locator("[data-approve]").click(); for (let i = 0; i < 40 && !ghi.length; i++) await nghi(25); await nghi(150);
    ok(`${ten}: đang tải lại thì nút duyệt còn khóa`, await khoa()); await pg.click('.tab[data-screen="customers"]'); await pg.click('.tab[data-screen="today"]'); await nghi(100);
    ok(`${ten}: đổi màn rồi về Hôm nay vẫn khóa`, await khoa()); await pg.evaluate(s => document.querySelectorAll(s).forEach(b => b.click()), nut); await nghi(150); ok(`${ten}: bấm nữa cũng chỉ một lệnh ghi`, ghi.length === 1, ghi);
    tha(); await nghi(700); const b = await pg.$$eval(nut, es => es.map(e => e.disabled)); ok(`${ten}: xong thì mở khóa`, b.length > 0 && b.every(x => !x), b);
    if (hong) ok(`${ten}: có báo chưa tải được số mới`, await pg.isVisible("#data-error")); else { ok(`${ten}: mục vừa duyệt đã mất, còn khoản kia`, !/1\.000\.000/.test(await chu(pg, "#today-approve .tasks")) && /2\.000\.000/.test(await chu(pg, "#today-approve .tasks"))); ok(`${ten}: có lời báo đã duyệt`, /1\.000\.000/.test(await chu(pg, "#today-approve .notice") + await chu(pg, "#late")));
      await pg.locator("#today-approve li", { hasText: "2.000.000" }).locator("[data-approve]").click(); await nghi(700); ok(`${ten}: duyệt tiếp khoản kia được`, ghi.join() === "pcho,pcho2", ghi); }
    if (pgCuoi) { ok(`${w}: không lỗi trang`, !pgCuoi.loi.length, pgCuoi.loi); await pgCuoi.close(); } pgCuoi = pg; }
  return pgCuoi;
});
// ---------- 16. Gửi hai lần trong cùng một nhịp ----------
them(16, "Gửi hai lần trong cùng một nhịp", async (w, h) => {
  for (const ten of ["csched", "cresp", "new-customer"]) { const x = TAM[ten], ghi = []; let loi = null;
    const pg = await mo(w, h, { truoc: T => { T.customers.push(Object.assign({}, T.customers[0], { id: "tn1", code: "KH-0901", name: "Mẫu Tiềm Năng", status: "prospect", phone: "0955000001" })); }, nut: async (b, pt, than) => { if (b !== x.bang || pt !== "POST") return null; ghi.push(than); await nghi(200); if (loi) { return loiSql("HH86_NOT_ALLOWED", "42501", 403); }
      if (b !== "customers") return null; const c = Object.assign({ id: "moi" + ghi.length, area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null }, than); pg.T.customers.push(c); return { status: 201, json: c }; } });
    const gui = () => pg.evaluate(s => { const f = document.querySelector(s).closest("form"); f.requestSubmit(); f.requestSubmit(); f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }, x.luu);
    await x.mo(pg); for (const [o, v] of Object.entries(x.dien)) await pg.fill(o, v); loi = 1; await gui(); await pg.waitForSelector(x.loi + ":not([hidden])"); await nghi(300); ok(`${w} ${ten}: lần bị từ chối cũng chỉ một lệnh ghi`, ghi.length === 1, ghi.length);
    ghi.length = 0; loi = null; await gui(); await nghi(900); ok(`${w} ${ten}: gửi ba lần cùng nhịp chỉ ra một lệnh ghi`, ghi.length === 1, ghi.length); ok(`${w} ${ten}: lưu xong đóng tấm, không lỗi trang`, !await pg.isVisible(x.luu) && !pg.loi.length, pg.loi); await pg.close(); }
  return mo(w, h);
});
// ---------- 17, 18. Bố cục 390 px ----------
const PHONG = ["", "DejaVu Sans"], doPhong = (pg, p) => pg.evaluate(f => { document.body.style.fontFamily = f ? `"${f}"` : ""; }, p), chiPhi = async pg => { await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="monthly"]'); await pg.waitForSelector("#monthly-body .period-nav"); await nghi(300); };
them(17, "Ô chọn loại chi phí không bị cắt chữ", async (w, h) => {
  const pg = await mo(w, h, { truoc: T => { T.expense_categories = [{ id: 1, name: "Điện nước, thuê mặt bằng", is_salary: false, note_required: false, is_active: true, sort_order: 1 }]; } }); await chiPhi(pg);
  for (const p of PHONG) for (const rong of w > 1000 ? [1200, 1440, 1920] : [430, 390, 360, 320]) { await pg.setViewportSize({ width: rong, height: h }); await doPhong(pg, p); await nghi(80);
    // Bề rộng cần để hiện đủ chữ: một ô chọn cùng kiểu, để rộng tự nhiên, chỉ có đúng dòng chữ đó.
    const k = await pg.evaluate(() => { const o = document.getElementById("mx-cat"), can = [...o.options].map(x => { const c = o.cloneNode(false); c.removeAttribute("id"); c.append(x.cloneNode(true)); c.style.cssText = "width:auto;position:absolute;visibility:hidden"; o.parentNode.append(c); const r = c.offsetWidth; c.remove(); return r; }), a = document.getElementById("mx-amount");
      return { co: o.offsetWidth, can, tien: a.offsetWidth, ngang: document.documentElement.scrollWidth > innerWidth }; });
    ok(`${rong} ${p || "phông hệ thống"}: ô chọn đủ chỗ cho cả chữ gợi ý và tên loại dài`, k.can.every(x => x <= k.co) && k.tien >= 120 && !k.ngang, k); }
  await doPhong(pg, ""); await pg.setViewportSize({ width: w, height: h }); if (ANH) await pg.locator("#mx-general").screenshot({ path: `${ANH}/m17_${w}.png` }); return pg;
});
them(18, "Nút Kỳ trước, Kỳ sau nằm một dòng", async (w, h) => {
  const pg = await mo(w, h); const man = { "Đối chiếu tuần": ["#screen-recon", async () => { await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="recon"]'); }], "Chi phí tháng": ["#monthly-body", () => chiPhi(pg)], "Báo cáo tuần": ["#screen-report", async () => { await pg.click('.tab[data-screen="report"]'); await pg.click('[data-period="week"]'); }] };
  for (const [ten, [goc, vao]] of Object.entries(man)) { await pg.setViewportSize({ width: w, height: h }); await vao(); await nghi(300);
    for (const p of PHONG) for (const rong of w > 1000 ? [1200, 1440] : [430, 390, 360, 320]) { await pg.setViewportSize({ width: rong, height: h }); await doPhong(pg, p); await nghi(80);
      const k = await pg.$eval(goc + " .period-nav", e => { const r = [...e.children].map(x => { const g = document.createRange(); g.selectNodeContents(x); const b = g.getBoundingClientRect(); return { chu: x.innerText, dong: new Set([...g.getClientRects()].map(y => Math.round(y.top))).size, l: b.left, r: b.right }; }); return { r, de: r.slice(1).some((x, i) => x.l < r[i].r + 4), tran: r[0].l < 0 || r[2].r > innerWidth || document.documentElement.scrollWidth > innerWidth }; });
      ok(`${ten} ${rong} ${p || "phông hệ thống"}: mũi tên và chữ cùng một dòng, không đè nhau`, k.r[0].dong === 1 && k.r[2].dong === 1 && !k.de && !k.tran, k);
      if (ANH && !p && (rong === 390 || rong === 1440)) await pg.screenshot({ path: `${ANH}/m18_${goc.slice(1)}_${rong}.png` }); } await doPhong(pg, ""); }
  return pg;
});

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); browser = await chromium.launch();
  for (const x of muc.filter(y => !MUC.length || MUC.includes(y.so))) for (const [w, h] of CO) {
    const d0 = dat, h0 = hong; let pg; try { pg = await x.f(w, h); ok(`${x.so} ${w} ${x.ten}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close(); } catch (e) { ok(`${x.so} ${w} ${x.ten}: chạy hết bài`, false, String(e.message)); browser.contexts().forEach(c => c.close().catch(() => null)); }
    if (process.env.KE) console.log(`  mục ${x.so} ${w} ${x.ten}: ${dat - d0} đạt, ${hong - h0} trượt`);
  }
  await browser.close(); may.close(); console.log(`${dat} đạt, ${hong} không đạt`); process.exit(hong ? 1 : 0);
})();
