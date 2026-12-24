# Bản mẫu bấm thử — Bước 0a

- Chỉ có giao diện. **Dữ liệu giả, không có cơ sở dữ liệu, không lưu gì, không cần khóa bí mật.**
- Có 2 màn hình: **Danh sách khách** và **Nhập đơn**.
- Chữ trên giao diện nằm trong `messages/vi.js`. Dữ liệu giả nằm trong `data/fake-data.js`.

## Chạy thử trên máy tính

Cách nhanh nhất: bấm đúp vào file `index.html` để mở bằng trình duyệt.

Hoặc mở cửa sổ dòng lệnh trong thư mục `prototype`, chạy lệnh dưới đây, rồi mở trình duyệt vào địa chỉ http://localhost:8765.

```bash
python3 -m http.server 8765
```

# Bản bấm thử màn Kho (24/12/2026)

`node prototype/kho/dong_goi.cjs` tạo `dist/kho-bam-thu.html`: một tệp, mở là chạy, dữ liệu giả, không lưu gì, không gọi mạng. App là mã thật ở `app/`; chỉ máy chủ là giả.
