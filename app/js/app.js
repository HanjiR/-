// HH86 – app cách 2 (trang tĩnh + Supabase): đăng nhập, khách, hồ sơ khách, nhập đơn, khách trả tiền, phiếu giao, báo cáo.
// Quyền được khóa trong Supabase (RLS). App chỉ dùng khóa công khai; không có khóa bí mật nào ở đây.
"use strict";
(function () {
  const L = window.HH86Logic;
  // Mã phiên bản của bản đóng gói (app/build.mjs gắn cùng mã vào trang chính, logic.js, vi.js, sw.js).
  const BUILD = /* hh86-build */ "__HH86_BUILD__";
  let M = {};          // chữ giao diện
  let D = null;        // dữ liệu đã gom cho 2 màn
  let sb = null;       // kết nối Supabase
  let me = null;       // { id, full_name, role }

  const state = { screen: "today", search: "", group: "all", order: null, busy: false };

  // ---------- tiện ích ----------
  function t(key, vars) {
    let s = M[key];
    if (s === undefined) return key;
    if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
    return s;
  }
  const nf = new Intl.NumberFormat("vi-VN");
  // Codex 2316084..0785853 lỗi 5 (18/12/2026): không bao giờ in NaN / Infinity / số tiền đọc sai kiểu; in "không rõ" thay vào.
  // (null giữ như cũ là 0: Intl in null thành 0, nhiều chỗ hiển thị dựa vào đó.)
  const money = v => { const n = v === null ? 0 : typeof v === "number" ? v : typeof v === "string" && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN;
    return Number.isFinite(n) ? nf.format(n) + " " + t("common.currency") : t("common.na"); };
  const pct = bp => nf.format(bp / 100);
  const esc = s => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Giờ và ngày theo giờ Việt Nam từ một mốc thời gian của máy chủ.
  const vnParts = ts => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
  };
  const fmtDate = s => { if (!s) return t("common.na"); const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; };
  const $ = id => document.getElementById(id);
  // Bố cục máy tính (22/12/2026): từ 1200px trở lên. Cùng mốc với @media trong styles.css. Hẹp hơn thì giữ nguyên bản điện thoại.
  const wideMq = window.matchMedia ? window.matchMedia("(min-width: 1200px)") : null;
  const isWide = () => !!wideMq && wideMq.matches;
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
    // Codex mục 12: hai người ghi cùng lúc, máy chủ hủy một lần (không ghi gì) -> nói rõ và cho bấm lại.
    if (err.code === "40P01" || err.code === "40001" || /deadlock detected|could not serialize/i.test(msg)) return t("error.busyRetry");
    if (err.code === "23505") return t("error.duplicateCode");
    if (err.code === "PGRST301" || /JWT/i.test(msg)) return t("error.session");
    if (/Failed to fetch|NetworkError|network/i.test(msg)) return t("error.network");
    return t("error.unknown");
  }
  // Mục 6 (15/12/2026): mỗi phiên đăng nhập một "lượt". Phản hồi về sau khi đã rời phiên (đăng xuất, đổi tài khoản) bị bỏ,
  // không ghi vào trạng thái của phiên mới. Rời phiên thì tải lại hẳn trang để không còn sót dữ liệu của người trước.
  let epoch = 0, entered = false;
  class StaleSession extends Error {}
  async function must(promise) {
    const e = epoch;
    const { data, error, status } = await promise;
    if (e !== epoch) throw new StaleSession("stale");
    if (error) {
      // Giữ mã HTTP để phân biệt "thất bại" với "chưa rõ" (502, 504…) (Codex d210c5c lỗi 4), cả khi lỗi không phải đối tượng
      // (máy chủ trả một chuỗi JSON): đổi thành đối tượng có message và mã HTTP (Codex 0514ca9 lỗi 2).
      let er = error;
      if (!er || typeof er !== "object") er = Object.assign(new Error(String(er)), { message: String(er) });
      if (er.httpStatus === undefined) { try { er.httpStatus = status; } catch (_) { /* bỏ qua */ } }
      // Mã 2xx mà vẫn có lỗi: máy chủ đã làm xong nhưng app không đọc được phản hồi (JSON hỏng).
      if (status >= 200 && status < 300) { try { er.hh86Unreadable = true; } catch (_) { /* bỏ qua */ } }
      throw er;
    }
    return data;
  }
  // Ghi cần kết quả (Codex d210c5c..0514ca9 lỗi 2, 17/12/2026): mọi lần ghi đều hỏi lại dòng vừa ghi (select) hoặc hàm trả json.
  // Máy chủ trả 2xx mà không có kết quả (phản hồi rỗng, thiếu dòng) thì máy chủ CÓ THỂ đã ghi: coi là "chưa rõ", không bảo ghi lại.
  // Codex 0514ca9..2316084 lỗi 8 (18/12/2026): kết quả phải có ĐỦ các trường mà thao tác dùng để đi tiếp (need). Không truyền need thì
  // lấy đúng các cột đã hỏi lại (select) của câu ghi. Thiếu trường (không có, null) là "chưa rõ": không đi tiếp bước sau.
  function selectedCols(q) {
    try {
      const s = q && q.url && q.url.searchParams ? q.url.searchParams.get("select") : null;
      return s ? s.split(",").map(x => x.trim()).filter(x => /^[a-z_][a-z0-9_]*$/.test(x)) : [];
    } catch (_) { return []; }
  }
  // Bảng của câu ghi (đường dẫn /rest/v1/<bảng>), để kiểm kiểu khóa id theo đúng bảng; hàm RPC (/rpc/…) thì không có bảng.
  function tableOf(q) {
    try {
      const p = q && q.url && q.url.pathname ? q.url.pathname : "", f = p.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)$/), m = p.match(/\/rest\/v1\/([a-z_]+)$/);
      return f ? "rpc:" + f[1] : m ? m[1] : null;
    } catch (_) { return null; }
  }
  // Thao tác cần MỘT đối tượng (Codex 0785853..27d793e lỗi 8): .single() (Accept: pgrst.object) hoặc hàm ghi một lần trả đối tượng.
  const ONE_RPC = ["rpc:hh86_ghi_duyet_dieu_chinh", "rpc:hh86_ghi_tra_hang", "rpc:hh86_ghi_huy_giao", "rpc:hh86_ghi_no_dau_ky", "rpc:hh86_bo_no_dau_ky",
    "rpc:hh86_ncc_them", "rpc:hh86_ncc_dau_ky", "rpc:hh86_ncc_ghi", "rpc:hh86_ncc_bo", "rpc:hh86_ncc_gia"];
  function wantsOne(q, table) {
    if (ONE_RPC.includes(table) || /^rpc:hh86_kho_/.test(table || "")) return true;   // mọi hàm ghi kho trả một đối tượng
    try { const h = q && q.headers, a = h ? (typeof h.get === "function" ? h.get("Accept") : (h.Accept || h.accept)) : ""; return /pgrst\.object/.test(a || ""); } catch (_) { return false; }
  }
  // Số lần ghi đã trả lời (được, hỏng hay chưa rõ): số liệu máy chủ tính riêng cho từng màn (Chi phí tháng, Đối chiếu tuần, Nợ đầu kỳ) mà đọc
  // trước lần ghi gần nhất thì là số cũ. Đang mở một màn đó thì đọc lại ngay (lần ghi có thể của màn khác, về muộn).
  let wrote = 0;
  function figsFresh() { if (D) { mxFresh(); rcFresh(); odFresh(); } }
  // Vừa ĐỌC riêng một dòng từ máy chủ rồi đưa thẳng vào D (không qua mustW): lượt tải đang chạy có thể đã đọc bảng đó trước, nên cũng phải biết để đọc lại,
  // không thì nó đè lại số cũ (Antigravity 9cd7d82 lỗi 1).
  function readIn() { wrote++; setTimeout(figsFresh, 0); }
  async function mustW(promise, need) {
    const cols = need || selectedCols(promise), table = tableOf(promise);
    let data;
    try { data = await must(promise); } finally { wrote++; setTimeout(figsFresh, 0); }
    if (data === null || data === undefined || (Array.isArray(data) && !data.length))
      throw Object.assign(new Error("HH86_NO_RESULT"), { hh86Unreadable: true });
    const miss = L.missingFields(data, cols, table, wantsOne(promise, table));
    if (miss.length) throw Object.assign(new Error("HH86_NO_RESULT"), { hh86Unreadable: true, hh86Missing: miss });
    return data;
  }
  // Máy chủ chặn ghi trùng (Codex 0514ca9..2316084 lỗi 1-3, chủ duyệt 18/12/2026): khoản thu, chi phí đơn, chi phí tháng, trừ cọc,
  // hoàn tiền mang mã lần ghi (req_id) tạo lúc MỞ ô ghi; gửi lại trong cùng ô gửi đúng mã đó.
  // Codex 2316084..0785853 lỗi 3, 7 (chủ DUYỆT 18/12/2026): máy chủ kiểm mã TRƯỚC mọi chốt nghiệp vụ và trả lời bằng mã riêng:
  //   HH86_REQ_ID_DONE: mã đã có, nội dung giống -> lần ghi trước đã thành công; app đọc lại dòng đã có theo mã, coi là thành công.
  //   HH86_REQ_ID_CONFLICT: mã đã có, nội dung khác -> thất bại chắc chắn, báo "nội dung khác lần ghi trước".
  // App không đoán theo tên ràng buộc trong chuỗi lỗi. Đọc lại không được (mất mạng…) thì vẫn là "chưa rõ".
  const newReqId = () => crypto.randomUUID();
  const errCodeOf = er => { const m = er && typeof er === "object" ? String(er.message || "") : ""; return (m.match(/^HH86_[A-Z_]+$/) || [])[0] || null; };
  // Ghi một dòng mà mất phản hồi rồi bấm lại thì vẫn chỉ MỘT dòng (27/12/2026): dùng cho các bảng không có req_id (liên hệ, đối chiếu số dư, đối chiếu tuần).
  // App tự đặt mã dòng (id), máy chủ từ chối mã trùng (23505). Lần chưa rõ thì nhớ mã theo việc (key) trong 30 phút; bấm lại thì đọc theo mã trước:
  // đã có, đúng nội dung → coi là đã lưu; đã có, khác nội dung → báo rõ, chưa ghi thêm; chưa có → ghi lại đúng mã đó (lần trước có về muộn cũng bị từ chối).
  // cols: cột đọc lại để so nội dung; got(dòng): so thêm phần không nằm trong nội dung gửi.
  const lostRows = new Map(), LOST_MS = 30 * 60000;
  const isLost = er => !!er && er.hh86Lost === true;   // lần trước đã ghi với nội dung cũ: app cần đọc lại để hiện dòng đó
  async function addOnce(key, table, row, sel, need, cols, got) {
    const old = lostRows.get(key), lost = old && Date.now() - old.at < LOST_MS ? old : null, id = lost ? lost.id : newReqId();
    const same = r => Object.keys(row).every(k => k === "so_goc" || (typeof row[k] === "number" ? Number(r[k]) === row[k] : (r[k] ?? null) === (row[k] ?? null))) && (!got || got(r));
    // Trả dòng đã ghi nếu đúng nội dung, null nếu máy chủ chưa có. Đọc không được thì vẫn là chưa rõ: lần trước có thể đã ghi.
    const look = async () => {
      let rows;
      try { rows = await must(sb.from(table).select(cols).eq("id", id)); }
      catch (er) { if (er instanceof StaleSession) throw er; throw Object.assign(new Error("HH86_NO_RESULT"), { hh86Unreadable: true }); }
      const r = (Array.isArray(rows) ? rows : []).find(x => x.id === id);
      if (!r) return null;
      lostRows.delete(key); readIn();
      if (!same(r)) throw Object.assign(new Error("HH86_LAN_TRUOC_DA_GHI"), { hh86Lost: true });
      return r;
    };
    if (lost) { const r = await look(); if (r) return r; }
    try {
      const r = await mustW(sb.from(table).insert(Object.assign({ id }, row)).select(sel).single(), need);
      lostRows.delete(key); return r;
    } catch (er) {
      if (er instanceof StaleSession) throw er;
      if (writeStatusOf(er) === "unknown") lostRows.set(key, { id, at: Date.now() });
      else if (lost) { const r = await look(); if (r) return r; }   // lần trước về đúng lúc này: mã đã có
      throw er;
    }
  }
  async function insertOnce(table, row, sel) {
    try { return await mustW(sb.from(table).insert(row).select(sel).single()); }
    catch (er) {
      if (!(row.req_id && errCodeOf(er) === "HH86_REQ_ID_DONE")) throw er;
      try { return await mustW(sb.from(table).select(sel).eq("req_id", row.req_id).single()); }
      catch (e2) {
        // Máy chủ đã nói chắc là đã ghi; chỉ lần đọc lại hỏng: không được coi là thất bại (sẽ bảo ghi lại) -> "chưa rõ".
        if (e2 && typeof e2 === "object" && !(e2 instanceof StaleSession)) { try { e2.hh86Unreadable = true; } catch (_) { /* bỏ qua */ } }
        throw e2;
      }
    }
  }
  // Rời phiên (đăng xuất, khóa màn, mất phiên): bỏ dữ liệu trong bộ nhớ, ẩn và XÓA nội dung mọi màn, hồ sơ khách và mọi ô NGAY, trước
  // mọi lần chờ mạng (Codex 785524d..0ce183f lỗi 2: hồ sơ có giá vốn, lãi còn hiện trong lúc chờ đăng xuất). Sau đó trang luôn tải lại.
  function wipe() {
    epoch++; entered = false; D = null; me = null; state.order = null; pend = {};
    const dup = $("dup-ask"); if (dup) dup.remove();
    document.querySelectorAll("#app-shell, .sheet").forEach(el => { el.hidden = true; el.replaceChildren(); });
    document.body.classList.remove("has-sheet");
    lateList = []; lastSent.clear(); okIds.clear(); sheetState.by = todayState.by = custState.by = null; renderLate();
    balDraft.clear(); colorBusy.clear(); lostRows.clear();
  }
  function restart(msgKey) {
    wipe();
    try { if (msgKey) sessionStorage.setItem("hh86.loginMsg", msgKey); else sessionStorage.removeItem("hh86.loginMsg"); } catch (_) {}
    location.reload();
  }

  // ---------- ô tiền có dấu chấm hàng nghìn (22/12/2026) ----------
  // Chỉ đổi cách HIỆN. Ô nhìn thấy "1.567.500"; mọi chỗ trong app đọc .value vẫn nhận "1567500" như khi ô còn là type="number", ghi .value = 1567500
  // thì ô tự hiện dấu chấm. Vì vậy không chỗ nào tính tiền hay ghi tiền phải đổi. Chữ không đọc được thành số thì .value là "" (như type="number").
  // Codex e80de0e..8083164 lỗi 1 (SAI TIỀN): ô CÓ CHỮ mà không ra số nguyên đồng ("200,000", "200.000,00", "200000 VND", "200.00") thì không bao giờ
  // được hiểu là ô trống hay số 0. Chữ giữ nguyên trong ô, báo ngay tại ô, chặn lưu (moneyStop) tới khi sửa. Không đoán số.
  // Mọi chỗ GHI tiền phải gọi moneyStop(khung chứa ô) trước; mọi chỗ đọc ô tiền vào bộ nhớ phải bỏ qua ô đang sai (moneyBad).
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  const soNguyen = raw => /^-?\d+$/.test(raw);
  // Quá số nguyên máy tính giữ đúng được (khoảng 9 triệu tỉ): đọc ra sẽ lệch, nên coi là ô sai, .value là "" (Codex a073733..dbd7a88 lỗi 7).
  const moneyBig = raw => soNguyen(raw) && !Number.isSafeInteger(Number(raw));
  function moneyRaw(text) {
    const s = text.trim();
    if (soNguyen(s)) return s;
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return s.replace(/\./g, "");
    return /^-?\d+\.\d+$/.test(s) ? s : "";   // số lẻ giữ nguyên để chỗ kiểm số nguyên từ chối như trước
  }
  // Chữ dán vào: chỉ bỏ những thứ chắc chắn không đổi con số: khoảng trắng hai đầu, "đ" ở cuối, khoảng trắng ngăn hàng nghìn (200 000).
  function moneyPasted(text) {
    const s = text.trim().replace(/\s*[đ₫]$/i, "");
    return moneyRaw(/^-?\d{1,3}([ \u00a0\u202f]\d{3})+$/.test(s) ? s.replace(/[ \u00a0\u202f]/g, "") : s);
  }
  const moneyDots = raw => soNguyen(raw) ? raw.replace(/^(-?)0+(?=\d)/, "$1").replace(/\B(?=(\d{3})+$)/g, ".") : raw;
  // Có chữ mà không ra số nguyên, hoặc số âm ở ô không nhận số âm (min >= 0; trước đây tự thành 0).
  function moneyBad(el) {
    if (!el || !el.dataset.money) return false;
    const text = nativeValue.get.call(el).trim(), raw = moneyRaw(text);
    return text !== "" && (!soNguyen(raw) || moneyBig(raw) || (el.min !== "" && Number(el.min) >= 0 && Number(raw) < 0));
  }
  // Màn vẽ lại thì chữ sai vẫn phải còn: nhớ theo đối tượng đang nhập (đơn, dòng hàng, lần mở tấm, ô thêm); đối tượng mới thì ô mới.
  const badText = new WeakMap();   // đối tượng -> { khóa ô: chữ đã dán }
  function moneyOwner(el) {
    const o = state.order;
    if (o && ["shipping-cost", "order-discount", "paid-amount"].includes(el.id)) return [o, el.id];
    for (const k of ["price", "cost"]) if (el.dataset[k] !== undefined && o && el.closest("#order-lines")) return [o.lines[+el.dataset[k]], k];
    if (el.closest("#oform-body")) return [of.tok, el.id || (el.dataset.oprice !== undefined ? "oprice:" + el.dataset.oprice : "ccost:" + el.dataset.ccost)];
    if (el.id === "mx-amount") return [mx.form, el.id];
    if (el.id === "od-amount") return [od.form, el.id];
    if (el.id === "nc-amount") return [nc.form, el.id];
    if (el.closest("#kho-body")) return [kho.owner(), el.id];
    return [null, ""];
  }
  const heldText = (owner, key) => (owner && (badText.get(owner) || {})[key]) || "";
  function moneyHold(owner, key, text) {
    if (!owner) return;
    const m = badText.get(owner) || {}; if (text) m[key] = text; else delete m[key];
    badText.set(owner, m);
  }
  function moneyMark(el) {
    const bad = moneyBad(el), next = el.nextElementSibling, old = next && next.hasAttribute("data-money-err") ? next : null;
    if (old) old.remove();
    if (!bad) { el.removeAttribute("aria-invalid"); return; }
    el.setAttribute("aria-invalid", "true");
    const p = document.createElement("p"); p.className = "error small money-err"; p.setAttribute("role", "alert"); p.dataset.moneyErr = "";
    const text = nativeValue.get.call(el).trim();
    p.textContent = t(moneyBig(moneyRaw(text)) ? "money.tooBig" : "money.unreadable", { text: text.slice(0, 40) });
    el.insertAdjacentElement("afterend", p);
  }
  // Trước khi ghi: còn ô tiền sai trong khung này (không tính ô đang ẩn, ô khóa) thì báo tại ô, đưa tới ô đó, trả true để nơi gọi dừng.
  function moneyStop(root) {
    const bad = [...root.querySelectorAll("[data-money]")].concat(root.matches("[data-money]") ? [root] : []).filter(el => moneyBad(el) && !el.disabled && !el.closest("[hidden]"));
    bad.forEach(moneyMark);
    if (bad.length) bad[0].focus();
    return bad.length > 0;
  }
  function moneyField(el) {
    if (!el || el.dataset.money) return;
    const first = el.value;
    el.dataset.money = "1"; el.type = "text"; el.autocomplete = "off";
    const see = () => nativeValue.get.call(el), put = v => nativeValue.set.call(el, v);
    Object.defineProperty(el, "value", { configurable: true, get: () => { const raw = moneyRaw(see()); return moneyBig(raw) ? "" : raw; }, set: v => {
      put(heldText(...moneyOwner(el)) || moneyDots(v === null || v === undefined ? "" : String(v).trim())); moneyMark(el);
    } });
    el.value = first;
    // Gõ hoặc xóa: chỉ giữ chữ số (và dấu trừ ở đầu), chấm lại, con trỏ giữ theo số chữ số nằm bên phải nó. Dán đoạn có ký tự khác chữ số thì đọc
    // đúng như đã dán (moneyPasted), không ra số thì để nguyên. Ô đang có chữ sai thì sửa tay từng ký tự, không tự bỏ ký tự nào.
    // Nghe ở pha bắt và gắn lúc mở app, nên chạy trước mọi chỗ đọc .value.
    let sel = null;   // vùng chọn lúc bấm phím, cho trình duyệt không báo beforeinput
    el.addEventListener("keydown", () => { sel = [el.selectionStart, el.selectionEnd]; }, true);
    el.addEventListener("keyup", () => { sel = null; }, true);
    let was = null, last = see();   // was: chữ và vùng chọn ngay trước lần nhập này; last: chữ sau lần nhập hoặc điền gần nhất
    // Trình duyệt không báo beforeinput: chỉ coi là chèn thêm khi chữ cũ còn nguyên, là xóa khi đúng là lệnh xóa; còn lại là thay cả ô.
    const before = (s, type) => {
      const a = [...last].findIndex((c, i) => c !== s[i]), at = a < 0 ? last.length : a, cut = s.length - (last.length - at);
      const keep = /^delete/.test(type || "") ? { a: sel ? sel[0] : 0, b: sel ? sel[1] : 0, guess: !sel } : cut > at && s.slice(cut) === last.slice(at) ? { a: at, b: at } : { a: 0, b: last.length };
      return Object.assign({ text: last, bad: lastBad }, keep);
    };
    const odd = () => moneyBad(el) && !moneyBig(moneyRaw(see()));   // chữ sai phải sửa tay; số quá lớn thì vẫn gõ, xóa, chấm lại như thường
    let lastBad = odd();
    el.addEventListener("beforeinput", () => { was = { text: see(), a: el.selectionStart, b: el.selectionEnd, bad: odd() }; }, true);
    el.addEventListener("input", e => {
      const w = was || before(see(), e.inputType); was = null; sel = null;
      let s = see(), i = el.selectionEnd, raw, strict = true;   // strict: chữ dán hoặc đang sai, không ra số nguyên thì để nguyên
      const ins = s.slice(w.a, Math.max(w.a, s.length - (w.text.length - w.b))), whole = w.a === 0 && w.b === w.text.length;
      // Xóa trúng dấu chấm (dấu chấm do app thêm): xóa luôn chữ số bên cạnh, nếu không thì chấm lại y như cũ, bấm hoài không xóa được (lỗi 3).
      // CHỈ khi biết chắc trước đó không bôi đen gì (Codex 8083164..a073733 lỗi 1): bôi đen riêng dấu chấm rồi cắt, xóa thì chấm lại, số không đổi.
      if (!w.bad && w.a === w.b && !w.guess && /^delete(?!ByCut|ByDrag)/.test(e.inputType || "") && w.text === s.slice(0, i) + "." + s.slice(i)) {
        if (/Forward/.test(e.inputType)) s = s.slice(0, i) + s.slice(i + 1); else { s = s.slice(0, i - 1) + s.slice(i); i--; }
      }
      if (/\D/.test(ins) && (!e.inputType || /Paste|Drop|Replacement/.test(e.inputType) || ins.length > 1)) {
        const x = moneyPasted(ins);
        if (whole) raw = x;
        else if (/^\d+$/.test(x) && !w.bad) raw = (w.text.slice(0, w.a) + x + w.text.slice(w.b)).replace(/(?!^-)\D/g, "");
        else raw = moneyRaw(s);
      } else if (w.bad && !whole) raw = moneyRaw(s);
      else { raw = s.replace(/(?!^-)\D/g, ""); strict = false; }
      if (!strict || soNguyen(raw)) {
        const out = moneyDots(raw);
        if (out !== see()) {
          const right = s.slice(i).replace(/\D/g, "").length;
          put(out);
          let j = out.length; for (let n = right; n > 0 && j > 0; j--) if (out[j - 1] !== ".") n--;
          if (document.activeElement === el) el.setSelectionRange(j, j);
        }
      }
      last = see(); lastBad = odd();
      moneyHold(...moneyOwner(el), moneyBad(el) ? last : "");
      moneyMark(el);
    }, true);
    el.addEventListener("focus", () => { last = see(); lastBad = odd(); }, true);   // app vừa điền số khác vào ô
  }

  // Mọi ô tiền trong các màn, tấm vẽ lại bằng innerHTML: gọi ngay sau khi vẽ, trước khi khóa ô hay điền lại số. Ô số lượng, phần trăm, số ngày không nằm ở đây.
  const MONEY_INPUTS = "[data-gt-cost], [data-oprice], [data-ccost], #oedit-discount, #ocost-amount, #of-shipcost, #of-shipamount, #oadj-toprice, #oadj-amount, #oadj-fixprice, "
    + "#mx-amount, #od-amount, #nc-amount, #rc-transfer, #rc-cash, [data-swholesale], [data-sretail], [data-scost], #s-threshold, #s-refund, #s-minmargin";
  const moneyIn = id => $(id).querySelectorAll(MONEY_INPUTS).forEach(moneyField);

  function applyStaticText() {
    document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    document.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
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
    if (!error) clearPending();       // đăng nhập mới thành công: gỡ dấu đăng xuất dở của phiên cũ
    if (error) {
      const k = error.status === 400 || /invalid/i.test(error.message) ? "login.invalid"
        : error.status === 429 ? "login.tooMany" : "login.failed";
      showLogin(k);
      return;
    }
    await enterApp();
  }

  // Codex 16/12/2026 mục 4: phiên đăng nhập lưu trong trình duyệt (khóa "sb-…-auth-token"). Đăng xuất khi mất mạng thì thư viện
  // có thể không xóa được; app tự xóa trước khi tải lại trang. Không xóa được thì giữ màn khóa (không vào app).
  const AUTH_KEY = /^sb-.+-auth-token(-code-verifier)?$/;
  function storedSessionKeys() {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (AUTH_KEY.test(k)) out.push(k); } } catch (_) {}
    return out;
  }
  // Codex b324109 mục 4 (16/12/2026): dấu "đang đăng xuất dở" gắn với dấu vân tay của phiên cũ (băm mã làm mới phiên, không lưu mã),
  // để không xóa nhầm phiên đăng nhập mới (tab khác, hoặc đăng nhập lại cùng tài khoản). Dấu cũ chỉ là "1": xóa mọi phiên như trước.
  const PENDING_KEY = "hh86.logoutPending";
  function hashText(str) {          // băm 53 bit (không dùng cho bảo mật, chỉ để nhận ra đúng phiên)
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function storedSessionId() {
    try {
      const k = storedSessionKeys().find(x => /-auth-token$/.test(x)); if (!k) return null;
      const v = JSON.parse(localStorage.getItem(k) || "null"); if (!v) return null;
      // Codex ab63667 mục 5: nhận diện phiên bằng session_id trong mã truy cập (không đổi khi phiên tự làm mới);
      // mã truy cập không có session_id thì dùng refresh token như trước.
      try {
        const b64 = String(v.access_token || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const sid = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4))).session_id;
        if (sid) return "sid:" + hashText(String(sid));
      } catch (_) {}
      // Codex b9c7341 mục 6: tiền tố rõ ràng cho hai loại (mã băm refresh token có thể bắt đầu bằng chữ "s").
      return v.refresh_token ? "refresh:" + hashText(String(v.refresh_token)) : null;
    } catch (_) { return null; }
  }
  // Codex 19f9b16 mục 1: bản app trước ghi mã phiên dạng cũ ("s" + băm session_id; băm refresh token trần). Hai mã là CÙNG một phiên
  // nếu bằng nhau hoặc một mã dạng mới tương ứng với mã dạng cũ kia.
  const oldForms = x => (typeof x !== "string" ? [] : x.startsWith("sid:") ? ["s" + x.slice(4)] : x.startsWith("refresh:") ? [x.slice(8)] : []);
  const sameSid = (a, b) => !!a && !!b && (a === b || oldForms(a).includes(b) || oldForms(b).includes(a));
  // Xóa phiên trong trình duyệt nếu đó đúng là phiên sid (sid null: xóa mọi phiên). Trả về true khi phiên đó không còn.
  function purgeSession(sid) {
    if (sid && !sameSid(storedSessionId(), sid)) return true;
    storedSessionKeys().forEach(k => { try { localStorage.removeItem(k); } catch (_) {} });
    return storedSessionKeys().length === 0;
  }
  function readPending() {
    try {
      const v = localStorage.getItem(PENDING_KEY); if (!v) return null;
      if (v === "1") return { sid: null, legacy: true };
      const x = JSON.parse(v); return x && typeof x === "object" ? { sid: x.sid || null, legacy: false } : null;
    } catch (_) { return null; }
  }
  function clearPending(sid) {
    try { const p = readPending(); if (!p || sid === undefined || p.sid === sid || sameSid(p.sid, sid)) localStorage.removeItem(PENDING_KEY); } catch (_) {}
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
  function showLocked() {
    wipe();
    showLogin("error.logoutStuck");
    $("login-submit").disabled = true;
  }
  // Codex cb1b061 mục 3 (16/12/2026): tab khác đăng xuất (ghi dấu chờ đăng xuất của CHÍNH phiên này) thì tab này khóa ngay:
  // bỏ mọi phản hồi đang chờ (đổi lượt), xóa số liệu trên màn hình, ngừng tự làm mới phiên, rồi tải lại trang về màn đăng nhập.
  let mySid = null;
  function lockElsewhere() {
    wipe();
    try { sb && sb.auth.stopAutoRefresh(); } catch (_) {}
    restart("error.loggedOutElsewhere");
  }
  const inSession = () => entered || $("app-shell").hidden === false || $("screen-login").hidden;   // đang (hoặc sắp) ở trong app
  // Codex dcef83a mục 2: đọc giá trị của CHÍNH sự kiện (e.newValue), không đọc lại vùng lưu: tab bị tạm ngừng xử lý sự kiện muộn,
  // lúc đó tab khác có thể đã gỡ dấu rồi.
  function onPendingChange(e) {
    if (e.key !== PENDING_KEY || !e.newValue || !inSession()) return;
    let p = null;
    if (e.newValue === "1") p = { sid: null, legacy: true };
    else { try { const x = JSON.parse(e.newValue); p = x && typeof x === "object" ? { sid: x.sid || null, legacy: false } : null; } catch (_) {} }
    if (!p) return;
    if (!p.legacy && p.sid && !sameSid(p.sid, mySid) && !sameSid(p.sid, storedSessionId())) return;   // dấu của phiên khác: không đụng
    lockElsewhere();
  }
  // Codex dcef83a mục 2: tab trở lại hoạt động (hiện lại, được bấm vào) thì kiểm lại phiên: phiên đã bị xóa, đã đổi,
  // hoặc đang có dấu đăng xuất của chính phiên này thì khóa ngay. Mã phiên không có session_id (đổi khi tự làm mới) thì chỉ xét phiên mất.
  function recheckSession() {
    if (!entered || !mySid) return;
    const cur = storedSessionId(), p = readPending();
    const isSid = x => typeof x === "string" && x.startsWith("sid:");
    const gone = !cur, changed = cur && cur !== mySid && isSid(cur) && isSid(mySid);
    const flagged = p && (p.legacy || sameSid(p.sid, mySid));
    if (gone || changed || flagged) lockElsewhere();
  }
  // Codex 27d793e..70a3fe3 lỗi 9 (19/12/2026) và 70a3fe3..ae40cd8 lỗi 2, 3, 9 (20/12/2026): tab trở lại hoạt động thì đọc lại vai trò
  // và trạng thái tài khoản từ máy chủ. Khác lúc vào app (vai trò đổi, hoặc tài khoản bị khóa / không còn): đăng xuất trên máy này,
  // bỏ toàn bộ dữ liệu trong bộ nhớ và nội dung trên trang, rồi TẢI LẠI TRANG về màn đăng nhập. Không dọn từng phần: không còn
  // đường nào giữ lại số liệu, thông báo, ô đang nhập hay lần đối chiếu của phiên cũ. Mất mạng thì bỏ qua, lần sau kiểm lại.
  let roleCheck = null;
  function recheckRole() {
    if (!entered || !me || roleCheck) return;
    const ep = epoch, id = me.id, role = me.role;
    roleCheck = (async () => {
      let prof;
      try { prof = await must(sb.from("profiles").select("id, full_name, role, is_active").eq("id", id).maybeSingle()); }
      catch (_) { return; }
      if (ep !== epoch || !entered || !me || me.id !== id) return;
      if (!prof || !prof.is_active) return forceRelogin("login.noAccess");
      if (prof.role !== role) return forceRelogin("role.changed");
    })().finally(() => { roleCheck = null; });
  }
  async function forceRelogin(msgKey) {
    wipe();
    try { sb.auth.stopAutoRefresh(); } catch (_) {}
    try { await withTimeout(sb.auth.signOut({ scope: "local" }), 3000); } catch (_) { /* bỏ qua: xóa phiên trong trình duyệt ngay dưới */ }
    if (!purgeSession(null)) return showLocked();
    restart(msgKey);
  }
  async function logout() {
    wipe();
    const sid = storedSessionId();
    try { localStorage.setItem(PENDING_KEY, JSON.stringify({ sid })); } catch (_) {}
    try { sb.auth.stopAutoRefresh(); } catch (_) {}
    try {
      const { error } = await withTimeout(sb.auth.signOut(), 5000);
      if (error) await withTimeout(sb.auth.signOut({ scope: "local" }), 3000);
    } catch (_) {
      try { await withTimeout(sb.auth.signOut({ scope: "local" }), 3000); } catch (_) {}
    }
    if (sid && !purgeSession(sid)) return showLocked();
    clearPending(sid);
    restart(null);
  }

  // ---------- nạp dữ liệu ----------
  // Phương án chủ duyệt (17/12/2026, sau Codex soát 3f471f7): app KHÔNG phân trang. Mỗi bảng (và mỗi hàm trả danh sách) tải đúng
  // một lần, kèm số đếm thật từ máy chủ. Max rows của Supabase đặt 50.000 (Project Settings → Data API), cả bản thử và bản chính.
  // Chốt an toàn giữ nguyên: máy chủ cắt bớt (số dòng nhận về khác số đếm) hoặc không trả số đếm thì dừng, báo
  // "Dữ liệu tải về chưa đủ", không tính lãi, không hiện số nào (thà chặn nhầm còn hơn tính sai tiền).
  // Bảng nào vượt 70% giới hạn thì chuyển sang cách máy chủ tính tổng hợp (docs/plan.md).
  class Incomplete extends Error { constructor(what) { super("HH86_DATA_INCOMPLETE " + what); } }
  async function all(q, label) {
    const e = epoch;
    const { data, error, count } = await q;
    if (e !== epoch) throw new StaleSession("stale");
    if (error) throw error;
    if (typeof count !== "number") throw new Incomplete(label + " (không có số đếm)");
    const rows = data || [];
    if (rows.length !== count) throw new Incomplete(`${label} (${rows.length}/${count})`);
    return rows;
  }
  // Bảng: tên, cột, thứ tự (máy chủ xếp), lọc thêm.
  const tbl = (name, cols, opt) => {
    opt = opt || {};
    let q = sb.from(name).select(cols, { count: "exact" });
    if (opt.where) q = opt.where(q);
    (opt.order || []).forEach(o => { q = Array.isArray(o) ? q.order(o[0], o[1]) : q.order(o); });
    return all(q, name);
  };
  // Hàm trả danh sách: không sắp xếp, không lọc, không phân trang (có hàm trả json không có cột, ví dụ hh86_lan_chot_thang).
  const rpcAll = (fn, x) => all(sb.rpc(fn, x || {}, { count: "exact" }), fn);
  async function loadData() {
    const today = L.todayLocal();
    const [settings, groups, products, groupPrices, customers, promises, orders, lines, balances, profiles] = await Promise.all([
      must(sb.from("settings").select("default_surcharge_bp, long_ago_factor_pct, hide_days, revenue_alert_bp, today_limit, return_days, shop_name, shop_address, shop_phone, shop_tax_code, bank_bin, bank_account_no, bank_account_name").eq("id", 1).single()),
      tbl("customer_groups", "code, name, default_cycle_days, default_pay_days, is_active", { order: ["name"] }),
      tbl("products", "sku, name, slip_name, base_unit, is_active"),
      tbl("group_prices", "id, group_code, sku, price, effective_from"),
      tbl("customers", "*"),   // cả dòng: máy chủ chưa có cột màu (lead_color) thì app vẫn tải được, chỉ ẩn phần tích màu
      tbl("promises", "id, customer_id, kind, sku, promised_price, promised_on, status, created_at", { where: q => q.eq("kind", "price").eq("status", "open") }),
      tbl("orders", "id, order_no, customer_id, status, delivery_on, delivery_place, delivered_at, delivered_by, shipping_payer, shipping_cost, surcharge_bp, goods_total, surcharge_total, grand_total, discount_total, cancel_requested_at, cancel_requested_by, cancel_reason, cancel_reason_code, cancel_kind, cancelled_at, cancelled_by, proposed_surcharge_bp, profit_approved_at, profit_approved_by, created_by, created_at, ordered_on, delivery_date_reason"),
      tbl("order_lines", "id, order_id, sku, unit, qty_ordered, unit_price, line_amount, removed_at, price_source, created_at", { order: ["created_at"] }),
      tbl("receivable_balances", "id, order_id, customer_id, source_kind, arisen_on, due_on, goods_due, surcharge_due, total_outstanding, goods_paid, surcharge_paid, voided_at"),
      tbl("profiles", "id, full_name"),
    ]);
    const [payments, allocations, credits, contacts, adjustments, depositUses, depositsHeld, balanceChecks, cashChecks, releases, reversals, refunds, shippings, feeLinks, returned, damageLinks, voidedRecs] = await Promise.all([
      tbl("payments", "id, customer_id, order_id, paid_on, amount, method, status, is_deposit, created_at, created_by"),
      tbl("payment_allocations", "id, payment_id, receivable_id, goods_part, surcharge_part, release_id"),
      tbl("customer_credits", "customer_id, credit, refund_pending"),
      tbl("contacts", CONTACT_COLS, { order: [["contacted_at", { ascending: false }]] }),
      tbl("order_adjustments", "id, order_line_id, kind, sku, unit_price, qty_change, goods_change, surcharge_change, reason, reason_code, status, nguon, created_at, created_by, approved_by, approved_at",
        { order: [["approved_at", { nullsFirst: false }], "created_at"] }),
      tbl("deposit_uses", "id, customer_id, payment_id, order_id, amount, status, created_at, created_by, decided_by"),
      tbl("deposits_held", "payment_id, customer_id, order_id, paid_on, amount, used, pending, held, refunded, refund_pending"),
      tbl("balance_checks", "id, customer_id, balance_app, result, note, created_at, created_by", { order: [["created_at", { ascending: false }]] }),
      tbl("cash_checks", "id, week_start, pay_transfer_app, pay_cash_app, deposit_transfer_app, deposit_cash_app, refund_transfer_app, refund_cash_app, ship_transfer_app, ship_cash_app, supplier_transfer_app, supplier_cash_app, transfer_actual, cash_actual, note, created_at, created_by", { order: [["created_at", { ascending: false }]] }),
      tbl("credit_releases", "id, customer_id, receivable_id, order_id, payment_id, goods_part, surcharge_part, to_deposit, source, reason, created_at, created_by"),
      tbl("delivery_reversals", "id, order_id, customer_id, kind, reason, reason_code, cancel_kind, status, decision_note, month_closed, old_delivered_at, old_delivery_on, old_amount, old_shipping_cost, old_shipping_payer, created_at, created_by, decided_at, decided_by"),
      tbl("refunds", "id, customer_id, kind, payment_id, amount, method, reason, note, status, decision_note, refunded_on, decided_at, decided_by, created_at, created_by"),
      // Bước 3a (07/12/2026): Cước gửi/hoàn (chủ, kế toán xem hết; bán hàng xem khách mình; marketing không xem) và khoản nợ phí gắn dòng cước.
      tbl("return_shippings", "id, order_id, customer_id, adjustment_id, reversal_id, payer_case, amount, method, recorded_on, note, voided_at, voided_by, void_reason, created_at, created_by"),
      tbl("receivables", "id, shipping_id", { where: q => q.eq("source_kind", "fee") }),
      // Bước 3b (11/12/2026): Hàng hoàn về (không có cột giá vốn: chỉ chủ, kế toán đọc qua hàm riêng) và khoản nợ hàng hỏng khách chịu.
      tbl("returned_goods", "id, order_id, customer_id, order_line_id, adjustment_id, reversal_id, sku, unit, qty, condition, payer, charge_adjustment_id, recorded_on, note, voided_at, voided_by, void_reason, created_at, created_by"),
      tbl("receivables", "id, returned_goods_id", { where: q => q.eq("source_kind", "damage") }),
      // Khoản nợ đã bỏ của lần Hủy việc giao: chỉ để tách phụ thu khỏi số tiền cũ trong báo cáo "Đơn hủy và hoàn".
      tbl("receivables", "id, voided_reversal_id, surcharge_amount", { where: q => q.not("voided_reversal_id", "is", null) }),
    ]);
    // Giá vốn, giá vốn dòng đơn, chi phí phát sinh, chi phí tháng: chủ và kế toán (kế toán chỉ xem, từ 14/12/2026). Máy chủ cũng chặn người khác.
    const owner = !!me && me.role === "owner";
    const costRole = !!me && (me.role === "owner" || me.role === "accountant");
    // Kế toán: máy chủ bỏ sẵn các dòng chi phí nhóm Lương; lần chốt tháng đọc qua hàm đã che Lương (không có tổng Lương, lãi ròng thật).
    const [productCosts, lineCosts, expenses, expCats, monthlyExp, closes] = costRole ? await Promise.all([
      tbl("product_costs", "id, sku, cost, effective_from"),
      tbl("order_line_costs", "id, order_line_id, sku, unit_cost, source, kind, note, created_at, created_by, adjustment_id"),
      tbl("order_expenses", "id, order_id, kind, amount, note, created_at"),
      tbl("expense_categories", "id, name, is_salary, note_required, sort_order, is_active", { order: ["sort_order"] }),
      tbl("monthly_expenses", "id, month, category_id, amount, note, created_at, created_by"),
      owner ? tbl("month_closes", "id, month, action, reason, orders_count, revenue, cost, gross, order_expenses, profit_after, general_expenses, salary_total, net, missing_cost_lines, unapproved_orders, created_at, created_by") : rpcAll("hh86_lan_chot_thang"),
    ]) : [[], [], [], [], [], []];
    // Giá vốn hàng hoàn về (chụp lúc ghi) và mốc nhãn "Chưa ghi hàng về": chỉ chủ và kế toán.
    const [rgCostRows, rgSince] = costRole ? await Promise.all([rpcAll("hh86_gia_von_hang_hoan"), must(sb.rpc("hh86_hang_hoan_tu"))]) : [[], null];
    const rgCosts = Object.fromEntries((rgCostRows || []).map(r => [r.id, r.unit_cost]));
    // Soát chéo mục 16: lãi tối thiểu mỗi kg, ngưỡng hoàn tiền, mốc doanh thu năm chỉ chủ và kế toán đọc (qua hàm riêng).
    // Bán hàng không có ba số này; cảnh báo lãi thấp chỉ hiện cạnh giá vốn, mà bán hàng không thấy giá vốn.
    const secret = costRole ? await must(sb.rpc("hh86_cai_dat_rieng")) : null;
    Object.assign(settings, { min_margin_per_kg: null, refund_approval_threshold: null, revenue_threshold: null }, secret || {});
    const N = L.buildModel({ settings, groups, products, groupPrices, customers, promises, orders, lines, balances, profiles, payments, allocations, credits, adjustments, releases, reversals, refunds,
      productCosts, lineCosts, expenses, shippings, feeLinks, returned, damageLinks, voidedRecs, rgCosts }, today);
    // Liên hệ khác (link Facebook), ghi chú của khách: chỉ để hiện và sửa, không dùng để tính (24/12/2026).
    const info = Object.fromEntries(customers.map(x => [x.id, x]));
    N.customers.forEach(c => { c.other = info[c.id].other_contact || ""; c.note = info[c.id].note || ""; c.color = c.sortColor = info[c.id].lead_color || ""; c.nick = info[c.id].nickname || ""; });
    N.hasColor = customers.some(x => x.lead_color !== undefined);
    N.hasNick = customers.some(x => x.nickname !== undefined);
    N.shippings = shippings;
    N.longAgoPct = settings.long_ago_factor_pct;
    N.hideDays = settings.hide_days;
    N.returnDays = settings.return_days || L.RETURN_DAYS;
    N.rgSince = rgSince || null;
    N.contacts = contacts;
    N.balances = balances;
    // Phần 3: khoản thu thô (cho mục Chờ duyệt), lần trừ cọc, cọc đang giữ.
    N.payments = payments;
    N.depositUses = depositUses;
    N.depositsHeld = depositsHeld.map(x => ({ paymentId: x.payment_id, customerId: x.customer_id, orderId: x.order_id, paidOn: x.paid_on,
      amount: Number(x.amount), used: Number(x.used), pending: Number(x.pending), held: Math.max(0, Number(x.held)),
      refunded: Number(x.refunded) || 0, refundPending: Number(x.refund_pending) || 0 }));
    // Hoàn tiền cho khách (07/12/2026): danh sách lần hoàn, ngưỡng kế toán tự làm (trống = mọi lần chờ chủ duyệt).
    N.refunds = refunds;
    N.refundLimit = settings.refund_approval_threshold === null || settings.refund_approval_threshold === undefined ? null : Number(settings.refund_approval_threshold);
    N.names = Object.fromEntries(profiles.map(p => [p.id, p.full_name]));
    // Phần 4: đối chiếu, cài đặt.
    N.balanceChecks = balanceChecks;
    N.lastCheck = L.latestBalanceChecks(balanceChecks);
    N.cashChecks = cashChecks;
    N.todayLimit = settings.today_limit || 10;
    // Codex soát a378963 mục 7: app để mở qua nửa đêm thì "hôm nay" phải là ngày hiện tại, không phải ngày tải trang (ngày giao của đơn mới, ngày
    // mặc định và ngày tối đa của mọi ô đều đọc D.today).
    Object.defineProperty(N, "today", { get: () => L.todayLocal(), enumerable: true });
    N.raw = { settings, groups, products, groupPrices, costs: productCosts };
    N.expCats = expCats;
    N.monthlyExp = monthlyExp;
    N.closes = closes;
    // Không gán D ở đây: chỗ gọi quyết định (chỉ lần tải mới nhất được cập nhật dữ liệu, Codex 3f471f7 mục 2).
    return N;
  }

  async function enterApp() {
    mySid = storedSessionId();
    $("boot").hidden = false;
    $("screen-login").hidden = true;
    try {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { showLogin(null); return; }
      const prof = await must(sb.from("profiles").select("id, full_name, role, is_active").eq("id", user.id).maybeSingle());
      if (!prof || !prof.is_active) { await sb.auth.signOut(); showLogin("login.noAccess"); return; }
      me = prof;
      pendLoad();   // sổ lần ghi chưa rõ của người dùng này (lưu trên máy, theo từng người dùng)
      entered = true;
      D = await loadData();
    } catch (err) {
      $("boot").hidden = true;
      $("load-error").textContent = reason(err);
      $("load-error").hidden = false;
      return;
    }
    $("boot").hidden = true;
    $("load-error").hidden = true;
    $("tab-kho").hidden = !canStock();   // mục Kho ở thanh chính (chủ chọn 24/12/2026): vai không xem kho vẫn bốn mục như cũ
    $("who").textContent = me.full_name === t("role." + me.role) ? me.full_name : me.full_name + " · " + t("role." + me.role);
    $("app-shell").hidden = false;
    renderFilters();
    renderCustomers();
    newOrder(null);
    todayState.shown = todayLimit();
    show("today");
    care.load();
  }

  // ---------- điều hướng ----------
  function show(screen) {
    // Codex 27d793e..70a3fe3 lỗi 7: rời màn chi phí tháng xử lý như bấm Đóng: bỏ lần thêm đang dở (kể cả chưa rõ), xóa nội dung ô thêm,
    // lần mở sau cấp mã lần ghi mới.
    if (state.screen === "monthly" && screen !== "monthly") mxLeave();
    if (state.screen === "recon") rcClear();
    if (state.screen === "settings") stClear();
    if (state.screen === "customers" && screen !== "customers") { clearPlace(custState); $("customer-notice").hidden = true; }
    // Rời màn Nợ đầu kỳ như bấm Đóng: bỏ lần thêm chưa rõ (nếu có), lần mở sau là lần ghi mới.
    if (state.screen === "opening" && screen !== "opening") odLeave();
    // Máy tính: thanh mục bên trái bấm được cả khi hồ sơ khách đang mở, nên chuyển mục thì đóng hồ sơ (điện thoại: hồ sơ che thanh mục).
    if (isWide()) $("sheet").hidden = true;
    if (state.screen !== screen) care.leave();
    state.screen = screen;
    $("screen-today").hidden = screen !== "today";
    $("screen-customers").hidden = screen !== "customers";
    $("screen-order").hidden = screen !== "order";
    $("screen-report").hidden = screen !== "report";
    $("screen-recon").hidden = screen !== "recon";
    $("screen-settings").hidden = screen !== "settings";
    $("screen-monthly").hidden = screen !== "monthly";
    $("screen-history").hidden = screen !== "history";
    $("screen-opening").hidden = screen !== "opening";
    $("screen-ncc").hidden = screen !== "ncc";
    $("screen-kho").hidden = screen !== "kho";
    const tab = screen === "recon" || screen === "settings" || screen === "monthly" || screen === "history" || screen === "opening" || screen === "ncc" ? "report" : screen;
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.screen === tab));
    if (screen === "today") renderToday();
    if (screen === "customers") { settleColors(); renderCustomers(); }
    if (["today", "customers", "report", "recon"].includes(screen)) odCheckWait(null, true);
    if (screen === "recon") openRecon();
    if (screen === "settings") { st.shopDraft = null; renderSettings(); }
    if (screen === "monthly") openMonthly();
    if (screen === "history") openHistory();
    if (screen === "opening") openOpening();
    if (screen === "ncc") openNcc();
    if (screen === "kho") kho.open();
    if (screen === "order") renderOrder();
    if (screen === "report") renderReport();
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

  // Màn Khách hàng có hai danh sách (chủ yêu cầu 24/12/2026): "Đã mua" và "Tiềm năng" (để gọi chăm sóc, bán hàng). Xếp theo dữ liệu, không theo
  // customers.status: có đơn chưa hủy là Đã mua; chưa có đơn mà có nợ, nợ đầu kỳ, trả trước, cọc hay khoản thu cũng là Đã mua, để không giấu tiền.
  function isLead(c) {
    return !(c.orders.some(o => o.status !== "cancelled") || c.debt > 0 || c.credit > 0 || c.refundPending > 0 || c.payments.some(p => p.status !== "rejected")
      || depositsOf(c.id).length > 0 || (D.balances || []).some(b => b.customer_id === c.id && b.source_kind === "opening" && !b.voided_at));
  }
  // Hồ sơ khách tiềm năng ẩn phần công nợ cho gọn (25/12/2026) CHỈ KHI chắc chắn chưa có gì: không đơn nào (kể cả đã hủy), không khoản nợ nào (kể cả đã trả
  // hết, đã bỏ), không khoản thu nào (kể cả bị từ chối), chưa từng đối chiếu số dư, không lần ghi tiền nào còn chưa rõ, và số đang hiện là số đã đọc xong.
  const nothingOwed = c => isLead(c) && c.debt === 0 && c.credit === 0 && !c.orders.length && !c.payments.length && !(D.balances || []).some(b => b.customer_id === c.id)
    && !(D.lastCheck || {})[c.id] && !balDraft.has(c.id) && !odWaiting(c.id) && !Object.keys(pend).length && !staleData && loadedSeq === reloadSeq;
  // Nhãn "Tiềm năng" theo đúng danh sách khách đang nằm.
  const badgesOf = (c, st, lead) => (lead ? ["prospect"] : []).concat(st.badges.filter(b => b !== "prospect"));
  const custState = { tab: "bought", color: "", notice: "", by: null };   // notice, by: như todayState (clearPlace)
  function renderCustomers() {
    const all = D.customers.filter(c => (state.group === "all" || c.group === state.group) && matches(c, state.search));
    const leads = all.filter(isLead), bought = all.filter(c => !leads.includes(c)), finding = !!state.search.trim();
    // Đang tìm thì hiện cả hai danh sách, mỗi bên một tiêu đề; không tìm thì hiện danh sách đang chọn.
    const cf = D.hasColor && !finding ? custState.color : "", shown = cf ? leads.filter(c => (c.sortColor || "none") === cf) : leads;
    const parts = [["bought", bought, boughtHtml], ["lead", shown, leadHtml]].filter(x => finding ? x[1].length : x[0] === custState.tab), n = parts.reduce((s, x) => s + x[1].length, 0);
    $("customer-count").textContent = t("customers.count", { n });
    $("customer-tabs").hidden = finding;
    $("customer-tabs").innerHTML = [["bought", bought], ["lead", leads]].map(([k, xs]) =>
      `<button type="button" data-ctab="${k}" aria-pressed="${k === custState.tab}">${esc(t("customers.tab." + k))} <span class="count">${xs.length}</span></button>`).join("");
    $("lead-colors").hidden = !D.hasColor || finding || custState.tab !== "lead";
    $("lead-colors").innerHTML = LEAD_COLORS.concat("none").map(k => `<button type="button" class="chip${cf === k ? " active" : ""}" data-cf="${k}" aria-pressed="${cf === k}"><i class="dot ${k}"></i>${
      esc(t("color." + k))} <span class="count">${leads.filter(c => (c.color || "none") === k).length}</span></button>`).join("");
    $("customer-notice").hidden = !custState.notice; $("customer-notice").textContent = custState.notice;
    if (!n) { $("customer-list").innerHTML = `<li class="muted">${t("customers.empty")}</li>`; return; }
    $("customer-list").innerHTML = parts.map(([k, xs, html]) => (finding ? `<li class="cu-sect" data-csect="${k}"><b>${esc(t("customers.tab." + k))}</b> <span class="count">${xs.length}</span></li>` : "") + html(xs)).join("");
    markSheet();
  }
  // Tích màu khách tiềm năng (chủ yêu cầu 24/12/2026): xanh lá Khách hot A, vàng Khách hot B, đỏ Khách khó mua, trống là chưa tích. Màu luôn đi kèm chữ.
  // Chủ, bán hàng tích; kế toán chỉ xem. Bấm lại màu đang chọn thì bỏ tích. Chỉ hiện khi máy chủ đã có cột màu (D.hasColor).
  const LEAD_COLORS = ["hot_a", "hot_b", "kho_mua"], colorBusy = new Set();
  // sortColor: màu dùng để xếp và lọc. Vừa tích xong thì dòng khách đứng yên tại chỗ; đổi tab, lọc, tìm hoặc vào lại màn mới xếp lại.
  const settleColors = () => { if (D) D.customers.forEach(c => { c.sortColor = c.color; }); };
  const colorRank = c => ({ hot_a: 0, hot_b: 1, kho_mua: 3 })[c.sortColor] ?? 2;
  function colorChips(c) {
    if (!D.hasColor) return "";
    if (!canEditInfo()) return c.color ? `<span class="lead-colors"><span class="color-chip ${esc(c.color)} on">${esc(t("color.full." + c.color))}</span></span>` : "";
    return `<span class="lead-colors${colorBusy.has(c.id) ? " busy" : ""}" role="group" aria-label="${esc(t("color.group", { name: c.name }))}">${LEAD_COLORS.map(k =>
      `<button type="button" class="color-chip ${k}${c.color === k ? " on" : ""}" data-color="${k}" aria-pressed="${c.color === k}" title="${esc(t("color.full." + k))}">${esc(t("color." + k))}</button>`).join("")}</span>`;
  }
  // Vẽ lại danh sách và hồ sơ, giữ chỗ đang đứng của bàn phím ở đúng nút màu.
  function drawColors() {
    const a = document.activeElement, k = a && a.dataset ? a.dataset.color : "", li = k && a.closest("li[data-id]");
    renderCustomers(); if (!$("sheet").hidden) refreshSheet();
    if (!k || a.isConnected) return;
    const now = [...document.querySelectorAll(li ? "#customer-list li[data-id]" : "#sheet-body")].find(x => !li || x.dataset.id === li.dataset.id), b = now && now.querySelector(`[data-color="${k}"]`);
    if (b) b.focus({ preventScroll: true });
  }
  // Màu của khách trên máy chủ ngay lúc này: { color } ("" là chưa tích), hoặc null khi không đọc được.
  async function colorNow(id) {
    try {
      const x = await must(sb.from("customers").select("id, lead_color").eq("id", id).single());
      return x && x.id === id && (x.lead_color === null || LEAD_COLORS.includes(x.lead_color)) ? { color: x.lead_color || "" } : null;
    } catch (_) { return null; }
  }
  // Chỉ ghi khi màu trên máy chủ còn đúng là màu đang thấy (Antigravity 910b12d mục 2): tab hay máy khác vừa đổi thì máy chủ không sửa dòng nào (PGRST116),
  // app đọc màu mới, hiện ra và báo. Màu mới đúng là màu vừa chọn thì coi như xong.
  async function tickColor(id, k, from) {
    const c = findCustomer(id);
    if (!c || colorBusy.has(id)) return;
    const ep = epoch, name = c.name, seen = c.color || "", want = seen === k ? null : k, w = Object.assign(sent("mau:" + id, want ? t("late.what.color", { color: t("color." + want) }) : t("late.what.colorOff")), { from });
    colorBusy.add(id); drawColors();
    try {
      const q = sb.from("customers").update({ lead_color: want }).eq("id", id);
      const saved = await mustW((seen ? q.eq("lead_color", seen) : q.is("lead_color", null)).select("id, lead_color").single(), ["id", "lead_color?"]);
      ended(w, "ok");
      const now = findCustomer(id); if (now) now.color = saved.lead_color || "";
      colorBusy.delete(id); drawColors();
    } catch (er) {
      if (er instanceof StaleSession || ep !== epoch) return;
      const none = er && er.code === "PGRST116", x = none ? await colorNow(id) : null;   // PGRST116: không dòng nào khớp, chắc chắn chưa ghi
      if (ep !== epoch) return;
      const now = x && findCustomer(id), done = !!x && x.color === (want || "");
      if (now) { now.color = x.color; readIn(); }
      if (!unsure(er)) { colorBusy.delete(id); drawColors(); }
      ended(w, done ? "ok" : writeStatusOf(er));
      if (done) return;
      const msg = unsure(er) ? t("write.unknown") : none && !x ? t("color.movedUnread", { name }) : x && x.color !== seen ? t("color.moved", { name, color: t("color." + (x.color || "none")) })
        : t("color.failed", { name, reason: reason(er) });
      if (from === "customers") tellToday(id, (unsure(er) ? t("late.who", { name }) + " " : "") + msg, { w, late: msg }); else tell(id, msg, { name, w });
      // Chưa rõ: màu đang hiện có thể sai, nên khóa nút màu của khách này tới khi đọc lại xong (đọc lại không được thì cũng mở).
      if (unsure(er)) { try { await softReload(er); } finally { if (ep === epoch) { colorBusy.delete(id); drawColors(); } } }
    }
  }
  // Link Facebook của khách (chủ yêu cầu 24/12/2026): chỉ thành nút khi là địa chỉ https của facebook.com, fb.com, m.me (kể cả tên miền con).
  // Chữ khác hiện nguyên dạng chữ, không bấm được. Mở tab mới, không gửi kèm địa chỉ trang đang xem.
  function fbUrl(s) {
    const x = String(s || "").trim();
    if (!/^https:\/\//i.test(x) || /[\s\\]/.test(x)) return "";
    try {
      const u = new URL(x);
      return u.protocol === "https:" && !u.username && !u.password && !u.port && /(^|\.)(facebook\.com|fb\.com|m\.me)$/.test(u.hostname) ? u.href : "";
    } catch (_) { return ""; }
  }
  // Dán thiếu "https://" (facebook.com/…, http://…) thì thêm giúp; không ra link Facebook thì giữ nguyên chữ đã gõ.
  function fbFix(s) {
    const x = String(s || "").trim(), y = "https://" + x.replace(/^http:\/\//i, "");
    return !fbUrl(x) && fbUrl(y) ? y : x;
  }
  const fbLink = (url, name) => `<a class="fb-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="${esc(t("fb.aria", { name }))}">${t("fb.open")}</a>`;
  const fbBtn = c => { const u = fbUrl(c.other); return u ? fbLink(u, c.name) : ""; };
  const noteHtml = c => c.note.split(/(\s+)/).map(w => { const m = /^(.*?)([.,;:!?)]*)$/.exec(w), u = m && fbUrl(m[1]); return u ? fbLink(u, c.name) + esc(m[2]) : esc(w); }).join("");
  const oneLine = s => String(s || "").replace(/\s+/g, " ").trim();
  // Trong hồ sơ: khu vực, liên hệ khác (khi không phải link Facebook), ghi chú đủ chữ, nút sửa. Máy chủ chỉ cho chủ và bán hàng sửa các ô này.
  const canEditInfo = () => !!me && (me.role === "owner" || me.role === "sales");
  function infoBlock(c) {
    const plain = c.other && !fbUrl(c.other) ? c.other : "", any = c.area || c.other || c.note;
    if (!any && !canEditInfo()) return "";
    return `<div class="cinfo">${c.area ? `<div class="small"><span class="muted">${t("cinfo.area")}:</span> ${esc(c.area)}</div>` : ""}${
      plain ? `<div class="small"><span class="muted">${t("cinfo.otherLabel")}:</span> ${esc(plain)}</div>` : ""}${
      c.note ? `<div class="small"><span class="muted">${t("cinfo.note")}:</span><div class="cinfo-note">${noteHtml(c)}</div></div>` : ""}${
      canEditInfo() ? `<button type="button" class="link" data-cinfo>${t(any ? "cinfo.edit" : "cinfo.add")}</button>` : ""}</div>`;
  }
  const INFO = [["name", "cinfo-ten", "name", "cinfo.ten"], ["other_contact", "cinfo-other", "other", "cinfo.other"], ["area", "cinfo-area", "area", "cinfo.area"], ["note", "cinfo-note", "note", "cinfo.note"]];
  const infoState = { base: {}, shown: {}, dup: "", dupAt: 0 };   // base: giá trị máy chủ lúc mở ô (để biết nơi khác vừa sửa); shown: chữ trong ô lúc mở (để chỉ gửi ô đã đổi); dup: tên trùng đã nhắc, dupAt: nhắc lúc nào
  const infoHint = () => { const v = $("cinfo-other").value.trim(); $("cinfo-hint").hidden = !v || !!fbUrl(fbFix(v)); };
  // Tên khách (chủ yêu cầu 25/12/2026): bắt buộc có chữ. Trùng tên khách khác (không kể dấu, chữ hoa, dấu cách thừa) thì nhắc rõ khách nào, bấm lần nữa mới lưu.
  const nameKey = s => L.normalize(oneLine(s));
  const infoSaveText = () => $("cinfo-dup").hidden ? t("contact.save") : t("cinfo.dupSave");
  function infoName() {
    $("cinfo-ten-error").hidden = !!oneLine($("cinfo-ten").value);
    infoState.dup = ""; $("cinfo-dup").hidden = true;
    if (!$("cinfo-save").disabled) $("cinfo-save").textContent = t("contact.save");
  }
  // Trả true nếu phải dừng lại để hỏi. Cú bấm thứ hai của một lần bấm đúp không phải là xác nhận.
  function infoDupAsk(id, name) {
    const key = nameKey(name), same = D.customers.filter(c => c.id !== id && nameKey(c.name) === key);
    if (!same.length || (infoState.dup === key && Date.now() - infoState.dupAt >= 600)) { $("cinfo-dup").hidden = true; return false; }
    if (infoState.dup === key) return true;
    infoState.dup = key; infoState.dupAt = Date.now();
    $("cinfo-dup").innerHTML = `<b>${t("cinfo.dupTitle")}</b>${same.map(c => `<div>${esc(c.name)} · ${esc(c.code)}</div>`).join("")}<p class="small">${t("cinfo.dupHint")}</p>`;
    $("cinfo-dup").hidden = false; $("cinfo-save").textContent = infoSaveText(); $("cinfo-dup").scrollIntoView({ block: "nearest" });
    return true;
  }
  // Tên khách vừa đổi: mọi chỗ đang hiện tên khách đó đổi theo ngay, kể cả khi kết quả về muộn lúc đã sang màn hay ô khác.
  function nameShown(id) {
    const c = findCustomer(id); if (!c) return;
    lateList.forEach(x => { if (x.cid === id) x.name = c.name; }); renderLate();
    ["pay", "duse", "refund", "csched", "cresp", "cinfo"].forEach(k => { if (!$(k).hidden && $(k).dataset.id === id) $(k + "-name").textContent = c.name; });
    document.querySelectorAll(`[data-ten="${CSS.escape(id)}"]`).forEach(el => { el.textContent = c.name; });
    if (!$("slip").hidden && slipState && slipState.c.id === id) {
      const x = slipState, n = $("slip-body").querySelector("[data-slip-notice]"); x.c.name = c.name;
      renderSlip(x.c, x.o, x.mode, { from: x.from, notice: n ? n.textContent : "" }, x.server);
    }
    refreshSheet();
    keepFocus(() => {
      const s = state.screen;
      if (s === "today") renderToday(); else if (s === "report") renderReport(); else if (s === "recon") renderReconBalance();
      else if (s === "order") renderOrder(true); else if (s === "opening") renderOpening(); else if (s === "history") renderHistory(); else if (s === "settings") care.drawSettings();
    });
  }
  function openInfo(id) {
    const c = findCustomer(id);
    $("cinfo").dataset.id = id; $("cinfo").dataset.no = String(++boxSeq);
    $("cinfo-name").textContent = c.name;
    boxLock("cinfo", false);
    INFO.forEach(([col, el, k]) => { $(el).value = c[k] || ""; infoState.base[col] = c[k] || ""; infoState.shown[col] = $(el).value; });
    infoHint();
    $("cinfo-error").hidden = true; $("cinfo-save").disabled = false; infoName();
    $("cinfo").hidden = false;
  }
  // Máy chủ trả về phải có đủ mã khách, tên (có chữ) và ba ô kia (chữ hoặc trống). Thiếu thì không được coi là khách trống thông tin.
  const infoWhole = x => !!x && typeof x === "object" && !!x.id && INFO.every(([col]) => col === "name" ? typeof x.name === "string" && !!x.name.trim() : x[col] === null || typeof x[col] === "string");
  // Khách -> số thứ tự lần lưu thông tin mới nhất đã ghi được hoặc chưa rõ. Lần cũ hơn về muộn thì KHÔNG chép kết quả của nó lên màn (đè mất nội dung mới),
  // mà đọc lại từ máy chủ. Lần sau chỉ mới hỏng hẳn, hay còn đang chờ, thì kết quả lần cũ vẫn là mới nhất.
  const infoLast = new Map();
  const infoNewest = (id, w) => { const x = (infoLast.get(id) || 0) <= w.no; if (x) infoLast.set(id, w.no); return x; };
  async function submitInfo(e) {
    e.preventDefault();
    const id = $("cinfo").dataset.id, no = $("cinfo").dataset.no, name = nameOf(id), still = () => boxStill("cinfo", no);
    const chg = INFO.filter(([col, el]) => $(el).value !== infoState.shown[col]);
    if ($("cinfo-save").disabled) return;   // lần lưu trước chưa có kết quả
    if (!oneLine($("cinfo-ten").value)) { infoName(); $("cinfo-ten").focus(); return; }
    if (!chg.length) { $("cinfo").hidden = true; return; }
    const row = Object.fromEntries(chg.map(([col, el]) => [col, (col === "other_contact" ? fbFix($(el).value) : col === "name" ? oneLine($(el).value) : $(el).value.trim()) || null]));
    const unlock = msg => { boxLock("cinfo", false); $("cinfo-error").textContent = msg; $("cinfo-error").hidden = false; $("cinfo-save").disabled = false; $("cinfo-save").textContent = infoSaveText(); };
    if (row.name && infoDupAsk(id, row.name)) return;
    $("cinfo-error").hidden = true; $("cinfo-save").disabled = true; $("cinfo-save").textContent = t("contact.saving"); boxLock("cinfo", true);
    const w = sent("tt:" + id, t("late.what.info"));
    const done = saved => {
      const c = findCustomer(id), newest = infoNewest(id, w), renamed = !!c && newest && (!!row.name || c.name !== saved.name);
      if (c && newest) INFO.forEach(([col, , k]) => { c[k] = saved[col] || ""; });
      if (still()) $("cinfo").hidden = true;
      if (ended(w, "ok")) tell(id, t("cinfo.saved"), { name: newest ? saved.name : name, w });
      renderCustomers();
      if (renamed) nameShown(id);
      if (!newest) reloadAll();
    };
    let cur;
    try {
      cur = await must(sb.from("customers").select("id, name, other_contact, area, note").eq("id", id).single());
      if (!infoWhole(cur)) throw new Error("HH86_NO_RESULT");
    }
    catch (er) {   // mới chỉ đọc, chưa gửi lần ghi nào: chắc chắn chưa lưu
      if (er instanceof StaleSession) return;
      if (!still()) { unsent(w); return; }
      ended(w, "failed"); unlock(t("cinfo.readFailed", { reason: reason(er) }));
      return;
    }
    // Đã bấm Hủy trong lúc còn đọc: chưa gửi gì, coi như bỏ lần sửa này. Phải xét trước mọi nhánh báo kết quả bên dưới.
    if (!still()) { unsent(w); return; }
    if (chg.every(([col]) => (cur[col] || "") === (row[col] || ""))) { readIn(); return done(cur); }   // lần trước chưa rõ, thật ra đã lưu
    const moved = chg.filter(([col]) => (cur[col] || "") !== infoState.base[col]);
    if (moved.length) {
      const msg = moved.map(([col, , , key]) => t("cinfo.moved", { field: t(key), now: cur[col] || t("cinfo.empty") })).join(" ");
      moved.forEach(([col]) => { infoState.base[col] = cur[col] || ""; });
      ended(w, "failed"); unlock(msg);
      return;
    }
    try {
      // Facebook, khu vực, ghi chú được phép là chuỗi rỗng trên máy chủ (dữ liệu cũ), nên kiểm riêng bằng infoWhole; luật "thiếu trường" chung giữ nguyên.
      const saved = await mustW(sb.from("customers").update(row).eq("id", id).select("id, name, other_contact, area, note").single(), ["id"]);
      if (!infoWhole(saved)) throw Object.assign(new Error("HH86_NO_RESULT"), { hh86Unreadable: true });
      done(saved);
    } catch (er) {
      if (er instanceof StaleSession) return;
      const msg = failText("contact.failed", er);
      ended(w, writeStatusOf(er)); if (unsure(er)) infoNewest(id, w);
      if (still()) unlock(msg); else tellLate(id, msg, name, w);
      if (unsure(er)) await softReload(er);
    }
  }
  // Số để bấm gọi, dùng cho mọi nút Gọi (danh sách khách, Hôm nay, Hồ sơ): giữ dấu + của mã nước; ô ghi hai số (0911… / 0922…) thì gọi số đầu. Không có chữ số nào thì trả "" (không hiện nút Gọi).
  function telOf(phone) {
    const s = String(phone || "").split(/[/,;|\n]|\s[-–]\s/).find(x => L.digits(x)) || "";
    return s && (/^\s*\+/.test(s) ? "+" : "") + L.digits(s);
  }
  const callBtn = c => telOf(c.phone) ? `<a class="btn-call" href="tel:${esc(telOf(c.phone))}" aria-label="${esc(t("customers.callAria", { name: c.name }))}">${t("today.call")}</a>` : "";
  const colHead = (key, cls) => `<span class="${cls || ""}">${t(key)}</span>`;
  // Tiềm năng: chỉ những gì cần để gọi. Đến hẹn gọi trước, rồi theo màu (hot A, hot B, chưa tích, khó mua); cùng màu thì chưa gọi lần nào, rồi hẹn ngày sau, rồi đã gọi lâu nhất; báo không mua, đã ngừng ở cuối.
  function leadHtml(list) {
    const by = {}; (D.contacts || []).forEach(x => (by[x.customer_id] = by[x.customer_id] || []).push(x));
    // So theo thời gian thật (L.tsKey): giờ có hay không có phần lẻ giây, múi giờ khác nhau mà so chữ thì lộn thứ tự.
    const moiTruoc = (a, b) => { const x = L.tsKey(a.contacted_at), y = L.tsKey(b.contacted_at); return x < y ? 1 : x > y ? -1 : 0; };
    const rows = list.map(c => {
      const ci = L.contactInfo((by[c.id] || []).sort(moiTruoc)), cb = ci.callback && ci.callback.date, off = ci.lost || c.status === "stopped";
      return { c, ci, cb, off, due: !!cb && cb <= D.today, rank: off ? 4 : cb && cb <= D.today ? 0 : !ci.count ? 1 : cb ? 2 : 3 };
    }).sort((a, b) => (a.rank === 4) - (b.rank === 4) || (b.rank === 0) - (a.rank === 0) || colorRank(a.c) - colorRank(b.c) || a.rank - b.rank || (a.rank === 3 || a.rank === 4 ? (a.ci.lastDate || "").localeCompare(b.ci.lastDate || "") : (a.cb || "").localeCompare(b.cb || "")) || a.c.name.localeCompare(b.c.name, "vi"));
    const wide = isWide(), can = canWriteGroup("care");
    const head = !wide ? "" : `<li class="cells-head lead">${colHead("order.customer")}${colHead("customers.colGroup", "c-extra")}${colHead("customers.phone")}${colHead("lead.last", "c-extra")}${colHead("lead.callback", "c-extra")}<span></span></li>`;
    return head + rows.map(({ c, ci, cb, off, due }) => {
      const tel = telOf(c.phone) ? `<a href="tel:${esc(telOf(c.phone))}" class="lead-tel">${esc(c.phone)}</a>` : `<span class="muted">${t("today.noPhone")}</span>`;
      const last = ci.last ? fmtDate(ci.lastDate) : t("lead.never"), mark = off ? `<span class="badge longAgo">${t(ci.lost ? "contact.outcome.lost" : "lead.stopped")}</span>` : due ? `<span class="badge dueSoon">${t("lead.due")}</span>` : "";
      const talk = ci.last ? oneLine(ci.last.customer_said || (ci.last.response_code ? t("resp." + ci.last.response_code) : "") || ci.last.next_step) : "", said = talk ? `<span class="lead-note lead-said">${esc(talk)}</span>` : "";   // một dòng tóm lần gần nhất
      const fb = fbBtn(c), note = c.note ? `<span class="lead-note">${esc(oneLine(c.note))}</span>` : "", area = c.area ? " · " + esc(c.area) : "";   // ghi chú một dòng; bấm vào khách để xem hết
      const btns = `${can ? `<button type="button" class="secondary" data-lresp>${t("lead.respond")}</button><button type="button" class="secondary" data-lsched>${t("lead.schedule")}</button>` : ""}<button type="button" class="secondary" data-lorder>${t("lead.order")}</button>`;
      if (wide) return `<li class="card" data-id="${esc(c.id)}" data-lead tabindex="0"><div class="cells lead">
        <span class="nm"><b>${esc(c.name)}</b><small>${esc(c.code)}${area}</small> ${mark}${note}</span><span class="c-extra">${esc(groupOf(c).name)}</span><span>${tel}${fb}</span>
        <span class="c-extra${ci.last ? "" : " muted"}">${last}${said}</span><span class="c-extra">${cb ? fmtDate(cb) : ""}</span><span><span class="lead-act">${btns}</span>${colorChips(c)}</span></div></li>`;
      return `<li class="card" data-id="${esc(c.id)}" data-lead tabindex="0">
        <div class="card-top"><span class="card-name">${esc(c.name)}</span>${mark}</div>
        <div class="card-sub lead-who"><span>${esc(groupOf(c).name)}${area}</span><span class="lead-reach">${tel}${fb}</span></div>
        ${note}
        <div class="card-sub lead-when"><span>${ci.last ? t("lead.last") + ": " + last : last}</span>${cb ? `<span>${t("lead.callback")}: <b>${fmtDate(cb)}</b></span>` : ""}</div>
        ${said}
        ${colorChips(c)}
        <div class="lead-act">${callBtn(c)}${btns}</div></li>`;
    }).join("");
  }
  function boughtHtml(list) {
    const rank = c => { const b = statusOf(c).badges; return b.includes("overdue") ? 0 : b.includes("longAgo") ? 1 : b.includes("dueSoon") ? 2 : 3; };
    list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "vi"));
    // Máy tính: mỗi khách một hàng của bảng nhiều cột (cùng số liệu với thẻ ở điện thoại). Cột c-extra ẩn khi hồ sơ mở bên cạnh.
    const wide = isWide();
    const head = !wide ? "" : `<li class="cells-head">${colHead("order.customer")}${colHead("customers.colGroup", "c-extra")}${colHead("customers.phone", "c-extra")}${colHead("customers.debt", "n")}${colHead("customers.colDue", "n")}${
      colHead("customers.lastBuy", "n c-extra")}${colHead("customers.nextBuy", "n c-extra")}${colHead("customers.colStatus")}</li>`;
    return head + list.map(c => {
      const st = statusOf(c);
      const debt = c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>`
        : c.credit > 0 ? `<span class="small">${t("customers.credit", { amount: money(c.credit) })}</span>` : `<span class="muted small">${t("customers.noDebt")}</span>`;
      const next = st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next);
      if (wide) return `<li class="card" data-id="${esc(c.id)}" tabindex="0"><div class="cells">
        <span class="nm"><b>${esc(c.name)}</b><small>${esc(c.code)} · ${esc(c.owner || t("common.na"))}</small></span>
        <span class="c-extra">${esc(groupOf(c).name)}</span><span class="c-extra">${telOf(c.phone) ? `<a href="tel:${esc(telOf(c.phone))}" class="lead-tel" aria-label="${esc(t("customers.callAria", { name: c.name }))}">${esc(c.phone)}</a>` : esc(c.phone || t("common.na"))}</span>
        <span class="n">${debt}</span><span class="n">${c.debt > 0 ? fmtDate(c.debtDue) : "–"}</span>
        <span class="n c-extra">${fmtDate(c.lastBuy)}</span><span class="n c-extra">${next}</span><span>${badgeHtml(badgesOf(c, st))}</span></div></li>`;
      return `<li class="card" data-id="${esc(c.id)}" tabindex="0">
        <div class="card-top"><span class="card-name">${esc(c.name)}</span>${debt}</div>
        <div class="card-sub">${esc(c.code)} · ${esc(groupOf(c).name)} · ${esc(c.owner || t("common.na"))}</div>
        <div class="card-foot"><div><div class="card-meta">
          <span>${t("customers.lastBuy")}: <b>${fmtDate(c.lastBuy)}</b></span>
          <span>${t("customers.nextBuy")}: <b>${next}</b></span>
        </div>
        ${badgeHtml(badgesOf(c, st))}</div>${callBtn(c)}</div>
      </li>`;
    }).join("");
  }

  // ---------- Hồ sơ khách ----------
  const sheetState = { customerId: null, confirmDeliver: null, notice: "", by: null };
  const delivering = new Set();                                        // khách có lệnh "Đã giao" đang chờ máy chủ
  const sheetBusy = () => delivering.has(sheetState.customerId);       // chỉ khóa nút trên hồ sơ của đúng khách đó
  // Lời báo có nêu số còn nợ, tiền trả trước, cọc còn giữ (vừa thu tiền, vừa trừ cọc) chỉ đúng với số lúc báo. Giữ kèm số đó (noticeBal);
  // hồ sơ vẽ lại mà số đã khác thì bỏ lời báo (Codex 785524d..0ce183f lỗi 3). Lời báo không nêu số dư thì giữ nguyên.
  const balKey = c => [c.debt, c.credit, depositsOf(c.id).reduce((x, d) => x + d.held, 0)].join("|");
  // x (từ tell): { bal: lời báo có nêu số dư, w: lần gửi, late: câu cho thanh báo, name: tên khách }.
  function setNotice(msg, x) {
    const o = x || {};
    clearPlace(sheetState, o.w);
    sheetState.notice = msg || ""; sheetState.noticeBal = o.bal ? balKey(findCustomer(sheetState.customerId)) : null;
    sheetState.by = msg ? { w: o.w, no: ++sentNo, cid: sheetState.customerId, late: o.late || msg, name: o.name } : null;
  }
  function openCustomer(id, notice, x) {
    if (sheetState.customerId !== id) { sheetState.tlShown = sheetState.talkShown = 0; sheetState.profitOpen = null; $("sheet-body").scrollTop = 0; }
    sheetState.customerId = id; sheetState.confirmDeliver = null; setNotice(notice, x);
    renderSheet();
    $("sheet").hidden = false;
    markSheet();
    stockRead();
  }
  // ---------- Kết quả về sau khi chờ máy chủ (Codex 785524d..0ce183f lỗi 1, 22/12/2026) ----------
  // Ở máy tính, trong lúc chờ máy chủ người dùng vẫn sang khách khác hoặc mở ô khác được. Vì vậy kết quả của một lần chờ (thành công
  // hay thất bại) KHÔNG được mở, đổi, đóng hồ sơ hay ô nào: chỉ báo qua tell(). Khách đó đang ở trước mặt thì lời báo nằm trong hồ sơ;
  // không thì nằm trên thanh #late, ghi rõ tên khách, luôn thấy trên mọi màn và mọi ô, tới khi bấm "Đã xem".
  // Sau khi chờ máy chủ thì không gọi openCustomer() thẳng, trừ trong tell().
  const boxOpen = () => !!document.querySelector(".sheet:not(#sheet):not([hidden]), #dup-ask");
  const onProfile = cid => !$("sheet").hidden && sheetState.customerId === cid;
  const inFront = cid => onProfile(cid) && !boxOpen();
  const nameOf = cid => { const c = D && findCustomer(cid); return c ? c.name : t("common.na"); };
  // ---------- Kết quả của từng lần gửi (Codex e80de0e..8083164 lỗi 2; 22/12/2026; thay bộ luật begin/settle/beaten cũ) ----------
  // Phản hồi có thể về ngược thứ tự. KHÔNG so lần nào thắng lần nào: MỖI LẦN GỬI có đúng một lời báo của riêng nó, ghi giờ gửi, xếp theo lúc bắt đầu.
  // 1. Lúc bắt đầu gửi: w = sent(việc, tên việc, mã lần ghi). "Việc" là thứ mà lời báo nói về (đơn nào: mọi thao tác trên đơn đó; số dư khách nào).
  // 2. Có kết quả: ended(w, "ok" | "failed" | "unknown") rồi truyền w cho tell / tellToday / tellLate / approveNote.
  // 3. Lời báo chỉ bị thay bởi kết quả khác của CÙNG mã lần ghi (gửi lại y nguyên). Khác mã, hoặc không có mã, thì luôn là dòng riêng.
  // 4. Lần cũ mà việc đó đã có lần gửi sau (redone): "đã ghi" chỉ còn nói lúc mấy giờ đã ghi việc gì, không nói trạng thái hiện tại; "chưa ghi được",
  //    "chưa rõ" giữ nguyên câu; cả hai đều mời xem lại hồ sơ. Tính lúc vẽ (sentText), nên dòng đang nằm trên thanh cũng tự đổi theo.
  let lateList = [];   // { cid, name, msg, key, w, no, at }
  let sentNo = 0;
  const lastSent = new Map();   // việc -> lần gửi mới nhất
  const okIds = new Set();      // mã lần ghi đã biết chắc là đã ghi: "chưa rõ", "chưa ghi được" về sau của cùng mã không thay được
  const nowHm = () => vnParts(Date.now()).hm;
  function sent(subject, what, id) {
    const no = ++sentNo, w = { subject, what, id: id || "lan:" + no, no, at: nowHm(), status: "", prev: lastSent.get(subject) };
    lastSent.set(subject, w);
    // Lời báo của lần trước cho cùng việc đang nằm tại màn: người dùng đã thấy rồi mới làm lại, nên bỏ; riêng "chưa rõ" thì chuyển lên thanh.
    [sheetState, todayState, custState].forEach(slot => { if (slot.by && slot.by.w && slot.by.w.subject === subject && slot.by.w.id !== w.id) clearPlace(slot, w); });
    if (lateList.some(x => x.w && x.w.subject === subject)) renderLate();
    return w;
  }
  // Dừng ở bước kiểm nội dung nhập, chưa gửi gì lên máy chủ: không tính là một lần gửi.
  function unsent(w) {
    if (lastSent.get(w.subject) !== w) return;
    if (w.prev) lastSent.set(w.subject, w.prev); else lastSent.delete(w.subject);
    renderLate();
  }
  function ended(w, status) {
    if (status === "ok") okIds.add(w.id); else if (okIds.has(w.id)) return false;
    w.status = status; w.prev = null;
    return true;
  }
  const redone = w => { const x = lastSent.get(w.subject); return !!x && x.no > w.no && x.id !== w.id; };
  const pastOnly = w => !!w && w.status === "ok" && redone(w);   // câu "Lúc … đã ghi được": đã có giờ trong câu
  const sentText = (w, msg) => !w || !redone(w) ? msg : pastOnly(w) ? t("late.past", { time: w.at, what: w.what }) : msg + " " + t("late.redone");
  // Hồ sơ và màn Hôm nay chỉ có một chỗ cho lời báo (slot.by: lời đang nằm đó là của lần gửi nào, về lúc nào). MỌI lần bỏ hay thay lời báo ở hai chỗ
  // đó phải qua đây: lời "chưa rõ" (trừ khi thay bằng kết quả của cùng mã), và lời về SAU lúc lần gửi w bắt đầu (người dùng chưa kịp thấy), chuyển
  // lên thanh, không mất. w: lần gửi sắp báo vào đó, nếu có.
  function clearPlace(slot, w) {
    const x = slot.by, had = slot.notice; slot.by = null; slot.notice = "";
    if (had && x && x.w && !(w && x.w.id === w.id) && (x.w.status === "unknown" || (w && x.no > w.no))) tellLate(x.cid, x.late, x.name, x.w);
  }
  const older = (slot, w) => !!w && (redone(w) || !!(slot.notice && slot.by && (slot.by.w ? slot.by.w.no : slot.by.no) > w.no));
  function renderLate() {
    $("late").hidden = !lateList.length;
    $("late").innerHTML = lateList.map((x, i) => `<div class="late-row"><p>${pastOnly(x.w) ? "" : `<span class="late-at">${esc(x.at)}</span> `}<b>${esc(x.w && x.w.who ? x.w.who : t(x.w && x.w.ncc ? "late.whoNcc" : x.w && x.w.kho ? "late.whoKho" : "late.who", { name: x.name }))}</b> ${esc(sentText(x.w, x.msg))}</p>
      <button type="button" class="secondary" data-late="${i}">${esc(t("late.seen"))}</button></div>`).join("");
  }
  // QUY TẮC (Codex 0ce183f..3f8d9da lỗi 2): thanh này ở lại tới khi bấm "Đã xem" và không vẽ lại theo số mới, nên KHÔNG BAO GIỜ nêu số nợ, tiền
  // trả trước, cọc còn giữ của khách. Chỉ nêu việc đã xảy ra: số tiền của lần ghi, tổng tiền đơn. Lời báo có số dư thì phải có câu riêng (late).
  // by: lần gửi (sent), hoặc một chuỗi. Cùng mã lần ghi hay cùng chuỗi thì dòng sau thay dòng trước; không có thì mỗi lần gọi là một dòng, dù câu
  // chữ giống hệt (Codex 0ce183f..3f8d9da lỗi 5: hai khoản cùng hỏng chỉ còn một dòng).
  function tellLate(cid, msg, name, by) {
    if (!D || !msg) return;
    const w = by && by.subject ? by : null, key = w ? w.id : by || null;
    const x = { cid, name: findCustomer(cid) ? nameOf(cid) : name || t("common.na"), msg, key, w, no: w ? w.no : ++sentNo, at: w ? w.at : nowHm() };
    lateList = lateList.filter(y => !key || y.key !== key).concat(x).sort((p, q) => p.no - q.no);
    renderLate();
  }
  // opt.bal: lời báo có nêu số dư, bỏ khi số dư đổi (setNotice).
  // opt.late: lời báo khi khách không ở trước mặt (không nêu số còn nợ, vì thanh báo không vẽ lại theo số mới).
  // opt.w: lần gửi (sent, đã ended). Đã có lần gửi sau cho cùng việc, hoặc chỗ báo đang có lời của lần bắt đầu sau, thì báo trên thanh. opt.key: xem tellLate.
  // opt.own: người dùng ở trong ô tới lúc ô đóng (ô khóa cả màn), nên không có hồ sơ hay ô nào mở thì mở hồ sơ của khách đó. Còn phải
  // chờ thêm sau khi đóng ô thì truyền tên màn lúc đóng (at): đã sang màn khác thì không mở nữa, báo trên thanh.
  function tell(cid, msg, opt) {
    if (!D) return;
    const o = opt || {}, late = o.late || msg, place = { bal: o.bal, w: o.w, late, name: o.name };
    if (inFront(cid) && findCustomer(cid) && !older(sheetState, o.w)) { setNotice(msg, place); refreshSheet(); return; }
    if ((o.own === true || o.own === state.screen) && $("sheet").hidden && !boxOpen() && findCustomer(cid) && !(o.w && redone(o.w))) { openCustomer(cid, msg, place); return; }
    if (onProfile(cid)) refreshSheet();
    tellLate(cid, late, o.name, o.w || o.key);
  }
  // Kết quả của việc làm ở màn Hôm nay: màn đó đang ở trước mặt thì báo ở đó, không thì báo trên thanh.
  function tellToday(cid, msg, opt) {
    // Gửi từ danh sách Tiềm năng (w.from) thì báo ngay trên danh sách đó; ở máy tính danh sách luôn thấy cạnh hồ sơ.
    const cust = !!(opt && opt.w) && opt.w.from === "customers", slot = cust ? custState : todayState;
    const o = opt || {}, late = o.late || msg, here = state.screen === (cust ? "customers" : "today") && !boxOpen() && ($("sheet").hidden || (isWide() && (cust || onProfile(cid))));
    if (here && !older(slot, o.w)) { clearPlace(slot, o.w); slot.notice = msg; slot.by = { w: o.w, no: ++sentNo, cid, late }; }
    else tellLate(cid, late, null, o.w || o.key);
    renderToday(); renderCustomers();
  }
  // Số kg của đơn theo số đã sửa (dòng đơn + điều chỉnh đã duyệt), cùng số với báo cáo và phiếu giao (06/12/2026).
  const kgOf = o => L.effKg(o);
  // Ai được làm gì với đơn (máy chủ cũng chặn): sửa và hủy: chủ, bán hàng; điều chỉnh: chủ, kế toán, bán hàng.
  const canEditOrder = () => me && (me.role === "owner" || me.role === "sales");
  const canAdj = o => o.status === "delivered" && canAdjust();
  const canAdjust = () => me && (me.role === "owner" || me.role === "accountant" || me.role === "sales");
  // Soát chéo mục 6: ngày giao = ngày giao của lần giao cuối (delivery_on), như máy chủ; không có thì theo giờ máy ghi.
  const deliveredDateOf = o => o.deliveryOn || (o.deliveredAt ? vnParts(o.deliveredAt).date : null);
  function adjText(g) {
    const r0 = g.rows[0], p = productOf(r0.sku);
    if (g.kind === "price_change") return t("adj.row.price_change", { amount: money(g.goods) });
    if (g.kind === "entry_fix") {
      const desc = r => `${nf.format(Math.abs(r.qty))} ${unitText(productOf(r.sku).unit)} ${productOf(r.sku).name} × ${money(r.price)}`;
      const minus = g.rows.filter(r => r.qty < 0), plus = g.rows.filter(r => r.qty > 0);
      // Chỉ đổi số lượng (một dòng): hiện số cũ → số mới không được, nên ghi phần tăng/giảm.
      if (!minus.length) return t("adj.row.entry_fixAdd", { to: plus.map(desc).join(", "), amount: money(g.goods) });
      return t("adj.row.entry_fix", { from: minus.map(desc).join(", "), to: plus.length ? plus.map(desc).join(", ") : "0", amount: money(g.goods) });
    }
    if (g.kind === "wrong_item") {
      const minus = g.rows.find(r => r.qty < 0) || r0, plus = g.rows.find(r => r.qty > 0);
      const mq = g.rows.filter(r => r.qty < 0).reduce((x, r) => x - r.qty, 0) || Math.abs(minus.qty);
      return t("adj.row.wrong_item", { qty: nf.format(Math.round(mq * 1000) / 1000), from: productOf(minus.sku).name,
        to: plus ? productOf(plus.sku).name : t("common.na"), amount: money(g.goods) });
    }
    // Khách chịu hàng hỏng (Bước 3b): máy chủ ghi; bỏ dòng hàng về thì có dòng trừ lại.
    if (g.kind === "customer_bears") return t(r0.qty < 0 ? "adj.row.customer_bearsUndo" : "adj.row.customer_bears",
      { qty: nf.format(Math.abs(r0.qty)), unit: unitText(p.unit), name: p.name, amount: money(Math.abs(g.goods)) });
    return t("adj.row." + g.kind, { qty: nf.format(Math.abs(r0.qty)), unit: unitText(p.unit), name: p.name, amount: money(g.goods) });
  }
  // Một dòng lịch sử Hủy việc giao: loại việc, trạng thái, lý do, người gửi và giờ, người duyệt và giờ.
  const whenText = at => at ? `${vnParts(at).hm} ${fmtDate(vnParts(at).date)}` : t("approve.unknown");
  function revText(r) {
    const base = { kind: t("rev.kind." + r.kind) + (r.cancelKind ? " (" + t("ckind." + r.cancelKind) + ")" : ""), reason: reasonText(r.reasonCode, r.reason), who: whoName(r.by), when: whenText(r.at) };
    if (r.status === "pending") return t("rev.line.pending", base);
    if (r.status === "rejected") return t("rev.line.rejected", Object.assign(base, { by2: whoName(r.decidedBy), when2: whenText(r.decidedAt) })) + (r.note ? " · " + r.note : "");
    return t(r.by === r.decidedBy ? "rev.line.approvedDirect" : "rev.line.approved", Object.assign(base, { by2: whoName(r.decidedBy), when2: whenText(r.decidedAt) }))
      + (r.kind === "undo_delivery" && r.oldShip ? " · " + t("rev.oldShip", { amount: money(r.oldShip) }) : "")
      + (r.monthClosed ? " · " + t("rev.closedTag") : "");
  }
  const canReverse = () => !!me && (me.role === "owner" || me.role === "sales");
  // Tiền dư của đơn trả hàng hoặc hủy (Bước 1, 06/12/2026): một dòng riêng trong lịch sử trả tiền, không phải tiền mới thu.
  function releaseRow(c, p) {
    const no = p.orderNo === null ? t("common.na") : p.orderNo;
    return `<li class="release" data-release="${esc(p.id)}"><span>${t(p.toDeposit ? "release.rowDeposit" : "release.row", { date: fmtDate(p.date), no })}${p.reason ? `<div class="small muted">${esc(p.reason)}</div>` : ""}</span><b class="money">${money(p.amount)}</b></li>`;
  }
  function historyRow(o) {
    let status, cls = "", actions = "";
    const editBtns = canEditOrder() && !sheetBusy()
      ? `<button type="button" class="link" data-oedit="${esc(o.id)}">${t("oedit.open")}</button>
         <button type="button" class="link danger" data-ocancel="${esc(o.id)}">${t("ocancel.open")}</button>` : "";
    if (o.status === "cancelled") {
      const rt = reasonText(o.cancelReasonCode, o.cancelReason);
      status = t("history.cancelled") + (rt ? " · " + esc(rt) : "") + `<div class="small muted" data-cancel-kind>${t("ckind.line", {
        kind: o.cancelKind ? t("ckind." + o.cancelKind) : t("common.na"), date: o.cancelledAt ? fmtDate(L.dateOf(o.cancelledAt)) : t("common.na") })}</div>`;
      cls = "cancelled";
    } else if (o.status !== "delivered") {
      const confirm = sheetState.confirmDeliver === o.id;
      status = `${t("history.pending", { date: fmtDate(o.deliveryOn) })}
        <button type="button" class="${confirm ? "primary" : "secondary"} deliver-btn" data-deliver="${esc(o.id)}"${sheetBusy() ? " disabled" : ""}>${t(confirm ? "history.deliverConfirm" : "history.deliver")}</button>${directBtn(o)}`;
      cls = "pending";
      if (depositOfOrder(o.id) > 0) status += `<div class="small">${t("dep.onOrder", { amount: money(depositOfOrder(o.id)) })}</div>`;
      if (o.cancelRequestedAt) status += `<div class="small warn-text">${t("ocancel.requested", { who: esc(whoName(o.cancelRequestedBy)), reason: esc(reasonText(o.cancelReasonCode, o.cancelReason)) })}${o.cancelKind ? " · " + t("ckind." + o.cancelKind) : ""}</div>`;
      actions = editBtns;
    } else if (o.outstanding !== null && o.outstanding <= 0) {
      status = o.paidFullOn ? t("history.paid", { n: Math.max(0, L.daysBetween(o.deliveryOn, o.paidFullOn)) }) : t("slip.paidFull");
      cls = "paid";
    } else {
      const left = o.outstanding === null ? L.effectiveLines(o).total : o.outstanding;
      const over = !!o.due && o.due < D.today;
      status = t(over ? "history.owingOverdue" : "history.owing", { amount: money(left), n: Math.max(0, L.daysBetween(o.deliveryOn, D.today)) })
        + (o.paid ? " · " + t("history.partial", { amount: money(o.paid) }) : "");
      cls = over ? "overdue" : "owing";
    }
    if (canAdj(o)) actions = `<button type="button" class="link" data-oadj="${esc(o.id)}">${t("adj.open")}</button>`;
    // Hủy việc giao nhầm (Bước 2, 06/12/2026): chủ bấm có hiệu lực ngay, bán hàng gửi xin duyệt, kế toán không bấm.
    if (o.status === "delivered" && canReverse() && !o.pendingReversal && !sheetBusy())
      actions += `<button type="button" class="link danger" data-orev="${esc(o.id)}">${t("rev.open")}</button>`;
    if (o.status !== "delivered" && o.status !== "cancelled" && o.undone) {
      status += `<div class="small redeliver-note" data-redeliver>${o.deliveryDateReason
        ? t("rev.redateSet", { date: fmtDate(o.deliveryOn), reason: esc(o.deliveryDateReason) }) : t("rev.redeliverToday")}</div>`;
      if (isOwner() && !sheetBusy()) actions += `<button type="button" class="link" data-oredate="${esc(o.id)}">${t("rev.redateOpen")}</button>`;
      if (isOwner() && o.shippingPayer === "shop" && o.shippingCost === null) status += `<div class="small warn-text" data-shipcost-missing>${t("shipcost.missing")}</div>`;
    }
    // Soát chéo Codex mục 5 (14/12/2026): chủ nhập/sửa cước giao sau khi tạo đơn (nhất là lần giao lại sau "Đưa về chưa giao").
    if (isOwner() && o.status !== "cancelled" && o.shippingPayer === "shop" && !sheetBusy())
      actions += `<button type="button" class="link" data-oshipcost="${esc(o.id)}">${t("shipcost.open")}</button>`;
    if (isOwner() && o.status !== "cancelled" && !sheetBusy()) {
      actions += `<button type="button" class="link" data-ocost="${esc(o.id)}">${t("cost.open")}</button>`;
      if (!o.profitApprovedAt) status += `<div class="small warn-text">${t("cost.notApproved")}</div>`;
    }
    // Kế toán (14/12/2026): xem giá vốn và lãi của đơn, không sửa.
    const profitOpen = !isOwner() && canSeeCost() && o.status !== "cancelled" && sheetState.profitOpen === o.id;
    if (!isOwner() && canSeeCost() && o.status !== "cancelled")
      actions += `<button type="button" class="link" data-oprofit="${esc(o.id)}" aria-expanded="${profitOpen}">${t(profitOpen ? "cost.viewHide" : "cost.view")}</button>`;
    const adjs = L.adjustmentGroups(o.adjustments).map(g =>
      `<div class="small adj-line ${g.status}">${esc(adjText(g))}${g.kind === "return" ? " · " + esc(reasonText(g.rows[0].reasonCode, g.reason)) : ""} · ${t("adj.status." + g.status)}</div>`).join("");
    const ships = (o.shippings || []).map(x => shipLineHtml(x)).join("");
    if (canShip(o) && !sheetBusy()) actions += `<button type="button" class="link" data-oship="${esc(o.id)}">${t("ship.open")}</button>`;
    // Hàng hoàn về (Bước 3b): các dòng đã ghi, nhãn "Chưa ghi hàng về" (chủ, kế toán), nút ghi (chỉ chủ).
    const rgs = (o.returned || []).map(g => rgLineHtml(g)).join("")
      + (canSeeRgCost() && L.missingReturned(o, D.rgSince) ? `<div class="small warn-text" data-rg-missing>${t("rg.missing")}</div>` : "");
    if (isOwner() && !sheetBusy() && L.returnSources(o).some(sc => sc.lines.some(l => l.left > 0)))
      actions += `<button type="button" class="link" data-org="${esc(o.id)}">${t("rg.open")}</button>`;
    const revs = (o.reversals || []).map(r => `<div class="small rev-line ${r.status}" data-rev="${esc(r.id)}">${esc(revText(r))}</div>`).join("");
    const removed = o.removedLines.length ? `<div class="small muted">${t("oedit.removedList", { names: esc(o.removedLines.map(l => productOf(l.sku).name).join(", ")) })}</div>` : "";
    const slip = o.status === "delivered" ? ` data-slip="${esc(o.id)}" tabindex="0"` : "";
    return `<li class="hist ${cls}"${slip}>
      <div class="hist-top"><span><b>${t("history.order", { no: o.no })}</b> · ${fmtDate(o.deliveryOn)} · ${t("history.kg", { n: nf.format(kgOf(o)) })}</span><b class="money"${o.status === "delivered" && L.effectiveLines(o).adjusted ? " data-hist-adjusted" : ""}>${money(o.status === "delivered" ? L.effectiveLines(o).total : o.total)}</b></div>
      <div class="hist-status">${status}</div>${removed}${adjs}${revs}${ships}${rgs}
      ${o.shippingCost ? `<div class="small muted">${t("history.shipping", { amount: money(o.shippingCost) })}</div>` : ""}
      ${o.released ? `<div class="small release-note" data-hist-released>${t("release.onOrder", { amount: money(o.released) })}</div>` : ""}
      ${actions ? `<div class="hist-actions">${actions}</div>` : ""}${profitOpen ? orderCostViewHtml(o) : ""}</li>`;
  }
  // ---------- Giá vốn theo lô (chủ DUYỆT 24/12/2026): cạnh giá vốn của đơn, chỉ chủ và kế toán (máy chủ cũng chặn). CHỈ hiển thị, không vào cách tính lãi. ----------
  // Đọc hh86_kho_don của đúng đơn đang mở, chỉ thay phần này trên màn nên không đụng ô đang gõ. Tải lại số liệu xong thì đọc lại.
  const lotc = { oid: null, rows: null, bad: "", seq: 0 };
  const lotCostBox = o => canSeeCost() && o.status === "delivered" ? `<div class="lot-cost" data-lot-cost="${esc(o.id)}">${lotCostHtml(o)}</div>` : "";
  function lotCostHtml(o) {
    const head = `<div class="block-title small">${t("lotc.title")}</div>`;
    if (lotc.oid !== o.id || (!lotc.rows && !lotc.bad)) return head + `<p class="muted small">${t("kho.loading")}</p>`;
    if (lotc.bad) return head + `<p class="small warn-text">${esc(t("lotc.failed", { reason: lotc.bad }))} <button type="button" class="link" data-lot-reread>${t("gt.reread")}</button></p>`;
    const seen = new Set(), li = (name, body, warn) => `<li class="small"><div>${esc(name)}</div><div class="${warn ? "warn-text" : "muted"}">${body}</div></li>`;
    const rows = lotc.rows.map(r => {
      const l = o.lines.find(x => x.id === r.order_line_id), u = unitText(productOf(r.sku).unit), q = Number(r.qty), miss = Number(r.qty_no_cost), sum = money(Number(r.lot_cost)), same = l && l.sku === r.sku;
      seen.add(r.order_line_id);
      return li(`${productOf(r.sku).name} · ${nf.format(q)} ${u}`, miss >= q ? t("lotc.none") : miss > 0 ? t("lotc.part", { amount: sum, have: nf.format(L.qty3(q - miss)), miss: nf.format(miss), unit: u })
        : t("lotc.full", { amount: sum }) + (same && l.cost ? " · " + t("lotc.order", { amount: money(Math.round(q * l.cost.cost)) }) : ""), miss > 0);
    }).concat(o.lines.filter(l => !seen.has(l.id)).map(l => li(`${productOf(l.sku).name} · ${nf.format(l.qty)} ${unitText(l.unit)}`, t("lotc.noLot"))));
    return head + `<ul class="lines">${rows.join("")}</ul><p class="muted small">${t("lotc.hint")}</p>`;
  }
  async function lotLoad(oid) {
    const f = findOrder(oid); if (!canSeeCost() || !f || f.o.status !== "delivered") return;
    const my = ++lotc.seq;
    if (lotc.oid !== oid || lotc.bad) Object.assign(lotc, { oid, rows: null, bad: "" });
    lotDraw();
    try {
      const rows = await rpcAll("hh86_kho_don", { p_order: oid }); if (my !== lotc.seq) return;
      if (!rows.every(r => [r.qty, r.lot_cost, r.qty_no_cost].every(x => x !== null && x !== undefined && Number.isFinite(Number(x))))) throw new Incomplete("hh86_kho_don");
      Object.assign(lotc, { rows, bad: "" });
    } catch (er) { if (er instanceof StaleSession || my !== lotc.seq) return; Object.assign(lotc, { rows: null, bad: reason(er) }); }
    lotDraw();
  }
  function lotDraw() { const f = D && findOrder(lotc.oid); if (f) document.querySelectorAll("[data-lot-cost]").forEach(el => { if (el.dataset.lotCost === lotc.oid) el.innerHTML = lotCostHtml(f.o); }); }
  const lotFresh = () => { const el = [...document.querySelectorAll("[data-lot-cost]")].find(x => x.checkVisibility()); if (el) lotLoad(el.dataset.lotCost); };
  // Giá vốn từng dòng, chi phí phát sinh và lãi của một đơn, chỉ xem (kế toán).
  function orderCostViewHtml(o) {
    const lines = o.lines.map(l => {
      const pr = productOf(l.sku), cost = l.cost ? l.cost.cost : null;
      return `<li class="small"><div>${esc(pr.name)} · ${nf.format(l.qty)} ${unitText(l.unit)} × ${money(l.price)}</div>
        <div class="muted">${cost === null ? t("cost.src.none") : t("cost.viewLine", { amount: money(cost), unit: unitText(l.unit) }) + " · "
          + esc(costSourceText(l.cost.source, l.cost.source === "customer" ? customerCostDate(o, l) : null)) + (l.cost.note ? " · " + esc(l.cost.note) : "")}</div>
        ${marginHtml(l.price, cost, l.unit)}</li>`;
    }).join("");
    const exps = (o.expenses || []).map(e => `<li class="row small"><span>${esc(expenseName(e.kind))}${e.note ? " · " + esc(e.note) : ""} · ${fmtDate(L.dateOf(e.at))}</span><b class="money">${money(e.amount)}</b></li>`).join("")
      + (o.shippingCost ? `<li class="row small"><span>${t("exp.shipping")}</span><b class="money">${money(o.shippingCost)}</b></li>` : "");
    return `<div class="cost-view" data-cost-view="${esc(o.id)}"><ul class="lines">${lines}</ul>${lotCostBox(o)}
      <div class="block-title small">${t("exp.title")}</div><ul class="exp-list">${exps || `<li class="muted small">${t("exp.none")}</li>`}</ul>
      ${profitHtml(L.orderProfit(D, o))}<p class="muted small">${t("cost.viewOnly")}</p></div>`;
  }
  // ---------- Bước 3b Phần 2 (11/12/2026): thẻ "Dòng thời gian" trên màn khách ----------
  // Gom mọi việc của khách theo ngày, mới nhất trước. Chỉ đọc dữ liệu đang có; ai thấy gì theo đúng quyền hiện tại
  // (giá vốn hàng hoàn về vẫn chỉ chủ và kế toán thấy). Không có nút thao tác trong thẻ: thao tác ở Lịch sử đơn.
  const TL_STEP = 15;
  function tlItem(e) {
    const o = e.o, no = o ? o.no : null, na = t("common.na");
    let label = "", body = "";
    switch (e.type) {
      case "order": label = t("tl.order", { no, amount: money(o.total), date: fmtDate(o.deliveryOn) }); body = t("tl.by", { who: whoName(o.createdBy) }); break;
      case "delivered": label = t("tl.delivered", { no, amount: money(o.total) }); body = o.deliveredBy ? t("tl.by", { who: o.deliveredBy }) : ""; break;
      case "cancelRequest": label = t("tl.cancelRequest", { no }); body = [reasonText(o.cancelReasonCode, o.cancelReason), t("tl.by", { who: whoName(o.cancelRequestedBy) })].filter(Boolean).join(" · "); break;
      case "cancelled": label = t("tl.cancelled", { no, kind: o.cancelKind ? t("ckind." + o.cancelKind) : na }); body = reasonText(o.cancelReasonCode, o.cancelReason); break;
      case "adjustment": label = t("tl.adjustment", { no }); body = adjText(e.g) + " · " + t("adj.status." + e.g.status) + " · " + t("tl.by", { who: whoName(e.g.by) }); break;
      case "reversal": label = t("tl.reversal", { no }); body = revText(e.r); break;
      case "shipping": return { label: t("tl.shipping", { no }), html: shipLineHtml(e.x, true) };
      case "returned": return { label: t("tl.returned", { no }), html: rgLineHtml(e.g, true) };
      case "payment": {
        const p = e.p;
        label = t(p.is_deposit ? "tl.deposit" : "tl.payment", { amount: money(Number(p.amount)), method: t("pay.method." + p.method) });
        body = [e.orderNo !== null && e.orderNo !== undefined ? t("tl.forOrder", { no: e.orderNo }) : "",
          p.status === "pending" ? t("profile.paymentPending") : p.status === "rejected" ? t("profile.paymentRejected") : "",
          t("tl.by", { who: whoName(p.created_by) })].filter(Boolean).join(" · ");
        break;
      }
      case "release": label = t(e.p.toDeposit ? "tl.releaseDeposit" : "tl.release", { amount: money(e.p.amount), no: e.p.orderNo === null ? na : e.p.orderNo }); body = e.p.reason || ""; break;
      case "refund": label = t("tl.refund", { amount: money(e.p.amount), method: t("pay.method." + e.p.method) });
        body = [e.p.reason, t("tl.status." + e.p.status), t("tl.by", { who: whoName(e.p.by) })].filter(Boolean).join(" · "); break;
      case "depositUse": label = t("tl.depositUse", { amount: money(Number(e.u.amount)), no: e.orderNo === null ? na : e.orderNo });
        body = t("tl.status." + e.u.status) + " · " + t("tl.by", { who: whoName(e.u.created_by) }); break;
      case "contact": {
        const x = e.x;
        label = t("tl.contact", { action: t("action." + x.action), channel: t("channel." + x.channel), group: t("group." + x.task_group) });
        body = [x.response_code ? "“" + t("resp." + x.response_code) + "”" : "", x.customer_said || "",
          ...talkParts(x), t("tl.by", { who: whoName(x.created_by) })].filter(Boolean).join(" · ");
        break;
      }
      case "balanceCheck": label = t("tl.balanceCheck"); body = checkText(e.x); break;
      default: return null;
    }
    return { label, html: body ? `<div class="small">${esc(body)}</div>` : "" };
  }
  function timelineHtml(c) {
    const shown = sheetState.tlShown || TL_STEP;
    const { days, total } = L.timelineDays(L.customerEvents(D, c), shown);
    if (!total) return `<div class="block-title section">${t("tl.title")}</div><p class="muted small" data-tl-empty>${t("tl.empty")}</p>`;
    return `<div class="block-title section">${t("tl.title")}</div>
      <ol class="tl" data-timeline>${days.map(d => `<li class="tl-day" data-tl-day="${esc(d.date)}"><div class="tl-date"><b>${fmtDate(d.date)}</b></div>
        <ul class="tl-items">${d.items.map(e => {
          const it = tlItem(e); if (!it) return "";
          // Giờ chỉ hiện khi việc ghi đúng ngày đó (khoản thu có thể ghi muộn hơn ngày trả tiền).
          const hm = e.at && L.dateOf(e.at) === d.date ? vnParts(e.at).hm + " · " : "";
          return `<li class="tl-item" data-tl="${e.type}"><div class="small"><span class="muted">${hm}</span><b>${esc(it.label)}</b></div>${it.html}</li>`;
        }).join("")}</ul></li>`).join("")}</ol>
      ${total > shown ? `<button type="button" class="link" data-tlmore>${t("tl.more", { n: Math.min(TL_STEP, total - shown), left: total - shown })}</button>` : ""}`;
  }
  function renderSheet() {
    const c = findCustomer(sheetState.customerId);
    if (sheetState.noticeBal && sheetState.noticeBal !== balKey(c)) setNotice("");
    const st = statusOf(c);
    const r = L.rateFor(D, c);
    const na = t("common.na"), lead = isLead(c);   // khách chưa mua: bỏ các dòng về mua hàng, chưa có gì để hiện
    const clean = nothingOwed(c);           // chưa có khoản nào: ẩn phần công nợ, nút Ghi tiền cọc chuyển xuống dưới nút Tạo đơn
    $("sheet-body").innerHTML = `
      <div class="sheet-head"><strong>${esc(c.name)}</strong><button type="button" class="link" data-close>${t("customers.close")}</button></div>
      <div class="card-sub">${esc(c.code)} · ${esc(groupOf(c).name)} · ${telOf(c.phone) ? `<a href="tel:${esc(telOf(c.phone))}">${esc(c.phone)}</a>` : c.phone ? esc(c.phone) : lead ? t("today.noPhone") : na}${fbBtn(c)}</div>
      ${badgeHtml(badgesOf(c, st, lead))}
      ${lead ? colorChips(c) : ""}
      ${sheetState.notice ? `<p class="notice" role="status">${esc(sheetState.notice)}</p>` : ""}
      ${care.nickHtml(c)}
      ${lead ? infoBlock(c) + care.profileHtml(c) + talkHtml(c) : ""}
      ${clean ? "" : `<div class="debt-box">
        <div><div class="small muted">${t("customers.debt")}</div>
          <div class="debt-big">${c.debt > 0 ? `<span class="money debt">${money(c.debt)}</span>` : t("customers.noDebt")}</div>
          ${c.debt > 0 ? `<div class="small muted">${t("profile.debtDue")}: <b>${fmtDate(c.debtDue)}</b></div>` : ""}
          ${c.credit > 0 ? `<div class="small">${t("profile.credit")}: <b class="money">${money(c.credit)}</b> · ${t("profile.creditHint")}</div>` : ""}
          ${c.refundPending > 0 ? `<div class="small warn-text" data-refund-pending>${t("refund.pendingCredit", { amount: money(c.refundPending) })}</div>` : ""}
          ${depositSummary(c)}</div>
        <div class="debt-actions">
          ${odWaiting(c.id) ? `<p class="small warn-text" data-od-wait>${t("od.waitNote")}</p><button type="button" class="primary" data-od-check="${esc(c.id)}">${t("od.waitCheck")}</button>` : `
          ${c.debt > 0 && canPay() ? `<button type="button" class="primary" data-pay="${esc(c.id)}">${t("profile.pay")}</button>` : ""}
          ${c.debt > 0 && canPay() && depositFree(c.id) > 0 ? `<button type="button" class="secondary" data-duse="${esc(c.id)}">${t("duse.open")}</button>` : ""}
          ${canPay() ? `<button type="button" class="link" data-deposit="${esc(c.id)}">${t("dep.open")}</button>` : ""}
          ${canRefund() && refundSources(c).length ? `<button type="button" class="link" data-refund="${esc(c.id)}">${t("refund.open")}</button>` : ""}`}
        </div>
      </div>
      ${depositList(c)}
      ${balanceCheckBlock(c)}`}
      ${lead ? "" : infoBlock(c)}
      <div class="block-title">${t("profile.stats")}</div>
      <dl class="kv">${lead ? "" : `
        <dt>${t("profile.kgPerMonth")}</dt><dd>${c.kgPerMonth === null ? na : t("profile.kgPerMonthValue", { n: nf.format(c.kgPerMonth) })}</dd>
        <dt>${t("profile.payAfter")}</dt><dd>${c.payAfter ? t("profile.payAfterValue", { n: c.payAfter.n, k: c.payAfter.k }) : na}</dd>
        <dt>${t("profile.orderCount")}</dt><dd>${c.orderCount}</dd>
        <dt>${t("customers.lastBuy")}</dt><dd>${fmtDate(c.lastBuy)}</dd>
        <dt>${t("customers.cycle")}</dt><dd>${cycleText(st.cycle)}</dd>
        <dt>${t("customers.nextBuy")}</dt><dd>${st.cycle.source === "event" ? t("customers.eventOnly") : fmtDate(st.next)}</dd>
        <dt>${t("customers.usualProducts")}</dt><dd>${esc(usualText(c))}</dd>`}
        <dt>${t("customers.surchargeRate")}</dt><dd>${pct(r.bp)}% · ${t(r.source === "customer" ? "customers.surchargeCustom" : "customers.surchargeDefault")}</dd>
        ${lead && !c.owner ? "" : `<dt>${t("customers.owner")}</dt><dd>${esc(c.owner || na)}</dd>`}
      </dl>
      <button type="button" class="primary big" data-order="${esc(c.id)}">${t("customers.createOrder")}</button>
      ${clean && canPay() ? `<button type="button" class="link lead-dep" data-deposit="${esc(c.id)}">${t("dep.open")}</button>` : ""}
      ${lead ? "" : care.profileHtml(c) + talkHtml(c)}
      ${timelineHtml(c)}
      <div class="block-title section">${t("profile.history")}</div>
      ${c.orders.some(o => o.status === "delivered") ? `<p class="muted small">${t("history.tapForSlip")}</p>` : ""}
      <ul class="hist-list">${c.orders.length ? c.orders.map(historyRow).join("") : `<li class="muted small">${t("profile.historyEmpty")}</li>`}</ul>
      <div class="block-title section">${t("profile.payments")}</div>
      <ul class="pay-list">${c.payments.length ? c.payments.map(p => p.release ? releaseRow(c, p) : p.refund ? refundRow(c, p) : `<li class="${p.status === "rejected" ? "rejected" : ""}"><span>${t("profile.paymentRow", { date: fmtDate(p.date), method: t("pay.method." + p.method) })}${p.deposit ? " · " + t("dep.label") + orderNoText(c, p.orderId) : ""}${p.status === "pending" ? ` · <i>${t("profile.paymentPending")}</i>` : p.status === "rejected" ? ` · <i>${t("profile.paymentRejected")}</i>` : ""}</span><b class="money">${money(p.amount)}</b></li>`).join("")
        : `<li class="muted small">${t("profile.paymentsEmpty")}</li>`}</ul>`;
  }
  // Vẽ lại một phần màn hình mà không mất chỗ đang gõ (Codex 785524d..0ce183f lỗi 6): ô đang có con trỏ bị vẽ lại hoặc chuyển chỗ thì trả
  // con trỏ và vùng chọn về đúng ô đó. see: cuộn tới ô nếu bố cục vừa đổi làm nó ra ngoài màn; không thì giữ nguyên chỗ đang cuộn.
  function keepFocus(draw, see) {
    const old = document.activeElement, on = old && old !== document.body;
    const sel = on && typeof old.selectionStart === "number" ? [old.selectionStart, old.selectionEnd, old.selectionDirection || "none"] : null;
    // Ô ngày gõ dở ("27/12/" chưa có năm): trình duyệt chỉ cho đọc ra rỗng, vẽ lại là mất chữ. Mang chính ô đó qua lượt vẽ (27/12/2026, C6): cất tạm ở cuối
    // trang rồi đặt lại đúng chỗ. moveBefore giữ cả con trỏ đang ở phần ngày, tháng hay năm; trình duyệt chưa có thì chỉ giữ chữ.
    const half = on && old.id && old.type === "date" && old.validity.badInput;
    const move = (to, el, ref) => to.moveBefore ? to.moveBefore(el, ref) : to.insertBefore(el, ref);
    const cu = half ? document.createComment("") : null;
    if (half) { old.before(cu); move(document.body, old, null); }
    try { draw(); } finally {
      if (half) {
        const now = cu.isConnected ? null : [...document.querySelectorAll("#" + CSS.escape(old.id))].find(x => x !== old);
        if (cu.isConnected) { move(cu.parentNode, old, cu); cu.remove(); }   // lượt vẽ này không đụng ô đó
        else if (now && !now.disabled && now.value === "") { ["min", "max"].forEach(k => { const v = now.getAttribute(k); if (v !== old.getAttribute(k)) { if (v === null) old.removeAttribute(k); else old.setAttribute(k, v); } }); move(now.parentNode, old, now); now.remove(); }
        else old.remove();
      }
    }
    if (!on || document.activeElement === old) return;
    const now = old.isConnected ? old : old.id ? $(old.id) : old.classList.contains("bcheck-note") ? document.querySelector("#sheet-body .bcheck-note") : null;
    if (!now) return;
    now.focus({ preventScroll: !see });
    if (sel && document.activeElement === now) now.setSelectionRange(sel[0], sel[1], sel[2]);
  }
  // Dữ liệu vừa đổi: vẽ lại hồ sơ đang mở theo số mới (22/12/2026: ở máy tính hồ sơ mở cùng danh sách, không được để hai bên hai số).
  // Giữ lời báo, chỗ đang cuộn và ghi chú "Lệch" đang gõ dở. Khách không còn trong dữ liệu mới thì đóng hồ sơ, không để số cũ.
  function refreshSheet() {
    if ($("sheet").hidden || !sheetState.customerId) return;
    if (!findCustomer(sheetState.customerId)) { $("sheet").hidden = true; return; }
    const body = $("sheet-body"), top = body.scrollTop;
    keepFocus(renderSheet);
    body.scrollTop = top;
  }
  // Codex a4e581a mục 2 (17/12/2026): tải lại sau khi ghi mà thất bại (ví dụ dữ liệu chưa đủ) thì số trên màn hình là số CŨ,
  // trước lần ghi. Trả false; ẩn mọi số cũ (màn chính và các bảng mở lên, trừ thông báo "đã lưu"), báo "Đã ghi, nhưng chưa tải lại được
  // số nợ, hãy tải lại trang" kèm nút tải lại. Chỗ gọi không được đưa ra thông báo nào dựa trên số mới.
  let staleData = false;
  // Codex 3f471f7 mục 2: mỗi lần tải lại có số thứ tự. Chỉ lần MỚI NHẤT được thay dữ liệu và gỡ cảnh báo; lần cũ về muộn
  // (thành công hay thất bại) bị bỏ, và trả về kết quả của lần mới nhất.
  let reloadSeq = 0, loadedSeq = 0, reloadLatest = Promise.resolve(true);
  // Codex 3f471f7 mục 4: chỗ gọi cho biết kết quả lần ghi vừa rồi, để báo đúng khi tải lại thất bại:
  //   { status: "ok" } (mặc định) · { status: "failed", error } máy chủ từ chối · { status: "unknown", error } mất kết nối giữa chừng.
  // Codex d210c5c lỗi 4: lỗi mạng, phản hồi bị cắt ("terminated"), 502, 503, 504, hết giờ là "chưa rõ" (L.writeStatus).
  const writeStatusOf = er => L.writeStatus(er);
  // QUY TẮC (Codex 8083164..a073733 lỗi 2): lần ghi CHƯA RÕ (mất mạng, 502, 503, 504…) thì máy chủ có thể đã ghi. Không bao giờ báo "Chưa ghi được",
  // "Chưa lưu được", "Thử lại": báo chưa rõ và bảo kiểm lại. Mọi chỗ bắt lỗi của một lần ghi lấy câu báo qua failText, trừ khi có câu chưa rõ riêng.
  const unsure = er => writeStatusOf(er) === "unknown";
  const failText = (key, er) => unsure(er) ? t("write.unknown") : t(key, { reason: reason(er) });
  // Chưa rõ thì báo NGAY, rồi tải lại để màn hình có số thật mà kiểm (mất mạng hẳn thì lượt tải thử lại nhiều giây mới chịu thua). Việc không dính tiền (liên hệ, thêm khách): máy chủ còn chưa trả lời thì thôi, không ẩn số cũ
  // như reloadAll, để không mất nội dung đang nhập.
  async function softReload(er) {
    try { await must(sb.from("customers").select("id").limit(1)); } catch (_) { return false; }
    return reloadAll({ status: "unknown", error: er });
  }
  // Tải lại sau một lần ghi chưa rõ đã báo tại màn. Tải không được thì số cũ và lời báo tại màn đều ẩn: đưa lời báo lên thanh.
  async function unsureReload(cid, late, name, w, er) {
    const fresh = await reloadAll({ status: "unknown", error: er, text: late });
    if (!fresh && D) tellLate(cid, late, name, w);
    return fresh;
  }
  // Lượt ĐỌC số liệu hỏng có chỗ báo riêng, không nối vào, không đè lời báo của lần GHI. Đang có lời báo của lần ghi thì câu đọc hỏng không kèm
  // "thử lại", để không bị hiểu là ghi lại (Codex a073733..dbd7a88 lỗi 3).
  const readErrHtml = (key, er, writeMsg) => er ? `<p class="error small" role="alert" data-read-err>${esc(t(key, { reason: writeMsg ? reasonPartial(er) : reason(er) }))}</p>` : "";
  // Ghi nhiều bước (Codex d210c5c lỗi 4, 17/12/2026): mỗi bước ghi qua step(tên bước, câu ghi). Bước xong thì ghi tên vào danh sách
  // đã xong của lần ghi đang chạy (beginWrite); bước hỏng thì gắn tên bước vào lỗi. Khi lỗi, stepsErrorText báo đúng phần đã ghi,
  // bước hỏng, và bước đó thất bại hay chưa rõ (chưa rõ thì không bảo ghi lại).
  // Codex 0514ca9..2316084 lỗi 1-3 (18/12/2026): bỏ hẳn danh sách "bước đã ghi" dùng để bỏ qua bước khi lưu lại (giữ theo biểu mẫu
  // thì lẫn sang ô khác, đơn khác). Chống ghi trùng nay do máy chủ làm (mã lần ghi); w.done chỉ dùng để báo phần đã ghi.
  // Mỗi lần ghi có danh sách bước RIÊNG (w = beginWrite()), truyền tay qua các hàm ghi (Codex d210c5c..0514ca9 lỗi 7).
  const beginWrite = () => ({ done: [] });
  async function step(w, label, q) {
    try { const r = await (typeof q === "function" ? q() : mustW(q)); w.done.push(label); return r; }
    catch (er) { if (er && typeof er === "object" && !er.hh86Step) { try { er.hh86Step = label; } catch (_) { /* bỏ qua */ } } throw er; }
  }
  // tail: câu hướng dẫn khi đã ghi một phần và bước hỏng chắc chắn chưa ghi (biểu mẫu: lưu chỉ ghi tiếp phần chưa ghi;
  // đơn mới: không bấm lưu lần nữa). Đã ghi một phần thì lý do không kèm câu "bấm lưu lại / thử lại" (reasonPartial).
  function stepsErrorText(done, er, tail) {
    const parts = done.length ? [t("write.done", { steps: done.join("; ") })] : [];
    const name = er && er.hh86Step;
    if (writeStatusOf(er) === "unknown") parts.push(t(name ? "write.stepUnknown" : "write.unknown", { step: name }));
    else {
      parts.push(t(name ? "write.stepFailed" : "write.failed", { step: name, reason: done.length ? reasonPartial(er) : reason(er) }) + (done.length ? " " + t("write.restNotDone") : ""));
      if (done.length && tail) parts.push(tail);
    }
    return parts.join(" ");
  }
  function reasonPartial(er) {
    const r = reason(er);
    return r === t("error.busyRetry") ? t("error.busyPartial") : r === t("error.unknown") ? t("error.unknownPartial") : r === t("error.network") ? t("error.networkPartial") : r;
  }
  // Codex 3f471f7..d210c5c lỗi 3 (17/12/2026): ghi tiền (khoản trả, cọc, trừ cọc, hoàn tiền) mà mất phản hồi thì CHƯA RÕ máy chủ
  // đã nhận hay chưa. Không được bảo ghi lại (dễ ghi trùng): báo "chưa rõ, kiểm tra hồ sơ khách trước khi ghi lại", khóa nút ghi,
  // và tải lại để hồ sơ khách có số mới. Máy chủ từ chối rõ ràng thì báo lỗi của máy chủ và mở lại nút.
  // Codex d210c5c..0514ca9 lỗi 5, 6: chưa rõ thì mọi nút ghi tiền (khoản trả, cọc, trừ cọc, hoàn tiền) giữ khóa đến khi đối chiếu xong
  // (tải lại được số mới), kể cả đóng rồi mở lại ô ghi; tải lại xong thì vẽ lại hồ sơ khách đang mở theo số mới.
  // Tải lại thất bại: vẫn khóa (trang báo cần tải lại).
  // ---------- Ô ghi "chưa rõ" (Codex 2316084..0785853; đổi cách 18/12/2026 theo Codex soát 0785853..27d793e lỗi 1, 2, 4, 12, chủ DUYỆT) ----------
  // Mỗi lần ghi tiền / chi phí có mã lần ghi là một "bản chụp" (snap): nội dung gửi y nguyên (kể cả mã), cách gửi, phần hiện cho người
  // dùng. Bản chụp CHỈ nằm trong bộ nhớ của ô đang mở: KHÔNG lưu trên trình duyệt (không localStorage), nên đăng nhập lại, tải lại
  // trang, đóng ô thì mất (không còn nội dung biểu mẫu cũ, không lộ Lương, giá vốn). Bấm lại trong cùng ô gửi cùng mã + cùng nội dung.
  // Kết quả "chưa rõ": ô khóa (không sửa nội dung, không cấp mã mới), tải lại từ máy chủ và hiện các khoản gần nhất (giờ, số tiền,
  // loại, trạng thái) để người dùng tự xem đã có chưa; chỉ còn "Gửi lại y nguyên" (cùng mã) và "Đóng". Bản chụp bỏ khi máy chủ trả
  // lời chắc chắn (thành công, hoặc thất bại có mã lỗi PostgreSQL / PostgREST) hoặc khi đóng ô.
  // Nghi trùng: máy chủ chặn trong chính giao dịch ghi (HH86_NGHI_TRUNG), app hỏi rồi gửi lại cùng mã với dup_ok (xem pendSend).
  let pend = {};
  function pendPurgeStorage() {
    try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith("hh86.pend.")) localStorage.removeItem(k); } } catch (_) { /* bỏ qua */ }
  }
  pendPurgeStorage();   // xóa bản chụp cũ (bản app trước lưu trên trình duyệt)
  function pendLoad() { pend = {}; pendPurgeStorage(); }
  function pendSave() { /* không lưu đâu cả: bản chụp chỉ ở trong bộ nhớ */ }
  const pendClear = key => { delete pend[key]; };
  // Codex e033447..079417e mục 1: khóa pend theo khách + loại thao tác, nên phản hồi muộn của lần ghi TRƯỚC (ô đã đóng, mở ô mới) không
  // được xóa bản chụp của lần ghi SAU đang chờ: chỉ xóa khi bản chụp đang giữ đúng là của lần ghi này (cùng đối tượng / cùng mã lần ghi).
  const snapReq = sn => sn && sn.body ? (sn.body.req_id || sn.body.p_req || sn.body.p_op || null) : null;
  const pendMine = sn => { const cur = pend[sn.key]; return !!cur && (cur === sn || (snapReq(cur) !== null && snapReq(cur) === snapReq(sn))); };
  const pendClearMine = sn => { if (pendMine(sn)) delete pend[sn.key]; };
  // Codex 079417e..aa5488b mục 1: mở ô mới chỉ bỏ bản chụp của lần ghi ĐÃ XONG lượt gửi (chưa rõ, ô cũ đã đóng). Lần ghi đang gửi
  // (flying) không bị xóa ở đây: chỉ phản hồi của đúng mã lần ghi đó mới xóa nó (pendSend / moneyPend.run).
  const pendDrop = dlg => Object.keys(pend).forEach(k => { if (pend[k] && pend[k].dlg === dlg && !pend[k].flying) delete pend[k]; });
  // Ô đang có lần ghi đang gửi hoặc đang chờ (bản chụp cùng mã lần ghi với ô).
  const dlgBusy = dlg => Object.values(pend).some(sn => sn && sn.dlg === dlg && snapReq(sn) !== null && snapReq(sn) === $(dlg).dataset.reqId);
  // Thất bại CHẮC CHẮN: máy chủ đã xử lý và trả lời bằng mã lỗi của PostgreSQL (5 ký tự) hoặc PostgREST (PGRST…), không ghi gì.
  const certainFail = er => !!er && typeof er === "object" && !(er instanceof StaleSession) && writeStatusOf(er) === "failed"
    && /^([0-9A-Z]{5}|PGRST\d+)$/.test(String(er.code || ""));
  // Hỏi "nghi trùng" trước lần ghi đầu. Không kiểm được (mất mạng, kết quả đọc không được) thì cũng hỏi (thà chặn nhầm).
  async function dupGuard(dup) {
    let rows = null;
    try { rows = await must(sb.rpc("hh86_nghi_trung", dup)); }
    catch (er) { if (er instanceof StaleSession) throw er; rows = null; }
    const list = Array.isArray(rows) ? rows.filter(r => r && typeof r === "object" && !Array.isArray(r)) : null;
    if (list && !list.length && rows.length === 0) return false;
    if (!(await askDup(list))) throw dupNo(dup.p_loai, dup.p_amount);
    return true;   // người dùng đã chọn "Vẫn ghi"
  }
  // Codex 70a3fe3..ae40cd8 lỗi 8: người dùng chọn "Không ghi" là hủy chủ động: lời báo nói rõ khoản nào không ghi, không hướng dẫn ghi lại.
  // Nơi bắt lỗi thấy cờ hh86DupNo thì đóng ô (không giữ ô cũ để bấm lưu lại) và hiện lời báo ở màn đang đứng.
  const dupNo = (kind, amount) => Object.assign(userErr("dup.cancelled", { kind: dupKind(kind).toLowerCase(), amount: money(Number(amount)) }), { hh86DupNo: true });
  const dupKind = k => t("dup.kind." + (["payment", "deposit", "deposit_use", "refund", "order_expense", "monthly_expense", "order", "opening", "ncc_payment", "ncc_refund", "ncc_goods", "ncc_adjust"].includes(k) ? k : "other"));
  const dupStatus = st => st && ["confirmed", "pending", "approved", "rejected", "draft", "delivered", "cancelled"].includes(st) ? t("dup.status." + st) : "";
  const clockText = at => { const d = at ? new Date(at) : null; return d && !isNaN(d) ? tsText(at) : t("common.na"); };
  // list: các khoản nghi trùng; null: không đọc được chi tiết (server: máy chủ báo nghi trùng nhưng chi tiết hỏng; còn lại: chưa kiểm được).
  // name: tên khách của khoản đang ghi (Codex aa5488b..6731abf lỗi 5: cảnh báo ghi rõ khách nào).
  // hoi: câu hỏi viết sẵn (ghi kho không có số tiền).
  function askDup(list, server, name, who, hoi) {
    return new Promise(res => {
      const old = $("dup-ask"); if (old) old.remove();
      const box = document.createElement("div");
      box.id = "dup-ask"; box.className = "dup-ask"; box.setAttribute("role", "alertdialog"); box.setAttribute("aria-modal", "true");
      const first = list && list[0];
      box.innerHTML = `<div class="dup-card">${name ? `<p class="small" data-dup-who><b>${esc(t(who || "dup.who", { name, v: name }))}</b></p>` : ""}<p class="warning"><b>${esc(hoi || (first ? t("dup.ask", { amount: money(first.amount), time: clockText(first.at) }) : t(server ? "dup.serverNoDetail" : "dup.unchecked")))}</b></p>
        ${first ? `<ul class="small">${list.map(r => `<li>${esc(t("dup.row", { time: clockText(r.at), kind: dupKind(r.kind), amount: money(r.amount), status: dupStatus(r.status) }).replace(/ · $/, ""))}</li>`).join("")}</ul>` : ""}
        <div class="stack"><button type="button" class="primary" data-dup-yes>${esc(t("dup.yes"))}</button>
        <button type="button" class="secondary" data-dup-no>${esc(t("dup.no"))}</button></div></div>`;
      document.body.appendChild(box);
      box.addEventListener("click", e => {
        const y = e.target.closest("[data-dup-yes]"), n = e.target.closest("[data-dup-no]");
        if (!y && !n) return;
        e.stopPropagation(); box.remove(); res(!!y);
      });
    });
  }
  // Khoản cũ máy chủ gửi kèm lỗi HH86_NGHI_TRUNG (chi tiết dạng JSON: thời điểm, số tiền, loại, trạng thái).
  function dupRowOf(er) {
    try {
      const d = JSON.parse(er && typeof er.details === "string" ? er.details : "");
      return d && typeof d === "object" && !Array.isArray(d) && Number.isSafeInteger(d.amount) && typeof d.at === "string" ? d : null;
    } catch (_) { return null; }
  }
  // Chốt nghi trùng nằm TRONG giao dịch ghi ở máy chủ (Codex 27d793e..70a3fe3 lỗi 1, chủ DUYỆT 19/12/2026): lần gửi đầu không hỏi trước;
  // máy chủ thấy khoản cùng khách, cùng loại, cùng số tiền trong 30 phút thì từ chối HH86_NGHI_TRUNG (không ghi gì). App hỏi
  // "Có thể trùng với khoản … lúc …. Vẫn ghi?"; "Vẫn ghi" gửi lại CÙNG mã lần ghi với dup_ok = true; "Không ghi" thì không ghi gì.
  // own (ô ghi tiền): ô hiện tại còn giữ đúng mã lần ghi này không. Không truyền: không kiểm (ô khác dùng chung hàm này).
  async function pendSend(snap, resend, own) {
    pend[snap.key] = snap;
    snap.flying = true;
    try { return await pendSendLoop(snap, own || (() => true)); } finally { snap.flying = false; }
  }
  async function pendSendLoop(snap, own) {
    for (;;) {
      try {
        const r = snap.kind === "rpc" ? await mustW(sb.rpc(snap.fn, snap.body), snap.need) : await insertOnce(snap.table, snap.body, snap.sel);
        pendClearMine(snap);
        return r;
      } catch (er) {
        // N3 (22/12/2026): hàm máy chủ có chốt nghi trùng thì bản chụp có snap.dup { ok: tên ô "vẫn ghi", kind, amount, who, name }.
        // Ghi kho (26/12/2026): snap.dup { ok, hoi: lỗi -> câu hỏi, khong: câu báo khi chọn không ghi }.
        const dq = snap.dup || null, okKey = dq ? dq.ok : "dup_ok";
        if ((dq || snap.kind !== "rpc") && errCodeOf(er) === "HH86_NGHI_TRUNG" && !snap.body[okKey]) {
          // Codex 079417e..aa5488b mục 3: cảnh báo nghi trùng của lần ghi mà ô đã đóng (ô đang mở là lần ghi khác) đến muộn: không hiện cảnh
          // báo, không ghi pend[snap.key]; nơi gọi chỉ tải lại số. Kiểm cả trước khi hỏi và sau khi người dùng trả lời.
          if (!own()) { pendClearMine(snap); throw er; }
          const row = dupRowOf(er), cust = snap.ctx && findCustomer(snap.ctx.cid);
          const yes = dq && dq.hoi ? await askDup(null, true, null, null, dq.hoi(er)) : await askDup(row ? [dq ? Object.assign({}, row, { kind: dq.kind }) : row] : null, true, dq ? dq.name : cust ? cust.name : null, dq && dq.who);
          if (!own()) { pendClearMine(snap); throw er; }
          if (!yes) { pendClearMine(snap); throw dq && dq.khong ? Object.assign(userErr(...dq.khong), { hh86DupNo: true }) : dq ? dupNo(dq.kind, dq.amount) : dupNo(snap.table === "payments" && snap.body.is_deposit ? "deposit" : snap.table.replace(/s$/, ""), snap.body.amount); }
          snap.body = Object.assign({}, snap.body, { [okKey]: true });
          pend[snap.key] = snap;
          continue;
        }
        // Codex 0905f78..13d6053 mục 1: một lần gửi của mã này đã "chưa rõ" (có thể máy chủ đã ghi) thì lỗi chắc chắn của lần gửi lại
        // (ví dụ 57014 hết giờ, 500) chỉ nói về LẦN GỬI LẠI, không nói mã đó chưa ghi: giữ bản chụp (cùng mã), vẫn là "chưa rõ".
        // Chỉ lỗi nghiệp vụ của máy chủ (HH86_…, máy chủ kiểm SAU khi đã kiểm mã lần ghi) mới cho biết chắc mã đó chưa ghi.
        if (certainFail(er) && !(snap.unk && !errCodeOf(er))) pendClearMine(snap);
        else snap.unk = true;
        throw er;
      }
    }
  }
  const dupTime = er => { try { return clockText(JSON.parse(er.details).at); } catch (_) { return t("common.na"); } };   // giờ của dòng cũ trong lời hỏi nghi trùng
  const pendOf = key => (key && pend[key]) || null;
  // Công nợ của khách đọc thẳng từ máy chủ, đúng cách app và máy chủ tính (tổng còn nợ của các khoản còn nợ > 0).
  async function debtNow(cid) {
    const rows = await must(sb.from("receivable_balances").select("total_outstanding").eq("customer_id", cid).gt("total_outstanding", 0));
    if (!Array.isArray(rows)) throw new Error("unreadable");
    return rows.reduce((x, b) => x + Number(b.total_outstanding), 0);
  }
  // Các khoản gần nhất (số đã tải từ máy chủ) cho người dùng tự xem lần ghi chưa rõ đã có chưa: của khách (khoản thu, cọc, trừ cọc,
  // hoàn tiền), của đơn (chi phí, điều chỉnh, hủy việc giao), hoặc của tháng + loại chi phí.
  function recentRows(scope) {
    const out = [];
    if (!scope || !D) return out;
    if (scope.cid) {
      (D.payments || []).filter(p => p.customer_id === scope.cid).forEach(p => out.push({ at: p.created_at, amount: Number(p.amount), kind: p.is_deposit ? "deposit" : "payment", status: p.status }));
      (D.depositUses || []).filter(u => u.customer_id === scope.cid).forEach(u => out.push({ at: u.created_at, amount: Number(u.amount), kind: "deposit_use", status: u.status }));
      (D.refunds || []).filter(f => f.customer_id === scope.cid).forEach(f => out.push({ at: f.created_at, amount: Number(f.amount), kind: "refund", status: f.status }));
    }
    if (scope.orderId) {
      const f = findOrder(scope.orderId);
      if (f) {
        if (scope.direct && f.o.status === "delivered") out.push({ at: f.o.deliveredAt, amount: f.o.total, kind: "deliver", status: null });
        (f.o.expenses || []).forEach(e => out.push({ at: e.at, amount: e.amount, kind: "order_expense", status: null }));
        (f.o.adjustments || []).forEach(a => out.push({ at: a.at, amount: a.goods, kind: "adj:" + a.kind, status: a.status }));
        (f.o.reversals || []).forEach(r => out.push({ at: r.at, amount: null, kind: "rev:" + r.kind, status: r.status }));
      }
    }
    // Nợ đầu kỳ (21/12/2026): các khoản nợ đầu kỳ đã tải của khách đó (chỉ chủ thấy màn này).
    if (scope.opening) (od.rows || []).filter(r => r.customer_id === scope.opening)
      .forEach(r => out.push({ at: r.created_at, amount: Number(r.goods_amount), kind: "opening", status: null }));
    if (scope.ncc && nc.rowsOf === scope.ncc) (nc.rows || []).forEach(r => out.push({ at: r.created_at, amount: Math.abs(Number(r.amount)), kind: (r.for_id ? "nccbo:" : "ncc:") + r.kind, status: null }));
    if (scope.month) (D.monthlyExp || []).filter(e => String(e.month || "").slice(0, 7) === scope.month && String(e.category_id) === String(scope.cat))
      .forEach(e => out.push({ at: e.created_at, amount: Number(e.amount), kind: "monthly_expense", status: null }));
    return out.sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))).slice(0, 5);
  }
  const recentKind = k => k === "deliver" ? t("history.deliver") : k.startsWith("ncc:") ? t("ncc.k." + k.slice(4)) : k.startsWith("nccbo:") ? t("ncc.voidPrefix") + " " + t("ncc.k." + k.slice(6)) : k.startsWith("adj:") ? t("adj.kind." + k.slice(4)) : k.startsWith("rev:") ? t("rev.kind." + k.slice(4)) : dupKind(k);
  function recentHtml(scope) {
    const rows = recentRows(scope);
    return `<p class="small"><b>${esc(t("pend.recentHead"))}</b></p>${rows.length ? `<ul class="small pend-recent">${rows.map(r =>
      `<li>${esc(t("pend.recentRow", { time: clockText(r.at), kind: recentKind(r.kind), amount: r.amount === null ? "" : money(r.amount), status: dupStatus(r.status) }).replace(/ · $/, ""))}</li>`).join("")}</ul>`
      : `<p class="small muted">${esc(t("pend.recentNone"))}</p>`}`;
  }
  // Thanh khóa: lời báo, nội dung đã gửi (bản chụp), hai nút. Mọi ô nhập, nút khác trong vùng bị khóa (đánh dấu để mở lại đúng ô đó).
  function pendBarHtml(snap, busy) {
    return `<div class="pend-bar warning" data-pend-bar="${esc(snap.key)}">
      <p class="small"><b>${esc(t("pend.title"))}</b></p>
      <ul class="small pend-view">${(snap.view || []).map(([k, v]) => `<li>${esc(t(k, { v }))}</li>`).join("")}</ul>
      ${snap.scope ? recentHtml(snap.scope) : ""}
      <div class="stack"><button type="button" class="primary big" data-pend-resend="${esc(snap.key)}"${busy ? " disabled" : ""}>${esc(t(busy ? "pend.sending" : "pend.resend"))}</button>
      <button type="button" class="secondary" data-pend-close="${esc(snap.key)}"${busy ? " disabled" : ""}>${esc(t("pend.close"))}</button></div></div>`;
  }
  function pendLock(area, snap, busy, before) {
    if (!area) return;
    area.querySelectorAll("[data-pend-bar]").forEach(b => b.remove());
    const at = before || area.querySelector(".sheet-head + *") || area.firstElementChild;
    const box = document.createElement("div"); box.innerHTML = pendBarHtml(snap, busy);
    const bar = box.firstElementChild;
    if (at && at.parentNode) at.parentNode.insertBefore(bar, at); else area.appendChild(bar);
    area.querySelectorAll("input, select, textarea, button").forEach(el => {
      if (el.closest("[data-pend-bar]")) return;
      if (!el.disabled) { el.disabled = true; el.setAttribute("data-pend-dis", ""); }
    });
    Object.entries(snap.vals || {}).forEach(([id, x]) => {
      const e = document.getElementById(id); if (!e || !area.contains(e)) return;
      if (e.classList.contains("method-pick")) { setMethod(id, x.v); e.querySelectorAll("button").forEach(b => { if (!b.disabled) { b.disabled = true; b.setAttribute("data-pend-dis", ""); } }); return; }
      if (e.tagName === "SELECT" && ![...e.options].some(o => o.value === x.v)) e.add(new Option(x.label || x.v, x.v));
      e.value = x.v;
    });
  }
  function pendUnlock(area) {
    if (!area) return;
    area.querySelectorAll("[data-pend-bar]").forEach(b => b.remove());
    area.querySelectorAll("[data-pend-dis]").forEach(el => { el.disabled = false; el.removeAttribute("data-pend-dis"); });
  }
  const PEND = {};   // cách hiện, gửi lại, đóng của từng loại ô: pay, duse, refund, mx, oform
  // Ô ghi tiền (khoản trả / cọc, trừ cọc, hoàn tiền) có chung cách xử lý.
  function moneyPend(dlg, cfg) {
    const errEl = () => $(dlg + "-error"), saveEl = () => $(dlg + "-save");
    const h = {
      show(snap, msg) {
        if (!findCustomer(snap.ctx.cid)) return false;
        cfg.fill(snap);
        $(dlg).dataset.reqId = snap.body.req_id;   // ô đang giữ đúng lần ghi này (fill có thể đã cấp mã mới cho ô)
        $(dlg).dataset.soDu = String(snap.body.so_du_luc_mo);   // và số dư lúc mở ô của lần ghi này (fill đã đọc số hiện tại)
        if (snap.body.coc_con_luc_mo !== undefined && snap.body.coc_con_luc_mo !== null && snap.body.payment_id) {   // hoàn từ cọc: số cọc lúc mở ô của lần ghi này
          const m = JSON.parse($(dlg).dataset.coc || "{}"); m[snap.body.payment_id] = snap.body.coc_con_luc_mo; $(dlg).dataset.coc = JSON.stringify(m);
        }
        $(dlg).dataset.pendKey = snap.key;
        pendLock($(dlg).querySelector("form"), snap, false);
        errEl().textContent = msg || snap.msg || t("pend.title"); errEl().hidden = false;
        $(dlg).hidden = false;
        return true;
      },
      async run(snap, resend) {
        saveEl().disabled = true;
        if (resend) pendLock($(dlg).querySelector("form"), snap, true);
        // Codex e033447..079417e mục 1: ô này còn là ô của lần ghi này không (đóng ô rồi mở ô mới thì ô có mã lần ghi khác). Phản hồi muộn
        // của lần ghi cũ không được mở khóa, cấp mã mới hay đóng ô của lần ghi mới: chỉ tải lại số.
        const own = () => $(dlg).dataset.reqId === snap.body.req_id;
        // Người dùng đã rời ô của lần ghi này: đã mở ô mới (mã khác), hoặc đã đóng ô rồi sang hồ sơ / ô khác (Codex 785524d..0ce183f lỗi 1).
        let at = false;
        const say = (status, msg, opt) => { if (ended(w, status)) tell(cid, msg, Object.assign({ name, w }, opt)); };
        const sayLate = (status, msg) => { if (ended(w, status)) tellLate(cid, msg, name, w); };   // số nợ cũ đã ẩn hoặc khách không ở trước mặt
        const cid = snap.ctx.cid, name = nameOf(cid), w = sent("tien:" + snap.body.req_id, "", snap.body.req_id), ofAmount = m => t("late.ofAmount", { amount: money(snap.ctx.amount), msg: m }), left = () => !own() || ($(dlg).hidden && !inFront(cid));
        try {
          // Codex aa5488b..6731abf lỗi 5: cảnh báo nghi trùng đến muộn chỉ hiện (và chỉ gửi dup_ok) khi ô còn MỞ và đúng mã lần ghi này.
          // Ô đã đóng (bấm Hủy, mã vẫn giữ) thì không hỏi, không gửi lại.
          const res = await pendSend(snap, resend, () => own() && !$(dlg).hidden);
          if (own()) {
            pendUnlock($(dlg).querySelector("form")); delete $(dlg).dataset.pendKey;
            if (!$(dlg).hidden) at = state.screen;
            $(dlg).hidden = true;
          } else pendClearMine(snap);
          const x = cfg.doneText(snap, res), st = res && res.status === "rejected" ? "failed" : "ok";
          // Máy chủ trả lần ghi cũ ĐÃ BỊ TỪ CHỐI: tải lại không được cũng phải nói là bị từ chối (Codex 3f8d9da..e80de0e lỗi 4).
          if (await reloadAll(res && res.status === "rejected" ? { text: x.late } : undefined)) say(st, x.msg(findCustomer(cid)), { late: x.late, bal: x.bal, own: at });
          else if (left()) sayLate(st, x.late);   // số cũ đã ẩn, thanh lỗi chung không nêu khách nào
        } catch (er) {
          if (er instanceof StaleSession) return;
          // Phản hồi của lần ghi mà người dùng đã rời ô: bỏ bản chụp của ĐÚNG mã này, tải lại số, báo trên thanh; không đụng ô, hồ sơ đang mở.
          if (left()) {
            const unknown = pendMine(snap) || !(certainFail(er) || (er && er.hh86DupNo));
            pendClearMine(snap);
            sayLate(unknown ? "unknown" : "failed", unknown ? cfg.unknownText(snap) : er && er.hh86DupNo ? er.message
              : errCodeOf(er) === "HH86_NGHI_TRUNG" ? t("dup.lateClosed", { name, amount: money(snap.ctx.amount) })
              : ofAmount(errCodeOf(er) === "HH86_SO_DU_DOI" ? t("write.balanceChanged") : cfg.failedText(snap, er)));
            reloadAll({ status: unknown ? "unknown" : "failed", error: er, text: er && er.hh86DupNo ? er.message : null });
            return;
          }
          if (pendMine(snap)) {
            snap.msg = resend ? t("pend.stillUnknown") : cfg.unknownText(snap) + " " + t("pend.lockedTail");
            pend[snap.key] = snap; pendSave();
            h.show(snap, snap.msg);
            reconcileMoney(er, cid);
          } else if ($(dlg).hidden && errCodeOf(er) === "HH86_NGHI_TRUNG") {
            // Ô đã đóng khi máy chủ báo nghi trùng: không hỏi, không ghi gì; ô về trạng thái trống, tải lại số. Hồ sơ khách đó đang mở thì báo.
            pendUnlock($(dlg).querySelector("form")); delete $(dlg).dataset.pendKey;
            $(dlg).dataset.reqId = newReqId();
            saveEl().disabled = false; cfg.idle && cfg.idle(snap);
            await reloadAll({ status: "failed", error: er });
            say("failed", t("dup.lateClosed", { name, amount: money(snap.ctx.amount) }));
          } else if (errCodeOf(er) === "HH86_SO_DU_DOI") {
            // Số dư lúc mở ô đã cũ (máy chủ không ghi gì): bỏ bản chụp (đã bỏ ở pendSend), đóng ô, tải lại công nợ, báo mở lại ô.
            pendUnlock($(dlg).querySelector("form")); delete $(dlg).dataset.pendKey;
            $(dlg).dataset.reqId = newReqId();
            saveEl().disabled = false; cfg.idle && cfg.idle(snap);
            $(dlg).hidden = true; at = state.screen;
            await reloadAll({ status: "failed", error: er });
            say("failed", t("write.balanceChanged"), { own: at, late: ofAmount(t("write.balanceChanged")) });
          } else if (er && er.hh86DupNo) {
            // "Không ghi": đóng ô, báo ở hồ sơ khách. Không giữ số đã nhập để bấm lưu lại.
            pendUnlock($(dlg).querySelector("form")); delete $(dlg).dataset.pendKey;
            $(dlg).dataset.reqId = newReqId();
            saveEl().disabled = false; cfg.idle && cfg.idle(snap);
            $(dlg).hidden = true;
            say("failed", er.message, { own: true });
          } else {
            pendUnlock($(dlg).querySelector("form")); delete $(dlg).dataset.pendKey;
            $(dlg).dataset.reqId = newReqId();   // thất bại chắc chắn: lần sau là lần ghi mới
            if ($(dlg).hidden) say("failed", cfg.failedText(snap, er), { late: ofAmount(cfg.failedText(snap, er)) });   // ô đã đóng (Quay lại): báo trong hồ sơ
            errEl().textContent = cfg.failedText(snap, er); errEl().hidden = false;
            saveEl().disabled = false; cfg.idle && cfg.idle(snap);
            checkMoved();   // số dư đổi trong lúc lần ghi này đang gửi
          }
        }
      },
      async close(snap) {
        pendClear(snap.key);   // đóng ô: bản chụp và mã lần ghi mất (không lưu đâu cả)
        pendUnlock($(dlg).querySelector("form")); delete $(dlg).dataset.pendKey;
        $(dlg).hidden = true;
        const name = nameOf(snap.ctx.cid), at = state.screen, w = sent("tien:" + snap.body.req_id, "", snap.body.req_id);
        // Chỉ nói "Đã tải lại số mới" khi tải lại được thật (Codex 3f8d9da..e80de0e lỗi 5); không được thì số đang ẩn, nhắc trên thanh khoản nào chưa rõ.
        const fresh = await reloadAll({ text: cfg.unknownText(snap) });
        if (!ended(w, "unknown")) return;
        if (!fresh) tellLate(snap.ctx.cid, cfg.unknownText(snap), name, w);
        else tell(snap.ctx.cid, t("pend.checkSheet"), { name, own: at, w, late: t("late.ofAmount", { amount: money(snap.ctx.amount), msg: t("pend.checkSheet") }) });
      },
    };
    PEND[dlg] = h;
    return h;
  }
  // Chưa rõ: tải lại để hồ sơ khách có số mới (đối chiếu); trong lúc đó các nút ghi tiền khác giữ khóa. Ô đang khóa vẫn khóa.
  // Codex 0ce183f..3f8d9da lỗi 4: lượt đối chiếu có thể hỏng (mất mạng); khi đó MỌI lượt tải lại thành công sau đó, dù do việc khác gọi, đều kết thúc
  // đối chiếu (endReconcile, gọi trong reloadAll). Lượt tải bắt đầu trước lần ghi chưa rõ không tính: reloadAll chỉ nhận lượt mới nhất.
  const reconcileFor = new Set();   // các khách đang chờ đối chiếu
  let reconciling = false;
  const lockIfReconciling = (saveId, errId) => {
    if (!reconciling) return;
    $(saveId).disabled = true;
    if (errId) { $(errId).textContent = t("write.reconciling"); $(errId).hidden = false; }
  };
  function reconcileMoney(er, cid) {
    reconciling = true; reconcileFor.add(cid);
    reloadAll({ status: "unknown", error: er });
  }
  function endReconcile() {
    if (!reconciling) return;
    reconciling = false;
    const done = new Set(reconcileFor); reconcileFor.clear();
    refreshMoneyDialogs(done);
  }
  // Đối chiếu xong (Codex 079417e..aa5488b mục 1: không vẽ lại ô, không gọi lại openPay / openDuse / openRefund):
  // - ô đang có lần ghi chờ (chưa rõ): giữ nguyên bản chụp, mã và khóa; chỉ vẽ lại thanh khóa (các khoản gần nhất) và lời báo;
  // - ô có lần ghi đang gửi: không đụng;
  // - ô không có lần ghi nào (mở trong lúc đối chiếu, nút ghi đang khóa), của ĐÚNG khách vừa đối chiếu: đóng, báo ở hồ sơ khách; mở lại
  //   thì ô tự điền theo số mới. Của khách khác (Codex 785524d..0ce183f lỗi 1): giữ nguyên ô và số đang gõ, chỉ mở khóa nút ghi.
  function refreshMoneyDialogs(done) {   // done: các khách vừa đối chiếu xong
    for (const dlg of ["pay", "duse", "refund"]) {
      if ($(dlg).hidden) continue;
      const snap = pendOf($(dlg).dataset.pendKey);
      if (snap) {   // chỉ vẽ lại thanh khóa (các khoản gần nhất theo số mới), giữ nguyên ô và mã lần ghi
        if (!snap.flying) pendLock($(dlg).querySelector("form"), snap, false);
        $(dlg + "-error").textContent = t("pend.reconciled"); $(dlg + "-error").hidden = false; continue;
      }
      if (dlgBusy(dlg)) continue;
      const cid = $(dlg).dataset.id;
      if (!done.has(cid)) { $(dlg + "-save").disabled = false; if ($(dlg + "-error").textContent === t("write.reconciling")) $(dlg + "-error").hidden = true; checkMoved(); continue; }
      $(dlg).hidden = true;
      tell(cid, t("write.reconciledClosed"));
    }
  }
  // Codex 785524d..0ce183f lỗi 4: ô ghi tiền đang mở (chưa gửi gì) mà số dư của khách đã đổi so với lúc mở ô: báo trong ô đổi từ bao nhiêu
  // sang bao nhiêu, khóa nút ghi, yêu cầu mở lại ô. KHÔNG đổi số đang gõ, số dư lúc mở ô (so_du_luc_mo) hay mã lần ghi. Máy chủ vẫn là nơi
  // chặn cuối cùng (HH86_SO_DU_DOI). So đúng số mà máy chủ sẽ so: khoản trả, trừ cọc: công nợ; cọc, hoàn tiền: tiền trả trước; hoàn từ
  // cọc: thêm số còn lại của khoản cọc đã chọn.
  function movedText(dlg) {
    const box = $(dlg), c = findCustomer(box.dataset.id);
    if (!c) return t("write.balanceChanged");
    const credit = dlg === "refund" || (dlg === "pay" && box.dataset.mode === "deposit"), now = credit ? c.credit : c.debt, was = Number(box.dataset.soDu);
    if (now !== was) return t(credit ? "moved.credit" : "moved.debt", { name: c.name, from: money(was), to: money(now) });
    if (dlg === "refund") {
      const pid = $("refund-from").value, m = JSON.parse(box.dataset.coc || "{}");
      if (Object.prototype.hasOwnProperty.call(m, pid)) {
        const d = depositsOf(c.id).find(x => x.paymentId === pid), left = d ? Math.max(0, d.held - d.pending) : 0;
        if (left !== Number(m[pid])) return t("moved.deposit", { name: c.name, from: money(Number(m[pid])), to: money(left) });
      }
    }
    return "";
  }
  function setMoved(dlg, msg) { $(dlg + "-moved").textContent = msg; $(dlg + "-moved").hidden = !msg; $(dlg).dataset.moved = msg ? "1" : ""; }
  function checkMoved() {
    for (const dlg of ["pay", "duse", "refund"]) {
      if ($(dlg).hidden || pendOf($(dlg).dataset.pendKey) || dlgBusy(dlg)) continue;   // có lần ghi đang gửi / chưa rõ: gửi lại đúng nội dung cũ
      const had = !!$(dlg).dataset.moved, msg = movedText(dlg);
      setMoved(dlg, msg);
      if (msg) $(dlg + "-save").disabled = true;
      else if (had && !reconciling) $(dlg + "-save").disabled = false;
    }
  }
  // Hai nút của thanh khóa (mọi ô). Bắt ở pha bắt sớm để các trình xử lý của từng ô không chạy (ô đang khóa).
  document.addEventListener("click", e => {
    const rs = e.target.closest("[data-pend-resend]"), cl = e.target.closest("[data-pend-close]");
    const b = rs || cl; if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.disabled) return;
    const snap = pendOf(b.dataset.pendResend || b.dataset.pendClose);
    if (!snap || !PEND[snap.dlg]) return;
    if (rs) PEND[snap.dlg].run(snap, true);
    else PEND[snap.dlg].close(snap);
  }, true);
  function reloadFailedText(write, er) {
    const st = (write && write.status) || "ok";
    if (write && write.text) return write.text + " " + t("app.reloadFailedTail");
    if (st === "none") return t("app.reloadFailedTail");   // lượt này không đi sau lần ghi nào (chỉ kiểm lại số dư)
    if (st === "failed") return t("app.reloadFailedWriteFailed", { reason: reason(write.error) });
    if (st === "unknown") return t("app.reloadFailedWriteUnknown", { reason: reasonPartial(write.error) });
    return t("app.reloadFailed");
  }
  // write: kết quả của lần ghi ngay trước lượt tải này, để tải lại không được thì báo đúng (Codex 0ce183f..3f8d9da lỗi 3). Bỏ trống nghĩa là ĐÃ GHI
  // ĐƯỢC. Ghi hỏng, chưa rõ, hoặc không ghi gì thì PHẢI truyền: { status: "failed" | "unknown", error }, { status: "none" } hoặc { text } (câu báo đã có sẵn).
  // Đã rời phiên (đăng xuất, khóa màn, mất phiên) trong lúc tải: màn hình và dữ liệu đã bị xóa, trang sắp tải lại. Trả lời hứa không bao giờ
  // xong, nên mọi việc nối sau reloadAll (.then, await) dừng tại đó, không vẽ vào màn đã xóa (Codex 06f4f03..7b50231 lỗi 7).
  const goneForever = () => new Promise(() => {});
  // Các bảng được đọc lần lượt, nên một lần ghi xong GIỮA lượt tải có thể không nằm trong bảng đã đọc trước đó; gán D = N lúc đó là đè lại số cũ mà không
  // ai biết. Vì vậy (Antigravity 910b12d mục 1, 24/12/2026): có lần ghi nào vừa trả lời trong lúc tải (wrote đổi) thì ĐỌC LẠI rồi mới gán.
  function reloadAll(write) {
    const my = ++reloadSeq, ep = epoch;
    if (!D) return goneForever();
    const run = (async () => {
      let N, at;
      try { do { at = wrote; N = await loadData(); } while (at !== wrote && ep === epoch && my === reloadSeq); }
      catch (er) {
        if (ep !== epoch || er instanceof StaleSession) return goneForever();
        if (my !== reloadSeq) return reloadLatest;
        staleData = true;
        document.body.classList.add("stale-data");
        $("data-error").innerHTML = `${esc(reloadFailedText(write))} <span class="small">(${esc(write && write.status === "unknown" ? reasonPartial(er) : write && write.status === "none" && reason(er) === t("error.unknown") ? t("app.reloadNoReply") : reason(er))})</span> <button type="button" class="secondary" data-reload-page>${esc(t("app.reloadPage"))}</button>`;
        $("data-error").hidden = false;
        return false;
      }
      if (ep !== epoch) return goneForever();
      if (my !== reloadSeq) return reloadLatest;
      D = N; loadedSeq = my;
      if (staleData) { staleData = false; document.body.classList.remove("stale-data"); }
      $("data-error").hidden = true;
      syncOrder();
      renderFilters(); renderCustomers(); refreshSheet(); endReconcile(); checkMoved(); renderTabCounts(); lotFresh(); oformFresh();
      keepFocus(() => {
        if (state.screen === "today") renderToday();
        if (state.screen === "report") renderReport();
        if (state.screen === "recon") reconAgain();
      });
      care.load(); if (!$("sheet").hidden) stockRead();
      return true;
    })();
    reloadLatest = run;
    return run;
  }

  // ---------- Màn Hôm nay (phần 1): Gọi, Đã nhắc, Hẹn ngày, Ghi phản hồi ----------
  const CONTACT_COLS = "id, customer_id, contacted_at, task_group, action, channel, response_code, customer_said, next_step, call_back_on, promised_pay_on, outcome, lost_reason, created_by";
  const CONTACT_NEED = ["id", "customer_id", "contacted_at", "task_group", "action", "channel", "response_code?", "customer_said?", "next_step?",
    "call_back_on?", "promised_pay_on?", "outcome?", "lost_reason?", "created_by?"];
  const GROUPS = ["debt", "buy", "care"];
  const CHANNELS = ["call", "zalo", "facebook", "shop"];
  const RESP = { debt: ["d1", "d2", "d3", "d4", "d5", "d6"], buy: ["b1", "b2", "b3", "b4", "b5", "b6"], care: ["c1", "c2", "c3", "c4", "c5", "c6"] };
  // Chỉ hiện N việc gấp nhất (mặc định 10, chủ đổi trong Cài đặt), có nút "Xem thêm" (bản mẫu v4.1).
  const todayLimit = () => (D && D.todayLimit) || 10;
  const todayState = { group: "all", open: null, showHidden: false, notice: "", by: null, shown: 10, confirmDeliver: null };
  const whoName = id => (D.names && D.names[id]) || t("common.na");
  // Kế toán chỉ ghi được liên hệ nhóm công nợ (máy chủ cũng chặn).
  const canWriteGroup = g => me && (me.role === "owner" || me.role === "sales" || (me.role === "accountant" && g === "debt"));
  // Lý do việc trên màn Hôm nay. Tên riêng, không trùng reasonText(code, note) của lý do hủy/trả (lỗi "rcode.[object Object]", sửa 11/12/2026).
  function taskReasonText(r) {
    if (r.why === "promised") return r.late > 0 ? t("reason.promisedLate", { date: fmtDate(r.date), n: r.late }) : t("reason.promised", { date: fmtDate(r.date) });
    if (r.why === "overdue") return t("reason.overdue", { n: r.days });
    if (r.why === "callback") return t("reason.callback", { date: fmtDate(r.date) });
    if (r.why === "rebuy") return t("reason.rebuy", { date: fmtDate(r.next) });
    if (r.why === "longAgo") return t("reason.longAgo", { n: r.days });
    return t("reason." + r.why);
  }
  function tasksNow() { return L.todayTasks(D, D.contacts, D.hideDays, D.longAgoPct); }
  function taskRow(x, hiddenRow) {
    const c = x.c, open = todayState.open === c.id && !hiddenRow, ci = x.info;
    const tel = telOf(c.phone) ? `<a class="btn-call" href="tel:${esc(telOf(c.phone))}" data-callnum>${t("today.call")}</a>` : `<span class="muted small">${t("today.noPhone")}</span>`;
    const last = ci.last ? `<div class="small muted">${t("today.lastContact", { date: fmtDate(ci.lastDate), who: esc(whoName(ci.last.created_by)) })}</div>` : "";
    const can = canWriteGroup(x.group);
    return `<li class="task${open ? " open" : ""}" data-task="${esc(c.id)}" data-g="${x.group}">
      <div class="task-main" data-toggle tabindex="0">
        <div class="task-top"><span class="card-name">${esc(c.name)}${isWide() && c.phone ? `<span class="tel-wide">${esc(c.phone)}</span>` : ""}</span>${c.debt > 0 ? `<b class="money debt">${money(c.debt)}</b>` : ""}</div>
        <div class="small">${x.reasons.map(r => taskReasonText(r)).map(esc).join(" · ")}</div>${last}
      </div>
      ${hiddenRow ? "" : `<div class="task-actions">${tel}${can ? `<button type="button" class="secondary" data-remind>${t("today.reminded")}</button>` : ""}</div>`}
      ${open ? `<div class="task-more">
        ${can ? `<button type="button" class="secondary" data-schedule>${t("today.schedule")}</button>
        <button type="button" class="secondary" data-respond>${t("today.respond")}</button>` : ""}
        <button type="button" class="link" data-profile>${t("today.profile")}</button></div>` : ""}
    </li>`;
  }
  // ---------- Phần 1 bù: 3 con số đầu màn, Đơn cần giao, bảng xem chi tiết ----------
  const promiseOf = cid => L.contactInfo(L.customerContacts(D.contacts || [], cid)).promise;
  function renderKpis(tk) {
    const col = L.todayCollect(D, D.balances, promiseOf), debt = L.debtSchedule(D, D.balances, promiseOf);
    const by = g => tk.active.filter(x => x.group === g).length;
    $("today-kpis").innerHTML = `
      <button type="button" class="kpi" data-kpi="collect"><span class="kpi-label">${t("today.kpi.collect")}</span>
        <span class="kpi-num${col.total ? " debt" : ""}">${money(col.total)}</span><span class="small muted">${t("today.kpi.collectSub", { n: col.rows.length })}</span></button>
      <div class="kpi"><span class="kpi-label">${t("today.kpi.call")}</span><span class="kpi-num">${nf.format(tk.active.length)}</span>
        <span class="kpi-split">${GROUPS.map(g => `<button type="button" class="kpi-g${todayState.group === g ? " active" : ""}" data-tg="${g}"><span>${t("group.short." + g)}</span><b>${by(g)}</b></button>`).join("")}</span>
        <span class="small muted">${t("today.kpi.callSub", { done: tk.doneToday, hidden: tk.hidden.length })}</span></div>
      <button type="button" class="kpi kpi-wide" data-kpi="debt"><span class="kpi-label">${t("today.kpi.debt")}</span>
        <span class="kpi-num">${money(debt.total)}</span><span class="small muted">${t("today.kpi.debtSub", { n: debt.rows.length, week: money(debt.week) })}</span></button>`;
  }
  function renderDeliveries() {
    const list = L.deliveriesDue(D);
    $("today-deliver").hidden = !list.length;
    if (!list.length) { $("today-deliver").innerHTML = ""; return; }
    $("today-deliver").innerHTML = `<div class="block-title">${t("today.deliveries")} <span class="count">${list.length}</span></div>
      <ul class="tasks">${list.map(({ c, o }) => {
        const late = o.deliveryOn && o.deliveryOn < D.today, confirm = todayState.confirmDeliver === o.id;
        const when = !o.deliveryOn ? t("common.na") : late ? t("today.deliverLate", { date: fmtDate(o.deliveryOn) })
          : o.deliveryOn === D.today ? t("today.deliverToday") : t("today.deliverOn", { date: fmtDate(o.deliveryOn) });
        return `<li class="task" data-dorder="${esc(o.id)}" data-dcust="${esc(c.id)}">
          <div class="task-main" data-dprofile tabindex="0"><div class="task-top"><span class="card-name">${esc(c.name)}</span><b class="money">${money(o.total)}</b></div>
          <div class="small${late ? " warn-text" : ""}">${t("history.order", { no: o.no })} · ${when}${o.cancelRequestedAt ? " · " + t("today.cancelAsked") : ""}${depositOfOrder(o.id) > 0 ? " · " + t("dep.onOrderShort", { amount: money(depositOfOrder(o.id)) }) : ""}</div></div>
          <div class="task-actions"><button type="button" class="${confirm ? "primary" : "secondary"}" data-ddeliver${todayDelivering.has(o.id) ? " disabled" : ""}>${t(confirm ? "history.deliverConfirm" : "history.deliver")}</button></div></li>`;
      }).join("")}</ul>`;
  }
  const todayDelivering = new Set();   // đơn đang chờ máy chủ xác nhận Đã giao: khóa nút của đúng đơn đó
  async function deliverFromToday(cid, oid) {
    const c = findCustomer(cid), o = c && c.orders.find(x => x.id === oid);
    if (!o || todayDelivering.has(oid)) return;
    if (todayState.confirmDeliver !== oid) { todayState.confirmDeliver = oid; todayState.giaoGoc = gocOf(o, GIAO_GOC); renderDeliveries(); return; }
    const goc = todayState.giaoGoc, moved = deliverMoved(goc, o);
    todayState.confirmDeliver = null;
    if (moved) { tellToday(cid, moved); return void renderDeliveries(); }
    todayDelivering.add(oid); renderDeliveries();
    const w = sent("don:" + oid, t("late.what.deliver", { no: o.no }));
    try {
      await mustW(sb.from("orders").update({ status: "delivered", so_goc: goc.raw }).eq("id", oid).select("id").single());
      await reloadAll();
      if (!D) return;
      if (ended(w, "ok")) tellToday(cid, deliveredText(oid, o), { w, late: deliveredLate(oid, o) });
    } catch (er) {
      if (er instanceof StaleSession) return;
      const st = writeStatusOf(er), msg = gocRefused(er) ? await deliverRefused(goc, o) : failText("history.deliverFailed", er), late = t("late.ofOrder", { no: o.no, msg });
      if (!ended(w, st)) return;
      tellToday(cid, st === "unknown" ? late : msg, { w, late });
      if (st === "unknown") await unsureReload(cid, late, c.name, w, er);
    } finally { todayDelivering.delete(oid); if (D && state.screen === "today") renderDeliveries(); }
  }
  function openDetail(kind) {
    $("tdetail").dataset.kind = kind;
    const name = cid => { const c = findCustomer(cid); return c ? c.name : t("common.na"); };
    let title, total, rows, note;
    if (kind === "collect") {
      const r = L.todayCollect(D, D.balances, promiseOf);
      title = t("detail.tcollect", { date: fmtDate(D.today) }); total = r.total; note = t("detail.tcollectNote");
      rows = r.rows.map(x => ({ cid: x.cid, amount: x.amount, sub: x.promisedToday ? t("detail.tcollectPromised")
        : [x.overCount ? t("detail.tcollectOver", { n: x.overCount, due: fmtDate(x.firstDue), days: L.daysBetween(x.firstDue, D.today) }) : "", x.dueCount ? t("detail.tcollectDue", { n: x.dueCount }) : ""].filter(Boolean).join(" · ") }));
    } else {
      const r = L.debtSchedule(D, D.balances, promiseOf);
      title = t("detail.tdebt", { date: fmtDate(D.today) }); total = r.total; note = t("detail.tdebtNote");
      rows = r.rows.map(x => {
        const when = x.days < 0 ? t("detail.tdebtLate", { n: -x.days }) : x.days === 0 ? t("detail.tdebtToday") : t("detail.tdebtIn", { n: x.days });
        return { cid: x.cid, amount: x.debt, sub: t(x.promised ? "detail.tdebtPromised" : "detail.tdebtDue", { date: fmtDate(x.payOn), when })
          + " · " + t("detail.tdebtCount", { n: x.count }) };
      });
    }
    $("tdetail-body").innerHTML = `<div class="sheet-head"><strong>${esc(title)}</strong><button type="button" class="link" data-tclose>${t("customers.close")}</button></div>
      <p class="row"><span>${t("detail.total", { n: rows.length })}</span> <b class="money">${money(total)}</b></p>
      <ul class="cards compact">${rows.length ? rows.map(x => `<li class="card" data-tcust="${esc(x.cid)}" tabindex="0">
        <div class="card-top"><span class="card-name">${esc(name(x.cid))}</span><b class="money debt">${money(x.amount)}</b></div>
        <div class="card-sub">${esc(x.sub)}</div></li>`).join("") : `<li class="muted small">${t("detail.empty")}</li>`}</ul>
      <p class="muted small">${esc(note)}</p>`;
    $("tdetail").hidden = false;
  }
  // Số nhỏ cạnh mục Hôm nay: việc chờ duyệt (cam) và khách cần gọi (xám). Cùng nguồn với màn Hôm nay, chỉ hiển thị.
  function renderTabCounts() {
    const el = $("tab-counts"); if (!el || !D) return;
    const one = (n, cls, key) => n ? `<span class="tab-n ${cls}" role="img" title="${esc(t(key, { n }))}" aria-label="${esc(t(key, { n }))}">${n > 99 ? "99+" : n}</span>` : "";
    el.innerHTML = one(pendingItems().length, "ap", "nav.toApprove") + one(tasksNow().active.length, "call", "nav.toCall");
  }
  function renderToday() {
    const tk = tasksNow();
    renderTabCounts();
    const count = g => tk.active.filter(x => x.group === g).length;
    $("today-date").textContent = t("today.date", { date: fmtDate(D.today) }) + " · " + t("today.doneToday", { n: tk.doneToday });
    $("today-groups").innerHTML = [`<button type="button" class="chip${todayState.group === "all" ? " active" : ""}" data-tg="all">${t("today.all")} <span class="count">${tk.active.length}</span></button>`]
      .concat(GROUPS.map(g => `<button type="button" class="chip${todayState.group === g ? " active" : ""}" data-tg="${g}">${t("group." + g)} <span class="count">${count(g)}</span></button>`)).join("");
    const list = tk.active.filter(x => todayState.group === "all" || x.group === todayState.group);
    // Thứ tự hiện: theo nhóm (công nợ, đến thời điểm mua, khách mới), trong nhóm theo mức gấp. Chỉ hiện todayState.shown việc đầu.
    const ordered = (todayState.group === "all" ? GROUPS : [todayState.group]).flatMap(g => list.filter(x => x.group === g));
    const shown = ordered.slice(0, todayState.shown), rest = ordered.length - shown.length;
    const sections = (todayState.group === "all" ? GROUPS : [todayState.group]).map(g => {
      const rows = shown.filter(x => x.group === g), all = list.filter(x => x.group === g).length;
      if (!rows.length) return todayState.group === "all" ? "" : `<li class="muted small">${t("today.empty")}</li>`;
      return `<li class="sect-head"><b>${t("group." + g)}</b><span>${all}</span></li>` + rows.map(x => taskRow(x, false)).join("");
    }).join("");
    $("today-list").innerHTML = sections || `<li class="muted small">${t("today.empty")}</li>`;
    $("today-more").hidden = rest <= 0;
    if (rest > 0) $("today-more").textContent = t("today.more", { n: Math.min(rest, todayLimit()), left: rest });
    $("today-less").hidden = todayState.shown <= todayLimit();
    renderKpis(tk);
    renderDeliveries();
    renderTodayMonthly();
    $("today-notice").hidden = !todayState.notice;
    $("today-notice").textContent = todayState.notice;
    const h = tk.hidden.length;
    $("today-hidden-line").hidden = !h;
    $("today-hidden-line").textContent = (D.hideDays ? t("today.hiddenLine", { n: h, d: D.hideDays }) : t("today.hiddenLineZero", { n: h }))
      + " · " + t(todayState.showHidden ? "today.hideHidden" : "today.showHidden");
    $("today-hidden").hidden = !(h && todayState.showHidden);
    $("today-hidden").innerHTML = h && todayState.showHidden ? `<li class="sect-head"><b>${t("today.hiddenTitle")}</b><span>${h}</span></li>` + tk.hidden.map(x => taskRow(x, true)).join("") : "";
    renderApprovals();
    $("today-settings").hidden = !(me && me.role === "owner");
    renderTodayRecon();
  }
  async function addContact(row) {
    // Codex 2316084..0785853 lỗi 5: chỉ đòi các cột NOT NULL của bảng contacts (migration phan1_lan_lien_he); cột được phép trống
    // (lời khách, bước tiếp, ngày hẹn…) phải có trong kết quả nhưng null là bình thường, không phải "chưa rõ".
    const saved = await addOnce("contacts:" + row.customer_id + ":" + row.action, "contacts", row, CONTACT_COLS, CONTACT_NEED, CONTACT_COLS);
    // Lượt tải vừa xong có thể đã đọc thấy dòng này trước khi phản hồi về: không thêm lần hai.
    if (!D.contacts.some(x => x.id === saved.id)) D.contacts.unshift(saved);
    return saved;
  }
  async function remindNow(id, group) {
    if (state.busy) return;
    const c = findCustomer(id);
    state.busy = true;
    const w = sent("lh:" + newReqId(), "");
    try {
      await addContact({ customer_id: id, task_group: group, action: "reminded", channel: "call" });
      contactDone(id, D.hideDays ? t("today.remindedDone", { name: c.name, d: D.hideDays }) : t("today.remindedDoneZero", { name: c.name }), w);
    } catch (er) { if (er instanceof StaleSession) return; await contactFailed(id, er, w); }
    finally { state.busy = false; renderTotals(); }   // nút Lưu đơn khóa theo state.busy: mở lại đúng lúc (Codex a073733..dbd7a88 lỗi 5)
  }
  // Lần liên hệ không ghi được, hoặc chưa rõ (tải lại để xem trong hồ sơ đã có chưa). still: ô còn mở thì báo trong ô, trả false nếu ô đã đóng.
  async function contactFailed(id, er, w, still) {
    const msg = failText("contact.failed", er), who = unsure(er) ? t("late.who", { name: nameOf(id) }) + " " : "";
    ended(w, writeStatusOf(er));
    if (!still || !still(msg)) tellToday(id, who + msg, { w, late: msg });
    if (unsure(er)) await softReload(er); else if (isLost(er)) await reloadAll();
  }
  // Đã ghi xong một lần liên hệ: dòng việc của khách đó thu lại (dòng khách khác đang mở giữ nguyên), hồ sơ khách đó đang mở thì có dòng mới.
  function contactDone(id, msg, w) {
    if (todayState.open === id) todayState.open = null;
    if (onProfile(id)) refreshSheet();
    tellToday(id, msg, { w });
  }
  // Ô hẹn / ghi phản hồi: mỗi lần mở có số riêng. Phản hồi về sau khi ô đã đóng (hoặc đã mở lại cho khách khác) thì không đụng ô đang mở.
  let boxSeq = 0;
  // Đang gửi thì khóa mọi ô nhập, nút chọn của tấm, chừa nút Hủy (27/12/2026): chữ gõ thêm lúc đó không nằm trong lần gửi, để gõ được là mất. Nút Lưu do từng tấm tự
  // khóa. Mở lại thì chỉ mở những ô chính chỗ này đã khóa; ô vốn đã khóa (câu trả lời khi chưa chọn loại) giữ nguyên. Mỗi lần mở tấm phải gọi boxLock(tấm, false).
  function boxLock(dlg, on) {
    document.querySelectorAll(`#${dlg} :is(input, select, textarea, button)`).forEach(e => {
      if (on ? e.disabled || /-(save|cancel)$/.test(e.id) : !e.hasAttribute("data-box-lock")) return;
      e.disabled = on; e.toggleAttribute("data-box-lock", on);
    });
  }
  const boxStill = (dlg, no) => !$(dlg).hidden && $(dlg).dataset.no === no;
  // Hẹn ngày gọi lại.
  function openSchedule(id, group) {
    const c = findCustomer(id);
    $("csched").dataset.no = String(++boxSeq); boxLock("csched", false);
    $("csched").dataset.id = id; $("csched").dataset.g = group;
    $("csched-name").textContent = c.name; $("csched-group").textContent = t("group." + group);
    $("csched-date").value = L.addDays(D.today, 1); $("csched-date").min = D.today;
    $("csched-next").value = ""; $("csched-error").hidden = true;
    $("csched-save").disabled = false; $("csched-save").textContent = t("contact.save");
    $("csched").hidden = false;
  }
  async function submitSchedule(e) {
    e.preventDefault();
    if ($("csched-save").disabled) return;   // lần lưu trước chưa có kết quả (gửi hai lần trong cùng một nhịp)
    const id = $("csched").dataset.id, g = $("csched").dataset.g, date = $("csched-date").value;
    const err = !date ? t("contact.needDate") : date < D.today ? t("contact.pastDate") : tooLong([["csched-next", "contact.next", 500]]);
    if (err) { $("csched-error").textContent = err; $("csched-error").hidden = false; return; }
    $("csched-save").disabled = true; $("csched-save").textContent = t("contact.saving"); boxLock("csched", true);
    const no = $("csched").dataset.no, w = Object.assign(sent("lh:" + newReqId(), ""), { from: state.screen });
    try {
      await addContact({ customer_id: id, task_group: g, action: "scheduled", call_back_on: date, next_step: $("csched-next").value.trim() || null });
      if (boxStill("csched", no)) $("csched").hidden = true;
      contactDone(id, t("today.saved", { name: nameOf(id) }), w);
    } catch (er) {
      if (er instanceof StaleSession) return;
      await contactFailed(id, er, w, msg => {
        if (!boxStill("csched", no)) return false;
        boxLock("csched", false); $("csched-error").textContent = msg; $("csched-error").hidden = false;
        return true;
      });
      if (boxStill("csched", no)) { $("csched-save").disabled = false; $("csched-save").textContent = t("contact.save"); }
    }
  }
  // Ghi phản hồi: kênh, câu trả lời, lời khách nói, bước tiếp theo, hẹn gọi lại, hẹn trả, kết quả với khách tiềm năng.
  const respState = { channel: "call", outcome: null };
  function fillRespCodes() {
    const g = $("cresp-group").value;
    $("cresp-code").innerHTML = `<option value="">${t("contact.responsePick")}</option>` + (RESP[g] || []).map(k => `<option value="${k}">${esc(t("resp." + k))}</option>`).join("");
    $("cresp-code").disabled = !g;
    $("cresp-promise-row").hidden = g !== "debt";
    if (g !== "debt") $("cresp-promise").value = "";
  }
  function renderRespChips() {
    $("cresp-channels").innerHTML = CHANNELS.map(k => `<button type="button" class="chip${respState.channel === k ? " active" : ""}" data-ch="${k}">${t("channel." + k)}</button>`).join("");
    $("cresp-outcomes").innerHTML = ["not_yet", "bought", "lost"].map(k => `<button type="button" class="chip${respState.outcome === k ? " active" : ""}" data-oc="${k}">${t("contact.outcome." + k)}</button>`).join("");
    $("cresp-lost-row").hidden = respState.outcome !== "lost";
    $("cresp-bought").hidden = respState.outcome !== "bought";
  }
  // "Ghi trao đổi" (chủ chốt 24/12/2026): hỏi rõ "chuyện mua hàng" hay "chuyện nợ", KHÔNG tự xếp khách đang nợ vào nhóm công nợ. Chưa chọn thì chưa lưu.
  // Chỉ có một loại để chọn (kế toán chỉ ghi chuyện nợ) thì chọn sẵn.
  const talkKinds = c => [[isLead(c) ? "care" : "buy", "talk.kindBuy"], ["debt", "talk.kindDebt"]].filter(([g]) => canWriteGroup(g));
  function renderKinds() {
    const g = $("cresp-group").value;
    $("cresp-kinds").innerHTML = talkKinds(findCustomer($("cresp").dataset.id)).map(([k, key]) => `<button type="button" class="chip${g === k ? " active" : ""}" data-kind="${k}" aria-pressed="${g === k}">${t(key)}</button>`).join("");
  }
  // ask: mở từ "Ghi trao đổi", chưa biết chuyện gì. Mở từ một việc ở Hôm nay hay Tiềm năng thì nhóm đã rõ (group).
  function openRespond(id, group, ask) {
    const c = findCustomer(id), kinds = ask ? talkKinds(c) : [];
    if (kinds.length === 1) group = kinds[0][0];
    $("cresp").dataset.id = id;
    $("cresp").dataset.no = String(++boxSeq); boxLock("cresp", false);
    $("cresp-name").textContent = c.name;
    const groups = GROUPS.filter(canWriteGroup);
    $("cresp-kind-row").hidden = !ask; $("cresp-group-row").hidden = !!ask;
    $("cresp-group").innerHTML = (ask && !group ? `<option value="" selected></option>` : "") + groups.map(g => `<option value="${g}"${g === group ? " selected" : ""}>${t("group." + g)}</option>`).join("");
    fillRespCodes(); if (ask) renderKinds();
    ["cresp-said", "cresp-next", "cresp-promise", "cresp-callback", "cresp-lost"].forEach(k => { $(k).value = ""; });
    saidCount();
    $("cresp-promise").min = D.today; $("cresp-callback").min = D.today;
    respState.channel = "call"; respState.outcome = null;
    $("cresp-outcome-row").hidden = c.status !== "prospect";
    renderRespChips();
    $("cresp-error").hidden = true; $("cresp-save").disabled = false; $("cresp-save").textContent = t("contact.save");
    $("cresp").hidden = false;
  }
  async function submitRespond(e) {
    e.preventDefault();
    if ($("cresp-save").disabled) return;
    const id = $("cresp").dataset.id, c = findCustomer(id), g = $("cresp-group").value;
    const code = $("cresp-code").value || null, said = $("cresp-said").value.trim(), promise = $("cresp-promise").value || null,
      callback = $("cresp-callback").value || null, lost = $("cresp-lost").value.trim(), outcome = c.status === "prospect" ? respState.outcome : null;
    const err = !g ? t("talk.needKind") : (promise && promise < D.today) || (callback && callback < D.today) ? t("contact.pastDate")
      : outcome === "lost" && !lost ? t("contact.needLostReason")
      : !code && !said && !outcome ? t("contact.needSomething")
      : tooLong([["cresp-said", "contact.said", 1000], ["cresp-next", "contact.next", 500]].concat(outcome === "lost" ? [["cresp-lost", "contact.lostReason", 500]] : []));
    if (err) { $("cresp-error").textContent = err; $("cresp-error").hidden = false; return; }
    $("cresp-save").disabled = true; $("cresp-save").textContent = t("contact.saving"); boxLock("cresp", true);
    const no = $("cresp").dataset.no, w = Object.assign(sent("lh:" + newReqId(), ""), { from: state.screen });
    try {
      await addContact({ customer_id: id, task_group: g, action: "response", channel: respState.channel, response_code: code,
        customer_said: said || null, next_step: $("cresp-next").value.trim() || null, call_back_on: callback,
        promised_pay_on: g === "debt" ? promise : null, outcome, lost_reason: outcome === "lost" ? lost : null });
      const still = boxStill("cresp", no);
      if (still) $("cresp").hidden = true;
      contactDone(id, t("today.saved", { name: c.name }), w);
      if (still && outcome === "bought") { newOrder(id); show("order"); }   // đã rời ô thì không đổi đơn, không chuyển màn
    } catch (er) {
      if (er instanceof StaleSession) return;
      await contactFailed(id, er, w, msg => {
        if (!boxStill("cresp", no)) return false;
        boxLock("cresp", false); $("cresp-error").textContent = msg; $("cresp-error").hidden = false;
        return true;
      });
      if (boxStill("cresp", no)) { $("cresp-save").disabled = false; $("cresp-save").textContent = t("contact.save"); }
    }
  }
  // Các phần của một lần trao đổi ngoài lời khách (chữ thường, chưa thoát HTML): dùng chung cho Lịch sử trao đổi và Dòng thời gian, để không nơi nào thiếu.
  function talkParts(x) {
    return [x.next_step ? t("contact.next") + ": " + x.next_step : "", x.promised_pay_on ? t("profile.contactPromise", { date: fmtDate(x.promised_pay_on) }) : "",
      x.call_back_on ? t("profile.contactCallBack", { date: fmtDate(x.call_back_on) }) : "",
      x.outcome === "lost" ? t("profile.contactLost", { reason: x.lost_reason || "" }) : x.outcome ? t("contact.outcome") + ": " + t("contact.outcome." + x.outcome) : ""].filter(Boolean);
  }
  // Lịch sử trao đổi (chủ yêu cầu 24/12/2026): mục riêng trong hồ sơ, mới nhất ở trên, đủ mọi điều đã lưu, không cắt chữ, giữ chỗ xuống dòng.
  const TALK_STEP = 10;
  function talkHtml(c) {
    const list = L.customerContacts(D.contacts || [], c.id), n = sheetState.talkShown || TALK_STEP, left = list.length - n;
    const li = x => {
      const p = vnParts(x.contacted_at);
      return `<li><div class="small"><b>${t("profile.contactRow", { date: fmtDate(p.date), hm: p.hm, action: t("action." + x.action), channel: t("channel." + x.channel), who: esc(whoName(x.created_by)) })}</b> · ${t("group." + x.task_group)}</div>${
        x.response_code ? `<div><i>“${esc(t("resp." + x.response_code))}”</i></div>` : ""}${x.customer_said ? `<div class="talk-said">${esc(x.customer_said)}</div>` : ""}${
        talkParts(x).map(s => `<div class="small">${esc(s)}</div>`).join("")}</li>`;
    };
    return `<div class="block-title section talk-head" data-talks><span>${t("talk.title")}</span>${GROUPS.some(canWriteGroup) ? `<button type="button" class="secondary" data-talk>${t("talk.add")}</button>` : ""}</div>
      <ul class="contact-list">${list.slice(0, n).map(li).join("") || `<li class="muted small">${t("talk.empty")}</li>`}</ul>
      ${left > 0 ? `<button type="button" class="link" data-talkmore>${t("talk.more", { n: Math.min(TALK_STEP, left), left })}</button>` : ""}`;
  }
  // Quá số chữ cái máy chủ nhận thì báo và giữ nguyên chữ, không tự cắt (ô nhập không đặt maxlength: dán dài sẽ bị cắt mà không ai biết).
  const letters = s => [...s].length;
  const tooLong = rows => { const x = rows.find(([el, , max]) => letters($(el).value.trim()) > max); return x ? t("talk.tooLong", { field: t(x[1]), n: nf.format(letters($(x[0]).value.trim())), max: nf.format(x[2]) }) : ""; };
  function saidCount() {
    const n = letters($("cresp-said").value.trim());
    $("cresp-count").hidden = n < 800; $("cresp-count").textContent = t("talk.count", { n: nf.format(n), max: nf.format(1000) }); $("cresp-count").classList.toggle("error", n > 1000);
  }

  // ---------- Khách đã trả / Ghi tiền cọc (phần 3) ----------
  // Trả nợ: mặc định máy chủ tự trừ nợ cũ nhất trước; có thể chỉ định 1 đơn (trừ đơn đó trước, dư thì trừ nợ cũ nhất,
  // hết nợ thì thành tiền trả trước). Tiền cọc: giữ riêng, không tự trừ; có thể gắn với 1 đơn chưa giao.
  // Bán hàng ghi thì khoản thu chờ chủ hoặc kế toán xác nhận (máy chủ quyết, app chỉ báo lại).
  // Mở ô là ô mới (mã lần ghi mới): lần ghi chưa rõ của ô trước đó không được khôi phục (chủ DUYỆT 18/12/2026).
  function openPay(id, mode) {
    if (odWaiting(id)) return openCustomer(id, t("od.waitNote"));   // chờ đối chiếu bỏ khoản nợ đầu kỳ: không mở ô ghi tiền
    pendDrop("pay"); pendUnlock($("pay").querySelector("form")); delete $("pay").dataset.pendKey;   // ô cũ đã đóng: bản chụp không còn, mở ô mới
    fillPay(id, mode);
    $("pay").hidden = false;
  }
  function fillPay(id, mode) {
    const c = findCustomer(id), dep = mode === "deposit";
    $("pay").dataset.id = id;
    $("pay-name").textContent = c.name;
    $("pay").dataset.mode = dep ? "deposit" : "pay";
    $("pay").dataset.reqId = newReqId(); // mã lần ghi: mới mỗi lần mở ô, giữ khi bấm lưu lại trong ô này
    // Số dư lúc mở ô (21/12/2026): khoản thu so với công nợ, cọc so với tiền trả trước. Gửi kèm mọi lần gửi (cả gửi lại bản chụp);
    // máy chủ thấy số dư thật đã khác thì từ chối HH86_SO_DU_DOI, không ghi gì.
    $("pay").dataset.soDu = String(dep ? c.credit : c.debt);
    $("pay-title").textContent = t(dep ? "dep.title" : "pay.title");
    $("pay-owing-row").hidden = dep;
    $("pay-owing").textContent = money(c.debt);
    $("pay-amount").value = dep ? "" : c.debt;
    $("pay-amount-hint").hidden = dep;
    $("pay-dep-hint").hidden = !dep;
    const opts = dep ? c.orders.filter(o => o.status === "confirmed" || o.status === "draft")
      : c.orders.filter(o => o.status === "delivered" && o.outstanding > 0);
    $("pay-target-label").textContent = t(dep ? "dep.order" : "pay.target");
    $("pay-target").innerHTML = `<option value="">${esc(t(dep ? "dep.noOrder" : "pay.targetAuto"))}</option>` + opts.map(o =>
      `<option value="${esc(o.id)}">${esc(dep ? t("dep.orderOpt", { no: o.no, date: fmtDate(o.deliveryOn) }) : t("pay.targetOpt", { no: o.no, amount: money(o.outstanding) }))}</option>`).join("");
    $("pay-target").value = "";
    $("pay-target-wrap").hidden = !opts.length;
    payHint();
    setMethod("pay-method", "");
    // Codex 27d793e..70a3fe3 lỗi 5: ngày thu là ngày Việt Nam lúc MỞ ô (không dùng D.today của lần tải trang, có thể từ hôm qua);
    // giới hạn max cũng theo ngày đó. Lần gửi đầu và mọi lần gửi lại dùng đúng ngày này (nằm trong bản chụp).
    const today = L.todayLocal();
    $("pay-date").value = today;
    $("pay-date").max = today;
    $("pay-date").dataset.def = today;
    $("pay-error").hidden = true;
    $("pay-extra").hidden = true;
    setMoved("pay", "");
    $("pay-save").disabled = false;
    $("pay-save").textContent = t(dep ? "dep.save" : "pay.save");
    lockIfReconciling("pay-save", "pay-error");
  }
  // Chủ chọn 1A (06/12/2026): mọi khoản thu phải bấm chọn Tiền mặt hoặc Chuyển khoản, không chọn sẵn.
  function methodOf(id) { return $(id).dataset.value || ""; }
  function setMethod(id, v) {
    $(id).dataset.value = v || "";
    $(id).querySelectorAll("[data-pm]").forEach(b => { b.classList.toggle("active", b.dataset.pm === v); b.setAttribute("aria-pressed", String(b.dataset.pm === v)); });
  }
  function payHint() {
    const dep = $("pay").dataset.mode === "deposit", c = findCustomer($("pay").dataset.id);
    const o = c && c.orders.find(x => x.id === $("pay-target").value);
    $("pay-fifo").hidden = dep;
    $("pay-fifo").textContent = o ? t("pay.targetHint", { no: o.no }) : t("pay.fifo");
  }
  async function submitPay(e) {
    e.preventDefault();
    if (pendOf($("pay").dataset.pendKey) || $("pay").dataset.moved) return;
    const c = findCustomer($("pay").dataset.id), dep = $("pay").dataset.mode === "deposit";
    if (odWaiting(c.id)) return odBlockSave("pay");
    if (moneyStop($("pay-form"))) return;
    const amount = Math.round(Number($("pay-amount").value) || 0);
    if (amount <= 0) { $("pay-error").textContent = t("pay.invalid"); $("pay-error").hidden = false; return; }
    if (!methodOf("pay-method")) { $("pay-error").textContent = t("pay.methodRequired"); $("pay-error").hidden = false; return; }
    const m = methodOf("pay-method"), target = $("pay-target").value || null;
    // Codex 27d793e lỗi 5: ngày thu chốt khi mở ô (mặc định là hôm nay lúc mở) và LUÔN gửi kèm, để gửi lại cùng mã qua nửa đêm
    // vẫn đúng nội dung lần đầu (máy chủ không tự đặt ngày khác).
    const date = $("pay-date").value || $("pay-date").dataset.def;
    const tOpt = $("pay-target").selectedOptions[0];
    const snap = { key: `pay:${c.id}:${dep ? "deposit" : "pay"}`, dlg: "pay", kind: "insert", table: "payments", sel: "status",
      body: { customer_id: c.id, amount, method: m, req_id: $("pay").dataset.reqId, paid_on: date, status: "confirmed", is_deposit: dep, order_id: target,
        so_du_luc_mo: Number($("pay").dataset.soDu) },
      ctx: { cid: c.id, mode: dep ? "deposit" : "pay", amount }, scope: { cid: c.id },
      title: t(dep ? "pend.kind.deposit" : "pend.kind.pay", { amount: money(amount) }),
      vals: { "pay-amount": { v: String(amount) }, "pay-target": { v: target || "", label: tOpt ? tOpt.textContent : "" }, "pay-date": { v: date }, "pay-method": { v: m } },
      view: [["pend.v.kind", t(dep ? "dep.title" : "pay.title")], ["pend.v.amount", money(amount)], ["pend.v.method", t("pay.method." + m)], ["pend.v.date", fmtDate(date)]]
        .concat(target && tOpt ? [["pend.v.order", tOpt.textContent]] : []) };
    $("pay-save").textContent = t("pay.saving");
    await PEND.pay.run(snap, false);
  }
  moneyPend("pay", {
    fill(snap) {
      fillPay(snap.ctx.cid, snap.ctx.mode);
      const dep = snap.ctx.mode === "deposit";
      $("pay-save").textContent = t(dep ? "dep.save" : "pay.save");
      if (snap.ctx.orderId && !$("pay-target").querySelector(`option[value="${CSS.escape(snap.ctx.orderId)}"]`)) $("pay-target-wrap").hidden = false;
    },
    idle(snap) { $("pay-save").textContent = t(snap.ctx.mode === "deposit" ? "dep.save" : "pay.save"); },
    unknownText: snap => t(snap.ctx.mode === "deposit" ? "dep.unknown" : "pay.unknown", { amount: money(snap.ctx.amount) }),
    failedText: (snap, er) => t(snap.ctx.mode === "deposit" ? "dep.failed" : "pay.failed", { reason: reason(er) }),
    // msg: lời báo trong hồ sơ, tính SAU khi tải lại số mới (c2). Tải lại thất bại thì không dùng msg (không báo số còn nợ từ số cũ;
    // reloadAll đã báo "Đã ghi, nhưng chưa tải lại…"). late: lời báo trên thanh, không nêu số còn nợ.
    doneText(snap, row) {
      const dep = snap.ctx.mode === "deposit", amount = snap.ctx.amount;
      // Codex 0785853..27d793e lỗi 7: lần ghi trước (đọc lại theo mã) có thể đã bị từ chối: báo rõ, không báo "đã ghi".
      const same = row.status === "rejected" ? t(dep ? "dep.rejectedOld" : "pay.rejectedOld", { amount: money(amount) })
        : snap.ctx.orderNo ? t("pend.orderPayDone", { amount: money(amount), no: snap.ctx.orderNo })
        : dep ? t(row.status === "pending" ? "dep.pending" : "dep.done", { amount: money(amount) })
        : row.status === "pending" ? t("pay.pending") : "";
      return { bal: !same, late: dep && row.status !== "rejected" && row.status !== "pending" ? t("late.depDone", { amount: money(amount) })
          : row.status === "pending" && !dep && !snap.ctx.orderNo ? t("late.ofAmount", { amount: money(amount), msg: same }) : same || t("late.payDone", { amount: money(amount) }),
        msg: c2 => same || (c2 && c2.debt <= 0 && c2.credit > 0 ? t("pay.doneCredit", { amount: money(amount), credit: money(c2.credit) })
          : t("pay.done", { amount: money(amount), left: money(c2 ? c2.debt : 0) })) };
    },
  });

  // ---------- Phần 3: tiền cọc đang giữ, trừ cọc vào nợ ----------
  // Chủ, kế toán: trừ ngay. Bán hàng: gửi yêu cầu, chờ chủ hoặc kế toán duyệt (máy chủ quyết).
  const canPay = () => !!me && (me.role === "owner" || me.role === "accountant" || me.role === "sales");
  const canDecideMoney = () => !!me && (me.role === "owner" || me.role === "accountant");
  const depositsOf = cid => (D.depositsHeld || []).filter(x => x.customerId === cid);
  const depositFree = cid => depositsOf(cid).reduce((x, d) => x + Math.max(0, d.held - d.pending), 0);
  const depositOfOrder = oid => (D.depositsHeld || []).filter(x => x.orderId === oid).reduce((x, d) => x + d.held, 0);
  function orderNoText(c, oid) {
    const o = oid && c.orders.find(x => x.id === oid);
    return o ? " · " + t("dep.forOrder", { no: o.no }) : "";
  }
  function depositDeliverNote(oid) {
    const held = depositOfOrder(oid);
    return held > 0 ? " " + t("dep.deliverNote", { amount: money(held) }) : "";
  }
  function depositSummary(c) {
    const list = depositsOf(c.id);
    if (!list.length) return "";
    const held = list.reduce((x, d) => x + d.held, 0), pending = list.reduce((x, d) => x + d.pending, 0);
    const rp = list.reduce((x, d) => x + d.refundPending, 0);
    return `<div class="small dep-sum">${t("dep.held")}: <b class="money">${money(held)}</b>${pending ? " · " + t("dep.pendingUse", { amount: money(pending) }) : ""}${rp ? " · " + t("refund.pendingDeposit", { amount: money(rp) }) : ""}</div>`;
  }
  function depositList(c) {
    const list = depositsOf(c.id);
    if (!list.length) return "";
    return `<ul class="dep-list">${list.map(d => `<li class="small">${t("dep.row", { amount: money(d.amount), date: fmtDate(d.paidOn) })}${orderNoText(c, d.orderId)}
      · ${t("dep.rowHeld", { amount: money(d.held) })}${d.refunded ? " · " + t("refund.depRefunded", { amount: money(d.refunded) }) : ""}</li>`).join("")}</ul>`;
  }
  function openDuse(cid) {
    if (odWaiting(cid)) return openCustomer(cid, t("od.waitNote"));
    pendDrop("duse"); pendUnlock($("duse").querySelector("form")); delete $("duse").dataset.pendKey;   // ô cũ đã đóng: bản chụp không còn, mở ô mới
    if (fillDuse(cid)) $("duse").hidden = false;
  }
  function fillDuse(cid, keepEmpty) {
    const c = findCustomer(cid);
    const list = depositsOf(cid).filter(d => d.held - d.pending > 0);
    if (!list.length && !keepEmpty) return false;
    $("duse").dataset.id = cid;
    $("duse-name").textContent = c.name;
    $("duse").dataset.reqId = newReqId(); // mã lần ghi (Codex 2316084..0785853 lỗi 2): mới mỗi lần mở ô
    $("duse").dataset.soDu = String(c.debt);   // số dư lúc mở ô: công nợ
    $("duse-owing").textContent = money(c.debt);
    $("duse-from").innerHTML = list.map(d => `<option value="${esc(d.paymentId)}">${esc(t("duse.fromOpt", { amount: money(d.amount), date: fmtDate(d.paidOn), free: money(d.held - d.pending) }) + orderNoText(c, d.orderId))}</option>`).join("");
    $("duse-from-wrap").hidden = list.length < 2;
    const opts = c.orders.filter(o => o.status === "delivered" && o.outstanding > 0);
    $("duse-order").innerHTML = `<option value="">${esc(t("duse.orderAuto"))}</option>` + opts.map(o =>
      `<option value="${esc(o.id)}">${esc(t("pay.targetOpt", { no: o.no, amount: money(o.outstanding) }))}</option>`).join("");
    $("duse-hint").textContent = t(canDecideMoney() ? "duse.hintNow" : "duse.hintAsk");
    $("duse-save").textContent = t(canDecideMoney() ? "duse.save" : "duse.ask");
    $("duse-save").disabled = false;
    $("duse-error").hidden = true;
    setMoved("duse", "");
    duseFrom();
    lockIfReconciling("duse-save", "duse-error");
    return true;
  }
  function duseMax() {
    const c = findCustomer($("duse").dataset.id), d = depositsOf(c.id).find(x => x.paymentId === $("duse-from").value);
    return d ? Math.min(d.held - d.pending, c.debt) : 0;
  }
  function duseFrom() {
    const max = duseMax();
    $("duse-amount").value = max;
    $("duse-max").textContent = t("duse.max", { amount: money(max) });
  }
  async function submitDuse(e) {
    e.preventDefault();
    if (pendOf($("duse").dataset.pendKey) || $("duse").dataset.moved) return;
    const cid = $("duse").dataset.id, amount = Math.round(Number($("duse-amount").value) || 0), max = duseMax();
    if (odWaiting(cid)) return odBlockSave("duse");
    if (moneyStop($("duse-form"))) return;
    const err = amount <= 0 ? t("pay.invalid") : amount > max ? t("duse.tooMuch", { amount: money(max) }) : "";
    if (err) { $("duse-error").textContent = err; $("duse-error").hidden = false; return; }
    const from = $("duse-from").value, order = $("duse-order").value || null;
    const fOpt = $("duse-from").selectedOptions[0], oOpt = $("duse-order").selectedOptions[0];
    const snap = { key: `duse:${cid}`, dlg: "duse", kind: "insert", table: "deposit_uses", sel: "status",
      body: { payment_id: from, amount, order_id: order, status: "approved", req_id: $("duse").dataset.reqId, so_du_luc_mo: Number($("duse").dataset.soDu) },
      ctx: { cid, amount }, title: t("pend.kind.duse", { amount: money(amount) }), scope: { cid },
      vals: { "duse-from": { v: from, label: fOpt ? fOpt.textContent : "" }, "duse-amount": { v: String(amount) }, "duse-order": { v: order || "", label: oOpt ? oOpt.textContent : "" } },
      view: [["pend.v.kind", t("duse.title")], ["pend.v.amount", money(amount)], ["pend.v.source", fOpt ? fOpt.textContent : from]]
        .concat(order && oOpt ? [["pend.v.order", oOpt.textContent]] : []) };
    await PEND.duse.run(snap, false);
  }
  moneyPend("duse", {
    fill(snap) { fillDuse(snap.ctx.cid, true); },
    unknownText: snap => t("duse.unknown", { amount: money(snap.ctx.amount) }),
    failedText: (snap, er) => t("duse.failed", { reason: reason(er) }),
    doneText(snap, row) {
      const cid = snap.ctx.cid, amount = snap.ctx.amount;
      const same = row.status === "rejected" ? t("duse.rejectedOld", { amount: money(amount) }) : row.status === "approved" ? "" : t("duse.asked", { amount: money(amount) });
      return { bal: !same, late: same || t("late.duseDone", { amount: money(amount) }),
        msg: c2 => same || t("duse.done", { amount: money(amount), left: money(c2 ? c2.debt : 0), held: money(depositsOf(cid).reduce((x, d) => x + d.held, 0)) }) };
    },
  });

  // ---------- Hoàn tiền cho khách (chủ duyệt 07/12/2026) ----------
  // Chủ: có hiệu lực ngay. Kế toán: từ tiền trả trước đến ngưỡng chủ đặt thì có hiệu lực ngay; trên ngưỡng, khi chưa đặt ngưỡng,
  // hoặc hoàn tiền cọc thì chờ chủ duyệt. Bán hàng không làm được. Máy chủ quyết, app chỉ báo trước.
  const canRefund = () => !!me && (me.role === "owner" || me.role === "accountant");
  function refundSources(c) {
    const out = [];
    if (c.credit > 0) out.push({ key: "credit", kind: "credit", paymentId: null, max: c.credit,
      label: t("refund.fromCreditOpt", { amount: money(c.credit) }) });
    depositsOf(c.id).filter(d => d.held - d.pending > 0).forEach(d => out.push({ key: d.paymentId, kind: "deposit", paymentId: d.paymentId,
      max: d.held - d.pending, label: t("refund.fromDepositOpt", { amount: money(d.amount), date: fmtDate(d.paidOn), free: money(d.held - d.pending) }) + orderNoText(c, d.orderId) }));
    return out;
  }
  function refundMode(kind, amount) {
    if (me.role === "owner") return "now";
    if (kind === "deposit") return "askDeposit";
    if (D.refundLimit === null) return "askNoLimit";
    return amount <= D.refundLimit ? "now" : "askOver";
  }
  function refundRow(c, p) {
    const dep = p.kind === "deposit" && (D.payments || []).find(x => x.id === p.paymentId);
    const src = p.kind === "deposit" ? t("refund.fromDeposit", { date: dep ? fmtDate(dep.paid_on) : t("common.na") }) : t("refund.fromCredit");
    const tag = p.status === "pending" ? ` · <i>${t("refund.statusPending")}</i>` : p.status === "rejected" ? ` · <i>${t("refund.statusRejected")}</i>` : "";
    const who = t("refund.meta", { who: whoName(p.by), when: whenText(p.at) })
      + (p.status === "approved" && p.decidedBy && p.decidedBy !== p.by ? " · " + t("refund.metaApproved", { who: whoName(p.decidedBy), when: whenText(p.decidedAt) }) : "")
      + (p.status === "rejected" ? " · " + t("refund.metaRejected", { who: whoName(p.decidedBy), when: whenText(p.decidedAt) }) + (p.decisionNote ? " · " + p.decisionNote : "") : "");
    return `<li class="refund ${p.status}" data-refund-row="${esc(p.id)}"><span>${t("refund.row", { date: fmtDate(p.date), method: t("pay.method." + p.method) })} · ${esc(src)}${tag}
      <div class="small muted">${esc(p.reason)}${p.note ? " · " + esc(p.note) : ""}</div><div class="small muted">${esc(who)}</div></span><b class="money">−${money(p.amount)}</b></li>`;
  }
  function openRefund(cid) {
    if (odWaiting(cid)) return openCustomer(cid, t("od.waitNote"));
    pendDrop("refund"); pendUnlock($("refund").querySelector("form")); delete $("refund").dataset.pendKey;   // ô cũ đã đóng: bản chụp không còn, mở ô mới
    if (fillRefund(cid)) $("refund").hidden = false;
  }
  function fillRefund(cid, keepEmpty) {
    const c = findCustomer(cid), list = refundSources(c);
    if ((!list.length && !keepEmpty) || !canRefund()) return false;
    $("refund").dataset.id = cid;
    $("refund").dataset.reqId = newReqId(); // mã lần ghi (Codex 2316084..0785853 lỗi 2): mới mỗi lần mở ô
    $("refund").dataset.soDu = String(c.credit);   // số dư lúc mở ô: tiền trả trước
    // Codex 6731abf..c065b3c lỗi 3: số cọc còn hoàn được của TỪNG khoản cọc lúc mở ô (đúng số ô hiện "còn"); hoàn từ cọc gửi số của
    // đúng khoản cọc đã chọn, máy chủ so với số thật của khoản đó (lệch thì HH86_SO_DU_DOI, không ghi gì).
    $("refund").dataset.coc = JSON.stringify(Object.fromEntries(list.filter(x => x.kind === "deposit").map(x => [x.paymentId, x.max])));
    $("refund-name").textContent = c.name;
    $("refund-from").innerHTML = list.map(x => `<option value="${esc(x.key)}">${esc(x.label)}</option>`).join("");
    $("refund-method").value = "transfer";
    $("refund-reason").value = ""; $("refund-note").value = "";
    $("refund-error").hidden = true;
    $("refund-save").disabled = false;
    setMoved("refund", "");
    lockIfReconciling("refund-save", "refund-error");
    refundFrom();
    return true;
  }
  // Số cọc còn lại của khoản cọc lúc mở ô (không có trong ô thì 0: máy chủ sẽ báo số đã đổi).
  const refundCocAtOpen = pid => { const m = JSON.parse($("refund").dataset.coc || "{}"); return Object.prototype.hasOwnProperty.call(m, pid) ? Number(m[pid]) : 0; };
  const refundSrc = () => refundSources(findCustomer($("refund").dataset.id)).find(x => x.key === $("refund-from").value) || null;
  function refundFrom() {
    const x = refundSrc();
    $("refund-amount").value = x ? x.max : 0;
    $("refund-max").textContent = t("refund.max", { amount: money(x ? x.max : 0) });
    refundHint();
  }
  function refundHint() {
    const x = refundSrc(), amount = Math.round(Number($("refund-amount").value) || 0);
    const mode = refundMode(x ? x.kind : "credit", amount);
    $("refund-hint").textContent = t("refund.hint." + mode, { limit: D.refundLimit === null ? t("common.na") : money(D.refundLimit) });
    $("refund-hint").className = "small " + (mode === "now" ? "muted" : "warn-text");
    $("refund-save").textContent = t(mode === "now" ? "refund.save" : "refund.ask");
  }
  async function submitRefund(e) {
    e.preventDefault();
    if (pendOf($("refund").dataset.pendKey) || $("refund").dataset.moved) return;
    const cid = $("refund").dataset.id, x = refundSrc(), amount = Math.round(Number($("refund-amount").value) || 0);
    if (odWaiting(cid)) return odBlockSave("refund");
    if (moneyStop($("refund-form"))) return;
    const why = $("refund-reason").value.trim(), note = $("refund-note").value.trim();
    const err = !x ? t("refund.failed", { reason: t("common.na") }) : amount <= 0 ? t("pay.invalid")
      : amount > x.max ? t("refund.tooMuch", { amount: money(x.max) }) : !why ? t("refund.needReason") : "";
    if (err) { $("refund-error").textContent = err; $("refund-error").hidden = false; return; }
    const m = $("refund-method").value;
    const snap = { key: `refund:${cid}`, dlg: "refund", kind: "insert", table: "refunds", sel: "status",
      body: { customer_id: cid, kind: x.kind, payment_id: x.paymentId, amount, method: m, reason: why, note: note || null, status: "approved", req_id: $("refund").dataset.reqId,
        so_du_luc_mo: Number($("refund").dataset.soDu), coc_con_luc_mo: x.kind === "deposit" ? refundCocAtOpen(x.paymentId) : null },
      ctx: { cid, amount }, title: t("pend.kind.refund", { amount: money(amount) }), scope: { cid },
      vals: { "refund-from": { v: x.key, label: x.label }, "refund-amount": { v: String(amount) }, "refund-method": { v: m }, "refund-reason": { v: why }, "refund-note": { v: note } },
      view: [["pend.v.kind", t("refund.title")], ["pend.v.amount", money(amount)], ["pend.v.source", x.label], ["pend.v.method", t("pay.method." + m)], ["pend.v.reason", why]]
        .concat(note ? [["pend.v.note", note]] : []) };
    await PEND.refund.run(snap, false);
  }
  moneyPend("refund", {
    fill(snap) { fillRefund(snap.ctx.cid, true); },
    unknownText: snap => t("refund.unknown", { amount: money(snap.ctx.amount) }),
    failedText: (snap, er) => t("refund.failed", { reason: reason(er) }),
    doneText(snap, row) {
      const same = t(row.status === "rejected" ? "refund.rejectedOld" : row.status === "approved" ? "refund.done" : "refund.asked", { amount: money(snap.ctx.amount) });
      return { late: same, msg: () => same };
    },
  });

  // ---------- Đã giao: máy chủ tự ghi giờ, người xác nhận và tạo khoản nợ ----------
  const deliveredText = (oid, o) => { const f = findOrder(oid), o2 = f ? f.o : o;
    return t("history.delivered", { no: o2.no, time: o2.deliveredAt ? vnParts(o2.deliveredAt).hm : t("common.na"), total: money(o2.total), due: fmtDate(o2.due) }) + depositDeliverNote(oid); };
  const deliveredLate = (oid, o) => { const f = findOrder(oid), o2 = f ? f.o : o;
    return t("late.delivered", { no: o2.no, time: o2.deliveredAt ? vnParts(o2.deliveredAt).hm : t("common.na") }) + (depositOfOrder(oid) > 0 ? " " + t("late.deliverDeposit") : ""); };
  // ---------- Giao thẳng từ xưởng (chủ DUYỆT 24/12/2026, docs/kho-thanh-pham.md): nút cạnh Đã giao, chỉ chủ, chỉ khi đơn có sản phẩm đã bật kho ----------
  // Một lần ghi hh86_kho_giao_thang: nhập lô ở xưởng, xuất đúng lô đó cho đơn, chuyển đơn sang Đã giao (tạo nợ khách). Điền giá, NCC → Xem lại → Xác nhận.
  // Mã lần ghi là of.reqId của ô: bấm hai lần chỉ có một lệnh; chưa rõ thì ô khóa cứng, gửi lại y nguyên cùng mã (máy chủ không ghi thêm).
  // Sản phẩm đã bật kho: đọc lại mỗi lần mở hồ sơ, sau mỗi lần ghi ở màn Kho, và khi app tải lại số liệu lúc hồ sơ đang mở (27/12/2026).
  // again: có lần gọi tới trong lúc đang đọc. Lượt đang đọc có thể đã đọc trước khi bật kho, nên đọc xong thì đọc thêm lượt nữa.
  const stk = { skus: null, busy: false, bad: false, again: false };
  async function stockRead() {
    if (!isOwner()) return;
    if (stk.busy) { stk.again = true; return; }
    const ep = epoch, was = stk.skus && [...stk.skus].join(), wasBad = stk.bad;
    stk.busy = true;
    try { const rows = await rpcAll("hh86_kho_ton"); if (ep === epoch) { stk.skus = new Set(rows.map(r => r.sku)); stk.bad = false; } }
    catch (er) { if (er instanceof StaleSession) return; stk.skus = null; stk.bad = true; }
    finally { stk.busy = false; }
    if (ep === epoch && D && (stk.bad !== wasBad || (stk.skus ? [...stk.skus].join() : null) !== was)) refreshSheet();
    if (stk.again) { stk.again = false; if (ep === epoch && D) await stockRead(); }
  }
  function directBtn(o) {
    if (!isOwner()) return "";
    if (stk.bad) return `<div class="small warn-text" data-gt-bad>${t("gt.readBad")} <button type="button" class="link" data-gt-reread>${t("gt.reread")}</button></div>`;
    return stk.skus && o.lines.some(l => stk.skus.has(l.sku)) ? `<button type="button" class="secondary deliver-btn" data-odirect="${esc(o.id)}"${sheetBusy() ? " disabled" : ""}>${t("gt.open")}</button>` : "";
  }
  // Dòng của đơn có theo dõi kho. Lần mở đầu: chọn sẵn xưởng giao, điền giá và nhà cung cấp lần trước, như cũ. Dòng có thêm SAU khi mở tấm (máy khác thêm,
  // hoặc vừa bật kho): on = null, người dùng phải tự chọn lấy ở đâu (27/12/2026, A3). Dòng đã có thì giữ nguyên mọi thứ đang nhập.
  function directRows(o) {
    if (!of.kx) return;
    const rows = {};
    o.lines.forEach(l => {
      const p = of.kx.sp[l.sku], x = of.rows[l.id];
      if (x) rows[l.id] = x;
      else if (p) rows[l.id] = { on: of.kx.dau ? true : null, moi: !of.kx.dau, cost: p.gia, ncc: p.ncc, exp: "" };
    });
    of.rows = rows;
  }
  // Đơn không còn chờ giao (máy khác vừa giao, vừa hủy) thì không còn gì để xác nhận: đóng tấm, báo ở hồ sơ (27/12/2026). gone: máy chủ vừa từ chối đúng vì lý do đó.
  // Đang gửi hoặc lần gửi chưa rõ thì thôi: đơn "đã giao" lúc đó có thể chính là lần gửi này.
  function directGone(gone, w) {
    if (of.mode !== "direct" || $("oform").hidden || of.busy || of.locked || pendOf(of.pendKey) || !D) return false;
    const o = oformOrder(), st = o ? o.status : "", cid = of.customerId, name = nameOf(cid);
    if (o && st !== "delivered" && st !== "cancelled" && !gone) return false;
    const msg = t(st === "delivered" ? "gt.goneDelivered" : st === "cancelled" ? "gt.goneCancelled" : "gt.goneOther", { no: o ? o.no : of.gtNo });
    closeOform(); tell(cid, msg, { name, own: true, w, key: "gt:" + of.orderId });
    if (onProfile(cid)) $("sheet-body").scrollTop = 0;   // lời báo nằm đầu hồ sơ; hồ sơ đang cuộn ở đơn hàng: tấm tự đóng thì phải thấy ngay vì sao
    return true;
  }
  async function directLoad() {
    const no = of.no, mine = () => of.no === no && of.mode === "direct";
    const cu = of.kx, loi = of.error;
    of.kx = null; if (!cu) of.error = "";
    renderOform();
    try {
      const d = await must(sb.rpc("hh86_kho_xem"));
      if (!mine()) return;
      if (!d || !Array.isArray(d.san_pham) || !Array.isArray(d.ncc)) throw new Incomplete("hh86_kho_xem");
      if (directGone()) return;
      const o = oformOrder();
      const ncc = d.ncc.filter(n => n.is_active).map(n => [n.id, n.name]);
      of.kx = { ncc, dau: !of.gtMo, sp: Object.fromEntries(d.san_pham.map(p => [p.sku, { gia: p.gia === null || p.gia === undefined ? "" : String(p.gia), ncc: ncc.some(n => n[0] === p.ncc) ? p.ncc : "" }])) };
      directRows(o); of.kx.dau = false; of.gtMo = true;
      Object.values(of.rows).forEach(r => { if (r.ncc && !ncc.some(n => n[0] === r.ncc)) r.ncc = ""; });
      of.error = loi && cu ? loi : "";
    } catch (er) {
      if (er instanceof StaleSession || !mine()) return;
      of.error = t("gt.loadFailed", { reason: reason(er) });
    }
    keepFocus(renderOform);
  }
  const directLines = o => o.lines.filter(l => of.rows[l.id]);
  const directLineText = l => `${productOf(l.sku).name} · ${nf.format(l.qty)} ${unitText(l.unit)}`;
  function directBody(o) {
    if (!of.kx) return of.error ? `<button type="button" class="secondary" data-gt-load>${t("gt.reread")}</button>` : `<p class="muted small">${t("kho.loading")}</p>`;
    const ls = directLines(o);
    if (!ls.length) return `<p class="muted small">${t("gt.none")}</p>`;
    if (of.step === "review") {
      const dep = depositOfOrder(o.id);
      return `<div data-gt-review><p><b>${t("gt.reviewHead")}</b></p><ul class="kh-rows">${o.lines.map(l => { const r = of.rows[l.id]; return `<li class="kh-row"><div><b>${esc(directLineText(l))}</b></div>
          <div class="small">${r && r.on ? esc(t("gt.reviewLine", { cost: money(Number(r.cost)), unit: unitText(l.unit), ncc: r.ncc ? of.kx.ncc.find(n => n[0] === r.ncc)[1] : t("gt.noNcc") }) + (r.exp ? " · " + t("gt.expIs", { date: fmtDate(r.exp) }) : "")) : t(r ? "gt.fromStock" : "gt.notTracked")}</div></li>`; }).join("")}</ul>
        <p class="warning small" data-gt-debt>${esc(t("gt.debt", { no: o.no, name: nameOf(of.customerId), amount: money(o.total) }))}${dep > 0 ? " " + esc(t("dep.onOrder", { amount: money(dep) })) : ""}</p>
        <button type="button" class="link" data-gt-back>${t("gt.back")}</button></div>`;
    }
    return `<p class="small">${t("gt.hint")}</p><ul class="kh-rows">${ls.map((l, i) => { const r = of.rows[l.id]; return `<li class="kh-row" data-gt-line="${esc(l.id)}">
        ${r.moi ? `<div><b>${esc(directLineText(l))}</b></div><label class="field"><span>${t("gt.newLine")}</span><select id="gt-s-${i}" data-gt-src="${esc(l.id)}">${[["", "gt.pickSrc"], ["xuong", "gt.srcMill"], ["kho", "gt.srcStock"]].map(([v, key]) =>
          `<option value="${v}"${v === (r.on === null ? "" : r.on ? "xuong" : "kho") ? " selected" : ""}>${t(key)}</option>`).join("")}</select></label>`
          : `<label class="kh-check"><input type="checkbox" id="gt-on-${i}" data-gt-on="${esc(l.id)}"${r.on ? " checked" : ""}> <span><b>${esc(directLineText(l))}</b></span></label>`}
        ${r.on === null ? "" : !r.on ? `<p class="small muted">${t("gt.fromStock")}</p>` : `<label class="field"><span>${t("kho.ncc")}</span><select id="gt-n-${i}" data-gt-ncc="${esc(l.id)}"><option value="">${t("kho.nccNone")}</option>${of.kx.ncc.map(([id, n]) => `<option value="${esc(id)}"${id === r.ncc ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
        <div class="kh-two"><label class="field"><span>${t("kho.cost", { unit: unitText(l.unit) })}</span><input id="gt-c-${i}" data-gt-cost="${esc(l.id)}" type="number" inputmode="numeric" min="0" step="1000" value="${esc(r.cost)}"></label>
        <label class="field"><span>${t("kho.exp")}</span><input id="gt-e-${i}" data-gt-exp="${esc(l.id)}" type="date" min="${esc(D.today)}" value="${esc(r.exp)}"></label></div>`}</li>`; }).join("")}</ul>`;
  }
  function directRead() {
    if (!of.rows || of.step === "review") return;
    const each = (k, fn) => document.querySelectorAll(`#oform-body [data-gt-${k}]`).forEach(el => { const r = of.rows[el.getAttribute("data-gt-" + k)]; if (r) fn(r, el); });
    each("on", (r, el) => { r.on = el.checked; }); each("src", (r, el) => { r.on = el.value === "" ? null : el.value === "xuong"; }); each("ncc", (r, el) => { r.ncc = el.value; }); each("exp", (r, el) => { r.exp = el.value; });
    each("cost", (r, el) => { if (!moneyBad(el)) r.cost = el.value.trim(); });
  }
  // Bước 1: kiểm rồi sang màn xem lại, chưa gửi gì.
  function directReview(o) {
    const on = directLines(o).filter(l => of.rows[l.id].on), bad = k => { of.error = t(k); renderOform(); };
    if (!of.kx) return;
    if (directLines(o).some(l => of.rows[l.id].on === null)) return bad("gt.needSrc");
    if (!on.length) return bad("gt.needLine");
    if (on.some(l => !/^\d+$/.test(of.rows[l.id].cost) || Number(of.rows[l.id].cost) >= 1e9)) return bad("kho.need.cost");
    if (on.some(l => of.rows[l.id].exp && of.rows[l.id].exp < D.today)) return bad("error.HH86_STOCK_EXPIRY");
    Object.assign(of, { step: "review", since: Date.now(), error: "" }); renderOform();
  }
  async function saveDirect(o, w) {
    of.busy = true; renderOform();
    const on = directLines(o).filter(l => of.rows[l.id].on);
    const snap = oformSnap(o, { scope: { orderId: o.id, direct: true }, kind: "rpc", fn: "hh86_kho_giao_thang", need: ["op", "repeat", "ton", "thieu"],
      body: { p_op: of.reqId, p_order: o.id, p_lines: on.map(l => { const r = of.rows[l.id]; return { line_id: l.id, cost: Number(r.cost), supplier_id: r.ncc || null, expires_on: r.exp || null }; }),
        // Đơn như đang hiện: máy chủ khóa đơn rồi so, đã khác thì không ghi gì (Codex soát b0efd1b mục 2). Dòng theo dõi kho không phải xưởng giao thì ghi rõ
        // "kho": người dùng đã chọn lấy từ kho; thiếu chữ đó máy chủ từ chối, không lặng lẽ trừ kho (27/12/2026, A3).
        p_seen: { total: o.total, lines: o.lines.map(l => Object.assign({ line_id: l.id, sku: l.sku, qty: l.qty, price: l.price }, of.rows[l.id] && of.rows[l.id].on === false ? { kho: true } : {})) } },
      view: [["pend.v.kind", t("gt.open")]].concat(on.map(l => ["gt.v.line", directLineText(l) + " · " + money(Number(of.rows[l.id].cost)) + "/" + unitText(l.unit)])) });
    const res = await pendSend(snap);   // đơn đã khác: gocRefused (submitOform)
    w.direct = { neg: !!res.thieu };
    return "";
  }
  const directDone = (oid, o, neg) => deliveredText(oid, o) + " " + t("gt.done") + (neg ? " " + t("kho.savedNeg") : "");
  // Bấm "Đã giao" lần đầu thì nhớ đơn đang hiện (giaoGoc). Lần xác nhận mà đơn đã khác thì không gửi: báo cũ → mới, phải bấm lại từ đầu (27/12/2026, B7).
  function deliverMoved(goc, o) { const rows = gocDiff(goc, gocOf(o, GIAO_GOC)); return rows.length ? t("goc.deliver", { no: o.no, list: gocText(rows) }) : ""; }
  // Máy chủ từ chối vì đơn vừa đổi: chưa ghi gì. Tải số mới rồi nói rõ đổi gì.
  async function deliverRefused(goc, o) {
    const chua = t("history.deliverFailed", { reason: t("error.HH86_DU_LIEU_DA_DOI") }), fresh = await reloadAll({ text: chua }), f = fresh && findOrder(o.id);
    return (f && deliverMoved(goc, f.o)) || chua;
  }
  async function markDelivered(c, o) {
    const goc = sheetState.giaoGoc;
    sheetState.confirmDeliver = null;
    if (deliverMoved(goc, o)) { setNotice(deliverMoved(goc, o)); renderSheet(); return; }
    delivering.add(c.id); refreshSheet();
    const w = sent("don:" + o.id, t("late.what.deliver", { no: o.no }));
    let msg, late, status = "ok";
    try {
      await mustW(sb.from("orders").update({ status: "delivered", so_goc: goc.raw }).eq("id", o.id).select("id").single());
      await reloadAll();
      if (!D) return;
      msg = deliveredText(o.id, o); late = deliveredLate(o.id, o);
    } catch (er) {
      if (er instanceof StaleSession) return;
      status = writeStatusOf(er); msg = failText("history.deliverFailed", er);
      if (gocRefused(er)) msg = await deliverRefused(goc, o);
      late = t("late.ofOrder", { no: o.no, msg });
      if (status === "unknown") {   // nút giao còn khóa tới khi tải lại xong
        if (ended(w, status)) tell(c.id, late, { name: c.name, w });
        await unsureReload(c.id, late, c.name, w, er);
        delivering.delete(c.id); if (D) refreshSheet();
        return;
      }
    }
    delivering.delete(c.id);
    ended(w, status); tell(c.id, msg, { name: c.name, w, late });
  }

  // ---------- Phần 2: sửa, hủy đơn chưa giao; điều chỉnh đơn đã giao ----------
  // Một tấm dùng chung (#oform). Mọi thay đổi đi qua máy chủ; máy chủ kiểm quyền và ghi nhật ký.
  // no: số của lần mở tấm. Sau một lần chờ, số khác nghĩa là người dùng đã đóng (hoặc mở tấm khác): không đụng tấm đang mở.
  const of = { mode: null, orderId: null, customerId: null, busy: false, error: "", no: 0 };
  // Số gốc của từng dòng lúc MỞ ô (Codex 70a3fe3..ae40cd8 lỗi 4): gửi kèm, máy chủ so với số hiện tại; khác thì từ chối.
  const adjBase = o => Object.fromEntries(o.lines.concat(o.removedLines || []).map(l => [l.id, L.lineBase(o, l.id)]));
  // Số hiện tại của một dòng đơn, bằng chữ để hiện: hàng đang tính cho khách (đã gồm điều chỉnh đã duyệt), tiền hàng, phần chờ duyệt.
  const lineGoods = (o, l) => L.effectiveLines(o, sku => productOf(sku).unit).rows.filter(r => r.sources[l.id] > 0)
    .map(r => (r.sku === l.sku ? "" : productOf(r.sku).name + " ") + t("adj.nowPart", { qty: nf.format(r.sources[l.id]), unit: unitText(r.unit), price: money(r.price) })).join(" + ") || t("adj.nowNone");
  function lineNow(o, l) {
    const mine = st => (o.adjustments || []).filter(x => x.lineId === l.id && x.status === st), sum = (xs, k) => xs.reduce((x, y) => x + Number(y[k] || 0), 0), wait = mine("pending");
    return lineGoods(o, l) + ", " + t("adj.nowGoods", { amount: money(l.amount + sum(mine("approved"), "goods")) })
      + (wait.length ? ", " + t("adj.nowPend", { qty: nf.format(sum(wait, "qty")), unit: unitText(l.unit), amount: money(sum(wait, "goods")) }) : "");
  }
  // ---------- SỐ GỐC dùng chung (chủ DUYỆT 27/12/2026, docs/plan.md mục "27 lỗi") ----------
  // Tấm đang mở mà máy khác sửa đơn thì app tải số mới về ngầm. Trước đây tấm lặng lẽ lấy số mới làm gốc, nên lưu là đè mà không ai biết.
  // Nay: of.goc là số NGƯỜI DÙNG ĐÃ THẤY (lúc mở, hoặc lần bấm "Đã xem số mới" gần nhất), of.gocMoi là số mới nhất đã đưa vào tấm. Hai bên khác nhau thì
  // tấm ghi rõ cũ → mới, khóa Lưu tới khi bấm "Đã xem số mới"; ô đã gõ giữ nguyên, ô chưa gõ lấy số mới (gocRebase). Gửi lên máy chủ luôn là of.goc
  // (cột so_goc, hoặc p_so_goc, p_seen của hàm): số vừa đổi mà app chưa kịp biết thì máy chủ từ chối, không ghi gì.
  const GOC = { edit: ["dong", "chiet_khau", "ngay"], cancel: ["tong", "dong"], reverse: ["giao", "tong", "dong"], shipcost: ["cuoc"], redate: ["ngay", "ly_do_ngay"], cost: ["dong", "gia_von", "cuoc"], direct: ["tong", "dong"], adj: ["dieu_chinh", "dong"] };
  const GIAO_GOC = ["tong", "dong"];
  // raw: đúng dạng máy chủ so (migration 20261227100000). see: chữ người dùng thấy, để báo cũ → mới.
  // unit_price so riêng (migration 20261228420000): dòng rất nhẹ thì giá đổi mà tiền làm tròn không đổi (Codex soát 59e8932 lỗi 3).
  const gocDong = (o, l) => { const b = L.lineBase(o, l.id); return { id: l.id, sku: l.sku, qty: b.qty, goods: b.goods, unit_price: l.price }; };
  function gocOf(o, keys) {
    const raw = {}, see = { tt: [t("goc.status"), t("dup.status." + o.status)] }, one = {
      giao: () => { raw.giao = o.deliveredAt; see.giao = [t("goc.delivered"), whenText(o.deliveredAt)]; },
      tong: () => { raw.tong = o.total; see.tong = [t("goc.total"), money(o.status === "delivered" ? L.effectiveLines(o).total : o.total)]; },
      chiet_khau: () => { raw.chiet_khau = o.discount || 0; see.chiet_khau = [t("goc.discount"), money(o.discount || 0)]; },
      ngay: () => { raw.ngay = o.deliveryOn || null; see.ngay = [t("order.deliveryDate"), fmtDate(o.deliveryOn)]; },
      ly_do_ngay: () => { raw.ly_do_ngay = o.deliveryDateReason || null; see.ly_do_ngay = [t("goc.dateReason"), o.deliveryDateReason || t("goc.none")]; },
      cuoc: () => { raw.cuoc = o.shippingCost; see.cuoc = [t("goc.ship"), o.shippingCost === null ? t("goc.none") : money(o.shippingCost)]; },
      dong: () => { raw.dong = o.lines.map(l => gocDong(o, l)).sort((a, b) => a.id < b.id ? -1 : 1);
        o.lines.forEach(l => { see["l:" + l.id] = [productOf(l.sku).name, o.status === "delivered" ? lineNow(o, l) : t("adj.nowPart", { qty: nf.format(l.qty), unit: unitText(l.unit), price: money(l.price) })]; }); },
      gia_von: () => { raw.gia_von = {}; o.lines.forEach(l => { raw.gia_von[l.id] = l.cost ? l.cost.cost : null; see["c:" + l.id] = [t("goc.cost", { name: productOf(l.sku).name }), l.cost ? money(l.cost.cost) : t("goc.none")]; }); },
      // Tấm Điều chỉnh (Codex 14db74e..f484b34, 27/12/2026): bản chụp CẢ ĐƠN. base là số gốc gửi kèm (adjBase); lich là mọi điều chỉnh và trạng thái, để
      // thấy cả thay đổi không làm đổi kg hay tiền của dòng (đổi nơi lấy hàng). Hàng hoàn về và lần giao lại cũng đổi số từng nơi.
      dieu_chinh: () => { raw.base = adjBase(o); one.giao(); raw.lich = lichOf(o.adjustments); raw.ve = (o.returned || []).map(g => g.id + ":" + !!g.voidedAt).sort();
        see.ve = [t("goc.returned"), nf.format(L.qty3((o.returned || []).reduce((x, g) => x + (g.voidedAt ? 0 : Number(g.qty)), 0)))]; },
    };
    keys.forEach(k => one[k]());
    return { raw, see, sig: JSON.stringify([raw, see]) };
  }
  // Các chỗ khác nhau, mỗi chỗ { label, was, now }.
  function gocDiff(a, b) {
    if (!a || !b || a.sig === b.sig) return [];
    const rows = [...new Set(Object.keys(a.see).concat(Object.keys(b.see)))].filter(k => !a.see[k] || !b.see[k] || a.see[k][1] !== b.see[k][1])
      .map(k => ({ label: (b.see[k] || a.see[k])[0], was: a.see[k] ? a.see[k][1] : t("goc.none"), now: b.see[k] ? b.see[k][1] : t("goc.none") }));
    // Hai lần giao khác nhau thì luôn nói rõ là đưa về rồi giao lại (giao lại trong cùng một phút thì chữ giờ giống nhau). Bản chụp nơi lấy hàng không có giờ giao.
    if (a.see.giao && b.see.giao && b.raw.giao && a.raw.giao !== b.raw.giao) return rows.filter(x => x.label !== a.see.giao[0]).concat({ label: a.see.giao[0], was: a.see.giao[1], now: t("goc.again", { time: b.see.giao[1] }) });
    return rows.length ? rows : [{ label: t("goc.other"), was: t("goc.before"), now: t("goc.after") }];
  }
  const gocText = rows => rows.map(x => t("goc.row", x)).join("; ");
  // Số trong tấm đã theo kịp số app vừa tải chưa. Gọi trước khi vẽ và trước khi lưu (sau khi đã đọc các ô đang gõ).
  function gocSync(o) {
    if (!GOC[of.mode] || !of.goc || !o || of.busy || of.wait || of.locked || pendOf(of.pendKey)) return;
    const now = gocOf(o, GOC[of.mode]);
    if (now.sig === of.gocMoi.sig) return;
    if (of.mode === "adj" && !canAdj(o)) return void (of.over = of.over || adjOver(o));
    gocRebase(o); of.gocMoi = now;
  }
  // App vừa tải số mới về trong lúc tấm đang mở: đơn này đổi thì hiện ngay cũ → mới (giữ ô đã gõ), không đổi thì không vẽ lại.
  function oformFresh() {
    if ($("oform").hidden || !of.mode || of.busy || of.wait || of.locked || pendOf(of.pendKey)) return;
    if (directGone()) return;
    const o = oformOrder();
    if (!o) { if (of.mode === "adj" && !of.over) { of.over = adjOver(null); renderOform(); } return; }
    if (GOC[of.mode] && of.goc && !of.over && gocOf(o, GOC[of.mode]).sig !== of.gocMoi.sig) { readOformInputs(); keepFocus(renderOform); }
  }
  // Tấm Điều chỉnh còn so nơi lấy hàng (of.nguonGoc, of.nguonMoi), hỏi máy chủ riêng nên về sau số của đơn.
  const gocMoved = () => !GOC[of.mode] || !of.goc ? [] : of.mode !== "adj" || !of.nguonGoc || !of.nguonMoi || of.nguonGoc.sig === of.nguonMoi.sig ? gocDiff(of.goc, of.gocMoi)
    : (of.goc.sig === of.gocMoi.sig ? [] : gocDiff(of.goc, of.gocMoi).filter(x => x.label !== t("goc.other"))).concat(gocDiff(of.nguonGoc, of.nguonMoi));
  // Ô chưa gõ (còn đúng số lúc mở) lấy số mới; ô đã gõ giữ nguyên.
  function gocRebase(o) {
    if (of.mode === "edit") {
      of.lines = of.lines.filter(x => !x.id || o.lines.some(l => l.id === x.id));
      o.lines.forEach(l => {
        const x = of.lines.find(y => y.id === l.id);
        if (!x) return of.lines.push(editLine(l));
        if (x.qty === x.orig.qty) x.qty = l.qty;
        if (x.price === x.orig.price) { x.price = l.price; x.source = "keep"; }
        x.orig = { qty: l.qty, price: l.price };
      });
      if (of.deliveryOn === of.origDeliveryOn) of.deliveryOn = o.deliveryOn || "";
      if (of.discount === of.origDiscount) of.discount = o.discount || 0;
      Object.assign(of, { origDeliveryOn: o.deliveryOn || "", origDiscount: o.discount || 0 });
    }
    if (of.mode === "cost") of.costs = Object.fromEntries(o.lines.map(l => {
      const x = of.costs[l.id], y = costCell(l);
      return [l.id, !x ? y : { cost: x.cost === x.orig ? y.cost : x.cost, note: x.note, orig: y.orig }];
    }));
    if (of.mode === "shipcost") { const y = shipCostText(o); if (of.shipCost === of.origShipCost) of.shipCost = y; of.origShipCost = y; }
    if (of.mode === "redate") {
      const y = { date: o.deliveryOn || D.today, reason: o.deliveryDateReason || "" };
      if (of.date === of.origRedate.date) of.date = y.date;
      if (of.reason === of.origRedate.reason) of.reason = y.reason;
      of.origRedate = y;
    }
    if (of.mode === "direct") { of.step = "fill"; directRows(o); }
    if (of.mode === "adj") {   // ô chưa gõ tự lấy số mới (fixVal chỉ giữ ô đã gõ); dòng đang sửa không còn đúng là dòng đó thì bắt chọn lại
      const r = fixRows(o).find(x => x.key === of.fixKey);
      if (of.lineId && !adjLine(o)) of.lineId = "";
      if (of.fixKey && of.fixKey !== "new" && of.fixKey !== "none" && !(r && fixSame(r) === of.fixRef)) { fixSelect(o, "none"); if (of.kind === "entry_fix") of.reason = ""; }
      of.xuong = null;
    }
  }
  const editLine = l => ({ id: l.id, sku: l.sku, qty: l.qty, price: l.price, source: "keep", removed: false, orig: { qty: l.qty, price: l.price } });
  const costCell = l => { const v = l.cost ? String(l.cost.cost) : ""; return { cost: v, note: "", orig: v }; };
  const shipCostText = o => o.shippingCost === null ? "" : String(o.shippingCost);
  // Vừa bị từ chối vì số đã đổi: khối "trước … nay …" có thể nằm khuất dưới mép màn, cuộn vừa đủ cho thấy.
  function toMoved(sel) { const e = document.querySelector(sel); if (e) e.scrollIntoView({ block: "nearest" }); }
  // Việc máy khác vừa ghi vào đơn từ lúc người dùng xem (chủ yêu cầu 26/12/2026): trả hàng thì nói rõ đã trả bao nhiêu, lúc mấy giờ, đã duyệt hay đang chờ.
  function gocEvents() {
    const o = oformOrder(); if (of.mode !== "adj" || !o || !of.goc) return [];
    const cu = new Set(of.goc.raw.lich);
    return o.adjustments.filter(a => !cu.has(a.id + ":" + a.status)).map(a => ({ a, text: adjEvent(a) }));
  }
  const adjEvent = a => t(a.kind === "return" ? "goc.evReturn" : a.qty ? "goc.evQty" : "goc.evMoney", {
    kind: t("adj.kind." + a.kind), name: productOf(a.sku).name, qty: (a.kind !== "return" && a.qty > 0 ? "+" : "") + nf.format(a.kind === "return" ? -a.qty : a.qty) + " " + unitText(a.unit),
    amount: money(a.goods), from: a.nguon ? t("goc.evFrom." + a.nguon) : "", time: vnWhen(a.at), status: t("adj.status." + a.status) });
  function gocHtml() {
    const all = gocMoved(); if (!all.length) return "";
    const ev = gocEvents(), rows = ev.length ? all.filter(x => x.label !== t("goc.other")) : all, o = oformOrder(), l = of.mode === "adj" && of.kind === "return" && o && adjLine(o), tra = l ? ev.filter(x => x.a.kind === "return" && x.a.lineId === l.id && x.a.status !== "rejected") : [];
    const bo = of.mode === "adj" ? of.fixBo : [], cho = of.mode === "adj" && of.kind === "entry_fix" && fixNccState() === "wait";
    return `<div data-goc-moved role="alert"><p class="error small">${t(of.tuChoi ? "goc.headRefused" : "goc.head")}</p>
      ${tra.length ? `<p class="error small" data-goc-returned><b>${esc(t("goc.returnedNow", { list: tra.map(x => priorText(x.a)).join("; "), left: nf.format(L.lineLeft(o, l.id)), unit: unitText(l.unit), wait: tra.some(x => x.a.status === "pending") ? t("goc.leftWait") : "" }))}</b></p>` : ""}
      <ul class="small">${ev.filter(x => !tra.includes(x)).map(x => `<li data-goc-ev>${esc(x.text)}</li>`).join("")}${rows.map(x => `<li>${esc(t("goc.row", x))}</li>`).join("")}${bo.map(x => `<li class="error" data-fix-src>${esc(x)}</li>`).join("")}</ul>
      <p class="small">${t(of.mode !== "adj" ? "goc.tail" : tra.length ? "goc.tailReturn" : "goc.tailAdj")}</p><button type="button" class="secondary" data-goc-seen${cho ? " disabled" : ""}>${t("adj.movedSeen")}</button></div>`;
  }
  // Bấm "Đã xem số mới": bản chụp thay bằng số đang hiện. Nơi lấy hàng chưa đọc được thì giữ bản cũ, đọc xong khác thì hỏi lại.
  function gocSeen() {
    of.goc = of.gocMoi; Object.assign(of, { tuChoi: false, error: "", fixBo: [] });
    if (of.mode === "adj" && of.nguonMoi && fixNccState() === "ready") of.nguonGoc = of.nguonMoi;
  }
  // Máy chủ từ chối vì số đã đổi: chưa ghi gì. Giữ nguyên tấm và mọi ô đã gõ, chỉ tải số mới về rồi để người dùng xem (không mở lại tấm trống).
  // HH86_STOCK_SOURCE: ở Giao thẳng nghĩa là có dòng vừa bật theo dõi kho ở máy khác (tải lại để chọn); ở Điều chỉnh có câu báo riêng.
  const GOC_CODES = ["HH86_DU_LIEU_DA_DOI", "HH86_STOCK_ORDER_CHANGED"];
  const gocRefused = er => !!er && (!!er.hh86Changed || GOC_CODES.includes(errCodeOf(er)) || (of.mode === "direct" && errCodeOf(er) === "HH86_STOCK_SOURCE"));
  async function gocReload(lan) {
    const no = of.no, cid = of.customerId, name = nameOf(cid), chua = t("adj.dataChangedOnly");   // câu dài hơn có "App đã tải lại số mới": chỉ dùng khi tải lại được
    of.pendKey = null; newOformIds(); Object.assign(of, { busy: false, error: chua, tuChoi: true });
    ended(lan, "failed");
    const gone = fresh => void tell(cid, fresh ? t("adj.dataChanged") : chua, { name, w: lan });
    if (of.mode === "adj") {
      const r = await fixReload({ text: chua });
      if (r === "gone") return gone(loadedSeq === reloadSeq && !staleData);
      if (r === "ok" && !of.over && !gocMoved().length) { of.error = t("adj.dataChanged"); keepFocus(renderOform); }
      return void toMoved("#oform-body [data-goc-moved]");
    }
    of.wait = true; renderOform();
    const fresh = await reloadAll({ text: chua });
    if (of.no !== no) return gone(fresh);
    readOformInputs(); of.wait = false;
    if (directGone(false, lan)) return;
    const f = fresh && findOrder(of.orderId);
    if (f) gocSync(f.o);
    of.error = !fresh ? chua : gocMoved().length ? "" : t("adj.dataChanged");
    if (of.mode === "direct") { of.step = "fill"; if (fresh) return directLoad().then(() => toMoved("#oform-body [data-goc-moved]")); }   // sản phẩm vừa bật kho ở máy khác: phải đọc lại
    keepFocus(renderOform); toMoved("#oform-body [data-goc-moved]");
  }
  function openOform(mode, c, o, from) {
    // Còn lần ghi chưa rõ của đơn này (hủy giao, trả hàng, chi phí đơn): hiện lại ô đã khóa với đúng nội dung đã gửi, không mở ô mới.
    pendDrop("oform");   // ô cũ đã đóng: bản chụp của nó không còn (không khôi phục)
    Object.assign(of, { mode, orderId: o.id, customerId: c.id, busy: false, wait: false, locked: false, stale: false, over: null, error: "", from: null, pendKey: null, no: of.no + 1, tok: {}, goc: null, gocMoi: null, tuChoi: false, reqId: crypto.randomUUID() });   // tok: chữ sai trong ô tiền của lần mở này (moneyOwner)
    if (GOC[mode]) of.goc = of.gocMoi = gocOf(o, GOC[mode]);
    if (mode === "edit") {
      of.deliveryOn = of.origDeliveryOn = o.deliveryOn || "";
      of.lines = o.lines.map(editLine);
      of.addSku = "";
      of.discount = o.discount || 0; of.origDiscount = o.discount || 0;
    }
    if (mode === "cancel") { of.reason = ""; initReasonShip(""); }
    if (mode === "ship") initReasonShip(orderReasonCode(o));
    if (mode === "shipvoid") Object.assign(of, { shipId: from, voidReason: "", from: null });
    if (mode === "rg") { Object.assign(of, { srcKey: "", lineId: "", qty: "", cond: "", payer: "", payerTouched: false, rgNote: "" }); rgPickSource(o, ""); }
    if (mode === "rgvoid") Object.assign(of, { rgId: from, voidReason: "", from: null });
    if (mode === "reverse") {
      const hasAdj = o.adjustments.some(a => a.status === "approved");
      Object.assign(of, { kind: hasAdj ? "cancel_order" : "undo_delivery", reason: "", monthClosed: null });
      initReasonShip("");
      // Tháng của lần giao đã chốt chưa: hỏi máy chủ (mọi vai trò hỏi được, chỉ trả có/không).
      sb.rpc("hh86_thang_da_chot", { p_day: o.deliveryOn || deliveredDateOf(o) }).then(r => {
        if (D && of.mode === "reverse" && of.orderId === o.id && r && !r.error && of.monthClosed !== !!r.data) { readOformInputs(); of.monthClosed = !!r.data; keepFocus(renderOform); }
      });
    }
    if (mode === "direct") { Object.assign(of, { step: "fill", rows: {}, kx: null, gtMo: false, since: 0, gtNo: o.no }); directLoad(); }
    if (mode === "shipcost") of.shipCost = of.origShipCost = shipCostText(o);
    if (mode === "redate") { Object.assign(of, { date: o.deliveryOn || D.today, reason: o.deliveryDateReason || "" }); of.origRedate = { date: of.date, reason: of.reason }; }
    if (mode === "adj") { Object.assign(of, { lineId: o.lines.length ? o.lines[0].id : "", kind: "short", qty: "", toSku: "", toPrice: "", dir: "down", amount: "", reason: "",
      fixKey: "", fixSku: "", fixPrice: "", fixVal: {}, fixTen: {}, fixFrom: "", fixBo: [], xuong: null, nguonGoc: null, nguonMoi: null }); initReasonShip(""); }
    if (mode === "cost") Object.assign(of, { from: from || "sheet",
      costs: Object.fromEntries(o.lines.map(l => [l.id, costCell(l)])),
      expKind: "foam", expAmount: "", expNote: "", expReqId: newReqId() });
    renderOform();
    $("oform").hidden = false;
    if (mode === "cost") lotLoad(o.id);
  }
  function closeOform() { $("oform").hidden = true; of.mode = null; of.pendKey = null; of.no++; }
  // of.wait: lưu không được, đang tải lại (Codex 3f8d9da..e80de0e lỗi 3): nút Lưu khóa tới khi báo xong, kể cả khi tấm vẽ lại; vẫn gõ và đóng được.
  // Lần gửi của tấm. Mã lần ghi: điều chỉnh, hủy giao có reqId; cước, hàng hoàn về cũng vậy; giá vốn và chi phí có expReqId; loại khác không gửi mã.
  const sentOform = (orderId, x, no) => sent("don:" + orderId, t("oform.title." + x.mode, { no }), ["adj", "reverse", "ship", "cancel", "rg"].includes(x.mode) ? x.reqId : x.mode === "cost" ? x.expReqId : null);
  // Thất bại chắc chắn: mã lần ghi của ô được bỏ, lần lưu sau là lần ghi mới.
  function newOformIds() { if (of.reqId) of.reqId = newReqId(); if (of.expReqId) of.expReqId = newReqId(); }
  // Bản chụp của ô đơn: nội dung gửi + toàn bộ ô lúc bấm lưu (để hiện lại đúng như đã gửi). Một đơn chỉ có một lần ghi chưa rõ.
  function oformSnap(o, x) {
    const keep = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(of).filter(([k]) => !["busy", "wait", "tok", "error", "locked", "pendKey", "no"].includes(k)))));
    const snap = Object.assign({ key: "oform:" + o.id, dlg: "oform", scope: { orderId: o.id }, ctx: { cid: of.customerId, orderId: o.id, no: o.no, mode: of.mode, of: keep, notices: x.notices || null } }, x);
    delete snap.notices;
    of.pendKey = snap.key;
    return snap;
  }
  // Khách tự trả nhà xe: không có số tiền, cách trả -> hiện câu tiếng Việt của trường hợp (Codex 0785853..27d793e lỗi 10).
  const shipView = ship => !ship ? [] : ship.payer_case === "customer_paid" || !ship.method ? [["pend.v.ship", t("ship.case." + ship.payer_case)]]
    : [["pend.v.ship", t("pend.shipText", { amount: money(ship.amount), method: t("pay.method." + ship.method) })]];
  PEND.oform = {
    show(snap, msg) {
      const c = findCustomer(snap.ctx.cid), f = findOrder(snap.ctx.orderId);
      if (!c || !f) return false;
      Object.assign(of, snap.ctx.of, { busy: false, wait: false, locked: false, error: msg || snap.msg || t("pend.title"), pendKey: snap.key });
      renderOform();
      $("oform").hidden = false;
      return true;
    },
    async run(snap, resend) {
      of.busy = true; of.error = ""; renderOform();
      const no = of.no, cid = snap.ctx.cid, name = nameOf(cid), lan = sentOform(snap.ctx.orderId, Object.assign({}, snap.ctx.of, { mode: snap.ctx.mode }), snap.ctx.no);
      try {
        const res = await pendSend(snap, resend);
        const n = snap.ctx.notices || {}, rejected = !!res && res.status === "rejected";
        await reloadAll(rejected ? { text: n.rejected } : undefined);   // tấm còn khóa (busy) tới khi tải xong: người dùng chưa đóng được
        of.busy = false; of.pendKey = null;
        const mine = of.no === no; if (mine) closeOform();
        const f = findOrder(snap.ctx.orderId);
        // Chi phí đơn: bước sau (duyệt lãi) chưa chạy; mở lại ô giá vốn từ số máy chủ để lưu tiếp phần còn lại.
        if (mine && snap.ctx.mode === "cost" && f && isOwner()) { openOform("cost", f.c, f.o, snap.ctx.of.from); of.error = t("pend.costDone"); renderOform(); return; }
        // Lần ghi trước (gửi lại, máy chủ trả kết quả cũ) đã bị từ chối: báo rõ là bị từ chối.
        if (snap.ctx.mode === "direct") { if (ended(lan, "ok")) tell(cid, directDone(snap.ctx.orderId, { no: snap.ctx.no }, res.thieu), { name, own: mine, w: lan, late: t("late.ofOrder", { no: snap.ctx.no, msg: t("gt.late") }) }); return; }
        if (ended(lan, rejected ? "failed" : "ok")) tell(cid, rejected ? (n.rejected || "")
          : n.any || (res && res.status === "approved" ? n.approved : n.pending) || "", { name, own: mine, w: lan });
      } catch (er) {
        of.busy = false;
        if (er instanceof StaleSession) return;
        if (pend[snap.key]) {
          snap.msg = t("pend.stillUnknown"); pend[snap.key] = snap; pendSave();
          of.error = snap.msg; renderOform();
          reloadAll({ status: "unknown", error: er }).then(() => { if (of.pendKey === snap.key && !$("oform").hidden && of.mode) renderOform(); });
        } else if (snap.ctx.mode === "cost" || (er && er.hh86DupNo)) {
          // Codex 70a3fe3..ae40cd8 lỗi 7: ô giá vốn gửi lại chi phí mà bị hủy (chọn "Không ghi") hoặc thất bại chắc chắn: giá vốn có thể
          // đã ghi ở lần lưu đầu. Không giữ ô cũ (bấm Lưu sẽ ghi thêm dòng giá vốn): đóng, tải lại, mở lại theo số máy chủ.
          of.pendKey = null; of.locked = true;
          const msg = er && er.hh86DupNo ? (snap.ctx.costsDone ? t("cost.costOnlyNo", { msg: er.message }) : er.message)
            : (snap.ctx.costsDone ? t("cost.costOnly", { reason: reasonPartial(er) }) : t("oform.failed", { reason: reason(er) }));
          of.error = msg; renderOform();
          ended(lan, snap.ctx.costsDone ? "unknown" : "failed");
          const fresh = await reloadAll({ text: msg });
          if (of.no !== no) return void tell(cid, msg, { name, w: lan });   // đã đóng hoặc mở tấm khác trong lúc tải
          closeOform();
          const f = fresh && findOrder(snap.ctx.orderId);
          if (snap.ctx.mode === "cost" && f && isOwner()) { openOform("cost", f.c, f.o, snap.ctx.of.from); of.error = msg; renderOform(); return; }
          tell(cid, msg, { name, own: true, w: lan });
        } else if (gocRefused(er)) {
          await gocReload(lan);   // gửi lại mà đơn đã được sửa ở máy khác: như submitOform
        } else {
          of.pendKey = null; newOformIds();
          of.error = t("oform.failed", { reason: reason(er) }); renderOform();
        }
      }
    },
    async close(snap) {
      pendClear(snap.key);
      closeOform();
      const name = nameOf(snap.ctx.cid), at = state.screen, lan = sentOform(snap.ctx.orderId, Object.assign({}, snap.ctx.of, { mode: snap.ctx.mode }), snap.ctx.no);
      const fresh = await reloadAll({ text: t("write.unknown") });   // lỗi 5: như ô tiền (moneyPend)
      if (!ended(lan, "unknown")) return;
      if (!fresh) tellLate(snap.ctx.cid, t("late.ofOrder", { no: snap.ctx.no, msg: t("write.unknown") }), name, lan);
      else tell(snap.ctx.cid, t("pend.checkSheet"), { name, own: at, w: lan });
    },
  };
  const adjLine = o => o.lines.find(l => l.id === of.lineId) || null;   // dòng đã chọn không còn trong đơn thì để trống, bắt chọn lại, không nhảy sang dòng khác (27/12/2026, A4)
  // Ô chưa được lưu: đang gửi, đang tải lại, đã khóa, tải lại chưa được (số trên màn là số cũ: of.stale), Sửa ghi sai mà chưa chọn dòng, hoặc đơn đã
  // đổi mà chưa xem số mới.
  const oformHeld = o => of.busy || of.wait || of.locked || of.stale || !!of.over || gocMoved().length > 0 || (of.mode === "adj" && (!o || fixGone(o)));
  function oformOrder() { const f = findOrder(of.orderId); return f ? f.o : null; }
  function oformFoot(saveKey) {
    return `${of.error ? `<p class="error small" role="alert">${esc(of.error)}</p>` : ""}${gocHtml()}
      ${of.stale ? `<p class="error small" role="alert" data-fix-stale>${esc(t("adj.fixReloadFail"))} <button type="button" class="link" data-fix-reload>${t("adj.fixReload")}</button></p>` : ""}
      <div class="stack"><button type="submit" class="primary big" id="oform-save"${oformHeld(oformOrder()) ? " disabled" : ""}>${t(of.busy ? "oform.saving" : saveKey)}</button>
      <button type="button" class="secondary" data-oclose>${t("oform.close")}</button></div>`;
  }
  function renderOform() {
    const sn = pendOf(of.pendKey);
    // Ô đang khóa hiện ĐÚNG nội dung đã gửi (Codex 8083164..a073733 lỗi 3): chữ gõ, dán thêm trong lúc chờ (cả chữ sai) không được ở lại trong ô.
    if (sn && of.mode) { Object.assign(of, JSON.parse(JSON.stringify(sn.ctx.of))); if (of.tok) badText.delete(of.tok); }
    gocSync(D && of.mode ? oformOrder() : null);
    renderOformBody();
    $("oform").classList.toggle("keep", !!of.stale);   // tải lại hỏng thì mọi tấm bị ẩn vì là số cũ; tấm này ở lại, không nêu số cũ, để bấm Tải lại
    moneyIn("oform-body"); decIn("oform-body");
    if (sn && of.mode) pendLock($("oform-body"), sn, of.busy);
    // Đang gửi: nội dung gửi đi đã chốt, chữ gõ thêm sẽ mất. Khóa mọi ô tới khi có trả lời (27/12/2026, C1).
    else if (of.busy) $("oform-body").querySelectorAll("input, select, textarea, button").forEach(el => { el.disabled = true; });
  }
  const adjReasonHtml = () => `<label class="field"><span>${t("adj.reason")}</span><textarea id="oadj-reason" rows="2" maxlength="500" placeholder="${esc(t("adj.reasonPh"))}">${esc(of.reason)}</textarea></label>`;
  function renderOformBody() {
    if (of.over) return void ($("oform-body").innerHTML = `<div class="sheet-head"><strong>${t("oform.title.adj", { no: of.over.no })}</strong></div><p class="card-sub">${esc(of.over.name)}</p>
      <p class="error" role="alert" data-fix-over>${esc(of.over.msg)}</p><div class="stack"><button type="button" class="secondary" data-oclose>${t("oform.close")}</button></div>`);
    const c = findCustomer(of.customerId), o = oformOrder();
    if (!c || !o) { closeOform(); return; }
    const head = `<div class="sheet-head"><strong>${t("oform.title." + of.mode, { no: o.no })}</strong></div>
      <p class="card-sub"><span data-ten="${esc(c.id)}">${esc(c.name)}</span> · ${esc(c.code)}</p>`;
    let body = "";
    if (of.mode === "direct") {
      const rv = of.step === "review", can = of.kx && directLines(o).length;
      return void ($("oform-body").innerHTML = head + directBody(o) + (can ? oformFoot(rv ? "gt.confirm" : "gt.review")
        : `${of.error ? `<p class="error small" role="alert">${esc(of.error)}</p>` : ""}<div class="stack"><button type="button" class="secondary" data-oclose>${t("oform.close")}</button></div>`));
    }
    if (of.mode === "edit") {
      const goods = of.lines.filter(l => !l.removed).reduce((x, l) => x + L.lineAmount(l.qty, l.price), 0);
      body = `<ul class="lines">${of.lines.map((l, i) => {
        const p = productOf(l.sku);
        if (l.removed) return `<li class="line removed"><div class="line-head"><span><s>${esc(p.name)}</s> · ${t("oedit.willRemove")}</span>
          <button type="button" class="link" data-ounremove="${i}">${t("oedit.undo")}</button></div></li>`;
        return `<li class="line"><div class="line-head"><span>${esc(p.name)}${l.id ? "" : ` <span class="badge new">${t("oedit.new")}</span>`}</span>
          <button type="button" class="link danger" data-oremove="${i}">${t("oedit.remove")}</button></div>
          <div class="line-grid"><label><span class="small muted">${t("order.qty")} (${unitText(p.unit)})</span>
            <input ${DEC} value="${esc(qtyShow(l.qty))}" data-oqty="${i}"></label>
          <label><span class="small muted">${t("order.unitPrice")}</span>
            <input class="price" type="number" inputmode="numeric" min="0" step="1000" value="${l.price}" data-oprice="${i}"></label></div>
          <div class="line-amount">${t("order.lineAmount")}: <b class="money" data-lamt="${i}">${money(L.lineAmount(l.qty, l.price))}</b></div></li>`;
      }).join("")}</ul>
        <div class="field"><span>${t("oedit.add")}</span><div class="row-inline">
          <select id="oedit-add">${`<option value="">${t("oedit.pickProduct")}</option>` + D.products.filter(p => p.active !== false)
            .map(p => `<option value="${esc(p.sku)}"${of.addSku === p.sku ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
          <button type="button" class="secondary" data-oadd>${t("oedit.addBtn")}</button></div></div>
        ${o.undone ? `<p class="small redeliver-note">${t(o.deliveryDateReason ? "rev.editDateSet" : "rev.editDateToday", { date: fmtDate(o.deliveryOn) })}</p>`
          : `<label class="field"><span>${t("order.deliveryDate")}</span><input id="oedit-date" type="date" value="${esc(of.deliveryOn)}"></label>`}
        ${canDiscount() ? `<label class="field"><span>${t("order.discount")}</span><input id="oedit-discount" type="number" inputmode="numeric" min="0" step="1000" value="${of.discount || ""}"></label>` : ""}
        <p class="row"><span>${t("oedit.goodsAfter")}</span> <b class="money" id="oedit-goods">${money(goods - (of.discount || 0))}</b></p>
        <p class="muted small">${t("oedit.hint")}</p>`;
      return void ($("oform-body").innerHTML = head + body + oformFoot("oedit.save"));
    }
    if (of.mode === "cost") {
      const delivered = o.status === "delivered";
      const over = costOverrides(o), p = L.orderProfit(D, o, over, pendingExpense());
      const exps = (o.expenses || []).map(e => `<li class="row small"><span>${esc(expenseName(e.kind))}${e.note ? " · " + esc(e.note) : ""} · ${fmtDate(L.dateOf(e.at))}</span><b class="money">${money(e.amount)}</b></li>`).join("")
        + (o.shippingCost ? `<li class="row small"><span>${t("exp.shipping")}</span><b class="money">${money(o.shippingCost)}</b></li>` : "");
      body = `<p class="small ${o.profitApprovedAt ? "muted" : "warn-text"}">${o.profitApprovedAt
          ? t("cost.approvedAt", { date: fmtDate(L.dateOf(o.profitApprovedAt)), who: whoName(o.profitApprovedBy) }) : t("cost.notApproved")}</p>
        ${delivered ? `<p class="muted small">${t("cost.deliveredHint")}</p>` : ""}
        <ul class="lines">${o.lines.map(l => {
          const pr = productOf(l.sku), x = of.costs[l.id] || costCell(l);
          const cur = over[l.id] !== undefined ? over[l.id] : (l.cost ? l.cost.cost : null);
          return `<li class="line"><div class="line-head"><span>${esc(pr.name)} · ${nf.format(l.qty)} ${unitText(l.unit)} × ${money(l.price)}</span></div>
            <div class="cost-row"><label><span class="small muted">${t("cost.label", { unit: unitText(l.unit) })}</span>
              <input class="price" type="number" inputmode="numeric" min="0" step="1000" value="${esc(x.cost)}" data-ccost="${esc(l.id)}"></label>
              <div class="small cost-source${l.cost && l.cost.source === "customer" ? " promised" : ""}">${l.cost
                ? esc(costSourceText(l.cost.source, l.cost.source === "customer" ? customerCostDate(o, l) : null)) + (l.cost.note ? " · " + esc(l.cost.note) : "")
                : t("cost.missing")}</div>
              <input type="text" class="cost-note" maxlength="500" value="${esc(x.note)}" data-ccnote="${esc(l.id)}" placeholder="${esc(t(delivered ? "cost.reasonPh" : "cost.notePh"))}">
              ${marginHtml(l.price, cur, l.unit)}</div></li>`;
        }).join("")}</ul>${lotCostBox(o)}
        <div class="block"><div class="block-title small">${t("exp.title")}</div>
          <ul class="exp-list">${exps || `<li class="muted small">${t("exp.none")}</li>`}</ul>
          <div class="exp-add"><select id="ocost-kind" aria-label="${esc(t("exp.kind"))}">${EXPENSE_KINDS.map(k => `<option value="${k}"${of.expKind === k ? " selected" : ""}>${esc(expenseName(k))}</option>`).join("")}</select>
            <input id="ocost-amount" type="number" inputmode="numeric" step="1000" value="${esc(of.expAmount)}" placeholder="${esc(t("exp.amount"))}" aria-label="${esc(t("exp.amount"))}">
            <input id="ocost-note" type="text" maxlength="500" value="${esc(of.expNote)}" placeholder="${esc(t("exp.notePh"))}" aria-label="${esc(t("exp.notePh"))}"></div>
          <p class="muted small">${t("exp.adjustHint")}</p></div>
        ${profitHtml(p)}`;
      return void ($("oform-body").innerHTML = head + body + oformFoot(o.profitApprovedAt ? "cost.save" : "cost.saveApprove"));
    }
    if (of.mode === "reverse") {
      const direct = me.role === "owner";
      const hasAdj = o.adjustments.some(a => a.status === "approved"), pendAdj = o.adjustments.some(a => a.status === "pending");
      body = `<p class="muted small">${t("rev.deliveredOn", { date: fmtDate(deliveredDateOf(o)), amount: money(L.effectiveLines(o).total) })}</p>
        <p class="rev-guide small" data-rev-guide>${t("rev.guide")}</p>
        <div class="field"><span>${t("rev.kind")}</span><div class="chips" role="group">${["undo_delivery", "cancel_order"].map(k =>
          `<button type="button" class="chip${of.kind === k ? " active" : ""}" data-orkind="${k}"${k === "undo_delivery" && hasAdj ? " disabled" : ""}>${t("rev.kind." + k)}</button>`).join("")}</div></div>
        <p class="muted small">${t("rev.kindHint." + of.kind)}</p>
        ${hasAdj ? `<p class="muted small" data-rev-hasadj>${t("rev.hasAdj")}</p>` : ""}
        ${pendAdj ? `<p class="warning small" data-rev-pendadj>${t("rev.pendAdj")}</p>` : ""}
        ${o.paid > 0 ? `<p class="small" data-rev-paid>${t("rev.paid", { amount: money(o.paid) })}</p>` : ""}
        ${of.monthClosed ? `<p class="warning small" data-rev-closed>${t("rev.closedWarn", { month: fmtDate(o.deliveryOn || deliveredDateOf(o)).slice(3) })}</p>` : ""}
        ${reasonFieldsHtml()}
        ${of.kind === "cancel_order" ? cancelKindHtml() : ""}
        ${direct ? shipFieldsHtml(true) : ""}
        <p class="muted small">${t(direct ? "rev.willApply" : "rev.willPend")}</p>`;
      return void ($("oform-body").innerHTML = head + body + oformFoot(direct ? "rev.saveDirect" : "rev.saveRequest"));
    }
    if (of.mode === "shipcost") {
      const prev = (o.reversals || []).filter(r => r.kind === "undo_delivery" && r.status === "approved" && r.oldShip)
        .sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt)))[0];
      body = `<p class="muted small">${t("shipcost.hint")}</p>
        ${prev ? `<p class="muted small" data-shipcost-prev>${t("shipcost.prev", { amount: money(prev.oldShip) })}</p>` : ""}
        <label class="field"><span>${t("shipcost.amount")}</span><input id="of-shipcost" type="number" inputmode="numeric" min="0" step="1000" value="${esc(of.shipCost)}"></label>`;
      return void ($("oform-body").innerHTML = head + body + oformFoot("shipcost.save"));
    }
    if (of.mode === "redate") {
      body = `<p class="muted small">${t("rev.redateHint")}</p>
        <label class="field"><span>${t("order.deliveryDate")}</span><input id="oredate-date" type="date" value="${esc(of.date)}"></label>
        <label class="field"><span>${t("rev.redateReason")}</span><textarea id="oredate-reason" rows="2" maxlength="500" placeholder="${esc(t("rev.redateReasonPh"))}">${esc(of.reason)}</textarea></label>`;
      return void ($("oform-body").innerHTML = head + body + oformFoot("rev.redateSave"));
    }
    if (of.mode === "cancel") {
      const direct = me.role === "owner";
      body = `<p>${t(direct ? "ocancel.directHint" : "ocancel.requestHint")}</p>
        ${reasonFieldsHtml()}
        ${cancelKindHtml()}
        ${direct ? shipFieldsHtml(true) : ""}
        ${direct && o.shippingCost ? `<p class="muted small" data-lost-ship>${t("ship.lostOutbound", { amount: money(o.shippingCost) })}</p>` : ""}`;
      return void ($("oform-body").innerHTML = head + body + oformFoot(direct ? "ocancel.saveDirect" : "ocancel.saveRequest"));
    }
    if (of.mode === "ship") {
      const why = o.status === "cancelled" ? reasonText(o.cancelReasonCode, o.cancelReason) : orderReasonCode(o) ? t("rcode." + orderReasonCode(o)) : "";
      body = `${why ? `<p class="small" data-ship-why>${t("ship.why", { reason: esc(why) })}</p>` : ""}
        ${(o.shippings || []).length ? `<div class="small muted">${t("ship.existing")}</div>${o.shippings.map(x => shipLineHtml(x, true)).join("")}` : ""}
        ${shipFieldsHtml(false)}
        <label class="field"><span>${t("ship.note")}</span><input id="of-shipnote" type="text" maxlength="500" value="${esc(of.shipNote)}" placeholder="${esc(t("ship.notePh"))}"></label>`;
      return void ($("oform-body").innerHTML = head + body + oformFoot("ship.save"));
    }
    if (of.mode === "shipvoid") {
      const x = (o.shippings || []).find(s => s.id === of.shipId);
      if (!x) { closeOform(); return; }
      body = `${shipLineHtml(Object.assign({}, x, { voidedAt: null }), true)}
        <p class="small" data-void-hint>${t(x.fee && !x.fee.voided ? "ship.voidHintFee" : "ship.voidHint")}</p>
        <label class="field"><span>${t("ship.voidReason")}</span><textarea id="of-voidreason" rows="2" maxlength="500" placeholder="${esc(t("ship.voidReasonPh"))}">${esc(of.voidReason)}</textarea></label>`;
      return void ($("oform-body").innerHTML = head + body + oformFoot("ship.voidSave"));
    }
    if (of.mode === "rg") return void ($("oform-body").innerHTML = head + rgFormHtml(o) + oformFoot("rg.save"));
    if (of.mode === "rgvoid") {
      const g = (o.returned || []).find(x => x.id === of.rgId);
      if (!g) { closeOform(); return; }
      body = `${rgLineHtml(Object.assign({}, g, { voidedAt: null }), true)}
        <p class="small" data-rg-void-hint>${t(g.condition === "discard" && g.payer === "customer" ? "rg.voidHintCustomer" : g.condition === "discard" ? "rg.voidHintShop" : "rg.voidHintResell")}</p>
        <label class="field"><span>${t("rg.voidReason")}</span><textarea id="of-voidreason" rows="2" maxlength="500" placeholder="${esc(t("rg.voidReasonPh"))}">${esc(of.voidReason)}</textarea></label>`;
      return void ($("oform-body").innerHTML = head + body + oformFoot("rg.voidSave"));
    }
    if (of.stale) return void ($("oform-body").innerHTML = head + (of.kind === "return" ? "" : adjReasonHtml()) + oformFoot("adj.save"));
    // Điều chỉnh
    const line = adjLine(o);
    const late = L.isLateAdjustment(of.kind, deliveredDateOf(o), D.today, D.returnDays);
    const pv = adjPreview(o, line);
    body = `<p class="muted small">${t("adj.deliveredOn", { date: fmtDate(deliveredDateOf(o)), n: Math.max(0, L.daysBetween(deliveredDateOf(o), D.today)) })}</p>
      ${of.kind === "entry_fix" ? "" : `<label class="field"><span>${t("adj.line")}</span><select id="oadj-line">${line ? "" : `<option value="" selected>${t("adj.pickLine")}</option>`}${o.lines.map(l => `<option value="${esc(l.id)}"${l.id === (line && line.id) ? " selected" : ""}>${esc(productOf(l.sku).name)} · ${nf.format(l.qty)} ${unitText(l.unit)} × ${money(l.price)}${o.adjustments.some(x => x.lineId === l.id && x.status === "approved" && x.qty) ? " · " + esc(t("adj.lineNow", { now: lineGoods(o, l) })) : ""}</option>`).join("")}</select></label>`}
      <div class="field"><span>${t("adj.kind")}</span><div class="chips" role="group">${["short", "return", "wrong_item", "price_change", "entry_fix"]
        .map(k => `<button type="button" class="chip${of.kind === k ? " active" : ""}" data-okind="${k}">${t("adj.kind." + k)}</button>`).join("")}</div></div>
      <p class="muted small">${t("adj.kindHint." + of.kind)}</p>
      ${of.kind === "entry_fix" ? fixFormHtml(o) : ""}
      ${of.kind !== "price_change" && of.kind !== "entry_fix" ? `<label class="field"><span>${t(of.kind === "wrong_item" ? "adj.qtyWrong" : "adj.qty")} (${unitText(line ? line.unit : "kg")})</span>
        <input id="oadj-qty" ${DEC} value="${esc(qtyShow(of.qty))}"></label>` : ""}
      ${of.kind === "wrong_item" ? `<label class="field"><span>${t("adj.toSku")}</span><select id="oadj-tosku"><option value="">${t("oedit.pickProduct")}</option>${D.products
          .filter(p => line && p.sku !== line.sku).map(p => `<option value="${esc(p.sku)}"${of.toSku === p.sku ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
        <label class="field"><span>${t("adj.toPrice")}</span><input id="oadj-toprice" type="number" inputmode="numeric" min="0" step="1000" value="${esc(of.toPrice)}"></label>` : ""}
      ${of.kind === "price_change" ? `<div class="field"><span>${t("adj.direction")}</span><div class="chips" role="group">${["down", "up"]
          .map(d => `<button type="button" class="chip${of.dir === d ? " active" : ""}" data-odir="${d}">${t("adj.dir." + d)}</button>`).join("")}</div></div>
        <label class="field"><span>${t("adj.amount")}</span><input id="oadj-amount" type="number" inputmode="numeric" min="0" step="1000" value="${esc(of.amount)}"></label>` : ""}
      ${of.kind === "return" ? reasonFieldsHtml() + shipFieldsHtml(true)
        : adjReasonHtml()}
      ${of.kind === "return" && line && !gocMoved().length ? priorHtml(o, line) : ""}
      <p class="row"><span>${t("adj.preview")}</span> <b class="money" id="oadj-pv">${pv === null ? t("common.na") : money(pv)}</b></p>
      <p class="warning small" id="oadj-one"${adjOnePriceBad(o, line) ? "" : " hidden"}>${t("adj.onePrice")}</p>
      ${late ? `<p class="warning small">${t(me.role === "owner" ? "adj.lateOwner" : "adj.late", { n: D.returnDays })}</p>` : ""}
      <p class="muted small">${t(me.role === "sales" || (late && me.role !== "owner") ? "adj.willPend" : "adj.willApprove")}</p>`;
    $("oform-body").innerHTML = head + body + oformFoot("adj.save");
  }
  // Tiền hàng thay đổi (chưa tính thu thêm), để người dùng xem trước. Máy chủ tính lại.
  // Sửa ghi sai (06/12/2026): các dòng "số đang ghi" của đơn (đã gồm điều chỉnh đã duyệt) để chọn sửa.
  const fixRows = o => L.effectiveLines(o, sku => productOf(sku).unit).rows.filter(r => r.qty > 0);
  // Dòng đang sửa không còn trong đơn: không phải dòng nào, cũng không phải "Thêm sản phẩm quên ghi". Khóa Lưu tới khi người dùng tự chọn dòng.
  const fixGone = o => of.kind === "entry_fix" && of.fixKey !== "new" && !fixRowOf(o);
  // Nhận dạng một dòng: đúng sản phẩm, đúng giá, gộp từ đúng những dòng đơn đó. Khác một thứ là dòng khác (đổi hàng, đổi giá, gộp, tách), dù trùng khóa.
  const fixSame = r => JSON.stringify([r.key, r.sku, r.price, Object.keys(r.sources).filter(id => r.sources[id] > 0).sort()]);
  const fixRowOf = o => of.fixKey === "new" ? null : fixRows(o).find(r => r.key === of.fixKey) || null;
  // key: "" mở lần đầu, chọn sẵn dòng đầu; "new" thêm sản phẩm quên ghi; "none" chưa chọn dòng nào.
  function fixSelect(o, key) {
    moneyHold(of.tok, "oadj-fixprice", ""); Object.keys(badText.get(of.tok) || {}).filter(k => k.startsWith("fixq:")).forEach(k => moneyHold(of.tok, k, ""));   // đổi dòng: đơn giá, số lượng điền lại theo dòng mới
    const r = (key ? fixRows(o).find(x => x.key === key) : fixRows(o)[0]) || null;
    Object.assign(of, { fixKey: r ? r.key : key && key !== "new" ? "none" : "new", fixRef: r ? fixSame(r) : "", fixSku: r ? r.sku : "", fixPrice: r ? String(r.price) : "", fixVal: {}, fixFrom: "" });
  }
  // Số lượng (Codex 14db74e..f484b34, 27/12/2026): of.fixVal chỉ giữ ô người dùng ĐÃ gõ hoặc xóa trống, theo mã nơi lấy hàng (mã xưởng, "kho"; "one" khi
  // người dùng không được xem xưởng; "new" khi thêm sản phẩm quên ghi). Ô chưa gõ thì hiện số máy chủ. App không bao giờ tự điền số vào ô đã gõ.
  // Nơi lấy hàng không còn ở dòng này: bỏ số đã gõ cho nơi đó và nói rõ, không chuyển sang nơi khác. Gọi khi số từng nơi đã về.
  function fixSettle(o) {
    if (fixNccState() !== "ready") return;
    of.nguonMoi = nguonOf(o);
    if (!of.nguonGoc && gocMoiSeen()) of.nguonGoc = of.nguonMoi;
    const r = fixRowOf(o), bo = x => { if (!of.fixBo.includes(x)) of.fixBo.push(x); };
    if (r && !fixLech(o, r)) {
      const con = fixParts(o, r).map(g => g.key);
      Object.keys(of.fixVal).filter(k => !con.includes(k)).forEach(k => { bo(t("adj.fixDrop", { name: of.fixTen[k] || "", qty: of.fixVal[k] === "" ? t("adj.fixBlank") : of.fixVal[k] })); delete of.fixVal[k]; });
    }
    if (of.fixKey === "new" && of.fixFrom && !(fixDirect() ? fixFroms().some(x => x.key === of.fixFrom) : of.fixFrom === "kho")) {
      bo(t(fixDirect() ? "adj.fixSrcGone" : "adj.fixSrcNone", { name: of.fixTen[of.fixFrom] || "" })); of.fixFrom = "";
    }
  }
  const gocMoiSeen = () => of.goc.sig === of.gocMoi.sig;
  // Nơi lấy hàng của từng dòng đang hiện, dạng số gốc (như gocOf): người dùng thấy gì thì so đúng cái đó.
  function nguonOf(o) {
    const see = {}, raw = of.xuong.rows.map(x => [x.order_line_id, fixNccKey(x), x.con || []]).sort();
    fixRows(o).forEach(r => { see["n:" + r.key] = [t("goc.source", { name: productOf(r.sku).name }), fixParts(o, r).map(g => `${g.name} ${nf.format(g.qty)} ${unitText(r.unit)}`).join(" + ")]; });
    return { see, sig: JSON.stringify([raw, see]) };
  }
  // Hàng lấy từ đâu (chủ DUYỆT 23/12 và 25/12/2026): đơn có hàng xưởng giao thẳng thì mỗi phần sửa đều nói rõ là hàng kho hay hàng xưởng nào.
  // Chủ, kế toán: hỏi máy chủ dòng nào của đơn do xưởng giao. Bán hàng không được xem xưởng nên không hỏi; phần phải nói nguồn thì máy chủ từ chối.
  const fixAsk = () => me.role === "owner" || me.role === "accountant";
  // of.xuong: null chưa hỏi; { wait } đang hỏi; { fail } hỏi hỏng; { rows } các dòng đơn do xưởng giao thẳng.
  function fixNccState() { return !fixAsk() ? "one" : of.xuong && of.xuong.rows ? "ready" : of.xuong && of.xuong.fail ? "fail" : "wait"; }
  // fixDirect: đơn có hàng giao thẳng. Khóa "chua": giao thẳng, chưa chọn nhà cung cấp.
  const fixDirect = () => fixNccState() === "ready" && of.xuong.rows.length > 0;
  const fixNccKey = x => x.supplier_id || "chua";
  const fixNccName = x => x.supplier_id ? x.supplier_name : t("adj.fixPartNone");
  // Dòng hiển thị r tách theo nguồn. Dòng đơn do xưởng giao thẳng vẫn có thể có phần "lấy từ kho" đã ghi thêm: phần đó thuộc nhóm kho.
  // Khách còn giữ bao nhiêu của từng nguồn: máy chủ tính (con), đã trừ hàng khách trả (Codex soát b0efd1b mục 1, 26/12/2026). App chỉ hiện. Phần khách chịu hàng hỏng
  // (có trong sources, không có trong fix) không sửa bớt được, hiện chung với phần xưởng.
  // Số máy chủ trả là của cả dòng đơn, không tách theo giá. Một dòng đơn, một sản phẩm chỉ có một giá, nên số đó thuộc trọn dòng hiển thị nào còn phần sửa được
  // (fix) của dòng đơn; dòng hiển thị ở giá cũ có fix = 0 thì phần xưởng, phần kho ở đó là 0 (phiên soát 5b167f7 mục 1, chủ DUYỆT 26/12/2026).
  const fixCon = (x, sku) => (x.con || []).find(y => y.sku === sku) || { xuong: 0, kho: 0 };
  const fixQ3 = x => Math.round(x * 1000) / 1000;
  function fixSources(o, r) {
    if (!r || !fixDirect()) return null;
    const of1 = Object.fromEntries(of.xuong.rows.map(x => [x.order_line_id, x])), groups = [];
    const put = (key, name, id, qty, fix) => {
      if (!(qty > 0)) return;
      let g = groups.find(y => y.key === key);
      if (!g) groups.push(g = { key, name, lineId: id, qty: 0, sources: {}, fix: {} });
      g.qty = fixQ3(g.qty + qty); g.sources[id] = qty;
      if (fix > 0) g.fix[id] = fix;
    };
    Object.keys(r.sources).forEach(id => {
      const x = of1[id], qty = r.sources[id], fix = r.fix[id] || 0;
      if (!x) return put("kho", t("adj.fixPartKho"), id, qty, fix);
      const c = fix ? fixCon(x, r.sku) : { xuong: 0, kho: 0 }, xg = Number(c.xuong), kho = Number(c.kho);
      put(fixNccKey(x), fixNccName(x), id, fixQ3(xg + qty - fix), xg);
      put("kho", t("adj.fixPartKho"), id, kho, kho);
    });
    return groups;
  }
  // Chốt trước khi gửi: ở từng dòng đơn, phần xưởng + phần kho phải đúng bằng phần sửa được đang hiện; tổng các nguồn phải đúng bằng số đang hiện.
  // Lệch (số trên màn đã cũ, hoặc dữ liệu lạ) thì không gửi, mời tải lại.
  function fixLech(o, r) {
    const gs = fixSources(o, r);
    if (!gs) return false;
    return fixQ3(gs.reduce((x, g) => x + g.qty, 0)) !== fixQ3(r.qty) || of.xuong.rows.some(x => {
      const fix = r.fix[x.order_line_id] || 0, c = fixCon(x, r.sku);
      return fix !== 0 && (Number(c.xuong) < 0 || Number(c.kho) < 0 || fixQ3(Number(c.xuong) + Number(c.kho)) !== fixQ3(fix));
    });
  }
  // Tải lại đơn ngay trong tấm đang mở: mọi thứ gõ, chọn trong lúc chờ (lý do, dòng, loại) là của lúc phản hồi về, không phải lúc bấm (lỗi 3).
  // Số mới vào tấm qua gocSync như mọi tấm khác: khác bản chụp thì khóa Lưu, chờ "Đã xem số mới".
  // Trả "gone" (tấm đã đóng), "ok", hoặc "stale" (chưa tải lại được). write: câu báo khi tải lại hỏng.
  const adjOver = o => ({ no: (o || oformOrder() || {}).no, name: nameOf(of.customerId), msg: t(!o ? "adj.goneLost" : o.status === "cancelled" ? "adj.goneCancelled" : "adj.goneUndone") });
  async function fixReload(write) {
    const no = of.no, oid = of.orderId, mat = adjOver(null);
    of.wait = true; renderOform();
    const fresh = await reloadAll(write || { status: "none" });   // chưa ghi gì, chỉ đọc lại (lỗi 2)
    if (of.no !== no) return "gone";
    readOformInputs(); of.wait = false;
    const f = fresh && findOrder(oid);
    // Đơn không còn điều chỉnh được (cùng điều kiện với nút Điều chỉnh): tấm chỉ còn lời báo và nút Đóng, không gửi gì (lỗi 4).
    if (fresh && !(f && canAdj(f.o))) of.over = f ? adjOver(f.o) : mat;
    else if (f) Object.assign(of, { stale: false, error: "", xuong: null, no: of.no + 1, reqId: newReqId() });
    else of.stale = true;
    keepFocus(renderOform);
    return of.stale ? "stale" : "ok";
  }
  // Các ô số lượng của một dòng: mỗi nơi lấy hàng một ô (từ hai nơi trở lên thì ghi tên từng nơi). Đơn không có hàng giao thẳng: một ô, hàng kho.
  function fixParts(o, r) {
    const gs = fixSources(o, r);
    return gs && gs.length ? gs : [fixAsk() ? { key: "kho", name: t("adj.fixPartKho"), qty: r.qty } : { key: "one", name: "", qty: r.qty }];
  }
  const fixPartOf = g => of.fixVal[g.key] !== undefined ? of.fixVal[g.key] : String(g.qty);
  // Tổng số đúng đang nhập (chuỗi). Một ô trống hoặc sai thì cả số lượng coi như chưa nhập.
  function fixQtyOf(o) {
    const r = fixRowOf(o), ds = !r ? [of.fixVal.new === undefined ? "" : of.fixVal.new] : fixParts(o, r).map(fixPartOf);
    return ds.every(x => x !== "" && Number(x) >= 0) ? String(L.qty3(ds.reduce((x, y) => x + Number(y), 0))) : "";
  }
  // "Thêm sản phẩm quên ghi" trên đơn có hàng giao thẳng: các nơi có thể chọn, và dòng đơn sẽ ghi vào cho nơi đã chọn.
  const fixFroms = () => [{ key: "kho", name: t("adj.fixFromKho") }].concat(of.xuong.rows.reduce((out, x) => out.some(y => y.key === fixNccKey(x)) ? out : out.concat({ key: fixNccKey(x), name: fixNccName(x) }), []));
  function fixNewRows(o, q, extra) {
    if (!fixDirect()) return fixRowsOf(o, null, q, extra);
    if (!fixFroms().some(x => x.key === of.fixFrom)) return null;
    const kho = of.fixFrom === "kho", thang = new Set(of.xuong.rows.map(x => x.order_line_id));
    // Xưởng: đúng dòng xưởng đó giao. Kho: dòng lấy kho trước; đơn toàn hàng giao thẳng thì dòng khác sản phẩm, rồi mới tới dòng cùng sản phẩm.
    const lines = kho ? o.lines.filter(l => !thang.has(l.id)).concat(o.lines.filter(l => thang.has(l.id) && l.sku !== of.fixSku), o.lines.filter(l => thang.has(l.id) && l.sku === of.fixSku))
      : o.lines.filter(l => of.xuong.rows.some(x => x.order_line_id === l.id && fixNccKey(x) === of.fixFrom));
    const thu = lines.map(l => fixRowsOf(o, null, q, Object.assign({ nguon: kho ? "kho" : "xuong" }, extra), l.id));
    return thu.find(rows => !L.onePriceViolation(o, rows)) || thu[0] || null;
  }
  function loadFixNcc(o) {
    const no = of.no, tok = of.tok, mine = () => of.mode === "adj" && of.no === no && of.tok === tok && of.orderId === o.id;
    const cho = of.xuong = { wait: true };
    must(sb.rpc("hh86_kho_dong_xuong", { p_order: o.id })).then(rows => ({ rows: rows || [] }), er => ({ fail: reason(er), stale: er instanceof StaleSession })).then(x => {
      if (x.stale || !mine() || of.xuong !== cho) return;
      readOformInputs(); of.xuong = x; fixSettle(oformOrder() || o); keepFocus(renderOform);
    });
  }
  function fixQtyHtml(o) {
    const r = fixRowOf(o), st = fixNccState(), unit = unitText(of.fixSku ? productOf(of.fixSku).unit : "kg");
    if (st === "wait") { if (!of.xuong) loadFixNcc(o); return `<p class="muted small" data-fix-wait>${t("adj.fixNccLoad")}</p>`; }
    if (st === "fail") return `<p class="error" data-fix-fail>${esc(t("adj.fixNccFail", { reason: of.xuong.fail }))} <button type="button" class="link" data-fix-retry>${t("adj.fixNccRetry")}</button></p>`;
    if (fixLech(o, r)) return `<p class="error" data-fix-lech>${esc(t("adj.fixLech"))} <button type="button" class="link" data-fix-reload>${t("adj.fixReload")}</button></p>`;
    const gs = r ? fixParts(o, r) : [];
    gs.concat(!r && fixDirect() ? fixFroms() : []).forEach(g => { of.fixTen[g.key] = g.name; });
    if (gs.length > 1) return `<div class="field" data-fix-parts><span>${t("adj.fixQtyNcc", { unit })}</span>${gs.map((g, i) => `<label class="field"><span>${esc(t("adj.fixPart", { name: g.name, qty: nf.format(g.qty), unit: unitText(r.unit) }))}</span>
        <input id="oadj-fixpart-${i}" data-fixpart="${esc(g.key)}" data-fixq="${esc(g.key)}" ${DEC} value="${esc(qtyShow(fixPartOf(g)))}"></label>`).join("")}</div>
      <p class="muted small">${t("adj.fixNccHint")}</p>`;
    const hoi = !r && fixDirect() ? `<label class="field"><span>${t("adj.fixFrom")}</span><select id="oadj-fixfrom"><option value="">${t("adj.fixFromPick")}</option>${fixFroms()
        .map(x => `<option value="${esc(x.key)}"${of.fixFrom === x.key ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label><p class="muted small">${t("adj.fixFromHint")}</p>` : "";
    return `${hoi}<label class="field"><span>${t("adj.fixQty")} (${unit})</span>
        <input id="oadj-fixqty" data-fixq="${r ? esc(gs[0].key) : "new"}" ${DEC} value="${esc(qtyShow(r ? fixPartOf(gs[0]) : fixQtyOf(o)))}"></label>
      ${of.fixKey === "new" ? "" : `<p class="muted small">${t("adj.fixQtyHint")}</p>`}`;
  }
  function fixFormHtml(o) {
    const rows = fixRows(o), gone = fixGone(o);
    return `<label class="field"><span>${t("adj.fixLine")}</span><select id="oadj-fixline">${gone ? `<option value="none" selected>${t("adj.fixPick")}</option>` : ""}${rows.map(r =>
        `<option value="${esc(r.key)}"${of.fixKey === r.key ? " selected" : ""}>${esc(productOf(r.sku).name)} · ${nf.format(r.qty)} ${unitText(r.unit)} × ${money(r.price)}</option>`).join("")}
        <option value="new"${of.fixKey === "new" ? " selected" : ""}>${t("adj.fixNew")}</option></select></label>
      ${gone ? `<p class="error" data-fix-gone>${esc(t("adj.fixGone"))}</p>` : `<label class="field"><span>${t("adj.fixSku")}</span><select id="oadj-fixsku"><option value="">${t("oedit.pickProduct")}</option>${D.products
        .map(p => `<option value="${esc(p.sku)}"${of.fixSku === p.sku ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
      ${fixQtyHtml(o)}
      <label class="field"><span>${t("adj.fixPrice")}</span><input id="oadj-fixprice" type="number" inputmode="numeric" min="0" step="1000" value="${esc(of.fixPrice)}"></label>`}`;
  }
  // Codex cb1b061 (16/12/2026): các bản ghi sẽ gửi tạo ra dòng có hai mức giá thì báo ngay (máy chủ cũng chặn khi gửi và khi duyệt).
  function adjOnePriceBad(o, line) {
    if (of.kind === "entry_fix") {
      const sl = fixQtyOf(o), q = Number(sl), p = Math.round(Number(of.fixPrice));
      if (!of.fixSku || sl === "" || !(q >= 0) || of.fixPrice === "" || !(p >= 0)) return false;
      const rows = entryFixRows(o, {});
      return !!rows && L.onePriceViolation(o, rows);
    }
    if (of.kind !== "wrong_item" || !line || !(Number(of.qty) > 0) || !of.toSku || of.toPrice === "") return false;
    return L.onePriceViolation(o, wrongRows(line, Number(of.qty), {}));
  }
  function wrongRows(line, q, extra) {
    return [{ order_line_id: line.id, kind: "wrong_item", qty_change: -q, ...extra },
      { order_line_id: line.id, kind: "wrong_item", sku: of.toSku, unit_price: Math.round(Number(of.toPrice)), qty_change: q, ...extra }];
  }
  function adjPreview(o, line) {
    // Codex 609e71c mục 1 (16/12/2026): cùng công thức với máy chủ (L.adjustGoods), trên đúng các bản ghi sẽ gửi.
    const sum = rows => rows.reduce((x, r) => x + L.adjustGoods(o, { lineId: r.order_line_id, kind: r.kind, sku: r.sku, price: r.unit_price, qty: r.qty_change }), 0);
    if (of.kind === "entry_fix") {
      const sl = fixQtyOf(o), q = Number(sl), p = Math.round(Number(of.fixPrice));
      if (!of.fixSku || sl === "" || !(q >= 0) || of.fixPrice === "" || !(p >= 0)) return null;
      const rows = entryFixRows(o, {});
      return rows ? L.adjustBatch(o, rows).reduce((x, g) => x + g, 0) : null;   // cả lần gửi, để phần chuyển giữa hai dòng đúng như máy chủ
    }
    if (!line) return null;
    const q = Number(of.qty);
    if (of.kind === "price_change") { const a = Math.round(Number(of.amount)); return a > 0 ? (of.dir === "down" ? -a : a) : null; }
    if (!(q > 0)) return null;
    if (of.kind === "wrong_item") {
      const p2 = Math.round(Number(of.toPrice));
      return of.toSku && of.toPrice !== "" ? sum([{ order_line_id: line.id, kind: "wrong_item", qty_change: -q },
        { order_line_id: line.id, kind: "wrong_item", sku: of.toSku, unit_price: p2, qty_change: q }]) : null;
    }
    return sum([{ order_line_id: line.id, kind: of.kind, qty_change: -q }]);
  }
  // Codex 27d793e..70a3fe3 lỗi 8: số lượng nhập chuẩn hóa về 3 chữ số thập phân (như cột numeric(12, 3) của máy chủ) ngay khi đọc ô,
  // nên xem trước, kiểm tra và lần gửi (kể cả gửi lại cùng mã) đều dùng đúng số máy chủ lưu.
  // Codex 70a3fe3..ae40cd8 lỗi 6: mọi màn nhập số lượng dùng chung L.qty3 (nhận cả ".5005", "5.005e-1"; tính trên chữ số, không qua số thực).
  // Ô biểu mẫu giữ dạng chuỗi; ô trống hoặc không phải số thì giữ nguyên để báo lỗi nhập như cũ.
  const qty3 = x => {
    if (x === undefined || String(x).trim() === "") return x;
    const n = L.qty3(x);
    return Number.isFinite(n) ? String(n) : x;
  };
  // Ô số lượng của đơn (Nhập đơn, Sửa đơn): trống, sai thì 0. Hàng theo miếng: làm tròn số nguyên MỘT lần trên số nhập (R03);
  // hàng theo kg: 3 chữ số.
  const qtyIn = (sku, v) => Math.max(0, (productOf(sku).unit === "piece" ? L.qtyWhole(v) : L.qty3(v)) || 0);
  function readOformInputs() {
    const v = id => $(id) && !moneyBad($(id)) && !decBad($(id)) ? $(id).value : undefined;   // ô tiền, ô số lượng đang sai: giữ số cũ trong bộ nhớ, submitOform chặn
    if (of.mode === "edit") {
      document.querySelectorAll("[data-oqty]").forEach(el => {
        if (decBad(el)) return;
        const l = of.lines[+el.dataset.oqty];
        l.qty = qtyIn(l.sku, el.value);
      });
      document.querySelectorAll("[data-oprice]").forEach(el => {
        if (moneyBad(el)) return;
        const l = of.lines[+el.dataset.oprice], p = Math.max(0, Math.round(Number(el.value) || 0));
        if (p !== l.price) { l.price = p; l.source = "manual"; }
      });
      if (v("oedit-date") !== undefined) of.deliveryOn = v("oedit-date");
      if (v("oedit-discount") !== undefined) of.discount = v("oedit-discount") === "" ? 0 : Number(v("oedit-discount"));
      if (v("oedit-add") !== undefined) of.addSku = v("oedit-add");
    }
    readReasonShip(v);
    if (of.mode === "rg") {
      if (v("of-rgqty") !== undefined) of.qty = qty3(v("of-rgqty"));
      if (v("of-rgnote") !== undefined) of.rgNote = v("of-rgnote");
    }
    if (of.mode === "direct") directRead();
    if (of.mode === "shipcost" && v("of-shipcost") !== undefined) of.shipCost = v("of-shipcost");
    if (of.mode === "redate") { if (v("oredate-date") !== undefined) of.date = v("oredate-date"); if (v("oredate-reason") !== undefined) of.reason = v("oredate-reason"); }
    if (of.mode === "cost") {
      document.querySelectorAll("[data-ccost]").forEach(el => { if (!moneyBad(el) && of.costs[el.dataset.ccost]) of.costs[el.dataset.ccost].cost = el.value.trim(); });
      document.querySelectorAll("[data-ccnote]").forEach(el => { if (of.costs[el.dataset.ccnote]) of.costs[el.dataset.ccnote].note = el.value; });
      if (v("ocost-kind") !== undefined) of.expKind = v("ocost-kind");
      if (v("ocost-amount") !== undefined) of.expAmount = v("ocost-amount");
      if (v("ocost-note") !== undefined) of.expNote = v("ocost-note");
    }
    if (of.mode === "adj") {
      if (v("oadj-line") !== undefined) of.lineId = v("oadj-line");
      if (v("oadj-qty") !== undefined) of.qty = qty3(v("oadj-qty"));
      if (v("oadj-tosku") !== undefined) of.toSku = v("oadj-tosku");
      if (v("oadj-toprice") !== undefined) of.toPrice = v("oadj-toprice");
      if (v("oadj-amount") !== undefined) of.amount = v("oadj-amount");
      if (v("oadj-reason") !== undefined) of.reason = v("oadj-reason");
      if (v("oadj-fixline") !== undefined) of.fixKey = v("oadj-fixline");
      if (v("oadj-fixsku") !== undefined) of.fixSku = v("oadj-fixsku");
      if (v("oadj-fixfrom") !== undefined) of.fixFrom = v("oadj-fixfrom");
      document.querySelectorAll("#oform-body [data-fixq]").forEach(el => { if (!decBad(el) && (qtySee(el) !== el.defaultValue || of.fixVal[el.dataset.fixq] !== undefined)) of.fixVal[el.dataset.fixq] = qty3(el.value); });
      if (v("oadj-fixprice") !== undefined) of.fixPrice = v("oadj-fixprice");
    }
  }
  async function submitOform(e) {
    e.preventDefault();
    if (oformHeld(oformOrder()) || pendOf(of.pendKey)) return;
    if (moneyStop($("oform-body")) || decStop($("oform-body"))) return;
    readOformInputs();
    const o = oformOrder(), c = findCustomer(of.customerId);
    of.error = ""; if (!gocMoved().length) of.tuChoi = false;
    gocSync(o);
    if (oformHeld(o)) { renderOform(); const el = document.querySelector("#oform-body [data-goc-moved]"); if (el) el.scrollIntoView({ block: "center" }); return; }
    if (of.mode === "direct") {
      if (directGone() || !o || !of.kx) return;
      if (of.step !== "review") return directReview(o);
      if (Date.now() - of.since < 600) return;   // cú bấm thứ hai của một lần bấm đúp vào "Xem lại" không phải là xác nhận
    }
    let notice;
    const w = beginWrite(), no = of.no, cid = of.customerId, name = nameOf(cid), lan = sentOform(of.orderId, of, o ? o.no : "");
    // Câu cho thanh báo: đơn nào, và khoản chi phí nào (hai chi phí của cùng một đơn là hai dòng khác nhau).
    const exp = of.mode === "cost" && /^-?\d+$/.test(of.expAmount) ? Number(of.expAmount) : null;
    const lateOf = msg => t("late.ofOrder", { no: o ? o.no : "", msg: exp === null ? msg : t("late.ofAmount", { amount: money(exp), msg }) });
    try {
      if (of.mode === "edit") notice = await saveOrderEdit(o, w);
      else if (of.mode === "cancel") notice = await saveCancel(o, w);
      else if (of.mode === "reverse") notice = await saveReverse(o, w);
      else if (of.mode === "redate") notice = await saveRedate(o);
      else if (of.mode === "shipcost") notice = await saveShipCost(o);
      else if (of.mode === "cost") notice = await saveCostForm(o, w);
      else if (of.mode === "direct") notice = await saveDirect(o, w);
      else if (of.mode === "ship") notice = await saveShip(o, w);
      else if (of.mode === "shipvoid") notice = await saveShipVoid(o);
      else if (of.mode === "rg") notice = await saveReturned(o);
      else if (of.mode === "rgvoid") notice = await saveReturnedVoid(o);
      else notice = await saveAdjustment(o, w);
    } catch (er) {
      of.busy = false;
      const done = w.done;
      // Lỗi nhập liệu: nhắc ngay. Lỗi từ máy chủ: tải lại dữ liệu (có thể đã lưu một phần) rồi nhắc.
      // Đã ghi một phần rồi mới dừng (ví dụ đã ghi giá vốn, chi phí bị từ chối nghi trùng và chọn "Không ghi"): đi đường "ghi một phần"
      // bên dưới (khóa ô, tải lại, mở lại theo số máy chủ), không giữ ô cũ để bấm Lưu lại ghi thêm giá vốn.
      // Đơn đã được người khác sửa sau lúc mở ô: tải số mới, giữ tấm và mọi ô đã gõ, người dùng xem số mới rồi lưu lại (mã lần gửi mới).
      if (gocRefused(er) && !done.length) return void await gocReload(lan);
      // Codex 70a3fe3..ae40cd8 lỗi 8: chọn "Không ghi" khi chưa ghi gì: đóng ô, báo ở màn mở ô (không giữ ô để bấm lưu lại).
      if (er.hh86DupNo && !done.length) {
        const from = of.from; closeOform();
        ended(lan, "failed");
        if (from === "approve") return approveNote(cid, name, er.message, lan);
        tell(cid, er.message, { name, own: true, w: lan });
        return;
      }
      if (er.hh86 && !done.length) { unsent(lan); of.error = er.message; renderOform(); return; }
      if (er instanceof StaleSession) return;
      // Codex d210c5c lỗi 4: ghi được một phần hoặc chưa rõ thì báo đúng phần đã ghi và bước hỏng.
      const st = writeStatusOf(er);
      // Codex 2316084..0785853 lỗi 1, 6, 10 (chủ DUYỆT 18/12/2026): bước có mã lần ghi (hủy giao, trả hàng, chi phí đơn) chưa rõ thì
      // KHÓA CỨNG ô: giữ bản chụp đã gửi, chỉ còn "Gửi lại y nguyên" (cùng mã) và "Đóng và kiểm hồ sơ". Vẫn tải lại để đối chiếu.
      const sn = pendOf(of.pendKey);
      if (sn) {
        sn.msg = stepsErrorText(done, er) + " " + t("pend.lockedTail"); pend[sn.key] = sn; pendSave();
        of.error = sn.msg; renderOform();
        reloadAll({ status: st, error: er, text: done.length ? stepsErrorText(done, er) : null })
          .then(() => { if (of.pendKey === sn.key && !$("oform").hidden && of.mode) renderOform(); });
        return;
      }
      if (!done.length && st === "failed") {
        newOformIds();
        const msg = t("oform.failed", { reason: reason(er) }), mode = of.mode;
        of.wait = true; renderOform();   // gửi xong rồi: mở lại các ô để gõ tiếp trong lúc tải; nút Lưu và lời báo chờ tải xong
        ended(lan, "failed");
        await reloadAll({ status: st, error: er });
        // Codex 0ce183f..3f8d9da lỗi 6: trong lúc tải đã đóng tấm (hoặc mở tấm của khách khác): không vẽ lại tấm đang mở, chỉ báo.
        if (of.no !== no) return void tell(cid, msg, { name, w: lan, late: lateOf(msg) });
        of.wait = false;
        if (directGone(errCodeOf(er) === "HH86_STOCK_ORDER", lan)) return;
        if (of.mode === mode) readOformInputs();   // nội dung gõ thêm trong lúc tải
        of.error = msg; renderOform(); return;
      }
      // Codex 0514ca9..2316084 lỗi 4, 9 (18/12/2026): đã ghi một phần hoặc chưa rõ thì KHÔNG lưu lại trên ô cũ (ô cũ còn phần đã ghi,
      // lưu lại sẽ ghi lần nữa). Khóa ô, tải lại từ máy chủ, đóng ô; tải được thì mở lại ô bằng dữ liệu máy chủ (dòng đã thêm có ID
      // của máy chủ, chi phí đã ghi nằm trong danh sách) và báo phần nào đã có trên máy chủ. Tải không được thì không mở lại trên số cũ.
      of.locked = true;
      const costOnly = of.mode === "cost" && done.length === 1 && done[0] === t("step.costs") && er && er.hh86Step === t("step.expense");
      const msg = costOnly && er.hh86DupNo ? t("cost.costOnlyNo", { msg: er.message })
        : costOnly ? t("cost.costOnly", { reason: er.hh86 ? er.message : reasonPartial(er) }) : stepsErrorText(done, er);
      of.error = msg + " " + t("oform.partialLocked"); renderOform();
      const dupNoPartial = !!er.hh86DupNo;
      const mode = of.mode, oid = of.orderId, from = of.from;
      ended(lan, "unknown");
      const fresh = await reloadAll({ status: st, error: er, text: done.length ? msg : null });
      if (of.no !== no) return tell(cid, msg, { name, w: lan, late: lateOf(msg) });   // người dùng đã đóng hoặc mở ô khác trong lúc tải
      closeOform();
      if (!fresh) return;
      const f = findOrder(oid);
      const reopen = f && (mode === "cost" ? isOwner() : mode === "edit" ? (f.o.status === "draft" || f.o.status === "confirmed") : false);
      if (reopen) {
        openOform(mode, f.c, f.o, mode === "cost" ? from : undefined);
        of.error = dupNoPartial ? msg : msg + " " + t("oform.reopened"); renderOform(); return;
      }
      tell(cid, msg + " " + t("oform.reloadedCheck"), { name, own: true, w: lan });
      return;
    }
    // Tải lại dữ liệu rồi mới đóng tấm, để hồ sơ khách hiện đúng số mới.
    const fromApprove = of.mode === "cost" && of.from === "approve";
    await reloadAll(w.rejected ? { text: notice } : undefined);
    if (w.direct && D) notice = directDone(o.id, o, w.direct.neg);   // giờ giao, hạn trả lấy từ số máy chủ vừa tải
    closeOform();
    ended(lan, w.rejected ? "failed" : "ok");
    if (fromApprove) return approveNote(cid, name, notice, lan);
    if (of.from === "report" && o) {
      renderReport();
      const f = findOrder(o.id); if (f) return void openSlip(f.c, f.o, null, { from: "report", notice });
    }
    tell(cid, notice, { name, own: true, w: lan });
  }
  const canDiscount = () => !!me && me.role !== "accountant";
  // Giá vốn, lãi, chi phí phát sinh: chỉ chủ thấy (máy chủ cũng chặn người khác).
  const isOwner = () => !!me && me.role === "owner";
  // Chủ và kế toán xem giá vốn, lãi, chi phí tháng (kế toán chỉ xem, 14/12/2026). Kế toán không thấy Lương:
  // chi phí chung không gồm Lương, "Lãi ròng trước Lương" thay cho lãi/lỗ thực.
  const canSeeCost = () => !!me && (me.role === "owner" || me.role === "accountant");
  const salaryHidden = () => !isOwner();
  const netOf = row => { if (!row) return null; const v = salaryHidden() ? row.net_before_salary : row.net; return v === null || v === undefined ? null : Number(v); };
  const netLabel = () => t(salaryHidden() ? "mx.netBeforeSalary" : "mx.net");
  const generalLabel = () => t(salaryHidden() ? "mx.generalNoSalary" : "mx.general");
  const EXPENSE_KINDS = ["foam", "ice", "bag", "label", "other"];
  function costSourceText(src, date) {
    if (src === "customer") return t("cost.src.customer", { date: date ? fmtDate(date) : t("common.na") });
    return t("cost.src." + src);
  }
  // Lãi mỗi đơn vị của một dòng: đơn giá − giá vốn. Thấp hơn lãi tối thiểu (chỉ tính cho hàng theo kg) thì cảnh báo vàng.
  function marginHtml(price, cost, unit) {
    if (cost === null || cost === undefined) return `<div class="margin warn-text small" data-margin>${t("cost.missing")}</div>`;
    const m = price - cost;
    // Bán lỗ (đơn giá thấp hơn giá vốn): cảnh báo đỏ, cho cả hàng theo kg và theo cái. Còn lãi nhưng thấp: cảnh báo vàng. Không chặn.
    if (m < 0) return `<div class="margin small loss-text" data-margin data-loss>${t("cost.loss", { amount: money(-m), unit: unitText(unit) })}</div>`;
    const low = unit === "kg" && D.minMargin !== null && m < D.minMargin;
    return `<div class="margin small${low ? " warn-text" : ""}" data-margin>${t("cost.margin", { amount: money(m), unit: unitText(unit) })}${low ? " · " + t("cost.low", { min: money(D.minMargin) }) : ""}</div>`;
  }
  // Khối lãi của đơn (chỉ chủ): lãi gộp, chi phí phát sinh, lãi sau chi phí, lãi mỗi kg cả đơn.
  function profitHtml(p) {
    const na = t("common.na"), v = x => x === null ? na : money(x);
    const lowAll = p.perKg !== null && D.minMargin !== null && p.perKg < D.minMargin;
    return `<div class="profit-box" data-profit>
      <div class="block-title small">${t("cost.profitTitle")}</div>
      <div class="row"><span>${t("cost.revenue")}</span><span class="money">${money(p.revenue)}</span></div>
      <div class="row"><span>${t("cost.cost")}</span><span class="money">${v(p.cost)}</span></div>
      <div class="row"><span>${t("cost.gross")}</span><span class="money">${v(p.gross)}</span></div>
      <div class="row"><span>${t("cost.expenses")}</span><span class="money">${money(p.expenses)}</span></div>
      <div class="row grand${p.profit !== null && p.profit < 0 ? " loss-text" : ""}"><span>${t("cost.profit")}</span><span class="money" data-profit-total>${v(p.profit)}</span></div>
      ${p.profit !== null && p.profit < 0 ? `<p class="loss-text small" data-order-loss>${t("cost.orderLoss", { amount: money(-p.profit) })}</p>` : ""}
      ${p.perKg !== null ? `<div class="small${lowAll ? " warn-text" : " muted"}">${t("cost.perKg", { amount: money(p.perKg) })}${lowAll ? " · " + t("cost.low", { min: money(D.minMargin) }) : ""}</div>` : ""}
      ${p.missing ? `<p class="warning small">${t("cost.missingLines", { n: p.missing })}</p>` : ""}</div>`;
  }
  const expenseName = k => t("exp.kind." + k);
  const userErr = (key, vars) => Object.assign(new Error(t(key, vars)), { hh86: true });
  async function saveOrderEdit(o, w) {
    const keep = of.lines.filter(l => !l.removed);
    if (!keep.length) throw userErr("oedit.needOne");
    if (keep.some(l => !(l.qty > 0))) throw userErr("oedit.qtyPositive");
    const gross = keep.reduce((x, l) => x + L.lineAmount(l.qty, l.price), 0);
    if (!Number.isInteger(of.discount) || of.discount < 0 || of.discount > gross) throw userErr("order.discountInvalid");
    const c = findCustomer(of.customerId);
    of.busy = true; renderOform();
    // Chiết khấu giảm thì ghi trước khi sửa dòng, tăng thì ghi sau, để không lúc nào chiết khấu lớn hơn tiền hàng.
    // Chỉ gửi ô người dùng thật sự đổi (27/12/2026, A1). Mỗi bước kèm số gốc: đơn như người dùng đã thấy, cộng các bước vừa ghi xong của chính lần lưu này.
    const pname = sku => productOf(sku).name, goc = JSON.parse(JSON.stringify(of.goc.raw));
    const send = (name, table, id, upd) => step(w, name, sb.from(table).update(Object.assign({ so_goc: JSON.parse(JSON.stringify(goc)) }, upd)).eq("id", id).select("id").single());
    const setDiscount = async () => { await send(t("step.discount"), "orders", o.id, { discount_total: of.discount }); goc.chiet_khau = of.discount; };
    if (of.discount < of.origDiscount) await setDiscount();
    // Thứ tự: thêm dòng mới, sửa dòng cũ, rồi mới bỏ dòng — để đơn không lúc nào trống.
    for (const l of of.lines.filter(x => !x.id && !x.removed)) {
      const r = await step(w, t("step.addLine", { name: pname(l.sku) }), sb.from("order_lines").insert({ order_id: o.id, sku: l.sku, unit: productOf(l.sku).unit, qty_ordered: l.qty,
        unit_price: l.price, price_source: L.sourceToSave(D, c, l.sku, l.price, l.source), so_goc: JSON.parse(JSON.stringify(goc)) }).select("id").single());
      goc.dong.push({ id: r.id, sku: l.sku, qty: String(l.qty), goods: L.lineAmount(l.qty, l.price), unit_price: l.price });
    }
    for (const l of of.lines.filter(x => x.id && !x.removed && (x.qty !== x.orig.qty || x.price !== x.orig.price))) {
      const upd = {};
      if (l.qty !== l.orig.qty) upd.qty_ordered = l.qty;
      if (l.price !== l.orig.price) Object.assign(upd, { unit_price: l.price, price_source: L.sourceToSave(D, c, l.sku, l.price, "manual") });
      await send(t("step.editLine", { name: pname(l.sku) }), "order_lines", l.id, upd);
      const g = goc.dong.find(x => x.id === l.id);
      Object.assign(g, { qty: String(L.qty3(Number(g.qty) + l.qty - l.orig.qty)), goods: g.goods + L.lineAmount(l.qty, l.price) - L.lineAmount(l.orig.qty, l.orig.price), unit_price: l.price });
    }
    for (const l of of.lines.filter(x => x.id && x.removed)) {
      await send(t("step.removeLine", { name: pname(l.sku) }), "order_lines", l.id, { removed_at: new Date().toISOString() });
      goc.dong = goc.dong.filter(x => x.id !== l.id);
    }
    if (of.discount > of.origDiscount) await setDiscount();
    if (of.deliveryOn !== of.origDeliveryOn) await send(t("step.deliveryDate"), "orders", o.id, { delivery_on: of.deliveryOn || null });
    return t("oedit.saved", { no: o.no });
  }
  // ---------- Bước 3a (07/12/2026): lý do chọn sẵn, loại hủy, Cước gửi/hoàn ----------
  const REASON_CODES = ["changed_mind", "no_answer", "wrong_address", "defective", "late", "other"];
  const SHIP_CASES = ["customer_paid", "shop_billed", "shop_absorbed"];
  const CANCEL_KINDS = ["before_delivery", "failed_delivery"];
  // Gợi ý trường hợp cước theo mã lý do: lỗi khách → HH86 trả hộ, khách chịu; lỗi HH86 (hàng lỗi, giao trễ) → HH86 chịu; Khác → chủ chọn.
  const suggestCase = code => code === "defective" || code === "late" ? "shop_absorbed" : code && code !== "other" ? "shop_billed" : "";
  // Lý do hiển thị: tên mã + ghi chú (bỏ ghi chú nếu trùng tên mã). Dòng cũ không có mã: "Lý do cũ (ghi chữ)".
  function reasonText(code, note) {
    if (!code) return note ? t("rcode.legacy", { note }) : "";
    const label = t("rcode." + code);
    return note && note !== label ? label + " · " + note : label;
  }
  function reasonFieldsHtml() {
    return `<label class="field"><span>${t("rcode.pick")}</span><select id="of-code"><option value="">${t("rcode.pickPh")}</option>${REASON_CODES.map(k =>
        `<option value="${k}"${of.code === k ? " selected" : ""}>${t("rcode." + k)}</option>`).join("")}</select></label>
      <label class="field"><span>${t(of.code === "other" ? "rcode.noteRequired" : "rcode.note")}</span><textarea id="of-note" rows="2" maxlength="500" placeholder="${esc(t("rcode.notePh"))}">${esc(of.note)}</textarea></label>`;
  }
  function cancelKindHtml() {
    return `<div class="field"><span>${t("ckind.title")}</span><div class="chips" role="group">${CANCEL_KINDS.map(k =>
      `<button type="button" class="chip${of.cancelKind === k ? " active" : ""}" data-ockind="${k}">${t("ckind." + k)}</button>`).join("")}</div></div>`;
  }
  // Ô Cước gửi/hoàn (chỉ chủ). allowNone: form hủy, trả hàng cho chọn "chưa ghi cước lúc này" (ghi sau bằng nút trên dòng đơn).
  function shipFieldsHtml(allowNone) {
    if (!isOwner()) return "";
    const sug = suggestCase(of.code), amt = of.shipCase === "shop_billed" || of.shipCase === "shop_absorbed";
    return `<div class="block ship-block" data-ship-block><div class="block-title small">${t("ship.title")}</div>
      <label class="field"><span>${t("ship.case")}</span><select id="of-shipcase"><option value="">${t(allowNone ? "ship.none" : "ship.pickPh")}</option>${SHIP_CASES.map(k =>
        `<option value="${k}"${of.shipCase === k ? " selected" : ""}>${t("ship.case." + k)}${k === sug ? " · " + t("ship.suggested") : ""}</option>`).join("")}</select></label>
      ${of.shipCase ? `<p class="muted small" data-ship-hint>${t("ship.hint." + of.shipCase)}</p>` : ""}
      ${amt ? `<label class="field"><span>${t("ship.amount")}</span><input id="of-shipamount" type="number" inputmode="numeric" min="0" step="1000" value="${esc(of.shipAmount)}"></label>
        <div class="field"><span>${t("ship.method")}</span><div class="chips" role="group">${["cash", "transfer"].map(m =>
          `<button type="button" class="chip${of.shipMethod === m ? " active" : ""}" data-oshipm="${m}">${t("pay.method." + m)}</button>`).join("")}</div></div>` : ""}
      <p class="muted small">${t("ship.dateNote")}</p></div>`;
  }
  function initReasonShip(code) {
    Object.assign(of, { code: code || "", note: "", cancelKind: "", shipCase: suggestCase(code || ""), shipTouched: false, shipAmount: "", shipMethod: "", shipNote: "" });
  }
  function readReasonShip(v) {
    // Đọc ô trường hợp trước ô lý do: chủ đã tự chọn trường hợp thì đổi lý do không ghi đè lựa chọn đó.
    const sc = v("of-shipcase"); if (sc !== undefined && sc !== of.shipCase) { of.shipCase = sc; of.shipTouched = true; }
    const code = v("of-code"); if (code !== undefined && code !== of.code) { of.code = code; if (!of.shipTouched) of.shipCase = suggestCase(code); }
    if (v("of-note") !== undefined) of.note = v("of-note");
    if (v("of-shipamount") !== undefined) of.shipAmount = v("of-shipamount");
    if (v("of-shipnote") !== undefined) of.shipNote = v("of-shipnote");
    if (v("of-voidreason") !== undefined) of.voidReason = v("of-voidreason");
  }
  // Lý do gửi lên: ghi chú nếu có, không thì tên mã lý do. Chọn "Khác" thì bắt buộc ghi chú.
  function reasonToSave() {
    const note = (of.note || "").trim();
    if (!of.code) throw userErr("rcode.codeRequired");
    if (of.code === "other" && !note) throw userErr("rcode.otherNeedsNote");
    return note || t("rcode." + of.code);
  }
  // Dòng cước sẽ ghi (null = chưa ghi lúc này). Kiểm trước khi gửi bất cứ gì lên máy chủ.
  function shipToSave(required) {
    if (!isOwner()) return null;
    if (!of.shipCase) { if (required) throw userErr("ship.caseRequired"); return null; }
    if (of.shipCase === "customer_paid") return { payer_case: "customer_paid" };
    const a = Number(of.shipAmount);
    if (of.shipAmount === "" || !Number.isInteger(a) || a <= 0) throw userErr("ship.amountRequired");
    if (!of.shipMethod) throw userErr("ship.methodRequired");
    return { payer_case: of.shipCase, amount: a, method: of.shipMethod };
  }
  const shipSavedText = ship => ship ? " " + t("ship.savedWith." + ship.payer_case, { amount: ship.amount ? money(ship.amount) : "" }) : "";
  // Mã lần ghi (27/12/2026, A5): mất phản hồi (504) rồi gửi lại y nguyên thì máy chủ không ghi dòng thứ hai. Chưa rõ thì ô khóa như các ô có mã khác.
  // Giống hệt một dòng vừa ghi trong 30 phút (kể cả cước ghi kèm trả hàng, đưa về) thì máy chủ báo, app hỏi lại; "Vẫn ghi" gửi cùng mã.
  async function insertShip(o, ship, notice, w) {
    const what = (ship.amount ? money(ship.amount) + ", " : "") + t("ship.case." + ship.payer_case);
    const snap = oformSnap(o, { kind: "insert", table: "return_shippings", sel: "id", body: Object.assign({ order_id: o.id }, ship, { req_id: of.reqId }),
      dup: { ok: "dup_ok", hoi: er => t("ship.dupAsk", { time: dupTime(er), what }), khong: ["ship.dupNo", { what }] },
      notices: { any: notice }, view: shipView(ship).concat(ship.note ? [["pend.v.note", ship.note]] : []) });
    await step(w, t("step.ship"), () => pendSend(snap));
    return notice;
  }
  // Mã lý do gần nhất của đơn (để gợi ý trường hợp cước khi chủ ghi cước sau).
  function orderReasonCode(o) {
    if (o.cancelReasonCode) return o.cancelReasonCode;
    const rv = (o.reversals || []).filter(r => r.reasonCode && r.status !== "rejected").pop();
    const ad = (o.adjustments || []).filter(a => a.kind === "return" && a.reasonCode && a.status !== "rejected").pop();
    if (rv && ad) return (rv.at || "") > (ad.at || "") ? rv.reasonCode : ad.reasonCode;
    return (rv && rv.reasonCode) || (ad && ad.reasonCode) || "";
  }
  // Một dòng cước trong lịch sử đơn: trường hợp, số tiền, cách trả, ngày ghi, người ghi; khoản phí; đã bỏ.
  function shipLineHtml(x, noBtn) {
    const base = t("ship.line", { kase: t("ship.case." + x.payerCase), date: fmtDate(x.date), who: whoName(x.by) })
      + (x.amount !== null ? " · " + money(x.amount) + " · " + t("pay.method." + x.method) : "");
    const fee = x.fee ? (x.fee.voided ? t("ship.feeVoided") : t("ship.feeLine", { amount: money(x.fee.amount), left: money(Math.max(0, x.fee.outstanding)) })) : "";
    const voided = x.voidedAt ? t("ship.voidedLine", { reason: x.voidReason, who: whoName(x.voidedBy), when: whenText(x.voidedAt) }) : "";
    const btn = !noBtn && isOwner() && !x.voidedAt && !sheetBusy() ? ` <button type="button" class="link danger" data-oshipvoid="${esc(x.id)}">${t("ship.voidOpen")}</button>` : "";
    return `<div class="small ship-line${x.voidedAt ? " voided" : ""}" data-ship="${esc(x.id)}">${esc(base)}${x.note ? " · " + esc(x.note) : ""}${btn}
      ${fee ? `<div class="small${x.fee && !x.fee.voided ? " warn-text" : " muted"}" data-ship-fee>${esc(fee)}</div>` : ""}
      ${voided ? `<div class="small muted" data-ship-voided>${esc(voided)}</div>` : ""}</div>`;
  }
  // Đơn cần ghi cước: đã hủy, đang xin hủy, đang có yêu cầu Hủy việc giao, hoặc có dòng trả hàng.
  const canShip = o => isOwner() && o.status !== "draft" && (o.status === "cancelled" || !!o.cancelRequestedAt || !!o.pendingReversal
    || (o.adjustments || []).some(a => a.kind === "return" && a.status !== "rejected"));

  // ---------- Bước 3b (11/12/2026): Hàng hoàn về ----------
  // Giá vốn hàng hoàn về và nhãn "Chưa ghi hàng về": chủ và kế toán thấy (máy chủ cũng chặn người khác đọc giá vốn).
  const canSeeRgCost = () => !!me && (me.role === "owner" || me.role === "accountant");
  // Một dòng hàng hoàn về trong lịch sử đơn: số lượng, tình trạng, ai chịu, ngày ghi, người ghi, nguyên nhân; giá vốn; khoản nợ; đã bỏ.
  function rgLineHtml(g, noBtn) {
    const p = productOf(g.sku), unit = unitText(g.unit || p.unit);
    const cond = t("rg.cond." + g.condition) + (g.payer ? " · " + t("rg.payer." + g.payer) : "");
    const base = t("rg.line", { qty: nf.format(g.qty), unit, name: p.name, cond, date: fmtDate(g.date), who: whoName(g.by) });
    let cost = "";
    if (canSeeRgCost()) {
      if (g.cost === null) cost = g.condition === "discard" ? t("rg.costMissing") : "";
      else cost = t("rg.costLine", { cost: money(g.cost), unit }) + (g.condition === "discard" && g.payer === "shop" ? " · " + t("rg.lossLine", { amount: money(L.lineAmount(g.qty, g.cost)) }) : "");
    }
    const bears = g.chargeAdjustmentId ? t("rg.bearsLine") : "";
    const dmg = g.damage ? (g.damage.voided ? t("rg.damageVoided") : t("rg.damageLine", { amount: money(g.damage.amount), left: money(Math.max(0, g.damage.outstanding)) })) : "";
    const voided = g.voidedAt ? t("rg.voidedLine", { reason: g.voidReason, who: whoName(g.voidedBy), when: whenText(g.voidedAt) }) : "";
    const btn = !noBtn && isOwner() && !g.voidedAt && !sheetBusy() ? ` <button type="button" class="link danger" data-orgvoid="${esc(g.id)}">${t("rg.voidOpen")}</button>` : "";
    return `<div class="small rg-line${g.voidedAt ? " voided" : ""}" data-rg="${esc(g.id)}">${esc(base)}${g.note ? " · " + esc(t("rg.cause", { note: g.note })) : ""}${btn}
      ${cost ? `<div class="small${g.cost === null ? " warn-text" : " muted"}" data-rg-cost>${esc(cost)}</div>` : ""}
      ${bears && !g.voidedAt ? `<div class="small muted" data-rg-bears>${esc(bears)}</div>` : ""}
      ${dmg ? `<div class="small${g.damage && !g.damage.voided ? " warn-text" : " muted"}" data-rg-damage>${esc(dmg)}</div>` : ""}
      ${voided ? `<div class="small muted" data-rg-voided>${esc(voided)}</div>` : ""}</div>`;
  }
  // Các nguồn còn ghi được (còn số lượng), nguồn đang chọn.
  const rgSources = o => L.returnSources(o).filter(sc => sc.lines.some(l => l.left > 0));
  const rgSource = o => rgSources(o).find(sc => sc.key === of.srcKey) || null;
  // Quá hạn trả hàng: lần trả hoặc Hủy việc giao ghi sau hạn (Cài đặt) kể từ lần giao sau cùng. Đơn hủy giao không thành: không có hạn.
  function rgSrcLate(o, sc) {
    if (!sc || sc.type === "failed" || !sc.at) return false;
    const rv = sc.reversalId ? (o.reversals || []).find(r => r.id === sc.reversalId) : null;
    const delivered = rv && rv.oldDeliveredAt ? vnParts(rv.oldDeliveredAt).date : deliveredDateOf(o);
    return L.isLateAdjustment("return", delivered, vnParts(sc.at).date, D.returnDays);
  }
  // Gợi ý ai chịu hàng hỏng: quá hạn → khách; trong hạn → theo lý do trả (chủ chốt 11/12/2026). Chủ đổi được.
  const rgSuggest = (o, sc) => !sc ? "" : rgSrcLate(o, sc) ? "customer" : L.suggestPayer(sc.code);
  function rgPickSource(o, key) {
    const list = rgSources(o), sc = list.find(x => x.key === key) || list[0] || null;
    of.srcKey = sc ? sc.key : "";
    const ln = sc ? sc.lines.find(l => l.lineId === of.lineId && l.left > 0) || sc.lines.find(l => l.left > 0) : null;
    of.lineId = ln ? ln.lineId : "";
    if (!of.payerTouched) of.payer = rgSuggest(o, sc);
  }
  // Xem trước (chủ): HH86 chịu → lãi giảm; khách chịu → tiền phần hàng đó vẫn tính cho khách.
  function rgPreview(o) {
    const sc = rgSource(o), ln = sc && sc.lines.find(l => l.lineId === of.lineId), line = ln && o.lines.find(l => l.id === ln.lineId);
    const q = Number(of.qty);
    if (!line || of.cond !== "discard" || !of.payer || !(q > 0)) return "";
    if (of.payer === "shop") return line.cost ? t("rg.pvShop", { amount: money(L.lineAmount(q, line.cost.cost)) }) : t("rg.pvShopMissing");
    // Codex ab63667 mục 3: theo lần trả nguồn, thứ tự tràn (như máy chủ ghi); hủy việc giao: theo giá dòng như trước.
    const amt = sc.adjustmentId ? L.bearsGoods(o, sc.adjustmentId, q) : null;
    return t(sc.adjustmentId ? "rg.pvCustomerReturn" : "rg.pvCustomerCancel", { amount: money(amt !== null && amt !== undefined ? amt : L.lineAmount(q, line.price)) });
  }
  const rgSrcText = x => t("rg.src." + x.type, { date: x.at ? fmtDate(vnParts(x.at).date) : t("common.na") }) + (x.code ? " · " + t("rcode." + x.code) : "");
  function rgFormHtml(o) {
    const list = rgSources(o), sc = rgSource(o);
    if (!list.length) return `<p class="muted small">${t("rg.noSource")}</p>`;
    // Nguồn hoặc dòng đang chọn vừa hết hay bị bỏ ở máy khác: để trống, bắt chọn lại, không nhảy sang dòng khác (27/12/2026, A4).
    if (!sc) return `<p class="error small" role="alert">${t("rg.srcGone")}</p><label class="field"><span>${t("rg.source")}</span><select id="of-rgsrc"><option value="">${t("rg.pickSrc")}</option>${list.map(x =>
        `<option value="${esc(x.key)}">${esc(rgSrcText(x))}</option>`).join("")}</select></label>`;
    const ln = sc.lines.find(l => l.lineId === of.lineId) || null, late = rgSrcLate(o, sc), sug = rgSuggest(o, sc);
    return `<p class="muted small">${t("rg.guide")}</p>
      <label class="field"><span>${t("rg.source")}</span><select id="of-rgsrc">${list.map(x =>
        `<option value="${esc(x.key)}"${x.key === sc.key ? " selected" : ""}>${esc(rgSrcText(x))}</option>`).join("")}</select></label>
      ${late ? `<p class="warning small" data-rg-late>${t("rg.late", { n: D.returnDays })}</p>` : ""}
      <label class="field"><span>${t("rg.lineLabel")}</span><select id="of-rgline">${ln && ln.left > 0 ? "" : `<option value="" selected>${t("adj.pickLine")}</option>`}${sc.lines.filter(l => l.left > 0).map(l =>
        `<option value="${esc(l.lineId)}"${l.lineId === of.lineId ? " selected" : ""}>${esc(productOf(l.sku).name)} · ${esc(t("rg.left", { n: nf.format(l.left), unit: unitText(l.unit) }))}</option>`).join("")}</select></label>
      <label class="field"><span>${t("rg.qty")} (${unitText(ln ? ln.unit : "kg")})</span>
        <input id="of-rgqty" ${DEC} value="${esc(qtyShow(of.qty))}"></label>
      <p class="muted small">${t("rg.splitHint")}</p>
      <div class="field"><span>${t("rg.condTitle")}</span><div class="chips" role="group">${["resell", "discard"].map(k =>
        `<button type="button" class="chip${of.cond === k ? " active" : ""}" data-orgcond="${k}">${t("rg.cond." + k)}</button>`).join("")}</div></div>
      ${of.cond ? `<p class="muted small" data-rg-condhint>${t("rg.condHint." + of.cond)}</p>` : ""}
      ${of.cond === "discard" ? `<div class="field"><span>${t("rg.payerTitle")}</span><div class="chips" role="group">${["shop", "customer"].map(k =>
          `<button type="button" class="chip${of.payer === k ? " active" : ""}" data-orgpayer="${k}">${t("rg.payer." + k)}${k === sug ? " · " + t("ship.suggested") : ""}</button>`).join("")}</div></div>
        ${of.payer ? `<p class="muted small" data-rg-payerhint>${t(of.payer === "shop" ? "rg.payerHint.shop" : sc.adjustmentId ? "rg.payerHint.customerReturn" : "rg.payerHint.customerCancel")}</p>` : ""}` : ""}
      <p class="small" id="rg-pv">${esc(rgPreview(o))}</p>
      <label class="field"><span>${t("rg.note")}</span><input id="of-rgnote" type="text" maxlength="500" value="${esc(of.rgNote)}" placeholder="${esc(t("rg.notePh"))}"></label>
      <p class="muted small">${t("rg.dateNote")}</p>`;
  }
  async function saveReturned(o) {
    const sc = rgSource(o);
    if (!sc) throw userErr(rgSources(o).length ? "rg.pickSrc" : "rg.noSource");
    const ln = sc.lines.find(l => l.lineId === of.lineId);
    if (!ln) throw userErr("rg.lineRequired");
    const q = Number(of.qty);
    if (of.qty === "" || !(q > 0)) throw userErr("rg.qtyRequired");
    if (ln.unit === "piece" && !Number.isInteger(q)) throw userErr("rg.qtyWhole");
    if (q > ln.left + 1e-9) throw userErr("rg.qtyTooMuch");
    if (!of.cond) throw userErr("rg.condRequired");
    if (of.cond === "discard" && !of.payer) throw userErr("rg.payerRequired");
    of.busy = true; renderOform();
    // Mã lần ghi và nghi trùng (27/12/2026, B12): giống hệt một dòng vừa ghi trong 30 phút thì máy chủ báo, app hỏi lại trước khi cộng kho; "Vẫn ghi" thì ghi.
    const what = t("rg.v.what", { qty: nf.format(L.qty3(q)), unit: unitText(ln.unit), name: productOf(ln.sku).name, cond: t("rg.cond." + of.cond) }), note = (of.rgNote || "").trim() || null;
    const notice = t("rg.saved." + (of.cond === "resell" ? "resell" : of.payer), { no: o.no });
    await pendSend(oformSnap(o, { kind: "insert", table: "returned_goods", sel: "id", body: { order_id: o.id, order_line_id: ln.lineId, adjustment_id: sc.adjustmentId, reversal_id: sc.reversalId,
      qty: L.qty3(q), condition: of.cond, payer: of.cond === "discard" ? of.payer : null, note, req_id: of.reqId },
      dup: { ok: "dup_ok", hoi: er => t("rg.dupAsk", { time: dupTime(er), what }), khong: ["rg.dupNo", { what }] },
      notices: { any: notice }, view: [["pend.v.kind", what]].concat(note ? [["pend.v.note", note]] : []) }));
    return notice;
  }
  async function saveReturnedVoid(o) {
    const r = (of.voidReason || "").trim();
    if (!r) throw userErr("rg.voidReasonRequired");
    of.busy = true; renderOform();
    await mustW(sb.from("returned_goods").update({ void_reason: r }).eq("id", of.rgId).select("id").single());
    return t("rg.voided", { no: o.no });
  }

  async function saveReverse(o, w) {   // w.rejected: máy chủ trả lần ghi cũ đã bị từ chối (submitOform báo theo đó)
    const r = reasonToSave();
    if (of.kind === "cancel_order" && !of.cancelKind) throw userErr("ckind.required");
    const direct = me.role === "owner";
    const ship = direct ? shipToSave(false) : null;
    of.busy = true; renderOform();
    // Yêu cầu và cước ghi trong một lần gọi máy chủ, cùng một giao dịch. Mã lần ghi tạo một lần khi mở ô;
    // chưa rõ thì ô khóa cứng, gửi lại y nguyên (cùng mã): máy chủ trả kết quả cũ, không ghi lặp.
    const notice = t(direct ? "rev.doneDirect." + of.kind : "rev.doneRequest", { no: o.no }) + shipSavedText(ship);
    const snap = oformSnap(o, { kind: "rpc", fn: "hh86_ghi_huy_giao", need: ["status", "repeat"],
      body: { p_id: of.reqId, p_order: o.id, p_kind: of.kind, p_reason: r, p_code: of.code || null,
        p_cancel_kind: of.kind === "cancel_order" ? of.cancelKind : null, p_status: direct ? "approved" : "pending", p_ship: ship, p_so_goc: of.goc.raw },
      notices: { any: notice, rejected: t("rev.rejectedOld", { no: o.no }) }, title: t("pend.kind.reverse", { no: o.no }),
      view: [["pend.v.kind", t("rev.kind." + of.kind)], ["pend.v.reason", r]].concat(shipView(ship)) });
    const res = await pendSend(snap);
    w.rejected = !!res && res.status === "rejected";
    return w.rejected ? t("rev.rejectedOld", { no: o.no }) : notice;
  }
  async function saveShip(o, w) {
    const ship = shipToSave(true);
    of.busy = true; renderOform();
    return insertShip(o, Object.assign(ship, { note: (of.shipNote || "").trim() || null }), t("ship.saved", { no: o.no }) + shipSavedText(ship), w);
  }
  async function saveShipVoid(o) {
    const r = (of.voidReason || "").trim();
    if (!r) throw userErr("ship.voidReasonRequired");
    const x = (o.shippings || []).find(s => s.id === of.shipId);
    of.busy = true; renderOform();
    await mustW(sb.from("return_shippings").update({ void_reason: r }).eq("id", of.shipId).select("id").single());
    return t(x && x.fee && !x.fee.voided ? "ship.voidedFee" : "ship.voided", { no: o.no });
  }
  async function saveShipCost(o) {
    const raw = String(of.shipCost || "").trim();
    const amt = raw === "" ? null : Number(raw);
    if (amt !== null && (!Number.isInteger(amt) || amt < 0)) throw userErr("shipcost.invalid");
    of.busy = true; renderOform();
    await mustW(sb.from("orders").update({ shipping_cost: amt, so_goc: of.goc.raw }).eq("id", o.id).select("id").single());
    return amt === null ? t("shipcost.cleared", { no: o.no }) : t("shipcost.done", { no: o.no, amount: money(amt) });
  }
  async function saveRedate(o) {
    const r = (of.reason || "").trim();
    if (!of.date) throw userErr("rev.redateDateRequired");
    if (!r) throw userErr("rev.redateReasonRequired");
    of.busy = true; renderOform();
    await mustW(sb.from("orders").update({ delivery_on: of.date, delivery_date_reason: r, so_goc: of.goc.raw }).eq("id", o.id).select("id").single());
    return t("rev.redateDone", { no: o.no, date: fmtDate(of.date) });
  }
  async function saveCancel(o, w) {
    const r = reasonToSave();
    if (!of.cancelKind) throw userErr("ckind.required");
    const ship = me.role === "owner" ? shipToSave(false) : null;
    const codes = { cancel_reason: r, cancel_reason_code: of.code, cancel_kind: of.cancelKind, so_goc: of.goc.raw };
    of.busy = true; renderOform();
    if (me.role === "owner") {
      await step(w, t("step.cancel", { no: o.no }), sb.from("orders").update(Object.assign({ status: "cancelled" }, codes)).eq("id", o.id).select("id").single());
      const notice = t("ocancel.doneDirect", { no: o.no }) + shipSavedText(ship);
      return ship ? insertShip(o, ship, notice, w) : notice;
    }
    await mustW(sb.from("orders").update(Object.assign({ cancel_requested_at: new Date().toISOString() }, codes)).eq("id", o.id).select("id").single());
    return t("ocancel.doneRequest", { no: o.no });
  }
  // ---------- Giá vốn & lãi của một đơn (chỉ chủ) ----------
  // Giá vốn đang gõ trong tấm (để xem trước lãi). Ô trống = giữ giá vốn đang dùng.
  function costOverrides(o) {
    const over = {};
    o.lines.forEach(l => {
      const x = of.costs && of.costs[l.id]; if (!x || x.cost === "") return;
      const v = Number(x.cost); if (Number.isFinite(v) && v >= 0) over[l.id] = Math.round(v);
    });
    return over;
  }
  function pendingExpense() { const a = Number(of.expAmount); return of.expAmount !== "" && Number.isInteger(a) ? a : 0; }
  // Ngày chủ chỉnh giá vốn riêng cho khách (để ghi "Giá vốn riêng cho khách này · ngày").
  function customerCostDate(o, l) {
    const c = findCustomer(o.customerId), m = c && c.costMemory ? c.costMemory[l.sku] : null;
    return m ? m.date : (l.cost && l.cost.at ? L.dateOf(l.cost.at) : null);
  }
  async function saveCostForm(o, w) {
    const delivered = o.status === "delivered";
    const rows = [];
    for (const l of o.lines) {
      const x = of.costs[l.id], note = x.note.trim(), curCost = x.orig === "" ? null : Number(x.orig);
      if (x.cost === "") { if (note) throw userErr("cost.needCost"); continue; }
      const v = Number(x.cost);
      if (!Number.isInteger(v) || v < 0) throw userErr("cost.invalid");
      if (v === curCost && !note) continue;
      if (delivered && !note) throw userErr("cost.needReason");
      rows.push({ order_line_id: l.id, unit_cost: v, note: note || null });
    }
    const exp = readExpense(of.expKind, of.expAmount, of.expNote, true);
    of.busy = true; renderOform();
    // Codex 27d793e..70a3fe3 lỗi 4: có giá vốn cần ghi trước chi phí thì hỏi nghi trùng của chi phí TRƯỚC khi ghi giá vốn
    // ("Không ghi" thì chưa ghi gì cả). Đã chọn "Vẫn ghi" thì chi phí gửi kèm dup_ok, máy chủ không hỏi lại.
    let dupOk = false;
    if (exp && rows.length) dupOk = await dupGuard({ p_loai: "order_expense", p_order: o.id, p_amount: exp.amount, p_kind: exp.kind });
    const goc = of.goc.raw;
    // Số gốc đi kèm dòng đầu; các dòng sau trong cùng một lệnh nên máy chủ chỉ cần so một lần.
    if (rows.length) await step(w, t("step.costs"), sb.from("order_line_costs").insert(rows.map((r, i) => Object.assign(r, { so_goc: i ? null : goc }))).select("id"));
    if (exp) {
      const snap = oformSnap(o, { kind: "insert", table: "order_expenses", sel: "id",
        body: Object.assign({ order_id: o.id, kind: exp.kind, amount: exp.amount, note: exp.note || null, req_id: of.expReqId }, dupOk ? { dup_ok: true } : {}),
        title: t("pend.kind.cost", { no: o.no, amount: money(exp.amount) }),
        view: [["pend.v.kind", expenseName(exp.kind)], ["pend.v.amount", money(exp.amount)]].concat(exp.note ? [["pend.v.note", exp.note]] : []) });
      snap.ctx.costsDone = rows.length > 0;   // giá vốn đã ghi trước chi phí (lần gửi lại hỏng thì báo đúng phần đã có)
      await step(w, t("step.expense"), () => pendSend(snap));
    }
    const approve = !o.profitApprovedAt;
    if (approve) await step(w, t("step.approveProfit"), sb.from("orders").update({ profit_approved_at: new Date().toISOString(),
      so_goc: Object.assign({}, goc, { gia_von: Object.assign({}, goc.gia_von, Object.fromEntries(rows.map(r => [r.order_line_id, r.unit_cost]))) }) }).eq("id", o.id).select("id").single());
    return t(approve ? "cost.savedApproved" : "cost.saved", { no: o.no });
  }
  // Các lần trả đã ghi của một dòng (đã duyệt hoặc đang chờ duyệt, không tính lần bị từ chối).
  const priorReturns = (o, lineId) => o.adjustments.filter(a => a.kind === "return" && a.lineId === lineId && a.status !== "rejected");
  const vnWhen = at => vnParts(at).date === D.today ? vnParts(at).hm : t("goc.when", { time: vnParts(at).hm, date: fmtDate(vnParts(at).date) });
  const priorText = a => t("adj.retPrior", { qty: nf.format(-a.qty), unit: unitText(a.unit), time: vnWhen(a.at), status: t("adj.status." + a.status) });
  const priorHtml = (o, l) => { const xs = priorReturns(o, l.id); return xs.length ? `<p class="warning small" data-ret-prior>${esc(t("adj.retPriorHead", { list: xs.map(priorText).join("; ") }))}</p>` : ""; };
  // Kiểm lần cuối ngay trước khi gửi, dùng chung cho mọi loại điều chỉnh và mọi cách bấm Lưu: đọc lại các điều chỉnh của đơn (và nơi lấy hàng khi Sửa ghi sai).
  // Khác số đang hiện thì không gửi, tải số mới cho người dùng xem. Đọc không được thì cũng không gửi. Máy chủ vẫn tự so kg và tiền của dòng khi ghi.
  const lichOf = xs => xs.map(a => a.id + ":" + a.status).sort();
  async function adjNow(o) {
    const ids = o.lines.concat(o.removedLines || []).map(l => l.id), rows = await must(sb.from("order_adjustments").select("id, status, order_line_id").in("order_line_id", ids));
    if (!Array.isArray(rows)) throw new Error("unreadable");
    return rows.filter(a => ids.includes(a.order_line_id));
  }
  async function adjCheck(o) {
    const hoi = of.kind === "entry_fix" && fixAsk();
    let rows, xuong;
    try { [rows, xuong] = await Promise.all([adjNow(o), hoi ? must(sb.rpc("hh86_kho_dong_xuong", { p_order: o.id })) : null]); }
    catch (er) { if (er instanceof StaleSession) throw er; throw userErr("adj.checkFail", { reason: reason(er) }); }
    const lich = lichOf(rows), nguon = xs => JSON.stringify((xs || []).map(x => [x.order_line_id, fixNccKey(x), x.con || []]).sort());
    if (JSON.stringify(lich) !== JSON.stringify(of.goc.raw.lich) || (hoi && nguon(xuong) !== nguon(of.xuong.rows))) throw Object.assign(userErr("adj.dataChanged"), { hh86Changed: true });
  }
  async function saveAdjustment(o, w) {
    if (of.kind === "entry_fix") return saveEntryFix(o, w);
    const line = o.lines.find(l => l.id === of.lineId);
    const ret = of.kind === "return";
    const r = ret ? reasonToSave() : of.reason.trim(), q = Number(of.qty);
    const ship = ret ? shipToSave(false) : null;
    if (!line) throw userErr("adj.needLine");
    if (of.kind !== "price_change" && !(q > 0)) throw userErr("adj.needQty");
    if ((of.kind === "short" || of.kind === "return" || of.kind === "wrong_item") && q > L.lineLeft(o, line.id)) throw userErr("adj.tooMuch");
    if (line.unit === "piece" && of.kind !== "price_change" && q !== Math.round(q)) throw userErr("adj.wholePieces");
    if (of.kind === "wrong_item" && (!of.toSku || of.toPrice === "" || !(Number(of.toPrice) >= 0))) throw userErr("adj.needTo");
    if (of.kind === "price_change" && !(Math.round(Number(of.amount)) > 0)) throw userErr("adj.needAmount");
    if (of.kind === "price_change" && L.activePrices(o, line.id).length > 1) throw userErr("error.HH86_PRICE_CHANGE_MIXED");
    if (!r) throw userErr("adj.needReason");
    // Chủ và kế toán gửi "đã duyệt"; máy chủ tự để chờ duyệt khi không đủ quyền (bán hàng, hoặc trả hàng quá hạn).
    const st = me.role === "owner" || me.role === "accountant" ? { status: "approved" } : {};
    let rows;
    if (of.kind === "price_change") {
      const a = Math.round(Number(of.amount));
      rows = [{ order_line_id: line.id, kind: "price_change", goods_change: of.dir === "down" ? -a : a, reason: r, ...st }];
    } else if (of.kind === "wrong_item") {
      rows = wrongRows(line, q, { reason: r, ...st });
      if (L.onePriceViolation(o, rows)) throw userErr("adj.onePrice");
    } else rows = [{ order_line_id: line.id, kind: of.kind, qty_change: -q, reason: r, ...(ret ? { reason_code: of.code } : {}), ...st }];
    of.busy = true; renderOform();
    await adjCheck(o);
    if (ret) {   // dòng này đã có lần trả trước: hỏi một lần, tránh ghi hai lần cùng một lần trả (chủ yêu cầu 26/12/2026). Trả thật lần nữa thì vẫn ghi được.
      const cu = priorReturns(o, line.id), them = { qty: nf.format(L.qty3(q)), unit: unitText(line.unit), name: productOf(line.sku).name };
      if (cu.length && !(await askDup(null, true, null, null, t("adj.retAsk", Object.assign({ list: cu.map(priorText).join("; ") }, them)))))
        throw Object.assign(userErr("adj.retNo", them), { hh86DupNo: true });
    }
    const base = of.goc.raw.base;
    // Soát chéo mục 10: trả hàng (kèm cước nếu có) ghi trong một lần gọi máy chủ, cùng một giao dịch.
    // Mã lần ghi tạo một lần khi mở ô; bấm lại sau khi mất mạng thì máy chủ trả kết quả cũ, không ghi lặp.
    if (ret) {
      // Chưa rõ thì ô khóa cứng; gửi lại y nguyên (cùng mã) không kiểm lại số lượng còn lại ở app: máy chủ kiểm mã trước (đã có thì
      // trả kết quả cũ), rồi mới kiểm số lượng (Codex 2316084..0785853 lỗi 1).
      const notices = { approved: t("adj.savedApproved", { no: o.no }) + shipSavedText(ship), pending: t("adj.savedPending", { no: o.no }) + shipSavedText(ship),
        rejected: t("adj.rejectedOld", { no: o.no }) };
      const snap = oformSnap(o, { kind: "rpc", fn: "hh86_ghi_tra_hang", need: ["status", "repeat"],
        body: { p_id: of.reqId, p_line: line.id, p_qty: q, p_reason: r, p_code: of.code || null, p_status: st.status || "pending", p_ship: ship,
          p_base_qty: base[line.id].qty, p_base_goods: base[line.id].goods, p_so_goc: seenAdj() },
        notices, title: t("pend.kind.ret", { no: o.no, qty: q + " " + unitText(line.unit), sku: productOf(line.sku).name }),
        view: [["pend.v.kind", t("adj.kind.return")], ["pend.v.line", productOf(line.sku).name], ["pend.v.qty", q + " " + unitText(line.unit)], ["pend.v.reason", r]].concat(shipView(ship)) });
      const res = await pendSend(snap);
      w.rejected = !!res && res.status === "rejected";
      return w.rejected ? notices.rejected : res && res.status === "approved" ? notices.approved : notices.pending;
    }
    return adjSavedText(await insertAdj(rows), o, w);   // cước chỉ đi với trả hàng (ở trên)
  }
  function adjSavedText(saved, o, w) {
    w.rejected = saved.length > 0 && saved.every(x => x.status === "rejected");   // HH86_REQ_ID_DONE: đọc lại lần ghi cũ đã bị từ chối
    return t(w.rejected ? "adj.rejectedOldAny" : saved.every(x => x.status === "approved") ? "adj.savedApproved" : "adj.savedPending", { no: o.no });
  }
  // Giao thiếu, giao nhầm, đổi giá, Sửa ghi sai (Codex 70a3fe3..ae40cd8 lỗi 4, chủ DUYỆT 20/12/2026): mọi bản ghi của một lần gửi mang
  // cùng mã lần gửi và số gốc của dòng lúc mở ô. Máy chủ khóa dòng đơn, so với số hiện tại: khác thì HH86_DU_LIEU_DA_DOI ("đơn đã được
  // người khác sửa"); gửi lại cùng mã đã ghi thì HH86_REQ_ID_DONE: đọc lại các bản ghi đã có, coi là thành công.
  // Kèm lần giao và mọi điều chỉnh đã thấy (migration 20261228410000): đưa về rồi giao lại y hệt thì kg và tiền không đổi, chỉ hai thứ này cho máy chủ biết
  // lần ghi thuộc lần giao cũ (Codex soát 59e8932 lỗi 2, 27/12/2026).
  const seenAdj = () => ({ giao: of.goc.raw.giao, lich: of.goc.raw.lich });
  async function insertAdj(rows) {
    const reqId = of.reqId;
    rows = rows.map(r => {
      const b = of.goc.raw.base[r.order_line_id];
      if (!b) throw Object.assign(userErr("adj.dataChanged"), { hh86Changed: true });
      return Object.assign({}, r, { req_id: reqId, base_qty: b.qty, base_goods: b.goods, so_goc: seenAdj() });
    });
    try { return await mustW(sb.from("order_adjustments").insert(rows).select("id, status")); }
    catch (er) {
      const code = errCodeOf(er);
      if (code === "HH86_REQ_ID_DONE") return await mustW(sb.from("order_adjustments").select("id, status").eq("req_id", reqId));
      if (code === "HH86_DU_LIEU_DA_DOI") throw Object.assign(userErr("adj.dataChanged"), { hh86Changed: true });
      throw er;
    }
  }

  // Sửa ghi sai: "bỏ số cũ" (số lượng âm, đúng sản phẩm và đơn giá đang ghi) và "thêm số đúng". Chỉ đổi số lượng thì một dòng.
  async function saveEntryFix(o, w) {
    if (fixGone(o)) throw userErr("adj.fixGone");
    const r = fixRowOf(o), reason = of.reason.trim();
    if (["wait", "fail"].includes(fixNccState())) throw userErr("adj.fixNccWait");
    if (fixLech(o, r)) throw userErr("adj.fixLech");
    const sl = fixQtyOf(o), q = sl === "" ? 0 : L.qty3(sl), p = Math.round(Number(of.fixPrice));
    const gs = r ? fixParts(o, r) : [];
    if (!of.fixSku) throw userErr("adj.fixNeedSku");
    if (!r && fixDirect() && !fixFroms().some(x => x.key === of.fixFrom)) throw userErr("adj.fixNeedFrom");
    if (sl === "" || !(q >= 0) || (!r && !(q > 0))) throw userErr("adj.fixNeedQty");
    if (productOf(of.fixSku).unit === "piece" && (r ? gs.map(g => Number(fixPartOf(g))) : [q]).some(x => x !== Math.round(x))) throw userErr("adj.wholePieces");
    if (of.fixPrice === "" || !(p >= 0)) throw userErr("adj.fixNeedPrice");
    if (r && r.sku === of.fixSku && r.price === p && gs.every(g => Number(fixPartOf(g)) === g.qty)) throw userErr("adj.fixNoChange");
    if (!reason) throw userErr("adj.needReason");
    const st = me.role === "owner" || me.role === "accountant" ? { status: "approved" } : {};
    const rows = entryFixRows(o, { reason, ...st });
    if (rows && L.onePriceViolation(o, rows)) throw userErr("adj.onePrice");
    of.busy = true; renderOform();
    await adjCheck(o);
    return adjSavedText(await insertAdj(rows), o, w);
  }
  // Các bản ghi Sửa ghi sai sẽ gửi (dùng chung cho lưu và xem trước). extra: lý do, trạng thái. Không có thay đổi thì null.
  function entryFixRows(o, extra) {
    const r = fixRowOf(o);
    if (["wait", "fail"].includes(fixNccState()) || fixLech(o, r)) return null;
    const gs = fixSources(o, r), q = L.qty3(fixQtyOf(o) || 0);
    if (!r) return fixNewRows(o, q, extra);
    if (!gs || !gs.length) return fixRowsOf(o, r, q, extra);
    // Mỗi nguồn tính riêng theo số chủ nhập cho nguồn đó, kèm nguồn; mọi phần bớt gửi trước mọi phần thêm.
    const rows = gs.flatMap(g => fixRowsOf(o, Object.assign({}, r, { lineId: g.lineId, qty: g.qty, sources: g.sources, fix: g.fix }), gs.length > 1 ? L.qty3(fixPartOf(g)) || 0 : q,
      Object.assign({ nguon: g.key === "kho" ? "kho" : "xuong" }, extra)) || []);
    return rows.length ? rows.filter(x => x.qty_change < 0).concat(rows.filter(x => x.qty_change > 0)) : null;
  }
  // line: dòng đơn ghi phần thêm khi thêm sản phẩm quên ghi (r trống).
  function fixRowsOf(o, r, q, extra, line) {
    const p = Math.round(Number(of.fixPrice));
    if (r && r.sku === of.fixSku && r.qty === q && r.price === p) return null;
    // Codex 7fe4cc7 mục 2 (24/12/2026): phần thêm vào dòng nguồn CÒN hàng. r.lineId là nguồn đầu tiên, có thể đã về 0 (hàng của xưởng khác).
    const con = r ? Object.entries(r.sources || {}).filter(([, x]) => x > 0).map(([id]) => id) : [];
    const anchor = !r ? line || o.lines[0].id : con.length && !con.includes(r.lineId) ? con[0] : r.lineId;
    const row = (sku, price, qty) => ({ order_line_id: anchor, kind: "entry_fix", sku, unit_price: price, qty_change: Math.round(qty * 1000) / 1000, ...extra });
    // Việc để làm sau 2 (14/12/2026): dòng hiển thị có thể gộp từ nhiều dòng gốc (cùng sản phẩm, cùng giá). Phần giảm chia theo
    // từng dòng nguồn, mỗi phần không quá số của dòng đó (máy chủ kiểm trần theo từng dòng); phần thêm ghi vào dòng nguồn đầu.
    const minus = (sku, price, total) => {
      // Codex b9c7341 mục 5: chỉ bớt ở phần bớt được của từng dòng nguồn (không gồm phần khách chịu, máy chủ không cho bớt phần đó).
      const src = Object.entries(r.fix || r.sources || { [anchor]: r.qty }).filter(([, x]) => x > 0);
      const out = []; let left = Math.round(total * 1000) / 1000;
      for (let i = src.length - 1; i >= 0 && left > 0; i--) {
        const take = Math.min(left, src[i][1]);
        out.unshift(Object.assign(row(sku, price, -take), { order_line_id: src[i][0] }));
        left = Math.round((left - take) * 1000) / 1000;
      }
      if (left > 0) out.push(row(sku, price, -left));   // không có nguồn đủ: để máy chủ báo trần như trước
      return out;
    };
    let rows;
    if (!r) rows = [row(of.fixSku, p, q)];
    else if (r.sku === of.fixSku && r.price === p) rows = q < r.qty ? minus(r.sku, r.price, r.qty - q) : [row(r.sku, r.price, q - r.qty)];
    else {
      // Codex 7334225 mục 1 (23/12/2026): đổi giá bán hay sản phẩm thì phần thêm lại nằm ở ĐÚNG dòng nguồn của phần bớt, để hàng giao nhầm của
      // hai xưởng gộp một dòng hiển thị vẫn giữ đúng kg, giá mua của từng xưởng. Số lượng đổi thì như trên: bớt từ dòng nguồn cuối, thêm vào dòng đầu.
      const out = minus(r.sku, r.price, r.qty), giu = out.map(x => -x.qty_change);
      let lech = Math.round((q - r.qty) * 1000) / 1000;
      if (lech > 0) giu[0] = Math.round((giu[0] + lech) * 1000) / 1000;
      for (let i = giu.length - 1; i >= 0 && lech < 0; i--) { const x = Math.min(giu[i], -lech); giu[i] = Math.round((giu[i] - x) * 1000) / 1000; lech = Math.round((lech + x) * 1000) / 1000; }
      rows = out.concat(out.map((x, i) => Object.assign(row(of.fixSku, p, giu[i]), { order_line_id: x.order_line_id })).filter(x => x.qty_change > 0));
    }
    return rows;
  }

  // ---------- Chờ duyệt (phần 2, thêm ở phần 3) ----------
  // Chủ: tất cả. Kế toán: điều chỉnh, khoản thu chờ xác nhận (trả nợ, tiền cọc), yêu cầu trừ cọc.
  function pendingItems() {
    if (!me || (me.role !== "owner" && me.role !== "accountant")) return [];
    const owner = me.role === "owner", items = [];
    D.customers.forEach(c => c.orders.forEach(o => {
      if (owner && o.status === "confirmed" && o.cancelRequestedAt) items.push({ type: "cancel", c, o, at: o.cancelRequestedAt });
      if (owner && (o.status === "confirmed" || o.status === "draft") && o.proposedBp !== null) items.push({ type: "rate", c, o, at: "" });
      // Duyệt lãi (chủ): đơn người khác ghi, kể cả đơn đã giao, đến khi chủ duyệt. Không chặn giao hàng.
      if (owner && (o.status === "confirmed" || o.status === "delivered") && !o.profitApprovedAt) items.push({ type: "profit", c, o, at: "" });
      L.adjustmentGroups(o.adjustments).filter(g => g.status === "pending").forEach(g => {
        const late = L.isLateAdjustment(g.kind, deliveredDateOf(o), L.lateCheckDate(g.at, D.today), D.returnDays);
        items.push({ type: "adj", c, o, g, late, at: g.at });
      });
    }));
    (D.payments || []).filter(p => p.status === "pending").forEach(p => {
      const c = findCustomer(p.customer_id); if (c) items.push({ type: "pay", c, p, at: p.created_at || "" });
    });
    // Hủy việc giao chờ chủ duyệt: kế toán xem được, không duyệt được.
    D.customers.forEach(c => c.orders.forEach(o => { if (o.pendingReversal) items.push({ type: "rev", c, o, r: o.pendingReversal, at: o.pendingReversal.at || "" }); }));
    (D.depositUses || []).filter(u => u.status === "pending").forEach(u => {
      const c = findCustomer(u.customer_id); if (c) items.push({ type: "duse", c, u, at: u.created_at || "" });
    });
    // Hoàn tiền chờ chủ duyệt: kế toán xem được, không duyệt được.
    (D.refunds || []).filter(f => f.status === "pending").forEach(f => {
      const c = findCustomer(f.customer_id); if (c) items.push({ type: "refund", c, f, at: f.created_at || "" });
    });
    return items.sort((a, b) => (a.at || "").localeCompare(b.at || ""));
  }
  // notices: lời báo của TỪNG lần duyệt, { cid, name, msg, w } (Codex 0ce183f..3f8d9da lỗi 1: một ô nhớ chung làm kết quả của khách này hiện dưới tên
  // khách kia khi hai lần duyệt xen nhau). Nhiều hơn một dòng thì ghi thêm tên khách ở mỗi dòng.
  const approveState = { busy: false, notices: [] };
  const approveNote = (cid, name, msg, w) => { approveState.notices = approveState.notices.filter(n => n.w.id !== w.id).concat({ cid, name, msg, w }).sort((p, q) => p.w.no - q.w.no); renderApprovals(); };
  // Bắt đầu một lần duyệt mới: các lời báo đang hiện người dùng đã thấy, bỏ; riêng "chưa rõ" thì chuyển lên thanh.
  const clearApproveNotes = () => { const all = approveState.notices; approveState.notices = []; all.forEach(n => { if (n.w.status === "unknown") tellLate(n.cid, n.msg, n.name, n.w); }); };
  function renderApprovals() {
    const items = pendingItems();
    $("today-approve").hidden = !items.length && !approveState.notices.length;
    if ($("today-approve").hidden) return;
    const row = (x, i) => {
      let text, can = true, note = "";
      // Người ghi và lúc ghi của từng loại việc. Thiếu (dữ liệu cũ, dữ liệu giả) thì ghi "không rõ".
      const meta = (key, by, at) => t(key, { who: by && D.names && D.names[by] ? D.names[by] : t("approve.unknown"),
        when: at ? `${vnParts(at).hm} ${fmtDate(vnParts(at).date)}` : t("approve.unknown") });
      x.meta = x.type === "cancel" ? meta("approve.meta", x.o.cancelRequestedBy, x.o.cancelRequestedAt)
        : x.type === "rate" || x.type === "profit" ? meta("approve.metaOrder", x.o.createdBy, x.o.createdAt)
        : x.type === "pay" ? meta("approve.meta", x.p.created_by, x.p.created_at)
        : x.type === "duse" ? meta("approve.meta", x.u.created_by, x.u.created_at)
        : x.type === "rev" ? meta("approve.meta", x.r.by, x.r.at)
        : x.type === "refund" ? meta("approve.meta", x.f.created_by, x.f.created_at)
        : meta("approve.meta", x.g.by, x.g.at);
      if (x.type === "cancel") text = t("approve.cancel", { no: x.o.no, name: x.c.name, reason: reasonText(x.o.cancelReasonCode, x.o.cancelReason) + (x.o.cancelKind ? " · " + t("ckind." + x.o.cancelKind) : "") });
      else if (x.type === "rate") text = t("approve.rate", { no: x.o.no, name: x.c.name, from: pct(x.o.bp), to: pct(x.o.proposedBp) });
      else if (x.type === "profit") {
        const p = L.orderProfit(D, x.o);
        text = t("approve.profit", { no: x.o.no, name: x.c.name,
          status: t(x.o.status === "delivered" ? "approve.profitDelivered" : "approve.profitPending"),
          date: fmtDate(x.o.deliveryOn), kg: nf.format(Math.round(kgOf(x.o) * 1000) / 1000), goods: money(L.effectiveLines(x.o).goods) })
          + " " + (p.profit === null ? t("approve.profitMissing", { n: p.missing })
            : t("approve.profitValue", { profit: money(p.profit), perKg: p.perKg === null ? t("common.na") : money(p.perKg) }));
        if (p.perKg !== null && D.minMargin !== null && p.perKg < D.minMargin) note = t("cost.low", { min: money(D.minMargin) });
        const lossLines = x.o.lines.filter(l => l.cost && l.price < l.cost.cost).length;
        if (lossLines || (p.profit !== null && p.profit < 0))
          x.loss = [lossLines ? t("approve.lossLines", { n: lossLines }) : "", p.profit !== null && p.profit < 0 ? t("cost.orderLoss", { amount: money(-p.profit) }) : ""].filter(Boolean).join(" · ");
      }
      else if (x.type === "pay") {
        text = t(x.p.is_deposit ? "approve.deposit" : "approve.pay", { name: x.c.name, amount: money(Number(x.p.amount)),
          method: t("pay.method." + x.p.method), date: fmtDate(x.p.paid_on) }) + (x.p.is_deposit ? orderNoText(x.c, x.p.order_id) : "");
      } else if (x.type === "rev") {
        text = t("approve.rev", { no: x.o.no, name: x.c.name, kind: t("rev.kind." + x.r.kind), reason: x.r.reason, amount: money(L.effectiveLines(x.o).total) });
        if (x.r.monthClosed) x.closed = t("rev.closedApprove");
        if (me.role !== "owner") { note = t("approve.revOwnerOnly"); can = false; }
      } else if (x.type === "refund") {
        const dep = x.f.kind === "deposit" && (D.payments || []).find(p => p.id === x.f.payment_id);
        text = t("approve.refund", { name: x.c.name, amount: money(Number(x.f.amount)), method: t("pay.method." + x.f.method),
          src: x.f.kind === "deposit" ? t("refund.fromDeposit", { date: dep ? fmtDate(dep.paid_on) : t("common.na") }) : t("refund.fromCredit"),
          reason: x.f.reason }) + (x.f.note ? " · " + x.f.note : "");
        if (me.role !== "owner") { note = t("approve.revOwnerOnly"); can = false; }
      } else if (x.type === "duse") {
        text = t("approve.duse", { name: x.c.name, amount: money(Number(x.u.amount)) }) + orderNoText(x.c, x.u.order_id);
        if (Number(x.u.amount) > x.c.debt) { note = t("approve.duseOver", { amount: money(x.c.debt) }); can = false; }
      } else {
        text = t("approve.adj", { no: x.o.no, name: x.c.name, what: adjText(x.g), reason: x.g.reason });
        const cu = priorOfGroup(x); if (cu.length) x.prior = t("approve.prior", { list: cu.map(priorText).join("; ") });
        if (x.late) { note = t(me.role === "owner" ? "approve.lateOwner" : "approve.lateOnlyOwner", { n: D.returnDays }); can = me.role === "owner"; }
      }
      const dis = approveState.busy ? " disabled" : "";
      const metaHtml = `<div class="small muted" data-ameta>${esc(x.meta)}</div>`;
      if (x.type === "profit") return `<li class="approve-item"><div>${esc(text)}</div>${metaHtml}${x.loss ? `<div class="small loss-text" data-aloss>${esc(x.loss)}</div>` : ""}${note ? `<div class="small warn-text">${esc(note)}</div>` : ""}
        <div class="task-actions"><button type="button" class="secondary" data-aprofit="${i}"${dis}>${t("approve.profitOpen")}</button>
        <button type="button" class="primary" data-approve="${i}"${dis}>${t("approve.profitYes")}</button></div></li>`;
      const closedHtml = x.closed ? `<div class="small warning" data-aclosed>${esc(x.closed)}</div>` : "";
      if (x.type === "refund" && !can) return `<li class="approve-item" data-arefund><div>${esc(text)}</div>${metaHtml}<div class="small warn-text">${esc(note)}</div></li>`;
      if (x.type === "rev" && !can) return `<li class="approve-item" data-arev><div>${esc(text)}</div>${metaHtml}${closedHtml}<div class="small warn-text">${esc(note)}</div></li>`;
      return `<li class="approve-item"${x.type === "rev" ? " data-arev" : x.type === "refund" ? " data-arefund" : ""}><div>${esc(text)}</div>${metaHtml}${closedHtml}${x.prior ? `<div class="small warning" data-aprior>${esc(x.prior)}</div>` : ""}${note ? `<div class="small warn-text">${esc(note)}</div>` : ""}
        <div class="task-actions">${can ? `<button type="button" class="primary" data-approve="${i}"${dis}>${t(x.type === "pay" ? "approve.confirm" : "approve.yes")}</button>` : ""}
        <button type="button" class="secondary" data-reject="${i}"${dis}>${t("approve.no")}</button></div></li>`;
    };
    $("today-approve").innerHTML = `<div class="block-title">${t("approve.title", { n: items.length })}</div>
      ${approveState.notices.map((n, k, all) => `<p class="notice" role="status">${all.length > 1 ? `<b>${esc(t("late.who", { name: n.name }))}</b> ` : ""}${esc(sentText(n.w, n.msg))}</p>`).join("")}
      <ul class="tasks">${items.map(row).join("")}</ul>`;
    $("today-approve").dataset.count = items.length;
    approveState.items = items;
  }
  // Duyệt yêu cầu trả hàng: các lần trả khác của cùng dòng (chủ yêu cầu 26/12/2026: đã trả rồi thì không được duyệt trả tiếp mà không hỏi).
  const priorOfGroup = x => x.g.kind !== "return" ? [] : [...new Set(x.g.rows.map(r => r.lineId))].flatMap(id => priorReturns(x.o, id)).filter(a => !x.g.rows.some(r => r.id === a.id));
  // Trước khi duyệt điều chỉnh: đọc lại các điều chỉnh của đơn. Yêu cầu đã được xử lý, hoặc đơn vừa đổi ở máy khác thì không duyệt, tải số mới cho người dùng xem.
  async function approveCheck(x) {
    let rows; const dung = (...a) => Object.assign(userErr(...a), { hh86Stop: true });
    try { rows = await adjNow(x.o); } catch (er) { if (er instanceof StaleSession) throw er; throw dung("approve.checkFail", { reason: reason(er) }); }
    if (JSON.stringify(lichOf(rows)) !== JSON.stringify(lichOf(x.o.adjustments))) throw Object.assign(dung("approve.movedOnly"), { hh86Moved: true });
    const cu = priorOfGroup(x);
    if (cu.length && !(await askDup(null, true, null, null, t("approve.retAsk", { list: cu.map(priorText).join("; "), what: adjText(x.g) })))) throw dung("approve.retNo", { no: x.o.no });
  }
  // Đơn như người duyệt đang thấy, gửi kèm lệnh duyệt: máy chủ khóa đơn, so rồi mới duyệt (migration 20261228400000). Máy khác ghi thêm lúc hộp hỏi đang mở,
  // hay ngay trước khi lệnh tới nơi, thì máy chủ từ chối và yêu cầu vẫn chờ (Codex soát 59e8932 lỗi 1, 27/12/2026).
  const adjGoc = o => ({ giao: o.deliveredAt, lich: lichOf(o.adjustments) });
  // Không duyệt vì đơn đã khác, đã tải lại số mới: nói rõ yêu cầu đã được xử lý rồi, hay máy khác vừa ghi gì, lúc mấy giờ, mấy kg.
  function approveMoved(x) {
    const f = findOrder(x.o.id); if (!f) return t("approve.movedOnly");
    const xong = f.o.adjustments.find(a => x.g.rows.some(r => r.id === a.id) && a.status !== "pending"); if (xong) return t("approve.already", { status: t("adj.status." + xong.status) });
    const cu = new Set(lichOf(x.o.adjustments)), moi = f.o.adjustments.filter(a => !cu.has(a.id + ":" + a.status)).map(adjEvent);
    if (f.o.deliveredAt !== x.o.deliveredAt) moi.unshift(t("goc.redelivered", { time: f.o.deliveredAt ? vnWhen(f.o.deliveredAt) : t("goc.none") }));
    return moi.length ? t("approve.movedNew", { list: moi.join("; ") }) : t("approve.moved");
  }
  async function decide(i, yes) {
    const x = (approveState.items || [])[i];
    if (!x || approveState.busy) return;
    approveState.busy = true; clearApproveNotes(); renderApprovals();
    // Lời báo và khách của lần duyệt này nằm trong biến riêng, tính TRƯỚC khi chờ tải lại; lần duyệt khác không chạm tới được.
    let writeResult, notice, moved = false;
    const cid = x.c.id, name = x.c.name, rowId = (x.g ? x.g.rows[0] : x.p || x.u || x.f || x.r || x.o).id;
    const one = x.p || x.f || x.u, w = sent(one || !x.o ? `duyet:${x.type}:${rowId}` : "don:" + x.o.id,
      t(yes ? "late.what.approve" : "late.what.reject", { what: one ? money(Number(one.amount)) : x.o ? t("late.what.order", { no: x.o.no }) : name }));
    try {
      if (x.type === "cancel")
        await mustW(sb.from("orders").update(yes ? { status: "cancelled" } : { cancel_requested_at: null }).eq("id", x.o.id).select("id").single());
      else if (x.type === "rate")
        await mustW(sb.from("orders").update(yes ? { surcharge_bp: x.o.proposedBp } : { proposed_surcharge_bp: null }).eq("id", x.o.id).select("id").single());
      else if (x.type === "profit") {
        if (!yes) throw new Error("no-reject");
        await mustW(sb.from("orders").update({ profit_approved_at: new Date().toISOString() }).eq("id", x.o.id).select("id").single());
      }
      else if (x.type === "pay")
        await mustW(sb.from("payments").update({ status: yes ? "confirmed" : "rejected" }).eq("id", x.p.id).select("id").single());
      else if (x.type === "rev")
        await mustW(sb.from("delivery_reversals").update({ status: yes ? "approved" : "rejected" }).eq("id", x.r.id).select("id").single());
      else if (x.type === "refund")
        await mustW(sb.from("refunds").update({ status: yes ? "approved" : "rejected" }).eq("id", x.f.id).select("id").single());
      else if (x.type === "duse")
        await mustW(sb.from("deposit_uses").update({ status: yes ? "approved" : "rejected" }).eq("id", x.u.id).select("id").single());
      else {
        const ids = x.g.rows.map(r => r.id);
        if (yes) { await approveCheck(x); await mustW(sb.rpc("hh86_ghi_duyet_dieu_chinh", { p_ids: ids, p_so_goc: adjGoc(x.o) }), ["status"]); }
        else await mustW(sb.from("order_adjustments").update({ status: "rejected" }).in("id", ids).select("id"));
      }
      notice = x.type === "pay" ? t(yes ? "approve.donePayYes" : "approve.donePayNo", { amount: money(Number(x.p.amount)), name: x.c.name })
        : x.type === "duse" ? t(yes ? "approve.doneDuseYes" : "approve.doneDuseNo", { amount: money(Number(x.u.amount)), name: x.c.name })
        : x.type === "profit" ? t("approve.doneProfit", { no: x.o.no })
        : x.type === "rev" ? t(yes ? "approve.doneRevYes" : "approve.doneRevNo", { no: x.o.no })
        : x.type === "refund" ? t(yes ? "approve.doneRefundYes" : "approve.doneRefundNo", { amount: money(Number(x.f.amount)), name: x.c.name })
        : t(yes ? "approve.doneYes" : "approve.doneNo", { no: x.o.no });
      writeResult = { status: "ok" };
    } catch (er) {
      if (er instanceof StaleSession) return;
      const of1 = x.p || x.f || x.u;   // duyệt không được: nêu khoản nào, đơn nào
      moved = !!x.g && yes && (!!er.hh86Moved || errCodeOf(er) === "HH86_DU_LIEU_DA_DOI");
      notice = moved ? t("approve.movedOnly") : er.hh86Stop ? er.message : failText("approve.failed", er);
      notice = of1 ? t("late.ofAmount", { amount: money(Number(of1.amount)), msg: notice }) : x.o ? t("late.ofOrder", { no: x.o.no, msg: notice }) : notice;
      writeResult = er.hh86Stop ? { status: "failed", text: notice } : { status: writeStatusOf(er), error: er };
    }
    // Đã rời màn Hôm nay (hoặc đang có ô, hồ sơ che) thì báo trên thanh, ghi tên khách.
    const say = () => {
      ended(w, writeResult.status);
      if (state.screen !== "today" || boxOpen() || (!isWide() && !$("sheet").hidden)) { tellLate(cid, notice, name, w); renderApprovals(); }
      else approveNote(cid, name, notice, w);
    };
    if (writeResult.status === "unknown") {   // các nút duyệt còn khóa tới khi tải lại xong
      say(); await unsureReload(cid, notice, name, w, writeResult.error);
      approveState.busy = false; if (D) renderApprovals();
      return;
    }
    // Khóa tới khi tải lại xong (27/12/2026): trước đây mở ngay, đổi màn rồi về Hôm nay thì mục vừa duyệt bấm được lần nữa. Tải hỏng cũng mở.
    let fresh = false;
    try { fresh = await reloadAll(moved ? { text: notice } : writeResult); } finally { approveState.busy = false; }
    if (moved && fresh && D) notice = t("late.ofOrder", { no: x.o.no, msg: approveMoved(x) });
    if (D) say();
  }

  // ---------- Phần 4: đối chiếu số dư với khách ----------
  // Ghi "khớp" hoặc "lệch" (bắt buộc ghi lệch thế nào). Không tự sửa nợ. Số dư theo app do máy chủ tính lúc ghi.
  const canCheckBalance = () => !!me && (me.role === "owner" || me.role === "accountant" || me.role === "sales");
  const canRecon = () => !!me && (me.role === "owner" || me.role === "accountant");
  // Codex 785524d..0ce183f lỗi 5: mỗi khách một phần riêng (mở ô "Lệch", ghi chú đang gõ, đang gửi, lời báo lỗi), nên sang khách khác hoặc
  // ghi không được thì ghi chú vẫn còn. Bỏ khi ghi xong, khi bấm Quay lại, khi rời phiên. Chỉ ở trong bộ nhớ.
  const balDraft = new Map();   // mã khách -> { bad, note, busy, error, no: số nợ người dùng đã thấy }
  function checkText(x) {
    if (!x) return t("bcheck.never");
    return t(x.result === "ok" ? "bcheck.okAt" : "bcheck.badAt", { date: fmtDate(vnParts(x.created_at).date), who: whoName(x.created_by),
      amount: money(Number(x.balance_app)), note: x.note || "" });
  }
  function balanceCheckBlock(c) {
    if (!canCheckBalance()) return "";
    const last = D.lastCheck[c.id], x = balDraft.get(c.id) || {}, open = x.bad, dis = x.busy ? " disabled" : "", moved = open && !x.busy && x.no !== c.debt;
    return `<div class="bcheck ${last && last.result === "mismatch" ? "bad" : ""}" data-bcust="${esc(c.id)}">
      <div class="small"><b>${t("bcheck.title")}:</b> ${esc(checkText(last))}</div>
      <p class="muted small">${t("bcheck.hint", { amount: money(c.debt) })}</p>
      ${x.error ? `<p class="error small" role="alert">${esc(x.error)}</p>` : ""}
      ${open ? `<label class="field"><span>${t("bcheck.badPrompt")}</span><input class="bcheck-note" type="text" maxlength="1000" autocomplete="off" value="${esc(x.note)}"${x.busy ? " readonly" : ""}></label>
        ${moved ? `<div data-bcheck-moved role="alert"><p class="error small">${t("bcheck.moved", { was: money(x.no), now: money(c.debt) })}</p><button type="button" class="secondary" data-bseen>${t("adj.movedSeen")}</button></div>` : ""}
        <div class="task-actions"><button type="button" class="primary" data-bsave${dis || (moved ? " disabled" : "")}>${t("bcheck.badSave")}</button>
        <button type="button" class="secondary" data-bcancel${dis}>${t("pay.cancel")}</button></div>`
      : `<div class="task-actions"><button type="button" class="secondary" data-bok${dis}>${t("bcheck.ok")}</button>
        <button type="button" class="secondary" data-bbad${dis}>${t("bcheck.bad")}</button></div>`}</div>`;
  }
  // Bỏ hay thay phần đối chiếu đang hiện của một khách: lời "chưa rõ" thì chuyển lên thanh, không mất (như clearPlace).
  function dropCheck(cid) {
    const x = balDraft.get(cid); balDraft.delete(cid);
    if (x && x.unk) tellLate(cid, t("bcheck.title") + ". " + x.error, nameOf(cid), x.unk);
  }
  // no: số nợ đang hiện lúc bấm (27/12/2026, B6). Máy chủ so với số nợ thật rồi mới ghi; nợ vừa đổi thì từ chối, app báo cũ → mới.
  async function saveBalanceCheck(cid, result, note, no) {
    dropCheck(cid);
    const name = nameOf(cid), x = { bad: result === "mismatch", note, busy: true, error: "", no };
    balDraft.set(cid, x); refreshSheet();
    const w = sent("doi:" + cid, t("late.what.bcheck", { result: t(result === "ok" ? "bcheck.ok" : "bcheck.bad") }));
    try {
      await addOnce("balance_checks:" + cid, "balance_checks", { customer_id: cid, result, note: note.trim() || null, so_goc: { no } }, "id", undefined,
        "id, customer_id, result, note, balance_app", r => Number(r.balance_app) === no);
      if (balDraft.get(cid) === x) balDraft.delete(cid);
      await reloadAll();
      if (ended(w, "ok")) tell(cid, t(result === "ok" ? "bcheck.savedOk" : "bcheck.savedBad"), { name, w });
    } catch (er) {
      if (er instanceof StaleSession) return;
      if (gocRefused(er)) {
        const chua = t("bcheck.movedOnly"), fresh = await reloadAll({ text: chua }), c = fresh && findCustomer(cid);
        // Ô "Lệch" còn mở thì khối cũ → mới và nút Đã xem hiện ngay trong ô (x.no khác số mới); "Khớp" thì chỉ báo, bấm lại là theo số mới.
        x.busy = false; x.error = c && c.debt !== no ? (x.bad ? "" : t("bcheck.moved", { was: money(no), now: money(c.debt) })) : chua;
        ended(w, "failed");
        if (!inFront(cid) || balDraft.get(cid) !== x) tellLate(cid, t("bcheck.title") + ". " + chua, name, w);
        if (D && onProfile(cid)) refreshSheet();
        return;
      }
      // Chưa rõ: máy chủ có thể đã ghi, nút còn khóa tới khi tải lại xong để không ghi thêm một dòng (Codex a073733..dbd7a88 lỗi 4).
      x.busy = unsure(er); x.error = failText("bcheck.failed", er); if (unsure(er)) x.unk = w;
      // Lời báo nằm ở khối đối chiếu trong hồ sơ khách đó (còn nguyên khi mở lại); khách đó không ở trước mặt thì báo thêm trên thanh.
      ended(w, writeStatusOf(er));
      if (!inFront(cid) || balDraft.get(cid) !== x) tellLate(cid, t("bcheck.title") + ". " + x.error, name, w);
      if (onProfile(cid)) refreshSheet();
      if (x.unk) {
        await unsureReload(cid, t("bcheck.title") + ". " + x.error, name, w, er);
        x.busy = false; if (D && onProfile(cid)) refreshSheet();
      } else if (isLost(er)) await reloadAll();
    }
  }
  // Khách có lần đối chiếu gần nhất là "lệch": danh sách Cần xử lý (chủ, kế toán). Tự hết khi lần sau ghi "khớp".
  function mismatchList() {
    if (!canRecon() || !D.lastCheck) return [];
    return Object.values(D.lastCheck).filter(x => x.result === "mismatch").map(x => ({ x, c: findCustomer(x.customer_id) }))
      .filter(y => y.c).sort((a, b) => a.x.created_at.localeCompare(b.x.created_at));
  }
  function renderTodayRecon() {
    const n = mismatchList().length;
    $("today-recon").hidden = !n;
    $("today-recon").innerHTML = n ? `<span>${t("recon.todayLine", { n })}</span> <button type="button" class="link" data-go="recon">${t("recon.view")}</button>` : "";
  }

  // ---------- Phần 3 (06/12/2026): màn Chi phí tháng (chỉ chủ) ----------
  // Chi phí chung theo tháng (loại do chủ tự đặt trong Cài đặt), số liệu tháng do máy chủ tính, chốt tháng và mở lại.
  // Tháng tính theo giờ Việt Nam. Chỉ chốt được tháng đã qua. Mở lại phải có lý do.
  const mx = { month: null, fig: null, figMonth: null, loading: false, error: "", notice: "", busy: false,
    confirm: "", reason: "", showMissing: false, showUnapproved: false, form: { cat: "", amount: "", note: "" } };
  const curMonth = () => D.today.slice(0, 7);
  const mxWho = id => (D.names && D.names[id]) || t("approve.unknown");
  const monthLabel = m => { const [y, mm] = m.split("-").map(Number); return t("report.label.month", { m: mm, y }); };
  const monthLower = m => { const [y, mm] = m.split("-").map(Number); return t("mx.monthLower", { m: mm, y }); };
  const tsText = ts => { const p = vnParts(ts); return `${p.hm} ${fmtDate(p.date)}`; };
  // Nhắc ở Hôm nay: từ ngày 1 hằng tháng, khi tháng trước chưa có khoản chi phí chung nào và chưa chốt.
  function renderTodayMonthly() {
    const el = $("today-monthly");
    const prev = isOwner() ? L.monthShift(curMonth(), -1) : null;
    const show = !!prev && !L.monthGeneral(D, prev).count && !L.closeState(D, prev).closed;
    el.hidden = !show;
    el.innerHTML = show ? `<span>${t("mx.todayLine", { month: monthLabel(prev) })}</span> <button type="button" class="link" data-mx-open="${prev}">${t("mx.open")}</button>` : "";
  }
  // Lời báo của các lần ghi ở màn này (Codex dbd7a88..06f4f03 lỗi 5): còn đứng ở đúng tháng đó thì báo tại màn, không thì lên thanh #late, ghi rõ
  // tháng. Lời "chưa rõ" đang nằm tại màn mà bị dọn (rời màn, đổi tháng, làm việc khác) thì chuyển lên thanh, không mất. mx.by: lời đó của lần gửi nào.
  const mxSent = (month, what, id) => { const k = id || newReqId(); return Object.assign(sent("mx:" + k, what, k), { month, who: t("late.whoMx", { month: monthLower(month) }) }); };
  function mxClear(w) {
    const x = mx.by; mx.by = null; mx.error = ""; mx.notice = "";
    if (x && x.w.status === "unknown" && !(w && x.w.id === w.id)) tellLate(null, x.late, "", x.w);
  }
  function mxSay(w, status, field, msg, late) {
    if (!D || !ended(w, status)) return;
    if (state.screen !== "monthly" || mx.month !== w.month) return tellLate(null, late || msg, "", w);
    lateList = lateList.filter(x => x.key !== w.id); renderLate();
    mxClear(w); mx[field] = msg; mx.by = { w, late: late || msg };
  }
  const mxFail = msg => { mxClear(); mx.error = msg; renderMonthly(); };   // lỗi nhập, chưa gửi gì
  const mxBlank = cat => { mx.form = { cat, amount: "", note: "", reqId: newReqId() }; };
  function mxLeave() {
    mxClear(); mx.confirm = "";
    // Lần thêm ĐANG GỬI thì giữ nguyên bản chụp, mã lần ghi và nội dung ô: phản hồi về muộn vẫn là của đúng lần đó, không cấp mã mới.
    if (pend.mx && pend.mx.flying) return;
    pendClear("mx"); mxBlank(mx.form.cat);
  }
  function openMonthly(month) {
    if (!canSeeCost()) return show("today");
    // Mở lại màn hình chi phí tháng: lần thêm chưa rõ mà người dùng đã thấy rồi rời đi thì không còn (như bấm Đóng). Lần đang gửi, hoặc thành chưa rõ
    // lúc đang ở màn khác, thì ô thêm khóa lại đúng nội dung, đúng mã lần ghi đó.
    const sn = pend.mx && (pend.mx.flying || pend.mx.away) ? pend.mx : null;
    if (!sn) pendDrop("mx");
    const m0 = (sn && sn.ctx.month) || month || mx.month || L.monthShift(curMonth(), -1);
    // Mã lần ghi của ô thêm chi phí tháng: mới khi mở màn hình hoặc đổi tháng; giữ khi bấm thêm lại trong ô này.
    if (!sn && (m0 !== mx.month || !mx.form.reqId)) mx.form.reqId = newReqId();
    mx.month = m0;
    mxClear();
    if (sn && !sn.flying) { sn.away = false; mxSay(sn.w, "unknown", "error", t("pend.mxUnknown", mxOf(sn)), t("late.mxUnknown", mxOf(sn))); }
    mx.confirm = ""; mx.reason = ""; mx.showMissing = false; mx.showUnapproved = false;
    renderMonthly();
    loadFigures();
  }
  // Số liệu tháng chỉ dùng được khi đọc SAU lần ghi gần nhất của app (Codex 06f4f03..7b50231 lỗi 2): số cũ hơn thì không hiện, không cho chốt.
  const mxFig = () => mx.fig && mx.figMonth === mx.month && mx.figAt === wrote ? mx.fig : null;
  // Có lần ghi ở nơi khác (lưu đơn, hồ sơ khách) vừa xong trong lúc đang mở màn này: đọc lại số.
  function mxFresh() { if (state.screen === "monthly" && !mx.busy && mx.readAt !== wrote) loadFigures(); }
  async function loadFigures() {
    const m = mx.month, at = mx.readAt = wrote, my = mx.seq = (mx.seq || 0) + 1;   // chỉ lượt đọc mới nhất được đổi số và lời báo
    if (!mxFig()) mx.confirm = "";   // đang hỏi lại "Bấm lần nữa để chốt" theo số cũ thì hỏi lại từ đầu
    mx.loading = true; mx.readErr = null; keepFocus(renderMonthly);
    try {
      const f = await must(sb.rpc("hh86_so_lieu_thang", { p_month: m + "-01" }));
      if (my !== mx.seq) return;
      if (mx.month === m) { mx.fig = f; mx.figMonth = m; mx.figAt = at; }
    } catch (er) {
      if (er instanceof StaleSession || my !== mx.seq) return;
      mx.readErr = er; mx.fig = null;   // chưa đọc lại được thì không giữ số lần trước
    }
    mx.loading = false;
    if (state.screen === "monthly") keepFocus(renderMonthly);
  }
  function figuresHtml(f, closedRow) {
    const na = t("common.na"), v = x => x === null || x === undefined ? na : money(Number(x));
    const neg = x => x !== null && x !== undefined && Number(x) < 0 ? " loss-text" : "";
    return `<dl class="kv mx-fig">
        <dt>${t("pr.revenue")}</dt><dd class="money">${v(f.revenue)}</dd>
        ${f.ship_fee_income !== undefined ? `<dt>${t("pr.shipFee")} <span class="badge warn">${t("pr.taxPending")}</span></dt><dd class="money" data-mx-fee>${v(f.ship_fee_income)}</dd>` : ""}
        <dt>${t("pr.cost")}</dt><dd class="money">${v(f.cost)}</dd>
        <dt>${t("pr.gross")}</dt><dd class="money">${v(f.gross)}</dd>
        <dt>${t("pr.expenses")}</dt><dd class="money">${v(f.order_expenses)}</dd>
        ${Number(f.cancelled_lost_ship) + Number(f.cancelled_other_expenses) ? `<dt class="small muted">${t("pr.cancelledExp", { n: f.cancelled_orders })}</dt><dd class="money small muted">${v(Number(f.cancelled_lost_ship) + Number(f.cancelled_other_expenses))}</dd>` : ""}
        ${Number(f.return_shipping) ? `<dt class="small muted">${t("pr.returnShip")}</dt><dd class="money small muted">${v(f.return_shipping)}</dd>` : ""}
        ${Number(f.undone_lost_ship) ? `<dt class="small muted">${t("pr.undoneShip")}</dt><dd class="money small muted" data-mx-undone>${v(f.undone_lost_ship)}</dd>` : ""}
        ${Number(f.returned_discard) ? `<dt>${t("pr.discard")}</dt><dd class="money" data-mx-discard>${v(f.returned_discard)}</dd>` : ""}
        ${Number(f.damage_revenue) ? `<dt class="small muted">${t("pr.damageRev")}</dt><dd class="money small muted" data-mx-dmg>${v(f.damage_revenue)}</dd>` : ""}
        <dt>${t("pr.profit")}</dt><dd class="money${neg(f.profit_after)}">${v(f.profit_after)}</dd>
        <dt>${generalLabel()}</dt><dd class="money">${v(f.general_expenses)}</dd>
        ${!salaryHidden() && Number(f.salary_total) ? `<dt class="small muted">${t("mx.salaryOf")}</dt><dd class="money small muted">${v(f.salary_total)}</dd>` : ""}
        <dt><b>${netLabel()}</b></dt><dd class="money${neg(netOf(f))}" data-mx-net><b>${v(netOf(f))}</b></dd>
      </dl>
      <p class="small muted">${closedRow ? t("mx.figClosed", { at: tsText(closedRow.created_at) }) : t("mx.figDraft")}${Number(f.orders_count) >= 0 ? " · " + t("report.orders", { n: f.orders_count }) : ""}</p>
      ${Number(f.missing_cost_lines) ? `<p class="warning small">${t("cost.missingLines", { n: f.missing_cost_lines })}</p>` : ""}`;
  }
  // 3a: số hiện tại khác số đã chốt thì hiện vàng "đã thay đổi X đ sau khi chốt".
  function changedSinceClose(cur, row) {
    if (!cur || !row) return "";
    const a = netOf(row), b = netOf(cur), ck = salaryHidden() ? "mx.changedNs" : "mx.changed";
    if (a !== null && b !== null) return a === b ? "" : t(ck, { amount: (b - a > 0 ? "+" : "−") + money(Math.abs(b - a)), now: money(b) });
    if (a === null && b === null && Number(row.missing_cost_lines) === Number(cur.missing_cost_lines) && Number(row.revenue) === Number(cur.revenue)) return "";
    return a === b ? "" : t(ck + "Na", { now: b === null ? t("common.na") : money(b) });
  }
  function renderMonthly() {
    const pm = pend.mx || null;
    if (pm) { mx.month = pm.ctx.month; mx.form = { cat: pm.ctx.cat, amount: String(pm.ctx.amount), note: pm.ctx.note || "", reqId: pm.body.req_id }; }
    const m = mx.month, cur = curMonth(), g = L.monthGeneral(D, m), cs = L.closeState(D, m);
    const past = m < cur, canAdd = isOwner() && m <= cur && !cs.closed;
    const f = mxFig();
    const cats = (D.expCats || []).filter(c => c.is_active);
    const selCat = cats.find(c => String(c.id) === String(mx.form.cat)) || null;
    const items = g.byCat.map(x => `<li class="mx-cat" data-mx-cat="${x.cat.id}">
        <div class="row"><b>${esc(x.cat.name)}${x.cat.is_active ? "" : ` <span class="small muted">(${t("settings.hiddenTag")})</span>`}</b><b class="money">${money(x.total)}</b></div>
        <ul class="mx-items">${x.items.map(e => `<li class="small${Number(e.amount) < 0 ? " warn-text" : ""}"><span class="money">${money(Number(e.amount))}</span>${e.note ? " · " + esc(e.note) : ""}
          <span class="muted"> · ${esc(mxWho(e.created_by))} · ${e.created_at ? tsText(e.created_at) : t("approve.unknown")}</span></li>`).join("")}</ul></li>`).join("");
    const lc = cs.lastClose;
    const missingList = f && mx.showMissing ? `<ul class="mx-list" data-mx-missing-list>${f.missing_list.map(x => `<li class="small">${t("mx.missingItem", { no: x.order_no, customer: esc(x.customer), product: esc(x.product) })}${x.adjustment ? " · " + t("mx.fromAdj") : ""}${x.returned ? " · " + t("mx.fromReturned") : ""}</li>`).join("")}</ul>` : "";
    const unapprovedList = f && mx.showUnapproved ? `<ul class="mx-list" data-mx-unapproved-list>${f.unapproved_list.map(x => `<li class="small">${t("mx.unapprovedItem", { no: x.order_no, customer: esc(x.customer) })}</li>`).join("")}</ul>` : "";
    let closeBlock = "";
    if (!isOwner()) {
      // Kế toán chỉ xem: thấy cảnh báo thiếu giá vốn, chưa duyệt lãi; không chốt, không mở lại.
      const nm = f ? Number(f.missing_cost_lines) : 0, nu = f ? Number(f.unapproved_orders) : 0;
      closeBlock = `<p class="muted small" data-mx-viewonly>${t("mx.viewOnly")}</p>${!cs.closed && nm ? `<p class="warning small" data-mx-warn-missing>${t("mx.warnMissing", { n: nm })} <button type="button" class="link" data-mx-toggle="missing">${t(mx.showMissing ? "mx.hideList" : "mx.showList")}</button></p>${missingList}` : ""}
        ${!cs.closed && nu ? `<p class="warning small" data-mx-warn-unapproved>${t("mx.warnUnapproved", { n: nu })} <button type="button" class="link" data-mx-toggle="unapproved">${t(mx.showUnapproved ? "mx.hideList" : "mx.showList")}</button></p>${unapprovedList}` : ""}`;
    } else if (cs.closed) {
      closeBlock = `<label class="field"><span>${t("mx.reopenReason")}</span><input id="mx-reason" type="text" maxlength="500" value="${esc(mx.reason)}" placeholder="${esc(t("mx.reopenPh"))}"></label>
        <button type="button" class="${mx.confirm === "reopen" ? "primary" : "secondary"}" data-mx-reopen${mx.busy ? " disabled" : ""}>${t(mx.confirm === "reopen" ? "mx.reopenConfirm" : "mx.reopen", { month: monthLower(m) })}</button>`;
    } else if (!past) {
      closeBlock = `<p class="muted small">${t("mx.onlyPast")}</p>`;
    } else if (f) {
      const nm = Number(f.missing_cost_lines), nu = Number(f.unapproved_orders);
      closeBlock = `${nm ? `<p class="warning small" data-mx-warn-missing>${t("mx.warnMissing", { n: nm })} <button type="button" class="link" data-mx-toggle="missing">${t(mx.showMissing ? "mx.hideList" : "mx.showList")}</button></p>${missingList}` : ""}
        ${nu ? `<p class="warning small" data-mx-warn-unapproved>${t("mx.warnUnapproved", { n: nu })} <button type="button" class="link" data-mx-toggle="unapproved">${t(mx.showUnapproved ? "mx.hideList" : "mx.showList")}</button></p>${unapprovedList}` : ""}
        ${nm || nu ? `<p class="small">${t("mx.warnSaved")}</p>` : ""}
        <button type="button" class="${mx.confirm === "close" ? "primary" : "secondary"}" data-mx-close${mx.busy || mx.loading || staleData ? " disabled" : ""}>${t(mx.confirm === "close" ? "mx.closeConfirm" : "mx.close", { month: monthLower(m) })}</button>`;
    }
    $("monthly-body").innerHTML = `
      <div class="period-nav">
        <button type="button" class="link" data-mx-month="${L.monthShift(m, -1)}"${pm ? " disabled" : ""}>${t("report.prev")}</button>
        <b id="mx-label">${monthLabel(m)}</b>
        <button type="button" class="link" data-mx-month="${L.monthShift(m, 1)}"${m >= cur || pm ? " disabled" : ""}>${t("report.next")}</button>
      </div>
      <p class="mx-status ${cs.closed ? "closed" : "open"}" data-mx-status>${cs.closed
        ? t("mx.statusClosed", { at: tsText(cs.last.created_at), who: esc(mxWho(cs.last.created_by)) })
        : t(cs.last ? "mx.statusReopened" : "mx.statusOpen")}</p>
      ${mx.notice ? `<p class="notice" role="status">${esc(mx.notice)}</p>` : ""}
      ${mx.error ? `<p class="error small" role="alert">${esc(mx.error)}</p>` : ""}
      ${readErrHtml("mx.figFailed", mx.readErr, mx.error)}
      <section class="block" id="mx-general">
        <div class="block-title">${t("mx.generalTitle")}</div>
        <p class="muted small">${t(salaryHidden() ? "mx.generalHintNs" : "mx.generalHint")}</p>
        ${g.count ? `<ul class="mx-cats">${items}</ul>
          ${g.hasSalary ? `<div class="row mx-salary" data-mx-salary><span>${t("mx.salaryTotal")}</span><b class="money">${money(g.salary)}</b></div>` : ""}
          <div class="row grand" data-mx-total><span>${t(salaryHidden() ? "mx.generalTotalNs" : "mx.generalTotal")}</span><b class="money">${money(g.total)}</b></div>`
          : `<p class="muted small">${t("mx.noGeneral")}</p>`}
        ${canAdd || pm ? `<div class="mx-add">
          <select id="mx-cat" aria-label="${esc(t("mx.cat"))}"><option value="">${t("mx.pickCat")}</option>${cats.map(c => `<option value="${c.id}"${String(c.id) === String(mx.form.cat) ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
          <input id="mx-amount" type="number" inputmode="numeric" step="1000" value="${esc(mx.form.amount)}" placeholder="${esc(t("mx.amountPh"))}" aria-label="${esc(t("mx.amount"))}">
          <input id="mx-note" type="text" maxlength="500" value="${esc(mx.form.note)}" placeholder="${esc(t(selCat && selCat.note_required ? "mx.notePhRequired" : "mx.notePh"))}" aria-label="${esc(t("mx.note"))}">
          <button type="button" class="primary" data-mx-add${mx.busy ? " disabled" : ""}>${t("mx.add")}</button></div>
          <p class="muted small">${t("mx.addHint")}</p>`
          : cs.closed && isOwner() ? `<p class="muted small">${t("mx.closedNoAdd")}</p>` : ""}
      </section>
      <section class="block" id="mx-figures">
        <div class="block-title">${t("mx.figTitle")}</div>
        ${cs.closed && lc ? `${figuresHtml(lc, lc)}${f && changedSinceClose(f, lc) ? `<p class="warning small" data-mx-changed>${changedSinceClose(f, lc)}</p>` : ""}`
          : f ? figuresHtml(f, null) : `<p class="muted small">${t(mx.loading ? "mx.loading" : "mx.noFig")}</p>`}
      </section>
      <section class="block" id="mx-close">
        <div class="block-title">${t("mx.closeTitle")}</div>
        ${closeBlock}
        ${cs.hist.length ? `<ol class="mx-hist" data-mx-hist>${cs.hist.map(h => `<li class="small">${t(h.action === "close" ? (salaryHidden() ? "mx.histCloseNs" : "mx.histClose") : "mx.histReopen",
          { at: tsText(h.created_at), who: esc(mxWho(h.created_by)), net: netOf(h) === null ? t("common.na") : money(netOf(h)), reason: esc(h.reason || "") })}
          ${h.action === "close" && (h.missing_cost_lines || h.unapproved_orders) ? " · " + t("mx.histWarn", { m: h.missing_cost_lines || 0, u: h.unapproved_orders || 0 }) : ""}</li>`).join("")}</ol>` : ""}
      </section>`; moneyIn("monthly-body");
    if (pm) { const add = $("monthly-body").querySelector(".mx-add"); if (add) pendLock(add, pm, mx.busy, add.firstElementChild); }
  }
  // Thêm chi phí tháng (Codex 2316084..0785853 lỗi 1, 6): chưa rõ thì ô thêm khóa cứng ở đúng tháng, chỉ còn hai nút của thanh khóa.
  const mxOf = snap => ({ cat: snap.ctx.catName, amount: money(snap.ctx.amount) });
  PEND.mx = {
    show() { show("monthly"); },
    async run(snap, resend) {
      const v = mxOf(snap), w = snap.w = mxSent(snap.ctx.month, t("late.what.mxAdd", v), snap.body.req_id), late = t("late.mxUnknown", v);
      mx.busy = true; mxClear(w); renderMonthly();
      try {
        await pendSend(snap, resend);
        mxBlank(snap.ctx.cat);
        await reloadAll();
        mxSay(w, "ok", "notice", t("mx.added", v));
      } catch (er) {
        if (er instanceof StaleSession) return;
        if (pend.mx === snap) {
          snap.away = state.screen !== "monthly";
          mxSay(w, "unknown", "error", resend ? t("pend.stillUnknown") : t("pend.mxUnknown", v), late);
          reloadAll({ status: "unknown", error: er }).then(() => { if (state.screen === "monthly") { renderMonthly(); loadFigures(); } });
        } else if (er && er.hh86DupNo) {
          // "Không ghi": dọn ô thêm (không giữ số để bấm thêm lại), báo rõ là người dùng đã chọn không ghi.
          mxBlank(snap.ctx.cat);
          mxSay(w, "failed", "notice", er.message);
        } else if (unsure(er)) { mxBlank(snap.ctx.cat); mxSay(w, "unknown", "error", late); }   // bản chụp đã bị bỏ: không bao giờ bảo thử lại khi chưa rõ
        else {
          if (state.screen === "monthly") mx.form.reqId = newReqId(); else mxBlank(snap.ctx.cat);
          mxSay(w, "failed", "error", reason(er), t("late.mxFailed", Object.assign({ reason: reason(er) }, v)));
        }
      }
      mx.busy = false; mx.confirm = "";
      if (D && state.screen === "monthly") { renderMonthly(); loadFigures(); }
    },
    async close(snap) {
      const w = snap.w, m = snap.ctx.month;
      pendClear("mx"); mxBlank(mx.form.cat);
      // Chỉ bỏ lời báo của đúng lần thêm này; lời báo của việc khác (Chốt tháng, Mở lại tháng) còn nguyên (Codex 06f4f03..7b50231 lỗi 6).
      if (!mx.by || (w && mx.by.w.id === w.id)) mxClear(w);
      const fresh = await reloadAll({ text: t("write.unknown") }), here = state.screen === "monthly" && mx.month === m;
      if (!fresh && w && (!here || mx.by)) tellLate(null, t("late.mxUnknown", mxOf(snap)), "", w);
      else if (!fresh) mx.error = t("write.unknown");
      else if (here && !mx.notice) mx.notice = t("pend.mxCheck");
      if (state.screen === "monthly") { renderMonthly(); loadFigures(); }
    },
  };
  // Ngay trước lệnh chốt: đọc lại số liệu tháng. Lần ghi app đã nhận 504 vẫn có thể hoàn tất sau lượt đọc trước, app không biết được bằng wrote
  // (Codex 7b50231..5c95a8b lỗi N1). Số khác số đang hiện, hoặc không đọc được: ném lỗi, chưa gửi lệnh chốt nào.
  const moneyNa = v => v === null || v === undefined ? t("common.na") : money(v);
  const figKey = f => JSON.stringify(Object.keys(f).sort().filter(k => f[k] === null || typeof f[k] !== "object").map(k => [k, f[k]]));
  async function figStill(m, shown) {
    const at = wrote; let f;
    try { f = await must(sb.rpc("hh86_so_lieu_thang", { p_month: m + "-01" })); }
    catch (er) { if (er instanceof StaleSession) throw er; f = null; }
    if (!f || typeof f !== "object") throw userErr("mx.closeUnread");
    if (wrote === at && figKey(f) === figKey(shown)) return;
    const moved = userErr(f.net === shown.net ? "mx.closeMoved" : "mx.closeMovedNet", { was: moneyNa(shown.net), now: moneyNa(f.net) });
    await reloadAll({ text: moved.message });   // chưa gửi lệnh chốt nào: tải lại hỏng thì vẫn phải nói "Chưa chốt", không nói "Đã ghi" (soát 438455e..2a2a7d6 lỗi 1)
    throw moved;
  }
  async function onMonthlyClick(e) {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    if (pend.mx && (b.dataset.mxMonth || b.hasAttribute("data-mx-add"))) return;   // ô thêm đang khóa: không đổi tháng, không thêm mới
    if (b.dataset.mxMonth) { mx.month = b.dataset.mxMonth; mx.form.reqId = newReqId(); mx.fig = null; mx.figMonth = null; return openMonthly(mx.month); }
    if (b.dataset.mxToggle) { const k = b.dataset.mxToggle === "missing" ? "showMissing" : "showUnapproved"; mx[k] = !mx[k]; return renderMonthly(); }
    const run = async (fn, okText, what) => {
      const w = mxSent(mx.month, what);
      mx.busy = true; mxClear(w); renderMonthly();
      try { const txt = await fn(); await reloadAll(); mxSay(w, "ok", "notice", txt || okText); }
      catch (er) {
        if (er instanceof StaleSession) return;
        const msg = er && er.hh86 ? er.message : unsure(er) ? t("write.unknown") : reason(er);
        mxSay(w, unsure(er) ? "unknown" : "failed", "error", msg, t("late.mxDid", { what, msg }));
        if (unsure(er)) { if (state.screen === "monthly") renderMonthly(); await reloadAll({ status: "unknown", error: er }); if (!D) return; }
      }
      mx.busy = false; mx.confirm = "";
      if (D && state.screen === "monthly") { renderMonthly(); loadFigures(); }
    };
    if (b.hasAttribute("data-mx-add")) {
      const cat = (D.expCats || []).find(c => String(c.id) === String(mx.form.cat));
      const amount = Number(mx.form.amount), note = mx.form.note.trim();
      if (!cat) return mxFail(t("mx.needCat"));
      if (!Number.isInteger(amount) || amount === 0) return mxFail(t("mx.needAmount"));
      if (moneyStop($("mx-amount"))) return;
      if ((amount < 0 || cat.note_required) && !note) return mxFail(t(amount < 0 ? "mx.needNoteAdjust" : "mx.needNoteCat", { cat: cat.name }));
      return PEND.mx.run({ key: "mx", dlg: "mx", kind: "insert", table: "monthly_expenses", sel: "id",
        body: { month: mx.month + "-01", category_id: cat.id, amount, note: note || null, req_id: mx.form.reqId },
        scope: { month: mx.month, cat: cat.id },
        ctx: { month: mx.month, cat: cat.id, catName: cat.name, amount, note }, title: t("pend.kind.mx", { cat: cat.name, amount: money(amount) }),
        view: [["pend.v.month", monthLabel(mx.month)], ["pend.v.cat", cat.name], ["pend.v.amount", money(amount)]].concat(note ? [["pend.v.note", note]] : []) }, false);
    }
    if (b.hasAttribute("data-mx-close")) {
      if (!mxFig() || staleData) return loadFigures();   // có lần ghi vừa xong, số trên màn đã cũ: đọc lại, không chốt theo số đó
      if (mx.confirm !== "close") { mx.confirm = "close"; return renderMonthly(); }
      const m = mx.month, shown = mxFig();
      return run(async () => {
        await figStill(m, shown);
        const r = await mustW(sb.from("month_closes").insert({ month: m + "-01", action: "close" }).select("id, net").single(), ["id"]);
        // Có thay đổi lọt vào đúng lúc chốt: máy chủ đã lưu số khác số vừa xem thì nói ra, không im lặng.
        return r.net !== undefined && r.net !== shown.net ? t("mx.closedMoved", { month: monthLower(m), was: moneyNa(shown.net), now: moneyNa(r.net) }) : "";
      },
        t("mx.closed", { month: monthLower(mx.month) }), t("late.what.mxClose"));
    }
    if (b.hasAttribute("data-mx-reopen")) {
      if (!mx.reason.trim()) return mxFail(t("mx.needReason"));
      if (mx.confirm !== "reopen") { mx.confirm = "reopen"; return renderMonthly(); }
      const r = mx.reason.trim();
      return run(async () => { await mustW(sb.from("month_closes").insert({ month: mx.month + "-01", action: "reopen", reason: r }).select("id").single()); mx.reason = ""; },
        t("mx.reopened", { month: monthLower(mx.month) }), t("late.what.mxReopen"));
    }
  }

  // ---------- Phần 4: màn Đối chiếu theo tuần (chủ, kế toán) ----------
  // Tuần: thứ Hai đến Chủ nhật. Tiền theo app: khoản thu đã xác nhận, tách trả nợ và tiền cọc (máy chủ tính).
  const rc = { anchor: null, app: null, ncc: [], error: "", notice: "", busy: false, loading: false };
  const weekOf = a => L.rangeOf("week", a);
  // Lời báo của lần lưu nằm tại màn khi đang mở đúng tuần đó; đã rời màn hoặc đổi tuần thì lên thanh, ghi rõ tuần nào. Bỏ hay thay lời báo tại màn
  // phải qua rcClear: lời "chưa rõ" chuyển lên thanh, không mất (chủ: "Sửa luôn", 23/12/2026; cùng cách với Chi phí tháng).
  function rcClear() {
    const x = rc.by; rc.by = null; rc.error = ""; rc.notice = "";
    if (x && x.w.status === "unknown") tellLate(null, x.msg, "", x.w);
  }
  function rcSay(w, status, msg) {
    if (!D || !ended(w, status)) return;
    if (state.screen !== "recon" || weekOf(rc.anchor)[0] !== w.week) return tellLate(null, msg, "", w);
    rcClear(); rc[status === "ok" ? "notice" : "error"] = msg; rc.by = { w, msg };
  }
  async function openRecon() {
    if (!canRecon()) { show("report"); return; }
    if (!rc.anchor) rc.anchor = D.today;
    rcClear(); rc.opens = (rc.opens || 0) + 1;
    rc.app = null; rc.loading = true;
    renderRecon();
    await loadReconApp();
  }
  // Số tuần của app cũ hơn lần ghi vừa xong: đọc lại, giữ nguyên những gì đang gõ (rc.draft, theo tuần).
  function rcFresh() { if (state.screen === "recon" && !rc.busy && rc.readAt !== wrote) loadReconApp(true); }
  async function loadReconApp(keep) {
    const my = rc.seq = (rc.seq || 0) + 1, at = rc.readAt = wrote; rc.readErr = null;   // chỉ lượt đọc mới nhất được đổi số và lời báo
    rc.reading = true; if ($("rc-save")) $("rc-save").disabled = true;   // đang đọc lại tổng: chưa cho lưu theo tổng cũ
    try {
      const rows = await must(sb.rpc("hh86_tien_tuan", { ws: weekOf(rc.anchor)[0] }));
      if (my !== rc.seq) return;
      const r = (Array.isArray(rows) ? rows[0] : rows) || {};
      rc.ncc = r.supplier_rows || [];   // các lần trả NCC trong tuần: cùng một lần đọc với hai tổng, nên luôn cộng khớp (Codex mục 6)
      rc.app = { payT: Number(r.pay_transfer) || 0, payC: Number(r.pay_cash) || 0, depT: Number(r.deposit_transfer) || 0, depC: Number(r.deposit_cash) || 0,
        refT: Number(r.refund_transfer) || 0, refC: Number(r.refund_cash) || 0,
        shipT: Number(r.ship_transfer) || 0, shipC: Number(r.ship_cash) || 0,
        nccT: Number(r.supplier_transfer) || 0, nccC: Number(r.supplier_cash) || 0 };
      rc.appAt = at;
    } catch (er) { if (er instanceof StaleSession || my !== rc.seq) return; rc.readErr = er; rc.app = null; }   // chưa đọc lại được thì không giữ số lần trước
    rc.loading = rc.reading = false;
    if (keep) reconDraft();
    keepFocus(renderRecon);
  }
  // Chữ đang gõ ở ô đối chiếu: vẽ lại màn thì điền lại y nguyên.
  function reconDraft() {
    if ($("rc-form")) rc.draft = { ws: weekOf(rc.anchor)[0], v: ["rc-transfer", "rc-cash", "rc-note"].map(k => moneyBad($(k)) ? nativeValue.get.call($(k)) : $(k).value) };
  }
  // Dữ liệu chung vừa tải lại: danh sách khoản thu, lần đối chiếu gần nhất phải theo số mới (Codex 7b50231..5c95a8b lỗi L1), không chỉ phần số dư khách.
  // Tổng tiền theo app cũng đọc lại: khoản thu hoàn tất muộn sau 504 mà chỉ danh sách có số mới thì tổng và chênh lệch là số cũ (soát 438455e..2a2a7d6 lỗi 3).
  // Đang lưu đối chiếu thì không: lần lưu tự đọc lại một lần khi xong.
  function reconAgain() { reconDraft(); renderRecon(); if (!rc.busy) loadReconApp(true); }
  function weekPayments(from, to) {
    return (D.payments || []).filter(p => p.status === "confirmed" && p.paid_on >= from && p.paid_on <= to)
      .sort((a, b) => a.paid_on.localeCompare(b.paid_on));
  }
  // Lệch của một lần đối chiếu đã lưu: theo số máy chủ chụp lúc ghi, không theo số app đang hiện.
  const checkDiff = x => { const n = k => Number(x[k] || 0);
    return { t: n("transfer_actual") - (n("pay_transfer_app") + n("deposit_transfer_app") - n("refund_transfer_app") - n("ship_transfer_app") - n("supplier_transfer_app")),
      c: n("cash_actual") - (n("pay_cash_app") + n("deposit_cash_app") - n("refund_cash_app") - n("ship_cash_app") - n("supplier_cash_app")) }; };
  function reconDiff() {
    const a = rc.app; if (!a || !$("rc-transfer")) return null;
    const tr = $("rc-transfer").value, ca = $("rc-cash").value;
    if (tr === "" || ca === "") return null;
    return { t: Math.round(Number(tr)) - (a.payT + a.depT - a.refT - a.shipT - a.nccT), c: Math.round(Number(ca)) - (a.payC + a.depC - a.refC - a.shipC - a.nccC) };
  }
  function diffText(d) {
    if (!d) return "";
    const one = (label, v) => label + ": " + (v === 0 ? t("recon.match") : t("recon.diff", { amount: (v > 0 ? "+" : "−") + money(Math.abs(v)) }));
    return one(t("recon.transferShort"), d.t) + " · " + one(t("recon.cashShort"), d.c);
  }
  function renderRecon() {
    const [from, to] = weekOf(rc.anchor);
    $("rc-label").textContent = t("report.label.week", { from: fmtDate(from).slice(0, 5), to: fmtDate(to) });
    $("rc-next").disabled = to >= D.today;
    const a = rc.app, checks = (D.cashChecks || []).filter(x => x.week_start === from);
    const last = checks[0];
    let cash;
    if (rc.loading) cash = `<p class="muted">${t("recon.loading")}</p>`;
    else if (!a) cash = (rc.error ? `<p class="error small" role="alert">${esc(rc.error)}</p>` : "") + readErrHtml("recon.loadFailed", rc.readErr, rc.error)
      + (rc.notice ? `<p class="notice" role="status">${esc(rc.notice)}</p>` : "");   // đã lưu mà lượt đọc lại hỏng: vẫn báo đã lưu (lỗi L3)
    else {
      // Tiền hoàn cho khách và cước gửi/hoàn HH86 trả nhà xe (07/12/2026) là tiền ra: số theo app = tiền vào − tiền hoàn − cước.
      // Trả NCC (22/12/2026, N3) cũng là tiền ra, đã trừ tiền NCC trả lại nên có thể âm (tiền vào).
      const sumT = a.payT + a.depT - a.refT - a.shipT - a.nccT, sumC = a.payC + a.depC - a.refC - a.shipC - a.nccC;
      let lastTxt = `<p class="muted small">${t("recon.notYet")}</p>`;
      if (last) {
        const { t: dT, c: dC } = checkDiff(last);
        const changed = Number(last.pay_transfer_app) !== a.payT || Number(last.pay_cash_app) !== a.payC
          || Number(last.deposit_transfer_app) !== a.depT || Number(last.deposit_cash_app) !== a.depC
          || Number(last.refund_transfer_app || 0) !== a.refT || Number(last.refund_cash_app || 0) !== a.refC
          || Number(last.ship_transfer_app || 0) !== a.shipT || Number(last.ship_cash_app || 0) !== a.shipC
          || Number(last.supplier_transfer_app || 0) !== a.nccT || Number(last.supplier_cash_app || 0) !== a.nccC;
        const at = vnParts(last.created_at);
        lastTxt = `<div class="rc-last ${dT || dC ? "bad" : "ok"}"><div class="small"><b>${t("recon.lastTitle")}</b> · ${t("recon.savedAt", { at: at.hm + " " + fmtDate(at.date), by: whoName(last.created_by) })}</div>
          <div class="small">${t("recon.lastActual", { tr: money(Number(last.transfer_actual)), ca: money(Number(last.cash_actual)) })}</div>
          <div class="small">${esc(diffText({ t: dT, c: dC }))}${last.note ? " · " + esc(last.note) : ""}</div>
          ${changed ? `<div class="small warn-text">${t("recon.changed")}</div>` : ""}
          ${checks.length > 1 ? `<div class="small muted">${t("recon.earlier", { n: checks.length - 1 })}</div>` : ""}</div>`;
      }
      const list = weekPayments(from, to);
      const refs = (D.refunds || []).filter(f => f.status === "approved" && f.refunded_on >= from && f.refunded_on <= to)
        .sort((x, y) => x.refunded_on.localeCompare(y.refunded_on));
      const ships = (D.shippings || []).filter(s => !s.voided_at && s.amount !== null && s.recorded_on >= from && s.recorded_on <= to)
        .sort((x, y) => x.recorded_on.localeCompare(y.recorded_on));
      cash = `<dl class="kv rc-kv">
          <dt>${t("recon.payTransfer")}</dt><dd class="money">${money(a.payT)}</dd>
          <dt>${t("recon.depTransfer")}</dt><dd class="money">${money(a.depT)}</dd>
          <dt>${t("recon.refTransfer")}</dt><dd class="money" data-rc-reft>−${money(a.refT)}</dd>
          <dt>${t("recon.shipTransfer")}</dt><dd class="money" data-rc-shipt>−${money(a.shipT)}</dd>
          <dt>${t("recon.nccTransfer")}</dt><dd class="money" data-rc-ncct>${nccSigned(-a.nccT)}</dd>
          <dt><b>${t("recon.transferApp")}</b></dt><dd class="money" id="rc-sum-t"><b>${money(sumT)}</b></dd>
          <dt>${t("recon.payCash")}</dt><dd class="money">${money(a.payC)}</dd>
          <dt>${t("recon.depCash")}</dt><dd class="money">${money(a.depC)}</dd>
          <dt>${t("recon.refCash")}</dt><dd class="money" data-rc-refc>−${money(a.refC)}</dd>
          <dt>${t("recon.shipCash")}</dt><dd class="money" data-rc-shipc>−${money(a.shipC)}</dd>
          <dt>${t("recon.nccCash")}</dt><dd class="money" data-rc-nccc>${nccSigned(-a.nccC)}</dd>
          <dt><b>${t("recon.cashApp")}</b></dt><dd class="money" id="rc-sum-c"><b>${money(sumC)}</b></dd>
        </dl>
        <details class="rc-list" data-rc-list="pay"><summary>${t("recon.listTitle", { n: list.length })}</summary>
          <ul class="pay-list">${list.length ? list.map(p => { const c = findCustomer(p.customer_id);
            return `<li><span>${fmtDate(p.paid_on)} · ${esc(c ? c.name : t("common.na"))} · ${t("pay.method." + p.method)}${p.is_deposit ? " · " + t("dep.label") : ""}</span><b class="money">${money(Number(p.amount))}</b></li>`; }).join("")
            : `<li class="muted small">${t("recon.listEmpty")}</li>`}</ul></details>
        ${refs.length ? `<details class="rc-list" data-rc-list="ref" data-rc-refunds><summary>${t("recon.refundListTitle", { n: refs.length })}</summary>
          <ul class="pay-list">${refs.map(f => { const c = findCustomer(f.customer_id);
            return `<li class="refund"><span>${fmtDate(f.refunded_on)} · ${esc(c ? c.name : t("common.na"))} · ${t("pay.method." + f.method)} · ${esc(f.kind === "deposit" ? t("refund.fromDepositShort") : t("refund.fromCredit"))}</span><b class="money">−${money(Number(f.amount))}</b></li>`; }).join("")}</ul></details>` : ""}
        ${ships.length ? `<details class="rc-list" data-rc-list="ship" data-rc-ships><summary>${t("recon.shipListTitle", { n: ships.length })}</summary>
          <ul class="pay-list">${ships.map(x => { const c = findCustomer(x.customer_id), no = orderNoOf(x.order_id);
            return `<li class="refund"><span>${fmtDate(x.recorded_on)} · ${esc(c ? c.name : t("common.na"))} · ${t("history.order", { no: no === null ? t("common.na") : no })} · ${t("ship.case." + x.payer_case)} · ${t("pay.method." + x.method)}</span><b class="money">−${money(Number(x.amount))}</b></li>`; }).join("")}</ul></details>` : ""}
        ${rc.ncc.length ? `<details class="rc-list" data-rc-list="ncc" data-rc-ncc><summary>${t("recon.nccListTitle", { n: rc.ncc.length })}</summary>
          <ul class="pay-list">${rc.ncc.map(m => `<li class="refund"><span>${fmtDate(m.moved_on)} · ${esc(m.name || t("common.na"))} · ${t("ncc.k." + m.kind)} · ${t("pay.method." + m.method)}</span><b class="money">${nccSigned(Number(m.amount))}</b></li>`).join("")}</ul></details>` : ""}
        <form id="rc-form" novalidate>
          <label class="field"><span>${t("recon.bank")}</span><input id="rc-transfer" type="number" inputmode="numeric" step="1000"></label>
          <label class="field"><span>${t("recon.cashReal")}</span><input id="rc-cash" type="number" inputmode="numeric" step="1000"></label>
          <p id="rc-diff" class="small"></p>
          <label class="field"><span>${t("recon.note")}</span><input id="rc-note" type="text" maxlength="1000" autocomplete="off"></label>
          <p class="muted small">${t("recon.hint")}</p>
          ${rc.error ? `<p class="error small" role="alert">${esc(rc.error)}</p>` : ""}
          ${readErrHtml("recon.loadFailed", rc.readErr, rc.error)}
          ${rc.notice ? `<p class="notice" role="status">${esc(rc.notice)}</p>` : ""}
          <button type="submit" class="primary big" id="rc-save"${rc.busy || rc.reading ? " disabled" : ""}>${t("recon.save")}</button>
        </form>${lastTxt}`;
    }
    const open = [...$("rc-cash-body").querySelectorAll("details[open]")].map(x => x.dataset.rcList);   // danh sách đang mở thì vẽ lại vẫn mở
    $("rc-cash-body").innerHTML = cash; moneyIn("rc-cash-body");
    $("rc-cash-body").querySelectorAll("details").forEach(x => { x.open = open.includes(x.dataset.rcList); });
    if (rc.busy && rc.saving === from) reconLock();
    if (rc.draft && rc.draft.ws === from && $("rc-form")) {
      [$("rc-transfer").value, $("rc-cash").value, $("rc-note").value] = rc.draft.v; rc.draft = null;
      $("rc-diff").textContent = diffText(reconDiff());
    }
    renderReconBalance();
  }
  // Đang lưu: số gửi đi đã chốt, chữ gõ thêm sẽ mất khi lưu xong. Khóa ô tới khi có trả lời (27/12/2026, C3).
  // Đổi sang tuần khác thì ô của tuần đó vẫn nhập được (chỉ nút Lưu chờ).
  function reconLock() { const f = $("rc-form"); if (f) f.querySelectorAll("input, button").forEach(el => { el.disabled = true; }); }
  function renderReconBalance() {
    // Số dư với khách: Cần xử lý trước, rồi mọi khách đang nợ.
    const bad = mismatchList();
    const debtors = D.customers.filter(c => c.debt > 0).sort((x, y) => y.debt - x.debt);
    $("rc-balance-body").innerHTML = `
      <div class="block-title">${t("recon.badTitle", { n: bad.length })}</div>
      ${bad.length ? `<ul class="tasks">${bad.map(({ x, c }) => `<li class="task bad"><div class="task-main" data-rcust="${esc(c.id)}" tabindex="0">
          <div class="task-top"><span class="card-name">${esc(c.name)}</span><b class="money">${money(c.debt)}</b></div>
          <div class="small">${esc(checkText(x))}</div></div></li>`).join("")}</ul>` : `<p class="muted small">${t("recon.badEmpty")}</p>`}
      <div class="block-title section">${t("recon.debtTitle")}</div>
      <p class="muted small">${t("recon.debtHint")}</p>
      <ul class="tasks">${debtors.map(c => `<li class="task"><div class="task-main" data-rcust="${esc(c.id)}" tabindex="0">
          <div class="task-top"><span class="card-name">${esc(c.name)}</span><b class="money">${money(c.debt)}</b></div>
          <div class="small">${esc(checkText(D.lastCheck[c.id]))}</div></div></li>`).join("") || `<li class="muted small">${t("recon.noDebt")}</li>`}</ul>`;
  }
  // Lời báo sau khi lưu tính từ chính dòng máy chủ vừa ghi (máy chủ tự tính lại tiền theo app lúc ghi), không theo chênh lệch app tính trước khi gửi
  // (Codex 7b50231..5c95a8b lỗi N2). d: chênh lệch người dùng thấy lúc bấm Lưu.
  const CHECK_COLS = ["transfer_actual", "cash_actual"].concat(...["pay", "deposit", "refund", "ship", "supplier"].map(k => [k + "_transfer_app", k + "_cash_app"]));
  function savedText(r, d) {
    if (CHECK_COLS.some(k => !Number.isSafeInteger(r[k]))) return t("recon.savedUnread");
    const s = checkDiff(r);   // gồm cả Trả NCC (N3)
    if (s.t !== d.t || s.c !== d.c) return t(s.t || s.c ? "recon.savedMovedBad" : "recon.savedMoved", { diff: diffText(s) });
    return t(s.t || s.c ? "recon.savedBad" : "recon.saved");
  }
  async function submitRecon(e) {
    e.preventDefault();
    if (rc.busy || rc.reading) return;   // lần lưu trước chưa xong thì không gửi thêm: mỗi lần gửi là một dòng mới (Antigravity 9cd7d82 lỗi 3)
    if (moneyStop($("rc-form"))) return;
    if (rc.appAt !== wrote) return loadReconApp(true);   // chênh lệch đang hiện tính theo số cũ: đọc lại, chờ bấm lại
    const [from] = weekOf(rc.anchor), d = reconDiff(), note = $("rc-note").value.trim();
    const keep = () => { const v = [$("rc-transfer").value, $("rc-cash").value, $("rc-note").value]; return () => { renderRecon(); if ($("rc-transfer")) { [$("rc-transfer").value, $("rc-cash").value, $("rc-note").value] = v; $("rc-diff").textContent = diffText(reconDiff()); } }; };
    rcClear();
    if (!d) { rc.error = t("recon.needBoth"); keep()(); return; }
    if ((d.t || d.c) && !note) { rc.error = t("recon.needNote"); keep()(); return; }
    rc.busy = true; rc.saving = from; reconLock();
    let kept = false;   // chưa ghi được, hoặc chưa rõ: giữ nguyên chữ đang gõ để xem lại, lưu lại
    const w = Object.assign(sent("rc:" + newReqId(), ""), { week: from, who: t("late.whoRecon", { name: $("rc-label").textContent }) });
    const opens = rc.opens, still = () => state.screen === "recon" && rc.opens === opens;   // còn ở đúng lần mở đó: chưa rời màn, chưa đổi tuần
    try {
      const cols = "id, " + CHECK_COLS.join(", ");
      const r = await addOnce("cash_checks:" + from, "cash_checks", { week_start: from, transfer_actual: Math.round(Number($("rc-transfer").value)),
        cash_actual: Math.round(Number($("rc-cash").value)), note: note || null }, cols, ["id"], cols + ", week_start, note");
      await reloadAll();
      rcSay(w, "ok", savedText(r, d));
    } catch (er) {
      if (er instanceof StaleSession) return;
      kept = true;
      rcSay(w, unsure(er) ? "unknown" : "failed", failText("recon.failed", er));
      if (unsure(er) || isLost(er)) { if (still()) { reconDraft(); renderRecon(); } await reloadAll(unsure(er) ? { status: "unknown", error: er } : undefined); if (!D) return; }
    }
    rc.busy = false;
    if (state.screen === "recon") await loadReconApp(kept || !still());   // chưa lưu được, đã đổi tuần, hoặc rời rồi quay lại: giữ những gì đang gõ
  }

  // ---------- Phần 4: màn Cài đặt (chỉ chủ; máy chủ cũng chặn) ----------
  // Đổi giá là thêm dòng giá mới, dùng ngay từ lúc lưu; đơn cũ giữ giá đã lưu. Mọi thay đổi có nhật ký.
  const st = { notice: {}, error: {}, by: {} };
  // Lời báo nằm ở đúng phần của màn; đã rời màn thì lên thanh, ghi rõ phần nào. Bỏ lời báo tại màn phải qua stClear: lời "chưa rõ" chuyển lên thanh.
  const ST_NAME = { money: "settings.money", shop: "settings.shop", prices: "settings.prices", costs: "settings.costs", groups: "settings.groups", products: "settings.products", ecats: "ecat.title" };
  const stSent = sec => Object.assign(sent("cd:" + newReqId(), ""), { who: t("late.whoSet", { name: t(ST_NAME[sec]) }) });
  function stClear() {
    const by = st.by; st.by = {}; st.notice = {}; st.error = {};
    Object.values(by).forEach(x => { if (x && x.w.status === "unknown") tellLate(null, x.msg, "", x.w); });
  }
  // w: lần gửi (stSent) và kết quả của nó; không có w là lỗi nhập, chưa gửi gì.
  function setMsg(sec, ok, text, w, status) {
    if (w) {
      if (!D || !ended(w, status || (ok ? "ok" : "failed"))) return;
      if (state.screen !== "settings") return tellLate(null, text, "", w);
      const x = st.by[sec]; if (x && x.w !== w && x.w.status === "unknown") tellLate(null, x.msg, "", x.w);
      st.by[sec] = { w, msg: text };
    }
    st.notice[sec] = ok ? text : ""; st.error[sec] = ok ? "" : text;
  }
  function msgHtml(sec) {
    return (st.error[sec] ? `<p class="error small" role="alert">${esc(st.error[sec])}</p>` : "")
      + (st.notice[sec] ? `<p class="notice" role="status">${esc(st.notice[sec])}</p>` : "");
  }
  function renderSettings() {
    if (!me || me.role !== "owner") { show("report"); return; }
    const S = D.raw.settings, groups = D.raw.groups, products = D.raw.products.slice().sort((a, b) => a.sku.localeCompare(b.sku));
    // Soát chéo mục 12A: loại đã có khoản chi thì không đổi được dấu "Nhóm Lương" (máy chủ cũng chặn).
    const usedCat = new Set((D.monthlyExp || []).map(e => String(e.category_id)));
    // Giá sỉ: dùng chung cho mọi nhóm đang dùng, trừ Khách lẻ. Giá lẻ: nhóm Khách lẻ (chủ chốt 06/12/2026).
    const cur = L.currentPrices(D.raw.groupPrices, D.today);
    const wGroups = groups.filter(g => g.is_active && g.code !== L.RETAIL_GROUP).map(g => g.code);
    const hasRetail = groups.some(g => g.is_active && g.code === L.RETAIL_GROUP);
    const wholesaleNow = sku => [...new Set(wGroups.map(g => (cur[g] || {})[sku]).filter(v => v !== undefined))].sort((a, b) => a - b);
    const retailNow = sku => { const v = (cur[L.RETAIL_GROUP] || {})[sku]; return v === undefined ? [] : [v]; };
    const costNow = L.currentCosts(D.raw.costs || [], D.today);
    const nowText = vs => !vs.length ? t("common.na") : vs.length === 1 ? money(vs[0]) : t("settings.mixed", { min: money(vs[0]), max: money(vs[vs.length - 1]) });
    const num = (id, v, attrs) => `<input id="${id}" type="number" inputmode="decimal" value="${v === null || v === undefined ? "" : esc(String(v))}" ${attrs || ""}>`;
    const dec = (id, v, max) => `<input id="${id}" ${DEC}="num"${max ? ` data-max="${max}"` : ""} value="${esc(qtyShow(v))}">`;   // ô nhận số lẻ
    $("settings-body").innerHTML = `
      <section class="block" id="set-money">
        <div class="block-title">${t("settings.money")}</div>
        <label class="field"><span>${t("settings.defaultRate")}</span>${dec("s-rate", S.default_surcharge_bp / 100, 100)}</label>
        <label class="field"><span>${t("settings.milestone")}</span>${num("s-threshold", S.revenue_threshold, 'min="1" step="1000000"')}</label>
        <label class="field"><span>${t("settings.warnPct")}</span>${dec("s-alert", S.revenue_alert_bp / 100, 100)}</label>
        <label class="field"><span>${t("settings.todayLimit")}</span>${num("s-limit", S.today_limit, 'min="3" max="50" step="1"')}</label>
        <label class="field"><span>${t("settings.hideDays")}</span>${num("s-hide", S.hide_days, 'min="0" max="30" step="1"')}</label>
        <label class="field"><span>${t("settings.longAgo")}</span>${dec("s-longago", S.long_ago_factor_pct / 100)}</label>
        <label class="field"><span>${t("settings.refundLimit")}</span>${num("s-refund", S.refund_approval_threshold, 'min="0" step="1000"')}</label>
        <p class="muted small">${t("settings.refundLimitHint")}</p>
        <label class="field"><span>${t("settings.returnDays")}</span>${num("s-returndays", S.return_days, 'min="1" max="365" step="1"')}</label>
        <p class="muted small">${t("settings.returnDaysHint")}</p>
        <p class="muted small">${t("settings.moneyHint")}</p>
        ${msgHtml("money")}
        <button type="button" class="primary" data-sset="money">${t("settings.saveMoney")}</button>
      </section>
      <section class="block" id="set-shop">
        <div class="block-title">${t("settings.shop")}</div>
        <p class="muted small">${t("settings.shopHint")}</p>
        ${shopFieldsHtml(st.shopDraft || S)}
        <p class="muted small">${t("settings.bankHint")}</p>
        ${msgHtml("shop")}
        <button type="button" class="primary" data-sset="shop">${t("settings.saveShop")}</button>
      </section>
      <section class="block" id="set-prices">
        <div class="block-title">${t("settings.prices")}</div>
        <p class="muted small">${t("settings.pricesHint")}</p>
        ${hasRetail ? "" : `<p class="warning small">${t("settings.noRetailGroup")}</p>`}
        <ul class="set-rows">${products.map(p => `<li class="set-row price2${p.is_active ? "" : " off"}" data-prow="${esc(p.sku)}"><span>${esc(p.name)}<br><span class="small muted">${esc(p.sku)}${p.is_active ? "" : " · " + t("settings.hiddenTag")}</span></span>
          <label class="small">${t("settings.wholesale")}: <b data-pnow="w">${esc(nowText(wholesaleNow(p.sku)))}</b>
            <input type="number" inputmode="numeric" min="0" step="1000" data-swholesale="${esc(p.sku)}" placeholder="${esc(t("settings.newPrice"))}" aria-label="${esc(t("settings.wholesale") + " · " + p.name)}"></label>
          <label class="small">${t("settings.retail")}: <b data-pnow="r">${esc(hasRetail ? nowText(retailNow(p.sku)) : t("common.na"))}</b>
            <input type="number" inputmode="numeric" min="0" step="1000" data-sretail="${esc(p.sku)}" placeholder="${esc(t("settings.newPrice"))}" aria-label="${esc(t("settings.retail") + " · " + p.name)}"${hasRetail ? "" : " disabled"}></label></li>`).join("")}</ul>
        ${msgHtml("prices")}
        <button type="button" class="primary" data-sset="prices">${t("settings.savePrices")}</button>
      </section>
      <section class="block" id="set-costs">
        <div class="block-title">${t("settings.costs")}</div>
        <p class="muted small">${t("settings.costsHint")}</p>
        <ul class="set-rows">${products.map(p => `<li class="set-row${p.is_active ? "" : " off"}" data-crow="${esc(p.sku)}"><span>${esc(p.name)}<br><span class="small muted">${esc(p.sku)} · ${t("settings.costNow")}: <b>${costNow[p.sku] === undefined ? t("common.na") : money(costNow[p.sku])}</b>${p.is_active ? "" : " · " + t("settings.hiddenTag")}</span></span>
          <input type="number" inputmode="numeric" min="0" step="1000" data-scost="${esc(p.sku)}" placeholder="${esc(t("settings.newCost"))}" aria-label="${esc(t("settings.newCost") + " · " + p.name)}"></li>`).join("")}</ul>
        <label class="field"><span>${t("settings.minMargin")}</span>${num("s-minmargin", S.min_margin_per_kg, 'min="0" step="1000"')}</label>
        <p class="muted small">${t("settings.minMarginHint")}</p>
        ${msgHtml("costs")}
        <button type="button" class="primary" data-sset="costs">${t("settings.saveCosts")}</button>
      </section>
      <section class="block" id="set-groups">
        <div class="block-title">${t("settings.groups")}</div>
        <p class="muted small">${t("settings.groupsHint")}</p>
        <ul class="set-rows">${groups.map(g => `<li class="set-row grp"><span>${esc(g.name)}</span>
          <label class="small">${t("settings.cycle")}<input type="number" inputmode="numeric" min="1" step="1" data-scycle="${esc(g.code)}" value="${g.default_cycle_days === null ? "" : g.default_cycle_days}"></label>
          <label class="small">${t("settings.payDays")}<input type="number" inputmode="numeric" min="0" step="1" data-spay="${esc(g.code)}" value="${g.default_pay_days}"></label></li>`).join("")}</ul>
        ${msgHtml("groups")}
        <button type="button" class="primary" data-sset="groups">${t("settings.saveGroups")}</button>
      </section>
      <section class="block" id="set-products">
        <div class="block-title">${t("settings.products")}</div>
        <p class="muted small">${t("settings.productsHint")}</p>
        <ul class="set-rows">${products.map(p => `<li class="set-row${p.is_active ? "" : " off"}"><div class="set-names"><input type="text" maxlength="120" data-sname="${esc(p.sku)}" value="${esc(p.name)}" aria-label="${esc(t("settings.productName"))}">
          <label class="small muted">${t("settings.slipName")}<input type="text" maxlength="120" data-sslip="${esc(p.sku)}" value="${esc(p.slip_name || "")}" placeholder="${esc(t("settings.slipNamePh"))}"></label></div>
          <span class="small muted">${esc(p.sku)} · ${unitText(p.base_unit)}${p.is_active ? "" : " · " + t("settings.hiddenTag")}</span>
          <button type="button" class="link" data-stoggle="${esc(p.sku)}">${t(p.is_active ? "settings.hide" : "settings.show")}</button></li>`).join("")}</ul>
        <button type="button" class="secondary" data-sset="names">${t("settings.saveNames")}</button>
        <div class="set-new">
          <input id="s-new-sku" type="text" maxlength="20" autocomplete="off" placeholder="${esc(t("settings.newSku"))}" aria-label="${esc(t("settings.newSku"))}">
          <input id="s-new-name" type="text" maxlength="120" autocomplete="off" placeholder="${esc(t("settings.newName"))}" aria-label="${esc(t("settings.newName"))}">
          <select id="s-new-unit" aria-label="${esc(t("settings.unit"))}"><option value="kg">${unitText("kg")}</option><option value="piece">${unitText("piece")}</option></select>
          <button type="button" class="secondary" data-sset="add">${t("settings.add")}</button>
        </div>
        ${msgHtml("products")}
      </section>
      <section class="block" id="set-ecats">
        <div class="block-title">${t("ecat.title")}</div>
        <p class="muted small">${t("ecat.hint")}</p>
        ${usedCat.size ? `<p class="muted small" data-ecat-locked>${t("ecat.salaryLocked")}</p>` : ""}
        <ul class="set-rows">${(D.expCats || []).map(c => `<li class="set-row ecat-row${c.is_active ? "" : " off"}" data-ecat="${c.id}">
          <input type="text" maxlength="60" data-ecname="${c.id}" value="${esc(c.name)}" aria-label="${esc(t("ecat.name"))}">
          <label class="small"${usedCat.has(String(c.id)) ? ` title="${esc(t("ecat.salaryLocked"))}"` : ""}><input type="checkbox" data-ecsal="${c.id}"${c.is_salary ? " checked" : ""}${usedCat.has(String(c.id)) ? " disabled" : ""}> ${t("ecat.salary")}</label>
          <label class="small"><input type="checkbox" data-ecnote="${c.id}"${c.note_required ? " checked" : ""}> ${t("ecat.noteRequired")}</label>
          <button type="button" class="link" data-ectoggle="${c.id}">${t(c.is_active ? "settings.hide" : "settings.show")}</button></li>`).join("")}</ul>
        <button type="button" class="secondary" data-sset="ecats">${t("ecat.save")}</button>
        <div class="set-new ecat-new">
          <input id="s-ec-name" type="text" maxlength="60" autocomplete="off" placeholder="${esc(t("ecat.newName"))}" aria-label="${esc(t("ecat.newName"))}">
          <label class="small"><input type="checkbox" id="s-ec-sal"> ${t("ecat.salary")}</label>
          <label class="small"><input type="checkbox" id="s-ec-note"> ${t("ecat.noteRequired")}</label>
          <button type="button" class="secondary" data-sset="ecadd">${t("settings.add")}</button>
        </div>
        ${msgHtml("ecats")}
      </section>
      <section class="block" id="set-care" hidden></section>
`; moneyIn("settings-body"); decIn("settings-body"); care.drawSettings();
    if (st.busy) stLock();   // vẽ lại giữa lúc đang ghi: nút vẫn khóa
  }
  // Thông tin cửa hàng (07/12/2026): in trên Phiếu giao hàng; chỉ chủ sửa, nhật ký ghi ở máy chủ. Không ghi cứng trong code.
  const SHOP_FIELDS = [["shop_name", "settings.shopName", 120], ["shop_address", "settings.shopAddress", 300], ["shop_phone", "settings.shopPhone", 60],
    ["shop_tax_code", "settings.shopTax", 14], ["bank_bin", "settings.bank", 0], ["bank_account_no", "settings.bankAccount", 30], ["bank_account_name", "settings.bankName", 100]];
  const bankName = bin => bin ? (t("bank." + bin) === "bank." + bin ? bin : t("bank." + bin)) : "";
  function shopFieldsHtml(S) {
    return SHOP_FIELDS.map(([k, key, max]) => {
      const v = S[k] || "";
      if (k === "bank_bin") {
        const bins = L.BANK_BINS.slice().sort((a, b) => bankName(a).localeCompare(bankName(b), "vi"));
        if (v && !bins.includes(v)) bins.unshift(v);
        return `<label class="field"><span>${t(key)}</span><select data-shop="${k}"><option value="">${t("settings.bankNone")}</option>
          ${bins.map(b => `<option value="${b}"${b === v ? " selected" : ""}>${esc(bankName(b))}</option>`).join("")}</select></label>`;
      }
      return `<label class="field"><span>${t(key)}</span><input type="text" data-shop="${k}" maxlength="${max}" value="${esc(v)}"${k === "shop_tax_code" || k === "bank_account_no" ? ' inputmode="numeric"' : ""}></label>`;
    }).join("");
  }
  // Lưu cài đặt không được. Chưa rõ thì tải lại để ô hiện đúng giá trị máy chủ đang có. Trả false nếu đã rời phiên.
  // Một lần Lưu có từ hai lệnh ghi trở lên: đi từng bước có tên, để lúc hỏng nói đúng phần nào đã ghi, phần nào chưa hoặc chưa rõ
  // (Codex 7b50231..5c95a8b lỗi N3). items: [tên, hàm trả lệnh ghi]. Chỉ một lệnh thì như trước.
  async function putAll(w, items) {
    if (items.length === 1) return mustW(items[0][1]());
    w.plan = items.map(x => x[0]); w.done = [];
    for (const [name, q] of items) await step(w, name, q());
  }
  function partText(w, er, dup) {
    const done = w.done.length, name = w.plan[done], rest = w.plan.slice(done + 1);
    return [done ? t("write.done", { steps: w.done.join("; ") }) : "", unsure(er) ? t("write.stepUnknown", { step: name })
      : t("write.stepFailed", { step: name, reason: dup || (done ? reasonPartial(er) : reason(er)) }), rest.length ? t("write.restNames", { steps: rest.join("; ") }) : ""].filter(Boolean).join(" ");
  }
  async function settingsFailed(sec, er, w, dup) {   // dup: câu cho lỗi trùng (23505) khi lưu cả phần
    const dupText = dup && er && er.code === "23505" ? dup : "", part = w.plan && w.done.length < w.plan.length;
    setMsg(sec, false, part ? partText(w, er, dupText) : dupText ? t("settings.failed", { reason: dupText }) : failText("settings.failed", er), w, unsure(er) ? "unknown" : "failed");
    // Tải lại cũng hỏng thì thanh lỗi vẫn nêu phần đã ghi, phần chưa rõ, phần chưa làm (soát 438455e..2a2a7d6 lỗi 2).
    if (unsure(er)) { renderSettings(); await reloadAll({ status: "unknown", error: er, text: part ? partText(w, er, dupText) : null }); }
    else if (part && w.done.length) await reloadAll({ text: partText(w, er, dupText) });   // phần đầu đã ghi: tải lại để màn hiện số mới
    return !!D;
  }
  // Mỗi lúc chỉ một lần ghi ở màn Cài đặt: khóa mọi nút của màn tới khi có kết quả. Giá, giá vốn mỗi lần gửi là các dòng mới nên bấm đúp sẽ ghi hai lần
  // (cùng kiểu với Antigravity 9cd7d82 lỗi 3).
  // Đã đăng xuất trong lúc chờ thì màn đã bị xóa, không còn nút nào để khóa hay mở.
  const stLock = () => document.querySelectorAll("#settings-body button").forEach(b => { b.disabled = !!st.busy; });
  async function stOnce(f) {
    if (st.busy) return;
    st.busy = true; stLock();
    try { await f(); } finally { st.busy = false; stLock(); }
  }
  async function saveSettings(sec) {
    const khoi = document.querySelector(`#settings-body [data-sset="${sec}"]`).closest(".block"); if (moneyStop(khoi) || decStop(khoi)) return;   // không vẽ lại màn: giữ mọi thứ đang nhập
    stClear();
    if (sec !== "shop") st.shopDraft = null;
    const sec2 = sec === "names" || sec === "add" ? "products" : sec === "ecadd" ? "ecats" : sec;
    const shopVals = () => Object.fromEntries(SHOP_FIELDS.map(([k]) => {
      const el = document.querySelector(`[data-shop="${k}"]`); return [k, el ? el.value : ""]; }));
    if (sec === "shop") st.shopDraft = shopVals();
    const w = stSent(sec2), bad = key => { unsent(w); setMsg(sec2, false, t(key)); renderSettings(); };
    try {
      if (sec === "money") {
        const v = id => $(id).value.trim() === "" ? NaN : Number($(id).value), pt = id => L.percentToBp($(id).value);   // phần trăm: đưa nguyên chuỗi, qua Number là mất chữ số cuối (N06)
        const rate = pt("s-rate"), th = Math.round(v("s-threshold")), al = pt("s-alert"),
          lim = v("s-limit"), hide = v("s-hide"), la = pt("s-longago"), rd = v("s-returndays");
        const rl = $("s-refund").value.trim() === "" ? null : Number($("s-refund").value);
        if ((rl !== null && !(Number.isInteger(rl) && rl >= 0)) || !(rate >= 0 && rate <= 10000) || !(th > 0) || !(al >= 1 && al <= 10000) || !Number.isInteger(lim) || lim < 3 || lim > 50
          || !Number.isInteger(hide) || hide < 0 || hide > 30 || !(la >= 100) || !Number.isInteger(rd) || rd < 1 || rd > 365) return bad("settings.moneyInvalid");
        await mustW(sb.from("settings").update({ default_surcharge_bp: rate, revenue_threshold: th, revenue_alert_bp: al, today_limit: lim,
          hide_days: hide, long_ago_factor_pct: la, refund_approval_threshold: rl, return_days: rd }).eq("id", 1).select("id").single());
        await reloadAll(); todayState.shown = todayLimit();
        setMsg(sec2, true, t("settings.moneySaved"), w);
      } else if (sec === "shop") {
        const raw = st.shopDraft, upd = {};
        const clean = (k, v) => k === "shop_tax_code" ? v.replace(/\s/g, "") : k === "bank_account_no" ? v.replace(/[\s.]/g, "") : v.replace(/\s+/g, " ").trim();
        SHOP_FIELDS.forEach(([k]) => { upd[k] = clean(k, raw[k] || "") || null; });
        if (upd.shop_tax_code && !/^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$/.test(upd.shop_tax_code)) return bad("settings.shopTaxInvalid");
        if (upd.bank_account_no && !/^[0-9A-Za-z]{1,19}$/.test(upd.bank_account_no)) return bad("settings.bankAccountInvalid");
        const S = D.raw.settings;
        if (SHOP_FIELDS.every(([k]) => (S[k] || null) === upd[k])) return bad("settings.nothing");
        await mustW(sb.from("settings").update(upd).eq("id", 1).select("id").single());
        st.shopDraft = null;
        await reloadAll();
        setMsg(sec2, true, t("settings.shopSaved"), w);
      } else if (sec === "prices") {
        // Giá sỉ mới ghi cho mọi nhóm đang dùng trừ Khách lẻ; giá lẻ mới ghi cho nhóm Khách lẻ. Mỗi giá là một dòng mới, dùng ngay.
        const wGroups = D.raw.groups.filter(g => g.is_active && g.code !== L.RETAIL_GROUP).map(g => g.code);
        const hasRetail = D.raw.groups.some(g => g.is_active && g.code === L.RETAIL_GROUP);
        const filled = sel => [...document.querySelectorAll(sel)].filter(i => i.value.trim() !== "");
        const ws = filled("[data-swholesale]"), rs = hasRetail ? filled("[data-sretail]") : [];
        if (!ws.length && !rs.length) return bad("settings.pricesNone");
        if ([...ws, ...rs].some(i => !(Number(i.value) >= 0) || Math.round(Number(i.value)) !== Number(i.value))) return bad("settings.priceInvalid");
        const rows = ws.flatMap(i => wGroups.map(g => ({ group_code: g, sku: i.dataset.swholesale, price: Number(i.value), effective_from: D.today })))
          .concat(rs.map(i => ({ group_code: L.RETAIL_GROUP, sku: i.dataset.sretail, price: Number(i.value), effective_from: D.today })));
        await mustW(sb.from("group_prices").insert(rows).select("id"));
        await reloadAll();
        setMsg(sec2, true, t("settings.pricesSaved", { n: ws.length + rs.length }), w);
      } else if (sec === "costs") {
        // Giá vốn mới: mỗi lần đổi là một dòng mới, dùng ngay; giá vốn cũ giữ nguyên để tính lời lãi các đơn trước.
        const cs = [...document.querySelectorAll("[data-scost]")].filter(i => i.value.trim() !== "");
        const mmIn = $("s-minmargin").value.trim(), mm = Number(mmIn);
        const mmChanged = mmIn !== "" && mm !== Number(D.raw.settings.min_margin_per_kg);
        if (!cs.length && !mmChanged) return bad("settings.costsNone");
        if (cs.some(i => !(Number(i.value) >= 0) || Math.round(Number(i.value)) !== Number(i.value))) return bad("settings.priceInvalid");
        if (mmChanged && (!Number.isInteger(mm) || mm < 0)) return bad("settings.minMarginInvalid");
        const rows = cs.map(i => ({ sku: i.dataset.scost, cost: Number(i.value), effective_from: D.today }));
        await putAll(w, [cs.length && [t("step.costs"), () => sb.from("product_costs").insert(rows).select("id")],
          mmChanged && [t("step.minMargin"), () => sb.from("settings").update({ min_margin_per_kg: mm }).eq("id", 1).select("id").single()]].filter(Boolean));
        await reloadAll();
        setMsg(sec2, true, cs.length ? t("settings.costsSaved", { n: cs.length }) : t("settings.minMarginSaved"), w);
      } else if (sec === "groups") {
        const changes = D.raw.groups.map(g => {
          const cy = document.querySelector(`[data-scycle="${g.code}"]`).value.trim(), pd = document.querySelector(`[data-spay="${g.code}"]`).value.trim();
          return { g, cycle: cy === "" ? null : Number(cy), pay: pd === "" ? NaN : Number(pd) };
        }).filter(x => x.cycle !== x.g.default_cycle_days || x.pay !== x.g.default_pay_days);
        if (!changes.length) return bad("settings.nothing");
        if (changes.some(x => (x.cycle !== null && (!Number.isInteger(x.cycle) || x.cycle < 1)) || !Number.isInteger(x.pay) || x.pay < 0)) return bad("settings.groupsInvalid");
        await putAll(w, changes.map(x => [x.g.name, () => sb.from("customer_groups").update({ default_cycle_days: x.cycle, default_pay_days: x.pay }).eq("code", x.g.code).select("code").single()]));
        await reloadAll();
        setMsg(sec2, true, t("settings.groupsSaved", { n: changes.length }), w);
      } else if (sec === "names") {
        // Tên in trên phiếu (phần 2, 06/12/2026): tên chung đúng với hàng, chỉ in trên bản gửi khách sỉ. Trống = in tên đầy đủ.
        const changes = D.raw.products.map(p => ({ p, name: document.querySelector(`[data-sname="${p.sku}"]`).value.trim(),
          slip: document.querySelector(`[data-sslip="${p.sku}"]`).value.trim() || null }))
          .filter(x => x.name !== x.p.name || x.slip !== (x.p.slip_name || null));
        if (!changes.length) return bad("settings.nothing");
        if (changes.some(x => !x.name)) return bad("settings.newRequired");
        await putAll(w, changes.map(x => {
          const upd = {};
          if (x.name !== x.p.name) upd.name = x.name;
          if (x.slip !== (x.p.slip_name || null)) upd.slip_name = x.slip;
          return [x.p.sku + " · " + x.name, () => sb.from("products").update(upd).eq("sku", x.p.sku).select("sku").single()];
        }));
        await reloadAll();
        setMsg(sec2, true, t("settings.namesSaved", { n: changes.length }), w);
      } else if (sec === "add") {
        const sku = $("s-new-sku").value.trim().toUpperCase(), name = $("s-new-name").value.trim();
        if (!sku || !name) return bad("settings.newRequired");
        if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(sku)) return bad("settings.skuInvalid");
        if (D.raw.products.some(p => p.sku === sku)) return bad("settings.skuTaken");
        await mustW(sb.from("products").insert({ sku, name, base_unit: $("s-new-unit").value }).select("sku").single());
        await reloadAll();
        setMsg(sec2, true, t("settings.added", { name }), w);
      } else if (sec === "ecats") {
        // Loại chi phí chung (phần 3): đổi tên, nhóm Lương, bắt buộc ghi chú.
        const changes = (D.expCats || []).map(c => ({ c, name: document.querySelector(`[data-ecname="${c.id}"]`).value.trim(),
          sal: document.querySelector(`[data-ecsal="${c.id}"]`).checked, note: document.querySelector(`[data-ecnote="${c.id}"]`).checked }))
          .filter(x => x.name !== x.c.name || x.sal !== x.c.is_salary || x.note !== x.c.note_required);
        if (!changes.length) return bad("settings.nothing");
        if (changes.some(x => !x.name)) return bad("ecat.nameRequired");
        const lower = x => x.trim().toLowerCase();
        const finalNames = (D.expCats || []).map(c => { const ch = changes.find(x => x.c.id === c.id); return lower(ch ? ch.name : c.name); });
        if (new Set(finalNames).size !== finalNames.length) return bad("ecat.nameTaken");
        await putAll(w, changes.map(x => {
          const upd = {};
          if (x.name !== x.c.name) upd.name = x.name;
          if (x.sal !== x.c.is_salary) upd.is_salary = x.sal;
          if (x.note !== x.c.note_required) upd.note_required = x.note;
          return [x.name, () => sb.from("expense_categories").update(upd).eq("id", x.c.id).select("id").single()];
        }));
        await reloadAll();
        setMsg(sec2, true, t("ecat.saved", { n: changes.length }), w);
      } else if (sec === "ecadd") {
        const name = $("s-ec-name").value.trim();
        if (!name) return bad("ecat.nameRequired");
        if ((D.expCats || []).some(c => c.name.trim().toLowerCase() === name.toLowerCase())) return bad("ecat.nameTaken");
        const order = Math.max(0, ...(D.expCats || []).map(c => Number(c.sort_order) || 0)) + 10;
        await mustW(sb.from("expense_categories").insert({ name, is_salary: $("s-ec-sal").checked, note_required: $("s-ec-note").checked, sort_order: order }).select("id").single());
        await reloadAll();
        setMsg(sec2, true, t("ecat.added", { name }), w);
      }
    } catch (er) { if (er instanceof StaleSession) return; if (!await settingsFailed(sec2, er, w, t("ecat.nameTaken"))) return; }
    renderSettings();
  }
  async function toggleCategory(id) {
    const c = (D.expCats || []).find(x => String(x.id) === String(id)); if (!c) return;
    stClear(); const w = stSent("ecats");
    try {
      await mustW(sb.from("expense_categories").update({ is_active: !c.is_active }).eq("id", c.id).select("id").single());
      await reloadAll();
      setMsg("ecats", true, t(c.is_active ? "settings.hidden" : "settings.shown", { name: c.name }), w);
    } catch (er) { if (er instanceof StaleSession) return; if (!await settingsFailed("ecats", er, w)) return; }
    renderSettings();
  }
  async function toggleProduct(sku) {
    const p = D.raw.products.find(x => x.sku === sku); if (!p) return;
    stClear(); const w = stSent("products");
    try {
      await mustW(sb.from("products").update({ is_active: !p.is_active }).eq("sku", sku).select("sku").single());
      await reloadAll();
      setMsg("products", true, t(p.is_active ? "settings.hidden" : "settings.shown", { name: p.name }), w);
    } catch (er) { if (er instanceof StaleSession) return; if (!await settingsFailed("products", er, w)) return; }
    renderSettings();
  }

  // ---------- Phiếu giao hàng (không có giá vốn, ghi chú nội bộ hay chi phí cước) ----------
  // Phần 2 (06/12/2026, chủ chỉnh lại cùng ngày):
  //   Khách sỉ: phiếu mở ra là "Bản gửi khách" (in "Tên in trên phiếu", trống thì tên đầy đủ);
  //     bấm "Bản trong app" để xem tên loại đầy đủ, có dòng cảnh báo "không gửi khách".
  //   Khách lẻ: chỉ một bản, tên đầy đủ.
  //   Mỗi dòng đơn in một dòng, giá riêng — không gộp. Không in giá vốn. Không có ghi chú dòng đơn (chủ bỏ).
  let slipState = null;
  const rawProduct = sku => (D.raw.products || []).find(p => p.sku === sku) || { sku, name: sku, slip_name: null };
  const slipLineName = (c, sku, forCustomer, row) => {
    const p = row && typeof row.name === "string" ? row : rawProduct(sku);
    return forCustomer && c.group !== L.RETAIL_GROUP && p.slip_name ? p.slip_name : p.name;
  };
  // Mã QR vẽ ngay trong app bằng thư viện qrcode-generator (app/vendor), ra hình SVG; không gọi dịch vụ ngoài (07/12/2026).
  function qrSvg(text, label) {
    if (typeof window.qrcode !== "function") return "";
    const q = window.qrcode(0, "M"); q.addData(text); q.make();
    const n = q.getModuleCount(), pad = 4, size = n + pad * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + pad} ${r + pad}h1v1h-1z`;
    return `<svg class="slip-qr" data-slip-qr viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(label)}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">`
      + `<rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  // Đầu phiếu: tên, địa chỉ, điện thoại/Zalo, mã số thuế; ô nào trống thì bỏ. Cuối phiếu: chuyển khoản + QR (còn phải thu > 0) và ô ký tên.
  // Phiếu không có giá vốn, chi phí.
  function slipShopHtml(shop) {
    // Điện thoại và mã số thuế chung một dòng cho gọn (07/12/2026).
    const contact = [shop.phone && `<span data-slip-shop="phone">${esc(t("slip.phone", { v: shop.phone }))}</span>`,
      shop.tax && `<span data-slip-shop="tax">${esc(t("slip.taxCode", { v: shop.tax }))}</span>`].filter(Boolean).join(" · ");
    const lines = [shop.address && `<div data-slip-shop="address">${esc(shop.address)}</div>`, contact && `<div>${contact}</div>`].filter(Boolean);
    if (!shop.name && !lines.length) return "";
    return `<div class="slip-shop" data-slip-shop-block>${shop.name ? `<div class="slip-shop-name" data-slip-shop="name">${esc(shop.name)}</div>` : ""}
      ${lines.length ? `<div class="slip-shop-lines small">${lines.join("")}</div>` : ""}</div>`;
  }
  // Nội dung chuyển khoản: "HH86 " + tên khách không dấu (11/12/2026, thay cho "PHIEU <số phiếu>").
  const slipTransferNote = c => L.transferNote(t("slip.payInfoPrefix"), c, D.customers);
  function slipPayHtml(shop, c, left) {
    if (!shop.bank) return "";
    const info = slipTransferNote(c);
    const payload = left > 0 ? L.vietQrPayload({ bin: shop.bank.bin, account: shop.bank.account, amount: left, info }) : null;
    return `<div class="slip-pay" data-slip-pay>
      <div class="slip-pay-title">${t("slip.payTitle")}</div>
      <div class="slip-pay-body">
        <div class="slip-pay-lines">
          <div><span class="muted">${t("slip.payBank")}:</span> ${esc(bankName(shop.bank.bin))}</div>
          <div><span class="muted">${t("slip.payAccount")}:</span> <b data-slip-account>${esc(shop.bank.account)}</b></div>
          ${shop.bank.name ? `<div><span class="muted">${t("slip.payName")}:</span> ${esc(shop.bank.name)}</div>` : ""}
          ${payload ? `<div><span class="muted">${t("slip.payAmount")}:</span> <b class="money" data-slip-payamount>${money(left)}</b></div>
          <div><span class="muted">${t("slip.payInfo")}:</span> <b data-slip-payinfo>${esc(L.transferInfo(info))}</b></div>
          <p class="small muted slip-qr-hint">${t("slip.qrHint")}</p>` : ""}
        </div>
        ${payload ? `<div class="slip-qr-box">${qrSvg(payload, t("slip.qrAlt", { amount: money(left), info: L.transferInfo(info) }))}</div>` : ""}
      </div></div>`;
  }
  function slipSignHtml() {
    return `<div class="slip-sign" data-slip-sign>
      <div><b>${t("slip.signReceiver")}</b><span class="small muted">${t("slip.signHint")}</span></div>
      <div><b>${t("slip.signDeliverer")}</b><span class="small muted">${t("slip.signHint")}</span></div></div>`;
  }
  // ---------- Lưu ảnh phiếu (07/12/2026) ----------
  // Ảnh PNG chỉ gồm phiếu: app tự vẽ phiếu lên khung vẽ (canvas) của trình duyệt, kể cả mã QR; không thư viện mới, không gọi dịch vụ ngoài.
  // Nội dung lấy từ cùng số liệu với phiếu trên màn hình (bản gửi khách). Điện thoại: mở khung chia sẻ; máy tính: tải ảnh về.
  function slipModel(x) {
    const { c, o, forCustomer, na, when, ef, left, shop, status } = x;
    const info = slipTransferNote(c);
    const payload = shop.bank && left > 0 ? L.vietQrPayload({ bin: shop.bank.bin, account: shop.bank.account, amount: left, info }) : null;
    return {
      no: o.no,
      shop: { name: shop.name, lines: [shop.address, [shop.phone && t("slip.phone", { v: shop.phone }), shop.tax && t("slip.taxCode", { v: shop.tax })].filter(Boolean).join(" · ")].filter(Boolean) },
      title: t("slip.title"),
      kv: [[t("slip.no"), "#" + o.no, true], [t("slip.customer"), c.name], [t("slip.place"), o.place || na],
        [t("slip.deliveredAt"), when ? `${when.hm} · ${fmtDate(when.date)}` : fmtDate(o.deliveryOn), true], [t("slip.deliveredBy"), o.deliveredBy || na]],
      head: [t("slip.product"), t("slip.qty"), t("slip.price"), t("slip.amount")],
      rows: ef.rows.map(l => [slipLineName(c, l.sku, forCustomer, l), `${nf.format(l.qty)} ${unitText(l.unit)}`, nf.format(l.price), nf.format(l.amount)]),
      sums: [].concat(ef.bears ? [[t("slip.bears"), money(ef.bears)]] : [], slipAdjRows(ef).map(r => [r[0], r[1]]),
        [[t(ef.discount ? "order.goodsNet" : "order.goodsTotal"), money(ef.goods)], [`${t("order.surchargeAmount")} (${pct(o.bp)}%)`, money(ef.surcharge)],
         [t("order.grandTotal"), money(ef.total), "grand"], [t("slip.due"), fmtDate(o.due)], [t("slip.paidStatus"), status, "bold"]]),
      adjusted: ef.adjusted ? t("slip.adjusted") : null,
      pay: shop.bank ? { title: t("slip.payTitle"), qr: payload, hint: t("slip.qrHint"),
        kv: [[t("slip.payBank"), bankName(shop.bank.bin)], [t("slip.payAccount"), shop.bank.account, true]]
          .concat(shop.bank.name ? [[t("slip.payName"), shop.bank.name]] : [])
          .concat(payload ? [[t("slip.payAmount"), money(left), true], [t("slip.payInfo"), L.transferInfo(info), true]] : []) } : null,
      sign: [[t("slip.signReceiver"), t("slip.signHint")], [t("slip.signDeliverer"), t("slip.signHint")]]
    };
  }
  function drawSlip(m) {
    const W = 360, PAD = 14, SCALE = 3, INK = "#1f2933", MUTED = "#6b7280", LINE = "#d5d9de";
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";
    const F = (size, bold) => `${bold ? "700" : "400"} ${size}px ${family}`;
    const qrMods = text => {
      if (!text || typeof window.qrcode !== "function") return null;
      const q = window.qrcode(0, "M"); q.addData(text); q.make(); return q;
    };
    const paint = (ctx, draw) => {
      let y = PAD;
      const wrap = (text, font, w) => {
        ctx.font = font; const out = []; let cur = "";
        for (const word of String(text).split(" ")) {
          const tryS = cur ? cur + " " + word : word;
          if (ctx.measureText(tryS).width <= w || !cur) cur = tryS; else { out.push(cur); cur = word; }
          while (ctx.measureText(cur).width > w && cur.length > 1) {
            let k = cur.length - 1; while (k > 1 && ctx.measureText(cur.slice(0, k)).width > w) k--;
            out.push(cur.slice(0, k)); cur = cur.slice(k);
          }
        }
        out.push(cur); return out;
      };
      const text = (s, x, yy, font, color, align) => { if (!draw) return; ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || "left"; ctx.textBaseline = "top"; ctx.fillText(s, x, yy); };
      const hline = (yy, color, dash) => { if (!draw) return; ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash(dash ? [4, 3] : []);
        ctx.beginPath(); ctx.moveTo(PAD, yy + 0.5); ctx.lineTo(W - PAD, yy + 0.5); ctx.stroke(); ctx.restore(); };
      const centered = (s, font, color, lh) => { for (const ln of wrap(s, font, W - PAD * 2)) { text(ln, W / 2, y, font, color, "center"); y += lh; } };
      const kv = (rows, x0, x1) => {
        ctx.font = F(12.5); const lw = Math.min((x1 - x0) * 0.45, Math.max(...rows.map(r => ctx.measureText(r[0]).width)));
        for (const [l, v, b] of rows) {
          const vl = wrap(v, F(12.5, b), x1 - x0 - lw - 10), ll = wrap(l, F(12.5), lw);
          ll.forEach((ln, i) => text(ln, x0, y + i * 17, F(12.5), MUTED));
          vl.forEach((ln, i) => text(ln, x0 + lw + 10, y + i * 17, F(12.5, b), INK));
          y += Math.max(vl.length, ll.length) * 17 + 2;
        }
      };
      if (m.shop.name || m.shop.lines.length) {
        if (m.shop.name) centered(m.shop.name, F(15, true), INK, 20);
        m.shop.lines.forEach(s => centered(s, F(11.5), MUTED, 15));
        y += 4; hline(y, LINE, true); y += 8;
      }
      centered(m.title, F(17, true), INK, 24); y += 4;
      kv(m.kv, PAD, W - PAD); y += 2;
      // Bảng hàng: cột số căn phải, cột tên tự xuống dòng.
      ctx.font = F(12, true);
      const colW = i => Math.max(ctx.measureText(m.head[i]).width, ...m.rows.map(r => { ctx.font = F(12); return ctx.measureText(r[i]).width; })) + 8;
      const wA = colW(3), wP = colW(2), wQ = colW(1), xA = W - PAD, xP = xA - wA, xQ = xP - wP, wN = xQ - wQ - PAD - 6;
      const row = (cells, font) => {
        const nl = wrap(cells[0], font, wN);
        nl.forEach((ln, i) => text(ln, PAD, y + 4 + i * 16, font, INK));
        text(cells[1], xQ, y + 4, font, INK, "right"); text(cells[2], xP, y + 4, font, INK, "right"); text(cells[3], xA, y + 4, font, INK, "right");
        y += nl.length * 16 + 8; hline(y - 1, LINE);
      };
      row(m.head, F(12, true)); m.rows.forEach(r => row(r, F(12)));
      y += 6;
      for (const [l, v, k] of m.sums) {
        if (k === "grand") { hline(y, INK); y += 5; text(l, PAD, y, F(15.5, true), INK); text(v, W - PAD, y, F(15.5, true), INK, "right"); y += 24; continue; }
        // Số bên phải không đủ chỗ cạnh nhãn (khách trả một phần) thì xuống dòng, ưu tiên ngắt ở dấu "·".
        ctx.font = F(13); const w = W - PAD * 2 - ctx.measureText(l).width - 10, f = F(13, k === "bold"); ctx.font = f;
        const vl = ctx.measureText(v).width <= w ? [v] : v.split(" · ").flatMap(p => wrap(p, f, w));
        text(l, PAD, y, F(13), INK); vl.forEach((ln, i) => text(ln, W - PAD, y + i * 17, f, INK, "right")); y += 19 + (vl.length - 1) * 17;
      }
      if (m.adjusted) { y += 2; for (const ln of wrap(m.adjusted, F(11), W - PAD * 2)) { text(ln, PAD, y, F(11), MUTED); y += 14; } }
      if (m.pay) {
        y += 6; hline(y, LINE, true); y += 8;
        text(m.pay.title, PAD, y, F(13.5, true), INK); y += 20;
        const q = qrMods(m.pay.qr), QS = 140, top = y, x1 = q ? W - PAD - QS - 10 : W - PAD;
        // Mỗi dòng "Nhãn: giá trị", tự xuống dòng trong cột trái; mã QR bên phải.
        for (const [l, v, b] of m.pay.kv) {
          ctx.font = F(12.5); const lab = l + ": ", lw = ctx.measureText(lab).width;
          text(lab, PAD, y, F(12.5), MUTED);
          const vl = wrap(v, F(12.5, b), x1 - PAD - lw);
          if (vl.length === 1) { text(vl[0], PAD + lw, y, F(12.5, b), INK); y += 18; }
          else { y += 17; for (const ln of wrap(v, F(12.5, b), x1 - PAD)) { text(ln, PAD, y, F(12.5, b), INK); y += 17; } y += 1; }
        }
        if (q) {
          y += 2; for (const ln of wrap(m.pay.hint, F(10.5), x1 - PAD)) { text(ln, PAD, y, F(10.5), MUTED); y += 14; }
          const n = q.getModuleCount(), cell = QS / (n + 8), x0 = W - PAD - QS;
          if (draw) { ctx.fillStyle = "#fff"; ctx.fillRect(x0, top, QS, QS); ctx.fillStyle = "#000";
            for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) if (q.isDark(r, cc)) ctx.fillRect(x0 + (cc + 4) * cell, top + (r + 4) * cell, cell + 0.05, cell + 0.05); }
          y = Math.max(y, top + QS);
        }
      }
      y += 10;
      const half = (W - PAD * 2) / 2;
      m.sign.forEach(([l, h], i) => { const cx = PAD + half * i + half / 2; text(l, cx, y, F(13, true), INK, "center"); text(h, cx, y + 18, F(10.5), MUTED, "center"); });
      y += 18 + 14 + 58;
      return y + PAD;
    };
    const probe = document.createElement("canvas").getContext("2d");
    const H = Math.ceil(paint(probe, false));
    const cv = document.createElement("canvas");
    cv.width = W * SCALE; cv.height = H * SCALE;
    const ctx = cv.getContext("2d"); ctx.scale(SCALE, SCALE);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    paint(ctx, true);
    return cv;
  }
  async function saveSlipImage() {
    const m = slipState && slipState.model; if (!m) return;
    const err = document.querySelector("[data-slip-save-error]"), note = document.querySelector("[data-slip-save-notice]");
    err.hidden = true; note.hidden = true;
    const name = t("slip.fileName", { no: m.no });
    let blob;
    try {
      // Tạo ảnh ngay trong lần bấm (không chờ) để điện thoại cho mở khung chia sẻ.
      const url = drawSlip(m).toDataURL("image/png"), bin = atob(url.split(",")[1]), arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      blob = new Blob([arr], { type: "image/png" });
    } catch (e) { err.textContent = t("slip.saveFailed"); err.hidden = false; return; }
    const file = typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null;
    const phone = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (phone && file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); note.textContent = t("slip.shared"); note.hidden = false; return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    note.textContent = t("slip.saved", { name }); note.hidden = false;
  }
  // Phiếu và QR do máy chủ tính (17/12/2026; Codex soát d210c5c..0514ca9 lỗi 1, 4; chủ duyệt; bất biến A10).
  // Mỗi lần mở phiếu gọi hàm hh86_phieu: máy chủ trả trong MỘT câu lệnh các dòng hàng sau điều chỉnh, tổng, tiền đã trả,
  // số còn phải thu và cờ được hiện QR. App không tự ghép số từ dữ liệu đã tải. Gọi lỗi hoặc trả thiếu số: không hiện phiếu và QR.
  const isInt = v => typeof v === "number" && Number.isInteger(v);
  const isNum = v => typeof v === "number" && Number.isFinite(v);
  function slipServerOk(s) {
    if (!s || typeof s !== "object" || Array.isArray(s) || !Array.isArray(s.lines)) return false;
    if (!["goods", "surcharge", "total", "paid", "outstanding", "bears_goods", "discount", "price_change", "discount_applied", "rounding"].every(k => isInt(s[k]))) return false;
    if (s.total !== s.goods + s.surcharge) return false;
    return s.lines.every(l => l && typeof l.sku === "string" && isNum(l.qty) && isInt(l.price) && isInt(l.amount) && isInt(l.gross));
  }
  async function openSlip(c, o, mode, opts) {
    opts = opts || {};
    let s = opts.server;
    if (!s) {
      slipState = null;
      $("slip-body").innerHTML = `<p class="muted" data-slip-loading role="status">${t("app.loading")}</p>
        <button type="button" class="secondary" data-close-slip>${t("slip.close")}</button>`;
      $("slip").hidden = false;
      const token = {}; slipLoad = token;
      try { s = await must(sb.rpc("hh86_phieu", { p_order: o.id })); } catch (e) { s = null; }
      if (slipLoad !== token || $("slip").hidden) return;
      if (!slipServerOk(s) || s.order_id !== o.id) {
        slipState = null; slipRetry = { c, o, mode, opts };
        $("slip-body").innerHTML = `<p class="error" data-slip-load-error role="alert">${esc(t("slip.loadFailed"))}</p>
          <button type="button" class="primary" data-slip-retry>${t("slip.retry")}</button>
          <button type="button" class="secondary" data-close-slip>${t("slip.close")}</button>`;
        return;
      }
    }
    renderSlip(c, o, mode, opts, s);
  }
  let slipLoad = null, slipRetry = null;
  // Các dòng giữa tiền hàng theo giá và tiền hàng (dùng chung cho phiếu trên màn và ảnh phiếu): đổi giá có dấu, chiết khấu chỉ khi > 0.
  const signed = v => (v > 0 ? "+" : "−") + money(Math.abs(v));
  function slipAdjRows(ef) {
    if (!ef.discount && !ef.priceChange) return [];
    // Codex 0785853..27d793e lỗi 9: lệch làm tròn là dòng riêng (không bao giờ thành đổi giá hay chiết khấu).
    return [[t(ef.priceChange ? "slip.goodsAtPrice" : "order.goodsGross"), money(ef.goods + ef.discount - ef.priceChange - ef.rounding), "data-slip-atprice"]]
      .concat(ef.priceChange ? [[t("slip.priceChange"), signed(ef.priceChange), "data-slip-pc"]] : [])
      .concat(ef.discount > 0 ? [[t("order.discountRow"), "−" + money(ef.discount), "data-slip-disc"]] : [])
      .concat(ef.rounding ? [[t("slip.rounding"), signed(ef.rounding), "data-slip-round"]] : []);
  }
  function renderSlip(c, o, mode, opts, s) {
    const wholesale = c.group !== L.RETAIL_GROUP;
    opts = opts || {};
    slipState = { c, o, mode: wholesale ? (mode || "customer") : "customer", from: opts.from || null, server: s };
    const forCustomer = slipState.mode === "customer";
    const na = t("common.na");
    const when = s.delivered_at ? vnParts(s.delivered_at) : null;
    // Số trên phiếu: đúng số máy chủ trả. Codex 0514ca9..2316084 lỗi 5 (18/12/2026): đổi giá và chiết khấu là hai số RIÊNG
    // của máy chủ (price_change, discount_applied). Có đổi giá hoặc chiết khấu thì dòng hàng in tiền theo giá (mức còn hàng),
    // rồi dòng đổi giá (+/−), dòng chiết khấu (−, chỉ khi lớn hơn 0); tiền theo giá + đổi giá + hàng hỏng − chiết khấu = tiền hàng.
    // Không bao giờ in chiết khấu âm: máy chủ trả chiết khấu âm (không thể xảy ra) thì in tiền sau điều chỉnh của từng dòng.
    const pcv = s.price_change, dv = s.discount_applied;
    const split = dv >= 0 && (dv > 0 || pcv !== 0);
    const ef = { rows: (split ? s.lines.filter(l => l.qty !== 0) : s.lines).map(l => ({ sku: l.sku, name: l.name, slip_name: l.slip_name || null, unit: l.unit, qty: l.qty, price: l.price,
        amount: split ? l.gross : l.amount })),
      discount: split ? dv : 0, priceChange: split ? pcv : 0, rounding: split ? s.rounding : 0, bears: s.bears_goods, goods: s.goods, surcharge: s.surcharge, total: s.total, adjusted: !!s.adjusted };
    const qrAmount = s.qr === true && isInt(s.qr_amount) && s.qr_amount > 0 && s.qr_amount === s.outstanding ? s.qr_amount : 0;
    const left = Math.max(0, s.outstanding);
    const shop = L.shopInfo(D.raw.settings);
    // Codex 0514ca9..2316084 lỗi 6: chỉ đơn đã giao CÓ khoản phải thu mới có trạng thái thanh toán và lưu ảnh phiếu được.
    // Đơn chưa giao, đã hủy, hoặc đã giao mà máy chủ chưa có khoản phải thu: báo trạng thái thật, không hiện "Đã thanh toán đủ".
    const billable = s.status === "delivered" && s.has_receivable === true;
    const status = s.status === "cancelled" ? t("slip.cancelled") : s.status !== "delivered" ? t("slip.notDelivered")
      : s.has_receivable !== true ? t("slip.noReceivable") : left <= 0 ? t("slip.paidFull")
      : s.paid > 0 ? t("slip.paidPart", { paid: money(s.paid), left: money(left) }) : t("slip.unpaid");
    o = Object.assign({}, o, { no: s.order_no != null ? s.order_no : o.no, bp: s.surcharge_bp, due: s.due_on, deliveryOn: s.delivery_on || o.deliveryOn });
    slipState.model = slipModel({ c, o, forCustomer, na, when, ef, left: qrAmount, shop, status });
    $("slip-body").innerHTML = `
      ${wholesale ? `<div class="seg slip-modes" role="group" aria-label="${esc(t("slip.modes"))}">
        <button type="button" class="${forCustomer ? "secondary" : "primary"}" data-slip-mode="app" aria-pressed="${!forCustomer}">${t("slip.modeApp")}</button>
        <button type="button" class="${forCustomer ? "primary" : "secondary"}" data-slip-mode="customer" aria-pressed="${forCustomer}">${t("slip.modeCustomer")}</button></div>` : ""}
      ${forCustomer ? "" : `<p class="warning small" data-slip-internal>${t("slip.internalBanner")}</p>`}
      <div class="slip" id="slip-paper" data-slip-view="${forCustomer ? "customer" : "app"}">
        ${slipShopHtml(shop)}
        <div class="slip-title">${t("slip.title")}</div>
        <dl class="kv slip-kv">
          <dt>${t("slip.no")}</dt><dd><b>#${esc(o.no)}</b></dd>
          <dt>${t("slip.customer")}</dt><dd>${esc(c.name)}</dd>
          <dt>${t("slip.place")}</dt><dd>${esc(o.place || na)}</dd>
          <dt>${t("slip.deliveredAt")}</dt><dd><b>${when ? `${when.hm} · ${fmtDate(when.date)}` : fmtDate(o.deliveryOn)}</b></dd>
          <dt>${t("slip.deliveredBy")}</dt><dd>${esc(o.deliveredBy || na)}</dd>
        </dl>
        <table class="slip-table"><thead><tr><th>${t("slip.product")}</th><th>${t("slip.qty")}</th><th>${t("slip.price")}</th><th>${t("slip.amount")}</th></tr></thead>
          <tbody>${ef.rows.map(l => `<tr data-slip-line><td>${esc(slipLineName(c, l.sku, forCustomer, l))}</td><td>${nf.format(l.qty)} ${unitText(l.unit)}</td>
            <td class="money">${nf.format(l.price)}</td><td class="money">${nf.format(l.amount)}</td></tr>`).join("")}</tbody></table>
        <div class="slip-sum">
          ${ef.bears ? `<div class="row" data-slip-bears><span>${t("slip.bears")}</span><span class="money">${money(ef.bears)}</span></div>` : ""}
          ${slipAdjRows(ef).map(r => `<div class="row"${r[2] ? ` ${r[2]}` : ""}><span>${r[0]}</span><span class="money">${r[1]}</span></div>`).join("")}
          <div class="row"><span>${t(ef.discount ? "order.goodsNet" : "order.goodsTotal")}</span><span class="money">${money(ef.goods)}</span></div>
          <div class="row"><span>${t("order.surchargeAmount")} (${pct(o.bp)}%)</span><span class="money">${money(ef.surcharge)}</span></div>
          <div class="row grand"><span>${t("order.grandTotal")}</span><span class="money">${money(ef.total)}</span></div>
          <div class="row"><span>${t("slip.due")}</span><span>${fmtDate(o.due)}</span></div>
          <div class="row"><span>${t("slip.paidStatus")}</span><span><b>${status}</b></span></div>
        </div>
        ${ef.adjusted ? `<p class="small muted" data-slip-adjusted>${t("slip.adjusted")}</p>` : ""}
        ${slipPayHtml(shop, c, qrAmount)}
        ${slipSignHtml()}
      </div>
      ${forCustomer && !billable ? `<p class="warning small" data-slip-nosave role="status">${esc(t("slip.noSave", { status }))}</p>` : ""}
      ${forCustomer && billable ? `<button type="button" class="primary" data-slip-save>${t("slip.saveImage")}</button>
      <p class="error small" data-slip-save-error role="alert" hidden></p><p class="notice" data-slip-save-notice role="status" hidden></p>` : ""}
      <p class="muted small center">${forCustomer ? t(wholesale ? "slip.hintWholesale" : "slip.hintRetail") : t("slip.hintApp")}</p>
      ${opts.notice ? `<p class="notice" data-slip-notice>${esc(opts.notice)}</p>` : ""}
      ${slipState.from === "report" && o.status === "delivered" && canAdjust() ? `<button type="button" class="primary" data-slip-adj>${t("rdo.adjust")}</button>` : ""}
      <button type="button" class="secondary" data-close-slip>${t("slip.close")}</button>`;
    $("slip").hidden = false;
  }
  function findOrder(id) {
    for (const c of D.customers) { const o = c.orders.find(x => x.id === id); if (o) return { c, o }; }
    return null;
  }
  // Mở một đơn từ nơi khác: đã giao thì mở phiếu, chưa giao hoặc đã hủy thì mở hồ sơ khách. Trả false nếu app chưa có đơn đó.
  function openOrder(id) {
    const f = findOrder(id); if (!f) return false;
    if (f.o.status === "delivered") openSlip(f.c, f.o); else openCustomer(f.c.id);
    return true;
  }
  const orderNoOf = id => { const f = findOrder(id); return f ? f.o.no : null; };

  // ---------- Màn 2: nhập đơn ----------
  function newOrder(customerId) {
    // Khóa "Lưu đơn" nằm trên chính đơn (o.locked, Codex 0514ca9..2316084 lỗi 7): đơn mới là đối tượng mới, không mang khóa của đơn cũ.
    state.order = { customerId: customerId || null, lines: [], deliveryDate: D.today,
      deliveryPlace: "", shippingPayer: "unknown", shippingCost: null, rateOverrideBp: null, delivered: true, paidNow: false,
      paidAmount: null,     // null = bằng tổng đơn đang hiện
      paidMethod: "", discount: 0, expenses: [],
      // Ngày thu của khoản trả ngay (Codex 70a3fe3..ae40cd8 lỗi 5): CHƯA chốt lúc tạo đơn trống (đơn trống có sẵn từ lúc vào app);
      // chốt khi bắt đầu nhập đơn thật sự (thêm hàng) hoặc khi bật "trả ngay" lần đầu (markOrderStart), luôn gửi kèm.
      payOn: null };
    // Ô thêm chi phí nằm sẵn trong trang, không vẽ lại theo đơn: chi phí gõ dở là của đơn trước, đơn mới thì trống (Codex 8083164..a073733 lỗi 4).
    $("exp-amount").value = ""; $("exp-note").value = ""; $("exp-error").hidden = true; expAskHide();
    if (customerId) applyCustomerToOrder();
  }
  function markOrderStart() { const o = state.order; if (o && !o.payOn) o.payOn = L.todayLocal(); }
  // prev: khách của đơn ngay trước đó (chưa có thì trống). Giá vốn chủ tự sửa đi theo dòng hàng; ghi chú của khách cũ thì không sang khách mới
  // (Codex dbd7a88..06f4f03 lỗi 4). Đơn chưa có khách, hoặc chọn lại đúng khách đó, thì ghi chú chủ gõ còn nguyên.
  function applyCustomerToOrder(prev) {
    const o = state.order, c = findCustomer(o.customerId);
    if (c.deliveryPlace) o.deliveryPlace = c.deliveryPlace;
    o.rateOverrideBp = null; moneyHold(o, "surcharge-rate", "");
    o.lines.forEach(l => {
      if (l.source !== "manual") Object.assign(l, L.priceFor(D, c, l.sku));
      if (!isOwner()) return;
      // Ô giá vốn bị xóa trống không phải giá vốn chủ sửa: không đi theo sang khách mới (Codex 06f4f03..7b50231 lỗi 5).
      if (l.cost === null || l.cost === undefined) l.costTouched = false;
      const { cost, costNote } = l; l.noteTouched = !!l.noteTouched && (!prev || prev === o.customerId);
      Object.assign(l, L.costFor(D, c, l.sku), l.costTouched ? { cost } : {}, l.noteTouched ? { costNote } : {});
    });
  }
  // Số liệu nền vừa tải lại mà đang có đơn nhập dở (Codex a073733..dbd7a88 lỗi 2, SAI LÃI): giá vốn chủ chưa tự sửa thì theo số mới, đúng như
  // máy chủ sẽ tự điền khi lưu. Giá bán, chi phí, ghi chú chủ đã gõ và ô đang gõ dở giữ nguyên. Đơn đang lưu hoặc đã khóa thì không đụng.
  let savingOrder = null;
  function syncOrder() {
    const o = state.order;
    if (!o || o.locked || o.done || o === savingOrder) return;
    const c = findCustomer(o.customerId);
    if (isOwner()) o.lines.forEach(l => {
      // Chủ sửa ô nào thì giữ ô đó, ô kia theo số mới: chỉ sửa giá vốn thì ghi chú vẫn theo ghi chú mới (Codex 06f4f03..7b50231 lỗi 4).
      const { cost, costNote } = l; Object.assign(l, L.costFor(D, c, l.sku), l.costTouched ? { cost } : {}, l.noteTouched ? { costNote } : {});
    });
    if (state.screen === "order") keepFocus(() => renderOrder(true));
  }
  const stepOf = sku => productOf(sku).unit === "piece" ? 1 : 0.5;

  // Giá vốn trong đơn thu gọn một dòng, bấm mới mở để sửa. Chỉ là cách hiện: giá vốn, ghi chú vẫn nằm trong dòng đơn và gửi đi như cũ.
  const costOpen = new WeakSet();   // các dòng đơn đang mở ô giá vốn
  // Phần chữ tính từ số của dòng (thành tiền, nguồn giá, giá vốn, lãi): thay tại chỗ, không đụng ô đang gõ.
  const lineParts = (old, n) => [".line-amount", ".price-source", ".cost-head", ".cost-source"].forEach(k => { if (old.querySelector(k)) old.querySelector(k).replaceWith(n.querySelector(k)); });
  // Ô Đơn giá, Giá vốn của đơn đang nhập (27/12/2026, SAI TIỀN): app chấm lại số trong lúc gõ, nên trên iPhone (WebKit) rời ô KHÔNG có sự kiện "change".
  // Vì vậy đọc ô vào đơn ngay khi gõ (input), đọc lại lúc rời ô và lúc Lưu. Trả true nếu số trong đơn vừa đổi. Ô đang có chữ sai thì bỏ qua.
  const lineOf = new WeakMap();   // ô -> dòng đơn của nó: dòng vừa bị xóa thì ô cũ không được ghi vào dòng khác
  let priceWas = {};   // giá, nguồn giá trước lần gõ này: gõ rồi trả về đúng số cũ thì coi như chưa sửa
  function readLineMoney(el) {
    const o = state.order, l = lineOf.get(el), v = el.value.trim();
    if (!o || !l || !o.lines.includes(l) || moneyBad(el)) return false;
    const now = v === "" ? null : Math.max(0, Math.round(Number(v) || 0)), was = JSON.stringify(l);
    if (el.dataset.price !== undefined) {
      if (priceWas.el !== el) priceWas = { el, v: { price: l.price, source: l.source, phPrice: l.phPrice } };
      if (v === el.defaultValue) Object.assign(l, priceWas.v); else { l.price = now || 0; l.source = "manual"; delete l.phPrice; }
    } else {
      l.cost = now;
      // Sửa về đúng số tự điền thì coi như chưa sửa, không thì giá vốn này đi theo sang khách khác (Codex dbd7a88..06f4f03 lỗi 4).
      const auto = L.costFor(D, findCustomer(o.customerId), l.sku), note = l.costNote; l.costTouched = l.cost !== auto.cost;
      if (!l.costTouched) Object.assign(l, auto, l.noteTouched ? { costNote: note } : {});
    }
    return JSON.stringify(l) !== was;
  }
  function showLineMoney(el) {
    const tmp = document.createElement("ul"), l = lineOf.get(el);
    tmp.innerHTML = lineHtml(l, state.order.lines.indexOf(l));
    lineParts(el.closest("#order-lines > li"), tmp.firstElementChild); renderTotals();
  }
  // Ô Số lượng (N01, 28/12/2026): đọc vào đơn, tính thành tiền và tổng NGAY khi gõ như ô giá. Không vẽ lại dòng, không viết lại chữ trong ô: rời ô mới làm tròn.
  // Tính theo miếng thì không có số lẻ: tiền đã theo số làm tròn từ lúc gõ.
  // N02 (29/12/2026, SAI TIỀN 10 LẦN): ô type="number" ở Chrome tiếng Anh bỏ mất dấu phẩy, gõ 1,5 kg thành 15 kg. Nay ô là ô chữ, app tự đọc: phẩy hay chấm đều
  // là phần lẻ. Không chắc thì không đoán: báo tại ô, chặn Lưu, đơn giữ số gần nhất đọc được. "1.500" (chấm rồi đúng ba số) có thể là 1,5 hay một nghìn
  // rưỡi nên phải viết lại, như ô số lượng ở màn Kho; "1,500" và "0.501" thì rõ. Trả { v: chữ số chuẩn cho L.qty3 } hoặc { bad: lời báo }; ô trống là 0 như trước.
  const qtyShow = q => String(q).replace(".", ",");
  function qtyParse(text, now) {
    const s = String(text).trim(), n = s.replace(",", ".");
    if (s === "") return { v: "0" };
    if (s === now && !s.includes(".")) return { v: n };   // đúng chữ app đã điền (có thể dài hơn 6 chữ số); chữ có dấu chấm thì app không bao giờ tự điền, luôn phải kiểm (N04)
    if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return { bad: t("order.qtyUnsure", { text: s, a: qtyShow(Number(s)), b: s.replace(".", "") }), unsure: true };
    if (/^\+?(\d{1,6}([.,]\d*)?|[.,]\d+)$/.test(s) || /^(\d+\.?\d*|\.\d+)e[+-]?\d+$/i.test(s) && Number.isFinite(L.qty3(n))) return { v: n };
    return { bad: t("order.qtyUnreadable", { text: s.slice(0, 40) }) };
  }
  // Mọi ô số có phần lẻ (data-dec) dùng chung chỗ đọc này: Số lượng ở Nhập đơn, Sửa đơn, Điều chỉnh, Sửa ghi sai, hàng hoàn về; tỉ lệ thu thêm; ba ô ở Cài đặt.
  // Như ô tiền: chỉ đổi cách HIỆN. Chỗ khác đọc .value vẫn nhận "1.5" như khi ô còn là type="number" (chữ sai thì ""); chữ người dùng thấy đọc bằng qtySee.
  // Mọi chỗ GHI phải gọi decStop(khung chứa ô) trước; mọi chỗ đọc ô vào bộ nhớ phải bỏ qua ô đang sai (decBad), như moneyStop và moneyBad.
  const DEC = 'type="text" inputmode="decimal" autocomplete="off" maxlength="40" data-dec';
  const qtySee = el => nativeValue.get.call(el);
  const qtyOf = el => {
    const l = el.dataset.qty === undefined ? null : ((state.order || {}).lines || [])[+el.dataset.qty], x = qtyParse(qtySee(el), l ? qtyShow(l.qty) : el.defaultValue);
    // Ô phần trăm: quá 100 thì báo, không tự hạ xuống 100 (N05). So trên từng chữ số, trước khi làm tròn: 100,000000000000001 cũng là quá (N07).
    if (!x.bad && el.dataset.max && L.decOver(x.v, el.dataset.max)) return { bad: t("num.overMax", { text: qtySee(el).trim(), max: el.dataset.max }) };
    return x.bad && el.dataset.dec === "num" && !x.unsure ? { bad: t("num.unreadable", { text: qtySee(el).trim().slice(0, 40) }) } : x;
  };
  const decBad = el => !!el && el.dataset.dec !== undefined && !!qtyOf(el).bad;
  // Chữ sai được giữ theo đối tượng đang nhập, màn vẽ lại vẫn còn (cùng chỗ giữ với ô tiền).
  function decOwner(el) {
    const o = state.order;
    if (el.dataset.qty !== undefined) return [o && o.lines[+el.dataset.qty], "qty"];
    if (el.id === "surcharge-rate") return [o, el.id];
    if (el.closest("#oform-body")) return [of.tok, el.dataset.oqty !== undefined ? "oqty:" + el.dataset.oqty : el.dataset.fixq !== undefined ? "fixq:" + el.dataset.fixq : el.id];
    return [null, ""];
  }
  function decField(el) {
    if (el.dataset.decOn) return;
    el.dataset.decOn = "1"; Object.defineProperty(el, "value", { configurable: true, get: () => qtySee(el).trim() === "" ? "" : qtyOf(el).v || "", set: v => nativeValue.set.call(el, v) });
    const held = heldText(...decOwner(el)); if (held) nativeValue.set.call(el, held);
    el.addEventListener("input", () => decHold(el), true);   // pha bắt: chạy trước mọi chỗ đọc .value
    qtyMark(el);
  }
  function decHold(el) { moneyHold(...decOwner(el), decBad(el) ? qtySee(el) : ""); qtyMark(el); }
  function qtyMark(el) {
    const box = el.closest(".stepper") || el, old = box.nextElementSibling, bad = qtyOf(el).bad;
    if (old && old.hasAttribute("data-qty-err")) old.remove();
    if (!bad) { el.removeAttribute("aria-invalid"); return false; }
    const p = document.createElement("p"); p.className = "error small money-err"; p.setAttribute("role", "alert"); p.dataset.qtyErr = ""; p.textContent = bad;
    el.setAttribute("aria-invalid", "true"); box.insertAdjacentElement("afterend", p); return true;
  }
  // Trước khi lưu: còn ô không đọc được trong khung này (không tính ô đang ẩn, ô khóa) thì báo tại ô, đưa tới ô đó, trả true để dừng.
  function decStop(root) { const bad = [...root.querySelectorAll("[data-dec]")].filter(el => !el.disabled && !el.closest("[hidden]") && qtyMark(el)); if (bad.length) bad[0].focus(); return bad.length > 0; }
  const decIn = id => $(id).querySelectorAll("[data-dec]").forEach(decField);
  // Tỉ lệ thu thêm của đơn đang nhập: chữ đang sai thì giữ; đúng số rồi thì giữ cách viết của người dùng ("3.25" hay "3,25").
  function showRate(o, bp) {
    const x = $("surcharge-rate"), held = heldText(o, "surcharge-rate"), v = bp / 100;
    if (held) { if (qtySee(x) !== held) x.value = held; } else if (qtySee(x).trim() === "" || decBad(x) || Number(x.value) !== v) x.value = qtyShow(v);
    qtyMark(x);
  }
  // Nút −, + và nút sản phẩm cộng vào số ĐANG HIỆN. Ô đang có chữ chưa rõ thì không biết cộng vào số nào: giữ nguyên chữ, báo, đưa tới ô đó (N03, 29/12/2026).
  // Chữ không có chữ số nào ("abc") thì không thể là một số lượng khác: nút đưa ô về số như trước.
  function setQty(l, q) {
    const el = $("order-lines").querySelector(`[data-qty="${state.order.lines.indexOf(l)}"]`);
    if (el && qtyMark(el) && /\d/.test(qtySee(el))) return void el.focus();
    l.qty = q; moneyHold(l, "qty", ""); renderOrder();
  }
  function readQty(el) {
    const l = state.order && state.order.lines[+el.dataset.qty]; if (!l) return;
    const x = qtyOf(el); decHold(el);
    if (!x.bad) l.qty = qtyIn(l.sku, x.v);
    el.closest("#order-lines > li").querySelector(".line-amount b").textContent = money(L.lineAmount(l.qty, l.price)); renderTotals();
  }
  // Trước khi lưu: ô nào khác số trong đơn thì lấy số trong ô, hiện tổng mới, báo, chưa gửi gì. Ô chưa ai gõ (còn nguyên số app điền) thì không tính là khác.
  function linesMoved() {
    // Số lượng: ô còn chữ khác số trong đơn (iPhone chạm Lưu mà chưa rời ô: gõ 1,5 miếng, đơn tính 2) thì cũng báo.
    const qty = [...$("order-lines").querySelectorAll("[data-qty]")].filter(x => qtySee(x) !== x.defaultValue && (readQty(x), Number(qtyOf(x).v) !== state.order.lines[+x.dataset.qty].qty));
    if (!qty.concat([...$("order-lines").querySelectorAll("[data-price], [data-cost]")].filter(x => x.value !== x.defaultValue && readLineMoney(x))).length) return false;
    renderOrder(); $("save-error").textContent = t("order.lineMoved", { now: money(L.totals(D, state.order).total) }); $("save-error").hidden = false; seePaid();
    return true;
  }
  // keep: vẽ lại do số liệu nền đổi, không phải do người dùng bấm: dòng hàng có ô đang gõ thì chỉ thay phần giá vốn, không thay ô đang gõ.
  function setOrderLines(html, keep) {
    const box = $("order-lines"), a = document.activeElement, li = keep && a && a.matches("input") ? a.closest("#order-lines > li") : null;
    if (!li) { box.innerHTML = html; return; }
    const tmp = document.createElement("ul"); tmp.innerHTML = html;
    [...tmp.children].forEach((n, i) => {
      const old = box.children[i];
      if (old !== li) return void box.replaceChild(n, old);
      lineParts(old, n);
      ["[data-cost]", "[data-cnote]"].forEach(k => {
        const x = old.querySelector(k), v = n.querySelector(k);
        // Ô đang có con trỏ (kể cả đang bôi đen để thay) thì không thay chữ, rời ô mới điền số mới: xem focusout (Codex dbd7a88..06f4f03 lỗi 6).
        if (x && x !== a && x.value === x.defaultValue) { x.defaultValue = v.defaultValue; x.value = v.defaultValue; }   // chưa gõ gì vào ô này
      });
    });
  }
  function lineHtml(l, i) {
    const c = findCustomer(state.order.customerId);
    const p = productOf(l.sku), step = stepOf(l.sku);
    const src = l.source === "promised" || l.source === "remembered" ? t("order.priceSource." + l.source, { date: l.date ? fmtDate(l.date) : t("common.na") })
      : l.source === "group" ? t(c && c.group === L.RETAIL_GROUP ? "order.priceSource.retail" : "order.priceSource.wholesale") : t("order.priceSource." + l.source);
    return `<li class="line">
      <div class="line-head"><span>${esc(p.name)}</span><button type="button" class="link" data-remove="${i}">${t("order.remove")}</button></div>
      <div class="line-grid">
        <div><div class="small muted">${t("order.qty")} (${unitText(p.unit)})</div>
          <div class="stepper"><button type="button" data-step="${i}" data-d="-${step}">−</button>
          <input ${DEC} value="${esc(heldText(l, "qty") || qtyShow(l.qty))}" data-qty="${i}">
          <button type="button" data-step="${i}" data-d="${step}">+</button></div></div>
        <div><div class="small muted">${t("order.unitPrice")}</div>
          <input class="price" type="number" inputmode="numeric" step="1000" min="0" value="${l.price}" data-price="${i}">
          <div class="price-source${l.source === "promised" || l.source === "remembered" ? " promised" : ""}">${src}</div></div>
      </div>
      <div class="line-amount">${t("order.lineAmount")}: <b class="money">${money(L.lineAmount(l.qty, l.price))}</b></div>
      ${isOwner() ? `<div class="cost-row"><div class="cost-head">
        <button type="button" class="cost-sum" data-ctoggle="${i}" aria-expanded="${costOpen.has(l)}">${l.cost === null || l.cost === undefined ? t("cost.cost") : t("cost.viewLine", { amount: money(l.cost), unit: unitText(p.unit) })}
          <span aria-hidden="true">${costOpen.has(l) ? "▴" : "▾"}</span></button>
        ${marginHtml(l.price, l.cost, p.unit)}${l.costNote && !costOpen.has(l) ? `<div class="small muted cost-noted">${esc(l.costNote)}</div>` : ""}</div>
        <div class="cost-edit"${costOpen.has(l) ? "" : " hidden"}><label><span class="small muted">${t("cost.label", { unit: unitText(p.unit) })}</span>
          <input class="price" type="number" inputmode="numeric" step="1000" min="0" value="${l.cost === null || l.cost === undefined ? "" : l.cost}" data-cost="${i}" aria-label="${esc(t("cost.label", { unit: unitText(p.unit) }) + " · " + p.name)}"></label>
        <div class="small cost-source${l.costSource === "customer" ? " promised" : ""}">${esc(costSourceText(l.costTouched ? "edited" : l.costSource, l.costDate))}</div>
        <input type="text" class="cost-note" maxlength="500" value="${esc(l.costNote || "")}" data-cnote="${i}" placeholder="${esc(t("cost.notePh"))}" aria-label="${esc(t("cost.notePh"))}"></div></div>` : ""}
    </li>`;
  }
  function renderOrder(keep) {
    if (!state.order) newOrder(null);
    const o = state.order, c = findCustomer(o.customerId);
    o.lines.forEach(l => { if (heldText(l, "cost")) costOpen.add(l); });   // giá vốn đang sai thì không thu gọn được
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

    setOrderLines(o.lines.length ? o.lines.map(lineHtml).join("") : `<li class="muted small">${t("order.noLines")}</li>`, keep === true);
    $("order-lines").querySelectorAll("[data-price], [data-cost]").forEach(x => { lineOf.set(x, o.lines[+(x.dataset.price ?? x.dataset.cost)]); moneyField(x); });
    decIn("order-lines");

    $("delivered-now").checked = o.delivered;
    $("paid-now").checked = o.paidNow;
    $("paid-now").disabled = !o.delivered;
    $("paid-now-row").classList.toggle("disabled", !o.delivered);
    $("paid-amount-row").hidden = !(o.delivered && o.paidNow);
    setMethod("paid-method", o.paidMethod);
    $("discount-block").hidden = !canDiscount();
    $("expense-block").hidden = !isOwner();
    if (isOwner()) renderOrderExpenses();
    if (document.activeElement !== $("order-discount")) $("order-discount").value = o.discount ? o.discount : "";
    orderDay();
    $("delivery-date").disabled = o.delivered;
    if (!(keep === true && document.activeElement === $("delivery-date"))) $("delivery-date").value = o.deliveryDate;
    $("delivery-place").value = o.deliveryPlace;
    $("shipping-payer").value = o.shippingPayer;
    $("shipping-cost-row").hidden = o.shippingPayer !== "shop";
    $("shipping-cost").value = o.shippingCost === null ? "" : o.shippingCost;
    renderTotals();
  }

  // Đơn "đã giao ngay" mở từ hôm trước: ngày giao là hôm nay. Đổi luôn số đang giữ và ô đang hiện, để ngày giao, hạn trả trên màn đúng là số sẽ lưu
  // (Codex 7334225 mục 8). Trả về true nếu vừa đổi. Đơn đang lưu hoặc đã khóa thì giữ nguyên như lúc bấm Lưu.
  function orderDay() {
    const o = state.order;
    if (!o || !o.delivered || state.busy || o.locked || o.done || o.deliveryDate === D.today) return false;
    o.deliveryDate = D.today; $("delivery-date").value = o.deliveryDate;
    return true;
  }
  // Tỉ lệ thu thêm của đơn đang nhập đổi vì số liệu nền (Cài đặt, hồ sơ khách), không phải do người dùng sửa ô tỉ lệ hay đổi khách: nhớ tỉ lệ người
  // dùng thấy NGAY TRƯỚC lần đổi gần nhất (o.bpWas) để lúc Lưu báo tổng đã đổi (Codex a073733..dbd7a88 lỗi 1, dbd7a88..06f4f03 lỗi 3, SAI TIỀN).
  // o.totalWas: tổng ĐÃ HIỆN ngay trước lần đổi đó; lời báo nêu số này, không tính lại theo hàng mới (N11, 31/12/2026: 200.000 chưa từng hiện).
  // seenRate: tỉ lệ ở lần hiện gần nhất; vẽ lúc màn Nhập đơn đang ẩn thì không tính là đã thấy.
  let seenRate = null;
  function noteRate(o, tt) {
    if (state.screen !== "order") return;
    const now = { o, cid: o.customerId, own: o.rateOverrideBp !== null && o.rateOverrideBp !== undefined, bp: tt.bp, tong: tt.total, hang: o.lines.some(l => l.qty > 0) }, s = seenRate;
    if (now.own || (s && s.o === o && s.cid !== now.cid)) delete o.bpWas;
    else if (s && s.o === o && !s.own && s.hang && s.bp !== now.bp) { o.bpWas = s.bp; o.totalWas = s.tong; }
    seenRate = now;
  }
  // Trước khi lưu: tổng đã đổi so với số người dùng thấy lúc nhập thì vẽ lại, báo, chưa gửi gì; bấm Lưu lần nữa là đồng ý tổng mới. Trả true để dừng.
  function totalMoved(o) {
    const tt = L.totals(D, o); noteRate(o, tt);
    if (o.bpWas === undefined) return false;
    const bp = o.bpWas, doi = L.totals(D, Object.assign({}, o, { rateOverrideBp: bp })).total !== tt.total, auto = paidAuto(o), seen = auto !== null && paidSeen && paidSeen.o === o ? paidSeen.v : null;
    // Số cũ trong lời báo: số trả ngay tự điền đã thấy (hoặc đã hiện lúc hỏi chi phí) nếu nó khác số mới; không thì tổng đã hiện trước khi tỉ lệ đổi. Trùng số mới thì không có gì để báo.
    const was = seen !== null && seen !== auto ? Number(seen) : o.totalWas; delete o.bpWas; delete o.totalWas;
    if (!doi || was === tt.total) return false;
    renderOrder(); showPaid(o, tt);
    $("save-error").textContent = t("order.totalMoved", { from: pct(bp), to: pct(tt.bp), was: money(was), now: money(tt.total) }); $("save-error").hidden = false; seePaid();
    return true;
  }

  // Ô trả ngay: số gửi đi luôn là số ĐANG HIỆN trong ô lúc bấm Lưu. Ô có con trỏ thì không tự vẽ lại, nên có thể còn số cũ: lúc Lưu mà khác số sẽ
  // gửi thì điền lại, báo, chưa gửi gì (Codex dbd7a88..06f4f03 lỗi 3).
  // Ô bị xóa trống (o.paidBlank) thì vẽ lại vẫn để trống, tới khi gõ số hoặc bấm Lưu: không tự điền lại sau lưng người dùng.
  const paidFull = (o, tt) => String(o.paidAmount === null ? tt.total : o.paidAmount), paidText = (o, tt) => o.paidBlank ? "" : paidFull(o, tt);
  const showPaid = (o, tt) => { $("paid-amount").value = paidText(o, tt); };
  // C05 (28/12/2026, SAI TIỀN THU): số tự điền đổi theo số lượng, giá, chiết khấu... NGAY trong lúc gõ hoặc lúc ngón tay chạm Lưu, nên nhìn ô thì
  // không biết nó vừa đổi. Nhớ số tự điền ở lần gần nhất người dùng chuyển sang ô khác hay bấm chỗ khác (paidSeen); đang ở trong ô mà bấm thẳng Lưu
  // thì so với số đó. Số chủ gõ tay (paidAmount khác null) thì giữ, không so.
  let paidSeen = null;   // { o: đơn, v: số tự điền đã thấy }
  const paidAuto = o => o.delivered && o.paidNow && o.paidAmount === null && !o.paidBlank ? String(L.totals(D, o).total) : null;
  function seePaid() { const o = state.order; paidSeen = D && o ? { o, v: paidAuto(o) } : null; }
  // Bật (hoặc tắt) Trả ngay: số vừa hiện ra là mốc mới, lấy NGAY trong chỗ xử lý đó. Không chờ click hay focusin: click của ô chọn tới trước khi đơn đổi, còn Safari không
  // đưa con trỏ vào nút khi bấm. Đang hỏi khoản chi phí thì mốc của câu hỏi cũng theo số này (C12, 30/12/2026, SAI TIỀN THU).
  function paidTurned() { seePaid(); if (expAsked && expAsked.o === state.order) expAsked.v = paidAuto(state.order); }
  function paidMoved(o) {
    const tt = L.totals(D, o), auto = paidAuto(o), seen = auto !== null && paidSeen && paidSeen.o === o ? paidSeen.v : null;
    let was = $("paid-amount").value;
    if (was === paidFull(o, tt) && seen !== null) was = seen;
    if (!(o.delivered && o.paidNow) || was === paidFull(o, tt)) return false;
    o.paidBlank = false; showPaid(o, tt); seePaid();
    $("save-error").textContent = t("order.paidMoved", { was: was === "" ? t("order.paidBlank") : money(Number(was)), now: money(Number(paidFull(o, tt))) }); $("save-error").hidden = false;
    return true;
  }

  function renderTotals() {
    if (!D || !state.order) return;   // đã rời phiên trong lúc đang lưu đơn
    orderDay();
    const o = state.order, c = findCustomer(o.customerId);
    const tt = L.totals(D, o);
    noteRate(o, tt);
    if (document.activeElement !== $("surcharge-rate")) showRate(o, tt.bp);
    $("surcharge-source").textContent = t("order.surchargeRateSource." + tt.source);
    $("totals").innerHTML = `
      ${tt.discount ? `<div class="row"><span>${t("order.goodsGross")}</span><span class="money" id="goods-gross">${money(tt.gross)}</span></div>
      <div class="row"><span>${t("order.discountRow")}</span><span class="money" id="discount-total">−${money(tt.discount)}</span></div>` : ""}
      <div class="row"><span>${t(tt.discount ? "order.goodsNet" : "order.goodsTotal")}</span><b class="money" id="goods-total">${money(tt.goods)}</b></div>
      <div class="row"><span>${t("order.surchargeAmount")} (${pct(tt.bp)}%)</span><b class="money" id="surcharge-total">${money(tt.surcharge)}</b></div>
      <div class="row grand"><span>${t("order.grandTotal")}</span><span class="money" id="grand-total">${money(tt.total)}</span></div>
      <div class="due">${t("order.dueDate")}: <b>${fmtDate(tt.due)}</b>${tt.payDays !== null ? " · " + t("order.dueDateHint", { n: tt.payDays }) : ""}</div>
      ${isOwner() && o.lines.some(l => l.qty > 0) ? profitHtml(newOrderProfit(o, tt)) : ""}`;
    if (document.activeElement !== $("paid-amount")) showPaid(o, tt);
    renderPhieu(tt);
    $("save-total").hidden = !o.lines.length;
    $("save-total").innerHTML = `<span class="small muted">${t("order.grandTotal")}</span><b class="money">${money(tt.total)}</b>`;
    const ok = !!c && o.lines.some(l => l.qty > 0) && !state.busy && !o.locked && !o.done;
    $("save-order").disabled = !ok; askLook();
    if (!ok) expAskHide();
    $("save-hint").textContent = c && o.lines.some(l => l.qty > 0) ? "" : t("order.saveDisabled");
  }

  // Lãi của đơn đang nhập (chỉ chủ): tiền hàng sau chiết khấu − giá vốn − chi phí phát sinh (cước HH86 chịu + các khoản ghi thêm, kể cả khoản
  // đang gõ chưa bấm Thêm, như ô chi phí của đơn đã lưu; chủ chốt 22/12/2026).
  // ---------- Dán phiếu (chủ chốt 23/12/2026) ----------
  // Chủ báo đơn qua Claude, chép phiếu chữ, dán vào đây: app chỉ ĐIỀN Ô như gõ tay, không tự lưu, không gửi gì. Lưu vẫn qua saveOrder với mọi chốt.
  // Không đoán: thứ gì đọc không chắc thì không điền và hiện đúng dòng đó. Mẫu phiếu: docs/mau-phieu.md.
  const ph = { o: null, html: "" };   // o: đơn đang ứng với chữ trong ô dán; html: khối kết quả đang hiện
  const phKey = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();   // so tên: bỏ qua hoa thường, dấu câu; GIỮ dấu tiếng Việt
  const phPlain = s => L.normalize(s).replace(/₫/g, "d").replace(/\s+/g, " ").trim();
  // Số tiền: trả { v } hoặc { bad: lý do }. unit: đơn vị của sản phẩm, cho phép "/kg" ở cuối giá.
  function phMoney(raw, unit) {
    let s = phPlain(raw);
    const per = /^(.*?) ?\/ ?([a-z]+)$/.exec(s);
    if (per) { if (!unit || PH_UNIT[per[2]] !== unit) return { bad: t("phieu.bad.per") }; s = per[1]; }
    const x = /^(\d[\d., ]*?) ?(k|nghin|ngan|tr|trieu|d|dong|vnd)?$/.exec(s);
    if (!x) return { bad: t("phieu.bad.money") };
    const n = x[1], mul = { k: 1000, nghin: 1000, ngan: 1000, tr: 1000000, trieu: 1000000 }[x[2]];
    let v;
    if (mul) {   // 380k, 1,5tr, 1.5 triệu. "1.250k" có thể là 1.250 đồng hoặc 1.250.000 đồng: hỏi lại
      const y = /^(0|[1-9]\d{0,4})(?:[.,](\d{1,2}))?$/.exec(n);
      if (!y) return { bad: t("phieu.bad.moneyK") };
      v = Number(y[1]) * mul + Number((y[2] || "").padEnd(2, "0")) * mul / 100;
    } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(n) || /^[1-9]\d{0,2}( \d{3})+$/.test(n)) v = Number(n.replace(/[. ]/g, ""));
    else if (/^(0|[1-9]\d{3,})$/.test(n)) v = Number(n);
    else return { bad: t(/^\d+$/.test(n) ? "phieu.bad.moneySmall" : "phieu.bad.money") };   // "380" không biết là đồng hay nghìn
    return Number.isInteger(v) && v <= 1e11 ? { v } : { bad: t("phieu.bad.money") };
  }
  const PH_UNIT = { kg: "kg", kilo: "kg", kilogam: "kg", ky: "kg", ki: "kg", mieng: "piece" };
  // Số lượng: bắt buộc có đơn vị, đúng đơn vị của sản phẩm.
  function phQty(raw, unit) {
    const x = /^(\d[\d.,]*) ?([a-z]*)$/.exec(phPlain(raw));
    if (!x) return { bad: t("phieu.bad.qty") };
    if (!x[2]) return { bad: t("phieu.bad.noUnit", { unit: unitText(unit) }) };
    if (PH_UNIT[x[2]] !== unit) return { bad: t("phieu.bad.unit", { unit: unitText(unit) }) };
    const n = x[1];
    if (unit === "piece") { if (!/^[1-9]\d{0,4}$/.test(n)) return { bad: t("phieu.bad.piece") }; return { v: Number(n) }; }
    if (/^[1-9]\d*[.,]\d{3}$/.test(n)) return { bad: t("phieu.bad.qty3") };   // "1.500 kg": một phẩy rưỡi hay một nghìn rưỡi
    if (!/^(0|[1-9]\d{0,4})([.,]\d{1,2})?$/.test(n) && !/^0[.,]\d{3}$/.test(n)) return { bad: t("phieu.bad.qty") };
    const v = L.qty3(n.replace(",", "."));
    return v > 0 ? { v } : { bad: t("phieu.bad.qty") };
  }
  // Ngày: phải đủ ngày, tháng, năm 4 số và là ngày có thật.
  function phDate(raw) {
    const s = phPlain(raw).replace(/^ngay /, ""), a = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!a && !b) return null;
    const iso = a ? `${a[3]}-${a[2].padStart(2, "0")}-${a[1].padStart(2, "0")}` : s;
    const d = new Date(iso + "T00:00:00Z");
    return !isNaN(d) && d.toISOString().slice(0, 10) === iso && iso >= "2020-01-01" && iso <= "2099-12-31" ? iso : null;
  }
  // Khớp tên: đúng từng chữ (kể cả dấu). Phiếu gõ không dấu thì mới so không dấu.
  function phName(text, names) {
    const k = phKey(text); if (!k) return false;
    const bare = L.normalize(k) === k;
    return names.some(n => n && (phKey(n) === k || (bare && L.normalize(phKey(n)) === k)));
  }
  const phPhone = s => L.digits(s).replace(/^84(?=\d{9}$)/, "0"), phIsPhone = s => /^[+\d][\d .()-]*$/.test(s.trim());
  const phonesOf = c => String(c.phone || "").split(/[/,;]/).map(phPhone).filter(Boolean);
  // Khách: mỗi mã, tên, số điện thoại trong phiếu có thể chỉ ai (xét cả mã, tên lẫn số điện thoại của mọi khách), rồi lấy người khớp TẤT CẢ. Phải còn đúng
  // một người. Mâu thuẫn, hay còn hơn một người, thì không chọn thay (Codex 5c95a8b..438455e lỗi 3).
  function phCustomer(clues) {
    let set = D.customers, note = "", clash = false;
    const strangers = [];
    for (const raw of clues) {
      const code = /^kh[- ]?(\d+)$/i.exec(raw.trim()), phone = phIsPhone(raw) ? phPhone(raw) : "";
      const hit = D.customers.filter(c => phName(raw, [c.name, c.code, c.code + " " + c.name, c.name + " " + c.code]) || (code && phKey(c.code) === "kh " + code[1])
        || (phone.length >= 9 && (phonesOf(c).includes(phone) || (phIsPhone(c.name) && phPhone(c.name) === phone))));
      if (!hit.length && phone) { if (phone.length < 9) return { bad: t("phieu.bad.phone") }; strangers.push(phone); continue; }   // số không của khách nào
      if (hit.length && set.length && !set.some(c => hit.includes(c))) clash = true;
      set = set.filter(c => hit.includes(c));
    }
    if (clash) return { bad: t("phieu.bad.customerClash") };
    if (strangers.length) {   // số lạ: chỉ chấp nhận khi khách đã khớp theo mã, tên và hồ sơ chưa có số nào
      if (set === D.customers || new Set(strangers).size > 1) return { bad: t("phieu.bad.customer0") };
      if (set.length === 1) { if (phonesOf(set[0]).length) return { bad: t("phieu.bad.phoneOther") }; note = t("phieu.phoneNew"); }
    }
    return set.length === 1 ? { c: set[0], note } : { bad: set.length ? t("phieu.bad.customerN", { n: set.length }) : t("phieu.bad.customer0") };
  }
  function phProduct(text) {
    const names = p => [p.sku, p.name, p.slipName, p.sku + " " + p.name, p.name + " " + p.sku].filter(Boolean);
    const set = D.products.filter(p => phName(text, names(p)));
    if (set.length === 1) return { p: set[0] };
    const near = D.products.filter(p => L.similarName(text, p.name)).slice(0, 3).map(p => p.name);
    return { bad: t(set.length ? "phieu.bad.productN" : "phieu.bad.product0") + (near.length ? " " + t("phieu.near", { names: near.join("; ") }) : "") };
  }
  // Một dòng hàng: tên | 10 kg | giá 380.000 | vốn 300.000. Có một phần không rõ thì cả dòng không điền.
  function phLine(text, items) {
    const [name, ...parts] = text.split("|").map(x => x.trim()).filter(Boolean);
    const pr = phProduct(name || ""); if (pr.bad) return pr;
    const unit = pr.p.unit, it = { sku: pr.p.sku };
    for (const raw of parts) {
      const s = phPlain(raw), x = /^(gia von|von|gia ban|gia|so luong|sl)(?: ?: ?| |(?=\d))(.+)$/.exec(s);
      const k = !x ? "qty" : /von/.test(x[1]) ? "cost" : /^gia/.test(x[1]) ? "price" : "qty", v = x ? x[2] : s;
      if (it[k] !== undefined) return { bad: t("phieu.bad.twice", { part: raw }) };
      if (!x && !/^\d/.test(s)) return { bad: t("phieu.bad.part", { part: raw }) };
      if (!x && phMoney(s, unit).v !== undefined && !/^\d+$/.test(s)) return { bad: t("phieu.bad.whatMoney", { part: raw }) };
      const r = k === "qty" ? phQty(v, unit) : phMoney(v, unit);
      if (r.bad) return { bad: `“${raw}”: ${r.bad}` };
      it[k] = r.v;
    }
    if (it.qty === undefined) return { bad: t("phieu.bad.noQty") };
    if (items.some(y => y.sku === it.sku)) return { bad: t("phieu.bad.sameProduct") };
    return { it };
  }
  // Tên mục (không dấu) → mục. Mục khác, app không hiểu thì hiện nguyên dòng.
  const PH_KEYS = { customer: ["khach", "khach hang", "ten khach", "ma khach"], phone: ["sdt", "so dien thoai", "dien thoai"], line: ["hang", "san pham", "mat hang"],
    deliver: ["giao", "giao hang", "ngay giao"], place: ["noi giao", "diem giao", "dia chi giao"], ship: ["cuoc", "ship", "phi ship"], discount: ["chiet khau", "giam gia"], rate: ["thu them"],
    note: ["ghi chu"], due: ["han tra"], total: ["tong", "tong tien", "tong cong"], paid: ["tra ngay", "da tra", "khach tra", "da thu", "tien thu", "thu tien", "dat coc", "coc", "thanh toan"] };
  const PH_ORDER = ["deliver", "place", "ship", "discount", "rate", "due", "total"];
  // Đọc cả phiếu, chưa đổi gì ở đơn. Trả { stop } khi không dùng được, còn lại là những gì đọc chắc và danh sách chỗ chưa điền.
  function readPhieu(text) {
    const r = { items: [], issues: [], notes: [], info: [], seen: new Set() }, clues = [], cusLines = [], one = {};
    const bad = (line, why, kind) => r.issues.push({ line, why, kind });
    let heads = 0, any = false, mid = false;
    const lines = text.normalize("NFC").replace(/[\u200b-\u200d\u2060\ufeff]/g, "").replace(/[\u00a0\u202f\u2009]/g, " ").split(/\r\n?|\n/)
      .map(x => x.replace(/\*\*/g, "").replace(/^\s*[-•*]\s+/, "").trim()).filter(x => /[\p{L}\p{N}]/u.test(x));
    for (const line of lines) {
      const head = /^phieu (?:nhap )?don(?: hang)?(?: hh86)?( .*)?$/.exec(phPlain(line).replace(/[^a-z0-9 ]+/g, " ").replace(/ +/g, " ").trim());
      // Tiêu đề phải đứng trước mọi mục. Có mục nào ở trên nó thì phía trên là một phiếu khác (Codex 5c95a8b..438455e lỗi 4).
      if (head) { if (heads++) return { stop: t("phieu.stop.two") }; if (any) return { stop: t("phieu.stop.above") }; if (head[1]) bad(line, t("phieu.bad.unknown")); continue; }
      const m = /^([^:：]{1,40})[:：](.*)$/.exec(line), k = m && Object.keys(PH_KEYS).find(x => PH_KEYS[x].includes(phPlain(m[1]))), v = m ? m[2].trim() : "";
      if (!k) { bad(line, t("phieu.bad.unknown")); continue; }
      any = true;
      // Không có tiêu đề mà khách nằm giữa hai dòng hàng (hàng, khách, hàng): cũng là hai phiếu dán liền. Khách ở cuối phiếu thì vẫn nhận.
      if (r.seen.has("line")) { if (k === "customer" || k === "phone") mid = true; else if (k === "line" && mid) return { stop: t("phieu.stop.middle") }; }
      if (!v) continue;   // để trống: coi như không ghi
      r.seen.add(k);
      if (k === "customer" || k === "phone") { if (cusLines.some(x => x.k === k)) return { stop: t("phieu.stop.two") }; cusLines.push({ k, line }); clues.push(...v.split("|").map(x => x.trim()).filter(Boolean)); }
      else if (k === "line") { const x = phLine(v, r.items); if (x.bad) bad(line, x.bad); else r.items.push(Object.assign(x.it, { line })); }
      else if (k === "note") r.notes.push(v);
      else if (k === "paid") bad(line, t("phieu.bad.paid"));
      else (one[k] = one[k] || []).push({ line, v });
    }
    if (!r.seen.has("line")) return { stop: t("phieu.stop.noLine") };
    if (clues.length) { const x = phCustomer(clues); if (x.bad) bad(cusLines.map(y => y.line).join(" · "), x.bad, "customer"); else { r.customerId = x.c.id; if (x.note) r.info.push(x.note); } }
    else bad("", t("phieu.bad.noCustomer"), "customer");
    for (const k of PH_ORDER) {
      const xs = one[k]; if (!xs) continue;
      if (xs.length > 1) { bad(xs.map(x => x.line).join(" · "), t(k === "deliver" ? "phieu.bad.deliver" : "phieu.bad.dup")); continue; }
      const { line, v } = xs[0], s = phPlain(v), fail = why => bad(line, why);
      if (k === "deliver") {
        if (/^(giao |da giao )?(ngay|luon)$/.test(s) && !/ngày/i.test(v)) r.now = true;
        else { const d = phDate(v); if (d) { r.date = d; if (d < D.today) r.info.push(t("phieu.past", { date: fmtDate(d) })); } else fail(t("phieu.bad.deliver")); }
      } else if (k === "place") r.place = v;
      else if (k === "ship") {
        const x = /^(khach hang|khach|hh86|shop|cua hang|chua ro)(?: chiu| tra)?(?: ?[|,:] ?| |$)(.*)$/.exec(s);
        if (!x) { fail(t("phieu.bad.ship")); continue; }
        r.payer = /^khach/.test(x[1]) ? "customer" : x[1] === "chua ro" ? "unknown" : "shop";
        if (!x[2]) continue;
        const y = r.payer === "shop" ? phMoney(x[2]) : { bad: t("phieu.bad.shipNoBox") };
        if (y.bad) bad(line, r.payer === "shop" ? t("phieu.bad.shipCost") + " " + y.bad : y.bad); else r.shipCost = y.v;
      } else if (k === "discount") {
        const y = s === "khong" ? { v: 0 } : phMoney(v);
        if (y.bad) fail(y.bad); else if (y.v && !canDiscount()) fail(t("phieu.bad.role")); else r.discount = y.v;
      } else if (k === "rate") {
        const y = /^(\d{1,3})(?:[.,](\d{1,2}))? ?%$/.exec(s), bp = s === "khong" ? 0 : y ? Number(y[1]) * 100 + Number((y[2] || "").padEnd(2, "0")) : null;
        if (bp === null || bp > 10000) fail(t("phieu.bad.rate")); else r.bp = bp;
      } else if (k === "due") { const d = phDate(v); if (d) r.due = d; else fail(t("phieu.bad.due")); }
      else { const y = phMoney(v); if (y.bad) fail(y.bad); else r.total = y.v; }
    }
    if (!isOwner() && r.items.some(x => x.cost !== undefined)) { r.items.forEach(x => { if (x.cost !== undefined) { bad(x.line, t("phieu.bad.costRole")); delete x.cost; } }); }
    return r;
  }
  // Đơn đang nhập dở: có khách, có hàng, hoặc đã sửa ô nào khác lúc mở đơn mới.
  function orderDirty(o) {
    return !!o && (!!o.customerId || o.lines.length > 0 || !o.delivered || o.paidNow || !!o.deliveryPlace || o.shippingPayer !== "unknown" || !!o.discount || o.rateOverrideBp !== null || o.expenses.length > 0
      || !!$("exp-amount").value || !!$("exp-note").value.trim() || !!heldText(o, "order-discount") || !!heldText(o, "surcharge-rate"));
  }
  function openPhieu() {
    if (ph.o !== state.order) $("phieu-text").value = "";   // phiếu lần trước đã lưu hoặc đã sang đơn khác
    ph.o = state.order;
    phieuAsk(false); $("phieu-error").hidden = true;
    $("phieu").hidden = false; $("phieu-text").focus();
  }
  function phieuAsk(on) { $("phieu-ask-text").textContent = t(state.order && state.order.locked ? "phieu.askSent" : "phieu.ask"); $("phieu-ask").hidden = !on; $("phieu-fill").hidden = on; if (on) $("phieu-yes").focus(); }
  function phieuStop(html) { phieuAsk(false); $("phieu-error").innerHTML = html; $("phieu-error").hidden = false; }
  const phIssueHtml = x => `<li>${x.line ? `<b>${esc(x.line)}</b><br>` : ""}${esc(x.why)}</li>`;
  function fillPhieu(sure) {
    if (!D || $("phieu").hidden) return;
    if (state.busy) return phieuStop(esc(t("phieu.stop.busy")));
    const text = $("phieu-text").value;
    $("phieu-error").hidden = true;
    if (!text.trim()) return phieuStop(esc(t("phieu.stop.empty")));
    if (text.length > 20000) return phieuStop(esc(t("phieu.stop.long")));
    const r = readPhieu(text);
    if (r.stop) return phieuStop(esc(r.stop));
    if (!r.items.length) return phieuStop(`${esc(t("phieu.stop.noGood"))}<ul>${r.issues.map(phIssueHtml).join("")}</ul>`);
    if (sure !== true && orderDirty(state.order)) return phieuAsk(true);
    useSlip(r);
    ph.o = state.order;
    $("phieu").hidden = true; phieuAsk(false);
    renderOrder();
    window.scrollTo(0, 0); $("phieu-result").focus({ preventScroll: true });
  }
  // Điền những gì đọc chắc (từ phiếu dán, hoặc từ đơn nháp của kênh kế hoạch) vào một đơn mới. Chỉ điền ô, không gửi gì.
  function useSlip(r) {
    const old = state.order;
    // Đơn cũ đã gửi dở (khóa nút Lưu): lời báo của nó không được mất khi sang đơn mới.
    if (old && old.lockBy) { const x = old.lockBy; if (ended(x.w, "unknown")) tellLate(x.cid, x.text, x.name, x.w); $("save-error").prepend(t("order.earlierSave", { name: x.name }) + " "); }
    else $("save-error").hidden = true;
    newOrder(r.customerId || null);
    markOrderStart();
    const o = state.order, c = findCustomer(o.customerId);
    if (r.date) { o.delivered = false; o.deliveryDate = r.date; }
    if (r.place !== undefined) o.deliveryPlace = r.place;
    if (r.payer) o.shippingPayer = r.payer;
    if (r.shipCost !== undefined) o.shippingCost = r.shipCost;
    if (r.discount !== undefined) o.discount = r.discount;
    if (r.bp !== undefined) { o.rateOverrideBp = r.bp; moneyHold(o, "surcharge-rate", ""); }
    r.items.forEach(x => {
      const l = Object.assign({ sku: x.sku, qty: x.qty, phPrice: x.price }, L.priceFor(D, c, x.sku), isOwner() ? Object.assign(L.costFor(D, c, x.sku), { costTouched: false }) : {});
      phieuPrice(l, c);
      // Giá vốn ghi trong phiếu là giá vốn chủ đã định cho đơn này, kể cả khi bằng số app đang có: số nền đổi sau đó không được thay lặng lẽ.
      // Lúc lưu vẫn so với số máy chủ vừa điền, bằng nhau thì không ghi thêm dòng (Codex 5c95a8b..438455e lỗi 2).
      if (x.cost !== undefined && isOwner()) { l.cost = x.cost; l.costTouched = true; }
      o.lines.push(l);
    });
    o.phieu = { nhap: r.nhap || null, n: r.items.length, place: r.place, bp: r.bp, due: r.due, total: r.total, issues: r.issues, notes: r.notes, info: r.info,
      missing: ["deliver", "place", "ship", "discount", "rate"].filter(k => !r.seen.has(k) && !(k === "discount" && !canDiscount())) };
  }
  // Duyệt một đơn nháp của kênh kế hoạch (docs/cua-duet.md mục 2): mở màn Nhập đơn đã điền sẵn. CHƯA ghi gì: bấm Lưu đơn mới có đơn, qua đúng saveOrder.
  // Thiếu thì để trống và nêu ra, không tự đoán: chưa nói ngày giao thì không để "đã giao hôm nay" như đơn gõ tay, vì lưu là thành nợ ngay.
  // Trả "busy" (đang lưu đơn khác), "ask" (đang có đơn nhập dở, chưa thay gì) hoặc "ok".
  function openDraft(x, sure) {
    if (state.busy) return "busy";
    if (sure !== true && orderDirty(state.order)) return state.order.locked ? "askSent" : "ask";
    const r = { nhap: { so: x.so, cau: x.cau }, items: [], issues: [], notes: x.ghi_chu ? [x.ghi_chu] : [], info: [], seen: new Set(["deliver"]) };
    if (findCustomer(x.khach)) r.customerId = x.khach; else r.issues.push({ line: "", why: t("dnhap.noCustomer"), kind: "customer" });
    x.dong.forEach(d => {
      const p = D.products.find(y => y.sku === d.sku);
      if (!p || p.unit !== d.don_vi) { r.issues.push({ line: d.ten, why: t("dnhap.noProduct") }); return; }
      if (d.so_luong === null) r.issues.push({ line: d.ten, why: t("dnhap.noQty"), kind: "qty", sku: d.sku });
      r.items.push({ sku: d.sku, qty: d.so_luong === null ? 0 : d.so_luong, price: d.gia === null ? undefined : d.gia });
    });
    if (!x.giao) r.issues.push({ line: "", why: t("dnhap.noDate"), kind: "deliver" });
    else if (x.giao < D.today) r.issues.push({ line: "", why: t("dnhap.pastDate", { date: fmtDate(x.giao) }), kind: "past", date: x.giao });
    useSlip(r);
    const o = state.order; o.delivered = false; o.deliveryDate = x.giao || ""; o.draftId = x.id;
    show("order"); renderOrder();
    window.scrollTo(0, 0); $("phieu-result").focus({ preventScroll: true });
    return "ok";
  }
  // l.phPrice: giá bán phiếu ghi cho CHÍNH dòng này (nằm trên dòng; xóa dòng thì hết, chủ sửa tay ô giá thì bỏ). Trùng giá app tự điền cho khách thì lấy
  // nguồn giá của app, khác thì là giá gõ tay; chọn khách trước hay sau khi dán đều ra như nhau (Codex 5c95a8b..438455e lỗi 1, 7).
  function phieuPrice(l, c) {
    if (l.phPrice === undefined) return;
    const auto = L.priceFor(D, c, l.sku);
    Object.assign(l, auto.source !== "none" && auto.price === l.phPrice ? auto : { price: l.phPrice, source: "manual" });
  }
  // Chọn hay đổi khách sau khi dán: app điền lại theo khách mới, nhưng số ghi trong phiếu (chủ chưa sửa tay) vẫn theo phiếu.
  function phieuKeep(o) {
    const p = o.phieu; if (!p) return () => {};
    const place = p.place !== undefined && o.deliveryPlace === p.place, rate = p.bp !== undefined && o.rateOverrideBp === p.bp;
    return () => { if (place) o.deliveryPlace = p.place; if (rate) o.rateOverrideBp = p.bp; o.lines.forEach(l => phieuPrice(l, findCustomer(o.customerId))); };
  }
  // Kết quả dán phiếu, ở đầu màn Nhập đơn tới khi bấm ẩn, lưu xong hoặc sang đơn khác. Hạn trả, tổng tiền so với số app đang tính lúc này.
  function renderPhieu(tt) {
    const box = $("phieu-result"), o = state.order, p = o && o.phieu;
    let html = "", left = 0;
    if (p) {
      const done = { customer: () => o.customerId, qty: x => !o.lines.some(l => l.sku === x.sku && !(l.qty > 0)), deliver: () => o.delivered || o.deliveryDate, past: x => o.delivered || o.deliveryDate !== x.date };
      const issues = p.issues.filter(x => !(done[x.kind] && done[x.kind](x))), cmp = [], w = p.nhap ? "dnhap." : "phieu.";
      if (p.due && o.customerId) cmp.push([p.due === tt.due, t("phieu.due"), fmtDate(p.due), tt.due ? fmtDate(tt.due) : t("common.na")]);
      if (p.total !== undefined) cmp.push([p.total === tt.total, t("phieu.total"), money(p.total), money(tt.total)]);
      const off = cmp.filter(x => !x[0]), same = cmp.filter(x => x[0]);
      const free = o.customerId ? o.lines.filter(l => l.qty > 0 && l.source === "none").map(l => productOf(l.sku).name) : [];   // phiếu không ghi giá, app cũng chưa có
      left = issues.length + off.length + free.length;
      // "Đã xem, ẩn đi" chỉ ẩn những điều đang hiện (p.seen). Đơn đổi mà có điều mới cần xem thì hiện lại (Codex 5c95a8b..438455e lỗi 6).
      p.now = [...issues.map(x => x.line + "|" + x.why), ...off.map(x => x.slice(1).join("|")), ...free];
      if (p.seen) { if (p.now.some(x => !p.seen.includes(x))) p.seen = null; else p.seen = p.now; }
      // Đơn đã gửi mà chưa rõ kết quả (o.locked): không được nói "chưa lưu" hay bảo bấm Lưu đơn (Codex 5c95a8b..438455e lỗi 5).
      html = `<p><b>${esc(t(w + (o.locked ? "doneSent" : "done"), { n: p.n, no: p.nhap ? p.nhap.so : "" }))}</b> ${esc(t(w + (o.locked ? "checkSent" : "check")))}</p>
        ${p.nhap ? `<p class="small" data-nhap-said>${esc(t("dnhap.said", { text: p.nhap.cau }))}</p>` : ""}
        ${issues.length ? `<p><b>${esc(t("phieu.left", { n: issues.length }))}</b></p><ul class="ph-bad">${issues.map(phIssueHtml).join("")}</ul>` : ""}
        ${issues.some(x => x.kind === "customer") ? `<button type="button" class="secondary" data-ph="pick">${t("order.pickCustomer")}</button>` : ""}
        ${free.length ? `<p class="ph-off">${esc(t("phieu.noPrice", { names: free.join("; ") }))}</p>` : ""}
        ${off.map(x => `<p class="ph-off">${esc(t("phieu.off", { what: x[1], a: x[2], b: x[3] }))}</p>`).join("")}
        ${p.due && !o.customerId ? `<p class="small">${esc(t("phieu.dueWait", { date: fmtDate(p.due) }))}</p>` : ""}
        ${same.length ? `<p class="small">${esc(t("phieu.same", { what: same.map(x => `${x[1]} ${x[2]}`).join(", ") }))}</p>` : ""}
        ${p.info.map(x => `<p class="small">${esc(x)}</p>`).join("")}
        ${p.notes.length ? `<p class="small">${esc(t(w + "note", { note: p.notes.join(" / ") }))}</p>` : ""}
        ${p.missing.length ? `<p class="small">${esc(t(w + "missing", { what: p.missing.map(k => t("phieu.m." + k)).join(", ") }))}</p>` : ""}
        <button type="button" class="link" data-ph="hide">${t("phieu.hide")}</button>`;
      if (p.seen) { html = ""; left = 0; }
    }
    box.className = left ? "warning" : "notice"; box.hidden = !html;
    if (ph.html !== html) { ph.html = html; box.innerHTML = html; }   // số không đổi thì không vẽ lại (giữ con trỏ, máy đọc màn hình không đọc lặp)
    if (o && o.locked) left = 0;   // nút Lưu đang khóa: cạnh nút chỉ còn lời báo của lần lưu
    $("phieu-left").hidden = !left;
    $("phieu-left").firstElementChild.textContent = left ? t(p.nhap ? "dnhap.leftBar" : "phieu.leftBar", { n: left }) : "";
  }

  function newOrderProfit(o, tt) {
    const items = o.lines.filter(l => l.qty > 0).map(l => ({ qty: l.qty, unit: productOf(l.sku).unit, amount: L.lineAmount(l.qty, l.price),
      cost: l.cost === undefined ? null : l.cost }));
    const exp = o.expenses.reduce((s, e) => s + e.amount, 0) + typedExpense() + (o.shippingPayer === "shop" ? o.shippingCost || 0 : 0);
    return L.profitOf(items, tt.goods, exp);
  }
  function renderOrderExpenses() {
    const o = state.order;
    $("expense-list").innerHTML = o.expenses.length ? o.expenses.map((e, i) => `<li class="row"><span>${esc(expenseName(e.kind))}${e.note ? " · " + esc(e.note) : ""}</span>
      <span><b class="money">${money(e.amount)}</b> <button type="button" class="link" data-exprm="${i}">${t("order.remove")}</button></span></li>`).join("")
      : `<li class="muted small">${t("exp.none")}</li>`;
    if (!$("exp-kind").options.length) $("exp-kind").innerHTML = EXPENSE_KINDS.map(k => `<option value="${k}">${esc(expenseName(k))}</option>`).join("");
  }
  // Đọc ô chi phí đang nhập. Trả về khoản chi phí, null nếu bỏ trống, hoặc ném lỗi nhập liệu.
  function readExpense(kind, amountText, note, allowNegative) {
    if (String(amountText).trim() === "") return null;
    const a = Number(amountText);
    if (!Number.isInteger(a) || a === 0 || (!allowNegative && a < 0)) throw userErr("exp.invalid");
    if ((a < 0 || kind === "other") && !note.trim()) throw userErr(a < 0 ? "exp.needNoteAdjust" : "exp.needNoteOther");
    return { kind, amount: a, note: note.trim() };
  }
  // Số tiền đang gõ ở ô thêm chi phí của đơn mới; trống, 0 hoặc số sai (kể cả số âm) thì không tính.
  function typedExpense() {
    if (!isOwner() || moneyBad($("exp-amount"))) return 0;
    const a = Number($("exp-amount").value);
    return Number.isInteger(a) && a > 0 ? a : 0;
  }
  // Đơn mới: gõ 0 nghĩa là không có chi phí (khách không lấy xốp), như ô trống (27/12/2026).
  const expZero = () => { const v = $("exp-amount").value.trim(); return v !== "" && Number(v) === 0; };
  // Đọc khoản đang gõ; sai thì báo tại ô như khi bấm Thêm và đưa con trỏ tới đó. Trả khoản đó, null (trống hoặc 0), hoặc false (sai).
  function typedExpenseRead() {
    $("exp-error").hidden = true;
    if (!isOwner()) return null;
    if (moneyStop($("exp-amount"))) return false;
    if (expZero()) return null;
    try { return readExpense($("exp-kind").value, $("exp-amount").value, $("exp-note").value, false); }
    catch (er) {
      $("exp-error").textContent = er.message; $("exp-error").hidden = false;
      $(typedExpense() ? "exp-note" : "exp-amount").focus();   // số đúng thì chỉ còn thiếu ghi chú
      return false;
    }
  }
  function addTypedExpense(x) {
    state.order.expenses.push(Object.assign(x, { reqId: newReqId() }));
    $("exp-amount").value = ""; $("exp-note").value = "";
    renderOrderExpenses(); renderTotals();
  }
  // Lời nhắc trước khi lưu đơn (chủ, 22/12/2026: "có lời nhắc cho cẩn thận"): ô chi phí còn khoản chưa bấm Thêm thì nêu khoản đó, chờ xác nhận
  // rồi mới gửi. Đồng ý = bấm Thêm rồi Lưu: khoản đó vào danh sách của đơn, ô gõ trống, nên lưu lại sau một lần hỏng không ghi hai lần.
  // Nút đồng ý hiện đúng chỗ nút Lưu đơn: khóa thấy rõ ASK_MS đầu để cú bấm đúp vào Lưu không thành đồng ý, rồi tự mở (Codex a073733..dbd7a88 lỗi 8).
  let expAskTimer = 0;
  // C07 (29/12/2026, SAI TIỀN THU): lời báo "số đã đổi" hiện ngay trên nút Lưu và bấm Lưu lần nữa là đồng ý, nên cú thứ hai của một lần bấm đúp thành
  // đồng ý khi chưa ai kịp đọc. Mọi lời báo loại này (số lượng, giá, thu thêm, trả ngay, ngày giao) đi qua một chỗ: trong ASK_MS sau khi báo, lần bấm nào
  // vào Lưu cũng bỏ qua và tính lại giờ chờ, kể cả lần nhấn BẮT ĐẦU trong lúc chờ rồi mới thả (xem presses). Giữ phím Enter thì các lần tự lặp không tính.
  // So bằng đồng hồ và gắn với đúng đơn đang mở (ask.o). Hẹn giờ chỉ để vẽ lại nút cho sáng lên, không mở khóa: disabled vẫn do renderTotals quyết định,
  // nên hẹn giờ của đơn cũ không mở được đơn mới hay đơn đang gửi, và hẹn giờ có chậm thì nút cũng không kẹt.
  const ASK_MS = 600;
  let ask = null, askTimer = 0;   // ask: { o: đơn, until }
  const askWait = () => !!ask && ask.o === state.order && performance.now() < ask.until;
  function askLook() {
    clearTimeout(askTimer); const b = $("save-order"), w = askWait(); if (!b) return;
    if (w) { b.setAttribute("aria-disabled", "true"); askTimer = setTimeout(askLook, ask.until - performance.now() + 5); } else b.removeAttribute("aria-disabled");
  }
  function askAgain() { ask = { o: state.order, until: performance.now() + ASK_MS }; askLook(); }
  // C10 (29/12/2026, SAI TIỀN THU): trước đây chỉ nhớ MỘT cờ "nhấn sớm", nhấn thêm phím bất kỳ (Shift) là cờ bị xóa rồi thả ra thành đồng ý. Nay nhớ từng lần
  // nhấn theo đúng con trỏ hoặc phím của nó: lúc bắt đầu và đơn đang mở lúc đó. Cú bấm chỉ được tính khi MỌI lần nhấn đang giữ (hoặc vừa thả, click tới sau
  // lúc thả) đều bắt đầu sau khi hết giờ chờ và trên đúng đơn này. Phím khác phím cách và Enter không bấm được nút nên không ghi vào đây.
  const PRESS_TAIL = 500;     // ms: màn cảm ứng gửi click sau lúc nhấc ngón tay
  const presses = new Map();  // mã con trỏ hoặc phím -> { o, t: lúc nhấn, up: lúc thả }
  const pressKey = e => e.type.startsWith("pointer") ? "con trỏ " + e.pointerId : e.key === "Enter" || e.key === " " ? "phím " + (e.code || e.key) : null;
  function pressDown(e) {
    const k = pressKey(e); if (!k) return;
    // Phím đang giữ tự lặp: không phải lần nhấn mới. Chưa thấy lúc nhấn (vừa đổi cửa sổ) thì coi như nhấn từ trước. Còn lặp là còn giữ thật.
    if (e.repeat) { if (!presses.has(k)) presses.set(k, { o: state.order, t: -Infinity }); presses.get(k).lost = false; if (e.key === "Enter" && e.target.closest && e.target.closest("#save-order, #exp-ask")) e.preventDefault(); return; }
    // Lần nhấn mới: bỏ các lần đã thả. Mỗi loại con trỏ chỉ có một ngón chính, còn sót (menu chuột phải nuốt lúc thả) thì cũng bỏ.
    presses.forEach((x, n) => { if (x.up !== undefined || (e.isPrimary && x.kind === e.pointerType)) presses.delete(n); });
    const now = performance.now(); presses.set(k, { o: state.order, t: e.timeStamp > 0 ? Math.min(now, e.timeStamp) : now, kind: e.pointerType });
    if (e.key === "Enter") pressCause = { x: presses.get(k), at: now };
  }
  // C13 (30/12/2026, SAI TIỀN THU): máy Mac không báo thả các phím khác khi đang giữ Command; rời cửa sổ hay mở menu chuột phải cũng có thể mất lúc thả. Khi đó KHÔNG xóa lần
  // nhấn, chỉ đánh dấu lost (không chắc còn giữ): nó không chặn lần nhấn khác nên nút không kẹt, nhưng cú bấm do chính nó sinh ra thì vẫn xét như thường.
  const pressLost = ok => presses.forEach(x => { if (ok(x)) x.lost = true; });
  let pressCause = null;      // { x: lần nhấn gây ra cú bấm sắp tới, at }: phím cách và con trỏ là lúc thả, Enter là lúc nhấn
  function pressUp(e) {
    if (e.key === "Meta") return pressLost(x => !x.kind);
    const k = pressKey(e); if (!k) return;
    if (e.type === "pointercancel") return void presses.delete(k);
    const now = performance.now(), x = presses.get(k) || { o: state.order, t: -Infinity, kind: e.pointerType };   // thả mà chưa thấy lúc nhấn: coi như nhấn từ trước
    x.up = now; if (e.key !== "Enter") pressCause = { x, at: now };
  }
  // N08 (30/12/2026): nhấn sớm rồi mất lúc thả mà không có dấu hiệu gì, sau đó bấm bằng phím khác thì trước đây bị chặn mãi. "Đã thả mà không báo" và "còn đang giữ" trông y hệt
  // nhau. C15 (31/12/2026, SAI TIỀN THU): từng chờ 700 ms rồi TỰ GHI nếu phím cũ im lặng, nhưng hệ điều hành ngừng lặp phím cũ ngay khi nhấn phím mới, nên phím còn giữ thật cũng im
  // lặng. Nay KHÔNG BAO GIỜ tự ghi theo hẹn giờ: còn nghi thì không ghi, giữ lời báo, chờ lại như mọi lần nhấn sớm; phím cũ thành "không chắc còn giữ" (lost) nên lần bấm
  // mới SAU ĐÓ ghi đúng một lần. Phím cũ mà thả ra sau thì cú bấm của chính nó vẫn là nhấn sớm.
  function pressEarly() {
    const now = performance.now(), sai = x => x.o !== state.order || (!!ask && ask.o === state.order && x.t < ask.until), c = pressCause && now - pressCause.at < PRESS_TAIL ? pressCause.x : null;
    if (c && sai(c)) return true;
    // Cú bấm bằng chuột hay ngón tay thì không vướng phím đang giữ: phím mất lúc thả không làm kẹt nút.
    const cu = [...presses.values()].filter(x => !x.lost && !(x.up < now - PRESS_TAIL) && !(c && c.kind && !x.kind) && sai(x));
    cu.forEach(x => { if (x.up === undefined) x.lost = true; });
    return cu.length > 0;
  }
  // Mọi nút bấm một cái là ghi tiền đi qua đây. lam: việc ghi; lai: việc làm khi là nhấn sớm hoặc còn nghi.
  function pressGate(lam, lai) { if (askWait() || pressEarly()) lai(); else lam(); }
  // Còn nghi mà cạnh nút chưa có lời báo nào (phím cũ là của đơn trước): nói rõ là chưa lưu, để người dùng bấm lại.
  function savePress() { pressGate(saveOrder, () => { const e = $("save-error"); if (!askWait() && e.hidden) { e.textContent = t("order.pressAgain"); e.hidden = false; } askAgain(); }); }
  // Số đang hiện đã đổi so với số người dùng thấy: báo, chưa gửi gì. Dùng chung cho nút Lưu và nút đồng ý khoản chi phí.
  function movedStop(o) { const stop = linesMoved() || totalMoved(o) || paidMoved(o); if (stop) askAgain(); return stop; }
  // C09 (29/12/2026, SAI TIỀN THU): khoản chi phí được hỏi trên một số "Trả ngay" nhất định. Nhớ số tự điền lúc hỏi; đang hỏi mà nó đổi (số lượng, giá, chiết khấu,
  // thêm bớt hàng, số liệu nền) thì "Ghi kèm" không phải đồng ý số mới: phải dừng, báo số cũ và mới.
  let expAsked = null;   // { o: đơn, v: số tự điền lúc hỏi (hoặc lúc bật Trả ngay trong khi hỏi), null nếu gõ tay hoặc không trả ngay }
  // C14 (30/12/2026, quy tắc mới, chủ duyệt): đang hỏi mà số tự điền đổi thì chưa ai đồng ý số mới, dù câu hỏi đóng bằng Ghi kèm, Quay lại hay sửa ô chi phí.
  // Đóng câu hỏi là trả mốc về số lúc hỏi; lần Lưu sau so với số đó.
  const expAsking = () => { const b = $("exp-ask"); return !!b && !b.hidden; };   // đăng xuất dọn trống màn trước khi tải lại: khung hỏi không còn
  let askTouch = false;   // thao tác đang làm bắt đầu lúc còn đang hỏi: bấm hay con trỏ do nó sinh ra (kể cả app tự đưa về ô chi phí) không tính là đã thấy số mới
  let askBack = 0;        // bấm đúp Quay lại: màn cuộn tới ô chi phí, cú thứ hai rơi vào chỗ khác. Trong ASK_MS sau khi đóng câu hỏi, bấm chỗ khác cũng chưa tính
  function expAskHide() {
    clearTimeout(expAskTimer);
    if (expAsking() && expAsked && expAsked.o === state.order && expAsked.v !== null) paidSeen = { o: expAsked.o, v: expAsked.v };
    $("exp-ask").hidden = true; $("save-order").hidden = false;
  }
  function expAskShow(x) {
    $("exp-ask-text").textContent = t("exp.ask", { item: expenseName(x.kind) + " " + money(x.amount) + (x.note ? " · " + x.note : "") });
    expAsked = { o: state.order, v: paidAuto(state.order) };
    $("save-error").hidden = true; $("save-order").hidden = true; $("exp-ask").hidden = false; $("exp-ask").focus();
    expAskLock();
  }
  // Khóa cả hai nút: màn rộng thì cú thứ hai của bấm đúp rơi vào "Quay lại" và lời hỏi mất ngay, chủ không kịp thấy (C07, 29/12/2026). Cùng giờ chờ với nút Lưu
  // (askAgain) nên lần nhấn bắt đầu lúc còn khóa rồi thả sau khi mở cũng không tính (C10).
  function expAskLock() {
    askAgain(); const nut = ["exp-ask-yes", "exp-ask-no"]; nut.forEach(k => { $(k).disabled = true; });
    clearTimeout(expAskTimer); expAskTimer = setTimeout(() => { if (D) nut.forEach(k => { $(k).disabled = false; }); }, ASK_MS);
  }
  function expAskYes() {
    if ($("exp-ask").hidden || $("exp-ask-yes").disabled) return;
    pressGate(expAskGo, () => { expAskLock(); $("exp-ask").focus(); });
  }
  function expAskGo() {
    expAskHide();
    const x = typedExpenseRead(), o = state.order;
    if (x === false) return;
    // Kiểm số đang hiện TRƯỚC khi đưa khoản đó vào đơn: vẽ lại đơn sẽ điền lại ô trả ngay, che mất chỗ cần báo (Codex 06f4f03..7b50231 lỗi 1).
    const stop = moneyStop($("screen-order")) || decStop($("screen-order")) || movedStop(o);
    if (x) addTypedExpense(x);
    if (!stop) saveOrder();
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
    return `<li class="card" data-pick="${esc(c.id)}"><div class="card-name"><span data-ten="${esc(c.id)}">${esc(c.name)}</span>${isNew}</div>
      <div class="card-sub">${esc(c.code)} · ${esc(groupOf(c).name)} · ${esc(c.phone)}${extra ? " · <b>" + esc(extra) + "</b>" : ""}</div></li>`;
  }
  function renderPicker(q) {
    const list = D.customers.filter(c => matches(c, q)).sort((a, b) => a.name.localeCompare(b.name, "vi"));
    $("picker-list").innerHTML = list.length ? list.map(c => pickerCard(c)).join("") : `<li class="muted small">${t("picker.empty")}</li>`;
  }
  function showPickerList() { $("picker-main").hidden = false; $("new-customer").hidden = true; }
  function selectCustomerForOrder(id) {
    const prev = state.order.customerId, keep = phieuKeep(state.order); state.order.customerId = id;
    applyCustomerToOrder(prev); keep();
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
    $("picker").dataset.no = String(++boxSeq);
    $("picker-main").hidden = true;
    $("new-customer").hidden = false;
    boxLock("new-customer", false); $("nc-save").disabled = false;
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
  // Thêm khách với mã kế tiếp. Mã đã có người dùng (máy khác vừa thêm, hoặc khách mình không thấy) thì máy chủ từ chối, chưa ghi gì: đọc lại danh
  // sách rồi lấy mã sau đó (28/12/2026). Danh sách mới có khách trùng tên hoặc số điện thoại chưa từng hiện (ngoài seen) thì trả null để hỏi.
  async function insertCustomer(body, seen) {
    let codes = D.customers.map(c => c.code);
    for (let i = 0; ; i++) {
      const code = L.nextCustomerCode(codes);
      try {
        return await mustW(sb.from("customers").insert(Object.assign({ code }, body))
          .select("id, code, name, group_code, owner_id, status, phone, area, delivery_place, manual_cycle_days, pay_days, surcharge_bp").single(),
          ["id", "code", "name", "group_code", "status"]);
      } catch (er) {
        if (er.code !== "23505" || i >= 100) throw er;
        const now = await tbl("customers", "id, code, name, phone");
        if (L.findDuplicates(now, body.name, body.phone).some(d => !seen.has(d.c.id))) return null;
        codes = [...codes, code, ...now.map(x => x.code)];
      }
    }
  }
  async function submitNewCustomer(e) {
    e.preventDefault();
    if ($("nc-save").disabled) return;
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
    $("nc-save").textContent = t("newCustomer.saving"); boxLock("new-customer", true);
    // Đã đóng ô (hoặc sang đơn khác) trong lúc chờ thì không chọn khách này cho đơn đang nhập, chỉ báo.
    const live = state.order, no = $("picker").dataset.no, still = () => state.order === live && boxStill("picker", no) && !$("new-customer").hidden;
    try {
      const seen = new Set(L.findDuplicates(D.customers, name, phone).map(d => d.c.id));   // khách giống đã hiện và người dùng đã chọn "Vẫn thêm"
      const row = await insertCustomer({ name, phone, group_code: group, owner_id: me.id, status: "active" }, seen);
      if (!row) {   // máy khác vừa thêm khách trùng tên hoặc số điện thoại: chưa ghi gì, hiện khách đó để chọn
        const fresh = await reloadAll({ status: "none" }); if (!D) return;
        if (!still()) return tellLate(null, t("newCustomer.justAdded"), name);
        boxLock("new-customer", false); $("nc-save").disabled = false;
        updateNewCustomerWarning();
        $("nc-error").textContent = t(fresh ? "newCustomer.justAdded" : "newCustomer.justAddedStale"); $("nc-error").hidden = false;
        return;
      }
      const c = { id: row.id, code: row.code, name: row.name, group: row.group_code, phone: row.phone || "", area: row.area,
        status: row.status, owner: me.full_name, debt: 0, debtDue: null, lastBuy: null, orderCount: 0, medianCycle: null,
        manualCycle: null, surchargeBp: row.surcharge_bp, payDays: row.pay_days, usual: null, deliveryPlace: row.delivery_place,
        promised: {}, orders: [], payments: [], credit: 0, kgPerMonth: null, payAfter: null, isNew: true,
        other: "", note: "", color: "", sortColor: "" };   // khách mới chưa có ghi chú, chưa tích màu: đủ ô như khách tải từ máy chủ
      if (!findCustomer(c.id)) D.customers.push(c);   // lượt tải vừa xong có thể đã đọc thấy khách này
      renderCustomers();
      if (still()) selectCustomerForOrder(c.id); else tellLate(c.id, t("late.customerAdded"), c.name);
    } catch (er) {
      if (er instanceof StaleSession) return;
      const msg = failText("newCustomer.failed", er);
      if (!still()) tellLate(null, msg, name);
      if (boxStill("picker", no)) { boxLock("new-customer", false); $("nc-error").textContent = msg; $("nc-error").hidden = false; }
      if (unsure(er)) { await softReload(er); if (!D) return; }
      if (!boxStill("picker", no)) return;
      $("nc-save").disabled = false;
      $("nc-save").textContent = t("newCustomer.save");
      if (unsure(er)) { updateNewCustomerWarning(); $("nc-error").hidden = false; }   // khách đã được thêm rồi thì cảnh báo trùng hiện ra
    }
  }

  // ---------- lưu đơn ----------
  // Tạo đơn nháp → thêm dòng → chuyển sang Đã giao (hoặc Đã xác nhận nếu giao sau).
  // Khách trả ngay thì ghi thêm một khoản thu đúng bằng tổng đơn do máy chủ tính.
  // Khóa các ô sửa đơn khi đang lưu (Codex 27d793e..70a3fe3 lỗi 2): khối nhập đơn không bấm, không gõ được tới khi có kết quả
  // (kể cả phần vẽ lại bên trong). Nút xem đơn nháp trong lời báo lỗi nằm ngoài các khối nên vẫn dùng được.
  function orderFormLock(on) {
    document.querySelectorAll("#screen-order .block").forEach(b => { if (on) b.setAttribute("inert", ""); else b.removeAttribute("inert"); });
  }
  // Giá vốn máy chủ vừa tự điền cho các dòng đơn: Map mã dòng -> { cost, note }. Dòng của sản phẩm chưa có giá vốn thì không có. Đọc không được,
  // hoặc kết quả sai kiểu, thì dừng (chắc chắn chưa ghi gì ở bước này), không đoán.
  // Dòng của sản phẩm CÓ giá vốn (must) mà không thấy trong kết quả thì cũng là đọc hỏng (Codex 06f4f03..7b50231 lỗi 3): không lặng lẽ bỏ ghi chú.
  async function costsFilled(want) {
    const ids = want.map(x => x.id);
    const hong = () => Object.assign(new Error("HH86_COST_UNREAD"), { hh86Step: t("step.costs") });
    let rows;
    try { rows = await must(sb.from("order_line_costs").select("id, order_line_id, unit_cost, note").in("order_line_id", ids).order("id")); }
    catch (er) { if (er instanceof StaleSession) throw er; throw hong(); }
    const out = new Map();
    if (!Array.isArray(rows)) throw hong();
    rows.filter(r => r && ids.includes(r.order_line_id)).forEach(r => {
      if (!Number.isSafeInteger(r.unit_cost) || !(r.note === null || typeof r.note === "string")) throw hong();   // thiếu trường note: chưa đọc được, không phải ghi chú trống
      out.set(r.order_line_id, { cost: r.unit_cost, note: (r.note || "").trim() || null });
    });
    if (want.some(x => x.must && !out.has(x.id))) throw hong();
    return out;
  }
  async function saveOrder() {
    const live = state.order, c = findCustomer(live.customerId);
    if (!c || !live.lines.some(l => l.qty > 0) || state.busy || live.locked || live.done) return;
    if (moneyStop($("screen-order")) || decStop($("screen-order"))) return;   // ô tiền, ô số lượng, ô tỉ lệ có chữ không đọc ra số: báo tại ô, không ghi gì
    // Vừa sang ngày mới: màn còn hiện ngày giao, hạn trả của hôm trước. Hiện số mới, chưa lưu, để người dùng xem lại rồi bấm Lưu.
    if (orderDay()) {
      renderTotals();
      $("save-error").textContent = t("order.dayMoved", { date: fmtDate(live.deliveryDate) }); $("save-error").hidden = false; askAgain(); return;
    }
    if (movedStop(live)) return;
    // Codex 27d793e..70a3fe3 lỗi 2: chụp TOÀN BỘ nội dung đơn lúc bấm Lưu (khách, dòng hàng, chiết khấu, khoản trả ngay, chi phí);
    // mọi bước sau chỉ dùng bản chụp này, sửa ô trong lúc chờ không lọt vào lần ghi. live chỉ dùng để biết người dùng còn ở đơn này
    // không và để khóa đúng đơn này.
    const o = JSON.parse(JSON.stringify(live));
    // Codex 70a3fe3..ae40cd8 lỗi 4 (chủ DUYỆT 20/12/2026): mã lần ghi của đơn tạo khi bấm Lưu, chỉ nằm trong bản chụp này.
    o.reqId = newReqId();
    if (!o.payOn) o.payOn = L.todayLocal();   // chưa chốt (không qua thêm hàng / bật trả ngay): chốt lúc bấm Lưu, giữ trong bản chụp
    const lines = o.lines.filter(l => l.qty > 0);
    const tt = L.totals(D, o);
    if (o.delivered && o.paidNow && o.paidAmount !== null && o.paidAmount <= 0) {
      $("save-error").textContent = t("order.paidInvalid"); $("save-error").hidden = false; return;
    }
    if (o.delivered && o.paidNow && !o.paidMethod) {
      $("save-error").textContent = t("order.paidMethodRequired"); $("save-error").hidden = false; return;
    }
    if (tt.discount && (tt.discount > tt.gross || !Number.isInteger(Number(o.discount)))) {
      $("save-error").textContent = t("order.discountInvalid"); $("save-error").hidden = false; return;
    }
    // Gõ ghi chú giá vốn mà ô giá vốn trống (sản phẩm chưa có giá vốn): không có số để ghi kèm, báo trước khi tạo đơn, không tự điền số
    // (Codex 06f4f03..7b50231 lỗi 3).
    const noCost = isOwner() ? live.lines.findIndex(l => l.qty > 0 && l.noteTouched && (l.costNote || "").trim() && (l.cost === null || l.cost === undefined)) : -1;
    if (noCost >= 0) {
      costOpen.add(live.lines[noCost]); renderOrder();
      $("save-error").textContent = productOf(live.lines[noCost].sku).name + ": " + t("cost.needCost"); $("save-error").hidden = false;
      const x = document.querySelector(`#order-lines [data-cost="${noCost}"]`); if (x) x.focus();
      return;
    }
    const typed = typedExpenseRead();
    if (typed === false) return;
    if (typed) return expAskShow(typed);
    const hasCost = lines.map(l => L.costFor(D, c, l.sku).costSource !== "none");   // lúc bấm Lưu: dòng nào máy chủ phải tự điền giá vốn
    const creditBefore = c.credit || 0;
    state.busy = true; savingOrder = live;
    orderFormLock(true);
    $("save-error").hidden = true;
    $("save-order").disabled = true;
    $("save-order").textContent = t("order.saving");
    // Nghi trùng của đơn mới (Codex 70a3fe3..ae40cd8 lỗi 4, chủ DUYỆT 20/12/2026): máy chủ kiểm NGAY SAU lệnh thêm dòng hàng, trong
    // cùng giao dịch, khóa theo khách (cùng khách, cùng tiền hàng trong 30 phút, kể cả đơn tạo ở tab khác). App không hỏi trước nữa.
    const id = crypto.randomUUID();
    const delivered = o.delivered, paidNow = o.delivered && o.paidNow;
    let created = null, saved = null, payErr = null, payPending = false, paidAmount = 0;
    const w = beginWrite(), lan = sent("don:" + id, t("late.what.save"), o.reqId);
    try {
      const head = { id, customer_id: c.id, req_id: o.reqId, delivery_on: o.deliveryDate || null,
        delivery_place: o.deliveryPlace || null, shipping_payer: o.shippingPayer };
      if (o.shippingPayer === "shop" && o.shippingCost !== null) head.shipping_cost = o.shippingCost;
      if (tt.source === "order") head.surcharge_bp = tt.bp;
      if (o.draftId) head.from_draft_id = o.draftId;   // đơn từ nháp của kênh kế hoạch: máy chủ giữ "một nháp nhiều nhất một đơn"
      if (tt.discount) head.discount_total = tt.discount;
      created = await step(w, t("step.createOrder"), sb.from("orders").insert(head).select("order_no").single());
      const lineIds = lines.map(() => crypto.randomUUID());
      const lineRows = lines.map((l, i) => ({ id: lineIds[i], order_id: id, sku: l.sku, unit: productOf(l.sku).unit,
        qty_ordered: l.qty, unit_price: l.price, price_source: L.sourceToSave(D, c, l.sku, l.price, l.source) }));
      try { await step(w, t("step.orderLines"), sb.from("order_lines").insert(lineRows).select("id")); }
      catch (er) {
        // Máy chủ báo nghi trùng: lệnh thêm dòng bị hủy cả (đơn còn là nháp trống, không tính tiền). Hỏi người dùng.
        if (errCodeOf(er) !== "HH86_NGHI_TRUNG") throw er;
        const row = dupRowOf(er);
        if (!(await askDup(row ? [row] : null, true, c.name))) {
          const x = userErr("dup.cancelledOrder", row ? { amount: money(row.amount), time: clockText(row.at) } : { amount: money(tt.goods), time: t("common.na") });
          x.hh86OrderNo = true; throw x;
        }
        await step(w, t("step.dupOk"), sb.from("orders").update({ dup_ok: true }).eq("id", id).select("id").single());
        await step(w, t("step.orderLines"), sb.from("order_lines").insert(lineRows).select("id"));
      }
      // Chủ: máy chủ đã tự điền giá vốn (riêng của khách hoặc của sản phẩm). Chỉ dòng chủ TỰ SỬA giá vốn hoặc ghi chú mới ghi thêm: dòng ghi thêm
      // thành giá vốn riêng của khách, sai cả các đơn sau (Codex a073733..dbd7a88 lỗi 2). So với số máy chủ VỪA ĐIỀN cho đúng dòng đó, đọc lại từ
      // máy chủ, không so với số app đang có: số đó có thể cũ hơn hoặc mới hơn (Codex dbd7a88..06f4f03 lỗi 1, 2).
      const mine = isOwner() ? lines.map((l, i) => ({ l, id: lineIds[i], must: hasCost[i] }))
        .filter(x => (x.l.costTouched && x.l.cost !== null && x.l.cost !== undefined) || x.l.noteTouched) : [];
      if (mine.length) {
        const auto = await costsFilled(mine);
        const costRows = mine.map(({ l, id: lid }) => {
          const a = auto.get(lid), note = (l.costNote || "").trim() || null;
          if (l.costTouched && l.cost !== null && l.cost !== undefined && !(a && a.cost === l.cost)) return { order_line_id: lid, unit_cost: l.cost, note: a && !l.noteTouched ? a.note : note };   // chỉ sửa giá vốn: giữ ghi chú máy chủ vừa điền
          return a && l.noteTouched && note !== a.note ? { order_line_id: lid, unit_cost: a.cost, note } : null;   // chỉ ghi chú: giữ đúng giá vốn máy chủ điền
        }).filter(Boolean);
        if (costRows.length) await step(w, t("step.costs"), sb.from("order_line_costs").insert(costRows).select("id"));
      }
      // Chi phí phát sinh (chỉ chủ) ghi trước khi xác nhận đơn: lỗi thì đơn chưa xác nhận, không mất dấu.
      // Codex 27d793e..70a3fe3 lỗi 3: từng chi phí đi qua chốt nghi trùng của máy chủ (kể cả hai dòng giống nhau trong cùng biểu mẫu):
      // máy chủ báo HH86_NGHI_TRUNG thì hỏi; "Vẫn ghi" gửi lại cùng mã với dup_ok; "Không ghi" thì dừng ở bước này, đơn chưa xác nhận.
      if (isOwner() && o.expenses.length)
        for (let i = 0; i < o.expenses.length; i++) {
          const x = o.expenses[i], key = `oexp:${id}:${i}`;
          try {
            await step(w, t("step.expense"), () => pendSend({ key, kind: "insert", table: "order_expenses", sel: "id",
              body: { order_id: id, kind: x.kind, amount: x.amount, note: x.note || null, req_id: x.reqId || newReqId() } }));
          } finally { pendClear(key); }
        }
      saved = await step(w, t(delivered ? "step.deliverOrder" : "step.confirmOrder"), sb.from("orders").update(delivered ? { status: "delivered" } : { status: "confirmed" })
        .eq("id", id).select("order_no, grand_total").single());
      // C16 (31/12/2026, SAI TIỀN): đơn đã lưu là lần nhập này xong, ghi dấu NGAY, trước cả khoản trả và lúc tải lại (tải lại có thể hỏng). Từ đây saveOrder từ chối đơn này.
      live.done = true;
      if (paidNow) {
        try {
          // Tiền trả ngay gắn với đơn này: máy chủ trừ vào đơn này trước, dư thì trừ nợ cũ, còn dư là tiền trả trước.
          // Để nguyên số điền sẵn thì ghi đúng số ĐANG HIỆN trên màn (tổng app tính), không lấy tổng máy chủ: tổng máy chủ khác thì phần lệch để
          // lại công nợ và báo lệch tổng, không bao giờ ghi thu số khách chưa đưa (Codex a073733..dbd7a88 lỗi 1).
          paidAmount = L.paidNowAmount(o.paidAmount === null ? tt.total : o.paidAmount, Number(saved.grand_total));
          // Soát chéo mục 11: tổng phải trả bằng 0 thì không tạo khoản thu 0 đ.
          if (paidAmount > 0) {
            // Số dư lúc ghi (21/12/2026): không có ô ghi để lấy số lúc mở, nên đọc thẳng công nợ của khách từ máy chủ ngay trước khi ghi
            // (đã gồm đơn vừa giao). Đọc không được thì không ghi khoản trả (báo thất bại, ghi lại bằng nút "Khách đã trả").
            let soDu;
            try { soDu = await debtNow(c.id); }
            catch (er) { if (er instanceof StaleSession) throw er; throw userErr("order.saved.balanceUnread"); }
            // Chưa rõ: lần ghi vào sổ "chưa rõ" của khách; ô Khách đã trả của khách này khóa cứng với đúng khoản này (gửi lại y nguyên).
            const p = await pendSend({ key: `pay:${c.id}:order:${id}`, dlg: "pay", kind: "insert", table: "payments", sel: "status",
              body: { customer_id: c.id, order_id: id, amount: paidAmount, method: o.paidMethod, paid_on: o.payOn, status: "confirmed", req_id: newReqId(), so_du_luc_mo: soDu },
              ctx: { cid: c.id, mode: "pay", amount: paidAmount, orderId: id, orderNo: saved.order_no }, scope: { cid: c.id },
              title: t("pend.kind.orderPay", { amount: money(paidAmount), no: saved.order_no }),
              vals: { "pay-amount": { v: String(paidAmount) }, "pay-target": { v: id, label: t("pend.orderOpt", { no: saved.order_no }) }, "pay-method": { v: o.paidMethod } },
              view: [["pend.v.kind", t("pay.title")], ["pend.v.amount", money(paidAmount)], ["pend.v.method", t("pay.method." + o.paidMethod)], ["pend.v.order", t("pend.orderOpt", { no: saved.order_no })]] });
            payPending = p.status === "pending";
          }
        } catch (er) { if (er instanceof StaleSession) throw er; payErr = er; }
        // Khoản trả ngay không có ô ghi đang mở: bản chụp không giữ lại (không lưu đâu cả). Chưa rõ thì lời báo bảo xem hồ sơ khách;
        // ghi lại qua ô "Khách đã trả" sẽ được hỏi nghi trùng trước khi ghi.
        pendClear(`pay:${c.id}:order:${id}`);
      }
    } catch (er) {
      if (er instanceof StaleSession) return;
      // Người dùng chọn "Không ghi" đơn nghi trùng: hủy chủ động. Không có dòng hàng nào được ghi (đầu đơn nháp trống không tính tiền,
      // app không liệt kê). Báo rõ, không hướng dẫn ghi lại, đóng đơn đang nhập (Codex 70a3fe3..ae40cd8 lỗi 8).
      if (er && er.hh86OrderNo) {
        // Vẫn đứng ở màn Nhập đơn: về danh sách, mở hồ sơ khách. Đã sang màn khác, mở hồ sơ hay ô khác: chỉ báo, không chuyển màn.
        const still = state.order === live && state.screen === "order" && !boxOpen() && $("sheet").hidden;
        if (state.order === live) { newOrder(null); if (state.screen === "order") renderOrder(); }
        if (still) show("customers");
        if (ended(lan, "failed")) tell(c.id, er.message, { name: c.name, own: still, w: lan });
        return;
      }
      // Codex d210c5c lỗi 4: báo đúng phần đã ghi, bước hỏng; chưa rõ (mạng, 502, 504…) thì không bảo lưu lại.
      const done = w.done, st = writeStatusOf(er);
      // Codex d210c5c..0514ca9 lỗi 3: đã tạo đơn (hoặc chưa rõ đã tạo chưa) thì bấm "Lưu đơn" lần nữa sẽ tạo thêm một đơn trùng:
      // khóa nút đến khi bắt đầu đơn mới, và không hướng dẫn lưu lại.
      // Codex 0514ca9..2316084 lỗi 7: khóa gắn với ĐÚNG đơn đang lưu (o), không phải cờ chung. Người dùng đã sang đơn khác trong lúc chờ
      // thì phản hồi của đơn cũ không khóa đơn mới; lời báo ghi rõ là của lần lưu trước (khách nào, đơn số mấy).
      const partial = done.length || st === "unknown";
      if (partial) live.locked = true;
      const text = !done.length && st === "failed" ? t("order.saveFailed", { reason: reason(er) })
        : (created ? t("order.partialNo", { no: created.order_no }) + " " : "") + stepsErrorText(done, er) + (created ? " " + t("order.partialDraft") : "")
          + (partial ? " " + t("order.partialLocked") : "");
      const other = state.order !== live;
      if (partial) live.lockBy = { w: lan, text, cid: c.id, name: c.name };   // sang đơn khác bằng Dán phiếu: lời báo này lên thanh
      // Không còn đứng trước đơn này (đơn khác, màn khác, có ô hoặc hồ sơ che): báo thêm trên thanh, ghi tên khách.
      if (other || state.screen !== "order" || boxOpen() || !$("sheet").hidden) { if (ended(lan, partial ? "unknown" : st)) tellLate(c.id, text, c.name, lan); }
      if (other && !partial) return;   // lần lưu trước hỏng hẳn (chưa ghi gì) và người dùng đã sang đơn khác: màn Nhập đơn không có gì để báo
      // Đơn nháp tạo dở (app không liệt kê đơn nháp): nút đọc đơn đó thẳng từ máy chủ theo mã đơn và hiện ngay dưới lời báo,
      // nội dung đang nhập vẫn giữ, để kiểm tra trước khi bỏ nội dung. Chưa rõ đã tạo chưa thì cùng nút đó cho biết máy chủ có đơn hay không.
      $("save-error").innerHTML = esc(other ? t("order.earlierSave", { name: c.name }) + " " + text : text)
        + (partial ? ` <button type="button" class="link" data-view-draft="${esc(id)}">${esc(t(created ? "order.viewDraft" : "order.viewServer", { no: created ? created.order_no : "" }))}</button>
          <div data-draft-view hidden></div>` : "");
      $("save-error").hidden = false;
    } finally {
      // Codex 3f471f7 mục 2: ghi được thì giữ khóa nút "Lưu đơn" đến khi tải lại xong (tránh bấm lưu lần nữa trên số cũ).
      if (!saved) savingOrder = null;
      if (!saved && D) { state.busy = false; syncOrder(); orderFormLock(false); $("save-order").textContent = t("order.save"); renderTotals(); }
    }
    if (!saved) return;
    let fresh;
    try { fresh = await reloadAll(); }
    catch (er) { fresh = false; setTimeout(() => { throw er; }); }   // tải lại hỏng ngoài dự kiến: vẫn phải báo là đơn đã lưu, lỗi vẫn hiện ra ngoài
    finally { savingOrder = null; if (D) { state.busy = false; orderFormLock(false); $("save-order").textContent = t("order.save"); renderTotals(); } }
    if (!D) return;   // đã rời phiên
    showSaved(saved, tt, { id, delivered, deliveryDate: o.deliveryDate, paidNow, payErr, payPending, paidAmount, creditBefore, customerId: c.id, name: c.name, live, fresh, lan });
  }
  // Khoản khách trả ngay bị lỗi: chưa rõ (mạng, 502, 504…) thì không bảo ghi lại, chỉ bảo kiểm tra hồ sơ khách (Codex d210c5c lỗi 4).
  // Codex 6731abf..c065b3c lỗi 2: công nợ của khách đổi ở nơi khác trong lúc lưu (máy chủ báo HH86_SO_DU_DOI, chưa ghi khoản trả):
  // không bảo ghi lại bằng "Khách đã trả"; báo số còn nợ THẬT của khách sau khi tải lại và bảo đối chiếu với khách trước khi ghi tiếp.
  // Tải lại không được thì không đưa số cũ, chỉ bảo tải lại trang rồi đối chiếu.
  const payBalanceText = (saved, x) => {
    const c2 = x.fresh ? findCustomer(x.customerId) : null;
    return c2 ? t("order.saved.paidBalanceChanged", { no: saved.order_no, amount: money(x.paidAmount), debt: money(Math.max(0, c2.debt)) })
      : t("order.saved.paidBalanceChangedStale", { no: saved.order_no, amount: money(x.paidAmount) });
  };
  const payErrText = (saved, x) => x.payErr && x.payErr.hh86DupNo ? t("order.saved.paidNo", { no: saved.order_no, msg: x.payErr.message })
    : errCodeOf(x.payErr) === "HH86_SO_DU_DOI" ? payBalanceText(saved, x)
    : writeStatusOf(x.payErr) === "unknown"
    ? t("order.saved.paidUnknown", { no: saved.order_no, amount: money(x.paidAmount) }) + " " + t("pend.inSheet2")
    : t("order.saved.paidFailed", { no: saved.order_no, reason: x.payErr && x.payErr.hh86 ? x.payErr.message : reason(x.payErr) });
  // Lời báo đã lưu đơn cho thanh #late: tổng tiền đơn và khoản khách vừa trả, không nêu đơn hay khách còn nợ bao nhiêu, tiền trả trước bao nhiêu.
  function savedLate(saved, tt, x) {
    const out = [t("order.saved.titleNo", { no: saved.order_no }) + "."];
    if (!x.delivered) out.push(t("order.saved.pending", { date: fmtDate(x.deliveryDate) }));
    else if (!x.payErr) out.push(t("late.orderDelivered", { total: money(saved.grand_total) }), x.paidNow && x.paidAmount > 0 ? t("pend.orderPayDone", { amount: money(x.paidAmount), no: saved.order_no }) : "");
    else out.push(errCodeOf(x.payErr) === "HH86_SO_DU_DOI" ? t("late.orderPayMoved", { no: saved.order_no, amount: money(x.paidAmount) }) : payErrText(saved, x));
    if (x.payPending) out.push(t("pay.pending"));
    if (Number(saved.grand_total) !== tt.total) out.push(t("order.saved.mismatch", { server: money(saved.grand_total), client: money(tt.total) }));
    return out.filter(Boolean).join(" ");
  }
  function showSaved(saved, tt, x) {
    // Tải lại thất bại: chỉ báo đã ghi; không suy ra "đã trả đủ", còn nợ, hạn trả hay phiếu từ số cũ.
    if (!x.fresh) {
      let msg = t("app.reloadFailed");
      if (x.payErr) msg += " " + payErrText(saved, x);
      $("saved-body").innerHTML = `
        <h2>${t("order.saved.titleNo", { no: saved.order_no })}</h2>
        <p>${esc(msg)}</p>
        <div class="stack"><button type="button" class="primary big" data-reload-page>${t("app.reloadPage")}</button></div>`;
      savedOpen();
      return;
    }
    const mismatch = Number(saved.grand_total) !== tt.total
      ? `<p class="warning">${t("order.saved.mismatch", { server: money(saved.grand_total), client: money(tt.total) })}</p>` : "";
    const f = findOrder(x.id);
    const due = f && f.o.due ? f.o.due : tt.due;
    const total = money(saved.grand_total);
    let msg;
    if (!x.delivered) msg = t("order.saved.pending", { date: fmtDate(x.deliveryDate) });
    // Codex d210c5c..0514ca9 lỗi 6: khoản trả còn chưa rõ thì không nói "khách có thêm khoản nợ" (có thể khách đã trả).
    else if (x.payErr && writeStatusOf(x.payErr) === "unknown") msg = "";
    else if (!x.paidNow || x.payErr || x.payPending) msg = t("order.saved.debt", { total, due: fmtDate(due) });
    else {
      const left = f && f.o.outstanding !== null ? Math.max(0, f.o.outstanding) : 0;
      msg = left > 0 ? t("order.saved.paidPart", { paid: money(x.paidAmount), left: money(left), due: fmtDate(due) }) : t("order.saved.paid", { total });
      const extra = x.paidAmount - Number(saved.grand_total);
      if (extra > 0) {
        const c2 = findCustomer(x.customerId);
        const toCredit = Math.max(0, Math.min(extra, (c2 ? c2.credit : 0) - x.creditBefore));
        if (extra - toCredit > 0) msg += " " + t("order.saved.extraOld", { amount: money(extra - toCredit) });
        if (toCredit > 0) msg += " " + t("order.saved.extraCredit", { amount: money(toCredit) });
      }
    }
    if (x.payErr) msg = (msg ? msg + " " : "") + payErrText(saved, x);
    if (x.payPending) msg += " " + t("pay.pending");
    // Đang mở hồ sơ hay ô khác (trong lúc chờ đã rời đơn này): không che lên, chỉ báo trên thanh. Đơn đã lưu thì bỏ khỏi màn Nhập đơn như
    // khi bấm "Nhập đơn mới" trong thông báo, để không bấm Lưu lần nữa.
    if (boxOpen() || !$("sheet").hidden) {
      if (state.order === x.live) { newOrder(null); if (state.screen === "order") renderOrder(); }
      // Đơn đã lưu nhưng khoản trả chưa ghi được, đang chờ, hay lệch tổng tiền: câu này phải giữ đủ dù đơn đã có việc làm sau.
      x.lan.what = t("late.what.saved", { no: saved.order_no });
      if (ended(x.lan, x.payErr || x.payPending || Number(saved.grand_total) !== tt.total ? "unknown" : "ok")) tellLate(x.customerId, savedLate(saved, tt, x), x.name, x.lan);
      return;
    }
    $("saved-body").innerHTML = `
      <h2>${t("order.saved.titleNo", { no: saved.order_no })}</h2>
      <p>${esc(msg)}</p>
      ${mismatch}
      <div class="stack">
        ${x.delivered && f ? `<button type="button" class="secondary" data-slip-saved="${esc(x.id)}">${t("order.saved.viewSlip")}</button>` : ""}
        <button type="button" class="primary big" data-again>${t("order.saved.newOrder")}</button>
        <button type="button" class="secondary" data-tocustomers>${t("order.saved.backToCustomers")}</button>
      </div>`;
    savedOpen();
  }
  // C16 (31/12/2026): màn "Đã lưu" (và phiếu giao mở từ đó) đang che thì phần phía sau không nhận con trỏ, chuột hay ngón tay; Tab đi vòng trong màn. Con trỏ đặt ở khung
  // chứ không ở nút: Enter hay phím cách còn giữ, hay cú thứ hai của bấm đúp, không bấm nhầm "Nhập đơn mới". Tự chuyển con trỏ vì Safari bỏ qua nút khi bấm Tab.
  const savedBehind = on => document.querySelectorAll("#app-shell, .sheet:not(#saved):not(#slip)").forEach(x => { x.inert = on; });
  function savedOpen() { $("saved").hidden = false; savedBehind(true); $("saved-body").focus(); }
  function savedTab(e) {
    if (e.key !== "Tab" || e.ctrlKey || e.metaKey || !$("saved") || $("saved").hidden) return;
    const xs = [...($("slip").hidden ? $("saved") : $("slip")).querySelectorAll("button, a[href], input, select, textarea")].filter(x => !x.disabled && x.getClientRects().length);
    e.preventDefault(); if (!xs.length) return;
    const i = xs.indexOf(document.activeElement); xs[e.shiftKey ? (i < 1 ? xs.length : i) - 1 : (i + 1) % xs.length].focus();
  }

  // ---------- Màn 3: báo cáo tổng hợp (phần Giao; phần Nhập làm cùng kho thành phẩm) ----------
  // period "range" (22/12/2026, chủ yêu cầu): khoảng tự chọn, rep.cf đến rep.ct, tính cả hai ngày; chỉ ở trong bộ nhớ.
  const rep = { period: "month", anchor: null, ofilter: "delivered", cf: null, ct: null };
  // Khoảng ngày đang xem [từ, đến]. Khoảng tự chọn chưa hợp lệ thì null: KHÔNG hiện số của khoảng nào khác.
  const repRange = () => rep.period !== "range" ? L.rangeOf(rep.period, rep.anchor) : repRangeError() ? null : [rep.cf, rep.ct];
  const repRangeError = () => !rep.cf || !rep.ct ? "report.range.needBoth" : [rep.cf, rep.ct].some(d => d < "2000" || d > "2100-12-31") ? "report.range.badYear" : rep.cf > rep.ct ? "report.range.order" : "";
  // Kỳ ngắn (Ngày, Tuần, khoảng tới 7 ngày) hiện sẵn từng đơn; kỳ dài thì mỗi ngày một dòng.
  const repShort = () => rep.period === "day" || rep.period === "week" || (rep.period === "range" && L.daysBetween(rep.cf, rep.ct) < 7);
  function periodLabel(period, a) {
    if (period === "range") return repRange() ? t("report.range.label", { from: fmtDate(rep.cf), to: fmtDate(rep.ct), n: nf.format(L.daysBetween(rep.cf, rep.ct) + 1) }) : "";
    const [from, to] = L.rangeOf(period, a), [y, m] = a.split("-").map(Number);
    if (period === "day") return t("report.label.day", { d: fmtDate(a) });
    if (period === "week") return t("report.label.week", { from: fmtDate(from).slice(0, 5), to: fmtDate(to) });
    if (period === "month") return t("report.label.month", { m, y });
    if (period === "quarter") return t("report.label.quarter", { q: Math.floor((m - 1) / 3) + 1, y });
    return t("report.label.year", { y });
  }
  // Thẻ "Nhập thành phẩm" ẩn đến khi có kho thành phẩm (22/12/2026); chữ report.received, report.receivedNA giữ trong vi.js để dùng lại.
  function statsHtml(kgText, orders, customers, goods, back) {
    return `<div class="stat-row">
      <div class="stat"><div class="small muted">${t("report.delivered")}</div><div class="stat-num" data-rep-kg>${kgText}</div>
        <div class="small muted">${t("report.orders", { n: orders })} · ${t("report.customersCount", { n: customers })}</div>${back ? `
        <div class="small muted" data-rep-returnedall>${t("report.returnedAll", { n: back })}</div>` : ""}
        <div class="small" data-rep-goods>${t("report.goods", { amount: money(goods || 0) })}</div></div></div>`;
  }
  // Lãi theo tháng (chỉ chủ): mỗi tháng trong kỳ đang xem một thẻ, các cột theo thứ tự chủ yêu cầu.
  // Phần 3: chi phí chung, nhóm Lương, lãi/lỗ thực của tháng. Đã chốt: theo số đã chốt; chưa chốt: tạm tính.
  // 3a: đơn tháng đã chốt bị điều chỉnh sau đó thì hiện vàng "đã thay đổi X đ sau khi chốt".
  function monthNet(r) {
    const g = L.monthGeneral(D, r.month), cs = L.closeState(D, r.month), lc = cs.closed ? cs.lastClose : null;
    const curNet = r.profit === null ? null : r.profit - g.total;
    return { g, lc, curNet, net: lc ? netOf(lc) : curNet,
      general: lc ? Number(lc.general_expenses) : g.total, salary: salaryHidden() ? 0 : lc ? Number(lc.salary_total) : g.salary };
  }
  function monthNetHtml(r) {
    const x = monthNet(r), na = t("common.na"), v = n => n === null ? na : money(n);
    return `<dt>${generalLabel()}</dt><dd class="money" data-pgeneral>${money(x.general)}</dd>
      ${x.salary ? `<dt class="small muted">${t("mx.salaryOf")}</dt><dd class="money small muted" data-psalary>${money(x.salary)}</dd>` : ""}
      <dt><b>${netLabel()}</b></dt><dd class="money${x.net !== null && x.net < 0 ? " loss-text" : ""}" data-pnet><b>${v(x.net)}</b></dd>`;
  }
  function monthNetNote(r) {
    const x = monthNet(r);
    const tag = `<p class="small ${x.lc ? "" : "muted"}" data-pnet-tag>${x.lc ? t("mx.figClosed", { at: tsText(x.lc.created_at) }) : t("mx.figDraft")}</p>`;
    let changed = "";
    if (x.lc) {
      const a = netOf(x.lc), b = x.curNet, ck = salaryHidden() ? "mx.changedNs" : "mx.changed";
      if (a !== null && b !== null && a !== b) changed = t(ck, { amount: (b - a > 0 ? "+" : "−") + money(Math.abs(b - a)), now: money(b) });
      else if ((a === null) !== (b === null)) changed = t(ck + "Na", { now: b === null ? t("common.na") : money(b) });
    }
    return tag + (changed ? `<p class="warning small" data-pchanged>${changed}</p>` : "");
  }
  function monthlyProfitHtml(from, to) {
    const na = t("common.na"), v = x => x === null ? na : money(x);
    // Khối này luôn tính theo trọn tháng ở mọi kỳ (chi phí chung, số đã chốt đều là của cả tháng): lấy trọn các tháng có ngày trong kỳ.
    // Kỳ cắt giữa tháng (Ngày, Tuần, Chọn ngày) thì ghi rõ là số cả tháng. Trước 22/12/2026 nút Ngày, Tuần cộng đơn của ngày, tuần
    // rồi trừ chi phí chung cả tháng, nên báo lỗ sai.
    const cut = m => (from > L.rangeOf("month", m + "-01")[0] || to < L.rangeOf("month", m + "-01")[1]);
    const rows = L.monthlyProfit(D, L.rangeOf("month", from)[0], L.rangeOf("month", to)[1]);
    const mName = m => periodLabel("month", m + "-01"), m1 = from.slice(0, 7), m2 = to.slice(0, 7);
    const whole = cut(m1) || cut(m2) ? `<p class="warning small" data-pwhole>${t("report.range.wholeMonth" + (from === to ? "Day" : "") + (isOwner() ? "" : "Acc"), { from: fmtDate(from), to: fmtDate(to),
      months: m1 === m2 ? mName(m1) : t("report.range.months", { a: mName(m1), b: mName(m2) }) })}</p>` : "";
    return `<div class="block" id="report-profit"><div class="block-title">${t("pr.title")}</div>${whole}
      ${rows.map(cur => { const [y, m] = cur.month.split("-").map(Number);
        // Tháng đã chốt: mọi dòng theo số đã chốt (cùng số với màn Chi phí tháng); số hiện tại ghi ở dòng vàng bên dưới.
        const lc = monthNet(cur).lc, n = k => lc[k] === null || lc[k] === undefined ? null : Number(lc[k]);
        // Số đã chốt không lưu riêng phí ship thu của khách: suy ra từ lãi = tiền hàng + phí − giá vốn − chi phí − hàng hoàn hỏng (thiếu giá vốn thì N/A).
        // Số đã chốt cũng không lưu riêng "Hàng hoàn hỏng" (Bước 3b): lấy số hiện tại của tháng.
        const r = lc ? Object.assign({}, cur, { orders: n("orders_count"), revenue: n("revenue"), cost: n("cost"), gross: n("gross"), expenses: n("order_expenses"),
          totalCost: n("cost") === null ? null : n("cost") + n("order_expenses") + cur.discard, profit: n("profit_after"), missing: n("missing_cost_lines"),
          fee: n("profit_after") === null || n("cost") === null ? null : n("profit_after") + n("cost") + n("order_expenses") + cur.discard - n("revenue"),
          split: false }) : Object.assign({ split: true }, cur);
        return `<div class="profit-month" data-pmonth="${r.month}"${lc ? " data-pclosed" : ""}><div class="row"><b>${t("report.label.month", { m, y })}${cut(cur.month) ? ` <span class="badge warn" data-pcut>${t("report.range.tag")}</span>` : ""}</b><span class="small muted">${t("report.orders", { n: r.orders })}</span></div>
          <dl class="kv">
            <dt>${t("pr.revenue")}</dt><dd class="money">${money(r.revenue)}</dd>
            <dt>${t("pr.shipFee")} <span class="badge warn">${t("pr.taxPending")}</span></dt><dd class="money" data-pfee>${v(r.fee)}</dd>
            <dt>${t("pr.cost")}</dt><dd class="money">${v(r.cost)}</dd>
            <dt>${t("pr.gross")}</dt><dd class="money">${v(r.gross)}</dd>
            <dt>${t("pr.expenses")}</dt><dd class="money" data-pexp>${money(r.expenses)}</dd>
            ${r.split && r.cancelledExp ? `<dt class="small muted">${t("pr.cancelledExp", { n: r.cancelled })}</dt><dd class="money small muted" data-pcancel>${money(r.cancelledExp)}</dd>` : ""}
            ${r.split && r.returnShip ? `<dt class="small muted">${t("pr.returnShip")}</dt><dd class="money small muted" data-preturn>${money(r.returnShip)}</dd>` : ""}
            ${r.split && r.undoneShip ? `<dt class="small muted">${t("pr.undoneShip")}</dt><dd class="money small muted" data-pundone>${money(r.undoneShip)}</dd>` : ""}
            ${r.discard ? `<dt>${t("pr.discard")}</dt><dd class="money" data-pdiscard>${money(r.discard)}</dd>` : ""}
            ${r.split && r.dmgRev ? `<dt class="small muted">${t("pr.damageRev")}</dt><dd class="money small muted" data-pdmg>${money(r.dmgRev)}</dd>` : ""}
            <dt>${t("pr.totalCost")}</dt><dd class="money">${v(r.totalCost)}</dd>
            <dt><b>${t("pr.profit")}</b></dt><dd class="money${r.profit !== null && r.profit < 0 ? " loss-text" : ""}"><b>${v(r.profit)}</b></dd>
            ${monthNetHtml(cur)}
          </dl>${r.missing ? `<p class="warning small">${t("cost.missingLines", { n: r.missing })}</p>` : ""}${monthNetNote(cur)}</div>`; }).join("")}
      <p class="muted small">${t("pr.basis")}</p></div>`;
  }
  // Giá vốn đã điều chỉnh (chỉ chủ): theo sản phẩm + khách; bấm vào một dòng để xem từng lần chỉnh.
  function costAdjHtml(from, to) {
    const na = t("common.na"), v = x => x === null ? na : money(x);
    const a = L.costAdjustments(D, from, to);
    const body = a.groups.length ? `<ul class="cadj-list">${a.groups.map(g => {
      const c = findCustomer(g.customerId), key = g.sku + "|" + g.customerId, open = rep.openAdj === key, pr = productOf(g.sku);
      return `<li class="cadj" data-cadj="${esc(key)}"><button type="button" class="cadj-head" data-cadj-toggle="${esc(key)}" aria-expanded="${open}">
          <span><b>${esc(pr.name)}</b> · ${esc(c ? c.name : na)}</span><b class="money">${v(g.diff)}</b></button>
        <div class="small muted">${t(g.remembered ? "cadj.remembered" : "cadj.orderOnly")} · ${t("cadj.lines", { n: g.lines, qty: nf.format(g.qty), unit: unitText(g.unit) })}</div>
        <div class="small">${t("cadj.defVsUsed", { def: v(g.defaultCost), used: money(g.usedCost), unit: unitText(g.unit) })}${g.diffMissing ? " · " + t("cadj.diffMissing", { n: g.diffMissing }) : ""}</div>
        ${g.note ? `<div class="small">${t("cadj.note", { note: esc(g.note) })}</div>` : ""}
        ${open ? `<ol class="cadj-events">${g.events.map(e => `<li class="small">${t("cadj.event", { no: e.orderNo, date: fmtDate(L.dateOf(e.at)),
            who: esc(e.auto ? t("cadj.auto") : whoName(e.by)), from: v(e.from), to: money(e.to) })}${e.kind === "adjustment" ? " · " + t("cadj.afterDelivery") : ""}${e.note ? " · " + esc(e.note) : ""}</li>`).join("")
            || `<li class="small muted">${t("cadj.noEvents")}</li>`}</ol>` : ""}</li>`; }).join("")}</ul>
      <div class="row cadj-total"><span>${t("cadj.total", { n: a.lines })}</span><b class="money">${money(a.total)}</b></div>`
      : `<p class="muted small">${t("cadj.none")}</p>`;
    return `<div class="block" id="report-costadj"><div class="block-title">${t("cadj.title")}</div>${body}<p class="muted small">${t("cadj.basis")}</p></div>`;
  }
  // Giá vốn sản phẩm hiện tại (kế toán, chỉ xem; chủ xem và sửa ở Cài đặt).
  function costNowHtml() {
    const now = L.currentCosts(D.raw.costs || [], D.today);
    const rows = D.products.map(p => `<li class="row small" data-costnow="${esc(p.sku)}"><span>${esc(p.name)}</span><b class="money">${now[p.sku] === undefined ? t("common.na")
      : t("costnow.value", { amount: money(now[p.sku]), unit: unitText(p.unit) })}</b></li>`).join("");
    return `<div class="block" id="report-costnow"><div class="block-title">${t("costnow.title")}</div><ul class="costnow-list">${rows}</ul><p class="muted small">${t("costnow.basis")}</p></div>`;
  }
  // A (06/12/2026): khối "Đơn đã giao" của kỳ đang xem, để rà và sửa. Ngày, Tuần: hiện từng đơn theo ngày.
  // Tháng, Quý, Năm: chỉ dòng tổng theo ngày, bấm vào ngày mới mở danh sách đơn. Số đã sửa; không có giá vốn.
  // Bước 3c phần A (14/12/2026): "Danh sách đơn" có nút lọc; mặc định "Đã giao" như trước.
  // Tìm số đơn hoặc ngày: trong mọi kỳ, mọi trạng thái. Tìm tên, mã khách: trong kỳ và bộ lọc đang chọn.
  function repList() {
    if (rep.ofilter === "loss" && !isOwner()) rep.ofilter = "delivered";
    return L.wideQuery(rep.dfilter || "") ? L.orderList(D, "0000-01-01", "9999-12-31", "all") : L.orderList(D, rep.from, rep.to, rep.ofilter);
  }
  // Lãi lỗ từng đơn trong Báo cáo (17/12/2026, chủ duyệt). Chỉ chủ thấy. Số giống "Giá vốn & lãi" của đơn; thiếu giá vốn ghi N/A.
  function profitTag(profit) {
    if (profit === null || profit === undefined) return `<span class="small muted" data-rdo-profit="na">${t("rdo.profitNa")}</span>`;
    return profit < 0 ? `<span class="small loss-text" data-rdo-profit="loss">${t("rdo.loss", { amount: money(-profit) })}</span>`
      : `<span class="small" data-rdo-profit="gain">${t("rdo.profit", { amount: money(profit) })}</span>`;
  }
  function dayProfitTag(orders) {
    const del = orders.filter(x => x.kind === "delivered");
    if (!del.length) return "";
    const ok = del.filter(x => x.profit !== null && x.profit !== undefined), miss = del.length - ok.length;
    const sum = ok.reduce((a, x) => a + x.profit, 0);
    const main = !ok.length ? "" : sum < 0 ? `<span class="loss-text">${t("rdo.dayLoss", { amount: money(-sum) })}</span>` : t("rdo.dayProfit", { amount: money(sum) });
    return ` <span class="small" data-rdo-dayprofit>${[main, miss ? t("rdo.dayMissing", { n: miss }) : ""].filter(Boolean).join(" · ")}</span>`;
  }
  // Khối "Lãi lỗ các đơn giao trong kỳ": mọi kỳ (kể cả Tuần), chỉ chủ.
  function periodProfitHtml(from, to, back) {
    const p = L.periodOrderProfit(D, from, to);
    const totalTxt = p.orders === p.missing ? t("common.na") : money(p.total);
    return `<div class="block" id="report-pprofit" data-pprofit><div class="block-title">${t("ppr.title")}</div>
      <div class="row"><span>${t("ppr.total", { n: p.orders - p.missing })}</span><b class="money${p.total < 0 ? " loss-text" : ""}" data-pprofit-total>${totalTxt}</b></div>
      <div class="row"><span>${t("ppr.loss")}</span>${p.lossN ? `<button type="button" class="link loss-text" data-ploss>${t("ppr.lossValue", { n: p.lossN, amount: money(p.loss) })}</button>`
        : `<span class="muted" data-ploss-none>${t(p.orders && p.missing === p.orders ? "ppr.lossUnknown" : p.missing ? "ppr.lossNoneKnown" : "ppr.lossNone")}</span>`}</div>
      ${p.missing ? `<p class="warning small" data-pprofit-missing>${t("ppr.missing", { n: p.missing })}</p>` : ""}
      ${back ? `<p class="muted small" data-pprofit-returnedall>${t("ppr.returnedAll", { n: back })}</p>` : ""}
      <p class="muted small">${t("ppr.basis")}</p></div>`;
  }
  const repScopeText = () => L.wideQuery(rep.dfilter || "") ? t("rdo.scopeWide") : "";
  // Đơn đã hủy: lý do, người hủy (khi biết), tiền đã trả của đơn đi đâu.
  function cancelInfoHtml(c, o) {
    const out = [], why = reasonText(o.cancelReasonCode, o.cancelReason);
    if (why) out.push(t("rdo.cancelReason", { reason: esc(why) }));
    const rv = (o.reversals || []).filter(x => x.kind === "cancel_order" && x.status === "approved").pop();
    if (rv) out.push(rv.by === rv.decidedBy ? t("rdo.cancelByRevDirect", { who: esc(whoName(rv.by)) }) : t("rdo.cancelByRev", { who: esc(whoName(rv.by)), by2: esc(whoName(rv.decidedBy)) }));
    else if (o.cancelledBy && o.cancelRequestedBy && o.cancelRequestedBy !== o.cancelledBy)
      out.push(t("rdo.cancelByRev", { who: esc(whoName(o.cancelRequestedBy)), by2: esc(whoName(o.cancelledBy)) }));
    else if (o.cancelledBy) out.push(t("rdo.cancelByRevDirect", { who: esc(whoName(o.cancelledBy)) }));
    else if (o.cancelRequestedBy) out.push(t("rdo.cancelRequested", { who: esc(whoName(o.cancelRequestedBy)) }));
    const rel = ((c && c.payments) || []).filter(p => p.release && p.orderId === o.id);
    const toCredit = rel.filter(p => !p.toDeposit).reduce((x, p) => x + p.amount, 0), toDep = rel.filter(p => p.toDeposit).reduce((x, p) => x + p.amount, 0);
    const dep = depositOfOrder(o.id);
    if (toCredit) out.push(`<span data-rdo-moved>${t("rdo.movedCredit", { amount: money(toCredit) })}</span>`);
    if (toDep) out.push(`<span data-rdo-moved>${t("rdo.movedDeposit", { amount: money(toDep) })}</span>`);
    if (dep) out.push(t("rdo.depositHeld", { amount: money(dep) }));
    if (!toCredit && !toDep && !dep) out.push(`<span data-rdo-moved>${t("rdo.nothingPaid")}</span>`);
    // Nút Hoàn tiền: chỉ trên đơn hủy có tiền đã chuyển, và khách còn tiền hoàn được (quy tắc hoàn tiền giữ nguyên).
    const btn = c && (toCredit || toDep || dep) && canRefund() && refundSources(c).length ? ` <button type="button" class="link" data-rrefund="${esc(c.id)}">${t("rdo.refund")}</button>` : "";
    return `<div class="small rdo-cancel" data-rdo-cancel>${out.join(" · ")}${btn}</div>`;
  }
  function repOrdersHtml(r) {
    const q = rep.dfilter || "";
    const listAll = repShort();
    const days = r.days.map(d => {
      const pq = L.parseQuery(q);
      const orders = pq.kind ? d.orders.filter(x => L.orderMatches(x.order, findCustomer(x.customerId), pq)) : d.orders;
      return { day: d.day, orders, kg: Math.round(orders.reduce((s, x) => s + x.kg, 0) * 1000) / 1000, goods: orders.reduce((s, x) => s + x.goods, 0) };
    }).filter(d => d.orders.length);
    if (!days.length) return `<p class="muted small">${t("rdo.none")}</p>`;
    const kgText = v => nf.format(Math.round(v * 1000) / 1000) + " " + t("unit.kg");
    // Máy tính: dòng ngày canh thành cột (ngày, số đơn, số kg, tiền hàng, lãi), số canh phải; cùng số với dòng chữ ở điện thoại.
    const wide = isWide(), profitCol = isOwner();
    const cols = cells => `<span class="rdo-cols${profitCol ? " p" : ""}">${cells.map((x, i) => i < 4 || profitCol ? `<span${i ? ' class="n"' : ""}>${x}</span>` : "").join("")}</span>`;
    const colHead = wide ? `<div class="rdo-colhead">${cols(["rdo.colDay", "rdo.colOrders", "rdo.colKg", "order.goodsTotal", "rdo.colProfit"].map(k => t(k)))}</div>` : "";
    return colHead + days.map(d => {
      // Đang tìm thì mở sẵn các ngày có kết quả, khỏi bấm từng ngày.
      const open = listAll || !!q.trim() || rep.openDay === d.day;
      // Đơn khách trả lại hết: có trong danh sách, không tính vào số đơn của ngày (27/12/2026).
      const back = d.orders.filter(x => x.returnedAll).length, n = d.orders.length - back;
      const backTag = back ? ` <span class="small muted rdo-back" data-rdo-dayback>${t("rdo.dayReturnedAll", { n: back })}</span>` : "";
      const head = wide ? cols([(listAll ? "" : open ? "▾ " : "▸ ") + fmtDate(d.day) + backTag, nf.format(n), kgText(d.kg), money(d.goods), dayProfitTag(d.orders)])
        : t("rdo.dayRow", { date: fmtDate(d.day), n, kg: kgText(d.kg), amount: money(d.goods) }) + backTag + (isOwner() ? dayProfitTag(d.orders) : "");
      const list = open ? `<ul class="rdo-list">${d.orders.map(x => {
        const c = findCustomer(x.customerId), items = x.rows.filter(l => l.qty).map(l => `${productOf(l.sku).name} ${nf.format(l.qty)} ${unitText(l.unit)}`).join(", ");
        return `<li class="rdo-order" data-rorder="${esc(x.order.id)}" tabindex="0"><div class="rdo-top"><span><b>#${esc(x.order.no)}</b> · ${esc(c ? c.name : t("common.na"))}${c ? ` <span class="small muted" data-rdo-code>${esc(c.code)}</span>` : ""}</span>
          <b class="money" data-rdo-goods>${money(x.goods)}</b></div>${isOwner() && x.kind === "delivered" ? `<div>${profitTag(x.profit)}</div>` : ""}
          <div class="small muted">${esc(items)} · <span data-rdo-kg>${kgText(x.kg)}</span>
          ${x.kind !== "delivered" ? ` <span class="badge ${x.kind === "cancelled" ? "overdue" : "warn"}" data-rdo-kind="${x.kind}">${t("rdo.kind." + x.kind)}</span>` : ""}${x.kind === "cancelled" && x.order.cancelKind ? ` <span class="small">${t("ckind." + x.order.cancelKind)}</span>` : ""}${x.order.undone && x.kind === "pending" ? ` <span class="badge adj" data-rdo-undone>${t("rdo.undone")}</span>` : ""}${x.returnedAll ? ` <span class="badge adj" data-rdo-returnedall>${t("rdo.returnedAll")}</span>` : ""}${x.adjusted ? ` <span class="badge adj" data-rdo-adjusted>${t("rdo.adjusted")}</span>` : ""}${x.pending ? ` <span class="badge warn" data-rdo-pending>${t("rdo.pending")}</span>` : ""}${(x.order.returned || []).some(g => !g.voidedAt) ? ` <span class="badge adj" data-rdo-returned>${t("rdo.returned")}</span>` : ""}</div>${x.kind === "cancelled" ? cancelInfoHtml(c, x.order) : ""}</li>`;
      }).join("")}</ul>` : "";
      return `<div class="rdo-day" data-rdo-day="${d.day}">${listAll ? `<div class="rdo-head">${head}</div>`
        : `<button type="button" class="rdo-head link" data-rday="${d.day}" aria-expanded="${open}">${wide ? "" : (open ? "▾" : "▸") + " "}${head}</button>`}${list}</div>`;
    }).join("");
  }
  function renderReport() {
    if (!rep.anchor) rep.anchor = D.today;
    const nBad = mismatchList().length;
    $("report-tools").innerHTML = (canRecon() ? `<button type="button" class="secondary" data-go="recon">${t("recon.open")}${nBad ? ` <span class="count bad">${nBad}</span>` : ""}</button>` : "")
      + (canSeeCost() ? `<button type="button" class="secondary" data-go="monthly">${t("mx.open")}</button><button type="button" class="secondary" data-go="history">${t("hist.open")}</button><button type="button" class="secondary" data-go="ncc">${t("ncc.open")}</button>` : "")
      + (isOwner() ? `<button type="button" class="secondary" data-go="opening">${t("od.open")}</button><button type="button" class="secondary" data-go="settings">${t("settings.open")}</button>` : "");
    $("report-tools").hidden = !$("report-tools").innerHTML;
    $("report-periods").innerHTML = ["day", "week", "month", "quarter", "year", "range"].map(p =>
      `<button type="button" class="chip${rep.period === p ? " active" : ""}" data-period="${p}">${t("report.period." + p)}</button>`).join("");
    $("report-label").textContent = periodLabel(rep.period, rep.anchor);
    const own = rep.period === "range", bad = own ? repRangeError() : "";
    $("report-range").hidden = !own; $("report-prev").hidden = $("report-next").hidden = own;
    $("report-label").parentElement.classList.toggle("range", own);
    $("report-range-error").textContent = bad ? t(bad) : ""; $("report-range-error").hidden = !bad;
    if (own) [["report-from", "cf"], ["report-to", "ct"]].forEach(([id, k]) => { if ($(id).value !== (rep[k] || "") && document.activeElement !== $(id)) $(id).value = rep[k] || ""; });
    if (bad) { $("report-body").innerHTML = ""; return; }
    const [from, to] = repRange();
    $("report-next").disabled = to >= D.today;
    const r = L.report(D, from, to);
    const kgFmt = v => nf.format(Math.round(v * 10) / 10) + " " + t("unit.kg");
    rep.from = from; rep.to = to;
    const ol = repList();
    rep.lastList = ol;
    const ordersBlock = `<div class="block" id="rep-orders"><div class="block-title">${t("rdo.title")}</div>
        <div class="chips" role="group" aria-label="${esc(t("rdo.filterLabel"))}">${L.ORDER_FILTERS.filter(f => f !== "loss" || isOwner()).map(f =>
          `<button type="button" class="chip${rep.ofilter === f ? " active" : ""}" data-ofilter="${f}" aria-pressed="${rep.ofilter === f}">${t("rdo.filter." + f)}</button>`).join("")}</div>
        <input id="rep-dfilter" type="search" value="${esc(rep.dfilter || "")}" placeholder="${esc(t("rdo.filterPh"))}" aria-label="${esc(t("rdo.filterPh"))}">
        <p class="muted small">${t(repShort() ? "rdo.hintList" : "rdo.hintDays")} ${t("rdo.dayBasis." + rep.ofilter)}</p>
        <p class="small warn-text" id="rep-scope" data-rep-scope${repScopeText() ? "" : " hidden"}>${repScopeText()}</p>
        <div id="rep-orders-list">${repOrdersHtml(ol)}</div></div>`;
    const crBlock = canSeeCR() ? cancelReturnHtml(from, to) : "";
    const pprofitBlock = isOwner() ? periodProfitHtml(from, to, r.returnedAll) : "";
    const monthBlock = canSeeCost() ? monthlyProfitHtml(from, to) : "", costBlock = canSeeCost() ? costAdjHtml(from, to) + (isOwner() ? "" : costNowHtml()) : "";
    // Máy tính: đơn hàng bên trái; xếp hạng, sản phẩm, lãi bên phải (màn rất rộng: lãi theo tháng thành cột thứ ba). Điện thoại: một cột, lãi lên đầu
    // (25/12/2026): ngay dưới thẻ số kg và tiền hàng là lãi các đơn của kỳ, lãi theo tháng, rồi mới tới xếp hạng, sản phẩm, đơn hàng, giá vốn. Vai không xem lãi: như cũ.
    // Kỳ dài hơn một tháng thì các thẻ lãi từng tháng ở dưới danh sách đơn như cũ (Năm có tới 12 thẻ), vì lãi cả kỳ đã ở đầu màn; kế toán không có số lãi cả kỳ nên vẫn để lên trên.
    const longTail = isOwner() && from.slice(0, 7) !== to.slice(0, 7);
    const lay = (top, sales) => isWide()
      ? `${top}<div class="rp-cols"><div>${ordersBlock}${crBlock}</div><div class="rp-side"><div>${sales}${pprofitBlock}</div><div>${monthBlock}${costBlock}</div></div></div>`
      : `${top}${pprofitBlock}${longTail ? "" : monthBlock}${sales}${ordersBlock}${crBlock}${longTail ? monthBlock : ""}${costBlock}`;
    if (!r.orders && !r.returnedAll) { $("report-body").innerHTML = lay(`${statsHtml(kgFmt(0), 0, 0, 0)}<p class="muted">${t("report.empty")}</p>`, ""); bindReportBody(); return; }
    const max = r.byCustomer.length ? r.byCustomer[0].kg || 1 : 1;
    const share = v => r.kg ? Math.round(v / r.kg * 1000) / 10 : 0;
    const qtyText = p => p.kg || !p.pieces ? kgFmt(p.kg) : nf.format(p.pieces) + " " + unitText("piece");
    rep.last = r;
    $("report-body").innerHTML = lay(statsHtml(kgFmt(r.kg), r.orders, r.customers, r.goods, r.returnedAll), `
      <div class="block"><div class="block-title">${t("report.byCustomer")}</div>
        <ol class="rank">${r.byCustomer.map((x, i) => { const c = findCustomer(x.id);
          return `<li data-rep-cust="${esc(x.id)}"><div class="rank-top"><span><span class="n">${i + 1}.</span>${esc(c ? c.name : t("common.na"))}</span><b>${kgFmt(x.kg)}</b></div>
            <div class="rank-bar"><span data-w="${Math.max(3, x.kg / max * 100)}"></span></div></li>`; }).join("")}</ol></div>
      <div class="block"><div class="block-title">${t("report.byProduct")}</div>
        <table class="prod-table"><thead><tr><th>${t("report.colProduct")}</th><th>${t("report.colDelivered")}</th><th>${t("report.colReceived")}</th></tr></thead>
        <tbody>${r.byProduct.map((p, i) => `<tr data-rep-prod="${esc(p.sku)}"><td>${esc(productOf(p.sku).name)}${i === 0 && p.kg > 0 ? `<span class="badge top">${t("report.top")}</span>` : ""}
          ${p.kg > 0 ? `<div class="small muted">${t("report.share", { p: nf.format(share(p.kg)) })}</div>` : ""}</td><td><b>${qtyText(p)}</b></td><td class="muted">${t("common.na")}</td></tr>`).join("")}</tbody></table></div>
      <div class="block"><div class="block-title">${t("report.shipping")}</div>
        <div>${r.shippingOrders ? t("report.shippingValue", { amount: money(r.shipping), n: r.shippingOrders }) : `<span class="muted">${t("report.shippingNone")}</span>`}</div></div>`) + `
      <p class="muted small">${t("report.basis")}</p>`;
    // Đặt độ dài thanh bằng JS: trang chặn thuộc tính style viết thẳng trong HTML (chính sách bảo mật).
    $("report-body").querySelectorAll("[data-w]").forEach(el => { el.style.width = el.dataset.w + "%"; });
    bindReportBody();
  }
  // Bước 3c phần B (14/12/2026): báo cáo "Đơn hủy và hoàn" của kỳ đang xem. Chủ, kế toán thấy cả chi phí đơn hủy và giá vốn hàng hỏng;
  // bán hàng thấy khách mình (máy chủ đã lọc), không có số tiền cước, chi phí, giá vốn. Marketing không thấy.
  const canSeeCR = () => !!me && me.role !== "marketing";
  function cancelReturnHtml(from, to) {
    const x = L.cancelReturnReport(D, from, to), T = x.totals, cost = canSeeCost(), sales = !cost;
    const who = id => { const c = findCustomer(id); return c ? `${esc(c.name)} <span class="small muted">${esc(c.code)}</span>` : t("common.na"); };
    const oref = (o, id) => `<button type="button" class="link" data-crorder="${esc(o.id)}">#${esc(o.no)}</button> · ${who(id)}`;
    const ev = x.events.map(e => `<li class="small" data-cr-event="${e.type}"><b>${fmtDate(e.date)}</b> · ${t("cr.type." + e.type)} · ${oref(e.order, e.customerId)}
        ${reasonText(e.reasonCode, e.reason) ? " · " + esc(reasonText(e.reasonCode, e.reason)) : ""} · <span class="money">${t("cr.goodsDown", { amount: money(e.goods) })}</span>
        ${cost && e.cost ? ` · <span data-cr-ecost>${t("cr.eventCost", { amount: money(e.cost) })}</span>` : ""}</li>`).join("");
    const sh = x.shippings.map(r => `<li class="small" data-cr-ship><b>${fmtDate(r.x.date)}</b> · ${oref(r.order, r.customerId)} · ${t("ship.case." + r.x.payerCase)}
        ${!sales && r.x.amount ? ` · <span class="money">${money(r.x.amount)}</span>` : ""}</li>`).join("");
    const rg = x.returned.map(r => `<li class="small" data-cr-rg="${r.g.condition}"><b>${fmtDate(r.g.date)}</b> · ${oref(r.order, r.customerId)} · ${esc(productOf(r.g.sku).name)} ${nf.format(r.g.qty)} ${unitText(r.g.unit)}
        · ${t("rg.cond." + r.g.condition)}${r.g.condition === "discard" && r.g.payer ? " · " + t("rg.payer." + r.g.payer) : ""}
        ${cost && r.g.condition === "discard" ? ` · <span data-cr-rgcost>${r.value === null ? t("cost.src.none") : t("cr.rgCost", { amount: money(r.value) })}</span>` : ""}</li>`).join("");
    const reasons = T.byReason.map(b => `${esc(b.code ? t("rcode." + b.code) : t("cr.noReason"))} ${b.n}`).join(" · ");
    return `<div class="block" id="rep-cr"><div class="block-title">${t("cr.title")}</div>
      <dl class="kv">
        <dt>${t("cr.count")}</dt><dd data-cr-count>${T.count}</dd>
        <dt>${t("cr.goods")}</dt><dd class="money" data-cr-goods>${money(T.goods)}</dd>
        ${sales ? "" : `<dt>${t("cr.ship")}</dt><dd class="money" data-cr-shiptotal>${money(T.ship)}</dd>
          ${T.shipBilled ? `<dt class="small muted">${t("cr.shipBilled")}</dt><dd class="money small muted" data-cr-billed>${money(T.shipBilled)}</dd>` : ""}`}
        ${cost ? `<dt>${t("cr.cancelledCost")}</dt><dd class="money" data-cr-cexp>${money(T.cancelledCost)}</dd>
          <dt>${t("cr.discard")}</dt><dd class="money" data-cr-discard>${money(T.discard)}</dd>` : ""}
      </dl>
      ${cost && T.discardMissing ? `<p class="warning small">${t("cost.missingLines", { n: T.discardMissing })}</p>` : ""}
      ${reasons ? `<p class="small" data-cr-reasons>${t("cr.byReason", { list: reasons })}</p>` : ""}
      <div class="block-title small">${t("cr.events")}</div>${ev ? `<ul class="cr-list">${ev}</ul>` : `<p class="muted small">${t("cr.none")}</p>`}
      <div class="block-title small">${t("cr.shippings")}</div>${sh ? `<ul class="cr-list">${sh}</ul>` : `<p class="muted small">${t("cr.none")}</p>`}
      <div class="block-title small">${t("cr.returned")}</div>${rg ? `<ul class="cr-list">${rg}</ul>` : `<p class="muted small">${t("cr.none")}</p>`}
      <p class="muted small">${t(cost ? "cr.basis" : "cr.basisSales")}</p></div>`;
  }
  // ---------- Bước 3c phần C (14/12/2026): Lịch sử thao tác (chủ, kế toán; chỉ xem) ----------
  // Đọc qua hàm máy chủ hh86_nhat_ky: chủ thấy hết; kế toán đã bỏ phần chỉ chủ xem (chi phí nhóm Lương, sao lưu, ô Lương của lần chốt).
  const HIST_LIMIT = 500;
  const HIST_TABLES = ["orders", "order_lines", "order_adjustments", "delivery_reversals", "payments", "payment_allocations", "receivables", "credit_releases",
    "deposit_uses", "refunds", "return_shippings", "returned_goods", "customers", "contacts", "contact_shares", "assistant_drafts", "order_drafts", "promises", "balance_checks", "cash_checks", "products",
    "group_prices", "customer_groups", "product_costs", "order_line_costs", "order_expenses", "expense_categories", "monthly_expenses", "month_closes",
    "settings", "profiles", "roles", "backup_log", "suppliers", "supplier_moves", "supplier_items", "stock_products", "stock_lots", "stock_lot_costs", "stock_moves", "stock_reviews"];
  // ---------- Nợ đầu kỳ (chủ DUYỆT bản gọn 21/12/2026): chỉ chủ thấy và dùng ----------
  // Mỗi khoản: khách, số tiền (số nguyên đồng), ngày phát sinh, hạn trả, nguồn bằng chứng (sao kê / Zalo / phiếu giao) và ghi chú
  // bằng chứng. Thiếu nguồn hoặc ghi chú thì không lưu (máy chủ cũng từ chối). Khoản chưa có bằng chứng thì không nhập, giữ ở Sheet.
  // Ghi qua hàm máy chủ hh86_ghi_no_dau_ky với mã lần ghi tạo lúc mở ô: gửi lại cùng mã không tạo khoản thứ hai; chưa rõ thì ô khóa
  // như các ô ghi tiền khác. Số tiền không sửa: sai thì "Bỏ khoản" (bắt buộc lý do, qua hàm hh86_bo_no_dau_ky, không xóa, có nhật ký)
  // rồi nhập lại; đã có tiền trừ vào khoản đó thì máy chủ không cho bỏ. Hạn trả, nguồn, ghi chú sửa thẳng (máy chủ ghi nhật ký).
  // Số còn nợ của từng khoản lấy từ máy chủ (bảng xem receivable_balances); màn này không tự cộng tổng.
  const OD_SRC = ["bank", "zalo", "delivery_note"];
  const OD_COLS = "id, customer_id, goods_amount, arisen_on, due_on, note, evidence_source, evidence_note, voided_at, void_reason, created_at, created_by";
  const odBlank = () => ({ cid: "", amount: "", arisen: "", due: "", src: "", ev: "", note: "", reqId: newReqId() });
  // carry: lần ghi xong khi chủ đang ở màn khác: giữ lời báo (và ô) để thấy khi quay lại.
  const od = { form: null, rows: null, loading: false, error: "", notice: "", busy: false, edit: null, ef: null, voidId: null, voidReason: "", carry: false, hl: null, bal: null, seq: 0, wait: new Map(), tick: 0, checking: null, locked: null };
  const odSrcName = s => OD_SRC.includes(s) ? t("od.src." + s) : t("od.srcNone");
  const odSrcOptions = sel => `<option value="">${t("od.pickSrc")}</option>` + OD_SRC.map(s => `<option value="${s}"${s === sel ? " selected" : ""}>${t("od.src." + s)}</option>`).join("");
  // Codex 5f69f6f..0905f78 mục 2, 5: rời màn KHÔNG bỏ lần ghi đang gửi hoặc chưa rõ (bản chụp pend.od giữ mã lần ghi và nội dung);
  // quay lại thì ô khóa với đúng nội dung đó, gửi lại đúng mã đó. Chỉ khi không còn lần ghi nào mới mở ô trống.
  function odLeave() {
    od.edit = null; od.ef = null; od.voidId = null; od.voidReason = "";
  }
  function openOpening() {
    if (!isOwner()) return show("today");
    if (!od.carry && !od.busy && !pend.od) { od.form = odBlank(); od.error = ""; od.notice = ""; od.hl = null; od.locked = null; }
    if (!od.form) od.form = odBlank();
    od.carry = false; od.edit = null; od.ef = null; od.voidId = null; od.voidReason = "";
    renderOpening();
    loadOpening();
  }
  // Codex 5f69f6f..0905f78 mục 6: đánh số lượt tải (như reloadAll); kết quả của lượt cũ về muộn thì bỏ, chỉ nhận lượt mới nhất.
  function odFresh() { if (state.screen === "opening" && !od.busy && od.readAt !== wrote) loadOpening(); }
  // Trả true khi danh sách (và số dư dùng chung, nếu phải đọc lại) đã là số mới; false khi đọc hỏng. Có lượt mới hơn thì trả kết quả của lượt đó.
  function loadOpening() { return od.last = readOpening(); }
  async function readOpening() {
    const my = ++od.seq;
    let ok = true;
    od.loading = true; od.readAt = wrote;
    if (state.screen === "opening") keepFocus(renderOpening);
    // Codex 5f69f6f..0905f78 mục 4: số đã trả / còn nợ đọc CÙNG LÚC với danh sách (không dùng số dư tải từ trước), nên nút "Bỏ khoản"
    // chỉ hiện theo số mới nhất của máy chủ.
    try {
      const t0 = ++od.tick;   // lượt đọc này bắt đầu sau mọi phản hồi lệnh bỏ đã nhận (od.wait … at < t0)
      const [rows, bal] = await Promise.all([
        tbl("receivables", OD_COLS, { where: q => q.eq("source_kind", "opening"), order: [["created_at", { ascending: false }], "id"] }),
        tbl("receivable_balances", "id, total_outstanding, goods_paid, surcharge_paid, voided_at", { where: q => q.eq("source_kind", "opening") }),
      ]);
      if (my !== od.seq) return od.last;
      od.rows = rows; od.bal = bal;
      // Codex 0905f78..13d6053 mục 5: ô xác nhận bỏ khoản đang mở mà số vừa đọc cho thấy đã có tiền trừ vào (hoặc khoản đã bỏ): đóng ô, báo lý do.
      if (od.voidId && !od.busy) {
        const vr = rows.find(x => x.id === od.voidId), vb = bal.find(x => x.id === od.voidId);
        const vpaid = vb ? Number(vb.goods_paid || 0) + Number(vb.surcharge_paid || 0) : 0;
        if (!vr || vr.voided_at || !vb || vpaid > 0) {
          od.voidId = null; od.voidReason = "";
          if (vr && vr.voided_at) { od.error = ""; od.notice = t("od.voidClosedVoided"); }
          else od.error = t("od.voidClosedPaid");
        }
      }
      // Codex 0905f78..13d6053 mục 2: danh sách vừa đọc mới hơn số dư dùng chung (D.balances: Cần thu hôm nay, tổng nợ, hồ sơ khách)
      // hoặc còn lệnh bỏ khoản đã xong / chưa rõ: tải lại số dư dùng chung SAU danh sách (nên thấy ít nhất những gì danh sách thấy).
      if (od.wait.size || odBalDiff(bal)) {
        const fresh = await reloadAll({ status: "none" });
        if (my !== od.seq) return od.last;
        ok = fresh;
        if (fresh) odSettle(bal, t0);
        else od.error = t("od.syncFailed", { reason: t("app.reloadFailedTail") });
      }
    } catch (er) {
      if (er instanceof StaleSession) return false;
      if (my !== od.seq) return od.last;
      ok = false; od.rows = null; od.bal = null; od.error = t("od.loadFailed", { reason: reason(er) });
    }
    od.loading = false;
    if (state.screen === "opening") keepFocus(renderOpening);
    return ok;
  }
  // Số dư của các khoản nợ đầu kỳ vừa đọc có khác số dư dùng chung không (đã bỏ, còn nợ, đã trả).
  function odBalDiff(bal) {
    const all = (D && D.balances) || [];
    return (bal || []).some(b => { const d = all.find(x => x.id === b.id);
      return !d || !!d.voided_at !== !!b.voided_at || Number(d.total_outstanding) !== Number(b.total_outstanding)
        || Number(d.goods_paid || 0) + Number(d.surcharge_paid || 0) !== Number(b.goods_paid || 0) + Number(b.surcharge_paid || 0); });
  }
  // Codex 079417e..aa5488b mục 2 (đơn giản hóa): lệnh bỏ khoản nợ đầu kỳ đang gửi hoặc chưa rõ kết quả thì ghi dấu khách "chờ đối chiếu
  // bỏ khoản" (od.wait: mã khách -> mã khoản -> { at, fly, cancelled }). Khi dấu còn:
  // - ô ghi tiền của khách đó (Khách đã trả, Trừ cọc, Cọc, Hoàn tiền) không có lần ghi nào thì đóng ngay; ô đang có lần ghi chờ / đang gửi
  //   thì giữ nguyên (gửi lại y nguyên vẫn được), chỉ chặn Lưu mới;
  // - hồ sơ khách thay các nút mở ô đó bằng "Kiểm lại số dư"; không có tự đọc lại theo giờ, không có ngưỡng thời gian tự mở.
  // Xóa dấu một khoản chỉ khi: lượt đọc số dư BẮT ĐẦU SAU lúc nhận phản hồi lệnh bỏ (at, đếm bằng od.tick) thành công, thấy khoản đã bỏ, và
  // tải lại số dư dùng chung thành công; hoặc lệnh bỏ thất bại chắc chắn: lỗi HH86_…, hoặc 57014 (máy chủ hủy câu lệnh) rồi lượt đọc mới
  // thấy khoản còn. Mở ô sau đó luôn tự điền theo số mới.
  const odWaiting = cid => !!cid && od.wait.has(cid) && od.wait.get(cid).size > 0;
  function odMark(cid, id, x) {
    if (!od.wait.has(cid)) od.wait.set(cid, new Map());
    od.wait.get(cid).set(id, x);
    odCloseIdle(cid);
  }
  function odUnmark(cid, id) {
    const m = od.wait.get(cid); if (!m) return;
    m.delete(id); if (!m.size) od.wait.delete(cid);
  }
  // Đóng các ô ghi tiền của khách đang mở mà không có lần ghi chờ / đang gửi; hồ sơ khách đang mở thì vẽ lại (hiện nút "Kiểm lại số dư").
  function odCloseIdle(cid) {
    let closed = false;
    for (const dlg of ["pay", "duse", "refund"]) {
      if ($(dlg).hidden || $(dlg).dataset.id !== cid || pendOf($(dlg).dataset.pendKey) || dlgBusy(dlg)) continue;
      $(dlg).hidden = true; closed = true;
    }
    if (!$("sheet").hidden && sheetState.customerId === cid && findCustomer(cid)) {
      if (closed) tell(cid, t("od.waitClosed"), { key: "ndk-dong:" + cid }); else refreshSheet();
    }
  }
  // Ô đang có lần ghi chờ mà khách đang chờ đối chiếu: không Lưu lần ghi mới (gửi lại y nguyên vẫn được, qua thanh khóa).
  function odBlockSave(dlg) { $(dlg + "-error").textContent = t("od.waitBlocked"); $(dlg + "-error").hidden = false; }
  // Số dư vừa đọc (bắt đầu ở lượt t0) và số dư dùng chung đã tải lại thành công SAU lượt đọc đó: xóa dấu các khoản đã có kết quả.
  // Codex aa5488b..6731abf lỗi 4: lượt đọc đó thấy khoản CHƯA bỏ mà đã có tiền phân bổ (khách đã trả vào khoản): máy chủ không cho bỏ
  // khoản đã có tiền (HH86_OPENING_HAS_PAYMENT) nên lệnh bỏ không thể có hiệu lực nữa: hết chờ, báo rõ lý do (khoản vẫn còn).
  // Trả về { touched: các khách đã xóa dấu, paid: các khách hết chờ vì khoản đã có tiền }.
  function odSettle(bal, t0) {
    const touched = new Set(), paid = new Set();
    for (const [cid, m] of [...od.wait.entries()]) {
      for (const [id, x] of [...m.entries()]) {
        if (x.fly || !(x.at < t0)) continue;
        const b = (bal || []).find(y => y.id === id);
        if (!b) continue;
        if (b.voided_at || x.cancelled) { odUnmark(cid, id); touched.add(cid); }
        else if (Number(b.goods_paid || 0) + Number(b.surcharge_paid || 0) > 0) { odUnmark(cid, id); touched.add(cid); paid.add(cid); }
      }
    }
    // Hồ sơ khách đang mở là khách có khoản đã có tiền: báo ngay trong hồ sơ; khách khác: báo trên thanh #late, ghi tên khách, tới khi bấm
    // "Đã xem" (22/12/2026: trước đây nằm chung chỗ với lỗi tải lại, #data-error, nên lượt tải lại kế tiếp ẩn mất lời báo).
    // Codex 6731abf..c065b3c lỗi 4: chỉ nói "Hết chờ đối chiếu" khi khách KHÔNG còn khoản nào đang chờ; còn khoản khác chờ thì nói rõ vẫn chờ.
    const shown = !$("sheet").hidden && sheetState.customerId && paid.has(sheetState.customerId) ? sheetState.customerId : null;
    if (shown) setNotice(t(odWaiting(shown) ? "od.waitPaidStill" : "od.waitPaid"));
    // Khách đã hết khoản chờ: bỏ dòng "vẫn còn lệnh bỏ khoản khác đang chờ" của khách đó còn trên thanh, không để lời báo đã cũ.
    lateList = lateList.filter(x => !(touched.has(x.cid) && !odWaiting(x.cid) && x.msg === t("od.waitPaidStill"))); renderLate();
    for (const c of paid) if (c !== shown && findCustomer(c)) tellLate(c, t(odWaiting(c) ? "od.waitPaidStill" : "od.waitPaid"), null, "ndk:" + c);
    odRefreshOpen();
    return { touched, paid };
  }
  // Số dư dùng chung vừa đổi: hồ sơ khách (cả nút ghi tiền) và bảng chi tiết (Cần thu hôm nay / Tổng nợ) vẽ lại theo số mới.
  function odRefreshOpen() {
    if (!D) return;
    refreshSheet();
    if (!$("tdetail").hidden && $("tdetail").dataset.kind) openDetail($("tdetail").dataset.kind);
  }
  // Đọc số dư MỚI các khoản đang chờ (cid: chỉ của khách đó; null: tất cả). quiet: lượt tự chạy khi mở màn (lỗi thì báo trên thanh lỗi);
  // không quiet: nút "Kiểm lại số dư" (báo kết quả trong hồ sơ khách). Không đọc được thì GIỮ dấu và báo, không im lặng.
  async function odCheckWait(cid, quiet) {
    if (!D || !od.wait.size || (cid && !odWaiting(cid))) return;
    if (od.checking) { await od.checking.catch(() => null); if (!quiet && cid && odWaiting(cid)) return odCheckWait(cid, quiet); return; }
    const ids = [];
    for (const [c, m] of od.wait.entries()) if (!cid || c === cid) for (const [id, x] of m.entries()) if (!x.fly) ids.push(id);
    if (!ids.length) { if (!quiet && cid) tell(cid, t("od.waitStill"), { key: "ndk:" + cid }); return; }
    const btn = document.querySelector(`#sheet [data-od-check]`); if (btn) btn.disabled = true;
    const run = (async () => {
      const t0 = ++od.tick;
      let bal = await tbl("receivable_balances", "id, total_outstanding, goods_paid, surcharge_paid, voided_at", { where: q => q.in("id", ids) });
      bal = (bal || []).filter(b => ids.includes(b.id));
      if (!(await reloadAll({ status: "none" }))) throw new Error(t("app.reloadFailedTail"));
      return odSettle(bal, t0);
    })();
    od.checking = run;
    try {
      const res = await run;
      if (!quiet && cid) tell(cid, t(res.paid.has(cid) ? (odWaiting(cid) ? "od.waitPaidStill" : "od.waitPaid") : odWaiting(cid) ? "od.waitStill" : "od.waitDone"), { key: "ndk:" + cid });
    } catch (er) {
      if (er instanceof StaleSession) return;
      if (!quiet && cid) tell(cid, t("od.waitFailed", { reason: reason(er) }), { key: "ndk:" + cid });
      else {
        $("data-error").innerHTML = `${esc(t("od.syncFailed", { reason: reason(er) }))} <button type="button" class="secondary" data-od-recheck>${esc(t("od.recheck"))}</button>`;
        $("data-error").hidden = false;
      }
    } finally { if (od.checking === run) od.checking = null; }
  }
  function odRowHtml(r) {
    const c = findCustomer(r.customer_id), b = (od.bal || []).find(x => x.id === r.id) || null;
    const paid = b ? Number(b.goods_paid || 0) + Number(b.surcharge_paid || 0) : 0;
    let tail;
    if (r.voided_at) {
      tail = `<p class="small warn-text" data-od-voided>${t("od.voided", { at: tsText(r.voided_at), reason: esc(r.void_reason || "") })}</p>`;
    } else if (od.edit === r.id && od.ef) {
      const e = od.ef;
      tail = `<div class="od-edit" data-od-editbox>
          <label class="field"><span>${t("od.due")}</span><input id="od-e-due" type="date" value="${esc(e.due)}"></label>
          <label class="field"><span>${t("od.srcLabel")}</span><select id="od-e-src">${odSrcOptions(e.src)}</select></label>
          <label class="field"><span>${t("od.ev")}</span><input id="od-e-ev" type="text" maxlength="500" value="${esc(e.ev)}" placeholder="${esc(t("od.evPh"))}"></label>
          <label class="field"><span>${t("od.note")}</span><input id="od-e-note" type="text" maxlength="500" value="${esc(e.note)}"></label>
          <p class="muted small">${t("od.editHint")}</p>
          <div class="stack"><button type="button" class="primary" data-od-esave="${esc(r.id)}"${od.busy ? " disabled" : ""}>${t("od.editSave")}</button>
          <button type="button" class="link" data-od-ecancel${od.busy ? " disabled" : ""}>${t("od.cancel")}</button></div></div>`;
    } else if (od.voidId === r.id && b && paid === 0) {
      tail = `<div class="od-void" data-od-voidbox>
          <label class="field"><span>${t("od.voidReason")}</span><input id="od-v-reason" type="text" maxlength="500" value="${esc(od.voidReason)}" placeholder="${esc(t("od.voidReasonPh"))}"></label>
          <p class="muted small">${t("od.voidHint")}</p>
          <div class="stack"><button type="button" class="primary" data-od-vsave="${esc(r.id)}"${od.busy ? " disabled" : ""}>${t("od.voidConfirm", { amount: money(Number(r.goods_amount)) })}</button>
          <button type="button" class="link" data-od-vcancel${od.busy ? " disabled" : ""}>${t("od.cancel")}</button></div></div>`;
    } else {
      tail = `<div class="small" data-od-out>${b ? t("od.outstanding", { amount: money(Number(b.total_outstanding)) }) : t("od.outstandingNa")}</div>
        <div class="stack od-actions"><button type="button" class="secondary" data-od-edit="${esc(r.id)}"${od.busy || od.loading ? " disabled" : ""}>${t("od.edit")}</button>
        ${!b ? "" : paid > 0 ? `<p class="muted small" data-od-paid>${t("od.paidNoVoid")}</p>` : `<button type="button" class="secondary" data-od-void="${esc(r.id)}"${od.busy ? " disabled" : ""}>${t("od.void")}</button>`}</div>`;
    }
    const hl = od.hl === r.id;
    return `<li class="card od-row${r.voided_at ? " voided" : ""}${hl ? " od-hl" : ""}" data-od-row="${esc(r.id)}"${hl ? " data-od-hl" : ""}>
        <div class="card-top"><span class="card-name">${esc(c ? c.name : t("common.na"))}</span><b class="money">${money(Number(r.goods_amount))}</b></div>
        <div class="small">${t("od.rowDates", { arisen: fmtDate(r.arisen_on), due: fmtDate(r.due_on) })}</div>
        <div class="small" data-od-ev>${t("od.rowEvidence", { src: odSrcName(r.evidence_source), note: esc(r.evidence_note || t("common.na")) })}</div>
        ${r.note ? `<div class="small muted">${esc(r.note)}</div>` : ""}
        <div class="small muted">${t("od.rowBy", { at: tsText(r.created_at), who: esc(mxWho(r.created_by)) })}</div>
        ${tail}</li>`;
  }
  function renderOpening() {
    if (!D) return;   // đã rời phiên
    const pm = pend.od || null;
    if (pm) od.form = Object.assign({}, pm.ctx.form);
    if (!od.form) od.form = odBlank();
    const f = od.form;
    const custs = D.customers.slice().sort((a, b) => a.name.localeCompare(b.name, "vi"));
    const rows = od.rows || [];
    $("opening-body").innerHTML = `
      <p class="muted small">${t("od.intro")}</p>
      ${od.notice ? `<p class="notice" role="status" data-od-notice>${esc(od.notice)}</p>` : ""}
      ${od.error ? `<p class="error small" role="alert" data-od-error>${esc(od.error)}</p>` : ""}
      <section class="block od-add" id="od-add">
        <div class="block-title">${t("od.addTitle")}</div>
        <label class="field"><span>${t("od.customer")}</span><select id="od-cid"><option value="">${t("od.pickCustomer")}</option>${custs.map(c =>
          `<option value="${esc(c.id)}"${c.id === f.cid ? " selected" : ""}>${esc(c.name)} · ${esc(c.code)}</option>`).join("")}</select></label>
        <label class="field"><span>${t("od.amount")}</span><input id="od-amount" type="number" inputmode="numeric" min="1" step="1000" value="${esc(f.amount)}" placeholder="${esc(t("od.amountPh"))}"></label>
        <label class="field"><span>${t("od.arisen")}</span><input id="od-arisen" type="date" max="${esc(D.today)}" value="${esc(f.arisen)}"></label>
        <label class="field"><span>${t("od.due")}</span><input id="od-due" type="date" value="${esc(f.due)}"></label>
        <label class="field"><span>${t("od.srcLabel")}</span><select id="od-src">${odSrcOptions(f.src)}</select></label>
        <label class="field"><span>${t("od.ev")}</span><input id="od-ev" type="text" maxlength="500" value="${esc(f.ev)}" placeholder="${esc(t("od.evPh"))}"></label>
        <label class="field"><span>${t("od.note")}</span><input id="od-note" type="text" maxlength="500" value="${esc(f.note)}" placeholder="${esc(t("od.notePh"))}"></label>
        <p class="muted small">${t("od.addHint")}</p>
        <button type="button" class="primary" data-od-add${od.busy || od.locked ? " disabled" : ""}>${t(od.busy && !pm ? "od.saving" : "od.add")}</button>
        ${od.locked && !pm ? `<button type="button" class="secondary" data-od-fresh${od.busy ? " disabled" : ""}>${t("od.fresh")}</button>` : ""}
      </section>
      <section class="block" id="od-list">
        <div class="block-title">${t("od.listTitle")}</div>
        ${od.loading && !od.rows ? `<p class="muted small">${t("od.loading")}</p>`
          : rows.length ? `<ul class="cards" data-od-list>${rows.map(odRowHtml).join("")}</ul>` : `<p class="muted small" data-od-empty>${t("od.empty")}</p>`}
      </section>`;
    moneyIn("opening-body");
    if (pm) { const add = $("od-add"); if (add) pendLock(add, pm, od.busy, add.firstElementChild.nextElementSibling); }
    else if (od.locked) $("od-add").querySelectorAll("input, select").forEach(el => { el.disabled = true; });
    // Đang gửi: nội dung gửi đi đã chốt, chữ gõ thêm sẽ mất khi bị từ chối. Khóa mọi ô tới khi có trả lời (27/12/2026, C2).
    if (od.busy) $("opening-body").querySelectorAll("input, select, button").forEach(el => { el.disabled = true; });
  }
  // Kiểm ô trước khi gửi (máy chủ kiểm lại y như vậy). Trả tên ô sai đầu tiên, hoặc "".
  function odBad(f) {
    const amount = Number(f.amount);
    if (!f.cid || !findCustomer(f.cid)) return "customer";
    if (!/^\d+$/.test(String(f.amount).trim()) || !Number.isSafeInteger(amount) || amount <= 0) return "amount";
    if (!f.arisen || f.arisen > D.today) return "arisen";
    if (!f.due || f.due < f.arisen) return "due";
    if (!OD_SRC.includes(f.src)) return "src";
    if (!f.ev.trim()) return "ev";
    return "";
  }
  function odAdd() {
    const f = od.form, bad = odBad(f);
    od.notice = ""; od.hl = null;
    if (bad) { od.error = t("od.need." + bad); return renderOpening(); }
    if (moneyStop($("od-amount"))) return;
    const c = findCustomer(f.cid), amount = Number(f.amount), ev = f.ev.trim(), note = f.note.trim();
    const snap = { key: "od", dlg: "od", kind: "rpc", fn: "hh86_ghi_no_dau_ky", need: ["id", "repeat"],
      body: { p_req: f.reqId, p_customer: f.cid, p_amount: amount, p_arisen_on: f.arisen, p_due_on: f.due, p_source: f.src, p_evidence: ev, p_note: note || null },
      ctx: { form: Object.assign({}, f), name: c.name, amount },
      scope: { opening: f.cid },
      view: [["pend.v.kind", t("od.addTitle")], ["od.v.customer", c.name], ["pend.v.amount", money(amount)],
        ["od.v.dates", t("od.rowDates", { arisen: fmtDate(f.arisen), due: fmtDate(f.due) })], ["pend.v.source", odSrcName(f.src) + " · " + ev]].concat(note ? [["pend.v.note", note]] : []) };
    return PEND.od.run(snap, false);
  }
  // Ô đang mở có còn là ô của lần ghi này không (chủ có thể đã rời màn rồi quay lại).
  const odMine = snap => !!od.form && od.form.reqId === snap.body.p_req;
  // Codex 5f69f6f..0905f78 mục 3: máy chủ trả HH86_REQUEST_CONFLICT (mã lần ghi đã có, nội dung khác) nghĩa là lần bấm trước ĐÃ ghi
  // khoản này, rồi khoản đã được sửa. Không cấp mã mới (bấm lưu lại vẫn là cùng lần ghi, không tạo khoản thứ hai); đọc khoản đã ghi theo
  // mã đó, tô nó trong danh sách và báo. Trả true nếu nơi gọi còn phải tải lại danh sách.
  // Codex 0905f78..13d6053 mục 3: sau CONFLICT khóa ô thêm (không sửa được khách, số tiền rồi bấm lưu cùng mã), và báo theo khoản ĐÃ GHI
  // trên máy chủ (khách, số tiền đọc theo mã lần ghi), không theo nội dung ô. Muốn nhập khoản khác thì bấm "Nhập khoản khác" (mã mới:
  // mã cũ đã biết chắc là đã ghi).
  async function odConflict(snap) {
    if (odMine(snap) || !od.form) od.form = Object.assign({}, snap.ctx.form);
    od.locked = { req: snap.body.p_req };
    od.hl = null;
    let got = null;
    try { got = await tbl("receivables", "id, customer_id, goods_amount", { where: q => q.eq("req_id", snap.body.p_req) }); }
    catch (e2) { if (e2 instanceof StaleSession) return false; }
    const row = got && got[0] ? got[0] : null, c = row ? findCustomer(row.customer_id) : null;
    od.hl = row ? row.id : null;
    od.notice = row ? t("od.conflict", { name: c ? c.name : t("common.na"), amount: money(Number(row.goods_amount)) }) : t("od.conflictNotFound");
    await reloadAll({ text: od.notice });
    return true;
  }

  PEND.od = {
    show() { show("opening"); },
    async run(snap, resend) {
      od.busy = true; od.error = ""; od.notice = ""; renderOpening();
      let reload = true;
      try {
        const res = await pendSend(snap, resend);
        if (odMine(snap) || !od.form) od.form = odBlank();
        await reloadAll();
        od.notice = t(res && res.repeat ? "od.addedRepeat" : "od.added", { name: snap.ctx.name, amount: money(snap.ctx.amount) });
      } catch (er) {
        if (er instanceof StaleSession) { reload = false; return; }
        if (pend.od) {
          od.error = resend ? t("pend.stillUnknown") : t("od.unknown", { name: snap.ctx.name, amount: money(snap.ctx.amount) });
          reload = false;
          reloadAll({ status: "unknown", error: er }).then(() => { if (state.screen === "opening") loadOpening(); });
          return;
        }
        if (errCodeOf(er) === "HH86_REQUEST_CONFLICT") reload = await odConflict(snap);
        else {
          od.error = t("od.failed", { reason: reason(er) });
          // Thất bại chắc chắn: lần sau là lần ghi mới. Giữ nội dung đã nhập (ô đã đóng khi rời màn thì lấy lại từ bản chụp).
          if (odMine(snap) || !od.form) od.form = Object.assign({}, snap.ctx.form, { reqId: newReqId() });
        }
      } finally {
        od.busy = false;
        if (state.screen === "opening") renderOpening(); else od.carry = true;
      }
      if (reload) loadOpening();
    },
    async close() {
      pendClear("od"); const form = od.form = odBlank(); od.error = ""; od.notice = "";
      const fresh = await reloadAll({ text: t("write.unknown") });
      renderOpening(); await loadOpening();
      if (!D || od.form !== form || od.busy || pend.od || od.notice) return;   // đã rời phiên, hoặc đã làm việc khác trong lúc tải
      if (fresh && od.rows) od.notice = t("od.checkList"); else od.error = [t("write.unknown"), od.error].filter(Boolean).join(" ");
      if (state.screen === "opening") renderOpening(); else od.carry = true;
    },
  };
  // Sửa hạn trả, nguồn, ghi chú: ghi thẳng vào bảng (máy chủ chỉ cho chủ, có nhật ký). Sửa lại cùng nội dung không sinh tiền,
  // nên chưa rõ thì tải lại cho chủ xem rồi sửa lại nếu cần.
  async function odEditSave(id) {
    const r = (od.rows || []).find(x => x.id === id), e = od.ef;
    if (!r || !e) return;
    od.notice = "";
    // Codex 5f69f6f..0905f78 mục 8: chỉ gửi ô đã đổi. Khoản cũ chưa có bằng chứng vẫn sửa riêng hạn trả hoặc ghi chú được; chỉ khi sửa
    // phần bằng chứng mới bắt chọn nguồn và ghi chú bằng chứng (máy chủ kiểm y như vậy). Nguồn và ghi chú bằng chứng luôn gửi cùng nhau.
    // Codex 0905f78..13d6053 mục 4: "đã đổi" là so với bản chụp LÚC MỞ Ô SỬA (od.e0), không so với danh sách hiện tại (danh sách có thể đã
    // tải lại với ghi chú người khác vừa sửa ở thiết bị khác; so như vậy sẽ gửi ghi chú cũ hoặc null đè lên).
    const txt0 = v => String(v || "").trim(), e0 = od.e0 || { due: r.due_on || "", src: r.evidence_source || "", ev: r.evidence_note || "", note: r.note || "" };
    const evChanged = e.src !== e0.src || txt0(e.ev) !== txt0(e0.ev);
    const bad = !e.due || e.due < r.arisen_on ? "due" : evChanged && !OD_SRC.includes(e.src) ? "src" : evChanged && !txt0(e.ev) ? "ev" : "";
    if (bad) { od.error = t("od.need." + bad); return renderOpening(); }
    const patch = {};
    if (e.due !== e0.due) patch.due_on = e.due;
    if (txt0(e.note) !== txt0(e0.note)) patch.note = txt0(e.note) || null;
    if (evChanged) { patch.evidence_source = e.src; patch.evidence_note = txt0(e.ev); }
    if (!Object.keys(patch).length) { od.edit = null; od.ef = null; od.error = ""; od.notice = t("od.editNone"); return renderOpening(); }
    od.busy = true; od.error = ""; renderOpening();
    let all = null;   // lượt tải lại số liệu chung sau một lần sửa chưa rõ kết quả
    const wait = t("od.editUnknownWait");
    try {
      await mustW(sb.from("receivables").update(patch).eq("id", id).select("id, due_on, evidence_source, evidence_note").single(),
        ["id", "due_on", "evidence_source?", "evidence_note?"]);
      od.edit = null; od.ef = null;
      od.notice = t("od.edited");
      await reloadAll();
    } catch (er) {
      if (er instanceof StaleSession) return;
      od.error = certainFail(er) ? t("od.editFailed", { reason: reason(er) }) : wait;
      if (!certainFail(er)) { od.edit = null; od.ef = null; all = reloadAll({ status: "unknown", error: er }); }
    } finally { od.busy = false; }
    const read = await loadOpening();
    if (!all) return;
    // Chỉ nói "Đã tải lại" khi cả hai lượt đọc đều được (Antigravity 9cd7d82 lỗi 4). Đọc hỏng thì vẫn nói chưa rõ, kèm lý do đọc hỏng nếu có.
    const fresh = await all;
    if (!D || !od.error) return;   // đã bắt đầu việc khác ở màn này: lời báo đó đã được bỏ
    od.error = [t(read && fresh ? "od.editUnknown" : "od.editUnknownStale"), od.error === wait ? "" : od.error].filter(Boolean).join(" ");
    if (state.screen === "opening") keepFocus(renderOpening);
  }
  // Bỏ khoản ghi nhầm: hàm máy chủ, bắt buộc lý do. Gửi lại cùng lý do không bỏ hai lần (máy chủ trả "đã bỏ"), nên chưa rõ thì giữ ô
  // với đúng lý do để bấm lại.
  async function odVoid(id) {
    const r = (od.rows || []).find(x => x.id === id);
    if (!r) return;
    const why = od.voidReason.trim();
    od.notice = "";
    if (!why) { od.error = t("od.need.reason"); return renderOpening(); }
    od.busy = true; od.error = ""; renderOpening();
    // Codex 079417e..aa5488b mục 2: từ lúc gửi tới khi đối chiếu xong, khách này "chờ đối chiếu bỏ khoản" (kể cả khi chủ chuyển màn).
    const cid = r.customer_id, m0 = od.wait.get(cid), had = m0 ? m0.get(id) : null;
    odMark(cid, id, { fly: true, at: Infinity, cancelled: false });
    try {
      await mustW(sb.rpc("hh86_bo_no_dau_ky", { p_id: id, p_reason: why }), ["status", "repeat"]);
      const c = findCustomer(r.customer_id);
      od.voidId = null; od.voidReason = "";
      od.notice = t("od.voidedOk", { name: c ? c.name : t("common.na"), amount: money(Number(r.goods_amount)) });
      odMark(cid, id, { fly: false, at: ++od.tick, cancelled: false });   // đã bỏ: còn chờ số dư dùng chung tải lại
    } catch (er) {
      if (er instanceof StaleSession) return;
      od.error = certainFail(er) ? t("od.voidFailed", { reason: reason(er) }) : t("od.voidUnknown");
      // Codex 5f69f6f..0905f78 mục 1, 0905f78..13d6053 mục 2: chưa rõ thì có thể máy chủ đã bỏ (kể cả bỏ xong SAU khi mất phản hồi):
      // theo dõi khoản này; lượt tải danh sách dưới đây và mỗi lần mở màn có số dư sẽ tải lại số dư dùng chung khi thấy khác.
      if (errCodeOf(er)) odUnmark(cid, id);   // lỗi nghiệp vụ HH86_…: máy chủ đã kiểm và trả lời chắc chắn về khoản này
      else if (String(er && er.code) === "57014") odMark(cid, id, { fly: false, at: ++od.tick, cancelled: true });   // hủy: chờ lượt đọc mới thấy khoản còn
      else if (certainFail(er) && !had) odUnmark(cid, id);   // lỗi chắc chắn, trước đó không có lệnh chưa rõ: không bỏ gì
      else odMark(cid, id, { fly: false, at: ++od.tick, cancelled: false });   // chưa rõ (hoặc lỗi chắc chắn sau một lần chưa rõ)
      if (state.screen !== "opening" && onProfile(cid)) refreshSheet();
    } finally { od.busy = false; }
    await loadOpening();
  }
  function onOpeningClick(e) {
    const b = e.target.closest("button"); if (!b || b.disabled || od.busy) return;
    if (b.hasAttribute("data-od-add")) { if (pend.od || od.locked) return; return odAdd(); }
    if (b.hasAttribute("data-od-fresh")) { if (pend.od) return; od.locked = null; od.form = odBlank(); od.notice = ""; od.error = ""; od.hl = null; return renderOpening(); }
    if (b.dataset.odEdit) {
      // Codex 0905f78..13d6053 mục 4: danh sách đang tải lại thì chưa cho mở ô sửa (đang hiện số cũ).
      if (od.loading) return;
      const r = (od.rows || []).find(x => x.id === b.dataset.odEdit); if (!r) return;
      od.edit = r.id; od.voidId = null; od.error = ""; od.notice = "";
      od.ef = { due: r.due_on || "", src: r.evidence_source || "", ev: r.evidence_note || "", note: r.note || "" };
      od.e0 = Object.assign({}, od.ef);
      return renderOpening();
    }
    if (b.hasAttribute("data-od-ecancel")) { od.edit = null; od.ef = null; od.error = ""; return renderOpening(); }
    if (b.dataset.odEsave) return odEditSave(b.dataset.odEsave);
    if (b.dataset.odVoid) { od.voidId = b.dataset.odVoid; od.voidReason = ""; od.edit = null; od.ef = null; od.error = ""; od.notice = ""; return renderOpening(); }
    if (b.hasAttribute("data-od-vcancel")) { od.voidId = null; od.voidReason = ""; od.error = ""; return renderOpening(); }
    if (b.dataset.odVsave) return odVoid(b.dataset.odVsave);
  }
  function onOpeningInput(e) {
    const id = e.target.id, v = e.target.value;
    const F = { "od-cid": "cid", "od-amount": "amount", "od-arisen": "arisen", "od-due": "due", "od-src": "src", "od-ev": "ev", "od-note": "note" };
    const E = { "od-e-due": "due", "od-e-src": "src", "od-e-ev": "ev", "od-e-note": "note" };
    if (F[id] && od.form && !pend.od && !od.locked) od.form[F[id]] = v;
    if (E[id] && od.ef) od.ef[E[id]] = v;
    if (id === "od-v-reason") od.voidReason = v;
  }

  // ---------- N3 (chủ DUYỆT 22/12/2026, docs/cong-no-ncc.md): Nhà cung cấp ----------
  // Chủ xem và ghi; kế toán chỉ xem; bán hàng, marketing không vào được (máy chủ cũng chặn). Tổng nợ, nợ từng NCC và số dư sau mỗi dòng đều do
  // máy chủ tính (hh86_ncc_xem, hh86_ncc_mo); màn này chỉ cộng tổng nợ của các NCC.
  // Mỗi lần mở một ô ghi là một mã lần ghi (form.op). Gửi qua pendSend: mất phản hồi thì hiện thanh khóa với đúng nội dung đã gửi, gửi lại đúng mã
  // đó; máy chủ báo nghi trùng thì hỏi, "Vẫn ghi" gửi lại CÙNG mã với p_dup_ok. Cả màn chỉ có một lần ghi chờ: chưa xong thì chưa mở ô khác.
  const NCC_NEED = ["op", "repeat", "supplier_id", "con_no"];
  const NCC_KINDS = ["goods", "up", "down", "refund", "opening", "prepaid"];   // các việc của "Ghi thêm"
  const nc = { list: null, rows: null, items: [], rowsOf: null, sel: null, form: null, error: "", loadErr: "", notice: "", busy: false, loading: false, carry: false, seq: 0 };
  const nccOf = id => (nc.list || []).find(s => s.id === id) || null;
  const nccSigned = n => (n > 0 ? "+" : "−") + money(Math.abs(n));
  const nccDebt = n => n < 0 ? t("ncc.ahead", { amount: money(-n) }) : money(n);
  const nccForm = (type, x) => Object.assign({ type, sid: nc.sel, op: newReqId(), amount: "", on: D.today, method: "", note: "", kind: "", name: "", phone: "", reason: "" }, x);
  // Bản chụp đang "chưa rõ" (lần gửi đầu chưa có trả lời thì chưa khóa, chỉ hiện "Đang lưu…").
  const nccPend = () => pend.ncc && pend.ncc.unk ? pend.ncc : null;
  const nccLocked = () => nc.busy || !!pend.ncc;
  function openNcc() {
    if (!canSeeCost()) return show("today");
    if (!nc.carry && !nccLocked()) { nc.sel = null; nc.form = null; nc.error = ""; nc.notice = ""; }
    nc.carry = false;
    renderNcc();
    loadNcc();
  }
  // after: kết quả lần ghi ngay trước lượt tải ("ok", "unknown"): số cũ ẩn ngay, chờ số mới; tải không được thì nói rõ là đã ghi. Không đọc được số
  // mới thì không giữ số cũ trên màn.
  async function loadNcc(after) {
    const my = ++nc.seq, sel = nc.sel;
    if (after) { nc.list = null; nc.rows = null; nc.rowsOf = null; }
    nc.loading = true; nc.loadErr = "";
    if (state.screen === "ncc") keepFocus(renderNcc);
    try {
      const [list, one] = await Promise.all([rpcAll("hh86_ncc_xem"), sel ? must(sb.rpc("hh86_ncc_mo", { p_supplier: sel })) : null]);
      if (my !== nc.seq) return;
      if (one && (one.id !== sel || !Array.isArray(one.rows) || !Number.isSafeInteger(one.con_no))) throw new Incomplete("hh86_ncc_mo");
      nc.goods = {}; nc.list = list; nc.rows = one && one.rows; nc.items = one ? one.items || [] : []; nc.rowsOf = sel;
      // Codex mục 5: số nợ ở đầu màn, nút Trả hết, lời báo trả dư đều lấy từ đúng lần đọc sổ này, không lấy từ danh sách (đọc lúc khác).
      if (one && nccOf(sel)) Object.assign(nccOf(sel), { con_no: one.con_no, cho_gia: one.cho_gia });
      if (sel && !nccOf(sel)) nc.sel = null;
      // Dòng chờ giá đang sửa vừa bị bỏ ở máy khác: đóng ô và nói rõ.
      if (nc.form && nc.form.type === "price" && nc.form.sid === sel && !nccLocked() && !nccItem(nc.form.item)) { nc.form = null; nc.notice = ""; nc.error = t("error.HH86_NCC_ITEM"); }
    } catch (er) {
      if (er instanceof StaleSession || my !== nc.seq) return;
      nc.list = null; nc.rows = null; nc.rowsOf = null;
      nc.loadErr = t(after === "ok" ? "ncc.reloadFailed" : "ncc.loadFailed", { reason: reason(er) });
    }
    nc.loading = false;
    if (state.screen === "ncc") keepFocus(renderNcc);
    if (nc.rows) nccGoods(sel, nc.rows, my);
  }
  // Hàng và số lượng của từng dòng sổ: đọc sau khi sổ đã hiện, điền thẳng vào dòng (không vẽ lại màn, không đụng ô đang gõ). Đọc hỏng thì chỉ thiếu
  // phần này: tiền không phụ thuộc vào đây.
  async function nccGoods(sid, rows, my) {
    if (!rows.some(r => r.lot_id || r.item_id)) return;
    try {
      const [ops, moves, items] = await Promise.all([
        tbl("supplier_moves", "id, op_id", { where: q => q.eq("supplier_id", sid) }),
        tbl("stock_moves", "op_id, kind, sku, lot_id, borrow_lot_id, supplier_id, qty, created_at", { where: q => q.in("kind", ["purchase", "direct_in", "direct_fix", "borrow_buy", "supplier_return"]) }),
        tbl("supplier_items", "id, op_id, root_id, sku, qty, created_at", { where: q => q.eq("supplier_id", sid) })]);
      if (my !== nc.seq || !D) return;
      nc.goods = L.supplierRowGoods(sid, rows, ops, moves, items);
      if (state.screen === "ncc") Object.keys(nc.goods).forEach(id => { const el = document.querySelector(`#ncc-body [data-nc-row="${id}"] [data-nc-goods]`); if (el) { el.textContent = nccGoodsText(nc.goods[id]); el.hidden = false; } });
    } catch (_) { /* thiếu tên hàng thì sổ vẫn đủ số */ }
  }
  const nccGoodsText = g => { const p = (D.raw.products || []).find(x => x.sku === g.sku) || { name: g.sku };   // gồm cả sản phẩm đã ẩn
    return t("ncc.goods", { qty: String(g.qty).replace(".", ","), unit: t("ncc.unit." + (p.base_unit === "piece" ? "piece" : "kg")), name: p.name }); };
  const nccMoney = (id, key) => `<label class="field"><span>${t(key)}</span><input id="${id}" type="number" inputmode="numeric" min="0" step="1000" value="${esc(nc.form.amount)}"></label>`;
  const nccText = (id, key, k, max, ph) => `<label class="field"><span>${t(key)}</span><input id="${id}" type="text" maxlength="${max}" autocomplete="off" value="${esc(nc.form[k])}"${ph ? ` placeholder="${esc(t(ph))}"` : ""}></label>`;
  const nccMethod = () => `<div class="field"><span>${t("ncc.method")}</span><div class="chips method-pick" role="group">${["cash", "transfer"].map(m =>
    `<button type="button" class="chip${nc.form.method === m ? " active" : ""}" data-nc-method="${m}" aria-pressed="${nc.form.method === m}">${t("pay.method." + m)}</button>`).join("")}</div></div>`;
  const nccDate = s => `<label class="field"><span>${t("ncc.date")}</span><input id="nc-on" type="date" min="${esc(s.started_on)}" max="${esc(D.today)}" value="${esc(nc.form.on)}"></label>`;
  // Số gốc (27/12/2026, A7, B2): nợ và giá người dùng ĐÃ THẤY (f.seen, lúc mở ô hoặc lần bấm "Đã xem số mới"). Máy khác vừa đổi thì ghi rõ cũ → mới, khóa Lưu.
  const nccNow = f => f.type === "pay" ? Number(nccOf(f.sid).con_no) : f.type === "price" ? nccItem(f.item).unit_cost : null;
  const nccMoved = f => ["pay", "price"].includes(f.type) && nccNow(f) !== f.seen;
  function nccMovedHtml(f) {
    if (!nccMoved(f)) return "";
    const v = n => n === null ? t("goc.none") : f.type === "pay" ? nccDebt(n) : money(n);
    return `<div data-nc-moved role="alert"><p class="error small">${esc(t(f.type === "pay" ? "ncc.movedDebt" : "ncc.movedPrice", { was: v(f.seen), now: v(nccNow(f)) }))}</p><button type="button" class="secondary" data-nc-seen>${t("adj.movedSeen")}</button></div>`;
  }
  const nccSave = key => `${nccMovedHtml(nc.form)}<div class="stack"><button type="button" class="primary big" data-nc-save${nccLocked() || nc.loading || nccMoved(nc.form) ? " disabled" : ""}>${t(nc.busy ? "ncc.saving" : key)}</button>
    <button type="button" class="link" data-nc-cancel${nc.busy ? " disabled" : ""}>${t("ncc.cancel")}</button></div>`;
  const nccOverText = (s, amount) => Number(amount) > 0 && Number(amount) > Number(s.con_no) ? t(Number(s.con_no) > 0 ? "ncc.over" : "ncc.overNone", { debt: money(Math.max(0, Number(s.con_no))) }) : "";
  // Nợ đầu kỳ còn hiệu lực thì không cho ghi thêm khoản đầu kỳ nữa (máy chủ cũng chặn): bỏ dòng cũ rồi mới nhập lại.
  const nccHasOpening = () => (nc.rows || []).some(r => r.kind === "opening" && !r.for_id && !r.da_bo);
  // Hàng xưởng giao thẳng nhầm sang sản phẩm chưa theo dõi kho (Codex mục 3): chờ chủ điền giá mới tính vào nợ.
  const nccItem = id => nc.items.find(i => i.id === id) || null;
  const nccItemText = i => t("ncc.item", { qty: String(Number(i.qty)).replace(".", ","), unit: t("ncc.unit." + (i.unit === "piece" ? "piece" : "kg")), name: i.name, no: i.order_no });
  function nccFormHtml(s) {
    const f = nc.form;
    if (f.type === "new") return `<section class="block" data-nc-form="new"><div class="block-title">${t("ncc.addTitle")}</div>
        ${nccText("ncc-name", "ncc.name", "name", 200)}${nccText("ncc-phone", "ncc.phone", "phone", 50)}
        <label class="field"><span>${t("ncc.startedOn")}</span><input id="nc-on" type="date" max="${esc(D.today)}" value="${esc(f.on)}"></label>
        ${nccMoney("nc-amount", "ncc.opening")}${nccText("nc-note", "ncc.evidence", "note", 500, "ncc.evidencePh")}
        <p class="muted small">${t("ncc.addHint")}</p>${nccSave("ncc.save")}</section>`;
    if (f.type === "pay") return `<section class="block" data-nc-form="pay"><div class="block-title">${t("ncc.payTitle", { name: esc(s.name) })}</div>
        <p class="small">${t(Number(s.con_no) < 0 ? "ncc.aheadNow" : "ncc.debtNow", { amount: money(Math.abs(Number(s.con_no))) })}${Number(s.cho_gia) ? " · " + t("ncc.waiting", { n: s.cho_gia }) : ""}</p>
        ${nccMoney("nc-amount", "ncc.amount")}
        ${Number(s.con_no) > 0 ? `<button type="button" class="secondary" data-nc-all>${t("ncc.payAll", { amount: money(Number(s.con_no)) })}</button>` : ""}
        <p class="small warn-text" id="nc-over">${esc(nccOverText(s, f.amount))}</p>
        ${nccMethod()}${nccDate(s)}${nccText("nc-note", "ncc.note", "note", 500)}
        <p class="warning small" data-nc-remind>${t("ncc.remind")}</p>${nccSave("ncc.paySave")}</section>`;
    if (f.type === "price") { const i = nccItem(f.item); return !i ? "" : `<section class="block" data-nc-form="price"><div class="block-title">${t("ncc.priceTitle", { what: esc(nccItemText(i)) })}</div>
        <p class="small" data-nc-pricenow>${i.unit_cost === null ? t("ncc.priceNone") : t("ncc.priceNow", { amount: money(Number(i.unit_cost)) })}</p>
        <p class="muted small">${t("ncc.priceHint")}</p>
        ${nccMoney("nc-amount", i.unit === "piece" ? "ncc.pricePiece" : "ncc.priceKg")}
        ${nccText("nc-note", i.unit_cost === null ? "ncc.note" : "ncc.reason", "note", 500)}${nccSave("ncc.save")}</section>`; }
    const has = nccHasOpening(), atStart = f.kind === "opening" || f.kind === "prepaid";
    return `<section class="block" data-nc-form="add"><div class="block-title">${t("ncc.moreTitle", { name: esc(s.name) })}</div>
        <label class="field"><span>${t("ncc.kind")}</span><select id="nc-kind"><option value="">${t("ncc.pickKind")}</option>${NCC_KINDS.filter(k => !has || (k !== "opening" && k !== "prepaid")).map(k =>
          `<option value="${k}"${k === f.kind ? " selected" : ""}>${t("ncc.do." + k)}</option>`).join("")}</select></label>
        ${f.kind ? `<p class="muted small" data-nc-hint>${t("ncc.hint." + f.kind)}</p>` : ""}
        ${nccMoney("nc-amount", "ncc.amount")}${f.kind === "refund" ? nccMethod() : ""}
        ${atStart ? `<p class="small">${t("ncc.startDay", { date: fmtDate(s.started_on) })}</p>` : nccDate(s)}
        ${nccText("nc-note", atStart ? "ncc.evidence" : f.kind === "refund" ? "ncc.note" : "ncc.reason", "note", 500, atStart ? "ncc.evidencePh" : "")}${nccSave("ncc.save")}</section>`;
  }
  function nccRowHtml(r) {
    const n = Number(r.amount), f = nc.form, voiding = f && f.type === "void" && f.move === r.id && !nccPend(), bal = Number(r.so_du), g = (nc.goods || {})[r.id];
    const can = isOwner() && !r.for_id && !r.da_bo;
    return `<li class="nc-row${r.da_bo || r.for_id ? " voided" : ""}" data-nc-row="${r.id}">
        <div class="card-top"><span><b>${esc((r.for_id ? t("ncc.voidPrefix") + " " : "") + t("ncc.k." + r.kind))}</b>${r.method ? " · " + t("pay.method." + r.method) : ""}${r.da_bo ? ` <span class="badge longAgo">${t("ncc.voided")}</span>` : ""}</span>
          <b class="money${n < 0 ? " nc-minus" : ""}" data-nc-amount>${nccSigned(n)}</b></div>
        <div class="card-top small"><span class="muted">${fmtDate(r.moved_on)}</span><span data-nc-after>${t(bal < 0 ? "ncc.afterAhead" : "ncc.after", { amount: money(Math.abs(bal)) })}</span></div>
        ${r.lot_id || r.item_id ? `<div class="small" data-nc-goods${g ? "" : " hidden"}>${g ? esc(nccGoodsText(g)) : ""}</div>` : ""}
        ${r.note ? `<div class="small">${esc(r.note)}</div>` : ""}
        <div class="small muted">${t("ncc.by", { at: tsText(r.created_at), who: esc(mxWho(r.created_by)) })}</div>
        ${voiding ? `<div data-nc-form="void">${nccText("nc-reason", "ncc.voidReason", "reason", 500, "ncc.voidReasonPh")}<p class="muted small">${t("ncc.voidHint")}</p>
            ${nccSave("ncc.voidSave")}</div>`
          : can && r.item_id ? (nccItem(r.item_id) ? `<button type="button" class="link" data-nc-price="${r.item_id}"${nccLocked() || nc.loading ? " disabled" : ""}>${t("ncc.priceFix")}</button>` : "")
          : can && r.lot_id ? `<div class="small muted">${t("ncc.fromStock")}</div>`
          : can ? `<button type="button" class="link" data-nc-void="${r.id}"${nccLocked() || nc.loading ? " disabled" : ""}>${t("ncc.void")}</button>` : ""}</li>`;
  }
  function renderNcc() {
    if (!D) return;   // đã rời phiên
    const pm = nccPend(), s = nc.sel ? nccOf(nc.sel) : null, list = nc.list || [], own = isOwner(), dis = nccLocked() || nc.loading ? " disabled" : "";
    const head = `${nc.notice ? `<p class="notice" role="status" data-nc-notice>${esc(nc.notice)}</p>` : ""}${nc.error ? `<p class="error small" role="alert" data-nc-error>${esc(nc.error)}</p>` : ""}${nc.loadErr ? `<p class="error small" role="alert" data-nc-loaderr>${esc(nc.loadErr)}</p>` : ""}
      ${pm && (nc.list || !nc.loading) ? pendBarHtml(pm.scope && nc.rowsOf !== pm.scope.ncc ? Object.assign({}, pm, { scope: null }) : pm, nc.busy) : ""}`;
    const showForm = nc.form && nc.form.sid === nc.sel && !pm && own;
    let body;
    if (!nc.list) body = nc.loading ? `<p class="muted small">${t("ncc.loading")}</p>` : `<button type="button" class="secondary" data-nc-reload>${t("ncc.reload")}</button>`;
    else if (nc.sel) {
      const rows = nc.rowsOf === nc.sel && nc.rows ? nc.rows.slice().reverse() : null;   // mới nhất lên đầu, số dư máy chủ tính theo ngày rồi thứ tự ghi
      // Đã điền giá mà nợ vẫn 0 đồng (xưởng không tính tiền) thì sổ không có dòng nào: vẫn hiện ở đây để còn sửa giá được (Codex 7334225 mục 5).
      const wait = rows ? nc.items.filter(i => i.unit_cost === null) : [], free = rows ? nc.items.filter(i => i.unit_cost !== null && !rows.some(r => r.item_id === i.id)) : [];
      body = s ? `<button type="button" class="link" data-nc-back>${t("ncc.back")}</button>
        <section class="block"><div class="card-top"><b class="card-name">${esc(s.name)}</b><b class="money nc-big" data-nc-debt>${nccDebt(Number(s.con_no))}</b></div>
          ${s.phone ? `<div class="small">${esc(s.phone)}</div>` : ""}
          <div class="small muted">${t("ncc.since", { date: fmtDate(s.started_on) })}${s.is_active ? "" : " · " + t("ncc.hidden")}</div>
          ${Number(s.cho_gia) ? `<p class="small warn-text" data-nc-wait>${t("ncc.waitingLong", { n: s.cho_gia })}</p>` : ""}
          ${own && !(showForm && nc.form.type !== "void") ? `<div class="nc-actions"><button type="button" class="primary" data-nc-open="pay"${dis}>${t("ncc.pay")}</button><button type="button" class="secondary" data-nc-open="add"${dis}>${t("ncc.more")}</button></div>` : ""}</section>
        ${showForm && nc.form.type !== "void" ? nccFormHtml(s) : ""}
        ${wait.length ? `<section class="block" data-nc-items><div class="block-title">${t("ncc.waitTitle")}</div><p class="muted small">${t("ncc.waitHint")}</p>
          <ul class="nc-rows">${wait.map(i => `<li class="nc-row" data-nc-item="${i.id}"><div>${esc(nccItemText(i))}</div>${own ? `<button type="button" class="link" data-nc-price="${i.id}"${dis}>${t("ncc.price")}</button>` : ""}</li>`).join("")}</ul></section>` : ""}
        ${free.length ? `<section class="block" data-nc-free><div class="block-title">${t("ncc.freeTitle")}</div><p class="muted small">${t("ncc.freeHint")}</p>
          <ul class="nc-rows">${free.map(i => `<li class="nc-row" data-nc-item="${i.id}"><div>${esc(t("ncc.freeItem", { what: nccItemText(i), amount: money(Number(i.unit_cost)) }))}</div>${own ? `<button type="button" class="link" data-nc-price="${i.id}"${dis}>${t("ncc.priceFix")}</button>` : ""}</li>`).join("")}</ul></section>` : ""}
        <section class="block"><div class="block-title">${t("ncc.ledger")}</div>
          ${!rows ? `<p class="muted small">${t("ncc.loading")}</p>` : rows.length ? `<ul class="nc-rows" data-nc-rows>${rows.map(nccRowHtml).join("")}</ul>` : `<p class="muted small" data-nc-empty>${t("ncc.ledgerEmpty")}</p>`}</section>` : "";
    } else {
      const owe = list.reduce((x, y) => x + Math.max(0, Number(y.con_no)), 0), ahead = list.reduce((x, y) => x + Math.max(0, -Number(y.con_no)), 0), wait = list.reduce((x, y) => x + Number(y.cho_gia), 0);
      body = `<section class="block"><div class="card-top"><span>${t("ncc.total")}</span><b class="money nc-big" data-nc-total>${money(owe)}</b></div>
          ${ahead ? `<div class="small" data-nc-ahead>${t("ncc.totalAhead", { amount: money(ahead) })}</div>` : ""}
          ${wait ? `<div class="small warn-text" data-nc-wait>${t("ncc.waitingLong", { n: wait })}</div>` : ""}</section>
        ${showForm && nc.form.type === "new" ? nccFormHtml(null) : own ? `<button type="button" class="secondary nc-new" data-nc-open="new"${dis}>${t("ncc.addOpen")}</button>` : `<p class="muted small" data-nc-viewonly>${t("ncc.viewOnly")}</p>`}
        ${list.length ? `<ul class="cards" data-nc-list>${list.map(x => `<li class="card"><button type="button" class="nc-item" data-nc-sel="${esc(x.id)}"><span class="card-top"><span class="card-name">${esc(x.name)}</span>
            <b class="money">${nccDebt(Number(x.con_no))}</b></span>${Number(x.cho_gia) ? `<span class="small warn-text">${t("ncc.waiting", { n: x.cho_gia })}</span>` : ""}${x.is_active ? "" : `<span class="small muted">${t("ncc.hidden")}</span>`}</button></li>`).join("")}</ul>`
          : `<p class="muted small" data-nc-empty>${t("ncc.empty")}</p>`}`;
    }
    $("ncc-body").innerHTML = head + body;
    moneyIn("ncc-body");
    // Đang lưu: khóa cả màn, gồm các nút chuyển nhà cung cấp. Trước đây bấm chuyển được, lưu hỏng thì mất nội dung đã nhập (27/12/2026, B4).
    if (nc.busy) $("ncc-body").querySelectorAll("input, select, button").forEach(el => { el.disabled = true; });
  }
  // Kiểm ô trước khi gửi (máy chủ kiểm lại y như vậy). Trả tên lời báo của ô sai đầu tiên, hoặc "".
  function nccBad(f, s) {
    const n = Number(f.amount), good = /^\d+$/.test(String(f.amount).trim()) && Number.isSafeInteger(n) && n < 1e12, note = f.note.trim();
    if (f.type === "void") return f.reason.trim() ? "" : "reason";
    if (f.type === "new") return !f.name.trim() ? "name" : !f.on || f.on > D.today ? "date" : f.amount !== "" && !good ? "amount0" : n > 0 && !note ? "evidence" : "";
    if (f.type === "price") return !good || n >= 1e9 ? "price" : nccItem(f.item).unit_cost !== null && !note ? "reason" : "";
    if (f.type === "add" && !f.kind) return "kind";
    if (!good || n <= 0) return "amount";
    const atStart = f.kind === "opening" || f.kind === "prepaid", cash = f.type === "pay" || f.kind === "refund";
    if (cash && !f.method) return "method";
    if (!atStart && (!f.on || f.on > D.today || f.on < s.started_on)) return "date";
    if (atStart && !note) return "evidence";
    if (!cash && !note) return "reason";
    return "";
  }
  function nccSubmit() {
    const f = nc.form, s = nc.sel ? nccOf(nc.sel) : null;
    if (!f || nccLocked() || nc.loading || f.sid !== nc.sel || (f.type !== "new" && !s) || (f.type === "price" && !nccItem(f.item))) return;
    nc.notice = ""; nc.error = "";
    if (nccMoved(f)) { renderNcc(); const el = document.querySelector("[data-nc-moved]"); if (el) el.scrollIntoView({ block: "center" }); return; }
    if ($("nc-amount") && moneyStop($("nc-amount"))) return;
    const bad = nccBad(f, s);
    if (bad) { nc.error = t("ncc.need." + bad); renderNcc(); $("ncc-body").scrollIntoView({ block: "start" }); return; }
    const note = f.note.trim() || null, n = Number(f.amount || 0), name = f.type === "new" ? f.name.trim() : s.name;
    let fn, body, what, dup = null, view;
    if (f.type === "new") {
      fn = "hh86_ncc_them"; body = { p_op: f.op, p_name: name, p_phone: f.phone.trim() || null, p_started_on: f.on, p_opening: n, p_note: note };
      what = t("ncc.done.new"); view = [["pend.v.amount", money(n)], ["pend.v.date", fmtDate(f.on)]];
    } else if (f.type === "void") {
      const r = (nc.rows || []).find(x => x.id === f.move); if (!r) return;
      fn = "hh86_ncc_bo"; body = { p_op: f.op, p_move: r.id, p_reason: f.reason.trim() };
      what = t("ncc.done.void", { what: t("ncc.k." + r.kind), amount: money(Math.abs(Number(r.amount))) }); view = [["pend.v.date", fmtDate(r.moved_on)], ["pend.v.reason", body.p_reason]];
    } else if (f.type === "price") {
      const i = nccItem(f.item);
      fn = "hh86_ncc_gia"; body = { p_op: f.op, p_item: i.id, p_cost: n, p_note: note, p_seen: { gia: f.seen } }; what = t("ncc.done.price", { what: nccItemText(i), amount: money(n) }); view = [];
    } else if (f.kind === "opening" || f.kind === "prepaid") {
      fn = "hh86_ncc_dau_ky"; body = { p_op: f.op, p_supplier: s.id, p_amount: f.kind === "opening" ? n : -n, p_note: note };
      what = t("ncc.done." + f.kind, { amount: money(n) }); view = [];
    } else {
      const kind = f.type === "pay" ? "payment" : f.kind === "up" || f.kind === "down" ? "adjust" : f.kind, cash = kind === "payment" || kind === "refund";
      fn = "hh86_ncc_ghi"; body = { p_op: f.op, p_supplier: s.id, p_kind: kind, p_amount: f.kind === "down" ? -n : n, p_on: f.on, p_method: cash ? f.method : null, p_note: note, p_dup_ok: false };
      what = t("ncc.done." + (f.type === "pay" ? "pay" : f.kind), { amount: money(n) }); view = [["pend.v.date", fmtDate(f.on)]].concat(cash ? [["pend.v.method", t("pay.method." + f.method)]] : []);
      if (kind === "payment") body.p_seen = f.seen;   // máy chủ so với sổ: nợ đã đổi thì không ghi, app hiện số mới (Codex mục 5)
      dup = { ok: "p_dup_ok", kind: "ncc_" + kind, amount: n, who: "ncc.who", name };
    }
    return PEND.ncc.run({ key: "ncc", dlg: "ncc", kind: "rpc", fn, body, need: NCC_NEED, dup, ctx: { name, what, sid: s ? s.id : null }, scope: s ? { ncc: s.id } : null,
      view: [["ncc.who", name], ["pend.v.kind", what]].concat(view, note && f.type !== "void" ? [["pend.v.note", note]] : []) }, false);
  }
  PEND.ncc = {
    async run(snap, resend) {
      nc.busy = true; nc.error = ""; nc.notice = "";
      const w = Object.assign(sent("ncc:" + snap.body.p_op, "", snap.body.p_op), { ncc: true }), mine = () => !!nc.form && nc.form.op === snap.body.p_op;
      const ctx = snap.ctx, x = { name: ctx.name, what: ctx.what };
      let status = "ok", msg = "", soft = true;   // soft: báo bằng ô xanh (đã ghi, hoặc người dùng tự chọn không ghi)
      renderNcc();
      try {
        const res = await pendSend(snap, resend, () => state.screen === "ncc");
        msg = t(res.repeat ? "ncc.savedRepeat" : "ncc.saved", x);
        if (mine()) { nc.form = null; if (!ctx.sid && !nc.sel) nc.sel = res.supplier_id; }
      } catch (er) {
        if (er instanceof StaleSession) return;
        const code = errCodeOf(er);
        if (pend.ncc) { status = "unknown"; soft = false; msg = resend ? t("pend.stillUnknown") : t("ncc.unknown", x); }
        else {
          status = "failed"; soft = !!(er && er.hh86DupNo);
          msg = er && er.hh86DupNo ? er.message : t(code === "HH86_NGHI_TRUNG" ? "ncc.dupClosed" : code === "HH86_REQUEST_CONFLICT" ? "ncc.conflict" : "ncc.failed", Object.assign({ reason: reason(er) }, x));
          // Thất bại chắc chắn: giữ nội dung đã nhập, lần bấm sau là lần ghi mới. Chọn "Không ghi" hoặc mã đã ghi rồi thì đóng ô.
          if (mine()) { if ((er && er.hh86DupNo) || code === "HH86_REQUEST_CONFLICT") nc.form = null; else nc.form = Object.assign(nc.form, { op: newReqId() }); }
        }
      } finally { nc.busy = false; }
      const here = state.screen === "ncc", news = ended(w, status);
      if (soft) nc.notice = msg; else nc.error = msg;
      if (!here) { nc.carry = true; if (news) tellLate(null, msg, ctx.name, w); }
      await loadNcc(status === "failed" ? "" : status);
      if (status === "failed" && state.screen === "ncc") toMoved("#ncc-body [data-nc-moved]");
    },
    async close() {
      pendClear("ncc"); nc.form = null; nc.error = ""; nc.notice = "";
      await loadNcc();
      if (nc.list && !nccLocked() && !nc.notice) nc.notice = t("ncc.checkList");
      if (state.screen === "ncc") renderNcc();
    },
  };
  function onNccClick(e) {
    const b = e.target.closest("button"); if (!b || b.disabled || nc.busy) return;
    const go = sel => { nc.sel = sel; if (!nccLocked()) { nc.form = null; nc.notice = ""; nc.error = ""; } loadNcc(); window.scrollTo(0, 0); };
    if (b.dataset.ncSel) return go(b.dataset.ncSel);
    if (b.hasAttribute("data-nc-back")) return go(null);
    if (b.hasAttribute("data-nc-reload")) return loadNcc();
    if (nccLocked()) return;
    if (b.hasAttribute("data-nc-save")) return nccSubmit();
    const f = nc.form;
    if (b.hasAttribute("data-nc-seen") && f) f.seen = nccNow(f);
    else if (b.dataset.ncMethod && f) f.method = b.dataset.ncMethod;
    else if (b.hasAttribute("data-nc-all") && f) { f.amount = String(nccOf(nc.sel).con_no); moneyHold(f, "nc-amount", ""); }
    else {
      nc.error = ""; nc.notice = "";
      if (b.hasAttribute("data-nc-cancel")) nc.form = null;
      else if (b.dataset.ncOpen) nc.form = nccForm(b.dataset.ncOpen);
      else if (b.dataset.ncPrice) nc.form = nccForm("price", { item: Number(b.dataset.ncPrice) });
      else if (b.dataset.ncVoid) nc.form = nccForm("void", { move: Number(b.dataset.ncVoid) });
      if (nc.form) nc.form.seen = nccNow(nc.form);
    }
    keepFocus(renderNcc);
    if (b.dataset.ncOpen || b.dataset.ncPrice) { const el = $("ncc-body").querySelector("[data-nc-form] input, [data-nc-form] select"); if (el) el.focus(); }
  }
  function onNccInput(e) {
    const f = nc.form, k = { "ncc-name": "name", "ncc-phone": "phone", "nc-on": "on", "nc-amount": "amount", "nc-note": "note", "nc-reason": "reason", "nc-kind": "kind" }[e.target.id];
    if (!f || !k || nc.busy) return;
    f[k] = e.target.value;
    if (k === "kind" && e.type === "change") { f.method = ""; keepFocus(renderNcc); }
    if (k === "amount" && $("nc-over")) $("nc-over").textContent = nccOverText(nccOf(nc.sel), f.amount);
  }

  // ---------- Bước 3 (chủ DUYỆT 22/12/2026, docs/kho-thanh-pham.md): Kho. Cả màn nằm ở js/kho.js; ở đây chỉ nối. ----------
  const canStock = () => !!me && ["owner", "accountant", "sales"].includes(me.role);
  const kho = window.HH86Kho && window.HH86Kho({ $, t, esc, money, fmtDate, tsText, who: mxWho, unit: unitText, product: productOf, ready: () => !!D, today: () => D.today, screen: () => state.screen, show,
    owner: isOwner, canCost: canSeeCost, canStock, must, rpcAll, rpc: (fn, x) => sb.rpc(fn, x), incomplete: n => new Incomplete(n), StaleSession, reason, errCodeOf, keepFocus, moneyField, moneyStop, newId: newReqId, clockText,
    pend: () => pend.kho, pendClear: () => pendClear("kho"), pendSend, sent, ended, tellLate, toMoved, stockRead });
  if (kho) PEND.kho = { run: kho.run, close: kho.close };

  const hs = { from: null, to: null, table: "", actor: "", rows: null, loading: false, error: "", open: null };
  const has = key => M[key] !== undefined;
  // Chăm khách nối với Claude: tệp riêng js/cham_khach.js. Thiếu tệp hoặc lẫn bản thì start() dừng app, không chạy tới đây.
  const care = window.HH86ChamKhach && window.HH86ChamKhach.tao({ $, t, has, esc, must, mustW, reason, unsure, failText, fmtDate, vnParts, keepFocus, refreshSheet, reloadAll, tellLate, sent, ended, unsent, readIn, softReload, writeStatusOf, once: stOnce, lock: () => { if (st.busy) stLock(); },
    Stale: StaleSession, money, unitText, qty: v => nf.format(v), openDraft, openOrder, sb: () => sb, me: () => me, D: () => D });
  const histTable = n => has("hist.table." + n) ? t("hist.table." + n) : n;
  function openHistory() {
    if (!canSeeCost()) return show("report");
    if (!hs.from) { hs.to = D.today; hs.from = L.addDays(D.today, -6); }
    loadHistory();
  }
  async function loadHistory() {
    hs.loading = true; hs.error = ""; hs.open = null; renderHistory();
    try {
      const args = Object.assign(L.auditRange(hs.from, hs.to), { p_limit: HIST_LIMIT });
      if (hs.table) args.p_table = hs.table;
      if (hs.actor) args.p_actor = hs.actor;
      hs.rows = await must(sb.rpc("hh86_nhat_ky", args));
    } catch (er) { if (er instanceof StaleSession) return; hs.rows = null; hs.error = t("hist.failed", { reason: reason(er) }); }
    hs.loading = false;
    if (state.screen === "history") renderHistory();
  }
  function histValue(v, key) {
    // Ô người (…_by, người phụ trách): hiện tên thay cho mã.
    if (key && (/_by$/.test(key) || key === "owner_id") && typeof v === "string" && D.names && D.names[v]) return D.names[v];
    if (v === null || v === undefined || v === "") return t("hist.empty");
    if (v === true) return t("hist.yes");
    if (v === false) return t("hist.no");
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return s.length > 120 ? s.slice(0, 117) + "…" : s;
  }
  // Một câu dễ hiểu cho một dòng nhật ký: việc gì, đơn nào, khách nào.
  function histText(row) {
    const n = row.new_data || row.old_data || {}, o = row.old_data || {};
    // Đơn đã có trong dữ liệu đang mở; không có thì tìm trong các dòng nhật ký đơn hàng vừa tải.
    const logOrder = id => { const r = (hs.rows || []).find(x => x.table_name === "orders" && x.row_key === id); const d = r && (r.new_data || r.old_data);
      return d ? { no: d.order_no, customerId: d.customer_id } : null; };
    const ord = n.order_no ? { no: n.order_no } : n.order_id ? ((findOrder(n.order_id) || {}).o || logOrder(n.order_id)) : null;
    const cid = row.table_name === "customers" ? n.id : n.customer_id || (ord && ord.customerId);
    const c = cid ? findCustomer(cid) : null;
    let main;
    if (row.table_name === "orders" && row.action === "insert") main = t("hist.orderNew", { no: n.order_no });
    else if (row.table_name === "orders" && row.action === "update" && o.status && o.status !== n.status)
      main = t("hist.orderStatus", { no: n.order_no, from: t("hist.status." + o.status), to: t("hist.status." + n.status) });
    else main = t("hist.action." + row.action) + " " + histTable(row.table_name) + (ord && ord.no ? " · " + t("hist.ofOrder", { no: ord.no }) : "");
    return main + (c ? " · " + c.name : row.table_name === "customers" && n.name ? " · " + n.name : "");
  }
  function renderHistory() {
    const rows = hs.rows || [], people = Object.entries(D.names || {}).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    let lastDay = "";
    const items = rows.map(row => {
      const p = vnParts(row.at), head = p.date !== lastDay ? `<li class="hist-day" data-hist-day="${p.date}"><b>${fmtDate(p.date)}</b></li>` : "";
      lastDay = p.date;
      const open = hs.open === String(row.id);
      const ch = open ? L.auditChanges(row) : [];
      const detail = open ? `<ul class="hist-detail" data-hist-detail>${ch.length ? ch.map(x => `<li class="small"><b>${esc(has("hist.field." + x.key) ? t("hist.field." + x.key) : x.key)}</b>: ${row.action === "update"
          ? `${esc(histValue(x.old, x.key))} → ${esc(histValue(x.new, x.key))}` : esc(histValue(x.new, x.key))}</li>`).join("") : `<li class="small muted">${t("hist.noChange")}</li>`}</ul>` : "";
      return head + `<li class="hist-row" data-hist-row="${esc(String(row.id))}"><button type="button" class="link hist-line" data-hist-open="${esc(String(row.id))}" aria-expanded="${open}">
          <span class="small muted">${p.hm}</span> · <b>${esc(row.actor ? whoName(row.actor) : t("hist.system"))}</b> · ${esc(histText(row))}</button>${detail}</li>`;
    }).join("");
    $("history-body").innerHTML = `
      <div class="hist-filters">
        <label class="field"><span>${t("hist.from")}</span><input type="date" id="hist-from" value="${esc(hs.from)}" max="${esc(D.today)}"></label>
        <label class="field"><span>${t("hist.to")}</span><input type="date" id="hist-to" value="${esc(hs.to)}" max="${esc(D.today)}"></label>
        <label class="field"><span>${t("hist.who")}</span><select id="hist-actor"><option value="">${t("hist.whoAll")}</option>${people.map(([id, name]) =>
          `<option value="${esc(id)}"${hs.actor === id ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></label>
        <label class="field"><span>${t("hist.kind")}</span><select id="hist-table"><option value="">${t("hist.kindAll")}</option>${HIST_TABLES.map(x =>
          `<option value="${x}"${hs.table === x ? " selected" : ""}>${esc(histTable(x))}</option>`).join("")}</select></label>
      </div>
      <p class="muted small">${t(isOwner() ? "hist.hintOwner" : "hist.hintAccountant")}</p>
      ${hs.error ? `<p class="error small" role="alert">${esc(hs.error)}</p>` : ""}
      ${hs.loading ? `<p class="muted small">${t("hist.loading")}</p>` : !hs.rows ? "" : rows.length
        ? `<p class="small" data-hist-count>${t("hist.count", { n: rows.length })}</p>${rows.length >= HIST_LIMIT ? `<p class="warning small" data-hist-limit>${t("hist.limit", { n: HIST_LIMIT })}</p>` : ""}<ul class="hist-log">${items}</ul>`
        : `<p class="muted small" data-hist-empty>${t("hist.none")}</p>`}`;
  }
  function onHistoryClick(e) {
    const b = e.target.closest("[data-hist-open]"); if (!b) return;
    hs.open = hs.open === b.dataset.histOpen ? null : b.dataset.histOpen; renderHistory();
  }
  function onHistoryChange(e) {
    const id = e.target.id, v = e.target.value;
    if (id === "hist-from" || id === "hist-to") {
      if (!v) return;
      if (id === "hist-from") hs.from = v; else hs.to = v;
      if (hs.from > hs.to) { if (id === "hist-from") hs.to = hs.from; else hs.from = hs.to; }
    } else if (id === "hist-actor") hs.actor = v;
    else if (id === "hist-table") hs.table = v;
    else return;
    loadHistory();
  }
  // Lối tắt "Tìm đơn" ở tab Nhập đơn: mở Danh sách đơn trong Báo cáo, nút lọc "Tất cả", con trỏ ở ô tìm.
  function openOrderSearch() {
    rep.ofilter = "all"; rep.openDay = null;
    if (rep.period === "range" && repRangeError()) { rep.period = "month"; rep.anchor = D.today; }   // khoảng tự chọn đang dở: chưa có ô tìm
    show("report");
    const inp = $("rep-dfilter");
    if (inp) { inp.scrollIntoView({ block: "center" }); inp.focus(); inp.select(); }
  }
  function bindReportBody() {
    if (!$("report-body").dataset.cadjBound) {
      $("report-body").dataset.cadjBound = "1";
      $("report-body").addEventListener("input", e => {
        if (e.target.id !== "rep-dfilter") return;
        rep.dfilter = e.target.value; rep.lastList = repList(); $("rep-orders-list").innerHTML = repOrdersHtml(rep.lastList);
        const sc = repScopeText(); $("rep-scope").textContent = sc; $("rep-scope").hidden = !sc;
      });
      $("report-body").addEventListener("click", e => {
        const d = e.target.closest("[data-rday]");
        if (d) { rep.openDay = rep.openDay === d.dataset.rday ? null : d.dataset.rday; $("rep-orders-list").innerHTML = repOrdersHtml(rep.lastList); return; }
        const cro = e.target.closest("[data-crorder]");
        if (cro) { const f = findOrder(cro.dataset.crorder); if (f) { if (f.o.status === "delivered") openSlip(f.c, f.o, null, { from: "report" }); else openCustomer(f.c.id); } return; }
        const rf = e.target.closest("[data-rrefund]");
        if (rf) { openRefund(rf.dataset.rrefund); return; }
        if (e.target.closest("[data-ploss]")) { rep.ofilter = "loss"; rep.dfilter = ""; rep.openDay = null; renderReport(); const el = $("rep-orders"); if (el && el.scrollIntoView) el.scrollIntoView(); return; }
        const of2 = e.target.closest("[data-ofilter]");
        if (of2) { rep.ofilter = of2.dataset.ofilter; rep.openDay = null; renderReport(); return; }
        const ro = e.target.closest("[data-rorder]");
        // Đơn đã giao: mở phiếu giao như trước. Đơn chờ giao, đã hủy: mở hồ sơ khách (lịch sử đơn).
        if (ro) { const f = findOrder(ro.dataset.rorder); if (f) { if (f.o.status === "delivered") openSlip(f.c, f.o, null, { from: "report" }); else openCustomer(f.c.id); } return; }
        const b = e.target.closest("[data-cadj-toggle]"); if (!b) return;
        rep.openAdj = rep.openAdj === b.dataset.cadjToggle ? null : b.dataset.cadjToggle; renderReport();
      });
    }
  }

  // ---------- Bố cục máy tính (22/12/2026) ----------
  // Hồ sơ khách ở máy tính là cột bên phải, danh sách bên trái vẫn dùng được. Mọi chỗ mở / đóng hồ sơ đều đổi thuộc tính hidden
  // của #sheet, nên theo dõi đúng thuộc tính đó để đặt lớp has-sheet cho trang.
  // Trong bảng khách, tô hàng của khách đang mở.
  function markSheet() {
    if (!$("customer-list")) return;   // đã rời phiên: nội dung trang đã xóa
    const on = !$("sheet").hidden;
    document.body.classList.toggle("has-sheet", on);
    if (isWide()) $("customer-list").querySelectorAll("[data-id]").forEach(li => li.classList.toggle("sel", on && li.dataset.id === sheetState.customerId));
  }
  // Xếp khối của một màn vào các hộp cột (máy tính), hoặc trả về đúng thứ tự gốc trong index.html (điện thoại).
  // Chỉ chuyển chỗ phần tử có sẵn, không vẽ lại: nội dung đang gõ và trình xử lý bấm giữ nguyên.
  const layoutHome = new Map();
  function arrange(screenId, wide, plan) {
    const el = $(screenId);
    if (!layoutHome.has(screenId)) layoutHome.set(screenId, [...el.children]);
    const home = layoutHome.get(screenId), arranged = !!el.querySelector(":scope > .w-col");
    if (wide === arranged) return;
    if (!wide) { home.forEach(x => el.append(x)); el.querySelectorAll(":scope > .w-col").forEach(x => x.remove()); return; }
    const box = (cls, kids) => { const d = document.createElement("div"); d.className = "w-col " + cls; d.append(...kids); return d; };
    el.append(...plan(home, box));
  }
  function applyLayout() {
    const wide = isWide();
    $("sheet").setAttribute("aria-modal", wide ? "false" : "true");
    // Hôm nay: việc cần gọi bên trái; chờ duyệt, đối chiếu, chi phí tháng, đơn cần giao, cài đặt bên phải.
    arrange("screen-today", wide, (home, box) => {
      const side = ["today-approve", "today-care", "today-recon", "today-monthly", "today-deliver", "today-settings"].map($);
      const main = home.filter(x => !side.includes(x));
      return [box("td-main", [box("td-head", main.slice(0, 2)), ...main.slice(2)]), box("td-side", side)];
    });
    // Khách hàng: ô tìm, nút nhóm và số khách nằm trên một thanh.
    arrange("screen-customers", wide, (home, box) => [home[0], box("cu-tools", home.slice(1, 4)), ...home.slice(4)]);
    // Nhập đơn: soạn đơn bên trái; đã giao / đã trả, tổng tiền, lời báo lỗi và nút Lưu bên phải.
    arrange("screen-order", wide, (home, box) => {
      const [title, phieu, customer, products, lines, delivery, discount, expense, surcharge, ...side] = home;
      return [title, box("or-main", [phieu, customer, products, lines, box("or-extra", [delivery, discount, surcharge]), expense]), box("or-side", side)];
    });
  }
  // Kéo cửa sổ qua mốc 1200px: xếp lại khối, vẽ lại các danh sách có dạng riêng cho máy tính.
  function onWideChange() {
    if (!$("screen-today")) return;   // đã rời phiên: nội dung trang đã xóa
    keepFocus(() => {
      applyLayout();
      if (!D || $("app-shell").hidden) return;
      renderCustomers();
      if (state.screen === "today") renderToday();
      if (state.screen === "report") renderReport();
    }, true);
  }

  // ---------- sự kiện ----------
  function bind() {
    ["shipping-cost", "order-discount", "exp-amount", "paid-amount", "pay-amount", "duse-amount", "refund-amount"].forEach(id => moneyField($(id))); decField($("surcharge-rate"));   // trước mọi chỗ nghe khác
    applyLayout();
    new MutationObserver(markSheet).observe($("sheet"), { attributes: true, attributeFilter: ["hidden"] });
    if (wideMq && wideMq.addEventListener) wideMq.addEventListener("change", onWideChange);
    $("login-form").addEventListener("submit", submitLogin);
    $("order-find").addEventListener("click", openOrderSearch);
    $("order-phieu").addEventListener("click", openPhieu);
    $("phieu-fill").addEventListener("click", () => fillPhieu());
    $("phieu-yes").addEventListener("click", () => fillPhieu(true));
    $("phieu-no").addEventListener("click", () => { phieuAsk(false); $("phieu").hidden = true; });
    $("phieu-text").addEventListener("input", () => { phieuAsk(false); $("phieu-error").hidden = true; });
    $("phieu").addEventListener("click", e => { if (e.target === $("phieu") || e.target.closest("[data-ph-close]")) $("phieu").hidden = true; });
    $("phieu-result").addEventListener("click", e => {
      const b = e.target.closest("[data-ph]"); if (!b) return;
      if (b.dataset.ph === "pick") return openPicker();
      state.order.phieu.seen = state.order.phieu.now; renderTotals();
    });
    $("phieu-left").addEventListener("click", () => { window.scrollTo(0, 0); $("phieu-result").focus({ preventScroll: true }); });
    $("logout").addEventListener("click", logout);
    document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => show(b.dataset.screen)));
    $("search").addEventListener("input", e => { state.search = e.target.value; settleColors(); renderCustomers(); });
    $("group-filters").addEventListener("click", e => {
      const b = e.target.closest("[data-group]"); if (!b) return;
      state.group = b.dataset.group; settleColors(); renderFilters(); renderCustomers();
    });
    $("customer-tabs").addEventListener("click", e => {
      const b = e.target.closest("[data-ctab]"); if (!b) return;
      clearPlace(custState); custState.tab = b.dataset.ctab; settleColors(); renderCustomers();
      $("customer-tabs").querySelector(`[data-ctab="${custState.tab}"]`).focus({ preventScroll: true });
    });
    $("lead-colors").addEventListener("click", e => {
      const b = e.target.closest("[data-cf]"); if (!b) return;
      const k = b.dataset.cf; custState.color = custState.color === k ? "" : k; settleColors(); renderCustomers();
      $("lead-colors").querySelector(`[data-cf="${k}"]`).focus({ preventScroll: true });
    });
    $("customer-list").addEventListener("click", e => {
      const li = e.target.closest("[data-id]"); if (!li || e.target.closest("a")) return;   // bấm số điện thoại: chỉ gọi, không mở hồ sơ
      const id = li.dataset.id;
      const mau = e.target.closest("[data-color]"); if (mau) { tickColor(id, mau.dataset.color, "customers"); return; }
      if (e.target.closest(".lead-colors")) return;   // bấm trượt giữa hai nút màu: không mở hồ sơ
      if (e.target.closest("[data-lresp]")) return openRespond(id, "care");
      if (e.target.closest("[data-lsched]")) return openSchedule(id, "care");
      // Đang nhập dở đơn khác thì mở hồ sơ, không để một lần bấm trong danh sách làm mất đơn đó.
      if (e.target.closest("[data-lorder]") && !orderDirty(state.order)) { $("sheet").hidden = true; newOrder(id); show("order"); return; }
      openCustomer(id);
    });
    // --late-cut: phần thanh báo đang đẩy cột phải của Nhập đơn xuống (chỉ khi ở gần đầu trang), để cột ngắn lại và nút Lưu vẫn trong màn hình.
    const lateCut = () => document.documentElement.style.setProperty("--late-cut", Math.max(0, $("late").offsetHeight - window.scrollY) + "px");
    // lateMade: số px phải cuộn trả khi thanh mất. Thanh hiện lúc đang cuộn giữa màn: phần app đã tự cuộn bù. Người dùng tự cuộn trong lúc có thanh:
    // chỗ đang xem đã tính cả thanh (lateH), nên trả trọn chiều cao thanh để nội dung đứng yên (Codex 8083164..a073733 lỗi 6); về gần đầu trang thì hết.
    let lateMade = 0, lateH = 0;
    window.addEventListener("scroll", () => { lateMade = window.scrollY >= lateH ? lateH : Math.min(lateMade, window.scrollY); lateCut(); }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(() => {
      // Màn chính lùi theo chiều cao thanh (styles.css). Đang cuộn giữa màn thì cuộn bù đúng phần vừa lùi, để nút dưới tay không nhảy chỗ.
      // Mới cuộn chưa quá chiều cao thanh thì KHÔNG bù: bù sẽ đưa các nút đầu trang vào dưới thanh (Codex 3f8d9da..e80de0e lỗi 6).
      // Thanh nhỏ lại hoặc mất: chỉ cuộn trả đúng phần đã bù, chưa bù thì để nguyên chỗ đang cuộn (Codex e80de0e..8083164 lỗi 3).
      const main = document.querySelector("main");   // rời phiên thì wipe() đã bỏ màn chính: chỉ đặt lại chiều cao
      const y = window.scrollY, top = () => main ? main.getBoundingClientRect().top : 0, t0 = top();
      document.documentElement.style.setProperty("--late-h", $("late").offsetHeight + "px");
      const h = $("late").offsetHeight, d = top() - t0, back = Math.min(-d, lateMade, window.scrollY);
      if (d > 0 && y >= h) { const from = window.scrollY; window.scrollBy(0, d); lateMade += window.scrollY - from; }
      else if (d < 0 && back > 0) { window.scrollBy(0, -back); lateMade -= back; }
      if (!h) lateMade = 0;
      lateH = h;
      lateCut();
    }).observe($("late"));
    $("late").addEventListener("click", e => { const b = e.target.closest("[data-late]"); if (b) { lateList.splice(+b.dataset.late, 1); renderLate(); } });
    $("sheet").addEventListener("click", e => {
      if (e.target === $("sheet") || e.target.closest("[data-close]")) $("sheet").hidden = true;
      const b = e.target.closest("[data-order]");
      if (b) { $("sheet").hidden = true; newOrder(b.dataset.order); show("order"); return; }
      const c = findCustomer(sheetState.customerId);
      if (!c) return;
      if (e.target.closest("[data-tlmore]")) { sheetState.tlShown = (sheetState.tlShown || TL_STEP) + TL_STEP; renderSheet(); return; }
      const chk = e.target.closest("[data-od-check]");
      if (chk) { if (!chk.disabled) odCheckWait(chk.dataset.odCheck, false); return; }
      const mau = e.target.closest("[data-color]"); if (mau) { tickColor(c.id, mau.dataset.color, "sheet"); return; }
      if (e.target.closest("[data-talkmore]")) { sheetState.talkShown = (sheetState.talkShown || TALK_STEP) + TALK_STEP; renderSheet(); return; }
      if (e.target.closest("[data-talk]")) { openRespond(c.id, "", true); return; }
      if (care.sheetClick(e, c)) return;
      if (e.target.closest("[data-cinfo]")) { openInfo(c.id); return; }
      const pay = e.target.closest("[data-pay]");
      if (pay) { openPay(pay.dataset.pay, "pay"); return; }
      const depo = e.target.closest("[data-deposit]");
      if (depo) { openPay(depo.dataset.deposit, "deposit"); return; }
      const du = e.target.closest("[data-duse]");
      if (du) { openDuse(du.dataset.duse); return; }
      const rfb = e.target.closest("[data-refund]");
      if (rfb) { openRefund(rfb.dataset.refund); return; }
      if (e.target.closest("[data-bok]")) { saveBalanceCheck(c.id, "ok", "", c.debt); return; }
      if (e.target.closest("[data-bseen]")) { const x = balDraft.get(c.id); if (x) x.no = c.debt; refreshSheet(); return; }
      if (e.target.closest("[data-bbad]")) { dropCheck(c.id); balDraft.set(c.id, { bad: true, note: "", busy: false, error: "", no: c.debt }); renderSheet(); const n = document.querySelector("#sheet-body .bcheck-note"); if (n) n.focus(); return; }
      if (e.target.closest("[data-bcancel]")) { dropCheck(c.id); renderSheet(); return; }
      if (e.target.closest("[data-bsave]")) {
        const x = balDraft.get(c.id); if (!x) return;
        if (x.no !== c.debt) return refreshSheet();
        if (!x.note.trim()) { x.error = t("bcheck.needNote"); refreshSheet(); return; }
        saveBalanceCheck(c.id, "mismatch", x.note, x.no);
        return;
      }
      const dv = e.target.closest("[data-deliver]");
      if (dv) {
        if (sheetBusy()) return;
        const o = c.orders.find(x => x.id === dv.dataset.deliver);
        if (sheetState.confirmDeliver !== o.id) { sheetState.confirmDeliver = o.id; sheetState.giaoGoc = gocOf(o, GIAO_GOC); setNotice(""); renderSheet(); return; }
        markDelivered(c, o);
        return;
      }
      if (e.target.closest("[data-gt-reread]")) return void stockRead();
      const odr = e.target.closest("[data-odirect]");
      if (odr) { const o = c.orders.find(x => x.id === odr.dataset.odirect); if (o && !sheetBusy()) openOform("direct", c, o); return; }
      const osh = e.target.closest("[data-oship]"), osv = e.target.closest("[data-oshipvoid]");
      if (osh) { const o = c.orders.find(x => x.id === osh.dataset.oship); if (o) openOform("ship", c, o); return; }
      if (osv) { const o = c.orders.find(x => (x.shippings || []).some(s => s.id === osv.dataset.oshipvoid)); if (o) openOform("shipvoid", c, o, osv.dataset.oshipvoid); return; }
      const org = e.target.closest("[data-org]"), orv2 = e.target.closest("[data-orgvoid]");
      if (org) { const o = c.orders.find(x => x.id === org.dataset.org); if (o) openOform("rg", c, o); return; }
      if (orv2) { const o = c.orders.find(x => (x.returned || []).some(g => g.id === orv2.dataset.orgvoid)); if (o) openOform("rgvoid", c, o, orv2.dataset.orgvoid); return; }
      const opf = e.target.closest("[data-oprofit]");
      if (opf) { sheetState.profitOpen = sheetState.profitOpen === opf.dataset.oprofit ? null : opf.dataset.oprofit; renderSheet(); if (sheetState.profitOpen) lotLoad(sheetState.profitOpen); return; }
      if (e.target.closest("[data-lot-reread]")) return void lotLoad(lotc.oid);
      const ocost = e.target.closest("[data-ocost]");
      if (ocost) { const o = c.orders.find(x => x.id === ocost.dataset.ocost); if (o) openOform("cost", c, o); return; }
      const osc = e.target.closest("[data-oshipcost]");
      if (osc) { const o = c.orders.find(x => x.id === osc.dataset.oshipcost); if (o) openOform("shipcost", c, o); return; }
      const orv = e.target.closest("[data-orev]"), ord = e.target.closest("[data-oredate]");
      if (orv || ord) { const o = c.orders.find(x => x.id === (orv ? orv.dataset.orev : ord.dataset.oredate)); if (o) openOform(orv ? "reverse" : "redate", c, o); return; }
      const oe = e.target.closest("[data-oedit]"), oc = e.target.closest("[data-ocancel]"), oa = e.target.closest("[data-oadj]");
      if (oe || oc || oa) {
        const o = c.orders.find(x => x.id === (oe || oc || oa).dataset[oe ? "oedit" : oc ? "ocancel" : "oadj"]);
        if (o) openOform(oe ? "edit" : oc ? "cancel" : "adj", c, o);
        return;
      }
      const sl = e.target.closest("[data-slip]");
      if (sl && !e.target.closest("[data-cost-view]")) openSlip(c, c.orders.find(x => x.id === sl.dataset.slip));
    });
    $("sheet").addEventListener("input", e => {
      const x = e.target.classList.contains("bcheck-note") && balDraft.get(sheetState.customerId);
      if (x) x.note = e.target.value;
    });
    const pickGroup = g => { todayState.group = todayState.group === g && g !== "all" ? "all" : g; clearPlace(todayState); todayState.shown = todayLimit(); renderToday(); };
    $("today-groups").addEventListener("click", e => { const b = e.target.closest("[data-tg]"); if (b) pickGroup(b.dataset.tg); });
    $("today-kpis").addEventListener("click", e => {
      const g = e.target.closest("[data-tg]"); if (g) { pickGroup(g.dataset.tg); return; }
      const k = e.target.closest("[data-kpi]"); if (k) openDetail(k.dataset.kpi);
    });
    $("today-more").addEventListener("click", () => { todayState.shown += todayLimit(); renderToday(); });
    $("today-less").addEventListener("click", () => { todayState.shown = todayLimit(); renderToday(); });
    $("today-deliver").addEventListener("click", e => {
      const li = e.target.closest("[data-dorder]"); if (!li) return;
      if (e.target.closest("[data-ddeliver]")) { deliverFromToday(li.dataset.dcust, li.dataset.dorder); return; }
      if (e.target.closest("[data-dprofile]")) openCustomer(li.dataset.dcust);
    });
    $("tdetail").addEventListener("click", e => {
      if (e.target === $("tdetail") || e.target.closest("[data-tclose]")) { $("tdetail").hidden = true; return; }
      const c = e.target.closest("[data-tcust]"); if (c) { $("tdetail").hidden = true; openCustomer(c.dataset.tcust); }
    });
    const onTask = e => {
      const li = e.target.closest("[data-task]"); if (!li) return;
      const id = li.dataset.task, g = li.dataset.g;
      if (e.target.closest("[data-callnum]")) return;
      if (e.target.closest("[data-remind]")) { remindNow(id, g); return; }
      if (e.target.closest("[data-schedule]")) { openSchedule(id, g); return; }
      if (e.target.closest("[data-respond]")) { openRespond(id, g); return; }
      if (e.target.closest("[data-profile]")) { openCustomer(id); return; }
      if (e.target.closest("[data-toggle]")) {
        if (li.closest("#today-hidden")) { openCustomer(id); return; }
        todayState.open = todayState.open === id ? null : id; renderToday();
      }
    };
    $("today-list").addEventListener("click", onTask);
    $("today-hidden").addEventListener("click", onTask);
    $("today-approve").addEventListener("click", e => {
      const pf = e.target.closest("[data-aprofit]");
      if (pf) { const x = (approveState.items || [])[+pf.dataset.aprofit]; if (x && !approveState.busy) { clearApproveNotes(); openOform("cost", x.c, x.o, "approve"); } return; }
      const y = e.target.closest("[data-approve]"), n = e.target.closest("[data-reject]");
      if (y) decide(+y.dataset.approve, true); else if (n) decide(+n.dataset.reject, false);
    });
    $("oform-body").addEventListener("submit", submitOform);
    $("oform").addEventListener("click", e => {
      if (pendOf(of.pendKey)) return;   // ô đang khóa (lần ghi chưa rõ): chỉ hai nút của thanh khóa
      if (e.target === $("oform") || e.target.closest("[data-oclose]")) { if (!of.busy) closeOform(); return; }
      if (of.busy) return;
      const pick = (sel, fn) => { const b = e.target.closest(sel); if (b) { readOformInputs(); fn(b); of.error = ""; renderOform(); return true; } return false; };
      if (pick("[data-oremove]", b => { of.lines[+b.dataset.oremove].removed = true; })) return;
      if (pick("[data-ounremove]", b => { of.lines[+b.dataset.ounremove].removed = false; })) return;
      if (pick("[data-oadd]", () => {
        if (!of.addSku) return;
        const c = findCustomer(of.customerId), pr = L.priceFor(D, c, of.addSku);
        of.lines.push({ id: null, sku: of.addSku, qty: 1, price: pr.price, source: pr.source, removed: false });
        of.addSku = "";
      })) return;
      if (e.target.closest("[data-gt-load]")) { directLoad(); return void renderOform(); }
      if (e.target.closest("[data-lot-reread]")) return void lotLoad(lotc.oid);
      if (pick("[data-gt-back]", () => { of.step = "fill"; })) return;
      if (e.target.closest("[data-fix-reload]")) { readOformInputs(); return void (of.wait || fixReload()); }
      if (pick("[data-goc-seen]", gocSeen)) return;
      if (pick("[data-fix-retry]", () => { of.xuong = null; })) return;
      if (pick("[data-okind]", b => {
        of.kind = b.dataset.okind;
        if (of.kind === "entry_fix" && !of.fixKey) { const o = oformOrder(); if (o) fixSelect(o, ""); }
      })) return;
      if (pick("[data-orkind]", b => { if (!b.disabled) of.kind = b.dataset.orkind; })) return;
      if (pick("[data-ockind]", b => { of.cancelKind = b.dataset.ockind; })) return;
      if (pick("[data-oshipm]", b => { of.shipMethod = b.dataset.oshipm; })) return;
      if (pick("[data-orgcond]", b => { of.cond = b.dataset.orgcond; })) return;
      if (pick("[data-orgpayer]", b => { of.payer = b.dataset.orgpayer; of.payerTouched = true; })) return;
      pick("[data-odir]", b => { of.dir = b.dataset.odir; });
    });
    // Gõ số: chỉ cập nhật số tiền xem trước (không vẽ lại cả tấm, để cú bấm Lưu ngay sau đó không bị mất).
    $("oform").addEventListener("input", e => {
      if (of.busy || !e.target.matches("input, textarea")) return;
      readOformInputs(); if (e.target.dataset.fixq && !decBad(e.target)) of.fixVal[e.target.dataset.fixq] = qty3(e.target.value);   // gõ lại đúng số cũ cũng là đã gõ
      const o = oformOrder(); if (!o) return;
      if (of.mode === "edit") {
        document.querySelectorAll("[data-lamt]").forEach(el => { const l = of.lines[+el.dataset.lamt]; el.textContent = money(L.lineAmount(l.qty, l.price)); });
        $("oedit-goods").textContent = money(of.lines.filter(l => !l.removed).reduce((x, l) => x + L.lineAmount(l.qty, l.price), 0) - (of.discount || 0));
      }
      if (of.mode === "rg" && $("rg-pv")) $("rg-pv").textContent = rgPreview(o);
      if (of.mode === "adj" && $("oadj-pv")) { const pv = adjPreview(o, o.lines.find(l => l.id === of.lineId)); $("oadj-pv").textContent = pv === null ? t("common.na") : money(pv);
        if ($("oadj-one")) $("oadj-one").hidden = !adjOnePriceBad(o, o.lines.find(l => l.id === of.lineId)); }
      if (of.mode === "cost") {
        const over = costOverrides(o);
        document.querySelectorAll("#oform-body [data-ccost]").forEach(el => {
          const l = o.lines.find(x => x.id === el.dataset.ccost), m = el.closest(".cost-row").querySelector("[data-margin]");
          if (l && m) m.outerHTML = marginHtml(l.price, over[l.id] !== undefined ? over[l.id] : (l.cost ? l.cost.cost : null), l.unit);
        });
        const box = document.querySelector("#oform-body [data-profit]");
        if (box) box.outerHTML = profitHtml(L.orderProfit(D, o, over, pendingExpense()));
      }
    });
    $("oform").addEventListener("change", e => {
      if (of.busy || !e.target.matches("select, [data-gt-on]")) return;
      readOformInputs();
      if (e.target.id === "oadj-tosku" && of.toSku && of.toPrice === "") of.toPrice = String(L.priceFor(D, findCustomer(of.customerId), of.toSku).price || "");
      if (e.target.id === "oadj-fixline") { const o = oformOrder(); if (o) fixSelect(o, of.fixKey); }
      if (e.target.id === "of-rgsrc") { const o = oformOrder(); if (o) rgPickSource(o, e.target.value); }
      if (e.target.id === "of-rgline") of.lineId = e.target.value;
      if (e.target.id === "oadj-fixsku" && of.fixSku) {
        moneyHold(of.tok, "oadj-fixprice", "");
        const r = oformOrder() && fixRowOf(oformOrder());
        if (!r || r.sku !== of.fixSku) of.fixPrice = String(L.priceFor(D, findCustomer(of.customerId), of.fixSku).price || "");
        else of.fixPrice = String(r.price);
      }
      renderOform();
    });
    $("today-hidden-line").addEventListener("click", () => { todayState.showHidden = !todayState.showHidden; renderToday(); });
    $("open-settings").addEventListener("click", () => show("settings"));
    document.addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g) show(g.dataset.go); });
    document.addEventListener("click", e => { if (e.target.closest("[data-reload-page]")) location.reload(); });
    document.addEventListener("click", e => { if (e.target.closest("[data-od-recheck]")) { $("data-error").hidden = true; odCheckWait(null, true); } });
    document.addEventListener("click", e => { const g = e.target.closest("[data-mx-open]"); if (g) { mx.month = g.dataset.mxOpen; show("monthly"); } });
    $("rc-back").addEventListener("click", () => show("report"));
    $("settings-back").addEventListener("click", () => show("report"));
    $("monthly-back").addEventListener("click", () => show("report"));
    $("history-back").addEventListener("click", () => show("report"));
    $("opening-back").addEventListener("click", () => show("report"));
    $("ncc-back").addEventListener("click", () => show("report"));
    $("ncc-body").addEventListener("click", onNccClick);
    $("ncc-body").addEventListener("input", onNccInput);
    $("ncc-body").addEventListener("change", onNccInput);
    $("kho-body").addEventListener("click", kho.click);
    $("kho-body").addEventListener("input", kho.input);
    $("kho-body").addEventListener("change", kho.input);
    $("opening-body").addEventListener("click", onOpeningClick);
    $("opening-body").addEventListener("input", onOpeningInput);
    $("opening-body").addEventListener("change", onOpeningInput);
    $("history-body").addEventListener("click", onHistoryClick);
    $("history-body").addEventListener("change", onHistoryChange);
    $("monthly-body").addEventListener("click", onMonthlyClick);
    $("monthly-body").addEventListener("input", e => {
      if (e.target.id === "mx-cat") mx.form.cat = e.target.value;
      if (e.target.id === "mx-amount") mx.form.amount = e.target.value;
      if (e.target.id === "mx-note") mx.form.note = e.target.value;
      if (e.target.id === "mx-reason") mx.reason = e.target.value;
    });
    $("monthly-body").addEventListener("change", e => { if (e.target.id === "mx-cat") { mx.form.cat = e.target.value; renderMonthly(); } });
    $("rc-prev").addEventListener("click", () => { rc.anchor = L.shiftAnchor("week", rc.anchor, -1); openRecon(); });
    $("rc-next").addEventListener("click", () => { rc.anchor = L.shiftAnchor("week", rc.anchor, 1); openRecon(); });
    $("rc-cash-body").addEventListener("submit", e => { if (e.target.id === "rc-form") submitRecon(e); });
    $("rc-cash-body").addEventListener("input", e => { if (e.target.id === "rc-transfer" || e.target.id === "rc-cash") $("rc-diff").textContent = diffText(reconDiff()); });
    $("rc-balance-body").addEventListener("click", e => { const r = e.target.closest("[data-rcust]"); if (r) openCustomer(r.dataset.rcust); });
    $("settings-body").addEventListener("click", e => {
      const b = e.target.closest("[data-sset]"); if (b) { stOnce(() => saveSettings(b.dataset.sset)); return; }
      const tg = e.target.closest("[data-stoggle]"); if (tg) { stOnce(() => toggleProduct(tg.dataset.stoggle)); return; }
      const ec = e.target.closest("[data-ectoggle]"); if (ec) stOnce(() => toggleCategory(ec.dataset.ectoggle));
    });
    $("csched-form").addEventListener("submit", submitSchedule);
    $("csched-cancel").addEventListener("click", () => { $("csched").hidden = true; });
    $("cresp-said").addEventListener("input", saidCount);
    $("cinfo-form").addEventListener("submit", submitInfo);
    $("cinfo-cancel").addEventListener("click", () => { $("cinfo").hidden = true; });
    $("cinfo-other").addEventListener("input", infoHint); $("cinfo-ten").addEventListener("input", infoName);
    $("cresp-form").addEventListener("submit", submitRespond);
    $("cresp-kinds").addEventListener("click", e => { const b = e.target.closest("[data-kind]"); if (b) { $("cresp-group").value = b.dataset.kind; fillRespCodes(); renderKinds(); } });
    care.wire();
    $("cresp-cancel").addEventListener("click", () => { $("cresp").hidden = true; });
    $("cresp-group").addEventListener("change", fillRespCodes);
    $("cresp-channels").addEventListener("click", e => { const b = e.target.closest("[data-ch]"); if (!b) return; respState.channel = b.dataset.ch; renderRespChips(); });
    $("cresp-outcomes").addEventListener("click", e => { const b = e.target.closest("[data-oc]"); if (!b) return; respState.outcome = respState.outcome === b.dataset.oc ? null : b.dataset.oc; renderRespChips(); });
    $("pay-form").addEventListener("submit", submitPay);
    $("pay-cancel").addEventListener("click", () => { $("pay").hidden = true; });
    $("slip").addEventListener("click", e => {
      const m = e.target.closest("[data-slip-mode]");
      if (m && slipState) return void openSlip(slipState.c, slipState.o, m.dataset.slipMode, { from: slipState.from, server: slipState.server });
      if (e.target.closest("[data-slip-retry]") && slipRetry) { const r = slipRetry; slipRetry = null; openSlip(r.c, r.o, r.mode, r.opts); return; }
      if (e.target.closest("[data-slip-save]") && slipState) { saveSlipImage(); return; }
      if (e.target.closest("[data-slip-adj]") && slipState) {
        const { c, o } = slipState; $("slip").hidden = true;
        openOform("adj", c, o); of.from = "report"; return;
      }
      if (e.target === $("slip") || e.target.closest("[data-close-slip]")) $("slip").hidden = true;
    });
    $("report-periods").addEventListener("click", e => { const b = e.target.closest("[data-period]"); if (!b) return;
      // Lần đầu bấm "Chọn ngày": điền sẵn khoảng đang xem. Đã chọn khoảng rồi thì giữ khoảng đó khi quay lại.
      if (b.dataset.period === "range" && rep.period !== "range" && !rep.cf && !rep.ct) [rep.cf, rep.ct] = repRange();
      rep.period = b.dataset.period; rep.anchor = D.today; renderReport(); });
    // Ô lịch chưa đủ ngày/tháng/năm thì .value là "": coi như chưa chọn.
    [["report-from", "cf"], ["report-to", "ct"]].forEach(([id, k]) => $(id).addEventListener("input", e => { rep[k] = e.target.value || null; rep.openDay = null; renderReport(); }));
    $("report-prev").addEventListener("click", () => { rep.anchor = L.shiftAnchor(rep.period, rep.anchor, -1); renderReport(); });
    $("report-next").addEventListener("click", () => { rep.anchor = L.shiftAnchor(rep.period, rep.anchor, 1); renderReport(); });
    $("delivered-now").addEventListener("change", e => {
      const o = state.order; o.delivered = e.target.checked;
      if (o.delivered) o.deliveryDate = D.today; else { o.paidNow = false; o.deliveryDate = L.addDays(D.today, 1); }
      renderOrder();
    });
    // Nút chọn hình thức thu (Tiền mặt / Chuyển khoản).
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-pm]"); if (!b) return;
      const box = b.closest(".method-pick"); setMethod(box.id, b.dataset.pm);
      if (box.id === "paid-method") { state.order.paidMethod = b.dataset.pm; $("save-error").hidden = true; }
      if (box.id === "pay-method") $("pay-error").hidden = true;
    });
    $("order-discount").addEventListener("input", e => { if (moneyBad(e.target)) return; state.order.discount = e.target.value === "" ? 0 : Number(e.target.value); renderTotals(); });
    $("paid-now").addEventListener("change", e => { if (e.target.checked) markOrderStart(); moneyHold(state.order, "paid-amount", ""); state.order.paidNow = e.target.checked; state.order.paidAmount = null; state.order.paidBlank = false; renderOrder(); paidTurned(); });
    $("paid-amount").addEventListener("input", e => {
      if (moneyBad(e.target)) return;   // chữ không ra số: KHÔNG hiểu thành trả đủ; saveOrder chặn
      state.order.paidBlank = e.target.value === "";
      state.order.paidAmount = e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value) || 0));
    });
    $("pay-target").addEventListener("change", payHint);
    $("duse-form").addEventListener("submit", submitDuse);
    $("duse-cancel").addEventListener("click", () => { $("duse").hidden = true; });
    $("refund-form").addEventListener("submit", submitRefund);
    $("refund-cancel").addEventListener("click", () => { $("refund").hidden = true; });
    $("refund-from").addEventListener("change", () => { refundFrom(); checkMoved(); });
    $("refund-amount").addEventListener("input", refundHint);
    $("duse-from").addEventListener("change", duseFrom);
    $("pay-amount").addEventListener("input", () => {
      const c = findCustomer($("pay").dataset.id), amount = Math.round(Number($("pay-amount").value) || 0);
      const extra = c && $("pay").dataset.mode !== "deposit" ? amount - c.debt : 0;
      $("pay-extra").hidden = extra <= 0;
      if (extra > 0) $("pay-extra").textContent = t("pay.extraHint", { amount: money(extra) });
    });
    $("order-customer").addEventListener("click", e => { if (e.target.closest("#pick-customer")) openPicker(); });
    $("picker-close").addEventListener("click", () => { $("picker").hidden = true; });
    $("picker").addEventListener("click", e => {
      if (e.target === $("picker")) $("picker").hidden = true;
      const li = e.target.closest("[data-pick]");
      if (li && $("nc-save").disabled && li.closest("#nc-warning")) return;   // đang thêm khách mới: khóa như các ô khác, muốn chọn khách cũ thì bấm Hủy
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
      markOrderStart();
      const o = state.order, c = findCustomer(o.customerId);
      const line = o.lines.find(l => l.sku === b.dataset.sku);
      if (line) return setQty(line, line.qty + 1);
      o.lines.push(Object.assign({ sku: b.dataset.sku, qty: 1 }, L.priceFor(D, c, b.dataset.sku),
        isOwner() ? Object.assign(L.costFor(D, c, b.dataset.sku), { costTouched: false }) : {}));
      renderOrder();
    });
    $("order-lines").addEventListener("click", e => {
      const o = state.order;
      const st = e.target.closest("[data-step]");
      if (st) { const l = o.lines[+st.dataset.step]; const s = stepOf(l.sku); setQty(l, Math.max(0, Math.round((l.qty + Number(st.dataset.d)) / s) * s)); }
      const ct = e.target.closest("[data-ctoggle]");
      if (ct) { const l = o.lines[+ct.dataset.ctoggle]; if (costOpen.has(l)) costOpen.delete(l); else costOpen.add(l); renderOrder();
        const b = document.querySelector(`#order-lines [data-ctoggle="${ct.dataset.ctoggle}"]`); if (b) b.focus({ preventScroll: true }); }
      const rm = e.target.closest("[data-remove]");
      if (rm) { o.lines.splice(+rm.dataset.remove, 1); renderOrder(); }
    });
    $("order-lines").addEventListener("input", e => {
      if (e.target.dataset.qty !== undefined) return readQty(e.target);
      if (lineOf.has(e.target) && readLineMoney(e.target)) showLineMoney(e.target);
    });
    $("order-lines").addEventListener("change", e => {
      const o = state.order;
      if (e.target.dataset.qty !== undefined) {
        // Rời ô mới viết số đã làm tròn vào ô. Chữ không đọc được thì để nguyên cho người dùng sửa; số đã đúng thì giữ cách viết của họ.
        const x = e.target; readQty(x); const y = qtyOf(x), q = o.lines[+x.dataset.qty].qty;
        if (!y.bad) { const c = qtySee(x).trim(), v = /^\d(.*\d)?$/.test(c) && Number(y.v) === q ? c : qtyShow(q); x.value = v; x.defaultValue = v; }
      }
      // Không vẽ lại dòng ở đây (28/12/2026): change báo đúng lúc người dùng chạm sang ô hoặc nút khác, vẽ lại thì chỗ vừa chạm mất, phải chạm lần hai.
      if (lineOf.has(e.target) && readLineMoney(e.target)) showLineMoney(e.target);
      if (e.target.dataset.cnote !== undefined) {
        const l = o.lines[+e.target.dataset.cnote]; l.costNote = e.target.value;
        l.noteTouched = l.costNote.trim() !== (L.costFor(D, findCustomer(o.customerId), l.sku).costNote || "").trim();
      }
    });
    // Rời ô tiền đã gõ: đọc lại một lần nữa (iPhone không có change). Rời ô mà không sửa gì: số liệu nền có thể đã đổi trong lúc con trỏ ở đó, nên
    // điền lại theo đơn.
    $("order-lines").addEventListener("focusout", e => {
      const x = e.target, tien = lineOf.has(x), l = tien ? lineOf.get(x) : x.dataset.cnote !== undefined && state.order && state.order.lines[+x.dataset.cnote];
      if (!l || !state.order || !state.order.lines.includes(l) || !x.isConnected || (tien && moneyBad(x))) return;
      if (tien && x.value !== x.defaultValue && readLineMoney(x)) showLineMoney(x);
      if (tien) priceWas = {};
      const v = String((!tien ? l.costNote : x.dataset.price !== undefined ? l.price : l.cost) ?? "");
      if (x.value !== v || (tien && x.defaultValue !== v)) { x.defaultValue = v; x.value = v; }
    });
    $("delivery-date").addEventListener("change", e => { state.order.deliveryDate = e.target.value; renderTotals(); });
    $("delivery-place").addEventListener("input", e => { state.order.deliveryPlace = e.target.value; if (state.order.phieu) delete state.order.phieu.place; });
    $("shipping-payer").addEventListener("change", e => {
      state.order.shippingPayer = e.target.value;
      if (e.target.value !== "shop") { state.order.shippingCost = null; moneyHold(state.order, "shipping-cost", ""); $("shipping-cost").value = ""; }
      $("shipping-cost-row").hidden = e.target.value !== "shop";
    });
    $("shipping-cost").addEventListener("input", e => {
      if (moneyBad(e.target)) return;
      state.order.shippingCost = e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value) || 0));
      if (isOwner()) renderTotals();
    });
    $("surcharge-rate").addEventListener("input", e => {
      if (decBad(e.target)) return;   // chữ không ra số: đơn giữ tỉ lệ gần nhất đọc được; saveOrder chặn
      if (state.order.phieu) delete state.order.phieu.bp;   // chủ sửa tay: thôi theo phiếu
      state.order.rateOverrideBp = e.target.value === "" ? null : L.percentToBp(e.target.value);
      renderTotals();
    });
    ["pointerdown", "keydown", "click"].forEach(k => document.addEventListener(k, () => { askTouch = expAsking() || performance.now() < askBack; }, true));
    // Số "Trả ngay" tự điền mà người dùng đã thấy (C05): chốt lại mỗi khi họ vào một ô khác hoặc bấm chỗ khác, TRỪ nút Lưu đơn và mọi thao tác lúc đang hỏi chi phí
    // (C09: con trỏ vào nút đó xảy ra trước cú bấm, chốt ở đây là nuốt mất lời báo; Safari đưa con trỏ vào cả khung hỏi). Bấm vào ô chữ đang gõ
    // thì không tính; nghe ở document nên chạy sau các chỗ xử lý ở trên.
    ["focusin", "click"].forEach(k => document.addEventListener(k, e => {
      const x = e.target; if (x.closest && (x.closest("#save-order") || x.closest("#exp-ask")) || askTouch || expAsking()) return;
      if (k === "click" && x.matches && x.matches("input:not([type=checkbox]):not([type=radio]), textarea")) return;
      // Vừa báo số đã đổi mà chưa hết giờ chờ thì chưa ai kịp đọc: số đổi thêm lúc này chưa tính là đã thấy, lần Lưu sau báo tiếp (C12).
      if (!askWait()) seePaid();
    }));
    ["pointerdown", "keydown"].forEach(k => document.addEventListener(k, pressDown, true));
    ["pointerup", "pointercancel", "keyup"].forEach(k => document.addEventListener(k, pressUp, true));
    addEventListener("blur", e => { if (e.target === window) pressLost(() => true); });   // rời cửa sổ thì có thể không thấy lúc thả
    document.addEventListener("contextmenu", () => pressLost(x => !!x.kind), true);
    $("save-order").addEventListener("click", savePress);
    $("save-error").addEventListener("click", async e => {
      const b = e.target.closest("[data-view-draft]"); if (!b) return;
      const box = b.parentElement.querySelector("[data-draft-view]"), id = b.dataset.viewDraft;
      b.disabled = true;
      let html;
      try {
        const [os, ls] = await Promise.all([must(sb.from("orders").select("order_no, status, delivery_on").eq("id", id)),
          must(sb.from("order_lines").select("sku, qty_ordered, unit_price, line_amount, removed_at").eq("order_id", id))]);
        const od = os && os[0];
        html = !od ? `<p class="small">${esc(t("order.draftNone"))}</p>`
          : `<p class="small"><b>${esc(t("order.draftHead", { no: od.order_no, status: t("hist.status." + od.status) }))}</b></p>
            <ul class="small">${(ls || []).filter(l => !l.removed_at).map(l => `<li>${esc(t("order.draftLine", { name: productOf(l.sku).name, qty: nf.format(Number(l.qty_ordered)),
              unit: unitText(productOf(l.sku).unit), price: money(Number(l.unit_price)), amount: money(Number(l.line_amount)) }))}</li>`).join("") || `<li>${esc(t("order.draftNoLines"))}</li>`}</ul>`;
      } catch (er) { if (er instanceof StaleSession) return; html = `<p class="small">${esc(t("order.draftLoadFailed", { reason: reason(er) }))}</p>`; }
      b.disabled = false;
      if (box) { box.innerHTML = html; box.hidden = false; }
    });
    $("exp-add").addEventListener("click", () => {
      expAskHide();
      const x = typedExpenseRead();
      if (x) addTypedExpense(x);
      else if (x === null && expZero()) { $("exp-amount").value = ""; $("exp-note").value = ""; }
      else if (x === null) { $("exp-error").textContent = t("exp.invalid"); $("exp-error").hidden = false; }
    });
    // Gõ tới đâu lãi đổi tới đó; sửa khoản đang gõ thì lời nhắc cũ (nêu số cũ) đóng lại, bấm Lưu sẽ hỏi lại.
    ["exp-kind", "exp-amount", "exp-note"].forEach(k => $(k).addEventListener(k === "exp-kind" ? "change" : "input", () => {
      $("exp-error").hidden = true; expAskHide(); if (k === "exp-amount") renderTotals();
    }));
    $("exp-ask-yes").addEventListener("click", expAskYes);
    $("exp-ask-no").addEventListener("click", () => { askBack = performance.now() + ASK_MS; expAskHide(); $("exp-amount").focus(); });
    $("expense-list").addEventListener("click", e => {
      const b = e.target.closest("[data-exprm]"); if (!b) return;
      state.order.expenses.splice(+b.dataset.exprm, 1); renderOrderExpenses(); renderTotals();
    });
    document.addEventListener("keydown", savedTab, true);
    new MutationObserver(() => savedBehind(!$("saved").hidden)).observe($("saved"), { attributes: true, attributeFilter: ["hidden"] });   // đóng bằng đường nào thì phía sau cũng mở lại
    $("saved").addEventListener("click", e => {
      const sv = e.target.closest("[data-slip-saved]");
      if (sv) { const f = findOrder(sv.dataset.slipSaved); if (f) openSlip(f.c, f.o); return; }
      if (e.target.closest("[data-again]") || e.target.closest("[data-tocustomers]")) {
        const back = !!e.target.closest("[data-tocustomers]");
        $("saved").hidden = true;
        newOrder(null);
        show(back ? "customers" : "order");
      }
    });
  }

  async function init() {
    M = window.HH86_MESSAGES || {};
    const cfg = window.HH86_CONFIG;
    if (!window.HH86_MESSAGES || !L || !kho || !window.supabase) {
      $("boot").hidden = true;
      $("load-error").textContent = M["app.loadError"] || "⚠";
      $("load-error").hidden = false;
      return;
    }
    // Codex 5ebca6e mục 2: trang chính, app.js, logic.js, vi.js phải cùng một bản đóng gói. Lẫn bản thì không chạy (không tính gì),
    // nhờ Service Worker cập nhật rồi tải lại trang một lần; vẫn lẫn thì báo rõ.
    const meta = document.querySelector('meta[name="hh86-build"]');
    const builds = [L.BUILD, window.HH86ChamKhach && window.HH86ChamKhach.BUILD, window.HH86_MESSAGES_BUILD, window.HH86Kho.BUILD, window.HH86_MESSAGES_KHO_BUILD, meta && meta.getAttribute("content")];
    if (builds.some(b => b !== BUILD)) {
      $("boot").hidden = true;
      $("load-error").textContent = M["app.mixedVersion"] || M["app.loadError"] || "⚠";
      $("load-error").hidden = false;
      let again = false;
      try { again = sessionStorage.getItem("hh86.mixReload") === "1"; if (!again) sessionStorage.setItem("hh86.mixReload", "1"); } catch (_) { again = true; }
      if (!again) {
        const go = () => location.reload();
        if ("serviceWorker" in navigator && navigator.serviceWorker.getRegistration)
          navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {}).then(go);
        else go();
      }
      return;
    }
    try { sessionStorage.removeItem("hh86.mixReload"); } catch (_) {}
    applyStaticText();
    if (!cfgOk(cfg)) { retryConfig(); return; }
    start(cfg);
  }
  // Codex a4e581a mục 6, Codex 3f471f7 mục 6 (17/12/2026): config.js không nằm trong bộ nhớ đệm (đổi theo nơi chạy), nên lần tải đầu
  // có thể hỏng vì mạng chập chờn. Khi đó app tự tải lại riêng config.js (chèn lại thẻ script cùng địa chỉ, đúng chính sách bảo mật
  // của trang, không tải lại cả trang): tải được và có cấu hình thì khởi động tiếp; không tải được thì báo mất mạng, tự thử lại khi có mạng;
  // tải được mà thiếu cấu hình thì báo thiếu khóa kết nối. Mọi trường hợp đều có nút "Thử lại".
  const cfgOk = c => !!(c && c.supabaseUrl && c.supabaseKey);
  let started = false, cfgTrying = false;
  function loadConfigScript() {
    return new Promise(res => {
      const el = document.createElement("script");
      el.src = "config.js?t=" + Date.now();
      el.onload = () => { el.remove(); res(true); };
      el.onerror = () => { el.remove(); res(false); };
      document.head.appendChild(el);
    });
  }
  async function retryConfig() {
    if (started || cfgTrying) return;
    cfgTrying = true;
    $("boot").hidden = false;
    $("load-error").hidden = true;
    const loaded = await loadConfigScript();
    cfgTrying = false;
    const cfg = window.HH86_CONFIG;
    if (loaded && cfgOk(cfg)) { $("boot").hidden = true; start(cfg); return; }
    $("boot").hidden = true;
    const offline = !loaded || navigator.onLine === false;
    $("load-error").innerHTML = `${esc(t(offline ? "app.offline" : "app.configMissing"))} <button type="button" class="secondary" data-retry-config>${esc(t("app.retry"))}</button>`;
    $("load-error").hidden = false;
    $("load-error").querySelector("[data-retry-config]").addEventListener("click", retryConfig);
    if (offline) window.addEventListener("online", retryConfig, { once: true });
  }
  // 19/12/2026 (chủ yêu cầu): app hiện rõ đang ở bản nào, để không nhầm bản chạy thử với bản chính thức.
  // config.js (worker.js trên Cloudflare, hoặc app/build.mjs khi chạy ở máy) cho biết env: "thu" hoặc "chinh".
  // Thiếu hay lạ thì hiện dải đỏ "không xác định được bản", không đoán.
  function showEnvBanner(cfg) {
    const el = $("env-banner");
    if (!el) return;
    const env = cfg && cfg.env;
    el.classList.remove("prod", "unknown");
    if (env === "chinh") { el.textContent = t("app.bannerProd"); el.classList.add("prod"); }
    else if (env === "thu") el.textContent = t("app.banner");
    else { el.textContent = t("app.bannerUnknown"); el.classList.add("unknown"); }
    el.dataset.env = env === "chinh" || env === "thu" ? env : "unknown";
    el.hidden = false;
  }
  async function start(cfg) {
    if (started) return;
    started = true;
    showEnvBanner(cfg);
    // Lần đăng xuất trước chưa xong (mất mạng, đóng trang giữa chừng): xóa phiên trước khi thư viện đăng nhập kịp đọc lại.
    // Codex 609e71c mục 5 (16/12/2026): dấu chờ đăng xuất nằm ở vùng lưu chung các tab (localStorage), đóng tab không mất dấu.
    // Chỉ xóa đúng phiên của lần đăng xuất dở; phiên khác (đăng nhập mới) giữ nguyên.
    const pendingLogout = readPending();
    if (pendingLogout) {
      if ((pendingLogout.legacy || pendingLogout.sid) && !purgeSession(pendingLogout.sid)) { bind(); showLocked(); return; }
      clearPending();
    }
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    bind();
    window.addEventListener("storage", onPendingChange);
    window.addEventListener("focus", () => { recheckSession(); recheckRole(); });
    window.addEventListener("pageshow", () => { recheckSession(); recheckRole(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { recheckSession(); recheckRole(); if (D && orderDay()) renderTotals(); } });
    // Hết phiên hoặc tab khác đăng nhập tài khoản khác: tải lại trang, không để dữ liệu của phiên cũ trên màn hình.
    sb.auth.onAuthStateChange((event, session) => {
      if (!entered) return;
      if (event === "SIGNED_OUT") { wipe(); setTimeout(() => restart("error.session"), 0); }
      else if (session && session.user && me && session.user.id !== me.id) { wipe(); setTimeout(() => restart(null), 0); }
    });
    let msg = null;
    try { msg = sessionStorage.getItem("hh86.loginMsg"); sessionStorage.removeItem("hh86.loginMsg"); } catch (_) {}
    const { data: { session } } = await sb.auth.getSession();
    if (session) await enterApp(); else showLogin(msg);
  }

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  init();
})();
