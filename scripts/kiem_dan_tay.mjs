// Hai tệp chủ dán tay (supabase/dan-tay/tu_kiem_ban_thu.sql, tu_kiem_ban_chinh.sql) phải chép giống từng chữ migration 20261223100000_tu_kiem.sql,
// trừ ghi chú đầu tệp, và không có lệnh nào ngoài những lệnh đã duyệt. Tệp bản chính chỉ được khác tệp bản thử đúng ở các chỗ trong KHAC. Không cần cơ sở dữ liệu. Chạy: node scripts/kiem_dan_tay.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const doc = f => readFileSync(join(ROOT, f), "utf8");
export const MO = "KHÔNG sửa tay.\n", DONG = "-- <<< Hết phần chép.\n";

// Những chỗ DUY NHẤT tệp bản chính được khác tệp bản thử: [chữ ở bản thử, chữ ở bản chính], mỗi chỗ đúng một lần.
export const KHAC = [
  ["-- CHỈ DÀNH CHO BẢN THỬ. Thêm hàm máy chủ tự kiểm số liệu (chủ duyệt lên bản thử 23/12/2026).", "-- CHỈ DÀNH CHO BẢN CHÍNH (project \"HH86 chính thức\", dữ liệu thật). Thêm hàm máy chủ tự kiểm số liệu (chủ duyệt lên bản chính 23/12/2026)."],
  ["dán vào SQL Editor của bản thử (", "dán vào SQL Editor của project \"HH86 chính thức\" ("],
  ["if ma_day is distinct from ma_ban_thu then", "if ma_day is distinct from ma_ban_chinh then"],
  ["'HH86_DAN_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử%.", "'HH86_DAN_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH%."],
  ["case when ma_day = ma_ban_chinh then ', ĐÂY LÀ BẢN CHÍNH' else", "case when ma_day = ma_ban_thu then ', ĐÂY LÀ BẢN THỬ' else"],
  ["select 1 tt, 'KẾT QUẢ CHUNG' muc", "select 1 tt, 'KẾT QUẢ CHUNG, BẢN CHÍNH' muc"],
];
export function thanhBanChinh(thu) {
  for (const [a, b] of KHAC) { if (thu.split(a).length !== 2) throw new Error("tệp bản thử không có đúng một chỗ: " + a); thu = thu.replace(a, () => b); }
  return thu;
}

// Trả danh sách chỗ sai; rỗng là đúng.
export function kiem(tep, mig, xoa) {
  const loi = [], phan = mig.replace(/^(?:--[^\n]*\n|\n)+/, "");   // bỏ ghi chú đầu tệp migration
  if (tep.split(MO).length !== 2 || tep.split(DONG).length !== 2) return ["không thấy đúng một cặp dấu >>> và <<<"];
  const [dau, sau] = tep.split(MO), [chep, cuoi] = sau.split(DONG);
  if (chep !== phan) { const a = chep.split("\n"), b = phan.split("\n"), i = b.findIndex((x, j) => x !== a[j]); loi.push(`phần chép khác migration, từ dòng ${(i < 0 ? b.length : i) + 1} của phần chép`); }
  const ma = s => (s.match(/ma_ban_(?:thu|chinh)\s+constant text := '\d+'/g) || []).map(x => x.replace(/\s+/g, " ")).join();
  if (!ma(dau) || ma(dau) !== ma(xoa)) loi.push("mã máy chủ khác xoa_ban_thu.sql");
  // Lệnh ngoài phần chép, bỏ ghi chú và nội dung các khối do.
  const lenh = (dau + "\n;PHAN_CHEP;\n" + cuoi).replace(/--[^\n]*/g, "").replace(/do (\$\w+\$)[\s\S]*?\1/g, "do").split(";").map(x => x.trim().replace(/\s+/g, " ")).filter(Boolean).map(x => x.slice(0, 40));
  const mong = ["begin", "set local lock_timeout = '10s'", "do", "PHAN_CHEP", "insert into supabase_migrations.schema_m", "do", "commit", "with k as (select current_setting('hh86."];
  if (JSON.stringify(lenh) !== JSON.stringify(mong)) loi.push("thứ tự lệnh ngoài phần chép khác bản đã duyệt: " + JSON.stringify(lenh));
  if (/\b(drop|truncate|delete|alter|grant|update)\b/i.test((dau + cuoi).replace(/--[^\n]*/g, ""))) loi.push("có lệnh sửa, xóa hoặc đổi quyền ngoài phần chép");
  return loi;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const tep = doc("supabase/dan-tay/tu_kiem_ban_thu.sql"), mig = doc("supabase/migrations/20261223100000_tu_kiem.sql"), xoa = doc("supabase/nhap-so/xoa_ban_thu.sql");
  let dat = 0, truot = 0;
  const chinh = doc("supabase/dan-tay/tu_kiem_ban_chinh.sql");
  const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them ?? "")); };
  const l = kiem(tep, mig, xoa); ok("Tệp bản thử giống migration", !l.length, l);
  const lc = kiem(chinh, mig, xoa); ok("Tệp bản chính giống migration", !lc.length, lc);
  const khacDung = c => c === thanhBanChinh(tep);
  ok("Hai tệp chỉ khác nhau ở các chỗ cho phép", khacDung(chinh));
  ok("Tệp bản chính chỉ chạy ở mã máy chủ bản chính", /if ma_day is distinct from ma_ban_chinh then/.test(chinh) && !/distinct from ma_ban_thu/.test(chinh) && /ma_ban_chinh constant text := '7720368535670470033'/.test(chinh));
  for (const [ten, a, b] of [["bản chính cho chạy ở bản thử", "from ma_ban_chinh then", "from ma_ban_thu then"], ["bỏ kiểm vai", "current_user <> 'postgres'", "false"], ["sửa hàm chỉ ở tệp bản chính", "t.sl < 0", "t.sl < 1"], ["bỏ thời hạn chờ khóa", "set local lock_timeout = '10s';\n", ""]])
    ok(`Bắt được: ${ten}`, chinh.includes(a) && !khacDung(chinh.replace(a, b)));
  // Bộ kiểm phải bắt được khi hai bên lệch.
  for (const [ten, t, m] of [["tệp dán tay lệch một chữ trong hàm", tep.replace("t.sl < 0", "t.sl < 1"), mig], ["migration sửa sau mà quên tệp dán tay", tep, mig.replace("t.sl < 0", "t.sl < 1")],
    ["tệp thiếu lệnh thu quyền", tep.replace(/revoke execute[^\n]*\n/, ""), mig], ["sai mã máy chủ", tep.replace("7709921036448056681", "7720368535670470033"), mig],
    ["thêm lệnh ngoài phần chép", tep.replace("commit;", "update public.orders set note = null; commit;"), mig], ["mất begin", tep.replace("\nbegin;\n", "\n"), mig]])
    ok(`Bắt được: ${ten}`, (t !== tep || m !== mig) && kiem(t, m, xoa).length > 0);
  // Tệp lên bản thử (len_ban_thu.sql) phải chứa nguyên văn mọi migration sau lần lên 22/12/2026, đúng thứ tự, không thừa.
  { const { conThieu, TEP, THE, CHINH } = await import("../supabase/tests/dan_tay_ban_thu/tao.mjs"), len = doc(TEP), mig = conThieu();
    const can = m => `insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('${m.so}', '${m.ten}', ${THE}${m.sql}${THE});`, vt = mig.map(m => len.indexOf(can(m)));
    ok("len_ban_thu.sql: đủ mọi migration, nguyên văn, đúng thứ tự (lệch thì chạy: bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi)", vt.every((x, i) => x > (i ? vt[i - 1] : 0)) && len.split("insert into pg_temp.hh86_len_mig").length === mig.length + 1);
    ok("len_ban_thu.sql: chỉ chạy ở mã máy chủ bản thử", /if ma_day is distinct from ma_ban_thu then/.test(len) && /ma_ban_thu   constant text := '7709921036448056681'/.test(len) && CHINH === "7720368535670470033"); }
  // Tệp lên bản chính (len_ban_chinh.sql) dựng từ tệp bản thử, chỉ khác ở các chỗ cho phép.
  { const { dungTep, TEP } = await import("../supabase/tests/dan_tay_ban_chinh/tao.mjs"), len = doc(TEP);
    ok("len_ban_chinh.sql: khớp len_ban_thu.sql (lệch thì chạy: bash supabase/tests/dan_tay_ban_chinh/chay.sh --ghi)", len === dungTep());
    ok("len_ban_chinh.sql: chỉ chạy ở mã máy chủ bản chính", /if ma_day is distinct from ma_ban_chinh then/.test(len) && !/distinct from ma_ban_thu/.test(len) && /ma_ban_chinh constant text := '7720368535670470033'/.test(len)); }
  console.log(`Tệp dán tay: ${dat} đạt, ${truot} trượt`); process.exit(truot ? 1 : 0);
}
