// Tự động dùng cho bản mẫu. DỮ LIỆU GIẢ.
window.HH86_DATA = {
  "_note": "DỮ LIỆU GIẢ cho bản mẫu. Tên, số điện thoại, giá và số tiền đều là hư cấu.",
  "today": "2026-12-05",
  "defaultSurchargeRate": 4.5,
  "groups": [
    {
      "id": "restaurant",
      "name": "Nhà hàng",
      "defaultCycleDays": 7,
      "payDays": 7
    },
    {
      "id": "market",
      "name": "Chợ hải sản",
      "defaultCycleDays": 3,
      "payDays": 3
    },
    {
      "id": "shop",
      "name": "Cửa hàng",
      "defaultCycleDays": 10,
      "payDays": 7
    },
    {
      "id": "event",
      "name": "Cỗ/tiệc",
      "defaultCycleDays": null,
      "payDays": 0
    },
    {
      "id": "agent",
      "name": "Đại lý",
      "defaultCycleDays": 14,
      "payDays": 14
    },
    {
      "id": "retail",
      "name": "Khách lẻ",
      "defaultCycleDays": null,
      "payDays": 0
    }
  ],
  "products": [
    {
      "sku": "CM-1",
      "name": "Chả mực loại 1",
      "unit": "kg"
    },
    {
      "sku": "CM-2",
      "name": "Chả mực loại 2",
      "unit": "kg"
    },
    {
      "sku": "CM-3",
      "name": "Chả mực loại 3",
      "unit": "kg"
    },
    {
      "sku": "CM-4",
      "name": "Chả mực loại 4",
      "unit": "kg"
    },
    {
      "sku": "CM-5",
      "name": "Chả mực loại 5",
      "unit": "kg"
    },
    {
      "sku": "CM-CHO",
      "name": "Chả mực chợ",
      "unit": "kg"
    },
    {
      "sku": "CC-1",
      "name": "Chả cá loại 1",
      "unit": "kg"
    },
    {
      "sku": "RT-1",
      "name": "Ruốc tôm loại 1",
      "unit": "kg"
    },
    {
      "sku": "MT",
      "name": "Mắm tép",
      "unit": "kg"
    },
    {
      "sku": "MK",
      "name": "Mực khô",
      "unit": "kg"
    }
  ],
  "groupPrices": {
    "restaurant": {
      "CM-1": 300000,
      "CM-2": 270000,
      "CM-3": 240000,
      "CM-4": 210000,
      "CM-5": 180000,
      "CC-1": 150000,
      "RT-1": 400000,
      "MT": 120000,
      "MK": 900000
    },
    "market": {
      "CM-3": 230000,
      "CM-4": 200000,
      "CM-5": 170000,
      "CM-CHO": 150000,
      "CC-1": 140000
    },
    "shop": {
      "CM-1": 310000,
      "CM-2": 280000,
      "CM-3": 250000,
      "CC-1": 155000,
      "RT-1": 410000,
      "MT": 125000,
      "MK": 920000
    },
    "event": {
      "CM-1": 320000,
      "CM-2": 290000,
      "CM-3": 260000,
      "CC-1": 160000
    },
    "agent": {
      "CM-1": 280000,
      "CM-2": 250000,
      "CM-3": 220000,
      "CM-4": 195000,
      "CM-5": 165000,
      "CC-1": 135000,
      "RT-1": 380000,
      "MT": 110000,
      "MK": 870000
    },
    "retail": {
      "CM-1": 350000,
      "CM-2": 320000,
      "CM-3": 290000,
      "CC-1": 180000,
      "RT-1": 450000,
      "MT": 140000,
      "MK": 980000
    }
  },
  "customers": [
    {
      "id": "KH-M01",
      "hist": {
        "sku": "CM-1",
        "qty": 3,
        "n": 6,
        "cycle": 7,
        "unpaid": 1
      },
      "name": "Nhà hàng Mẫu Hoa Sen",
      "group": "restaurant",
      "phone": "0900 000 001",
      "area": "Khu A (giả)",
      "owner": "Chủ",
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "deliveryPlace": "Cửa sau nhà hàng (giả)",
      "promised": {
        "CM-1": {
          "price": 290000,
          "date": "2026-11-10"
        }
      }
    },
    {
      "id": "KH-M02",
      "hist": {
        "sku": "CM-CHO",
        "qty": 5,
        "n": 12,
        "cycle": 3,
        "unpaid": 0,
        "pending": true
      },
      "name": "Quầy Mẫu Cô Lan (chợ)",
      "group": "market",
      "phone": "0900 000 002",
      "area": "Chợ B (giả)",
      "owner": "Sales A",
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "deliveryPlace": "Quầy số 12 (giả)",
      "promised": {}
    },
    {
      "id": "KH-M03",
      "hist": {
        "sku": "RT-1",
        "qty": 2,
        "n": 4,
        "cycle": 10,
        "unpaid": 1
      },
      "name": "Cửa hàng Mẫu Biển Xanh",
      "group": "shop",
      "phone": "0900 000 003",
      "area": "Khu C (giả)",
      "owner": "Sales B",
      "manualCycle": null,
      "surchargeRate": 0,
      "payDays": 10,
      "deliveryPlace": "Giao tận cửa hàng (giả)",
      "promised": {
        "RT-1": {
          "price": 395000,
          "date": "2026-10-28"
        }
      },
      "reminders": [
        {
          "date": "2026-12-04",
          "hm": "16:40",
          "kind": "debt",
          "note": ""
        }
      ]
    },
    {
      "id": "KH-M04",
      "hist": {
        "sku": "CM-2",
        "qty": 10,
        "n": 2,
        "cycle": 14,
        "unpaid": 2,
        "partial": true
      },
      "name": "Đại lý Mẫu Hạ Long Một",
      "group": "agent",
      "phone": "0900 000 004",
      "area": "Khu D (giả)",
      "owner": "Chủ",
      "manualCycle": 14,
      "surchargeRate": 3,
      "payDays": null,
      "deliveryPlace": "Kho đại lý (giả)",
      "promised": {},
      "promisedPayOn": "2026-12-05",
      "reminders": [
        {
          "date": "2026-12-01",
          "hm": "09:15",
          "kind": "promise",
          "promisedOn": "2026-12-05",
          "note": "Khách hẹn trả đầu tháng (giả)"
        }
      ]
    },
    {
      "id": "KH-M05",
      "hist": {
        "sku": "CM-1",
        "qty": 29,
        "n": 1,
        "cycle": 0,
        "unpaid": 0,
        "pendingDate": "2026-12-20",
        "pending": true,
        "pendingQty": 30
      },
      "name": "Tiệc cưới Mẫu nhà anh Tùng",
      "eventDate": "2026-12-20",
      "source": "referral",
      "referredBy": "KH-M01",
      "group": "event",
      "phone": "0900 000 005",
      "area": "Khu E (giả)",
      "owner": "Chủ",
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "deliveryPlace": "Nhà văn hóa thôn (giả)",
      "promised": {},
      "deposits": [
        {
          "date": "2026-12-02",
          "amount": 3000000,
          "method": "transfer"
        }
      ]
    },
    {
      "id": "KH-M06",
      "hist": {
        "sku": "CC-1",
        "qty": 4,
        "n": 1,
        "cycle": 0,
        "unpaid": 0
      },
      "name": "Nhà hàng Mẫu Gió Đông",
      "group": "restaurant",
      "phone": "0900 000 006",
      "area": "Khu A (giả)",
      "owner": "Sales A",
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "deliveryPlace": "N/A",
      "promised": {}
    },
    {
      "id": "KH-M07",
      "hist": {
        "sku": "CM-5",
        "qty": 3,
        "n": 8,
        "cycle": 4,
        "unpaid": 1
      },
      "name": "Quầy Mẫu Bà Hạnh (chợ)",
      "group": "market",
      "phone": "0900 000 007",
      "area": "Chợ B (giả)",
      "owner": "Sales B",
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "deliveryPlace": "Quầy số 3 (giả)",
      "promised": {}
    },
    {
      "id": "KH-M08",
      "hist": null,
      "name": "Cửa hàng Mẫu Đặc Sản Vịnh",
      "group": "shop",
      "phone": "0900 000 008",
      "area": "Khu F (giả)",
      "owner": "Chủ",
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "deliveryPlace": null,
      "promised": {}
    },
    {
      "id": "KH-M09",
      "hist": {
        "sku": "CM-1",
        "qty": 1,
        "n": 1,
        "cycle": 0,
        "unpaid": 0
      },
      "name": "Chị Mẫu Thu (khách lẻ online)",
      "group": "retail",
      "phone": "0900 000 009",
      "area": "Ship nội thành (giả)",
      "owner": "Chủ",
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "deliveryPlace": "Ship tận nhà (giả)",
      "promised": {}
    }
  ],
  "settings": {
    "milestone": 1000000000,
    "warnPct": 80,
    "todayLimit": 10,
    "hideDays": 2,
    "careDays": [1, 7, 30],
    "eventCare": { "before": 3, "after": 1, "referral": 7, "season": "12-01" }
  },
  "_scriptsNote": "KỊCH BẢN MẪU do AI soạn nháp, chủ sửa và duyệt. Không chứa tên hay số điện thoại khách thật.",
  "scripts": [
    { "id": "d1", "group": "debt", "promise": true, "say": "Hẹn ngày trả", "reply": "Dạ vâng, em ghi lại ngày anh/chị hẹn. Đến hôm đó em nhắn số tiền và số tài khoản để anh/chị chuyển cho tiện ạ." },
    { "id": "d2", "group": "debt", "say": "Chưa có tiền, hàng chưa bán hết", "reply": "Dạ em hiểu ạ. Anh/chị trả trước một phần được không ạ? Phần còn lại mình hẹn một ngày cụ thể để em ghi sổ, đỡ phải gọi nhiều lần." },
    { "id": "d3", "group": "debt", "say": "Nói là đã trả rồi", "reply": "Dạ để em kiểm lại. Anh/chị gửi giúp em ảnh chuyển khoản hoặc ngày trả, em đối chiếu sổ rồi báo lại ngay. Nếu em ghi thiếu, em sửa liền ạ." },
    { "id": "d4", "group": "debt", "say": "Thắc mắc số tiền, hàng giao thiếu", "reply": "Dạ em gửi lại phiếu giao hàng từng đơn để anh/chị xem. Nếu giao thiếu hay nhầm, em ghi điều chỉnh và trừ đúng vào nợ ạ." },
    { "id": "d5", "group": "debt", "say": "Xin trả gộp với đơn sau", "reply": "Dạ được ạ, nhưng mình chốt luôn ngày trả đơn cũ để em ghi lại, tránh dồn nợ nhiều quá ạ." },
    { "id": "d6", "group": "debt", "say": "Không nghe máy, không trả lời", "reply": "Nhắn Zalo ngắn gọn: số tiền, hạn trả, số tài khoản. Hẹn gọi lại sau 1–2 ngày." },
    { "id": "b1", "group": "buy", "say": "Đặt hàng luôn", "reply": "Dạ em lên đơn ngay. Anh/chị lấy như lần trước hay đổi gì không ạ? Giao chỗ cũ, giờ nào tiện ạ?" },
    { "id": "b2", "group": "buy", "say": "Còn hàng, chưa cần", "reply": "Dạ vâng. Khoảng mấy ngày nữa anh/chị cần, em hẹn gọi lại đúng hôm đó để giao kịp ạ." },
    { "id": "b3", "group": "buy", "say": "Chê giá cao", "reply": "Dạ em gửi lại bảng giá hiện tại. Nếu anh/chị lấy đều hoặc lấy nhiều hơn, em báo chủ xem có mức giá tốt hơn cho mình không ạ." },
    { "id": "b4", "group": "buy", "say": "Đang lấy hàng chỗ khác", "reply": "Dạ không sao ạ. Anh/chị cho em biết lý do (giá, chất lượng hay giao hàng) để bên em cải thiện. Khi nào cần, em gửi hàng thử để anh/chị so sánh ạ." },
    { "id": "b5", "group": "buy", "say": "Phàn nàn chất lượng lần trước", "reply": "Dạ em xin lỗi anh/chị. Anh/chị gửi em ảnh hoặc mô tả giúp em, em báo chủ xử lý: đổi hàng hoặc ghi điều chỉnh trừ tiền ạ." },
    { "id": "b6", "group": "buy", "say": "Vắng khách, muốn lấy ít lại", "reply": "Dạ em hiểu. Mình lấy ít hơn nhưng giao đều hơn để hàng luôn tươi, anh/chị thấy được không ạ?" },
    { "id": "c1", "group": "care", "say": "Hàng tới ổn, hài lòng", "reply": "Dạ cảm ơn anh/chị. Em lưu lại nhu cầu, lần sau anh/chị chỉ cần nhắn em số kg là em giao ạ." },
    { "id": "c2", "group": "care", "say": "Muốn thử thêm loại khác", "reply": "Dạ em gửi anh/chị danh sách sản phẩm và giá. Anh/chị có muốn em gửi kèm ít hàng mẫu ở đơn sau không ạ?" },
    { "id": "c3", "group": "care", "say": "Chưa dùng hết, chưa đánh giá", "reply": "Dạ vâng ạ, vài hôm nữa em hỏi lại anh/chị dùng thấy thế nào ạ." },
    { "id": "c4", "group": "care", "say": "Hỏi giá, chưa quyết", "reply": "Dạ em gửi bảng giá theo nhóm khách và điều kiện thanh toán. Anh/chị cần khoảng bao nhiêu kg mỗi lần để em báo giá sát nhất ạ?" },
    { "id": "c5", "group": "care", "say": "Chưa có nhu cầu", "reply": "Dạ cảm ơn anh/chị. Em xin phép lưu số, khi nào cần anh/chị nhắn em ạ. Hẹn gọi lại sau 1–2 tháng." },
    { "id": "c6", "group": "care", "say": "Hẹn gặp, hẹn lấy hàng thử", "reply": "Dạ em ghi lịch, hôm đó em mang hàng mẫu tới. Anh/chị cho em xin giờ và địa điểm tiện nhất ạ." }
  ],
  "pendingPayments": [
    {
      "customerId": "KH-M07",
      "date": "2026-12-04",
      "amount": 200000,
      "method": "cash",
      "by": "Bán hàng A (giả)"
    }
  ],
  "checkItems": [
    {
      "customerId": "KH-M08",
      "amount": 1500000,
      "arisen": "2026-11-15",
      "note": "Nợ đầu kỳ chưa có bằng chứng (giả)"
    }
  ]
};
