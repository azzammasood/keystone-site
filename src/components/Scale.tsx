import { Source, Status, Unavailable } from "./Status";
import { V } from "./V";
import { Bars, Panel } from "./charts";
import * as data from "@/lib/data";
import { full } from "@/lib/format";
import type { BenchmarkRow } from "@/lib/types";

const F = "benchmarks.json";

function runs(vals: number[] | null, at: string) {
  if (!vals) return "not recorded";
  return vals.map((v, i) => (
    <V key={i} src={F} at={`${at}/${i}`} value={v}>
      {i ? " / " : ""}
      {v}
    </V>
  ));
}

// The best run of one engine on one input, as a bar.
function best(b: BenchmarkRow, i: number, key: "wall_s" | "peak_mb", unit: string) {
  const v = Math.min(...b[key]), k = b[key].indexOf(v);
  return {
    key: b.engine,
    label: <V src={F} at={`/rows/${i}/engine`} value={b.engine} />,
    value: v,
    tip: `${b.engine}: ${v.toLocaleString("en-US")} ${unit}`,
    show: <V src={F} at={`/rows/${i}/${key}/${k}`} value={v}>{v.toLocaleString("en-US")}</V>,
  };
}

export function Scale() {
  const r = data.benchmarks();
  if (!r.ok) return <Unavailable r={r} />;
  const rungs = [...new Set(r.data.rows.map((b) => b.rung))];
  const of = (rung: string) => r.data.rows.map((b, i) => ({ b, i })).filter(({ b }) => b.rung === rung);
  const maxS = Math.max(...r.data.rows.map((b) => Math.min(...b.wall_s)));
  const maxM = Math.max(...r.data.rows.map((b) => Math.min(...b.peak_mb)));
  return (
    <>
      <Status file={F} env={r.data} />
      <div className="panels three">
        {rungs.map((g) => (
          <Panel key={g} title="Seconds, best run" note={<V src={F} at={`/rows/${of(g)[0]!.i}/rung`} value={g} />}>
            <Bars max={maxS} rows={of(g).map(({ b, i }) => best(b, i, "wall_s", "s"))} />
          </Panel>
        ))}
        {rungs.map((g) => (
          <Panel key={g} title="Peak memory, MB, best run" note={<V src={F} at={`/rows/${of(g)[0]!.i}/rung`} value={g} />}>
            <Bars max={maxM} rows={of(g).map(({ b, i }) => best(b, i, "peak_mb", "MB"))} />
          </Panel>
        ))}
      </div>
      <details className="wide">
        <summary>every run as a table</summary>
          <div className="tbl">
            <table>
              <thead>
                <tr>
                  <th scope="col">input</th>
                  <th scope="col">engine</th>
                  <th scope="col" className="n">input rows</th>
                  <th scope="col" className="n">input MB</th>
                  <th scope="col" className="n">wall s (each run)</th>
                  <th scope="col" className="n">engine s</th>
                  <th scope="col" className="n">peak MB</th>
                  <th scope="col" className="n">rows out</th>
                </tr>
              </thead>
              <tbody>
                {r.data.rows.map((b, i) => {
                  const at = `/rows/${i}`;
                  return (
                    <tr key={`${b.rung}-${b.engine}`}>
                      <td><V src={F} at={`${at}/rung`} value={b.rung} /></td>
                      <td><V src={F} at={`${at}/engine`} value={b.engine} /></td>
                      <td className="n"><V src={F} at={`${at}/input_rows`} value={b.input_rows}>{full(b.input_rows)}</V></td>
                      <td className="n"><V src={F} at={`${at}/input_mb`} value={b.input_mb} /></td>
                      <td className="n">{runs(b.wall_s, `${at}/wall_s`)}</td>
                      <td className="n">{runs(b.engine_s, `${at}/engine_s`)}</td>
                      <td className="n">{runs(b.peak_mb, `${at}/peak_mb`)}</td>
                      <td className="n"><V src={F} at={`${at}/rows_out`} value={b.rows_out}>{full(b.rows_out)}</V></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
      </details>
      <Source file={F} env={r.data} />
    </>
  );
}
