"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Dot, ScopeData } from "./scopeData";

// A sonar scope of the radar: every scored repository is a dot. Nearer the centre is a higher risk
// score, a slice is an ecosystem, a bigger dot has more depending on it. The first sweep reveals the
// dots; later ones light them up. Hover names a dot, a click opens its page, and pointing at a name
// in the list beside it (children, [data-dot]) finds its dot. The list and the Radar page hold the
// same data as text.
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const TURN_MS = 9000, FIRST_MS = 3200;
const TRAIL = Math.PI / 2.6;
const TAU = Math.PI * 2;
const TOP = 5;
const HIT = 16; // px
const GOLDEN = 0.61803398875;

type Placed = { a: number; r: number; size: number; dot: Dot };

export function Scope({ children }: { children: ReactNode }) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; name: string; risk: number } | null>(null);

  useEffect(() => {
    const cv = canvas.current, box = root.current, ctx = cv?.getContext("2d");
    if (!cv || !box || !ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Drawn once per size or colour: the dish at rest, every dot lit, and the five numbered marks.
    // A frame only copies these three and moves the light, so its cost does not grow with the dots.
    const layer = () => { const el = document.createElement("canvas"); return { el, g: el.getContext("2d")! }; };
    const still = layer(), bright = layer(), marks = layer(), light = layer();
    const sctx = still.g;
    let placed: Placed[] = [], sectors: { name: string; a0: number; a1: number }[] = [];
    let w = 0, cap = 1.5, res = 1, raf = 0, last = 0, slow = 0, seen = false, stopped = false, start = 0, focus = -1, c = colours();
    const font = getComputedStyle(cv).fontFamily;
    const byRank = new Map<number, Placed>();

    function colours() {
      const s = getComputedStyle(document.documentElement);
      const get = (n: string) => s.getPropertyValue(n).trim();
      return { accent: get("--accent"), warn: get("--warn"), mute: get("--mute"), line: get("--line"), fg: get("--fg"), bg: get("--bg") };
    }
    const R = () => w / 2 - 26;
    const xy = (p: Placed): [number, number] => [w / 2 + Math.cos(p.a) * p.r * R(), w / 2 + Math.sin(p.a) * p.r * R()];
    const disc = (g: CanvasRenderingContext2D, p: Placed, k = 1) => {
      const [x, y] = xy(p);
      g.moveTo(x + p.size * k, y);
      g.arc(x, y, p.size * k, 0, TAU);
    };

    // Everything that does not move, drawn once per size or colour change.
    function paintStill() {
      for (const l of [still, bright, marks, light]) {
        l.el.width = l.el.height = Math.round(w * res);
        l.g.setTransform(res, 0, 0, res, 0, 0);
      }
      bright.g.fillStyle = c.accent;
      bright.g.beginPath();
      for (const p of placed) disc(bright.g, p, 1.45);
      bright.g.fill();
      const k = marks.g;
      k.font = `700 ${w < 450 ? 9 : 11}px ${font}`;
      k.textAlign = "center";
      k.textBaseline = "middle";
      placed.slice(0, TOP).forEach((p, i) => {
        const [x, y] = xy(p);
        k.fillStyle = c.warn;
        k.beginPath();
        k.arc(x, y, w < 450 ? 7 : 9, 0, TAU);
        k.fill();
        k.fillStyle = c.bg;
        k.fillText(String(i + 1), x, y + 0.5);
      });
      const m = w / 2, r = R();
      sctx.font = `11px ${font}`;
      sctx.lineWidth = 1;
      sctx.strokeStyle = c.line;
      for (const k of [0.25, 0.5, 0.75, 1]) { sctx.beginPath(); sctx.arc(m, m, r * k, 0, TAU); sctx.stroke(); }
      sctx.beginPath();
      for (const s of sectors) { sctx.moveTo(m, m); sctx.lineTo(m + Math.cos(s.a0) * r, m + Math.sin(s.a0) * r); }
      sctx.stroke();
      sctx.fillStyle = c.accent;
      sctx.globalAlpha = 0.42;
      sctx.beginPath();
      for (const p of placed) disc(sctx, p);
      sctx.fill();
      sctx.globalAlpha = 1;
      // Sector names follow the rim, upright in the lower half too.
      sctx.fillStyle = c.mute;
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      for (const s of sectors) {
        const width = [...s.name].length * 6.7;
        if ((s.a1 - s.a0) * r < width + 6) continue;
        const mid = (s.a0 + s.a1) / 2, low = Math.sin(mid) > 0, rr = r + 13;
        [...s.name].forEach((ch, i, all) => {
          const off = ((i - (all.length - 1) / 2) * 6.7) / rr, a = mid + (low ? -off : off);
          sctx.save();
          sctx.translate(m + Math.cos(a) * rr, m + Math.sin(a) * rr);
          sctx.rotate(a + (low ? -Math.PI / 2 : Math.PI / 2));
          sctx.fillText(ch, 0, 0);
          sctx.restore();
        });
      }
    }

    function draw(t: number) {
      if (!ctx || !w) return;
      const m = w / 2, r = R(), since = t - start, first = !reduced && since < FIRST_MS;
      const turn = reduced ? 0 : first ? since / FIRST_MS : ((since - FIRST_MS) / TURN_MS) % 1;
      const sweep = -Math.PI / 2 + turn * TAU;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv!.width, cv!.height);
      if (first) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(m * res, m * res);
        ctx.arc(m * res, m * res, m * 1.5 * res, -Math.PI / 2, sweep);
        ctx.closePath();
        ctx.clip();
      }
      ctx.drawImage(still.el, 0, 0);
      ctx.drawImage(marks.el, 0, 0);
      if (first) ctx.restore();
      ctx.setTransform(res, 0, 0, res, 0, 0);
      if (!reduced) {
        const trail = first ? Math.min(TRAIL, turn * TAU) : TRAIL;
        const g = ctx.createConicGradient(sweep - TRAIL, m, m);
        g.addColorStop(0, "transparent");
        g.addColorStop(TRAIL / TAU, c.accent);
        g.addColorStop(Math.min(1, TRAIL / TAU + 0.0001), "transparent");
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(m, m);
        ctx.arc(m, m, r, sweep - trail, sweep);
        ctx.fill();
        // The lit dots, seen only through the sweep's fading wedge.
        const l = light.g;
        l.globalCompositeOperation = "copy";
        l.fillStyle = g;
        l.beginPath();
        l.moveTo(m, m);
        l.arc(m, m, r + 2, sweep - trail, sweep);
        l.fill();
        l.globalCompositeOperation = "source-in";
        l.drawImage(bright.el, 0, 0, w, w);
        ctx.globalAlpha = 1;
        ctx.drawImage(light.el, 0, 0, w, w);
        ctx.drawImage(marks.el, 0, 0, w, w);
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = c.accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(m, m);
        ctx.lineTo(m + Math.cos(sweep) * r, m + Math.sin(sweep) * r);
        ctx.stroke();
      }
      // Each of the five echoes when the sweep passes it.
      if (!reduced) for (const p of placed.slice(0, TOP)) {
        const echo = ((((sweep - p.a) % TAU) + TAU) % TAU) / 1.6;
        if (echo >= 1 || (first && p.a > sweep)) continue;
        const [x, y] = xy(p);
        ctx.strokeStyle = c.warn;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 1 - echo;
        ctx.beginPath();
        ctx.arc(x, y, 6 + echo * 26, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const on = byRank.get(focus);
      if (on) {
        const [x, y] = xy(on);
        ctx.strokeStyle = c.fg;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 14, 0, TAU);
        ctx.moveTo(x - 22, y); ctx.lineTo(x - 14, y);
        ctx.moveTo(x + 14, y); ctx.lineTo(x + 22, y);
        ctx.moveTo(x, y - 22); ctx.lineTo(x, y - 14);
        ctx.moveTo(x, y + 14); ctx.lineTo(x, y + 22);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const size = () => {
      w = cv.clientWidth;
      res = Math.min(devicePixelRatio || 1, cap);
      cv.width = cv.height = Math.round(w * res);
      paintStill();
      draw(performance.now());
    };
    const loop = (t: number) => {
      raf = 0;
      if (!seen || document.hidden || stopped) return;
      const gap = t - last;
      last = t;
      // A device that still cannot keep up draws fewer pixels.
      if (gap < 1000) slow = slow * 0.95 + gap * 0.05;
      if (slow > 24 && cap > 0.75) { cap -= 0.25; slow = 0; size(); }
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    const wake = () => {
      if (reduced) draw(0);
      else if (!raf && placed.length) raf = requestAnimationFrame(loop);
    };

    const load = async () => {
      const got = await fetch(`${BASE}/scope.json`).then((x) => (x.ok ? (x.json() as Promise<ScopeData>) : null)).catch(() => null);
      if (!got?.dots.length || stopped) return;
      let a = -Math.PI / 2;
      sectors = got.sectors.map((s) => { const a0 = a; a += (s.count / got.dots.length) * TAU; return { name: s.name, a0, a1: a }; });
      const nth = sectors.map(() => 0);
      placed = got.dots.map((dot) => {
        const s = sectors[dot[4]]!, k = nth[dot[4]]!++;
        // Spread evenly inside the slice; the position across it carries no meaning.
        const u = 0.04 + 0.92 * ((k * GOLDEN + 0.5) % 1);
        return { a: s.a0 + (s.a1 - s.a0) * u, r: Math.min(1, 0.09 + (1 - dot[2] / 100) * 0.9), size: 0.9 + dot[3] * 1.5, dot };
      });
      placed.slice(0, TOP).forEach((p, i) => byRank.set(i, p));
      start = performance.now();
      box.dataset.ready = "1";
      size();
      wake();
    };

    const near = (e: PointerEvent | MouseEvent) => {
      const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      let best: Placed | null = null, d = HIT;
      for (const p of placed) {
        const [px, py] = xy(p), dist = Math.hypot(px - x, py - y);
        if (dist < d) { d = dist; best = p; }
      }
      return best;
    };
    // A finger cannot hover: its first tap names a dot, a second tap on it opens the page.
    let touch = false, picked: Placed | null = null;
    const onDown = (e: PointerEvent) => { touch = e.pointerType === "touch"; };
    const onMove = (e: PointerEvent) => { if (e.pointerType !== "touch") name(near(e)); };
    const name = (p: Placed | null) => {
      cv.style.cursor = p ? "pointer" : "";
      if (p) byRank.set(TOP, p);
      focus = p ? TOP : -1;
      if (p) {
        const [x, y] = xy(p);
        setTip({ x: Math.min(Math.max(x, 100), w - 100), y, name: p.dot[1], risk: p.dot[2] });
      } else setTip(null);
      if (reduced) draw(0);
    };
    const onLeave = (e: PointerEvent) => { if (e.pointerType === "touch") return; focus = -1; setTip(null); if (reduced) draw(0); };
    const onClick = (e: MouseEvent) => {
      const p = near(e);
      if (touch && p !== picked) { picked = p; name(p); }
      else if (p) router.push(`/project/${p.dot[0]}/`);
    };
    const onList = (e: Event) => {
      const at = (e.target as Element).closest<HTMLElement>("[data-dot]")?.dataset.dot;
      if (at === undefined && (e.target as Element) === cv) return;
      focus = e.type === "focusout" || at === undefined ? -1 : Number(at);
      if (reduced) draw(0);
    };
    const recolour = () => { c = colours(); paintStill(); draw(performance.now()); };
    const scheme = matchMedia("(prefers-color-scheme: light)");
    const io = new IntersectionObserver(([e]) => {
      const was = seen;
      seen = !!e?.isIntersecting;
      if (seen && !was) { if (!placed.length) void load(); else wake(); }
    }, { rootMargin: "0px 0px -15% 0px" });
    io.observe(cv);
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("click", onClick);
    for (const n of ["pointerover", "focusin", "focusout"]) box.addEventListener(n, onList);
    document.addEventListener("visibilitychange", wake);
    scheme.addEventListener("change", recolour);
    addEventListener("keystone-mode", recolour);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerleave", onLeave);
      cv.removeEventListener("click", onClick);
      for (const n of ["pointerover", "focusin", "focusout"]) box.removeEventListener(n, onList);
      document.removeEventListener("visibilitychange", wake);
      scheme.removeEventListener("change", recolour);
      removeEventListener("keystone-mode", recolour);
    };
  }, [router]);

  return (
    <div className="scope" ref={root}>
      <div className="dish">
        <canvas ref={canvas} role="img" aria-label="Sonar scope: one dot per scored repository, nearer the centre for a higher risk score. The five highest are listed next to it." />
        {tip ? (
          <span className="tip" data-static="scope tooltip" style={{ left: tip.x, top: tip.y }}>
            <b>{tip.name}</b>
            <br />
            risk {tip.risk.toFixed(2)}
          </span>
        ) : null}
      </div>
      <div className="found">{children}</div>
    </div>
  );
}
