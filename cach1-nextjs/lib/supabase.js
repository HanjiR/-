// Kết nối Supabase PHÍA MÁY CHỦ (chạy trên Cloudflare). Trình duyệt không bao giờ thấy khóa.
// Khóa công khai đọc từ biến môi trường chủ dán trên Cloudflare; phiên đăng nhập lưu trong cookie.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

function config() {
  const url = process.env.SUPABASE_URL || "";
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key || key.startsWith("sb_secret_")) return null;
  return { url, key };
}

export async function supabaseServer() {
  const cfg = config();
  if (!cfg) return null;
  const store = await cookies();
  return createServerClient(cfg.url, cfg.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: list => {
        // Trong trang (server component) không ghi được cookie; chỉ ghi được trong server action.
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {}
      },
    },
  });
}
