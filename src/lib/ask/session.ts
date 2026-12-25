// One question from the visitor's browser, in keystone.ask.engine.ask's order (ADR-107): the
// Worker routes and plans; here the guard checks the plan, DuckDB runs it, and one corrected
// try goes back to the Worker when the guard rejects it or the query fails. Absent values are
// answered by code; otherwise the narrator's blanks are filled from the rows, and any text that
// fails falls back to the template. No number on the page comes from a model.
import { type Db, type Result, absentValues, execute, serialize } from "./engine";
import type { AskContext } from "./rules/context";
import { guard } from "./rules/guard";
import { fillBlanks, templateText } from "./rules/prose";

export type Attempt = { stage: string; model: string; outcome: string; tokens: number; latency_s: number };
export type Remaining = { visitor_today: number; site_today: number };
export type PlanReply = {
  status: "planned" | "template" | "refused" | "blocked" | "capped" | "challenge" | "unavailable" | "unknown_ticket" | "used" | "bad_request" | "error";
  reason?: string;
  rule?: string;
  ticket?: string;
  sql?: string;
  model?: string;
  replans_left?: number;
  remaining?: Remaining;
  retry_after_s?: number;
  attempts?: Attempt[];
};
export type NarrateReply = { status: "narrated" | "template" | string; text?: string; model?: string; attempts?: Attempt[] };

export interface Api {
  ask(question: string, turnstile: string | null): Promise<PlanReply>;
  replan(ticket: string, feedback: string): Promise<PlanReply>;
  narrate(ticket: string, columns: string[], rows: unknown[][], rowCount: number): Promise<NarrateReply>;
}

export type TraceStep = { step: string; outcome: string; detail: string; ms?: number };
export type Answer = {
  status: "answer" | "refuse" | "reject" | "block" | "unavailable";
  text: string;
  sql: string;
  result: Result | null;
  narratedBy: "model" | "template" | "code";
  model: string | null;
  ticket: string | null;
  remaining: Remaining | null;
  trace: TraceStep[];
  attempts: Attempt[];
};

/** The Worker's cap reasons (worker/src/quota.ts) in words; the free model quota is shared. */
export function cappedText(reason: string | undefined, retryAfterS: number | undefined): string {
  const wait = retryAfterS === undefined ? "" : retryAfterS < 120 ? ` in ${Math.max(1, Math.round(retryAfterS))} seconds` : ` in about ${Math.ceil(retryAfterS / 3600)} hours`;
  switch (reason) {
    case "visitor_minute":
      return `That is the most questions one visitor can ask in a minute; ask again${wait}.`;
    case "visitor_day":
      return `You have asked today's questions; ask again${wait} (the count resets at midnight UTC).`;
    case "site_minute":
      return `Many people are asking right now; ask again${wait}.`;
    case "site_day":
    case "site_tokens":
      return `The site has used today's free questions; ask again${wait} (midnight UTC). The example answers below still work.`;
    default:
      return "Ask the radar is busy right now; please ask again later.";
  }
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export async function askQuestion(
  question: string,
  api: Api,
  open: () => Promise<{ db: Db; ctx: AskContext }>,
  turnstile: () => Promise<string | null>,
  onStep: (step: string) => void = () => {},
): Promise<Answer> {
  const trace: TraceStep[] = [];
  const attempts: Attempt[] = [];
  const done = (a: Partial<Answer> & Pick<Answer, "status" | "text">): Answer => ({
    sql: "",
    result: null,
    narratedBy: "code",
    model: null,
    ticket: null,
    remaining: null,
    ...a,
    trace,
    attempts,
  });

  // The database loads while the Worker plans. The first ask carries no Turnstile token: the
  // router's answers (refusals, blocks, template queries) cost nothing and need none; only when
  // the Worker asks for the check does the widget run.
  const opening = open();
  let engineReady = false;
  void opening.then(() => (engineReady = true), () => {});
  onStep("Reading your question…");
  let reply = await api.ask(question, null);
  if (reply.status === "challenge") {
    onStep("Checking that you are not a bot…");
    reply = await api.ask(question, await turnstile());
  }
  attempts.push(...(reply.attempts ?? []));
  const remaining = reply.remaining ?? null;
  trace.push({ step: "router", outcome: reply.status, detail: reply.rule ?? "" });
  if (reply.status === "blocked") return done({ status: "block", text: reply.reason ?? "The question was not run." });
  if (reply.status === "refused") return done({ status: "refuse", text: reply.reason ?? "", remaining });
  if (reply.status === "capped") return done({ status: "unavailable", text: cappedText(reply.reason, reply.retry_after_s), remaining });
  if (reply.status !== "planned" && reply.status !== "template")
    return done({ status: "unavailable", text: reply.reason ?? "Ask the radar is unavailable right now.", remaining });

  if (!engineReady) onStep("Loading the query engine (first question only, about a minute on a slow line)…");
  const { db, ctx } = await opening;
  onStep("Running the query in your browser…");
  const template = reply.status === "template";
  let result: Result | null = null;
  let sql = "";
  let filters: Parameters<typeof absentValues>[1] = [];
  let why = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    sql = reply.sql ?? "";
    const t0 = now();
    const verdict = guard(await serialize(db, sql), ctx);
    if (!verdict.ok) {
      trace.push({ step: "sql_guard", outcome: "rejected", detail: `${verdict.kind}: ${verdict.reason}`, ms: now() - t0 });
      why = verdict.reason;
    } else {
      trace.push({ step: "sql_guard", outcome: "passed", detail: verdict.capped ? "capped" : "", ms: now() - t0 });
      const t1 = now();
      try {
        result = await execute(db, sql, ctx.guard.row_cap);
        filters = verdict.filters;
        trace.push({ step: "execute", outcome: "ok", detail: `${result.rows.length} rows`, ms: now() - t1 });
        break;
      } catch (e) {
        const msg = String((e as Error).message ?? e).split("\n")[0]!.slice(0, 300);
        trace.push({ step: "execute", outcome: "error", detail: msg, ms: now() - t1 });
        why = ctx.feedback.error.replace("{err}", msg);
      }
    }
    if (template || attempt === 2 || !reply.ticket || !reply.replans_left) break;
    reply = await api.replan(reply.ticket, why);
    attempts.push(...(reply.attempts ?? []));
    if (reply.status === "refused") return done({ status: "refuse", text: reply.reason ?? "", sql, remaining });
    if (reply.status !== "planned") return done({ status: "unavailable", text: reply.reason ?? "No language model answered; try again later.", remaining });
  }
  if (!result) return done({ status: "reject", text: `The question was not answered: ${why}`, sql, remaining, ticket: reply.ticket ?? null });

  const asOf = ctx.as_of;
  const absent = await absentValues(db, filters, ctx);
  let body: string;
  let narratedBy: Answer["narratedBy"] = "code";
  let model: string | null = reply.model ?? null;
  if (absent.length) body = (result.rows.length ? templateText(result.columns, result.rows, result.floats) + " " : "") + absent.join(" ");
  else if (!result.rows.length) body = "None: no rows match.";
  else {
    body = "";
    if (!template && reply.ticket) {
      onStep("Writing the answer…");
      const n = await api.narrate(reply.ticket, result.columns, result.rows.slice(0, ctx.narrate_rows), result.rows.length);
      attempts.push(...(n.attempts ?? []));
      if (n.status === "narrated" && n.text) {
        const f = fillBlanks(n.text, result.columns, result.rows, ctx, result.floats);
        trace.push({ step: "narrator", outcome: f.filled ? "filled" : "rejected", detail: f.why });
        if (f.filled) {
          body = f.filled;
          narratedBy = "model";
          model = n.model ?? model;
        }
      }
    }
    if (!body) {
      body = templateText(result.columns, result.rows, result.floats);
      narratedBy = "template";
    }
  }
  return done({
    status: "answer",
    text: `As of ${asOf} (the query pack's data end): ${body}`,
    sql,
    result,
    narratedBy,
    model,
    ticket: reply.ticket ?? null,
    remaining,
  });
}
