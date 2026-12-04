// Chép phần dùng chung từ app cách 2 sang cách 1, để hai cách dùng đúng cùng một phần tính toán, cùng chữ, cùng giao diện.
// Chạy tự động trước khi build (npm run build / deploy).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";
const root = new URL("../../app/", import.meta.url);
mkdirSync(new URL("../lib/shared/", import.meta.url), { recursive: true });
// Chữ tiếng Việt: chạy file vi.js trong hộp kín rồi lấy object ra thành JSON.
const box = { window: {} };
vm.runInNewContext(readFileSync(new URL("messages/vi.js", root), "utf8"), box);
writeFileSync(new URL("../lib/shared/vi.json", import.meta.url), JSON.stringify(box.window.HH86_MESSAGES, null, 1));
// Phần tính toán: bọc lại thành module.
const logic = readFileSync(new URL("js/logic.js", root), "utf8");
writeFileSync(new URL("../lib/shared/logic.js", import.meta.url),
  "// Sinh tự động từ app/js/logic.js. Không sửa tay.\nconst __root = {};\n" +
  logic.replace('})(typeof window !== "undefined" ? window : globalThis);', "})(__root);") +
  "\nexport default __root.HH86Logic;\n");
writeFileSync(new URL("../app/globals.css", import.meta.url), readFileSync(new URL("styles.css", root), "utf8"));
console.log("Đã chép phần dùng chung từ app/ (cách 2).");
