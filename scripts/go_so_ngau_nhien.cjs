// Bài NGẪU NHIÊN có hạt giống cố định của bộ thu_go_so_nhap_don (30/12/2026): trộn các thao tác lúc đang chờ 600 ms và lúc đang hỏi khoản chi phí (C05, C07, C09, C10, C12, C13).
// Chạy riêng: CA=R/ bash scripts/thu_go_so_nhap_don.sh · nhiều hạt hơn: HAT=1-200. Ca trượt thì in đủ các bước, chạy lại bằng CA="R/hạt 7/" HAT=7-7. IN=1: in các bước của từng hạt.
// Lệnh ghi được đếm khi máy chủ xử lý xong, nên chỗ phải "0 lệnh ghi" thì không làm chậm máy chủ (tre 0): chậm mà đếm sớm là đếm sót.
// So với một MÔ HÌNH riêng, tính tay ở đây, không gọi hàm nào của app: tổng = kg x giá - chiết khấu + thu thêm. "biet" là số trả ngay tự điền mà app đã cho người dùng thấy lần cuối:
//   lúc hỏi, lúc báo, lúc bật Trả ngay (Quay lại không tính, C14); ở bước Lưu thì cả lúc bấm chỗ khác sau khi hết giờ chờ (quy tắc C05). Luật: số tự điền khác "biet" thì phải dừng, báo, 0 lệnh ghi; nhấn sớm không
//   bao giờ ghi; xong thì đúng một đơn, tối đa một khoản thu đúng số, một chi phí.
module.exports = async ({ ok, bang, cho, nghi, thay, dung, ghi, tre, sau }) => {
  const { t, db, TRONG, loi, tenGhi, chuTien, ghiNhan, dauTien, chayC, batTra } = sau, LUU = "#save-order", KEM = "#exp-ask-yes", TRA = "#paid-amount";
  const [tu, den] = (process.env.HAT || "1-24").split("-").map(Number);
  // Hai kiểu cùng một mô hình: "hạt" như cũ (các bước của từng hạt giữ nguyên), "quay" có thêm nút Quay lại (C14, dùng dãy ngẫu nhiên riêng).
  for (const kieu of ["hạt", "quay"]) for (let hat = tu; hat <= den; hat++) await chayC(`R/${kieu} ${hat}/`, async () => {
    let b = hat * 40503 % 65521; const quay = p => kieu === "quay" && (b = b * 75 % 65537) / 65537 < p;
    let a = hat * 2654435761 >>> 0; const rnd = () => { a = a + 0x6D2B79F5 >>> 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }, chon = xs => xs[Math.floor(rnd() * xs.length)];
    const s = { kg: 1, gia: 100000, ck: 0, bp: 0, tra: chon(["tat", "tat", "tat", "auto", "auto", "tay"]), tay: 50000, phi: rnd() < .8, phiXong: false }, buoc = [], ghiBuoc = x => buoc.push(x);
    const tong = () => { const h = Math.round(s.kg * s.gia) - s.ck; return h + Math.round(h * s.bp / 10000); }; let biet = 100000, o = "";   // o: ô chữ đang có con trỏ
    const k = await dung({ bp: 0, lan: 1, tra: s.tra === "tat" ? null : s.tra === "tay" ? "50000" : undefined }); ghiBuoc(`${s.tra}${s.phi ? ", chi phí 12.000" : ""}`);
    const loiGi = () => [buoc.join(" > "), tenGhi()], dangHoi = () => thay(KEM);
    // Đổi đơn. hoi: đang hỏi chi phí, mốc chỉ đổi khi bật tắt Trả ngay.
    const go = async (ten, sel, c, dat, hoi) => { if (!hoi && o !== sel) biet = tong(); o = sel; await t.go(sel, c); dat(); ghiBuoc(`${ten} ${c}`); };
    const bam = async (ten, sel, dat, hoi) => { o = ""; await t.bam(sel); dat(); if (!hoi) biet = tong(); ghiBuoc(ten); };
    const DOI = {
      them: h => bam("nút sản phẩm", '#product-buttons [data-sku="G-1"]', () => { s.kg += 1; }, h), cong: h => bam("nút +", '[data-step="0"]:not([data-d^="-"])', () => { s.kg += .5; }, h),
      kg: h => { const c = chon(["1", "2", "3", "1,5", "4.5"]); return go("số lượng", '[data-qty="0"]', c, () => { s.kg = Number(c.replace(",", ".")); }, h); }, gia: h => { const c = chon(["100000", "120000", "90000"]); return go("giá", '[data-price="0"]', c, () => { s.gia = Number(c); }, h); },
      ck: h => { const c = chon(["10000", "20000"]); return go("chiết khấu", "#order-discount", c, () => { s.ck = Number(c); }, h); }, bp: h => { const c = chon(["0", "4,5", "10"]); return go("thu thêm", "#surcharge-rate", c, () => { s.bp = { 0: 0, "4,5": 450, 10: 1000 }[c]; }, h); },
      tra: async () => { o = ""; if (s.tra === "tat") { await batTra(); s.tra = "auto"; } else { await t.bam("#paid-now"); s.tra = "tat"; } biet = tong(); ghiBuoc("Trả ngay: " + s.tra); },
      tay: async h => { if (s.tra === "tat") return; const c = chon(["30000", "50000"]); await go("trả ngay gõ tay", TRA, c, () => { s.tra = "tay"; s.tay = Number(c); }, h); },
    };
    if (s.phi) { await t.go("#exp-amount", "12000"); biet = tong(); o = "#exp-amount"; } else await DOI.kg(false);
    const ghiDuoc = () => s.tra === "auto" && biet !== tong() ? "dung" : s.phi && !s.phiXong ? "hoi" : "ghi";
    let nut = LUU, xong = false;
    const doiThem = async h => { for (let i = (h && s.tra === "tat" ? 2 : 1) + Math.floor(rnd() * 3); i > 0; i--) await DOI[h && s.tra === "tat" && rnd() < .75 ? "tra" : chon(["them", "them", "them", "cong", "cong", "kg", "gia", "ck", "bp", "tra", "tra", "tay"])](h); await nghi(60); };
    for (let vong = 0; vong < 9 && !xong; vong++) {
      // Một lần bấm đàng hoàng (hoặc bấm đúp): mô hình nói phải dừng, phải hỏi, hay phải ghi.
      const dup = rnd() < .3, hoi = nut === KEM; let mong = hoi ? (s.tra === "auto" && biet !== tong() ? "dung" : "ghi") : ghiDuoc(); const phiGhi = s.phi && (s.phiXong || hoi); await ghiNhan(); tre(mong === "ghi" ? 250 : 0); ghiBuoc(`${dup ? "bấm đúp" : "bấm"} ${hoi ? "Ghi kèm" : "Lưu"} (${mong})`);
      if (dup) await t.dup(nut, 60); else await t.bam(nut); if (hoi) s.phiXong = true;
      if (mong === "ghi") { await cho(() => thay("#saved"), "lưu xong").catch(async e => { ok("phải ghi mà không ghi", false, [...loiGi(), await loi()]); throw e; }); xong = true; const T = tong(), thu = s.tra === "auto" ? [T] : s.tra === "tay" ? [s.tay] : []; bang(`PostgreSQL: ${buoc.join(" > ")}`, await db(k.kh), { don: 1, thu, phi: phiGhi ? [12000] : [], no: T - (thu[0] || 0) }); break; }
      await nghi(120); const l = await loi(), h = await dangHoi();
      ok(mong === "dung" ? "phải dừng, báo số mới, 0 lệnh ghi" : "phải hỏi khoản chi phí, 0 lệnh ghi", !ghi.length && (mong === "dung" ? l.includes(chuTien(tong())) && !h : h), [...loiGi(), l]); if (ghi.length || (mong === "hoi") !== h) return;
      biet = tong(); o = ""; nut = h ? KEM : LUU;
      // Nhấn giữ ngay trong lúc chờ, xen phím, thả sau khi hết giờ: không bao giờ ghi.
      if (rnd() < (h ? .45 : .9)) {
        const phim = !h && rnd() < .9 && await t.js('return document.activeElement.id==="save-order"'), xen = [chon(["Meta", "Meta", "Shift", ""]), chon(["Meta", "Control", ""])], go1 = async p => { if (p) { await t.phimXuong(p); await nghi(20); await t.phimLen(p); } }; ghiBuoc(`giữ sớm ${phim ? "phím cách" : "nút"}, xen ${xen.join("/") || "không"}`);
        if (phim) await t.phimXuong(" "); else await t.nhan(nut); await go1(xen[0]); await nghi(720); await go1(xen[1]); if (phim) await t.phimLen(" "); else await t.tha(); await nghi(250); await dauTien(phim ? " " : ""); ok("nhấn sớm: 0 lệnh ghi", !ghi.length, loiGi()); if (ghi.length) return;
      }
      await nghi(750); ok("hết giờ chờ: vẫn 0 lệnh ghi", !ghi.length, loiGi()); if (ghi.length) return; if (rnd() < (h ? .85 : vong < 5 ? .6 : 0)) await doiThem(h);
      // Quay lại: không phải đồng ý, "biet" giữ nguyên số lúc hỏi (hoặc lúc bật Trả ngay trong khi hỏi). App tự đưa con trỏ về ô chi phí.
      if (h && vong < 5 && quay(.6)) { await t.bam("#exp-ask-no"); o = "#exp-amount"; nut = LUU; ghiBuoc("Quay lại"); await nghi(60); ok("Quay lại: 0 lệnh ghi, hết hỏi", !ghi.length && !await dangHoi(), loiGi()); if (quay(.4)) { await nghi(700); await doiThem(false); } }
    }
    if (process.env.IN) console.log(`${kieu} ${hat}: ${buoc.join(" > ")}`);
    ok("xong trong chín lần bấm, không báo hoài", xong, buoc.join(" > ")); if (!xong) bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); tre(0);
  });
  // Hai loại chuỗi thêm 31/12/2026, cùng số hạt. rnd riêng, mô hình tính tay.
  const rndOf = hat => { let a = (hat * 2654435761 ^ 0x5bd1e995) >>> 0; return () => { a = a + 0x6D2B79F5 >>> 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; };
  // "chờ": phím nhấn sớm (có hay không tự lặp) mất lúc thả hoặc còn giữ, rồi lần nhấn mới, rồi có thể chen một việc trong 700 ms (N08, N10, N12). Luật: chỉ ghi khi phím cũ im lặng và không chen gì.
  const { vua, toiNut, lapPhim, matTha, danhDau, ngheLap, cachLap, chenPhim, luuLai, motDon, DB8, MUON, cach } = sau.cho7;
  for (let hat = tu; hat <= den; hat++) await chayC(`R/chờ ${hat}/`, async () => {
    const rnd = rndOf(hat), chon = xs => xs[Math.floor(rnd() * xs.length)], nut = chon(["Lưu", "Ghi kèm"]), [cu, moi] = chon([[" ", "Enter"], ["Enter", " "]]), lap = rnd() < .7, ms = Math.round(50 + rnd() * 500), phimCu = chon(["mất", "mất", "mất", "thả lúc chờ", ...(lap ? ["lặp lúc chờ"] : [])]);
    const chen = phimCu === "mất" ? chon(["", "", "Escape", "Tab", "Shift+Tab", "Shift", "Meta", "đổi màn"]) : "", luc = Math.round(50 + rnd() * 550), ten = `${nut}, ${JSON.stringify(cu)}${lap ? " tự lặp" : ""}, ${phimCu}, nhấn ${JSON.stringify(moi)} sau ${ms} ms, chen ${chen || "không"} lúc ${luc} ms`; if (process.env.IN) console.log(`chờ ${hat}: ${ten}`);
    const k = await vua(nut); await ngheLap(); if (cu === "Enter") await danhDau(); await t.phimXuong(cu); await nghi(650); await toiNut(nut, moi); if (lap) for (let i = 0; i < 4; i++) { await nghi(33); await lapPhim(cu); }
    const a = Date.now(); if (phimCu === "mất") await matTha(cu); await nghi(Math.max(0, ms - (Date.now() - a))); if (moi === "Enter") await t.enter(); else await cach(); const b = Date.now(); if (lap && await cachLap(moi) < 45) { await dauTien(cu); throw new Error(MUON); }
    if (phimCu !== "mất" || chen) { await nghi(Math.max(0, luc - (Date.now() - b))); if (phimCu === "thả lúc chờ") await t.phimLen(cu); else if (phimCu === "lặp lúc chờ") { for (let i = 0; i < 24; i++) { await lapPhim(cu); await nghi(33); } } else if (chen === "đổi màn") { await t.bam('.tab[data-screen="customers"]'); await t.bam('.tab[data-screen="order"]'); } else await chenPhim(chen); 
      // Đo bằng giờ của sự kiện: việc chen vào (hay lúc thả phím cũ) phải tới trong 700 ms sau lần nhấn mới. Màn chuyển lâu không tính.
      const m = (await sau.doMoc()).moc, i = m.map(x => x[0] === "keydown" && x[1] === moi).lastIndexOf(true), y = m.slice(i + 1).find(x => x[0] === "pointerdown" || x[0] === "keydown" || (x[0] === "keyup" && x[1] === cu)); if (phimCu !== "lặp lúc chờ" && !(y && y[2] - m[i][2] < 690)) { await dauTien(cu); throw new Error(MUON); } }
    await nghi(1100); await dauTien(cu); if (phimCu === "lặp lúc chờ") await t.phimLen(cu);
    if (phimCu === "mất" && !chen) { await cho(() => thay("#saved"), "lưu xong").catch(() => 0); ok("phải ghi đúng một lần", motDon() === 1, [ten, ...tenGhi()]); bang(`PostgreSQL: ${ten}`, await db(k.kh), DB8[nut]); return; }
    ok("0 lệnh ghi", !ghi.length, [ten, ...tenGhi()]); bang(`PostgreSQL chưa có gì: ${ten}`, await db(k.kh), TRONG); if (!ghi.length) await luuLai(nut, k, DB8[nut]);
  });
  // "nền": đang hỏi chi phí, thu thêm nền 0 → 4,5% xen giữa một đến ba lần sửa đơn, đóng câu hỏi bằng một trong bốn cách (N11). Số cũ luôn là 100.000 đã hiện lúc hỏi.
  const { voiNen, DONG11, luuXong } = sau.nen11;
  for (let hat = tu; hat <= den; hat++) await chayC(`R/nền ${hat}/`, () => voiNen({}, async (k, nen) => {
    const rnd = rndOf(hat + 7777), chon = xs => xs[Math.floor(rnd() * xs.length)], s = { kg: 1, gia: 100000, ck: 0 }, buoc = [], n = 1 + Math.floor(rnd() * 3), viTri = Math.floor(rnd() * (n + 1));
    const SUA = { them: async () => { await t.bam('#product-buttons [data-sku="G-1"]'); s.kg += 1; }, cong: async () => { await t.bam('[data-step="0"]:not([data-d^="-"])'); s.kg += .5; }, kg: async () => { const c = chon(["2", "3", "1,5"]); await t.go('[data-qty="0"]', c); s.kg = Number(c.replace(",", ".")); }, gia: async () => { const c = chon([120000, 90000]); await t.go('[data-price="0"]', String(c)); s.gia = c; }, ck: async () => { const c = chon([10000, 20000]); await t.go("#order-discount", String(c)); s.ck = c; } };
    await sau.hoi(k); for (let i = 0; i <= n; i++) { if (i === viTri) { await nghi(60); await nen(); buoc.push("nền 4,5%"); } if (i < n) { const x = chon(Object.keys(SUA)); await SUA[x](); buoc.push(`${x} (${s.kg} x ${s.gia} - ${s.ck})`); } }
    const cachDong = chon(Object.keys(DONG11)), dongY = rnd() < .5, h = Math.round(s.kg * s.gia) - s.ck, T = h + Math.round(h * 450 / 10000), [dong, phi] = DONG11[cachDong], ten = [...buoc, cachDong, dongY ? "đồng ý" : "gõ 50.000"].join(" > "); if (process.env.IN) console.log(`nền ${hat}: ${ten}`);
    await nghi(60); await dong(); await nghi(400); const l = await loi(); ok("dừng, báo đúng 100.000 và số mới, 0 lệnh ghi", !ghi.length && JSON.stringify(l.match(/\d{1,3}(\.\d{3})+/g)) === JSON.stringify(["100.000", chuTien(T)]), [ten, T, l, ...tenGhi()]); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
    await nghi(400); if (!dongY) await t.go(TRA, "50000"); ok("không báo lần nữa", await luuXong() === 0, [ten, await loi()]); const thu = dongY ? T : 50000; bang(`PostgreSQL: ${ten}`, await db(k.kh), { don: 1, thu: [thu], phi: [phi], no: T - thu });
  }));
};
