import type { Metadata } from "next";
import { Page } from "@/components/Page";
import { Scale } from "@/components/Scale";
import { Static, V } from "@/components/V";
import * as data from "@/lib/data";
import { day } from "@/lib/format";
import { Architecture } from "./Architecture";
import { LAYERS, tint, type Tool } from "./tools";

export const metadata: Metadata = { title: "Tech stack" };
const F = "pipeline_metrics.json";

function Logo({ tool }: { tool: Tool }) {
  if (!tool.icon) {
    const letters = tool.name.replace(/\(.*\)/, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
    return (
      <span className="logo badge" aria-hidden="true">
        {letters}
      </span>
    );
  }
  return (
    <svg
      className="logo"
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ ["--ic-dark" as string]: tint(tool.icon, "dark"), ["--ic-light" as string]: tint(tool.icon, "light") }}
    >
      <path d={tool.icon.path} />
    </svg>
  );
}

export default function Stack() {
  const m = data.metrics();
  const engines = m.ok ? m.data.engines : [];
  const production = LAYERS.flatMap((l) => l.tools).filter((t) => t.status === "production").length;
  return (
    <Page
      eyebrow="tech stack"
      title="What runs, and what it proved"
      lede="Every tool here ran, with evidence."
      parts={[["tools", "Tools"], ["scale", "Engine comparison"]]}
    >
      <Architecture />

      <p className="sub" style={{ marginTop: 22 }}>
        <span className="pill prod">daily</span> production, every scheduled job ·{" "}
        <span className="pill show">showcase</span> ran locally or once{" "}
        · <Static why="tool count">{production}</Static> production tools
      </p>

      <div id="tools" className="layers2">
      {LAYERS.map((layer) => (
        <section key={layer.name} aria-labelledby={`layer-${layer.name}`}>
          <h3 id={`layer-${layer.name}`}>{layer.name}</h3>
          <ul className="tools">
            {layer.tools.map((t) => {
              const i = t.engine ? engines.findIndex((e) => e.name === t.engine) : -1;
              const e = i >= 0 ? engines[i] : undefined;
              return (
                <li key={t.name} className="tool">
                  <Logo tool={t} />
                  <div>
                    <div className="name">
                      {t.name}{" "}
                      {e?.version ? (
                        <span className="sub">
                          <V src={F} at={`/engines/${i}/version`} value={e.version} wrap />
                        </span>
                      ) : t.version ? (
                        <span className="sub">
                          <Static why="tool version (pipeline README)">{t.version}</Static>
                        </span>
                      ) : null}
                    </div>
                    <span className={`pill ${t.status === "production" ? "prod" : "show"}`}>
                      {t.status === "production" ? "daily" : "showcase"}
                    </span>
                    <p>
                      <Static why="tool role (pipeline README)">{t.role}</Static>
                    </p>
                    <p className="sub">
                      <Static why="evidence (pipeline README and docs)">{t.evidence}</Static>
                      {e?.last_used ? (
                        <>
                          {" "}
                          Last ran{" "}
                          <V src={F} at={`/engines/${i}/last_used`} value={e.last_used}>
                            {day(e.last_used)}
                          </V>
                          .
                        </>
                      ) : null}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      </div>

      <section id="scale">
        <h2 className="sec">The same rollup on three engines</h2>
        <p className="lede">One rollup, written once in portable SQL, on DuckDB, Spark and Flink at growing sizes.</p>
        <Scale />
      </section>

      <p className="sub" style={{ marginTop: 32 }}>
        Logos: Simple Icons (<Static why="licence name">CC0</Static>); trademarks belong to their owners.
      </p>
    </Page>
  );
}
