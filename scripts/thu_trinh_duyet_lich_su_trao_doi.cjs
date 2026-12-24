// Thử "Lịch sử trao đổi" với khách (chủ yêu cầu 24/12/2026: khách phản hồi ra sao phải được lưu lại hết) bằng máy chủ giả, dữ liệu giả, ở 1440×900, 1280×800, 390×844.
//   Mục riêng trong hồ sơ cả khách Đã mua và Tiềm năng: mới nhất trên cùng, đủ mọi điều đã lưu, không cắt chữ, giữ chỗ xuống dòng.
//   Dán quá 1.000 chữ cái thì báo và giữ nguyên, không tự cắt. Lỗi mạng thì giữ chữ đang nhập.
// Chạy: node scripts/thu_trinh_duyet_lich_su_trao_doi.cjs. Thư mục app khác: HH86_APP; cổng: HH86_PORT.
const { chromium } = require("playwright"), M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT || 8833), CO = [[1440, 900], [1280, 800], [390, 844]];
let pass = 0, total = 0;
const ok = (ten, dung, ct) => { total++; if (dung) pass++; else console.log("KHÔNG ĐẠT: " + ten + (ct !== undefined ? "  " + JSON.stringify(ct) : "")); };
const vn = iso => iso.split("-").reverse().join("/"), ngay = n => M.ad(M.today, n);
const CHAT = "Khách: giá thế nào em\nShop: dạ em gửi bảng giá\nKhách: <b>để chị xem</b>", DAI = "Đoạn chat mẫu ".repeat(71).trim() + " HẾT", KENH = { call: "Gọi", zalo: "Zalo", facebook: "Facebook", shop: "Tại cửa hàng" };
function duLieu(T) {
  const khach = (id, i) => T.customers.push({ id, code: "KH-03" + String(i).padStart(2, "0"), name: "Mẫu Khách " + id, group_code: "HST", owner_id: M.U, status: "active", phone: "09440000" + (10 + i), other_contact: null, area: null, note: null, delivery_place: null, manual_cycle_days: null, pay_days: null, surcharge_bp: null });
  ["a", "b", "n"].forEach(khach); T.contacts = [];
  const lh = (cid, n, o) => T.contacts.push(Object.assign({ id: cid + n, customer_id: cid, contacted_at: ngay(-n) + "T03:05:00Z", task_group: "care", action: "response", channel: "call", response_code: null, customer_said: null, next_step: null, call_back_on: null, promised_pay_on: null, outcome: null, lost_reason: null, created_by: M.U }, o));
  lh("a", 9, { channel: "shop", customer_said: DAI }); lh("a", 2, { channel: "facebook", customer_said: CHAT, next_step: "Gửi mẫu dòng 340", call_back_on: ngay(2) }); lh("a", 5, { channel: "zalo", outcome: "lost", lost_reason: "Đã có mối quen", customer_said: "Thôi em" });
  lh("c1", 1, { task_group: "debt", customer_said: "Mai chuyển", promised_pay_on: ngay(1), next_step: "Nhắc lại chiều mai" }); for (let i = 1; i <= 23; i++) lh("n", i, { customer_said: "Lần thứ " + i });
}
const chu = (pg, s) => pg.$eval(s, e => e.hidden ? "" : e.innerText), dong = pg => pg.$$eval("#sheet .contact-list li:not(.muted)", xs => xs.map(x => x.innerText));
const tran = pg => pg.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll("#screen-customers *, #sheet:not([hidden]) *, #cresp:not([hidden]) *")].filter(e => e.offsetParent && !e.closest(".chips") && e.getBoundingClientRect().right > w + 1).map(e => e.className || e.tagName).slice(0, 5); });

(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  const thu = async (ten, f) => { try { await f(); } catch (e) { ok(ten + ": chạy hết bài", false, String(e.message).slice(0, 300)); } };
  const mo = async (w, h, tuy = {}) => { const pg = await M.mo(browser, PORT, w, h, Object.assign({ truoc: duLieu }, tuy)); await pg.click('.tab[data-screen="customers"]'); await pg.click('[data-ctab="lead"]'); return pg; };
  const hoSo = (pg, id) => pg.click(`li[data-id="${id}"] :is(.nm, .card-top)`);

  for (const [w, h] of CO) await thu(`xem ${w}`, async () => {
    const pg = await mo(w, h), the = await chu(pg, 'li[data-id="a"]');
    ok(`${w} thẻ Tiềm năng: ngày và một dòng tóm lần gần nhất`, the.includes(vn(ngay(-2))) && /Khách: giá thế nào em Shop/.test(the) && (await pg.locator('li[data-id="a"] .lead-said').boundingBox()).height < 24, the);
    ok(`${w} thẻ: chưa trao đổi lần nào thì không có dòng tóm`, await pg.locator('li[data-id="b"] .lead-said').count() === 0); ok(`${w} danh sách: không tràn ngang`, !(await tran(pg)).length, await tran(pg));
    await hoSo(pg, "a"); const d = await dong(pg);
    ok(`${w}: mới nhất trên cùng`, d.length === 3 && [2, 5, 9].every((n, i) => d[i].includes(vn(ngay(-n)))), d.map(x => x.slice(0, 40)));
    ok(`${w}: đủ ngày giờ, kênh, lời khách nguyên dòng, bước tiếp, hẹn gọi, người ghi`, ["10:05", "Facebook", CHAT, "Bước tiếp theo: Gửi mẫu dòng 340", "Hẹn gọi lại " + vn(ngay(2)), "Chủ (mẫu)"].every(x => d[0].includes(x)), d[0]);
    ok(`${w}: đủ kết quả và lý do không mua`, /Zalo/.test(d[1]) && /Không mua: Đã có mối quen/.test(d[1]), d[1]); ok(`${w}: chữ dài gần 1.000 hiện đủ tới chữ cuối`, d[2].includes(DAI) && /Tại cửa hàng/.test(d[2]), d[2].length);
    ok(`${w}: chữ có dạng HTML chỉ là chữ`, await pg.locator("#sheet .talk-said b").count() === 0); ok(`${w} hồ sơ: không tràn ngang`, !(await tran(pg)).length, await tran(pg));
    const vt = await pg.evaluate(() => { const y = s => document.querySelector(s).getBoundingClientRect().top; return [y("#sheet [data-talks]"), y("#sheet [data-timeline]"), y("#sheet .hist-list")]; }); ok(`${w}: mục riêng, đứng trước Dòng thời gian và đơn hàng`, vt[0] < vt[1] && vt[1] < vt[2], vt);
    const tl = await pg.$$eval('#sheet [data-tl="contact"]', xs => xs.map(x => x.innerText)); ok(`${w} Dòng thời gian: cũng có bước tiếp, hẹn gọi, lý do không mua`, /Gửi mẫu dòng 340/.test(tl[0]) && tl[0].includes("Hẹn gọi lại " + vn(ngay(2))) && /Không mua: Đã có mối quen/.test(tl[1]), tl);
    await pg.click("#sheet [data-close]"); await hoSo(pg, "b"); ok(`${w}: chưa trao đổi thì nói rõ, vẫn có nút ghi`, /Chưa có lần trao đổi nào/.test(await chu(pg, "#sheet .contact-list")) && await pg.isVisible("#sheet [data-talk]")); await pg.click("#sheet [data-close]");
    await hoSo(pg, "n"); const n1 = (await dong(pg)).length; await pg.click("#sheet [data-talkmore]"); const n2 = (await dong(pg)).length; await pg.click("#sheet [data-talkmore]"); const x = await dong(pg);
    ok(`${w}: nhiều lần thì xem thêm được tới lần đầu tiên`, n1 === 10 && n2 === 20 && x.length === 23 && /Lần thứ 23/.test(x[22]) && await pg.locator("#sheet [data-talkmore]").count() === 0, [n1, n2, x.length]); await pg.click("#sheet [data-close]");
    await pg.click('[data-ctab="bought"]'); await pg.click('li[data-id="c1"]'); const m = await dong(pg); ok(`${w} khách đã mua: có lịch sử trao đổi, hẹn trả, bước tiếp`, m.length === 1 && /Mai chuyển/.test(m[0]) && m[0].includes("Hẹn trả " + vn(ngay(1))) && /Nhắc lại chiều mai/.test(m[0]), m);
    ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
  });

  for (const [w, h] of [CO[0], CO[2]]) await thu(`ghi ${w}`, async () => {
    const pg = await mo(w, h); await hoSo(pg, "b"); await pg.click("#sheet [data-talk]");
    ok(`${w}: Ghi trao đổi mở đúng khách, hỏi chuyện gì`, /Mẫu Khách b/.test(await chu(pg, "#cresp-name")) && await pg.inputValue("#cresp-group") === ""); await pg.click('#cresp-kinds [data-kind="care"]'); await pg.click('#cresp-channels [data-ch="zalo"]');
    const qua = "Chữ mẫu ".repeat(150).trim(); await pg.fill("#cresp-said", ""); await pg.$eval("#cresp-said", (e, s) => { e.focus(); document.execCommand("insertText", false, s); }, qua); ok(`${w}: dán dài thì giữ đủ chữ, đếm rõ đã quá`, await pg.inputValue("#cresp-said") === qua && /1\.199\/1\.000/.test(await chu(pg, "#cresp-count")), [(await pg.inputValue("#cresp-said")).length, await chu(pg, "#cresp-count")]);
    const c0 = pg.T.contacts.length; await pg.click("#cresp-save"); await pg.waitForTimeout(200); ok(`${w}: quá 1.000 thì báo, không gửi, không cắt`, /dài 1\.199 chữ cái, mỗi lần ghi tối đa 1\.000/.test(await chu(pg, "#cresp-error")) && pg.T.contacts.length === c0 && await pg.inputValue("#cresp-said") === qua, await chu(pg, "#cresp-error"));
    ok(`${w} ô ghi: không tràn ngang`, !(await tran(pg)).length, await tran(pg)); const vua = "ă".repeat(998) + "😀😀"; await pg.fill("#cresp-said", vua); await pg.fill("#cresp-next", "x".repeat(501)); await pg.click("#cresp-save"); await pg.waitForTimeout(200); ok(`${w}: bước tiếp theo quá 500 cũng báo rõ`, /Bước tiếp theo.*501.*500/.test(await chu(pg, "#cresp-error")), await chu(pg, "#cresp-error"));
    await pg.fill("#cresp-next", ""); await pg.click("#cresp-save"); await pg.waitForTimeout(400); const g = pg.T.contacts.find(x => x.customer_id === "b") || {};
    ok(`${w}: đúng 1.000 chữ (đếm như máy chủ) thì lưu đủ; chỉ cần kênh và nội dung`, g.customer_said === vua && g.channel === "zalo" && g.action === "response" && !await pg.isVisible("#cresp"), g.channel);
    ok(`${w}: lưu xong hồ sơ có ngay dòng mới`, (await dong(pg)).length === 1 && (await dong(pg))[0].includes("😀😀")); await pg.click("#sheet [data-close]");
    await pg.click('li[data-id="b"] [data-lsched]'); await pg.fill("#csched-next", "y".repeat(501)); await pg.click("#csched-save"); await pg.waitForTimeout(200); ok(`${w}: hẹn gọi, bước tiếp quá dài cũng báo, giữ chữ`, /501/.test(await chu(pg, "#csched-error")) && (await pg.inputValue("#csched-next")).length === 501); await pg.click("#csched-cancel");
    await pg.click('[data-ctab="bought"]'); await pg.click('li[data-id="c1"]'); await pg.click("#sheet [data-talk]"); ok(`${w}: khách đang nợ thì hỏi rõ, không tự xếp vào nhóm công nợ`, await pg.inputValue("#cresp-group") === "" && await pg.locator("#cresp-kinds button").count() === 2); ok(`${w}: không lỗi trang`, !pg.loi.length, pg.loi); await pg.close();
    let hong = 400; const p2 = await mo(w, h, { nut: async (b, pt) => b === "contacts" && pt === "POST" && hong ? { status: hong, json: { code: "P0001", message: "HH86_DATE_IN_PAST" } } : null }); await hoSo(p2, "b"); await p2.click("#sheet [data-talk]"); await p2.click('#cresp-kinds [data-kind="care"]'); await p2.fill("#cresp-said", CHAT); await p2.click("#cresp-save"); await p2.waitForTimeout(400);
    ok(`${w}: máy chủ từ chối thì báo, giữ nguyên chữ`, /Chưa lưu được/.test(await chu(p2, "#cresp-error")) && await p2.inputValue("#cresp-said") === CHAT, await chu(p2, "#cresp-error")); hong = 504; await p2.click("#cresp-save"); await p2.waitForTimeout(1500);
    ok(`${w}: mất phản hồi thì báo chưa rõ, giữ nguyên chữ`, /Chưa rõ/i.test(await chu(p2, "#cresp-error")) && await p2.inputValue("#cresp-said") === CHAT, await chu(p2, "#cresp-error")); await p2.close();
  });

  await thu("quyền", async () => {
    const p = await mo(1440, 900, { role: "accountant" }); await hoSo(p, "a"); await p.click("#sheet [data-talk]"); ok("kế toán: ghi được, chỉ nhóm công nợ như quyền máy chủ", await p.$$eval("#cresp-group option", xs => xs.map(x => x.value).join()) === "debt"); await p.close();
  });
  await browser.close(); may.close();
  console.log(`Bộ thử trình duyệt Lịch sử trao đổi: ${pass}/${total} đạt`); process.exit(pass === total ? 0 : 1);
})();
