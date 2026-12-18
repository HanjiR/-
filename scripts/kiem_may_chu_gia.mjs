// Kiểm máy chủ giả của các bộ thử trình duyệt (Codex 0514ca9..2316084 mục 6, 18/12/2026): máy chủ giả phải trả dữ liệu ĐÚNG với
// nội dung đã gửi, lưu vào db, GET đọc lại từ db; không trả kết quả cố định (cố định thì che lỗi app đọc sai câu trả lời,
// ví dụ lỗi 8: thiếu grand_total vẫn "thành công" vì máy chủ giả luôn trả 100.000).
// Chạy: node scripts/kiem_may_chu_gia.mjs            (máy chủ giả dùng chung may_chu_gia.cjs)
//       node scripts/kiem_may_chu_gia.mjs --mau-cu   (mẫu máy chủ giả cũ, trả kết quả cố định — phải KHÔNG ĐẠT)
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const gia = require("./may_chu_gia.cjs");
const OLD = process.argv.includes("--mau-cu");
// Mẫu cũ (chép nguyên cách trả lời của thu_trinh_duyet_ghi_nhieu_buoc.cjs ở 2316084): ghi gì cũng trả một dòng cố định, GET trả bảng ban đầu.
function mauCu(T) {
  return { db: T, async handle(rt, req, u) {
    const tbl = u.pathname.split("/").pop(), single = /pgrst\.object/.test(req.headers()["accept"] || "");
    if (req.method() !== "GET") return rt.fulfill({ json: single ? { id: "new", order_no: 9001, grand_total: 100000, status: "delivered" } : [{ id: "new" }] });
    return rt.fulfill({ json: T[tbl] !== undefined ? T[tbl] : [] });
  } };
}
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };
// Gọi máy chủ giả như Playwright gọi (rt.fulfill, req.method/headers/postDataJSON, URL).
async function call(m, method, pathq, body, single) {
  const u = new URL("https://mock.supabase.co/rest/v1/" + pathq);
  let res;
  const rt = { fulfill: r => { res = r; } };
  const req = { method: () => method, headers: () => ({ accept: single ? "application/vnd.pgrst.object+json" : "application/json" }), postDataJSON: () => body };
  await m.handle(rt, req, u);
  return { status: res.status || 200, json: res.json };
}
(async () => {
  const T = { orders: [], order_lines: [], order_expenses: [], payments: [] };
  const m = OLD ? mauCu(T) : gia(T);
  const a = await call(m, "POST", "orders?select=order_no", { id: "A", customer_id: "c1" }, true);
  const b = await call(m, "POST", "orders?select=order_no", { id: "B", customer_id: "c1" }, true);
  ok("tạo đơn: trả đúng đơn đã gửi (id A)", a.json && a.json.id === "A" && a.json.customer_id === "c1", a.json);
  ok("hai đơn có số đơn khác nhau", a.json && b.json && a.json.order_no !== b.json.order_no, [a.json, b.json]);
  const g = await call(m, "GET", "orders?select=*&id=eq.A");
  ok("GET đọc lại đơn A từ db", Array.isArray(g.json) && g.json.length === 1 && g.json[0].id === "A", g.json);
  await call(m, "POST", "order_lines?select=id", [{ id: "L1", order_id: "A", sku: "S", qty_ordered: 3, unit_price: 50000 }]);
  const d = await call(m, "PATCH", "orders?id=eq.A&select=order_no,grand_total", { status: "delivered" }, true);
  ok("giao đơn: tổng tính từ dòng đã ghi (150.000), không cố định", d.json && d.json.grand_total === 150000, d.json);
  const g2 = await call(m, "GET", "orders?select=*&id=eq.A");
  ok("GET đọc lại trạng thái đã giao", g2.json && g2.json[0] && g2.json[0].status === "delivered", g2.json);
  const p = await call(m, "POST", "payments?select=status,amount", { customer_id: "c1", amount: 1234, req_id: "R1" }, true);
  ok("khoản thu: trả đúng số tiền đã gửi", p.json && p.json.amount === 1234, p.json);
  const p2 = await call(m, "POST", "payments?select=status", { customer_id: "c1", amount: 1234, req_id: "R1" }, true);
  ok("gửi lại cùng mã lần ghi, cùng nội dung: 400, HH86_REQ_ID_DONE (máy chủ kiểm mã trước)", p2.status === 400 && p2.json && p2.json.message === "HH86_REQ_ID_DONE", p2);
  const p3 = await call(m, "POST", "payments?select=status", { customer_id: "c1", amount: 999, req_id: "R1" }, true);
  ok("cùng mã, nội dung khác: 400, HH86_REQ_ID_CONFLICT", p3.status === 400 && p3.json && p3.json.message === "HH86_REQ_ID_CONFLICT", p3);
  const g3 = await call(m, "GET", "payments?select=*&req_id=eq.R1");
  ok("GET theo mã lần ghi: đúng một dòng", Array.isArray(g3.json) && g3.json.length === 1, g3.json);
  // Codex 2316084..0785853 mục III: hai dòng cùng mã trong MỘT lần gửi: máy chủ thật chặn dòng sau và hủy cả lần gửi.
  const e1 = await call(m, "POST", "order_expenses?select=id", [{ order_id: "A", kind: "ice", amount: 5000, req_id: "R2" }, { order_id: "A", kind: "ice", amount: 5000, req_id: "R2" }]);
  ok("hai dòng cùng mã trong một lần gửi: bị chặn (400 HH86_REQ_ID_DONE)", e1.status === 400 && e1.json && e1.json.message === "HH86_REQ_ID_DONE", e1);
  const g4 = await call(m, "GET", "order_expenses?select=*&req_id=eq.R2");
  ok("hai dòng cùng mã trong một lần gửi: không ghi dòng nào", Array.isArray(g4.json) && g4.json.length === 0, g4.json);
  console.log(`Máy chủ giả trả đúng nội dung đã gửi${OLD ? " (mẫu cũ)" : ""}: ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})();
