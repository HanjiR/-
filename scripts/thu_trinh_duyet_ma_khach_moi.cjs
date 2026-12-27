// Thêm khách khi máy khác vừa thêm (28/12/2026): mã đã có người dùng thì tự lấy mã kế tiếp; trùng tên hoặc số điện thoại với khách vừa thêm đó thì
// vẫn hỏi, chưa ghi gì. Máy chủ giả chặn trùng mã như customers_code_key. Chỉ dữ liệu giả. Chạy: node scripts/thu_trinh_duyet_ma_khach_moi.cjs
const { chromium } = require("playwright");
const M = require("./mock_bo_cuc.cjs");
const PORT = Number(process.env.HH86_PORT) || 8857;
let dat = 0, hong = 0; const ok = (t, c, x) => { if (c) dat++; else { hong++; console.log("KHÔNG ĐẠT: " + t, x === undefined ? "" : JSON.stringify(x).slice(0, 400)); } };
(async () => {
  const may = M.taoMay(); await new Promise(r => may.listen(PORT, r)); const browser = await chromium.launch();
  // an: các mã máy chủ đã có mà người này không đọc thấy (bán hàng không thấy khách người khác). ma: lỗi khác thay cho trùng mã.
  const moMan = async (w, h, tuy = {}) => { const gui = [], an = new Set(tuy.an || []); let T;
    const p = await M.mo(browser, PORT, w, h, { truoc: x => { T = x; }, nut: (ten, pt, than) => {
      if (ten !== "customers" || pt !== "POST") return null;
      gui.push(than.code);
      if (tuy.loi) return tuy.loi;
      if (an.has(than.code) || T.customers.some(c => c.code === than.code)) return { status: 409, json: { code: "23505", message: 'duplicate key value violates unique constraint "customers_code_key"', details: null, hint: null } };
      const row = Object.assign({}, T.customers[0], { id: "moi" + gui.length, nickname: null, lead_color: null, note: null, other_contact: null, area: null }, than); T.customers.push(row); return { status: 201, json: row };
    } });
    p.gui = gui; p.so = () => T.customers.length; p.chu = s => p.$eval(s, e => e.hidden ? "" : e.innerText);
    p.mayKhac = (name, phone) => { const n = Math.max(...T.customers.map(c => Number(c.code.slice(3)))) + 1; T.customers.push(Object.assign({}, T.customers[0], { id: "khac" + n, code: "KH-" + String(n).padStart(4, "0"), name, phone })); };
    p.nhap = async (name, phone) => { await p.click('.tab[data-screen="order"]'); await p.click("#pick-customer"); await p.click("#new-customer-open"); await p.fill("#nc-name", name); await p.fill("#nc-phone", phone); await p.selectOption("#nc-group", { index: 1 }); };
    p.luu = async () => { await p.click("#nc-save"); await p.waitForFunction(() => document.getElementById("picker").hidden || !document.getElementById("nc-save").disabled); };
    return p; };
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    let p = await moMan(w, h), n = p.so(); const ke = k => "KH-" + String(n + k).padStart(4, "0");
    await p.nhap("Tiệm Giả Lập Xanh", "0988111222"); p.mayKhac("Quán Mẫu Đỏ Rực", "0977333444"); p.mayKhac("Quầy Mẫu Tím Than", "0977333555"); await p.luu();
    ok(`${w} máy khác vừa thêm hai khách: tự lấy mã kế tiếp, thêm được ngay`, p.gui.join() === [ke(1), ke(3)].join() && p.so() === n + 3, [p.gui, p.so() - n]);
    ok(`${w} … đơn đang nhập là khách vừa thêm, đúng mã mới, không báo trùng mã`, (await p.chu("#order-customer")).includes("Tiệm Giả Lập Xanh") && (await p.chu("#order-customer")).includes(ke(3)), await p.chu("#order-customer")); ok(`${w} không lỗi trang`, !p.loi.length, p.loi); await p.close();

    for (const [ten, name, phone] of [["trùng số điện thoại", "Quán Mẫu Đỏ Rực", "0988 111 222"], ["trùng tên", "Tiệm Giả Lập Xanh", "0977333444"]]) {
      p = await moMan(w, h); await p.nhap("Tiệm Giả Lập Xanh", "0988111222"); p.mayKhac(name, phone); await p.luu();
      ok(`${w} máy khác vừa thêm khách ${ten}: hỏi, chưa ghi`, p.gui.length === 1 && p.so() === n + 1 && (await p.chu("#nc-warning")).includes(name) && /Máy khác vừa thêm/.test(await p.chu("#nc-error")), [p.gui, await p.chu("#nc-warning"), await p.chu("#nc-error")]);
      ok(`${w} … nội dung đã nhập còn nguyên`, await p.inputValue("#nc-name") === "Tiệm Giả Lập Xanh" && await p.inputValue("#nc-phone") === "0988111222"); if (process.env.HH86_ANH) await p.screenshot({ path: `${process.env.HH86_ANH}/ma_khach_${w}.png` });
      await p.luu(); await p.luu(); ok(`${w} … bấm "Vẫn thêm khách mới": thêm với mã kế tiếp`, p.gui.length === 2 && p.gui[1] === ke(2) && p.so() === n + 2, p.gui); ok(`${w} ${ten}: không lỗi trang`, !p.loi.length, p.loi); await p.close();
    }
    p = await moMan(w, h); await p.nhap("Tiệm Giả Lập Xanh", "0988111222"); p.mayKhac("Quán Mẫu Đỏ Rực", "0988111222"); await p.luu(); await p.click("#nc-warning .card"); ok(`${w} chọn khách vừa được máy khác thêm: đơn dùng khách đó, không thêm nữa`, (await p.chu("#order-customer")).includes("Quán Mẫu Đỏ Rực") && p.gui.length === 1, await p.chu("#order-customer")); await p.close();
    p = await moMan(w, h, { an: [ke(1), ke(2)] }); await p.nhap("Tiệm Giả Lập Xanh", "0988111222"); await p.luu();
    ok(`${w} mã của khách mình không thấy: thử tiếp tới mã còn trống`, p.gui.join() === [ke(1), ke(2), ke(3)].join() && p.so() === n + 1, p.gui); await p.close();
    p = await moMan(w, h, { loi: { status: 403, json: { code: "42501", message: "permission denied" } } }); await p.nhap("Tiệm Giả Lập Xanh", "0988111222"); await p.luu();
    ok(`${w} lỗi khác trùng mã: báo lỗi, không gửi lại`, p.gui.length === 1 && /Chưa thêm được khách/.test(await p.chu("#nc-error")), [p.gui, await p.chu("#nc-error")]); await p.close();
  }
  await browser.close(); may.close();
  console.log(`Bộ thử Mã khách mới: ${dat}/${dat + hong} đạt`); process.exit(hong ? 1 : 0);
})().catch(e => { console.log("KHÔNG ĐẠT:", e.message); process.exit(1); });
