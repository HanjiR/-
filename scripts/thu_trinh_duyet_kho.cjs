// Bài thử trình duyệt màn Kho (bước 3). Chạy qua scripts/thu_trinh_duyet_kho.sh (cần cụm PostgreSQL tạm).
// Mọi lệnh hh86_kho_* đi thẳng vào hàm SQL thật; phần còn lại của app dùng máy chủ giả scripts/mock_bo_cuc.cjs. Mọi tên, số đều là giả.
const { chromium } = require("playwright");
const { spawnSync } = require("child_process");
const { taoMay, mo, today, ad, U } = require("./mock_bo_cuc.cjs");
if (!process.env.PG_PSQL) { console.log("BỎ QUA: chạy qua bash scripts/thu_trinh_duyet_kho.sh"); process.exit(77); }
const PSQL = JSON.parse(process.env.PG_PSQL), ANH = process.env.ANH || "", PORT = Number(process.env.CONG) || 8841;
const q = sql => { const r = spawnSync(PSQL[0], [...PSQL.slice(1), "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" }); if (r.status) throw new Error(r.stderr + sql.slice(0, 300)); return r.stdout.trim(); };
const js = v => v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : typeof v === "object" ? js(JSON.stringify(v)) + "::jsonb" : "'" + String(v).replace(/'/g, "''") + "'";
const NGUOI = { owner: U, accountant: U.replace(/1$/, "2"), sales: U.replace(/1$/, "3"), marketing: U.replace(/1$/, "4") };
let dat = 0, hong = 0; const ok = (ten, c, d) => { if (c) dat++; else { hong++; console.log("KHÔNG ĐẠT: " + ten + (d === undefined ? "" : " " + JSON.stringify(d).slice(0, 700))); } };
function goi(role, sql) {
  const o = JSON.parse(q(`begin; select set_config('request.jwt.claim.sub', '${NGUOI[role]}', true) \\g /dev/null
    set local role authenticated; select public.t_goi($q$${sql}$q$); commit;`));
  return o.ok ? { status: 200, json: o.v } : { status: o.code === "42501" ? 403 : 400, json: { code: o.code, message: o.message, details: o.details || null, hint: null } };
}
const chu = s => { const r = goi("owner", s); if (r.status !== 200) throw new Error(JSON.stringify(r.json) + s.slice(0, 200)); return r.json; };
const DOC = ["hh86_kho_xem", "hh86_kho_mo", "hh86_kho_ton"];
// may: { role, ghi: [lệnh ghi đã gửi], mat: "truoc" | "sau", cho: ms, hongDoc, chen(): một máy khác ghi ngay trước lệnh ghi kế tiếp }
const nut = may => async (ten, pt, than) => {
  if (!ten.startsWith("hh86_kho_")) return null;
  const goiHam = `public.${ten}(${Object.entries(than || {}).map(([k, v]) => `${k} => ${js(v)}`).join(", ")})`;
  if (DOC.includes(ten)) { may.doc = (may.doc || 0) + 1; if (may.hongDoc) return { status: 503 };
    if (may.chenDoc && ten === "hh86_kho_mo") { const f = may.chenDoc; may.chenDoc = null; f(); }
    return goi(may.role, ten === "hh86_kho_ton" ? `select coalesce(json_agg(x), '[]') from ${goiHam} x` : `select ${goiHam}`); }
  may.ghi.push({ ten, than }); const mat = may.mat; may.mat = null; if (may.chen) { const f = may.chen; may.chen = null; f(); }
  if (may.cho) await new Promise(r => setTimeout(r, may.cho));
  if (mat === "truoc") return { status: 502 };
  const kq = goi(may.role, `select ${goiHam}`); if (may.T) dongBo(may.T); return mat === "sau" ? { status: 502 } : kq;
};
// Hồ sơ khách trong app đọc bảng qua máy chủ giả: chép đơn, dòng, khoản nợ của cơ sở dữ liệu thật sang đó (sau mỗi lần ghi), để số trên màn là số thật.
const bang = (ten, dk) => JSON.parse(q(`select coalesce(json_agg(x), '[]') from public.${ten} x where ${dk}`));
function dongBo(T) {
  const nhom = T.customers0 || (T.customers0 = T.customers[0]), kh = bang("customers", `id = '${KH}'`)[0];
  T.customers = [Object.assign({}, nhom, kh, { group_code: nhom.group_code, owner_id: U, manual_cycle_days: null, pay_days: null, surcharge_bp: null })];
  T.orders = bang("orders", `customer_id = '${KH}'`); T.order_lines = bang("order_lines", "true"); T.receivable_balances = bang("receivable_balances", `customer_id = '${KH}'`); T.order_line_costs = bang("order_line_costs", "true"); T.delivery_reversals = bang("delivery_reversals", "true");
}
const soDong = () => Number(q("select count(*) from public.stock_moves")), ton = sku => Number(q(`select coalesce(sum(qty), 0) from public.stock_moves where sku = '${sku}'`));
const so = s => { const m = s.replace(/\./g, "").match(/([−+-]?)(\d+(?:,\d+)?)/); return m ? (m[1] === "−" || m[1] === "-" ? -1 : 1) * Number(m[2].replace(",", ".")) : NaN; };
const XAU = /\[object|undefined|\bnull\b|NaN|Infinity|\b(?:kho|pend|dup|error|common|unit|late)\.[A-Za-z_.]+/;

async function moMan(browser, may, w = 390, h = 844) {
  may.ghi = []; const pg = await mo(browser, PORT, w, h, { role: may.role, nut: nut(may), truoc: T => { T.products = [["K-1", "Chả mực giả loại 1", "kg"], ["K-2", "Chả mực giả loại 2", "kg"], ["K-3", "Nem giả", "piece"], ["K-4", "Tôm giả", "kg"]].map(p => ({ sku: p[0], name: p[1], slip_name: null, base_unit: p[2], is_active: true }));
    T.customers0 = T.customers[0]; T.customers.length = 0; T.orders.length = 0; T.order_lines.length = 0; T.order_line_costs.length = 0; T.receivable_balances.length = 0; T.payments.length = 0; T.payment_allocations.length = 0; T.contacts.length = 0; T.product_costs.length = 0; T.group_prices.length = 0; if (may.hoSo) { may.T = T; dongBo(T); } }, dpr: ANH ? 2 : 1 });
  pg.yen = () => pg.waitForFunction(() => { const b = document.getElementById("kho-body"); return b.getAttribute("aria-busy") !== "true" && !/Đang tải|Đang lưu|Đang gửi/.test(b.innerText); });
  pg.thanh = () => pg.$$eval(".tabbar .tab", es => es.filter(e => e.checkVisibility()).map(e => e.querySelector("[data-i18n]") ? e.querySelector("[data-i18n]").innerText.trim() : e.innerText.trim()));
  // Chữ từng mục nằm trọn trong mục, không đè mục bên và không đè số đếm ở Hôm nay (đo bằng khung chữ thật).
  pg.doThanh = () => pg.evaluate(() => { const es = [...document.querySelectorAll(".tabbar .tab")].filter(e => e.checkVisibility()), chu = e => { const n = e.querySelector("[data-i18n]") || e, r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); }, xau = [];
    es.forEach((e, i) => { const b = e.getBoundingClientRect(), c = chu(e); if (c.left < b.left || c.right > b.right || b.left < 0 || b.right > innerWidth || b.height < 44) xau.push(["mục", i, c.left - b.left, b.right - c.right]); });
    const c = chu(es[0]); document.querySelectorAll("#tab-counts .tab-n").forEach(n => { const r = n.getBoundingClientRect(); if (r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top + 1) xau.push(["số đếm đè chữ", r.top, r.bottom, c.top]); });
    return { xau, sang: document.querySelectorAll(".tab.active").length, hang: new Set(es.map(e => Math.round(e.getBoundingClientRect().top))).size, soDem: document.querySelectorAll("#tab-counts .tab-n").length }; });
  pg.vao = async () => { await pg.click('.tab[data-screen="kho"]'); await pg.waitForSelector("#screen-kho:not([hidden])"); await pg.yen(); };
  pg.chu = s => pg.innerText(s); pg.co = s => pg.locator(s).count().then(n => n > 0); pg.o = s => pg.$eval(s, e => e.value);
  pg.luu = async () => { await pg.click("[data-kh-save]"); await pg.yen(); };
  pg.moO = async t => { await pg.click(`[data-kh-open="${t}"]`); await pg.yen(); };
  pg.ba = async sku => { const g = pg.locator(await pg.co("[data-kh-back]") ? "#kho-body .kh-three" : `[data-kh-sel="${sku}"] .kh-three`).first(); return [so(await g.locator("[data-kh-ton]").innerText()), so(await g.locator("[data-kh-dat]").innerText()), so(await g.locator("[data-kh-ban]").innerText())]; };
  pg.sp = async sku => { if (await pg.co("[data-kh-back]")) { await pg.click("[data-kh-back]"); await pg.yen(); } await pg.click(`[data-kh-sel="${sku}"]`); await pg.waitForSelector("[data-kh-moves]"); await pg.yen(); };
  pg.ve = async () => { if (await pg.co("[data-kh-back]")) { await pg.click("[data-kh-back]"); await pg.yen(); } };
  pg.xem = async ten => {
    const k = await pg.evaluate(() => ({ chu: document.getElementById("kho-body").innerText, tran: document.documentElement.scrollWidth > window.innerWidth,
      thap: [...document.querySelectorAll("#kho-body button, #kho-body input:not([type=checkbox]), #kho-body select")].filter(b => b.checkVisibility() && b.getBoundingClientRect().height < 40).map(b => b.id || b.innerText),
      khuat: [...document.querySelectorAll("#kho-body *")].filter(b => b.checkVisibility() && b.getBoundingClientRect().right > window.innerWidth + 1).length }));
    ok(`${w} ${ten}: không chữ lỗi, không tràn ngang, nút và ô cao từ 40px`, !XAU.test(k.chu) && !k.tran && !k.thap.length && !k.khuat, k);
    if (ANH) { await pg.screenshot({ path: `${ANH}/kho_${w}_${ten}.png`, fullPage: true }); await pg.evaluate(() => window.scrollTo(0, 0)); }
  };
  // Sổ trên màn: cộng từ dòng cũ nhất lên phải ra đúng "tồn sau dòng này"; dòng trên cùng = tồn ở đầu màn = tồn trong cơ sở dữ liệu = tổng các lô.
  pg.khop = async (ten, sku) => {
    await pg.sp(sku); const r = await pg.$$eval("[data-kh-move]", es => es.map(e => [e.querySelector("[data-kh-qty]").innerText, e.querySelector("[data-kh-after]").innerText])), [t, d, b] = await pg.ba(sku);
    let c = 0; const sai = r.slice().reverse().filter(([x, y]) => { c = Math.round((c + so(x)) * 1000) / 1000; return c !== so(y.split(":")[1]); });
    const lo = (await pg.$$eval("[data-kh-lots] [data-kh-left]", es => es.map(e => e.innerText))).reduce((s, x) => Math.round((s + so(x)) * 1000) / 1000, 0);
    ok(`${ten}: tồn sau từng dòng, các lô, ba số và sổ khớp nhau`, r.length > 0 && !sai.length && c === t && t === ton(sku) && lo === Math.max(0, t) && Math.round((t - d) * 1000) / 1000 === b, { r, t, d, b, lo, db: ton(sku) });
  };
  return pg;
}
let nd = 0; const id = i => "30000000-0000-0000-0000-0000000000" + String(i).padStart(2, "0"), KH = id(99);
const don = (dong, ngay) => { const d = id(++nd); chu(`with x as (insert into public.orders (id, customer_id, status, delivery_on) values ('${d}', '${KH}', 'draft', ${js(ngay)}) returning 1) select json_build_object('n', count(*)) from x`);
  dong.forEach(([sku, n], i) => chu(`with x as (insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${d.replace(/^3/, "4" ).replace(/0000(\d\d)$/, `00${i}0$1`)}', '${d}', '${sku}', ${n}, 500000, 'manual') returning 1) select json_build_object('n', count(*)) from x`));
  chu(`with x as (update public.orders set status = 'confirmed' where id = '${d}' returning 1) select json_build_object('n', count(*)) from x`); return d; };
const giao = d => chu(`with x as (update public.orders set status = 'delivered' where id = '${d}' returning 1) select json_build_object('n', count(*)) from x`);
const huyGiao = (d, viec, loai) => chu(`with x as (insert into public.delivery_reversals (order_id, kind, reason, status${loai ? ", cancel_kind" : ""}) values ('${d}', '${viec}', 'Giả', 'approved'${loai ? `, '${loai}'` : ""}) returning 1) select json_build_object('n', count(*)) from x`);

(async () => {
  q(`create function public.t_goi(s text) returns json language plpgsql as $$ declare v json; d text; begin execute s into v; return json_build_object('ok', true, 'v', v);
      exception when others then get stacked diagnostics d = pg_exception_detail; return json_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm, 'details', d); end $$; grant execute on function public.t_goi(text) to authenticated;
    insert into auth.users (id, email) values ${Object.entries(NGUOI).map(([r, i]) => `('${i}', '${r}@vidu.test')`).join(", ")};
    insert into public.profiles (id, full_name, role) values ${Object.entries(NGUOI).map(([r, i]) => `('${i}', 'Người ${r} (giả)', '${r}')`).join(", ")};
    insert into public.products (sku, name, base_unit) values ('K-1', 'Chả mực giả loại 1', 'kg'), ('K-2', 'Chả mực giả loại 2', 'kg'), ('K-3', 'Nem giả', 'piece'), ('K-4', 'Tôm giả', 'kg');
    insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g', 'Nhóm giả', 7, 7);
    insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('${KH}', 'K-01', 'Quán Giả Bờ Kè', 'g', '${U}', '0900 000 001', 'active');`);
  chu(`select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả Một', null, '${ad(today, -40)}', 0)`); chu(`select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả Hai', null, '${ad(today, -40)}', 0)`);
  const srv = taoMay(); await new Promise(r => srv.listen(PORT, r)); const browser = await chromium.launch();
  try {
    // ---------- 1. Bật sản phẩm: tồn đầu kỳ, nhắc đơn chưa bấm giao ----------
    const may = { role: "owner" }, pg = await moMan(browser, may); await pg.vao(); const e = () => pg.chu("[data-kh-error]"), bao = () => pg.chu("[data-kh-notice]");
    ok("Kho trống: chỉ bấm được Thêm sản phẩm", await pg.co("[data-kh-empty]") && await pg.isDisabled('[data-kh-open="nhap"]') && await pg.isDisabled('[data-kh-open="dem"]') && !await pg.isDisabled('[data-kh-open="bat"]')); await pg.xem("trong");
    const d1 = don([["K-1", 10]], today); await pg.moO("bat"); await pg.luu(); ok("Chưa chọn sản phẩm: báo, không gửi", /Chọn sản phẩm/.test(await e()) && !may.ghi.length);
    await pg.selectOption("#kh-sku", "K-1"); ok("Bật kho mà còn đơn đến ngày giao: nhắc trước, chưa hiện ô nhập", await pg.co("[data-kh-remind]") && /Quán Giả Bờ Kè/.test(await pg.chu("[data-kh-remind]")) && /10 kg Chả mực giả loại 1/.test(await pg.chu("[data-kh-remind]")) && !await pg.co("#kh-q-0")); await pg.xem("nhac_bat");
    await pg.click("[data-kh-ack]"); await pg.fill("#kh-q-0", "10"); await pg.fill("#kh-c-0", "380000"); await pg.click("[data-kh-addlot]"); await pg.fill("#kh-q-1", "15"); await pg.luu();
    ok("Thiếu giá vốn của lô 2: báo, giữ nội dung", /giá vốn/.test(await e()) && !may.ghi.length && await pg.o("#kh-q-0") === "10" && await pg.inputValue("#kh-c-0") === "380.000"); await pg.fill("#kh-c-1", "400000"); await pg.xem("bat");
    may.cho = 250; await pg.$eval("[data-kh-save]", b => { b.click(); b.click(); document.querySelector("[data-kh-save]").click(); }); ok("Đang gửi: ô khóa", await pg.isDisabled("#kh-q-0")); await pg.yen(); may.cho = 0;
    ok("Bấm Lưu ba lần: một lệnh, tồn 25, đặt 10, còn bán 15", may.ghi.length === 1 && soDong() === 2 && String(await pg.ba("K-1")) === "25,10,15", [may.ghi.length, soDong(), await pg.ba("K-1")]);
    ok("Lệnh gửi đúng từng lô", JSON.stringify(may.ghi[0].than.p_lots) === JSON.stringify([{ qty: 10, cost: 380000, expires_on: null }, { qty: 15, cost: 400000, expires_on: null }]) && /Đã ghi: bắt đầu theo dõi Chả mực giả loại 1, tồn đầu 25 kg/.test(await bao()), may.ghi[0]);
    await pg.moO("bat"); ok("Sản phẩm đã bật không còn trong danh sách chọn", !(await pg.$$eval("#kh-sku option", x => x.map(y => y.value))).includes("K-1")); await pg.selectOption("#kh-sku", "K-2"); await pg.check("#kh-none"); await pg.luu(); await pg.moO("bat"); await pg.selectOption("#kh-sku", "K-3"); await pg.fill("#kh-q-0", "20,5"); await pg.fill("#kh-c-0", "7000"); await pg.luu();
    ok("Hàng tính theo miếng: số lẻ bị báo", /không có số lẻ/.test(await e())); await pg.fill("#kh-q-0", "20"); await pg.luu(); ok("Bật không có hàng: 0; bật theo miếng: 20", String(await pg.ba("K-2")) === "0,0,0" && String(await pg.ba("K-3")) === "20,0,20" && may.ghi.at(-2).than.p_lots.length === 0);
    giao(d1); await pg.vao(); ok("Bấm Đã giao 10 kg: trong kho 15, đặt 0, còn bán 15", String(await pg.ba("K-1")) === "15,0,15", await pg.ba("K-1")); await pg.xem("kho");

    // ---------- 2. Nhập lô ----------
    await pg.moO("nhap"); await pg.selectOption("#kh-sku", "K-1"); ok("Điền sẵn giá lô gần nhất, ngày hôm nay", await pg.o("#kh-cost") === "400000" && await pg.o("#kh-on") === today);
    for (const [v, loi] of [["1.250", "chấm nghìn"], ["0", "số 0"], ["5,1234", "bốn số lẻ"], ["abc", "chữ"], ["-3", "số âm"], ["", "trống"]]) { await pg.fill("#kh-qty", v); await pg.luu(); ok(`Số lượng "${v}" (${loi}): báo, không gửi`, /Nhập số lượng/.test(await e()) && may.ghi.length === 3 && await pg.o("#kh-qty") === v); }
    await pg.fill("#kh-qty", "5,5"); await pg.fill("#kh-cost", ""); await pg.luu(); ok("Trống giá vốn: báo", /giá vốn/.test(await e())); await pg.$eval("#kh-cost", x => { x.focus(); document.execCommand("insertText", false, "12 nghìn"); }); await pg.click("[data-kh-save]"); ok("Giá vốn đọc không ra: báo ở ô, không gửi", await pg.co("[data-money-err]") && may.ghi.length === 3);
    await pg.selectOption("#kh-ncc", { label: "Xưởng giả Một" }); await pg.fill("#kh-cost", "410000"); await pg.fill("#kh-on", ad(today, 1)); await pg.luu(); ok("Ngày sau hôm nay: báo", /không sau hôm nay/.test(await e())); await pg.fill("#kh-on", ad(today, -1)); await pg.luu(); ok("Ngày trước lúc bật kho: báo, nêu ngày", /không được trước \d\d\/\d\d\/\d{4}/.test(await e()));
    await pg.fill("#kh-on", today); await pg.fill("#kh-exp", ad(today, -1)); await pg.luu(); ok("Hạn dùng trước ngày nhập: báo", /Hạn dùng/.test(await e())); await pg.fill("#kh-exp", ad(today, 30)); await pg.xem("nhap");
    await pg.$eval("#kho-body", x => { window.__v = 0; new MutationObserver(() => window.__v++).observe(x, { childList: true, subtree: true }); }); await pg.fill("#kh-on", ad(today, -3)); await pg.fill("#kh-on", today); await pg.$eval("#kh-on", x => x.dispatchEvent(new Event("change", { bubbles: true }))); ok("Sửa ngày nhập: màn không vẽ lại (bấm Lưu ngay sau đó không mất cú bấm)", await pg.evaluate(() => window.__v) === 0);
    await pg.luu(); const nx = may.ghi.at(-1).than; ok("Nhập 5,5 kg: tồn 20,5; gửi đúng số, NCC, hạn dùng", String(await pg.ba("K-1")) === "20.5,0,20.5" && nx.p_qty === 5.5 && nx.p_cost === 410000 && nx.p_expires_on === ad(today, 30) && nx.p_received_on === today && !!nx.p_supplier, nx);
    ok("Nợ NCC tăng đúng 5,5 × 410.000", q("select sum(amount) from public.supplier_moves") === "2255000"); await pg.moO("nhap"); await pg.selectOption("#kh-sku", "K-1"); ok("Lần sau: điền sẵn giá và NCC lần trước", await pg.o("#kh-cost") === "410000" && await pg.o("#kh-ncc") === nx.p_supplier);
    await pg.selectOption("#kh-sku", "K-2"); ok("Đổi sang sản phẩm chưa có giá: ô giá, NCC về trống", await pg.o("#kh-cost") === "" && await pg.o("#kh-ncc") === ""); await pg.click("[data-kh-cancel]");

    // ---------- 3. Mất phản hồi, bị từ chối, rời màn ----------
    for (const [mat, loi] of [["sau", /Lần bấm trước đã ghi rồi/], ["truoc", /Đã ghi: nhập/]]) {
      const n = soDong(); await pg.moO("nhap"); await pg.selectOption("#kh-sku", "K-1"); await pg.fill("#kh-qty", mat === "sau" ? "2" : "3"); may.mat = mat; await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-pend-bar]"); await pg.yen();
      const thanh = await pg.chu("[data-pend-bar]"); ok(`Mất phản hồi (${mat}): ô khóa, nêu đúng việc, giá, NCC`, /nhập (2|3) kg Chả mực giả loại 1/.test(thanh) && /410\.000/.test(thanh) && /Xưởng giả Một/.test(thanh) && !await pg.co("[data-kh-form]") && await pg.isDisabled('[data-kh-open="nhap"]'), thanh);
      if (mat === "sau") { await pg.xem("chuaro"); await pg.click('.tab[data-screen="customers"]'); await pg.vao(); ok("Rời màn rồi quay lại: thanh khóa còn nguyên", await pg.co("[data-pend-bar]")); }
      const cu = JSON.stringify(may.ghi.at(-1).than); await pg.click("[data-pend-resend]"); await pg.yen(); ok(`Gửi lại y nguyên (${mat}): cùng mã, chỉ một dòng`, JSON.stringify(may.ghi.at(-1).than) === cu && soDong() === n + 1 && loi.test(await bao()) && !await pg.co("[data-pend-bar]"), [soDong(), n, await pg.chu("#kho-body")]); }
    await pg.moO("nhap"); await pg.selectOption("#kh-sku", "K-1"); await pg.fill("#kh-qty", "1"); may.mat = "sau"; await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-pend-bar]"); await pg.yen(); await pg.click("[data-pend-close]"); await pg.yen();
    ok("Đóng thanh khóa: tải lại, nhắc xem biến động trước khi ghi lại", /trước khi ghi lại/.test(await bao()) && (await pg.ba("K-1"))[0] === 26.5, await pg.ba("K-1"));
    await pg.moO("nhap"); await pg.selectOption("#kh-sku", "K-1"); await pg.fill("#kh-qty", "1"); may.cho = 500; await pg.click("[data-kh-save]"); await pg.click('.tab[data-screen="customers"]'); await pg.waitForSelector("#late .late-row"); may.cho = 0;
    ok("Rời màn khi đang gửi: báo trên thanh", /Kho thành phẩm:.*Đã ghi: nhập 1 kg/s.test(await pg.chu("#late")) && !XAU.test(await pg.chu("#late")), await pg.chu("#late")); await pg.click("[data-late]"); await pg.vao(); await pg.khop("Sau các lần nhập", "K-1"); await pg.xem("sanpham");
    may.hongDoc = true; await pg.ve().catch(() => null); ok("Không tải được: báo, ẩn hết số cũ, có nút Tải lại", await pg.co("[data-kh-loaderr]") && !await pg.co("[data-kh-ton]") && await pg.co("[data-kh-reload]")); may.hongDoc = false; await pg.click("[data-kh-reload]"); await pg.yen();
    await pg.moO("xuat"); await pg.click('[data-kh-kind="gift"]'); await pg.selectOption("#kh-sku", "K-3"); await pg.fill("#kh-qty", "1"); await pg.fill("#kh-note", "Giả"); may.cho = 200; await pg.click("[data-kh-save]"); may.hongDoc = true; await pg.waitForSelector("[data-kh-loaderr]"); may.cho = 0;
    ok("Ghi xong mà tải lại hỏng: nói rõ đã ghi, không còn số cũ", /Đã ghi: xuất 1 miếng Nem giả, biếu/.test(await bao()) && !await pg.co("[data-kh-ton]")); may.hongDoc = false; await pg.click("[data-kh-reload]"); await pg.yen();

    // ---------- 4. Xuất khác ----------
    let n0 = may.ghi.length; await pg.moO("xuat"); await pg.selectOption("#kh-sku", "K-1"); await pg.fill("#kh-qty", "2"); await pg.luu(); ok("Chưa chọn Hỏng, Biếu, Mẫu: báo", /Chọn Hỏng/.test(await e())); await pg.click('[data-kh-kind="spoiled"]'); await pg.luu(); ok("Thiếu lý do: báo, không gửi, giữ số lượng", /lý do/.test(await e()) && may.ghi.length === n0 && await pg.o("#kh-qty") === "2"); await pg.fill("#kh-note", "Rách túi giả"); await pg.xem("xuat"); await pg.luu();
    ok("Hỏng 2 kg: tồn giảm 2, gửi đúng loại", (await pg.ba("K-1"))[0] === 25.5 && may.ghi.at(-1).than.p_kind === "spoiled" && may.ghi.at(-1).than.p_reason === "Rách túi giả");
    await pg.moO("xuat"); await pg.click('[data-kh-kind="sample"]'); await pg.selectOption("#kh-sku", "K-2"); await pg.fill("#kh-qty", "1,5"); ok("Xuất quá số đang có: báo trước, không chặn", /tồn sẽ âm/.test(await pg.chu("#kh-minus"))); await pg.fill("#kh-note", "Mẫu giả"); await pg.luu();
    ok("Tồn âm: vẫn ghi, cảnh báo vàng, số đỏ", String(await pg.ba("K-2")) === "-1.5,0,-1.5" && /Tồn đang âm/.test(await bao()) && await pg.co('p.warning[data-kh-notice]') && await pg.co('[data-kh-sel="K-2"] .kh-neg[data-kh-ton]')); await pg.sp("K-2"); ok("Trong sản phẩm: có câu giải thích tồn âm", await pg.co("[data-kh-negnote]")); await pg.xem("am"); await pg.ve();

    // ---------- 5. Vay, trả vay, chuyển vay thành mua ----------
    await pg.moO("vay"); await pg.selectOption("#kh-sku", "K-2"); await pg.fill("#kh-qty", "6"); await pg.luu(); ok("Vay mà không ghi vay của ai: báo", /vay của ai/.test(await e())); await pg.fill("#kh-party", "Bạn hàng giả"); await pg.xem("vay"); await pg.luu();
    ok("Vay 6 kg chưa có giá: tồn 4,5; có trong Hàng đang vay", (await pg.ba("K-2"))[0] === 4.5 && may.ghi.at(-1).than.p_cost === null && /Bạn hàng giả/.test(await pg.chu("[data-kh-loans]")) && /Còn nợ 6 kg/.test(await pg.chu("[data-kh-loans]"))); await pg.khop("Sau khi vay bù tồn âm", "K-2"); await pg.ve();
    await pg.click('[data-kh-loanact="travay"]'); await pg.fill("#kh-qty", "7"); await pg.luu(); ok("Trả quá số còn nợ: báo", /quá số còn nợ/.test(await e())); await pg.fill("#kh-qty", "2"); await pg.xem("travay"); await pg.luu(); ok("Trả 2: còn nợ 4, tồn 2,5", /Còn nợ 4 kg/.test(await pg.chu("[data-kh-loans]")) && (await pg.ba("K-2"))[0] === 2.5);
    await pg.click('[data-kh-loanact="mua"]'); await pg.fill("#kh-cost", "300000"); await pg.luu(); ok("Chuyển mua mà chưa chọn NCC: báo", /Chọn nhà cung cấp/.test(await e())); await pg.selectOption("#kh-ncc", { label: "Xưởng giả Hai" }); await pg.xem("mua"); await pg.luu();
    ok("Chuyển vay thành mua: hết nợ hàng, tồn không đổi, nợ Xưởng Hai 1.200.000", !await pg.co("[data-kh-loans]") && (await pg.ba("K-2"))[0] === 2.5 && q("select sum(m.amount) from public.supplier_moves m join public.suppliers s on s.id = m.supplier_id where s.name = 'Xưởng giả Hai'") === "1200000");

    // ---------- 6. Chuyển loại, giá lô, trả xưởng, bỏ lần ghi ----------
    await pg.moO("chuyen"); await pg.selectOption("#kh-sku", "K-1"); ok("Chỉ chuyển sang sản phẩm cùng đơn vị", String(await pg.$$eval("#kh-to option", x => x.map(y => y.value))) === ",K-2"); await pg.selectOption("#kh-to", "K-2"); await pg.fill("#kh-qty", "99"); await pg.luu(); ok("Chuyển quá số đang có: báo", /quá số đang có/.test(await e())); await pg.fill("#kh-qty", "3"); await pg.xem("chuyen"); await pg.luu();
    ok("Chuyển 3 kg: bên này bớt 3, bên kia thêm 3", (await pg.ba("K-1"))[0] === 22.5 && (await pg.ba("K-2"))[0] === 5.5); await pg.khop("Chuyển loại, bên đi", "K-1"); await pg.khop("Chuyển loại, bên đến", "K-2"); ok("Dòng chuyển ghi tên sản phẩm kia", /Chuyển từ loại khác · Chả mực giả loại 1/.test(await pg.chu("[data-kh-moves]")));
    await pg.sp("K-1"); const loNhap = q("select id from public.stock_lots where sku = 'K-1' and source = 'purchase' order by seq limit 1"); await pg.click(`[data-kh-lotact="gia"][data-lot="${loNhap}"]`); await pg.fill("#kh-cost", "420000"); await pg.luu(); ok("Sửa giá lô thiếu lý do: báo", /lý do/.test(await e())); await pg.fill("#kh-note", "Báo giá sai giả"); await pg.xem("gialo"); await pg.luu();
    ok("Sửa giá lô: lô hiện giá mới, tồn không đổi, nợ NCC theo giá mới", /420\.000/.test(await pg.chu(`[data-kh-lotrow="${loNhap}"]`)) && (await pg.ba("K-1"))[0] === 22.5 && q("select sum(m.amount) from public.supplier_moves m join public.suppliers s on s.id = m.supplier_id where s.name = 'Xưởng giả Một'") === String(2255000 + 55000 + 410000 * 7));
    await pg.click(`[data-kh-lotact="traxuong"][data-lot="${loNhap}"]`); await pg.fill("#kh-qty", "6"); await pg.luu(); ok("Trả xưởng quá số đã nhận: báo", /xưởng đã giao/.test(await e())); await pg.fill("#kh-qty", "1,5"); await pg.fill("#kh-note", "Hàng lỗi giả"); await pg.xem("traxuong"); await pg.luu(); ok("Trả xưởng 1,5: tồn 21; lô có sẵn NCC thì không hỏi", (await pg.ba("K-1"))[0] === 21 && may.ghi.at(-1).than.p_supplier === null);
    const daBo = q("select op_id from public.stock_moves where kind = 'spoiled' and sku = 'K-1' limit 1"); await pg.click(`[data-kh-void="${daBo}"]`); n0 = may.ghi.length; await pg.luu(); ok("Bỏ lần ghi thiếu lý do: báo", /lý do/.test(await e()) && may.ghi.length === n0); await pg.fill("#kh-note", "Ghi nhầm giả"); await pg.xem("bo"); may.mat = "sau"; await pg.click("[data-kh-save]"); await pg.waitForSelector("[data-pend-bar]"); await pg.yen(); await pg.click("[data-pend-resend]"); await pg.yen();
    ok("Bỏ lần ghi (mất phản hồi, gửi lại): cộng lại 2 kg đúng một lần, dòng cũ còn đó", (await pg.ba("K-1"))[0] === 23 && /đã bỏ/.test(await pg.chu(`[data-kh-move="${daBo}"]`)) && !await pg.co(`[data-kh-void="${daBo}"]`) && /Bỏ: Hỏng/.test(await pg.chu("[data-kh-moves]"))); await pg.khop("Sau khi bỏ lần ghi", "K-1");
    const giaoOp = q("select op_id from public.stock_moves where kind = 'sale' limit 1"); ok("Dòng giao khách: có số đơn, không có nút bỏ", /Giao khách · đơn #\d+/.test(await pg.chu(`[data-kh-move="${giaoOp}"]`)) && !await pg.co(`[data-kh-void="${giaoOp}"]`));
    const nhapDaTra = q(`select op_id from public.stock_moves where lot_id = '${loNhap}' and kind = 'purchase'`); await pg.click(`[data-kh-void="${nhapDaTra}"]`); await pg.fill("#kh-note", "Giả"); await pg.luu(); ok("Máy chủ từ chối (lô đã trả xưởng): câu tiếng Việt cạnh nút Lưu, giữ lý do, lần sau là mã mới", /Bỏ lần ghi đó trước/.test(await pg.chu('[data-kh-form="bo"] [data-kh-error]')) && await pg.o("#kh-note") === "Giả", await pg.chu("#kho-body")); const m1 = may.ghi.at(-1).than.p_op; await pg.luu(); ok("… mã lần ghi mới", may.ghi.at(-1).than.p_op !== m1); await pg.click("[data-kh-cancel]"); await pg.ve();

    // ---------- 7. Kiểm đếm ----------
    const d2 = don([["K-1", 4], ["K-3", 5]], ad(today, -2)), d3 = don([["K-4", 2]], today), d4 = don([["K-1", 1]], ad(today, 5)); await pg.moO("dem");
    ok("Kiểm đếm: liệt kê đơn đến ngày có hàng đang theo dõi; không kể đơn hẹn sau, đơn toàn hàng chưa theo dõi", await pg.locator("[data-kh-remind] .kh-row").count() === 1 && /4 kg Chả mực giả loại 1, 5 miếng Nem giả/.test(await pg.chu("[data-kh-remind]")) && !await pg.co("[data-kh-dem]"), await pg.chu("#kho-body")); await pg.xem("nhac_dem");
    await pg.click('[data-kh-remind] [data-go="today"]'); ok("Nút Mở mục Cần giao: sang màn Hôm nay", !await pg.$eval("#screen-today", x => x.hidden)); giao(d2); await pg.vao(); await pg.moO("dem"); ok("Đã bấm giao hết: vào thẳng ô đếm", await pg.co("[data-kh-dem]") && !await pg.co("[data-kh-remind]"));
    n0 = may.ghi.length; await pg.luu(); ok("Chưa gõ gì: báo, không gửi", /ít nhất một/.test(await e()) && may.ghi.length === n0); await pg.fill('[data-kh-dem="K-1"]', "18"); ok("Gõ tới đâu hiện chênh lệch tới đó", await pg.chu('[data-kh-diff="K-1"]') === "Thiếu 1 kg"); await pg.fill('[data-kh-dem="K-2"]', "5,75"); ok("… dư", await pg.chu('[data-kh-diff="K-2"]') === "Dư 0,25 kg"); await pg.fill('[data-kh-dem="K-3"]', "13,5"); ok("… miếng mà số lẻ: chưa đọc được", /Chưa đọc được/.test(await pg.chu('[data-kh-diff="K-3"]'))); await pg.luu(); ok("Số đếm chưa đọc được: báo, không gửi", /chưa đọc được/.test(await e()) && may.ghi.length === n0); await pg.fill('[data-kh-dem="K-3"]', "14"); ok("… khớp", await pg.chu('[data-kh-diff="K-3"]') === "Khớp"); await pg.xem("dem");
    may.chen = () => chu("select public.hh86_kho_xuat_khac(gen_random_uuid(), 'gift', 'K-1', 1, 'Máy khác giả')"); const d0 = soDong(); await pg.luu();
    ok("Có người ghi giữa chừng: không ghi số đếm nào, hiện số mới, giữ số đã gõ", /Kho vừa có người ghi thêm/.test(await e()) && soDong() === d0 + 1 && await pg.o('[data-kh-dem="K-1"]') === "18" && await pg.chu('[data-kh-diff="K-1"]') === "Khớp", [soDong() - d0, await pg.chu("#kho-body")]); await pg.fill('[data-kh-dem="K-1"]', "17,5"); await pg.luu();
    ok("Lưu lại: ba số tồn thành đúng số đếm", (await pg.ba("K-1"))[0] === 17.5 && (await pg.ba("K-2"))[0] === 5.75 && (await pg.ba("K-3"))[0] === 14 && /số đếm của 3 sản phẩm/.test(await bao()) && String(await pg.ba("K-1")) === "17.5,1,16.5", await pg.chu("#kho-body")); await pg.khop("Sau khi đếm", "K-1"); ok("Dòng đếm ghi số đếm và số app", /Đếm được 17,5 kg, app đang ghi 18 kg/.test(await pg.chu("[data-kh-moves]"))); ok("Đã đếm: lần ghi trước đó hết nút bỏ", !await pg.co("[data-kh-void]")); await pg.khop("Sau khi đếm, dư", "K-2");
    await pg.ve(); await pg.moO("dem"); await pg.fill('[data-kh-dem="K-1"]', "17"); const n9 = soDong(); may.cho = 200; await pg.$eval("[data-kh-save]", b => { b.click(); b.click(); }); await pg.yen(); may.cho = 0; ok("Kiểm đếm, bấm Lưu hai lần: một lần đếm (một dòng số đếm, một dòng chênh)", soDong() === n9 + 2 && (await pg.ba("K-1"))[0] === 17);

    // ---------- 8. Cần xem lại kho ----------
    await pg.moO("nhap"); await pg.selectOption("#kh-sku", "K-1"); await pg.fill("#kh-qty", "1"); await pg.luu(); huyGiao(d1, "undo_delivery"); await pg.vao(); const hoi = "[data-kh-asks]";
    ok("Đơn giao trước khi đếm rồi đưa về: hiện câu hỏi có ngày đếm, đơn, khách, hàng; tồn giữ nguyên", /Hàng có về kho sau lần kiểm ngày \d\d\/\d\d\/\d{4} không\?/.test(await pg.chu(hoi)) && /Quán Giả Bờ Kè/.test(await pg.chu(hoi)) && /10 kg Chả mực giả loại 1/.test(await pg.chu(hoi)) && (await pg.ba("K-1"))[0] === 18, await pg.chu("#kho-body")); await pg.xem("canxem");
    n0 = may.ghi.length; await pg.click("[data-kh-later]"); ok("Chưa rõ: không gửi gì, câu hỏi còn đó", may.ghi.length === n0 && await pg.co(hoi) && /Câu hỏi vẫn nằm/.test(await bao())); await pg.click("[data-kh-no]"); await pg.yen(); ok("Không: chuyển xuống mục đã trả lời, tồn giữ nguyên", !await pg.co(hoi) && await pg.co("[data-kh-asked]") && (await pg.ba("K-1"))[0] === 18 && may.ghi.at(-1).than.p_rows[0].answer === "no");
    await pg.click("[data-kh-asked] summary"); await pg.click("[data-kh-asked] [data-kh-yes]"); ok("Đổi sang Có: hỏi lại một lần vì không đổi lại được", /không đổi lại được/.test(await pg.chu("[data-kh-asked]")) && may.ghi.length === n0 + 1); await pg.xem("hoico");
    may.chen = () => chu("select public.hh86_kho_kiem_dem(gen_random_uuid(), '[{\"sku\":\"K-1\",\"counted\":18,\"seen\":18}]')"); await pg.luu(); ok("Có lần đếm mới chen vào: không ghi, báo xem lại", /Kho vừa có người ghi thêm/.test(await e()) && (await pg.ba("K-1"))[0] === 18, await pg.chu("#kho-body")); await pg.luu(); ok("Bấm lại sau khi xem số mới: cộng 10, hết câu hỏi", (await pg.ba("K-1"))[0] === 28 && !await pg.co("[data-kh-asked]"), await pg.chu("#kho-body")); await pg.khop("Sau khi hàng về", "K-1"); ok("Dòng hàng về có tên riêng", /Hàng đã về kho/.test(await pg.chu("[data-kh-moves]"))); await pg.ve();

    // Có người ghi đúng giữa hai câu đọc: màn tự đọc lại, không hiện hai số khác nhau.
    may.chenDoc = () => chu("select public.hh86_kho_xuat_khac(gen_random_uuid(), 'gift', 'K-1', 1, 'Chen giả')"); await pg.khop("Có người ghi giữa hai lần đọc", "K-1");
    // Nhiều biến động: chỉ tải 50 dòng, bấm Xem thêm.
    q(`begin; select set_config('request.jwt.claim.sub', '${U}', true); select public.hh86_kho_xuat_khac(gen_random_uuid(), 'gift', 'K-3', 1, 'Giả ' || i) from generate_series(1, 5) i; select public.hh86_kho_nhap_lo(gen_random_uuid(), 'K-3', 1, 7000) from generate_series(1, 60); commit;`);
    await pg.sp("K-3"); ok("Hơn 50 dòng: hiện 50, ghi rõ còn bao nhiêu", await pg.locator("[data-kh-move]").count() === 50 && /Xem thêm \(\d+ dòng cũ hơn\)/.test(await pg.chu("[data-kh-more]"))); await pg.click("[data-kh-more]"); await pg.yen(); ok("Xem thêm: đủ dòng, hết nút", await pg.locator("[data-kh-move]").count() > 60 && !await pg.co("[data-kh-more]")); ok("Không lỗi trang", !pg.loi.length, pg.loi);
    // Lịch sử thao tác, cuộn chữ khác: tên bảng kho có chữ tiếng Việt.
    await pg.click('.tab[data-screen="report"]'); await pg.click('#report-tools [data-go="history"]'); ok("Lịch sử thao tác: chọn được loại Biến động kho", /Biến động kho/.test(await pg.$eval("#hist-table", x => x.innerText))); await pg.close();

    // ---------- 9. Vai trò ----------
    const kt = { role: "accountant" }, p2 = await moMan(browser, kt); await p2.vao(); ok("Kế toán: thấy ba số, giá vốn, không có nút ghi nào", await p2.co("[data-kh-viewonly]") && !await p2.co("[data-kh-open]")); await p2.xem("ketoan"); await p2.sp("K-1"); ok("Kế toán: trong sản phẩm có giá vốn, không có nút sửa", /Giá vốn 4\d\d\.000/.test(await p2.chu("[data-kh-lots]")) && !await p2.co("[data-kh-lotact], [data-kh-void]")); await p2.close();
    const bh = { role: "sales" }, p3 = await moMan(browser, bh); await p3.vao(); const cb = await p3.chu("#kho-body"); ok("Bán hàng: chỉ thấy số tồn, không giá vốn, không bấm vào được", (await p3.$$eval("[data-kh-ton]", x => x.length)) === 3 && !/Giá vốn|\d\s*[đ₫]|Đã đặt/.test(cb) && !await p3.co("[data-kh-sel], [data-kh-open]"), cb); await p3.xem("banhang"); await p3.close();
    const mk = { role: "marketing" }, p4 = await moMan(browser, mk); ok("Marketing: bốn mục như cũ, không có mục Kho", String(await p4.thanh()) === "Hôm nay,Khách hàng,Nhập đơn,Báo cáo"); await p4.close();

    // ---------- 10. Các bề rộng khác ----------
    for (const [w, h] of [[320, 640], [360, 780], [390, 844], [768, 1024], [1280, 800], [1920, 1080]]) { const x = await moMan(browser, { role: "owner" }, w, h); await x.vao(); await x.xem("kho"); await x.moO("nhap"); await x.xem("nhap"); await x.click("[data-kh-cancel]"); await x.moO("dem"); if (await x.co("[data-kh-ack]")) { await x.xem("nhac"); await x.click("[data-kh-ack]"); } await x.xem("dem"); await x.sp("K-1").catch(async () => { await x.click("[data-kh-cancel]"); await x.sp("K-1"); }); await x.xem("sanpham");
      const th = await x.doThanh(); ok(`${w}: năm mục đúng thứ tự, đủ chữ, không đè nhau, chỉ mục Kho sáng`, String(await x.thanh()) === "Hôm nay,Khách hàng,Nhập đơn,Kho,Báo cáo" && !th.xau.length && th.sang === 1 && await x.getAttribute(".tab.active", "data-screen") === "kho" && th.hang === (w >= 1200 ? 5 : 1), th);
      await x.evaluate(() => { document.getElementById("tab-counts").innerHTML = '<span class="tab-n ap">99+</span><span class="tab-n call">99+</span>'; }); const td = await x.doThanh(); ok(`${w}: hai số đếm 99+ ở Hôm nay không đè chữ`, !td.xau.length && td.soDem === 2, td);
      if (ANH) await x.screenshot({ path: `${ANH}/kho_${w}_thanh.png` });
      await x.click('.tab[data-screen="report"]'); ok(`${w}: Báo cáo không còn nút Kho trùng`, !await x.co('#report-tools [data-go="kho"]') && await x.co('#report-tools [data-go="ncc"]')); ok(`${w}: hàng nút ở Báo cáo một hàng, không tràn`, await x.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("#report-tools button")].every(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= window.innerWidth) && new Set([...document.querySelectorAll("#report-tools button")].map(b => Math.round(b.getBoundingClientRect().top))).size === 1)); if (ANH) await x.screenshot({ path: `${ANH}/kho_${w}_baocao.png` }); await x.close(); }

    // ---------- 11. Giao thẳng từ xưởng, nút trong hồ sơ đơn (chủ duyệt 24/12/2026) ----------
    const moHoSo = async (m, w, h) => { const x = await moMan(browser, Object.assign(m, { hoSo: true }), w, h); x.hoSo = async () => { await x.click('.tab[data-screen="customers"]'); await x.click(`#customer-list li[data-id="${KH}"]`); await x.waitForSelector("#sheet:not([hidden]) .hist"); await x.waitForTimeout(250); };
      x.nut = d => `[data-odirect="${d}"]`; x.gt = async d => { await x.click(x.nut(d)); await x.waitForSelector("[data-gt-line]"); }; x.gui = () => x.click("#oform-save"); x.xacNhan = async () => { await x.waitForTimeout(650); await x.gui(); };
      x.dep = async ten => { const k = await x.evaluate(() => { const g = document.querySelector("#oform:not([hidden]) #oform-body") || document.getElementById("sheet-body"); return { chu: g.innerText, tran: document.documentElement.scrollWidth > innerWidth || g.scrollWidth > g.clientWidth + 1, thap: [...g.querySelectorAll("button.primary, button.secondary, input:not([type=checkbox]), select")].filter(b => b.checkVisibility() && b.getBoundingClientRect().height < 34).map(b => b.id || b.innerText) }; });
        ok(`${w || 390} ${ten}: không chữ lỗi, không tràn`, !XAU.test(k.chu) && !k.tran && !k.thap.length, k); if (ANH) await x.screenshot({ path: `${ANH}/kho_${w || 390}_${ten}.png` }); }; await x.hoSo(); return x; };
    const tt = d => q(`select status from public.orders where id = '${d}'`), no = d => q(`select count(*) || '/' || coalesce(sum(total_outstanding), 0) from public.receivable_balances where order_id = '${d}'`), lan = m => m.ghi.filter(x => x.ten === "hh86_kho_giao_thang");
    { const da = don([["K-1", 3], ["K-4", 2]], today), db = don([["K-4", 1]], today), dc = don([["K-1", 2], ["K-2", 1]], today), dd = don([["K-1", 1]], today), de = don([["K-1", 1]], today);
      const m = { role: "owner" }, x = await moHoSo(m), ncc = JSON.parse(q("select json_agg(id order by name) from public.suppliers")), t1 = ton("K-1"), t2 = ton("K-2");
      ok("Nút Giao thẳng: cạnh Đã giao, chỉ ở đơn có sản phẩm đã bật kho", await x.co(x.nut(da)) && !await x.co(x.nut(db)) && await x.co(`[data-deliver="${db}"]`) && await x.$eval(x.nut(da), b => b.previousElementSibling.hasAttribute("data-deliver"))); await x.dep("hoso");
      await x.gt(da); ok("Ô giao thẳng: chỉ liệt kê dòng đang theo dõi kho, chưa gửi gì", await x.locator("[data-gt-line]").count() === 1 && !lan(m).length); await x.fill("[data-gt-cost]", ""); await x.gui();
      ok("Thiếu giá vốn: báo, không sang màn xem lại", /Nhập giá vốn/.test(await x.chu("#oform-body")) && !await x.co("[data-gt-review]") && !lan(m).length); await x.fill("[data-gt-cost]", "405000"); await x.selectOption("[data-gt-ncc]", ncc[0]); await x.dep("giaothang");
      await x.$eval("#oform-save", b => { b.click(); document.getElementById("oform-save").click(); }); await x.waitForTimeout(150); const rv = await x.chu("#oform-body");
      ok("Xem lại: bấm đúp không thành xác nhận; ghi rõ sang Đã giao, nợ bao nhiêu, xưởng nào, giá nào", await x.co("[data-gt-review]") && !lan(m).length && tt(da) === "confirmed" && /chuyển sang Đã giao và Quán Giả Bờ Kè có thêm khoản nợ/.test(rv) && /405\.000.*Xưởng giả/.test(rv) && /chưa theo dõi kho/.test(rv), rv); await x.dep("xemlai");
      await x.click("[data-gt-back]"); ok("Sửa lại: giữ số đã nhập", await x.inputValue("[data-gt-cost]") === "405.000" && await x.o("[data-gt-ncc]") === ncc[0]); await x.gui(); m.cho = 250; await x.waitForTimeout(650); await x.$eval("#oform-save", b => { b.click(); b.click(); }); await x.waitForSelector("#oform", { state: "hidden" }); m.cho = 0;
      const tong = q(`select grand_total from public.orders where id = '${da}'`), hs = await x.chu("#sheet-body");
      ok("Xác nhận, bấm hai lần: một lệnh, đơn Đã giao, đúng một khoản nợ, tồn kho không đổi", lan(m).length === 1 && tt(da) === "delivered" && no(da) === "1/" + tong && ton("K-1") === t1, [lan(m), tt(da), no(da), ton("K-1"), t1]);
      ok("Lô đúng giá, đúng xưởng; hồ sơ báo đã giao, hết nút", q(`select c.unit_cost || '|' || l.supplier_id from public.stock_lots l join public.stock_lot_costs c on c.lot_id = l.id join public.order_lines o on o.id = l.order_line_id where o.order_id = '${da}'`) === "405000|" + ncc[0] && /Hàng đi thẳng từ xưởng/.test(hs) && !await x.co(x.nut(da)), hs.slice(0, 400)); await x.dep("saukhigiao");
      // Một dòng từ xưởng, một dòng lấy trong kho.
      await x.gt(dc); ok("Giá điền sẵn từ lô gần nhất", (await x.o("#gt-c-0")) !== "" ); await x.fill("#gt-c-0", "410000"); await x.click("#gt-on-1"); ok("Bỏ chọn dòng: ghi rõ lấy hàng trong kho", /Lấy hàng trong kho/.test(await x.chu("[data-gt-line]:nth-child(2)")) && await x.inputValue("#gt-c-0") === "410.000"); await x.click("#gt-on-0"); await x.gui(); ok("Không chọn dòng nào: báo dùng nút Đã giao", /dùng nút Đã giao/.test(await x.chu("#oform-body")));
      await x.click("#gt-on-0"); await x.gui(); await x.xacNhan(); await x.waitForSelector("#oform", { state: "hidden" }); ok("Đơn nửa xưởng nửa kho: chỉ dòng lấy kho bị trừ tồn", ton("K-1") === t1 && ton("K-2") === t2 - 1 && tt(dc) === "delivered", [ton("K-1"), t1, ton("K-2"), t2]);
      // Mất phản hồi sau khi máy chủ đã ghi: khóa ô, gửi lại đúng mã cũ, không giao hai lần.
      m.mat = "sau"; await x.gt(dd); await x.fill("#gt-c-0", "400000"); await x.gui(); await x.xacNhan(); await x.waitForSelector("#oform [data-pend-resend]:not([disabled])"); await x.waitForTimeout(400); ok("Mất phản hồi: ô khóa, chỉ còn Gửi lại và Đóng", /Từ xưởng: Chả mực/.test(await x.chu("[data-pend-bar]")) && /Đã giao · 522\.500/.test(await x.chu("[data-pend-bar]")) && await x.isDisabled("#oform-save") && no(dd).startsWith("1/")); await x.dep("matphanhoi"); const sd = soDong();
      await x.click("#oform [data-pend-resend]"); await x.waitForSelector("#oform", { state: "hidden" }); const g = lan(m).slice(-2); ok("Gửi lại: cùng mã, cùng nội dung, máy chủ không ghi thêm, vẫn một khoản nợ", JSON.stringify(g[0].than) === JSON.stringify(g[1].than) && soDong() === sd && no(dd).startsWith("1/") && ton("K-1") === t1 && /đã giao|giao lúc/.test(await x.chu("#sheet-body")));
      // Mất mạng trước khi tới máy chủ: chưa ghi gì, gửi lại thì ghi đúng một lần.
      m.mat = "truoc"; await x.gt(de); await x.fill("#gt-c-0", "400000"); await x.gui(); await x.xacNhan(); await x.waitForSelector("#oform [data-pend-resend]:not([disabled])"); ok("Lệnh chưa tới máy chủ: đơn vẫn chưa giao", tt(de) === "confirmed"); await x.click("#oform [data-pend-resend]"); await x.waitForSelector("#oform", { state: "hidden" }); ok("Gửi lại: giao đúng một lần", tt(de) === "delivered" && no(de).startsWith("1/"));
      // Người khác bấm Đã giao trước.
      const df = don([["K-1", 1]], today); dongBo(m.T); await x.reload(); await x.waitForSelector("#app-shell:not([hidden])"); await x.hoSo(); m.chen = () => giao(df); await x.gt(df); await x.fill("#gt-c-0", "400000"); await x.gui(); await x.xacNhan(); await x.waitForFunction(() => /không còn ở trạng thái chưa giao/.test(document.getElementById("oform-body").innerText)); ok("Người khác vừa bấm Đã giao: máy chủ từ chối, vẫn một khoản nợ", no(df).startsWith("1/")); await x.click("[data-oclose]"); ok("Hồ sơ: không lỗi trang", !x.loi.length, x.loi);
      // Không đọc được kho.
      m.hongDoc = true; const dg = don([["K-1", 1]], today); dongBo(m.T); await x.reload(); await x.waitForSelector("#app-shell:not([hidden])"); await x.hoSo(); ok("Không đọc được kho: nói rõ, có nút đọc lại, nút Đã giao vẫn dùng được", await x.co("[data-gt-bad]") && await x.co(`[data-deliver="${dg}"]`) && !await x.co(x.nut(dg))); m.hongDoc = false; await x.click("[data-gt-reread]"); await x.waitForSelector(x.nut(dg)); ok("Đọc lại: hiện nút", true); await x.close();
      for (const role of ["accountant", "sales"]) { const y = await moHoSo({ role }); ok(`${role}: không có nút Giao thẳng`, !await y.co("[data-odirect]") && await y.co(".hist")); await y.close();
        const k = goi(role, `select public.hh86_kho_giao_thang(gen_random_uuid(), '${dg}', '[]')`); ok(`${role}: máy chủ chặn giao thẳng`, k.status !== 200 && k.json.message === "HH86_NOT_ALLOWED", k); }
      for (const [w, h] of [[320, 640], [360, 780], [768, 1024], [1280, 800]]) { const y = await moHoSo({ role: "owner" }, w, h); await y.dep("hoso"); await y.gt(dg); await y.dep("giaothang"); await y.fill("#gt-c-0", "400000"); await y.gui(); await y.dep("xemlai"); await y.close(); }
    }
  } catch (er) { hong++; console.log("LỖI bài thử: " + er.stack); }
  await browser.close(); srv.close();
  console.log(`Đạt ${dat}, không đạt ${hong}`); process.exit(hong ? 1 : 0);
})();
