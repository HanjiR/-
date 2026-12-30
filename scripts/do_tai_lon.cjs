// ĐO TẢI LỚN (30/12/2026). Chạy qua scripts/do_tai_lon.sh. App THẬT trên trình duyệt THẬT, câu đọc bảng viết như PostgREST (vai authenticated, luật từng dòng, đếm đủ, cắt ở Max rows).
// Số máy chủ là của máy đo này, KHÔNG phải Supabase thật. Mạng và CPU điện thoại là giả lập. Mọi số tiền, tên khách là giả.
//   TRAN=50000 (Max rows; TRAN=0 là bỏ giới hạn)   HAN=8000 (hạn mỗi câu đọc, mili giây, mặc định của Supabase cho vai authenticated; HAN=0 là bỏ)   KHO=1440,390   KQ=<tệp JSON>   CAT=1: thêm bài cắt thử từng bảng   HH86_APP=<thư mục app khác>
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), zlib = require("zlib"), { promisify } = require("util"), { spawn } = require("child_process");
const moCua = require("./rest_that.cjs"), nen = promisify(zlib.gzip);
if (!process.env.PG_PSQL) { console.log("BỎ QUA: chạy qua bash scripts/do_tai_lon.sh"); process.exit(77); }
const PSQL = JSON.parse(process.env.PG_PSQL), APP = process.env.HH86_APP || path.join(__dirname, "../app"), PORT = Number(process.env.CONG) || 46900 + process.pid % 90, U = "00000000-0000-0000-0000-00000000000a";
const HAN = process.env.HAN === undefined ? 8000 : Number(process.env.HAN), TRAN0 = process.env.TRAN === undefined ? 50000 : Number(process.env.TRAN) || 1e9, KHO = (process.env.KHO || "1440,390").split(",").map(Number), LON = "a1000000-0000-0000-0000-000000000001";
const MANG = { 1440: { ten: "50 Mbps, trễ 20 ms", xuong: 50, tre: 20, cpu: 1 }, 390: { ten: "10 Mbps, trễ 60 ms, CPU chậm 4 lần", xuong: 10, tre: 60, cpu: 4 } };
const js = v => "'" + String(v).replace(/'/g, "''") + "'", ten = s => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error("tên lạ: " + s); return s; };
// Số lượng khác nhau mỗi lần chạy để máy chủ không hỏi nghi trùng đơn.
const SO_LE = 100 + Math.floor(Math.random() * 800); let tran = TRAN0, catBang = {}, so = [], loiSo = 0;   // so: từng câu trả lời { ten, dong, ms, tho, nen }

// Một kết nối psql, mỗi lần một câu, trả chữ nguyên (không dịch JSON) để số đo không lẫn việc của Node.
class Noi {
  constructor() { this.p = spawn(PSQL[0], [...PSQL.slice(1), "-X", "-q", "-At"]); this.manh = []; this.loi = ""; this.n = 0; this.p.stderr.on("data", d => { this.loi += d; });
    this.p.stdout.on("data", d => { this.manh.push(d); const duoi = Buffer.concat(this.manh.slice(-2)).subarray(-40).toString("latin1"); if (this.xong && duoi.endsWith(`@@${this.n}@@\n`)) { const r = Buffer.concat(this.manh), x = this.xong; this.manh = []; this.xong = null; const l = this.loi; this.loi = ""; x([r.subarray(0, r.length - `@@${this.n}@@\n`.length), l]); } }); }
  gui(sql) { return new Promise(r => { this.xong = r; this.n++; this.p.stdin.write(sql + `;\n\\echo @@${this.n}@@\n`); }); }
}
const noi = Array.from({ length: 6 }, () => new Noi()), ranh = [...noi], doi = [];
const muon = () => ranh.length ? Promise.resolve(ranh.pop()) : new Promise(r => doi.push(r)), tra = c => { const d = doi.shift(); d ? d(c) : ranh.push(c); };
const PHEP = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
function cauDoc(b, sp) {
  const dk = [];
  for (const [k, v] of sp) { if (["select", "order", "limit", "offset"].includes(k)) continue; const m = /^(not\.)?(eq|neq|gt|gte|lt|lte|is|in)\.(.*)$/s.exec(v), c = "t." + ten(k); if (!m) throw new Error("lọc lạ " + k + "=" + v);
    dk.push(`${m[1] ? "not " : ""}(${m[2] === "is" ? `${c} is ${ten(m[3])}` : m[2] === "in" ? `${c} in (${m[3].slice(1, -1).split(",").map(x => js(x.replace(/^"|"$/g, ""))).join(",")})` : `${c} ${PHEP[m[2]]} ${js(m[3])}`})`); }
  const cot = (sp.get("select") || "*").split(",").map(c => c.trim() === "*" ? "t.*" : "t." + ten(c.trim())).join(", "), w = dk.length ? " where " + dk.join(" and ") : "";
  const o = sp.get("order") ? " order by " + sp.get("order").split(",").map(x => { const [c, ...r] = x.split("."); return ten(c) + (r.includes("desc") ? " desc" : "") + (r.includes("nullsfirst") ? " nulls first" : r.includes("nullslast") ? " nulls last" : ""); }).join(", ") : "";
  const t = b in catBang ? catBang[b] : tran;
  return `select (select count(*) from public.${b} t${w}) || E'\\n' || coalesce(json_agg(x), '[]')::text from (select ${cot} from public.${b} t${w}${o} limit ${Math.min(t, Number(sp.get("limit")) || 1e9)}) x`;
}
async function bang(b, sp) {
  const c = await muon(), t0 = process.hrtime.bigint();
  try { const [r, l] = await c.gui(`begin; select set_config('request.jwt.claim.sub', '${U}', true) \\g /dev/null
set local statement_timeout = ${HAN}; set local role authenticated; ${cauDoc(b, sp)}; commit`); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (/ERROR|FATAL/.test(l)) { loiSo++; await c.gui("rollback"); console.log("Máy chủ từ chối", b, l.trim().slice(0, 160)); return { status: 500, than: Buffer.from(JSON.stringify({ code: /timeout/.test(l) ? "57014" : "XX000", message: l.trim().slice(0, 300) })), ms, tong: 0 }; }
    const i = r.indexOf(10), tong = Number(r.subarray(0, i).toString()); return { status: 200, than: r.subarray(i + 1, r.length - 1), tong, ms };
  } finally { tra(c); }
}
const LOAI = { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const cua = moCua(PSQL);
const srv = http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://localhost"), gui = async (status, than, loai, x) => { const g = await nen(than, { level: 6 }); r.writeHead(status, { "content-type": loai, "content-encoding": "gzip", "content-length": g.length, "cache-control": "no-store", ...x }); r.end(g); return g.length; };
  try {
    if (u.pathname === "/config.js") return gui(200, `window.HH86_CONFIG={supabaseUrl:"http://localhost:${PORT}",supabaseKey:"dummy"};`, "text/javascript");
    if (u.pathname.startsWith("/auth/v1/user")) return gui(200, JSON.stringify({ id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" }), "application/json");
    if (u.pathname.startsWith("/auth/")) return gui(200, "{}", "application/json");
    if (u.pathname.startsWith("/rest/v1/")) {
      const b = u.pathname.split("/").pop(), mot = /pgrst\.object/.test(q.headers.accept || "");
      if (q.method === "GET" && !mot) { const k = await bang(ten(b), u.searchParams), n = k.tong === 0 ? 0 : Math.min(k.tong, b in catBang ? catBang[b] : tran);
        const g = await gui(k.status, k.than, "application/json", { "content-range": n ? `0-${n - 1}/${k.tong}` : "*/0" }); so.push({ ten: b, dong: k.tong, ms: k.ms, tho: k.than.length, nen: g }); return; }
      let than = ""; for await (const d of q) than += d;
      const t0 = Date.now(), rt = { request: () => ({ url: () => `http://localhost${q.url}`, method: () => q.method, headers: () => q.headers, postDataJSON: () => than ? JSON.parse(than) : null }), fulfill: x => { rt.kq = x; } };
      await cua.tra(rt, await cua.xuLy(rt).chay(U)); const th = JSON.stringify(rt.kq.json), g = await gui(rt.kq.status, th, "application/json", { "content-range": rt.kq.headers["content-range"] });
      if (rt.kq.status >= 400) { loiSo++; console.log("Máy chủ từ chối", b, th.slice(0, 200)); }
      so.push({ ten: (u.pathname.includes("/rpc/") ? "hàm " : q.method + " ") + b, dong: Array.isArray(rt.kq.json) ? rt.kq.json.length : 1, ms: Date.now() - t0, tho: th.length, nen: g }); return;
    }
    const f = path.join(APP, u.pathname === "/" ? "index.html" : u.pathname); if (!f.startsWith(APP) || !fs.existsSync(f)) return gui(404, "", "text/plain");
    const d = fs.readFileSync(f), g = await gui(200, d, LOAI[path.extname(f)] || "text/html"); so.push({ ten: "tệp app", dong: 0, ms: 0, tho: d.length, nen: g });
  } catch (e) { loiSo++; console.log("LỖI cửa", q.url.slice(0, 120), e.message.slice(0, 300)); if (!r.headersSent) r.writeHead(500); r.end(); }
});
const r0 = x => Math.round(x), mb = x => Math.round(x / 1048576 * 100) / 100, cong = (a, k) => a.reduce((s, x) => s + x[k], 0), giua = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const soTien = s => Number(String(s).replace(/[^\d-]/g, "").replace(/(?!^)-/g, "") || 0) * (/−/.test(s) ? -1 : 1);

(async () => {
  // Hàm tính tổng ở máy chủ của nhánh claude/elegant-mayer-93h7gm: chỉ cài vào cụm TẠM để so số và đo thời gian.
  const Q = sql => cua.q(sql), coTong = process.env.TONG_SQL && fs.existsSync(process.env.TONG_SQL); if (coTong && await Q("select to_regprocedure('public.hh86_tong_no()') is null") === "t") await Q(fs.readFileSync(process.env.TONG_SQL, "utf8"));
  await new Promise(r => srv.listen(PORT, r)); const browser = await chromium.launch({ args: ["--js-flags=--expose-gc", "--enable-precise-memory-info"] });
  const kq = { don: Number(process.env.DON), khach: Number(process.env.KHACH), tran: TRAN0, dong: JSON.parse(await Q("select json_object_agg(relname, n) from (select relname, n_live_tup n from pg_stat_user_tables where schemaname = 'public' and n_live_tup > 0 order by 2 desc) x")), man: {} };
  let lech = 0;
  async function mo(w, cho = 240000) {
    const m = MANG[w], ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, locale: "vi-VN", serviceWorkers: "block" }), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
    p.setDefaultTimeout(cho); p.loi = []; p.on("pageerror", e => p.loi.push(e.message)); p.cdp = cdp;
    await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: m.tre, downloadThroughput: m.xuong * 125000, uploadThroughput: m.xuong * 125000 / 2 }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: m.cpu });
    await p.addInitScript(U => { const n = Math.floor(Date.now() / 1000); localStorage.setItem("sb-localhost-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 36000, expires_at: n + 36000, refresh_token: "r", user: { id: U } }));
      // Đo một thao tác: từ lúc bấm tới khung hình kế tiếp đã vẽ xong. lâu: khoảng đứng máy dài nhất.
      window.__do = viec => new Promise(r => { const t = performance.now(); viec(); requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(performance.now() - t); c.port2.postMessage(0); }); });
      window.__dai = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__dai.push([e.startTime, e.duration]))).observe({ type: "longtask", buffered: true }); }, U);
    so = []; const t0 = Date.now(); await p.goto(`http://localhost:${PORT}/`); await p.waitForFunction(() => !document.getElementById("app-shell").hidden || !document.getElementById("load-error").hidden, null, { polling: 50 });
    p.moMs = Date.now() - t0; p.hong = await p.evaluate(() => document.getElementById("load-error").hidden ? "" : document.getElementById("load-error").textContent);
    await p.waitForTimeout(300); p.dai = await p.evaluate(() => window.__dai.splice(0)); return p;
  }
  const lam = async (p, viec, lan = 1) => { const a = []; for (let i = 0; i < lan; i++) { a.push(await p.evaluate(v => window.__do(new Function(v)), viec)); await p.waitForTimeout(250); } return r0(giua(a)); };
  const nhan = s => `document.querySelector(${JSON.stringify(s)}).click()`, go = (s, v) => `const x = document.querySelector(${JSON.stringify(s)}); x.focus(); x.value = ${JSON.stringify(v)}; x.dispatchEvent(new Event("input", { bubbles: true }))`;
  const nho = async p => { await p.cdp.send("HeapProfiler.collectGarbage"); const x = await p.cdp.send("Performance.getMetrics").catch(() => null); return mb((x && x.metrics.find(z => z.name === "JSHeapUsedSize") || {}).value || 0); };
  for (const w of KHO) {
    const p = await mo(w), k = kq.man[w] = { mang: MANG[w].ten, moMs: p.moMs, hong: p.hong || undefined };
    const api = so.filter(x => x.ten !== "tệp app"); Object.assign(k, { taiMB: mb(cong(so, "nen")), appMB: mb(cong(so.filter(x => x.ten === "tệp app"), "nen")), thoMB: mb(cong(so, "tho")), soCau: api.length, sqlTongMs: r0(cong(api, "ms")), dungMay: r0(Math.max(0, ...p.dai.map(x => x[1]))), dungTong: r0(p.dai.reduce((s, x) => s + x[1], 0)) });
    if (!kq.cau) kq.cau = api.sort((a, b) => b.ms - a.ms).slice(0, 12).map(x => ({ ...x, ms: r0(x.ms), tho: mb(x.tho), nen: mb(x.nen) }));
    kq.cauNang = kq.cauNang || [...api].sort((a, b) => b.tho - a.tho).slice(0, 8).map(x => ({ ten: x.ten, dong: x.dong, tho: x.tho, nen: x.nen }));
    if (p.hong) { console.log(`[${w}] APP KHÔNG MỞ ĐƯỢC sau ${p.moMs} ms:`, p.hong); await p.context().close(); continue; }
    await p.cdp.send("Performance.enable"); k.heapMB = await nho(p);
    const man = {}; k.man = man;
    // Khớp tiền: tổng nợ ở Hôm nay.
    const noMan = soTien(await p.locator('[data-kpi="debt"] .kpi-num').innerText());
    man.khach = await lam(p, nhan('.tab[data-screen="customers"]')); man.homNay = await lam(p, nhan('.tab[data-screen="today"]')); await lam(p, nhan('.tab[data-screen="customers"]')); man.homNay = Math.max(man.homNay, await lam(p, nhan('.tab[data-screen="today"]')));
    await lam(p, nhan('.tab[data-screen="customers"]'));
    const tim = []; for (const v of ["K", "Khách giả 12", "0900000", "5", ""]) tim.push(await lam(p, go("#search", v))); man.timMotPhim = Math.max(...tim);
    man.hoSo = await lam(p, nhan(`#customer-list li.card[data-id="${LON}"]`)); k.hoSoNut = await p.evaluate(() => document.querySelectorAll("#sheet *").length); await p.waitForTimeout(500);
    await lam(p, "const x = document.querySelector('#sheet [data-close]'); if (x) x.click()");
    man.baoCaoMo = await lam(p, nhan('.tab[data-screen="report"]')); man.baoCaoThang = await lam(p, nhan('[data-period="month"]'));
    // Khớp tiền: tháng này trên màn với PostgreSQL (hàm tính tổng ở nhánh kia, đã kiểm riêng bằng 402 chuỗi ngẫu nhiên) và với phép cộng thẳng.
    const doc = async s => await p.locator(s).count() ? soTien(await p.locator(s).first().innerText().then(x => x.replace(/^[^\d−-]*/, ""))) : null;
    const [tu, den] = (await Q("select date_trunc('month', private.vn_today())::date || ' ' || private.vn_today()")).split(" "), manSo = { no: noMan, hang: await doc("[data-rep-goods]"), lai: await doc("[data-pprofit-total]") };
    const pg = { no: Number(await Q("select sum(total_outstanding) from public.receivable_balances where total_outstanding > 0")), noCongThang: Number(await Q("select (select sum(goods_amount + surcharge_amount) from public.receivables where voided_at is null) + coalesce((select sum(a.goods_change + a.surcharge_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id join public.receivables r on r.order_id = l.order_id and r.source_kind = 'order' and r.voided_at is null where a.status = 'approved'), 0) - (select coalesce(sum(goods_part + surcharge_part), 0) from public.payment_allocations)")),
      hangCongThang: Number(await Q(`select sum(o.goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = o.id and a.status = 'approved'), 0)) from public.orders o where o.status = 'delivered' and o.delivery_on between '${tu}' and '${den}'`)) };
    if (coTong) { const t0 = Date.now(), x = await cua.goi(U, `select to_json(public.hh86_bao_cao('${tu}', '${den}'))`); kq.baoCaoSqlMs = Date.now() - t0; const t1 = Date.now(), y = await cua.goi(U, "select to_json(public.hh86_tong_no())"); kq.tongNoSqlMs = Date.now() - t1; pg.baoCao = x.json; pg.tongNo = y.json; }
    kq.pgTho = kq.pgTho || JSON.stringify(pg).slice(0, 1500); k.soMan = manSo; k.pg = { no: pg.no, noCongThang: pg.noCongThang, hangCongThang: pg.hangCongThang, hang: pg.baoCao && (pg.baoCao.tien_hang ?? null), lai: pg.baoCao && pg.baoCao.lai_cac_don ? pg.baoCao.lai_cac_don.lai : null };
    man.baoCaoNam = await lam(p, nhan('[data-period="year"]')); k.baoCaoNamNut = await p.evaluate(() => document.querySelectorAll("#report-body *").length); await lam(p, nhan('[data-period="month"]'));
    // Nhập đơn cho khách nhiều đơn nhất.
    man.nhapDonMo = await lam(p, nhan('.tab[data-screen="order"]')); man.chonKhachMo = await lam(p, nhan("#pick-customer")); man.chonKhach = await lam(p, nhan(`#picker-list [data-pick="${LON}"]`));
    man.themMon = await lam(p, nhan('#product-buttons [data-sku="N-1"]')); await lam(p, nhan('#product-buttons [data-sku="N-2"]'));
    man.goSo = await lam(p, go('#order-lines [data-qty="0"]', "3")); man.goSo = Math.max(man.goSo, await lam(p, go('#order-lines [data-qty="0"]', String(SO_LE + w)), 3)); man.bamCong = await lam(p, nhan('#order-lines [data-step="0"][data-d]:not([data-d^="-"])'), 5);
    await p.waitForTimeout(800); so = []; await p.evaluate(() => { window.__dai.length = 0; }); const t0 = Date.now();
    await p.evaluate(() => document.getElementById("save-order").click());
    const xong = await p.waitForFunction(() => { const h = [...document.querySelectorAll('[role=dialog]:not([hidden]):not(#saved)')].find(x => x.offsetParent !== null); if (h) return 'CÓ Ô HỎI: ' + h.textContent.slice(0, 200); if (!document.getElementById("saved").hidden) return "xong"; const e = document.getElementById("save-error"); return e && !e.hidden ? "LỖI: " + e.textContent : false; }, null, { polling: 50 }).then(h => h.jsonValue()).catch(e => "QUÁ GIỜ " + e.message.slice(0, 80));
    man.luuDon = Date.now() - t0; k.luu = { kq: xong, soCau: so.length, taiMB: mb(cong(so, "nen")), ghiMs: r0(cong(so.filter(x => !/^[a-z_]+$/.test(x.ten) && /POST|PATCH/.test(x.ten)), "ms")), dungMay: r0(Math.max(0, ...(await p.evaluate(() => window.__dai.map(x => x[1]))))) };
    k.heapSauMB = await nho(p); k.loiTrang = p.loi; for (const n of ["no", "hang", "lai"]) if (k.pg[n] !== null && k.pg[n] !== undefined && k.pg[n] !== k.soMan[n]) { lech++; console.log(`LỆCH TIỀN [${w}] ${n}: màn ${k.soMan[n]}, PostgreSQL ${k.pg[n]}`); }
    if (pg.noCongThang !== manSo.no || pg.hangCongThang !== manSo.hang) { lech++; console.log(`LỆCH TIỀN [${w}] cộng thẳng: màn ${JSON.stringify(manSo)}, PostgreSQL ${pg.noCongThang} và ${pg.hangCongThang}`); }
    await p.context().close();
  }
  // Tìm dòng mã gây chậm: thời gian gộp cả hàm con, theo từng thao tác, màn 1440, CPU không làm chậm.
  if (process.env.PROF) { kq.prof = {}; const p = await mo(1440, 600000);
    const soi = async (ten, viec) => { await p.cdp.send("Profiler.enable"); await p.cdp.send("Profiler.setSamplingInterval", { interval: 1000 }); await p.cdp.send("Profiler.start"); await viec(); const { profile } = await p.cdp.send("Profiler.stop");
      const nut = new Map(profile.nodes.map(n => [n.id, n])), cha = new Map(); profile.nodes.forEach(n => (n.children || []).forEach(c => cha.set(c, n.id))); const gop = {};
      profile.samples.forEach((id, i) => { const thay = new Set(); for (let x = id; x; x = cha.get(x)) { const f = nut.get(x).callFrame, k = `${f.functionName || "(vô danh)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`; if (/app\.js|logic\.js|kho\.js|cham|supabase|parse|native|garbage/.test(k) && !thay.has(k)) { thay.add(k); gop[k] = (gop[k] || 0) + profile.timeDeltas[i] / 1000; } } });
      kq.prof[ten] = Object.entries(gop).sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => `${r0(v)} ms ${k}`); };
    if (!p.hong) { await soi("tải lại trang", async () => { await p.reload(); await p.waitForFunction(() => !document.getElementById("app-shell").hidden); await p.waitForTimeout(500); });
      await soi("màn Khách", () => lam(p, nhan('.tab[data-screen="customers"]'))); await soi("tìm một phím", () => lam(p, go("#search", "5"))); await lam(p, go("#search", ""));
      await soi("hồ sơ khách nhiều đơn", () => lam(p, nhan(`#customer-list li.card[data-id="${LON}"]`))); await lam(p, "const x = document.querySelector('#sheet [data-close]'); if (x) x.click()");
      await soi("màn Hôm nay", () => lam(p, nhan('.tab[data-screen="today"]'))); await soi("Báo cáo tháng", () => lam(p, nhan('.tab[data-screen="report"]'))); await soi("Báo cáo năm", () => lam(p, nhan('[data-period="year"]'))); }
    await p.context().close(); }
  // Cắt thử từng bảng: máy chủ trả thiếu đúng một dòng thì app phải dừng và báo, không được hiện số.
  if (process.env.CAT) { kq.cat = {}; so = []; const p0 = await mo(1440), ds = [...new Map(so.filter(x => /^[a-z_]+$/.test(x.ten) && x.dong > 1).map(x => [x.ten, x.dong]))]; await p0.context().close();
    for (const [b, n] of ds) { catBang = { [b]: n - 1 }; const p = await mo(1440); kq.cat[b] = p.hong || "ÂM THẦM THIẾU"; if (!p.hong) lech++; await p.context().close(); } catBang = {};
    // Đang mở app thì vượt giới hạn: tải lại sau khi ghi cũng phải báo.
    const p = await mo(1440); catBang = { orders: 5 }; await p.evaluate(() => 0); await p.click('.tab[data-screen="order"]'); await p.click("#pick-customer"); await p.click(`#picker-list [data-pick="${LON}"]`); await p.click('#product-buttons [data-sku="N-1"]'); await p.fill('#order-lines [data-qty="0"]', String(SO_LE)); await p.waitForTimeout(800); await p.click("#save-order"); await p.waitForFunction(() => !document.getElementById("saved").hidden || !document.getElementById("save-error").hidden);
    kq.catLucDangMo = [await p.locator("#saved-body").innerText(), await p.locator("#data-error").innerText()].join(" | ").replace(/\s+/g, " ").slice(0, 400); catBang = {}; await p.context().close(); }
  kq.loiMayChu = loiSo; if (process.env.KQ) fs.writeFileSync(process.env.KQ, JSON.stringify(kq, null, 1)); console.log(JSON.stringify(kq, null, 1));
  await browser.close(); srv.close(); process.exit(lech ? 1 : 0);
})().catch(e => { console.log("LỖI bài đo:", e.stack.slice(0, 1200)); process.exit(2); });
