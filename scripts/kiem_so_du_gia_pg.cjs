// Đối chiếu quy tắc ghi tiền của máy chủ giả (scripts/so_du_gia.cjs) với máy chủ thật trên PostgreSQL TẠM
// (Codex soát 6731abf..c065b3c lỗi 5, 21/12/2026).
// S1 trạng thái khoản thu / cọc: bán hàng luôn chờ xác nhận; S2 trạng thái trừ cọc; S3 trạng thái hoàn tiền (chủ, kế toán, ngưỡng, từ cọc);
// S4 thứ tự trừ khoản thu: đúng đơn trước, rồi ngày phát sinh, rồi giờ tạo khoản nợ, rồi mã; S5 trùng mã lần ghi: không so số dư lúc mở ô.
// Chạy qua scripts/kiem_may_chu_gia_pg.sh (đặt PG_PSQL). SDG=<đường dẫn> để thử một bản quy tắc khác (ví dụ bản cũ, phải KHÔNG ĐẠT).
// Chỉ dữ liệu giả.
"use strict";
const path = require("path");
const { execFileSync } = require("child_process");
const R = require(process.env.SDG ? path.resolve(process.env.SDG) : "./so_du_gia.cjs");
const PSQL = process.env.PG_PSQL ? JSON.parse(process.env.PG_PSQL) : null;
if (!PSQL) { console.log("BỎ QUA: không có PG_PSQL (chạy qua scripts/kiem_may_chu_gia_pg.sh)."); process.exit(0); }
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };
const U = { owner: "00000000-0000-0000-0000-00000000000a", accountant: "00000000-0000-0000-0000-00000000000b", sales: "00000000-0000-0000-0000-00000000000c" };
// Chạy câu lệnh với tư cách người dùng (role authenticated, RLS bật) hoặc quản trị (role = null).
function sql(q, role) {
  const pre = role ? `select set_config('request.jwt.claim.sub', '${U[role]}', false) \\g /dev/null\nset role authenticated;\n` : `set request.jwt.claim.sub = '${U.owner}';\n`;
  return execFileSync(PSQL[0], PSQL.slice(1).concat(["-X", "-q", "-tA", "-v", "ON_ERROR_STOP=1"]), { input: pre + q, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
function sqlTry(q, role) {
  try { return { out: sql(q, role) }; } catch (e) { const s = String(e.stderr || e.message); const m = s.match(/HH86_[A-Z_]+/); return { err: m ? m[0] : s.split("\n")[0] }; }
}
let seq = 0;
const uid = p => `${p}${String(++seq).padStart(7, "0")}-0000-4000-8000-000000000000`.slice(0, 36);
const lit = v => v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const LIM = Number(sql("select refund_approval_threshold from public.settings where id = 1"));

// Khách giả: một đơn đã giao (nợ 1.000.000), một đơn chờ giao có cọc 1.000.000, trả dư 2.000.000 (tiền trả trước).
function khach() {
  const c = uid("5"), o1 = uid("6"), o2 = uid("6"), dep = uid("7");
  sql(`select nn.khach('${c}', 0);
    insert into public.orders (id, customer_id, status, delivery_on) values ('${o1}', '${c}', 'draft', current_date), ('${o2}', '${c}', 'draft', current_date + 5);
    insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('${o1}', 'T-1', 10, 100000, 'manual'), ('${o2}', 'T-1', 10, 100000, 'manual');
    update public.orders set status = 'confirmed' where id in ('${o1}', '${o2}');
    update public.orders set status = 'delivered' where id = '${o1}';
    insert into public.payments (id, customer_id, order_id, amount, method, status, is_deposit) values ('${dep}', '${c}', '${o2}', 1000000, 'cash', 'confirmed', true);`, "owner");
  return { c, o1, o2, dep };
}
const statusOfRow = (tbl, id) => sql(`select status from public.${tbl} where id = '${id}'`);

// S1
{
  const k = khach();
  for (const role of ["owner", "accountant", "sales"]) for (const st of ["confirmed", "pending"]) for (const dep of [false, true]) {
    const id = uid("8");
    const r = sqlTry(`insert into public.payments (id, customer_id, order_id, amount, method, status, is_deposit) values ('${id}', '${k.c}', ${dep ? lit(k.o2) : "null"}, 1000, 'cash', '${st}', ${dep});`, role);
    const real = r.err ? r.err : statusOfRow("payments", id);
    ok(`S1 ${dep ? "cọc" : "khoản thu"} của ${role} gửi ${st}: máy chủ giả trả như SQL (${real})`, R.statusOf("payments", { status: st, is_deposit: dep }, role, LIM) === real, { gia: R.statusOf("payments", { status: st, is_deposit: dep }, role, LIM), that: real });
  }
}
// S2
{
  const k = khach();
  for (const role of ["owner", "accountant", "sales"]) for (const st of ["approved", "pending"]) {
    const id = uid("8");
    const r = sqlTry(`insert into public.deposit_uses (id, payment_id, amount, order_id, status) values ('${id}', '${k.dep}', 1000, '${k.o1}', '${st}');`, role);
    const real = r.err ? r.err : statusOfRow("deposit_uses", id);
    ok(`S2 trừ cọc của ${role} gửi ${st}: máy chủ giả trả như SQL (${real})`, R.statusOf("deposit_uses", { status: st }, role, LIM) === real, { gia: R.statusOf("deposit_uses", { status: st }, role, LIM), that: real });
  }
}
// S3
{
  const k = khach();
  sql(`insert into public.payments (customer_id, amount, method, status) values ('${k.c}', 3000000, 'transfer', 'confirmed');`, "owner");   // trả dư: tiền trả trước 2.000.000
  for (const role of ["owner", "accountant"]) for (const st of ["approved", "pending"]) for (const kind of ["credit", "deposit"]) for (const amount of [1000, LIM + 1000]) {
    const id = uid("8");
    const r = sqlTry(`insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values ('${id}', '${k.c}', '${kind}', ${kind === "deposit" ? lit(k.dep) : "null"}, ${amount}, 'cash', 'Hoàn (giả)', '${st}');`, role);
    const real = r.err ? r.err : statusOfRow("refunds", id);
    const gia = R.statusOf("refunds", { status: st, kind, amount }, role, LIM);
    ok(`S3 hoàn ${kind === "deposit" ? "từ cọc" : "từ tiền trả trước"} ${amount} của ${role} gửi ${st}: máy chủ giả trả như SQL (${real})`, gia === real, { gia, that: real });
  }
}
// S4: hai khoản nợ đầu kỳ cùng ngày phát sinh; chọn cặp có thứ tự giờ tạo NGƯỢC thứ tự mã (để thấy khác nhau).
{
  let done = false;
  for (let tries = 0; tries < 30 && !done; tries++) {
    const c = uid("5");
    sql(`select nn.khach('${c}', 0);
      select public.hh86_ghi_no_dau_ky(gen_random_uuid(), '${c}', 100000, current_date - 3, current_date, 'bank', 'Sao kê (giả)');
      select pg_sleep(0.01);
      select public.hh86_ghi_no_dau_ky(gen_random_uuid(), '${c}', 100000, current_date - 3, current_date, 'bank', 'Sao kê (giả)');`, "owner");
    const rows = JSON.parse(sql(`select json_agg(json_build_object('id', id, 'order_id', order_id, 'arisen_on', arisen_on, 'created_at', to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'))) from public.receivables where customer_id = '${c}'`));
    const byTime = rows.slice().sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (!(byTime[0].id > byTime[1].id)) continue;   // giờ tạo và mã cùng thứ tự: thử khách khác
    done = true;
    sql(`insert into public.payments (customer_id, amount, method, status) values ('${c}', 100000, 'cash', 'confirmed');`, "owner");
    const got = sql(`select pa.receivable_id from public.payment_allocations pa join public.receivables r on r.id = pa.receivable_id where r.customer_id = '${c}'`);
    const pick = rows.slice().sort(R.allocOrder(null))[0].id;
    ok("S4 cùng ngày phát sinh: máy chủ giả trừ vào khoản tạo trước (giờ tạo), như SQL", pick === got, { gia: pick, that: got, rows });
    // Khoản của đúng đơn trước khoản cũ hơn (khoản nợ đầu kỳ thứ hai còn nợ, phát sinh sớm hơn đơn).
    const o = uid("6");
    sql(`insert into public.orders (id, customer_id, status, delivery_on) values ('${o}', '${c}', 'draft', current_date);
      insert into public.order_lines (order_id, sku, qty_ordered, unit_price, price_source) values ('${o}', 'T-1', 1, 100000, 'manual');
      update public.orders set status = 'confirmed' where id = '${o}'; update public.orders set status = 'delivered' where id = '${o}';`, "owner");
    const open2 = JSON.parse(sql(`select json_agg(json_build_object('id', r.id, 'order_id', r.order_id, 'arisen_on', r.arisen_on, 'created_at', to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')))
      from public.receivables r join public.receivable_balances b on b.id = r.id where r.customer_id = '${c}' and b.total_outstanding > 0`));
    sql(`insert into public.payments (customer_id, order_id, amount, method, status) values ('${c}', '${o}', 50000, 'cash', 'confirmed');`, "owner");
    const got2 = sql(`select pa.receivable_id from public.payment_allocations pa join public.payments p on p.id = pa.payment_id where p.order_id = '${o}'`);
    const pick2 = open2.slice().sort(R.allocOrder(o))[0].id;
    ok("S4 khoản thu gắn đơn: máy chủ giả trừ vào khoản của đúng đơn trước, như SQL", pick2 === got2, { gia: pick2, that: got2 });
  }
  ok("S4 tìm được cặp khoản có giờ tạo ngược thứ tự mã", done);
}
// S5: trùng mã lần ghi.
{
  const k = khach();
  const rq = uid("9"), sd = Number(sql(`select private.so_du_khach('${k.c}', true)`));
  const base = { customer_id: k.c, amount: 7000, paid_on: sql("select private.vn_today()"), method: "cash", order_id: null, is_deposit: false, note: "Ghi chú (giả)" };
  const ins = (row, sdv) => sqlTry(`insert into public.payments (customer_id, amount, paid_on, method, order_id, is_deposit, note, status, req_id, so_du_luc_mo) values (${lit(row.customer_id)}, ${row.amount}, ${lit(row.paid_on)}, ${lit(row.method)}, ${lit(row.order_id)}, ${row.is_deposit}, ${lit(row.note)}, 'confirmed', '${rq}', ${sdv});`, "owner");
  ok("S5 chuẩn bị: ghi khoản thu có mã lần ghi", !ins(base, sd).err);
  const cases = [
    ["gửi lại y nguyên, số dư lúc mở ô khác", base, sd + 12345],
    ["gửi lại, ghi chú thêm khoảng trắng hai đầu", Object.assign({}, base, { note: "  Ghi chú (giả)  " }), sd],
    ["gửi lại, số tiền khác", Object.assign({}, base, { amount: 7001 }), sd],
    ["gửi lại, cách trả khác", Object.assign({}, base, { method: "transfer" }), sd],
  ];
  const old = Object.assign({}, base, { so_du_luc_mo: sd });
  for (const [name, row, sdv] of cases) {
    const real = ins(row, sdv).err;
    const gia = R.sameReq("payments", old, Object.assign({}, row, { so_du_luc_mo: sdv })) ? "HH86_REQ_ID_DONE" : "HH86_REQ_ID_CONFLICT";
    ok(`S5 ${name}: máy chủ giả trả như SQL (${real})`, gia === real, { gia, that: real });
  }
  // Hoàn từ cọc: số cọc còn lại lúc mở ô khác khi gửi lại -> vẫn DONE.
  const rq2 = uid("9"), cr = Number(sql(`select private.so_du_khach('${k.c}', false)`)), cc = Number(sql(`select private.coc_con('${k.dep}')`));
  const rf = (coc) => sqlTry(`insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo) values ('${k.c}', 'deposit', '${k.dep}', 3000, 'cash', 'Hoàn (giả)', 'approved', '${rq2}', ${cr}, ${coc});`, "owner");
  ok("S5 chuẩn bị: hoàn từ cọc có mã lần ghi", !rf(cc).err, rf);
  const real = rf(cc + 1).err;
  const rrow = { customer_id: k.c, kind: "deposit", payment_id: k.dep, amount: 3000, method: "cash", reason: "Hoàn (giả)", note: null };
  const gia = R.sameReq("refunds", Object.assign({ coc_con_luc_mo: cc, so_du_luc_mo: cr }, rrow), Object.assign({ coc_con_luc_mo: cc + 1, so_du_luc_mo: cr }, rrow)) ? "HH86_REQ_ID_DONE" : "HH86_REQ_ID_CONFLICT";
  ok(`S5 hoàn từ cọc gửi lại, số cọc còn lại lúc mở ô khác: máy chủ giả trả như SQL (${real})`, gia === real, { gia, that: real });
}
console.log(`Quy tắc ghi tiền của máy chủ giả so với SQL: ${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
