import { Status, Unavailable } from "./Status";
import { V } from "./V";
import * as data from "@/lib/data";

const F = "brief.json";

// The weekly summary by a free model; every number in it was checked against the exports.
export function Briefs() {
  const r = data.briefs();
  return (
    <section id="brief">
      <h2 className="sec">Weekly brief</h2>
      <p className="sub">Written by a free model. Every number is checked; a brief that fails is not shown.</p>
      {r.ok ? (
        <>
          <Status file={F} env={r.data} />
          {[...r.data.rows.entries()].reverse().map(([i, b]) => (
            <article key={b.week} className="card" style={{ marginTop: 22 }}>
              <h3><V src={F} at={`/rows/${i}/week`} value={b.week} /></h3>
              {b.text && (b.outcome === "written" || b.outcome === "cached") ? (
                <p className="prose"><V src={F} at={`/rows/${i}/text`} value={b.text} /></p>
              ) : (
                <p>
                  No brief this week: <V src={F} at={`/rows/${i}/outcome`} value={b.outcome} /> (
                  <V src={F} at={`/rows/${i}/detail`} value={b.detail} />).
                </p>
              )}
              <p className="sub">
                Model <V src={F} at={`/rows/${i}/model`} value={b.model}>{b.model ?? "none"}</V> ·{" "}
                <V src={F} at={`/rows/${i}/detail`} value={b.detail} />
              </p>
            </article>
          ))}
        </>
      ) : (
        <Unavailable r={r} />
      )}
    </section>
  );
}
