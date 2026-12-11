// Bộ thử phiếu: nội dung chuyển khoản trên mã QR và phần chuyển khoản của Phiếu giao hàng (11/12/2026).
// Chạy: node scripts/kiem_phieu_noi_dung_ck.mjs
// Mọi tên, số điện thoại, số tiền dưới đây đều là dữ liệu giả.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail === undefined ? "" : JSON.stringify(detail)); }
};
const note = (c, list) => L.transferNote("HH86", c, list || [c]);
const C = (id, name, phone, code) => ({ id, name, phone: phone || "", code: code || "KH-" + String(id).padStart(4, "0") });

// 1. Tên thường: bỏ dấu, in hoa, có "HH86 " ở đầu.
ok("1 bỏ dấu", note(C(1, "Quán Hải Sản Bà Tư")) === "HH86 QUAN HAI SAN BA TU", note(C(1, "Quán Hải Sản Bà Tư")));
ok("2 chữ đ", note(C(1, "Đỗ Đức")) === "HH86 DO DUC");
// 2. Không ký hiệu.
const sym = note(C(1, "Nhà hàng #1 (Cô Lan) - chi nhánh 2!"));
ok("3 bỏ ký hiệu", /^[A-Z0-9 ]+$/.test(sym) && !/\s{2}/.test(sym), sym);
// 3. Tối đa 25 ký tự tính cả "HH86 ", cắt ở chỗ cách.
const long = note(C(1, "Nhà hàng hải sản tươi sống Ánh Dương Bãi Cháy"));
ok("4 dài ≤ 25", long.length <= 25, long);
ok("5 cắt ở chỗ cách", long === "HH86 NHA HANG HAI SAN", long);
const oneWord = note(C(1, "Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
ok("6 một chữ quá dài cắt cứng", oneWord.length === 25 && oneWord.startsWith("HH86 A"), oneWord);
// 4. Không trùng thì không thêm số.
const a = C(1, "Chị Hoa", "0901234567"), b = C(2, "Anh Nam", "0907654321");
ok("7 không trùng không thêm số", note(a, [a, b]) === "HH86 CHI HOA");
// 5. Trùng tên (kể cả khác dấu, khác hoa thường) thì thêm 3 số cuối điện thoại.
const h1 = C(1, "Chị Hoa", "0901 234 567"), h2 = C(2, "chi hoa", "0912345888");
ok("8 trùng thêm 3 số cuối ĐT (1)", note(h1, [h1, h2]) === "HH86 CHI HOA 567", note(h1, [h1, h2]));
ok("9 trùng thêm 3 số cuối ĐT (2)", note(h2, [h1, h2]) === "HH86 CHI HOA 888", note(h2, [h1, h2]));
// 6. Trùng tên, thiếu điện thoại hoặc trùng 3 số cuối → phần số của mã khách.
const n1 = C(12, "Chị Hoa", ""), n2 = C(34, "Chị Hoa", "0900000567");
ok("10 thiếu ĐT dùng mã khách", note(n1, [n1, n2]) === "HH86 CHI HOA 0012", note(n1, [n1, n2]));
ok("11 bên kia vẫn dùng ĐT", note(n2, [n1, n2]) === "HH86 CHI HOA 567", note(n2, [n1, n2]));
const s1 = C(5, "Chị Hoa", "0901111567"), s2 = C(6, "Chị Hoa", "0902222567");
ok("12 trùng 3 số cuối ĐT dùng mã khách", note(s1, [s1, s2]) === "HH86 CHI HOA 0005" && note(s2, [s1, s2]) === "HH86 CHI HOA 0006");
// 7. Trùng tên dài: vẫn ≤ 25 ký tự, có số ở cuối.
const l1 = C(1, "Nhà hàng hải sản Ánh Dương", "0901234111"), l2 = C(2, "Nhà hàng hải sản Ánh Dương Hai", "0901234222");
const nl1 = note(l1, [l1, l2]);
ok("13 tên dài trùng sau khi cắt", nl1.length <= 25 && nl1.endsWith(" 111"), nl1);
// 8. Tên trống → mã khách.
ok("14 tên trống dùng mã khách", note(C(7, "  ###  ")) === "HH86 0007");
// 9. Mã QR: số tiền giữ nguyên, nội dung đúng như trên phiếu, CRC đúng.
const info = note(h1, [h1, h2]);
const p = L.vietQrPayload({ bin: "970436", account: "0123456789", amount: 1250000, info });
ok("15 QR có số tiền", p && p.includes("54071250000"), p);
ok("16 QR có nội dung mới", p && p.includes("0816" + info), p);
ok("17 QR không còn PHIEU", p && !p.includes("PHIEU"));
ok("18 QR CRC đúng", p && L.crc16(p.slice(0, -4)) === p.slice(-4));
ok("19 nội dung qua transferInfo không đổi", L.transferInfo(info) === info);
// 10. Mọi kết quả đều ≤ 25 ký tự và chỉ chữ in hoa, số, dấu cách.
const all = [a, b, h1, h2, n1, n2, s1, s2, l1, l2].map(c => note(c, [a, b, h1, h2, n1, n2, s1, s2, l1, l2]));
ok("20 tất cả ≤ 25 ký tự, đúng ký tự", all.every(x => x.length <= 25 && /^HH86 [A-Z0-9 ]+$/.test(x)), all);

console.log(`Bộ thử nội dung chuyển khoản: ${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
