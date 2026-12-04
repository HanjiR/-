// Quét tìm thứ giống khóa bí mật trước khi lưu code (commit).
// Chạy tự động qua .githooks/pre-commit. Chạy tay toàn repo: node scripts/kiem_khoa.mjs --tat-ca
// Thấy nghi vấn thì DỪNG commit và chỉ in tên file + loại khóa, không in giá trị khóa.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const all = process.argv.includes("--tat-ca");
const files = execFileSync("git", all ? ["ls-files", "-z"] : ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"], { encoding: "utf8" })
  .split("\0").filter(Boolean);

const rules = [
  ["Khóa bí mật Supabase (sb_secret_)", /sb_secret_[A-Za-z0-9_-]{8,}/],
  ["Khóa công khai Supabase dán thẳng vào code", /sb_publishable_[A-Za-z0-9_-]{8,}/],
  ["Token quản lý Supabase (sbp_)", /sbp_[A-Za-z0-9]{20,}/],
  ["Khóa riêng (private key)", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Khóa AI (sk-...)", /\bsk-(ant-|proj-)?[A-Za-z0-9_-]{20,}/],
  ["Khóa Google (AIza...)", /AIza[0-9A-Za-z_-]{35}/],
  ["Token GitHub", /\b(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}/],
  ["Mật khẩu trong địa chỉ cơ sở dữ liệu", /postgres(ql)?:\/\/[^:\s"'/]+:[^@\s"']{6,}@/],
];
const jwtRole = t => { try { return JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).role; } catch { return null; } };

const bad = [];
for (const f of files) {
  if (/^\.env(\.|$)/.test(f.split("/").pop()) && !f.endsWith(".env.example")) { bad.push(f + ": file .env không được đưa lên GitHub"); continue; }
  let text;
  try { text = all ? readFileSync(f, "latin1") : execFileSync("git", ["show", ":" + f], { encoding: "latin1", maxBuffer: 64 << 20 }); } catch { continue; }
  if (f === "scripts/kiem_khoa.mjs") continue;
  for (const [name, re] of rules) if (re.test(text)) bad.push(f + ": " + name);
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g))
    if (jwtRole(m[0]) === "service_role") bad.push(f + ": khóa service_role của Supabase");
}
if (bad.length) {
  console.error("DỪNG: tìm thấy thứ giống khóa bí mật (không in giá trị):\n - " + bad.join("\n - "));
  console.error("Bỏ khóa khỏi file, đưa vào .env.local hoặc phần cài đặt của dịch vụ, rồi commit lại.");
  process.exit(1);
}
console.log("Kiểm khóa: không thấy khóa bí mật trong " + files.length + " file.");
