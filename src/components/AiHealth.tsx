import { Limitations, Status, Unavailable } from "./Status";
import { V } from "./V";
import { Bars, Interval, Panel } from "./charts";
import * as data from "@/lib/data";
import { full, share, utc } from "@/lib/format";

const E = "eval_health.json";
const M = "pipeline_metrics.json";

// How the language-model features do on hand-written questions, and how often a model answered.
export function AiHealth() {
  const ev = data.evalHealth();
  const m = data.metrics();
  const ai = m.ok ? (m.data.ai ?? []) : [];
  return (
    <section id="health">
      <h2 className="sec">How well it answers</h2>
      {ev.ok ? <Status file={E} env={ev.data} /> : <Unavailable r={ev} />}
      <div className="panels">
        {ev.ok ? (
          <Panel title="Score on hand-written questions" note="Last seven days. Dot: score. Band: its likely range. Line: the lowest score allowed.">
            {ev.data.rows.map((r, i) => {
              const at = `/rows/${i}`;
              return (
                <div className="score" key={r.suite}>
                  <span className="lb"><V src={E} at={`${at}/suite`} value={r.suite} /></span>
                  <b><V src={E} at={`${at}/score`} value={r.score}>{r.score == null ? "no data" : share(r.score)}</V></b>
                  {r.score != null && r.wilson_low != null && r.wilson_high != null ? (
                    <Interval
                      score={r.score} low={r.wilson_low} high={r.wilson_high} floor={r.floor}
                      tip={`${r.suite}: ${share(r.score)}, range ${share(r.wilson_low)} to ${share(r.wilson_high)}`}
                    />
                  ) : null}
                  <span className="nt">
                    <V src={E} at={`${at}/passed`} value={r.passed} /> of <V src={E} at={`${at}/scored`} value={r.scored} /> passed
                    {r.wilson_low != null && r.wilson_high != null ? (
                      <>
                        {" "}· range <V src={E} at={`${at}/wilson_low`} value={r.wilson_low}>{share(r.wilson_low)}</V> to{" "}
                        <V src={E} at={`${at}/wilson_high`} value={r.wilson_high}>{share(r.wilson_high)}</V>
                      </>
                    ) : null}
                    {r.floor != null ? <> · floor <V src={E} at={`${at}/floor`} value={r.floor}>{share(r.floor, 0)}</V></> : null}
                    {" "}· <V src={E} at={`${at}/status`} value={r.status}>{r.status.replace("_", " ")}</V>
                  </span>
                </div>
              );
            })}
          </Panel>
        ) : null}
        {ai.length ? (
          <Panel title="Calls that got an answer" note="By feature. The rest were rate limited and moved to the next model.">
            <Bars
              max={1}
              rows={ai.map((a, i) => ({
                key: a.feature,
                label: <V src={M} at={`/ai/${i}/feature`} value={a.feature} />,
                value: a.attempts ? a.answers / a.attempts : 0,
                tip: `${a.feature}: ${full(a.answers)} answers in ${full(a.attempts)} attempts`,
                show: (
                  <>
                    <V src={M} at={`/ai/${i}/answers`} value={a.answers}>{full(a.answers)}</V> of{" "}
                    <V src={M} at={`/ai/${i}/attempts`} value={a.attempts}>{full(a.attempts)}</V>
                  </>
                ),
              }))}
            />
          </Panel>
        ) : null}
      </div>
      {m.ok && m.data.ai?.length ? (
        <details className="wide">
          <summary>tokens and models per feature</summary>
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
        </details>
      ) : null}
      {ev.ok ? <Limitations file={E} env={ev.data} /> : null}
    </section>
  );
}
