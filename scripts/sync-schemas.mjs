// Keep schemas/ equal to keystone-pipeline's contracts/*.schema.json on main: every schema already
// here, plus any schema the release's index.json names (a new export brings its schema with it).
//   --check   exit 1 if any differ (CI surfaces a contract change instead of silently drifting)
// The daily deploy runs it without --check, so a contract change upstream never makes the live
// site reject its exports (2026-12: a new optional envelope field did, for six exports).
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const REPO = "azzammasood/keystone-pipeline";
const RAW = `https://raw.githubusercontent.com/${REPO}/main/contracts/`;
const INDEX = `https://github.com/${REPO}/releases/download/site-data/index.json`;
const UA = "keystone-site (+https://github.com/azzammasood/keystone-site)";
const check = process.argv.includes("--check");

const names = new Set(readdirSync("schemas").filter((n) => n.endsWith(".schema.json")));
const idx = await fetch(INDEX, { headers: { "User-Agent": UA }, redirect: "follow" });
if (idx.ok) {
  for (const row of (await idx.json()).rows ?? []) if (row.schema) names.add(row.schema);
} else if (idx.status !== 404) throw new Error(`index.json: HTTP ${idx.status}`);

let differ = 0;
for (const f of [...names].sort()) {
  const res = await fetch(RAW + f, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
  const upstream = await res.text();
  const local = existsSync(`schemas/${f}`) ? readFileSync(`schemas/${f}`, "utf8") : null;
  if (upstream === local) continue;
  differ++;
  console.log(`${f}: ${local === null ? "new in" : "differs from"} keystone-pipeline main`);
  if (!check) writeFileSync(`schemas/${f}`, upstream);
}
// The ask parity cases (ADR-107): the site's ports must agree with the pipeline's Python.
{
  const raw = `https://raw.githubusercontent.com/${REPO}/main/tests/fixtures/ask_parity.json`;
  const res = await fetch(raw, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`ask_parity.json: HTTP ${res.status}`);
  const upstream = await res.text();
  const local = existsSync("fixtures/ask_parity.json") ? readFileSync("fixtures/ask_parity.json", "utf8") : null;
  if (upstream !== local) {
    differ++;
    console.log("fixtures/ask_parity.json: differs from keystone-pipeline main");
    if (!check) writeFileSync("fixtures/ask_parity.json", upstream);
  }
}
console.log(differ ? `${differ} schema(s) ${check ? "differ" : "updated"}` : "schemas match keystone-pipeline main");
process.exitCode = check && differ ? 1 : 0;
