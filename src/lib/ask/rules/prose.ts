// Checks on model-written text: ports of keystone.llm.prose (wording, numbers) and
// keystone.ask.engine (fill_blanks, _model_reason). Patterns come from the ask context.
import type { AskContext } from "./context";
import { pyRepr, pyShow } from "./py";

type Prose = AskContext["prose"];

export function wording(text: string, p: Prose): string | null {
  for (const pat of p.banned) {
    const m = new RegExp(pat, "i").exec(text);
    if (m) return `banned wording: ${pyRepr(m[0])}`;
  }
  const m2 = new RegExp(p.number_words, "i").exec(text);
  if (m2) return `number in words: ${pyRepr(m2[0])}`;
  return null;
}

/** prose.numbers(text, {}): with no facts, any digit is invented. */
export function numbers(text: string, p: Prose): string | null {
  const glued = /[A-Za-z]\d|\d[A-Za-z]/.exec(text);
  if (glued) return `digit glued to letters: ${pyRepr(glued[0])}`;
  const m = new RegExp(p.num).exec(text);
  if (m) return `number not in the facts: ${m[0]}`;
  return null;
}

/** The checks fill_blanks makes on the text around the blanks (no result needed): the
 *  Worker runs them before returning a narration. Empty when the text passes. */
export function bareProblems(text: string, p: Prose): string {
  const bare = text.replace(new RegExp(p.blank, "g"), " ");
  if (bare.includes("{") || bare.includes("}")) return "a malformed blank";
  let why = wording(bare, p) ?? numbers(bare, p);
  const judged = new RegExp(p.judgement, "i").exec(bare);
  if (judged) why = why ?? `a judgement or a person: ${pyRepr(judged[0])}`;
  const capital = /(?<![.!?]\s)(?<!^)\b[A-Z][a-z]+/.exec(bare.trim());
  if (capital && !why) why = `a capitalised word outside the blanks: ${pyRepr(capital[0])}`;
  if (why) return why;
  if (/\d/.test(bare)) return "a digit outside the blanks";
  return "";
}

/** engine.fill_blanks: code fills the narrator's blanks from the result rows.
 *  `floats[i]` marks a float column (Python formats those with 4 significant digits). */
export function fillBlanks(
  text: string,
  columns: string[],
  rows: unknown[][],
  ctx: Pick<AskContext, "prose" | "narrate_rows">,
  floats: boolean[] = [],
): { filled: string | null; why: string } {
  const why = bareProblems(text, ctx.prose);
  if (why) return { filled: null, why };
  const problems: string[] = [];
  const filled = text.replace(new RegExp(ctx.prose.blank, "g"), (m, row?: string, col?: string, count?: string) => {
    if (count) return String(rows.length);
    const i = Number(row);
    const j = columns.indexOf(col!);
    if (j < 0 || !(i >= 1 && i <= Math.min(rows.length, ctx.narrate_rows))) {
      problems.push(m);
      return "";
    }
    return pyShow(rows[i - 1]![j], floats[j] ?? false);
  });
  if (problems.length) return { filled: null, why: `blank for a value that does not exist: ${problems[0]}` };
  return { filled: filled.trim(), why: "" };
}

/** engine._model_reason: a planner's refusal reason is shown only if it passes the checks. */
export function modelReason(reason: string, p: Prose): string {
  const r = reason.split(/\s+/).filter(Boolean).join(" ").slice(0, 300);
  if (!r || wording(r, p) || numbers(r, p)) return "The question is outside what the query pack can answer.";
  return r;
}

/** engine.template_text: the answer when no narration is used. */
export function templateText(columns: string[], rows: unknown[][], floats: boolean[] = []): string {
  if (!rows.length) return "No rows match.";
  if (rows.length === 1 && columns.length === 1) return `${columns[0]}: ${pyShow(rows[0]![0], floats[0] ?? false)}.`;
  const first = columns.map((c, j) => `${c} ${pyShow(rows[0]![j], floats[j] ?? false)}`).join(", ");
  return `${rows.length} row${rows.length !== 1 ? "s" : ""}; the first: ${first}.`;
}
