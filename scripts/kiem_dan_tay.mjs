// Tệp chủ dán tay (supabase/dan-tay/tu_kiem_ban_thu.sql) phải chép giống từng chữ migration 20261223100000_tu_kiem.sql, trừ ghi chú đầu tệp,
// và không có lệnh nào ngoài những lệnh đã duyệt. Không cần cơ sở dữ liệu. Chạy: node scripts/kiem_dan_tay.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const doc = f => readFileSync(join(ROOT, f), "utf8");
export const MO = "KHÔNG sửa tay.\n", DONG = "-- <<< Hết phần chép.\n";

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
  const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, them ?? "")); };
  const l = kiem(tep, mig, xoa); ok("Tệp dán tay giống migration", !l.length, l);
  // Bộ kiểm phải bắt được khi hai bên lệch.
  for (const [ten, t, m] of [["tệp dán tay lệch một chữ trong hàm", tep.replace("t.sl < 0", "t.sl < 1"), mig], ["migration sửa sau mà quên tệp dán tay", tep, mig.replace("t.sl < 0", "t.sl < 1")],
    ["tệp thiếu lệnh thu quyền", tep.replace(/revoke execute[^\n]*\n/, ""), mig], ["sai mã máy chủ", tep.replace("7709921036448056681", "7720368535670470033"), mig],
    ["thêm lệnh ngoài phần chép", tep.replace("commit;", "update public.orders set note = null; commit;"), mig], ["mất begin", tep.replace("\nbegin;\n", "\n"), mig]])
    ok(`Bắt được: ${ten}`, (t !== tep || m !== mig) && kiem(t, m, xoa).length > 0);
  console.log(`Tệp dán tay: ${dat} đạt, ${truot} trượt`); process.exit(truot ? 1 : 0);
}
