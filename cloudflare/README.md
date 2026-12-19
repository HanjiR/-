# Đưa app cách 2 lên Cloudflare Workers (gói miễn phí)

Có **hai Worker riêng**, cùng một mã app, khai báo chung trong `wrangler.jsonc` (thêm 19/12/2026):

| Worker | Lệnh `--env` | Project Supabase | Dải trên cùng của app |
|---|---|---|---|
| `hh86-app` (bản thử) | `--env=""` | chạy thử `dvqauolygeecxtdzzcqy` (dữ liệu giả) | vàng: **BẢN CHẠY THỬ · dữ liệu giả** |
| `hh86-chinh-thuc` (bản chính thức) | `--env=chinh` | "HH86 chính thức" `gxzivzfmajnqfpwasiuf` (dữ liệu thật) | xanh: **BẢN CHÍNH THỨC · dữ liệu thật** |

> **Quy tắc cố định: hai Worker giữ hai địa chỉ riêng mãi mãi** (ghi 19/12/2026, Codex soát `7938869..8a80bd7` B01)
>
> - `hh86-app` (địa chỉ `hh86-app.….workers.dev`) **chỉ bao giờ** trỏ vào project chạy thử. **Không bao giờ** đổi `SUPABASE_URL` hay `HH86_ENV` của `hh86-app` sang project chính thức, kể cả tạm thời hay "để thử".
> - **Không bao giờ dùng lại địa chỉ bản thử cho dữ liệu thật:** không đổi tên Worker để bản chính thức nhận địa chỉ `hh86-app…`, không gắn địa chỉ hay tên miền của bản thử vào `hh86-chinh-thuc`, không đưa đường link bản thử cho nhân viên dùng thật.
> - `hh86-chinh-thuc` chỉ trỏ vào project "HH86 chính thức".
> - Vì sao: điện thoại và trình duyệt nhớ theo địa chỉ (app đã cài ra màn hình chính, dấu trang, bộ nhớ đệm, bản nháp). Một địa chỉ đổi từ dữ liệu giả sang dữ liệu thật thì người đang thử có thể ghi thật mà tưởng là thử, hoặc ngược lại.
> - Cần đổi thì làm **Worker mới, địa chỉ mới**, chủ duyệt, ghi vào `docs/plan.md`. Không sửa `du-an.mjs` hay `wrangler.jsonc` để đổi chỗ trỏ của Worker đang có.

- `worker.js` là phần duy nhất chạy trên Cloudflare. Nó làm 3 việc:
  - gửi các file giao diện. Các file trong `dist/app` được `gen-assets.mjs` gói sẵn vào `assets.gen.js` (file sinh tự động, không đưa lên GitHub);
  - trả về `/config.js` từ cài đặt của Worker: địa chỉ Supabase, khóa công khai chủ đã dán, và **bản nào** (`env`);
  - gắn các header bảo mật: chặn nhúng trang, chỉ cho nói chuyện với Supabase, báo máy tìm kiếm không lưu trang.
- **Bản nào:** mỗi Worker có biến `HH86_ENV` (`thu` hoặc `chinh`) đặt trong `wrangler.jsonc`, cạnh `SUPABASE_URL`. `worker.js` chỉ báo một bản khi `HH86_ENV` và `SUPABASE_URL` cùng chỉ đúng bản đó (danh sách trong `du-an.mjs`). Lệch nhau, thiếu, hoặc địa chỉ lạ thì app hiện **dải đỏ "KHÔNG XÁC ĐỊNH ĐƯỢC ĐANG Ở BẢN NÀO…"**: gặp dải đỏ thì không ghi gì, báo lỗi theo mẫu.
- Khóa công khai Supabase **không nằm trong code**. Chủ dán nó trên trang Cloudflare **của từng Worker**: Workers & Pages → tên Worker → Settings → Variables and Secrets, tên `SUPABASE_PUBLISHABLE_KEY`, loại **Secret**. Khóa của project nào dán vào đúng Worker của project đó.
- `worker.js` chỉ trả ra khóa công khai (`sb_publishable_…` hoặc khóa anon kiểu cũ). Lỡ dán khóa bí mật thì nó không trả khóa ra, và app báo "chưa cài khóa".
- `keep_vars: true` (áp dụng cho cả hai Worker): mỗi lần đưa bản mới lên, Cloudflare giữ nguyên các biến chủ đã dán.

## Đưa bản mới lên

Hai bước đầu giống nhau cho cả hai nơi (đóng gói app, rồi gói vào worker):

```bash
HH86_CONFIG_FROM_SERVER=1 node app/build.mjs
```

```bash
node cloudflare/gen-assets.mjs
```

Rồi chọn **đúng một** nơi:

- Bản thử (`hh86-app`, dữ liệu giả):

```bash
cd cloudflare && npx wrangler@4.171.0 deploy --env=""
```

- Bản chính thức (`hh86-chinh-thuc`, dữ liệu thật). **Chỉ làm khi chủ đã duyệt đưa lên bản chính thức** (quy tắc 9 trong CLAUDE.md):

```bash
cd cloudflare && npx wrangler@4.171.0 deploy --env=chinh
```

Luôn ghi rõ `--env`. Thiếu `--env` thì wrangler đưa lên bản thử và báo cảnh báo; không dựa vào mặc định.

Cần token Cloudflare quyền hẹp (Workers Scripts: Edit, Account Settings: Read), có hạn dùng. Token nằm trong Network secret của môi trường đám mây; AI không thấy giá trị.

### Kiểm sau khi đưa lên

1. Mở địa chỉ `….workers.dev` của đúng Worker: dải trên cùng đúng màu, đúng chữ (vàng "BẢN CHẠY THỬ" hay xanh "BẢN CHÍNH THỨC"). Dải đỏ "KHÔNG XÁC ĐỊNH ĐƯỢC ĐANG Ở BẢN NÀO" là cài sai: dừng, báo lỗi.
2. So từng tệp trên mạng với `dist/app` (cùng mã phiên bản trong thẻ `hh86-build` của trang chính).
3. Ghi lại Version ID mới và Version ID cũ (để quay lại) vào `docs/plan.md`.

### Lần đầu dựng Worker chính thức

1. Chủ duyệt, rồi chạy lệnh đưa lên bản chính thức ở trên. Lần đầu Cloudflare tạo Worker `hh86-chinh-thuc`; lúc này app báo "chưa cài khóa" (chưa có khóa) và chưa hiện dải bản nào.
2. Chủ mở Supabase project "HH86 chính thức" → Project Settings → API Keys, chép khóa **Publishable** (`sb_publishable_…`). Không chép khóa Secret.
3. Chủ dán vào Cloudflare → Workers & Pages → `hh86-chinh-thuc` → Settings → Variables and Secrets → Add: tên `SUPABASE_PUBLISHABLE_KEY`, loại **Secret**. Không dán vào chat.
4. Mở lại app: phải hiện dải xanh "BẢN CHÍNH THỨC · dữ liệu thật" và màn đăng nhập.

### Quay lại bản trước

Mỗi Worker có danh sách phiên bản riêng. Cloudflare → Workers & Pages → tên Worker → Deployments → chọn bản trước → Rollback. Hoặc:

```bash
cd cloudflare && npx wrangler@4.171.0 rollback <Version ID cũ> --env=""
```

(bản chính thức thì `--env=chinh`). Quay lại app không quay lại cơ sở dữ liệu: migration đã chạy thì giữ nguyên.

## Vì sao không dùng phần "Static Assets" riêng của Cloudflare

Bước tải file của phần đó dùng một vé tạm, gửi trong cùng ô `Authorization`. Proxy bảo mật của môi trường đám mây đè token lên ô này, nên lần tải nào cũng bị từ chối (401). Gói file vào worker chỉ cần đúng một token quyền hẹp. App hiện nhỏ (khoảng 390 KB sau nén, đo 19/12/2026), nằm xa giới hạn 3 MB của gói miễn phí.
