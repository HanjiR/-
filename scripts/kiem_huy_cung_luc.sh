#!/bin/bash
# C08 (29/12/2026): duyệt hủy đơn cùng lúc với trả hàng, giao thiếu, đổi giá, Sửa ghi sai... trên một cụm PostgreSQL TẠM, hai kết nối thật. Dữ liệu giả.
# Nội dung: scripts/kiem_huy_cung_luc.cjs. Chạy: bash scripts/kiem_huy_cung_luc.sh     (HH86_APP=<thư mục app> để thử bản app khác)
exec env BAI=kiem_huy_cung_luc bash "$(dirname "$0")/thu_trinh_duyet_ncc.sh"
