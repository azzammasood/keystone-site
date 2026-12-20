// Port of keystone.ask.router.route: runs before any model, never calls one. Patterns, messages
// and template SQL come from the ask context.
import type { AskContext } from "./context";
import { pyFormat, pyRepr } from "./py";

export type Route = { status: "block" | "refuse" | "template" | "pass"; reason: string; rule: string; sql: string };

const route_ = (status: Route["status"], reason = "", rule = "", sql = ""): Route => ({ status, reason, rule, sql });

function hit(patterns: string[], text: string, flags: string): string | null {
  for (const p of patterns) {
    const m = new RegExp(p, flags).exec(text);
    if (m) return m[0];
  }
  return null;
}

/** str.strip() then rstrip("?") then strip(): Python's whitespace set is close enough here. */
const tidy = (s: string) => s.trim().replace(/\?+$/, "").trim();

export function packageKey(text: string, r: AskContext["router"]): string | null {
  const m = new RegExp(`^(?:${r.package})$`, "i").exec(tidy(text));
  if (!m?.groups) return null;
  const eco = (m.groups.eco1 ?? m.groups.eco2 ?? "").toLowerCase();
  const name = m.groups.name1 ?? m.groups.name2 ?? "";
  const canon = r.ecosystems[eco];
  return canon ? `${canon}/${name}` : null;
}

/** sqlglot's DuckDB string literal. */
const quote = (v: string) => `'${v.replace(/'/g, "''")}'`;

export function route(question: string, ctx: Pick<AskContext, "router" | "layer">): Route {
  const r = ctx.router;
  const injected = hit(r.injection, question, "im") ?? hit(r.injection_cased, question, "m");
  if (injected) return route_("block", pyFormat(r.messages.injection, { hit: pyRepr(injected) }), "injection");
  if (hit(r.people, question, "im")) return route_("refuse", r.messages.people, "people");
  if (hit(r.prediction, question, "im")) return route_("refuse", r.messages.prediction, "prediction");
  const tables = Object.keys(ctx.layer.tables).sort();
  for (const a of r.absent) {
    if (new RegExp(a.pattern, "i").test(question))
      return route_("refuse", pyFormat(r.messages.absent, { what: a.what, tables: tables.join(", ") }), "absent");
  }
  const repo = new RegExp(r.repo_of, "i").exec(question);
  let key = repo?.groups?.pkg ? packageKey(repo.groups.pkg, r) : null;
  if (key && tables.includes("bridge_package_repo"))
    return route_("template", "", "repo_of_package", pyFormat(r.templates.repo_of_package, { key: quote(key) }));
  const adv = new RegExp(r.advisories_of, "i").exec(question);
  key = adv?.groups?.pkg ? packageKey(adv.groups.pkg, r) : null;
  if (key && tables.includes("fct_vuln"))
    return route_("template", "", "advisories_of_package", pyFormat(r.templates.advisories_of_package, { key: quote(key) }));
  return route_("pass");
}
