// Thử lời báo khi sửa nợ đầu kỳ mà chưa rõ kết quả (Antigravity 9cd7d82 lỗi 4) bằng máy chủ giả, dữ liệu giả, ở 1440×900 và 390×844.
//   Chỉ nói "Đã tải lại" khi đọc lại được thật; đang đọc thì nói đang tải lại; đọc hỏng thì vẫn nói chưa rõ, kèm chưa tải lại được.
// Chạy: node scripts/thu_trinh_duyet_sua_no_dau_ky_chua_ro.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8839);
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const cho = ms => new Promise(z => setTimeout(z, ms));
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  // hong: bảng nào đọc hỏng sau lần sửa. "chung" là số liệu chung (bảng khách), "ds" là danh sách nợ đầu kỳ.
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const [ten, ma, hong] of [["đọc lại được", 504, ""], ["danh sách đọc hỏng", 504, "ds"], ["số liệu chung đọc hỏng", 504, "chung"], ["thất bại chắc chắn", 400, ""]]) try {
    let sau = false, giu = true; const tha = []; let gui = 0;
    const dong = { id: "dk1", customer_id: "c3", source_kind: "opening", goods_amount: 500000, surcharge_amount: 0, total_amount: 500000, arisen_on: M.ad(M.today, -30), due_on: M.ad(M.today, -5), note: "Ghi chú cũ", evidence_source: "zalo", evidence_note: "Tin mẫu", voided_at: null, void_reason: null, created_at: "2026-12-01T03:00:00+00:00", created_by: M.U };
    const p = await M.mo(browser, PORT, w, h, { truoc: T => { T.receivables = [dong]; T.receivable_balances.push({ id: "dk1", order_id: null, customer_id: "c3", source_kind: "opening", arisen_on: dong.arisen_on, due_on: dong.due_on, goods_due: 500000, surcharge_due: 0, total_outstanding: 500000, goods_paid: 0, surcharge_paid: 0, voided_at: null }); },
      nut: async (b, pt, than, q) => {
        if (b === "receivables" && pt === "PATCH") { gui++; sau = true; return { status: ma, json: ma === 504 ? {} : { code: "42501", message: "permission denied" } }; }
        if (pt !== "GET" || !sau) return null;
        if (giu && (b === "receivables" || b === "customers")) await new Promise(z => tha.push(z));
        if (hong === "ds" && b === "receivables" || hong === "chung" && b === "customers" && q.get("limit") !== "1") return { status: 503, json: { message: "máy chủ giả bận" } };
        if (b === "receivable_balances" && /opening/.test(q.get("source_kind") || "")) return { status: 200, json: p.T.receivable_balances.filter(x => x.source_kind === "opening") };
        return null; } });
    const R = `${w} ${ten}`, bao = () => p.$eval("[data-od-error]", e => e.textContent).catch(() => "");
    await p.click('.tab[data-screen="report"]'); await p.click('[data-go="opening"]'); await p.click('[data-od-edit="dk1"]'); await p.fill("#od-e-note", "Ghi chú mới"); await p.click('[data-od-esave="dk1"]'); await cho(400); const giua = await bao();
    if (ma === 504) ok(`${R}: đang tải lại thì chưa nói đã tải lại`, /Chưa rõ máy chủ đã lưu/.test(giua) && !/Đã tải lại/.test(giua), giua);
    giu = false; tha.splice(0).forEach(f => f()); await cho(hong ? 9000 : 1500); const d = await bao(), thanh = await p.$eval("#data-error", e => e.hidden ? "" : e.textContent);
    if (ma === 400) ok(`${R}: báo không lưu được như trước`, /^Không lưu được/.test(d) && !/tải lại/i.test(d), d);
    else if (!hong) ok(`${R}: báo chưa rõ, đã tải lại; danh sách còn đó`, /Chưa rõ máy chủ đã lưu lần sửa hay chưa\. Đã tải lại/.test(d) && await p.locator('[data-od-edit="dk1"]').count() === 1, d);
    else { ok(`${R}: vẫn báo chưa rõ, nói chưa tải lại được, không nói đã tải lại`, /Chưa rõ máy chủ đã lưu/.test(d) && /chưa tải lại được/.test(d) && !/Đã tải lại/.test(d), d); if (hong === "ds") ok(`${R}: có lý do đọc hỏng`, /Không tải được danh sách nợ đầu kỳ/.test(d), d); else ok(`${R}: thanh lỗi chung vẫn báo chưa rõ`, /[Cc]hưa rõ/.test(thanh), thanh); }
    ok(`${R}: chỉ gửi một lần, không lỗi trang`, gui === 1 && !p.loi.length, [gui, p.loi]); await p.close();
  } catch (e) { ok(`${w} ${ten}: chạy hết bài`, false, String(e.message).slice(0, 300)); }
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Sửa nợ đầu kỳ chưa rõ: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
