// Port of keystone.ask.sqlguard.check over DuckDB's own parse tree (json_serialize_sql), in the
// same rule order, so a query breaking several rules gets the same kind of rejection. The rules'
// data (row cap, allowed functions, monthly tables, clock names) comes from the ask context.
// Verdicts are pinned to Python by fixtures/ask_parity.json.
import type { AskContext } from "./context";

export type Filter = { table: string; column: string; values: string[] };
export type Verdict =
  | { ok: true; capped: boolean; filters: Filter[]; tables: string[] }
  | { ok: false; kind: string; reason: string };

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);
const kids = (n: Node): unknown[] => Object.values(n);

class Rejected extends Error {
  constructor(
    public kind: string,
    public reason: string,
  ) {
    super(reason);
  }
}

/** Every node under `v`, depth first, each with whether it sits inside a nested query. */
function walk(v: unknown, visit: (n: Node) => void) {
  if (Array.isArray(v)) v.forEach((x) => walk(x, visit));
  else if (isNode(v)) {
    visit(v);
    for (const x of kids(v)) walk(x, visit);
  }
}

const QUERY_NODES = new Set(["SELECT_NODE", "SET_OPERATION_NODE", "RECURSIVE_CTE_NODE"]);
/** Nodes that belong to `select` itself: nested queries (subqueries, CTE bodies) are skipped. */
function own(select: Node, visit: (n: Node) => void) {
  const go = (v: unknown, top: boolean) => {
    if (Array.isArray(v)) return v.forEach((x) => go(x, false));
    if (!isNode(v)) return;
    if (!top && (QUERY_NODES.has(String(v.type)) || v.class === "SUBQUERY")) return;
    if (!top && v.type === "SUBQUERY") return;
    visit(v);
    for (const [k, x] of Object.entries(v)) if (k !== "cte_map") go(x, false);
  };
  go(select, true);
}

const colName = (n: Node) => {
  const names = n.column_names as string[];
  return names[names.length - 1]!;
};
const colTable = (n: Node) => {
  const names = n.column_names as string[];
  return names.length >= 2 ? names[names.length - 2]! : null;
};
const isConst = (n: unknown) => isNode(n) && n.class === "CONSTANT";
const constText = (n: Node) => {
  const v = n.value as { type?: { id?: string }; value?: unknown; is_null?: boolean };
  return { str: v.type?.id === "VARCHAR", value: v.value, isInt: ["INTEGER", "BIGINT", "HUGEINT", "SMALLINT", "TINYINT", "UBIGINT"].includes(v.type?.id ?? "") };
};
const isCol = (n: unknown): n is Node => isNode(n) && n.class === "COLUMN_REF";

function conjuncts(where: unknown): Node[] {
  if (!isNode(where)) return [];
  if (where.type === "CONJUNCTION_AND") return (where.children as unknown[]).flatMap(conjuncts);
  return [where];
}

function pinned(term: Node, column: string): boolean {
  if (term.type === "COMPARE_EQUAL") {
    const sides = [term.left, term.right];
    return sides.some((s) => isCol(s) && colName(s) === column) && sides.some(isConst);
  }
  if (term.type === "COMPARE_IN") {
    const [first, ...rest] = term.children as unknown[];
    return isCol(first) && colName(first) === column && rest.length === 1 && isConst(rest[0]);
  }
  return false;
}

const filtered = (select: Node, column: string) => conjuncts(select.where_clause).some((t) => pinned(t, column));
const grouped = (select: Node, column: string) =>
  ((select.group_expressions as unknown[]) ?? []).some((e) => isCol(e) && colName(e) === column);

function directTables(select: Node): string[] {
  const out: string[] = [];
  const go = (t: unknown) => {
    if (!isNode(t)) return;
    if (t.type === "BASE_TABLE") out.push(String(t.table_name));
    else if (t.type === "JOIN") {
      go(t.left);
      go(t.right);
    }
  };
  go(select.from_table);
  return out;
}

const AGGREGATES = new Set([
  "sum", "count", "count_star", "avg", "mean", "min", "max", "median", "any_value", "arbitrary",
  "arg_max", "arg_min", "argmax", "argmin", "max_by", "min_by", "count_if", "countif",
]);
const isAgg = (n: Node) => n.class === "FUNCTION" && AGGREGATES.has(String(n.function_name).toLowerCase());

function selects(root: unknown): Node[] {
  const out: Node[] = [];
  walk(root, (n) => {
    if (n.type === "SELECT_NODE") out.push(n);
  });
  return out;
}

function mixing(root: unknown, tables: Set<string>, column: string, among: Set<string>): boolean {
  if (![...tables].some((t) => among.has(t))) return false;
  let anyAgg = false;
  walk(root, (n) => {
    if (isAgg(n) || (n.class === "WINDOW" && n.type === "WINDOW_AGGREGATE")) anyAgg = true;
  });
  if (!anyAgg) return false;
  const readers = selects(root).filter((s) => directTables(s).some((t) => among.has(t)));
  if (readers.length && readers.every((s) => filtered(s, column))) return false;
  let window = false;
  walk(root, (n) => {
    if (n.class !== "WINDOW") return;
    const part = (n.partitions as unknown[]) ?? [];
    if (!part.some((e) => isCol(e) && colName(e) === column)) window = true;
  });
  if (window) return true;
  for (const s of selects(root)) {
    let ownAgg = false;
    own(s, (n) => {
      if (isAgg(n)) ownAgg = true;
    });
    if (ownAgg && !grouped(s, column)) return true;
  }
  return false;
}

function ordersByMonth(root: unknown): boolean {
  let found = false;
  walk(root, (n) => {
    const orders = n.type === "ORDER_MODIFIER" || n.class === "WINDOW" ? ((n.orders as unknown[]) ?? []) : [];
    for (const o of orders) {
      if (!isNode(o)) continue;
      walk(o.expression, (e) => {
        if (isCol(e) && colName(e) === "month") found = true;
      });
    }
  });
  return found;
}

function filtersOf(root: unknown, aliases: Map<string, string>, tables: Set<string>, ctx: AskContext): Filter[] {
  const owner = (c: Node) => {
    const t = colTable(c);
    if (t) return aliases.get(t) ?? null;
    const having = [...tables].filter((x) => ctx.tables[x]?.columns.includes(colName(c))).sort();
    return having[0] ?? null;
  };
  const out: Filter[] = [];
  for (const s of selects(root)) {
    for (const term of conjuncts(s.where_clause)) {
      if (term.type === "COMPARE_EQUAL") {
        let col = term.left as Node;
        let lit = term.right as Node;
        if (isCol(lit)) [col, lit] = [lit, col];
        if (isCol(col) && isConst(lit) && constText(lit).str) {
          const t = owner(col);
          if (t) out.push({ table: t, column: colName(col), values: [String(constText(lit).value)] });
        }
      } else if (term.type === "COMPARE_IN") {
        const [col, ...lits] = term.children as Node[];
        if (isCol(col) && lits.length && lits.every((v) => isConst(v) && constText(v).str)) {
          const t = owner(col);
          if (t) out.push({ table: t, column: colName(col), values: lits.map((v) => String(constText(v).value)) });
        }
      }
    }
  }
  return out;
}

function check(serialized: string, ctx: AskContext): Verdict {
  const g = ctx.guard;
  let tree: Node;
  try {
    tree = JSON.parse(serialized) as Node;
  } catch {
    throw new Rejected("syntax", "the SQL does not parse");
  }
  if (tree.error) {
    const msg = String(tree.error_message ?? "");
    if (/only select/i.test(msg)) throw new Rejected("read_only", "only a read-only SELECT is allowed");
    throw new Rejected("syntax", `the SQL does not parse: ${msg.split("\n")[0]}`);
  }
  const statements = (tree.statements as Node[]) ?? [];
  if (statements.length !== 1)
    throw new Rejected("read_only", `exactly one statement is allowed, got ${statements.length}`);
  const root = statements[0]!.node as Node;

  const ctes = new Set<string>();
  let recursive = false;
  walk(root, (n) => {
    if (n.type === "RECURSIVE_CTE_NODE") recursive = true;
    const map = isNode(n.cte_map) && Array.isArray(n.cte_map.map) ? (n.cte_map.map as Node[]) : [];
    for (const e of map) ctes.add(String(e.key));
  });
  if (recursive) throw new Rejected("read_only", "recursive queries are not allowed");

  const aliases = new Map<string, string>();
  const tables = new Set<string>();
  const known = Object.keys(ctx.layer.tables).sort();
  walk(root, (n) => {
    if (n.type === "TABLE_FUNCTION") throw new Rejected("function", "table or file functions are not allowed; use pack tables");
    if (n.type !== "BASE_TABLE") return;
    const name = String(n.table_name);
    if (n.schema_name || n.catalog_name)
      throw new Rejected("allowlist", `use the bare table name, not ${[n.catalog_name, n.schema_name, name].filter(Boolean).join(".")}`);
    if (ctes.has(name)) return;
    if (!known.includes(name)) throw new Rejected("allowlist", `table '${name}' is not in the pack (tables: ${known.join(", ")})`);
    tables.add(name);
    aliases.set(String(n.alias || name), name);
  });

  const clock = new Set(g.clock_names);
  const functions = new Set(g.functions);
  const operators = new Set(g.operators);
  const asOf = `no clock functions: 'now' means the pack's as-of date, ${ctx.as_of}; write DATE '${ctx.as_of}' instead`;
  // INTERVAL 1 MONTH parses as to_months(trunc(1)): trunc is allowed only there, as sqlglot
  // allows INTERVAL itself.
  const intervalArgs = new Set<Node>();
  walk(root, (n) => {
    if (n.class === "FUNCTION" && /^to_(years|months|weeks|days|hours|minutes|seconds)$/.test(String(n.function_name)))
      walk(n.children, (c) => intervalArgs.add(c));
  });
  walk(root, (n) => {
    if (isCol(n) && (n.column_names as string[]).length === 1 && clock.has(colName(n).toLowerCase())) throw new Rejected("as_of", asOf);
    if (n.class !== "FUNCTION" && n.class !== "WINDOW") return;
    if (intervalArgs.has(n) && String(n.function_name) === "trunc") return;
    const name = String(n.function_name).toLowerCase();
    if (clock.has(name)) throw new Rejected("as_of", asOf);
    if (n.class === "FUNCTION" && n.is_operator === true && operators.has(name)) return;
    if (operators.has(name)) return;
    if (!functions.has(name)) throw new Rejected("function", `function ${name}() is not allowed`);
  });

  walk(root, (n) => {
    if (n.class === "STAR") throw new Rejected("star", "SELECT * is not allowed; name the columns");
  });

  const allowed = new Set<string>();
  for (const t of tables) for (const c of ctx.tables[t]?.columns ?? []) allowed.add(c);
  walk(root, (n) => {
    if (typeof n.alias === "string" && n.alias && n.class) allowed.add(n.alias);
    for (const k of ["column_name_alias", "aliases"]) if (Array.isArray(n[k])) for (const a of n[k] as string[]) allowed.add(a);
  });
  walk(root, (n) => {
    if (!isCol(n)) return;
    const name = colName(n);
    const t = colTable(n);
    const ownerTable = t ? aliases.get(t) : undefined;
    if (ownerTable && !(ctx.tables[ownerTable]?.columns ?? []).includes(name))
      throw new Rejected("allowlist", `column '${name}' is not in table '${ownerTable}'`);
    if (!allowed.has(name)) throw new Rejected("allowlist", `column '${name}' is not in the tables used`);
  });

  if (tables.has(g.v1) && tables.has(g.v2))
    throw new Rejected(
      "era",
      "metric_maint_v1 (eras E1-E2, with a merged flag) and metric_maint_v2 (era E3, without one) are different metric versions and are never one series; ask for each version on its own",
    );
  if (mixing(root, tables, "era", new Set(g.monthly_era_tables)))
    throw new Rejected(
      "era",
      `an aggregate over fct_repo_month must GROUP BY era or filter one era (era = '...'): payloads changed at the ${g.era_break} break, so counts are not comparable across it; the answer can be given per era`,
    );
  if (mixing(root, tables, "completeness_period", new Set(g.monthly_tables)))
    throw new Rejected(
      "period",
      "an aggregate over a monthly table must GROUP BY completeness_period or filter one period: counts are comparable only within one completeness period",
    );

  const mods = (root.modifiers as Node[]) ?? [];
  const limit = mods.find((m) => m.type === "LIMIT_MODIFIER" || m.type === "LIMIT_PERCENT_MODIFIER");
  const monthly = [...tables].some((t) => g.monthly_tables.includes(t));
  if (limit && monthly && ordersByMonth(root)) {
    const month = ctx.as_of ? `${ctx.as_of.slice(0, 7)}-01` : "YYYY-MM-01";
    throw new Rejected(
      "period",
      `a month can hold several rows of a monthly table (one per era and completeness period), so ORDER BY month with LIMIT drops some of them; select the month with month = DATE '${month}' (the as-of month) or a range, without LIMIT`,
    );
  }

  const filters = filtersOf(root, aliases, tables, ctx);
  let capped = false;
  if (!limit || !limit.limit) capped = true;
  else {
    if (limit.type !== "LIMIT_MODIFIER") throw new Rejected("row_cap", "only a plain LIMIT <number> is allowed");
    const n = limit.limit as Node;
    if (!isConst(n) || !constText(n).isInt) throw new Rejected("row_cap", "LIMIT must be a whole number");
    if (Number(constText(n).value) > g.row_cap) capped = true;
  }
  return { ok: true, capped, filters, tables: [...tables].sort() };
}

/** The verdict on one serialized statement (json_serialize_sql of the planner's SQL). */
export function guard(serialized: string, ctx: AskContext): Verdict {
  try {
    return check(serialized, ctx);
  } catch (e) {
    if (e instanceof Rejected) return { ok: false, kind: e.kind, reason: e.reason };
    throw e;
  }
}
