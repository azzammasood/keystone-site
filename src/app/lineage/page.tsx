import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";
import { SourceAt, Unavailable } from "@/components/Status";
import { V, breakable } from "@/components/V";
import * as data from "@/lib/data";
import { full } from "@/lib/format";

export const metadata: Metadata = { title: "Lineage" };
const F = "metadata/lineage.json";
const LAYERS = ["sources", "silver", "stream", "rollup", "warehouse", "published"];
// A layer shows its first FOLD datasets; the rest fold away.
const FOLD = 12;
const anchor = (id: string) => "d-" + id.replace(/[^a-zA-Z0-9]+/g, "-");

export default function LineagePage() {
  const r = data.lineage();
  if (!r.ok) {
    return (
      <Page eyebrow="lineage" title="Lineage">
        <Unavailable r={r} />
      </Page>
    );
  }
  const l = r.data;
  const byId = new Map(l.datasets.map((d) => [d.id, d]));
  // Datasets that share a title (one per archive hour) show once, with how many there are. Only
  // when the title belongs to one layer, so the count can be traced to the export.
  const groups = (ds: typeof l.datasets) =>
    ds.filter((d) => {
      const same = l.datasets.filter((x) => x.title === d.title);
      return same[0] === d || same.some((x) => x.layer !== d.layer);
    });
  const item = (d: (typeof l.datasets)[number]) => {
    const i = l.datasets.indexOf(d);
    const same = l.datasets.filter((x) => x.title === d.title);
    const many = same.length > 1 && same.every((x) => x.layer === d.layer);
    return (
      <li key={d.id} id={anchor(d.id)}>
        {d.cataloged ? (
          <Link href={`/catalog/#${anchor(d.id)}`}>
            <V src={F} at={`/datasets/${i}/title`} value={d.title} wrap />
          </Link>
        ) : (
          <V src={F} at={`/datasets/${i}/title`} value={d.title} wrap />
        )}
        {many ? (
          <div className="sub">
            <V src={F} at="/datasets" derive={`len:title=${d.title}`} value={same.length} /> files
          </div>
        ) : d.fields.length ? (
          <div className="sub">
            <V src={F} at={`/datasets/${i}/fields`} derive="len" value={d.fields.length} /> columns
          </div>
        ) : null}
      </li>
    );
  };
  return (
    <Page
      eyebrow="lineage"
      title="Where every number comes from"
      lede="Each dataset the pipeline reads or writes, by layer."
    >
      <div className="line" style={{ marginTop: 26 }}>
        <span><b><V src={F} at="/summary/datasets" value={l.summary.datasets} /></b> datasets</span>
        <span><b><V src={F} at="/summary/jobs" value={l.summary.jobs} /></b> jobs</span>
        <span><b><V src={F} at="/summary/edges" value={l.summary.edges} /></b> table edges</span>
        <span><b><V src={F} at="/summary/field_edges" value={l.summary.field_edges} /></b> column edges</span>
      </div>

      <div className="layers">
        {LAYERS.map((layer) => {
          const ds = l.datasets.filter((d) => d.layer === layer);
          const shown = groups(ds);
          return (
            <section key={layer} aria-labelledby={`layer-${layer}`}>
              <h3 id={`layer-${layer}`}>
                {layer}{" "}
                <span className="sub">
                  <V src={F} at="/datasets" derive={`len:layer=${layer}`} value={ds.length} />
                </span>
              </h3>
              <ol>{shown.slice(0, FOLD).map(item)}</ol>
              {shown.length > FOLD ? (
                <details>
                  <summary className="sub">show all</summary>
                  <ol>{shown.slice(FOLD).map(item)}</ol>
                </details>
              ) : null}
            </section>
          );
        })}
      </div>

      <h3>From an archive hour to a published metric</h3>
      <ol className="path">
        {l.gate_path.tables.map((id, i) => (
          <li key={`${id}-${i}`} className={id.startsWith("job:") ? "job" : ""}>
            <V src={F} at={`/gate_path/tables/${i}`} value={id}>
              {breakable(byId.get(id)?.title ?? id)}
            </V>
          </li>
        ))}
      </ol>

      <h3>Collected by</h3>
      <div className="tbl">
        <table>
          <thead>
            <tr><th scope="col">tool</th><th scope="col" className="n">table edges</th><th scope="col" className="n">column edges</th></tr>
          </thead>
          <tbody>
            {Object.entries(l.tools).map(([name, t]) => {
              const at = "/tools/" + name.replace(/~/g, "~0").replace(/\//g, "~1");
              return (
                <tr key={name}>
                  <td>{name}</td>
                  <td className="n"><V src={F} at={`${at}/table_edges`} value={t.table_edges ?? null}>{full(t.table_edges)}</V></td>
                  <td className="n">{t.column_edges == null ? "none" : <V src={F} at={`${at}/column_edges`} value={t.column_edges}>{full(t.column_edges)}</V>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <SourceAt file={F} at="/generated_at" iso={l.generated_at} />
    </Page>
  );
}
