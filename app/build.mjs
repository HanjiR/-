// Đóng gói app cách 2 vào thư mục dist/app để đưa lên Cloudflare (hoặc chạy thử ở máy).
//
// Khóa KHÔNG nằm trong code. Lúc đóng gói, script đọc 2 biến môi trường:
//   SUPABASE_URL              địa chỉ project Supabase
//   SUPABASE_PUBLISHABLE_KEY  khóa công khai (bắt đầu bằng sb_publishable_, hoặc khóa anon kiểu cũ)
// rồi ghi ra dist/app/config.js. Trên Cloudflare, chủ dán 2 giá trị này vào phần biến môi trường.
//
// Chặn an toàn: nếu khóa là khóa bí mật (sb_secret_… hoặc service_role) thì dừng, không đóng gói.
// Sau khi đóng gói, quét toàn bộ file đầu ra; thấy thứ giống khóa bí mật thì xóa đầu ra và báo lỗi.
//
// Chạy: node app/build.mjs
//
// Khi đưa lên Cloudflare (cách 2): đặt HH86_CONFIG_FROM_SERVER=1. Khi đó KHÔNG ghi config.js và không cần khóa lúc
// đóng gói; config.js do phần nhỏ trên Cloudflare (cloudflare/worker.js) trả về từ cài đặt chủ đã dán trên Cloudflare.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "dist", "app");
const fail = msg => { console.error("DỪNG: " + msg); process.exit(1); };

const url = (process.env.SUPABASE_URL || "").trim();
const key = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
const placeholderOk = process.env.HH86_ALLOW_PLACEHOLDER === "1"; // chỉ dùng khi thử ở máy, khóa thật do proxy chèn vào
const fromServer = process.env.HH86_CONFIG_FROM_SERVER === "1";

function jwtRole(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try { return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role || null; } catch { return null; }
}

if (!fromServer) {
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) fail("SUPABASE_URL chưa có hoặc sai dạng (https://<mã>.supabase.co).");
if (!key) fail("SUPABASE_PUBLISHABLE_KEY chưa có.");

const isPlaceholder = key === "proxy-injected";
if (isPlaceholder && !placeholderOk) fail("Khóa đang là giá trị giữ chỗ. Chỉ dùng khi thử ở máy (HH86_ALLOW_PLACEHOLDER=1).");
if (key.startsWith("sb_secret_")) fail("Đây là KHÓA BÍ MẬT (sb_secret_). Chỉ được dùng khóa công khai sb_publishable_.");
if (!isPlaceholder && !key.startsWith("sb_publishable_")) {
  const role = jwtRole(key);
  if (role !== "anon") fail(role === "service_role" ? "Đây là khóa service_role (bí mật). Chỉ được dùng khóa công khai." : "Khóa không đúng dạng khóa công khai.");
}
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const skip = new Set(["build.mjs", "README.md", "config.js", "tests"]);
for (const name of readdirSync(here)) {
  if (skip.has(name)) continue;
  cpSync(join(here, name), join(out, name), { recursive: true });
}
if (!fromServer) writeFileSync(join(out, "config.js"),
  "// Sinh tự động lúc đóng gói. Chỉ chứa địa chỉ và khóa CÔNG KHAI của Supabase.\n" +
  "window.HH86_CONFIG = " + JSON.stringify({ supabaseUrl: url, supabaseKey: key }) + ";\n");

// Quét đầu ra tìm thứ giống khóa bí mật.
const bad = [];
const walk = dir => readdirSync(dir).forEach(n => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return walk(p);
  const text = readFileSync(p, "latin1");
  if (/sb_secret_[A-Za-z0-9_-]{8,}/.test(text)) bad.push(relative(out, p) + " (sb_secret_)");
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
    if (jwtRole(m[0]) === "service_role") bad.push(relative(out, p) + " (service_role)");
  }
});
walk(out);
if (bad.length) { rmSync(out, { recursive: true, force: true }); fail("Tìm thấy thứ giống khóa bí mật trong: " + bad.join(", ")); }

console.log("Đã đóng gói vào dist/app. Không thấy khóa bí mật nào.");
