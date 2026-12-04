# App HH86 – cách 1 (Next.js trên Cloudflare, qua OpenNext)

Bản để **so sánh** ở Bước 0 (mục 1.5 của `docs/plan.md`). Có cùng 2 màn hình và cùng luật quyền (RLS) với cách 2. Khi chủ chốt cách nào thì xóa code của cách kia.

## Khác cách 2 ở đâu

- Máy chủ trên Cloudflare dựng trang rồi gửi về điện thoại. Mọi lần đọc và ghi Supabase đều chạy **phía máy chủ**, nên trình duyệt không thấy cả khóa công khai.
- Phiên đăng nhập lưu trong cookie, do `@supabase/ssr` quản lý.
- Phần tính toán (`logic.js`), chữ tiếng Việt và giao diện **dùng chung** với cách 2. `npm run sync` chép chúng từ `app/` sang, nên không phải sửa hai nơi.

## Chạy

```bash
npm install
npm run build      # đóng gói Next.js
npm run preview    # đóng gói cho Cloudflare rồi chạy thử ở máy
npm run deploy     # đưa lên Cloudflare (chỉ khi chủ duyệt)
```

Cần 2 biến môi trường: `SUPABASE_URL` (đã có trong `wrangler.jsonc`) và `SUPABASE_PUBLISHABLE_KEY`. Trên Cloudflare, chủ dán khóa công khai vào phần Secrets của worker `hh86-cach1`, không dán vào code hay chat.
