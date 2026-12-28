import type { Metadata } from "next";
import { Page } from "@/components/Page";
import { SourceAt, Unavailable } from "@/components/Status";
import { V, breakable, ptr } from "@/components/V";
import { Bars, Panel } from "@/components/charts";
import * as data from "@/lib/data";
import { full } from "@/lib/format";

export const metadata: Metadata = { title: "Data" };
const F = "metadata/catalog.json";
const G = "metadata/glossary.json";
const L = "metadata/lineage.json";
const LAYERS = ["sources", "silver", "stream", "rollup", "warehouse", "published"];
const ABOUT: Record<string, string> = {
  sources: "public archives, as fetched",
  silver: "parsed, typed and checked",
  stream: "the same events, replayed",
  rollup: "counts per repository and hour",
  warehouse: "models and metrics",
  published: "the tables behind this site",
};
const anchor = (id: string) => "d-" + id.replace(/[^a-zA-Z0-9]+/g, "-");

export default function DataPage() {
  const r = data.catalog();
  const g = data.glossary();
  const lr = data.lineage();
  if (!r.ok) {
    return (
      <Page eyebrow="data" title="Data">
        <Unavailable r={r} />
      </Page>
    );
  }
  const c = r.data, k = c.completeness;
  const layers = [...LAYERS, ...new Set(c.datasets.map((d) => d.layer).filter((x) => !LAYERS.includes(x)))];
  const lin = lr.ok ? lr.data : null;
  const byId = new Map(lin?.datasets.map((d) => [d.id, d]));
  // An arrow is solid when the latest lineage run recorded a job that reads on its left and
  // writes on its right.
  const step = (id: string) => LAYERS.indexOf(byId.get(id)?.layer ?? "");
  const hops = (lin?.jobs ?? []).flatMap((j) => {
    const from = lin!.edges.filter((e) => e.to === j.id).map((e) => step(e.from)).filter((n) => n >= 0);
    const to = lin!.edges.filter((e) => e.from === j.id).map((e) => step(e.to)).filter((n) => n >= 0);
    return from.flatMap((a) => to.map((b) => [a, b] as const));
  });
  const recorded = (i: number) => hops.some(([a, b]) => a <= i && b > i);
  const widest = Math.max(1, ...c.datasets.map((d) => d.columns.length));
  return (
    <Page
      eyebrow="data"
      title="Data catalog and lineage"
      lede="Every table the pipeline reads or writes, and how one leads to the next."
      parts={[["lineage", "Flow"], ["tables", "Tables"], ["glossary", "Glossary"]]}
    >
      <section id="lineage">
        <h2 className="sec">From source to site</h2>
        <ol className="layerflow">
          {LAYERS.map((layer, i) => {
            const ds = c.datasets.filter((d) => d.layer === layer);
            return (
              <li key={layer} className={i < LAYERS.length - 1 ? (recorded(i) ? "to" : "to planned") : ""}>
                <a href={ds.length ? `#cat-${layer}` : undefined}>
                  <b>{layer}</b>
                  <span className="big"><V src={F} at="/datasets" derive={`len:layer=${layer}`} value={ds.length} /></span>
                  <span>tables</span>
                  <small>{ABOUT[layer]}</small>
                </a>
              </li>
            );
          })}
        </ol>
        {lin ? (
          <>
            <p className="sub">
              Solid arrows were recorded in the latest lineage run; dashed arrows are the designed path. The
              graph holds <V src={L} at="/summary/datasets" value={lin.summary.datasets} /> files and tables,{" "}
              <V src={L} at="/summary/jobs" value={lin.summary.jobs} /> jobs and{" "}
              <V src={L} at="/summary/edges" value={lin.summary.edges} /> links between them.
            </p>
            {lin.gate_path.tables.length ? (
              <>
                <h3>From an archive hour to a published metric</h3>
                <ol className="path">
                  {lin.gate_path.tables.map((id, i) => (
                    <li key={`${id}-${i}`} className={id.startsWith("job:") ? "job" : ""}>
                      <V src={L} at={`/gate_path/tables/${i}`} value={id}>
                        {breakable(byId.get(id)?.title ?? id)}
                      </V>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
            <details className="wide">
              <summary>which tools recorded the lineage</summary>
              <div className="tbl">
                <table>
                  <thead>
                    <tr><th scope="col">tool</th><th scope="col" className="n">table edges</th><th scope="col" className="n">column edges</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(lin.tools).map(([name, t]) => {
                      const at = "/tools/" + name.replace(/~/g, "~0").replace(/\//g, "~1");
                      return (
                        <tr key={name}>
                          <td>{name}</td>
                          <td className="n"><V src={L} at={`${at}/table_edges`} value={t.table_edges ?? null}>{full(t.table_edges)}</V></td>
                          <td className="n">{t.column_edges == null ? "none" : <V src={L} at={`${at}/column_edges`} value={t.column_edges}>{full(t.column_edges)}</V>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ) : null}
      </section>

      <section id="tables">
        <h2 className="sec">Tables</h2>
        <div className="panels">
          <Panel title="Tables by layer">
            <Bars
              rows={layers.map((layer) => {
                const n = c.datasets.filter((d) => d.layer === layer).length;
                return { key: layer, label: layer, value: n, tip: `${layer}: ${n} tables`, show: <V src={F} at="/datasets" derive={`len:layer=${layer}`} value={n} /> };
              })}
            />
          </Panel>
          <Panel title="Who may see them" note={<><V src={F} at="/completeness/columns_documented" value={k.columns_documented} /> of <V src={F} at="/completeness/columns" value={k.columns} /> columns are documented.</>}>
            <Bars
              rows={Object.entries(c.classifications).map(([name, text]) => {
                const n = c.datasets.filter((d) => d.classification === name).length;
                return {
                  key: name, label: name, value: n, tip: `${name}: ${n} tables`,
                  note: <V src={F} at={ptr("classifications", name)} value={text}>{text.replace(/ \(ADR-\d+\)/, "")}</V>,
                  show: <V src={F} at="/datasets" derive={`len:classification=${name}`} value={n} />,
                };
              })}
            />
          </Panel>
        </div>
        <p className="sub" style={{ marginTop: 22 }}>Open a table to see its columns. The bar shows how many it has.</p>
        {layers.map((layer) => {
          const ds = c.datasets.filter((d) => d.layer === layer);
          if (!ds.length) return null;
          return (
            <section key={layer} aria-labelledby={`cat-${layer}`}>
              <h3 id={`cat-${layer}`}>{layer}</h3>
              <div className="tables">
                {ds.map((d) => {
                  const i = c.datasets.indexOf(d);
                  const at = `/datasets/${i}`;
                  return (
                    <details key={d.id} id={anchor(d.id)}>
                      <summary>
                        <span><V src={F} at={`${at}/title`} value={d.title} wrap /></span>
                        {d.columns.length ? <span className="ct"><V src={F} at={`${at}/columns`} derive="len" value={d.columns.length} /></span> : null}
                        <span className="tr" aria-hidden="true"><i style={{ width: `${(d.columns.length / widest) * 100}%` }} /></span>
                      </summary>
                      <p><V src={F} at={`${at}/description`} value={d.description} /></p>
                      <p className="sub">
                        <V src={F} at={`${at}/classification`} value={d.classification} /> ·{" "}
                        <V src={F} at={`${at}/published`} value={d.published}>{d.published ? "published" : "not published"}</V>
                        {d.contract ? <> · contract <code><V src={F} at={`${at}/contract`} value={d.contract} /></code></> : null}
                        {d.freshness_sla_hours != null ? (
                          <> · fresh within <V src={F} at={`${at}/freshness_sla_hours`} value={d.freshness_sla_hours} /> h</>
                        ) : null}
                      </p>
                      {d.columns.length ? (
                        <div className="tbl">
                          <table>
                            <thead>
                              <tr><th scope="col">column</th><th scope="col">type</th><th scope="col">description</th></tr>
                            </thead>
                            <tbody>
                              {d.columns.map((col, j) => (
                                <tr key={col.name}>
                                  <td><code><V src={F} at={`${at}/columns/${j}/name`} value={col.name} /></code></td>
                                  <td><V src={F} at={`${at}/columns/${j}/type`} value={col.type} /></td>
                                  <td><V src={F} at={`${at}/columns/${j}/description`} value={col.description} /></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}
                    </details>
                  );
                })}
              </div>
            </section>
          );
        })}
      </section>

      <section id="glossary">
      {g.ok ? (
        <>
          <h2 className="sec">Glossary</h2>
          <dl className="prose terms">
            {g.data.terms.map((t, i) => (
              <div key={t.term}>
                <dt>
                  <b><V src={G} at={`/terms/${i}/term`} value={t.term} /></b>{" "}
                  <span className="sub">(<V src={G} at={`/terms/${i}/status`} value={t.status} />)</span>
                </dt>
                <dd style={{ margin: "2px 0 12px" }}><V src={G} at={`/terms/${i}/definition`} value={t.definition} /></dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <Unavailable r={g} />
      )}
      </section>
      <SourceAt file={F} at="/generated_at" iso={c.generated_at} />
    </Page>
  );
}
