// Bộ thử trình duyệt "không chạy lẫn phiên bản" (Codex 5ebca6e mục 2, 17/12/2026): dựng hai bản bằng app/build.mjs, phục vụ bản 2
// nhưng thay một tệp bằng bản 1 (trang chính, app.js, logic.js hoặc vi.js cũ). App phải không chạy (không vào màn đăng nhập hay
// màn có số), báo rõ, chỉ tự tải lại trang đúng một lần. Đủ bộ bản 2 thì chạy bình thường. Chỉ dữ liệu giả, không gọi mạng thật.
// Chạy: node scripts/thu_trinh_duyet_tron_phien_ban.cjs
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");

const ROOT = path.join(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hh86-tron-"));
function build(tag, edit) {
  const dir = path.join(tmp, tag);
  fs.cpSync(path.join(ROOT, "app"), path.join(dir, "app"), { recursive: true });
  if (edit) edit(path.join(dir, "app"));
  cp.execFileSync(process.execPath, [path.join(dir, "app", "build.mjs")], { env: Object.assign({}, process.env, { HH86_CONFIG_FROM_SERVER: "1" }), stdio: "pipe" });
  return path.join(dir, "dist", "app");
}
const V1 = build("b1");
const V2 = build("b2", d => ["js/app.js", "js/logic.js", "messages/vi.js"].forEach(f => fs.appendFileSync(path.join(d, f), "\n// ban-2\n")));

let OVERRIDE = null, hits = 0;
const PORT = 8783;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/index.html") hits++;
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const base = OVERRIDE && OVERRIDE === p ? V1 : V2;
  const f = path.join(base, p);
  if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const ext = path.extname(f);
  r.setHeader("content-type", ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".png" ? "image/png" : ext === ".webmanifest" ? "application/manifest+json" : "text/html");
  r.setHeader("cache-control", "no-store");
  r.end(fs.readFileSync(f));
});

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function run(browser, override) {
  OVERRIDE = override; hits = 0;
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", rt => rt.fulfill({ json: {} }));
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForTimeout(1500);
  await pg.waitForSelector("#load-error:not([hidden]), #screen-login:not([hidden]), #app-shell:not([hidden])", { timeout: 15000 }).catch(() => {});
  const login = !!(await pg.$("#screen-login:not([hidden])")), shell = !!(await pg.$("#app-shell:not([hidden])"));
  const le = await pg.$eval("#load-error", e => e.hidden ? "" : e.textContent.trim()).catch(() => "");
  const R = `[${override || "đủ bộ bản 2"}]`;
  if (!override) {
    ok(`${R} chạy bình thường: tới màn đăng nhập, không báo lỗi`, login && !le, { login, le });
    ok(`${R} không tự tải lại trang`, hits === 1, hits);
  } else {
    ok(`${R} lẫn bản: app không chạy (không màn đăng nhập, không màn có số)`, !login && !shell, { login, shell });
    ok(`${R} lẫn bản: báo rõ "chưa cùng một bản"`, /chưa cùng một bản/.test(le), le);
    ok(`${R} chỉ tự tải lại trang đúng một lần (không lặp)`, hits === 2, hits);
  }
  ok(`${R} không lỗi trên trang`, !errs.length, errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const o of [null, "/js/app.js", "/js/logic.js", "/messages/vi.js", "/index.html", null]) await run(browser, o); }
  catch (e) { fail++; console.log("LỖI:", e.message); }
  await browser.close(); srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`Bộ thử trình duyệt Không chạy lẫn phiên bản: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
