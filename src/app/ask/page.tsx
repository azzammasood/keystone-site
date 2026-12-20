import type { Metadata } from "next";
import Link from "next/link";
import { AskBox } from "@/components/AskBox";
import { Page } from "@/components/Page";
import { Limitations, Source, Status, Unavailable } from "@/components/Status";
import { V } from "@/components/V";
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
      lede="A free language model turns a question into one SQL query over the published tables; code checks the query (read-only, allowed tables and columns, a row cap) and fills every number in the answer from the result. Your question runs in your own browser over the published tables. The example questions further down are asked again every day, and a model answer is shown there only when its rows match a hand-written reference query."
    >
      <AskBox />
      <h3 style={{ marginTop: 30 }}>Example questions, answered every day</h3>
      {r.ok ? (
        <>
          <Status file={F} env={r.data} />
          {r.data.rows.map((q, i) => {
            const at = `/rows/${i}`;
            return (
              <article key={q.id} className="card" style={{ marginTop: 22 }}>
                <h3>
                  <V src={F} at={`${at}/question`} value={q.question} />
                </h3>
                <p>
                  <span className={`chip ${q.verified ? "ok" : ""}`}>
                    <V src={F} at={`${at}/source`} value={q.source}>{LABEL[q.source]}</V>
                  </span>
                </p>
                <p className="prose">
                  <V src={F} at={`${at}/text`} value={q.text} />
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
                {q.rows.length ? (
                  <div className="tbl">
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
                  {q.model ? (
                    <>
                      Planned by <V src={F} at={`${at}/model`} value={q.model} wrap /> ·{" "}
                    </>
                  ) : null}
                  data as of <V src={F} at={`${at}/as_of`} value={q.as_of}>{q.as_of ?? "unknown"}</V>
                </p>
              </article>
            );
          })}
          <p className="sub" style={{ marginTop: 22 }}>
            How the language-model features score over time: <Link href="/health/">AI health</Link>.
          </p>
          <Limitations file={F} env={r.data} />
          <Source file={F} env={r.data} />
        </>
      ) : (
        <Unavailable r={r} />
      )}
    </Page>
  );
}
