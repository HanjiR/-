import "./globals.css";
import "./extra.css";
import { t } from "../lib/i18n";

export const metadata = { title: t("app.title"), robots: { index: false, follow: false } };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0b6e8a" };

export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body>
        <div className="banner">{t("app.banner")} · Next.js</div>
        {children}
      </body>
    </html>
  );
}
