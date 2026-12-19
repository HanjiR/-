// Hai project Supabase của HH86 (địa chỉ công khai, không phải khóa). Dùng để app hiện đúng "Bản chạy thử" hay "Bản chính thức".
// worker.js và app/build.mjs chỉ báo một bản khi địa chỉ Supabase khớp đúng bản đó; lệch nhau thì báo "không xác định" (dải đỏ).
export const DU_AN = {
  "https://dvqauolygeecxtdzzcqy.supabase.co": "thu",   // project chạy thử (dữ liệu giả)
  "https://gxzivzfmajnqfpwasiuf.supabase.co": "chinh", // project "HH86 chính thức" (tạo 19/12/2026)
};

// Trả "thu" / "chinh" khi khai báo (HH86_ENV) và địa chỉ Supabase cùng chỉ một bản; còn lại trả null.
export function banNao(supabaseUrl, khaiBao) {
  const theoDiaChi = Object.prototype.hasOwnProperty.call(DU_AN, supabaseUrl) ? DU_AN[supabaseUrl] : null;
  return theoDiaChi && theoDiaChi === khaiBao ? theoDiaChi : null;
}
