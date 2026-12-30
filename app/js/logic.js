// HH86 – phần tính toán thuần (không đụng giao diện, không gọi mạng), để thử được bằng Node.
// Tiền là số nguyên đồng. Tỉ lệ thu thêm lưu bằng phần vạn (450 = 4,5%).
"use strict";
(function (root) {
  const TZ = "Asia/Ho_Chi_Minh";

  // Dựng bộ định dạng một lần rồi dùng lại (30/12/2026): dựng mới mỗi lần gọi thì vẽ danh sách khách chậm hẳn. Múi giờ ghi cứng nên máy đổi múi giờ
  // không ảnh hưởng; "bây giờ" vẫn lấy ở mỗi lần gọi, nên app để mở qua 0 giờ vẫn sang ngày mới.
  const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  function todayLocal(now) {
    // Ngày hôm nay theo giờ Việt Nam, dạng yyyy-mm-dd.
    return DAY_FMT.format(now || new Date());
  }
  function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function isoDate(dt) { return dt.toISOString().slice(0, 10); }
  function addDays(s, n) { const dt = parseDate(s); dt.setUTCDate(dt.getUTCDate() + n); return isoDate(dt); }
  function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }

  // Giống hàm private.surcharge_of trên máy chủ: làm tròn đến 1 đồng (số dương).
  function surchargeOf(goods, bp) { return Math.round(goods * bp / 10000); }
  // Giống order_lines: thành tiền = số lượng × đơn giá, làm tròn đến 1 đồng.
  // Soát chéo mục 9 (14/12/2026): tính bằng số nguyên (số lượng theo phần nghìn), làm tròn nửa lên xa số 0 như máy chủ.
  function lineAmount(qty, price) {
    const m = Math.round(Number(qty) * 1000) * Math.round(Number(price));
    return (m < 0 ? -1 : 1) * Math.floor((Math.abs(m) + 500) / 1000);
  }
  // Phần trăm (hoặc số lần) người dùng nhập -> số nguyên phần trăm của nó, tính trên chữ số thập phân, nửa ra xa số 0 như máy chủ. Nhân số thực thì 1,005 × 100
  // = 100,4999… ra 100 thay vì 101 (C11, 29/12/2026). Không phải số thì NaN.
  function percentToBp(p) { return Math.round(roundQty(p, 2) * 100); }

  function median(xs) {
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
  }

  // Giá đang áp dụng: dòng có ngày hiệu lực gần nhất mà không sau hôm nay; cùng ngày thì dòng ghi sau cùng (số id lớn hơn).
  // Phần 4: đổi giá là thêm dòng mới, dùng ngay; một ngày đổi nhiều lần được.
  function currentPrices(rows, today) {
    const out = {};
    rows.filter(r => r.effective_from <= today)
      .sort((a, b) => a.effective_from < b.effective_from ? -1 : a.effective_from > b.effective_from ? 1 : (Number(a.id) || 0) - (Number(b.id) || 0))
      .forEach(r => { (out[r.group_code] = out[r.group_code] || {})[r.sku] = r.price; });
    return out;
  }

  // Giá vốn đang dùng của từng sản phẩm: cùng cách chọn như giá bán (ngày gần nhất không sau hôm nay, cùng ngày lấy dòng ghi sau).
  function currentCosts(rows, today) {
    const g = currentPrices(rows.map(r => ({ id: r.id, group_code: "_", sku: r.sku, price: Number(r.cost), effective_from: r.effective_from })), today);
    return g._ || {};
  }

  const cmpStr = (a, b) => { a = a == null ? "" : String(a); b = b == null ? "" : String(b); return a < b ? -1 : a > b ? 1 : 0; };
  // Kết quả một lần ghi bị lỗi (Codex 3f471f7..d210c5c lỗi 4, 17/12/2026):
  //   "unknown": máy chủ CÓ THỂ đã nhận (lỗi mạng, phản hồi bị cắt "terminated", hết giờ, cổng trung gian 502/503/504, mã 0/408);
  //   "failed": máy chủ trả lời rõ là không ghi (từ chối, sai dữ liệu, thiếu quyền…).
  // Chưa rõ thì không được bảo người dùng ghi lại (dễ ghi trùng).
  const UNKNOWN_HTTP = [0, 408, 502, 503, 504];
  const UNKNOWN_MSG = /Failed to fetch|NetworkError|network|Load failed|fetch failed|\bterminated\b|AbortError|aborted|timed? ?out|ECONNRESET|socket hang up|other side closed|Bad Gateway|Gateway Time-?out|Service Unavailable/i;
  function writeStatus(er) {
    if (!er) return "failed";
    const st = typeof er === "object" ? (er.httpStatus !== undefined ? er.httpStatus : er.status) : undefined;
    if (st !== undefined && st !== null && UNKNOWN_HTTP.includes(Number(st))) return "unknown";
    // Phản hồi đọc không được (Codex d210c5c..0514ca9 lỗi 2): 2xx mà JSON hỏng hoặc thiếu kết quả bắt buộc → máy chủ có thể đã ghi.
    if (er && typeof er === "object" && er.hh86Unreadable) return "unknown";
    if (st !== undefined && st !== null && Number(st) >= 200 && Number(st) < 300) return "unknown";
    // Có mã lỗi của PostgreSQL/PostgREST: máy chủ đã trả lời (giao dịch đã hủy, không ghi gì).
    if (er && typeof er === "object" && /^([0-9A-Z]{5}|PGRST\d+)$/.test(String(er.code || ""))) return "failed";
    // 5xx không có mã của PostgreSQL/PostgREST (lỗi của cổng trung gian, chuỗi lỗi): không chắc máy chủ chưa ghi.
    if (st !== undefined && st !== null && Number(st) >= 500) return "unknown";
    return UNKNOWN_MSG.test(String((er && er.message) || er || "")) ? "unknown" : "failed";
  }

  // Trường bắt buộc của kết quả một lần ghi (Codex 0514ca9..2316084 lỗi 8, 18/12/2026): mỗi thao tác cần đúng những trường nó dùng
  // để đi tiếp (ví dụ tạo đơn cần order_no, xác nhận đơn cần order_no và grand_total). Trả danh sách trường thiếu trên mọi dòng
  // kết quả; rỗng là đủ. Thiếu thì lần ghi là "chưa rõ": máy chủ đã nhận nhưng app không đọc được.
  // Codex 2316084..0785853 lỗi 5, 8 (18/12/2026): kiểm cả KIỂU và CẤU TRÚC, không chỉ có/không:
  //   - kết quả phải là một đối tượng (hoặc danh sách đối tượng); {} hay chuỗi, số, true… thì thiếu mọi trường;
  //   - "tên" là trường bắt buộc: phải có, khác null, đúng kiểu theo tên (FIELD_TYPES; số tiền là số nguyên, mã là chuỗi…);
  //   - "tên?" là trường được phép trống (theo migration, cột cho phép null): phải CÓ trong kết quả, null được, có giá trị thì đúng kiểu.
  //   Ví dụ grand_total là "abc", 1.5 hay "100" (chuỗi) thì thiếu grand_total ("chưa rõ"), không bao giờ in NaN.
  const isMoneyInt = v => typeof v === "number" && Number.isSafeInteger(v);
  const isText = v => typeof v === "string" && v.trim() !== "";
  const FIELD_TYPES = {
    uuid: ["id", "customer_id", "order_id", "payment_id", "owner_id", "created_by", "order_line_id", "adjustment_id", "reversal_id", "req_id", "supplier_id"],
    int: ["category_id", "order_no", "grand_total", "goods_total", "surcharge_total", "discount_total", "amount", "goods_change", "surcharge_change", "surcharge_bp",
      "shipping_cost", "cost", "manual_cycle_days", "pay_days", "con_no"],
    text: ["status", "code", "name", "group_code", "sku", "task_group", "action", "channel", "kind", "method"],
    time: ["contacted_at", "created_at", "paid_on", "delivered_at"],
    bool: ["repeat", "is_deposit", "is_active"],
  };
  // Mã (id, *_id): chuỗi không rỗng (máy chủ thật trả uuid; không đòi đúng dạng uuid để không chặn nhầm khi khóa là mã chữ như sku).
  const FIELD_CHECK = { uuid: isText, int: isMoneyInt, text: isText,
    time: v => typeof v === "string" && !Number.isNaN(Date.parse(v)), bool: v => typeof v === "boolean" };
  // Kiểu khóa "id" theo từng bảng, lấy từ migration (Codex 0785853..27d793e lỗi 3, 18/12/2026): các bảng dưới có khóa số
  // (bigint/smallint identity), id là số nguyên dương; bảng còn lại khóa uuid (chuỗi). category_id trỏ tới expense_categories (số).
  const NUM_ID_TABLES = ["settings", "product_costs", "group_prices", "payment_allocations", "order_line_costs", "expense_categories",
    "month_closes", "backup_log", "audit_log"];
  const typeOfField = (k, table) => k === "id" && table && NUM_ID_TABLES.includes(table) ? "posint"
    : Object.keys(FIELD_TYPES).find(ty => FIELD_TYPES[ty].includes(k)) || null;
  FIELD_CHECK.posint = v => isMoneyInt(v) && v > 0;
  // Tập trạng thái hợp lệ theo từng bảng (ràng buộc check của migration; Codex 0785853..27d793e lỗi 8). Hàm ghi một lần
  // trả trạng thái của bảng nó ghi ("rpc:<tên hàm>").
  const APPROVAL = ["pending", "approved", "rejected"];
  const STATUS_SETS = { payments: ["pending", "confirmed", "rejected"], deposit_uses: APPROVAL, refunds: APPROVAL, order_adjustments: APPROVAL,
    delivery_reversals: APPROVAL, orders: ["draft", "confirmed", "delivered", "cancelled"], customers: ["prospect", "active", "stopped"],
    "rpc:hh86_ghi_tra_hang": APPROVAL, "rpc:hh86_ghi_huy_giao": APPROVAL, "rpc:hh86_ghi_duyet_dieu_chinh": APPROVAL };
  function fieldOk(k, v, table) {
    if (v === undefined || v === null || v === "") return false;
    if (typeof v === "number" && !Number.isFinite(v)) return false;
    if (k === "status" && table && STATUS_SETS[table]) return STATUS_SETS[table].includes(v);
    const ty = typeOfField(k, table);
    return ty ? FIELD_CHECK[ty](v) : true;
  }
  // one: thao tác cần MỘT đối tượng (.single(), hàm ghi một lần): nhận mảng (kể cả một dòng) là sai cấu trúc -> thiếu mọi trường.
  function missingFields(data, need, table, one) {
    if (!need || !need.length) return [];
    const names = need.map(k => String(k).replace(/\?$/, ""));
    if (one && Array.isArray(data)) return names;
    const rows = Array.isArray(data) ? data : [data];
    if (!rows.length) return names;
    const miss = new Set();
    for (const r of rows) need.forEach((spec, i) => {
      const k = names[i], opt = /\?$/.test(String(spec));
      if (!r || typeof r !== "object" || Array.isArray(r) || !Object.prototype.hasOwnProperty.call(r, k)) { miss.add(k); return; }
      const v = r[k];
      if (opt && v === null) return;
      if (!fieldOk(k, v, table)) miss.add(k);
    });
    return [...miss];
  }

  // Gom dữ liệu thô từ Supabase thành dữ liệu cho 2 màn hình.
  function buildModel(raw, today) {
    const groups = raw.groups.filter(g => g.is_active).map(g => ({
      id: g.code, name: g.name, defaultCycleDays: g.default_cycle_days, payDays: g.default_pay_days }));
    const products = raw.products.filter(p => p.is_active).map(p => ({ sku: p.sku, name: p.name, slipName: p.slip_name || "", unit: p.base_unit }));
    const groupPrices = currentPrices(raw.groupPrices, today);
    const names = Object.fromEntries(raw.profiles.map(p => [p.id, p.full_name]));

    const promised = {};
    raw.promises.filter(p => p.kind === "price" && p.status === "open" && p.promised_on <= today)
      // Thứ tự cố định (Codex d210c5c lỗi 2, 17/12/2026): ngày hứa, rồi lúc ghi, rồi mã; lời hứa sau cùng thắng.
      // Không phụ thuộc thứ tự máy chủ trả về.
      .sort((a, b) => cmpStr(a.promised_on, b.promised_on) || cmpStr(a.created_at, b.created_at) || cmpStr(a.id, b.id))
      .forEach(p => { (promised[p.customer_id] = promised[p.customer_id] || {})[p.sku] = { price: p.promised_price, date: p.promised_on }; });

    // Giá đã bán cho từng khách (chủ chọn 2aA, 06/12/2026): lấy dòng gần nhất của mỗi sản phẩm trên các đơn không hủy.
    // Chỉ nhớ khi dòng đó là giá chủ tự sửa hoặc giá đã hứa; dòng gần nhất theo giá mặc định thì không nhớ (đi theo giá mặc định).
    const remembered = rememberedPrices(raw);

    const delivered = {};
    raw.orders.filter(o => o.status === "delivered" && o.delivery_on)
      .forEach(o => (delivered[o.customer_id] = delivered[o.customer_id] || []).push(o));
    const orderCustomer = Object.fromEntries(raw.orders.map(o => [o.id, o.customer_id]));
    const deliveredIds = new Set(raw.orders.filter(o => o.status === "delivered").map(o => o.id));
    const usage = {};
    raw.lines.filter(l => deliveredIds.has(l.order_id) && !l.removed_at).forEach(l => {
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

    // Lịch sử đơn và trả tiền của từng khách (bản hoàn chỉnh, 05/12/2026).
    const hist = buildHistory(raw, names);
    // Giá vốn (chỉ chủ tải; người khác các danh sách này rỗng): giá vốn sản phẩm đang dùng, giá vốn riêng theo khách.
    const costs = currentCosts(raw.productCosts || [], today);
    const costMemory = rememberedCosts(raw);
    // Tiền trả trước của khách (khách trả dư khi không còn nợ), lấy từ máy chủ.
    const credits = Object.fromEntries((raw.credits || []).map(x => [x.customer_id, Number(x.credit)]));
    // Phần tiền trả trước đang chờ chủ duyệt hoàn (07/12/2026): đã giữ lại, không còn tự trừ vào nợ.
    const refundPending = Object.fromEntries((raw.credits || []).map(x => [x.customer_id, Number(x.refund_pending) || 0]));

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
        deliveryPlace: c.delivery_place, promised: promised[c.id] || {}, remembered: remembered[c.id] || {},
        costMemory: costMemory[c.id] || {},
        credit: Math.max(0, credits[c.id] || 0), refundPending: refundPending[c.id] || 0,
        orders: (hist.orders[c.id] || []), payments: (hist.payments[c.id] || []),
        kgPerMonth: kgPerMonth(hist.orders[c.id] || [], today), payAfter: payAfter(hist.orders[c.id] || []),
      };
    });
    return { today, defaultBp: raw.settings.default_surcharge_bp, groups, products, groupPrices, customers, costs,
      productCostRows: raw.productCosts || [], lineCostRows: raw.lineCosts || [],
      minMargin: raw.settings.min_margin_per_kg === undefined || raw.settings.min_margin_per_kg === null ? null : Number(raw.settings.min_margin_per_kg) };
  }

  const RETAIL_GROUP = "retail";   // nhóm Khách lẻ dùng giá lẻ; mọi nhóm khác dùng giá sỉ
  function rememberedPrices(raw) {
    const ord = Object.fromEntries((raw.orders || []).filter(o => o.status !== "cancelled" && o.status !== "draft").map(o => [o.id, o]));
    const last = {};
    (raw.lines || []).filter(l => !l.removed_at && ord[l.order_id]).forEach(l => {
      const o = ord[l.order_id], k = o.customer_id + "|" + l.sku, cur = last[k];
      if (!cur || Number(o.order_no) > Number(cur.o.order_no) || (o.order_no === cur.o.order_no && String(l.id) > String(cur.l.id))) last[k] = { o, l };
    });
    const out = {};
    Object.values(last).forEach(({ o, l }) => {
      if (l.price_source !== "manual" && l.price_source !== "promised") return;
      (out[o.customer_id] = out[o.customer_id] || {})[l.sku] = { price: Number(l.unit_price), date: o.delivery_on || null, no: o.order_no };
    });
    return out;
  }

  // Gom đơn, dòng đơn, khoản nợ, tiền thu thành lịch sử từng khách.
  // Ngày trả đủ của một đơn = ngày của khoản thu cuối cùng được trừ vào khoản nợ của đơn đó, khi đơn đã hết nợ.
  function buildHistory(raw, names) {
    // Dòng đã bỏ (phần 2) tách riêng: không tính tiền, không in phiếu, không tính kg.
    const linesBy = {}, removedBy = {};
    const costOf = latestLineCosts(raw);
    (raw.lines || []).forEach(l => {
      const target = l.removed_at ? removedBy : linesBy;
      (target[l.order_id] = target[l.order_id] || []).push({ id: l.id, sku: l.sku, unit: l.unit, qty: Number(l.qty_ordered),
        price: Number(l.unit_price), amount: Number(l.line_amount), removedAt: l.removed_at || null, cost: costOf[l.id] || null, createdAt: l.created_at || "" });
    });
    // Codex 609e71c mục 3 (16/12/2026): thứ tự ổn định, giống máy chủ (tạo lúc, rồi id), không phụ thuộc thứ tự bản ghi trả về.
    // Codex 19f9b16 mục 2: so giờ theo thời gian thật (tsKey), không so chuỗi theo ngôn ngữ.
    const byTimeId = ka => (a, b) => { const x = tsKey(ka(a)), y = tsKey(ka(b)); return (x < y ? -1 : x > y ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); };
    [linesBy, removedBy].forEach(m => Object.values(m).forEach(list => list.sort(byTimeId(x => x.createdAt))));
    const expBy = {};
    (raw.expenses || []).forEach(e => (expBy[e.order_id] = expBy[e.order_id] || []).push({ id: e.id, kind: e.kind, amount: Number(e.amount),
      note: e.note || "", at: e.created_at }));
    Object.values(expBy).forEach(list => list.sort((a, b) => (a.at || "").localeCompare(b.at || "")));
    const lineOrder = Object.fromEntries((raw.lines || []).map(l => [l.id, l.order_id]));
    // Giá vốn máy chủ tự ghi cho dòng điều chỉnh khác sản phẩm (Sửa ghi sai, Giao nhầm; từ 06/12/2026). Chỉ chủ tải được.
    const adjCost = {};
    (raw.lineCosts || []).forEach(r => { if (r.adjustment_id && (!adjCost[r.adjustment_id] || Number(r.id) > adjCost[r.adjustment_id].id))
      adjCost[r.adjustment_id] = { id: Number(r.id), cost: Number(r.unit_cost) }; });
    const unitOfSku = Object.fromEntries((raw.products || []).map(p => [p.sku, p.base_unit]));
    const adjBy = {};
    (raw.adjustments || []).forEach(a => {
      const oid = lineOrder[a.order_line_id]; if (!oid) return;
      (adjBy[oid] = adjBy[oid] || []).push({ id: a.id, lineId: a.order_line_id, kind: a.kind, sku: a.sku, price: Number(a.unit_price),
        qty: Number(a.qty_change), goods: Number(a.goods_change), surcharge: Number(a.surcharge_change), reason: a.reason,
        status: a.status, nguon: a.nguon || null, at: a.created_at, by: a.created_by, approvedBy: a.approved_by || null, reasonCode: a.reason_code || null,
        approvedAt: a.approved_at || null, cost: adjCost[a.id] ? adjCost[a.id].cost : null, unit: unitOfSku[a.sku] || "kg" });
    });
    // Codex 609e71c mục 3: điều chỉnh xếp theo thời điểm có hiệu lực (lúc duyệt; chưa duyệt thì lúc ghi), rồi theo id.
    Object.values(adjBy).forEach(list => list.sort(adjOrder));
    const recBy = {};
    // Khoản nợ đã bỏ (Hủy việc giao, từ 06/12/2026) không phải khoản nợ đang tính của đơn.
    // Khoản nợ phí ship (Bước 3a, 07/12/2026) gắn với đơn nhưng không phải khoản nợ tiền hàng của đơn.
    // Khoản nợ tiền hàng hỏng khách chịu (Bước 3b, 11/12/2026) cũng gắn với đơn nhưng không phải khoản nợ tiền hàng của đơn.
    (raw.balances || []).forEach(b => { if (b.order_id && !b.voided_at && b.source_kind !== "fee" && b.source_kind !== "damage") recBy[b.order_id] = b; });
    // Cước gửi/hoàn của từng đơn (cũ trước, mới sau), kèm khoản nợ phí (trường hợp HH86 trả hộ, khách chịu).
    const feeOfShip = {}, balById = Object.fromEntries((raw.balances || []).map(b => [b.id, b]));
    (raw.feeLinks || []).forEach(f => { if (f.shipping_id && balById[f.id]) feeOfShip[f.shipping_id] = balById[f.id]; });
    const shipBy = {};
    (raw.shippings || []).forEach(x => {
      const fb = feeOfShip[x.id];
      (shipBy[x.order_id] = shipBy[x.order_id] || []).push({ id: x.id, payerCase: x.payer_case,
        amount: x.amount === null || x.amount === undefined ? null : Number(x.amount), method: x.method || null, date: x.recorded_on,
        at: x.created_at, by: x.created_by || null, note: x.note || "", adjustmentId: x.adjustment_id || null, reversalId: x.reversal_id || null,
        voidedAt: x.voided_at || null, voidedBy: x.voided_by || null, voidReason: x.void_reason || "",
        fee: fb ? { id: fb.id, amount: Number(fb.goods_due), outstanding: Number(fb.total_outstanding), voided: !!fb.voided_at } : null });
    });
    Object.values(shipBy).forEach(list => list.sort((a, b) => (a.at || "").localeCompare(b.at || "")));
    // Hàng hoàn về của từng đơn (Bước 3b, 11/12/2026), cũ trước. Giá vốn chụp lại chỉ có khi là chủ hoặc kế toán.
    // Khách chịu ở đơn hủy: khoản nợ damage gắn với dòng.
    const dmgOfRg = {};
    (raw.damageLinks || []).forEach(f => { if (f.returned_goods_id && balById[f.id]) dmgOfRg[f.returned_goods_id] = balById[f.id]; });
    const rgCost = raw.rgCosts || {};
    const rgBy = {};
    (raw.returned || []).forEach(g => {
      const db = dmgOfRg[g.id];
      (rgBy[g.order_id] = rgBy[g.order_id] || []).push({ id: g.id, orderId: g.order_id, lineId: g.order_line_id, adjustmentId: g.adjustment_id || null,
        reversalId: g.reversal_id || null, sku: g.sku, unit: g.unit, qty: Number(g.qty), condition: g.condition, payer: g.payer || null,
        chargeAdjustmentId: g.charge_adjustment_id || null, cost: rgCost[g.id] === null || rgCost[g.id] === undefined ? null : Number(rgCost[g.id]),
        date: g.recorded_on, at: g.created_at, by: g.created_by || null, note: g.note || "",
        voidedAt: g.voided_at || null, voidedBy: g.voided_by || null, voidReason: g.void_reason || "",
        damage: db ? { id: db.id, goods: Number(db.goods_due), amount: Number(db.goods_due) + Number(db.surcharge_due || 0),
          outstanding: Number(db.total_outstanding), voided: !!db.voided_at } : null });
    });
    Object.values(rgBy).forEach(list => list.sort((a, b) => (a.at || "").localeCompare(b.at || "")));
    // Yêu cầu Hủy việc giao của từng đơn (cũ trước, mới sau).
    // old_amount máy chủ chụp là tiền hàng CỘNG phụ thu; phần phụ thu nằm ở khoản nợ đã bỏ của đúng yêu cầu đó.
    const revBy = {}, voidSur = Object.fromEntries((raw.voidedRecs || []).map(x => [x.voided_reversal_id, Number(x.surcharge_amount) || 0]));
    (raw.reversals || []).forEach(r => (revBy[r.order_id] = revBy[r.order_id] || []).push({ id: r.id, kind: r.kind, reason: r.reason,
      reasonCode: r.reason_code || null, cancelKind: r.cancel_kind || null,
      status: r.status, at: r.created_at, by: r.created_by, decidedAt: r.decided_at || null, decidedBy: r.decided_by || null,
      note: r.decision_note || "", monthClosed: !!r.month_closed, oldDeliveredAt: r.old_delivered_at || null, oldDeliveryOn: r.old_delivery_on || null,
      oldAmount: r.old_amount === null || r.old_amount === undefined ? null : Number(r.old_amount),
      oldSurcharge: voidSur[r.id] ?? null,
      oldShip: Number(r.old_shipping_cost) || 0, oldShipPayer: r.old_shipping_payer || null }));
    Object.values(revBy).forEach(list => list.sort((a, b) => (a.at || "").localeCompare(b.at || "")));
    const payById = Object.fromEntries((raw.payments || []).map(p => [p.id, p]));
    const lastPay = {};
    (raw.allocations || []).forEach(a => {
      // Dòng trừ ngược (tiền dư chuyển sang trả trước, từ 06/12/2026) không phải một lần trả.
      if (a.release_id || Number(a.goods_part) + Number(a.surcharge_part) < 0) return;
      const p = payById[a.payment_id]; if (!p) return;
      if (!lastPay[a.receivable_id] || p.paid_on > lastPay[a.receivable_id]) lastPay[a.receivable_id] = p.paid_on;
    });
    // Tiền dư chuyển sang trả trước (Bước 1, 06/12/2026): khách đã trả cho đơn rồi trả hàng hoặc hủy.
    const orderNoOf = Object.fromEntries((raw.orders || []).map(o => [o.id, o.order_no]));
    const releasedBy = {}, releases = {};
    (raw.releases || []).forEach(r => {
      const amount = Number(r.goods_part) + Number(r.surcharge_part);
      if (r.order_id) releasedBy[r.order_id] = (releasedBy[r.order_id] || 0) + amount;
      (releases[r.customer_id] = releases[r.customer_id] || []).push({ id: r.id, date: todayLocal(new Date(r.created_at)), at: r.created_at,
        amount, orderId: r.order_id || null, orderNo: r.order_id ? (orderNoOf[r.order_id] ?? null) : null,
        toDeposit: !!r.to_deposit, source: r.source, reason: r.reason || "" });
    });
    const orders = {}, payments = {};
    (raw.orders || []).filter(o => o.status !== "draft").forEach(o => {
      const r = recBy[o.id];
      const out = r ? Number(r.total_outstanding) : null;
      const x = {
        id: o.id, no: o.order_no, status: o.status, deliveryOn: o.delivery_on, orderedOn: o.ordered_on || null, deliveredAt: o.delivered_at || null,
        deliveredBy: o.delivered_by ? (names[o.delivered_by] || null) : null, place: o.delivery_place,
        shippingPayer: o.shipping_payer, shippingCost: o.shipping_cost === null || o.shipping_cost === undefined ? null : Number(o.shipping_cost),
        bp: o.surcharge_bp, goods: Number(o.goods_total), surcharge: Number(o.surcharge_total), total: Number(o.grand_total),
        discount: Number(o.discount_total || 0),
        lines: linesBy[o.id] || [], removedLines: removedBy[o.id] || [], adjustments: adjBy[o.id] || [],
        cancelRequestedAt: o.cancel_requested_at || null, cancelRequestedBy: o.cancel_requested_by || null,
        // Người hủy (14/12/2026): máy chủ ghi lúc đơn chuyển sang Đã hủy; trống = máy chủ tự hủy hoặc đơn cũ không tìm được.
        cancelledBy: o.status === "cancelled" ? o.cancelled_by || null : null,
        cancelReason: o.cancel_reason || null, proposedBp: o.proposed_surcharge_bp ?? null, customerId: o.customer_id,
        // Bước 3a: mã lý do hủy, loại hủy, giờ hủy. Đơn hủy qua "Hủy việc giao" trước khi có cột giờ hủy: lấy giờ duyệt yêu cầu.
        cancelReasonCode: o.cancel_reason_code || null, cancelKind: o.cancel_kind || null,
        cancelledAt: o.status !== "cancelled" ? null : (o.cancelled_at || ((revBy[o.id] || []).filter(r => r.kind === "cancel_order" && r.status === "approved")
          .map(r => r.decidedAt).filter(Boolean).sort().pop()) || null),
        shippings: shipBy[o.id] || [],
        returned: rgBy[o.id] || [],
        due: r ? r.due_on : null, outstanding: out, paid: r ? Number(r.goods_paid) + Number(r.surcharge_paid) : 0,
        // Tiền phải thu sau điều chỉnh theo công nợ (dùng để kiểm chéo với phiếu, Codex d210c5c lỗi 1, 17/12/2026).
        paidFullOn: r && out <= 0 ? (lastPay[r.id] || null) : null,
        released: releasedBy[o.id] || 0,
        reversals: revBy[o.id] || [], pendingReversal: (revBy[o.id] || []).find(r => r.status === "pending") || null,
        undone: (revBy[o.id] || []).some(r => r.status === "approved" && r.kind === "undo_delivery"),
        deliveryDateReason: o.delivery_date_reason || null,
        expenses: expBy[o.id] || [], profitApprovedAt: o.profit_approved_at || null, profitApprovedBy: o.profit_approved_by || null,
        createdBy: o.created_by || null,
        createdAt: o.created_at || null,
      };
      (orders[o.customer_id] = orders[o.customer_id] || []).push(x);
    });
    Object.values(orders).forEach(list => list.sort((a, b) =>
      (b.deliveryOn || "").localeCompare(a.deliveryOn || "") || b.no - a.no));
    // Phần 3: lịch sử trả tiền có cả tiền cọc và khoản bị từ chối (ghi rõ), không ẩn dòng nào.
    (raw.payments || []).forEach(p =>
      (payments[p.customer_id] = payments[p.customer_id] || []).push({ date: p.paid_on, amount: Number(p.amount), method: p.method, status: p.status,
        deposit: !!p.is_deposit, orderId: p.order_id || null }));
    // Dòng tiền dư nằm chung lịch sử trả tiền, ghi rõ là chuyển từ đơn nào (không phải tiền mới thu).
    Object.entries(releases).forEach(([cid, list]) => list.forEach(r =>
      (payments[cid] = payments[cid] || []).push(Object.assign({ release: true, status: "approved" }, r))));
    // Hoàn tiền cho khách (07/12/2026): tiền ra, nằm chung lịch sử trả tiền. Ngày là ngày có hiệu lực; chưa duyệt thì ngày gửi.
    (raw.refunds || []).forEach(r =>
      (payments[r.customer_id] = payments[r.customer_id] || []).push({ refund: true, id: r.id,
        date: r.refunded_on || todayLocal(new Date(r.created_at)), at: r.created_at, amount: Number(r.amount), method: r.method,
        kind: r.kind, paymentId: r.payment_id || null, status: r.status, reason: r.reason, note: r.note || "",
        by: r.created_by || null, decidedBy: r.decided_by || null, decidedAt: r.decided_at || null, decisionNote: r.decision_note || "" }));
    Object.values(payments).forEach(list => list.sort((a, b) => b.date.localeCompare(a.date) || (b.at || "").localeCompare(a.at || "")));
    return { orders, payments };
  }

  // ---------- Giá vốn theo dòng đơn, giá vốn riêng theo khách, lãi (chỉ chủ; chủ duyệt 06/12/2026) ----------
  // Giá vốn đang dùng của một dòng đơn: lần ghi sau cùng (id lớn nhất) cho đúng sản phẩm của dòng. Không có = chưa có giá vốn.
  function latestLineCosts(raw) {
    const skuOf = Object.fromEntries((raw.lines || []).map(l => [l.id, l.sku]));
    const out = {};
    (raw.lineCosts || []).forEach(r => {
      if (r.adjustment_id || skuOf[r.order_line_id] !== r.sku) return;
      const cur = out[r.order_line_id];
      if (!cur || Number(r.id) > cur.id)
        out[r.order_line_id] = { id: Number(r.id), cost: Number(r.unit_cost), source: r.source, kind: r.kind, note: r.note || "", at: r.created_at };
    });
    return out;
  }
  // Giá vốn riêng của khách cho từng sản phẩm (cùng cách máy chủ tự điền): lần ghi giá vốn sau cùng trên các đơn của khách
  // (bỏ đơn nháp, đơn hủy, dòng đã bỏ). Lần đó là chủ chỉnh hoặc chép từ lần chủ chỉnh thì nhớ; là giá vốn sản phẩm thì thôi nhớ.
  // Ngày ghi kèm là ngày chủ chỉnh gần nhất.
  function rememberedCosts(raw) {
    const ord = Object.fromEntries((raw.orders || []).filter(o => o.status === "confirmed" || o.status === "delivered").map(o => [o.id, o]));
    const line = Object.fromEntries((raw.lines || []).filter(l => !l.removed_at && ord[l.order_id]).map(l => [l.id, l]));
    const last = {}, lastOwner = {};
    (raw.lineCosts || []).slice().sort((a, b) => Number(a.id) - Number(b.id)).forEach(r => {
      const l = line[r.order_line_id]; if (!l || l.sku !== r.sku || r.adjustment_id) return;
      const k = ord[l.order_id].customer_id + "|" + r.sku;
      last[k] = r;
      if (r.source === "owner") lastOwner[k] = r;
    });
    const out = {};
    Object.entries(last).forEach(([k, r]) => {
      if (r.source !== "owner" && r.source !== "customer") return;
      const [cid, sku] = k.split("|"), o = lastOwner[k] || r;
      (out[cid] = out[cid] || {})[sku] = { cost: Number(r.unit_cost), note: r.note || "", date: o.created_at ? dateOf(o.created_at) : null };
    });
    return out;
  }
  // Giá vốn tự điền cho một dòng mới: giá vốn riêng của khách, nếu không có thì giá vốn sản phẩm, nếu không có thì chưa có.
  function costFor(D, c, sku) {
    const m = c && c.costMemory ? c.costMemory[sku] : null;
    if (m) return { cost: m.cost, costSource: "customer", costDate: m.date, costNote: m.note };
    const pc = D.costs ? D.costs[sku] : undefined;
    if (pc !== undefined && pc !== null) return { cost: Number(pc), costSource: "product", costDate: null, costNote: "" };
    return { cost: null, costSource: "none", costDate: null, costNote: "" };
  }
  // Lãi: items = [{ qty, unit, amount (tiền hàng của dòng), cost (giá vốn mỗi đơn vị, null = chưa có) }].
  // revenue: tiền hàng sau chiết khấu (và điều chỉnh đã duyệt). expenses: chi phí phát sinh (cước HH86 chịu + các khoản khác).
  // Thiếu giá vốn ở dòng nào thì giá vốn, lãi gộp, tổng chi phí, lãi sau chi phí = null (N/A), không hiện số sai.
  function profitOf(items, revenue, expenses) {
    const missing = items.filter(i => i.cost === null || i.cost === undefined).length;
    const cost = items.reduce((s, i) => s + (i.cost === null || i.cost === undefined ? 0 : lineAmount(i.qty, i.cost)), 0);
    const kg = Math.round(items.reduce((s, i) => s + (i.unit === "kg" ? i.qty : 0), 0) * 1000) / 1000;
    const ok = !missing;
    const profit = ok ? revenue - cost - expenses : null;
    return { revenue, cost: ok ? cost : null, gross: ok ? revenue - cost : null, expenses, totalCost: ok ? cost + expenses : null,
      profit, kg, perKg: ok && kg > 0 ? Math.round(profit / kg) : null, missing };
  }
  // Lãi của một đơn đã ghi. over: { lineId: giá vốn } để xem trước khi chủ đang chỉnh; extra: chi phí phát sinh đang nhập thêm.
  // Có tính điều chỉnh đã duyệt (thiếu hàng, trả hàng, giao nhầm, đổi giá).
  function orderProfit(D, o, over, extra) {
    over = over || {};
    const costOfLine = l => over[l.id] !== undefined ? over[l.id] : (l.cost ? l.cost.cost : null);
    const items = o.lines.map(l => ({ qty: l.qty, unit: l.unit, amount: l.amount, cost: costOfLine(l) }));
    // Codex 5ebca6e mục 1: đơn có tiền hàng mà không có dòng nào là dữ liệu thiếu (bị cắt), không tính lãi (N/A).
    if (!o.lines.length && o.goods) items.push({ qty: 0, unit: "kg", amount: 0, cost: null });
    let revenue = o.goods;
    const lineById = Object.fromEntries(o.lines.map(l => [l.id, l]));
    (o.adjustments || []).filter(a => a.status === "approved").forEach(a => {
      revenue += a.goods;
      if (!a.qty) return;
      const l = lineById[a.lineId];
      const unit = l ? l.unit : "kg";
      const cost = l && a.sku === l.sku ? costOfLine(l)
        : a.cost !== null && a.cost !== undefined ? a.cost
        : (D.costs && D.costs[a.sku] !== undefined ? Number(D.costs[a.sku]) : null);
      items.push({ qty: a.qty, unit, amount: a.goods, cost });
    });
    const exp = (o.expenses || []).reduce((s, e) => s + e.amount, 0) + (o.shippingCost || 0) + (extra || 0);
    return profitOf(items, revenue, exp);
  }
  // Ngày tính tháng của đơn đã giao (phần 3, 06/12/2026): ngày giao (app ghi theo giờ Việt Nam lúc bấm giao);
  // thiếu ngày giao thì lấy giờ giao máy chủ ghi, đổi sang giờ Việt Nam. Không lấy giờ máy chủ trước: đơn nhập từ sổ cũ
  // có giờ đó là lúc nhập. Máy chủ dùng cùng quy tắc (private.order_month) khi chốt tháng.
  function profitDay(o) { return o.deliveryOn || (o.deliveredAt ? dateOf(o.deliveredAt) : null); }
  // Báo cáo lãi theo tháng (chỉ chủ): các đơn đã giao, theo ngày giao thật (giờ Việt Nam). Mỗi tháng có trong [from, to] một dòng.
  function monthlyProfit(D, from, to) {
    const months = [];
    for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
      months.push(m);
      const [y, mm] = m.split("-").map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${pad2(mm + 1)}`;
    }
    const rows = Object.fromEntries(months.map(m => [m, { month: m, orders: 0, revenue: 0, cost: 0, expenses: 0, missing: 0,
      cancelled: 0, cancelledExp: 0, returnShip: 0, undoneShip: 0, fee: 0, discard: 0, dmgRev: 0, dmgCost: 0 }]));
    const inRange = d => d && d >= from && d <= to ? rows[d.slice(0, 7)] : null;
    D.customers.forEach(c => c.orders.forEach(o => {
      // Hàng hoàn về (Bước 3b): theo ngày ghi. HH86 chịu → "Hàng hoàn hỏng"; khách chịu ở đơn hủy (cả đơn đã hủy) → tiền hàng và giá vốn phần đó.
      // Khách chịu khi trả hàng: điều chỉnh "Khách chịu hàng hỏng" đã nằm trong lãi của đơn.
      (o.returned || []).forEach(g => {
        if (g.voidedAt || g.condition !== "discard") return;
        const rr = inRange(g.date); if (!rr) return;
        if (g.payer === "shop") { if (g.cost === null) rr.missing++; else rr.discard += lineAmount(g.qty, g.cost); }
        else if (g.damage && !g.damage.voided) { rr.dmgRev += g.damage.goods; if (g.cost === null) rr.missing++; else rr.dmgCost += lineAmount(g.qty, g.cost); }
        // Ca biên (14/12/2026): đơn đã hủy, phần khách chịu bằng 0 (chiết khấu 100%) nên không có khoản nợ riêng; giá vốn vẫn tính, như máy chủ.
        else if (!g.damage && o.status === "cancelled" && g.payer === "customer" && g.chargeAdjustmentId) { if (g.cost === null) rr.missing++; else rr.dmgCost += lineAmount(g.qty, g.cost); }
      });
      // Cước chiều đi của lần giao bị "Đưa về chưa giao" (soát chéo mục 15): theo ngày duyệt, như máy chủ.
      (o.reversals || []).forEach(rv => {
        if (rv.kind !== "undo_delivery" || rv.status !== "approved" || !rv.oldShip) return;
        const rr = inRange(rv.decidedAt ? todayLocal(new Date(rv.decidedAt)) : null); if (rr) rr.undoneShip += rv.oldShip;
      });
      // Đơn đã hủy (Bước 3a): cước mất (chiều đi HH86 trả) và chi phí phát sinh tính vào tháng của ngày hủy.
      if (o.status === "cancelled") {
        const r = inRange(o.cancelledAt ? todayLocal(new Date(o.cancelledAt)) : null); if (!r) return;
        r.cancelled++; r.cancelledExp += (o.shippingCost || 0) + (o.expenses || []).reduce((x, e) => x + e.amount, 0);
        return;
      }
      const r = o.status === "delivered" ? inRange(profitDay(o)) : null; if (!r) return;
      const p = orderProfit(D, o);
      r.orders++; r.revenue += p.revenue; r.expenses += p.expenses; r.missing += p.missing;
      if (!p.missing) r.cost += p.cost;
    }));
    // Cước gửi/hoàn (Bước 3a): theo ngày ghi; trường hợp HH86 trả hộ, khách chịu thì có thêm "Phí ship thu của khách" cùng số.
    (D.shippings || []).forEach(x => {
      if (x.voided_at || x.amount === null || x.amount === undefined) return;
      const r = inRange(x.recorded_on); if (!r) return;
      r.returnShip += Number(x.amount);
      if (x.payer_case === "shop_billed") r.fee += Number(x.amount);
    });
    return months.map(m => {
      const r = rows[m], ok = !r.missing, all = r.expenses + r.cancelledExp + r.returnShip + r.undoneShip;
      const revenue = r.revenue + r.dmgRev, cost = r.cost + r.dmgCost;
      return { month: m, orders: r.orders, revenue, fee: r.fee, cost: ok ? cost : null, gross: ok ? revenue - cost : null,
        expenses: all, deliveredExpenses: r.expenses, cancelled: r.cancelled, cancelledExp: r.cancelledExp, returnShip: r.returnShip, undoneShip: r.undoneShip,
        discard: r.discard, dmgRev: r.dmgRev, dmgCost: r.dmgCost,
        totalCost: ok ? cost + all + r.discard : null, profit: ok ? revenue + r.fee - cost - all - r.discard : null, missing: r.missing };
    });
  }

  // Chi phí chung của một tháng ("yyyy-mm"), chỉ chủ (phần 3, 06/12/2026): theo từng loại, nhóm Lương, tổng.
  // Loại đã ẩn vẫn tính (khoản cũ không mất). Dòng số âm là điều chỉnh.
  function monthGeneral(D, month) {
    const cats = D.expCats || [], rows = (D.monthlyExp || []).filter(e => e.month.slice(0, 7) === month);
    const byCat = cats.map(c => {
      const items = rows.filter(e => Number(e.category_id) === Number(c.id)).sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
      return { cat: c, items, total: items.reduce((x, e) => x + Number(e.amount), 0) };
    }).filter(g => g.items.length);
    const total = rows.reduce((x, e) => x + Number(e.amount), 0);
    const salary = byCat.filter(g => g.cat.is_salary).reduce((x, g) => x + g.total, 0);
    return { byCat, total, salary, count: rows.length, hasSalary: byCat.some(g => g.cat.is_salary) };
  }
  // Trạng thái chốt của tháng: lần chốt hoặc mở lại mới nhất (null = chưa chốt lần nào), lần chốt mới nhất, lịch sử (mới nhất trước).
  function closeState(D, month) {
    const hist = (D.closes || []).filter(c => c.month.slice(0, 7) === month).sort((a, b) => Number(b.id) - Number(a.id));
    const last = hist[0] || null;
    return { closed: !!last && last.action === "close", last, lastClose: hist.find(c => c.action === "close") || null, hist };
  }
  // Tháng trước của "yyyy-mm" và tháng sau.
  function monthShift(month, n) {
    const [y, m] = month.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  }

  // Giá vốn đã điều chỉnh (chỉ chủ): các dòng của đơn đã giao trong [from, to] dùng giá vốn khác giá vốn sản phẩm tại ngày đặt đơn.
  // Gom theo sản phẩm + khách. Chênh lệch = số lượng × (mặc định − đã dùng): số dương là giá vốn đã dùng thấp hơn mặc định.
  // Số lượng là số đã giao sau điều chỉnh đã duyệt (28/12/2026), đúng số mà "Giá vốn & lãi" của đơn nhân với giá vốn dòng này.
  function costAdjustments(D, from, to) {
    const rowsBy = {};
    (D.lineCostRows || []).forEach(r => (rowsBy[r.order_line_id] = rowsBy[r.order_line_id] || []).push(r));
    Object.values(rowsBy).forEach(l => l.sort((a, b) => Number(a.id) - Number(b.id)));
    const defaultAt = (sku, day) => {
      const v = currentCosts((D.productCostRows || []).filter(r => r.sku === sku), day || D.today)[sku];
      return v === undefined ? null : Number(v);
    };
    const groups = {};
    D.customers.forEach(c => c.orders.forEach(o => {
      const pday = o.status === "delivered" ? profitDay(o) : null;
      if (!pday || pday < from || pday > to) return;
      o.lines.forEach(l => {
        if (!l.cost) return;
        const day = o.orderedOn || o.deliveryOn, def = defaultAt(l.sku, day);
        if (def !== null && def === l.cost.cost) return;
        const k = l.sku + "|" + c.id;
        const g = (groups[k] = groups[k] || { sku: l.sku, customerId: c.id, lines: 0, qty: 0, unit: l.unit, defaultCost: def, usedCost: l.cost.cost,
          diff: 0, diffMissing: 0, note: "", lastAt: "", remembered: !!(c.costMemory && c.costMemory[l.sku]), events: [] });
        const qs = [l.qty, ...(o.adjustments || []).filter(a => a.status === "approved" && a.lineId === l.id && a.sku === l.sku && a.qty).map(a => a.qty)];
        g.lines++; g.qty += qs.reduce((x, q) => x + q, 0);
        if (def === null) g.diffMissing++; else g.diff += qs.reduce((x, q) => x + lineAmount(q, def) - lineAmount(q, l.cost.cost), 0);
        if ((l.cost.at || "") >= g.lastAt) { g.lastAt = l.cost.at || ""; g.defaultCost = def; g.usedCost = l.cost.cost; if (l.cost.note) g.note = l.cost.note; }
        else if (!g.note && l.cost.note) g.note = l.cost.note;
        // Từng lần ghi giá vốn của dòng (bỏ lần tự điền giá vốn sản phẩm): số cũ → số mới.
        let prev = def;
        (rowsBy[l.id] || []).filter(r => r.sku === l.sku).forEach(r => {
          const cost = Number(r.unit_cost);
          if (!(r.source === "product" && r.kind === "initial"))
            g.events.push({ orderNo: o.no, orderId: o.id, at: r.created_at, by: r.created_by || null, auto: r.kind === "initial",
              source: r.source, kind: r.kind, from: prev, to: cost, note: r.note || "" });
          prev = cost;
        });
      });
    }));
    const list = Object.values(groups).map(g => Object.assign(g, { qty: Math.round(g.qty * 1000) / 1000,
      events: g.events.sort((a, b) => (a.at || "").localeCompare(b.at || "")) }))
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || b.lines - a.lines);
    return { groups: list, total: list.reduce((s, g) => s + g.diff, 0), lines: list.reduce((s, g) => s + g.lines, 0) };
  }

  // ---------- Phần 1 bù (05/12/2026): 3 con số đầu màn Hôm nay và Đơn cần giao ----------
  // balances: các dòng receivable_balances (khoản nợ còn lại theo quyền người xem). promiseOf(cid): ngày khách hẹn trả gần nhất.
  // Cần thu hôm nay (định nghĩa đổi 24/12/2026, chủ duyệt) = khoản đã quá hạn của mọi khách + khoản đến hạn đúng hôm nay + toàn bộ nợ của khách hẹn trả
  // đúng hôm nay (không cộng trùng). Khách hẹn trả ngày SAU: chỉ tính phần đã quá hạn, như trước (todayTasks cũng không nhắc khoản đến hạn của khách này).
  // overCount, firstDue chỉ nói về khoản ĐÃ QUÁ HẠN; khoản đến hạn hôm nay đếm riêng ở dueCount, không gọi là quá hạn.
  function todayCollect(D, balances, promiseOf) {
    const by = {};
    (balances || []).filter(b => Number(b.total_outstanding) > 0).forEach(b => (by[b.customer_id] = by[b.customer_id] || []).push(b));
    const rows = [];
    Object.entries(by).forEach(([cid, list]) => {
      const debt = list.reduce((s, b) => s + Number(b.total_outstanding), 0);
      const over = list.filter(b => b.due_on < D.today).sort((a, b) => a.due_on.localeCompare(b.due_on));
      const p = promiseOf(cid), promisedToday = p === D.today;
      const due = p && p > D.today ? [] : list.filter(b => b.due_on === D.today);
      const amount = promisedToday ? debt : over.concat(due).reduce((s, b) => s + Number(b.total_outstanding), 0);
      if (amount > 0) rows.push({ cid, amount, promisedToday, overCount: over.length, firstDue: over.length ? over[0].due_on : null, dueCount: due.length });
    });
    rows.sort((a, b) => b.amount - a.amount);
    return { rows, total: rows.reduce((s, r) => s + r.amount, 0) };
  }
  // Tổng công nợ: mọi khách đang nợ, ngày dự kiến trả = ngày khách hẹn (nếu còn hẹn từ hôm nay trở đi), nếu không là hạn sớm nhất.
  function debtSchedule(D, balances, promiseOf) {
    const by = {};
    (balances || []).filter(b => Number(b.total_outstanding) > 0).forEach(b => (by[b.customer_id] = by[b.customer_id] || []).push(b));
    const rows = Object.entries(by).map(([cid, list]) => {
      const debt = list.reduce((s, b) => s + Number(b.total_outstanding), 0);
      const firstDue = list.map(b => b.due_on).sort()[0];
      const p = promiseOf(cid), promised = !!p && p >= D.today;
      const payOn = promised ? p : firstDue;
      return { cid, debt, payOn, promised, firstDue, days: daysBetween(D.today, payOn), count: list.length };
    }).sort((a, b) => a.payOn.localeCompare(b.payOn) || b.debt - a.debt);
    const total = rows.reduce((s, r) => s + r.debt, 0);
    const week = rows.filter(r => r.days >= 0 && r.days <= 7).reduce((s, r) => s + r.debt, 0);
    return { rows, total, week };
  }
  // Đơn cần giao: mọi đơn đã xác nhận, chưa giao, chưa hủy; trễ trước, rồi theo ngày hẹn giao.
  function deliveriesDue(D) {
    const out = [];
    D.customers.forEach(c => c.orders.forEach(o => { if (o.status === "confirmed") out.push({ c, o }); }));
    return out.sort((a, b) => (a.o.deliveryOn || "9999").localeCompare(b.o.deliveryOn || "9999") || a.o.no - b.o.no);
  }

  // Phần 4: lần đối chiếu số dư gần nhất của từng khách. list: các dòng balance_checks (mới nhất trước hoặc bất kỳ).
  function latestBalanceChecks(list) {
    const out = {};
    (list || []).forEach(x => { const cur = out[x.customer_id]; if (!cur || x.created_at > cur.created_at) out[x.customer_id] = x; });
    return out;
  }

  // Phần 2: trả hàng, giao nhầm quá 30 ngày kể từ ngày thực giao thì chỉ chủ duyệt (máy chủ cũng chặn).
  // Đúng 30 ngày vẫn trong hạn. deliveredDate: ngày giao theo giờ Việt Nam (yyyy-mm-dd).
  // Hạn trả hàng (ngày) kể từ lần giao sau cùng: lấy từ Cài đặt (settings.return_days, 11/12/2026); số này chỉ là mặc định.
  const RETURN_DAYS = 14;
  // Soát chéo mục 7: xét hạn trả theo ngày người bán ghi (giờ Việt Nam); chưa ghi thì theo hôm nay.
  function lateCheckDate(recordedAt, today) { return recordedAt ? todayLocal(new Date(recordedAt)) : today; }
  // Soát chéo mục 11: số tiền "đã trả ngay" sẽ gửi; 0 nghĩa là không gửi khoản thu (tổng phải trả bằng 0).
  function paidNowAmount(paidAmount, grandTotal) {
    const v = Math.round(Number(paidAmount === null || paidAmount === undefined ? grandTotal : paidAmount));
    return Number.isFinite(v) && v > 0 ? v : 0;
  }
  function isLateAdjustment(kind, deliveredDate, today, days) {
    if (kind !== "return" && kind !== "wrong_item") return false;
    if (!deliveredDate) return false;
    return daysBetween(deliveredDate, today) > (days || RETURN_DAYS);
  }
  // Hàng hoàn về (Bước 3b, 11/12/2026). Gợi ý "ai chịu" hàng hỏng theo lý do trả: Hàng lỗi, Giao trễ → HH86;
  // Khách đổi ý, Không nhận hoặc không nghe máy, Sai địa chỉ → khách; Khác hoặc không có mã → chủ chọn ("").
  function suggestPayer(code) {
    if (code === "defective" || code === "late") return "shop";
    if (code === "changed_mind" || code === "no_answer" || code === "wrong_address") return "customer";
    return "";
  }
  // Các nguồn ghi được hàng hoàn về của một đơn: lần trả hàng đã duyệt, lần Hủy việc giao đã duyệt,
  // đơn hủy "giao không thành" thẳng. Mỗi nguồn kèm các dòng đơn ghi được và số lượng còn ghi được.
  function returnSources(o) {
    const live = (o.returned || []).filter(g => !g.voidedAt);
    const usedOf = (lineId, adj, rev) => live.filter(g => g.lineId === lineId && (g.adjustmentId || null) === adj && (g.reversalId || null) === rev)
      .reduce((x, g) => x + g.qty, 0);
    const round3 = x => Math.round(x * 1000) / 1000;
    const out = [];
    (o.adjustments || []).filter(a => a.kind === "return" && a.status === "approved").forEach(a => {
      const cap = Math.abs(a.qty);
      out.push({ key: "a:" + a.id, type: "return", adjustmentId: a.id, reversalId: null, code: a.reasonCode || "", at: a.at,
        lines: [{ lineId: a.lineId, sku: a.sku, unit: a.unit, cap, left: round3(cap - usedOf(a.lineId, a.id, null)) }] });
    });
    const lines = rev => (o.lines || []).map(l => ({ lineId: l.id, sku: l.sku, unit: l.unit, cap: l.qty, left: round3(l.qty - usedOf(l.id, null, rev)) }));
    (o.reversals || []).filter(r => r.status === "approved").forEach(r => {
      out.push({ key: "r:" + r.id, type: r.kind, adjustmentId: null, reversalId: r.id, code: r.reasonCode || "", at: r.decidedAt || r.at, lines: lines(r.id) });
    });
    if (o.status === "cancelled" && o.cancelKind === "failed_delivery"
        && !(o.reversals || []).some(r => r.kind === "cancel_order" && r.status === "approved")) {
      out.push({ key: "o:" + o.id, type: "failed", adjustmentId: null, reversalId: null, code: o.cancelReasonCode || "", at: o.cancelledAt, lines: lines(null) });
    }
    return out;
  }
  // Nhãn "Chưa ghi hàng về": lần trả hàng đã duyệt hoặc đơn hủy giao không thành từ mốc áp dụng (since) mà chưa ghi dòng nào.
  // Lần "Đưa về chưa giao" và hủy trước giao không cần nhãn (thường hàng không đi đâu).
  function missingReturned(o, since) {
    if (!since) return false;
    const live = (o.returned || []).filter(g => !g.voidedAt);
    return returnSources(o).some(sc => {
      if (sc.type !== "return" && sc.type !== "failed" && !(sc.type === "cancel_order" && o.cancelKind === "failed_delivery")) return false;
      // Mốc từ máy chủ có thể dạng "2026-12-11 10:00:00+00" hoặc "2026-12-11T10:00:00.1+00:00": đưa về dạng đọc được.
      const at = Date.parse(sc.at || ""), from = Date.parse(String(since).replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
      if (!(at >= from)) return false;
      return !live.some(g => (g.adjustmentId || null) === sc.adjustmentId && (g.reversalId || null) === sc.reversalId);
    });
  }

  // Gom các điều chỉnh ghi cùng lúc (giao nhầm = 2 dòng: trừ hàng sai, cộng hàng đúng) thành một việc.
  function adjustmentGroups(list) {
    const g = {};
    (list || []).forEach(a => {
      // Codex 15/12/2026: một nhóm = một lần gửi (cùng loại, cùng người gửi, cùng giờ ghi), không tách theo dòng.
      // "Sửa ghi sai" dòng gộp ghi vào nhiều dòng nguồn trong một lần: phải duyệt hoặc từ chối cùng nhau (máy chủ cũng chặn duyệt lẻ).
      const k = a.kind + "|" + a.at + "|" + (a.by || "");
      (g[k] = g[k] || { key: k, lineId: a.lineId, kind: a.kind, at: a.at, by: a.by, reason: a.reason, status: a.status, rows: [], goods: 0, surcharge: 0 });
      g[k].rows.push(a); g[k].goods += a.goods; g[k].surcharge += a.surcharge;
    });
    return Object.values(g).sort((a, b) => (a.at || "").localeCompare(b.at || ""));
  }

  // Thẻ "Dòng thời gian" của một khách (Bước 3b Phần 2, 11/12/2026): gom mọi việc đã có trong dữ liệu đang tải, không thêm bảng.
  // Mỗi việc: { type, date (ngày theo giờ Việt Nam, hoặc ngày trả tiền), at (giờ ghi, để xếp trong ngày), ... }.
  // Dữ liệu đã lọc theo quyền người xem ở máy chủ, nên ai thấy gì theo đúng quyền hiện tại.
  function customerEvents(D, c) {
    const out = [], day = at => at ? dateOf(at) : null;
    const add = (type, at, extra, date) => { const d = date || day(at); if (d) out.push(Object.assign({ type, date: d, at: at || "" }, extra)); };
    (c.orders || []).forEach(o => {
      add("order", o.createdAt, { o }, o.createdAt ? null : o.orderedOn);
      if (o.deliveredAt) add("delivered", o.deliveredAt, { o });
      if (o.cancelRequestedAt && o.status !== "cancelled") add("cancelRequest", o.cancelRequestedAt, { o });
      const viaRev = (o.reversals || []).some(r => r.kind === "cancel_order" && r.status === "approved");
      if (o.status === "cancelled" && !viaRev) add("cancelled", o.cancelledAt, { o });
      adjustmentGroups(o.adjustments).forEach(g => add("adjustment", g.at, { o, g }));
      (o.reversals || []).forEach(r => add("reversal", r.at, { o, r }));
      (o.shippings || []).forEach(x => add("shipping", x.at, { o, x }));
      (o.returned || []).forEach(g => add("returned", g.at, { o, g }));
    });
    const noOf = Object.fromEntries((c.orders || []).map(o => [o.id, o.no]));
    (D.payments || []).filter(p => p.customer_id === c.id).forEach(p =>
      add("payment", p.created_at, { p, orderNo: p.order_id ? (noOf[p.order_id] ?? null) : null }, p.paid_on));
    (c.payments || []).forEach(p => {
      if (p.release) add("release", p.at, { p }, p.date);
      else if (p.refund) add("refund", p.at, { p }, p.date);
    });
    (D.depositUses || []).filter(u => u.customer_id === c.id).forEach(u =>
      add("depositUse", u.created_at, { u, orderNo: u.order_id ? (noOf[u.order_id] ?? null) : null }));
    (D.contacts || []).filter(x => x.customer_id === c.id).forEach(x => add("contact", x.contacted_at, { x }));
    (D.balanceChecks || []).filter(x => x.customer_id === c.id).forEach(x => add("balanceCheck", x.created_at, { x }));
    // Cùng ngày thì việc ghi sau đứng trước, theo thời gian thật (tsKey), không so chữ.
    return out.sort((a, b) => { const x = tsKey(a.at), y = tsKey(b.at); return b.date.localeCompare(a.date) || (x < y ? 1 : x > y ? -1 : 0); });
  }
  // Gom việc theo ngày (mới nhất trước), chỉ lấy n việc đầu. Trả về { days: [{ date, items }], total }.
  function timelineDays(events, n) {
    const days = [];
    events.slice(0, n).forEach(e => {
      const last = days[days.length - 1];
      if (last && last.date === e.date) last.items.push(e); else days.push({ date: e.date, items: [e] });
    });
    return { days, total: events.length };
  }

  // Số đã sửa của đơn đã giao (06/12/2026): dòng đơn + điều chỉnh đã duyệt (giao thiếu, trả hàng, giao nhầm, sửa ghi sai,
  // đổi giá). Mỗi dòng đơn vẫn một dòng; điều chỉnh cùng sản phẩm, cùng đơn giá gộp vào dòng đó, khác thì thành dòng mới.
  // Đổi giá (không có số lượng) cộng vào tiền của dòng. Dòng về 0 thì bỏ. unitOf(sku) cho đơn vị của sản phẩm mới.
  // Trả về { rows: [{ key, lineId, sku, unit, qty, price, amount, adjusted }], goods, surcharge, total, adjusted }.
  function effectiveLines(o, unitOf) {
    // sources: số lượng của dòng hiển thị theo từng dòng đơn gốc (dòng gộp từ nhiều dòng gốc vẫn biết phần của mỗi dòng).
    // fix (Codex b9c7341 mục 5): phần của mỗi dòng gốc được phép bớt bằng Sửa ghi sai (không gồm phần khách chịu). sources: phần hiển thị.
    const rows = o.lines.map(l => ({ key: l.id, lineId: l.id, sku: l.sku, unit: l.unit, qty: l.qty, price: l.price, amount: l.amount, adjusted: false,
      sources: { [l.id]: l.qty }, fix: { [l.id]: l.qty } }));
    // Như máy chủ (Codex b324109, 16/12/2026): mỗi sản phẩm trên một dòng dựng lại các mức giá (skuReplay). Phần bớt lấy từ mức bắt đầu,
    // tràn sang mức kế tiếp; mỗi phần có tiền sau chiết khấu (số máy chủ) và tiền trước chiết khấu (hiện trên phiếu).
    // Phần chênh giữa hai số là phần chiết khấu được bớt. Đơn không chiết khấu: hai số bằng nhau.
    const hasDisc = Number(o.discount || 0) > 0;
    const pgRound = x => Math.sign(x) * Math.round(Math.abs(x));
    const lineSku = {}; o.lines.forEach(l => { lineSku[l.id] = l.sku; });
    // Bộ thử ngẫu nhiên lượt 5 (16/12/2026): đơn đã hủy thì máy chủ không ghi điều chỉnh khi bỏ dòng hàng hỏng khách chịu (quy tắc 14/12),
    // chỉ bỏ khoản nợ hàng hỏng riêng. Phần khách chịu có dòng hàng hoàn về đã bỏ mà không có điều chỉnh ngược lại: coi như đã bỏ.
    const all = (o.adjustments || []).filter(a => a.status === "approved");
    const orphan = a => {
      if (o.status !== "cancelled" || a.kind !== "customer_bears" || !(a.qty > 0)) return false;
      const g = (o.returned || []).find(x => x.chargeAdjustmentId === a.id);
      return !!(g && g.voidedAt) && !all.some(x => x.kind === "customer_bears" && x.qty < 0 && x.lineId === g.lineId && x.at === g.voidedAt && Math.abs(g.qty + x.qty) < 1e-9);
    };
    const appr = all.filter(a => !orphan(a)).sort(adjOrder);
    const parts = new Map();
    const adds = new Map(), memo = new Map();
    const groups = new Set(appr.filter(a => a.kind !== "customer_bears" && a.qty).map(a => a.lineId + "\u0000" + a.sku));
    groups.forEach(gk => { const [lid, sku] = gk.split("\u0000"); const rp = skuReplay(o, lid, sku, 0, 0, memo); rp.parts.forEach((v, k) => parts.set(k, v)); rp.adds.forEach((v, k) => adds.set(k, v)); });
    const q3 = x => Math.round(x * 1000) / 1000;
    // Codex b324109 mục 3: "khách chịu" (và bỏ dòng khách chịu) hoàn nguyên đúng phần của LẦN TRẢ NGUỒN, trước và sau chiết khấu, cộng dồn.
    // Nguồn: dòng hàng hoàn về có "khách chịu" trỏ tới bản ghi này (bỏ dòng: dòng bị bỏ cùng lúc, cùng số lượng);
    // không tìm được (dữ liệu thiếu) thì lần trả gần nhất trước đó trên cùng dòng, cùng sản phẩm.
    const srcOf = (a, idx) => {
      const rg = (o.returned || []).find(g => g.chargeAdjustmentId && (a.qty > 0 ? g.chargeAdjustmentId === a.id
        : g.voidedAt === a.at && g.lineId === a.lineId && Math.abs(g.qty + a.qty) < 1e-9));
      const byId = rg && appr.find(x => x.id === rg.adjustmentId);
      if (byId) return byId;
      for (let k = idx - 1; k >= 0; k--) { const x = appr[k]; if (x.kind === "return" && x.qty < 0 && x.lineId === a.lineId && x.sku === a.sku) return x; }
      return null;
    };
    const bearsQ = new Map();
    let goods = o.goods, surcharge = o.surcharge, any = false, discount = Number(o.discount || 0);
    const rowOf = (lineId, sku, price) => {
      let r = rows.find(x => x.key === lineId && x.sku === sku && x.price === price) || rows.find(x => x.sku === sku && x.price === price);
      if (!r) {
        r = { key: "x|" + sku + "|" + price, lineId, sku, unit: unitOf ? unitOf(sku) : "kg", qty: 0, price, amount: 0, adjusted: true, sources: {}, fix: {} };
        rows.push(r);
      }
      return r;
    };
    const put = (r, lineId, qty, amount, bears) => {
      r.qty = q3(r.qty + qty); r.amount += amount; r.adjusted = true;
      if (qty) r.sources[lineId] = q3((r.sources[lineId] || 0) + qty);
      if (qty && !bears) r.fix[lineId] = q3((r.fix[lineId] || 0) + qty);
    };
    appr.forEach((a, idx) => {
      any = true; goods += a.goods; surcharge += a.surcharge;
      let gross;
      if (!a.qty) {                                         // đổi giá: vào mức giá ghi trên bản ghi
        gross = a.goods;
        // Bộ ngẫu nhiên lượt 6: mức giá của dòng có thể nằm trong dòng hiển thị gộp của dòng khác (cùng sản phẩm, cùng giá):
        // tìm theo phần của dòng trong dòng hiển thị (sources), như máy chủ ghi đổi giá vào đúng mức giá đó.
        const r = rows.find(x => x.sku === lineSku[a.lineId] && x.price === a.price && x.qty > 0 && (x.lineId === a.lineId || (x.sources[a.lineId] || 0) > 0))
          || rows.find(x => x.lineId === a.lineId && x.sku === lineSku[a.lineId] && x.qty > 0) || rows.find(x => x.lineId === a.lineId);
        if (r) { r.amount += gross; r.adjusted = true; } else discount -= gross;
      } else if (a.kind === "customer_bears") {
        // Codex ab63667 mục 3 (chủ chọn: theo thứ tự tràn): số kg khách chịu cộng dồn trên lần trả nguồn chia theo đúng các phần lần trả đã lấy
        // (mức sớm nhất trước); mỗi phần vào dòng đúng đơn giá của nó.
        const src = srcOf(a, idx), sp = src && parts.get(src);
        if (sp && sp.length) {
          const before = bearsQ.get(src) || 0, after = q3(before + a.qty);
          bearsQ.set(src, after);
          const pcs = bearsPieces(sp, before, after);
          gross = 0; let net = 0;
          pcs.forEach((pc, i) => {
            let g = hasDisc ? pc.gross : pc.net;
            net += pc.net;
            if (!hasDisc && i === pcs.length - 1) g += a.goods - pcs.reduce((x, y) => x + y.net, 0);
            gross += g;
            put(rowOf(a.lineId, a.sku, pc.price), a.lineId, pc.qty, g, true);
          });
        } else {
          gross = hasDisc ? lineAmount(a.qty, a.price) : a.goods;
          put(rowOf(a.lineId, a.sku, a.price), a.lineId, a.qty, gross, true);
        }
      } else if (a.qty < 0 && parts.get(a) && parts.get(a).length) {   // bớt hàng: theo từng mức (có thể tràn)
        gross = 0;
        parts.get(a).forEach(p => { const g = hasDisc ? p.gross : p.net; gross += g; put(rowOf(a.lineId, a.sku, p.price), a.lineId, -p.qty, g); });
      } else {                                              // thêm hàng; bớt không còn mức nào (dữ liệu cũ): theo số lượng × đơn giá
        gross = !hasDisc ? a.goods : adds.has(a) ? adds.get(a) : lineAmount(a.qty, a.price);
        put(rowOf(a.lineId, a.sku, a.price), a.lineId, a.qty, gross);
      }
      discount -= a.goods - gross;
    });
    // Dòng số lượng 0 không hiện tiền: phần tiền còn lại (do đổi giá, làm tròn) chuyển sang dòng cùng sản phẩm còn hàng;
    // không còn dòng nào thì thuộc phần chiết khấu (tổng dòng − chiết khấu vẫn bằng tiền hàng).
    rows.forEach(r => {
      if (r.qty !== 0 || r.amount === 0) return;
      const to = rows.find(x => x !== r && x.qty > 0 && x.sku === r.sku && x.lineId === r.lineId) || rows.find(x => x !== r && x.qty > 0 && x.sku === r.sku);
      if (to) to.amount += r.amount; else discount -= r.amount;
      r.amount = 0;
    });
    // Một sản phẩm trên một dòng có nhiều mức giá mà một dòng hiển thị bị âm (đổi giá dồn vào dòng gốc rồi trả bớt):
    // chia lại tổng tiền của sản phẩm đó cho các dòng theo số lượng, như máy chủ tính (giá trị còn lại chia đều theo số lượng).
    const grp = {};
    rows.forEach(r => { if (r.qty > 0) (grp[r.lineId + "|" + r.sku] = grp[r.lineId + "|" + r.sku] || []).push(r); });
    Object.values(grp).forEach(g => {
      if (g.length < 2 || !g.some(r => r.amount < 0)) return;
      const total = g.reduce((x, r) => x + r.amount, 0), qty = g.reduce((x, r) => x + r.qty, 0);
      let left = total;
      g.forEach((r, i) => { r.amount = i === g.length - 1 ? left : pgRound(total * r.qty / qty); left -= r.amount; });
    });
    const pending = (o.adjustments || []).some(a => a.status === "pending");
    return { rows: rows.filter(r => r.qty !== 0 || r.amount !== 0), goods, surcharge, discount, total: goods + surcharge, adjusted: any, pending };
  }
  // Codex 609e71c mục 1 (16/12/2026): tiền hàng máy chủ sẽ ghi cho một điều chỉnh (cùng công thức với private.bucket_state,
  // bucket_take, adjust_amounts), để app xem trước đúng số máy chủ lưu. Chưa tính thu thêm.
  // Phần chiết khấu của một dòng: chia chiết khấu đơn theo tiền dòng, cộng dồn theo thứ tự dòng (như private.line_discount).
  // round(a × b / c) như numeric của Postgres (làm tròn nửa xa số 0), tính bằng số nguyên lớn để không lệch do số thực. a, b, c là số nguyên.
  function mulDivRound(a, b, c) {
    const n = BigInt(Math.round(a)) * BigInt(Math.round(b)), d = BigInt(Math.round(c));
    const neg = (n < 0n) !== (d < 0n), an = n < 0n ? -n : n, ad = d < 0n ? -d : d;
    const r = (2n * an + ad) / (2n * ad);
    return Number(neg ? -r : r);
  }
  function lineDiscount(o, lineId) {
    const d = Number(o.discount || 0), live = o.lines.filter(l => !l.removedAt), tot = live.reduce((x, l) => x + l.amount, 0);
    if (d <= 0 || tot <= 0) return 0;
    let cum = 0;
    for (const l of live) { const before = cum; cum += l.amount; if (l.id === lineId) return mulDivRound(d, cum, tot) - mulDivRound(d, before, tot); }
    return 0;
  }
  // Thứ tự có hiệu lực như máy chủ: lúc duyệt (chưa duyệt thì lúc ghi), lúc ghi, rồi mã.
  // Codex 19f9b16 mục 2: khóa so thời gian. Máy chủ trả giờ có hoặc không có phần lẻ giây ("…07:00:00+00:00", "…07:00:00.000123+00:00"),
  // so chuỗi trực tiếp có thể đảo thứ tự. Đổi về giờ UTC, đủ sáu chữ số phần lẻ (giữ micro giây), cùng độ dài, so chuỗi được.
  // Không đọc được thì giữ nguyên chuỗi (dữ liệu thử cũ).
  function tsKey(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d(?::?\d\d)?)?$/.exec(String(s || ""));
    if (!m) return String(s || "");
    let off = 0;
    if (m[8] && m[8] !== "Z") { const sg = m[8][0] === "-" ? -1 : 1, d = m[8].slice(1).replace(":", ""); off = sg * (Number(d.slice(0, 2)) * 60 + Number(d.slice(2, 4) || 0)); }
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - off * 60000;
    return new Date(ms).toISOString().slice(0, 19) + "." + (m[7] || "").padEnd(6, "0") + "Z";
  }
  function adjOrder(a, b) {
    const ka = tsKey(a.approvedAt || a.at), kb = tsKey(b.approvedAt || b.at);
    // Lượt 7 (Codex b9c7341): bỏ thứ tự theo loại của lượt 6 (làm sai tiền). Máy chủ cấp cho mỗi điều chỉnh giờ riêng tăng dần
    // và từ chối dữ liệu trùng giờ mà thứ tự làm đổi số tiền, nên mã chỉ là tiêu chí cuối cho trường hợp không ảnh hưởng tiền.
    const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
    return cmp(ka, kb) || cmp(tsKey(a.at), tsKey(b.at)) || cmp(a.id, b.id);
  }
  // Dựng lại các mức giá của một sản phẩm trên một dòng, cùng cách với private.sku_replay của máy chủ (Codex b324109, 16/12/2026).
  // Mỗi mức: số còn q, giá trị còn sau chiết khấu v (gốc bq, bv), giá trị còn trước chiết khấu g (gốc gbq, gbv), thứ tự tràn t.
  // Gốc đặt lại khi thêm hàng hoặc đổi giá ở mức đó; phần bớt = làm tròn(gốc × số còn sau / số gốc) − giá trị còn (cộng dồn, không lệch).
  // parts (Map: bản ghi bớt → các phần lấy ở từng mức). take, price: phần bớt thử (không ghi) bắt đầu ở mức price.
  // Cách 1 (chủ DUYỆT 24/12/2026), như private.level_add: giá thực của một mức giá. eq, ev: gốc (số lượng, tiền); val: giá trị sau khi thêm d.
  // Giá trị đang có không khớp gốc (dữ liệu cũ) thì lấy chính số đang có làm gốc. Mức chưa có gốc: null.
  const m3 = x => Math.round(x * 1000);
  function levelAdd(q, v, bq, bv, d) {
    const Q = m3(q), B = m3(bq);
    const [E, ev] = B > 0 && ((Q <= 0 && v === 0) || (Q > 0 && v === mulDivRound(bv, Q, B))) ? [B, bv] : Q > 0 ? [Q, v] : [0, 0];
    return E ? { eq: E / 1000, ev, val: mulDivRound(ev, Q + m3(d), E) } : null;
  }
  // Như private.fix_pool: phần thêm a (Sửa ghi sai) nhận từ phần bớt ở DÒNG KHÁC của cùng lần gửi (cùng giờ ghi, cùng người ghi), cùng sản phẩm, cùng đơn
  // giá. list: các điều chỉnh được tính. part(f): phần của một đại lượng (tiền, phần đổi giá) đi theo số lượng t, chia cộng dồn.
  function fixPool(list, a) {
    const g = a.at === undefined ? [] : list.filter(x => x !== a && x.id !== a.id && x.kind === "entry_fix" && x.at === a.at && (x.by || null) === (a.by || null) && x.sku === a.sku && x.price === a.price);
    const minus = g.filter(x => x.qty < 0 && x.lineId !== a.lineId), sum = f => minus.reduce((s, x) => s + f(x), 0);
    const qm = m3(-sum(x => x.qty)), qp = g.reduce((s, x) => s + (x.qty > 0 ? m3(x.qty) : 0), 0), t = Math.min(m3(a.qty), Math.max(qm - qp, 0));
    return { t: t / 1000, part: f => t > 0 ? mulDivRound(sum(f), qp + t, qm) - mulDivRound(sum(f), qp, qm) : 0 };
  }
  // memo, until: dựng lại dòng khác tới hết lần bớt until, để biết phần đổi giá mà phần chuyển mang theo.
  function skuReplay(o, lineId, sku, take, price, memo, until) {
    memo = memo || new Map();
    const hasDisc = Number(o.discount || 0) > 0, lv = [], parts = new Map();
    const l = o.lines.find(x => x.id === lineId);
    if (l && !l.removedAt && l.sku === sku) {
      const v = l.amount - lineDiscount(o, lineId);
      lv.push({ price: l.price, q: l.qty, v, bq: l.qty, bv: v, g: l.amount, gbq: l.qty, gbv: l.amount, pc: 0, bpc: 0, t: "" });
    }
    const appr = (o.adjustments || []).filter(a => a.status === "approved" && a.lineId === lineId && a.sku === sku && a.kind !== "customer_bears" && (!until || adjOrder(a, until) <= 0)).sort(adjOrder), adds = new Map();
    // pc: phần đổi giá còn trong mức (như private.phieu_replay). pcOf: phần đổi giá mà một lần bớt (có thể ở dòng khác) đã mang đi.
    const pcOf = x => { if (!memo.has(x)) { memo.set(x, 0); memo.set(x, (skuReplay(o, x.lineId, x.sku, 0, 0, memo, x).parts.get(x) || []).reduce((s, p) => s - p.pc, 0)); } return memo.get(x); };
    // Codex ab63667 mục 1: mức xuất hiện đúng lúc có hiệu lực lần đầu (lúc duyệt) trong lần dựng lại; duyệt muộn không đổi các lần bớt trước.
    const add = (p, t) => { const x = { price: p, q: 0, v: 0, bq: 0, bv: 0, g: 0, gbq: 0, gbv: 0, pc: 0, bpc: 0, t }; lv.push(x); return x; };
    const ord = () => lv.slice().sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0) || x.price - y.price);
    const m = x => Math.round(x * 1000);
    const part = (x, pt, net) => {
      const [val, bq, bv] = net ? [x.v, x.bq, x.bv] : [x.g, x.gbq, x.gbv];
      if (val <= 0) return 0;
      if (pt >= x.q - 1e-9) return -val;
      return bq > 0 ? Math.min(mulDivRound(bv, m(x.q - pt), m(bq)) - val, 0) : Math.min(mulDivRound(val, m(x.q - pt), m(x.q)) - val, 0);
    };
    const walk = (startPrice, qty, apply, stored) => {
      const s0 = lv.find(x => x.price === startPrice), it = s0 ? [s0].concat(ord().filter(x => x !== s0)) : ord();
      let tk = qty; const out = [];
      for (const x of it) {
        if (tk <= 1e-9) break;
        if (x.q <= 1e-9) continue;
        const pt = Math.round(Math.min(tk, x.q) * 1000) / 1000, net = part(x, pt, true), gr = hasDisc ? part(x, pt, false) : net;
        const left = x.q - pt, pc = left <= 1e-9 ? -x.pc : (x.bq > 0 ? mulDivRound(x.bpc, m(left), m(x.bq)) : mulDivRound(x.pc, m(left), m(x.q))) - x.pc;
        out.push({ x, price: x.price, qty: pt, net, gross: gr, pc });
        tk = Math.round((tk - pt) * 1000) / 1000;
      }
      if (apply) {
        const sum = out.reduce((s, p) => s + p.net, 0);
        if (out.length && stored !== undefined) { const last = out[out.length - 1]; last.net += stored - sum; if (!hasDisc) last.gross = last.net; }
        out.forEach(p => { p.x.v += p.net; p.x.g += p.gross; p.x.pc += p.pc; p.x.q = Math.round((p.x.q - p.qty) * 1000) / 1000; });
      }
      return { out, left: tk };
    };
    appr.forEach(a => {
      let x = lv.find(y => y.price === a.price);
      if (!x && (!a.qty || a.qty > 0)) x = add(a.price, tsKey(a.approvedAt || a.at));
      if (!a.qty) { x.v += a.goods; x.g += a.goods; x.pc += a.goods; if (x.q > 0) { x.bq = x.q; x.bv = x.v; x.gbq = x.q; x.gbv = x.g; x.bpc = x.pc; } }
      else if (a.qty > 0) {
        const q1 = Math.round((x.q + a.qty) * 1000) / 1000, g0 = x.g;
        const r = a.kind === "entry_fix" ? levelAdd(x.q, x.v, x.bq, x.bv, a.qty) : null;
        const keep = z => { if (z.eq !== x.bq || z.ev !== x.bv) { x.bq = z.eq; x.bv = z.ev; x.bpc = x.pc; } };
        const pcAdd = d => mulDivRound(x.bpc, m3(x.q + d), m3(x.bq)) - x.pc;   // phần đổi giá đi theo tỷ lệ của mức
        let dp = 0;
        if (r && r.val === x.v + a.goods) { keep(r); dp = pcAdd(a.qty); x.v = r.val; }   // theo giá thực: giữ gốc
        else {
          // Phần chuyển (tiền phải đúng như máy chủ tính; khác thì là dòng ghi theo cách cũ, dựng như cũ): mang đúng phần đổi giá của phần bớt.
          const po = a.kind === "entry_fix" ? fixPool((o.adjustments || []).filter(y => y.status === "approved" && (y.qty < 0 || adjOrder(y, a) < 0)), a) : null;
          if (po && po.t > 0) {
            const con = Math.round((a.qty - po.t) * 1000) / 1000, rest = a.goods - po.part(y => -y.goods), rr = con > 0 ? levelAdd(x.q, x.v, x.bq, x.bv, con) : null;
            if (rr ? rest === Math.max(rr.val - x.v, 0) : con > 0 || rest === 0) { dp = po.part(pcOf); if (rr) { keep(rr); dp += pcAdd(con); } }
          }
          x.v += a.goods; x.bq = q1; x.bv = x.v; x.bpc = x.pc + dp;
        }
        x.q = q1; x.pc += dp; x.g += hasDisc ? lineAmount(a.qty, a.price) + dp : a.goods; x.gbq = x.q; x.gbv = x.g;
        adds.set(a, x.g - g0);
      } else parts.set(a, walk(a.price, -a.qty, true, a.goods).out.map(p => ({ price: p.price, qty: p.qty, net: p.net, gross: p.gross, pc: p.pc })));
    });
    let trial = null;
    if (take > 0) {
      const avail = lv.reduce((s, x) => s + Math.max(x.q, 0), 0);
      trial = avail + 1e-9 < take ? null : Math.min(walk(price, take, false).out.reduce((s, p) => s + p.net, 0), 0);
    }
    return { levels: ord().map(x => ({ price: x.price, q: x.q, v: x.v, t: x.t, bq: x.bq, bv: x.bv })), parts, adds, trial };
  }
  // Codex ab63667 mục 3 (chủ chọn: theo thứ tự tràn), như private.removal_value của máy chủ: x đơn vị đầu tiên của một lần bớt
  // có giá trị F(x) = tổng các phần đầu theo thứ tự đã lấy (phần lấy dở theo tỉ lệ, làm tròn). Trả về các mảnh của đoạn [trước, sau].
  function bearsPieces(parts, before, after) {
    const m = x => Math.round(x * 1000), out = [];
    let s = 0;
    parts.forEach(p => {
      const cl = x => Math.min(Math.max(x - s, 0), p.qty);
      const f = (x, val) => { const c = cl(x); return c >= p.qty - 1e-9 ? -val : c <= 1e-9 ? 0 : -mulDivRound(val, m(c), m(p.qty)); };
      const dq = Math.round((cl(after) - cl(before)) * 1000) / 1000;
      if (dq !== 0) out.push({ price: p.price, qty: dq, net: f(after, p.net) - f(before, p.net), gross: f(after, p.gross) - f(before, p.gross) });
      s = Math.round((s + p.qty) * 1000) / 1000;
    });
    return out;
  }
  // Tiền hàng (sau chiết khấu, như máy chủ ghi) khi khách chịu thêm qty của lần trả srcId (đã tính các dòng khách chịu đang có).
  function bearsGoods(o, srcId, qty) {
    const src = (o.adjustments || []).find(a => a.id === srcId && a.status === "approved" && a.qty < 0); if (!src) return null;
    const sp = skuReplay(o, src.lineId, src.sku).parts.get(src);
    const active = (o.returned || []).filter(g => g.adjustmentId === srcId && g.chargeAdjustmentId && !g.voidedAt).reduce((x, g) => x + Number(g.qty), 0);
    const after = Math.round((active + Number(qty)) * 1000) / 1000, m = x => Math.round(x * 1000);
    if (!sp || !sp.length) return mulDivRound(src.goods, m(after), m(src.qty)) - mulDivRound(src.goods, m(active), m(src.qty));
    return bearsPieces(sp, active, after).reduce((x, p) => x + p.net, 0);
  }
  // Các mức giá còn hàng ĐÃ DUYỆT của sản phẩm của dòng (Codex b324109 mục 2: không tính yêu cầu bớt đang chờ). Đổi giá chỉ khi còn một mức.
  function activePrices(o, lineId) {
    const l = o.lines.find(x => x.id === lineId); if (!l) return [];
    return skuReplay(o, lineId, l.sku).levels.filter(x => x.q > 1e-9).map(x => x.price).sort((x, y) => x - y);
  }
  // Số còn (đã duyệt) của sản phẩm của dòng, mọi mức giá cộng lại: trần cho trả hàng, giao thiếu, giao nhầm (tràn qua các mức).
  function lineLeft(o, lineId) {
    const l = o.lines.find(x => x.id === lineId); if (!l) return 0;
    return Math.round(skuReplay(o, lineId, l.sku).levels.reduce((s, x) => s + Math.max(x.q, 0), 0) * 1000) / 1000;
  }
  // Số gốc của một dòng đơn lúc mở ô điều chỉnh (Codex 70a3fe3..ae40cd8 lỗi 4, chủ DUYỆT 20/12/2026), tính ĐÚNG như máy chủ
  // (private.adjustments_base_check): số lượng = số đặt + mọi thay đổi số lượng đã duyệt hoặc đang chờ duyệt của dòng;
  // tiền hàng = tiền của dòng + mọi thay đổi tiền hàng đã duyệt hoặc đang chờ duyệt. Số lượng cộng theo phần nghìn (số nguyên),
  // gửi dạng chuỗi 3 chữ số thập phân để máy chủ so đúng từng phần nghìn. Không có dòng thì null.
  // Codex 70a3fe3..ae40cd8 lỗi 6: số lượng nhập (kg, miếng) đổi CHÍNH XÁC về 3 chữ số thập phân như cột numeric(12, 3) của máy chủ
  // (nửa làm tròn ra xa số 0, như PostgreSQL). Nhận mọi dạng ô số chấp nhận: "0.5005", ".5005", "5.005e-1", "+0.5", "5005e-4";
  // tính trên chuỗi chữ số (BigInt), không qua phép nhân số thực (0,5005 × 1000 = 500,4999… làm tròn sai thành 0,5).
  // Trả về số (Number); chuỗi rỗng hoặc không phải số thì NaN. Dùng chung cho mọi màn nhập số lượng.
  function qty3(x) { return roundQty(x, 3); }
  // R03 (Codex soát ae40cd8..f9b676b): hàng bán theo miếng làm tròn MỘT lần về số nguyên trên đúng số người dùng nhập (nửa lên):
  // 1.4999 → 1, 1.5 → 2. Không làm tròn 3 chữ số trước (1.4999 → 1,5 → 2 là làm tròn hai lần).
  function qtyWhole(x) { return roundQty(x, 0); }
  // Làm tròn chính xác về d chữ số thập phân (nửa ra xa số 0, như PostgreSQL) trên chuỗi chữ số; NaN nếu không phải số.
  function roundQty(x, d) {
    if (x === null || x === undefined) return NaN;
    if (typeof x === "number" && !Number.isFinite(x)) return NaN;
    const str = String(x).trim();
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(str);
    if (!m || !(m[2] + (m[3] || ""))) return NaN;
    const digits = (m[2] + (m[3] || "")).replace(/^0+(?=\d)/, "");
    const e = (m[4] ? Number(m[4]) : 0) - (m[3] || "").length + d;   // giá trị × 10^d = digits × 10^e
    if (!Number.isSafeInteger(e) || e > 30) return NaN;
    let k = BigInt(digits);
    if (e >= 0) k *= 10n ** BigInt(e);
    else if (-e > digits.length + 1) k = 0n;
    else { const p = 10n ** BigInt(-e), r = k % p; k = k / p; if (2n * r >= p) k += 1n; }
    const s = k.toString().padStart(d + 1, "0"), v = d ? Number(s.slice(0, -d) + "." + s.slice(-d)) : Number(s);
    return m[1] === "-" && v !== 0 ? -v : v;
  }
  // Số thập phân viết trong chuỗi x có lớn hơn số nguyên max không, so đúng từng chữ số (kể cả dạng 1e2). Number() làm mất chữ số thứ 17 trở đi (N07, 30/12/2026).
  function decOver(x, max) {
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(x).trim()), so = m && (m[2] + (m[3] || "")).replace(/^0+/, "");
    if (!so || m[1] === "-") return false;
    const nguyen = so.length + (m[4] ? Number(m[4]) : 0) - (m[3] || "").length, tran = String(max);   // số chữ số trước dấu phẩy
    if (nguyen !== tran.length) return nguyen > tran.length;
    const a = so.slice(0, nguyen).padEnd(nguyen, "0"); return a !== tran ? a > tran : /[1-9]/.test(so.slice(nguyen));
  }
  function lineBase(o, lineId) {
    const l = (o.lines || []).concat(o.removedLines || []).find(x => x.id === lineId); if (!l) return null;
    let q = Math.round(Number(l.qty) * 1000), g = Number(l.amount);
    (o.adjustments || []).forEach(a => {
      if (a.lineId === lineId && (a.status === "approved" || a.status === "pending")) { q += Math.round(Number(a.qty) * 1000); g += Number(a.goods); }
    });
    return { qty: (q < 0 ? "-" : "") + Math.floor(Math.abs(q) / 1000) + "." + String(Math.abs(q) % 1000).padStart(3, "0"), goods: g };
  }
  // Codex cb1b061 (16/12/2026, chủ duyệt "mỗi dòng một giá"), như private.line_one_price_check của máy chủ: sau khi ghi các bản ghi rows
  // ({ order_line_id, kind, sku, unit_price, qty_change }), mỗi sản phẩm trên một dòng có thêm hàng chỉ còn MỘT mức giá còn hàng.
  // Sửa giá cả dòng (bớt hết giá cũ, thêm giá mới) vẫn được. Có vi phạm thì trả true.
  // Codex dcef83a mục 1: kiểm hai trạng thái như máy chủ: đã duyệt thực tế (khi có phần thêm đã duyệt) và giả định duyệt hết phần chờ.
  // Bản ghi không ghi trạng thái là yêu cầu chờ duyệt (máy chủ tự để chờ khi người gửi không đủ quyền).
  function onePriceViolation(o, rows) {
    const appr = rows.filter(r => r.status === "approved");
    if (appr.some(r => r.kind !== "price_change" && r.kind !== "customer_bears" && Number(r.qty_change) > 0) && onePriceCheck(o, appr, appr)) return true;
    return onePriceCheck(o, rows, rows);
  }
  function onePriceCheck(o, rows, keyRows) {
    const keys = new Set();
    keyRows.forEach(r => { if (r.kind !== "price_change" && r.kind !== "customer_bears" && Number(r.qty_change) > 0) keys.add(r.order_line_id + "\u0000" + r.sku); });
    for (const k of keys) {
      const [lid, sku] = k.split("\u0000"), lv = skuReplay(o, lid, sku).levels.map(x => ({ price: x.price, q: x.q }));
      rows.filter(r => r.order_line_id === lid && (r.sku || (o.lines.find(l => l.id === lid) || {}).sku) === sku && r.kind !== "price_change" && r.kind !== "customer_bears")
        .forEach(r => {
          let q = Number(r.qty_change);
          if (q > 0) { const x = lv.find(y => y.price === r.unit_price); if (x) x.q += q; else lv.push({ price: r.unit_price, q }); return; }
          q = -q;
          const s0 = lv.find(y => y.price === r.unit_price && y.q > 1e-9), it = s0 ? [s0].concat(lv.filter(y => y !== s0)) : lv;
          for (const x of it) { if (q <= 1e-9) break; const tk = Math.min(q, Math.max(x.q, 0)); x.q -= tk; q -= tk; }
        });
      if (lv.filter(x => x.q > 1e-9).length > 1) return true;
    }
    return false;
  }
  // row: { lineId, kind, sku, price, qty }. Phần bớt không ghi đơn giá: bắt đầu từ mức thêm sớm nhất còn hàng, tràn sang mức kế tiếp.
  function adjustGoods(o, row) {
    const l = o.lines.find(x => x.id === row.lineId); if (!l) return null;
    const sku = row.sku || l.sku, qty = Number(row.qty);
    if (row.kind === "price_change") return Math.round(Number(row.goods));
    if (qty < 0) {
      const rp = skuReplay(o, l.id, sku);
      let price = row.price;
      if (price === undefined || price === null) { const f = rp.levels.find(x => x.q > 1e-9); price = f ? f.price : l.price; }
      const tr = skuReplay(o, l.id, sku, -qty, price).trial;
      return tr === null ? Math.min(lineAmount(qty, price), 0) : tr;
    }
    const price = row.price === undefined || row.price === null ? l.price : row.price;
    if (row.kind !== "entry_fix") return lineAmount(qty, price);
    // Cách 1 (chủ DUYỆT 24/12/2026): phần chuyển từ dòng khác của cùng lần gửi thì tiền thêm = tiền bớt; phần còn lại theo giá thực của mức giá đang có;
    // mức chưa từng có thì đơn giá trừ chiết khấu của dòng. row.at, row.by, row.id, row.status: lần gửi (chỉ cần khi gửi nhiều dòng).
    const po = fixPool((o.adjustments || []).filter(x => x.status === "approved" || (x.status === "pending" && row.status !== "approved")), { id: row.id, at: row.at, by: row.by, sku, price, lineId: l.id, qty });
    const con = Math.round((qty - po.t) * 1000) / 1000, sent = po.part(x => -x.goods);
    if (con <= 0) return sent;
    const lv = skuReplay(o, l.id, sku).levels.find(x => x.price === price), r = lv && levelAdd(lv.q, lv.v, lv.bq, lv.bv, con);
    if (r) return sent + Math.max(r.val - lv.v, 0);
    let g = lineAmount(con, price);
    if (l.amount > 0) { const ld = lineDiscount(o, l.id); if (ld > 0) g -= mulDivRound(g, ld, l.amount); }
    return sent + g;
  }
  // Tiền hàng từng dòng của cả một lần gửi Sửa ghi sai (rows như sẽ gửi), tính lần lượt như máy chủ: dòng sau thấy dòng trước.
  function adjustBatch(o, rows) {
    const o2 = Object.assign({}, o, { adjustments: (o.adjustments || []).slice() }), at = "9999-12-31T00:00:00Z";
    return rows.map((r, i) => {
      const row = { id: "gui" + i, lineId: r.order_line_id, kind: r.kind, sku: r.sku || (o.lines.find(l => l.id === r.order_line_id) || {}).sku, price: r.unit_price, qty: Number(r.qty_change), at, by: "gui", status: "approved" };
      const g = adjustGoods(o2, row); o2.adjustments.push(Object.assign({ goods: g, surcharge: 0, approvedAt: `9999-12-31T00:00:00.${String(i + 1).padStart(6, "0")}Z` }, row));
      return g;
    });
  }
  // Số kg đã giao của một đơn, theo số đã sửa (B, 06/12/2026): dùng chung cho báo cáo, hồ sơ khách, Chờ duyệt.
  function effKg(o) {
    return Math.round(effectiveLines(o).rows.reduce((x, r) => x + (r.unit === "kg" ? r.qty : 0), 0) * 1000) / 1000;
  }

  // Trung bình kg mỗi tháng = tổng kg đã giao trong 90 ngày gần nhất ÷ 3. Chưa có đơn đã giao nào thì N/A (null).
  function kgPerMonth(orders, today) {
    const done = orders.filter(o => o.status === "delivered" && o.deliveryOn);
    if (!done.length) return null;
    const from = addDays(today, -90);
    const kg = done.filter(o => o.deliveryOn > from && o.deliveryOn <= today)
      .reduce((s, o) => s + effKg(o), 0);
    return Math.round(kg / 3 * 10) / 10;
  }
  // Thường trả sau bao nhiêu ngày: số ở giữa của tối đa 5 lần trả đủ gần nhất (từ ngày giao đến ngày trả đủ).
  function payAfter(orders) {
    const xs = orders.filter(o => o.status === "delivered" && o.paidFullOn && o.deliveryOn)
      .sort((a, b) => a.deliveryOn.localeCompare(b.deliveryOn)).slice(-5)
      .map(o => Math.max(0, daysBetween(o.deliveryOn, o.paidFullOn)));
    return xs.length ? { n: median(xs), k: xs.length } : null;
  }

  // ---------- báo cáo tổng hợp (phần Giao) ----------
  const pad2 = n => String(n).padStart(2, "0");
  // Khoảng ngày [from, to] của kỳ chứa ngày a. Tuần tính từ thứ Hai.
  function rangeOf(period, a) {
    const [y, m] = a.split("-").map(Number);
    if (period === "day") return [a, a];
    if (period === "week") { const wd = (parseDate(a).getUTCDay() + 6) % 7; const f = addDays(a, -wd); return [f, addDays(f, 6)]; }
    if (period === "month") { const f = `${y}-${pad2(m)}-01`; const n = m === 12 ? `${y + 1}-01-01` : `${y}-${pad2(m + 1)}-01`; return [f, addDays(n, -1)]; }
    if (period === "quarter") { const qm = Math.floor((m - 1) / 3) * 3 + 1; const f = `${y}-${pad2(qm)}-01`;
      const n = qm + 3 > 12 ? `${y + 1}-01-01` : `${y}-${pad2(qm + 3)}-01`; return [f, addDays(n, -1)]; }
    return [`${y}-01-01`, `${y}-12-31`];
  }
  function shiftAnchor(period, a, dir) { const [f, t] = rangeOf(period, a); return dir < 0 ? addDays(f, -1) : addDays(t, 1); }
  // Gom các đơn đã giao trong [from, to] theo ngày giao: tổng kg, số đơn, xếp hạng khách và sản phẩm, tổng cước HH86 chịu.
  // Báo cáo theo kỳ: dùng số đã sửa (dòng đơn + điều chỉnh đã duyệt), cùng số với phiếu giao, công nợ và lãi theo tháng.
  // days: từng ngày giao trong kỳ (mới nhất trước), mỗi ngày có các đơn (để rà và sửa).
  // Đơn đã giao mà khách đã trả lại hết hàng (27/12/2026, chủ chọn): không tính vào "số đơn"; tiền, kg, cước vẫn tính, đơn vẫn ở trong danh sách.
  // Đơn không có dòng nào (dữ liệu bị cắt) không coi là trả hết. ef: kết quả effectiveLines(o).
  const returnedAll = (o, ef) => o.status === "delivered" && o.lines.length > 0 && !ef.rows.some(r => r.qty > 0);
  function report(D, from, to) {
    const byC = {}, byP = {}, byDay = {}; let kg = 0, orders = 0, back = 0, ship = 0, shipN = 0, goods = 0;
    D.customers.forEach(c => c.orders.forEach(o => {
      if (o.status !== "delivered" || !o.deliveryOn || o.deliveryOn < from || o.deliveryOn > to) return;
      if (o.shippingCost) { ship += o.shippingCost; shipN++; }
      const ef = effectiveLines(o), okg = effKg(o);
      if (returnedAll(o, ef)) back++; else orders++;
      goods += ef.goods;
      const d = (byDay[o.deliveryOn] = byDay[o.deliveryOn] || { day: o.deliveryOn, orders: [], kg: 0, goods: 0 });
      d.orders.push({ customerId: c.id, order: o, kg: okg, goods: ef.goods, total: ef.total, rows: ef.rows, adjusted: ef.adjusted, pending: ef.pending });
      d.kg += okg; d.goods += ef.goods;
      ef.rows.forEach(l => {
        const q = l.unit === "kg" ? l.qty : 0;
        kg += q; byC[c.id] = (byC[c.id] || 0) + q;
        const p = (byP[l.sku] = byP[l.sku] || { kg: 0, pieces: 0 });
        if (l.unit === "kg") p.kg += q; else p.pieces += l.qty;
      });
    }));
    const r3 = v => Math.round(v * 1000) / 1000;
    return {
      kg: r3(kg), orders, returnedAll: back, customers: Object.keys(byC).length, shipping: ship, shippingOrders: shipN, goods,
      days: Object.values(byDay).map(d => Object.assign(d, { kg: r3(d.kg), orders: d.orders.sort((a, b) => b.order.no - a.order.no) }))
        .sort((a, b) => b.day.localeCompare(a.day)),
      byCustomer: Object.entries(byC).map(([id, q]) => ({ id, kg: r3(q) })).sort((a, b) => b.kg - a.kg),
      byProduct: Object.entries(byP).map(([sku, v]) => ({ sku, kg: r3(v.kg), pieces: v.pieces })).filter(p => p.kg || p.pieces).sort((a, b) => b.kg - a.kg || b.pieces - a.pieces),
    };
  }

  // Danh sách đơn (Bước 3c phần A, 14/12/2026): đơn trong [from, to] theo bộ lọc.
  // Ngày của đơn: đã giao → ngày giao; đã hủy → ngày hủy theo giờ Việt Nam (thiếu thì ngày giao hẹn); chờ giao → ngày hẹn giao
  // (thiếu thì ngày đặt đơn). Bộ lọc: delivered, pending, cancelled, changed (có điều chỉnh, trả hàng, Hủy việc giao hoặc hàng hoàn về), all.
  // "loss" (17/12/2026, chủ duyệt): đơn đã giao có lãi âm (chỉ chủ thấy nút này; người không có giá vốn thì không đơn nào lỗ).
  const ORDER_FILTERS = ["delivered", "pending", "cancelled", "changed", "all", "loss"];
  function orderKind(o) { return o.status === "delivered" ? "delivered" : o.status === "cancelled" ? "cancelled" : "pending"; }
  function orderChanged(o) { return (o.adjustments || []).length > 0 || (o.reversals || []).length > 0 || (o.returned || []).length > 0; }
  function orderListDay(o) {
    if (o.status === "cancelled") return o.cancelledAt ? todayLocal(new Date(o.cancelledAt)) : o.deliveryOn;
    if (o.status === "delivered") return o.deliveryOn;
    return o.deliveryOn || o.orderedOn || (o.createdAt ? todayLocal(new Date(o.createdAt)) : null);
  }
  function orderList(D, from, to, filter) {
    const f = ORDER_FILTERS.includes(filter) ? filter : "delivered", byDay = {};
    D.customers.forEach(c => c.orders.forEach(o => {
      const kind = orderKind(o);
      if (f === "changed" ? !orderChanged(o) : f === "loss" ? kind !== "delivered" : f !== "all" && f !== kind) return;
      const day = orderListDay(o);
      if (!day || day < from || day > to) return;
      // Lãi của đơn đã giao: cùng số với "Giá vốn & lãi" của đơn; thiếu giá vốn thì null (N/A, không coi là lỗ).
      const profit = kind === "delivered" ? orderProfit(D, o).profit : null;
      if (f === "loss" && !(profit !== null && profit < 0)) return;
      const ef = effectiveLines(o), okg = effKg(o);
      const d = (byDay[day] = byDay[day] || { day, orders: [], kg: 0, goods: 0 });
      d.orders.push({ customerId: c.id, order: o, kind, changed: orderChanged(o), kg: okg, goods: ef.goods, total: ef.total, rows: ef.rows, adjusted: ef.adjusted, pending: ef.pending, profit, returnedAll: returnedAll(o, ef) });
      d.kg += okg; d.goods += ef.goods;
    }));
    const r3 = v => Math.round(v * 1000) / 1000;
    const days = Object.values(byDay).map(d => Object.assign(d, { kg: r3(d.kg), orders: d.orders.sort((a, b) => b.order.no - a.order.no) }))
      .sort((a, b) => b.day.localeCompare(a.day));
    const all = days.reduce((x, d) => x + d.orders.length, 0), back = days.reduce((x, d) => x + d.orders.filter(y => y.returnedAll).length, 0);
    return { filter: f, days, count: all - back, returnedAll: back };
  }

  // Lãi lỗ các đơn giao trong kỳ (17/12/2026, chủ duyệt; chỉ chủ thấy). Theo ngày giao của từng đơn, mỗi đơn đúng số "Giá vốn & lãi".
  // Không thay cho "Lãi theo tháng": số đó còn tính hàng hoàn hỏng, cước gửi/hoàn, chi phí đơn hủy theo ngày ghi.
  // total: cộng lãi các đơn đủ giá vốn; lossN, loss: số đơn lỗ và tổng lỗ (số dương); missing: số đơn thiếu giá vốn (không cộng).
  function periodOrderProfit(D, from, to) {
    let total = 0, n = 0, lossN = 0, loss = 0, missing = 0;
    D.customers.forEach(c => c.orders.forEach(o => {
      if (o.status !== "delivered" || !o.deliveryOn || o.deliveryOn < from || o.deliveryOn > to) return;
      n++;
      const p = orderProfit(D, o).profit;
      if (p === null) { missing++; return; }
      total += p;
      if (p < 0) { lossN++; loss += -p; }
    }));
    return { total, orders: n, lossN, loss, missing };
  }

  // Báo cáo "Đơn hủy và hoàn" (Bước 3c phần B, 14/12/2026) cho kỳ [from, to]. Ba danh sách, mỗi thứ theo đúng ngày mà "Lãi theo tháng" dùng:
  //  - events: lần hủy đơn (theo ngày hủy), lần trả hàng đã duyệt (theo ngày ghi), lần "Đưa về chưa giao" đã duyệt (theo ngày duyệt).
  //  - shippings: cước gửi/hoàn chưa bỏ (theo ngày ghi cước).  - returned: hàng hoàn về chưa bỏ (theo ngày ghi hàng về).
  // Tổng: cước HH86 trả = "cước gửi/hoàn" của lãi tháng; chi phí đơn hủy = "cước mất và chi phí của đơn hủy"; hàng hỏng HH86 chịu = "Hàng hoàn hỏng".
  // Tiền hàng giảm chỉ tính tiền hàng, không gồm phụ thu, như dòng trả hàng (28/12/2026).
  //  - Hủy đơn đã giao: tiền hàng của đơn cộng MỌI điều chỉnh đã duyệt (C06, C08). KHÔNG dùng số tiền cũ: số đó máy chủ chụp lúc GỬI yêu cầu,
  //    chủ còn sửa đơn được tới lúc duyệt. KHÔNG so giờ: giờ duyệt hủy là giờ BẮT ĐẦU giao dịch, giờ duyệt điều chỉnh là giờ đồng hồ, nên hai
  //    người bấm cùng lúc thì lần trả hàng xong TRƯỚC vẫn mang giờ SAU lúc duyệt hủy. Không cần giờ: đơn đã hủy thì máy chủ từ chối mọi điều chỉnh
  //    (HH86_ADJUST_ONLY_DELIVERED, sau khi khóa dòng đơn), kể cả khi bỏ dòng hàng hỏng khách chịu, nên điều chỉnh đã duyệt nào cũng có trước lúc hủy.
  //  - Đưa về chưa giao: đơn còn sửa được nên lấy số tiền cũ, bớt phụ thu ở khoản nợ đã bỏ (máy chủ không cho đưa về khi đơn có điều chỉnh đã duyệt).
  function cancelReturnReport(D, from, to) {
    const beforeCancel = o => o.goods + (o.adjustments || []).filter(a => a.status === "approved").reduce((x, a) => x + a.goods, 0);
    const inR = d => !!d && d >= from && d <= to, events = [], shippings = [], returned = [];
    D.customers.forEach(c => c.orders.forEach(o => {
      const rv = (o.reversals || []).filter(r => r.kind === "cancel_order" && r.status === "approved").pop();
      if (o.status === "cancelled") {
        const d = o.cancelledAt ? todayLocal(new Date(o.cancelledAt)) : null;
        if (inR(d)) {
          const exp = (o.expenses || []).reduce((x, e) => x + e.amount, 0);
          events.push({ type: rv ? "cancel_delivered" : (o.cancelKind || "cancelled"), date: d, at: o.cancelledAt, customerId: c.id, order: o,
            reasonCode: (rv ? rv.reasonCode : o.cancelReasonCode) || "", reason: (rv ? rv.reason : o.cancelReason) || "",
            goods: rv ? beforeCancel(o) : o.goods,
            lostShip: o.shippingCost || 0, otherExp: exp, cost: (o.shippingCost || 0) + exp });
        }
      }
      const byAt = {};
      (o.adjustments || []).filter(a => a.kind === "return" && a.status === "approved").forEach(a => { (byAt[a.at] = byAt[a.at] || []).push(a); });
      Object.entries(byAt).forEach(([at, rows]) => {
        const d = at ? todayLocal(new Date(at)) : null; if (!inR(d)) return;
        events.push({ type: "return", date: d, at, customerId: c.id, order: o, reasonCode: rows[0].reasonCode || "", reason: rows[0].reason || "",
          goods: -rows.reduce((x, a) => x + a.goods, 0), lostShip: 0, otherExp: 0, cost: 0 });
      });
      (o.reversals || []).filter(r => r.kind === "undo_delivery" && r.status === "approved").forEach(r => {
        const at = r.decidedAt || r.at, d = at ? todayLocal(new Date(at)) : null; if (!inR(d)) return;
        events.push({ type: "undo_delivery", date: d, at, customerId: c.id, order: o, reasonCode: r.reasonCode || "", reason: r.reason || "",
          goods: (r.oldAmount || 0) - (r.oldSurcharge || 0), lostShip: r.oldShip || 0, otherExp: 0, cost: r.oldShip || 0 });
      });
      (o.shippings || []).forEach(x => { if (!x.voidedAt && inR(x.date)) shippings.push({ customerId: c.id, order: o, x }); });
      (o.returned || []).forEach(g => {
        if (g.voidedAt || !inR(g.date)) return;
        returned.push({ customerId: c.id, order: o, g, value: g.cost === null ? null : lineAmount(g.qty, g.cost) });
      });
    }));
    const byTime = (a, b) => b.date.localeCompare(a.date) || String(b.at || "").localeCompare(String(a.at || ""));
    events.sort(byTime);
    shippings.sort((a, b) => b.x.date.localeCompare(a.x.date) || String(b.x.at || "").localeCompare(String(a.x.at || "")));
    returned.sort((a, b) => b.g.date.localeCompare(a.g.date) || String(b.g.at || "").localeCompare(String(a.g.at || "")));
    const byReason = {};
    events.forEach(e => { byReason[e.reasonCode] = (byReason[e.reasonCode] || 0) + 1; });
    const discardRows = returned.filter(r => r.g.condition === "discard" && r.g.payer === "shop");
    return { events, shippings, returned,
      totals: {
        count: events.length, byReason: Object.entries(byReason).map(([code, n]) => ({ code, n })).sort((a, b) => b.n - a.n || a.code.localeCompare(b.code)),
        goods: events.reduce((x, e) => x + e.goods, 0),
        ship: shippings.reduce((x, r) => x + (r.x.amount || 0), 0),
        shipBilled: shippings.filter(r => r.x.payerCase === "shop_billed").reduce((x, r) => x + (r.x.amount || 0), 0),
        cancelledCost: events.reduce((x, e) => x + e.cost, 0),
        discard: discardRows.reduce((x, r) => x + (r.value || 0), 0), discardMissing: discardRows.filter(r => r.value === null).length,
        resellQty: returned.filter(r => r.g.condition === "resell").length,
        customerBears: returned.filter(r => r.g.condition === "discard" && r.g.payer === "customer").length } };
  }

  // Lịch sử thao tác (Bước 3c phần C, 14/12/2026): các ô đã đổi của một dòng nhật ký.
  // Sửa: chỉ ô có giá trị khác trước. Thêm: các ô có giá trị. Bỏ ô kỹ thuật (mã dòng, giờ ghi, người ghi).
  const AUDIT_SKIP = ["id", "created_at", "created_by", "updated_at", "updated_by"];
  function auditChanges(row) {
    const o = row.old_data || {}, n = row.new_data || {}, out = [];
    const same = (x, y) => JSON.stringify(x === undefined ? null : x) === JSON.stringify(y === undefined ? null : y);
    Object.keys(Object.assign({}, o, n)).forEach(k => {
      if (AUDIT_SKIP.includes(k)) return;
      if (row.action === "update") { if (!same(o[k], n[k])) out.push({ key: k, old: o[k] === undefined ? null : o[k], new: n[k] === undefined ? null : n[k] }); }
      else if (n[k] !== null && n[k] !== undefined && n[k] !== "") out.push({ key: k, old: null, new: n[k] });
    });
    return out;
  }
  // Ngày theo giờ Việt Nam của một dòng nhật ký, và khoảng giờ gửi lên máy chủ cho [from, to] (gồm cả ngày to).
  function auditRange(from, to) { return { p_from: from + "T00:00:00+07:00", p_to: addDays(to, 1) + "T00:00:00+07:00" }; }

  // Ô tìm của Danh sách đơn (chủ bổ sung 14/12/2026): số đơn ("64", "#64"), ngày ("14/12", "14/12/2026", "2026-12-14"),
  // còn lại là tên khách hoặc mã khách (bỏ dấu, bỏ gạch, khoảng trắng). Số đơn và ngày tìm trong mọi kỳ, mọi trạng thái.
  function parseQuery(query) {
    const q = normalize(query).trim();
    if (!q) return { kind: "" };
    let m = q.match(/^#?\s*(\d+)$/);
    if (m) return { kind: "number", no: Number(m[1]) };
    m = q.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const ok = (d, mo) => d >= 1 && d <= 31 && mo >= 1 && mo <= 12;
    if (m && ok(+m[3], +m[2])) return { kind: "date", y: +m[1], m: +m[2], d: +m[3] };
    m = q.match(/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2}|\d{4}))?$/);
    if (m && ok(+m[1], +m[2])) return { kind: "date", d: +m[1], m: +m[2], y: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null };
    return { kind: "text", q };
  }
  // Ngày gắn với đơn để tìm theo ngày: ngày đặt, ngày giao (hẹn giao), ngày hủy.
  function orderDates(o) {
    return [o.orderedOn, o.deliveryOn, o.cancelledAt ? todayLocal(new Date(o.cancelledAt)) : null].filter(Boolean);
  }
  function orderMatches(o, c, query) {
    const p = typeof query === "object" && query ? query : parseQuery(query);
    if (!p.kind) return true;
    if (p.kind === "number") return p.no === Number(o.no);
    if (p.kind === "date") return orderDates(o).some(x => { const [y, m, d] = x.split("-").map(Number); return d === p.d && m === p.m && (p.y === null || y === p.y); });
    const bare = v => normalize(v).replace(/[^a-z0-9]/g, "");
    return !!c && (normalize(c.name).includes(p.q) || (bare(p.q) !== "" && bare(c.code).includes(bare(p.q))));
  }
  // Số đơn, ngày: tìm trong mọi kỳ và mọi trạng thái. Tên, mã khách: trong kỳ và bộ lọc đang chọn.
  const wideQuery = query => { const k = parseQuery(query).kind; return k === "number" || k === "date"; };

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

  // Danh sách Đã mua: quá hạn trả, rồi lâu chưa mua, rồi sắp mua lại, rồi còn lại; cùng hạng thì theo tên, trùng tên thì giữ thứ tự đang có.
  // Trạng thái tính một lần cho mỗi khách rồi mới xếp (30/12/2026). Trả [{ c, st }], không đổi mảng đưa vào.
  function boughtRows(D, list, longAgoPct) {
    return list.map(c => {
      const st = statusOf(D, c, longAgoPct), b = st.badges;
      return { c, st, rank: b.includes("overdue") ? 0 : b.includes("longAgo") ? 1 : b.includes("dueSoon") ? 2 : 3 };
    }).sort((x, y) => x.rank - y.rank || x.c.name.localeCompare(y.c.name, "vi"));
  }

  function rateFor(D, c) {
    if (c && c.surchargeBp !== null && c.surchargeBp !== undefined) return { bp: c.surchargeBp, source: "customer" };
    return { bp: D.defaultBp, source: "default" };
  }

  // Thứ tự tự điền giá: giá đã hứa → giá đã bán cho khách này (giá riêng) → giá mặc định của nhóm (sỉ hoặc lẻ).
  function groupPriceFor(D, c, sku) {
    const gp = c && D.groupPrices[c.group] ? D.groupPrices[c.group][sku] : undefined;
    return gp === undefined ? null : gp;
  }
  function priceFor(D, c, sku) {
    if (c && c.promised[sku]) return { price: c.promised[sku].price, source: "promised", date: c.promised[sku].date };
    if (c && c.remembered && c.remembered[sku]) return { price: c.remembered[sku].price, source: "remembered", date: c.remembered[sku].date };
    const gp = groupPriceFor(D, c, sku);
    if (gp !== null) return { price: gp, source: "group" };
    return { price: 0, source: "none" };
  }
  // Nguồn giá ghi vào dòng đơn. Giá chủ gõ đúng bằng giá mặc định thì ghi là giá mặc định (lần sau không nhớ thành giá riêng).
  function sourceToSave(D, c, sku, price, source) {
    if (source === "promised" || source === "group") return source;
    const gp = groupPriceFor(D, c, sku);
    return gp !== null && Number(price) === Number(gp) ? "group" : "manual";
  }

  // order: { customerId, lines: [{qty, price}], deliveryDate, rateOverrideBp }
  function totals(D, order) {
    const c = D.customers.find(x => x.id === order.customerId);
    const gross = order.lines.reduce((s, l) => s + lineAmount(l.qty, l.price), 0);
    // Chiết khấu riêng của đơn (2bA): trừ vào tiền hàng; thu thêm tính trên tiền hàng sau chiết khấu (máy chủ tính giống vậy).
    const discount = Math.max(0, Math.round(Number(order.discount) || 0));
    const goods = gross - discount;
    const base = rateFor(D, c);
    const bp = order.rateOverrideBp !== null && order.rateOverrideBp !== undefined ? order.rateOverrideBp : base.bp;
    const source = bp !== base.bp ? "order" : base.source;
    const surcharge = surchargeOf(Math.max(0, goods), bp);
    const payDays = c ? (c.payDays !== null && c.payDays !== undefined ? c.payDays : groupOf(D, c).payDays) : null;
    const due = payDays !== null && order.deliveryDate ? addDays(order.deliveryDate, payDays) : null;
    return { gross, discount, goods, bp, source, surcharge, total: goods + surcharge, payDays, due };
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
  // Sổ nợ xưởng (28/12/2026): mỗi dòng máy chủ ghi theo lô hoặc theo hàng giao nhầm là của hàng gì, bao nhiêu. Trả { [id dòng]: { sku, qty } }.
  // rows: sổ (hh86_ncc_mo); ops: supplier_moves (id, op_id); moves: stock_moves; items: supplier_items. Chỉ để hiện, không tính tiền.
  // Số lượng là phần của ĐÚNG lần ghi đó tính vào nợ xưởng (như private.supplier_lot_due). Lần chỉ ghi giá thì là số đang có của lô lúc đó.
  function supplierRowGoods(supplier, rows, ops, moves, items) {
    const opOf = Object.fromEntries(ops.map(x => [x.id, x.op_id])), out = {};
    const parts = r => r.lot_id ? moves.map(m => ["purchase", "direct_in", "direct_fix"].includes(m.kind) && m.lot_id === r.lot_id ? { m, qty: Number(m.qty) }
        : m.supplier_id !== supplier ? null : m.kind === "borrow_buy" && m.borrow_lot_id === r.lot_id ? { m, qty: -Number(m.qty) }
        : m.kind === "supplier_return" && m.lot_id === r.lot_id ? { m, qty: Number(m.qty) } : null).filter(Boolean)
      : items.filter(i => i.qty !== null && (i.root_id || i.id) === r.item_id).map(m => ({ m, qty: Number(m.qty) }));
    rows.forEach(r => {
      if (!r.lot_id && !r.item_id) return;
      const all = parts(r); if (!all.length) return;
      const at = tsKey(r.created_at), own = all.filter(x => x.m.op_id === opOf[r.id]), xs = own.length ? own : all.filter(x => tsKey(x.m.created_at) <= at);
      const qty = Math.abs(Math.round(xs.reduce((s, x) => s + x.qty, 0) * 1000) / 1000);
      out[r.id] = { sku: all[0].m.sku, qty };
    });
    return out;
  }
  // Mã khách mới: KH-0001, KH-0002… (lớn hơn mã số lớn nhất đang có).
  function nextCustomerCode(codes) {
    const max = codes.map(c => /^KH-(\d+)$/.exec(c)).filter(Boolean).reduce((m, x) => Math.max(m, Number(x[1])), 0);
    return "KH-" + String(max + 1).padStart(4, "0");
  }


  // ---------- Màn Hôm nay (phần 1) ----------
  // Thứ tự gấp: hẹn trả đã tới ngày → quá hạn → đến hạn hôm nay → hẹn gọi lại → khách tiềm năng chưa gọi → đến kỳ mua lại → lâu chưa mua.
  const TIER = { promised: 0, overdue: 1, dueToday: 2, callback: 4, newLead: 5, rebuy: 6, longAgo: 7 };
  // Ngày (giờ Việt Nam) của một mốc thời gian máy chủ.
  function dateOf(ts) { return todayLocal(new Date(ts)); }
  // Tóm tắt lịch sử liên hệ của một khách (danh sách đã xếp mới nhất trước).
  function contactInfo(list) {
    const last = list[0] || null;
    const prom = list.find(x => x.promised_pay_on);
    const outcome = list.find(x => x.task_group === "care" && x.outcome);
    return {
      last, lastDate: last ? dateOf(last.contacted_at) : null, count: list.length,
      callback: last && last.call_back_on ? { date: last.call_back_on, group: last.task_group } : null,
      promise: prom ? prom.promised_pay_on : null,
      lost: !!(outcome && outcome.outcome === "lost"),
    };
  }
  function groupOfTask(r) {
    if (r.tier <= 2) return "debt";
    if (r.why === "newLead") return "care";
    if (r.why === "callback") return r.group;
    return "buy";
  }
  // Lần liên hệ mới nhất trước, theo THỜI GIAN THẬT (tsKey): giờ có hay không có phần lẻ giây, khác múi giờ mà so chữ thì lộn thứ tự, lấy nhầm ngày hẹn của lần cũ.
  const newestContact = (a, b) => { const x = tsKey(a.contacted_at), y = tsKey(b.contacted_at); return x < y ? 1 : x > y ? -1 : 0; };
  // contacts: các dòng bảng lần liên hệ. Trả về { active, hidden, doneToday }.
  function todayTasks(D, contacts, hideDays, longAgoPct) {
    const today = D.today, by = {};
    contacts.slice().sort(newestContact)
      .forEach(x => (by[x.customer_id] = by[x.customer_id] || []).push(x));
    const active = [], hidden = [];
    let doneToday = 0;
    D.customers.forEach(c => {
      const ci = contactInfo(by[c.id] || []), R = [];
      if (ci.lastDate === today) doneToday++;
      if (c.debt > 0) {
        if (ci.promise && ci.promise > today) { /* khách đã hẹn trả, chờ tới ngày */ }
        else if (ci.promise) R.push({ why: "promised", date: ci.promise, late: daysBetween(ci.promise, today) });
        else if (c.debtDue && c.debtDue < today) R.push({ why: "overdue", days: daysBetween(c.debtDue, today) });
        else if (c.debtDue === today) R.push({ why: "dueToday" });
      }
      if (ci.callback && ci.callback.date <= today) R.push({ why: "callback", date: ci.callback.date, group: ci.callback.group });
      if (c.status === "prospect") {
        if (!ci.count) R.push({ why: "newLead" });
      } else if (c.status === "active") {
        const st = statusOf(D, c, longAgoPct);
        if (st.badges.includes("longAgo")) R.push({ why: "longAgo", days: daysBetween(c.lastBuy, today), next: st.next });
        else if (st.badges.includes("dueSoon")) R.push({ why: "rebuy", next: st.next });
      }
      if (c.status === "prospect" && ci.lost) { const i = R.findIndex(r => r.why === "callback" || r.why === "newLead"); if (i >= 0) R.splice(i, 1); }
      if (!R.length) return;
      R.forEach(r => { r.tier = TIER[r.why]; });
      R.sort((a, b) => a.tier - b.tier);
      const task = { c, reasons: R, group: groupOfTask(R[0]), info: ci };
      // Khách vừa nhắc: tạm ẩn N ngày. Hẹn trả, hẹn gọi lại tới ngày thì chỉ ẩn khi đã liên hệ hôm nay.
      const since = ci.lastDate ? daysBetween(ci.lastDate, today) : null;
      const appointment = R[0].why === "promised" || R[0].why === "callback";
      const isHidden = since !== null && (appointment ? since === 0 && ci.lastDate >= R[0].date : since < hideDays);
      (isHidden ? hidden : active).push(task);
    });
    const order = (a, b) => a.reasons[0].tier - b.reasons[0].tier || (b.c.debt - a.c.debt) || a.c.name.localeCompare(b.c.name, "vi");
    active.sort(order); hidden.sort(order);
    return { active, hidden, doneToday };
  }
  function customerContacts(contacts, cid) {
    return contacts.filter(x => x.customer_id === cid).sort(newestContact);
  }

  // Mã QR chuyển khoản theo chuẩn chung VietQR (EMVCo, Napas 247), tạo ngay trong app, không gọi dịch vụ ngoài (07/12/2026).
  // Mã ngân hàng 6 số (BIN) theo danh sách Napas; tên hiện trên màn hình nằm trong messages (bank.<mã>).
  const BANK_BINS = ["970436", "970415", "970418", "970405", "970422", "970407", "970416", "970432", "970423", "970403",
    "970437", "970441", "970443", "970431", "970426", "970448", "970440", "970454", "970429", "970425", "970428", "970449",
    "970427", "970409", "970412", "970400", "970438", "970452", "970433", "970430", "970419", "970408"];
  // CRC-16/CCITT-FALSE (đa thức 0x1021, bắt đầu 0xFFFF), 4 chữ hex in hoa.
  function crc16(str) {
    let c = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
      c ^= str.charCodeAt(i) << 8;
      for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
    }
    return c.toString(16).toUpperCase().padStart(4, "0");
  }
  const tlv = (id, v) => id + String(v.length).padStart(2, "0") + v;
  // Nội dung chuyển khoản: bỏ dấu tiếng Việt, chỉ giữ chữ, số, dấu cách, in hoa, tối đa 25 ký tự.
  function transferInfo(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "D")
      .replace(/[^A-Za-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 25);
  }
  // Nội dung chuyển khoản trên phiếu (11/12/2026): "HH86 " + tên khách không dấu, tối đa 25 ký tự tính cả "HH86 ".
  // Tên dài thì cắt ở chỗ cách giữa hai chữ (một chữ quá dài thì cắt cứng).
  // Có khách khác cùng tên (so sau khi bỏ dấu và cắt gọn) thì thêm 3 số cuối điện thoại; thiếu điện thoại hoặc
  // vẫn trùng 3 số đó thì thêm phần số của mã khách (KH-0012 → 0012). Tên trống thì dùng mã khách.
  const TRANSFER_MAX = 25;
  function fitWords(s, max) {
    if (s.length <= max) return s;
    const cut = s.slice(0, max + 1), sp = cut.lastIndexOf(" ");
    return (sp > 0 ? cut.slice(0, sp) : s.slice(0, max)).trim();
  }
  function transferNote(prefix, c, customers) {
    const head = transferInfo(prefix), room = TRANSFER_MAX - head.length - 1;
    const codeTail = cc => transferInfo(String(cc.code || "").replace(/\D/g, "") || cc.code);
    const nameOf = cc => fitWords(transferInfo(cc.name), room);
    const name = nameOf(c);
    if (!name) return transferInfo(head + " " + codeTail(c));
    const same = (customers || []).filter(x => x.id !== c.id && nameOf(x) === name);
    if (!same.length) return head + " " + name;
    const tail = cc => digits(cc.phone).slice(-3);
    const mine = tail(c);
    const suffix = mine.length === 3 && !same.some(x => tail(x) === mine) ? mine : codeTail(c);
    return head + " " + fitWords(name, room - suffix.length - 1) + " " + suffix;
  }
  // Trả null khi thiếu thông tin (phiếu bỏ phần chuyển khoản, không báo lỗi).
  function vietQrPayload(o) {
    const bin = String(o.bin || ""), acc = String(o.account || ""), amount = Number(o.amount);
    if (!/^[0-9]{6}$/.test(bin) || !/^[0-9A-Za-z]{1,19}$/.test(acc) || !(Number.isInteger(amount) && amount > 0)) return null;
    const info = transferInfo(o.info);
    let s = tlv("00", "01") + tlv("01", "12")
      + tlv("38", tlv("00", "A000000727") + tlv("01", tlv("00", bin) + tlv("01", acc)) + tlv("02", "QRIBFTTA"))
      + tlv("53", "704") + tlv("54", String(amount)) + tlv("58", "VN")
      + (info ? tlv("62", tlv("08", info)) : "") + "6304";
    return s + crc16(s);
  }
  // Thông tin cửa hàng trên phiếu: chỉ lấy ô đã nhập; thiếu ngân hàng hoặc số tài khoản thì không có phần chuyển khoản.
  function shopInfo(S) {
    const v = k => (S && typeof S[k] === "string" && S[k].trim()) ? S[k].trim() : null;
    const bank = v("bank_bin") && v("bank_account_no") ? { bin: v("bank_bin"), account: v("bank_account_no"), name: v("bank_account_name") } : null;
    return { name: v("shop_name"), address: v("shop_address"), phone: v("shop_phone"), tax: v("shop_tax_code"), bank };
  }

  root.HH86Logic = { BUILD: /* hh86-build */ "__HH86_BUILD__", boughtRows, writeStatus, missingFields, lateCheckDate, paidNowAmount, auditChanges, auditRange, cancelReturnReport, orderMatches, parseQuery, wideQuery, orderDates, ORDER_FILTERS, orderList, orderListDay, periodOrderProfit, orderKind, orderChanged, RETAIL_GROUP, BANK_BINS, crc16, transferInfo, transferNote, vietQrPayload, shopInfo, profitDay, monthGeneral, closeState, monthShift, costAdjustments, costFor, profitOf, orderProfit, monthlyProfit, rememberedCosts, latestLineCosts, currentCosts, rememberedPrices, groupPriceFor, sourceToSave, todayLocal, addDays, daysBetween, surchargeOf, lineAmount, percentToBp, median, currentPrices,
    buildModel, groupOf, cycleOf, statusOf, rateFor, priceFor, totals, normalize, digits, similarName,
    findDuplicates, nextCustomerCode, supplierRowGoods, buildHistory, kgPerMonth, payAfter, rangeOf, shiftAnchor, report,
    todayTasks, contactInfo, customerContacts, dateOf, isLateAdjustment, suggestPayer, returnSources, missingReturned, customerEvents, timelineDays, adjustmentGroups, effectiveLines, effKg, adjustGoods, adjustBatch, activePrices, lineLeft, lineBase, qty3, decOver, qtyWhole, onePriceViolation, bearsGoods, tsKey, RETURN_DAYS,
    todayCollect, debtSchedule, deliveriesDue, latestBalanceChecks };
})(typeof window !== "undefined" ? window : globalThis);
