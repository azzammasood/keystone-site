import Link from "next/link";
import { Briefs } from "@/components/Briefs";
import { Page } from "@/components/Page";
import { RadarSkeleton, RadarTable } from "@/components/RadarTable";
import { Source, Status, Unavailable } from "@/components/Status";
import { Static, V, ptr } from "@/components/V";
import { RiskSpread, StrongestSignal } from "@/components/charts/radar";
import * as data from "@/lib/data";
import { day } from "@/lib/format";

const F = "radar.json";

// The radar is split into static pages of PER rows in export order, so a page stays short however
// many repositories the export holds. Page 1 is /radar/, page n is /radar/n/.
export const PER = 25;
export const pageCount = (rows: number) => Math.max(1, Math.ceil(rows / PER));
const href = (n: number) => (n === 1 ? "/radar/" : `/radar/${n}/`);

// Page numbers to link: the first, the last and two either side of the current one; null is a gap.
function pages(n: number, of: number): (number | null)[] {
  const keep = [...new Set([1, n - 2, n - 1, n, n + 1, n + 2, of])].filter((k) => k >= 1 && k <= of).sort((a, b) => a - b);
  return keep.flatMap((k, i) => (i && k - keep[i - 1]! > 1 ? [null, k] : [k]));
}

type PagerProps = { n: number; of: number; start: number; end: number; total: number; label: string; unscoredPage: number | null; brief?: boolean };
function Pager({ n, of, start, end, total, label, unscoredPage, brief }: PagerProps) {
  return (
    <nav className="pager-rows" aria-label={label}>
      {brief ? null : <span className="sub">
        Rows <V src={F} at={ptr("rows", start)} derive="index" value={start + 1} />–
        <V src={F} at={ptr("rows", end - 1)} derive="index" value={end} /> of{" "}
        <V src={F} at="/row_count" value={total} />
      </span>}
      {of > 1 ? (
        <span className="pages">
          {n > 1 ? <Link href={href(n - 1)} rel="prev" aria-label="Previous page">‹</Link> : <span aria-hidden="true">‹</span>}
          {pages(n, of).map((k, i) =>
            k === null ? (
              <span key={`gap${i}`} aria-hidden="true">…</span>
            ) : k === n ? (
              <span key={k} aria-current="page" className="on">
                <Static why="page number">{k}</Static>
              </span>
            ) : (
              <Link key={k} href={href(k)} aria-label={`Page ${k}`}>
                <Static why="page number">{k}</Static>
              </Link>
            ),
          )}
          {n < of ? <Link href={href(n + 1)} rel="next" aria-label="Next page">›</Link> : <span aria-hidden="true">›</span>}
        </span>
      ) : null}
      {!brief && unscoredPage && unscoredPage !== n ? (
        <Link className="sub" href={href(unscoredPage)}>
          {unscoredPage > n ? "jump to the not-scored list" : "back to the ranked list"}
        </Link>
      ) : null}
    </nav>
  );
}

export function RadarView({ n }: { n: number }) {
  const r = data.radar();
  return (
    <Page
      eyebrow="radar"
      title="Repositories under strain"
      lede="Repositories many packages depend on, ranked by signs of strain. A signal to look closer, never a prediction."
    >
      {r.ok ? (
        <>
          <Status file={F} env={r.data} />
          {r.data.window.start && r.data.window.end ? (
            <p className="sub" style={{ marginTop: 18 }}>
              Window{" "}
              <V src={F} at="/window/start" value={r.data.window.start}>
                {day(r.data.window.start)}
              </V>{" "}
              to{" "}
              <V src={F} at="/window/end" value={r.data.window.end}>
                {day(r.data.window.end)}
              </V>
              .
            </p>
          ) : null}
          {r.data.rows.length === 0 ? (
            <>
              <p style={{ marginTop: 22 }}>
                <V src={F} at="/row_count" value={r.data.row_count} /> repositories scored.
                The table fills in once enough history has loaded.
              </p>
              <RadarSkeleton />
            </>
          ) : (
            (() => {
              const of = pageCount(r.data.rows.length);
              const start = (n - 1) * PER;
              const end = Math.min(start + PER, r.data.rows.length);
              const first = r.data.rows.findIndex((x) => !x.scored);
              const unscoredPage = first < 0 ? null : Math.floor(first / PER) + 1;
              const at = { n, of, start, end, total: r.data.row_count, unscoredPage };
              return (
                <>
                  {n === 1 ? (
                    <div className="panels">
                      <RiskSpread env={r.data} />
                      <StrongestSignal env={r.data} />
                    </div>
                  ) : null}
                  <Pager {...at} label="Radar pages" />
                  <RadarTable env={r.data} start={start} limit={PER} />
                  {of > 1 ? <Pager {...at} label="Radar pages, end of table" brief /> : null}
                </>
              );
            })()
          )}
          <Source file={F} env={r.data} />
          {n === 1 ? <Briefs /> : null}
        </>
      ) : (
        <Unavailable r={r} />
      )}
    </Page>
  );
}
