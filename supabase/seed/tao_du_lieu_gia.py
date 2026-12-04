"""Sinh file supabase/seed/buoc0_du_lieu_gia.sql.

DỮ LIỆU GIẢ cho Bước 0. Mọi tên, số điện thoại, giá, số tiền đều là hư cấu.
Chạy: python3 supabase/seed/tao_du_lieu_gia.py > supabase/seed/buoc0_du_lieu_gia.sql
Kết quả luôn giống nhau mỗi lần chạy (không dùng số ngẫu nhiên thật).
"""
import datetime as dt
import random
import uuid

rng = random.Random(86)
TODAY = dt.date(2026, 12, 4)
NS = uuid.UUID("8686a000-0000-4000-8000-000000000000")


def uid(*parts):
    return str(uuid.uuid5(NS, "/".join(str(p) for p in parts)))


def q(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, dt.date):
        return f"'{v.isoformat()}'"
    return "'" + str(v).replace("'", "''") + "'"


def d(s):
    return dt.date.fromisoformat(s)


GROUPS = [  # mã, tên, chu kỳ mặc định, số ngày được nợ
    ("restaurant", "Nhà hàng", 7, 7),
    ("market", "Chợ hải sản", 3, 3),
    ("shop", "Cửa hàng", 10, 7),
    ("event", "Cỗ/tiệc", None, 0),
    ("agent", "Đại lý", 14, 14),
    ("retail", "Khách lẻ", None, 0),
]

PRODUCTS = [  # sku, tên, dòng chất lượng, miếng/kg, giá vốn giả
    ("CM-1", "Chả mực loại 1", "Loại 1", 18, 210000),
    ("CM-2", "Chả mực loại 2", "Loại 2", 20, 190000),
    ("CM-3", "Chả mực loại 3", "Loại 3", 22, 170000),
    ("CM-4", "Chả mực loại 4", "Loại 4", None, 150000),
    ("CM-5", "Chả mực loại 5", "Loại 5", None, 125000),
    ("CM-CHO", "Chả mực chợ", "Chợ", None, 110000),
    ("CC-1", "Chả cá loại 1", "Loại 1", None, 100000),
    ("RT-1", "Ruốc tôm loại 1", "Loại 1", None, 290000),
    ("MT", "Mắm tép", None, None, 80000),
    ("MK", "Mực khô", None, None, 700000),
]

PRICES = {  # giá theo nhóm, đồng/kg (giả)
    "restaurant": {"CM-1": 300000, "CM-2": 270000, "CM-3": 240000, "CM-4": 210000, "CM-5": 180000,
                   "CC-1": 150000, "RT-1": 400000, "MT": 120000, "MK": 900000},
    "market": {"CM-3": 230000, "CM-4": 200000, "CM-5": 170000, "CM-CHO": 150000, "CC-1": 140000},
    "shop": {"CM-1": 310000, "CM-2": 280000, "CM-3": 250000, "CC-1": 155000, "RT-1": 410000,
             "MT": 125000, "MK": 920000},
    "event": {"CM-1": 320000, "CM-2": 290000, "CM-3": 260000, "CC-1": 160000},
    "agent": {"CM-1": 280000, "CM-2": 250000, "CM-3": 220000, "CM-4": 195000, "CM-5": 165000,
              "CC-1": 135000, "RT-1": 380000, "MT": 110000, "MK": 870000},
    "retail": {"CM-1": 350000, "CM-2": 320000, "CM-3": 290000, "CC-1": 180000, "RT-1": 450000,
               "MT": 140000, "MK": 980000},
}

# Khách giả. last = ngày giao gần nhất; n = số đơn đã giao; every = khoảng cách giữa các đơn (ngày);
# items = [(sku, kg mỗi lần)]; paid_before = các đơn giao TRƯỚC ngày này đã trả đủ (None = trả hết).
CUSTOMERS = [
    dict(code="KH-M01", name="Nhà hàng Mẫu Hoa Sen", group="restaurant", phone="0900 000 001", area="Khu A (giả)",
         place="Cửa sau nhà hàng (giả)", last="2026-11-27", n=6, every=7, items=[("CM-1", 3)],
         paid_before="2026-11-24"),
    dict(code="KH-M02", name="Quầy Mẫu Cô Lan (chợ)", group="market", phone="0900 000 002", area="Chợ B (giả)",
         place="Quầy số 12 (giả)", last="2026-12-02", n=10, every=3, items=[("CM-CHO", 5)], paid_before=None),
    dict(code="KH-M03", name="Cửa hàng Mẫu Biển Xanh", group="shop", phone="0900 000 003", area="Khu C (giả)",
         place="Giao tận cửa hàng (giả)", last="2026-11-28", n=4, every=10, items=[("RT-1", 2), ("MT", 1)],
         paid_before="2026-11-25", surcharge_bp=0, pay_days=10, needs_invoice=True,
         invoice_name="Công ty Mẫu Biển Xanh (giả)", tax_code="0000000003"),
    dict(code="KH-M04", name="Đại lý Mẫu Hạ Long Một", group="agent", phone="0900 000 004", area="Khu D (giả)",
         place="Kho đại lý (giả)", last="2026-11-11", n=3, every=14, items=[("CM-2", 10), ("CM-4", 5)],
         paid_before="2026-10-20", surcharge_bp=300, manual_cycle=14),
    dict(code="KH-M05", name="Tiệc cưới Mẫu nhà anh Tùng", group="event", phone="0900 000 005", area="Khu E (giả)",
         place="Nhà văn hóa thôn (giả)", last="2026-09-15", n=1, every=0, items=[("CM-1", 29), ("CC-1", 6)],
         paid_before=None),
    dict(code="KH-M06", name="Nhà hàng Mẫu Gió Đông", group="restaurant", phone="0900 000 006", area="Khu A (giả)",
         place=None, last="2026-11-29", n=1, every=0, items=[("CC-1", 4)], paid_before=None),
    dict(code="KH-M07", name="Quầy Mẫu Bà Hạnh (chợ)", group="market", phone="0900 000 007", area="Chợ B (giả)",
         place="Quầy số 3 (giả)", last="2026-12-01", n=7, every=4, items=[("CM-5", 3)], paid_before="2026-11-28"),
    dict(code="KH-M08", name="Cửa hàng Mẫu Đặc Sản Vịnh", group="shop", phone="0900 000 008", area="Khu F (giả)",
         place=None, last=None, n=0, every=0, items=[], paid_before=None),
    dict(code="KH-M09", name="Chị Mẫu Thu (khách lẻ online)", group="retail", phone="0900 000 009",
         area="Ship nội thành (giả)", place="Ship tận nhà (giả)", last="2026-11-18", n=1, every=0,
         items=[("CM-1", 1)], paid_before=None),
    dict(code="KH-M10", name="Nhà hàng Mẫu Sóng Vàng", group="restaurant", phone="0900 000 010", area="Khu G (giả)",
         place="Bếp nhà hàng (giả)", last="2026-11-30", n=7, every=7, items=[("CM-2", 4), ("CC-1", 2)],
         paid_before="2026-11-30", partial_last_paid=True),
    dict(code="KH-M11", name="Quầy Mẫu Chú Bảy (chợ)", group="market", phone="0900 000 011", area="Chợ H (giả)",
         place="Quầy số 7 (giả)", last="2026-12-03", n=7, every=4, items=[("CM-4", 4)], paid_before="2026-11-20"),
    dict(code="KH-M12", name="Đại lý Mẫu Cẩm Phả", group="agent", phone="0900 000 012", area="Khu I (giả)",
         place="Kho đại lý (giả)", last="2026-11-26", n=3, every=14, items=[("CM-1", 8), ("RT-1", 2)],
         paid_before="2026-11-20"),
    dict(code="KH-M13", name="Cửa hàng Mẫu Quà Biển", group="shop", phone="0900 000 013", area="Khu J (giả)",
         place="Giao tận cửa hàng (giả)", last="2026-11-25", n=3, every=10, items=[("MK", 1), ("CM-1", 2)],
         paid_before="2026-11-25"),
    dict(code="KH-M14", name="Anh Mẫu Nam (khách lẻ)", group="retail", phone="0900 000 014", area="Ship nội thành (giả)",
         place="Ship tận nhà (giả)", last="2026-11-21", n=2, every=20, items=[("CM-2", 1)], paid_before=None),
    dict(code="KH-M15", name="Quán Mẫu Mới Mở (tiềm năng)", group="restaurant", phone="0900 000 015",
         area="Khu K (giả)", place=None, last=None, n=0, every=0, items=[], paid_before=None, status="prospect",
         source="Facebook (giả)"),
]

PROMISES = [  # khách, sku, giá hứa, ngày hứa
    ("KH-M01", "CM-1", 290000, "2026-11-10"),
    ("KH-M03", "RT-1", 395000, "2026-10-28"),
]

out = []
w = out.append
w("-- HH86 Food — Bước 0: DỮ LIỆU GIẢ để chủ dùng thử. Tên, số điện thoại, giá, số tiền đều là hư cấu.")
w("-- File này được sinh bởi supabase/seed/tao_du_lieu_gia.py. Không sửa tay.")
w("-- CHỈ nạp vào project chạy thử. Dữ liệu không xóa được (cơ sở dữ liệu chặn xóa).")
w("-- Nạp bằng tài khoản quản trị (vai trò 'system'), nên người tạo để trống.")
w("")
w("begin;")
w("")
w("do $$ begin")
w("  if exists (select 1 from public.customers) then")
w("    raise exception 'HH86_SEED_ALREADY_LOADED' using hint = 'Đã có khách trong cơ sở dữ liệu. Không nạp dữ liệu giả lần nữa.';")
w("  end if;")
w("  if (select count(*) from public.profiles where role = 'owner') <> 1 then")
w("    raise exception 'HH86_SEED_NEEDS_ONE_OWNER';")
w("  end if;")
w("end $$;")
w("")
w("-- Danh mục")
for code, name, cyc, pay in GROUPS:
    w(f"insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values "
      f"({q(code)}, {q(name)}, {q(cyc)}, {q(pay)});")
for sku, name, line, ppk, cost in PRODUCTS:
    w(f"insert into public.products (sku, name, quality_line, base_unit, pieces_per_kg) values "
      f"({q(sku)}, {q(name)}, {q(line)}, 'kg', {q(ppk)});")
    w(f"insert into public.product_costs (sku, cost, effective_from) values ({q(sku)}, {cost}, '2026-01-01');")
for g, prices in PRICES.items():
    for sku, price in prices.items():
        w(f"insert into public.group_prices (group_code, sku, price, effective_from) values "
          f"({q(g)}, {q(sku)}, {price}, '2026-01-01');")
w("")
w("-- Khách (tất cả do tài khoản chủ phụ trách)")
for c in CUSTOMERS:
    w("insert into public.customers (id, code, name, group_code, owner_id, status, phone, area, delivery_place, "
      "manual_cycle_days, pay_days, surcharge_bp, needs_invoice, invoice_name, tax_code, source, note) values "
      f"({q(uid('c', c['code']))}, {q(c['code'])}, {q(c['name'])}, {q(c['group'])}, "
      "(select id from public.profiles where role = 'owner'), "
      f"{q(c.get('status', 'active'))}, {q(c['phone'])}, {q(c['area'])}, {q(c['place'])}, "
      f"{q(c.get('manual_cycle'))}, {q(c.get('pay_days'))}, {q(c.get('surcharge_bp'))}, "
      f"{q(c.get('needs_invoice', False))}, {q(c.get('invoice_name'))}, {q(c.get('tax_code'))}, "
      f"{q(c.get('source'))}, 'Dữ liệu giả');")
for code, sku, price, on in PROMISES:
    w(f"insert into public.promises (customer_id, kind, sku, promised_price, content, promised_on, status, source) values "
      f"({q(uid('c', code))}, 'price', {q(sku)}, {price}, 'Giữ giá (giả)', {q(d(on))}, 'open', 'Zalo (giả)');")

# Đơn đã giao ---------------------------------------------------------------------
events = []  # (ngày, thứ tự, câu lệnh) để sắp theo thời gian, giúp trừ nợ cũ trước đúng thứ tự
promise_map = {(c, s): (p, d(on)) for c, s, p, on in PROMISES}
n_orders = 0
seq = 0


def add(day, stmt):
    global seq
    seq += 1
    events.append((day, seq, stmt))


def order_stmts(cust, oid, ordered, delivery, lines, final_status, note=None):
    stmts = [f"insert into public.orders (id, customer_id, ordered_on, delivery_on, delivery_place, shipping_payer, note) "
             f"values ({q(oid)}, {q(uid('c', cust['code']))}, {q(ordered)}, {q(delivery)}, {q(cust['place'])}, "
             f"{q(rng.choice(['shop', 'customer']))}, {q(note)});"]
    for i, (sku, qty) in enumerate(lines):
        p = promise_map.get((cust["code"], sku))
        if p and ordered >= p[1]:
            price, src = p[0], "promised"
        else:
            price, src = PRICES[cust["group"]][sku], "group"
        stmts.append(f"insert into public.order_lines (id, order_id, sku, unit, qty_ordered, unit_price, price_source) "
                     f"values ({q(uid('l', oid, i))}, {q(oid)}, {q(sku)}, 'kg', {qty}, {price}, {q(src)});")
    if final_status != "draft":
        stmts.append(f"update public.orders set status = {q(final_status)} where id = {q(oid)};")
    return stmts


for c in CUSTOMERS:
    if not c["n"]:
        continue
    last = d(c["last"])
    dates = [last - dt.timedelta(days=c["every"] * k + (rng.randint(-1, 1) if c["every"] > 3 else 0) * (k > 0))
             for k in range(c["n"])][::-1]
    pay_days = c.get("pay_days") or next(g[3] for g in GROUPS if g[0] == c["group"])
    for k, day in enumerate(dates):
        oid = uid("o", c["code"], k)
        lines = []
        for sku, kg in c["items"]:
            qty = max(0.5, kg + rng.choice([-1, 0, 0, 1]) * (0.5 if kg <= 2 else 1))
            lines.append((sku, qty))
        for s in order_stmts(c, oid, day - dt.timedelta(days=1), day, lines, "delivered"):
            add(day, s)
        n_orders += 1
        paid_before = d(c["paid_before"]) if c["paid_before"] else dt.date.max
        pay_on = min(day + dt.timedelta(days=pay_days), TODAY)
        method = rng.choice(["cash", "transfer", "transfer"])
        if day < paid_before:
            add(pay_on, "insert into public.payments (customer_id, paid_on, amount, method, status, note) "
                        f"select customer_id, {q(pay_on)}, total_outstanding, {q(method)}, 'confirmed', 'Trả đủ (giả)' "
                        f"from public.receivable_balances where order_id = {q(oid)};")
        elif c.get("partial_last_paid") and k == len(dates) - 1:
            add(pay_on, "insert into public.payments (customer_id, paid_on, amount, method, status, note) "
                        f"select customer_id, {q(pay_on)}, (total_outstanding * 6 / 10 / 1000) * 1000, {q(method)}, "
                        "'confirmed', 'Trả một phần (giả)' "
                        f"from public.receivable_balances where order_id = {q(oid)};")

# Điều chỉnh giao thiếu: đơn gần nhất của KH-M01 thiếu 0,5 kg, chủ đã duyệt.
m01_last = uid("o", "KH-M01", 5)
add(d("2026-11-28"), "insert into public.order_adjustments (order_line_id, kind, sku, qty_change, reason, evidence, status) "
                     f"values ({q(uid('l', m01_last, 0))}, 'short', 'CM-1', -0.5, 'Giao thiếu 0,5 kg (giả)', "
                     "'Ảnh phiếu giao (giả)', 'approved');")

# Hai khoản thu do nhân viên ghi, đang chờ xác nhận.
add(d("2026-12-03"), "insert into public.payments (customer_id, paid_on, amount, method, status, note) values "
                     f"({q(uid('c', 'KH-M11'))}, '2026-12-03', 500000, 'cash', 'pending', 'Thu tại quầy, chờ xác nhận (giả)');")
add(d("2026-12-04"), "insert into public.payments (customer_id, paid_on, amount, method, status, note) values "
                     f"({q(uid('c', 'KH-M07'))}, '2026-12-04', 300000, 'transfer', 'pending', 'Khách báo đã chuyển, chờ xác nhận (giả)');")

# Đơn sắp giao, đơn nháp, đơn đã hủy, và đơn cỗ/tiệc có cọc.
extra = [
    ("KH-M02", "2026-12-04", "2026-12-05", [("CM-CHO", 5)], "confirmed", None),
    ("KH-M10", "2026-12-04", "2026-12-07", [("CM-2", 4)], "confirmed", None),
    ("KH-M13", "2026-12-04", "2026-12-06", [("MK", 1)], "draft", None),
    ("KH-M06", "2026-11-30", "2026-12-02", [("CC-1", 3)], "cancelled", "Khách đổi ý (giả)"),
    ("KH-M05", "2026-12-01", "2026-12-20", [("CM-1", 25), ("CC-1", 5)], "confirmed", "Cỗ 400 khách (giả)"),
]
for k, (code, ordered, delivery, lines, status, note) in enumerate(extra):
    cust = next(c for c in CUSTOMERS if c["code"] == code)
    for s in order_stmts(cust, uid("x", code, k), d(ordered), d(delivery), lines, status, note):
        add(d(ordered), s)
    n_orders += 1
add(d("2026-12-02"), "insert into public.payments (customer_id, paid_on, amount, method, is_deposit, status, note) values "
                     f"({q(uid('c', 'KH-M05'))}, '2026-12-02', 3000000, 'transfer', true, 'confirmed', "
                     "'Cọc cỗ ngày 20/12 (giả)');")

assert n_orders == 60, n_orders
w("")
w(f"-- {n_orders} đơn, xếp theo thời gian")
for _, _, s in sorted(events):
    w(s)
w("")
w("commit;")
print("\n".join(out))
