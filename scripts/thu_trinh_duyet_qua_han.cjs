// Bộ thử trình duyệt "máy chủ ngắt vì quá lâu" (30/12/2026), máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Tải số liệu bị ngắt (57014): nói rõ máy chủ trả lời quá lâu, chưa hiện số nào, có nút Tải lại trang bấm được. Lỗi khác, và lần GHI bị ngắt: lời báo y như cũ.
//   Cuối bài có ca phá: sửa sai app trong bộ nhớ thì phép kiểm phải thấy.
// Chạy: node scripts/thu_trinh_duyet_qua_han.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT; ANH=<thư mục> để chụp màn.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs"), fs = require("fs"), path = require("path");
const PORT = Number(process.env.HH86_PORT || 8857), CO = [[1440, 900], [390, 844]], APP = process.env.HH86_APP || path.join(__dirname, "../app");
const CAU = "Máy chủ trả lời quá lâu nên đã ngắt lượt tải này, chưa hiện số nào. Bấm Tải lại trang.", LA = "Có lỗi chưa rõ nguyên nhân.";
const NGAT = { status: 500, json: { code: "57014", message: "canceling statement due to statement timeout", details: null, hint: null } };
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const chu = (pg, s) => pg.$eval(s, e => e.closest("[hidden]") ? "" : e.innerText.replace(/\s+/g, " ").trim()).catch(() => null);
// Chữ người dùng thật sự thấy trên màn, bỏ dải "bản chạy thử".
const thay = pg => pg.evaluate(() => [...document.body.querySelectorAll("*")].filter(e => !e.children.length && e.checkVisibility() && !e.closest("#env-banner")).map(e => e.textContent).join(" "));
const TIEN = /\d[\d.]* đ/;

// Chạy cả bộ, trả { tên phép kiểm: đúng/sai }. doi: hàm sửa mã app (ca phá).
async function chay(browser, w, h, doi, anh) {
  const kq = {}, ghi = (ten, dung, ct) => { kq[ten] = [!!dung, ct]; };
  const may = doi ? { newContext: async o => { const c = await browser.newContext(Object.assign({}, o, { serviceWorkers: "block" })); await c.route("**/js/app.js*", r => r.fulfill({ contentType: "text/javascript", body: doi(fs.readFileSync(path.join(APP, "js/app.js"), "utf8")) })); return c; } } : browser;
  const cam = {}, pg = await M.mo(may, PORT, w, h, { nut: async (ten, pt) => (pt === "GET" ? cam.doc && cam.doc(ten) : cam.ghi && cam.ghi(ten)) || null });
  const choLoi = () => pg.waitForSelector("#load-error:not([hidden])", { timeout: 15000 });
  const taiLai = async (doc) => { cam.doc = doc; await pg.reload(); await choLoi(); };
  const bam = async s => { cam.doc = cam.ghi = null; await pg.click(s + " [data-reload-page]"); await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 }); };
  // 1. Mở app: một bảng bị ngắt.
  for (const b of ["order_lines", "receivable_balances", "profiles"]) {
    await taiLai(ten => ten === b && NGAT); const c = await chu(pg, "#load-error");
    ghi(`mở app, ${b} bị ngắt: nói rõ lý do, có nút`, c === CAU + " Tải lại trang", c);
    ghi(`mở app, ${b} bị ngắt: không hiện màn nào, không số tiền nào`, !await pg.isVisible("#app-shell") && !TIEN.test(await thay(pg)), await thay(pg));
    if (b === "order_lines") { if (anh) await pg.screenshot({ path: `${anh}/mo_${w}.png` });
      const n = await pg.$("#load-error button"), x = n && await n.boundingBox(); ghi("mở app: nút nằm trong màn, đủ cao để bấm", x && x.x >= 0 && x.x + x.width <= w && x.height >= 36, x);
      if (n) { await bam("#load-error"); ghi("mở app: bấm nút thì vào được app", await pg.isVisible("#app-shell") && !await pg.isVisible("#load-error")); } }
  }
  // 2. Lỗi khác lúc mở app: lời báo như cũ, không có nút mới.
  for (const [ten, tra, cau] of [["500 lạ", { status: 500, json: { code: "XX000", message: "internal" } }, LA + " Thử lại, nếu vẫn lỗi thì báo chủ."], ["không có quyền", { status: 403, json: { code: "42501", message: "permission denied for table orders" } }, "Bạn không có quyền làm việc này."],
    ["hủy vì ghi cùng lúc", { status: 500, json: { code: "40P01", message: "deadlock detected" } }, "Có người khác đang ghi cùng lúc nên lần này máy chủ chưa lưu gì. Bấm lưu lại."]]) {
    await taiLai(b => b === "orders" && tra); const c = await chu(pg, "#load-error"); ghi(`mở app, lỗi ${ten}: lời báo như cũ`, c === cau, c); }
  // 3. Đang dùng app thì ghi thu tiền.
  const thu = async () => { cam.doc = null; cam.ghi = null; await pg.reload(); await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 }); await pg.click('.tab[data-screen="customers"]'); await pg.click('#customer-list li[data-id="c1"]');
    await pg.click('#sheet [data-pay="c1"]'); await pg.fill("#pay-amount", "100000"); await pg.click('#pay-form [data-pm="cash"], #pay-form [data-paym="cash"]').catch(() => null); };
  const luu = async s => { await pg.click("#pay-save"); await pg.waitForSelector(s, { timeout: 15000 }); await pg.waitForTimeout(150); };
  // 3a. Lần ghi bị ngắt (máy chủ không ghi gì): không được nói "chưa hiện số nào".
  await thu(); cam.ghi = b => b === "payments" && NGAT; await luu("#pay-error:not([hidden])"); { const c = await chu(pg, "#pay-error"); ghi("lần GHI bị ngắt: lời báo như cũ", c.includes(LA) && !/quá lâu|chưa hiện số/.test(await thay(pg)), c); }
  // 3b. Ghi được, tải lại bị ngắt.
  await thu(); { const n = pg.T.payments.length; let da = false; cam.ghi = b => { if (b === "payments") da = true; return null; }; cam.doc = b => da && b === "orders" && NGAT; await luu("#data-error:not([hidden])");
    const c = await chu(pg, "#data-error"); ghi("ghi được rồi tải lại bị ngắt: vẫn nói đã ghi, kèm lý do và nút", c === `Đã ghi, nhưng chưa tải lại được số nợ, hãy tải lại trang. (${CAU}) Tải lại trang`, c);
    ghi("tải lại bị ngắt: không còn số tiền nào trên màn", pg.T.payments.length === n + 1 && !TIEN.test(await thay(pg)), (await thay(pg)).slice(0, 300)); if (anh) await pg.screenshot({ path: `${anh}/tai_lai_${w}.png` });
    if (await pg.$("#data-error [data-reload-page]")) { await bam("#data-error"); ghi("tải lại: bấm nút thì vào lại được app", await pg.isVisible("#app-shell") && !await pg.isVisible("#data-error")); } }
  // 3c. Ghi mất phản hồi rồi tải lại cũng bị ngắt: vẫn phải nói "chưa rõ".
  await thu(); { let da = false; cam.ghi = b => { if (b === "payments") { da = true; return { status: 504, json: { message: "gateway" } }; } return null; }; cam.doc = () => da && NGAT; await luu("#data-error:not([hidden])");
    const c = await chu(pg, "#data-error"); ghi("ghi chưa rõ rồi tải lại bị ngắt: vẫn nói chưa rõ, dặn kiểm tra trước khi ghi lại", /Chưa rõ/.test(c) && /kiểm tra/.test(c) && c.includes(CAU), c); }
  ghi("không lỗi trang", !pg.loi.length, pg.loi); await pg.context().close(); return kq;
}
const thay1 = (a, b) => s => { if (s.split(a).length !== 2) throw new Error("ca phá không thấy đúng một chỗ: " + a); return s.replace(a, () => b); };
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  try {
    for (const [w, h] of CO) for (const [ten, [dung, ct]] of Object.entries(await chay(browser, w, h, null, process.env.ANH))) ok(`${w} ${ten}`, dung, ct);
    if (!process.env.HH86_APP) for (const [ten, doi, phai] of [
      ["không nhận ra mã ngắt", thay1(`String(err.code) === "57014" || /statement timeout/i.test(String(err.message || err))`, "false"), /mở app, order_lines bị ngắt: nói rõ/],
      ["dùng câu mới cho cả lần ghi", thay1(`    if (err.code === "23505")`, `    if (err.code === "57014") return t("app.loadTooSlow");\n    if (err.code === "23505")`), /lần GHI bị ngắt/],
      ["dùng câu mới cho mọi lỗi tải", thay1("const loadReason = err => tooSlow(err) ?", "const loadReason = err => true ?"), /lỗi 500 lạ/],
      ["quên lượt tải lại sau khi ghi", thay1("esc(tooSlow(er) ? loadReason(er) : ", "esc("), /ghi được rồi tải lại/],
      ["quên nút tải lại", thay1("if (tooSlow(err)) $(\"load-error\")", "if (false) $(\"load-error\")"), /mở app, order_lines bị ngắt: nói rõ/]]) {
      const hong = Object.entries(await chay(browser, 1440, 900, doi)).filter(([, [d]]) => !d).map(([k]) => k); ok("ca phá bị thấy: " + ten, hong.some(k => phai.test(k)), hong); }
  } catch (e) { ok("chạy hết bài", false, String(e.message).slice(0, 400)); }
  await browser.close(); may.close(); console.log(`Bộ thử trình duyệt Máy chủ ngắt vì quá lâu: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
