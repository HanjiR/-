// Bộ thử ngẫu nhiên (property test, 15/12/2026). Chỉ chạy trên CSDL TẠM cục bộ dựng từ stub + migrations, dữ liệu giả.
// Mỗi chuỗi: một khách giả mới, 6–20 thao tác ngẫu nhiên bằng các vai chủ, kế toán, bán hàng, gọi máy chủ đúng như app.
// Sau MỖI bước kiểm các quy tắc (nn.kiem ở máy chủ, và so app với máy chủ). Vỡ quy tắc thì rút gọn thành chuỗi tối thiểu.
// Chạy: bash supabase/tests/ngau_nhien/chay.sh [số chuỗi mỗi tiến trình] [số tiến trình] [hạt giống]
"use strict";
const { spawn, fork } = require("child_process");
const crypto = require("crypto"), fs = require("fs"), path = require("path");
require(process.env.HH86_LOGIC || "../../../app/js/logic.js");   // HH86_LOGIC: đường dẫn đủ tới logic.js của nhánh khác
const L = globalThis.HH86Logic;

const ROLE = { owner: "00000000-0000-0000-0000-00000000000a", accountant: "00000000-0000-0000-0000-00000000000b", sales: "00000000-0000-0000-0000-00000000000c" };
const ROLE_VI = { owner: "Chủ", accountant: "Kế toán", sales: "Bán hàng" };

// ---------- psql chạy liền một phiên, gửi lệnh qua stdin ----------
class PG {
  constructor(db) {
    this.p = spawn("sudo", ["-u", "postgres", "psql", "-X", "-q", "-At", "-d", db, "-v", "ON_ERROR_STOP=0", "-P", "pager=off"], { stdio: ["pipe", "pipe", "pipe"] });
    this.out = ""; this.err = ""; this.n = 0; this.wait = null;
    this.p.stdout.setEncoding("utf8"); this.p.stderr.setEncoding("utf8");   // chữ có dấu không bị cắt đôi giữa hai gói
    this.p.stdout.on("data", d => { this.out += d; this.poke(); });
    this.p.stderr.on("data", d => { this.err += d; this.poke(); });
  }
  poke() {
    if (!this.wait) return;
    const m = this.wait.mark;
    const io = this.out.indexOf(m + "\n"), ie = this.err.indexOf(m + "\n");
    if (io < 0 || ie < 0) return;
    const out = this.out.slice(0, io), err = this.err.slice(0, ie);
    this.out = this.out.slice(io + m.length + 1); this.err = this.err.slice(ie + m.length + 1);
    const w = this.wait; this.wait = null; w.res({ out, err });
  }
  run(sql) {
    const mark = "@@M" + (++this.n) + "@@";
    return new Promise(res => { this.wait = { mark, res }; this.p.stdin.write(sql + `\n\\echo ${mark}\n\\warn ${mark}\n`); });
  }
  async json(sql) { const r = await this.run(sql.trim().replace(/;?$/, ";")); if (r.err.includes("ERROR") || !r.out.trim()) throw new Error("Lệnh: " + sql + "\n" + r.err + r.out); return JSON.parse(r.out.trim()); }
  end() { this.p.stdin.end(); }
}

// ---------- ngẫu nhiên có hạt giống ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const money = n => Number(n).toLocaleString("vi-VN");

// ---------- môi trường một lần chạy: thẻ {{x}} → mã uuid riêng của lần chạy ----------
class Env {
  constructor() { this.map = {}; this.rev = {}; }
  id(tok) { if (!this.map[tok]) { this.map[tok] = crypto.randomUUID(); this.rev[this.map[tok]] = tok; } return this.map[tok]; }
  fill(sql) { return sql.replace(/\{\{(\w+)\}\}/g, (_, t) => this.id(t)); }
  tok(uuid) { return this.rev[uuid] || null; }
}
const as = role => `select set_config('request.jwt.claim.sub', '${ROLE[role]}', false); set role authenticated;`;
const wrap = (role, body) => `${as(role)}\n${body}\nreset role;`;

// ---------- sinh thao tác ----------
// Mỗi thao tác: { t: loại, role, desc (lời), sql (có thẻ {{..}}) }. Tên thực thể trong lời: theo thẻ (đơn o1, dòng o1l1, ...).
const SKUS = [["T-1", "kg"], ["T-2", "kg"], ["T-3", "piece"]];
const PRICES = [80000, 99999, 100000, 101000, 120000, 33333, 45000];
const CODES = ["changed_mind", "no_answer", "wrong_address", "defective", "late", "other"];
function shipJson(R) {
  const k = R();
  if (k < 0.34) return { payer_case: "customer_paid" };
  const amt = [15000, 20000, 30001][Math.floor(R() * 3)], m = R() < 0.5 ? "cash" : "transfer";
  return { payer_case: k < 0.67 ? "shop_billed" : "shop_absorbed", amount: amt, method: m };
}
const shipVi = s => !s ? "" : s.payer_case === "customer_paid" ? ", cước: khách tự trả nhà xe" : `, cước: ${s.payer_case === "shop_billed" ? "HH86 trả hộ, khách chịu" : "HH86 chịu"} ${money(s.amount)}`;
const pick = (R, a) => a[Math.floor(R() * a.length)];

// Nợ đầu kỳ: nguồn và ghi chú bằng chứng cố định để gửi lại y nguyên được; ngày phát sinh trước mọi đơn (đơn giao hôm nay).
const odSend = (q, amt, ar, due, expect, what) => ({ t: expect === "od_new" ? "ghi_no_dau_ky" : "gui_lai_no_dau_ky", role: "owner", od: { expect, q },
  desc: `Chủ: ${what} (nợ đầu kỳ ${money(amt)}, phát sinh ${ar}, hạn ${due})`,
  sql: wrap("owner", `select public.hh86_ghi_no_dau_ky('{{${q}}}', '{{C}}', ${amt}, ${ar}::date, ${due}::date, 'bank', 'Sao kê ngày 01 (giả)', null);`) });
function odNew(R, k, queue) {
  const q = `q${k}`, amt = pick(R, [150000, 300000, 77777, 1000000, 45001]), d = 3 + Math.floor(R() * 60), g = pick(R, [0, 7, 30]);
  const ar = `(private.vn_today() - ${d})`, due = `(private.vn_today() - ${d - g})`, op = odSend(q, amt, ar, due, "od_new", `ghi nợ đầu kỳ ${q}`);
  const r = R();
  if (r < 0.2) queue.push(() => odSend(q, amt, ar, due, "od_same", `gửi lại y nguyên mã ${q} (mất phản hồi)`));
  else if (r < 0.3) queue.push(() => odSend(q, amt + 1000, ar, due, "od_conflict", `gửi lại mã ${q} với số tiền khác`));
  return op;
}
// Bỏ khoản: máy chủ phải từ chối khi đã có dòng tiền trừ vào (HH86_OPENING_HAS_PAYMENT); đã bỏ thì gửi lại cùng lý do trả "đã bỏ",
// lý do khác thì HH86_REQUEST_CONFLICT. Đúng / sai được kiểm theo trạng thái ngay trước thao tác (execOp).
function odVoid(q, R, queue, why) {
  why = why || "Ghi nhầm (giả)";
  const r = R();
  if (r < 0.25) queue.push(() => odVoid(q, R, [], why));
  else if (r < 0.35) queue.push(() => odVoid(q, R, [], "Lý do khác (giả)"));
  return { t: "bo_no_dau_ky", role: "owner", od: { expect: "void", q, why }, desc: `Chủ: bỏ khoản nợ đầu kỳ mã ${q} (lý do "${why}")`,
    sql: wrap("owner", `select public.hh86_bo_no_dau_ky((select id from public.receivables where req_id = '{{${q}}}'), '${why}');`) };
}
function gen(R, st, env, seqNo, k, queue) {
  // Kịch bản nhiều bước (Codex b324109): các bước sau nằm trong hàng đợi, lấy ra trước mọi thao tác ngẫu nhiên.
  while (queue && queue.length) { const op = queue.shift()(k); if (op) return op; }
  const T = x => env.tok(x);
  const orders = st.orders.filter(o => T(o.id));
  const deliv = orders.filter(o => o.st === "delivered"), conf = orders.filter(o => o.st === "confirmed");
  const linesOf = oid => st.lines.filter(l => l.o === oid && T(l.id));
  const role3 = () => pick(R, ["owner", "accountant", "sales"]);
  const opts = [];
  const add = (w, f) => opts.push([w, f]);
  add(orders.length < 5 ? 3 : 0.5, () => {   // tạo đơn (chủ, bán hàng; kế toán không tạo đơn)
    const role = pick(R, ["owner", "sales"]), o = `o${k}`, n = R() < 0.4 ? 1 : R() < 0.65 ? 2 : 3, ls = [];   // 16/12: tới 3 dòng
    for (let i = 0; i < n; i++) {
      const [sku, unit] = pick(R, SKUS), q = unit === "piece" ? 1 + Math.floor(R() * 3) : pick(R, [0.5, 1, 1.5, 2, 3]), p = pick(R, PRICES);
      ls.push({ tok: `${o}l${i + 1}`, sku, unit, q, p });
    }
    const gross = ls.reduce((x, l) => x + Math.round(l.q * l.p), 0);
    const dr = R(), disc = dr < 0.5 ? 0 : dr < 0.6 ? gross : dr < 0.8 ? 1000 : Math.floor(R() * gross);
    const sp = pick(R, ["shop", "customer", "unknown"]), cost = sp === "shop" && R() < 0.7 ? pick(R, [30000, 25000]) : null;
    const now = R() < 0.6, paid = now && R() < 0.35;
    const head = `insert into public.orders (id, customer_id, delivery_on, shipping_payer${cost !== null ? ", shipping_cost" : ""}${disc ? ", discount_total" : ""}) values ('{{${o}}}', '{{C}}', ${now ? "private.vn_today()" : "null"}, '${sp}'${cost !== null ? ", " + cost : ""}${disc ? ", " + disc : ""});`;
    const lines = `insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) values ${ls.map(l => `('{{${l.tok}}}', '{{${o}}}', '${l.sku}', '${l.unit}', ${l.q}, ${l.p}, 'manual')`).join(", ")};`;
    const stx = `update public.orders set status = '${now ? "delivered" : "confirmed"}' where id = '{{${o}}}';`;
    const pay = paid ? `insert into public.payments (id, customer_id, order_id, amount, method, status) select '{{p${k}}}', '{{C}}', '{{${o}}}', grand_total, 'cash', 'confirmed' from public.orders where id = '{{${o}}}' and grand_total > 0;` : "";
    return { t: "tao_don", role, sql: wrap(role, [head, lines, stx, pay].join("\n")),
      desc: `${ROLE_VI[role]}: tạo đơn ${o}: ${ls.map(l => `${l.tok} ${l.q} ${l.unit === "kg" ? "kg" : "cái"} ${l.sku} × ${money(l.p)}`).join(", ")}${disc ? `, chiết khấu ${money(disc)}` : ""}, cước ${sp}${cost !== null ? " " + money(cost) : ""}${now ? ", giao ngay" : ", chưa giao"}${paid ? ", trả đủ ngay (tiền mặt)" : ""}` };
  });
  if (conf.length) add(2, () => { const o = pick(R, conf), role = pick(R, ["owner", "sales"]);   // kế toán không giao hàng
    return { t: "giao", role, desc: `${ROLE_VI[role]}: giao đơn ${T(o.id)}`, sql: wrap(role, `update public.orders set status = 'delivered' where id = '{{${T(o.id)}}}';`) }; });
  add(2, () => { const role = role3(), dep = R() < 0.25, amt = pick(R, [50000, 100000, 123457, 200001, 300000, 33333]);
    const oid = dep && deliv.length && R() < 0.5 ? T(pick(R, deliv).id) : !dep && deliv.length && R() < 0.3 ? T(pick(R, deliv).id) : null;
    return { t: "thu_tien", role, alloc: dep ? null : `p${k}`, desc: `${ROLE_VI[role]}: thu ${dep ? "tiền cọc" : "tiền"} ${money(amt)}${oid ? " (gắn đơn " + oid + ")" : ""} p${k}`,
      sql: wrap(role, `insert into public.payments (id, customer_id, amount, method, status, is_deposit, order_id) values ('{{p${k}}}', '{{C}}', ${amt}, '${R() < 0.5 ? "cash" : "transfer"}', 'confirmed', ${dep}, ${oid ? `'{{${oid}}}'` : "null"});`) }; });
  const dl = deliv.flatMap(o => linesOf(o.id));
  if (dl.length) {
    add(2, () => { const l = pick(R, dl), role = role3(), q = l.u === "piece" ? 1 : pick(R, [0.5, 1, Number(l.q)]), code = pick(R, CODES);
      const ship = role === "owner" && R() < 0.5 ? shipJson(R) : null;
      return { t: "tra_hang", role, desc: `${ROLE_VI[role]}: trả hàng r${k} ${q} của dòng ${T(l.id)} (lý do ${code})${shipVi(ship)}`, pv: [{ id: `r${k}`, line: T(l.id), kind: "return", qty: -q }],
        sql: wrap(role, `select public.hh86_ghi_tra_hang('{{r${k}}}', '{{${T(l.id)}}}', ${q}, 'Lý do giả', '${code}', '${role === "sales" ? "pending" : "approved"}', ${ship ? `'${JSON.stringify(ship)}'::jsonb` : "null"});`) }; });
    add(1, () => { const l = pick(R, dl), role = role3(), q = l.u === "piece" ? 1 : pick(R, [0.5, 1]);
      return { t: "giao_thieu", role, desc: `${ROLE_VI[role]}: giao thiếu ${q} ở dòng ${T(l.id)}`, pv: [{ id: `a${k}x0`, line: T(l.id), kind: "short", qty: -q }],
        sql: wrap(role, `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason${role !== "sales" ? ", status" : ""}) values ('{{a${k}x0}}', '{{${T(l.id)}}}', 'short', ${-q}, 'Thiếu (giả)'${role !== "sales" ? ", 'approved'" : ""});`) }; });
    add(1, () => { const l = pick(R, dl), role = role3(), q = l.u === "piece" ? 1 : pick(R, [0.5, 1]);
      // Như app (15/12/2026): sang sản phẩm khác (ưu tiên cùng đơn vị); 1/10 lần thử cùng sản phẩm để kiểm máy chủ chặn.
      const other = SKUS.filter(s => s[0] !== l.sku && s[1] === l.u), any = SKUS.filter(s => s[0] !== l.sku);
      const [sku] = R() < 0.1 ? [l.sku] : pick(R, other.length ? other : any), p = pick(R, PRICES);
      const st2 = role !== "sales" ? ", 'approved'" : ", 'pending'";
      return { t: "giao_nham", role, desc: `${ROLE_VI[role]}: giao nhầm ${q} ở dòng ${T(l.id)} sang ${sku} × ${money(p)}`,
        pv: [{ id: `a${k}x0`, line: T(l.id), kind: "wrong_item", qty: -q }, { id: `a${k}x1`, line: T(l.id), kind: "wrong_item", sku, price: p, qty: q }],
        sql: wrap(role, `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('{{a${k}x0}}', '{{${T(l.id)}}}', 'wrong_item', null, null, ${-q}, 'Giao nhầm (giả)'${st2}), ('{{a${k}x1}}', '{{${T(l.id)}}}', 'wrong_item', '${sku}', ${p}, ${q}, 'Giao nhầm (giả)'${st2});`) }; });
    // 15/12/2026: đổi giá và Sửa ghi sai (như app), để kiểm trả hàng sau khi đổi giá.
    // 16/12/2026: đổi giá nhiều lần liên tiếp, kể cả giảm vượt giá trị dòng (máy chủ phải chặn).
    add(2, () => { const l = pick(R, dl), role = role3(), g = Math.round(Number(l.q) * l.p);
      const a = pick(R, [-10000, -50000, -Math.round(g / 2), -Math.round(g / 3), 20000, -g, -(g + 1), -(g + 50000)]), st = role !== "sales" ? ", 'approved'" : ", 'pending'";
      return { t: "doi_gia", role, pc: T(l.id), desc: `${ROLE_VI[role]}: đổi giá dòng ${T(l.id)} ${a > 0 ? "+" : ""}${money(a)}`,
        sql: wrap(role, `insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('{{${T(l.id)}}}', 'price_change', ${a}, 'Đổi giá (giả)'${st});`) }; });
    // Sửa ghi sai liên tiếp: phần bớt ghi như app (đúng đơn giá đang ghi) hoặc để máy chủ tự chọn (không ghi đơn giá).
    add(2, () => { const l = pick(R, dl), role = role3(), st = role !== "sales" ? ", 'approved'" : ", 'pending'";
      const pv = [];
      const row = (sku, p, q) => { const id = `a${k}x${pv.length}`; pv.push({ id, line: T(l.id), kind: "entry_fix", sku: sku || undefined, price: p === null ? undefined : p, qty: q });
        return `('{{${id}}}', '{{${T(l.id)}}}', 'entry_fix', ${sku ? `'${sku}'` : "null"}, ${p === null ? "null" : p}, ${q}, 'Sửa ghi sai (giả)'${st})`; };
      const free = R() < 0.5;
      let rows, desc;
      const r = R();
      if (r < 0.3) { const d = l.u === "piece" ? 1 : pick(R, [0.5, 1]); rows = [free ? row(null, null, -d) : row(l.sku, l.p, -d)]; desc = `bớt ${d}`; }
      else if (r < 0.6) { const d = l.u === "piece" ? 1 : pick(R, [0.5, 1]), np = pick(R, PRICES); rows = [row(l.sku, np, d)]; desc = `thêm ${d} × ${money(np)}`; }
      else { const np = pick(R, PRICES.filter(x => x !== l.p)), q = l.u === "piece" ? 1 : pick(R, [0.5, 1, Number(l.q)]);
        rows = [free ? row(null, null, -q) : row(l.sku, l.p, -q), row(l.sku, np, q)]; desc = `${q} giá ${money(l.p)} → ${money(np)}`; }
      return { t: "sua_ghi_sai", role, desc: `${ROLE_VI[role]}: Sửa ghi sai dòng ${T(l.id)} (${desc}${free ? ", phần bớt không ghi giá" : ""})`, pv,
        sql: wrap(role, `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ${rows.join(", ")};`) }; });
    // Codex 609e71c (16/12/2026): dòng đã có thêm mức giá khác (Sửa ghi sai thêm cùng sản phẩm khác giá): sửa giá đúng mức đó
    // (như app sửa một dòng hiển thị), hoặc đổi giá cả dòng (máy chủ chặn khi còn nhiều mức giá). Trả hàng một phần, trả hết đi qua "trả hàng".
    const bks = (st.bk || []).filter(b => T(b.l) && dl.some(l => l.id === b.l));
    if (bks.length) add(3, () => { const b = pick(R, bks), l = dl.find(x => x.id === b.l), role = role3(), stt = role !== "sales" ? ", 'approved'" : ", 'pending'";
      if (R() < 0.35) { const a = pick(R, [-10000, -20000, 30000, -Math.round(Number(b.q) * b.p)]);
        return { t: "doi_gia_nhieu_muc", role, pc: T(l.id), desc: `${ROLE_VI[role]}: đổi giá dòng ${T(l.id)} (đang có mức ${money(b.p)}) ${a > 0 ? "+" : ""}${money(a)}`,
          sql: wrap(role, `insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('{{${T(l.id)}}}', 'price_change', ${a}, 'Đổi giá (giả)'${stt});`) }; }
      const q = l.u === "piece" ? 1 : R() < 0.5 ? Number(b.q) : Math.min(0.5, Number(b.q)), np = pick(R, PRICES.filter(x => x !== b.p));
      const pv = [{ id: `a${k}x0`, line: T(l.id), kind: "entry_fix", sku: l.sku, price: b.p, qty: -q }, { id: `a${k}x1`, line: T(l.id), kind: "entry_fix", sku: l.sku, price: np, qty: q }];
      return { t: "sua_muc_gia", role, desc: `${ROLE_VI[role]}: Sửa ghi sai dòng ${T(l.id)}: ${q} × ${money(b.p)} → ${money(np)}`, pv,
        sql: wrap(role, `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ${pv.map(x =>
          `('{{${x.id}}}', '{{${x.line}}}', 'entry_fix', '${x.sku}', ${x.price}, ${x.qty}, 'Sửa ghi sai (giả)'${stt})`).join(", ")};`) }; });
    // R11 (Codex b324109): thử trả cùng tổng số lượng một lần và chia 2–3 lần (chủ, đã duyệt), hoàn tác ngay, so tiền giảm và nợ đơn.
    add(2, () => { const l = pick(R, dl);
      let tot = l.u === "piece" ? pick(R, [2, 3]) : pick(R, [1, 1.5, 2, 3, Number(l.q)]);
      const step = l.u === "piece" ? 1 : 0.5;
      let units = Math.round(tot / step); if (units < 2) { units = 2; tot = 2 * step; }
      const np = Math.min(units, R() < 0.6 ? 2 : 3), cuts = [];
      while (cuts.length < np - 1) { const c = 1 + Math.floor(R() * (units - 1)); if (!cuts.includes(c)) cuts.push(c); }
      cuts.sort((x, y) => x - y);
      const parts = [...cuts, units].map((c, i, a) => (c - (i ? a[i - 1] : 0)) * step);
      return { t: "thu_r11", role: "owner", r11: true, desc: `Chủ: thử trả ${tot} của dòng ${T(l.id)} một lần so với ${parts.join(" + ")} (hoàn tác)`,
        sql: wrap("owner", `select nn.thu_tra('{{${T(l.id)}}}', array[${parts.join(", ")}]::numeric[]);`) }; });
    // (b) Codex b324109 mục 2: bán hàng gửi yêu cầu trả (chờ duyệt), chủ đổi giá cả dòng, rồi duyệt hoặc từ chối yêu cầu trả.
    // Ưu tiên dòng đang có nhiều mức giá; yêu cầu trả hay lấy đúng số của dòng gốc (giữ chỗ hết một mức).
    const multi = dl.filter(l => (st.bk || []).some(x => x.l === l.id));
    add(multi.length ? 3 : 1.5, () => { const l = multi.length && R() < 0.7 ? pick(R, multi) : pick(R, dl), code = pick(R, CODES), rid = `r${k}`;
      const q = l.u === "piece" ? 1 : multi.includes(l) && R() < 0.6 ? Number(l.q) : pick(R, [0.5, 1]);
      const g = Math.round(Number(l.q) * l.p), a = pick(R, [-10000, -Math.round(g / 3), 20000, -Math.round(g / 2)]), yes = R() < 0.6;
      queue.push(k2 => ({ t: "doi_gia", role: "owner", pc: T(l.id), desc: `Chủ: đổi giá dòng ${T(l.id)} ${a > 0 ? "+" : ""}${money(a)} (đang chờ duyệt trả ${rid})`,
        sql: wrap("owner", `insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('{{${T(l.id)}}}', 'price_change', ${a}, 'Đổi giá (giả)', 'approved');`) }));
      queue.push(k2 => ({ t: "duyet_tra_cho", role: "owner", desc: `Chủ: ${yes ? "duyệt" : "từ chối"} yêu cầu trả ${rid}`,
        sql: wrap("owner", `update public.order_adjustments set status = '${yes ? "approved" : "rejected"}' where id = '{{${rid}}}';`) }));
      return { t: "tra_cho_doi_gia", role: "sales", desc: `Bán hàng: gửi yêu cầu trả ${rid} ${q} của dòng ${T(l.id)} (lý do ${code})`,
        sql: wrap("sales", `select public.hh86_ghi_tra_hang('{{${rid}}}', '{{${T(l.id)}}}', ${q}, 'Lý do giả', '${code}', 'pending', null);`) }; });
    // (d) Codex ab63667 mục 1: bán hàng xin thêm hàng ở giá mới (chờ); chủ thêm ở giá khác rồi ở đúng giá đó; chủ trả (tràn); duyệt muộn yêu cầu.
    add(1.5, () => { const l = pick(R, dl), st2 = l.u === "piece" ? 1 : pick(R, [0.5, 1]), [p1, p2] = [pick(R, PRICES), pick(R, PRICES)], id0 = `a${k}x0`;
      const fix = (role, id, p, stt) => wrap(role, `insert into public.order_adjustments (${id ? "id, " : ""}order_line_id, kind, sku, unit_price, qty_change, reason, status) values (${id ? `'{{${id}}}', ` : ""}'{{${T(l.id)}}}', 'entry_fix', '${l.sku}', ${p}, ${st2}, 'Ghi thêm (giả)', '${stt}');`);
      const q2 = l.u === "piece" ? 1 + Math.floor(R() * 2) : pick(R, [1, 1.5, 2, Number(l.q)]), yes = R() < 0.8;
      queue.push(() => ({ t: "sua_ghi_sai", role: "owner", desc: `Chủ: Sửa ghi sai dòng ${T(l.id)} (thêm ${st2} × ${money(p2)})`, sql: fix("owner", null, p2, "approved") }));
      queue.push(() => ({ t: "sua_ghi_sai", role: "owner", desc: `Chủ: Sửa ghi sai dòng ${T(l.id)} (thêm ${st2} × ${money(p1)})`, sql: fix("owner", null, p1, "approved") }));
      let rid = null;
      queue.push(k2 => { rid = `r${k2}`; return { t: "tra_hang", role: "owner", desc: `Chủ: trả hàng r${k2} ${q2} của dòng ${T(l.id)}`, pv: [{ id: `r${k2}`, line: T(l.id), kind: "return", qty: -q2 }],
        sql: wrap("owner", `select public.hh86_ghi_tra_hang('{{r${k2}}}', '{{${T(l.id)}}}', ${q2}, 'Lý do giả', 'other', 'approved', null);`) }; });
      // Codex ab63667 mục 3: hàng hỏng khách chịu của lần trả tràn (theo thứ tự tràn), đôi khi bỏ dòng.
      if (R() < 0.6) { const qg = l.u === "piece" ? 1 : pick(R, [0.5, 1, q2]), vd = R() < 0.35;
        queue.push(k2 => ({ t: "hang_hoan_ve", role: "owner", desc: `Chủ: hàng hoàn về g${k2} ${qg} của dòng ${T(l.id)} (theo lần trả ${rid}), hỏng, khách chịu`,
          sql: wrap("owner", `insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values ('{{g${k2}}}', '{{${T(l.o)}}}', '{{${T(l.id)}}}', '{{${rid}}}', ${qg}, 'discard', 'customer');`), gk: `g${k2}` }));
        if (vd) queue.push(k2 => ({ t: "bo_hang_hoan_ve", role: "owner", desc: `Chủ: bỏ dòng hàng hoàn về g${k2 - 1}`,
          sql: wrap("owner", `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{g${k2 - 1}}}';`) })); }
      queue.push(() => ({ t: "duyet_muon", role: "accountant", desc: `Kế toán: ${yes ? "duyệt" : "từ chối"} muộn yêu cầu thêm ${id0}`,
        sql: wrap("accountant", `update public.order_adjustments set status = '${yes ? "approved" : "rejected"}' where id = '{{${id0}}}';`) }));
      return { t: "xin_them", role: "sales", desc: `Bán hàng: xin Sửa ghi sai dòng ${T(l.id)} (thêm ${st2} × ${money(p1)}, chờ duyệt) ${id0}`, sql: fix("sales", id0, p1, "pending") }; });
    // (f) Codex cb1b061: trả hàng, ghi hai dòng hàng hoàn về hỏng khách chịu theo cùng lần trả, rồi hai giao dịch cùng lúc bỏ cả hai.
    add(1, () => { const l = pick(R, dl), rid = `r${k}`, q = l.u === "piece" ? Math.min(2, Number(l.q)) : Math.min(Number(l.q), pick(R, [1, 2])), h = l.u === "piece" ? 1 : q / 2, gs = [];
      [0, 1].forEach(() => queue.push(k2 => { gs.push(`g${k2}`); return { t: "hang_hoan_ve", role: "owner", desc: `Chủ: hàng hoàn về g${k2} ${h} của dòng ${T(l.id)} (theo lần trả ${rid}), hỏng, khách chịu`,
        sql: wrap("owner", `insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values ('{{g${k2}}}', '{{${T(l.o)}}}', '{{${T(l.id)}}}', '{{${rid}}}', ${h}, 'discard', 'customer');`) }; }));
      // Codex b9c7341 mục 2: 1/3 số lần thay bằng: phiên 1 bỏ dòng đầu, phiên 2 ghi thêm một dòng hàng hỏng của cùng lần trả (thứ tự khóa).
      if (R() < 1 / 3) { queue.push(k3 => ({ t: "ghi_bo_dong_thoi", role: "owner", desc: `Hai phiên chủ cùng lúc: bỏ dòng ${gs[0]}, ghi thêm dòng hàng hỏng g${k3} của lần trả ${rid}`,
        conc: ["owner", `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{${gs[0]}}}' returning id;`,
               "owner", `insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values ('{{g${k3}}}', '{{${T(l.o)}}}', '{{${T(l.id)}}}', '{{${rid}}}', ${h}, 'discard', 'customer') returning id;`],
        rg: [gs[0]], ghiBo: `g${k3}` }));
        return { t: "tra_hang", role: "owner", desc: `Chủ: trả hàng ${rid} ${q} của dòng ${T(l.id)}`, pv: [{ id: rid, line: T(l.id), kind: "return", qty: -q }],
          sql: wrap("owner", `select public.hh86_ghi_tra_hang('{{${rid}}}', '{{${T(l.id)}}}', ${q}, 'Lý do giả', 'other', 'approved', null);`) }; }
      queue.push(() => { const one = g => `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{${g}}}' returning id;`, same = R() < 0.3;
        return { t: "bo_dong_thoi", role: "owner", desc: `Hai phiên chủ cùng lúc bỏ dòng hàng hoàn về ${gs[0]} và ${same ? gs[0] : gs[1]}`,
          conc: ["owner", one(gs[0]), "owner", one(same ? gs[0] : gs[1])], rg: [gs[0], same ? gs[0] : gs[1]] }; });
      return { t: "tra_hang", role: "owner", desc: `Chủ: trả hàng ${rid} ${q} của dòng ${T(l.id)}`, pv: [{ id: rid, line: T(l.id), kind: "return", qty: -q }],
        sql: wrap("owner", `select public.hh86_ghi_tra_hang('{{${rid}}}', '{{${T(l.id)}}}', ${q}, 'Lý do giả', 'other', 'approved', null);`) }; });
    // (g) Codex b9c7341 mục 1: nhiều điều chỉnh trong MỘT giao dịch (cùng now()): trả, đổi giá, trả; hoặc trả, hai dòng hàng hỏng khách chịu,
    // bỏ dòng đầu. Máy chủ phải tính đúng theo thứ tự ghi (app dựng lại khớp, R7/R9) hoặc từ chối rõ (HH86_), không bao giờ ra số khác.
    add(1, () => { const l = pick(R, dl), a = pick(R, [-10000, -20000, 15000]); let q = l.u === "piece" ? 1 : pick(R, [0.5, 1]);
      const ins = (id, body) => `insert into public.order_adjustments (id, order_line_id, kind, ${body.cols}, reason, status) values ('{{${id}}}', '{{${T(l.id)}}}', ${body.vals}, 'Giả', 'approved');`;
      // Codex 19f9b16 mục 2: 1/3 số lần, giờ duyệt của lệnh đầu rơi đúng vào một giây tròn (máy chủ in không có phần lẻ),
      // các lệnh sau có phần lẻ (+1, +2 micro giây): app phải so theo thời gian thật.
      const tron = R() < 1 / 3 ? `select set_config('hh86.tick', (date_trunc('second', greatest(clock_timestamp(), (select max(approved_at) from public.order_adjustments where order_line_id = '{{${T(l.id)}}}'))) + interval '1 second' - interval '1 microsecond')::text, true);\n` : "";
      if (tron || R() < 0.5) {
        // Giờ tròn giây: trả 3 lần, mỗi lần một phần tư dòng (vừa đủ, ít bị từ chối vì quá số).
        if (tron) q = l.u === "piece" ? 1 : Math.max(0.001, Math.floor(Number(l.q) / 4 * 1000) / 1000);
        const sql = `begin;\n${tron}${ins(`a${k}x0`, { cols: "qty_change, reason_code", vals: `'return', ${-q}, 'other'` })}\n`
          + `insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('{{${T(l.id)}}}', 'price_change', ${a}, 'Đổi giá (giả)', 'approved');\n`
          + `${ins(`a${k}x1`, { cols: "qty_change, reason_code", vals: `'return', ${-q}, 'other'` })}\ncommit;`;
        // Sau đó trả thêm một ít: số app xem trước (theo thứ tự app dựng lại) phải bằng số máy chủ ghi (R10).
        if (tron) queue.push(k2 => ({ t: "tra_hang", role: "owner", desc: `Chủ: trả hàng r${k2} ${q} của dòng ${T(l.id)}`, pv: [{ id: `r${k2}`, line: T(l.id), kind: "return", qty: -q }],
          sql: wrap("owner", `select public.hh86_ghi_tra_hang('{{r${k2}}}', '{{${T(l.id)}}}', ${q}, 'Lý do giả', 'other', 'approved', null);`) }));
        return { t: tron ? "trung_gio_giay_tron" : "trung_gio", role: "owner", desc: `Chủ: một giao dịch${tron ? " (giờ đầu tròn giây)" : ""}: trả ${q}, đổi giá ${money(a)}, trả ${q} ở dòng ${T(l.id)}`, sql: wrap("owner", sql) };
      }
      const h = l.u === "piece" ? 1 : q / 2, qq = l.u === "piece" ? 2 : q;
      const rg = g => `insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values ('{{${g}}}', '{{${T(l.o)}}}', '{{${T(l.id)}}}', '{{a${k}x0}}', ${h}, 'discard', 'customer');`;
      const sql = `begin;\n${ins(`a${k}x0`, { cols: "qty_change, reason_code", vals: `'return', ${-qq}, 'other'` })}\n${rg(`h${k}x0`)}\n${rg(`h${k}x1`)}\n`
        + `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{h${k}x0}}';\ncommit;`;
      return { t: "trung_gio_khach_chiu", role: "owner", desc: `Chủ: một giao dịch: trả ${qq} ở dòng ${T(l.id)}, hai dòng hàng hỏng khách chịu ${h}, bỏ dòng đầu`, sql: wrap("owner", sql) }; });
    // (e) Codex ab63667 mục 2: dòng nhiều mức: bán hàng xin bớt ở một mức (chờ); chủ trả hàng (tràn từ mức đầu) hoặc bớt cùng mức; rồi duyệt.
    if (bks.length) add(2, () => { const b = pick(R, bks), l = dl.find(x => x.id === b.l), role = "sales", id0 = `a${k}x0`;
      const p = R() < 0.5 ? l.p : b.p, q = l.u === "piece" ? 1 : pick(R, [0.5, 1]);
      if (R() < 0.5) queue.push(k2 => ({ t: "tra_hang", role: "owner", desc: `Chủ: trả hàng r${k2} ${q} của dòng ${T(l.id)}`, pv: [{ id: `r${k2}`, line: T(l.id), kind: "return", qty: -q }],
        sql: wrap("owner", `select public.hh86_ghi_tra_hang('{{r${k2}}}', '{{${T(l.id)}}}', ${q}, 'Lý do giả', 'other', 'approved', null);`) }));
      else queue.push(k2 => ({ t: "sua_ghi_sai", role: "owner", desc: `Chủ: Sửa ghi sai dòng ${T(l.id)} (bớt ${q} × ${money(p)})`, pv: [{ id: `a${k2}x0`, line: T(l.id), kind: "entry_fix", sku: l.sku, price: p, qty: -q }],
        sql: wrap("owner", `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('{{a${k2}x0}}', '{{${T(l.id)}}}', 'entry_fix', '${l.sku}', ${p}, ${-q}, 'Ghi bớt (giả)', 'approved');`) }));
      queue.push(() => ({ t: "duyet_muon", role: "owner", desc: `Chủ: duyệt yêu cầu bớt ${id0}`,
        sql: wrap("owner", `update public.order_adjustments set status = 'approved' where id = '{{${id0}}}';`) }));
      return { t: "xin_bot", role, desc: `Bán hàng: xin Sửa ghi sai dòng ${T(l.id)} (bớt ${q} × ${money(p)}, chờ duyệt) ${id0}`,
        sql: wrap(role, `insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values ('{{${id0}}}', '{{${T(l.id)}}}', 'entry_fix', '${l.sku}', ${p}, ${-q}, 'Ghi bớt (giả)', 'pending');`) }; });
  }
  // (c) Codex b324109 mục 3: hàng hỏng khách chịu theo một lần trả, đổi giá dòng, trả tiếp (R10 xem trước), rồi bỏ dòng khách chịu (R9 kiểm phiếu).
  const retsD = st.rets.filter(r => T(r.id) && deliv.some(o => o.id === r.o) && st.lines.some(l => l.id === r.line && T(l.id)));
  if (retsD.length) add(1.5, () => { const src = pick(R, retsD), l = st.lines.find(x => x.id === src.line), gid = `g${k}`;
    const q = l.u === "piece" ? 1 : Math.min(pick(R, [0.5, 1]), Number(src.q)), g = Math.round(Number(l.q) * l.p);
    const a = pick(R, [-10000, -Math.round(g / 3), -Math.round(g / 2), 20000]), q2 = l.u === "piece" ? 1 : pick(R, [0.5, 1, 1.5]);
    queue.push(k2 => ({ t: "doi_gia", role: "owner", pc: T(l.id), desc: `Chủ: đổi giá dòng ${T(l.id)} ${a > 0 ? "+" : ""}${money(a)} (sau khách chịu ${gid})`,
      sql: wrap("owner", `insert into public.order_adjustments (order_line_id, kind, goods_change, reason, status) values ('{{${T(l.id)}}}', 'price_change', ${a}, 'Đổi giá (giả)', 'approved');`) }));
    queue.push(k2 => ({ t: "tra_hang", role: "owner", desc: `Chủ: trả tiếp r${k2} ${q2} của dòng ${T(l.id)}`, pv: [{ id: `r${k2}`, line: T(l.id), kind: "return", qty: -q2 }],
      sql: wrap("owner", `select public.hh86_ghi_tra_hang('{{r${k2}}}', '{{${T(l.id)}}}', ${q2}, 'Lý do giả', 'other', 'approved', null);`) }));
    const vr = pick(R, ["owner", "accountant"]);
    queue.push(k2 => ({ t: "bo_hang_hoan_ve", role: vr, desc: `${ROLE_VI[vr]}: bỏ dòng hàng hoàn về ${gid} (khách chịu)`,
      sql: wrap(vr, `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{${gid}}}';`) }));
    return { t: "hang_hoan_ve", role: "owner", desc: `Chủ: hàng hoàn về ${gid} ${q} của dòng ${T(l.id)} (theo lần trả ${T(src.id)}), hỏng, khách chịu`,
      sql: wrap("owner", `insert into public.returned_goods (id, order_id, order_line_id, adjustment_id, qty, condition, payer) values ('{{${gid}}}', '{{${T(src.o)}}}', '{{${T(l.id)}}}', '{{${T(src.id)}}}', ${q}, 'discard', 'customer');`) }; });
  if (deliv.length) add(1, () => { const o = pick(R, deliv), role = pick(R, ["owner", "sales"]), kind = R() < 0.5 ? "undo_delivery" : "cancel_order", code = pick(R, CODES);
    const ship = role === "owner" && R() < 0.5 ? shipJson(R) : null;
    return { t: "huy_giao", role, desc: `${ROLE_VI[role]}: ${kind === "undo_delivery" ? "đưa về chưa giao" : "hủy đơn đã giao"} v${k} đơn ${T(o.id)}${shipVi(ship)}`,
      sql: wrap(role, `select public.hh86_ghi_huy_giao('{{v${k}}}', '{{${T(o.id)}}}', '${kind}', 'Lý do giả', '${code}', ${kind === "cancel_order" ? "'failed_delivery'" : "null"}, '${role === "owner" ? "approved" : "pending"}', ${ship ? `'${JSON.stringify(ship)}'::jsonb` : "null"});`) }; });
  if (conf.length) add(1, () => { const o = pick(R, conf), role = pick(R, ["owner", "sales"]), code = pick(R, CODES), ck = R() < 0.5 ? "before_delivery" : "failed_delivery";
    const codes = `cancel_reason = 'Lý do giả', cancel_reason_code = '${code}', cancel_kind = '${ck}'`;
    if (role === "sales") return { t: "huy_don", role, desc: `Bán hàng: xin hủy đơn chưa giao ${T(o.id)}`,
      sql: wrap(role, `update public.orders set cancel_requested_at = now(), ${codes} where id = '{{${T(o.id)}}}';`) };
    const ship = R() < 0.4 ? shipJson(R) : null;
    return { t: "huy_don", role, desc: `Chủ: hủy đơn chưa giao ${T(o.id)} (${ck})${shipVi(ship)}`,
      sql: wrap(role, `update public.orders set status = 'cancelled', ${codes} where id = '{{${T(o.id)}}}';` + (ship ? `\ninsert into public.return_shippings (id, order_id, payer_case${ship.amount ? ", amount, method" : ""}) values ('{{s${k}}}', '{{${T(o.id)}}}', '${ship.payer_case}'${ship.amount ? `, ${ship.amount}, '${ship.method}'` : ""});` : "")) };
  });
  if (Number(st.credit) > 0 || st.deps.length) add(1, () => { const role = pick(R, ["owner", "accountant"]);
    const dep = st.deps.filter(d => T(d.id)), useDep = dep.length && (R() < 0.5 || !(Number(st.credit) > 0));
    if (useDep) { const d = pick(R, dep), amt = pick(R, [10000, 50000, Number(d.amt)]);
      return { t: "hoan_tien", role, desc: `${ROLE_VI[role]}: hoàn ${money(amt)} từ cọc ${T(d.id)}`,
        sql: wrap(role, `insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status) values ('{{f${k}}}', '{{C}}', 'deposit', '{{${T(d.id)}}}', ${amt}, 'cash', 'Hoàn giả', 'approved');`) }; }
    const amt = pick(R, [10000, Number(st.credit), Math.max(1, Math.floor(Number(st.credit) / 2))]);
    return { t: "hoan_tien", role, desc: `${ROLE_VI[role]}: hoàn ${money(amt)} tiền trả trước`,
      sql: wrap(role, `insert into public.refunds (id, customer_id, kind, amount, method, reason, status) values ('{{f${k}}}', '{{C}}', 'credit', ${amt}, 'transfer', 'Hoàn giả', 'approved');`) };
  });
  const rets = st.rets.filter(r => T(r.id)), revs = st.revs.filter(r => T(r.id));
  if (rets.length || revs.length) {
    add(1, () => { const useRet = rets.length && (R() < 0.6 || !revs.length), src = useRet ? pick(R, rets) : pick(R, revs), ship = shipJson(R);
      return { t: "cuoc", role: "owner", desc: `Chủ: ghi cước cho ${useRet ? "lần trả " : "lần hủy việc giao "}${T(src.id)}${shipVi(ship)}`,
        sql: wrap("owner", `insert into public.return_shippings (id, order_id, ${useRet ? "adjustment_id" : "reversal_id"}, payer_case${ship.amount ? ", amount, method" : ""}) values ('{{s${k}}}', '{{${T(src.o)}}}', '{{${T(src.id)}}}', '${ship.payer_case}'${ship.amount ? `, ${ship.amount}, '${ship.method}'` : ""});`) }; });
    add(2, () => { const useRet = rets.length && (R() < 0.6 || !revs.length), src = useRet ? pick(R, rets) : pick(R, revs), role = R() < 0.85 ? "owner" : role3();   // hàng hoàn về: chủ ghi
      const line = useRet ? src.line : (linesOf(src.o)[0] || {}).id; if (!line || !T(line)) return null;
      const lq = useRet ? Number(src.q) : Number((st.lines.find(l => l.id === line) || {}).q || 1), unit = (st.lines.find(l => l.id === line) || {}).u;
      const q = unit === "piece" ? 1 : pick(R, [0.5, 1, lq]), cond = R() < 0.4 ? "resell" : "discard", payer = cond === "discard" ? pick(R, ["shop", "customer"]) : null;
      return { t: "hang_hoan_ve", role, desc: `${ROLE_VI[role]}: hàng hoàn về g${k} ${q} của dòng ${T(line)} (theo ${useRet ? "lần trả" : "lần hủy việc giao"} ${T(src.id)}), ${cond === "resell" ? "bán lại được" : "hỏng, " + (payer === "shop" ? "HH86 chịu" : "khách chịu")}`,
        sql: wrap(role, `insert into public.returned_goods (id, order_id, order_line_id, ${useRet ? "adjustment_id" : "reversal_id"}, qty, condition, payer) values ('{{g${k}}}', '{{${T(src.o)}}}', '{{${T(line)}}}', '{{${T(src.id)}}}', ${q}, '${cond}', ${payer ? `'${payer}'` : "null"});`) }; });
  }
  const rgs = st.rgs.filter(g => T(g.id));
  if (rgs.length) add(0.5, () => { const g = pick(R, rgs), role = "owner";   // chỉ chủ được bỏ dòng (kế toán: máy chủ không cho)
    return { t: "bo_hang_hoan_ve", role, desc: `${ROLE_VI[role]}: bỏ dòng hàng hoàn về ${T(g.id)}`, sql: wrap(role, `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{${T(g.id)}}}';`) }; });
  // Codex cb1b061: hai giao dịch CÙNG LÚC bỏ hai dòng hàng hoàn về (thường cùng một lần trả nguồn; đôi khi cùng một dòng).
  if (rgs.length) add(rgs.length > 1 ? 2 : 0.4, () => { const g1 = pick(R, rgs), g2 = rgs.length > 1 && R() < 0.8 ? pick(R, rgs.filter(x => x !== g1)) : g1;
    const one = g => `update public.returned_goods set void_reason = 'Ghi nhầm (giả)' where id = '{{${T(g.id)}}}' returning id;`;
    return { t: "bo_dong_thoi", role: "owner", desc: `Hai phiên chủ cùng lúc bỏ dòng hàng hoàn về ${T(g1.id)} và ${T(g2.id)}`,
      conc: ["owner", one(g1), "owner", one(g2)], rg: [T(g1.id), T(g2.id)] }; });
  const deps = st.deps.filter(d => T(d.id));
  if (deps.length) add(1, () => { const d = pick(R, deps), role = pick(R, ["owner", "accountant"]), amt = pick(R, [10000, 50000, Number(d.amt)]);
    const o = deliv.length && R() < 0.7 ? T(pick(R, deliv).id) : null;
    return { t: "tru_coc", role, desc: `${ROLE_VI[role]}: trừ cọc ${T(d.id)} ${money(amt)}${o ? " vào đơn " + o : ""}`,
      sql: wrap(role, `insert into public.deposit_uses (id, payment_id, amount, order_id, status) values ('{{u${k}}}', '{{${T(d.id)}}}', ${amt}, ${o ? `'{{${o}}}'` : "null"}, 'approved');`) }; });
  // ---------- Số dư lúc mở ô (21/12/2026, migration 20261222400000): ghi tiền có mã lần ghi, gửi so_du_luc_mo đúng / lệch / thiếu;
  // đôi khi gửi lại cùng mã (y nguyên nội dung) với số dư khác. Kiểm ở R20 (execOp). __SD__ = số dư thật lúc chạy + độ lệch.
  // Codex 6731abf..c065b3c lỗi 3: hoàn từ cọc (refd) gửi thêm số cọc còn lại của khoản cọc (__CC__ = số thật + độ lệch).
  add(1.5, () => {
    let kind = pick(R, ["pay", "pay", "dep", "duse", "ref", "refd"]);
    if ((kind === "duse" || kind === "refd") && !deps.length) kind = "pay";
    if (kind === "ref" && !(Number(st.credit) > 0)) kind = "dep";
    const role = kind === "duse" || kind === "ref" || kind === "refd" ? pick(R, ["owner", "accountant"]) : role3();
    const x = R(), delta = x < 0.55 ? 0 : x < 0.9 ? pick(R, [1, -1, 1000, -50000, 200000]) : null, dup = R() < 0.5, q = `q${k}`;
    const amt = kind === "ref" ? pick(R, [10000, Math.max(1, Math.floor(Number(st.credit) / 2))]) : kind === "refd" ? 1000 : pick(R, [50000, 100000, 33333, 10000]);
    const d = kind === "duse" || kind === "refd" ? pick(R, deps) : null;
    const y = R(), cc = kind !== "refd" ? undefined : y < 0.55 ? 0 : y < 0.9 ? pick(R, [1, -1, 1000, -500]) : null;
    const tail = `, req_id, so_du_luc_mo, dup_ok) values`, end = `'{{${q}}}', __SD__, ${dup})`;
    const sql = kind === "pay" || kind === "dep"
      ? `insert into public.payments (id, customer_id, amount, method, status, is_deposit${tail} ('{{p${k}}}', '{{C}}', ${amt}, 'cash', 'confirmed', ${kind === "dep"}, ${end};`
      : kind === "duse" ? `insert into public.deposit_uses (id, payment_id, amount, status${tail} ('{{u${k}}}', '{{${T(d.id)}}}', ${amt}, 'approved', ${end};`
      : kind === "refd" ? `insert into public.refunds (id, customer_id, kind, payment_id, amount, method, reason, status, req_id, so_du_luc_mo, coc_con_luc_mo, dup_ok) values ('{{f${k}}}', '{{C}}', 'deposit', '{{${T(d.id)}}}', ${amt}, 'cash', 'Hoàn cọc giả', 'approved', '{{${q}}}', __SD__, __CC__, ${dup});`
      : `insert into public.refunds (id, customer_id, kind, amount, method, reason, status${tail} ('{{f${k}}}', '{{C}}', 'credit', ${amt}, 'cash', 'Hoàn giả', 'approved', ${end};`;
    const tbl = kind === "pay" || kind === "dep" ? "payments" : kind === "duse" ? "deposit_uses" : "refunds";
    const what = { pay: "thu tiền", dep: "thu cọc", duse: "trừ cọc", ref: "hoàn tiền trả trước", refd: "hoàn từ cọc" }[kind];
    const sdText = dl => dl === null ? "thiếu số dư" : dl === 0 ? "số dư đúng" : `số dư lệch ${dl}`;
    const ccText = c => c === undefined ? "" : c === null ? ", thiếu số cọc còn lại" : c === 0 ? ", số cọc đúng" : `, số cọc lệch ${c}`;
    const op = { t: "ghi_so_du", role, sd: { q, tbl, cong: kind === "pay" || kind === "duse", delta, cc, pay: d && kind === "refd" ? T(d.id) : null }, alloc: kind === "pay" ? `p${k}` : null,
      desc: `${ROLE_VI[role]}: ${what} ${money(amt)} mã ${q} (${sdText(delta)}${ccText(cc)}${dup ? ", đã chọn Vẫn ghi" : ""})`, sql: wrap(role, sql) };
    if (R() < 0.35) queue.push(() => { const dl = pick(R, [0, 77, -77, null]), c2 = cc === undefined ? undefined : pick(R, [0, 5, null]);
      return Object.assign({}, op, { alloc: null, sd: Object.assign({}, op.sd, { delta: dl, cc: c2 }), desc: `${op.desc} — gửi lại cùng mã (${sdText(dl)}${ccText(c2)})` }); });
    return op;
  });
  // ---------- Nợ đầu kỳ (21/12/2026): ghi qua hh86_ghi_no_dau_ky, bỏ khoản qua hh86_bo_no_dau_ky, gửi lại cùng mã lần ghi ----------
  const ods = (st.ods || []).filter(x => T(x.req));
  add(ods.length ? 0.4 : 0.8, () => odNew(R, k, queue));
  if (ods.length) add(0.8, () => { const x = pick(R, ods), same = R() < 0.75;   // gửi lại cùng mã: y nguyên (trả khoản cũ) hoặc khác nội dung (bị từ chối)
    return odSend(T(x.req), x.amt + (same ? 0 : pick(R, [1, 1000])), `'${x.ar}'`, `'${x.due}'`, same ? "od_same" : "od_conflict", `gửi lại ${same ? "y nguyên" : "khác số tiền"} mã ${T(x.req)}`); });
  const live = ods.filter(x => !x.void);
  if (live.length) add(1.2, () => odVoid(T(pick(R, live).req), R, queue));
  // Codex c065b3c lỗi 6: ghi thu đồng thời với bỏ nợ đầu kỳ (hai phiên psql thật), kiểm ở execOp.
  if (live.length) add(0.5, () => { const x = pick(R, live), role = pick(R, ["owner", "accountant"]), amt = pick(R, [10000, 50000, 33333]);
    return { t: "thu_bo_dong_thoi", role, sdConc: { od: T(x.req), pay: `p${k}`, rq: `q${k}`, amt },
      desc: `${ROLE_VI[role]} ghi thu ${money(amt)} p${k} (số dư đọc trước) trong lúc chủ bỏ khoản nợ đầu kỳ ${T(x.req)} chưa chốt`,
      sql: `-- đồng thời: bỏ khoản nợ đầu kỳ {{${T(x.req)}}} || ghi thu {{p${k}}}` }; });
  if (live.length) add(0.6, () => { const x = pick(R, live), amt = pick(R, [50000, Math.max(1, Math.floor(x.amt / 2)), x.amt]);   // thu tiền rồi thử bỏ khoản (phải bị từ chối nếu đã trừ vào)
    queue.push(() => odVoid(T(x.req), R, queue));
    return { t: "thu_tien", role: "owner", alloc: `p${k}`, desc: `Chủ: thu tiền ${money(amt)} p${k} (không gắn đơn), rồi thử bỏ khoản nợ đầu kỳ ${T(x.req)}`,
      sql: wrap("owner", `insert into public.payments (id, customer_id, amount, method, status, is_deposit, order_id) values ('{{p${k}}}', '{{C}}', ${amt}, 'cash', 'confirmed', false, null);`) }; });
  // Duyệt hoặc từ chối một việc đang chờ.
  const pend = [];
  st.pAdj.forEach(ids => { if (ids.every(i => T(i))) pend.push(["adj", ids]); });
  st.pPay.forEach(i => T(i) && pend.push(["pay", [i]])); st.pUse.forEach(i => T(i) && pend.push(["use", [i]]));
  st.pRev.forEach(i => T(i) && pend.push(["rev", [i]])); st.pRef.forEach(i => T(i) && pend.push(["ref", [i]])); st.pCan.forEach(i => T(i) && pend.push(["can", [i]]));
  if (pend.length) add(3, () => { const [kind, ids] = pick(R, pend), yes = R() < 0.75;
    const role = ["rev", "ref", "can"].includes(kind) ? "owner" : pick(R, ["owner", "accountant"]);
    const idl = ids.map(i => `'{{${T(i)}}}'`).join(", ");
    const sql = { adj: `update public.order_adjustments set status = '${yes ? "approved" : "rejected"}' where id in (${idl});`,
      pay: `update public.payments set status = '${yes ? "confirmed" : "rejected"}' where id in (${idl});`,
      use: `update public.deposit_uses set status = '${yes ? "approved" : "rejected"}' where id in (${idl});`,
      rev: `update public.delivery_reversals set status = '${yes ? "approved" : "rejected"}' where id in (${idl});`,
      ref: `update public.refunds set status = '${yes ? "approved" : "rejected"}' where id in (${idl});`,
      can: yes ? `update public.orders set status = 'cancelled' where id in (${idl});` : `update public.orders set cancel_requested_at = null where id in (${idl});` }[kind];
    const what = { adj: "điều chỉnh", pay: "khoản thu", use: "trừ cọc", rev: "hủy việc giao", ref: "hoàn tiền", can: "xin hủy đơn" }[kind];
    return { t: "duyet", role, alloc: kind === "pay" && yes ? T(ids[0]) : null, desc: `${ROLE_VI[role]}: ${yes ? "duyệt" : "từ chối"} ${what} ${ids.map(T).join("+")}`, sql: wrap(role, sql) };
  });
  const tot = opts.reduce((x, o) => x + o[0], 0);
  for (let tries = 0; tries < 5; tries++) {
    let x = R() * tot;
    for (const [w, f] of opts) { if ((x -= w) <= 0) { const op = f(); if (op) return op; break; } }
  }
  return null;
}

// ---------- kiểm quy tắc ----------
const MF = [["doanh thu", "revenue", "revenue"], ["giá vốn", "cost", "cost"], ["chi phí đơn", "expenses", "order_expenses"], ["hàng hoàn hỏng", "discard", "returned_discard"],
  ["phí ship thu", "fee", "ship_fee_income"], ["lãi sau chi phí đơn", "profit", "profit_after"], ["thiếu giá vốn", "missing", "missing_cost_lines"], ["số đơn", "orders", "orders_count"]];
async function check(pg, env, base) {
  const cid = env.id("C");
  const v = await pg.json(`select nn.kiem('${cid}')`), muc = await pg.json(`select nn.phieu('${cid}')`);
  for (const x of await pg.json(`select nn.phieu_may_chu('${cid}')`)) v.push(x);
  // R21 (23/12/2026): hàm tự kiểm mỗi đêm không được báo nhầm: sau mỗi bước ghi qua máy chủ, mọi điều phải "đạt" (cả cơ sở dữ liệu tạm).
  // Có kho (25/12/2026): chạy cả trên cơ sở dữ liệu có kho, để điều B1 (tồn kho), A13 (nợ NCC) gặp đủ các chuỗi việc kho.
  for (const [ten, d] of [["", pg]].concat(pg.kho ? [[" có kho", pg.kho.k]] : [])) {
    const tk = await d.json("select public.hh86_tu_kiem()");
    if (tk.ket_qua !== "dat") Object.entries(tk.dieu).filter(([, x]) => x.ket_qua !== "dat").forEach(([k, x]) => v.push({ r: "R21_tu_kiem", d: `điều ${k.replace(/\d+/, m => "-" + "abcdefghijklmn"[m])}${ten}: ${x.ket_qua} (${x.so_loi})` }));
  }
  // Đọc với vai chủ: hàng sửa sang sản phẩm chưa ghi giá vốn thì số liệu tháng đọc giá hiện tại, việc đó máy chủ chỉ cho chủ và kế toán.
  const raw = await pg.json(`select x from (select set_config('request.jwt.claim.sub', '${ROLE.owner}', true)) c cross join lateral nn.xuat() x`);
  let D; try { D = L.buildModel(raw, raw.today); } catch (err) { v.push({ r: "R9_phieu", d: `lỗi khi dựng dữ liệu app: ${err.message}` }); return v; }
  D.shippings = raw.shippings; base.D = D;
  const c = D.customers.find(x => x.id === cid);
  // R7: tiền phải thu của mỗi đơn đã giao (máy chủ) = tiền đơn app tính (sau điều chỉnh đã duyệt).
  (c ? c.orders : []).filter(o => o.status === "delivered").forEach(o => {
    const b = raw.balances.find(x => x.order_id === o.id && x.source_kind === "order" && !x.voided_at);
    let e; try { e = L.effectiveLines(o); } catch (err) { v.push({ r: "R9_phieu", d: `đơn ${env.tok(o.id) || o.id}: lỗi khi dựng phiếu: ${err.message}` }); return; }
    const server = b ? Number(b.goods_due) + Number(b.surcharge_due) : null, app = e.total;   // tiền hàng của đơn đã trừ chiết khấu
    if (server !== null && server !== app) v.push({ r: "R7_don_khop_no", d: `đơn ${env.tok(o.id) || o.id}: máy chủ phải thu ${server}, app tính ${app} (hàng ${e.goods}, thu thêm ${e.surcharge}, chiết khấu còn ${e.discount})` });
  });
  // R9 (16/12/2026): phiếu của đơn: tổng các dòng − chiết khấu = tiền hàng; chiết khấu không âm; dòng số lượng 0 không hiện tiền;
  // tiền hàng đã duyệt không âm. Codex cb1b061: kiểm cả đơn đã hủy (trước chỉ kiểm đơn đã giao).
  (c ? c.orders : []).filter(o => o.status === "delivered" || o.status === "cancelled").forEach(o => {
    let e; try { e = L.effectiveLines(o); } catch (err) { return; }   // đã ghi ở R7
    const sum = e.rows.reduce((x, r) => x + r.amount, 0), tag = `đơn ${env.tok(o.id) || o.id}`;
    if (sum - e.discount !== e.goods) v.push({ r: "R9_phieu", d: `${tag}: tổng dòng ${sum} − chiết khấu ${e.discount} ≠ tiền hàng ${e.goods}` });
    if (e.discount < 0) v.push({ r: "R9_phieu", d: `${tag}: chiết khấu âm ${e.discount}` });
    const z = e.rows.find(r => r.qty === 0 && r.amount !== 0);
    if (z) v.push({ r: "R9_phieu", d: `${tag}: dòng số lượng 0 hiện tiền ${z.amount}` });
    const neg = e.rows.find(r => r.amount < 0 || r.qty < 0);
    if (neg) v.push({ r: "R9_phieu", d: `${tag}: dòng âm ${neg.qty} / ${neg.amount}` });
    if (e.goods < 0) v.push({ r: "R9_phieu", d: `${tag}: tiền hàng âm ${e.goods}` });
    // Codex b324109 mục 3: số lượng từng sản phẩm trên phiếu = số máy chủ (dòng gốc + mọi điều chỉnh đã duyệt, kể cả khách chịu).
    const want = {}, got = {}, q3 = x => Math.round(x * 1000) / 1000;
    raw.lines.filter(l => l.order_id === o.id && !l.removed_at).forEach(l => { want[l.sku] = q3((want[l.sku] || 0) + Number(l.qty_ordered));
      raw.adjustments.filter(a => a.order_line_id === l.id && a.status === "approved" && a.kind !== "customer_bears" && a.qty_change !== null && Number(a.qty_change) !== 0)
        .forEach(a => { const s = a.sku || l.sku; want[s] = q3((want[s] || 0) + Number(a.qty_change)); });
      // Khách chịu: theo dòng hàng hoàn về còn hiệu lực (như nn.phieu). Đơn đã giao: bằng tổng điều chỉnh khách chịu (ghi và bỏ dòng);
      // đơn đã hủy (lượt 5): máy chủ không ghi điều chỉnh khi bỏ dòng, nên chỉ dòng hàng hoàn về cho biết phần còn tính.
      (raw.returned || []).filter(g => g.order_line_id === l.id && g.charge_adjustment_id && !g.voided_at).forEach(g => {
        const src = raw.adjustments.find(a => a.id === g.adjustment_id), s = (src && src.sku) || l.sku; want[s] = q3((want[s] || 0) + Number(g.qty)); }); });
    e.rows.forEach(r => { got[r.sku] = q3((got[r.sku] || 0) + r.qty); });
    Object.keys(Object.assign({}, want, got)).forEach(s => { if ((want[s] || 0) !== (got[s] || 0)) v.push({ r: "R9_phieu", d: `${tag}: số lượng ${s} trên phiếu ${got[s] || 0}, máy chủ ${want[s] || 0}` }); });
    // Codex ab63667: từng đơn giá trên phiếu = máy chủ dựng lại (số lượng; đơn không chiết khấu thì cả thành tiền).
    const sv = {}, ap = {}, key = (s, p) => s + " × " + p;
    muc.filter(x => x.o === o.id).forEach(x => { const k = key(x.sku, x.p); sv[k] = sv[k] || { q: 0, v: 0 }; sv[k].q = q3(sv[k].q + Number(x.q)); sv[k].v += Number(x.v); });
    e.rows.forEach(r => { const k = key(r.sku, r.price); ap[k] = ap[k] || { q: 0, v: 0 }; ap[k].q = q3(ap[k].q + r.qty); ap[k].v += r.amount; });
    const nodisc = !(Number(o.discount || 0) > 0);
    Object.keys(Object.assign({}, sv, ap)).forEach(k => { const x = sv[k] || { q: 0, v: 0 }, y = ap[k] || { q: 0, v: 0 };
      if (x.q !== y.q || (nodisc && x.v !== y.v)) v.push({ r: "R9_phieu", d: `${tag}: mức ${k} trên phiếu ${y.q} / ${y.v}, máy chủ ${x.q} / ${x.v}` }); });
  });
  // R8: lãi tháng app = máy chủ (so phần lệch với lúc bắt đầu chuỗi, vì CSDL dùng chung nhiều chuỗi).
  const [y, mm] = raw.today.split("-").map(Number), from = raw.today.slice(0, 8) + "01", to = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
  let a; try { a = L.monthlyProfit(D, from, to)[0]; } catch (err) { v.push({ r: "R8_lai_thang", d: `lỗi khi tính lãi tháng: ${err.message}` }); return v; }
  const f = raw.month, diff = {};
  MF.forEach(([n, ak, fk]) => { diff[n] = (a[ak] === null ? null : Number(a[ak])) === (f[fk] === null ? null : Number(f[fk])) ? 0 : `${a[ak]}|${f[fk]}`; });
  if (base.diff) MF.forEach(([n]) => { if (diff[n] !== base.diff[n] && diff[n] !== 0) {
    const [x, z] = String(diff[n]).split("|"); v.push({ r: "R8_lai_thang", d: `${n}: app ${x}, máy chủ ${z}` }); } });
  base.diff = diff;
  return v;
}
const sig = x => x.r + " · " + x.d.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/\b[a-z]\d+(l\d+)?\b/g, "#").replace(/-?\d[\d.,]*/g, "#");

// ---------- chạy một chuỗi ----------
// R10 (Codex 609e71c, 16/12/2026): app xem trước (L.adjustGoods, tính TRƯỚC khi lưu, trên số app đang có) = tiền hàng máy chủ ghi.
async function execOp(pg, env, base, op) {
  const pre = [];
  if (op.pv && base.D) {
    const c = base.D.customers.find(x => x.id === env.id("C"));
    // op.lo: cả lần gửi có thể chuyển kg giữa hai dòng (cách 1, 24/12/2026): app xem trước tính cả lần gửi, như ô Sửa ghi sai.
    if (op.lo) { const o = c && c.orders.find(oo => oo.lines.some(l => l.id === env.id(op.pv[0].line)));
      if (o) L.adjustBatch(o, op.pv.map(x => ({ order_line_id: env.id(x.line), kind: x.kind, sku: x.sku, unit_price: x.price, qty_change: x.qty }))).forEach((want, i) => pre.push({ x: op.pv[i], want })); }
    else
    op.pv.forEach(x => {
      const lid = env.id(x.line), o = c && c.orders.find(oo => oo.lines.some(l => l.id === lid));
      if (o) pre.push({ x, want: L.adjustGoods(o, { lineId: lid, kind: x.kind, sku: x.sku, price: x.price, qty: x.qty }) });
    });
  }
  // R12 (Codex b324109 mục 2): đổi giá cả dòng bị chặn vì nhiều mức giá khi và chỉ khi số mức giá còn hàng ĐÃ DUYỆT (app tính) > 1.
  let pcN = null;
  if (op.pc && base.D) { const c = base.D.customers.find(x => x.id === env.id("C")), lid = env.id(op.pc), o = c && c.orders.find(oo => oo.lines.some(l => l.id === lid));
    if (o) pcN = L.activePrices(o, lid).length; }
  // R18 (21/12/2026): trạng thái ngay trước thao tác nợ đầu kỳ; R19: số còn nợ từng khoản trước khi ghi / duyệt khoản thu.
  const cid = env.id("C");
  let odPre = null, allocPre = null, sdPre = null;
  // R20 (21/12/2026): số dư thật và mã lần ghi đã có chưa, ngay trước thao tác ghi tiền có số dư lúc mở ô.
  // Codex 6731abf..c065b3c lỗi 6: số dư kỳ vọng tính ĐỘC LẬP từ các bảng xem (như app cộng), không gọi private.so_du_khach:
  // công nợ = tổng total_outstanding > 0 (receivable_balances); tiền trả trước = max(0, customer_credits.credit);
  // hoàn từ cọc: số cọc còn hoàn được = max(0, deposits_held.held) − deposits_held.pending (không còn trong bảng xem thì 0).
  if (op.sd) sdPre = await pg.json(`select json_build_object('that', ${op.sd.cong
      ? `(select coalesce(sum(b.total_outstanding), 0) from public.receivable_balances b where b.customer_id = '${cid}' and b.total_outstanding > 0)`
      : `greatest(0, coalesce((select c.credit from public.customer_credits c where c.customer_id = '${cid}'), 0))`},
    'coc', ${op.sd.pay ? `coalesce((select greatest(0, h.held) - h.pending from public.deposits_held h where h.payment_id = '${env.id(op.sd.pay)}'), 0)` : "null"},
    'ex', exists (select 1 from public.${op.sd.tbl} where req_id = '${env.id(op.sd.q)}'), 'n', (select count(*) from public.${op.sd.tbl}))`);
  if (op.od) odPre = await pg.json(`select json_build_object('n', (select count(*) from public.receivables where customer_id = '${cid}' and source_kind = 'opening'),
    'ex', exists (select 1 from public.receivables where req_id = '${env.id(op.od.q)}'),
    'void', (select voided_at is not null from public.receivables where req_id = '${env.id(op.od.q)}'),
    'why', (select void_reason from public.receivables where req_id = '${env.id(op.od.q)}'),
    'na', (select count(*) from public.payment_allocations a join public.receivables r on r.id = a.receivable_id where r.req_id = '${env.id(op.od.q)}'))`);
  if (op.alloc) allocPre = await pg.json(`select coalesce(json_agg(json_build_object('id', rb.id, 'o', rb.order_id, 'out', rb.total_outstanding, 'k', rb.source_kind)
      order by rb.arisen_on, rv.created_at, rb.id), '[]')
    from public.receivable_balances rb join public.receivables rv on rv.id = rb.id where rb.customer_id = '${cid}' and rb.total_outstanding > 0`);
  let r;
  if (op.conc) {
    // Hai phiên psql: phiên 1 mở giao dịch và bỏ dòng (chưa chốt), phiên 2 bỏ dòng (có thể phải chờ khóa); chốt phiên 1 rồi phiên 2.
    const [r1, s1, r2, s2] = op.conc, p2 = pg.pg2, ids = [...new Set(op.rg.map(g => env.id(g)))];
    // Dòng hàng hoàn về của kịch bản có thể chưa ghi được (máy chủ từ chối lúc ghi): khi đó không kiểm số dòng.
    const live = Number(await pg.json(`select count(*) from public.returned_goods where id in (${ids.map(i => `'${i}'`).join(", ")}) and voided_at is null`)) === ids.length;
    const a = await pg.run(`begin;\n${as(r1)}\n${env.fill(s1)}`);
    const bP = p2.run(`begin;\n${as(r2)}\n${env.fill(s2)}`);
    await new Promise(res => setTimeout(res, 150));
    const c1 = await pg.run("commit; reset role;");
    const b = await bP, c2 = await p2.run("commit; reset role;");
    r = { out: a.out + c1.out + b.out + c2.out, err: a.err + c1.err + b.err + c2.err };
    // Codex dcef83a mục 5: kiểm số dòng mỗi phiên thật sự bỏ (khác dòng: mỗi phiên đúng 1; cùng dòng: đúng một phiên, phiên kia bị chặn
    // HH86_RG_LOCKED), và sau đó các dòng đều đã bỏ.
    const n = x => x.out.split("\n").filter(ln => ids.includes(ln.trim())).length;
    const n1 = n(a), n2 = n(b), same = op.rg[0] === op.rg[1];
    op.concV = [];
    if (live && op.ghiBo) {
      // Ghi thêm và bỏ dòng cùng lúc: phiên bỏ dòng phải bỏ đúng 1 dòng; phiên ghi thêm được hoặc bị từ chối rõ (HH86_); không lỗi khác (khóa chết).
      if (n1 !== 1) op.concV.push(`ghi thêm / bỏ dòng: phiên bỏ dòng bỏ ${n1} dòng (${(a.err.match(/ERROR:.*/) || [""])[0]})`);
      const bad = [...(a.err + b.err).matchAll(/ERROR:\s+(.*)/g)].map(m => m[1]).filter(m => !/^HH86_/.test(m) && !/^current transaction is aborted/.test(m));
      if (bad.length) op.concV.push(`ghi thêm / bỏ dòng: lỗi ${bad[0]}`);
    } else if (live) {
    if (!same && (n1 !== 1 || n2 !== 1)) op.concV.push(`hai dòng khác nhau: phiên 1 bỏ ${n1} dòng, phiên 2 bỏ ${n2} dòng (${(a.err + b.err).match(/ERROR:.*/g) || ""})`);
    if (same && (n1 + n2 !== 1 || (n2 === 0 && !/HH86_RG_LOCKED/.test(b.err)))) op.concV.push(`cùng một dòng: phiên 1 bỏ ${n1}, phiên 2 bỏ ${n2} (${(b.err.match(/ERROR:.*/) || [""])[0]})`);
    const left = await pg.json(`select count(*) from public.returned_goods where id in (${op.rg.map(g => `'${env.id(g)}'`).join(", ")}) and voided_at is null`);
    if (Number(left) !== 0) op.concV.push(`sau khi chốt còn ${left} dòng chưa bỏ`);
    }
  } else if (op.sdConc) {
    // Codex c065b3c lỗi 6: ghi thu đồng thời với bỏ nợ đầu kỳ. Phiên 1 bỏ khoản (chưa chốt); phiên 2 ghi thu với số dư đọc TRƯỚC đó
    // (như app mở ô trước); chốt phiên 1 rồi phiên 2. Bỏ được một khoản còn nợ thì phiên 2 phải bị HH86_SO_DU_DOI, không ghi gì.
    const x = op.sdConc, oid = (await pg.json(`select coalesce(json_agg(id), '[]') from public.receivables where req_id = '${env.id(x.od)}'`))[0];
    if (!oid) { r = { out: "", err: "" }; op.concV = []; }   // khi rút gọn đã bỏ bước ghi khoản này: không có gì để làm
    else {
    const pre = await pg.json(`select json_build_object('that', (select coalesce(sum(b.total_outstanding), 0) from public.receivable_balances b where b.customer_id = '${cid}' and b.total_outstanding > 0),
      'out', (select b.total_outstanding from public.receivable_balances b where b.id = '${oid}'), 'void', (select voided_at is not null from public.receivables where id = '${oid}'))`);
    const a = await pg.run(`begin;\n${as("owner")}\nselect public.hh86_bo_no_dau_ky('${oid}', 'Ghi nhầm (giả)');`);
    const bP = pg.pg2.run(`begin;\n${as(op.role)}\n${env.fill(`insert into public.payments (id, customer_id, amount, method, status, is_deposit, req_id, so_du_luc_mo, dup_ok) values ('{{${x.pay}}}', '{{C}}', ${x.amt}, 'cash', 'confirmed', false, '{{${x.rq}}}', ${Number(pre.that)}, true);`)}`);
    await new Promise(res => setTimeout(res, 150));
    const c1 = await pg.run("commit; reset role;");
    const b = await bP, c2 = await pg.pg2.run("commit; reset role;");
    r = { out: a.out + c1.out + b.out + c2.out, err: a.err + c1.err + b.err + c2.err };
    const post = await pg.json(`select json_build_object('void', (select voided_at is not null from public.receivables where id = '${oid}'),
      'n', (select count(*) from public.payments where id = '${env.id(x.pay)}'))`);
    const changed = !pre.void && post.void && Number(pre.out) > 0;
    const e2 = [...b.err.matchAll(/ERROR:\s+(\S+)/g)].map(m => m[1]);
    op.concV = [];
    if (/deadlock/.test(r.err)) op.concV.push("khóa chết giữa ghi thu và bỏ nợ đầu kỳ");
    if (changed && (!e2.includes("HH86_SO_DU_DOI") || Number(post.n) !== 0)) op.concV.push(`bỏ khoản còn nợ ${pre.out} có hiệu lực trước mà phiên ghi thu (số dư cũ ${pre.that}) không bị HH86_SO_DU_DOI (lỗi: ${e2.join(", ") || "không"}; ghi ${post.n} dòng)`);
    if (!changed && e2.some(e => /^HH86_SO_DU_/.test(e))) op.concV.push(`công nợ không đổi mà phiên ghi thu bị từ chối vì số dư (${e2.join(", ")})`);
    op.concR = "R20_so_du_dong_thoi";
    }
  } else r = await pg.run(env.fill(sdPre ? op.sql.replace("__SD__", op.sd.delta === null ? "null" : String(Number(sdPre.that) + op.sd.delta))
      .replace("__CC__", op.sd.cc === null || op.sd.cc === undefined ? "null" : String(Number(sdPre.coc) + op.sd.cc)) : op.sql));
  const v = (op.concV || []).map(d => ({ r: op.concR || "R15_bo_dong_thoi", d }));
  if (odPre) {
    const q = op.od.q, x = op.od.expect, errs = [...r.err.matchAll(/ERROR:\s+(\S+)/g)].map(m => m[1]), rep = (r.out.match(/"repeat"\s*:\s*(true|false)/) || [])[1];
    const post = await pg.json(`select json_build_object('n', (select count(*) from public.receivables where customer_id = '${cid}' and source_kind = 'opening'),
      'void', (select voided_at is not null from public.receivables where req_id = '${env.id(q)}'))`);
    const bad = d => v.push({ r: "R18_no_dau_ky", d: `${op.desc}: ${d} (lỗi: ${errs.join(", ") || "không"}; repeat: ${rep || "không"})` });
    if (x === "od_new" && !odPre.ex && !errs.length && (post.n !== odPre.n + 1 || rep !== "false")) bad(`ghi mới: số khoản ${odPre.n} → ${post.n}`);
    if (x === "od_same" && odPre.ex && (errs.length || rep !== "true" || post.n !== odPre.n)) bad(`gửi lại y nguyên: số khoản ${odPre.n} → ${post.n}`);
    if (x === "od_conflict" && odPre.ex && (!errs.includes("HH86_REQUEST_CONFLICT") || post.n !== odPre.n)) bad(`gửi lại khác nội dung phải bị từ chối; số khoản ${odPre.n} → ${post.n}`);
    if (x === "void" && odPre.ex) {
      if (odPre.void && odPre.why === op.od.why && (errs.length || rep !== "true")) bad("bỏ lại cùng lý do phải trả \"đã bỏ\"");
      if (odPre.void && odPre.why !== op.od.why && !errs.includes("HH86_REQUEST_CONFLICT")) bad("bỏ lại khác lý do phải bị từ chối");
      if (!odPre.void && Number(odPre.na) > 0 && (!errs.includes("HH86_OPENING_HAS_PAYMENT") || post.void)) bad(`đã có ${odPre.na} dòng tiền trừ vào mà ${post.void ? "vẫn bỏ được" : "không báo đúng lỗi"}`);
      if (!odPre.void && Number(odPre.na) === 0 && (errs.length || !post.void || rep !== "false")) bad("chưa có tiền trừ vào mà không bỏ được");
    }
  }
  if (sdPre && !/row-level security/.test(r.err)) {
    // R20: mã đã ghi -> DONE, không so số dư; mã mới: thiếu -> HH86_SO_DU_THIEU, lệch -> HH86_SO_DU_DOI (trước nghi trùng), không ghi gì;
    // đúng -> không bị từ chối vì số dư.
    const errs = [...r.err.matchAll(/ERROR:\s+(\S+)/g)].map(m => m[1]), n = Number(await pg.json(`select count(*) from public.${op.sd.tbl}`));
    const bad = d => v.push({ r: "R20_so_du_luc_mo", d: `${op.desc}: ${d} (lỗi: ${errs.join(", ") || "không"}; số dư thật ${sdPre.that})` });
    const sdErr = errs.some(e => /^HH86_SO_DU_/.test(e));
    // Lỗi kỳ vọng theo thứ tự chốt: số dư (thiếu / lệch), rồi số cọc còn lại của hoàn từ cọc (thiếu / lệch).
    const sd = op.sd, exp = sd.delta === null ? "HH86_SO_DU_THIEU" : sd.delta !== 0 ? "HH86_SO_DU_DOI"
      : sd.cc === undefined ? null : sd.cc === null ? "HH86_SO_DU_THIEU" : sd.cc !== 0 ? "HH86_SO_DU_DOI" : null;
    if (sdPre.ex && (!errs.includes("HH86_REQ_ID_DONE") || sdErr || n !== Number(sdPre.n))) bad("gửi lại mã đã ghi phải trả DONE, không so số dư, không ghi thêm");
    if (!sdPre.ex && exp === "HH86_SO_DU_THIEU" && (!errs.includes("HH86_SO_DU_THIEU") || n !== Number(sdPre.n))) bad("thiếu số dư / số cọc phải bị từ chối, không ghi");
    if (!sdPre.ex && exp === "HH86_SO_DU_DOI" && (!errs.includes("HH86_SO_DU_DOI") || errs.includes("HH86_NGHI_TRUNG") || n !== Number(sdPre.n)))
      bad("số dư / số cọc lệch phải bị từ chối HH86_SO_DU_DOI (trước nghi trùng), không ghi");
    if (!sdPre.ex && exp === null && sdErr) bad("số dư đúng mà bị từ chối vì số dư");
  }
  if (allocPre) {
    // R19: tiền của khoản thu trừ khoản nợ của đơn được chỉ định trước, rồi nợ cũ nhất (ngày phát sinh, giờ ghi; kể cả nợ đầu kỳ).
    const pid = env.id(op.alloc);
    const got = await pg.json(`select json_build_object('pay', (select row_to_json(p) from (select order_id, amount, status, is_deposit from public.payments where id = '${pid}') p),
      'a', (select coalesce(json_object_agg(receivable_id, s), '{}') from (select receivable_id, sum(goods_part + surcharge_part) s from public.payment_allocations where payment_id = '${pid}' group by receivable_id) z))`);
    const A = got.a || {}, X = Object.values(A).reduce((t, n) => t + Number(n), 0);
    if (got.pay && X > 0) {
      const ord = allocPre.filter(b => got.pay.order_id && b.o === got.pay.order_id).concat(allocPre.filter(b => !(got.pay.order_id && b.o === got.pay.order_id)));
      const want = {}; let rem = X;
      ord.forEach(b => { if (rem <= 0) return; const x = Math.min(rem, Number(b.out)); want[b.id] = x; rem -= x; });
      const ids = new Set([...Object.keys(want), ...Object.keys(A)]), tag = id => { const b = allocPre.find(z => z.id === id); return b ? `${b.k}${b.o ? " " + (env.tok(b.o) || "") : ""}` : "khoản mới"; };
      const diff = [...ids].filter(id => Number(A[id] || 0) !== Number(want[id] || 0));
      if (rem > 0 || X > Number(got.pay.amount) || diff.length)
        v.push({ r: "R19_thu_tu_tru_no", d: `${op.desc}: trừ ${X} đ; ${diff.map(id => `${tag(id)}: máy chủ ${A[id] || 0}, đúng thứ tự ${want[id] || 0}`).join("; ") || "vượt số nợ / số tiền"}` });
    }
  }
  if (pcN !== null) {
    const mixed = /HH86_PRICE_CHANGE_MIXED/.test(r.err), rej = /ERROR:\s+HH86_/.test(r.err);
    if (pcN <= 1 && mixed) v.push({ r: "R12_doi_gia_nhieu_muc", d: `dòng ${op.pc} có ${pcN} mức giá đã duyệt mà máy chủ chặn vì nhiều mức giá` });
    if (pcN > 1 && !rej) v.push({ r: "R12_doi_gia_nhieu_muc", d: `dòng ${op.pc} có ${pcN} mức giá đã duyệt mà máy chủ vẫn cho đổi giá cả dòng` });
  }
  if (op.r11) {
    const ln = r.out.split("\n").find(x => x.startsWith('{"one"'));
    if (!ln) v.push({ r: "R11_tra_chia_lan", d: `không đọc được kết quả thử: ${r.err.slice(0, 200)}` });
    else { const x = JSON.parse(ln), a = x.one || {}, b = x.two || {};
      if (!!a.err !== !!b.err) v.push({ r: "R11_tra_chia_lan", d: `trả một lần ${a.err ? "bị chặn " + a.err : "được"}, chia lần ${b.err ? "bị chặn " + b.err : "được"}` });
      else if (!a.err && (Number(a.g) !== Number(b.g) || Number(a.d) !== Number(b.d)))
        v.push({ r: "R11_tra_chia_lan", d: `một lần giảm ${a.g}, nợ đơn ${a.d}; chia lần giảm ${b.g}, nợ đơn ${b.d}` }); }
  }
  if (pre.length) {
    const got = await pg.json(`select coalesce(json_object_agg(id, goods_change), '{}') from public.order_adjustments where id in (${pre.map(p => `'${env.id(p.x.id)}'`).join(", ")})`);
    pre.forEach(p => { const g = got[env.id(p.x.id)];
      if (g !== undefined && Number(g) !== p.want) v.push({ r: "R10_xem_truoc", d: `${p.x.kind} ${p.x.qty} dòng ${p.x.line}${p.x.price !== undefined ? " giá " + p.x.price : ""}: app xem trước ${p.want}, máy chủ ghi ${g}` }); });
  }
  return { r, v };
}
async function runOps(pg, ops, opts) {
  const env = new Env(), base = {};
  await pg.run(`select nn.khach('${env.id("C")}', ${opts.bp});`);
  await check(pg, env, base);
  const found = [], errs = [];
  for (let i = 0; i < ops.length; i++) {
    const { r, v: pv } = await execOp(pg, env, base, ops[i]);
    const em = [...r.err.matchAll(/ERROR:\s+(.*)/g)].map(m => m[1].trim());
    em.filter(m => !/^HH86_/.test(m)).forEach(m => errs.push({ i, op: ops[i], m }));
    const v = pv.concat(await check(pg, env, base));
    v.forEach(x => found.push(Object.assign({ i, s: sig(x) }, x)));
    if (opts.stopAt && found.some(x => x.s === opts.stopAt)) break;
  }
  return { found, errs, env };
}
async function genSeq(pg, seed) {
  if (pg.kho) await pg.kho.dau(rng(seed ^ 0x5bd1e995));
  const R = rng(seed), env = new Env(), base = {}, bp = pick(R, [0, 450, 1000, 333]);
  await pg.run(`select nn.khach('${env.id("C")}', ${bp});`);
  await check(pg, env, base);
  const n = 6 + Math.floor(R() * 15), ops = [], found = [], errs = [], queue = [];
  // 21/12/2026: khoảng một nửa số khách có 1–2 khoản nợ đầu kỳ ngay đầu chuỗi (ngày phát sinh trước mọi đơn).
  if (R() < 0.5) { const m = R() < 0.6 ? 1 : 2; for (let i = 0; i < m; i++) queue.push(k => odNew(R, k, queue)); }
  for (let k = 1; k <= n || (queue.length && k <= n + 6); k++) {
    if (pg.kho) await pg.kho.xen(env.id("C"));
    const st = await pg.json(`select nn.trang_thai('${env.id("C")}')`);
    if (pg.kho) await pg.kho.kichBan(st, env, queue, wrap);
    const op = gen(R, st, env, seed, k, queue); if (!op) continue;
    ops.push(op);
    const { r, v: pv } = await execOp(pg, env, base, op);
    pv.forEach(x => found.push(Object.assign({ i: ops.length - 1, s: sig(x) }, x)));
    const em = [...r.err.matchAll(/ERROR:\s+(.*)/g)].map(m => m[1].trim());
    op.rejected = em.filter(m => /^HH86_/.test(m));
    // Giao dịch nhiều lệnh: lệnh đầu bị từ chối (HH86_) thì các lệnh sau báo "giao dịch đã hủy": không phải lỗi lạ.
    em.filter(m => !/^HH86_/.test(m) && !/^current transaction is aborted/.test(m)).forEach(m => errs.push({ i: ops.length - 1, m }));
    (await check(pg, env, base)).forEach(x => found.push(Object.assign({ i: ops.length - 1, s: sig(x) }, x)));
    if (pg.kho) (await pg.kho.kiem(env.id("C"))).forEach(x => found.push(Object.assign({ i: ops.length - 1, s: x.r }, x)));
  }
  // 27/12/2026 (HH86_NN_TONG=1): cuối chuỗi so tổng nợ, báo cáo kỳ của máy chủ với app, xem tong_doi.cjs. Có kho thì chỉ chạy trên cơ sở dữ liệu có kho.
  if (pg.tong) (await require("./tong_doi.cjs").so(pg.kho ? pg.kho.k : pg, seed, pg.tong)).forEach(x => found.push(Object.assign({ i: ops.length - 1, s: sig(x) }, x)));
  return { ops, found, errs, bp };
}
// Rút gọn: bỏ từng thao tác, chạy lại trên khách mới; còn vỡ đúng quy tắc đó thì giữ bản bỏ.
async function shrink(pg, ops, s, bp) {
  let cur = ops.slice();
  for (let changed = true; changed;) {
    changed = false;
    for (let j = cur.length - 1; j >= 0; j--) {
      const cand = cur.slice(0, j).concat(cur.slice(j + 1));
      const r = await runOps(pg, cand, { bp, stopAt: s });
      if (r.found.some(x => x.s === s)) { cur = cand; changed = true; }
    }
  }
  const r = await runOps(pg, cur, { bp, stopAt: s });
  const hit = r.found.find(x => x.s === s);
  return { ops: cur, hit, ok: !!hit };
}

// ---------- tiến trình con ----------
async function worker(db, n, seed0, outFile) {
  const pg = new PG(db), res = { seqs: 0, steps: 0, rejected: 0, sigs: {}, errs: {}, ops: {} };
  pg.pg2 = new PG(db);          // phiên thứ hai cho thao tác đồng thời
  // Bước 2 kho (22/12/2026): thêm cơ sở dữ liệu song song có kho (tên thêm "_k"), xem kho_doi.cjs.
  const kk = [], so = { lech: [], lenh: 0, thang: 0, ma: new Map(), batHet: false, ncc: [null], nccDon: {} };
  if (process.env.HH86_NN_KHO) { const { noi, Kho } = require("./kho_doi.cjs"); kk.push(new PG(db + "_k"), new PG(db + "_k"));
    noi(pg, kk[0], so); noi(pg.pg2, kk[1], so); pg.kho = new Kho(kk[0], so); pg.kho.app = pg; }
  if (process.env.HH86_NN_TONG) pg.tong = {};
  for (let i = 0; i < n; i++) {
    const seed = seed0 + i, g = await genSeq(pg, seed);
    g.ops.forEach(o => { const k = o.t + "/" + o.role, x = (res.ops[k] = res.ops[k] || [0, 0, {}]); x[0]++;
      if (o.rejected && o.rejected.length) { x[1]++; o.rejected.forEach(m => { x[2][m] = (x[2][m] || 0) + 1; }); } });
    res.seqs++; res.steps += g.ops.length; res.rejected += g.ops.filter(o => o.rejected && o.rejected.length).length;
    g.errs.forEach(e => { const k = e.m.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#"); (res.errs[k] = res.errs[k] || { n: 0, seed, op: g.ops[e.i].desc }).n++; });
    const seen = new Set();
    for (const x of g.found) {
      if (seen.has(x.s)) continue; seen.add(x.s);
      const S = (res.sigs[x.s] = res.sigs[x.s] || { n: 0, r: x.r, d: x.d, seed, min: null });
      S.n++;
      if (pg.kho && !S.vd) S.vd = g.ops.slice(0, x.i + 1).map(o => o.desc);   // có kho thì không rút gọn, ghi cả chuỗi
      if (/^R2[2-5]/.test(x.r)) { S.vd = S.vd || [x.d]; continue; }   // so ở cuối chuỗi trên mọi khách: không rút gọn được theo một khách
      if (!pg.kho && !S.min && (S.tries || 0) < 2) {
        S.tries = (S.tries || 0) + 1;
        const m = await shrink(pg, g.ops.slice(0, x.i + 1), x.s, g.bp);
        if (m.ok) S.min = { bp: g.bp, ops: m.ops.map(o => o.desc), sql: m.ops.map(o => o.sql || JSON.stringify(o.conc)), d: m.hit.d, at: m.hit.i + 1 };
      }
    }
    if ((i + 1) % 25 === 0) fs.writeFileSync(outFile, JSON.stringify(res));
  }
  if (pg.kho) res.kho = Object.assign({ "câu trả lời đã so": so.lenh, "giao thẳng": so.thang }, pg.kho.dem);
  if (pg.tong) res.tong = pg.tong;
  fs.writeFileSync(outFile, JSON.stringify(res));
  kk.forEach(x => x.end()); pg.pg2.end(); pg.end();
}

if (process.argv[2] === "worker") {
  const [, , , db, n, seed, out] = process.argv;
  worker(db, Number(n), Number(seed), out).then(() => process.exit(0), e => { console.error(e); process.exit(1); });
} else {
  // Tiến trình chính: chia việc cho các CSDL tạm đã dựng sẵn (chay.sh truyền tên), gộp kết quả.
  const [n, dbs, seed, outDir] = [Number(process.argv[2]), process.argv[3].split(","), Number(process.argv[4]), process.argv[5]];
  Promise.all(dbs.map((db, w) => new Promise(res => {
    const out = path.join(outDir, `kq_${w}.json`);
    const cp = fork(__filename, ["worker", db, String(n), String(seed + w * 1000000), out], { stdio: "inherit" });
    cp.on("exit", () => res(out));
  }))).then(files => {
    const all = { seqs: 0, steps: 0, rejected: 0, sigs: {}, errs: {}, ops: {} };
    files.forEach(f => { if (!fs.existsSync(f)) return; const r = JSON.parse(fs.readFileSync(f, "utf8"));
      if (r.kho) { all.kho = all.kho || {}; Object.entries(r.kho).forEach(([k, x]) => { all.kho[k] = (all.kho[k] || 0) + x; }); }
      if (r.tong) { all.tong = all.tong || {}; Object.entries(r.tong).forEach(([k, x]) => { all.tong[k] = k === "lam_tron_max" ? Math.max(all.tong[k] || 0, x) : (all.tong[k] || 0) + x; }); }
      all.seqs += r.seqs; all.steps += r.steps; all.rejected += r.rejected;
      Object.entries(r.sigs).forEach(([k, s]) => { const A = all.sigs[k]; if (!A) all.sigs[k] = s; else { A.n += s.n; if (!A.min || (s.min && s.min.ops.length < A.min.ops.length)) A.min = s.min || A.min; } });
      Object.entries(r.ops || {}).forEach(([k, x]) => { const A = (all.ops[k] = all.ops[k] || [0, 0, {}]); A[0] += x[0]; A[1] += x[1];
        Object.entries(x[2]).forEach(([m, c]) => { A[2][m] = (A[2][m] || 0) + c; }); });
      Object.entries(r.errs).forEach(([k, e]) => { if (!all.errs[k]) all.errs[k] = e; else all.errs[k].n += e.n; }); });
    fs.writeFileSync(path.join(outDir, "ket_qua.json"), JSON.stringify(all, null, 1));
    console.log(`Chuỗi: ${all.seqs}, bước: ${all.steps}, bước bị máy chủ từ chối đúng quy tắc: ${all.rejected}`);
    console.log(`Kiểu vỡ quy tắc: ${Object.keys(all.sigs).length}; lỗi lạ (không phải HH86_): ${Object.keys(all.errs).length}`);
    Object.entries(all.ops).sort().forEach(([k, x]) => console.log(`  thao tác ${k}: ${x[0]} lần, bị từ chối ${x[1]} ${JSON.stringify(x[2])}`));
    if (all.kho) { console.log("  có kho và không kho: " + JSON.stringify(all.kho));
      const cham = c => Object.entries(all.kho).filter(([k]) => k.startsWith(c) && !k.endsWith("bị chặn")).reduce((x, [, n]) => x + n, 0), a = cham("CHẠM tách kg từng xưởng"), b = cham("CHẠM chốt hàng đã trả xưởng"), c = cham("CHẠM chuyển kg ngược lại giữa hai xưởng"), d = cham("CHẠM một xưởng về 0 rồi thêm kg"), g = cham("CHẠM chuyển kg ở đơn có chiết khấu");
      console.log(`  Số lần chạm: tách kg từng xưởng ${a}; chốt hàng đã trả xưởng ${b}; chuyển kg ngược lại ${c}; một xưởng về 0 rồi thêm kg ${d}; chuyển kg ở đơn có chiết khấu ${g}`);
      // Antigravity soát 6d8caa8 (25/12/2026): bốn chỗ mới cũng phải được chạm tới. Bỏ lần giao thẳng khi đơn còn Đã giao thì luôn phải bị chặn, nên đếm lần bị chặn.
      const moi = { "bỏ lần giao thẳng sau khi khách trả hàng": Object.entries(all.kho).filter(([k]) => k.startsWith("CHẠM bỏ lần giao thẳng")).reduce((x, [, n]) => x + n, 0), "quên ghi, đơn toàn hàng giao thẳng, lấy từ kho": cham("CHẠM quên ghi: lấy từ kho, đơn toàn"),
        "quên ghi, đơn toàn hàng giao thẳng, xưởng giao": cham("CHẠM quên ghi: xưởng giao, đơn toàn"), "quên ghi, đơn lẫn hai nguồn": cham("CHẠM quên ghi: lấy từ kho, đơn lẫn") && cham("CHẠM quên ghi: xưởng giao, đơn lẫn"), "sửa lại từng nơi": cham("CHẠM quên ghi: sửa từng nơi"),
        "đơn giao trước khi bật kho, khách trả hàng": cham("CHẠM đơn giao trước khi bật kho") };
      console.log("  Số lần chạm (Antigravity): " + Object.entries(moi).map(([k, n]) => `${k} ${n}`).join("; "));
      if (all.seqs >= 100 && !(a && b && c && d && g && Object.values(moi).every(Boolean))) { console.log("KHÔNG ĐẠT: có chỗ không chuỗi nào chạm tới, kết quả không chứng minh được gì cho chỗ đó"); process.exitCode = 4; } }
    if (all.tong) { console.log("  Tổng máy chủ so với app: " + JSON.stringify(all.tong));
      Object.entries(all.sigs).filter(([k]) => /^R2[2-5]/.test(k)).forEach(([k, s]) => console.log(`    ví dụ ${k}: hạt ${s.seed}: ${String(s.d).slice(0, 700)}`)); }
    if (all.kho) Object.entries(all.sigs).forEach(([k, s]) => console.log(`    ví dụ ${k}: hạt ${s.seed}: ${String(s.d).slice(0, 700)}`));
    Object.entries(all.sigs).forEach(([k, s]) => console.log(`- [${s.n} chuỗi] ${k}${s.min ? ` (tối thiểu ${s.min.ops.length} bước)` : " (chưa rút gọn được)"}`));
    Object.entries(all.errs).forEach(([k, e]) => console.log(`- LỖI LẠ [${e.n}] ${k} · ví dụ: ${e.op}`));
    // Một luồng chết giữa chừng thì không được báo là sạch.
    if (all.seqs !== Number(n) * dbs.length) { console.error(`KHÔNG ĐỦ CHUỖI: chạy được ${all.seqs}/${Number(n) * dbs.length}`); process.exit(1); }
    // 23/12/2026: có vi phạm hoặc lỗi lạ thì mã thoát khác 0, để vòng lặp chạy nhiều lượt không tưởng nhầm là sạch.
    process.exit(Object.keys(all.sigs).length || Object.keys(all.errs).length ? 3 : process.exitCode || 0);   // 4: có chỗ không chuỗi nào chạm tới
  });
}
