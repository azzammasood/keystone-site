// The ask ports against keystone.ask (fixtures/ask_parity.json, written by
// `python -m keystone.ask.web parity` and kept equal to the pipeline's main by sync-schemas).
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { AskContext } from "../../src/lib/ask/rules/context";
import { guard } from "../../src/lib/ask/rules/guard";
import { fillBlanks } from "../../src/lib/ask/rules/prose";
import { route } from "../../src/lib/ask/rules/router";

type Parity = {
  context: AskContext;
  router: { question: string; status: string; rule: string; reason: string; sql: string }[];
  guard: { sql: string; ast: string; ok: boolean; kind?: string; capped?: boolean; filters?: { table: string; column: string; values: string[] }[] }[];
  fill: { text: string; columns: string[]; rows: unknown[][]; filled: string | null; why: string }[];
};
const P = JSON.parse(readFileSync("fixtures/ask_parity.json", "utf8")) as Parity;
const key = (f: { table: string; column: string; values: string[] }) => `${f.table}.${f.column}=${f.values.join("|")}`;

describe("router", () => {
  for (const c of P.router)
    test(c.question.slice(0, 70), () => {
      expect(route(c.question, P.context)).toEqual({ status: c.status, rule: c.rule, reason: c.reason, sql: c.sql });
    });
});

describe("guard", () => {
  for (const c of P.guard)
    test(c.sql.slice(0, 70), () => {
      const v = guard(c.ast, P.context);
      if (c.ok) {
        expect(v).toMatchObject({ ok: true, capped: c.capped });
        expect(v.ok && v.filters.map(key).sort()).toEqual((c.filters ?? []).map(key).sort());
      } else expect(v).toMatchObject({ ok: false, kind: c.kind });
    });
});

describe("fill_blanks", () => {
  for (const c of P.fill)
    test(c.text, () => {
      const floats = c.columns.map((_, j) => c.rows.some((r) => typeof r[j] === "number" && !Number.isInteger(r[j])));
      expect(fillBlanks(c.text, c.columns, c.rows, P.context, floats)).toEqual({ filled: c.filled, why: c.why });
    });
});
