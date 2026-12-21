// The browser flow (session.ts) with a scripted Worker and a stub database: the order of steps
// and who writes the numbers, not DuckDB itself (the parity tests pin the guard).
import { describe, expect, test } from "vitest";
import parity from "../../fixtures/ask_parity.json";
import type { Db } from "../../src/lib/ask/engine";
import type { AskContext } from "../../src/lib/ask/rules/context";
import { type Api, type PlanReply, askQuestion, cappedText } from "../../src/lib/ask/session";

const P = parity as unknown as { context: AskContext; guard: { sql: string; ast: string; ok: boolean }[] };
const ctx = P.context;
const astOf = new Map(P.guard.map((g) => [g.sql, g.ast]));
const GOOD = P.guard.find((g) => g.ok && g.sql.startsWith("SELECT repo_name, fragility"))!.sql;
const BAD = "SELECT * FROM dim_repo";

function db(rows: unknown[][], columns = ["repo_name", "fragility"], types = ["VARCHAR", "DOUBLE"]): Db {
  return {
    async query(sql, params) {
      if (sql.startsWith("select json_serialize_sql")) return [{ j: astOf.get(String(params![0])) }];
      if (sql.startsWith("describe")) return columns.map((c, i) => ({ column_name: c, column_type: types[i] }));
      if (sql.startsWith("select 1 as x")) return [{ x: 1 }];
      return rows.map((r) => Object.fromEntries(r.map((v, i) => [`c${i}`, v])));
    },
  };
}

function api(plans: PlanReply[], narration?: string): Api & { feedback: string[] } {
  const feedback: string[] = [];
  return {
    feedback,
    ask: async () => plans.shift()!,
    replan: async (_t, f) => (feedback.push(f), plans.shift()!),
    narrate: async () => (narration ? { status: "narrated", text: narration, model: "groq/m1" } : { status: "template" }),
  };
}

const planned = (sql: string, left = 1): PlanReply => ({ status: "planned", ticket: "t1", sql, model: "groq/m1", replans_left: left });
const open = (d: Db) => async () => ({ db: d, ctx });
const noTurnstile = async () => null;

describe("askQuestion", () => {
  test("a narrated answer gets its numbers from the rows, not the model", async () => {
    const a = await askQuestion("q", api([planned(GOOD)], "{{r1.repo_name}} leads with {{r1.fragility}}."), open(db([["acme/leftpad", 72.0]])), noTurnstile);
    expect(a.status).toBe("answer");
    expect(a.narratedBy).toBe("model");
    expect(a.text).toBe(`As of ${ctx.as_of} (the query pack's data end): acme/leftpad leads with 72.`);
  });

  test("a guard rejection goes back once with the reason, then the corrected plan runs", async () => {
    const w = api([planned(BAD), planned(GOOD, 0)]);
    const a = await askQuestion("q", w, open(db([["acme/leftpad", 72.5]])), noTurnstile);
    expect(w.feedback).toEqual(["SELECT * is not allowed; name the columns"]);
    expect(a.status).toBe("answer");
    expect(a.narratedBy).toBe("template");
    expect(a.text).toContain("repo_name acme/leftpad, fragility 72.5");
  });

  test("a second rejection is not retried", async () => {
    const a = await askQuestion("q", api([planned(BAD), planned(BAD, 0)]), open(db([])), noTurnstile);
    expect(a).toMatchObject({ status: "reject", text: "The question was not answered: SELECT * is not allowed; name the columns" });
  });

  test("router refusals and blocks come back as they are", async () => {
    expect((await askQuestion("q", api([{ status: "refused", reason: "no people" }]), open(db([])), noTurnstile)).status).toBe("refuse");
    expect((await askQuestion("q", api([{ status: "blocked", reason: "x" }]), open(db([])), noTurnstile)).status).toBe("block");
  });

  test("the Turnstile check runs only when the Worker asks for it", async () => {
    let checks = 0;
    const turn = async () => (checks++, "tok");
    await askQuestion("q", api([{ status: "refused", reason: "no" }]), open(db([])), turn);
    expect(checks).toBe(0);
    await askQuestion("q", api([{ status: "challenge" }, planned(GOOD)]), open(db([["a", 1.5]])), turn);
    expect(checks).toBe(1);
  });

  test("a cap reads as a sentence with the wait, never as its code", async () => {
    const a = await askQuestion("q", api([{ status: "capped", reason: "visitor_minute", retry_after_s: 42 }]), open(db([])), noTurnstile);
    expect(a.text).toBe("That is the most questions one visitor can ask in a minute; ask again in 42 seconds.");
    expect(cappedText("site_tokens", 7200)).toContain("in about 2 hours");
    expect(cappedText(undefined, undefined)).not.toContain("_");
  });

  test("no rows is answered by code", async () => {
    const a = await askQuestion("q", api([planned(GOOD)], "{{row_count}} rows."), open(db([])), noTurnstile);
    expect(a.text).toContain("None: no rows match.");
  });
});

