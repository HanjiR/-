// Khung chung khi đã đăng nhập: dòng tên + đăng xuất ở trên, 2 tab ở dưới.
import Link from "next/link";
import { redirect } from "next/navigation";
import { t } from "../lib/i18n";
import { signOut } from "./actions";
import { supabaseServer } from "../lib/supabase";
import { currentUser, loadModel, reason } from "../lib/data";

export async function requireModel() {
  const sb = await supabaseServer();
  if (!sb) return { configError: true };
  const me = await currentUser(sb);
  if (!me) redirect("/login");
  if (me.noAccess) redirect("/login?e=noAccess");
  try { return { me, D: await loadModel(sb) }; } catch (e) { return { me, loadError: reason(e, t) }; }
}

export function Shell({ me, active, children }) {
  const role = t("role." + me.role);
  return (
    <>
      <header className="topbar">
        <span id="who" className="small">{me.full_name === role ? me.full_name : me.full_name + " · " + role}</span>
        <form action={signOut}><button type="submit" id="logout" className="link">{t("header.logout")}</button></form>
      </header>
      <main>{children}</main>
      <nav className="tabbar">
        <Link className={"tab" + (active === "customers" ? " active" : "")} href="/">{t("nav.customers")}</Link>
        <Link className={"tab" + (active === "order" ? " active" : "")} href="/order">{t("nav.newOrder")}</Link>
      </nav>
    </>
  );
}

export function ErrorBox({ text }) {
  return <p className="error center" role="alert">{text}</p>;
}
