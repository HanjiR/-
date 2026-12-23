// Bài thử cửa thử Duet (duet-thu/). Chạy tại máy, không ra mạng: node scripts/thu_cua_duet.mjs
// Thử trên máy ảo Cloudflare tại chỗ: đặt HH86_DUET_URL=http://127.0.0.1:8787/mcp và HH86_DUET_KHOA=<khóa giả đang dùng ở máy đó>.
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const THU_MUC = resolve(process.env.HH86_DUET_DIR || new URL("../duet-thu", import.meta.url).pathname);
const { default: worker, CONG_CU } = await import(pathToFileURL(THU_MUC + "/worker.js").href);
const URL_THAT = process.env.HH86_DUET_URL, KHOA = process.env.HH86_DUET_KHOA || "khoa-gia-chi-de-thu-".repeat(3), DIA_CHI = URL_THAT || "https://may.thu/mcp";
let dat = 0, truot = 0;
const ok = (ten, dung, them) => { dung ? dat++ : (truot++, console.log("TRƯỢT", ten, JSON.stringify(them ?? "").slice(0, 500))); };
const goiThang = (url, o, env = { KHOA_CUA_THU: KHOA }) => worker.fetch(new Request(url, o), env);
const goi = (url, o) => URL_THAT ? fetch(url, o) : goiThang(url, o);
const B = { authorization: "Bearer " + KHOA, "content-type": "application/json", accept: "application/json, text/event-stream" };
async function gui(than, dau = {}, o = {}) {
  const r = await goi(o.url || DIA_CHI, { method: o.method || "POST", headers: { ...B, ...dau }, body: o.method === "GET" || o.method === "DELETE" ? undefined : typeof than === "string" ? than : JSON.stringify(than) });
  const chu = await r.text(); let j = null; try { j = JSON.parse(chu); } catch {} return { s: r.status, h: r.headers, chu, j };
}
const M = "io.modelcontextprotocol/", cu = (method, params, id = 1) => gui({ jsonrpc: "2.0", id, method, params }, { "mcp-protocol-version": "2025-11-25" });
const moi = (method, params = {}, dau = {}, meta = {}) => gui({ jsonrpc: "2.0", id: "a", method, params: { ...params, _meta: { [M + "protocolVersion"]: "2026-07-28", [M + "clientCapabilities"]: {}, ...meta } } },
  { "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...(params.name ? { "mcp-name": params.name } : {}), ...dau });
const ID = { jsonrpc: "2.0", id: 1, method: "tools/list" };
const chuCua = r => r.j?.result?.content?.[0]?.text ?? "";

// 1. Khóa
for (const [ten, dau] of [["thiếu khóa", { authorization: "" }], ["sai khóa", { authorization: "Bearer " + "x".repeat(60) }], ["khóa đúng nhưng thừa một chữ", { authorization: "Bearer " + KHOA + "a" }], ["khóa thiếu một chữ", { authorization: "Bearer " + KHOA.slice(0, -1) }], ["chỉ có chữ Bearer", { authorization: "Bearer " }]]) {
  const r = await gui(ID, dau); ok(`Từ chối: ${ten}`, r.s === 401 && !r.chu.includes("doc_so") && !r.chu.includes(KHOA), [r.s, r.chu]); }
{ const r = await gui(ID, { authorization: "" }, { url: DIA_CHI + "?token=" + encodeURIComponent(KHOA) }); ok("Khóa nằm trong địa chỉ web thì không nhận", r.s === 401, r.s); }
ok("Khóa đúng, có chữ Bearer: vào được", (await gui(ID)).s === 200); ok("Khóa đúng, dán thiếu chữ Bearer: vẫn vào được", (await gui(ID, { authorization: KHOA })).s === 200);
for (const [ten, env] of [["không có cài đặt", null], ["chưa đặt khóa", {}], ["khóa rỗng", { KHOA_CUA_THU: "" }], ["khóa quá ngắn", { KHOA_CUA_THU: "ngan" }]]) {
  const r = await goiThang("https://may.thu/mcp", { method: "POST", headers: { ...B, authorization: "Bearer " + (env?.KHOA_CUA_THU || "") }, body: JSON.stringify(ID) }, env); ok(`Worker ${ten}: từ chối tất cả`, r.status === 503, r.status); }
for (const u of ["/", "/config.js", "/mcp/", "/.well-known/oauth-protected-resource"]) { const r = await gui(ID, {}, { url: new URL(u, DIA_CHI).href }); ok(`Địa chỉ khác ${u}: 404, không nói gì`, r.s === 404 && r.chu === "", [r.s, r.chu]); }
ok("Trang web lạ gọi: chặn", (await gui(ID, { origin: "https://trang-la.example" })).s === 403); ok("Từ claude.ai: cho qua", (await gui(ID, { origin: "https://claude.ai" })).s === 200);
ok("Trang lạ giả tên gần giống claude.ai: chặn", (await gui(ID, { origin: "https://claude.ai.trang-la.example" })).s === 403);
for (const m of ["GET", "DELETE", "PUT"]) ok(`${m}: 405`, (await gui(ID, {}, { method: m })).s === 405);

// 2. Giao thức kiểu cũ
for (const v of ["2025-11-25", "2025-06-18"]) { const r = await cu("initialize", { protocolVersion: v, capabilities: {}, clientInfo: { name: "Anthropic", version: "1" } }); ok(`Bắt tay ${v}`, r.s === 200 && r.j.result.protocolVersion === v && /SỐ GIẢ/.test(r.j.result.instructions) && r.j.result.capabilities.tools && !r.h.get("mcp-session-id"), r.j); }
ok("Bắt tay với phiên bản lạ: đề nghị bản 2025-11-25", (await cu("initialize", { protocolVersion: "2024-11-05", capabilities: {} })).j.result.protocolVersion === "2025-11-25");
{ const r = await gui({ jsonrpc: "2.0", method: "notifications/initialized" }); ok("Thông báo: 202, không nội dung", r.s === 202 && r.chu === "", [r.s, r.chu]); }
ok("ping", JSON.stringify((await cu("ping")).j.result) === "{}"); ok("Lệnh lạ: báo không có", (await cu("resources/list")).j.error.code === -32601); ok("Công cụ lạ: báo không có", (await cu("tools/call", { name: "xoa_don", arguments: {} })).j.error.code === -32602);
ok("Tiêu đề phiên bản lạ: 400", (await gui(ID, { "mcp-protocol-version": "1900-01-01" })).s === 400); ok("Không có tiêu đề phiên bản: vẫn chạy", (await gui(ID)).s === 200);

// 3. Giao thức kiểu mới (2026-07-28)
{ const r = await moi("server/discover"); ok("server/discover", r.s === 200 && r.j.result.resultType === "complete" && r.j.result.supportedVersions.includes("2026-07-28") && r.j.result._meta[M + "serverInfo"].name === "hh86-duet-thu", r.j); }
{ const r = await moi("tools/call", { name: "doc_so", arguments: {} }); ok("Kiểu mới gọi doc_so", r.s === 200 && r.j.result.resultType === "complete" && /^SỐ GIẢ/.test(chuCua(r)), r.j); }
ok("Mcp-Name gói base64: hiểu", (await moi("tools/call", { name: "doc_so", arguments: {} }, { "mcp-name": "=?base64?" + Buffer.from("doc_so").toString("base64") + "?=" })).s === 200);
for (const [ten, dau] of [["Mcp-Name lệch", { "mcp-name": "tim_khach" }], ["Mcp-Method lệch", { "mcp-method": "tools/list" }], ["phiên bản ở tiêu đề lệch", { "mcp-protocol-version": "2025-11-25" }]]) { const r = await moi("tools/call", { name: "doc_so", arguments: {} }, dau); ok(`Kiểu mới, ${ten}: 400, mã -32020`, r.s === 400 && r.j.error.code === -32020, r.j); }
{ const r = await moi("tools/list", {}, { "mcp-protocol-version": "2099-01-01" }, { [M + "protocolVersion"]: "2099-01-01" }); ok("Kiểu mới, phiên bản lạ: 400, mã -32022, kèm danh sách hỗ trợ", r.s === 400 && r.j.error.code === -32022 && r.j.error.data.supported.includes("2026-07-28"), r.j); }
ok("Kiểu mới, thiếu khai báo khả năng: 400, mã -32602", (await moi("tools/list", {}, {}, { [M + "clientCapabilities"]: undefined })).j.error.code === -32602); { const r = await moi("ping"); ok("Kiểu mới, lệnh lạ: 404, mã -32601", r.s === 404 && r.j.error.code === -32601, r.j); }

// 4. Nội dung hỏng
for (const [ten, t, ma] of [["không phải JSON", "{hong", -32700], ["một mảng", "[]", -32600], ["null", "null", -32600], ["thiếu jsonrpc", '{"id":1,"method":"ping"}', -32600], ["id null", '{"jsonrpc":"2.0","id":null,"method":"ping"}', -32600], ["params là mảng", '{"jsonrpc":"2.0","id":1,"method":"ping","params":[1]}', -32600]]) { const r = await gui(t); ok(`Nội dung ${ten}: 400`, r.s === 400 && r.j.error.code === ma, r.chu); }
ok("Quá 32 KB: 413", (await gui({ ...ID, x: "a".repeat(40000) })).s === 413);

// 5. Ba công cụ
{ const t = (await cu("tools/list")).j.result.tools; ok("Đúng ba công cụ", t.map(x => x.name).join() === "doc_so,tim_khach,gui_don_nhap"); ok("Tên và mô tả nào cũng ghi SỐ GIẢ", t.every(x => /SỐ GIẢ/.test(x.title) && /^SỐ GIẢ/.test(x.description))); ok("Hai công cụ đọc, một công cụ ghi", t.map(x => x.annotations.readOnlyHint).join() === "true,true,false"); }
const cc = async (name, a) => { const r = await cu("tools/call", { name, arguments: a }); return { t: chuCua(r), sai: r.j?.result?.isError, r }; };
{ const a = await cc("doc_so", {}), b = await cc("doc_so", {}), bo = s => s.replace(/lúc \d\d:\d\d:\d\d ngày \d\d\/\d\d\/\d{4}/, ""); ok("doc_so: số cố định, chỉ khác giờ gọi", !a.sai && bo(a.t) === bo(b.t) && bo(a.t) !== a.t, a.t);
  ok("doc_so: tổng khớp từng khoản", /tổng 4\.500\.000 đồng\. KH-901 nợ 3\.000\.000 đồng; KH-902 nợ 1\.500\.000 đồng/.test(a.t), a.t); ok("doc_so: chỉ mã khách, không tên", !/Quán Thử|Bếp/.test(a.t)); ok("doc_so: chỉ tổng lãi, không giá vốn hay lương", /Tổng lãi tháng này: 12\.345\.000 đồng/.test(a.t) && !/lương/i.test(a.t));
  if (!process.env.HH86_DUET_DIR) console.log(a.t); }
for (const [tim, mong] of [["KH-901", "KH-901"], ["kh 902", "KH-902"], ["903", "KH-903"], ["bếp thử", "KH-904"], ["BEP THU", "KH-904"], ["quán thử hai", "KH-902"], ["quán thử", "KH-901,KH-902,KH-903"], ["thử", "KH-901,KH-902,KH-903"], ["không có ai", ""], ["!!!", ""], ["90", ""]]) { const r = await cc("tim_khach", { tim }); ok(`tim_khach "${tim}"`, !r.sai && (r.t.match(/^KH-\d+/gm) || []).join() === mong && /^SỐ GIẢ/.test(r.t), r.t); }
ok("tim_khach nhiều khách: bảo hỏi lại", /Hỏi người dùng chọn/.test((await cc("tim_khach", { tim: "quán thử" })).t)); ok("tim_khach không chép lại tên vừa hỏi", !/khong-co-ten-nay/.test((await cc("tim_khach", { tim: "khong-co-ten-nay" })).t));
const N = { ma_lan_gui: "thu-1", ma_khach: "KH-901", hang: [{ ten_hang: "chả mực", so_luong: 3, don_vi: "kg" }, { ten_hang: "chả cá", so_luong: 2.5, don_vi: "kg", gia: 150000 }], ngay_giao: "2026-12-25", cau_noi: "Quán Thử Một ba ký chả mực" };
{ const r = await cc("gui_don_nhap", N); ok("gui_don_nhap: trả lại đủ nội dung, nói rõ không lưu", !r.sai && /^SỐ GIẢ/.test(r.t) && /KHÔNG lưu, KHÔNG có đơn nào/.test(r.t) && ["Mã lần gửi: thu-1", "Khách: KH-901", "chả mực, 3 kg, chưa có giá", "chả cá, 2,5 kg, giá 150.000 đồng", "Ngày giao: 25/12/2026", "Câu đã nói: Quán Thử Một ba ký chả mực"].every(x => r.t.includes(x)), r.t); if (!process.env.HH86_DUET_DIR) console.log("\n" + r.t + "\n"); }
ok("gui_don_nhap: chưa rõ khách, chưa có ngày vẫn nhận", /Khách: chưa rõ[\s\S]*Ngày giao: chưa có/.test((await cc("gui_don_nhap", { ...N, ma_khach: "CHUA_RO", ngay_giao: undefined })).t));
const d = N.hang[0];
for (const [ten, a] of [["thiếu số lượng", { ...N, hang: [{ ten_hang: "chả mực", don_vi: "kg" }] }], ["số lượng là chữ", { ...N, hang: [{ ...d, so_luong: "vài" }] }], ["số lượng 0", { ...N, hang: [{ ...d, so_luong: 0 }] }], ["số lượng âm", { ...N, hang: [{ ...d, so_luong: -1 }] }], ["thiếu đơn vị", { ...N, hang: [{ ten_hang: "a", so_luong: 1 }] }],
  ["giá lẻ đồng", { ...N, hang: [{ ...d, gia: 1000.5 }] }], ["không có dòng hàng", { ...N, hang: [] }], ["21 dòng hàng", { ...N, hang: Array(21).fill(d) }], ["mã khách không phải khách giả", { ...N, ma_khach: "KH-012" }], ["ngày 31/02", { ...N, ngay_giao: "2027-02-31" }], ["ngày viết kiểu khác", { ...N, ngay_giao: "thứ sáu" }],
  ["có phần lạ (số điện thoại)", { ...N, so_dien_thoai: "0" }], ["thiếu mã lần gửi", { ...N, ma_lan_gui: undefined }], ["câu nói quá dài", { ...N, cau_noi: "a".repeat(501) }], ["nội dung là chữ", "abc"], ["dòng hàng là null", { ...N, hang: [null] }], ["phần lạ __proto__", JSON.parse('{"__proto__":{"a":1},"ma_lan_gui":"1"}')]]) { const r = await cc("gui_don_nhap", a); ok(`gui_don_nhap từ chối: ${ten}`, r.sai === true && /^SỐ GIẢ\. Cửa chưa nhận/.test(r.t), r.r.j); }

// 6. Không nối gì, không lưu gì, không có khóa trong repo
const ma = readdirSync(THU_MUC).filter(f => /\.js$/.test(f)).map(f => readFileSync(THU_MUC + "/" + f, "utf8")).join("\n").replace(/\/\/[^\n]*/g, ""), cai = readFileSync(THU_MUC + "/wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, ""), J = JSON.parse(cai);
ok("Mã không gọi ra ngoài, không lưu, không ghi log", !/supabase|console\.|\bcaches\b|\bfetch\s*\((?!request, env\))|WebSocket|connect\(|import\s*\(/i.test(ma), ma.match(/supabase|console\.|\bcaches\b|\bfetch\s*\((?!request, env\))|WebSocket|connect\(|import\s*\(/i));
ok("Mã chỉ đọc đúng một cài đặt là khóa cửa thử", [...new Set(ma.match(/env\??\.\w+/g))].every(x => /KHOA_CUA_THU$/.test(x)));
ok("Cài đặt Worker: không biến, không nối dịch vụ nào, không log, tên riêng", Object.keys(J).sort().join() === "compatibility_date,main,name,observability,preview_urls,workers_dev" && J.name === "hh86-duet-thu" && J.observability.enabled === false && J.preview_urls === false, J);
if (!URL_THAT) { const n = 2000, t = process.cpuUsage(); for (let i = 0; i < n; i++) await cu("tools/call", { name: "gui_don_nhap", arguments: N }); const u = process.cpuUsage(t); console.log(`Thời gian xử lý trung bình tại máy này: ${((u.user + u.system) / 1000 / n).toFixed(2)} mili giây mỗi lần gọi (chưa phải số đo trên Cloudflare)`); }
console.log(`Cửa thử Duet: ${dat} đạt, ${truot} trượt${URL_THAT ? " (qua mạng tại chỗ)" : ""}`); process.exit(truot ? 1 : 0);
