"use client";

import { useEffect, useRef, useState } from "react";
import { INTRO_SEEN, Intro, type IntroLife } from "./Intro";

// The seabed: one ridge profile per lineage layer (published at the front), one bump per dataset
// whose height is its column count plus its lineage links from metadata/lineage.json (square-root
// scale, so small tables still show). The terrain blends from each layer's profile to the next, so every line carries the
// data. Also runs the landing (the seabed rises once, two sonar pings) and the section reveals. After the
// rise it is a still picture, so scrolling costs nothing; still from the start for reduced motion.
export type Bed = [layer: string, datasets: [title: string, fields: number][]][];

export function Sea({ bed, hours, life }: { bed: Bed; hours: number; life?: IntroLife | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [intro, setIntro] = useState(false);

  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try {
      seen = localStorage.getItem(INTRO_SEEN) === "1";
    } catch {}
    if (document.documentElement.classList.contains("intro") && !seen && !reduced && hours > 0) {
      setIntro(true); // eslint-disable-line react-hooks/set-state-in-effect
    } else {
      document.documentElement.classList.remove("intro");
      document.body.classList.add("landed");
    }

    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")),
      { threshold: 0.2 },
    );
    document.querySelectorAll("section.dive").forEach((s) => io.observe(s));

    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return () => io.disconnect();
    // Soft lines look the same at 1.25x; a device that still cannot keep up drops lower (see loop).
    let dpr = Math.min(devicePixelRatio || 1, 1.25);
    const size = () => {
      cv.width = innerWidth * dpr;
      cv.height = innerHeight * dpr;
    };

    const rowsPer = 7, NX = 90, bands = [...bed].reverse();
    const NZ = Math.max(1, bands.length - 1) * rowsPer + 1;
    const maxF = Math.max(1, ...bed.flatMap(([, ds]) => ds.map((d) => d[1])));
    const profile = (ds: [string, number][]) =>
      Array.from({ length: NX }, (_, x) => {
        const u = x / (NX - 1);
        let h = 0;
        ds.forEach((d, i) => {
          const c = (i + 0.5) / ds.length, s = 0.6 / ds.length;
          h = Math.max(h, Math.sqrt(d[1] / maxF) * Math.exp(-(((u - c) / s) ** 2)));
        });
        return h;
      });
    const P = bands.map(([, ds]) => profile(ds));
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const H: number[][] = [];
    for (let z = 0; z < NZ; z++) {
      const b = Math.min(Math.floor(z / rowsPer), Math.max(0, P.length - 1));
      const a = P[b] ?? [], c = P[Math.min(b + 1, P.length - 1)] ?? a, t = smooth((z % rowsPer) / rowsPer);
      H.push(Array.from({ length: NX }, (_, x) => (a[x] ?? 0) * (1 - t) + (c[x] ?? 0) * t));
    }

    const col = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    let acc = col("--accent"), mute = col("--mute");
    // Lines fade out behind the text column, so the ridges never sit under words. Each line is a
    // few pieces, each with its own opacity: one gradient stroke per line costs twice as much.
    const BANDS = 12;
    const cuts = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((i / BANDS) * (NX - 1)));
    const clear = (u: number) => (u < 0.7 ? 0.08 + (u / 0.7) * 0.32 : Math.min(1, 0.4 + ((u - 0.7) / 0.3) * 0.6));
    const recolour = () => { acc = col("--accent"); mute = col("--mute"); redraw(); };
    size();
    const scheme = matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", recolour);
    addEventListener("keystone-mode", recolour);

    const px = new Float32Array(NX), py = new Float32Array(NX);
    const RISE = 2.4; // seconds
    let t0 = performance.now(), raf = 0, last = 0, slow = 0;
    const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    // The intro covers the whole screen, so nothing is drawn behind it until it lands.
    let covered = document.documentElement.classList.contains("intro");
    const onLand = () => { covered = false; t0 = last = performance.now(); raf = requestAnimationFrame(loop); };
    addEventListener("keystone-landed", onLand);
    // A still picture, except while it rises; then the loop draws it.
    const redraw = () => { if (!covered) draw(performance.now()); };
    const onResize = () => { size(); redraw(); };
    addEventListener("resize", onResize);

    function draw(now: number) {
      if (!cv || !ctx) return;
      const t = (now - t0) / 1000, W = cv.width, Hh = cv.height;
      const rise = reduced ? 1 : ease(t / RISE), cam = 2.2, horizon = Hh * 0.39;
      ctx.clearRect(0, 0, W, Hh);
      ctx.lineWidth = 1; // canvas pixels: the browser's fast path for thin lines
      const textW = W * (innerWidth < 900 ? 1 : 0.62);
      for (let z = NZ - 1; z >= 0; z--) {
        const lit = Math.max(0, 1 - z / (NZ * 0.45)); // the nearest lines glow
        const zz = 1 + (z / NZ) * cam, base = horizon + (Hh * 0.97 - horizon) / zz, up = (rise * Hh * 0.28) / zz, row = H[z]!;
        for (let x = 0; x < NX; x++) {
          px[x] = W * 0.5 + ((x / (NX - 1) - 0.5) * W * 1.3) / zz;
          py[x] = base - row[x]! * up;
        }
        ctx.strokeStyle = lit > 0.05 ? acc : mute;
        const alpha = (lit > 0.05 ? 0.2 + lit * 0.4 : 0.1 + (1 - z / NZ) * 0.22) * Math.min(1, rise * 1.5);
        for (let i = 0; i < BANDS; i++) {
          const from = cuts[i]!, to = cuts[i + 1]!, mid = (px[from]! + px[to]!) / 2;
          ctx.globalAlpha = alpha * clear(mid / textW);
          ctx.beginPath();
          ctx.moveTo(px[from]!, py[from]!);
          for (let x = from + 1; x <= to; x++) ctx.lineTo(px[x]!, py[x]!);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    function loop(now: number) {
      const gap = now - last;
      last = now;
      if (gap < 1000) slow = slow * 0.95 + gap * 0.05;
      if (slow > 24 && dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); slow = 0; size(); }
      draw(now);
      if (now - t0 < RISE * 1000) raf = requestAnimationFrame(loop);
    }
    if (reduced) redraw();
    else if (!covered) raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      scheme.removeEventListener("change", recolour);
      removeEventListener("keystone-mode", recolour);
      removeEventListener("keystone-landed", onLand);
      removeEventListener("resize", onResize);
    };
  }, [bed, hours]);

  return (
    <>
      <canvas id="sea" ref={canvas} aria-hidden="true" />
      <div className="ping" aria-hidden="true" />
      <div className="ping p2" aria-hidden="true" />
      {intro ? <Intro hours={hours} life={life} /> : null}
    </>
  );
}
