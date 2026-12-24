// Bài thử bộ lọc lời khách private.cs_loc (docs/cua-duet.md mục 8.4). Chỉ chạy qua chay.sh, trên cơ sở dữ liệu tạm có khách giả của du_lieu_ten.sql.
// Loại câu: dt, tien, ten, link, lua = phải che; la = phải bị giữ; sach, thuong = câu thường; ntien, nrieng = xem cau_gia_4.txt.
// TRƯỢT nếu: thứ phải che còn trong bản lọc; câu có tên lạ, địa chỉ lạ mà không bị giữ lại; mất thứ phải giữ; lọc lần hai ra kết quả khác lần một.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const { PGH, PGPT, PGDB, HH86_XEM } = process.env;
let dat = 0, truot = 0;
const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 600))); };
const sql = q => { const r = spawnSync("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", PGH, "-p", PGPT, "-d", PGDB], { input: q, encoding: "utf8", maxBuffer: 1e8 });
  if (r.status) throw new Error(r.stderr.slice(0, 800)); return r.stdout.trim(); };
const lit = x => "'" + JSON.stringify(x).replace(/'/g, "''") + "'";
const loc = ds => JSON.parse(sql(`select json_agg(json_build_object('loc', a.loc, 'nghi', a.nghi, 'lai', b.loc) order by n) from json_array_elements_text(${lit(ds)}::json) with ordinality x(c, n), private.cs_loc(c) a, private.cs_loc(a.loc) b;`));
// So lỏng: bỏ dấu, chữ thường, bỏ mọi khoảng cách và dấu câu. Tên thì so theo từng chữ, để "Lan" không bị nhầm với "lang".
const bo = s => s.normalize("NFKC").replace(/[\u200b-\u200f\ufe0f\u20e3\u00ad]/g, "").toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const lien = s => bo(s).replace(/[^a-z0-9]/g, ""), chuBoNgoac = s => s.replace(/\[[^\]]*\]/g, " | ");
const con = (kieu, bi, ra) => { const r = chuBoNgoac(ra);
  if (kieu !== "ten") return r.split("|").some(m => lien(m).includes(lien(bi)));
  return new RegExp("(^|[^a-z0-9])" + bo(bi).split(/[^a-z0-9]+/).join("[^a-z0-9]*") + "($|[^a-z0-9])").test(bo(r)); };
const cau = readFileSync(new URL(process.argv[2] || "cau_gia.txt", import.meta.url), "utf8").split("\n").filter(x => x && !x.startsWith("#")).map(x => { const [loai, c, che, giu] = x.split("|"); return { loai, c, che: che.split(";").filter(Boolean), giu: giu.split(";").filter(Boolean) }; });
const kq = loc(cau.map(x => x.c)), dem = {};
cau.forEach((x, i) => { const k = kq[i], d = dem[x.loai] = dem[x.loai] || { cau: 0, giu: 0 }; d.cau++; if (k.nghi.length) d.giu++;
  const lot = x.che.filter(b => con(x.loai, b, k.loc)), mat = x.giu.filter(g => !lien(k.loc).includes(lien(g)));
  ok(`${x.loai}: ${x.c}`, !lot.length, { lot, ra: k.loc, nghi: k.nghi });
  if (x.giu.length) ok(`giữ lại: ${x.c}`, !mat.length, { mat, ra: k.loc });
  if (x.loai === "la") ok(`phải bị giữ chờ xem: ${x.c}`, k.nghi.length > 0, k);
  if (/^n(tien|rieng)$/.test(x.loai)) ok(`phải nghi đúng lý do, không che chữ: ${x.c}`, k.nghi.includes(x.loai === "ntien" ? "tien" : "rieng_tu") ? k.loc === x.c || x.loai === "ntien" : x.loai === "ntien" && !/(mốt|mot|ba tám|ba lăm|bốn hai|ba chín|ba bảy|ba sáu|bốn lăm|41|38|ba tư)/.test(k.loc), k);
  if (x.loai === "thuong" || x.loai === "sach") ok(`không nghi oan tiền, chuyện riêng: ${x.c}`, !k.nghi.includes("tien") && !k.nghi.includes("rieng_tu"), k);
  if (k.lai !== k.loc) ok(`lọc hai lần như một: ${x.c}`, false, k);
  if (HH86_XEM) console.log(x.loai.padEnd(5), k.nghi.join(",").padEnd(12), k.loc); });
ok("lọc hai lần như một, mọi câu", kq.every(k => k.lai === k.loc));
ok("câu thường không bị che chữ nào", cau.every((x, i) => x.loai !== "sach" || kq[i].loc === x.c.normalize("NFKC")), cau.map((x, i) => [x, kq[i].loc]).filter(([x, r]) => x.loai === "sach" && r !== x.c));

// Số điện thoại, số tiền sinh ngẫu nhiên, đủ kiểu viết, đặt giữa câu.
if (!process.argv[2]) {
  let s = Number(process.env.HH86_HAT || 1); const R = n => (s = (s * 1103515245 + 12345) % 2147483648, s >>> 16) % n, P = a => a[R(a.length)];
  const truoc = ["gọi", "số chị", "Zalo", "chị bảo", "nhắn qua", "ok em,", "", "hôm nọ"], sau = ["nhé", "giúp chị", "chiều mai", "", "rồi tính", "để lấy 5 ký"];
  const ds = [], bi = [];
  for (let i = 0; i < 400; i++) { let so = "0" + P(["3", "5", "7", "8", "9"]); while (so.length < 10) so += R(10);
    const k = R(9), n3 = [so.slice(0, 4), so.slice(4, 7), so.slice(7)], cach = P([" ", ".", "-", ", ", " - ", ". ", "_"]);
    const v = k === 0 ? so : k < 4 ? n3.join(cach) : k === 4 ? "+84" + so.slice(1) : k === 5 ? so.split("").join(P([" ", ".", "-"])) : k === 6 ? [so.slice(0, 2), so.slice(2, 4), so.slice(4, 6), so.slice(6, 8), so.slice(8)].join(cach) : k === 7 ? "(" + so.slice(0, 3) + ") " + so.slice(3) : so.replace(/0/g, "o").replace(/^o/, "0");
    ds.push([P(truoc), v, P(sau)].join(" ").trim()); bi.push(["dt", v.replace(/^\+84/, "")]); }
  for (let i = 0; i < 400; i++) { const n = 20 + R(980), k = R(8), g = n * 1000, cham = String(g).replace(/\B(?=(\d{3})+$)/g, P([".", ",", " "]));
    const v = k === 0 ? n + "k" : k === 1 ? n + " nghìn" : k === 2 ? cham : k === 3 ? cham + "đ" : k === 4 ? n + " ngàn" : k === 5 ? (1 + R(9)) + "tr" + (1 + R(9)) : k === 6 ? (1 + R(20)) + " triệu" : n + "K";
    ds.push([P(["giá", "bên kia bán", "bớt còn", "hôm trước", "chị trả", ""]), v, P(["thôi", "một ký", "/kg", "thì lấy 5 ký", "", "là đắt"])].join(" ").trim()); bi.push(["tien", v]); }
  const r = loc(ds), lot = r.map((x, i) => [ds[i], x.loc, bi[i]]).filter(x => con(...x[2], x[1]));
  ok("800 câu sinh ngẫu nhiên (400 số điện thoại, 400 số tiền): không lọt", !lot.length, [lot.length, lot.slice(0, 5)]);
  ok("800 câu ngẫu nhiên: lọc hai lần như một", r.every(x => x.lai === x.loc), r.filter(x => x.lai !== x.loc).slice(0, 3));
  ok("câu có 'lấy 5 ký' vẫn giữ số lượng", r.every((x, i) => !ds[i].includes("lấy 5 ký") || x.loc.includes("5 ký")), r.filter((x, i) => ds[i].includes("lấy 5 ký") && !x.loc.includes("5 ký")).slice(0, 3));
  const [m, t] = sql(`select private.cs_loc(null) is not null, length((private.cs_loc(repeat('Chị Lan bảo giá 500k, gọi 0901 234 567 nhé. ', 22))).loc);`).split("|"); ok("trống và câu dài 1.000 chữ: không lỗi", !!t, [m, t]);
}
console.log("Số câu bị giữ chờ xem vì còn nghi ngờ:", Object.entries(dem).map(([k, v]) => `${k} ${v.giu}/${v.cau}`).join(" · "));
console.log(`Bộ lọc: ${dat} đạt, ${truot} trượt`);
process.exit(truot ? 1 : 0);
