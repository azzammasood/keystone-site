"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// The reader-paced intro: GH Archive hours (one tile per real hour loaded, or per N hours once
// there are many) -> the packages and vulnerabilities layers -> the tiles stand up as an arch whose
// keystone glows -> the landing. Shown on a browser's first visit only; skipped for reduced motion.
const MAX_TILES = 240;
const COLS = 19;
// Room the 3D scene needs at full size (px); a smaller stage scales it down (--fit).
const SCENE = { w: 600, h: 400 };
// How long a step's motion runs (globals.css, #intro). Scrolling and held keys wait for it.
const STEP_MS = 2000;
const WHEEL_GAP_MS = 250;
const EXIT_MS = 1100;
const FADE_MS = 1000;
export const INTRO_SEEN = "keystone-intro-seen";

// `life`: the history backfill's lifetime totals (pipeline_metrics.json#/lifetime); the counter
// shows them when present, the daily ingest's hours otherwise. Tiles stand for hours either way.
export type IntroLife = { events: number; days: number };

export function Intro({ hours, life }: { hours: number; life?: IntroLife | null }) {
  if (life) hours = Math.max(hours, life.days * 24);
  const per = Math.max(1, Math.ceil(hours / MAX_TILES));
  const count = Math.ceil(hours / per);
  const [at, setAt] = useState(1);
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const busyUntil = useRef(0);
  const lastWheel = useRef(-Infinity);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const tiles = [...el.querySelectorAll<HTMLElement>(".spin i")];
    const rows = Math.ceil(count / COLS);
    const grid = (k: number) =>
      `translate3d(${((k % COLS) - (COLS - 1) / 2) * 22}px,${(Math.floor(k / COLS) - (rows - 1) / 2) * 26}px,0)`;
    // Fewer layers when there are few tiles, so the arch still reads as an arch.
    const layers = Math.min(6, Math.max(1, Math.round(count / 40)));
    const arcN = Math.ceil(count / layers);
    const arch = (k: number) => {
      const j = k % arcN, layer = Math.floor(k / arcN), a = (Math.PI * (j + 0.5)) / arcN;
      const r = 130 + Math.floor(layer / 3) * 24;
      return {
        tf: `translate3d(${(r * Math.cos(a)).toFixed(1)}px,${((layer % 3) - 1) * 20}px,${(r * Math.sin(a) + 10).toFixed(1)}px) rotateX(90deg) rotateY(${(90 - (a * 180) / Math.PI).toFixed(1)}deg)`,
        key: Math.abs(j - (arcN - 1) / 2) < 1,
      };
    };
    const stage = (n: number) =>
      tiles.forEach((t, k) => {
        if (n === 0) t.style.transform = grid(k) + " translateZ(-220px)";
        if (n === 1) { t.style.transform = grid(k); t.style.opacity = "1"; t.classList.remove("key"); }
        if (n === 2) t.style.opacity = ".55";
        if (n === 3) { const p = arch(k); t.style.transform = p.tf; t.style.opacity = "1"; t.classList.toggle("key", p.key); }
        if (n === 4) { t.style.transform += " translateZ(-520px)"; t.style.opacity = "0"; }
      });
    (el as HTMLDivElement & { stage?: (n: number) => void }).stage = stage;
    stage(0);
    const id = setTimeout(() => stage(1), 80);
    next.current?.focus({ preventScroll: true });
    return () => clearTimeout(id);
  }, [count]);

  useEffect(() => {
    const files = root.current?.querySelector<HTMLElement>(".files");
    if (!files) return;
    const fit = () =>
      files.style.setProperty("--fit", Math.min(1, files.clientWidth / SCENE.w, files.clientHeight / SCENE.h).toFixed(3));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(files);
    return () => ro.disconnect();
  }, []);

  const stage = (n: number) => (root.current as (HTMLDivElement & { stage?: (n: number) => void }) | null)?.stage?.(n);

  function land() {
    if (done) return;
    setDone(true);
    try {
      localStorage.setItem(INTRO_SEEN, "1");
    } catch {}
    document.documentElement.classList.remove("intro");
    document.body.classList.add("landed");
    window.dispatchEvent(new Event("keystone-landed"));
    setTimeout(() => setGone(true), FADE_MS);
  }

  // Each step takes about 2 s. A click during a step starts the next one at once (the CSS
  // transitions retarget), and a click after "enter" lands straight away. A held key
  // fires many events, so those (`repeats`) wait until the step has finished.
  function advance(repeats = false) {
    if (done || (repeats && performance.now() < busyUntil.current)) return;
    busyUntil.current = performance.now() + STEP_MS;
    if (at < 3) {
      const n = at + 1;
      setAt(n);
      stage(n);
      return;
    }
    if (at === 4) return land();
    stage(4);
    setAt(4);
    setTimeout(land, EXIT_MS);
  }

  // One scroll gesture, with its momentum, is a run of wheel events: only its first one counts.
  function onWheel(e: React.WheelEvent) {
    const fresh = e.timeStamp - lastWheel.current > WHEEL_GAP_MS;
    lastWheel.current = e.timeStamp;
    if (fresh && e.deltaY > 0) advance(true);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["Enter", " ", "ArrowRight", "ArrowDown", "PageDown"].includes(e.key)) {
        e.preventDefault();
        advance(e.repeat);
      } else if (e.key === "Escape") land();
    };
    if (!done) addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (gone) return null;
  // Portalled to <body>: <main> is its own stacking context, and the intro must sit above the nav.
  return createPortal(
    <div
      id="intro"
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Introduction"
      className={`${at === 2 ? "s2" : ""} ${done ? "done" : ""}`}
      onClick={() => advance()}
      onWheel={onWheel}
    >
      <div className="words">
        <div className={`st ${at === 1 ? "on" : ""}`}>
          <p>
            GitHub&apos;s public activity is archived, <em>one file per hour</em>.
          </p>
          <small>
            {life ? (
              <>
                <data value={life.events} data-src="pipeline_metrics.json#/lifetime/events">
                  {life.events.toLocaleString("en-US")}
                </data>{" "}
                events across{" "}
                <data value={life.days} data-src="pipeline_metrics.json#/lifetime/days">
                  {life.days.toLocaleString("en-US")}
                </data>{" "}
                days of history read so far
              </>
            ) : (
              <>
                <data value={hours} data-src="pipeline_metrics.json#/totals/date_range/source_hours">
                  {hours.toLocaleString("en-US")}
                </data>{" "}
                hours read so far
              </>
            )}
            {per > 1 ? <span data-static="tile scale"> · one tile per {per} hours</span> : null}
          </small>
        </div>
        <div className={`st ${at === 2 ? "on" : ""}`}>
          <p>
            Keystone links it to the <em>packages</em> you install and their known <em>vulnerabilities</em>.
          </p>
          <small>sources: GH Archive · ecosyste.ms · OSV</small>
        </div>
        <div className={`st ${at === 3 ? "on" : ""}`}>
          <p>
            And shows which projects everyone relies on show <em>signs of strain</em>.
          </p>
        </div>
      </div>
      <div className="files" aria-hidden="true">
        <div className="world">
          <div className="spin">
            <div className="pl">packages</div>
            <div className="pl v">vulnerabilities</div>
            {Array.from({ length: count }, (_, k) => (
              <i key={k} style={{ ["--r" as string]: (k * 37) % count }} />
            ))}
          </div>
        </div>
      </div>
      <div className="pager">
        <button
          ref={next}
          className="next"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            advance();
          }}
        >
          {at >= 3 ? "enter" : "continue"}
        </button>
        <div className="dots" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <i key={n} className={at === n ? "on" : ""} />
          ))}
        </div>
      </div>
      <button
        className="skip"
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          land();
        }}
      >
        skip intro
      </button>
    </div>,
    document.body,
  );
}
