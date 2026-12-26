// Gọi Supabase cho cửa thật. Mỗi kênh một tài khoản trợ lý riêng; mỗi kênh chỉ gọi được các hàm ghi trong danh sách của nó.
// Chỉ dùng khóa CÔNG KHAI của Supabase và mật khẩu của tài khoản trợ lý. Không ghi log, không in lỗi gốc (có thể chứa thông tin máy chủ).
const CHO = 15000;                 // mili giây chờ máy chủ
const phien = new Map();           // email -> { the, het }: thẻ đăng nhập giữ trong bộ nhớ, hết hạn thì đăng nhập lại

export class LoiCua extends Error { constructor(ma) { super(ma); this.ma = ma; } }   // ma: mat_ket_noi | dang_nhap | tu_choi | may_chu

// Khóa công khai: "sb_publishable_…" hoặc khóa kiểu cũ có vai trò anon. Lỡ dán khóa quản trị thì cửa từ chối chạy.
export function khoaCongKhai(k) {
  if (/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(k)) return true;
  try { const p = k.split("."); return p.length === 3 && JSON.parse(atob(p[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "anon"; } catch { return false; }
}
async function gui(url, dau, than) {
  let r;
  try { r = await fetch(url, { method: "POST", headers: { ...dau, "content-type": "application/json" }, body: JSON.stringify(than), signal: AbortSignal.timeout(CHO), redirect: "manual" }); }
  catch { throw new LoiCua("mat_ket_noi"); }
  let j = null; try { j = await r.json(); } catch { if (r.ok) throw new LoiCua("mat_ket_noi"); }   // thân trả về đứt giữa chừng: chưa rõ
  return { s: r.status, j };
}
async function dangNhap(cn, moi) {
  const cu = phien.get(cn.email);
  if (!moi && cu && cu.het > Date.now() && cu.url === cn.url && cu.mk === cn.matKhau) return cu.the;
  phien.delete(cn.email);
  const { s, j } = await gui(cn.url + "/auth/v1/token?grant_type=password", { apikey: cn.khoa }, { email: cn.email, password: cn.matKhau });
  if (s !== 200 || typeof j?.access_token !== "string") throw new LoiCua(s >= 500 ? "may_chu" : "dang_nhap");
  phien.set(cn.email, { the: j.access_token, url: cn.url, mk: cn.matKhau, het: Date.now() + Math.max(0, (Number(j.expires_in) || 0) - 60) * 1000 });
  return j.access_token;
}
export async function goiHam(cn, ham, thamSo) {
  if (!cn.hamDuocGoi.includes(ham)) throw new LoiCua("tu_choi");
  for (let lan = 0; ; lan++) {
    const the = await dangNhap(cn, lan > 0);
    const { s, j } = await gui(`${cn.url}/rest/v1/rpc/${ham}`, { apikey: cn.khoa, authorization: "Bearer " + the }, thamSo);
    if (s === 401 && lan === 0) continue;   // thẻ bị thu hồi: hàm chưa chạy, đăng nhập lại đúng một lần
    if (s === 200 && j !== null && typeof j === "object") return j;
    throw new LoiCua(s >= 500 ? "mat_ket_noi" : s === 401 ? "dang_nhap" : /HH86_NOT_ALLOWED|permission denied/.test(String(j?.message)) || s === 403 ? "tu_choi" : "may_chu");
  }
}
