#!/bin/bash
# Bài thử "trước ngày mở tài khoản nhân viên" (27/12/2026, docs/truoc-nhan-vien.md). Số giả, cụm PostgreSQL tạm, không nối mạng.
# Nhiều bài CỐ Ý TRƯỢT: mỗi dòng "KHÔNG ĐẠT" là một việc còn phải sửa. Đã sửa trên nhánh này (27/12/2026), phải đạt: R04, A2, C2, C02.
#   quyen:      bảng vai trò x quyền và hàm x vai trò, gọi thẳng máy chủ
#   tai_hien:   VET (vết, lý do sửa đơn), R01, R02, C3, C4 ở máy chủ, nhiều phiên thật
#   khoa_duyet: C02, app cũ và app mới duyệt cùng lúc trên hai kết nối thật
#   trinh_duyet: năm vai mở app thật; A2, A4, R01, R04, C1, C2, C4 trên app thật
# Chạy hết: bash scripts/thu_truoc_nhan_vien.sh     Chạy một bài: BAI=quyen bash scripts/thu_truoc_nhan_vien.sh   (trinh_duyet: thêm MUC=R04,C1; HH86_APP=<thư mục app khác>)
set -u
D=$(cd "$(dirname "$0")" && pwd)
mot() { env BAI="truoc_nhan_vien/$1" MUC="$2" CONG="$3" bash "$D/thu_trinh_duyet_ncc.sh"; }
if [ -n "${BAI:-}" ]; then mot "$BAI" "${MUC:-}" "${CONG:-8893}"; exit $?; fi
RA=$(mktemp -d); trap 'rm -r "$RA"' EXIT
CO_KQ="^(QUYỀN|MÁY CHỦ|APP):"
# Cụm tạm chọn cổng ngẫu nhiên, chạy nhiều cụm cùng lúc có khi trùng cổng nên không mở được: phần nào không ra kết quả thì chạy lại một lần.
phan() { mot "$1" "$2" "$3" >"$4" 2>&1; local ma=$?; grep -qE "$CO_KQ" "$4" && return $ma; mot "$1" "$2" "$3" >"$4" 2>&1; }
i=0; ds=()
for x in quyen: tai_hien: khoa_duyet: trinh_duyet:VAI trinh_duyet:A2 trinh_duyet:A4,C1,C2 trinh_duyet:R01,C4 trinh_duyet:R04; do
  i=$((i + 1)); phan "${x%%:*}" "${x#*:}" $((8893 + i)) "$RA/$i" & ds+=($!); echo "$x" >"$RA/$i.ten"; sleep 0.3
done
hong=0; for p in "${ds[@]}"; do wait "$p" || hong=1; done
for n in $(seq "$i"); do cat "$RA/$n"; done; echo; echo "===== TÓM TẮT ====="
for n in $(seq "$i"); do grep -hE "$CO_KQ" "$RA/$n" || { echo "KHÔNG CHẠY ĐƯỢC: $(cat "$RA/$n.ten") (chưa có kết quả, không tính là đạt)"; hong=1; }; done
exit $hong
