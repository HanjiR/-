// HH86 – phần nhỏ chạy trên Cloudflare cho app cách 2.
// Mọi file giao diện do Cloudflare gửi thẳng (thư mục dist/app). Phần này chỉ làm 1 việc: trả về /config.js
// từ cài đặt chủ đã dán trên Cloudflare (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY), để khóa không nằm trong code.
// Chỉ chấp nhận khóa CÔNG KHAI. Nếu lỡ dán khóa bí mật thì không trả khóa ra, app sẽ báo "chưa cài khóa".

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
      const body = "window.HH86_CONFIG = " +
        JSON.stringify(ok ? { supabaseUrl, supabaseKey: key } : { supabaseUrl: null, supabaseKey: null }) + ";\n";
      return withHeaders(new Response(body, {
        headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" },
      }));
    }
    return withHeaders(await env.ASSETS.fetch(request));
  },
};
