// The intro's 3D scene, drawn on one small canvas: a grid of tiles (one per archive hour, or per N
// hours), two layers over it, then the tiles stand up as an arch whose keystone glows. One canvas
// instead of 240 elements in CSS 3D keeps every frame to a few hundred short lines. Motion follows
// the clock, so a slow device drops frames instead of falling behind.
const COLS = 19;
const MOVE_MS = 1600;
const STAGGER_MS = 480;
const TURN_MS = 48_000;
const TILT = (62 * Math.PI) / 180;
const DEPTH = 1100; // perspective distance, px
const ROOM = { w: 600, h: 420 }; // px the scene needs at full size; a smaller canvas scales it down
const PLANE = { w: 230, h: 120 }; // half sizes
const FRAME_MS = 24; // slower than this on average and the canvas drops its resolution

// Per tile: x, y, z, lean (radians), width, opacity, keystone (0..1)
const N = 7;
type Rgb = [number, number, number];

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const rgba = (c: Rgb, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export type Scene = { go: (step: number) => void; stop: () => void };

export function scene(cv: HTMLCanvasElement, count: number): Scene {
  const ctx = cv.getContext("2d");
  if (!ctx) return { go() {}, stop() {} };

  const colour = (name: string): Rgb => {
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const hex = String(ctx.fillStyle);
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
  };
  let accent = colour("--accent"), warn = colour("--warn");
  const scheme = matchMedia("(prefers-color-scheme: light)");
  const recolour = () => { accent = colour("--accent"); warn = colour("--warn"); };
  scheme.addEventListener("change", recolour);

  const rows = Math.ceil(count / COLS);
  // Fewer layers when there are few tiles, so the arch still reads as an arch.
  const layers = Math.min(6, Math.max(1, Math.round(count / 40)));
  const arcN = Math.ceil(count / layers);
  const pose = (step: number, k: number): number[] => {
    if (step === 3 || step === 4) {
      const j = k % arcN, layer = Math.floor(k / arcN), a = (Math.PI * (j + 0.5)) / arcN;
      const r = 130 + Math.floor(layer / 3) * 24;
      const key = Math.abs(j - (arcN - 1) / 2) < 1 ? 1 : 0;
      const lift = step === 4 ? 120 : 0;
      return [r * Math.cos(a), ((layer % 3) - 1) * 20, r * Math.sin(a) + 10 + lift, a - Math.PI / 2, ((Math.PI * r) / arcN) * 0.86, step === 4 ? 0 : 1, key];
    }
    const x = ((k % COLS) - (COLS - 1) / 2) * 22, y = (Math.floor(k / COLS) - (rows - 1) / 2) * 26;
    return [x, y, step === 0 ? -160 : 0, 0, 16, step === 0 ? 0 : step === 2 ? 0.55 : 1, 0];
  };
  const target = (step: number) => {
    const out = new Float32Array(count * N);
    for (let k = 0; k < count; k++) out.set(pose(step, k), k * N);
    return out;
  };

  let from = target(0), to = from;
  const now = Float32Array.from(from);
  let planesFrom = 0, planesTo = 0, planes = 0;
  const born = performance.now();
  let t0 = born, last = born, raf = 0;
  let w = 0, h = 0, res = Math.min(devicePixelRatio || 1, 1.5), slow = 0;

  const size = () => {
    w = cv.clientWidth;
    h = cv.clientHeight;
    cv.width = Math.round(w * res);
    cv.height = Math.round(h * res);
  };
  size();
  const ro = new ResizeObserver(size);
  ro.observe(cv);

  let cos = 1, sin = 0, fit = 1;
  const ct = Math.cos(TILT), st = Math.sin(TILT);
  const p: [number, number] = [0, 0];
  const project = (x: number, y: number, z: number) => {
    const rx = x * cos - y * sin, ry = x * sin + y * cos;
    const f = DEPTH / (DEPTH - (ry * st + z * ct) * fit);
    p[0] = w / 2 + rx * fit * f;
    p[1] = h / 2 + (h * 0.07 + (ry * ct - z * st) * fit) * f;
  };
  const quad = (path: Path2D, pts: number[][]) => {
    pts.forEach(([x, y, z], i) => {
      project(x!, y!, z!);
      if (i) path.lineTo(p[0], p[1]);
      else path.moveTo(p[0], p[1]);
    });
    path.closePath();
  };

  function draw(t: number) {
    if (!ctx) return;
    const turn = ((-14 + ((t - born) / TURN_MS) * 360) * Math.PI) / 180;
    cos = Math.cos(turn);
    sin = Math.sin(turn);
    fit = Math.min(1, w / ROOM.w, h / ROOM.h);
    ctx.setTransform(res, 0, 0, res, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1 / res; // one canvas pixel: the browser's fast path for thin lines
    // Tiles of the same look share one path: a still scene is one fill and one stroke.
    const paths = new Map<number, Path2D>();
    let gx = 0, gy = 0, gn = 0, ga = 0;
    for (let k = 0; k < count; k++) {
      const e = ease(clamp((t - t0 - (((k * 37) % count) / count) * STAGGER_MS) / MOVE_MS)), i = k * N;
      for (let m = 0; m < N; m++) now[i + m] = from[i + m]! + (to[i + m]! - from[i + m]!) * e;
      const alpha = now[i + 5]!, key = now[i + 6]!;
      if (alpha < 0.01) continue;
      const x = now[i]!, y = now[i + 1]!, z = now[i + 2]!, lean = now[i + 3]!, half = now[i + 4]! / 2;
      const dx = Math.cos(lean) * half, dz = Math.sin(lean) * half;
      const look = Math.round(alpha * 20) * 100 + Math.round(key * 20);
      let path = paths.get(look);
      if (!path) paths.set(look, (path = new Path2D()));
      quad(path, [[x - dx, y - 10, z - dz], [x + dx, y - 10, z + dz], [x + dx, y + 10, z + dz], [x - dx, y + 10, z - dz]]);
      if (key > 0) { project(x, y, z); gx += p[0]; gy += p[1]; gn++; ga = Math.max(ga, key * alpha); }
    }
    for (const [look, path] of [...paths].sort((a, b) => (a[0] % 100) - (b[0] % 100))) {
      const alpha = Math.floor(look / 100) / 20, key = (look % 100) / 20;
      const c = accent.map((v, n) => Math.round(v + (warn[n]! - v) * key)) as Rgb;
      ctx.fillStyle = rgba(c, alpha * (0.14 + key * 0.86));
      ctx.fill(path);
      ctx.strokeStyle = rgba(c, alpha);
      ctx.stroke(path);
    }
    if (gn && ga > 0.02) {
      const r = 60 * fit, g = ctx.createRadialGradient(gx / gn, gy / gn, 0, gx / gn, gy / gn, r);
      g.addColorStop(0, rgba(warn, 0.4 * ga));
      g.addColorStop(1, rgba(warn, 0));
      ctx.fillStyle = g;
      ctx.fillRect(gx / gn - r, gy / gn - r, r * 2, r * 2);
    }
    planes = planesFrom + (planesTo - planesFrom) * ease(clamp((t - t0) / MOVE_MS));
    if (planes > 0.01) {
      ctx.font = `12px ${getFont()}`;
      ctx.textAlign = "center";
      for (const [label, z, c] of [["packages", 60, accent], ["vulnerabilities", 120, warn]] as const) {
        const at = z * planes;
        const corners = [[-PLANE.w, -PLANE.h, at], [PLANE.w, -PLANE.h, at], [PLANE.w, PLANE.h, at], [-PLANE.w, PLANE.h, at]];
        const path = new Path2D();
        quad(path, corners);
        ctx.fillStyle = rgba(c, 0.07 * planes);
        ctx.fill(path);
        ctx.strokeStyle = rgba(c, planes);
        ctx.stroke(path);
        // The label stays upright, just inside the layer's right-most corner.
        let best = -Infinity, ly = 0;
        for (const [x, y, zz] of corners) { project(x! * 0.72, y! * 0.72, zz!); if (p[0] > best) { best = p[0]; ly = p[1]; } }
        ctx.fillStyle = rgba(c, planes);
        ctx.fillText(label, best, ly + 4);
      }
    }
  }

  let font = "";
  const getFont = () => (font ||= getComputedStyle(cv).fontFamily);

  const loop = () => {
    const t = performance.now(), gap = t - last;
    last = t;
    // Too slow for a while (a hidden tab's long gap does not count): draw fewer pixels.
    if (gap < 1000) slow = slow * 0.9 + gap * 0.1;
    if (slow > FRAME_MS && res > 1) { res = Math.max(1, res - 0.5); slow = 0; size(); }
    draw(t);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    go(step) {
      draw(performance.now()); // settle `now` at this instant, then move on from there
      from = Float32Array.from(now);
      to = target(step);
      planesFrom = planes;
      planesTo = step === 2 ? 1 : 0;
      t0 = performance.now();
    },
    stop() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scheme.removeEventListener("change", recolour);
    },
  };
}
