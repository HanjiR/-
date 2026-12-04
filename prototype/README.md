# Bản mẫu bấm thử — Bước 0a

- Chỉ có giao diện. **Dữ liệu giả, không có cơ sở dữ liệu, không lưu gì, không cần khóa bí mật.**
- Có 2 màn hình: **Danh sách khách** và **Nhập đơn**.
- Chữ trên giao diện nằm trong `messages/vi.json`. Dữ liệu giả nằm trong `data/fake-data.json`.

## Chạy thử trên máy tính

Mở cửa sổ dòng lệnh trong thư mục `prototype`, chạy lệnh dưới đây, rồi mở trình duyệt vào địa chỉ http://localhost:8765. Không mở thẳng file `index.html` được, vì trình duyệt chặn việc đọc hai file `.json`.

```bash
python3 -m http.server 8765
```
