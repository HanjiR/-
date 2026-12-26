#!/bin/bash
# Bài thử "hai máy" (27/12/2026, 27 mục A1–C6): app THẬT, máy chủ PostgreSQL THẬT trên một cụm tạm, máy thứ hai ghi thẳng vào CSDL trong lúc tấm đang mở.
# Mọi tên, số tiền là dữ liệu giả. Nội dung: scripts/thu_trinh_duyet_hai_may.cjs. Dựng cụm: dùng chung scripts/thu_trinh_duyet_ncc.sh.
# Chạy: bash scripts/thu_trinh_duyet_hai_may.sh    (CONG=<cổng web>; MUC=A1,B7 chỉ chạy vài mục; KHO=1440 chỉ một khổ; HH86_APP=<thư mục app> để thử bản app khác)
exec env BAI=thu_trinh_duyet_hai_may bash "$(dirname "$0")/thu_trinh_duyet_ncc.sh"
