import type { Metadata } from "next";
import { AiHealth } from "@/components/AiHealth";
import { AskBox } from "@/components/AskBox";
import { Page } from "@/components/Page";
import { Limitations, Source, Status, Unavailable } from "@/components/Status";
import { V } from "@/components/V";
import { Bars, Panel } from "@/components/charts";
import * as data from "@/lib/data";
import type { PreparedRow } from "@/lib/types";

export const metadata: Metadata = { title: "Ask the radar" };
const F = "ask_prepared.json";

const LABEL: Record<PreparedRow["source"], string> = {
  model: "model's query, checked",
  reference: "reference query",
  refusal: "refused",
  none: "no answer today",
};

export default function Ask() {
  const r = data.prepared();
  return (
    <Page
      eyebrow="ask the radar"
      title="Questions, answered by query"
      lede="Ask in plain words. A free model writes one SQL query, code checks it, and your browser runs it over the published tables. Every number comes from the result."
    >
      <AskBox />
      <h2 className="sec">Example questions, answered every day</h2>
      {r.ok ? (
        <>
          <Status file={F} env={r.data} />
          <div className="cards two">
          {r.data.rows.map((q, i) => {
            const at = `/rows/${i}`;
            return (
              <article key={q.id} className="card">
                <h3 className="q">
                  <V src={F} at={`${at}/question`} value={q.question} />
                </h3>
                <p>
                  <span className={`chip ${q.verified ? "ok" : ""}`}>
                    <V src={F} at={`${at}/source`} value={q.source}>{LABEL[q.source]}</V>
                  </span>
                </p>
                <p className="prose">
                  {/* The date the text opens with is shown under the answer. */}
                  <V src={F} at={`${at}/text`} value={q.text}>{q.text.replace(/^As of [\d-]+ \(the query pack's data end\): /, "")}</V>
                </p>
                {q.source === "reference" ? (
                  <p className="sub">
                    {q.status === "unavailable" ? (
                      <>
                        No model answered today
                        {q.reason ? (
                          <>
                            {" "}(<V src={F} at={`${at}/reason`} value={q.reason} />)
                          </>
                        ) : null}
                        , so the reference query&apos;s own result is shown.
                      </>
                    ) : (
                      <>
                        The model&apos;s query did not match the reference today, so the reference
                        query&apos;s own result is shown.
                      </>
                    )}
                  </p>
                ) : null}
                {/* Two columns, a name and an amount: a bar chart says it better than a table. */}
                {q.columns.length === 2 && q.rows.length > 1 && q.rows.every((x) => typeof x[1] === "number") ? (
                  <Panel title={q.columns[1]!.replaceAll("_", " ")}>
                    <Bars
                      rows={q.rows.map((x, k) => ({ x, k })).sort((a, b) => (b.x[1] as number) - (a.x[1] as number)).map(({ x, k }) => ({
                        key: String(k),
                        label: <V src={F} at={`${at}/rows/${k}/0`} value={x[0]!}>{x[0] === null ? "no value" : String(x[0]).toLowerCase()}</V>,
                        value: x[1] as number,
                        tip: `${x[0] ?? "no value"}: ${(x[1] as number).toLocaleString("en-US")}`,
                        show: <V src={F} at={`${at}/rows/${k}/1`} value={x[1]!}>{(x[1] as number).toLocaleString("en-US")}</V>,
                      }))}
                    />
                  </Panel>
                ) : q.rows.length && q.columns.length > 1 ? (
                  <div className="tbl" role="group" tabIndex={0} aria-label="Query result">
                    <table role="table">
                      <thead role="rowgroup">
                        <tr role="row">
                          {q.columns.map((c, j) => (
                            <th role="columnheader" scope="col" key={j}>
                              <V src={F} at={`${at}/columns/${j}`} value={c} wrap />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody role="rowgroup">
                        {q.rows.map((row, k) => (
                          <tr role="row" key={k}>
                            {row.map((v, j) => (
                              <td role="cell" key={j}>
                                <V src={F} at={`${at}/rows/${k}/${j}`} value={v} wrap>
                                  {v === null ? "no value" : String(v)}
                                </V>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {q.row_count > q.rows.length ? (
                  <p className="sub">
                    Showing <V src={F} at={`${at}/rows`} derive="len" value={q.rows.length} /> of{" "}
                    <V src={F} at={`${at}/row_count`} value={q.row_count} /> rows.
                  </p>
                ) : null}
                {q.sql ? (
                  <details>
                    <summary>The query</summary>
                    <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                      <code>
                        <V src={F} at={`${at}/sql`} value={q.sql} />
                      </code>
                    </pre>
                  </details>
                ) : null}
                <p className="sub">
                  data as of <V src={F} at={`${at}/as_of`} value={q.as_of}>{q.as_of ?? "unknown"}</V>
                </p>
              </article>
            );
          })}
          </div>
          <Limitations file={F} env={r.data} />
          <Source file={F} env={r.data} />
        </>
      ) : (
        <Unavailable r={r} />
      )}
      <AiHealth />
    </Page>
  );
}
