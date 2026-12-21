// Bộ thử "không chạy lẫn phiên bản" (Codex 5ebca6e mục 2, 17/12/2026). Mô phỏng Service Worker (sw.js) trong Node:
// dựng hai bản app (bản 1, bản 2) bằng chính app/build.mjs, cài bản 1, rồi đưa bản 2 lên trong lúc máy chủ (hoặc bộ nhớ đệm
// dọc đường) còn trả một tệp cũ: app.js cũ, logic.js cũ, hoặc vi.js cũ. Mỗi lần mở trang, mọi tệp giao diện phải cùng một bản.
// Chỉ dữ liệu giả, không gọi mạng thật. Chạy: node scripts/kiem_sw_phien_ban.mjs
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

// Dựng một bản từ app/ (có thể sửa vài tệp trước khi dựng). Trả về { đường dẫn: nội dung } của dist/app.
const tmp = mkdtempSync(join(tmpdir(), "hh86-sw-"));
function build(tag, edit) {
  const dir = join(tmp, tag);
  cpSync(join(ROOT, "app"), join(dir, "app"), { recursive: true });
  if (edit) edit(join(dir, "app"));
  execFileSync(process.execPath, [join(dir, "app", "build.mjs")], { env: Object.assign({}, process.env, { HH86_CONFIG_FROM_SERVER: "1" }), stdio: "pipe" });
  const out = join(dir, "dist", "app"), files = {};
  const walk = d => readdirSync(d).forEach(n => { const p = join(d, n); if (statSync(p).isDirectory()) return walk(p);
    const rel = "/" + relative(out, p).split("\\").join("/"); const buf = readFileSync(p);
    files[rel] = /\.(png|ico|jpg)$/.test(rel) ? buf : buf.toString("utf8"); });
  walk(out);
  return files;
}
const bump = (f, mark) => d => { const p = join(d, f); writeFileSync(p, readFileSync(p, "utf8") + `\n// ${mark}\n`); };
const V1 = build("b1");
// index.html, styles.css cũng khác giữa hai bản.
const V2b = build("b2b", d => { ["js/app.js", "js/logic.js", "messages/vi.js", "styles.css"].forEach(f => bump(f, "ban-2")(d));
  const p = join(d, "index.html"); writeFileSync(p, readFileSync(p, "utf8").replace("</body>", "<!-- ban-2 --></body>")); });
ok("Hai bản dựng ra khác nhau ở app.js, logic.js, vi.js", V1["/js/app.js"] !== V2b["/js/app.js"] && V1["/js/logic.js"] !== V2b["/js/logic.js"] && V1["/messages/vi.js"] !== V2b["/messages/vi.js"]);

// ---------- mô phỏng trình duyệt ----------
const ORIGIN = "https://app.thu";
function makeCaches() {
  const store = new Map();
  const cacheOf = name => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name), key = r => new URL(typeof r === "string" ? r : r.url, ORIGIN).href;
    return {
      match: async r => (m.has(key(r)) ? m.get(key(r)).clone() : undefined),
      put: async (r, res) => { m.set(key(r), res.clone()); },
      add: async r => { const res = await globalThis.__net(new Request(new URL(r, ORIGIN))); if (!res.ok) throw new Error("add"); m.set(key(r), res); },
      addAll: async rs => { const got = []; for (const r of rs) { const res = await globalThis.__net(new Request(new URL(r, ORIGIN))); if (!res.ok) throw new Error("addAll"); got.push([key(r), res]); } got.forEach(([k, v]) => m.set(k, v)); },
      keys: async () => [...m.keys()].map(u => new Request(u)),
      delete: async r => m.delete(key(r)),
    };
  };
  return {
    open: async name => cacheOf(name),
    has: async name => store.has(name),
    keys: async () => [...store.keys()],
    delete: async name => store.delete(name),
    match: async r => { for (const n of store.keys()) { const x = await cacheOf(n).match(r); if (x) return x; } return undefined; },
    _names: () => [...store.keys()],
  };
}
let SERVER = {}, ONLINE = true;
const net = async req => {
  if (!ONLINE) throw new TypeError("Failed to fetch");
  const u = new URL(typeof req === "string" ? req : req.url, ORIGIN);
  const p = u.pathname === "/" ? "/index.html" : u.pathname;
  return SERVER[p] !== undefined ? new Response(SERVER[p], { status: 200 }) : new Response("Not Found", { status: 404 });
};
globalThis.__net = net;
function makeSW(code, caches) {
  const L = {};
  const self = { location: new URL("/sw.js", ORIGIN), addEventListener: (t, f) => (L[t] = L[t] || []).push(f),
    skipWaiting: async () => {}, clients: { claim: async () => {}, matchAll: async () => [] }, registration: { scope: ORIGIN + "/" } };
  const ctx = vm.createContext({ self, caches, fetch: net, Response, Request, Headers, URL, crypto: globalThis.crypto, TextEncoder, TextDecoder, console, Promise, setTimeout });
  vm.runInContext(code, ctx);
  const life = async type => { const ps = []; (L[type] || []).forEach(f => f({ waitUntil: p => ps.push(p) })); await Promise.all(ps); };
  return {
    install: () => life("install"),
    activate: () => life("activate"),
    async get(path) {
      const req = new Request(ORIGIN + path);
      let res = null;
      const ev = { request: req, respondWith: p => { res = p; }, waitUntil: () => {} };
      (L.fetch || []).forEach(f => f(ev));
      const r = res ? await res : await net(req);
      return r ? await r.text() : null;
    },
  };
}
// Bộ tệp một lần mở trang: trang chính và các tệp chạy.
const PAGE = ["/", "/js/app.js", "/js/logic.js", "/messages/vi.js", "/styles.css"];
async function openPage(sw, A, B) {
  const ver = {};
  for (const p of PAGE) {
    const t = await sw.get(p), f = p === "/" ? "/index.html" : p;
    ver[p] = t === A[f] ? "1" : t === B[f] ? "2" : "?";
  }
  return ver;
}
const oneVersion = v => new Set(Object.values(v)).size === 1 && !Object.values(v).includes("?");

// Cài bản 1 đầy đủ.
async function startV1() {
  const caches = makeCaches(); SERVER = Object.assign({}, V1); ONLINE = true;
  const sw1 = makeSW(V1["/sw.js"], caches); await sw1.install(); await sw1.activate();
  return { caches, active: sw1 };
}
{
  const { active } = await startV1();
  const v = await openPage(active, V1, V2b);
  ok("Bản 1 cài đủ: mở trang toàn bản 1", oneVersion(v) && v["/"] === "1", v);
}
// Ba ca của Codex: đưa bản 2 lên nhưng một tệp vẫn là bản cũ.
for (const old of ["/js/app.js", "/js/logic.js", "/messages/vi.js"]) {
  const st = await startV1();
  SERVER = Object.assign({}, V2b, { [old]: V1[old] });
  const sw2 = makeSW(V2b["/sw.js"], st.caches);
  let installed = true;
  try { await sw2.install(); await sw2.activate(); st.active = sw2; } catch (_) { installed = false; }
  const v = await openPage(st.active, V1, V2b);
  ok(`Bản 2 lên mà ${old} còn bản cũ: mở trang không lẫn (tất cả một bản)`, oneVersion(v), v);
  ok(`Bản 2 lên mà ${old} còn bản cũ: chưa chuyển sang bản 2 khi chưa tải đủ cả bộ (vẫn bản 1 trọn vẹn)`, v["/"] === "1" && !installed, { v, installed });
  // Máy chủ trả đủ bản 2 thì lần cập nhật sau chuyển trọn sang bản 2.
  SERVER = Object.assign({}, V2b);
  const sw2b = makeSW(V2b["/sw.js"], st.caches);
  await sw2b.install(); await sw2b.activate();
  const v2 = await openPage(sw2b, V1, V2b);
  ok(`Sau đó máy chủ trả đủ bản 2: chuyển trọn sang bản 2`, oneVersion(v2) && v2["/"] === "2", v2);
}
// Bản 2 đang tải (chưa xong): trang mở lúc đó vẫn là bản 1 trọn vẹn; tệp cũ còn giữ tới khi bản 2 vào hẳn.
{
  const st = await startV1();
  SERVER = Object.assign({}, V2b);
  const v = await openPage(st.active, V1, V2b);
  ok("Bản 2 đã lên máy chủ nhưng chưa cài xong: trang mở vẫn trọn bản 1 (không lấy tệp mới lẻ tẻ)", oneVersion(v) && v["/"] === "1", v);
  const sw2 = makeSW(V2b["/sw.js"], st.caches);
  await sw2.install();
  const v1b = await openPage(st.active, V1, V2b);
  ok("Bản 2 cài xong nhưng chưa vào hẳn: bộ tệp bản 1 vẫn còn, trang mở vẫn trọn bản 1", oneVersion(v1b) && v1b["/"] === "1", v1b);
  await sw2.activate();
  const v2 = await openPage(sw2, V1, V2b);
  ok("Bản 2 vào hẳn: trọn bản 2", oneVersion(v2) && v2["/"] === "2", v2);
  ONLINE = false;
  const v3 = await openPage(sw2, V1, V2b);
  ok("Mất mạng: vẫn mở được, trọn bản 2", oneVersion(v3) && v3["/"] === "2", v3);
  ONLINE = true;
}
// Mỗi bản dựng gắn cùng một mã phiên bản vào trang chính, app.js, logic.js, vi.js và sw.js (để app tự kiểm khi chạy).
const stamp = f => (f.match(/hh86-build(?:" content=)?[^A-Za-z0-9]{1,6}([0-9a-f]{12,})/) || [])[1];
const s1 = ["/index.html", "/js/app.js", "/js/logic.js", "/messages/vi.js", "/sw.js"].map(p => stamp(V1[p]));
const s2 = ["/index.html", "/js/app.js", "/js/logic.js", "/messages/vi.js", "/sw.js"].map(p => stamp(V2b[p]));
ok("Bản dựng gắn cùng một mã phiên bản vào 5 tệp", s1.every(x => x && x === s1[0]) && s2.every(x => x && x === s2[0]), { s1, s2 });
ok("Hai bản khác nội dung thì khác mã phiên bản", s1[0] && s2[0] && s1[0] !== s2[0], { a: s1[0], b: s2[0] });

rmSync(tmp, { recursive: true, force: true });
console.log(`Không chạy lẫn phiên bản (Service Worker): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
