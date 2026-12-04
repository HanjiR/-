// Màn 1: danh sách khách. Toàn bộ trang được DỰNG TRÊN MÁY CHỦ (Cloudflare) rồi gửi về điện thoại.
// Tìm kiếm, lọc nhóm, mở chi tiết khách đều qua đường link (?q=, ?g=, ?c=), không cần JavaScript trên máy.
import Link from "next/link";
import L from "../lib/shared/logic.js";
import { t } from "../lib/i18n";
import { requireModel, Shell, ErrorBox } from "./shell";

export const dynamic = "force-dynamic";
const nf = new Intl.NumberFormat("vi-VN");
const money = v => nf.format(v) + " " + t("common.currency");
const fmtDate = s => { if (!s) return t("common.na"); const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; };

function Badges({ list }) {
  if (!list.length) return null;
  return <div className="badges">{list.map(b => <span key={b} className={"badge " + b}>{t("customers.badge." + b)}</span>)}</div>;
}
function cycleText(cy) {
  if (cy.source === "event") return t("customers.eventOnly");
  if (!cy.days) return t("common.na");
  return t("customers.cycleDays", { n: cy.days }) + " · " + t("customers.cycleSource." + cy.source);
}
function href(sp, patch) {
  const p = new URLSearchParams();
  const v = { q: sp.q || "", g: sp.g || "all", ...patch };
  if (v.q) p.set("q", v.q); if (v.g && v.g !== "all") p.set("g", v.g); if (v.c) p.set("c", v.c);
  const s = p.toString(); return s ? "/?" + s : "/";
}

export default async function CustomersPage({ searchParams }) {
  const sp = await searchParams;
  const r = await requireModel();
  if (r.configError) return <ErrorBox text={t("app.configMissing")} />;
  if (r.loadError) return <Shell me={r.me} active="customers"><ErrorBox text={r.loadError} /></Shell>;
  const D = r.D, q = String(sp.q || ""), g = String(sp.g || "all");
  const groupName = c => L.groupOf(D, c).name;
  const st = c => L.statusOf(D, c, D.longAgoPct);
  const n = L.normalize(q), dq = L.digits(q);
  const list = D.customers.filter(c => (g === "all" || c.group === g) &&
    (!q || L.normalize(c.name).includes(n) || L.normalize(c.code).includes(n) || (dq && L.digits(c.phone).includes(dq))));
  const rank = c => { const b = st(c).badges; return b.includes("overdue") ? 0 : b.includes("longAgo") ? 1 : b.includes("dueSoon") ? 2 : 3; };
  list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "vi"));
  const open = sp.c ? D.customers.find(c => c.id === sp.c) : null;

  return (
    <Shell me={r.me} active="customers">
      <section className="screen" aria-labelledby="customers-title">
        <h1 id="customers-title">{t("customers.title")}</h1>
        <form action="/" method="get">
          {g !== "all" && <input type="hidden" name="g" value={g} />}
          <input id="search" name="q" className="search" type="search" autoComplete="off" defaultValue={q}
            placeholder={t("customers.searchPlaceholder")} />
        </form>
        <div className="chips" role="group">
          {[{ id: "all", name: t("customers.filterAll") }, ...D.groups].map(x =>
            <Link key={x.id} className={"chip" + (g === x.id ? " active" : "")} href={href(sp, { g: x.id, c: "" })}>{x.name}</Link>)}
        </div>
        <p id="customer-count" className="muted">{t("customers.count", { n: list.length })}</p>
        <ul id="customer-list" className="cards">
          {!list.length && <li className="muted">{t("customers.empty")}</li>}
          {list.map(c => {
            const s = st(c);
            return (
              <li key={c.id} className="card">
                <Link href={href(sp, { c: c.id })} className="card-link">
                  <div className="card-top"><span className="card-name">{c.name}</span>
                    {c.debt > 0 ? <span className="money debt">{money(c.debt)}</span> : <span className="muted small">{t("customers.noDebt")}</span>}</div>
                  <div className="card-sub">{c.code} · {groupName(c)} · {c.owner || t("common.na")}</div>
                  <div className="card-meta">
                    <span>{t("customers.lastBuy")}: <b>{fmtDate(c.lastBuy)}</b></span>
                    <span>{t("customers.nextBuy")}: <b>{s.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(s.next)}</b></span>
                  </div>
                  <Badges list={s.badges} />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      {open && <CustomerSheet D={D} c={open} back={href(sp, { c: "" })} />}
    </Shell>
  );
}

function CustomerSheet({ D, c, back }) {
  const s = L.statusOf(D, c, D.longAgoPct), r = L.rateFor(D, c);
  const p = c.usual ? D.products.find(x => x.sku === c.usual.sku) : null;
  const usual = p ? t("customers.usualValue", { name: p.name, qty: nf.format(c.usual.qty), unit: t("unit." + p.unit) }) : t("common.na");
  return (
    <div id="sheet" className="sheet" role="dialog" aria-modal="true">
      <div className="sheet-body">
        <div className="sheet-head"><strong>{c.name}</strong><Link className="link" href={back}>{t("customers.close")}</Link></div>
        <div className="card-sub">{c.code} · {L.groupOf(D, c).name}</div>
        <Badges list={s.badges} />
        <dl className="kv">
          <dt>{t("customers.phone")}</dt><dd>{c.phone ? <a href={"tel:" + L.digits(c.phone)}>{c.phone}</a> : t("common.na")}</dd>
          <dt>{t("customers.debt")}</dt><dd>{c.debt > 0 ? <span className="money debt">{money(c.debt)}</span> : t("customers.noDebt")}</dd>
          <dt>{t("customers.oldestDue")}</dt><dd>{fmtDate(c.debtDue)}</dd>
          <dt>{t("customers.lastBuy")}</dt><dd>{fmtDate(c.lastBuy)}</dd>
          <dt>{t("customers.orderCount")}</dt><dd>{c.orderCount}</dd>
          <dt>{t("customers.cycle")}</dt><dd>{cycleText(s.cycle)}</dd>
          <dt>{t("customers.nextBuy")}</dt><dd>{s.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(s.next)}</dd>
          <dt>{t("customers.usualProducts")}</dt><dd>{usual}</dd>
          <dt>{t("customers.surchargeRate")}</dt><dd>{nf.format(r.bp / 100)}% · {t(r.source === "customer" ? "customers.surchargeCustom" : "customers.surchargeDefault")}</dd>
          <dt>{t("customers.owner")}</dt><dd>{c.owner || t("common.na")}</dd>
        </dl>
        <Link className="primary big button-link" href={"/order?c=" + c.id}>{t("customers.createOrder")}</Link>
      </div>
    </div>
  );
}
