# Đưa app cách 2 lên Cloudflare Workers (gói miễn phí)

- `worker.js` là phần duy nhất chạy trên Cloudflare. Nó làm 3 việc:
  - gửi các file giao diện. Các file trong `dist/app` được `gen-assets.mjs` gói sẵn vào `assets.gen.js` (file sinh tự động, không đưa lên GitHub);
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
node cloudflare/gen-assets.mjs
```

```bash
cd cloudflare && npx wrangler@4.171.0 deploy
```

Cần token Cloudflare quyền hẹp (Workers Scripts: Edit, Account Settings: Read), có hạn dùng. Token nằm trong Network secret của môi trường đám mây; AI không thấy giá trị.

## Vì sao không dùng phần "Static Assets" riêng của Cloudflare

Bước tải file của phần đó dùng một vé tạm, gửi trong cùng ô `Authorization`. Proxy bảo mật của môi trường đám mây đè token lên ô này, nên lần tải nào cũng bị từ chối (401). Gói file vào worker chỉ cần đúng một token quyền hẹp. App hiện nhỏ (khoảng 130 KB sau nén), nằm xa giới hạn của gói miễn phí.
