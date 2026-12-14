// Bộ thử logic "Lịch sử thao tác" (Bước 3c phần C, 14/12/2026): ô nào đổi trong một dòng nhật ký, và khoảng giờ gửi lên máy chủ.
// Chỉ dữ liệu giả. Chạy: node scripts/kiem_lich_su.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../app/js/logic.js");
const L = globalThis.HH86Logic;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const keys = a => a.map(x => x.key).join(",");

// Sửa: chỉ các ô đổi, bỏ ô hệ thống (id, created_at, created_by, updated_at, updated_by).
let ch = L.auditChanges({ action: "update", old_data: { id: "o1", status: "confirmed", note: null, goods_total: 1000000, updated_at: "a", created_by: "u" },
  new_data: { id: "o1", status: "delivered", note: "Ghi chú giả", goods_total: 1000000, updated_at: "b", created_by: "u" } });
ok("sửa: chỉ trạng thái và ghi chú", keys(ch) === "status,note", ch);
ok("sửa: giữ giá trị trước và sau", ch[0].old === "confirmed" && ch[0].new === "delivered" && ch[1].old === null && ch[1].new === "Ghi chú giả");
// Ô mới có trong bản sau nhưng không có trong bản trước: trước là trống.
ch = L.auditChanges({ action: "update", old_data: { a: 1 }, new_data: { a: 1, b: 2 } });
ok("sửa: ô mới thêm, trước là trống", keys(ch) === "b" && ch[0].old === null && ch[0].new === 2);
// So sánh theo nội dung với giá trị jsonb (mảng, đối tượng), 0 khác trống, false khác trống.
ch = L.auditChanges({ action: "update", old_data: { x: { a: 1 }, y: 0, z: false, w: [1] }, new_data: { x: { a: 1 }, y: null, z: null, w: [1] } });
ok("sửa: đối tượng giống nhau không tính; 0 và false đổi thành trống có tính", keys(ch) === "y,z", ch);
ok("sửa: không đổi gì → rỗng", L.auditChanges({ action: "update", old_data: { a: 1 }, new_data: { a: 1 } }).length === 0);
// Thêm: các ô có giá trị, bỏ ô trống và ô hệ thống.
ch = L.auditChanges({ action: "insert", old_data: null, new_data: { id: 5, amount: 500000, note: "", method: null, is_deposit: false, created_at: "t" } });
ok("thêm: số tiền và tiền cọc (false vẫn hiện), bỏ ô trống", keys(ch) === "amount,is_deposit", ch);
ok("thêm: trước luôn trống", ch.every(x => x.old === null));
ok("thêm: thiếu cả hai bản không lỗi", L.auditChanges({ action: "insert" }).length === 0);

// Khoảng giờ: từ 0 giờ ngày đầu đến 0 giờ sau ngày cuối, giờ Việt Nam; qua tháng, qua năm.
let r = L.auditRange("2026-12-08", "2026-12-14");
ok("khoảng 7 ngày", r.p_from === "2026-12-08T00:00:00+07:00" && r.p_to === "2026-12-15T00:00:00+07:00", r);
r = L.auditRange("2026-12-31", "2026-12-31");
ok("một ngày cuối năm", r.p_from === "2026-12-31T00:00:00+07:00" && r.p_to === "2027-01-01T00:00:00+07:00", r);
r = L.auditRange("2026-02-28", "2026-02-28");
ok("cuối tháng 2", r.p_to === "2026-03-01T00:00:00+07:00", r);
// Một thao tác lúc 23:59 giờ Việt Nam ngày cuối nằm trong khoảng; 00:00 ngày sau thì không.
r = L.auditRange("2026-12-14", "2026-12-14");
const inR = ts => new Date(ts) >= new Date(r.p_from) && new Date(ts) < new Date(r.p_to);
ok("23:59 giờ VN ngày cuối nằm trong", inR("2026-12-14T16:59:00Z"));
ok("00:00 giờ VN ngày sau nằm ngoài", !inR("2026-12-14T17:00:00Z"));
ok("00:00 giờ VN ngày đầu nằm trong, 23:59 hôm trước nằm ngoài", inR("2026-12-13T17:00:00Z") && !inR("2026-12-13T16:59:00Z"));

console.log(`Lịch sử thao tác: ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
