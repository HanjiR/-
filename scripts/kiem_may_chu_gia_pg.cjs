// Đối chiếu máy chủ giả (may_chu_gia.cjs) với máy chủ thật chạy trên PostgreSQL TẠM (Codex soát ae40cd8..f9b676b, R05–R07, 20/12/2026).
// R05: gửi lại cùng mã lần gửi của điều chỉnh đơn với từng trường đổi (mã hàng, đơn giá, số lượng, tiền hàng, lý do, dòng, loại):
//      máy chủ giả phải trả đúng như chốt a0_base_check thật (DONE khi giống hệt, CONFLICT khi khác).
// R06: tiền hàng của điều chỉnh (goods_change) máy chủ giả tính phải BẰNG máy chủ thật: chiết khấu 25 %, 100 %, nửa đồng âm,
//      nhiều lần điều chỉnh trên một dòng, thêm sau khi giảm giá, giao nhầm.
// R07: đường giả lập 504 ghi muộn đi qua đủ các chốt như đường thường (số gốc, mã lần gửi, đơn trùng, tính tiền dòng) và
//      lần ghi sau chờ giao dịch ghi muộn xong rồi mới kiểm (như khóa dòng đơn của máy chủ thật).
// Chạy qua kiem_may_chu_gia_pg.sh (dựng cụm PostgreSQL tạm, đặt PG_PSQL). Không có PG_PSQL thì chỉ chạy phần R07 (không cần PostgreSQL).
// MCG=<đường dẫn> để chạy với một bản máy chủ giả khác (ví dụ bản cũ, phải KHÔNG ĐẠT). Chỉ dữ liệu giả.
"use strict";
const path = require("path");
const { execFileSync } = require("child_process");
const gia = require(process.env.MCG ? path.resolve(process.env.MCG) : "./may_chu_gia.cjs");
const PSQL = process.env.PG_PSQL ? JSON.parse(process.env.PG_PSQL) : null;   // ["sudo","-u","postgres","psql",...]
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log("KHÔNG ĐẠT:", name, detail !== undefined ? JSON.stringify(detail) : ""); } };
const OWNER = "00000000-0000-0000-0000-00000000000a";
function sql(q) {
  return execFileSync(PSQL[0], PSQL.slice(1).concat(["-X", "-q", "-tA", "-v", "ON_ERROR_STOP=1"]), { input: `set request.jwt.claim.sub = '${OWNER}';\n` + q, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
// Lệnh ghi có thể bị chốt từ chối: trả "OK" hoặc mã lỗi (HH86_...).
function sqlTry(q) {
  try { sql(q); return "OK"; } catch (e) { const m = String(e.stderr || e.message).match(/HH86_[A-Z_]+/); return m ? m[0] : String(e.stderr || e.message).split("\n")[0]; }
}
async function call(m, method, pathq, body) {
  const u = new URL("https://mock.supabase.co/rest/v1/" + pathq);
  let res;
  const rt = { fulfill: r => { res = r; } };
  const req = { method: () => method, headers: () => ({ accept: "application/json" }), postDataJSON: () => body };
  await m.handle(rt, req, u);
  return { status: res.status || 200, json: res.json, msg: res.json && res.json.message };
}
const lit = v => v === null || v === undefined ? "null" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
let seq = 0;
const uid = p => `${p}${String(++seq).padStart(7, "0")}-0000-4000-8000-000000000000`.slice(0, 36);

// Một ca: đơn đã giao (dòng, chiết khấu), các điều chỉnh đã duyệt lần lượt, rồi điều chỉnh thử. Trả tiền hàng từng điều chỉnh ở PG và máy chủ giả.
async function goodsCase(c) {
  const cid = uid("c"), oid = uid("d"), lids = c.lines.map(() => uid("e"));
  const mk = a => Object.assign({ id: uid("f"), order_line_id: lids[a.line || 0], status: "approved", reason: "Điều chỉnh (giả)" }, a.row), tung = c.adj.map(mk), gui = (c.gui || []).map(mk), adjRows = tung.concat(gui);
  const cot = "insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, goods_change, reason, status) values ", gt = a => `('${a.id}', '${a.order_line_id}', '${a.kind}', ${lit(a.sku)}, ${lit(a.unit_price)}, ${lit(a.qty_change)}, ${lit(a.goods_change)}, ${lit(a.reason)}, 'approved')`;
  // Máy chủ thật.
  sql(`select nn.khach('${cid}', 0);
insert into public.orders (id, customer_id, status, delivery_on${c.discount ? ", discount_total" : ""}) values ('${oid}', '${cid}', 'draft', private.vn_today()${c.discount ? ", " + c.discount : ""});
${c.lines.map((l, i) => `insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${lids[i]}', '${oid}', '${l.sku || "T-1"}', ${l.qty}, ${l.price}, 'manual');`).join("\n")}
update public.orders set status = 'confirmed' where id = '${oid}';
update public.orders set status = 'delivered' where id = '${oid}';
${tung.map(a => cot + gt(a) + ";").join("\n")}${gui.length ? cot + gui.map(gt).join(", ") + ";" : ""}`);
  const pgMap = JSON.parse(sql(`select coalesce(json_object_agg(id, goods_change), '{}') from public.order_adjustments where id in (${adjRows.map(a => `'${a.id}'`).join(",")});`));
  const o = JSON.parse(sql(`select row_to_json(o) from public.orders o where id = '${oid}';`));
  const ls = JSON.parse(sql(`select json_agg(row_to_json(l)) from public.order_lines l where order_id = '${oid}';`));
  // Máy chủ giả: cùng đơn, dòng như máy chủ thật trả; các điều chỉnh gửi lần lượt qua máy chủ giả.
  const m = gia({ settings: [{ id: 1 }], products: [{ sku: "T-1", name: "T-1", base_unit: "kg", is_active: true }, { sku: "T-2", name: "T-2", base_unit: "kg", is_active: true }],
    orders: [o], order_lines: ls, order_adjustments: [] });
  const sach = a => { const body = Object.assign({}, a); Object.keys(body).forEach(k => body[k] === undefined && delete body[k]); return body; };
  for (const a of tung) await call(m, "POST", "order_adjustments?select=id", sach(a));
  if (gui.length) await call(m, "POST", "order_adjustments?select=id", gui.map(sach));
  const mock = Object.fromEntries(m.db.order_adjustments.map(a => [a.id, Number(a.goods_change)]));
  return adjRows.map(a => ({ id: a.id, kind: a.kind, qty: a.qty_change, pg: Number(pgMap[a.id]), mock: mock[a.id] }));
}

async function r06() {
  const CASES = [
    { name: "chiết khấu 25 %: 2 kg × 200.000, chiết khấu 100.000, Sửa ghi sai +1 kg", lines: [{ qty: 2, price: 200000 }], discount: 100000,
      adj: [{ row: { kind: "entry_fix", sku: "T-1", unit_price: 200000, qty_change: 1 } }], want: [150000] },
    { name: "chiết khấu 100 %: 2 kg × 50.000, chiết khấu 100.000, Sửa ghi sai +1 kg", lines: [{ qty: 2, price: 50000 }], discount: 100000,
      adj: [{ row: { kind: "entry_fix", sku: "T-1", unit_price: 50000, qty_change: 1 } }], want: [0] },
    { name: "nửa đồng âm (giao thiếu): 1 kg × 200.001, thiếu 0,5 kg", lines: [{ qty: 1, price: 200001 }],
      adj: [{ row: { kind: "short", sku: "T-1", unit_price: 200001, qty_change: -0.5 } }] },
    { name: "nửa đồng âm (Sửa ghi sai): 1 kg × 200.001, bớt 0,5 kg", lines: [{ qty: 1, price: 200001 }],
      adj: [{ row: { kind: "entry_fix", sku: "T-1", unit_price: 200001, qty_change: -0.5 } }] },
    { name: "nửa đồng âm có chiết khấu: 3 kg × 100.001, chiết khấu 50.001, bớt 0,5 kg rồi 0,3 kg", lines: [{ qty: 3, price: 100001 }], discount: 50001,
      adj: [{ row: { kind: "short", sku: "T-1", unit_price: 100001, qty_change: -0.5 } }, { row: { kind: "entry_fix", sku: "T-1", unit_price: 100001, qty_change: -0.3 } }] },
    { name: "nhiều lần trên một dòng: 3 kg × 100.001, chiết khấu 30.000; +0,5; −1; +0,25; −0,7", lines: [{ qty: 3, price: 100001 }], discount: 30000,
      adj: [{ row: { kind: "entry_fix", sku: "T-1", unit_price: 100001, qty_change: 0.5 } }, { row: { kind: "short", sku: "T-1", unit_price: 100001, qty_change: -1 } },
            { row: { kind: "entry_fix", sku: "T-1", unit_price: 100001, qty_change: 0.25 } }, { row: { kind: "entry_fix", sku: "T-1", unit_price: 100001, qty_change: -0.7 } }] },
    { name: "thêm sau khi giảm giá: 2 kg × 100.000, đổi giá −20.000, Sửa ghi sai +1 kg, rồi bớt 0,5 kg", lines: [{ qty: 2, price: 100000 }],
      adj: [{ row: { kind: "price_change", goods_change: -20000 } }, { row: { kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: 1 } },
            { row: { kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: -0.5 } }] },
    { name: "thêm rồi bớt quá phần thêm: 2 kg × 100.001, chiết khấu 40.000, +1 kg rồi bớt 1,5 kg", lines: [{ qty: 2, price: 100001 }], discount: 40000,
      adj: [{ row: { kind: "entry_fix", sku: "T-1", unit_price: 100001, qty_change: 1 } }, { row: { kind: "entry_fix", sku: "T-1", unit_price: 100001, qty_change: -1.5 } }] },
    { name: "giao nhầm có chiết khấu: 2 kg T-1 × 100.001, chiết khấu 33.333; −1 kg T-1, +1 kg T-2 × 120.000", lines: [{ qty: 2, price: 100001 }], discount: 33333,
      adj: [{ row: { kind: "wrong_item", sku: null, unit_price: null, qty_change: -1 } }, { row: { kind: "wrong_item", sku: "T-2", unit_price: 120000, qty_change: 1 } }] },
    { name: "hai dòng, chiết khấu phân bổ: 1 kg × 99.999 và 3 kg × 33.333, chiết khấu 12.345; +0,5 kg dòng 2", lines: [{ qty: 1, price: 99999 }, { qty: 3, price: 33333 }], discount: 12345,
      adj: [{ line: 1, row: { kind: "entry_fix", sku: "T-1", unit_price: 33333, qty_change: 0.5 } }] },
    // Cách 1 (chủ DUYỆT 24/12/2026): thêm rồi bớt về đúng số cũ; gui: cả lần gửi trong một lệnh, chuyển kg giữa hai dòng thì tiền thêm = tiền bớt.
    { name: "hàng giao nhầm, chiết khấu 200.000: +0,5 rồi −0,5", lines: [{ qty: 5, price: 400000 }], discount: 200000,
      adj: [{ row: { kind: "wrong_item", sku: null, unit_price: null, qty_change: -1 } }, { row: { kind: "wrong_item", sku: "T-2", unit_price: 450000, qty_change: 1 } },
            { row: { kind: "entry_fix", sku: "T-2", unit_price: 450000, qty_change: 0.5 } }, { row: { kind: "entry_fix", sku: "T-2", unit_price: 450000, qty_change: -0.5 } }],
      want: [-360000, 450000, 225000, -225000] },
    { name: "giảm giá 50.000 rồi thêm 2 kg, bớt hết, thêm lại", lines: [{ qty: 10, price: 100000 }],
      adj: [{ row: { kind: "price_change", goods_change: -50000 } }, { row: { kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: 2 } },
            { row: { kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: -12 } }, { row: { kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: 10 } }],
      want: [-50000, 190000, -1140000, 950000] },
    { name: "chuyển 1,5 kg sang dòng khác cùng giá, giá thực khác nhau, thêm 0,333 kg", lines: [{ qty: 4, price: 100000 }, { qty: 4, price: 100000 }], discount: 80000,
      adj: [{ row: { kind: "price_change", goods_change: -60001 } }],
      gui: [{ row: { kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: -1.5 } }, { line: 1, row: { kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: 1.833 } }],
      want: [-60001, -112500, 112500 + 29970] },
  ];
  for (const c of CASES) {
    const r = await goodsCase(c);
    ok(`R06 ${c.name}: tiền hàng máy chủ giả = máy chủ thật`, r.every(x => x.pg === x.mock), r.map(x => ({ kind: x.kind, qty: x.qty, pg: x.pg, mock: x.mock })));
    if (c.want) ok(`R06 ${c.name}: đúng số mong đợi`, r.map(x => x.pg).join() === c.want.join(), r.map(x => x.pg));
  }
}

async function r05() {
  // Lần gửi đầu: Sửa ghi sai +1 kg (có mã lần gửi, số gốc đúng). Gửi lại cùng mã với từng trường đổi.
  const cid = uid("c"), oid = uid("d"), l1 = uid("e"), l2 = uid("e"), req = uid("a");
  sql(`select nn.khach('${cid}', 0);
insert into public.orders (id, customer_id, status, shipping_payer, delivery_on) values ('${oid}', '${cid}', 'draft', 'shop', private.vn_today());
insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values ('${l1}', '${oid}', 'T-1', 2, 100000, 'manual'), ('${l2}', '${oid}', 'T-2', 1, 120000, 'manual');
update public.orders set status = 'confirmed' where id = '${oid}';
update public.orders set status = 'delivered' where id = '${oid}';`);
  const o = JSON.parse(sql(`select row_to_json(o) from public.orders o where id = '${oid}';`));
  const ls = JSON.parse(sql(`select json_agg(row_to_json(l)) from public.order_lines l where order_id = '${oid}';`));
  const m = gia({ settings: [{ id: 1 }], products: [{ sku: "T-1", name: "T-1", base_unit: "kg", is_active: true }, { sku: "T-2", name: "T-2", base_unit: "kg", is_active: true }],
    orders: [o], order_lines: ls, order_adjustments: [] });
  const base = { req_id: req, order_line_id: l1, kind: "entry_fix", sku: "T-1", unit_price: 100000, qty_change: 1, reason: "Ghi thiếu (giả)", status: "approved", base_qty: 2, base_goods: 200000 };
  const ins = r => `insert into public.order_adjustments (req_id, order_line_id, kind, sku, unit_price, qty_change, goods_change, reason, status, base_qty, base_goods) values (${[r.req_id, r.order_line_id, r.kind, r.sku, r.unit_price, r.qty_change, r.goods_change, r.reason, r.status, r.base_qty, r.base_goods].map(lit).join(", ")});`;
  const first = sqlTry(ins(base)), firstM = await call(m, "POST", "order_adjustments?select=id", Object.assign({}, base));
  ok("R05 lần gửi đầu ghi được ở cả hai", first === "OK" && firstM.status === 201, [first, firstM.msg]);
  const pgGoods = Number(sql(`select goods_change from public.order_adjustments where req_id = '${req}';`));
  const VAR = [
    ["giống hệt", {}, "HH86_REQ_ID_DONE"],
    ["lý do thêm khoảng trắng", { reason: "  Ghi thiếu (giả) " }, "HH86_REQ_ID_DONE"],
    ["không gửi mã hàng, đơn giá (máy chủ điền)", { sku: null, unit_price: null }, "HH86_REQ_ID_DONE"],
    ["gửi tiền hàng đúng số đã ghi", { goods_change: pgGoods }, "HH86_REQ_ID_DONE"],
    ["đổi mã hàng", { sku: "T-2" }, "HH86_REQ_ID_CONFLICT"],
    ["đổi đơn giá", { unit_price: 100001 }, "HH86_REQ_ID_CONFLICT"],
    ["đổi số lượng", { qty_change: 1.5 }, "HH86_REQ_ID_CONFLICT"],
    ["đổi tiền hàng", { goods_change: pgGoods + 1 }, "HH86_REQ_ID_CONFLICT"],
    ["đổi lý do", { reason: "Ghi thiếu khác (giả)" }, "HH86_REQ_ID_CONFLICT"],
    ["bỏ lý do", { reason: null }, "HH86_REQ_ID_CONFLICT"],
    ["đổi dòng", { order_line_id: l2 }, "HH86_REQ_ID_CONFLICT"],
    ["đổi loại", { kind: "short", qty_change: -1 }, "HH86_REQ_ID_CONFLICT"],
  ];
  for (const [name, ch, want] of VAR) {
    const r = Object.assign({}, base, ch);
    const p = sqlTry(ins(r));
    const mm = await call(m, "POST", "order_adjustments?select=id", Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)));
    ok(`R05 gửi lại cùng mã, ${name}: máy chủ thật ${want}`, p === want, p);
    ok(`R05 gửi lại cùng mã, ${name}: máy chủ giả trả như máy chủ thật`, mm.msg === p, { pg: p, mock: mm.msg || mm.status });
  }
  ok("R05 máy chủ giả không ghi thêm dòng nào sau các lần gửi lại", m.db.order_adjustments.length === 1, m.db.order_adjustments.length);
  // R08 (Codex soát 59e8932, 27/12/2026): số đã xem của điều chỉnh (lần giao, mọi điều chỉnh) và đơn giá trong số gốc của dòng.
  const id0 = sql(`select id from public.order_adjustments where req_id = '${req}';`); m.db.order_adjustments[0].id = id0;
  const xem = { giao: o.delivered_at, lich: [id0 + ":approved"] }, cu = new Date(Date.parse(o.delivered_at) - 1000).toISOString();
  const insG = (r, g) => ins(r).replace("base_goods) values", "base_goods, so_goc) values").replace(/\);?\s*$/, `, ${lit(JSON.stringify(g))});`);
  for (const [name, ch, g, want] of [["lần giao cũ", {}, { ...xem, giao: cu }, "HH86_DU_LIEU_DA_DOI"], ["thiếu một điều chỉnh", {}, { ...xem, lich: [] }, "HH86_DU_LIEU_DA_DOI"], ["trạng thái cũ", {}, { ...xem, lich: [id0 + ":pending"] }, "HH86_DU_LIEU_DA_DOI"],
    ["khóa lạ", {}, { la: 1 }, "HH86_BAD_INPUT"], ["trống", {}, {}, "HH86_BAD_INPUT"], ["mã đã ghi, số đã xem cũ: kiểm mã trước", { req_id: req, base_qty: 2, base_goods: 200000 }, { ...xem, giao: cu }, "HH86_REQ_ID_DONE"], ["đúng", {}, xem, "OK"]]) {
    const r = Object.assign({}, base, { req_id: uid("a"), base_qty: 3, base_goods: 300000 }, ch), p = sqlTry(insG(r, g)), mm = await call(m, "POST", "order_adjustments?select=id", Object.assign({ so_goc: g }, r));
    ok(`R08 số đã xem, ${name}: máy chủ thật ${want}`, p === want, p); ok(`R08 số đã xem, ${name}: máy chủ giả như máy chủ thật`, (mm.msg || (mm.status === 201 ? "OK" : mm.status)) === p, { pg: p, mock: mm.msg || mm.status });
  }
  const dong = gia1 => ({ dong: [{ id: l1, sku: "T-1", qty: 4, goods: 400000, ...gia1 }, { id: l2, sku: "T-2", qty: 1, goods: 120000 }] });
  for (const [name, g, want] of [["đơn giá cũ", dong({ unit_price: 99999 }), "HH86_DU_LIEU_DA_DOI"], ["không gửi đơn giá", dong({}), "OK"], ["đơn giá đúng", dong({ unit_price: 100000 }), "OK"], ["lần giao cũ", { giao: cu }, "HH86_DU_LIEU_DA_DOI"], ["đúng lần giao", { giao: o.delivered_at }, "OK"]]) {
    const p = sqlTry(`update public.orders set shipping_cost = 0, so_goc = ${lit(JSON.stringify(g))} where id = '${oid}';`), mm = await call(m, "PATCH", `orders?id=eq.${oid}&select=id`, { shipping_cost: 0, so_goc: g });
    ok(`R08 số gốc của đơn, ${name}: máy chủ thật ${want}`, p === want, p); ok(`R08 số gốc của đơn, ${name}: máy chủ giả như máy chủ thật`, (mm.msg || (mm.status === 200 ? "OK" : mm.status)) === p, { pg: p, mock: mm.msg || mm.status });
  }
  // R09 (27/12/2026): cước gửi/hoàn giống hệt trong 30 phút.
  const c1 = uid("a"), c2 = uid("a"), cuoc = (id, them) => Object.assign({ order_id: oid, payer_case: "shop_billed", amount: 30000, method: "cash", req_id: id }, them), khach = { payer_case: "customer_paid", amount: null, method: null };
  for (const [name, r, want] of [["lần đầu", cuoc(c1), "OK"], ["mã khác, giống hệt", cuoc(c2), "HH86_NGHI_TRUNG"], ["gửi lại mã đã ghi", cuoc(c1), "HH86_REQ_ID_DONE"], ["vẫn ghi", cuoc(c2, { dup_ok: true }), "OK"], ["khác số tiền", cuoc(uid("a"), { amount: 31000 }), "OK"],
    ["khác trường hợp", cuoc(uid("a"), { payer_case: "shop_absorbed" }), "OK"], ["khách tự trả", cuoc(uid("a"), khach), "OK"], ["khách tự trả lần hai", cuoc(uid("a"), khach), "OK"]]) {
    const ks = Object.keys(r), p = sqlTry(`insert into public.return_shippings (${ks.join(", ")}) values (${ks.map(k => r[k] === null ? "null" : lit(String(r[k]))).join(", ")});`), mm = await call(m, "POST", "return_shippings?select=id", r);
    ok(`R09 cước, ${name}: máy chủ thật ${want}`, p === want, p); ok(`R09 cước, ${name}: máy chủ giả như máy chủ thật`, (mm.msg || (mm.status === 201 ? "OK" : mm.status)) === p, { pg: p, mock: mm.msg || mm.status });
  }
}

// R07: chỉ máy chủ giả (hành vi đúng là hành vi của đường thường / máy chủ thật đã thử ở các bộ SQL).
async function r07() {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const T0 = () => ({ settings: [{ id: 1 }], products: [{ sku: "S1", name: "S1", base_unit: "kg", is_active: true }],
    orders: [{ id: "O1", customer_id: "C1", status: "delivered", discount_total: 0, goods_total: 200000, surcharge_total: 0, grand_total: 200000 }],
    order_lines: [{ id: "L1", order_id: "O1", sku: "S1", unit: "kg", qty_ordered: 2, unit_price: 100000, line_amount: 200000, removed_at: null }], order_adjustments: [] });
  const adj = (req, q, bq, bg) => ({ req_id: req, order_line_id: "L1", kind: "entry_fix", sku: "S1", unit_price: 100000, qty_change: q, reason: "Sửa (giả)", status: "approved", base_qty: bq, base_goods: bg });
  // a) Ghi muộn có số gốc cũ: đường thường từ chối (HH86_DU_LIEU_DA_DOI) thì ghi muộn cũng không được ghi.
  {
    const m = gia(T0(), { late: (mt, tbl, b) => tbl === "order_adjustments" && b.req_id === "R-late" ? 30 : 0 });
    await call(m, "POST", "order_adjustments", adj("R-a", 1, 2, 200000));
    const r = await call(m, "POST", "order_adjustments", adj("R-late", 1, 2, 200000));   // số gốc đã cũ (đã thành 3 kg)
    await wait(80);
    ok("R07 a) ghi muộn: trả 504 ngay", r.status === 504, r.status);
    ok("R07 a) ghi muộn với số gốc cũ: không ghi (như đường thường)", !m.db.order_adjustments.some(x => x.req_id === "R-late"), m.db.order_adjustments.map(x => x.req_id));
  }
  // b) Ghi muộn gửi lại cùng mã với nội dung khác: không ghi dòng thứ hai.
  {
    const m = gia(T0(), { late: (mt, tbl, b) => tbl === "order_adjustments" && b.qty_change === 2 ? 30 : 0 });
    await call(m, "POST", "order_adjustments", adj("R-b", 1, 2, 200000));
    await call(m, "POST", "order_adjustments", Object.assign(adj("R-b", 2, 2, 200000), { req_id: "R-b" }));
    await wait(80);
    ok("R07 b) ghi muộn trùng mã, khác nội dung: không ghi thêm", m.db.order_adjustments.length === 1, m.db.order_adjustments.map(x => [x.req_id, x.qty_change]));
  }
  // c) Ghi muộn tính tiền như đường thường: tiền hàng của điều chỉnh, thành tiền của dòng đơn.
  {
    const T = T0(); T.orders[0].discount_total = 50000;   // chiết khấu 25 %
    const m = gia(T, { late: (mt, tbl) => tbl === "order_adjustments" || tbl === "order_lines" ? 30 : 0 });
    await call(m, "POST", "order_adjustments", adj("R-c", 1, 2, 200000));
    await call(m, "POST", "order_lines", { id: "L9", order_id: "O1", sku: "S1", unit: "kg", qty_ordered: 1.5, unit_price: 100001 });
    await wait(80);
    const a = m.db.order_adjustments.find(x => x.req_id === "R-c"), l = m.db.order_lines.find(x => x.id === "L9");
    ok("R07 c) ghi muộn điều chỉnh: tiền hàng trừ chiết khấu phân bổ (75.000)", a && Number(a.goods_change) === 75000, a && a.goods_change);
    ok("R07 c) ghi muộn dòng đơn: thành tiền tính như đường thường (150.002)", l && Number(l.line_amount) === 150002, l && l.line_amount);
  }
  // d) Đơn trùng: ghi muộn dòng hàng của đơn nháp trùng đơn khác trong 30 phút bị chốt đơn trùng từ chối như đường thường.
  {
    const now = new Date().toISOString();
    const T = { settings: [{ id: 1 }], orders: [
      { id: "OA", customer_id: "C1", status: "confirmed", discount_total: 0, created_at: now, req_id: "Q-A", dup_ok: false },
      { id: "OB", customer_id: "C1", status: "draft", discount_total: 0, created_at: now, req_id: "Q-B", dup_ok: false }],
      order_lines: [{ id: "LA", order_id: "OA", sku: "S1", qty_ordered: 1, unit_price: 100000, line_amount: 100000, removed_at: null }] };
    const m = gia(T, { late: (mt, tbl) => tbl === "order_lines" ? 30 : 0 });
    await call(m, "POST", "order_lines", [{ id: "LB", order_id: "OB", sku: "S1", qty_ordered: 1, unit_price: 100000, line_amount: null }]);
    await wait(80);
    ok("R07 d) ghi muộn dòng hàng của đơn trùng: không ghi (chốt đơn trùng)", !m.db.order_lines.some(x => x.id === "LB"), m.db.order_lines.map(x => x.id));
  }
  // e) Lần ghi sau chờ giao dịch ghi muộn xong rồi mới kiểm số gốc (khóa dòng đơn): số gốc mở trước lúc ghi muộn hoàn tất -> từ chối.
  {
    const m = gia(T0(), { late: (mt, tbl, b) => tbl === "order_adjustments" && b.req_id === "R-e1" ? 40 : 0 });
    const r1 = await call(m, "POST", "order_adjustments", adj("R-e1", 1, 2, 200000));
    const r2 = await call(m, "POST", "order_adjustments", adj("R-e2", 1, 2, 200000));
    await wait(80);
    ok("R07 e) lần ghi đầu: 504 (ghi muộn)", r1.status === 504, r1.status);
    ok("R07 e) lần ghi sau cùng số gốc: chờ ghi muộn xong rồi bị từ chối (HH86_DU_LIEU_DA_DOI)", r2.msg === "HH86_DU_LIEU_DA_DOI", r2.msg || r2.status);
    ok("R07 e) dòng chỉ có một điều chỉnh (+1 kg), không cộng hai lần", m.db.order_adjustments.length === 1, m.db.order_adjustments.map(x => x.req_id));
  }
}

(async () => {
  if (PSQL) { await r06(); await r05(); } else console.log("(Không có PG_PSQL: bỏ phần R05, R06 đối chiếu PostgreSQL)");
  await r07();
  console.log(`Máy chủ giả đối chiếu máy chủ thật (R05–R09): ${pass}/${pass + fail} đạt`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
