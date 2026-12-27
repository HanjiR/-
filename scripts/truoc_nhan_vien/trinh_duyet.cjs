// Tái hiện trên APP THẬT (app/) nối PostgreSQL thật: A2, A4, R01, R04, C1, C2, C4 và năm vai đăng nhập. Số giả. Hai tab dùng chung một trình duyệt.
// "KHÔNG ĐẠT" là lỗi còn trên mã hiện nay; bài này trượt cho tới khi sửa xong (docs/truoc-nhan-vien.md).
// Chạy: BAI=trinh_duyet bash scripts/thu_truoc_nhan_vien.sh     (MUC=R04,C1 chỉ chạy vài mục; ANH=<thư mục> để chụp màn)
const { chromium } = require("playwright");
const { taoMay } = require("../mock_bo_cuc.cjs");
const d = require("./du_lieu.cjs"), { cua, q, ghi, thu, lam, VAI, KH, DON, COC, NODK } = d;
const PORT = Number(process.env.CONG) || 8893, kq = {}; let muc = "", browser;
const ok = (ten, c, that) => { const x = kq[muc] = kq[muc] || { dat: 0, hong: 0 }; c ? x.dat++ : x.hong++; console.log(`${c ? "đạt      " : "KHÔNG ĐẠT"} ${muc}: ${ten}${that === undefined ? "" : "  [thật: " + String(that).replace(/\s+/g, " ").slice(0, 300) + "]"}`); };
const ngu = ms => new Promise(r => setTimeout(r, ms)), b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
let soPhien = 0;
const chuPhien = new Map();   // mã làm mới -> { uid, s }: làm mới thì giữ nguyên người và session_id như Supabase
const phienMoi = (uid, cu) => { const n = Math.floor(Date.now() / 1000) + 864000, s = cu || "phien-" + (++soPhien); chuPhien.set("lam-moi-" + s, { uid, s });
  return { access_token: `x.${b64({ sub: uid, session_id: s, exp: n })}.x`, token_type: "bearer", expires_in: 864000, expires_at: n, refresh_token: "lam-moi-" + s, user: { id: uid, aud: "authenticated", role: "authenticated", email: "nguoi@vidu.test" } }; };
const nguoiCua = rq => { try { return JSON.parse(Buffer.from(rq.headers().authorization.split(".")[1], "base64url")).sub; } catch (_) { return null; } };
// Một trình duyệt. x.xen(ten, than, uid): trả lời thay; x.cham: số mili giây máy chủ chậm khi đăng xuất; x.vao: tài khoản sẽ vào ở lần đăng nhập kế tiếp.
async function trinhDuyet() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN" }), x = { ctx, xen: null, cham: 0, vao: null, logout: 0, ghi: [] };
  await ctx.route("https://mock.supabase.co/**", async rt => {
    const rq = rt.request(), u = new URL(rq.url()), uid = nguoiCua(rq), H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (rq.method() === "OPTIONS") return rt.fulfill({ status: 200, headers: H });
    if (x.matMang) return rt.abort();
    if (u.pathname.endsWith("/token") && x.lamMoi) return x.lamMoi === "hong" ? rt.fulfill({ status: 500, json: { msg: "bận" }, headers: H }) : rt.fulfill({ status: 400, json: { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" }, headers: H });
    if (u.pathname.endsWith("/token")) { if (u.searchParams.get("grant_type") === "password") return rt.fulfill({ json: phienMoi(x.vao), headers: H }); const c = chuPhien.get(rq.postDataJSON().refresh_token); return rt.fulfill({ json: phienMoi(c.uid, c.s), headers: H }); }
    if (u.pathname.endsWith("/user")) return rt.fulfill({ json: { id: uid, aud: "authenticated", role: "authenticated", email: "nguoi@vidu.test" }, headers: H });
    if (u.pathname.endsWith("/logout")) { x.logout++; if (x.cham) await ngu(x.cham); return rt.fulfill({ status: 204, body: "", headers: H }).catch(() => null); }
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {}, headers: H });
    const y = cua.xuLy(rt); if (y.pt !== "GET") x.ghi.push(y);
    const thay = x.xen && await x.xen(y.ten, y.pt, y.than, uid); return cua.tra(rt, thay || await y.chay(uid)).catch(() => null);
  });
  // Một tab. uid: đã đăng nhập sẵn; không có uid thì dùng phiên đang lưu trong trình duyệt.
  x.tab = async uid => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.loi = []; p.on("pageerror", e => p.loi.push(e.message));
    if (uid) { await p.goto(`http://localhost:${PORT}/icons/logo.png`); await p.evaluate(s => localStorage.setItem("sb-mock-auth-token", s), JSON.stringify(phienMoi(uid))); }
    await p.goto(`http://localhost:${PORT}/`); return p; };
  return x;
}
const vaoApp = p => p.waitForSelector("#app-shell:not([hidden])", { timeout: 12000 }).then(() => true, () => false);
const chu = (p, s) => p.locator(s).allInnerTexts().then(x => x.join("\n"));
const chup = async (p, ten) => { if (process.env.ANH) await p.screenshot({ path: `${process.env.ANH}/${ten}.png` }); };
const hoSo = async (p, ten, kh) => { await p.click('.tab[data-screen="customers"]'); await p.fill("#search", ten); await p.click(`#customer-list [data-id="${kh}"]`); await p.waitForSelector("#sheet-body"); };
const noDauKy = async p => { await p.click('.tab[data-screen="report"]'); await p.click('#report-tools [data-go="opening"]'); await p.waitForSelector("[data-od-edit]"); };
const phienLuu = p => p.evaluate(() => { const v = localStorage.getItem("sb-mock-auth-token"); return v ? JSON.parse(v).user.id : null; });

const CA = {
  async VAI() {
    // Năm vai mở app: ai vào được, thấy khách nào, thấy số gì, có nút gì.
    for (const [v, uid] of Object.entries(VAI)) {
      if (v === "mkt") continue;   // marketing: mục A4
      const x = await trinhDuyet(), p = await x.tab(uid), vao = await vaoApp(p); ok(`${v}: mở được app`, vao && !p.loi.length, vao ? p.loi.join() || undefined : await chu(p, "#load-error")); if (!vao) continue;
      await p.click('.tab[data-screen="customers"]'); await p.fill("#search", "Khách giả"); await ngu(300); const ds = await chu(p, "#customer-list"), bh = v === "bhA" ? "A" : v === "bhB" ? "B" : "";
      if (bh) { const kia = bh === "A" ? "B" : "A"; ok(`${v}: thấy khách mình, không thấy khách của ${kia} hay của chủ`, ds.includes("Khách giả của " + bh) && !ds.includes("Khách giả của " + kia) && !ds.includes("Khách giả của chủ")); }
      else ok(`${v}: thấy khách của cả A, B, chủ`, ["A", "B", "chủ"].every(k => ds.includes("Khách giả của " + k)));
      await p.click('.tab[data-screen="report"]'); await ngu(300); const nut = await p.locator("#report-tools [data-go]").evaluateAll(xs => xs.map(b => b.dataset.go)), bc = await chu(p, "#screen-report"); await chup(p, "vai_" + v);
      const mong = { chu: "recon,monthly,history,ncc,opening,settings", ketoan: "recon,monthly,history,ncc", bhA: "", bhB: "" }[v];
      ok(`${v}: đúng các nút ở Báo cáo`, nut.join() === mong, nut.join() || "không có nút nào");
      if (bh) ok(`${v}: màn Báo cáo không có chữ lãi, giá vốn, Lương`, !/lãi|giá vốn|lương/i.test(bc), (bc.match(/.{0,30}(lãi|giá vốn|lương).{0,30}/i) || [])[0]);
      if (v === "ketoan") ok("ketoan: không thấy số Lương 7.777.000", !/7[.,]777[.,]000/.test(bc));
      await p.click('.tab[data-screen="today"]'); await ngu(200); const cho = await chu(p, "#today-approve");
      if (bh) ok(`${v}: không có mục Chờ duyệt`, await p.locator("#today-approve").isHidden()); else ok(`${v}: thấy khoản thu bán hàng ghi đang chờ xác nhận`, /40[.,]000/.test(cho) && await p.locator("#today-approve [data-approve]").count() > 0);
      await hoSo(p, "Khách giả của " + (bh || "A"), KH[bh || "A"]); const hs = await chu(p, "#sheet-body");
      if (bh) { ok(`${v}: hồ sơ khách không có giá vốn, lãi`, !/lãi|giá vốn/i.test(hs)); ok(`${v}: hồ sơ khách không hiện lý do, ghi chú hoàn tiền`, !/HOÀN RIÊNG/.test(hs), (hs.match(/.{0,40}HOÀN RIÊNG.{0,20}/) || [])[0]); }
      await x.ctx.close();
    }
  },
  async A2() {
    // Bán hàng đang mở app trên màn khách, chủ khóa tài khoản đó. Tab không được bấm vào, không chuyển đi.
    const x = await trinhDuyet(), p = await x.ctx.newPage(); await p.clock.install(); await p.close();
    const mo = async () => { const t = await x.tab(VAI.bhB); await t.clock.install(); await t.reload(); await vaoApp(t); await t.click('.tab[data-screen="customers"]'); return t; };
    const khoa = b => ghi(VAI.chu, `update public.profiles set is_active = ${b} where id = '${VAI.bhB}'`), thay = async t => (await chu(t, "#customer-list")).includes("Khách giả của B") && await t.locator("#screen-login").isHidden();
    let t = await mo(); await khoa(false); await t.evaluate(() => window.dispatchEvent(new Event("focus"))); await ngu(1500); ok("bấm trở lại tab: về màn đăng nhập, hết số liệu", !await thay(t)); await t.close();
    await khoa(true); t = await mo(); await khoa(false); await t.clock.fastForward("30:00"); await ngu(2500); ok("tab mở yên 30 phút: tự về màn đăng nhập", !await thay(t), await thay(t) ? "vẫn xem được danh sách khách" : "đã về đăng nhập"); await chup(t, "A2_tab_mo_yen");
    await t.close(); await khoa(true); t = await mo(); await hoSo(t, "Khách giả của B", KH.B); await khoa(false);
    const n0 = x.ghi.length; await t.locator("[data-bok]").first().click(); await ngu(2500);   // một lần ghi, máy chủ từ chối vì tài khoản đã khóa
    ok("ghi hỏng vì mất quyền: về màn đăng nhập ngay", x.ghi.length > n0 && await t.locator("#screen-login").isVisible(), await t.locator("#screen-login").isVisible() ? "đã về đăng nhập" : "vẫn ở hồ sơ khách"); await khoa(true); await x.ctx.close();
    // Ô đang gõ dở: chỉ về đăng nhập khi máy chủ nói rõ là mất quyền hoặc hết phiên; mọi lúc khác phải còn nguyên chữ.
    const y = await trinhDuyet(); let loi = null, hoiHoSo = 0; y.xen = (ten, pt) => { if (ten === "profiles" && pt === "GET") hoiHoSo++; return loi && loi(ten, pt); };
    const moGo = async uid => { const t = await y.tab(uid); await t.clock.install(); await t.reload(); await vaoApp(t); await hoSo(t, "Khách giả của B", KH.B); await t.fill("#search", "Chữ đang gõ dở"); hoiHoSo = 0; return t; };
    const con = async t => await t.locator("#screen-login").isHidden() && await t.inputValue("#search").catch(() => "") === "Chữ đang gõ dở";
    t = await moGo(VAI.bhB); await t.clock.fastForward("04:30"); await ngu(300); const n1 = hoiHoSo; await t.clock.fastForward("01:00"); await ngu(600); ok("tab để yên: chưa tới 5 phút thì chưa hỏi, tới 5 phút thì hỏi đúng một lần, chữ đang gõ còn", n1 === 0 && hoiHoSo === 1 && await con(t), `${n1}, rồi ${hoiHoSo} lần`);
    y.matMang = true; for (let i = 0; i < 6; i++) { await t.clock.fastForward("05:00"); await ngu(150); } await t.evaluate(() => window.dispatchEvent(new Event("focus"))); await ngu(500); ok("mất mạng 30 phút: không đăng xuất, chữ đang gõ còn", await con(t));
    await khoa(false); y.matMang = false; await t.clock.fastForward("05:00"); for (let i = 0; i < 12 && !await t.locator("#screen-login").isVisible(); i++) { await ngu(300); await t.clock.fastForward("00:10").catch(() => null); } ok("có mạng lại, tài khoản đã bị khóa trong lúc mất mạng: lần kiểm kế về màn đăng nhập", await t.locator("#screen-login").isVisible()); await khoa(true); await t.close();
    const jwt = () => ({ status: 401, json: { code: "PGRST301", message: "JWT expired", details: null, hint: null } });
    t = await moGo(VAI.bhB); loi = jwt; y.lamMoi = "hong"; await t.clock.fastForward("05:00"); await ngu(1500); ok("mã đăng nhập hết hạn mà máy chủ đăng nhập đang hỏng (500): chưa đăng xuất, chữ còn", await con(t));
    for (let i = 0; i < 8; i++) { await t.clock.fastForward("00:10"); await ngu(120); }   // cho thư viện thử lại xong hẳn lượt trước
    { let treo = true; const n0 = hoiHoSo; loi = async ten => { if (ten === "profiles") while (treo) await ngu(20); return null; }; await t.clock.fastForward("05:00"); await ngu(200); const n1 = hoiHoSo; await t.clock.fastForward("05:00"); await ngu(300); await t.clock.fastForward("05:00"); await ngu(300);
      ok("một lượt kiểm bị treo: không chặn các lượt sau, chữ còn", n1 > n0 && hoiHoSo > n1 && await con(t), `${n1 - n0}, rồi thêm ${hoiHoSo - n1}`); treo = false; await ngu(300); }
    y.lamMoi = null; let lan = 0; loi = ten => ten === "profiles" && ++lan === 1 ? jwt() : null; await t.clock.fastForward("05:00"); await ngu(1500); ok("mã đăng nhập hết hạn, làm mới được: dùng tiếp, chữ còn", lan === 2 && await con(t), `hỏi hồ sơ ${lan} lần`);
    loi = jwt; y.lamMoi = "het"; await t.clock.fastForward("05:00"); await ngu(2500); ok("hết phiên hẳn: về màn đăng nhập", await t.locator("#screen-login").isVisible(), await chu(t, "#login-error, #login-msg").catch(() => "")); loi = null; y.lamMoi = null; await t.close();
    // Lỗi quyền thường (việc không được làm, tài khoản vẫn tốt): kiểm một lần rồi thôi, không đăng xuất.
    t = await y.tab(VAI.bhB); await vaoApp(t); await hoSo(t, "Khách giả của B", KH.B); hoiHoSo = 0; loi = (ten, pt) => pt !== "GET" ? { status: 403, json: { code: "42501", message: "permission denied", details: null, hint: null } } : null;
    await t.locator("[data-bok]").first().click(); await ngu(2000); ok("lỗi quyền mà tài khoản vẫn tốt: kiểm hồ sơ rồi ở lại app", hoiHoSo >= 1 && await t.locator("#screen-login").isHidden() && await t.locator("#sheet").isVisible(), `kiểm ${hoiHoSo} lần`); await y.ctx.close();
  },
  async A4() {
    const x = await trinhDuyet(), hoi = []; x.xen = (ten) => { hoi.push(ten); return null; }; const p = await x.tab(VAI.mkt), vao = await vaoApp(p); await chup(p, "A4_marketing");
    ok("marketing đăng nhập: vào được danh sách khách tiềm năng", vao && (await chu(p, "body")).includes("Khách giả tiềm năng"), vao ? "vào được app" : await chu(p, "#load-error"));
    const thua = [...new Set(hoi)].filter(t => !["profiles", "marketing_prospects"].includes(t)); ok("marketing chỉ hỏi hồ sơ mình và danh sách tiềm năng", !thua.length, "còn hỏi " + thua.join(", ")); await x.ctx.close();
  },
  async R01() {
    const don = d.id("7", 1), dong = d.id("7", 2), kh = d.id("7", 3); await d.themKhach(kh, "G-R1", "Khách giả R một", VAI.bhA); await d.taoDon(VAI.chu, don, dong, kh, 1, 200000);
    const xin = async (uid, kg) => { const x = await trinhDuyet(), p = await x.tab(uid); await vaoApp(p); await hoSo(p, "Khách giả R một", kh); await p.locator(`[data-oadj="${don}"]`).first().click(); await p.click('[data-okind="entry_fix"]'); await p.waitForSelector("#oadj-fixqty"); await ngu(400);
      const o = await p.inputValue("#oadj-fixqty"), chuTam = await chu(p, "#oform-body"); await p.fill("#oadj-fixqty", String(kg)); await p.fill("#oadj-reason", "Giả: cân lại"); await chup(p, "R01_" + (uid === VAI.bhA ? "bh" : "kt")); await p.click("#oform-save"); await ngu(1500); return { x, p, o, chuTam, sau: await p.locator("#oform").isVisible() ? await chu(p, "#oform-body") : "đã lưu" }; };
    const a = await xin(VAI.bhA, 2), b = await xin(VAI.ketoan, 2);
    ok("kế toán mở Sửa ghi sai khi còn yêu cầu chờ duyệt: vẫn sửa được, và màn nói rõ đang có yêu cầu chờ", b.sau === "đã lưu" && /chờ duyệt/i.test(b.chuTam),   // chủ chọn 27/12/2026: không khóa ô
       `ô hiện ${b.o} kg, ${b.sau.slice(0, 80)}; tấm ${/chờ duyệt/i.test(b.chuTam) ? "có" : "không"} nhắc chờ duyệt`);
    const x = await trinhDuyet(), p = await x.tab(VAI.chu); await vaoApp(p); const li = p.locator("#today-approve li", { hasText: "Khách giả R một" }).filter({ has: p.locator("[data-reject]") }); await chup(p, "R01_chu"); if (await li.count()) { await li.locator("[data-approve]").first().click(); await ngu(2000); }   // sửa xong thì yêu cầu cũ có thể đã được thay, không còn để duyệt
    const no = await q(`select sum(total_outstanding) from public.receivable_balances where order_id = '${don}'`); ok("chủ duyệt nốt nếu còn yêu cầu chờ: đơn vẫn 400.000 đ", no === "400000", `nợ ${no} đ; hộp hỏi: ${await p.locator("[role=dialog]:visible").count() ? "có" : "không"}`);
    for (const y of [a.x, b.x, x]) await y.ctx.close();
  },
  async R04() {
    // Tab 1 bị buộc đăng nhập lại (chủ đổi vai), máy chủ trả lời đăng xuất chậm 10 giây. Trong lúc chờ, tab 2 đăng nhập phiên mới.
    const chay = async (vaoLai, cham) => { const x = await trinhDuyet(); x.cham = cham; const t1 = await x.tab(VAI.bhA); await vaoApp(t1);
      const t2 = await x.ctx.newPage(); await t2.goto(`http://localhost:${PORT}/icons/logo.png`);
      await ghi(VAI.chu, `update public.profiles set role = 'accountant' where id = '${VAI.bhA}'`); await t1.evaluate(() => window.dispatchEvent(new Event("focus")));
      for (let i = 0; i < 100 && !x.logout; i++) await ngu(20); for (let i = 0; i < 25 && await phienLuu(t2); i++) await ngu(20);
      const conCu = await phienLuu(t2); let vao2 = null;
      if (vaoLai) { x.vao = vaoLai; await t2.goto(`http://localhost:${PORT}/`); await t2.waitForSelector("#screen-login:not([hidden])"); await t2.fill("#login-email", "nguoi@vidu.test"); await t2.fill("#login-password", "mat-khau-gia"); await t2.click("#login-submit");   // tab 2 đăng nhập thật qua màn đăng nhập
        for (let i = 0; i < 100 && await phienLuu(t2) !== vaoLai; i++) await ngu(20); vao2 = await phienLuu(t2) === vaoLai; }
      await ngu(4500); const con = await phienLuu(t2); await ghi(VAI.chu, `update public.profiles set role = 'sales' where id = '${VAI.bhA}'`); const dn = await t1.locator("#screen-login").isVisible(); await x.ctx.close(); return { con, conCu, dn, vao2 }; };
    let r = await chay(VAI.ketoan, 10000); ok("tab 2 vừa đăng nhập tài khoản khác: phiên mới còn nguyên", r.con === VAI.ketoan, `phiên lưu: ${r.con === VAI.ketoan ? "còn" : "bị xóa"}; tab 2 lúc đầu ${r.vao2 ? "đăng nhập được" : "chưa đăng nhập được"}`);
    r = await chay(VAI.bhA, 10000); ok("tab 2 đăng nhập lại cùng tài khoản: phiên mới còn nguyên", r.con === VAI.bhA, (r.con ? "còn" : "bị xóa") + (r.vao2 ? "" : "; tab 2 chưa đăng nhập được"));
    r = await chay(null, 10000); ok("không có tab nào khác: phiên cũ bị xóa, về màn đăng nhập", r.con === null && r.dn, `phiên ${r.con ? "còn" : "đã xóa"}`);
    // Tab 2 đã đăng nhập xong TRƯỚC khi tab 1 biết phải đăng nhập lại (kiểm vai trả lời chậm): tab 1 không được đăng xuất phiên của tab 2.
    { const x = await trinhDuyet(), t1 = await x.tab(VAI.bhA); await vaoApp(t1); const t2 = await x.ctx.newPage(); await t2.goto(`http://localhost:${PORT}/icons/logo.png`); let giu = true, hoi = 0;
      x.xen = async (ten, pt, than, uid) => { if (ten !== "profiles" || uid !== VAI.bhA || !giu) return null; hoi++; while (giu) await ngu(20); return null; };
      await ghi(VAI.chu, `update public.profiles set role = 'accountant' where id = '${VAI.bhA}'`); await t1.evaluate(() => window.dispatchEvent(new Event("focus"))); for (let i = 0; i < 100 && !hoi; i++) await ngu(20);
      await t2.evaluate(s => localStorage.setItem("sb-mock-auth-token", s), JSON.stringify(phienMoi(VAI.ketoan))); giu = false; await ngu(2500); const con = await phienLuu(t2);
      ok("tab 2 đăng nhập xong trước khi tab 1 bị buộc đăng nhập lại: phiên tab 2 còn, không gọi đăng xuất", hoi > 0 && con === VAI.ketoan && x.logout === 0, `${con === VAI.ketoan ? "còn" : "bị xóa"}, đăng xuất ${x.logout} lần`);
      await ghi(VAI.chu, `update public.profiles set role = 'sales' where id = '${VAI.bhA}'`); await x.ctx.close(); }
  },
  async C1() {
    const x = await trinhDuyet(), a = await x.tab(VAI.chu); await vaoApp(a); const b = await x.tab(); await vaoApp(b); await noDauKy(a); await noDauKy(b);
    const id = NODK.A; await b.click(`[data-od-edit="${id}"]`); await a.click(`[data-od-edit="${id}"]`); await a.selectOption("#od-e-src", "bank"); await a.click("[data-od-esave]"); await ngu(1500);
    await b.fill("#od-e-ev", "Ghi chú tab B giả"); await b.click("[data-od-esave]"); await ngu(1500); const r = await q(`select evidence_source || ' / ' || evidence_note from public.receivables where id = '${id}'`); await chup(b, "C1");
    ok("tab A đổi nguồn thành sao kê, tab B chỉ sửa ghi chú: nguồn của tab A còn nguyên", r.startsWith("bank"), `${r}; tab B báo: ${(await chu(b, "#screen-opening")).match(/Đã sửa[^\n]*/) || ""}`); await x.ctx.close();
  },
  async C2() {
    // Bốn ca: máy khác bỏ với lý do khác lúc lệnh của tab này mất phản hồi; lệnh của chính tab này có hiệu lực mà mất phản hồi;
    // lệnh đầu về muộn, bấm lại với lý do khác; máy khác bỏ xong trước khi tab này bấm.
    const MOT = "Lý do giả của tab A", KHAC = "Lý do giả của máy khác", mat = { status: 504, json: { message: "hết giờ" } }, NHAM = /lệnh bỏ trước đã có hiệu lực/;
    const bo = (id, ly) => lam(VAI.chu, `select public.hh86_bo_no_dau_ky('${id}', '${ly}')`);
    const khoan = async n => { const kh = d.id("8", n), op = d.id("9", n); await d.themKhach(kh, "G-C2" + n, "Khách giả C hai " + n, VAI.bhA); await lam(VAI.chu, `select public.hh86_ghi_no_dau_ky('${op}', '${kh}', ${50000 + n}, private.vn_today(), private.vn_today(), 'bank', 'Sao kê giả')`); return q(`select id from public.receivables where req_id = '${op}'`); };
    const mo = async id => { const x = await trinhDuyet(), a = await x.tab(VAI.chu); await vaoApp(a); await noDauKy(a); await a.click(`[data-od-void="${id}"]`); return { x, a }; };
    const gui = async (a, id, ly) => { await a.fill("#od-v-reason", ly); await a.click(`[data-od-vsave="${id}"]`); await ngu(2000); return chu(a, "#screen-opening [data-od-notice], #screen-opening [data-od-error]"); };
    let id = await khoan(1), { x, a } = await mo(id), lan = 0; x.xen = async ten => { if (ten !== "hh86_bo_no_dau_ky" || lan++) return null; await bo(id, KHAC); return mat; };
    let m = await gui(a, id, MOT); await chup(a, "C2"); ok("lệnh của tab A chưa ghi, máy khác đã bỏ với lý do khác: nói bỏ ở nơi khác, kèm đúng lý do", !NHAM.test(m) && /nơi khác/.test(m) && m.includes(KHAC), m); await x.ctx.close();
    id = await khoan(2); ({ x, a } = await mo(id)); lan = 0; x.xen = async ten => { if (ten !== "hh86_bo_no_dau_ky" || lan++) return null; await bo(id, MOT); return mat; };
    m = await gui(a, id, "  " + MOT + " "); ok("lệnh của chính tab này đã có hiệu lực, mất phản hồi: nói lệnh trước đã có hiệu lực", NHAM.test(m), m); await x.ctx.close();
    id = await khoan(3); ({ x, a } = await mo(id)); lan = 0; x.xen = async ten => { if (ten !== "hh86_bo_no_dau_ky") return null; if (!lan++) return mat; await bo(id, MOT); return null; };
    await gui(a, id, MOT); m = await gui(a, id, "Lý do đã gõ lại"); ok("lệnh đầu của tab này về muộn, bấm lại với lý do khác: vẫn nhận ra lệnh trước của mình", lan === 2 && NHAM.test(m), `gửi ${lan} lần: ${m}`); await x.ctx.close();
    id = await khoan(4); ({ x, a } = await mo(id)); await bo(id, KHAC); m = await gui(a, id, MOT); ok("máy khác đã bỏ trước, tab này bấm bỏ và bị từ chối: nói bỏ ở nơi khác, kèm đúng lý do", !NHAM.test(m) && /nơi khác/.test(m) && m.includes(KHAC), m); await x.ctx.close();
  },
  async C4() {
    const x = await trinhDuyet(), p = await x.tab(VAI.chu); await vaoApp(p); await hoSo(p, "Khách giả của A", KH.A); await p.locator("[data-duse]").first().click(); await p.waitForSelector("#duse:not([hidden])"); const so = await p.inputValue("#duse-amount");
    await ghi(VAI.chu, `insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status) values ('${KH.A}', 'deposit', '${COC.A}', 100000, 'cash', 'Giả', 'approved')`);
    await p.click("#duse-save"); await ngu(1500); const m = await chu(p, "#duse-error, #duse-moved"); await chup(p, "C4");
    ok("máy khác vừa hoàn 100.000 từ khoản cọc: app báo số đã đổi, mở lại ô", /đã đổi|mở lại/i.test(m), `ô ${so} đ, báo: ${m}`); await x.ctx.close();
  },
};
(async () => {
  await d.dung(); const srv = taoMay(); await new Promise(r => srv.listen(PORT, r)); browser = await chromium.launch();
  const chon = (process.env.MUC || "").split(",").filter(Boolean);
  for (const [t, f] of Object.entries(CA)) { if (chon.length && !chon.includes(t)) continue; muc = t; try { await f(); } catch (e) { ok("bài chạy được tới cuối (hỏng ở đây là lỗi của bài thử, phải xem lại)", false, e.message); } }
  console.log("\nAPP: " + Object.entries(kq).map(([m, x]) => `${m} ${x.hong ? "CÒN LỖI" : "đạt"} (${x.dat}/${x.dat + x.hong})`).join(", "));
  await browser.close(); srv.close(); cua.dong(); process.exitCode = Object.values(kq).some(x => x.hong) ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
