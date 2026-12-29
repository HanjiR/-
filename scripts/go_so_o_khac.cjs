// Phần "các ô số có phần lẻ khác" của bộ cố định thu_go_so_nhap_don (29/12/2026, chủ duyệt sửa nốt N02). Không chạy riêng: bash scripts/thu_go_so_nhap_don.sh (CA=O/).
// Chín ô: số lượng ở Sửa đơn, Giao thiếu, Trả hàng, Sửa ghi sai, Sửa ghi sai từng xưởng, hàng hoàn về; tỉ lệ thu thêm ở Nhập đơn; ba ô ở Cài đặt.
// Mỗi ô: gõ thật và dán thật (Ctrl+C, Ctrl+V) 1,5 · 1.5 · 4,5 · 4.5 rồi Lưu, so tới số trong PostgreSQL; chữ sai và ô trống thì báo, 0 thay đổi trong PostgreSQL.
// Số kỳ vọng TÍNH TAY: đơn gốc 6 kg x 100.000, thu thêm 4,5%, tồn đầu 100 kg. v = 1,5 hoặc 4,5.
const crypto = require("crypto");
module.exports = async ({ t, chay, ok, bang, q, U, cho, nghi, chu, hien, thay, dung, luuHet }) => {
  const uid = () => crypto.randomUUID(), vai = `set local role authenticated; select set_config('request.jwt.claim.sub', '${U}', true) \\g /dev/null\n`, ghi = sql => q(`begin; ${vai} ${sql}; commit`);
  const go = { "gõ": (o, c) => t.go(o, c), "dán": async (o, c) => {
    await t.js(`const x=document.createElement("textarea");x.id="nguon-dan";x.value=arguments[0];x.style.cssText="position:fixed;left:0;top:0;width:90px;height:40px;z-index:99999";document.body.append(x)`, c);
    await t.bam("#nguon-dan"); await t.ctrl("a"); await t.ctrl("c"); await t.js('document.getElementById("nguon-dan").remove()'); await t.bam(o); await t.ctrl("a"); await t.ctrl("v"); await nghi(60); } };

  // Một khách, một sản phẩm có kho 100 kg, một đơn. xuong: hai dòng 6 kg, mỗi dòng một xưởng giao thẳng (giá xưởng 80.000).
  async function lap({ giao = true, tra = false, xuong = false, kg = 6 } = {}) {
    const m = uid().slice(0, 6).toUpperCase(), k = { kh: uid(), don: uid(), l: xuong ? [uid(), uid()].sort() : [uid()], sku: "O-" + m, ncc: [] };
    await q(`insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values ('${k.kh}', 'O-${m}', 'Khách ô ${m}', 'g', '${U}', '0900 000 001', 'active', 450);
      insert into public.products (sku, name, base_unit) values ('${k.sku}', 'Hàng ô ${m}', 'kg'); insert into public.product_costs (sku, cost, effective_from) values ('${k.sku}', 60000, '2026-01-01')`);
    await ghi(`select public.hh86_kho_bat(gen_random_uuid(), '${k.sku}', '[{"qty":100,"cost":60000}]') \\g /dev/null`);
    await ghi(`insert into public.orders (id, customer_id, status, delivery_on) values ('${k.don}', '${k.kh}', 'draft', private.vn_today());
      insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ${k.l.map(x => `('${x}', '${k.don}', '${k.sku}', ${kg}, 100000, 'manual')`).join(", ")}; update public.orders set status = 'confirmed' where id = '${k.don}'`);
    if (xuong) {
      for (const x of ["Bảy", "Tám"]) { await ghi(`select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng ${x} ${m}', null, private.vn_today() - 40, 0) \\g /dev/null`); k.ncc.push(await q(`select id from public.suppliers where name = 'Xưởng ${x} ${m}'`)); }
      await ghi(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${k.don}', '${JSON.stringify(k.l.map((x, i) => ({ line_id: x, cost: 80000, supplier_id: k.ncc[i] })))}', thu.thay('${k.don}')) \\g /dev/null`);
      // Mỗi dòng giao nhầm 2 kg sang hàng khác cùng giá: hàng đó là một dòng gộp 4 kg của hai xưởng, sửa thì có ô riêng cho từng xưởng.
      await q(`insert into public.products (sku, name, base_unit) values ('${k.sku}-B', 'Hàng gộp ${m}', 'kg'); insert into public.product_costs (sku, cost, effective_from) values ('${k.sku}-B', 60000, '2026-01-01')`);
      for (const x of k.l) { await ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${x}', 'wrong_item', '${k.sku}', 100000, -2, 'Giả', 'approved'), ('${x}', 'wrong_item', '${k.sku}-B', 100000, 2, 'Giả', 'approved')`);
        await ghi(`select public.hh86_ncc_gia(gen_random_uuid(), (select id from public.supplier_items where order_line_id = '${x}' and root_id is null), 80000) \\g /dev/null`); }
    } else if (giao) await ghi(`update public.orders set status = 'delivered' where id = '${k.don}'`);
    if (tra) await ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason, reason_code, status) values ('${k.l[0]}', 'return', -6, 'Giả', 'other', 'approved')`);
    return k;
  }
  // Mọi số liên quan trong PostgreSQL: kg và tiền của đơn sau điều chỉnh, thu thêm, công nợ, tồn kho, nợ từng xưởng, hàng hoàn về, số dòng điều chỉnh.
  const so = async k => JSON.parse(await q(`with l as (select * from public.order_lines where order_id = '${k.don}'), a as (select * from public.order_adjustments where order_line_id in (select id from l) and status = 'approved') select json_build_object(
      'kg', (select sum(qty_ordered) from l)::float8 + coalesce((select sum(qty_change) from a), 0)::float8, 'hang', (select sum(line_amount) from l) + coalesce((select sum(goods_change) from a), 0),
      'phu', (select surcharge_total from public.orders where id = '${k.don}') + coalesce((select sum(surcharge_change) from a), 0), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances where customer_id = '${k.kh}'),
      'ton', (select coalesce(sum(qty), 0)::float8 from public.stock_moves where sku = '${k.sku}'), 'xuong', (select coalesce(json_agg(coalesce((select sum(amount) from public.supplier_moves m where m.supplier_id = x::uuid), 0) order by i), '[]') from json_array_elements_text('${JSON.stringify(k.ncc)}') with ordinality y(x, i)),
      'hoan', (select coalesce(sum(qty), 0)::float8 from public.returned_goods where order_id = '${k.don}'), 'dc', (select count(*) from a))`));
  // Hồ sơ khách và tấm vẽ lại một lần khi số phụ về (vài chục ms): đợi màn đứng yên rồi mới bấm, như người nhìn thấy rồi mới chạm.
  const yen = async s => { let cu = null; for (let i = 0; i < 60; i++) { const nay = await t.js(`const e=document.querySelector(arguments[0]);if(!e||!e.getClientRects().length)return null;const c=e.firstElementChild;c.__dau=c.__dau||Math.random();return c.__dau+"|"+e.innerHTML.length`, s); if (nay && nay === cu) return; cu = nay; await nghi(120); } throw new Error("màn không đứng yên: " + s); };
  const vao = async (k, nut) => { await t.mo(); await cho(() => t.js('return !document.getElementById("app-shell").hidden'), "app mở"); await t.bam('.tab[data-screen="customers"]'); await yen("#customer-list"); await t.bam(`#customer-list [data-id="${k.kh}"]`); await yen("#sheet-body"); await t.bam(`#sheet [${nut}="${k.don}"]`); await cho(() => thay("#oform"), "tấm mở"); await yen("#oform-body"); };
  const lyDo = () => t.go("#oadj-reason", "Gia"), SAU = (kg, no, ton, them) => Object.assign({ kg, hang: kg * 100000, phu: kg * 4500, no: no ?? kg * 104500, ton, xuong: [], hoan: 0, dc: 1 }, them);
  // ô: { o: ô, mo: mở tới ô đó, truoc: việc phải làm trước khi gõ số, dung(v): số phải có trong PostgreSQL, trong: câu báo khi để trống }
  const O = {
    "Sửa đơn": { o: '[data-oqty="0"]', lap: { giao: false }, mo: k => vao(k, "data-oedit"), dung: v => SAU(v, 0, 100, { dc: 0 }), trong: /lớn hơn 0/ },
    // Giao thiếu: khách nhận 6 - v; phần thiếu chưa rời kho nên tồn là 100 - (6 - v).
    "Giao thiếu": { o: "#oadj-qty", mo: async k => { await vao(k, "data-oadj"); await t.bam('[data-okind="short"]'); await lyDo(); }, dung: v => SAU(6 - v, null, 94 + v), trong: /số lượng/i },
    // Trả hàng: tồn chưa cộng lại (chờ ghi hàng hoàn về).
    "Trả hàng": { o: "#oadj-qty", mo: async k => { await vao(k, "data-oadj"); await t.bam('[data-okind="return"]'); await t.chon("#of-code", "other"); await t.go("#of-note", "Gia"); }, dung: v => SAU(6 - v, null, 94), trong: /số lượng/i },
    "Sửa ghi sai": { o: "#oadj-fixqty", mo: async k => { await vao(k, "data-oadj"); await t.bam('[data-okind="entry_fix"]'); await cho(() => thay("#oadj-fixqty"), "ô số lượng đúng"); await yen("#oform-body"); await lyDo(); }, dung: v => SAU(v, null, 100 - v), trong: /số lượng/i },
    // Từng xưởng: ô của xưởng Bảy từ 2 thành v. Đơn 12 kg thành 10 + v. Nợ Bảy (4 + v) x 80.000, nợ Tám 6 x 80.000 giữ nguyên. Thêm một dòng điều chỉnh vào 4 dòng đã có.
    "Từng xưởng": { o: "#oadj-fixpart-0", lap: { xuong: true }, mo: async k => { await vao(k, "data-oadj"); await t.bam('[data-okind="entry_fix"]'); await yen("#oform-body");
        await t.chon("#oadj-fixline", await t.js(`return [...document.querySelectorAll("#oadj-fixline option")].find(x=>/Hàng gộp/.test(x.textContent)).value`)); await cho(() => thay("#oadj-fixpart-0"), "ô từng xưởng", 60); await yen("#oform-body");
        ok("hai ô, ô đầu là xưởng Bảy, đang ghi 2 kg", /Xưởng Bảy.*2 kg/.test(await t.js('return document.getElementById("oadj-fixpart-0").closest("label").innerText')) && await hien("#oadj-fixpart-0") === "2" && await thay("#oadj-fixpart-1")); await lyDo(); },
      dung: v => SAU(10 + v, null, 100, { xuong: [(4 + v) * 80000, 480000], dc: 5 }), trong: /số lượng/i },
    "Hàng hoàn về": { o: "#of-rgqty", lap: { tra: true }, mo: async k => { await vao(k, "data-org"); await t.bam('[data-orgcond="resell"]'); }, dung: v => SAU(0, 0, 94 + v, { hoan: v }), trong: /số lượng/i },
  };
  const SO = [["1,5", 1.5], ["1.5", 1.5], ["4,5", 4.5], ["4.5", 4.5]], SAI = ["1.500", "abc", "1,2,3", "-2", "1 5"], baoO = o => t.js(`const e=document.querySelector(arguments[0]),n=(e.closest(".stepper")||e).nextElementSibling;return n&&n.hasAttribute("data-qty-err")?n.innerText:""`, o);
  // Chữ sai: gõ hoặc dán, rồi bấm Lưu. Phải báo ngay tại ô, giữ nguyên chữ, con trỏ về ô, PostgreSQL không đổi.
  const saiHet = async (o, luu, chup) => { const goc = await chup(); for (const [i, c] of SAI.entries()) { await go[i % 2 ? "dán" : "gõ"](o, c); const b1 = await baoO(o); await t.bam(luu); await nghi(250); const b2 = await baoO(o);
    ok(`"${c}": báo tại ô ngay khi nhập và khi bấm Lưu, giữ nguyên chữ`, b1.includes(`"${c}"`) && b1 === b2 && (c === "1.500" ? /1,5 hay 1500/ : /Không đọc được/).test(b1) && await hien(o) === c, [b1, b2, await hien(o)]); bang(`"${c}": PostgreSQL không đổi`, await chup(), goc); } return goc; };

  for (const [ten, x] of Object.entries(O)) {
    for (const [c, v] of SO) for (const cach of ["gõ", "dán"]) await chay(`O/${ten}/${cach} ${c}`, async () => {
      const k = await lap(x.lap); await x.mo(k); await go[cach](x.o, c); ok("chữ còn nguyên trong ô, không báo lỗi", await hien(x.o) === c && !await baoO(x.o), [await hien(x.o), await baoO(x.o)]);
      await t.bam("#oform-save"); await cho(async () => !await thay("#oform"), "lưu xong", 60).catch(async () => ok("lưu xong", false, (await chu("#oform-body")).slice(-300))); bang("PostgreSQL", await so(k), x.dung(v)); ok("không lỗi trang", !(await t.js("return window.loiTrang")).length);
    });
    await chay(`O/${ten}/sai`, async () => {
      const k = await lap(x.lap); await x.mo(k); const goc = await saiHet(x.o, "#oform-save", () => so(k));
      await t.go(x.o, "9"); await t.xoa(x.o); await t.bam("#oform-save"); await nghi(250); const l = await chu("#oform-body [role=alert]"); ok("ô trống: báo như trước", x.trong.test(l), l); bang("ô trống: PostgreSQL không đổi", await so(k), goc);
      await t.go(x.o, "1,5"); ok("sửa đúng thì hết báo tại ô", !await baoO(x.o)); await t.bam("#oform-save"); await cho(async () => !await thay("#oform"), "lưu xong"); bang("rồi lưu 1,5: PostgreSQL", await so(k), x.dung(1.5));
    });
  }
  // Tỉ lệ thu thêm ở Nhập đơn: 2 kg x 100.000. 1,5% = 3.000; 4,5% = 9.000. Khách có tỉ lệ riêng 0%.
  const TL = "#surcharge-rate", donCua = async k => JSON.parse(await q(`select coalesce(json_agg(json_build_array(surcharge_bp, goods_total, surcharge_total, grand_total, (select sum(total_outstanding) from public.receivable_balances where customer_id = '${k.kh}'))), '[]') from public.orders where customer_id = '${k.kh}'`));
  for (const [c, v] of SO) for (const cach of ["gõ", "dán"]) await chay(`O/Thu thêm/${cach} ${c}`, async () => {
    const k = await dung({ bp: 0, tra: null }), p = v * 2000; await go[cach](TL, c); ok("còn trong ô: tiền thu thêm đã đúng", Number((await chu("#surcharge-total")).replace(/\D/g, "")) === p && await hien(TL) === c, [await chu("#surcharge-total"), await hien(TL)]);
    await t.bam("#delivery-place"); ok("rời ô: chữ còn nguyên", await hien(TL) === c, await hien(TL)); await luuHet("luu", {}); bang("PostgreSQL và công nợ", await donCua(k), [[v * 100, 200000, p, 200000 + p, 200000 + p]]);
  });
  await chay("O/Thu thêm/sai", async () => {
    const k = await dung({ bp: 0, tra: null }); await saiHet(TL, "#save-order", () => donCua(k)); await t.bam('#product-buttons [data-sku="G-1"]'); await nghi(80); ok("thêm hàng, màn vẽ lại: chữ sai và lời báo vẫn còn", await hien(TL) === SAI[4] && !!await baoO(TL), [await hien(TL), await baoO(TL)]);
    await t.xoa(TL); await t.bam("#delivery-place"); ok("ô trống: về tỉ lệ của khách (0%), hết báo", !await baoO(TL) && await chu("#surcharge-total") === "0 đ", [await baoO(TL), await chu("#surcharge-total")]);
    await t.go(TL, "4,5"); await luuHet("luu", {}); bang("rồi lưu 4,5%: PostgreSQL", await donCua(k), [[450, 300000, 13500, 313500, 313500]]);
  });
  // Cài đặt: ô, cột. Các ô khác của khối phải giữ nguyên.
  const CD = { "#s-rate": "default_surcharge_bp", "#s-alert": "revenue_alert_bp", "#s-longago": "long_ago_factor_pct" }, caiDat = async () => JSON.parse(await q(`select json_build_object(${Object.values(CD).map(c => `'${c}', ${c}`).join(", ")}, 'khac', json_build_array(revenue_threshold, today_limit, hide_days, refund_approval_threshold, return_days)) from public.settings where id = 1`));
  const goc = await caiDat(), traVe = (g = goc) => q(`update public.settings set ${Object.values(CD).map(c => `${c} = ${g[c]}`).join(", ")} where id = 1`), moCd = async () => { await t.mo(); await cho(() => t.js('return !document.getElementById("app-shell").hidden'), "app mở"); await t.bam('.tab[data-screen="report"]'); await t.bam('[data-go="settings"]'); await cho(() => thay("#s-rate"), "Cài đặt"); };
  const LUU = '[data-sset="money"]';
  for (const [o, cot] of Object.entries(CD)) {
    for (const [c, v] of SO) for (const cach of ["gõ", "dán"]) await chay(`O/Cài đặt ${o}/${cach} ${c}`, async () => { try {
      await moCd(); await go[cach](o, c); ok("chữ còn nguyên trong ô", await hien(o) === c, await hien(o)); await t.bam(LUU); await cho(async () => /Đã lưu/.test(await chu("#set-money")), "lưu xong", 60).catch(async () => ok("lưu xong", false, (await chu("#set-money")).slice(-200)));
      bang("PostgreSQL: đúng ô đó đổi, ô khác nguyên", await caiDat(), Object.assign({}, goc, { [cot]: v * 100 })); } finally { await traVe(); } });
    await chay(`O/Cài đặt ${o}/sai`, async () => { await moCd(); await saiHet(o, LUU, caiDat); await t.xoa(o); await t.bam(LUU); await nghi(250); ok("ô trống: báo như trước", !/Đã lưu/.test(await chu("#set-money")) && !!await chu("#set-money [role=alert], #set-money .error"), (await chu("#set-money")).slice(-200)); bang("ô trống: PostgreSQL không đổi", await caiDat(), goc); });
  }  return { go, lap, vao, baoO, moCd, caiDat, CD, traVe };   // go_so_sau_loi.cjs dùng chung
};
