import { Fragment, type CSSProperties, type ReactNode } from "react";

// Every figure on the site goes through <V>: it names the export file and the JSON Pointer the
// value came from, and keeps the raw value. tests/e2e/trace.spec.ts resolves each one against the
// built data and fails on any mismatch, and fails on any digit in <main> that is not inside a <V>
// (or an explicit <Static> for fixed facts such as a standard's version).
//
// `derive` covers counts the page computes from an array: "len", "len:key=value" or
// "len:key!=value" (values compared as text, so null is "null"). "len:a&b.0.c=x&y" matches every key;
// "range:key:lo:hi" counts numbers from lo up to, not including, hi.
export function V({
  src,
  at,
  value,
  derive,
  children,
  title,
  className,
  wrap,
}: {
  src: string;
  at: string;
  value: string | number | boolean | null;
  derive?: string;
  children?: ReactNode;
  title?: string;
  className?: string;
  // Identifiers (repo, package, table names): may wrap only after . _ / - : (see breakable).
  wrap?: boolean;
}) {
  return (
    <data
      value={String(value)}
      data-src={`${src}#${at}`}
      data-derive={derive}
      title={title}
      className={className}
      style={wrap ? ({ "--seg": longestSegment(String(value)) } as CSSProperties) : undefined}
    >
      {children ?? (wrap ? breakable(String(value)) : String(value))}
    </data>
  );
}

// Text with digits that is not an export value (a standard, a law, a fixed date in the method).
export function Static({ why, children }: { why: string; children: ReactNode }) {
  return <span data-static={why}>{children}</span>;
}

// JSON Pointer escaping for keys that contain "/" or "~".
export const ptr = (...parts: (string | number)[]) =>
  "/" + parts.map((p) => String(p).replace(/~/g, "~0").replace(/\//g, "~1")).join("/");

// Words never break inside (globals.css). An identifier such as staging.stg_registry__packages may
// wrap only after its separators: a <wbr> follows each run of . _ / - : characters.
const BREAK = /(?<=[._/:-])(?![._/:-])/;

// Advance widths (em) of Sora 600 uppercase with the title's letter-spacing, measured in the
// browser on 2026-12-28; anything unlisted counts as the widest letter.
const EM: Record<string, number> = {
  A: 0.788, B: 0.703, C: 0.814, D: 0.8, E: 0.611, F: 0.575, G: 0.847, H: 0.816, I: 0.341,
  J: 0.657, K: 0.743, L: 0.568, M: 0.969, N: 0.882, O: 0.88, P: 0.673, Q: 0.88, R: 0.735,
  S: 0.689, T: 0.625, U: 0.795, V: 0.744, W: 1.077, X: 0.728, Y: 0.67, Z: 0.665,
  "0": 0.771, "1": 0.44, "2": 0.642, "3": 0.641, "4": 0.677, "5": 0.652,
  "6": 0.693, "7": 0.611, "8": 0.672, "9": 0.693,
  "-": 0.522, ".": 0.284, "/": 0.401, ":": 0.284, "@": 1.141, _: 0.6,
};

// Width in em of the longest run that may not wrap; an identifier heading scales its font down
// so that run fits the line instead of breaking inside a word (globals.css, h1.title).
export function longestSegment(text: string): number {
  const em = (p: string) => [...p.toUpperCase()].reduce((sum, c) => sum + (EM[c] ?? 1.15), 0);
  return Math.round(Math.max(...text.split(BREAK).map(em)) * 100) / 100;
}

export function breakable(text: string): ReactNode {
  const parts = text.split(BREAK);
  return parts.length < 2 ? text : parts.map((p, i) => <Fragment key={i}>{i ? <wbr /> : null}{p}</Fragment>);
}
