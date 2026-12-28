import type { ReactNode } from "react";
import { ChartTip } from "./ChartTip";

// Charts drawn as plain HTML boxes: text keeps its size on every screen, and each value label can be
// a traced <V>. One hue for amounts; --warn only for limits and failures. Every mark carries its
// values in data-tip (ChartTip shows it on hover and focus).

// A titled box around one chart. `note` says how to read it, when that is not obvious.
export function Panel({ title, note, children, wide, echo }: { title: string; note?: ReactNode; children: ReactNode; wide?: boolean; echo?: boolean }) {
  return (
    <figure className={`panel${wide ? " wide" : ""}${echo ? " echo" : ""}`}>
      <figcaption>
        <b>{title}</b>
        {note ? <span>{note}</span> : null}
      </figcaption>
      <ChartTip>{children}</ChartTip>
    </figure>
  );
}

export type Bar = { key: string; label: ReactNode; value: number; show: ReactNode; tip?: string; note?: ReactNode };

// Horizontal bars, one per named thing, with the value written at the end.
export function Bars({ rows, max }: { rows: Bar[]; max?: number }) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.key} data-tip={r.tip}>
          <span className="lb">{r.label}</span>
          <span className="tr" aria-hidden="true">
            {r.value > 0 ? <i style={{ width: `max(2px, ${(r.value / top) * 100}%)` }} /> : null}
          </span>
          <span className="vl">{r.show}</span>
          {r.note ? <span className="nt">{r.note}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export type Column = { key: string; value: number; tip: string; show?: ReactNode };

// Columns over an ordered axis (days, score bands). `from` and `to` label the two ends.
export function Columns({ cols, from, to, label }: { cols: Column[]; from: ReactNode; to: ReactNode; label: string }) {
  const top = Math.max(...cols.map((c) => c.value), 0);
  const labelled = cols.some((c) => c.show);
  const pct = (v: number) => (top > 0 ? (v / top) * (labelled ? 88 : 100) : 0);
  return (
    <div className="colbox">
      <ol className={`cols${labelled ? " labelled" : ""}`} aria-label={label}>
        {cols.map((c, i) => (
          <li key={c.key} data-tip={c.tip} style={{ ["--i" as string]: i }}>
            {c.show ? <span className="vl" style={{ bottom: `calc(${pct(c.value)}% + 4px)` }}>{c.show}</span> : null}
            <i style={{ height: `${pct(c.value)}%` }} aria-hidden="true" />
          </li>
        ))}
      </ol>
      <div className="ends">
        <span>{from}</span>
        <span>{to}</span>
      </div>
    </div>
  );
}

export type Span = { key: string; label: ReactNode; first: string; last: string; show: ReactNode; tip: string };

// Periods on one shared time axis, with a tick at each new year.
export function Timeline({ spans }: { spans: Span[] }) {
  const y0 = Math.min(...spans.map((s) => new Date(s.first).getUTCFullYear()));
  const y1 = Math.max(...spans.map((s) => new Date(s.last).getUTCFullYear())) + 1;
  const at = (iso: string) => ((Date.parse(iso) - Date.UTC(y0, 0)) / (Date.UTC(y1, 0) - Date.UTC(y0, 0))) * 100;
  const years = Array.from({ length: y1 - y0 }, (_, i) => y0 + i);
  return (
    <div className="tl">
      {spans.map((s) => (
        <div className="row" key={s.key} data-tip={s.tip}>
          <span className="lb">{s.label}</span>
          <span className="tr" aria-hidden="true">
            <i style={{ left: `${at(s.first)}%`, width: `${at(s.last) - at(s.first)}%` }} />
          </span>
          <span className="vl">{s.show}</span>
        </div>
      ))}
      <div className="row axis" aria-hidden="true">
        <span />
        <span className="tr" data-static="year axis">
          {years.map((y) => (
            <em key={y} style={{ left: `${at(`${y}-01-01T00:00:00Z`)}%` }}>
              <span className="cc">{String(y).slice(0, 2)}</span>{String(y).slice(2)}
            </em>
          ))}
        </span>
        <span />
      </div>
    </div>
  );
}

// One score between 0 and 1: a dot, its interval as a band, and the floor as a line.
export function Interval({ score, low, high, floor, tip }: { score: number; low: number; high: number; floor: number | null; tip: string }) {
  const pct = (x: number) => `${x * 100}%`;
  return (
    <div className="iv" data-tip={tip} aria-hidden="true">
      <i style={{ left: pct(low), width: pct(high - low) }} />
      {floor != null ? <em style={{ left: pct(floor) }} /> : null}
      <b style={{ left: pct(score) }} />
    </div>
  );
}
