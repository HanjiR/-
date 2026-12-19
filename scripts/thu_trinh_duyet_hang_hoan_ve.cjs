// Bộ thử trình duyệt "Hàng hoàn về" (Bước 3b, 11/12/2026): chủ ghi hàng về (tách dòng, quá hạn, gợi ý ai chịu), bỏ dòng có lý do,
// nhãn "Chưa ghi hàng về", giá vốn chỉ chủ và kế toán thấy, dòng "Hàng hoàn hỏng" trong lãi tháng, hạn trả hàng trong Cài đặt.
// Máy chủ Supabase là máy chủ giả trong bộ thử; không gọi máy chủ thật. Mọi tên, số điện thoại, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_hang_hoan_ve.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8767;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const ext = path.extname(f);
  r.setHeader("content-type", ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".png" ? "image/png" : ext === ".webmanifest" ? "application/manifest+json" : "text/html");
  r.end(fs.readFileSync(f));
});

// ---------- dữ liệu giả ----------
const U = "11111111-1111-1111-1111-111111111111";
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const iso = ms => new Date(ms).toISOString();
const cust = (id, code, name, phone) => ({ id, code, name, group_code: "HST", owner_id: U, status: "active", phone, area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const order = (id, no, cid, day, extra) => Object.assign({ id, order_no: no, customer_id: cid, status: "delivered", delivery_on: day, delivery_place: null, delivered_at: day + "T03:00:00Z", delivered_by: U, shipping_payer: null, shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, proposed_surcharge_bp: null, profit_approved_at: day + "T04:00:00Z", profit_approved_by: U, created_by: U, created_at: day + "T01:00:00Z", ordered_on: day, delivery_date_reason: null }, extra || {});
const line = (id, oid) => ({ id, order_id: oid, sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "manual" });
const recv = (id, oid, cid, arisen, extra) => Object.assign({ id, order_id: oid, customer_id: cid, source_kind: "order", arisen_on: arisen, due_on: addDays(arisen, 30), goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000, goods_paid: 0, surcharge_paid: 0, voided_at: null }, extra || {});
const adj = (id, lid, code, at) => ({ id, order_line_id: lid, kind: "return", sku: "SP01", unit_price: 100000, qty_change: -5, goods_change: -500000, surcharge_change: 0, reason: "Lý do giả", reason_code: code, status: "approved", created_at: at, created_by: U, approved_by: U });
const rg = (id, oid, cid, lid, qty, cond, payer, extra) => Object.assign({ id, order_id: oid, customer_id: cid, order_line_id: lid, adjustment_id: null, reversal_id: null, sku: "SP01", unit: "kg", qty, condition: cond, payer, charge_adjustment_id: null, recorded_on: today, note: null, voided_at: null, voided_by: null, void_reason: null, created_at: iso(now - 3600e3), created_by: U }, extra || {});
const d20 = addDays(today, -20), d5 = addDays(today, -5);
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_threshold: 100000000, revenue_alert_bp: 1000, today_limit: 10, min_margin_per_kg: null, refund_approval_threshold: null, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [cust("c1", "KH-0001", "Khách Quá Hạn", "0901111111"), cust("c3", "KH-0003", "Khách Đã Ghi", "0903333333"),
    cust("c4", "KH-0004", "Khách Hủy Chịu", "0904444444"), cust("c5", "KH-0005", "Khách Hàng Lỗi", "0905555555"),
    cust("c6", "KH-0006", "Khách Trả Tràn", "0906666666")],
  orders: [
    order("o1", 101, "c1", d20),                                   // giao 20 ngày trước, trả hôm nay: quá hạn 14 ngày
    order("o3", 103, "c3", d5),
    order("o4", 104, "c4", d5, { status: "cancelled", delivered_at: null, cancel_reason: "Không nghe máy", cancel_reason_code: "no_answer", cancel_kind: "failed_delivery", cancelled_at: d5 + "T05:00:00Z" }),
    order("o5", 105, "c5", d5),                                    // trả trong hạn, hàng lỗi
    order("o6", 106, "c6", d5),                                    // Codex ab63667 mục 3: lần trả tràn hai mức giá
  ],
  order_lines: [line("l1", "o1"), line("l3", "o3"), line("l4", "o4"), line("l5", "o5"), line("l6", "o6")],
  order_line_costs: ["l1", "l3", "l4", "l5"].map((l, i) => ({ id: i + 1, order_line_id: l, sku: "SP01", unit_cost: 80000, source: "product", kind: "initial", note: null, created_at: d20 + "T01:00:00Z", created_by: U, adjustment_id: null })),
  order_adjustments: [adj("a1", "l1", "changed_mind", iso(now - 2 * 3600e3)), adj("a3", "l3", "changed_mind", iso(now - 3 * 3600e3)), adj("a5", "l5", "defective", iso(now - 2 * 3600e3)),
    // o6: 10 kg × 100.000 + Sửa ghi sai 2 kg × 200.000; trả 11 kg một lần (10 kg mức 100.000 rồi tràn 1 kg mức 200.000): −1.200.000.
    Object.assign(adj("a6e", "l6", null, iso(now - 4 * 3600e3)), { kind: "entry_fix", unit_price: 200000, qty_change: 2, goods_change: 400000, reason_code: null }),
    Object.assign(adj("a6", "l6", "changed_mind", iso(now - 2 * 3600e3)), { qty_change: -11, goods_change: -1200000 })],
  receivable_balances: [recv("r1", "o1", "c1", d20, { goods_due: 500000, total_outstanding: 500000 }), recv("r3", "o3", "c3", d5, { goods_due: 500000, total_outstanding: 500000 }),
    recv("r5", "o5", "c5", d5, { goods_due: 500000, total_outstanding: 500000 }),
    recv("r6", "o6", "c6", d5, { goods_due: 200000, total_outstanding: 200000 }),
    recv("rd4", "o4", "c4", today, { source_kind: "damage", goods_due: 200000, surcharge_due: 9000, total_outstanding: 209000 })],
  returned_goods: [
    rg("g1", "o3", "c3", "l3", 3, "resell", null, { adjustment_id: "a3", note: "Còn lạnh tốt" }),
    rg("g2", "o3", "c3", "l3", 2, "discard", "shop", { adjustment_id: "a3", note: "Lỗi nhà sản xuất", created_at: iso(now - 3500e3) }),
    rg("g9", "o3", "c3", "l3", 1, "discard", "shop", { adjustment_id: "a3", voided_at: iso(now - 3000e3), voided_by: U, void_reason: "Ghi nhầm số lượng" }),
    rg("g4", "o4", "c4", "l4", 2, "discard", "customer"),
  ],
};
// 12 lần liên hệ giả cho khách c3, để thẻ Dòng thời gian có hơn 15 việc (thử nút "Xem thêm").
// Lần liên hệ k0 lúc 00:00:30 giờ Việt Nam hôm nay (= 17:00:30 UTC hôm trước): việc mới nhất luôn rơi vào "hôm nay" theo giờ Việt Nam,
// ở mọi giờ chạy bộ thử (kể cả 00:00–07:00 giờ Việt Nam); app quy theo giờ UTC thì sẽ xếp nhầm sang hôm trước.
const vnMidnight30 = Date.parse(today + "T00:00:30+07:00");
T.contacts = Array.from({ length: 12 }, (_, i) => ({ id: "k" + i, customer_id: "c3", contacted_at: iso(i === 0 ? vnMidnight30 : now - (i + 2) * 864e5), task_group: "debt", action: "reminded",
  channel: "call", response_code: null, customer_said: "Hẹn tuần sau (giả)", next_step: null, call_back_on: null, promised_pay_on: null, outcome: null, lost_reason: null, created_by: U }));
const VIEW = { receivables: u => (u.searchParams.get("source_kind") || "").endsWith("damage") ? [{ id: "rd4", returned_goods_id: "g4" }] : [] };
const RPC = { hh86_so_lieu_thang: { revenue: 0, cost: 0, gross: 0, order_expenses: 0, profit_after: 0, general_expenses: 0, salary_total: 0, net: 0 }, hh86_tien_tuan: [{}], hh86_thang_da_chot: false,
  hh86_gia_von_hang_hoan: [{ id: "g1", unit_cost: 80000 }, { id: "g2", unit_cost: 80000 }, { id: "g9", unit_cost: 80000 }, { id: "g4", unit_cost: 80000 }],
  hh86_hang_hoan_tu: iso(now - 30 * 864e5),
  // Soát chéo mục 16: ba số nhạy cảm của Cài đặt chủ, kế toán đọc qua hàm riêng.
  hh86_cai_dat_rieng: { min_margin_per_kg: null, refund_approval_threshold: null, revenue_threshold: 100000000 } };

const BAD = /\[object [A-Za-z]+\]|\bundefined\b|\bnull\b|\bNaN\b|\b(?:rg|rcode|ckind|reason|rev\.kind|slip|order|today|role|error|common|adj|pr|settings)\.[A-Za-z_.]+/;
async function scan(pg, label) {
  return pg.evaluate(([src, label]) => {
    const re = new RegExp(src), out = [];
    const visible = el => { for (let e = el; e; e = e.parentElement) { if (e.hidden || getComputedStyle(e).display === "none") return false; } return true; };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      if (n.parentElement && /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue;
      const m = n.textContent.match(re);
      if (m && visible(n.parentElement)) out.push(`${label}: chữ "${m[0]}" trong "${n.textContent.trim().slice(0, 80)}"`);
    }
    return out;
  }, [BAD.source, label]);
}

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

async function run(browser, role) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], writes = [];
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      if ((fn === "hh86_gia_von_hang_hoan" || fn === "hh86_hang_hoan_tu") && role === "sales") writes.push({ forbidden: fn });
      return rt.fulfill({ json: fn in RPC ? RPC[fn] : null });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") { writes.push({ method: req.method(), tbl, body: req.postDataJSON(), q: u.search }); return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] }); }
    const prof = { id: U, full_name: "Người thử", role, is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (VIEW[tbl]) return rt.fulfill({ json: VIEW[tbl](u) });
    // Giá vốn dòng đơn: máy chủ thật chỉ cho chủ đọc.
    if (tbl === "order_line_costs" && role !== "owner") return rt.fulfill({ json: [] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const found = [];
  const look = async label => { await pg.waitForTimeout(150); found.push(...await scan(pg, `[${role}] ${label}`)); };
  const home = async () => {
    await pg.goto(`http://localhost:${PORT}/`);
    await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
    const le = await pg.$("#load-error:not([hidden])");
    if (le) throw new Error("app báo lỗi khi mở: " + await le.textContent() + " " + errs.join(" | "));
  };
  const profile = async cid => { await home(); await pg.click('[data-screen="customers"]'); await pg.click(`li.card[data-id="${cid}"]`); await pg.waitForSelector("#sheet-body .hist-list"); };
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  const has = async sel => !!(await pg.$(sel));

  // Hồ sơ khách đã ghi hàng về: dòng bán lại, dòng hỏng HH86 chịu, dòng đã bỏ.
  await profile("c3"); await look("Hồ sơ khách đã ghi hàng về");
  const g1 = await txt('[data-rg="g1"]'), g2 = await txt('[data-rg="g2"]'), g9 = await txt('[data-rg="g9"]');
  ok(`[${role}] dòng bán lại được`, g1 && g1.includes("Bán lại được") && g1.includes("3 kg") && g1.includes("Còn lạnh tốt"), g1);
  ok(`[${role}] dòng hỏng HH86 chịu có nguyên nhân`, g2 && g2.includes("Hỏng, bỏ đi") && g2.includes("HH86 chịu") && g2.includes("Nguyên nhân: Lỗi nhà sản xuất"), g2);
  ok(`[${role}] dòng đã bỏ có lý do`, g9 && g9.includes("Đã bỏ: Ghi nhầm số lượng"), g9);
  const seeCost = role === "owner" || role === "accountant";
  const cost2 = await txt('[data-rg="g2"] [data-rg-cost]');
  ok(`[${role}] giá vốn hàng về ${seeCost ? "thấy" : "không thấy"}`, seeCost ? !!cost2 && cost2.includes("80.000") && cost2.includes("160.000") : cost2 === null, cost2);
  ok(`[${role}] nút Bỏ dòng ${role === "owner" ? "có" : "không có"}`, (await has('[data-orgvoid="g2"]')) === (role === "owner") && !(await has('[data-orgvoid="g9"]')));

  // Thẻ Dòng thời gian (Bước 3b Phần 2): có đủ việc, mới nhất trước, không có nút thao tác, giá vốn theo quyền, "Xem thêm".
  const tl = await pg.$$eval("[data-timeline] [data-tl]", els => els.map(e => e.dataset.tl));
  const days = await pg.$$eval("[data-timeline] [data-tl-day]", els => els.map(e => e.dataset.tlDay));
  ok(`[${role}] Dòng thời gian hiện 15 việc đầu`, tl.length === 15, tl);
  ok(`[${role}] Dòng thời gian mới nhất trước`, days.every((d, i) => i === 0 || days[i - 1] > d) && days[0] === today, days);
  const k0 = await txt(`[data-tl-day="${today}"] [data-tl="contact"]`);
  ok(`[${role}] Việc lúc 00:00 giờ Việt Nam xếp đúng vào hôm nay (giờ Việt Nam), hiện 00:00`, !!k0 && k0.includes("00:00"), k0);
  ok(`[${role}] Dòng thời gian có hàng về và điều chỉnh hôm nay`, tl.slice(0, 4).filter(x => x === "returned").length === 3 && tl.includes("adjustment"), tl);
  ok(`[${role}] Dòng thời gian không có nút thao tác`, !(await has("[data-timeline] button")));
  ok(`[${role}] Dòng thời gian: giá vốn ${seeCost ? "thấy" : "không thấy"}`, (await has("[data-timeline] [data-rg-cost]")) === seeCost);
  await pg.click("[data-tlmore]"); await pg.waitForTimeout(150);
  const tl2 = await pg.$$eval("[data-timeline] [data-tl]", els => els.map(e => e.dataset.tl));
  ok(`[${role}] Xem thêm hiện hết`, tl2.length === 18 && tl2.includes("order") && tl2.includes("delivered") && !(await has("[data-tlmore]")), tl2);
  await look("Dòng thời gian (đã mở hết)");

  // Khách quá hạn: nhãn "Chưa ghi hàng về" (chủ, kế toán), nút ghi (chủ).
  await profile("c1"); await look("Hồ sơ khách chưa ghi hàng về");
  ok(`[${role}] nhãn Chưa ghi hàng về ${seeCost ? "có" : "không có"}`, (await has("[data-rg-missing]")) === seeCost);
  ok(`[${role}] nút Ghi hàng hoàn về ${role === "owner" ? "có" : "không có"}`, (await has('[data-org="o1"]')) === (role === "owner"));

  // Đơn hủy, khách chịu: khoản nợ hàng hỏng.
  await profile("c4"); await look("Hồ sơ khách hủy, khách chịu");
  const dmg = await txt('[data-rg="g4"] [data-rg-damage]');
  ok(`[${role}] khoản nợ hàng hỏng hiện trên dòng`, dmg && dmg.includes("209.000") && dmg.includes("còn nợ 209.000"), dmg);

  if (role === "owner") {
    // Ghi hàng về: quá hạn → cảnh báo và gợi ý khách chịu.
    await profile("c1"); await pg.click('[data-org="o1"]'); await pg.waitForSelector("#of-rgsrc");
    await look("Form ghi hàng về");
    ok("[owner] cảnh báo Quá hạn trả hàng", ((await txt("[data-rg-late]")) || "").includes("Quá hạn trả hàng (14 ngày"));
    const left = await txt("#of-rgline");
    ok("[owner] còn ghi được 5 kg", left && left.includes("còn ghi được 5 kg"), left);
    await pg.click('[data-orgcond="discard"]');
    const cust = await txt('[data-orgpayer="customer"]');
    ok("[owner] quá hạn: gợi ý khách chịu, chọn sẵn", cust.includes("gợi ý") && await has('[data-orgpayer="customer"].active'), cust);
    await pg.fill("#of-rgqty", "6"); await pg.click("#oform-save");
    ok("[owner] chặn số lượng vượt phần còn ghi", ((await txt("#oform-body .error")) || "").includes("vượt quá"), await txt("#oform-body .error"));
    await pg.fill("#of-rgqty", "2"); await pg.fill("#of-rgnote", "Rã đông trên đường");
    const pv = await txt("#rg-pv");
    ok("[owner] xem trước khách chịu", pv && pv.includes("200.000"), pv);
    await pg.click("#oform-save"); await pg.waitForTimeout(500);
    const ins = writes.find(w => w.tbl === "returned_goods" && w.method === "POST");
    ok("[owner] gửi đúng dòng hàng về", ins && ins.body.order_id === "o1" && ins.body.order_line_id === "l1" && ins.body.adjustment_id === "a1"
      && ins.body.reversal_id === null && ins.body.qty === 2 && ins.body.condition === "discard" && ins.body.payer === "customer" && ins.body.note === "Rã đông trên đường"
      && !("unit_cost" in ins.body), ins);
    ok("[owner] báo đã ghi", ((await txt("#sheet-body .notice")) || "").includes("khách chịu"), await txt("#sheet-body .notice"));

    // Trong hạn, hàng lỗi → gợi ý HH86 chịu; bán lại được thì không gửi ai chịu.
    await profile("c5"); await pg.click('[data-org="o5"]'); await pg.waitForSelector("#of-rgsrc");
    ok("[owner] trong hạn: không cảnh báo quá hạn", !(await has("[data-rg-late]")));
    await pg.click('[data-orgcond="discard"]');
    ok("[owner] trong hạn, hàng lỗi: gợi ý HH86 chịu", await has('[data-orgpayer="shop"].active') && ((await txt('[data-orgpayer="shop"]')) || "").includes("gợi ý"));
    const pv2 = (await pg.fill("#of-rgqty", "1"), await txt("#rg-pv"));
    ok("[owner] xem trước lãi giảm 80.000", pv2 && pv2.includes("80.000"), pv2);
    await pg.click('[data-orgcond="resell"]'); await pg.click("#oform-save"); await pg.waitForTimeout(500);
    const ins2 = writes.filter(w => w.tbl === "returned_goods" && w.method === "POST").pop();
    ok("[owner] bán lại được: payer trống", ins2 && ins2.body.order_id === "o5" && ins2.body.condition === "resell" && ins2.body.payer === null && ins2.body.qty === 1, ins2);

    // Codex ab63667 mục 3: lần trả tràn hai mức: khách chịu 11 kg = 10 kg × 100.000 + 1 kg × 200.000 (theo thứ tự tràn).
    await profile("c6"); await pg.click('[data-org="o6"]'); await pg.waitForSelector("#of-rgsrc");
    await pg.click('[data-orgcond="discard"]'); await pg.click('[data-orgpayer="customer"]');
    const pv3 = (await pg.fill("#of-rgqty", "11"), await txt("#rg-pv"));
    ok("[owner] trả tràn: xem trước khách chịu 1.200.000 (theo thứ tự tràn)", pv3 && pv3.includes("1.200.000"), pv3);
    const pv4 = (await pg.fill("#of-rgqty", "1"), await txt("#rg-pv"));
    ok("[owner] trả tràn: hỏng 1 kg xem trước 100.000 (mức đầu)", pv4 && pv4.includes("100.000") && !pv4.includes("200.000"), pv4);

    // Bỏ dòng: phải có lý do.
    await profile("c3"); await pg.click('[data-orgvoid="g2"]'); await pg.waitForSelector("#of-voidreason");
    await look("Form bỏ dòng hàng về");
    await pg.click("#oform-save");
    ok("[owner] bỏ dòng thiếu lý do bị chặn", ((await txt("#oform-body .error")) || "").includes("lý do"));
    await pg.fill("#of-voidreason", "Kiểm lại thấy còn tốt"); await pg.click("#oform-save"); await pg.waitForTimeout(500);
    const up = writes.find(w => w.tbl === "returned_goods" && w.method === "PATCH");
    ok("[owner] bỏ dòng gửi lý do", up && up.body.void_reason === "Kiểm lại thấy còn tốt" && Object.keys(up.body).length === 1 && up.q.includes("g2"), up);

    // Báo cáo: dòng Hàng hoàn hỏng 160.000 (g2; g9 đã bỏ).
    await home(); await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-profit");
    await look("Báo cáo");
    const disc = await txt(`[data-pmonth="${today.slice(0, 7)}"] [data-pdiscard]`);
    ok("[owner] lãi tháng có Hàng hoàn hỏng 160.000", disc && disc.includes("160.000"), disc);

    // Cài đặt: hạn trả hàng.
    await home(); await pg.click('[data-screen="report"]'); await pg.click('[data-go="settings"]'); await pg.waitForSelector("#s-returndays");
    await look("Cài đặt");
    ok("[owner] Cài đặt hiện hạn 14", (await pg.inputValue("#s-returndays")) === "14");
    await pg.fill("#s-returndays", "0"); await pg.click('[data-sset="money"]'); await pg.waitForTimeout(300);
    ok("[owner] hạn 0 bị chặn", !writes.some(w => w.tbl === "settings"));
    await pg.fill("#s-returndays", "20"); await pg.click('[data-sset="money"]'); await pg.waitForTimeout(500);
    const st = writes.find(w => w.tbl === "settings");
    ok("[owner] lưu hạn trả hàng 20", st && st.body.return_days === 20, st);
  }
  ok(`[${role}] ${role === "sales" ? "không gọi hàm giá vốn" : "chỉ chủ ghi"}`, role === "owner" || writes.length === 0, writes);
  ok(`[${role}] không thấy chữ lỗi`, found.length === 0, found);
  ok(`[${role}] không có lỗi JavaScript`, errs.length === 0, errs);
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const role of ["owner", "accountant", "sales"]) await run(browser, role); }
  finally { await browser.close(); srv.closeAllConnections(); srv.close(); }
  console.log(`Bộ thử trình duyệt Hàng hoàn về: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
