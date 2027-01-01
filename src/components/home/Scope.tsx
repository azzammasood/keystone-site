"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Dot, ScopeData } from "./scopeData";

// A sonar scope of the radar: every scored repository is a dot. Nearer the centre is a higher risk
// score, a slice is an ecosystem, a bigger dot has more depending on it. Dots
// glow brighter with risk. It is a still picture: nothing runs until someone points at it. Hover names a dot, a click opens its page, and pointing at a name
// in the list beside it (children, [data-dot]) finds its dot. The list and the Radar page hold the
// same data as text.
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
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
    // The whole picture, drawn once per size or colour; pointing at a dot only copies it.
    const still = document.createElement("canvas"), sctx = still.getContext("2d")!;
    let placed: Placed[] = [], sectors: { name: string; a0: number; a1: number }[] = [];
    let w = 0, res = 1, stopped = false, focus = -1, c = colours();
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
      k *= Math.min(1, 0.3 + w / 900); // smaller dots on a smaller dish, so they stay apart
      const [x, y] = xy(p);
      g.moveTo(x + p.size * k, y);
      g.arc(x, y, p.size * k, 0, TAU);
    };

    // Everything that does not move, drawn once per size or colour change.
    function paintStill() {
      still.width = still.height = Math.round(w * res);
      sctx.setTransform(res, 0, 0, res, 0, 0);
      const m = w / 2, r = R();
      sctx.font = `11px ${font}`;
      sctx.lineWidth = 1;
      sctx.strokeStyle = c.line;
      for (const k of [0.25, 0.5, 0.75, 1]) { sctx.beginPath(); sctx.arc(m, m, r * k, 0, TAU); sctx.stroke(); }
      sctx.beginPath();
      for (const s of sectors) { sctx.moveTo(m, m); sctx.lineTo(m + Math.cos(s.a0) * r, m + Math.sin(s.a0) * r); }
      sctx.stroke();
      // A soft glow from the centre, where the risk is highest.
      const glow = sctx.createRadialGradient(m, m, 0, m, m, r);
      glow.addColorStop(0, c.accent);
      glow.addColorStop(1, "transparent");
      sctx.globalAlpha = 0.16;
      sctx.fillStyle = glow;
      sctx.beginPath();
      sctx.arc(m, m, r, 0, TAU);
      sctx.fill();
      // Ten steps of brightness by distance, so each step is one fill.
      const steps = 10;
      sctx.fillStyle = c.accent;
      for (let i = 0; i < steps; i++) {
        sctx.globalAlpha = 1 - (i / steps) * 0.68;
        sctx.beginPath();
        for (const p of placed) if (Math.min(steps - 1, Math.floor(p.r * steps)) === i) disc(sctx, p, 1.35 - (i / steps) * 0.35);
        sctx.fill();
      }
      // The five highest: a halo and the number used in the list.
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      sctx.font = `700 ${w < 450 ? 9 : 11}px ${font}`;
      const size5 = w < 450 ? 7 : 9;
      for (const [grow, alpha] of [[9, 0.14], [4, 0.28]] as const) {
        sctx.globalAlpha = alpha;
        sctx.fillStyle = c.warn;
        sctx.beginPath();
        for (const p of placed.slice(0, TOP)) { const [x, y] = xy(p); sctx.moveTo(x + size5 + grow, y); sctx.arc(x, y, size5 + grow, 0, TAU); }
        sctx.fill();
      }
      sctx.globalAlpha = 1;
      placed.slice(0, TOP).forEach((p, i) => {
        const [x, y] = xy(p);
        sctx.fillStyle = c.warn;
        sctx.beginPath();
        sctx.arc(x, y, size5, 0, TAU);
        sctx.fill();
        sctx.fillStyle = c.bg;
        sctx.fillText(String(i + 1), x, y + 0.5);
      });
      sctx.font = `11px ${font}`;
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

    function draw() {
      if (!ctx || !w) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv!.width, cv!.height);
      ctx.drawImage(still, 0, 0);
      ctx.setTransform(res, 0, 0, res, 0, 0);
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
    }
    const size = () => {
      w = cv.clientWidth;
      res = Math.min(devicePixelRatio || 1, 2);
      cv.width = cv.height = Math.round(w * res);
      paintStill();
      draw();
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
      box.dataset.ready = "1";
      size();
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
      if (p ? focus === TOP && byRank.get(TOP) === p : focus < 0) return;
      cv.style.cursor = p ? "pointer" : "";
      if (p) byRank.set(TOP, p);
      focus = p ? TOP : -1;
      if (p) {
        const [x, y] = xy(p);
        setTip({ x: Math.min(Math.max(x, 100), w - 100), y, name: p.dot[1], risk: p.dot[2] });
      } else setTip(null);
      draw();
    };
    const onLeave = (e: PointerEvent) => { if (e.pointerType === "touch") return; focus = -1; setTip(null); draw(); };
    const onClick = (e: MouseEvent) => {
      // Open the dot that is named. Browsers round a click's position but not a hover's, so looking
      // it up again can land on its neighbour.
      const p = (!touch && focus === TOP && byRank.get(TOP)) || near(e);
      if (touch && p !== picked) { picked = p; name(p); }
      else if (p) router.push(`/project/${p.dot[0]}/`);
    };
    const onList = (e: Event) => {
      const at = (e.target as Element).closest<HTMLElement>("[data-dot]")?.dataset.dot;
      if (at === undefined && (e.target as Element) === cv) return;
      focus = e.type === "focusout" || at === undefined ? -1 : Number(at);
      draw();
    };
    const recolour = () => { c = colours(); paintStill(); draw(); };
    const scheme = matchMedia("(prefers-color-scheme: light)");
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !placed.length) void load();
    }, { rootMargin: "300px" });
    io.observe(cv);
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("click", onClick);
    for (const n of ["pointerover", "focusin", "focusout"]) box.addEventListener(n, onList);
    scheme.addEventListener("change", recolour);
    addEventListener("keystone-mode", recolour);
    return () => {
      stopped = true;
      io.disconnect();
      ro.disconnect();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerleave", onLeave);
      cv.removeEventListener("click", onClick);
      for (const n of ["pointerover", "focusin", "focusout"]) box.removeEventListener(n, onList);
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
