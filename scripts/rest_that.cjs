// Cửa REST tối giản trước CSDL PostgreSQL THẬT, cho bài thử trình duyệt cần mọi chốt của máy chủ chạy thật (27/12/2026, bài "hai máy").
// Làm như PostgREST ở những phần app dùng: đọc bảng (chọn cột, lọc eq/neq/is/in/gt/gte/lt/lte, sắp xếp, số đếm), thêm, sửa, gọi hàm; đúng vai, đúng quyền cột.
// Dùng: const cua = moCua(lệnh psql); await cua.q(sql) (quyền quản trị); await cua.goi(uid, sql) ({ status, json }); await cua.xuLy(uid, route).
// Một tiến trình psql sống suốt bài, các câu chạy lần lượt. Dữ liệu giả, cụm tạm.
const { spawn } = require("child_process");
const js = v => v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : "'" + (typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "''") + "'";
const ten = s => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error("tên lạ: " + s); return s; };
const RIENG = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);

module.exports = function moCua(PSQL) {
  const p = spawn(PSQL[0], [...PSQL.slice(1), "-X", "-q", "-At"], { stdio: ["pipe", "pipe", "pipe"] });
  let ra = "", loi = "", so = 0;
  const cho = [];
  const xem = () => {
    while (cho.length) {
      const m = "@@" + cho[0].so + "@@\n", i = ra.indexOf(m);
      if (i < 0) return;
      const kq = ra.slice(0, i).trim(), c = cho.shift(); ra = ra.slice(i + m.length);
      setTimeout(() => { const l = loi; loi = ""; if (/ERROR|FATAL/.test(l)) c.hong(new Error(l + "\n" + c.sql.slice(0, 600))); else c.xong(kq); }, 0);
    }
  };
  p.stdout.setEncoding("utf8"); p.stderr.setEncoding("utf8");
  p.stdout.on("data", d => { ra += d; xem(); }); p.stderr.on("data", d => { loi += d; });
  let hang = Promise.resolve();
  // Lần lượt từng câu: lỗi của câu nào về đúng câu đó.
  const gui = sql => new Promise((xong, hong) => { const n = ++so; cho.push({ so: n, sql, xong, hong }); p.stdin.write(sql.trim().replace(/;?$/, ";") + `\n\\echo @@${n}@@\n`); });
  const q = sql => { const x = hang.then(() => gui(sql)); hang = x.catch(() => null); return x; };
  const san = q(`create or replace function public.t_goi(s text) returns json language plpgsql as $f$ declare v json; d text;
    begin execute s into v; set constraints all immediate; return json_build_object('ok', true, 'v', v);
    exception when others then get stacked diagnostics d = pg_exception_detail; return json_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm, 'details', d); end $f$;
    grant execute on function public.t_goi(text) to authenticated;`)
    .then(() => q(`select coalesce(json_object_agg(proname, json_build_object('bo', proretset, 'kieu', prorettype::regtype::text)), '{}') from pg_proc where pronamespace = 'public'::regnamespace and proname like 'hh86%'`))
    .then(JSON.parse);
  async function goi(uid, sql) {
    await san;
    const o = JSON.parse(await q(`begin; select set_config('request.jwt.claim.sub', '${uid}', true) \\g /dev/null
      set local role authenticated; select public.t_goi($q$${sql}$q$); commit`));
    return o.ok ? { status: 200, json: o.v } : { status: o.code === "42501" ? 403 : 400, json: { code: o.code, message: o.message, details: o.details || null, hint: null } };
  }
  function loc(b, sp) {
    const dk = [], PHEP = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
    for (const [k, v] of sp.entries()) {
      if (RIENG.has(k)) continue;
      const m = v.match(/^(not\.)?(eq|neq|gt|gte|lt|lte|is|in)\.(.*)$/s); if (!m) throw new Error("lọc lạ: " + k + "=" + v);
      const c = `${b}.${ten(k)}`, x = m[3];
      const y = m[2] === "is" ? `${c} is ${ten(x)}` : m[2] === "in" ? `${c} in (${x.slice(1, -1).split(",").map(s => js(s.replace(/^"|"$/g, ""))).join(", ")})` : `${c} ${PHEP[m[2]]} ${js(x)}`;
      dk.push(`${m[1] ? "not " : ""}(${y})`);
    }
    return dk.length ? " where " + dk.join(" and ") : "";
  }
  const cot = (b, sp) => (sp.get("select") || "*").split(",").map(c => c.trim() === "*" ? b + ".*" : `${b}.${ten(c.trim())}`).join(", ");
  function xep(sp) {
    const o = sp.get("order"); if (!o) return "";
    return " order by " + o.split(",").map(x => { const [c, ...r] = x.split("."); return ten(c) + (r.includes("desc") ? " desc" : "") + (r.includes("nullsfirst") ? " nulls first" : r.includes("nullslast") ? " nulls last" : ""); }).join(", ");
  }
  async function chay(uid, pt, duong, sp, than) {
    const b = ten(duong.split("/").pop());
    if (duong.includes("/rpc/")) {
      const h = (await san)[b]; if (!h) return { status: 404, json: { code: "PGRST202", message: "Could not find the function public." + b, details: null, hint: null } };
      const g = `public.${b}(${Object.entries(than || {}).map(([k, v]) => `${ten(k)} => ${js(v)}`).join(", ")})`;
      return goi(uid, h.bo ? `select coalesce(json_agg(x), '[]') from ${g} x` : h.kieu === "void" ? `select null::json from (select ${g}) y` : `select to_json(${g})`);
    }
    if (pt === "GET" || pt === "HEAD") return goi(uid, `select coalesce(json_agg(x), '[]') from (select ${cot("t", sp)} from public.${b} t${loc("t", sp)}${xep(sp)}) x`);
    const ds = [].concat(than), c = [...new Set(sp.get("columns") ? sp.get("columns").split(",").map(s => s.replace(/"/g, "")) : ds.flatMap(x => Object.keys(x)))].map(ten);
    const ve = sp.get("select") ? cot("t", sp) : "t.*", ket = "select coalesce(json_agg(x), '[]') from x";
    if (pt === "POST") {
      const k = await goi(uid, `with x as (insert into public.${b} as t (${c.join(", ")}) select ${c.join(", ")} from json_populate_recordset(null::public.${b}, ${js(ds)}) returning ${ve}) ${ket}`);
      if (k.status === 200) k.status = 201;
      return k;
    }
    if (pt === "PATCH") return goi(uid, `with x as (update public.${b} t set ${c.map(k => `${k} = y.${k}`).join(", ")} from (select * from json_populate_record(null::public.${b}, ${js(than)})) y${loc("t", sp)} returning ${ve}) ${ket}`);
    return { status: 405, json: { message: "không có" } };
  }
  const xuLy = rt => { const r = rt.request(), u = new URL(r.url()), pt = r.method(); return { pt, ten: u.pathname.split("/").pop(), than: pt === "POST" || pt === "PATCH" ? r.postDataJSON() : null, chay: uid => chay(uid, pt, u.pathname, u.searchParams, pt === "POST" || pt === "PATCH" ? r.postDataJSON() : null) }; };
  // Trả như PostgREST: một dòng khi xin object, kèm số đếm.
  function tra(rt, k) {
    const mot = /pgrst\.object/.test(rt.request().headers().accept || ""), ham = rt.request().url().includes("/rpc/");
    if (k.status < 300 && mot && !ham) k = k.json.length === 1 ? { status: k.status, json: k.json[0] } : { status: 406, json: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null } };
    const n = Array.isArray(k.json) ? k.json.length : 1;
    return rt.fulfill({ status: k.status, json: k.json === undefined ? null : k.json, headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "Content-Range", "content-range": n ? `0-${n - 1}/${n}` : "*/0" } });
  }
  return { q, goi, xuLy, tra, js, dong: () => p.stdin.end() };
};
