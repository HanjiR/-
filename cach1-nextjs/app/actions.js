"use server";
// Các thao tác ghi, chạy phía máy chủ bằng phiên của người đang đăng nhập. Quyền vẫn do Supabase (RLS) quyết.
import { redirect } from "next/navigation";
import { supabaseServer } from "../lib/supabase";
import { currentUser, reason } from "../lib/data";
import L from "../lib/shared/logic.js";
import { t } from "../lib/i18n";

export async function signIn(formData) {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || !password) redirect("/login?e=required");
  const sb = await supabaseServer();
  if (!sb) redirect("/login?e=config");
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?e=" + (error.status === 429 ? "tooMany" : error.status === 400 ? "invalid" : "failed"));
  redirect("/");
}

export async function signOut() {
  const sb = await supabaseServer();
  if (sb) await sb.auth.signOut();
  redirect("/login");
}

export async function createCustomer({ name, phone, group }) {
  const sb = await supabaseServer();
  const me = sb && await currentUser(sb);
  if (!me || me.noAccess) return { error: t("error.session") };
  const { data: codes, error: e1 } = await sb.from("customers").select("code");
  if (e1) return { error: reason(e1, t) };
  const code = L.nextCustomerCode(codes.map(c => c.code));
  const { data, error } = await sb.from("customers")
    .insert({ code, name, phone, group_code: group, owner_id: me.id, status: "active" })
    .select("id, code, name, group_code, phone, delivery_place, pay_days, surcharge_bp").single();
  if (error) return { error: reason(error, t) };
  return { customer: data, ownerName: me.full_name };
}

export async function createOrder(o) {
  const sb = await supabaseServer();
  const me = sb && await currentUser(sb);
  if (!me || me.noAccess) return { error: t("error.session") };
  const id = crypto.randomUUID();
  const head = { id, customer_id: o.customerId, delivery_on: o.deliveryDate || null, delivery_place: o.deliveryPlace || null,
    shipping_payer: o.shippingPayer };
  if (o.rateOverrideBp !== null && o.rateOverrideBp !== undefined) head.surcharge_bp = o.rateOverrideBp;
  const { data: created, error: e1 } = await sb.from("orders").insert(head).select("order_no").single();
  if (e1) return { error: t("order.saveFailed", { reason: reason(e1, t) }) };
  const { error: e2 } = await sb.from("order_lines").insert(o.lines.map(l => ({ order_id: id, sku: l.sku, unit: l.unit,
    qty_ordered: l.qty, unit_price: l.price, price_source: l.source === "none" ? "manual" : l.source })));
  if (e2) return { error: t("order.savePartial", { no: created.order_no, reason: reason(e2, t) }) };
  const { data: saved, error: e3 } = await sb.from("orders").update({ status: "confirmed" }).eq("id", id)
    .select("order_no, grand_total").single();
  if (e3) return { error: t("order.savePartial", { no: created.order_no, reason: reason(e3, t) }) };
  return { orderNo: saved.order_no, grandTotal: Number(saved.grand_total) };
}
