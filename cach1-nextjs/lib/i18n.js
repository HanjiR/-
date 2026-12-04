import M from "./shared/vi.json";
export const messages = M;
export function t(key, vars) {
  let s = M[key];
  if (s === undefined) return key;
  if (vars) for (const k in vars) s = s.split("{" + k + "}").join(String(vars[k]));
  return s;
}
