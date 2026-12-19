// Bộ thử script sao lưu tự động (sao-luu-tu-dong/Code.gs), Codex soát 4764d5f, bảo mật nhóm A (17/12/2026):
//  - thư mục sao lưu đang chia sẻ cho người khác, bật chia sẻ chung (công khai, theo đường link, trong tổ chức),
//    hoặc không thuộc tài khoản chủ: dừng, báo lỗi, KHÔNG ghi file;
//  - nhật ký chạy chỉ ghi tên file, số bảng, số dòng; không ghi tổng nợ, tổng đã thu.
// Chạy Code.gs trong Node với Google Drive, Supabase giả. Chỉ dữ liệu giả. Chạy: node scripts/kiem_sao_luu_rieng_tu.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CODE = readFileSync(join(ROOT, "sao-luu-tu-dong", "Code.gs"), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };

const CHU = "chu@vidu.test";
const user = e => ({ getEmail: () => e });
// Số tổng giả, dễ nhận ra nếu bị in ra nhật ký.
const TOTALS = { tong_no: 987654321, tong_da_thu: 123456789 };
const BODY = JSON.stringify({
  tables: { customers: JSON.stringify([{ id: 1 }, { id: 2 }]), orders: JSON.stringify([{ id: 1 }]) },
  fingerprint: [{ bang: "customers", so_dong: 2 }, { bang: "orders", so_dong: 1 }],
  totals: TOTALS,
});

// resp(url): trả {code, text} giả cho từng lần gọi Supabase; mặc định thành công.
// opt: { noId: không có THU_MUC_ID, missing: getFolderById báo không tìm thấy }.
function run(folder, resp, fn, opt) {
  opt = opt || {};
  const logs = [], created = [], calls = [], folders = [];
  const props = { SUPABASE_URL: "https://vidugia.supabase.co", SUPABASE_SECRET_KEY: ["sb", "secret", "gia"].join("_")  /* khóa giả, ghép lúc chạy để bộ kiểm khóa không báo nhầm */, THU_MUC_ID: "f1", SO_BANG_LAN_TRUOC: "2" };
  if (opt.noId) delete props.THU_MUC_ID;
  const Access = { PRIVATE: "PRIVATE", ANYONE: "ANYONE", ANYONE_WITH_LINK: "ANYONE_WITH_LINK", DOMAIN: "DOMAIN", DOMAIN_WITH_LINK: "DOMAIN_WITH_LINK" };
  const f = Object.assign({
    getId: () => "f1",
    createFile: (name, text) => { created.push(name); return { getSize: () => text.length }; },
  }, folder(Access));
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    UrlFetchApp: { fetch: (url, o) => { calls.push(url.split("/").pop());
      const r = (resp && resp(url)) || { code: 200, text: /xuat$/.test(url) ? BODY : "42" };
      return { getResponseCode: () => r.code, getContentText: () => r.text }; } },
    DriveApp: { Access, getFolderById: id => { if (opt.missing) throw new Error("No item with the given ID could be found"); return f; },
      createFolder: name => { folders.push(name); return f; }, getRootFolder: () => ({ getOwner: () => user(CHU) }) },
    Session: { getEffectiveUser: () => user(CHU), getActiveUser: () => user(CHU) },
    Utilities: { formatDate: () => "2026-12-17-0200" },
    Logger: { log: m => logs.push(String(m)) },
    ScriptApp: {},
    console, JSON, Number, String, Object, Error, Array,
  });
  vm.runInContext(CODE, ctx);
  let err = null;
  try { ctx[fn || "saoLuuHangNgay"](); } catch (e) { err = String(e && e.message || e); }
  return { err, created, logs, calls, folders, props };
}
const priv = A => ({ getSharingAccess: () => A.PRIVATE, getEditors: () => [], getViewers: () => [], getOwner: () => user(CHU) });

const a = run(priv);
ok("Thư mục riêng tư: ghi file, không lỗi", !a.err && a.created.length === 1, a);
const logText = a.logs.join("\n");
ok("Nhật ký chạy có tên file và số bảng", /HH86-sao-luu-/.test(logText) && /2 bảng/.test(logText), a.logs);
ok("Nhật ký chạy ghi số dòng (3 dòng)", /3 dòng/.test(logText), a.logs);
ok("Nhật ký chạy KHÔNG có tổng nợ, tổng đã thu (987654321, 123456789)", !/987654321|123456789|987\.654\.321|123\.456\.789/.test(logText) && !/tong_no|tong_da_thu/.test(logText), a.logs);

const cases = [
  ["chia sẻ cho một người khác (người xem)", A => Object.assign(priv(A), { getViewers: () => [user("nguoikhac@vidu.test")] })],
  ["chia sẻ cho một người khác (người sửa)", A => Object.assign(priv(A), { getEditors: () => [user("nguoikhac@vidu.test")] })],
  ["bật chia sẻ công khai", A => Object.assign(priv(A), { getSharingAccess: () => A.ANYONE })],
  ["bật chia sẻ cho ai có đường link", A => Object.assign(priv(A), { getSharingAccess: () => A.ANYONE_WITH_LINK })],
  ["bật chia sẻ trong tổ chức theo đường link", A => Object.assign(priv(A), { getSharingAccess: () => A.DOMAIN_WITH_LINK })],
  ["thư mục không thuộc tài khoản chủ", A => Object.assign(priv(A), { getOwner: () => user("nguoikhac@vidu.test") })],
  ["thư mục trong Drive dùng chung (không có chủ)", A => Object.assign(priv(A), { getOwner: () => null })],
  ["vừa bật công khai vừa chia sẻ người khác", A => Object.assign(priv(A), { getSharingAccess: () => A.ANYONE, getEditors: () => [user("nguoikhac@vidu.test")] })],
];
for (const [name, mk] of cases) {
  const r = run(mk);
  ok(`Thư mục ${name}: dừng, báo lỗi rõ`, !!r.err && /riêng tư/.test(r.err), r.err);
  ok(`Thư mục ${name}: KHÔNG ghi file, không ghi nhật ký sao lưu lên Supabase`, r.created.length === 0 && !r.calls.includes("hh86_sao_luu_ghi_nhat_ky"), r);
  ok(`Thư mục ${name}: báo lỗi không lộ email người được chia sẻ`, !r.err || !/nguoikhac@vidu\.test/.test(r.err), r.err);
}
// Chủ có trong danh sách người sửa (Drive đôi khi trả cả chủ): vẫn là riêng tư.
const b = run(A => Object.assign(priv(A), { getEditors: () => [user(CHU)], getViewers: () => [user(CHU.toUpperCase())] }));
ok("Danh sách người có quyền chỉ có chủ: vẫn ghi file", !b.err && b.created.length === 1, b);

// ---------- Codex a4e581a mục 8: báo lỗi chỉ có mã HTTP, tên hàm, mã lỗi đã lọc; không lọt nội dung phản hồi thô ----------
const LEAK = /12500000|12\.500\.000|test@example\.com|total/;
const e1 = run(priv, url => /xuat$/.test(url) ? { code: 500, text: JSON.stringify({ total: 12500000, email: "test@example.com" }) } : null);
ok("Supabase lỗi 500 kèm số tiền, email trong phản hồi: có báo lỗi", !!e1.err, e1.err);
ok("Báo lỗi có mã HTTP và tên hàm", /500/.test(e1.err || "") && /hh86_sao_luu_xuat/.test(e1.err || ""), e1.err);
ok("Báo lỗi KHÔNG có số tiền 12500000, email test@example.com, chữ total", !LEAK.test(e1.err || "") && !LEAK.test(e1.logs.join(" ")), e1.err);
ok("Lỗi khi xuất: không ghi file", e1.created.length === 0, e1.created);
const e2 = run(priv, url => /xuat$/.test(url) ? { code: 400, text: JSON.stringify({ code: "P0001", message: "HH86_NOT_ALLOWED total=12500000 email=test@example.com", details: "total=12500000", hint: null }) } : null);
ok("Lỗi PostgREST: giữ mã lỗi đã lọc (P0001, HH86_NOT_ALLOWED)", /P0001/.test(e2.err || "") && /HH86_NOT_ALLOWED/.test(e2.err || ""), e2.err);
ok("Lỗi PostgREST: không lọt số tiền, email trong message/details", !LEAK.test(e2.err || ""), e2.err);
const e3 = run(priv, url => /xuat$/.test(url) ? { code: 401, text: JSON.stringify({ code: "<script>" + "x".repeat(300), message: "test@example.com" }) } : null);
ok("Mã lỗi lạ (không đúng dạng) bị bỏ, không lọt email", !!e3.err && !/test@example\.com|<script>|xxxx/.test(e3.err), e3.err);
// Ghi nhật ký sao lưu trả về nội dung lạ (không phải số dòng): nhật ký chạy không in nội dung đó.
const e4 = run(priv, url => /ghi_nhat_ky$/.test(url) ? { code: 200, text: JSON.stringify({ total: 12500000, email: "test@example.com" }) } : null);
ok("Phản hồi ghi nhật ký lạ: vẫn sao lưu xong, nhật ký chạy không in nội dung phản hồi", !e4.err && e4.created.length === 1 && !LEAK.test(e4.logs.join(" ")), e4.logs);

// Hàm kiểm tay kiemThuMucRiengTu: chỉ kiểm thư mục, không gọi Supabase, không ghi file.
const k1 = run(A => Object.assign(priv(A), { getSharingAccess: () => A.ANYONE_WITH_LINK }), null, "kiemThuMucRiengTu");
ok("kiemThuMucRiengTu: thư mục bật chia sẻ theo đường link thì báo lỗi, không gọi Supabase, không ghi file", !!k1.err && !k1.calls.length && !k1.created.length, k1);
const k2 = run(priv, null, "kiemThuMucRiengTu");
ok("kiemThuMucRiengTu: thư mục riêng tư thì báo ổn, không gọi Supabase, không ghi file", !k2.err && !k2.calls.length && !k2.created.length && /riêng tư/.test(k2.logs.join(" ")), k2);

// Codex 3f471f7 mục 7: kiemThuMucRiengTu chỉ đọc thư mục theo THU_MUC_ID; không thấy thì báo lỗi, KHÔNG tạo thư mục, KHÔNG ghi đè THU_MUC_ID.
const k3 = run(priv, null, "kiemThuMucRiengTu", { missing: true });
ok("kiemThuMucRiengTu: THU_MUC_ID trỏ tới thư mục không còn: báo lỗi, không tạo thư mục, giữ nguyên THU_MUC_ID",
  !!k3.err && /không tìm thấy/i.test(k3.err) && !k3.folders.length && k3.props.THU_MUC_ID === "f1" && !k3.calls.length, { err: k3.err, folders: k3.folders, id: k3.props.THU_MUC_ID });
const k4 = run(priv, null, "kiemThuMucRiengTu", { noId: true });
ok("kiemThuMucRiengTu: chưa đặt THU_MUC_ID: báo lỗi, không tạo thư mục, không đặt THU_MUC_ID",
  !!k4.err && !k4.folders.length && k4.props.THU_MUC_ID === undefined && !k4.calls.length, { err: k4.err, folders: k4.folders, id: k4.props.THU_MUC_ID });

// ---------- Codex a4e581a mục 4: quyền đọc email tài khoản (Session.getEffectiveUser().getEmail()) ----------
const manifest = JSON.parse(readFileSync(join(ROOT, "sao-luu-tu-dong", "appsscript.json"), "utf8"));
ok("appsscript.json xin quyền userinfo.email (để đọc email tài khoản đang chạy khi kiểm thư mục riêng tư)",
  (manifest.oauthScopes || []).includes("https://www.googleapis.com/auth/userinfo.email"), manifest.oauthScopes);

console.log(`Sao lưu tự động (riêng tư, nhật ký): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
