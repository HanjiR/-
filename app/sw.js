// Bộ nhớ đệm cho phần giao diện của app, để mở nhanh và cài được lên màn hình chính.
// Chỉ lưu file của app cùng địa chỉ. Không bao giờ lưu dữ liệu từ Supabase.
// Luôn hỏi mạng trước, mất mạng mới dùng bản đã lưu, nên không bị kẹt ở bản cũ.
const CACHE = "hh86-shell-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});
