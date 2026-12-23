// Cửa thử cho Claude Duet (docs/cua-duet.md, mục 6 bước 1). Chỉ trả SỐ GIẢ cố định để thử đường nối.
// Không gọi ra ngoài, không lưu, không ghi log. Thứ duy nhất đọc từ cài đặt là khóa KHOA_CUA_THU; chưa đặt khóa thì từ chối tất cả.
// Hiểu hai kiểu giao thức MCP: kiểu cũ có "initialize" (2025-06-18, 2025-11-25) và kiểu mới khai báo trong từng yêu cầu (2026-07-28).
import { KHACH, SO } from "./so_gia.js";
import { VI } from "./vi.js";

const MOI = "2026-07-28", CU = ["2025-11-25", "2025-06-18"], HO_TRO = [MOI, ...CU];
const NGUON = ["https://claude.ai", "https://claude.com"];   // trình duyệt ở trang khác thì chặn; máy chủ của Claude gọi thì thường không có Origin
const TOI_DA = 32768, KHOA_NGAN_NHAT = 32;
const MAY = { name: "hh86-duet-thu", title: VI.ten, version: "1.0.0" }, META = "io.modelcontextprotocol/";
const C = VI.congCu, chu = (moTa, dai) => ({ type: "string", minLength: 1, maxLength: dai, description: moTa });
const khung = (properties, required) => ({ type: "object", properties, required, additionalProperties: false });

export const CONG_CU = [
  { name: "doc_so", title: C.doc_so.tieuDe, description: C.doc_so.moTa, inputSchema: khung({}, []), annotations: { title: C.doc_so.tieuDe, readOnlyHint: true, openWorldHint: false } },
  { name: "tim_khach", title: C.tim_khach.tieuDe, description: C.tim_khach.moTa, inputSchema: khung({ tim: chu(C.tim_khach.tim, 100) }, ["tim"]), annotations: { title: C.tim_khach.tieuDe, readOnlyHint: true, openWorldHint: false } },
  // Khai là công cụ GHI, giống cửa thật sau này, để biết Duet có hỏi đồng ý mỗi lần gửi không (câu thử 4).
  { name: "gui_don_nhap", title: C.gui_don_nhap.tieuDe, description: C.gui_don_nhap.moTa, annotations: { title: C.gui_don_nhap.tieuDe, readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: khung({
      ma_lan_gui: chu(C.gui_don_nhap.maLanGui, 64), ma_khach: { type: "string", enum: [...KHACH.map(k => k.ma), "CHUA_RO"], description: C.gui_don_nhap.maKhach },
      hang: { type: "array", minItems: 1, maxItems: 20, description: C.gui_don_nhap.hang, items: khung({ ten_hang: chu(C.gui_don_nhap.tenHang, 100), so_luong: { type: "number", exclusiveMinimum: 0, maximum: 100000, description: C.gui_don_nhap.soLuong },
        don_vi: chu(C.gui_don_nhap.donVi, 20), gia: { type: "integer", minimum: 0, maximum: 1000000000, description: C.gui_don_nhap.gia } }, ["ten_hang", "so_luong", "don_vi"]) },
      ngay_giao: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: C.gui_don_nhap.ngayGiao }, cau_noi: chu(C.gui_don_nhap.cauNoi, 500) }, ["ma_lan_gui", "ma_khach", "hang", "cau_noi"]) },
];

// Kiểm nội dung theo đúng khuôn đã khai cho Claude, nên khuôn và chỗ kiểm không lệch nhau.
function kiem(k, v, ten, loi) {
  const S = VI.sai, laDoiTuong = v !== null && typeof v === "object" && !Array.isArray(v);
  if (k.type === "object") {
    if (!laDoiTuong) return loi.push(S.kieu(ten));
    for (const r of k.required) if (!Object.hasOwn(v, r)) loi.push(S.thieu(r));
    for (const [a, b] of Object.entries(v)) Object.hasOwn(k.properties, a) ? kiem(k.properties[a], b, a, loi) : loi.push(S.la(a.slice(0, 40)));
  } else if (k.type === "array") {
    if (!Array.isArray(v)) return loi.push(S.kieu(ten));
    if (v.length < k.minItems || v.length > k.maxItems) return loi.push(S.khoang(ten));
    v.forEach((x, i) => kiem(k.items, x, `${ten} dòng ${i + 1}`, loi));
  } else if (k.type === "string") {
    if (typeof v !== "string") return loi.push(S.kieu(ten));
    if (k.enum && !k.enum.includes(v)) loi.push(S.danhSach(ten));
    if (k.maxLength && (!v.trim() || v.length > k.maxLength)) loi.push(S.dai(ten));
    if (k.pattern && !new RegExp(k.pattern).test(v)) loi.push(S.dang(ten));
  } else {
    if (typeof v !== "number" || !Number.isFinite(v) || (k.type === "integer" && !Number.isInteger(v))) return loi.push(S.kieu(ten));
    if (v > k.maximum || v < k.minimum || v <= k.exclusiveMinimum) loi.push(S.khoang(ten));
  }
}
const ngayThat = d => { const x = new Date(d + "T00:00:00Z"); return !Number.isNaN(+x) && x.toISOString().startsWith(d); };
const gon = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function timKhach(tim) {
  const t = gon(tim), lien = t.replace(/ /g, ""), tu = t.split(" ").filter(Boolean);
  if (!tu.length) return [];
  const theoMa = KHACH.filter(k => { const m = gon(k.ma).replace(/ /g, ""); return m === lien || m.slice(2) === lien; });
  return theoMa.length ? theoMa : KHACH.filter(k => tu.every(x => gon(k.ten).split(" ").includes(x))).slice(0, 3);
}
function gioVN() { const x = new Date(Date.now() + 7 * 3600e3).toISOString(); return `${x.slice(11, 19)} ngày ${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}`; }
function chay(cc, thamSo) {
  const loi = []; kiem(cc.inputSchema, thamSo, "nội dung", loi);
  if (!loi.length && thamSo.ngay_giao && !ngayThat(thamSo.ngay_giao)) loi.push(VI.sai.ngay);
  const ra = (text, isError = false) => ({ content: [{ type: "text", text }], isError });
  if (loi.length) return ra(VI.noiDungSai(loi), true);
  if (cc.name === "doc_so") return ra(VI.docSo(SO, gioVN()));
  if (cc.name === "tim_khach") { const ds = timKhach(thamSo.tim); return ra(ds.length ? VI.thayKhach(ds) : VI.khongThay); }
  return ra(VI.daNhan(thamSo, gioVN()));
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
    if (new URL(request.url).pathname !== "/mcp") return traLoi(404, null);
    const nguon = request.headers.get("origin");
    if (nguon !== null && !NGUON.includes(nguon)) return tuChoi(403, VI.loi.saiNguon);
    const khoa = typeof env?.KHOA_CUA_THU === "string" ? env.KHOA_CUA_THU.trim() : "";
    if (khoa.length < KHOA_NGAN_NHAT) return tuChoi(503, VI.loi.chuaCoKhoa);
    const gui = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!gui || !(await dungKhoa(gui, khoa))) return tuChoi(401, VI.loi.saiKhoa, { "www-authenticate": "Bearer" });
    if (request.method !== "POST") return tuChoi(405, VI.loi.chiPost, { allow: "POST" });
    if (Number(request.headers.get("content-length") ?? 0) > TOI_DA) return tuChoi(413, VI.loi.quaDai);
    const tho = await request.arrayBuffer();
    if (tho.byteLength > TOI_DA) return tuChoi(413, VI.loi.quaDai);

    let y; try { y = JSON.parse(new TextDecoder().decode(tho)); } catch { return loiRpc(400, null, -32700, VI.loi.hongJson); }
    if (y === null || typeof y !== "object" || Array.isArray(y) || y.jsonrpc !== "2.0") return loiRpc(400, null, -32600, VI.loi.saiDang);
    if (!Object.hasOwn(y, "id")) return typeof y.method === "string" ? traLoi(202, null) : loiRpc(400, null, -32600, VI.loi.saiDang);   // thông báo: nhận, không làm gì
    const { id, method } = y, p = y.params ?? {};
    if ((typeof id !== "string" && typeof id !== "number") || typeof p !== "object" || Array.isArray(p)) return loiRpc(400, null, -32600, VI.loi.saiDang);
    if (method === undefined && (Object.hasOwn(y, "result") || Object.hasOwn(y, "error"))) return traLoi(202, null);   // câu trả lời của bên gọi (kiểu cũ)
    if (typeof method !== "string") return loiRpc(400, id, -32600, VI.loi.saiDang);

    const dauPB = request.headers.get("mcp-protocol-version"), thanPB = p._meta?.[META + "protocolVersion"];
    const moi = thanPB !== undefined || dauPB === MOI;
    if (moi) {
      if (dauPB !== thanPB || request.headers.get("mcp-method") !== method || (method === "tools/call" && giaiTen(request.headers.get("mcp-name")) !== p.name)) return loiRpc(400, id, -32020, VI.loi.lechDauMuc);
      if (thanPB !== MOI) return loiRpc(400, id, -32022, VI.loi.phienBan, { supported: HO_TRO, requested: String(thanPB).slice(0, 40) });
      const kn = p._meta[META + "clientCapabilities"];
      if (kn === null || typeof kn !== "object") return loiRpc(400, id, -32602, VI.loi.thieuMeta);
    } else if (method !== "initialize" && dauPB !== null && !CU.includes(dauPB)) return loiRpc(400, id, -32022, VI.loi.phienBan, { supported: HO_TRO, requested: dauPB.slice(0, 40) });
    const xong = r => traLoi(200, { jsonrpc: "2.0", id, result: moi ? { resultType: "complete", ...r, _meta: { [META + "serverInfo"]: MAY } } : r });
    const nho = moi ? { ttlMs: 300000, cacheScope: "private" } : {};

    if (moi && method === "server/discover") return xong({ supportedVersions: HO_TRO, capabilities: { tools: {} }, instructions: VI.huongDan, ...nho });
    if (!moi && method === "initialize") return xong({ protocolVersion: CU.includes(p.protocolVersion) ? p.protocolVersion : CU[0], capabilities: { tools: {} }, serverInfo: MAY, instructions: VI.huongDan });
    if (!moi && method === "ping") return xong({});
    if (method === "tools/list") return xong({ tools: CONG_CU, ...nho });
    if (method === "tools/call") {
      const cc = CONG_CU.find(c => c.name === p.name);
      return cc ? xong(chay(cc, p.arguments ?? {})) : loiRpc(200, id, -32602, VI.loi.khongCoCongCu);
    }
    return loiRpc(moi ? 404 : 200, id, -32601, VI.loi.khongCoLenh);
  },
};
