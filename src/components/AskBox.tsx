"use client";

// Free-text "ask the radar" (ADR-107). The Worker plans; this browser checks and runs the SQL and
// writes every number into the answer. The answer is client state, so it is never in the static
// HTML the trace test reads; the page's own figures stay in prepared answers below.
import { useEffect, useRef, useState } from "react";
import { ASK_URL, vote, workerApi } from "@/lib/ask/api";
import { askAvailable, openDb } from "@/lib/ask/engine";
import { askQuestion, type Answer } from "@/lib/ask/session";
import { turnstileToken, warmTurnstile } from "@/lib/ask/turnstile";

const EXAMPLES = [
  "Which repositories have the highest fragility on the radar?",
  "How many advisories of mapped packages are open per ecosystem?",
  "What advisories does PyPI/requests have?",
];

const LABEL: Record<Answer["status"], string> = {
  answer: "answered",
  refuse: "refused",
  reject: "not answered",
  block: "not run",
  unavailable: "unavailable",
};

export function AskBox() {
  const [on, setOn] = useState<boolean | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState<Answer | null>(null);
  const [voted, setVoted] = useState(false);
  const [step, setStep] = useState("");
  const widget = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void (ASK_URL ? askAvailable() : Promise.resolve(false)).then(setOn);
  }, []);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true);
    setA(null);
    setVoted(false);
    try {
      setA(await askQuestion(question, workerApi, openDb, () => turnstileToken(widget.current!), setStep));
    } catch (e) {
      setA({
        status: "unavailable",
        text: `Ask the radar could not run: ${String((e as Error).message ?? e)}`,
        sql: "",
        result: null,
        narratedBy: "code",
        model: null,
        ticket: null,
        remaining: null,
        trace: [],
        attempts: [],
      });
    } finally {
      setBusy(false);
      setStep("");
    }
  }

  if (on === false)
    return (
      <p className="status" role="status">
        <span className="state">off</span>
        <span>Free-text questions are off for this build; the prepared answers below still work.</span>
      </p>
    );

  return (
    <section className="card askbox" aria-labelledby="askbox-h" style={{ marginTop: 22 }}>
      <h3 id="askbox-h">Ask your own question</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(q);
        }}
        onFocus={warmTurnstile}
      >
        <label htmlFor="askbox-q" className="sub">
          About repositories, packages, advisories or the radar. Not about people, and no predictions.
        </label>
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <input
            id="askbox-q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={500}
            placeholder="Which repositories have the highest fragility?"
            style={{ flex: "1 1 220px", minWidth: 0 }}
          />
          <button type="submit" disabled={busy || !q.trim() || on === null}>
            {busy ? "asking…" : "ask"}
          </button>
        </div>
        <p className="sub" style={{ marginTop: 8 }}>
          Try:{" "}
          {EXAMPLES.map((ex, i) => (
            <span key={ex}>
              {i ? " · " : ""}
              <button type="button" className="linkish" onClick={() => (setQ(ex), void ask(ex))} disabled={busy}>
                {ex}
              </button>
            </span>
          ))}
        </p>
        <div ref={widget} />
      </form>

      <div aria-live="polite">
        {busy && step ? (
          <p className="sub" style={{ marginTop: 12 }}>
            {step}
          </p>
        ) : null}
        {a ? (
          <div style={{ marginTop: 14 }}>
            <p>
              <span className={`chip ${a.status === "answer" ? "ok" : ""}`}>{LABEL[a.status]}</span>
            </p>
            <p className="prose">{a.text}</p>
            {a.result && a.result.rows.length ? (
              <div className="tbl" role="group" tabIndex={0} aria-label="Query result">
                <table className="cards" role="table">
                  <thead role="rowgroup">
                    <tr role="row">
                      {a.result.columns.map((c) => (
                        <th role="columnheader" scope="col" key={c}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {a.result.rows.slice(0, 20).map((r, i) => (
                      <tr role="row" key={i}>
                        {r.map((v, j) => (
                          <td role="cell" key={j} data-label={a.result!.columns[j]}>
                            {v === null ? "no value" : typeof v === "object" ? JSON.stringify(v) : String(v)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {a.sql ? (
              <details>
                <summary>The query</summary>
                <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  <code>{a.sql}</code>
                </pre>
              </details>
            ) : null}
            {a.trace.length || a.attempts.length ? (
              <details>
                <summary>How it was answered</summary>
                <ul>
                  {a.attempts.map((t, i) => (
                    <li key={`a${i}`}>
                      {t.stage}: {t.model} {t.outcome || "ok"} ({t.tokens} tokens, {t.latency_s} s)
                    </li>
                  ))}
                  {a.trace.map((t, i) => (
                    <li key={`t${i}`}>
                      {t.step}: {t.outcome}
                      {t.detail ? ` (${t.detail})` : ""}
                    </li>
                  ))}
                  <li>
                    wording: {a.narratedBy === "model" ? `the model's sentence, numbers filled in by code` : a.narratedBy === "template" ? "a fixed template" : "code"}
                  </li>
                </ul>
              </details>
            ) : null}
            <p className="sub">
              {a.remaining ? `${a.remaining.visitor_today} of your questions left today. ` : ""}
              {a.ticket && a.status === "answer" ? (
                voted ? (
                  "Thanks for the vote."
                ) : (
                  <>
                    Useful?{" "}
                    <button type="button" className="linkish" onClick={() => (setVoted(true), void vote(a.ticket!, "up"))}>
                      yes
                    </button>{" "}
                    ·{" "}
                    <button type="button" className="linkish" onClick={() => (setVoted(true), void vote(a.ticket!, "down"))}>
                      no
                    </button>
                  </>
                )
              ) : null}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
