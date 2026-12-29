// Thử ô "Dán phiếu" ở màn Nhập đơn (chủ chốt 23/12/2026) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Đọc số: tiền, số lượng kiểu Việt Nam hiểu đúng hoặc hỏi lại, không lệch 10 hay 1.000 lần.
//   Khách, sản phẩm, đơn vị, ngày: không khớp chắc thì không điền, hiện đúng dòng. Chữ lạ luôn hiện ra.
//   Dán phiếu không gửi gì lên máy chủ; lưu ra lệnh gửi giống hệt gõ tay. Đơn đang nhập dở thì hỏi trước khi thay.
// Chạy: node scripts/thu_trinh_duyet_dan_phieu.cjs (Playwright có sẵn). Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const path = require("path"), { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8829);
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const vn = iso => iso.split("-").reverse().join("/"), MAI = M.ad(M.today, 2);
const chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText), so = (pg, s) => s === "#surcharge-rate" ? pg.$eval(s, e => e.value) : pg.inputValue(s);   // ô tỉ lệ đọc như app đọc: hiện "4,5" thì ra "4.5" (29/12/2026)
async function moNhap(browser, w, h, tuy = {}) {
  const gui = [], pg = await M.mo(browser, PORT, w, h, Object.assign({}, tuy, { nut: async (bang, pt, than, q) => { gui.push([bang, pt, than]); return tuy.nut ? tuy.nut(bang, pt, than, q) : null; } }));
  pg.gui = gui; await pg.click('.tab[data-screen="order"]'); await pg.waitForSelector("#product-buttons button"); await pg.waitForTimeout(300); gui.length = 0; return pg;
}
async function dan(pg, chuPhieu, thay = true) {
  await pg.click("#order-phieu"); await pg.fill("#phieu-text", chuPhieu); await pg.click("#phieu-fill");
  if (thay && await pg.isVisible("#phieu-yes")) await pg.click("#phieu-yes");
}
const dong = pg => pg.$$eval("#order-lines > .line", xs => xs.map(x => [x.querySelector(".line-head span").innerText, x.querySelector("[data-qty]").value, x.querySelector("[data-price]").value, (x.querySelector("[data-cost]") || { value: "" }).value]));
const dongPhieu = hang => `Khách: KH-0001\n${hang}`;

// Giá riêng để thấy rõ khi đổi khách: SP01 của KH-0001 giá 100.000, giá vốn riêng 60.000; của KH-0002 giá đã hứa 130.000 trùng giá nhóm, giá vốn 80.000.
const giaRieng = T => { T.product_costs.find(x => x.sku === "SP01").cost = 80000; T.group_prices.forEach(x => { if (x.sku === "SP01" && x.group_code === "NH") x.price = 130000; }); T.promises = [{ id: "h1", customer_id: "c1", sku: "SP01", kind: "price", promised_price: 100000, promised_on: "2026-12-01", status: "open", created_at: "2026-12-01T01:00:00Z" }, { id: "h2", customer_id: "c2", sku: "SP01", kind: "price", promised_price: 130000, promised_on: "2026-12-01", status: "open", created_at: "2026-12-01T01:00:00Z" }];
  const d = T.order_lines.find(x => x.order_id === "o0_0"); T.order_lines.forEach(x => { if (x.order_id.startsWith("o0_")) x.sku = x.sku === "SP01" ? "SP02" : x.sku; }); d.sku = "SP01"; Object.assign(T.order_line_costs.find(x => x.order_line_id === d.id), { sku: "SP01", unit_cost: 60000, source: "manual", kind: "manual" }); };
// Máy chủ giả trả đủ kết quả lưu đơn; von: giá vốn máy chủ tự điền.
const mayLuu = () => { let dongGui = []; const von = { SP01: 80000, SP03: 135000 }; return { von, nut: async (bang, pt, than, q) => { const x = than ? [].concat(typeof than === "string" ? JSON.parse(than) : than) : [];
  if (bang === "product_costs" && pt === "POST") return { status: 201, json: [{ id: 99 }] };
  if (bang === "orders" && pt !== "GET") return { status: pt === "POST" ? 201 : 200, json: { order_no: 999, grand_total: 100000 } };
  if (bang === "order_line_costs" && pt === "GET" && q.get("order_line_id")) return { status: 200, json: dongGui.map((r, i) => ({ id: i + 1, order_line_id: r.id, unit_cost: von[r.sku], note: null })) };
  if (pt === "POST" && ["order_lines", "order_line_costs"].includes(bang)) { if (bang === "order_lines") dongGui = x; return { status: 201, json: x.map((r, i) => ({ id: r.id || i + 9 })) }; } return null; } }; };
const sach = gui => gui.filter(x => x[1] !== "GET").map(x => JSON.stringify(x).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "ID").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "GIO"));
const doiKhach = async (pg, id) => { await pg.click("#pick-customer"); await pg.click(`[data-pick="${id}"]`); await pg.waitForTimeout(80); };

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch(), viec = [];
  const thu = (ten, f) => viec.push([ten, f]);
  for (const [w, h] of [[1440, 900], [390, 844]]) thu(`Phiếu đủ mục ${w}`, async () => {
    const pg = await moNhap(browser, w, h, { sau: null }), khach = pg.T.customers[0];
    await dan(pg, `**PHIẾU ĐƠN HH86**\n\n- Khách: ${khach.code}\n- SĐT: ${khach.phone}\n- Hàng: Chả mực mẫu loại 1 | 10 kg | giá 390.000đ/kg | vốn 301k\n- Hàng: chả cá mẫu | 1,5 kg\n- Giao: ${vn(MAI)}\n- Nơi giao: Kho mẫu số 9\n- Cước: HH86 chịu 50k\n- Chiết khấu: 20.000\n- Thu thêm: 2,5%\n- Ghi chú: Gọi trước\n- Hạn trả: ${vn(M.ad(MAI, 14))}\n- Tổng tiền: 4.253.750`);
    ok(`${w}: đóng ô dán, chọn đúng khách`, !await pg.isVisible("#phieu") && (await chu(pg, "#order-customer")).includes(khach.name));
    const d = await dong(pg); ok(`${w}: hai dòng hàng đúng số, dòng không ghi giá theo app`, JSON.stringify(d) === JSON.stringify([["Chả mực mẫu loại 1", "10", "390000", "301000"], ["Chả cá mẫu", "1.5", "180000", "135000"]]), d);
    ok(`${w}: giao, nơi giao, cước, chiết khấu, thu thêm`, await so(pg, "#delivery-date") === MAI && !await pg.isChecked("#delivered-now") && await so(pg, "#delivery-place") === "Kho mẫu số 9" && await so(pg, "#shipping-payer") === "shop"
      && await so(pg, "#shipping-cost") === "50.000" && await so(pg, "#order-discount") === "20.000" && await so(pg, "#surcharge-rate") === "2.5" && !await pg.isChecked("#paid-now"));
    const k = await chu(pg, "#phieu-result"); ok(`${w}: hạn trả, tổng khớp; ghi chú hiện ra và nói rõ không lưu; không có chỗ chưa điền`, /Khớp với phiếu: Hạn trả .*Tổng tiền 4\.253\.750/.test(k) && /không lưu\): Gọi trước/.test(k) && !/Chưa điền|app đang tính/.test(k) && !await pg.isVisible("#phieu-left"), k);
    ok(`${w}: dán phiếu không gửi gì lên máy chủ`, !pg.gui.length, pg.gui.map(x => x.slice(0, 2)));
    const tran = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`${w}: không tràn ngang`, tran <= 0, tran);
    await pg.click('#phieu-result [data-ph="hide"]'); ok(`${w}: ẩn được khối kết quả`, !await pg.isVisible("#phieu-result")); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  thu("Đọc số", async () => {
    const pg = await moNhap(browser, 1440, 900);
    // [chữ giá trong phiếu, số phải ra] ; null: phải hỏi lại, không điền dòng đó.
    const GIA = [["giá 380.000", 380000], ["giá 380000", 380000], ["giá 380k", 380000], ["giá 380 K", 380000], ["giá 380 nghìn", 380000], ["giá 380 ngàn/kg", 380000], ["giá 380.000 đồng", 380000], ["giá 380 000", 380000], ["giá bán: 1.250.000đ", 1250000], ["giá 1,5tr", 1500000], ["giá 1.5 triệu", 1500000],
      ["giá 1,25 tr", 1250000], ["giá 380,5k", 380500], ["giá 2 triệu", 2000000], ["giá 0", 0], ["giá 380", null], ["giá 380,000", null], ["giá 1.250k", null], ["giá 1,250tr", null], ["giá 380.00", null], ["giá 38.0000", null], ["giá 0.380", null], ["giá 380.000k", null], ["giá 380000k", null], ["giá 380-400k", null], ["giá -380.000", null],
      ["giá 1tr2", null], ["giá 380k/thùng", null], ["giá 380k/miếng", null], ["giá 1.250.00", null], ["giá 380.000,00", null], ["giá 380 USD", null], ["giá khoảng 380k", null], ["giá", null], ["380.000", null], ["giá 380k | giá 390k", null]];
    for (const [g, v] of GIA) { await dan(pg, dongPhieu(`Hàng: SP02 | 2 kg\nHàng: SP01 | 1 kg | ${g}`)); const d = await dong(pg), k = await chu(pg, "#phieu-result");
      if (v === null) ok(`"${g}": hỏi lại, không điền dòng, hiện nguyên dòng`, d.length === 1 && k.includes(`SP01 | 1 kg | ${g}`) && /Phiếu còn 1 chỗ/.test(await chu(pg, "#phieu-left")), [d, k]); else ok(`"${g}" ra ${v}`, d.length === 2 && d[1][2] === String(v), d); }
    const SL = [["10 kg", 10], ["10kg", 10], ["1,5 kg", 1.5], ["1.5 kg", 1.5], ["2,25 ký", 2.25], ["0,5 kg", 0.5], ["0.125 kg", 0.125], ["SL 3 kg", 3], ["số lượng: 3 kg", 3], ["1500 kg", 1500], ["1.500 kg", null], ["1,500 kg", null], ["12,250 kg", null], ["10", null], ["10 thùng", null], ["500 g", null], ["5 lạng", null], ["10 miếng", null], ["0 kg", null], ["-2 kg", null],
      ["1 kg 5", null], ["1kg5", null], ["2-3 kg", null], ["1.2.3 kg", null], ["mười kg", null], ["10 kg | 5 kg", null], ["", null]];
    for (const [g, v] of SL) { await dan(pg, dongPhieu(`Hàng: SP02 | 2 kg\nHàng: SP01 | ${g}`)); const d = await dong(pg), k = await chu(pg, "#phieu-result");
      if (v === null) ok(`số lượng "${g}": hỏi lại, không điền dòng`, d.length === 1 && k.includes("SP01"), [d, k]); else ok(`số lượng "${g}" ra ${v}`, d.length === 2 && Number(d[1][1]) === v, d); }
    ok("Đọc số: không gửi gì, không lỗi trang", !pg.gui.length && !pg.loi.length, pg.loi); await pg.close();
  });
  thu("Hàng theo miếng", async () => {
    const pg = await moNhap(browser, 1440, 900, { truoc: T => { T.products[2].base_unit = "piece"; T.products[3].is_active = false; T.products[4].slip_name = "Tôm phiếu"; T.products[5].name = "Cha ca mau"; } });
    for (const [g, v] of [["5 miếng", 5], ["2,5 miếng", null], ["1.000 miếng", null], ["5 kg", null]]) { await dan(pg, dongPhieu(`Hàng: SP01 | 1 kg\nHàng: SP03 | ${g}`)); const d = await dong(pg); ok(`miếng "${g}"`, v === null ? d.length === 1 : d.length === 2 && Number(d[1][1]) === v, d); }
    for (const [ten, ra] of [["Tôm phiếu", "Tôm nõn mẫu"], ["SP05 - Tôm nõn mẫu", "Tôm nõn mẫu"], ["TÔM NÕN MẪU", "Tôm nõn mẫu"], ["tom non mau", "Tôm nõn mẫu"], ["Tôm nón mẫu", null], ["Mực ống mẫu", null], ["cha ca mau", null], ["Chả cá mẫu", "Chả cá mẫu"], ["Chả mực", null], ["SP99", null]]) {
      await dan(pg, dongPhieu(`Hàng: SP01 | 1 kg\nHàng: ${ten} | ${ra === "Chả cá mẫu" ? "1 miếng" : "1 kg"}`)); const d = await dong(pg); ok(`sản phẩm "${ten}"${ra ? " khớp" : ": không đoán"}`, ra ? d.length === 2 && d[1][0] === ra : d.length === 1 && (await chu(pg, "#phieu-result")).includes(ten), d); }
    await dan(pg, dongPhieu("Hàng: SP01 | 1 kg\nHàng: SP01 | 2 kg | giá 100k")); const d = await dong(pg); ok("cùng sản phẩm hai dòng: không tự cộng, báo dòng sau", d.length === 1 && d[0][1] === "1" && (await chu(pg, "#phieu-result")).includes("SP01 | 2 kg"), d); await pg.close();
  });
  thu("Khách", async () => {
    const pg = await moNhap(browser, 1440, 900, { truoc: T => { T.customers[3].name = T.customers[2].name; T.customers[4].phone = null; T.customers[6].name = "Quán Cà Mẫu"; T.customers[7].name = "Quán Cá Mẫu"; } }), T = pg.T.customers;
    const CA = [["Khách: KH-0001", 0], ["Khách: kh0001", 0], ["Khách: " + T[0].name, 0], ["Khách: " + T[0].name.toUpperCase(), 0], [`Khách: KH-0001 | ${T[0].name} | ${T[0].phone}`, 0], ["SĐT: " + T[1].phone, 1], ["SĐT: +84 " + T[1].phone.slice(1), 1], [`Khách: ${T[2].name}\nSĐT: ${T[2].phone}`, 2], [`Khách: ${T[4].name}\nSĐT: 0911111111`, 4], ["Khách: Quán Cà Mẫu", 6],
      ["Khách: " + T[2].name, null], [`Khách: KH-0001\nSĐT: ${T[1].phone}`, null], [`Khách: KH-0001 | ${T[1].name}`, null], ["Khách: KH-9999", null], ["Khách: Không có ai tên này", null], ["Khách: quan ca mau", null], ["Khách: Quán Ca Mẫu", null], ["SĐT: 0900", null], ["Ghi chú: thiếu khách", null], ["Khách: KH-1", null]];
    for (const [c, i] of CA) { await dan(pg, c + "\nHàng: SP01 | 1 kg | giá 111k"); const k = await chu(pg, "#order-customer"), r = await chu(pg, "#phieu-result");
      ok(`${JSON.stringify(c)}: ${i === null ? "để trống, cho chọn" : "đúng một khách"}`, i === null ? /Chọn khách/i.test(k) && /[Bb]ấm chọn khách/.test(r) && await pg.isDisabled("#save-order") : k.includes(T[i].code), [k, r]); }
    // Chọn khách sau khi dán: số trong phiếu còn nguyên, chỗ không ghi thì theo khách.
    await dan(pg, "Khách: Lạ hoắc\nHàng: SP01 | 1 kg | giá 111k | vốn 99k\nHàng: SP03 | 1 kg\nNơi giao: Chỗ trong phiếu\nThu thêm: 1%"); await pg.click('#phieu-result [data-ph="pick"]'); await pg.click('[data-pick="c1"]');
    const d = await dong(pg); ok("chọn khách sau khi dán: giá, giá vốn, nơi giao, thu thêm của phiếu còn nguyên; dòng không ghi giá theo khách", d[0][2] === "111000" && d[0][3] === "99000" && d[1][2] === "180000" && await so(pg, "#delivery-place") === "Chỗ trong phiếu" && await so(pg, "#surcharge-rate") === "1", d);
    ok("… chỗ thiếu khách tự hết", !/chọn khách/i.test(await chu(pg, "#phieu-result")) && !await pg.isVisible("#phieu-left")); ok("Khách: không gửi gì, không lỗi trang", !pg.gui.length && !pg.loi.length, pg.loi); await pg.close();
  });
  thu("Mục khác, chữ lạ", async () => {
    const pg = await moNhap(browser, 390, 844), P = x => dongPhieu("Hàng: SP01 | 10 kg\n" + x), kq = () => chu(pg, "#phieu-result");
    for (const x of ["Giao: ngày mai", "Giao: 26/12", "Giao: 31/02/2027", "Giao: 26/12/26", "Giao: chiều nay", "Giao: ngày", "Cước: ai đó", "Cước: khách chịu 50k", "Cước: HH86 chịu 50", "Chiết khấu: 5%", "Chiết khấu: 20", "Thu thêm: 4,5", "Thu thêm: 100.000", "Thu thêm: 150%", "Thu thêm: 4,555%", "Hạn trả: cuối tháng", "Tổng tiền: 4,000,000", "Trả ngay: 500.000", "Đã thu: 1tr", "Chi phí: Đá 20.000", "nhớ giao sớm giúp", "Giảm: 10k", "Chiết khấu: 10k\nChiết khấu: 20k"]) {
      await dan(pg, P(x)); const k = await kq(); ok(`"${x.replace("\n", " / ")}": hiện nguyên dòng, không điền`, x.split("\n").every(y => k.includes(y)) && /Chưa điền 1 chỗ/.test(k) && (await so(pg, "#order-discount")) === "" && await so(pg, "#surcharge-rate") === "4.5" && await so(pg, "#shipping-cost").catch(() => "") === "" && await pg.isChecked("#delivered-now") && !await pg.isChecked("#paid-now"), k); }
    for (const [x, f] of [["Giao: ngay", async () => await pg.isChecked("#delivered-now")], ["Ngày giao: " + vn(M.today), async () => !await pg.isChecked("#delivered-now") && await so(pg, "#delivery-date") === M.today], ["Giao: ngày " + vn(MAI), async () => await so(pg, "#delivery-date") === MAI], ["Giao: " + MAI, async () => await so(pg, "#delivery-date") === MAI],
      ["Giao: " + vn(M.ad(M.today, -3)), async () => /đã qua/.test(await kq())], ["Cước: khách chịu", async () => await so(pg, "#shipping-payer") === "customer"], ["Cước: HH86 chịu | 1,2tr", async () => await so(pg, "#shipping-cost") === "1.200.000"], ["Thu thêm: không", async () => await so(pg, "#surcharge-rate") === "0"], ["Thu thêm: 0%", async () => await so(pg, "#surcharge-rate") === "0"], ["Chiết khấu: không", async () => await so(pg, "#order-discount") === ""], ["Ghi chú:", async () => true]]) {
      await dan(pg, P(x)); ok(`"${x}": điền đúng`, await f() && !/Chưa điền/.test(await kq()), await kq()); }
    await dan(pg, P("Hạn trả: 01/01/2030\nTổng tiền: 1.000")); let k = await kq(); ok("hạn trả, tổng khác số app tính: báo cả hai số", /Hạn trả trong phiếu là 01\/01\/2030, app đang tính \d\d\//.test(k) && /Tổng tiền trong phiếu là 1\.000.*app đang tính 3\.971\.000/.test(k) && /còn 2 chỗ/.test(await chu(pg, "#phieu-left")), k);
    await dan(pg, P("")); ok("mục không ghi: nêu các mục theo mặc định", /Phiếu không ghi, app để theo mặc định: ngày giao \(đã giao hôm nay\), nơi giao, cước, chiết khấu, thu thêm/.test(await kq()), await kq());
    await pg.close();
  });
  for (const [w, h] of [[1440, 900], [390, 844]]) thu(`Đơn đang nhập ${w}`, async () => {
    const pg = await moNhap(browser, w, h); await pg.click('[data-sku="SP06"]'); await pg.click("#order-phieu"); 
    for (const [x, r] of [["", /Chưa có chữ/], ["Khách: KH-0002", /Không thấy dòng/], ["xin chào", /Không thấy dòng/], ["Khách: KH-0002\nHàng: SP99 | 1 kg", /Không điền được dòng hàng nào[\s\S]*SP99/], ["Khách: KH-0002\nHàng: SP01 | 1 kg\nKhách: KH-0003\nHàng: SP02 | 1 kg", /nhiều phiếu/], ["Khách: KH-0002\nHàng: SP01 | <img src=x onerror=alert(1)>", /<img src=x/]]) {
      await pg.fill("#phieu-text", x); await pg.click("#phieu-fill"); ok(`${w}: phiếu không dùng được ${JSON.stringify(x.slice(0, 40))}: báo tại ô, đơn đang nhập còn nguyên`, r.test(await chu(pg, "#phieu-error")) && await pg.isVisible("#phieu") && (await pg.$$("#phieu-error img")).length === 0 && (await dong(pg))[0][0] === "Nem hải sản mẫu", await chu(pg, "#phieu-error")); }
    await pg.fill("#phieu-text", "Khách: KH-0002\nHàng: SP01 | 1 kg"); await pg.click("#phieu-fill"); ok(`${w}: đang nhập dở thì hỏi, chưa thay`, /Đang có đơn nhập dở/.test(await chu(pg, "#phieu-ask")) && (await dong(pg))[0][0] === "Nem hải sản mẫu");
    await pg.click("#phieu-no"); ok(`${w}: giữ đơn đang nhập`, !await pg.isVisible("#phieu") && (await dong(pg))[0][0] === "Nem hải sản mẫu"); await pg.click("#order-phieu"); ok(`${w}: mở lại thì chữ đã dán còn nguyên`, /KH-0002/.test(await so(pg, "#phieu-text")));
    await pg.click("#phieu-fill"); await pg.click("#phieu-yes"); const d = await dong(pg); ok(`${w}: đồng ý thì thay cả đơn`, d.length === 1 && d[0][0] === "Chả mực mẫu loại 1", d); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });
  thu("Lưu như gõ tay", async () => {   // cùng một đơn: gõ tay và dán phiếu phải gửi cùng những lệnh, cùng nội dung
    const sach = gui => gui.filter(x => x[1] !== "GET").map(x => JSON.stringify(x).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "ID").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "GIO")), ra = [];
    for (const cach of ["tay", "phiếu"]) { let dongGui = []; const pg = await moNhap(browser, 1440, 900, { nut: async (bang, pt, than, q) => { const x = than ? [].concat(typeof than === "string" ? JSON.parse(than) : than) : [];
      if (bang === "orders" && pt !== "GET") return { status: pt === "POST" ? 201 : 200, json: { order_no: 999, grand_total: 4128250 } };
      if (bang === "order_line_costs" && pt === "GET" && q.get("order_line_id")) return { status: 200, json: dongGui.map((r, i) => ({ id: i + 1, order_line_id: r.id, unit_cost: r.sku === "SP01" ? 300000 : 135000, note: null })) };
      if (pt === "POST" && ["order_lines", "order_line_costs"].includes(bang)) { if (bang === "order_lines") dongGui = x; return { status: 201, json: x.map((r, i) => ({ id: r.id || i + 9 })) }; } return null; } });
      if (cach === "tay") { await pg.click("#pick-customer"); await pg.click('[data-pick="c1"]'); await pg.click('[data-sku="SP01"]'); await pg.click('[data-sku="SP03"]'); await pg.fill('[data-qty="0"]', "10"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(50); await pg.fill('[data-price="0"]', "390000"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(50);
        await pg.click('[data-ctoggle="0"]'); await pg.fill('[data-cost="0"]', "301000"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(50); await pg.fill('[data-qty="1"]', "1.5"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(50); await pg.fill("#delivery-place", "Kho 9"); await pg.selectOption("#shipping-payer", "shop"); await pg.fill("#shipping-cost", "50000"); await pg.fill("#order-discount", "20000"); await pg.fill("#surcharge-rate", "2.5"); }
      else await dan(pg, "Khách: KH-0001\nHàng: SP01 | 10 kg | giá 390k | vốn 301k\nHàng: SP03 | 1,5 kg | giá 180k\nGiao: ngay\nNơi giao: Kho 9\nCước: HH86 chịu 50k\nChiết khấu: 20k\nThu thêm: 2,5%");
      ok(`${cach}: trước khi bấm Lưu chưa gửi gì`, !pg.gui.length); await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); if (cach === "phiếu") { await pg.click("#saved [data-again]"); ok("lưu xong, nhập đơn mới: khối phiếu hết, ô dán trống, không hỏi thay đơn", !await pg.isVisible("#phieu-result") && !await pg.isVisible("#phieu-left")); await pg.click("#order-phieu"); ok("… ô dán trống", await so(pg, "#phieu-text") === ""); await pg.fill("#phieu-text", "Khách: KH-0001\nHàng: SP01 | 1 kg"); await pg.click("#phieu-fill"); ok("… đơn mới còn trống thì điền luôn, không hỏi", !await pg.isVisible("#phieu") && (await dong(pg)).length === 1); } ra.push(sach(pg.gui)); await pg.close(); }
    ok("Lưu từ phiếu gửi đúng như gõ tay (đơn, dòng hàng, giá vốn, xác nhận)", ra[0].length > 3 && /301000/.test(ra[0].join()) && JSON.stringify(ra[0]) === JSON.stringify(ra[1]), ra);
  });
  thu("Lời báo đơn trước, đơn sau", async () => {   // đơn trước chưa rõ đã ghi hay chưa: dán phiếu mới thì lời báo đó lên thanh
    const pg = await moNhap(browser, 1440, 900, { nut: async (bang, pt) => bang === "orders" && pt === "POST" ? { status: 504 } : null }); await dan(pg, dongPhieu("Hàng: SP01 | 1 kg")); await pg.click("#save-order"); await pg.waitForTimeout(1200);
    ok("đơn chưa rõ: khóa nút Lưu, báo tại màn", await pg.isDisabled("#save-order") && await chu(pg, "#save-error") !== "" && !/Khách/.test(await chu(pg, "#late").catch(() => ""))); await pg.click("#order-phieu"); await pg.fill("#phieu-text", "Khách: KH-0002\nHàng: SP02 | 1 kg"); await pg.click("#phieu-fill"); ok("… vẫn hỏi trước khi thay", await pg.isVisible("#phieu-ask")); await pg.click("#phieu-yes");
    ok("… lời chưa rõ của đơn trước lên thanh, nêu đúng khách, đơn mới lưu được", (await chu(pg, "#late")).includes(pg.T.customers[0].name) && /Lần lưu đơn trước/.test(await chu(pg, "#save-error")) && await pg.isEnabled("#save-order"), await chu(pg, "#late")); await pg.close();
  });
  thu("Ô tiền đang gõ sai", async () => {   // ô của đơn cũ có chữ không ra số: phiếu thay vào thì ô nhận số của phiếu, không còn chữ sai
    const pg = await moNhap(browser, 1440, 900); await pg.click('[data-sku="SP06"]'); await pg.fill("#order-discount", "200,000"); await pg.selectOption("#shipping-payer", "shop"); await pg.fill("#shipping-cost", "5,5"); await pg.fill("#exp-amount", "7000"); await pg.fill("#exp-note", "gõ dở");
    await dan(pg, dongPhieu("Hàng: SP01 | 1 kg\nCước: HH86 chịu 40k")); const x = [await so(pg, "#order-discount"), await so(pg, "#shipping-cost"), await so(pg, "#exp-amount"), await so(pg, "#exp-note"), await pg.locator("#screen-order [aria-invalid]").count()]; ok("chữ sai, chi phí gõ dở của đơn cũ không sang đơn mới", JSON.stringify(x) === '["","40.000","","",0]', x);
    await pg.click("#save-order"); await pg.waitForTimeout(300); ok("… bấm Lưu thì gửi đơn, không bị ô cũ chặn", pg.gui.some(y => y[0] === "orders" && y[1] === "POST" && JSON.stringify(y[2]).includes("40000")), await chu(pg, "#save-error")); await pg.close();
  });
  thu("Ví dụ trong tài liệu", async () => {   // docs/mau-phieu.md và mẫu hiện trong app phải dán được đúng như tài liệu nói
    const vd = require("fs").readFileSync(path.join(__dirname, "..", "docs", "mau-phieu.md"), "utf8").match(/```\n[\s\S]*?```/g).map(x => x.slice(4, -3)), pg = await moNhap(browser, 390, 844), ra = [];
    for (const x of vd) { await dan(pg, x); ra.push([(await dong(pg)).length, await chu(pg, "#phieu-result")]); }
    ok("ba ví dụ: 1 điền đủ, 2 khớp hạn trả và tổng, 3 hỏi lại đúng ba dòng", vd.length === 3 && ra[0][0] === 1 && !/Chưa điền|app đang tính/.test(ra[0][1]) && ra[1][0] === 2 && /Khớp với phiếu: Hạn trả 19\/01\/2027, Tổng tiền 4\.253\.750/.test(ra[1][1]) && !/Chưa điền/.test(ra[1][1]) && ra[2][0] === 1 && /Chưa điền 3 chỗ/.test(ra[2][1]) && /nhớ giao sớm/.test(ra[2][1]), ra);
    await dan(pg, await pg.$eval("#phieu-sample", e => e.textContent)); ok("mẫu trong app dán được, đọc hết, tổng khớp", (await dong(pg)).length === 2 && !/Chưa điền/.test(await chu(pg, "#phieu-result")) && /Tổng tiền 4\.232\.250/.test(await chu(pg, "#phieu-result")), await chu(pg, "#phieu-result")); await pg.close();
  });
  thu("Vai kế toán", async () => {
    const pg = await moNhap(browser, 1440, 900, { role: "accountant" }); await dan(pg, dongPhieu("Hàng: SP01 | 1 kg | vốn 100k\nChiết khấu: 10k")); const k = await chu(pg, "#phieu-result"); ok("kế toán: giá vốn, chiết khấu không điền, nói rõ", /Chỉ chủ điền được giá vốn/.test(k) && /không có ô chiết khấu/.test(k) && (await dong(pg)).length === 1, k); await pg.close();
  });
  thu("L1 giá đi theo chính dòng", async () => {   // Codex 5c95a8b..438455e lỗi 1: xóa dòng rồi thêm lại bằng tay là dòng mới, không dính số của phiếu
    const pg = await moNhap(browser, 1440, 900, { truoc: giaRieng }), them = async sku => { await pg.click(`[data-sku="${sku}"]`); await pg.waitForTimeout(50); };
    await dan(pg, "Khách: KH-0001\nHàng: SP01 | 1 kg | giá 100k | vốn 60k"); await pg.click('[data-remove="0"]'); await them("SP01"); await doiKhach(pg, "c2"); let d = await dong(pg); ok("L1: xóa dòng, thêm lại bằng tay, đổi khách: giá và giá vốn theo khách mới", d[0][2] === "130000" && d[0][3] === "80000", d);
    await dan(pg, "Khách: KH-0001\nHàng: SP01 | 1 kg | giá 111k"); await doiKhach(pg, "c2"); d = await dong(pg); ok("L1: dòng của phiếu còn nguyên thì vẫn giữ giá phiếu khi đổi khách", d[0][2] === "111000", d);
    await pg.fill('[data-price="0"]', "125000"); await pg.keyboard.press("Tab"); await pg.waitForTimeout(50); await doiKhach(pg, "c1"); d = await dong(pg); ok("L1: chủ đã sửa tay ô giá thì giữ số chủ sửa, không quay về giá phiếu", d[0][2] === "125000", d);
    await dan(pg, "Khách: KH-0001\nHàng: SP01 | 1 kg\nNơi giao: Kho phiếu\nThu thêm: 1%"); await pg.fill("#delivery-place", "Chủ gõ"); await pg.fill("#delivery-place", "Kho phiếu"); await pg.fill("#surcharge-rate", "2"); await doiKhach(pg, "c2"); ok("L1: chủ đã sửa tay nơi giao, thu thêm thì đổi khách như đơn thường", await so(pg, "#delivery-place") === "Địa chỉ mẫu số 2" && await so(pg, "#surcharge-rate") === "4.5", [await so(pg, "#delivery-place"), await so(pg, "#surcharge-rate")]); await pg.close();
  });
  // Lỗi 7 và bài thử chung: cùng nội dung, phiếu có sẵn khách hay chọn khách sau khi dán thì lệnh lưu giống hệt nhau.
  const luuPhieu = async (khach, sau, than) => { const pg = await moNhap(browser, 1440, 900, Object.assign({ truoc: giaRieng }, mayLuu())); await dan(pg, (sau ? "" : `Khách: ${khach[1]}\n`) + than); if (sau) await doiKhach(pg, khach[0]); await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); const r = sach(pg.gui); await pg.close(); return r; };
  const HAI = [["giá trùng giá đã hứa", ["c2", "KH-0002"], "Hàng: SP01 | 10 kg | giá 130k", /"price_source":"promised"/], ["giá trùng giá nhóm", ["c3", "KH-0003"], "Hàng: SP01 | 10 kg | giá 380k", /"price_source":"group"/], ["giá khác", ["c2", "KH-0002"], "Hàng: SP01 | 10 kg | giá 131k", /"price_source":"manual"/], ["không ghi giá", ["c1", "KH-0001"], "Hàng: SP01 | 1 kg\nHàng: SP03 | 2 kg", null],
    ["giá vốn trùng số app", ["c2", "KH-0002"], "Hàng: SP01 | 10 kg | giá 130k | vốn 80k", null], ["giá vốn trùng giá vốn riêng", ["c1", "KH-0001"], "Hàng: SP01 | 1 kg | vốn 60k", null], ["giá vốn khác", ["c1", "KH-0001"], "Hàng: SP01 | 1 kg | vốn 61k", /"unit_cost":61000/], ["đủ mục", ["c1", "KH-0001"], "Hàng: SP01 | 1,5 kg | giá 100k | vốn 60k\nHàng: SP03 | 2 kg\nGiao: ngay\nNơi giao: Kho 9\nCước: HH86 chịu 50k\nChiết khấu: 10k\nThu thêm: 3%", null]];
  for (const [ten, khach, than, mau] of HAI) thu("L7 hai đường " + ten, async () => { const [a, b] = await Promise.all([luuPhieu(khach, false, than), luuPhieu(khach, true, than)]); ok(`L7 ${ten}: khách có sẵn hay chọn sau, lệnh lưu giống hệt`, a.length >= 2 && JSON.stringify(a) === JSON.stringify(b) && (!mau || mau.test(a.join())), [a, b]); });
  thu("L2 giá vốn trong phiếu", async () => {   // lỗi 2: giá vốn ghi trong phiếu, trùng số app đang có, rồi số nền đổi
    for (const sau of [false, true]) { const may = mayLuu(), pg = await moNhap(browser, 1440, 900, Object.assign({ truoc: giaRieng }, may)); await dan(pg, (sau ? "" : "Khách: KH-0002\n") + "Hàng: SP01 | 10 kg | giá 130k | vốn 80k"); if (sau) await doiKhach(pg, "c2");
      await pg.click('.tab[data-screen="report"]'); await pg.click('[data-go="settings"]'); await pg.fill('[data-scost="SP01"]', "90000"); pg.T.product_costs.push({ id: 99, sku: "SP01", cost: 90000, effective_from: "2026-01-02" }); may.von.SP01 = 90000; await pg.click('[data-sset="costs"]'); await pg.waitForTimeout(500); await pg.click('.tab[data-screen="order"]'); const d = await dong(pg);
      ok(`L2 khách ${sau ? "chọn sau" : "có sẵn"}: giá vốn sản phẩm đổi thành 90.000 thì đơn vẫn giữ 80.000 của phiếu`, d[0][3] === "80000", d); pg.gui.length = 0; await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); ok(`L2 khách ${sau ? "chọn sau" : "có sẵn"}: lưu ghi giá vốn 80.000`, sach(pg.gui).some(x => /order_line_costs/.test(x) && /"unit_cost":80000/.test(x)), sach(pg.gui)); await pg.close(); }
    const pg = await moNhap(browser, 1440, 900, Object.assign({ truoc: giaRieng }, mayLuu())); await dan(pg, "Khách: KH-0002\nHàng: SP01 | 10 kg | vốn 80k"); await pg.click("#save-order"); await pg.waitForSelector("#saved:not([hidden])"); ok("L2: bằng số máy chủ vừa điền thì không ghi thêm dòng giá vốn riêng", !sach(pg.gui).some(x => /order_line_costs/.test(x)), sach(pg.gui)); await pg.close();
  });
  thu("L3 khách mâu thuẫn", async () => {   // lỗi 3
    const pg = await moNhap(browser, 1440, 900, { truoc: T => { T.customers[0].phone = null; T.customers[1].phone = "0900000011"; T.customers[2].name = "0900000012"; T.customers[2].phone = "0988000001"; T.customers[3].phone = "0900000012"; T.customers[4].name = "Khách Trùng"; T.customers[5].name = "Khách Trùng"; T.customers[6].phone = "0900 000 077 / 0900000078"; } }), T = pg.T.customers;
    const CA = [["Khách: KH-0001\nSĐT: 0900000011", null, /của các khách khác nhau/], ["Khách: 0900000012", null, /Có 2 khách khớp/], ["SĐT: 0900000012", null, /Có 2 khách khớp/], ["Khách: 0900 000 012", null, /Có 2 khách khớp/], ["Khách: 0900000012 | KH-0003", 2], ["Khách: Khách Trùng", null, /Có 2 khách khớp/], [`Khách: Khách Trùng\nSĐT: ${T[5].phone}`, 5],
      ["Khách: KH-0001\nSĐT: 0977777777", 0], ["Khách: KH-0002\nSĐT: 0977777777", null, /khác số ở hồ sơ/], ["SĐT: 0977777777", null, /Không có khách nào/], ["Khách: KH-0001 | KH-0002", null, /của các khách khác nhau/], ["Khách: KH-0007\nSĐT: 0900000078", 6], ["Khách: KH-0001\nSĐT: 0900000078", null, /của các khách khác nhau/], ["Khách: Khách lạ\nSĐT: 0900000011", null, /Không có khách nào/]];
    for (const [c, i, m] of CA) { await dan(pg, c + "\nHàng: SP01 | 10 kg"); const k = await chu(pg, "#order-customer"), r = await chu(pg, "#phieu-result"); ok(`L3 ${JSON.stringify(c)}: ${i === null ? "không tự chọn, báo rõ" : "đúng một khách"}`, i === null ? /Chọn khách/i.test(k) && m.test(r) && await pg.isDisabled("#save-order") : k.includes(T[i].code), [k, r]); } await pg.close();
  });
  thu("L4 hai phiếu dán liền", async () => {   // lỗi 4
    const pg = await moNhap(browser, 1440, 900), H = "PHIẾU ĐƠN HH86\n", A = "Khách: KH-0001\nHàng: SP01 | 1 kg | giá 100k", dung = async (ten, x) => { await dan(pg, x); ok(`L4 ${ten}: dừng, không điền gì`, await pg.isVisible("#phieu") && /hai phiếu|nhiều phiếu/.test(await chu(pg, "#phieu-error")) && (await dong(pg)).length === 0, await chu(pg, "#phieu-error")); await pg.click("[data-ph-close]"); };
    await dung("hàng đứng trước tiêu đề", "Hàng: SP02 | 2 kg | giá 50k\n\n" + H + A); await dung("ghi chú đứng trước tiêu đề", "Ghi chú: gọi trước\n" + H + A); await dung("tổng tiền trống đứng trước tiêu đề", "Tổng tiền:\n" + H + A); await dung("hai tiêu đề, một dòng khách", H + A + "\n" + H + "Hàng: SP02 | 1 kg"); await dung("tiêu đề thứ hai có thêm chữ", H + A + "\nPHIẾU ĐƠN HH86 - số 2\nHàng: SP02 | 1 kg");
    await dung("không tiêu đề, khách nằm giữa hai dòng hàng", "Hàng: SP02 | 2 kg | giá 50k\n\n" + A); await dung("có tiêu đề đầu, khách nằm giữa hai dòng hàng", H + "Hàng: SP02 | 2 kg\n" + A); await dung("chỉ số điện thoại nằm giữa hai dòng hàng", "Hàng: SP02 | 2 kg\nSĐT: 0900000010\nHàng: SP01 | 1 kg");
    await dan(pg, "Phiếu của anh đây:\n" + H + A); ok("L4: lời chào trước tiêu đề không phải mục: vẫn điền, hiện dòng đó", (await dong(pg)).length === 1 && /Phiếu của anh đây/.test(await chu(pg, "#phieu-result")));
    await dan(pg, H + "Hàng: SP02 | 2 kg\nHàng: SP01 | 1 kg\nKhách: KH-0002\nSĐT: 0900000011"); ok("L4: một phiếu ghi khách ở cuối vẫn điền được", (await dong(pg)).length === 2 && /KH-0002/.test(await chu(pg, "#order-customer"))); await pg.close();
  });
  thu("L5 sau 504", async () => {   // lỗi 5: mất phản hồi ở bước xác nhận giao, và ở bước tạo đơn
    for (const [w, h] of [[1440, 900], [390, 844]]) for (const buoc of ["PATCH", "POST"]) { const may = mayLuu(), pg = await moNhap(browser, w, h, { nut: async (bang, pt, than, q) => bang === "orders" && pt === buoc ? { status: 504 } : may.nut(bang, pt, than, q) }); await dan(pg, dongPhieu("Hàng: SP01 | 1 kg\nTổng tiền: 1.000")); await pg.click("#save-order"); await pg.waitForTimeout(1200);
      const k = await chu(pg, "#phieu-result"), R = `L5 ${w} ${buoc}`; ok(`${R}: khối phiếu không nói "chưa lưu", không bảo bấm Lưu đơn`, await pg.isDisabled("#save-order") && /đã gửi, chưa rõ kết quả/.test(k) && !/chưa lưu|rồi bấm Lưu đơn/.test(k) && !await pg.isVisible("#phieu-left"), k);
      await dan(pg, dongPhieu("Hàng: SP01 | 1 kg"), false); ok(`${R}: dán lại thì hỏi rõ là đơn trước chưa rõ kết quả`, /chưa rõ kết quả.*hai đơn/.test(await chu(pg, "#phieu-ask")), await chu(pg, "#phieu-ask")); await pg.click("#phieu-no"); await pg.close(); }
    const may = mayLuu(), pg = await moNhap(browser, 1440, 900, { nut: async (bang, pt, than, q) => bang === "orders" && pt === "POST" ? { status: 400, json: { code: "P0001", message: "HH86_MAU" } } : may.nut(bang, pt, than, q) }); await dan(pg, dongPhieu("Hàng: SP01 | 1 kg")); await pg.click("#save-order"); await pg.waitForTimeout(900); ok("L5: máy chủ từ chối rõ, chưa ghi gì: vẫn ghi chưa lưu, lưu lại được", /chưa lưu/.test(await chu(pg, "#phieu-result")) && await pg.isEnabled("#save-order"), await chu(pg, "#phieu-result")); await pg.close();
  });
  thu("L6 ẩn rồi lệch mới", async () => {   // lỗi 6
    for (const [w, h] of [[1440, 900], [390, 844]]) { const pg = await moNhap(browser, w, h, { truoc: giaRieng }), an = () => pg.click('[data-ph="hide"]'), thay = () => pg.isVisible("#phieu-result"), R = `L6 ${w}`; await dan(pg, "Khách: KH-0001\nHàng: SP01 | 1 kg\nThu thêm: 0%\nTổng tiền: 100.000"); ok(`${R}: ban đầu khớp`, /Khớp với phiếu: Tổng tiền/.test(await chu(pg, "#phieu-result"))); await an(); ok(`${R}: ẩn được`, !await thay());
      await doiKhach(pg, "c2"); ok(`${R}: đổi khách làm tổng lệch thì hiện lại, nhắc cả cạnh nút Lưu`, await thay() && /trong phiếu là 100\.000.*đang tính 130\.000/.test(await chu(pg, "#phieu-result")) && await pg.isVisible("#phieu-left"), await chu(pg, "#phieu-result")); await an(); await pg.fill("#delivery-place", "Chỗ khác"); await pg.click('[data-step="0"][data-d="0.5"]'); ok(`${R}: ẩn lệch cũ, lệch thành số khác thì hiện lại`, await thay()); await an();
      await pg.click('#delivered-now'); ok(`${R}: đổi thứ không gây lệch mới thì vẫn ẩn`, !await thay() && !await pg.isVisible("#phieu-left")); await pg.close(); }
  });
  const chay = viec.slice(), CHI = process.env.HH86_MUC;
  await Promise.all([0, 1, 2].map(async () => { for (let v; (v = chay.shift());) { if (CHI && !v[0].includes(CHI)) continue; try { await v[1](); } catch (e) { ok(v[0] + ": chạy hết bài", false, String(e.message).slice(0, 300)); } } }));
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Dán phiếu: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
