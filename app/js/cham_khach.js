// Chăm khách nối với Claude (docs/cua-duet.md mục 8; chủ chốt 24/12/2026). Chỉ chủ thấy và dùng.
//   Hôm nay: lời khách chờ gửi (bản gốc, bản sẽ gửi), nháp Claude chờ duyệt. Hồ sơ khách: tên gọi tắt, kịch bản "Claude soạn, anh duyệt".
//   Đơn nháp của kênh kế hoạch chờ duyệt (mục 2): Duyệt mở màn Nhập đơn đã điền sẵn (openDraft trong app.js), Bỏ thì bỏ nháp.
//   "Agent đã ghi" (chủ yêu cầu 27/12/2026): mọi nháp hai kênh PTKD, check-hh86-app gửi, có dấu mới. Đọc thẳng bảng nháp, không giữ thêm ở đâu.
//   Cài đặt: công tắc (mặc định tắt), lời đã cho gửi (thu lại được), nháp đã xong, nhật ký gọi.
// Tệp này chỉ hiện và gọi hàm máy chủ hh86_cham_khach…; lọc chữ, quyền, giới hạn, "duyệt một lần" đều do máy chủ giữ. Không tính tiền.
// Máy chủ chưa có các hàm đó (bản app lên trước) thì mọi phần ở đây ẩn hết, app chạy như cũ.
(function () {
  "use strict";
  const BUILD = /* hh86-build */ "__HH86_BUILD__";
  const COLORS = ["hot_a", "hot_b", "kho_mua"], FIRST = 3;
  // k: đồ dùng chung của app.js (xem chỗ gọi tao trong app.js). k.once, k.lock: khóa chung của màn Cài đặt, mỗi lúc chỉ một lần ghi.
  function tao(k) {
    const { $, t, has, esc, must, mustW, reason, unsure, failText, fmtDate, vnParts, keepFocus, Stale, money, unitText, qty } = k;
    const S = { ask: null, seeing: false, plan: null, planErr: "", data: null, none: false, err: "", no: 0, busy: new Set(), text: {}, msg: {}, more: {}, sw: "", hold: false };   // hold: lời báo "chưa rõ" ở Hôm nay, đổi màn vẫn giữ
    const owner = () => { const me = k.me(); return !!me && me.role === "owner"; };
    const cust = id => { const D = k.D(); return D ? D.customers.find(c => c.id === id) : null; };
    const nameOf = id => { const c = cust(id); return c ? c.name : t("care.unknown"); };
    const when = at => { const p = vnParts(at); return `${p.hm} ${fmtDate(p.date)}`; };
    const area = (key, label, val, dis) => `<label class="field"><span>${t(label)}</span><textarea id="ck-${esc(key)}" data-ck-text="${esc(key)}" rows="${Math.min(8, 2 + Math.floor([...val].length / 60) + val.split("\n").length - 1)}"${dis}>${esc(val)}</textarea></label>`;
    const val = (key, first) => S.text[key] === undefined ? first || "" : S.text[key];
    const drop = id => { Object.keys(S.text).forEach(x => { if (x.endsWith(id)) delete S.text[x]; }); };

    // ---------- đọc ----------
    // Chỉ lần đọc mới nhất được dùng. Đọc hỏng thì giữ số đang có và báo tại chỗ, không đụng tới phần còn lại của app.
    // Thiếu một danh sách nào thì không nhận cả câu trả lời: hồ sơ khách và Cài đặt đọc thẳng các danh sách này (27/12/2026).
    const LISTS = ["phan_hoi", "nhap", "nhap_xong", "da_gui", "goi"];
    async function load() {
      if (!owner() || S.none || !k.D() || !k.D().hasNick) return;   // máy chủ chưa có cột tên gọi tắt thì cũng chưa có phần này: không gọi
      const no = ++S.no;
      try {
        const x = await must(k.sb().rpc("hh86_cham_khach"));
        if (no !== S.no) return;
        if (!x || typeof x !== "object" || !LISTS.every(y => Array.isArray(x[y]))) { S.none = x === null; if (!S.none) throw new Error("HH86_NO_RESULT"); S.data = null; }
        else { S.data = x; S.err = ""; }
      } catch (er) {
        if (er instanceof Stale || no !== S.no) return;
        if (er && (er.code === "PGRST202" || er.httpStatus === 404)) { S.none = true; S.data = null; }   // máy chủ chưa có phần này
        else S.err = t("care.readFailed", { reason: reason(er) });
      }
      draw();
      if (no === S.no) await loadPlan(no);
    }
    // Công tắc và nhật ký của kênh kế hoạch kinh doanh. Máy chủ chưa có phần này thì mục đó ẩn, phần chăm khách chạy như cũ.
    async function loadPlan(no) {
      try {
        const x = await must(k.sb().rpc("hh86_ke_hoach"));
        if (no !== S.no) return;
        S.plan = x && typeof x === "object" && Array.isArray(x.goi) ? x : null; S.planErr = "";
      } catch (er) {
        if (er instanceof Stale || no !== S.no) return;
        if (er && (er.code === "PGRST202" || er.httpStatus === 404)) { S.plan = null; S.planErr = ""; } else S.planErr = t("care.readFailed", { reason: reason(er) });
      }
      draw();
    }
    function draw() {
      keepFocus(() => { drawToday(); drawSettings(); });
      k.refreshSheet();
    }

    // ---------- màn Hôm nay ----------
    const flags = (xs, cls) => (xs || []).map(x => `<span class="badge ${cls}">${esc(has("care.flag." + x) ? t("care.flag." + x) : x)}</span>`).join(" ");
    function replyRow(x) {
      const dis = S.busy.has(x.id) ? " disabled" : "", can = typeof x.loc === "string" && x.loc !== "";
      const code = x.tra_loi && has("resp." + x.tra_loi) ? ` · ${esc(t("resp." + x.tra_loi))}` : "";
      return `<li class="approve-item" data-ck-reply="${esc(x.id)}"><div><b>${esc(nameOf(x.khach))}</b> <span class="small muted">${esc(when(x.luc))} · ${esc(t("channel." + x.kenh))}${code}</span></div>
        <div class="small muted">${t("care.original")}</div><div class="talk-said">${esc(x.goc)}</div>
        ${x.nghi && x.nghi.length ? `<div class="care-flags">${flags(x.nghi, "warn")}</div>` : ""}
        ${can ? area("p-" + x.id, "care.willSend", val("p-" + x.id, x.loc), dis) : ""}
        ${note(x.id)}
        <div class="task-actions">${can ? `<button type="button" class="primary" data-ck-send${dis}>${t("care.send")}</button>` : ""}<button type="button" class="secondary" data-ck-refuse${dis}>${t("care.refuse")}</button></div></li>`;
    }
    function draftRow(x) {
      const dis = S.busy.has(x.id) ? " disabled" : "", D = k.D();
      return `<li class="approve-item" data-ck-draft="${esc(x.id)}"><div><b>${esc(nameOf(x.khach))}</b> <span class="small muted">${esc(when(x.luc))}</span></div>
        ${x.ly_do ? `<div class="small">${t("care.why")}: ${esc(x.ly_do)}</div>` : ""}
        ${x.co_gia ? `<div class="warning small" data-ck-price>${t("care.hasPrice")}</div>` : ""}
        <label class="field"><span>${t("care.callOn")}</span><input id="ck-n-${esc(x.id)}" data-ck-text="n-${esc(x.id)}" type="date" min="${esc(D.today)}" value="${esc(val("n-" + x.id, x.ngay))}"${dis}></label>
        ${x.kich_ban || S.text["k-" + x.id] !== undefined ? area("k-" + x.id, "care.script", val("k-" + x.id, x.kich_ban), dis) : ""}
        ${x.ghi_chu || S.text["g-" + x.id] !== undefined ? area("g-" + x.id, "care.note", val("g-" + x.id, x.ghi_chu), dis) : ""}
        ${note(x.id)}
        <div class="task-actions"><button type="button" class="primary" data-ck-yes${dis}>${t("care.approve")}</button><button type="button" class="secondary" data-ck-no${dis}>${t("care.drop")}</button></div></li>`;
    }
    const note = id => S.msg[id] ? `<p class="error small" role="alert">${esc(S.msg[id])}</p>` : "";
    const part = (key, xs, n, row, title) => !xs.length ? "" : `<div class="block-title" data-ck-part="${key}">${t(title, { n })}</div><ul class="tasks">${xs.slice(0, S.more[key] ? xs.length : FIRST).map(row).join("")}</ul>${
      !S.more[key] && xs.length > FIRST ? `<button type="button" class="link" data-ck-more="${key}">${t("care.more", { n: xs.length - FIRST })}</button>` : ""}`;
    // Tắt công tắc thì ẩn lời chờ gửi (Claude không đọc nữa, bấm cũng không có tác dụng); nháp đã có vẫn duyệt hoặc bỏ được.
    // Đơn nháp kênh kế hoạch gửi (docs/cua-duet.md mục 2). Duyệt = mở màn Nhập đơn đã điền sẵn, chưa ghi gì; Lưu đơn ở đó mới có đơn.
    const orders = () => S.plan && Array.isArray(S.plan.don_nhap) ? S.plan.don_nhap : [];
    const orderWho = x => x.khach ? nameOf(x.khach) : t("dnhap.whoNone");
    const orderLine = d => t("dnhap.line", { name: d.ten, qty: d.so_luong === null ? t("dnhap.qtyNone") : `${qty(d.so_luong)} ${unitText(d.don_vi)}`, price: d.gia === null ? t("dnhap.priceNone") : t("dnhap.price", { price: money(d.gia) }) });
    const orderBody = x => `<ul class="contact-list">${x.dong.map(d => `<li class="small">${esc(orderLine(d))}</li>`).join("")}</ul>
        <div class="small">${esc(x.giao ? t("dnhap.date", { date: fmtDate(x.giao) }) : t("dnhap.dateNone"))}</div>
        <div class="talk-said">${esc(t("dnhap.said", { text: x.cau }))}</div>${x.ghi_chu ? `<div class="small talk-said">${t("care.note")}: ${esc(x.ghi_chu)}</div>` : ""}`;
    function orderRow(x) {
      const dis = S.busy.has(x.id) ? " disabled" : "", ask = S.ask && S.ask.id === x.id ? S.ask.why : "";
      return `<li class="approve-item" data-ck-order="${esc(x.id)}"><div><b>${esc(orderWho(x))}</b> <span class="small muted">${esc(t("dnhap.no", { no: x.so }))} · ${esc(when(x.luc))}${x.thay_cho ? " · " + esc(t("dnhap.replaces", { no: x.thay_cho })) : ""}</span></div>
        ${orderBody(x)}${note(x.id)}
        ${ask ? `<p class="warning small" role="alert">${esc(t(ask === "askSent" ? "dnhap.askSent" : "dnhap.ask"))}</p>
        <div class="task-actions"><button type="button" class="primary" data-ck-oyes>${t("dnhap.askYes")}</button><button type="button" class="secondary" data-ck-okeep>${t("dnhap.askNo")}</button></div>`
        : `<div class="task-actions"><button type="button" class="primary" data-ck-oopen${dis}>${t("care.approve")}</button><button type="button" class="secondary" data-ck-odrop${dis}>${t("care.drop")}</button></div>`}</li>`;
    }
    function orderOpen(id, sure) {
      const x = orders().find(y => y.id === id); if (!x) return;
      delete S.msg[id]; const kq = k.openDraft(x, sure); S.ask = null;
      if (kq === "busy") S.msg[id] = t("dnhap.busy"); else if (kq !== "ok") S.ask = { id, why: kq };
      if (kq !== "ok") draw();
    }
    function orderDrop(id) {
      const x = orders().find(y => y.id === id); if (!x) return;
      return act(id, () => k.sb().rpc("hh86_don_nhap_bo", { p_id: id }), ["ket_qua"], () => { S.plan.don_nhap = orders().filter(y => y.id !== id); if (x.moi && S.plan.chua_xem > 0) S.plan.chua_xem--; S.plan.don_nhap_xong = [{ ...x, moi: false, trang_thai: "dropped" }].concat(S.plan.don_nhap_xong || []); S.msg.today = t("dnhap.dropped", { no: x.so }); });
    }
    // ---------- Agent đã ghi ----------
    const agentRows = () => orders().concat(S.plan && Array.isArray(S.plan.don_nhap_xong) ? S.plan.don_nhap_xong : []).sort((a, b) => b.so - a.so);
    function agentRow(x) {
      const st = x.trang_thai, go = st === "pending" ? t("agent.openDraft") : st === "approved" && x.don_id ? t("agent.openOrder", { no: x.don }) : "";
      return `<li class="approve-item" data-ck-agent="${esc(x.id)}"><div>${x.moi ? `<span class="badge prospect" data-ck-new>${t("agent.new")}</span> ` : ""}<b>${esc(has("agent.ch." + x.kenh) ? t("agent.ch." + x.kenh) : x.kenh)}</b> <span class="small muted">${esc(t("dnhap.no", { no: x.so }))} · ${esc(when(x.luc))}</span></div>
        <div class="small">${esc(orderWho(x))} · <b>${esc(st === "pending" ? t("agent.pending") : t("dnhap.st." + st, { no: x.don || "", by: x.thay_bang || "" }))}</b></div>
        ${orderBody(x)}${note("a-" + x.id)}${go ? `<button type="button" class="link" data-ck-agentopen>${esc(go)}</button>` : ""}</li>`;
    }
    function agentHtml() {
      const xs = agentRows(); if (!xs.length || typeof S.plan.chua_xem !== "number") return "";
      const n = S.plan.chua_xem;
      return `<details data-ck-agents${S.more["f-agent"] ? " open" : ""}><summary><b>${t("agent.title")}</b>${n ? ` <span class="badge prospect" data-ck-newcount>${esc(t("agent.count", { n }))}</span>` : ""}</summary>${note("agent")}
        <ul class="tasks">${xs.slice(0, S.more.agent ? xs.length : FIRST).map(agentRow).join("")}</ul>${!S.more.agent && xs.length > FIRST ? `<button type="button" class="link" data-ck-more="agent">${t("care.more", { n: xs.length - FIRST })}</button>` : ""}</details>`;
    }
    // Mở mục ra là đã xem, tới nháp mới nhất đang thấy. Dòng vừa xem vẫn giữ chữ "Mới" cho tới lần đọc sau. Ghi hỏng thì còn "mới", không thử lại liên tục.
    async function agentSeen() {
      const p = S.plan; if (S.seeing || !p || !p.chua_xem || S.msg.agent) return;
      S.seeing = true;
      try { const kq = await must(k.sb().rpc("hh86_don_nhap_da_xem", { p_den: Math.max(...agentRows().map(x => x.so)) })); if (kq && typeof kq.chua_xem === "number") p.chua_xem = kq.chua_xem; else throw new Error("HH86_NO_RESULT"); }
      catch (er) { if (er instanceof Stale) return; S.msg.agent = t("agent.seenFailed", { reason: reason(er) }); }
      finally { S.seeing = false; }
      draw();
    }
    function agentOpen(id) {
      const x = agentRows().find(y => y.id === id); if (!x) return;
      delete S.msg["a-" + id];
      if (x.trang_thai !== "pending") { if (!k.openOrder(x.don_id)) { S.msg["a-" + id] = t("agent.noOrder"); draw(); } return; }
      S.more.don_nhap = true; draw();
      const el = [...document.querySelectorAll("[data-ck-order]")].find(y => y.dataset.ckOrder === id), b = el && el.querySelector("button");
      if (el) { el.scrollIntoView({ block: "center" }); if (b) b.focus({ preventScroll: true }); }
    }
    function drawToday() {
      const box = $("today-care"), d = S.data, od = orders(); if (!box) return;
      const ph = d && d.bat ? d.phan_hoi : [], nh = d ? d.nhap : [], say = S.msg.today || "", err = d && S.err ? S.err : "";
      const ag = owner() ? agentHtml() : "";
      box.hidden = !owner() || (!ag && !od.length && !ph.length && !nh.length && !say && !err);
      box.innerHTML = box.hidden ? "" : `${say ? `<p class="notice" role="status">${esc(say)}</p>` : ""}${err ? `<p class="error small" role="alert">${esc(err)}</p>` : ""}
        ${ag}${part("don_nhap", od, od.length, orderRow, "dnhap.title")}${od.length ? `<p class="small muted">${t("dnhap.hint")}</p>` : ""}
        ${part("nhap", nh, nh.length, draftRow, "care.drafts")}
        ${part("phan_hoi", ph, d ? d.so_cho : 0, replyRow, "care.replies")}
        ${ph.length ? `<p class="small muted">${t("care.refuseHint")}</p>` : ""}`;
    }

    // ---------- bấm ----------
    // Hàm máy chủ chịu được bấm lại: cùng quyết định thì trả kết quả lần trước, không ghi thêm. Nên "chưa rõ" thì đọc lại để thấy đã ghi hay chưa.
    async function act(id, call, need, done) {
      if (S.busy.has(id)) return;
      S.busy.add(id); delete S.msg[id]; S.msg.today = ""; S.hold = false; draw();
      try {
        const kq = await mustW(call(), need);
        S.no++;   // lượt đọc bắt đầu trước lần ghi này thì bỏ
        drop(id); done(kq);
      } catch (er) {
        if (er instanceof Stale) return;
        S.msg[id] = failText("care.failed", er);
        if (unsure(er) && id !== "sw" && id !== "plan" && id !== "osw") { S.msg.today = whose(id) + ": " + S.msg[id]; S.hold = true; }   // đọc lại xong dòng đó có thể không còn: lời báo vẫn phải còn
      }
      S.busy.delete(id); draw();
      await load();
    }
    const whose = id => { const x = orders().find(y => y.id === id); return x ? t("dnhap.no", { no: x.so }) : nameOf(owned(id)); };
    const owned = id => { const x = S.data && S.data.phan_hoi.concat(S.data.nhap, S.data.da_gui).find(y => y.id === id); return x ? x.khach : null; };
    const gone = (list, id) => { if (S.data) S.data[list] = S.data[list].filter(x => x.id !== id); };
    function reply(id, yes) {
      const x = S.data.phan_hoi.find(y => y.id === id); if (!x) return;
      const chu = val("p-" + id, x.loc).trim();
      if (yes && !chu) { S.msg[id] = t("care.empty"); draw(); return; }
      return act(id, () => k.sb().rpc("hh86_phan_hoi_duyet", { p_lien_he: id, p_gui: yes, p_chu: yes ? chu : null }), yes ? ["ket_qua", "chu"] : ["ket_qua"], kq => {
        gone("phan_hoi", id); S.data.so_cho = Math.max(0, S.data.so_cho - 1);
        S.msg.today = yes ? t("care.sent", { name: nameOf(x.khach), text: kq.chu }) : t("care.refused", { name: nameOf(x.khach) });
      });
    }
    function draft(id, yes) {
      const x = S.data.nhap.find(y => y.id === id); if (!x) return;
      const ngay = val("n-" + id, x.ngay), kb = val("k-" + id, x.kich_ban).trim(), gc = val("g-" + id, x.ghi_chu).trim();
      const bad = !yes ? "" : !ngay && !kb && !gc ? "care.empty" : ngay && ngay < k.D().today ? "contact.pastDate" : "";
      if (bad) { S.msg[id] = t(bad); draw(); return; }
      return act(id, () => k.sb().rpc("hh86_nhap_duyet", { p_id: id, p_duyet: yes, p_ngay: yes ? ngay || null : null, p_kich_ban: yes ? kb || null : null, p_ghi_chu: yes ? gc || null : null }), ["ket_qua"], () => {
        gone("nhap", id);
        S.msg.today = !yes ? t("care.dropped", { name: nameOf(x.khach) }) : ngay ? t("care.approvedOn", { name: nameOf(x.khach), date: fmtDate(ngay) }) : t("care.approved", { name: nameOf(x.khach) });
        if (yes && ngay) k.reloadAll();   // máy chủ vừa ghi một dòng "Hẹn gọi": đọc lại để có trong Hôm nay và hồ sơ
      });
    }
    function flip() {
      const on = !S.data.bat; S.sw = "";
      return act("sw", () => k.sb().rpc("hh86_cham_khach_cong_tac", { p_bat: on }), ["bat"], kq => { S.data.bat = kq.bat; S.data.tu = kq.tu; S.sw = t(kq.bat ? "care.nowOn" : "care.nowOff"); });
    }

    function flipPlan() {
      const on = !S.plan.bat; S.planSay = "";
      return act("plan", () => k.sb().rpc("hh86_ke_hoach_cong_tac", { p_bat: on }), ["bat"], kq => { S.plan.bat = kq.bat; S.planSay = t(kq.bat ? "plan.nowOn" : "plan.nowOff"); });
    }

    function flipOrders() {
      const on = !S.plan.bat_nhap; S.planSay = "";
      return act("osw", () => k.sb().rpc("hh86_don_nhap_cong_tac", { p_bat: on }), ["bat_nhap"], kq => { S.plan.bat_nhap = kq.bat_nhap; S.planSay = t(kq.bat_nhap ? "dnhap.nowOn" : "dnhap.nowOff"); });
    }

    // ---------- Cài đặt ----------
    const okCode = c => /^KH-?[0-9]{1,6}$/.test(c.code);
    const unseen = () => { const D = k.D(); return D.hasNick ? D.customers.filter(c => COLORS.includes(c.color) && c.status !== "stopped" && !c.nick && !okCode(c)) : []; };
    const fold = (key, n, html) => `<details data-ck-fold="${key}"${S.more["f-" + key] ? " open" : ""}><summary>${t("care.fold." + key, { n })}</summary>${n ? html : `<p class="small muted">${t("care.none")}</p>`}</details>`;
    function drawSettings() { drawSet(); k.lock(); }   // vẽ lại giữa lúc màn đang ghi: nút vẫn khóa
    function drawSet() {
      const box = $("set-care"); if (!box) return;
      const d = S.data; box.hidden = !owner() || (!d && !S.err && !S.plan);
      if (box.hidden) { box.innerHTML = ""; return; }
      if (!d) { box.innerHTML = `<div class="block-title">${t("care.title")}</div><p class="error small" role="alert">${esc(S.err)}</p>${planHtml()}`; return; }
      const dis = S.busy.has("sw") ? " disabled" : "", un = unseen(), row = (x, html) => `<li class="small"><b>${esc(x.khach ? nameOf(x.khach) : t("care.allCust"))}</b> <span class="muted">${esc(when(x.luc))}</span> ${html}</li>`;
      box.innerHTML = `<div class="block-title">${t("care.title")}</div>
        <p><span class="badge ${d.bat ? "prospect" : "longAgo"}" data-ck-state>${t(d.bat ? "care.on" : "care.off")}</span> ${d.bat ? `<span class="small muted">${t("care.since", { when: when(d.tu) })}</span>` : ""}</p>
        <p class="small muted">${t("care.explain")}</p>
        ${un.length ? `<p class="small warn-text" data-ck-unseen>${t("care.unseen", { n: un.length, names: esc(un.slice(0, 5).map(c => c.name).join(", ") + (un.length > 5 ? "…" : "")) })}</p>` : ""}
        ${S.sw ? `<p class="notice" role="status">${esc(S.sw)}</p>` : ""}${note("sw")}${S.err ? `<p class="error small" role="alert">${esc(S.err)}</p>` : ""}
        <button type="button" class="${d.bat ? "secondary" : "primary"}" data-ck-switch${dis}>${t(d.bat ? "care.turnOff" : "care.turnOn")}</button>
        ${fold("sent", d.da_gui.length, `<ul class="contact-list">${d.da_gui.map(x => row(x, `<div class="talk-said">${esc(x.chu)}</div>${note(x.id)}<button type="button" class="link" data-ck-back="${esc(x.id)}"${S.busy.has(x.id) ? " disabled" : ""}>${t("care.takeBack")}</button>`)).join("")}</ul><p class="small muted">${t("care.takeBackHint")}</p>`)}
        ${fold("done", d.nhap_xong.length, `<ul class="contact-list">${d.nhap_xong.slice(0, 30).map(x => row(x, `${esc(t("care.draft." + x.trang_thai))}${[x.ngay ? fmtDate(x.ngay) : "", x.kich_ban, x.ghi_chu].filter(Boolean).map(s => `<div class="talk-said">${esc(s)}</div>`).join("")}`)).join("")}</ul>`)}
        ${fold("calls", d.goi.length, `<p class="small muted">${t("care.callsToday", { n: d.so_goi_hom_nay })}</p><ul class="contact-list">${d.goi.map(x => row(x, `${esc(has("care.fn." + x.viec) ? t("care.fn." + x.viec) : x.viec)} · ${esc(has("care.res." + x.ket_qua) ? t("care.res." + x.ket_qua) : x.ket_qua)}`)).join("")}</ul>`)}
        ${planHtml()}`;
    }

    function planHtml() {
      const d = S.plan, err = S.planErr ? `<p class="error small" role="alert">${esc(S.planErr)}</p>` : ""; if (!d) return err;
      return `<div class="block-title section">${t("plan.title")}</div>
        <p><span class="badge ${d.bat ? "prospect" : "longAgo"}" data-ck-planstate>${t(d.bat ? "care.on" : "care.off")}</span></p><p class="small muted">${t("plan.explain")}</p>
        ${S.planSay ? `<p class="notice" role="status">${esc(S.planSay)}</p>` : ""}${note("plan")}${err}
        <button type="button" class="${d.bat ? "secondary" : "primary"}" data-ck-plan${S.busy.has("plan") ? " disabled" : ""}>${t(d.bat ? "care.turnOff" : "care.turnOn")}</button>
        ${typeof d.bat_nhap === "boolean" ? `<div class="block-title section">${t("dnhap.setTitle")}</div>
        <p><span class="badge ${d.bat_nhap ? "prospect" : "longAgo"}" data-ck-orderstate>${t(d.bat_nhap ? "care.on" : "care.off")}</span></p><p class="small muted">${t("dnhap.explain")}</p>
        ${d.bat_nhap && !d.bat ? `<p class="small warn-text">${t("dnhap.needShare")}</p>` : ""}${note("osw")}
        <button type="button" class="${d.bat_nhap ? "secondary" : "primary"}" data-ck-ordersw${S.busy.has("osw") ? " disabled" : ""}>${t(d.bat_nhap ? "care.turnOff" : "care.turnOn")}</button>` : ""}
        ${fold("plan", d.goi.length, `<p class="small muted">${t("care.callsToday", { n: d.so_goi_hom_nay })}</p><ul class="contact-list">${d.goi.map(x => `<li class="small"><span class="muted">${esc(when(x.luc))}</span> ${x.kenh && has("agent.ch." + x.kenh) ? esc(t("agent.ch." + x.kenh)) + " · " : ""}${x.viec && has("dnhap.fn." + x.viec) ? esc(t("dnhap.fn." + x.viec)) + " · " : ""}${esc(has("care.res." + x.ket_qua) ? t("care.res." + x.ket_qua) : x.ket_qua)}</li>`).join("")}</ul>`)}`;
    }

    // ---------- hồ sơ khách ----------
    // Tên gọi tắt: chỉ hỏi khi khách đã tích màu (Claude chỉ thấy khách đã tích màu) hoặc đang có sẵn tên.
    function nickHtml(c) {
      const D = k.D(); if (!owner() || S.none || !S.data || !D.hasNick || !(c.nick || COLORS.includes(c.color))) return "";
      return `<div class="small" data-ck-nick><span class="muted">${t("care.nick")}:</span> ${c.nick ? `<b>${esc(c.nick)}</b>` : t(okCode(c) ? "care.nickNone" : "care.nickNeed")} <button type="button" class="link" data-ck-nickedit>${t(c.nick ? "care.nickEdit" : "care.nickAdd")}</button></div>`;
    }
    function profileHtml(c) {
      if (!owner() || !S.data) return "";
      const xs = S.data.nhap_xong.filter(x => x.khach === c.id && x.trang_thai === "approved" && (x.kich_ban || x.ghi_chu)), n = S.more["h-" + c.id] ? xs.length : 1;
      return xs.length ? `<div class="block-title section" data-ck-scripts>${t("care.byClaude")}</div><ul class="contact-list">${xs.slice(0, n).map(x => `<li><div class="small muted">${esc(when(x.quyet_luc || x.luc))}${x.ngay ? " · " + t("profile.contactCallBack", { date: fmtDate(x.ngay) }) : ""}</div>${
        x.kich_ban ? `<div class="talk-said">${esc(x.kich_ban)}</div>` : ""}${x.ghi_chu ? `<div class="small talk-said">${t("care.note")}: ${esc(x.ghi_chu)}</div>` : ""}</li>`).join("")}</ul>${
        xs.length > n ? `<button type="button" class="link" data-ck-hist>${t("care.more", { n: xs.length - n })}</button>` : ""}` : "";
    }
    // Tên gọi tắt, làm như tấm Sửa thông tin khách (27/12/2026): đang gửi thì khóa ô; đọc lại tên trên máy chủ trước khi ghi, nơi khác vừa sửa thì chưa ghi, báo tên cũ
    // và tên mới; phản hồi của lần lưu cũ về sau lần mới thì không chép đè, đọc lại từ máy chủ. base: tên lúc mở ô; lost: tên đã gửi mà chưa rõ ghi được chưa.
    const nick = { id: null, no: 0, base: "", lost: null, last: new Map() };
    const nickLock = on => { $("cnick-input").disabled = $("cnick-save").disabled = on; $("cnick-save").textContent = t(on ? "contact.saving" : "contact.save"); };
    const nickNewest = (id, w) => { const x = (nick.last.get(id) || 0) <= w.no; if (x) nick.last.set(id, w.no); return x; };
    function openNick(c) {
      nick.id = c.id; nick.no++; nick.base = c.nick || ""; nick.lost = null;
      $("cnick-name").textContent = c.name; $("cnick-input").value = c.nick || ""; $("cnick-error").hidden = true; nickLock(false); $("cnick").hidden = false; $("cnick-input").focus();
    }
    async function saveNick(e) {
      e.preventDefault();
      if ($("cnick-save").disabled) return;   // lần lưu trước chưa có kết quả
      const { id, no } = nick, name = nameOf(id), v = $("cnick-input").value.replace(/\s+/g, " ").trim(), still = () => !$("cnick").hidden && nick.no === no;
      const unlock = msg => { nickLock(false); $("cnick-error").textContent = msg; $("cnick-error").hidden = false; };
      const table = () => k.sb().from("customers"), need = ["id", "nickname?"], w = k.sent("nick:" + id, t("late.what.nick"));
      const done = x => {
        const c = cust(id), newest = nickNewest(id, w);
        k.ended(w, "ok"); if (c && newest) c.nick = x.nickname || "";
        if (still()) $("cnick").hidden = true;
        draw(); if (!newest) k.reloadAll();
      };
      $("cnick-error").hidden = true; nickLock(true);
      let cur;
      try {
        cur = await must(table().select("id, nickname").eq("id", id).single());
        if (!cur || cur.id !== id || (cur.nickname !== null && typeof cur.nickname !== "string")) throw new Error("HH86_NO_RESULT");
      } catch (er) {   // mới chỉ đọc, chưa gửi lần ghi nào: chắc chắn chưa lưu
        if (er instanceof Stale) return;
        if (!still()) { k.unsent(w); return; }
        k.ended(w, "failed"); unlock(t("cinfo.readFailed", { reason: reason(er) })); return;
      }
      if (!still()) { k.unsent(w); return; }   // đã bấm Hủy trong lúc còn đọc: chưa gửi gì, bỏ lần sửa này
      const now = cur.nickname || "";
      if (now === v) { k.readIn(); done(cur); return; }   // đã đúng tên đó rồi, kể cả khi lần trước chưa rõ mà thật ra đã lưu
      if (now !== nick.base && now !== nick.lost) {
        const show = x => x || t("cinfo.empty"), msg = t("care.nickMoved", { was: show(nick.base), now: show(now) }), c = cust(id);
        nick.base = now; if (c) c.nick = now;
        k.ended(w, "failed"); unlock(msg); draw(); return;
      }
      try { done(await mustW(table().update({ nickname: v || null }).eq("id", id).select("id, nickname").single(), need)); }
      catch (er) {
        if (er instanceof Stale) return;
        const msg = failText("care.nickFailed", er), lost = unsure(er);
        k.ended(w, k.writeStatusOf(er)); if (lost) nickNewest(id, w);
        if (still()) { if (lost) nick.lost = v; unlock(msg); } else k.tellLate(id, msg, name, w);
        draw(); if (lost) await k.softReload(er);
      }
    }

    // Đổi màn: bỏ lời báo đã xem.
    function leave() { S.ask = null; S.sw = ""; S.planSay = ""; if (!S.hold && S.msg.today) { S.msg.today = ""; drawToday(); } }
    function wire() {
      const onText = e => { const key = e.target.dataset && e.target.dataset.ckText; if (key) S.text[key] = e.target.value; };
      const box = $("today-care"), set = $("settings-body");
      box.addEventListener("toggle", e => { if (e.target.dataset && e.target.dataset.ckAgents !== undefined) { S.more["f-agent"] = e.target.open; if (e.target.open) agentSeen(); else delete S.msg.agent; } }, true);
      box.addEventListener("input", onText); box.addEventListener("change", onText);
      box.addEventListener("click", e => {
        const b = e.target.closest("button"); if (!b) return;
        const more = b.dataset.ckMore; if (more) { S.more[more] = true; draw(); return; }
        const a = b.closest("[data-ck-agent]"); if (a) { agentOpen(a.dataset.ckAgent); return; }
        const o = b.closest("[data-ck-order]");
        if (o) { const id = o.dataset.ckOrder, h = x => b.hasAttribute(x); if (h("data-ck-oopen")) orderOpen(id); else if (h("data-ck-oyes")) orderOpen(id, true); else if (h("data-ck-okeep")) { S.ask = null; draw(); } else if (h("data-ck-odrop")) orderDrop(id); return; }
        const r = b.closest("[data-ck-reply]"), d = b.closest("[data-ck-draft]");
        if (r) reply(r.dataset.ckReply, b.hasAttribute("data-ck-send")); else if (d) draft(d.dataset.ckDraft, b.hasAttribute("data-ck-yes"));
      });
      set.addEventListener("click", e => {
        if (e.target.closest("[data-ck-switch]")) { k.once(flip); return; }
        if (e.target.closest("[data-ck-plan]")) { k.once(flipPlan); return; }
        if (e.target.closest("[data-ck-ordersw]")) { k.once(flipOrders); return; }
        const b = e.target.closest("[data-ck-back]"), id = b && b.dataset.ckBack;
        if (id) k.once(() => act(id, () => k.sb().rpc("hh86_phan_hoi_duyet", { p_lien_he: id, p_gui: false, p_chu: null }), ["ket_qua"], () => { gone("da_gui", id); S.sw = t("care.takenBack"); }));
      });
      set.addEventListener("toggle", e => { const f = e.target.dataset && e.target.dataset.ckFold; if (f) S.more["f-" + f] = e.target.open; }, true);
      $("cnick-form").addEventListener("submit", saveNick); $("cnick-cancel").addEventListener("click", () => { $("cnick").hidden = true; });
    }
    // Bấm trong hồ sơ khách c. Trả true nếu nút là của phần này.
    function sheetClick(e, c) {
      if (e.target.closest("[data-ck-nickedit]")) { openNick(c); return true; }
      if (e.target.closest("[data-ck-hist]")) { S.more["h-" + c.id] = true; k.refreshSheet(); return true; }
      return false;
    }
    return { load, leave, drawToday, drawSettings, nickHtml, profileHtml, sheetClick, wire };
  }
  window.HH86ChamKhach = { BUILD, tao };
})();
