// HH86 – Bản mẫu bấm thử (Bước 0a). Chỉ có giao diện, dữ liệu giả, không lưu gì.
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

function openCustomer(id) {
  const c = D.customers.find(x => x.id === id);
  const st = statusOf(c);
  const r = rateFor(c);
  const na = t("common.na");
  $("sheet-body").innerHTML = `
    <div class="sheet-head"><strong>${esc(c.name)}</strong><button type="button" class="link" data-close>${t("customers.close")}</button></div>
    <div class="card-sub">${esc(c.id)} · ${esc(groupOf(c).name)} · ${esc(c.phone)}</div>
    ${badgeHtml(st.badges)}
    <dl class="kv">
      <dt>${t("customers.debt")}</dt><dd>${c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>` : t("customers.noDebt")}</dd>
      <dt>${t("customers.lastBuy")}</dt><dd>${fmtDate(c.lastBuy)}</dd>
      <dt>${t("customers.cycle")}</dt><dd>${cycleText(st.cycle)}</dd>
      <dt>${t("customers.nextBuy")}</dt><dd>${st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next)}</dd>
      <dt>${t("customers.usualProducts")}</dt><dd>${esc(c.usual || na)}</dd>
      <dt>${t("customers.surchargeRate")}</dt><dd>${nf.format(r.rate)}% · ${t(r.source === "customer" ? "customers.surchargeCustom" : "customers.surchargeDefault")}</dd>
      <dt>${t("customers.owner")}</dt><dd>${esc(c.owner)}</dd>
    </dl>
    <button type="button" class="primary big" data-order="${c.id}">${t("customers.createOrder")}</button>`;
  $("sheet").hidden = false;
}

// ---------- Màn 2: nhập đơn ----------
function newOrder(customerId) {
  state.order = { customerId: customerId || null, lines: [], deliveryDate: addDays(D.today, 1), deliveryPlace: "", shippingPayer: "na", rateOverride: null };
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

  $("delivery-date").value = o.deliveryDate;
  $("delivery-place").value = o.deliveryPlace;
  $("shipping-payer").value = o.shippingPayer;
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
  $("saved-body").innerHTML = `
    <h2>${t("order.saved.title")}</h2>
    <p>${t("order.saved.body", { total: money(tt.total), due: fmtDate(tt.due) })}</p>
    <div class="stack">
      <button type="button" class="primary big" data-again>${t("order.saved.newOrder")}</button>
      <button type="button" class="secondary" data-tocustomers>${t("order.saved.backToCustomers")}</button>
    </div>`;
  $("saved").hidden = false;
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
    if (b) { $("sheet").hidden = true; newOrder(b.dataset.order); show("order"); }
  });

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
  $("shipping-payer").addEventListener("change", e => { state.order.shippingPayer = e.target.value; });
  $("surcharge-rate").addEventListener("input", e => {
    const v = e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value)));
    state.order.rateOverride = v; renderTotals();
  });
  $("save-order").addEventListener("click", saveOrder);
  $("saved").addEventListener("click", e => {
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
  applyStaticText();
  renderFilters();
  renderCustomers();
  newOrder(null);
  bind();
}
init();
