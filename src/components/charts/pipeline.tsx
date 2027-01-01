import type { PipelineMetrics } from "@/lib/types";
import { day, full, plain, short } from "@/lib/format";
import { V } from "../V";
import { Bars, Columns, Panel, Timeline } from "./index";

const F = "pipeline_metrics.json";

export function EventsPerDay({ m, table, echo }: { m: PipelineMetrics; table?: boolean; echo?: boolean }) {
  const d = m.history.daily_volume;
  if (!d.length) return null;
  const end = d.length - 1;
  return (
    <Panel title="Events processed per day" note="UTC days, oldest first." wide echo={echo}>
      <Columns
        cols={d.map((x) => ({ key: x.date, value: x.events_processed, tip: `${x.date}: ${full(x.events_processed)} events` }))}
        label="Events processed per day"
        from={<V src={F} at="/history/daily_volume/0/date" value={d[0]!.date} />}
        to={<V src={F} at={`/history/daily_volume/${end}/date`} value={d[end]!.date} />}
      />
      {table ? (
        <details>
          <summary>as a table</summary>
          <div className="tbl">
            <table>
              <thead>
                <tr><th scope="col">day (UTC)</th><th scope="col" className="n">events processed</th></tr>
              </thead>
              <tbody>
                {d.map((x, i) => (
                  <tr key={x.date}>
                    <td><V src={F} at={`/history/daily_volume/${i}/date`} value={x.date} /></td>
                    <td className="n"><V src={F} at={`/history/daily_volume/${i}/events_processed`} value={x.events_processed}>{full(x.events_processed)}</V></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </Panel>
  );
}

// The history windows read once (ADR-084). Range ends are exclusive.
export function Windows({ m }: { m: PipelineMetrics }) {
  const w = m.lifetime?.windows;
  if (!w?.length) return null;
  return (
    <Panel title="History windows" note="The period each window covers, and the events read in it." wide>
      <Timeline
        spans={w.map((x, i) => ({
          key: x.name,
          first: x.first,
          last: x.last,
          label: <V src={F} at={`/lifetime/windows/${i}/name`} value={x.name} />,
          tip: `${x.name}: ${day(x.first)} until ${day(x.last)}, ${full(x.events)} events`,
          show: <V src={F} at={`/lifetime/windows/${i}/events`} value={x.events}>{short(x.events)}</V>,
        }))}
      />
    </Panel>
  );
}

export function Quotas({ m }: { m: PipelineMetrics }) {
  return (
    <Panel title="Free quotas used" note="Share of each free allowance; a full bar would mean stop.">
      <Bars
        max={100}
        rows={m.cost.free_quota.map((q, i) => ({
          key: q.name,
          label: <V src={F} at={`/cost/free_quota/${i}/name`} value={q.name}>{plain(q.name)}</V>,
          value: q.used_pct ?? 0,
          show: <V src={F} at={`/cost/free_quota/${i}/used_pct`} value={q.used_pct}>{q.used_pct == null ? "not measured" : `${q.used_pct}%`}</V>,
        }))}
      />
    </Panel>
  );
}

// Seconds per stage of the last run, longest first.
export function StageTime({ m }: { m: PipelineMetrics }) {
  const s = m.last_run.stages.map((x, i) => ({ x, i })).filter(({ x }) => x.duration_seconds != null);
  s.sort((a, b) => b.x.duration_seconds! - a.x.duration_seconds!);
  if (!s.length) return null;
  return (
    <Panel title="Where the last run spent its time" note="Seconds per stage, longest first.">
      <Bars
        rows={s.slice(0, 8).map(({ x, i }) => ({
          key: `${x.name}-${i}`,
          label: <V src={F} at={`/last_run/stages/${i}/name`} value={x.name} wrap />,
          value: x.duration_seconds!,
          tip: `${x.name}: ${x.duration_seconds} s, ${full(x.records_out)} records`,
          show: <V src={F} at={`/last_run/stages/${i}/duration_seconds`} value={x.duration_seconds}>{x.duration_seconds!.toFixed(1)}</V>,
        }))}
      />
    </Panel>
  );
}
