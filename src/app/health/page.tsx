import type { Metadata } from "next";
import { Page } from "@/components/Page";
import { Limitations, Source, SourceAt, Status, Unavailable } from "@/components/Status";
import { Static, V } from "@/components/V";
import * as data from "@/lib/data";
import { full, share, utc } from "@/lib/format";

export const metadata: Metadata = { title: "AI health" };
const E = "eval_health.json";
const M = "pipeline_metrics.json";

const interval = (lo: number | null, hi: number | null) =>
  lo == null || hi == null ? null : `${share(lo)} to ${share(hi)}`;

export default function Health() {
  const ev = data.evalHealth();
  const m = data.metrics();
  return (
    <Page
      eyebrow="language-model features"
      title="AI health"
      lede="Keystone uses free language models only where code cannot do the job, and never lets one decide: the model proposes, code checks. This page shows how well those features score against hand-written golden sets, and which models actually answered."
    >
      <h3>Golden-set scores</h3>
      <p className="sub">
        Pooled over the last seven days of eval runs, with a{" "}
        <Static why="method">95%</Static> Wilson interval and a by-question bootstrap interval.
        A suite is below its floor only when its whole interval is under it.
      </p>
      {ev.ok ? (
        <>
          <Status file={E} env={ev.data} />
          <div className="tbl">
            <table className="cards" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">suite</th>
                  <th role="columnheader" scope="col" className="n">score</th>
                  <th role="columnheader" scope="col">Wilson interval</th>
                  <th role="columnheader" scope="col">bootstrap interval</th>
                  <th role="columnheader" scope="col" className="n">floor</th>
                  <th role="columnheader" scope="col" className="n">passed / scored</th>
                  <th role="columnheader" scope="col" className="n">skipped</th>
                  <th role="columnheader" scope="col">status</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {ev.data.rows.map((r, i) => {
                  const at = `/rows/${i}`;
                  const w = interval(r.wilson_low, r.wilson_high);
                  const b = interval(r.bootstrap_low, r.bootstrap_high);
                  return (
                    <tr role="row" key={r.suite}>
                      <td role="cell" className="c-name"><V src={E} at={`${at}/suite`} value={r.suite} /></td>
                      <td role="cell" className="n" data-label="score">
                        <V src={E} at={`${at}/score`} value={r.score}>{r.score == null ? "no data" : share(r.score)}</V>
                      </td>
                      <td role="cell" data-label="Wilson">
                        {w ? (
                          <>
                            <V src={E} at={`${at}/wilson_low`} value={r.wilson_low}>{share(r.wilson_low!)}</V> to{" "}
                            <V src={E} at={`${at}/wilson_high`} value={r.wilson_high}>{share(r.wilson_high!)}</V>
                          </>
                        ) : (
                          "none"
                        )}
                      </td>
                      <td role="cell" data-label="bootstrap">
                        {b ? (
                          <>
                            <V src={E} at={`${at}/bootstrap_low`} value={r.bootstrap_low}>{share(r.bootstrap_low!)}</V> to{" "}
                            <V src={E} at={`${at}/bootstrap_high`} value={r.bootstrap_high}>{share(r.bootstrap_high!)}</V>
                          </>
                        ) : (
                          "none"
                        )}
                      </td>
                      <td role="cell" className="n" data-label="floor">
                        <V src={E} at={`${at}/floor`} value={r.floor}>{r.floor == null ? "none" : share(r.floor, 0)}</V>
                      </td>
                      <td role="cell" className="n" data-label="passed">
                        <V src={E} at={`${at}/passed`} value={r.passed} /> /{" "}
                        <V src={E} at={`${at}/scored`} value={r.scored} />
                      </td>
                      <td role="cell" className="n" data-label="skipped"><V src={E} at={`${at}/skipped`} value={r.skipped} /></td>
                      <td role="cell" data-label="status">
                        <V src={E} at={`${at}/status`} value={r.status}>{r.status.replace("_", " ")}</V>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Limitations file={E} env={ev.data} />
          <Source file={E} env={ev.data} />
        </>
      ) : (
        <Unavailable r={ev} />
      )}

      <h3>Features that answered</h3>
      <p className="sub">
        From the call ledger: every attempt is recorded (model, outcome, tokens), never the prompt or
        the answer. Attempts include rate-limited calls that moved on to the next free model.
      </p>
      {m.ok && m.data.ai?.length ? (
        <>
          <div className="tbl">
            <table className="cards" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">feature</th>
                  <th role="columnheader" scope="col" className="n">answers / attempts</th>
                  <th role="columnheader" scope="col" className="n">tokens</th>
                  <th role="columnheader" scope="col">models that answered</th>
                  <th role="columnheader" scope="col">last answer</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {m.data.ai.map((a, i) => {
                  const at = `/ai/${i}`;
                  return (
                    <tr role="row" key={a.feature}>
                      <td role="cell" className="c-name"><V src={M} at={`${at}/feature`} value={a.feature} /></td>
                      <td role="cell" className="n" data-label="answers">
                        <V src={M} at={`${at}/answers`} value={a.answers}>{full(a.answers)}</V> /{" "}
                        <V src={M} at={`${at}/attempts`} value={a.attempts}>{full(a.attempts)}</V>
                      </td>
                      <td role="cell" className="n" data-label="tokens">
                        <V src={M} at={`${at}/tokens`} value={a.tokens}>{full(a.tokens)}</V>
                      </td>
                      <td role="cell" data-label="models">
                        {a.models.map((name, j) => (
                          <V key={name} src={M} at={`${at}/models/${j}`} value={name} wrap>
                            {j ? ", " : ""}
                            {name}
                          </V>
                        ))}
                      </td>
                      <td role="cell" data-label="last">
                        <V src={M} at={`${at}/last_answer`} value={a.last_answer}>{utc(a.last_answer)}</V>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <SourceAt file={M} at="/generated_at" iso={m.data.generated_at} />
        </>
      ) : m.ok ? (
        <p className="status" role="status">
          <span className="state">pending data</span>
          <span>no language-model feature has answered in this export yet.</span>
        </p>
      ) : (
        <Unavailable r={m} />
      )}
    </Page>
  );
}
