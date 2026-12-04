"use client";
// Phần nhập đơn chạy trên điện thoại: chọn khách, bấm sản phẩm, tự điền giá, tính tiền hàng và khoản thu thêm.
// Lưu đơn và thêm khách đi qua server action (máy chủ ghi vào Supabase bằng phiên của người dùng).
import { useMemo, useState } from "react";
import L from "../../lib/shared/logic.js";
import M from "../../lib/shared/vi.json";
import { createCustomer, createOrder } from "../actions";

function t(key, vars) {
  let s = M[key]; if (s === undefined) return key;
  if (vars) for (const k in vars) s = s.split("{" + k + "}").join(String(vars[k]));
  return s;
}
const nf = new Intl.NumberFormat("vi-VN");
const money = v => nf.format(v) + " " + t("common.currency");
const fmtDate = s => { if (!s) return t("common.na"); const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; };

export default function OrderForm({ D: initialD, initialCustomerId, meName }) {
  const [D, setD] = useState(initialD);
  const blank = cid => {
    const c = cid ? initialD.customers.find(x => x.id === cid) : null;
    return { customerId: c ? c.id : null, lines: [], deliveryDate: L.addDays(initialD.today, 1),
      deliveryPlace: c && c.deliveryPlace ? c.deliveryPlace : "", shippingPayer: "unknown", rateOverrideBp: null };
  };
  const [o, setO] = useState(() => blank(initialCustomerId));
  const [picker, setPicker] = useState(false);
  const [q, setQ] = useState("");
  const [nc, setNc] = useState(null); // form khách mới
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(null);

  const c = D.customers.find(x => x.id === o.customerId) || null;
  const productOf = sku => D.products.find(p => p.sku === sku) || { sku, name: sku, unit: "kg" };
  const stepOf = sku => productOf(sku).unit === "piece" ? 1 : 0.5;
  const tt = L.totals(D, o);
  const groupName = x => L.groupOf(D, x).name;

  function chooseCustomer(id) {
    const nc2 = D.customers.find(x => x.id === id);
    setO(prev => ({ ...prev, customerId: id, rateOverrideBp: null, deliveryPlace: nc2.deliveryPlace || prev.deliveryPlace,
      lines: prev.lines.map(l => l.source === "manual" ? l : { ...l, ...L.priceFor(D, nc2, l.sku) }) }));
    setPicker(false); setNc(null);
  }
  function addProduct(sku) {
    setO(prev => {
      const has = prev.lines.find(l => l.sku === sku);
      const lines = has ? prev.lines.map(l => l.sku === sku ? { ...l, qty: l.qty + 1 } : l)
        : [...prev.lines, { sku, qty: 1, ...L.priceFor(D, c, sku) }];
      return { ...prev, lines };
    });
  }
  const setLine = (i, patch) => setO(prev => ({ ...prev, lines: prev.lines.map((l, j) => j === i ? { ...l, ...patch } : l) }));

  async function save() {
    const lines = o.lines.filter(l => l.qty > 0);
    if (!c || !lines.length || busy) return;
    setBusy(true); setErr("");
    const res = await createOrder({ ...o, rateOverrideBp: tt.source === "order" ? tt.bp : null,
      lines: lines.map(l => ({ sku: l.sku, unit: productOf(l.sku).unit, qty: l.qty, price: l.price, source: l.source })) });
    setBusy(false);
    if (res.error) setErr(res.error); else setSaved({ ...res, client: tt.total, due: tt.due });
  }

  const pickerList = useMemo(() => {
    const n = L.normalize(q), dq = L.digits(q);
    return D.customers.filter(x => !q || L.normalize(x.name).includes(n) || L.normalize(x.code).includes(n) || (dq && L.digits(x.phone).includes(dq)))
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }, [D, q]);
  const dups = nc ? L.findDuplicates(D.customers, nc.name, nc.phone) : [];

  async function submitNew(e) {
    e.preventDefault();
    const n = L.digits(nc.phone).length;
    if (!nc.name.trim() || !nc.phone.trim() || !nc.group) return setNc({ ...nc, error: t("newCustomer.required") });
    if (n < 9 || n > 11) return setNc({ ...nc, error: t("newCustomer.phoneInvalid") });
    if (dups.length && !nc.confirmed) return setNc({ ...nc, confirmed: true });
    setNc({ ...nc, busy: true });
    const res = await createCustomer({ name: nc.name.trim(), phone: nc.phone.trim(), group: nc.group });
    if (res.error) return setNc({ ...nc, busy: false, error: t("newCustomer.failed", { reason: res.error }) });
    const row = res.customer;
    const newC = { id: row.id, code: row.code, name: row.name, group: row.group_code, phone: row.phone || "", status: "active",
      owner: res.ownerName, debt: 0, debtDue: null, lastBuy: null, orderCount: 0, medianCycle: null, manualCycle: null,
      surchargeBp: row.surcharge_bp, payDays: row.pay_days, usual: null, deliveryPlace: row.delivery_place, promised: {}, isNew: true };
    const D2 = { ...D, customers: [...D.customers, newC] };
    setD(D2);
    setO(prev => ({ ...prev, customerId: newC.id, rateOverrideBp: null,
      lines: prev.lines.map(l => l.source === "manual" ? l : { ...l, ...L.priceFor(D2, newC, l.sku) }) }));
    setPicker(false); setNc(null);
  }

  const card = (x, extra) => (
    <li key={x.id} className="card" data-pick={x.id} onClick={() => chooseCustomer(x.id)}>
      <div className="card-name">{x.name}{x.isNew && <> <span className="badge new">{t("newCustomer.badge")}</span></>}</div>
      <div className="card-sub">{x.code} · {groupName(x)} · {x.phone}{extra && <> · <b>{extra}</b></>}</div>
    </li>);

  return (
    <section className="screen" aria-labelledby="order-title">
      <h1 id="order-title">{t("order.title")}</h1>
      <div className="block">
        <div className="block-title">{t("order.customer")}</div>
        <div id="order-customer">{c
          ? <div className="chosen"><div><div className="card-name">{c.name}</div><div className="card-sub">{c.code} · {groupName(c)}</div></div>
            <button type="button" className="link" id="pick-customer" onClick={() => { setQ(""); setPicker(true); }}>{t("order.changeCustomer")}</button></div>
          : <button type="button" className="secondary" id="pick-customer" onClick={() => { setQ(""); setPicker(true); }}>{t("order.pickCustomer")}</button>}</div>
      </div>
      <div className="block">
        <div className="block-title">{t("order.products")}</div>
        <p className="muted small">{t("order.addProduct")}</p>
        <div id="product-buttons" className="product-grid">{D.products.map(p => {
          const pr = L.priceFor(D, c, p.sku);
          return <button key={p.sku} type="button" data-sku={p.sku} onClick={() => addProduct(p.sku)}
            className={"product-btn" + (o.lines.some(l => l.sku === p.sku) ? " in-order" : "")}>{p.name}
            <small>{pr.source === "none" ? t("common.na") : money(pr.price) + "/" + t("unit." + p.unit)}</small></button>;
        })}</div>
      </div>
      <div className="block">
        <div className="block-title">{t("order.lines")}</div>
        <ul id="order-lines" className="lines">{!o.lines.length ? <li className="muted small">{t("order.noLines")}</li> : o.lines.map((l, i) => {
          const p = productOf(l.sku), step = stepOf(l.sku);
          const src = l.source === "promised" ? t("order.priceSource.promised", { date: fmtDate(l.date) }) : t("order.priceSource." + l.source);
          return <li key={l.sku} className="line">
            <div className="line-head"><span>{p.name}</span><button type="button" className="link" onClick={() => setO(prev => ({ ...prev, lines: prev.lines.filter((_, j) => j !== i) }))}>{t("order.remove")}</button></div>
            <div className="line-grid">
              <div><div className="small muted">{t("order.qty")} ({t("unit." + p.unit)})</div>
                <div className="stepper"><button type="button" onClick={() => setLine(i, { qty: Math.max(0, Math.round((l.qty - step) / step) * step) })}>−</button>
                  <input type="number" inputMode="decimal" step={step} min="0" value={l.qty} data-qty={i}
                    onChange={e => { let v = Math.max(0, Number(e.target.value) || 0); if (p.unit === "piece") v = Math.round(v); setLine(i, { qty: Math.round(v * 1000) / 1000 }); }} />
                  <button type="button" onClick={() => setLine(i, { qty: Math.round((l.qty + step) / step) * step })}>+</button></div></div>
              <div><div className="small muted">{t("order.unitPrice")}</div>
                <input className="price" type="number" inputMode="numeric" step="1000" min="0" value={l.price} data-price={i}
                  onChange={e => setLine(i, { price: Math.max(0, Math.round(Number(e.target.value) || 0)), source: "manual" })} />
                <div className={"price-source" + (l.source === "promised" ? " promised" : "")}>{src}</div></div>
            </div>
            <div className="line-amount">{t("order.lineAmount")}: <b className="money">{money(L.lineAmount(l.qty, l.price))}</b></div>
          </li>;
        })}</ul>
      </div>
      <div className="block">
        <div className="block-title">{t("order.delivery")}</div>
        <label className="field"><span>{t("order.deliveryDate")}</span><input id="delivery-date" type="date" value={o.deliveryDate} onChange={e => setO({ ...o, deliveryDate: e.target.value })} /></label>
        <label className="field"><span>{t("order.deliveryPlace")}</span><input id="delivery-place" type="text" value={o.deliveryPlace} onChange={e => setO({ ...o, deliveryPlace: e.target.value })} /></label>
        <label className="field"><span>{t("order.shippingPayer")}</span>
          <select id="shipping-payer" value={o.shippingPayer} onChange={e => setO({ ...o, shippingPayer: e.target.value })}>
            {["unknown", "shop", "customer"].map(v => <option key={v} value={v}>{t("order.shippingPayer." + v)}</option>)}
          </select></label>
      </div>
      <div className="block">
        <div className="block-title">{t("order.surcharge")}</div>
        <label className="field"><span>{t("order.surchargeRate")}</span>
          <input id="surcharge-rate" type="number" inputMode="decimal" min="0" max="100" step="0.01" defaultValue={tt.bp / 100} key={o.customerId || "none"}
            onChange={e => setO({ ...o, rateOverrideBp: e.target.value === "" ? null : Math.max(0, Math.min(10000, L.percentToBp(e.target.value))) })} /></label>
        <p className="muted small">{t("order.surchargeRateSource." + tt.source)}</p>
      </div>
      <div className="totals" id="totals">
        <div className="row"><span>{t("order.goodsTotal")}</span><b className="money">{money(tt.goods)}</b></div>
        <div className="row"><span>{t("order.surchargeAmount")} ({nf.format(tt.bp / 100)}%)</span><b className="money">{money(tt.surcharge)}</b></div>
        <div className="row grand"><span>{t("order.grandTotal")}</span><span className="money">{money(tt.total)}</span></div>
        <div className="due">{t("order.dueDate")}: <b>{fmtDate(tt.due)}</b>{tt.payDays !== null && " · " + t("order.dueDateHint", { n: tt.payDays })}</div>
      </div>
      {err && <p className="error small" role="alert">{err}</p>}
      <button id="save-order" className="primary big" type="button" disabled={!c || !o.lines.some(l => l.qty > 0) || busy} onClick={save}>{busy ? t("order.saving") : t("order.save")}</button>
      <p className="muted small center">{c && o.lines.some(l => l.qty > 0) ? "" : t("order.saveDisabled")}</p>

      {picker && <div id="picker" className="sheet" role="dialog" aria-modal="true"><div className="sheet-body">
        <div className="sheet-head"><strong>{t("picker.title")}</strong><button type="button" className="link" onClick={() => { setPicker(false); setNc(null); }}>{t("picker.close")}</button></div>
        {!nc ? <div>
          <input className="search" type="search" placeholder={t("customers.searchPlaceholder")} value={q} onChange={e => setQ(e.target.value)} />
          <button type="button" className="secondary add-customer" id="new-customer-open" onClick={() => setNc({ name: q.trim(), phone: "", group: "" })}>{t("newCustomer.open")}</button>
          <ul className="cards compact">{pickerList.length ? pickerList.map(x => card(x)) : <li className="muted small">{t("picker.empty")}</li>}</ul>
        </div> : <form onSubmit={submitNew} noValidate>
          <div className="block-title">{t("newCustomer.title")}</div>
          <label className="field"><span>{t("newCustomer.name")}</span><input id="nc-name" autoComplete="off" value={nc.name} onChange={e => setNc({ ...nc, name: e.target.value, confirmed: false, error: "" })} /></label>
          <label className="field"><span>{t("newCustomer.phone")}</span><input id="nc-phone" type="tel" inputMode="tel" autoComplete="off" value={nc.phone} onChange={e => setNc({ ...nc, phone: e.target.value, confirmed: false, error: "" })} /></label>
          <label className="field"><span>{t("newCustomer.group")}</span><select id="nc-group" value={nc.group} onChange={e => setNc({ ...nc, group: e.target.value })}>
            <option value="">{t("newCustomer.pickGroup")}</option>{D.groups.map(gr => <option key={gr.id} value={gr.id}>{gr.name}</option>)}</select></label>
          {dups.length > 0 && <div id="nc-warning" className="warning"><b>{t("newCustomer.dupTitle")}</b>
            <ul className="cards compact">{dups.map(d => card(d.c, d.reasons.map(r => t(r === "samePhone" ? "newCustomer.dupSamePhone" : "newCustomer.dupSimilarName")).join(", ")))}</ul>
            <p className="small">{t("newCustomer.dupHint")}</p></div>}
          {nc.error && <p className="error small">{nc.error}</p>}
          <div className="stack">
            <button type="submit" className="primary big" id="nc-save" disabled={nc.busy}>{nc.busy ? t("newCustomer.saving") : dups.length ? t("newCustomer.saveAnyway") : t("newCustomer.save")}</button>
            <button type="button" className="secondary" onClick={() => setNc(null)}>{t("newCustomer.cancel")}</button>
          </div>
        </form>}
      </div></div>}

      {saved && <div id="saved" className="sheet" role="dialog" aria-modal="true"><div className="sheet-body">
        <h2>{t("order.saved.title", { no: saved.orderNo })}</h2>
        <p>{t("order.saved.body", { total: money(saved.grandTotal), due: fmtDate(saved.due) })}</p>
        {saved.grandTotal !== saved.client && <p className="warning">{t("order.saved.mismatch", { server: money(saved.grandTotal), client: money(saved.client) })}</p>}
        <div className="stack">
          <a className="primary big button-link" href="/order">{t("order.saved.newOrder")}</a>
          <a className="secondary button-link" href="/">{t("order.saved.backToCustomers")}</a>
        </div>
      </div></div>}
    </section>
  );
}
