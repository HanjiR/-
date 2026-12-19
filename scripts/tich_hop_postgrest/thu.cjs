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
  ok(`PostgREST thật: hh86_lan_chot_thang (SETOF json) hỏi kèm order=id.asc thì bị từ chối (vì vậy app không bao giờ gửi)`, a.status >= 400, a.status);
  // Đúng kiểu app gửi (Codex 3f471f7 mục 1, 5): một lần, có số đếm, không sắp xếp, không phân trang.
  const b = await fetch(`${API}/rpc/hh86_lan_chot_thang`, { method: "POST", headers: H, body: "{}" });
  const bj = await b.json().catch(() => null);
  const cr = b.headers.get("content-range") || "";
  ok(`PostgREST thật: kế toán, nhiều lần chốt tháng: đủ 3 dòng, số đếm 3, đúng thứ tự tháng rồi mã của hàm`, b.status === 200 && /\/3$/.test(cr)
    && Array.isArray(bj) && bj.length === 3 && bj[0].month < bj[1].month && bj[1].month === bj[2].month && bj[1].id < bj[2].id
    && bj[2].action === "reopen", { s: b.status, cr, bj });
  ok(`PostgREST thật: kế toán không thấy tổng Lương, lãi ròng thật trong lần chốt`, Array.isArray(bj) && bj.every(r => r.salary_total === undefined || r.salary_total === null), bj && bj[0]);
  // Hàm trả một giá trị json (không phải danh sách): hh86_so_lieu_thang.
  const m = new Date(); m.setMonth(m.getMonth() - 2); const month = m.toISOString().slice(0, 7) + "-01";
  const c = await fetch(`${API}/rpc/hh86_so_lieu_thang`, { method: "POST", headers: { authorization: H.authorization, "content-type": "application/json" }, body: JSON.stringify({ p_month: month }) });
  const cj = await c.json().catch(() => null);
  ok(`PostgREST thật: hàm trả json (hh86_so_lieu_thang) gọi được, trả một đối tượng`, c.status === 200 && cj && typeof cj === "object" && !Array.isArray(cj), { s: c.status, cj });
  const d = await fetch(`${API}/rpc/hh86_gia_von_hang_hoan`, { method: "POST", headers: H, body: "{}" });
  ok(`PostgREST thật: hh86_gia_von_hang_hoan gọi một lần, có số đếm`, d.status === 200 && /\/\d+$/.test(d.headers.get("content-range") || ""), d.status);
}

// Mã lần ghi qua PostgREST THẬT (Codex 0514ca9..2316084 lỗi 1-3; Codex 2316084..0785853 lỗi 3, 7 và mục III). App dựa vào đúng câu
// trả lời này: gửi lại cùng mã, cùng nội dung: 400, lời báo "HH86_REQ_ID_DONE", không ghi thêm (kể cả khi chốt nghiệp vụ nay sẽ từ chối,
// ví dụ điều chỉnh âm); cùng mã, nội dung khác: 400, "HH86_REQ_ID_CONFLICT"; đọc lại theo mã được đúng một dòng.
async function reqId() {
  const H = { authorization: "Bearer " + jwt(OWNER), "content-type": "application/json", prefer: "return=representation", accept: "application/vnd.pgrst.object+json" };
  const post = async (tbl, b) => { const r = await fetch(`${API}/${tbl}?select=id`, { method: "POST", headers: H, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };
  const count = async (tbl, rid) => { const r = await fetch(`${API}/${tbl}?select=id&req_id=eq.${rid}`, { headers: { authorization: H.authorization } }); const j = await r.json().catch(() => null); return Array.isArray(j) ? j.length : -1; };
  const isDone = x => x.s === 400 && x.j && x.j.message === "HH86_REQ_ID_DONE";
  const isConflict = x => x.s === 400 && x.j && x.j.message === "HH86_REQ_ID_CONFLICT";
  const cats = await (await fetch(`${API}/expense_categories?select=id&is_active=eq.true&limit=1`, { headers: { authorization: H.authorization } })).json();
  const cat = Array.isArray(cats) && cats[0] ? cats[0].id : null;
  const d = new Date(Date.now() + 7 * 3600e3), month = d.toISOString().slice(0, 8) + "01";
  // Chi phí tháng: ghi, gửi lại, nội dung khác.
  const rid = crypto.randomUUID(), body = { month, category_id: cat, amount: 12000, note: "Thử mã lần ghi (giả)", req_id: rid };
  const a = await post("monthly_expenses", body);
  ok(`PostgREST thật: ghi chi phí tháng có mã lần ghi`, a.s === 201 && a.j && a.j.id, { a, cat });
  const b = await post("monthly_expenses", body);
  ok(`PostgREST thật: chi phí tháng gửi lại cùng mã: 400 HH86_REQ_ID_DONE`, isDone(b), b);
  ok(`PostgREST thật: chi phí tháng: đọc lại theo mã đúng một dòng`, (await count("monthly_expenses", rid)) === 1);
  const c = await post("monthly_expenses", Object.assign({}, body, { amount: 13000 }));
  ok(`PostgREST thật: chi phí tháng cùng mã, số tiền khác: 400 HH86_REQ_ID_CONFLICT`, isConflict(c), c);
  // Điều chỉnh âm (tổng về 0) rồi gửi lại: chốt "không âm" lẽ ra từ chối, nhưng máy chủ kiểm mã trước.
  const rn = crypto.randomUUID(), neg = { month, category_id: cat, amount: -12000, note: "Ghi nhầm (giả)", req_id: rn };
  const n1 = await post("monthly_expenses", neg);
  ok(`PostgREST thật: điều chỉnh âm chi phí tháng ghi được`, n1.s === 201, n1);
  const n2 = await post("monthly_expenses", neg);
  ok(`PostgREST thật: điều chỉnh âm gửi lại: HH86_REQ_ID_DONE (không phải HH86_EXPENSE_NEGATIVE)`, isDone(n2), n2);
  // Khoản thu.
  const rp = crypto.randomUUID(), pay = { customer_id: "10000000-0000-0000-0000-0000000000a1", amount: 5000, method: "cash", status: "confirmed", req_id: rp };
  const p1 = await post("payments", pay);
  ok(`PostgREST thật: khoản thu có mã lần ghi ghi được`, p1.s === 201, p1);
  const p2 = await post("payments", pay);
  ok(`PostgREST thật: khoản thu gửi lại cùng mã: HH86_REQ_ID_DONE, một dòng`, isDone(p2) && (await count("payments", rp)) === 1, p2);
  const p3 = await post("payments", Object.assign({}, pay, { method: "transfer" }));
  ok(`PostgREST thật: khoản thu cùng mã, phương thức khác: HH86_REQ_ID_CONFLICT`, isConflict(p3), p3);
  // Nghi trùng: mã mới, cùng khách, cùng số tiền trong 30 phút: 400 HH86_NGHI_TRUNG kèm chi tiết khoản cũ.
  const rq = crypto.randomUUID(), q1 = await post("payments", Object.assign({}, pay, { req_id: rq }));
  let det = null; try { det = JSON.parse(q1.j && q1.j.details); } catch (e) { det = null; }
  ok(`PostgREST thật: khoản thu mã mới, cùng số tiền: 400 HH86_NGHI_TRUNG, chi tiết có số tiền và giờ`, q1.s === 400 && q1.j && q1.j.message === "HH86_NGHI_TRUNG" && det && det.amount === 5000 && typeof det.at === "string" && (await count("payments", rq)) === 0, q1);
  const q2 = await post("payments", Object.assign({}, pay, { req_id: rq, dup_ok: true }));
  ok(`PostgREST thật: gửi lại cùng mã với dup_ok: 201, một dòng`, q2.s === 201 && (await count("payments", rq)) === 1, q2);
  // Chi phí đơn, kể cả điều chỉnh âm.
  const re = crypto.randomUUID(), ex = { order_id: "20000000-0000-0000-0000-0000000000d1", kind: "foam", amount: 2000, req_id: re };
  const e1 = await post("order_expenses", ex), e2 = await post("order_expenses", ex);
  ok(`PostgREST thật: chi phí đơn ghi rồi gửi lại: 201 rồi HH86_REQ_ID_DONE, một dòng`, e1.s === 201 && isDone(e2) && (await count("order_expenses", re)) === 1, [e1, e2]);
  const rn2 = crypto.randomUUID(), exn = { order_id: "20000000-0000-0000-0000-0000000000d1", kind: "foam", amount: -2000, note: "Ghi nhầm (giả)", req_id: rn2 };
  const e3 = await post("order_expenses", exn), e4 = await post("order_expenses", exn);
  ok(`PostgREST thật: chi phí đơn âm gửi lại: HH86_REQ_ID_DONE (không phải HH86_EXPENSE_NEGATIVE)`, e3.s === 201 && isDone(e4), [e3, e4]);
  const e5 = await post("order_expenses", Object.assign({}, ex, { kind: "ice" }));
  ok(`PostgREST thật: chi phí đơn cùng mã, loại khác: HH86_REQ_ID_CONFLICT`, isConflict(e5), e5);
}
async function run(browser, role) {
  const uid = role === "owner" ? OWNER : ACC, token = jwt(uid);
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], bad = [], rpcs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt => {
    const req = rt.request(), u = new URL(req.url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" };
    if (req.method() === "OPTIONS") return rt.fulfill({ status: 204, headers: cors });
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ headers: cors, json: { id: uid, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ headers: cors, json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) rpcs.push(u.pathname.split("/").pop() + u.search);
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
  // Codex 3f471f7 mục 5: không còn đường phân trang hay sắp xếp nào cho các hàm trả danh sách.
  const listed = rpcs.filter(x => /^(hh86_lan_chot_thang|hh86_gia_von_hang_hoan)/.test(x));
  ok(`[${role}] mỗi hàm trả danh sách gọi đúng một lần, không kèm order/limit/offset/lọc`, listed.every(x => !x.includes("?"))
    && listed.filter(x => x.startsWith("hh86_gia_von_hang_hoan")).length === 1
    && listed.filter(x => x.startsWith("hh86_lan_chot_thang")).length === (role === "accountant" ? 1 : 0), listed);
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
  try { await reqId(); } catch (e) { fail++; console.log("LỖI:", e.message); }
  const browser = await chromium.launch();
  for (const r of ["accountant", "owner"]) { try { await run(browser, r); } catch (e) { fail++; console.log("LỖI:", r, e.message.split("\n")[0]); } }
  await browser.close(); srv.close();
  console.log(`Tích hợp PostgREST thật: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
