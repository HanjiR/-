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
