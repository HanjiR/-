// So số máy chủ tính (hh86_tong_no, hh86_bao_cao, hh86_so_lieu_thang) với số app tính (logic.js) trên dữ liệu của bộ ngẫu nhiên (27/12/2026,
// docs/may-chu-tinh-tong.md). Bật bằng HH86_NN_TONG=1; chạy ở cuối mỗi chuỗi, trên MỌI khách của cơ sở dữ liệu tạm.
// Bộ ngẫu nhiên giao mọi đơn trong hôm nay, nên ở đây rải lại ngày giao, hạn trả, người phụ trách, giá vốn, thêm lần liên hệ có ngày hẹn trả,
// tất cả trong một giao dịch rồi hoàn tác, không để lại gì cho chuỗi sau. Dữ liệu giả, cơ sở dữ liệu tạm.
"use strict";
const L = globalThis.HH86Logic;
const VAI = { owner: "00000000-0000-0000-0000-00000000000a", accountant: "00000000-0000-0000-0000-00000000000b", sales: "00000000-0000-0000-0000-00000000000c",
  sales2: "00000000-0000-0000-0000-0000000000d2", marketing: "00000000-0000-0000-0000-0000000000d3" };
// Hàng cân (kg) giao nhầm, thật ra là hàng bán theo hộp: chuỗi ngẫu nhiên gần như chỉ đổi sang sản phẩm cùng đơn vị, nên tạo riêng một đơn (qua đúng máy chủ, vai chủ).
const DOI_HOP = `select set_config('request.jwt.claim.sub', '${VAI.owner}', true); set local role authenticated;
with o as (insert into public.orders (id, customer_id, delivery_on, shipping_payer) select gen_random_uuid(), id, private.vn_today(), 'unknown' from public.customers order by created_at desc limit 1 returning id)
  insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) select id, 'T-1', 5, 100000, 'manual' from o;
update public.orders set status = 'confirmed' where status = 'draft'; update public.orders set status = 'delivered' where status = 'confirmed' and created_at = now();
insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status)
  select l.id, 'wrong_item', x.sku, x.gia, x.q, 'Giao nhầm (giả)', 'approved' from public.order_lines l join public.orders o on o.id = l.order_id, (values (null, null::bigint, -2), ('T-3', 45000, 3)) x(sku, gia, q) where o.created_at = now();
reset role;`;
const RAI = seed => `begin; ${seed % 2 ? DOI_HOP : ""} set local session_replication_role = replica; select setseed(${(seed % 1000) / 1000});
insert into auth.users (id, email) values ('${VAI.sales2}', 'banhang.b@vidu.test'), ('${VAI.marketing}', 'marketing@vidu.test');
insert into public.profiles (id, full_name, role) values ('${VAI.sales2}', 'Bán hàng B (giả)', 'sales'), ('${VAI.marketing}', 'Marketing (giả)', 'marketing');
update public.customers set owner_id = case when random() < 0.5 then '${VAI.sales}'::uuid when random() < 0.7 then '${VAI.sales2}'::uuid end;
update public.orders set delivery_on = private.vn_today() - floor(random() * 75)::int where status = 'delivered';
update public.receivables set due_on = private.vn_today() + floor(random() * 24)::int - 12;
update public.receivables set due_on = private.vn_today() where random() < 0.15;
update public.order_line_costs set unit_cost = unit_cost + floor(random() * 999)::int where random() < 0.5;
update public.order_line_costs set unit_cost = 150000 where random() < 0.1;
insert into public.order_line_costs (order_line_id, sku, unit_cost, source, kind) select order_line_id, sku, unit_cost + 777, 'owner', 'change' from public.order_line_costs where adjustment_id is null and random() < 0.15;
delete from public.order_line_costs where random() < 0.03;
insert into public.contacts (customer_id, contacted_at, created_at, task_group, action, channel, response_code, promised_pay_on, call_back_on)
  select c.id, now() - (i || ' days')::interval - random() * interval '20 hours', now(), 'debt', 'response', 'call', 'promise',
         case when random() < 0.7 then private.vn_today() + (case when random() < 0.3 then 0 else floor(random() * 14)::int - 5 end) end, null
    from public.customers c, generate_series(0, 2) i where random() < 0.45;
set local session_replication_role = origin;`;
const q3 = x => Math.round(x * 1000) / 1000;

function appCua(raw, contacts, vai) {
  const xem = raw.customers.filter(c => vai === "owner" || vai === "accountant" || (vai !== "marketing" && c.owner_id === VAI[vai]));
  const id = new Set(xem.map(c => c.id)), ofC = list => (list || []).filter(x => id.has(x.customer_id)), D = L.buildModel(Object.assign({}, raw, {
    customers: xem, orders: ofC(raw.orders), balances: ofC(raw.balances), payments: ofC(raw.payments), refunds: ofC(raw.refunds), releases: ofC(raw.releases) }), raw.today);
  D.shippings = raw.shippings; D.contacts = ofC(contacts);
  return { D, balances: ofC(raw.balances) };
}

// v: các chỗ lệch chưa rõ (là lỗi). biet: các chỗ lệch đã biết, đếm riêng, xem docs/may-chu-tinh-tong.md.
function soNo(vai, app, sv, v) {
  const { D, balances } = app, t = D.today, moi = [["today", t, sv.hom_nay]];
  const promiseOf = cid => L.contactInfo(L.customerContacts(D.contacts, cid)).promise;
  const d = L.debtSchedule(D, balances, promiseOf), c = L.todayCollect(D, balances, promiseOf), con = balances.filter(b => Number(b.total_outstanding) > 0);
  const tong = f => con.filter(f).reduce((x, b) => x + Number(b.total_outstanding), 0);
  moi.push(["tổng nợ", d.total, sv.tong_no], ["tổng nợ (danh sách khách)", D.customers.reduce((x, k) => x + k.debt, 0), sv.tong_no], ["số khách nợ", d.rows.length, sv.so_khach],
    ["quá hạn", tong(b => b.due_on < t), sv.qua_han], ["đến hạn hôm nay", tong(b => b.due_on === t), sv.den_han_hom_nay], ["chưa đến hạn", tong(b => b.due_on > t), sv.chua_den_han],
    ["số khách quá hạn", D.customers.filter(k => L.statusOf(D, k).badges.includes("overdue")).length, sv.so_khach_qua_han],
    ["cần thu hôm nay", c.total, sv.can_thu_hom_nay], ["số khách cần thu", c.rows.length, sv.so_khach_can_thu], ["dự kiến 7 ngày", d.week, sv.du_kien_7_ngay]);
  const cong = k => sv.khach.reduce((x, y) => x + y[k], 0);
  moi.push(["cộng từng khách: nợ", cong("no"), sv.tong_no], ["cộng từng khách: cần thu", cong("can_thu"), sv.can_thu_hom_nay]);
  const thu = Object.fromEntries(c.rows.map(r => [r.cid, r])), kh = Object.fromEntries(sv.khach.map(k => [k.customer_id, k]));
  d.rows.forEach(r => { const k = kh[r.cid] || {}, w = thu[r.cid] || { amount: 0, overCount: k.so_khoan_qua_han };
    [["nợ", r.debt, k.no], ["số khoản", r.count, k.so_khoan], ["hạn sớm nhất", r.firstDue, k.han_som_nhat], ["dự kiến trả", r.payOn, k.du_kien_tra], ["hẹn trả", promiseOf(r.cid), k.hen_tra],
      ["cần thu", w.amount, k.can_thu], ["số khoản quá hạn", w.overCount, k.so_khoan_qua_han]].forEach(([n, a, b]) => moi.push(["từng khách: " + n, a, b])); });
  moi.forEach(([n, a, b]) => { if (a !== b) v.push({ r: "R22_tong_no", d: `${vai}: ${n}: app ${a}, máy chủ ${b}` }); });
  return moi.length;
}
function soBaoCao(vai, raw, app, from, to, sv, v, biet) {
  const { D } = app, r = L.report(D, from, to), moi = [], unitOf = s => (D.products.find(p => p.sku === s) || {}).unit;
  const don = r.days.flatMap(d => d.orders), cat = `${vai} ${from}..${to}`;
  // Lệch đã biết 1: app để đơn vị "kg" cho sản phẩm chỉ có qua điều chỉnh (Sửa ghi sai, Giao nhầm sang hàng bán theo hộp). Tính lại kg đúng đơn vị của sản phẩm rồi so.
  const kgCua = o => q3(L.effectiveLines(o, unitOf).rows.reduce((x, l) => x + (l.unit === "kg" ? l.qty : 0), 0)), kg = {}, sp = {}, ngay = {};
  don.forEach(x => { const k = kgCua(x.order); kg[x.customerId] = (kg[x.customerId] || 0) + k; ngay[x.order.deliveryOn] = (ngay[x.order.deliveryOn] || 0) + k;
    L.effectiveLines(x.order, unitOf).rows.forEach(l => { const p = (sp[l.sku] = sp[l.sku] || [0, 0]); p[l.unit === "kg" ? 0 : 1] += l.qty; });
    if (k !== x.kg) biet.hop_thanh_kg = (biet.hop_thanh_kg || 0) + 1; });
  // Đơn khách trả lại hết hàng không tính vào số đơn (chủ chọn 27/12/2026). Tính thẳng từ các dòng còn hàng, rồi so cả với số app hiện nếu logic.js đã có quy tắc này
  // (app sửa ở nhánh claude/sua-loi-anti-2712; HH86_LOGIC trỏ tới logic.js đó để so trọn).
  const conHang = x => x.order.lines.length === 0 || L.effectiveLines(x.order).rows.some(l => l.qty > 0), demDon = ds => ds.filter(conHang).length;
  if (r.returnedAll !== undefined) moi.push(["số đơn app hiện", r.orders, sv.so_don], ["số đơn trả hết app hiện", r.returnedAll, sv.so_don_tra_het]);
  if (demDon(don) < don.length) biet.ky_co_don_tra_het = (biet.ky_co_don_tra_het || 0) + 1;
  const tongKg = q3(Object.values(kg).reduce((x, y) => x + y, 0));
  if (tongKg !== r.kg) biet.ky_lech_kg = (biet.ky_lech_kg || 0) + 1;
  moi.push(["số đơn", demDon(don), sv.so_don], ["số đơn trả hết", don.length - demDon(don), sv.so_don_tra_het], ["số khách", r.customers, sv.so_khach], ["kg", tongKg, sv.kg], ["tiền hàng", r.goods, sv.tien_hang], ["cước", r.shipping, sv.cuoc], ["số đơn có cước", r.shippingOrders, sv.so_don_co_cuoc],
    ["số ngày", r.days.length, sv.theo_ngay.length], ["số khách xếp hạng", r.byCustomer.length, sv.theo_khach.length],
    ["cộng từng ngày: tiền", sv.theo_ngay.reduce((x, d) => x + d.tien_hang, 0), sv.tien_hang], ["cộng từng ngày: số đơn", sv.theo_ngay.reduce((x, d) => x + d.so_don, 0), sv.so_don]);
  r.days.forEach((d, i) => { const s = sv.theo_ngay[i] || {}; moi.push(["từng ngày: ngày", d.day, s.ngay], ["từng ngày: số đơn", demDon(d.orders), s.so_don], ["từng ngày: số đơn trả hết", d.orders.length - demDon(d.orders), s.so_don_tra_het], ["từng ngày: kg", q3(ngay[d.day]), s.kg], ["từng ngày: tiền", d.goods, s.tien_hang]); });
  const k2 = Object.fromEntries(sv.theo_khach.map(x => [x.customer_id, x])), p2 = Object.fromEntries(sv.theo_san_pham.map(x => [x.sku, x]));
  r.byCustomer.forEach(c => moi.push(["từng khách: kg", q3(kg[c.id]), (k2[c.id] || {}).kg], ["từng khách: số đơn", demDon(don.filter(x => x.customerId === c.id)), (k2[c.id] || {}).so_don]));
  const spa = Object.entries(sp).filter(([, x]) => q3(x[0]) || q3(x[1]));
  moi.push(["số sản phẩm", spa.length, sv.theo_san_pham.length]); spa.forEach(([s, x]) => moi.push(["từng sản phẩm: kg", q3(x[0]), (p2[s] || {}).kg], ["từng sản phẩm: hộp", q3(x[1]), (p2[s] || {}).hop]));
  if (vai !== "owner") moi.push(["lãi (chỉ chủ)", null, sv.lai_cac_don], ["lãi từng ngày (chỉ chủ)", 0, sv.theo_ngay.filter(d => d.lai !== null || d.so_don_thieu_gia_von !== null).length]);
  else {
    // Lệch đã biết 2 (A3, A8): giá vốn làm tròn ở từng dòng điều chỉnh âm, tối đa 1 đồng mỗi dòng.
    const am = o => (o.adjustments || []).filter(a => a.status === "approved" && a.qty < 0).length, p = L.periodOrderProfit(D, from, to), s = sv.lai_cac_don;
    const gan = (n, a, b, max) => { if (a !== b && a !== null && Math.abs(a - b) <= max) { biet.lam_tron_gia_von = (biet.lam_tron_gia_von || 0) + 1; biet.lam_tron_max = Math.max(biet.lam_tron_max || 0, Math.abs(a - b)); } else moi.push([n, a, b]); };
    const am2 = don.reduce((x, d) => x + am(d.order), 0);
    gan("lãi các đơn", p.total, s.lai, am2); gan("tổng lỗ", p.loss, s.lo, am2); 
    // Cùng lý do: đơn lãi 0 đồng ở app có thể là −1 đồng ở máy chủ, nên số đơn lỗ lệch theo. Chỉ nhận khi có đủ đơn mà lãi nằm sát 0 trong mức làm tròn của chính đơn đó.
    const sat0 = don.filter(x => { const l = L.orderProfit(D, x.order).profit, m = am(x.order); return m && l !== null && Math.abs(l) <= m; });
    if (p.lossN !== s.so_don_lo && Math.abs(p.lossN - s.so_don_lo) <= sat0.length) { biet.so_don_lo_sat_0 = (biet.so_don_lo_sat_0 || 0) + 1;
      if (process.env.HH86_NN_XEM) console.log(`${cat}: số đơn lỗ app ${p.lossN}, máy chủ ${s.so_don_lo}; đơn sát 0: ${sat0.map(x => `${L.orderProfit(D, x.order).profit} đ, ${am(x.order)} dòng âm`).join("; ")}`); }
    else moi.push(["số đơn lỗ", p.lossN, s.so_don_lo]);
    moi.push(["số đơn thiếu giá vốn", p.missing, s.so_don_thieu_gia_von]);
    L.orderList(D, from, to, "delivered").days.forEach((d, i) => { const ok = d.orders.filter(x => x.profit !== null), n = sv.theo_ngay[i] || {};
      moi.push(["từng ngày: thiếu giá vốn", d.orders.length - ok.length, n.so_don_thieu_gia_von]);
      gan("từng ngày: lãi", ok.length ? ok.reduce((x, y) => x + y.profit, 0) : null, n.lai, ok.reduce((x, y) => x + am(y.order), 0)); });
  }
  moi.forEach(([n, a, b]) => { if (a !== b) v.push({ r: "R23_bao_cao", d: `${cat}: ${n}: app ${a}, máy chủ ${b}` }); });
  return moi.length;
}
// Tháng: số có sẵn của máy chủ (hh86_so_lieu_thang) với app, và với hh86_bao_cao của đúng tháng đó (hai hàm máy chủ phải khớp nhau từng đồng).
function soThang(app, from, to, f, bc, v, biet) {
  const a = L.monthlyProfit(app.D, from, to)[0], moi = [["số đơn", a.orders, f.orders_count], ["tiền hàng", a.revenue, f.revenue], ["chi phí", a.expenses, f.order_expenses], ["thiếu giá vốn", a.missing, f.missing_cost_lines],
    ["phí ship", a.fee, f.ship_fee_income], ["hàng hoàn hỏng", a.discard, f.returned_discard], ["số đơn (báo cáo, cộng đơn trả hết)", bc.so_don + bc.so_don_tra_het, f.orders_count], ["tiền hàng (báo cáo)", bc.tien_hang, f.revenue - f.damage_revenue]];
  const am = app.D.customers.reduce((x, c) => x + c.orders.reduce((y, o) => y + (o.status === "delivered" && o.deliveryOn >= from && o.deliveryOn <= to ? o.adjustments.filter(z => z.status === "approved" && z.qty < 0).length : 0), 0), 0);
  if (a.profit !== f.profit_after && a.profit !== null && f.profit_after !== null && Math.abs(a.profit - f.profit_after) <= am) biet.lam_tron_thang = (biet.lam_tron_thang || 0) + 1; else moi.push(["lãi", a.profit, f.profit_after]);
  if (f.cost !== null) moi.push(["lãi các đơn (báo cáo) = lãi tháng trừ phần ngoài đơn", bc.lai_cac_don.lai, (f.revenue - f.damage_revenue) - (f.cost - f.damage_cost) - f.delivered_expenses]);
  moi.forEach(([n, x, y]) => { if (x !== y) v.push({ r: "R24_thang", d: `tháng ${from.slice(0, 7)}: ${n}: ${x} khác ${y}` }); });
  return moi.length;
}

async function so(pg, seed, dem) {
  const v = [], nn = k => Math.floor(Math.abs(Math.sin(seed * 7 + k * 13)) * 1e6);
  // Hoàn tác không trả lại bộ đếm số đơn; chế độ có kho so số đơn hai bên, nên trả bộ đếm về chỗ cũ sau khi so.
  const SEQ = "public.orders_order_no_seq", dem0 = await pg.json(`select json_build_array(last_value, is_called) from ${SEQ}`);
  const rai = await pg.run(RAI(seed));
  if (/ERROR/.test(rai.err)) v.push({ r: "R22_tong_no", d: "lỗi khi rải dữ liệu: " + rai.err.slice(0, 600) });
  try {
    const raw = await pg.json(`select x from (select set_config('request.jwt.claim.sub', '${VAI.owner}', true)) c cross join lateral nn.xuat() x`);
    const contacts = await pg.json("select coalesce(json_agg(c), '[]') from public.contacts c"), t = raw.today, ngayTruoc = L.shiftAnchor("month", t, -1);
    const tu = new Date(Date.parse(t) - (20 + nn(1) % 50) * 864e5).toISOString().slice(0, 10), den = new Date(Date.parse(tu) + (nn(2) % 30) * 864e5).toISOString().slice(0, 10);
    const ky = [L.rangeOf("day", den), L.rangeOf("week", den), L.rangeOf("month", t), L.rangeOf("month", ngayTruoc), L.rangeOf("quarter", t), [tu, den]];
    for (const vai of Object.keys(VAI)) {
      const s = await pg.json(`select x from (select set_config('request.jwt.claim.sub', '${VAI[vai]}', true), set_config('role', 'authenticated', true)) c cross join lateral (select json_build_object(
        'no', public.hh86_tong_no(), 'ky', json_build_array(${ky.map(k => `public.hh86_bao_cao('${k[0]}', '${k[1]}')`).join(", ")})${vai === "owner" ? `, 'thang', json_build_array(${[2, 3].map(i => `public.hh86_so_lieu_thang('${ky[i][0]}')`).join(", ")})` : ""}) x offset 0) z`);
      await pg.run("reset role;");
      const app = appCua(raw, contacts, vai);
      dem.so = (dem.so || 0) + soNo(vai, app, s.no, v);
      ky.forEach((k, i) => { dem.so += soBaoCao(vai, raw, app, k[0], k[1], s.ky[i], v, dem); });
      if (vai === "owner") [2, 3].forEach((i, j) => { dem.so += soThang(app, ky[i][0], ky[i][1], s.thang[j], s.ky[i], v, dem); });
      if (vai === "marketing" && (s.no.tong_no || s.no.khach.length || s.ky.some(k => k.so_don || k.theo_khach.length))) v.push({ r: "R25_quyen", d: "marketing thấy số" });
      if (vai.startsWith("sales")) dem.khach_ban_hang = (dem.khach_ban_hang || 0) + s.no.so_khach;
      if (s.no.can_thu_hom_nay) dem.co_can_thu = (dem.co_can_thu || 0) + 1;
    }
  } catch (e) { v.push({ r: "R22_tong_no", d: "lỗi khi so: " + e.message.slice(0, 600) }); }
  await pg.run("reset role; rollback;");
  await pg.run(`select setval('${SEQ}', ${dem0[0]}, ${dem0[1]});`);
  dem.luot = (dem.luot || 0) + 1;
  return v;
}
module.exports = { so };
