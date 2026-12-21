// Bản ghi trùng giờ (Codex soát b9c7341): kiểm số máy chủ lưu và phiếu app (logic.js) trên cùng dữ liệu giả.
require("../../../app/js/logic.js");
const L = globalThis.HH86Logic, fs = require("fs");
const raw = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const log = fs.readFileSync(process.argv[3], "utf8");
const sec = name => { const i = log.indexOf("@@" + name + "\n"); if (i < 0) return "(không có)"; const j = log.indexOf("@@", i + 3); return log.slice(i, j < 0 ? undefined : j); };
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const D = L.buildModel(raw, today);
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const ID = k => "20000000-0000-0000-0000-0000000000" + k;
const order = k => { for (const c of D.customers) { const o = c.orders.find(x => x.id === ID(k)); if (o) return o; } return null; };
const due = k => { const b = raw.balances.find(x => x.order_id === ID(k) && x.source_kind === "order" && !x.voided_at); return b ? Number(b.goods_due) + Number(b.surcharge_due) : null; };
const adjG = id => { const a = raw.adjustments.find(x => x.id === "50000000-0000-0000-0000-0000000000" + id); return a ? Number(a.goods_change) : null; };
const slip = k => { try { return L.effectiveLines(order(k)); } catch (e) { return { err: e.message, rows: [] }; } };
const live = e => e.rows.filter(r => r.qty !== 0 || r.amount !== 0).map(r => r.qty + "×" + r.price + "=" + r.amount).join(", ");
// Mọi đơn của kịch bản: app = máy chủ, tổng dòng − chiết khấu = tiền hàng, không dòng âm.
["f1", "f2", "f3", "f4", "f6", "f7", "f8", "f9"].forEach(k => {
  const e = slip(k), sum = e.rows.reduce((x, r) => x + r.amount, 0);
  ok(`${k}: app tính ${e.total} = máy chủ ${due(k)}`, e.total === due(k), e.err);
  ok(`${k}: tổng dòng ${sum} − chiết khấu ${e.discount} = tiền hàng ${e.goods}`, sum - e.discount === e.goods);
  ok(`${k}: không dòng âm`, !e.rows.some(r => r.qty < 0 || r.amount < 0), live(e));
});
const n = s => (s.match(/ERROR:.*/g) || []);
ok("VD1 chạy được", n(sec("VD1")).length === 0, n(sec("VD1")));
ok("VD1 lần trả 0,5 kg sau đổi giá giảm 40.000", adjG("f3") === -40000, adjG("f3"));
ok("VD1 nợ đơn còn 40.000", due("f1") === 40000, due("f1"));
ok("VD1 phiếu: 0,5 kg × 100.000 = 40.000, không chiết khấu", live(slip("f1")) === "0.5×100000=40000" && slip("f1").discount === 0, live(slip("f1")));
ok("VD2 chạy được", n(sec("VD2")).length === 0, n(sec("VD2")));
ok("VD2 nợ đơn còn 50.000", due("f2") === 50000, due("f2"));
ok("VD2 phiếu: 0,5 kg × 99.999 = 50.000, chiết khấu 0", live(slip("f2")) === "0.5×99999=50000" && slip("f2").discount === 0, [live(slip("f2")), slip("f2").discount]);
ok("VD3 Sửa ghi sai nhiều bản ghi một lệnh chạy được", n(sec("VD3")).length === 0, n(sec("VD3")));
ok("VD3 còn một mức 3 kg × 250.000", live(slip("f3")) === "3×250000=750000" && due("f3") === 750000, [live(slip("f3")), due("f3")]);
ok("VD4 duyệt cả nhóm chạy được", n(sec("VD4")).length === 0, n(sec("VD4")));
ok("VD4 nợ đơn 90.000", due("f4") === 90000, due("f4"));
const st = id => { const a = raw.adjustments.find(x => x.id === "50000000-0000-0000-0000-0000000000" + id); return a ? a.status : null; };
ok("VD4c duyệt hai lần gửi khác loại trong một lệnh: từ chối rõ", /HH86_ADJUST_GROUP_MIXED/.test(sec("VD4c")), n(sec("VD4c")));
ok("VD4d như trên, liệt kê ngược thứ tự: từ chối rõ", /HH86_ADJUST_GROUP_MIXED/.test(sec("VD4d")), n(sec("VD4d")));
ok("VD4e duyệt đổi giá trước, trả sau (hai lệnh): chạy được, nợ 95.000", n(sec("VD4e")).length === 0 && st("c1") === "approved" && st("c2") === "approved" && due("f6") === 95000,
  [n(sec("VD4e")), due("f6")]);
const apAt = id => { const a = raw.adjustments.find(x => x.id === "50000000-0000-0000-0000-0000000000" + id); return a ? L.tsKey(a.approved_at) : ""; };   // giữ micro giây
ok("VD6 đồng hồ lùi: giờ duyệt vẫn tăng dần theo thứ tự ghi", apAt("d1") < apAt("d2") && apAt("d2") < apAt("d3"), [apAt("d1"), apAt("d2"), apAt("d3")]);
ok("VD6 đồng hồ lùi: trả 0,5 kg sau đổi giá giảm 40.000, nợ 40.000", adjG("d3") === -40000 && due("f7") === 40000, [adjG("d3"), due("f7")]);
ok("VD5 trùng giờ làm đổi số tiền: máy chủ từ chối rõ", /HH86_SAME_TIME_ORDER/.test(sec("VD5")), n(sec("VD5")));
ok("VD5 không ghi gì", !raw.adjustments.some(a => a.id === "50000000-0000-0000-0000-0000000000fa" || a.id === "50000000-0000-0000-0000-0000000000fb"));
ok("VD7a cùng một nhóm có bớt và thêm cùng dòng, cùng đơn giá: duyệt một lệnh bị từ chối rõ", /HH86_ADJUST_GROUP_ORDER/.test(sec("VD7a")), n(sec("VD7a")));
ok("VD7a không duyệt gì: còn 160.000, hai yêu cầu vẫn chờ", due("f8") === 160000 && st("e1") === "pending" && st("e2") === "pending", [due("f8"), st("e1"), st("e2")]);
ok("VD7b Sửa ghi sai đổi giá (bớt giá cũ, thêm giá mới) duyệt cả nhóm: được, nợ 180.000", n(sec("VD7b")).length === 0 && due("f9") === 180000
  && st("e3") === "approved" && st("e4") === "approved", [n(sec("VD7b")), due("f9")]);
console.log(`Bản ghi trùng giờ: ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
