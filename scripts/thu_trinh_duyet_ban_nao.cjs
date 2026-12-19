// Bộ thử "app hiện rõ bản nào" (chủ yêu cầu 19/12/2026): chạy đúng cloudflare/worker.js (gói app thật bằng app/build.mjs và
// cloudflare/gen-assets.mjs vào thư mục tạm) với từng bộ cài đặt của Worker, mở app trên trình duyệt và kiểm dải trên cùng:
//   - Worker bản thử  (HH86_ENV=thu,   địa chỉ project chạy thử)  → dải vàng "BẢN CHẠY THỬ · dữ liệu giả";
//   - Worker chính thức (HH86_ENV=chinh, địa chỉ project chính thức) → dải xanh "BẢN CHÍNH THỨC · dữ liệu thật";
//   - khai báo lệch địa chỉ (chinh + địa chỉ chạy thử, thu + địa chỉ chính thức), thiếu HH86_ENV, địa chỉ lạ → dải đỏ "không xác định được bản";
//   - không bao giờ hiện chữ của bản kia.
// Thêm: hàm banNao (cloudflare/du-an.mjs) và config.js khi đóng gói chạy ở máy (app/build.mjs).
// Không gọi mạng thật: mọi yêu cầu tới *.supabase.co bị chặn trong trình duyệt. Khóa là chuỗi giả, không phải khóa thật.
// Chạy: node scripts/thu_trinh_duyet_ban_nao.cjs
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
const { pathToFileURL } = require("url");

const ROOT = path.join(__dirname, "..");
const THU = "https://dvqauolygeecxtdzzcqy.supabase.co";
const CHINH = "https://gxzivzfmajnqfpwasiuf.supabase.co";
const KHOA_GIA = "sb_publishable_" + "gia"; // chuỗi giả, chỉ để qua bước kiểm dạng khóa công khai

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hh86-bannao-"));
fs.cpSync(path.join(ROOT, "app"), path.join(tmp, "app"), { recursive: true });
fs.cpSync(path.join(ROOT, "cloudflare"), path.join(tmp, "cloudflare"), { recursive: true });
const runNode = (args, env) => cp.execFileSync(process.execPath, args, { env: Object.assign({}, process.env, env), stdio: "pipe" }).toString();
runNode([path.join(tmp, "app", "build.mjs")], { HH86_CONFIG_FROM_SERVER: "1" });
runNode([path.join(tmp, "cloudflare", "gen-assets.mjs")], {});

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

const M = (() => { const w = {}; new Function("window", fs.readFileSync(path.join(ROOT, "app", "messages", "vi.js"), "utf8"))(w); return w.HH86_MESSAGES; })();

(async () => {
  const { banNao } = await import(pathToFileURL(path.join(ROOT, "cloudflare", "du-an.mjs")).href);
  // 1. banNao -------------------------------------------------------------------------------------------------
  ok("1.01 thử + địa chỉ thử", banNao(THU, "thu") === "thu");
  ok("1.02 chính + địa chỉ chính", banNao(CHINH, "chinh") === "chinh");
  ok("1.03 chính + địa chỉ thử: không xác định", banNao(THU, "chinh") === null);
  ok("1.04 thử + địa chỉ chính: không xác định", banNao(CHINH, "thu") === null);
  ok("1.05 thiếu khai báo: không xác định", banNao(CHINH, "") === null && banNao(THU, undefined) === null);
  ok("1.06 địa chỉ lạ: không xác định", banNao("https://khac.supabase.co", "thu") === null);
  ok("1.07 tên thuộc tính có sẵn của đối tượng không bị coi là địa chỉ", banNao("toString", "thu") === null && banNao("__proto__", "thu") === null);

  // 2. config.js khi đóng gói ở máy (không qua Cloudflare) -------------------------------------------------------
  const localCfg = env => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hh86-bannao-may-"));
    fs.cpSync(path.join(ROOT, "app"), path.join(dir, "app"), { recursive: true });
    fs.cpSync(path.join(ROOT, "cloudflare"), path.join(dir, "cloudflare"), { recursive: true });
    runNode([path.join(dir, "app", "build.mjs")], Object.assign({ SUPABASE_PUBLISHABLE_KEY: KHOA_GIA, HH86_CONFIG_FROM_SERVER: "" }, env));
    const w = {}; new Function("window", fs.readFileSync(path.join(dir, "dist", "app", "config.js"), "utf8"))(w);
    fs.rmSync(dir, { recursive: true, force: true });
    return w.HH86_CONFIG;
  };
  ok("2.01 đóng gói ở máy, project thử, HH86_ENV=thu → env thu", localCfg({ SUPABASE_URL: THU, HH86_ENV: "thu" }).env === "thu");
  ok("2.02 đóng gói ở máy, project chính, HH86_ENV=chinh → env chinh", localCfg({ SUPABASE_URL: CHINH, HH86_ENV: "chinh" }).env === "chinh");
  ok("2.03 đóng gói ở máy, không đặt HH86_ENV → không xác định", localCfg({ SUPABASE_URL: THU, HH86_ENV: "" }).env === null);

  // 3. Worker thật + trình duyệt ---------------------------------------------------------------------------------
  const worker = (await import(pathToFileURL(path.join(tmp, "cloudflare", "worker.js")).href)).default;
  let ENV = {};
  const PORT = 8791;
  const srv = http.createServer(async (q, r) => {
    const res = await worker.fetch(new Request("http://127.0.0.1:" + PORT + q.url, { method: q.method, headers: q.headers }), ENV);
    r.statusCode = res.status;
    res.headers.forEach((v, k) => r.setHeader(k, v));
    r.end(Buffer.from(await res.arrayBuffer()));
  });
  await new Promise(res => srv.listen(PORT, "127.0.0.1", res));
  const browser = await chromium.launch();

  async function xem(env) {
    ENV = env;
    const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
    const pg = await ctx.newPage();
    const external = [];
    await pg.route(/^https:\/\/.*supabase\.co\//, rt => { external.push(rt.request().url()); rt.abort(); });
    const errs = []; pg.on("pageerror", e => errs.push(e.message));
    const cfgText = await (await worker.fetch(new Request("http://x/config.js"), env)).text();
    await pg.goto("http://127.0.0.1:" + PORT + "/");
    await pg.waitForFunction(() => { const b = document.getElementById("env-banner"); return b && !b.hidden; }, null, { timeout: 15000 }).catch(() => {});
    const b = await pg.evaluate(() => { const el = document.getElementById("env-banner");
      return el ? { hidden: el.hidden, text: el.textContent, env: el.dataset.env, cls: el.className, bg: getComputedStyle(el).backgroundColor } : null; });
    await ctx.close();
    return { b, errs, cfgText };
  }
  const cases = [
    ["3.01 Worker bản thử", { SUPABASE_URL: THU, HH86_ENV: "thu", SUPABASE_PUBLISHABLE_KEY: KHOA_GIA }, "thu"],
    ["3.02 Worker chính thức", { SUPABASE_URL: CHINH, HH86_ENV: "chinh", SUPABASE_PUBLISHABLE_KEY: KHOA_GIA }, "chinh"],
    ["3.03 Khai báo chính thức nhưng địa chỉ bản thử", { SUPABASE_URL: THU, HH86_ENV: "chinh", SUPABASE_PUBLISHABLE_KEY: KHOA_GIA }, "unknown"],
    ["3.04 Khai báo bản thử nhưng địa chỉ chính thức", { SUPABASE_URL: CHINH, HH86_ENV: "thu", SUPABASE_PUBLISHABLE_KEY: KHOA_GIA }, "unknown"],
    ["3.05 Thiếu HH86_ENV (Worker cài theo kiểu cũ)", { SUPABASE_URL: CHINH, SUPABASE_PUBLISHABLE_KEY: KHOA_GIA }, "unknown"],
    ["3.06 Địa chỉ lạ", { SUPABASE_URL: "https://khac.supabase.co", HH86_ENV: "thu", SUPABASE_PUBLISHABLE_KEY: KHOA_GIA }, "unknown"],
  ];
  const TEXT = { thu: M["app.banner"], chinh: M["app.bannerProd"], unknown: M["app.bannerUnknown"] };
  const BG = { thu: "rgb(255, 243, 205)", chinh: "rgb(209, 240, 220)", unknown: "rgb(248, 215, 218)" };
  for (const [name, env, want] of cases) {
    const { b, errs, cfgText } = await xem(env);
    ok(name + ": dải hiện", b && !b.hidden, b);
    ok(name + ": đúng chữ", b && b.text === TEXT[want], b && b.text);
    ok(name + ": đúng màu", b && b.bg === BG[want], b && b.bg);
    ok(name + ": đúng dấu bản", b && b.env === want, b && b.env);
    ok(name + ": không hiện chữ của bản khác", b && Object.entries(TEXT).every(([k, v]) => k === want || !b.text.includes(v)));
    ok(name + ": không lỗi trang", errs.length === 0, errs);
    ok(name + ": config.js không có khóa bí mật", !/sb_secret_/.test(cfgText));
  }
  // Worker chưa dán khóa: app báo thiếu khóa, không hiện dải bản nào (không đoán).
  {
    const { b } = await xem({ SUPABASE_URL: CHINH, HH86_ENV: "chinh" });
    ok("3.07 Chưa dán khóa: không hiện dải bản nào", b && b.hidden, b);
  }
  // Lỡ dán khóa bí mật: config.js không trả khóa ra.
  {
    const t = await (await worker.fetch(new Request("http://x/config.js"), { SUPABASE_URL: CHINH, HH86_ENV: "chinh", SUPABASE_PUBLISHABLE_KEY: "sb_secret_" + "gia" })).text();
    ok("3.08 Lỡ dán khóa bí mật: config.js không trả khóa", !/sb_secret_/.test(t) && /"supabaseKey":null/.test(t), t);
  }

  await browser.close(); srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`App hiện rõ bản nào: ${pass} đạt, ${fail} không đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
