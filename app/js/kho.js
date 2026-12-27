// Màn Kho (bước 3, chủ DUYỆT 22/12/2026, docs/kho-thanh-pham.md mục 4). Tệp riêng để không sửa chung app.js với nhánh giao diện; app.js chỉ
// giữ vài dòng nối và truyền vào đây các hàm dùng chung (a). Chủ xem và ghi; kế toán chỉ xem; bán hàng chỉ thấy ba con số tồn (máy chủ cũng chặn).
//
// Mọi số tồn do máy chủ cộng (hh86_kho_xem, hh86_kho_mo, hh86_kho_con_ban). Không có ô nào sửa thẳng số tồn.
// Mỗi lần mở một ô ghi là một mã lần ghi (form.op); gửi qua pendSend như màn Nhà cung cấp: bấm Lưu hai lần chỉ có một lệnh; mất phản hồi thì ô khóa,
// chỉ gửi lại y nguyên (cùng mã, máy chủ không ghi thêm) hoặc đóng. Cả màn chỉ có một lần ghi chờ.
"use strict";
window.HH86Kho = function (a) {
  const { $, t, esc, money, fmtDate } = a;
  const NEED = ["op", "repeat", "ton", "thieu"], PAGE = 50;
  const k = { data: null, ton: null, one: null, sel: null, limit: PAGE, form: null, error: "", loadErr: "", notice: "", warn: false, busy: false, loading: false, carry: false, seq: 0 };
  const nf = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });
  const r3 = n => Math.round(n * 1000) / 1000;
  const num = n => (n < 0 ? "−" : "") + nf.format(Math.abs(n));
  const prod = sku => (k.data && (k.data.san_pham.find(p => p.sku === sku) || k.data.chua_bat.find(p => p.sku === sku))) || Object.assign({ unit: "kg", name: sku }, a.product(sku));
  const unit = sku => a.unit(prod(sku).unit);
  const qty = (n, sku) => num(Number(n)) + " " + unit(sku);
  const lotOf = id => (k.one && k.one.lo.find(l => l.id === id)) || null, loanOf = id => (k.data && k.data.vay.find(v => v.lot_id === id)) || null;
  const askOf = key => (k.data && k.data.can_xem.find(q => q.key === key)) || null;
  const pending = () => { const p = a.pend(); return p && p.unk ? p : null; };
  const locked = () => k.busy || !!a.pend();
  const here = () => a.screen() === "kho";
  const newForm = (type, x) => Object.assign({ type, sel: k.sel, op: a.newId(), sku: "", to: "", qty: "", cost: "", ncc: "", on: a.today(), exp: "", note: "", party: "", kind: "", lots: [{ qty: "", cost: "", exp: "" }], none: false, rows: {}, seen: {}, ack: null }, x);

  // Số lượng gõ tay: "5", "5,5", "5.25". Dấu chấm rồi đúng ba chữ số ("1.250") thì không biết là một nghìn hay 1,25: không đoán, báo sửa.
  function readQty(text, sku, zero) {
    const s = String(text).trim();
    if (!/^\d{1,6}([.,]\d{1,3})?$/.test(s) || /\.\d{3}$/.test(s)) return null;
    const n = Number(s.replace(",", "."));
    if (n === 0 && !zero) return null;
    return prod(sku).unit === "piece" && !Number.isInteger(n) ? null : n;
  }
  const readMoney = v => /^\d+$/.test(String(v).trim()) && Number(v) < 1e9 ? Number(v) : null;

  // ---------- Số gốc (27/12/2026, A6, A8, A9, B1) ----------
  // Số gửi lên để máy chủ so luôn là số NGƯỜI DÙNG ĐÃ THẤY: tồn lúc gõ số đếm (f.seen[sku]), số còn nợ, giá lô lúc mở ô (f.seen). Máy khác vừa đổi, hoặc lần đọc
  // lại lúc mở ô ra số khác, thì ô ghi rõ cũ → mới và khóa Lưu tới khi bấm "Đã xem số mới". Trước đây lần bấm sau lặng lẽ gửi số mới nên máy chủ không chặn.
  const giaText = n => n === null ? "" : String(n);
  const nowOf = f => f.type === "mua" ? (loanOf(f.lot) || {}).con_no : f.type === "gia" ? (lotOf(f.lot) || {}).cost : undefined;
  function moved(f) {
    if (!k.data) return [];
    if (f.type === "dem") return k.data.san_pham.filter(p => String(f.rows[p.sku] || "").trim() && f.seen[p.sku] !== p.ton)
      .map(p => t("kho.movedTon", { name: p.name, was: qty(f.seen[p.sku], p.sku), now: qty(p.ton, p.sku) }));
    const n = nowOf(f); if (n === undefined || n === f.seen) return [];
    const v = x => f.type === "mua" ? qty(x, loanOf(f.lot).sku) : x === null ? t("kho.noCost") : money(x);
    return [t(f.type === "mua" ? "kho.movedVay" : "kho.movedGia", { was: v(f.seen), now: v(n) })];
  }
  // Sau mỗi lần đọc được số mới: ô giá chưa gõ lấy giá mới; câu trả lời "Có" cho lần đếm cũ thì bỏ, phải trả lời lại theo lần đếm mới (không thì cộng hai lần).
  function sync() {
    const f = k.form; if (!f || locked()) return;
    if (f.type === "gia" && nowOf(f) !== undefined && f.cost === giaText(f.base)) f.cost = giaText(nowOf(f));
    if (f.type === "gia") f.base = nowOf(f) === undefined ? f.base : nowOf(f);
    if (f.type === "traloi") {
      const q = askOf(f.key);
      if (q && q.count_id === f.seen) return;
      k.form = null; k.notice = ""; k.error = q ? t("kho.askRecount", { no: q.order_no, name: prod(q.sku).name, ton: qty(prod(q.sku).ton, q.sku) }) : t("kho.need.gone");
    }
  }
  const movedHtml = f => { const m = f ? moved(f) : []; return !m.length ? "" : `<div data-kh-moved role="alert"><p class="error small">${t("kho.movedHead")}</p><ul class="small">${m.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <button type="button" class="secondary" data-kh-seen>${t("adj.movedSeen")}</button></div>`; };

  // ---------- Tải ----------
  const nums = (o, keys) => keys.every(x => typeof o[x] === "number" && Number.isFinite(o[x]));
  function check(d) {
    const arr = ["san_pham", "chua_bat", "don_cho", "vay", "can_xem", "ncc"];
    if (!d || typeof d !== "object" || !arr.every(x => Array.isArray(d[x])) || !d.san_pham.every(p => nums(p, ["ton", "dat", "con_ban"]) && r3(p.ton - p.dat) === r3(p.con_ban))) throw a.incomplete("hh86_kho_xem");
    return d;
  }
  async function readAll(sel) {
    // Hai câu đọc cách nhau một chút: tồn ở đầu màn và ở sổ phải cùng một số, khác nhau (vừa có người ghi) thì đọc lại.
    for (let i = 0; i < 3; i++) {
      const d = check(await a.must(a.rpc("hh86_kho_xem")));
      if (!sel || !d.san_pham.some(p => p.sku === sel)) return [d, null];
      const o = await a.must(a.rpc("hh86_kho_mo", { p_sku: sel, p_limit: k.limit }));
      if (!o || o.sku !== sel || !Array.isArray(o.lo) || !Array.isArray(o.bien_dong) || !nums(o, ["ton", "tong"])) throw a.incomplete("hh86_kho_mo");
      if (o.ton === d.san_pham.find(p => p.sku === sel).ton) return [d, o];
    }
    throw a.incomplete("hh86_kho_mo");
  }
  // after: kết quả lần ghi ngay trước lượt tải ("ok", "unknown"): số cũ ẩn ngay, chờ số mới; tải không được thì nói rõ là đã ghi.
  async function load(after) {
    const my = ++k.seq, sel = k.sel;
    if (after) { k.data = null; k.ton = null; k.one = null; }
    k.loading = true; k.loadErr = ""; draw();
    try {
      if (!a.canCost()) { const rows = await a.rpcAll("hh86_kho_con_ban"); if (my !== k.seq) return;
        k.ton = rows.map(x => ({ sku: x.sku, ton: Number(x.ton), dat: Number(x.dat), con_ban: Number(x.con_ban) })); if (!rows.every(x => x.ton !== null && x.dat !== null && x.con_ban !== null) || !k.ton.every(x => nums(x, ["ton", "dat", "con_ban"]) && r3(x.ton - x.dat) === r3(x.con_ban))) throw a.incomplete("hh86_kho_con_ban"); }
      else {
        const [d, o] = await readAll(sel); if (my !== k.seq) return;
        k.data = d; k.one = o; if (sel && !o) k.sel = null;
        sync();
      }
    } catch (er) {
      if (er instanceof a.StaleSession || my !== k.seq) return;
      k.data = null; k.ton = null; k.one = null;
      k.loadErr = t(after === "ok" ? "kho.reloadFailed" : "kho.loadFailed", { reason: a.reason(er) });
    }
    k.loading = false; draw();
  }
  const draw = () => { if (here()) a.keepFocus(render); };
  function open() {
    if (!a.canStock()) return a.show("today");
    if (!k.carry && !locked()) { k.sel = null; k.form = null; k.error = ""; k.notice = ""; k.warn = false; k.limit = PAGE; }
    k.carry = false;
    render(); load();
  }

  // ---------- Ô nhập ----------
  const err = () => k.error ? `<p class="error small" role="alert" data-kh-error>${esc(k.error)}</p>` : "";
  const text = (id, key, val, x) => `<label class="field"><span>${t(key, x && x.vars)}</span><input id="${id}" type="text" autocomplete="off" maxlength="${(x && x.max) || 500}"${x && x.dec ? ' inputmode="decimal"' : ""} value="${esc(val)}"${x && x.ph ? ` placeholder="${esc(t(x.ph))}"` : ""}></label>`;
  const cash = (id, key, val, vars) => `<label class="field"><span>${t(key, vars)}</span><input id="${id}" data-kh-money type="number" inputmode="numeric" min="0" step="1000" value="${esc(val)}"></label>`;
  const date = (id, key, val, min, max) => `<label class="field"><span>${t(key)}</span><input id="${id}" type="date"${min ? ` min="${esc(min)}"` : ""}${max ? ` max="${esc(max)}"` : ""} value="${esc(val)}"></label>`;
  const pick = (id, key, val, list, none) => `<label class="field"><span>${t(key)}</span><select id="${id}"><option value="">${t(none)}</option>${list.map(([v, n]) => `<option value="${esc(v)}"${v === val ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
  const skus = list => list.map(p => [p.sku, p.name]);
  // Chỉ chuyển được giữa hai sản phẩm cùng đơn vị: sản phẩm không có loại nào cùng đơn vị thì không có gì để chuyển (27/12/2026).
  const swaps = () => k.data.san_pham.filter(x => k.data.san_pham.some(y => y.sku !== x.sku && y.unit === x.unit));
  // Nơi nhận được của một nguồn: khác chính nó và cùng đơn vị. Ô chọn, lúc đổi nguồn và lúc gửi cùng dùng một danh sách này (27/12/2026).
  const dests = sku => k.data.san_pham.filter(x => x.sku !== sku && (!sku || x.unit === prod(sku).unit));
  const nccs = val => k.data.ncc.filter(n => n.is_active || n.id === val).map(n => [n.id, n.name]);
  const saveOff = () => locked() || k.loading || moved(k.form).length > 0;
  const save = key => `${err()}${movedHtml(k.form)}<div class="stack"><button type="button" class="primary big" data-kh-save${saveOff() ? " disabled" : ""}>${t(k.busy ? "kho.saving" : key)}</button>
    <button type="button" class="link" data-kh-cancel${k.busy ? " disabled" : ""}>${t("kho.cancel")}</button></div>`;
  const box = (type, title, body, key) => `<section class="block" data-kh-form="${type}"><div class="block-title">${esc(title)}</div>${body}${save(key || "kho.save")}</section>`;
  const uv = sku => ({ unit: sku ? unit(sku) : a.unit("kg") });
  const qtyField = f => text("kh-qty", "kho.qty", f.qty, { dec: true, max: 12, vars: uv(f.sku) });

  // Nhắc trước mọi lần đếm (chủ duyệt 22/12/2026): đơn đến ngày giao mà chưa bấm Đã giao, có sản phẩm sắp đếm. Chỉ nhắc, không chặn.
  function waiting(f) {
    if (!k.data || !["dem", "bat"].includes(f.type)) return [];
    const want = f.type === "bat" ? [f.sku] : k.data.san_pham.map(p => p.sku);
    return k.data.don_cho.filter(o => o.hang.some(h => want.includes(h.sku)));
  }
  const ackKey = list => list.map(o => o.order_id).sort().join(",");
  const mustAck = f => { const w = waiting(f); return w.length > 0 && f.ack !== ackKey(w); };
  function remindHtml(f) {
    const w = waiting(f);
    return `<section class="block" data-kh-form="${f.type}" data-kh-remind><div class="block-title">${t("kho.remindTitle", { n: w.length })}</div>
      <p class="small">${t("kho.remindText")}</p>
      <ul class="kh-rows">${w.map(o => `<li class="kh-row"><div><b>#${esc(o.order_no)}</b> · ${esc(o.customer)}</div><div class="small ${o.delivery_on ? "muted" : "warn-text"}">${o.delivery_on ? t("kho.remindDay", { date: fmtDate(o.delivery_on) }) : t("kho.remindNoDay")}</div>
        <div class="small">${o.hang.map(h => esc(num(Number(h.qty)) + " " + a.unit(h.unit) + " " + h.name)).join(", ")}</div></li>`).join("")}</ul>
      <p class="small">${t("kho.remindBack")}</p>
      <div class="stack"><button type="button" class="secondary" data-go="today">${t("kho.remindGo")}</button><button type="button" class="primary big" data-kh-ack${k.loading ? " disabled" : ""}>${t("kho.remindOk")}</button>
        <button type="button" class="link" data-kh-cancel>${t("kho.cancel")}</button></div></section>`;
  }
  const minus = (f, sku) => { const n = readQty(f.qty, sku), p = k.data.san_pham.find(x => x.sku === sku); return n !== null && p && n > p.ton ? t("kho.minus", { ton: qty(p.ton, sku) }) : ""; };
  const diffText = (p, v) => { const s = String(v || "").trim(); if (!s) return ""; const n = readQty(s, p.sku, true); if (n === null) return t("kho.badQty"); const d = r3(n - p.ton);
    return d === 0 ? t("kho.same") : t(d < 0 ? "kho.short" : "kho.over", { qty: qty(Math.abs(d), p.sku) }); };
  function formHtml() {
    const f = k.form, on = k.data.san_pham, p = f.sku ? prod(f.sku) : null, l = f.lot ? lotOf(f.lot) : null, v = f.lot ? loanOf(f.lot) : null;
    if (f.type === "bat") {
      const head = pick("kh-sku", "kho.product", f.sku, skus(k.data.chua_bat), "kho.pickProduct");
      if (f.sku && mustAck(f)) return `<section class="block">${head}</section>` + remindHtml(f);
      return box("bat", t("kho.batTitle"), `<p class="small">${t("kho.batHint")}</p>${head}
        ${!f.sku ? "" : `<label class="kh-check"><input type="checkbox" id="kh-none"${f.none ? " checked" : ""}> <span>${t("kho.batNone")}</span></label>
        ${f.none ? "" : f.lots.map((x, i) => `<div class="kh-lot" data-kh-lot="${i}"><div class="small"><b>${t("kho.lotN", { n: i + 1 })}</b>${f.lots.length > 1 ? ` <button type="button" class="link" data-kh-dellot="${i}">${t("kho.lotDel")}</button>` : ""}</div>
          <div class="kh-two">${text("kh-q-" + i, "kho.qty", x.qty, { dec: true, max: 12, vars: uv(f.sku) })}${cash("kh-c-" + i, "kho.cost", x.cost, uv(f.sku))}</div>${date("kh-e-" + i, "kho.exp", x.exp, a.today())}</div>`).join("")
          + `<button type="button" class="secondary" data-kh-addlot>${t("kho.lotAdd")}</button>`}`}`, "kho.batSave");
    }
    if (f.type === "dem") {
      if (mustAck(f)) return remindHtml(f);
      return box("dem", t("kho.demTitle"), `<p class="small">${t("kho.demHint")}</p>
        <ul class="kh-rows">${on.map((x, i) => `<li class="kh-row"><label class="kh-count"><span><b>${esc(x.name)}</b><br><span class="small muted">${t("kho.demBook", { qty: esc(qty(x.ton, x.sku)) })}</span></span>
          <input id="kh-d-${i}" data-kh-dem="${esc(x.sku)}" type="text" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="${esc(t("kho.demPh"))}" value="${esc(f.rows[x.sku] || "")}"></label>
          <div class="small kh-diff" data-kh-diff="${esc(x.sku)}">${esc(diffText(x, f.rows[x.sku]))}</div></li>`).join("")}</ul>
        ${text("kh-note", "kho.note", f.note)}`, "kho.demSave");
    }
    if (f.type === "nhap") return box("nhap", t("kho.nhapTitle"), pick("kh-sku", "kho.product", f.sku, skus(on), "kho.pickProduct") + qtyField(f) + cash("kh-cost", "kho.cost", f.cost, uv(f.sku))
      + pick("kh-ncc", "kho.ncc", f.ncc, nccs(f.ncc), "kho.nccNone") + `<div class="kh-two">${date("kh-on", "kho.on", f.on, p && (p.dem_ngay || p.started_on), a.today())}${date("kh-exp", "kho.exp", f.exp, f.on)}</div>` + text("kh-note", "kho.note", f.note)
      + `<p class="muted small">${t("kho.nhapHint")}</p>`);
    if (f.type === "vay") return box("vay", t("kho.vayTitle"), pick("kh-sku", "kho.product", f.sku, skus(on), "kho.pickProduct") + qtyField(f) + text("kh-party", "kho.party", f.party, { max: 200 }) + cash("kh-cost", "kho.costOpt", f.cost, uv(f.sku))
      + `<div class="kh-two">${date("kh-on", "kho.on", f.on, p && (p.dem_ngay || p.started_on), a.today())}${date("kh-exp", "kho.exp", f.exp, f.on)}</div>` + text("kh-note", "kho.note", f.note));
    if (f.type === "xuat") return box("xuat", t("kho.xuatTitle"), `<div class="field"><span>${t("kho.xuatKind")}</span><div class="chips kh-kinds" role="group">${["spoiled", "gift", "sample"].map(x =>
      `<button type="button" class="chip${f.kind === x ? " active" : ""}" data-kh-kind="${x}" aria-pressed="${f.kind === x}">${t("kho.k." + x)}</button>`).join("")}</div></div>`
      + pick("kh-sku", "kho.product", f.sku, skus(on), "kho.pickProduct") + qtyField(f) + `<p class="small warn-text" id="kh-minus">${esc(minus(f, f.sku))}</p>` + text("kh-note", "kho.reason", f.note, { ph: "kho.xuatPh" }));
    if (f.type === "chuyen") return box("chuyen", t("kho.chuyenTitle"), pick("kh-sku", "kho.from", f.sku, skus(swaps()), "kho.pickProduct") + pick("kh-to", "kho.to", f.to, skus(dests(f.sku)), "kho.pickProduct") + qtyField(f)
      + (p ? `<p class="small muted">${t("kho.has", { qty: esc(qty(p.ton, f.sku)) })}</p>` : "") + text("kh-note", "kho.note", f.note) + `<p class="muted small">${t("kho.chuyenHint")}</p>`);
    if (f.type === "travay" && v) return box("travay", t("kho.travayTitle", { party: v.party }), `<p class="small">${t("kho.vayLeft", { qty: esc(qty(v.con_no, v.sku)), name: esc(prod(v.sku).name) })}</p>` + qtyField(f) + `<p class="small warn-text" id="kh-minus">${esc(minus(f, v.sku))}</p>` + text("kh-note", "kho.note", f.note));
    // Chưa có nhà cung cấp nào để chọn thì không lưu được: nhắc, cho sang màn thêm nhà cung cấp thay vì hiện ô trống (27/12/2026). [data-go] do app.js nghe.
    if (f.type === "mua" && v && !nccs(f.ncc).length) return `<section class="block" data-kh-form="mua"><div class="block-title">${t("kho.muaTitle")}</div><p class="warning small" data-kh-noncc>${t("kho.muaNoNcc")}</p>
      ${err()}<div class="stack"><button type="button" class="primary big" data-go="ncc">${t("kho.goNcc")}</button><button type="button" class="link" data-kh-cancel>${t("kho.cancel")}</button></div></section>`;
    if (f.type === "mua" && v) return box("mua", t("kho.muaTitle"), `<p class="small">${t("kho.muaText", { qty: esc(qty(v.con_no, v.sku)), name: esc(prod(v.sku).name), party: esc(v.party) })}</p>` + pick("kh-ncc", "kho.nccMust", f.ncc, nccs(f.ncc), "kho.nccPick")
      + cash("kh-cost", "kho.cost", f.cost, uv(v.sku)) + text("kh-note", "kho.note", f.note));
    if (f.type === "traxuong" && l) return box("traxuong", t("kho.traxuongTitle"), `<p class="small">${esc(lotName(l))}. ${t("kho.returnable", { qty: esc(qty(l.tra_duoc, k.sel)) })}</p>` + qtyField(f)
      + (l.supplier_id ? `<p class="small">${t("kho.traxuongNcc", { name: esc(l.supplier || "") })}</p>` : pick("kh-ncc", "kho.nccReturn", f.ncc, nccs(f.ncc), "kho.nccNoDebt")) + text("kh-note", "kho.reason", f.note));
    if (f.type === "gia" && l) return box("gia", t(l.cost === null ? "kho.giaFirst" : "kho.giaTitle"), `<p class="small">${esc(lotName(l))}</p>` + cash("kh-cost", "kho.cost", f.cost, uv(k.sel)) + text("kh-note", l.cost === null ? "kho.note" : "kho.reason", f.note)
      + `<p class="muted small">${t("kho.giaHint")}</p>`);
    return "";
  }

  // ---------- Vẽ ----------
  const lotName = l => t("kho.lotName", { date: fmtDate(l.received_on), src: t("kho.src." + l.source) }) + (l.source === "borrow" ? " " + l.party : "") + (l.order_no && l.source === "direct" ? " · " + t("kho.order", { no: l.order_no }) : "");
  const cell = (key, n, sku, attr) => `<span class="kh-num"><span class="small muted">${t(key)}</span><b class="${n < 0 ? "kh-neg" : ""}" ${attr}>${esc(qty(n, sku))}</b></span>`;
  const three = p => `<span class="kh-three">${cell("kho.ton", p.ton, p.sku, "data-kh-ton")}${cell("kho.dat", p.dat, p.sku, "data-kh-dat")}${cell("kho.conBan", p.con_ban, p.sku, "data-kh-ban")}</span>`;
  // Mỗi câu "Hàng có về kho không?" trả lời riêng. "Có" không đổi lại được nên hỏi thêm một lần.
  function askHtml(q) {
    const own = a.owner(), dis = locked() || k.loading ? " disabled" : "", f = k.form, sure = f && f.type === "traloi" && f.answer === "yes" && f.key === q.key && !pending();
    const text0 = q.counted_on ? t("kho.askText", { date: fmtDate(q.counted_on) }) : t("kho.askTextNoCount");
    return `<li class="kh-row" data-kh-ask="${esc(q.key)}"><div><b>${t("kho.order", { no: esc(q.order_no) })}</b> · ${esc(q.customer)}</div><div>${esc(qty(q.qty, q.sku) + " " + prod(q.sku).name)}</div>
      <div class="small muted">${t(q.kind === "undo" ? "kho.askUndo" : "kho.askWrong")}</div><p class="small"><b>${text0}</b></p>
      ${!own ? "" : sure ? `<div data-kh-form="traloi"><p class="small warn-text">${t("kho.askSure", { qty: esc(qty(q.qty, q.sku)) })}</p>${save("kho.askSureSave")}</div>`
        : `<div class="kh-ans"><button type="button" class="secondary" data-kh-yes="${esc(q.key)}"${dis}>${t("kho.yes")}</button>${q.state === "no" ? "" : `<button type="button" class="secondary" data-kh-no="${esc(q.key)}"${dis}>${t("kho.no")}</button><button type="button" class="secondary" data-kh-later${dis}>${t("kho.later")}</button>`}</div>`}</li>`;
  }
  function homeHtml() {
    const d = k.data, own = a.owner(), dis = locked() || k.loading ? " disabled" : "", ask = d.can_xem.filter(q => q.state === "ask"), no = d.can_xem.filter(q => q.state === "no");
    const f = k.form && k.form.sel === null && !pending() && own ? k.form : null, big = f && !["travay", "mua", "traloi"].includes(f.type);
    const btn = (type, cls, off) => `<button type="button" class="${cls}" data-kh-open="${type}"${off ? " disabled" : dis}>${t("kho.do." + type)}</button>`, none = !d.san_pham.length;
    return `${ask.length ? `<section class="block" data-kh-asks><div class="block-title">${t("kho.askTitle")} <span class="count bad">${ask.length}</span></div><p class="muted small">${t("kho.askHint")}</p><ul class="kh-rows">${ask.map(askHtml).join("")}</ul></section>` : ""}
      ${big ? formHtml() : own ? `<div class="kh-actions">${btn("nhap", "primary", none)}${btn("dem", "secondary", none)}${btn("xuat", "secondary", none)}${btn("vay", "secondary", none)}${btn("chuyen", "secondary", !swaps().length)}${btn("bat", "secondary", !d.chua_bat.length)}</div>` : `<p class="muted small" data-kh-viewonly>${t("kho.viewOnly")}</p>`}
      ${none ? `<p class="muted small" data-kh-empty>${t(own ? "kho.empty" : "kho.emptyView")}</p>` : `<ul class="cards" data-kh-list>${d.san_pham.map(p => `<li class="card"><button type="button" class="kh-item" data-kh-sel="${esc(p.sku)}"><span class="card-name">${esc(p.name)}</span>${three(p)}</button></li>`).join("")}</ul>`}
      ${d.vay.length ? `<section class="block" data-kh-loans><div class="block-title">${t("kho.loans")}</div><ul class="kh-rows">${d.vay.map(v => `<li class="kh-row" data-kh-loan="${esc(v.lot_id)}"><div><b>${esc(v.party)}</b></div><div class="small">${t("kho.vayLeft", { qty: esc(qty(v.con_no, v.sku)), name: esc(prod(v.sku).name) })} · ${t("kho.since", { date: fmtDate(v.received_on) })}</div>
          ${f && f.lot === v.lot_id ? formHtml() : own ? `<button type="button" class="link" data-kh-loanact="travay" data-lot="${esc(v.lot_id)}"${dis}>${t("kho.do.travay")}</button><button type="button" class="link" data-kh-loanact="mua" data-lot="${esc(v.lot_id)}"${dis}>${t("kho.do.mua")}</button>` : ""}</li>`).join("")}</ul></section>` : ""}
      ${no.length ? `<details class="block" data-kh-asked${k.form && k.form.type === "traloi" && no.some(q => q.key === k.form.key) ? " open" : ""}><summary>${t("kho.askedNo", { n: no.length })}</summary><p class="muted small">${t("kho.askedNoHint")}</p><ul class="kh-rows">${no.map(askHtml).join("")}</ul></details>` : ""}`;
  }
  function lotHtml(l, f) {
    const own = a.owner(), dis = locked() || k.loading ? " disabled" : "", late = l.expires_on && l.expires_on < a.today() && l.con > 0;
    return `<li class="kh-row" data-kh-lotrow="${esc(l.id)}"><div class="card-top"><span><b>${esc(fmtDate(l.received_on))}</b> · ${esc(t("kho.src." + l.source) + (l.source === "borrow" ? " " + l.party : ""))}${l.supplier ? " · " + esc(l.supplier) : ""}</span><b data-kh-left>${esc(qty(l.con, k.sel))}</b></div>
      <div class="small">${l.cost === null ? `<span class="warn-text">${t("kho.noCost")}</span>` : t("kho.costIs", { amount: money(Number(l.cost)), unit: unit(k.sel) })}${l.expires_on ? ` · <span class="${late ? "kh-neg" : ""}">${t(late ? "kho.expired" : "kho.expIs", { date: fmtDate(l.expires_on) })}</span>` : ""}${l.order_no ? " · " + t("kho.order", { no: esc(l.order_no) }) : ""}</div>
      ${l.note ? `<div class="small muted">${esc(l.note)}</div>` : ""}
      ${f && f.lot === l.id ? formHtml() : !own ? "" : `<button type="button" class="link" data-kh-lotact="gia" data-lot="${esc(l.id)}"${dis}>${t(l.cost === null ? "kho.do.gia0" : "kho.do.gia")}</button>${l.tra_duoc > 0 ? `<button type="button" class="link" data-kh-lotact="traxuong" data-lot="${esc(l.id)}"${dis}>${t("kho.do.traxuong")}</button>` : ""}`}</li>`;
  }
  function moveName(m) {
    if (m.kind === "count") return t(m.hang_ve ? "kho.k.back" : m.bu ? "kho.k.countFix" : "kho.k.count");
    return (m.la_bo ? t("kho.voidPrefix") + " " : "") + t("kho.k." + m.kind);
  }
  // Chuyển vay thành mua: hàng vẫn nằm trong kho, máy chủ trả số kg bằng 0. Nói "Tồn không đổi", không ghi "0 kg" (27/12/2026).
  const same = m => m.kind === "borrow_buy" && Number(m.qty) === 0;
  function moveHtml(m, f) {
    const q = Number(m.qty), voiding = f && f.type === "bo" && f.target === m.op, dis = locked() || k.loading ? " disabled" : "";
    return `<li class="kh-row${m.la_bo || m.da_bo ? " voided" : ""}" data-kh-move="${esc(m.op)}"><div class="card-top"><span><b>${esc(moveName(m))}</b>${m.order_no ? " · " + t("kho.order", { no: esc(m.order_no) }) : ""}${m.doi_voi ? " · " + esc(m.doi_voi) : ""}${m.da_bo ? ` <span class="badge longAgo">${t("kho.voided")}</span>` : ""}</span>
        <b class="${same(m) ? "muted" : q < 0 ? "kh-neg" : "kh-pos"}" data-kh-qty>${same(m) ? t("kho.tonSame") : (q > 0 ? "+" : "") + esc(qty(q, k.sel))}</b></div>
      <div class="card-top small"><span class="muted">${esc(fmtDate(m.moved_on))}</span><span data-kh-after>${t("kho.after", { qty: esc(qty(m.sau, k.sel)) })}</span></div>
      ${m.counted === null || m.counted === undefined ? "" : `<div class="small">${t("kho.counted", { counted: esc(qty(m.counted, k.sel)), book: esc(qty(m.book, k.sel)) })}</div>`}
      ${m.reason ? `<div class="small">${esc(m.reason)}</div>` : ""}<div class="small muted">${t("kho.by", { at: a.tsText(m.created_at), who: esc(a.who(m.created_by)) })}</div>
      ${voiding ? `<div data-kh-form="bo">${text("kh-note", "kho.voidReason", f.note, { ph: "kho.voidPh" })}<p class="muted small">${t("kho.voidHint")}</p>${save("kho.voidSave")}</div>`
        : a.owner() && m.bo_duoc ? `<button type="button" class="link" data-kh-void="${esc(m.op)}"${dis}>${t("kho.void")}</button>` : ""}</li>`;
  }
  function oneHtml() {
    const p = k.data.san_pham.find(x => x.sku === k.sel), o = k.one, back = `<button type="button" class="link" data-kh-back>${t("kho.back")}</button>`;
    if (!p || !o) return back + `<p class="muted small">${t("kho.loading")}</p>`;
    const f = k.form && k.form.sel === k.sel && !pending() && a.owner() ? k.form : null, left = o.lo.filter(l => l.con !== 0), gone = o.lo.filter(l => l.con === 0).reverse();
    return `${back}<section class="block"><div class="card-name kh-big">${esc(p.name)}</div>${three(p)}<div class="small muted">${t("kho.sinceOn", { date: fmtDate(p.started_on) })}${p.dem_ngay ? " · " + t("kho.lastCount", { date: fmtDate(p.dem_ngay) }) : ""}</div>
        ${p.ton < 0 ? `<p class="small kh-neg" data-kh-negnote>${t("kho.negNote")}</p>` : ""}</section>
      <section class="block"><div class="block-title">${t("kho.lots")}</div>${left.length ? `<ul class="kh-rows" data-kh-lots>${left.map(l => lotHtml(l, f)).join("")}</ul>` : `<p class="muted small">${t("kho.lotsNone")}</p>`}
        ${gone.length ? `<details data-kh-gone${f && f.lot && gone.some(l => l.id === f.lot) ? " open" : ""}><summary>${t("kho.lotsGone", { n: gone.length })}</summary><ul class="kh-rows">${gone.map(l => lotHtml(l, f)).join("")}</ul></details>` : ""}</section>
      <section class="block"><div class="block-title">${t("kho.moves")}</div><ul class="kh-rows" data-kh-moves>${o.bien_dong.map(m => moveHtml(m, f)).join("")}</ul>
        ${!o.tong ? `<p class="muted small">${t("kho.movesNone")}</p>` : ""}${o.tong > o.bien_dong.length ? `<button type="button" class="secondary" data-kh-more${k.loading ? " disabled" : ""}>${t("kho.more", { n: o.tong - o.bien_dong.length })}</button>` : ""}</section>`;
  }
  function pendHtml(p) {
    return `<div class="pend-bar warning" data-pend-bar="kho"><p class="small"><b>${t("kho.pendTitle")}</b></p><ul class="small pend-view">${p.view.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="stack"><button type="button" class="primary big" data-pend-resend="kho"${k.busy ? " disabled" : ""}>${t(k.busy ? "pend.sending" : "pend.resend")}</button>
      <button type="button" class="secondary" data-pend-close="kho"${k.busy ? " disabled" : ""}>${t("pend.close")}</button></div></div>`;
  }
  function render() {
    if (!a.ready()) return;   // đã rời phiên
    const p = pending(), root = $("kho-body");
    const head = `${k.notice ? `<p class="${k.warn ? "warning" : "notice"}" role="status" data-kh-notice>${esc(k.notice)}</p>` : ""}${k.loadErr ? `<p class="error small" role="alert" data-kh-loaderr>${esc(k.loadErr)}</p>` : ""}${p ? pendHtml(p) : ""}`;
    let body;
    if (!a.canCost()) body = !k.ton ? "" : k.ton.length ? `<p class="muted small" data-kh-sales>${t("kho.salesHint")}</p><ul class="cards" data-kh-list>${k.ton.map(x => `<li class="card" data-kh-row="${esc(x.sku)}"><span class="card-name">${esc(a.product(x.sku).name)}</span>${three(x)}</li>`).join("")}</ul>`
      : `<p class="muted small" data-kh-empty>${t("kho.emptyView")}</p>`;
    else body = !k.data ? "" : k.sel ? oneHtml() : homeHtml();
    if (!k.data && !k.ton) body = k.loading ? `<p class="muted small">${t("kho.loading")}</p>` : `<button type="button" class="secondary" data-kh-reload>${t("kho.reload")}</button>`;
    root.innerHTML = head + body;
    root.setAttribute("aria-busy", String(k.loading || k.busy));
    if (k.error && !root.querySelector("[data-kh-error]")) root.insertAdjacentHTML("afterbegin", err());   // ô đang mở thì lời báo nằm cạnh nút Lưu
    root.querySelectorAll("[data-kh-money]").forEach(a.moneyField);
    // Đang lưu: khóa cả màn, gồm các nút chuyển sản phẩm. Trước đây bấm chuyển được, lưu hỏng thì mất nội dung đã nhập (27/12/2026, B4).
    if (k.busy) root.querySelectorAll("input, select, button").forEach(el => { el.disabled = true; });
  }

  // ---------- Kiểm và gửi ----------
  // Trả { bad: tên lời báo } hoặc { fn, body, what, view }.
  function build(f) {
    const bad = x => ({ bad: x }), note = f.note.trim() || null, v = f.lot && ["travay", "mua"].includes(f.type) ? loanOf(f.lot) : null, l = f.lot && !v ? lotOf(f.lot) : null;
    const sku = v ? v.sku : l ? k.sel : f.sku, q = readQty(f.qty, sku), c = readMoney(f.cost), nccName = id => (k.data.ncc.find(n => n.id === id) || {}).name;
    const line = (key, val) => t("kho.v." + key, { v: val }), extra = xs => xs.filter(Boolean).concat(note ? [line(["xuat", "traxuong", "bo"].includes(f.type) ? "reason" : "note", note)] : []);
    const out = (fn, body, what, view) => ({ fn: "hh86_kho_" + fn, body: Object.assign({ p_op: f.op }, body), what, view: [line("what", what)].concat(extra(view || [])), sku });
    if (f.type === "bo") return !note ? bad("reason") : out("bo", { p_target: f.target, p_reason: note }, t("kho.done.bo", { what: f.name }));
    if (f.type === "traloi") { const x = askOf(f.key); return !x ? bad("gone") : out("tra_loi", { p_order: x.order_id, p_rows: [{ key: x.key, answer: f.answer, seen: f.seen }] },
      t("kho.done." + (f.answer === "yes" ? "yes" : "no"), { no: x.order_no, qty: qty(x.qty, x.sku), name: prod(x.sku).name })); }
    if (f.type === "dem") {
      const rows = [], view = [];
      for (const p of k.data.san_pham) { const s = String(f.rows[p.sku] || "").trim(); if (!s) continue; const n = readQty(s, p.sku, true); if (n === null) return bad("demQty");
        rows.push({ sku: p.sku, counted: n, seen: f.seen[p.sku] }); view.push(t("kho.demLine", { name: p.name, counted: qty(n, p.sku), diff: diffText(p, s) })); }
      return !rows.length ? bad("demNone") : out("kiem_dem", { p_rows: rows, p_note: note }, t("kho.done.dem", { n: rows.length }), view);
    }
    if (!v && !l && !f.sku) return bad(f.type === "chuyen" ? "from" : "product");
    if (["traxuong", "gia"].includes(f.type) && !l) return bad("gone");
    if (["travay", "mua"].includes(f.type) && !v) return bad("gone");
    const name = prod(sku).name;
    if (f.type === "bat") {
      if (f.none) return out("bat", { p_sku: sku, p_lots: [] }, t("kho.done.bat0", { name }));
      const lots = []; for (const x of f.lots) { const n = readQty(x.qty, sku), g = readMoney(x.cost); if (n === null) return bad("qty"); if (g === null) return bad("cost"); if (x.exp && x.exp < a.today()) return bad("expToday");
        lots.push({ qty: n, cost: g, expires_on: x.exp || null }); }
      return out("bat", { p_sku: sku, p_lots: lots }, t("kho.done.bat", { name, qty: qty(r3(lots.reduce((s, x) => s + x.qty, 0)), sku) }), lots.map((x, i) => t("kho.lotLine", { n: i + 1, qty: qty(x.qty, sku), amount: money(x.cost) })));
    }
    if (f.type === "xuat" && !f.kind) return bad("kind");
    if (f.type === "chuyen" && !dests(f.sku).some(x => x.sku === f.to)) return bad("to");
    if (!["gia", "mua"].includes(f.type) && q === null) return bad("qty");
    const x = { name, qty: q === null ? "" : qty(q, sku) };
    if (["nhap", "vay"].includes(f.type)) {
      const p = prod(sku), first = p.dem_ngay && p.dem_ngay > p.started_on ? p.dem_ngay : p.started_on;
      if (f.type === "vay" && !f.party.trim()) return bad("party");
      if (f.type === "nhap" ? c === null : f.cost !== "" && c === null) return bad("cost");
      if (!f.on || f.on > a.today()) return bad("on"); if (f.on < first) return Object.assign(bad("onFirst"), { vars: { date: fmtDate(first) } });
      if (f.exp && f.exp < f.on) return bad("exp");
      const days = [c === null ? "" : line("cost", money(c)), line("on", fmtDate(f.on)), f.exp ? line("exp", fmtDate(f.exp)) : ""], cost = f.cost === "" ? null : c;
      return f.type === "nhap" ? out("nhap_lo", { p_sku: sku, p_qty: q, p_cost: c, p_received_on: f.on, p_expires_on: f.exp || null, p_note: note, p_supplier: f.ncc || null }, t("kho.done.nhap", x), days.concat(f.ncc ? [line("ncc", nccName(f.ncc))] : []))
        : out("vay", { p_sku: sku, p_qty: q, p_party: f.party.trim(), p_cost: cost, p_received_on: f.on, p_expires_on: f.exp || null, p_note: note }, t("kho.done.vay", Object.assign({ party: f.party.trim() }, x)), days);
    }
    if (f.type === "xuat") return !note ? bad("reason") : out("xuat_khac", { p_kind: f.kind, p_sku: sku, p_qty: q, p_reason: note }, t("kho.done.xuat", Object.assign({ kind: t("kho.k." + f.kind).toLowerCase() }, x)));
    if (f.type === "chuyen") return q > prod(sku).ton ? bad("tooMuch") : out("chuyen_loai", { p_from: sku, p_to: f.to, p_qty: q, p_note: note }, t("kho.done.chuyen", Object.assign({ to: prod(f.to).name }, x)));
    if (f.type === "travay") return q > v.con_no ? bad("vayOver") : out("tra_vay", { p_lot: v.lot_id, p_qty: q, p_note: note }, t("kho.done.travay", Object.assign({ party: v.party }, x)));
    if (f.type === "mua") return !f.ncc ? bad("ncc") : c === null ? bad("cost") : out("chuyen_mua", { p_lot: v.lot_id, p_supplier: f.ncc, p_cost: c, p_con: f.seen, p_note: note }, t("kho.done.mua", { name, qty: qty(f.seen, sku), ncc: nccName(f.ncc) }), [line("cost", money(c))]);
    if (f.type === "traxuong") return q > l.tra_duoc ? bad("returnOver") : !note ? bad("reason") : out("tra_xuong", { p_lot: l.id, p_qty: q, p_reason: note, p_supplier: l.supplier_id ? null : f.ncc || null }, t("kho.done.traxuong", x), [lotName(l), f.ncc ? line("ncc", nccName(f.ncc)) : ""]);
    if (f.type === "gia") return c === null ? bad("cost") : l.cost !== null && !note ? bad("reason") : out("sua_gia_lo", { p_lot: l.id, p_cost: c, p_note: note, p_seen: { gia: f.seen } }, t("kho.done.gia", { name, amount: money(c) }), [lotName(l)]);
    return bad("gone");
  }
  const dupTime = er => { try { return a.clockText(JSON.parse(er.details).at); } catch (_) { return t("common.na"); } };
  function submit() {
    const f = k.form; if (!f || locked() || k.loading || !k.data || f.sel !== k.sel) return;
    k.notice = ""; k.warn = false; k.error = "";
    if (a.moneyStop($("kho-body"))) return;
    if (mustAck(f)) return draw();
    if (moved(f).length) { draw(); const e = $("kho-body").querySelector("[data-kh-moved]"); if (e) e.scrollIntoView({ block: "center" }); return; }
    const x = build(f);
    if (x.bad) { k.error = t("kho.need." + x.bad, x.vars); draw(); const e = $("kho-body").querySelector("[data-kh-error]"); if (e) e.scrollIntoView({ block: "center" }); return; }
    // Ghi giống hệt một lần trong 30 phút: máy chủ báo nghi trùng, app hỏi; "Vẫn ghi" gửi lại cùng mã với p_dup_ok (Codex soát b0efd1b mục 6, 26/12/2026).
    return run({ key: "kho", dlg: "kho", kind: "rpc", fn: x.fn, body: x.body, dup: { ok: "p_dup_ok", hoi: er => t("kho.dupAsk", { what: x.what, time: dupTime(er) }), khong: ["kho.dupNo", { what: x.what }] }, need: NEED, ctx: { what: x.what, sku: x.sku }, view: x.view }, false);
  }
  async function run(snap, resend) {
    k.busy = true; k.error = ""; k.notice = ""; k.warn = false;
    const w = Object.assign(a.sent("kho:" + snap.body.p_op, "", snap.body.p_op), { kho: true }), mine = () => !!k.form && k.form.op === snap.body.p_op, x = { what: snap.ctx.what };
    let status = "ok", msg = "", good = true;
    draw();
    try {
      const res = await a.pendSend(snap, resend, here);
      msg = t(res.repeat ? "kho.savedRepeat" : "kho.saved", x) + (res.thieu ? " " + t("kho.savedNeg") : ""); k.warn = !!res.thieu;
      if (mine()) k.form = null;
    } catch (er) {
      if (er instanceof a.StaleSession) return;
      const code = a.errCodeOf(er); good = false;
      if (a.pend()) { status = "unknown"; msg = resend ? t("pend.stillUnknown") : t("kho.unknown", x); }
      else {
        status = "failed"; msg = er.hh86DupNo ? er.message : code === "HH86_NGHI_TRUNG" ? t("kho.dupClosed", x) : t("kho.failed", Object.assign({ reason: a.reason(er) }, x));
        // Thất bại chắc chắn: giữ nội dung đã nhập, lần bấm sau là lần ghi mới. Mã này đã ghi với nội dung khác thì đóng ô.
        if (mine()) { if (er.hh86DupNo || code === "HH86_REQUEST_CONFLICT" || k.form.answer === "no") k.form = null; else k.form.op = a.newId(); }
      }
    } finally { k.busy = false; }
    const news = a.ended(w, status);
    if (good) k.notice = msg; else k.error = msg;
    if (!here()) { k.carry = true; if (news) a.tellLate(null, msg, t("kho.title"), w); }
    if (status !== "failed") a.stockRead();   // có thể vừa bật kho cho một sản phẩm: hồ sơ khách phải có nút Giao thẳng
    await load(status === "failed" ? "" : status);
    if (status === "failed" && here()) a.toMoved("#kho-body [data-kh-moved]");
  }
  async function close() {
    a.pendClear(); k.form = null; k.error = ""; k.notice = ""; k.warn = false;
    await load();
    if (k.data && !locked() && !k.notice) { k.notice = t("kho.checkList"); k.warn = true; }
    draw();
  }

  // ---------- Bấm, gõ ----------
  function click(e) {
    const b = e.target.closest("button"); if (!b || b.disabled || k.busy) return;
    const d = b.dataset, has = x => b.hasAttribute(x), f = k.form;
    const go = sel => { k.sel = sel; k.one = null; k.limit = PAGE; if (!locked()) { k.form = null; k.notice = ""; k.error = ""; k.warn = false; } load(); window.scrollTo(0, 0); };
    if (d.khSel) return go(d.khSel);
    if (has("data-kh-back")) return go(null);
    if (has("data-kh-reload")) return load();
    if (has("data-kh-more")) { k.limit = Math.min(1000, k.limit * 4); return load(); }
    if (locked()) return;
    if (has("data-kh-save")) return submit();
    const fresh = (type, x) => { k.error = ""; k.notice = ""; k.warn = false; k.form = newForm(type, x); };
    let focus = false;
    if (has("data-kh-cancel")) { k.form = null; k.error = ""; }
    else if (d.khOpen) { fresh(d.khOpen); focus = true; if (["dem", "bat"].includes(d.khOpen)) load(); }   // đếm thì đọc lại số tồn và đơn chưa bấm giao ngay lúc mở
    else if (d.khLotact) { const l = lotOf(d.lot); fresh(d.khLotact, { lot: d.lot, sku: k.sel, seen: l ? l.cost : null, base: l ? l.cost : null, cost: d.khLotact === "gia" && l && l.cost !== null ? String(l.cost) : "" }); focus = true; }
    else if (d.khLoanact) { fresh(d.khLoanact, { lot: d.lot, sku: loanOf(d.lot).sku, seen: loanOf(d.lot).con_no }); focus = true; }
    else if (d.khVoid) { const m = k.one.bien_dong.find(x => x.op === d.khVoid); fresh("bo", { target: d.khVoid, name: moveName(m).toLowerCase() + (same(m) ? ", " + t("kho.tonSame").toLowerCase() : " " + qty(Math.abs(m.qty), k.sel)) }); focus = true; }
    else if (d.khYes) fresh("traloi", { key: d.khYes, answer: "yes", seen: askOf(d.khYes).count_id });
    else if (d.khNo) { fresh("traloi", { key: d.khNo, answer: "no", seen: askOf(d.khNo).count_id }); return submit(); }
    else if (has("data-kh-later")) { k.form = null; k.error = ""; k.notice = t("kho.laterNote"); k.warn = false; }
    else if (!f) return;
    else if (has("data-kh-seen")) { if (f.type === "dem") k.data.san_pham.forEach(p => { if (p.sku in f.seen) f.seen[p.sku] = p.ton; }); else f.seen = nowOf(f); }
    else if (has("data-kh-ack")) { f.ack = ackKey(waiting(f)); focus = true; }
    else if (d.khKind) f.kind = d.khKind;
    else if (has("data-kh-addlot")) f.lots.push({ qty: "", cost: "", exp: "" });
    else if (d.khDellot) f.lots.splice(Number(d.khDellot), 1);
    else return;
    draw();
    if (focus) { const el = $("kho-body").querySelector("[data-kh-form] input:not([type=checkbox]), [data-kh-form] select"); if (el) el.focus(); }
  }
  function input(e) {
    const f = k.form, el = e.target, id = el.id; if (!f || k.busy) return;
    if (el.dataset.khDem !== undefined) {
      const sku = el.dataset.khDem; if (!el.value.trim()) delete f.seen[sku]; else if (!(sku in f.seen)) f.seen[sku] = prod(sku).ton;   // tồn đang hiện lúc bắt đầu gõ
      f.rows[sku] = el.value; const p = k.data.san_pham.find(x => x.sku === el.dataset.khDem), out = el.closest(".kh-row").querySelector("[data-kh-diff]");
      const text = p ? diffText(p, el.value) : ""; if (out && out.textContent !== text) out.textContent = text;
      // Xóa trắng ô của món có tồn vừa đổi: món đó ra khỏi khung cũ → mới; hết món thì ẩn khung, mở Lưu. Chỉ sửa đúng khung và nút, không vẽ lại, nên con trỏ và chữ còn nguyên (27/12/2026).
      const box = $("kho-body").querySelector("[data-kh-moved]");
      if (box && box.querySelectorAll("li").length !== moved(f).length) { const h = movedHtml(f), b = $("kho-body").querySelector("[data-kh-save]"); if (h) box.outerHTML = h; else box.remove(); if (b) b.disabled = saveOff(); }
      return;
    }
    const m = id.match(/^kh-([qce])-(\d+)$/);
    if (m) { f.lots[+m[2]][{ q: "qty", c: "cost", e: "exp" }[m[1]]] = el.value; return; }
    if (id === "kh-none") { f.none = el.checked; return draw(); }
    const key = { "kh-sku": "sku", "kh-to": "to", "kh-qty": "qty", "kh-cost": "cost", "kh-ncc": "ncc", "kh-on": "on", "kh-exp": "exp", "kh-note": "note", "kh-party": "party" }[id];
    if (!key) return;
    const was = f[key]; f[key] = el.value;
    if (key === "sku" && was !== el.value) {
      const p = el.value ? prod(el.value) : null;
      if (f.type === "nhap") { f.cost = p && p.gia !== null && p.gia !== undefined ? String(p.gia) : ""; f.ncc = (p && p.ncc) || ""; }   // điền sẵn giá lô gần nhất, NCC lần trước
      if (f.type === "chuyen" && !dests(f.sku).some(x => x.sku === f.to)) f.to = "";   // khác đơn vị thì ô đích trống, không giữ lựa chọn cũ
      f.ack = null; k.error = ""; draw();
    }
    if (key === "on" && $("kh-exp")) $("kh-exp").min = el.value;   // không vẽ lại: bấm Lưu ngay sau khi sửa ngày thì cú bấm không bị mất
    if ($("kh-minus") && (key === "qty" || key === "sku")) $("kh-minus").textContent = minus(f, f.sku);
  }
  return { open, run, close, click, input, owner: () => k.form };
};
window.HH86Kho.BUILD = /* hh86-build */ "__HH86_BUILD__";
