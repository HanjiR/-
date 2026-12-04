// Màn 2: nhập đơn. Máy chủ nạp dữ liệu (khách, giá), phần bấm chọn và tính tiền chạy trên điện thoại.
import { t } from "../../lib/i18n";
import { requireModel, Shell, ErrorBox } from "../shell";
import OrderForm from "./order-form";

export const dynamic = "force-dynamic";

export default async function OrderPage({ searchParams }) {
  const sp = await searchParams;
  const r = await requireModel();
  if (r.configError) return <ErrorBox text={t("app.configMissing")} />;
  if (r.loadError) return <Shell me={r.me} active="order"><ErrorBox text={r.loadError} /></Shell>;
  return <Shell me={r.me} active="order"><OrderForm D={r.D} initialCustomerId={sp.c || null} meName={r.me.full_name} /></Shell>;
}
