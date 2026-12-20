// Ask the radar API (ADR-107; the Roshni pattern). No Cloudflare imports here, so it runs under
// plain vitest.
//
//   POST /v1/ask      {question, turnstile?} -> the router first (no model, no quota): block,
//                     refuse, or a template query; otherwise Turnstile (when on), one question
//                     from the caps, the Prompt Guard screen, and the planner's plan
//   POST /v1/replan   {ticket, feedback}           -> the one corrected plan (guard reason or
//                     the query's error, as the browser saw it)
//   POST /v1/narrate  {ticket, columns, rows, row_count} -> the narrator's text with blanks,
//                     checked here (wording, no number of its own); the browser fills the blanks
//   POST /v1/feedback {ticket, vote, reason?}      -> one up/down vote per answer (counts only)
//   GET  /v1/quota                                 -> questions left today
//   GET  /v1/stats                                 -> daily usage counts (no text, no ids)
//
// The browser runs the SQL (DuckDB-WASM over the query pack) with the same guard as Python;
// this Worker holds the keys, the caps and the prompts, which come from the pipeline's
// ask_context.json, never from the browser. No number in an answer comes from a model.
import type { AskContext } from "../../src/lib/ask/rules/context";
import { bareProblems, modelReason } from "../../src/lib/ask/rules/prose";
import { dataBlock } from "../../src/lib/ask/rules/py";
import { route } from "../../src/lib/ask/rules/router";
import { type Attempt, type ChainDeps, CONFIG, complete, guardScore, parseJson, tokens } from "./chain";
import { type Admission, type Limits, MAX_REPLANS, type Remaining, type Ticket } from "./quota";
import { BUCKETS_S, type Day, type Event, FEEDBACK_REASONS, STATS_DAYS } from "./stats";

export type Context = AskContext;

/** What the handler needs from the Durable Object (time is the object's own clock). */
export interface QuotaApi {
  admit(visitor: string): Promise<Admission>;
  remaining(visitor: string): Promise<Remaining>;
  addTokens(n: number): Promise<void>;
  putTicket(id: string, t: Ticket): Promise<void>;
  ticket(id: string, visitor: string): Promise<Ticket | null>;
  record(e: Event): Promise<void>;
  stats(): Promise<{ days: (Day & { date: string })[]; limits: Limits }>;
}

export type Deps = {
  quota: QuotaApi;
  chain: ChainDeps;
  context: () => Promise<Context>;
  visitor: string;
  newId: () => string;
  now: () => number;
  /** Cloudflare Turnstile check of a widget token; absent when Turnstile is off. */
  verifyHuman?: (token: string) => Promise<boolean>;
};

const MAX_BODY = 32_768;
const MAX_SQL = 4_000;
const MAX_FEEDBACK = 300;
const MAX_CELL = 200;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const latency = (atts: Attempt[]) => Math.round(atts.reduce((s, a) => s + a.latency_s, 0) * 100) / 100;

const publicAttempts = (atts: Attempt[], stage: string) =>
  atts.map((a) => ({ stage, model: `${a.provider}/${a.model}`, outcome: a.outcome, tokens: a.tokens_in + a.tokens_out, latency_s: a.latency_s }));

/** Light checks on the planner's reply; the browser's guard does the full check. */
export function planProblems(text: string): string[] {
  let plan: Record<string, unknown>;
  try {
    plan = parseJson(text);
  } catch {
    return ["reply is not JSON"];
  }
  if (plan.action === "refuse") return [];
  if (plan.action !== "sql") return ["action is not sql or refuse"];
  const sql = typeof plan.sql === "string" ? plan.sql.trim().replace(/;\s*$/, "") : "";
  if (!sql) return ["action sql but no sql"];
  if (sql.length > MAX_SQL) return ["sql too long"];
  if (!/^(select|with)\b/i.test(sql)) return ["only SELECT queries are allowed"];
  return [];
}

/** The narrator's reply: a JSON object with text whose words pass the checks. */
export function narrationProblems(text: string, ctx: Context): string[] {
  let obj: Record<string, unknown>;
  try {
    obj = parseJson(text);
  } catch {
    return ["reply is not JSON"];
  }
  if (typeof obj.text !== "string" || !obj.text.trim()) return ["no text"];
  const why = bareProblems(obj.text, ctx.prose);
  return why ? [why] : [];
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

const withMaxTokens = (deps: Deps, n: number): ChainDeps => ({
  ...deps.chain,
  config: { ...(deps.chain.config ?? CONFIG), max_tokens: n },
});

/** One plan: the planner sees the question, the semantic layer and, on the retry, feedback,
 *  as quoted data (keystone.ask.engine.ChainPlanner). */
async function plan(deps: Deps, ctx: Context, id: string, t: Ticket, feedback?: string) {
  const doc: Record<string, unknown> = { question: t.question, semantic_layer: ctx.layer };
  if (feedback) doc.feedback = feedback;
  const comp = await complete(
    [
      { role: "system", content: ctx.planner_system },
      { role: "user", content: dataBlock(doc, ctx.preamble) },
    ],
    planProblems,
    withMaxTokens(deps, ctx.planner_max_tokens),
    true,
  );
  const used = tokens(comp.attempts);
  await deps.quota.addTokens(used);
  const attempts = publicAttempts(comp.attempts, feedback ? "plan2" : "plan1");
  const p = comp.text === null ? null : parseJson(comp.text);
  const outcome = p === null ? "failed" : p.action === "refuse" ? "refused" : "planned";
  await deps.quota.record({ kind: "plan", outcome, replan: feedback ? "guard" : undefined, latency_s: latency(comp.attempts), tokens: used });
  if (p === null) return { status: "unavailable", reason: "No language model answered; try again later.", attempts };
  if (p.action === "refuse") return { status: "refused", reason: modelReason(String(p.reason ?? ""), ctx.prose), attempts };
  await deps.quota.putTicket(id, t);
  return {
    status: "planned",
    ticket: id,
    sql: String(p.sql).trim().replace(/;\s*$/, ""),
    model: comp.model,
    replans_left: MAX_REPLANS - t.replans,
    attempts,
  };
}

const cell = (v: unknown) =>
  typeof v === "string" ? v.slice(0, MAX_CELL) : typeof v === "number" || typeof v === "boolean" || v === null ? v : String(v).slice(0, MAX_CELL);

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/\/+$/, "");

  if (req.method === "GET" && path === "/v1/quota") {
    return json(200, { status: "ok", remaining: await deps.quota.remaining(deps.visitor) });
  }
  if (req.method === "GET" && path === "/v1/stats") {
    const s = await deps.quota.stats();
    const caps = {
      visitor_per_minute: s.limits.visitorPerMinute,
      visitor_per_day: s.limits.visitorPerDay,
      site_per_minute: s.limits.globalPerMinute,
      site_per_day: s.limits.globalPerDay,
      site_tokens_per_day: s.limits.tokensPerDay,
    };
    return json(200, { status: "ok", window_days: STATS_DAYS, buckets_s: BUCKETS_S, caps, days: s.days });
  }
  if (req.method !== "POST") return json(404, { status: "not_found" });
  const body = await readBody(req);
  if (!body) return json(400, { status: "bad_request", reason: "Send a JSON object under 32 KB." });
  const ctx = await deps.context();

  if (path === "/v1/ask") {
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question || question.length > ctx.max_question_chars)
      return json(400, { status: "bad_request", reason: `Questions must be 1 to ${ctx.max_question_chars} characters.` });
    // The router costs nothing: refusals, blocks and template queries need no model.
    const r = route(question, ctx);
    if (r.status === "block") {
      await deps.quota.record({ kind: "blocked" });
      return json(200, { status: "blocked", reason: r.reason, rule: r.rule });
    }
    if (r.status === "refuse") return json(200, { status: "refused", reason: r.reason, rule: r.rule });
    if (r.status === "template") return json(200, { status: "template", sql: r.sql, rule: r.rule });
    if (deps.verifyHuman) {
      const token = typeof body.turnstile === "string" ? body.turnstile.slice(0, 2048) : "";
      if (!token || !(await deps.verifyHuman(token))) {
        await deps.quota.record({ kind: "challenge" });
        return json(403, { status: "challenge", reason: "The browser check did not pass; please ask again." });
      }
    }
    const adm = await deps.quota.admit(deps.visitor);
    if (!adm.ok) return json(429, { status: "capped", reason: adm.reason, retry_after_s: adm.retry_after_s, remaining: adm.remaining });
    const score = await guardScore(question, deps.chain);
    if (score !== null && score >= CONFIG.guard.threshold) {
      await deps.quota.record({ kind: "blocked" });
      return json(200, { status: "blocked", reason: "The question was not run: it reads like a prompt-injection attempt.", remaining: adm.remaining });
    }
    const id = deps.newId();
    const t: Ticket = { visitor: deps.visitor, question, created: deps.now(), replans: 0, narrated: false, history: [] };
    return json(200, { ...(await plan(deps, ctx, id, t)), remaining: adm.remaining, guard: score });
  }

  const id = typeof body.ticket === "string" ? body.ticket : "";
  const t = id ? await deps.quota.ticket(id, deps.visitor) : null;
  if (!t) return json(404, { status: "unknown_ticket", reason: "Ask the question again." });

  if (path === "/v1/replan") {
    if (t.replans >= MAX_REPLANS) return json(409, { status: "used", reason: "This question already had its corrected try." });
    const feedback = String(body.feedback ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_FEEDBACK);
    if (!feedback) return json(400, { status: "bad_request", reason: "feedback is required." });
    t.replans++;
    await deps.quota.putTicket(id, t);
    return json(200, await plan(deps, ctx, id, t, feedback));
  }

  if (path === "/v1/feedback") {
    const vote = body.vote;
    if (vote !== "up" && vote !== "down") return json(400, { status: "bad_request", reason: "vote is up or down." });
    const reason = FEEDBACK_REASONS.find((r) => r === body.reason);
    if (t.voted) return json(409, { status: "used", reason: "This answer already has a vote." });
    t.voted = true;
    await deps.quota.putTicket(id, t);
    await deps.quota.record({ kind: "feedback", vote, reason: vote === "down" ? reason : undefined });
    return json(200, { status: "recorded" });
  }

  if (path === "/v1/narrate") {
    if (t.narrated) return json(409, { status: "used", reason: "This answer was already narrated." });
    const columns = Array.isArray(body.columns) ? body.columns.map((c) => String(c).slice(0, 80)).slice(0, 40) : [];
    const rows = Array.isArray(body.rows)
      ? body.rows.slice(0, ctx.narrate_rows).map((r) => (Array.isArray(r) ? r.slice(0, columns.length).map(cell) : []))
      : [];
    const rowCount = Number.isInteger(body.row_count) ? Number(body.row_count) : rows.length;
    t.narrated = true;
    await deps.quota.putTicket(id, t);
    const comp = await complete(
      [
        { role: "system", content: ctx.narrator_system },
        { role: "user", content: dataBlock({ question: t.question, columns, rows, row_count: rowCount }, ctx.preamble) },
      ],
      (text) => narrationProblems(text, ctx),
      withMaxTokens(deps, ctx.narrator_max_tokens),
      true,
    );
    const used = tokens(comp.attempts);
    await deps.quota.addTokens(used);
    await deps.quota.record({ kind: "narrate", outcome: comp.text === null ? "template" : "narrated", latency_s: latency(comp.attempts), tokens: used });
    const attempts = publicAttempts(comp.attempts, "narrate");
    if (comp.text === null) return json(200, { status: "template", attempts });
    return json(200, { status: "narrated", text: String(parseJson(comp.text).text), model: comp.model, attempts });
  }

  return json(404, { status: "not_found" });
}

let cached: { at: number; ctx: Context; url: string } | null = null;
const CONTEXT_TTL_MS = 10 * 60_000;

/** The pipeline's ask context (the site serves it), cached per isolate for ten minutes. */
export async function loadContext(url: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Context> {
  if (cached && cached.url === url && now - cached.at < CONTEXT_TTL_MS) return cached.ctx;
  const resp = await fetcher(url, { headers: { "User-Agent": "keystone-ask-worker" } });
  if (!resp.ok) throw new Error(`context ${resp.status}`);
  const ctx = (await resp.json()) as Context;
  if (ctx.bundle_version !== 1 || !ctx.planner_system) throw new Error("unexpected context");
  cached = { at: now, ctx, url };
  return ctx;
}
