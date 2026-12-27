"""Sao lưu và thử khôi phục cơ sở dữ liệu HH86 (Bước 0, mục 6 của docs/plan.md).

Lệnh:
  python3 sao_luu.py xuat <file.json>
      Xuất toàn bộ dữ liệu các bảng public (và mã tài khoản trong auth.users, KHÔNG có email/mật khẩu)
      qua Supabase Management API. Cần biến SUPABASE_PROJECT_REF; token gửi trong header Authorization
      (ở môi trường đám mây, proxy tự chèn token: đặt SUPABASE_ACCESS_TOKEN=proxy-injected).
  python3 sao_luu.py khoi_phuc <file.json> <file.sql>
      Sinh file SQL để nạp lại dữ liệu vào một cơ sở dữ liệu MỚI đã chạy đủ các file supabase/migrations.
      Chạy file SQL bằng tài khoản quản trị (cần tắt trigger trong lúc nạp).
  python3 sao_luu.py dau_van_tay supabase | <psql...>
      In số dòng và mã băm (md5) của từng bảng, để so bản gốc với bản khôi phục.

File sao lưu chứa dữ liệu thật khi đã nhập dữ liệu thật: KHÔNG đưa vào repo, KHÔNG gửi qua tin nhắn hay email.
"""
import json
import os
import subprocess
import sys

# Thứ tự nạp theo ràng buộc giữa các bảng.
TABLES = ["roles", "profiles", "settings", "customer_groups", "customers", "products", "product_costs",
          "group_prices", "promises", "orders", "order_lines", "order_line_costs", "order_expenses", "order_adjustments",
          "expense_categories", "monthly_expenses", "month_closes", "receivables", "delivery_reversals", "return_shippings", "returned_goods", "payments",
          "deposit_uses", "credit_releases", "refunds", "payment_allocations", "contacts", "contact_shares", "assistant_drafts", "assistant_calls", "plan_calls", "order_drafts", "balance_checks", "cash_checks",
          "suppliers", "supplier_moves", "supplier_items", "stock_products", "stock_lots", "stock_lot_costs", "stock_moves", "stock_reviews", "backup_log", "audit_log"]
# 22/12/2026 (Kho thành phẩm; công nợ NCC): thêm 5 bảng "stock_*", 3 bảng "supplier*": 39 bảng. File cũ chưa có 8 bảng này vẫn khôi phục được. stock_lots có số tự tăng "seq".
# 24/12/2026 (chăm khách): thêm "contact_shares" (lời khách cho trợ lý đọc), "assistant_drafts" (nháp), "assistant_calls" (nhật ký gọi). Cùng kho và NCC là 42 bảng.
# 27/12/2026 (cửa đọc số cho kênh kế hoạch): thêm "plan_calls" (nhật ký gọi). Là 43 bảng.
# 27/12/2026 (đơn nháp qua cửa kế hoạch): thêm "order_drafts" và cột orders.from_draft_id trỏ tới nó. Là 44 bảng. Có số tự tăng "draft_no".
# 11/12/2026 (Bước 3b): thêm "returned_goods" (Hàng hoàn về) sau "return_shippings": 31 bảng. receivables có cột returned_goods_id
# trỏ tới bảng này (khoản nợ hàng hỏng khách chịu); khôi phục chạy ở chế độ replica nên thứ tự nạp không vướng.
# 07/12/2026 (Bước 3a): thêm "return_shippings" (Cước gửi/hoàn) sau "delivery_reversals": 30 bảng. receivables có cột shipping_id trỏ tới bảng này;
# khôi phục chạy ở chế độ replica nên thứ tự nạp không vướng.
# 05/12/2026: thêm "contacts" (lần liên hệ, phần 1). File sao lưu cũ chưa có bảng này vẫn khôi phục được (bỏ qua bảng thiếu).
# 05/12/2026: thêm "deposit_uses" (lần trừ cọc, phần 3): 19 bảng.
# 05/12/2026: thêm "balance_checks", "cash_checks" (đối chiếu, phần 4): 21 bảng.
# 06/12/2026: thêm "order_line_costs" (giá vốn dòng đơn), "order_expenses" (chi phí phát sinh): 23 bảng.
# 06/12/2026 (phần 3): thêm "expense_categories" (loại chi phí chung), "monthly_expenses" (chi phí chung theo tháng), "month_closes" (chốt tháng): 26 bảng.
# 06/12/2026 (Sửa ghi sai): order_line_costs có thêm cột adjustment_id (trỏ tới order_adjustments). Vẫn 26 bảng. Khôi phục chạy ở
# chế độ replica (tắt trigger và kiểm tra khóa ngoại) nên thứ tự nạp không gây lỗi, máy chủ cũng không tự ghi trùng giá vốn.
# 06/12/2026 (Bước 1 tiền dư): thêm "credit_releases" (tiền dư chuyển sang trả trước), cột payment_allocations.release_id: 27 bảng.
# 06/12/2026 (Bước 2 Hủy việc giao): thêm "delivery_reversals" (yêu cầu hủy việc giao), cột receivables.voided_*,
# orders.delivery_date_reason, credit_releases.reversal_id: 28 bảng.
# 07/12/2026 (Hoàn tiền cho khách): thêm "refunds" (lần hoàn tiền), cột settings.refund_approval_threshold,
# cash_checks.refund_transfer_app, cash_checks.refund_cash_app: 29 bảng.
IDENTITY_ID = ["product_costs", "order_line_costs", "expense_categories", "month_closes", "group_prices", "payment_allocations", "assistant_calls", "plan_calls", "backup_log", "audit_log", "stock_lot_costs", "stock_moves", "supplier_moves", "supplier_items"]
GENERATED = {"orders": ["grand_total"], "receivables": ["total_amount"]}

FINGERPRINT_SQL = "set timezone = 'UTC';\n" + "\nunion all\n".join(
    f"select '{t}' as bang, count(*) as so_dong, md5(coalesce(string_agg(x::text, '|' order by x::text collate \"C\"), '')) as ma_bam "
    f"from public.{t} x" for t in TABLES) + ";"


def api_query(sql):
    ref = os.environ["SUPABASE_PROJECT_REF"]
    token = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
    r = subprocess.run(["curl", "-s", "--fail-with-body", "-X", "POST",
                        f"https://api.supabase.com/v1/projects/{ref}/database/query",
                        "-H", "Content-Type: application/json", "-H", f"Authorization: Bearer {token}",
                        "--data-binary", "@-"], input=json.dumps({"query": sql}), capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit("Lỗi gọi Supabase: " + r.stdout[:300])
    return json.loads(r.stdout)


def export(path):
    # Codex soát a378963 mục 8 (22/12/2026): mọi bảng phải ở CÙNG một thời điểm. Trước đây mỗi bảng một lệnh gọi, nên ai đó nhập kho giữa chừng thì
    # bản sao lưu có hàng mà thiếu nợ. Nay gọi đúng một lệnh: hàm máy chủ hh86_sao_luu_xuat đọc mọi bảng trong một lần (như sao lưu tự động).
    # Mỗi bảng là một chuỗi chữ JSON do Postgres viết (Python không đọc vào trong), để số như 29.000 không bị đổi thành 29.
    data = json.loads(api_query("select public.hh86_sao_luu_xuat()::text as j")[0]["j"])
    thieu = [t for t in TABLES if t not in data["tables"]]
    if thieu:
        print("Lưu ý: cơ sở dữ liệu này chưa có bảng", ", ".join(thieu), "(chưa chạy đủ migrations).")
    la = [t for t in data["tables"] if t not in TABLES]
    if la:
        print("CẢNH BÁO: tệp có bảng mà lệnh khôi phục của bản sao_luu.py này chưa biết nạp lại:", ", ".join(la))
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print("Đã xuất:", {t: len(json.loads(v)) for t, v in data["tables"].items()})


def sql_str(text):
    return "'" + text.replace("'", "''") + "'"


def lit(v):
    return "'" + json.dumps(v, ensure_ascii=False).replace("'", "''") + "'"


def restore_sql(src, out):
    data = json.load(open(src, encoding="utf-8"))
    lines = ["-- Sinh bởi sao_luu.py. Nạp lại dữ liệu sao lưu vào cơ sở dữ liệu mới (đã chạy đủ migrations).",
             "begin;", "set local session_replication_role = replica;  -- tắt trigger trong lúc nạp"]
    if data["auth_user_ids"]:
        lines.append("insert into auth.users (id) select (x->>0)::uuid from json_array_elements("
                     + lit([[i] for i in data["auth_user_ids"]]) + "::json) x on conflict do nothing;")
    for t in TABLES:
        raw = data["tables"].get(t)
        if raw is None:
            print("Lưu ý: file sao lưu không có bảng", t, "(file cũ hơn bảng này), bỏ qua.")
            continue
        rows = json.loads(raw)
        if not rows:
            continue
        cols = [c for c in rows[0].keys() if c not in GENERATED.get(t, [])]
        collist = ", ".join(cols)
        # Bảng roles, settings, expense_categories đã có dòng mặc định từ migrations: ghi đè bằng dữ liệu sao lưu.
        # audit_log cũng vậy (sửa 22/12/2026): 8 loại chi phí mặc định sinh sẵn nhật ký số 1–8, trước đây làm khôi phục dừng vì trùng số.
        conflict = " on conflict (code) do update set created_at = excluded.created_at, created_by = excluded.created_by" if t == "roles" else \
            " on conflict (id) do update set " + ", ".join(f"{c} = excluded.{c}" for c in cols if c != "id") if t in ("settings", "expense_categories", "audit_log") else ""
        lines.append(f"insert into public.{t} ({collist}) overriding system value "
                     f"select {collist} from json_populate_recordset(null::public.{t}, {sql_str(raw)}::json){conflict};")
    # Đặt lại bộ đếm của các cột số tự tăng, để dòng mới sau khôi phục không trùng số.
    # Bảng không có trong file sao lưu (file cũ, hoặc máy chủ chưa có bảng đó) thì bỏ qua.
    for t in [x for x in IDENTITY_ID if x in data["tables"]]:
        lines.append(f"select setval(pg_get_serial_sequence('public.{t}', 'id'), "
                     f"greatest((select coalesce(max(id), 0) from public.{t}), 1));")
    if "order_drafts" in data["tables"]:
        lines.append("select setval(pg_get_serial_sequence('public.order_drafts', 'draft_no'), "
                     "greatest((select coalesce(max(draft_no), 0) from public.order_drafts), 1));")
    lines.append("select setval(pg_get_serial_sequence('public.orders', 'order_no'), "
                 "greatest((select coalesce(max(order_no), 0) from public.orders), 1));")
    if "stock_lots" in data["tables"]:   # máy chủ chưa có kho thì tệp không có bảng này: bỏ qua, không thì cả lần khôi phục bị hủy
        lines.append("select setval(pg_get_serial_sequence('public.stock_lots', 'seq'), "
                     "greatest((select coalesce(max(seq), 0) from public.stock_lots), 1));")
    lines.append("commit;")
    open(out, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("Đã sinh", out)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "xuat":
        export(sys.argv[2])
    elif cmd == "khoi_phuc":
        restore_sql(sys.argv[2], sys.argv[3])
    elif cmd == "dau_van_tay":
        if sys.argv[2:] == ["supabase"]:
            print(json.dumps(api_query(FINGERPRINT_SQL), ensure_ascii=False, indent=1))
        else:
            print(FINGERPRINT_SQL)
    else:
        sys.exit(__doc__)
