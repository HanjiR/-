// Dùng chung cho các bộ thử trình duyệt (Codex 5ebca6e mục 1, 17/12/2026): máy chủ Supabase giả trả số đếm (Content-Range)
// và chia trang theo offset/limit như PostgREST thật, vì app nay tải theo trang và đối chiếu số đếm.
// Dùng: const dem = require("./mock_dem.cjs");  pg.route(url, async rt0 => { const rt = dem(rt0); ... })
module.exports = function dem(rt) {
  const req = rt.request();
  return {
    request: () => req,
    abort: (...a) => rt.abort(...a),
    continue: (...a) => rt.continue(...a),
    fallback: (...a) => rt.fallback(...a),
    fulfill(o) {
      o = Object.assign({}, o);
      const h = Object.assign({ "access-control-allow-origin": "*", "access-control-expose-headers": "content-range" }, o.headers || {});
      // Hỏi số đếm mà máy chủ giả trả null (hàm trả danh sách chưa có dữ liệu giả): như PostgREST thật, coi là danh sách rỗng.
      if (o.json === null && /count=exact/.test(req.headers()["prefer"] || "")) o.json = [];
      if (Array.isArray(o.json) && !h["content-range"]) {
        const u = new URL(req.url()), off = Number(u.searchParams.get("offset") || 0);
        const lim = u.searchParams.get("limit") === null ? Infinity : Number(u.searchParams.get("limit"));
        const all = o.json, page = all.slice(off, off + lim);
        h["content-range"] = (page.length ? `${off}-${off + page.length - 1}` : "*") + "/" + all.length;
        o.json = page;
      }
      o.headers = h;
      return rt.fulfill(o);
    },
  };
};
