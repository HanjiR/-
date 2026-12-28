// Dựng các tệp dán đưa CỬA CHO CLAUDE lên máy chủ, tiếp sau lần lên 27/12/2026 (len_ban_thu.sql, len_ban_chinh.sql đều đã dán, tới 20261228470000).
// Mỗi phần một cặp tệp (bản thử, bản chính), chủ duyệt và dán riêng từng tệp. Cùng khung an toàn với len_ban_thu.sql (dung() ở dan_tay_ban_thu/tao.mjs):
// sai máy chủ thì dừng, thiếu hoặc lạ migration thì dừng, một dòng dữ liệu cũ bị đổi hay một tổng bị lệch thì hủy cả tệp.
// Dựng lại: bash supabase/tests/dan_tay_cua/chay.sh --ghi
import { readdirSync } from "node:fs";
import { docMig, dung, DEN } from "../dan_tay_ban_thu/tao.mjs";
const ROOT = new URL("../../../", import.meta.url);
export const GOI = [
  { ma: "cua_ke_hoach", tu: DEN, den: "20261229100000", viec: "cửa cho kênh kế hoạch kinh doanh (PTKD) đọc số" },
  { ma: "cua_don_nhap", tu: "20261229100000", den: "20261229200000", viec: "đơn nháp chờ duyệt cho kênh kế hoạch kinh doanh (PTKD)" },
  // Bản thử đã dán hai phần trên (27/12/2026) nên phần sửa đi bằng tệp riêng; bản chính chưa dán gì nên có sẵn trong tệp gộp.
  { ma: "cua_sua_loi", tu: "20261229200000", den: "20261229250000", chi: ["thu"], viec: "bốn chỗ sửa của cửa kế hoạch và đơn nháp (Codex soát 28/12/2026)" },
];
// Chủ muốn bản chính dán MỘT tệp (28/12/2026): gộp mọi phần, chỉ có bản chính. Bản thử đã dán từng tệp riêng nên không cần.
export const GOP = { ma: "cua_tat_ca", tu: DEN, den: GOI.at(-1).den, chi: ["chinh"], viec: "cửa đọc số cho kênh PTKD và đơn nháp chờ duyệt cho hai kênh PTKD, check-hh86-app" };
export const tepCua = (g, ban) => `supabase/dan-tay/${g.ma}_ban_${ban}.sql`;
export const migCua = g => docMig(g.tu, g.den);
// Sổ phải có đủ các migration này trước khi dán. Bản thử chưa có 20261221100000 (chủ để sau, 22/12/2026): có hay không đều được.
export const TRUOC = (g, ban) => readdirSync(new URL("supabase/migrations/", ROOT)).filter(f => f.endsWith(".sql")).map(f => f.split("_")[0]).filter(v => v <= g.tu && !(ban === "thu" && v === "20261221100000")).sort();

const motCho = (t, cap) => { for (const [a, b] of cap) { if (t.split(a).length !== 2) throw new Error("không có đúng một chỗ: " + a.slice(0, 140)); t = t.replace(a, () => b); } return t; };
const khungSo = (g, ban) => [`  if not exists (select 1 from supabase_migrations.schema_migrations where version = '${g.tu}') then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ chưa có ${g.tu} (lần lên bản thử 22/12/2026). Đã dừng, chưa đổi gì, báo lại để xem.';`,
  `  select string_agg(x, ', ' order by x) into la from unnest('{${TRUOC(g, ban).join(",")}}'::text[]) x where not exists (select 1 from supabase_migrations.schema_migrations s where s.version = x);
  if la is not null then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ thiếu migration phải có trước tệp này: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;`];
const chungCho = (g, ban) => [
  [`Đưa máy chủ bản thử lên đủ các migration sau ${g.tu}.`, `Thêm ${g.viec}. Công tắc mặc định TẮT.`],
  ["Cách làm và cách đọc kết quả: len_ban_thu.md.", `Cách làm và cách đọc kết quả: ${g.ma}.md.`],
  ["-- Thứ tự: 1. Code.gs phiên bản 5 của sao lưu; 2. tệp này; 3. app mới.\n", "-- Thứ tự: tệp này trước, app mới sau.\n"],
  ["-- Migration nào sổ đã ghi (ví dụ tự kiểm, ô màu) thì tự bỏ qua. Không sửa,", "-- Không sửa,"],
  ["Dựng lại: bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi", "Dựng lại: bash supabase/tests/dan_tay_cua/chay.sh --ghi"],
  khungSo(g, ban),
];
// Bản chính khác bản thử ở đúng các chỗ này (như len_ban_chinh.sql đã dán 27/12/2026): mã máy chủ, tự kiểm phải Đạt cả trước và sau, bảng kết quả không hiện số tiền.
const CHINH = [
  ["-- CHỈ DÀNH CHO BẢN THỬ (project dvqauolygeecxtdzzcqy, dữ liệu giả).", "-- CHỈ DÀNH CHO BẢN CHÍNH (project \"HH86 chính thức\", DỮ LIỆU THẬT)."],
  ["-- Thứ tự: tệp này trước, app mới sau.\n", "-- Chỉ dán sau khi bản thử đã chạy ổn, và bản chính vừa sao lưu xong. Thứ tự: tệp này trước, app mới sau.\n"],
  ["SQL Editor của project bản thử (", "SQL Editor của project \"HH86 chính thức\" ("],
  ["if ma_day is distinct from ma_ban_thu then", "if ma_day is distinct from ma_ban_chinh then"],
  ["'HH86_LEN_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử%. Đã dừng, chưa đổi gì.', case when ma_day = ma_ban_chinh then ', ĐÂY LÀ BẢN CHÍNH' else '' end;",
    "'HH86_LEN_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH%. Đã dừng, chưa đổi gì.', case when ma_day = ma_ban_thu then ', ĐÂY LÀ BẢN THỬ' else '' end;"],
  ["HH86_LEN_DA_DU: bản thử ĐÃ CÓ ĐỦ", "HH86_LEN_DA_DU: BẢN CHÍNH ĐÃ CÓ ĐỦ"],
  ["then kiem0 := public.hh86_tu_kiem(); end if;", `then kiem0 := public.hh86_tu_kiem(); end if;
  if kiem0 ->> 'ket_qua' is distinct from 'dat' then
    select string_agg(k.key || ' ' || coalesce(k.value ->> 'ket_qua', '?'), ', ' order by k.key) into la from jsonb_each(kiem0 -> 'dieu') k where k.value ->> 'ket_qua' is distinct from 'dat';
    raise exception 'HH86_LEN_TU_KIEM_TRUOC: tự kiểm trên bản chính chưa đạt từ trước khi lên: %. Đã dừng, chưa đổi gì, báo lại để xem.', coalesce(la, 'kết quả chung');
  end if;`],
  ["  perform set_config('hh86.len_ban_thu', jsonb_build_object(", `  if kiem1 ->> 'ket_qua' is distinct from 'dat' then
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
// nen: cơ sở dữ liệu đã có đủ tới g.tu; sẽ bị áp hết migration của phần này để đo hàm nào đổi, bảng nào thêm dòng.
export function dungCap(q, apTep, nen, g) {
  const K = dung(q, apTep, nen, g.tu, migCua(g)), chung = motCho(K.tep, chungCho(g, "thu"));
  return { ...K, thu: chung, chinh: motCho(motCho(K.tep, chungCho(g, "chinh")), CHINH) };
}
