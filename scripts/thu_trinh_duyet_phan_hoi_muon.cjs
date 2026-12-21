// Bộ thử trình duyệt "phản hồi muộn của lần ghi trước" (Codex e033447..079417e mục 1, 21/12/2026).
// Ô ghi tiền (khoản thu, cọc, trừ cọc, hoàn tiền) giữ lần ghi chưa rõ theo khóa khách + loại thao tác. Ca: lần ghi A gửi đi, chậm;
// người dùng đóng ô, mở ô mới, ghi B: máy chủ ĐÃ ghi B nhưng phản hồi mất (502), ô B khóa. Sau đó phản hồi muộn của A về: máy chủ hủy
// (57014, HTTP 500, không ghi gì). Phản hồi của A không được mở khóa, cấp mã mới hay xóa trạng thái chờ của ô B; bấm tiếp chỉ gửi lại
// đúng mã của B, máy chủ chỉ có 1 khoản.
// Máy chủ giả, dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_phan_hoi_muon.cjs   (HH86_APP=<thư mục app> để chạy trên mã khác)
const { chromium } = require("playwright");
const NTG = require("./nghi_trung_gia.cjs");
const dem = require("./mock_dem.cjs");
const http = require("http"), fs = require("fs"), path = require("path");

const APP = process.env.HH86_APP || path.join(__dirname, "..", "app");
const PORT = 8813;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  if (p === "/config.js") { r.setHeader("content-type", "text/javascript"); r.end('window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"dummy"};'); return; }
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
  const ext = path.extname(f);
  r.setHeader("content-type", ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".png" ? "image/png" : ext === ".webmanifest" ? "application/manifest+json" : "text/html");
  r.end(fs.readFileSync(f));
});

const U = "11111111-1111-1111-1111-111111111111";
const now = Date.now(), today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const old = new Date(now + 7 * 3600e3 - 3 * 864e5).toISOString().slice(0, 10);
const due = new Date(now + 7 * 3600e3 + 4 * 864e5).toISOString().slice(0, 10);
// Khách nợ 1.000.000 (một đơn đã giao), có một khoản cọc 300.000 đang giữ, có tiền trả trước 150.000.
const T = {
  settings: { default_surcharge_bp: 0, long_ago_factor_pct: 150, hide_days: 7, revenue_alert_bp: 1000, today_limit: 10, return_days: 14, refund_approval_threshold: 1000000, shop_name: "Cửa hàng Mẫu", shop_address: "Địa chỉ giả", shop_phone: "0900000000", shop_tax_code: null, bank_bin: "970436", bank_account_no: "0123456789", bank_account_name: "NGUYEN VAN MAU" },
  customer_groups: [{ code: "HST", name: "Hải sản tươi", default_cycle_days: 7, default_pay_days: 7, is_active: true }],
  products: [{ sku: "SP01", name: "Mực giả", slip_name: null, base_unit: "kg", is_active: true }],
  group_prices: [{ id: 1, group_code: "HST", sku: "SP01", price: 100000, effective_from: "2026-01-01" }],
  customers: [{ id: "c1", code: "KH-0001", name: "Khách Mẫu Một", group_code: "HST", owner_id: U, status: "active", phone: "0900000000", area: null, delivery_place: null, manual_cycle_days: null, pay_days: 7, surcharge_bp: 0 }],
  orders: [{ id: "o1", order_no: 101, customer_id: "c1", status: "delivered", delivery_on: old, delivery_place: null, delivered_at: old + "T03:00:00Z", delivered_by: U, shipping_payer: "unknown", shipping_cost: null, surcharge_bp: 0, goods_total: 1000000, surcharge_total: 0, grand_total: 1000000, discount_total: 0, cancel_requested_at: null, cancel_requested_by: null, cancel_reason: null, cancel_reason_code: null, cancel_kind: null, cancelled_at: null, cancelled_by: null, proposed_surcharge_bp: null, profit_approved_at: null, profit_approved_by: null, created_by: U, created_at: old + "T03:00:00Z", ordered_on: old, delivery_date_reason: null }],
  order_lines: [{ id: "l1", order_id: "o1", sku: "SP01", unit: "kg", qty_ordered: 10, unit_price: 100000, line_amount: 1000000, removed_at: null, price_source: "group", created_at: old + "T03:00:00Z" }],
  receivable_balances: [{ id: "r1", order_id: "o1", customer_id: "c1", source_kind: "order", arisen_on: old, due_on: due, goods_due: 1000000, surcharge_due: 0, total_outstanding: 1000000, goods_paid: 0, surcharge_paid: 0, voided_at: null }],
  payments: [{ id: "pd", customer_id: "c1", order_id: null, paid_on: old, amount: 300000, method: "cash", status: "confirmed", is_deposit: true, created_at: old + "T04:00:00Z", created_by: U },
             { id: "pc", customer_id: "c1", order_id: null, paid_on: old, amount: 150000, method: "cash", status: "confirmed", is_deposit: false, created_at: old + "T05:00:00Z", created_by: U }],
  deposits_held: [{ payment_id: "pd", customer_id: "c1", order_id: null, paid_on: old, amount: 300000, used: 0, pending: 0, held: 300000, refunded: 0, refund_pending: 0 }],
  customer_credits: [{ customer_id: "c1", credit: 150000, refund_pending: 0 }],
};

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };

// Máy chủ giả có lưu các lần ghi (payments, deposit_uses, refunds) theo mã lần ghi. plan[bảng]: cách trả lời các lần ghi kế tiếp.
async function boot(browser) {
  const pg = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errs = [], wrote = { payments: [], deposit_uses: [], refunds: [] }, plan = { payments: [], deposit_uses: [], refunds: [] }, posts = [];
  // Số dư theo các khoản đã ghi (như bảng xem của máy chủ): khoản thu (không phải cọc) và trừ cọc trừ vào nợ; trừ cọc, hoàn từ cọc trừ vào
  // cọc đang giữ; hoàn từ tiền trả trước trừ vào tiền trả trước.
  const sum = (a, f) => a.filter(f).reduce((n, x) => n + Number(x.amount), 0);
  const live = tbl => {
    const paid = Math.min(1000000, sum(wrote.payments, x => !x.is_deposit) + sum(wrote.deposit_uses, () => true));
    if (tbl === "receivable_balances") return [Object.assign({}, T.receivable_balances[0], { goods_paid: paid, total_outstanding: 1000000 - paid })];
    if (tbl === "deposits_held") { const used = sum(wrote.deposit_uses, () => true), rf = sum(wrote.refunds, x => x.kind === "deposit");
      return [Object.assign({}, T.deposits_held[0], { used, refunded: rf, held: 300000 - used - rf })]; }
    if (tbl === "customer_credits") return [Object.assign({}, T.customer_credits[0], { credit: 150000 - sum(wrote.refunds, x => x.kind !== "deposit") })];
    return null;
  };
  pg.on("pageerror", e => errs.push(e.message));
  await pg.route("https://mock.supabase.co/**", async rt0 => { NTG.see(rt0.request()); const rt = dem(rt0);
    const req = rt.request(), u = new URL(req.url());
    if (u.pathname.startsWith("/auth/v1/user")) return rt.fulfill({ json: { id: U, aud: "authenticated", role: "authenticated", email: "nguoithu@vidu.test" } });
    if (u.pathname.startsWith("/auth/")) return rt.fulfill({ json: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      if (u.pathname.endsWith("/hh86_nghi_trung")) return rt.fulfill({ json: [] });
      const fn = u.pathname.split("/").pop();
      if (fn === "hh86_cai_dat_rieng" || fn === "hh86_so_lieu_thang") return rt.fulfill({ json: {} });
      if (fn === "hh86_tien_tuan") return rt.fulfill({ json: [{}] });
      return rt.fulfill({ json: fn === "hh86_hang_hoan_tu" ? null : [] });
    }
    const tbl = u.pathname.split("/").pop(), single = /pgrst\.object/.test(req.headers()["accept"] || "");
    const prof = { id: U, full_name: "Người thử", role: "owner", is_active: true };
    if (req.method() === "POST" && wrote[tbl]) {
      const b = JSON.parse(req.postData() || "{}"), row = Array.isArray(b) ? b[0] : b;
      posts.push({ tbl, row });
      // Trùng mã lần ghi: so nội dung như hàm SQL thật (bỏ cờ dup_ok): giống thì HH86_REQ_ID_DONE, khác thì HH86_REQ_ID_CONFLICT.
      const body = x => JSON.stringify(Object.keys(x).filter(k => !["dup_ok", "id", "status"].includes(k)).sort().map(k => [k, x[k] ?? null]));
      const old = wrote[tbl].find(x => x.req_id === row.req_id);
      if (old) return rt.fulfill({ status: 400, json: { code: "P0001", message: body(old) === body(row) ? "HH86_REQ_ID_DONE" : "HH86_REQ_ID_CONFLICT" } });
      const how = plan[tbl].shift() || "ok";
      // slowDup: máy chủ giữ giao dịch rồi từ chối nghi trùng (HH86_NGHI_TRUNG, kèm khoản cũ), không ghi gì; đến muộn.
      if (how === "slowDup" && !row.dup_ok) { await new Promise(r => setTimeout(r, 1800));
        return rt.fulfill({ status: 400, json: { code: "P0001", message: "HH86_NGHI_TRUNG", details: JSON.stringify({ at: new Date(now - 600e3).toISOString(), amount: row.amount, kind: "payment", status: "confirmed" }) } }); }
      if (how === "slow57014") { await new Promise(r => setTimeout(r, 1800)); return rt.fulfill({ status: 500, json: { code: "57014", message: "canceling statement due to statement timeout" } }); }
      wrote[tbl].push(Object.assign({ id: tbl + wrote[tbl].length, status: "confirmed" }, row));
      if (how === "write502") return rt.fulfill({ status: 502, headers: { "content-type": "text/html" }, body: "<html>502 Bad Gateway</html>" });
      return rt.fulfill({ status: 201, json: single ? { status: "confirmed" } : [{ status: "confirmed" }] });
    }
    if (req.method() !== "GET") return rt.fulfill({ json: single ? {} : [] });
    if (wrote[tbl] && u.searchParams.get("req_id")) {
      const rq = u.searchParams.get("req_id").replace(/^eq\./, ""), x = wrote[tbl].find(r => r.req_id === rq);
      return x ? rt.fulfill({ json: single ? { status: x.status } : [{ status: x.status }] }) : rt.fulfill({ status: 406, json: { code: "PGRST116", message: "no rows" } });
    }
    if (tbl === "profiles") return rt.fulfill({ json: single ? prof : [prof] });
    if (tbl === "settings") return rt.fulfill({ json: single ? T.settings : [T.settings] });
    const lv = live(tbl);
    if (lv) return rt.fulfill({ json: lv });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  });
  await pg.addInitScript(() => {
    const n = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-mock-auth-token", JSON.stringify({ access_token: "x.eyJzdWIiOiIxIn0.x", token_type: "bearer", expires_in: 3600, expires_at: n + 3600, refresh_token: "r", user: { id: "u" } }));
  });
  await pg.goto(`http://localhost:${PORT}/`);
  await pg.waitForSelector("#app-shell:not([hidden])", { timeout: 20000 });
  await pg.click('[data-screen="customers"]');
  await pg.click('li.card[data-id="c1"]'); await pg.waitForSelector('#sheet:not([hidden]) [data-pay="c1"]');
  return { pg, errs, wrote, plan, posts };
}

// Mỗi loại ô: nút mở trong hồ sơ khách, ô, bảng ghi, ô số tiền, số tự điền mong đợi (null: không kiểm số cụ thể), cách điền.
// Codex 079417e..aa5488b mục 4: khoản thu, trừ cọc, hoàn tiền GIỮ NGUYÊN số tự điền khi lưu (không gõ đè); cọc không tự điền thì gõ số.
const KINDS = {
  "khoản thu": { open: '[data-pay="c1"]', dlg: "pay", tbl: "payments", amt: "#pay-amount", auto: "1000000", fill: async pg => { await pg.click('#pay-method [data-pm="cash"]'); } },
  "tiền cọc": { open: '[data-deposit="c1"]', dlg: "pay", tbl: "payments", amt: "#pay-amount", auto: "", fill: async pg => { await pg.fill("#pay-amount", "100000"); await pg.click('#pay-method [data-pm="transfer"]'); } },
  "trừ cọc": { open: '[data-duse="c1"]', dlg: "duse", tbl: "deposit_uses", amt: "#duse-amount", auto: "300000", fill: async () => {} },
  "hoàn tiền": { open: '[data-refund="c1"]', dlg: "refund", tbl: "refunds", amt: "#refund-amount", auto: null, fill: async pg => { await pg.fill("#refund-reason", "Khách xin lại (giả)"); } },
};
// Số nợ hiện trong hồ sơ khách sau khi ghi xong (máy chủ giả cập nhật số dư theo khoản đã ghi).
const DEBT_AFTER = { "khoản thu": /^Không nợ$/, "trừ cọc": /700\.000/ };

async function caseKind(browser, name) {
  const K = KINDS[name], R = `[${name}]`, b = await boot(browser), { pg } = b;
  const openDlg = async () => {
    if (!(await pg.$(`#sheet:not([hidden]) ${K.open}`))) { await pg.click('li.card[data-id="c1"]'); }
    await pg.click(`#sheet:not([hidden]) ${K.open}`); await pg.waitForSelector(`#${K.dlg}:not([hidden])`); await K.fill(pg);
  };
  b.plan[K.tbl].push("slow57014", "write502");
  const autoOf = async () => (await pg.$eval(`#${K.dlg}`, e => e.hidden)) ? null : pg.$eval(K.amt, e => e.value);
  await pg.click(`#sheet:not([hidden]) ${K.open}`); await pg.waitForSelector(`#${K.dlg}:not([hidden])`);
  const a0 = await autoOf();
  ok(`${R} ô tự điền số tiền${K.auto === null ? " (có số)" : " " + JSON.stringify(K.auto)}`, K.auto === null ? Number(a0) > 0 : a0 === K.auto, a0);
  await K.fill(pg);
  const amtA = await pg.$eval(K.amt, e => e.value);
  await pg.click(`#${K.dlg}-save`); await pg.waitForTimeout(200);                 // lần ghi A: đang gửi, chậm
  await pg.click(`#${K.dlg}-cancel`); await pg.waitForTimeout(100);               // đóng ô
  await openDlg();
  await pg.click(`#${K.dlg}-save`);                                               // lần ghi B: máy chủ ghi, mất phản hồi
  await pg.waitForSelector(`#${K.dlg} [data-pend-resend]`, { timeout: 8000 }).catch(() => null);
  ok(`${R} lần ghi B chưa rõ: ô khóa, có nút gửi lại`, !!(await pg.$(`#${K.dlg} [data-pend-resend]`)));
  await pg.waitForTimeout(2500);                                                  // phản hồi muộn của A (57014) về
  const st = await pg.evaluate(d => ({ open: !document.getElementById(d).hidden, resend: !!document.querySelector(`#${d} [data-pend-resend]`),
    save: document.getElementById(d + "-save").disabled }), K.dlg);
  ok(`${R} phản hồi muộn của lần ghi trước không mở khóa ô của lần ghi sau`, st.open && st.resend && st.save === true, st);
  // Bấm tiếp: gửi lại nếu còn nút, không thì nút lưu.
  const reqs0 = b.wrote[K.tbl].map(x => x.req_id), rqB = await pg.$eval(`#${K.dlg}`, e => e.dataset.reqId), p0 = b.posts.length;
  if (await pg.$(`#${K.dlg} [data-pend-resend]`)) await pg.click(`#${K.dlg} [data-pend-resend]`);
  else { await K.fill(pg).catch(() => null); await pg.click(`#${K.dlg}-save`).catch(() => null); }
  await pg.waitForTimeout(1500);
  const sent = b.posts.slice(p0).filter(x => x.tbl === K.tbl).map(x => x.row.req_id);
  ok(`${R} nút gửi lại thực sự gửi: đúng 1 lần, đúng mã lần ghi B`, sent.length === 1 && sent[0] === rqB, { sent, rqB });
  ok(`${R} máy chủ chỉ có 1 khoản (gửi tiếp vẫn đúng mã của lần ghi sau)`, b.wrote[K.tbl].length === 1, { trước: reqs0, sau: b.wrote[K.tbl].map(x => x.req_id) });
  ok(`${R} khoản đã ghi giữ đúng số trong ô (số tự điền không bị đổi)`, b.wrote[K.tbl].length === 1 && b.wrote[K.tbl][0].amount === Number(amtA), { ô: amtA, ghi: b.wrote[K.tbl].map(x => x.amount) });
  ok(`${R} ghi xong: ô đóng`, await pg.$eval(`#${K.dlg}`, e => e.hidden));
  if (DEBT_AFTER[name]) {
    await pg.waitForTimeout(400);
    const d = await pg.$eval("#sheet .debt-big", e => e.textContent.trim()).catch(() => "");
    ok(`${R} hồ sơ khách hiện số nợ mới theo máy chủ`, DEBT_AFTER[name].test(d), d);
  }
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs.slice(0, 3));
  await pg.close();
}

// Codex 079417e..aa5488b mục 3: cảnh báo nghi trùng của lần ghi A (ô đã đóng) đến muộn, khi ô đang giữ lần ghi B (502, máy chủ đã ghi):
// không hiện cảnh báo, không đè bản chụp của B; gửi lại vẫn đúng mã B; máy chủ chỉ có 1 khoản (A không ghi).
async function caseDupLate(browser, name) {
  const K = KINDS[name], R = `[nghi trùng đến muộn: ${name}]`, b = await boot(browser), { pg } = b;
  const openDlg = async () => {
    if (!(await pg.$(`#sheet:not([hidden]) ${K.open}`))) { await pg.click('li.card[data-id="c1"]'); }
    await pg.click(`#sheet:not([hidden]) ${K.open}`); await pg.waitForSelector(`#${K.dlg}:not([hidden])`); await K.fill(pg);
  };
  b.plan[K.tbl].push("slowDup", "write502");
  await openDlg();
  await pg.click(`#${K.dlg}-save`); await pg.waitForTimeout(200);
  await pg.click(`#${K.dlg}-cancel`); await pg.waitForTimeout(100);
  await openDlg();
  await pg.click(`#${K.dlg}-save`);
  await pg.waitForSelector(`#${K.dlg} [data-pend-resend]`, { timeout: 8000 }).catch(() => null);
  const rqB = await pg.$eval(`#${K.dlg}`, e => e.dataset.reqId);
  await pg.waitForTimeout(2300);   // cảnh báo nghi trùng của A về
  const asked = !!(await pg.$("#dup-ask"));
  ok(`${R} không hiện cảnh báo nghi trùng của lần ghi đã đóng`, !asked);
  if (asked) await pg.click("#dup-ask [data-dup-yes]");   // như người dùng bấm "Vẫn ghi"
  await pg.waitForTimeout(600);
  const st = await pg.evaluate(d => ({ open: !document.getElementById(d).hidden, rs: !!document.querySelector(`#${d} [data-pend-resend]`), rq: document.getElementById(d).dataset.reqId }), K.dlg);
  ok(`${R} ô vẫn giữ lần ghi B (khóa, cùng mã)`, st.open && st.rs && st.rq === rqB, st);
  if (await pg.$(`#${K.dlg} [data-pend-resend]`)) await pg.click(`#${K.dlg} [data-pend-resend]`);
  await pg.waitForTimeout(1500);
  ok(`${R} máy chủ chỉ có 1 khoản (của lần ghi B)`, b.wrote[K.tbl].length === 1 && b.wrote[K.tbl][0].req_id === rqB, b.wrote[K.tbl].map(x => x.req_id));
  ok(`${R} không lỗi trên trang`, !b.errs.length, b.errs.slice(0, 3));
  await pg.close();
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  for (const name of Object.keys(KINDS)) {
    try { await caseKind(browser, name); } catch (e) { fail++; console.log(`LỖI (${name}):`, e.message.split("\n")[0]); }
    try { await caseDupLate(browser, name); } catch (e) { fail++; console.log(`LỖI (nghi trùng ${name}):`, e.message.split("\n")[0]); }
  }
  await browser.close(); srv.close();
  console.log(`Phản hồi muộn của lần ghi trước (trình duyệt): ${pass} đạt, ${fail} không đạt`);
  process.exit(fail ? 1 : 0);
})();
