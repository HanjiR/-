// Bộ thử trình duyệt "Ghi một lần" (soát chéo, 14/12/2026), chạy cho chủ, kế toán, bán hàng:
//  - Trả hàng (kèm cước) đi qua hàm máy chủ hh86_ghi_tra_hang; "Hủy việc giao" (kèm cước) đi qua hh86_ghi_huy_giao.
//    Mất mạng lần đầu, bấm lại: gửi lại đúng mã lần ghi cũ (máy chủ không ghi lặp). Không ghi thẳng vào bảng.
//  - Mục 16: app không đọc thẳng lãi tối thiểu, ngưỡng hoàn tiền, mốc doanh thu; chỉ chủ, kế toán gọi hàm cài đặt riêng.
//  - Mục 12A: loại chi phí đã có khoản chi thì ô "Nhóm Lương" bị khóa.  - Mục 15: lần "Đưa về chưa giao" hiện cước chiều đi cũ.
// Máy chủ Supabase là máy chủ giả trong bộ thử; không gọi máy chủ thật. Mọi tên, số điện thoại, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_ghi_mot_lan.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
const { chromium } = require("playwright");
// Cảnh báo nghi trùng (18/12/2026): mặc định máy chủ giả không thấy khoản nào nghi trùng; ca riêng đặt global.NT_HOOK.
// Nghi trùng theo dữ liệu thật (Codex 27d793e..70a3fe3 mục III): mặc định tính trên các dòng trang này đã gửi lên, không trả [].
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = path.join(__dirname, "..", "app");
const PORT = 8771;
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
const U = "11111111-1111-1111-1111-111111111111", S = "22222222-2222-2222-2222-222222222222";   // S: người bán hàng đã gửi nhóm chờ duyệt
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const iso = ms => new Date(ms).toISOString();
const cust = (id, code, name, phone) => ({ id, code, name, group_code: "HST", owner_id: U, status: "active", phone, area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const order = (id, no, cid, day, extra) => Object.assign({ id, order_no: no, customer_id: cid, status: "delivered", delivery_on: day, delivery_place: null, delivered_at: day + "T03:00:00Z", delivered_by: U, shipping_payer: null, shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, proposed_surcharge_bp: null, profit_approved_at: day + "T04:00:00Z", profit_approved_by: U, created_by: U, created_at: day + "T01:00:00Z", ordered_on: day, delivery_date_reason: null }, extra || {});
const line = (id, oid) => ({ id, order_id: oid, sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "manual" });
const recv = (id, oid, cid, arisen, extra) => Object.assign({ id, order_id: oid, customer_id: cid, source_kind: "order", arisen_on: arisen, due_on: addDays(arisen, 30), goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000, goods_paid: 0, surcharge_paid: 0, voided_at: null }, extra || {});
const adj = (id, lid, code, at) => ({ id, order_line_id: lid, kind: "return", sku: "SP01", unit_price: 100000, qty_change: -5, goods_change: -500000, surcharge_change: 0, reason: "Lý do giả", reason_code: code, status: "approved", created_at: at, created_by: U, approved_by: U });
const rg = (id, oid, cid, lid, qty, cond, payer, extra) => Object.assign({ id, order_id: oid, customer_id: cid, order_line_id: lid, adjustment_id: null, reversal_id: null, sku: "SP01", unit: "kg", qty, condition: cond, payer, charge_adjustment_id: null, recorded_on: today, note: null, voided_at: null, voided_by: null, void_reason: null, created_at: iso(now - 3600e3), created_by: U }, extra || {});
const d5 = addDays(today, -5), d3 = addDays(today, -3);
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14,
    shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }, { sku: "SP02", name: "Chả giả", slip_name: null, base_unit: "kg", is_active: true },
    { sku: "SP03", name: "Cá viên giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [cust("c5", "KH-0005", "Khách Mẫu Năm", "0905555555")],
  orders: [
    order("o5", 105, "c5", d5),                                    // để ghi trả hàng
    order("o6", 106, "c5", d3),                                    // để Hủy việc giao (chưa có điều chỉnh)
    order("o7", 107, "c5", d5, { status: "confirmed", delivered_at: null, delivered_by: null, shipping_payer: "shop" }),   // đã đưa về chưa giao
    order("o8", 108, "c5", d3, { goods_total: 500000, grand_total: 500000 }),   // hai dòng cùng giao nhầm sang SP02 (dòng gộp khi Sửa ghi sai)
    order("o9", 109, "c5", d3, { goods_total: 200000, grand_total: 200000 }),   // Codex 15/12: bán hàng đã gửi "Sửa ghi sai" dòng gộp, chờ duyệt
    order("o10", 110, "c5", d3, { goods_total: 100000, grand_total: 100000 }),  // Codex 609e71c: 1 kg × 100.000 + Sửa ghi sai thêm 1 kg × 200.000
    order("o11", 111, "c5", d3, { goods_total: 280000, grand_total: 300000 }),  // Codex b9c7341 mục 5: dòng gộp có phần khách chịu
  ],
  order_lines: [Object.assign(line("l5", "o5"), { qty_ordered: 11, line_amount: 1100000 }),   // trả hết 10 kg còn 1 kg cho ca "trùng mã khác nội dung"
    line("l6", "o6"), line("l7", "o7"),
    Object.assign(line("l8a", "o8"), { qty_ordered: 2, line_amount: 200000 }), Object.assign(line("l8b", "o8"), { qty_ordered: 3, line_amount: 300000 }),
    Object.assign(line("l9a", "o9"), { qty_ordered: 1, line_amount: 100000 }), Object.assign(line("l9b", "o9"), { qty_ordered: 1, line_amount: 100000 }),
    Object.assign(line("l10", "o10"), { qty_ordered: 1, line_amount: 100000 }),
    Object.assign(line("l11a", "o11"), { qty_ordered: 2, line_amount: 200000 }), Object.assign(line("l11b", "o11"), { sku: "SP02", qty_ordered: 1, unit_price: 80000, line_amount: 80000 })],
  order_adjustments: [["a8a", "l8a"], ["a8b", "l8b"], ["a9a", "l9a"], ["a9b", "l9b"]].flatMap(([id, l]) => [
    { id: id + "1", order_line_id: l, kind: "wrong_item", sku: "SP01", unit_price: 100000, qty_change: -1, goods_change: -100000, surcharge_change: 0, reason: "Giao nhầm (giả)", reason_code: null, status: "approved", created_at: d3 + "T05:00:00Z", created_by: U, approved_by: U },
    { id: id + "2", order_line_id: l, kind: "wrong_item", sku: "SP02", unit_price: 80000, qty_change: 1, goods_change: 80000, surcharge_change: 0, reason: "Giao nhầm (giả)", reason_code: null, status: "approved", created_at: d3 + "T05:00:00Z", created_by: U, approved_by: U }])
    // Một lần gửi của bán hàng: C −1 (dòng l9a), C −1 (dòng l9b), D +2 (dòng l9a), cùng giờ ghi → một nhóm chờ duyệt.
    .concat([["e9a", "l9a", "SP02", 80000, -1], ["e9b", "l9b", "SP02", 80000, -1], ["e9c", "l9a", "SP03", 100000, 2]].map(([id, l, sku, p, q]) => (
      { id, order_line_id: l, kind: "entry_fix", sku, unit_price: p, qty_change: q, goods_change: p * q, surcharge_change: 0, reason: "Sửa ghi sai (giả)", reason_code: null,
        status: "pending", created_at: d3 + "T06:00:00.123456+00:00", created_by: S, approved_by: null })))
    .concat([{ id: "e10", order_line_id: "l10", kind: "entry_fix", sku: "SP01", unit_price: 200000, qty_change: 1, goods_change: 200000, surcharge_change: 0,
      reason: "Ghi thêm (giả)", reason_code: null, status: "approved", created_at: d3 + "T07:00:00Z", created_by: U, approved_by: U, approved_at: d3 + "T07:00:00Z" }])
    // Codex b9c7341 mục 5: dòng 2 (SP02) giao nhầm 1 kg SP01 × 100.000 (gộp vào dòng hiển thị của dòng 1), khách trả 1 kg đó, hàng hỏng khách chịu 1 kg.
    // Dòng hiển thị SP01 × 100.000 có 3 kg: 2 kg của dòng 1 (bớt được) và 1 kg khách chịu của dòng 2 (không bớt được bằng Sửa ghi sai).
    .concat([["w11a", "wrong_item", "SP02", 80000, -1, "T05"], ["w11b", "wrong_item", "SP01", 100000, 1, "T05"], ["r11", "return", "SP01", 100000, -1, "T06"],
      ["b11", "customer_bears", "SP01", 100000, 1, "T07"]].map(([id, kind, sku, p, q, h]) => (
      { id, order_line_id: "l11b", kind, sku, unit_price: p, qty_change: q, goods_change: p * q, surcharge_change: 0, reason: "Giả", reason_code: kind === "return" ? "defective" : null,
        status: "approved", created_at: d3 + h + ":00:00Z", created_by: U, approved_by: U, approved_at: d3 + h + ":00:00Z" }))),
  order_line_costs: ["l5", "l6", "l7"].map((l, i) => ({ id: i + 1, order_line_id: l, sku: "SP01", unit_cost: 80000, source: "product", kind: "initial", note: null, created_at: d5 + "T01:00:00Z", created_by: U, adjustment_id: null })),
  receivable_balances: [recv("r5", "o5", "c5", d5), recv("r6", "o6", "c5", d3)],
  delivery_reversals: [{ id: "v7", order_id: "o7", customer_id: "c5", kind: "undo_delivery", reason: "Hàng quay về (giả)", reason_code: "changed_mind", cancel_kind: null,
    status: "approved", decision_note: null, month_closed: false, old_delivered_at: d5 + "T03:00:00Z", old_delivery_on: d5, old_amount: 1000000,
    old_shipping_cost: 30000, old_shipping_payer: "shop", created_at: iso(now - 3600e3), created_by: U, decided_at: iso(now - 3600e3), decided_by: U }],
  expense_categories: [{ id: 1, name: "Lương thợ (giả)", is_salary: true, note_required: false, sort_order: 1, is_active: true },
    { id: 2, name: "Thuê kho (giả)", is_salary: false, note_required: false, sort_order: 2, is_active: true },
    { id: 3, name: "Loại trống (giả)", is_salary: false, note_required: false, sort_order: 3, is_active: true }],
  monthly_expenses: [{ id: 1, month: today.slice(0, 7) + "-01", category_id: 1, amount: 5000000, note: null, created_at: iso(now), created_by: U },
    { id: 2, month: today.slice(0, 7) + "-01", category_id: 2, amount: 3000000, note: null, created_at: iso(now), created_by: U }],
};
const SECRET = { min_margin_per_kg: 65000, refund_approval_threshold: 200000, revenue_threshold: 1500000000 };
const RPC = { hh86_so_lieu_thang: { revenue: 0, cost: 0, gross: 0, order_expenses: 0, profit_after: 0, general_expenses: 0, salary_total: 0, net: 0 }, hh86_tien_tuan: [{}], hh86_thang_da_chot: false,
  hh86_gia_von_hang_hoan: [], hh86_hang_hoan_tu: iso(now - 30 * 864e5), hh86_cai_dat_rieng: SECRET,
  hh86_ghi_tra_hang: { status: "approved", repeat: false }, hh86_ghi_huy_giao: { status: "approved", repeat: false }, hh86_ghi_duyet_dieu_chinh: { status: "approved" } };
const SENSITIVE = /min_margin_per_kg|refund_approval_threshold|revenue_threshold/;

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
  const errs = [], writes = [], rpcs = [], settingsQs = [];
  let dropNext = null, conflictNext = null, busyNext = false, splitNext = false, arrayNext = null;   // tên hàm máy chủ sẽ "mất mạng" ở lần gọi kế tiếp
  const Tr = JSON.parse(JSON.stringify(T));   // dữ liệu riêng của lượt này (máy chủ giả ghi vào đây)
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error" && !/Failed to fetch|net::ERR_FAILED|TypeError: Failed|status of 40[09]/.test(m.text())) errs.push(m.text()); });
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "chu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) { if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop();
      const body = req.method() === "POST" ? req.postDataJSON() : null;
      rpcs.push({ fn, body });
      // Codex 2316084..0785853 mục III: trả hàng mà mất phản hồi thì máy chủ ĐÃ ghi (lần tải lại thấy số lượng đã trả). Gửi lại cùng mã:
      // máy chủ thật kiểm mã trước (đã có thì trả kết quả cũ, repeat), không kiểm lại số lượng còn lại.
      if (fn === "hh86_ghi_tra_hang" && body && conflictNext !== fn) {
        const ex = Tr.order_adjustments.find(a => a.id === body.p_id), l = Tr.order_lines.find(x => x.id === body.p_line), now = new Date().toISOString();
        if (!ex && l) Tr.order_adjustments.push({ id: body.p_id, order_line_id: body.p_line, kind: "return", sku: l.sku, unit_price: l.unit_price, qty_change: -body.p_qty,
          goods_change: -Math.round(body.p_qty * l.unit_price), surcharge_change: 0, reason: body.p_reason, reason_code: body.p_code, status: body.p_status,
          created_at: now, created_by: U, approved_by: body.p_status === "approved" ? U : null, approved_at: body.p_status === "approved" ? now : null });
        if (dropNext === fn) { dropNext = null; return rt.abort("failed"); }
        // Codex 0785853..27d793e lỗi 8: máy chủ (sai) trả MẢNG ở chỗ cần một đối tượng.
        if (arrayNext === fn) { arrayNext = null; return rt.fulfill({ json: [{ status: ex ? ex.status : body.p_status, repeat: !!ex }] }); }
        return rt.fulfill({ json: { status: ex ? ex.status : body.p_status, repeat: !!ex } });
      }
      if (fn === "hh86_ghi_duyet_dieu_chinh" && splitNext) { splitNext = false; return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_ADJUST_GROUP_SPLIT", details: null, hint: null } }); }
      if (dropNext === fn) { dropNext = null; return rt.abort("failed"); }
      if (conflictNext === fn) { conflictNext = null; return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_REQUEST_CONFLICT", details: null, hint: null } }); }
      return rt.fulfill({ json: fn in RPC ? RPC[fn] : null });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (tbl === "settings" && req.method() === "GET") settingsQs.push(u.searchParams.get("select") || "");
    if (tbl === "payments" && req.method() === "POST" && busyNext) { busyNext = false; writes.push({ method: "POST", tbl, body: req.postDataJSON(), q: u.search, failed: true });
      return rt.fulfill({ status: 409, json: { code: "40P01", message: "deadlock detected", details: null, hint: null } }); }
    if (tbl === "order_adjustments" && req.method() === "PATCH" && splitNext) { splitNext = false; writes.push({ method: "PATCH", tbl, body: req.postDataJSON(), q: u.search, failed: true });
      return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_ADJUST_GROUP_SPLIT", details: null, hint: null } }); }
    if (req.method() !== "GET") { writes.push({ method: req.method(), tbl, body: req.postDataJSON(), q: u.search }); // Trả lại đúng nội dung đã gửi kèm mã (Codex 0514ca9..2316084 mục 6: không trả kết quả cố định).
      const bd = req.postDataJSON(), rows = (Array.isArray(bd) ? bd : [bd]).map(r => Object.assign({ id: "new" }, r));
      return rt.fulfill({ json: single ? rows[0] : rows }); }
    const prof = { id: U, full_name: "Người thử", role, is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (tbl === "settings") return rt.fulfill({ json: single ? Tr.settings : [Tr.settings] });
    return rt.fulfill({ json: Tr[tbl] !== undefined ? Tr[tbl] : [] });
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
  const owner = role === "owner", costRole = role === "owner" || role === "accountant";
  // "Sửa ghi sai" vẫn ghi thẳng vào bảng điều chỉnh (đúng thiết kế); chỉ trả hàng và hủy việc giao phải đi qua hàm máy chủ.
  const direct = writes => writes.filter(w => ["order_adjustments", "return_shippings", "delivery_reversals"].includes(w.tbl)
    && !(w.tbl === "order_adjustments" && [].concat(w.body).every(r => r.kind === "entry_fix")));

  // Mục 16: không đọc thẳng ba số nhạy cảm; chủ, kế toán gọi hàm riêng.
  await profile("c5"); await look("Hồ sơ khách");
  ok(`[${role}] app không đọc thẳng lãi tối thiểu, ngưỡng hoàn tiền, mốc doanh thu`, settingsQs.length > 0 && settingsQs.every(q => !SENSITIVE.test(q)), settingsQs);
  ok(`[${role}] hàm cài đặt riêng ${costRole ? "có" : "không"} gọi`, rpcs.some(r => r.fn === "hh86_cai_dat_rieng") === costRole);

  // Mục 15: lần "Đưa về chưa giao" hiện cước chiều đi cũ.
  const v7 = await txt('[data-rev="v7"]');
  ok(`[${role}] lần đưa về chưa giao hiện cước chiều đi cũ 30.000`, v7 && v7.includes("cước chiều đi lần trước 30.000"), v7);

  // Codex mục 5: chủ nhập cước cho lần giao lại (máy chủ đã bỏ cước cũ khi "Đưa về chưa giao"); kế toán, bán hàng không có nút.
  ok(`[${role}] nút "Sửa cước giao" ${owner ? "có" : "không có"} ở đơn giao lại`, (await has('[data-oshipcost="o7"]')) === owner);
  ok(`[${role}] nhắc "chưa nhập cước cho lần giao lại" ${owner ? "có" : "không có"}`, (await has("[data-shipcost-missing]")) === owner);
  ok(`[${role}] đơn không do shop trả cước thì không có nút`, !(await has('[data-oshipcost="o5"]')));
  if (owner) {
    await pg.click('[data-oshipcost="o7"]'); await pg.waitForSelector("#oform:not([hidden]) #of-shipcost");
    await look("Form cước giao");
    ok("[owner] form cước giao hiện cước lần giao trước 30.000", ((await txt("[data-shipcost-prev]")) || "").includes("30.000"), await txt("[data-shipcost-prev]"));
    ok("[owner] ô cước để trống (máy chủ đã bỏ cước cũ)", (await pg.inputValue("#of-shipcost")) === "");
    const w0 = writes.length;
    await pg.fill("#of-shipcost", "-5"); await pg.click("#oform-save"); await pg.waitForTimeout(300);
    ok("[owner] cước âm: báo lỗi, không ghi", writes.length === w0 && !!(await txt("#oform-body .error")), await txt("#oform-body .error"));
    await pg.fill("#of-shipcost", "40000"); await pg.click("#oform-save"); await pg.waitForTimeout(700);
    const w = writes.slice(w0).filter(x => x.tbl === "orders");
    ok("[owner] lưu cước: sửa đúng đơn o7, chỉ cột cước = 40000", w.length === 1 && w[0].method === "PATCH" && /id=eq\.o7/.test(w[0].q)
      && JSON.stringify(w[0].body) === JSON.stringify({ shipping_cost: 40000, so_goc: { cuoc: null } }), w);
    ok("[owner] lưu cước xong: form đóng, báo đã lưu", !(await has("#oform:not([hidden])")) && ((await txt("#sheet-body .notice")) || "").includes("40.000"), await txt("#sheet-body .notice"));
  }

  // Trả hàng (kèm cước với chủ): một lần gọi máy chủ; mất mạng thì ô khóa cứng, "Gửi lại y nguyên" gửi đúng mã.
  // Trả HẾT 10 kg: máy chủ đã ghi dù mất phản hồi, lần tải lại thấy dòng còn 0 kg; gửi lại không được bị chặn vì "vượt số còn lại"
  // (Codex 2316084..0785853 lỗi 1: kiểm mã trên máy chủ trước khi kiểm số lượng).
  const resend = async () => { if (await has("#oform:not([hidden]) [data-pend-resend]:not([disabled])")) { await pg.click("#oform [data-pend-resend]"); await pg.waitForTimeout(900); }
    else if (await has("#oform:not([hidden]) #oform-save:not([disabled])")) { await pg.click("#oform-save"); await pg.waitForTimeout(900); } };
  await pg.click('[data-oadj="o5"]'); await pg.waitForSelector("#oform:not([hidden])");
  await pg.click('[data-okind="return"]'); await pg.waitForTimeout(100);
  await pg.fill("#oadj-qty", "10"); await pg.selectOption("#of-code", "defective"); await pg.waitForTimeout(100);
  if (owner) {
    await pg.selectOption("#of-shipcase", "shop_absorbed"); await pg.waitForTimeout(100);
    await pg.fill("#of-shipamount", "30000"); await pg.click('[data-oshipm="cash"]'); await pg.waitForTimeout(100);
  }
  await look("Form trả hàng");
  dropNext = "hh86_ghi_tra_hang";
  await pg.click("#oform-save"); await pg.waitForTimeout(700);
  ok(`[${role}] mất mạng: báo lỗi, form còn mở`, !!(await txt("#oform-body .error")) && await has("#oform:not([hidden])"), await txt("#oform-body .error"));
  await pg.waitForTimeout(800);   // đối chiếu (tải lại) xong: máy chủ đã có lần trả 10 kg
  ok(`[${role}] chưa rõ: ô khóa cứng (không sửa số lượng, nút Lưu khóa), còn nút Gửi lại y nguyên`, await has("#oform [data-pend-resend]") && await has("#oadj-qty[disabled]") && await has("#oform-save[disabled]"));
  await resend();
  dropNext = null;
  const tr = rpcs.filter(r => r.fn === "hh86_ghi_tra_hang");
  ok(`[${role}] trả hàng gọi hàm máy chủ hai lần (lần đầu mất mạng)`, tr.length === 2, tr.length);
  const b = tr[1] && tr[1].body;
  ok(`[${role}] bấm lại gửi đúng mã lần ghi cũ`, tr.length === 2 && tr[0].body.p_id === tr[1].body.p_id && /^[0-9a-f-]{36}$/.test(tr[1].body.p_id), tr.map(x => x.body.p_id));
  ok(`[${role}] gửi lại y nguyên: ô đóng, báo đã ghi`, !(await has("#oform:not([hidden])")), await txt("#oform-body .error"));
  ok(`[${role}] trả hàng gửi đúng dòng, số lượng, lý do, trạng thái`, b && b.p_line === "l5" && b.p_qty === 10 && b.p_code === "defective"
    && b.p_status === (costRole ? "approved" : "pending"), b);
  ok(`[${role}] cước ${owner ? "gửi kèm trong cùng lần gọi" : "không gửi (chỉ chủ ghi cước)"}`, owner
    ? !!b && JSON.stringify(b.p_ship) === JSON.stringify({ payer_case: "shop_absorbed", amount: 30000, method: "cash" }) : !!b && b.p_ship === null, b && b.p_ship);
  ok(`[${role}] trả hàng xong: form đóng, báo đã ghi`, !(await has("#oform:not([hidden])")) && !!(await txt("#sheet-body .notice")), await txt("#sheet-body .notice"));

  // Dòng này đã có lần trả ở trên (27/12/2026): app hỏi có phải lần trả KHÁC, chọn "Vẫn ghi" mới gửi.
  let daHoi = 0; const luuLanKhac = async () => { const n = rpcs.filter(r => r.fn === "hh86_ghi_tra_hang").length; await pg.click("#oform-save"); await pg.waitForSelector("#dup-ask", { timeout: 5000 }); if (/đã trả 10 kg/.test(await txt("#dup-ask")) && rpcs.filter(r => r.fn === "hh86_ghi_tra_hang").length === n) daHoi++; await pg.click("#dup-ask [data-dup-yes]"); };
  // Codex mục 6: máy chủ báo cùng mã nhưng khác nội dung -> báo rõ bằng lời, form còn mở, không ghi thẳng bảng.
  await pg.click('[data-oadj="o5"]'); await pg.waitForSelector("#oform:not([hidden])");
  await pg.click('[data-okind="return"]'); await pg.waitForTimeout(100);
  await pg.fill("#oadj-qty", "1"); await pg.selectOption("#of-code", "defective"); await pg.waitForTimeout(100);
  if (owner) { await pg.selectOption("#of-shipcase", "customer_paid"); await pg.waitForTimeout(100); }
  conflictNext = "hh86_ghi_tra_hang";
  await luuLanKhac(); await pg.waitForTimeout(700);
  const ce = await txt("#oform-body .error");
  ok(`[${role}] trùng mã khác nội dung: báo bằng lời, form còn mở`, !!ce && ce.includes("nội dung khác") && !ce.includes("HH86_") && await has("#oform:not([hidden])"), ce);
  await look("Báo trùng mã");
  await pg.click("#oform-cancel").catch(() => {}); await pg.waitForTimeout(150);
  if (await has("#oform:not([hidden])")) await pg.evaluate(() => { document.getElementById("oform").hidden = true; });

  // Codex 27d793e..70a3fe3 lỗi 8: số lượng nhập hơn 3 chữ số thập phân (0,5005 kg) gửi đi đã chuẩn hóa 0,501 (làm tròn như cột máy chủ),
  // để gửi lại y nguyên cùng mã khớp đúng nội dung máy chủ đã lưu.
  // Codex 70a3fe3..ae40cd8 lỗi 6: cùng số viết dạng ".5005", "5.005e-1" (ô số nhận được) cũng gửi 0,501.
  for (const qv of ["0.5005", ".5005", "5.005e-1"]) {
    const n0 = rpcs.filter(r => r.fn === "hh86_ghi_tra_hang").length;
    await pg.click('[data-oadj="o5"]'); await pg.waitForSelector("#oform:not([hidden])");
    await pg.click('[data-okind="return"]'); await pg.waitForTimeout(100);
    await pg.fill("#oadj-qty", qv); await pg.selectOption("#of-code", "defective"); await pg.waitForTimeout(100);
    if (owner) { await pg.selectOption("#of-shipcase", "customer_paid"); await pg.waitForTimeout(100); }
    conflictNext = "hh86_ghi_tra_hang";   // máy chủ giả không ghi lần này (giữ số còn lại của dòng cho các ca sau), chỉ xem số gửi đi
    await luuLanKhac(); await pg.waitForTimeout(700);
    conflictNext = null;
    const q = rpcs.filter(r => r.fn === "hh86_ghi_tra_hang").slice(n0);
    ok(`[${role}] trả "${qv}" kg: gửi p_qty = 0.501 (3 chữ số, nửa lên như máy chủ)`, q.length === 1 && q[0].body.p_qty === 0.501, [q.map(x => x.body.p_qty), await txt("#oform-body .error")]);
    await pg.click("#oform-cancel").catch(() => {}); await pg.waitForTimeout(150);
    if (await has("#oform:not([hidden])")) await pg.evaluate(() => { document.getElementById("oform").hidden = true; });
  }

  // Codex 0785853..27d793e lỗi 7: lần trả hàng mất phản hồi; trong lúc đó chủ TỪ CHỐI lần trả đó. Gửi lại y nguyên: máy chủ trả kết quả
  // cũ (repeat, rejected) -> app báo rõ là BỊ TỪ CHỐI, không báo "đã lưu, chờ duyệt".
  await pg.click('[data-oadj="o5"]'); await pg.waitForSelector("#oform:not([hidden])");
  await pg.click('[data-okind="return"]'); await pg.waitForTimeout(100);
  await pg.fill("#oadj-qty", "1"); await pg.selectOption("#of-code", "defective"); await pg.waitForTimeout(100);
  if (owner) { await pg.selectOption("#of-shipcase", "customer_paid"); await pg.waitForTimeout(100); }
  dropNext = "hh86_ghi_tra_hang";
  await luuLanKhac(); await pg.waitForTimeout(1500);
  if (owner) {   // Codex 0785853..27d793e lỗi 10: bản chụp cước "Khách tự trả nhà xe" hiện câu tiếng Việt, không hiện tên khóa.
    const pv = (await txt("#oform .pend-view")) || "";
    ok(`[${role}] bản chụp chưa rõ: cước "Khách tự trả nhà xe" bằng lời, không lộ tên khóa`, /Khách tự trả nhà xe/.test(pv) && !/pay\.method|undefined|NaN|\{/.test(pv), pv);
  }
  const rj = rpcs.filter(r => r.fn === "hh86_ghi_tra_hang").pop(), rjRow = rj && Tr.order_adjustments.find(a => a.id === rj.body.p_id);
  if (rjRow) rjRow.status = "rejected";
  await resend();
  const rjMsg = (await txt("#sheet-body .notice")) || "";
  ok(`[${role}] gửi lại lần trả hàng đã bị từ chối: báo rõ BỊ TỪ CHỐI, không báo đã lưu`, !!rjRow && /BỊ TỪ CHỐI/.test(rjMsg) && !/đang chờ duyệt|Đã lưu/.test(rjMsg), rjMsg);
  if (await has("#oform:not([hidden])")) await pg.evaluate(() => { document.getElementById("oform").hidden = true; });
  // Codex 0785853..27d793e lỗi 8: hàm ghi một lần trả MẢNG (cần một đối tượng): "chưa rõ" (ô khóa, còn Gửi lại y nguyên), không báo đã lưu.
  await pg.click('[data-oadj="o5"]'); await pg.waitForSelector("#oform:not([hidden])");
  await pg.click('[data-okind="return"]'); await pg.waitForTimeout(100);
  await pg.fill("#oadj-qty", "1"); await pg.selectOption("#of-code", "defective"); await pg.waitForTimeout(100);
  if (owner) { await pg.selectOption("#of-shipcase", "customer_paid"); await pg.waitForTimeout(100); }
  arrayNext = "hh86_ghi_tra_hang";
  await luuLanKhac(); await pg.waitForTimeout(1500);
  ok(`[${role}] trả về mảng ở chỗ cần một đối tượng: chưa rõ (ô còn mở, có Gửi lại y nguyên)`, await has("#oform:not([hidden]) [data-pend-resend]"), await txt("#oform-body .error"));
  ok(`[${role}] mỗi lần trả sau đều hỏi trước, chưa trả lời thì chưa gửi`, daHoi === 6, daHoi);
  arrayNext = null;
  await resend();
  if (await has("#oform:not([hidden])")) await pg.evaluate(() => { document.getElementById("oform").hidden = true; });

  // Việc để làm sau 2 (14/12/2026): "Sửa ghi sai" dòng SP02 gộp từ hai dòng gốc (mỗi dòng 1 kg): phần giảm chia đúng theo từng dòng nguồn.
  const fixSave = async (qty, label) => {
    await pg.click('[data-oadj="o8"]'); await pg.waitForSelector("#oform:not([hidden])");
    await pg.click('[data-okind="entry_fix"]'); await pg.waitForTimeout(100);
    await pg.selectOption("#oadj-fixline", "x|SP02|80000"); await pg.waitForTimeout(100);
    ok(`[${role}] ${label}: dòng gộp hiện đủ 2 kg`, (await pg.inputValue("#oadj-fixqty")) === "2", await pg.inputValue("#oadj-fixqty"));
    await pg.fill("#oadj-fixqty", qty); await pg.fill("#oadj-reason", "Ghi nhầm (giả)"); await pg.waitForTimeout(100);
    await look("Form sửa ghi sai");
    const w0 = writes.length;
    await pg.click("#oform-save"); await pg.waitForTimeout(700);
    return writes.slice(w0).filter(w => w.tbl === "order_adjustments").flatMap(w => [].concat(w.body));
  };
  const src = { l8a: 1, l8b: 1 };
  const fits = rows => rows.every(r => r.kind === "entry_fix" && r.sku === "SP02" && r.unit_price === 80000 && r.qty_change < 0 && -r.qty_change <= (src[r.order_line_id] || 0));
  const st = role === "sales" ? undefined : "approved";
  const wf = writes.length;
  let fx = await fixSave("0", "bỏ hết");
  ok(`[${role}] gửi "Sửa ghi sai" dòng gộp: mọi bản ghi trong MỘT lần gọi máy chủ`, writes.slice(wf).filter(w => w.tbl === "order_adjustments").length === 1,
    writes.slice(wf).filter(w => w.tbl === "order_adjustments").length);
  ok(`[${role}] bỏ hết 2 kg: chia thành dòng A −1 kg và dòng B −1 kg`, fx.length === 2 && fits(fx) && fx.map(r => r.order_line_id).sort().join() === "l8a,l8b"
    && fx.every(r => r.status === st), fx);
  fx = await fixSave("0.5", "giảm còn 0,5 kg");
  ok(`[${role}] giảm 1,5 kg: mỗi phần không quá số của dòng nguồn, tổng đúng 1,5 kg`, fx.length >= 1 && fits(fx)
    && Math.round(fx.reduce((x, r) => x - r.qty_change, 0) * 1000) / 1000 === 1.5, fx);

  // Codex 609e71c mục 1: dòng có hai mức giá (dữ liệu cũ: 1 kg × 100.000, 1 kg × 200.000).
  // Codex cb1b061 (chủ duyệt "mỗi dòng một giá", 16/12/2026): sửa dòng 200.000 thành 180.000 vẫn để dòng có hai giá → app báo ngay
  // khi nhập và không gửi. Gộp về giá 100.000 thì được: xem trước giảm đúng 100.000 (như máy chủ lưu), gửi −1 kg × 200.000, +1 kg × 100.000.
  const fix10 = async price => {
    await pg.click('[data-oadj="o10"]'); await pg.waitForSelector("#oform:not([hidden])");
    await pg.click('[data-okind="entry_fix"]'); await pg.waitForTimeout(100);
    await pg.selectOption("#oadj-fixline", "x|SP01|200000"); await pg.waitForTimeout(100);
    await pg.fill("#oadj-fixprice", price); await pg.fill("#oadj-reason", "Sửa giá (giả)"); await pg.waitForTimeout(150);
  };
  await fix10("180000");
  const one10 = await pg.evaluate(() => { const e = document.getElementById("oadj-one"); return e && !e.hidden ? e.textContent : ""; });
  ok(`[${role}] Sửa ghi sai 200.000 → 180.000 (dòng còn hai giá): báo ngay "mỗi dòng một giá"`, one10.includes("Mỗi dòng đơn chỉ có một giá"), one10);
  await look("Báo mỗi dòng một giá");
  let w10 = writes.length;
  await pg.click("#oform-save"); await pg.waitForTimeout(500);
  const eo = (await txt("#oform-body .error")) || "";
  ok(`[${role}] bấm lưu: báo bằng lời, không gửi gì`, eo.includes("Mỗi dòng đơn chỉ có một giá") && !eo.includes("HH86_")
    && writes.slice(w10).filter(w => w.tbl === "order_adjustments").length === 0, eo);
  await pg.click("#oform-cancel").catch(() => {}); await pg.waitForTimeout(150);
  if (await has("#oform:not([hidden])")) await pg.evaluate(() => { document.getElementById("oform").hidden = true; });
  await fix10("100000");
  const pv10 = (await txt("#oadj-pv")) || "";
  ok(`[${role}] gộp mức 200.000 về 100.000: không báo, xem trước giảm 100.000`, /^[−-]\s*100\.000/.test(pv10.trim())
    && await pg.evaluate(() => document.getElementById("oadj-one").hidden), pv10);
  w10 = writes.length;
  await pg.click("#oform-save"); await pg.waitForTimeout(700);
  const f10 = writes.slice(w10).filter(w => w.tbl === "order_adjustments").flatMap(w => [].concat(w.body));
  ok(`[${role}] gửi −1 kg × 200.000 và +1 kg × 100.000`, f10.length === 2 && f10.some(r => r.qty_change === -1 && r.unit_price === 200000)
    && f10.some(r => r.qty_change === 1 && r.unit_price === 100000), f10);
  await pg.click('[data-oadj="o10"]'); await pg.waitForSelector("#oform:not([hidden])");
  await pg.click('[data-okind="price_change"]'); await pg.waitForTimeout(100);
  await pg.fill("#oadj-amount", "10000"); await pg.fill("#oadj-reason", "Giảm giá (giả)"); await pg.waitForTimeout(100);
  w10 = writes.length;
  await pg.click("#oform-save"); await pg.waitForTimeout(500);
  const e10 = (await txt("#oform-body .error")) || "";
  ok(`[${role}] đổi giá dòng có hai mức giá: báo nhiều mức giá bằng lời, không gửi`, e10.includes("nhiều mức giá") && !e10.includes("HH86_")
    && writes.slice(w10).filter(w => w.tbl === "order_adjustments").length === 0, e10);
  await look("Báo nhiều mức giá");
  await pg.click("#oform-cancel").catch(() => {}); await pg.waitForTimeout(150);
  if (await has("#oform:not([hidden])")) await pg.evaluate(() => { document.getElementById("oform").hidden = true; });

  // Codex b9c7341 mục 5: dòng gộp 3 kg (2 kg dòng 1 + 1 kg khách chịu của dòng 2). Sửa ghi sai còn 2 kg: phải bớt ở dòng 1,
  // không bớt ở dòng 2 (phần đó là khách chịu, máy chủ sẽ từ chối).
  await pg.click('[data-oadj="o11"]'); await pg.waitForSelector("#oform:not([hidden])");
  await pg.click('[data-okind="entry_fix"]'); await pg.waitForTimeout(100);
  await pg.selectOption("#oadj-fixline", "l11a"); await pg.waitForTimeout(100);
  const q11 = await pg.inputValue("#oadj-fixqty");
  ok(`[${role}] dòng gộp có khách chịu: hiện đủ 3 kg`, q11 === "3", q11);
  await pg.fill("#oadj-fixqty", "2"); await pg.fill("#oadj-reason", "Ghi nhầm (giả)"); await pg.waitForTimeout(100);
  let w11 = writes.length;
  await pg.click("#oform-save"); await pg.waitForTimeout(700);
  const f11 = writes.slice(w11).filter(w => w.tbl === "order_adjustments").flatMap(w => [].concat(w.body));
  ok(`[${role}] bớt 1 kg ở dòng 1 (phần bớt được), không đụng phần khách chịu của dòng 2`, f11.length === 1 && f11[0].order_line_id === "l11a"
    && f11[0].qty_change === -1 && f11[0].sku === "SP01" && f11[0].unit_price === 100000, f11);
  if (await has("#oform:not([hidden])")) { await pg.click("#oform-cancel").catch(() => {}); await pg.waitForTimeout(150); }
  if (await has("#oform:not([hidden])")) await pg.evaluate(() => { document.getElementById("oform").hidden = true; });

  // Hủy việc giao (chủ: kèm cước, có hiệu lực ngay; bán hàng: gửi xin duyệt). Kế toán không có nút.
  ok(`[${role}] nút Hủy việc giao ${role === "accountant" ? "không có" : "có"}`, (await has('[data-orev="o6"]')) === (role !== "accountant"));
  if (role !== "accountant") {
    await pg.click('[data-orev="o6"]'); await pg.waitForSelector("#oform:not([hidden])");
    await pg.selectOption("#of-code", "changed_mind"); await pg.waitForTimeout(100);
    if (owner) { await pg.selectOption("#of-shipcase", "customer_paid"); await pg.waitForTimeout(100); }
    await look("Form hủy việc giao");
    dropNext = "hh86_ghi_huy_giao";
    await pg.click("#oform-save"); await pg.waitForTimeout(700);
    await resend();
    dropNext = null;
    const hg = rpcs.filter(r => r.fn === "hh86_ghi_huy_giao"), h = hg[1] && hg[1].body;
    ok(`[${role}] hủy việc giao: một hàm máy chủ, bấm lại gửi đúng mã cũ`, hg.length === 2 && hg[0].body.p_id === hg[1].body.p_id, hg.map(x => x.body.p_id));
    ok(`[${role}] hủy việc giao gửi đúng đơn, loại, lý do, trạng thái`, h && h.p_order === "o6" && h.p_kind === "undo_delivery" && h.p_code === "changed_mind"
      && h.p_cancel_kind === null && h.p_status === (owner ? "approved" : "pending"), h);
    ok(`[${role}] cước ${owner ? "gửi kèm (khách tự trả nhà xe)" : "không gửi"}`, owner ? !!h && JSON.stringify(h.p_ship) === JSON.stringify({ payer_case: "customer_paid" }) : !!h && h.p_ship === null, h && h.p_ship);
  }
  ok(`[${role}] không ghi thẳng vào bảng điều chỉnh, cước, hủy việc giao`, direct(writes).length === 0, direct(writes));

  if (owner) {
    // Mục 12A và 16 trên màn Cài đặt.
    await home(); await pg.click('[data-screen="report"]'); await pg.click('[data-go="settings"]'); await pg.waitForSelector("#s-minmargin");
    await look("Cài đặt");
    ok("[owner] Cài đặt hiện lãi tối thiểu lấy từ hàm riêng (65.000)", (await pg.inputValue("#s-minmargin")) === "65.000");
    ok("[owner] Cài đặt hiện ngưỡng hoàn tiền, mốc doanh thu từ hàm riêng", (await pg.inputValue("#s-refund")) === "200.000" && (await pg.$eval("#s-threshold", e => e.value)) === "1500000000");
    const dis = await pg.$$eval("[data-ecsal]", els => Object.fromEntries(els.map(e => [e.dataset.ecsal, e.disabled])));
    ok("[owner] Nhóm Lương khóa với loại đã có khoản chi, mở với loại trống", dis["1"] === true && dis["2"] === true && dis["3"] === false, dis);
    ok("[owner] có dòng giải thích vì sao khóa", ((await txt("[data-ecat-locked]")) || "").includes("đã có khoản chi"));
  }
  // Codex mục 12: máy chủ báo khóa chéo khi ghi tiền thu -> báo bằng lời, form còn nguyên, bấm lưu lại thì ghi được.
  await profile("c5");
  await pg.click('[data-pay="c5"]'); await pg.waitForSelector("#pay:not([hidden])");
  await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="cash"]');
  busyNext = true;
  await pg.click("#pay-save"); await pg.waitForTimeout(600);
  const pe = await txt("#pay-error");
  ok(`[${role}] ghi tiền thu gặp khóa chéo: báo bằng lời, không lộ mã lỗi`, !!pe && pe.includes("chưa lưu gì") && !/deadlock|40P01/i.test(pe), pe);
  ok(`[${role}] form thu tiền còn mở, giữ số tiền, nút Lưu bấm được`, await has("#pay:not([hidden])") && (await pg.inputValue("#pay-amount")) === "100.000" && await has("#pay-save:not([disabled])"));
  await look("Báo khóa chéo");
  await pg.click("#pay-save"); await pg.waitForTimeout(700);
  const pw = writes.filter(w => w.tbl === "payments");
  ok(`[${role}] bấm lưu lại: gửi lần thu thứ hai, cùng số tiền, form đóng`, pw.length === 2 && pw[1].body.amount === 100000 && !pw[1].failed && !(await has("#pay:not([hidden])")), pw.map(w => w.body && w.body.amount));
  // Codex 15/12/2026 mục 1: ba bản ghi của một lần gửi (hai dòng nguồn) là MỘT mục chờ duyệt; duyệt/từ chối cả nhóm trong một lần gọi.
  const E9 = ["e9a", "e9b", "e9c"];
  const items9 = async () => { await home(); await pg.waitForTimeout(200);
    return pg.$$eval("#today-approve li.approve-item", (ls) => ls.map((l, i) => ({ i, t: l.textContent.replace(/\s+/g, " ").trim(),
      yes: !!l.querySelector("[data-approve]"), idx: (l.querySelector("[data-approve],[data-reject]") || {}).dataset })).filter(x => x.t.includes("Cá viên giả")).map(x => Object.assign(x, { idx: x.idx ? (x.idx.approve || x.idx.reject) : null }))); };
  const patches = from => writes.slice(from).filter(w => w.tbl === "order_adjustments" && w.method === "PATCH");
  const idsOf = w => decodeURIComponent(w.q).replace(/.*id=in\.\(([^)]*)\).*/, "$1").split(",").map(x => x.replace(/"/g, "")).sort().join();
  if (role === "sales") {
    ok(`[${role}] bán hàng không có mục "Chờ duyệt"`, (await items9()).length === 0 && !(await has("#today-approve:not([hidden]) [data-approve]")));
  } else {
    let it = await items9();
    ok(`[${role}] ba bản ghi của một lần gửi hiện thành MỘT mục chờ duyệt`, it.length === 1, it.map(x => x.t));
    ok(`[${role}] mục chờ duyệt nêu đủ hai phần bớt và phần thêm`, it.length === 1 && /2 kg Cá viên giả/.test(it[0].t) && (it[0].t.match(/Chả giả/g) || []).length === 2, it[0] && it[0].t);
    let w0 = writes.length; const r0 = rpcs.length, lineOf = Object.fromEntries(Tr.order_lines.map(l => [l.id, l.order_id])), don9 = lineOf[Tr.order_adjustments.find(a => a.id === E9[0]).order_line_id];
    if (it.length) { await pg.click(`[data-approve="${it[0].idx}"]`); await pg.waitForTimeout(600); }
    let pw = patches(w0); const dv = rpcs.slice(r0).filter(r => r.fn === "hh86_ghi_duyet_dieu_chinh");
    ok(`[${role}] duyệt cả nhóm: một lần gọi, đủ 3 bản ghi`, pw.length === 0 && dv.length === 1 && dv[0].body.p_ids.slice().sort().join() === E9.join(), [pw, dv]);
    ok(`[${role}] … kèm lần giao và mọi điều chỉnh đang thấy của đơn`, dv.length === 1 && dv[0].body.p_so_goc.giao === (Tr.orders.find(o => o.id === don9).delivered_at || null)
      && dv[0].body.p_so_goc.lich.join() === Tr.order_adjustments.filter(a => lineOf[a.order_line_id] === don9).map(a => a.id + ":" + a.status).sort().join(), dv[0] && dv[0].body);
    it = await items9(); w0 = writes.length;
    if (it.length) { await pg.click(`[data-reject="${it[0].idx}"]`); await pg.waitForTimeout(600); }
    pw = patches(w0);
    ok(`[${role}] từ chối cả nhóm: một lần gọi, đủ 3 bản ghi, cùng "từ chối"`, pw.length === 1 && idsOf(pw[0]) === E9.join() && pw[0].body.status === "rejected", pw);
    it = await items9(); w0 = writes.length; splitNext = true;
    if (it.length) { await pg.click(`[data-approve="${it[0].idx}"]`); await pg.waitForTimeout(600); }
    const sn = await txt("#today-approve .notice");
    ok(`[${role}] máy chủ chặn duyệt lẻ: báo bằng lời, không lộ mã lỗi`, !!sn && sn.includes("cùng nhau") && !sn.includes("HH86_"), sn);
    splitNext = false;
    await look("Chờ duyệt nhóm Sửa ghi sai");
  }
  ok(`[${role}] không thấy chữ lỗi`, found.length === 0, found);
  ok(`[${role}] không có lỗi JavaScript`, errs.length === 0, errs);
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  try { for (const role of ["owner", "accountant", "sales"]) await run(browser, role); }
  finally { await browser.close(); srv.closeAllConnections(); srv.close(); }
  console.log(`Bộ thử trình duyệt Ghi một lần: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
