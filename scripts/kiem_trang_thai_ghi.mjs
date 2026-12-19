// Bộ thử logic phân loại lỗi ghi (Codex 3f471f7..d210c5c lỗi 4, 17/12/2026): lỗi mạng, phản hồi bị cắt ("terminated"),
// 502, 503, 504, hết giờ là "chưa rõ" (máy chủ có thể đã nhận); máy chủ trả lời rõ là từ chối thì "thất bại".
// Chỉ dữ liệu giả. Chạy: node scripts/kiem_trang_thai_ghi.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const ws = er => { try { return L.writeStatus(er); } catch (e) { return "lỗi: " + e.message; } };
const unknown = {
  "mất kết nối (trình duyệt Chrome)": { message: "TypeError: Failed to fetch", httpStatus: 0 },
  "mất kết nối (Safari)": { message: "TypeError: Load failed" },
  "mất kết nối (Firefox)": { message: "NetworkError when attempting to fetch resource." },
  "phản hồi bị cắt giữa chừng (terminated)": { message: "TypeError: terminated" },
  "fetch failed (Node)": { message: "TypeError: fetch failed" },
  "hết giờ": { message: "AbortError: The operation was aborted due to timeout" },
  "502 Bad Gateway": { message: "<html>502 Bad Gateway</html>", httpStatus: 502 },
  "503 Service Unavailable": { message: "", httpStatus: 503 },
  "504 Gateway Timeout": { message: "<html><body>504 Gateway Time-out</body></html>", httpStatus: 504 },
  "504 không có mã, chỉ có chữ": { message: "504 Gateway Time-out" },
  "408 hết giờ yêu cầu": { message: "", httpStatus: 408 },
  // Codex d210c5c..0514ca9 lỗi 2: phản hồi đọc không được (máy chủ có thể đã ghi).
  "2xx JSON hỏng (supabase-js trả lỗi kèm mã 201)": { message: '{"id":"p9","amount":2000', httpStatus: 201 },
  "lỗi dạng chuỗi, HTTP 500 (đã đổi thành đối tượng, giữ mã)": { message: "upstream reset", httpStatus: 500 },
  "HTTP 500 không có mã lỗi PostgreSQL": { message: "<html>Internal Server Error</html>", httpStatus: 500 },
  "thiếu kết quả bắt buộc": { message: "HH86_NO_RESULT", hh86Unreadable: true, httpStatus: 201 },
};
for (const [n, er] of Object.entries(unknown)) ok(`chưa rõ: ${n}`, ws(er) === "unknown", ws(er));
const failed = {
  "máy chủ từ chối (HH86_MONTH_CLOSED, 400)": { code: "P0001", message: "HH86_MONTH_CLOSED", httpStatus: 400 },
  "thiếu quyền (403)": { code: "42501", message: "permission denied for table payments", httpStatus: 403 },
  "trùng mã (409)": { code: "23505", message: "duplicate key value violates unique constraint", httpStatus: 409 },
  "vi phạm ràng buộc (400)": { code: "23514", message: "new row violates check constraint", httpStatus: 400 },
  "phiên hết hạn (401)": { code: "PGRST301", message: "JWT expired", httpStatus: 401 },
  "máy chủ hủy câu lệnh vì quá giờ (57014): đã hủy, không ghi": { code: "57014", message: "canceling statement due to statement timeout", httpStatus: 500 },
};
for (const [n, er] of Object.entries(failed)) ok(`thất bại: ${n}`, ws(er) === "failed", ws(er));
// Codex 0514ca9..2316084 lỗi 8: trường bắt buộc theo từng thao tác.
const mf = (d, n) => { try { return L.missingFields(d, n).join(","); } catch (e) { return "lỗi: " + e.message; } };
ok("trường bắt buộc: đủ order_no, grand_total", mf({ order_no: 12, grand_total: 0 }, ["order_no", "grand_total"]) === "", mf({ order_no: 12, grand_total: 0 }, ["order_no", "grand_total"]));
ok("trường bắt buộc: thiếu grand_total", mf({ order_no: 12 }, ["order_no", "grand_total"]) === "grand_total", mf({ order_no: 12 }, ["order_no", "grand_total"]));
ok("trường bắt buộc: order_no null", mf({ order_no: null }, ["order_no"]) === "order_no", mf({ order_no: null }, ["order_no"]));
ok("trường bắt buộc: một dòng trong danh sách thiếu id", mf([{ id: "a" }, {}], ["id"]) === "id", mf([{ id: "a" }, {}], ["id"]));
ok("trường bắt buộc: danh sách rỗng là thiếu", mf([], ["id"]) === "id", mf([], ["id"]));
ok("trường bắt buộc: không đòi trường nào thì đủ", mf({}, []) === "", mf({}, []));
// Codex 2316084..0785853 lỗi 5, 8: kiểm KIỂU và CẤU TRÚC theo từng thao tác, kể cả RPC.
const RPC = ["status", "repeat"];
ok("RPC trả {} (HTTP 200): thiếu status, repeat", mf({}, RPC) === "status,repeat", mf({}, RPC));
ok("RPC trả status là số: thiếu status", mf({ status: 1, repeat: false }, RPC) === "status", mf({ status: 1, repeat: false }, RPC));
ok("RPC thiếu repeat: chưa rõ", mf({ status: "approved" }, RPC) === "repeat", mf({ status: "approved" }, RPC));
ok("RPC repeat là chuỗi \"false\": thiếu repeat", mf({ status: "approved", repeat: "false" }, RPC) === "repeat", mf({ status: "approved", repeat: "false" }, RPC));
ok("RPC đủ: approved, repeat false", mf({ status: "approved", repeat: false }, RPC) === "", mf({ status: "approved", repeat: false }, RPC));
ok("RPC trả chuỗi thay đối tượng: thiếu", mf("ok", RPC) === "status,repeat", mf("ok", RPC));
ok("RPC trả true: thiếu", mf(true, ["status"]) === "status", mf(true, ["status"]));
ok("danh sách có phần tử không phải đối tượng: thiếu", mf([{ id: "a" }, 5], ["id"]) === "id", mf([{ id: "a" }, 5], ["id"]));
ok("grand_total là chuỗi \"abc\": thiếu", mf({ order_no: 1, grand_total: "abc" }, ["order_no", "grand_total"]) === "grand_total", null);
ok("grand_total là chuỗi số \"100\": thiếu (phải là số nguyên)", mf({ order_no: 1, grand_total: "100" }, ["order_no", "grand_total"]) === "grand_total", null);
ok("grand_total lẻ 1,5: thiếu", mf({ order_no: 1, grand_total: 1.5 }, ["grand_total"]) === "grand_total", null);
ok("grand_total NaN: thiếu", mf({ grand_total: NaN }, ["grand_total"]) === "grand_total", null);
ok("amount âm vẫn là số nguyên hợp lệ", mf({ amount: -5000 }, ["amount"]) === "", null);
ok("status rỗng toàn dấu cách: thiếu", mf({ status: "  " }, ["status"]) === "status", null);
// addContact: chỉ cột NOT NULL là bắt buộc; cột được phép trống ("tên?") null là đủ, nhưng phải có trong kết quả.
const CN = ["id", "customer_id", "contacted_at", "task_group", "action", "channel", "response_code?", "customer_said?", "next_step?", "call_back_on?", "promised_pay_on?", "outcome?", "lost_reason?", "created_by?"];
const ct = { id: "x1", customer_id: "c1", contacted_at: "2026-12-18T03:00:00Z", task_group: "debt", action: "reminded", channel: "call", response_code: null, customer_said: null,
  next_step: null, call_back_on: null, promised_pay_on: null, outcome: null, lost_reason: null, created_by: null };
ok("liên hệ: cột được phép trống là null vẫn đủ", mf(ct, CN) === "", mf(ct, CN));
ok("liên hệ: thiếu hẳn cột được phép trống (cấu trúc sai) là thiếu", mf(Object.assign({}, ct, { outcome: undefined }), CN) === "outcome", null);
ok("liên hệ: thiếu task_group là thiếu", mf(Object.assign({}, ct, { task_group: null }), CN) === "task_group", null);
ok("liên hệ: contacted_at không phải thời điểm là thiếu", mf(Object.assign({}, ct, { contacted_at: "hôm qua" }), CN) === "contacted_at", null);
// Codex 0785853..27d793e lỗi 3: kiểu khóa id theo từng bảng (lấy từ migration).
const mt = (d, n, tb) => { try { return L.missingFields(d, n, tb).join(","); } catch (e) { return "lỗi: " + e.message; } };
for (const tb of ["order_line_costs", "month_closes", "settings", "group_prices", "product_costs", "expense_categories"])
  ok(`id số của bảng khóa số ${tb}: đủ`, mt({ id: 7 }, ["id"], tb) === "", mt({ id: 7 }, ["id"], tb));
ok("bảng khóa số: id 0 hay âm là thiếu", mt({ id: 0 }, ["id"], "month_closes") === "id" && mt({ id: -3 }, ["id"], "settings") === "id", null);
ok("bảng khóa số: id dạng chữ là thiếu", mt({ id: "7" }, ["id"], "order_line_costs") === "id", null);
ok("bảng khóa uuid (payments): id số là thiếu", mt({ id: 7 }, ["id"], "payments") === "id", null);
ok("bảng khóa uuid (payments): id chuỗi là đủ", mt({ id: "a1b2" }, ["id"], "payments") === "", null);
ok("category_id (expense_categories, bigint) là số: đủ", mt({ category_id: 7 }, ["category_id"], "monthly_expenses") === "", null);
// Codex 0785853..27d793e lỗi 7, 8: trạng thái phải thuộc tập hợp lệ của bảng; thao tác cần MỘT đối tượng mà nhận mảng là "chưa rõ".
const mo = (d, n, tb, one) => { try { return L.missingFields(d, n, tb, one).join(","); } catch (e) { return "lỗi: " + e.message; } };
ok("khoản thu: trạng thái lạ (approved không có ở payments) là thiếu", mo({ status: "approved" }, ["status"], "payments") === "status", mo({ status: "approved" }, ["status"], "payments"));
ok("khoản thu: confirmed / pending / rejected đều hợp lệ", ["confirmed", "pending", "rejected"].every(v => mo({ status: v }, ["status"], "payments") === ""), null);
ok("trừ cọc: trạng thái 'ok' là thiếu", mo({ status: "ok" }, ["status"], "deposit_uses") === "status", null);
ok("trừ cọc / hoàn tiền: approved / pending / rejected hợp lệ", ["approved", "pending", "rejected"].every(v => mo({ status: v }, ["status"], "deposit_uses") === "" && mo({ status: v }, ["status"], "refunds") === ""), null);
ok("hoàn tiền: confirmed (của payments) là thiếu", mo({ status: "confirmed" }, ["status"], "refunds") === "status", null);
ok("trả hàng (hàm hh86_ghi_tra_hang): trạng thái 'done' là thiếu", mo({ status: "done", repeat: false }, ["status", "repeat"], "rpc:hh86_ghi_tra_hang", true) === "status", null);
ok("trả hàng: rejected + repeat hợp lệ", mo({ status: "rejected", repeat: true }, ["status", "repeat"], "rpc:hh86_ghi_tra_hang", true) === "", null);
ok("đơn: trạng thái 'paid' là thiếu", mo({ status: "paid" }, ["status"], "orders") === "status", null);
ok("cần một đối tượng: mảng một dòng là thiếu (chưa rõ)", mo([{ status: "approved", repeat: false }], ["status", "repeat"], "rpc:hh86_ghi_tra_hang", true) === "status,repeat", mo([{ status: "approved", repeat: false }], ["status", "repeat"], "rpc:hh86_ghi_tra_hang", true));
ok("cần danh sách: mảng các dòng đủ trường là đủ", mo([{ id: "a", status: "approved" }, { id: "b", status: "pending" }], ["id", "status"], "order_adjustments") === "", null);
console.log(`Phân loại lỗi ghi (logic): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
