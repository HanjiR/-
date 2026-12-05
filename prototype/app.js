// HH86 – Bản mẫu bấm thử (Bước 0a; v2 ngày 05/12/2026 thêm: Đã giao luôn / Khách đã trả ngay, nút Đã giao,
// nút Khách đã trả, lịch sử đơn, số liệu từng khách, phiếu giao hàng, báo cáo tổng hợp phần Giao). Chỉ có giao diện, dữ liệu giả, không lưu gì.
// Mọi chữ trên giao diện lấy từ messages/vi.json (quy tắc 1 trong CLAUDE.md).
"use strict";

let M = {};   // chữ giao diện
let D = {};   // dữ liệu giả

const state = {
  screen: "customers",
  search: "",
  group: "all",
  order: null,
};

// ---------- tiện ích ----------
function t(key, vars) {
  let s = M[key];
  if (s === undefined) return key;
  if (vars) for (const k in vars) s = s.replace("{" + k + "}", vars[k]);
  return s;
}
const nf = new Intl.NumberFormat("vi-VN");
function money(v) { return nf.format(v) + " " + t("common.currency"); }
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function isoDate(dt) { return dt.toISOString().slice(0, 10); }
function addDays(s, n) { const dt = parseDate(s); dt.setUTCDate(dt.getUTCDate() + n); return isoDate(dt); }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
function fmtDate(s) { if (!s) return t("common.na"); const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; }
function normalize(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
const $ = id => document.getElementById(id);
const groupOf = c => D.groups.find(g => g.id === c.group);
const productOf = sku => D.products.find(p => p.sku === sku);

// Tiền là số nguyên đồng. Tỉ lệ đổi sang phần vạn để tránh sai số thập phân.
function surchargeOf(goods, ratePercent) {
  const bp = Math.round(ratePercent * 100);
  return Math.round(goods * bp / 10000);
}

// Chu kỳ: ≥3 đơn dùng trung vị → số chủ nhập → mặc định nhóm → N/A. Cỗ/tiệc: theo ngày hẹn.
function cycleOf(c) {
  const g = groupOf(c);
  if (c.group === "event") return { days: null, source: "event" };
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
    if (since > cy.days * 1.5) badges.push("longAgo");
    else if (daysBetween(D.today, next) <= 1) badges.push("dueSoon");
  }
  return { badges, next, cycle: cy };
}

function rateFor(c) {
  if (c && c.surchargeRate !== null && c.surchargeRate !== undefined) return { rate: c.surchargeRate, source: "customer" };
  return { rate: D.defaultSurchargeRate, source: "default" };
}

// ---------- lịch sử đơn và trả tiền (dữ liệu giả, sinh cố định theo mã khách) ----------
function seeded(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const pad2 = n => String(n).padStart(2, "0");
function nowHM() { const d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
function payDaysOf(c) { return c.payDays !== null && c.payDays !== undefined ? c.payDays : groupOf(c).payDays; }
function orderTotals(o) {
  const goods = o.lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const surcharge = surchargeOf(goods, o.rate);
  return { goods, surcharge, total: goods + surcharge };
}

function buildHistory() {
  let no = 100;
  const all = [];
  D.customers.forEach(c => {
    c.orders = []; c.payments = [];
    const h = c.hist; if (!h) return;
    const rnd = seeded(c.id), pd = payDaysOf(c), rate = rateFor(c).rate;
    const last = h.anchor || { "KH-M01": "2026-11-27", "KH-M02": "2026-12-02", "KH-M03": "2026-11-20", "KH-M04": "2026-10-30",
      "KH-M05": "2026-09-15", "KH-M06": "2026-11-29", "KH-M07": "2026-11-12", "KH-M09": "2026-11-18" }[c.id];
    for (let i = 0; i < h.n; i++) {
      const back = (h.n - 1 - i) * h.cycle + (i === h.n - 1 ? 0 : Math.floor(rnd() * 2));
      const date = addDays(last, -back);
      const qty = h.n === 1 ? h.qty : Math.max(1, h.qty + Math.round(rnd() * 2 - 1));
      const price = (c.promised[h.sku] && c.promised[h.sku].date <= date) ? c.promised[h.sku].price : D.groupPrices[c.group][h.sku];
      const hm = pad2(7 + Math.floor(rnd() * 10)) + ":" + pad2(Math.floor(rnd() * 60));
      const o = { no: 0, date, deliveredAt: date + " " + hm, deliveredBy: c.owner, place: c.deliveryPlace && c.deliveryPlace !== "N/A" ? c.deliveryPlace : null,
        lines: [{ sku: h.sku, qty, price }], rate, due: addDays(date, pd) };
      if (c.group !== "market" && rnd() < 0.5) { o.shippingPayer = "shop"; o.shippingCost = (2 + Math.floor(rnd() * 4)) * 10000; }
      c.orders.push(o); all.push(o);
      const unpaid = i >= h.n - h.unpaid;
      const t = orderTotals(o).total;
      if (!unpaid) {
        const payOn = addDays(date, pd === 0 ? 0 : Math.max(0, pd + Math.round(rnd() * 4 - 2)));
        c.payments.push({ date: payOn < D.today ? payOn : D.today, amount: t, method: rnd() < 0.6 ? "transfer" : "cash" });
      } else if (h.partial && i === h.n - h.unpaid) {
        c.payments.push({ date: addDays(date, pd), amount: Math.round(t * 0.6 / 1000) * 1000, method: "transfer" });
      }
    }
    if (h.pending) {
      const o = { no: 0, date: addDays(D.today, 1), deliveredAt: null, deliveredBy: null, place: c.deliveryPlace,
        lines: [{ sku: h.sku, qty: h.qty, price: D.groupPrices[c.group][h.sku] }], rate, due: null };
      c.orders.push(o); all.push(o);
    }
  });
  all.sort((a, b) => a.date.localeCompare(b.date)).forEach(o => { o.no = ++no; });
  D.nextOrderNo = no + 1;
}

// Tính lại mọi con số của một khách từ lịch sử: nợ, hạn trả, lần mua gần nhất, chu kỳ, kg/tháng, thường trả sau bao lâu.
// Tiền trả được trừ vào đơn đã giao cũ nhất trước.
function derive(c) {
  const delivered = c.orders.filter(o => o.deliveredAt).sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  delivered.forEach(o => { Object.assign(o, orderTotals(o)); o.paid = 0; o.paidFullOn = null; });
  c.payments.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(p => {
    let left = p.amount;
    for (const o of delivered) {
      if (left <= 0) break;
      const x = Math.min(left, o.total - o.paid);
      if (x <= 0) continue;
      o.paid += x; left -= x;
      if (o.paid === o.total) o.paidFullOn = p.date;
    }
  });
  const owing = delivered.filter(o => o.paid < o.total);
  c.debt = owing.reduce((s, o) => s + o.total - o.paid, 0);
  c.debtDue = owing.length ? owing.map(o => o.due).sort()[0] : null;
  c.lastBuy = delivered.length ? delivered[delivered.length - 1].date : null;
  c.orderCount = delivered.length;
  const gaps = delivered.slice(1).map((o, i) => daysBetween(delivered[i].date, o.date));
  c.medianCycle = delivered.length >= 3 ? median(gaps) : null;
  const from = addDays(D.today, -90);
  c.kgPerMonth = delivered.length ? Math.round(delivered.filter(o => o.date > from)
    .reduce((s, o) => s + o.lines.reduce((x, l) => x + (productOf(l.sku).unit === "kg" ? l.qty : 0), 0), 0) / 3 * 10) / 10 : null;
  const paidFull = delivered.filter(o => o.paidFullOn).slice(-5);
  c.payAfter = paidFull.length ? { n: median(paidFull.map(o => daysBetween(o.date, o.paidFullOn))), k: paidFull.length } : null;
  if (delivered.length) {
    const cnt = {}; delivered.forEach(o => o.lines.forEach(l => { (cnt[l.sku] = cnt[l.sku] || []).push(l.qty); }));
    const sku = Object.keys(cnt).sort((a, b) => cnt[b].length - cnt[a].length)[0];
    const q = cnt[sku].slice().sort((x, y) => x - y), m = q.length >> 1;
    c.usual = productOf(sku).name + " · " + nf.format(q.length % 2 ? q[m] : (q[m - 1] + q[m]) / 2) + " kg/lần";
  } else c.usual = null;
}
function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); }
function deriveAll() { D.customers.forEach(derive); }

// ---------- chữ tĩnh ----------
function applyStaticText() {
  document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
}

// ---------- điều hướng ----------
function show(screen) {
  state.screen = screen;
  $("screen-customers").hidden = screen !== "customers";
  $("screen-order").hidden = screen !== "order";
  $("screen-report").hidden = screen !== "report";
  if (screen === "report") renderReport();
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.screen === screen));
  if (screen === "order") renderOrder();
  window.scrollTo(0, 0);
}

// ---------- Màn 1: danh sách khách ----------
function matches(c, q) {
  if (!q) return true;
  const n = normalize(q);
  return normalize(c.name).includes(n) || normalize(c.id).includes(n) || c.phone.replace(/\s/g, "").includes(q.replace(/\s/g, ""));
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

function renderCustomers() {
  const list = D.customers.filter(c => (state.group === "all" || c.group === state.group) && matches(c, state.search));
  // Khách cần chú ý lên trước: quá hạn → lâu chưa mua → sắp tới kỳ.
  const rank = c => { const b = statusOf(c).badges; return b.includes("overdue") ? 0 : b.includes("longAgo") ? 1 : b.includes("dueSoon") ? 2 : 3; };
  list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "vi"));
  $("customer-count").textContent = t("customers.count", { n: list.length });
  if (!list.length) { $("customer-list").innerHTML = `<li class="muted">${t("customers.empty")}</li>`; return; }
  $("customer-list").innerHTML = list.map(c => {
    const st = statusOf(c);
    const debt = c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>` : `<span class="muted small">${t("customers.noDebt")}</span>`;
    const next = st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next);
    return `<li class="card" data-id="${c.id}" tabindex="0">
      <div class="card-top"><span class="card-name">${esc(c.name)}</span>${debt}</div>
      <div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)} · ${esc(c.owner)}</div>
      <div class="card-meta">
        <span>${t("customers.lastBuy")}: <b>${fmtDate(c.lastBuy)}</b></span>
        <span>${t("customers.nextBuy")}: <b>${next}</b></span>
      </div>
      ${badgeHtml(st.badges)}
    </li>`;
  }).join("");
}

const sheetState = { customerId: null, confirmDeliver: null, notice: "" };
function openCustomer(id, notice) {
  sheetState.customerId = id; sheetState.confirmDeliver = null; sheetState.notice = notice || "";
  renderSheet();
  $("sheet").hidden = false;
}
function historyRow(c, o) {
  const kg = o.lines.reduce((x, l) => x + l.qty, 0);
  let status, cls = "";
  if (!o.deliveredAt) {
    const confirm = sheetState.confirmDeliver === o.no;
    status = `${t("history.pending", { date: fmtDate(o.date) })}
      <button type="button" class="${confirm ? "primary" : "secondary"} deliver-btn" data-deliver="${o.no}">${t(confirm ? "history.deliverConfirm" : "history.deliver")}</button>`;
    cls = "pending";
  } else if (o.paid >= o.total) {
    status = t("history.paid", { n: daysBetween(o.date, o.paidFullOn) }); cls = "paid";
  } else {
    const over = o.due < D.today;
    status = t(over ? "history.owingOverdue" : "history.owing", { amount: money(o.total - o.paid), n: daysBetween(o.date, D.today) })
      + (o.paid ? " · " + t("history.partial", { amount: money(o.paid) }) : "");
    cls = over ? "overdue" : "owing";
  }
  const total = o.deliveredAt ? o.total : orderTotals(o).total;
  return `<li class="hist ${cls}"${o.deliveredAt ? ` data-slip="${o.no}" tabindex="0"` : ""}>
    <div class="hist-top"><span><b>${t("history.order", { no: o.no })}</b> · ${fmtDate(o.date)} · ${t("history.kg", { n: nf.format(kg) })}</span><b class="money">${money(total)}</b></div>
    <div class="hist-status">${status}</div>
    ${o.shippingCost ? `<div class="small muted">${t("history.shipping", { amount: money(o.shippingCost) })}</div>` : ""}</li>`;
}
function renderSheet() {
  const c = D.customers.find(x => x.id === sheetState.customerId);
  const st = statusOf(c);
  const r = rateFor(c);
  const na = t("common.na");
  const orders = c.orders.slice().sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no);
  const pays = c.payments.slice().sort((a, b) => b.date.localeCompare(a.date));
  $("sheet-body").innerHTML = `
    <div class="sheet-head"><strong>${esc(c.name)}</strong><button type="button" class="link" data-close>${t("customers.close")}</button></div>
    <div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)} · ${esc(c.phone)}</div>
    ${badgeHtml(st.badges)}
    ${sheetState.notice ? `<p class="notice">${esc(sheetState.notice)}</p>` : ""}
    <div class="debt-box">
      <div><div class="small muted">${t("customers.debt")}</div>
        <div class="debt-big">${c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>` : t("customers.noDebt")}</div>
        ${c.debt > 0 ? `<div class="small muted">${t("profile.debtDue")}: <b>${fmtDate(c.debtDue)}</b></div>` : ""}</div>
      ${c.debt > 0 ? `<button type="button" class="primary" data-pay="${c.id}">${t("profile.pay")}</button>` : ""}
    </div>
    <div class="block-title">${t("profile.stats")}</div>
    <dl class="kv">
      <dt>${t("profile.kgPerMonth")}</dt><dd>${c.kgPerMonth === null ? na : t("profile.kgPerMonthValue", { n: nf.format(c.kgPerMonth) })}</dd>
      <dt>${t("profile.payAfter")}</dt><dd>${c.payAfter ? t("profile.payAfterValue", { n: c.payAfter.n, k: c.payAfter.k }) : na}</dd>
      <dt>${t("profile.orderCount")}</dt><dd>${c.orderCount}</dd>
      <dt>${t("customers.lastBuy")}</dt><dd>${fmtDate(c.lastBuy)}</dd>
      <dt>${t("customers.cycle")}</dt><dd>${cycleText(st.cycle)}</dd>
      <dt>${t("customers.nextBuy")}</dt><dd>${st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next)}</dd>
      <dt>${t("customers.usualProducts")}</dt><dd>${esc(c.usual || na)}</dd>
      <dt>${t("customers.surchargeRate")}</dt><dd>${nf.format(r.rate)}% · ${t(r.source === "customer" ? "customers.surchargeCustom" : "customers.surchargeDefault")}</dd>
      <dt>${t("customers.owner")}</dt><dd>${esc(c.owner)}</dd>
    </dl>
    <button type="button" class="primary big" data-order="${c.id}">${t("customers.createOrder")}</button>
    <div class="block-title section">${t("profile.history")}</div>
    ${orders.some(o => o.deliveredAt) ? `<p class="muted small">${t("history.tapForSlip")}</p>` : ""}
    <ul class="hist-list">${orders.length ? orders.map(o => historyRow(c, o)).join("") : `<li class="muted small">${t("profile.historyEmpty")}</li>`}</ul>
    <div class="block-title section">${t("profile.payments")}</div>
    <ul class="pay-list">${pays.length ? pays.map(p => `<li><span>${t("profile.paymentRow", { date: fmtDate(p.date), method: t("pay.method." + p.method) })}</span><b class="money">${money(p.amount)}</b></li>`).join("")
      : `<li class="muted small">${t("profile.paymentsEmpty")}</li>`}</ul>`;
}

// ---------- Khách đã trả ----------
function openPay(id) {
  const c = D.customers.find(x => x.id === id);
  $("pay-owing").textContent = money(c.debt);
  $("pay-amount").value = c.debt;
  $("pay-method").value = "cash";
  $("pay-date").value = D.today;
  $("pay-error").hidden = true;
  $("pay").dataset.id = id;
  $("pay").hidden = false;
}
function submitPay(e) {
  e.preventDefault();
  const c = D.customers.find(x => x.id === $("pay").dataset.id);
  const amount = Math.round(Number($("pay-amount").value) || 0);
  const err = amount <= 0 ? t("pay.invalid") : amount > c.debt ? t("pay.tooMuch", { amount: money(c.debt) }) : "";
  if (err) { $("pay-error").textContent = err; $("pay-error").hidden = false; return; }
  c.payments.push({ date: $("pay-date").value || D.today, amount, method: $("pay-method").value });
  derive(c);
  $("pay").hidden = true;
  renderCustomers();
  openCustomer(c.id, t("pay.done", { amount: money(amount), left: money(c.debt) }));
}

// ---------- Đã giao ----------
function markDelivered(c, o) {
  o.deliveredAt = D.today + " " + nowHM();
  o.deliveredBy = t("newCustomer.owner");
  o.date = D.today;
  o.due = addDays(D.today, payDaysOf(c));
  derive(c);
}

// ---------- Phiếu giao hàng ----------
function openSlip(c, o) {
  const [d, hm] = o.deliveredAt.split(" ");
  const status = o.paid >= o.total ? t("slip.paidFull") : o.paid > 0 ? t("slip.paidPart", { paid: money(o.paid), left: money(o.total - o.paid) }) : t("slip.unpaid");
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
        <tbody>${o.lines.map(l => `<tr><td>${esc(productOf(l.sku).name)}</td><td>${nf.format(l.qty)} ${t("unit." + productOf(l.sku).unit)}</td>
          <td class="money">${nf.format(l.price)}</td><td class="money">${nf.format(Math.round(l.qty * l.price))}</td></tr>`).join("")}</tbody></table>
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

// ---------- Màn 2: nhập đơn ----------
function newOrder(customerId) {
  state.order = { customerId: customerId || null, lines: [], deliveryDate: D.today, deliveryPlace: "", shippingPayer: "na", shippingCost: null, rateOverride: null, delivered: true, paidNow: false };
  if (customerId) applyCustomerToOrder();
}

function applyCustomerToOrder() {
  const o = state.order, c = D.customers.find(x => x.id === o.customerId);
  // Khách có điểm giao sẵn thì điền vào; không có thì giữ nguyên phần người dùng đã gõ.
  if (c.deliveryPlace && c.deliveryPlace !== "N/A") o.deliveryPlace = c.deliveryPlace;
  o.rateOverride = null;
  o.lines.forEach(l => { if (l.source !== "edited") Object.assign(l, priceFor(c, l.sku)); });
}

function priceFor(c, sku) {
  if (c && c.promised[sku]) return { price: c.promised[sku].price, source: "promised", date: c.promised[sku].date };
  const gp = c ? D.groupPrices[c.group][sku] : undefined;
  if (gp !== undefined) return { price: gp, source: "group" };
  return { price: 0, source: "none" };
}

function totals() {
  const o = state.order, c = D.customers.find(x => x.id === o.customerId);
  const goods = o.lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const base = rateFor(c);
  const rate = o.rateOverride !== null ? o.rateOverride : base.rate;
  const source = o.rateOverride !== null ? "order" : base.source;
  const surcharge = surchargeOf(goods, rate);
  const payDays = c ? (c.payDays !== null ? c.payDays : groupOf(c).payDays) : null;
  const due = payDays !== null && o.deliveryDate ? addDays(o.deliveryDate, payDays) : null;
  return { goods, rate, source, surcharge, total: goods + surcharge, payDays, due };
}

function renderOrder() {
  if (!state.order) newOrder(null);
  const o = state.order, c = D.customers.find(x => x.id === o.customerId);

  $("order-customer").innerHTML = c
    ? `<div class="chosen"><div><div class="card-name">${esc(c.name)}</div><div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)}</div></div>
       <button type="button" class="link" id="pick-customer">${t("order.changeCustomer")}</button></div>`
    : `<button type="button" class="secondary" id="pick-customer">${t("order.pickCustomer")}</button>`;

  $("product-buttons").innerHTML = D.products.map(p => {
    const pr = priceFor(c, p.sku);
    const inOrder = o.lines.some(l => l.sku === p.sku);
    const sub = pr.source === "none" ? t("common.na") : money(pr.price) + "/" + t("common.kg");
    return `<button type="button" class="product-btn${inOrder ? " in-order" : ""}" data-sku="${p.sku}">${esc(p.name)}<small>${sub}</small></button>`;
  }).join("");

  $("order-lines").innerHTML = o.lines.length ? o.lines.map((l, i) => {
    const src = l.source === "promised" ? t("order.priceSource.promised", { date: fmtDate(l.date) }) : t("order.priceSource." + l.source);
    return `<li class="line">
      <div class="line-head"><span>${esc(productOf(l.sku).name)}</span><button type="button" class="link" data-remove="${i}">${t("order.remove")}</button></div>
      <div class="line-grid">
        <div><div class="small muted">${t("order.qty")} (${t("common.kg")})</div>
          <div class="stepper"><button type="button" data-step="${i}" data-d="-0.5">−</button>
          <input type="number" inputmode="decimal" step="0.5" min="0" value="${l.qty}" data-qty="${i}">
          <button type="button" data-step="${i}" data-d="0.5">+</button></div></div>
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
  $("delivery-date").disabled = o.delivered;
  $("delivery-date").value = o.deliveryDate;
  $("delivery-place").value = o.deliveryPlace;
  $("shipping-payer").value = o.shippingPayer;
  $("shipping-cost-row").hidden = o.shippingPayer !== "shop";
  $("shipping-cost").value = o.shippingCost === null ? "" : o.shippingCost;
  renderTotals();
}

function renderTotals() {
  const o = state.order, c = D.customers.find(x => x.id === o.customerId);
  const tt = totals();
  if (document.activeElement !== $("surcharge-rate")) $("surcharge-rate").value = tt.rate;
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

function openPicker() {
  $("picker-search").value = "";
  showPickerList();
  renderPicker("");
  $("picker").hidden = false;
}
function pickerCard(c, extra) {
  const isNew = c.isNew ? ` <span class="badge new">${t("newCustomer.badge")}</span>` : "";
  return `<li class="card" data-pick="${c.id}"><div class="card-name">${esc(c.name)}${isNew}</div>
    <div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)} · ${esc(c.phone)}${extra ? " · <b>" + extra + "</b>" : ""}</div></li>`;
}
function renderPicker(q) {
  const list = D.customers.filter(c => matches(c, q));
  $("picker-list").innerHTML = list.length ? list.map(c => pickerCard(c)).join("") : `<li class="muted small">${t("picker.empty")}</li>`;
}
function showPickerList() {
  $("picker-main").hidden = false;
  $("new-customer").hidden = true;
}

// ---------- thêm khách mới (ngay trong lúc nhập đơn) ----------
const ncState = { confirmed: false };
const digits = s => String(s || "").replace(/\D/g, "");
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
  // Bỏ các chữ chung chung (nhà hàng, quán, cửa hàng, đại lý, chợ…) rồi so phần tên riêng.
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
  const p = digits(phone);
  const out = [];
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
  $("nc-group").innerHTML = `<option value="">${t("newCustomer.pickGroup")}</option>` +
    D.groups.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join("");
  $("picker-main").hidden = true;
  $("new-customer").hidden = false;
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
  const err = !name || !phone || !group ? t("newCustomer.required")
    : (digits(phone).length < 9 || digits(phone).length > 11) ? t("newCustomer.phoneInvalid") : "";
  if (err) { $("nc-error").textContent = err; $("nc-error").hidden = false; return; }
  // Có khách giống thì phải bấm lần nữa ("Vẫn thêm khách mới") mới tạo.
  if (findDuplicates(name, phone).length && !ncState.confirmed) {
    ncState.confirmed = true;
    $("nc-warning").scrollIntoView({ block: "nearest" });
    return;
  }
  const n = D.customers.filter(c => c.isNew).length + 1;
  const c = { id: "KH-MOI" + n, name, group, phone, area: null, owner: t("newCustomer.owner"), debt: 0, debtDue: null,
    lastBuy: null, orderCount: 0, medianCycle: null, manualCycle: null, surchargeRate: null, payDays: null,
    usual: null, deliveryPlace: null, promised: {}, isNew: true };
  D.customers.push(c);
  selectCustomerForOrder(c.id);
}
function selectCustomerForOrder(id) {
  state.order.customerId = id;
  applyCustomerToOrder();
  $("picker").hidden = true;
  showPickerList();
  renderOrder();
  renderCustomers();
}

function saveOrder() {
  const tt = totals();
  const o = state.order, c = D.customers.find(x => x.id === o.customerId);
  const rec = { no: D.nextOrderNo++, date: o.deliveryDate, deliveredAt: null, deliveredBy: null,
    place: o.deliveryPlace || null, shippingPayer: o.shippingPayer, shippingCost: o.shippingPayer === "shop" ? o.shippingCost : null, lines: o.lines.filter(l => l.qty > 0).map(l => ({ sku: l.sku, qty: l.qty, price: l.price })), rate: tt.rate, due: null };
  c.orders.push(rec);
  if (o.delivered) {
    markDelivered(c, rec);
    if (o.paidNow) { c.payments.push({ date: D.today, amount: rec.total, method: "cash" }); derive(c); }
  }
  renderCustomers();
  const msg = !o.delivered ? t("order.saved.pending", { date: fmtDate(rec.date) })
    : o.paidNow ? t("order.saved.paid", { total: money(rec.total) }) : t("order.saved.debt", { total: money(rec.total), due: fmtDate(rec.due) });
  $("saved-body").innerHTML = `
    <h2>${t("order.saved.titleNo", { no: rec.no })}</h2>
    <p>${msg}</p>
    <p class="muted small">${t("order.saved.note")}</p>
    <div class="stack">
      ${o.delivered ? `<button type="button" class="secondary" data-slip-saved="${c.id}|${rec.no}">${t("order.saved.viewSlip")}</button>` : ""}
      <button type="button" class="primary big" data-again>${t("order.saved.newOrder")}</button>
      <button type="button" class="secondary" data-tocustomers>${t("order.saved.backToCustomers")}</button>
    </div>`;
  $("saved").hidden = false;
}

// ---------- Màn 3: báo cáo tổng hợp (phần Giao; phần Nhập làm cùng kho thành phẩm) ----------
const report = { period: "month", anchor: null };
// Khoảng ngày [from, to] của kỳ chứa ngày a. Tuần tính từ thứ Hai.
function rangeOf(period, a) {
  const [y, m] = a.split("-").map(Number);
  if (period === "day") return [a, a];
  if (period === "week") { const wd = (parseDate(a).getUTCDay() + 6) % 7; const f = addDays(a, -wd); return [f, addDays(f, 6)]; }
  if (period === "month") { const f = `${y}-${pad2(m)}-01`; return [f, addDays(addDays(f, 32).slice(0, 8) + "01", -1)]; }
  if (period === "quarter") { const qm = Math.floor((m - 1) / 3) * 3 + 1; const f = `${y}-${pad2(qm)}-01`;
    const nm = qm + 3 > 12 ? `${y + 1}-01-01` : `${y}-${pad2(qm + 3)}-01`; return [f, addDays(nm, -1)]; }
  return [`${y}-01-01`, `${y}-12-31`];
}
function shiftAnchor(period, a, dir) {
  const [from, to] = rangeOf(period, a);
  return dir < 0 ? addDays(from, -1) : addDays(to, 1);
}
function periodLabel(period, a) {
  const [from, to] = rangeOf(period, a), [y, m] = a.split("-").map(Number);
  if (period === "day") return t("report.label.day", { d: fmtDate(a) });
  if (period === "week") return t("report.label.week", { from: fmtDate(from).slice(0, 5), to: fmtDate(to) });
  if (period === "month") return t("report.label.month", { m, y });
  if (period === "quarter") return t("report.label.quarter", { q: Math.floor((m - 1) / 3) + 1, y });
  return t("report.label.year", { y });
}
function renderReport() {
  if (!report.anchor) report.anchor = D.today;
  $("report-periods").innerHTML = ["day", "week", "month", "quarter", "year"].map(p =>
    `<button type="button" class="chip${report.period === p ? " active" : ""}" data-period="${p}">${t("report.period." + p)}</button>`).join("");
  $("report-label").textContent = periodLabel(report.period, report.anchor);
  $("report-next").disabled = rangeOf(report.period, report.anchor)[1] >= D.today;
  const [from, to] = rangeOf(report.period, report.anchor);
  const byC = {}, byP = {}; let kg = 0, orders = 0, ship = 0, shipN = 0;
  D.customers.forEach(c => c.orders.forEach(o => {
    if (!o.deliveredAt || o.date < from || o.date > to) return;
    orders++;
    if (o.shippingCost) { ship += o.shippingCost; shipN++; }
    o.lines.forEach(l => {
      const q = productOf(l.sku).unit === "kg" ? l.qty : 0;
      kg += q; byC[c.id] = (byC[c.id] || 0) + q; byP[l.sku] = (byP[l.sku] || 0) + q;
    });
  }));
  const kgFmt = v => nf.format(Math.round(v * 10) / 10) + " " + t("unit.kg");
  if (!orders) {
    $("report-body").innerHTML = `${statsHtml(kgFmt(0), 0, 0)}<p class="muted">${t("report.empty")}</p>`;
    return;
  }
  const cs = Object.entries(byC).sort((a, b) => b[1] - a[1]);
  const ps = Object.entries(byP).sort((a, b) => b[1] - a[1]);
  const max = cs[0][1], pct = v => Math.round(v / kg * 1000) / 10;
  $("report-body").innerHTML = `${statsHtml(kgFmt(kg), orders, cs.length)}
    <div class="block"><div class="block-title">${t("report.byCustomer")}</div>
      <ol class="rank">${cs.map(([id, q], i) => { const c = D.customers.find(x => x.id === id);
        return `<li><div class="rank-top"><span><span class="n">${i + 1}.</span>${esc(c.name)}</span><b>${kgFmt(q)}</b></div>
          <div class="rank-bar"><span style="width:${Math.max(3, q / max * 100)}%"></span></div></li>`; }).join("")}</ol></div>
    <div class="block"><div class="block-title">${t("report.byProduct")}</div>
      <table class="prod-table"><thead><tr><th>${t("report.colProduct")}</th><th>${t("report.colDelivered")}</th><th>${t("report.colReceived")}</th></tr></thead>
      <tbody>${ps.map(([sku, q], i) => `<tr><td>${esc(productOf(sku).name)}${i === 0 ? `<span class="badge top">${t("report.top")}</span>` : ""}
        <div class="small muted">${t("report.share", { p: nf.format(pct(q)) })}</div></td><td><b>${kgFmt(q)}</b></td><td class="muted">${t("common.na")}</td></tr>`).join("")}</tbody></table></div>
    <div class="block"><div class="block-title">${t("report.shipping")}</div>
      <div>${shipN ? t("report.shippingValue", { amount: money(ship), n: shipN }) : `<span class="muted">${t("report.shippingNone")}</span>`}</div></div>
    <p class="muted small">${t("report.basis")}</p>`;
}
function statsHtml(kgText, orders, customers) {
  return `<div class="stat-row">
    <div class="stat"><div class="small muted">${t("report.delivered")}</div><div class="stat-num">${kgText}</div>
      <div class="small muted">${t("report.orders", { n: orders })} · ${t("report.customersCount", { n: customers })}</div></div>
    <div class="stat na"><div class="small muted">${t("report.received")}</div><div class="stat-num">${t("common.na")}</div>
      <div class="small muted">${t("report.receivedNA")}</div></div></div>`;
}

// ---------- sự kiện ----------
function bind() {
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => show(b.dataset.screen)));
  $("search").addEventListener("input", e => { state.search = e.target.value; renderCustomers(); });
  $("group-filters").addEventListener("click", e => {
    const b = e.target.closest("[data-group]"); if (!b) return;
    state.group = b.dataset.group; renderFilters(); renderCustomers();
  });
  $("customer-list").addEventListener("click", e => { const li = e.target.closest("[data-id]"); if (li) openCustomer(li.dataset.id); });
  $("sheet").addEventListener("click", e => {
    if (e.target === $("sheet") || e.target.closest("[data-close]")) $("sheet").hidden = true;
    const b = e.target.closest("[data-order]");
    if (b) { $("sheet").hidden = true; newOrder(b.dataset.order); show("order"); return; }
    const c = D.customers.find(x => x.id === sheetState.customerId);
    const pay = e.target.closest("[data-pay]");
    if (pay) { openPay(pay.dataset.pay); return; }
    const dv = e.target.closest("[data-deliver]");
    if (dv) {
      const no = +dv.dataset.deliver, o = c.orders.find(x => x.no === no);
      if (sheetState.confirmDeliver !== no) { sheetState.confirmDeliver = no; sheetState.notice = ""; renderSheet(); return; }
      markDelivered(c, o); renderCustomers();
      openCustomer(c.id, t("history.delivered", { no, time: nowHM(), total: money(o.total), due: fmtDate(o.due) }));
      return;
    }
    const sl = e.target.closest("[data-slip]");
    if (sl) openSlip(c, c.orders.find(x => x.no === +sl.dataset.slip));
  });
  $("pay-form").addEventListener("submit", submitPay);
  $("report-periods").addEventListener("click", e => { const b = e.target.closest("[data-period]"); if (!b) return; report.period = b.dataset.period; report.anchor = D.today; renderReport(); });
  $("report-prev").addEventListener("click", () => { report.anchor = shiftAnchor(report.period, report.anchor, -1); renderReport(); });
  $("report-next").addEventListener("click", () => { report.anchor = shiftAnchor(report.period, report.anchor, 1); renderReport(); });
  $("pay-cancel").addEventListener("click", () => { $("pay").hidden = true; });
  $("slip").addEventListener("click", e => { if (e.target === $("slip") || e.target.closest("[data-close-slip]")) $("slip").hidden = true; });
  $("delivered-now").addEventListener("change", e => {
    const o = state.order; o.delivered = e.target.checked;
    if (o.delivered) o.deliveryDate = D.today; else { o.paidNow = false; o.deliveryDate = addDays(D.today, 1); }
    renderOrder();
  });
  $("paid-now").addEventListener("change", e => { state.order.paidNow = e.target.checked; });

  $("order-customer").addEventListener("click", e => { if (e.target.closest("#pick-customer")) openPicker(); });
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
    const o = state.order, c = D.customers.find(x => x.id === o.customerId);
    const line = o.lines.find(l => l.sku === b.dataset.sku);
    if (line) line.qty += 1;
    else o.lines.push(Object.assign({ sku: b.dataset.sku, qty: 1 }, priceFor(c, b.dataset.sku)));
    renderOrder();
  });
  $("order-lines").addEventListener("click", e => {
    const o = state.order;
    const st = e.target.closest("[data-step]");
    if (st) { const l = o.lines[+st.dataset.step]; l.qty = Math.max(0, Math.round((l.qty + Number(st.dataset.d)) * 2) / 2); renderOrder(); }
    const rm = e.target.closest("[data-remove]");
    if (rm) { o.lines.splice(+rm.dataset.remove, 1); renderOrder(); }
  });
  $("order-lines").addEventListener("change", e => {
    const o = state.order;
    if (e.target.dataset.qty !== undefined) { o.lines[+e.target.dataset.qty].qty = Math.max(0, Number(e.target.value) || 0); }
    if (e.target.dataset.price !== undefined) { const l = o.lines[+e.target.dataset.price]; l.price = Math.max(0, Math.round(Number(e.target.value) || 0)); l.source = "edited"; }
    // Vẽ lại sau khi ô nhập đã rời tiêu điểm xong, tránh lỗi khi người dùng bấm sang ô khác.
    setTimeout(renderOrder, 0);
  });
  $("delivery-date").addEventListener("change", e => { state.order.deliveryDate = e.target.value; renderTotals(); });
  $("delivery-place").addEventListener("input", e => { state.order.deliveryPlace = e.target.value; });
  $("shipping-payer").addEventListener("change", e => {
    state.order.shippingPayer = e.target.value;
    if (e.target.value !== "shop") { state.order.shippingCost = null; $("shipping-cost").value = ""; }
    $("shipping-cost-row").hidden = e.target.value !== "shop";
  });
  $("shipping-cost").addEventListener("input", e => { state.order.shippingCost = e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value) || 0)); });
  $("surcharge-rate").addEventListener("input", e => {
    const v = e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value)));
    state.order.rateOverride = v; renderTotals();
  });
  $("save-order").addEventListener("click", saveOrder);
  $("saved").addEventListener("click", e => {
    const sv = e.target.closest("[data-slip-saved]");
    if (sv) { const [cid, no] = sv.dataset.slipSaved.split("|"); const c = D.customers.find(x => x.id === cid); openSlip(c, c.orders.find(x => x.no === +no)); return; }
    if (e.target.closest("[data-again]")) { $("saved").hidden = true; newOrder(null); renderOrder(); }
    if (e.target.closest("[data-tocustomers]")) { $("saved").hidden = true; newOrder(null); show("customers"); }
  });
}

function init() {
  // Hai file messages/vi.js và data/fake-data.js được nạp bằng thẻ <script> trong index.html,
  // nên mở thẳng file index.html cũng chạy được (không cần fetch).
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
  renderCustomers();
  newOrder(null);
  bind();
}
init();
