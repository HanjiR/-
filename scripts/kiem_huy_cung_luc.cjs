// C08 (29/12/2026, Codex soát 59be613..4a5bedf): duyệt hủy đơn CÙNG LÚC với trả hàng, giao thiếu, đổi giá, Sửa ghi sai, bỏ hàng hỏng khách chịu.
// Ba kết nối PostgreSQL THẬT tới một cụm tạm; số trong báo cáo "Đơn hủy và hoàn" tính bằng chính logic.js của app trên các dòng đọc từ PostgreSQL.
// Hai cách chen nhau, lần nào cũng ra đúng thứ tự (không trông vào may rủi):
//   mo truoc: phiên hủy MỞ giao dịch trước, phiên kia ghi và chốt xong, rồi phiên hủy mới duyệt.
//   xep hang: phiên thứ ba giữ khóa dòng đơn; phiên kia chờ trước, phiên hủy chờ sau; nhả khóa thì hai phiên chạy nối nhau.
// Cả hai: điều chỉnh có TRƯỚC khi hủy nhưng approved_at (giờ đồng hồ) lại SAU decided_at (giờ mở giao dịch hủy). Bài thử kiểm đúng điều đó đã xảy ra.
// Mọi số kỳ vọng tính tay. Dữ liệu giả. Chạy: bash scripts/kiem_huy_cung_luc.sh     (HH86_APP=<thư mục app> để thử bản app khác)
const path = require("path"), crypto = require("crypto"), moCua = require("./rest_that.cjs");
if (!process.env.PG_PSQL) { console.log("BỎ QUA: chạy qua bash scripts/kiem_huy_cung_luc.sh"); process.exit(77); }
require(path.join(process.env.HH86_APP || path.join(__dirname, "../app"), "js/logic.js"));
const L = globalThis.HH86Logic, lenh = JSON.parse(process.env.PG_PSQL), uid = () => crypto.randomUUID(), U = uid(), KH = uid();
const chinh = moCua(lenh), q = chinh.q; let huy, kia, giu;
let dat = 0, hong = 0; const ok = (ten, dung, them) => { if (dung) dat++; else { hong++; console.log("KHÔNG ĐẠT:", ten, them === undefined ? "" : JSON.stringify(them).slice(0, 600)); } };
const nghi = ms => new Promise(r => setTimeout(r, ms));
const vai = `set local role authenticated; select set_config('request.jwt.claim.sub', '${U}', true) \\g /dev/null\n`;
const ghi = sql => q(`begin; ${vai} ${sql}; commit`);
const thu = p => p.then(() => "", e => String(e.message).split("\n")[0]);
const bo = c => thu(c.q("rollback"));
const pid = c => c.q("select pg_backend_pid()");
const dangCho = async (p, ten) => { for (let i = 0; i < 100; i++) { if (await q(`select count(*) from pg_stat_activity where pid = ${p} and wait_event_type = 'Lock'`) === "1") return; await nghi(30); } throw new Error("không thấy phiên chờ khóa: " + ten); };

async function donMoi({ dong = [[3, 100000]], ck = 0 } = {}) {
  const id = uid(), l = dong.map(uid);
  await ghi(`insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('${id}', '${KH}', 'draft', private.vn_today(), ${ck});
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ${dong.map(([kg, gia], i) => `('${l[i]}', '${id}', 'C-${i + 1}', ${kg}, ${gia}, 'manual')`).join(", ")};
    update public.orders set status = 'confirmed' where id = '${id}'; update public.orders set status = 'delivered' where id = '${id}'`);
  return { id, l };
}
const xinHuy = d => ghi(`insert into public.delivery_reversals (order_id, kind, cancel_kind, reason, status) values ('${d.id}', 'cancel_order', 'failed_delivery', 'Giả', 'pending')`);
const DUYET = d => `update public.delivery_reversals set status = 'approved' where order_id = '${d.id}' and status = 'pending'`;
const chinhSua = (lid, cot) => { const y = Object.assign({ order_line_id: lid, reason: "Giả", status: "approved" }, cot); return `insert into public.order_adjustments (${Object.keys(y).join(", ")}) values (${Object.values(y).map(chinh.js).join(", ")})`; };
const tra = (lid, kg = 1) => chinhSua(lid, { kind: "return", qty_change: -kg, reason_code: "other" });

// Các sự kiện của đơn trong báo cáo, theo đúng logic app.
async function baoCao(d) {
  const b = (t, dk) => q(`select coalesce(json_agg(x), '[]') from (select * from public.${t} where ${dk}) x`).then(JSON.parse), dong = d.l.map(x => `'${x}'`).join(",");
  const raw = { orders: await b("orders", `id = '${d.id}'`), lines: await b("order_lines", `order_id = '${d.id}'`), adjustments: await b("order_adjustments", `order_line_id in (${dong})`), balances: await b("receivable_balances", `order_id = '${d.id}'`),
    reversals: await b("delivery_reversals", `order_id = '${d.id}'`), voidedRecs: await b("receivables", `order_id = '${d.id}' and voided_reversal_id is not null`), returned: await b("returned_goods", `order_id = '${d.id}'`), damageLinks: await b("receivables", `order_id = '${d.id}' and returned_goods_id is not null`) };
  const r = L.cancelReturnReport({ customers: [{ id: KH, orders: L.buildHistory(raw, {}).orders[KH] }] }, "2020-01-01", "2099-12-31"), cua = t => r.events.filter(e => e.type === t).map(e => e.goods).sort((x, y) => x - y);
  return { huy: cua("cancel_delivered"), tra: cua("return"), dua: cua("undo_delivery"), tong: r.totals.goods };
}
const no = d => q(`select coalesce(sum(total_outstanding), 0) from public.receivable_balances where order_id = '${d.id}'`).then(Number);
const trangThai = d => q(`select status from public.orders where id = '${d.id}'`);
const giua = d => q(`select count(*) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id join public.delivery_reversals r on r.order_id = l.order_id where l.order_id = '${d.id}' and r.kind = 'cancel_order' and a.status = 'approved' and a.approved_at > r.decided_at`).then(Number);

// Chạy "viec" chen với lúc duyệt hủy. Trả { viec, huy }: lỗi của từng phiên ("" là xong).
async function chen(cach, d, viec) {
  if (cach === "mo truoc") {
    await huy.q(`begin; ${vai} select 1 \\g /dev/null`); await nghi(30);
    const a = await thu(kia.q(`begin; ${vai} ${viec}; commit`)); if (a) await bo(kia);
    const b = await thu(huy.q(`${DUYET(d)}; commit`)); if (b) await bo(huy); return { viec: a, huy: b };
  }
  const pk = await pid(kia), ph = await pid(huy);
  await giu.q(`begin; select count(*) from (select 1 from public.order_lines where order_id = '${d.id}' order by id for update) x \\g /dev/null`);
  const truoc = cach === "xep hang" ? [kia, viec, pk, "phiên kia"] : [huy, DUYET(d), ph, "phiên hủy"], sau = cach === "xep hang" ? [huy, DUYET(d), ph, "phiên hủy"] : [kia, viec, pk, "phiên kia"];
  const chay = ([c, sql]) => thu(c.q(`begin; ${vai} ${sql}; commit`));
  const x = chay(truoc); await dangCho(truoc[2], truoc[3]); const y = chay(sau); await dangCho(sau[2], sau[3]);
  await giu.q("commit"); const [kx, ky] = [await x, await y]; if (kx) await bo(truoc[0]); if (ky) await bo(sau[0]);
  return cach === "xep hang" ? { viec: kx, huy: ky } : { viec: ky, huy: kx };
}

(async () => {
  for (const mo of [c => { huy = c; }, c => { kia = c; }, c => { giu = c; }]) { await q("select 1"); const c = moCua(lenh); mo(c); await c.q("select 1"); }   // mở lần lượt: mỗi kết nối tự dựng hàm t_goi
  await q(`insert into auth.users (id, email) values ('${U}', 'chu@vidu.test'); insert into public.profiles (id, full_name, role) values ('${U}', 'Chủ (giả)', 'owner');
    insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values ('${KH}', 'C-KH', 'Khách giả', 'g', '${U}', '0900 000 001', 'active', 450);
    insert into public.products (sku, name, base_unit) values ('C-1', 'Hàng giả một', 'kg'), ('C-2', 'Hàng giả hai', 'kg'); insert into public.product_costs (sku, cost, effective_from) values ('C-1', 60000, '2026-01-01'), ('C-2', 30000, '2026-01-01')`);
  // Đơn 3 kg x 100.000 = 300.000, thu thêm 4,5%. [tên, dựng đơn, việc chen vào, số phải hiện]
  const CA = [
    ["trả 1 kg", {}, d => tra(d.l[0]), { huy: [200000], tra: [100000], dua: [], tong: 300000 }],
    ["giao thiếu 1 kg", {}, d => chinhSua(d.l[0], { kind: "short", qty_change: -1 }), { huy: [200000], tra: [], dua: [], tong: 200000 }],
    ["tăng giá 100.000", {}, d => chinhSua(d.l[0], { kind: "price_change", goods_change: 100000 }), { huy: [400000], tra: [], dua: [], tong: 400000 }],
    ["Sửa ghi sai bớt 1 kg", {}, d => chinhSua(d.l[0], { kind: "entry_fix", qty_change: -1 }), { huy: [200000], tra: [], dua: [], tong: 200000 }],
    ["Sửa ghi sai thêm 1 kg", {}, d => chinhSua(d.l[0], { kind: "entry_fix", qty_change: 1 }), { huy: [400000], tra: [], dua: [], tong: 400000 }],
    // 3 x 100.000 + 2 x 50.000 = 400.000; trả 1 kg dòng một (100.000) và giao thiếu 1 kg dòng hai (50.000) còn 250.000.
    ["hai dòng hàng: trả dòng một, thiếu dòng hai", { dong: [[3, 100000], [2, 50000]] }, d => `${tra(d.l[0])}; ${chinhSua(d.l[1], { kind: "short", qty_change: -1 })}`, { huy: [250000], tra: [100000], dua: [], tong: 350000 }],
    ["chiết khấu 100%, trả 1 kg", { ck: 300000 }, d => tra(d.l[0]), { huy: [0], tra: [0], dua: [], tong: 0 }],
    // Chiết khấu 30.000: 270.000; trả 1 kg = 90.000, còn 180.000.
    ["chiết khấu 30.000, trả 1 kg", { ck: 30000 }, d => tra(d.l[0]), { huy: [180000], tra: [90000], dua: [], tong: 270000 }],
  ];
  for (const cach of ["mo truoc", "xep hang"]) for (const [ten, dung, viec, dungSo] of CA) {
    const t = `${cach}, ${ten}`, d = await donMoi(dung); await xinHuy(d);
    const k = await chen(cach, d, viec(d)), b = await baoCao(d);
    ok(`${t}: cả hai phiên đều ghi được, đơn đã hủy`, !k.viec && !k.huy && await trangThai(d) === "cancelled", k); ok(`${t}: đúng là giờ duyệt điều chỉnh SAU giờ duyệt hủy`, await giua(d) > 0);
    ok(`${t}: tiền hàng giảm ${dungSo.huy[0]}, cả báo cáo ${dungSo.tong}`, JSON.stringify(b) === JSON.stringify(dungSo), { co: b, dung: dungSo }); ok(`${t}: công nợ của đơn là 0`, await no(d) === 0, await no(d));
  }
  // Hủy tới trước: phiên kia phải bị từ chối, không để lại dòng nào, hủy đủ 300.000. Đây là chỗ dựa của cách tính "cộng mọi điều chỉnh đã duyệt".
  for (const [ten, , viec] of CA.slice(0, 5)) {
    const d = await donMoi(); await xinHuy(d); const k = await chen("huy truoc", d, viec(d)), b = await baoCao(d);
    ok(`hủy trước, ${ten}: phiên kia bị từ chối, không ghi dòng nào`, !k.huy && /HH86_ADJUST_ONLY_DELIVERED/.test(k.viec) && await q(`select count(*) from public.order_adjustments where order_line_id = '${d.l[0]}'`) === "0", k);
    ok(`hủy trước, ${ten}: giảm đủ 300.000`, JSON.stringify(b) === JSON.stringify({ huy: [300000], tra: [], dua: [], tong: 300000 }), b);
  }
  // Giao lại: đưa về chưa giao (300.000), giao lại, xin hủy, trả 1 kg cùng lúc duyệt hủy.
  for (const cach of ["mo truoc", "xep hang"]) {
    const d = await donMoi(); await ghi(`insert into public.delivery_reversals (order_id, kind, reason, status) values ('${d.id}', 'undo_delivery', 'Giả', 'approved')`); await ghi(`update public.orders set status = 'delivered' where id = '${d.id}'`); await xinHuy(d);
    const k = await chen(cach, d, tra(d.l[0])), b = await baoCao(d); ok(`${cach}, giao lại rồi hủy: đưa về 300.000, trả 100.000, hủy 200.000`, !k.viec && !k.huy && JSON.stringify(b) === JSON.stringify({ huy: [200000], tra: [100000], dua: [300000], tong: 600000 }), [k, b]);
  }
  // Hàng hỏng khách chịu: trả 1 kg (100.000), hỏng 1 kg khách chịu, tức là đơn lại tính đủ 300.000.
  const hongHang = async () => { const d = await donMoi(); await ghi(tra(d.l[0])); const a = await q(`select id from public.order_adjustments where order_line_id = '${d.l[0]}'`); d.rg = uid();
    await ghi(`insert into public.returned_goods (id, order_id, adjustment_id, qty, condition, payer) values ('${d.rg}', '${d.id}', '${a}', 1, 'discard', 'customer')`); return d; };
  const BO = d => `update public.returned_goods set void_reason = 'Giả' where id = '${d.rg}'`;
  { const d = await hongHang(); await ghi(BO(d)); await xinHuy(d); await ghi(DUYET(d)); const b = await baoCao(d); ok("khách chịu, bỏ TRƯỚC khi hủy: hủy giảm 200.000", b.huy[0] === 200000 && b.tra[0] === 100000, b); ok("khách chịu, bỏ trước khi hủy: nợ 0", await no(d) === 0, await no(d)); }
  { const d = await hongHang(); await xinHuy(d); await ghi(DUYET(d)); const b = await baoCao(d); ok("khách chịu, chưa bỏ: hủy giảm 300.000", b.huy[0] === 300000, b); ok("khách chịu, chưa bỏ: còn nợ hàng hỏng 104.500", await no(d) === 104500, await no(d));
    const n = await q(`select count(*) from public.order_adjustments where order_line_id = '${d.l[0]}'`); await ghi(BO(d)); const b2 = await baoCao(d);
    ok("khách chịu, bỏ SAU khi hủy: lần hủy vẫn 300.000", JSON.stringify(b2) === JSON.stringify(b), b2); ok("bỏ sau khi hủy: máy chủ không ghi thêm điều chỉnh nào, nợ về 0", await q(`select count(*) from public.order_adjustments where order_line_id = '${d.l[0]}'`) === n && await no(d) === 0, await no(d)); }
  { const d = await donMoi(); await ghi(tra(d.l[0])); const a = await q(`select id from public.order_adjustments where order_line_id = '${d.l[0]}'`); await xinHuy(d); await ghi(DUYET(d));
    const l = await thu(ghi(`insert into public.returned_goods (order_id, adjustment_id, qty, condition, payer) values ('${d.id}', '${a}', 1, 'discard', 'customer')`)); await thu(q("rollback"));
    ok("đơn đã hủy: ghi hàng hỏng khách chịu vào lần trả cũ thì máy chủ từ chối, không có điều chỉnh mới", /HH86_ADJUST_ONLY_DELIVERED/.test(l) && await q(`select count(*) from public.order_adjustments where order_line_id = '${d.l[0]}'`) === "1", l); }
  for (const cach of ["mo truoc", "xep hang"]) { const d = await hongHang(); await xinHuy(d); const k = await chen(cach, d, BO(d)), b = await baoCao(d);
    ok(`${cach}, bỏ khách chịu cùng lúc duyệt hủy: hủy giảm 200.000, nợ 0`, !k.viec && !k.huy && b.huy[0] === 200000 && await no(d) === 0, [k, b, await no(d)]); }
  const tk = JSON.parse(await q("select public.hh86_tu_kiem()")), dieu = Object.values(tk.dieu || {}); ok("hh86_tu_kiem trên mọi đơn vừa tạo: đủ điều, không lỗi nào", dieu.length >= 10 && dieu.every(x => x.so_loi === 0), tk);
  [chinh, huy, kia, giu].forEach(c => c.dong());
  console.log(`Bộ thử Duyệt hủy cùng lúc với điều chỉnh (PostgreSQL thật, hai kết nối): ${dat}/${dat + hong} đạt`); process.exit(hong ? 1 : 0);
})().catch(e => { console.log("LỖI bài thử:", e); process.exit(1); });
