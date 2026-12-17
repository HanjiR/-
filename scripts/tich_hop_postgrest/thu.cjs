// Phần chạy của bài thử tích hợp PostgREST (gọi từ chay.sh). Dữ liệu giả, CSDL tạm. Xem chú thích trong chay.sh.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const APP = path.join(__dirname, "..", "..", "app");
const PORT = 8784, API = process.env.PGRST_URL, SECRET = process.env.PGRST_SECRET;
const OWNER = "00000000-0000-0000-0000-00000000000a", ACC = "00000000-0000-0000-0000-00000000000b";
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = sub => { const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ sub, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`; };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const ext = path.extname(f);
  r.setHeader("content-type", ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".png" ? "image/png" : ext === ".webmanifest" ? "application/manifest+json" : "text/html");
  r.end(fs.readFileSync(f));
});
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function direct() {
  const H = { authorization: "Bearer " + jwt(ACC), "content-type": "application/json", prefer: "count=exact" };
  const a = await fetch(`${API}/rpc/hh86_lan_chot_thang?order=id.asc&offset=0&limit=1000`, { method: "POST", headers: H, body: "{}" });
  ok(`PostgREST thật: hh86_lan_chot_thang (SETOF json) hỏi kèm order=id.asc thì bị từ chối (lỗi cũ của app)`, a.status >= 400, a.status);
  const b = await fetch(`${API}/rpc/hh86_lan_chot_thang?offset=0&limit=1000`, { method: "POST", headers: H, body: "{}" });
  const bj = await b.json().catch(() => null);
  ok(`PostgREST thật: không sắp xếp theo cột thì được, có số đếm, 2 dòng theo thứ tự month, id của hàm`, b.status === 200 && /\/2$/.test(b.headers.get("content-range") || "") && Array.isArray(bj) && bj.length === 2 && bj[0].id < bj[1].id, { s: b.status, cr: b.headers.get("content-range") });
  const c = await fetch(`${API}/rpc/hh86_gia_von_hang_hoan?order=id.asc&id=gt.00000000-0000-0000-0000-000000000000&limit=1000`, { method: "POST", headers: H, body: "{}" });
  ok(`PostgREST thật: hh86_gia_von_hang_hoan (có cột id) sắp xếp và lọc theo khóa được`, c.status === 200, c.status);
}

async function run(browser, role) {
  const uid = role === "owner" ? OWNER : ACC, token = jwt(uid);
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], bad = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt => {
    const req = rt.request(), u = new URL(req.url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" };
    if (req.method() === "OPTIONS") return rt.fulfill({ status: 204, headers: cors });
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ headers: cors, json: { id: uid, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ headers: cors, json: {} });
    const h = {}; for (const k of ["accept", "prefer", "content-type", "range", "range-unit"]) if (req.headers()[k]) h[k] = req.headers()[k];
    h.authorization = "Bearer " + token;
    const res = await fetch(API + u.pathname.replace(/^\/rest\/v1/, "") + u.search, { method: req.method(), headers: h, body: ["GET", "HEAD"].includes(req.method()) ? undefined : req.postData() });
    const body = Buffer.from(await res.arrayBuffer());
    if (res.status >= 400) bad.push(`${res.status} ${u.pathname}${u.search.slice(0, 80)} ${body.toString().slice(0, 120)}`);
    const out = Object.assign({}, cors, { "content-type": res.headers.get("content-type") || "application/json" });
    if (res.headers.get("content-range")) out["content-range"] = res.headers.get("content-range");
    return rt.fulfill({ status: res.status, headers: out, body });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden])", { timeout: 30000 });
  const le = await pg.$eval("#load-error", e => e.hidden ? "" : e.textContent).catch(() => "");
  ok(`[${role}] app mở được qua PostgREST thật (đủ mọi bảng, mọi hàm danh sách)`, !!(await pg.$("#app-shell:not([hidden])")), { le, bad });
  ok(`[${role}] không có lần hỏi nào bị PostgREST từ chối`, !bad.length, bad.slice(0, 3));
  if (await pg.$("#app-shell:not([hidden])")) {
    await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
    ok(`[${role}] mở được Báo cáo`, !!(await pg.$("#report-body")));
  }
  ok(`[${role}] không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  try { await direct(); } catch (e) { fail++; console.log("LỖI:", e.message); }
  const browser = await chromium.launch();
  for (const r of ["accountant", "owner"]) { try { await run(browser, r); } catch (e) { fail++; console.log("LỖI:", r, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Tích hợp PostgREST thật: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
