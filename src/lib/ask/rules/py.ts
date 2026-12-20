// Python's spelling of a few values, so messages and answers read exactly as keystone.ask writes
// them (pinned by fixtures/ask_parity.json).

/** repr() of a str: single quotes unless the text holds ' and no ". */
export function pyRepr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "\\") out += "\\\\";
    else if (ch === q) out += `\\${q}`;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, "0")}`;
    else out += ch;
  }
  return q + out + q;
}

/** str.format with named fields only ({name}); unknown fields stay as written. */
export const pyFormat = (template: string, vars: Record<string, string>) =>
  template.replace(/\{([a-z_]+)\}/g, (m, k: string) => (k in vars ? vars[k]! : m));

/** f"{v:.4g}" */
export function pyG4(v: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "nan" : v > 0 ? "inf" : "-inf";
  if (v === 0) return Object.is(v, -0) ? "-0" : "0";
  const [mant, e] = v.toExponential(3).split("e");
  const exp = Number(e);
  if (exp < -4 || exp >= 4) {
    const m = mant!.replace(/\.?0+$/, "");
    return `${m}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  return v.toFixed(Math.max(0, 3 - exp)).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** engine._show: how a result value reads in an answer. `float` marks a float column. */
export function pyShow(v: unknown, float = false): string {
  if (v === null || v === undefined) return "no value";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number" && (float || !Number.isInteger(v))) return pyG4(v);
  return String(v);
}

/** json.dumps(indent=1, sort_keys=True, ensure_ascii=True), then <, > escaped (llm.prompt). */
export function dataBlock(data: unknown, preamble: string, label = "data"): string {
  const body = pyDumps(data, 0).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  return `${preamble}\n<${label}>\n${body}\n</${label}>`;
}

function pyString(s: string): string {
  return JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function pyDumps(v: unknown, depth: number): string {
  const pad = (n: number) => "\n" + " ".repeat(n);
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "null";
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "string") return pyString(v);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    return "[" + v.map((x) => pad(depth + 1) + pyDumps(x, depth + 1)).join(",") + pad(depth) + "]";
  }
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o).sort();
  if (!keys.length) return "{}";
  return "{" + keys.map((k) => pad(depth + 1) + pyString(k) + ": " + pyDumps(o[k], depth + 1)).join(",") + pad(depth) + "}";
}
