// Bài thử trình duyệt màn Nhà cung cấp (N3). Chạy qua scripts/thu_trinh_duyet_ncc.sh (cần cụm PostgreSQL tạm).
// Các lệnh NCC, tiền tuần, đối chiếu đi thẳng vào hàm SQL thật; phần còn lại của app dùng máy chủ giả scripts/mock_bo_cuc.cjs.
const { chromium } = require("playwright");
const { spawnSync } = require("child_process");
const { taoMay, mo, today, ad, U } = require("./mock_bo_cuc.cjs");
if (!process.env.PG_PSQL) { console.log("BỎ QUA: chạy qua bash scripts/thu_trinh_duyet_ncc.sh"); process.exit(77); }
const PSQL = JSON.parse(process.env.PG_PSQL), ANH = process.env.ANH || "", PORT = Number(process.env.CONG) || 8831;
const q = sql => { const r = spawnSync(PSQL[0], [...PSQL.slice(1), "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" }); if (r.status) throw new Error(r.stderr + sql.slice(0, 300)); return r.stdout.trim(); };
const js = v => v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const NGUOI = { owner: U, accountant: U.replace(/1$/, "2"), sales: U.replace(/1$/, "3"), marketing: U.replace(/1$/, "4") };
const DON = "20000000-0000-0000-0000-000000000001";
let dat = 0, hong = 0; const ok = (ten, c, d) => { if (c) dat++; else { hong++; console.log("KHÔNG ĐẠT: " + ten + (d === undefined ? "" : " " + JSON.stringify(d).slice(0, 500))); } };

// Gọi như PostgREST: đúng vai, lỗi trả mã, câu lỗi, chi tiết.
function goi(role, sql) {
  const o = JSON.parse(q(`begin; select set_config('request.jwt.claim.sub', '${NGUOI[role]}', true) \\g /dev/null
    set local role authenticated; select public.t_goi($q$${sql}$q$); commit;`));
  return o.ok ? { status: 200, json: o.v } : { status: o.code === "42501" ? 403 : 400, json: { code: o.code, message: o.message, details: o.details || null, hint: null } };
}
// may: { role, ghi: [mọi lệnh ghi app đã gửi], mat: "truoc" | "sau" (mất phản hồi lần ghi kế tiếp: chưa ghi / đã ghi), cho: ms, hongDoc }
function nut(may) {
  return async (ten, pt, than, sp) => {
    if (may.chan) { const x = await may.chan(ten, pt); if (x) return x; }   // giữ phản hồi (Promise) hoặc trả lỗi thay máy chủ
    if (ten === "hh86_ncc_mo") {
      while (may.chen) await new Promise(r => setTimeout(r, 20));
      return may.hongDoc ? { status: 503 } : goi(may.role, `select public.hh86_ncc_mo(${js(than.p_supplier)})`); }
    if (ten === "hh86_kho_dong_xuong" && may.suaXuong) { const k = goi(may.role, `select coalesce(json_agg(x), '[]') from public.hh86_kho_dong_xuong(${js(than.p_order)}) x`); may.suaXuong(k.json); return k; }
    if (ten === "hh86_kho_dong_xuong") return may.hongXuong ? { status: 503 } : goi(may.role, `select coalesce(json_agg(x), '[]') from public.hh86_kho_dong_xuong(${js(than.p_order)}) x`);
    if (ten.startsWith("hh86_ncc_") || ten === "hh86_tien_tuan") {
      const doc = ["hh86_ncc_xem", "hh86_tien_tuan"].includes(ten), goiHam = `public.${ten}(${Object.entries(than || {}).map(([k, v]) => `${k} => ${js(v)}`).join(", ")})`;
      if (doc) { if (may.hongDoc && ten !== "hh86_tien_tuan") return { status: 503 };
        // chen, chenTuan: một máy khác ghi ngay sau lần đọc này (danh sách NCC; tiền tuần).
        const kq = goi(may.role, `select coalesce(json_agg(x), '[]') from ${goiHam} x`), f = ten === "hh86_tien_tuan" ? may.chenTuan : may.chen; if (f) { f(); may[ten === "hh86_tien_tuan" ? "chenTuan" : "chen"] = null; } return kq; }
      may.ghi.push({ ten, than }); const mat = may.mat; may.mat = null;
      if (may.cho) await new Promise(r => setTimeout(r, may.cho));
      if (mat === "truoc") return { status: 502 };
      const kq = goi(may.role, `select ${goiHam}`); if (may.xong) may.xong();
      return mat === "sau" ? { status: 502 } : kq;
    }
    if (ten === "cash_checks" && pt === "GET") return goi(may.role, "select coalesce(json_agg(x order by created_at desc), '[]') from public.cash_checks x");
    if (ten === "cash_checks" && pt === "POST") { if (may.giuDoiChieu) await may.giuDoiChieu; if (may.hongDoiChieu) return { status: 400, json: { message: "máy chủ giả từ chối" } }; const kq = goi(may.role, `with x as (insert into public.cash_checks (week_start, transfer_actual, cash_actual, note) values (${[than.week_start, than.transfer_actual, than.cash_actual, than.note].map(js).join(", ")}) returning *) select to_json(x) from x`);
      return kq.status === 200 ? { status: 201, json: kq.json } : kq; }
    return null;
  };
}
// Ghi đúng những gì app gửi. nguon (hàng ghi thêm lấy từ đâu, 25/12/2026): có gửi thì mới kèm, như PostgREST.
const lenhDc = rows => { const c = ["order_line_id", "kind", "sku", "unit_price", "qty_change", "reason", "status"].concat((rows || []).some(x => "nguon" in x) ? ["nguon"] : []);
  return `insert into public.order_adjustments (${c.join(", ")}) values ${(rows || []).map(x => `(${c.map(k => js(x[k] || (k === "status" ? "pending" : null))).join(", ")})`).join(", ")}`; };
const soDong = () => Number(q("select count(*) from public.supplier_moves"));
const tien = s => { const n = Number(s.replace(/[^\d]/g, "")); return /−|-|trả trước/i.test(s) ? -n : n; };
const XAU = /\[object|undefined|\bnull\b|NaN|\b(?:ncc|pend|dup|error|common|recon|late)\.[A-Za-z_.]+/;

async function moMan(browser, may, w = 390, h = 844) {
  may.ghi = []; const pg = await mo(browser, PORT, w, h, { role: may.role, nut: nut(may), han: may.han, truoc: may.truoc, dpr: ANH ? 2 : 1 });
  pg.vao = async () => { await pg.click('.tab[data-screen="report"]'); await pg.click('#report-tools [data-go="ncc"]'); await pg.waitForSelector("#ncc-body [data-nc-total], #ncc-body [data-nc-debt]"); await pg.yen(); };
  pg.yen = () => pg.waitForFunction(() => !/Đang tải|Đang lưu|Đang gửi/.test(document.getElementById("ncc-body").innerText));
  pg.chon = async ten => { if (await pg.co("[data-nc-debt]") && await pg.chu("#ncc-body .card-name") === ten) return; await pg.click(`#ncc-body [data-nc-sel]:has-text("${ten}")`); await pg.waitForSelector("[data-nc-rows], [data-nc-empty]"); await pg.yen(); };
  pg.chu = s => pg.innerText(s); pg.co = s => pg.locator(s).count().then(n => n > 0);
  pg.luu = async () => { await pg.click("[data-nc-save]"); await pg.yen(); };
  pg.xem = async ten => {
    const k = await pg.evaluate(() => ({ chu: document.getElementById("ncc-body").innerText, tran: document.documentElement.scrollWidth > window.innerWidth,
      thap: [...document.querySelectorAll("#ncc-body button")].filter(b => b.checkVisibility() && b.getBoundingClientRect().height < 30).map(b => b.innerText) }));
    ok(`${w} ${ten}: không chữ lỗi, không tràn ngang, nút đủ cao`, !XAU.test(k.chu) && !k.tran && !k.thap.length, k);
    if (ANH) await pg.screenshot({ path: `${ANH}/ncc_${w}_${ten}.png`, fullPage: true });
  };
  // Số dư sau mỗi dòng trên màn = cộng lại độc lập từ dòng cũ nhất lên; dòng trên cùng = số nợ của NCC = số trong cơ sở dữ liệu.
  pg.khop = async ten => {
    const r = await pg.$$eval("[data-nc-row]", es => es.map(e => [e.querySelector("[data-nc-amount]").innerText, e.querySelector("[data-nc-after]").innerText])), no = tien(await pg.chu("[data-nc-debt]"));
    let c = 0; const sai = r.slice().reverse().filter(([a, b]) => { c += tien(a); return c !== tien(b); });
    const db = Number(q(`select coalesce(sum(amount), 0) from public.supplier_moves m join public.suppliers s on s.id = m.supplier_id where s.name = ${js(await pg.chu("#ncc-body .card-name"))}`));
    ok(`${ten}: số dư sau từng dòng, số nợ và sổ khớp nhau`, r.length > 0 && !sai.length && c === no && c === db, { r, no, c, db });
  };
  return pg;
}

(async () => {
  q(`create function public.t_goi(s text) returns json language plpgsql as $$ declare v json; d text; begin execute s into v; return json_build_object('ok', true, 'v', v);
      exception when others then get stacked diagnostics d = pg_exception_detail; return json_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm, 'details', d); end $$; grant execute on function public.t_goi(text) to authenticated;
    insert into auth.users (id, email) values ${Object.entries(NGUOI).map(([r, i]) => `('${i}', '${r}@vidu.test')`).join(", ")};
    insert into public.profiles (id, full_name, role) values ${Object.entries(NGUOI).map(([r, i]) => `('${i}', 'Người ${r} (giả)', '${r}')`).join(", ")};`);
  const srv = taoMay(); await new Promise(r => srv.listen(PORT, r)); const browser = await chromium.launch();
  try {
    // ---------- 1. Chủ, điện thoại 390px ----------
    const may = { role: "owner" }, pg = await moMan(browser, may); await pg.vao();
    ok("Sổ trống: tổng nợ 0, có nút thêm", tien(await pg.chu("[data-nc-total]")) === 0 && await pg.co("[data-nc-empty]") && await pg.co('[data-nc-open="new"]')); await pg.xem("trong");
    await pg.click('[data-nc-open="new"]'); await pg.luu();
    ok("Thiếu tên: báo, không gửi", /Nhập tên/.test(await pg.chu("[data-nc-error]")) && !may.ghi.length);
    await pg.fill("#ncc-name", "Xưởng giả Một"); await pg.fill("#ncc-phone", "0900 000 101"); await pg.fill("#nc-on", ad(today, -40)); await pg.fill("#nc-amount", "3000000"); await pg.luu();
    ok("Có nợ sẵn mà thiếu bằng chứng: báo, không gửi, giữ nội dung", /bằng chứng/.test(await pg.chu("[data-nc-error]")) && !may.ghi.length && await pg.inputValue("#ncc-name") === "Xưởng giả Một" && await pg.$eval("#nc-amount", e => e.value) === "3000000");
    ok("Ô tiền hiện dấu chấm", await pg.inputValue("#nc-amount") === "3.000.000", await pg.inputValue("#nc-amount"));
    await pg.fill("#nc-note", "Giấy xác nhận giả"); await pg.xem("them"); await pg.luu();
    ok("Lưu xong mở luôn NCC vừa thêm, nợ 3.000.000", tien(await pg.chu("[data-nc-debt]")) === 3000000 && /Đã ghi: thêm nhà cung cấp/.test(await pg.chu("[data-nc-notice]"))); await pg.khop("Sau khi thêm");

    // Trả tiền: phải chọn cách trả; bấm Lưu hai lần liền chỉ ghi một lần.
    await pg.click('[data-nc-open="pay"]'); ok("Nhắc đừng ghi vào Chi phí tháng", /Chi phí tháng/.test(await pg.chu("[data-nc-remind]")));
    await pg.fill("#nc-amount", "1000000"); await pg.luu(); ok("Chưa chọn cách trả: báo, không gửi", /Tiền mặt hoặc Chuyển khoản/.test(await pg.chu("[data-nc-error]")) && may.ghi.length === 1);
    await pg.click('[data-nc-method="transfer"]'); await pg.fill("#nc-amount", "9000000"); ok("Trả nhiều hơn số nợ: báo phần dư thành trả trước", /trả trước/.test(await pg.chu("#nc-over")));
    await pg.fill("#nc-amount", "1000000"); ok("… số vừa lại thì hết báo", await pg.chu("#nc-over") === ""); await pg.xem("tra");
    may.cho = 250; await pg.$eval("[data-nc-save]", b => { b.click(); b.click(); document.querySelector("[data-nc-save]").click(); }); ok("Đang gửi: ô khóa", await pg.isDisabled("#nc-amount")); await pg.yen(); may.cho = 0;
    ok("Bấm Lưu ba lần: một lệnh, một dòng, còn nợ 2.000.000", may.ghi.length === 2 && soDong() === 2 && tien(await pg.chu("[data-nc-debt]")) === 2000000, [may.ghi.length, soDong(), await pg.chu("[data-nc-debt]")]); await pg.khop("Sau khi trả");
    ok("Lệnh gửi đúng nội dung", (b => b.p_kind === "payment" && b.p_amount === 1000000 && b.p_method === "transfer" && b.p_on === today && b.p_dup_ok === false)(may.ghi[1].than), may.ghi[1]);

    // Nghi trùng: cùng ngày, cùng số tiền.
    const traLai = async (so, cach) => { await pg.click('[data-nc-open="pay"]'); await pg.fill("#nc-amount", String(so)); await pg.click(`[data-nc-method="${cach}"]`); };
    await traLai(1000000, "cash"); await pg.click("[data-nc-save]"); await pg.waitForSelector("#dup-ask"); const hoi = await pg.chu("#dup-ask");
    ok("Nghi trùng: hỏi, nêu đúng NCC và khoản cũ", /Nhà cung cấp: Xưởng giả Một/.test(hoi) && /Trả nhà cung cấp/.test(hoi) && /1\.000\.000/.test(hoi) && !XAU.test(hoi), hoi); if (ANH) await pg.screenshot({ path: `${ANH}/ncc_390_nghitrung.png` });
    await pg.click("[data-dup-no]"); await pg.yen(); ok("Không ghi: không thêm dòng, đóng ô, báo rõ", soDong() === 2 && !await pg.co("[data-nc-form]") && /không ghi/.test(await pg.chu("[data-nc-notice]")));
    await traLai(1000000, "cash"); await pg.click("[data-nc-save]"); await pg.click("[data-dup-yes]"); await pg.yen(); const [g1, g2] = may.ghi.slice(-2);
    ok("Vẫn ghi: gửi lại đúng mã cũ kèm đồng ý, thêm một dòng", g1.than.p_op === g2.than.p_op && g2.than.p_dup_ok === true && soDong() === 3 && tien(await pg.chu("[data-nc-debt]")) === 1000000, [g1, g2]);

    // Mất phản hồi: máy chủ đã ghi / chưa ghi.
    for (const [mat, them, loi] of [["sau", 0, /Lần bấm trước đã ghi rồi/], ["truoc", 1, /Đã ghi: trả/]]) {
      const n = soDong(), so = mat === "sau" ? 200000 : 210000; await traLai(so, "transfer"); may.mat = mat; await pg.click("[data-nc-save]"); await pg.waitForSelector("[data-pend-bar]"); await pg.yen();
      const thanh = await pg.chu("[data-pend-bar]"); ok(`Mất phản hồi (${mat}): thanh khóa nêu đúng nội dung, có các dòng gần nhất`, /Xưởng giả Một/.test(thanh) && thanh.includes(so === 200000 ? "200.000" : "210.000") && /Chuyển khoản/.test(thanh) && /Trả tiền · 1\.000\.000 đ$/m.test(thanh) && !XAU.test(thanh), thanh);
      ok(`Mất phản hồi (${mat}): chưa mở được ô ghi khác`, await pg.isDisabled('[data-nc-open="pay"]') && await pg.isDisabled('[data-nc-open="add"]') && await pg.isDisabled("[data-nc-void]"));
      if (mat === "sau") { await pg.xem("chuaro"); await pg.click('.tab[data-screen="customers"]'); await pg.vao(); ok("Rời màn rồi quay lại: thanh khóa còn nguyên", await pg.co("[data-pend-bar]")); }
      const cu = may.ghi.at(-1).than; await pg.click("[data-pend-resend]"); await pg.yen();
      ok(`Gửi lại y nguyên (${mat}): cùng mã, cùng nội dung, chỉ một dòng`, JSON.stringify(may.ghi.at(-1).than) === JSON.stringify(cu) && soDong() === n + 1 && !await pg.co("[data-pend-bar]") && loi.test(await pg.chu("[data-nc-notice]")), [cu, may.ghi.at(-1).than, soDong(), n]);
      if (!await pg.co("[data-nc-debt]")) await pg.chon("Xưởng giả Một"); }
    await pg.khop("Sau các lần mất phản hồi");
    await traLai(220000, "cash"); may.mat = "sau"; await pg.click("[data-nc-save]"); await pg.waitForSelector("[data-pend-bar]"); await pg.yen(); await pg.click("[data-pend-close]"); await pg.yen();
    ok("Đóng thanh khóa: số đã tải lại, nhắc kiểm các dòng", /Kiểm các dòng/.test(await pg.chu("[data-nc-notice]")) && /220\.000/.test(await pg.chu("[data-nc-rows]"))); await pg.khop("Sau khi đóng thanh khóa");

    // Rời màn khi đang gửi: kết quả nằm trên thanh báo, ghi tên NCC.
    await traLai(30000, "cash"); may.cho = 500; await pg.click("[data-nc-save]"); await pg.click('.tab[data-screen="customers"]'); await pg.waitForSelector("#late .late-row"); may.cho = 0;
    ok("Rời màn khi đang gửi: báo trên thanh, đúng tên", /Nhà cung cấp Xưởng giả Một:.*Đã ghi: trả 30\.000/s.test(await pg.chu("#late")), await pg.chu("#late")); await pg.click("[data-late]"); await pg.vao(); await pg.chon("Xưởng giả Một");

    // Ghi thêm.
    const them = async (viec, so, ghiChu, cach) => { await pg.click('[data-nc-open="add"]'); await pg.selectOption("#nc-kind", viec); await pg.fill("#nc-amount", String(so)); if (ghiChu) await pg.fill("#nc-note", ghiChu); if (cach) await pg.click(`[data-nc-method="${cach}"]`); };
    await pg.click('[data-nc-open="add"]'); ok("Đã có nợ đầu kỳ: không cho chọn nợ đầu kỳ nữa", !/đầu kỳ/i.test(await pg.chu("#nc-kind"))); await pg.click("[data-nc-cancel]");
    let truoc = tien(await pg.chu("[data-nc-debt]")), n0 = may.ghi.length;
    await them("goods", 500000); await pg.xem("ghithem"); await pg.luu(); ok("Mua hàng không có lý do: báo, không gửi", /lý do/.test(await pg.chu("[data-nc-error]")) && may.ghi.length === n0);
    await pg.fill("#nc-note", "Gia vị giả"); await pg.luu(); ok("Mua hàng: nợ tăng 500.000", tien(await pg.chu("[data-nc-debt]")) === truoc + 500000);
    await them("down", 40000, "Bớt giả"); await pg.luu(); await them("up", 15000, "Thiếu giả"); await pg.luu(); ok("Giảm 40.000, tăng 15.000", tien(await pg.chu("[data-nc-debt]")) === truoc + 475000);
    await them("refund", 60000, "", "cash"); await pg.luu(); ok("NCC trả lại 60.000 tiền mặt: nợ tăng", tien(await pg.chu("[data-nc-debt]")) === truoc + 535000 && may.ghi.at(-1).than.p_method === "cash"); await pg.khop("Sau khi ghi thêm");
    // Chữ dán không ra số tiền.
    await pg.click('[data-nc-open="pay"]'); await pg.click('[data-nc-method="cash"]'); n0 = may.ghi.length;
    await pg.$eval("#nc-amount", e => { e.focus(); e.select(); document.execCommand("insertText", false, "12 nghìn"); }); await pg.click("[data-nc-save]"); ok("Số tiền đọc không ra: báo ngay ở ô, không gửi", await pg.co("[data-money-err]") && may.ghi.length === n0, await pg.inputValue("#nc-amount"));
    // Trả hết.
    truoc = tien(await pg.chu("[data-nc-debt]")); await pg.click("[data-nc-all]"); ok("Trả hết: điền đúng số nợ, hết lời báo sai", await pg.$eval("#nc-amount", e => Number(e.value)) === truoc && !await pg.co("[data-money-err]")); await pg.luu();
    ok("Trả hết xong: còn nợ 0", tien(await pg.chu("[data-nc-debt]")) === 0); await pg.khop("Sau khi trả hết"); await pg.xem("so");

    // Bỏ dòng.
    let dong = Number(q("select max(id) from public.supplier_moves")); await pg.click(`[data-nc-void="${dong}"]`); n0 = may.ghi.length; await pg.luu(); ok("Bỏ dòng thiếu lý do: báo, không gửi", /lý do/.test(await pg.chu("[data-nc-error]")) && may.ghi.length === n0); await pg.xem("bodong");
    await pg.fill("#nc-reason", "Ghi nhầm giả"); may.mat = "sau"; await pg.click("[data-nc-save]"); await pg.waitForSelector("[data-pend-bar]"); await pg.yen(); await pg.click("[data-pend-resend]"); await pg.yen();
    ok("Bỏ dòng (mất phản hồi, gửi lại): chỉ một dòng ngược, nợ về như trước, dòng cũ còn đó", q(`select count(*) from public.supplier_moves where for_id = ${dong}`) === "1" && tien(await pg.chu("[data-nc-debt]")) === truoc && /đã bỏ/.test(await pg.chu(`[data-nc-row="${dong}"]`)) && !await pg.co(`[data-nc-void="${dong}"]`)); await pg.khop("Sau khi bỏ dòng");
    // Bỏ nợ đầu kỳ rồi nhập lại thành trả trước.
    dong = Number(q("select min(id) from public.supplier_moves where kind = 'opening'")); await pg.click(`[data-nc-void="${dong}"]`); await pg.fill("#nc-reason", "Sai số giả"); await pg.luu(); await them("prepaid", 5000000, "Biên lai giả"); await pg.luu();
    ok("Nhập lại đầu kỳ là trả trước: số nợ hiện 'Trả trước'", /Trả trước/.test(await pg.chu("[data-nc-debt]"))); await pg.khop("Đầu kỳ trả trước");

    // NCC thứ hai, lô chờ giá; tổng nợ chỉ cộng nơi đang nợ, tiền trả trước ghi riêng.
    await pg.click("[data-nc-back]"); await pg.yen(); await pg.click('[data-nc-open="new"]'); await pg.fill("#ncc-name", "Xưởng giả Hai"); await pg.fill("#nc-on", ad(today, -30)); await pg.fill("#nc-amount", "700000"); await pg.fill("#nc-note", "Giả"); await pg.luu();
    q(`insert into public.products (sku, name, base_unit) values ('N-1', 'Hàng giả', 'kg'), ('N-2', 'Hàng giả hai', 'kg'); insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('g', 'Nhóm giả', 7, 7);
      insert into public.customers (id, code, name, group_code, owner_id, phone, status) values ('${DON}', 'N-01', 'Khách giả', 'g', '${U}', '0900 000 001', 'active');`); const s2 = q("select id from public.suppliers where name = 'Xưởng giả Hai'");
    const kho = s => { const r = goi("owner", s); if (r.status !== 200) throw new Error(JSON.stringify(r.json)); return r.json; };
    kho(`select public.hh86_kho_bat(gen_random_uuid(), 'N-1', '[{"qty":1,"cost":1000}]')`); kho(`select public.hh86_kho_bat(gen_random_uuid(), 'N-2', '[{"qty":1,"cost":1000}]')`);
    // Lô chờ giá: giao thẳng 4 kg từ NCC này, rồi họ giao nhầm 1 kg là hàng hai (chưa biết giá).
    const ghi = s => kho(`with x as (${s} returning 1) select json_build_object('n', count(*)) from x`);
    ghi(`insert into public.orders (id, customer_id, status, delivery_on) values ('${DON}', '${DON}', 'confirmed', private.vn_today())`); ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${DON}', '${DON}', 'N-1', 4, 500000, 'manual')`);
    kho(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${DON}', '[{"line_id":"${DON}","cost":100000,"supplier_id":"${s2}"}]', thu.thay('${DON}'))`);
    ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${DON}', 'wrong_item', 'N-1', 500000, -1, 'Giả', 'approved'), ('${DON}', 'wrong_item', 'N-2', 450000, 1, 'Giả', 'approved')`);
    kho(`select public.hh86_kho_nhap_lo(gen_random_uuid(), 'N-1', 2, 100000, p_supplier => '${s2}')`);
    await pg.click("[data-nc-back]"); await pg.yen(); const tr = -Number(q("select private.supplier_balance(id) from public.suppliers where name = 'Xưởng giả Một'"));
    ok("Tổng nợ 1.200.000, trả trước ghi riêng, 1 lô chờ giá", tien(await pg.chu("[data-nc-total]")) === 1200000 && tr > 0 && (await pg.chu("[data-nc-ahead]")).includes(tr.toLocaleString("vi-VN")) && /1 lô chờ giá/.test(await pg.chu("[data-nc-wait]")), [await pg.chu("#ncc-body"), tr]); await pg.xem("danhsach");
    await pg.chon("Xưởng giả Hai"); ok("Dòng từ kho: không có nút Bỏ dòng", await pg.locator("[data-nc-void]").count() === 1 && /do kho ghi/.test(await pg.chu("[data-nc-rows]"))); await pg.khop("NCC có lô kho"); await pg.xem("cokho");

    // Ghi được nhưng tải lại hỏng: nói rõ đã ghi, ẩn số cũ.
    await traLai(100000, "cash"); may.hongDoc = true; await pg.luu(); ok("Ghi xong mà tải lại hỏng: báo đã ghi, không còn số cũ", /Đã ghi: trả 100\.000/.test(await pg.chu("[data-nc-notice]")) && await pg.co("[data-nc-loaderr]") && !await pg.co("[data-nc-debt]") && !await pg.co("[data-nc-rows]"), await pg.chu("#ncc-body"));
    may.hongDoc = false; await pg.click("[data-nc-reload]"); await pg.yen(); ok("Bấm Tải lại: hiện số mới 1.100.000", tien(await pg.chu("[data-nc-debt]")) === 1100000);
    may.hongDoc = true; await pg.click("[data-nc-back]"); await pg.yen(); ok("Mở danh sách mà không tải được: báo, không hiện số cũ", /Chưa tải được/.test(await pg.chu("[data-nc-loaderr]")) && !await pg.co("[data-nc-total]")); may.hongDoc = false; await pg.click("[data-nc-reload]"); await pg.yen(); await pg.chon("Xưởng giả Hai");
    // Máy chủ từ chối: báo bằng tiếng Việt, giữ nội dung, lần sau là mã mới.
    await pg.click("[data-nc-back]"); await pg.yen(); await pg.click('[data-nc-open="new"]'); await pg.fill("#ncc-name", " xưởng GIẢ hai "); await pg.luu(); ok("Trùng tên: báo rõ, giữ ô", /Đã có nhà cung cấp tên này/.test(await pg.chu("[data-nc-error]")) && await pg.inputValue("#ncc-name") !== ""); const m1 = may.ghi.at(-1).than.p_op;
    await pg.luu(); ok("Bấm lại sau khi bị từ chối: mã lần ghi mới", may.ghi.at(-1).than.p_op !== m1); await pg.click("[data-nc-cancel]");

    // ---------- 2. Đối chiếu tiền tuần ----------
    const tuan = q("select date_trunc('week', private.vn_today())::date"), ra = m => Number(q(`select coalesce(-sum(amount), 0) from public.supplier_moves where kind in ('payment', 'refund') and method = '${m}' and moved_on between '${tuan}' and '${tuan}'::date + 6`));
    const moTuan = async () => { await pg.click('.tab[data-screen="report"]'); await pg.click('#report-tools [data-go="recon"]'); await pg.waitForSelector("[data-rc-ncct]"); };
    await moTuan(); const so = async s => -tien(await pg.chu(s));
    ok("Trả NCC chuyển khoản, tiền mặt khớp sổ (đã trừ tiền NCC trả lại, dòng đã bỏ)", await so("[data-rc-ncct]") === ra("transfer") && await so("[data-rc-nccc]") === ra("cash") && ra("transfer") > 0 && ra("cash") > 0, [await pg.chu("[data-rc-ncct]"), ra("transfer"), await pg.chu("[data-rc-nccc]"), ra("cash")]);
    ok("Cộng tuần đã trừ tiền trả NCC", tien(await pg.chu("#rc-sum-t")) === -ra("transfer") && tien(await pg.chu("#rc-sum-c")) === -ra("cash"));
    const ds = await pg.$$eval("[data-rc-ncc] li b", es => es.map(e => e.textContent)); ok("Cộng danh sách các lần trả = hai dòng trên", -ds.reduce((x, y) => x + tien(y), 0) === ra("transfer") + ra("cash"), ds);
    await pg.$eval("[data-rc-ncc]", e => { e.open = true; }); if (ANH) await pg.screenshot({ path: `${ANH}/ncc_390_tuan.png`, fullPage: true }); ok("390 đối chiếu tuần: không chữ lỗi, không tràn", !XAU.test(await pg.chu("#rc-cash-body")) && !await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth));
    await pg.fill("#rc-transfer", String(-ra("transfer"))); await pg.fill("#rc-cash", String(-ra("cash"))); ok("Nhập số thực: báo khớp", (await pg.chu("#rc-diff")).match(/khớp/g).length === 2, await pg.chu("#rc-diff"));
    await pg.click("#rc-save"); await pg.waitForSelector(".rc-last.ok"); ok("Lưu: máy chủ chụp đúng hai số, app báo khớp", q(`select supplier_transfer_app || ' ' || supplier_cash_app from public.cash_checks`) === `${ra("transfer")} ${ra("cash")}` && !/đã thay đổi/.test(await pg.chu(".rc-last")));
    await pg.vao(); await pg.chon("Xưởng giả Hai"); await traLai(50000, "transfer"); await pg.luu(); await moTuan(); ok("Trả thêm sau khi đã đối chiếu: báo số đã thay đổi", /đã thay đổi/.test(await pg.chu(".rc-last")) && await so("[data-rc-ncct]") === ra("transfer"));
    await pg.click("#rc-prev"); await pg.waitForFunction(() => /0/.test((document.querySelector("[data-rc-ncct]") || {}).innerText || "") && !document.querySelector("[data-rc-ncc]")); ok("Tuần trước: chưa trả NCC, không có danh sách", (await pg.chu("[data-rc-ncct]")) === "−0 đ");
    ok("Không lỗi trang (chủ)", !pg.loi.length, pg.loi); await pg.close();

    // ---------- 3. Hai máy cùng trả ----------
    { const a = { role: "owner" }, b = { role: "owner" }, pa = await moMan(browser, a), pb = await moMan(browser, b); for (const p of [pa, pb]) { await p.vao(); await p.chon("Xưởng giả Hai"); await p.click('[data-nc-open="pay"]'); await p.fill("#nc-amount", "123000"); await p.click('[data-nc-method="cash"]'); }
      const n = soDong(); await pa.luu(); await pb.luu(); ok("Máy thứ hai: số nợ đã đổi, chưa ghi gì, báo kiểm lại", soDong() === n + 1 && /vừa thay đổi/.test(await pb.chu("[data-nc-error]")));
      await pb.click("[data-nc-save]"); await pb.waitForSelector("#dup-ask"); await pb.click("[data-dup-no]"); await pb.yen();
      ok("Máy thứ hai trả cùng số tiền: được hỏi, không ghi trùng, thấy số mới", soDong() === n + 1 && await pa.chu("[data-nc-debt]") === await pb.chu("[data-nc-debt]")); await pa.close(); await pb.close(); }

    // ---------- 3b. Codex soát a378963 (22/12/2026): mỗi mục một bài ----------
    { const m = { role: "owner" }, p = await moMan(browser, m), id = n => `20000000-0000-0000-0000-0000000000${n}`, moi = () => q("select gen_random_uuid()"); await p.vao();
      // Mục 9: ô của màn này không trùng mã với ô "Thêm khách mới".
      await p.click('[data-nc-open="new"]'); const trung = await p.evaluate(() => [...document.querySelectorAll("[id]")].map(e => e.id).filter((x, i, a) => a.indexOf(x) !== i)); ok("Mục 9: không ô nào trùng mã trên trang", !trung.length, trung); await p.click("[data-nc-cancel]");
      kho(`select public.hh86_ncc_them('${moi()}', 'Xưởng giả Ba', null, private.vn_today(), 0)`); const s3 = q("select id from public.suppliers where name = 'Xưởng giả Ba'"), no3 = () => Number(q(`select private.supplier_balance('${s3}')`));
      // Mục 3: giao thẳng 4 kg giá 400.000, thật ra 1 kg là sản phẩm chưa theo dõi kho.
      q("insert into public.products (sku, name, base_unit) values ('N-9', 'Hàng chưa theo dõi kho giả', 'kg')"); ghi(`insert into public.orders (id, customer_id, status, delivery_on) values ('${id(31)}', '${DON}', 'confirmed', private.vn_today())`);
      ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${id(31)}', '${id(31)}', 'N-1', 4, 500000, 'manual')`); kho(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${id(31)}', '[{"line_id":"${id(31)}","cost":400000,"supplier_id":"${s3}"}]', thu.thay('${id(31)}'))`);
      ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${id(31)}', 'wrong_item', 'N-1', 500000, -1, 'Giả', 'approved'), ('${id(31)}', 'wrong_item', 'N-9', 450000, 1, 'Giả', 'approved')`);
      await p.vao(); await p.chon("Xưởng giả Ba"); const co = await p.co("[data-nc-items] [data-nc-price]"); ok("Mục 3: nợ 1.200.000 và hiện rõ 1 kg đang chờ giá, có nút Điền giá", tien(await p.chu("[data-nc-debt]")) === 1200000 && co && /1 kg/.test(await p.chu("[data-nc-items]")), await p.chu("#ncc-body"));
      if (co) { await p.xem("chogia"); await p.click("[data-nc-items] [data-nc-price]"); await p.luu(); ok("… chưa nhập giá: báo, không gửi", /Nhập giá mua/.test(await p.chu("[data-nc-error]"))); await p.fill("#nc-amount", "300000"); await p.xem("diengia"); await p.luu();
        ok("… điền 300.000: nợ đúng 1.500.000, hết chờ giá", tien(await p.chu("[data-nc-debt]")) === 1500000 && no3() === 1500000 && !await p.co("[data-nc-items]") && /Đã ghi: giá mua/.test(await p.chu("[data-nc-notice]")), await p.chu("#ncc-body")); await p.khop("Sau khi điền giá");
        ok("… dòng đó không có nút Bỏ, có nút Sửa giá", !await p.co("[data-nc-void]") && await p.locator("[data-nc-price]").count() === 1); await p.click("[data-nc-price]"); await p.fill("#nc-amount", "0"); await p.luu(); ok("… sửa giá thiếu lý do: báo", /lý do/.test(await p.chu("[data-nc-error]")));
        await p.fill("#nc-note", "Xưởng không tính tiền (giả)"); await p.luu(); ok("… sửa về 0: nợ còn 1.200.000", tien(await p.chu("[data-nc-debt]")) === 1200000 && no3() === 1200000); await p.xem("suagia"); }
      // Mục 4: mua ngoài kho, điều chỉnh ghi lần hai thì hỏi.
      for (const [viec, dau] of [["goods", 1], ["up", 1], ["down", -1]]) { const lam = async () => { await p.click('[data-nc-open="add"]'); await p.selectOption("#nc-kind", viec); await p.fill("#nc-amount", "300000"); await p.fill("#nc-note", "Giả"); await p.click("[data-nc-save]"); };
        await lam(); await p.yen(); const n = soDong(), t0 = no3(); await lam(); const hoi2 = await p.waitForSelector("#dup-ask", { timeout: 2500 }).then(() => true, () => false); const chu = hoi2 ? await p.chu("#dup-ask") : "";
        ok(`Mục 4: ${viec} lần hai cùng số tiền: hỏi lại, chưa ghi`, hoi2 && soDong() === n && /300\.000/.test(chu) && !XAU.test(chu), chu); if (hoi2) { await p.click(viec === "goods" ? "[data-dup-yes]" : "[data-dup-no]"); await p.yen(); ok(`… ${viec}: chọn xong ghi đúng`, no3() === t0 + (viec === "goods" ? dau * 300000 : 0)); } else await p.yen(); }
      // Mục 5: máy khác trả 300.000 đúng lúc màn đang đọc; rồi trả thêm lúc ô ghi đang mở.
      kho(`select public.hh86_ncc_ghi('${moi()}', '${s3}', 'adjust', ${1000000 - no3()}, null, null, 'Về 1 triệu, giả')`); await p.click("[data-nc-back]"); await p.yen();
      m.chen = () => kho(`select public.hh86_ncc_ghi('${moi()}', '${s3}', 'payment', 300000, null, 'cash', null, false, ${no3()})`); await p.click('#ncc-body [data-nc-sel]:has-text("Xưởng giả Ba")'); await p.waitForSelector("[data-nc-rows]"); await p.yen();
      ok("Mục 5: số nợ ở đầu màn = số dư dòng cuối của sổ (700.000)", tien(await p.chu("[data-nc-debt]")) === 700000 && tien(await p.chu("[data-nc-row] [data-nc-after]")) === 700000, [await p.chu("[data-nc-debt]"), await p.chu("[data-nc-row] [data-nc-after]")]);
      await p.click('[data-nc-open="pay"]'); await p.click("[data-nc-all]"); await p.click('[data-nc-method="cash"]'); kho(`select public.hh86_ncc_ghi('${moi()}', '${s3}', 'payment', 100000, null, 'cash', null, false, ${no3()})`); let n5 = soDong(); await p.luu();
      ok("… nợ đổi lúc đang mở ô: không ghi, báo rõ, giữ ô, hiện số mới và phần trả dư", soDong() === n5 && /vừa thay đổi/.test(await p.chu("[data-nc-error]").catch(() => "")) && tien(await p.chu("[data-nc-debt]")) === 600000 && await p.co("#nc-over") && /trả trước/.test(await p.chu("#nc-over")), await p.chu("#ncc-body"));
      if (await p.co("[data-nc-all]")) { await p.xem("nodoi"); await p.click("[data-nc-all]"); await p.luu(); } ok("… bấm Trả hết lại: ghi 600.000, còn 0", no3() === 0 && soDong() === n5 + 1, no3());
      // Mục 6: máy khác trả NCC trong lúc đang đối chiếu.
      m.chenTuan = () => kho(`select public.hh86_ncc_ghi('${moi()}', '${s3}', 'payment', 41000, null, 'transfer', null, false, ${no3()})`); await p.click('.tab[data-screen="report"]'); await p.click('#report-tools [data-go="recon"]'); await p.waitForSelector("[data-rc-ncc]", { state: "attached" });
      const ds6 = (await p.$$eval("[data-rc-ncc] li b", es => es.map(e => e.textContent))).reduce((x, y) => x + tien(y), 0), t6 = tien(await p.chu("[data-rc-ncct]")), c6 = tien(await p.chu("[data-rc-nccc]")); ok("Mục 6: danh sách và hai tổng cùng một lần đọc", ds6 === t6 + c6, [ds6, t6, c6]);
      await p.fill("#rc-transfer", String(tien(await p.chu("#rc-sum-t")))); await p.fill("#rc-cash", String(tien(await p.chu("#rc-sum-c")))); ok("… trên màn đang khớp", (await p.chu("#rc-diff")).match(/khớp/g).length === 2);
      await p.fill("#rc-note", "Giả").catch(() => null); await p.click("#rc-save"); await p.waitForFunction(() => /Đã lưu/.test(document.getElementById("rc-cash-body").innerText)); const c = await p.chu("#rc-cash-body"); ok("… lúc lưu số đã khác: báo CÒN LỆCH theo số máy chủ, không báo khớp", /CÒN LỆCH/.test(c) && !/Đã lưu: khớp/.test(c) && !XAU.test(c), c.slice(0, 400));
      ok("Không lỗi trang (Codex)", !p.loi.length, p.loi); await p.close(); }
    // Mục 7: app mở từ hôm trước, nay sang ngày mới (chỉ xem ô ngày, không ghi).
    { const m = { role: "owner", han: 3 * 86400 }, p = await moMan(browser, m); await p.click('.tab[data-screen="order"]'); const nay = await p.inputValue("#delivery-date"), mai = ad(today, 1); await p.click('.tab[data-screen="customers"]'); await p.clock.setFixedTime(new Date(`${mai}T01:00:00Z`));
      await p.click('.tab[data-screen="order"]'); ok("Mục 7: đơn mới lấy ngày giao là ngày mới", nay === today && await p.inputValue("#delivery-date") === mai, [nay, await p.inputValue("#delivery-date"), mai]);
      await p.vao(); await p.chon("Xưởng giả Ba"); await p.click('[data-nc-open="pay"]'); ok("… ô ngày trả tiền: mặc định và ngày muộn nhất là ngày mới", await p.inputValue("#nc-on") === mai && await p.getAttribute("#nc-on", "max") === mai, [await p.inputValue("#nc-on"), await p.getAttribute("#nc-on", "max")]); await p.close(); }

    // ---------- 3c. Codex soát a378963..7334225 (23/12/2026) ----------
    // Mục 1: hai dòng đơn do hai xưởng giao thẳng, cùng giao nhầm sang một sản phẩm chưa theo dõi kho, cùng giá bán nên hồ sơ gộp một dòng. Chủ chỉ sửa giá bán.
    // Đơn có thật trong cơ sở dữ liệu; app thấy đơn đó qua máy chủ giả; các dòng app gửi đi được ghi nguyên vào cơ sở dữ liệu.
    { const id = n => `20000000-0000-0000-0000-0000000000${n}`, dc = (n, sku, gia, so) => ({ id: id(n) + sku + so, order_line_id: id(n), kind: "wrong_item", sku, unit_price: gia, qty_change: so, goods_change: gia * so, surcharge_change: 0, reason: "Giả", status: "approved", created_at: today + "T02:30:00Z", approved_at: today + "T02:30:00Z", created_by: U, approved_by: U });
      const ncc = {}; for (const x of ["Bốn", "Năm"]) { kho(`select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả ${x}', null, private.vn_today(), 0)`); ncc[x] = q(`select id from public.suppliers where name = 'Xưởng giả ${x}'`); }
      ghi(`insert into public.orders (id, customer_id, status, delivery_on) values ('${id(41)}', '${DON}', 'confirmed', private.vn_today())`);
      ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${id(41)}', '${id(41)}', 'N-1', 4, 500000, 'manual'), ('${id(42)}', '${id(41)}', 'N-1', 4, 500000, 'manual')`);
      kho(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${id(41)}', '[{"line_id":"${id(41)}","cost":400000,"supplier_id":"${ncc["Bốn"]}"},{"line_id":"${id(42)}","cost":400000,"supplier_id":"${ncc["Năm"]}"}]', thu.thay('${id(41)}'))`);
      for (const n of [41, 42]) ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${id(n)}', 'wrong_item', 'N-1', 500000, -1, 'Giả', 'approved'), ('${id(n)}', 'wrong_item', 'N-9', 450000, 1, 'Giả', 'approved')`);
      for (const [x, gia] of [["Bốn", 300000], ["Năm", 200000]]) kho(`select public.hh86_ncc_gia(gen_random_uuid(), (select id from public.supplier_items where supplier_id = '${ncc[x]}' and root_id is null), ${gia})`);
      const xem = () => ["Bốn", "Năm"].map(x => q(`select private.supplier_balance('${ncc[x]}') || ' ' || (select string_agg(trim_scale(qty) || '×' || unit_cost, ',') from private.supplier_item_due('${ncc[x]}'))`)).join(" | "), truoc = xem();
      const m = { role: "owner", truoc: T => { T.products.push({ sku: "N-1", name: "Hàng giả", slip_name: null, base_unit: "kg", is_active: true }, { sku: "N-9", name: "Hàng chưa theo dõi kho giả", slip_name: null, base_unit: "kg", is_active: true });
        T.orders.push(Object.assign({}, T.orders.find(o => o.status === "delivered"), { id: id(41), order_no: 941, customer_id: "c1", delivery_on: today, delivered_at: today + "T02:00:00Z", surcharge_bp: 0, goods_total: 4000000, surcharge_total: 0, grand_total: 4000000, created_at: today + "T01:00:00Z" }));
        for (const n of [41, 42]) T.order_lines.push({ id: id(n), order_id: id(41), sku: "N-1", unit: "kg", qty_ordered: 4, unit_price: 500000, line_amount: 2000000, removed_at: null, price_source: "manual", created_at: today + "T01:00:00Z" });
        T.order_adjustments = [41, 42].flatMap(n => [dc(n, "N-1", 500000, -1), dc(n, "N-9", 450000, 1)]); } }, p = await moMan(browser, m); let gui = null;
      await p.route("**/rest/v1/order_adjustments*", rt => { if (rt.request().method() !== "POST") return rt.fallback(); gui = [].concat(rt.request().postDataJSON()); return rt.fulfill({ status: 201, json: gui.map((x, i) => ({ id: "moi" + i, status: "approved" })) }); });
      await p.click('.tab[data-screen="customers"]'); await p.click('#customer-list [data-id="c1"]'); await p.click(`[data-oadj="${id(41)}"]`); await p.click('[data-okind="entry_fix"]'); const chon = await p.$$eval("#oadj-fixline option", es => es.map(e => [e.value, e.textContent])), gop = chon.filter(x => /chưa theo dõi kho/.test(x[1]));
      ok("Mục 1: hồ sơ gộp 2 kg của hai xưởng thành một dòng", gop.length === 1 && /· 2 kg/.test(gop[0][1]), chon); await p.selectOption("#oadj-fixline", gop[0][0]);
      await p.waitForFunction(() => !/Đang xem hàng này do xưởng nào giao/.test(document.getElementById("oform-body").innerText));   // chưa xem xong thì app nhắc đợi, không gửi
      await p.fill("#oadj-fixprice", "470000"); await p.fill("#oadj-reason", "Sửa giá bán (giả)"); await p.click("#oform-save");
      for (let i = 0; i < 100 && !gui; i++) await p.waitForTimeout(50); ok("… app đã gửi", !!gui);
      ghi(lenhDc(gui));
      ok("… chỉ sửa giá bán: mỗi xưởng giữ đúng kg, giá mua, số nợ", truoc === "1500000 1×300000 | 1400000 1×200000" && xem() === truoc, [truoc, xem(), gui.map(x => [x.order_line_id.slice(-2), x.unit_price, x.qty_change])]);
      ok("Không lỗi trang (mục 1)", !p.loi.length, p.loi); await p.close(); }

    // Chủ DUYỆT 23/12/2026: sửa số kg của dòng gộp hàng hai xưởng thì chọn từng xưởng. Mỗi ca một đơn riêng: hai dòng, Xưởng Bảy và Xưởng Tám giao thẳng, mỗi dòng 1 kg là hàng khác.
    { const id = n => `20000000-0000-0000-0000-${String(n).padStart(12, "0")}`, ncc = {}; for (const x of ["Bảy", "Tám", "Chín"]) { kho(`select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả ${x}', null, private.vn_today(), 0)`); ncc[x] = q(`select id from public.suppliers where name = 'Xưởng giả ${x}'`); }
      const no = x => Number(q(`select private.supplier_balance('${ncc[x]}')`)), dc = (n, sku, gia, so) => ({ id: id(n) + sku + so, order_line_id: id(n), kind: "wrong_item", sku, unit_price: gia, qty_change: so, goods_change: gia * so, surcharge_change: 0, reason: "Giả", status: "approved", created_at: today + "T02:30:00Z", approved_at: today + "T02:30:00Z", created_by: U, approved_by: U });
      // xuong: mỗi dòng đơn một nơi giao (tên xưởng; null: giao thẳng chưa chọn xưởng; "kho": lấy hàng trong kho). them.sua: các điều chỉnh đã ghi thêm sau lần giao nhầm.
      const mo9 = async (a, xuong, them = {}) => { const L2 = xuong.map((x, i) => [a + i, x, [300000, 200000][i] || 0]), ck = them.ck || 0, tien = 2000000 * L2.length - ck;
        if (!them.lai) { ghi(`insert into public.orders (id, customer_id, status, delivery_on, discount_total) values ('${id(a)}', '${DON}', 'draft', private.vn_today(), ${ck})`);
          ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ${L2.map(([n]) => `('${id(n)}', '${id(a)}', 'N-1', 4, 500000, 'manual')`).join(", ")}`); ghi(`update public.orders set status = 'confirmed' where id = '${id(a)}'`);
          kho(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${id(a)}', '${JSON.stringify(L2.filter(x => x[1] !== "kho").map(([n, x]) => Object.assign({ line_id: id(n), cost: 400000 }, x ? { supplier_id: ncc[x] } : {})))}', thu.thay('${id(a)}'))`);
          for (const [n, x, gia] of L2) { ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${id(n)}', 'wrong_item', 'N-1', 500000, -1, 'Giả', 'approved'), ('${id(n)}', 'wrong_item', 'N-9', 450000, 1, 'Giả', 'approved')`);
            if (ncc[x]) kho(`select public.hh86_ncc_gia(gen_random_uuid(), (select id from public.supplier_items where order_line_id = '${id(n)}' and root_id is null), ${gia})`); } }
        const m = Object.assign({ role: "owner", truoc: T => { T.products.push({ sku: "N-1", name: "Hàng giả", slip_name: null, base_unit: "kg", is_active: true }, { sku: "N-9", name: "Hàng chưa theo dõi kho giả", slip_name: null, base_unit: "kg", is_active: true });
          T.orders.push(Object.assign({}, T.orders.find(o => o.status === "delivered"), { id: id(a), order_no: 900 + a, customer_id: "c1", delivery_on: today, delivered_at: today + "T02:00:00Z", surcharge_bp: 0, discount_total: ck, goods_total: tien, surcharge_total: 0, grand_total: tien, created_at: today + "T01:00:00Z" }));
          for (const [n] of L2) T.order_lines.push({ id: id(n), order_id: id(a), sku: "N-1", unit: "kg", qty_ordered: 4, unit_price: 500000, line_amount: 2000000, removed_at: null, price_source: "manual", created_at: today + "T01:00:00Z" });
          T.order_adjustments = L2.flatMap(([n]) => [Object.assign(dc(n, "N-1", 500000, -1), { goods_change: -(500000 - ck / L2.length / 4) }), dc(n, "N-9", 450000, 1)]).concat(them.sua || []); } }, them), p = await moMan(browser, m); p.may = m; p.gui = null;
        await p.route("**/rest/v1/order_adjustments*", rt => { if (rt.request().method() !== "POST") return rt.fallback(); p.gui = [].concat(rt.request().postDataJSON()); return rt.fulfill({ status: 201, json: p.gui.map((x, i) => ({ id: "moi" + i, status: "approved" })) }); });
        await p.click('.tab[data-screen="customers"]'); await p.click('#customer-list [data-id="c1"]'); await p.click(`[data-oadj="${id(a)}"]`); await p.click('[data-okind="entry_fix"]');
        const v = await p.$$eval("#oadj-fixline option", es => es.filter(e => /chưa theo dõi kho/.test(e.textContent)).map(e => e.value)); await p.selectOption("#oadj-fixline", v[0]); await p.waitForFunction(() => !document.querySelector("[data-fix-wait]")); return p; };
      const o = (p, x) => p.locator(`[data-fix-parts] label:has-text("Xưởng giả ${x}") input`);
      // Điền số từng xưởng; mã cũ chỉ có một ô thì điền tổng (để thấy nợ sai ở mã cũ).
      const dien = async (p, so) => { if (await p.co("[data-fix-parts]")) for (const x in so) await o(p, x).fill(String(so[x])); else await p.fill("#oadj-fixqty", String(Object.values(so).reduce((a, b) => a + b, 0))); };
      const gui9 = async p => { await p.fill("#oadj-reason", "Sửa số kg (giả)"); await p.click("#oform-save"); for (let i = 0; i < 60 && !p.gui; i++) await p.waitForTimeout(50);
        ghi(lenhDc(p.gui)); };
      const gon = p => (p.gui || []).map(x => [x.order_line_id.slice(-2), x.unit_price, x.qty_change]);
      const ca = async (ten, a, so, gia, bay, tam) => { const p = await mo9(a, ["Bảy", "Tám"]), b0 = no("Bảy"), t0 = no("Tám");
        if (a === 61) { ok("Dòng gộp hai xưởng: hai ô, đúng tên và số đang ghi", /Xưởng giả Bảy · đang ghi 1 kg/.test(await p.chu("#oform-body")) && /Xưởng giả Tám · đang ghi 1 kg/.test(await p.chu("#oform-body")) && !await p.co("#oadj-fixqty"));
          const k = await p.evaluate(() => ({ chu: document.getElementById("oform-body").innerText, tran: document.documentElement.scrollWidth > window.innerWidth })); ok("… không chữ lỗi, không tràn ngang", !XAU.test(k.chu) && !k.tran, k); if (ANH) await p.screenshot({ path: `${ANH}/ncc_tach_xuong.png` }); }
        await dien(p, so); if (gia) await p.fill("#oadj-fixprice", String(gia)); await gui9(p); ok(`${ten}: đúng nợ từng xưởng`, no("Bảy") - b0 === bay && no("Tám") - t0 === tam, [no("Bảy") - b0, no("Tám") - t0, gon(p)]); ok(`… không lỗi trang (${ten})`, !p.loi.length, p.loi); await p.close(); };
      await ca("Bớt 0,5 kg của Xưởng Bảy", 61, { "Bảy": 0.5, "Tám": 1 }, null, -150000, 0);
      await ca("Thêm 1 kg cho Xưởng Tám", 63, { "Bảy": 1, "Tám": 2 }, null, 0, 200000);
      await ca("Bỏ hết của Bảy, thêm 0,5 kg cho Tám, đổi giá bán", 65, { "Bảy": 0, "Tám": 1.5 }, 470000, -300000, 100000);
      await ca("Chuyển 1 kg từ Bảy sang Tám, tổng không đổi", 67, { "Bảy": 0, "Tám": 2 }, null, -300000, 200000);
      // Codex 7fe4cc7 mục 1, cách 1 (chủ DUYỆT 24/12/2026): đơn có chiết khấu 400.000. Số xem trước = số máy chủ ghi; chuyển kg thì 0 đồng; thêm 0,5 kg hàng giao nhầm là đủ 225.000.
      { const tienDon = n => Number(q(`select coalesce(sum(a.goods_change), 0) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = '${id(n)}'`)), so = x => Number(x.replace(/[^\d-]/g, ""));
        for (const [ten, a, s2, cho] of [["chuyển 0,5 kg từ Bảy sang Tám", 81, { "Bảy": 0.5, "Tám": 1.5 }, 0], ["thêm 0,5 kg cho Tám", 83, { "Bảy": 1, "Tám": 1.5 }, 225000]]) {
          const p = await mo9(a, ["Bảy", "Tám"], { ck: 400000 }), t0 = tienDon(a); await dien(p, s2); const xem = so(await p.chu("#oadj-pv")); await gui9(p); const that = tienDon(a) - t0;
          ok(`Đơn có chiết khấu, ${ten}: xem trước ${cho}, máy chủ ghi đúng số đó`, xem === cho && that === cho, [xem, that, gon(p)]); ok(`… không lỗi trang (${ten})`, !p.loi.length, p.loi); await p.close(); } }
      // Codex 7fe4cc7 mục 2 (24/12/2026): Bảy vừa về 0 kg (ca 67), sửa tiếp: phần thêm là của Tám.
      { const p = await mo9(67, ["Bảy", "Tám"], { lai: true, sua: [[67, -1], [68, 1]].map(([n, so]) => Object.assign(dc(n, "N-9", 450000, so), { id: `sua${n}`, kind: "entry_fix", created_at: today + "T02:40:00Z", approved_at: today + "T02:40:00Z" })) }), b0 = no("Bảy"), t0 = no("Tám");
        ok("Một xưởng về 0 kg rồi mở lại: một ô, đang ghi 2 kg", await p.co("#oadj-fixqty") && await p.inputValue("#oadj-fixqty") === "2"); await p.fill("#oadj-fixqty", "2.5"); await gui9(p);
        ok("… thêm 0,5 kg: chỉ nợ Xưởng Tám tăng", no("Bảy") === b0 && no("Tám") - t0 === 100000, [no("Bảy") - b0, no("Tám") - t0, gon(p)]); await p.close(); }
      // Codex 7fe4cc7 mục 4 (24/12/2026): Bảy, Tám, một dòng lấy kho, một dòng giao thẳng chưa chọn xưởng. Bớt hàng lấy kho thì không được đụng dòng giao thẳng.
      { const p = await mo9(71, ["Bảy", "Tám", "kho", null]), oo = c => p.locator(`[data-fix-parts] label:has-text("${c}") input`), CK = "Hàng không do xưởng giao thẳng", CC = "Hàng giao thẳng, chưa chọn nhà cung cấp";
        ok("Giao thẳng chưa chọn nhà cung cấp: ô riêng, không lẫn với hàng lấy kho", await oo(CK).count() === 1 && await oo(CC).count() === 1 && await oo(CK).inputValue() === "1" && await oo(CC).inputValue() === "1", await p.chu("[data-fix-parts]"));
        await oo(CK).fill(await oo(CC).count() ? "0" : "1"); await gui9(p); ok("… bớt 1 kg hàng lấy kho: ghi vào đúng dòng lấy kho", JSON.stringify(gon(p)) === JSON.stringify([["73", 450000, -1]]), gon(p)); ok("… không lỗi trang (bốn nguồn)", !p.loi.length, p.loi); await p.close(); }
      { const p = await mo9(69, ["Chín", "Chín"]), c0 = no("Chín"); ok("Dòng gộp chỉ một xưởng: vẫn một ô như trước", await p.co("#oadj-fixqty") && !await p.co("[data-fix-parts]")); await p.fill("#oadj-fixqty", "1.5"); await gui9(p); ok("… bớt 0,5 kg từ dòng sau như trước", no("Chín") - c0 === -100000, gon(p)); await p.close(); }
      // Số từng xưởng do máy chủ trả (26/12/2026), nên đơn 61 mở lại phải mang đúng lần bớt 0,5 kg đã ghi ở ca đầu.
      { const p = await mo9(61, ["Bảy", "Tám"], { lai: true, hongXuong: true, sua: [Object.assign(dc(61, "N-9", 450000, -0.5), { id: "sua61", kind: "entry_fix", created_at: today + "T02:40:00Z", approved_at: today + "T02:40:00Z" })] }); ok("Không xem được xưởng: báo rõ, có nút Xem lại", /Chưa xem được/.test(await p.chu("#oform-body")) && await p.co("[data-fix-retry]") && !await p.co("#oadj-fixqty")); await p.fill("#oadj-reason", "Giả"); await p.click("#oform-save"); await p.waitForTimeout(300); ok("… bấm Lưu: không gửi gì", !p.gui && /Chưa biết hàng này/.test(await p.chu("#oform")));
        if (await p.co("[data-fix-retry]")) { p.may.hongXuong = false; await p.click("[data-fix-retry]"); await p.waitForSelector("[data-fix-parts]"); ok("… xem lại thì hiện từng xưởng, lý do đang gõ còn nguyên", await p.inputValue("#oadj-reason") === "Giả"); await o(p, "Bảy").fill(""); await p.click("#oform-save"); await p.waitForTimeout(200); ok("… để trống một xưởng: không gửi, nhắc nhập số", !p.gui && /Nhập số lượng đúng/.test(await p.chu("#oform")));
          await o(p, "Bảy").fill("0.5"); await p.click("#oform-save"); await p.waitForTimeout(200); ok("… số như cũ: báo chưa có gì thay đổi", !p.gui && /Chưa có gì thay đổi/.test(await p.chu("#oform"))); await p.selectOption("#oadj-fixline", { index: 0 }); ok("… chọn dòng thường: một ô như trước", await p.co("#oadj-fixqty") && !await p.co("[data-fix-parts]")); } await p.close(); }
      { const hoi = goi("sales", `select coalesce(json_agg(x), '[]') from public.hh86_kho_dong_xuong('${id(61)}') x`); ok("Bán hàng không hỏi được xưởng của đơn", hoi.status !== 200, hoi); }
      // Antigravity soát 6d8caa8 mục A3 (25/12/2026): "Thêm sản phẩm quên ghi" trên đơn có hàng giao thẳng phải hỏi "Hàng này lấy từ đâu".
      ghi("insert into public.products (sku, name, base_unit) values ('N-K', 'Hàng quên ghi giả', 'kg')"); kho(`select public.hh86_kho_bat(gen_random_uuid(), 'N-K', '[{"qty":20,"cost":150000}]')`);
      const ton = () => Number(q("select coalesce(sum(qty), 0) from public.stock_moves where sku = 'N-K'")), choGia = x => Number(q(`select private.supplier_waiting('${ncc[x]}')`));
      // Đơn a, mỗi dòng 4 kg một nơi giao; them.sua: điều chỉnh đã có; them.role.
      const moA3 = async (a, xuong, them = {}) => { const L2 = xuong.map((x, i) => [a + i, x]), tien = 2000000 * L2.length;
        if (!them.lai) { ghi(`insert into public.orders (id, customer_id, status, delivery_on) values ('${id(a)}', '${DON}', 'draft', private.vn_today())`);
          ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ${L2.map(([n]) => `('${id(n)}', '${id(a)}', 'N-1', 4, 500000, 'manual')`).join(", ")}`); ghi(`update public.orders set status = 'confirmed' where id = '${id(a)}'`);
          if (xuong.every(x => x === "kho")) ghi(`update public.orders set status = 'delivered' where id = '${id(a)}'`);
          else kho(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${id(a)}', '${JSON.stringify(L2.filter(x => x[1] !== "kho").map(([n, x]) => ({ line_id: id(n), cost: 400000, supplier_id: ncc[x] })))}', thu.thay('${id(a)}'))`); }
        const m = Object.assign({ role: "owner", truoc: T => { T.products.push({ sku: "N-1", name: "Hàng giả", slip_name: null, base_unit: "kg", is_active: true }, { sku: "N-K", name: "Hàng quên ghi giả", slip_name: null, base_unit: "kg", is_active: true });
          T.orders.push(Object.assign({}, T.orders.find(o => o.status === "delivered"), { id: id(a), order_no: 900 + a, customer_id: "c1", delivery_on: today, delivered_at: today + "T02:00:00Z", surcharge_bp: 0, discount_total: 0, goods_total: tien, surcharge_total: 0, grand_total: tien, created_at: today + "T01:00:00Z" }));
          for (const [n] of L2) T.order_lines.push({ id: id(n), order_id: id(a), sku: "N-1", unit: "kg", qty_ordered: 4, unit_price: 500000, line_amount: 2000000, removed_at: null, price_source: "manual", created_at: today + "T01:00:00Z" });
          T.order_adjustments = JSON.parse(q(`select coalesce(json_agg(x), '[]') from (select a.*, a.created_at from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = '${id(a)}') x`)); } }, them), p = await moMan(browser, m); p.may = m; p.gui = null;
        await p.route("**/rest/v1/order_adjustments*", rt => { if (rt.request().method() !== "POST") return rt.fallback(); p.gui = [].concat(rt.request().postDataJSON()); const kq = goi(m.role, `with x as (${lenhDc(p.gui)} returning id, status) select json_agg(x) from x`); p.dap = kq; return rt.fulfill({ status: kq.status === 200 ? 201 : kq.status, json: kq.json }); });
        await p.click('.tab[data-screen="customers"]'); await p.click('#customer-list [data-id="c1"]'); await p.click(`[data-oadj="${id(a)}"]`); await p.click('[data-okind="entry_fix"]'); await p.waitForFunction(() => !document.querySelector("[data-fix-wait]")); return p; };
      const themQuen = async (p, kg, noi) => { await p.selectOption("#oadj-fixline", "new"); await p.selectOption("#oadj-fixsku", "N-K"); if (noi && await p.co("#oadj-fixfrom")) await p.selectOption("#oadj-fixfrom", { label: noi }); await p.fill("#oadj-fixqty", String(kg)); await p.fill("#oadj-fixprice", "200000"); await p.fill("#oadj-reason", "Quên ghi (giả)"); };
      const luuA3 = async p => { await p.click("#oform-save"); for (let i = 0; i < 60 && !p.gui; i++) await p.waitForTimeout(50); await p.waitForTimeout(150); };
      const goiGon = p => JSON.stringify((p.gui || []).map(x => [x.order_line_id.slice(-2), x.sku, x.qty_change, "nguon" in x ? x.nguon : "không gửi"]));
      { let p = await moA3(85, ["Bảy", "Tám"]), b0 = no("Bảy"), c0 = choGia("Bảy"); await themQuen(p, 2);
        const muc = await p.co("#oadj-fixfrom") ? await p.$$eval("#oadj-fixfrom option", es => es.map(e => e.textContent)) : [];
        ok("Đơn toàn hàng giao thẳng, thêm sản phẩm quên ghi: hỏi lấy từ đâu, đủ kho và hai xưởng, chưa chọn sẵn", JSON.stringify(muc) === JSON.stringify(["— Chọn nơi lấy hàng —", "Từ kho", "Xưởng giả Bảy", "Xưởng giả Tám"]) && await p.inputValue("#oadj-fixfrom") === "", muc);
        if (ANH) await p.screenshot({ path: `${ANH}/ncc_quen_ghi.png` });
        const k = await p.evaluate(() => ({ chu: document.getElementById("oform-body").innerText, tran: document.documentElement.scrollWidth > window.innerWidth })); ok("… không chữ lỗi, không tràn ngang", !XAU.test(k.chu) && !k.tran, k);
        await luuA3(p); ok("… chưa chọn thì không lưu, nhắc chọn", !p.gui && /Chọn hàng này lấy từ đâu/.test(await p.chu("#oform-error, #oform")), goiGon(p));
        if (await p.co("#oadj-fixfrom")) { await p.selectOption("#oadj-fixfrom", { label: "Từ kho" }); ok("… chọn rồi thì số đã gõ còn nguyên, có tiền xem trước", await p.inputValue("#oadj-fixqty") === "2" && /400/.test(await p.chu("#oadj-pv")), await p.chu("#oadj-pv")); p.gui = null; await luuA3(p); }
        ok("… lấy từ kho: kho trừ 2 kg, không nợ xưởng, không có hàng chờ giá", ton() === 18 && no("Bảy") === b0 && choGia("Bảy") === c0 && /"kho"/.test(goiGon(p)), [ton(), no("Bảy") - b0, choGia("Bảy") - c0, goiGon(p), p.dap]); ok("… không lỗi trang (A3)", !p.loi.length, p.loi); await p.close();
        const t0 = choGia("Tám"); p = await moA3(85, ["Bảy", "Tám"], { lai: true }); await themQuen(p, 1, "Xưởng giả Tám"); await luuA3(p);
        ok("… Xưởng Tám giao: ghi đúng dòng của Tám, một lô chờ giá, kho không đổi", ton() === 18 && choGia("Tám") === t0 + 1 && choGia("Bảy") === c0 && goiGon(p) === JSON.stringify([["86", "N-K", 1, "xuong"]]), [ton(), choGia("Tám") - t0, goiGon(p), p.dap]); await p.close();
        // Sửa lại dòng vừa ghi: 2 kg từ kho và 1 kg của Tám gộp một dòng hiển thị, mỗi nơi một ô.
        p = await moA3(85, ["Bảy", "Tám"], { lai: true }); const v = await p.$$eval("#oadj-fixline option", es => es.filter(e => /quên ghi giả/.test(e.textContent)).map(e => e.value)); await p.selectOption("#oadj-fixline", v[0]);
        const oo = c => p.locator(`[data-fix-parts] label:has-text("${c}") input`), CK = "Hàng không do xưởng giao thẳng";
        ok("Dòng gộp hàng kho và hàng xưởng trên cùng đơn: mỗi nơi một ô, đúng số", await oo(CK).count() === 1 && await oo(CK).inputValue() === "2" && await oo("Xưởng giả Tám").inputValue() === "1", await p.chu("#oform-body"));
        if (await oo(CK).count()) { await oo(CK).fill("0.5"); await p.fill("#oadj-reason", "Giả"); await luuA3(p); ok("… bớt 1,5 kg phần kho: kho cộng lại, xưởng giữ nguyên", ton() === 19.5 && choGia("Tám") === t0 + 1, [ton(), goiGon(p), p.dap]); } await p.close();
        ghi(`update public.customers set owner_id = '${NGUOI.sales}' where id = (select customer_id from public.orders where id = '${id(85)}')`);
        p = await moA3(85, ["Bảy", "Tám"], { lai: true, role: "sales" }); await themQuen(p, 1); const kh = await p.co("#oadj-fixfrom"); await luuA3(p);
        ok("Bán hàng: không thấy tên xưởng; máy chủ từ chối, câu báo chỉ rõ việc phải làm", !kh && p.dap && p.dap.status !== 200 && p.dap.json.message === "HH86_STOCK_SOURCE" && /Chủ hoặc kế toán vào Điều chỉnh/.test(await p.chu("#oform")) && !/Xưởng giả/.test(await p.chu("#oform")), [p.dap, (await p.chu("#oform")).slice(-300)]); await p.close(); }
      { const p = await moA3(87, ["kho", "Chín"]), c0 = choGia("Chín"); await themQuen(p, 1, "Từ kho"); await luuA3(p); ok("Đơn lẫn hai nguồn, lấy từ kho: ghi vào dòng lấy kho", ton() === 18.5 && choGia("Chín") === c0 && goiGon(p) === JSON.stringify([["87", "N-K", 1, "kho"]]), [ton(), goiGon(p), p.dap]); await p.close(); }
      { const p = await moA3(90, ["Chín", "kho"]), c0 = choGia("Chín"); await themQuen(p, 1, "Từ kho"); await luuA3(p); ok("… dòng đầu là hàng giao thẳng: vẫn ghi vào dòng lấy kho, không tính nợ xưởng", ton() === 17.5 && choGia("Chín") === c0 && goiGon(p) === JSON.stringify([["91", "N-K", 1, "kho"]]), [ton(), choGia("Chín") - c0, goiGon(p), p.dap]); await p.close(); }
      { const p = await moA3(93, ["kho"]); await themQuen(p, 1); const hoi = await p.co("#oadj-fixfrom"); await luuA3(p); ok("Đơn không có hàng giao thẳng: không hỏi thêm, gửi y như cũ", !hoi && ton() === 16.5 && goiGon(p) === JSON.stringify([["93", "N-K", 1, "không gửi"]]), [hoi, ton(), goiGon(p), p.dap]); await p.close(); }
      // Codex soát b0efd1b mục 1 (26/12/2026): xưởng giao 4, thêm 1 từ kho, khách trả hết 5, xưởng giao thêm 1. Sửa 1 thành 2: phần thêm là của xưởng, không phải của kho.
      { kho("select public.hh86_kho_nhap_lo(gen_random_uuid(), 'N-1', 9, 300000)"); (await moA3(95, ["Chín"])).close(); const sua = (kind, so, nguon) => ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status, nguon) values ('${id(95)}', '${kind}', ${so}, 'Giả', 'approved', ${nguon})`);
        sua("entry_fix", 1, "'kho'"); sua("return", -5, "null"); sua("entry_fix", 1, "'xuong'"); const p = await moA3(95, ["Chín"], { lai: true }), b0 = no("Chín"), t1 = Number(q("select sum(qty) from public.stock_moves where sku = 'N-1'"));
        await p.selectOption("#oadj-fixline", { index: 0 }); ok("Khách trả hết rồi xưởng giao thêm 1: một ô, đang ghi 1 kg", await p.co("#oadj-fixqty") && await p.inputValue("#oadj-fixqty") === "1", await p.chu("#oform-body")); await p.fill("#oadj-fixqty", "2"); await p.fill("#oadj-reason", "Giả"); await luuA3(p);
        ok("… sửa 1 thành 2: tính cho xưởng, kho không đổi", goiGon(p) === JSON.stringify([["95", "N-1", 1, "xuong"]]) && no("Chín") - b0 === 400000 && Number(q("select sum(qty) from public.stock_moves where sku = 'N-1'")) === t1, [goiGon(p), no("Chín") - b0, p.dap]); ok("… không lỗi trang (trả hết rồi giao thêm)", !p.loi.length, p.loi); await p.close(); }
      // Phiên soát 5b167f7 mục 1 (26/12/2026): gộp hai dòng đơn về một giá rồi tách lại. Mỗi bước mở app với đúng số đang có trong cơ sở dữ liệu, sửa một dòng hiển thị,
      // rồi xem: số của dòng đó đúng số đã nhập, các dòng khác không đổi, nợ khách và nợ từng xưởng đúng.
      { // Dòng: [xưởng, kg, giá bán]; giá mua 80.000; thu thêm 4,5%. Đơn có mã g0, các dòng g1, g2 (g: một chữ a–f).
        const lap = (g, dong) => { ghi(`insert into public.orders (id, customer_id, status, delivery_on, surcharge_bp) values ('${id(g + 0)}', '${DON}', 'draft', private.vn_today(), 450)`);
          ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ${dong.map(([, kg, gia], i) => `('${id(g + (i + 1))}', '${id(g + 0)}', 'N-1', ${kg}, ${gia}, 'manual')`).join(", ")}`); ghi(`update public.orders set status = 'confirmed' where id = '${id(g + 0)}'`);
          kho(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${id(g + 0)}', '${JSON.stringify(dong.map(([x], i) => ({ line_id: id(g + (i + 1)), cost: 80000, supplier_id: ncc[x] })))}', thu.thay('${id(g + 0)}'))`); };
        const bang = (b, g, cot = "order_id") => JSON.parse(q(`select coalesce(json_agg(x), '[]') from public.${b} x where x.${cot} = '${id(g + 0)}'`));
        const moG = async (g, them = {}) => { const m = Object.assign({ role: "owner", truoc: T => { T.products.push({ sku: "N-1", name: "Hàng giả", slip_name: null, base_unit: "kg", is_active: true }); T.orders.push(Object.assign(bang("orders", g, "id")[0], { customer_id: "c1" })); T.order_lines.push(...bang("order_lines", g));
            T.returned_goods = bang("returned_goods", g); T.order_adjustments = JSON.parse(q(`select coalesce(json_agg(a), '[]') from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = '${id(g + 0)}'`)); } }, them), p = await moMan(browser, m); p.may = m; p.gui = null; p.soGui = 0;
          await p.route("**/rest/v1/order_adjustments*", rt => { if (rt.request().method() !== "POST") return rt.fallback(); p.soGui++; p.gui = [].concat(rt.request().postDataJSON()); const kq = goi(m.role, `with x as (${lenhDc(p.gui)} returning id, status) select json_agg(x) from x`); p.dap = kq; return rt.fulfill({ status: kq.status === 200 ? 201 : kq.status, json: kq.json }); });
          await p.click('.tab[data-screen="customers"]'); await p.click('#customer-list [data-id="c1"]'); if (them.mayKhac) them.mayKhac(); await p.click(`[data-oadj="${id(g + 0)}"]`); await p.click('[data-okind="entry_fix"]'); await p.waitForFunction(() => !document.querySelector("[data-fix-wait]")); return p; };
        const dongHien = p => p.$$eval("#oadj-fixline option", es => es.filter(e => e.value !== "new" && e.value !== "none").map(e => e.textContent.split(" · ")[1].replace(/\s+/g, " ").replace(/ kg × /, "×").replace(/[ .₫đ]/g, "")).sort().join(" "));
        const chon = async (p, dong) => { const v = await p.$$eval("#oadj-fixline option", (es, d) => (es.find(e => d === "mới" ? e.value === "new" : e.textContent.split(" · ").length > 1 && e.textContent.split(" · ")[1].replace(/ kg × /, "×").replace(/[\s .₫đ]/g, "") === d) || {}).value, dong); if (v === undefined) throw new Error("không thấy dòng " + dong + ": " + await dongHien(p)); await p.selectOption("#oadj-fixline", v); };
        // buoc: chọn dòng, nhập số, lưu. x: { dong, gia, kg | phan: { nơi: kg }, noi }. can: các dòng phải hiện sau đó. tru: nợ từng xưởng phải đổi bao nhiêu kg.
        const khach = g => Number(q(`select sum(goods_due + surcharge_due) from public.receivable_balances where order_id = '${id(g + 0)}'`)), NOI = ["Bảy", "Tám", "Chín"], KHO = "Hàng không do xưởng giao thẳng";
        const buoc = async (ten, g, x, can, doi = {}, goi_ = null) => { const p = await moG(g), n0 = NOI.map(no); try { await chon(p, x.dong); } catch (e) { ok(ten, false, e.message); return void await p.close(); } if (x.dong === "mới") { await p.selectOption("#oadj-fixsku", "N-1"); await p.selectOption("#oadj-fixfrom", { label: x.noi }); }
          if (x.phan) for (const [k, v] of Object.entries(x.phan)) await p.fill(`[data-fix-parts] label:has-text("${k}") input`, String(v)); else if (x.kg !== undefined) await p.fill("#oadj-fixqty", String(x.kg));
          if (x.gia) await p.fill("#oadj-fixprice", String(x.gia)); await p.fill("#oadj-reason", "Giả"); await luuA3(p); const loiO = p.dap && p.dap.status !== 200 ? p.dap.json : p.gui ? null : await p.chu("#oform-body"), gui = goiGon(p); await p.close();
          const s2 = await moG(g), hien = await dongHien(s2); await s2.close(); const d = Object.fromEntries(NOI.map((k, i) => [k, (no(k) - n0[i]) / 80000]).filter(([, v]) => v));
          ok(`${ten}: dòng đã sửa đúng số đã nhập, dòng khác không đổi`, hien === can.slice().sort().join(" "), { hien, can, gui, loiO }); ok(`… nợ xưởng đổi đúng (${ten})`, JSON.stringify(d) === JSON.stringify(doi), { d, doi, gui }); if (goi_) ok(`… gửi đúng ${goi_} (${ten})`, gui === goi_, gui); };
        const kg = x => `[["${x[0]}","N-1",${x[1]},"${x[2]}"]]`;
        // Ca phiên soát dựng.
        { const c0 = no("Bảy"); lap("a", [["Bảy", 5, 100000], ["Bảy", 2, 120000]]);
          await buoc("Ca soát: đổi giá dòng hai về 100.000", "a", { dong: "2×120000", gia: 100000 }, ["7×100000"]); await buoc("Ca soát: sửa dòng gộp 7 thành 5", "a", { dong: "7×100000", kg: 5 }, ["5×100000"], { "Bảy": -2 });
          await buoc("Ca soát: thêm quên ghi 2 kg giá 120.000", "a", { dong: "mới", noi: "Xưởng giả Bảy", kg: 2, gia: 120000 }, ["5×100000", "2×120000"], { "Bảy": 2 }, kg(["a2", 2, "xuong"])); await buoc("Ca soát: sửa 5 thành 8", "a", { dong: "5×100000", kg: 8 }, ["8×100000", "2×120000"], { "Bảy": 3 }, kg(["a1", 3, "xuong"]));
          ok("Ca soát: nợ khách 1.086.800, nợ xưởng 800.000", khach("a") === 1086800 && no("Bảy") - c0 === 800000, [khach("a"), no("Bảy") - c0]);
          await buoc("Ca soát: sửa 8 thành 6", "a", { dong: "8×100000", kg: 6 }, ["6×100000", "2×120000"], { "Bảy": -2 }, kg(["a1", -2, "xuong"])); await buoc("Ca soát: giảm dòng 100.000 về 0", "a", { dong: "6×100000", kg: 0 }, ["2×120000"], { "Bảy": -6 }, kg(["a1", -6, "xuong"])); await buoc("Ca soát: giảm nốt về 0", "a", { dong: "2×120000", kg: 0 }, [], { "Bảy": -2 }, kg(["a2", -2, "xuong"])); }
        // Dòng hai trả hết, hàng hỏng khách chịu (phần đó ở lại giá cũ, không sửa bớt được), rồi thêm ở giá mới.
        { lap("b", [["Bảy", 5, 100000], ["Bảy", 2, 120000]]); ghi(`insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason, status) values ('${id("ba")}', '${id("b2")}', 'return', -2, 'Giả', 'approved')`);
          ghi(`insert into public.returned_goods (order_id, order_line_id, adjustment_id, qty, condition, payer) values ('${id("b0")}', '${id("b2")}', '${id("ba")}', 2, 'discard', 'customer')`);
          await buoc("Khách chịu hàng hỏng ở giá cũ: thêm 1 kg giá mới", "b", { dong: "mới", noi: "Xưởng giả Bảy", kg: 1, gia: 110000 }, ["5×100000", "2×120000", "1×110000"], { "Bảy": 1 }, kg(["b2", 1, "xuong"]));
          { const p = await moG("b"); await chon(p, "2×120000"); ok("… dòng giá cũ chỉ có phần khách chịu: một ô, đang ghi 2 kg, không tính lẫn phần giá mới", await p.co("#oadj-fixqty") && await p.inputValue("#oadj-fixqty") === "2" && !await p.co("[data-fix-lech]"), await p.chu("#oform-body")); await p.fill("#oadj-reason", "Giả"); await p.click("#oform-save"); await p.waitForTimeout(200); ok("… để nguyên 2: báo chưa có gì thay đổi, không gửi", !p.gui && /Chưa có gì thay đổi/.test(await p.chu("#oform")), p.gui); await p.close(); }
          await buoc("Khách chịu ở giá cũ: sửa dòng giá mới 1 thành 3", "b", { dong: "1×110000", kg: 3 }, ["5×100000", "2×120000", "3×110000"], { "Bảy": 2 }, kg(["b2", 2, "xuong"])); await buoc("Khách chịu ở giá cũ: sửa dòng 5 thành 6", "b", { dong: "5×100000", kg: 6 }, ["6×100000", "2×120000", "3×110000"], { "Bảy": 1 }, kg(["b1", 1, "xuong"]));
          await buoc("Khách chịu ở giá cũ: gộp dòng giá mới về 100.000", "b", { dong: "3×110000", gia: 100000 }, ["9×100000", "2×120000"]); await buoc("Khách chịu ở giá cũ: sửa dòng gộp 9 thành 7", "b", { dong: "9×100000", kg: 7 }, ["7×100000", "2×120000"], { "Bảy": -2 }, kg(["b2", -2, "xuong"])); }
        // Hai xưởng gộp một dòng, một xưởng về 0 rồi quay lại ở giá khác.
        { lap("c", [["Bảy", 3, 100000], ["Tám", 2, 120000]]); await buoc("Hai xưởng: đổi giá dòng xưởng Tám", "c", { dong: "2×120000", gia: 100000 }, ["5×100000"]); await buoc("Hai xưởng: xưởng Tám về 0", "c", { dong: "5×100000", phan: { "Xưởng giả Tám": 0 } }, ["3×100000"], { "Tám": -2 });
          await buoc("Hai xưởng: thêm lại 2 kg của Tám giá 120.000", "c", { dong: "mới", noi: "Xưởng giả Tám", kg: 2, gia: 120000 }, ["3×100000", "2×120000"], { "Tám": 2 }); await buoc("Hai xưởng: sửa dòng của Bảy 3 thành 4", "c", { dong: "3×100000", kg: 4 }, ["4×100000", "2×120000"], { "Bảy": 1 }, kg(["c1", 1, "xuong"]));
          await buoc("Hai xưởng: gộp lại, mỗi xưởng một số mới", "c", { dong: "4×100000", gia: 120000 }, ["6×120000"]); await buoc("Hai xưởng: Bảy 4 thành 1, Tám 2 thành 2,5", "c", { dong: "6×120000", phan: { "Xưởng giả Bảy": 1, "Xưởng giả Tám": 2.5 } }, ["3,5×120000"], { "Bảy": -3, "Tám": 0.5 }); }
        // Lẫn hàng xưởng và hàng kho trên cùng dòng đơn.
        { kho("select public.hh86_kho_nhap_lo(gen_random_uuid(), 'N-1', 30, 70000)"); const tk = () => Number(q("select sum(qty) from public.stock_moves where sku = 'N-1'")), t0 = tk(); lap("d", [["Bảy", 3, 100000], ["Bảy", 2, 120000]]);
          await buoc("Lẫn kho: thêm 1 kg từ kho giá 120.000", "d", { dong: "mới", noi: "Từ kho", kg: 1, gia: 120000 }, ["3×100000", "3×120000"], {}, kg(["d2", 1, "kho"])); await buoc("Lẫn kho: đổi giá cả hai nguồn về 100.000", "d", { dong: "3×120000", gia: 100000 }, ["6×100000"]);
          await buoc("Lẫn kho: xưởng 5 thành 3, kho 1 thành 0", "d", { dong: "6×100000", phan: { "Xưởng giả Bảy": 3, [KHO]: 0 } }, ["3×100000"], { "Bảy": -2 }); await buoc("Lẫn kho: thêm 2 kg từ kho giá 120.000", "d", { dong: "mới", noi: "Từ kho", kg: 2, gia: 120000 }, ["3×100000", "2×120000"], {}, kg(["d2", 2, "kho"]));
          await buoc("Lẫn kho: sửa dòng xưởng 3 thành 4", "d", { dong: "3×100000", kg: 4 }, ["4×100000", "2×120000"], { "Bảy": 1 }, kg(["d1", 1, "xuong"])); ok("Lẫn kho: kho xuất đúng 2 kg", tk() - t0 === -2, tk() - t0); await buoc("Lẫn kho: giảm dòng xưởng về 0", "d", { dong: "4×100000", kg: 0 }, ["2×120000"], { "Bảy": -4 }, kg(["d1", -4, "xuong"])); await buoc("Lẫn kho: giảm dòng kho về 0", "d", { dong: "2×120000", kg: 0 }, [], {}, kg(["d2", -2, "kho"])); ok("Lẫn kho: hàng kho về đủ", tk() === t0, tk() - t0); }
        // Chốt: số máy chủ trả không khớp số đang hiện thì không gửi, có nút Tải lại.
        { lap("e", [["Bảy", 5, 100000]]); for (const [ten, sua] of [["tổng nhiều hơn", c => { c.xuong += 1; }], ["tổng ít hơn", c => { c.xuong -= 1; }], ["có nguồn âm", c => { c.xuong += 1; c.kho -= 1; }]]) { const p = await moG("e", { suaXuong: r => r.forEach(x => x.con.forEach(sua)) }); await chon(p, "5×100000"); await p.fill("#oadj-reason", "Lý do giả");
            ok(`Số từng nguồn lệch (${ten}): báo rõ, không cho nhập`, await p.co("[data-fix-lech]") && /Tải lại/.test(await p.chu("[data-fix-lech]")) && !await p.co("#oadj-fixqty") && !await p.co("[data-fix-parts]"), await p.chu("#oform-body")); await p.fill("#oadj-fixprice", "90000"); await p.click("#oform-save"); await p.waitForTimeout(250); ok("… bấm Lưu: không gửi gì", !p.gui, p.gui);
            if (await p.co("[data-fix-reload]")) { p.may.suaXuong = null; await p.click("[data-fix-reload]"); await p.waitForSelector("#oadj-fixqty"); ok("… bấm Tải lại: hiện đúng 5 kg, lý do đang gõ còn nguyên", await p.inputValue("#oadj-fixqty") === "5" && await p.inputValue("#oadj-reason") === "Lý do giả", await p.chu("#oform-body")); }
            ok(`… không lỗi trang (${ten})`, !p.loi.length && !XAU.test(await p.chu("#oform-body")), p.loi); await p.close(); } }
        // Codex soát 0829a27, 4 lỗi của nút Tải lại (chủ DUYỆT 26/12/2026). Đơn A 5 kg × 100.000, B 2 kg × 120.000 cùng xưởng, giá mua 80.000. Mở hồ sơ, máy khác đổi đơn,
        // rồi mới mở ô Sửa ghi sai: số từng nơi (mới) lệch số trên màn (cũ) nên app hiện nút Tải lại.
        { const DON2 = [["Bảy", 5, 100000], ["Bảy", 2, 120000]], B = "2×120000", A = "5×100000", LY = "#oadj-reason", XAUTAI = /Đã ghi|chưa rõ/i;
          const lech = r => r.forEach(x => x.con.forEach(c => { c.xuong += 1; }));   // ép lệch, cho ca mà máy khác đổi xong số từng nơi vẫn khớp
          const dongBoG = (p, g, bo) => { const T = p.T, o = id(g + 0), L3 = bang("order_lines", g), khac = (ten, f) => { T[ten] = (T[ten] || []).filter(x => !f(x)); };
            khac("orders", x => x.id === o); khac("order_lines", x => x.order_id === o); khac("returned_goods", x => x.order_id === o); khac("delivery_reversals", x => x.order_id === o); khac("order_adjustments", x => L3.some(l => l.id === x.order_line_id)); if (bo) return;
            T.orders.push(Object.assign(bang("orders", g, "id")[0], { customer_id: "c1" })); T.order_lines.push(...L3); T.returned_goods.push(...bang("returned_goods", g)); T.delivery_reversals.push(...bang("delivery_reversals", g).map(x => Object.assign(x, { customer_id: "c1" })));
            T.order_adjustments.push(...JSON.parse(q(`select coalesce(json_agg(a), '[]') from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = '${o}'`))); };
          const tra = (g, k, so) => ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('${id(g + k)}', 'return', -${so}, 'Giả', 'approved')`);
          const doiGia = (g, k, so, tu, den) => ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status, nguon) values ('${id(g + k)}', 'entry_fix', 'N-1', ${tu}, -${so}, 'Giả', 'approved', 'xuong'), ('${id(g + k)}', 'entry_fix', 'N-1', ${den}, ${so}, 'Giả', 'approved', 'xuong')`);
          const suaSo = (g, k, so) => ghi(`insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status, nguon) values ('${id(g + k)}', 'entry_fix', ${so}, 'Giả', 'approved', 'xuong')`);
          const nham = (g, k, so) => ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${id(g + k)}', 'wrong_item', 'N-1', 120000, -${so}, 'Giả', 'approved'), ('${id(g + k)}', 'wrong_item', 'N-9', 90000, ${so}, 'Giả', 'approved')`);
          const huyG = (g, loai) => kho(`select to_json(public.hh86_ghi_huy_giao(gen_random_uuid(), '${id(g + 0)}', '${loai}', 'Giả', null, ${loai === "cancel_order" ? "'before_delivery'" : "null"}, 'approved', null))`);
          // Bấm Lưu bằng mọi cách, kể cả khi nút đang khóa (phím Enter, trình duyệt cũ).
          const epLuu = async p => { await p.evaluate(() => { const f = document.getElementById("oform-body"); f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await p.waitForTimeout(200); };
          const moRong = p => p.isVisible("#oform"), khoa = async p => !await moRong(p) || !await p.locator("#oform-save").count() || await p.isDisabled("#oform-save"), chuTai = async p => (await moRong(p) ? await p.chu("#oform") : "") + " | " + await p.evaluate(() => ["data-error", "late"].map(x => document.getElementById(x)).filter(x => !x.hidden).map(x => x.innerText).join(" | "));
          const doiXong = p => p.waitForFunction(() => document.getElementById("oform").hidden || (!document.querySelector("[data-fix-wait]") && !document.querySelector("[data-fix-lech]")), null, { timeout: 3000 }).then(() => p.waitForTimeout(100), () => null);
          const ca = async (ten, f) => { let p; try { await f(x => (p = x)); if (p) { ok(`… không lỗi trang (${ten})`, !p.loi.length && (!await moRong(p) || !XAU.test(await p.chu("#oform-body"))), p.loi); } } catch (e) { ok(`${ten}: chạy được`, false, e.message); } if (p) await p.close(); };
          // Mở với B đang chọn, đã lệch. Trả p.
          const moLech = async (g, them) => { const p = await moG(g, them); await chon(p, B); await p.waitForSelector("[data-fix-reload]"); return p; };
          const chonLai = async p => ({ dong: await p.inputValue("#oadj-fixline"), chu: await p.co("[data-fix-gone]"), o: await p.co("#oadj-fixqty") || await p.co("[data-fix-parts]") || await p.co("#oadj-fixprice") || await p.co("#oadj-fixsku") || await p.co("#oadj-fixfrom"), khoa: await khoa(p), lyDo: await p.inputValue(LY) });
          const PHAI = JSON.stringify({ dong: "none", chu: true, o: false, khoa: true, lyDo: "" });

          // Lỗi 1: dòng đang sửa không còn như lúc chọn thì không tự chọn dòng khác, khóa Lưu tới khi tự chọn.
          const hetDong = (ten, g, mayKhac, con, ep, sau) => ca(ten, async giu => { const n1 = no("Bảy"); lap(g, DON2); const p = giu(await moLech(g, { mayKhac: () => mayKhac(g), suaXuong: ep ? lech : null })); await p.fill(LY, "Lý do của B"); await p.fill("#oadj-fixprice", "123000"); p.may.suaXuong = null; dongBoG(p, g); const n0 = no("Bảy"), k0 = khach(g);
            await p.click("[data-fix-reload]"); await doiXong(p); const x = await chonLai(p), hien = await dongHien(p); ok(`${ten}: không tự chọn dòng nào, khóa Lưu, không mang số cũ sang`, JSON.stringify(x) === PHAI, x); ok(`… các dòng đúng số mới (${ten})`, hien === con.slice().sort().join(" "), hien);
            await epLuu(p); await p.fill(LY, "Gõ khi chưa chọn dòng"); await epLuu(p); await p.click('[data-okind="short"]'); await p.click('[data-okind="entry_fix"]'); await epLuu(p); ok(`… đổi loại qua lại, bấm Lưu: vẫn chưa chọn dòng, 0 lệnh ghi (${ten})`, p.soGui === 0 && await p.inputValue("#oadj-fixline") === "none" && no("Bảy") === n0 && khach(g) === k0, [p.gui, await p.inputValue("#oadj-fixline")]); if (sau) await sau(p, g, n1); });
          await hetDong("B trả hết", "1a", g => tra(g, 2, 2), [A], false, async (p, g, n1) => { ok("B trả hết: A vẫn 5 kg, nợ khách 522.500, nợ xưởng 560.000", khach(g) === 522500 && no("Bảy") - n1 === 560000 && await dongHien(p) === A, [khach(g), no("Bảy") - n1]);
            await chon(p, A); const sau = [await p.inputValue("#oadj-fixqty"), await p.inputValue("#oadj-fixprice"), await p.isDisabled("#oform-save"), await p.co("[data-fix-gone]")]; ok("… chủ tự chọn A: đúng số của A, hết câu báo, mở Lưu", JSON.stringify(sau) === JSON.stringify(["5", await p.inputValue("#oadj-fixprice"), false, false]) && /^100[.,]?000$/.test(sau[1]), sau);
            await p.fill("#oadj-fixqty", "6"); await p.fill(LY, "Sửa A"); await luuA3(p); ok("… lưu A 5 thành 6: gửi đúng +1 vào A, đúng lý do", goiGon(p) === kg([g + "1", 1, "xuong"]).replace(g + "1", (g + "1").slice(-2)) && p.gui[0].reason === "Sửa A" && p.dap.status === 200, [p.gui, p.dap]); });
          await hetDong("B đổi giá", "1b", g => doiGia(g, 2, 2, 120000, 110000), [A, "2×110000"], true, async (p, g) => { await chon(p, "2×110000"); await p.fill("#oadj-fixqty", "3"); await p.fill(LY, "Sửa B giá mới"); await luuA3(p); ok("… chủ tự chọn dòng giá mới, sửa 2 thành 3: gửi +1 đúng giá 110.000", p.soGui === 1 && p.gui.length === 1 && p.gui[0].order_line_id === id(g + 2) && p.gui[0].unit_price === 110000 && p.gui[0].qty_change === 1 && p.dap.status === 200, [p.gui, p.dap]); });
          await hetDong("B gộp vào A", "1c", g => doiGia(g, 2, 2, 120000, 100000), ["7×100000"], true);
          await hetDong("B đổi hàng", "1d", g => nham(g, 2, 2), [A, "2×90000"], false);
          await hetDong("Hết cả đơn", "1e", g => { tra(g, 1, 5); tra(g, 2, 2); }, [], false, async p => { await chon(p, "mới"); ok("… tự chọn Thêm sản phẩm quên ghi: các ô trống, hỏi lấy từ đâu", await p.inputValue("#oadj-fixqty") === "" && await p.inputValue("#oadj-fixsku") === "" && await p.co("#oadj-fixfrom") && !await p.co("[data-fix-gone]")); });
          // Đang sửa dòng A: máy khác gộp B vào A (5 thành 7), hoặc dòng gộp bị tách ra. Cùng tên dòng, cùng giá nhưng không còn là dòng đã chọn.
          await ca("A nhận thêm B", async giu => { lap("1f", DON2); const p = giu(await moG("1f", { mayKhac: () => doiGia("1f", 2, 2, 120000, 100000), suaXuong: lech })); await chon(p, A); await p.waitForSelector("[data-fix-reload]"); await p.fill(LY, "Cũ"); p.may.suaXuong = null; dongBoG(p, "1f"); await p.click("[data-fix-reload]"); await doiXong(p); const x = await chonLai(p); ok("Đang sửa A mà B gộp vào A: phải tự chọn lại", JSON.stringify(x) === PHAI && await dongHien(p) === "7×100000", x); });
          await ca("dòng gộp bị tách", async giu => { lap("2a", [["Bảy", 5, 100000], ["Bảy", 2, 120000]]); doiGia("2a", 2, 2, 120000, 100000); const p = giu(await moG("2a", { mayKhac: () => doiGia("2a", 2, 2, 100000, 120000), suaXuong: lech })); await chon(p, "7×100000"); await p.waitForSelector("[data-fix-reload]"); p.may.suaXuong = null; dongBoG(p, "2a"); await p.click("[data-fix-reload]"); await doiXong(p); const x = await chonLai(p); ok("Đang sửa dòng gộp 7 mà máy khác tách ra: phải tự chọn lại", JSON.stringify(x) === PHAI && await dongHien(p) === "2×120000 5×100000", x); });
          // Hai sản phẩm khác nhau X, Y (dòng hai là N-9, chưa theo dõi kho).
          await ca("hai sản phẩm X, Y", async giu => { const g = "2b"; lap(g, DON2); nham(g, 2, 2); const p = giu(await moG(g, { mayKhac: () => ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${id(g + 2)}', 'return', 'N-9', 90000, -2, 'Giả', 'approved')`) })); await chon(p, "2×90000"); await p.waitForSelector("[data-fix-reload]"); await p.fill(LY, "Lý do Y"); dongBoG(p, g); await p.click("[data-fix-reload]"); await doiXong(p); const x = await chonLai(p); ok("X, Y khác nhau, Y trả hết: không nhảy sang X", JSON.stringify(x) === PHAI && await dongHien(p) === A, x); await epLuu(p); ok("… 0 lệnh ghi (X, Y)", p.soGui === 0, p.gui); });
          // B chỉ đổi số: vẫn là dòng đó, hiện số mới, giữ lý do. Gửi đúng phần chênh.
          await ca("B chỉ đổi số", async giu => { const g = "2c"; lap(g, DON2); const p = giu(await moLech(g, { mayKhac: () => suaSo(g, 2, 1) })); await p.fill(LY, "Lý do B"); dongBoG(p, g); await p.click("[data-fix-reload]"); await doiXong(p);
            const x = [await p.inputValue("#oadj-fixqty"), await p.inputValue(LY), await p.co("[data-fix-gone]"), (await p.$eval("#oadj-fixline", e => e.selectedOptions[0].textContent)).includes("3 kg")]; ok("B chỉ đổi số 2 thành 3: giữ B, hiện 3, giữ lý do", JSON.stringify(x) === JSON.stringify(["3", "Lý do B", false, true]), x); await p.fill("#oadj-fixqty", "5"); await luuA3(p); ok("… sửa 3 thành 5: gửi +2 vào B, 5 dòng A không đổi", p.gui && p.gui.length === 1 && p.gui[0].order_line_id === id(g + 2) && p.gui[0].qty_change === 2 && p.dap.status === 200 && khach(g) === Math.round((500000 + 600000) * 1.045), [p.gui, p.dap, khach(g)]); });
          // Mở lần đầu vẫn chọn sẵn dòng đầu.
          await ca("mở lần đầu", async giu => { const p = giu(await moG("1b")); ok("Mở lần đầu: vẫn chọn sẵn dòng đầu, Lưu dùng được", await p.inputValue("#oadj-fixline") !== "" && await p.co("#oadj-fixqty") && !await khoa(p) && !await p.co("[data-fix-gone]")); });

          // Lỗi 2: tải lại không được. Không nói "Đã ghi", "chưa rõ"; không ghi được bằng số cũ; có mạng thì tải lại được.
          let nl = 0; for (const [ten, kieu] of [["mất mạng", "failed"], ["hết giờ", "timedout"], ["502", 502], ["503", 503], ["504", 504], ["dữ liệu thiếu", "thieu"]]) await ca("Tải lại " + ten, async giu => { const g = "3" + "abcdef"[nl++]; lap(g, DON2); const p = giu(await moLech(g, { mayKhac: () => suaSo(g, 2, 1) })); await p.fill(LY, "Giữ câu này"); dongBoG(p, g);
            let hong = true; await p.route("**/rest/v1/orders?*", rt => !hong ? rt.fallback() : typeof kieu === "number" ? rt.fulfill({ status: kieu, json: { message: "máy chủ giả bận" } }) : kieu === "thieu" ? rt.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range", "content-range": "0-0/99" }, json: [] }) : rt.abort(kieu));
            await p.click("[data-fix-reload]"); await p.waitForFunction(() => !document.getElementById("data-error").hidden, null, { timeout: 40000 }); await p.waitForTimeout(200); const c = await chuTai(p);
            ok(`Tải lại ${ten}: báo chưa tải được, không nói Đã ghi, chưa rõ`, /Chưa tải lại được/.test(c) && !XAUTAI.test(c) && !XAU.test(c), c);
            const con = await p.isVisible("[data-fix-reload]"); ok(`… tấm còn mở, khóa Lưu, có đúng một nút Tải lại, giữ lý do, không hiện số cũ (${ten})`, con && await khoa(p) && await p.locator("[data-fix-reload]").count() === 1 && await p.inputValue(LY) === "Giữ câu này" && !/100[.,]000|120[.,]000/.test(await p.chu("#oform")), await chuTai(p));
            await epLuu(p); ok(`… bấm Lưu: 0 lệnh ghi bằng số cũ (${ten})`, p.soGui === 0, p.gui); if (!con || p.soGui) return;
            await p.click("[data-fix-reload]"); await p.waitForFunction(() => !document.getElementById("oform").innerText.includes("Đang tải") && document.querySelector("[data-fix-reload]"), null, { timeout: 20000 }); await p.waitForTimeout(kieu === "failed" || kieu === "timedout" ? 300 : 1500); await p.fill(LY, "Giữ câu này, sửa thêm");
            hong = false; await p.click("[data-fix-reload]"); await p.waitForSelector("#oadj-fixline", { timeout: 40000 }); await doiXong(p); const s2 = [await p.inputValue("#oadj-fixqty"), await p.inputValue(LY), await khoa(p), await p.isHidden("#data-error"), await p.co("[data-fix-reload]")];
            ok(`… có mạng: tải lại được, hiện số mới, mở Lưu (${ten})`, JSON.stringify(s2) === JSON.stringify(["3", "Giữ câu này, sửa thêm", false, true, false]), s2); await p.fill("#oadj-fixqty", "4"); await luuA3(p); ok(`… sửa 3 thành 4: gửi đúng +1 vào B (${ten})`, p.soGui === 1 && p.gui[0].order_line_id === id(g + 2) && p.gui[0].qty_change === 1 && p.gui[0].reason === "Giữ câu này, sửa thêm" && p.dap.status === 200, [p.gui, p.dap]); });

          // Lỗi 3: lý do mới nhất gõ trong lúc chờ. giuLai: giữ phản hồi đọc bảng đơn tới khi gọi hàm trả về.
          const giuLai = (p, ten = "orders") => { let tha; const cho = new Promise(z => { tha = z; }), cu = p.may.chan; p.may.dem = 0; p.may.chan = async (t, pt) => { if (cu) await cu(t, pt); if (t === ten && (pt === "GET" || t.startsWith("hh86_"))) { p.may.dem++; await cho; } return null; }; return () => { p.may.chan = null; tha(); }; };
          const moCho = async (giu, g, them) => { lap(g, DON2); const p = giu(await moLech(g, Object.assign({ mayKhac: () => suaSo(g, 2, 1) }, them))); await p.fill(LY, "Lý do lúc bấm"); dongBoG(p, g); return p; };
          await ca("gõ lý do khi chờ", async giu => { const g = "4a", p = await moCho(giu, g), tha = giuLai(p); await p.click("[data-fix-reload]"); await p.fill(LY, "Lý do gõ sau cùng"); await epLuu(p); ok("Đang chờ tải: khóa Lưu, 0 lệnh ghi", p.soGui === 0 && await khoa(p)); tha(); await doiXong(p); ok("Gõ lý do trong lúc chờ: giữ câu mới nhất", await p.inputValue(LY) === "Lý do gõ sau cùng", await p.inputValue(LY)); await p.fill("#oadj-fixqty", "4"); await luuA3(p); ok("… gửi đi đúng câu cuối", p.gui && p.gui[0].reason === "Lý do gõ sau cùng" && p.gui[0].qty_change === 1, p.gui); });
          await ca("xóa trống lý do khi chờ", async giu => { const g = "4b", p = await moCho(giu, g), tha = giuLai(p); await p.click("[data-fix-reload]"); await p.fill(LY, ""); tha(); await doiXong(p); ok("Xóa trống lý do trong lúc chờ: vẫn trống", await p.inputValue(LY) === "", await p.inputValue(LY)); await p.fill("#oadj-fixqty", "4"); await p.click("#oform-save"); await p.waitForTimeout(200); ok("… bấm Lưu: nhắc ghi lý do, 0 lệnh ghi", p.soGui === 0 && /lý do/i.test(await p.locator("#oform [role=alert]").innerText()), p.gui); });
          await ca("gõ liền tay", async giu => { const g = "4c", p = await moCho(giu, g); let thaDon, thaX; const choDon = new Promise(z => { thaDon = z; }), choX = new Promise(z => { thaX = z; }); p.may.chan = async (t, pt) => { if (t === "orders" && pt === "GET") await choDon; if (t === "hh86_kho_dong_xuong") await choX; return null; };
            await p.click("[data-fix-reload]"); await p.fill(LY, ""); await p.click(LY); await p.keyboard.type("Một "); thaDon(); await p.waitForSelector("[data-fix-wait]"); await p.keyboard.type("hai "); thaX(); await doiXong(p); await p.keyboard.type("ba"); ok("Gõ liền tay qua hai lần vẽ lại: không rơi chữ", await p.inputValue(LY) === "Một hai ba", await p.inputValue(LY)); await p.fill("#oadj-fixqty", "4"); await luuA3(p); ok("… gửi đi đủ câu", p.gui && p.gui[0].reason === "Một hai ba", p.gui); });
          await ca("đóng tấm, mở đơn khác", async giu => { const g = "4d"; lap("4e", DON2); const p = await moCho(giu, g, {}); p.T.orders.push(Object.assign(bang("orders", "4e", "id")[0], { customer_id: "c1" })); p.T.order_lines.push(...bang("order_lines", "4e")); await p.click("[data-oclose]"); await p.reload(); await p.waitForSelector("#app-shell:not([hidden])");
            // Máy khác lại thêm 1 kg vào B sau khi mở hồ sơ, rồi mở ô: lệch.
            await p.click('.tab[data-screen="customers"]'); await p.click('#customer-list [data-id="c1"]'); suaSo(g, 2, 1); await p.click(`[data-oadj="${id(g + 0)}"]`); await p.click('[data-okind="entry_fix"]'); await p.waitForFunction(() => !document.querySelector("[data-fix-wait]")); await chon(p, "3×120000"); dongBoG(p, g); const tha = giuLai(p); await p.fill(LY, "Của đơn cũ"); await p.click("[data-fix-reload]"); await p.click("[data-oclose]"); await p.click(`[data-oadj="${id("4e0")}"]`); await p.click('[data-okind="entry_fix"]'); await p.waitForFunction(() => !document.querySelector("[data-fix-wait]")); await chon(p, B); await p.fill("#oadj-fixqty", "3"); await p.fill(LY, "Của đơn mới"); tha(); await p.waitForTimeout(500);
            const x = [await p.inputValue("#oadj-fixqty"), await p.inputValue(LY), await khoa(p), await p.co("[data-fix-gone]")]; ok("Đóng tấm, mở đơn khác trong lúc chờ: tấm mới giữ nguyên", JSON.stringify(x) === JSON.stringify(["3", "Của đơn mới", false, false]), x); await luuA3(p); ok("… lưu đúng đơn mới", p.soGui === 1 && p.gui[0].order_line_id === id("4e2") && p.gui[0].qty_change === 1 && p.gui[0].reason === "Của đơn mới", p.gui); });
          await ca("đổi dòng khi chờ", async giu => { const g = "4f", p = await moCho(giu, g), tha = giuLai(p); await p.click("[data-fix-reload]"); await chon(p, A); await p.fill(LY, "Sửa A thôi"); tha(); await doiXong(p); const x = [await p.$eval("#oadj-fixline", e => e.selectedOptions[0].textContent.includes("5 kg")), await p.inputValue("#oadj-fixqty"), await p.inputValue(LY)]; ok("Đổi sang A trong lúc chờ: ở lại A, giữ lý do", JSON.stringify(x) === JSON.stringify([true, "5", "Sửa A thôi"]), x); await p.fill("#oadj-fixqty", "6"); await luuA3(p); ok("… gửi +1 vào A", p.soGui === 1 && p.gui[0].order_line_id === id(g + 1) && p.gui[0].qty_change === 1 && p.gui[0].reason === "Sửa A thôi", p.gui); });
          await ca("đổi loại khi chờ", async giu => { const g = "5a", p = await moCho(giu, g), tha = giuLai(p); await p.click("[data-fix-reload]"); await p.click('[data-okind="short"]'); await p.fill("#oadj-qty", "1"); await p.fill(LY, "Giao thiếu 1"); await epLuu(p); const s0 = p.soGui; tha(); await p.waitForFunction(() => !document.getElementById("oform-save").disabled, null, { timeout: 3000 }).catch(() => null); await p.waitForTimeout(100); const x = [s0, await p.co("#oadj-qty") && await p.inputValue("#oadj-qty"), await p.inputValue(LY)]; ok("Đổi sang Giao thiếu trong lúc chờ: ở lại loại đó, giữ số và lý do", JSON.stringify(x) === JSON.stringify([0, "1", "Giao thiếu 1"]), x); if (await p.co("#oadj-qty")) { await luuA3(p); ok("… gửi đúng Giao thiếu", p.soGui === 1 && p.gui[0].kind === "short" && p.gui[0].qty_change === -1 && p.gui[0].reason === "Giao thiếu 1" && p.dap.status === 200, [p.gui, p.dap]); } });
          await ca("bấm Tải lại hai lần", async giu => { const g = "5b", p = await moCho(giu, g), tha = giuLai(p); await p.click("[data-fix-reload]"); if (await p.co("[data-fix-reload]")) await p.click("[data-fix-reload]"); await p.fill(LY, "Câu cuối"); await p.waitForTimeout(150); const luot = p.may.dem; tha(); await doiXong(p); ok("Bấm Tải lại hai lần: một lượt tải, giữ câu cuối", luot === 1 && await p.inputValue(LY) === "Câu cuối" && await p.inputValue("#oadj-fixqty") === "3" && !await khoa(p), [luot, await p.inputValue(LY)]); });
          await ca("phản hồi ngược thứ tự", async giu => { const g = "5c", p = await moCho(giu, g); const thas = []; p.may.chan = async (t, pt) => { if (t === "orders" && pt === "GET") await new Promise(z => thas.push(z)); return null; }; await p.click("[data-fix-reload]"); await p.fill(LY, "Lần một"); await p.click("[data-oclose]"); await p.click(`[data-oadj="${id(g + 0)}"]`); await p.click('[data-okind="entry_fix"]'); await p.waitForFunction(() => !document.querySelector("[data-fix-wait]")); await chon(p, B); await p.waitForSelector("[data-fix-reload]"); await p.fill(LY, "Lần hai"); await p.click("[data-fix-reload]"); await p.waitForTimeout(200); await p.fill(LY, "Lần hai, chữ cuối"); const n = thas.length; thas[1] && thas[1](); await p.waitForTimeout(400); thas[0](); p.may.chan = null; await doiXong(p); await p.waitForTimeout(300);
            const x = [n, await p.inputValue(LY), await p.inputValue("#oadj-fixqty"), await khoa(p)]; ok("Phản hồi về ngược thứ tự: đúng chữ cuối, đúng số mới, không kẹt", JSON.stringify(x) === JSON.stringify([2, "Lần hai, chữ cuối", "3", false]), x); await p.fill("#oadj-fixqty", "4"); await luuA3(p); ok("… gửi đúng chữ cuối", p.soGui === 1 && p.gui[0].reason === "Lần hai, chữ cuối" && p.gui[0].qty_change === 1, p.gui); });

        } } }

    // Mục 5: điền giá lần đầu là 0 thì món vẫn còn trên màn, sửa giá lại được.
    { const id = n => `20000000-0000-0000-0000-0000000000${n}`; kho(`select public.hh86_ncc_them(gen_random_uuid(), 'Xưởng giả Sáu', null, private.vn_today(), 0)`); const s6 = q("select id from public.suppliers where name = 'Xưởng giả Sáu'"), no6 = () => Number(q(`select private.supplier_balance('${s6}')`));
      ghi(`insert into public.orders (id, customer_id, status, delivery_on) values ('${id(51)}', '${DON}', 'confirmed', private.vn_today())`); ghi(`insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${id(51)}', '${id(51)}', 'N-1', 4, 500000, 'manual')`);
      kho(`select public.hh86_kho_giao_thang(gen_random_uuid(), '${id(51)}', '[{"line_id":"${id(51)}","cost":400000,"supplier_id":"${s6}"}]', thu.thay('${id(51)}'))`);
      ghi(`insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('${id(51)}', 'wrong_item', 'N-1', 500000, -1, 'Giả', 'approved'), ('${id(51)}', 'wrong_item', 'N-9', 450000, 1, 'Giả', 'approved')`);
      const m = { role: "owner" }, p = await moMan(browser, m); await p.vao(); await p.chon("Xưởng giả Sáu"); await p.click("[data-nc-items] [data-nc-price]"); await p.fill("#nc-amount", "0"); await p.luu();
      const con = await p.co("[data-nc-price]"); ok("Mục 5: ghi giá 0 lần đầu: hết chờ giá, nợ không đổi, món vẫn còn với nút Sửa giá", con && !await p.co("[data-nc-items]") && no6() === 1200000 && /1 kg/.test(await p.chu("[data-nc-free]")), await p.chu("#ncc-body")); await p.xem("gia0");
      if (con) { await p.click("[data-nc-price]"); await p.fill("#nc-amount", "250000"); await p.fill("#nc-note", "Xưởng có tính tiền (giả)"); await p.luu(); ok("… sửa thành 250.000: nợ 1.450.000, chỉ còn nút Sửa giá ở dòng sổ", no6() === 1450000 && tien(await p.chu("[data-nc-debt]")) === 1450000 && !await p.co("[data-nc-free]") && await p.locator("[data-nc-price]").count() === 1, await p.chu("#ncc-body")); await p.khop("Sau khi sửa giá 0"); }
      ok("Không lỗi trang (mục 5)", !p.loi.length, p.loi); await p.close(); }

    // Mục 7: bấm Lưu đối chiếu tuần này rồi chuyển sang tuần trước trong lúc chờ. Lời báo không được hiện ở tuần đang mở.
    for (const hongLuu of [false, true]) { const m = { role: "owner" }, p = await moMan(browser, m), ten = hongLuu ? "lưu hỏng" : "lưu được"; await p.click('.tab[data-screen="report"]'); await p.click('#report-tools [data-go="recon"]'); await p.waitForSelector("#rc-save");
      const tuanA = await p.chu("#rc-label"); await p.fill("#rc-transfer", String(tien(await p.chu("#rc-sum-t")))); await p.fill("#rc-cash", String(tien(await p.chu("#rc-sum-c")))); await p.fill("#rc-note", "Giả");
      let mo7; m.giuDoiChieu = new Promise(r => { mo7 = r; }); m.hongDoiChieu = hongLuu; await p.click("#rc-save"); await p.click("#rc-prev"); await p.waitForFunction(x => document.getElementById("rc-label").textContent !== x && document.getElementById("rc-save"), tuanA); await p.fill("#rc-transfer", "123456"); mo7();
      const loi7 = /Đã lưu|Chưa lưu được/; await p.waitForFunction(() => /Đã lưu|Chưa lưu được/.test(document.getElementById("rc-cash-body").innerText + document.getElementById("late").innerText)); await p.waitForTimeout(300);
      const b7 = await p.$$eval("#rc-form .notice, #rc-form .error", es => es.map(e => e.innerText)), thanh = await p.locator("#late").innerText(); ok(`Mục 7 (${ten}): tuần đang mở không có lời báo của tuần khác`, !b7.some(x => loi7.test(x)), b7);
      ok(`… (${ten}): báo trên thanh, ghi rõ tuần nào`, thanh.includes(tuanA) && (hongLuu ? /Chưa lưu được/ : /Đã lưu/).test(thanh) && !XAU.test(thanh), thanh); ok(`… (${ten}): số đang nhập ở tuần đang mở còn nguyên, lưu được`, /123\.?456/.test(await p.inputValue("#rc-transfer")) && await p.isEnabled("#rc-save"));
      ok("Không lỗi trang (mục 7)", !p.loi.length, p.loi); await p.close(); }

    // Mục 8: đơn nhập dở từ hôm trước. Ngày giao, hạn trả trên màn lúc bấm Lưu phải đúng là ngày gửi đi.
    { const m = { role: "owner", han: 3 * 86400 }, p = await moMan(browser, m), gui = [], vn = d => d.split("-").reverse().join("/"), mai = ad(today, 1);
      await p.route("**/rest/v1/orders*", rt => { if (rt.request().method() !== "POST") return rt.fallback(); gui.push(rt.request().postDataJSON()); return rt.fulfill({ status: 400, json: { message: "máy chủ giả từ chối" } }); });
      const man = async () => [await p.inputValue("#delivery-date"), (await p.chu("#totals .due")).match(/\d\d\/\d\d\/\d{4}/)[0]];
      await p.click('.tab[data-screen="order"]'); await p.click("#pick-customer"); await p.click('[data-pick="c1"]'); await p.click('[data-sku="SP01"]'); await p.check("#delivered-now"); const m0 = await man();
      await p.clock.setFixedTime(new Date(`${mai}T01:00:00Z`)); const m1 = await man(); await p.click("#save-order"); await p.waitForTimeout(400);
      ok("Mục 8: qua nửa đêm, bấm Lưu: không gửi ngày khác với ngày đang hiện", m0[0] === today && gui.every(x => x.delivery_on === m1[0]), [m0, m1, gui.map(x => x.delivery_on)]); const m2 = await man();
      ok("… màn đổi sang ngày mới, hạn trả tính lại, báo rõ là chưa lưu", !gui.length && m2[0] === mai && m2[1] !== m0[1] && m2[1] === vn(ad(m0[1].split("/").reverse().join("-"), 1)) && /ngày mới/.test(await p.locator("#save-error").innerText()), [m2, await p.locator("#save-error").innerText()]);
      const n8 = gui.length; await p.click("#save-order"); for (let i = 0; i < 60 && gui.length === n8; i++) await p.waitForTimeout(50); ok("… bấm Lưu lần nữa: gửi đúng ngày đang hiện", gui.length === 1 && gui[0].delivery_on === mai, gui.map(x => x.delivery_on));
      const kia = ad(today, 2); await p.waitForFunction(() => !document.getElementById("save-order").disabled); await p.clock.setFixedTime(new Date(`${kia}T01:00:00Z`)); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(200); ok("… mở lại app sau một đêm: ngày và hạn trả tự đổi", (await man())[0] === kia, await man());
      await p.uncheck("#delivered-now"); const h8 = await p.inputValue("#delivery-date"); await p.clock.setFixedTime(new Date(`${ad(today, 3)}T01:00:00Z`)); await p.click("#save-order"); for (let i = 0; i < 60 && gui.length === 1; i++) await p.waitForTimeout(50); ok("… đơn hẹn ngày giao: giữ nguyên ngày đã chọn", gui.length === 2 && gui[1].delivery_on === h8, [h8, gui.map(x => x.delivery_on)]);
      ok("Không lỗi trang (mục 8)", !p.loi.length, p.loi); await p.close(); }

    // ---------- 4. Vai khác, máy tính ----------
    { const m = { role: "accountant" }, p = await moMan(browser, m); await p.vao(); ok("Kế toán: xem được, không có nút ghi", await p.co("[data-nc-viewonly]") && await p.co("[data-nc-sel]") && !await p.co("[data-nc-open]")); await p.chon("Xưởng giả Hai");
      ok("Kế toán: trong sổ cũng không có nút ghi", !await p.co("[data-nc-open]") && !await p.co("[data-nc-void]") && await p.co("[data-nc-row]")); await p.khop("Kế toán xem"); ok("Không lỗi trang (kế toán)", !p.loi.length, p.loi); await p.close(); }
    for (const role of ["sales", "marketing"]) { const m = { role }, p = await moMan(browser, m); await p.click('.tab[data-screen="report"]'); ok(`${role}: không có nút Nợ NCC`, !await p.co('[data-go="ncc"]')); ok(`${role}: máy chủ không trả sổ`, goi(role, "select json_agg(x) from public.hh86_ncc_xem() x").status === 403 && goi(role, "select count(*)::text::json from public.supplier_moves").json === 0 || goi(role, "select count(*)::text::json from public.supplier_moves").status === 403); await p.close(); }
    { const m = { role: "owner" }, p = await moMan(browser, m, 1440, 900); await p.vao(); await p.xem("danhsach"); await p.chon("Xưởng giả Một"); await p.click('[data-nc-open="pay"]'); await p.xem("tra"); await p.click("[data-nc-cancel]"); await p.khop("Máy tính"); ok("Không lỗi trang (máy tính)", !p.loi.length, p.loi); await p.close(); }
    ok("Phần tiền của khách: không khoản thu, chi phí tháng nào; nợ khách chỉ có của đơn giả", q("select (select count(*) from public.payments) + (select count(*) from public.monthly_expenses) + (select count(*) from public.receivables where order_id is null)") === "0");
  } catch (e) { ok("Chạy hết bài", false, String(e.stack).split("\n").slice(0, 6)); }
  await browser.close(); srv.close();
  console.log(`Đạt ${dat}, không đạt ${hong}`); process.exit(hong ? 1 : 0);
})();
