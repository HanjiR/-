// Phần "sáu lỗi Codex soát 330aadd" của bộ cố định thu_go_so_nhap_don (29/12/2026): C09, C10, C11, N03, N04, N05; và bốn lỗi Codex soát b039c18 (30/12/2026): C12, C13, N06, N07; và ba mục soát f011240 (30/12/2026): N08, N09, C14 (Quay lại). Không chạy riêng: bash scripts/thu_go_so_nhap_don.sh (CA=S/).
// Gõ, dán, giữ chuột, giữ phím, chạm cảm ứng đều là thao tác thật của trình duyệt, không gán thẳng vào ô. Số kỳ vọng TÍNH TAY, so tới PostgreSQL.
const crypto = require("crypto");
module.exports = async ({ t: t0, m, chay, ok, bang, q, U, cho, nghi, chu, hien, thay, dung, soat, ghi, BA, loiMay, khac }) => {
  const SL = '[data-qty="0"]', GIA = '[data-price="0"]', TRA = "#paid-amount", PHI = "#exp-amount", LUU = "#save-order", KEM = "#exp-ask-yes", TL = "#surcharge-rate", CK = "#order-discount", { go, lap, vao, baoO, moCd, caiDat, CD, traVe } = khac;
  const loi = () => chu("#save-error"), tenGhi0 = () => ghi.map(g => `${g.ten} ${g.pt} ${g.status}`), xong = () => cho(() => thay("#saved"), "lưu xong"), chuTien = x => String(x).replace(/\B(?=(\d{3})+$)/g, ".");
  // N09 (30/12/2026): phải đo đúng lần NHẤN GIỮ đang kiểm, không phải lần nhấn đầu tiên sau lời báo (đó có thể là cú thứ hai của bấm đúp). Tay lái dưới đây tự đánh dấu ngay
  // trước lần nhấn giữ đầu tiên sau ghiNhan(); nhấn kiểu khác (bam) thì gọi danhDau(). Thời điểm lấy từ sự kiện. Lỗi nào cũng in đủ mốc: [loại, phím hoặc con trỏ, ms sau lời báo].
  let daDanhDau = true, lanDo = null;
  const ghiNhan = async () => { await t0.js(`window.nhanLuc=[];window.baoLuc=null;window.nhanTu=null;if(!window.daNghe){window.daNghe=1;const g=id=>document.getElementById(id);new MutationObserver(()=>{if(window.baoLuc===null&&(!g("save-error").hidden||!g("exp-ask").hidden))window.baoLuc=performance.now()}).observe(g("save-bar"),{subtree:true,attributes:true,childList:true});const f=e=>{if(!e.repeat)nhanLuc.push([e.type,e.key||e.pointerType||"",e.timeStamp>0?Math.min(e.timeStamp,performance.now()):performance.now()])};for(const n of ["pointerdown","keydown","pointerup","keyup","click"])addEventListener(n,f,true)}`); daDanhDau = false; lanDo = null; };
  const danhDau = async () => { if (daDanhDau) return; daDanhDau = true; await t0.js("window.nhanTu=window.nhanLuc.length"); };
  const t = { ...t0, nhan: async (...a) => { await danhDau(); return t0.nhan(...a); }, phimXuong: async (...a) => { if (a[0] === " ") await danhDau(); return t0.phimXuong(...a); }, phai: t0.phai && (async (...a) => { await danhDau(); return t0.phai(...a); }) };
  const doMoc = async () => { lanDo = await t0.js('return {tu:window.nhanTu,moc:window.nhanLuc.map(x=>[x[0],x[1],window.baoLuc===null?null:Math.round(x[2]-window.baoLuc)])}'); return lanDo; };
  const tenGhi = () => lanDo ? [...tenGhi0(), `mốc (đo từ lần thứ ${lanDo.tu}): ${JSON.stringify(lanDo.moc)}`] : tenGhi0();
  // Trong PostgreSQL của khách này: số đơn, tổng đơn đã giao, các khoản thu, các chi phí, công nợ.
  const db = async kh => JSON.parse(await q(`select json_build_object('don', (select count(*) from public.orders where customer_id = '${kh}'), 'thu', (select coalesce(json_agg(amount order by created_at), '[]') from public.payments where customer_id = '${kh}'),
    'phi', (select coalesce(json_agg(x.amount), '[]') from public.order_expenses x join public.orders o on o.id = x.order_id where o.customer_id = '${kh}'), 'no', (select coalesce(sum(total_outstanding), 0) from public.receivable_balances where customer_id = '${kh}'))`));
  const TRONG = { don: 0, thu: [], phi: [], no: 0 };
  // [C09
  // Codex: 1 kg x 100.000, Trả ngay tự điền 100.000, gõ chi phí 12.000, Lưu; đang hỏi thì đổi đơn rồi bấm "Ghi kèm": phải dừng, báo số cũ và mới.
  const hoi = async k => { await t.go(PHI, "12000"); await t.bam(LUU); await cho(() => thay("#exp-ask"), "câu hỏi chi phí"); await nghi(750); return k; };
  const DOI = {   // cách đổi, số khác BA sau khi đổi: vốn 60.000/kg, chi phí 12.000
    "số lượng": [() => t.go(SL, "3"), {}],
    "đơn giá": [() => t.go(GIA, "300000"), { kg: 1, gia: 300000, lai: 240000 }],
    "chiết khấu": [() => t.go(CK, "20000"), { kg: 1, tien: 100000, hang: 80000, tong: 80000, ck: 20000, lai: 20000 }],
    "bấm thêm hàng": [() => t.bam('#product-buttons [data-sku="G-1"]'), { kg: 2, tien: 200000, hang: 200000, tong: 200000, lai: 80000 }],
    "bấm nút +": [async () => { await t.bam('[data-step="0"]:not([data-d^="-"])'); await t.bam('[data-step="0"]:not([data-d^="-"])'); }, { kg: 2, tien: 200000, hang: 200000, tong: 200000, lai: 80000 }],
  };
  for (const [ten, [doi, so]] of Object.entries(DOI)) for (const sau of [`nhập lại ${so.ck ? "50.000" : "100.000"}`, "đồng ý số mới"]) await chay(`S/C09/${ten}/${sau}`, async () => {
    const k = await dung({ bp: 0, lan: 1 }), d = Object.assign({}, BA, so, { phi: 12000 }); await hoi(k); await doi(); await nghi(60); ok("vẫn đang hỏi khoản chi phí", await thay(KEM)); await t.bam(KEM); await nghi(400);
    const l = await loi(); ok(`bấm Ghi kèm: dừng, báo 100.000 thành ${chuTien(d.tong)}, 0 lệnh ghi`, !ghi.length && l.includes("100.000") && l.includes(chuTien(d.tong)) && /Chưa lưu gì/.test(l) && await hien(TRA) === chuTien(d.tong), [tenGhi(), l]);
    bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
    const tra = sau === "đồng ý số mới" ? d.tong : so.ck ? 50000 : 100000; await nghi(400); if (tra !== d.tong) await t.go(TRA, String(tra)); await t.bam(LUU); await xong(); await soat(k, Object.assign(d, { tra, no: d.tong - tra }));
  });
  for (const ms of [60, 300]) await chay(`S/C09/bấm đúp Ghi kèm ${ms}ms`, async () => {
    const k = await dung({ bp: 0, lan: 1 }); await hoi(k); await t.go(SL, "3"); await t.dup(KEM, ms); await nghi(400); const l = await loi(); ok("dừng, báo 100.000 thành 300.000, 0 lệnh ghi", !ghi.length && l.includes("100.000") && l.includes("300.000"), [tenGhi(), l]); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
    await nghi(400); await t.go(TRA, "100000"); await t.bam(LUU); await xong(); await soat(k, Object.assign({}, BA, { phi: 12000, lai: 108000, tra: 100000, no: 200000 }));
  });
  await chay("S/C09/không đổi gì", async () => { const k = await dung({ bp: 0, lan: 1 }); await hoi(k); await t.bam(KEM); await xong(); bang("một lần bấm là ghi: một đơn, thu 100.000, một chi phí", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 0 }); });
  await chay("S/C09/gõ tay số trả", async () => { const k = await dung({ bp: 0, lan: 1, tra: "100000" }); await hoi(k); await t.go(SL, "3"); await t.bam(KEM); await xong(); bang("số gõ tay giữ nguyên, không dừng thừa: thu 100.000, nợ 200.000", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 200000 }); });
  // Tải lại nền: lưu Cài đặt (thu thêm 0 → 4,5%) còn treo, sang Nhập đơn, tới lúc đang hỏi thì mới xong và tải lại. 100.000 → 104.500.
  await chay("S/C09/tải lại nền", async () => { const goc = await caiDat(); let nha; try {
    await q("update public.settings set default_surcharge_bp = 0 where id = 1"); const k = await dung({ bp: "null", lan: 1 }); loiMay.giu = new Promise(r => { nha = r; });
    await t.bam('.tab[data-screen="report"]'); await t.bam('[data-go="settings"]'); await cho(() => thay("#s-rate"), "Cài đặt"); await t.go("#s-rate", "4,5"); await t.bam('[data-sset="money"]'); await nghi(200); ghi.length = 0; await t.bam('.tab[data-screen="order"]'); await hoi(k); nha(); loiMay.giu = null;
    await cho(async () => /104\.500/.test(await chu("#grand-total")), "tổng mới sau tải lại"); ghi.length = 0; await nghi(200); await t.bam(await thay(KEM) ? KEM : LUU); await nghi(400); const l = await loi();
    ok("dừng, báo 100.000 thành 104.500, 0 lệnh ghi", !ghi.length && l.includes("100.000") && l.includes("104.500"), [tenGhi(), l]); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG);
    if (!ghi.length) { await nghi(700); await t.bam(LUU); await xong(); bang("đồng ý: một đơn, thu 104.500, một chi phí", await db(k.kh), { don: 1, thu: [104500], phi: [12000], no: 0 }); }
  } finally { if (nha) nha(); loiMay.giu = null; await traVe(goc); } });
  // 504: máy chủ ĐÃ ghi mà trả lời mất. Bấm lại, và gửi lại đúng nội dung cũ (mạng tự gửi lại), không sinh thêm dòng nào.
  for (const [buoc, dungDb] of [["orders", { don: 1, thu: [], phi: [], no: 0 }], ["order_expenses", { don: 1, thu: [], phi: [12000], no: 0 }], ["payments", { don: 1, thu: [100000], phi: [12000], no: 200000 }]]) await chay(`S/C09/504 ở ${buoc}`, async () => {
    const k = await dung({ bp: 0, lan: 1 }); await hoi(k); await t.go(SL, "3"); await t.bam(KEM); await nghi(700); ok("dừng trước đã", !ghi.length && /300\.000/.test(await loi()), tenGhi()); if (ghi.length) return;
    await t.go(TRA, "100000"); loiMay.mat = buoc; await t.bam(LUU); await cho(async () => ghi.some(g => g.ten === buoc && g.status === 504), "504"); await nghi(900); loiMay.mat = null;
    if (!await thay("#saved")) { ok("sau 504 nút Lưu khóa", await t.js('return document.getElementById("save-order").disabled')); await t.js('document.getElementById("save-order").click()'); await nghi(300); }
    bang("PostgreSQL: không trùng", await db(k.kh), dungDb); const g = ghi.find(x => x.ten === buoc && x.status === 504);
    const lai = await t.js(`window.guiLai=null;fetch("https://mock.supabase.co/rest/v1/${buoc}",{method:"POST",headers:{"content-type":"application/json",prefer:"return=representation"},body:arguments[0]}).then(r=>{window.guiLai=r.status});return 1`, JSON.stringify(g.than)) && await cho(() => t.js("return window.guiLai"), "gửi lại");
    bang(`gửi lại y nguyên (máy chủ trả ${lai}): PostgreSQL vẫn vậy`, await db(k.kh), dungDb);
  });
  // C09]
  // [C10
  // Nhấn lúc còn trong 600 ms chờ, giữ quá 600 ms, xen một việc khác rồi mới thả: không bao giờ là đồng ý.
  // Đo đúng lúc nhấn cách lời báo bao nhiêu ms (không nhìn màu nút: hẹn giờ vẽ nút có thể trễ). Máy thử bận mà nhấn sau 600 ms thì đó là lần nhấn hợp lệ, không phải ca
  // cần thử: làm lại từ đầu, tối đa bốn lần, không tính là đạt; hết lượt thì báo CHƯA KIỂM ĐƯỢC và tính là trượt.
  // 560: chừa 40 ms cho khoảng lệch giữa lúc app bắt đầu chờ và lúc bài thấy lời báo.
  const MUON = "nhấn muộn", dauTien = async loai => { const { tu, moc } = await doMoc(), x = tu === null ? null : moc.slice(tu).find(y => loai ? y[0] === "keydown" && y[1] === loai : y[0] === "pointerdown"); if (x && x[2] >= 560) throw new Error(MUON); ok("lần nhấn giữ bắt đầu trong lúc chờ", !!x && x[2] !== null, tenGhi()); };
  const chayC = (ten, viec) => chay(ten, async () => { for (let i = 1; ; i++) try { return await viec(); } catch (e) { if (e.message !== MUON) throw e; const m = JSON.stringify((lanDo || await doMoc()).moc); if (i === 4) return ok("CHƯA KIỂM ĐƯỢC: máy bận, bốn lần đều nhấn sau 600 ms", false, m); console.log(`làm lại ${ten}: máy bận, nhấn sau 600 ms ${m}`); } });
  const TAY = t.cham ? "chạm" : "chuột";
  const XEN = { "không xen gì": [], Shift: ["Shift"], Ctrl: ["Control"], Alt: ["Alt"], Enter: ["Enter"], "Shift hai lần": ["Shift", "Shift"], "phím a": ["a"] };
  const NUT = { "Lưu": [LUU, { lan: 1, bp: 0 }, async () => { await t.go(SL, "3"); }, { don: 1, thu: [300000], phi: [], no: 0 }], "Ghi kèm": [KEM, { lan: 1, bp: 0 }, async () => { await t.go(PHI, "12000"); }, { don: 1, thu: [100000], phi: [12000], no: 0 }] };
  for (const [nut, [o, x, truoc, xongDb]] of Object.entries(NUT)) {
    // Dừng lần đầu rồi nhấn ngay trong lúc chờ. Trả khách của đơn.
    const san = async () => { const k = await dung(x); await truoc(); await ghiNhan(); await t.bam(LUU); return k; };
    const sach = async (k, ten) => { await nghi(300); await dauTien(); ok(`${ten}: 0 lệnh ghi`, !ghi.length, tenGhi()); bang(`${ten}: PostgreSQL chưa có gì`, await db(k.kh), TRONG); };
    const roiGhi = async k => { if (ghi.length) return; await nghi(700); await t.bam(o); await xong(); bang("bấm lại đàng hoàng: ghi đúng một lần", await db(k.kh), xongDb); };
    for (const [ten, phim] of Object.entries(XEN)) await chayC(`S/C10/${nut}/giữ ${TAY}/${ten}`, async () => { const k = await san(); await t.nhan(o); await nghi(750); for (const p of phim) { await t.phimXuong(p); await nghi(30); await t.phimLen(p); } await t.tha(); await sach(k, `giữ ${TAY}, ${ten}, thả`); await roiGhi(k); });
    await chayC(`S/C10/${nut}/giữ ${TAY}/rời nút rồi quay lại`, async () => { const k = await san(); await t.nhan(o); await nghi(500); await t.doi(o, 0, -260); await nghi(250); await t.phimXuong("Shift"); await t.phimLen("Shift"); await t.doi(o, 0, 0); await t.tha(); await sach(k, "rời nút, quay lại, thả"); await roiGhi(k); });
    await chayC(`S/C10/${nut}/giữ ${TAY}/thả ngoài nút`, async () => { const k = await san(); await t.nhan(o); await nghi(750); await t.doi(o, 0, -260); await t.tha(); await sach(k, "thả ngoài nút"); await roiGhi(k); });
    if (t.cham) await chayC(`S/C10/${nut}/pointercancel`, async () => { const k = await san(); await t.nhan(o); await nghi(750); await t.phimXuong("Shift"); await t.phimLen("Shift"); await t.huy(); await sach(k, "trình duyệt hủy lần chạm"); await nghi(700); await t.nhan(o); await t.huy(); await nghi(200); ok("chạm sau đó mà bị hủy: 0 lệnh ghi", !ghi.length, tenGhi()); await roiGhi(k); });
    if (t.cham) await chayC(`S/C10/${nut}/hai ngón`, async () => { const k = await san(); await t.nhan(o); await nghi(750); await t.nhan2(); await t.tha(); await sach(k, "giữ một ngón, ngón khác chạm chỗ trống"); await roiGhi(k); });
  }
  // Phím cách giữ trên nút Lưu (con trỏ tới nút bằng Tab): ô Trả ngay để trống thì tới nút vẫn còn phải báo.
  // Các ca trước tạo thêm sản phẩm giả nên màn có thể có hàng trăm nút phải đi qua.
  const denNut = async o => { const qua = []; for (let i = 0; i < 400; i++) { if (await t.js("return document.activeElement===document.querySelector(arguments[0])", o)) return true; qua.push(await t.js("const e=document.activeElement;return e.id||e.tagName+JSON.stringify(e.dataset)")); await t.tab(); } throw new Error("Tab không tới " + o + ": " + qua.join(" ")); };
  for (const [ten, phim] of Object.entries(XEN)) await chayC(`S/C10/Lưu/giữ phím cách/${ten}`, async () => {
    const k = await dung({ lan: 1, bp: 0 }); await t.xoa(TRA); await denNut(LUU); await ghiNhan(); await t.enter(); await nghi(120); ok("dừng, báo", !ghi.length && /100\.000/.test(await loi()), await loi()); await t.phimXuong(" "); await nghi(750); for (const p of phim) { await t.phimXuong(p); await nghi(30); await t.phimLen(p); } await t.phimLen(" "); await nghi(300);
    await dauTien(" "); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
    await nghi(700); await t.phimXuong(" "); await t.phimLen(" "); await xong(); bang("bấm phím cách lại: ghi một lần", await db(k.kh), { don: 1, thu: [100000], phi: [], no: 0 });
  });
  // Phím cách nhấn lúc nút Ghi kèm còn khóa, sáng rồi mới Tab tới nút, phím còn giữ (tự lặp), thả. WebDriver không tạo được phím tự lặp nên WebKit chưa chạy ca này.
  if (t.lap) await chayC("S/C10/Ghi kèm/giữ phím cách từ trước", async () => { const k = await dung({ lan: 1, bp: 0 }); await t.go(PHI, "12000"); await ghiNhan(); await t.bam(LUU); await nghi(80); await t.phimXuong(" "); await nghi(750); await cho(() => t.js("return !document.querySelector(arguments[0]).disabled", KEM), "nút Ghi kèm sáng"); await denNut(KEM); await t.phimXuong(" "); await nghi(60); await t.phimLen(" "); await nghi(300); await dauTien(" "); ok("0 lệnh ghi, vẫn đang hỏi", !ghi.length && await thay(KEM), tenGhi()); if (ghi.length) return;
    await nghi(700); await t.bam(KEM); await xong(); bang("bấm lại: ghi một lần", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 0 }); });
  // Nhấn giữ từ TRƯỚC khi có lời báo, phím Enter làm bật lời báo, rồi mới thả chuột.
  if (!t.cham) await chayC("S/C10/Lưu/nhấn trước lời báo", async () => { const k = await dung({ lan: 1, bp: 0 }); await t.xoa(TRA); await denNut(LUU); await t.nhan(LUU); await t.enter(); await nghi(750); ok("Enter làm bật lời báo", !ghi.length && /100\.000/.test(await loi()), await loi()); await t.tha(); await nghi(300); ok("thả chuột: 0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); });
  // Đổi đơn trong lúc đang giữ: lần nhấn của đơn cũ không lưu đơn mới.
  await chayC("S/C10/đổi đơn khi đang giữ", async () => {
    const b = await dung({ lan: 2, bp: 0, tra: null }); await t.bam(LUU); await xong(); const B1 = { don: 1, thu: [], phi: [], no: 200000 }; bang("khách B có sẵn một đơn nợ 200.000", await db(b.kh), B1); const a = await dung({ lan: 1, bp: 0 }); await t.go(SL, "3"); await ghiNhan(); await t.bam(LUU); await t.nhan(LUU);
    await t.js('document.querySelector(\'.tab[data-screen="customers"]\').click()'); await cho(() => t.js(`return !!document.querySelector('#customer-list [data-id="${b.kh}"]')`), "thẻ khách B"); await t.js(`document.querySelector('#customer-list [data-id="${b.kh}"]').click()`); await cho(() => t.js('return !!document.querySelector("#sheet [data-order]")'), "hồ sơ khách B"); await t.js('document.querySelector("#sheet [data-order]").click()'); await nghi(60); await t.js(`document.querySelector('#product-buttons [data-sku="G-1"]').click()`);
    await nghi(700); await t.phimXuong("Shift"); await t.phimLen("Shift"); await t.doi(LUU, 0, 0); await t.tha(); await nghi(300); await dauTien(); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("khách A, B: PostgreSQL không đổi", [await db(a.kh), await db(b.kh)], [TRONG, B1]); if (ghi.length) return;
    await nghi(700); await t.bam(LUU); await xong(); bang("bấm lại: chỉ khách B thêm một đơn 100.000", [await db(a.kh), await db(b.kh)], [TRONG, { don: 2, thu: [], phi: [], no: 300000 }]);
  });
  // C10]
  // [C11
  // Làm tròn tới 0,01%, đúng nửa thì lên: 1,005 → 1,01%; 4,515 → 4,52%; 0,285 → 0,29%; 1,0049 → 1,00%. Đơn 2 kg x 100.000: tiền thu thêm = 200.000 x tỉ lệ.
  const TRON = [["1,005", 101, 2020], ["4,515", 452, 9040], ["0,285", 29, 580], ["1,0049", 100, 2000]], donCua = kh => q(`select coalesce(json_agg(json_build_array(surcharge_bp, surcharge_total, grand_total)), '[]') from public.orders where customer_id = '${kh}'`).then(JSON.parse);
  for (const [c, bp, phu] of TRON) for (const cach of ["gõ", "dán"]) await chay(`S/C11/Nhập đơn/${cach} ${c}`, async () => {
    const k = await dung({ bp: 0, tra: null }); await go[cach](TL, c); bang("tiền thu thêm trên màn", await chu("#surcharge-total"), chuTien(phu) + " đ"); await t.bam(LUU); await xong(); bang("PostgreSQL: tỉ lệ, thu thêm, tổng", await donCua(k.kh), [[bp, phu, 200000 + phu]]); bang("công nợ", (await db(k.kh)).no, 200000 + phu); });
  for (const [o, cot] of Object.entries(CD)) for (const [c, v] of TRON) if (!(o === "#s-longago" && v < 100)) for (const cach of ["gõ", "dán"]) await chay(`S/C11/Cài đặt ${o}/${cach} ${c}`, async () => { const goc = await caiDat(); try {
    await moCd(); await go[cach](o, c); await t.bam('[data-sset="money"]'); await cho(async () => /Đã lưu/.test(await chu("#set-money")), "lưu xong"); bang("PostgreSQL: đúng ô đó đổi", await caiDat(), Object.assign({}, goc, { [cot]: v })); } finally { await traVe(goc); } });
  // C11]
  // [N03
  // Chữ mơ hồ hoặc sai thì nút −, + và nút sản phẩm không cộng trừ vào số cũ: giữ chữ, báo tại ô, 0 lệnh ghi.
  const BAM = { "nút +": '[data-step="0"]:not([data-d^="-"])', "nút −": '[data-step="0"][data-d^="-"]', "nút sản phẩm": '#product-buttons [data-sku="G-1"]' };
  for (const [ten, nut] of Object.entries(BAM)) for (const cach of ["gõ", "dán"]) for (const c of ["1.500", "1,2,3"]) await chay(`S/N03/${ten}/${cach} ${c}`, async () => {
    const k = await dung({ bp: 0, lan: 2, tra: null }); await go[cach](SL, c); await t.bam(nut); await nghi(80); const b = await baoO(SL); ok("giữ nguyên chữ, vẫn báo tại ô", await hien(SL) === c && b.includes(`"${c}"`), [await hien(SL), b]);
    await t.bam(LUU); await nghi(300); ok("Lưu: 0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
    // Viết lại cho rõ thì nút cộng lại như thường: 1,5 + 0,5 = 2; 1,5 − 0,5 = 1; nút sản phẩm 1,5 + 1 = 2,5 kg.
    await t.go(SL, "1,5"); await t.bam(nut); await nghi(80); await t.bam(LUU); await xong(); const kg = { "nút +": 2, "nút −": 1, "nút sản phẩm": 2.5 }[ten]; bang("viết 1,5 rồi bấm nút: công nợ", (await db(k.kh)).no, kg * 100000);
  });
  // N03]
  // [N04
  // Ô đang 1,234 (đã đọc được). Gõ hoặc dán 1.234: chữ người dùng nhập luôn phải kiểm, dù trùng số đơn đang giữ. 1,234 x 100.000 = 123.400.
  for (const cach of ["gõ", "dán"]) for (const roi of ["rời ô", "còn trong ô"]) await chay(`S/N04/${cach} 1.234/${roi}`, async () => {
    const k = await dung({ bp: 0, lan: 1, tra: null }); await t.go(SL, "1,234"); await t.bam("#delivery-place"); ok("1,234 đọc được", !await baoO(SL) && await chu("#grand-total") === "123.400 đ", await chu("#grand-total"));
    await go[cach](SL, "1.234"); if (roi === "rời ô") await t.bam("#delivery-place"); const b = await baoO(SL); ok("1.234: báo chưa rõ tại ô, giữ chữ", /1,234 hay 1234/.test(b) && await hien(SL) === "1.234", [b, await hien(SL)]);
    await t.bam(LUU); await nghi(300); ok("Lưu: 0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
    await t.go(SL, "1,234"); await t.bam(LUU); await xong(); bang("viết lại 1,234: công nợ", (await db(k.kh)).no, 123400);
  });
  // Số app tự điền từ đơn cũ (1,234 kg; 1.234.567 kg dài hơn sáu chữ số) không bị chặn: chỉ sửa đơn giá 90.000 rồi lưu.
  for (const [kg, chuKg, tien] of [[1.234, "1,234", 111060], [1234567, "1234567", 111111030000]]) await chay(`S/N04/đơn cũ ${chuKg}`, async () => {
    const k = await lap({ giao: false, kg }); await vao(k, "data-oedit"); ok("ô hiện số cũ, không báo", await hien('[data-oqty="0"]') === chuKg && !await baoO('[data-oqty="0"]'), [await hien('[data-oqty="0"]'), await baoO('[data-oqty="0"]')]);
    await t.go('[data-oprice="0"]', "90000"); await t.bam("#oform-save"); await cho(async () => !await thay("#oform"), "lưu xong", 60).catch(async () => ok("lưu xong", false, (await chu("#oform-body")).slice(0, 400)));
    bang("PostgreSQL: kg giữ nguyên, giá mới", JSON.parse(await q(`select json_build_array(qty_ordered::float8, unit_price, line_amount) from public.order_lines where id = '${k.l[0]}'`)), [kg, 90000, tien]);
  });
  // N04]
  // [N05
  // Quá 100% thì báo tại ô, giữ chữ, 0 lệnh ghi; không tự hạ xuống 100. Đúng 100 thì vẫn nhận.
  const QUA = ["101,5", "100,01", "100,001", "1000"];
  for (const cach of ["gõ", "dán"]) await chay(`S/N05/Nhập đơn/${cach}`, async () => {
    const k = await dung({ bp: 0, tra: null }); for (const c of QUA) { await go[cach](TL, c); const b = await baoO(TL); await t.bam(LUU); await nghi(250); ok(`${c}: báo tại ô khi nhập và khi Lưu, giữ chữ, 0 lệnh ghi`, /lớn hơn 100%/.test(b) && b.includes(`"${c}"`) && b === await baoO(TL) && await hien(TL) === c && !ghi.length, [b, await hien(TL), tenGhi()]); bang(`${c}: PostgreSQL chưa có gì`, await db(k.kh), TRONG); if (ghi.length) return; }
    await go[cach](TL, "100"); ok("100: hết báo", !await baoO(TL)); await t.bam(LUU); await xong(); bang("100%: PostgreSQL", await donCua(k.kh), [[10000, 200000, 400000]]); });
  for (const o of ["#s-rate", "#s-alert"]) for (const cach of ["gõ", "dán"]) await chay(`S/N05/Cài đặt ${o}/${cach}`, async () => { const goc = await caiDat(); try {
    await moCd(); for (const c of QUA) { await go[cach](o, c); const b = await baoO(o); await t.bam('[data-sset="money"]'); await nghi(250); ok(`${c}: báo tại ô, giữ chữ`, /lớn hơn 100%/.test(b) && await hien(o) === c, [b, await hien(o)]); bang(`${c}: PostgreSQL không đổi`, await caiDat(), goc); }
    await go[cach](o, "100"); await t.bam('[data-sset="money"]'); await cho(async () => /Đã lưu/.test(await chu("#set-money")), "lưu xong"); bang("100: PostgreSQL", await caiDat(), Object.assign({}, goc, { [CD[o]]: 10000 })); } finally { await traVe(goc); } });
  // N05]  // [C12
  // Lưu khi CHƯA bật Trả ngay, đang hỏi khoản chi phí mới bật (hiện 100.000), rồi đổi đơn, bấm Ghi kèm: phải dừng, báo số lúc bật và số mới.
  const batTra = async () => { await t.bam("#paid-now"); await t.bam('#paid-method [data-pm="cash"]'); }, CONG = '[data-step="0"]:not([data-d^="-"])', THEM = '#product-buttons [data-sku="G-1"]';
  const hoi12 = async (x = {}) => { const k = await dung({ bp: 0, lan: 1, tra: null, ...x }); if (x.hai) { await t.bam('#product-buttons [data-sku="G-2"]'); await t.go('[data-price="1"]', "50000"); } await hoi(k); await batTra(); ok("bật Trả ngay: app điền đủ tổng", await hien(TRA) === (x.hai ? "150.000" : "100.000"), await hien(TRA)); return k; };
  const dung12 = async (k, cu, moi, ten = "bấm Ghi kèm") => { await nghi(400); const l = await loi(); ok(`${ten}: dừng, báo ${cu} thành ${moi}, 0 lệnh ghi`, !ghi.length && l.includes(cu) && l.includes(moi) && /Chưa lưu gì/.test(l) && await hien(TRA) === moi, [tenGhi(), l]); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); return !ghi.length; };
  const DOI12 = { "nút sản phẩm": [() => t.bam(THEM), 200000], "nút +": [() => t.bam(CONG), 150000], "nút −": [() => t.bam('[data-step="0"][data-d^="-"]'), 50000], "gõ số lượng": [() => t.go(SL, "3"), 300000], "gõ giá": [() => t.go(GIA, "250000"), 250000], "gõ chiết khấu": [() => t.go(CK, "20000"), 80000], "gõ thu thêm": [() => t.go(TL, "4,5"), 104500], "bỏ một dòng": [() => t.bam('[data-remove="1"]'), 100000, { hai: true }] };
  for (const [ten, [doi, tong, x = {}]] of Object.entries(DOI12)) for (const sau of ["gõ lại số cũ", "đồng ý số mới"]) await chay(`S/C12/${ten}/${sau}`, async () => {
    const k = await hoi12(x), cu = x.hai ? 150000 : 100000; await doi(); await nghi(60); await t.bam(KEM); if (!await dung12(k, chuTien(cu), chuTien(tong))) return;
    await nghi(400); if (sau === "gõ lại số cũ") await t.go(TRA, String(Math.min(cu, tong) === tong ? tong - 10000 : cu)); await t.bam(LUU); await xong(); const thu = sau === "đồng ý số mới" ? tong : Math.min(cu, tong) === tong ? tong - 10000 : cu;
    bang(`thu ${thu}, nợ phần còn lại, chi phí một lần`, await db(k.kh), { don: 1, thu: [thu], phi: [12000], no: tong - thu });
  });
  const denKem = async () => { await cho(() => t.js("return !document.querySelector(arguments[0]).disabled", KEM), "nút Ghi kèm sáng"); await denNut(KEM); };   // nút còn khóa thì Tab bỏ qua nó
  for (const [ten, bam] of Object.entries({ "bấm đúp 60ms": () => t.dup(KEM, 60), "bấm đúp 300ms": () => t.dup(KEM, 300), Enter: async () => { await denKem(); await t.enter(); }, "phím cách": async () => { await denKem(); await t.phimXuong(" "); await t.phimLen(" "); } })) await chay(`S/C12/${ten}`, async () => {
    const k = await hoi12(); await t.bam(THEM); await nghi(60); await bam(); if (!await dung12(k, "100.000", "200.000", ten)) return; await nghi(400); await t.bam(LUU); await xong(); bang("bấm lại một lần là ghi, không báo hoài", await db(k.kh), { don: 1, thu: [200000], phi: [12000], no: 0 }); });
  await chay("S/C12/tắt rồi bật lại", async () => { const k = await hoi12(); await t.bam(THEM); await t.bam("#paid-now"); await batTra(); ok("bật lại: 200.000", await hien(TRA) === "200.000", await hien(TRA)); await t.bam(THEM); await t.bam(KEM); if (!await dung12(k, "200.000", "300.000")) return; await nghi(400); await t.bam(LUU); await xong(); bang("thu 300.000", await db(k.kh), { don: 1, thu: [300000], phi: [12000], no: 0 }); });
  await chay("S/C12/gõ tay rồi về tự điền", async () => { const k = await hoi12(); await t.go(TRA, "50000"); await t.bam("#paid-now"); await batTra(); ok("về tự điền 100.000", await hien(TRA) === "100.000", await hien(TRA)); await t.bam(THEM); await t.bam(KEM); if (!await dung12(k, "100.000", "200.000")) return; await nghi(400); await t.bam(LUU); await xong(); bang("thu 200.000", await db(k.kh), { don: 1, thu: [200000], phi: [12000], no: 0 }); });
  await chay("S/C12/gõ tay thì giữ", async () => { const k = await hoi12(); await t.go(TRA, "100000"); await t.bam(THEM); await t.bam(KEM); await xong(); bang("không dừng thừa: thu 100.000, nợ 100.000", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 100000 }); });
  await chay("S/C12/bật rồi không đổi gì", async () => { const k = await hoi12(); await t.bam(KEM); await xong(); bang("không dừng thừa: thu 100.000", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 0 }); });
  await chay("S/C12/đơn cũ, đơn mới", async () => {   // mốc của đơn A không sang đơn B
    const b = await dung({ lan: 3, bp: 0, tra: null }); await t.bam(LUU); await xong(); const a = await hoi12(); await t.bam(THEM); await t.bam('.tab[data-screen="customers"]'); await cho(() => t.js(`return !!document.querySelector('#customer-list [data-id="${b.kh}"]')`), "thẻ khách B"); await t.js(`document.querySelector('#customer-list [data-id="${b.kh}"]').click()`); await cho(() => t.js('return !!document.querySelector("#sheet [data-order]")'), "hồ sơ khách B"); await t.js('document.querySelector("#sheet [data-order]").click()'); await nghi(100);
    await t.bam(THEM); await batTra(); await nghi(700); ghi.length = 0; await t.bam(LUU); await xong(); bang("A chưa ghi gì; B lưu ngay, thu đúng 100.000", [await db(a.kh), await db(b.kh)], [TRONG, { don: 2, thu: [100000], phi: [], no: 300000 }]); });
  await chay("S/C12/số liệu nền", async () => { const goc = await caiDat(); let nha; try {
    await q("update public.settings set default_surcharge_bp = 0 where id = 1"); const k = await dung({ bp: "null", lan: 1, tra: null }); loiMay.giu = new Promise(r => { nha = r; });
    await t.bam('.tab[data-screen="report"]'); await t.bam('[data-go="settings"]'); await cho(() => thay("#s-rate"), "Cài đặt"); await t.go("#s-rate", "4,5"); await t.bam('[data-sset="money"]'); await nghi(200); await t.bam('.tab[data-screen="order"]'); await hoi(k); await batTra(); nha(); loiMay.giu = null;
    await cho(async () => /104\.500/.test(await chu("#grand-total")), "tổng mới sau tải lại"); ghi.length = 0; await nghi(200); await t.bam(await thay(KEM) ? KEM : LUU); if (await dung12(k, "100.000", "104.500")) { await nghi(400); await t.bam(LUU); await xong(); bang("đồng ý: thu 104.500", await db(k.kh), { don: 1, thu: [104500], phi: [12000], no: 0 }); }
  } finally { if (nha) nha(); loiMay.giu = null; await traVe(goc); } });
  for (const [buoc, dungDb] of [["orders", { don: 1, thu: [], phi: [], no: 0 }], ["order_expenses", { don: 1, thu: [], phi: [12000], no: 0 }], ["payments", { don: 1, thu: [100000], phi: [12000], no: 100000 }]]) await chay(`S/C12/504 ở ${buoc}`, async () => {
    const k = await hoi12(); await t.bam(THEM); await t.bam(KEM); if (!await dung12(k, "100.000", "200.000")) return; await nghi(400); await t.go(TRA, "100000"); loiMay.mat = buoc; await t.bam(LUU); await cho(async () => ghi.some(g => g.ten === buoc && g.status === 504), "504"); await nghi(900); loiMay.mat = null; bang("PostgreSQL: không trùng", await db(k.kh), dungDb);
    const g = ghi.find(x => x.ten === buoc && x.status === 504); await t.js(`window.guiLai=null;fetch("https://mock.supabase.co/rest/v1/${buoc}",{method:"POST",headers:{"content-type":"application/json",prefer:"return=representation"},body:arguments[0]}).then(r=>{window.guiLai=r.status})`, JSON.stringify(g.than)); await cho(() => t.js("return window.guiLai"), "gửi lại"); bang("gửi lại y nguyên: PostgreSQL vẫn vậy", await db(k.kh), dungDb);
  });
  // Vừa báo 100.000 thành 300.000, chưa hết 600 ms đã bấm + (thành 350.000): chưa ai kịp đọc, lần Lưu sau phải báo tiếp.
  await chayC("S/C12/đổi trong lúc chờ", async () => { const k = await dung({ bp: 0, lan: 1 }); await t.go(SL, "3"); await ghiNhan(); await t.bam(LUU); await danhDau(); await t.bam(CONG); await dauTien(); await nghi(750); await t.bam(LUU); if (!await dung12(k, "300.000", "350.000", "bấm Lưu")) return; await nghi(400); await t.bam(LUU); await xong(); bang("thu 350.000 một lần", await db(k.kh), { don: 1, thu: [350000], phi: [], no: 0 }); });
  // C12]
  // [C13
  // Phím Meta (Command, Windows), đổi cửa sổ, mất lúc thả phím: lần nhấn bắt đầu trong 600 ms vẫn không thành đồng ý; lần nhấn mới sau đó thì lưu đúng một lần.
  const M1 = async () => { await t.phimXuong("Meta"); await nghi(20); await t.phimLen("Meta"); }, cach = async () => { await t.phimXuong(" "); await t.phimLen(" "); }, P1 = async p => { await t.phimXuong(p); await nghi(20); await t.phimLen(p); };
  const roiCuaSo = () => t.js('window.dispatchEvent(new Event("blur"));window.dispatchEvent(new Event("focus"))');   // giả lập: trình duyệt không màn hình không đổi cửa sổ thật được
  // nuot: từ giờ trang không thấy lúc thả phím nữa (như máy Mac khi giữ Command); nha: thấy lại.
  const nuot = () => t.js('window.nuotPhim=e=>{e.stopImmediatePropagation();e.preventDefault()};addEventListener("keyup",window.nuotPhim,true)'), nhaPhim = () => t.js('removeEventListener("keyup",window.nuotPhim,true)');
  const GIU13 = {   // từ lúc vừa báo tới lúc thả phím cách. Enter chỉ nhấn trong lúc chờ: Enter nhấn mới sau 600 ms là một lần bấm hợp lệ, thử ở "lại bằng Enter".
    "Meta trước 600 ms": async () => { await t.phimXuong(" "); await M1(); await nghi(750); await t.phimLen(" "); }, "Meta sau 600 ms": async () => { await t.phimXuong(" "); await nghi(750); await M1(); await t.phimLen(" "); },
    "giữ Meta trước, thả Meta trước": async () => { await t.phimXuong("Meta"); await t.phimXuong(" "); await nghi(750); await t.phimLen("Meta"); await t.phimLen(" "); }, "giữ Meta trước, thả phím cách trước": async () => { await t.phimXuong("Meta"); await t.phimXuong(" "); await nghi(750); await t.phimLen(" "); await t.phimLen("Meta"); },
    ...Object.fromEntries(["Shift", "Control", "Alt", "Enter"].map(p => [`Meta và ${p}`, async () => { await t.phimXuong(" "); await M1(); await P1(p); await nghi(750); if (p !== "Enter") await P1(p); await t.phimLen(" "); }])),
    "đổi cửa sổ": async () => { await t.phimXuong(" "); await roiCuaSo(); await nghi(750); await t.phimLen(" "); }, "đổi cửa sổ và Meta": async () => { await t.phimXuong(" "); await M1(); await roiCuaSo(); await nghi(750); await M1(); await t.phimLen(" "); },
    ...(t.lap ? { "phím tự lặp": async () => { await t.phimXuong(" "); await M1(); for (let i = 0; i < 20; i++) { await nghi(35); await t.phimXuong(" "); } await t.phimLen(" "); } } : {}),
  };
  const luu13 = async () => { const k = await dung({ lan: 1, bp: 0 }); await t.go(SL, "3"); await ghiNhan(); await t.bam(LUU); ok("bấm Lưu: con trỏ ở nút Lưu", await t.js('return document.activeElement.id') === "save-order", await t.js('return document.activeElement.id')); return k; };
  const chan13 = async (k, loai = " ") => { await nghi(300); await dauTien(loai); ok("0 lệnh ghi, lời báo còn đó", !ghi.length && /300\.000/.test(await loi()), [tenGhi(), await loi()]); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); return !ghi.length; }, XONG13 = { don: 1, thu: [300000], phi: [], no: 0 };
  for (const [ten, giu] of Object.entries(GIU13)) for (const [lai, bam] of [["phím cách", cach], ["bấm nút", () => t.bam(LUU)], ["Enter", () => t.enter()]]) if (lai === "phím cách" || ten.startsWith("Meta trước") || ten === "đổi cửa sổ") await chayC(`S/C13/Lưu/${ten}/lại bằng ${lai}`, async () => { const k = await luu13(); await giu(); if (!await chan13(k)) return; await nghi(700); await bam(); await xong(); bang(`${lai} lần nữa: thu 300.000 đúng một lần`, await db(k.kh), XONG13); });
  for (const [ten, mat] of Object.entries({ "mất lúc thả phím, có Meta": M1, "mất lúc thả phím, đổi cửa sổ": roiCuaSo, "mất lúc thả phím, không dấu hiệu gì": async () => {} })) for (const [lai, bam] of [["phím cách", cach], ["bấm nút", () => t.bam(LUU)]]) await chayC(`S/C13/Lưu/${ten}/lại bằng ${lai}`, async () => { const k = await luu13(); await t.phimXuong(" "); await mat(); await nuot(); await t.phimLen(" "); await nhaPhim(); await nghi(750); if (!await chan13(k)) return; await bam(); await xong(); bang(`nút không kẹt, ${lai}: thu 300.000 đúng một lần`, await db(k.kh), XONG13); });
  await chayC("S/C13/Lưu/tải lại số liệu nền khi đang giữ", async () => { const goc = await caiDat(); let nha; try {
    await q("update public.settings set default_surcharge_bp = 0 where id = 1"); const k = await dung({ bp: "null", lan: 1 }); loiMay.giu = new Promise(r => { nha = r; }); await t.bam('.tab[data-screen="report"]'); await t.bam('[data-go="settings"]'); await cho(() => thay("#s-rate"), "Cài đặt"); await t.go("#s-rate", "4,5"); await t.bam('[data-sset="money"]'); await nghi(200); await t.bam('.tab[data-screen="order"]');
    await t.go(SL, "3"); ghi.length = 0; await ghiNhan(); await t.bam(LUU); await t.phimXuong(" "); await M1(); nha(); loiMay.giu = null; await cho(async () => /313\.500/.test(await chu("#grand-total")), "tổng mới sau tải lại"); await nghi(750); await t.phimLen(" "); await nghi(300); await dauTien(" "); const g = ghi.filter(x => x.ten !== "settings"); ok("0 lệnh ghi", !g.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (g.length) return;
    await nghi(700); await cach(); await nghi(300); ok("số nền đổi: báo tiếp 313.500", /313\.500/.test(await loi()), await loi()); await nghi(700); await cach(); await xong(); bang("đồng ý: thu 313.500 một lần", await db(k.kh), { don: 1, thu: [313500], phi: [], no: 0 });
  } finally { if (nha) nha(); loiMay.giu = null; await traVe(goc); } });
  // Ghi kèm: chuột hoặc ngón tay nhấn lúc còn khóa, xen Meta, đổi cửa sổ; và phím cách giữ từ trước, Tab tới nút.
  for (const [nut, [o, x, truoc, xongDb]] of Object.entries(NUT)) for (const [ten, xen] of Object.entries({ Meta: M1, "đổi cửa sổ": roiCuaSo, "Meta, đổi cửa sổ, Shift": async () => { await M1(); await roiCuaSo(); await P1("Shift"); } })) await chayC(`S/C13/${nut}/giữ ${TAY}/${ten}`, async () => {
    const k = await dung(x); await truoc(); await ghiNhan(); await t.bam(LUU); await t.nhan(o); await xen(); await nghi(750); await xen(); await t.tha(); await nghi(300); await dauTien(); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return; await nghi(700); await t.bam(o); await xong(); bang("bấm lại: ghi đúng một lần", await db(k.kh), xongDb); });
  if (t.lap) await chayC("S/C13/Ghi kèm/giữ phím cách, Meta", async () => { const k = await dung({ lan: 1, bp: 0 }); await t.go(PHI, "12000"); await ghiNhan(); await t.bam(LUU); await cho(() => thay(KEM), "đang hỏi"); await t.phimXuong(" "); await M1(); await nghi(750); await cho(() => t.js("return !document.querySelector(arguments[0]).disabled", KEM), "nút sáng"); await denNut(KEM); await t.phimXuong(" "); await M1(); await t.phimLen(" "); await nghi(300); await dauTien(" "); ok("0 lệnh ghi, vẫn hỏi", !ghi.length && await thay(KEM), tenGhi()); if (ghi.length) return;
    await nghi(700); await denNut(KEM); await cach(); await xong(); bang("phím cách lần nữa: ghi một lần", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 0 }); });
  // Menu chuột phải nuốt lúc thả: sau đó bấm chuột trái, phím cách đều lưu được, một lần.
  if (t.phai) for (const [lai, bam] of [["bấm nút", () => t.bam(LUU)], ["phím cách", cach]]) await chayC(`S/C13/Lưu/menu chuột phải/lại bằng ${lai}`, async () => { const k = await luu13(); await t.phai(LUU); await nghi(750); if (!await chan13(k, "")) return; await bam(); await xong(); bang("thu 300.000 đúng một lần", await db(k.kh), XONG13); });
  // C13]
  // [N06
  // Cài đặt và Nhập đơn phải ra cùng một số, làm tròn trên từng chữ số người dùng nhập.
  const DAI = [["1,00499999999999999", 100], ["1,005", 101], ["1,00500000000000001", 101], ["4,5149999999999999", 451], ["4,515", 452], ["4,5150000000000001", 452], ["0,285", 29], ["99,995", 10000]];
  for (const cach2 of ["gõ", "dán"]) for (const [c, bp] of DAI) {
    await chay(`S/N06/Nhập đơn/${cach2} ${c}`, async () => { const k = await dung({ bp: 0, tra: null }); await go[cach2](TL, c); await t.bam(LUU); await xong(); bang("PostgreSQL: tỉ lệ, thu thêm, tổng", await donCua(k.kh), [[bp, bp * 20, 200000 + bp * 20]]); });
    for (const [o, cot] of Object.entries(CD)) if (!(o === "#s-longago" && (bp < 100 || bp === 10000))) await chay(`S/N06/Cài đặt ${o}/${cach2} ${c}`, async () => { const goc = await caiDat(); try { await moCd(); await go[cach2](o, c); await t.bam('[data-sset="money"]'); await cho(async () => /Đã lưu/.test(await chu("#set-money")), "lưu xong"); bang("PostgreSQL: đúng ô đó đổi", await caiDat(), Object.assign({}, goc, { [cot]: bp })); } finally { await traVe(goc); } });
  }
  // N06]
  // [N07
  const HON = ["100,000000000000001", "100.0000000000000000001", "1.0000000000000001e2"], DU = ["100", "100,00", "1e2"];
  for (const cach2 of ["gõ", "dán"]) {
    await chay(`S/N07/Nhập đơn/${cach2}`, async () => { const k = await dung({ bp: 0, tra: null }); for (const c of HON) { await go[cach2](TL, c); const b = await baoO(TL); await t.bam(LUU); await nghi(250); ok(`${c}: báo tại ô, giữ chữ, 0 lệnh ghi`, /lớn hơn 100%/.test(b) && await hien(TL) === c && !ghi.length, [b, await hien(TL), tenGhi()]); bang(`${c}: PostgreSQL chưa có gì`, await db(k.kh), TRONG); if (ghi.length) return; }
      for (const c of DU) { await go[cach2](TL, c); ok(`${c}: vẫn nhận`, !await baoO(TL), await baoO(TL)); } await t.bam(LUU); await xong(); bang("100%: PostgreSQL", await donCua(k.kh), [[10000, 200000, 400000]]); });
    for (const o of ["#s-rate", "#s-alert"]) await chay(`S/N07/Cài đặt ${o}/${cach2}`, async () => { const goc = await caiDat(); try { await moCd(); for (const c of HON) { await go[cach2](o, c); const b = await baoO(o); await t.bam('[data-sset="money"]'); await nghi(250); ok(`${c}: báo tại ô, giữ chữ`, /lớn hơn 100%/.test(b) && await hien(o) === c, [b, await hien(o)]); bang(`${c}: PostgreSQL không đổi`, await caiDat(), goc); }
      await go[cach2](o, "100,00"); await t.bam('[data-sset="money"]'); await cho(async () => /Đã lưu/.test(await chu("#set-money")), "lưu xong"); bang("100,00: PostgreSQL", await caiDat(), Object.assign({}, goc, { [CD[o]]: 10000 })); } finally { await traVe(goc); } });
  }
  await chay("S/N07/hệ số lâu chưa đặt không áp", async () => { await moCd(); await go["gõ"]("#s-longago", "101,5"); ok("không báo quá 100", !await baoO("#s-longago"), await baoO("#s-longago")); });
  // N07]
  // [N09
  // Kiểm chính bộ đo: bấm đúp Lưu rồi nhấn giữ. Cú thứ hai của bấm đúp nằm trong lúc chờ nhưng không phải lần nhấn đang kiểm.
  for (const [ten, ms, muon] of [["nhấn giữ muộn", 800, true], ["nhấn giữ sớm", 0, false]]) await chayC(`S/N09/${ten}`, async () => { await dung({ lan: 1, bp: 0 }); await t.go(SL, "3"); await ghiNhan(); await t.dup(LUU, 60); await nghi(ms); await t.nhan(LUU); await nghi(muon ? 0 : 750); await t.tha(); await nghi(300);
    if (muon) ok("bộ đo nhận ra là muộn", await dauTien().then(() => false, e => e.message === MUON), tenGhi()); else { await dauTien(); ok("0 lệnh ghi", !ghi.length, tenGhi()); } });
  // N09]
  // [N08
  // Nhấn sớm rồi MẤT lúc thả, không có Meta hay đổi cửa sổ: sau giờ chờ, một lần nhấn mới bằng chuột, ngón tay hay đúng phím đó phải ghi đúng một lần.
  // ĐỔI QUY TẮC 31/12/2026 (chủ duyệt, C15): nhấn mới bằng PHÍM KHÁC thì còn nghi phím cũ đang giữ: 0 lệnh ghi, giữ lời báo; bấm lại một lần nữa thì ghi đúng một lần. Trước đó app tự ghi sau 700 ms.
  const MOI = { Enter: () => t.enter(), "phím cách": cach, [TAY]: null };
  const nuotTha = () => t.js('window.nuotTha=e=>{e.stopImmediatePropagation();e.preventDefault()};for(const n of ["pointerup","keyup","click"])addEventListener(n,window.nuotTha,true)'), nhaTha = () => t.js('for(const n of ["pointerup","keyup","click"])removeEventListener(n,window.nuotTha,true)');
  const DB8 = { "Lưu": XONG13, "Ghi kèm": { don: 1, thu: [100000], phi: [12000], no: 0 } };
  // Dựng tới lúc vừa báo (Lưu) hoặc vừa hỏi (Ghi kèm).
  const vua = async nut => { if (nut === "Lưu") return luu13(); const k = await dung({ lan: 1, bp: 0 }); await t.go(PHI, "12000"); await ghiNhan(); await t.bam(LUU); return k; };
  const toiNut = async (nut, moi) => { if (moi !== TAY && nut === "Ghi kèm") await denKem(); };
  const SOM = {   // [nhấn sớm, thả]
    "phím cách": [() => t.phimXuong(" "), () => t.phimLen(" "), " "], Enter: [async () => { await danhDau(); await t.phimXuong("Enter"); }, () => t.phimLen("Enter"), "Enter"], [TAY]: [o => t.nhan(o), () => t.tha(), ""],
  };
  // Lần nhấn mới bằng phím mà lần nhấn cũ (phím khác hay con trỏ) chưa rõ đã thả: phải bấm lại một lần.
  const conNghi = (loai, moi) => moi !== TAY && loai !== (moi === "Enter" ? "Enter" : " ");
  const khongTuGhi = async (nut, k, cho = 1100) => { await nghi(cho); await doMoc(); ok("còn nghi phím cũ: app không tự ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); ok("lời báo hoặc câu hỏi còn đó", nut === "Lưu" ? !!await loi() : await thay(KEM), await loi()); return !ghi.length; };
  const motDon = () => ghi.filter(g => g.ten === "orders" && g.pt === "POST").length;
  for (const [nut, o] of [["Lưu", LUU], ["Ghi kèm", KEM]]) for (const [som, [xuong, len, loai]] of Object.entries(SOM)) for (const [moi, bam] of Object.entries(MOI)) await chayC(`S/N08/${nut}/${som} mất lúc thả/${moi}`, async () => {
    const k = await vua(nut); await xuong(o); await nuotTha(); await len(); await nhaTha(); await nghi(750); await dauTien(loai); ok("nhấn sớm: 0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
    await toiNut(nut, moi); await nghi(700); if (bam) await bam(); else await t.bam(o);
    if (conNghi(loai, moi)) { if (!await khongTuGhi(nut, k)) return; await toiNut(nut, moi); await nghi(700); await bam(); }
    await cho(() => thay("#saved"), "lưu xong").catch(() => 0); await doMoc(); ok("lần nhấn mới: ghi", await thay("#saved") && motDon() === 1, tenGhi()); bang("PostgreSQL: đúng một lần", await db(k.kh), DB8[nut]);
  });
  // Phím cũ còn giữ THẬT, Enter xen vào, rồi mới thả: vẫn là nhấn sớm. Lần sau bấm đàng hoàng thì ghi một lần.
  for (const [nut, o] of [["Lưu", LUU], ["Ghi kèm", KEM]]) for (const tre of [0, 250]) await chayC(`S/N08/${nut}/còn giữ thật, thả sau ${tre} ms`, async () => { const k = await vua(nut); await t.phimXuong(" "); await nghi(750); await toiNut(nut, "Enter"); await t.enter(); if (tre) await nghi(tre); await t.phimLen(" "); await nghi(1000); await dauTien(" "); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return; await toiNut(nut, "Enter"); await nghi(700); await t.enter(); await xong(); bang("Enter lần nữa: ghi một lần", await db(k.kh), DB8[nut]); });
  if (t.lap) await chayC("S/N08/Lưu/còn giữ thật, tự lặp", async () => { const k = await luu13(); await t.phimXuong(" "); for (let i = 0; i < 22; i++) { await nghi(35); await t.phimXuong(" "); } await t.enter(); await nghi(1000); await dauTien(" "); ok("đang tự lặp mà bấm Enter: 0 lệnh ghi", !ghi.length, tenGhi()); await t.phimLen(" "); await nghi(300); ok("thả ra: 0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return; await nghi(700); await t.enter(); await xong(); bang("Enter lần nữa: ghi một lần", await db(k.kh), XONG13); });
  await chayC("S/N08/Lưu/thả sau khi đã ghi", async () => { const k = await luu13(); await t.phimXuong(" "); await nghi(750); await t.enter(); if (!await khongTuGhi("Lưu", k)) return; await t.enter(); await xong(); await t.phimLen(" "); await nghi(500); await dauTien(" "); ok("chỉ một đơn", motDon() === 1, tenGhi()); bang("PostgreSQL: đúng một lần", await db(k.kh), XONG13); });
  await chayC("S/N08/Lưu/Enter ba lần liền", async () => { const k = await luu13(); await t.phimXuong(" "); await nuotTha(); await t.phimLen(" "); await nhaTha(); await nghi(750); await dauTien(" "); for (let i = 0; i < 3; i++) await t.enter(); if (!await khongTuGhi("Lưu", k)) return; for (let i = 0; i < 3; i++) await t.enter(); await xong(); await nghi(400); ok("chỉ một đơn", motDon() === 1, tenGhi()); bang("PostgreSQL: đúng một lần", await db(k.kh), XONG13); });
  await chayC("S/N08/Lưu/đổi đơn ngay sau Enter", async () => { const k = await luu13(); await t.phimXuong(" "); await nuotTha(); await t.phimLen(" "); await nhaTha(); await nghi(750); await dauTien(" "); await t.enter(); await t.bam(THEM); await nghi(1000); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return; await t.bam(LUU); await nghi(300); if (!ghi.length) { await nghi(750); await t.bam(LUU); } await xong(); bang("bấm lại: thu 400.000 một lần", await db(k.kh), { don: 1, thu: [400000], phi: [], no: 0 }); });
  await chayC("S/N08/đổi sang khách khác", async () => {   // phím sớm của đơn A mất lúc thả: không lưu gì cho B; bấm mới ở B thì B lưu một lần
    const b = await dung({ lan: 3, bp: 0, tra: null }); await t.bam(LUU); await xong(); const a = await luu13(), B1 = { don: 1, thu: [], phi: [], no: 300000 }; await t.phimXuong(" "); await nuotTha(); await t.phimLen(" "); await nhaTha(); await nghi(750); await dauTien(" "); await t.enter();
    await t.bam('.tab[data-screen="customers"]'); await cho(() => t.js(`return !!document.querySelector('#customer-list [data-id="${b.kh}"]')`), "thẻ khách B"); await t.js(`document.querySelector('#customer-list [data-id="${b.kh}"]').click()`); await cho(() => t.js('return !!document.querySelector("#sheet [data-order]")'), "hồ sơ khách B"); await t.js('document.querySelector("#sheet [data-order]").click()'); await nghi(100); await t.bam(THEM); await nghi(900);
    ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("A, B: PostgreSQL không đổi", [await db(a.kh), await db(b.kh)], [TRONG, B1]); if (ghi.length) return; await denNut(LUU); await t.enter(); await xong(); bang("Enter ở đơn B: chỉ B thêm một đơn", [await db(a.kh), await db(b.kh)], [TRONG, { don: 2, thu: [], phi: [], no: 400000 }]); });
  // N08]
  // [C14
  // Quy tắc mới, chủ duyệt 30/12/2026: Quay lại không phải là đồng ý số Trả ngay mới. Lưu kế tiếp dừng, báo số lúc hỏi và số mới.
  const LAI = "#exp-ask-no", quayLai = async (bam = () => t.bam(LAI)) => { await bam(); await nghi(60); ok("Quay lại: đóng câu hỏi, con trỏ về ô chi phí, giữ 12.000, 0 lệnh ghi", !await thay(KEM) && await t.js('return document.activeElement.id') === "exp-amount" && await hien(PHI) === "12.000" && !ghi.length, [await t.js('return document.activeElement.id'), tenGhi()]); };
  const hoi14 = async (x = {}) => { const k = await dung({ bp: 0, lan: 1, ...x }); if (x.hai) { await t.bam('#product-buttons [data-sku="G-2"]'); await t.go('[data-price="1"]', "50000"); } await hoi(k); return k; };
  // Lưu tới khi xong: đang hỏi lại thì Ghi kèm. Trả số lần app dừng báo.
  const luuXong = async () => { let dung = 0; for (let i = 0; i < 5; i++) { await t.bam(await thay(KEM) ? KEM : LUU); await nghi(150);
    // Chờ tới một kết quả rõ ràng (đã lưu, đang hỏi, hay dừng báo) rồi mới bấm tiếp; đang lưu thì nút khóa.
    const kq = await cho(async () => await thay("#saved") ? "xong" : await thay(KEM) ? "hỏi" : await loi() && !await t.js("return document.querySelector(arguments[0]).disabled", LUU) ? "dừng" : null, "kết quả sau khi bấm Lưu"); if (kq === "xong") return dung; if (kq === "dừng") dung++; await nghi(700); } throw new Error("năm lần bấm chưa xong"); };
  for (const [ten, [doi, tong, x = {}]] of Object.entries(DOI12)) for (const sau of ["gõ lại số cũ", "đồng ý số mới"]) await chay(`S/C14/${ten}/${sau}`, async () => {
    const k = await hoi14(x), cu = x.hai ? 150000 : 100000; await doi(); await nghi(60); await quayLai(); await nghi(sau === "gõ lại số cũ" ? 0 : 900); await t.bam(LUU); if (!await dung12(k, chuTien(cu), chuTien(tong), "Quay lại rồi Lưu")) return;
    await nghi(400); const go = cu < tong ? cu : tong - 10000, thu = sau === "gõ lại số cũ" ? go : tong; if (thu !== tong) await t.go(TRA, String(go)); const lan = await luuXong(); ok("không báo lần nữa", lan === 0, [lan, await loi()]); bang(`thu ${thu}, chi phí một lần`, await db(k.kh), { don: 1, thu: [thu], phi: [12000], no: tong - thu });
  });
  for (const [ten, bam] of Object.entries({ "phím cách": async () => { await cho(() => t.js("return !document.querySelector(arguments[0]).disabled", LAI), "nút sáng"); await denNut(LAI); await cach(); }, Enter: async () => { await denNut(LAI); await t.enter(); }, "bấm đúp": () => t.dup(LAI, 60) })) await chay(`S/C14/Quay lại bằng ${ten}`, async () => { const k = await hoi14(); await t.bam(THEM); if (ten === "bấm đúp") { await bam(); await nghi(60); ok("đóng câu hỏi, 0 lệnh ghi", !await thay(KEM) && !ghi.length, tenGhi()); if (!await loi()) await t.bam(LUU); } else { await quayLai(bam); await t.bam(LUU); } if (!await dung12(k, "100.000", "200.000", "Lưu")) return; await nghi(400); ok("không báo lần nữa", await luuXong() === 0); bang("thu 200.000", await db(k.kh), { don: 1, thu: [200000], phi: [12000], no: 0 }); });
  await chay("S/C14/không đổi gì", async () => { const k = await hoi14(); await quayLai(); ok("không báo thừa", await luuXong() === 0, await loi()); bang("thu 100.000", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 0 }); });
  await chay("S/C14/đổi rồi đổi lại như cũ", async () => { const k = await hoi14(); await t.go(SL, "3"); await t.go(SL, "1"); await quayLai(); ok("không báo thừa", await luuXong() === 0, await loi()); bang("thu 100.000", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 0 }); });
  await chay("S/C14/số gõ tay", async () => { const k = await hoi14({ tra: "100000" }); await t.bam(THEM); await quayLai(); ok("không báo thừa", await luuXong() === 0, await loi()); bang("giữ thu 100.000, nợ 100.000", await db(k.kh), { don: 1, thu: [100000], phi: [12000], no: 100000 }); });
  await chay("S/C14/bật Trả ngay lúc hỏi", async () => { const k = await hoi14({ tra: null }); await batTra(); await t.bam(THEM); await quayLai(); await t.bam(LUU); if (!await dung12(k, "100.000", "200.000", "Lưu")) return; await nghi(400); ok("không báo lần nữa", await luuXong() === 0); bang("thu 200.000", await db(k.kh), { don: 1, thu: [200000], phi: [12000], no: 0 }); });
  await chay("S/C14/sửa ô chi phí sau Quay lại", async () => { const k = await hoi14(); await t.bam(THEM); await quayLai(); await t.ctrl("a"); await t.them("15000"); await t.bam(LUU); if (!await dung12(k, "100.000", "200.000", "Lưu")) return; await nghi(400); ok("không báo lần nữa", await luuXong() === 0); bang("chi phí 15.000 một lần", await db(k.kh), { don: 1, thu: [200000], phi: [15000], no: 0 }); });
  await chay("S/C14/sửa thẳng ô chi phí lúc đang hỏi", async () => { const k = await hoi14(); await t.bam(THEM); await t.go(PHI, "15000"); ok("câu hỏi tự đóng", !await thay(KEM)); await t.bam(LUU); if (!await dung12(k, "100.000", "200.000", "Lưu")) return; await nghi(400); ok("không báo lần nữa", await luuXong() === 0); bang("chi phí 15.000 một lần", await db(k.kh), { don: 1, thu: [200000], phi: [15000], no: 0 }); });
  // Quy tắc cũ giữ nguyên: sau Quay lại, bấm chỗ khác khi đã hết giờ chờ là đã thấy số mới.
  await chay("S/C14/bấm chỗ khác sau Quay lại", async () => { const k = await hoi14(); await t.bam(THEM); await quayLai(); await nghi(700); await t.bam("#delivery-place"); ok("không báo", await luuXong() === 0, await loi()); bang("thu 200.000", await db(k.kh), { don: 1, thu: [200000], phi: [12000], no: 0 }); });
  await chay("S/C14/hỏi hai lượt", async () => { const k = await hoi14(); await t.bam(THEM); await quayLai(); await t.bam(LUU); if (!await dung12(k, "100.000", "200.000", "Lưu")) return; await nghi(400); await t.bam(LUU); await cho(() => thay(KEM), "hỏi lại"); await nghi(750); await t.bam(THEM); await quayLai(); await t.bam(LUU); if (!await dung12(k, "200.000", "300.000", "Lưu lần hai")) return; await nghi(400); ok("không báo lần nữa", await luuXong() === 0); bang("thu 300.000", await db(k.kh), { don: 1, thu: [300000], phi: [12000], no: 0 }); });
  await chay("S/C14/đơn khác khách khác", async () => {
    const b = await dung({ lan: 3, bp: 0, tra: null }); await t.bam(LUU); await xong(); const a = await hoi14(); await t.bam(THEM); await quayLai(); await t.bam('.tab[data-screen="customers"]'); await cho(() => t.js(`return !!document.querySelector('#customer-list [data-id="${b.kh}"]')`), "thẻ khách B"); await t.js(`document.querySelector('#customer-list [data-id="${b.kh}"]').click()`); await cho(() => t.js('return !!document.querySelector("#sheet [data-order]")'), "hồ sơ khách B"); await t.js('document.querySelector("#sheet [data-order]").click()'); await nghi(100);
    await t.bam(THEM); await batTra(); await nghi(700); ghi.length = 0; await t.bam(LUU); await xong(); bang("A chưa ghi gì; B lưu ngay, thu đúng 100.000", [await db(a.kh), await db(b.kh)], [TRONG, { don: 2, thu: [100000], phi: [], no: 300000 }]); });
  await chay("S/C14/số liệu nền", async () => { const goc = await caiDat(); let nha; try {
    await q("update public.settings set default_surcharge_bp = 0 where id = 1"); const k = await dung({ bp: "null", lan: 1 }); loiMay.giu = new Promise(r => { nha = r; });
    await t.bam('.tab[data-screen="report"]'); await t.bam('[data-go="settings"]'); await cho(() => thay("#s-rate"), "Cài đặt"); await t.go("#s-rate", "4,5"); await t.bam('[data-sset="money"]'); await nghi(200); await t.bam('.tab[data-screen="order"]'); await hoi(k); nha(); loiMay.giu = null;
    await cho(async () => /104\.500/.test(await chu("#grand-total")), "tổng mới sau tải lại"); ghi.length = 0; await nghi(200); if (await thay(KEM)) await quayLai(); await t.bam(LUU); if (await dung12(k, "100.000", "104.500", "Lưu")) { await nghi(400); ok("không báo lần nữa", await luuXong() === 0); bang("thu 104.500", await db(k.kh), { don: 1, thu: [104500], phi: [12000], no: 0 }); }
  } finally { if (nha) nha(); loiMay.giu = null; await traVe(goc); } });
  for (const [buoc, dungDb] of [["orders", { don: 1, thu: [], phi: [], no: 0 }], ["order_expenses", { don: 1, thu: [], phi: [12000], no: 0 }], ["payments", { don: 1, thu: [100000], phi: [12000], no: 100000 }]]) await chay(`S/C14/504 ở ${buoc}`, async () => {
    const k = await hoi14(); await t.bam(THEM); await quayLai(); await t.bam(LUU); if (!await dung12(k, "100.000", "200.000", "Lưu")) return; await nghi(400); await t.go(TRA, "100000"); await t.bam(LUU); await cho(() => thay(KEM), "hỏi chi phí"); await nghi(750); loiMay.mat = buoc; await t.bam(KEM); await cho(async () => ghi.some(g => g.ten === buoc && g.status === 504), "504"); await nghi(900); loiMay.mat = null; bang("PostgreSQL: không trùng", await db(k.kh), dungDb);
    const g = ghi.find(x => x.ten === buoc && x.status === 504); await t.js(`window.guiLai=null;fetch("https://mock.supabase.co/rest/v1/${buoc}",{method:"POST",headers:{"content-type":"application/json",prefer:"return=representation"},body:arguments[0]}).then(r=>{window.guiLai=r.status})`, JSON.stringify(g.than)); await cho(() => t.js("return window.guiLai"), "gửi lại"); bang("gửi lại y nguyên: PostgreSQL vẫn vậy", await db(k.kh), dungDb);
  });
  // Đăng xuất (30/12/2026): màn bị dọn trống ngay trong lúc chờ máy chủ trả lời; đang hỏi chi phí hay đang chờ 700 ms (N08) thì không được lỗi trang, không được ghi gì. Lần đăng xuất bị giữ 1,5 giây.
  const nghe = () => t.js('sessionStorage.setItem("loiTrang","[]");const g=e=>{const a=JSON.parse(sessionStorage.getItem("loiTrang"));a.push(String(e.message||e.reason));sessionStorage.setItem("loiTrang",JSON.stringify(a))};addEventListener("error",g);addEventListener("unhandledrejection",g);const f=window.fetch;window.fetch=async(...a)=>{if(/logout/.test(String(a[0]&&a[0].url||a[0])))await new Promise(r=>setTimeout(r,1500));return f(...a)}');
  const raHet = async k => { ok("đang chờ đăng xuất: màn đã dọn trống", !await t.js('return document.getElementById("save-order")')); await nghi(3000); await cho(() => t.js('return !!document.getElementById("save-order")'), "trang tải lại"); ok("đăng xuất: không lỗi trang", await t.js('return sessionStorage.getItem("loiTrang")') === "[]", await t.js('return sessionStorage.getItem("loiTrang")')); ok("đăng xuất: 0 lệnh ghi", !ghi.length, tenGhi0()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); };
  const raPhim = () => t.js('document.getElementById("logout").click()');   // như mất phiên từ nơi khác: không có lần nhấn nào của chuột
  await chay("S/C14/đăng xuất lúc đang hỏi", async () => { const k = await dung({ bp: 0, lan: 1 }); await hoi(k); await t.bam(THEM); await nghe(); if (await thay("#logout")) await t.bam("#logout"); else await raPhim(); await raHet(k); });
  await chay("S/C14/đăng xuất sau Quay lại", async () => { const k = await hoi14(); await t.bam(THEM); await quayLai(); await nghe(); if (await thay("#logout")) await t.bam("#logout"); else await raPhim(); await raHet(k); });
  for (const nut of ["Lưu", "Ghi kèm"]) for (const tha of ["thả phím sau", "không thả"]) await chayC(`S/N08/${nut}/đăng xuất trong lúc chờ/${tha}`, async () => { const k = await vua(nut); await t.phimXuong(" "); await nghi(750); await toiNut(nut, "Enter"); await dauTien(" "); await nghe(); await t.enter(); await raPhim(); if (tha !== "không thả") await t.phimLen(" "); await raHet(k); if (tha === "không thả") await t.phimLen(" "); });
  // C14]
  // [N10
  // Phím giữ sớm có TỰ LẶP rồi mất lúc thả (31/12/2026). ĐỔI QUY TẮC cùng ngày (chủ duyệt, C15): lần nhấn phím khác đầu tiên KHÔNG ghi, bấm lại một lần thì ghi đúng một lần; trước đó app tự ghi sau 700 ms.
  // WebKit không tạo được phím tự lặp thật: lần nhấn là thật, các lần lặp là sự kiện giả lập. Khoảng cách đo bằng giờ của sự kiện; máy bận làm lệch thì làm lại, không tính là đạt.
  const lapPhim = p => t.lap ? t.phimXuong(p) : t.js('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:arguments[0],code:arguments[0]===" "?"Space":arguments[0],repeat:true,bubbles:true,cancelable:true}))', p);
  const ngheLap = () => t.js('window.lapCuoi=0;window.nhanMoi=[];if(!window.daNgheLap){window.daNgheLap=1;addEventListener("keydown",e=>{if(e.repeat)window.lapCuoi=e.timeStamp;else window.nhanMoi.push([e.key,e.timeStamp])},true)}');
  const cachLap = async p => t.js('const x=[...window.nhanMoi].reverse().find(y=>y[0]===arguments[0]);return x?Math.round(x[1]-window.lapCuoi):null', p);
  // Giữ phím sớm, tự lặp tới khi qua giờ chờ, nuốt lúc thả.
  const giuLap = async (p, lan = 24) => { await ngheLap(); if (p === "Enter") await danhDau(); await t.phimXuong(p); for (let i = 0; i < lan; i++) { await nghi(33); await lapPhim(p); } }, matTha = async p => { await nuotTha(); await t.phimLen(p); await nhaTha(); };
  const PHIM10 = { "phím cách, Enter": [" ", "Enter", () => t.enter()], "Enter, phím cách": ["Enter", " ", cach] };
  for (const [nut, o] of [["Lưu", LUU], ["Ghi kèm", KEM]]) for (const [ten, [cu, moi, bam]] of Object.entries(PHIM10)) {
    for (const ms of [50, 150, 300, 499, 550]) await chayC(`S/N10/${nut}/${ten}/cách lần lặp ${ms} ms`, async () => {
      // Con trỏ phải ở nút sẵn, vì từ lần lặp cuối tới lần nhấn mới chỉ có ms.
      const k = await vua(nut); if (nut === "Ghi kèm") { await ngheLap(); if (cu === "Enter") await danhDau(); await t.phimXuong(cu); await nghi(650); await toiNut(nut, moi); for (let i = 0; i < 4; i++) { await nghi(33); await lapPhim(cu); } } else await giuLap(cu);
      ok("còn giữ: 0 lệnh ghi", !ghi.length, tenGhi()); if (ghi.length) return; const luc = Date.now(); await matTha(cu); await nghi(Math.max(0, ms - (Date.now() - luc))); await bam(); const c = await cachLap(moi); await dauTien(cu); if (c < 45 || c > ms + 120) throw new Error(MUON);
      if (!await khongTuGhi(nut, k)) return; await toiNut(nut, moi); await nghi(700); await bam();
      await cho(() => thay("#saved"), "lưu xong", 25).catch(() => 0); ok(`bấm lại sau lần nhấn mới (cách lần lặp ${c} ms): ghi đúng một lần`, await thay("#saved") && motDon() === 1, [c, ...tenGhi()]); bang("PostgreSQL: đúng một lần", await db(k.kh), DB8[nut]);
      await t.phimXuong(cu); await t.phimLen(cu); await nghi(400); ok("phím cũ thả muộn sau khi ghi: không ghi thêm", motDon() === 1, tenGhi()); bang("PostgreSQL: vẫn một lần", await db(k.kh), DB8[nut]);
    });
    // Còn giữ thật: lặp tiếp, hoặc thả ra trong lúc chờ 700 ms.
    for (const con of ["còn lặp", "thả ra"]) await chayC(`S/N10/${nut}/${ten}/${con} trong lúc chờ`, async () => {
      const k = await vua(nut); if (nut === "Ghi kèm") { if (cu === "Enter") await danhDau(); await t.phimXuong(cu); await nghi(650); await toiNut(nut, moi); for (let i = 0; i < 4; i++) { await nghi(33); await lapPhim(cu); } } else await giuLap(cu);
      await nghi(150); await bam(); await nghi(200); if (con === "còn lặp") { for (let i = 0; i < 25; i++) { await lapPhim(cu); await nghi(33); } } await t.phimLen(cu); await nghi(1000); await dauTien(cu); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return;
      await toiNut(nut, moi); await nghi(700); await bam(); await cho(() => thay("#saved"), "lưu xong").catch(() => 0); ok("bấm lại: ghi một lần", motDon() === 1, tenGhi()); bang("PostgreSQL: đúng một lần", await db(k.kh), DB8[nut]);
    });
  }
  // N10]
  // [N11
  // Thu thêm NỀN (Cài đặt) đổi 0 → 4,5% trong lúc nhập, đơn cũng đổi (31/12/2026): lời báo phải nêu số khách trả ngay đã hiện lúc hỏi, không phải một số tính lại chưa từng hiện. Số tính tay:
  //   2 x 100.000 x 1,045 = 209.000; 120.000 x 1,045 = 125.400; (100.000 - 20.000) x 1,045 = 83.600; (100.000 + 50.000) x 1,045 = 156.750; bỏ món 50.000: 100.000 x 1,045 = 104.500.
  const DOI11 = { "thêm hàng": [() => t.bam(THEM), 209000], "đổi giá": [() => t.go(GIA, "120000"), 125400], "chiết khấu": [() => t.go(CK, "20000"), 83600], "thêm món": [async () => { await t.bam('#product-buttons [data-sku="G-2"]'); await t.go('[data-price="1"]', "50000"); }, 156750], "bỏ hàng": [() => t.bam('[data-remove="1"]'), 104500, { hai: true }] };
  // Giữ lần lưu Cài đặt lại; vào đơn, làm viec(nen); nen() cho Cài đặt xong và chờ tổng tính theo 4,5%.
  const voiNen = async (x, viec) => { const goc = await caiDat(); let nha; try {
    await q("update public.settings set default_surcharge_bp = 0 where id = 1"); const k = await dung({ bp: "null", lan: 1, ...x }); if (x.hai) { await t.bam('#product-buttons [data-sku="G-2"]'); await t.go('[data-price="1"]', "50000"); } loiMay.giu = new Promise(r => { nha = r; });
    await t.bam('.tab[data-screen="report"]'); await t.bam('[data-go="settings"]'); await cho(() => thay("#s-rate"), "Cài đặt"); await t.go("#s-rate", "4,5"); await t.bam('[data-sset="money"]'); await nghi(200); await t.bam('.tab[data-screen="order"]');
    await viec(k, async () => { nha(); loiMay.giu = null; await cho(async () => /4,5/.test(await chu("#totals")), "thu thêm nền 4,5%"); await nghi(150); for (let i = ghi.length - 1; i >= 0; i--) if (ghi[i].ten === "settings") ghi.splice(i, 1); });
  } finally { if (nha) nha(); loiMay.giu = null; await traVe(goc); } };
  const DONG11 = { "Quay lại": [async () => { await quayLai(); await t.bam(LUU); }, 12000], "Ghi kèm": [() => t.bam(KEM), 12000], "Thêm": [async () => { await t.bam("#exp-add"); await nghi(60); await t.bam(LUU); }, 12000], "sửa ô chi phí": [async () => { await t.go(PHI, "15000"); await t.bam(LUU); }, 15000] };
  const ca11 = (ten, doiTen, dongTen, sau, nenTruoc) => chay(`S/N11/${ten}/${doiTen}/${dongTen}/${sau}`, () => voiNen(DOI11[doiTen][2] || {}, async (k, nen) => {
    const [doi, tong, x = {}] = DOI11[doiTen], cu = x.hai ? 150000 : 100000, [dong, phi] = DONG11[dongTen]; await hoi(k); if (nenTruoc) { await nen(); await doi(); } else { await doi(); await nghi(60); await nen(); } await nghi(60); await dong();
    if (!await dung12(k, chuTien(cu), chuTien(tong), dongTen)) return; const l = await loi(); ok("lời báo chỉ nêu số đã hiện và số mới", JSON.stringify(l.match(/\d{1,3}(\.\d{3})+/g)) === JSON.stringify([chuTien(cu), chuTien(tong)]), l); await nghi(400);
    const thu = sau === "đồng ý" ? tong : Math.min(cu, tong - 10000); if (sau !== "đồng ý") await t.go(TRA, String(thu)); const lan = await luuXong(); ok("không báo lần nữa", lan === 0, [lan, await loi()]); bang(`thu ${thu}, chi phí một lần`, await db(k.kh), { don: 1, thu: [thu], phi: [phi], no: tong - thu });
  }));
  for (const doiTen of Object.keys(DOI11)) { await ca11("nền trước", doiTen, "Quay lại", "đồng ý", true); await ca11("nền sau", doiTen, "Quay lại", "gõ lại số cũ", false); }
  for (const dongTen of Object.keys(DONG11)) for (const [ten, truoc, sau] of [["nền trước", true, "gõ lại số cũ"], ["nền sau", false, "đồng ý"]]) await ca11(ten, "thêm hàng", dongTen, sau, truoc);
  // Không có câu hỏi chi phí: đang ở trong ô số lượng, số khách trả ngay đã thấy là 100.000.
  await chay("S/N11/Lưu thẳng, không chi phí", () => voiNen({}, async (k, nen) => { await t.bam(SL); await nen(); await t.go(SL, "2"); await t.bam(LUU); if (!await dung12(k, "100.000", "209.000", "Lưu")) return; await nghi(400); ok("không báo lần nữa", await luuXong() === 0); bang("thu 209.000", await db(k.kh), { don: 1, thu: [209000], phi: [], no: 0 }); }));
  for (const [ten, tra, d] of [["số gõ tay giữ nguyên", "100000", { don: 1, thu: [100000], phi: [12000], no: 109000 }], ["không trả ngay", null, { don: 1, thu: [], phi: [12000], no: 209000 }]]) await chay(`S/N11/${ten}`, () => voiNen({ tra }, async (k, nen) => {
    await hoi(k); await nen(); await t.bam(THEM); await quayLai(); await t.bam(LUU); await nghi(300); const l = await loi(); ok("báo tổng 100.000 thành 209.000, không nêu 200.000, 0 lệnh ghi", !ghi.length && l.includes("100.000") && l.includes("209.000") && !l.includes("200.000"), [tenGhi(), l]); if (tra) ok("ô Trả ngay vẫn 100.000", await hien(TRA) === "100.000", await hien(TRA));
    if (ghi.length) return; await nghi(700); ok("không báo lần nữa", await luuXong() === 0, await loi()); bang("PostgreSQL", await db(k.kh), d); }));
  // N11]
  // [N12
  // Lần nhấn mới vừa bị bỏ qua vì còn nghi phím cũ, rồi nhấn phím khác (Escape, Tab, Shift+Tab, phím bổ trợ), đổi màn, sửa kg (31/12/2026): 0 lệnh ghi, đơn giữ nguyên, nút không kẹt.
  const CHEN = { Escape: "Escape", Tab: "Tab", "Shift+Tab": "Tab", Shift: "Shift", Control: "Control", Alt: "Alt", Meta: "Meta" }, chenPhim = async ten => { if (ten === "Shift+Tab") { await t.phimXuong("Shift"); await t.phimXuong("Tab"); await t.phimLen("Tab"); await t.phimLen("Shift"); } else { await t.phimXuong(CHEN[ten]); await t.phimLen(CHEN[ten]); } };
  const dangCho12 = async nut => { const k = await vua(nut); await t.phimXuong(" "); await nuotTha(); await t.phimLen(" "); await nhaTha(); await nghi(750); await dauTien(" "); await toiNut(nut, "Enter"); await nghi(100); await ngheLap(); return k; };
  const donMan = () => t.js('const v=s=>document.querySelector(s);return [v("[data-qty=\\"0\\"]").value,v("#grand-total").textContent,v("#paid-amount").value,v("#exp-amount").value]');
  const luuLai = async (nut, k, d) => { const n = nut === "Ghi kèm" && await thay(KEM) ? KEM : LUU; await nghi(700); if (n === KEM) await denKem(); else await denNut(LUU); await t.enter(); await cho(() => thay("#saved"), "lưu xong").catch(() => 0); ok("bấm lại: ghi đúng một lần", await thay("#saved") && motDon() === 1, tenGhi()); bang("PostgreSQL: đúng một lần", await db(k.kh), d); };
  for (const nut of ["Lưu", "Ghi kèm"]) for (const ten of Object.keys(CHEN)) for (const ms of ["Escape", "Tab", "Shift+Tab"].includes(ten) ? [50, 300, 650] : [300]) await chayC(`S/N12/${nut}/${ten} sau ${ms} ms`, async () => {
    const k = await dangCho12(nut), truoc = await donMan(), luc = Date.now(); await t.enter(); await nghi(Math.max(0, ms - (Date.now() - luc))); await chenPhim(ten);
    const c = await t.js('const a=window.nhanMoi,e=a.findIndex(x=>x[0]==="Enter");return e<0||!a[e+1]?null:Math.round(a[e+1][1]-a[e][1])'); if (c === null || c >= 695) { await doMoc(); throw new Error(MUON); }
    await nghi(1000); ok(`chen sau ${c} ms: 0 lệnh ghi`, !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return; bang("đơn trên màn giữ nguyên", await donMan(), truoc);
    ok("nút không kẹt", await t.js("const b=document.querySelector(arguments[0]);return !b.disabled&&!b.hasAttribute('aria-disabled')", nut === "Lưu" ? LUU : KEM)); await luuLai(nut, k, DB8[nut]);
  });
  // Phím cũ còn giữ thật: phím bổ trợ xen vào lúc chờ không làm nó thành hợp lệ, thả ra cũng không ghi.
  for (const nut of ["Lưu", "Ghi kèm"]) for (const ten of ["Shift", "Control", "Alt", "Meta"]) await chayC(`S/N12/${nut}/còn giữ, xen ${ten}`, async () => { const k = await vua(nut); await t.phimXuong(" "); await nghi(750); await toiNut(nut, "Enter"); await t.enter(); await nghi(150); await chenPhim(ten); await nghi(900); await t.phimLen(" "); await nghi(300); await dauTien(" "); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return; await luuLai(nut, k, DB8[nut]); });
  for (const nut of ["Lưu", "Ghi kèm"]) {
    await chayC(`S/N12/${nut}/không chen gì`, async () => { const k = await dangCho12(nut); await t.enter(); if (!await khongTuGhi(nut, k)) return; await luuLai(nut, k, DB8[nut]); });
    await chayC(`S/N12/${nut}/đổi màn rồi quay lại`, async () => { const k = await dangCho12(nut); await t.enter(); await t.bam('.tab[data-screen="customers"]'); await t.bam('.tab[data-screen="order"]'); await nghi(1000); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); if (ghi.length) return; await luuLai(nut, k, DB8[nut]); });
  }
  await chayC("S/N12/Lưu/sửa kg", async () => { const k = await dangCho12("Lưu"); await t.enter(); await t.go(SL, "2"); await nghi(1000); ok("0 lệnh ghi", !ghi.length, tenGhi()); bang("PostgreSQL chưa có gì", await db(k.kh), TRONG); });
  // N12]
  // [C15
  // Codex soát a409481 (31/12/2026): phím giữ sớm còn giữ THẬT nhưng ngừng tự lặp (hệ điều hành ngừng lặp phím cũ khi nhấn phím mới), nhấn phím kia sau lần lặp cuối 80-150 ms: hết 700 ms app tự ghi. Đúng: 0 lệnh ghi, giữ đơn.
  for (const [nut] of [["Lưu"], ["Ghi kèm"]]) for (const [ten, [cu, moi, bam]] of Object.entries(PHIM10)) for (const ms of [80, 110, 150]) for (const tha of [200, 650, 900, 0]) await chayC(`S/C15/${nut}/${ten}/nhấn sau ${ms} ms/${tha ? `thả ở ${tha} ms` : "giữ mãi"}`, async () => {
    const k = await vua(nut); await ngheLap(); if (cu === "Enter") await danhDau(); await t.phimXuong(cu); await nghi(650); await toiNut(nut, moi); for (let i = 0; i < 4; i++) { await nghi(33); await lapPhim(cu); }
    const truoc = await donMan(), bao = await loi(), luc = Date.now(); ok("còn giữ: 0 lệnh ghi", !ghi.length, tenGhi()); if (ghi.length) return;
    await nghi(Math.max(0, ms - 15 - (Date.now() - luc))); await bam(); const b = Date.now(), c = await cachLap(moi); if (c < 60 || c > 260) { await t.phimLen(cu); throw new Error(MUON); }
    if (tha) { await nghi(Math.max(0, tha - (tha < 700 ? 90 : 0) - (Date.now() - b))); await t.phimLen(cu); const x = (await doMoc()).moc, i = x.map(y => y[0] === "keydown" && y[1] === moi).lastIndexOf(true), y = x.slice(i + 1).find(z => z[0] === "keyup" && z[1] === cu), d = y ? y[2] - x[i][2] : null; if (d === null || (tha < 700 ? d >= 695 : d <= 720)) throw new Error(MUON); }
    const lai = await khongTuGhi(nut, k, 1200); await dauTien(cu); bang("đơn trên màn giữ nguyên", await donMan(), truoc); if (nut === "Lưu") ok("lời báo giữ nguyên chữ", bao && await loi() === bao, [bao, await loi()]); if (!lai) { if (!tha) await t.phimLen(cu); return; }
    await toiNut(nut, moi); await nghi(300); await bam(); await cho(() => thay("#saved"), "lưu xong").catch(() => 0); ok("bấm mới: ghi đúng một lần", await thay("#saved") && motDon() === 1, tenGhi()); if (!tha) await t.phimLen(cu); await nghi(300); bang("PostgreSQL: đúng một lần", await db(k.kh), DB8[nut]);
  });
  // Tự nghĩ thêm: phím sớm mất lúc thả ở đơn trước, sang đơn khác bấm Lưu bằng phím khác: không tự ghi, và phải có lời báo vì đơn mới chưa có lời nào.
  await chayC("S/C15/đơn khác, chưa có lời báo", async () => {
    const b = await dung({ lan: 3, bp: 0, tra: null }); await t.bam(LUU); await xong(); const a = await dung({ lan: 1, bp: 0 }), B1 = { don: 1, thu: [], phi: [], no: 300000 }; await denNut(LUU); await t.phimXuong(" "); await nuotTha(); await t.phimLen(" "); await nhaTha(); await nghi(300); ok("mất lúc thả: đơn A chưa ghi", !ghi.length, tenGhi());
    await t.bam('.tab[data-screen="customers"]'); await cho(() => t.js(`return !!document.querySelector('#customer-list [data-id="${b.kh}"]')`), "thẻ khách B"); await t.js(`document.querySelector('#customer-list [data-id="${b.kh}"]').click()`); await cho(() => t.js('return !!document.querySelector("#sheet [data-order]")'), "hồ sơ khách B"); await t.js('document.querySelector("#sheet [data-order]").click()'); await nghi(100); await t.bam(THEM); await nghi(200);
    ok("đơn B chưa có lời báo", !await loi(), await loi()); await denNut(LUU); await t.enter(); await nghi(1100); ok("còn nghi: 0 lệnh ghi", !ghi.length, tenGhi()); ok("có lời báo chưa lưu cạnh nút", /Chưa lưu gì/.test(await loi()), await loi()); bang("A, B: PostgreSQL không đổi", [await db(a.kh), await db(b.kh)], [TRONG, B1]); if (ghi.length) return;
    await denNut(LUU); await t.enter(); await xong(); bang("bấm lại: chỉ B thêm một đơn", [await db(a.kh), await db(b.kh)], [TRONG, { don: 2, thu: [], phi: [], no: 400000 }]); });
  // C15]
  // [C16
  // Codex soát a409481 (31/12/2026): màn Đã lưu mở mà nút Lưu phía sau còn bật; Tab tới rồi Enter là gửi lại đơn: trong 30 phút thừa một đơn nháp trống, sau 30 phút thành đơn thật thứ hai.
  // Số tính tay: 1 kg x 100.000, không thu thêm. Nợ: thu 0, còn nợ 100.000. Trả một phần: thu 40.000, chi phí 12.000, còn nợ 60.000. Hàng có kho 100 kg, mỗi đơn trừ 1 kg.
  const SKU16 = "C16-" + crypto.randomUUID().slice(0, 6).toUpperCase(); let coKho = false;
  const kho16 = async () => { if (coKho) return; coKho = true; await q(`insert into public.products (sku, name, base_unit) values ('${SKU16}', 'Hàng giả ${SKU16}', 'kg'); insert into public.group_prices (group_code, sku, price, effective_from) values ('g', '${SKU16}', 100000, '2026-01-01'); insert into public.product_costs (sku, cost, effective_from) values ('${SKU16}', 60000, '2026-01-01')`);
    await q(`begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${U}', true) \\g /dev/null\nselect public.hh86_kho_bat(gen_random_uuid(), '${SKU16}', '[{"qty":100,"cost":60000}]') \\g /dev/null\n commit`); };
  const ton16 = async () => Number(await q(`select coalesce(sum(qty), 0)::float8 from public.stock_moves where sku = '${SKU16}'`));
  const so16 = async (k, dau) => ({ ...await db(k.kh), nhapTrong: Number(await q(`select count(*) from public.orders o where customer_id = '${k.kh}' and status = 'draft'`)), ton: await ton16() - dau });
  const DON16 = { "nợ": [null, { don: 1, thu: [], phi: [], no: 100000, nhapTrong: 0, ton: -1 }], "trả một phần, có chi phí": ["40000", { don: 1, thu: [40000], phi: [12000], no: 60000, nhapTrong: 0, ton: -1 }] };
  const TRONGMAN = `const a=document.activeElement;return a.id==="save-order"?"LƯU":document.querySelector("#saved").contains(a)||document.querySelector("#slip").contains(a)?"trong":a===document.body?"trống":(a.id||a.tagName)`;
  // Dựng một đơn, lưu xong, trả lại { k, dau, sauLuu: số lệnh ghi của lần lưu }. hong: tải lại hỏng ngay sau lần ghi cuối.
  const lap16 = async (loai, hong) => {
    await kho16(); const [tra] = DON16[loai], k = await dung({ sp: SKU16, lan: 1, bp: 0, tra }), dau = await ton16(); if (tra) { await t.go(PHI, "12000"); await t.bam("#exp-add"); }
    if (hong) loiMay.docHong = tra ? "payments" : "orders"; await denNut(LUU); await t.enter(); await xong(); await nghi(200); ok(hong ? "tải lại hỏng: màn chỉ mời tải lại trang" : "màn Đã lưu đủ nút", await thay("#saved [data-reload-page]") === !!hong && await thay("#saved [data-again]") === !hong); return { k, dau, sauLuu: ghi.length };
  };
  const soat16 = async (x, loai, ten) => { await nghi(500); ok(`${ten}: 0 lệnh ghi thêm`, ghi.length === x.sauLuu, tenGhi0().slice(x.sauLuu)); bang(`${ten}: PostgreSQL vẫn một đơn, không đơn nháp trống, thu, chi phí, nợ, tồn không đổi`, await so16(x.k, x.dau), DON16[loai][1]); };
  const buoc16 = { "Tab": () => t.tab(), "Shift+Tab": () => chenPhim("Shift+Tab") };
  // Đi bằng phím tới nút Lưu phía sau rồi nhấn. Trả lại các chỗ con trỏ đã qua.
  const toiLuu16 = async (cach16, phim) => { const qua = []; for (let i = 0; i < 60; i++) { await buoc16[cach16](); const a = await t.js(TRONGMAN); qua.push(a); if (a === "LƯU") { await nghi(700); if (phim === "Enter") await t.enter(); else await cach(); break; } if (i > 12 && !qua.some(y => y !== "trong")) break; } return qua; };
  const huy16 = () => { loiMay.docHong = null; };
  for (const hong of [false, true]) for (const loai of Object.keys(DON16)) for (const cach16 of Object.keys(buoc16)) for (const phim of ["Enter", "phím cách"]) await chay(`S/C16/${hong ? "tải lại hỏng" : "lưu xong"}/${loai}/${cach16} rồi ${phim}`, async () => { try {
    const x = await lap16(loai, hong), qua = await toiLuu16(cach16, phim); ok("con trỏ chỉ đi trong màn Đã lưu", qua.every(y => y === "trong"), qua); await soat16(x, loai, `${cach16} rồi ${phim}`);
  } finally { huy16(); } });
  for (const hong of [false, true]) await chay(`S/C16/${hong ? "tải lại hỏng" : "lưu xong"}/cách khác`, async () => { try {
    const x = await lap16("nợ", hong); for (let i = 0; i < 3; i++) await t.enter(); await cach(); await soat16(x, "nợ", "Enter ba lần, phím cách ngay sau khi lưu"); ok("màn Đã lưu còn mở, không bấm nhầm nút nào", await thay("#saved"));
    ok("nút Lưu phía sau tắt", await t.js('return document.getElementById("save-order").disabled')); ok("chỗ nút Lưu không bấm xuyên được", await t.js('const b=document.getElementById("save-order"),r=b.getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e!==b&&!b.contains(e)'));
    await nghi(700); await t.js('const b=document.getElementById("save-order");b.focus();b.click()'); await nghi(700); await t.js('const b=document.getElementById("save-order");b.disabled=false;b.click()'); await soat16(x, "nợ", "bật nút bằng mã rồi bấm: app từ chối đơn đã xong");
    if (hong) { huy16(); await t.bam("#saved [data-reload-page]"); await cho(() => t.js('return document.readyState==="complete"&&!document.getElementById("app-shell").hidden&&document.getElementById("saved").hidden'), "trang tải lại"); await t.bam('.tab[data-screen="customers"]'); await soat16(x, "nợ", "tải lại trang"); return; }
    await t.bam("#saved [data-again]"); ok("nhập đơn mới: phía sau dùng lại được", !await t.js('return document.getElementById("app-shell").inert')); ghi.length = 0;
    await t.bam("#pick-customer"); await t.bam(`#picker-list [data-pick="${x.k.kh}"]`); await t.bam(`#product-buttons [data-sku="${SKU16}"]`); await t.bam(`#product-buttons [data-sku="${SKU16}"]`); await denNut(LUU); await t.enter(); await xong(); bang("đơn mới 2 kg lưu bình thường, một lần", await so16(x.k, x.dau), { don: 2, thu: [], phi: [], no: 300000, nhapTrong: 0, ton: -3 });
  } finally { huy16(); } });
  await chay("S/C16/phiếu giao mở từ màn Đã lưu", async () => { const x = await lap16("nợ"); await t.bam("#saved [data-slip-saved]"); await cho(() => t.js('return !document.getElementById("slip").hidden&&!document.querySelector("[data-slip-loading]")'), "phiếu giao"); for (const b of Object.keys(buoc16)) { const qua = await toiLuu16(b, "Enter"); ok(`phiếu mở, ${b}: con trỏ chỉ đi trong màn`, qua.every(y => y === "trong"), qua); } await t.bam("#slip [data-close-slip]"); const qua = await toiLuu16("Tab", "Enter"); ok("đóng phiếu: con trỏ vẫn chỉ đi trong màn Đã lưu", qua.every(y => y === "trong"), qua); await soat16(x, "nợ", "mở phiếu rồi đóng"); await t.bam("#saved [data-tocustomers]"); ok("về danh sách: phía sau dùng lại được", !await t.js('return document.getElementById("app-shell").inert')); });
  // Chờ THẬT quá 30 phút (mốc nghi trùng của máy chủ): bản cũ thành đơn thật thứ hai. Lâu nên chỉ chạy khi CHO30=1; không chạy thì in rõ, không tính là đạt.
  if (!process.env.CHO30) console.log(`CHƯA CHẠY S/C16/chờ thật 31 phút (${m}): cần CHO30=1`);
  else for (const hong of [false, true].slice(0, process.env.CHO30 === "2" ? 2 : 1)) await chay(`S/C16/chờ thật 31 phút${hong ? ", tải lại hỏng" : ""}`, async () => { try {
    const x = await lap16("nợ", hong), luc = Date.now(); while (Date.now() - luc < 31 * 60000) { await nghi(30000); await t.js("return 1"); }
    ok("đơn đầu đã quá 30 phút theo giờ máy chủ", await q(`select now() - min(created_at) > interval '30 minutes' from public.orders where customer_id = '${x.k.kh}'`) === "t"); const qua = await toiLuu16("Tab", "Enter"); await nghi(1500); await t.js('const b=document.getElementById("save-order");b.disabled=false;b.click()'); await nghi(1500);
    ok("con trỏ chỉ đi trong màn Đã lưu", qua.every(y => y === "trong"), qua); await soat16(x, "nợ", "sau 31 phút");
  } finally { huy16(); } });
  // C16]
  return { t, db, TRONG, hoi, loi, tenGhi, xong, chuTien, ghiNhan, dauTien, chayC, doMoc, batTra: async () => { await t.bam("#paid-now"); await t.bam('#paid-method [data-pm="cash"]'); }, cho7: { vua, toiNut, giuLap, lapPhim, matTha, danhDau, ngheLap, cachLap, chenPhim, luuLai, motDon, DB8, MUON, cach, KEM }, nen11: { voiNen, DONG11, luuXong } };   // go_so_ngau_nhien.cjs dùng chung
};
