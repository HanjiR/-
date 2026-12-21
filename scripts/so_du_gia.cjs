// Quy tắc ghi tiền của máy chủ giả, theo đúng SQL thật (Codex soát 6731abf..c065b3c lỗi 5, 21/12/2026).
// Dùng chung cho máy chủ giả của các bộ thử trình duyệt (thu_trinh_duyet_no_dau_ky.cjs, thu_trinh_duyet_phan_hoi_muon.cjs).
// Đối chiếu với PostgreSQL thật: scripts/kiem_so_du_gia_pg.cjs (chạy qua scripts/kiem_may_chu_gia_pg.sh).
"use strict";

// Trạng thái dòng sau khi ghi, như các chốt c_guard / payments_guard của SQL:
//  - khoản thu, cọc (payments): chủ / kế toán gửi "confirmed" thì đã xác nhận; bán hàng LUÔN chờ xác nhận (pending), dù gửi gì;
//  - trừ cọc (deposit_uses): chủ / kế toán gửi "approved" thì có hiệu lực; còn lại chờ duyệt;
//  - hoàn tiền (refunds): chủ gửi "approved" thì có hiệu lực; kế toán chỉ có hiệu lực khi hoàn từ tiền trả trước và số tiền không quá
//    ngưỡng duyệt (ngưỡng trống thì luôn chờ); hoàn từ cọc của kế toán luôn chờ chủ duyệt.
function statusOf(tbl, row, role, limit) {
  const r = role || "owner";
  if (tbl === "payments") return (r === "owner" || r === "accountant") && row.status === "confirmed" ? "confirmed" : "pending";
  if (tbl === "deposit_uses") return (r === "owner" || r === "accountant") && row.status === "approved" ? "approved" : "pending";
  if (tbl === "refunds") {
    const lim = limit === undefined ? null : limit;
    return row.status === "approved" && (r === "owner" || (r === "accountant" && row.kind === "credit" && lim !== null && Number(row.amount) <= Number(lim)))
      ? "approved" : "pending";
  }
  throw new Error("bảng lạ: " + tbl);
}

// Thứ tự trừ một khoản thu vào các khoản nợ, như SQL (private.apply_payment): khoản của đúng đơn trước, rồi ngày phát sinh, rồi giờ tạo
// khoản nợ (created_at), rồi mã khoản.
const cmp = (a, b) => (a === b ? 0 : (a ?? "") < (b ?? "") ? -1 : 1);
const allocOrder = orderId => (a, b) => ((b.order_id != null && b.order_id === orderId) - (a.order_id != null && a.order_id === orderId))
  || cmp(a.arisen_on, b.arisen_on) || cmp(a.created_at, b.created_at) || cmp(a.id, b.id);

// Trùng mã lần ghi: so đúng các trường chốt a0_req_id_first so (không so so_du_luc_mo, coc_con_luc_mo, dup_ok, trạng thái, giờ ghi).
// Ghi chú / lý do so như private.same_text (bỏ khoảng trắng hai đầu; trống = không có).
const KEYS = {
  payments: ["customer_id", "amount", "paid_on", "method", "order_id", "is_deposit", "note"],
  deposit_uses: ["payment_id", "amount", "order_id", "note"],
  refunds: ["customer_id", "kind", "payment_id", "amount", "method", "reason", "note"],
};
const TEXT = new Set(["note", "reason"]);
const norm = (k, v) => {
  if (TEXT.has(k)) { const s = v == null ? "" : String(v).trim(); return s === "" ? null : s; }
  if (k === "amount") return v == null ? null : Number(v);
  if (k === "is_deposit") return !!v;
  return v ?? null;
};
// old: dòng đã lưu; row: lần gửi mới. fill(k, row): giá trị máy chủ tự điền khi trống (ví dụ đơn của khoản cọc, ngày thu hôm nay).
function sameReq(tbl, old, row, fill) {
  return KEYS[tbl].every(k => {
    const v = row[k] == null && fill ? fill(k, row) : row[k];
    return norm(k, old[k]) === norm(k, v);
  });
}

module.exports = { statusOf, allocOrder, sameReq, KEYS };
