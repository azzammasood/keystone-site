// The browser side of ask the radar (ADR-107): DuckDB-WASM over the query pack, loaded only
// when a visitor asks. The engine, its worker and the json/parquet extensions come from this
// site (scripts/sync-duckdb.mjs); the tables and the ask context from public/data/ask/
// (scripts/fetch-data.mjs, checked against the context's SHA-256s at build time). After the
// tables load, external access is switched off and the configuration locked.
import type { AsyncDuckDB, AsyncDuckDBConnection } from "@duckdb/duckdb-wasm";
import type { AskContext } from "./rules/context";
import type { Filter } from "./rules/guard";
import { pyRepr } from "./rules/py";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const askUrl = (file: string) => `${BASE}/data/ask/${file}`;

export interface Db {
  /** Rows as plain objects; `params` bind the `?` placeholders in order. */
  query(sql: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
}

export type Result = { columns: string[]; types: string[]; floats: boolean[]; rows: unknown[][] };
export type Opened = { db: Db; ctx: AskContext };

let opening: Promise<Opened> | null = null;
/** One database per page load; a failed open can be retried. */
export function openDb(): Promise<Opened> {
  if (!opening) {
    opening = open();
    opening.catch(() => (opening = null));
  }
  return opening;
}

/** Whether this build carries the ask data (fetch-data writes context.json only when complete). */
export async function askAvailable(): Promise<boolean> {
  try {
    return (await fetch(askUrl("context.json"), { method: "HEAD" })).ok;
  } catch {
    return false;
  }
}

const plain = (v: unknown): unknown => {
  if (typeof v === "bigint") return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  if (v && typeof v === "object" && "toJSON" in v) return (v as { toJSON(): unknown }).toJSON();
  return v;
};

async function open(): Promise<Opened> {
  const r = await fetch(askUrl("context.json"));
  if (!r.ok) throw new Error(`context.json: HTTP ${r.status}`);
  const ctx = (await r.json()) as AskContext;
  const duckdb = await import("@duckdb/duckdb-wasm");
  const origin = window.location.origin;
  const worker = new Worker(`${BASE}/duckdb/duckdb-browser-eh.worker.js`);
  const adb: AsyncDuckDB = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await adb.instantiate(`${origin}${BASE}/duckdb/duckdb-eh.wasm`);
  const conn: AsyncDuckDBConnection = await adb.connect();
  const toRows = (t: { toArray(): { toJSON(): Record<string, unknown> }[] }) =>
    t.toArray().map((row) => Object.fromEntries(Object.entries(row.toJSON()).map(([k, v]) => [k, plain(v)])));
  const ms = ctx.query_seconds * 1000;
  const db: Db = {
    async query(sql, params) {
      const work = (async () => {
        if (!params?.length) return conn.query(sql);
        const st = await conn.prepare(sql);
        try {
          return await st.query(...params);
        } finally {
          await st.close();
        }
      })();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          void conn.cancelSent();
          reject(new Error(`the query took longer than ${ctx.query_seconds} seconds and was stopped`));
        }, ms);
      });
      try {
        return toRows(await Promise.race([work, timeout]));
      } finally {
        clearTimeout(timer);
      }
    },
  };
  const setup = async (sql: string) => toRows(await conn.query(sql));
  await setup("set autoinstall_known_extensions = false");
  await setup("set autoload_known_extensions = false");
  await setup(`set custom_extension_repository = '${origin}${BASE}/duckdb/ext'`);
  for (const ext of ["json", "parquet"]) {
    await setup(`install ${ext}`);
    await setup(`load ${ext}`);
  }
  for (const [name, t] of Object.entries(ctx.tables)) {
    const f = await fetch(askUrl(t.file));
    if (!f.ok) throw new Error(`${t.file}: HTTP ${f.status}`);
    await adb.registerFileBuffer(t.file, new Uint8Array(await f.arrayBuffer()));
    await setup(`create table "${name}" as select * from read_parquet('${t.file}')`);
  }
  await setup("set enable_external_access = false");
  await setup("set lock_configuration = true");
  return { db, ctx };
}

/** DuckDB's parse tree of one statement (json_serialize_sql), for the guard. */
export async function serialize(db: Db, sql: string): Promise<string> {
  const [row] = await db.query("select json_serialize_sql(?::varchar) as j", [sql]);
  return String(row?.j ?? "");
}

const FLOAT = /^(DOUBLE|FLOAT|REAL|DECIMAL|NUMERIC)/i;
/** How each column type reads back, so values match keystone.ask.engine._plain. */
function expr(col: string, type: string): string {
  const c = `q."${col.replace(/"/g, '""')}"`;
  const t = type.toUpperCase();
  if (t === "DATE") return `strftime(${c}, '%Y-%m-%d')`;
  // No ICU in DuckDB-WASM: TIMESTAMPTZ is already UTC, and a cast to TIMESTAMP keeps that value.
  if (t.startsWith("TIMESTAMP WITH TIME ZONE")) return `strftime(cast(${c} as timestamp), '%Y-%m-%dT%H:%M:%S') || '+00:00'`;
  if (t.startsWith("TIMESTAMP")) return `strftime(${c}, '%Y-%m-%dT%H:%M:%S')`;
  if (/^(DECIMAL|NUMERIC)/.test(t)) return `cast(${c} as double)`;
  if (t.endsWith("[]") || t.startsWith("STRUCT") || t.startsWith("MAP")) return `cast(to_json(${c}) as varchar)`;
  return c;
}

/** Run a guarded query: at most `cap` rows, values as Python reads them. */
export async function execute(db: Db, sql: string, cap: number): Promise<Result> {
  const body = sql.trim().replace(/;\s*$/, "");
  const desc = await db.query(`describe ${body}`);
  const columns = desc.map((d) => String(d.column_name));
  const types = desc.map((d) => String(d.column_type));
  const names = columns.map((_, i) => `c${i}`);
  const outer = columns.map((c, i) => `${expr(c, types[i]!)} as c${i}`).join(", ");
  const got = await db.query(`select ${outer} from (${body}) as q limit ${cap}`);
  const rows = got.map((r) =>
    names.map((n, i) => {
      const v = r[n] ?? null;
      const t = types[i]!.toUpperCase();
      return (t.endsWith("[]") || t.startsWith("STRUCT") || t.startsWith("MAP")) && typeof v === "string" ? JSON.parse(v) : v;
    }),
  );
  return { columns, types, floats: types.map((t) => FLOAT.test(t)), rows };
}

const quoteIdent = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** engine.absent_values: for each filter value the column does not hold, "None" and what exists. */
export async function absentValues(db: Db, filters: Filter[], ctx: AskContext): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const f of filters) {
    if (ctx.guard.list_types.includes(`${f.table}.${f.column}`)) continue;
    for (const value of f.values) {
      const k = `${f.table}\u0000${f.column}\u0000${value}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const t = quoteIdent(f.table);
      const c = quoteIdent(f.column);
      const hit = await db.query(`select 1 as x from ${t} where cast(${c} as varchar) = ? limit 1`, [value]);
      if (hit.length) continue;
      const known = ctx.guard.values[f.table]?.[f.column];
      const exists =
        known ??
        (
          await db.query(
            `select distinct cast(${c} as varchar) as v from ${t} where v is not null order by jaro_winkler_similarity(lower(v), lower(?)) desc, v limit 5`,
            [value],
          )
        ).map((r) => String(r.v));
      const label = known ? "Values that exist" : "Closest values that exist";
      out.push(`None: no ${f.table}.${f.column} equals ${pyRepr(value)}. ${label}: ${exists.join(", ") || "none"}.`);
    }
  }
  return out;
}
