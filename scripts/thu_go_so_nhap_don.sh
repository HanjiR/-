#!/bin/bash
# Bộ thử cố định "Gõ số nào, tiền theo số đó" của màn Nhập đơn (28/12/2026). SỬA MÀN NHẬP ĐƠN THÌ PHẢI CHẠY BỘ NÀY (docs/plan.md).
# App THẬT, cụm PostgreSQL TẠM, Chrome 390, Chrome 1440, Chrome 390 chạm cảm ứng (cham390) và WebKit thật. iPhone thật: chưa chạy, thử tay. Nội dung: scripts/thu_go_so_nhap_don.cjs. Dữ liệu giả.
# Chạy: bash scripts/thu_go_so_nhap_don.sh     (MAY=chrome390,webkit; CA=luong/luu,C05; CONG=<cổng web>; HH86_APP=<thư mục app>)
# WebKit cần gói webkit2gtk-driver, xvfb, openbox. Thiếu thì vẫn chạy Chrome nhưng ghi rõ THIẾU WebKit và trả mã 77: chưa tính là đạt.
cd "$(dirname "$0")/.."
if command -v xvfb-run >/dev/null && command -v openbox >/dev/null; then
  exec xvfb-run -a sh -c 'openbox 2>/dev/null & sleep 1; BAI=thu_go_so_nhap_don bash scripts/thu_trinh_duyet_ncc.sh'
fi
exec env BAI=thu_go_so_nhap_don bash scripts/thu_trinh_duyet_ncc.sh
