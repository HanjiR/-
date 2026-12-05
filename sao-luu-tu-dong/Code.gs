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
 *   3. Lưu file JSON vào thư mục riêng trên Drive (không chia sẻ với ai).
 *   4. Ghi một dòng vào nhật ký sao lưu (backup_log) trên Supabase.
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
  // Chỉ báo mã lỗi và một đoạn ngắn; không in khóa.
  if (code !== 200) throw new Error('Supabase trả lỗi ' + code + ' khi gọi ' + ten + ': ' + r.getContentText().slice(0, 200));
  return r.getContentText();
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
  var file = thuMuc_().createFile(ten, text, 'application/json');
  if (file.getSize() < text.length * 0.9) throw new Error('File trên Drive không đủ dung lượng sau khi lưu.');

  var dong = goiHam_(cfg, 'hh86_sao_luu_ghi_nhat_ky', { ten_file: ten, so_tong: d.totals });
  props.setProperty('SO_BANG_LAN_TRUOC', String(bang.length));
  Logger.log('Đã sao lưu: ' + ten + ' · ' + bang.length + ' bảng · ' + JSON.stringify(d.totals) + ' · nhật ký dòng ' + dong);
}

/** Chạy một lần để đặt lịch: mỗi ngày khoảng 2–3 giờ sáng (giờ Việt Nam). Chạy lại không tạo lịch trùng. */
function caiLichHangNgay() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'saoLuuHangNgay') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('saoLuuHangNgay').timeBased().everyDays(1).atHour(2).inTimezone('Asia/Ho_Chi_Minh').create();
  Logger.log('Đã đặt lịch sao lưu mỗi ngày lúc 2–3 giờ sáng.');
}
