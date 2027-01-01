import Link from "next/link";
import { Fragment } from "react";
import { Briefs } from "@/components/Briefs";
import { RadarSkeleton, repoLabel } from "@/components/RadarTable";
import { Status, Unavailable } from "@/components/Status";
import { V } from "@/components/V";
import { Sea, type Bed } from "@/components/home/Sea";
import { Scope } from "@/components/home/Scope";
import { Gauges, Lifetime } from "@/components/Gauges";
import { EventsPerDay } from "@/components/charts/pipeline";
import * as data from "@/lib/data";
import { fixed, utc } from "@/lib/format";

const LAYERS = ["sources", "silver", "stream", "rollup", "warehouse", "published"];
const words = (s: string) =>
  s.split(" ").map((w, i) => (
    <Fragment key={i}>
      {i ? " " : null}
      <span className="w">{w}</span>
    </Fragment>
  ));

export default function Home() {
  const radar = data.radar();
  const m = data.metrics();
  const lin = data.lineage();
  // Seabed bump per dataset: its columns plus its lineage links (many sources list no columns).
  const links = new Map<string, number>();
  if (lin.ok) for (const e of lin.data.edges) for (const id of [e.from, e.to]) links.set(id, (links.get(id) ?? 0) + 1);
  const bed: Bed = lin.ok
    ? LAYERS.map(
        (l) => [l, lin.data.datasets.filter((d) => d.layer === l).map((d) => [d.title, d.fields.length + (links.get(d.id) ?? 0)])] as Bed[number],
      ).filter(([, ds]) => ds.length > 0)
    : [];
  // The export lists scored repositories first, by rank; the scope numbers the same five.
  const top = radar.ok ? radar.data.rows.slice(0, 5).filter((r) => r.scored) : [];

  const found = radar.ok ? (
    <div className="hero-num reveal">
      <b>
        <V src="radar.json" at="/rows" derive="len:scored=true" value={radar.data.rows.filter((r) => r.scored).length} />
      </b>
      <span>
        {radar.data.row_count === 0 ? (
          "repositories scored so far. Scoring starts once enough history has loaded."
        ) : (
          <>
            scored of <V src="radar.json" at="/row_count" value={radar.data.row_count} /> repositories
            with activity in the window, ranked by signs of strain. The rest have too little
            data to rank.
          </>
        )}
      </span>
    </div>
  ) : null;

  return (
    <>
      <Sea
        bed={bed}
        hours={m.ok ? m.data.totals.date_range.source_hours : 0}
        life={m.ok && m.data.lifetime ? { events: m.data.lifetime.events, days: m.data.lifetime.days } : null}
      />

      <section className="dive" id="surface">
        <h1 className="big">
          {words("Find the")}
          <br />
          <span className="solid">{words("keystones")}</span>
          <br />
          {words("under strain")}
        </h1>
        <p className="tag later">
          In open source, a keystone is the project thousands of packages depend on. Keystone links
          GitHub&apos;s public activity to packages and known vulnerabilities, and shows where those
          projects show signs of strain. Signals, never predictions.
        </p>
        {radar.ok && radar.data.status && radar.data.status.state !== "ok" ? (
          <p className="later" style={{ marginTop: 20 }}>
            <span className="chip">
              <V src="radar.json" at="/status/state" value={radar.data.status.state} />
            </span>
          </p>
        ) : null}
      </section>

      <section className="dive" id="radar">
        <h2 className="reveal">What the scan found</h2>
        {radar.ok ? (
          <>
            <div className="reveal">
              <Status file="radar.json" env={radar.data} />
              {top.length === 0 ? (
                <>
                  {found}
                  <RadarSkeleton />
                </>
              ) : (
                <Scope>
                  {found}
                  <p className="key">
                    Each dot is a repository. Nearer the centre: higher risk. Bigger: more depends on it.
                    Slices: package ecosystems. Point at one to name it, then open it.
                  </p>
                  <ol>
                    {top.map((r, i) => (
                      <li key={r.repo_id} data-dot={i}>
                        <Link prefetch={false} href={`/project/${r.repo_id}/`}>
                          <span className="no"><V src="radar.json" at={`/rows/${i}/rank`} value={r.rank} /></span>
                          <span>{repoLabel(r, "radar.json", `/rows/${i}`)}</span>
                          <span className="rk"><V src="radar.json" at={`/rows/${i}/risk`} value={r.risk}>{fixed(r.risk, 1)}</V></span>
                          <span className="why">{r.top_signals.map((x) => x.name.replaceAll("_", " ")).join(" · ")}</span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </Scope>
              )}
              <p className="sub" style={{ marginTop: 14 }}>
                <Link prefetch={false} href="/radar/">Open the full radar</Link>
              </p>
            </div>
          </>
        ) : (
          <Unavailable r={radar} />
        )}
        {radar.ok ? <Briefs radar={radar.data} /> : null}
      </section>

      <section className="dive" id="pipeline">
        <h2 className="reveal">What Keystone has read</h2>
        {m.ok ? (
          <>
            {m.data.lifetime ? (
              <div className="reveal">
                <h3>History backfill, all windows</h3>
                <Lifetime m={m.data} brief />
              </div>
            ) : null}
            <div className="reveal">
              <h3>Daily ingest</h3>
              <Gauges m={m.data} brief />
              <EventsPerDay m={m.data} echo />
            </div>
            <p className="sub reveal" style={{ marginTop: 18 }}>
              updated{" "}
              <V src="pipeline_metrics.json" at="/generated_at" value={m.data.generated_at}>
                {utc(m.data.generated_at)}
              </V>{" "}
              · <Link prefetch={false} href="/pipeline/">Pipeline Live</Link>
            </p>
          </>
        ) : (
          <Unavailable r={m} />
        )}
      </section>
    </>
  );
}
