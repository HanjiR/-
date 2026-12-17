// Dùng chung cho các bộ thử trình duyệt (Codex 5ebca6e mục 1, 17/12/2026): máy chủ Supabase giả trả số đếm (Content-Range)
// và chia trang như PostgREST thật, vì app nay tải theo trang và đối chiếu số đếm.
// Dùng: const dem = require("./mock_dem.cjs");  pg.route(url, async rt0 => { const rt = dem(rt0); ... })
//
// Codex a4e581a (17/12/2026):
//  - mục 1: hiểu lọc "lớn hơn khóa" (cột=gt.giá trị) và sắp xếp (order=cột.asc|desc[.nullsfirst|.nullslast]) như PostgREST,
//    vì app nay tải theo khóa (các dòng sau khóa cuối của trang trước) thay vì theo vị trí;
//  - Max rows (phương án chủ duyệt sau Codex soát 3f471f7): dem(rt, { maxRows }) cắt mỗi câu trả lời ở maxRows dòng
//    (mặc định 1.000, như Supabase mặc định), Content-Range vẫn ghi số đếm thật, như PostgREST với db-max-rows.
//  - mục 3: hàm trả danh sách json không có cột (SETOF json) thì PostgREST từ chối sắp xếp hay lọc theo cột: báo lỗi 400 như thật.
const JSON_FNS = new Set(["hh86_lan_chot_thang"]);
const RESERVED = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);

function cmpVal(a, b) {
  if (a === b) return 0;
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : 1;
  const x = String(a), y = String(b);
  if (/^-?\d+(\.\d+)?$/.test(x) && /^-?\d+(\.\d+)?$/.test(y)) return Number(x) < Number(y) ? -1 : Number(x) > Number(y) ? 1 : 0;
  return x < y ? -1 : x > y ? 1 : 0;
}
// Lọc gt và sắp xếp theo tham số của địa chỉ (các phép lọc khác do từng bộ thử tự làm như trước).
function shape(rows, sp) {
  let out = rows.slice();
  for (const [k, v] of sp.entries()) {
    if (RESERVED.has(k) || !/^gt\./.test(v)) continue;
    const val = v.slice(3);
    out = out.filter(r => r[k] !== null && r[k] !== undefined && cmpVal(r[k], val) > 0);
  }
  const ord = sp.get("order");
  if (ord) {
    const keys = ord.split(",").map(s => { const p = s.split("."); return { col: p[0], desc: p.includes("desc"), nf: p.includes("nullsfirst") ? true : p.includes("nullslast") ? false : p.includes("desc") }; });
    out.sort((a, b) => {
      for (const k of keys) {
        const x = a[k.col], y = b[k.col], xn = x === null || x === undefined, yn = y === null || y === undefined;
        if (xn || yn) { if (xn && yn) continue; return (xn ? -1 : 1) * (k.nf ? 1 : -1); }
        const c = cmpVal(x, y); if (c) return k.desc ? -c : c;
      }
      return 0;
    });
  }
  return out;
}
// Một trang như PostgREST: lọc gt, sắp xếp, offset/limit (cap: máy chủ cắt tối đa bao nhiêu dòng mỗi lần).
function page(rows, url, cap) {
  const u = new URL(url), sp = u.searchParams;
  const all = shape(rows, sp);
  const off = Number(sp.get("offset") || 0);
  let lim = sp.get("limit") === null ? Infinity : Number(sp.get("limit"));
  if (cap) lim = Math.min(lim, cap);
  const pg = all.slice(off, off + lim);
  return { rows: pg, total: all.length, range: (pg.length ? `${off}-${off + pg.length - 1}` : "*") };
}
// Lỗi như PostgREST khi hàm trả json không có cột mà bị hỏi sắp xếp/lọc theo cột. Không có lỗi thì null.
function badJsonFn(url) {
  const u = new URL(url);
  const fn = u.pathname.startsWith("/rest/v1/rpc/") ? u.pathname.split("/").pop() : null;
  if (!fn || !JSON_FNS.has(fn)) return null;
  const bad = [...u.searchParams.keys()].filter(k => k === "order" || !RESERVED.has(k));
  if (!bad.length) return null;
  const col = u.searchParams.get("order") ? u.searchParams.get("order").split(".")[0] : bad[0];
  return { status: 400, json: { code: "42703", details: null, hint: null, message: `column ${fn}.${col} does not exist` } };
}

function dem(rt, opts) {
  const req = rt.request();
  const maxRows = (opts && opts.maxRows) || 1000;
  return {
    request: () => req,
    abort: (...a) => rt.abort(...a),
    continue: (...a) => rt.continue(...a),
    fallback: (...a) => rt.fallback(...a),
    fulfill(o) {
      o = Object.assign({}, o);
      const h = Object.assign({ "access-control-allow-origin": "*", "access-control-expose-headers": "content-range" }, o.headers || {});
      const bad = badJsonFn(req.url());
      if (bad) return rt.fulfill({ status: bad.status, headers: Object.assign({ "content-type": "application/json" }, h), body: JSON.stringify(bad.json) });
      // Hỏi số đếm mà máy chủ giả trả null (hàm trả danh sách chưa có dữ liệu giả): như PostgREST thật, coi là danh sách rỗng.
      if (o.json === null && /count=exact/.test(req.headers()["prefer"] || "")) o.json = [];
      if (Array.isArray(o.json) && !h["content-range"]) {
        const p = page(o.json, req.url(), maxRows);
        h["content-range"] = p.range + "/" + p.total;
        o.json = p.rows;
      }
      o.headers = h;
      return rt.fulfill(o);
    },
  };
}
module.exports = dem;
module.exports.page = page;
module.exports.shape = shape;
module.exports.badJsonFn = badJsonFn;
