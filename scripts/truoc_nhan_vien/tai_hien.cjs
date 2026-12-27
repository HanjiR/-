// Tái hiện ở MÁY CHỦ các lỗi phải hết trước khi mở tài khoản nhân viên (docs/plan.md: nhóm B, nhóm C). PostgreSQL thật, nhiều phiên thật. Số giả.
// "ĐÚNG" là điều phải xảy ra. Dòng "KHÔNG ĐẠT" là lỗi còn trên mã hiện nay; bài này trượt cho tới khi sửa xong. Gói lệnh gửi lên giống hệt app gửi.
// Chạy: BAI=tai_hien bash scripts/thu_truoc_nhan_vien.sh
const moCua = require("../rest_that.cjs");
const d = require("./du_lieu.cjs"), { q, thu, ghi, lam, VAI, KH, COC, NODK } = d;
const kq = {}; let muc = "";
const ok = (ten, c, that) => { const x = kq[muc] = kq[muc] || { dat: 0, hong: 0 }; c ? x.dat++ : x.hong++; console.log(`${c ? "đạt      " : "KHÔNG ĐẠT"} ${muc}: ${ten}${that === undefined ? "" : "  [thật: " + that + "]"}`); };
const goc = async don => q(`select jsonb_build_object('giao', o.delivered_at, 'lich', coalesce((select jsonb_agg(a.id || ':' || a.status order by a.id) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = o.id), '[]')) from public.orders o where o.id = '${don}'`);
const nen = async dong => JSON.parse(await q(`select json_build_object('q', l.qty_ordered + coalesce(sum(a.qty_change), 0), 'g', l.line_amount + coalesce(sum(a.goods_change), 0)) from public.order_lines l left join public.order_adjustments a on a.order_line_id = l.id and a.status in ('approved', 'pending') where l.id = '${dong}' group by l.id`));
// Một lần Sửa ghi sai đúng như app gửi: mã lần gửi, số gốc của dòng, và (app mới) lần giao cùng mọi điều chỉnh đã thấy.
const suaSai = (ma, dong, sku, gia, kg, b, g, tt = "approved") => `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status, req_id, base_qty, base_goods${g ? ", so_goc" : ""}) values ('${ma}', '${dong}', 'entry_fix', '${sku}', ${gia}, ${kg}, 'Giả: cân lại', '${tt}', gen_random_uuid(), ${b.q}, ${b.g}${g ? `, '${g}'` : ""})`;
const thuGhi = async (u, sql) => { const r = await thu(u, `with x as (${sql} returning 1) select json_build_object('n', count(*)) from x`, true); return r.ok ? "đã ghi" : r.msg; };
const no = don => q(`select coalesce(sum(total_outstanding), 0) from public.receivable_balances where order_id = '${don}'`);
const kgDon = don => q(`select trim_scale(sum(l.qty_ordered) + coalesce((select sum(a.qty_change) from public.order_adjustments a join public.order_lines y on y.id = a.order_line_id where y.order_id = '${don}' and a.status = 'approved'), 0)) from public.order_lines l where l.order_id = '${don}'`);
let n = 100; const moi = () => d.id("1", ++n);
const ngu = ms => new Promise(r => setTimeout(r, ms));
const vao = u => `begin; select set_config('request.jwt.claim.sub', '${u}', true) \\g /dev/null\n set local role authenticated`;
const doiKhoa = async (it, ms = 4000) => { for (let t = 0; t < ms; t += 50) { if (Number(await q("select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")) >= it) return true; await ngu(50); } return false; };
const phien = async () => { const p = moCua(JSON.parse(process.env.PG_PSQL)); await p.q("select 1"); return p; };   // mở lần lượt: mỗi phiên tự dựng hàm thử t_goi

const CA = {
  async VET() {
    // Chủ trả lời 27/12/2026: mọi việc sửa đều cần có vết và lý do sửa. Đơn đã chốt, chưa giao; bán hàng sửa thẳng, không gửi lý do.
    const nk = () => q("select count(*) from public.audit_log"), { DON, DONG } = d;
    for (const [ten, sql] of [["số lượng", `update public.order_lines set qty_ordered = 3 where id = '${DONG.Achot}'`], ["đơn giá", `update public.order_lines set unit_price = 120000 where id = '${DONG.Achot}'`],
      ["chiết khấu", `update public.orders set discount_total = 10000 where id = '${DON.Achot}'`], ["ngày giao", `update public.orders set delivery_on = delivery_on + 1 where id = '${DON.Achot}'`]]) {
      const a = Number(await nk()), r = await thuGhi(VAI.bhA, sql), b = Number(await nk());
      ok(`sửa ${ten} đơn đã chốt: ghi được thì phải có vết`, r !== "đã ghi" || b > a, `${r}, nhật ký thêm ${b - a} dòng`); ok(`sửa ${ten} đơn đã chốt không kèm lý do: bị từ chối`, r !== "đã ghi", r); }
    const r = await thuGhi(VAI.bhA, `insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('${DONG.Agiao}', 'short', -1, '', 'pending')`); ok("điều chỉnh đơn đã giao không kèm lý do: bị từ chối", r !== "đã ghi", r.slice(0, 60));
  },
  async R01() {
    // Đơn đã giao 1 kg x 200.000, thật ra giao 2 kg. Bán hàng xin sửa 1 -> 2 (chờ duyệt). Kế toán cũng sửa 1 -> 2. Chủ duyệt yêu cầu của bán hàng.
    const dung = async () => { const don = moi(), dong = moi(); await d.taoDon(VAI.chu, don, dong, KH.A, 1, 200000); const xin = moi(); await ghi(VAI.bhA, suaSai(xin, dong, "G-1", 200000, 1, await nen(dong), await goc(don), "pending")); return { don, dong, xin }; };
    const duyet = (x, g) => thu(VAI.chu, `select public.hh86_ghi_duyet_dieu_chinh('["${x}"]', '${g}')`, true).then(r => r.ok ? "đã duyệt" : r.msg);
    let { don, dong, xin } = await dung(); const gCu = await goc(don);
    const kt = await thuGhi(VAI.ketoan, suaSai(moi(), dong, "G-1", 200000, 1, await nen(dong), await goc(don)));
    const cu = await duyet(xin, gCu); ok("chủ duyệt trên màn cũ (chưa thấy lần sửa của kế toán): không cộng hai lần", await kgDon(don) === "2", `${cu}, ${await kgDon(don)} kg`);
    const moiThay = await duyet(xin, await goc(don));
    ok("chủ duyệt sau khi màn đã tải lại: đơn vẫn phải là 2 kg, 400.000 đ", await kgDon(don) === "2" && await no(don) === "400000", `kế toán ${kt}, chủ ${moiThay}: ${await kgDon(don)} kg, nợ ${await no(don)} đ`);
    ({ don, dong, xin } = await dung());   // app cũ: kế toán gửi không kèm lần giao, lịch sử; chủ duyệt bằng lệnh sửa bảng
    await thuGhi(VAI.ketoan, suaSai(moi(), dong, "G-1", 200000, 1, await nen(dong), null)); await thuGhi(VAI.chu, `update public.order_adjustments set status = 'approved' where id = '${xin}'`);
    ok("màn bản app cũ (chưa tải lại trang): đơn vẫn phải là 2 kg", await kgDon(don) === "2", `${await kgDon(don)} kg, nợ ${await no(don)} đ`);
    ({ don, dong, xin } = await dung());   // đổi thứ tự: chủ duyệt trước, kế toán đang mở tấm từ trước
    const b = await nen(dong), g = await goc(don); await duyet(xin, g); const sau = await thuGhi(VAI.ketoan, suaSai(moi(), dong, "G-1", 200000, 1, b, g));
    // Cùng họ, docs/plan.md chưa có quy tắc nên chỉ ghi lại: bán hàng xin Giao thiếu 1 kg (chờ), kế toán ghi Giao thiếu 1 kg cho cùng việc đó, chủ duyệt.
    { const don2 = moi(), dong2 = moi(), xin2 = moi(), thieu = (ma, tt) => `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status) values ('${ma}', '${dong2}', 'short', -1, 'Giả: thiếu', '${tt}')`;
      await d.taoDon(VAI.chu, don2, dong2, KH.A, 5, 200000); await ghi(VAI.bhA, thieu(xin2, "pending")); const k = await thuGhi(VAI.ketoan, thieu(moi(), "approved")), c = await duyet(xin2, await goc(don2)); console.log(`GHI NHẬN  R01: Giao thiếu 1 kg do hai người ghi: kế toán ${k}, chủ ${c}, đơn 5 kg còn ${await kgDon(don2)} kg`); }
    ok("đổi thứ tự (chủ duyệt trước, kế toán lưu sau trên tấm cũ): kế toán bị từ chối, đơn 2 kg", sau === "HH86_DU_LIEU_DA_DOI" && await kgDon(don) === "2", `${sau}, ${await kgDon(don)} kg`);
  },
  async R02() {
    // Dòng A 3 kg hàng 1, dòng B 2 kg hàng 2. Giao nhầm B thành hàng 1 cùng giá: màn gộp MỘT dòng 5 kg. Chủ sửa thành 6 (+1 vào A), kế toán sửa thành 4 (-1 từ B).
    const dung = async () => { const don = moi(), a = moi(), b = moi(), O = VAI.chu;
      await ghi(O, `insert into public.orders (id, customer_id, status, delivery_on) values ('${don}', '${KH.A}', 'draft', private.vn_today())`);
      await ghi(O, `insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${a}', '${don}', 'G-1', 3, 200000, 'manual'), ('${b}', '${don}', 'G-2', 2, 180000, 'manual')`);
      for (const s of ["confirmed", "delivered"]) await ghi(O, `update public.orders set status = '${s}' where id = '${don}'`);
      await ghi(O, `insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${b}', 'wrong_item', 'G-2', 180000, -2, 'Giả', 'approved'), ('${b}', 'wrong_item', 'G-1', 200000, 2, 'Giả', 'approved')`); return { don, a, b }; };
    let { don, a, b } = await dung(), bA = await nen(a), bB = await nen(b), g = await goc(don);
    let c1 = await thuGhi(VAI.chu, suaSai(moi(), a, "G-1", 200000, 1, bA, g)), c2 = await thuGhi(VAI.ketoan, suaSai(moi(), b, "G-1", 200000, -1, bB, g));
    ok("app mới, chủ lưu trước rồi kế toán lưu trên số cũ: kế toán bị từ chối", c1 === "đã ghi" && c2 === "HH86_DU_LIEU_DA_DOI", `${c1} / ${c2}, ${await kgDon(don)} kg`);
    ({ don, a, b } = await dung()); bA = await nen(a); bB = await nen(b); g = await goc(don);
    c2 = await thuGhi(VAI.ketoan, suaSai(moi(), b, "G-1", 200000, -1, bB, g)); c1 = await thuGhi(VAI.chu, suaSai(moi(), a, "G-1", 200000, 1, bA, g));
    ok("app mới, đổi thứ tự: người lưu sau bị từ chối", c2 === "đã ghi" && c1 === "HH86_DU_LIEU_DA_DOI", `${c2} / ${c1}, ${await kgDon(don)} kg`);
    ({ don, a, b } = await dung()); bA = await nen(a); bB = await nen(b); g = await goc(don);
    const p1 = await phien(), p2 = await phien(); await p1.q(vao(VAI.chu)); await p1.q(suaSai(moi(), a, "G-1", 200000, 1, bA, g)); await p2.q(vao(VAI.ketoan));
    const cho = p2.q(suaSai(moi(), b, "G-1", 200000, -1, bB, g)).then(() => "đã ghi", e => (e.message.match(/HH86_\w+/) || [e.message])[0]); const doi = await doiKhoa(1); await p1.q("commit"); c2 = await cho; await p2.q("rollback").catch(() => null); p1.dong(); p2.dong();
    ok("app mới, hai máy bấm Lưu cùng lúc: máy sau chờ rồi bị từ chối", doi && c2 === "HH86_DU_LIEU_DA_DOI" && await kgDon(don) === "6", `${c2}, ${await kgDon(don)} kg`);
    ({ don, a, b } = await dung()); bA = await nen(a); bB = await nen(b);
    c1 = await thuGhi(VAI.chu, suaSai(moi(), a, "G-1", 200000, 1, bA, null)); c2 = await thuGhi(VAI.ketoan, suaSai(moi(), b, "G-1", 200000, -1, bB, null));
    ok("màn bản app cũ (không gửi lần giao, lịch sử): người lưu sau phải bị từ chối", c2 !== "đã ghi", `${c1} / ${c2}, ${await kgDon(don)} kg (kế toán muốn 4)`);
  },
  async C3() {
    // Người thứ ba đang ghi tiền của khách (giữ khóa khách). Chủ bỏ khoản nợ đầu kỳ, kế toán sửa hạn trả đúng khoản đó.
    const p0 = await phien(), p1 = await phien(), p2 = await phien(), x = NODK.B, loi = e => (e.message.match(/deadlock detected|HH86_\w+/) || [e.message])[0];
    await p0.q("begin"); await p0.q(`select 1 from public.customers where id = '${KH.B}' for update`); await p1.q(vao(VAI.chu)); await p2.q(vao(VAI.ketoan));
    const bo = p1.q(`select public.hh86_bo_no_dau_ky('${x}', 'Giả: nhập nhầm')`).then(() => "xong", loi); const a = await doiKhoa(1);
    const sua = p2.q(`update public.receivables set due_on = due_on + 1 where id = '${x}'`).then(() => "xong", loi); const b = await doiKhoa(2); await p0.q("commit");
    const xong1 = bo.then(async r => { await p1.q(r === "xong" ? "commit" : "rollback"); return r; }), xong2 = sua.then(async r => { await p2.q(r === "xong" ? "commit" : "rollback"); return r; });
    const [r1, r2] = await Promise.all([xong1, xong2]); [p0, p1, p2].forEach(p => p.dong());
    ok("bỏ khoản và sửa hạn trả cùng lúc: không khóa chết", a && b && ![r1, r2].includes("deadlock detected"), `bỏ: ${r1}; sửa hạn: ${r2}`);
  },
  async C4() {
    // Cọc 300.000 đã hoàn 10.000. Tab A mở Trừ cọc, thấy còn 290.000. Tab B hoàn 100.000 từ đúng khoản cọc đó (công nợ không đổi). Tab A lưu 290.000.
    const con = await q(`select held from public.deposits_held where payment_id = '${COC.A}'`), duNo = await q(`select sum(total_outstanding) from public.receivable_balances where customer_id = '${KH.A}'`);
    await ghi(VAI.chu, `insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status) values ('${KH.A}', 'deposit', '${COC.A}', 100000, 'cash', 'Giả', 'approved')`);
    const r = await thuGhi(VAI.chu, `insert into public.deposit_uses (payment_id, amount, status, req_id, so_du_luc_mo) values ('${COC.A}', ${con}, 'approved', gen_random_uuid(), ${duNo})`);
    ok("không trừ quá số cọc còn lại (tiền không sai)", r !== "đã ghi", r); ok("máy chủ nói đúng lý do: số cọc đã đổi, mở lại ô", r === "HH86_SO_DU_DOI", r);
  },
};
(async () => {
  await d.dung();
  const chon = (process.env.MUC || "").split(",").filter(Boolean);
  for (const [t, f] of Object.entries(CA)) { if (chon.length && !chon.includes(t)) continue; muc = t; try { await f(); } catch (e) { ok("chạy được tới cuối", false, e.message.slice(0, 500)); } }
  console.log("\nMÁY CHỦ: " + Object.entries(kq).map(([m, x]) => `${m} ${x.hong ? "CÒN LỖI" : "đã hết"} (${x.dat}/${x.dat + x.hong})`).join(", "));
  d.cua.dong(); process.exitCode = Object.values(kq).some(x => x.hong) ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
