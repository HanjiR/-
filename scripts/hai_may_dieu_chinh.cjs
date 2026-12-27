// Các mục F01–F05, TRA, TRA2, DUYET, KHOA, NGAU của bài "hai máy" (27/12/2026): tấm Điều chỉnh đang mở mà máy khác ghi vào đúng đơn đó. docs/plan.md mục "đã trả lúc 8:30".
// Đơn dùng chung: A 5 kg × 100.000, B 2 kg × 120.000, cùng sản phẩm, xưởng giao thẳng giá mua 80.000, thu thêm 4,5%; sản phẩm có tồn kho. Dữ liệu giả.
module.exports = ({ ok, q, so, ghi, may2, cua, themSp, themNcc, themDon, ton, giu, mot, today, ad, U, LOI, CONG_HONG, uid, mo }) => {
  const LY = "#oadj-reason", SL = "#oadj-fixqty", GIA = "#oadj-fixprice", KHO = "kho";
  const no = d => so(`select coalesce(sum(goods_due + surcharge_due), 0) from public.receivable_balances where order_id = '${d.id}'`), noX = x => so(`select private.supplier_balance('${x.id}')`);
  const soDc = d => so(`select count(*) from public.order_adjustments where order_line_id in ('${d.l.join("', '")}')`);
  const dc = (d, i, x) => { const y = Object.assign({ order_line_id: d.l[i], reason: "Giả", status: "approved" }, x); return `(${Object.keys(y).join(", ")}) values (${Object.values(y).map(cua.js).join(", ")})`; };
  const them = (d, i, x) => ghi(`insert into public.order_adjustments ${dc(d, i, x)}`);
  const thieu = (d, i, kg) => them(d, i, { kind: "short", qty_change: -kg });
  const suaKg = (d, i, kg, nguon) => them(d, i, { kind: "entry_fix", qty_change: kg, nguon });
  const doiNguon = async (d, i, kg, tu, den) => { await suaKg(d, i, -kg, tu); await suaKg(d, i, kg, den); };
  const quenGhi = (d, i, sku, gia, kg, nguon) => them(d, i, { kind: "entry_fix", sku, unit_price: gia, qty_change: kg, nguon });
  // Trả hàng từ máy khác lúc gio (giờ Việt Nam hôm nay). Giờ ghi đặt thẳng trong CSDL thử vì máy chủ tự ghi giờ thật.
  // Dòng vừa thêm = dòng không có trước đó. Không dựa vào ctid: PostgreSQL dùng lại chỗ trống nên dòng mới có thể nằm trước dòng cũ (28/12/2026, DUYET3 báo trượt oan).
  const traMay2 = async (d, i, kg, gio, tt = "approved", ngay = today) => { const maTra = `from public.order_adjustments where order_line_id = '${d.l[i]}' and kind = 'return'`, cu = await q(`select coalesce(string_agg(quote_literal(id::text), ','), quote_literal('')) ${maTra}`); await them(d, i, { kind: "return", qty_change: -kg, reason_code: "other", status: tt });
    await q(`set session_replication_role = replica; update public.order_adjustments set created_at = '${ngay} ${gio}:00+07' where id = (select id ${maTra} and id::text not in (${cu})); set session_replication_role = origin`); };
  // dong: [[kg, giá, xưởng]]
  async function lap(dong, x7) {
    const a = await themSp(60, 70000), xs = { Bay: x7 || await themNcc(), Tam: await themNcc() }, d = await themDon(dong.map(([kg, gia]) => [a, kg, gia]));
    await q(`update public.orders set surcharge_bp = 450 where id = '${d.id}'`).catch(() => null);
    await may2(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${d.id}', '${JSON.stringify(dong.map(([, , x], i) => ({ line_id: d.l[i], cost: 80000, supplier_id: xs[x || "Bay"].id })))}', thu.thay('${d.id}'))`);
    return Object.assign(d, { a, xs, t0: await ton(a) });
  }
  const DON2 = [[5, 100000], [2, 120000]], chung = async () => { const d = await lap(DON2); await thieu(d, 1, 1); return d; };
  const kho = async d => await ton(d.a) - d.t0;
  const so3 = async d => [await no(d), await noX(d.xs.Bay), await kho(d)];
  const het = async p => { await p.waitForFunction(() => !document.querySelector("#oform:not([hidden]) [data-fix-wait]")).catch(() => null); await p.yen(); };   // máy chậm: chờ số từng nơi về hẳn
  // Tải lại NỀN khi tấm đang mở, bao nhiêu lần cũng được: bấm "Khớp" ở hồ sơ bên dưới.
  const nen = async p => { await p.evaluate(() => { const b = document.querySelector("#sheet-body [data-bok]"); b.disabled = false; b.click(); }); await p.yen(); await het(p); await p.waitForTimeout(400); await het(p); };
  const moSua = async (p, d, dong) => { await p.ho(d); await p.bam(`[data-oadj="${d.id}"]`); await p.click('[data-okind="entry_fix"]'); await p.waitForSelector("[data-fix-wait]", { state: "detached" }); if (dong !== undefined) await chonDong(p, dong); };
  const chonDong = async (p, dong) => { const v = await p.$$eval("#oadj-fixline option", (es, x) => (es.find(e => x === "new" ? e.value === "new" : e.textContent.replace(/[.,\s]/g, "").includes(x)) || {}).value, dong); await p.selectOption("#oadj-fixline", v); };
  const A = "5kg×100000", oNoi = ten => `[data-fix-parts] label:has-text("${ten}") input`;
  const bao = p => p.chu("[data-goc-moved]"), khoa = p => p.khoa("#oform-save"), lenh = p => p.lan.filter(x => x.ten === "order_adjustments" || x.ten === "hh86_ghi_tra_hang");
  const gui = p => lenh(p).filter(x => x.kq.status < 300);
  // Lưu xong hẳn hoặc đang hỏi (máy chậm). Kẹt thì hết giờ và trượt.
  const luuXong = async p => { await p.waitForFunction(x => { const f = document.getElementById("oform"), b = document.getElementById("oform-save"); return document.getElementById("dup-ask") || f.hidden || !b || !b.textContent.includes(x); }, "Đang lưu…", { timeout: 20000 }); await p.yen(); };
  // Bấm Lưu dồn: mở khóa nút bằng tay, bấm đúp, Enter, gửi biểu mẫu thẳng.
  const don = async p => { await p.evaluate(() => { const b = document.getElementById("oform-save"), f = document.getElementById("oform-body"); if (!b) return; b.disabled = false; b.click(); b.click(); for (let i = 0; i < 2; i++) f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await p.yen(); await luuXong(p); };
  // Có dữ liệu mới mà chưa xem: báo, khóa, 0 lệnh dù bấm kiểu gì.
  const phaiXem = async (p, d, ten, truoc, re) => { const n = await soDc(d), l0 = lenh(p).length, c = await bao(p), k = await khoa(p); await don(p); await p.keyboard.press("Enter"); await p.yen(); const s = await so3(d);
    ok(`${ten}: báo rõ, khóa Lưu, 0 lệnh ghi khi chưa xem`, k && re.test(c) && lenh(p).length === l0 && await soDc(d) === n && JSON.stringify(s) === JSON.stringify(truoc), [k, c, lenh(p).length - l0, s]); await p.sach(ten.slice(0, 24)); };
  const xong = async (p, d, ten, dung) => { const s = await so3(d); ok(ten, JSON.stringify(s) === JSON.stringify(dung), [s, dung, gui(p).map(x => x.than)]); };
  const nhapMoi = async (p, d, kg, gia, noi = KHO) => { await p.selectOption("#oadj-fixsku", d.a); await p.selectOption("#oadj-fixfrom", noi); await p.fill(SL, String(kg)); await p.fill(GIA, gia); await p.fill(LY, "Quên ghi"); };
  // Trả hàng trên tấm.
  const moTra = async (p, d, i, kg) => { await p.bam(`[data-oadj="${d.id}"]`); await p.click('[data-okind="return"]'); await p.selectOption("#oadj-line", d.l[i]); await nhapTra(p, kg); };
  const nhapTra = async (p, kg) => { await p.fill("#oadj-qty", String(kg)); await p.selectOption("#of-code", "other"); await p.fill("#of-note", "Giả"); };
  const hoi = p => p.co("#dup-ask"), traLoi = async (p, y) => { await p.bam(`#dup-ask [data-dup-${y ? "yes" : "no"}]`); await p.yen(); await luuXong(p); };

  const laDuyet = x => x.ten === "hh86_ghi_duyet_dieu_chinh" || (x.ten === "order_adjustments" && x.pt === "PATCH");   // lệnh duyệt; app trước 27/12/2026 sửa thẳng bảng
  const homNay = async p => { await p.moLai(); await p.click('.tab[data-screen="today"]'); await p.waitForSelector("#today-approve:not([hidden])"); };
  const theTra = (p, d) => p.locator(`#today-approve li:has-text("${d.ten}"):has-text("Trả hàng")`).last(), chuDuyet = p => p.chu("#today-approve > .notice, #late");

  const CA = {
    F01: async p => {
      for (const gia of ["", "110000"]) { const d = await chung(), t = `Thêm quên ghi, giá ${gia || "để trống"}`; await moSua(p, d, "new"); await nhapMoi(p, d, 6, gia);
        await quenGhi(d, 1, d.a, 120000, 6, KHO); await nen(p); await p.fill(GIA, "120000"); await phaiXem(p, d, t, [1400300, 480000, -6], /6 kg/); ok(`${t}: ô đã gõ còn nguyên`, await p.inputValue(SL) === "6"); await p.bam("#oform [data-oclose]"); await xong(p, d, `${t}: không ghi trùng, nợ khách 1.400.300, kho xuất 6`, [1400300, 480000, -6]); }
      // Không ai chen: ghi được bình thường, một lần.
      const e = await chung(); await moSua(p, e, "new"); await nhapMoi(p, e, 6, "120000"); await nen(p); await don(p); await xong(p, e, "Không ai chen: ghi đúng một lần dù bấm dồn", [1400300, 480000, -6]);
      // Máy khác ghi mà app CHƯA tải lại lần nào: chốt ngay trước khi gửi phải thấy, kể cả khi hai máy chọn hai nơi lấy hàng khác nhau (hai dòng đơn khác nhau).
      const f = await chung(); await moSua(p, f, "new"); await nhapMoi(p, f, 6, "120000", f.xs.Bay.id); await quenGhi(f, 1, f.a, 120000, 6, KHO); const l0 = lenh(p).length; await p.luu(); await het(p); ok("Chưa tải lại lần nào: bấm Lưu không ghi, tải số mới và báo", gui(p).length === 1 && lenh(p).length === l0 && await khoa(p) && /6 kg/.test(await bao(p)), [await bao(p), lenh(p).length - l0]); await xong(p, f, "… số giữ nguyên của máy kia", [1400300, 480000, -6]);
    },
    F02: async p => {
      let d = await chung(); await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await doiNguon(d, 0, 5, "xuong", KHO); await nen(p);
      await phaiXem(p, d, "Xưởng sang kho cùng kg", [647900, 80000, -5], new RegExp(d.xs.Bay.ten)); ok("Số đã gõ cho xưởng không chuyển sang kho", await p.inputValue(SL) === "5" && await p.co("[data-fix-src]"), [await p.inputValue(SL), await bao(p)]);
      await p.daXem(); await chonDong(p, "new"); await nhapMoi(p, d, 1, "100000", d.xs.Bay.id); await p.luu(); await xong(p, d, "… xem rồi thêm 1 kg từ xưởng: nợ xưởng 160.000, kho xuất 5", [752400, 160000, -5]);
      d = await chung(); await doiNguon(d, 0, 5, "xuong", KHO); await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await doiNguon(d, 0, 5, KHO, "xuong"); await nen(p); await phaiXem(p, d, "Kho sang xưởng cùng kg", [647900, 480000, 0], /Nơi lấy hàng/); await p.daXem(); ok("… sau khi xem, ô là số của xưởng", await p.inputValue(SL) === "5"); await p.fill(SL, "6"); await p.luu(); await xong(p, d, "… gõ lại 6: +1 từ xưởng", [752400, 560000, 0]);
      // Chưa tải lại lần nào: đổi nơi không làm đổi kg, tiền của dòng nên chốt số gốc của máy chủ không thấy; app phải thấy.
      d = await chung(); await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await doiNguon(d, 0, 5, "xuong", KHO); const l0 = lenh(p).length; await p.luu(); await het(p); ok("Chưa tải lại: bấm Lưu cũng không gửi, phải xem số mới", lenh(p).length === l0 && await khoa(p) && /Nơi lấy hàng/.test(await bao(p)), await bao(p)); await xong(p, d, "… nợ xưởng 80.000, kho xuất 5 như máy kia ghi", [647900, 80000, -5]);
      // Xưởng Bảy sang xưởng Tám: đưa về chưa giao rồi giao lại.
      const e = await lap([[5, 100000]]); await moSua(p, e); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await ghi(`insert into public.delivery_reversals (order_id, kind, reason, status) values ('${e.id}', 'undo_delivery', 'Giả', 'approved')`);
      await may2(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${e.id}', '[{"line_id":"${e.l[0]}","cost":80000,"supplier_id":"${e.xs.Tam.id}"}]', thu.thay('${e.id}'))`); const l1 = lenh(p).length; await nen(p); const k1 = await khoa(p); await don(p);
      ok("Xưởng này sang xưởng kia cùng kg: khóa, bỏ số đã gõ, nêu cả hai xưởng, 0 lệnh", lenh(p).length === l1 && k1 && (await bao(p)).includes(e.xs.Bay.ten) && (await bao(p)).includes(e.xs.Tam.ten) && await p.inputValue(SL) === "5", [await bao(p), await p.inputValue(SL)]); await p.daXem(); await p.fill(SL, "6"); const cu = await noX(e.xs.Bay); await p.luu(); ok("… gõ lại rồi lưu: nợ xưởng mới 480.000, xưởng cũ không đổi", await noX(e.xs.Tam) === 480000 && await noX(e.xs.Bay) === cu, [await noX(e.xs.Tam), await noX(e.xs.Bay)]);
    },
    F03: async p => {
      const lan = async () => { const d = await chung(); await suaKg(d, 0, 2, KHO); return d; }, bo = d => suaKg(d, 0, -2, KHO), B7 = "7kg×100000";
      let d = await lan(); await moSua(p, d, B7); await p.fill(oNoi(d.xs.Bay.ten), "6"); await p.fill(GIA, "110000"); await p.fill(LY, "Giả"); await bo(d); await nen(p); await phaiXem(p, d, "Phần kho mất", [647900, 480000, 0], /Nơi lấy hàng/); ok("Ô của xưởng vẫn là 6 đã gõ", await p.inputValue(SL) === "6", await p.inputValue(SL)); await p.daXem(); await don(p); await xong(p, d, "… xem rồi lưu: nợ khách 815.100, nợ xưởng 560.000", [815100, 560000, 0]); const g = gui(p).slice(-1)[0]; ok("… gửi −5 và +6", !!g && JSON.stringify(g.than.map(x => x.qty_change)) === "[-5,6]", g && g.than);
      for (const [ten, go] of [["Ô xóa trống vẫn trống", ""], ["6,125 kg giữ nguyên", "6.125"]]) { d = await lan(); await moSua(p, d, B7); await p.fill(oNoi(d.xs.Bay.ten), go); await p.fill(LY, "Giả"); await bo(d); await nen(p); const v = await p.inputValue(SL); await p.daXem(); await don(p); ok(ten, v === go && await p.inputValue(SL).catch(() => go) === go, v); await xong(p, d, `${ten}: số ghi ra đúng`, go ? [765463, 570000, 0] : [647900, 480000, 0]); await p.moLai(); }
      // Gõ cho kho, phần kho mất: bỏ số đó, nói rõ, không sang xưởng.
      d = await lan(); await moSua(p, d, B7); await p.fill(oNoi("không do xưởng"), "3"); await p.fill(LY, "Giả"); await bo(d); await nen(p); ok("Số gõ cho kho bị bỏ và báo rõ, ô xưởng là 5", await p.inputValue(SL) === "5" && await p.co("[data-fix-src]") && /3/.test(await p.chu("[data-fix-src]")), [await p.inputValue(SL), await bao(p)]);
      // Hai xưởng còn một: dòng gộp Bảy 5, Tám 2.
      const e = await lap([[5, 100000, "Bay"], [2, 120000, "Tam"]]); await ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values ('${e.l[1]}', 'entry_fix', '${e.a}', 120000, -2, 'Giả', 'approved', 'xuong'), ('${e.l[1]}', 'entry_fix', '${e.a}', 100000, 2, 'Giả', 'approved', 'xuong')`); await moSua(p, e, B7); await p.fill(oNoi(e.xs.Bay.ten), "6"); await p.fill(LY, "Giả"); await suaKg(e, 1, -2, "xuong"); await nen(p); const l0 = lenh(p).length, k = await khoa(p); await don(p); ok("Hai xưởng còn một: khóa, 0 lệnh", lenh(p).length === l0 && k, await bao(p));
    },
    F04: async p => {
      const d = await chung(); await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await them(d, 0, { kind: "price_change", goods_change: -50000 }); await nen(p); await phaiXem(p, d, "Đổi giá 500.000 thành 450.000", [595650, 480000, 0], /500[.,]000[\s\S]*450[.,]000/); ok("Vẫn giữ 6 đã gõ", await p.inputValue(SL) === "6"); await p.daXem(); await don(p);
      ok("… xem rồi +1 kg: tiền hàng 90.000, thu thêm 4.050", await q(`select goods_change || ' ' || surcharge_change from public.order_adjustments where order_line_id = '${d.l[0]}' and kind = 'entry_fix'`) === "90000 4050", await q(`select string_agg(goods_change || ' ' || surcharge_change, ',') from public.order_adjustments where order_line_id = '${d.l[0]}'`));
    },
    // Trả hàng gửi đúng số người dùng đã thấy; máy khác vừa ghi thì không ghi thêm.
    F05: async p => {
      const d = await chung(); await p.ho(d); await moTra(p, d, 1, 1); await thieu(d, 1, 0.5); await p.luu(); const t = await bao(p);
      ok("Máy khác giao thiếu thêm 0,5 kg: trả 1 kg không ghi, tấm còn mở, ô còn nguyên", gui(p).length === 0 && await khoa(p) && await p.inputValue("#oadj-qty") === "1", [t, lenh(p).map(x => x.kq)]); ok("… nói là Giao thiếu, không báo nhầm là đã trả", /Giao thiếu/.test(t) && !/đã trả|được trả/i.test(t), t); await p.sach("Giao thiếu chen");
      await p.daXem(); await p.fill("#oadj-qty", "0.5"); await p.luu(); if (await hoi(p)) await traLoi(p, true); const g = gui(p).slice(-1)[0]; ok("… xem rồi trả 0,5: ghi một lần, số gốc 0.500 / 60000", gui(p).length === 1 && g.than.p_base_qty === "0.500" && Number(g.than.p_base_goods) === 60000, g && g.than);
      // Máy khác sửa đúng lúc giữa lần kiểm cuối của app và lệnh ghi: máy chủ chặn.
      const e = await chung(); await p.ho(e); await moTra(p, e, 0, 1); await p.selectOption("#of-shipcase", "shop_absorbed"); await p.fill("#of-shipamount", "30000"); await p.click('[data-oshipm="cash"]'); let mot1 = true; p.xen = async t => { if (t === "hh86_ghi_tra_hang" && mot1) { mot1 = false; await thieu(e, 0, 1); } return null; }; await p.luu(); p.xen = null; const c = lenh(p).slice(-1)[0];
      ok("Trả kèm cước trên số vừa cũ: máy chủ từ chối, không ghi trả, không ghi cước", c.kq.json.message === "HH86_DU_LIEU_DA_DOI" && await so(`select count(*) from public.return_shippings where order_id = '${e.id}'`) === 0 && await soDc(e) === 2 && await khoa(p), [c.kq, await bao(p)]); ok("… cước đã gõ còn nguyên", /30.?000/.test(await p.inputValue("#of-shipamount")));
      await p.daXem(); await p.luu(); ok("… xem rồi lưu: một lần trả, một khoản cước", await so(`select count(*) from public.return_shippings where order_id = '${e.id}'`) === 1 && await soDc(e) === 3, await bao(p));
    },
    // Yêu cầu của chủ 26/12/2026: đã trả lúc 8:30, tới 8:32 màn cũ chưa tải lại vẫn hiện chưa trả; bấm trả thì phải báo đã trả lúc 8:30 và không ghi thêm.
    TRA: async p => {
      // Sau khi máy chủ từ chối, app nghỉ một nhịp rồi mới đọc lại và hiện khung; máy chậm thì nhịp đó dài hơn khoảng lặng của yen(). Chờ khung hoặc câu hỏi hiện ra, tối đa 5 giây.
      const thay = p => p.waitForFunction(() => document.querySelector("[data-goc-moved], #dup-ask"), null, { timeout: 5000 }).catch(() => null);
      for (const [ten, kg, tt] of [["trả hết", 5, "approved"], ["trả một phần", 2, "approved"], ["đang chờ duyệt", 2, "pending"]]) { const d = await chung(); await p.ho(d); await moTra(p, d, 0, kg); await traMay2(d, 0, kg, "08:30", tt); const n = await soDc(d), l0 = gui(p).length; await p.luu(); await thay(p); if (await hoi(p)) { await traLoi(p, true); await thay(p); } const c = await bao(p), k = await khoa(p); await don(p);
        ok(`8:30 đã trả (${ten}), 8:32 bấm trả: báo đã trả lúc 08:30, không ghi thêm`, gui(p).length === l0 && await soDc(d) === n && k && c.includes(`Hàng này đã trả rồi: ${kg} kg`) && /08:30/.test(c) && c.includes(tt === "pending" ? "chờ duyệt" : "đã duyệt") && /CHƯA ghi/.test(c), [c, gui(p).length - l0]); await p.sach(`Da tra ${ten}`);
        await p.daXem(); await don(p); if (kg === 5) { ok("… đã trả hết thì xem rồi cũng không trả thêm được", await soDc(d) === n && !await hoi(p), await p.chu("#oform-body")); continue; }
        ok(`… xem rồi bấm Lưu: hỏi có phải lần trả khác (${ten})`, await hoi(p) && /08:30/.test(await p.chu("#dup-ask")) && await soDc(d) === n, await p.chu("#dup-ask")); if (!await hoi(p)) continue; await traLoi(p, false); ok("… chọn Không ghi: 0 lệnh", await soDc(d) === n && gui(p).length === l0);
        await moTra(p, d, 0, 1); ok("Mở lại: hiện sẵn lần trả trước", /08:30/.test(await p.chu("[data-ret-prior]"))); await don(p); ok("… bấm dồn chỉ hỏi một lần", await p.locator("#dup-ask").count() === 1); await traLoi(p, true); ok("Khách trả thật lần khác: xác nhận thì ghi đúng một lần", await soDc(d) === n + 1 && gui(p).length === l0 + 1, [await soDc(d) - n]); }
      // Hôm trước: kèm ngày. Lần bị từ chối: không tính.
      let d = await chung(); await traMay2(d, 0, 1, "08:30", "approved", ad(today, -1)); await p.ho(d); await moTra(p, d, 0, 1); ok("Trả từ hôm trước: ghi kèm ngày", (await p.chu("[data-ret-prior]")).includes("08:30 ngày " + ad(today, -1).split("-").reverse().join("/")), await p.chu("[data-ret-prior]"));
      d = await chung(); await traMay2(d, 0, 1, "08:30", "pending"); await ghi(`update public.order_adjustments set status = 'rejected' where order_line_id = '${d.l[0]}' and kind = 'return'`); await p.ho(d); await moTra(p, d, 0, 1); const n0 = await soDc(d); await don(p); ok("Lần trước bị từ chối: không hỏi, ghi một lần", !await hoi(p) && await soDc(d) === n0 + 1, await p.chu("#oform-body"));
      // Đọc lại không được: không ghi. Mất phản hồi: gửi lại cùng mã trả kết quả cũ, không hỏi trùng với chính nó.
      for (const [t, tl] of [["504", CONG_HONG], ["503", { status: 503, json: { message: "bận" } }]]) { d = await chung(); await p.ho(d); await moTra(p, d, 0, 1); const n = await soDc(d); p.xen = (b, pt) => b === "order_adjustments" && pt === "GET" ? tl : null; await p.luu(); await p.waitForFunction(() => /Chưa kiểm được/.test(document.getElementById("oform-body").innerText), null, { timeout: 30000 }).catch(() => null); p.xen = null; ok(`Kiểm với máy chủ hỏng (${t}): không ghi, nói chưa kiểm được, ô còn nguyên`, await soDc(d) === n && /Chưa kiểm được/.test(await p.chu("#oform-body")) && await p.inputValue("#oadj-qty") === "1", await p.chu("#oform-body")); await p.luu(); ok("… có mạng lại thì lưu được", await soDc(d) === n + 1); }
      d = await chung(); await p.ho(d); await moTra(p, d, 0, 1); const n = await soDc(d); let het = false; p.sau = t => t === "hh86_ghi_tra_hang" && !het ? (het = true, CONG_HONG) : null; await p.luu(); p.sau = null; ok("Mất phản hồi: có nút Gửi lại y nguyên", await p.co("[data-pend-resend]") && await soDc(d) === n + 1); if (await p.co("[data-pend-resend]")) { await p.bam("[data-pend-resend]"); await p.waitForFunction(() => document.getElementById("oform").hidden || document.getElementById("dup-ask"), null, { timeout: 20000 }).catch(() => null); await p.yen(); ok("… gửi lại cùng mã: không hỏi, không ghi thêm", !await hoi(p) && await soDc(d) === n + 1 && await p.$eval("#oform", e => e.hidden), await p.chu("#oform-body")); }
    },
    // Vai bán hàng: không được xem xưởng, trả hàng luôn chờ duyệt. Hai máy cùng bấm trả một lúc.
    TRA2: async (p, w) => {
      const s = uid(); await q(`insert into auth.users (id, email) values ('${s}', 'ban${s.slice(0, 4)}@vidu.test'); insert into public.profiles (id, full_name, role) values ('${s}', 'Bán hàng (giả)', 'sales')`);
      const d = await chung(); await q(`set session_replication_role = replica; update public.customers set owner_id = '${s}' where id = '${d.kh}'; set session_replication_role = origin`); const b = await mo(w, s);
      try { await b.ho(d); await moTra(b, d, 0, 2); await traMay2(d, 0, 2, "08:30", "pending"); const n = await soDc(d); await b.luu(); const c = await bao(b); ok("Bán hàng: báo đã trả lúc 08:30, chờ duyệt, không ghi", await soDc(d) === n && /đã trả rồi: 2 kg/.test(c) && /08:30/.test(c) && /chờ duyệt/.test(c), c); await b.sach("Ban hang"); await b.daXem(); await b.fill("#oadj-qty", "1"); await b.luu(); if (await hoi(b)) await traLoi(b, true); ok("… lần trả khác: ghi chờ duyệt một lần", await soDc(d) === n + 1 && await q(`select status from public.order_adjustments where order_line_id = '${d.l[0]}' and qty_change = -1`) === "pending", await b.chu("#oform-body"));
        await b.moLai(); await b.ho(d); await b.bam(`[data-oadj="${d.id}"]`); await b.click('[data-okind="entry_fix"]'); await chonDong(b, "new").catch(() => null); ok("Bán hàng: không lộ xưởng", !(await b.chu("#oform-body")).includes(d.xs.Bay.ten)); } finally { await b.close(); }
      const e = await chung(), m = await mo(w); try { for (const x of [p, m]) { await x.ho(e); await moTra(x, e, 0, 1); } const n = await soDc(e); await Promise.all([p, m].map(x => x.evaluate(() => { const y = document.getElementById("oform-save"); y.click(); y.click(); }))); await p.yen(); await m.yen(); const mo2 = [await p.$eval("#oform", x => x.hidden), await m.$eval("#oform", x => x.hidden)], c = await bao(p) + await bao(m);
        ok("Hai máy cùng bấm trả 1 kg: ghi đúng một lần, máy kia báo đã trả", await soDc(e) === n + 1 && mo2.filter(x => !x).length === 1 && /đã trả rồi: 1 kg/.test(c), [await soDc(e) - n, mo2, c]); } finally { await m.close(); }
    },
    // Duyệt yêu cầu trả hàng ở màn Hôm nay: máy khác đã duyệt, hoặc dòng đó đã có lần trả khác.
    DUYET: async p => {
      const homNay = async () => { await p.moLai(); await p.click('.tab[data-screen="today"]'); await p.waitForSelector("#today-approve:not([hidden])"); }, the = d => p.locator(`#today-approve li:has-text("${d.ten}"):has-text("Trả hàng")`).last(), tt = d => q(`select string_agg(status, ',' order by status) from public.order_adjustments where order_line_id = '${d.l[0]}' and kind = 'return'`);
      const duyet = async d => { await the(d).locator("[data-approve]").click(); await p.yen(); }, gui2 = () => p.lan.filter(laDuyet).length;
      let d = await chung(); await traMay2(d, 0, 2, "08:30", "pending"); await homNay(); await ghi(`update public.order_adjustments set status = 'approved' where order_line_id = '${d.l[0]}' and kind = 'return'`); await duyet(d); ok("Máy khác đã duyệt: bấm Duyệt không gửi, báo đã xử lý rồi", gui2() === 0 && /đã được xử lý/.test(await p.chu("#today-approve, #late")) && await no(d) === 438900, [gui2(), await p.chu("#today-approve, #late"), await no(d)]);
      d = await chung(); await traMay2(d, 0, 2, "08:45", "pending"); await homNay(); await traMay2(d, 0, 2, "08:30"); await duyet(d); ok("Máy khác vừa ghi trả hàng đã duyệt: chưa duyệt, tải số mới", gui2() === 0 && await tt(d) === "approved,pending" && /CHƯA duyệt/.test(await p.chu("#today-approve, #late")), await p.chu("#today-approve")); ok("… thẻ hiện lần đã trả lúc 08:30", /2 kg lúc 08:30, đã duyệt/.test(await the(d).innerText()), await the(d).innerText()); await p.sach("Duyet");
      await duyet(d); ok("… bấm Duyệt lần nữa: hỏi", await hoi(p) && /08:30/.test(await p.chu("#dup-ask")) && await tt(d) === "approved,pending"); if (await hoi(p)) await traLoi(p, false); ok("… chọn Không ghi: vẫn chờ, 0 lệnh", gui2() === 0 && await tt(d) === "approved,pending"); await duyet(d); if (await hoi(p)) await traLoi(p, true); ok("… là lần trả khác thật: duyệt được một lần", gui2() === 1 && await tt(d) === "approved,approved", [gui2(), await tt(d)]);
      d = await chung(); await traMay2(d, 0, 2, "08:30", "pending"); await homNay(); p.xen = (b, pt) => b === "order_adjustments" && pt === "GET" ? CONG_HONG : null; await the(d).locator("[data-approve]").click(); await p.waitForTimeout(400); p.xen = null; await p.yen(); ok("Kiểm hỏng: chưa duyệt", gui2() === 1 && await tt(d) === "pending", await tt(d)); await homNay(); await duyet(d); ok("Không có lần trả nào khác: duyệt ngay, không hỏi", !await hoi(p) && await tt(d) === "approved" && gui2() === 2, await p.chu("#today-approve"));
    },
    // Hộp hỏi "Vẫn duyệt?" đang mở mà máy khác ghi vào đơn (Codex soát 59e8932 lỗi 1, 27/12/2026). Đơn 5 kg × 100.000, thu thêm 4,5%.
    DUYET2: async (p, w) => {
      const mot5 = async () => { const d = await lap([[5, 100000]]); await traMay2(d, 0, 1, "08:00"); await traMay2(d, 0, 2, "08:30", "pending"); return d; };
      const tt = d => q(`select string_agg(-qty_change || ' ' || status, ', ' order by created_at) from public.order_adjustments where order_line_id = '${d.l[0]}' and kind = 'return'`), YC = "2.000 pending";
      const bamDuyet = async (d, x = p) => { await theTra(x, d).locator("[data-approve]").click(); await x.waitForSelector("#dup-ask"); }, vanGhi = async (x = p) => { await x.bam("#dup-ask [data-dup-yes]"); await x.yen(); }, dem = x => x.lan.filter(laDuyet).filter(y => y.kq.status < 300).length;
      let d = await mot5(); await homNay(p); await bamDuyet(d); await traMay2(d, 0, 0.8, "08:40"); await vanGhi(); let c = await chuDuyet(p);
      ok("Hộp hỏi đang mở, máy khác trả thêm 0,8 kg, bấm Vẫn ghi: không duyệt, nợ giữ 334.400, yêu cầu vẫn chờ", await no(d) === 334400 && (await tt(d)).includes(YC), [await no(d), await tt(d)]);
      ok("… báo lần trả mới: mấy kg, lúc mấy giờ", /CHƯA duyệt/.test(c) && /0,8 kg/.test(c) && /08:40/.test(c), c); ok("… thẻ còn đó, hiện cả lần trả mới", /0,8 kg lúc 08:40/.test(await theTra(p, d).innerText()), await theTra(p, d).innerText()); await p.sach("Duyet hop hoi");
      await bamDuyet(d); ok("… duyệt lại: hỏi theo số mới", /08:40/.test(await p.chu("#dup-ask")), await p.chu("#dup-ask")); await vanGhi(); ok("… xác nhận thì duyệt đúng một lần, nợ 125.400", await no(d) === 125400 && dem(p) === 1, [await no(d), dem(p)]);
      // Tổng kg, tiền không đổi: bớt 1 rồi thêm lại 1.
      d = await mot5(); await homNay(p); await bamDuyet(d); await suaKg(d, 0, -1, "xuong"); await suaKg(d, 0, 1, "xuong"); await vanGhi(); ok("Máy khác bớt 1 kg rồi thêm lại 1 kg (tổng như cũ): không duyệt", (await tt(d)).includes(YC) && await no(d) === 418000 && /CHƯA duyệt/.test(await chuDuyet(p)), [await tt(d), await no(d), await chuDuyet(p)]);
      // Chen giữa lần kiểm cuối của app và lệnh duyệt.
      d = await lap([[5, 100000]]); await traMay2(d, 0, 2, "08:30", "pending"); await homNay(p); let het = false; p.xen = async (t, pt) => { if (!het && laDuyet({ ten: t, pt })) { het = true; await traMay2(d, 0, 1.8, "08:41"); } return null; }; await theTra(p, d).locator("[data-approve]").click(); await p.yen(); p.xen = null; c = await chuDuyet(p);
      ok("Máy khác trả 1,8 kg đúng lúc lệnh duyệt đang đi: máy chủ từ chối, nợ giữ 334.400", het && await no(d) === 334400 && (await tt(d)).includes(YC) && /1,8 kg/.test(c) && /08:41/.test(c), [await no(d), await tt(d), c]);
      // Hai máy cùng duyệt một yêu cầu.
      d = await mot5(); await homNay(p); const m = await mo(w); try { await homNay(m); await bamDuyet(d); await bamDuyet(d, m); const n0 = dem(p) + dem(m); await vanGhi(); await vanGhi(m); c = await chuDuyet(m); ok("Hai máy cùng duyệt: ghi một lần, máy sau báo đã xử lý rồi", dem(p) + dem(m) === n0 + 1 && await no(d) === 209000 && /đã được xử lý/.test(c), [await no(d), c]); } finally { await m.close(); }
      // Mất phản hồi: máy chủ đã duyệt, app nhận 504.
      d = await mot5(); await homNay(p); await bamDuyet(d); let mat = false; p.sau = (t, pt) => !mat && laDuyet({ ten: t, pt }) ? (mat = true, CONG_HONG) : null; const n1 = p.lan.filter(laDuyet).length; await vanGhi(); p.sau = null; await theTra(p, d).waitFor({ state: "detached", timeout: 20000 }).catch(() => null); /* chờ app tải lại xong; thẻ còn mãi thì vẫn trượt */ ok("Duyệt mà mất phản hồi (504): đã duyệt đúng một lần, thẻ không còn để bấm lại", mat && await no(d) === 209000 && p.lan.filter(laDuyet).length === n1 + 1 && await theTra(p, d).count() === 0, [await no(d), await chuDuyet(p)]);
      // Đưa về rồi giao lại lúc hộp hỏi đang mở: xem máy chủ (so_da_xem_kiem_thu.sql mục 112). Không ai chen: bài DUYET.
    },
    // Đơn đã đổi (không duyệt) VÀ nút duyệt khóa tới khi tải lại xong, tải lại hỏng cũng mở (gộp hai đợt sửa 27/12/2026).
    DUYET3: async p => {
      const nut = "#today-approve [data-approve], #today-approve [data-reject]", khoaHet = async () => { const x = await p.$$eval(nut, es => es.map(e => e.disabled)); return x.length > 0 && x.every(Boolean); }, moHet = async () => { const x = await p.$$eval(nut, es => es.map(e => e.disabled)); return x.length > 0 && x.every(y => !y); };
      for (const hong of [false, true]) { const nhan = hong ? "Tải lại hỏng" : "Tải lại chậm", d = await lap([[5, 100000]]); await traMay2(d, 0, 2, "08:30", "pending"); await homNay(p);
        let mo1, het = false, tai = false; const cho = new Promise(r => { mo1 = r; });
        p.xen = async (t, pt) => { if (!het && laDuyet({ ten: t, pt })) { het = true; await traMay2(d, 0, 1.8, "08:41"); return null; } if (het && t === "customers" && pt === "GET") { tai = true; await cho; return hong ? { status: 500, json: { code: "XX000", message: "giả" } } : null; } return null; };
        await theTra(p, d).locator("[data-approve]").click(); for (let i = 0; i < 200 && !tai; i++) await p.waitForTimeout(50); await p.waitForTimeout(200); const n0 = p.lan.filter(laDuyet).length;
        ok(`${nhan}: máy chủ đã từ chối, đang tải lại thì mọi nút duyệt còn khóa`, tai && await khoaHet()); await p.click('.tab[data-screen="customers"]'); await p.click('.tab[data-screen="today"]'); await p.waitForTimeout(100);
        ok("… đổi màn rồi quay lại vẫn khóa, bấm nữa không gửi lệnh nào", await khoaHet() && (await p.evaluate(s => document.querySelectorAll(s).forEach(b => b.click()), nut), await p.waitForTimeout(200), p.lan.filter(laDuyet).length === n0) && !await hoi(p), p.lan.filter(laDuyet).length - n0);
        mo1(); await p.waitForFunction(() => { const x = [...document.querySelectorAll("#today-approve [data-approve]")]; return x.length && x.every(e => !e.disabled); }, null, { timeout: 30000 }).catch(() => null); p.xen = null; await p.yen(); const c = await chuDuyet(p);
        ok("… tải xong thì mở khóa, không duyệt, nợ giữ 334.400", await moHet() && await no(d) === 334400 && await q(`select status from public.order_adjustments where order_line_id = '${d.l[0]}' and qty_change = -2`) === "pending", [await no(d), c]);
        ok(hong ? "… lời báo: chưa duyệt, phải tải lại" : "… lời báo: chưa duyệt, máy khác vừa trả 1,8 kg lúc 08:41", /CHƯA duyệt/.test(c) && (hong ? /Tải lại/.test(c) && !/đã lấy số mới/.test(c) : /1,8 kg/.test(c) && /08:41/.test(c)), c);
        if (!hong) { await p.sach("Duyet khoa va doi"); await theTra(p, d).locator("[data-approve]").click(); await p.waitForSelector("#dup-ask"); await p.bam("#dup-ask [data-dup-yes]"); await p.yen(); ok("… xem số mới rồi duyệt: đúng một lần, nợ 125.400", await no(d) === 125400, await no(d)); } }
    },
    // Cước gửi/hoàn giống hệt một dòng vừa ghi: máy chủ báo, app hỏi (chủ duyệt 27/12/2026).
    CUOC: async p => {
      const d = await lap([[5, 100000]]), dem = () => so(`select count(*) from public.return_shippings where order_id = '${d.id}'`), phi = () => so(`select coalesce(sum(goods_due), 0) from public.receivable_balances where order_id = '${d.id}' and source_kind = 'fee'`), laCuoc = x => x.ten === "return_shippings" && x.pt === "POST";
      const nhap = async (n, ca = "shop_billed") => { await p.bam(`[data-oship="${d.id}"]`); await p.selectOption("#of-shipcase", ca); await p.fill("#of-shipamount", String(n)); await p.click('[data-oshipm="cash"]'); await p.bam("#oform-save"); }, cho = () => p.waitForSelector("#dup-ask", { timeout: 6000 }).then(() => true, () => false);
      await traMay2(d, 0, 1, "08:30"); await p.ho(d); await ghi(`insert into public.return_shippings (order_id, payer_case, amount, method) values ('${d.id}', 'shop_billed', 30000, 'cash')`);
      await nhap(30000); const co = await cho(), hoi = co ? await p.chu("#dup-ask") : ""; ok("Máy khác vừa ghi cước 30.000: hỏi lại, nêu giờ và số tiền, chưa ghi", /\d\d:\d\d/.test(hoi) && /30\.000/.test(hoi) && /khách chịu/.test(hoi) && /Có thể trùng/.test(hoi) && !/undefined|NaN/.test(hoi) && await dem() === 1 && await phi() === 30000, [hoi, await dem(), await phi()]);
      if (!co) return; await p.sach("Hoi trung cuoc"); await p.bam("#dup-ask [data-dup-no]"); await p.yen(); const c = await p.chu("#sheet"); ok("… Không ghi: đóng tấm, báo rõ ở hồ sơ, còn một dòng, nợ phí 30.000", /không ghi: 30\.000[^.]*khách chịu\. Lần này không được ghi/.test(c) && await p.$eval("#oform", e => e.hidden) && await dem() === 1 && await phi() === 30000, [c, await dem()]);
      const n0 = p.lan.length; await nhap(30000); await cho(); await p.bam("#dup-ask [data-dup-yes]"); await p.yen(); const g = p.lan.slice(n0).filter(laCuoc).map(x => x.than);
      ok("… Vẫn ghi: thêm đúng một dòng, nợ phí 60.000, gửi cùng mã", await dem() === 2 && await phi() === 60000 && g.length === 2 && g[0].req_id === g[1].req_id && !g[0].dup_ok && g[1].dup_ok === true, [await dem(), await phi(), g]);
      await nhap(31000); await p.yen(); ok("Khác số tiền: ghi luôn, không hỏi", !await p.co("#dup-ask") && await dem() === 3, await dem());
      // "Vẫn ghi" mà mất phản hồi (máy chủ đã ghi): gửi lại không thêm dòng.
      await nhap(31000); await cho(); let m = true; p.sau = (t, pt) => m && t === "return_shippings" && pt === "POST" ? (m = false, { status: 504, json: { message: "hết giờ" } }) : null; await p.bam("#dup-ask [data-dup-yes]"); await p.yen(); if (await p.co("[data-pend-resend]")) { await p.bam("[data-pend-resend]"); await p.yen(); } p.sau = null;
      ok("Vẫn ghi mà mất phản hồi, gửi lại: một dòng", !m && await dem() === 4, [m, await dem()]);
    },
    // Tấm mở từ lần giao cũ, máy khác đưa đơn về rồi giao lại y hệt: kg, tiền, danh sách điều chỉnh không đổi gì (Codex soát 59e8932 lỗi 2, 27/12/2026).
    GIAOLAI: async (p, w) => {
      const veGiao = async d => { await ghi(`insert into public.delivery_reversals (order_id, kind, reason, status) values ('${d.id}', 'undo_delivery', 'Giả', 'approved')`);
        await may2(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${d.id}', '[{"line_id":"${d.l[0]}","cost":80000,"supplier_id":"${d.xs.Bay.id}"}]', thu.thay('${d.id}'))`); };
      const cuoc = d => so(`select count(*) from public.return_shippings where order_id = '${d.id}'`), mo1 = async (d, loai) => { await p.ho(d); await p.bam(`[data-oadj="${d.id}"]`); await p.click(`[data-okind="${loai}"]`); if (loai !== "entry_fix") await p.selectOption("#oadj-line", d.l[0]); };
      const VIEC = {
        "Trả hàng kèm cước": async d => { await p.ho(d); await moTra(p, d, 0, 2); await p.selectOption("#of-shipcase", "shop_absorbed"); await p.fill("#of-shipamount", "30000"); await p.click('[data-oshipm="cash"]'); return 313500; },
        "Giao thiếu": async d => { await mo1(d, "short"); await p.fill("#oadj-qty", "1"); await p.fill(LY, "Giả"); return 418000; },
        "Giao nhầm": async d => { const b = await themSp(5); await mo1(d, "wrong_item"); await p.fill("#oadj-qty", "1"); await p.selectOption("#oadj-tosku", b); await p.fill("#oadj-toprice", "90000"); await p.fill(LY, "Giả"); return 512050; },
        "Đổi giá": async d => { await mo1(d, "price_change"); await p.click('[data-odir="down"]'); await p.fill("#oadj-amount", "10000"); await p.fill(LY, "Giả"); return 512050; },
        "Sửa ghi sai": async d => { await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); return 627000; },
      };
      for (const [ten, nhap] of Object.entries(VIEC)) for (const giua of [false, true]) {   // giua: đúng lúc giữa lần kiểm cuối của app và lệnh ghi
        const d = await lap([[5, 100000]]), sau = await nhap(d), l0 = gui(p).length, nhan = `${ten}, giao lại ${giua ? "đúng lúc lệnh ghi đang đi" : "trước khi bấm Lưu"}`; let het1 = false;
        if (giua) p.xen = async (t, pt) => { if (!het1 && (t === "hh86_ghi_tra_hang" || (t === "order_adjustments" && pt === "POST"))) { het1 = true; await veGiao(d); } return null; }; else await veGiao(d);
        await p.luu(); await het(p); p.xen = null; const c = await bao(p);
        ok(`${nhan}: không ghi, nợ giữ 522.500`, await no(d) === 522500 && await soDc(d) === 0 && await cuoc(d) === 0 && gui(p).length === l0, [await no(d), await soDc(d), await cuoc(d)]);
        ok("… khóa Lưu, nói rõ đơn đã đưa về rồi giao lại", await khoa(p) && /Giao lúc/.test(c) && /giao lại/.test(c), c); if (!await p.co("[data-goc-seen]")) continue; if (!giua) await p.sach("Giao lai " + ten);
        await p.daXem(); await het(p); if (ten === "Sửa ghi sai" && await p.inputValue(SL) !== "6") await p.fill(SL, "6"); await don(p); ok("… xem rồi lưu: ghi đúng một lần", await no(d) === sau && gui(p).length === l0 + 1 && await cuoc(d) === (/cước/.test(ten) ? 1 : 0), [await no(d), sau, await bao(p), await p.chu("#oform-body")]);
      }
      // Trả 2 kg đã ghi mà mất phản hồi, rồi máy khác ghi giao thiếu 1 kg: gửi lại đúng mã vẫn nhận kết quả cũ, không ghi thêm.
      let d = await lap([[5, 100000]]); await p.ho(d); await moTra(p, d, 0, 2); let mat = false; p.sau = t => t === "hh86_ghi_tra_hang" && !mat ? (mat = true, CONG_HONG) : null; await p.luu(); p.sau = null; const n = await soDc(d), n1 = await no(d); await thieu(d, 0, 1); await p.bam("[data-pend-resend]"); await p.waitForFunction(() => document.getElementById("oform").hidden, null, { timeout: 20000 }).catch(() => null); await p.yen();
      ok("Mất phản hồi, đơn đổi, gửi lại đúng mã: nhận kết quả cũ, không ghi thêm", mat && n === 1 && n1 === 313500 && await soDc(d) === 2 && await no(d) === 209000 && await p.$eval("#oform", e => e.hidden), [n, n1, await soDc(d), await no(d), await p.chu("#oform-body")]);
      // Đưa về đã ghi mà mất phản hồi, máy khác giao lại: gửi lại đúng mã không đưa lần giao mới về (Codex C03).
      const st = d => q(`select status from public.orders where id = '${d.id}'`), giaoLai = d => may2(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${d.id}', '[{"line_id":"${d.l[0]}","cost":80000,"supplier_id":"${d.xs.Bay.id}"}]', thu.thay('${d.id}'))`), moVe = async d => { await p.ho(d); await p.bam(`[data-orev="${d.id}"]`); await p.selectOption("#of-code", "wrong_address"); await p.selectOption("#of-shipcase", ""); };
      d = await lap([[5, 100000]]); await moVe(d); mat = false; p.sau = t => t === "hh86_ghi_huy_giao" && !mat ? (mat = true, CONG_HONG) : null; await p.luu(); p.sau = null; const s1 = await st(d); await giaoLai(d); await p.bam("[data-pend-resend]"); await p.waitForFunction(() => document.getElementById("oform").hidden, null, { timeout: 20000 }).catch(() => null); await p.yen();
      ok("Đưa về mất phản hồi, máy khác giao lại, gửi lại đúng mã: lần giao mới còn nguyên, nợ 522.500", mat && s1 === "confirmed" && await st(d) === "delivered" && await no(d) === 522500 && await so(`select count(*) from public.delivery_reversals where order_id = '${d.id}'`) === 1, [s1, await st(d), await no(d), await p.chu("#sheet")]);
      if (!await p.$eval("#oform", e => e.hidden)) await p.moLai();
      d = await lap([[5, 100000]]); await moVe(d); await traMay2(d, 0, 2, "08:30"); await p.luu(); await p.yen(); ok("Máy khác vừa duyệt trả 2 kg: không đưa về được, đơn còn Đã giao, nợ 313.500", await st(d) === "delivered" && await no(d) === 313500 && await so(`select count(*) from public.delivery_reversals where order_id = '${d.id}'`) === 0, [await st(d), await no(d), await bao(p)]); await p.moLai();
      // Bán hàng xin trả hàng, mất phản hồi; chủ từ chối, đưa về, giao lại; gửi lại đúng mã: báo đã bị từ chối, không thành yêu cầu mới.
      const bh = uid(); await q(`insert into auth.users (id, email) values ('${bh}', 'ban${bh.slice(0, 4)}@vidu.test'); insert into public.profiles (id, full_name, role) values ('${bh}', 'Bán hàng (giả)', 'sales')`);
      d = await lap([[5, 100000]]); await q(`set session_replication_role = replica; update public.customers set owner_id = '${bh}' where id = '${d.kh}'; set session_replication_role = origin`); const b = await mo(w, bh);
      try { await b.ho(d); await moTra(b, d, 0, 2); mat = false; b.sau = t => t === "hh86_ghi_tra_hang" && !mat ? (mat = true, CONG_HONG) : null; await b.luu(); b.sau = null; await ghi(`update public.order_adjustments set status = 'rejected' where order_line_id = '${d.l[0]}'`); await veGiao(d); await b.bam("[data-pend-resend]"); await b.yen(); const c = await b.chu("#sheet") + await b.chu("#oform-body");
        ok("Yêu cầu trả đã bị từ chối, giao lại, gửi lại đúng mã: báo bị từ chối, không ghi thêm, nợ 522.500", mat && await soDc(d) === 1 && await no(d) === 522500 && /từ chối/.test(c), [await soDc(d), await no(d), c]); } finally { await b.close(); }
      // Hủy việc giao mở từ lần giao cũ (cùng gốc lỗi).
      d = await lap([[5, 100000]]); await p.ho(d); await p.bam(`[data-orev="${d.id}"]`); await p.selectOption("#of-code", "wrong_address"); await p.selectOption("#of-shipcase", ""); await veGiao(d); await p.luu(); await p.yen();
      ok("Hủy việc giao từ lần giao cũ: không hủy lần giao mới", await q(`select status from public.orders where id = '${d.id}'`) === "delivered" && /giao lại/.test(await bao(p)), [await q(`select status from public.orders where id = '${d.id}'`), await bao(p)]);
    },
    // Sửa ghi sai đang gõ, đơn giao thẳng hai dòng cùng hàng khác giá: máy khác trả 1 kg, hoặc đổi nguồn xưởng sang kho (Codex C01, 27/12/2026; lỗi trang đã sửa ở cd6eceb).
    C01: async p => {
      const nam = async (d, ten, gocNguon, viec, truoc, sau, re) => { const loi0 = p.loi.length; await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await viec(d); await nen(p); await phaiXem(p, d, ten, truoc, re);
        const o = await p.co("[data-fix-parts] input") ? await p.inputValue(oNoi(gocNguon(d))) : await p.inputValue(SL); ok(`${ten}: ô đã gõ còn 6, đúng nơi lấy hàng, không lỗi trang`, o === "6" && p.loi.length === loi0, [o, p.loi, await bao(p)]);
        const l0 = gui(p).length; await p.daXem(); await het(p); await don(p); ok(`${ten}: xem rồi lưu, một lệnh ghi, không lỗi trang`, gui(p).length === l0 + 1 && p.loi.length === loi0, [gui(p).length - l0, p.loi, await p.chu("#oform-body")]); await xong(p, d, `… nợ khách, nợ xưởng, kho đúng`, sau); };
      const bay = d => d.xs.Bay.ten;
      await nam(await lap(DON2), "Máy khác trả 1 kg ở dòng kia", bay, d => traMay2(d, 1, 1, "08:30"), [647900, 560000, 0], [752400, 640000, 0], /1 kg/);
      await nam(await lap(DON2), "Máy khác trả 1 kg ở đúng dòng đang sửa", bay, d => traMay2(d, 0, 1, "08:30"), [668800, 560000, 0], [877800, 720000, 0], /1 kg/);
      await nam(await lap(DON2), "Máy khác đổi dòng kia từ xưởng sang kho", bay, d => doiNguon(d, 1, 2, "xuong", KHO), [773300, 400000, -2], [877800, 480000, -2], /Nơi lấy hàng|hàng kho/);
      await nam(await lap(DON2), "Máy khác đổi 2 kg của dòng đang sửa từ xưởng sang kho", bay, d => doiNguon(d, 0, 2, "xuong", KHO), [773300, 400000, -2], [1086800, 640000, -2], /Nơi lấy hàng/);
      const d = await lap(DON2), l0 = lenh(p).length; await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await traMay2(d, 1, 1, "08:30"); await p.luu(); await het(p); ok("Chưa tải lại, bấm Lưu: không gửi gì, báo, ô còn 6, không lỗi trang", lenh(p).length === l0 && await khoa(p) && /1 kg/.test(await bao(p)) && await p.inputValue(SL) === "6" && !p.loi.length, [lenh(p).length - l0, await bao(p), p.loi]);
    },
    // Dòng rất nhẹ: máy khác đổi giá mà tiền làm tròn không đổi (Codex soát 59e8932 lỗi 3, 27/12/2026). Đơn đã xác nhận, 0,010 kg × 100.000 = 1.000 đ, thu thêm 4,5%.
    DONGIA: async p => {
      const GIA0 = 100000, GIA1 = 100040, dg = d => q(`select string_agg(trim_scale(qty_ordered) || ' x ' || unit_price, ', ' order by unit_price desc) from public.order_lines where order_id = '${d.id}' and removed_at is null`), tong = d => so(`select grand_total from public.orders where id = '${d.id}'`);
      const don1 = async ds => { const d = await themDon(ds || [[await themSp(), 0.01, GIA0]]); await q(`update public.orders set surcharge_bp = 450 where id = '${d.id}'`); return d; }, moDon = async d => { await p.ho(d); await p.bam(`[data-oedit="${d.id}"]`); };
      const doiGia = (d, i = 0) => ghi(`update public.order_lines set unit_price = ${GIA1} where id = '${d.l[i]}'`), ghiDon = () => p.lan.filter(x => /^(orders|order_lines)$/.test(x.ten) && x.pt !== "GET" && x.kq.status < 300).length;
      for (const giua of [false, true]) { const nhan = giua ? "Đổi giá đúng lúc lệnh ghi đang đi" : "Đổi giá trước khi bấm Lưu", d = await don1(), l0 = ghiDon(); await moDon(d); await p.fill('[data-oqty="0"]', "100"); let het1 = false;
        if (giua) p.xen = async (t, pt) => { if (!het1 && t === "order_lines" && pt === "PATCH") { het1 = true; await doiGia(d); } return null; }; else await doiGia(d);
        await p.luu(); p.xen = null; const c = await bao(p); ok(`${nhan}: 0,01 thành 100 kg không ghi (mã cũ ghi 10.454.180)`, await dg(d) === "0.01 x 100040" && ghiDon() === l0, [await dg(d), await tong(d)]);
        ok("… báo giá cũ và giá mới, ô kg đã gõ còn nguyên, khóa Lưu", /100[.,]000/.test(c) && /100[.,]040/.test(c) && await khoa(p) && Number(await p.inputValue('[data-oqty="0"]')) === 100, c); if (!await p.co("[data-goc-seen]")) continue; if (!giua) await p.sach("Don gia");
        await p.daXem(); ok("… màn hiện theo giá mới", /10[.,]004[.,]000/.test(await p.chu("#oedit-goods")), await p.chu("#oedit-goods")); await p.luu(); ok("… xem rồi lưu: 100 kg × 100.040, ghi một lần", await dg(d) === "100 x 100040" && ghiDon() === l0 + 1, [await dg(d), await p.chu("#oform-body")]); }
      // Lưu nhiều bước, không ai chen: số gốc (cả đơn giá) đi theo từng bước.
      const a = await themSp(), b = await themSp(), x = await themSp(), nhieu = async () => { const d = await don1([[a, 0.01, GIA0], [b, 5, 90000]]); await moDon(d); await p.fill('[data-oprice="0"]', "100040"); await p.fill('[data-oprice="1"]', "95000"); await p.fill('[data-oqty="1"]', "6"); await p.selectOption("#oedit-add", x); await p.click("[data-oadd]"); await p.waitForSelector('[data-oqty="2"]');
        await p.fill('[data-oqty="2"]', "0.02"); await p.fill('[data-oprice="2"]', "80000"); await p.fill("#oedit-discount", "10000"); return d; };
      let d = await nhieu(), l0 = ghiDon(); await p.luu(); ok("Thêm dòng, đổi giá hai dòng, chiết khấu, không ai chen: lưu một lần là xong, 4 bước", await dg(d) === "0.01 x 100040, 6 x 95000, 0.02 x 80000" && ghiDon() === l0 + 4 && await p.$eval("#oform", e => e.hidden), [await dg(d), ghiDon() - l0, await p.chu("#oform-body")]);
      // Máy khác đổi giá giữa hai bước của một lần lưu: bước sau bị từ chối, nói rõ phần nào đã lưu, không đè.
      d = await nhieu(); let buoc = 0; p.xen = async (t, pt) => { if (t === "order_lines" && pt === "PATCH" && ++buoc === 2) await ghi(`update public.order_lines set unit_price = 100080 where id = '${d.l[0]}'`); return null; }; await p.luu(); p.xen = null;
      ok("Máy khác đổi giá giữa hai bước (tiền không đổi): dừng, không ghi các bước sau", (await dg(d)).includes("0.01 x 100080") && (await dg(d)).includes("5 x 90000") && await so(`select discount_total from public.orders where id = '${d.id}'`) === 0 && !await p.$eval("#oform", e => e.hidden), [await dg(d), await p.chu("#oform-body")]);
    },
    // Mọi loại điều chỉnh: đổi loại, đổi dòng, đổi ô không mất khóa; xem rồi máy khác lại sửa thì vẫn chặn.
    KHOA: async p => {
      let d = await chung(); await moSua(p, d, A); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await thieu(d, 1, 0.5); await nen(p); const k = [await khoa(p)]; await chonDong(p, "new"); k.push(await khoa(p)); await p.selectOption("#oadj-fixsku", d.a); await p.fill(GIA, "90000"); k.push(await khoa(p));
      for (const l of ["short", "return", "wrong_item", "price_change", "entry_fix"]) { await p.click(`[data-okind="${l}"]`); await p.yen(); k.push(await khoa(p)); } ok("Dòng khác đổi: đổi dòng, sản phẩm, giá, loại không làm mất khóa", k.every(x => x), k); await nen(p); ok("Tải lại lần nữa: vẫn khóa", await khoa(p));
      await p.click('[data-okind="short"]'); await p.selectOption("#oadj-line", d.l[0]); await p.fill("#oadj-qty", "1"); await p.fill(LY, "Giả"); await p.daXem(); await thieu(d, 0, 1); const n = await soDc(d), l0 = gui(p).length; await p.luu(); ok("Đã xem rồi máy khác sửa tiếp: không ghi, hỏi lại", await soDc(d) === n && gui(p).length === l0 && await khoa(p), await bao(p));
      await p.daXem(); let m1 = true; p.xen = async (t, pt) => { if (t === "order_adjustments" && pt === "POST" && m1) { m1 = false; await thieu(d, 0, 1); } return null; }; await p.luu(); p.xen = null; ok("Sửa chen đúng lúc gửi: máy chủ từ chối", lenh(p).slice(-1)[0].kq.json.message === "HH86_DU_LIEU_DA_DOI" && await khoa(p), lenh(p).slice(-1)); await p.daXem(); await p.luu(); ok("… xem rồi lưu được", gui(p).length === l0 + 1);
      // Đơn bị đưa về chưa giao trong lúc mở tấm, tải lại nền.
      d = await lap([[5, 100000]]); await moSua(p, d); await p.fill(SL, "6"); await p.fill(LY, "Giả"); await ghi(`insert into public.delivery_reversals (order_id, kind, reason, status) values ('${d.id}', 'undo_delivery', 'Giả', 'approved')`); await nen(p); const l1 = lenh(p).length; await don(p); ok("Đơn đưa về chưa giao: tấm báo rõ, không gửi gì", lenh(p).length === l1 && await p.co("[data-fix-over]"), await p.chu("#oform-body")); await p.sach("Dua ve");
    },
  };
  // Ngẫu nhiên: máy hai ghi bất kỳ lúc nào, máy một gõ, đổi, tải lại, bấm Lưu. tai: mọi điều chỉnh của đơn ở lần app tải số gần nhất. thay: cái người dùng đã
  // xem (tai lúc mở tấm, hoặc lúc bấm "Đã xem số mới"). Điều phải giữ: lệnh nào tới máy chủ thì lúc đó đơn trong CSDL đúng bằng thay. HAT, SO_NGAU đổi được.
  CA.NGAU = async (p, w) => {
    let h = (Number(process.env.HAT) || 20261227) + w; const r = k => (h = (h * 1103515245 + 12345) % 2147483648, Math.floor(h / 65536) % k), sl = Number(process.env.SO_NGAU) || 12; let nhan = 0, giuLai = 0, sai = 0;
    for (let v = 0; v < sl; v++) {
      const d = await chung(), viec = [], dau = () => q(`select coalesce(string_agg(id || ':' || status, ',' order by id), '') from public.order_adjustments where order_line_id in ('${d.l.join("', '")}')`); let tai = await dau(), thay = "", coTai = false, gui1 = [];
      const mo1 = async () => { await p.bam(`[data-oadj="${d.id}"]`); thay = tai; };
      await p.ho(d); await mo1();
      p.xen = async (t, pt) => { if (t === "orders" && pt === "GET") coTai = true; if ((t === "order_adjustments" && pt === "POST") || t === "hh86_ghi_tra_hang") gui1.push(await dau()); return null; };
      const may = [() => thieu(d, r(2), 0.125), () => traMay2(d, 0, 0.25, "08:30", r(2) ? "pending" : "approved"), () => doiNguon(d, 0, 0.5, "xuong", KHO), () => suaKg(d, r(2), 0.5, r(2) ? "xuong" : KHO), () => them(d, 0, { kind: "price_change", goods_change: -5000 }), () => quenGhi(d, 1, d.a, 120000, 1, KHO)];
      for (let b = 0; b < 12; b++) {
        coTai = false; gui1 = [];
        if (await p.$eval("#oform", e => e.hidden)) await mo1();
        const k = r(9), thayLuc = thay, n0 = gui(p).length; viec.push(k);
        if (k < 2) await may[r(may.length)]().catch(e => viec.push("máy hai bị từ chối: " + (String(e.message).match(/HH86_\w+/) || [""])[0]));
        else if (k === 2) await nen(p);
        else if (k === 3) { await p.click(`[data-okind="${["short", "return", "entry_fix", "price_change"][r(4)]}"]`); await p.yen(); }
        else if (k < 6) { if (await p.co("[data-goc-seen]:not([disabled])")) { await p.daXem(); thay = tai; await p.yen(); } }
        else {
          for (const [s, x] of [["#oadj-qty", "0.5"], [SL, String(3 + r(4))], ["#oadj-amount", "1000"], [LY, "Giả"], ["#of-note", "Giả"]]) if (await p.co(s)) await p.fill(s, x);
          if (await p.co("#of-code")) await p.selectOption("#of-code", "other");
          await don(p); if (await hoi(p)) await traLoi(p, r(3) > 0);
          if (gui(p).length > n0) nhan++; else giuLai++;
          if (gui1.length > 1 || gui1.some(x => x !== thayLuc)) { sai++; ok(`Chuỗi ${v}: có lệnh gửi đi khi người dùng chưa xem đúng số đang có, hoặc gửi hai lần`, false, [viec, gui1, thayLuc]); }
        }
        if (coTai) tai = await dau();
      }
      p.xen = null;
    }
    ok(`Ngẫu nhiên ${sl} chuỗi: có lệnh được nhận, có lần bị giữ lại`, nhan > 0 && giuLai > 0, [nhan, giuLai]); await p.sach("Ngau nhien"); console.log(`  Ngẫu nhiên [${w}]: ${sl} chuỗi, ${nhan} lệnh được nhận, ${giuLai} lần bị giữ lại, ${sai} sai.`);
  };
  return CA;
};
