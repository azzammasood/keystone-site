import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";
import { Limitations, Source, Status, Unavailable } from "@/components/Status";
import { V } from "@/components/V";
import * as data from "@/lib/data";
import { day } from "@/lib/format";

export const metadata: Metadata = { title: "Incident Atlas" };
const F = "incident_atlas.json";

const CLASSES = [
  ["account_takeover", "An attacker took over a maintainer's account or token and published versions."],
  ["maintainer_handover", "Publish rights were handed over, and malicious code came after."],
  ["protestware", "The package's own maintainer shipped code that sabotages users or makes a statement."],
  ["malicious_release", "Malicious code shipped through the project's own build or release process."],
  ["typosquat_or_new_package", "The package was malicious from its first version."],
  ["ordinary_vulnerability", "An unintentional security flaw in legitimate code."],
] as const;

export default function Atlas() {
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
  return (
    <Page
      eyebrow="incident atlas"
      title="What kind of incident was it?"
      lede="OSV advisories sorted by incident type. Two free models from different vendors must agree, and the evidence they quote must appear in the advisory word for word; otherwise it stays unlabelled."
    >
      {r.ok ? (
        <>
          <Status file={F} env={r.data} />
          <div className="tbl">
            <table className="cards" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">type</th>
                  <th role="columnheader" scope="col" className="n">advisories</th>
                  <th role="columnheader" scope="col">meaning</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {CLASSES.map(([c, meaning]) => (
                  <tr role="row" key={c}>
                    <td role="cell" className="c-name">{c.replaceAll("_", " ")}</td>
                    <td role="cell" className="n" data-label="advisories">
                      <V
                        src={F}
                        at="/rows"
                        derive={`len:incident_class=${c}`}
                        value={r.data.rows.filter((x) => x.incident_class === c).length}
                      />
                    </td>
                    <td role="cell" className="c-why">{meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3>Labelled advisories</h3>
          {models.length ? (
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
          ) : null}
          {r.data.rows.length ? (
            <div className="tbl">
              <table className="cards" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">advisory</th>
                    <th role="columnheader" scope="col">type</th>
                    <th role="columnheader" scope="col">packages</th>
                    <th role="columnheader" scope="col">repositories</th>
                    <th role="columnheader" scope="col">labelled</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {r.data.rows.map((a, i) => {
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
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="sub">No advisory has been labelled yet.</p>
          )}
          <Limitations file={F} env={r.data} />
          <Source file={F} env={r.data} />
        </>
      ) : (
        <Unavailable r={r} />
      )}
    </Page>
  );
}
