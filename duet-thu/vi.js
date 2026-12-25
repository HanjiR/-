// Mọi chữ tiếng Việt cửa thử nói với Claude. Mọi câu đều mở đầu bằng "SỐ GIẢ".
const tien = n => String(n).replace(/\B(?=(\d{3})+$)/g, ".") + " đồng";
const so = n => String(n).replace(".", ",");
const G = "SỐ GIẢ. ";
export const VI = {
  ten: "HH86 cửa thử (SỐ GIẢ)",
  huongDan: G + "Đây là cửa thử của HH86 Food: mọi con số, mọi khách đều bịa, không có gì được lưu. Khi đọc cho người dùng, luôn nói rõ là số giả. "
    + "Chỉ đọc lại số cửa trả về, không tự cộng trừ. Gọi cửa không được thì nói chưa lấy được số, không đọc số cũ. "
    + "Gửi đơn nháp: tìm khách để lấy mã, thiếu gì thì hỏi lại từng câu, đọc lại cả đơn, người dùng nói đúng rồi mới gửi.",
  loi: {
    chuaCoKhoa: G + "Cửa chưa được đặt khóa nên từ chối mọi lần gọi.", saiKhoa: G + "Từ chối: thiếu khóa hoặc sai khóa.", saiNguon: G + "Từ chối: nơi gọi không được phép.",
    chiPost: G + "Chỉ nhận POST.", quaDai: G + "Nội dung quá dài.", hongJson: G + "Nội dung không phải JSON.", saiDang: G + "Yêu cầu sai dạng.", phienBan: G + "Phiên bản giao thức chưa hỗ trợ.",
    lechDauMuc: G + "Tiêu đề yêu cầu thiếu hoặc không khớp nội dung.", thieuMeta: G + "Yêu cầu thiếu khai báo khả năng của nơi gọi.", khongCoLenh: G + "Cửa không có lệnh này.", khongCoCongCu: G + "Cửa không có công cụ này.",
  },
  congCu: {
    doc_so: { tieuDe: "Đọc số (SỐ GIẢ)", moTa: G + "Trả các số giả cố định: nợ quá hạn, nợ đến hạn 7 ngày tới, đơn sắp giao, tiền thu trong ngày, tổng lãi tháng, kết quả tự kiểm đêm. Khách chỉ hiện bằng mã." },
    tim_khach: { tieuDe: "Tìm khách (SỐ GIẢ)", moTa: G + "Tìm khách giả theo mã hoặc tên gọi tắt, trả tối đa 3 khách. Nhiều khách hoặc không có khách nào thì hỏi lại người dùng, không tự chọn.", tim: "Mã khách (ví dụ KH-901) hoặc tên gọi tắt" },
    gui_don_nhap: {
      tieuDe: "Gửi đơn nháp (SỐ GIẢ)", moTa: G + "Gửi một đơn nháp giả. Cửa chỉ trả lại đúng nội dung đã nhận, không lưu, không tạo đơn. Chỉ gọi sau khi đã đọc lại cả đơn và người dùng nói đúng. Không tự đoán số lượng.",
      maLanGui: "Mã riêng của lần gửi này. Gửi lại cùng nháp thì dùng lại mã cũ", maKhach: "Mã khách lấy từ tim_khach, hoặc CHUA_RO nếu chưa rõ khách nào", hang: "Các dòng hàng", tenHang: "Tên hàng như người dùng nói",
      soLuong: "Số lượng người dùng nói rõ", donVi: "Đơn vị, ví dụ kg", gia: "Đơn giá, số nguyên đồng. Chỉ ghi khi người dùng nói rõ giá", ngayGiao: "Ngày giao, dạng NĂM-THÁNG-NGÀY", cauNoi: "Nguyên câu người dùng đã nói",
    },
  },
  docSo: (s, luc) => [G + "Đây không phải số của HH86.", `Cửa nhận lần gọi này lúc ${luc} (giờ Việt Nam).`,
    `Nợ quá hạn: ${s.quaHan.length} khoản, tổng ${tien(s.tongQuaHan)}. ${s.quaHan.map(x => `${x.ma} nợ ${tien(x.tien)}`).join("; ")}.`,
    `Nợ đến hạn 7 ngày tới: ${s.denHan.length} khoản, tổng ${tien(s.tongDenHan)}. ${s.denHan.map(x => `${x.ma} nợ ${tien(x.tien)}`).join("; ")}.`,
    `Đơn giao hôm nay: ${s.giaoHomNay}. Đơn giao ngày mai: ${s.giaoNgayMai}. Đơn đã quá ngày giao: ${s.giaoQuaNgay}.`,
    `Tiền thu hôm nay, đã xác nhận: ${tien(s.thuHomNay)}. Còn chờ xác nhận: ${tien(s.thuChoXacNhan)}.`,
    `Tổng lãi tháng này: ${tien(s.laiThang)}. Còn ${s.dongThieuGiaVon} dòng thiếu giá vốn, ${s.donChuaDuyetLai} đơn chưa duyệt lãi.`,
    `Tự kiểm đêm qua: ${s.tuKiem}, chạy lúc ${s.tuKiemLuc}.`, "Tồn kho và nợ xưởng: chưa có.", "Hết. Tất cả đều là SỐ GIẢ."].join("\n"),
  khongThay: G + "Không thấy khách giả nào khớp. Hỏi lại người dùng. Không tự đoán, không tạo khách mới.",
  thayKhach: ds => [G + (ds.length === 1 ? "Có 1 khách khớp." : `Có ${ds.length} khách khớp. Hỏi người dùng chọn khách nào.`), ...ds.map(k => `${k.ma}: ${k.ten}, nhóm ${k.nhom}, mua gần nhất ${k.mua}`)].join("\n"),
  daNhan: (n, luc) => [G + "Cửa thử đã nhận nháp này. KHÔNG lưu, KHÔNG có đơn nào được tạo.", `Cửa nhận lúc ${luc} (giờ Việt Nam).`, `Mã lần gửi: ${n.ma_lan_gui}`, `Khách: ${n.ma_khach === "CHUA_RO" ? "chưa rõ" : n.ma_khach}`,
    ...n.hang.map((h, i) => `Dòng ${i + 1}: ${h.ten_hang}, ${so(h.so_luong)} ${h.don_vi}, ${h.gia === undefined ? "chưa có giá" : `giá ${tien(h.gia)}`}`), `Ngày giao: ${n.ngay_giao ? n.ngay_giao.split("-").reverse().join("/") : "chưa có"}`, `Câu đã nói: ${n.cau_noi}`].join("\n"),
  noiDungSai: ds => G + "Cửa chưa nhận, vì: " + ds.join("; ") + ". Hỏi lại người dùng phần còn thiếu, không tự đoán.",
  sai: { thieu: k => `thiếu ${k}`, la: k => `có phần lạ: ${k}`, kieu: k => `${k} sai kiểu`, danhSach: k => `${k} không có trong danh sách của cửa thử`, khoang: k => `${k} ngoài khoảng cho phép`, dai: k => `${k} trống hoặc quá dài`, dang: k => `${k} sai dạng`, ngay: "ngay_giao không phải ngày có thật" },
};
