// Dựng supabase/dan-tay/len_ban_chinh.sql từ len_ban_thu.sql: cùng migration, cùng phép kiểm, chỉ khác ở các chỗ trong KHAC. Mỗi chỗ phải có đúng một lần, không thì dừng.
// Dựng lại: bash supabase/tests/dan_tay_ban_chinh/chay.sh --ghi   (sau khi len_ban_thu.sql đã dựng lại)
import { readFileSync, readdirSync } from "node:fs";
import { MOC, TEP as TEP_THU } from "../dan_tay_ban_thu/tao.mjs";
const ROOT = new URL("../../../", import.meta.url);
export const TEP = "supabase/dan-tay/len_ban_chinh.sql";
// docs/plan.md, "Bản chính: ĐÃ LÊN 22/12/2026": bản chính có 72 migration, tới 20261222600000 (có cả 20261221100000, bản thử thì chưa).
export const TRUOC = readdirSync(new URL("supabase/migrations/", ROOT)).filter(f => f.endsWith(".sql") && f.split("_")[0] <= MOC).map(f => f.split("_")[0]).sort();
if (TRUOC.length !== 72) throw new Error("docs/plan.md ghi bản chính có 72 migration tới " + MOC + ", repo có " + TRUOC.length);

const KHAC = [
  ["-- CHỈ DÀNH CHO BẢN THỬ (project dvqauolygeecxtdzzcqy, dữ liệu giả). Đưa máy chủ bản thử lên đủ", "-- CHỈ DÀNH CHO BẢN CHÍNH (project \"HH86 chính thức\", DỮ LIỆU THẬT). Đưa máy chủ bản chính lên đủ"],
  ["Cách làm và cách đọc kết quả: len_ban_thu.md.", "Cách làm và cách đọc kết quả: len_ban_chinh.md.\n-- Chỉ dán sau khi bản thử đã lên đủ và chủ đã dùng thử ổn, và bản chính vừa sao lưu xong."],
  ["SQL Editor của project bản thử (", "SQL Editor của project \"HH86 chính thức\" ("],
  ["Dựng lại: bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi", "Dựng lại: bash supabase/tests/dan_tay_ban_chinh/chay.sh --ghi"],
  ["if ma_day is distinct from ma_ban_thu then", "if ma_day is distinct from ma_ban_chinh then"],
  ["'HH86_LEN_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử%. Đã dừng, chưa đổi gì.', case when ma_day = ma_ban_chinh then ', ĐÂY LÀ BẢN CHÍNH' else '' end;",
    "'HH86_LEN_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH%. Đã dừng, chưa đổi gì.', case when ma_day = ma_ban_thu then ', ĐÂY LÀ BẢN THỬ' else '' end;"],
  // Sổ phải có đủ 72 migration mà docs/plan.md ghi là bản chính đã có, không chỉ cái cuối.
  [`  if not exists (select 1 from supabase_migrations.schema_migrations where version = '${MOC}') then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ chưa có ${MOC} (lần lên bản thử 22/12/2026). Đã dừng, chưa đổi gì, báo lại để xem.';`,
  `  select string_agg(x, ', ' order by x) into la from unnest('{${TRUOC.join(",")}}'::text[]) x where not exists (select 1 from supabase_migrations.schema_migrations s where s.version = x);
  if la is not null then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ thiếu migration mà bản chính phải có từ 22/12/2026: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;`],
  ["HH86_LEN_DA_DU: bản thử ĐÃ CÓ ĐỦ", "HH86_LEN_DA_DU: BẢN CHÍNH ĐÃ CÓ ĐỦ"],
  // Sổ thật: tự kiểm phải đạt cả trước và sau, không chỉ "không xấu đi" như bản thử.
  ["then kiem0 := public.hh86_tu_kiem(); end if;", `then kiem0 := public.hh86_tu_kiem(); end if;
  if kiem0 is not null and kiem0 ->> 'ket_qua' is distinct from 'dat' then
    select string_agg(k.key || ' ' || coalesce(k.value ->> 'ket_qua', '?'), ', ' order by k.key) into la from jsonb_each(kiem0 -> 'dieu') k where k.value ->> 'ket_qua' is distinct from 'dat';
    raise exception 'HH86_LEN_TU_KIEM_TRUOC: tự kiểm trên bản chính chưa đạt từ trước khi lên: %. Đã dừng, chưa đổi gì, báo lại để xem.', coalesce(la, 'kết quả chung');
  end if;`],
  [`  perform set_config('hh86.len_ban_thu', jsonb_build_object(`, `  if kiem1 ->> 'ket_qua' is distinct from 'dat' then
    select string_agg(k.key || ' ' || coalesce(k.value ->> 'ket_qua', '?'), ', ' order by k.key) into la from jsonb_each(kiem1 -> 'dieu') k where k.value ->> 'ket_qua' is distinct from 'dat';
    raise exception 'HH86_LEN_TU_KIEM_HONG: sau khi áp tự kiểm không đạt: %. Đã hủy, chưa đổi gì, báo lại để xem.', coalesce(la, 'kết quả chung');
  end if;
  -- Ba tổng tiền đã so bằng nhau ở trên; không đưa số tiền thật ra bảng, vì bảng này được chụp gửi đi.
  truoc := truoc || '{"no": "(không hiện)", "tien_don": "(không hiện)", "tien_thu": "(không hiện)"}'; sau := sau || '{"no": "(không hiện)", "tien_don": "(không hiện)", "tien_thu": "(không hiện)"}';
  perform set_config('hh86.len_ban_chinh', jsonb_build_object(`],
  ["current_setting('hh86.len_ban_thu')", "current_setting('hh86.len_ban_chinh')"],
  ["'KẾT QUẢ, BẢN THỬ'", "'KẾT QUẢ, BẢN CHÍNH'"],
  [`'Bản thử từng xóa nhật ký nên "Không kiểm được" là đúng dự kiến'`, `case when d ->> 'kiem1' = 'dat' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end`],
];
export function thanhBanChinh(t) {
  for (const [a, b] of KHAC) { if (t.split(a).length !== 2) throw new Error("len_ban_thu.sql không có đúng một chỗ: " + a.slice(0, 120)); t = t.replace(a, () => b); }
  return t;
}
export const dungTep = () => thanhBanChinh(readFileSync(new URL(TEP_THU, ROOT), "utf8"));
