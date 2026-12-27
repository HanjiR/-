// Bộ thử ô Đơn giá, Giá vốn bằng WebKit THẬT (cùng nhân với Safari trên iPhone), 27/12/2026. App THẬT, máy chủ giả, dữ liệu giả (mock_bo_cuc.cjs).
// Dùng WebKitGTK của Ubuntu qua WebDriver, gõ bằng phím thật, không chặn sự kiện nào. Cần gói webkit2gtk-driver, xvfb, openbox; thiếu thì báo BỎ QUA.
// Cửa sổ phải nhận được bàn phím nên cần thêm một trình quản lý cửa sổ (openbox).
// Chạy: xvfb-run -a sh -c "openbox & sleep 1; node scripts/thu_webkit_o_gia.cjs" · trên bản khác: HH86_APP=<thư mục app>
const http = require("http"), { spawn, spawnSync } = require("child_process");
const { taoMay, mo } = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8875, WD = PORT + 1, MB = ["/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser", "/usr/lib/x86_64-linux-gnu/webkitgtk-6.0/MiniBrowser"].find(x => require("fs").existsSync(x));
if (spawnSync("which", ["WebKitWebDriver"]).status || !MB) { console.log("BỎ QUA: máy này chưa có WebKit (gói webkit2gtk-driver)"); process.exit(0); }
let p = 0, f = 0; const ok = (ten, dung, them) => { if (dung) p++; else { f++; console.log("KHÔNG ĐẠT:", ten, them !== undefined ? JSON.stringify(them) : ""); } };
const doc = q => new Promise(r => { let s = ""; q.on("data", d => { s += d; }); q.on("end", () => r(s)); });
const goi = (pt, duong, than) => new Promise((r, x) => { const q = http.request({ port: WD, method: pt, path: duong, headers: { "content-type": "application/json" } }, async a => { const j = JSON.parse(await doc(a)); a.statusCode < 300 ? r(j.value) : x(new Error(j.value.error + ": " + j.value.message)); }); q.on("error", x); q.end(than ? JSON.stringify(than) : undefined); });
const cho = async (viec, ten) => { for (let i = 0; i < 100; i++) { const v = await viec().catch(() => null); if (v) return v; await new Promise(r => setTimeout(r, 100)); } throw new Error("chờ quá lâu: " + ten); };
// Mượn máy chủ giả của mock_bo_cuc: trang giả chỉ giữ hàm trả lời và phần chạy lúc mở trang, rồi trả lời qua đường /__gia của máy phục vụ tệp.
async function gia(tuy) {
  let tra = null; const mau = [], trang = { on() {}, route: async (_, fn) => { tra = fn; }, addInitScript: async (fn, x) => { mau.push(`(${fn})(${x === undefined ? "" : JSON.stringify(x)});`); }, goto: async () => {}, waitForSelector: async () => {}, setDefaultTimeout() {} };
  await mo({ newContext: async () => ({ newPage: async () => trang, close: async () => {} }) }, PORT, 390, 844, tuy); return { tra: rt => tra(rt), mau: mau.join("\n") };
}
const FETCH = `{ const that = window.fetch; window.fetch = async (u, o = {}) => { const q = u instanceof Request ? u : new Request(u, o); if (!q.url.startsWith("https://mock.supabase.co/")) return that(u, o);
  const r = await that("/__gia", { method: "POST", body: JSON.stringify({ url: q.url, pt: q.method, than: ["GET", "HEAD"].includes(q.method) ? null : await q.text(), dau: Object.fromEntries(q.headers) }) }), x = await r.json();
  return new Response(q.method === "HEAD" ? null : x.body, { status: x.status, headers: x.headers }); }; window.ev = []; for (const k of ["input", "change", "focusout"]) addEventListener(k, e => { if (e.target.dataset && (e.target.dataset.price || e.target.dataset.cost)) ev.push(k); }, true); }`;
(async () => {
  const gui = [], G = await gia({ truoc: T => { T.customers.forEach(c => { c.surcharge_bp = null; }); Object.assign(T.settings[0] || T.settings, { default_surcharge_bp: 0 }); T.group_prices = T.group_prices.filter(x => x.sku !== "SP01"); },
    nut: (bang, pt, x) => { if (!/^(orders|order_lines|order_line_costs|order_expenses)$/.test(bang)) return null;
      if (pt === "GET") return bang === "order_line_costs" && gui.length ? { status: 200, json: gui.filter(g => g[0] === "order_lines").flatMap(g => g[2]).map((r, i) => ({ id: i + 1, order_line_id: r.id, unit_cost: 300000, note: null })) } : null;
      gui.push([bang, pt, x]); return bang === "orders" ? { status: pt === "POST" ? 201 : 200, json: { order_no: 999, grand_total: 900000 } } : { status: 201, json: Array.isArray(x) ? x.map((r, i) => ({ id: r.id || i + 1 })) : { id: "mau-1" } }; } });
  const tep = taoMay(), may = http.createServer(async (q, r) => {
    if (q.url === "/__gia") { const x = JSON.parse(await doc(q));
      const yeu = { url: () => x.url, method: () => x.pt, headers: () => x.dau, headerValue: async k => x.dau[k] || null, postData: () => x.than, postDataJSON: () => x.than ? JSON.parse(x.than) : null };
      return G.tra({ request: () => yeu, fulfill: async k => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ status: k.status || 200, headers: Object.assign({ "content-type": "application/json" }, k.headers), body: k.body !== undefined ? String(k.body) : JSON.stringify(k.json) })); } }); }
    if (q.url === "/" || q.url === "/index.html") { const g = r.end.bind(r); r.end = b => g(String(b).replace(/<head[^>]*>/, m => `${m}<script>${FETCH}\n${G.mau}</script>`)); }
    tep.emit("request", q, r); });
  await new Promise(r => may.listen(PORT, r)); const wd = spawn("WebKitWebDriver", ["--port=" + WD], { stdio: "ignore", env: Object.assign({}, process.env, { WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: "1", LIBGL_ALWAYS_SOFTWARE: "1" }) }); let s = null;
  try {
    await cho(() => goi("GET", "/status"), "WebKitWebDriver"); const ph = await goi("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: MB, args: ["--automation"] } } } }); s = "/session/" + ph.sessionId;
    const js = (c, ...a) => goi("POST", s + "/execute/sync", { script: c, args: a }), chu = o => js("const e=document.querySelector(arguments[0]);return e?e.innerText:null", o), so = async o => Number(String(await chu(o)).replace(/−/g, "-").replace(/[^\d-]/g, ""));
    const hien = o => js('return Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").get.call(document.querySelector(arguments[0]))', o), tim = async o => Object.values(await goi("POST", s + "/element", { using: "css selector", value: o }))[0];
    const bam = async o => { await js("document.querySelector(arguments[0]).scrollIntoView({block:\"center\"})", o); return goi("POST", `${s}/element/${await tim(o)}/click`, {}); }, nhan = ks => goi("POST", s + "/actions", { actions: [{ type: "key", id: "phim", actions: ks }] }),
      phim = async (o, c) => { let giu = null; for (const k of c) { if (k === "\uE009") { await nhan([{ type: "keyDown", value: giu = k }]); continue; } if (k === "\uE000") { await nhan([{ type: "keyUp", value: giu }]); giu = null; continue; } await nhan([{ type: "keyDown", value: k }, { type: "keyUp", value: k }]); } }, A = "\uE009a\uE000", TAB = "\uE004";
    await goi("POST", s + "/url", { url: `http://localhost:${PORT}/` }); await cho(() => js('return !document.getElementById("app-shell").hidden'), "app mở");
    console.log("Trình duyệt:", await js("return navigator.userAgent"));
    await bam('.tab[data-screen="order"]'); await bam("#pick-customer"); await bam('[data-pick="c3"]'); await bam('[data-sku="SP01"]');
    const GIA = '[data-price="0"]', VON = '[data-cost="0"]', TIEN = "#order-lines .line-amount b", TONG = "#grand-total";
    await bam(GIA); await phim(GIA, A + "900000"); let x = [await hien(GIA), await so(TIEN), await so(TONG)]; ok("đang gõ giá: thành tiền và tổng theo ngay", JSON.stringify(x) === '["900.000",900000,900000]', x);
    await phim(GIA, TAB); await new Promise(r => setTimeout(r, 200)); x = [await hien(GIA), await so(TIEN), await so(TONG), await so("#totals [data-profit-total]")]; ok("rời ô giá: ô, thành tiền, tổng, lãi đúng", JSON.stringify(x) === '["900.000",900000,900000,600000]', x);
    console.log("Sự kiện WebKit báo ở ô giá:", [...new Set(await js("return ev"))].join(", "));
    await bam('[data-ctoggle="0"]'); await bam(VON); await phim(VON, A + "310000" + TAB); await new Promise(r => setTimeout(r, 200)); x = [await hien(VON), await so("#totals [data-profit-total]")]; ok("giá vốn: rời ô còn nguyên, lãi đúng", JSON.stringify(x) === '["310.000",590000]', x);
    // 28/12/2026: gõ Số lượng xong chạm thẳng Đơn giá: một lần chạm là gõ được (trước đây app vẽ lại dòng, ô vừa chạm mất con trỏ, phải chạm lần hai).
    const LUONG = '[data-qty="0"]', go = async c => { const g = k => [{ type: "keyDown", value: k }, { type: "keyUp", value: k }]; await nhan([{ type: "keyDown", value: "\uE009" }, ...g("a"), { type: "keyUp", value: "\uE009" }, ...[...c].flatMap(g)]); await new Promise(r => setTimeout(r, 150)); };
    const o = () => js("const e=document.activeElement;return e&&e.dataset&&e.dataset.price!==undefined?'gia':(e?e.id||e.tagName:'')");
    await bam(LUONG); await phim(LUONG, A + "2"); await bam(GIA); await new Promise(r => setTimeout(r, 200)); ok("gõ số lượng rồi chạm Đơn giá một lần: con trỏ ở ô Đơn giá", await o() === "gia", await o());
    ok("… số lượng, thành tiền đã theo số mới", (await so(TIEN)) === 2 * Number((await hien(GIA)).replace(/\D/g, "")), [await so(TIEN), await hien(GIA)]);
    await go("800000"); x = [await hien(GIA), await so(TIEN), await so(TONG)]; ok("… gõ tiếp ngay vào Đơn giá: ăn đủ", JSON.stringify(x) === '["800.000",1600000,1600000]', x);
    await bam(LUONG); await phim(LUONG, A + "1" + TAB); await new Promise(r => setTimeout(r, 200));
    await bam(GIA); await phim(GIA, A + "850000"); await bam("#save-order"); await cho(() => js('return !document.getElementById("saved").hidden'), "lưu xong").catch(() => null);
    const d = gui.find(g => g[0] === "order_lines"), v = gui.find(g => g[0] === "order_line_costs"); ok("gõ xong bấm Lưu ngay: gửi đúng giá và giá vốn vừa gõ", !!d && d[2][0].unit_price === 850000 && !!v && JSON.stringify(v).includes('"unit_cost":310000'), [d, v, await chu("#save-error")]);
  } catch (e) { ok("chạy hết bài", false, e.message.split("\n")[0]); }
  finally { if (s) await goi("DELETE", s).catch(() => null); wd.kill(); may.closeAllConnections(); may.close(); }
  console.log(`Bộ thử ô giá bằng WebKit thật: ${p}/${p + f} đạt`); process.exit(f ? 1 : 0);
})();
