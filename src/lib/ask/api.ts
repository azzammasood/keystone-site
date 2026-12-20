// Client for the ask Worker (worker/). NEXT_PUBLIC_ASK_URL is set at build time; without it the
// page says free-text questions are off.
import type { Api, NarrateReply, PlanReply } from "./session";

export const ASK_URL = (process.env.NEXT_PUBLIC_ASK_URL ?? "").replace(/\/+$/, "");

async function call<T>(path: string, body?: unknown): Promise<T> {
  try {
    const r = await fetch(`${ASK_URL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return (await r.json()) as T;
  } catch {
    return { status: "error" } as T;
  }
}

export const workerApi: Api = {
  ask: (question, turnstile) => call<PlanReply>("/v1/ask", turnstile ? { question, turnstile } : { question }),
  replan: (ticket, feedback) => call<PlanReply>("/v1/replan", { ticket, feedback }),
  narrate: (ticket, columns, rows, rowCount) => call<NarrateReply>("/v1/narrate", { ticket, columns, rows, row_count: rowCount }),
};

/** One vote per answer (counts only on the Worker). */
export const vote = (ticket: string, v: "up" | "down") => call<{ status: string }>("/v1/feedback", { ticket, vote: v });
