// BỘ THỬ CỐ ĐỊNH "Gõ số nào, tiền theo số đó" của màn Nhập đơn (28/12/2026, sau lỗi giá iPhone, C05, N01). SỬA MÀN NHẬP ĐƠN THÌ PHẢI CHẠY BỘ NÀY.
// App THẬT, PostgreSQL THẬT (cụm tạm) qua scripts/rest_that.cjs, bốn máy: Chrome 390, Chrome 1440, Chrome 390 CHẠM cảm ứng (cham390), WebKit thật (cùng nhân với Safari trên iPhone).
// Gõ bằng phím thật, bấm bằng chuột thật: không gán value, không gọi focus() hay blur(). Tám ô x bốn cách rời ô:
//   cham: chạm ô khác rồi Lưu · luu: con trỏ còn trong ô, bấm thẳng Lưu · enter: bấm Enter rồi Lưu · khong: không rời ô (iPhone chạm Lưu mà ô vẫn giữ con trỏ).
// cham390 (N06): mọi cú bấm là chạm cảm ứng thật của trình duyệt (touchstart, touchend, con trỏ kiểu "touch"), bài tự kiểm lại điều đó. WebKit trên máy này chỉ có chuột: lệnh chạm
// gửi vào vẫn ra "mouse", nên chạm trên Safari và iPhone thật CHƯA CHẠY; dòng kết quả luôn ghi rõ.
// Mỗi ca so số TÍNH TAY (bảng CA dưới đây, không gọi hàm nào của app) với: màn đang hiện lúc còn gõ, màn sau khi rời ô, nội dung gửi, bản ghi trong PostgreSQL,
// công nợ trong PostgreSQL và công nợ app hiện sau khi lưu. Cuối bài chạy hh86_tu_kiem trên các đơn vừa tạo. "Trả ngay" tự điền vừa đổi mà bấm thẳng Lưu: phải dừng, báo số cũ và mới, 0 lệnh ghi.
// Chạy: bash scripts/thu_go_so_nhap_don.sh     (MAY=chrome390,chrome1440,webkit; CA=luong/luu,...; HH86_APP=<thư mục app> để thử bản app khác)
const http = require("http"), fs = require("fs"), crypto = require("crypto"), { spawn, spawnSync } = require("child_process");
const { chromium } = require("playwright");
const { taoMay, today, U } = require("./mock_bo_cuc.cjs");
const moCua = require("./rest_that.cjs");
if (!process.env.PG_PSQL) { console.log("BỎ QUA: chạy qua bash scripts/thu_go_so_nhap_don.sh"); process.exit(77); }
const cua = moCua(JSON.parse(process.env.PG_PSQL)), q = cua.q, PORT = Number(process.env.CONG) || 8881, WD = PORT + 1;
const MAY = (process.env.MAY || "chrome390,chrome1440,cham390,webkit").split(","), CHI = (process.env.CA || "").split(",").filter(Boolean);
let dat = 0, hong = 0; const ket = {}; let nay = "";
const ok = (ten, dung, them) => { const k = ket[nay.split(" ")[0]] = ket[nay.split(" ")[0]] || [0, 0]; if (dung) { dat++; k[0]++; } else { hong++; k[1]++; console.log(`KHÔNG ĐẠT: ${nay}: ${ten}`, them === undefined ? "" : JSON.stringify(them).slice(0, 700)); } };
const bang = (ten, co, dung) => ok(ten, JSON.stringify(co) === JSON.stringify(dung), { co, dung });
const nghi = ms => new Promise(r => setTimeout(r, ms));
const cho = async (viec, ten, lan = 100) => { for (let i = 0; i < lan; i++) { const v = await viec().catch(() => null); if (v) return v; await nghi(80); } throw new Error("chờ quá lâu: " + ten); };

// ---------- Bảng số tính tay ----------
// Đơn gốc: 2 kg x 100.000, giá vốn 60.000, thu thêm 4,5%, Trả ngay tự điền, tiền mặt.
//   tiền hàng 200.000 · thu thêm 9.000 · tổng 209.000 · lãi 200.000 - 120.000 = 80.000 · trả 209.000 · còn nợ 0.
const GOC = { tien: 200000, hang: 200000, phu: 9000, tong: 209000, lai: 80000, tra: 209000, no: 0, kg: 2, gia: 100000, von: 60000, bp: 450, ck: 0, cuoc: null, phi: 0 };
const O = { luong: '[data-qty="0"]', gia: '[data-price="0"]', von: '[data-cost="0"]', phu: "#surcharge-rate", ck: "#order-discount", cuoc: "#shipping-cost", phi: "#exp-amount", tra: "#paid-amount", noi: "#delivery-place" };
// ô: [chữ gõ, chữ phải hiện trong ô, các số khác đơn gốc, ô chạm sang]
const CA = {
  luong: ["3.5", "3.5", { kg: 3.5, tien: 350000, hang: 350000, phu: 15750, tong: 365750, lai: 140000, tra: 365750 }, O.gia],   // 3,5 x 100.000; 4,5% = 15.750; vốn 210.000
  gia: ["123456", "123.456", { gia: 123456, tien: 246912, hang: 246912, phu: 11111, tong: 258023, lai: 126912, tra: 258023 }, O.luong],   // 4,5% = 11.111,04
  von: ["71000", "71.000", { von: 71000, lai: 58000 }, O.noi],   // 200.000 - 142.000
  phu: ["3.25", "3.25", { bp: 325, phu: 6500, tong: 206500, tra: 206500 }, O.noi],
  ck: ["15000", "15.000", { ck: 15000, hang: 185000, phu: 8325, tong: 193325, lai: 65000, tra: 193325 }, O.noi],   // 4,5% của 185.000
  cuoc: ["25000", "25.000", { cuoc: 25000, lai: 55000 }, O.noi],
  phi: ["12000", "12.000", { phi: 12000, lai: 68000 }, O.noi],
  tra: ["150000", "150.000", { tra: 150000, no: 59000 }, O.noi],
};
const CACH = ["cham", "luu", "enter", "khong"];

// ---------- Máy chủ: trang app + cửa PostgreSQL ----------
const doc = r => new Promise(x => { let s = ""; r.on("data", d => { s += d; }); r.on("end", () => x(s)); });
let tre = 0;   // ms chờ mỗi lệnh ghi: máy chủ thật ở xa, cú bấm thứ hai rơi vào lúc đang gửi chứ không vào màn "Đã lưu" (chỉ mục C07 đặt)
const loiMay = { giu: null, mat: null, docHong: null };   // giu: lệnh ghi Cài đặt chờ tới khi lời hứa này xong; mat: tên bảng mà máy chủ ghi xong rồi trả lời 504 (một lần); docHong: tên bảng, ghi thành công vào bảng đó lúc hoàn tất đơn thì mọi lần đọc sau trả lỗi 500
const ghi = [];   // mọi lệnh ghi app gửi: { ten, pt, than, status }
const MAU = `(() => { const n = Math.floor(Date.now() / 1000); localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "${U}" } }));
  window.loiTrang = []; addEventListener("error", e => loiTrang.push(e.message)); addEventListener("unhandledrejection", e => loiTrang.push(String(e.reason)));
  const that = window.fetch; window.fetch = async (u, o = {}) => { const r0 = u instanceof Request ? u : new Request(u, o); if (!r0.url.startsWith("https://mock.supabase.co/")) return that(u, o);
    const r = await that("/__cua", { method: "POST", body: JSON.stringify({ url: r0.url, pt: r0.method, than: ["GET", "HEAD"].includes(r0.method) ? null : await r0.text(), dau: Object.fromEntries(r0.headers) }) }), x = await r.json();
    return new Response(r0.method === "HEAD" ? null : x.body, { status: x.status, headers: x.headers }); }; })();`;
const tep = taoMay(), may = http.createServer(async (rq, rs) => {
  if (rq.url === "/__cua") {
    const x = JSON.parse(await doc(rq)), u = new URL(x.url), tra = k => { rs.setHeader("content-type", "application/json"); rs.end(JSON.stringify({ status: k.status || 200, headers: Object.assign({ "content-type": "application/json" }, k.headers), body: JSON.stringify(k.json === undefined ? null : k.json) })); };
    if (u.pathname.startsWith("/auth/v1/user")) return tra({ json: { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return tra({ json: {} });
    const rt = { request: () => ({ url: () => x.url, method: () => x.pt, headers: () => x.dau, postDataJSON: () => x.than ? JSON.parse(x.than) : null }), fulfill: async k => tra(k) };
    try { if (loiMay.docHong === true && x.pt === "GET") return tra({ status: 500, json: { message: "đọc hỏng (giả)" } }); if (tre && x.pt !== "GET" && x.pt !== "HEAD") await nghi(tre); if (loiMay.giu && x.pt === "PATCH" && u.pathname.endsWith("/settings")) await loiMay.giu; const y = cua.xuLy(rt), kq = await y.chay(U); if (x.pt !== "GET" && x.pt !== "HEAD" && !u.pathname.includes("/rpc/")) ghi.push({ ten: y.ten, pt: x.pt, than: y.than, status: loiMay.mat === y.ten && x.pt === "POST" ? 504 : kq.status }); if (loiMay.docHong === y.ten && kq.status < 300 && (y.ten === "orders" ? x.pt === "PATCH" : x.pt === "POST")) loiMay.docHong = true; if (loiMay.mat === y.ten && x.pt === "POST") { loiMay.mat = null; return tra({ status: 504, json: { message: "Gateway Timeout" } }); } return void await cua.tra(rt, kq); }
    catch (e) { return tra({ status: 500, json: { message: e.message } }); }
  }
  if (rq.url === "/" || rq.url === "/index.html") { const g = rs.end.bind(rs); rs.end = b => g(String(b).replace(/<head[^>]*>/, m => `${m}<script>${MAU}</script>`)); }
  tep.emit("request", rq, rs);
});

// ---------- Hai tay lái: Chrome (Playwright) và WebKit (WebDriver). Cùng một bộ việc: bam, go, phim, js. ----------
const tam = async (p, s) => { await p.locator(s).scrollIntoViewIfNeeded(); const b = await p.locator(s).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
// Phím tắt thật: ctrl("a" | "c" | "v"); xoa: vào ô, bôi đen hết, phím xóa.
const phimChrome = p => ({ ctrl: k => p.keyboard.press("Control+" + k.toUpperCase()), xoa: async s => { await p.focus(s); await p.keyboard.press("Control+A"); await p.keyboard.press("Delete"); } });
// Nhấn rồi giữ, dời, thả từng bước một (C10): nhan(ô), doi(ô, lệch x, lệch y), tha(). lap: có tạo được phím tự lặp hay không.
const phimTay = p => ({ lap: true, phimXuong: k => p.keyboard.down(k), phimLen: k => p.keyboard.up(k), tab: () => p.keyboard.press("Tab") });
const diem = async (p, s) => { const b = await p.locator(s).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function laiChrome(w) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, locale: "vi-VN" }), p = await c.newPage(); p.setDefaultTimeout(8000);
  return { mo: () => p.goto(`http://localhost:${PORT}/`), bam: s => p.click(s), chon: (s, v) => p.selectOption(s, v), js: (than, ...a) => p.evaluate(([t, a]) => new Function(t).apply(null, a), [than, a]),
    // Hai cú bấm vào đúng một điểm, cách nhau ms (đo từ lúc nhấn tới lúc nhấn), như tay người: không chờ nút sáng, không tìm lại nút (N03).
    dup: async (s, ms) => { const [x, y] = await tam(p, s); await p.mouse.move(x, y); const t0 = Date.now(); await p.mouse.down({ clickCount: 1 }); await p.mouse.up({ clickCount: 1 }); await nghi(Math.max(0, ms - (Date.now() - t0))); await p.mouse.down({ clickCount: 2 }); await p.mouse.up({ clickCount: 2 }); },
    go: async (s, c) => { await p.click(s); await p.keyboard.press("Control+A"); await p.keyboard.type(c); }, them: c => p.keyboard.type(c), enter: () => p.keyboard.press("Enter"), ...phimChrome(p), ...phimTay(p), dong: () => b.close(),
    nhan: async s => { await p.mouse.move(...await diem(p, s)); await p.mouse.down(); }, doi: async (s, dx, dy) => { const [x, y] = await diem(p, s); await p.mouse.move(x + dx, y + dy, { steps: 3 }); }, tha: () => p.mouse.up(),
    phai: async s => { await p.mouse.move(...await diem(p, s)); await p.mouse.down({ button: "right" }); await p.mouse.up({ button: "right" }); } };
}
// Điện thoại cảm ứng: chạm thật, không có chuột. go chạm vào ô rồi gõ; dup là chạm đúp vào một điểm.
async function laiCham() {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN", hasTouch: true, isMobile: true }), p = await c.newPage(); p.setDefaultTimeout(8000);
  await p.addInitScript(() => { window.cuCham = { touch: 0, khac: 0 }; addEventListener("pointerdown", e => { if (e.isTrusted) cuCham[e.pointerType === "touch" ? "touch" : "khac"]++; }, true); });
  const cdp = await c.newCDPSession(p), gui = (type, ds) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: ds }); let ngon = null;
  return { ...phimTay(p), nhan: async s => { const [x, y] = await diem(p, s); ngon = { x, y, id: 0 }; await gui("touchStart", [ngon]); }, doi: async (s, dx, dy) => { const [x, y] = await diem(p, s); ngon = { x: x + dx, y: y + dy, id: 0 }; await gui("touchMove", [ngon]); }, tha: () => gui("touchEnd", []), huy: () => gui("touchCancel", []),
    nhan2: async () => { await gui("touchStart", [ngon, { x: 6, y: 300, id: 1 }]); await nghi(40); await gui("touchEnd", [ngon]); },
    cham: true, mo: () => p.goto(`http://localhost:${PORT}/`), bam: s => p.tap(s), chon: (s, v) => p.selectOption(s, v), js: (than, ...a) => p.evaluate(([t, a]) => new Function(t).apply(null, a), [than, a]),
    dup: async (s, ms) => { const [x, y] = await tam(p, s), t0 = Date.now(); await p.touchscreen.tap(x, y); await nghi(Math.max(0, ms - (Date.now() - t0))); await p.touchscreen.tap(x, y); },
// Máy chạm ba chỗ liền nhau trong 0,1 giây thì Chrome có khi để vùng chọn ở ô khác, Ctrl+A không chọn chữ của ô này và gõ "3" thành "31". Người thật không chạm nhanh vậy: chờ, chạm lại, chọn đủ chữ rồi mới gõ.
    go: async (s, c) => { for (let i = 0; ; i++) { await p.tap(s); await p.keyboard.press("Control+A"); if (await p.evaluate(s => { const e = document.querySelector(s); return document.activeElement === e && (e.selectionStart === null || (e.selectionStart === 0 && e.selectionEnd === (e instanceof HTMLInputElement ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(e) : e.value).length)); }, s)) break; if (i === 3) throw new Error("không chọn được chữ trong " + s); await nghi(450); } await p.keyboard.type(c); }, them: c => p.keyboard.type(c), enter: () => p.keyboard.press("Enter"), ...phimChrome(p), dong: () => b.close() };
}
async function laiWebkit() {
  const MB = ["/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser", "/usr/lib/x86_64-linux-gnu/webkitgtk-6.0/MiniBrowser"].find(x => fs.existsSync(x));
  if (spawnSync("which", ["WebKitWebDriver"]).status || !MB || !process.env.DISPLAY) return null;
  const goi = (pt, duong, than) => new Promise((r, x) => { const y = http.request({ port: WD, method: pt, path: duong, headers: { "content-type": "application/json" } }, async a => { const j = JSON.parse(await doc(a)); a.statusCode < 300 ? r(j.value) : x(new Error(j.value.error + ": " + j.value.message)); }); y.on("error", x); y.end(than ? JSON.stringify(than) : undefined); });
  const wd = spawn("WebKitWebDriver", ["--port=" + WD], { stdio: "ignore", env: Object.assign({}, process.env, { WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: "1", LIBGL_ALWAYS_SOFTWARE: "1" }) });
  await cho(() => goi("GET", "/status"), "WebKitWebDriver"); const s = "/session/" + (await goi("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: MB, args: ["--automation"] } } } })).sessionId;
  const js = (c, ...a) => goi("POST", s + "/execute/sync", { script: c, args: a }), nhan = ks => goi("POST", s + "/actions", { actions: [{ type: "key", id: "phim", actions: ks }] }), phim = k => [{ type: "keyDown", value: k }, { type: "keyUp", value: k }];
  const bam = async o => { await cho(() => js("const e=document.querySelector(arguments[0]);if(!e||e.disabled||!e.getClientRects().length)return false;e.scrollIntoView({block:'center'});return true", o), "nút " + o);
    const id = Object.values(await goi("POST", s + "/element", { using: "css selector", value: o }))[0]; return goi("POST", `${s}/element/${id}/click`, {}); };
  const chon = async (o, v) => { await js("document.querySelector(arguments[0]).scrollIntoView({block:'center'})", o); const id = Object.values(await goi("POST", s + "/element", { using: "css selector", value: `${o} option[value="${v}"]` }))[0]; await goi("POST", `${s}/element/${id}/click`, {}); };
  const ctrl = k => nhan([{ type: "keyDown", value: "\uE009" }, ...phim(k), { type: "keyUp", value: "\uE009" }]);
  const them = async c => { for (const k of c) await nhan(phim(k)); await nghi(60); };
  // Hai cú nằm trong một chuỗi lệnh: trình duyệt tự giữ nhịp, không phụ thuộc đường gọi.
  const dup = async (o, ms) => { await js("document.querySelector(arguments[0]).scrollIntoView({block:'center'})", o); const [x, y] = await js("const b=document.querySelector(arguments[0]).getBoundingClientRect();return [Math.round(b.x+b.width/2),Math.round(b.y+b.height/2)]", o);
    const cu = [{ type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }]; await goi("POST", s + "/actions", { actions: [{ type: "pointer", id: "chuot", parameters: { pointerType: "mouse" }, actions: [{ type: "pointerMove", duration: 0, x, y }, ...cu, { type: "pause", duration: ms }, ...cu] }] }); };
  const PHIM = { Shift: "\uE008", Control: "\uE009", Alt: "\uE00A", Meta: "\uE03D", Enter: "\uE007", Tab: "\uE004", Escape: "\uE00C" }, chuot = ds => goi("POST", s + "/actions", { actions: [{ type: "pointer", id: "chuot", parameters: { pointerType: "mouse" }, actions: ds }] });
  const toa = (o, dx = 0, dy = 0) => js("const b=document.querySelector(arguments[0]).getBoundingClientRect();return [Math.round(b.x+b.width/2+arguments[1]),Math.round(b.y+b.height/2+arguments[2])]", o, dx, dy), toi = async (...a) => { const [x, y] = await toa(...a); return { type: "pointerMove", duration: 0, x, y }; };
  const tay = { phimXuong: k => nhan([{ type: "keyDown", value: PHIM[k] || k }]), phimLen: k => nhan([{ type: "keyUp", value: PHIM[k] || k }]), tab: () => nhan(phim(PHIM.Tab)), nhan: async o => chuot([await toi(o), { type: "pointerDown", button: 0 }]), doi: async (...a) => chuot([await toi(...a)]), tha: () => chuot([{ type: "pointerUp", button: 0 }]) };
  return { ...tay, mo: () => goi("POST", s + "/url", { url: `http://localhost:${PORT}/` }), bam, dup, chon, js, them, enter: () => them("\uE007"), ctrl, xoa: async o => { await bam(o); await ctrl("a"); await them("\uE017"); },
    go: async (o, c) => { await bam(o); await ctrl("a"); await them(c); }, dong: async () => { await goi("DELETE", s).catch(() => null); wd.kill(); } };
}

(async () => {
  await q(`insert into auth.users (id, email) values ('${U}', 'chu@vidu.test'); insert into public.profiles (id, full_name, role) values ('${U}', 'Chủ (giả)', 'owner');
    insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g', 'Nhóm giả', 7, 7);
    insert into public.products (sku, name, base_unit) values ('G-1', 'Hàng giả một', 'kg'), ('G-2', 'Hàng giả chưa có giá', 'kg');
    insert into public.group_prices (group_code, sku, price, effective_from) values ('g', 'G-1', 100000, '2026-01-01');
    insert into public.product_costs (sku, cost, effective_from) values ('G-1', 60000, '2026-01-01'), ('G-2', 60000, '2026-01-01')`);
  await new Promise(r => may.listen(PORT, r));
  let n = 0;
  for (const m of MAY) {
    nay = m; const t = m === "webkit" ? await laiWebkit() : m === "cham390" ? await laiCham() : await laiChrome(Number(m.replace("chrome", "")));
    if (!t) { console.log("BỎ QUA webkit: máy này chưa có WebKit (gói webkit2gtk-driver, xvfb, openbox)"); ket.webkit = null; continue; }
    if (m === "webkit") console.log("WebKit:", await t.js("return navigator.userAgent"));
    const so = s => Number(String(s).replace(/−/g, "-").replace(/[^\d-]/g, ""));
    const chu = s => t.js("const e=document.querySelector(arguments[0]);return e&&e.getClientRects().length?e.innerText:''", s), dungO = s => t.js("return document.activeElement===document.querySelector(arguments[0])", s);
    const hien = s => t.js('const e=document.querySelector(arguments[0]);return Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").get.call(e)', s);
    const thay = s => t.js("const e=document.querySelector(arguments[0]);return !!e&&e.getClientRects().length>0", s);
    // Mọi con số tiền đang hiện trên màn. tongLuu: tổng ngay cạnh nút Lưu; màn rộng app cố ý ẩn dòng này (styles.css) vì tổng đã hiện ngay phía trên.
    const RONG = m === "chrome1440", canhLuu = v => RONG ? null : v;
    const man = async () => ({ tien: so(await chu("#order-lines .line-amount b")), hang: so(await chu("#goods-total")), phu: so(await chu("#surcharge-total")), tong: so(await chu("#grand-total")), tongLuu: await thay("#save-total b") ? so(await chu("#save-total b")) : null, lai: so(await chu("#totals [data-profit-total]")), tra: await thay(O.tra) ? so(await hien(O.tra)) : null });
    const manDung = d => ({ tien: d.tien, hang: d.hang, phu: d.phu, tong: d.tong, tongLuu: canhLuu(d.tong), lai: d.lai, tra: d.tra });
    // Dựng đơn bằng bấm chuột. x: { sp, lan: số kg, bp, tra: "tu dong" | số gõ tay | null, cuoc, von }
    async function dung(x = {}) {
      const kh = crypto.randomUUID(), ten = "Khách giả " + (++n);
      await q(`insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values ('${kh}', 'G-${n}', '${ten}', 'g', '${U}', '0900 000 001', 'active', ${x.bp ?? 450})`);
      await t.mo(); await cho(() => t.js('return !document.getElementById("app-shell").hidden'), "app mở"); await t.bam('.tab[data-screen="order"]'); await t.bam("#pick-customer"); await t.bam(`#picker-list [data-pick="${kh}"]`);
      for (let i = 0; i < (x.lan || 2); i++) await t.bam(`#product-buttons [data-sku="${x.sp || "G-1"}"]`);
      if (x.cuoc) await t.chon("#shipping-payer", "shop"); if (x.von) await t.bam('[data-ctoggle="0"]');
      if (x.tra !== null) { await t.bam("#paid-now"); await t.bam('#paid-method [data-pm="cash"]'); if (x.tra) { await t.go(O.tra, x.tra); await t.bam(O.noi); } }
      ghi.length = 0; return { kh, ten };
    }
    const luu = async cach => { if (cach === "khong") await t.js('document.getElementById("save-order").click()'); else await t.bam("#save-order"); await nghi(150); };
    // Bấm Lưu tới khi xong. dung: phải dừng một lần với [số cũ, số mới]. hoi: phải hỏi khoản chi phí đang gõ.
    async function luuHet(cach, { dung, hoi }) {
      await luu(cach);
      if (dung) { const l = await chu("#save-error"); ok(`bấm Lưu: dừng, báo ${dung[0]} thành ${dung[1]}, 0 lệnh ghi`, !ghi.length && l.includes(dung[0]) && l.includes(dung[1]) && /Chưa lưu gì/.test(l) && await hien(O.tra) === dung[1], [ghi.map(g => g.ten), l]); if (!ghi.length) { await nghi(700); await luu(cach); } }   // chủ đọc lời báo rồi mới bấm lại; bấm ngay trong 600 ms là bấm đúp, thử riêng ở "C07"
      if (hoi) { const l = await chu("#exp-ask"); ok("bấm Lưu: hỏi khoản chi phí đang gõ, 0 lệnh ghi", !ghi.length && l.includes(hoi), [ghi.map(g => g.ten), l]); await nghi(700); await t.bam("#exp-ask-yes"); }
      await cho(() => thay("#saved"), "lưu xong").catch(async () => ok("lưu xong", false, [await chu("#save-error"), ghi.map(g => g.ten + g.status)]));
    }
    // N04 (29/12/2026): đọc ĐÚNG ô công nợ trên thẻ khách, cả ô phải là một số tiền "1.234.567 đ" hoặc đúng chữ "Không nợ"; so bằng tuyệt đối. Trước đây bài gom mọi chữ số
    // trên cả thẻ rồi tìm chuỗi con: nợ 2.090.000 vẫn "chứa" 209000, số điện thoại hay tên khách có số cũng qua được. no: null là không đọc được, không bao giờ bằng số nào.
    const docNo = async id => { const o = await t.js(`const li=document.querySelector('#customer-list [data-id="'+arguments[0]+'"]');if(!li)return null;const x=li.querySelector(".cells")?[li.querySelector(".cells > .n")]:[li.querySelector(".card-top > .card-name + *")];
        return x[0]&&x[0].getClientRects().length?x[0].innerText:null`, id), c = String(o ?? "").replace(/\s+/g, " ").trim(); return { o, no: c === "Không nợ" ? 0 : /^\d{1,3}(\.\d{3})* đ$/.test(c) ? Number(c.replace(/\D/g, "")) : null }; };
    // Ca kiểm âm: cố ý làm sai ô công nợ trên màn (gấp 10, thừa số, bằng 0, mất ô, số đúng nằm ở tên khách) thì chính cách đọc trên phải bắt được. Xong thì trả lại như cũ.
    const daKiemAm = new Set(), kiemAm = async (k, no) => {
      const dat = (chu, ten) => t.js(`const li=document.querySelector('#customer-list [data-id="'+arguments[0]+'"]'),o=li.querySelector(".cells > .n")||li.querySelector(".card-top > .card-name + *"),n=li.querySelector(".card-name, .nm b");
        if(!window.goc)window.goc=[o.innerHTML,n.textContent];if(arguments[1]===null){o.innerHTML=goc[0];n.textContent=goc[1];}else{o.textContent=arguments[1];n.textContent=arguments[2]||goc[1];}`, k.kh, chu, ten);
      const dung = no ? chuTien(no) + " đ" : "Không nợ", sai = no ? [chuTien(no * 10) + " đ", "1" + chuTien(no) + " đ", chuTien(no) + "5 đ", chuTien(no + 1) + " đ", "Không nợ", "", "Trả trước " + dung, "−" + dung] : ["1 đ", "500 đ", "209.000 đ", "", "Trả trước 209.000 đ"];
      for (const x of sai) { await dat(x, `Khách ${dung} ${no}`); const y = await docNo(k.kh); ok(`kiểm âm: ô công nợ bị sửa thành "${x}", tên khách có số đúng, thì không được coi là ${no}`, y.no !== no, y); }
      await dat(null); ok("kiểm âm: trả lại như cũ thì đọc đúng", (await docNo(k.kh)).no === no, await docNo(k.kh));
    };
    // So nội dung gửi, PostgreSQL và công nợ với số tính tay.
    async function soat(k, d, sp = "G-1") {
      const lay = b => ghi.filter(g => g.ten === b && g.pt === "POST").flatMap(g => [].concat(g.than)), o = lay("orders")[0] || {}, l = lay("order_lines"), v = lay("order_line_costs"), e = lay("order_expenses"), p = lay("payments");
      bang("nội dung gửi", { don: lay("orders").length, ck: o.discount_total || 0, cuoc: o.shipping_cost ?? null, bp: o.surcharge_bp ?? null, dong: l.map(x => [x.sku, x.qty_ordered, x.unit_price]), von: v.map(x => x.unit_cost), phi: e.map(x => x.amount), tra: p.map(x => [x.amount, x.method]) },
        { don: 1, ck: d.ck, cuoc: d.cuoc, bp: d.bpGui ?? null, dong: [[sp, d.kg, d.gia]], von: d.von === 60000 ? [] : [d.von], phi: d.phi ? [d.phi] : [], tra: d.tra === null ? [] : [[d.tra, "cash"]] });
      const db = JSON.parse(await q(`select json_build_object('don', count(*), 'tt', min(o.status), 'hang', sum(o.goods_total), 'phu', sum(o.surcharge_total), 'tong', sum(o.grand_total), 'ck', sum(o.discount_total), 'cuoc', sum(o.shipping_cost), 'bp', min(o.surcharge_bp),
          'dong', (select json_agg(json_build_array(l.qty_ordered::float8, l.unit_price, l.line_amount)) from public.order_lines l join public.orders y on y.id = l.order_id where y.customer_id = '${k.kh}'),
          'von', (select c.unit_cost from public.order_line_costs c join public.order_lines l on l.id = c.order_line_id join public.orders y on y.id = l.order_id where y.customer_id = '${k.kh}' order by c.id desc limit 1),
          'phi', (select coalesce(sum(x.amount), 0) from public.order_expenses x join public.orders y on y.id = x.order_id where y.customer_id = '${k.kh}'),
          'tra', (select sum(amount) from public.payments where customer_id = '${k.kh}' and status = 'confirmed'),
          'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances where customer_id = '${k.kh}')) from public.orders o where o.customer_id = '${k.kh}'`));
      bang("PostgreSQL và công nợ", db, { don: 1, tt: "delivered", hang: d.hang, phu: d.phu, tong: d.tong, ck: d.ck, cuoc: d.cuoc, bp: d.bp, dong: [[d.kg, d.gia, d.tien]], von: d.von, phi: d.phi, tra: d.tra, no: d.no });
      if (t.cham) { const c = await t.js("return window.cuCham"); ok("mọi cú bấm từ đầu ca là chạm cảm ứng thật, không có chuột", c.touch >= 5 && c.khac === 0, c); }
      await t.bam("#saved [data-tocustomers]"); await cho(() => chu(`#customer-list [data-id="${k.kh}"]`), "thẻ khách"); const no = await docNo(k.kh);
      ok(`ô công nợ trên thẻ khách đúng bằng ${d.no}`, no.no === d.no, no); if (!daKiemAm.has(m + !!d.no)) { daKiemAm.add(m + !!d.no); await kiemAm(k, d.no); } ok("không lỗi trang", !(await t.js("return window.loiTrang")).length, await t.js("return window.loiTrang"));
    }
    const chay = async (ten, viec) => { if (CHI.length && !CHI.some(c => ten.startsWith(c))) return; nay = `${m} ${ten}`; tre = 0; try { await viec(); } catch (e) { ok("chạy hết ca", false, String(e.message).split("\n").slice(0, 12).join(" / ")); } };

    for (const [o, [chuGo, chuHien, khac, sang]] of Object.entries(CA)) for (const cach of CACH) await chay(`${o}/${cach}`, async () => {
      const d = Object.assign({}, GOC, khac, o === "phu" ? { bpGui: khac.bp } : {}), k = await dung({ cuoc: o === "cuoc", von: o === "von" });
      bang("đơn gốc trên màn", await man(), manDung(GOC));
      await t.go(O[o], chuGo); ok("bấm một lần là con trỏ vào đúng ô", await dungO(O[o])); ok("chữ trong ô đúng như đã gõ", await hien(O[o]) === chuHien, await hien(O[o]));
      bang("đang gõ, con trỏ còn trong ô: mọi số trên màn", await man(), manDung(d));
      if (cach === "cham") { await t.bam(sang); await nghi(120); ok("chạm một lần là sang được ô kia", await dungO(sang)); }
      if (cach === "enter") { await t.enter(); await nghi(120); }
      if (cach === "khong") { await nghi(400); ok("con trỏ vẫn trong ô", await dungO(O[o])); }
      if (cach !== "luu") { bang("sau đó: mọi số trên màn", await man(), manDung(d)); ok("chữ trong ô vẫn là số đã gõ", await hien(O[o]) === chuHien, await hien(O[o])); }
      ok("chưa bấm Lưu thì chưa ghi gì", !ghi.length, ghi);
      await luuHet(cach, { dung: d.tong !== GOC.tong && cach !== "cham" ? ["209.000", chuTien(d.tong)] : null, hoi: o === "phi" ? "12.000" : null });
      await soat(k, d);
    });
    // Đúng ca Codex nêu (C05): 1 kg x 100.000, không thu thêm, Trả ngay tự điền 100.000, sửa thành 3 kg. 3 x 100.000 = 300.000; vốn 180.000; lãi 120.000.
    const BA = { kg: 3, gia: 100000, von: 60000, bp: 0, ck: 0, cuoc: null, phi: 0, tien: 300000, hang: 300000, phu: 0, tong: 300000, lai: 120000, tra: 300000, no: 0 };
    for (const cach of ["cham", "luu", "enter", "khong"]) for (const tay of [false, true]) await chay(`C05/${cach}/${tay ? "tra go tay" : "tra tu dien"}`, async () => {
      const k = await dung({ bp: 0, lan: 1, tra: tay ? "100000" : undefined }), d = tay ? Object.assign({}, BA, { tra: 100000, no: 200000 }) : BA; ok("Trả ngay là 100.000", await hien(O.tra) === "100.000", await hien(O.tra));
      await t.go(O.luong, "3"); if (cach === "cham") await t.bam(O.noi); if (cach === "enter") await t.enter(); await nghi(120);
      await luuHet(cach, { dung: !tay && cach !== "cham" ? ["100.000", "300.000"] : null }); await soat(k, d);
    });
    // N03 (29/12/2026, C07): bấm đúp thật vào Lưu lúc con trỏ còn trong ô số lượng. Bộ này trước chỉ bấm từng cú rồi chờ nên không thấy cú hai thành đồng ý.
    for (const ms of [50, 150, 300, 400]) for (const tay of [false, true]) await chay(`C07/${ms}ms/${tay ? "tra go tay" : "tra tu dien"}`, async () => {
      const k = await dung({ bp: 0, lan: 1, tra: tay ? "100000" : undefined }), d = tay ? Object.assign({}, BA, { tra: 100000, no: 200000 }) : BA; await t.go(O.luong, "3"); tre = 200; await t.dup("#save-order", ms); await nghi(500);
      if (!tay) { const l = await chu("#save-error"); ok("bấm đúp Lưu: dừng ở lời báo 100.000 thành 300.000, 0 lệnh ghi", !ghi.length && l.includes("100.000") && l.includes("300.000") && /Chưa lưu gì/.test(l), [ghi.map(g => g.ten + " " + (g.than.amount || "")), l]); if (!ghi.length) { await nghi(300); await t.bam("#save-order"); } }
      await cho(() => thay("#saved"), "lưu xong"); tre = 0; await soat(k, d);
    });
    // N02: phẩy và chấm đều là phần lẻ. 1,5 x 100.000 = 150.000; vốn 90.000; lãi 60.000.
    for (const c of ["1,5", "1.5"]) await chay(`N02/${c}`, async () => {
      const d = Object.assign({}, BA, { kg: 1.5, tien: 150000, hang: 150000, tong: 150000, lai: 60000, tra: null, no: 150000 }), k = await dung({ bp: 0, lan: 1, tra: null }); await t.go(O.luong, c); bang("còn trong ô: mọi số trên màn", await man(), manDung(d)); await luuHet("luu", {}); await soat(k, d);
    });
    await chay("N01", async () => {
      const k = await dung({ bp: 0, lan: 1, tra: null }), khoa = () => t.js('return document.getElementById("save-order").disabled'), tong = async () => { const x = await man(); return [x.tien, x.tong, x.tongLuu, await khoa()]; };
      await t.go(O.luong, "0"); bang("1 → 0 kg, còn trong ô: tổng 0, khóa Lưu", await tong(), [0, 0, canhLuu(0), true]); await t.go(O.luong, "3"); bang("0 → 3 kg, còn trong ô: tổng 300.000, Lưu mở", await tong(), [300000, 300000, canhLuu(300000), false]);
      await luuHet("luu", {}); await soat(k, Object.assign({}, BA, { tra: null, no: 300000 }));
    });
    // Lỗi giá iPhone 27/12: món chưa có giá, ô là 0, gõ 900000. 1 x 900.000; vốn 60.000; lãi 840.000.
    for (const cach of CACH) await chay(`iPhone/${cach}`, async () => {
      const d = Object.assign({}, BA, { kg: 1, gia: 900000, tien: 900000, hang: 900000, tong: 900000, lai: 840000, tra: null, no: 900000 }), k = await dung({ bp: 0, lan: 1, sp: "G-2", tra: null }); ok("món chưa có giá thì ô là 0", await hien(O.gia) === "0", await hien(O.gia));
      await t.go(O.gia, "900000"); if (cach === "cham") await t.bam(O.noi); if (cach === "enter") await t.enter(); await nghi(120); bang("mọi số trên màn", await man(), manDung(d)); ok("ô vẫn là 900.000", await hien(O.gia) === "900.000", await hien(O.gia)); await luuHet(cach, {}); await soat(k, d, "G-2");
    });
    // Gõ cả tám ô rồi mới Lưu: 3,5 x 123.456 = 432.096; trừ 15.000 = 417.096; 3,25% = 13.555,62; tổng 430.652; vốn 248.500, cước 25.000, chi phí 12.000: lãi 131.596; trả 150.000, còn 280.652.
    await chay("tam o", async () => {
      const d = { kg: 3.5, gia: 123456, von: 71000, bp: 325, bpGui: 325, ck: 15000, cuoc: 25000, phi: 12000, tien: 432096, hang: 417096, phu: 13556, tong: 430652, lai: 131596, tra: 150000, no: 280652 }, k = await dung({ cuoc: true, von: true });
      for (const [o, x] of Object.entries(CA)) await t.go(O[o], x[0]); bang("mọi số trên màn", await man(), manDung(d)); await luuHet("luu", { hoi: "12.000" }); await soat(k, d);
    });
    // Các ô số có phần lẻ ở màn khác, cùng một chỗ đọc số (29/12/2026).
    const khac = await require("./go_so_o_khac.cjs")({ t, chay, ok, bang, q, U, cho, nghi, chu, hien, thay, dung, luuHet });
    // Sáu lỗi Codex soát 330aadd: C09, C10, C11, N03, N04, N05 (29/12/2026).
    const sau = await require("./go_so_sau_loi.cjs")({ t, m, chay, ok, bang, q, U, cho, nghi, chu, hien, thay, dung, soat, ghi, BA, loiMay, khac });
    // Trộn ngẫu nhiên, hạt giống cố định (30/12/2026).
    await require("./go_so_ngau_nhien.cjs")({ t, ok, bang, cho, nghi, thay, dung, ghi, sau, tre: ms => { tre = ms; } });
    await t.dong();
  }
  // Mọi đơn, khoản thu bài này vừa tạo qua app: tự kiểm của máy chủ phải sạch.
  nay = "tukiem"; const tk = JSON.parse(await q("select public.hh86_tu_kiem()")), dieu = Object.entries(tk.dieu || {});
  ok("hh86_tu_kiem trên các đơn vừa tạo: đủ điều, không lỗi nào", dieu.length >= 10 && dieu.every(([, x]) => x.so_loi === 0), tk);
  may.closeAllConnections(); may.close(); cua.dong();
  console.log("CHƯA CHẠY: iPhone thật; chạm cảm ứng trên WebKit/Safari (WebKit ở máy này chỉ nhận chuột). Phải thử tay trên iPhone.");
  console.log(Object.entries(ket).map(([k, v]) => v ? `${k} ${v[0]}/${v[0] + v[1]}` : `${k} CHƯA CHẠY`).join(" · "));
  console.log(`Bộ thử "Gõ số nào, tiền theo số đó" (Nhập đơn): ${dat}/${dat + hong} đạt${ket.webkit === null ? ", THIẾU WebKit" : ""}`); process.exit(hong ? 1 : ket.webkit === null ? 77 : 0);
})().catch(e => { console.log("LỖI bài thử:", e); process.exit(1); });
function chuTien(x) { return String(x).replace(/\B(?=(\d{3})+$)/g, "."); }
