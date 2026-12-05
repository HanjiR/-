// HH86 – Bản mẫu bấm thử. Chỉ có giao diện, dữ liệu giả, không lưu gì (tải lại trang là về như cũ).
// v3 (đã chốt 05/12/2026): Đã giao luôn / Khách đã trả ngay, nút Đã giao, Khách đã trả, lịch sử đơn, số liệu khách,
//   phiếu giao hàng, báo cáo tổng hợp phần Giao, chi phí cước.
// v4 (05/12/2026, các màn Bước 1–2 còn thiếu): Hôm nay, Đã nhắc / Hẹn ngày trả, sửa – hủy đơn, ghi điều chỉnh,
//   Công nợ, sửa chu kỳ, sửa thông tin khách, tiền cọc, chọn tay khoản nợ, bộ đếm doanh thu năm, Đối chiếu tuần,
//   Cài đặt, bấm vào con số để xem giao dịch tạo nên nó.
// v5 (05/12/2026, lượt chỉnh bản mẫu cuối): khách cần gọi chia 3 nhóm, khách mới (tiềm năng → mua lần đầu → khách quen),
//   lịch chăm khách mua lần đầu, ghi phản hồi mỗi lần gọi, kịch bản theo nhóm, màn Phân tích.
// Mọi chữ trên giao diện lấy từ messages/vi.js (quy tắc 1 trong CLAUDE.md).
"use strict";

let M = {};   // chữ giao diện
let D = {};   // dữ liệu giả

const state = { screen: "today", search: "", group: "all", stage: "all", quick: "all", orderQ: "", order: null };
const ME = () => t("newCustomer.owner");   // bản mẫu chỉ có vai trò Chủ

// ---------- tiện ích ----------
function t(key, vars) {
  let s = M[key];
  if (s === undefined) return key;
  if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
  return s;
}
const nf = new Intl.NumberFormat("vi-VN");
function money(v) { return nf.format(v) + " " + t("common.currency"); }
function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function isoDate(dt) { return dt.toISOString().slice(0, 10); }
function addDays(s, n) { const dt = parseDate(s); dt.setUTCDate(dt.getUTCDate() + n); return isoDate(dt); }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
function fmtDate(s) { if (!s) return t("common.na"); const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; }
function normalize(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
const $ = id => document.getElementById(id);
const groupOf = c => D.groups.find(g => g.id === c.group);
const productOf = sku => D.products.find(p => p.sku === sku) || { sku, name: sku, unit: "kg", active: false };
const findC = id => D.customers.find(x => x.id === id);
const pad2 = n => String(n).padStart(2, "0");
function nowHM() { const d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
const unitText = u => t("unit." + u);
const digits = s => String(s || "").replace(/\D/g, "");
const int = v => Math.max(0, Math.round(Number(v) || 0));

// Tiền là số nguyên đồng. Tỉ lệ đổi sang phần vạn; số âm làm tròn đối xứng (điều chỉnh giảm).
function surchargeOf(goods, ratePercent) {
  const bp = Math.round(ratePercent * 100);
  return Math.sign(goods) * Math.round(Math.abs(goods) * bp / 10000);
}
function payDaysOf(c) { return c.payDays !== null && c.payDays !== undefined ? c.payDays : groupOf(c).payDays; }
function rateFor(c) {
  if (c && c.surchargeRate !== null && c.surchargeRate !== undefined) return { rate: c.surchargeRate, source: "customer" };
  return { rate: D.defaultSurchargeRate, source: "default" };
}

// Chu kỳ: số chủ sửa tay → trung vị (≥3 đơn) → số chủ nhập → mặc định nhóm → N/A. Cỗ/tiệc: theo ngày hẹn.
function cycleOf(c) {
  const g = groupOf(c);
  if (c.group === "event") return { days: null, source: "event" };
  if (c.cycleOverride) return { days: c.cycleOverride, source: "override" };
  if (c.orderCount >= 3 && c.medianCycle) return { days: c.medianCycle, source: "median" };
  if (c.manualCycle) return { days: c.manualCycle, source: "manual" };
  if (g.defaultCycleDays) return { days: g.defaultCycleDays, source: "group" };
  return { days: null, source: "na" };
}
function statusOf(c) {
  const badges = [];
  if (c.debt > 0 && c.debtDue && c.debtDue < D.today) badges.push("overdue");
  const cy = cycleOf(c);
  let next = null;
  if (cy.days && c.lastBuy) {
    next = addDays(c.lastBuy, cy.days);
    const since = daysBetween(c.lastBuy, D.today);
    if (since > cy.days * D.longAgoFactor) badges.push("longAgo");
    else if (daysBetween(D.today, next) <= 1) badges.push("dueSoon");
  }
  return { badges, next, cycle: cy };
}

// Giá: giá đã hứa → bảng giá theo nhóm (dòng có ngày hiệu lực gần nhất, không sau ngày của đơn) → chưa có giá.
function priceFor(c, sku, date) {
  const d = date || D.today;
  if (c && c.promised[sku] && c.promised[sku].date <= d) return { price: c.promised[sku].price, source: "promised", date: c.promised[sku].date };
  if (c) {
    const row = D.priceList.filter(r => r.group === c.group && r.sku === sku && r.from <= d).sort((a, b) => b.from.localeCompare(a.from))[0];
    if (row) return { price: row.price, source: "group" };
  }
  return { price: 0, source: "none" };
}

// ---------- nhật ký (bản mẫu: chỉ giữ trong trang) ----------
function logC(c, text) { (c.log = c.log || []).unshift({ at: D.today + " " + nowHM(), by: ME(), text }); }

// ---------- dựng dữ liệu giả ----------
function seeded(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
let payId = 0;
function buildHistory() {
  // Bảng giá có ngày hiệu lực; sửa giá trong Cài đặt thêm dòng mới, đơn cũ giữ giá cũ.
  D.priceList = [];
  Object.entries(D.groupPrices).forEach(([group, m]) => Object.entries(m).forEach(([sku, price]) => D.priceList.push({ group, sku, price, from: "2026-01-01" })));
  D.products.forEach(p => { if (p.active === undefined) p.active = true; });
  D.longAgoFactor = 1.5;
  D.recon = {};
  let no = 100;
  const all = [];
  D.customers.forEach(c => {
    c.orders = []; c.payments = []; c.log = []; c.reminders = c.reminders || []; c.promisedPayOn = c.promisedPayOn || null;
    c.cycleOverride = null; c.invoice = { need: false, name: "", tax: "" }; c.reconciled = null;
    (c.deposits || []).forEach(d => c.payments.push({ id: ++payId, date: d.date, amount: d.amount, method: d.method, kind: "deposit", used: 0, status: "confirmed" }));
    const h = c.hist; if (!h) return;
    const rnd = seeded(c.id), pd = payDaysOf(c), rate = rateFor(c).rate;
    const last = h.anchor || { "KH-M01": "2026-11-27", "KH-M02": "2026-12-02", "KH-M03": "2026-11-20", "KH-M04": "2026-10-30",
      "KH-M05": "2026-09-15", "KH-M06": "2026-11-29", "KH-M07": "2026-11-12", "KH-M09": "2026-11-18" }[c.id];
    for (let i = 0; i < h.n; i++) {
      const back = (h.n - 1 - i) * h.cycle + (i === h.n - 1 ? 0 : Math.floor(rnd() * 2));
      const date = addDays(last, -back);
      const qty = h.n === 1 ? h.qty : Math.max(1, h.qty + Math.round(rnd() * 2 - 1));
      const price = priceFor(c, h.sku, date).price;
      const hm = pad2(7 + Math.floor(rnd() * 10)) + ":" + pad2(Math.floor(rnd() * 60));
      const o = { no: 0, date, status: "delivered", deliveredAt: date + " " + hm, deliveredBy: c.owner,
        place: c.deliveryPlace && c.deliveryPlace !== "N/A" ? c.deliveryPlace : null, shippingPayer: "na", shippingCost: null,
        lines: [{ sku: h.sku, qty, price }], rate, due: addDays(date, pd), adjustments: [] };
      if (c.group !== "market" && rnd() < 0.5) { o.shippingPayer = "shop"; o.shippingCost = (2 + Math.floor(rnd() * 4)) * 10000; }
      c.orders.push(o); all.push(o);
      const unpaid = i >= h.n - h.unpaid;
      const tot = baseTotals(o).total;
      if (!unpaid) {
        const payOn = addDays(date, pd === 0 ? 0 : Math.max(0, pd + Math.round(rnd() * 4 - 2)));
        c.payments.push({ id: ++payId, date: payOn < D.today ? payOn : D.today, amount: tot, method: rnd() < 0.6 ? "transfer" : "cash", kind: "pay", status: "confirmed" });
      } else if (h.partial && i === h.n - h.unpaid) {
        c.payments.push({ id: ++payId, date: addDays(date, pd), amount: Math.round(tot * 0.6 / 1000) * 1000, method: "transfer", kind: "pay", status: "confirmed" });
      }
    }
    if (h.pending) {
      const date = h.pendingDate || addDays(D.today, 1);
      const o = { no: 0, date, status: "pending", deliveredAt: null, deliveredBy: null, place: c.deliveryPlace, shippingPayer: "na", shippingCost: null,
        lines: [{ sku: h.sku, qty: h.pendingQty || h.qty, price: priceFor(c, h.sku).price }], rate, due: null, adjustments: [] };
      c.orders.push(o); all.push(o);
    }
  });
  all.sort((a, b) => a.date.localeCompare(b.date)).forEach(o => { o.no = ++no; });
  D.nextOrderNo = no + 1;
  (D.pendingPayments || []).forEach(p => findC(p.customerId).payments.push({ id: ++payId, date: p.date, amount: p.amount, method: p.method, kind: "pay", status: "pending", by: p.by }));
}

// ---------- tính toán ----------
function baseTotals(o) {
  const goods = o.lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const surcharge = surchargeOf(goods, o.rate);
  return { goods, surcharge, total: goods + surcharge };
}
// Tổng của đơn sau các điều chỉnh đã duyệt (điều chỉnh là dòng riêng, không sửa đè đơn gốc).
function finalTotals(o) {
  const b = baseTotals(o);
  const ag = o.adjustments.reduce((s, a) => s + a.goods, 0), as = o.adjustments.reduce((s, a) => s + a.surcharge, 0);
  return { baseGoods: b.goods, baseSurcharge: b.surcharge, baseTotal: b.total, adjGoods: ag, adjSurcharge: as,
    goods: b.goods + ag, surcharge: b.surcharge + as, total: b.total + ag + as };
}
// Số lượng còn lại của một dòng sau các điều chỉnh (giao thiếu, giao nhầm, trả hàng đều trừ vào dòng gốc).
function lineLeft(o, i) { return Math.round((o.lines[i].qty - o.adjustments.filter(a => a.line === i).reduce((s, a) => s + a.qty, 0)) * 1000) / 1000; }

// Tính lại mọi con số của một khách. Cách trừ tiền giống máy chủ thật:
//   khoản thu gắn với một đơn (trả ngay) hoặc chọn tay đơn → trừ vào các đơn đó trước; còn lại → đơn cũ nhất trước;
//   còn dư nữa → tiền trả trước. Tiền cọc để riêng, chỉ trừ nợ khi chủ bấm "Trừ cọc vào nợ".
function derive(c) {
  const delivered = c.orders.filter(o => o.status === "delivered").sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  delivered.forEach(o => { Object.assign(o, finalTotals(o)); o.paid = 0; o.paidFullOn = null; o.allocs = []; });
  let credit = 0;
  c.payments.filter(p => p.kind === "pay" && p.status === "confirmed").sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id).forEach(p => {
    let left = p.amount;
    const first = (p.orderNo ? [p.orderNo] : (p.targets || [])).map(n => delivered.find(o => o.no === n)).filter(Boolean);
    for (const o of first.concat(delivered.filter(o => !first.includes(o)))) {
      if (left <= 0) break;
      const x = Math.min(left, o.total - o.paid);
      if (x <= 0) continue;
      o.paid += x; left -= x; o.allocs.push({ id: p.id, date: p.date, amount: x });
      if (o.paid === o.total) o.paidFullOn = p.date;
    }
    p.left = left; credit += left;
  });
  c.credit = credit;
  c.depositHeld = c.payments.filter(p => p.kind === "deposit").reduce((s, p) => s + p.amount - p.used, 0);
  const owing = delivered.filter(o => o.paid < o.total);
  c.owing = owing;
  c.debt = owing.reduce((s, o) => s + o.total - o.paid, 0);
  c.debtDue = owing.length ? owing.map(o => o.due).sort()[0] : null;
  c.lastBuy = delivered.length ? delivered[delivered.length - 1].date : null;
  c.orderCount = delivered.length;
  const gaps = delivered.slice(1).map((o, i) => daysBetween(delivered[i].date, o.date));
  c.medianCycle = delivered.length >= 3 ? median(gaps) : null;
  const from = addDays(D.today, -90);
  c.kgPerMonth = delivered.length ? Math.round(delivered.filter(o => o.date > from).reduce((s, o) => s + kgOf(o), 0) / 3 * 10) / 10 : null;
  const paidFull = delivered.filter(o => o.paidFullOn).slice(-5);
  c.payAfter = paidFull.length ? { n: median(paidFull.map(o => daysBetween(o.date, o.paidFullOn))), k: paidFull.length } : null;
  if (delivered.length) {
    const cnt = {}; delivered.forEach(o => o.lines.forEach(l => { (cnt[l.sku] = cnt[l.sku] || []).push(l.qty); }));
    const sku = Object.keys(cnt).sort((a, b) => cnt[b].length - cnt[a].length)[0];
    const q = cnt[sku].slice().sort((x, y) => x - y), m = q.length >> 1;
    c.usual = productOf(sku).name + " · " + nf.format(q.length % 2 ? q[m] : (q[m - 1] + q[m]) / 2) + " " + unitText(productOf(sku).unit) + "/lần";
  } else c.usual = null;
}
// kg đã giao của một đơn, trừ phần giao thiếu / giao nhầm / trả hàng (giao nhầm thì cộng lại sản phẩm đúng).
function kgOf(o) {
  const base = o.lines.reduce((x, l) => x + (productOf(l.sku).unit === "kg" ? l.qty : 0), 0);
  const adj = o.adjustments.reduce((x, a) => x - (productOf(o.lines[a.line].sku).unit === "kg" ? a.qty : 0)
    + (a.kind === "wrong" && productOf(a.newSku).unit === "kg" ? a.qty : 0), 0);
  return Math.round((base + adj) * 1000) / 1000;
}
function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); }
function deriveAll() { D.customers.forEach(derive); }

// Bộ đếm doanh thu năm: tiền hàng của đơn đã giao trong năm (theo ngày giao), trừ điều chỉnh đã duyệt.
// Khoản thu thêm có tính vào doanh thu không: chưa rõ (N/A) → hiện cả hai con số, cảnh báo khi một trong hai chạm mức.
function revenue() {
  const y = D.today.slice(0, 4), rows = [];
  D.customers.forEach(c => c.orders.forEach(o => { if (o.status === "delivered" && o.date.slice(0, 4) === y) rows.push({ c, o }); }));
  const goods = rows.reduce((s, r) => s + r.o.goods, 0), withSur = rows.reduce((s, r) => s + r.o.total, 0);
  const warnAt = Math.round(D.settings.milestone * D.settings.warnPct / 100);
  return { year: y, goods, withSur, warnAt, rows, warn: goods >= warnAt || withSur >= warnAt };
}

// ---------- chữ tĩnh, điều hướng ----------
function applyStaticText() {
  document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
}
const SCREENS = ["today", "customers", "order", "debts", "more", "report", "recon", "settings", "scripts", "analysis", "summary", "leads"];
function show(screen, keepScroll) {
  state.screen = screen;
  SCREENS.forEach(s => { $("screen-" + s).hidden = s !== screen; });
  const tab = ["report", "recon", "settings", "scripts", "analysis", "summary", "leads"].includes(screen) ? "more" : screen;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.screen === tab));
  if (screen === "today") renderToday();
  if (screen === "order") renderOrder();
  if (screen === "debts") renderDebts();
  if (screen === "report") renderReport();
  if (screen === "recon") renderRecon();
  if (screen === "settings") renderSettings();
  if (screen === "scripts") renderScripts();
  if (screen === "analysis") renderAnalysis();
  if (screen === "summary") renderSummary();
  if (screen === "leads") renderLeadReport();
  if (screen === "customers") { renderStageFilters(); renderQuickFilters(); renderCustomers(); }
  if (!keepScroll) window.scrollTo(0, 0);
}
function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { el.hidden = true; }, 3500);
}

// ---------- Hôm nay ----------
function contactLinks(c) {
  const p = digits(c.phone);
  return `<a class="act" href="tel:${p}">${t("today.call")}</a><a class="act" href="https://zalo.me/${p}" target="_blank" rel="noopener">${t("today.zalo")}</a>`;
}
function lastRemind(c, kinds) { return c.reminders.find(r => kinds.includes(r.kind)); }
// Hôm nay khi đông khách: một danh sách xếp theo mức gấp, chỉ hiện vài việc đầu; khách vừa nhắc tạm ẩn vài ngày.
const todayState = { open: null, shown: null, showHidden: false };
// Mức gấp (chốt 05/12/2026): hẹn trả hôm nay → nợ quá hạn → đến hạn → đơn cần giao → hẹn gọi lại → khách mới cần chăm → đến kỳ mua lại → lâu chưa mua.
const TIER = { promised: 0, overdue: 1, dueToday: 2, deliver: 3, callback: 4, care: 5, lead: 5, rebuy: 6, longAgo: 7 };
const KIND_OF = { debt: ["debt", "promise"], buy: ["rebuy"], care: ["care"] };
// Giai đoạn khách (chốt 05/12/2026): Tiềm năng (chưa có đơn đã giao) → Mua lần đầu (1 đơn) → Khách quen (từ 2 đơn).
// Khách tiềm năng báo "không mua" thì chỉ đổi trạng thái (Không mua), không xóa; mở lại được.
function stageOf(c) { return c.orderCount === 0 ? (c.leadStatus === "lost" ? "lost" : "prospect") : c.orderCount === 1 ? "first" : "regular"; }
const SOURCES = ["shop", "facebook", "zalo", "referral", "other"];
const CHANNELS = ["call", "zalo", "facebook", "shop"];
function careRec(c, key) {
  return c.reminders.find(x => x.kind === "care" && String(x.step) === String(key) && (typeof key !== "string" || key.startsWith("season") || x.eventOn === c.eventDate));
}
// Lịch chăm theo nhóm:
// - Khách thường mua lần đầu: các mốc ngày sau đơn đầu (mặc định 1, 7, 30; sửa trong Cài đặt).
// - Cỗ/tiệc (chốt 05/12/2026): tính từ NGÀY ĐÁM: trước đám, sau đám, xin giới thiệu; và mỗi năm một lần nhắc chủ cỗ cũ trước mùa cỗ (ngày do chủ đặt).
function seasonDateFor(today) {
  const md = D.settings.eventCare.season, thisYear = today.slice(0, 4) + "-" + md;
  return thisYear <= today ? thisYear : (Number(today.slice(0, 4)) - 1) + "-" + md;
}
function careSteps(c) {
  let out = [];
  if (c.group === "event") {
    const E = D.settings.eventCare, ev = c.eventDate;
    if (ev) out.push(
      { d: "before", due: addDays(ev, -E.before), until: ev, label: t("care.before", { n: E.before }) },
      { d: "after", due: addDays(ev, E.after), label: t("care.after", { n: E.after }) },
      { d: "referral", due: addDays(ev, E.referral), label: t("care.referral", { n: E.referral }) });
    const sd = seasonDateFor(D.today), pastEvent = c.orders.some(o => o.status === "delivered" && o.date < sd);
    if (pastEvent && !(ev && ev >= sd)) out.push({ d: "season-" + sd.slice(0, 4), due: sd, label: t("care.season", { y: sd.slice(0, 4) }) });
  } else if (stageOf(c) === "first") {
    out = D.settings.careDays.map(d => ({ d, due: addDays(c.lastBuy, d), label: t("profile.careStep", { d }) }));
  }
  return out.map(x => { const r = careRec(c, x.d); return Object.assign(x, { doneOn: r ? r.date : null }); }).sort((a, b) => a.due.localeCompare(b.due));
}
// Mốc "trước đám" lỡ khi đã qua ngày đám; các mốc khác lỡ khi quá 14 ngày chưa gọi.
function stepMissed(x) { return !x.doneOn && (x.until ? D.today > x.until : daysBetween(x.due, D.today) > 14); }
// Mốc chăm đang cần gọi: mốc gần nhất đã đến hạn, chưa lỡ.
function currentCare(c) {
  const due = careSteps(c).filter(x => x.due <= D.today);
  const cur = due[due.length - 1];
  if (!cur) return null;
  if (cur.doneOn) return cur.doneOn === D.today ? cur : null;
  return stepMissed(cur) ? null : cur;
}
// Mốc chăm đã lỡ (theo đúng lịch của nhóm khách). Gọi muộn rồi bấm "Đã gọi mốc" / Ghi phản hồi thì mốc ghi là đã gọi.
function missedCare(c) {
  const due = careSteps(c).filter(x => x.due <= D.today);
  const cur = due[due.length - 1];
  return cur && stepMissed(cur) ? cur : null;
}
function careTarget(c) { return currentCare(c) || missedCare(c); }
function missedList() {
  return D.customers.map(c => ({ c, m: missedCare(c) })).filter(x => x.m).sort((a, b) => b.m.due.localeCompare(a.m.due));
}
function stampCare(c, r) {
  const cur = careTarget(c);
  if (cur) { r.step = cur.d; if (typeof cur.d === "string" && !cur.d.startsWith("season")) r.eventOn = c.eventDate; }
}
function contactStats(c) {
  const by = {}; CHANNELS.forEach(k => { by[k] = 0; });
  c.reminders.forEach(r => { by[r.channel || "call"] = (by[r.channel || "call"] || 0) + 1; });
  const dates = c.reminders.map(r => r.date).sort();
  return { total: c.reminders.length, by, first: c.firstContactOn || dates[0] || null, last: dates[dates.length - 1] || null };
}
const sourceText = c => c.source ? t("source." + c.source) + (c.source === "other" && c.sourceNote ? ": " + c.sourceNote : "") : t("common.na");
function referrerText(c) {
  if (!c.referredBy) return t("common.na");
  const r = findC(c.referredBy); return r ? r.name : c.referredBy;
}
function groupOfTask(c, why) {
  if (TIER[why] <= 2) return "debt";
  if (why === "care" || why === "lead") return "care";
  if (why === "callback") return c.nextCallGroup || "buy";
  return "buy";
}
function todayTasks() {
  const today = D.today, hideDays = D.settings.hideDays, active = [], done = [], hidden = [];
  D.customers.forEach(c => {
    const reasons = [];
    if (c.debt > 0) {
      if (c.promisedPayOn && c.promisedPayOn > today) { /* khách đã hẹn ngày sau: chưa nhắc */ }
      else if (c.promisedPayOn) reasons.push({ why: "promised" });
      else if (c.debtDue < today) reasons.push({ why: "overdue", days: daysBetween(c.debtDue, today) });
      else if (c.debtDue === today) reasons.push({ why: "dueToday" });
    }
    const stage = stageOf(c);
    const booked = c.group === "event" && c.eventDate && c.eventDate >= today;
    if (stage === "prospect" && !booked && (!c.nextCallOn || c.nextCallOn <= today)) reasons.push({ why: "lead" });
    else if (c.nextCallOn && c.nextCallOn <= today) reasons.push({ why: "callback" });
    const care = currentCare(c);
    if (care) reasons.push({ why: "care", step: care.d, label: care.label, due: care.due });
    const st = statusOf(c);
    if (stage === "regular" && st.badges.includes("dueSoon")) reasons.push({ why: "rebuy", next: st.next });
    if (stage === "regular" && st.badges.includes("longAgo")) reasons.push({ why: "longAgo", days: daysBetween(c.lastBuy, today) });
    if (!reasons.length) return;
    reasons.sort((x, y) => TIER[x.why] - TIER[y.why]);
    const top = reasons[0], group = groupOfTask(c, top.why);
    const r = top.why === "care" ? careRec(c, top.step) : lastRemind(c, KIND_OF[group]);
    const ago = r ? daysBetween(r.date, today) : null;
    // Điểm trong cùng mức: nợ quá hạn thì nợ nhiều × quá hạn lâu trước; lâu chưa mua thì lâu hơn trước; đến kỳ thì kỳ sớm hơn trước.
    const score = top.why === "overdue" ? c.debt * Math.max(1, top.days) : top.why === "longAgo" ? top.days
      : top.why === "rebuy" ? -daysBetween(today, top.next) : top.why === "care" ? daysBetween(top.due, today) : c.debt;
    const task = { type: group, c, reasons, tier: TIER[top.why], score, remind: r, ago };
    if (r && ago === 0) done.push(task);
    else if (c.nextCallOn && c.nextCallOn > today && top.why !== "promised") { task.callLater = c.nextCallOn; hidden.push(task); }
    else if (r && top.why !== "care" && hideDays > 0 && ago < hideDays && top.why !== "promised") hidden.push(task);
    else active.push(task);
  });
  D.customers.forEach(c => c.orders.forEach(o => {
    if (o.status === "pending") active.push({ type: "deliver", c, o, tier: TIER.deliver, score: -daysBetween(today, o.date) });
  }));
  const order = (a, b) => a.tier - b.tier || b.score - a.score || a.c.name.localeCompare(b.c.name, "vi");
  return { active: active.sort(order), done: done.sort(order), hidden: hidden.sort(order) };
}
// Hai con số đầu màn Hôm nay.
// Cần thu hôm nay: phần nợ đã quá hạn của mọi khách + toàn bộ nợ của khách hẹn trả đúng hôm nay (không cộng trùng).
function todayCollect() {
  const rows = [];
  D.customers.forEach(c => {
    if (!(c.debt > 0)) return;
    const promisedToday = c.promisedPayOn === D.today;
    const over = c.owing.filter(o => o.due < D.today);
    const amount = promisedToday ? c.debt : over.reduce((s, o) => s + o.total - o.paid, 0);
    if (amount > 0) rows.push({ c, amount, promisedToday, over });
  });
  return { rows: rows.sort((a, b) => b.amount - a.amount), total: rows.reduce((s, r) => s + r.amount, 0) };
}
// Tổng công nợ: mọi khách đang nợ, kèm ngày dự kiến trả (ngày khách hẹn nếu có, nếu không là hạn sớm nhất), xếp ngày sớm trước.
function debtSchedule() {
  const rows = D.customers.filter(c => c.debt > 0).map(c => {
    const payOn = c.promisedPayOn || c.debtDue;
    return { c, payOn, promised: !!c.promisedPayOn, days: daysBetween(D.today, payOn) };
  }).sort((a, b) => a.payOn.localeCompare(b.payOn) || b.c.debt - a.c.debt);
  const total = rows.reduce((s, r) => s + r.c.debt, 0);
  const week = rows.filter(r => r.days >= 0 && r.days <= 7).reduce((s, r) => s + r.c.debt, 0);
  return { rows, total, week };
}
// Khách cần gọi hôm nay: 3 nhóm (công nợ, đến thời điểm mua, khách mới cần chăm), cả khách đã nhắc hôm nay, không tính khách đang ẩn.
function todayCall(tasks, g) {
  const all = tasks.active.concat(tasks.done).filter(x => x.type !== "deliver");
  const list = g ? all.filter(x => x.type === g) : all;
  return { list, done: list.filter(x => x.ago === 0).length, by: { debt: all.filter(x => x.type === "debt").length, buy: all.filter(x => x.type === "buy").length, care: all.filter(x => x.type === "care").length } };
}
function reasonText(x, c) {
  if (x.why === "promised") return t("today.why.promised", { date: fmtDate(c.promisedPayOn) });
  if (x.why === "overdue") return t("today.why.overdue", { n: x.days });
  if (x.why === "dueToday") return t("today.why.dueToday");
  if (x.why === "rebuy") return t("today.rebuyDue", { date: fmtDate(x.next) });
  if (x.why === "care") return t("today.why.care", { label: x.label, date: fmtDate(x.due) }) + (c.group === "event" && c.eventDate ? " · " + t("today.eventOn", { date: fmtDate(c.eventDate) }) : "");
  if (x.why === "lead") return c.nextCallOn ? t("today.why.leadCall", { date: fmtDate(c.nextCallOn) }) : t("today.why.leadNew", { source: sourceText(c) });
  if (x.why === "callback") return t("today.why.callback", { date: fmtDate(c.nextCallOn) });
  return t("today.longAgoDays", { n: x.days });
}
function taskKey(x) { return x.type === "deliver" ? x.c.id + "|" + x.o.no : x.c.id; }
function taskRow(x, state) {
  const c = x.c, key = taskKey(x), open = todayState.open === key, p = digits(c.phone);
  const call = `<a class="act mini" href="tel:${p}">${t("today.call")}</a>`;
  let money_ = "", sub = "", red = false, quick = "", more = "";
  if (x.type === "deliver") {
    const o = x.o, late = o.date < D.today, confirm = sheetState.confirmDeliver === key;
    money_ = money(baseTotals(o).total); red = late;
    sub = `${t("today.kind.deliver")} · ${t("history.order", { no: o.no })} · ${t(late ? "today.deliverLate" : o.date === D.today ? "today.deliverToday" : "today.deliverOn", { date: fmtDate(o.date) })}`;
    quick = `<button type="button" class="act mini ${confirm ? "primary" : "strong"}" data-act="deliver" data-c="${c.id}" data-no="${o.no}">${t(confirm ? "history.deliverConfirm" : "history.deliver")}</button>`;
    more = `<a class="act" href="https://zalo.me/${p}" target="_blank" rel="noopener">${t("today.zalo")}</a>
      <button type="button" class="act" data-act="order" data-c="${c.id}" data-no="${o.no}">${t("today.viewOrder")}</button>
      <button type="button" class="act" data-act="open" data-c="${c.id}">${t("today.profile")}</button>
      <div class="small muted wide">${esc(o.place || t("common.na"))}</div>`;
  } else {
    money_ = c.debt > 0 ? money(c.debt) : "";
    red = x.reasons.some(r => r.why === "overdue");
    sub = `<span class="gtag ${x.type}">${t("group." + x.type)}</span> ` + x.reasons.map(r => reasonText(r, c)).join(" · ");
    if (x.callLater) sub += ` · ${t("today.callLater", { date: fmtDate(x.callLater) })}`;
    if (x.remind) sub += ` · <span class="${x.ago === 0 ? "ok" : "muted"}">${x.ago === 0 ? t("today.remindedAt", { hm: x.remind.hm }) : t("today.remindedOn", { date: fmtDate(x.remind.date), hm: x.remind.hm })}${x.remind.say ? " · “" + esc(x.remind.say) + "”" : ""}</span>`;
    const act = { debt: "remind", buy: "contacted", care: "cared" }[x.type];
    quick = `<button type="button" class="act mini" data-act="${act}" data-c="${c.id}">${t("today.reminded")}</button>`;
    more = `<button type="button" class="act strong" data-act="resp" data-c="${c.id}" data-g="${x.type}">${t("today.respond")}</button>
      <a class="act" href="https://zalo.me/${p}" target="_blank" rel="noopener">${t("today.zalo")}</a>
      ${c.debt > 0 ? `<button type="button" class="act" data-act="promise" data-c="${c.id}">${t("today.promise")}</button>
      <button type="button" class="act" data-act="pay" data-c="${c.id}">${t("today.pay")}</button>` : ""}
      <button type="button" class="act" data-act="neworder" data-c="${c.id}">${t("today.newOrder")}</button>
      <button type="button" class="act" data-act="open" data-c="${c.id}">${t("today.profile")}</button>
      <div class="small muted wide">${stageOf(c) === "prospect" ? t("today.leadInfo", { need: esc(c.need || t("common.na")), source: esc(sourceText(c)) })
        : `${t("customers.lastBuy")}: ${fmtDate(c.lastBuy)} · ${esc(c.usual || t("common.na"))}`}</div>`;
  }
  return `<li class="trow${state === "done" ? " done" : ""}${open ? " open" : ""}">
    <button type="button" class="trow-main" data-act="trow" data-key="${esc(key)}" aria-expanded="${open}">
      <b class="trow-name">${esc(c.name)}</b>
      <span class="small ${red ? "red" : "muted"}">${money_ ? `<b class="money trow-money">${money_}</b> · ` : ""}${sub}</span></button>
    <span class="trow-quick">${call}${quick}</span>
    ${open ? `<div class="acts trow-more">${more}</div>` : ""}</li>`;
}
function renderToday() {
  const wk = rangeOf("week", D.today), wkd = summaryData(wk[0], wk[1]), weekDone = new Set(["debt", "buy", "care"].flatMap(g => wkd[g].handled.map(c => c.id))).size;
  const missed = missedList(), debtAll = debtSchedule(), rev = revenue(), tasks = todayTasks(), { active, done, hidden } = tasks, col = todayCollect(), call = todayCall(tasks);
  const limit = D.settings.todayLimit;
  if (todayState.shown === null) todayState.shown = limit;
  const shown = active.slice(0, todayState.shown), rest = active.length - shown.length;
  const counts = {};
  active.forEach(x => { counts[x.type] = (counts[x.type] || 0) + 1; });
  const summary = ["debt", "deliver", "care", "buy"].filter(k => counts[k]).map(k => t("today.sum." + k, { n: counts[k] })).join(" · ");
  $("today-date").textContent = t("today.date", { date: fmtDate(D.today) });
  $("today-body").innerHTML =
    (rev.warn ? `<div class="block alert"><div class="block-title">${t("today.taxTitle")}</div>
      <p class="small">${t("today.taxBody", { pct: D.settings.warnPct, goods: money(rev.goods), withSur: money(rev.withSur), milestone: money(D.settings.milestone) })}</p>
      <button type="button" class="link" data-act="go" data-screen="report">${t("today.taxOpen")}</button></div>` : "")
    + `<div class="kpis">
      <button type="button" class="kpi" data-act="detail" data-kind="tcollect"><span class="kpi-label">${t("today.kpi.collect")}</span>
        <span class="kpi-num${col.total ? " red" : ""}">${money(col.total)}</span><span class="small muted">${t("today.kpi.collectSub", { n: col.rows.length })}</span></button>
      <div class="kpi"><button type="button" class="kpi-head" data-act="detail" data-kind="tcall"><span class="kpi-label">${t("today.kpi.call")}</span>
        <span class="kpi-num">${nf.format(call.list.length)}</span></button>
        <span class="kpi-split">${["debt", "buy", "care"].map(g => `<button type="button" class="kpi-g ${g}" data-act="detail" data-kind="tcall" data-g="${g}"><span>${t("group.short." + g)}</span><b>${call.by[g]}</b></button>`).join("")}</span>
        <span class="small muted">${t("today.kpi.callSub", { done: call.done, hidden: hidden.length })}</span></div>
      <button type="button" class="kpi kpi-wide" data-act="detail" data-kind="tdebt"><span class="kpi-label">${t("today.kpi.debt")}</span>
        <span class="kpi-num">${money(debtAll.total)}</span><span class="small muted">${t("today.kpi.debtSub", { n: debtAll.rows.length, week: money(debtAll.week) })}</span></button></div>`
    + (missed.length ? `<button type="button" class="missed-line" data-act="detail" data-kind="missed">${t("today.missed", { n: missed.length })}</button>` : "")
    + `<button type="button" class="week-line" data-act="go" data-screen="summary">${t("today.weekLine", { done: weekDone, back: backlogNow().length })}</button>`
    + `<div class="block"><div class="block-title">${t("today.todo")} <span class="count">${active.length}</span></div>
      ${summary ? `<p class="small muted">${summary}</p>` : ""}
      ${active.length ? `<ul class="trows">${shown.map(x => taskRow(x)).join("")}</ul>` : `<p class="muted small">${t("today.allDone")}</p>`}
      ${rest > 0 ? `<button type="button" class="secondary more-btn" data-act="tmore">${t("today.more", { n: Math.min(rest, limit), left: rest })}</button>` : ""}
      ${todayState.shown > limit ? `<button type="button" class="link" data-act="tless">${t("today.less", { n: limit })}</button>` : ""}</div>`
    + (hidden.length ? `<div class="block muted-block">
      <button type="button" class="link hidden-toggle" data-act="thidden" aria-expanded="${todayState.showHidden}">${t(todayState.showHidden ? "today.hiddenHide" : "today.hiddenShow", { n: hidden.length, d: D.settings.hideDays })}</button>
      ${todayState.showHidden ? `<ul class="trows">${hidden.map(x => taskRow(x, "hidden")).join("")}</ul>` : ""}</div>` : "")
    + (done.length ? `<div class="block"><div class="block-title">${t("today.doneTitle")} <span class="count">${done.length}</span></div>
      <ul class="trows">${done.map(x => taskRow(x, "done")).join("")}</ul></div>` : "")
    + `<p class="muted small">${t("today.note", { d: D.settings.hideDays })}</p>`;
}

// Đã nhắc: một chạm là ghi xong (giờ, người nhắc). Hẹn ngày: chọn ngày khách hẹn trả, có thể ghi chú.
function remindNow(c, kind) {
  const r = { date: D.today, hm: nowHM(), kind, channel: "call", note: "", by: ME() };
  if (kind === "care") stampCare(c, r);
  c.reminders.unshift(r);
  c.nextCallOn = null;
  toast(t(kind === "debt" ? "remind.done" : "remind.contactDone", { name: c.name, hm: r.hm }));
  rerenderOpen(c);
}

// ---------- Ghi phản hồi: loại câu trả lời lấy từ kịch bản của nhóm, kèm gợi ý trả lời ----------
const respState = { c: null, g: "debt", type: null, channel: "call", outcome: "notyet" };
function defaultGroup(c) {
  const x = todayTasks(); const tk = x.active.concat(x.done, x.hidden).find(k => k.c === c && k.type !== "deliver");
  return tk ? tk.type : c.debt > 0 ? "debt" : stageOf(c) === "regular" ? "buy" : "care";
}
function openResp(c, g) {
  respState.c = c.id; respState.g = g || defaultGroup(c); respState.type = null; respState.channel = "call"; respState.outcome = "notyet";
  $("resp-lost").value = "";
  $("resp-name").textContent = c.name + " · " + t("stage." + stageOf(c));
  $("resp-note").value = ""; $("resp-next").value = ""; $("resp-date").value = ""; $("resp-date").min = D.today;
  $("resp-error").hidden = true;
  renderResp();
  $("resp").hidden = false;
}
function renderResp() {
  const sc = D.scripts.filter(x => x.group === respState.g && x.active !== false);
  $("resp-groups").innerHTML = ["debt", "buy", "care"].map(g => `<button type="button" class="chip${respState.g === g ? " active" : ""}" data-act="rgroup" data-g="${g}">${t("group." + g)}</button>`).join("");
  $("resp-types").innerHTML = sc.concat([{ id: "other", say: t("resp.other") }]).map(x =>
    `<button type="button" class="chip${respState.type === x.id ? " active" : ""}" data-act="rtype" data-r="${x.id}">${esc(x.say)}</button>`).join("");
  $("resp-channels").innerHTML = CHANNELS.map(k => `<button type="button" class="chip${respState.channel === k ? " active" : ""}" data-act="rchan" data-k="${k}">${t("channel." + k)}</button>`).join("");
  const isLead = ["prospect", "lost"].includes(stageOf(findC(respState.c)));
  $("resp-outcome-row").hidden = !isLead;
  $("resp-outcomes").innerHTML = ["notyet", "bought", "lost"].map(k => `<button type="button" class="chip${respState.outcome === k ? " active" : ""}" data-act="rout" data-k="${k}">${t("outcome." + k)}</button>`).join("");
  $("resp-lost-row").hidden = !isLead || respState.outcome !== "lost";
  const cur = D.scripts.find(x => x.id === respState.type);
  $("resp-script").hidden = !cur;
  if (cur) $("resp-script").innerHTML = `<div class="small muted">${t("resp.suggest")}</div><div>${esc(cur.reply)}</div>`;
  const promise = cur && cur.promise;
  $("resp-date-label").textContent = t(promise ? "resp.promiseDate" : "resp.callDate");
  $("resp-date-hint").textContent = t(promise ? "resp.promiseHint" : "resp.callHint", { d: D.settings.hideDays });
}
function submitResp(e) {
  e.preventDefault();
  const c = findC(respState.c), g = respState.g, type = respState.type, note = $("resp-note").value.trim(), date = $("resp-date").value;
  const sc = D.scripts.find(x => x.id === type), promise = sc && sc.promise;
  const isLead = ["prospect", "lost"].includes(stageOf(c)), outcome = isLead ? respState.outcome : null, lostReason = $("resp-lost").value.trim();
  const err = !type ? t("resp.needType") : type === "other" && !note ? t("resp.needNote") : promise && !date ? t("resp.needPromiseDate")
    : outcome === "lost" && !lostReason ? t("resp.needLost")
    : date && date < D.today ? t("resp.badDate") : "";
  if (err) { $("resp-error").textContent = err; $("resp-error").hidden = false; return; }
  const r = { date: D.today, hm: nowHM(), kind: g === "debt" ? (promise ? "promise" : "debt") : g === "buy" ? "rebuy" : "care",
    resp: type, say: sc ? sc.say : t("resp.other"), note, next: $("resp-next").value.trim(), callOn: promise || outcome === "lost" ? null : (date || null),
    channel: respState.channel, outcome, lostReason: outcome === "lost" ? lostReason : null, by: ME() };
  if (!c.firstContactOn) c.firstContactOn = D.today;
  if (outcome === "lost") { c.leadStatus = "lost"; c.lostReason = lostReason; logC(c, t("log.lost", { reason: lostReason })); }
  if (outcome && outcome !== "lost" && c.leadStatus === "lost") { c.leadStatus = null; c.lostReason = null; logC(c, t("log.reopen")); }
  if (g === "care") stampCare(c, r);
  if (promise) { r.promisedOn = date; c.promisedPayOn = date; c.nextCallOn = null; logC(c, t("log.promise", { date: fmtDate(date) })); }
  else if (outcome !== "lost") { c.nextCallOn = date || null; c.nextCallGroup = date ? g : null; }
  else c.nextCallOn = null;
  c.reminders.unshift(r);
  $("resp").hidden = true;
  toast(t("resp.saved", { name: c.name }) + (r.callOn ? " " + t("resp.savedCall", { date: fmtDate(r.callOn) }) : "") + (outcome === "bought" ? " " + t("resp.savedBought") : ""));
  rerenderOpen(c);
  if (outcome === "bought") { closeAllSheets(); newOrder(c.id); show("order"); }
}
function openPromise(c) {
  $("promise").dataset.c = c.id;
  $("promise-name").textContent = c.name;
  $("promise-date").value = c.promisedPayOn && c.promisedPayOn > D.today ? c.promisedPayOn : addDays(D.today, 3);
  $("promise-date").min = D.today;
  $("promise-note").value = "";
  $("promise-error").hidden = true;
  $("promise").hidden = false;
}
function submitPromise(e) {
  e.preventDefault();
  const c = findC($("promise").dataset.c), date = $("promise-date").value;
  if (!date || date < D.today) { $("promise-error").textContent = t("promise.invalid"); $("promise-error").hidden = false; return; }
  c.promisedPayOn = date;
  c.reminders.unshift({ date: D.today, hm: nowHM(), kind: "promise", promisedOn: date, note: $("promise-note").value.trim(), by: ME() });
  logC(c, t("log.promise", { date: fmtDate(date) }));
  $("promise").hidden = true;
  toast(t("promise.done", { name: c.name, date: fmtDate(date) }));
  rerenderOpen(c);
}
// Vẽ lại các phần đang mở sau một thao tác.
function rerenderOpen(c) {
  derive(c);
  renderCustomers();
  if (!$("sheet").hidden && sheetState.customerId === c.id) renderSheet();
  if (!$("odetail").hidden) renderOrderDetail();
  if (["today", "debts", "report", "recon", "analysis", "summary", "leads"].includes(state.screen)) show(state.screen, true);
}

// ---------- Danh sách khách ----------
// Tìm khách: gõ tên, tên cửa hàng, mã, số điện thoại, khu vực, nơi giao, tên xuất hóa đơn. Gõ không dấu vẫn ra; nhiều từ thì khách phải có đủ các từ.
function matches(c, q) {
  if (!q || !q.trim()) return true;
  const hay = normalize([c.name, c.id, c.area, c.address, c.job, c.deliveryPlace, c.invoice && c.invoice.name, c.source].filter(Boolean).join(" "));
  const ph = digits(c.phone), dq = digits(q);
  if (dq.length >= 3 && ph.includes(dq)) return true;
  return normalize(q).split(/\s+/).filter(Boolean).every(w => hay.includes(w) || (/^\d+$/.test(w) && ph.includes(w)));
}
const QUICK = {
  debt: c => c.debt > 0,
  overdue: c => c.debt > 0 && c.debtDue < D.today,
  longAgo: c => statusOf(c).badges.includes("longAgo")
};
function renderQuickFilters() {
  $("quick-filters").innerHTML = ["all", "debt", "overdue", "longAgo"].map(k =>
    `<button type="button" class="chip${state.quick === k ? " active" : ""}" data-act="quick" data-q="${k}">${t("quick." + k)}${k === "all" ? "" : ` <span class="count">${D.customers.filter(QUICK[k]).length}</span>`}</button>`).join("");
}
function renderFilters() {
  const opts = [{ id: "all", name: t("customers.filterAll") }].concat(D.groups);
  $("group-filters").innerHTML = opts.map(g =>
    `<button type="button" class="chip${state.group === g.id ? " active" : ""}" data-group="${g.id}">${esc(g.name)}</button>`).join("");
}
function badgeHtml(badges) {
  if (!badges.length) return "";
  return `<div class="badges">${badges.map(b => `<span class="badge ${b}">${t("customers.badge." + b)}</span>`).join("")}</div>`;
}
function cycleText(cy) {
  if (cy.source === "event") return t("customers.eventOnly");
  if (!cy.days) return t("common.na");
  return t("customers.cycleDays", { n: cy.days }) + " · " + t("customers.cycleSource." + cy.source);
}
function renderStageFilters() {
  $("stage-filters").innerHTML = ["all", "prospect", "first", "regular", "lost"].map(k => {
    const n = k === "all" ? D.customers.length : D.customers.filter(c => stageOf(c) === k).length;
    return `<button type="button" class="chip${state.stage === k ? " active" : ""}" data-act="stage" data-s="${k}">${t(k === "all" ? "stage.all" : "stage." + k)} <span class="count">${n}</span></button>`;
  }).join("");
}
function renderCustomers() {
  const list = D.customers.filter(c => (state.group === "all" || c.group === state.group) && (state.stage === "all" || stageOf(c) === state.stage) && (state.quick === "all" || QUICK[state.quick](c)) && matches(c, state.search));
  const rank = c => { const b = statusOf(c).badges; return b.includes("overdue") ? 0 : b.includes("longAgo") ? 1 : b.includes("dueSoon") ? 2 : 3; };
  list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "vi"));
  $("customer-count").textContent = t("customers.count", { n: list.length });
  if (!list.length) { $("customer-list").innerHTML = `<li class="muted">${t("customers.empty")}</li>`; return; }
  $("customer-list").innerHTML = list.map(c => {
    const st = statusOf(c);
    const debt = c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>`
      : c.credit > 0 ? `<span class="small">${t("customers.credit", { amount: money(c.credit) })}</span>` : `<span class="muted small">${t("customers.noDebt")}</span>`;
    const next = st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next);
    return `<li class="card" data-id="${c.id}" tabindex="0">
      <div class="card-top"><span class="card-name">${esc(c.name)}</span>${debt}</div>
      <div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)} · ${esc(c.owner)}</div>
      <div class="card-meta">
        <span>${t("customers.lastBuy")}: <b>${fmtDate(c.lastBuy)}</b></span>
        <span>${t("customers.nextBuy")}: <b>${next}</b></span>
      </div>
      ${stageOf(c) === "regular" && c.group !== "event" ? badgeHtml(st.badges) : `<div class="badges"><span class="badge stage-${stageOf(c)}">${t("stage." + stageOf(c))}</span>${st.badges.includes("overdue") ? `<span class="badge overdue">${t("customers.badge.overdue")}</span>` : ""}</div>`}
      ${["prospect", "lost"].includes(stageOf(c)) ? `<div class="small muted">${esc(sourceText(c))} · ${t("profile.contactsShort", { n: contactStats(c).total })}${c.nextCallOn ? " · " + t("profile.nextCall", { date: fmtDate(c.nextCallOn) }) : ""}${stageOf(c) === "lost" ? " · " + esc(c.lostReason || "") : ""}</div>` : ""}
      ${c.group === "event" && c.eventDate ? `<div class="small muted">${t("today.eventOn", { date: fmtDate(c.eventDate) })}</div>` : ""}
    </li>`;
  }).join("");
}

// ---------- Hồ sơ khách ----------
const sheetState = { customerId: null, confirmDeliver: null, notice: "" };
function openCustomer(id, notice) {
  sheetState.customerId = id; sheetState.confirmDeliver = null; sheetState.notice = notice || "";
  renderSheet();
  $("sheet").hidden = false;
}
function historyRow(c, o) {
  const kg = kgOf(o);
  let status, cls = "";
  if (o.status === "cancelled") { status = t("history.cancelled", { date: fmtDate(o.cancelledOn) }); cls = "cancelled"; }
  else if (o.status === "pending") {
    const confirm = sheetState.confirmDeliver === c.id + "|" + o.no;
    status = `${t("history.pending", { date: fmtDate(o.date) })}
      <button type="button" class="${confirm ? "primary" : "secondary"} deliver-btn" data-act="deliver" data-c="${c.id}" data-no="${o.no}">${t(confirm ? "history.deliverConfirm" : "history.deliver")}</button>`;
    cls = "pending";
  } else if (o.paid >= o.total) {
    status = t("history.paid", { n: daysBetween(o.date, o.paidFullOn || o.date) }); cls = "paid";
  } else {
    const over = o.due < D.today;
    status = t(over ? "history.owingOverdue" : "history.owing", { amount: money(o.total - o.paid), n: daysBetween(o.date, D.today) })
      + (o.paid ? " · " + t("history.partial", { amount: money(o.paid) }) : "");
    cls = over ? "overdue" : "owing";
  }
  const total = o.status === "delivered" ? o.total : baseTotals(o).total;
  return `<li class="hist ${cls}" data-act="order" data-c="${c.id}" data-no="${o.no}" tabindex="0">
    <div class="hist-top"><span><b>${t("history.order", { no: o.no })}</b> · ${fmtDate(o.date)} · ${t("history.kg", { n: nf.format(kg) })}</span><b class="money">${money(total)}</b></div>
    <div class="hist-status">${status}</div>
    ${o.adjustments.length ? `<div class="small muted">${t("history.adjusted", { n: o.adjustments.length, amount: money(o.adjGoods + o.adjSurcharge) })}</div>` : ""}
    ${o.shippingCost ? `<div class="small muted">${t("history.shipping", { amount: money(o.shippingCost) })}</div>` : ""}</li>`;
}
function renderSheet() {
  const c = findC(sheetState.customerId);
  const st = statusOf(c), r = rateFor(c), na = t("common.na");
  const orders = c.orders.slice().sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no);
  const pays = c.payments.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const payRow = p => {
    const label = p.kind === "deposit" ? t("profile.depositRow", { date: fmtDate(p.date), method: t("pay.method." + p.method) })
      : t("profile.paymentRow", { date: fmtDate(p.date), method: t("pay.method." + p.method) });
    const extra = p.status === "pending" ? ` · <i>${t("profile.paymentPending", { by: p.by || na })}</i>`
      : p.orderNo ? ` · ${t("profile.paidForOrder", { no: p.orderNo })}` : p.targets && p.targets.length ? ` · ${t("profile.paidChosen", { list: p.targets.map(n => "#" + n).join(", ") })}` : "";
    return `<li><span>${label}${extra}</span><b class="money">${money(p.amount)}</b></li>`;
  };
  const reminders = c.reminders.slice(0, 12);
  $("sheet-body").innerHTML = `
    <div class="sheet-head"><strong>${esc(c.name)}</strong><button type="button" class="link" data-close>${t("customers.close")}</button></div>
    <div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)} · <a href="tel:${digits(c.phone)}">${esc(c.phone)}</a>
      · <button type="button" class="link inline" data-act="editc" data-c="${c.id}">${t("profile.edit")}</button></div>
    ${badgeHtml(st.badges)}
    ${sheetState.notice ? `<p class="notice">${esc(sheetState.notice)}</p>` : ""}
    <div class="debt-box">
      <div><div class="small muted">${t("customers.debt")}</div>
        <div class="debt-big">${c.debt > 0 ? `<button type="button" class="tap money debt" data-act="detail" data-kind="cdebt" data-c="${c.id}">${money(c.debt)}</button>` : t("customers.noDebt")}</div>
        ${c.debt > 0 ? `<div class="small muted">${t("profile.debtDue")}: <b>${fmtDate(c.debtDue)}</b>${c.promisedPayOn ? " · " + t("profile.promisedPayOn", { date: fmtDate(c.promisedPayOn) }) : ""}</div>` : ""}
        ${c.credit > 0 ? `<div class="small">${t("profile.credit")}: <button type="button" class="tap money" data-act="detail" data-kind="ccredit" data-c="${c.id}">${money(c.credit)}</button> · ${t("profile.creditHint")}</div>` : ""}
        ${c.depositHeld > 0 ? `<div class="small">${t("profile.deposit")}: <b class="money">${money(c.depositHeld)}</b>
          ${c.debt > 0 ? ` · <button type="button" class="link inline" data-act="usedeposit" data-c="${c.id}">${t("profile.useDeposit")}</button>` : ""}</div>` : ""}</div>
      <button type="button" class="primary" data-act="pay" data-c="${c.id}">${t("profile.pay")}</button>
    </div>
    <div class="acts wide">${contactLinks(c)}
      <button type="button" class="act strong" data-act="resp" data-c="${c.id}">${t("today.respond")}</button>
      ${careTarget(c) ? `<button type="button" class="act" data-act="cared" data-c="${c.id}">${t("profile.careDone", { label: careTarget(c).label })}</button>` : ""}
      ${c.debt > 0 ? `<button type="button" class="act" data-act="remind" data-c="${c.id}">${t("today.reminded")}</button>
      <button type="button" class="act" data-act="promise" data-c="${c.id}">${t("today.promise")}</button>` : ""}</div>
    ${stageBlock(c)}
    <div class="block-title">${t("profile.stats")}</div>
    <dl class="kv">
      <dt>${t("profile.kgPerMonth")}</dt><dd>${c.kgPerMonth === null ? na : t("profile.kgPerMonthValue", { n: nf.format(c.kgPerMonth) })}</dd>
      <dt>${t("profile.payAfter")}</dt><dd>${c.payAfter ? t("profile.payAfterValue", { n: c.payAfter.n, k: c.payAfter.k }) : na}</dd>
      <dt>${t("profile.orderCount")}</dt><dd>${c.orderCount}</dd>
      <dt>${t("customers.lastBuy")}</dt><dd>${fmtDate(c.lastBuy)}</dd>
      <dt>${t("customers.cycle")}</dt><dd>${cycleText(st.cycle)} · <button type="button" class="link inline" data-act="editc" data-c="${c.id}" data-focus="ce-cycle">${t("profile.editCycle")}</button></dd>
      <dt>${t("customers.nextBuy")}</dt><dd>${st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next)}</dd>
      <dt>${t("customers.usualProducts")}</dt><dd>${esc(c.usual || na)}</dd>
      <dt>${t("customers.surchargeRate")}</dt><dd>${nf.format(r.rate)}% · ${t(r.source === "customer" ? "customers.surchargeCustom" : "customers.surchargeDefault")}</dd>
      <dt>${t("profile.payDays")}</dt><dd>${t("customers.cycleDays", { n: payDaysOf(c) })}${c.payDays !== null && c.payDays !== undefined ? "" : " · " + t("customers.cycleSource.group")}</dd>
      <dt>${t("customers.owner")}</dt><dd>${esc(c.owner)}</dd>
    </dl>
    <button type="button" class="primary big" data-order="${c.id}">${t("customers.createOrder")}</button>
    <div class="block-title section">${t("profile.history")}</div>
    ${orders.length ? `<p class="muted small">${t("history.tapForDetail")}</p>` : ""}
    <ul class="hist-list">${orders.length ? orders.map(o => historyRow(c, o)).join("") : `<li class="muted small">${t("profile.historyEmpty")}</li>`}</ul>
    <div class="block-title section">${t("profile.payments")}</div>
    <ul class="pay-list">${pays.length ? pays.map(payRow).join("") : `<li class="muted small">${t("profile.paymentsEmpty")}</li>`}</ul>
    <div class="block-title section">${t("profile.reminders")}</div>
    <ul class="pay-list">${reminders.length ? reminders.map(x => `<li class="contact"><span>${fmtDate(x.date)} ${x.hm} · <b>${t("remind.kind." + x.kind)}</b> · ${t("channel." + (x.channel || "call"))}${x.outcome ? " · <b>" + t("outcome." + x.outcome) + "</b>" + (x.lostReason ? ": " + esc(x.lostReason) : "") : ""}${x.say ? " · “" + esc(x.say) + "”" : ""}${x.promisedOn ? " · " + t("today.promisedOn", { date: fmtDate(x.promisedOn) }) : ""}
      ${x.note ? `<br><span class="small">${t("profile.said")}: ${esc(x.note)}</span>` : ""}${x.next ? `<br><span class="small">${t("profile.nextStep")}: ${esc(x.next)}</span>` : ""}${x.callOn ? `<br><span class="small">${t("profile.nextCall", { date: fmtDate(x.callOn) })}</span>` : ""}</span><span class="muted small">${esc(x.by || c.owner)}</span></li>`).join("")
      : `<li class="muted small">${t("profile.remindersEmpty")}</li>`}</ul>
    <div class="block-title section">${t("profile.log")}</div>
    <ul class="pay-list">${c.log.length ? c.log.map(x => `<li><span>${esc(x.text)}</span><span class="muted small">${esc(x.at.slice(11))} ${fmtDate(x.at.slice(0, 10))}</span></li>`).join("")
      : `<li class="muted small">${t("profile.logEmpty")}</li>`}</ul>`;
}

// Khối "Khách mới, chăm sóc" trong hồ sơ: giai đoạn, nguồn, người giới thiệu, nhu cầu, ngày đám, liên hệ, lịch chăm.
function stageBlock(c) {
  const stg = stageOf(c), na = t("common.na"), cs = contactStats(c);
  const referred = D.customers.filter(x => x.referredBy === c.id);
  const ref = findC(c.referredBy);
  const info = `<dl class="kv">
      <dt>${t("profile.stage")}</dt><dd><span class="badge stage-${stg}">${t("stage." + stg)}</span>${stg === "lost" ? " · " + t("profile.lostReason", { reason: esc(c.lostReason || na) }) : ""}</dd>
      <dt>${t("profile.job")}</dt><dd>${esc(c.job || na)}</dd>
      <dt>${t("profile.address")}</dt><dd>${esc(c.address || na)}</dd>
      <dt>${t("profile.source")}</dt><dd>${esc(sourceText(c))}</dd>
      <dt>${t("profile.referredBy")}</dt><dd>${ref ? `<button type="button" class="link inline" data-act="open" data-c="${ref.id}">${esc(ref.name)}</button>` : esc(referrerText(c))}</dd>
      ${referred.length ? `<dt>${t("profile.referred")}</dt><dd>${referred.map(x => `<button type="button" class="link inline" data-act="open" data-c="${x.id}">${esc(x.name)}</button>`).join(", ")}</dd>` : ""}
      ${c.group === "event" ? `<dt>${t("profile.eventDate")}</dt><dd>${c.eventDate ? fmtDate(c.eventDate) : na}</dd>` : ""}
      <dt>${t("profile.need")}</dt><dd>${esc(c.need || na)}</dd>
      <dt>${t("profile.interest")}</dt><dd>${c.interest ? esc(productOf(c.interest).name) : na}</dd>
      <dt>${t("profile.firstContact")}</dt><dd>${fmtDate(cs.first)}</dd>
      <dt>${t("profile.contacts")}</dt><dd>${t("profile.contactsValue", { n: cs.total, call: cs.by.call, zalo: cs.by.zalo, fb: cs.by.facebook, shop: cs.by.shop })}</dd>
      <dt>${t("profile.nextCallLabel")}</dt><dd>${c.nextCallOn ? fmtDate(c.nextCallOn) : stg === "prospect" && !cs.total ? t("profile.notCalled") : na}</dd></dl>
    ${stg === "lost" ? `<button type="button" class="secondary" data-act="reopen" data-c="${c.id}">${t("profile.reopen")}</button>` : ""}`;
  const steps = careSteps(c);
  const care = steps.length ? `<div class="small muted">${c.group === "event" ? t("profile.careTitleEvent", { date: fmtDate(c.eventDate) }) : t("profile.careTitle", { date: fmtDate(c.lastBuy) })}</div><ul class="care-steps">${steps.map(x => {
    const st = x.doneOn ? "done" : x.due > D.today ? "later" : stepMissed(x) ? "missed" : "due";
    return `<li class="${st}"><b>${esc(x.label)}</b> · ${fmtDate(x.due)} · ${t("profile.care." + st, { date: fmtDate(x.doneOn) })}</li>`;
  }).join("")}</ul>` : "";
  return `<div class="block-title">${t("profile.newTitle")} <button type="button" class="link inline" data-act="editc" data-c="${c.id}" data-focus="ce-source">${t("profile.edit")}</button></div>${info}${care}`;
}

// ---------- Chi tiết đơn: sửa, hủy, điều chỉnh, sửa hạn trả, phiếu ----------
const odState = { c: null, no: null, confirmCancel: false, notice: "" };
function openOrder(cid, no, notice) {
  Object.assign(odState, { c: cid, no: +no, confirmCancel: false, notice: notice || "" });
  renderOrderDetail();
  $("odetail").hidden = false;
}
function renderOrderDetail() {
  const c = findC(odState.c), o = c.orders.find(x => x.no === odState.no);
  const ft = finalTotals(o), delivered = o.status === "delivered";
  const lines = o.lines.map((l, i) => {
    const p = productOf(l.sku), left = lineLeft(o, i);
    return `<tr><td>${esc(p.name)}${left !== l.qty ? `<div class="small muted">${t("od.lineLeft", { n: nf.format(left), unit: unitText(p.unit) })}</div>` : ""}</td>
      <td>${nf.format(l.qty)} ${unitText(p.unit)}</td><td class="money">${nf.format(l.price)}</td><td class="money">${nf.format(Math.round(l.qty * l.price))}</td></tr>`;
  }).join("");
  const adjs = o.adjustments.map(a => `<li><span><b>${t("adj.kind." + a.kind)}</b> · ${esc(productOf(o.lines[a.line].sku).name)} ${nf.format(a.qty)} ${unitText(productOf(o.lines[a.line].sku).unit)}${a.kind === "wrong" ? " → " + esc(productOf(a.newSku).name) : ""}
      <div class="small muted">${esc(a.reason)} · ${t("adj.evidence." + a.evidence)}${a.evidenceNote ? ": " + esc(a.evidenceNote) : ""} · ${t("adj.approvedBy", { by: a.by, date: fmtDate(a.date) })}</div></span>
      <b class="money">${money(a.goods + a.surcharge)}</b></li>`).join("");
  const due = delivered && o.paid < o.total
    ? `<div class="row"><span>${t("slip.due")}</span><span><input id="od-due" type="date" value="${o.due}" class="inline-date"> <button type="button" class="link inline" data-act="savedue">${t("od.saveDue")}</button></span></div>`
    : delivered ? `<div class="row"><span>${t("slip.due")}</span><span>${fmtDate(o.due)}</span></div>` : "";
  const state = o.status === "cancelled" ? t("od.state.cancelled", { date: fmtDate(o.cancelledOn) })
    : o.status === "pending" ? t("od.state.pending", { date: fmtDate(o.date) }) : t("od.state.delivered", { at: o.deliveredAt.split(" ")[1] + " · " + fmtDate(o.date), by: o.deliveredBy });
  $("odetail-body").innerHTML = `
    <div class="sheet-head"><strong>${t("history.order", { no: o.no })} · ${esc(c.name)}</strong><button type="button" class="link" data-act="closeod">${t("customers.close")}</button></div>
    <p class="small muted">${state}</p>
    ${odState.notice ? `<p class="notice">${esc(odState.notice)}</p>` : ""}
    <table class="slip-table"><thead><tr><th>${t("slip.product")}</th><th>${t("slip.qty")}</th><th>${t("slip.price")}</th><th>${t("slip.amount")}</th></tr></thead><tbody>${lines}</tbody></table>
    <div class="slip-sum">
      <div class="row"><span>${t("order.goodsTotal")}</span><span class="money">${money(ft.baseGoods)}</span></div>
      <div class="row"><span>${t("order.surchargeAmount")} (${nf.format(o.rate)}%)</span><span class="money">${money(ft.baseSurcharge)}</span></div>
      ${o.adjustments.length ? `<div class="row"><span>${t("od.adjTotal")}</span><span class="money">${money(ft.adjGoods)} · ${money(ft.adjSurcharge)}</span></div>` : ""}
      <div class="row grand"><span>${t(o.adjustments.length ? "od.totalAfter" : "order.grandTotal")}</span><span class="money">${money(ft.total)}</span></div>
      ${delivered ? `<div class="row"><span>${t("od.paid")}</span><span class="money">${money(o.paid)}</span></div>
        <div class="row"><span>${t("od.left")}</span><b class="money${o.total - o.paid > 0 ? " debt" : ""}">${money(Math.max(0, o.total - o.paid))}</b></div>` : ""}
      ${due}
      ${o.shippingCost ? `<div class="row small muted"><span>${t("order.shippingCost")}</span><span class="money">${money(o.shippingCost)}</span></div>` : ""}
    </div>
    ${o.adjustments.length ? `<div class="block-title section">${t("od.adjustments")}</div><ul class="pay-list">${adjs}</ul>` : ""}
    <div class="stack section">
      ${delivered ? `<button type="button" class="secondary" data-act="slip">${t("od.slip")}</button>
        <button type="button" class="secondary" data-act="adjust">${t("od.adjust")}</button>
        <p class="muted small">${t("od.lockedHint")}</p>` : ""}
      ${o.status === "pending" ? `<button type="button" class="secondary" data-act="editorder">${t("od.edit")}</button>
        <button type="button" class="${odState.confirmCancel ? "danger" : "secondary"}" data-act="cancelorder">${t(odState.confirmCancel ? "od.cancelConfirm" : "od.cancel")}</button>
        <p class="muted small">${t("od.cancelHint")}</p>` : ""}
    </div>`;
}
function cancelOrder() {
  if (!odState.confirmCancel) { odState.confirmCancel = true; renderOrderDetail(); return; }
  const c = findC(odState.c), o = c.orders.find(x => x.no === odState.no);
  o.status = "cancelled"; o.cancelledOn = D.today;
  logC(c, t("log.cancel", { no: o.no }));
  odState.confirmCancel = false;
  rerenderOpen(c);
  openOrder(c.id, o.no, t("od.cancelled", { no: o.no }));
}
function saveDue() {
  const c = findC(odState.c), o = c.orders.find(x => x.no === odState.no), v = $("od-due").value;
  if (!v || v < o.date) { odState.notice = t("od.dueInvalid"); renderOrderDetail(); return; }
  logC(c, t("log.due", { no: o.no, from: fmtDate(o.due), to: fmtDate(v) }));
  o.due = v;
  rerenderOpen(c);
  odState.notice = t("od.dueSaved", { date: fmtDate(v) }); renderOrderDetail();
}

// ---------- Ghi điều chỉnh (giao thiếu, giao nhầm, trả hàng) ----------
function openAdjust() {
  const c = findC(odState.c), o = c.orders.find(x => x.no === odState.no);
  $("adj-title").textContent = t("adj.title", { no: o.no });
  $("adj-line").innerHTML = o.lines.map((l, i) => `<option value="${i}">${esc(productOf(l.sku).name)} · ${t("adj.lineLeft", { n: nf.format(lineLeft(o, i)), unit: unitText(productOf(l.sku).unit) })}</option>`).join("");
  $("adj-newsku").innerHTML = D.products.filter(p => p.active).map(p => `<option value="${p.sku}">${esc(p.name)}</option>`).join("");
  $("adj-kind").value = "short"; $("adj-qty").value = ""; $("adj-reason").value = ""; $("adj-evidence").value = "photo"; $("adj-evnote").value = "";
  $("adj-error").hidden = true;
  updateAdjPreview();
  $("adj").hidden = false;
}
function adjCompute() {
  const c = findC(odState.c), o = c.orders.find(x => x.no === odState.no);
  const kind = $("adj-kind").value, line = +$("adj-line").value, qty = Math.round((Number($("adj-qty").value) || 0) * 1000) / 1000;
  const l = o.lines[line];
  let goods = -Math.round(qty * l.price), newPrice = null;
  if (kind === "wrong") { newPrice = priceFor(c, $("adj-newsku").value, o.date).price; goods += Math.round(qty * newPrice); }
  return { c, o, kind, line, qty, goods, surcharge: surchargeOf(goods, o.rate), newPrice, left: lineLeft(o, line) };
}
function updateAdjPreview() {
  const x = adjCompute();
  $("adj-newsku-row").hidden = x.kind !== "wrong";
  $("adj-hint").textContent = t("adj.hint." + x.kind);
  $("adj-preview").innerHTML = x.qty > 0
    ? `<div class="row"><span>${t("adj.goods")}</span><span class="money">${money(x.goods)}</span></div>
       <div class="row"><span>${t("adj.surcharge", { rate: nf.format(x.o.rate) })}</span><span class="money">${money(x.surcharge)}</span></div>
       <div class="row grand"><span>${t("adj.total")}</span><span class="money">${money(x.goods + x.surcharge)}</span></div>
       ${x.kind === "wrong" ? `<div class="small muted">${t("adj.newPrice", { price: money(x.newPrice) })}</div>` : ""}`
    : `<p class="muted small">${t("adj.enterQty")}</p>`;
}
function submitAdjust(e) {
  e.preventDefault();
  const x = adjCompute(), reason = $("adj-reason").value.trim();
  const err = x.qty <= 0 ? t("adj.err.qty") : x.qty > x.left ? t("adj.err.tooMuch", { n: nf.format(x.left) })
    : x.kind === "wrong" && $("adj-newsku").value === x.o.lines[x.line].sku ? t("adj.err.sameSku") : !reason ? t("adj.err.reason") : "";
  if (err) { $("adj-error").textContent = err; $("adj-error").hidden = false; return; }
  x.o.adjustments.push({ kind: x.kind, line: x.line, qty: x.qty, newSku: x.kind === "wrong" ? $("adj-newsku").value : null,
    goods: x.goods, surcharge: x.surcharge, reason, evidence: $("adj-evidence").value, evidenceNote: $("adj-evnote").value.trim(), by: ME(), date: D.today });
  logC(x.c, t("log.adjust", { kind: t("adj.kind." + x.kind), no: x.o.no, amount: money(x.goods + x.surcharge) }));
  $("adj").hidden = true;
  rerenderOpen(x.c);
  openOrder(x.c.id, x.o.no, t("adj.done", { amount: money(x.goods + x.surcharge), debt: money(x.c.debt) }));
}

// ---------- Khách đã trả / tiền cọc / chọn tay khoản nợ ----------
function openPay(id) {
  const c = findC(id);
  $("pay").dataset.id = id;
  $("pay-owing").textContent = money(c.debt);
  $("pay-kind").value = c.debt > 0 ? "pay" : "deposit";
  $("pay-amount").value = c.debt > 0 ? c.debt : "";
  $("pay-method").value = "cash";
  $("pay-date").value = D.today; $("pay-date").max = D.today;
  $("pay-target").value = "fifo";
  $("pay-orders").innerHTML = c.owing.map(o => `<label class="check small"><input type="checkbox" value="${o.no}"><span>${t("pay.orderRow", { no: o.no, date: fmtDate(o.date), left: money(o.total - o.paid) })}</span></label>`).join("");
  $("pay-error").hidden = true;
  updatePayForm();
  $("pay").hidden = false;
}
function updatePayForm() {
  const c = findC($("pay").dataset.id), kind = $("pay-kind").value, amount = int($("pay-amount").value);
  $("pay-target-row").hidden = kind !== "pay" || !c.owing.length;
  $("pay-orders").hidden = $("pay-target").value !== "choose" || kind !== "pay";
  $("pay-kind-hint").textContent = t("pay.kindHint." + kind);
  const extra = kind === "pay" ? amount - c.debt : 0;
  $("pay-extra").hidden = extra <= 0;
  if (extra > 0) $("pay-extra").textContent = t("pay.extraHint", { amount: money(extra) });
}
function submitPay(e) {
  e.preventDefault();
  const c = findC($("pay").dataset.id), kind = $("pay-kind").value, amount = int($("pay-amount").value);
  if (amount <= 0) { $("pay-error").textContent = t("pay.invalid"); $("pay-error").hidden = false; return; }
  const targets = kind === "pay" && $("pay-target").value === "choose"
    ? [...$("pay-orders").querySelectorAll("input:checked")].map(i => +i.value) : [];
  if (kind === "pay" && $("pay-target").value === "choose" && !targets.length) { $("pay-error").textContent = t("pay.chooseOne"); $("pay-error").hidden = false; return; }
  const before = c.credit;
  c.payments.push(kind === "deposit"
    ? { id: ++payId, date: $("pay-date").value || D.today, amount, method: $("pay-method").value, kind: "deposit", used: 0, status: "confirmed" }
    : { id: ++payId, date: $("pay-date").value || D.today, amount, method: $("pay-method").value, kind: "pay", targets, status: "confirmed" });
  derive(c);
  $("pay").hidden = true;
  const msg = kind === "deposit" ? t("pay.depositDone", { amount: money(amount), held: money(c.depositHeld) })
    : c.debt <= 0 && c.credit > before ? t("pay.doneCredit", { amount: money(amount), credit: money(c.credit) })
    : t("pay.done", { amount: money(amount), left: money(c.debt) });
  logC(c, kind === "deposit" ? t("log.deposit", { amount: money(amount) }) : t("log.pay", { amount: money(amount) }));
  rerenderOpen(c);
  if ($("sheet").hidden || sheetState.customerId !== c.id) toast(msg); else { sheetState.notice = msg; renderSheet(); }
}
// Trừ tiền cọc vào nợ: dùng phần cọc còn lại, tối đa bằng số đang nợ, đơn cũ nhất trước.
function useDeposit(c) {
  let need = c.debt, used = 0;
  c.payments.filter(p => p.kind === "deposit" && p.amount > p.used).forEach(p => {
    const x = Math.min(need, p.amount - p.used); if (x <= 0) return;
    p.used += x; need -= x; used += x;
  });
  if (!used) return;
  c.payments.push({ id: ++payId, date: D.today, amount: used, method: "deposit", kind: "pay", status: "confirmed" });
  logC(c, t("log.useDeposit", { amount: money(used) }));
  derive(c);
  sheetState.notice = t("profile.depositUsed", { amount: money(used), left: money(c.debt) });
  rerenderOpen(c);
}

// ---------- Đã giao ----------
function markDelivered(c, o) {
  o.status = "delivered";
  o.deliveredAt = D.today + " " + nowHM();
  o.deliveredBy = ME();
  o.date = D.today;
  o.due = addDays(D.today, payDaysOf(c));
  derive(c);
}
function deliverTap(cid, no) {
  const key = cid + "|" + no, c = findC(cid), o = c.orders.find(x => x.no === +no);
  if (sheetState.confirmDeliver !== key) { sheetState.confirmDeliver = key; sheetState.notice = ""; rerenderOpen(c); return; }
  sheetState.confirmDeliver = null;
  markDelivered(c, o);
  const msg = t("history.delivered", { no: o.no, time: nowHM(), total: money(o.total), due: fmtDate(o.due) });
  rerenderOpen(c);
  if (!$("sheet").hidden && sheetState.customerId === c.id) { sheetState.notice = msg; renderSheet(); } else toast(msg);
}

// ---------- Phiếu giao hàng ----------
function openSlip(c, o) {
  const [d, hm] = o.deliveredAt.split(" ");
  const left = Math.max(0, o.total - o.paid);
  const status = left <= 0 ? t("slip.paidFull") : o.paid > 0 ? t("slip.paidPart", { paid: money(o.paid), left: money(left) }) : t("slip.unpaid");
  $("slip-body").innerHTML = `
    <div class="slip" id="slip-paper">
      <div class="slip-title">${t("slip.title")}</div>
      <div class="slip-shop">${t("slip.shop")}</div>
      <dl class="kv slip-kv">
        <dt>${t("slip.no")}</dt><dd><b>#${o.no}</b></dd>
        <dt>${t("slip.customer")}</dt><dd>${esc(c.name)}</dd>
        <dt>${t("slip.place")}</dt><dd>${esc(o.place || t("common.na"))}</dd>
        <dt>${t("slip.deliveredAt")}</dt><dd><b>${hm} · ${fmtDate(d)}</b></dd>
        <dt>${t("slip.deliveredBy")}</dt><dd>${esc(o.deliveredBy)}</dd>
      </dl>
      <table class="slip-table"><thead><tr><th>${t("slip.product")}</th><th>${t("slip.qty")}</th><th>${t("slip.price")}</th><th>${t("slip.amount")}</th></tr></thead>
        <tbody>${o.lines.map(l => `<tr><td>${esc(productOf(l.sku).name)}</td><td>${nf.format(l.qty)} ${unitText(productOf(l.sku).unit)}</td>
          <td class="money">${nf.format(l.price)}</td><td class="money">${nf.format(Math.round(l.qty * l.price))}</td></tr>`).join("")}
          ${o.adjustments.map(a => `<tr class="adj"><td colspan="3">${t("adj.kind." + a.kind)}: ${esc(productOf(o.lines[a.line].sku).name)} ${nf.format(a.qty)}${a.kind === "wrong" ? " → " + esc(productOf(a.newSku).name) : ""}</td><td class="money">${nf.format(a.goods)}</td></tr>`).join("")}</tbody></table>
      <div class="slip-sum">
        <div class="row"><span>${t("order.goodsTotal")}</span><span class="money">${money(o.goods)}</span></div>
        <div class="row"><span>${t("order.surchargeAmount")} (${nf.format(o.rate)}%)</span><span class="money">${money(o.surcharge)}</span></div>
        <div class="row grand"><span>${t("order.grandTotal")}</span><span class="money">${money(o.total)}</span></div>
        <div class="row"><span>${t("slip.due")}</span><span>${fmtDate(o.due)}</span></div>
        <div class="row"><span>${t("slip.paidStatus")}</span><span><b>${status}</b></span></div>
      </div>
    </div>
    <p class="muted small center">${t("slip.hint")}</p>
    <button type="button" class="secondary" data-close-slip>${t("slip.close")}</button>`;
  $("slip").hidden = false;
}

// ---------- Sửa thông tin khách ----------
function openEditCustomer(id, focus) {
  const c = findC(id);
  $("cedit").dataset.id = id;
  $("ce-name").value = c.name; $("ce-phone").value = c.phone;
  $("ce-group").innerHTML = D.groups.map(g => `<option value="${g.id}"${g.id === c.group ? " selected" : ""}>${esc(g.name)}</option>`).join("");
  $("ce-area").value = c.area || ""; $("ce-address").value = c.address || ""; $("ce-job").value = c.job || ""; $("ce-place").value = c.deliveryPlace && c.deliveryPlace !== "N/A" ? c.deliveryPlace : "";
  $("ce-paydays").value = c.payDays ?? ""; $("ce-paydays").placeholder = t("cedit.groupDefault", { n: groupOf(c).payDays });
  $("ce-rate").value = c.surchargeRate ?? ""; $("ce-rate").placeholder = t("cedit.defaultRate", { n: nf.format(D.defaultSurchargeRate) });
  $("ce-cycle").value = c.cycleOverride ?? "";
  const auto = cycleOf(Object.assign({}, c, { cycleOverride: null }));
  $("ce-cycle-hint").textContent = t("cedit.cycleHint", { auto: cycleText(auto) });
  $("ce-source").innerHTML = sourceOptions(c.source); $("ce-source-note").value = c.sourceNote || ""; $("ce-source-note-row").hidden = c.source !== "other";
  fillNames(); $("ce-ref").value = c.referredBy ? referrerText(c) : ""; $("ce-need").value = c.need || "";
  $("ce-event").value = c.eventDate || ""; $("ce-event-row").hidden = c.group !== "event";
  $("ce-interest").innerHTML = `<option value="">${t("common.na")}</option>` + D.products.map(p => `<option value="${p.sku}"${p.sku === c.interest ? " selected" : ""}>${esc(p.name)}</option>`).join("");
  $("ce-invoice").checked = c.invoice.need; $("ce-inv-name").value = c.invoice.name; $("ce-inv-tax").value = c.invoice.tax;
  $("ce-inv-rows").hidden = !c.invoice.need;
  $("ce-error").hidden = true;
  $("cedit").hidden = false;
  if (focus && $(focus)) $(focus).focus();
}
function submitEditCustomer(e) {
  e.preventDefault();
  const c = findC($("cedit").dataset.id);
  const name = $("ce-name").value.trim(), phone = $("ce-phone").value.trim();
  const num = (v, max) => v === "" ? null : Number(v);
  const payDays = num($("ce-paydays").value), rate = num($("ce-rate").value), cycle = num($("ce-cycle").value);
  const bad = v => v !== null && (!Number.isFinite(v) || v < 0);
  const err = !name || !phone ? t("cedit.required") : (digits(phone).length < 9 || digits(phone).length > 11) ? t("newCustomer.phoneInvalid")
    : bad(payDays) || bad(cycle) || (cycle !== null && cycle < 1) ? t("cedit.badNumber") : bad(rate) || (rate !== null && rate > 100) ? t("cedit.badRate") : "";
  if (err) { $("ce-error").textContent = err; $("ce-error").hidden = false; return; }
  const next = { name, phone, group: $("ce-group").value, area: $("ce-area").value.trim() || null, address: $("ce-address").value.trim() || null, job: $("ce-job").value.trim() || null, deliveryPlace: $("ce-place").value.trim() || null,
    payDays: payDays === null ? null : Math.round(payDays), surchargeRate: rate, cycleOverride: cycle === null ? null : Math.round(cycle),
    source: $("ce-source").value || null, sourceNote: $("ce-source").value === "other" ? $("ce-source-note").value.trim() || null : null,
    referredBy: resolveReferrer($("ce-ref").value, c.id), need: $("ce-need").value.trim() || null, interest: $("ce-interest").value || null,
    eventDate: $("ce-group").value === "event" ? $("ce-event").value || null : (c.eventDate || null) };
  const labels = { name: "cedit.name", phone: "cedit.phone", group: "cedit.group", area: "cedit.area", address: "profile.address", job: "profile.job", deliveryPlace: "cedit.place",
    payDays: "cedit.payDays", surchargeRate: "cedit.rate", cycleOverride: "cedit.cycle", source: "profile.source", sourceNote: "profile.sourceNote", referredBy: "profile.referredBy", need: "profile.need", interest: "profile.interest", eventDate: "profile.eventDate" };
  const shown = (k, v) => v === null || v === undefined || v === "" ? t("common.na") : k === "group" ? D.groups.find(g => g.id === v).name : k === "interest" ? productOf(v).name : k === "source" ? t("source." + v) : k === "referredBy" ? (findC(v) ? findC(v).name : String(v)) : k === "eventDate" ? fmtDate(v) : String(v);
  const changes = Object.keys(next).filter(k => (c[k] ?? null) !== next[k]);
  changes.forEach(k => logC(c, t("log.edit", { field: t(labels[k]), from: shown(k, c[k]), to: shown(k, next[k]) })));
  Object.assign(c, next);
  const inv = { need: $("ce-invoice").checked, name: $("ce-inv-name").value.trim(), tax: $("ce-inv-tax").value.trim() };
  if (JSON.stringify(inv) !== JSON.stringify(c.invoice)) { logC(c, t("log.invoice")); c.invoice = inv; changes.push("invoice"); }
  $("cedit").hidden = true;
  rerenderOpen(c);
  openCustomer(c.id, changes.length ? t("cedit.saved", { n: changes.length }) : t("cedit.noChange"));
}

// ---------- Màn nhập đơn (mới hoặc sửa đơn chưa giao) ----------
function newOrder(customerId) {
  state.order = { editNo: null, customerId: customerId || null, lines: [], deliveryDate: D.today, deliveryPlace: "", shippingPayer: "na", shippingCost: null,
    rateOverride: null, delivered: true, paidNow: false, paidAmount: null };
  if (customerId) applyCustomerToOrder();
}
function editOrder(cid, no) {
  const c = findC(cid), o = c.orders.find(x => x.no === +no);
  state.order = { editNo: o.no, customerId: c.id, lines: o.lines.map(l => Object.assign({ source: "edited" }, l)), deliveryDate: o.date,
    deliveryPlace: o.place || "", shippingPayer: o.shippingPayer || "na", shippingCost: o.shippingCost, rateOverride: o.rateEdited ? o.rate : null,
    delivered: false, paidNow: false, paidAmount: null };
  $("odetail").hidden = true; $("sheet").hidden = true;
  show("order");
}
function applyCustomerToOrder() {
  const o = state.order, c = findC(o.customerId);
  if (c.deliveryPlace && c.deliveryPlace !== "N/A") o.deliveryPlace = c.deliveryPlace;
  o.rateOverride = null;
  o.lines.forEach(l => { if (l.source !== "edited") Object.assign(l, priceFor(c, l.sku)); });
}
function totals() {
  const o = state.order, c = findC(o.customerId);
  const goods = o.lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const base = rateFor(c);
  const rate = o.rateOverride !== null ? o.rateOverride : base.rate;
  const source = o.rateOverride !== null ? "order" : base.source;
  const surcharge = surchargeOf(goods, rate);
  const payDays = c ? payDaysOf(c) : null;
  const due = payDays !== null && o.deliveryDate ? addDays(o.deliveryDate, payDays) : null;
  return { goods, rate, source, surcharge, total: goods + surcharge, payDays, due };
}
// Tìm khách ngay trên màn Nhập đơn: hiện tối đa 6 khách khớp nhất.
function orderResults() {
  if (!state.orderQ.trim()) return "";
  const list = D.customers.filter(c => matches(c, state.orderQ));
  return list.length ? list.slice(0, 6).map(c => pickerCard(c)).join("") + (list.length > 6 ? `<li class="muted small">${t("order.moreResults", { n: list.length - 6 })}</li>` : "")
    : `<li class="muted small">${t("picker.empty")}</li>`;
}
function renderOrder() {
  if (!state.order) newOrder(null);
  const o = state.order, c = findC(o.customerId);
  $("order-title").textContent = o.editNo ? t("order.editTitle", { no: o.editNo }) : t("order.title");
  $("order-edit-bar").hidden = !o.editNo;
  $("order-customer").innerHTML = c
    ? `<div class="chosen"><div><div class="card-name">${esc(c.name)}</div><div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)}</div></div>
       ${o.editNo ? "" : `<button type="button" class="link" id="pick-customer">${t("order.changeCustomer")}</button>`}</div>`
    : `<input id="order-search" class="search" type="search" autocomplete="off" placeholder="${esc(t("customers.searchPlaceholder"))}" value="${esc(state.orderQ)}">
       <ul id="order-results" class="cards compact">${orderResults()}</ul>
       <button type="button" class="secondary" id="pick-customer">${t("order.pickCustomer")}</button>`;
  $("product-buttons").innerHTML = D.products.filter(p => p.active).map(p => {
    const pr = priceFor(c, p.sku);
    const inOrder = o.lines.some(l => l.sku === p.sku);
    const sub = pr.source === "none" ? t("common.na") : money(pr.price) + "/" + unitText(p.unit);
    return `<button type="button" class="product-btn${inOrder ? " in-order" : ""}" data-sku="${p.sku}">${esc(p.name)}<small>${sub}</small></button>`;
  }).join("");
  $("order-lines").innerHTML = o.lines.length ? o.lines.map((l, i) => {
    const p = productOf(l.sku), step = p.unit === "piece" ? 1 : 0.5;
    const src = l.source === "promised" ? t("order.priceSource.promised", { date: fmtDate(l.date) }) : t("order.priceSource." + l.source);
    return `<li class="line">
      <div class="line-head"><span>${esc(p.name)}</span><button type="button" class="link" data-remove="${i}">${t("order.remove")}</button></div>
      <div class="line-grid">
        <div><div class="small muted">${t("order.qty")} (${unitText(p.unit)})</div>
          <div class="stepper"><button type="button" data-step="${i}" data-d="-${step}">−</button>
          <input type="number" inputmode="decimal" step="${step}" min="0" value="${l.qty}" data-qty="${i}">
          <button type="button" data-step="${i}" data-d="${step}">+</button></div></div>
        <div><div class="small muted">${t("order.unitPrice")}</div>
          <input class="price" type="number" inputmode="numeric" step="1000" min="0" value="${l.price}" data-price="${i}">
          <div class="price-source${l.source === "promised" ? " promised" : ""}">${src}</div></div>
      </div>
      <div class="line-amount">${t("order.lineAmount")}: <b class="money">${money(Math.round(l.qty * l.price))}</b></div>
    </li>`;
  }).join("") : `<li class="muted small">${t("order.noLines")}</li>`;
  $("delivered-now").checked = o.delivered;
  $("paid-now").checked = o.paidNow;
  $("paid-now").disabled = !o.delivered;
  $("paid-now-row").classList.toggle("disabled", !o.delivered);
  $("paid-amount-row").hidden = !(o.delivered && o.paidNow);
  $("delivery-date").disabled = o.delivered;
  $("delivery-date").value = o.deliveryDate;
  $("delivery-place").value = o.deliveryPlace;
  $("shipping-payer").value = o.shippingPayer;
  $("shipping-cost-row").hidden = o.shippingPayer !== "shop";
  $("shipping-cost").value = o.shippingCost === null ? "" : o.shippingCost;
  $("save-order").textContent = o.editNo ? t("order.saveEdit") : t("order.save");
  renderTotals();
}
function renderTotals() {
  const o = state.order, c = findC(o.customerId);
  const tt = totals();
  if (document.activeElement !== $("surcharge-rate")) $("surcharge-rate").value = tt.rate;
  if (document.activeElement !== $("paid-amount")) $("paid-amount").value = o.paidAmount === null ? tt.total : o.paidAmount;
  $("surcharge-source").textContent = t("order.surchargeRateSource." + tt.source);
  $("totals").innerHTML = `
    <div class="row"><span>${t("order.goodsTotal")}</span><b class="money" id="goods-total">${money(tt.goods)}</b></div>
    <div class="row"><span>${t("order.surchargeAmount")} (${nf.format(tt.rate)}%)</span><b class="money" id="surcharge-total">${money(tt.surcharge)}</b></div>
    <div class="row grand"><span>${t("order.grandTotal")}</span><span class="money" id="grand-total">${money(tt.total)}</span></div>
    <div class="due">${t("order.dueDate")}: <b>${fmtDate(tt.due)}</b>${tt.payDays !== null ? " · " + t("order.dueDateHint", { n: tt.payDays }) : ""}</div>`;
  const ok = !!c && o.lines.some(l => l.qty > 0);
  $("save-order").disabled = !ok;
  $("save-hint").textContent = ok ? "" : t("order.saveDisabled");
}
function saveOrder() {
  const tt = totals();
  const o = state.order, c = findC(o.customerId);
  if (o.delivered && o.paidNow && o.paidAmount !== null && o.paidAmount <= 0) { toast(t("order.paidInvalid")); return; }
  const lines = o.lines.filter(l => l.qty > 0).map(l => ({ sku: l.sku, qty: l.qty, price: l.price }));
  let rec;
  if (o.editNo) {
    rec = c.orders.find(x => x.no === o.editNo);
    logC(c, t("log.editOrder", { no: rec.no, from: money(baseTotals(rec).total), to: money(tt.total) }));
    Object.assign(rec, { date: o.deliveryDate, place: o.deliveryPlace || null, shippingPayer: o.shippingPayer,
      shippingCost: o.shippingPayer === "shop" ? o.shippingCost : null, lines, rate: tt.rate, rateEdited: o.rateOverride !== null });
  } else {
    rec = { no: D.nextOrderNo++, date: o.deliveryDate, status: "pending", deliveredAt: null, deliveredBy: null, place: o.deliveryPlace || null,
      shippingPayer: o.shippingPayer, shippingCost: o.shippingPayer === "shop" ? o.shippingCost : null, lines, rate: tt.rate,
      rateEdited: o.rateOverride !== null, due: null, adjustments: [] };
    c.orders.push(rec);
  }
  let paid = 0, before = c.credit;
  if (o.delivered) {
    markDelivered(c, rec);
    if (o.paidNow) {
      paid = o.paidAmount === null ? rec.total : o.paidAmount;
      c.payments.push({ id: ++payId, date: D.today, amount: paid, method: "cash", kind: "pay", orderNo: rec.no, status: "confirmed" });
      derive(c);
    }
  } else derive(c);
  renderCustomers();
  let msg;
  if (!o.delivered) msg = t(o.editNo ? "order.saved.edited" : "order.saved.pending", { date: fmtDate(rec.date) });
  else if (!o.paidNow) msg = t("order.saved.debt", { total: money(rec.total), due: fmtDate(rec.due) });
  else {
    const left = rec.total - rec.paid;
    msg = left > 0 ? t("order.saved.paidPart", { paid: money(paid), left: money(left), due: fmtDate(rec.due) }) : t("order.saved.paid", { total: money(rec.total) });
    const extra = paid - rec.total;
    if (extra > 0) {
      const toCredit = Math.max(0, Math.min(extra, c.credit - before));
      if (extra - toCredit > 0) msg += " " + t("order.saved.extraOld", { amount: money(extra - toCredit) });
      if (toCredit > 0) msg += " " + t("order.saved.extraCredit", { amount: money(toCredit) });
    }
  }
  $("saved-body").innerHTML = `
    <h2>${t(o.editNo ? "order.saved.titleEdit" : "order.saved.titleNo", { no: rec.no })}</h2>
    <p>${msg}</p>
    <p class="muted small">${t("order.saved.note")}</p>
    <div class="stack">
      ${o.delivered ? `<button type="button" class="secondary" data-slip-saved="${c.id}|${rec.no}">${t("order.saved.viewSlip")}</button>` : ""}
      <button type="button" class="primary big" data-again>${t("order.saved.newOrder")}</button>
      <button type="button" class="secondary" data-tocustomers>${t("order.saved.backToCustomers")}</button>
    </div>`;
  $("saved").hidden = false;
}

// ---------- chọn khách, thêm khách mới ----------
function openPicker() { $("picker-search").value = ""; showPickerList(); renderPicker(""); $("picker").hidden = false; }
function pickerCard(c, extra) {
  const isNew = c.isNew ? ` <span class="badge new">${t("newCustomer.badge")}</span>` : "";
  return `<li class="card" data-pick="${c.id}"><div class="card-name">${esc(c.name)}${isNew}</div>
    <div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)} · ${esc(c.phone)}${extra ? " · <b>" + extra + "</b>" : ""}</div></li>`;
}
function renderPicker(q) {
  const list = D.customers.filter(c => matches(c, q));
  $("picker-list").innerHTML = list.length ? list.map(c => pickerCard(c)).join("") : `<li class="muted small">${t("picker.empty")}</li>`;
}
function showPickerList() { $("picker-main").hidden = false; $("new-customer").hidden = true; }
const ncState = { confirmed: false };
function levenshtein(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
function similarName(a, b) {
  const x = normalize(a).replace(/[^a-z0-9]+/g, " ").trim(), y = normalize(b).replace(/[^a-z0-9]+/g, " ").trim();
  if (!x || !y) return false;
  if (x === y) return true;
  const generic = new Set(["nha", "hang", "quan", "cua", "dai", "ly", "cho", "tiem", "quay", "co", "chi", "anh", "ba", "cong", "ty", "khach", "le", "online"]);
  const core = s => s.split(" ").filter(w => !generic.has(w));
  const cx = core(x), cy = core(y);
  if (cx.length && cy.length) {
    const [small, big] = cx.length <= cy.length ? [cx, cy] : [cy, cx];
    if ((small.length >= 2 || small.join("").length >= 5) && small.every(w => big.includes(w))) return true;
  }
  if (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))) return true;
  return levenshtein(x, y) <= 2;
}
function findDuplicates(name, phone) {
  const p = digits(phone), out = [];
  D.customers.forEach(c => {
    const reasons = [];
    if (p.length >= 9 && digits(c.phone) === p) reasons.push(t("newCustomer.dupSamePhone"));
    if (name.trim() && similarName(name, c.name)) reasons.push(t("newCustomer.dupSimilarName"));
    if (reasons.length) out.push({ c, reasons });
  });
  return out;
}
function openNewCustomer() {
  $("nc-name").value = $("picker-search").value.trim();
  $("nc-phone").value = "";
  $("nc-group").innerHTML = `<option value="">${t("newCustomer.pickGroup")}</option>` + D.groups.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join("");
  $("picker-main").hidden = true; $("new-customer").hidden = false;
  ncState.confirmed = false;
  updateNewCustomerWarning();
  $("nc-name").focus();
}
function updateNewCustomerWarning() {
  ncState.confirmed = false;
  $("nc-error").hidden = true;
  const dups = findDuplicates($("nc-name").value, $("nc-phone").value);
  if (!dups.length) { $("nc-warning").hidden = true; $("nc-save").textContent = t("newCustomer.save"); return; }
  $("nc-warning").innerHTML = `<b>${t("newCustomer.dupTitle")}</b>
    <ul class="cards compact">${dups.map(d => pickerCard(d.c, d.reasons.join(", "))).join("")}</ul>
    <p class="small">${t("newCustomer.dupHint")}</p>`;
  $("nc-warning").hidden = false;
  $("nc-save").textContent = t("newCustomer.saveAnyway");
}
function submitNewCustomer(e) {
  e.preventDefault();
  const name = $("nc-name").value.trim(), phone = $("nc-phone").value.trim(), group = $("nc-group").value;
  const err = !name || !phone || !group ? t("newCustomer.required") : (digits(phone).length < 9 || digits(phone).length > 11) ? t("newCustomer.phoneInvalid") : "";
  if (err) { $("nc-error").textContent = err; $("nc-error").hidden = false; return; }
  if (findDuplicates(name, phone).length && !ncState.confirmed) { ncState.confirmed = true; $("nc-warning").scrollIntoView({ block: "nearest" }); return; }
  const n = D.customers.filter(c => c.isNew).length + 1;
  const c = { id: "KH-MOI" + n, name, group, phone, area: null, owner: ME(), manualCycle: null, surchargeRate: null, payDays: null,
    deliveryPlace: null, promised: {}, isNew: true, orders: [], payments: [], reminders: [], log: [], promisedPayOn: null, cycleOverride: null,
    invoice: { need: false, name: "", tax: "" }, reconciled: null };
  D.customers.push(c);
  derive(c);
  selectCustomerForOrder(c.id);
}
function selectCustomerForOrder(id) {
  state.order.customerId = id;
  applyCustomerToOrder();
  $("picker").hidden = true; showPickerList();
  renderOrder(); renderCustomers();
}

// Người giới thiệu: chọn tên khách có sẵn (lưu mã khách) hoặc gõ tên người ngoài danh sách (lưu chữ).
function fillNames() { $("cust-names").innerHTML = D.customers.map(c => `<option value="${esc(c.name)}">`).join(""); }
function resolveReferrer(v, selfId) {
  v = v.trim(); if (!v) return null;
  const c = D.customers.find(x => x.name === v && x.id !== selfId); return c ? c.id : v;
}
function sourceOptions(sel) { return `<option value="">${t("common.na")}</option>` + SOURCES.map(k => `<option value="${k}"${k === sel ? " selected" : ""}>${t("source." + k)}</option>`).join(""); }
// ---------- Thêm khách tiềm năng ----------
const leadState = { confirmed: false };
function openLead() {
  ["lead-name", "lead-phone", "lead-area", "lead-address", "lead-job", "lead-source-note", "lead-need", "lead-ref", "lead-event"].forEach(id => { $(id).value = ""; });
  $("lead-source").innerHTML = sourceOptions(""); fillNames(); updateLeadRows();
  $("lead-group").innerHTML = `<option value="">${t("newCustomer.pickGroup")}</option>` + D.groups.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join("");
  $("lead-interest").innerHTML = `<option value="">${t("common.na")}</option>` + D.products.filter(p => p.active).map(p => `<option value="${p.sku}">${esc(p.name)}</option>`).join("");
  $("lead-owner").innerHTML = [t("newCustomer.owner"), "Sales A", "Sales B"].map(o => `<option>${esc(o)}</option>`).join("");
  $("lead-call").value = D.today; $("lead-call").min = D.today;
  leadState.confirmed = false; updateLeadWarning();
  $("lead").hidden = false; $("lead-name").focus();
}
function updateLeadRows() {
  $("lead-source-note-row").hidden = $("lead-source").value !== "other";
  $("lead-ref-row").hidden = $("lead-source").value !== "referral";
  $("lead-event-row").hidden = $("lead-group").value !== "event";
}
function updateLeadWarning() {
  leadState.confirmed = false; $("lead-error").hidden = true;
  const dups = findDuplicates($("lead-name").value, $("lead-phone").value);
  $("lead-warning").hidden = !dups.length;
  if (dups.length) $("lead-warning").innerHTML = `<b>${t("newCustomer.dupTitle")}</b><ul class="cards compact">${dups.map(d => pickerCard(d.c, d.reasons.join(", "))).join("")}</ul><p class="small">${t("newCustomer.dupHint")}</p>`;
}
function submitLead(e) {
  e.preventDefault();
  const name = $("lead-name").value.trim(), phone = $("lead-phone").value.trim(), group = $("lead-group").value, call = $("lead-call").value;
  const err = !name || !phone || !group ? t("newCustomer.required") : (digits(phone).length < 9 || digits(phone).length > 11) ? t("newCustomer.phoneInvalid")
    : call && call < D.today ? t("resp.badDate") : !$("lead-source").value ? t("lead.needSource") : "";
  if (err) { $("lead-error").textContent = err; $("lead-error").hidden = false; return; }
  if (findDuplicates(name, phone).length && !leadState.confirmed) { leadState.confirmed = true; $("lead-warning").scrollIntoView({ block: "nearest" }); return; }
  const n = D.customers.filter(c => c.id.startsWith("KH-TN")).length + 1;
  const c = { id: "KH-TN" + pad2(n), name, group, phone, area: $("lead-area").value.trim() || null, address: $("lead-address").value.trim() || null, job: $("lead-job").value.trim() || null, owner: $("lead-owner").value, manualCycle: null, surchargeRate: null, payDays: null,
    deliveryPlace: null, promised: {}, isNew: true, orders: [], payments: [], reminders: [], log: [], promisedPayOn: null, cycleOverride: null,
    invoice: { need: false, name: "", tax: "" }, reconciled: null, source: $("lead-source").value, sourceNote: $("lead-source").value === "other" ? $("lead-source-note").value.trim() || null : null,
    referredBy: $("lead-source").value === "referral" ? resolveReferrer($("lead-ref").value) : null, need: $("lead-need").value.trim() || null,
    interest: $("lead-interest").value || null, nextCallOn: call && call > D.today ? call : null, firstContactOn: D.today,
    eventDate: group === "event" ? $("lead-event").value || null : null, leadStatus: null };
  logC(c, t("log.lead"));
  D.customers.push(c); derive(c);
  $("lead").hidden = true;
  renderStageFilters(); renderCustomers();
  openCustomer(c.id, t("lead.saved", { name }));
}

// ---------- Xuất danh sách khách tiềm năng ra Excel (file CSV mở bằng Excel) ----------
function leadRows() {
  const head = ["export.id", "export.name", "export.phone", "export.group", "export.job", "export.address", "export.area", "export.source", "export.referredBy", "export.need", "export.interest",
    "export.owner", "export.status", "export.lostReason", "export.firstContact", "export.lastContact", "export.daysSince", "export.contacts", "export.calls", "export.lastChannel",
    "export.lastSay", "export.lastNote", "export.nextCall", "export.eventDate"].map(k => t(k));
  const rows = D.customers.filter(c => ["prospect", "lost"].includes(stageOf(c))).map(c => {
    const cs = contactStats(c), last = c.reminders.slice().sort((a, b) => (b.date + b.hm).localeCompare(a.date + a.hm))[0];
    return [c.id, c.name, c.phone, groupOf(c).name, c.job || "", c.address || "", c.area || "", sourceText(c), c.referredBy ? referrerText(c) : "", c.need || "", c.interest ? productOf(c.interest).name : "",
      c.owner, t("stage." + stageOf(c)), c.lostReason || "", fmtDate(cs.first), fmtDate(cs.last), cs.last ? daysBetween(cs.last, D.today) : "", cs.total, cs.by.call, last ? t("channel." + (last.channel || "call")) : "",
      last && last.say ? last.say : "", last && last.note ? last.note : "", c.nextCallOn ? fmtDate(c.nextCallOn) : "", c.eventDate ? fmtDate(c.eventDate) : ""];
  });
  return [head].concat(rows);
}
function exportLeads() {
  const cell = v => { const x = String(v === null || v === undefined ? "" : v); return /[",\n;]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  const rows = leadRows(), csv = "﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = t("export.file", { date: D.today });
  document.body.appendChild(a); a.click(); a.remove();
  toast(t("export.done", { n: rows.length - 1 }));
}

// ---------- Công nợ ----------
function renderDebts() {
  const rows = [];
  D.customers.forEach(c => c.owing.forEach(o => rows.push({ c, o, days: daysBetween(o.date, D.today), left: o.total - o.paid })));
  rows.sort((a, b) => b.days - a.days);
  const total = rows.reduce((s, r) => s + r.left, 0), overdue = rows.filter(r => r.o.due < D.today).reduce((s, r) => s + r.left, 0);
  const pending = []; D.customers.forEach(c => c.payments.filter(p => p.status === "pending").forEach(p => pending.push({ c, p })));
  const checks = D.checkItems || [];
  $("debts-body").innerHTML = `
    <div class="stat-row">
      <div class="stat"><div class="small muted">${t("debts.total")}</div><button type="button" class="tap stat-num debt" data-act="detail" data-kind="alldebt">${money(total)}</button>
        <div class="small muted">${t("debts.totalHint", { n: new Set(rows.map(r => r.c.id)).size })}</div></div>
      <div class="stat"><div class="small muted">${t("debts.overdue")}</div><div class="stat-num red">${money(overdue)}</div>
        <div class="small muted">${t("debts.overdueHint")}</div></div></div>
    <div class="block"><div class="block-title">${t("debts.list")}</div>
      <ul class="tasks">${rows.map(r => `<li class="task" data-act="order" data-c="${r.c.id}" data-no="${r.o.no}" tabindex="0">
        <div class="task-top"><span><b>${esc(r.c.name)}</b> · ${t("history.order", { no: r.o.no })}</span><b class="money debt">${money(r.left)}</b></div>
        <div class="small ${r.o.due < D.today ? "red" : "muted"}">${t("debts.row", { n: r.days, date: fmtDate(r.o.date), due: fmtDate(r.o.due) })}${r.c.promisedPayOn ? " · " + t("profile.promisedPayOn", { date: fmtDate(r.c.promisedPayOn) }) : ""}${r.o.paid ? " · " + t("history.partial", { amount: money(r.o.paid) }) : ""}</div></li>`).join("")
        || `<li class="muted small">${t("debts.none")}</li>`}</ul></div>
    <div class="block"><div class="block-title">${t("debts.pending")} <span class="count">${pending.length}</span></div>
      <p class="muted small">${t("debts.pendingHint")}</p>
      <ul class="pay-list">${pending.map(x => `<li><span>${esc(x.c.name)} · ${fmtDate(x.p.date)} · ${t("pay.method." + x.p.method)} · ${esc(x.p.by)}</span><b class="money">${money(x.p.amount)}</b></li>`).join("") || `<li class="muted small">${t("debts.pendingNone")}</li>`}</ul></div>
    <div class="block"><div class="block-title">${t("debts.check")} <span class="count">${checks.length}</span></div>
      <p class="muted small">${t("debts.checkHint")}</p>
      <ul class="pay-list">${checks.map(x => `<li><span>${esc(findC(x.customerId).name)} · ${fmtDate(x.arisen)} · ${esc(x.note)}</span><b class="money">${money(x.amount)}</b></li>`).join("") || `<li class="muted small">${t("debts.checkNone")}</li>`}</ul></div>`;
}

// ---------- Báo cáo tổng hợp (phần Giao) + bộ đếm doanh thu năm ----------
const report = { period: "month", anchor: null };
function rangeOf(period, a) {
  const [y, m] = a.split("-").map(Number);
  if (period === "day") return [a, a];
  if (period === "week") { const wd = (parseDate(a).getUTCDay() + 6) % 7; const f = addDays(a, -wd); return [f, addDays(f, 6)]; }
  if (period === "month") { const f = `${y}-${pad2(m)}-01`; const n = m === 12 ? `${y + 1}-01-01` : `${y}-${pad2(m + 1)}-01`; return [f, addDays(n, -1)]; }
  if (period === "quarter") { const qm = Math.floor((m - 1) / 3) * 3 + 1; const f = `${y}-${pad2(qm)}-01`;
    const nm = qm + 3 > 12 ? `${y + 1}-01-01` : `${y}-${pad2(qm + 3)}-01`; return [f, addDays(nm, -1)]; }
  return [`${y}-01-01`, `${y}-12-31`];
}
function shiftAnchor(period, a, dir) { const [from, to] = rangeOf(period, a); return dir < 0 ? addDays(from, -1) : addDays(to, 1); }
function periodLabel(period, a) {
  const [from, to] = rangeOf(period, a), [y, m] = a.split("-").map(Number);
  if (period === "day") return t("report.label.day", { d: fmtDate(a) });
  if (period === "week") return t("report.label.week", { from: fmtDate(from).slice(0, 5), to: fmtDate(to) });
  if (period === "month") return t("report.label.month", { m, y });
  if (period === "quarter") return t("report.label.quarter", { q: Math.floor((m - 1) / 3) + 1, y });
  return t("report.label.year", { y });
}
function deliveredIn(from, to) {
  const out = []; D.customers.forEach(c => c.orders.forEach(o => { if (o.status === "delivered" && o.date >= from && o.date <= to) out.push({ c, o }); }));
  return out.sort((a, b) => a.o.date.localeCompare(b.o.date));
}
function revenueCard() {
  const r = revenue(), pct = v => nf.format(Math.round(v / D.settings.milestone * 1000) / 10);
  const bar = v => `<div class="rank-bar${v >= r.warnAt ? " warn" : ""}"><span style="width:${Math.min(100, Math.max(1, v / D.settings.milestone * 100))}%"></span></div>`;
  return `<div class="block${r.warn ? " alert" : ""}"><div class="block-title">${t("revenue.title", { y: r.year })}</div>
    <div class="row"><span>${t("revenue.goods")}</span><button type="button" class="tap money" data-act="detail" data-kind="revenue">${money(r.goods)}</button></div>${bar(r.goods)}
    <div class="small muted">${t("revenue.pct", { p: pct(r.goods) })}</div>
    <div class="row"><span>${t("revenue.withSur")}</span><b class="money">${money(r.withSur)}</b></div>${bar(r.withSur)}
    <div class="small muted">${t("revenue.pct", { p: pct(r.withSur) })}</div>
    <p class="small muted">${t("revenue.basis", { milestone: money(D.settings.milestone), pct: D.settings.warnPct, warnAt: money(r.warnAt) })}</p>
    ${r.warn ? `<p class="small"><b>${t("today.taxTitle")}</b></p>` : ""}</div>`;
}
function renderReport() {
  if (!report.anchor) report.anchor = D.today;
  $("report-periods").innerHTML = ["day", "week", "month", "quarter", "year"].map(p =>
    `<button type="button" class="chip${report.period === p ? " active" : ""}" data-period="${p}">${t("report.period." + p)}</button>`).join("");
  $("report-label").textContent = periodLabel(report.period, report.anchor);
  const [from, to] = rangeOf(report.period, report.anchor);
  $("report-next").disabled = to >= D.today;
  const list = deliveredIn(from, to);
  const byC = {}, byP = {}; let kg = 0, ship = 0, shipN = 0;
  list.forEach(({ c, o }) => {
    if (o.shippingCost) { ship += o.shippingCost; shipN++; }
    const q = kgOf(o); kg += q; byC[c.id] = (byC[c.id] || 0) + q;
    o.lines.forEach((l, i) => { if (productOf(l.sku).unit === "kg") byP[l.sku] = (byP[l.sku] || 0) + lineLeft(o, i); });
    o.adjustments.filter(a => a.kind === "wrong" && productOf(a.newSku).unit === "kg").forEach(a => { byP[a.newSku] = (byP[a.newSku] || 0) + a.qty; });
  });
  const kgFmt = v => nf.format(Math.round(v * 10) / 10) + " " + t("unit.kg");
  const stats = `<div class="stat-row">
      <div class="stat"><div class="small muted">${t("report.delivered")}</div><button type="button" class="tap stat-num" data-act="detail" data-kind="period">${kgFmt(kg)}</button>
        <div class="small muted">${t("report.orders", { n: list.length })} · ${t("report.customersCount", { n: Object.keys(byC).length })}</div></div>
      <div class="stat na"><div class="small muted">${t("report.received")}</div><div class="stat-num">${t("common.na")}</div>
        <div class="small muted">${t("report.receivedNA")}</div></div></div>`;
  if (!list.length) { $("report-body").innerHTML = `${stats}<p class="muted">${t("report.empty")}</p>${revenueCard()}`; return; }
  const cs = Object.entries(byC).sort((a, b) => b[1] - a[1]), ps = Object.entries(byP).sort((a, b) => b[1] - a[1]);
  const max = cs[0][1] || 1, share = v => kg ? Math.round(v / kg * 1000) / 10 : 0;
  $("report-body").innerHTML = `${stats}
    <div class="block"><div class="block-title">${t("report.byCustomer")}</div>
      <ol class="rank">${cs.map(([id, q], i) => `<li><div class="rank-top"><span><span class="n">${i + 1}.</span>${esc(findC(id).name)}</span><b>${kgFmt(q)}</b></div>
        <div class="rank-bar"><span style="width:${Math.max(3, q / max * 100)}%"></span></div></li>`).join("")}</ol></div>
    <div class="block"><div class="block-title">${t("report.byProduct")}</div>
      <table class="prod-table"><thead><tr><th>${t("report.colProduct")}</th><th>${t("report.colDelivered")}</th><th>${t("report.colReceived")}</th></tr></thead>
      <tbody>${ps.map(([sku, q], i) => `<tr><td>${esc(productOf(sku).name)}${i === 0 ? `<span class="badge top">${t("report.top")}</span>` : ""}
        <div class="small muted">${t("report.share", { p: nf.format(share(q)) })}</div></td><td><b>${kgFmt(q)}</b></td><td class="muted">${t("common.na")}</td></tr>`).join("")}</tbody></table></div>
    <div class="block"><div class="block-title">${t("report.shipping")}</div>
      <div>${shipN ? `<button type="button" class="tap" data-act="detail" data-kind="shipping">${t("report.shippingValue", { amount: money(ship), n: shipN })}</button>` : `<span class="muted">${t("report.shippingNone")}</span>`}</div></div>
    <p class="muted small">${t("report.basis")}</p>
    ${revenueCard()}`;
}

// ---------- Đối chiếu theo tuần ----------
const recon = { anchor: null, bad: null };
function renderRecon() {
  if (!recon.anchor) recon.anchor = D.today;
  const [from, to] = rangeOf("week", recon.anchor);
  $("recon-label").textContent = periodLabel("week", recon.anchor);
  $("recon-next").disabled = to >= D.today;
  const pays = []; D.customers.forEach(c => c.payments.forEach(p => { if (p.status === "confirmed" && p.method !== "deposit" && p.date >= from && p.date <= to) pays.push({ c, p }); }));
  const sum = m => pays.filter(x => x.p.method === m).reduce((s, x) => s + x.p.amount, 0);
  const cash = sum("cash"), transfer = sum("transfer"), saved = D.recon[from];
  const diffText = (app, real) => real === null || real === undefined || real === "" ? "" : Number(real) === app ? `<span class="ok">${t("recon.match")}</span>`
    : `<span class="red">${t("recon.diff", { amount: money(Number(real) - app) })}</span>`;
  const debtors = D.customers.filter(c => c.debt > 0).sort((a, b) => b.debt - a.debt);
  $("recon-body").innerHTML = `
    <div class="block"><div class="block-title">${t("recon.cashTitle")}</div>
      <p class="muted small">${t("recon.cashHint")}</p>
      <div class="row"><span>${t("recon.transferApp")}</span><button type="button" class="tap money" data-act="detail" data-kind="weekpay" data-m="transfer">${money(transfer)}</button></div>
      <label class="field"><span>${t("recon.bank")}</span><input id="recon-bank" type="number" inputmode="numeric" min="0" step="1000" value="${saved ? saved.bank ?? "" : ""}"></label>
      <div class="small" id="recon-bank-diff">${diffText(transfer, saved && saved.bank)}</div>
      <div class="row"><span>${t("recon.cashApp")}</span><button type="button" class="tap money" data-act="detail" data-kind="weekpay" data-m="cash">${money(cash)}</button></div>
      <label class="field"><span>${t("recon.cashReal")}</span><input id="recon-cash" type="number" inputmode="numeric" min="0" step="1000" value="${saved ? saved.cash ?? "" : ""}"></label>
      <div class="small" id="recon-cash-diff">${diffText(cash, saved && saved.cash)}</div>
      <button type="button" class="primary big" data-act="reconsave">${t("recon.save")}</button>
      ${saved ? `<p class="small muted">${t("recon.savedAt", { at: saved.at, by: saved.by })}</p>` : ""}</div>
    <div class="block"><div class="block-title">${t("recon.debtTitle")}</div>
      <p class="muted small">${t("recon.debtHint")}</p>
      <ul class="tasks">${debtors.map(c => `<li class="task">
        <div class="task-top"><button type="button" class="link name" data-act="open" data-c="${c.id}">${esc(c.name)}</button><b class="money debt">${money(c.debt)}</b></div>
        ${c.reconciled ? `<div class="small ${c.reconciled.ok ? "ok" : "red"}">${t(c.reconciled.ok ? "recon.okAt" : "recon.badAt", { date: fmtDate(c.reconciled.date), note: c.reconciled.note })}</div>` : `<div class="small muted">${t("recon.notYet")}</div>`}
        ${recon.bad === c.id ? `<label class="field"><span>${t("recon.badPrompt")}</span><input id="recon-note" type="text" autocomplete="off"></label>
          <div class="acts"><button type="button" class="act strong" data-act="reconbadsave" data-c="${c.id}">${t("recon.badSave")}</button>
          <button type="button" class="act" data-act="reconbadcancel">${t("pay.cancel")}</button></div>`
        : `<div class="acts"><button type="button" class="act" data-act="reconok" data-c="${c.id}">${t("recon.ok")}</button>
          <button type="button" class="act" data-act="reconbad" data-c="${c.id}">${t("recon.bad")}</button></div>`}</li>`).join("") || `<li class="muted small">${t("debts.none")}</li>`}</ul></div>`;
}
function reconSave() {
  const [from] = rangeOf("week", recon.anchor);
  const v = id => $(id).value === "" ? null : int($(id).value);
  D.recon[from] = { bank: v("recon-bank"), cash: v("recon-cash"), at: fmtDate(D.today) + " " + nowHM(), by: ME() };
  renderRecon();
  toast(t("recon.saved"));
}
function reconCustomer(c, ok) {
  let note = "";
  if (!ok) { note = ($("recon-note") ? $("recon-note").value : "").trim(); if (!note) { toast(t("recon.badNeedNote")); return; } }
  recon.bad = null;
  c.reconciled = { date: D.today, ok, note };
  logC(c, ok ? t("log.reconOk", { amount: money(c.debt) }) : t("log.reconBad", { amount: money(c.debt), note }));
  renderRecon();
}

// ---------- Cài đặt (chỉ chủ) ----------
const settingsState = { group: null };
function renderSettings() {
  if (!settingsState.group) settingsState.group = D.groups[0].id;
  const g = settingsState.group;
  $("settings-body").innerHTML = `
    <div class="block"><div class="block-title">${t("settings.products")}</div>
      <p class="muted small">${t("settings.productsHint")}</p>
      <ul class="set-list">${D.products.map(p => `<li class="${p.active ? "" : "off"}">
        <input type="text" value="${esc(p.name)}" data-pname="${p.sku}" aria-label="${t("settings.productName")}">
        <span class="small muted">${esc(p.sku)} · ${unitText(p.unit)}</span>
        <button type="button" class="link" data-act="ptoggle" data-sku="${p.sku}">${t(p.active ? "settings.hide" : "settings.show")}</button></li>`).join("")}</ul>
      <div class="add-row">
        <input id="np-sku" type="text" placeholder="${t("settings.newSku")}" autocomplete="off">
        <input id="np-name" type="text" placeholder="${t("settings.newName")}" autocomplete="off">
        <select id="np-unit"><option value="kg">${unitText("kg")}</option><option value="piece">${unitText("piece")}</option></select>
        <button type="button" class="secondary" data-act="padd">${t("settings.add")}</button></div>
      <p id="np-error" class="error small" hidden></p></div>
    <div class="block"><div class="block-title">${t("settings.prices")}</div>
      <p class="muted small">${t("settings.pricesHint", { date: fmtDate(D.today) })}</p>
      <div class="chips">${D.groups.map(x => `<button type="button" class="chip${x.id === g ? " active" : ""}" data-act="pgroup" data-g="${x.id}">${esc(x.name)}</button>`).join("")}</div>
      <ul class="set-list">${D.products.filter(p => p.active).map(p => { const cur = priceFor({ group: g, promised: {} }, p.sku);
        return `<li><span>${esc(p.name)}</span><input type="number" inputmode="numeric" min="0" step="1000" value="${cur.source === "none" ? "" : cur.price}" placeholder="${t("common.na")}" data-price-sku="${p.sku}">
          <span class="small muted">/${unitText(p.unit)}</span></li>`; }).join("")}</ul>
      <button type="button" class="primary" data-act="psave">${t("settings.savePrices")}</button></div>
    <div class="block"><div class="block-title">${t("settings.groups")}</div>
      <p class="muted small">${t("settings.groupsHint")}</p>
      <table class="prod-table"><thead><tr><th>${t("settings.group")}</th><th>${t("settings.cycle")}</th><th>${t("settings.payDays")}</th></tr></thead>
      <tbody>${D.groups.map(x => `<tr><td>${esc(x.name)}</td>
        <td><input class="num" type="number" min="1" inputmode="numeric" value="${x.defaultCycleDays ?? ""}" placeholder="${t("common.na")}" data-gcycle="${x.id}"></td>
        <td><input class="num" type="number" min="0" inputmode="numeric" value="${x.payDays}" data-gpay="${x.id}"></td></tr>`).join("")}</tbody></table>
      <button type="button" class="primary" data-act="gsave">${t("settings.saveGroups")}</button></div>
    <div class="block"><div class="block-title">${t("settings.money")}</div>
      <label class="field"><span>${t("settings.defaultRate")}</span><input id="set-rate" type="number" min="0" max="100" step="0.1" inputmode="decimal" value="${D.defaultSurchargeRate}"></label>
      <label class="field"><span>${t("settings.milestone")}</span><input id="set-milestone" type="number" min="1" step="1000000" inputmode="numeric" value="${D.settings.milestone}"></label>
      <label class="field"><span>${t("settings.warnPct")}</span><input id="set-warn" type="number" min="1" max="100" inputmode="numeric" value="${D.settings.warnPct}"></label>
      <label class="field"><span>${t("settings.todayLimit")}</span><input id="set-tlimit" type="number" min="3" max="100" inputmode="numeric" value="${D.settings.todayLimit}"></label>
      <label class="field"><span>${t("settings.hideDays")}</span><input id="set-hide" type="number" min="0" max="30" inputmode="numeric" value="${D.settings.hideDays}"></label>
      <label class="field"><span>${t("settings.longAgo")}</span><input id="set-longago" type="number" min="1" step="0.1" inputmode="decimal" value="${D.longAgoFactor}"></label>
      <p class="muted small">${t("settings.moneyHint")}</p>
      <button type="button" class="primary" data-act="msave">${t("settings.saveMoney")}</button></div>
    <div class="block"><div class="block-title">${t("settings.care")}</div>
      <label class="field"><span>${t("settings.careDays")}</span><input id="set-care" type="text" inputmode="numeric" value="${D.settings.careDays.join(", ")}"></label>
      <p class="muted small">${t("settings.careHint")}</p>
      <button type="button" class="primary" data-act="csave">${t("settings.careSave")}</button></div>
    <div class="block"><div class="block-title">${t("settings.eventCare")}</div>
      <div class="row"><span>${t("settings.evBefore")}</span><input id="set-ev-before" class="num" type="number" min="1" max="60" inputmode="numeric" value="${D.settings.eventCare.before}"></div>
      <div class="row"><span>${t("settings.evAfter")}</span><input id="set-ev-after" class="num" type="number" min="1" max="10" inputmode="numeric" value="${D.settings.eventCare.after}"></div>
      <div class="row"><span>${t("settings.evReferral")}</span><input id="set-ev-ref" class="num" type="number" min="2" max="60" inputmode="numeric" value="${D.settings.eventCare.referral}"></div>
      <label class="field"><span>${t("settings.evSeason")}</span><input id="set-ev-season" type="text" inputmode="numeric" placeholder="dd/mm" value="${D.settings.eventCare.season.slice(3)}/${D.settings.eventCare.season.slice(0, 2)}"></label>
      <p class="muted small">${t("settings.evHint")}</p>
      <button type="button" class="primary" data-act="esave">${t("settings.evSave")}</button></div>
    <p class="muted small">${t("settings.later")}</p>`;
}
function settingsAction(act, el) {
  if (act === "ptoggle") { const p = productOf(el.dataset.sku); p.active = !p.active; toast(t(p.active ? "settings.shown" : "settings.hidden", { name: p.name })); }
  if (act === "padd") {
    const sku = $("np-sku").value.trim().toUpperCase(), name = $("np-name").value.trim();
    const err = !sku || !name ? t("settings.newRequired") : !/^[A-Z0-9-]{2,20}$/.test(sku) ? t("settings.skuInvalid") : D.products.some(p => p.sku === sku) ? t("settings.skuTaken") : "";
    if (err) { $("np-error").textContent = err; $("np-error").hidden = false; return; }
    D.products.push({ sku, name, unit: $("np-unit").value, active: true });
    toast(t("settings.added", { name }));
  }
  if (act === "pgroup") settingsState.group = el.dataset.g;
  if (act === "psave") {
    let n = 0;
    document.querySelectorAll("[data-price-sku]").forEach(i => {
      if (i.value === "") return;
      const sku = i.dataset.priceSku, v = int(i.value), cur = priceFor({ group: settingsState.group, promised: {} }, sku);
      if (cur.source !== "none" && cur.price === v) return;
      D.priceList = D.priceList.filter(r => !(r.group === settingsState.group && r.sku === sku && r.from === D.today));
      D.priceList.push({ group: settingsState.group, sku, price: v, from: D.today }); n++;
    });
    toast(n ? t("settings.pricesSaved", { n, date: fmtDate(D.today) }) : t("cedit.noChange"));
  }
  if (act === "gsave") {
    D.groups.forEach(g => {
      const cy = document.querySelector(`[data-gcycle="${g.id}"]`).value, pd = document.querySelector(`[data-gpay="${g.id}"]`).value;
      g.defaultCycleDays = cy === "" ? null : Math.max(1, int(cy)); g.payDays = int(pd);
    });
    deriveAll(); renderCustomers(); toast(t("settings.groupsSaved"));
  }
  if (act === "msave") {
    const rate = Number($("set-rate").value), ms = int($("set-milestone").value), warn = int($("set-warn").value), la = Number($("set-longago").value);
    const tl = int($("set-tlimit").value), hd = $("set-hide").value === "" ? NaN : int($("set-hide").value);
    if (!(rate >= 0 && rate <= 100) || ms <= 0 || !(warn >= 1 && warn <= 100) || !(la >= 1) || !(tl >= 3 && tl <= 100) || !(hd >= 0 && hd <= 30)) { toast(t("settings.moneyInvalid")); return; }
    D.defaultSurchargeRate = rate; D.settings.milestone = ms; D.settings.warnPct = warn; D.longAgoFactor = la;
    D.settings.todayLimit = tl; D.settings.hideDays = hd; todayState.shown = null;
    renderCustomers(); toast(t("settings.moneySaved"));
  }
  renderSettings();
}

// ---------- Kịch bản theo nhóm: "Khách nói… → Mình trả lời…" (không xóa, chỉ ẩn) ----------
const scriptState = { g: "debt" };
function renderScripts() {
  const list = D.scripts.filter(x => x.group === scriptState.g);
  $("scripts-body").innerHTML = `
    <div class="chips">${["debt", "buy", "care"].map(g => `<button type="button" class="chip${scriptState.g === g ? " active" : ""}" data-act="scg" data-g="${g}">${t("group." + g)}</button>`).join("")}</div>
    <p class="muted small">${t("scripts.hint")}</p>
    <ul class="script-list">${list.map(x => `<li class="script${x.active === false ? " off" : ""}">
      <label class="field"><span>${t("scripts.say")}</span><input type="text" data-say="${x.id}" value="${esc(x.say)}"></label>
      <label class="field"><span>${t("scripts.reply")}</span><textarea rows="3" data-reply="${x.id}">${esc(x.reply)}</textarea></label>
      <div class="row"><span class="small muted">${x.promise ? t("scripts.promiseFlag") : ""}${x.active === false ? t("scripts.isHidden") : ""}</span>
        <button type="button" class="link" data-act="sctoggle" data-r="${x.id}">${t(x.active === false ? "settings.show" : "settings.hide")}</button></div></li>`).join("")}
      <li class="script other"><b>${t("resp.other")}</b> <span class="small muted">${t("scripts.otherHint")}</span></li></ul>
    <button type="button" class="primary" data-act="scsave">${t("scripts.save")}</button>
    <div class="block"><div class="block-title">${t("scripts.add")}</div>
      <label class="field"><span>${t("scripts.say")}</span><input id="sc-new-say" type="text"></label>
      <label class="field"><span>${t("scripts.reply")}</span><textarea id="sc-new-reply" rows="3"></textarea></label>
      <p id="sc-error" class="error small" hidden></p>
      <button type="button" class="secondary" data-act="scadd">${t("settings.add")}</button></div>`;
}
function scriptsSave() {
  let n = 0;
  D.scripts.filter(x => x.group === scriptState.g).forEach(x => {
    const say = document.querySelector(`[data-say="${x.id}"]`).value.trim(), reply = document.querySelector(`[data-reply="${x.id}"]`).value.trim();
    if (say && (say !== x.say || reply !== x.reply)) { x.say = say; x.reply = reply; n++; }
  });
  toast(n ? t("scripts.saved", { n }) : t("cedit.noChange")); renderScripts();
}
function scriptsAdd() {
  const say = $("sc-new-say").value.trim(), reply = $("sc-new-reply").value.trim();
  if (!say || !reply) { $("sc-error").textContent = t("scripts.required"); $("sc-error").hidden = false; return; }
  D.scripts.push({ id: scriptState.g[0] + "n" + (D.scripts.length + 1), group: scriptState.g, say, reply });
  toast(t("scripts.added", { say })); renderScripts();
}

// ---------- Phân tích phản hồi: đếm loại câu trả lời theo nhóm ----------
const anState = { days: 30 };
function contactsIn(g, days) {
  const from = addDays(D.today, -days + 1), out = [];
  D.customers.forEach(c => c.reminders.forEach(r => { if (KIND_OF[g].includes(r.kind) && r.date >= from && r.date <= D.today) out.push({ c, r }); }));
  return out.sort((a, b) => (b.r.date + b.r.hm).localeCompare(a.r.date + a.r.hm));
}
function renderAnalysis() {
  const groups = ["debt", "buy", "care"].map(g => {
    const all = contactsIn(g, anState.days), withResp = all.filter(x => x.r.resp);
    const cnt = {}; withResp.forEach(x => { cnt[x.r.resp] = (cnt[x.r.resp] || 0) + 1; });
    const rows = Object.keys(cnt).map(id => ({ id, n: cnt[id], say: (D.scripts.find(y => y.id === id) || { say: t("resp.other") }).say })).sort((a, b) => b.n - a.n);
    return `<div class="block"><div class="block-title">${t("group." + g)} <span class="count">${withResp.length}</span></div>
      <p class="small muted">${t("analysis.sub", { all: all.length, resp: withResp.length, none: all.length - withResp.length })}</p>
      ${rows.length ? `<ul class="an-list">${rows.map(x => `<li data-act="detail" data-kind="resp" data-g="${g}" data-r="${x.id}" tabindex="0">
        <div class="row"><span>${esc(x.say)}</span><b>${x.n} · ${Math.round(x.n / withResp.length * 100)}%</b></div>
        <div class="rank-bar"><span style="width:${Math.max(3, x.n / withResp.length * 100)}%"></span></div></li>`).join("")}</ul>` : `<p class="muted small">${t("analysis.empty")}</p>`}</div>`;
  }).join("");
  $("analysis-body").innerHTML = `<div class="chips">${[7, 30, 90].map(d => `<button type="button" class="chip${anState.days === d ? " active" : ""}" data-act="andays" data-d="${d}">${t("analysis.days", { n: d })}</button>`).join("")}</div>
    ${groups}<p class="muted small">${t("analysis.note")}</p>`;
}
function careSave() {
  const raw = $("set-care").value.split(/[,\s]+/).filter(Boolean).map(Number);
  const ok = raw.length >= 1 && raw.length <= 8 && raw.every((d, i) => Number.isInteger(d) && d >= 1 && d <= 365 && (i === 0 || d > raw[i - 1]));
  if (!ok) { toast(t("settings.careInvalid")); return; }
  D.settings.careDays = raw; toast(t("settings.careSaved", { list: raw.join(", ") })); renderSettings();
}

function eventCareSave() {
  const b = int($("set-ev-before").value), a = int($("set-ev-after").value), r = int($("set-ev-ref").value);
  const m = $("set-ev-season").value.trim().match(/^(\d{1,2})\/(\d{1,2})$/);
  const dd = m ? +m[1] : 0, mm = m ? +m[2] : 0, valid = m && mm >= 1 && mm <= 12 && dd >= 1 && dd <= new Date(Date.UTC(2025, mm, 0)).getUTCDate();
  if (!(b >= 1 && b <= 60 && a >= 1 && a <= 10 && r > a && r <= 60 && valid)) { toast(t("settings.evInvalid")); return; }
  D.settings.eventCare = { before: b, after: a, referral: r, season: pad2(mm) + "-" + pad2(dd) };
  toast(t("settings.evSaved", { date: pad2(dd) + "/" + pad2(mm) })); renderSettings();
}
// ---------- Báo cáo khách tiềm năng: nguồn, nhóm khách, thông tin và nội dung trao đổi ----------
// Gồm mọi khách vào từ đầu mối (có ngày liên hệ đầu tiên): đang theo, đã mua, không mua. Lọc theo ngày liên hệ đầu tiên.
const leadRep = { days: null, dim: "cgroup", sel: "all", sort: "new" };
function leadStatus(c) { const s = stageOf(c); return s === "prospect" ? "following" : s === "lost" ? "lost" : "bought"; }
function leadPool() {
  const from = leadRep.days ? addDays(D.today, -leadRep.days + 1) : null;
  return D.customers.filter(c => c.firstContactOn && (!from || c.firstContactOn >= from));
}
function lastContact(c) { return c.reminders.slice().sort((a, b) => (b.date + (b.hm || "")).localeCompare(a.date + (a.hm || "")))[0] || null; }
function leadTable(pool, key, labelOf, dim) {
  const keys = [...new Set(pool.map(key))];
  const rows = keys.map(k => { const list = pool.filter(c => key(c) === k), n = s2 => list.filter(c => leadStatus(c) === s2).length;
    return { k, label: labelOf(k), total: list.length, bought: n("bought"), following: n("following"), lost: n("lost") }; }).sort((a, b) => b.total - a.total);
  const pct = r => r.total ? Math.round(r.bought / r.total * 100) + "%" : t("common.na");
  return `<table class="lr-table"><thead><tr><th>${t("leadrep.col." + dim)}</th><th>${t("leadrep.colTotal")}</th><th>${t("leadrep.colBought")}</th><th>${t("leadrep.colFollowing")}</th><th>${t("leadrep.colLost")}</th><th>${t("leadrep.colRate")}</th></tr></thead>
    <tbody>${rows.map(r => `<tr data-act="lrpick" data-d="${dim}" data-s="${esc(r.k)}" tabindex="0"><td>${esc(r.label)}</td><td><b>${r.total}</b></td><td>${r.bought}</td><td>${r.following}</td><td>${r.lost}</td><td>${pct(r)}</td></tr>`).join("")}</tbody></table>`;
}
function leadRow(c) {
  const na = t("common.na"), last = lastContact(c), st = leadStatus(c);
  const lines = [
    `${esc(c.phone)} · ${esc(c.job || t("leadrep.noJob"))}`,
    `${t("leadrep.address")}: ${esc(c.address || na)}`,
    `<b>${t("leadrep.arisen", { date: fmtDate(c.firstContactOn) })} · ${last ? t("leadrep.lastCall", { date: fmtDate(last.date), n: daysBetween(last.date, D.today) }) : t("leadrep.noCallYet")}</b>`,
    `${t("leadrep.source")}: ${esc(sourceText(c))}${c.referredBy ? " (" + t("leadrep.refBy", { name: esc(referrerText(c)) }) + ")" : ""}`,
    c.need ? `${t("leadrep.need")}: ${esc(c.need)}` : "",
    last ? `${t("leadrep.last", { date: fmtDate(last.date), ch: t("channel." + (last.channel || "call")), n: c.reminders.length })}: <i>“${esc(last.say || na)}”</i>${last.note ? " — " + esc(last.note) : ""}` : t("leadrep.noContact"),
    st === "lost" ? t("profile.lostReason", { reason: esc(c.lostReason || na) }) : st === "following" ? (c.nextCallOn ? t("profile.nextCall", { date: fmtDate(c.nextCallOn) }) : t("leadrep.noNext")) : t("leadrep.boughtN", { n: c.orderCount || c.orders.length })
  ].filter(Boolean);
  return { c, status: st, label: esc(c.name), right: `<span class="badge lr-${st}">${t("sect." + st)}</span>`, sub: lines.join("<br>"), act: `data-act="open" data-c="${c.id}"` };
}
function renderLeadReport() {
  const pool = leadPool(), n = s2 => pool.filter(c => leadStatus(c) === s2).length;
  const days = [30, 90, "all"];
  $("lr-body").innerHTML = `<div class="chips">${days.map(d => `<button type="button" class="chip${(leadRep.days || "all") === d ? " active" : ""}" data-act="lrdays" data-d="${d}">${d === "all" ? t("leadrep.allTime") : t("analysis.days", { n: d })}</button>`).join("")}</div>
    <div class="block"><div class="sum-grid sum-grid3">
      <div class="sum-cell"><span class="small muted">${t("sect.following")}</span><b>${n("following")}</b></div>
      <div class="sum-cell"><span class="small muted">${t("sect.bought")}</span><b>${n("bought")}</b></div>
      <div class="sum-cell"><span class="small muted">${t("sect.lost")}</span><b>${n("lost")}</b></div></div>
      <p class="small muted">${t("leadrep.totalLine", { n: pool.length })}</p></div>
    <div class="block"><div class="block-title">${t("leadrep.bySource")}</div>${pool.length ? leadTable(pool, c => c.source || "none", k => sectionLabel(k, "source"), "source") : `<p class="muted small">${t("detail.empty")}</p>`}</div>
    <div class="block"><div class="block-title">${t("leadrep.byGroup")}</div>${pool.length ? leadTable(pool, c => c.group, k => sectionLabel(k, "cgroup"), "cgroup") : ""}</div>
    <div class="block" id="lr-list"><div class="block-title">${t("leadrep.list")}</div>
      <div class="dim-row"><span class="small muted">${t("leadrep.sortBy")}</span>${["new", "stale"].map(k => `<button type="button" class="chip small-chip${leadRep.sort === k ? " active" : ""}" data-act="lrsort" data-k="${k}">${t(k === "new" ? "leadrep.sortNew" : "leadrep.sortStale")}</button>`).join("")}</div>
      ${groupedList(pool.slice().sort(leadRep.sort === "stale"
        ? (a, b) => ((lastContact(a) || { date: "" }).date).localeCompare((lastContact(b) || { date: "" }).date) || a.firstContactOn.localeCompare(b.firstContactOn)
        : (a, b) => b.firstContactOn.localeCompare(a.firstContactOn)).map(leadRow), ["cgroup", "source", "status", "owner"], null, "leads")}</div>
    <p class="muted small">${t("leadrep.note")}</p>`;
}
// ---------- Tổng hợp xử lý khách theo tuần / tháng ----------
// Đã xử lý: khách có ít nhất một lần liên hệ trong kỳ (theo nhóm việc).
// Tồn đọng chuyển sang kỳ sau: chỉ tính được cho kỳ đang chạy = việc còn trong danh sách Hôm nay chưa làm + khách đã lỡ lịch chăm.
// Kỳ đã qua: tồn đọng là N/A (bản mẫu không lưu ảnh chụp danh sách cuối mỗi ngày; app thật sẽ cần, xem plan.md).
const sumState = { period: "week", anchor: null };
function needSince(x) {
  const c = x.c, r = x.reasons[0];
  if (r.why === "promised") return c.promisedPayOn;
  if (r.why === "overdue" || r.why === "dueToday") return c.debtDue;
  if (r.why === "care") return r.due;
  if (r.why === "rebuy") return r.next;
  if (r.why === "longAgo") return statusOf(c).next || c.lastBuy;
  if (r.why === "callback") return c.nextCallOn;
  return c.nextCallOn || c.firstContactOn || D.today;   // khách tiềm năng
}
function backlogNow() {
  const tk = todayTasks();
  const list = tk.active.filter(x => x.type !== "deliver").map(x => ({ c: x.c, g: x.type, since: needSince(x), why: x.reasons.map(r => reasonText(r, x.c)).join(" · ") }));
  missedList().forEach(({ c, m }) => { if (!list.some(y => y.c === c)) list.push({ c, g: "care", since: m.due, why: t("sum.missedWhy", { label: m.label }) }); });
  return list.sort((a, b) => a.since.localeCompare(b.since));
}
function summaryData(from, to) {
  const end = to < D.today ? to : D.today, out = {};
  ["debt", "buy", "care"].forEach(g => {
    const recs = [];
    D.customers.forEach(c => c.reminders.forEach(r => { if (KIND_OF[g].includes(r.kind) && r.date >= from && r.date <= end) recs.push({ c, r }); }));
    const ids = [...new Set(recs.map(x => x.c.id))];
    out[g] = { contacts: recs.length, handled: ids.map(findC), recs };
  });
  const pays = []; D.customers.forEach(c => c.payments.forEach(p => { if (p.kind === "pay" && p.status === "confirmed" && p.date >= from && p.date <= end) pays.push({ c, p }); }));
  out.debt.extra = t("sum.extraDebt", { n: new Set(pays.map(x => x.c.id)).size, amount: money(pays.reduce((s2, x) => s2 + x.p.amount, 0)) });
  const ordered = new Set(); D.customers.forEach(c => c.orders.forEach(o => { if (o.status !== "cancelled" && o.date >= from && o.date <= end && c.orderCount >= 2) ordered.add(c.id); }));
  out.buy.extra = t("sum.extraBuy", { n: ordered.size });
  const firstBuy = D.customers.filter(c => { const d = c.orders.filter(o => o.status === "delivered").map(o => o.date).sort()[0]; return d && d >= from && d <= end; }).length;
  const lost = out.care.recs.filter(x => x.r.outcome === "lost").length;
  out.care.extra = t("sum.extraCare", { n: firstBuy, lost });
  const current = from <= D.today && D.today <= to;
  out.current = current;
  out.future = from > D.today;
  if (current) {
    const bl = backlogNow();
    ["debt", "buy", "care"].forEach(g => { out[g].backlog = bl.filter(x => x.g === g); });
    out.backlog = bl;
  }
  return out;
}
function renderSummary() {
  if (!sumState.anchor) sumState.anchor = D.today;
  const [from, to] = rangeOf(sumState.period, sumState.anchor), d = summaryData(from, to);
  $("sum-label").textContent = periodLabel(sumState.period, sumState.anchor);
  $("sum-next").disabled = d.current || d.future;
  document.querySelectorAll("#sum-periods [data-sp]").forEach(b => b.classList.toggle("active", b.dataset.sp === sumState.period));
  const handledAll = new Set(["debt", "buy", "care"].flatMap(g => d[g].handled.map(c => c.id))).size;
  const card = g => {
    const x = d[g], bl = x.backlog;
    const old = bl ? bl.filter(y => daysBetween(y.since, D.today) > 7).length : 0;
    return `<div class="block"><div class="block-title"><span class="gtag ${g}">${t("group." + g)}</span></div>
      <div class="sum-grid">
        <button type="button" class="sum-cell" data-act="detail" data-kind="sumdone" data-g="${g}"><span class="small muted">${t("sum.handled")}</span><b>${x.handled.length}</b><span class="small muted">${t("sum.contacts", { n: x.contacts })}</span></button>
        ${bl ? `<button type="button" class="sum-cell${bl.length ? " warn" : ""}" data-act="detail" data-kind="sumback" data-g="${g}"><span class="small muted">${t("sum.backlog")}</span><b>${bl.length}</b><span class="small ${old ? "red" : "muted"}">${t("sum.old", { n: old })}</span></button>`
          : `<div class="sum-cell na"><span class="small muted">${t("sum.backlog")}</span><b>${t("common.na")}</b><span class="small muted">${t(d.future ? "sum.future" : "sum.pastNa")}</span></div>`}
      </div>
      <p class="small muted">${x.extra}</p></div>`;
  };
  const rate = d.current && (handledAll + d.backlog.length) ? Math.round(handledAll / (handledAll + d.backlog.length) * 100) : null;
  $("sum-body").innerHTML = `
    <div class="block${d.current && d.backlog.length ? " alert" : ""}"><div class="block-title">${t("sum.overall")}</div>
      <div class="sum-grid">
        <div class="sum-cell"><span class="small muted">${t("sum.handled")}</span><b>${handledAll}</b><span class="small muted">${t("sum.customers")}</span></div>
        ${d.current ? `<button type="button" class="sum-cell${d.backlog.length ? " warn" : ""}" data-act="detail" data-kind="sumback"><span class="small muted">${t("sum.carry")}</span><b>${d.backlog.length}</b><span class="small muted">${t("sum.customers")}</span></button>`
          : `<div class="sum-cell na"><span class="small muted">${t("sum.carry")}</span><b>${t("common.na")}</b><span class="small muted">${t(d.future ? "sum.future" : "sum.pastNa")}</span></div>`}
      </div>
      ${rate !== null ? `<p class="small">${t("sum.rate", { p: rate })}</p><div class="rank-bar"><span style="width:${Math.max(2, rate)}%"></span></div>` : ""}
    </div>
    ${card("debt")}${card("buy")}${card("care")}
    <p class="muted small">${t("sum.note")}</p>`;
}

// ---------- Bấm vào con số: xem các giao dịch tạo nên nó ----------
// Các cách chia nhóm cho từng loại danh sách. Mỗi dòng có r.c (khách) và r.status (nhóm việc hoặc mức hạn).
const DETAIL_DIMS = {
  tcall: ["status", "cgroup", "owner"], tcollect: ["status", "cgroup", "owner"], tdebt: ["status", "cgroup", "owner"],
  sumdone: ["cgroup", "owner"], sumback: ["status", "cgroup", "owner"], missed: ["cgroup", "owner"]
};
const STATUS_ORDER = ["following", "bought", "lost", "debt", "buy", "care", "promisedToday", "over7", "over30", "overMore", "late", "today", "week", "later"];
function sectionKey(r, dim) { return dim === "status" ? r.status : dim === "cgroup" ? r.c.group : dim === "source" ? r.c.source || "none" : r.c.owner; }
function sectionLabel(k, dim) { return dim === "status" ? t("sect." + k) : dim === "cgroup" ? D.groups.find(g => g.id === k).name : dim === "source" ? (k === "none" ? t("leadrep.noSource") : t("source." + k)) : k; }
function rowHtml(r) {
  return `<li class="task"${r.act ? " " + r.act + ' tabindex="0"' : ""}><div class="task-top"><span>${r.label}</span><b class="money">${r.right || (r.amount === null || r.amount === undefined ? "" : money(r.amount))}</b></div>
      <div class="small ${r.red ? "red" : "muted"}">${r.sub}</div></li>`;
}
function groupedList(rows, dims, total, scope) {
  const st = scope === "leads" ? leadRep : detailState, sc = scope === "leads" ? ' data-scope="leads"' : "";
  const totalHtml = (v, label) => v !== null ? `<div class="totals"><div class="row grand"><span>${label || t("detail.total")}</span><span class="money">${money(v)}</span></div></div>` : "";
  if (!dims || !rows.length) return `<ul class="tasks">${rows.map(rowHtml).join("") || `<li class="muted small">${t("detail.empty")}</li>`}</ul>${totalHtml(total)}`;
  const dim = st.dim || dims[0];
  const keys = [...new Set(rows.map(r => sectionKey(r, dim)))];
  keys.sort((a, b) => dim === "status" ? STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b) : dim === "cgroup" ? D.groups.findIndex(g => g.id === a) - D.groups.findIndex(g => g.id === b) : String(a).localeCompare(String(b), "vi"));
  const sel = keys.includes(st.sel) ? st.sel : "all";
  const money_ = total !== null;
  const sum = list => list.reduce((s2, r) => s2 + (r.amount || 0), 0);
  const chips = `<div class="dim-row"><span class="small muted">${t("detail.sortBy")}</span>${dims.map(d => `<button type="button" class="chip small-chip${d === dim ? " active" : ""}" data-act="ddim"${sc} data-d="${d}">${t(scope === "leads" && d === "status" ? "dim.leadStatus" : "dim." + d)}</button>`).join("")}</div>
    <div class="chips sect-chips"><button type="button" class="chip${sel === "all" ? " active" : ""}" data-act="dsel"${sc} data-s="all">${t("detail.all")} <span class="count">${rows.length}</span></button>
    ${keys.map(k => `<button type="button" class="chip${sel === k ? " active" : ""}" data-act="dsel"${sc} data-s="${esc(k)}">${esc(sectionLabel(k, dim))} <span class="count">${rows.filter(r => sectionKey(r, dim) === k).length}</span></button>`).join("")}</div>`;
  const body = (sel === "all" ? keys : [sel]).map(k => {
    const list = rows.filter(r => sectionKey(r, dim) === k);
    return `<div class="sect"><div class="sect-head"><b>${esc(sectionLabel(k, dim))}</b><span>${t("detail.sectCount", { n: list.length })}${money_ ? " · " + money(sum(list)) : ""}</span></div>
      <ul class="tasks">${list.map(rowHtml).join("")}</ul></div>`;
  }).join("");
  return chips + body + (money_ ? totalHtml(sel === "all" ? total : sum(rows.filter(r => sectionKey(r, dim) === sel)), sel === "all" ? null : t("detail.sectTotal", { name: sectionLabel(sel, dim) })) : "");
}
// Danh sách chi tiết. Danh sách dài thì chia nhóm: hàng nút chọn nhóm (có số lượng) và "Xếp theo" (nhóm việc / hạn, nhóm khách, người phụ trách).
const detailState = { kind: null, data: {}, dim: null, sel: "all" };
function openDetail(kind, el) {
  Object.assign(detailState, { kind, data: Object.assign({}, el ? el.dataset : {}), dim: null, sel: "all" });
  if (kind === "tcall" && detailState.data.g) detailState.sel = detailState.data.g;   // bấm vào một nhóm: mở sẵn nhóm đó
  renderDetail();
  $("detail").hidden = false;
  $("detail").scrollTop = 0;
}
function renderDetail() {
  const kind = detailState.kind, el = { dataset: detailState.data };
  let title = "", rows = [], total = null, note = "";
  const orderRow = (c, o, amount, sub) => ({ label: `${esc(c.name)} · ${t("history.order", { no: o.no })}`, sub, amount, act: `data-act="order" data-c="${c.id}" data-no="${o.no}"` });
  if (kind === "cdebt") {
    const c = findC(el.dataset.c); title = t("detail.cdebt", { name: c.name });
    rows = c.owing.map(o => orderRow(c, o, o.total - o.paid, t("detail.owingSub", { date: fmtDate(o.date), total: money(o.total), paid: money(o.paid), due: fmtDate(o.due) })));
    total = c.debt;
  } else if (kind === "ccredit") {
    const c = findC(el.dataset.c); title = t("detail.ccredit", { name: c.name });
    rows = c.payments.filter(p => p.kind === "pay" && p.left > 0).map(p => ({ label: t("profile.paymentRow", { date: fmtDate(p.date), method: t("pay.method." + p.method) }),
      sub: t("detail.creditSub", { amount: money(p.amount) }), amount: p.left }));
    total = c.credit; note = t("profile.creditHint");
  } else if (kind === "alldebt") {
    title = t("detail.alldebt");
    rows = D.customers.filter(c => c.debt > 0).sort((a, b) => b.debt - a.debt).map(c => ({ label: esc(c.name), sub: t("detail.allSub", { n: c.owing.length, due: fmtDate(c.debtDue) }), amount: c.debt, act: `data-act="open" data-c="${c.id}"` }));
    total = rows.reduce((s, r) => s + r.amount, 0); note = t("detail.alldebtNote");
  } else if (kind === "period" || kind === "shipping") {
    const [from, to] = rangeOf(report.period, report.anchor);
    const list = deliveredIn(from, to).filter(x => kind === "period" || x.o.shippingCost);
    title = t(kind === "period" ? "detail.period" : "detail.shipping", { label: periodLabel(report.period, report.anchor) });
    rows = list.map(({ c, o }) => kind === "period" ? Object.assign(orderRow(c, o, null, fmtDate(o.date)), { right: nf.format(kgOf(o)) + " " + t("unit.kg") }) : orderRow(c, o, o.shippingCost, fmtDate(o.date)));
    if (kind === "shipping") total = rows.reduce((s, r) => s + r.amount, 0);
  } else if (kind === "revenue") {
    const r = revenue(); title = t("detail.revenue", { y: r.year });
    rows = r.rows.sort((a, b) => b.o.date.localeCompare(a.o.date)).map(({ c, o }) => orderRow(c, o, o.goods, t("detail.revenueSub", { date: fmtDate(o.date), adj: o.adjGoods ? money(o.adjGoods) : "0" })));
    total = r.goods; note = t("detail.revenueNote");
  } else if (kind === "tcollect") {
    const r = todayCollect(); title = t("detail.tcollect", { date: fmtDate(D.today) });
    rows = r.rows.map(({ c, amount, promisedToday, over }) => ({ c, label: esc(c.name), amount, act: `data-act="open" data-c="${c.id}"`,
      status: promisedToday ? "promisedToday" : (d => d <= 7 ? "over7" : d <= 30 ? "over30" : "overMore")(daysBetween(over[0].due, D.today)),
      sub: promisedToday ? t("detail.tcollectPromised", { total: money(c.debt) })
        : t("detail.tcollectOver", { n: over.length, due: fmtDate(over[0].due), days: daysBetween(over[0].due, D.today) })
          + (c.promisedPayOn && c.promisedPayOn > D.today ? " · " + t("today.promisedOn", { date: fmtDate(c.promisedPayOn) }) : "") }));
    total = r.total; note = t("detail.tcollectNote");
  } else if (kind === "tdebt") {
    const r = debtSchedule(); title = t("detail.tdebt", { date: fmtDate(D.today) });
    let last = null;
    rows = r.rows.map(({ c, payOn, promised, days }) => {
      const when = days < 0 ? t("detail.tdebtLate", { n: -days }) : days === 0 ? t("detail.tdebtToday") : t("detail.tdebtIn", { n: days });
      return { c, label: esc(c.name), amount: c.debt, act: `data-act="open" data-c="${c.id}"`, red: days < 0,
        status: days < 0 ? "late" : days === 0 ? "today" : days <= 7 ? "week" : "later",
        sub: t(promised ? "detail.tdebtPromised" : "detail.tdebtDue", { date: fmtDate(payOn), when })
          + " · " + t("detail.tdebtOrders", { n: c.owing.length }) + (promised && c.debtDue < payOn ? " · " + t("detail.tdebtFirstDue", { date: fmtDate(c.debtDue) }) : "") };
    });
    total = r.total; note = t("detail.tdebtNote");
  } else if (kind === "missed") {
    title = t("detail.missed");
    rows = missedList().map(({ c, m }) => ({ c, label: esc(c.name), amount: null, act: `data-act="open" data-c="${c.id}"`, red: true,
      sub: t("detail.missedSub", { label: m.label, date: fmtDate(m.due), n: daysBetween(m.due, D.today) }) + " · " + (c.group === "event" ? t("today.eventOn", { date: fmtDate(c.eventDate) }) : t("detail.firstBuy", { date: fmtDate(c.lastBuy) })) }));
    note = t("detail.missedNote");
  } else if (kind === "sumdone") {
    const g = el.dataset.g, [from, to] = rangeOf(sumState.period, sumState.anchor), x = summaryData(from, to)[g];
    title = t("detail.sumdone", { g: t("group." + g), label: periodLabel(sumState.period, sumState.anchor) });
    rows = x.handled.map(c => { const rs = x.recs.filter(y => y.c === c).map(y => y.r).sort((a, b) => (b.date + b.hm).localeCompare(a.date + a.hm));
      return { c, label: esc(c.name), amount: null, act: `data-act="open" data-c="${c.id}"`,
        sub: t("detail.sumdoneSub", { n: rs.length, date: fmtDate(rs[0].date), ch: t("channel." + (rs[0].channel || "call")) }) + (rs[0].say ? " · “" + esc(rs[0].say) + "”" : "") }; });
  } else if (kind === "sumback") {
    const g = el.dataset.g, bl = backlogNow().filter(x => !g || x.g === g);
    title = g ? t("detail.sumbackG", { g: t("group." + g) }) : t("detail.sumback");
    rows = bl.map(x => ({ c: x.c, status: x.g, label: esc(x.c.name), amount: x.c.debt > 0 ? x.c.debt : null, act: `data-act="open" data-c="${x.c.id}"`,
      red: daysBetween(x.since, D.today) > 7, sub: t("detail.sumbackSub", { n: Math.max(0, daysBetween(x.since, D.today)), date: fmtDate(x.since) }) + " · " + x.why }));
    note = t("detail.sumbackNote");
  } else if (kind === "tcall") {
    const tasks = todayTasks();
    title = t("detail.tcall", { date: fmtDate(D.today) });
    rows = todayCall(tasks).list.map(x => ({ c: x.c, status: x.type, label: esc(x.c.name), amount: x.c.debt > 0 ? x.c.debt : null, act: `data-act="open" data-c="${x.c.id}"`,
      sub: "" + x.reasons.map(rr => reasonText(rr, x.c)).join(" · ") + (x.ago === 0 ? " · " + t("today.remindedAt", { hm: x.remind.hm }) : "") }));
    note = t("detail.tcallNote", { n: tasks.hidden.length, d: D.settings.hideDays });
  } else if (kind === "resp") {
    const g = el.dataset.g, id = el.dataset.r, sc = D.scripts.find(y => y.id === id);
    title = t("detail.resp", { g: t("group." + g), say: sc ? sc.say : t("resp.other"), n: anState.days });
    rows = contactsIn(g, anState.days).filter(x => x.r.resp === id).map(({ c, r }) => ({ label: esc(c.name), amount: null, act: `data-act="open" data-c="${c.id}"`,
      sub: `${fmtDate(r.date)} ${r.hm} · ${esc(r.by || c.owner)}${r.note ? " · " + t("profile.said") + ": " + esc(r.note) : ""}${r.next ? " · " + t("profile.nextStep") + ": " + esc(r.next) : ""}` }));
    note = sc ? t("detail.respScript", { reply: sc.reply }) : "";
  } else if (kind === "weekpay") {
    const [from, to] = rangeOf("week", recon.anchor), m = el.dataset.m;
    title = t("detail.weekpay", { method: t("pay.method." + m), label: periodLabel("week", recon.anchor) });
    D.customers.forEach(c => c.payments.forEach(p => { if (p.status === "confirmed" && p.method === m && p.date >= from && p.date <= to)
      rows.push({ label: esc(c.name), sub: fmtDate(p.date) + (p.kind === "deposit" ? " · " + t("pay.kind.deposit") : ""), amount: p.amount, act: `data-act="open" data-c="${c.id}"` }); }));
    total = rows.reduce((s, r) => s + r.amount, 0);
  }
  const dims = DETAIL_DIMS[kind] || null;
  $("detail-body").innerHTML = `
    <div class="sheet-head"><strong>${esc(title)}</strong><button type="button" class="link" data-act="closedetail">${t("customers.close")}</button></div>
    ${groupedList(rows, dims, total)}
    ${note ? `<p class="muted small">${note}</p>` : ""}`;
}

// ---------- sự kiện ----------
function closeAllSheets() { ["sheet", "odetail", "adj", "pay", "slip", "detail", "promise", "cedit", "resp", "lead"].forEach(id => { $(id).hidden = true; }); }
function onAction(e) {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act, c = el.dataset.c ? findC(el.dataset.c) : null;
  if (el.tagName === "A") return;
  switch (act) {
    case "open": $("detail").hidden = true; openCustomer(c.id); break;
    case "remind": remindNow(c, "debt"); break;
    case "cared": remindNow(c, "care"); break;
    case "reopen": c.leadStatus = null; c.lostReason = null; logC(c, t("log.reopen")); rerenderOpen(c); openCustomer(c.id, t("profile.reopened")); break;
    case "rchan": respState.channel = el.dataset.k; renderResp(); break;
    case "rout": respState.outcome = el.dataset.k; renderResp(); break;
    case "export": exportLeads(); break;
    case "leadopen": openLead(); break;
    case "resp": openResp(c, el.dataset.g); break;
    case "rgroup": respState.g = el.dataset.g; respState.type = null; renderResp(); break;
    case "rtype": respState.type = el.dataset.r; renderResp(); break;
    case "stage": state.stage = el.dataset.s; renderStageFilters(); renderCustomers(); break;
    case "quick": state.quick = el.dataset.q; renderQuickFilters(); renderCustomers(); break;
    case "scg": scriptState.g = el.dataset.g; renderScripts(); break;
    case "scsave": scriptsSave(); break;
    case "sctoggle": { const x = D.scripts.find(y => y.id === el.dataset.r); x.active = x.active === false; toast(t(x.active ? "scripts.shown" : "scripts.hidden", { say: x.say })); renderScripts(); break; }
    case "scadd": scriptsAdd(); break;
    case "andays": anState.days = +el.dataset.d; renderAnalysis(); break;
    case "csave": careSave(); break;
    case "esave": eventCareSave(); break;
    case "contacted": remindNow(c, "rebuy"); break;
    case "promise": openPromise(c); break;
    case "pay": openPay(c.id); break;
    case "neworder": closeAllSheets(); newOrder(c.id); show("order"); break;
    case "deliver": e.stopPropagation(); deliverTap(c.id, el.dataset.no); break;
    case "order": $("detail").hidden = true; openOrder(c.id, el.dataset.no); break;
    case "closeod": $("odetail").hidden = true; break;
    case "slip": { const cc = findC(odState.c); openSlip(cc, cc.orders.find(x => x.no === odState.no)); break; }
    case "adjust": openAdjust(); break;
    case "editorder": editOrder(odState.c, odState.no); break;
    case "cancelorder": cancelOrder(); break;
    case "savedue": saveDue(); break;
    case "editc": openEditCustomer(c.id, el.dataset.focus); break;
    case "usedeposit": useDeposit(c); break;
    case "detail": openDetail(el.dataset.kind, el); break;
    case "closedetail": $("detail").hidden = true; break;
    case "ddim": if (el.dataset.scope === "leads") { leadRep.dim = el.dataset.d; leadRep.sel = "all"; renderLeadReport(); } else { detailState.dim = el.dataset.d; detailState.sel = "all"; renderDetail(); } break;
    case "dsel": if (el.dataset.scope === "leads") { leadRep.sel = el.dataset.s; renderLeadReport(); } else { detailState.sel = el.dataset.s; renderDetail(); $("detail").scrollTop = 0; } break;
    case "lrsort": leadRep.sort = el.dataset.k; renderLeadReport(); break;
    case "lrdays": leadRep.days = el.dataset.d === "all" ? null : +el.dataset.d; renderLeadReport(); break;
    case "lrpick": leadRep.dim = el.dataset.d; leadRep.sel = el.dataset.s; renderLeadReport(); $("lr-list").scrollIntoView({ block: "start" }); break;
    case "go": show(el.dataset.screen); break;
    case "trow": todayState.open = todayState.open === el.dataset.key ? null : el.dataset.key; renderToday(); break;
    case "tmore": todayState.shown += D.settings.todayLimit; renderToday(); break;
    case "tless": todayState.shown = D.settings.todayLimit; todayState.open = null; renderToday(); break;
    case "thidden": todayState.showHidden = !todayState.showHidden; renderToday(); break;
    case "reconsave": reconSave(); break;
    case "reconok": reconCustomer(c, true); break;
    case "reconbad": recon.bad = c.id; renderRecon(); if ($("recon-note")) $("recon-note").focus(); break;
    case "reconbadsave": reconCustomer(c, false); break;
    case "reconbadcancel": recon.bad = null; renderRecon(); break;
    default: if (["ptoggle", "padd", "pgroup", "psave", "gsave", "msave"].includes(act)) settingsAction(act, el);
  }
}
function bind() {
  document.addEventListener("click", onAction);
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => show(b.dataset.screen)));
  document.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => show(b.dataset.goto)));
  $("search").addEventListener("input", e => { state.search = e.target.value; renderCustomers(); });
  $("group-filters").addEventListener("click", e => { const b = e.target.closest("[data-group]"); if (!b) return; state.group = b.dataset.group; renderFilters(); renderCustomers(); });
  $("customer-list").addEventListener("click", e => { const li = e.target.closest("[data-id]"); if (li) openCustomer(li.dataset.id); });
  $("sheet").addEventListener("click", e => {
    if (e.target === $("sheet") || e.target.closest("[data-close]")) $("sheet").hidden = true;
    const b = e.target.closest("[data-order]");
    if (b) { $("sheet").hidden = true; newOrder(b.dataset.order); show("order"); }
  });
  ["odetail", "detail", "promise", "cedit", "adj", "pay", "resp", "lead"].forEach(id => $(id).addEventListener("click", e => { if (e.target === $(id)) $(id).hidden = true; }));
  $("pay-form").addEventListener("submit", submitPay);
  $("pay-cancel").addEventListener("click", () => { $("pay").hidden = true; });
  ["pay-kind", "pay-target", "pay-amount"].forEach(id => $(id).addEventListener("input", updatePayForm));
  $("promise-form").addEventListener("submit", submitPromise);
  $("promise-cancel").addEventListener("click", () => { $("promise").hidden = true; });
  $("adj-form").addEventListener("submit", submitAdjust);
  $("adj-cancel").addEventListener("click", () => { $("adj").hidden = true; });
  ["adj-kind", "adj-line", "adj-qty", "adj-newsku"].forEach(id => $(id).addEventListener("input", updateAdjPreview));
  $("cedit-form").addEventListener("submit", submitEditCustomer);
  $("resp-form").addEventListener("submit", submitResp);
  $("resp-cancel").addEventListener("click", () => { $("resp").hidden = true; });
  $("lead-open").addEventListener("click", openLead);
  $("lead-form").addEventListener("submit", submitLead);
  $("lead-cancel").addEventListener("click", () => { $("lead").hidden = true; });
  ["lead-name", "lead-phone"].forEach(id => $(id).addEventListener("input", updateLeadWarning));
  ["lead-source", "lead-group"].forEach(id => $(id).addEventListener("change", updateLeadRows));
  $("ce-source").addEventListener("change", () => { $("ce-source-note-row").hidden = $("ce-source").value !== "other"; });
  $("cedit-cancel").addEventListener("click", () => { $("cedit").hidden = true; });
  $("ce-invoice").addEventListener("change", e => { $("ce-inv-rows").hidden = !e.target.checked; });
  $("slip").addEventListener("click", e => { if (e.target === $("slip") || e.target.closest("[data-close-slip]")) $("slip").hidden = true; });
  $("report-periods").addEventListener("click", e => { const b = e.target.closest("[data-period]"); if (!b) return; report.period = b.dataset.period; report.anchor = D.today; renderReport(); });
  $("report-prev").addEventListener("click", () => { report.anchor = shiftAnchor(report.period, report.anchor, -1); renderReport(); });
  $("report-next").addEventListener("click", () => { report.anchor = shiftAnchor(report.period, report.anchor, 1); renderReport(); });
  $("sum-periods").addEventListener("click", e => { const b = e.target.closest("[data-sp]"); if (!b) return; sumState.period = b.dataset.sp; sumState.anchor = D.today; renderSummary(); });
  $("sum-prev").addEventListener("click", () => { sumState.anchor = shiftAnchor(sumState.period, sumState.anchor, -1); renderSummary(); });
  $("sum-next").addEventListener("click", () => { sumState.anchor = shiftAnchor(sumState.period, sumState.anchor, 1); renderSummary(); });
  $("recon-prev").addEventListener("click", () => { recon.anchor = shiftAnchor("week", recon.anchor, -1); renderRecon(); });
  $("recon-next").addEventListener("click", () => { recon.anchor = shiftAnchor("week", recon.anchor, 1); renderRecon(); });
  $("settings-body").addEventListener("change", e => {
    const sku = e.target.dataset.pname; if (!sku) return;
    const p = productOf(sku), v = e.target.value.trim();
    if (!v) { e.target.value = p.name; return; }
    if (v !== p.name) { p.name = v; toast(t("settings.renamed", { name: v })); renderCustomers(); }
  });
  $("order-cancel-edit").addEventListener("click", () => { newOrder(null); renderOrder(); });
  $("delivered-now").addEventListener("change", e => {
    const o = state.order; o.delivered = e.target.checked;
    if (o.delivered) o.deliveryDate = D.today; else { o.paidNow = false; if (!o.editNo) o.deliveryDate = addDays(D.today, 1); }
    renderOrder();
  });
  $("paid-now").addEventListener("change", e => { state.order.paidNow = e.target.checked; state.order.paidAmount = null; renderOrder(); });
  $("paid-amount").addEventListener("input", e => { state.order.paidAmount = e.target.value === "" ? null : int(e.target.value); });
  $("order-customer").addEventListener("click", e => {
    if (e.target.closest("#pick-customer")) openPicker();
    const li = e.target.closest("[data-pick]");
    if (li) { state.orderQ = ""; state.order.customerId = li.dataset.pick; applyCustomerToOrder(); renderOrder(); }
  });
  $("order-customer").addEventListener("input", e => { if (e.target.id === "order-search") { state.orderQ = e.target.value; $("order-results").innerHTML = orderResults(); } });
  $("picker-close").addEventListener("click", () => { $("picker").hidden = true; });
  $("picker").addEventListener("click", e => {
    if (e.target === $("picker")) $("picker").hidden = true;
    const li = e.target.closest("[data-pick]");
    if (li) selectCustomerForOrder(li.dataset.pick);
  });
  $("picker-search").addEventListener("input", e => renderPicker(e.target.value));
  $("new-customer-open").addEventListener("click", openNewCustomer);
  $("nc-cancel").addEventListener("click", showPickerList);
  $("nc-name").addEventListener("input", updateNewCustomerWarning);
  $("nc-phone").addEventListener("input", updateNewCustomerWarning);
  $("new-customer").addEventListener("submit", submitNewCustomer);
  $("product-buttons").addEventListener("click", e => {
    const b = e.target.closest("[data-sku]"); if (!b) return;
    const o = state.order, c = findC(o.customerId);
    const line = o.lines.find(l => l.sku === b.dataset.sku);
    if (line) line.qty += 1;
    else o.lines.push(Object.assign({ sku: b.dataset.sku, qty: 1 }, priceFor(c, b.dataset.sku)));
    renderOrder();
  });
  $("order-lines").addEventListener("click", e => {
    const o = state.order;
    const st = e.target.closest("[data-step]");
    if (st) { const l = o.lines[+st.dataset.step]; const s = productOf(l.sku).unit === "piece" ? 1 : 0.5; l.qty = Math.max(0, Math.round((l.qty + Number(st.dataset.d)) / s) * s); renderOrder(); }
    const rm = e.target.closest("[data-remove]");
    if (rm) { o.lines.splice(+rm.dataset.remove, 1); renderOrder(); }
  });
  $("order-lines").addEventListener("change", e => {
    const o = state.order;
    if (e.target.dataset.qty !== undefined) { const l = o.lines[+e.target.dataset.qty]; let q = Math.max(0, Number(e.target.value) || 0); if (productOf(l.sku).unit === "piece") q = Math.round(q); l.qty = Math.round(q * 1000) / 1000; }
    if (e.target.dataset.price !== undefined) { const l = o.lines[+e.target.dataset.price]; l.price = int(e.target.value); l.source = "edited"; }
    setTimeout(renderOrder, 0);
  });
  $("delivery-date").addEventListener("change", e => { state.order.deliveryDate = e.target.value; renderTotals(); });
  $("delivery-place").addEventListener("input", e => { state.order.deliveryPlace = e.target.value; });
  $("shipping-payer").addEventListener("change", e => {
    state.order.shippingPayer = e.target.value;
    if (e.target.value !== "shop") { state.order.shippingCost = null; $("shipping-cost").value = ""; }
    $("shipping-cost-row").hidden = e.target.value !== "shop";
  });
  $("shipping-cost").addEventListener("input", e => { state.order.shippingCost = e.target.value === "" ? null : int(e.target.value); });
  $("surcharge-rate").addEventListener("input", e => {
    state.order.rateOverride = e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value)));
    renderTotals();
  });
  $("save-order").addEventListener("click", saveOrder);
  $("saved").addEventListener("click", e => {
    const sv = e.target.closest("[data-slip-saved]");
    if (sv) { const [cid, no] = sv.dataset.slipSaved.split("|"); const c = findC(cid); openSlip(c, c.orders.find(x => x.no === +no)); return; }
    if (e.target.closest("[data-again]")) { $("saved").hidden = true; newOrder(null); renderOrder(); }
    if (e.target.closest("[data-tocustomers]")) { $("saved").hidden = true; newOrder(null); show("customers"); }
  });
}

function init() {
  M = window.HH86_MESSAGES;
  D = window.HH86_DATA;
  if (!M || !D) {
    const box = document.getElementById("load-error");
    box.hidden = false;
    if (M) box.textContent = M["app.loadError"];
    console.error("HH86 prototype: messages or fake data failed to load");
    return;
  }
  buildHistory();
  deriveAll();
  applyStaticText();
  renderFilters();
  renderStageFilters();
  renderQuickFilters();
  renderCustomers();
  newOrder(null);
  bind();
  show("today");
}
init();
