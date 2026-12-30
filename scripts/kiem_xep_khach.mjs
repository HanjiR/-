// Bộ thử logic (30/12/2026): danh sách Đã mua xếp bằng cách mới (tính trạng thái mỗi khách một lần, L.boughtRows) ra thứ tự và trạng thái y hệt cách cũ
// (tính lại ở mỗi lần so sánh), trên nhiều bộ khách giả ngẫu nhiên, cố ý nhiều khách trùng tên, trùng hạng. Chạy: node scripts/kiem_xep_khach.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url), path = require("path"), fs = require("fs");
const LG = fs.readFileSync(path.resolve(process.env.HH86_APP || new URL("../app", import.meta.url).pathname, "js/logic.js"), "utf8");
const nap = src => { const g = {}; new Function("globalThis", "window", "module", src)(g, g, undefined); return g.HH86Logic; }, L = nap(LG);
let pass = 0, fail = 0;
const ok = (ten, dung, ct) => { if (dung) pass++; else { fail++; console.log("KHÔNG ĐẠT:", ten, ct === undefined ? "" : JSON.stringify(ct)); } };
let h = 1; const nn = n => { h = (h * 1103515245 + 12345) % 2147483648; return Math.floor(h / 2147483648 * n); }, chon = xs => xs[nn(xs.length)];
// Tên khó xếp: dấu tiếng Việt, hoa thường, chữ Đ, số, khoảng trắng, chữ dựng sẵn và chữ tổ hợp, trùng hẳn, rỗng.
const TEN = ["Bếp Mẫu", "bếp mẫu", "Bệp Mẫu", "Bep Mau", "Đại Lý Mẫu", "Dại Lý Mẫu", "đại lý mẫu", "Ẩm Thực Mẫu", "Âm Thực Mẫu", "Ăn Vặt Mẫu", "Quán Mẫu 2", "Quán Mẫu 10", "Quán  Mẫu 2", "Quán Mẫu 2".normalize("NFD"), "Ơ Mẫu", "Ô Mẫu", "O Mẫu", "", "Ứng Mẫu", "Ưng Mẫu", "(Mẫu)", "Mẫu-A", "Mẫu A"];
const HOM = "2026-12-30", NHOM = [{ id: "a", defaultCycleDays: 7 }, { id: "b", defaultCycleDays: 30 }, { id: "c", defaultCycleDays: null }, { id: "event", defaultCycleDays: null }];
const ngay = n => L.addDays(HOM, n);
function khach(i) {
  const no = chon([0, 0, 1, 500000]);
  return { id: "k" + i, name: chon(TEN) + (nn(3) ? "" : " " + nn(4)), group: chon(NHOM).id, status: chon(["active", "active", "prospect", "stopped"]), debt: no, debtDue: no && nn(5) ? ngay(chon([-40, -1, 0, 1, 9])) : null,
    orderCount: nn(6), medianCycle: chon([null, 0, 3, 10]), manualCycle: chon([null, null, 5]), lastBuy: nn(6) ? ngay(-chon([0, 1, 2, 3, 5, 6, 7, 8, 10, 11, 15, 16, 29, 45, 46, 200])) : null };
}
const bo = n => ({ D: { today: HOM, groups: NHOM, longAgoPct: chon([150, 150, 120, null]) }, ks: Array.from({ length: n }, (_, i) => khach(i)) });
// Cách cũ (bản f011240), chép nguyên: xếp ngay trên mảng, tính lại trạng thái ở mỗi lần so.
function cu(D, ks) {
  const list = ks.slice(), rank = c => { const b = L.statusOf(D, c, D.longAgoPct).badges; return b.includes("overdue") ? 0 : b.includes("longAgo") ? 1 : b.includes("dueSoon") ? 2 : 3; };
  list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "vi"));
  return list.map(c => ({ id: c.id, st: L.statusOf(D, c, D.longAgoPct) }));
}
const BO = [0, 1, 2, 3, 11, 12].flatMap(n => [bo(n), bo(n), bo(n)]).concat(Array.from({ length: 400 }, () => bo(5 + nn(150))), [bo(3000), bo(3000)]);
const moi = (X, D, ks) => X.boughtRows(D, ks, D.longAgoPct).map(x => ({ id: x.c.id, st: x.st }));
const lech = X => BO.findIndex(({ D, ks }) => JSON.stringify(moi(X, D, ks)) !== JSON.stringify(cu(D, ks)));
ok(`${BO.length} bộ khách: thứ tự và trạng thái y hệt cách cũ`, lech(L) === -1, lech(L));
// Bộ giả có đủ ca cần thử: cả bốn hạng, và khách cùng hạng cùng tên (chỉ còn thứ tự đang có quyết định).
{ const hang = new Set(); let trung = 0; BO.forEach(({ D, ks }) => { const x = L.boughtRows(D, ks, D.longAgoPct); x.forEach((r, i) => { hang.add(r.rank); if (i && x[i - 1].rank === r.rank && x[i - 1].c.name === r.c.name) trung++; }); });
  ok("bộ giả có đủ bốn hạng và nhiều cặp bằng nhau hẳn", hang.size === 4 && trung > 500, [hang.size, trung]); }
{ const { D, ks } = BO[BO.length - 1], giu = JSON.stringify(ks); L.boughtRows(D, ks, D.longAgoPct); ok("không đổi mảng đưa vào", JSON.stringify(ks) === giu); }
// Mỗi khách chỉ tính trạng thái một lần: đếm số lần đọc cột trạng thái khách (statusOf đọc đúng một lần).
{ const { D, ks } = BO[BO.length - 1]; let n = 0; const dem = ks.map(k => Object.defineProperty({ ...k }, "status", { get: () => { n++; return k.status; } })); L.boughtRows(D, dem, D.longAgoPct); ok("mỗi khách tính một lần", n === ks.length, [n, ks.length]); }
// Ca phá: cố ý làm sai thì phép so phải thấy.
const pha = (ten, a, b) => { if (LG.split(a).length !== 2) return ok("ca phá không thấy đúng một chỗ: " + ten, false); ok("ca phá bị thấy: " + ten, lech(nap(LG.replace(a, b))) !== -1); };
pha("bỏ hạng lâu chưa mua", `b.includes("longAgo") ? 1 : b.includes("dueSoon")`, `b.includes("dueSoon")`);
pha("đổi chỗ hai hạng", `b.includes("overdue") ? 0 : b.includes("longAgo") ? 1`, `b.includes("overdue") ? 1 : b.includes("longAgo") ? 0`);
pha("xếp tên không theo tiếng Việt", `x.c.name.localeCompare(y.c.name, "vi")`, `(x.c.name < y.c.name ? -1 : x.c.name > y.c.name ? 1 : 0)`);
pha("bằng nhau thì đảo thứ tự", `x.c.name.localeCompare(y.c.name, "vi"));`, `x.c.name.localeCompare(y.c.name, "vi") || -1);`);
pha("bỏ xếp theo tên", `x.rank - y.rank || x.c.name.localeCompare(y.c.name, "vi")`, `x.rank - y.rank`);
pha("quên tỉ lệ lâu chưa mua của cửa hàng", `const st = statusOf(D, c, longAgoPct), b`, `const st = statusOf(D, c), b`);
console.log(`Xếp danh sách Đã mua: ${pass} đạt, ${fail} không đạt`); process.exit(fail ? 1 : 0);
