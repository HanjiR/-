// Thêm khoảng 150 khách GIẢ để thử màn Hôm nay khi đông khách.
// Tên, số điện thoại, số tiền đều hư cấu; sinh cố định nên lần nào mở cũng giống nhau.
(function () {
  const D = window.HH86_DATA;
  let seed = 86;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const words = ["Hải Âu", "Sao Biển", "Bãi Cháy", "Cửa Lục", "Tuần Châu", "Hồng Gai", "Cẩm Phả", "Vân Đồn", "Cô Tô", "Trà Cổ",
    "Ngọc Vừng", "Quan Lạn", "Bến Đoan", "Hà Lầm", "Cao Xanh", "Giếng Đáy", "Hùng Thắng", "Yết Kiêu", "Bạch Đằng", "Hòn Gai"];
  const kinds = [
    { group: "restaurant", prefix: "Nhà hàng Mẫu", cycle: 7, skus: ["CM-1", "CM-2", "CC-1", "RT-1"], qty: [2, 6], weight: 4 },
    { group: "market", prefix: "Quầy Mẫu", cycle: 3, skus: ["CM-CHO", "CM-4", "CM-5"], qty: [3, 8], weight: 3 },
    { group: "shop", prefix: "Cửa hàng Mẫu", cycle: 10, skus: ["CM-1", "RT-1", "MT", "CC-1"], qty: [1, 4], weight: 3 },
    { group: "agent", prefix: "Đại lý Mẫu", cycle: 14, skus: ["CM-2", "CM-3", "CM-1"], qty: [6, 12], weight: 1 },
    { group: "retail", prefix: "Khách lẻ Mẫu", cycle: 0, skus: ["CM-1", "MK"], qty: [1, 2], weight: 2 }
  ];
  const bag = kinds.flatMap(k => Array(k.weight).fill(k));
  const owners = ["Chủ", "Sales A", "Sales B"];
  for (let i = 1; i <= 150; i++) {
    const k = pick(bag), id = "KH-G" + String(i).padStart(3, "0");
    const cyc = k.cycle ? Math.max(2, k.cycle + Math.round(rnd() * 4 - 2)) : 0;
    const n = k.cycle ? 2 + Math.floor(rnd() * 3) : 1;
    // Lần mua gần nhất: phần lớn còn trong chu kỳ, một số đến kỳ, một số lâu chưa mua.
    const r = rnd();
    const since = !k.cycle ? 5 + Math.floor(rnd() * 40) : r < 0.6 ? Math.floor(rnd() * Math.max(1, cyc - 1))
      : r < 0.8 ? cyc - 1 + Math.floor(rnd() * 3) : Math.ceil(cyc * 1.6) + Math.floor(rnd() * cyc * 2);
    const unpaid = rnd() < 0.45 ? 1 + Math.floor(rnd() * 2) : 0;
    const c = {
      id, name: `${k.prefix} ${pick(words)} ${i}`, group: k.group,
      phone: "0900 1" + String(i).padStart(2, "0").slice(-2) + " " + String(100 + i).slice(-3),
      area: "Khu " + "ABCDEFGH"[Math.floor(rnd() * 8)] + " (giả)", owner: pick(owners),
      manualCycle: null, surchargeRate: null, payDays: null, deliveryPlace: "Địa chỉ mẫu " + i + " (giả)", promised: {},
      hist: { sku: pick(k.skus), qty: k.qty[0] + Math.floor(rnd() * (k.qty[1] - k.qty[0] + 1)), n: Math.max(n, unpaid), cycle: cyc,
        unpaid: Math.min(unpaid, Math.max(n, unpaid)), partial: unpaid && rnd() < 0.3, anchor: addDays(D.today, -since) }
    };
    if (rnd() < 0.08) { c.hist.pending = true; c.hist.pendingDate = addDays(D.today, Math.floor(rnd() * 4) - 1); }
    // Một số khách nợ đã được nhắc trong vài ngày qua, để thử phần "đang ẩn".
    if (unpaid && rnd() < 0.35) {
      const ago = 1 + Math.floor(rnd() * 3);
      c.reminders = [{ date: addDays(D.today, -ago), hm: "1" + Math.floor(rnd() * 8) + ":" + String(Math.floor(rnd() * 60)).padStart(2, "0"), kind: "debt", note: "" }];
    }
    D.customers.push(c);
  }
})();

// v5: khách tiềm năng GIẢ, lịch chăm khách mua lần đầu và lịch sử phản hồi GIẢ (để màn Phân tích có số liệu).
(function () {
  const D = window.HH86_DATA;
  let seed = 5150;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const hm = () => String(8 + Math.floor(rnd() * 10)).padStart(2, "0") + ":" + String(Math.floor(rnd() * 60)).padStart(2, "0");
  const notes = {
    d1: ["Hẹn cuối tuần chuyển khoản (giả)", "Nói đầu tháng có tiền sẽ trả hết (giả)"],
    d2: ["Hàng tồn nhiều, xin thêm vài ngày (giả)", "Trả trước được một nửa (giả)"],
    d3: ["Nói đã chuyển hôm thứ hai, sẽ gửi ảnh (giả)"],
    d4: ["Hỏi lại đơn tuần trước thiếu 1 kg (giả)"],
    d5: ["Muốn trả cùng lúc lấy đơn mới (giả)"],
    d6: ["Gọi 2 lần không nghe, đã nhắn Zalo (giả)", "Thuê bao không liên lạc được (giả)"],
    b1: ["Lấy như lần trước, giao sáng mai (giả)", "Thêm 2 kg loại 1 (giả)"],
    b2: ["Còn khoảng nửa thùng, tuần sau gọi lại (giả)", "Cuối tuần mới cần (giả)"],
    b3: ["Chê đắt hơn chỗ khác khoảng 10.000 đ/kg (giả)", "Muốn giá sỉ dù lấy ít (giả)"],
    b4: ["Đang lấy của mối quen bên chợ khác (giả)"],
    b5: ["Lần trước hàng hơi mềm (giả)"],
    b6: ["Mùa vắng khách, chỉ lấy một nửa (giả)"],
    c1: ["Khách khen hàng thơm, sẽ lấy đều (giả)"],
    c2: ["Muốn thử chả cá loại 1 (giả)"],
    c3: ["Mới dùng một ít, chưa nói được (giả)"],
    c4: ["Xin bảng giá, so với chỗ đang lấy (giả)", "Hỏi điều kiện công nợ (giả)"],
    c5: ["Hiện chưa cần, hẹn tháng sau (giả)"],
    c6: ["Hẹn thứ bảy mang hàng thử tới quán (giả)"]
  };
  const byGroup = g => D.scripts.filter(s => s.group === g);
  const say = id => D.scripts.find(s => s.id === id).say;
  const rec = (kind, g, date, extra) => {
    const sc = pick(byGroup(g));
    return Object.assign({ date, hm: hm(), kind, channel: pick(["call", "call", "call", "zalo", "zalo", "facebook", "shop"]), resp: sc.id, say: sc.say, note: pick(notes[sc.id]), next: "", callOn: null, by: pick(["Chủ", "Sales A", "Sales B"]) }, extra || {});
  };
  // Lịch sử phản hồi cũ (3–60 ngày trước) cho khách quen, để màn Phân tích có số liệu.
  D.customers.filter(c => c.id.startsWith("KH-G")).forEach(c => {
    const k = Math.floor(rnd() * 3);
    const old = [];
    for (let i = 0; i < k; i++) {
      const g = rnd() < 0.55 ? "debt" : "buy";
      old.push(rec(g === "debt" ? "debt" : "rebuy", g, addDays(D.today, -(3 + Math.floor(rnd() * 58)))));
    }
    c.reminders = (c.reminders || []).concat(old).sort((a, b) => b.date.localeCompare(a.date));
  });
  // Khách mua lần đầu: đánh dấu đã gọi một số mốc chăm đã qua.
  D.customers.filter(c => c.hist && c.hist.n === 1 && c.hist.anchor && c.group !== "event").forEach(c => {
    D.settings.careDays.forEach(d => {
      const due = addDays(c.hist.anchor, d);
      if (due < D.today && rnd() < 0.55) {
        const r = rec("care", "care", due, { step: d });
        if (["c4", "c5", "c6"].includes(r.resp)) { r.resp = "c1"; r.say = say("c1"); r.note = notes.c1[0]; }
        c.reminders = [r].concat(c.reminders || []).sort((a, b) => b.date.localeCompare(a.date));
      }
    });
  });
  // 14 khách tiềm năng (chưa mua).
  const prefixes = ["Nhà hàng Mẫu", "Quán Mẫu", "Cửa hàng Mẫu", "Bếp ăn Mẫu", "Quầy Mẫu"];
  const groups = { "Nhà hàng Mẫu": "restaurant", "Quán Mẫu": "restaurant", "Cửa hàng Mẫu": "shop", "Bếp ăn Mẫu": "agent", "Quầy Mẫu": "market" };
  const words = ["Rạng Đông", "Biển Bạc", "Cánh Buồm", "Phố Cổ", "Hải Đăng", "Trăng Non", "Gió Nam", "Thuyền Rồng", "Đảo Ngọc", "Sóng Xanh", "Mỏ Neo", "Cát Trắng", "Bến Cá", "Sao Mai"];
  const sources = ["shop", "facebook", "zalo", "referral", "other"];
  const needs = ["Cần chả mực khoảng 5 kg/tuần (giả)", "Hỏi chả cá cho bếp ăn, 10 kg/tuần (giả)", "Muốn lấy ruốc và mắm bán lẻ (giả)", "Cần hàng cho mùa cưới (giả)", "Đang so giá với mối cũ (giả)"];
  const skus = ["CM-1", "CM-2", "CC-1", "RT-1", "MT"];
  words.forEach((w, i) => {
    const pre = pick(prefixes), n = i + 1;
    const c = { id: "KH-TN" + String(n).padStart(2, "0"), name: `${pre} ${w} (tiềm năng)`, group: groups[pre],
      phone: "0900 2" + String(n).padStart(2, "0") + " " + String(300 + n).slice(-3), area: "Khu " + "ABCDEFGH"[Math.floor(rnd() * 8)] + " (giả)",
      owner: pick(["Chủ", "Sales A", "Sales B"]), manualCycle: null, surchargeRate: null, payDays: null, deliveryPlace: null, promised: {}, hist: null,
      source: pick(sources), need: pick(needs), interest: pick(skus), reminders: [], firstContactOn: addDays(D.today, -(5 + Math.floor(rnd() * 40))) };
    if (c.source === "other") c.sourceNote = "Hội chợ ẩm thực (giả)";
    if (c.source === "referral") c.referredBy = pick(["KH-M01", "KH-M04", "KH-G010", "KH-G020"]);
    const r = rnd();
    if (r < 0.3) c.nextCallOn = null;                                   // mới thêm, chưa gọi lần nào
    else if (r < 0.6) c.nextCallOn = addDays(D.today, -Math.floor(rnd() * 3));   // đến ngày gọi lại
    else c.nextCallOn = addDays(D.today, 1 + Math.floor(rnd() * 10));          // hẹn gọi sau
    if (c.nextCallOn) {
      const r1 = rec("care", "care", addDays(D.today, -(4 + Math.floor(rnd() * 20))));
      if (!["c4", "c5", "c6"].includes(r1.resp)) { r1.resp = "c4"; r1.say = say("c4"); r1.note = notes.c4[0]; }
      r1.callOn = c.nextCallOn; r1.next = "Gửi bảng giá, gọi lại (giả)";
      c.reminders.push(r1);
    }
    // Hai khách đã báo không mua: chỉ đổi trạng thái, vẫn giữ trong danh sách.
    if (i === 3 || i === 9) {
      c.nextCallOn = null; c.leadStatus = "lost"; c.lostReason = i === 3 ? "Đã có mối quen, giá thấp hơn (giả)" : "Không hợp khẩu vị khách quán (giả)";
      c.reminders = [Object.assign(rec("care", "care", addDays(D.today, -6)), { outcome: "lost", lostReason: c.lostReason })];
    }
    D.customers.push(c);
  });
  // 8 chủ cỗ GIẢ (nhóm Cỗ/tiệc): đám sắp tới, vừa xong, xong 7 ngày, và chủ cỗ cũ để thử nhắc trước mùa cỗ.
  const ev = [
    { name: "Đám cưới Mẫu nhà chị Hoa", event: 2, booked: true },      // trước đám
    { name: "Đám cưới Mẫu nhà anh Bình", event: -1 },                   // sau đám 1 ngày
    { name: "Mừng thọ Mẫu nhà cụ Lâm", event: -7 },                     // xin giới thiệu
    { name: "Đám cưới Mẫu nhà anh Dũng", event: -80 },                  // chủ cỗ cũ
    { name: "Tân gia Mẫu nhà chị Mai", event: -150 },
    { name: "Đám cưới Mẫu nhà anh Quân", event: -260 },
    { name: "Giỗ họ Mẫu nhà ông Thành", event: -320 },
    { name: "Đám cưới Mẫu nhà chị Yến", event: -40 }
  ];
  ev.forEach((e, i) => {
    const n = i + 1, date = addDays(D.today, e.event);
    const c = { id: "KH-CT" + String(n).padStart(2, "0"), name: e.name + " (giả)", group: "event", phone: "0900 3" + String(n).padStart(2, "0") + " " + String(500 + n).slice(-3),
      area: "Xã " + "ABCDEF"[i % 6] + " (giả)", owner: "Chủ", manualCycle: null, surchargeRate: null, payDays: null, deliveryPlace: "Nhà văn hóa thôn (giả)", promised: {},
      eventDate: date, source: i % 3 === 0 ? "referral" : pick(["shop", "zalo", "facebook"]), need: "Cỗ khoảng " + (20 + i * 5) + " mâm (giả)", interest: "CM-1", reminders: [],
      firstContactOn: addDays(date, -20) };
    c.hist = e.booked ? { sku: "CM-1", qty: 20, n: 0, cycle: 0, unpaid: 0, pending: true, pendingDate: date, pendingQty: 25 }
      : { sku: "CM-1", qty: 15 + i * 3, n: 1, cycle: 0, unpaid: 0, anchor: date };
    if (c.source === "referral") c.referredBy = i === 0 ? "KH-CT04" : i === 3 ? "KH-M05" : "KH-CT02";
    // Các mốc đã gọi (giả): mốc trước đám và sau đám của các đám cũ.
    if (e.event < 0) c.reminders.push(Object.assign(rec("care", "care", addDays(date, -3)), { step: "before", eventOn: date, resp: "c6", say: say("c6"), note: "Chốt thực đơn, số mâm, giờ giao (giả)" }));
    if (e.event <= -7) {
      ["after"].forEach(k => c.reminders.push(Object.assign(rec("care", "care", addDays(date, k === "before" ? -3 : 1)), { step: k, eventOn: date })));
      if (e.event <= -40) c.reminders.push(Object.assign(rec("care", "care", addDays(date, 7)), { step: "referral", eventOn: date, resp: "c1", say: say("c1"), note: "Hứa giới thiệu cho họ hàng (giả)" }));
    }
    if (n === 6) c.reminders.push(Object.assign(rec("care", "care", "2026-12-02"), { step: "season-2026", resp: "c6", say: say("c6"), note: "Nhà có đám cưới con út tháng tới (giả)" }));
    c.reminders.sort((a, b) => b.date.localeCompare(a.date));
    D.customers.push(c);
  });
  // Ai giới thiệu ai (giả): vài khách quen do chủ cỗ giới thiệu.
  ["KH-G005", "KH-G015", "KH-G025"].forEach((id, i) => { const c = D.customers.find(x => x.id === id); if (c) { c.source = "referral"; c.referredBy = ["KH-CT02", "KH-CT04", "KH-CT04"][i]; } });
  // v5.4: thêm khách tiềm năng GIẢ thuộc nhóm Chợ hải sản, Cỗ/tiệc, Khách lẻ, Nhà hàng (đều chưa mua).
  const more = [
    { name: "Quầy hải sản Mẫu cô Lan", group: "market", job: "Bán quầy hải sản ở chợ", source: "shop", need: "Lấy chả mực loại chợ khoảng 3 kg/ngày (giả)", sku: "CM-1", call: 0, resp: "c4", note: "Hỏi giá sỉ loại dành cho chợ (giả)", ch: "shop", ago: 3 },
    { name: "Sạp cá Mẫu anh Tư", group: "market", job: "Bán cá và hải sản tươi", source: "referral", ref: "KH-M02", need: "Muốn bán thêm chả cá (giả)", sku: "CC-1", call: 2, resp: "c6", note: "Hẹn mang hàng mẫu ra sạp sáng thứ bảy (giả)", ch: "call", ago: 5 },
    { name: "Quầy hải sản Mẫu chị Thu", group: "market", job: "Bán hải sản khô", source: "zalo", need: "Mực khô, tôm nõn (giả)", sku: "RT-1", call: -1, resp: "c4", note: "Gửi ảnh hàng qua Zalo, chờ báo giá (giả)", ch: "zalo", ago: 8 },
    { name: "Sạp chả Mẫu bà Hạnh", group: "market", job: "Bán chả, giò ở chợ", source: "facebook", need: "So giá với mối cũ (giả)", sku: "CM-2", call: null, ch: null },
    { name: "Đám cưới Mẫu nhà anh Khoa", group: "event", job: "Gia đình tổ chức cưới", source: "referral", ref: "KH-CT02", need: "Cỗ khoảng 40 mâm (giả)", sku: "CM-1", call: 1, resp: "c4", note: "Hỏi giá theo mâm, nhà làm cỗ tự nấu (giả)", ch: "call", ago: 2, event: 45 },
    { name: "Đám cưới Mẫu nhà chị Ngọc", group: "event", job: "Gia đình tổ chức cưới", source: "facebook", need: "Cỗ khoảng 30 mâm (giả)", sku: "CM-1", call: 4, resp: "c5", note: "Chưa chốt ngày, tháng sau gọi lại (giả)", ch: "facebook", ago: 6, event: 70 },
    { name: "Bếp cỗ Mẫu ông Hòa", group: "event", job: "Nhận nấu cỗ thuê", source: "shop", need: "Nấu cỗ cưới cả mùa, cần mối chả mực ổn định (giả)", sku: "CM-1", call: 0, resp: "c6", note: "Muốn nếm thử trước khi giới thiệu cho chủ nhà (giả)", ch: "shop", ago: 4 },
    { name: "Chị Mẫu Phương (khách lẻ)", group: "retail", job: "Nhân viên văn phòng, mua làm quà", source: "facebook", need: "Mua 2 kg làm quà Tết (giả)", sku: "CM-1", call: 3, resp: "c4", note: "Hỏi phí ship ra Hà Nội (giả)", ch: "facebook", ago: 1 },
    { name: "Anh Mẫu Tuấn (khách lẻ)", group: "retail", job: "Giáo viên", source: "other", note2: "Thấy trên website (giả)", need: "Mua dùng trong nhà (giả)", sku: "CC-1", call: null, ch: null },
    { name: "Nhà hàng Mẫu Vịnh Xanh (tiềm năng)", group: "restaurant", job: "Chủ nhà hàng hải sản", source: "zalo", need: "Món chả mực cho khách du lịch, 8 kg/tuần (giả)", sku: "CM-2", call: -2, resp: "c4", note: "Hỏi điều kiện công nợ 15 ngày (giả)", ch: "zalo", ago: 9 }
  ];
  const tn = D.customers.filter(c => c.id.startsWith("KH-TN")).length;
  more.forEach((m, i) => {
    const n = tn + i + 1;
    const c = { id: "KH-TN" + String(n).padStart(2, "0"), name: m.name, group: m.group, phone: "0900 4" + String(n).padStart(2, "0") + " " + String(700 + n).slice(-3),
      area: (m.group === "event" ? "Xã " : m.group === "market" ? "Chợ " : "Khu ") + "MNPQRS"[i % 6] + " (giả)", owner: ["Chủ", "Sales A", "Sales B"][i % 3], manualCycle: null, surchargeRate: null, payDays: null,
      deliveryPlace: null, promised: {}, hist: null, source: m.source, need: m.need, interest: m.sku, reminders: [], job: m.job,
      firstContactOn: addDays(D.today, -((m.ago || 2) + 3)), nextCallOn: m.call === null ? null : addDays(D.today, m.call) };
    if (m.ref) c.referredBy = m.ref;
    if (m.note2) c.sourceNote = m.note2;
    if (m.event) c.eventDate = addDays(D.today, m.event);
    if (m.resp) c.reminders.push({ date: addDays(D.today, -m.ago), hm: "09:" + String(10 + i).padStart(2, "0"), kind: "care", channel: m.ch, resp: m.resp, say: say(m.resp), note: m.note,
      next: "Gửi bảng giá, gọi lại (giả)", callOn: c.nextCallOn, by: c.owner });
    D.customers.push(c);
  });
  // v5.4: địa chỉ và nghề nghiệp (giả) cho khách tiềm năng và chủ cỗ.
  const jobs = { restaurant: "Chủ nhà hàng", market: "Bán quầy hải sản ở chợ", shop: "Chủ cửa hàng đặc sản", agent: "Quản lý bếp ăn", event: "Gia đình tổ chức cỗ", retail: "Khách mua dùng trong nhà" };
  const streets = ["Mẫu Một", "Mẫu Hai", "Mẫu Ba", "Mẫu Bốn", "Mẫu Năm", "Mẫu Sáu"];
  D.customers.filter(c => c.firstContactOn).forEach((c, i) => {
    if (!c.job) c.job = jobs[c.group] || null;
    if (!c.address) c.address = c.group === "event" ? `Thôn ${streets[i % 6]}, ${c.area}` : `Số ${10 + i * 3} đường ${streets[i % 6]}, ${c.area}`;
  });
  // Một khách chưa ghi nghề nghiệp, để thử hiện N/A.
  const noJob = D.customers.find(c => c.id === "KH-TN14"); if (noJob) noJob.job = null;
})();
