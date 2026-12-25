/**
 * HH86 – Sao lưu tự động hằng ngày vào Google Drive riêng của chủ (mục 6 của docs/plan.md).
 *
 * Chạy trong Google Apps Script, bằng tài khoản Google của chủ. Dữ liệu đi thẳng từ Supabase vào Drive của chủ,
 * không qua AI, không qua GitHub.
 *
 * Cài đặt (chủ tự làm, xem README.md):
 *   Script properties (Cài đặt dự án → Thuộc tính tập lệnh):
 *     SUPABASE_URL         https://<mã project>.supabase.co
 *     SUPABASE_SECRET_KEY  khóa bí mật sb_secret_… (chủ tự dán, KHÔNG dán vào chat hay code)
 *   Rồi chạy hàm caiLichHangNgay một lần.
 *
 * Mỗi lần chạy:
 *   1. Gọi hàm hh86_sao_luu_xuat trên Supabase (chỉ khóa bí mật gọi được, chỉ đọc).
 *   2. Kiểm tra file: tự đếm số bảng (không ghi cứng). Mỗi bảng trong "dấu vân tay" phải có trong file, số dòng phải khớp,
 *      và số bảng không được ít hơn lần sao lưu trước (phòng mất bảng). Thêm bảng mới thì không phải sửa file này.
 *   3. Kiểm thư mục sao lưu còn riêng tư (phiên bản 3, 17/12/2026): thư mục phải thuộc tài khoản đang chạy, không chia sẻ
 *      chung (công khai, theo đường link, trong tổ chức), và không có ai khác trong danh sách người xem / người sửa.
 *      Sai một điều thì dừng, báo lỗi, KHÔNG ghi file.
 *   4. Lưu file JSON vào thư mục riêng đó.
 *   5. Ghi một dòng vào nhật ký sao lưu (backup_log) trên Supabase.
 *   6. (Phiên bản 4, 23/12/2026) Sao lưu xong hẳn rồi mới gọi hàm chỉ đọc hh86_tu_kiem: máy chủ tự kiểm các bất biến về tiền.
 *      Đạt thì chỉ ghi nhật ký chạy. Không đạt, hoặc không kiểm được, thì gửi email cho chính tài khoản đang chạy script,
 *      chỉ nêu điều nào và số lỗi. Tự kiểm hỏng kiểu gì cũng không ảnh hưởng bản sao lưu vừa lưu.
 *      (Phiên bản 5, 25/12/2026) Đọc thêm hai điều B1 tồn kho, A13 nợ nhà cung cấp khi máy chủ đã có phần kho.
 * Nhật ký chạy (Nhật ký thực thi của Apps Script) chỉ ghi tên file, số bảng, số dòng; không ghi số tiền (tổng nợ, tổng đã thu).
 * Lỗi ở bất kỳ bước nào thì dừng và báo lỗi; Google tự gửi email báo lỗi cho chủ.
 * Không bao giờ xóa file sao lưu cũ.
 */

var TEN_THU_MUC = 'HH86 – Sao lưu (riêng tư)';
// Phiên bản 2 (05/12/2026): bỏ số bảng ghi cứng (trước là 17), tự đếm.
var SO_BANG_TOI_THIEU = 17;   // số bảng lúc bắt đầu sao lưu; file nào ít hơn thì chắc chắn thiếu

function caiDat_() {
  var p = PropertiesService.getScriptProperties();
  var url = (p.getProperty('SUPABASE_URL') || '').trim();
  var key = (p.getProperty('SUPABASE_SECRET_KEY') || '').trim();
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) throw new Error('Chưa đặt SUPABASE_URL hoặc sai dạng (https://<mã>.supabase.co).');
  if (key.indexOf('sb_secret_') !== 0) throw new Error('Chưa đặt SUPABASE_SECRET_KEY, hoặc đây không phải khóa bí mật sb_secret_.');
  return { url: url, key: key };
}

function goiHam_(cfg, ten, thamSo) {
  var r = UrlFetchApp.fetch(cfg.url + '/rest/v1/rpc/' + ten, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: cfg.key },
    payload: JSON.stringify(thamSo || {}),
    muteHttpExceptions: true,
  });
  var code = r.getResponseCode();
  // Phiên bản 3.1 (17/12/2026, Codex soát a4e581a mục 8): báo lỗi chỉ có mã HTTP, tên hàm và mã lỗi đã lọc.
  // KHÔNG đưa nội dung phản hồi thô vào báo lỗi (có thể chứa số tiền, email); Google gửi báo lỗi qua email.
  if (code !== 200) {
    var ma = maLoi_(r.getContentText());
    throw loiCuaMinh_('Supabase trả lỗi ' + code + ' khi gọi ' + ten + (ma ? ' (mã ' + ma + ')' : '') + '.');
  }
  return r.getContentText();
}

// Các mã HH86_ mà ba hàm script này gọi có thể trả về. Mã khác thì không chép ra báo lỗi hay email (23/12/2026, Codex soát 222c56e..041c01e).
var MA_HH86 = ['HH86_NOT_ALLOWED', 'HH86_NO_DELETE'];

// Mã lỗi PostgreSQL được chép ra. Phải liệt kê từng mã, vì nhiều mã chỉ gồm 5 chữ số, nhìn dạng thì không phân biệt được với một
// số tiền như 75000 (23/12/2026, Codex soát 041c01e..0bd9255). Mã ngoài danh sách thì bỏ; báo lỗi vẫn có mã HTTP và tên hàm.
var MA_POSTGRES = [
  'P0001', '42501', '42883', '42P01', '42703', '28P01',   // máy chủ chặn, thiếu quyền, thiếu hàm, thiếu bảng, thiếu cột, sai mật khẩu
  '57014', '55P03', '40001', '40P01',                     // quá giờ, chờ khóa quá lâu, hai giao dịch vướng nhau
  '53100', '53200', '53300', '57P01', '57P03', '08006',   // hết đĩa, hết bộ nhớ, quá nhiều kết nối, máy chủ đang tắt hoặc đang bật, mất kết nối
  '25006', '23505', '23514', 'XX000'                      // chỉ đọc, trùng, trái ràng buộc, lỗi trong máy chủ
];

/** Báo lỗi do chính script này viết (không có dữ liệu lạ). Chỉ lỗi có dấu này mới được chép lời ra email; nhìn lời thì không biết ai viết. */
function loiCuaMinh_(loi) {
  var e = new Error(loi);
  e.hh86CuaMinh = true;
  return e;
}

/** Lấy mã lỗi từ phản hồi lỗi của Supabase: chỉ mã PostgREST đúng dạng (PGRST202) và mã có trong hai danh sách trên. */
function maLoi_(text) {
  var out = [];
  try {
    var j = JSON.parse(text);
    var c = j && typeof j.code === 'string' ? j.code : '';
    if (MA_POSTGRES.indexOf(c) >= 0 || /^PGRST[0-9]{3}$/.test(c)) out.push(c);
    var m = j && typeof j.message === 'string' ? j.message.match(/HH86_\w+/) : null;
    if (m && MA_HH86.indexOf(m[0]) >= 0) out.push(m[0]);
  } catch (e) { /* không phải JSON: không lấy gì */ }
  return out.join(', ');
}

function thuMuc_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('THU_MUC_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* thư mục bị xóa: tạo lại */ }
  }
  var f = DriveApp.createFolder(TEN_THU_MUC);
  p.setProperty('THU_MUC_ID', f.getId());
  return f;
}

/**
 * Phiên bản 3 (17/12/2026, Codex soát 4764d5f): kiểm thư mục còn riêng tư trước khi ghi file.
 * Báo lỗi chỉ nói lý do, không in email của người được chia sẻ.
 */
function kiemRiengTu_(f) {
  var toi = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (!toi) throw new Error('Không đọc được tài khoản đang chạy sao lưu, nên không kiểm được thư mục còn riêng tư. Không ghi file.');
  var chu = f.getOwner();
  if (!chu || String(chu.getEmail() || '').toLowerCase() !== toi) {
    throw new Error('Thư mục sao lưu không thuộc tài khoản đang chạy sao lưu (hoặc nằm trong Drive dùng chung), nên không còn riêng tư. Không ghi file.');
  }
  if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) {
    throw new Error('Thư mục sao lưu đang bật chia sẻ chung (công khai, ai có đường link, hoặc trong tổ chức), nên không còn riêng tư. Tắt chia sẻ rồi chạy lại. Không ghi file.');
  }
  var khac = f.getEditors().concat(f.getViewers()).filter(function (u) {
    return String(u.getEmail() || '').toLowerCase() !== toi;
  });
  if (khac.length) {
    throw new Error('Thư mục sao lưu đang chia sẻ cho ' + khac.length + ' người khác ngoài chủ, nên không còn riêng tư. Bỏ chia sẻ rồi chạy lại. Không ghi file.');
  }
}

/**
 * Chỉ kiểm thư mục sao lưu còn riêng tư, không gọi Supabase, không ghi file, không cần khóa.
 * Dùng để kiểm tay chốt chia sẻ trong MỘT DỰ ÁN THỬ RIÊNG với MỘT THƯ MỤC TRỐNG (xem README.md).
 */
function kiemThuMucRiengTu() {
  // Phiên bản 3.2 (17/12/2026, Codex soát 3f471f7 mục 7): chỉ ĐỌC thư mục theo THU_MUC_ID. Không thấy thì báo lỗi;
  // không tạo thư mục mới, không ghi đè THU_MUC_ID (khác hàm sao lưu hằng ngày).
  var id = PropertiesService.getScriptProperties().getProperty('THU_MUC_ID');
  if (!id) throw new Error('Chưa đặt THU_MUC_ID (mã thư mục cần kiểm). Không tạo thư mục mới.');
  var f;
  try { f = DriveApp.getFolderById(id); } catch (e) { f = null; }
  if (!f) throw new Error('Không tìm thấy thư mục theo THU_MUC_ID (hoặc không có quyền mở). Không tạo thư mục mới, không đổi THU_MUC_ID.');
  kiemRiengTu_(f);
  Logger.log('Thư mục sao lưu đang riêng tư.');
}

/** Hàm chạy hằng ngày. Cũng có thể bấm chạy tay để thử. */
function saoLuuHangNgay() {
  var cfg = caiDat_();
  var text = goiHam_(cfg, 'hh86_sao_luu_xuat');
  var d = JSON.parse(text);

  // Kiểm tra file trước khi lưu: tự đếm số bảng.
  var props = PropertiesService.getScriptProperties();
  var bang = Object.keys(d.tables || {});
  var vanTay = d.fingerprint || [];
  if (vanTay.length !== bang.length) throw new Error('Số bảng trong file (' + bang.length + ') khác số bảng trong dấu vân tay (' + vanTay.length + ').');
  var lanTruoc = Number(props.getProperty('SO_BANG_LAN_TRUOC') || SO_BANG_TOI_THIEU);
  if (bang.length < lanTruoc) throw new Error('File sao lưu thiếu bảng: có ' + bang.length + ', lần trước có ' + lanTruoc + '.');
  vanTay.forEach(function (f) {
    if (!(f.bang in d.tables)) throw new Error('Thiếu bảng ' + f.bang + ' trong file.');
    var n = JSON.parse(d.tables[f.bang]).length;
    if (n !== Number(f.so_dong)) throw new Error('Bảng ' + f.bang + ': ' + n + ' dòng, dấu vân tay ghi ' + f.so_dong + '.');
  });

  var ten = 'HH86-sao-luu-' + Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd-HHmm') + '.json';
  var thuMuc = thuMuc_();
  kiemRiengTu_(thuMuc);   // sai thì dừng ở đây, chưa ghi gì
  var file = thuMuc.createFile(ten, text, 'application/json');
  if (file.getSize() < text.length * 0.9) throw new Error('File trên Drive không đủ dung lượng sau khi lưu.');

  var dong = goiHam_(cfg, 'hh86_sao_luu_ghi_nhat_ky', { ten_file: ten, so_tong: d.totals });
  props.setProperty('SO_BANG_LAN_TRUOC', String(bang.length));
  // Chỉ ghi số bảng và số dòng; không ghi số tiền vào nhật ký chạy (17/12/2026).
  var soDong = vanTay.reduce(function (t, f) { return t + Number(f.so_dong); }, 0);
  // Chỉ in số dòng nhật ký nếu đúng là một con số (không in phản hồi thô).
  var soNhatKy = /^\s*\d+\s*$/.test(String(dong)) ? String(dong).trim() : '?';
  Logger.log('Đã sao lưu: ' + ten + ' · ' + bang.length + ' bảng · ' + soDong + ' dòng · nhật ký dòng ' + soNhatKy);

  tuKiemSauSaoLuu_(cfg);   // luôn là bước cuối: mọi việc của sao lưu đã xong
}

// ---------- Tự kiểm sau khi sao lưu (phiên bản 4, 23/12/2026) ----------
// Tên các điều theo docs/quy-tac-so-lieu.md mục A, thêm LAI. Phải đủ đúng các điều này thì kết quả mới được tin.
var DIEU_TU_KIEM = {
  A1: 'Công nợ', A2: 'Mỗi đồng thu nằm đúng một chỗ', A4: 'Số lượng, tiền hàng không âm', A5: 'Hàng hoàn về không vượt số đã giao',
  A8: 'Tiền số nguyên, làm tròn', A11: 'Một lần ghi chỉ một dòng', A12: 'Nợ đầu kỳ',
  LAI: 'Số gốc của lãi tháng',  // số gốc có bị sửa, bị mất không; KHÔNG phải so lãi app với lãi máy chủ (A3)
  // Từ phiên bản 5 (25/12/2026): máy chủ có phần kho thì trả kết quả phiên bản 2, thêm hai điều này.
  B1: 'Tồn kho', A13: 'Nợ nhà cung cấp'
};
var DIEU_TU_PHIEN_BAN_2 = ['B1', 'A13'];

function tuKiemSauSaoLuu_(cfg) {
  var kq;
  try {
    kq = docTuKiem_(goiHam_(cfg, 'hh86_tu_kiem'));
  } catch (e) {
    // Chưa có hàm, máy chủ lỗi, quá giờ, mất mạng, kết quả lạ: đều là "không kiểm được", không bao giờ coi là đạt.
    // Chỉ giữ lời báo do script này tự viết (có dấu của loiCuaMinh_); lời báo khác có thể chứa địa chỉ, tên, số tiền, nên không chép ra,
    // dù nó mở đầu giống lời của script.
    var m = e && e.hh86CuaMinh === true ? String(e.message) : '';
    kq = { dat: false, dong: ['Không kiểm được: ' + (/\(mã PGRST202\)/.test(m) ? 'máy chủ chưa có hàm hh86_tu_kiem.'
      : m || 'không gọi được máy chủ hoặc quá giờ.')] };
  }
  if (kq.dat) {
    Logger.log('Tự kiểm số liệu: đạt (' + kq.dieu.join(', ') + ').');
    return;
  }
  Logger.log('Tự kiểm số liệu: ' + kq.dong.join(' | '));
  try {
    guiEmailTuKiem_('HH86: tự kiểm số liệu đêm nay cần xem lại', [
      'Bản sao lưu đêm nay đã lưu xong bình thường. Bước tự kiểm số liệu sau đó có việc cần xem:', ''
    ].concat(kq.dong.map(function (d) { return '- ' + d; }), [
      '', 'Chưa sửa gì trên app vội. Chuyển nguyên email này cho trợ lý để tìm nguyên nhân.'
    ]).join('\n'));
  } catch (e) {
    // Không gửi được email thì không được im lặng: báo lỗi để Google tự gửi thư báo. Bản sao lưu đã xong trước đó, không bị ảnh hưởng.
    throw new Error('BẢN SAO LƯU ĐÃ LƯU XONG. Tự kiểm số liệu có việc cần xem nhưng không gửi được email (chưa cấp quyền gửi email?): ' + kq.dong.join(' | '));
  }
}

/** Đọc kết quả tự kiểm. Sai dạng, phiên bản lạ, có điều lạ, thiếu điều, hoặc kết quả chung không khớp từng điều thì báo lỗi (thành "không kiểm được"). */
function docTuKiem_(text) {
  var d = null;
  try { d = JSON.parse(text); } catch (e) { /* xử lý ở dưới */ }
  // JSON có hai khóa trùng tên thì JSON.parse chỉ giữ khóa sau, mất lặng lẽ khóa trước (có thể là "không đạt"). Ghi lại thành chữ rồi so với
  // bản gốc (bỏ khoảng trắng): khác một chữ là không tin. Kết quả đúng chỉ có tên điều, đạt / không đạt và số nguyên nên luôn khớp.
  if (d && JSON.stringify(d).replace(/\s/g, '') !== String(text).replace(/\s/g, '')) d = null;
  if (!d || typeof d !== 'object' || !d.dieu || typeof d.dieu !== 'object') throw loiCuaMinh_('Kết quả tự kiểm không đọc được.');
  // Máy chủ đổi cách trả kết quả mà script chưa cập nhật: không đoán, không chép tên lạ ra email.
  if (d.phien_ban !== 1 && d.phien_ban !== 2) throw loiCuaMinh_('Kết quả tự kiểm là phiên bản script này chưa biết.');
  // Phiên bản 1 (máy chủ chưa có phần kho) phải có đúng 8 điều, phiên bản 2 đúng 10 điều: thiếu một điều là không kiểm được.
  var can = Object.keys(DIEU_TU_KIEM).filter(function (ma) { return d.phien_ban === 2 || DIEU_TU_PHIEN_BAN_2.indexOf(ma) < 0; });
  if (Object.keys(d.dieu).some(function (ma) { return can.indexOf(ma) < 0; })) {
    throw loiCuaMinh_('Kết quả tự kiểm có điều script này chưa biết.');
  }
  var dong = [];
  can.forEach(function (ma) {
    var x = d.dieu[ma], ten = ma + ' (' + DIEU_TU_KIEM[ma] + ')';
    var so = x && typeof x.so_loi === 'number' && x.so_loi >= 0 && Math.floor(x.so_loi) === x.so_loi ? x.so_loi : null;
    if (x && x.ket_qua === 'dat' && so === 0) return;
    if (x && x.ket_qua === 'khong_dat' && so > 0) dong.push(ten + ': ' + so + ' lỗi');
    else dong.push(ten + ': không kiểm được');
  });
  if (!dong.length && d.ket_qua !== 'dat') throw loiCuaMinh_('Kết quả tự kiểm không khớp với từng điều.');
  return { dat: !dong.length, dong: dong, dieu: can };
}

function guiEmailTuKiem_(tieuDe, noiDung) {
  var toi = String(Session.getEffectiveUser().getEmail() || '');
  if (!toi) throw new Error('Không đọc được tài khoản đang chạy.');
  MailApp.sendEmail(toi, tieuDe, noiDung);
}

/** Bấm chạy tay một lần sau khi cập nhật: cấp quyền gửi email và gửi một email thử. Không gọi Supabase, không ghi file. */
function thuEmailTuKiem() {
  guiEmailTuKiem_('HH86: thử email tự kiểm', 'Đây là email thử. Nhận được email này nghĩa là báo động tự kiểm số liệu sẽ tới đúng hộp thư này.');
  Logger.log('Đã gửi email thử tới tài khoản đang chạy script.');
}

/** Chạy một lần để đặt lịch: mỗi ngày khoảng 2–3 giờ sáng (giờ Việt Nam). Chạy lại không tạo lịch trùng. */
function caiLichHangNgay() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'saoLuuHangNgay') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('saoLuuHangNgay').timeBased().everyDays(1).atHour(2).inTimezone('Asia/Ho_Chi_Minh').create();
  Logger.log('Đã đặt lịch sao lưu mỗi ngày lúc 2–3 giờ sáng.');
}
