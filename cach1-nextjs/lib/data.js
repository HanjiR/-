// Nạp dữ liệu cho 2 màn hình (giống hệt cách 2), chạy phía máy chủ bằng phiên của người đang đăng nhập.
import L from "./shared/logic.js";

async function must(p) { const { data, error } = await p; if (error) throw error; return data; }

export async function currentUser(sb) {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const prof = await must(sb.from("profiles").select("id, full_name, role, is_active").eq("id", user.id).maybeSingle());
  return prof && prof.is_active ? prof : { noAccess: true };
}

export async function loadModel(sb) {
  const today = L.todayLocal();
  const [settings, groups, products, groupPrices, customers, promises, orders, lines, balances, profiles] = await Promise.all([
    must(sb.from("settings").select("default_surcharge_bp, long_ago_factor_pct").eq("id", 1).single()),
    must(sb.from("customer_groups").select("code, name, default_cycle_days, default_pay_days, is_active").order("name")),
    must(sb.from("products").select("sku, name, base_unit, is_active").order("sku")),
    must(sb.from("group_prices").select("group_code, sku, price, effective_from")),
    must(sb.from("customers").select("id, code, name, group_code, owner_id, status, phone, area, delivery_place, manual_cycle_days, pay_days, surcharge_bp")),
    must(sb.from("promises").select("customer_id, kind, sku, promised_price, promised_on, status").eq("kind", "price").eq("status", "open")),
    must(sb.from("orders").select("id, customer_id, status, delivery_on")),
    must(sb.from("order_lines").select("order_id, sku, qty_ordered")),
    must(sb.from("receivable_balances").select("customer_id, due_on, total_outstanding")),
    must(sb.from("profiles").select("id, full_name")),
  ]);
  const D = L.buildModel({ settings, groups, products, groupPrices, customers, promises, orders, lines, balances, profiles }, today);
  D.longAgoPct = settings.long_ago_factor_pct;
  return D;
}

export function reason(err, t) {
  const msg = String((err && err.message) || err || "");
  const code = (msg.match(/HH86_[A-Z_]+/) || [])[0];
  if (code && t("error." + code) !== "error." + code) return t("error." + code);
  if (err && err.code === "42501") return t("error.permission");
  if (err && err.code === "23505") return t("error.duplicateCode");
  return t("error.unknown");
}
