// Bộ thử trình duyệt "mở app khi mất mạng" (Codex a4e581a mục 6, 17/12/2026), khởi động ngoại tuyến THẬT:
// dựng bản đóng gói bằng app/build.mjs, mở trang khi có mạng để Service Worker cài đủ bộ tệp, rồi cắt mạng (trình duyệt ngoại tuyến)
// và mở lại trang. config.js không nằm trong bộ nhớ đệm (đổi theo nơi chạy, máy chủ trả "no-store"), nên khi mất mạng không tải được.
// App phải báo "Mất mạng, kết nối lại để dùng", không được báo "chưa được cài khóa kết nối". Có mạng lại thì tự mở lại.
// Ca đối chứng: có mạng nhưng máy chủ thật sự không có cấu hình thì vẫn báo thiếu cấu hình. Chỉ dữ liệu giả, không gọi máy chủ thật.
// Chạy: node scripts/thu_trinh_duyet_ngoai_tuyen.cjs
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");

const ROOT = path.join(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hh86-ngoai-tuyen-"));
fs.cpSync(path.join(ROOT, "app"), path.join(tmp, "app"), { recursive: true });
cp.execFileSync(process.execPath, [path.join(tmp, "app", "build.mjs")], { env: Object.assign({}, process.env, { HH86_CONFIG_FROM_SERVER: "1" }), stdio: "pipe" });
const DIST = path.join(tmp, "dist", "app");

let noConfig = false;
const PORT = 8785;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") {
    r.setHeader("content-type", "text/javascript"); r.setHeader("cache-control", "no-store");
    r.end(noConfig ? "// chưa cài khóa" : 'window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return;
  }
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const ext = path.extname(f);
  r.setHeader("content-type", ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".png" ? "image/png" : ext === ".webmanifest" ? "application/manifest+json" : "text/html");
  r.setHeader("cache-control", "no-cache");
  r.end(fs.readFileSync(f));
});

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };
const OFFLINE = "Mất mạng, kết nối lại để dùng";

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
    await ctx.route("https://mock.supabase.co/**", rt => rt.fulfill({ headers: { "access-control-allow-origin": "*" }, json: {} }));
    const pg = await ctx.newPage();
    const errs = []; pg.on("pageerror", e => errs.push(e.message));
    const shown = () => pg.$eval("#load-error", e => e.hidden ? "" : e.textContent.trim()).catch(() => "");
    // 1) Có mạng: mở app (chưa đăng nhập: màn đăng nhập), cài Service Worker như app làm trên https.
    await pg.goto(`http://localhost:${PORT}/`);
    await pg.waitForSelector("#screen-login:not([hidden]), #load-error:not([hidden])", { timeout: 20000 });
    ok("có mạng: mở được màn đăng nhập", !!(await pg.$("#screen-login:not([hidden])")), await shown());
    await pg.evaluate(() => navigator.serviceWorker.register("sw.js"));
    const ready = await pg.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 100; i++) {
        const keys = await caches.keys();
        for (const k of keys) if (await (await caches.open(k)).match("/__hh86_du_bo__")) return true;
        await new Promise(r => setTimeout(r, 100));
      }
      return false;
    });
    ok("Service Worker đã cài đủ bộ tệp giao diện", ready);
    // 2) Cắt mạng, mở lại trang: trang lấy từ bộ nhớ đệm, config.js không tải được.
    await ctx.setOffline(true);
    await pg.reload({ waitUntil: "load" }).catch(() => {});
    await pg.waitForSelector("#load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 20000 });
    await pg.waitForTimeout(300);
    const msg = await shown();
    ok(`mất mạng: báo "${OFFLINE}"`, msg.includes(OFFLINE), msg);
    ok(`mất mạng: KHÔNG báo "chưa được cài khóa kết nối"`, !/khóa kết nối/.test(msg), msg);
    ok("mất mạng: không vào màn đăng nhập hay màn có số", !(await pg.$("#screen-login:not([hidden])")) && !(await pg.$("#app-shell:not([hidden])")));
    // 3) Có mạng lại: app tự mở lại (không phải bấm gì).
    await ctx.setOffline(false);
    await pg.waitForSelector("#screen-login:not([hidden])", { timeout: 15000 }).catch(() => {});
    ok("có mạng lại: app tự mở lại, vào màn đăng nhập", !!(await pg.$("#screen-login:not([hidden])")), await shown());
    // 4) Đối chứng: có mạng nhưng máy chủ không có cấu hình: vẫn báo thiếu cấu hình (không đổ hết cho mất mạng).
    noConfig = true;
    await pg.reload({ waitUntil: "load" });
    await pg.waitForSelector("#load-error:not([hidden])", { timeout: 15000 }).catch(() => {});
    const m2 = await shown();
    ok("có mạng, thiếu cấu hình: vẫn báo thiếu khóa kết nối", /khóa kết nối/.test(m2) && !m2.includes(OFFLINE), m2);
    ok("không lỗi trên trang", !errs.length, errs.slice(0, 3));
    await ctx.close();
  } catch (e) { fail++; console.log("LỖI:", e.message.split("\n")[0]); }
  await browser.close(); srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`Bộ thử trình duyệt Mở app khi mất mạng: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
