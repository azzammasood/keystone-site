// Cloudflare Turnstile on ask the radar (on when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set at build):
// before a question costs anything, the Worker checks a single-use token from the widget, so a
// script cannot spend the day's free questions. "interaction-only": most visitors never see it.
// Router answers (refusals, template queries) never need it.
export const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Api = {
  render(el: HTMLElement, o: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
};
declare global {
  interface Window {
    turnstile?: Api;
  }
}

let loading: Promise<Api> | null = null;
function load(): Promise<Api> {
  loading ??= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

let widget: { id: string; el: HTMLElement } | null = null;
let pending: ((t: string | null) => void) | null = null;

/** Start loading the widget script early (same moments as the query engine warm-up). */
export const warmTurnstile = () => {
  if (SITE_KEY) void load().catch(() => {});
};

// The widget's callbacks can fire before turnstileToken starts waiting (a token from a quick
// check), and an error can be followed by Turnstile's own retry that then succeeds; so a token is
// kept when it arrives, errors only record their code, and only the time limit gives up.
let latest: string | null = null;
let lastError = "";

/** A fresh single-use token; null when Turnstile is off. Rejects when no token came in time. */
export async function turnstileToken(el: HTMLElement): Promise<string | null> {
  if (!SITE_KEY) return null;
  const api = await load();
  latest = null;
  lastError = "";
  if (!widget || widget.el !== el) {
    const id = api.render(el, {
      sitekey: SITE_KEY,
      appearance: "interaction-only",
      execution: "execute",
      language: "en",
      callback: (t: string) => {
        latest = t;
        pending?.(t);
      },
      "error-callback": (code: unknown) => {
        lastError = String(code ?? "");
      },
      "expired-callback": () => {
        latest = null;
      },
    });
    widget = { id, el };
  } else api.reset(widget.id);
  const token =
    latest ??
    (await new Promise<string | null>((resolve) => {
      pending = resolve;
      try {
        api.execute(widget!.id);
      } catch {
        // already running (rendering can start it): the callback still delivers the token
      }
      window.setTimeout(() => resolve(latest), 60_000);
    }));
  pending = null;
  latest = null;
  if (!token) throw new Error(`the browser check did not finish${lastError ? ` (Turnstile error ${lastError})` : ""}; please ask again`);
  return token;
}
