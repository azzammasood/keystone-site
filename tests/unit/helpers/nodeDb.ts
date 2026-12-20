// DuckDB-WASM's Node build (the engine the page loads) behind the Db interface, with the json and
// parquet extensions loaded from public/duckdb/ext (scripts/sync-duckdb.mjs, pinned SHA-256s).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Db } from "../../../src/lib/ask/engine";

const require = createRequire(import.meta.url);

export async function nodeDb(): Promise<Db & { register(name: string, bytes: Uint8Array): void }> {
  const duckdb = require("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs");
  const dist = path.dirname(require.resolve("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs"));
  const db = await duckdb.createDuckDB(
    { mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm"), mainWorker: "" }, eh: { mainModule: path.join(dist, "duckdb-eh.wasm"), mainWorker: "" } },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate();
  const con = db.connect();
  const plain = (t: { toArray(): { toJSON(): Record<string, unknown> }[] }) =>
    t.toArray().map((r) => Object.fromEntries(Object.entries(r.toJSON()).map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v])));
  return {
    async query(sql: string, params?: unknown[]) {
      if (!params?.length) return plain(con.query(sql));
      const st = con.prepare(sql);
      try {
        return plain(st.query(...params));
      } finally {
        st.close();
      }
    },
    register(name: string, bytes: Uint8Array) {
      db.registerFileBuffer(name, bytes);
    },
  };
}

export const readBytes = (p: string) => new Uint8Array(readFileSync(p));
