import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";
import { Limitations, Source, Status, Unavailable } from "@/components/Status";
import { V } from "@/components/V";
import { Bars, Columns, Panel } from "@/components/charts";
import * as data from "@/lib/data";
import { day, fixed, share } from "@/lib/format";
import type { AtlasRow } from "@/lib/types";

export const metadata: Metadata = { title: "Incidents" };
const B = "backtests.json";
const F = "incident_atlas.json";
// Advisories shown before the full lists fold away.
const LATEST = 8;

const CLASSES = [
  ["account_takeover", "An attacker took over a maintainer's account or token and published versions."],
  ["maintainer_handover", "Publish rights were handed over, and malicious code came after."],
  ["protestware", "The package's own maintainer shipped code that sabotages users or makes a statement."],
  ["malicious_release", "Malicious code shipped through the project's own build or release process."],
  ["typosquat_or_new_package", "The package was malicious from its first version."],
  ["ordinary_vulnerability", "An unintentional security flaw in legitimate code."],
] as const;

const COLS = ["advisory", "type", "packages", "repositories", "labelled"];

export default function Incidents() {
  const bt = data.backtests();
  const r = data.atlas();
  const p = data.projects();
  const pages = new Set(p.ok ? p.data.rows.map((x) => x.repo_id) : []);
  // Each labelling model once, with the first place the export names it.
  const seen = new Map<string, string>();
  if (r.ok)
    r.data.rows.forEach((a, i) => {
      if (!seen.has(a.model)) seen.set(a.model, `/rows/${i}/model`);
      if (!seen.has(a.second_model)) seen.set(a.second_model, `/rows/${i}/second_model`);
    });
  const models = [...seen];
  const row = (a: AtlasRow, i: number) => {
    const at = `/rows/${i}`;
    return (
      <tr role="row" key={a.vuln_id}>
        <td role="cell" className="c-name">
          <a href={a.osv_url} rel="noopener">
            <V src={F} at={`${at}/vuln_id`} value={a.vuln_id} wrap />
          </a>
        </td>
        <td role="cell" data-label="type">
          <V src={F} at={`${at}/incident_class`} value={a.incident_class}>
            {a.incident_class.replaceAll("_", " ")}
          </V>
        </td>
        <td role="cell" data-label="packages">
          {a.packages.length
            ? a.packages.map((k, j) => (
                <V key={k} src={F} at={`${at}/packages/${j}`} value={k} wrap>
                  {j ? ", " : ""}
                  {k}
                </V>
              ))
            : "not in the warehouse"}
        </td>
        <td role="cell" data-label="repositories">
          {!a.is_repo_level
            ? "not shown: a new or typosquatted package can claim any repository"
            : a.repos.length
            ? a.repos.map((x, j) => {
                const name = (
                  <V src={F} at={`${at}/repos/${j}/repo_full_name`} value={x.repo_full_name} wrap>
                    {x.repo_full_name ?? "unnamed"}
                  </V>
                );
                return (
                  <span key={x.repo_id}>
                    {j ? ", " : ""}
                    {pages.has(x.repo_id) ? <Link href={`/project/${x.repo_id}/`}>{name}</Link> : name}
                  </span>
                );
              })
            : "none mapped"}
        </td>
        <td role="cell" data-label="labelled">
          <V src={F} at={`${at}/labelled_at`} value={a.labelled_at}>{day(a.labelled_at)}</V>
        </td>
      </tr>
    );
  };
  const table = (rows: [AtlasRow, number][]) => (
    <div className="tbl">
      <table className="cards" role="table">
        <thead role="rowgroup">
          <tr role="row">
            {COLS.map((c) => (
              <th role="columnheader" scope="col" key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">{rows.map(([a, i]) => row(a, i))}</tbody>
      </table>
    </div>
  );
  const all: [AtlasRow, number][] = r.ok ? r.data.rows.map((a, i) => [a, i]) : [];
  const months = new Map<string, number>();
  for (const [a] of all) if (a.published_at) months.set(a.published_at.slice(0, 7), (months.get(a.published_at.slice(0, 7)) ?? 0) + 1);
  const known = [...months.keys()].sort();
  // Every month between the first and the last, so a quiet month shows as a gap.
  const axis: string[] = [];
  if (known.length) for (let [y, m] = known[0]!.split("-").map(Number) as [number, number]; ; m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    const k = `${y}-${String(m).padStart(2, "0")}`;
    axis.push(k);
    if (k >= known.at(-1)!) break;
  }
  return (
    <Page
      eyebrow="incidents"
      title="Past incidents"
      lede="Known supply-chain incidents, sorted by type, and a test of whether the signals would have shown three of them."
      parts={[["atlas", "Incident Atlas"], ["backtests", "Backtests"]]}
    >
      <section id="atlas">
        <h2 className="sec">Incident Atlas</h2>
        <p className="lede">
          Advisories from OSV. Two free models from different vendors must agree on the type and quote
          the advisory word for word; otherwise it stays unlabelled.
        </p>
        {r.ok ? (
          <>
            <Status file={F} env={r.data} />
            <div className="panels">
              <Panel title="Advisories by type">
                <Bars
                  rows={CLASSES.map(([c, meaning]) => {
                    const n = all.filter(([a]) => a.incident_class === c).length;
                    return {
                      key: c,
                      label: c.replaceAll("_", " "),
                      value: n,
                      note: meaning,
                      tip: `${c.replaceAll("_", " ")}: ${n} advisories`,
                      show: <V src={F} at="/rows" derive={`len:incident_class=${c}`} value={n} />,
                    };
                  })}
                />
              </Panel>
              {axis.length > 1 ? (
                <Panel title="Labelled advisories by month published" note="Counts grow as the daily run reaches more advisories.">
                  <Columns
                    cols={axis.map((k) => ({ key: k, value: months.get(k) ?? 0, tip: `${k}: ${months.get(k) ?? 0} advisories` }))}
                    label="Labelled advisories per month published"
                    from={<span data-static="first month">{axis[0]}</span>}
                    to={<span data-static="last month">{axis.at(-1)}</span>}
                  />
                </Panel>
              ) : null}
            </div>
            {all.length ? (
              <>
                <h3>Latest labelled</h3>
                <p className="sub">
                  Labelled by{" "}
                  {models.map(([name, at], j) => (
                    <V key={name} src={F} at={at} value={name} wrap>
                      {j ? ", " : ""}
                      {name}
                    </V>
                  ))}
                  .
                </p>
                {table(all.slice(0, LATEST))}
                {all.length > LATEST
                  ? CLASSES.map(([c]) => {
                      const rows = all.filter(([a], i) => a.incident_class === c && i >= LATEST);
                      return rows.length ? (
                        <details key={c} className="wide">
                          <summary>
                            more: {c.replaceAll("_", " ")} (<span data-static="rows folded here">{rows.length}</span>)
                          </summary>
                          {table(rows)}
                        </details>
                      ) : null;
                    })
                  : null}
              </>
            ) : (
              <p className="sub">No advisory has been labelled yet.</p>
            )}
            <Limitations file={F} env={r.data} />
            <Source file={F} env={r.data} />
          </>
        ) : (
          <Unavailable r={r} />
        )}
      </section>

      <section id="backtests">
        <h2 className="sec">Backtests</h2>
        <p className="lede">
          Would the signals have shown it? Each incident is scored with only the data from before it.
          A test of the method, not a claim that they were foreseeable.
        </p>
        {bt.ok ? (
          <>
            <Status file={B} env={bt.data} />
            <div className="cards">
              {bt.data.rows.map((b, i) => (
                <article key={b.id} className="card">
                  <h3>
                    <V src={B} at={`/rows/${i}/id`} value={b.id} />{" "}
                    <span className="sub">
                      · <V src={B} at={`/rows/${i}/month`} value={b.month} />
                    </span>
                  </h3>
                  <p>
                    <V src={B} at={`/rows/${i}/summary`} value={b.summary} />
                  </p>
                  <p>
                    outcome:{" "}
                    <span className={`chip ${b.outcome === "ok" ? "ok" : ""}`}>
                      <V src={B} at={`/rows/${i}/outcome`} value={b.outcome} />
                    </span>
                  </p>
                  {/* A cut with no data loaded says nothing beyond the outcome above. */}
                  {b.points.map((p, j) => {
                    if (!p.hour_coverage && !p.repos.length) return null;
                    const at = `/rows/${i}/points/${j}`;
                    return (
                      <div key={p.cut} style={{ marginTop: 14 }}>
                        <p className="sub">
                          cut <V src={B} at={`${at}/cut`} value={p.cut}>{day(p.cut)}</V> ·{" "}
                          <V src={B} at={`${at}/status`} value={p.status} /> · hour coverage{" "}
                          <V src={B} at={`${at}/hour_coverage`} value={p.hour_coverage}>{share(p.hour_coverage)}</V> · reference set{" "}
                          <V src={B} at={`${at}/reference_size`} value={p.reference_size} />
                          {p.leakage_check ? (
                            <>
                              {" "}· leakage check <V src={B} at={`${at}/leakage_check`} value={p.leakage_check} />
                            </>
                          ) : null}
                        </p>
                        {p.repos.length ? (
                          <div className="tbl">
                            <table>
                              <thead>
                                <tr>
                                  <th scope="col">repository</th>
                                  <th scope="col">status</th>
                                  <th scope="col" className="n">fragility</th>
                                  <th scope="col" className="n">percentile</th>
                                  <th scope="col">flagged</th>
                                </tr>
                              </thead>
                              <tbody>
                                {p.repos.map((x, k) => (
                                  <tr key={x.name}>
                                    <td><V src={B} at={`${at}/repos/${k}/name`} value={x.name} /></td>
                                    <td><V src={B} at={`${at}/repos/${k}/status`} value={x.status} /></td>
                                    <td className="n"><V src={B} at={`${at}/repos/${k}/fragility`} value={x.fragility ?? null}>{fixed(x.fragility)}</V></td>
                                    <td className="n"><V src={B} at={`${at}/repos/${k}/percentile`} value={x.percentile ?? null}>{fixed(x.percentile, 1)}</V></td>
                                    <td>{x.flagged == null ? "not recorded" : <V src={B} at={`${at}/repos/${k}/flagged`} value={x.flagged}>{x.flagged ? "yes" : "no"}</V>}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  <p className="sub" style={{ marginTop: 14 }}>
                    Sources:{" "}
                    {b.sources.map((s, k) => (
                      <span key={s}>
                        {k ? " · " : ""}
                        <a href={s} rel="noopener">
                          <V src={B} at={`/rows/${i}/sources/${k}`} value={s}>{new URL(s).hostname}</V>
                        </a>
                      </span>
                    ))}
                  </p>
                </article>
              ))}
            </div>
            <Source file={B} env={bt.data} />
          </>
        ) : (
          <Unavailable r={bt} />
        )}
      </section>
    </Page>
  );
}
