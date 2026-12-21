// Bộ thử trình duyệt "Nợ đầu kỳ" (chủ DUYỆT bản gọn 21/12/2026): chỉ chủ thấy nút và màn; thiếu khách, số tiền, ngày, nguồn hoặc ghi chú
// bằng chứng thì không gửi; lưu qua hàm máy chủ một lần với mã lần ghi; mất phản hồi thì ô khóa, gửi lại đúng mã cũ, không tạo khoản
// thứ hai; sửa hạn trả, nguồn, ghi chú (không gửi số tiền); bỏ khoản bắt buộc lý do, khoản vẫn còn trong danh sách; khoản đã có tiền
// trừ vào thì không có nút bỏ; lỗi máy chủ hiện bằng tiếng Việt; không hiện chữ lỗi lập trình.
// Ca riêng (Codex soát 5f69f6f..0905f78, 21/12/2026): mất phản hồi khi bỏ khoản (tải lại toàn bộ công nợ); rời màn khi đang lưu (giữ
// mã và nội dung, gửi lại đúng mã, không kẹt nút Lưu); trùng mã khác nội dung (không cấp mã mới, tô khoản đã ghi); số dư đọc cùng
// danh sách; lượt tải cũ về muộn không đè lượt mới; sửa riêng hạn trả của khoản cũ chưa có bằng chứng (chỉ gửi ô đã đổi).
// Máy chủ giả so nội dung khi trùng mã lần ghi như hàm SQL thật. Chạy một số ca: ONLY=ten_ca,ten_ca. Chạy trên bản app.js khác
// (ví dụ bản cũ): HH86_APP_JS=/đường/dẫn/app.js.
// Máy chủ Supabase là máy chủ giả trong bộ thử. Mọi tên, số tiền là dữ liệu giả.
// Chạy: node scripts/thu_trinh_duyet_no_dau_ky.cjs   (dùng Playwright và Chromium có sẵn trong máy làm việc)
const { chromium } = require("playwright");
const NTG = require("./nghi_trung_gia.cjs");
const NT_ROWS = req => (global.NT_HOOK ? global.NT_HOOK(req) : NTG.rowsFor(req));
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

// HH86_APP: thư mục app khác (để chạy bài thử mới trên mã cũ).
const APP = process.env.HH86_APP || path.join(__dirname, "..", "app");
const PORT = 8812;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  // HH86_APP_JS: chạy bài thử trên một bản app.js khác (ví dụ bản cũ) để thấy bài thử trượt trên mã cũ.
  if (p === "/js/app.js" && process.env.HH86_APP_JS) { r.setHeader("content-type", "text/javascript"); r.end(fs.readFileSync(process.env.HH86_APP_JS)); return; }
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
const cust = (id, code, name) => ({ id, code, name, group_code: "HST", owner_id: U, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
const T = {
  settings: { default_surcharge_bp: 450, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  customers: [cust("c1", "KH-0001", "Khách Mẫu Một"), cust("c2", "KH-0002", "Khách Mẫu Hai")],
};
const BAD = /\[object [A-Za-z]+\]|\bundefined\b|\bnull\b|\bNaN\b|\b(?:od|pend|dup|error|common)\.[A-Za-z_.]+/;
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

// Mở app với máy chủ giả có lưu. opts.rows / opts.paid: dữ liệu ban đầu. Trả trang và các nút điều khiển máy chủ giả.
async function boot(browser, role, opts) {
  opts = opts || {};
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], rpc = [], patches = [];
  pg.on("pageerror", e => errs.push(e.message));
  pg.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  // Máy chủ giả có lưu: các khoản nợ đầu kỳ. Khoản r0 đã có tiền trừ vào (100.000).
  const rows = opts.rows || [{ id: "r0", customer_id: "c2", source_kind: "opening", goods_amount: 300000, arisen_on: addDays(today, -40), due_on: addDays(today, -33), note: null,
    evidence_source: "zalo", evidence_note: "Tin nhắn ngày 02 (giả)", voided_at: null, void_reason: null, req_id: "q0", created_at: new Date(now - 864e5).toISOString(), created_by: U }];
  const paid = opts.paid || { r0: 100000 };
  // dropAdd / dropVoid: máy chủ ĐÃ ghi nhưng phản hồi mất (502). addDelay: chờ trước khi trả lời hàm ghi.
  // listDelayOnce: lần tải danh sách nợ đầu kỳ kế tiếp trả chậm (dữ liệu chụp lúc hỏi, như máy chủ thật).
  // addErr: lần gọi hàm ghi kế tiếp bị máy chủ hủy giữa chừng, không ghi gì (ví dụ 57014 hết giờ, HTTP 500).
  // voidLate: lệnh bỏ trả 504 ngay, máy chủ bỏ xong SAU đó voidLate ms (giao dịch còn chạy khi mất phản hồi).
  // voidDelay: lệnh bỏ giữ giao dịch voidDelay ms rồi mới kiểm và bỏ (như giao dịch chậm), trả lời sau đó.
  // balErr: mọi lần đọc số dư (receivable_balances) lỗi (máy chủ trả 500), tới khi tắt.
  const ctl = { dropAdd: false, dropVoid: false, voidErr: null, addDelay: 0, listDelayOnce: 0, addErr: null, voidLate: 0, voidDelay: 0, balErr: false };
  const gets = [], posts = [];
  const balances = () => rows.map(r => ({ id: r.id, order_id: null, customer_id: r.customer_id, source_kind: "opening", arisen_on: r.arisen_on, due_on: r.due_on,
    goods_due: r.voided_at ? 0 : r.goods_amount, surcharge_due: 0, goods_paid: paid[r.id] || 0, surcharge_paid: 0,
    total_outstanding: r.voided_at ? 0 : r.goods_amount - (paid[r.id] || 0), voided_at: r.voided_at }));
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: NT_ROWS(req) });
      const fn = u.pathname.split("/").pop(), a = JSON.parse(req.postData() || "{}");
      if (fn === "hh86_ghi_no_dau_ky") {
        rpc.push({ fn, a });
        if (role !== "owner") return rt.fulfill({ status: 403, json: { code: "42501", message: "new row violates row-level security policy" } });
        if (ctl.addDelay) await new Promise(r => setTimeout(r, ctl.addDelay));
        if (ctl.addErr) { const e = ctl.addErr; ctl.addErr = null; return rt.fulfill({ status: e.status, json: e.json }); }
        // Trùng mã lần ghi: so nội dung như hàm SQL thật (khách, số tiền, ngày, hạn, nguồn, ghi chú đã bỏ khoảng trắng).
        const old = rows.find(r => r.req_id === a.p_req);
        const tx = v => (v === null || v === undefined || String(v).trim() === "") ? null : String(v).trim();
        if (old) {
          const same = old.customer_id === a.p_customer && old.goods_amount === a.p_amount && old.arisen_on === a.p_arisen_on && old.due_on === a.p_due_on
            && old.evidence_source === a.p_source && tx(old.evidence_note) === tx(a.p_evidence) && tx(old.note) === tx(a.p_note);
          if (!same) return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_REQUEST_CONFLICT" } });
          return rt.fulfill({ json: { id: old.id, repeat: true } });
        }
        const id = "r" + rows.length;
        rows.push({ id, customer_id: a.p_customer, source_kind: "opening", goods_amount: a.p_amount, arisen_on: a.p_arisen_on, due_on: a.p_due_on, note: a.p_note,
          evidence_source: a.p_source, evidence_note: a.p_evidence, voided_at: null, void_reason: null, req_id: a.p_req, created_at: new Date().toISOString(), created_by: U });
        if (ctl.dropAdd) { ctl.dropAdd = false; return rt.fulfill({ status: 502, headers: { "content-type": "text/html" }, body: "<html>502 Bad Gateway</html>" }); }
        return rt.fulfill({ json: { id, repeat: false } });
      }
      if (fn === "hh86_bo_no_dau_ky") {
        rpc.push({ fn, a });
        if (ctl.voidDelay) { const w = ctl.voidDelay; ctl.voidDelay = 0; await new Promise(r => setTimeout(r, w)); }
        if (ctl.voidErr) return rt.fulfill({ status: 400, json: { code: "P0001", message: ctl.voidErr } });
        // Như hàm SQL thật: không có khoản; đã bỏ (cùng lý do: "đã bỏ"; khác lý do: HH86_REQUEST_CONFLICT); đã có tiền trừ vào: HH86_OPENING_HAS_PAYMENT.
        const err = m => rt.fulfill({ status: 400, json: { code: "P0001", message: m } });
        const r = rows.find(x => x.id === a.p_id), why = String(a.p_reason || "").trim();
        if (!r) return err("HH86_OPENING_NOT_FOUND");
        if (r.voided_at) return r.void_reason === why ? rt.fulfill({ json: { status: "voided", repeat: true } }) : err("HH86_REQUEST_CONFLICT");
        if (!why) return err("HH86_OPENING_VOID_REASON");
        if ((paid[r.id] || 0) > 0) return err("HH86_OPENING_HAS_PAYMENT");
        if (ctl.voidLate) {
          const w = ctl.voidLate; ctl.voidLate = 0;
          // Codex e033447..079417e mục 3: như SQL thật, giao dịch chậm khóa dòng rồi KIỂM LẠI lúc chạy tới: khoản đã bị lệnh khác bỏ
          // (lý do khác) hoặc đã có tiền trừ vào thì không ghi gì, không đè lý do của lệnh đã thành công.
          setTimeout(() => { if (r.voided_at || (paid[r.id] || 0) > 0) return; r.voided_at = new Date().toISOString(); r.void_reason = why; }, w);
          return rt.fulfill({ status: 504, headers: { "content-type": "text/html" }, body: "<html>504 Gateway Timeout</html>" });
        }
        r.voided_at = new Date().toISOString(); r.void_reason = why;
        if (ctl.dropVoid) { ctl.dropVoid = false; return rt.fulfill({ status: 502, headers: { "content-type": "text/html" }, body: "<html>502 Bad Gateway</html>" }); }
        return rt.fulfill({ json: { status: "voided", repeat: false } });
      }
      if (fn === "hh86_lan_chot_thang" || fn === "hh86_gia_von_hang_hoan") return rt.fulfill({ json: [] });
      if (fn === "hh86_hang_hoan_tu") return rt.fulfill({ json: new Date(now - 30 * 864e5).toISOString() });
      return rt.fulfill({ json: null });
    }
    const tbl = u.pathname.split("/").pop();
    const single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (tbl === "receivables" && req.method() === "PATCH") {
      const b = JSON.parse(req.postData() || "{}"), id = (u.searchParams.get("id") || "").replace(/^eq\./, "");
      patches.push({ id, b });
      const r = rows.find(x => x.id === id); Object.assign(r, b);
      return rt.fulfill({ json: single ? { id, due_on: r.due_on, evidence_source: r.evidence_source, evidence_note: r.evidence_note } : [r] });
    }
    if (req.method() === "GET") gets.push({ tbl, q: u.search, at: Date.now() });
    if (req.method() !== "GET") { posts.push({ tbl, b: req.postData() }); return rt.fulfill({ json: single ? { id: "new" } : [{ id: "new" }] }); }
    const prof = { id: U, full_name: "Người thử", role, is_active: true };
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (tbl === "receivables") {
      if (role !== "owner") return rt.fulfill({ json: [] });
      const k = (u.searchParams.get("source_kind") || "").replace(/^eq\./, ""), rq = (u.searchParams.get("req_id") || "").replace(/^eq\./, "");
      if (rq) return rt.fulfill({ json: rows.filter(r => r.req_id === rq).map(r => Object.assign({}, r)) });
      if (k !== "opening") return rt.fulfill({ json: [] });
      const snap = rows.slice().reverse().map(r => Object.assign({}, r));   // dữ liệu chụp lúc hỏi
      if (ctl.listDelayOnce) { const w = ctl.listDelayOnce; ctl.listDelayOnce = 0; await new Promise(r => setTimeout(r, w)); }
      return rt.fulfill({ json: snap });
    }
    if (tbl === "receivable_balances" && ctl.balErr) return rt.fulfill({ status: 500, json: { code: "XX000", message: "internal error (giả)" } });
    if (tbl === "receivable_balances") return rt.fulfill({ json: role === "marketing" ? [] : balances() });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  const found = [];
  const look = async label => { await pg.waitForTimeout(150); found.push(...await scan(pg, `[${role}] ${label}`)); };
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden]), #load-error:not([hidden]), #screen-login:not([hidden])", { timeout: 15000 });
  const le = await pg.$("#load-error:not([hidden])");
  if (le) throw new Error("app báo lỗi khi mở: " + await le.textContent() + " " + errs.join(" | "));
  const R = `[${role}]`;
  const txt = sel => pg.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
  const body = () => txt("#opening-body");
  const settle = async () => { await pg.waitForTimeout(250); await pg.waitForFunction(() => !/Đang tải|Đang lưu/.test(document.getElementById("opening-body").textContent)); };
  const openScreen = async () => { await pg.click('[data-screen="report"]'); await pg.waitForSelector('#report-tools [data-go="opening"]'); await pg.click('#report-tools [data-go="opening"]'); await pg.waitForSelector("#screen-opening:not([hidden])"); await settle(); };
  const fill = async (cid, amount, arisen, due, src, ev, note) => {
    await pg.selectOption("#od-cid", cid); await pg.fill("#od-amount", String(amount)); await pg.fill("#od-arisen", arisen); await pg.fill("#od-due", due);
    await pg.selectOption("#od-src", src); await pg.fill("#od-ev", ev); await pg.fill("#od-note", note || "");
  };
  return { pg, rows, paid, ctl, rpc, patches, gets, posts, errs, found, look, R, txt, body, settle, openScreen, fill };
}

async function run(browser, role) {
  const { pg, rows, ctl, rpc, patches, errs, found, look, R, txt, body, settle } = await boot(browser, role);

  await pg.click('[data-screen="report"]'); await pg.waitForSelector("#report-body");
  const btn = await pg.$('#report-tools [data-go="opening"]');
  if (role !== "owner") {
    ok(`${R} không có nút Nợ đầu kỳ`, !btn);
    ok(`${R} màn Nợ đầu kỳ ẩn, không gọi hàm ghi`, await pg.$eval("#screen-opening", e => e.hidden) && !rpc.length);
    // Mở thẳng màn (như bấm một nút cũ còn sót) cũng không vào được.
    await pg.evaluate(() => { const b = document.createElement("button"); b.dataset.go = "opening"; document.body.appendChild(b); b.click(); b.remove(); });
    await pg.waitForTimeout(200);
    ok(`${R} bấm thẳng vào màn cũng bị đưa về Hôm nay`, await pg.$eval("#screen-opening", e => e.hidden) && !(await pg.$eval("#screen-today", e => e.hidden)));
    ok(`${R} không lỗi trên trang`, !errs.length, errs);
    return pg.close();
  }
  ok(`${R} có nút "Nợ đầu kỳ"`, !!btn && (await btn.textContent()).trim() === "Nợ đầu kỳ");
  await btn.click(); await pg.waitForSelector("#screen-opening:not([hidden])"); await settle(); await look("mở màn");
  ok(`${R} tiêu đề, tab Báo cáo vẫn sáng`, (await txt("#opening-title")) === "Nợ đầu kỳ" && await pg.$eval('[data-screen="report"]', e => e.classList.contains("active")));
  ok(`${R} danh sách có khoản cũ: số tiền, nguồn Zalo, còn nợ từ máy chủ`, /300\.000/.test(await body()) && /Nguồn: Zalo · Tin nhắn ngày 02/.test(await body()) && /Còn nợ: 200\.000/.test(await body()), await body());
  ok(`${R} khoản đã có tiền trừ vào: không có nút bỏ, có lời báo`, !(await pg.$('[data-od-void="r0"]')) && !!(await pg.$('[data-od-row="r0"] [data-od-paid]')));

  // Thiếu thông tin thì không gửi.
  const add = async () => { await pg.click("[data-od-add]"); await settle(); };
  await add();
  ok(`${R} chưa chọn khách: báo "Chọn khách", không gửi`, /Chọn khách\./.test(await txt("[data-od-error]")) && !rpc.length, await txt("[data-od-error]"));
  await pg.selectOption("#od-cid", "c1");
  await pg.fill("#od-amount", "12.5"); await add();
  ok(`${R} số tiền không nguyên: báo, không gửi`, /số nguyên đồng/.test(await txt("[data-od-error]")) && !rpc.length);
  await pg.fill("#od-amount", "500000");
  await pg.fill("#od-arisen", addDays(today, 1)); await add();
  ok(`${R} ngày phát sinh sau hôm nay: báo, không gửi`, /không sau hôm nay/.test(await txt("[data-od-error]")) && !rpc.length);
  await pg.fill("#od-arisen", addDays(today, -20));
  await pg.fill("#od-due", addDays(today, -21)); await add();
  ok(`${R} hạn trả trước ngày phát sinh: báo, không gửi`, /không trước ngày phát sinh/.test(await txt("[data-od-error]")) && !rpc.length);
  await pg.fill("#od-due", addDays(today, -13)); await add();
  ok(`${R} trống nguồn bằng chứng: không cho lưu`, /Chọn nguồn bằng chứng/.test(await txt("[data-od-error]")) && !rpc.length);
  await pg.selectOption("#od-src", "bank");
  await pg.fill("#od-ev", "   "); await add();
  ok(`${R} trống ghi chú bằng chứng: không cho lưu`, /Ghi chú bằng chứng/.test(await txt("[data-od-error]")) && !rpc.length);
  ok(`${R} nguồn có đúng 3 loại`, (await pg.$$eval("#od-src option", os => os.map(o => o.textContent).join("|"))) === "Chọn nguồn|Sao kê|Zalo|Phiếu giao");
  await look("báo thiếu");

  // Lưu, nhưng mất phản hồi (máy chủ đã ghi): ô khóa, gửi lại đúng mã cũ, không tạo khoản thứ hai.
  await pg.fill("#od-ev", "Sao kê ngày 01 (giả)"); await pg.fill("#od-note", "Nợ cũ (giả)");
  ctl.dropAdd = true; await add();
  await pg.waitForSelector('#od-add [data-pend-bar="od"]');
  const first = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} gửi 1 lần, đúng nội dung (số nguyên đồng, nguồn, ghi chú đã bỏ khoảng trắng)`, first.length === 1 && first[0].a.p_amount === 500000 && first[0].a.p_customer === "c1"
    && first[0].a.p_source === "bank" && first[0].a.p_evidence === "Sao kê ngày 01 (giả)" && first[0].a.p_note === "Nợ cũ (giả)" && /^[0-9a-f-]{36}$/.test(first[0].a.p_req), first);
  ok(`${R} chưa rõ: ô khóa, báo chưa rõ`, await pg.$eval("#od-amount", e => e.disabled) && await pg.$eval("#od-ev", e => e.disabled) && /Chưa rõ khoản nợ đầu kỳ 500\.000/.test(await txt("[data-od-error]")), await txt("[data-od-error]"));
  await pg.waitForTimeout(400);
  ok(`${R} thanh khóa hiện khoản gần nhất của khách (đã tải lại)`, /Nợ đầu kỳ/.test(await txt('[data-pend-bar="od"]')), await txt('[data-pend-bar="od"]'));
  await look("chưa rõ");
  await pg.click('[data-pend-resend="od"]'); await settle();
  const all = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} gửi lại y nguyên: cùng mã lần ghi, cùng nội dung`, all.length === 2 && JSON.stringify(all[0].a) === JSON.stringify(all[1].a));
  ok(`${R} máy chủ chỉ có 1 khoản mới (không tạo khoản thứ hai)`, rows.filter(r => r.customer_id === "c1").length === 1);
  ok(`${R} báo đã lưu ở lần bấm trước, ô mở lại và trống`, /đã được lưu ở lần bấm trước/.test(await txt("[data-od-notice]")) && !(await pg.$eval("#od-amount", e => e.disabled)) && (await pg.$eval("#od-amount", e => e.value)) === "", await txt("[data-od-notice]"));
  ok(`${R} khoản mới hiện trong danh sách với còn nợ 500.000`, /Còn nợ: 500\.000/.test(await txt('[data-od-row="r1"]')), await txt('[data-od-row="r1"]'));

  // Lưu thường lần nữa: mã lần ghi mới.
  await pg.selectOption("#od-cid", "c2"); await pg.fill("#od-amount", "80000"); await pg.fill("#od-arisen", addDays(today, -30)); await pg.fill("#od-due", addDays(today, -23));
  await pg.selectOption("#od-src", "delivery_note"); await pg.fill("#od-ev", "Phiếu giao số 7 (giả)"); await add();
  const a3 = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} lần lưu sau dùng mã lần ghi mới, ghi chú trống gửi null`, a3.length === 3 && a3[2].a.p_req !== a3[0].a.p_req && a3[2].a.p_note === null);
  ok(`${R} báo đã lưu`, /Đã lưu khoản nợ đầu kỳ 80\.000 đ của Khách Mẫu Hai/.test(await txt("[data-od-notice]")), await txt("[data-od-notice]"));

  // Sửa hạn trả, nguồn, ghi chú (không gửi số tiền).
  await pg.click('[data-od-edit="r1"]');
  ok(`${R} ô sửa không có ô số tiền`, !(await pg.$('[data-od-editbox] input[type="number"]')));
  await pg.fill("#od-e-ev", ""); await pg.click('[data-od-esave="r1"]'); await settle();
  ok(`${R} sửa mà xóa trống ghi chú bằng chứng: báo, không gửi`, /Ghi chú bằng chứng/.test(await txt("[data-od-error]")) && !patches.length);
  await pg.fill("#od-e-due", addDays(today, 5)); await pg.selectOption("#od-e-src", "zalo"); await pg.fill("#od-e-ev", "Tin nhắn ngày 09 (giả)");
  await pg.click('[data-od-esave="r1"]'); await settle();
  ok(`${R} sửa chỉ gửi các ô đã đổi (hạn trả, nguồn + ghi chú bằng chứng), không có số tiền`, patches.length === 1 && patches[0].id === "r1"
    && JSON.stringify(Object.keys(patches[0].b).sort()) === JSON.stringify(["due_on", "evidence_note", "evidence_source"]), patches);
  ok(`${R} danh sách hiện nguồn mới`, /Nguồn: Zalo · Tin nhắn ngày 09/.test(await txt('[data-od-row="r1"]')) && /Đã lưu sửa/.test(await txt("[data-od-notice]")));

  // Bỏ khoản: bắt buộc lý do; lỗi máy chủ dịch tiếng Việt; bỏ được thì khoản vẫn còn, ghi đã bỏ.
  await pg.click('[data-od-void="r2"]');
  await pg.click('[data-od-vsave="r2"]'); await settle();
  ok(`${R} bỏ mà không có lý do: báo, không gửi`, /Ghi lý do bỏ khoản/.test(await txt("[data-od-error]")) && !rpc.some(x => x.fn === "hh86_bo_no_dau_ky"));
  await pg.fill("#od-v-reason", "Nhập nhầm số (giả)");
  ctl.voidErr = "HH86_OPENING_HAS_PAYMENT";
  await pg.click('[data-od-vsave="r2"]'); await settle();
  ok(`${R} máy chủ từ chối: lời báo tiếng Việt`, /Đã có tiền trừ vào khoản này nên không bỏ được/.test(await txt("[data-od-error]")), await txt("[data-od-error]"));
  ctl.voidErr = null;
  await pg.fill("#od-v-reason", "Nhập nhầm số (giả)");
  await pg.click('[data-od-vsave="r2"]'); await settle();
  const v = rpc.filter(x => x.fn === "hh86_bo_no_dau_ky");
  ok(`${R} gửi đúng khoản và lý do`, v.length === 2 && v[1].a.p_id === "r2" && v[1].a.p_reason === "Nhập nhầm số (giả)", v);
  ok(`${R} khoản vẫn còn, ghi đã bỏ và lý do, không còn nút sửa/bỏ`, /Đã bỏ lúc .*Lý do: Nhập nhầm số \(giả\)/.test(await txt('[data-od-row="r2"]'))
    && !(await pg.$('[data-od-edit="r2"]')) && !(await pg.$('[data-od-void="r2"]')), await txt('[data-od-row="r2"]'));
  ok(`${R} danh sách vẫn đủ 3 khoản`, (await pg.$$("[data-od-row]")).length === 3);
  await look("sau khi bỏ");

  // Rời màn rồi vào lại: ô thêm trống, không còn lời báo cũ.
  await pg.click("#opening-back"); await pg.waitForSelector("#screen-report:not([hidden])");
  await pg.click('#report-tools [data-go="opening"]'); await settle();
  ok(`${R} vào lại: ô thêm trống, không còn lời báo cũ`, (await pg.$eval("#od-cid", e => e.value)) === "" && !(await pg.$("[data-od-notice]")) && !(await pg.$("[data-od-error]")));
  ok(`${R} không có chữ lỗi lập trình trên màn`, !found.length, found);
  ok(`${R} không lỗi trên trang`, !errs.length, errs);
  await pg.close();
}

// ---------- Các ca riêng (Codex soát 5f69f6f..0905f78) ----------
const r5 = (id, cid, amount, extra) => Object.assign({ id, customer_id: cid, source_kind: "opening", goods_amount: amount, arisen_on: addDays(today, -40), due_on: addDays(today, -33),
  note: null, evidence_source: "bank", evidence_note: "Sao kê ngày 03 (giả)", voided_at: null, void_reason: null, req_id: "q" + id, created_at: new Date(now - 2 * 864e5).toISOString(), created_by: U }, extra || {});
const CASES = {};

// Mục 1: bỏ khoản mà mất phản hồi (máy chủ đã bỏ): tải lại toàn bộ công nợ, không chỉ danh sách nợ đầu kỳ.
CASES.mat_phan_hoi_khi_bo = async browser => {
  const R = "[mất phản hồi khi bỏ khoản]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000)], paid: {} });
  const { pg, ctl, gets, txt, settle } = b;
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  const before = gets.filter(g => g.tbl === "customers").length;
  ctl.dropVoid = true;
  await pg.click('[data-od-vsave="r5"]'); await settle(); await pg.waitForTimeout(600);
  // Codex 0905f78..13d6053 mục 5: lượt tải sau lệnh chưa rõ thấy khoản đã bỏ thì báo rõ "đã có hiệu lực" (không còn "chưa rõ").
  ok(`${R} báo chưa rõ, hoặc (đã tải lại thấy đã bỏ) báo lệnh bỏ đã có hiệu lực`, /Chưa rõ máy chủ đã bỏ khoản này/.test(await txt("[data-od-error]") || "")
    || (/lệnh bỏ trước đã có hiệu lực/.test(await txt("[data-od-notice]") || "") && !(await pg.$("[data-od-error]"))), [await txt("[data-od-error]"), await txt("[data-od-notice]")]);
  ok(`${R} đã tải lại toàn bộ công nợ (đọc lại khách, số dư)`, gets.filter(g => g.tbl === "customers").length > before, gets.slice(-8));
  ok(`${R} danh sách hiện khoản đã bỏ`, /Đã bỏ lúc/.test(await txt('[data-od-row="r5"]') || ""));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Mục 2, 5: đang lưu thì rời màn rồi quay lại: lần ghi vẫn giữ (mã, nội dung), ô khóa; mất phản hồi thì gửi lại đúng mã cũ;
// không kẹt nút Lưu.
const reopen = async b => {
  await b.pg.click("#opening-back"); await b.pg.waitForSelector("#screen-report:not([hidden])");
  await b.pg.click('#report-tools [data-go="opening"]'); await b.pg.waitForSelector("#screen-opening:not([hidden])");
};
const enter = async b => { await b.pg.click('#report-tools [data-go="opening"]'); await b.pg.waitForSelector("#screen-opening:not([hidden])"); };
const leave = async b => { await b.pg.click("#opening-back"); await b.pg.waitForSelector("#screen-report:not([hidden])"); };
CASES.roi_man_khi_dang_luu = async browser => {
  const R = "[rời màn khi đang lưu]";
  const b = await boot(browser, "owner", { rows: [], paid: {} });
  const { pg, ctl, rpc, rows, txt, settle } = b;
  await b.openScreen();
  await b.fill("c1", 500000, addDays(today, -20), addDays(today, -13), "bank", "Sao kê ngày 01 (giả)", "");
  ctl.addDelay = 1500; ctl.dropAdd = true;
  await pg.click("[data-od-add]"); await pg.waitForTimeout(200);
  await reopen(b); await pg.waitForTimeout(150);
  ok(`${R} quay lại khi đang gửi: ô khóa, giữ đúng nội dung`, !!(await pg.$('#od-add [data-pend-bar="od"]')) && (await pg.$eval("#od-amount", e => e.value)) === "500000"
    && await pg.$eval("#od-amount", e => e.disabled) && (await pg.$eval("#od-cid", e => e.value)) === "c1");
  await pg.waitForSelector("[data-od-error]", { timeout: 5000 }).catch(() => null);
  ok(`${R} mất phản hồi: báo chưa rõ, ô vẫn khóa`, /Chưa rõ khoản nợ đầu kỳ 500\.000/.test(await txt("[data-od-error]") || "") && await pg.$eval("#od-amount", e => e.disabled), await txt("[data-od-error]"));
  await leave(b); await pg.waitForTimeout(300); await enter(b); await settle();
  ok(`${R} rời màn lần nữa rồi vào: ô vẫn khóa, còn nút gửi lại`, !!(await pg.$('[data-pend-resend="od"]')) && (await pg.$eval("#od-amount", e => e.value)) === "500000");
  ctl.addDelay = 0;
  await pg.click('[data-pend-resend="od"]'); await settle();
  const g = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} gửi lại đúng mã cũ, y nguyên nội dung`, g.length === 2 && JSON.stringify(g[0].a) === JSON.stringify(g[1].a), g);
  ok(`${R} máy chủ chỉ có 1 khoản`, rows.filter(r => r.customer_id === "c1").length === 1);
  ok(`${R} báo đã lưu ở lần bấm trước; nút Lưu không kẹt, ô trống mở`, /đã được lưu ở lần bấm trước/.test(await txt("[data-od-notice]") || "")
    && !(await pg.$eval("[data-od-add]", e => e.disabled)) && !(await pg.$eval("#od-amount", e => e.disabled)) && (await pg.$eval("#od-amount", e => e.value)) === "");
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};
CASES.roi_man_den_khi_xong = async browser => {
  const R = "[rời màn đến khi lưu xong]";
  const b = await boot(browser, "owner", { rows: [], paid: {} });
  const { pg, ctl, rpc, rows, txt, settle } = b;
  await b.openScreen();
  await b.fill("c2", 70000, addDays(today, -20), addDays(today, -13), "zalo", "Tin nhắn ngày 04 (giả)", "");
  ctl.addDelay = 800;
  await pg.click("[data-od-add]"); await pg.waitForTimeout(100);
  await leave(b); await pg.waitForTimeout(1500); await enter(b); await settle();
  ok(`${R} quay lại: thấy lời báo đã lưu`, /Đã lưu khoản nợ đầu kỳ 70\.000/.test(await txt("[data-od-notice]") || ""), await txt("[data-od-notice]"));
  ok(`${R} nút Lưu không kẹt, ô trống mở`, !(await pg.$eval("[data-od-add]", e => e.disabled)) && !(await pg.$eval("#od-amount", e => e.disabled))
    && (await pg.$eval("#od-amount", e => e.value)) === "" && !(await pg.$('[data-pend-bar="od"]')));
  ok(`${R} 1 lần gửi, 1 khoản`, rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky").length === 1 && rows.length === 1);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Mục 3: lần bấm trước đã ghi, rồi khoản bị sửa; gửi lại cùng mã thì máy chủ trả HH86_REQUEST_CONFLICT: không cấp mã mới,
// tô khoản đã ghi theo mã đó, báo "đã được ghi và đã sửa"; bấm lưu lại vẫn cùng mã, không tạo khoản thứ hai.
CASES.trung_ma_khac_noi_dung = async browser => {
  const R = "[trùng mã, nội dung khác]";
  const b = await boot(browser, "owner", { rows: [], paid: {} });
  const { pg, ctl, rpc, rows, txt, settle } = b;
  await b.openScreen();
  await b.fill("c1", 500000, addDays(today, -20), addDays(today, -13), "bank", "Sao kê ngày 01 (giả)", "");
  ctl.dropAdd = true;
  await pg.click("[data-od-add]"); await pg.waitForSelector('[data-pend-resend="od"]'); await settle();
  rows[0].due_on = addDays(today, 3);   // khoản đã được sửa hạn trả (ví dụ ở thiết bị khác)
  await pg.click('[data-pend-resend="od"]'); await settle(); await pg.waitForTimeout(300);
  ok(`${R} báo đã được ghi và đã sửa`, /đã được ghi ở lần bấm trước và đã sửa/.test(await txt("[data-od-notice]") || ""), [await txt("[data-od-notice]"), await txt("[data-od-error]")]);
  ok(`${R} tô đúng khoản đã ghi theo mã đó`, (await pg.$$eval("[data-od-hl]", es => es.map(e => e.dataset.odRow))).join() === rows[0].id);
  ok(`${R} máy chủ chỉ có 1 khoản`, rows.length === 1);
  // Codex 0905f78..13d6053 mục 3: sau CONFLICT ô thêm khóa: không gửi lại được, không cấp mã mới.
  ok(`${R} ô thêm và nút Lưu khóa, có nút "Nhập khoản khác"`, await pg.$eval("[data-od-add]", e => e.disabled) && await pg.$eval("#od-amount", e => e.disabled)
    && await pg.$eval("#od-cid", e => e.disabled) && !!(await pg.$("[data-od-fresh]")));
  await pg.evaluate(() => document.querySelector("[data-od-add]").click()); await pg.waitForTimeout(300);
  const g = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} bấm lưu (nút khóa): không gửi thêm`, g.length === 2 && g[1].a.p_req === g[0].a.p_req, g.map(x => x.a.p_req));
  ok(`${R} vẫn chỉ 1 khoản, vẫn báo đã ghi`, rows.length === 1 && /đã được ghi ở lần bấm trước/.test(await txt("[data-od-notice]") || ""));
  await pg.click("[data-od-fresh]"); await settle();
  ok(`${R} "Nhập khoản khác": ô trống, mở lại`, (await pg.$eval("#od-amount", e => e.value)) === "" && !(await pg.$eval("#od-amount", e => e.disabled)) && !(await pg.$eval("[data-od-add]", e => e.disabled)));
  await b.fill("c2", 60000, addDays(today, -10), addDays(today, -3), "zalo", "Tin nhắn ngày 08 (giả)", ""); await pg.click("[data-od-add]"); await settle();
  const g2 = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} khoản khác dùng mã mới, lưu được`, g2.length === 3 && g2[2].a.p_req !== g[0].a.p_req && rows.length === 2 && /Đã lưu khoản nợ đầu kỳ 60\.000/.test(await txt("[data-od-notice]") || ""));
  await b.look("trùng mã");
  ok(`${R} không chữ lỗi lập trình`, !b.found.length, b.found);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Mục 4: tiền trừ vào khoản sau khi app đã tải số liệu: mở màn thì số dư đọc cùng danh sách: không có nút bỏ, còn nợ đúng.
CASES.so_du_moi_khi_mo_man = async browser => {
  const R = "[số dư mới khi mở màn]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000)], paid: {} });
  const { pg, paid, txt } = b;
  paid.r5 = 50000;   // có khoản thu trừ vào r5 sau khi app đã tải (ví dụ người khác vừa ghi)
  await b.openScreen();
  ok(`${R} không có nút bỏ, có lời báo đã có tiền trừ vào`, !(await pg.$('[data-od-void="r5"]')) && !!(await pg.$('[data-od-row="r5"] [data-od-paid]')));
  ok(`${R} còn nợ theo số mới: 250.000`, /Còn nợ: 250\.000/.test(await txt('[data-od-row="r5"]') || ""), await txt('[data-od-row="r5"]'));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Mục 6: lượt tải danh sách cũ về muộn (dữ liệu cũ) không được đè lên lượt tải mới hơn.
CASES.luot_tai_cu_ve_muon = async browser => {
  const R = "[lượt tải cũ về muộn]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000)], paid: {} });
  const { pg, ctl, rows, settle } = b;
  await b.openScreen(); await leave(b);
  ctl.listDelayOnce = 1500;
  await enter(b); await pg.waitForTimeout(150);          // lượt 1: chụp dữ liệu cũ, trả chậm
  rows.push(r5("r9", "c2", 90000, { created_at: new Date().toISOString() }));
  await leave(b); await enter(b); await settle();      // lượt 2: dữ liệu mới, trả ngay
  await pg.waitForTimeout(2000);                         // lượt 1 về sau
  ok(`${R} danh sách giữ dữ liệu mới (có khoản vừa thêm)`, !!(await pg.$('[data-od-row="r9"]')) && (await pg.$$("[data-od-row]")).length === 2);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Mục 8: khoản cũ chưa có bằng chứng: sửa riêng hạn trả (hoặc ghi chú) không bắt nhập nguồn; chỉ gửi ô đã đổi.
// Sửa phần bằng chứng thì vẫn bắt đủ nguồn và ghi chú bằng chứng.
CASES.sua_han_khoan_cu = async browser => {
  const R = "[sửa hạn khoản cũ chưa có bằng chứng]";
  const b = await boot(browser, "owner", { rows: [r5("r7", "c1", 300000, { evidence_source: null, evidence_note: null, note: "Ghi chú cũ (giả)" })], paid: {} });
  const { pg, patches, txt, settle } = b;
  await b.openScreen();
  await pg.click('[data-od-edit="r7"]');
  await pg.fill("#od-e-due", addDays(today, 7)); await pg.click('[data-od-esave="r7"]'); await settle();
  ok(`${R} sửa riêng hạn trả: không báo thiếu nguồn, chỉ gửi hạn trả`, !(await pg.$("[data-od-error]")) && patches.length === 1
    && JSON.stringify(patches[0].b) === JSON.stringify({ due_on: addDays(today, 7) }), [await txt("[data-od-error]"), patches]);
  ok(`${R} báo đã lưu sửa`, /Đã lưu sửa/.test(await txt("[data-od-notice]") || ""));
  await pg.click('[data-od-edit="r7"]');
  await pg.fill("#od-e-note", "Ghi chú mới (giả)"); await pg.click('[data-od-esave="r7"]'); await settle();
  ok(`${R} sửa riêng ghi chú: chỉ gửi ghi chú`, patches.length === 2 && JSON.stringify(patches[1].b) === JSON.stringify({ note: "Ghi chú mới (giả)" }), patches);
  await pg.click('[data-od-edit="r7"]');
  await pg.selectOption("#od-e-src", "zalo"); await pg.click('[data-od-esave="r7"]'); await settle();
  ok(`${R} sửa phần bằng chứng mà thiếu ghi chú bằng chứng: báo, không gửi`, /Ghi chú bằng chứng/.test(await txt("[data-od-error]") || "") && patches.length === 2);
  await pg.fill("#od-e-ev", "Tin nhắn ngày 06 (giả)"); await pg.click('[data-od-esave="r7"]'); await settle();
  ok(`${R} sửa bằng chứng: gửi nguồn và ghi chú bằng chứng cùng nhau`, patches.length === 3
    && JSON.stringify(patches[2].b) === JSON.stringify({ evidence_source: "zalo", evidence_note: "Tin nhắn ngày 06 (giả)" }), patches);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Codex 0905f78..13d6053 mục 1: lần đầu mất phản hồi (502, máy chủ ĐÃ ghi), lần gửi lại bị máy chủ hủy (57014, HTTP 500, không ghi gì).
// Mã đó vẫn chưa rõ: ô vẫn khóa, không cấp mã mới; lần gửi sau vẫn đúng mã cũ, máy chủ trả "đã có", chỉ 1 khoản.
CASES.hai_lan_loi_lien_tiep = async browser => {
  const R = "[hai lần lỗi liên tiếp]";
  const b = await boot(browser, "owner", { rows: [], paid: {} });
  const { pg, ctl, rpc, rows, txt, settle } = b;
  await b.openScreen();
  await b.fill("c1", 500000, addDays(today, -20), addDays(today, -13), "bank", "Sao kê ngày 01 (giả)", "");
  ctl.dropAdd = true;
  await pg.click("[data-od-add]"); await pg.waitForSelector('[data-pend-resend="od"]'); await settle();
  ctl.addErr = { status: 500, json: { code: "57014", message: "canceling statement due to statement timeout" } };
  await pg.click('[data-pend-resend="od"]'); await settle(); await pg.waitForTimeout(300);
  ok(`${R} lần gửi lại bị hủy (57014): ô vẫn khóa, vẫn còn nút gửi lại y nguyên`, !!(await pg.$('[data-pend-resend="od"]')) && await pg.$eval("#od-amount", e => e.disabled),
    [await txt("[data-od-error]"), await txt("[data-od-notice]")]);
  ok(`${R} báo vẫn chưa rõ, không báo "không lưu được"`, /Vẫn chưa rõ|chưa rõ/i.test(await txt("[data-od-error]") || "") && !/Không lưu được/.test(await txt("[data-od-error]") || ""), await txt("[data-od-error]"));
  // Bấm tiếp: nút gửi lại nếu còn, không thì nút Lưu (mã cũ thì máy chủ trả "đã có"; mã mới thì tạo khoản thứ hai).
  const again = (await pg.$('[data-pend-resend="od"]')) ? '[data-pend-resend="od"]' : "[data-od-add]";
  await pg.click(again); await settle(); await pg.waitForTimeout(300);
  const g = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} cả 3 lần gửi cùng một mã lần ghi`, g.length === 3 && g.every(x => x.a.p_req === g[0].a.p_req), g.map(x => x.a.p_req));
  ok(`${R} máy chủ chỉ có 1 khoản`, rows.length === 1, rows.length);
  ok(`${R} báo đã lưu ở lần bấm trước, ô mở lại`, /đã được lưu ở lần bấm trước/.test(await txt("[data-od-notice]") || "") && !(await pg.$('[data-pend-bar="od"]')), await txt("[data-od-notice]"));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Codex 0905f78..13d6053 mục 2: lệnh bỏ trả 504 khi giao dịch còn chạy; máy chủ bỏ xong sau đó. Số dư dùng chung (Cần thu hôm nay,
// tổng nợ, nút "Khách đã trả" trong hồ sơ khách) phải được tải lại, không giữ số cũ.
const kpi = (b, k) => b.txt(`[data-kpi="${k}"]`).then(x => x || "");
CASES.bo_xong_sau_mat_phan_hoi = async browser => {
  const R = "[bỏ khoản xong sau khi mất phản hồi]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000)], paid: {} });
  const { pg, ctl, rows, txt, settle } = b;
  await pg.click('[data-screen="today"]'); await pg.waitForSelector('[data-kpi="debt"]');
  ok(`${R} trước khi bỏ: tổng nợ, cần thu hôm nay có 300.000`, /300\.000/.test(await kpi(b, "debt")) && /300\.000/.test(await kpi(b, "collect")), [await kpi(b, "debt"), await kpi(b, "collect")]);
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  ctl.voidLate = 900;
  await pg.click('[data-od-vsave="r5"]'); await settle();
  ok(`${R} báo chưa rõ`, /Chưa rõ máy chủ đã bỏ khoản này/.test(await txt("[data-od-error]") || ""), await txt("[data-od-error]"));
  await pg.waitForTimeout(1300);
  ok(`${R} máy chủ đã bỏ xong (sau phản hồi)`, !!rows[0].voided_at);
  // Sang màn Hôm nay (không mở lại danh sách): số phải theo máy chủ.
  await pg.click('[data-screen="today"]'); await pg.waitForTimeout(800);
  ok(`${R} Hôm nay: tổng nợ, cần thu hôm nay không còn 300.000`, !/300\.000/.test(await kpi(b, "debt")) && !/300\.000/.test(await kpi(b, "collect")), [await kpi(b, "debt"), await kpi(b, "collect")]);
  await pg.click('[data-screen="customers"]'); await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector("#sheet:not([hidden])"); await pg.waitForTimeout(200);
  ok(`${R} hồ sơ khách: không còn nút "Khách đã trả" (hết nợ)`, !(await pg.$('#sheet:not([hidden]) [data-pay="c1"]')));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};
// Như trên nhưng mở lại danh sách nợ đầu kỳ trước: danh sách thấy đã bỏ thì số dư dùng chung cũng phải theo.
CASES.bo_xong_sau_mat_phan_hoi_mo_lai = async browser => {
  const R = "[bỏ xong sau mất phản hồi, mở lại danh sách]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000)], paid: {} });
  const { pg, ctl, gets, txt, settle } = b;
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  ctl.voidLate = 900;
  await pg.click('[data-od-vsave="r5"]'); await settle(); await pg.waitForTimeout(1300);
  const n0 = gets.filter(g => g.tbl === "customers").length;
  await reopen(b); await settle(); await pg.waitForTimeout(500);
  ok(`${R} danh sách thấy đã bỏ`, /Đã bỏ lúc/.test(await txt('[data-od-row="r5"]') || ""));
  ok(`${R} thấy khác số dư dùng chung: tải lại toàn bộ công nợ (không cần sang màn khác)`, gets.filter(g => g.tbl === "customers").length > n0);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Codex 0905f78..13d6053 mục 3: sau CONFLICT người dùng đổi khách, số tiền rồi bấm lưu: không được gửi; lời báo luôn theo khoản ĐÃ GHI trên máy chủ.
CASES.trung_ma_doi_khach_so_tien = async browser => {
  const R = "[trùng mã rồi đổi khách, số tiền]";
  const b = await boot(browser, "owner", { rows: [], paid: {} });
  const { pg, ctl, rpc, rows, txt, settle } = b;
  await b.openScreen();
  await b.fill("c1", 500000, addDays(today, -20), addDays(today, -13), "bank", "Sao kê ngày 01 (giả)", "");
  ctl.dropAdd = true;
  await pg.click("[data-od-add]"); await pg.waitForSelector('[data-pend-resend="od"]'); await settle();
  rows[0].note = "Đã sửa ở máy khác (giả)";
  await pg.click('[data-pend-resend="od"]'); await settle(); await pg.waitForTimeout(300);
  ok(`${R} báo đúng khoản đã ghi: 500.000 của Khách Mẫu Một`, /500\.000 đ của Khách Mẫu Một đã được ghi/.test(await txt("[data-od-notice]") || ""), await txt("[data-od-notice]"));
  // Cố đổi khách, số tiền (kể cả khi ô khóa: đặt giá trị bằng mã) rồi bấm Lưu.
  await pg.evaluate(() => {
    const c = document.getElementById("od-cid"), a = document.getElementById("od-amount");
    c.value = "c2"; c.dispatchEvent(new Event("change", { bubbles: true }));
    a.value = "999000"; a.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector("[data-od-add]").click();
  });
  await pg.waitForTimeout(600);
  const g = rpc.filter(x => x.fn === "hh86_ghi_no_dau_ky");
  ok(`${R} không gửi nội dung đã đổi`, g.length === 2 && !g.some(x => x.a.p_amount === 999000), g.map(x => [x.a.p_customer, x.a.p_amount]));
  ok(`${R} lời báo vẫn theo khoản trên máy chủ (không phải 999.000 / Khách Mẫu Hai)`, /500\.000 đ của Khách Mẫu Một/.test(await txt("[data-od-notice]") || "")
    && !/999\.000|Khách Mẫu Hai/.test(await txt("[data-od-notice]") || ""), await txt("[data-od-notice]"));
  ok(`${R} máy chủ vẫn 1 khoản`, rows.length === 1);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Codex 0905f78..13d6053 mục 4: sửa trên 2 tab (cùng máy chủ giả). Tab B sửa ghi chú; tab A sửa hạn trả: chỉ gửi hạn trả, không đè
// ghi chú của tab B (kể cả khi danh sách của A đã tải lại sau khi A mở ô sửa). Danh sách đang tải lại thì chưa cho mở ô sửa.
CASES.sua_tren_hai_tab = async browser => {
  const R = "[sửa trên 2 tab]";
  const rows = [r5("r5", "c1", 300000)], paid = {};
  const A = await boot(browser, "owner", { rows, paid }), B = await boot(browser, "owner", { rows, paid });
  await A.openScreen(); await B.openScreen();
  // (1) A mở ô sửa từ danh sách đang hiện (ghi chú trống). B sửa ghi chú. A thêm một khoản khác (danh sách của A tải lại, có ghi chú của B).
  await A.pg.click('[data-od-edit="r5"]');
  await B.pg.click('[data-od-edit="r5"]'); await B.pg.fill("#od-e-note", "Ghi chú tab B (giả)"); await B.pg.click('[data-od-esave="r5"]'); await B.settle();
  ok(`${R} tab B lưu ghi chú`, rows[0].note === "Ghi chú tab B (giả)" && B.patches.length === 1, B.patches);
  await A.fill("c2", 40000, addDays(today, -9), addDays(today, -2), "zalo", "Tin nhắn ngày 10 (giả)", ""); await A.pg.click("[data-od-add]"); await A.settle(); await A.pg.waitForTimeout(300);
  ok(`${R} tab A: ô sửa vẫn mở sau khi danh sách tải lại`, !!(await A.pg.$("[data-od-editbox]")));
  await A.pg.fill("#od-e-due", addDays(today, 9)); await A.pg.click('[data-od-esave="r5"]'); await A.settle();
  ok(`${R} tab A chỉ gửi hạn trả`, A.patches.length === 1 && JSON.stringify(A.patches[0].b) === JSON.stringify({ due_on: addDays(today, 9) }), A.patches);
  ok(`${R} ghi chú của tab B còn nguyên`, rows[0].note === "Ghi chú tab B (giả)", rows[0].note);
  // (2) Danh sách của A đang tải lại (trả chậm): chưa cho mở ô sửa; tải xong mới mở, với số mới.
  await B.pg.click('[data-od-edit="r5"]'); await B.pg.fill("#od-e-note", "Ghi chú tab B lần 2 (giả)"); await B.pg.click('[data-od-esave="r5"]'); await B.settle();
  await leave(A); A.ctl.listDelayOnce = 1200; await enter(A); await A.pg.waitForTimeout(150);
  await A.pg.evaluate(() => { const x = document.querySelector('[data-od-edit="r5"]'); if (x) { x.disabled = false; x.click(); } });
  await A.pg.waitForTimeout(100);
  ok(`${R} đang tải lại: không mở ô sửa`, !(await A.pg.$("[data-od-editbox]")));
  // Tab A có thể đang ở nền (trình duyệt hãm): đưa lên trước rồi chờ tải xong.
  await A.pg.bringToFront(); await A.pg.waitForTimeout(1500);
  await A.pg.waitForSelector('[data-od-edit="r5"]:not([disabled])');
  await A.pg.click('[data-od-edit="r5"]'); await A.pg.waitForSelector("#od-e-note");
  ok(`${R} tải xong: ô sửa có ghi chú mới nhất`, (await A.pg.$eval("#od-e-note", e => e.value)) === "Ghi chú tab B lần 2 (giả)");
  await A.pg.fill("#od-e-due", addDays(today, 11)); await A.pg.click('[data-od-esave="r5"]'); await A.settle();
  ok(`${R} lần sửa sau vẫn chỉ gửi hạn trả, ghi chú tab B lần 2 còn nguyên`, A.patches.length === 2 && JSON.stringify(A.patches[1].b) === JSON.stringify({ due_on: addDays(today, 11) })
    && rows[0].note === "Ghi chú tab B lần 2 (giả)", [A.patches, rows[0].note]);
  ok(`${R} không lỗi trên trang`, !A.errs.length && !B.errs.length, A.errs.concat(B.errs));
  await A.pg.close(); await B.pg.close();
};

// Codex 0905f78..13d6053 mục 5: ô xác nhận bỏ khoản đang mở; trong lúc đó có tiền trừ vào khoản (người khác ghi thu). Lượt tải mới
// cho thấy đã trả: đóng ô, báo lý do, không gửi lệnh bỏ.
CASES.hop_bo_khi_da_tra = async browser => {
  const R = "[ô bỏ khoản khi đã có tiền trả]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000)], paid: {} });
  const { pg, paid, rpc, txt, settle } = b;
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  paid.r5 = 50000;
  await b.fill("c2", 40000, addDays(today, -9), addDays(today, -2), "zalo", "Tin nhắn ngày 10 (giả)", ""); await pg.click("[data-od-add]"); await settle(); await pg.waitForTimeout(300);
  ok(`${R} ô bỏ khoản đã đóng`, !(await pg.$("[data-od-voidbox]")) && !(await pg.$('[data-od-vsave="r5"]')));
  ok(`${R} báo lý do: đã có tiền trừ vào`, /đã có tiền trừ vào khoản này/.test(await txt("[data-od-error]") || ""), await txt("[data-od-error]"));
  ok(`${R} dòng hiện đã có tiền trừ vào, còn nợ 250.000, không có nút bỏ`, !!(await pg.$('[data-od-row="r5"] [data-od-paid]')) && /Còn nợ: 250\.000/.test(await txt('[data-od-row="r5"]') || ""));
  ok(`${R} không gửi lệnh bỏ`, !rpc.some(x => x.fn === "hh86_bo_no_dau_ky"));
  await b.look("ô bỏ đóng");
  ok(`${R} không chữ lỗi lập trình`, !b.found.length, b.found);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Codex e033447..079417e mục 2: lệnh bỏ chưa rõ (504), máy chủ bỏ xong SAU khi app đã đọc lại số dư. Trong lúc chưa thấy có hiệu lực, ô
// "Khách đã trả" của khách đó khóa (không gửi được); thấy bỏ xong thì hồ sơ khách, ô đang mở và bảng chi tiết hiện số mới, ô mở khóa.
const payDlg = async pg => pg.evaluate(() => ({ open: !document.getElementById("pay").hidden, owing: document.getElementById("pay-owing").textContent,
  save: document.getElementById("pay-save").disabled, err: document.getElementById("pay-error").hidden ? "" : document.getElementById("pay-error").textContent }));
const forcePay = async pg => pg.evaluate(() => {
  document.getElementById("pay-amount").value = "100000";
  const m = document.querySelector('#pay-method [data-pm="cash"]'); if (m) m.click();
  document.getElementById("pay").querySelector("form").requestSubmit();
});
const sheetDebt = pg => pg.$eval("#sheet .debt-big", e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => "");
CASES.bo_chua_ro_khoa_o_thu = async browser => {
  const R = "[bỏ chưa rõ: khóa ô Khách đã trả tới khi đối chiếu]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000), r5("r6", "c1", 200000)], paid: {} });
  const { pg, ctl, rows, posts, settle } = b;
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  ctl.voidLate = 2500;
  await pg.click('[data-od-vsave="r5"]'); await settle();
  await pg.click('[data-screen="customers"]'); await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])"); await pg.waitForTimeout(300);
  let d = await payDlg(pg);
  ok(`${R} lệnh bỏ chưa có hiệu lực: ô khóa, báo đang chờ xác nhận`, d.open && d.save === true && /Đang chờ xác nhận lệnh bỏ khoản nợ đầu kỳ/.test(d.err), d);
  await forcePay(pg); await pg.waitForTimeout(400);
  ok(`${R} cố gửi khi ô khóa: không ghi khoản thu`, !posts.some(x => x.tbl === "payments"), posts);
  await pg.waitForTimeout(5000);
  ok(`${R} máy chủ đã bỏ xong`, !!rows[0].voided_at);
  d = await payDlg(pg);
  ok(`${R} thấy bỏ xong: ô đang mở hiện số nợ mới 200.000 và mở khóa`, d.open && /200\.000/.test(d.owing) && d.save === false, d);
  ok(`${R} hồ sơ khách hiện số nợ mới`, /200\.000/.test(await sheetDebt(pg)), await sheetDebt(pg));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};
CASES.bo_chua_ro_bang_chi_tiet = async browser => {
  const R = "[bỏ chưa rõ: bảng chi tiết đang mở cập nhật]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000), r5("r6", "c1", 200000)], paid: {} });
  const { pg, ctl, settle } = b;
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  ctl.voidLate = 2500;
  await pg.click('[data-od-vsave="r5"]'); await settle();
  await pg.click('[data-screen="today"]'); await pg.waitForSelector('[data-kpi="debt"]'); await pg.click('[data-kpi="debt"]'); await pg.waitForSelector("#tdetail:not([hidden])");
  const t0 = await b.txt("#tdetail-body");
  await pg.waitForTimeout(5500);
  const t1 = await b.txt("#tdetail-body");
  ok(`${R} bảng chi tiết Tổng nợ đang mở: trước 500.000, sau khi bỏ xong 200.000`, /500\.000/.test(t0) && /200\.000/.test(t1) && !/500\.000/.test(t1), [t0, t1]);
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};
// Đọc số dư lỗi khi kiểm lại: không im lặng; ô vẫn khóa, báo lỗi, có nút Kiểm lại; kiểm lại được thì mở khóa với số mới.
CASES.bo_chua_ro_kiem_loi = async browser => {
  const R = "[bỏ chưa rõ: kiểm số dư lỗi]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000), r5("r6", "c1", 200000)], paid: {} });
  const { pg, ctl, rows, posts, settle } = b;
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  ctl.voidLate = 600;
  await pg.click('[data-od-vsave="r5"]'); await settle();
  ctl.balErr = true; await pg.waitForTimeout(800);
  await pg.click('[data-screen="customers"]'); await pg.waitForTimeout(500);
  const de = await b.txt("#data-error:not([hidden])");
  ok(`${R} báo không kiểm lại được số dư (không im lặng)`, /Chưa kiểm lại được số dư sau lệnh bỏ khoản nợ đầu kỳ/.test(de || ""), de);
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])"); await pg.waitForTimeout(300);
  let d = await payDlg(pg);
  ok(`${R} ô Khách đã trả vẫn khóa, nói rõ chưa kiểm được`, d.save === true && /Chưa kiểm lại được số dư/.test(d.err), d);
  await forcePay(pg); await pg.waitForTimeout(400);
  ok(`${R} không ghi khoản thu`, !posts.some(x => x.tbl === "payments"), posts);
  ok(`${R} máy chủ đã bỏ xong`, !!rows[0].voided_at);
  ctl.balErr = false;
  await pg.evaluate(() => { const x = document.querySelector("#data-error [data-od-recheck]"); if (x) x.click(); });
  await pg.waitForTimeout(1200);
  d = await payDlg(pg);
  ok(`${R} bấm Kiểm lại: ô hiện số nợ mới 200.000 và mở khóa`, /200\.000/.test(d.owing) && d.save === false, d);
  ok(`${R} hồ sơ khách hiện số nợ mới`, /200\.000/.test(await sheetDebt(pg)), await sheetDebt(pg));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

// Codex e033447..079417e mục 3: lệnh bỏ chậm (504, còn chạy) không được đè lý do của lệnh bỏ khác (tab khác) đã thành công trước.
CASES.bo_cham_khong_de_ly_do = async browser => {
  const R = "[lệnh bỏ chậm không đè lý do]";
  const rows = [r5("r5", "c1", 300000)], paid = {};
  const A = await boot(browser, "owner", { rows, paid }), B = await boot(browser, "owner", { rows, paid });
  await A.openScreen(); await B.openScreen();
  await A.pg.bringToFront();
  await A.pg.click('[data-od-void="r5"]'); await A.pg.fill("#od-v-reason", "Lý do tab A (giả)");
  A.ctl.voidLate = 1500;
  await A.pg.click('[data-od-vsave="r5"]'); await A.settle();
  await B.pg.bringToFront();
  await B.pg.click('[data-od-void="r5"]'); await B.pg.fill("#od-v-reason", "Lý do tab B (giả)");
  await B.pg.click('[data-od-vsave="r5"]'); await B.settle();
  ok(`${R} tab B bỏ xong`, !!rows[0].voided_at && rows[0].void_reason === "Lý do tab B (giả)", rows[0]);
  await B.pg.waitForTimeout(2000);
  ok(`${R} giao dịch chậm của tab A chạy tới: không đè lý do của tab B`, rows[0].void_reason === "Lý do tab B (giả)", rows[0].void_reason);
  ok(`${R} không lỗi trên trang`, !A.errs.length && !B.errs.length, A.errs.concat(B.errs));
  await A.pg.close(); await B.pg.close();
};
// Chuyển màn TRƯỚC khi giao dịch bỏ hoàn tất: mở hồ sơ khách, ô Khách đã trả trong lúc lệnh bỏ còn chạy: ô khóa; bỏ xong thì ô đang mở,
// hồ sơ khách hiện số mới và mở khóa.
CASES.chuyen_man_truoc_khi_bo_xong = async browser => {
  const R = "[chuyển màn trước khi bỏ xong]";
  const b = await boot(browser, "owner", { rows: [r5("r5", "c1", 300000), r5("r6", "c1", 200000)], paid: {} });
  const { pg, ctl, rows, posts } = b;
  await b.openScreen();
  await pg.click('[data-od-void="r5"]'); await pg.fill("#od-v-reason", "Nhập nhầm (giả)");
  ctl.voidDelay = 2000;
  await pg.click('[data-od-vsave="r5"]'); await pg.waitForTimeout(150);
  await pg.click("#opening-back"); await pg.waitForSelector("#screen-report:not([hidden])");
  await pg.click('[data-screen="customers"]'); await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  await pg.click('[data-pay="c1"]'); await pg.waitForSelector("#pay:not([hidden])"); await pg.waitForTimeout(200);
  ok(`${R} lệnh bỏ còn chạy, máy chủ chưa bỏ`, !rows[0].voided_at);
  let d = await payDlg(pg);
  ok(`${R} ô Khách đã trả khóa, báo đang chờ xác nhận`, d.save === true && /Đang chờ xác nhận lệnh bỏ khoản nợ đầu kỳ/.test(d.err), d);
  await forcePay(pg); await pg.waitForTimeout(300);
  ok(`${R} cố gửi: không ghi khoản thu`, !posts.some(x => x.tbl === "payments"), posts);
  await pg.waitForTimeout(3000);
  ok(`${R} máy chủ đã bỏ xong`, !!rows[0].voided_at && rows[0].void_reason === "Nhập nhầm (giả)", rows[0]);
  d = await payDlg(pg);
  ok(`${R} bỏ xong: ô đang mở hiện 200.000 và mở khóa`, d.open && /200\.000/.test(d.owing) && d.save === false, d);
  ok(`${R} hồ sơ khách hiện số nợ mới`, /200\.000/.test(await sheetDebt(pg)), await sheetDebt(pg));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs);
  await pg.close();
};

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
  if (!only) try { for (const role of ["owner", "accountant", "sales", "marketing"]) await run(browser, role); }
  catch (e) { fail++; console.log("LỖI:", e.message); }
  for (const [name, fn] of Object.entries(CASES)) {
    if (only && !only.includes(name)) continue;
    try { await fn(browser); } catch (e) { fail++; console.log(`LỖI (${name}):`, process.env.DBG ? e.message : e.message.split("\n")[0]); }
  }
  await browser.close(); srv.close();
  console.log(`Nợ đầu kỳ (trình duyệt): ${pass} đạt, ${fail} không đạt`);
  process.exit(fail ? 1 : 0);
})();
