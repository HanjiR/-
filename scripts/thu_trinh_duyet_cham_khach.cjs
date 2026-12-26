// Thử phần app "Chăm khách nối với Claude" (docs/cua-duet.md mục 8; chủ chốt 24/12/2026) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Lời khách chờ gửi, nháp chờ duyệt, tên gọi tắt, công tắc, và nút "Ghi trao đổi" hỏi rõ chuyện mua hàng hay chuyện nợ.
//   Quyền, bộ lọc, "duyệt một lần" là việc của máy chủ: supabase/tests/cham_khach/.
// Chạy: node scripts/thu_trinh_duyet_cham_khach.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT; chụp ảnh: HH86_ANH=thư mục.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8871), CO = [[1440, 900], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const vn = iso => iso.split("-").reverse().join("/"), gio = "2026-12-24T03:05:00Z";
const GOC = "Anh Mẫu Hai bảo giá 380k cao quá <b>x</b>", LOC = "[khách] bảo giá [số tiền] cao quá <b>x</b>";
// Máy chủ giả của phần chăm khách: giữ trạng thái, ghi lại mọi lần gọi.
function care(o = {}) {
  const loi = (id, khach, goc, loc, nghi = []) => ({ id, khach, luc: gio, kenh: "zalo", tra_loi: null, goc, loc, nghi });
  const s = Object.assign({ bat: true, tu: gio, goi: [],
    phan_hoi: [loi("l1", "a", GOC, LOC, ["ten"]), loi("l2", "b", "Để chị xem", "Để chị xem"), loi("l3", "a", "Lỗi", null, ["loi_loc"]), loi("l4", "b", "Câu thứ tư", "Câu thứ tư")],
    nhap: [{ id: "n1", khach: "a", luc: gio, ngay: M.ad(M.today, 2), kich_ban: "Chào anh, bên em giảm 10%", ghi_chu: "Gọi buổi chiều", ly_do: "Đến hẹn", co_gia: true },
      { id: "n2", khach: "b", luc: gio, ngay: null, kich_ban: "Hỏi thăm mẫu thử", ghi_chu: null, ly_do: null, co_gia: false }],
    da_gui: [{ id: "g1", khach: "b", luc: gio, chu: "Lời đã gửi trước" }], nhap_xong: [{ id: "x1", khach: "a", luc: gio, trang_thai: "expired", ngay: null, kich_ban: "Bản quá hạn", ghi_chu: null, quyet_luc: null }] }, o);
  s.goiLai = []; const E = m => ({ status: 400, json: { code: "P0001", message: m } }), J = json => ({ status: 200, json });
  s.nut = async (ten, pt, b) => {
    if (!/^hh86_(cham_khach|phan_hoi|nhap_duyet)/.test(ten)) return s.khac ? s.khac(ten, pt, b) : null;
    s.goiLai.push([ten, b]); if (s.chua) return { status: 404, json: { code: "PGRST202", message: "Could not find the function" } };
    if (s.hong) { const x = await s.hong(ten, b); if (x) return x; }
    if (ten === "hh86_cham_khach") return J({ bat: s.bat, tu: s.bat ? s.tu : null, so_cho: s.phan_hoi.length, phan_hoi: s.phan_hoi, da_gui: s.da_gui, nhap: s.nhap, nhap_xong: s.nhap_xong, so_goi_hom_nay: 1,
      goi: [{ luc: gio, viec: "doc", khach: null, ket_qua: "ok", so_dong: 2 }] });
    if (ten === "hh86_cham_khach_cong_tac") { s.bat = b.p_bat; return J({ bat: s.bat, tu: s.tu }); }
    if (ten === "hh86_phan_hoi_duyet") { const x = s.phan_hoi.find(y => y.id === b.p_lien_he); s.phan_hoi = s.phan_hoi.filter(y => y !== x); s.da_gui = s.da_gui.filter(y => y.id !== b.p_lien_he);
      if (b.p_gui) s.da_gui.unshift({ id: x.id, khach: x.khach, luc: gio, chu: b.p_chu }); return J(b.p_gui ? { ket_qua: "da_gui", chu: b.p_chu } : { ket_qua: "khong_gui" }); }
    const n = s.nhap.find(y => y.id === b.p_id); if (!n) return E("HH86_DA_XU_LY"); s.nhap = s.nhap.filter(y => y !== n);
    s.nhap_xong.unshift({ id: n.id, khach: n.khach, luc: gio, trang_thai: b.p_duyet ? "approved" : "dropped", ngay: b.p_ngay, kich_ban: b.p_duyet ? b.p_kich_ban : n.kich_ban, ghi_chu: b.p_duyet ? b.p_ghi_chu : n.ghi_chu, quyet_luc: gio }); return J({ ket_qua: b.p_duyet ? "approved" : "dropped", lien_he: null });
  };
  return s;
}
const duLieu = (cot = true) => T => { ["a", "b", "z"].forEach((id, i) => T.customers.push(Object.assign({ id, code: id === "z" ? "QUAN-LA" : "KH-030" + i, name: "Mẫu Khách " + id, group_code: "HST", owner_id: M.U, status: "active", phone: null, other_contact: null, area: null,
  note: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null }, cot ? { lead_color: "hot_a", nickname: null } : {}))); if (cot) T.customers.forEach(c => { if (c.nickname === undefined) { c.nickname = null; c.lead_color = null; } }); };
const chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText), doi = (pg, s, re) => pg.waitForFunction(([a, b]) => { const e = document.querySelector(a); return e && new RegExp(b).test(e.innerText); }, [s, re.source]);
const tran = (pg, s) => pg.evaluate(s => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll(s + " *")].filter(e => e.offsetParent && e.getBoundingClientRect().right > w + 1).map(e => e.className || e.tagName).slice(0, 5); }, s);

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  const mo = async (w, h, s, tuy = {}) => { const pg = await M.mo(browser, PORT, w, h, Object.assign({ truoc: duLieu(), nut: s.nut }, tuy)); pg.s = s; return pg; };
  const hoSo = async (pg, id) => { if (await pg.isVisible("#sheet [data-close]")) await pg.click("#sheet [data-close]"); await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="lead"]'); await pg.click(`li[data-id="${id}"] :is(.nm, .card-top)`); };
  const anh = (pg, ten) => process.env.HH86_ANH ? pg.screenshot({ path: `${process.env.HH86_ANH}/${ten}.png`, fullPage: true }) : null;
  const caiDat = async (pg, an) => { await pg.click('.tab[data-screen="report"]'); await pg.evaluate(() => { const b = document.querySelector("#report-settings, [data-open-settings]"); if (b) b.click(); }); if (!await pg.isVisible("#screen-settings")) await pg.locator("button", { hasText: /^Cài đặt/ }).filter({ visible: true }).first().click(); await pg.waitForSelector("#set-care", { state: an ? "attached" : "visible" }); };

  const viec = CO.flatMap(([w, h]) => [
    [`lời khách ${w}`, async () => {
      const s = care(), pg = await mo(w, h, s), R = id => `[data-ck-reply="${id}"]`; await pg.waitForSelector(R("l1")); const x = await chu(pg, R("l1"));
      ok(`${w}: thấy bản gốc, lý do, bản sẽ gửi đã lọc`, x.includes(GOC) && /Có thể có tên người/.test(x) && await pg.inputValue(R("l1") + " textarea") === LOC && await pg.locator(R("l1") + " b").count() === 1, x);
      ok(`${w}: chưa bấm thì chưa gửi gì`, !s.goiLai.some(g => g[0] !== "hh86_cham_khach"));
      ok(`${w}: đầu tiên hiện 3 lời, còn lại bấm mới hiện`, await pg.locator("[data-ck-reply]").count() === 3 && /\(4\)/.test(await chu(pg, '[data-ck-part="phan_hoi"]')));
      ok(`${w}: bộ lọc lỗi thì không có nút Cho gửi`, await pg.locator(R("l3") + " [data-ck-send]").count() === 0 && await pg.locator(R("l3") + " [data-ck-refuse]").count() === 1);
      ok(`${w} Hôm nay: không tràn ngang`, !(await tran(pg, "#today-care")).length, await tran(pg, "#today-care")); await anh(pg, "hom-nay-" + w);
      await pg.click('[data-ck-more="phan_hoi"]'); await pg.fill(R("l1") + " textarea", "bảo giá cao quá"); await pg.click(R("l2") + " [data-ck-send]"); await doi(pg, "#today-care .notice", /Mẫu Khách b/);
      ok(`${w}: một chạm là gửi đúng bản đang thấy`, JSON.stringify(s.goiLai.find(g => g[0] === "hh86_phan_hoi_duyet")[1]) === JSON.stringify({ p_lien_he: "l2", p_gui: true, p_chu: "Để chị xem" }));
      ok(`${w}: chữ đang sửa ở lời khác vẫn còn`, await pg.inputValue(R("l1") + " textarea") === "bảo giá cao quá"); await pg.click(R("l1") + " [data-ck-send]"); await doi(pg, "#today-care .notice", /bảo giá cao quá/);
      await pg.click(R("l4") + " [data-ck-refuse]"); await doi(pg, "#today-care .notice", /không gửi/); const g = s.goiLai.filter(q => q[0] === "hh86_phan_hoi_duyet").map(q => q[1]);
      ok(`${w}: gửi bản đã sửa; Không gửi thì không kèm chữ`, g[1].p_chu === "bảo giá cao quá" && g[2].p_gui === false && g[2].p_chu === null && g.length === 3, g);
      ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    }],
    [`nháp ${w}`, async () => {
      const s = care(), pg = await mo(w, h, s), N = id => `[data-ck-draft="${id}"]`; await pg.waitForSelector(N("n1"));
      ok(`${w}: nháp có giá thì tô vàng, không giá thì không`, await pg.locator(N("n1") + " [data-ck-price]").count() === 1 && await pg.locator(N("n2") + " [data-ck-price]").count() === 0);
      await pg.fill(N("n1") + ' input[type="date"]', M.ad(M.today, -1)); await pg.click(N("n1") + " [data-ck-yes]"); ok(`${w}: ngày đã qua thì báo, chưa gửi`, /trước hôm nay/.test(await chu(pg, N("n1"))) && !s.goiLai.some(g => g[0] === "hh86_nhap_duyet"), await chu(pg, N("n1")));
      await pg.fill(N("n1") + ' input[type="date"]', M.ad(M.today, 3)); await pg.fill(N("n1") + " textarea >> nth=0", "Chào anh"); await pg.dblclick(N("n1") + " [data-ck-yes]"); await doi(pg, "#today-care .notice", /hẹn gọi/);
      const g = s.goiLai.filter(q => q[0] === "hh86_nhap_duyet"); ok(`${w}: bấm đúp chỉ gửi một lần, đúng bản đã sửa`, g.length === 1 && JSON.stringify(g[0][1]) === JSON.stringify({ p_id: "n1", p_duyet: true, p_ngay: M.ad(M.today, 3), p_kich_ban: "Chào anh", p_ghi_chu: "Gọi buổi chiều" }), g);
      await pg.click(N("n2") + " [data-ck-no]"); await doi(pg, "#today-care .notice", /đã bỏ/); await hoSo(pg, "a"); const x = await chu(pg, "#sheet-body");
      ok(`${w} hồ sơ: ghi rõ Claude soạn, anh duyệt; không lẫn vào lời khách`, /Claude soạn, anh duyệt/.test(x) && x.includes("Chào anh") && !/Bản quá hạn/.test(x) && !/Chào anh/.test(await pg.$$eval("#sheet [data-talks] + .contact-list", e => e.map(y => y.innerText).join())), x.slice(0, 300));
      await hoSo(pg, "b"); ok(`${w} hồ sơ: nháp đã bỏ thì không hiện`, !/Claude soạn/.test(await chu(pg, "#sheet-body"))); await pg.close();
    }],
    [`tên gọi tắt ${w}`, async () => {
      const ghi = []; const s = care({ khac: async (ten, pt, b) => { if (ten !== "customers" || pt !== "PATCH") return null; ghi.push(b); return b.nickname === "Trùng" ? { status: 400, json: { code: "P0001", message: "HH86_TEN_GOI_TAT_TRUNG" } } : { status: 200, json: { id: "z", nickname: b.nickname } }; } });
      const pg = await mo(w, h, s); await pg.waitForSelector("[data-ck-reply]"); await hoSo(pg, "z"); ok(`${w}: mã lạ thì nói rõ Claude chưa thấy khách này`, /chưa thấy khách này/.test(await chu(pg, "[data-ck-nick]"))); await pg.click("[data-ck-nickedit]");
      await pg.fill("#cnick-input", "Trùng"); await pg.click("#cnick-save"); await pg.waitForSelector("#cnick-error:not([hidden])"); ok(`${w}: trùng thì báo, giữ chữ`, /khách khác/.test(await chu(pg, "#cnick-error")) && await pg.inputValue("#cnick-input") === "Trùng"); await anh(pg, "ten-goi-tat-" + w);
      await pg.fill("#cnick-input", " Quán  góc "); await pg.click("#cnick-save"); await pg.waitForSelector("#cnick", { state: "hidden" }); ok(`${w}: lưu xong hiện ngay, chỉ gửi đúng một cột`, /Quán góc/.test(await chu(pg, "[data-ck-nick]")) && JSON.stringify(ghi[1]) === '{"nickname":"Quán góc"}', ghi); await pg.close();
    }],
    [`công tắc ${w}`, async () => {
      const s = care({ bat: false }), pg = await mo(w, h, s); await pg.waitForSelector("[data-ck-draft]"); ok(`${w}: đang tắt thì không mời gửi lời khách`, await pg.locator("[data-ck-reply]").count() === 0); await caiDat(pg);
      ok(`${w}: Cài đặt nói rõ Claude thấy gì, đang tắt, ai cần tên gọi tắt`, /Đang tắt/.test(await chu(pg, "#set-care")) && /Không thấy tên thật/.test(await chu(pg, "#set-care")) && /1 khách.*Mẫu Khách z/.test(await chu(pg, "[data-ck-unseen]")), await chu(pg, "#set-care"));
      await pg.click("[data-ck-switch]"); await doi(pg, "#set-care", /Đang bật/); ok(`${w}: bật đúng một lần gọi`, s.goiLai.filter(g => g[0] === "hh86_cham_khach_cong_tac").length === 1 && s.bat);
      await pg.click('[data-ck-fold="calls"] summary'); await pg.click('[data-ck-fold="sent"] summary'); ok(`${w}: có nhật ký gọi, có lời đã gửi`, /Đọc danh sách/.test(await chu(pg, '[data-ck-fold="calls"]')) && /Lời đã gửi trước/.test(await chu(pg, '[data-ck-fold="sent"]')), await chu(pg, '[data-ck-fold="calls"]'));
      ok(`${w} Cài đặt: không tràn ngang`, !(await tran(pg, "#set-care")).length, await tran(pg, "#set-care")); await anh(pg, "cai-dat-" + w);
      await pg.click('[data-ck-back="g1"]'); await doi(pg, "#set-care .notice", /Đã thu lại/); ok(`${w}: thu lại được`, !s.da_gui.length && await pg.locator("[data-ck-back]").count() === 0);
      await pg.click('.tab[data-screen="today"]'); await caiDat(pg); ok(`${w}: đổi màn thì bỏ lời báo cũ`, !await pg.locator("#set-care .notice").count()); await pg.click("[data-ck-switch]"); await doi(pg, "#set-care", /Đang tắt/); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    }],
    [`công tắc kế hoạch ${w}`, async () => {
      let bat = false, hong = true; const goi = [], s = care({ khac: async (ten, pt, b) => { if (!/^hh86_ke_hoach/.test(ten)) return null; goi.push([ten, b]);
        if (ten === "hh86_ke_hoach") return { status: 200, json: { bat, so_goi_hom_nay: 2, goi: [{ luc: gio, ket_qua: "dang_tat", so_dong: 0 }, { luc: gio, ket_qua: "ok", so_dong: 4 }] } };
        if (hong) { hong = false; return { status: 400, json: { code: "P0001", message: "HH86_NOT_ALLOWED" } }; } bat = b.p_bat; return { status: 200, json: { bat } }; } });
      const pg = await mo(w, h, s), O = "[data-ck-planstate]"; await pg.waitForSelector("[data-ck-draft]"); await caiDat(pg); await pg.waitForSelector(O);
      ok(`${w}: kênh kế hoạch mặc định tắt, nói rõ không thấy gì`, /Đang tắt/.test(await chu(pg, O)) && /Không thấy tên thật, số điện thoại, giá vốn, từng khoản lương\. Lấy hai số lãi trừ nhau thì ra tổng chi phí chung, trong đó có lương/.test(await chu(pg, "#set-care")));
      await pg.click("[data-ck-plan]"); await pg.waitForSelector("#set-care [role=alert]"); ok(`${w}: bật không được thì báo, vẫn hiện đang tắt`, /Đang tắt/.test(await chu(pg, O)) && /Chưa ghi được/.test(await chu(pg, "#set-care")));
      await pg.dblclick("[data-ck-plan]"); await doi(pg, O, /Đang bật/); ok(`${w}: bấm đúp chỉ gửi một lần, công tắc chăm khách không đổi`, goi.filter(g => g[0] === "hh86_ke_hoach_cong_tac").length === 2 && bat && s.bat && !s.goiLai.some(g => g[0] === "hh86_cham_khach_cong_tac"), goi);
      if (!await pg.evaluate(() => document.querySelector('[data-ck-fold="plan"]').open)) await pg.click('[data-ck-fold="plan"] summary');   // cú bấm thứ hai ở trên có thể đã mở sẵn
      ok(`${w}: nhật ký kênh kế hoạch`, /Hôm nay 2 lần[\s\S]*bị từ chối: đang tắt[\s\S]*được/.test(await chu(pg, '[data-ck-fold="plan"]')), await chu(pg, '[data-ck-fold="plan"]'));
      ok(`${w} kế hoạch: không tràn ngang, không lỗi trang`, !(await tran(pg, "#set-care")).length && !pg.loi.length, pg.loi); await anh(pg, "ke-hoach-" + w); await pg.close();
    }],
    [`ghi trao đổi ${w}`, async () => {
      const s = care({ chua: true }), pg = await mo(w, h, s); await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="bought"]'); await pg.click('li[data-id="c1"]'); await pg.click("#sheet [data-talk]");
      const ban = () => pg.$$eval("#cresp-kinds [aria-pressed=true]", e => e.map(x => x.innerText));
      ok(`${w}: khách đang nợ: hỏi rõ, không tự chọn chuyện nợ`, /Chuyện mua hàng[\s\S]*Chuyện nợ/.test(await chu(pg, "#cresp-kinds")) && !(await ban()).length && !await pg.isVisible("#cresp-group")); await anh(pg, "ghi-trao-doi-" + w);
      await pg.fill("#cresp-said", "Mai lấy thêm 3 ký"); const c0 = pg.T.contacts.length; await pg.click("#cresp-save"); await pg.waitForTimeout(150);
      ok(`${w}: chưa chọn thì chưa lưu, giữ chữ`, pg.T.contacts.length === c0 && /Chuyện mua hàng/.test(await chu(pg, "#cresp-error")) && await pg.inputValue("#cresp-said") === "Mai lấy thêm 3 ký");
      await pg.click('#cresp-kinds [data-kind="debt"]'); ok(`${w}: chọn chuyện nợ thì có ô hẹn trả`, await pg.isVisible("#cresp-promise")); await pg.click('#cresp-kinds [data-kind="buy"]'); ok(`${w}: đổi sang mua hàng: ẩn ô hẹn trả`, !await pg.isVisible("#cresp-promise") && (await ban()).join() === "Chuyện mua hàng");
      await pg.click("#cresp-save"); await pg.waitForSelector("#cresp", { state: "hidden" }); ok(`${w}: lưu đúng nhóm mua hàng dù khách đang nợ`, pg.T.contacts[0].task_group === "buy" && pg.T.contacts[0].customer_said === "Mai lấy thêm 3 ký", pg.T.contacts[0]);
      await hoSo(pg, "a"); await pg.click("#sheet [data-talk]"); await pg.click("#cresp-kinds button >> nth=0"); await pg.fill("#cresp-said", "Hỏi giá"); await pg.click("#cresp-save"); await pg.waitForSelector("#cresp", { state: "hidden" }); ok(`${w}: khách tiềm năng: chuyện mua hàng là chăm khách`, pg.T.contacts[0].task_group === "care"); await pg.close();
    }],
  ]);
  // Cài đặt mỗi lúc chỉ một lần ghi (gộp nhánh giao diện 25/12/2026, cùng kiểu bam_dup): nút chăm khách và nút lưu của app khóa lẫn nhau, vẽ lại giữa chừng vẫn khóa.
  CO.forEach(([w, h]) => viec.push([`khóa Cài đặt ${w}`, async () => {
    const giu = {}, tha = ten => { const f = giu[ten]; delete giu[ten]; f && f(); }, gia = []; let giuGi = null, ma = 0;
    const cho = ten => ten === giuGi ? new Promise(z => { giuGi = null; giu[ten] = z; }) : null;
    const s = care({ hong: async ten => { await cho(ten); return ten !== "hh86_cham_khach" && ma ? { status: ma, json: { message: "" } } : null; },
      khac: async (ten, pt, b) => { if (ten !== "group_prices" || pt !== "POST") return null; gia.push(b); await cho(ten); return { status: 201, json: b.map((_, i) => ({ id: 9000 + i })) }; } });
    const pg = await mo(w, h, s); await pg.waitForSelector("[data-ck-reply]"); await caiDat(pg); await pg.click('[data-ck-fold="sent"] summary');
    const nut = f => pg.$$eval("#settings-body button", (bs, f) => bs.length > 5 && bs[f](b => b.disabled), f), bam = q => pg.$eval(q, b => { b.click(); b.click(); }), ghi = ten => s.goiLai.filter(g => g[0] === ten).length;
    const xong = () => pg.waitForFunction(() => [...document.querySelectorAll("#settings-body button")].every(b => !b.disabled), null, { timeout: 5000 }).then(() => true, () => false);
    for (const [ten, q, ham] of [["công tắc", "[data-ck-switch]", "hh86_cham_khach_cong_tac"], ["thu lại lời đã gửi", '[data-ck-back="g1"]', "hh86_phan_hoi_duyet"]]) for (ma of [504, 0]) {
      const R = `${w} ${ten}, máy chủ trả ${ma || "đã ghi"}`, n = ghi(ham), g = gia.length; giuGi = ham; await pg.locator("[data-swholesale]").first().fill("123000"); await bam(q); await pg.waitForTimeout(150);
      ok(`${R}: bấm đúp chỉ gửi một lần`, ghi(ham) === n + 1, ghi(ham) - n); ok(`${R}: đang gửi thì mọi nút của màn khóa`, await nut("every"));
      await bam('[data-sset="prices"]'); await pg.waitForTimeout(100); ok(`${R}: đang gửi thì Lưu giá không gửi`, gia.length === g, gia.length - g); tha(ham);
      ok(`${R}: có kết quả thì mọi nút mở lại, giá đang gõ còn nguyên`, await xong() && (await pg.locator("[data-swholesale]").first().inputValue()).replace(/\D/g, "") === "123000");
    }
    // Ngược lại: đang lưu giá, phần chăm khách đọc xong và tự vẽ lại: nút của nó vẫn khóa, bấm không gửi.
    ma = 0; giuGi = "group_prices"; await bam('[data-sset="prices"]'); await pg.waitForTimeout(150); ok(`${w} lưu giá: bấm đúp chỉ gửi một lần, mọi nút khóa`, gia.length === 1 && await nut("every"), gia.length);
    giuGi = "hh86_cham_khach"; tha("group_prices"); await pg.waitForFunction(() => /Đã lưu/.test(document.querySelector("#settings-body").innerText)); for (let i = 0; i < 60 && !giu.hh86_cham_khach; i++) await pg.waitForTimeout(50);
    ok(`${w} lưu giá xong, chăm khách còn đang đọc: mọi nút mở lại`, await xong()); await pg.locator("[data-swholesale]").first().fill("124000"); giuGi = "group_prices"; await bam('[data-sset="prices"]'); await pg.waitForTimeout(100);
    s.da_gui = [{ id: "g9", khach: "b", luc: gio, chu: "Lời vừa về" }]; tha("hh86_cham_khach"); await pg.waitForSelector('[data-ck-back="g9"]', { state: "attached" }); const n = ghi("hh86_cham_khach_cong_tac");
    ok(`${w} đang lưu giá mà phần chăm khách vẽ lại: nút của nó vẫn khóa`, await nut("every"), await pg.$$eval("#settings-body button", bs => bs.filter(b => !b.disabled).map(b => b.innerText)));
    await bam("[data-ck-switch]"); await pg.waitForTimeout(100); ok(`${w} đang lưu giá: bấm công tắc không gửi`, ghi("hh86_cham_khach_cong_tac") === n, ghi("hh86_cham_khach_cong_tac") - n); tha("group_prices"); ok(`${w} lưu giá xong thì mở lại`, await xong());
    ok(`${w} khóa Cài đặt: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  }]));
  viec.push(["máy chủ chưa có phần này", async () => {
    const s = care({ chua: true }), pg = await mo(1440, 900, s, { truoc: duLieu(false) }); await pg.waitForTimeout(300); ok("chưa có hàm: ẩn hết, app chạy như cũ", !await pg.isVisible("#today-care") && await pg.isVisible("#screen-today") && !pg.loi.length, pg.loi);
    await hoSo(pg, "a").catch(() => null); ok("chưa có cột: hồ sơ không mời đặt tên gọi tắt", await pg.locator("[data-ck-nick]").count() === 0); ok("chưa có cột thì không gọi máy chủ", !s.goiLai.length, s.goiLai.length); await pg.close();
    const s2 = care({ chua: true }), p2 = await mo(1440, 900, s2); await p2.waitForTimeout(300); await caiDat(p2, true); ok("có cột mà chưa có hàm: hỏi một lần, ẩn hết", s2.goiLai.length === 1 && !await p2.isVisible("#set-care") && !await p2.isVisible("#today-care"), s2.goiLai.length); await p2.close(); }]);
  viec.push(["người khác", async () => { for (const role of ["accountant", "sales", "marketing"]) { const s = care(), pg = await mo(1440, 900, s, { role }); await pg.waitForTimeout(300); ok(`${role}: không gọi, không thấy`, !s.goiLai.length && !await pg.isVisible("#today-care"), s.goiLai); 
    if (role === "accountant") { await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="bought"]'); await pg.click('li[data-id="c1"]'); await pg.click("#sheet [data-talk]"); ok("kế toán: chỉ có chuyện nợ, chọn sẵn", await pg.$$eval("#cresp-kinds button", e => e.length === 1 && e[0].getAttribute("aria-pressed") === "true") && await pg.inputValue("#cresp-group") === "debt"); } await pg.close(); } }]);
  viec.push(["mất phản hồi", async () => {
    let hong = null; const s = care({ hong: async ten => { const x = hong; if (x && ten === x.ten) { hong = null; if (x.ghi) x.ghi(); return { status: x.st, json: { message: x.msg || "" } }; } return null; } });
    const pg = await mo(1440, 900, s); await pg.waitForSelector('[data-ck-draft="n2"]');
    hong = { ten: "hh86_nhap_duyet", st: 504, ghi: () => { s.nhap = s.nhap.filter(x => x.id !== "n2"); } }; await pg.click('[data-ck-draft="n2"] [data-ck-yes]'); await pg.waitForSelector('[data-ck-draft="n2"]', { state: "detached" });
    ok("chưa rõ mà thật ra đã ghi: dòng biến mất, vẫn còn lời báo chưa rõ kèm tên khách", /Mẫu Khách b.*Chưa rõ/i.test(await chu(pg, "#today-care .notice")), await chu(pg, "#today-care"));
    await pg.click('.tab[data-screen="report"]'); await pg.click('.tab[data-screen="today"]'); ok("đổi màn: lời báo chưa rõ vẫn còn", await pg.locator("#today-care .notice").count() === 1);
    hong = { ten: "hh86_nhap_duyet", st: 400, msg: "HH86_NHAP_HET_HAN" }; await pg.fill('[data-ck-draft="n1"] textarea >> nth=0', "Đang sửa dở"); await pg.click('[data-ck-draft="n1"] [data-ck-yes]'); await doi(pg, '[data-ck-draft="n1"]', /hết hạn/); ok("máy chủ từ chối: báo tại dòng, giữ chữ đang sửa", await pg.inputValue('[data-ck-draft="n1"] textarea >> nth=0') === "Đang sửa dở");
    hong = { ten: "hh86_cham_khach", st: 500, msg: "lỗi" }; await pg.click('[data-ck-reply="l2"] [data-ck-refuse]'); await doi(pg, "#today-care", /Chưa đọc được/); ok("đọc lại hỏng: giữ phần đang có, không hiện lại lời vừa quyết", await pg.locator('[data-ck-reply="l2"]').count() === 0 && await pg.locator('[data-ck-reply="l1"]').count() === 1);
    hong = { ten: "hh86_cham_khach", st: 500, msg: "lỗi" }; await pg.click('[data-ck-draft="n1"] [data-ck-no]'); await doi(pg, "#today-care", /đã bỏ nháp/); await pg.waitForTimeout(200); ok("đọc lại hỏng: nháp vừa bỏ không hiện lại", await pg.locator('[data-ck-draft="n1"]').count() === 0); await pg.close(); }]);
  let i = 0; await Promise.all([0, 1, 2].map(async () => { while (i < viec.length) { const [ten, f] = viec[i++]; await thu(ten, f); } }));
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Chăm khách nối với Claude: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
