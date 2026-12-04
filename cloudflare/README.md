# Đưa app cách 2 lên Cloudflare Workers (gói miễn phí)

- Cloudflare gửi thẳng các file giao diện trong `dist/app` (do `node app/build.mjs` tạo ra).
- `worker.js` là phần nhỏ duy nhất chạy trên Cloudflare. Nó làm 2 việc:
  - trả về `/config.js` từ cài đặt chủ đã dán trên Cloudflare;
  - gắn các header bảo mật: chặn nhúng trang, chỉ cho nói chuyện với Supabase, báo máy tìm kiếm không lưu trang.
- Khóa công khai Supabase **không nằm trong code**. Chủ dán nó trên trang Cloudflare: Workers & Pages → `hh86-app` → Settings → Variables and Secrets, tên `SUPABASE_PUBLISHABLE_KEY`, loại **Secret**.
- `worker.js` chỉ trả ra khóa công khai (`sb_publishable_…` hoặc khóa anon kiểu cũ). Lỡ dán khóa bí mật thì nó không trả khóa ra, và app báo "chưa cài khóa".
- `keep_vars: true`: mỗi lần đưa bản mới lên, Cloudflare giữ nguyên các biến chủ đã dán.

## Đưa bản mới lên

```bash
HH86_CONFIG_FROM_SERVER=1 node app/build.mjs
```

```bash
cd cloudflare && npx wrangler@4.171.0 deploy
```

Cần token Cloudflare quyền hẹp (Workers Scripts: Edit, Account Settings: Read), có hạn dùng. Token nằm trong Network secret của môi trường đám mây; AI không thấy giá trị.
