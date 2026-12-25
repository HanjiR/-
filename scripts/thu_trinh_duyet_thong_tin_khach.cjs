// Thử link Facebook, khu vực, ghi chú của khách (chủ yêu cầu 24/12/2026) bằng máy chủ giả, dữ liệu giả, ở 1440×900, 1280×800, 390×844.
//   Chỉ địa chỉ https của facebook.com, fb.com, m.me mới thành nút; chữ khác hiện nguyên dạng chữ. Chủ, bán hàng sửa được; kế toán chỉ xem.
//   Chỉ gửi ô đã đổi. Nơi khác vừa sửa thì báo, không đè. Lỗi thì giữ nguyên chữ đang nhập.
// Chạy: node scripts/thu_trinh_duyet_thong_tin_khach.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8832), CO = [[1440, 900], [1280, 800], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const FB = "https://www.facebook.com/vi.du.gia", GHI = "Đang lấy hàng nơi khác, giá mẫu\nBước tiếp: gửi mẫu\nTrang khác: https://fb.com/vi.du.khac, đã xem\n<b>thử</b>";
const DUNG = [FB, "https://facebook.com/x", "https://m.facebook.com/x?id=1&a=2", "https://fb.com/x", "https://m.me/x", "HTTPS://WWW.FACEBOOK.COM/X"];
const SAI = ["http://facebook.com/x", "javascript:alert(1)", "https://facebook.com.vidu.test/x", "https://xfacebook.com/x", "https://facebook.com@vidu.test/x", "https://a:b@facebook.com/x", "https://vidu.test/?u=https://facebook.com/x",
  "https://facebook.com:8443/x", "https://facebook.com/x và chữ", "Zalo mẫu 09", "data:text/html,x", "\"><img src=x onerror=alert(1)>", "https://vidu.test\\@facebook.com/x"];
const khach = (id, i, x) => Object.assign({ id, code: "KH-02" + String(i).padStart(2, "0"), name: "Mẫu Khách " + id, group_code: "HST", owner_id: M.U, status: "active", phone: "09330000" + (10 + i), other_contact: null, area: null, note: null, delivery_place: null,
  manual_cycle_days: null, pay_days: null, surcharge_bp: null }, x);
function duLieu(T) {
  T.customers.push(khach("a", 0, { other_contact: FB, area: "Khu Mẫu Đông", note: GHI }), khach("b", 1), khach("k", 2, { phone: null, other_contact: "https://m.me/vi.du" }));
  DUNG.forEach((u, i) => T.customers.push(khach("d" + i, 10 + i, { other_contact: u })));
  SAI.forEach((u, i) => T.customers.push(khach("s" + i, 30 + i, { other_contact: u })));
  Object.assign(T.customers.find(c => c.id === "c1"), { other_contact: FB, area: "Khu Mẫu Tây", note: "Ghi chú mẫu" });
}
const chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText);
const tran = pg => pg.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll("#screen-customers *, #sheet:not([hidden]) *, #cinfo:not([hidden]) *")].filter(e => e.offsetParent && !e.closest(".chips") && e.getBoundingClientRect().right > w + 1).map(e => e.className || e.tagName).slice(0, 5); });

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  // Máy giả: đọc lại một khách và sửa khách như máy chủ thật. tuy.nut trả kết quả riêng thì dùng kết quả đó.
  const mo = async (w, h, tuy = {}) => { const gui = []; let pg = null;
    pg = await M.mo(browser, PORT, w, h, Object.assign({ truoc: duLieu }, tuy, { nut: async (b, pt, than, q) => {
      const x = tuy.nut ? await tuy.nut(b, pt, than, q, pg) : null; if (pt === "PATCH") gui.push({ b, than, q: q.toString() }); if (x) return x;
      if (b !== "customers" || !q.get("id")) return null;
      const c = pg.T.customers.find(y => "eq." + y.id === q.get("id")); if (pt === "PATCH") Object.assign(c, than);
      return { status: 200, json: { id: c.id, name: c.name, other_contact: c.other_contact, area: c.area, note: c.note } };
    } }));
    pg.gui = gui; await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="lead"]'); return pg; };
  const hoSo = (pg, id) => pg.click(`li[data-id="${id}"] :is(.nm, .card-top)`), sua = async (pg, id) => { await hoSo(pg, id); await pg.click("#sheet [data-cinfo]"); };
  const luu = async (pg, ms = 300) => { await pg.click("#cinfo-save"); await pg.waitForTimeout(ms); };

  for (const [w, h] of CO) await thu(`xem ${w}`, async () => {
    const pg = await mo(w, h), nut = 'li[data-id="a"] a.fb-btn', the = await chu(pg, 'li[data-id="a"]');
    ok(`${w} thẻ: nút Facebook đúng địa chỉ, tab mới, không gửi kèm trang đang xem`, await pg.getAttribute(nut, "href") === FB && await pg.getAttribute(nut, "target") === "_blank" && /noopener/.test(await pg.getAttribute(nut, "rel")) && /noreferrer/.test(await pg.getAttribute(nut, "rel")) && await pg.getAttribute(nut, "referrerpolicy") === "no-referrer");
    ok(`${w} thẻ: có khu vực và ghi chú, không hiện nguyên đường link Facebook của khách`, /Khu Mẫu Đông/.test(the) && /Đang lấy hàng nơi khác/.test(the) && !the.includes(FB), the);
    ok(`${w} thẻ: ghi chú gọn một dòng`, (await pg.locator('li[data-id="a"] .lead-note').boundingBox()).height < 24);
    ok(`${w} thẻ: không có link, khu vực, ghi chú thì không hiện gì thêm`, await pg.locator('li[data-id="b"] :is(.fb-btn, .lead-note)').count() === 0 && !/null|undefined|N\/A/.test(await chu(pg, 'li[data-id="b"]')));
    ok(`${w} thẻ: khách không có số vẫn có nút Facebook`, await pg.isVisible('li[data-id="k"] .fb-btn')); ok(`${w} danh sách: không tràn ngang`, !(await tran(pg)).length, await tran(pg));
    if (w === 390) { const a = await pg.locator('li[data-id="a"] .lead-tel').boundingBox(), b = await pg.locator(nut).boundingBox(); ok(`${w} thẻ: nút Facebook cạnh số điện thoại, đủ cao để bấm`, Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 14 && b.height >= 32, [a, b]); }
    await pg.$eval(nut, a => { a.addEventListener("click", e => e.preventDefault()); a.click(); }); ok(`${w} thẻ: bấm Facebook không mở hồ sơ`, !await pg.isVisible("#sheet"));
    for (let i = 0; i < DUNG.length; i++) ok(`${w} thành nút: ${DUNG[i]}`, await pg.locator(`li[data-id="d${i}"] a.fb-btn`).count() === 1);
    for (let i = 0; i < SAI.length; i++) ok(`${w} không thành nút: ${SAI[i]}`, await pg.locator(`li[data-id="s${i}"] a:not(.lead-tel):not(.btn-call)`).count() === 0);
    await hoSo(pg, "a"); const n = await chu(pg, "#sheet .cinfo-note"); ok(`${w} hồ sơ: ghi chú đủ chữ, đủ dòng, thẻ HTML chỉ là chữ`, /Bước tiếp: gửi mẫu\n/.test(n) && n.includes("<b>thử</b>") && await pg.locator("#sheet .cinfo-note b").count() === 0, n);
    ok(`${w} hồ sơ: link Facebook trong ghi chú cũng là nút, giữ chữ đứng sau`, await pg.getAttribute("#sheet .cinfo-note a", "href") === "https://fb.com/vi.du.khac" && /, đã xem/.test(n), n); ok(`${w} hồ sơ: có nút Facebook, khu vực`, await pg.getAttribute("#sheet .card-sub .fb-btn", "href") === FB && /Khu Mẫu Đông/.test(await chu(pg, "#sheet .cinfo")));
    { const m = w === 390 ? 32 : 26, do1 = await pg.$eval("#sheet .cinfo-note a", e => [e.offsetHeight, getComputedStyle(e).minHeight, innerWidth, document.querySelector("#sheet").hidden]);   // trượt thì in số đo
      ok(`${w} hồ sơ: nút Facebook trong ghi chú đủ cao để bấm`, do1[0] >= m, do1); }
    ok(`${w} hồ sơ: không tràn ngang`, !(await tran(pg)).length, await tran(pg)); await pg.click("#sheet [data-close]");
    await hoSo(pg, "s10"); ok(`${w} hồ sơ: chữ không phải link hiện nguyên dạng chữ`, (await chu(pg, "#sheet .cinfo")).includes(SAI[10]) && await pg.locator("#sheet .cinfo a").count() === 0); await pg.click("#sheet [data-close]");
    await pg.click('[data-ctab="bought"]'); await pg.click('li[data-id="c1"]'); ok(`${w} khách đã mua: hồ sơ cũng có nút Facebook, khu vực, ghi chú`, await pg.isVisible("#sheet .card-sub .fb-btn") && /Khu Mẫu Tây[\s\S]*Ghi chú mẫu/.test(await chu(pg, "#sheet .cinfo")));
    ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });

  for (const [w, h] of [CO[0], CO[2]]) await thu(`sửa ${w}`, async () => {
    const pg = await mo(w, h); await sua(pg, "b"); ok(`${w} ô sửa: không tràn`, !(await tran(pg)).length, await tran(pg));
    await pg.fill("#cinfo-other", "Zalo mẫu"); ok(`${w}: gõ chữ không phải link thì nói trước là không bấm được`, await pg.isVisible("#cinfo-hint")); await pg.fill("#cinfo-other", "www.facebook.com/vi.du.b"); ok(`${w}: thiếu https thì không báo sai`, !await pg.isVisible("#cinfo-hint"));
    await pg.fill("#cinfo-note", "Dòng một\nDòng hai"); await luu(pg);
    ok(`${w}: chỉ gửi ô đã đổi, đúng khách, thêm giúp https`, pg.gui.length === 1 && JSON.stringify(pg.gui[0].than) === JSON.stringify({ other_contact: "https://www.facebook.com/vi.du.b", note: "Dòng một\nDòng hai" }) && /id=eq\.b\b/.test(pg.gui[0].q), pg.gui);
    ok(`${w}: lưu xong báo trong hồ sơ, hồ sơ và danh sách có ngay`, /Đã lưu thông tin khách/.test(await chu(pg, "#sheet .notice")) && await pg.isVisible("#sheet .card-sub .fb-btn") && /Dòng một\nDòng hai/.test(await chu(pg, "#sheet .cinfo-note")) && await pg.locator('li[data-id="b"] .fb-btn').count() === 1);
    await pg.click("#sheet [data-cinfo]"); await luu(pg); ok(`${w}: không đổi gì mà bấm Lưu thì không gửi gì`, pg.gui.length === 1 && !await pg.isVisible("#cinfo"));
    await pg.click("#sheet [data-cinfo]"); await pg.fill("#cinfo-note", ""); await luu(pg); ok(`${w}: xóa trắng ô thì lưu là trống`, pg.gui.length === 2 && JSON.stringify(pg.gui[1].than) === '{"note":null}' && await pg.locator("#sheet .cinfo-note").count() === 0, pg.gui[1]);
    // Nơi khác vừa sửa ghi chú trong lúc đang mở ô.
    await pg.click("#sheet [data-cinfo]"); await pg.fill("#cinfo-note", "Của em"); pg.T.customers.find(c => c.id === "b").note = "Nơi khác ghi"; await luu(pg); const e1 = await chu(pg, "#cinfo-error");
    ok(`${w}: nơi khác vừa sửa thì không đè, báo nội dung mới, giữ chữ đang nhập`, pg.gui.length === 2 && /Chưa lưu gì/.test(e1) && /Nơi khác ghi/.test(e1) && await pg.inputValue("#cinfo-note") === "Của em", [pg.gui.length, e1]);
    await luu(pg); ok(`${w}: đã xem rồi bấm Lưu lần nữa thì ghi`, pg.gui.length === 3 && pg.T.customers.find(c => c.id === "b").note === "Của em" && !await pg.isVisible("#cinfo")); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();

    let hong = "";
    const p2 = await mo(w, h, { nut: async (b, pt, than, q, p) => { if (b !== "customers") return null; if (pt === "GET" && q.get("id") && hong === "doc") return { status: 500, json: { code: "XX000", message: "lỗi giả" } };
      if (pt === "PATCH" && hong === "tuchoi") return { status: 400, json: { code: "P0001", message: "HH86_FIELD_NOT_ALLOWED" } }; if (pt === "PATCH" && hong === "chuaro") { Object.assign(p.T.customers.find(y => "eq." + y.id === q.get("id")), than); return { status: 504, json: {} }; }
      if (pt === "PATCH" && hong === "cham") await new Promise(z => setTimeout(z, 700)); return null; } });
    await sua(p2, "b"); await p2.fill("#cinfo-note", "Chữ dài đang nhập"); hong = "doc"; await luu(p2, 600); ok(`${w}: đọc lại không được thì nói rõ chưa lưu, giữ chữ, không gửi lần ghi`, /Chưa lưu gì/.test(await chu(p2, "#cinfo-error")) && !p2.gui.length && await p2.inputValue("#cinfo-note") === "Chữ dài đang nhập");
    hong = "tuchoi"; await luu(p2, 600); ok(`${w}: máy chủ từ chối thì báo lý do, giữ chữ`, /Chưa lưu được: Bạn không được sửa thông tin này/.test(await chu(p2, "#cinfo-error")) && await p2.inputValue("#cinfo-note") === "Chữ dài đang nhập", await chu(p2, "#cinfo-error"));
    hong = "chuaro"; await luu(p2, 1500); const e2 = await chu(p2, "#cinfo-error"); ok(`${w}: mất phản hồi thì báo chưa rõ, không nói chưa lưu được`, /Chưa rõ/i.test(e2) && !/Chưa lưu được/.test(e2) && await p2.inputValue("#cinfo-note") === "Chữ dài đang nhập", e2);
    hong = ""; const g0 = p2.gui.length; await luu(p2, 500); ok(`${w}: bấm Lưu lại mà máy chủ đã có đúng nội dung thì báo đã lưu, không ghi lần hai`, p2.gui.length === g0 && !await p2.isVisible("#cinfo") && /Đã lưu thông tin khách/.test(await chu(p2, "#sheet .notice")));
    hong = "cham"; await p2.click("#sheet [data-cinfo]"); await p2.fill("#cinfo-area", "Khu Mẫu Nam"); await p2.click("#cinfo-save"); await p2.waitForTimeout(350); await p2.click("#cinfo-cancel"); await p2.click("#sheet [data-close]"); await p2.waitForTimeout(900);
    ok(`${w}: đóng ô khi đang gửi thì kết quả vẫn báo trên thanh, có tên khách`, /Mẫu Khách b/.test(await chu(p2, "#late")) && /Đã lưu thông tin khách/.test(await chu(p2, "#late")) && /Khu Mẫu Nam/.test(await chu(p2, 'li[data-id="b"]'))); ok(`${w}: không lỗi trang khi máy chủ lỗi`, !p2.loi.length, p2.loi); await p2.close();
  });

  // Antigravity 2a2a7d6..73679ae mục 2: Hủy lúc còn đọc lại, và lượt đọc trả về thiếu.
  for (const [w, h] of [CO[0], CO[2]]) await thu(`hủy và đọc thiếu ${w}`, async () => {
    let doc = null, cham = 0; const p = await mo(w, h, { nut: async (b, pt, than, q) => { if (b !== "customers" || pt !== "GET" || !q.get("id")) return null; const d = doc; if (cham) await new Promise(z => setTimeout(z, cham)); return d; } });
    const yen = async () => !await p.isVisible("#late") && !/Đã lưu thông tin khách/.test(await chu(p, "#sheet"));
    for (const [ten, chuMoi] of [["máy chủ đã có đúng nội dung đó", "Nơi khác ghi"], ["nội dung khác", "Chữ khác"]]) { cham = 0; p.T.customers.find(c => c.id === "b").note = "Nơi khác ghi"; await sua(p, "b"); await p.fill("#cinfo-note", chuMoi); cham = 500; await p.click("#cinfo-save"); await p.waitForTimeout(100); await p.click("#cinfo-cancel"); await p.waitForTimeout(800);
      ok(`${w}: bấm Hủy lúc còn đọc lại (${ten}) thì không báo Đã lưu, không gửi gì`, await yen() && !p.gui.length, [await chu(p, "#late"), p.gui.length]); await p.click("#sheet [data-close]"); }
    cham = 500; doc = { status: 500, json: { code: "XX000", message: "lỗi giả" } }; await sua(p, "b"); await p.fill("#cinfo-note", "Chữ khác"); await p.click("#cinfo-save"); await p.waitForTimeout(100); await p.click("#cinfo-cancel"); await p.waitForTimeout(800); ok(`${w}: đã Hủy mà lượt đọc hỏng thì không báo "nội dung đang nhập vẫn còn"`, await yen(), await chu(p, "#late")); await p.click("#sheet [data-close]"); cham = 0;
    for (const [ten, json] of [["{}", {}], ["null", null], ["thiếu một ô", { id: "a", name: "Mẫu Khách a", other_contact: FB, area: "Khu Mẫu Đông" }], ["thiếu tên", { id: "a", other_contact: FB, area: "Khu Mẫu Đông", note: GHI }], ["tên trống", { id: "a", name: "  ", other_contact: FB, area: "Khu Mẫu Đông", note: GHI }]]) { doc = null; await sua(p, "a"); await p.fill("#cinfo-note", ""); doc = { status: 200, json }; await luu(p, 400); const e = await chu(p, "#cinfo-error");
      ok(`${w}: đọc lại trả ${ten} thì báo chưa lưu gì, nút Lưu bấm lại được, không gửi`, /Chưa lưu gì/.test(e) && await p.isVisible("#cinfo") && !await p.isDisabled("#cinfo-save") && !p.gui.length, e); await p.click("#cinfo-cancel").catch(() => {});
      ok(`${w}: đọc lại trả ${ten} thì thông tin cũ của khách còn nguyên`, /Khu Mẫu Đông[\s\S]*Bước tiếp: gửi mẫu/.test(await chu(p, "#sheet-body")) && await p.locator("#sheet .card-sub .fb-btn").count() === 1); await p.click("#sheet [data-close]"); }
    ok(`${w}: hủy, đọc thiếu: không lỗi trang`, !p.loi.length, p.loi); await p.close();
  });

  // Antigravity 2a2a7d6..73679ae mục 3: lần lưu cũ về muộn hơn lần lưu mới.
  for (const [w, h] of [CO[0], CO[2]]) for (const kieu of ["duoc", "chuaro", "tuchoi"]) await thu(`về muộn ${w} ${kieu}`, async () => {
    let lan = 0; const p = await mo(w, h, { nut: async (b, pt, than, q, pg) => { if (b !== "customers" || pt !== "PATCH") return null; lan++; const c = pg.T.customers.find(y => "eq." + y.id === q.get("id"));
      if (lan === 1) { Object.assign(c, than); const json = { id: c.id, name: c.name, other_contact: c.other_contact, area: c.area, note: c.note }; await new Promise(z => setTimeout(z, 2600)); return { status: 200, json }; }
      if (kieu === "tuchoi") return { status: 400, json: { code: "P0001", message: "HH86_FIELD_NOT_ALLOWED" } }; if (kieu === "chuaro") { Object.assign(c, than); return { status: 504, json: {} }; } return null; } });
    await sua(p, "b"); await p.fill("#cinfo-note", "Lần cũ"); await p.click("#cinfo-save"); await p.waitForTimeout(300); await p.click("#cinfo-cancel");
    await p.click("#sheet [data-cinfo]"); await p.fill("#cinfo-note", "Lần mới"); await p.click("#cinfo-save"); await p.waitForTimeout(400); if (await p.isVisible("#cinfo") && /vừa được sửa ở nơi khác/.test(await chu(p, "#cinfo-error"))) await p.click("#cinfo-save"); await p.waitForTimeout(3600); if (await p.isVisible("#cinfo")) await p.click("#cinfo-cancel");
    const g = await chu(p, "#sheet .cinfo-note"), dung = kieu === "tuchoi" ? "Lần cũ" : "Lần mới"; ok(`${w} ${kieu}: lần lưu cũ về muộn thì màn hiện đúng như máy chủ`, g.trim().endsWith(dung) && p.T.customers.find(c => c.id === "b").note === dung && new RegExp(dung).test(await chu(p, 'li[data-id="b"] .lead-note')), [g, lan]);
    const m = await chu(p, "#late"); ok(`${w} ${kieu}: lời báo muộn nói đủ đã ghi việc gì`, /đã ghi được: lưu thông tin khách\. Sau đó đã có lần làm khác/.test(m) && !/được: \./.test(m), m); ok(`${w} ${kieu}: không lỗi trang`, !p.loi.length, p.loi); await p.close();
  });

  // Antigravity 2a2a7d6..73679ae mục 4: ô không sửa đang là chuỗi rỗng trên máy chủ.
  await thu("ô rỗng", async () => {
    let tra = null; const p = await mo(1440, 900, { nut: async (b, pt) => b === "customers" && pt === "PATCH" ? tra : null }); Object.assign(p.T.customers.find(c => c.id === "b"), { other_contact: "", area: "" });
    await sua(p, "b"); await p.fill("#cinfo-note", "Ghi chú mới"); await luu(p, 600); ok("ô khác là chuỗi rỗng: lưu xong thì báo Đã lưu, không báo chưa rõ", !await p.isVisible("#cinfo") && /Đã lưu thông tin khách/.test(await chu(p, "#sheet .notice")) && p.gui.length === 1, await chu(p, "#cinfo-error")); if (await p.isVisible("#cinfo")) await p.click("#cinfo-cancel");
    for (const [ten, json] of [["thiếu ô", { id: "b", name: "Mẫu Khách b", other_contact: "", note: "x" }], ["ô sai kiểu", { id: "b", name: "Mẫu Khách b", other_contact: "", area: 5, note: "x" }], ["thiếu mã khách", { name: "Mẫu Khách b", other_contact: "", area: "", note: "x" }], ["thiếu tên", { id: "b", other_contact: "", area: "", note: "x" }], ["tên sai kiểu", { id: "b", name: null, other_contact: "", area: "", note: "x" }]]) { await p.click("#sheet [data-cinfo]"); await p.fill("#cinfo-note", "Thử " + ten); tra = { status: 200, json }; await luu(p, 900); ok(`lưu mà máy chủ trả ${ten}: vẫn báo chưa rõ`, /Chưa rõ/.test(await chu(p, "#cinfo-error")), await chu(p, "#cinfo-error")); await p.click("#cinfo-cancel"); tra = null; }
    ok("ô rỗng: không lỗi trang", !p.loi.length, p.loi); await p.close();
  });

  await thu("quyền", async () => {
    for (const [role, co] of [["owner", true], ["sales", true], ["accountant", false]]) { const p = await mo(1440, 900, { role }); await hoSo(p, "a"); ok(`${role}: ${co ? "có" : "không có"} nút sửa, vẫn xem được`, await p.locator("#sheet [data-cinfo]").count() === (co ? 1 : 0) && /Khu Mẫu Đông/.test(await chu(p, "#sheet .cinfo"))); await p.close(); }
  });
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Facebook, khu vực, ghi chú của khách: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
