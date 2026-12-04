// HH86 – phần tính toán thuần (không đụng giao diện, không gọi mạng), để thử được bằng Node.
// Tiền là số nguyên đồng. Tỉ lệ thu thêm lưu bằng phần vạn (450 = 4,5%).
"use strict";
(function (root) {
  const TZ = "Asia/Ho_Chi_Minh";

  function todayLocal(now) {
    // Ngày hôm nay theo giờ Việt Nam, dạng yyyy-mm-dd.
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
      .format(now || new Date());
  }
  function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function isoDate(dt) { return dt.toISOString().slice(0, 10); }
  function addDays(s, n) { const dt = parseDate(s); dt.setUTCDate(dt.getUTCDate() + n); return isoDate(dt); }
  function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }

  // Giống hàm private.surcharge_of trên máy chủ: làm tròn đến 1 đồng (số dương).
  function surchargeOf(goods, bp) { return Math.round(goods * bp / 10000); }
  // Giống order_lines: thành tiền = số lượng × đơn giá, làm tròn đến 1 đồng.
  function lineAmount(qty, price) { return Math.round(qty * price); }
  function percentToBp(p) { return Math.round(Number(p) * 100); }

  function median(xs) {
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
  }

  // Giá đang áp dụng: dòng có ngày hiệu lực gần nhất mà không sau hôm nay.
  function currentPrices(rows, today) {
    const out = {};
    rows.filter(r => r.effective_from <= today)
      .sort((a, b) => a.effective_from < b.effective_from ? -1 : 1)
      .forEach(r => { (out[r.group_code] = out[r.group_code] || {})[r.sku] = r.price; });
    return out;
  }

  // Gom dữ liệu thô từ Supabase thành dữ liệu cho 2 màn hình.
  function buildModel(raw, today) {
    const groups = raw.groups.filter(g => g.is_active).map(g => ({
      id: g.code, name: g.name, defaultCycleDays: g.default_cycle_days, payDays: g.default_pay_days }));
    const products = raw.products.filter(p => p.is_active).map(p => ({ sku: p.sku, name: p.name, unit: p.base_unit }));
    const groupPrices = currentPrices(raw.groupPrices, today);
    const names = Object.fromEntries(raw.profiles.map(p => [p.id, p.full_name]));

    const promised = {};
    raw.promises.filter(p => p.kind === "price" && p.status === "open" && p.promised_on <= today)
      .sort((a, b) => a.promised_on < b.promised_on ? -1 : 1)
      .forEach(p => { (promised[p.customer_id] = promised[p.customer_id] || {})[p.sku] = { price: p.promised_price, date: p.promised_on }; });

    const delivered = {};
    raw.orders.filter(o => o.status === "delivered" && o.delivery_on)
      .forEach(o => (delivered[o.customer_id] = delivered[o.customer_id] || []).push(o));
    const orderCustomer = Object.fromEntries(raw.orders.map(o => [o.id, o.customer_id]));
    const deliveredIds = new Set(raw.orders.filter(o => o.status === "delivered").map(o => o.id));
    const usage = {};
    raw.lines.filter(l => deliveredIds.has(l.order_id)).forEach(l => {
      const cid = orderCustomer[l.order_id];
      const u = (usage[cid] = usage[cid] || {});
      const x = (u[l.sku] = u[l.sku] || { n: 0, qty: 0 });
      x.n += 1; x.qty += Number(l.qty_ordered);
    });
    const debt = {};
    raw.balances.filter(b => b.total_outstanding > 0).forEach(b => {
      const d = (debt[b.customer_id] = debt[b.customer_id] || { amount: 0, oldestDue: null });
      d.amount += Number(b.total_outstanding);
      if (!d.oldestDue || b.due_on < d.oldestDue) d.oldestDue = b.due_on;
    });

    const customers = raw.customers.map(c => {
      const ds = [...new Set((delivered[c.id] || []).map(o => o.delivery_on))].sort();
      const gaps = ds.slice(1).map((d, i) => daysBetween(ds[i], d));
      const u = usage[c.id] || {};
      const top = Object.entries(u).sort((a, b) => b[1].n - a[1].n || b[1].qty - a[1].qty)[0];
      return {
        id: c.id, code: c.code, name: c.name, group: c.group_code, phone: c.phone || "", area: c.area,
        status: c.status, owner: names[c.owner_id] || null,
        debt: debt[c.id] ? debt[c.id].amount : 0, debtDue: debt[c.id] ? debt[c.id].oldestDue : null,
        lastBuy: ds.length ? ds[ds.length - 1] : null, orderCount: (delivered[c.id] || []).length,
        medianCycle: gaps.length >= 2 ? median(gaps) : null,
        manualCycle: c.manual_cycle_days, surchargeBp: c.surcharge_bp, payDays: c.pay_days,
        usual: top ? { sku: top[0], qty: Math.round(top[1].qty / top[1].n * 10) / 10 } : null,
        deliveryPlace: c.delivery_place, promised: promised[c.id] || {},
      };
    });
    return { today, defaultBp: raw.settings.default_surcharge_bp, groups, products, groupPrices, customers };
  }

  function groupOf(D, c) { return D.groups.find(g => g.id === c.group) || { id: c.group, name: c.group, defaultCycleDays: null, payDays: 0 }; }

  // Chu kỳ: ≥3 đơn dùng trung vị → số chủ nhập → mặc định nhóm → N/A. Cỗ/tiệc: theo ngày hẹn.
  function cycleOf(D, c) {
    const g = groupOf(D, c);
    if (c.group === "event") return { days: null, source: "event" };
    if (c.orderCount >= 3 && c.medianCycle) return { days: c.medianCycle, source: "median" };
    if (c.manualCycle) return { days: c.manualCycle, source: "manual" };
    if (g.defaultCycleDays) return { days: g.defaultCycleDays, source: "group" };
    return { days: null, source: "na" };
  }

  function statusOf(D, c, longAgoPct) {
    const badges = [];
    if (c.status === "prospect") badges.push("prospect");
    if (c.debt > 0 && c.debtDue && c.debtDue < D.today) badges.push("overdue");
    const cy = cycleOf(D, c);
    let next = null;
    if (cy.days && c.lastBuy) {
      next = addDays(c.lastBuy, cy.days);
      const since = daysBetween(c.lastBuy, D.today);
      if (since * 100 > cy.days * (longAgoPct || 150)) badges.push("longAgo");
      else if (daysBetween(D.today, next) <= 1) badges.push("dueSoon");
    }
    return { badges, next, cycle: cy };
  }

  function rateFor(D, c) {
    if (c && c.surchargeBp !== null && c.surchargeBp !== undefined) return { bp: c.surchargeBp, source: "customer" };
    return { bp: D.defaultBp, source: "default" };
  }

  function priceFor(D, c, sku) {
    if (c && c.promised[sku]) return { price: c.promised[sku].price, source: "promised", date: c.promised[sku].date };
    const gp = c && D.groupPrices[c.group] ? D.groupPrices[c.group][sku] : undefined;
    if (gp !== undefined) return { price: gp, source: "group" };
    return { price: 0, source: "none" };
  }

  // order: { customerId, lines: [{qty, price}], deliveryDate, rateOverrideBp }
  function totals(D, order) {
    const c = D.customers.find(x => x.id === order.customerId);
    const goods = order.lines.reduce((s, l) => s + lineAmount(l.qty, l.price), 0);
    const base = rateFor(D, c);
    const bp = order.rateOverrideBp !== null && order.rateOverrideBp !== undefined ? order.rateOverrideBp : base.bp;
    const source = bp !== base.bp ? "order" : base.source;
    const surcharge = surchargeOf(goods, bp);
    const payDays = c ? (c.payDays !== null && c.payDays !== undefined ? c.payDays : groupOf(D, c).payDays) : null;
    const due = payDays !== null && order.deliveryDate ? addDays(order.deliveryDate, payDays) : null;
    return { goods, bp, source, surcharge, total: goods + surcharge, payDays, due };
  }

  // ---------- nhận diện khách trùng ----------
  function normalize(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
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
  function findDuplicates(customers, name, phone) {
    const p = digits(phone);
    const out = [];
    customers.forEach(c => {
      const reasons = [];
      if (p.length >= 9 && digits(c.phone) === p) reasons.push("samePhone");
      if (name.trim() && similarName(name, c.name)) reasons.push("similarName");
      if (reasons.length) out.push({ c, reasons });
    });
    return out;
  }
  // Mã khách mới: KH-0001, KH-0002… (lớn hơn mã số lớn nhất đang có).
  function nextCustomerCode(codes) {
    const max = codes.map(c => /^KH-(\d+)$/.exec(c)).filter(Boolean).reduce((m, x) => Math.max(m, Number(x[1])), 0);
    return "KH-" + String(max + 1).padStart(4, "0");
  }

  root.HH86Logic = { todayLocal, addDays, daysBetween, surchargeOf, lineAmount, percentToBp, median, currentPrices,
    buildModel, groupOf, cycleOf, statusOf, rateFor, priceFor, totals, normalize, digits, similarName,
    findDuplicates, nextCustomerCode };
})(typeof window !== "undefined" ? window : globalThis);
