// HH86 – phần nhỏ chạy trên Cloudflare cho app cách 2.
// Gửi các file giao diện (gói sẵn trong assets.gen.js từ dist/app) và trả về /config.js
// từ cài đặt chủ đã dán trên Cloudflare (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY), để khóa không nằm trong code.
// Chỉ chấp nhận khóa CÔNG KHAI. Nếu lỡ dán khóa bí mật thì không trả khóa ra, app sẽ báo "chưa cài khóa".

import ASSETS from "./assets.gen.js";
import { banNao } from "./du-an.mjs";

function jwtRole(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))).role || null;
  } catch {
    return null;
  }
}

function isPublishable(key) {
  if (!key || key.startsWith("sb_secret_")) return false;
  return key.startsWith("sb_publishable_") || jwtRole(key) === "anon";
}

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
    "connect-src 'self' https://*.supabase.co; manifest-src 'self'; worker-src 'self'; " +
    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function withHeaders(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/config.js") {
      const supabaseUrl = String(env.SUPABASE_URL || "");
      const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
      const ok = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl) && isPublishable(key);
      // Bản nào: "thu" (chạy thử) hoặc "chinh" (chính thức). HH86_ENV đặt trong wrangler.jsonc cùng chỗ với SUPABASE_URL;
      // chỉ báo một bản khi HH86_ENV và SUPABASE_URL cùng chỉ bản đó (du-an.mjs). Lệch hay lạ thì null: app hiện dải đỏ "không xác định được bản".
      const which = banNao(supabaseUrl, String(env.HH86_ENV || ""));
      const body = "window.HH86_CONFIG = " +
        JSON.stringify(ok ? { supabaseUrl, supabaseKey: key, env: which } : { supabaseUrl: null, supabaseKey: null, env: which }) + ";\n";
      return withHeaders(new Response(body, {
        headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" },
      }));
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return withHeaders(new Response("Method Not Allowed", { status: 405 }));
    }
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = Object.prototype.hasOwnProperty.call(ASSETS, path) ? ASSETS[path] : null;
    if (!file) return withHeaders(new Response("Not Found", { status: 404, headers: { "content-type": "text/plain" } }));
    if (request.headers.get("if-none-match") === file.etag) {
      return withHeaders(new Response(null, { status: 304, headers: { etag: file.etag } }));
    }
    const bytes = Uint8Array.from(atob(file.b64), c => c.charCodeAt(0));
    return withHeaders(new Response(request.method === "HEAD" ? null : bytes, {
      headers: { "content-type": file.type, etag: file.etag, "cache-control": "no-cache" },
    }));
  },
};
