// C02 (Codex 27/12/2026): app cũ 9cd7d82 duyệt, từ chối bằng lệnh sửa thẳng order_adjustments; app mới duyệt qua hh86_ghi_duyet_dieu_chinh.
// Hai lệnh khóa ngược thứ tự (cũ: bản ghi điều chỉnh rồi dòng đơn; mới: dòng đơn rồi bản ghi) nên khóa chết nhau (40P01).
// Dựng đúng lúc, không dựa vào sleep: phiên thứ ba giữ dòng đơn; đợi pg_stat_activity báo từng phiên ĐANG CHỜ KHÓA rồi mới thả.
// Chạy: BAI=khoa_duyet bash scripts/thu_truoc_nhan_vien.sh     Số giả, cụm PostgreSQL tạm. LUOT=<số lượt bấm cùng lúc> (mặc định 40).
const moCua = require("../rest_that.cjs"), d = require("./du_lieu.cjs"), { q, thu, ghi, VAI } = d;
let dat = 0, hong = 0, n = 0;
const ok = (ten, c, that) => { c ? dat++ : hong++; console.log(`${c ? "đạt      " : "KHÔNG ĐẠT"} C02: ${ten}${that === undefined ? "" : "  [thật: " + String(that).replace(/\s+/g, " ").slice(0, 260) + "]"}`); };
const ngu = ms => new Promise(r => setTimeout(r, ms)), moi = () => d.id("6", ++n), KH2 = d.id("6", 900000);
const phien = async () => { const p = moCua(JSON.parse(process.env.PG_PSQL)); await p.q("select 1"); p.pid = await p.q("select pg_backend_pid()"); return p; };
// Đợi tới khi phiên p thật sự chờ khóa (true), hoặc đã chạy xong (false).
const choKhoa = async (p, viec) => { let xong = false; viec.then(() => { xong = true; }); for (let i = 0; i < 400; i++) { if (await q(`select wait_event_type = 'Lock' from pg_stat_activity where pid = ${p.pid}`) === "t") return true; if (xong) return false; await ngu(15); } throw new Error("đợi quá lâu mà không thấy chờ khóa"); };
// Một lệnh trong một giao dịch của một người. Trả "xong" hoặc mã lỗi, như máy chủ trả cho app.
const chay = (p, uid, sql) => p.q(`begin; select set_config('request.jwt.claim.sub', '${uid}', true) \\g /dev/null
  set local role authenticated; select public.t_goi($q$${sql}$q$); commit`).then(x => { const o = JSON.parse(x); return o.ok ? "xong" : `${o.code === "P0001" ? "" : o.code + " "}${o.message}`; });
const goc = don => q(`select jsonb_build_object('giao', o.delivered_at, 'lich', coalesce((select jsonb_agg(a.id || ':' || a.status order by a.id) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = o.id), '[]')) from public.orders o where o.id = '${don}'`);
const danh = ids => ids.map(x => `'${x}'`).join(", ");
const cu = (ids, st = "approved") => `with x as (update public.order_adjustments set status = '${st}' where id in (${danh(ids)}) returning id) select json_agg(x) from x`;
const moiDuyet = (ids, g) => `select public.hh86_ghi_duyet_dieu_chinh('${JSON.stringify(ids)}', '${g}')`;
const no = don => q(`select coalesce(sum(total_outstanding), 0) from public.receivable_balances where order_id = '${don}'`);
const st = ids => q(`select string_agg(distinct status, ',') from public.order_adjustments where id in (${danh(ids)})`);
const lanDuyet = don => q(`select count(*) from public.audit_log where table_name = 'order_adjustments' and old_data ->> 'status' = 'pending' and new_data ->> 'status' <> 'pending' and new_data ->> 'order_line_id' in (select id::text from public.order_lines where order_id = '${don}')`);
// Đơn 5 kg x 100.000, thu thêm 4,5% = 522.500, đã giao. Yêu cầu chờ duyệt do bán hàng gửi.
async function don(loai) {
  const o = moi(), l = moi(); await d.taoDon(VAI.chu, o, l, KH2, 5, 100000); const a = [];
  const tra = async kg => { const x = moi(); await ghi(VAI.bhA, `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, reason_code, status) values ('${x}', '${l}', 'return', -${kg}, 'Giả: trả', 'other', 'pending')`); return x; };
  if (loai === "nhom") { const x = moi(), y = moi(); await ghi(VAI.bhA, `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${y}', '${l}', 'wrong_item', 'G-1', 100000, -2, 'Giả: nhầm', 'pending'), ('${x}', '${l}', 'wrong_item', 'G-2', 90000, 2, 'Giả: nhầm', 'pending')`); a.push(x, y); }
  else a.push(await tra(2));
  const b = loai === "hai" ? [await tra(1)] : null;
  return { o, l, a, b, g: await goc(o) };
}
(async () => {
  await d.dung(); await q(`insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values ('${KH2}', 'G-C02', 'Khách giả C không hai', 'g', '${VAI.bhA}', '0900 000 001', 'active', 450)`);
  const p1 = await phien(), p2 = await phien(), z = await phien();
  // Hai lệnh cùng chờ dòng đơn, theo đúng thứ tự tới; rồi thả. x tới trước, y tới sau.
  const dung2 = async (t, x, y) => { await z.q(`begin; select 1 from public.order_lines where id = '${t.l}' for update`); const vx = chay(p1, x[0], x[1]), cx = await choKhoa(p1, vx), vy = chay(p2, y[0], y[1]), cy = await choKhoa(p2, vy); await z.q("commit"); const r = await Promise.all([vx, vy]); return { r, cho: `${cx ? "chờ" : "không chờ"}/${cy ? "chờ" : "không chờ"}`, haiCho: cx && cy }; };
  const chet = r => r.some(x => /40P01|deadlock/.test(x)), motLan = r => r.filter(x => x === "xong").length === 1;
  const O = VAI.chu, K = VAI.ketoan; let t, k;
  t = await don(); ok("đơn thử 5 kg x 100.000, thu thêm 4,5%: nợ đầu là 522.500", await no(t.o) === "522500", await no(t.o));

  k = await dung2(t, [O, moiDuyet(t.a, t.g)], [K, cu(t.a)]); ok("app mới duyệt, app cũ duyệt cùng lúc: cả hai thật sự chờ khóa", k.haiCho, k.cho);
  ok("… không khóa chết, đúng một lần có hiệu lực, nợ cuối 313.500", !chet(k.r) && motLan(k.r) && await no(t.o) === "313500" && await lanDuyet(t.o) === "1", `mới: ${k.r[0]}; cũ: ${k.r[1]}; nợ ${await no(t.o)}`);
  t = await don(); k = await dung2(t, [K, cu(t.a)], [O, moiDuyet(t.a, t.g)]); ok("đổi thứ tự (app cũ tới trước): không khóa chết, một lần, nợ 313.500", k.haiCho && !chet(k.r) && motLan(k.r) && await no(t.o) === "313500", `cũ: ${k.r[0]}; mới: ${k.r[1]}; nợ ${await no(t.o)}`);

  t = await don(); k = await dung2(t, [O, moiDuyet(t.a, t.g)], [K, cu(t.a, "rejected")]); { const s = await st(t.a), m = await no(t.o); ok("app mới duyệt, máy kia từ chối cùng lúc: một kết quả, nợ khớp kết quả đó", !chet(k.r) && motLan(k.r) && m === { approved: "313500", rejected: "522500" }[s], `${k.cho}; duyệt: ${k.r[0]}; từ chối: ${k.r[1]}; ${s}, nợ ${m}`); }
  t = await don(); k = await dung2(t, [K, cu(t.a, "rejected")], [O, moiDuyet(t.a, t.g)]); { const s = await st(t.a), m = await no(t.o); ok("từ chối tới trước, app mới duyệt sau: một kết quả, nợ khớp kết quả đó", !chet(k.r) && motLan(k.r) && m === { approved: "313500", rejected: "522500" }[s], `${k.cho}; từ chối: ${k.r[0]}; duyệt: ${k.r[1]}; ${s}, nợ ${m}`); }
  // Từ chối đã ghi nhưng CHƯA chốt: phiên duyệt phải chờ, rồi đọc lại trạng thái.
  for (const [ket, mong] of [["commit", "522500"], ["rollback", "313500"]]) { t = await don(); await z.q(`begin; select set_config('request.jwt.claim.sub', '${K}', true) \\g /dev/null\n set local role authenticated; update public.order_adjustments set status = 'rejected' where id = '${t.a[0]}'`); const v = chay(p1, O, moiDuyet(t.a, t.g)), c = await choKhoa(p1, v); await z.q(ket); const r = await v;
    ok(`máy kia từ chối chưa chốt rồi ${ket === "commit" ? "chốt: duyệt bị từ chối vì số đã đổi" : "hủy bỏ: duyệt được"}`, c && r === (ket === "commit" ? "HH86_DU_LIEU_DA_DOI" : "xong") && await no(t.o) === mong, `${c ? "có chờ" : "không chờ"}; ${r}; nợ ${await no(t.o)}`); }

  // Nhóm nhiều bản ghi: 5 kg G-1, 2 kg thật ra là G-2 giá 90.000. (3 x 100.000 + 2 x 90.000) x 1,045 = 501.600.
  for (const dao of [false, true]) { t = await don("nhom"); const nguoc = t.a.slice().reverse(), A = [O, moiDuyet(t.a, t.g)], B = [K, cu(nguoc)]; k = dao ? await dung2(t, B, A) : await dung2(t, A, B);
    ok(`nhóm hai bản ghi, ${dao ? "app cũ" : "app mới"} tới trước: không khóa chết, cả nhóm duyệt đúng một lần, nợ 501.600`, k.haiCho && !chet(k.r) && motLan(k.r) && await st(t.a) === "approved" && await lanDuyet(t.o) === "2" && await no(t.o) === "501600", `${k.r.join(" / ")}; nợ ${await no(t.o)}`); }
  t = await don("nhom"); k = await dung2(t, [O, moiDuyet(t.a, t.g)], [K, cu(t.a, "rejected")]); { const s = await st(t.a), m = await no(t.o); ok("nhóm hai bản ghi, duyệt và từ chối cùng lúc: cả nhóm cùng một trạng thái", !chet(k.r) && motLan(k.r) && m === { approved: "501600", rejected: "522500" }[s], `${k.r.join(" / ")}; ${s}, nợ ${m}`); }

  // Hai yêu cầu khác nhau của cùng một đơn: trả 2 kg và trả 1 kg.
  t = await don("hai"); k = await dung2(t, [O, moiDuyet(t.a, t.g)], [K, cu(t.b)]); { const s = await st(t.a) + "," + await st(t.b), m = await no(t.o); ok("hai yêu cầu khác nhau của một đơn, mỗi app duyệt một: không khóa chết, nợ khớp những gì đã duyệt", !chet(k.r) && m === { "approved,approved": "209000", "pending,approved": "418000", "approved,pending": "313500" }[s], `${k.r.join(" / ")}; ${s}, nợ ${m}`); }
  t = await don(); k = await dung2(t, [O, moiDuyet(t.a, t.g)], [K, moiDuyet(t.a, t.g)]); ok("hai máy đều app mới: người sau bị từ chối vì số đã đổi", k.haiCho && motLan(k.r) && k.r.includes("HH86_DU_LIEU_DA_DOI") && await no(t.o) === "313500", k.r.join(" / "));
  // Ghi thêm một lần trả (đường khóa dòng đơn trước) cùng lúc app cũ duyệt yêu cầu đang chờ: đo xem có khóa chết không.
  for (const dao of [false, true]) { t = await don(); const them = [O, `with x as (insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('${t.l}', 'return', -1, 'Giả: trả thêm', 'other', 'approved') returning id) select json_agg(x) from x`], B = [K, cu(t.a)]; k = dao ? await dung2(t, B, them) : await dung2(t, them, B);
    ok(`ghi thêm trả 1 kg cùng lúc app cũ duyệt trả 2 kg (${dao ? "app cũ" : "ghi thêm"} tới trước): không khóa chết, còn 2 kg`, !chet(k.r) && k.r.every(x => x === "xong") && await no(t.o) === "209000", `${k.cho}; ${k.r.join(" / ")}; nợ ${await no(t.o)}`); }
  // Chốt cũ còn nguyên.
  t = await don(); await ghi(O, `insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('${t.l}', 'return', -1, 'Giả', 'other', 'approved')`); let r = await chay(p1, O, moiDuyet(t.a, t.g)); ok("số gốc cũ vẫn bị từ chối", r === "HH86_DU_LIEU_DA_DOI" && await st(t.a) === "pending", r);
  r = await chay(p1, VAI.bhA, moiDuyet(t.a, await goc(t.o))); ok("bán hàng vẫn không duyệt được", /42501|HH86_NOT_ALLOWED/.test(r) && await st(t.a) === "pending", r);

  // Bấm cùng lúc nhiều lượt, không dựng thứ tự.
  const LUOT = Number(process.env.LUOT) || 40; let soChet = 0, sai = 0, ve = { moi: 0, cu: 0 };
  for (let i = 0; i < LUOT; i++) { const nh = i % 3 === 0; t = await don(nh ? "nhom" : ""); const tc = i % 4 === 3, x = [O, moiDuyet(t.a, t.g)], y = [K, cu(t.a, tc ? "rejected" : "approved")], cham = (i % 5) * 0.4;
    const [a, b] = await Promise.all([ngu(cham).then(() => chay(p1, ...x)), ngu(1.6 - cham).then(() => chay(p2, ...y))]); if (chet([a, b])) soChet++; if (a === "xong") ve.moi++; if (b === "xong") ve.cu++;
    const s = await st(t.a), m = await no(t.o); if (!motLan([a, b]) || m !== (s === "rejected" ? "522500" : s === "approved" ? (nh ? "501600" : "313500") : "?")) sai++; }
  ok(`${LUOT} lượt bấm cùng lúc: không lượt nào khóa chết, lượt nào cũng đúng một lần có hiệu lực`, !soChet && !sai, `khóa chết ${soChet}, sai ${sai}; app mới thắng ${ve.moi}, app cũ thắng ${ve.cu}`);
  console.log(`\nMÁY CHỦ: C02 ${hong ? "CÒN LỖI" : "đạt"} (${dat}/${dat + hong})`);
  process.exit(hong ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
