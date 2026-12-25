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
const CODE = readFileSync(process.env.HH86_CODE_GS || join(ROOT, "sao-luu-tu-dong", "Code.gs"), "utf8");   // HH86_CODE_GS: chỉ để đối chứng với bản cũ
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

const MA_TK = ["A1", "A2", "A4", "A5", "A8", "A11", "A12", "LAI"];
// Kết quả tự kiểm giả: sua = { A1: 3 } là A1 có 3 lỗi, { A5: null } là A5 không kiểm được.
const tuKiem = (sua = {}, chung) => { const dieu = Object.fromEntries(MA_TK.map(m => { const n = m in sua ? sua[m] : 0;
  return [m, { ket_qua: n === null ? "khong_kiem_duoc" : n ? "khong_dat" : "dat", so_loi: n }]; }));
  return JSON.stringify({ phien_ban: 1, dieu, ket_qua: chung || (Object.values(sua).some(n => n) ? "khong_dat" : Object.values(sua).includes(null) ? "khong_kiem_duoc" : "dat") }); };
// Phiên bản 2 (25/12/2026): thêm B1 tồn kho, A13 nợ NCC.
const tuKiem2 = (sua = {}) => { const j = JSON.parse(tuKiem(sua)); for (const m of ["B1", "A13"]) { const n = m in sua ? sua[m] : 0; j.dieu[m] = { ket_qua: n === null ? "khong_kiem_duoc" : n ? "khong_dat" : "dat", so_loi: n }; } j.phien_ban = 2; return JSON.stringify(j); };

// resp(url): trả {code, text} giả cho từng lần gọi Supabase; mặc định thành công.
// opt: { noId: không có THU_MUC_ID, missing: getFolderById báo không tìm thấy }.
function run(folder, resp, fn, opt) {
  opt = opt || {};
  const logs = [], created = [], calls = [], folders = [], mails = [];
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
      const r = (resp && resp(url)) || { code: 200, text: /xuat$/.test(url) ? BODY : /tu_kiem$/.test(url) ? tuKiem() : "42" };
      return { getResponseCode: () => r.code, getContentText: () => r.text }; } },
    DriveApp: { Access, getFolderById: id => { if (opt.missing) throw new Error("No item with the given ID could be found"); return f; },
      createFolder: name => { folders.push(name); return f; }, getRootFolder: () => ({ getOwner: () => user(CHU) }) },
    Session: { getEffectiveUser: () => user(CHU), getActiveUser: () => user(CHU) },
    Utilities: { formatDate: () => "2026-12-17-0200" },
    MailApp: { sendEmail: (to, sub, body) => { if (opt.noMail) throw new Error("Specified permissions are not sufficient to call MailApp.sendEmail"); mails.push({ to, sub, body, calls: calls.slice(), created: created.length }); } },
    Logger: { log: m => logs.push(String(m)) },
    ScriptApp: {},
    console, JSON, Number, String, Object, Error, Array, Math,
  });
  vm.runInContext(CODE, ctx);
  let err = null;
  try { ctx[fn || "saoLuuHangNgay"](); } catch (e) { err = String(e && e.message || e); }
  return { err, created, logs, calls, folders, props, mails };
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

// ---------- Tự kiểm sau khi sao lưu (23/12/2026) ----------
const tk = f => url => /tu_kiem$/.test(url) ? f() : null;
const XONG = r => r.created.length === 1 && r.calls.includes("hh86_sao_luu_ghi_nhat_ky") && r.props.SO_BANG_LAN_TRUOC === "2" && /Đã sao lưu: HH86-sao-luu-/.test(r.logs.join("\n"));
const t1 = run(priv);
ok("Tự kiểm đạt: gọi sau khi sao lưu xong hẳn, chỉ ghi nhật ký chạy, không gửi email", !t1.err && XONG(t1) && t1.calls.join() === "hh86_sao_luu_xuat,hh86_sao_luu_ghi_nhat_ky,hh86_tu_kiem"
  && !t1.mails.length && /Tự kiểm số liệu: đạt/.test(t1.logs.join("\n")), t1);
// Dạng chữ máy chủ thật trả về (jsonb: có khoảng trắng, thứ tự khóa khác).
const tJ = run(priv, tk(() => ({ code: 200, text: `{"dieu": {${["A1", "A2", "A4", "A5", "A8", "A11", "A12", "LAI"].map(m => `"${m}": {"so_loi": 0, "ket_qua": "dat"}`).join(", ")}}, "ket_qua": "dat", "phien_ban": 1}\n` })));
ok("Tự kiểm đạt, đúng dạng chữ jsonb của máy chủ: đạt, không gửi email", !tJ.err && !tJ.mails.length && /Tự kiểm số liệu: đạt/.test(tJ.logs.join("\n")), tJ);
const t2 = run(priv, tk(() => ({ code: 200, text: tuKiem({ A1: 3, A5: null }) })));
ok("Tự kiểm không đạt: gửi đúng một email cho chính chủ, nêu điều và số lỗi", !t2.err && XONG(t2) && t2.mails.length === 1 && t2.mails[0].to === CHU
  && /A1 \(Công nợ\): 3 lỗi/.test(t2.mails[0].body) && /A5 \(.*\): không kiểm được/.test(t2.mails[0].body) && !/A2|A4|A8|A11|A12/.test(t2.mails[0].body), t2.mails);
{ const a = run(priv, tk(() => ({ code: 200, text: tuKiem2() }))), b = run(priv, tk(() => ({ code: 200, text: tuKiem2({ B1: 2, A13: null }) })));
  ok("Máy chủ có phần kho, đủ 10 điều: đạt, không gửi email, nhật ký ghi cả B1 và A13", !a.err && !a.mails.length && /đạt \(A1, A2, A4, A5, A8, A11, A12, LAI, B1, A13\)/.test(a.logs.join("\n")), a);
  ok("Máy chủ chưa có phần kho: nhật ký không nhận là đã kiểm tồn kho, nợ NCC", !/B1|A13/.test(t1.logs.join("\n")), t1.logs);
  ok("Tồn kho sai, nợ NCC không kiểm được: email nêu đúng hai điều đó", !b.err && XONG(b) && b.mails.length === 1 && /B1 \(Tồn kho\): 2 lỗi/.test(b.mails[0].body) && /A13 \(Nợ nhà cung cấp\): không kiểm được/.test(b.mails[0].body) && !/A1 |A2|LAI/.test(b.mails[0].body), b.mails); }
const HONG = {
  "máy chủ chưa có hàm": () => ({ code: 404, text: JSON.stringify({ code: "PGRST202", message: "Could not find the function test@example.com" }) }),
  "máy chủ lỗi 500 kèm số tiền, email": () => ({ code: 500, text: JSON.stringify({ total: 12500000, email: "test@example.com" }) }),
  "quá giờ ở máy chủ": () => ({ code: 500, text: JSON.stringify({ code: "57014", message: "canceling statement due to statement timeout 12500000" }) }),
  "mất mạng hoặc quá giờ khi gọi": () => { throw new Error("Timeout: https://vidugia.supabase.co test@example.com 12500000"); },
  "trả về không phải JSON": () => ({ code: 200, text: "<html>12500000 test@example.com" }),
  "trả về null": () => ({ code: 200, text: "null" }),
  "trả về rỗng {}": () => ({ code: 200, text: "{}" }),
  "ghi đạt nhưng thiếu điều A11": () => { const j = JSON.parse(tuKiem()); delete j.dieu.A11; return { code: 200, text: JSON.stringify(j) }; },
  "ghi đạt nhưng số lỗi là chữ": () => { const j = JSON.parse(tuKiem()); j.dieu.A2.so_loi = "test@example.com 12500000"; return { code: 200, text: JSON.stringify(j) }; },
  "ghi đạt nhưng số lỗi khác 0": () => { const j = JSON.parse(tuKiem()); j.dieu.A2.so_loi = 4; return { code: 200, text: JSON.stringify(j) }; },
  "phiên bản lạ, mọi điều đạt": () => ({ code: 200, text: tuKiem().replace('"phien_ban":1', '"phien_ban":3') }),
  // 25/12/2026: phiên bản 2 (máy chủ có phần kho) phải đủ 10 điều; phiên bản 1 không được có hai điều của kho.
  "phiên bản 2 mà thiếu điều B1 và A13": () => ({ code: 200, text: tuKiem().replace('"phien_ban":1', '"phien_ban":2') }),
  "phiên bản 2 mà thiếu điều A13": () => { const j = JSON.parse(tuKiem2()); delete j.dieu.A13; return { code: 200, text: JSON.stringify(j) }; },
  "phiên bản 1 mà có điều B1": () => { const j = JSON.parse(tuKiem2()); delete j.dieu.A13; j.phien_ban = 1; return { code: 200, text: JSON.stringify(j) }; },
  "phiên bản là chữ": () => ({ code: 200, text: tuKiem().replace('"phien_ban":1', '"phien_ban":"1"') }),
  "không có phiên bản": () => ({ code: 200, text: tuKiem().replace('"phien_ban":1,', "") }),
  "có thêm điều lạ không đạt, kết quả chung vẫn ghi đạt": () => { const j = JSON.parse(tuKiem()); j.dieu["A13 test@example.com 12500000"] = { ket_qua: "khong_dat", so_loi: 9 }; return { code: 200, text: JSON.stringify(j) }; },
  "có thêm điều lạ tên toString": () => { const j = JSON.parse(tuKiem()); j.dieu.toString = { ket_qua: "dat", so_loi: 0 }; return { code: 200, text: JSON.stringify(j) }; },
  "từng điều đạt nhưng kết quả chung không đạt": () => ({ code: 200, text: tuKiem({}, "khong_dat") }),
  // Codex 041c01e..0bd9255 mục 8: khóa trùng tên, JSON.parse chỉ giữ khóa sau.
  "hai khóa A1, không đạt rồi đạt": () => ({ code: 200, text: tuKiem().replace('"A1":', '"A1":{"ket_qua":"khong_dat","so_loi":3},"A1":') }),
  "hai khóa A1, khóa đầu viết bằng mã ký tự": () => ({ code: 200, text: tuKiem().replace('"A1":', '"\\u00411":{"ket_qua":"khong_dat","so_loi":3},"A1":') }),
  "hai kết quả chung, không đạt rồi đạt": () => ({ code: 200, text: tuKiem().replace('"ket_qua":"dat"}', '"ket_qua":"khong_dat","ket_qua":"dat"}') }),
  "hai số lỗi trong một điều": () => ({ code: 200, text: tuKiem().replace('"so_loi":0', '"so_loi":3,"so_loi":0') }),
};
for (const [ten, f] of Object.entries(HONG)) {
  const r = run(priv, tk(f)), m = r.mails[0] || { body: "", sub: "" }, chu = m.sub + m.body + r.logs.join(" ");
  ok(`Tự kiểm hỏng (${ten}): bản sao lưu vẫn lưu đủ, không báo lỗi chạy`, !r.err && XONG(r), r);
  ok(`Tự kiểm hỏng (${ten}): email "không kiểm được", không bao giờ ghi đạt`, r.mails.length === 1 && /không kiểm được|Không kiểm được|Kết quả tự kiểm/.test(m.body) && !/Tự kiểm số liệu: đạt/.test(chu), r.mails);
  ok(`Tự kiểm hỏng (${ten}): không lọt số tiền, email lạ, địa chỉ máy chủ`, !LEAK.test(chu) && !/supabase\.co/.test(chu), chu);
}
// Codex 041c01e..0bd9255 mục 9: mã 5 ký tự có thể là số tiền; lời ngoại lệ lạ có thể mở đầu giống lời của script.
for (const ma of ["75000", "12500", "10000", "KHACH"]) {
  const loi = () => ({ code: 400, text: JSON.stringify({ code: ma, message: "x" }) });
  const r1 = run(priv, tk(loi)), r2 = run(priv, url => /xuat$/.test(url) ? loi() : null);
  ok(`Mã 5 ký tự lạ ${ma}: không in ra email, nhật ký, báo lỗi; vẫn có mã HTTP`, r1.mails.length === 1 && !(r1.mails[0].body + r1.logs.join() + r2.err).includes(ma) && /lỗi 400/.test(r1.mails[0].body) && /lỗi 400/.test(r2.err || ""), [r1.mails, r2.err]);
}
for (const ma of ["57014", "42501", "P0001", "PGRST301"])
  ok(`Mã thật ${ma}: vẫn có trong email`, (run(priv, tk(() => ({ code: 500, text: JSON.stringify({ code: ma, message: "x" }) }))).mails[0]?.body || "").includes(`(mã ${ma})`));
for (const dau of ["Kết quả tự kiểm", "Supabase trả lỗi 500 khi gọi hh86_tu_kiem", "PGRST202 (mã PGRST202)"]) {
  const r = run(priv, tk(() => { throw new Error(dau + ": Khách Giả còn nợ 75000 test@example.com"); })), chu = r.mails.map(m => m.sub + m.body).join() + r.logs.join();
  ok(`Lời ngoại lệ lạ mở đầu bằng "${dau}": không chép ra, email nói không gọi được máy chủ`, !r.err && XONG(r) && r.mails.length === 1 && !/Khách Giả|75000|test@example/.test(chu) && /không gọi được máy chủ hoặc quá giờ/.test(chu), r.mails);
}
for (const ma of ["HH86_KHACH_NGUYEN_VAN_GIA", "HH86_NOT_ALLOWED_KHACH_GIA", "HH86_NOT_ALLOWEDx12500000"]) {
  const loi = () => ({ code: 400, text: JSON.stringify({ code: "P0001", message: ma }) });
  const r1 = run(priv, tk(loi)), r2 = run(priv, url => /xuat$/.test(url) ? loi() : null);
  ok(`Mã lạ ${ma}: không in ra email, nhật ký, báo lỗi; vẫn giữ P0001`, !/HH86_[A-Z]/.test(r1.mails.map(m => m.body).join() + r1.logs.join() + r2.err) && /P0001/.test(r1.mails[0]?.body || "") && /P0001/.test(r2.err || ""), [r1.mails, r2.err]);
}
{ const r = run(priv, tk(() => ({ code: 200, text: tuKiem({ LAI: 2 }) })));
  ok("Số gốc của lãi sai: email nêu đúng tên điều và số lỗi, không gọi là A3", r.mails.length === 1 && /LAI \(Số gốc của lãi tháng\): 2 lỗi/.test(r.mails[0].body) && !/A3/.test(r.mails[0].body), r.mails); }
ok("Kết quả của máy chủ bản trước (chưa có LAI): không kiểm được, không báo đạt", (r => r.mails.length === 1 && /LAI \(.*\): không kiểm được/.test(r.mails[0].body))(run(priv, tk(() => { const j = JSON.parse(tuKiem()); delete j.dieu.LAI; return { code: 200, text: JSON.stringify(j) }; }))));
ok("Chưa có hàm: email nói rõ", /máy chủ chưa có hàm hh86_tu_kiem/.test(run(priv, tk(HONG["máy chủ chưa có hàm"])).mails[0]?.body || ""));
const t3 = run(priv, tk(() => ({ code: 200, text: tuKiem({ A2: 1 }) })), null, { noMail: true });
ok("Không gửi được email: bản sao lưu vẫn lưu đủ; lỗi chạy nói rõ bản sao lưu đã xong và điều nào sai", XONG(t3) && /BẢN SAO LƯU ĐÃ LƯU XONG/.test(t3.err || "") && /A2 .*: 1 lỗi/.test(t3.err || ""), t3.err);
const t4 = run(priv, null, null, { noMail: true });
ok("Chưa cấp quyền email nhưng tự kiểm đạt: chạy bình thường", !t4.err && XONG(t4), t4.err);
const t5 = run(priv, url => /xuat$/.test(url) ? { code: 500, text: "{}" } : null);
ok("Sao lưu lỗi: vẫn báo lỗi như cũ, không chạy tự kiểm, không gửi email tự kiểm", !!t5.err && !t5.calls.includes("hh86_tu_kiem") && !t5.mails.length, t5);
const t6 = run(priv, null, "thuEmailTuKiem");
ok("thuEmailTuKiem: gửi một email cho chính chủ, không gọi Supabase, không ghi file", !t6.err && t6.mails.length === 1 && t6.mails[0].to === CHU && !t6.calls.length && !t6.created.length, t6);
ok("appsscript.json xin quyền script.send_mail, không xin quyền đọc hộp thư", manifest.oauthScopes.includes("https://www.googleapis.com/auth/script.send_mail") && !manifest.oauthScopes.some(s => /mail\.google\.com|gmail/.test(s)), manifest.oauthScopes);

console.log(`Sao lưu tự động (riêng tư, nhật ký): ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
