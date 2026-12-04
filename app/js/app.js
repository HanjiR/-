// HH86 – app cách 2 (trang tĩnh + Supabase). Bước 0: đăng nhập, danh sách khách, nhập đơn.
// Quyền được khóa trong Supabase (RLS). App chỉ dùng khóa công khai; không có khóa bí mật nào ở đây.
"use strict";
(function () {
  const L = window.HH86Logic;
  let M = {};          // chữ giao diện
  let D = null;        // dữ liệu đã gom cho 2 màn
  let sb = null;       // kết nối Supabase
  let me = null;       // { id, full_name, role }

  const state = { screen: "customers", search: "", group: "all", order: null, busy: false };

  // ---------- tiện ích ----------
  function t(key, vars) {
    let s = M[key];
    if (s === undefined) return key;
    if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
    return s;
  }
  const nf = new Intl.NumberFormat("vi-VN");
  const money = v => nf.format(v) + " " + t("common.currency");
  const pct = bp => nf.format(bp / 100);
  const esc = s => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = s => { if (!s) return t("common.na"); const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; };
  const $ = id => document.getElementById(id);
  const groupOf = c => L.groupOf(D, c);
  const productOf = sku => D.products.find(p => p.sku === sku) || { sku, name: sku, unit: "kg" };
  const unitText = u => t("unit." + u);
  const findCustomer = id => D.customers.find(x => x.id === id);

  // Đổi lỗi từ Supabase sang câu tiếng Việt. Không in khóa hay dữ liệu ra màn hình.
  function reason(err) {
    if (!err) return t("error.unknown");
    const msg = String(err.message || err);
    const code = (msg.match(/HH86_[A-Z_]+/) || [])[0];
    if (code && M["error." + code]) return t("error." + code);
    if (err.code === "42501" || /permission denied|row-level security/i.test(msg)) return t("error.permission");
    if (err.code === "23505") return t("error.duplicateCode");
    if (err.code === "PGRST301" || /JWT/i.test(msg)) return t("error.session");
    if (/Failed to fetch|NetworkError|network/i.test(msg)) return t("error.network");
    return t("error.unknown");
  }
  async function must(promise) {
    const { data, error } = await promise;
    if (error) throw error;
    return data;
  }

  function applyStaticText() {
    document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  }

  // ---------- đăng nhập ----------
  function showLogin(msgKey) {
    $("boot").hidden = true;
    $("app-shell").hidden = true;
    $("screen-login").hidden = false;
    $("login-error").hidden = !msgKey;
    if (msgKey) $("login-error").textContent = t(msgKey);
    $("login-submit").disabled = false;
    $("login-submit").textContent = t("login.submit");
  }

  async function submitLogin(e) {
    e.preventDefault();
    const email = $("login-email").value.trim(), password = $("login-password").value;
    if (!email || !password) { showLogin("login.required"); return; }
    $("login-submit").disabled = true;
    $("login-submit").textContent = t("login.submitting");
    $("login-error").hidden = true;
    const { error } = await sb.auth.signInWithPassword({ email, password });
    $("login-password").value = "";
    if (error) {
      const k = error.status === 400 || /invalid/i.test(error.message) ? "login.invalid"
        : error.status === 429 ? "login.tooMany" : "login.failed";
      showLogin(k);
      return;
    }
    await enterApp();
  }

  async function logout() {
    D = null; me = null; state.order = null;
    await sb.auth.signOut();
    showLogin(null);
  }

  // ---------- nạp dữ liệu ----------
  async function loadData() {
    const today = L.todayLocal();
    const [settings, groups, products, groupPrices, customers, promises, orders, lines, balances, profiles] = await Promise.all([
      must(sb.from("settings").select("default_surcharge_bp, long_ago_factor_pct").eq("id", 1).single()),
      must(sb.from("customer_groups").select("code, name, default_cycle_days, default_pay_days, is_active").order("name")),
      must(sb.from("products").select("sku, name, base_unit, is_active").order("sku")),
      must(sb.from("group_prices").select("group_code, sku, price, effective_from")),
      must(sb.from("customers").select("id, code, name, group_code, owner_id, status, phone, area, delivery_place, manual_cycle_days, pay_days, surcharge_bp")),
      must(sb.from("promises").select("customer_id, kind, sku, promised_price, promised_on, status").eq("kind", "price").eq("status", "open")),
      must(sb.from("orders").select("id, customer_id, status, delivery_on")),
      must(sb.from("order_lines").select("order_id, sku, qty_ordered")),
      must(sb.from("receivable_balances").select("customer_id, due_on, total_outstanding")),
      must(sb.from("profiles").select("id, full_name")),
    ]);
    D = L.buildModel({ settings, groups, products, groupPrices, customers, promises, orders, lines, balances, profiles }, today);
    D.longAgoPct = settings.long_ago_factor_pct;
  }

  async function enterApp() {
    $("boot").hidden = false;
    $("screen-login").hidden = true;
    try {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { showLogin(null); return; }
      const prof = await must(sb.from("profiles").select("id, full_name, role, is_active").eq("id", user.id).maybeSingle());
      if (!prof || !prof.is_active) { await sb.auth.signOut(); showLogin("login.noAccess"); return; }
      me = prof;
      await loadData();
    } catch (err) {
      $("boot").hidden = true;
      $("load-error").textContent = reason(err);
      $("load-error").hidden = false;
      return;
    }
    $("boot").hidden = true;
    $("load-error").hidden = true;
    $("who").textContent = me.full_name === t("role." + me.role) ? me.full_name : me.full_name + " · " + t("role." + me.role);
    $("app-shell").hidden = false;
    renderFilters();
    renderCustomers();
    newOrder(null);
    show("customers");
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
    const n = L.normalize(q);
    return L.normalize(c.name).includes(n) || L.normalize(c.code).includes(n)
      || (L.digits(q).length > 0 && L.digits(c.phone).includes(L.digits(q)));
  }
  const statusOf = c => L.statusOf(D, c, D.longAgoPct);

  function renderFilters() {
    const opts = [{ id: "all", name: t("customers.filterAll") }].concat(D.groups);
    $("group-filters").innerHTML = opts.map(g =>
      `<button type="button" class="chip${state.group === g.id ? " active" : ""}" data-group="${esc(g.id)}">${esc(g.name)}</button>`).join("");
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
  function usualText(c) {
    if (!c.usual) return t("common.na");
    const p = productOf(c.usual.sku);
    return t("customers.usualValue", { name: p.name, qty: nf.format(c.usual.qty), unit: unitText(p.unit) });
  }

  function renderCustomers() {
    const list = D.customers.filter(c => (state.group === "all" || c.group === state.group) && matches(c, state.search));
    const rank = c => { const b = statusOf(c).badges; return b.includes("overdue") ? 0 : b.includes("longAgo") ? 1 : b.includes("dueSoon") ? 2 : 3; };
    list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "vi"));
    $("customer-count").textContent = t("customers.count", { n: list.length });
    if (!list.length) { $("customer-list").innerHTML = `<li class="muted">${t("customers.empty")}</li>`; return; }
    $("customer-list").innerHTML = list.map(c => {
      const st = statusOf(c);
      const debt = c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>` : `<span class="muted small">${t("customers.noDebt")}</span>`;
      const next = st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next);
      return `<li class="card" data-id="${esc(c.id)}" tabindex="0">
        <div class="card-top"><span class="card-name">${esc(c.name)}</span>${debt}</div>
        <div class="card-sub">${esc(c.code)} · ${esc(groupOf(c).name)} · ${esc(c.owner || t("common.na"))}</div>
        <div class="card-meta">
          <span>${t("customers.lastBuy")}: <b>${fmtDate(c.lastBuy)}</b></span>
          <span>${t("customers.nextBuy")}: <b>${next}</b></span>
        </div>
        ${badgeHtml(st.badges)}
      </li>`;
    }).join("");
  }

  function openCustomer(id) {
    const c = findCustomer(id);
    const st = statusOf(c);
    const r = L.rateFor(D, c);
    $("sheet-body").innerHTML = `
      <div class="sheet-head"><strong>${esc(c.name)}</strong><button type="button" class="link" data-close>${t("customers.close")}</button></div>
      <div class="card-sub">${esc(c.code)} · ${esc(groupOf(c).name)}</div>
      ${badgeHtml(st.badges)}
      <dl class="kv">
        <dt>${t("customers.phone")}</dt><dd>${c.phone ? `<a href="tel:${esc(L.digits(c.phone))}">${esc(c.phone)}</a>` : t("common.na")}</dd>
        <dt>${t("customers.debt")}</dt><dd>${c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>` : t("customers.noDebt")}</dd>
        <dt>${t("customers.oldestDue")}</dt><dd>${fmtDate(c.debtDue)}</dd>
        <dt>${t("customers.lastBuy")}</dt><dd>${fmtDate(c.lastBuy)}</dd>
        <dt>${t("customers.orderCount")}</dt><dd>${c.orderCount}</dd>
        <dt>${t("customers.cycle")}</dt><dd>${cycleText(st.cycle)}</dd>
        <dt>${t("customers.nextBuy")}</dt><dd>${st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next)}</dd>
        <dt>${t("customers.usualProducts")}</dt><dd>${esc(usualText(c))}</dd>
        <dt>${t("customers.surchargeRate")}</dt><dd>${pct(r.bp)}% · ${t(r.source === "customer" ? "customers.surchargeCustom" : "customers.surchargeDefault")}</dd>
        <dt>${t("customers.owner")}</dt><dd>${esc(c.owner || t("common.na"))}</dd>
      </dl>
      <button type="button" class="primary big" data-order="${esc(c.id)}">${t("customers.createOrder")}</button>`;
    $("sheet").hidden = false;
  }

  // ---------- Màn 2: nhập đơn ----------
  function newOrder(customerId) {
    state.order = { customerId: customerId || null, lines: [], deliveryDate: L.addDays(D.today, 1),
      deliveryPlace: "", shippingPayer: "unknown", rateOverrideBp: null };
    if (customerId) applyCustomerToOrder();
  }
  function applyCustomerToOrder() {
    const o = state.order, c = findCustomer(o.customerId);
    if (c.deliveryPlace) o.deliveryPlace = c.deliveryPlace;
    o.rateOverrideBp = null;
    o.lines.forEach(l => { if (l.source !== "manual") Object.assign(l, L.priceFor(D, c, l.sku)); });
  }
  const stepOf = sku => productOf(sku).unit === "piece" ? 1 : 0.5;

  function renderOrder() {
    if (!state.order) newOrder(null);
    const o = state.order, c = findCustomer(o.customerId);
    $("order-customer").innerHTML = c
      ? `<div class="chosen"><div><div class="card-name">${esc(c.name)}</div><div class="card-sub">${esc(c.code)} · ${esc(groupOf(c).name)}</div></div>
         <button type="button" class="link" id="pick-customer">${t("order.changeCustomer")}</button></div>`
      : `<button type="button" class="secondary" id="pick-customer">${t("order.pickCustomer")}</button>`;

    $("product-buttons").innerHTML = D.products.map(p => {
      const pr = L.priceFor(D, c, p.sku);
      const inOrder = o.lines.some(l => l.sku === p.sku);
      const sub = pr.source === "none" ? t("common.na") : money(pr.price) + "/" + unitText(p.unit);
      return `<button type="button" class="product-btn${inOrder ? " in-order" : ""}" data-sku="${esc(p.sku)}">${esc(p.name)}<small>${sub}</small></button>`;
    }).join("");

    $("order-lines").innerHTML = o.lines.length ? o.lines.map((l, i) => {
      const p = productOf(l.sku), step = stepOf(l.sku);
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
        <div class="line-amount">${t("order.lineAmount")}: <b class="money">${money(L.lineAmount(l.qty, l.price))}</b></div>
      </li>`;
    }).join("") : `<li class="muted small">${t("order.noLines")}</li>`;

    $("delivery-date").value = o.deliveryDate;
    $("delivery-place").value = o.deliveryPlace;
    $("shipping-payer").value = o.shippingPayer;
    renderTotals();
  }

  function renderTotals() {
    const o = state.order, c = findCustomer(o.customerId);
    const tt = L.totals(D, o);
    if (document.activeElement !== $("surcharge-rate")) $("surcharge-rate").value = tt.bp / 100;
    $("surcharge-source").textContent = t("order.surchargeRateSource." + tt.source);
    $("totals").innerHTML = `
      <div class="row"><span>${t("order.goodsTotal")}</span><b class="money" id="goods-total">${money(tt.goods)}</b></div>
      <div class="row"><span>${t("order.surchargeAmount")} (${pct(tt.bp)}%)</span><b class="money" id="surcharge-total">${money(tt.surcharge)}</b></div>
      <div class="row grand"><span>${t("order.grandTotal")}</span><span class="money" id="grand-total">${money(tt.total)}</span></div>
      <div class="due">${t("order.dueDate")}: <b>${fmtDate(tt.due)}</b>${tt.payDays !== null ? " · " + t("order.dueDateHint", { n: tt.payDays }) : ""}</div>`;
    const ok = !!c && o.lines.some(l => l.qty > 0) && !state.busy;
    $("save-order").disabled = !ok;
    $("save-hint").textContent = c && o.lines.some(l => l.qty > 0) ? "" : t("order.saveDisabled");
  }

  // ---------- chọn khách ----------
  function openPicker() {
    $("picker-search").value = "";
    showPickerList();
    renderPicker("");
    $("picker").hidden = false;
  }
  function pickerCard(c, extra) {
    const isNew = c.isNew ? ` <span class="badge new">${t("newCustomer.badge")}</span>` : "";
    return `<li class="card" data-pick="${esc(c.id)}"><div class="card-name">${esc(c.name)}${isNew}</div>
      <div class="card-sub">${esc(c.code)} · ${esc(groupOf(c).name)} · ${esc(c.phone)}${extra ? " · <b>" + esc(extra) + "</b>" : ""}</div></li>`;
  }
  function renderPicker(q) {
    const list = D.customers.filter(c => matches(c, q)).sort((a, b) => a.name.localeCompare(b.name, "vi"));
    $("picker-list").innerHTML = list.length ? list.map(c => pickerCard(c)).join("") : `<li class="muted small">${t("picker.empty")}</li>`;
  }
  function showPickerList() { $("picker-main").hidden = false; $("new-customer").hidden = true; }
  function selectCustomerForOrder(id) {
    state.order.customerId = id;
    applyCustomerToOrder();
    $("picker").hidden = true;
    showPickerList();
    renderOrder();
  }

  // ---------- thêm khách mới ----------
  const ncState = { confirmed: false };
  const dupReason = r => t(r === "samePhone" ? "newCustomer.dupSamePhone" : "newCustomer.dupSimilarName");
  function openNewCustomer() {
    $("nc-name").value = $("picker-search").value.trim();
    $("nc-phone").value = "";
    $("nc-group").innerHTML = `<option value="">${t("newCustomer.pickGroup")}</option>` +
      D.groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("");
    $("picker-main").hidden = true;
    $("new-customer").hidden = false;
    $("nc-save").disabled = false;
    ncState.confirmed = false;
    updateNewCustomerWarning();
    $("nc-name").focus();
  }
  function updateNewCustomerWarning() {
    ncState.confirmed = false;
    $("nc-error").hidden = true;
    const dups = L.findDuplicates(D.customers, $("nc-name").value, $("nc-phone").value);
    if (!dups.length) { $("nc-warning").hidden = true; $("nc-save").textContent = t("newCustomer.save"); return; }
    $("nc-warning").innerHTML = `<b>${t("newCustomer.dupTitle")}</b>
      <ul class="cards compact">${dups.map(d => pickerCard(d.c, d.reasons.map(dupReason).join(", "))).join("")}</ul>
      <p class="small">${t("newCustomer.dupHint")}</p>`;
    $("nc-warning").hidden = false;
    $("nc-save").textContent = t("newCustomer.saveAnyway");
  }
  async function submitNewCustomer(e) {
    e.preventDefault();
    const name = $("nc-name").value.trim(), phone = $("nc-phone").value.trim(), group = $("nc-group").value;
    const n = L.digits(phone).length;
    const err = !name || !phone || !group ? t("newCustomer.required") : (n < 9 || n > 11) ? t("newCustomer.phoneInvalid") : "";
    if (err) { $("nc-error").textContent = err; $("nc-error").hidden = false; return; }
    if (L.findDuplicates(D.customers, name, phone).length && !ncState.confirmed) {
      ncState.confirmed = true;
      $("nc-warning").scrollIntoView({ block: "nearest" });
      return;
    }
    $("nc-save").disabled = true;
    $("nc-save").textContent = t("newCustomer.saving");
    try {
      // Lấy toàn bộ mã đang có (kể cả khách mình không thấy thì máy chủ vẫn chặn trùng) rồi tạo mã kế tiếp.
      const code = L.nextCustomerCode(D.customers.map(c => c.code));
      const row = await must(sb.from("customers").insert({ code, name, phone, group_code: group, owner_id: me.id, status: "active" })
        .select("id, code, name, group_code, owner_id, status, phone, area, delivery_place, manual_cycle_days, pay_days, surcharge_bp").single());
      const c = { id: row.id, code: row.code, name: row.name, group: row.group_code, phone: row.phone || "", area: row.area,
        status: row.status, owner: me.full_name, debt: 0, debtDue: null, lastBuy: null, orderCount: 0, medianCycle: null,
        manualCycle: null, surchargeBp: row.surcharge_bp, payDays: row.pay_days, usual: null, deliveryPlace: row.delivery_place,
        promised: {}, isNew: true };
      D.customers.push(c);
      renderCustomers();
      selectCustomerForOrder(c.id);
    } catch (er) {
      $("nc-error").textContent = t("newCustomer.failed", { reason: reason(er) });
      $("nc-error").hidden = false;
      $("nc-save").disabled = false;
      $("nc-save").textContent = t("newCustomer.save");
    }
  }

  // ---------- lưu đơn ----------
  async function saveOrder() {
    const o = state.order, c = findCustomer(o.customerId);
    const lines = o.lines.filter(l => l.qty > 0);
    if (!c || !lines.length || state.busy) return;
    const tt = L.totals(D, o);
    state.busy = true;
    $("save-error").hidden = true;
    $("save-order").disabled = true;
    $("save-order").textContent = t("order.saving");
    const id = crypto.randomUUID();
    let created = null;
    try {
      const head = { id, customer_id: c.id, delivery_on: o.deliveryDate || null, delivery_place: o.deliveryPlace || null,
        shipping_payer: o.shippingPayer };
      if (tt.source === "order") head.surcharge_bp = tt.bp;
      created = await must(sb.from("orders").insert(head).select("order_no").single());
      await must(sb.from("order_lines").insert(lines.map(l => ({ order_id: id, sku: l.sku, unit: productOf(l.sku).unit,
        qty_ordered: l.qty, unit_price: l.price, price_source: l.source === "none" ? "manual" : l.source }))));
      const saved = await must(sb.from("orders").update({ status: "confirmed" }).eq("id", id)
        .select("order_no, grand_total").single());
      showSaved(saved, tt);
    } catch (er) {
      $("save-error").textContent = created
        ? t("order.savePartial", { no: created.order_no, reason: reason(er) })
        : t("order.saveFailed", { reason: reason(er) });
      $("save-error").hidden = false;
    } finally {
      state.busy = false;
      $("save-order").textContent = t("order.save");
      renderTotals();
    }
  }
  function showSaved(saved, tt) {
    const mismatch = Number(saved.grand_total) !== tt.total
      ? `<p class="warning">${t("order.saved.mismatch", { server: money(saved.grand_total), client: money(tt.total) })}</p>` : "";
    $("saved-body").innerHTML = `
      <h2>${t("order.saved.title", { no: saved.order_no })}</h2>
      <p>${t("order.saved.body", { total: money(saved.grand_total), due: fmtDate(tt.due) })}</p>
      ${mismatch}
      <div class="stack">
        <button type="button" class="primary big" data-again>${t("order.saved.newOrder")}</button>
        <button type="button" class="secondary" data-tocustomers>${t("order.saved.backToCustomers")}</button>
      </div>`;
    $("saved").hidden = false;
  }

  // ---------- sự kiện ----------
  function bind() {
    $("login-form").addEventListener("submit", submitLogin);
    $("logout").addEventListener("click", logout);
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
      const o = state.order, c = findCustomer(o.customerId);
      const line = o.lines.find(l => l.sku === b.dataset.sku);
      if (line) line.qty += 1;
      else o.lines.push(Object.assign({ sku: b.dataset.sku, qty: 1 }, L.priceFor(D, c, b.dataset.sku)));
      renderOrder();
    });
    $("order-lines").addEventListener("click", e => {
      const o = state.order;
      const st = e.target.closest("[data-step]");
      if (st) { const l = o.lines[+st.dataset.step]; const s = stepOf(l.sku); l.qty = Math.max(0, Math.round((l.qty + Number(st.dataset.d)) / s) * s); renderOrder(); }
      const rm = e.target.closest("[data-remove]");
      if (rm) { o.lines.splice(+rm.dataset.remove, 1); renderOrder(); }
    });
    $("order-lines").addEventListener("change", e => {
      const o = state.order;
      if (e.target.dataset.qty !== undefined) {
        const l = o.lines[+e.target.dataset.qty];
        let q = Math.max(0, Number(e.target.value) || 0);
        if (productOf(l.sku).unit === "piece") q = Math.round(q);   // tính theo miếng thì không có số lẻ
        l.qty = Math.round(q * 1000) / 1000;
      }
      if (e.target.dataset.price !== undefined) { const l = o.lines[+e.target.dataset.price]; l.price = Math.max(0, Math.round(Number(e.target.value) || 0)); l.source = "manual"; }
      setTimeout(renderOrder, 0);
    });
    $("delivery-date").addEventListener("change", e => { state.order.deliveryDate = e.target.value; renderTotals(); });
    $("delivery-place").addEventListener("input", e => { state.order.deliveryPlace = e.target.value; });
    $("shipping-payer").addEventListener("change", e => { state.order.shippingPayer = e.target.value; });
    $("surcharge-rate").addEventListener("input", e => {
      state.order.rateOverrideBp = e.target.value === "" ? null : Math.max(0, Math.min(10000, L.percentToBp(e.target.value)));
      renderTotals();
    });
    $("save-order").addEventListener("click", saveOrder);
    $("saved").addEventListener("click", async e => {
      if (e.target.closest("[data-again]") || e.target.closest("[data-tocustomers]")) {
        const back = !!e.target.closest("[data-tocustomers]");
        $("saved").hidden = true;
        try { await loadData(); } catch (er) { $("data-error").textContent = reason(er); $("data-error").hidden = false; }
        renderFilters(); renderCustomers(); newOrder(null);
        show(back ? "customers" : "order");
      }
    });
  }

  async function init() {
    M = window.HH86_MESSAGES || {};
    const cfg = window.HH86_CONFIG;
    if (!window.HH86_MESSAGES || !L || !window.supabase) {
      $("boot").hidden = true;
      $("load-error").textContent = M["app.loadError"] || "⚠";
      $("load-error").hidden = false;
      return;
    }
    applyStaticText();
    if (!cfg || !cfg.supabaseUrl || !cfg.supabaseKey) {
      $("boot").hidden = true;
      $("load-error").textContent = t("app.configMissing");
      $("load-error").hidden = false;
      return;
    }
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    bind();
    sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT" && me) { me = null; showLogin("error.session"); } });
    const { data: { session } } = await sb.auth.getSession();
    if (session) await enterApp(); else showLogin(null);
  }

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  init();
})();
