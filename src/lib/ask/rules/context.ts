// The ask context the pipeline publishes daily (keystone.ask.web.context, ADR-107). Prompts,
// the semantic layer, guard rules and every router and prose pattern come from here; the site
// keeps logic only. Shared by the browser and the Worker (worker/ imports these files).

export type AskContext = {
  bundle_version: 1;
  as_of: string | null;
  preamble: string;
  planner_system: string;
  narrator_system: string;
  planner_max_tokens: number;
  narrator_max_tokens: number;
  layer: { tables: Record<string, unknown> } & Record<string, unknown>;
  tables: Record<string, { file: string; sha256: string; rows: number; columns: string[] }>;
  guard: {
    row_cap: number;
    era_break: string;
    monthly_tables: string[];
    monthly_era_tables: string[];
    v1: string;
    v2: string;
    clock_names: string[];
    functions: string[];
    operators: string[];
    list_types: string[];
    values: Record<string, Record<string, string[]>>;
  };
  router: {
    injection: string[];
    injection_cased: string[];
    people: string[];
    prediction: string[];
    absent: { pattern: string; what: string }[];
    ecosystems: Record<string, string>;
    package: string;
    repo_of: string;
    advisories_of: string;
    messages: Record<"injection" | "people" | "prediction" | "absent", string>;
    templates: Record<"repo_of_package" | "advisories_of_package", string>;
  };
  prose: { banned: string[]; number_words: string; num: string; judgement: string; blank: string };
  narrate_rows: number;
  show_rows: number;
  max_question_chars: number;
  query_seconds: number;
  feedback: { invalid: string; error: string };
};
