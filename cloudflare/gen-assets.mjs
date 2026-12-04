// Gói các file giao diện trong dist/app vào cloudflare/assets.gen.js để worker.js tự gửi đi.
// Lý do: bước tải file riêng của Cloudflare dùng vé tạm, bị proxy bảo mật của môi trường đám mây đè mất.
// Chạy sau `HH86_CONFIG_FROM_SERVER=1 node app/build.mjs`.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "dist", "app");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml" };
const files = {};
const walk = dir => readdirSync(dir).forEach(n => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return walk(p);
  const type = TYPES[extname(n)];
  if (!type) throw new Error("Không biết loại file: " + n);
  const buf = readFileSync(p);
  files["/" + relative(src, p).split("\\").join("/")] = {
    type, etag: '"' + createHash("sha256").update(buf).digest("hex").slice(0, 16) + '"', b64: buf.toString("base64") };
});
walk(src);
if (!files["/index.html"]) throw new Error("Chưa đóng gói app (thiếu dist/app/index.html).");
if (files["/config.js"]) throw new Error("dist/app có config.js: hãy đóng gói với HH86_CONFIG_FROM_SERVER=1.");
writeFileSync(join(here, "assets.gen.js"), "// Sinh tự động bởi gen-assets.mjs. Không sửa tay.\nexport default " + JSON.stringify(files) + ";\n");
console.log("Đã gói " + Object.keys(files).length + " file vào cloudflare/assets.gen.js");
