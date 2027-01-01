import Link from "next/link";
import { day, fixed, full } from "@/lib/format";
import * as data from "@/lib/data";
import type { Envelope, RadarRow } from "@/lib/types";
import { V, Static } from "./V";

const F = "brief.json";
const R = "radar.json";
const HIGH = 70;

// What each signal means, in plain words. An unknown signal keeps its own name.
const PLAIN: Record<string, string> = {
  concentration: "most of the work rests on a few contributors",
  vulnerabilities: "known vulnerabilities",
  contributor_churn: "contributors leaving",
  responsiveness: "slow answers to issues and pull requests",
  release_recency: "a long time since the last release",
  members_added: "new people with access",
};

// The weekly brief: three figures a reader can take in at a glance, straight from the radar export.
// The text a free model writes each week (every number in it checked) folds away below.
export function Briefs({ radar }: { radar: Envelope<RadarRow> }) {
  const r = data.briefs();
  const scored = radar.rows.filter((x) => x.scored);
  const lead = scored[0];
  if (!lead)
    return (
      <section id="brief" className="brief reveal" aria-labelledby="brief-h">
        <h3 id="brief-h">Weekly brief</h3>
        <p className="sub">The brief starts once repositories are scored.</p>
      </section>
    );
  const high = radar.rows.filter((x) => x.risk !== null && x.risk >= HIGH).length;
  const names = new Map<string, number>();
  for (const x of scored) {
    const s = x.top_signals[0]?.name;
    if (s) names.set(s, (names.get(s) ?? 0) + 1);
  }
  const [sign, signs] = [...names].sort((a, b) => b[1] - a[1])[0] ?? [];
  const written = r.ok ? [...r.data.rows.entries()].reverse().filter(([, b]) => b.text && (b.outcome === "written" || b.outcome === "cached")) : [];
  return (
    <section id="brief" className="brief reveal" aria-labelledby="brief-h">
      <h3 id="brief-h">Weekly brief</h3>
      <ul>
        <li>
          <b><V src={R} at="/rows" derive={`range:risk:${HIGH}:101`} value={high}>{full(high)}</V></b>
          <span>repositories stand out, with a risk score of <Static why="risk band">{HIGH}</Static> or more.</span>
        </li>
        {sign && signs ? (
          <li>
            <b><V src={R} at="/rows" derive={`len:scored&top_signals.0.name=true&${sign}`} value={signs}>{full(signs)}</V></b>
            <span>show the same main sign of strain: {PLAIN[sign] ?? sign.replaceAll("_", " ")}.</span>
          </li>
        ) : null}
        <li>
          <b><V src={R} at="/rows/0/risk" value={lead.risk}>{fixed(lead.risk, 1)}</V></b>
          <span>
            is the highest score:{" "}
            <Link prefetch={false} href={`/project/${lead.repo_id}/`}>
              <V src={R} at="/rows/0/repo_name" value={lead.repo_name} wrap>{lead.repo_name ?? "unnamed"}</V>
            </Link>.
          </span>
        </li>
      </ul>
      <p className="sub">
        {radar.window.end ? <>Data up to <V src={R} at="/window/end" value={radar.window.end}>{day(radar.window.end)}</V>.</> : null}
      </p>
      {written.length ? (
        <details>
          <summary>AI-written version</summary>
          {written.map(([i, b]) => (
            <p key={b.week}>
              <V src={F} at={`/rows/${i}/week`} value={b.week} />: <V src={F} at={`/rows/${i}/text`} value={b.text} />{" "}
              <span className="sub">Model: <V src={F} at={`/rows/${i}/model`} value={b.model}>{b.model ?? "none"}</V>.</span>
            </p>
          ))}
        </details>
      ) : null}
    </section>
  );
}
