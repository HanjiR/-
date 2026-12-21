// Bộ nhớ đệm cho phần giao diện của app, để mở nhanh, mở được khi mất mạng và cài được lên màn hình chính.
// Chỉ lưu file của app cùng địa chỉ. Không bao giờ lưu dữ liệu từ Supabase, không lưu config.js.
//
// Codex 5ebca6e mục 2 (17/12/2026): không bao giờ chạy lẫn tệp của hai bản. Lúc đóng gói (app/build.mjs), mỗi bản được gắn
// một mã phiên bản và danh sách tệp kèm dấu vân tay (SHA-256). Service Worker của bản mới tải ĐỦ cả bộ, kiểm từng tệp đúng dấu
// vân tay, rồi mới chuyển sang bộ mới; thiếu hay lẫn một tệp thì không cài, bản cũ (đủ bộ) vẫn dùng tiếp, lần sau thử lại.
// Mỗi lần mở trang chỉ lấy tệp từ đúng một bộ. Bộ cũ được giữ cho tới khi bộ mới vào hẳn.
const VERSION = /* hh86-build */ "__HH86_BUILD__";
const FILES = {} /* __HH86_FILES__ */;
const CACHE = "hh86-shell-" + VERSION;
const DONE = "/__hh86_du_bo__";

async function hex(buf) {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("");
}

self.addEventListener("install", e => e.waitUntil((async () => {
  const paths = Object.keys(FILES);
  if (paths.length) {
    const got = [];
    for (const p of paths) {
      const res = await fetch(new URL(p, self.location).href, { cache: "reload" });
      if (!res.ok) throw new Error("thiếu tệp " + p);
      if (await hex(await res.clone().arrayBuffer()) !== FILES[p]) throw new Error("lẫn bản ở tệp " + p);
      got.push([p, res]);
    }
    const c = await caches.open(CACHE);
    for (const [p, res] of got) await c.put(new URL(p, self.location).href, res);
    await c.put(new URL(DONE, self.location).href, new Response(VERSION));
  }
  await self.skipWaiting();
})()));

self.addEventListener("activate", e => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith("hh86-shell-") && k !== CACHE).map(k => caches.delete(k)));
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname === "/" ? "/index.html" : url.pathname;
  if (!Object.prototype.hasOwnProperty.call(FILES, path)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const done = await c.match(new URL(DONE, self.location).href);
    const hit = done ? await c.match(new URL(path, self.location).href) : undefined;
    return hit || fetch(e.request);
  })());
});
