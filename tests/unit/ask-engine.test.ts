// engine.ts on the real query pack in DuckDB-WASM's Node build. Needs public/data/ask/ (npm run
// data) and public/duckdb/ (scripts/sync-duckdb.mjs); skipped where they are absent (CI uses the
// fixture snapshot, which has no query pack).
import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { absentValues, execute, serialize, type Db } from "../../src/lib/ask/engine";
import type { AskContext } from "../../src/lib/ask/rules/context";
import { guard } from "../../src/lib/ask/rules/guard";
import { nodeDb, readBytes } from "./helpers/nodeDb";

const DIR = "public/data/ask";
const EXT = "public/duckdb/ext/v1.5.4/wasm_eh";
const ready = existsSync(`${DIR}/context.json`) && existsSync(`${EXT}/json.duckdb_extension.wasm`);

describe.skipIf(!ready)("engine on the live query pack", () => {
  let db: Db;
  let ctx: AskContext;
  beforeAll(async () => {
    ctx = JSON.parse(readFileSync(`${DIR}/context.json`, "utf8")) as AskContext;
    const d = await nodeDb();
    for (const [name, t] of Object.entries(ctx.tables)) {
      d.register(t.file, readBytes(`${DIR}/${t.file}`));
      await d.query(`create table "${name}" as select * from read_parquet('${t.file}')`);
    }
    db = d;
  }, 60_000);

  test("serialize, guard and execute a planner-style query", async () => {
    const sql = "SELECT repo_name, risk, fragility FROM radar WHERE scored ORDER BY risk DESC LIMIT 3";
    const v = guard(await serialize(db, sql), ctx);
    expect(v.ok).toBe(true);
    const r = await execute(db, sql, ctx.guard.row_cap);
    expect(r.columns).toEqual(["repo_name", "risk", "fragility"]);
    expect(r.rows).toHaveLength(3);
    expect(typeof r.rows[0]![1]).toBe("number");
  });

  test("dates and timestamps read as Python's isoformat", async () => {
    const r = await execute(db, "SELECT vuln_id, published_at FROM fct_vuln WHERE published_at IS NOT NULL LIMIT 1", 5);
    expect(String(r.rows[0]![1])).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/);
  });

  test("an absent filter value gets None and what exists", async () => {
    const sql = "SELECT COUNT(vuln_id) AS n FROM fct_vuln WHERE ecosystem = 'Cobol'";
    const v = guard(await serialize(db, sql), ctx);
    expect(v.ok).toBe(true);
    const lines = await absentValues(db, v.ok ? v.filters : [], ctx);
    expect(lines[0]).toMatch(/^None: no fct_vuln\.ecosystem equals 'Cobol'\. Values that exist: /);
  });

  test("the browser's DuckDB parses every parity query to the same verdict", async () => {
    const P = JSON.parse(readFileSync("fixtures/ask_parity.json", "utf8")) as {
      context: AskContext;
      guard: { sql: string; ok: boolean; kind?: string }[];
    };
    const differ: string[] = [];
    for (const c of P.guard) {
      const v = guard(await serialize(db, c.sql), P.context);
      if (v.ok !== c.ok || (!v.ok && v.kind !== c.kind)) differ.push(`${c.sql} -> ${JSON.stringify(v)}`);
    }
    expect(differ).toEqual([]);
  });
});
