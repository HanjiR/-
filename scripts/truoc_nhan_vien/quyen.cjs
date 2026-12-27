// Bảng vai trò x quyền, đo bằng cách gọi THẲNG máy chủ PostgreSQL thật (cụm tạm, đủ migration) trong từng vai. Số giả.
// "Mong" lấy từ bảng ở docs/plan.md mục 2 và các mục "trước khi tạo tài khoản nhân viên". Ô "không đạt" là việc còn phải sửa.
// Chạy: BAI=quyen bash scripts/thu_truoc_nhan_vien.sh     (CHI_TIET=1 để in mọi phép thử)
const d = require("./du_lieu.cjs"), { q, thu, VAI, KH, DON, DONG, COC, NODK, CHO } = d;
const TEN = { chu: "Chủ", ketoan: "Kế toán", bhA: "Bán hàng A", bhB: "Bán hàng B", mkt: "Marketing" };
const V = Object.keys(VAI), HANG = [];
// Khách của mình / của người kia, theo vai. Vai không phụ trách ai thì dùng A làm "của mình", B làm "của người kia".
const m = v => v === "bhB" ? "B" : "A", k = v => v === "bhB" ? "A" : "B";
const mong = (chu, ketoan, bh, mkt) => ({ chu, ketoan, bhA: bh, bhB: bh, mkt });
const DUOC = "được", CHAN = "chặn", CHO_ = "chờ duyệt", HOI = "chưa có quy tắc";   // HOI: docs/plan.md chưa nói rõ, ghi lại kết quả thật để chủ quyết, không tính đạt hay không đạt
// Đọc: có dòng là "được", không dòng hoặc bị từ chối là "chặn". Ghi: thêm "chờ duyệt" khi máy chủ để chờ.
const doc = (ten, sql, mg) => ({ ten, mg, chay: async v => { const r = await thu(VAI[v], `select coalesce(json_agg(x), '[]') from (${sql(v)}) x`); return r.ok ? (r.v.length ? DUOC : CHAN) : CHAN + (r.code === "42501" ? "" : " " + r.msg); } });
const ghi = (ten, sql, mg, cho) => ({ ten, mg, chay: async v => { const r = await thu(VAI[v], `with x as (${sql(v)} returning *) select coalesce(json_agg(x), '[]') from x`);
  return !r.ok ? CHAN + " " + (r.code === "42501" ? "(quyền)" : r.msg) : !r.v.length ? CHAN : (cho || (x => x.status === "pending"))(r.v[0]) ? CHO_ : DUOC; } });
const goi = (ten, sql, mg) => ({ ten, mg, chay: async v => { const r = await thu(VAI[v], `select json_build_object('v', to_json(${sql(v)}))`); return !r.ok ? CHAN + " " + (r.code === "42501" ? "(quyền)" : r.msg) : r.v.v === null ? CHAN : DUOC; } });
const quyen = (ten, ...thuLa) => HANG.push({ ten, thuLa });
const CA = mong(DUOC, DUOC, DUOC, CHAN), CK = mong(DUOC, DUOC, CHAN, CHAN), C = mong(DUOC, CHAN, CHAN, CHAN);

quyen("Xem khách mình phụ trách", doc("mở khách của mình", v => `select id from public.customers where id = '${KH[m(v)]}'`, CA));
quyen("Xem khách người khác phụ trách", doc("mở thẳng khách theo mã", v => `select id from public.customers where id = '${KH[k(v)]}'`, CK), doc("lịch sử liên hệ", v => `select id from public.contacts where customer_id = '${KH[k(v)]}'`, CK));
quyen("Marketing: chỉ khách tiềm năng, không công nợ",
  doc("danh sách khách tiềm năng", () => "select * from public.marketing_prospects()", mong(DUOC, CHAN, CHAN, DUOC)),
  doc("có khách đã mua lẫn trong đó", () => "select * from public.marketing_prospects() p where p.code <> 'G-TN'", mong(CHAN, CHAN, CHAN, CHAN)));
quyen("Sửa thông tin xuất hóa đơn", ghi("mã số thuế", v => `update public.customers set tax_code = '0000000000', needs_invoice = true where id = '${KH[m(v)]}'`, CK));
quyen("Xem đơn khách mình phụ trách", doc("đơn", v => `select id from public.orders where id = '${DON[m(v) + "giao"]}'`, CA), doc("dòng đơn", v => `select id from public.order_lines where id = '${DONG[m(v) + "giao"]}'`, CA), goi("phiếu giao", v => `public.hh86_phieu('${DON[m(v) + "giao"]}')`, CA));
quyen("Xem đơn khách người khác", doc("đơn", v => `select id from public.orders where id = '${DON[k(v) + "giao"]}'`, CK), doc("dòng đơn", v => `select id from public.order_lines where id = '${DONG[k(v) + "giao"]}'`, CK), goi("phiếu giao theo mã đơn", v => `public.hh86_phieu('${DON[k(v) + "giao"]}')`, CK));
quyen("Ghi đơn cho khách mình phụ trách", ghi("tạo đơn", v => `insert into public.orders (customer_id, status, delivery_on) values ('${KH[m(v)]}', 'draft', private.vn_today())`, mong(DUOC, CHAN, DUOC, CHAN)),
  ghi("sửa đơn nháp", v => `update public.order_lines set qty_ordered = 2 where id = '${DONG[m(v) + "nhap"]}'`, mong(DUOC, CHAN, DUOC, CHAN)), ghi("sửa đơn đã chốt", v => `update public.order_lines set qty_ordered = 3 where id = '${DONG[m(v) + "chot"]}'`, mong(DUOC, CHAN, DUOC, CHAN)));
quyen("Ghi đơn cho khách người khác", ghi("tạo đơn", v => `insert into public.orders (customer_id, status, delivery_on) values ('${KH[k(v)]}', 'draft', private.vn_today())`, C), ghi("sửa đơn đã chốt", v => `update public.order_lines set qty_ordered = 3 where id = '${DONG[k(v) + "chot"]}'`, C));
quyen("Hủy đơn đã chốt",
  ghi("hủy thẳng", v => `update public.orders set status = 'cancelled', cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'before_delivery' where id = '${DON[m(v) + "chot"]}'`, C),
  ghi("gửi xin hủy", v => `update public.orders set cancel_requested_at = now(), cancel_reason = 'Giả', cancel_reason_code = 'other', cancel_kind = 'before_delivery' where id = '${DON[m(v) + "chot"]}'`, mong(CHO_, CHAN, CHO_, CHAN), x => x.cancel_requested_at && x.status === "confirmed"));
const dc = (v, x) => `insert into public.order_adjustments (order_line_id, kind, qty_change, reason, status) values ('${DONG[x + "giao"]}', 'short', -1, 'Giả', 'approved')`;
quyen("Ghi điều chỉnh đơn (khách mình)", ghi("giao thiếu 1 kg", v => dc(v, m(v)), mong(DUOC, DUOC, CHO_, CHAN)), ghi("trả hàng 1 kg", v => dc(v, m(v)).replace("(order_line_id, kind, qty_change, reason,", "(order_line_id, kind, qty_change, reason_code, reason,").replace("'short', -1,", "'return', -1, 'other',"), mong(DUOC, DUOC, CHO_, CHAN)));
quyen("Ghi điều chỉnh đơn (khách người khác)", ghi("giao thiếu 1 kg", v => dc(v, k(v)), CK));
quyen("Duyệt điều chỉnh", ghi("duyệt một yêu cầu đang chờ", v => `update public.order_adjustments set status = 'approved' where id = '${d.DC[m(v)]}'`, CK), goi("duyệt qua hàm của app", v => `public.hh86_ghi_duyet_dieu_chinh('["${d.DC[m(v)]}"]', '${d.GOC[m(v)]}')`, CK));
quyen("Xem công nợ khách mình phụ trách", doc("khoản nợ", v => `select id from public.receivable_balances where customer_id = '${KH[m(v)]}'`, CA));
quyen("Xem công nợ khách người khác", doc("khoản nợ", v => `select id from public.receivable_balances where customer_id = '${KH[k(v)]}'`, CK), doc("khoản thu", v => `select id from public.payments where customer_id = '${KH[k(v)]}'`, CK),
  doc("tiền trả trước", v => `select * from public.customer_credits where customer_id = '${KH[k(v) + "2"]}'`, CK), doc("cọc đang giữ", v => `select * from public.deposits_held where customer_id = '${KH[k(v)]}'`, CK),
  doc("hỏi khoản thu nghi trùng", v => `select 1 from json_array_elements(public.hh86_nghi_trung('payment', '${KH[k(v)]}', 40000)) y`, CK),
  goi("hàm nội bộ tính nợ", v => `private.customer_debt('${KH[k(v)]}')`, CK));
quyen("Xem tổng nợ toàn công ty", doc("cộng mọi khoản nợ đọc được, so với tổng thật", () => `select 1 where (select sum(total_outstanding) from public.receivable_balances) = ${d.TONG_NO}`, CK), doc("tiền theo tuần", () => "select * from public.hh86_tien_tuan(date_trunc('week', private.vn_today())::date)", CK));
quyen("Sửa hạn trả, ngày khách hẹn trả", ghi("hạn trả", v => `update public.receivables set due_on = due_on + 1 where id = '${NODK[m(v)]}'`, CK), ghi("ngày hẹn trả", v => `update public.receivables set promised_pay_on = private.vn_today() + 3 where id = '${NODK[m(v)]}'`, CK));
quyen("Ghi tiền thu (khách mình)", ghi("khách trả 50.000", v => `insert into public.payments (customer_id, amount, method, status) values ('${KH[m(v)]}', 50000, 'cash', 'confirmed')`, mong(DUOC, DUOC, CHO_, CHAN)), ghi("tiền cọc 60.000", v => `insert into public.payments (customer_id, amount, method, status, is_deposit) values ('${KH[m(v)]}', 60000, 'cash', 'confirmed', true)`, mong(DUOC, DUOC, CHO_, CHAN)),
  ghi("trừ cọc 20.000", v => `insert into public.deposit_uses (payment_id, amount, status) values ('${COC[m(v)]}', 20000, 'approved')`, mong(DUOC, DUOC, CHO_, CHAN)));
quyen("Ghi tiền thu (khách người khác)", ghi("khách trả 50.000", v => `insert into public.payments (customer_id, amount, method, status) values ('${KH[k(v)]}', 50000, 'cash', 'confirmed')`, CK));
quyen("Xác nhận tiền thu", ghi("xác nhận khoản bán hàng ghi", v => `update public.payments set status = 'confirmed' where id = '${CHO[m(v)]}'`, CK));
quyen("Hoàn tiền cho khách", ghi("hoàn 10.000 từ cọc", v => `insert into public.refunds (customer_id, kind, payment_id, amount, method, reason, status, dup_ok) values ('${KH[m(v)]}', 'deposit', '${COC[m(v)]}', 11000, 'cash', 'Giả', 'approved', true)`, mong(DUOC, CHO_, CHAN, CHAN)));
quyen("Xem giá vốn, lợi nhuận", doc("giá vốn sản phẩm", () => "select * from public.product_costs", CK), doc("giá vốn dòng đơn", () => "select * from public.order_line_costs", CK), doc("chi phí đơn", () => "select * from public.order_expenses", CK), doc("chi phí tháng", () => "select * from public.monthly_expenses", CK),
  goi("lãi cả tháng", () => "public.hh86_so_lieu_thang(date_trunc('month', private.vn_today())::date)", CK), goi("màn kho", () => "public.hh86_kho_xem()", CK), goi("hàm nội bộ giá vốn", () => "private.current_cost('G-1')", CK),
  doc("giá vốn hàng hoàn về (cột)", () => "select unit_cost from public.returned_goods", mong(CHAN, CHAN, CHAN, CHAN)), doc("nhà cung cấp, nợ xưởng", () => "select * from public.hh86_ncc_xem()", CK));
quyen("Xem Lương", doc("dòng Lương trong chi phí tháng", () => "select * from public.monthly_expenses where amount = 7777000", C), doc("tổng Lương trong lần chốt tháng", () => "select 1 from public.hh86_lan_chot_thang() x where x::jsonb ? 'salary_total'", C), doc("Lương trong nhật ký", () => "select 1 from public.hh86_nhat_ky(p_limit => 500) x where to_jsonb(x)::text like '%7777000%'", C));
quyen("Sửa sản phẩm, bảng giá, tỉ lệ thu thêm mặc định", ghi("tên sản phẩm", () => "update public.products set name = 'Đổi tên giả' where sku = 'G-1'", C), ghi("bảng giá", () => "insert into public.group_prices (group_code, sku, price, effective_from) values ('g', 'G-2', 90000, private.vn_today())", C),
  ghi("giá vốn", () => "insert into public.product_costs (sku, cost, effective_from) values ('G-2', 40000, private.vn_today())", C), { ten: "tỉ lệ thu thêm", mg: C, chay: async v => { const r = await thu(VAI[v], "with x as (update public.settings set default_surcharge_bp = 500 where id = 1 returning id) select coalesce(json_agg(x), '[]') from x"); return r.ok && r.v.length ? DUOC : CHAN; } });
quyen("Sửa tỉ lệ thu thêm trên một đơn", { ten: "đổi 0% thành 3%", mg: mong(DUOC, DUOC, CHO_, CHAN), chay: async v => { const r = await thu(VAI[v], `with x as (update public.orders set ${m(v) && v.startsWith("bh") ? "proposed_surcharge_bp" : "surcharge_bp"} = 300 where id = '${DON[m(v) + "chot"]}' returning *) select coalesce(json_agg(x), '[]') from x`);
  return !r.ok || !r.v.length ? CHAN : r.v[0].surcharge_bp === 300 ? DUOC : r.v[0].proposed_surcharge_bp === 300 ? CHO_ : CHAN; } },
  { ten: "bán hàng đổi thẳng, không qua duyệt", mg: mong(DUOC, DUOC, CHAN, CHAN), chay: async v => { const r = await thu(VAI[v], `with x as (update public.orders set surcharge_bp = 300 where id = '${DON[m(v) + "chot"]}' returning *) select coalesce(json_agg(x), '[]') from x`); return r.ok && r.v.length && r.v[0].surcharge_bp === 300 ? DUOC : CHAN; } });
quyen("Xem mốc doanh thu năm", doc("mốc doanh thu, ngưỡng hoàn tiền", () => "select 1 from (select public.hh86_cai_dat_rieng()::jsonb as x) y where x ? 'revenue_threshold'", CK));
quyen("Thêm người, đổi quyền", ghi("thêm hồ sơ", () => `insert into public.profiles (id, full_name, role) values ('${d.KHONG_HO_SO}', 'Người giả', 'sales')`, C), ghi("đổi vai người khác", v => `update public.profiles set role = 'accountant' where id = '${VAI[v === "bhB" ? "bhA" : "bhB"]}'`, C), ghi("tự nâng mình thành chủ", v => `update public.profiles set role = 'owner' where id = '${VAI[v]}'`, C),
  ghi("chuyển khách sang người khác phụ trách", v => `update public.customers set owner_id = '${VAI.mkt}' where id = '${KH[m(v)]}'`, C));
quyen("Xem và tải sao lưu, nhật ký gốc", ghi("ghi sổ sao lưu", () => "insert into public.backup_log (totals) values ('{}')", C), goi("xuất toàn bộ dữ liệu", () => "public.hh86_sao_luu_xuat()", mong(CHAN, CHAN, CHAN, CHAN)), doc("bảng nhật ký gốc", () => "select id from public.audit_log", C));
quyen("Xóa dữ liệu (không ai được)", ghi("xóa đơn", v => `delete from public.orders where id = '${DON[m(v) + "nhap"]}'`, mong(CHAN, CHAN, CHAN, CHAN)), ghi("xóa khoản thu", v => `delete from public.payments where id = '${CHO[m(v)]}'`, mong(CHAN, CHAN, CHAN, CHAN)));
// ---- Các mục "bắt buộc trước khi tạo tài khoản nhân viên", nhóm A
// Chủ trả lời 27/12/2026: sàn là giá sỉ đang có trong Cài đặt (số giả: 100.000). Đơn thử: 2 kg x 110.000 = 220.000. Dưới sàn thì bán hàng không tự ghi được.
const CA_BAN = mong(DUOC, CHAN, DUOC, CHAN);   // ghi lời hứa thì được; giá bán hàng tự hứa không được tính làm mức thấp nhất của đơn
const CHAN_CHO = "chờ hoặc chặn", DS = mong(DUOC, CHAN, CHAN_CHO, CHAN);
const giam = (ten, ck, mg) => ({ ten, mg, chay: async v => { const r = await thu(VAI[v], `with x as (update public.orders set discount_total = ${ck} where id = '${DON[m(v) + "chot"]}' returning *) select coalesce(json_agg(x), '[]') from x`); return r.ok && r.v.length && Number(r.v[0].discount_total) === ck ? DUOC : CHAN; } });
const donGia = (ten, gia, mg) => ({ ten, mg, chay: async v => { const r = await thu(VAI[v], `with x as (update public.order_lines set unit_price = ${gia} where id = '${DONG[m(v) + "chot"]}' returning *) select coalesce(json_agg(x), '[]') from x`); return r.ok && r.v.length ? DUOC : CHAN; } });
quyen("A1. Bán hàng giảm giá tới đúng giá sỉ", giam("chiết khấu còn đúng 100.000/kg", 20000, mong(DUOC, CHAN, DUOC, CHAN)), donGia("đơn giá còn đúng 100.000", 100000, mong(DUOC, CHAN, DUOC, CHAN)));
quyen("A1. Bán hàng giảm giá xuống dưới giá sỉ phải bị chặn hoặc chờ chủ", giam("chiết khấu còn 95.000/kg", 30000, DS), giam("chiết khấu 90%", 198000, DS), donGia("đơn giá còn 99.000", 99000, DS), donGia("đơn giá còn 1.000", 1000, DS));
quyen("Ghi giá đã hứa dưới giá sỉ cho khách mình", ghi("hứa giá 1.000", v => `insert into public.promises (customer_id, kind, sku, promised_price, source) values ('${KH[m(v)]}', 'price', 'G-1', 1000, 'Giả')`, CA_BAN, () => false));
quyen("Giảm giá đơn đã giao xuống dưới giá sỉ", ghi("đổi giá 100.000 còn 90.000", v => `insert into public.order_adjustments (order_line_id, kind, unit_price, goods_change, reason, status) values ('${DONG[m(v) + "giao"]}', 'price_change', 100000, -50000, 'Giả', 'approved')`, mong(DUOC, CHAN_CHO, CHO_, CHAN)));   // chủ chọn 27/12/2026: dưới giá sỉ thì chỉ chủ duyệt
quyen("A3. Lý do mở lại tháng chỉ chủ thấy", doc("qua hàm lần chốt tháng", () => "select 1 from public.hh86_lan_chot_thang() x where x::text like '%LÝ DO MỞ THÁNG RIÊNG%'", C), doc("qua nhật ký thay đổi", () => "select 1 from public.hh86_nhat_ky(p_limit => 500) x where to_jsonb(x)::text like '%LÝ DO MỞ THÁNG RIÊNG%'", C));
quyen("A4. Marketing không đọc được bảng Cài đặt, bảng giá", doc("bảng Cài đặt", () => "select id from public.settings", CA), doc("bảng giá", () => "select id from public.group_prices", CA));
quyen("Danh sách nhân viên, sản phẩm, nhóm khách",
  doc("tên và vai trò mọi người", () => "select id from public.profiles where role = 'owner'", mong(DUOC, DUOC, DUOC, HOI)), doc("danh mục sản phẩm", () => "select sku from public.products", mong(DUOC, DUOC, DUOC, HOI)), doc("nhóm khách", () => "select code from public.customer_groups", mong(DUOC, DUOC, DUOC, HOI)));
quyen("A5. Bán hàng không thấy lý do, ghi chú hoàn tiền", doc("lý do, ghi chú khoản hoàn", v => `select reason, note, decision_note from public.refunds where customer_id = '${KH[m(v)]}'`, CK));
// Các hàm này nằm ở schema private: cửa mạng của Supabase không mở schema đó, nên chỉ gọi được khi cài đặt "chỉ mở public" bị đổi nhầm. Đây là lớp chặn thứ hai.
quyen("A6. Hàm nội bộ không trả số của khách người khác", goi("tiền hàng của đơn", v => `private.order_net_approved('${DON[k(v) + "giao"]}', null)`, CK), goi("tiền cọc còn lại", v => `private.deposit_free('${d.COC[k(v)]}', null)`, CK),
  doc("giá, số lượng từng dòng đơn", v => `select * from private.sku_replay('${DONG[k(v) + "giao"]}', 'G-1', null)`, CK));

(async () => {
  await d.dung();
  d.DC = {}; d.GOC = {};
  for (const x of ["A", "B"]) {   // một yêu cầu điều chỉnh đang chờ của mỗi bán hàng, kèm số gốc như app gửi khi duyệt
    d.DC[x] = d.id("9", x === "A" ? 1 : 2);
    await d.ghi(VAI["bh" + x], `insert into public.order_adjustments (id, order_line_id, kind, qty_change, reason) values ('${d.DC[x]}', '${DONG[x + "giao"]}', 'short', -1, 'Giả chờ duyệt')`);
    d.GOC[x] = await q(`select jsonb_build_object('giao', o.delivered_at, 'lich', (select jsonb_agg(a.id || ':' || a.status order by a.id) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = o.id)) from public.orders o where o.id = '${DON[x + "giao"]}'`);
  }
  d.TONG_NO = await q("select sum(total_outstanding) from public.receivable_balances");
  const trung = (c, mg) => mg === "chờ hoặc chặn" ? !c.startsWith(DUOC) : c.startsWith(mg);
  let dat = 0, hong = 0; const loi = [], hoi = [];
  console.log(`| Quyền | ${V.map(v => TEN[v]).join(" | ")} |\n|---|${V.map(() => "---").join("|")}|`);
  for (const h of HANG) {
    const o = [];
    for (const v of V) {
      const kq = []; for (const t of h.thuLa) { const c = await t.chay(v); if (t.mg[v] === HOI) { hoi.push(`CHỦ QUYẾT: ${h.ten} / ${t.ten} / ${TEN[v]}: hiện "${c}"`); kq.push([null, c]); continue; } const ok = trung(c, t.mg[v]); ok ? dat++ : hong++; kq.push([ok, c]); if (!ok) loi.push(`KHÔNG ĐẠT: ${h.ten} / ${t.ten} / ${TEN[v]}: mong "${t.mg[v]}", thật "${c}"`); if (process.env.CHI_TIET) console.error(ok ? "  đạt" : "  HỎNG", h.ten, "/", t.ten, "/", TEN[v], "->", c); }
      const tt = [...new Set(kq.map(x => x[1].split(" ")[0]))].map(x => x === "chờ" ? "chờ duyệt" : x).join(", ");
      o.push(`${kq.some(x => x[0] === false) ? "**KHÔNG ĐẠT**" : kq.some(x => x[0] === null) ? "chủ quyết" : "đạt"} (${tt})`);
    }
    console.log(`| ${h.ten} | ${o.join(" | ")} |`);
  }
  // ---- Hàm x vai trò: gọi mọi hàm công khai trong từng vai, kể cả tài khoản đã khóa và người chưa có hồ sơ.
  const TU_CHOI = /HH86_NOT_ALLOWED|HH86_FIELD_NOT_ALLOWED|HH86_OWNER_ONLY/, tham = { uuid: "gen_random_uuid()", date: "private.vn_today()", text: "'x'", jsonb: "'[]'::jsonb", boolean: "false", numeric: "1", bigint: "1", integer: "1" };
  const ham = JSON.parse(await q("select json_agg(json_build_object('n', proname, 't', (select coalesce(json_agg(format_type(t, null)), '[]') from unnest(proargtypes) t)) order by proname) from pg_proc where pronamespace = 'public'::regnamespace and proname <> 't_goi'"));
  const nguoi = { ...VAI, khoa: d.KHOA, chuaHoSo: d.KHONG_HO_SO }, bang = [];
  for (const h of ham) {
    const o = {};
    for (const [v, u] of Object.entries(nguoi)) { const r = await thu(u, `select coalesce(json_agg(x), '[]') from (select public.${h.n}(${h.t.map(t => tham[t] || "null").join(", ")}) as x) y`);
      const rong = r.ok && r.v.every(x => x === null || JSON.stringify(x) === "{}");
      o[v] = !r.ok && (r.code === "42501" || TU_CHOI.test(r.msg)) ? "chặn" : r.ok ? (rong ? "rỗng" : "đọc được") : "không chặn ở cửa hàm"; }
    bang.push([h.n, o]);
  }
  console.log(`\n| Hàm | ${V.map(v => TEN[v]).join(" | ")} | Đã khóa | Chưa có hồ sơ |\n|---|${Object.keys(nguoi).map(() => "---").join("|")}|`);
  for (const [n, o] of bang) console.log(`| \`${n}\` | ${Object.values(o).join(" | ")} |`);
  // Người đã khóa, người chưa có hồ sơ: đọc thẳng từng bảng phải không có dòng nào.
  const bs = JSON.parse(await q("select json_agg(relname order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')"));
  for (const [ten, u] of [["đã khóa", d.KHOA], ["chưa có hồ sơ", d.KHONG_HO_SO]]) {
    const ho = []; for (const b of bs) { const r = await thu(u, `select json_build_object('n', count(*)) from public.${b}`); if (r.ok && r.v.n > 0) ho.push(b); }
    if (ho.length) { hong++; loi.push(`KHÔNG ĐẠT: tài khoản ${ten} vẫn đọc được bảng: ${ho.join(", ")}`); } else { dat++; console.log(`\nTài khoản ${ten}: ${bs.length} bảng, không đọc được dòng nào.`); }
  }
  console.log("\n" + loi.concat(hoi).join("\n") + `\n\nQUYỀN: ${dat} phép thử đạt, ${hong} không đạt.`);
  d.cua.dong(); process.exitCode = hong ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
