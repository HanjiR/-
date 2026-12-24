// Đóng gói bản bấm thử màn Kho thành MỘT tệp HTML mở là chạy: app thật trong app/ + máy chủ giả (gia_lap.js) + dữ liệu giả của bộ thử.
// Chạy: node prototype/kho/dong_goi.cjs [tệp ra]   (mặc định dist/kho-bam-thu.html; dist/ không đưa vào repo). Không dùng khóa nào, không gửi gì ra mạng.
const fs = require("fs"), path = require("path"), goc = path.join(__dirname, "..", ".."), app = path.join(goc, "app");
const { taoDuLieu, RPC, U } = require("../../scripts/mock_bo_cuc.cjs"), dem = require("../../scripts/mock_dem.cjs");
const doc = f => fs.readFileSync(path.join(app, f), "utf8"), ra = process.argv[2] || path.join(goc, "dist", "kho-bam-thu.html");
const js = s => `<script>\n${s.replace(/<\/script/gi, "<\\/script")}\n</script>`;
const nguon = fs.readFileSync(path.join(goc, "scripts", "mock_dem.cjs"), "utf8").split("function dem(")[0];
const kieu = f => doc(f).replace(/url\((["']?)([^)"']+\.(png|woff2|svg))\1\)/g, (x, q, p, d) => { const t = path.join(app, p); return fs.existsSync(t) ? `url(data:${{ png: "image/png", woff2: "font/woff2", svg: "image/svg+xml" }[d]};base64,${fs.readFileSync(t).toString("base64")})` : x; });
// Dữ liệu tính theo ngày lúc đóng gói sẽ cũ đi, nên dời hết ngày về hôm mở tệp.
const chu = fs.readFileSync(path.join(__dirname, "chu.vi.js"), "utf8");
const duLieu = `${nguon}\n(() => { const T = ${JSON.stringify(taoDuLieu())}, d0 = Date.parse("${new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)}"), d1 = Date.parse(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)), doi = d1 - d0;
  if (doi > 0) for (const b of Object.values(T)) if (Array.isArray(b)) for (const r of b) for (const k in r) if (k !== "effective_from" && /^\\d{4}-\\d\\d-\\d\\d(T|$)/.test(r[k] || "")) r[k] = new Date(Date.parse(r[k].slice(0, 10)) + doi).toISOString().slice(0, 10) + r[k].slice(10);
  window.HH86_GIA = { T, RPC: ${JSON.stringify(RPC)}, U: "${U}", page }; })();`;
let h = doc("index.html").replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, "").replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${kieu(f)}\n</style>`)
  .replace("</head>", () => `<style>#thu-thanh{padding:8px 12px;background:#fff3c4;color:#5a4300;font-size:13px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}#thu-thanh select{height:32px}#env-banner{display:none!important}</style>\n</head>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => f === "config.js" ? js(`window.HH86_CONFIG={supabaseUrl:"https://mock.supabase.co",supabaseKey:"gia"};`) + js(chu) + js(duLieu) + js(fs.readFileSync(path.join(__dirname, "gia_lap.js"), "utf8")) : js(doc(f)));
fs.mkdirSync(path.dirname(ra), { recursive: true }); fs.writeFileSync(ra, h); console.log(ra + " " + Math.round(h.length / 1024) + " KB");
