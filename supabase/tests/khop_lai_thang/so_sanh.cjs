// So lãi tháng của app (logic.js, monthlyProfit) với máy chủ (private.month_figures) trên cùng dữ liệu giả.
require("../../../app/js/logic.js");
const L = globalThis.HH86Logic;
const raw = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const D = L.buildModel(raw, today);
D.shippings = raw.shippings;
let pass = 0, fail = 0;
for (const { m, f } of raw.months) {
  const [y, mm] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
  const a = L.monthlyProfit(D, m + "-01", last)[0];
  const pairs = [["doanh thu", a.revenue, f.revenue], ["giá vốn", a.cost, f.cost], ["chi phí đơn", a.expenses, f.order_expenses],
    ["hàng hoàn hỏng", a.discard, f.returned_discard], ["phí ship thu", a.fee, f.ship_fee_income], ["lãi sau chi phí đơn", a.profit, f.profit_after],
    ["thiếu giá vốn", a.missing, f.missing_cost_lines], ["số đơn", a.orders, f.orders_count]];
  for (const [name, x, z] of pairs) {
    if ((x === null && z === null) || Number(x) === Number(z)) pass++;
    else { fail++; console.log(`KHÔNG ĐẠT: tháng ${m}, ${name}: app ${x}, máy chủ ${z}`); }
  }
}
console.log(`Lãi tháng app khớp máy chủ: ${pass} đạt, ${fail} không đạt`);
process.exit(fail ? 1 : 0);
