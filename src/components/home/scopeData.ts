import type { RadarRow } from "@/lib/types";

// One dot per scored repository: [id, name, risk, criticality, sector]. Rows keep the export's rank order.
export type Dot = [id: number, name: string, risk: number, criticality: number, sector: number];
export type ScopeData = { sectors: { name: string; count: number }[]; dots: Dot[] };

const OTHER = "other";
// An ecosystem with less than this share of the dots is too thin a slice to read.
const MIN_SHARE = 0.01;

export function scopeData(rows: RadarRow[]): ScopeData {
  const scored = rows.filter((r) => r.scored && r.risk !== null);
  // A repository sits in the ecosystem of its first listed package.
  const eco = (r: RadarRow) => r.packages[0]?.split("/")[0] || OTHER;
  const counts = new Map<string, number>();
  for (const r of scored) counts.set(eco(r), (counts.get(eco(r)) ?? 0) + 1);
  const big = [...counts].filter(([n, c]) => n !== OTHER && c >= scored.length * MIN_SHARE).sort((a, b) => b[1] - a[1]);
  const rest = scored.length - big.reduce((sum, [, c]) => sum + c, 0);
  const sectors = [...big.map(([name, count]) => ({ name, count })), ...(rest ? [{ name: OTHER, count: rest }] : [])];
  const at = new Map(sectors.map((s, i) => [s.name, i]));
  return {
    sectors,
    dots: scored.map((r) => [r.repo_id, r.repo_name ?? `repository ${r.repo_id}`, r.risk!, r.criticality ?? 0, at.get(eco(r)) ?? sectors.length - 1]),
  };
}
