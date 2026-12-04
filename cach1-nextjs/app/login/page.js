import { redirect } from "next/navigation";
import { t } from "../../lib/i18n";
import { signIn } from "../actions";
import { supabaseServer } from "../../lib/supabase";

const ERR = { required: "login.required", invalid: "login.invalid", tooMany: "login.tooMany", failed: "login.failed",
  noAccess: "login.noAccess", config: "app.configMissing" };

export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  if (sb) { const { data: { user } } = await sb.auth.getUser(); if (user && !sp.e) redirect("/"); }
  const err = ERR[sp.e];
  return (
    <section className="screen login" aria-labelledby="login-title">
      <h1 id="login-title">{t("login.title")}</h1>
      <p className="muted small">{t("login.subtitle")}</p>
      <form action={signIn}>
        <label className="field"><span>{t("login.email")}</span>
          <input name="email" type="email" autoComplete="username" inputMode="email" /></label>
        <label className="field"><span>{t("login.password")}</span>
          <input name="password" type="password" autoComplete="current-password" /></label>
        {err && <p className="error small" role="alert" id="login-error">{t(err)}</p>}
        <button type="submit" className="primary big" id="login-submit">{t("login.submit")}</button>
      </form>
      <p className="muted small center">{t("login.forgot")}</p>
    </section>
  );
}
