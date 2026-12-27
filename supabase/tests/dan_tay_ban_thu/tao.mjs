// Dựng supabase/dan-tay/len_ban_thu.sql: mọi migration sau 20261222600000 tới 20261228470000, nguyên văn, đúng thứ tự số. Chỉ chạy qua chay.sh (cần cụm PostgreSQL tạm để đo hàm nào đổi).
// Tệp này ĐÃ DÁN xong ở bản thử 27/12/2026 nên dừng ở DEN. Migration sau DEN đi bằng tệp riêng: supabase/tests/dan_tay_cua. Sửa migration cũ thì chạy: bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi
import { readFileSync, readdirSync } from "node:fs";
const ROOT = new URL("../../../", import.meta.url);
export const MOC = "20261222600000";                       // migration cuối của lần lên bản thử 22/12/2026
export const DEN = "20261228470000";                       // migration cuối của lần lên bản thử, bản chính 27/12/2026
export const TEP = "supabase/dan-tay/len_ban_thu.sql", THE = "$hh86_mig$";
export const THU = "7709921036448056681", CHINH = "7720368535670470033";
export const docMig = (tu, den) => readdirSync(new URL("supabase/migrations/", ROOT)).filter(f => f.endsWith(".sql") && f.split("_")[0] > tu && f.split("_")[0] <= den).sort()
  .map(f => ({ so: f.split("_")[0], ten: f.slice(f.indexOf("_") + 1, -4), sql: readFileSync(new URL("supabase/migrations/" + f, ROOT), "utf8") }));

export const conThieu = () => docMig(MOC, DEN);

// q(db, sql): chạy một câu, trả chữ. nen: cơ sở dữ liệu như bản thử trước khi dán, có dữ liệu giả; sẽ bị áp hết migration để đo.
export function dung(q, apTep, nen, moc = MOC, mig = conThieu()) {
  for (const m of mig) if (m.sql.includes(THE) || /^\s*(begin|commit|rollback)\s*;/im.test(m.sql) || /^\\/m.test(m.sql) || /\bconcurrently\b/i.test(m.sql)) throw new Error("migration không gộp được vào một giao dịch: " + m.so);
  const HAM = "select p.oid::regprocedure::text || '|' || md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) order by 1";
  const ham = () => Object.fromEntries(q(nen, HAM).split("\n").map(x => x.split("|")));
  const DEM = "select string_agg(format('select %L || ''|'' || md5(to_jsonb(t)::text) from public.%I t', relname, relname), ' union all ' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'";
  const cotCu = q(nen, "select c.relname || '.' || a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped").split("\n");
  const bangCu = [...new Set(cotCu.map(x => x.split(".")[0]))];
  const dem = () => Object.fromEntries(q(nen, bangCu.map(b => `select '${b}|' || count(*) from public.${b}`).join(" union all ")).split("\n").map(x => x.split("|")));
  const dau = ham(), truoc = dem(), cho = {}; let ht = dau;
  for (const m of mig) { apTep(nen, m); const s = ham();
    for (const k of Object.keys(ht)) if (k in dau && s[k] !== ht[k]) (cho[k] = cho[k] || new Set([ht[k]])).add(s[k] || "bỏ");
    ht = s; }
  const moi = Object.keys(ht).filter(k => ht[k] !== dau[k]), sau = dem(), them = bangCu.filter(b => sau[b] !== truoc[b]);
  const n = Object.values(cho).length;
  const L = s => "'" + s.replace(/'/g, "''") + "'";
  const tep = `-- CHỈ DÀNH CHO BẢN THỬ (project dvqauolygeecxtdzzcqy, dữ liệu giả). Đưa máy chủ bản thử lên đủ các migration sau ${moc}.
-- CHƯA ĐƯỢC DÁN: chỉ dán khi chủ đã gõ "duyệt" riêng cho đúng tệp này. Cách làm và cách đọc kết quả: len_ban_thu.md.
-- Thứ tự: 1. Code.gs phiên bản 5 của sao lưu; 2. tệp này; 3. app mới.
-- Cách làm: chép NGUYÊN tệp, dán vào SQL Editor của project bản thử (một tab mới, còn trống), vai "postgres", bấm Run một lần.
-- Migration nào sổ đã ghi (ví dụ tự kiểm, ô màu) thì tự bỏ qua. Không sửa, không xóa dòng dữ liệu nào đang có.
-- Nhầm máy chủ, chạy lần hai, hoặc lỗi giữa chừng: tự dừng, cả tệp không đổi gì.
-- TỆP DO MÁY DỰNG, KHÔNG sửa tay. Dựng lại: bash supabase/tests/dan_tay_ban_thu/chay.sh --ghi
begin;
set local lock_timeout = '10s';
create temp table hh86_len_mig (so text primary key, ten text not null, noi_dung text not null, da_co boolean) on commit drop;
create temp table hh86_len_cot (bang text, cot text) on commit drop;
create temp table hh86_len_dong (bang text, ma text) on commit drop;

-- Các migration, nguyên văn từng chữ như supabase/migrations.
${mig.map(m => `insert into pg_temp.hh86_len_mig (so, ten, noi_dung) values ('${m.so}', '${m.ten}', ${THE}${m.sql}${THE});`).join("\n")}

do $len$
declare
  ma_ban_thu   constant text := '${THU}';   -- mã máy chủ của bản thử, cùng số với supabase/nhap-so/xoa_ban_thu.sql
  ma_ban_chinh constant text := '${CHINH}';   -- mã máy chủ của bản chính
  ma_day  text := (select system_identifier::text from pg_control_system());
  -- Hàm đang có mà migration sẽ thay: mã băm được phép trước khi áp (${n} hàm).
  ham_truoc constant jsonb := ${L(JSON.stringify(Object.fromEntries(Object.entries(cho).sort().map(([k, v]) => [k, [...v].filter(x => x !== "bỏ")]))))};
  -- Mọi hàm mới hoặc đã đổi: mã băm phải có sau khi áp (${moi.length} hàm).
  ham_sau constant jsonb := ${L(JSON.stringify(Object.fromEntries(moi.sort().map(k => [k, ht[k]]))))};
  -- Bảng đang có được migration thêm dòng (vai trò, cài đặt, nhật ký…). Bảng khác không được thêm, sửa, mất dòng nào.
  duoc_them constant text[] := ${L("{" + them.join(",") + "}")};
  la text; b record; m record; so_moi int := 0; so_cu int := 0; truoc jsonb; sau jsonb; kiem0 jsonb; kiem1 jsonb; bo text[]; mat bigint; them bigint;
begin
  if ma_day is distinct from ma_ban_thu then
    raise exception 'HH86_LEN_KHONG_PHAI_BAN_THU: máy chủ này không phải bản thử%. Đã dừng, chưa đổi gì.', case when ma_day = ma_ban_chinh then ', ĐÂY LÀ BẢN CHÍNH' else '' end;
  end if;
  if current_user <> 'postgres' then
    raise exception 'HH86_LEN_SAI_VAI: hãy chọn vai "postgres" trong SQL Editor rồi chạy lại. Đã dừng, chưa đổi gì.';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise exception 'HH86_LEN_KHONG_CO_SO: không thấy sổ migration. Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '${moc}') then
    raise exception 'HH86_LEN_THIEU_BAN_TRUOC: sổ chưa có ${moc} (lần lên bản thử 22/12/2026). Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  select string_agg(s.version, ', ' order by s.version) into la from supabase_migrations.schema_migrations s
   where s.version > '${moc}' and not exists (select 1 from pg_temp.hh86_len_mig x where x.so = s.version);
  if la is not null then
    raise exception 'HH86_LEN_CO_BAN_LA: sổ có migration không nằm trong tệp này: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;
  update pg_temp.hh86_len_mig x set da_co = exists (select 1 from supabase_migrations.schema_migrations s where s.version = x.so);
  if not exists (select 1 from pg_temp.hh86_len_mig where not da_co) then
    raise exception 'HH86_LEN_DA_DU: bản thử ĐÃ CÓ ĐỦ, không cần chạy lại. Lần này không đổi gì.';
  end if;

  -- Giữ mọi bảng trong lúc làm, để số trước và sau so được với nhau.
  begin
    for b in select c.oid::regclass as ten from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname loop
      execute format('lock table %s in access exclusive mode', b.ten);
    end loop;
  exception when lock_not_available or deadlock_detected then
    raise exception 'HH86_LEN_DANG_BAN: đang có người dùng app. Đã dừng, chưa đổi gì. Chờ một phút rồi bấm Run lại.';
  end;
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each(ham_truoc) k
    left join pg_proc p on p.oid = to_regprocedure(k.key)
   where (p.oid is not null and not k.value ? md5(replace(p.prosrc, chr(13), '')))
      or (p.oid is null and not exists (select 1 from pg_temp.hh86_len_mig where da_co));
  if la is not null then
    raise exception 'HH86_LEN_KHAC_HAM: hàm trên máy chủ khác bản trong repo: %. Đã dừng, chưa đổi gì, báo lại để xem.', la;
  end if;

  -- Số trước khi áp.
  insert into pg_temp.hh86_len_cot select c.relname, a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r';
  for b in select distinct bang from pg_temp.hh86_len_cot loop
    execute format('insert into pg_temp.hh86_len_dong select %L, md5(to_jsonb(t)::text) from public.%I t', b.bang, b.bang);
  end loop;
  truoc := jsonb_build_object('don', (select count(*) from public.orders), 'tien_don', (select coalesce(sum(grand_total), 0) from public.orders), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances),
    'so_thu', (select count(*) from public.payments), 'tien_thu', (select coalesce(sum(amount), 0) from public.payments), 'khach', (select count(*) from public.customers));
  if to_regprocedure('public.hh86_tu_kiem()') is not null then kiem0 := public.hh86_tu_kiem(); end if;

  for m in select * from pg_temp.hh86_len_mig order by so loop
    if m.da_co then so_cu := so_cu + 1; continue; end if;
    begin
      execute replace(m.noi_dung, chr(13), '');   -- bỏ kiểu xuống dòng của Windows
    exception when others then
      raise exception 'HH86_LEN_LOI: lỗi ở migration %_%: % (%). Đã hủy cả tệp, chưa đổi gì, báo lại để xem.', m.so, m.ten, sqlerrm, sqlstate;
    end;
    insert into supabase_migrations.schema_migrations (version, name) values (m.so, m.ten);
    so_moi := so_moi + 1;
  end loop;

  -- Kiểm lại trước khi lưu. Sai một điều thì hủy hết.
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each_text(ham_sau) k left join pg_proc p on p.oid = to_regprocedure(k.key)
   where p.oid is null or md5(replace(p.prosrc, chr(13), '')) <> k.value;
  if la is not null then
    raise exception 'HH86_LEN_HAM_MOI_SAI: hàm sau khi áp không đúng bản trong repo: %. Đã hủy, chưa đổi gì. Chép lại NGUYÊN tệp rồi thử lại.', la;
  end if;
  for b in select c.bang from pg_temp.hh86_len_cot c group by c.bang order by c.bang loop
    select coalesce(array_agg(a.attname::text), '{}') into bo from pg_attribute a
     where a.attrelid = to_regclass(format('public.%I', b.bang)) and a.attnum > 0 and not a.attisdropped and not exists (select 1 from pg_temp.hh86_len_cot c where c.bang = b.bang and c.cot = a.attname);
    execute format('with cu as (select ma from pg_temp.hh86_len_dong where bang = %L), moi as (select md5((to_jsonb(t) - $1)::text) ma from public.%I t)
      select (select count(*) from (select ma from cu except all select ma from moi) x), (select count(*) from (select ma from moi except all select ma from cu) x)', b.bang, b.bang) into mat, them using bo;
    if mat > 0 or (them > 0 and not b.bang = any (duoc_them)) then
      raise exception 'HH86_LEN_DU_LIEU_DOI: bảng % có % dòng cũ bị đổi, % dòng lạ. Đã hủy, chưa đổi gì, báo lại để xem.', b.bang, mat, them;
    end if;
  end loop;
  sau := jsonb_build_object('don', (select count(*) from public.orders), 'tien_don', (select coalesce(sum(grand_total), 0) from public.orders), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances),
    'so_thu', (select count(*) from public.payments), 'tien_thu', (select coalesce(sum(amount), 0) from public.payments), 'khach', (select count(*) from public.customers));
  if sau is distinct from truoc then
    raise exception 'HH86_LEN_SO_LECH: tổng nợ, số đơn hoặc số thu trước và sau không bằng nhau. Đã hủy, chưa đổi gì, báo lại để xem.';
  end if;
  kiem1 := public.hh86_tu_kiem();
  select string_agg(k.key, ', ' order by k.key) into la from jsonb_each(kiem0 -> 'dieu') k where k.value ->> 'ket_qua' = 'dat' and kiem1 -> 'dieu' -> k.key ->> 'ket_qua' is distinct from 'dat';
  if la is not null then
    raise exception 'HH86_LEN_TU_KIEM_HONG: trước khi áp tự kiểm đạt, sau khi áp không đạt ở: %. Đã hủy, chưa đổi gì, báo lại để xem.', la;
  end if;
  -- Tồn kho (B1), nợ nhà cung cấp (A13) phải đạt ngay sau khi áp (chủ DUYỆT 26/12/2026).
  if so_moi > 0 then
    select string_agg(k || ' ' || coalesce(kiem1 -> 'dieu' -> k ->> 'ket_qua', 'không có'), ', ' order by k) into la from unnest(array['A13', 'B1']) k where kiem1 -> 'dieu' -> k ->> 'ket_qua' is distinct from 'dat';
    if la is not null then
      raise exception 'HH86_LEN_KHO_NCC_HONG: tự kiểm tồn kho (B1) hoặc nợ nhà cung cấp (A13) không đạt sau khi áp: %. Đã hủy, chưa đổi gì, báo lại để xem.', la;
    end if;
  end if;
  perform set_config('hh86.len_ban_thu', jsonb_build_object('kho', (select string_agg(case kiem1 -> 'dieu' -> k ->> 'ket_qua' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, ' / ' order by tt) from unnest(array['B1', 'A13']) with ordinality u(k, tt)), 'truoc', truoc, 'sau', sau, 'moi', so_moi, 'cu', so_cu, 'kiem0', kiem0 ->> 'ket_qua', 'kiem1', kiem1 ->> 'ket_qua',
    'ds_cu', (select string_agg(so || '_' || ten, ', ' order by so) from pg_temp.hh86_len_mig where da_co))::text, false);   -- giữ tới câu cuối, sau khi đã lưu
end $len$;
notify pgrst, 'reload schema';
commit;

-- Bảng kết quả (SQL Editor chỉ hiện câu cuối này). Không có tên khách.
with k as (select d, d -> 'truoc' t, d -> 'sau' s from (select current_setting('hh86.len_ban_thu')::jsonb d) x)
select b.muc as "Mục", b.truoc as "Trước", b.sau as "Sau", b.kl as "Kết luận"
  from k, lateral (
    select 1 tt, 'KẾT QUẢ, BẢN THỬ' muc, null truoc, null sau, case when (select count(*) from supabase_migrations.schema_migrations where version > '${moc}') = ${mig.length} then 'ĐÃ LÊN ĐỦ' else 'CHƯA ĐỦ' end kl
    union all select 2, 'Migration vừa thêm / có sẵn', d ->> 'cu', (${mig.length})::text, 'Thêm ' || (d ->> 'moi') || coalesce('. Có sẵn, bỏ qua: ' || (d ->> 'ds_cu'), '')
    union all select 2 + v.tt, v.ten, t ->> v.k, s ->> v.k, case when t -> v.k = s -> v.k then 'Bằng nhau' else 'KHÁC NHAU' end
      from (values (1, 'Tổng nợ khách (đồng)', 'no'), (2, 'Số đơn', 'don'), (3, 'Tổng tiền đơn (đồng)', 'tien_don'), (4, 'Số lần thu', 'so_thu'), (5, 'Tổng tiền thu (đồng)', 'tien_thu'), (6, 'Số khách', 'khach')) v(tt, ten, k)
    union all select 9, 'Dữ liệu cũ, mọi bảng', null, null, 'Giữ nguyên từng dòng'
    union all select 10, 'Tự kiểm', case d ->> 'kiem0' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' when 'khong_kiem_duoc' then 'Không kiểm được' else 'Chưa có' end,
      case d ->> 'kiem1' when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' else 'Không kiểm được' end, 'Bản thử từng xóa nhật ký nên "Không kiểm được" là đúng dự kiến'
    union all select 11, 'Tự kiểm tồn kho (B1) / nợ nhà cung cấp (A13)', null, d ->> 'kho', case when d ->> 'kho' = 'Đạt / Đạt' then 'Đạt' else 'BÁO LẠI ĐỂ XEM' end
  ) b
 order by b.tt;
`;
  return { tep, mig, them, cho, moi };
}
