import type { Envelope, RadarRow } from "@/lib/types";
import { full } from "@/lib/format";
import { V } from "../V";
import { Bars, Columns, Panel } from "./index";

const F = "radar.json";
const BANDS = Array.from({ length: 10 }, (_, i) => [i * 10, i === 9 ? 101 : (i + 1) * 10] as const);

// How the risk scores are spread: one column per ten points.
export function RiskSpread({ env }: { env: Envelope<RadarRow> }) {
  const cols = BANDS.map(([lo, hi]) => {
    const n = env.rows.filter((r) => r.risk !== null && r.risk >= lo && r.risk < hi).length;
    return {
      key: String(lo),
      value: n,
      tip: `risk ${lo} to ${Math.min(hi, 100)}: ${full(n)} repositories`,
      show: <V src={F} at="/rows" derive={`range:risk:${lo}:${hi}`} value={n}>{full(n)}</V>,
    };
  });
  return (
    <Panel title="Spread of risk scores" note="Repositories in each band of ten points.">
      <Columns cols={cols} label="Repositories per risk band, lowest first" from="lowest risk" to="highest risk" />
    </Panel>
  );
}

// Which signal weighs most for each scored repository.
export function StrongestSignal({ env }: { env: Envelope<RadarRow> }) {
  const names = new Map<string, number>();
  for (const r of env.rows) {
    const s = r.scored ? r.top_signals[0]?.name : undefined;
    if (s) names.set(s, (names.get(s) ?? 0) + 1);
  }
  const rows = [...names].sort((a, b) => b[1] - a[1]);
  if (!rows.length) return null;
  return (
    <Panel title="Strongest signal" note="The signal that weighs most, by number of scored repositories.">
      <Bars
        rows={rows.map(([name, n]) => ({
          key: name,
          label: name.replaceAll("_", " "),
          value: n,
          tip: `${name.replaceAll("_", " ")}: ${full(n)} repositories`,
          show: <V src={F} at="/rows" derive={`len:scored&top_signals.0.name=true&${name}`} value={n}>{full(n)}</V>,
        }))}
      />
    </Panel>
  );
}
