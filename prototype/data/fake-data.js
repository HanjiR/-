// Tự động dùng cho bản mẫu. DỮ LIỆU GIẢ.
window.HH86_DATA = {
  "_note": "DỮ LIỆU GIẢ cho bản mẫu. Tên, số điện thoại, giá và số tiền đều là hư cấu.",
  "today": "2026-12-04",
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
      "name": "Nhà hàng Mẫu Hoa Sen",
      "group": "restaurant",
      "phone": "0900 000 001",
      "area": "Khu A (giả)",
      "owner": "Chủ",
      "debt": 1045000,
      "debtDue": "2026-12-01",
      "lastBuy": "2026-11-27",
      "orderCount": 6,
      "medianCycle": 7,
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "usual": "Chả mực loại 1 · 3 kg/lần",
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
      "name": "Quầy Mẫu Cô Lan (chợ)",
      "group": "market",
      "phone": "0900 000 002",
      "area": "Chợ B (giả)",
      "owner": "Sales A",
      "debt": 0,
      "debtDue": null,
      "lastBuy": "2026-12-02",
      "orderCount": 12,
      "medianCycle": 3,
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "usual": "Chả mực chợ · 5 kg/lần",
      "deliveryPlace": "Quầy số 12 (giả)",
      "promised": {}
    },
    {
      "id": "KH-M03",
      "name": "Cửa hàng Mẫu Biển Xanh",
      "group": "shop",
      "phone": "0900 000 003",
      "area": "Khu C (giả)",
      "owner": "Sales B",
      "debt": 2090000,
      "debtDue": "2026-12-08",
      "lastBuy": "2026-11-20",
      "orderCount": 4,
      "medianCycle": 10,
      "manualCycle": null,
      "surchargeRate": 0,
      "payDays": 10,
      "usual": "Ruốc tôm loại 1 · 2 kg/lần",
      "deliveryPlace": "Giao tận cửa hàng (giả)",
      "promised": {
        "RT-1": {
          "price": 395000,
          "date": "2026-10-28"
        }
      }
    },
    {
      "id": "KH-M04",
      "name": "Đại lý Mẫu Hạ Long Một",
      "group": "agent",
      "phone": "0900 000 004",
      "area": "Khu D (giả)",
      "owner": "Chủ",
      "debt": 5225000,
      "debtDue": "2026-11-25",
      "lastBuy": "2026-10-30",
      "orderCount": 2,
      "medianCycle": null,
      "manualCycle": 14,
      "surchargeRate": 3,
      "payDays": null,
      "usual": "Chả mực loại 2 · 10 kg/lần",
      "deliveryPlace": "Kho đại lý (giả)",
      "promised": {}
    },
    {
      "id": "KH-M05",
      "name": "Tiệc cưới Mẫu nhà anh Tùng",
      "group": "event",
      "phone": "0900 000 005",
      "area": "Khu E (giả)",
      "owner": "Chủ",
      "debt": 0,
      "debtDue": null,
      "lastBuy": "2026-09-15",
      "orderCount": 1,
      "medianCycle": null,
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "usual": "Chả mực loại 1 · 29 kg (cỗ 500 khách)",
      "deliveryPlace": "Nhà văn hóa thôn (giả)",
      "promised": {}
    },
    {
      "id": "KH-M06",
      "name": "Nhà hàng Mẫu Gió Đông",
      "group": "restaurant",
      "phone": "0900 000 006",
      "area": "Khu A (giả)",
      "owner": "Sales A",
      "debt": 0,
      "debtDue": null,
      "lastBuy": "2026-11-29",
      "orderCount": 1,
      "medianCycle": null,
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "usual": "Chả cá loại 1 · 4 kg/lần",
      "deliveryPlace": "N/A",
      "promised": {}
    },
    {
      "id": "KH-M07",
      "name": "Quầy Mẫu Bà Hạnh (chợ)",
      "group": "market",
      "phone": "0900 000 007",
      "area": "Chợ B (giả)",
      "owner": "Sales B",
      "debt": 627000,
      "debtDue": "2026-12-05",
      "lastBuy": "2026-11-12",
      "orderCount": 8,
      "medianCycle": 4,
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "usual": "Chả mực loại 5 · 3 kg/lần",
      "deliveryPlace": "Quầy số 3 (giả)",
      "promised": {}
    },
    {
      "id": "KH-M08",
      "name": "Cửa hàng Mẫu Đặc Sản Vịnh",
      "group": "shop",
      "phone": "0900 000 008",
      "area": "Khu F (giả)",
      "owner": "Chủ",
      "debt": 0,
      "debtDue": null,
      "lastBuy": null,
      "orderCount": 0,
      "medianCycle": null,
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "usual": null,
      "deliveryPlace": null,
      "promised": {}
    },
    {
      "id": "KH-M09",
      "name": "Chị Mẫu Thu (khách lẻ online)",
      "group": "retail",
      "phone": "0900 000 009",
      "area": "Ship nội thành (giả)",
      "owner": "Chủ",
      "debt": 0,
      "debtDue": null,
      "lastBuy": "2026-11-18",
      "orderCount": 1,
      "medianCycle": null,
      "manualCycle": null,
      "surchargeRate": null,
      "payDays": null,
      "usual": "Chả mực loại 1 · 1 kg/lần",
      "deliveryPlace": "Ship tận nhà (giả)",
      "promised": {}
    }
  ]
};
