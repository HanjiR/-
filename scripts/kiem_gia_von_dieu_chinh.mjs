// Khối "Giá vốn đã điều chỉnh" tính trên số đã giao sau điều chỉnh, không phải số lúc đặt (28/12/2026). Chỉ dữ liệu giả.
// Số kỳ vọng tính tay: mặc định 80.000, đã dùng 70.000, chênh 10.000 mỗi kg. Chạy: node scripts/kiem_gia_von_dieu_chinh.mjs
import { createRequire } from "module";
createRequire(import.meta.url)("../app/js/logic.js");
const L = globalThis.HH86Logic;
let dat = 0, hong = 0; const ok = (t, c, x) => { if (c) dat++; else { hong++; console.log("KHÔNG ĐẠT:", t, x === undefined ? "" : JSON.stringify(x)); } };
const dc = (kind, sku, qty, status = "approved") => ({ id: kind + sku + qty, lineId: "l1", kind, sku, qty, price: 100000, goods: qty * 100000, surcharge: 0, status, at: "2026-11-12T02:00:00Z", cost: 50000 });
const xem = adjustments => { const o = { id: "o1", no: 1, status: "delivered", deliveryOn: "2026-11-10", orderedOn: "2026-11-09", goods: 1000000, lines: [{ id: "l1", sku: "SP01", unit: "kg", qty: 10, price: 100000, amount: 1000000,
    cost: { cost: 70000, source: "manual", at: "2026-11-09T02:00:00Z", note: "" } }], adjustments, expenses: [] },
  D = { today: "2026-11-30", productCostRows: [{ id: 1, sku: "SP01", cost: 80000, effective_from: "2026-01-01" }], customers: [{ id: "c1", orders: [o] }] };
  const r = L.costAdjustments(D, "2026-11-01", "2026-11-30"); return [r.groups[0] && r.groups[0].qty, r.total]; };
const thu = (ten, a, qty, tong) => { const x = xem(a); ok(ten, x[0] === qty && x[1] === tong, x); };
thu("Không điều chỉnh: 10 kg, chênh 100.000", [], 10, 100000);
thu("Giao thiếu 2 kg: 8 kg, 80.000", [dc("short", "SP01", -2)], 8, 80000);
thu("Khách trả 3 kg: 7 kg, 70.000", [dc("return", "SP01", -3)], 7, 70000);
thu("Sửa ghi sai thêm 1,5 kg: 11,5 kg, 115.000", [dc("entry_fix", "SP01", 1.5)], 11.5, 115000);
thu("Giao nhầm 4 kg sang hàng khác: 6 kg, 60.000 (hàng khác có giá vốn riêng)", [dc("wrong_item", "SP01", -4), dc("wrong_item", "SP02", 4)], 6, 60000);
thu("Điều chỉnh chờ duyệt, bị từ chối: chưa tính", [dc("return", "SP01", -3, "pending"), dc("return", "SP01", -1, "rejected")], 10, 100000);
thu("Sửa giá không đổi số lượng: như cũ", [dc("price", "SP01", 0)], 10, 100000);
thu("Trả hết: 0 kg, chênh 0", [dc("return", "SP01", -10)], 0, 0);
console.log(`Bộ thử Giá vốn đã điều chỉnh: ${dat}/${dat + hong} đạt`); process.exit(hong ? 1 : 0);
