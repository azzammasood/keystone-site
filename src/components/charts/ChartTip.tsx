"use client";

import { useState, type ReactNode } from "react";

// The hover layer for a chart: shows the data-tip of the mark under the pointer. The same values
// are in the page as text, so nothing depends on it.
export function ChartTip({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  return (
    <div
      className="chart"
      onPointerMove={(e) => {
        const text = (e.target as Element).closest<HTMLElement>("[data-tip]")?.dataset.tip;
        const box = e.currentTarget.getBoundingClientRect();
        setTip(text ? { text, x: Math.min(Math.max(e.clientX - box.left, 90), box.width - 90), y: e.clientY - box.top } : null);
      }}
      onPointerLeave={() => setTip(null)}
    >
      {children}
      {tip ? (
        <span className="tip" role="presentation" data-static="chart tooltip" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </span>
      ) : null}
    </div>
  );
}
