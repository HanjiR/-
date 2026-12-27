// CỬA THẬT cho Claude đọc app HH86 (docs/cua-duet.md mục 9). Worker RIÊNG, không dính duet-thu, hh86-app, hh86-chinh-thuc.
//   /ke-hoach/mcp    kênh kế hoạch kinh doanh (PTKD): đọc các tổng. Có thêm ba công cụ đơn nháp khi cài DON_NHAP = "bat" (máy chủ đã có 20261229200000).
//                    Đơn nháp chỉ là nháp: không ghi thu, giao, hủy, đổi giá, sửa khách, không tự duyệt.
//   /kiem-app/mcp    kênh check-hh86-app: chỉ ba công cụ đơn nháp, không đọc số tổng. Chỉ hai kênh này gửi được đơn nháp (chủ yêu cầu 27/12/2026).
//   /cham-khach/mcp  kênh chăm sóc khách: đọc khách đã tích màu, gửi nháp chờ chủ duyệt. Phía máy chủ: migration 20261225200000.
// Mỗi kênh có khóa riêng, tài khoản trợ lý riêng, vai trò riêng ở máy chủ. Thiếu một cài đặt hay các kênh dùng chung thứ gì thì cửa từ chối.
// Không lưu, không ghi log. Hiểu hai kiểu giao thức MCP như duet-thu: "initialize" (2025-06-18, 2025-11-25) và khai báo từng yêu cầu (2026-07-28).
import { banNao } from "../cloudflare/du-an.mjs";
import { goiHam, khoaCongKhai } from "./may_chu.js";
import { VI } from "./vi.js";

const MOI = "2026-07-28", CU = ["2025-11-25", "2025-06-18"], HO_TRO = [MOI, ...CU];
const NGUON = ["https://claude.ai", "https://claude.com"], TOI_DA = 32768, KHOA_NGAN_NHAT = 32, META = "io.modelcontextprotocol/";
const chu = (description, maxLength) => ({ type: "string", minLength: 1, maxLength, description });
const khung = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const congCu = (name, C, inputSchema, chiDoc, chay) => ({ khai: { name, title: C.tieuDe, description: C.moTa, inputSchema, annotations: { title: C.tieuDe, openWorldHint: false, ...(chiDoc ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: false, idempotentHint: true }) } }, chay });

// Máy chủ cần mã lần gửi dạng uuid. Claude đặt mã chữ gì cũng được: cùng khách, cùng mã thì ra cùng uuid.
async function maUuid(s) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).slice(0, 16); b[6] = (b[6] & 15) | 128; b[8] = (b[8] & 63) | 128;
  return [...b].map(x => x.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
const K = VI.congCu, G = K.gui_don_nhap;
const DONG = khung({ hang: chu(G.hang, 40), so_luong: { type: "number", exclusiveMinimum: 0, maximum: 99999, description: G.soLuong }, don_vi: { type: "string", enum: ["kg", "mieng"], description: G.donVi },
  gia: { type: "integer", minimum: 1000, maximum: 100000000, description: G.gia } }, ["hang"]);
const dongMayChu = d => ({ hang: d.hang, so_luong: d.so_luong ?? null, don_vi: d.don_vi === "mieng" ? "piece" : d.don_vi ?? null, gia: d.gia ?? null });
// Ba công cụ đơn nháp, dùng chung cho đúng hai kênh được gửi nháp. Máy chủ tự biết kênh nào theo tài khoản, cửa không khai hộ.
const HAM_NHAP = ["hh86_ke_hoach_tim", "hh86_ke_hoach_gui_don", "hh86_ke_hoach_xem_nhap"];
const congNhap = dau => [
    { ...congCu("tim_khach_va_hang", K.tim_khach_va_hang, khung({ ten: chu(K.tim_khach_va_hang.ten, 100) }), true, async (goi, x) => VI.tim(await goi("hh86_ke_hoach_tim", { p_ten: x.ten ?? null }))), can: "DON_NHAP" },
    { ...congCu("gui_don_nhap", G, khung({ ma_lan_gui: chu(G.maLanGui, 64), cau_chu_noi: chu(G.cau, 1000), hang: { type: "array", minItems: 1, maxItems: 20, items: DONG, description: G.dong }, khach: chu(G.khach, 60),
      ngay_giao: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: G.ngayGiao }, ghi_chu: chu(G.ghiChu, 500), thay_nhap_so: { type: "integer", minimum: 1, maximum: 1000000000, description: G.thay }, van_gui: { type: "boolean", description: G.vanGui } }, ["ma_lan_gui", "cau_chu_noi", "hang"]), false,
      async (goi, x) => VI.donNhap(await goi("hh86_ke_hoach_gui_don", { p_ma: await maUuid(dau + "\n" + x.ma_lan_gui.trim()), p_cau: x.cau_chu_noi, p_dong: x.hang.map(dongMayChu), p_khach: x.khach ?? null, p_giao: x.ngay_giao ?? null, p_ghi_chu: x.ghi_chu ?? null, p_thay: x.thay_nhap_so ?? null, p_van_gui: x.van_gui ?? false }))), can: "DON_NHAP" },
    { ...congCu("xem_don_nhap", K.xem_don_nhap, khung({}), true, async goi => VI.xemNhap(await goi("hh86_ke_hoach_xem_nhap", {}))), can: "DON_NHAP" },
];
export const KENH = {
  "/ke-hoach/mcp": { ten: "ke_hoach", khoa: "KHOA_KE_HOACH", email: "EMAIL_KE_HOACH", matKhau: "MAT_KHAU_KE_HOACH", ham: ["hh86_ke_hoach_doc", ...HAM_NHAP], cong: [
    congCu("doc_so_ke_hoach", K.doc_so_ke_hoach, khung({}), true, async goi => VI.keHoach(await goi("hh86_ke_hoach_doc", {}))),
    ...congNhap("DON"),
  ] },
  "/kiem-app/mcp": { ten: "kiem_app", khoa: "KHOA_KIEM_APP", email: "EMAIL_KIEM_APP", matKhau: "MAT_KHAU_KIEM_APP", ham: HAM_NHAP, cong: congNhap("DON KIEM APP") },
  "/cham-khach/mcp": { ten: "cham_khach", khoa: "KHOA_CHAM_KHACH", email: "EMAIL_CHAM_KHACH", matKhau: "MAT_KHAU_CHAM_KHACH", ham: ["hh86_tro_ly_doc", "hh86_tro_ly_gui_nhap"], cong: [
    congCu("doc_khach", K.doc_khach, khung({ khach: chu(K.doc_khach.khach, 60), bo_qua: { type: "integer", minimum: 0, maximum: 100000, description: K.doc_khach.boQua } }), true,
      async (goi, x) => VI.khach(await goi("hh86_tro_ly_doc", { p_khach: x.khach ?? null, p_bo_qua: x.bo_qua ?? 0 }), x)),
    congCu("gui_nhap_cham_khach", K.gui_nhap_cham_khach, khung({ ma_lan_gui: chu(K.gui_nhap_cham_khach.maLanGui, 64), khach: chu(K.gui_nhap_cham_khach.khach, 60),
      ngay_goi: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: K.gui_nhap_cham_khach.ngayGoi }, kich_ban: chu(K.gui_nhap_cham_khach.kichBan, 2000), ghi_chu: chu(K.gui_nhap_cham_khach.ghiChu, 1000), ly_do: chu(K.gui_nhap_cham_khach.lyDo, 500) }, ["ma_lan_gui", "khach"]), false,
      async (goi, x) => VI.nhap(await goi("hh86_tro_ly_gui_nhap", { p_ma: await maUuid(x.khach.trim().toUpperCase() + "\n" + x.ma_lan_gui.trim()), p_khach: x.khach, p_ngay_goi: x.ngay_goi ?? null, p_kich_ban: x.kich_ban ?? null, p_ghi_chu: x.ghi_chu ?? null, p_ly_do: x.ly_do ?? null }))),
  ] },
};

// Kiểm nội dung theo đúng khuôn đã khai cho Claude.
const ngayThat = d => { const x = new Date(d + "T00:00:00Z"); return !Number.isNaN(+x) && x.toISOString().startsWith(d); };
function kiem(k, v, o = "nội dung") {
  const S = VI.sai, loi = [];
  if (v === null || typeof v !== "object" || Array.isArray(v)) return [S.kieu(o)];
  for (const r of k.required) if (!Object.hasOwn(v, r)) loi.push(S.thieu(r));
  for (const [ten, x] of Object.entries(v)) {
    const q = Object.hasOwn(k.properties, ten) ? k.properties[ten] : null;
    if (!q) loi.push(S.la(ten.slice(0, 40)));
    else if (q.type === "array") { if (!Array.isArray(x)) loi.push(S.kieu(ten)); else if (x.length < q.minItems || x.length > q.maxItems) loi.push(S.khoang(ten)); else x.forEach((y, i) => loi.push(...kiem(q.items, y, S.dong(i + 1)).map(z => S.dong(i + 1) + ": " + z))); }
    else if (q.type === "boolean") { if (typeof x !== "boolean") loi.push(S.kieu(ten)); }
    else if (q.type === "number") { if (!Number.isFinite(x)) loi.push(S.kieu(ten)); else if (x <= q.exclusiveMinimum || x > q.maximum) loi.push(S.khoang(ten)); }
    else if (q.type === "integer") { if (!Number.isInteger(x)) loi.push(S.kieu(ten)); else if (x < q.minimum || x > q.maximum) loi.push(S.khoang(ten)); }
    else if (typeof x !== "string") loi.push(S.kieu(ten));
    else if (q.enum) { if (!q.enum.includes(x)) loi.push(S.chon(ten, q.enum.join(", "))); }
    else if (q.pattern) { if (!new RegExp(q.pattern).test(x) || !ngayThat(x)) loi.push(S.ngay(ten)); }
    else if (!x.trim() || x.length > q.maxLength) loi.push(S.dai(ten));
  }
  return loi;
}
const ra = (text, isError = false) => ({ content: [{ type: "text", text }], isError });
async function chay(cc, thamSo, cn, ban) {
  const loi = kiem(cc.khai.inputSchema, thamSo);
  if (loi.length) return ra(VI.noiDungSai(loi), true);
  try { const kq = await cc.chay((ham, x) => goiHam(cn, ham, x), thamSo); return ra(VI.ban[ban] + "\n" + kq.chu, !!kq.loi); }
  catch (e) { return ra(VI.hong(e?.ma, cc.khai.annotations.readOnlyHint), true); }   // lỗi lạ cũng chỉ ra một câu chung, không lộ gì
}

// Cài đặt của một kênh, hoặc null nếu thiếu, sai, hoặc các kênh dùng chung khóa hay tài khoản.
function caiDat(env, kenh) {
  const g = x => typeof env?.[x] === "string" ? env[x].trim() : "", url = g("SUPABASE_URL").replace(/\/+$/, ""), khoa = g("SUPABASE_KHOA_CONG_KHAI"), ban = banNao(url, g("HH86_ENV"));
  const kia = Object.values(KENH).filter(k => k !== kenh), email = g(kenh.email).toLowerCase(), matKhau = g(kenh.matKhau);
  if (!ban || !khoaCongKhai(khoa) || g(kenh.khoa).length < KHOA_NGAN_NHAT || !email || !matKhau) return null;
  if (kia.some(k => g(kenh.khoa) === g(k.khoa) || email === g(k.email).toLowerCase())) return null;
  const cong = kenh.cong.filter(c => !c.can || g(c.can) === "bat");
  if (!cong.length) return null;   // kênh check-hh86-app chỉ có phần nháp: chưa cài DON_NHAP thì coi như chưa mở
  return { cua: g(kenh.khoa), ban, cong, cn: { url, khoa, email, matKhau, hamDuocGoi: kenh.ham } };
}

const traLoi = (status, body, them) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...(body === null ? {} : { "content-type": "application/json; charset=utf-8" }), "cache-control": "no-store", "x-content-type-options": "nosniff", ...them } });
const loiRpc = (status, id, code, message, data) => traLoi(status, { jsonrpc: "2.0", ...(id === undefined ? {} : { id }), error: { code, message, ...(data ? { data } : {}) } });
const tuChoi = (status, message, them) => traLoi(status, { loi: message }, them);
async function dungKhoa(gui, that) {   // so hai bản băm, thời gian so không phụ thuộc chữ nào sai
  const bam = async s => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([bam(gui), bam(that)]); let lech = 0;
  for (let i = 0; i < a.length; i++) lech |= a[i] ^ b[i];
  return lech === 0;
}
function giaiTen(s) {   // tiêu đề Mcp-Name có thể gói base64
  const m = /^=\?base64\?(.*)\?=$/.exec(s ?? ""); if (!m) return s;
  try { return new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0))); } catch { return null; }
}

export default {
  async fetch(request, env) {
    const duong = new URL(request.url).pathname, kenh = Object.hasOwn(KENH, duong) ? KENH[duong] : null;
    if (!kenh) return traLoi(404, null);
    const nguon = request.headers.get("origin");
    if (nguon !== null && !NGUON.includes(nguon)) return tuChoi(403, VI.loi.saiNguon);
    const cd = caiDat(env, kenh);
    if (!cd) return tuChoi(503, VI.loi.chuaCaiDat);
    const gui = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!gui || !(await dungKhoa(gui, cd.cua))) return tuChoi(401, VI.loi.saiKhoa, { "www-authenticate": "Bearer" });
    if (request.method !== "POST") return tuChoi(405, VI.loi.chiPost, { allow: "POST" });
    if (Number(request.headers.get("content-length") ?? 0) > TOI_DA) return tuChoi(413, VI.loi.quaDai);
    const tho = await request.arrayBuffer();
    if (tho.byteLength > TOI_DA) return tuChoi(413, VI.loi.quaDai);

    let y; try { y = JSON.parse(new TextDecoder().decode(tho)); } catch { return loiRpc(400, null, -32700, VI.loi.hongJson); }
    if (y === null || typeof y !== "object" || Array.isArray(y) || y.jsonrpc !== "2.0") return loiRpc(400, null, -32600, VI.loi.saiDang);
    if (!Object.hasOwn(y, "id")) return typeof y.method === "string" ? traLoi(202, null) : loiRpc(400, null, -32600, VI.loi.saiDang);   // thông báo: nhận, không làm gì
    const { id, method } = y, p = y.params ?? {};
    if ((typeof id !== "string" && typeof id !== "number") || typeof p !== "object" || Array.isArray(p)) return loiRpc(400, null, -32600, VI.loi.saiDang);
    if (method === undefined && (Object.hasOwn(y, "result") || Object.hasOwn(y, "error"))) return traLoi(202, null);
    if (typeof method !== "string") return loiRpc(400, id, -32600, VI.loi.saiDang);

    const dauPB = request.headers.get("mcp-protocol-version"), thanPB = p._meta?.[META + "protocolVersion"], moi = thanPB !== undefined || dauPB === MOI;
    if (moi) {
      if (dauPB !== thanPB || request.headers.get("mcp-method") !== method || (method === "tools/call" && giaiTen(request.headers.get("mcp-name")) !== p.name)) return loiRpc(400, id, -32020, VI.loi.lechDauMuc);
      if (thanPB !== MOI) return loiRpc(400, id, -32022, VI.loi.phienBan, { supported: HO_TRO, requested: String(thanPB).slice(0, 40) });
      const kn = p._meta[META + "clientCapabilities"];
      if (kn === null || typeof kn !== "object") return loiRpc(400, id, -32602, VI.loi.thieuMeta);
    } else if (method !== "initialize" && dauPB !== null && !CU.includes(dauPB)) return loiRpc(400, id, -32022, VI.loi.phienBan, { supported: HO_TRO, requested: dauPB.slice(0, 40) });
    const may = { name: "hh86-cua-" + kenh.ten.replace("_", "-"), title: VI.ten[kenh.ten], version: "1.0.0" }, huongDan = VI.ban[cd.ban] + " " + VI.huongDan[kenh.ten] + (cd.cong.some(c => c.khai.name === "gui_don_nhap") ? " " + VI.huongDan.don_nhap : "");
    const xong = r => traLoi(200, { jsonrpc: "2.0", id, result: moi ? { resultType: "complete", ...r, _meta: { [META + "serverInfo"]: may } } : r });
    const nho = moi ? { ttlMs: 300000, cacheScope: "private" } : {};

    if (moi && method === "server/discover") return xong({ supportedVersions: HO_TRO, capabilities: { tools: {} }, instructions: huongDan, ...nho });
    if (!moi && method === "initialize") return xong({ protocolVersion: CU.includes(p.protocolVersion) ? p.protocolVersion : CU[0], capabilities: { tools: {} }, serverInfo: may, instructions: huongDan });
    if (!moi && method === "ping") return xong({});
    if (method === "tools/list") return xong({ tools: cd.cong.map(c => c.khai), ...nho });
    if (method === "tools/call") {
      const cc = cd.cong.find(c => c.khai.name === p.name);
      return cc ? xong(await chay(cc, p.arguments ?? {}, cd.cn, cd.ban)) : loiRpc(200, id, -32602, VI.loi.khongCoCongCu);
    }
    return loiRpc(moi ? 404 : 200, id, -32601, VI.loi.khongCoLenh);
  },
};
