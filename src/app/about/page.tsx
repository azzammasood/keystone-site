import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";
import { Unavailable } from "@/components/Status";
import { V, breakable } from "@/components/V";
import { Bars, Panel } from "@/components/charts";
import * as data from "@/lib/data";
import { share } from "@/lib/format";

export const metadata: Metadata = { title: "About the data and method" };
const F = "radar.json";
const P = "project_pages.json";
const ISSUES = "https://github.com/azzammasood/keystone-pipeline/issues";

export default function About() {
  const r = data.radar();
  const p = data.projects();
  const url = r.ok ? r.data.corrections : ISSUES;
  // Every scored repository uses the same weights, so the first one shows them.
  const weights = (p.ok ? (p.data.rows[0]?.components ?? []) : []).map((c, i) => ({ c, i })).sort((x, y) => y.c.weight - x.c.weight);
  return (
    <Page
      eyebrow="about"
      title="The data and the method"
      parts={[["data", "Data"], ["score", "Score"], ["limits", "Limitations"], ["site", "Site"], ["corrections", "Corrections"]]}
    >
      <div className="split">
        <section id="data">
          <h2 className="sec">The data read</h2>
          <div className="prose">
            {r.ok ? (
              <ul>
                {r.data.sources.map((s, i) => (
                  <li key={s.name}>
                    <a href={s.url} rel="noopener">
                      <V src={F} at={`/sources/${i}/name`} value={s.name} />
                    </a>
                    {s.terms ? (
                      <>
                        {" "}· <V src={F} at={`/sources/${i}/terms`} value={s.terms} />
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <Unavailable r={r} />
            )}
            <p>
              GH Archive records the public GitHub event stream, one file per hour. ecosyste.ms maps
              packages to the repositories that build them and counts their dependents. OSV lists known
              vulnerabilities and the package versions they affect. Raw files are verified, parsed and
              deleted; they are never republished.
            </p>
          </div>
        </section>
        <section id="published">
          <h2 className="sec">The data published</h2>
          <div className="prose">
            <p>
              Repository and package level only. Keystone never publishes, ranks or labels people: no
              logins, names or emails.
            </p>
            <p>
              Account identifiers are replaced by salted keys inside the pipeline and never leave it.
              Activity by people appears only as aggregate shares, and bot accounts are filtered out.
            </p>
          </div>
        </section>
        <section id="score">
          <h2 className="sec">The meaning of a score</h2>
          <ol className="formula" aria-label="Risk is fragility times criticality">
            <li><b>Fragility</b><span>signals that maintenance could be thin</span></li>
            <li className="op" aria-hidden="true">×</li>
            <li><b>Criticality</b><span>how much of the ecosystem depends on it</span></li>
            <li className="op" aria-hidden="true">=</li>
            <li className="res"><b>Risk</b><span>where to look closer first</span></li>
          </ol>
          <div className="prose">
            <p>
              Each is a signal to look closer, never a prediction that a project will fail or be
              abandoned. Coverage says how many of the signals had data; a score with low coverage says
              little.
            </p>
          </div>
        </section>
        {weights.length ? (
          <section id="weights">
            <h2 className="sec">The weight of each signal</h2>
            <Panel title="Share of the fragility score" note="When a signal has no data, its weight is spread over the others.">
              <Bars
                rows={weights.map(({ c, i }) => ({
                  key: c.name,
                  label: <V src={P} at={`/rows/0/components/${i}/name`} value={c.name}>{c.name.replaceAll("_", " ")}</V>,
                  value: c.weight,
                  tip: `${c.name.replaceAll("_", " ")}: ${share(c.weight, 0)}`,
                  show: <V src={P} at={`/rows/0/components/${i}/weight`} value={c.weight}>{share(c.weight, 0)}</V>,
                }))}
              />
            </Panel>
          </section>
        ) : null}
        <section id="limits">
          <h2 className="sec">Known limitations</h2>
          <div className="prose">
            <p>
              GitHub&apos;s event payloads changed shape over the years. A metric uses only fields that
              exist across the whole period it covers; where the format breaks, the metric gets a new
              version instead of mixing the two.
            </p>
            <p>
              Backtests use only data from before each incident. When an export covers too little
              history, the site says <i>partial data</i> or <i>pending data</i> and shows nothing in its place.
            </p>
          </div>
        </section>
        <section id="site">
          <h2 className="sec">The site and its author</h2>
          <div className="prose">
            <p>
              This site renders only the pipeline&apos;s exports, after checking each one against its JSON
              Schema. A test fails the build if any figure does not match its export. The{" "}
              <Link href="/catalog/">data catalog</Link> shows how each one was made.
            </p>
            <p id="author">
              A non-commercial, open-source project by{" "}
              <a href="https://github.com/azzammasood">azzammasood</a>: the{" "}
              <a href="https://github.com/azzammasood/keystone-pipeline">pipeline</a> and{" "}
              <a href="https://github.com/azzammasood/keystone-site">this site</a>.
            </p>
          </div>
        </section>
        <section id="corrections">
          <h2 className="sec">Corrections</h2>
          <div className="prose">
            <p>
              If something here is wrong, open an issue on the pipeline repository:{" "}
              <a href={url}>{breakable(url)}</a>. Name the repository or package, the page, and what is
              wrong. Accepted link corrections are recorded as reviewed decisions and used from the next run.
            </p>
          </div>
        </section>
        <section id="removal">
          <h2 className="sec">Removal</h2>
          <div className="prose">
            <p>
              Maintainers can ask for their repository to be left out of the radar. Use the same issue
              tracker with the title &ldquo;removal&rdquo;; each request is reviewed by hand and answered on
              the issue.
            </p>
          </div>
        </section>
      </div>
    </Page>
  );
}
