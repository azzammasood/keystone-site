import type { Explanation } from "@/lib/types";
import { utc, fixed, share } from "@/lib/format";
import { V } from "./V";

// "Why is this flagged?" (ADR-098): the pipeline computes every share and counterfactual exactly;
// a free model only orders the drivers and words them, and code filled every number in the
// sentences before publishing. This component renders what was exported and computes nothing.
export function Explain({ file, at, x }: { file: string; at: string; x: Explanation }) {
  const ranked = x.drivers
    .map((d, j) => ({ d, j }))
    .filter(({ d }) => d.available)
    .sort((a, b) => (b.d.points ?? 0) - (a.d.points ?? 0));
  const missing = x.drivers.map((d, j) => ({ d, j })).filter(({ d }) => !d.available);
  return (
    <section aria-labelledby="why">
      <h3 id="why">Why is this flagged?</h3>
      {x.text ? (
        <div className="prose">
          {x.text.sentences.map((s, k) => (
            <p key={k}>
              <V src={file} at={`${at}/text/sentences/${k}`} value={s} />
            </p>
          ))}
        </div>
      ) : null}
      <p className="sub">
        Fragility{" "}
        <V src={file} at={`${at}/fragility`} value={x.fragility}>{fixed(x.fragility)}</V> at the cut{" "}
        <V src={file} at={`${at}/cut`} value={x.cut}>{utc(x.cut)}</V>, percentile{" "}
        <V src={file} at={`${at}/percentile`} value={x.percentile}>{fixed(x.percentile)}</V> of{" "}
        <V src={file} at={`${at}/reference_size`} value={x.reference_size} />{" "}
        <V src={file} at={`${at}/reference`} value={x.reference} />.{" "}
        {x.text ? (
          <>
            Wording:{" "}
            <V src={file} at={`${at}/text/source`} value={x.text.source}>
              {x.text.source === "model" ? "a free language model" : "a fixed template"}
            </V>
            {x.text.model ? (
              <>
                {" "}(<V src={file} at={`${at}/text/model`} value={x.text.model} wrap />)
              </>
            ) : null}
            ; every number was filled in by code from the exported figures. A signal, not a
            prediction.
          </>
        ) : null}
      </p>
      <div className="tbl">
        <table className="stack" role="table">
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">signal</th>
              <th role="columnheader" scope="col" className="n">points</th>
              <th role="columnheader" scope="col" className="n">share</th>
              <th role="columnheader" scope="col">what would change it</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {ranked.map(({ d, j }) => {
              const p = `${at}/drivers/${j}`;
              const cf = d.counterfactual;
              return (
                <tr role="row" key={d.name}>
                  <td role="cell" className="c-name"><V src={file} at={`${p}/name`} value={d.name} wrap /></td>
                  <td role="cell" className="n" data-label="points"><V src={file} at={`${p}/points`} value={d.points}>{fixed(d.points, 1)}</V></td>
                  <td role="cell" className="n" data-label="share">
                    <V src={file} at={`${p}/share`} value={d.share}>{d.share == null ? "none" : share(d.share)}</V>
                  </td>
                  <td role="cell" className="c-why">
                    {cf && cf.needed_sub != null ? (
                      <>
                        sub-score{" "}
                        <V src={file} at={`${p}/sub`} value={d.sub}>{fixed(d.sub)}</V> to at most{" "}
                        <V src={file} at={`${p}/counterfactual/needed_sub`} value={cf.needed_sub}>{fixed(cf.needed_sub)}</V>, the
                        others held fixed
                      </>
                    ) : cf ? (
                      <V src={file} at={`${p}/counterfactual/why`} value={cf.why} />
                    ) : (
                      "no counterfactual"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {missing.length ? (
        <p className="sub">
          Without data at this cut:{" "}
          {missing.map(({ d, j }, k) => (
            <V key={d.name} src={file} at={`${at}/drivers/${j}/name`} value={d.name}>
              {k ? ", " : ""}
              {d.name}
            </V>
          ))}
          . Their weight is spread over the signals with data.
        </p>
      ) : null}
      {x.movement ? (
        <p className="sub">
          Since <V src={file} at={`${at}/movement/previous_cut`} value={x.movement.previous_cut}>{utc(x.movement.previous_cut)}</V>{" "}
          the fragility moved by{" "}
          <V src={file} at={`${at}/movement/fragility_change`} value={x.movement.fragility_change}>
            {fixed(x.movement.fragility_change)}
          </V>{" "}
          (from <V src={file} at={`${at}/movement/previous_fragility`} value={x.movement.previous_fragility}>{fixed(x.movement.previous_fragility)}</V>).
        </p>
      ) : null}
    </section>
  );
}
