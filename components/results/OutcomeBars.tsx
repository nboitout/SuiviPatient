import { OUTCOME_LABELS, OUTCOMES, shares, type Tally } from "@/lib/outcomes";

// Réponses des patients, de « mieux » à « moins bien », sur 100 %.

export interface OutcomeRow {
  label: string;
  // null : trop peu de réponses pour être montrées.
  tally: Tally | null;
  reference?: boolean;
}

// En dessous, le pourcentage ne tient pas dans le segment : il reste dans
// l'infobulle et le tableau.
const MIN_LABEL_SHARE = 9;
// Sous ce nombre de réponses, un pourcentage trompe : on écrit les effectifs.
const MIN_PERCENT_ANSWERS = 5;

export default function OutcomeBars({ rows, hidden }: { rows: OutcomeRow[]; hidden?: string }) {
  return (
    <div className="outcomes">
      <ul className="outcome-legend">
        {OUTCOMES.map((k) => (
          <li key={k}>
            <span className={`outcome-key outcome-${k}`} aria-hidden="true" />
            {OUTCOME_LABELS[k]}
          </li>
        ))}
      </ul>
      {rows.map(({ label, tally, reference }) => {
        const pct = tally && shares(tally);
        return (
          <div className={`outcome-row ${reference ? "is-reference" : ""}`} key={label}>
            <span className="outcome-label">{label}</span>
            {tally && pct && tally.answered > 0 ? (
              <div className="outcome-bar" aria-hidden="true">
                {OUTCOMES.filter((k) => tally.counts[k] > 0).map((k) => (
                  <span
                    key={k}
                    className={`outcome-${k}`}
                    style={{ flexGrow: tally.counts[k] }}
                    title={`${OUTCOME_LABELS[k]} : ${tally.counts[k]} sur ${tally.answered}${tally.answered < MIN_PERCENT_ANSWERS ? "" : ` (${pct[k]} %)`}`}
                  >
                    {pct[k] < MIN_LABEL_SHARE
                      ? ""
                      : tally.answered < MIN_PERCENT_ANSWERS
                        ? tally.counts[k]
                        : `${pct[k]} %`}
                  </span>
                ))}
              </div>
            ) : (
              <span className="muted outcome-empty">
                {tally ? "Aucune réponse pour le moment" : (hidden ?? "Trop peu de réponses")}
              </span>
            )}
            <span className="outcome-n">
              {tally ? `${tally.answered} réponse${tally.answered > 1 ? "s" : ""} sur ${tally.expected}` : ""}
            </span>
          </div>
        );
      })}
      <details className="outcome-table">
        <summary>Voir les effectifs</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th />
                {OUTCOMES.map((k) => (
                  <th key={k}>{OUTCOME_LABELS[k]}</th>
                ))}
                <th>Sans réponse</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ label, tally }) => (
                <tr key={label}>
                  <td>{label}</td>
                  {OUTCOMES.map((k) => (
                    <td key={k}>{tally ? tally.counts[k] : "masqué"}</td>
                  ))}
                  <td>{tally ? tally.expected - tally.answered : "masqué"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
