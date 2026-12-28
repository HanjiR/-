// Bài thử "hai máy" (27/12/2026, chủ DUYỆT sửa 27 mục A1–C6; docs/plan.md). Chạy qua scripts/thu_trinh_duyet_hai_may.sh.
// App THẬT, máy chủ PostgreSQL THẬT (cụm tạm) qua scripts/rest_that.cjs. "Máy khác" ghi thẳng vào CSDL bằng đúng vai chủ, trong lúc tấm đang mở trên app.
// Mỗi mục một khách, một đơn, một sản phẩm riêng: mục này hỏng không kéo mục khác. Mỗi mục chạy ở 390 và 1440. Mọi tên, số tiền là dữ liệu giả.
const { chromium } = require("playwright");
const crypto = require("crypto");
const { taoMay, today, ad, U: U0 } = require("./mock_bo_cuc.cjs");
const moCua = require("./rest_that.cjs");
if (!process.env.PG_PSQL) { console.log("BỎ QUA: chạy qua bash scripts/thu_trinh_duyet_hai_may.sh"); process.exit(77); }
const PORT = Number(process.env.CONG) || 8861, MUC = (process.env.MUC || "").split(",").filter(Boolean), KHO = (process.env.KHO || "390,1440").split(",").map(Number);
const U = U0;
const cua = moCua(JSON.parse(process.env.PG_PSQL)), { js } = cua, q = cua.q, so = async sql => Number(await q(sql));
const uid = () => crypto.randomUUID(), HAI_LAN = "KHÔNG ĐẠT: ";
let dat = 0, hong = 0, nay = "";
const ket = {};   // mục -> { dat, hong }
const ok = (ten, c, d) => { const k = ket[nay.split(" ")[0]] = ket[nay.split(" ")[0]] || { dat: 0, hong: 0 };
  if (c) { dat++; k.dat++; } else { hong++; k.hong++; console.log(`${HAI_LAN}${nay}: ${ten}${d === undefined ? "" : " " + JSON.stringify(d).slice(0, 420)}`); } };
const XAU = /\[object|undefined|\bnull\b|NaN|\b(?:goc|kho|gt|rg|ncc|pend|dup|error|common|recon|late|adj|bcheck)\.[A-Za-z_.]+/;

// Máy khác: đúng vai chủ, đúng mọi chốt. Bị từ chối thì bài thử dựng sai: dừng mục.
const may2 = async sql => { const r = await cua.goi(U, sql); if (r.status !== 200) throw new Error("máy khác: " + JSON.stringify(r.json) + " " + sql.slice(0, 200)); return r.json; };
const ghi = sql => may2(`with x as (${sql} returning 1) select json_build_object('n', count(*)) from x`);
let n = 0;
const themSp = async (tonDau, gia = 50000) => { const s = "H-" + (++n); await q(`insert into public.products (sku, name, base_unit) values ('${s}', 'Hàng giả ${n}', 'kg')`);
  if (tonDau !== undefined) await may2(`select public.hh86_kho_bat(gen_random_uuid(), '${s}', '${tonDau ? `[{"qty":${tonDau},"cost":${gia}}]` : "[]"}')`); return s; };
const themNcc = async (no = 0) => { const t = "Xưởng giả " + (++n); await may2(`select public.hh86_ncc_them(gen_random_uuid(), '${t}', null, '${ad(today, -40)}', ${no}, ${no ? "'Giấy giả'" : "null"})`); return { ten: t, id: await q(`select id from public.suppliers where name = '${t}'`) }; };
// dong: [[sku, kg, giá]]. them: { giao: đã giao, ngay, coc }
async function themDon(dong, them = {}) {
  const kh = uid(), id = uid(), l = dong.map(() => uid()), ten = "Khách giả " + (++n);
  await q(`insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('${kh}', 'H-${n}', '${ten}', 'g', '${U}', '0900 000 001', 'active')`);
  await ghi(`insert into public.orders (id, customer_id, status, delivery_on) values ('${id}', '${kh}', 'draft', '${them.ngay || today}')`);
  for (const [i, [sku, kg, gia]] of dong.entries()) await ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${l[i]}', '${id}', '${sku}', ${kg}, ${gia}, 'manual')`);
  await ghi(`update public.orders set status = 'confirmed' where id = '${id}'`); if (them.giao) await giao(id);
  return { id, kh, ten, l };
}
const giao = id => ghi(`update public.orders set status = 'delivered' where id = '${id}'`);
const huyGiao = (id, viec) => ghi(`insert into public.delivery_reversals (order_id, kind, reason, status) values ('${id}', '${viec}', 'Giả', 'approved')`);
const themDong = (d, sku, kg, gia) => ghi(`insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('${d.id}', '${sku}', ${kg}, ${gia}, 'manual')`);
const dong = async (d, i) => q(`select trim_scale(qty_ordered) || ' x ' || unit_price from public.order_lines where id = '${d.l[i]}'`);
const cotDon = (d, c) => q(`select ${c} from public.orders where id = '${d.id}'`);
const no = d => so(`select coalesce(sum(total_outstanding), 0) from public.receivable_balances where customer_id = '${d.kh}'`);
const ton = sku => so(`select coalesce(sum(qty), 0) from public.stock_moves where sku = '${sku}'`);

(async () => {
  await q(`insert into auth.users (id, email) values ('${U}', 'chu@vidu.test'); insert into public.profiles (id, full_name, role) values ('${U}', 'Chủ (giả)', 'owner');
    insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g', 'Nhóm giả', 7, 7)`);
  const srv = taoMay(); await new Promise(r => srv.listen(PORT, r)); const browser = await chromium.launch();

  // p.xen: (ten, pt, than) => câu trả lời thay cho máy chủ (chưa ghi), hoặc Promise để giữ lệnh, hoặc null. p.sau: như vậy nhưng SAU khi máy chủ đã làm xong.
  async function mo(w, U = U0) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, locale: "vi-VN" }), p = await ctx.newPage();
    p.on("close", () => ctx.close().catch(() => null)); p.loi = []; p.on("pageerror", e => p.loi.push(e.message)); p.lan = []; p.xen = p.sau = null; p.bay = p.cho = 0;   // lệnh đang bay, lệnh bài thử đang giữ
    await p.route("https://mock.supabase.co/**", async rt => {
      const u = new URL(rt.request().url());
      if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
      if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
      const x = cua.xuLy(rt), ghiNao = (x.pt !== "GET" && !u.pathname.includes("/rpc/")) || /^hh86_(ghi|kho_(?!xem|mo|con_ban|don|ton|dong)|ncc_(?!xem|mo)|bo_)/.test(x.ten);
      p.bay++;
      try {
        const thay = p.xen && await p.xen(x.ten, x.pt, x.than); if (thay) return await cua.tra(rt, thay).catch(() => null);
        const kq = await x.chay(U); if (ghiNao) p.lan.push({ ten: x.ten, pt: x.pt, than: x.than, kq });
        const doi = p.sau && await p.sau(x.ten, x.pt, x.than); return await cua.tra(rt, doi || kq).catch(() => null);
      } finally { p.bay--; }
    });
    await p.addInitScript(U => { const n = Math.floor(Date.now() / 1000);
      localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: U } })); }, U);
    await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 }); p.setDefaultTimeout(8000);
    p.co = s => p.locator(s).count().then(x => x > 0); p.chu = async s => (await p.locator(s).allInnerTexts()).join("\n");
    p.khoa = async s => !await p.co(s) || await p.locator(s).first().isDisabled();
    // Hết gửi, hết tải.
    p.yen = async () => { for (let lang = 0, i = 0; lang < 4 && i < 400; i++) { await p.waitForTimeout(30); lang = p.bay - p.cho <= 0 ? lang + 1 : 0; } };
    p.moLai = async () => { await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector("#app-shell:not([hidden])", { timeout: 15000 }); };   // tải lại app: thấy khách, đơn vừa dựng
    p.ho = async d => { await p.moLai(); await p.click('.tab[data-screen="customers"]'); await p.fill("#customer-search", d.ten).catch(() => null); await p.click(`#customer-list [data-id="${d.kh}"]`); await p.waitForSelector("#sheet-body"); };
    p.bam = async s => { await p.locator(s).first().click(); };
    // Lưu tấm đơn. Nút khóa thì thôi (đúng ý mã mới), trả false.
    p.luu = async (s = "#oform-save") => { if (await p.khoa(s)) return false; if (await p.co("[data-gt-review]")) await p.waitForTimeout(900); await p.bam(s); await p.yen(); await p.luuHet(s); return true; };   // xem lại giao thẳng: app bỏ cú bấm quá nhanh
    // Máy chậm: giữa lần kiểm cuối và lệnh ghi, hay lúc tải số mới, có quãng không gọi mạng nên yen() tưởng đã xong. Chờ nút Lưu hết "Đang lưu…" và ô hết chờ tải.
    p.luuHet = async s => { await p.waitForFunction(x => { const b = document.querySelector(x), f = document.getElementById("oform"); return document.getElementById("dup-ask") || !b || (f && f.hidden) || !/Đang (lưu|tải)/.test(b.textContent); }, s, { timeout: 20000 }).catch(() => null); await p.yen(); };
    p.daXem = async () => { for (const s of ["[data-goc-seen]", "[data-kh-seen]", "[data-nc-seen]", "[data-bseen]"]) if (await p.co(s)) { await p.bam(s); return true; } return false; };
    p.sach = async ten => { if (process.env.ANH) await p.screenshot({ path: `${process.env.ANH}/${nay.replace(/\W+/g, "_")}${ten.replace(/\s/g, "_")}.png` }); ok(`${ten}: không lỗi trang, không chữ lỗi, không tràn ngang`, !p.loi.length && !XAU.test(await p.chu("#oform-body, #kho-body, #ncc-body, #sheet-body")) && !await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), [p.loi, (await p.chu("#oform-body, #kho-body, #ncc-body")).match(XAU)]); };
    return p;
  }
  // Giữ lệnh khớp điều kiện tới khi gọi tha(). tra: câu trả lời thay (tùy chọn).
  function giu(p, khop, tra) { let tha; const c = new Promise(r => { tha = r; }), cu = p.xen; let mot = true; p.xen = async (...a) => { if (mot && khop(...a)) { mot = false; p.cho++; await c; p.cho--; return tra || null; } return cu ? cu(...a) : null; }; return () => { p.xen = cu; tha(); }; }
  // Một lần tải lại NỀN trong lúc tấm đang mở: lần "Khớp" ở hồ sơ trả lời muộn. Gọi trước khi mở tấm; hàm trả về thả nó ra và chờ app tải xong.
  async function taiNen(p) { const tha = giu(p, (t, pt) => t === "balance_checks" && pt === "POST"); await p.bam("[data-bok]"); return async () => { tha(); await p.yen(); }; }
  const mot = (p, khop, tra) => { let het = false; p.xen = (...a) => !het && khop(...a) ? (het = true, tra) : null; };   // thay đúng một câu trả lời
  const LOI = { status: 400, json: { code: "P0001", message: "máy chủ giả từ chối", details: null, hint: null } }, CONG_HONG = { status: 504, json: { message: "hết giờ" } };
  const vaoKho = async p => { await p.click('.tab[data-screen="kho"]'); await p.waitForSelector("#kho-body [data-kh-list], #kho-body [data-kh-lots]"); await p.yen(); };
  const vaoNcc = async (p, ten) => { await p.click('.tab[data-screen="report"]'); await p.click('#report-tools [data-go="ncc"]'); await p.click(`#ncc-body [data-nc-sel]:has-text("${ten}")`); await p.waitForSelector("[data-nc-debt]"); await p.yen(); };
  const nhac = async p => { await p.waitForSelector("[data-kh-ack], [data-kh-dem]"); for (let i = 0; i < 40 && !await p.co("[data-kh-dem]"); i++) { await p.evaluate(() => { const b = document.querySelector("[data-kh-ack]"); if (b) { b.disabled = false; b.click(); } }); await p.waitForTimeout(200); } await p.waitForSelector("[data-kh-dem]"); };   // nhắc đơn chưa bấm giao của các mục khác
  const coGoc = async (p, a, b) => { const c = await p.chu("[data-goc-moved], [data-kh-moved], [data-nc-moved], [data-bcheck-moved]"); return a.test(c) && b.test(c); };

  const CA = {
    A1: async p => {
      const a = await themSp(), b = await themSp(), d = await themDon([[a, 5, 100000], [b, 2, 120000]]); await p.ho(d); await p.bam(`[data-oedit="${d.id}"]`);
      await ghi(`update public.order_lines set qty_ordered = 8 where id = '${d.l[0]}'`); await p.fill('[data-oprice="0"]', "110000"); await p.luu();
      ok("Máy khác sửa 5 → 8 kg, máy này chỉ đổi giá: không đè 8 kg", await dong(d, 0) === "8 x 100000", await dong(d, 0));
      ok("… báo cũ → mới, khóa Lưu, giữ giá đã gõ", await coGoc(p, /trước 5 kg/, /nay 8 kg/) && await p.khoa("#oform-save") && await p.co('[data-oprice="0"]') && /110.?000/.test(await p.inputValue('[data-oprice="0"]')), await p.chu("#oform-body"));
      await p.sach("Sửa đơn"); await p.daXem(); await p.luu(); ok("… xem rồi lưu: 8 kg × 110.000", await dong(d, 0) === "8 x 110000", await dong(d, 0));
      // Lưu lần hai không đè ngày giao, chiết khấu không chạm.
      const e = await themDon([[a, 5, 100000]]), mai = ad(today, 3); await p.ho(e); await p.bam(`[data-oedit="${e.id}"]`); await p.fill('[data-oprice="0"]', "90000");
      await ghi(`update public.orders set delivery_on = '${mai}', discount_total = 20000 where id = '${e.id}'`); mot(p, (t, pt) => pt === "PATCH", LOI); await p.luu(); await p.daXem(); await p.luu();
      ok("Lưu lần hai: giá đã sửa, ngày giao và chiết khấu máy khác còn nguyên", await dong(e, 0) === "5 x 90000" && await cotDon(e, "delivery_on || ' ' || discount_total") === mai + " 20000", [await dong(e, 0), await cotDon(e, "delivery_on || ' ' || discount_total")]);
      const f = await themDon([[a, 5, 100000]]); await p.ho(f); await p.bam(`[data-oedit="${f.id}"]`); await p.fill('[data-oqty="0"]', "6"); await p.fill("#oedit-discount", "10000"); await p.luu(); ok("Không ai chen: lưu một lần là xong", await dong(f, 0) === "6 x 100000" && await cotDon(f, "discount_total") === "10000" && await p.$eval("#oform", x => x.hidden), await p.chu("#oform-body"));
    },
    A2: async p => {
      const a = await themSp(), b = await themSp(), d = await themDon([[a, 5, 100000], [b, 2, 120000]]), gv = (i, g) => ghi(`insert into public.order_line_costs (order_line_id, unit_cost, source, note) values ('${d.l[i]}', ${g}, 'owner', 'Giả')`), xem = i => q(`select unit_cost from public.order_line_costs where order_line_id = '${d.l[i]}' order by id desc limit 1`);
      await gv(0, 50000); await gv(1, 70000); await p.ho(d); await p.bam(`[data-oprofit="${d.id}"]`).catch(() => null); await p.bam(`[data-ocost="${d.id}"]`); await gv(0, 60000); await p.fill(`[data-ccost="${d.l[1]}"]`, "75000");
      mot(p, (t, pt) => t === "order_line_costs" && pt === "POST", LOI); await p.luu(); const c = await coGoc(p, /trước 50[.,]000/, /nay 60[.,]000/);
      ok("Máy khác đổi giá vốn dòng A: báo cũ → mới, giữ giá B đã gõ", c && /75.?000/.test(await p.inputValue(`[data-ccost="${d.l[1]}"]`)), await p.chu("#oform-body")); await p.sach("Giá vốn"); await p.daXem(); await p.luu();
      ok("Lưu: B thành 75.000, A vẫn là 60.000 của máy khác", await xem(0) === "60000" && await xem(1) === "75000", [await xem(0), await xem(1)]);
    },
    A3: async p => {
      const a = await themSp(10), b = await themSp(10), x = await themNcc(), d = await themDon([[a, 5, 100000]]); await p.ho(d); const tha = await taiNen(p); await p.bam(`[data-odirect="${d.id}"]`); await p.waitForSelector("[data-gt-cost]");
      await p.fill("[data-gt-cost]", "77000"); await p.selectOption("[data-gt-ncc]", { label: x.ten }); await themDong(d, b, 3, 120000); await tha(); const chu = await p.chu("#oform-body");
      ok("Dòng mới từ máy khác: hiện, bắt chọn nơi lấy hàng, không ghi là chưa theo dõi kho", await p.co("[data-gt-src]") && !/chưa theo dõi kho/.test(chu), chu); ok("… giữ giá và xưởng đã nhập ở dòng cũ", /77.?000/.test(await p.inputValue("[data-gt-cost]")) && await p.$eval("[data-gt-ncc]", e => e.selectedOptions[0].textContent) === x.ten);
      await p.sach("Giao thẳng"); await p.daXem(); await p.luu(); await p.luu(); ok("Chưa chọn thì không giao, không trừ kho", await cotDon(d, "status") === "confirmed" && await ton(b) === 10, [await cotDon(d, "status"), await ton(b)]);
      if (!await p.co("[data-gt-src]")) return; await p.selectOption("[data-gt-src]", "kho"); await p.luu(); await p.luu(); ok("Chủ động chọn lấy trong kho: giao được, kho trừ 3, xưởng nợ 385.000", await cotDon(d, "status") === "delivered" && await ton(b) === 7 && await ton(a) === 10 && await so(`select sum(amount) from public.supplier_moves where supplier_id = '${x.id}'`) === 385000, [await cotDon(d, "status"), await ton(b), await p.chu("#oform-body")]);
    },
    A4: async p => {
      const a = await themSp(), b = await themSp(), d = await themDon([[a, 5, 100000], [b, 3, 120000]], { giao: true }); await p.ho(d); const tha = await taiNen(p); await p.bam(`[data-oadj="${d.id}"]`); await p.click('[data-okind="short"]'); await p.selectOption("#oadj-line", d.l[1]); await p.fill("#oadj-qty", "1"); await p.fill("#oadj-reason", "Giả");
      await huyGiao(d.id, "undo_delivery"); await ghi(`update public.order_lines set removed_at = now() where id = '${d.l[1]}'`); await giao(d.id); await tha();
      ok("Dòng đang chọn bị bỏ ở máy khác: ô chọn để trống, số đã gõ còn nguyên", await p.inputValue("#oadj-line") === "" && await p.inputValue("#oadj-qty") === "1", [await p.inputValue("#oadj-line"), d.l[0]]); await p.luu();
      const dc = () => so(`select count(*) from public.order_adjustments where order_line_id = '${d.l[0]}'`); ok("Bấm Lưu: không ghi sang dòng đầu", await dc() === 0, await dc()); await p.sach("Điều chỉnh");
      if (await p.inputValue("#oadj-line")) return; await p.selectOption("#oadj-line", d.l[0]); await p.daXem(); await p.luu(); ok("Chọn lại dòng rồi lưu: ghi đúng một dòng", await dc() === 1, await p.chu("#oform-body"));
    },
    A5: async p => {
      const traHang = d => ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason_code, reason, status) values ('${d.l[0]}', 'return', -1, 'other', 'Giả', 'approved')`);   // có trả hàng mới có cước hoàn
      const a = await themSp(), d = await themDon([[a, 5, 100000]], { giao: true }); await traHang(d); const dem = () => so(`select count(*) from public.return_shippings where order_id = '${d.id}'`);
      const nhap = async () => { await p.bam(`[data-oship="${d.id}"]`); await p.selectOption("#of-shipcase", "shop_absorbed"); await p.fill("#of-shipamount", "30000"); await p.click('[data-oshipm="cash"]'); };
      // Cổng trả 504 ngay, máy chủ ghi xong 700 ms sau: lượt tải lại đầu tiên chưa thấy dòng.
      let lan = 0; await p.route("**/rest/v1/return_shippings?*", async rt => { if (rt.request().method() !== "POST" || lan++) return rt.fallback(); const x = cua.xuLy(rt); setTimeout(() => x.chay(U), 700); return cua.tra(rt, CONG_HONG); });
      await p.ho(d); await nhap(); await p.luu(); await p.waitForTimeout(900); if (await p.co("[data-pend-resend]")) { await p.bam("[data-pend-resend]"); await p.yen(); } else { if (await p.co("[data-oship]") && await p.$eval("#oform", e => e.hidden)) await nhap(); await p.luu(); }
      ok("504 rồi ghi lại cước hoàn: một dòng", await dem() === 1, await dem()); await p.sach("Cước");
      const e = await themDon([[a, 5, 100000]], { giao: true }); await traHang(e); await p.ho(e); await p.bam(`[data-oship="${e.id}"]`); await p.selectOption("#of-shipcase", "shop_absorbed"); await p.fill("#of-shipamount", "30000"); await p.click('[data-oshipm="cash"]'); await p.luu(); ok("Bình thường: một dòng, đóng tấm", await so(`select count(*) from public.return_shippings where order_id = '${e.id}'`) === 1 && await p.$eval("#oform", x => x.hidden));
      const f = await themDon([[a, 5, 100000]]); lan = 0; await p.unroute("**/rest/v1/return_shippings?*"); await p.route("**/rest/v1/return_shippings?*", async rt => { if (rt.request().method() !== "POST" || lan++) return rt.fallback(); await cua.xuLy(rt).chay(U); return cua.tra(rt, CONG_HONG); });
      await p.ho(f); await p.bam(`[data-ocancel="${f.id}"]`); await p.selectOption("#of-code", "no_answer"); await p.click('[data-ockind="failed_delivery"]'); await p.selectOption("#of-shipcase", "shop_absorbed"); await p.fill("#of-shipamount", "20000"); await p.click('[data-oshipm="cash"]'); await p.luu();
      if (await p.co("[data-pend-resend]")) { await p.bam("[data-pend-resend]"); await p.yen(); } ok("Hủy đơn kèm cước gặp 504: đơn hủy, một dòng cước, gửi lại được y nguyên", await cotDon(f, "status") === "cancelled" && await so(`select count(*) from public.return_shippings where order_id = '${f.id}'`) === 1 && p.lan.filter(x => x.ten === "return_shippings").length >= 1, [await cotDon(f, "status"), await p.chu("#oform-body")]);
    },
    A6: async p => {
      const a = await themSp(10), d = await themDon([[a, 4, 100000]], { giao: true }); await may2(`select public.hh86_kho_kiem_dem(gen_random_uuid(), '[{"sku":"${a}","counted":6,"seen":6}]')`); await huyGiao(d.id, "undo_delivery");
      await vaoKho(p); const hang = `[data-kh-ask]:has-text("${d.ten}")`; await p.bam(`${hang} [data-kh-yes]`); await p.waitForSelector("[data-kh-save]"); await may2(`select public.hh86_kho_kiem_dem(gen_random_uuid(), '[{"sku":"${a}","counted":10,"seen":6}]')`);
      await p.luu("[data-kh-save]"); await p.luu("[data-kh-save]"); ok("Máy khác đã đếm 10 (gồm hàng về), bấm Có hai lần: tồn vẫn 10, không thành 14", await ton(a) === 10, await ton(a)); const chu = await p.chu("#kho-body");
      ok("… câu trả lời bị bỏ, báo rõ lần đếm mới, câu hỏi còn để trả lời lại", !await p.co("[data-kh-save]") && /vừa được đếm lại/.test(chu) && await p.co(`${hang} [data-kh-no]`), chu.slice(0, 400)); await p.sach("Hàng về kho");
      if (await p.co(`${hang} [data-kh-no]`)) { await p.bam(`${hang} [data-kh-no]`); await p.yen(); ok("… trả lời lại Không: ghi được, tồn 10", await ton(a) === 10 && !await p.co(`[data-kh-asks] ${hang}`)); }
    },
    A7: async p => {
      const x = await themNcc(1000000), con = () => so(`select sum(amount) from public.supplier_moves where supplier_id = '${x.id}'`); await vaoNcc(p, x.ten); await p.click('[data-nc-open="pay"]'); await p.click("[data-nc-all]"); await p.click('[data-nc-method="cash"]');
      await may2(`select public.hh86_ncc_ghi(p_op => gen_random_uuid(), p_supplier => '${x.id}', p_kind => 'payment', p_amount => 400000, p_on => '${today}', p_method => 'transfer', p_note => 'Giả', p_seen => 1000000, p_dup_ok => false)`); await p.luu("[data-nc-save]"); await p.luu("[data-nc-save]");
      ok("Trả hết 1.000.000 khi máy khác vừa trả 400.000: không trả quá, còn nợ 600.000", await con() === 600000, await con()); ok("… báo nợ cũ → mới, khóa Lưu", await coGoc(p, /trước 1[.,]000[.,]000/, /nay 600[.,]000/) && await p.khoa("[data-nc-save]"), await p.chu("#ncc-body")); await p.sach("Trả xưởng");
      await p.daXem(); ok("… xem rồi: số đã gõ còn nguyên, vẫn báo trả dư như quy tắc cũ", /1.?000.?000/.test(await p.inputValue("#nc-amount")) && /trả trước/.test(await p.chu("#nc-over"))); await p.click("[data-nc-all]"); await p.luu("[data-nc-save]"); ok("… bấm Trả hết theo số mới: hết nợ", await con() === 0, await con());
    },
    A8: async p => {
      const a = await themSp(10), nhap = kg => may2(`select public.hh86_kho_nhap_lo(gen_random_uuid(), '${a}', ${kg}, 50000)`), o = `[data-kh-dem="${a}"]`; await vaoKho(p); await p.click('[data-kh-open="dem"]'); await p.yen(); await nhac(p); await p.fill(o, "9"); await nhap(5); await p.luu("[data-kh-save]"); await p.luu("[data-kh-save]");
      ok("Gõ đếm 9 khi thấy tồn 10, máy khác vừa nhập 5: không ghi lặng 9 trên tồn 15", await ton(a) === 15, await ton(a)); ok("… báo tồn cũ → mới, khóa Lưu, giữ số 9", await coGoc(p, /trước 10 kg/, /nay 15 kg/) && await p.khoa("[data-kh-save]") && await p.inputValue(o) === "9", await p.chu("[data-kh-form]")); await p.sach("Kiểm đếm");
      await p.daXem(); await p.fill(o, "14"); await p.luu("[data-kh-save]"); ok("… xem rồi sửa 14, lưu được", await ton(a) === 14, await ton(a));
      // Tấm đang đọc lại lúc mở.
      const tha = giu(p, t => t === "hh86_kho_xem"); await p.click('[data-kh-open="dem"]'); await nhac(p); await p.fill(o, "13"); await nhap(4); tha(); await p.yen(); await p.luu("[data-kh-save]");
      ok("Gõ trong lúc tấm đang đọc lại, tồn đổi 14 → 18: phải xem lại, chưa ghi", await ton(a) === 18 && await coGoc(p, /trước 14 kg/, /nay 18 kg/), [await ton(a), await p.chu("[data-kh-form]")]);
    },
    A9: async p => {
      const a = await themSp(10), x = await themNcc(); await may2(`select public.hh86_kho_vay(gen_random_uuid(), '${a}', 6, 'Bên giả ${n}')`); const lot = await q(`select id from public.stock_lots where sku = '${a}' and source = 'borrow'`), mua = () => so(`select coalesce(sum(amount), 0) from public.supplier_moves where supplier_id = '${x.id}'`);
      await vaoKho(p); await p.bam(`[data-kh-loanact="mua"][data-lot="${lot}"]`); await p.selectOption("#kh-ncc", { label: x.ten }); await p.fill("#kh-cost", "50000"); await may2(`select public.hh86_kho_tra_vay(gen_random_uuid(), '${lot}', 2)`); await p.luu("[data-kh-save]"); await p.luu("[data-kh-save]");
      ok("Vay 6 kg thành mua, máy khác vừa trả 2 kg: không lặng lẽ ghi 4 kg", await mua() === 0, await mua()); ok("… báo 6 kg → 4 kg, khóa Lưu, giữ giá", await coGoc(p, /trước 6 kg/, /nay 4 kg/) && await p.khoa("[data-kh-save]") && /50.?000/.test(await p.inputValue("#kh-cost")), await p.chu("[data-kh-loans]")); await p.sach("Vay thành mua");
      await p.daXem(); await p.luu("[data-kh-save]"); ok("… xem rồi lưu: nợ xưởng 200.000", await mua() === 200000, await mua());
    },
    B1: async p => {
      const a = await themSp(10, 60000), lot = await q(`select id from public.stock_lots where sku = '${a}'`), gia = () => q(`select cost from public.stock_lots where id = '${lot}'`), giaXem = async () => (await may2(`select public.hh86_kho_mo('${a}', 50)`)).lo[0].cost; await vaoKho(p); await p.click(`[data-kh-sel="${a}"]`); await p.yen(); await p.bam(`[data-kh-lotact="gia"][data-lot="${lot}"]`);
      await p.fill("#kh-cost", "70000"); await p.fill("#kh-note", "Giả"); await may2(`select public.hh86_kho_sua_gia_lo(gen_random_uuid(), '${lot}', 65000, 'Máy khác')`); await p.luu("[data-kh-save]"); void gia;
      ok("Máy khác vừa sửa giá lô thành 65.000: không đè 70.000", Number(await giaXem()) === 65000, await giaXem()); ok("… báo giá cũ → mới, khóa Lưu, giữ 70.000", await coGoc(p, /trước 60[.,]000/, /nay 65[.,]000/) && await p.khoa("[data-kh-save]") && /70.?000/.test(await p.inputValue("#kh-cost")), await p.chu("#kho-body")); await p.sach("Giá lô");
      await p.daXem(); await p.luu("[data-kh-save]"); ok("… xem rồi lưu: 70.000", Number(await giaXem()) === 70000, await giaXem());
    },
    B2: async p => {
      const a = await themSp(10), b = await themSp(), x = await themNcc(), d = await themDon([[a, 4, 500000]]); await may2(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${d.id}', '[{"line_id":"${d.l[0]}","cost":400000,"supplier_id":"${x.id}"}]', thu.thay('${d.id}'))`);
      await ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${d.l[0]}', 'wrong_item', '${a}', 500000, -1, 'Giả', 'approved'), ('${d.l[0]}', 'wrong_item', '${b}', 450000, 1, 'Giả', 'approved')`); const mon = await q(`select max(id) from public.supplier_items`), gia = () => q(`select unit_cost from public.supplier_items where id = ${mon}`);
      await vaoNcc(p, x.ten); await p.bam(`[data-nc-price="${mon}"]`); ok("Ô giá ghi rõ chưa có giá", /Chưa có giá/.test(await p.chu("[data-nc-form]"))); await p.fill("#nc-amount", "250000"); await may2(`select public.hh86_ncc_gia(gen_random_uuid(), ${mon}, 300000, null)`); await p.luu("[data-nc-save]"); const chu = await p.chu("#ncc-body");
      ok("Máy khác đã điền 300.000: không đè, không báo sai ý là thiếu lý do", !/Chưa ghi[^\n]*lý do/.test(chu) && !/: Phải ghi lý do/.test(chu) && /300[.,]000/.test(await p.chu("[data-nc-form]")), chu.slice(0, 400)); ok("… báo trước không có, nay 300.000, khóa Lưu, giữ 250.000", await coGoc(p, /trước không có/, /nay 300[.,]000/) && await p.khoa("[data-nc-save]") && /250.?000/.test(await p.inputValue("#nc-amount")), await p.chu("[data-nc-form]")); await p.sach("Giá mua"); void gia;
      await p.daXem(); await p.fill("#nc-note", "Giả"); await p.luu("[data-nc-save]"); ok("… xem, ghi lý do rồi lưu: 250.000", /250[.,]000|Đã ghi/.test(await p.chu("#ncc-body")) && !await p.co("[data-nc-form]"), await p.chu("#ncc-body"));
    },
    B3: async p => {
      const a = await themSp(10), x = await themNcc(), d = await themDon([[a, 5, 100000]]); await p.ho(d); await p.bam(`[data-odirect="${d.id}"]`); await p.waitForSelector("[data-gt-cost]"); await p.fill("[data-gt-cost]", "77000"); await p.selectOption("[data-gt-ncc]", { label: x.ten }); await p.fill("[data-gt-exp]", ad(today, 30)); await p.luu();
      await ghi(`update public.order_lines set qty_ordered = 6 where id = '${d.l[0]}'`); await p.luu(); await p.waitForSelector("[data-gt-cost]").catch(() => null);
      ok("Bị từ chối vì đơn vừa đổi: giữ giá 77.000, xưởng, hạn dùng đã nhập", /77.?000/.test(await p.inputValue("[data-gt-cost]")) && await p.$eval("[data-gt-ncc]", e => e.selectedOptions[0].textContent) === x.ten && await p.inputValue("[data-gt-exp]") === ad(today, 30), await p.chu("#oform-body"));
      ok("… báo 5 kg → 6 kg, chưa giao", await coGoc(p, /trước 5 kg/, /nay 6 kg/) && await cotDon(d, "status") === "confirmed", await p.chu("#oform-body")); await p.sach("Giao thẳng"); await p.daXem(); await p.luu(); await p.luu(); ok("… xem rồi giao: nợ xưởng 462.000", await so(`select coalesce(sum(amount), 0) from public.supplier_moves where supplier_id = '${x.id}'`) === 462000, await p.chu("#oform-body"));
    },
    B4: async p => {
      const a = await themSp(10), lot = await q(`select id from public.stock_lots where sku = '${a}'`); await vaoKho(p); await p.click(`[data-kh-sel="${a}"]`); await p.yen(); await p.bam(`[data-kh-lotact="gia"][data-lot="${lot}"]`); await p.fill("#kh-cost", "71000"); await p.fill("#kh-note", "Lý do dài đã gõ");
      let tha = giu(p, t => t === "hh86_kho_sua_gia_lo", LOI); await p.bam("[data-kh-save]"); await p.waitForTimeout(80); if (!await p.khoa("[data-kh-back]")) await p.bam("[data-kh-back]"); await p.waitForTimeout(80); tha(); await p.yen(); if (await p.co(`[data-kh-sel="${a}"]`)) { await p.click(`[data-kh-sel="${a}"]`); await p.yen(); }
      ok("Kho: đang lưu thì không chuyển màn được, lưu hỏng còn nguyên nội dung", await p.co("#kh-note") && await p.inputValue("#kh-note") === "Lý do dài đã gõ", (await p.chu("#kho-body")).slice(0, 300)); await p.sach("Kho");
      const x = await themNcc(500000); await vaoNcc(p, x.ten); await p.click('[data-nc-open="pay"]'); await p.fill("#nc-amount", "123000"); await p.fill("#nc-note", "Ghi chú đã gõ"); await p.click('[data-nc-method="cash"]'); tha = giu(p, t => t === "hh86_ncc_ghi", LOI); await p.bam("[data-nc-save]"); await p.waitForTimeout(80); if (!await p.khoa("[data-nc-back]")) await p.bam("[data-nc-back]"); await p.waitForTimeout(80); tha(); await p.yen();
      if (await p.co(`[data-nc-sel]:has-text("${x.ten}")`)) { await p.click(`[data-nc-sel]:has-text("${x.ten}")`); await p.yen(); } ok("Nhà cung cấp: cũng vậy", await p.co("#nc-note") && await p.inputValue("#nc-note") === "Ghi chú đã gõ", (await p.chu("#ncc-body")).slice(0, 300)); await p.sach("NCC");
    },
    B5: async p => {
      const a = await themSp(), b = await themSp(), d = await themDon([[a, 5, 100000]]); await p.ho(d); const tha = await taiNen(p); if (!await p.co(`[data-ocost="${d.id}"]`)) await p.bam(`[data-oprofit="${d.id}"]`); await p.bam(`[data-ocost="${d.id}"]`); await p.fill(`[data-ccost="${d.l[0]}"]`, "55000"); await themDong(d, b, 3, 120000); await tha();
      await p.luu(); ok("Máy khác thêm dòng: tấm giá vốn không lỗi, không kẹt Đang lưu", !p.loi.length && !/reading|Đang lưu/.test(await p.chu("#oform-body")), [p.loi, await p.chu("#oform-body")]); ok("… hiện dòng mới, giữ 55.000 đã gõ", await p.locator("[data-ccost]").count() === 2 && /55.?000/.test(await p.inputValue(`[data-ccost="${d.l[0]}"]`)));
      await p.daXem(); await p.luu(); ok("… xem rồi lưu được giá vốn dòng A", await q(`select unit_cost from public.order_line_costs where order_line_id = '${d.l[0]}' order by id desc limit 1`) === "55000", await p.chu("#oform-body")); await p.sach("Giá vốn");
    },
    B6: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]], { giao: true }), dem = () => so(`select count(*) from public.balance_checks where customer_id = '${d.kh}'`), n0 = await no(d); await p.ho(d); await ghi(`insert into public.payments (customer_id, amount, paid_on, method, status) values ('${d.kh}', 100000, '${today}', 'cash', 'confirmed')`); const n1 = await no(d);
      await p.bam("[data-bok]"); await p.yen(); const c = await p.chu("[data-bcust]"), tien = x => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, "[.,]"); ok("Khớp trong lúc nợ vừa đổi: không ghi", await dem() === 0, [await dem(), n0, n1]); ok("… báo nợ cũ → mới", new RegExp(`trước ${tien(n0)}`).test(c) && new RegExp(`nay ${tien(n1)}`).test(c), c); await p.sach("Đối chiếu");
      if (await dem() === 0) { await p.bam("[data-bok]"); await p.yen(); ok("… bấm Khớp theo số mới: ghi đúng số mới", await so(`select balance_app from public.balance_checks where customer_id = '${d.kh}'`) === n1); }
      const m = await dem(); await p.bam("[data-bbad]"); await p.fill(".bcheck-note", "Khách nói khác"); await ghi(`insert into public.payments (customer_id, amount, paid_on, method, status) values ('${d.kh}', 50000, '${today}', 'cash', 'confirmed')`); await p.bam("[data-bsave]"); await p.yen(); ok("Lệch: nợ vừa đổi thì chưa ghi, giữ ghi chú, khóa tới khi xem", await dem() === m && await p.inputValue(".bcheck-note").catch(() => "") === "Khách nói khác" && await p.khoa("[data-bsave]"), [await dem(), m, await p.chu("[data-bcust]")]);
      if (await p.co("[data-bseen]")) { await p.bam("[data-bseen]"); await p.bam("[data-bsave]"); await p.yen(); ok("… xem rồi lưu Lệch được", await dem() === m + 1, await p.chu("[data-bcust]")); }
    },
    B7: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]]); await p.ho(d); await p.bam("[data-deliver]"); await ghi(`update public.order_lines set qty_ordered = 8 where id = '${d.l[0]}'`); await p.bam("[data-deliver]"); await p.yen(); const c = await p.chu("#sheet-body");
      ok("Hồ sơ khách: đơn vừa thành 8 kg thì không giao theo số cũ", await cotDon(d, "status") === "confirmed", await cotDon(d, "status")); ok("… nói rõ cũ → mới", /trước 5 kg/.test(c) && /nay 8 kg/.test(c), c.slice(0, 500)); await p.sach("Đã giao");
      if (await cotDon(d, "status") === "confirmed") { await p.bam("[data-deliver]"); await p.bam("[data-deliver]"); await p.yen(); ok("… bấm lại hai lần: giao được", await cotDon(d, "status") === "delivered"); }
      const e = await themDon([[a, 5, 100000]]); await p.moLai(); await p.click('.tab[data-screen="today"]'); await p.waitForTimeout(200); const li = `[data-dorder="${e.id}"] [data-ddeliver]`; await p.bam(li); await ghi(`update public.order_lines set qty_ordered = 7 where id = '${e.l[0]}'`); await p.bam(li); await p.yen(); const h = await p.chu("#screen-today");
      ok("Hôm nay: cũng không giao theo số cũ, nói rõ cũ → mới", await cotDon(e, "status") === "confirmed" && /trước 5 kg/.test(h) && /nay 7 kg/.test(h), [await cotDon(e, "status"), h.slice(0, 300)]); if (await cotDon(e, "status") === "confirmed") { await p.bam(li); await p.bam(li); await p.yen(); ok("… bấm lại: giao được", await cotDon(e, "status") === "delivered"); }
    },
    B8: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]], { giao: true }); await p.ho(d); await p.bam(`[data-orev="${d.id}"]`); await p.click('[data-orkind="cancel_order"]'); await p.selectOption("#of-code", "defective"); await p.selectOption("#of-shipcase", ""); await p.click('[data-ockind="failed_delivery"]'); await p.fill("#of-note", "Ghi chú đã gõ");
      await ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('${d.l[0]}', 'short', -2, 'Giả', 'approved')`); await p.luu(); ok("Máy khác vừa Giao thiếu 2 kg: không hủy theo tổng cũ", await cotDon(d, "status") === "delivered", await cotDon(d, "status"));
      ok("… báo cũ → mới, khóa Lưu, giữ lý do", await coGoc(p, /trước/, /nay 3 kg/) && await p.khoa("#oform-save") && await p.inputValue("#of-note").catch(() => "") === "Ghi chú đã gõ", await p.chu("#oform-body")); await p.sach("Hủy giao"); await p.daXem(); await p.luu(); ok("… xem rồi lưu được", await cotDon(d, "status") === "cancelled", await p.chu("#oform-body"));
      const e = await themDon([[a, 5, 100000]], { giao: true }); await p.ho(e); await p.bam(`[data-orev="${e.id}"]`); await p.selectOption("#of-code", "wrong_address"); await p.selectOption("#of-shipcase", ""); await p.luu(); ok("Không ai chen: đưa về chưa giao ngay", await cotDon(e, "status") === "confirmed", await p.chu("#oform-body"));
    },
    B9: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]]); await p.ho(d); await p.bam(`[data-ocancel="${d.id}"]`); await p.selectOption("#of-code", "changed_mind"); await p.click('[data-ockind="before_delivery"]'); await p.selectOption("#of-shipcase", ""); await p.fill("#of-note", "Ghi chú đã gõ"); await ghi(`update public.order_lines set qty_ordered = 8 where id = '${d.l[0]}'`); await p.luu();
      ok("Máy khác vừa sửa đơn: không hủy ngay", await cotDon(d, "status") === "confirmed", await cotDon(d, "status")); ok("… báo 5 kg → 8 kg, khóa Lưu, giữ lý do", await coGoc(p, /trước 5 kg/, /nay 8 kg/) && await p.khoa("#oform-save") && await p.inputValue("#of-note").catch(() => "") === "Ghi chú đã gõ", await p.chu("#oform-body")); await p.sach("Hủy đơn"); await p.daXem(); await p.luu(); ok("… xem rồi hủy được", await cotDon(d, "status") === "cancelled", await p.chu("#oform-body"));
    },
    B10: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]]); await q(`update public.orders set shipping_payer = 'shop' where id = '${d.id}'`); await p.ho(d); const cuoc = `[data-oshipcost="${d.id}"]`; if (!await p.co(cuoc)) await giao(d.id); if (!await p.co(cuoc)) { await p.ho(d); }
      await p.bam(cuoc); await p.fill("#of-shipcost", "30000"); await ghi(`update public.orders set shipping_cost = 50000 where id = '${d.id}'`); await p.luu(); ok("Cước giao máy khác vừa ghi 50.000: không đè", await cotDon(d, "shipping_cost") === "50000", await cotDon(d, "shipping_cost")); ok("… báo cũ → mới, giữ 30.000", await coGoc(p, /trước không có/, /nay 50[.,]000/) && /30.?000/.test(await p.inputValue("#of-shipcost").catch(() => "")), await p.chu("#oform-body")); await p.sach("Cước giao");
      await p.daXem(); await p.luu(); ok("… xem rồi lưu: 30.000", await cotDon(d, "shipping_cost") === "30000", await cotDon(d, "shipping_cost"));
      const e = await themDon([[a, 5, 100000]], { giao: true }); await huyGiao(e.id, "undo_delivery"); await p.ho(e); await p.bam(`[data-oredate="${e.id}"]`); await p.fill("#oredate-date", ad(today, 1)); await p.fill("#oredate-reason", "Lý do máy này"); await ghi(`update public.orders set delivery_on = '${ad(today, 4)}', delivery_date_reason = 'Lý do máy khác' where id = '${e.id}'`); await p.luu();
      ok("Đổi ngày giao: máy khác vừa đổi thì không đè", await cotDon(e, "delivery_on") === ad(today, 4), await cotDon(e, "delivery_on || ' ' || delivery_date_reason")); const vn = x => x.split("-").reverse().join("/"); ok("… báo ngày mới, giữ ngày và lý do đã gõ", await coGoc(p, /trước/, new RegExp("nay " + vn(ad(today, 4)))) && await p.inputValue("#oredate-date").catch(() => "") === ad(today, 1) && await p.inputValue("#oredate-reason").catch(() => "") === "Lý do máy này", await p.chu("#oform-body")); await p.sach("Đổi ngày");
      await p.daXem(); await p.luu(); ok("… xem rồi lưu ngày của máy này", await cotDon(e, "delivery_on || ' ' || delivery_date_reason") === ad(today, 1) + " Lý do máy này", await cotDon(e, "delivery_on || ' ' || delivery_date_reason"));
    },
    B11: async p => {
      const a = await themSp(), b = await themSp(), d = await themDon([[a, 5, 100000]]), dem = () => so(`select count(*) from public.order_lines where order_id = '${d.id}' and sku = '${b}' and removed_at is null`);
      // Như A5: 504 ngay, máy chủ ghi xong sau lượt tải lại.
      let lan = 0; await p.route("**/rest/v1/order_lines?*", async rt => { if (rt.request().method() !== "POST" || lan++) return rt.fallback(); const x = cua.xuLy(rt); setTimeout(() => x.chay(U), 1200); return cua.tra(rt, CONG_HONG); });
      const them = async () => { if (await p.$eval("#oform", e => e.hidden)) await p.bam(`[data-oedit="${d.id}"]`); await p.selectOption("#oedit-add", b); await p.click("[data-oadd]"); const i = await p.locator("[data-oqty]").count() - 1; await p.fill(`[data-oqty="${i}"]`, "3"); await p.fill(`[data-oprice="${i}"]`, "120000"); };
      await p.ho(d); await them(); await p.luu(); const som = await dem(); await them(); await p.waitForTimeout(1300); await p.luu(); ok("Thêm dòng gặp 504, thêm lại: chỉ một dòng", som === 0 && await dem() === 1, [som, await dem()]); ok("… báo dòng đã có từ lần trước", await coGoc(p, /trước không có/, /nay 3 kg/), await p.chu("#oform-body")); await p.sach("Thêm dòng");
    },
    B12: async p => {
      const a = await themSp(10), d = await themDon([[a, 5, 100000]], { giao: true }); await ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason_code, reason, status) values ('${d.l[0]}', 'return', -3, 'other', 'Giả', 'approved')`); const dc = await q(`select id from public.order_adjustments where order_line_id = '${d.l[0]}'`), dem = () => so(`select count(*) from public.returned_goods where order_id = '${d.id}'`), t0 = await ton(a);
      const nhap = async () => { await p.bam(`[data-org="${d.id}"]`); await p.fill("#of-rgqty", "1"); await p.click('[data-orgcond="resell"]'); await p.bam("#oform-save"); await p.waitForTimeout(400); };
      await p.ho(d); await ghi(`insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition) values ('${d.id}', '${d.l[0]}', '${dc}', 1, 'resell')`); await nhap(); const hoi = await p.co("#dup-ask") ? await p.chu("#dup-ask") : "";
      ok("Máy khác vừa ghi đúng 1 kg đó: hỏi lại trước khi cộng kho", /1 kg/.test(hoi) && /Vẫn ghi/.test(hoi) && !XAU.test(hoi) && await dem() === 1, [hoi, await dem()]); if (!hoi) return; await p.bam("[data-dup-no]"); await p.yen(); ok("Chọn Không ghi: không thêm, kho không đổi", await dem() === 1 && await ton(a) === t0 + 1, [await dem(), await ton(a), t0]); await p.sach("Hàng hoàn về");
      if (!await p.$eval("#oform", e => e.hidden)) await p.bam("[data-oclose]"); await nhap(); await p.bam("[data-dup-yes]"); await p.yen(); ok("Chọn Vẫn ghi: ghi thêm, kho cộng thêm 1", await dem() === 2 && await ton(a) === t0 + 2, [await dem(), await ton(a), await p.chu("#oform-body")]);
      // Mất phản hồi: gửi lại y nguyên không ghi hai lần.
      let m = true; p.sau = (t, pt) => m && t === "returned_goods" && pt === "POST" ? (m = false, CONG_HONG) : null; await p.bam(`[data-org="${d.id}"]`); await p.fill("#of-rgqty", "0.5"); await p.click('[data-orgcond="resell"]'); await p.luu(); await p.bam("[data-pend-resend]"); await p.yen(); ok("504 rồi gửi lại: một dòng", await dem() === 3, await dem());
    },
    C1: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]]); await p.ho(d); await p.bam(`[data-oedit="${d.id}"]`); await p.fill('[data-oqty="0"]', "6"); let tha = giu(p, (t, pt) => pt === "PATCH"); await p.bam("#oform-save"); await p.waitForTimeout(80); const kh = async () => p.$$eval("#oform-body input, #oform-body select, #oform-body textarea, #oform-body [data-oremove], #oform-body [data-oadd]", es => es.filter(e => !e.disabled).length);
      ok("Sửa đơn, đang lưu: mọi ô và nút Bỏ, Thêm đều khóa", await kh() === 0, await kh()); tha(); await p.yen(); ok("… lưu xong đúng 6 kg", await dong(d, 0) === "6 x 100000"); if (!await p.co(`[data-ocost="${d.id}"]`)) await p.bam(`[data-oprofit="${d.id}"]`); await p.bam(`[data-ocost="${d.id}"]`); await p.fill(`[data-ccost="${d.l[0]}"]`, "55000");
      tha = giu(p, (t, pt) => t === "order_line_costs" && pt === "POST", LOI); await p.bam("#oform-save"); await p.waitForTimeout(80); ok("Giá vốn, đang lưu: mọi ô khóa", await kh() === 0, await kh()); tha(); await p.yen(); ok("… bị từ chối: mở khóa, giữ 55.000", await kh() > 0 && /55.?000/.test(await p.inputValue(`[data-ccost="${d.l[0]}"]`)), await p.chu("#oform-body")); await p.sach("Khóa ô");
    },
    C2: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]]); await p.moLai(); await p.click('.tab[data-screen="report"]'); await p.click('#report-tools [data-go="opening"]'); await p.waitForSelector("#od-cid"); await p.yen(); await p.selectOption("#od-cid", d.kh); await p.fill("#od-amount", "200000"); await p.fill("#od-arisen", ad(today, -10)); await p.fill("#od-due", ad(today, 5)); await p.selectOption("#od-src", { index: 1 }); await p.fill("#od-ev", "Giấy giả");
      const tha = giu(p, t => t === "hh86_ghi_no_dau_ky", LOI); await p.bam("[data-od-add]"); await p.waitForTimeout(100); const khoa = await p.isDisabled("#od-note"); if (!khoa) { await p.fill("#od-note", "Chữ gõ lúc đang gửi"); await p.$eval("#od-note", e => e.blur()); } tha();   // gõ xong rời ô
      await p.yen(); await p.waitForTimeout(300);
      ok("Nợ đầu kỳ: chữ gõ lúc đang gửi không mất (ô khóa, hoặc còn nguyên)", khoa || await p.inputValue("#od-note") === "Chữ gõ lúc đang gửi", [khoa, await p.inputValue("#od-note")]); ok("… bị từ chối thì ô mở lại, giữ nội dung đã nhập", !await p.isDisabled("#od-note") && await p.inputValue("#od-ev") === "Giấy giả" && await p.inputValue("#od-cid") === d.kh, await p.chu("#od-add")); ok("… không lỗi trang", !p.loi.length, p.loi);
    },
    C3: async p => {
      await p.click('.tab[data-screen="report"]'); await p.click('#report-tools [data-go="recon"]'); await p.waitForSelector("#rc-form"); await p.waitForTimeout(200); await p.fill("#rc-transfer", "1000"); await p.fill("#rc-cash", "2000"); await p.fill("#rc-note", "Giả"); const tha = giu(p, (t, pt) => t === "cash_checks" && pt === "POST"); await p.bam("#rc-save"); await p.waitForTimeout(100);
      const khoa = await p.isDisabled("#rc-note"); if (!khoa) await p.fill("#rc-note", "Giả, chữ gõ thêm"); tha(); await p.yen(); await p.waitForFunction(() => /Đã lưu/.test(document.getElementById("rc-cash-body").innerText)).catch(() => null); await p.waitForTimeout(150);
      ok("Đối chiếu tuần: chữ gõ lúc đang lưu không mất (ô khóa, hoặc còn nguyên)", khoa || await p.inputValue("#rc-note") === "Giả, chữ gõ thêm", [khoa, await p.inputValue("#rc-note")]); ok("… lưu xong ô mở lại", !await p.isDisabled("#rc-note") && !p.loi.length, p.loi);
    },
    C4: async p => {
      const a = await themSp(), d = await themDon([[a, 5, 100000]], { giao: true }); await p.ho(d); const tha = giu(p, t => t === "hh86_thang_da_chot", { status: 200, json: true }); await p.bam(`[data-orev="${d.id}"]`); await p.click("#of-note"); await p.keyboard.type("Khách đ"); tha(); await p.waitForSelector("[data-rev-closed]"); await p.keyboard.type("ổi ý");
      ok("Câu trả lời tháng đã chốt về muộn: con trỏ còn ở ô ghi chú, gõ tiếp được", await p.inputValue("#of-note") === "Khách đổi ý", await p.inputValue("#of-note")); await p.sach("Tháng đã chốt");
    },
    C5: async p => {
      const x = await themNcc(500000); await vaoNcc(p, x.ten); await p.click('[data-nc-open="pay"]'); await p.fill("#nc-amount", "1000"); await p.click('[data-nc-method="cash"]'); mot(p, t => t === "hh86_ncc_ghi", LOI); const cu = p.xen; let tha; const c = new Promise(r => { tha = r; }); p.xen = async (...z) => z[0] === "hh86_ncc_xem" ? (p.cho++, await c, p.cho--, null) : cu(...z);
      await p.bam("[data-nc-save]"); await p.waitForSelector("[data-nc-error]"); ok("Đang đọc lại sau lỗi: nút Lưu mờ, không giả vờ bấm được", await p.khoa("[data-nc-save]")); tha(); await p.yen(); ok("… đọc xong thì bấm được, giữ số đã gõ", !await p.khoa("[data-nc-save]") && /1.?000/.test(await p.inputValue("#nc-amount"))); await p.luu("[data-nc-save]"); ok("… lưu được", await so(`select sum(amount) from public.supplier_moves where supplier_id = '${x.id}'`) === 499000); await p.sach("NCC đọc lại");
    },
    C6: async p => {
      // Nợ đầu kỳ: gõ dở ngày khi danh sách còn đang tải, danh sách về thì màn vẽ lại.
      const go = async (o, tha) => { const [y, m, ng] = ad(today, -2).split("-"), dau = () => p.$eval(o, e => e.validity.badInput); await p.fill(o, ""); await p.focus(o);
        await p.keyboard.type(m); await p.keyboard.type(ng); const truoc = await dau();   // ô ngày của Chromium bài thử (tiếng Anh): tháng trước, ngày sau
        await tha(); const sau = await dau(); await p.keyboard.type(y); return { con: truoc && sau, ra: await p.inputValue(o), dung: `${y}-${m}-${ng}` }; };
      await p.moLai(); await p.click('.tab[data-screen="report"]'); let tha = giu(p, t => t === "receivable_balances"); await p.click('#report-tools [data-go="opening"]'); await p.waitForSelector("#od-arisen"); await p.waitForTimeout(150); let k = await go("#od-arisen", async () => { tha(); await p.yen(); });
      ok("Nợ đầu kỳ: ngày gõ dở ngày, tháng không bị xóa khi danh sách về", k.con, k); ok("… gõ tiếp năm: ra đúng ngày", k.ra === k.dung, k);
      // Sửa đơn: tải lại nền trong lúc gõ dở, đơn không đổi.
      const a = await themSp(), d = await themDon([[a, 5, 100000]]); await p.ho(d); const nen = await taiNen(p); await p.bam(`[data-oedit="${d.id}"]`); k = await go("#oedit-date", nen); ok("Sửa đơn, tải lại nền: cũng giữ, gõ tiếp ra đúng ngày", k.con && k.ra === k.dung, k);
      // … đơn đổi: tấm vẽ lại để báo cũ → mới, ngày gõ dở vẫn còn.
      const e = await themDon([[a, 5, 100000]]); await p.ho(e); const nen2 = await taiNen(p); await p.bam(`[data-oedit="${e.id}"]`); k = await go("#oedit-date", async () => { await ghi(`update public.order_lines set qty_ordered = 8 where id = '${e.l[0]}'`); await nen2(); await p.waitForSelector("#oform [data-goc-moved]").catch(() => null); });
      ok("Sửa đơn, máy khác vừa đổi: báo cũ → mới, ngày gõ dở còn nguyên, gõ tiếp ra đúng ngày", await coGoc(p, /trước 5 kg/, /nay 8 kg/) && k.con && k.ra === k.dung, [k, await p.chu("#oform-body")]); await p.sach("Ô ngày");
    },
    // Không ai chen: mọi đường ghi của 27 mục vẫn ghi ngay. Chạy được cả với app cũ (HH86_APP=thư mục app của 9cd7d82): app cũ không gửi số gốc, máy chủ mới vẫn nhận.
    Thường: async p => {
      const a = await themSp(20), b = await themSp(), x = await themNcc(1000000), d = await themDon([[a, 5, 100000], [b, 2, 120000]]), dong0 = async () => p.$eval("#oform", e => e.hidden), mo1 = async (nut, d) => { if (!await p.co(`[${nut}="${d.id}"]`)) await p.bam(`[data-oprofit="${d.id}"]`); await p.bam(`[${nut}="${d.id}"]`); };
      const xong = async (ten, c, d) => { ok(ten, c && await dong0(), [d, await p.chu("#oform-body")]); if (!await dong0()) await p.bam("[data-oclose]"); await p.sach(ten); };
      await p.ho(d); await mo1("data-oedit", d); await p.fill('[data-oqty="0"]', "6"); await p.fill('[data-oprice="1"]', "110000"); await p.fill("#oedit-date", ad(today, 1)); await p.luu(); await xong("Sửa đơn", await dong(d, 0) === "6 x 100000" && await dong(d, 1) === "2 x 110000" && await cotDon(d, "delivery_on") === ad(today, 1));
      await mo1("data-ocost", d); await p.fill(`[data-ccost="${d.l[1]}"]`, "70000"); await p.luu(); await xong("Giá vốn", await q(`select unit_cost from public.order_line_costs where order_line_id = '${d.l[1]}' order by id desc limit 1`) === "70000");
      await p.bam("[data-deliver]"); await p.bam("[data-deliver]"); await p.yen(); ok("Đã giao", await cotDon(d, "status") === "delivered" && await ton(a) === 14); await p.bam("[data-bok]"); await p.yen(); ok("Khớp", await so(`select balance_app from public.balance_checks where customer_id = '${d.kh}'`) === await no(d));
      await mo1("data-oadj", d); await p.click('[data-okind="short"]'); await p.selectOption("#oadj-line", d.l[0]); await p.fill("#oadj-qty", "1"); await p.fill("#oadj-reason", "Giả"); await p.luu(); await xong("Giao thiếu", await so(`select sum(qty_change) from public.order_adjustments where order_line_id = '${d.l[0]}'`) === -1);
      await ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason_code, reason, status) values ('${d.l[0]}', 'return', -2, 'other', 'Giả', 'approved')`); await p.ho(d);
      await p.bam(`[data-org="${d.id}"]`); await p.fill("#of-rgqty", "1"); await p.click('[data-orgcond="resell"]'); await p.luu(); await xong("Hàng hoàn về", await so(`select count(*) from public.returned_goods where order_id = '${d.id}'`) === 1);
      await p.bam(`[data-oship="${d.id}"]`); await p.selectOption("#of-shipcase", "shop_absorbed"); await p.fill("#of-shipamount", "30000"); await p.click('[data-oshipm="cash"]'); await p.luu(); await xong("Cước hoàn", await so(`select count(*) from public.return_shippings where order_id = '${d.id}'`) === 1);
      const e = await themDon([[a, 2, 100000]]); await q(`update public.orders set shipping_payer = 'shop' where id = '${e.id}'`); await giao(e.id); await p.ho(e); await p.bam(`[data-oshipcost="${e.id}"]`); await p.fill("#of-shipcost", "25000"); await p.luu(); await xong("Cước giao", await cotDon(e, "shipping_cost") === "25000");
      await p.bam(`[data-orev="${e.id}"]`); await p.selectOption("#of-code", "wrong_address"); await p.selectOption("#of-shipcase", ""); await p.luu(); await xong("Đưa về chưa giao", await cotDon(e, "status") === "confirmed"); await p.bam(`[data-oredate="${e.id}"]`); await p.fill("#oredate-date", ad(today, 1)); await p.fill("#oredate-reason", "Giả"); await p.luu(); await xong("Đổi ngày giao", await cotDon(e, "delivery_on") === ad(today, 1));
      await p.bam(`[data-ocancel="${e.id}"]`); await p.selectOption("#of-code", "changed_mind"); await p.click('[data-ockind="before_delivery"]'); await p.selectOption("#of-shipcase", ""); await p.luu(); await xong("Hủy đơn", await cotDon(e, "status") === "cancelled");
      const g = await themDon([[a, 3, 100000]]), t0 = await ton(a); await p.ho(g); if (await p.co('.tab[data-screen="kho"]')) { await p.bam(`[data-odirect="${g.id}"]`);   // app cũ 9cd7d82 chưa có nút này
      await p.waitForSelector("[data-gt-cost]"); await p.fill("[data-gt-cost]", "60000"); await p.selectOption("[data-gt-ncc]", { label: x.ten }); await p.luu(); await p.luu(); await xong("Giao thẳng", await cotDon(g, "status") === "delivered" && await ton(a) === t0, await ton(a)); } else await may2(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${g.id}', '[{"line_id":"${g.l[0]}","cost":60000,"supplier_id":"${x.id}"}]', thu.thay('${g.id}'))`);
      await ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${g.l[0]}', 'wrong_item', '${a}', 100000, -1, 'Giả', 'approved'), ('${g.l[0]}', 'wrong_item', '${b}', 90000, 1, 'Giả', 'approved')`);   // 1 kg hàng khác chờ giá
      const con = () => so(`select sum(amount) from public.supplier_moves where supplier_id = '${x.id}'`), c0 = await con(); await p.moLai(); await p.click('.tab[data-screen="report"]'); await p.waitForSelector("#report-tools"); if (!await p.co('#report-tools [data-go="ncc"]')) return console.log(nay + ": app này chưa có màn Kho, Nhà cung cấp, bỏ qua phần đó");
      await vaoNcc(p, x.ten); await p.click('[data-nc-open="pay"]'); await p.fill("#nc-amount", "100000"); await p.click('[data-nc-method="cash"]'); await p.luu("[data-nc-save]"); ok("Trả xưởng", await con() === c0 - 100000, [c0, await con()]);
      await p.bam("[data-nc-price]"); await p.fill("#nc-amount", "61000"); await p.luu("[data-nc-save]"); ok("Điền giá mua", await con() === c0 - 39000, [c0, await con()]);
      await vaoKho(p); await p.click(`[data-kh-sel="${a}"]`); await p.yen(); const lot = await p.locator('[data-kh-lotact="gia"]').first().getAttribute("data-lot"); await p.bam('[data-kh-lotact="gia"]'); await p.fill("#kh-cost", "52000"); await p.fill("#kh-note", "Giả"); await p.luu("[data-kh-save]"); ok("Sửa giá lô", (await may2(`select public.hh86_kho_mo('${a}', 50)`)).lo.find(l => l.id === lot).cost === 52000, await p.chu("#kho-body"));
      await p.click("[data-kh-back]"); await p.click('[data-kh-open="dem"]'); await nhac(p); await p.fill(`[data-kh-dem="${a}"]`, "12"); await p.luu("[data-kh-save]"); ok("Kiểm đếm", await ton(a) === 12, [await ton(a), await p.chu("#kho-body")]);
    },
    // C06 (28/12/2026, Codex soát 59be613): bán hàng gửi yêu cầu hủy, chủ sửa đơn rồi mới duyệt. "Tiền hàng giảm" ở báo cáo Đơn hủy và hoàn theo tiền hàng ngay trước khi hủy.
    // Số tính tay: 3 kg x 100.000, thu thêm 4,5%.
    HUY: async p => {
      const a = await themSp();
      for (const [ten, cot, dung] of [["không sửa gì", null, 300000], ["trả 1 kg", { kind: "return", qty_change: -1, reason_code: "other" }, 200000], ["giao thiếu 1 kg", { kind: "short", qty_change: -1 }, 200000], ["tăng giá 100.000", { kind: "price_change", goods_change: 100000 }, 400000]]) {
        const d = await themDon([[a, 3, 100000]]); await q(`update public.orders set surcharge_bp = 450 where id = '${d.id}'`); await giao(d.id);
        await ghi(`insert into public.delivery_reversals (order_id, kind, cancel_kind, reason, status) values ('${d.id}', 'cancel_order', 'failed_delivery', 'Giả', 'pending')`);
        if (cot) { const y = Object.assign({ order_line_id: d.l[0], reason: "Giả", status: "approved" }, cot); await ghi(`insert into public.order_adjustments (${Object.keys(y).join(", ")}) values (${Object.values(y).map(js).join(", ")})`); }
        await ghi(`update public.delivery_reversals set status = 'approved' where order_id = '${d.id}'`); const cu = await so(`select old_amount from public.delivery_reversals where order_id = '${d.id}'`);
        await p.moLai(); await p.click('.tab[data-screen="report"]'); await p.waitForSelector("#rep-cr"); const chu = await p.locator(`#rep-cr [data-cr-event="cancel_delivered"]:has-text("${d.ten}") .money`).innerText();
        ok(`Hủy khi đang chờ duyệt, ${ten}: tiền hàng giảm ${dung}`, Number(chu.replace(/\D/g, "")) === dung && cu === 313500, [chu, cu]); ok(`${ten}: công nợ của đơn đã hủy vẫn là 0`, await no(d) === 0, await no(d));
      }
      const e = await themDon([[a, 3, 100000]]); await q(`update public.orders set surcharge_bp = 450 where id = '${e.id}'`); await giao(e.id); await huyGiao(e.id, "undo_delivery"); await p.moLai(); await p.click('.tab[data-screen="report"]'); await p.waitForSelector("#rep-cr");
      const c = await p.locator(`#rep-cr [data-cr-event="undo_delivery"]:has-text("${e.ten}") .money`).innerText(); ok("Đưa về chưa giao: vẫn 300.000 như trước", Number(c.replace(/\D/g, "")) === 300000, c); await p.sach("Báo cáo hủy hoàn");
    },
  };
  Object.assign(CA, require("./hai_may_dieu_chinh.cjs")({ ok, q, so, ghi, may2, cua, themSp, themNcc, themDon, ton, giu, mot, today, ad, U, LOI, CONG_HONG, uid, mo }));
  for (const w of KHO) for (const [ten, chay] of Object.entries(CA)) {
    if (MUC.length && !MUC.includes(ten)) continue;
    nay = `${ten} [${w}]`; let p;
    try { p = await mo(w); await chay(p, w); } catch (e) { ok("chạy hết mục", false, String(e.message).slice(0, 380) + (String(e.stack).match(/hai_may\.cjs:\d+/) || [""])[0]); }
    if (p) await p.close().catch(() => null);
  }
  await browser.close(); srv.close(); cua.dong();
  const m = Object.entries(ket); console.log("Từng mục: " + m.map(([t, k]) => `${t} ${k.dat}/${k.dat + k.hong}`).join(", "));
  console.log(`Bộ thử trình duyệt Hai máy: ${dat}/${dat + hong} đạt, ${m.filter(([, k]) => !k.hong).length}/${m.length} mục đạt hết`);
  process.exit(hong ? 1 : 0);
})().catch(e => { console.log("LỖI bài thử:", e); process.exit(1); });
