import Link from "next/link";
import { requirePractitioner } from "@/lib/auth";
import { communityReference, MIN_CELL_SIZE, MIN_PRACTITIONERS } from "@/lib/aggregate";
import { DEMO_DOMAIN } from "@/lib/demo";
import { practitionerResults } from "@/lib/practitioner-results";
import OutcomeBars, { type OutcomeRow } from "@/components/results/OutcomeBars";

// Résultats du praticien connecté (PRA-07 : ses patients uniquement), avec le
// repère de la communauté quand il ne permet d'identifier aucun confrère.

export default async function PractitionerResultsPage() {
  const user = await requirePractitioner();
  const [mine, community] = await Promise.all([practitionerResults(user.id), communityReference()]);
  const rows = mine.moments.flatMap((m): OutcomeRow[] => {
    const reference = community?.find((c) => c.kind === m.key);
    return [
      { label: m.label, tally: m.tally },
      ...(reference?.tally
        ? [{ label: `Communauté ROP, ${m.label}`, tally: reference.tally, reference: true }]
        : []),
    ];
  });

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Mon espace praticien</p>
          <h1>Mes résultats</h1>
          <p className="muted">
            Ce que vos patients rapportent après vos séances. Ces chiffres servent à suivre vos
            patients et à progresser. Ils ne prouvent pas l’efficacité de la ROP.
          </p>
        </div>
      </div>
      {user.email.endsWith(`@${DEMO_DOMAIN}`) ? (
        <div className="notice notice-warning">
          <strong>Patients fictifs.</strong> Cet espace sert à la démonstration.
        </div>
      ) : null}

      <section className="card">
        <h2>Comment vont mes patients ?</h2>
        {rows.length > 0 ? (
          <OutcomeBars rows={rows} />
        ) : (
          <p className="empty-state">
            Vos premiers résultats apparaîtront ici dès qu’un patient aura répondu après une séance.
          </p>
        )}
        <p className="muted">
          {community
            ? "La communauté réunit les patients du suivi courant ayant donné leur accord, les vôtres compris. Leurs motifs diffèrent des vôtres : c’est un repère, pas un classement."
            : `Le repère de la communauté s’affichera quand au moins ${MIN_PRACTITIONERS} praticiens y contribueront, avec ${MIN_CELL_SIZE} réponses ou plus.`}
        </p>
      </section>

      {mine.indications.length > 0 ? (
        <section className="card">
          <h2>Par motif, au dernier bilan</h2>
          <OutcomeBars rows={mine.indications.map((i) => ({ label: i.indication, tally: i.tally }))} />
          <p className="muted">Sous 5 réponses, la barre indique le nombre de patients plutôt qu’un pourcentage.</p>
        </section>
      ) : null}

      <section className="card">
        <h2>Patient par patient : la gêne avant et après</h2>
        {mine.changes.length > 0 ? (
          <>
            <ul className="outcome-legend">
              <li>
                <span className="change-key is-before" aria-hidden="true" />
                Avant
              </li>
              <li>
                <span className="change-key is-after" aria-hidden="true" />
                Au dernier bilan
              </li>
              <li>0 = aucune gêne, 10 = gêne maximale</li>
            </ul>
            <div className="change-list">
              {mine.changes.map((c) => (
                <Link className="change-row" href={`/praticien/episode/${c.episodeId}`} key={c.episodeId}>
                  <span>
                    <strong>{c.code}</strong>
                    <small>{c.indication}</small>
                  </span>
                  <span className="change-track" aria-hidden="true">
                    <span
                      className={`change-line ${c.after > c.before ? "is-worse" : ""}`}
                      style={{
                        left: `${Math.min(c.before, c.after) * 10}%`,
                        width: `${Math.abs(c.after - c.before) * 10}%`,
                      }}
                    />
                    <span className="change-dot is-before" style={{ left: `${c.before * 10}%` }} title={`Avant : ${c.before}/10`} />
                    <span className="change-dot is-after" style={{ left: `${c.after * 10}%` }} title={`${c.measured} : ${c.after}/10`} />
                  </span>
                  <span className="change-value">
                    <strong>
                      {c.before} → {c.after}
                    </strong>
                    <small>{c.measured}</small>
                  </span>
                </Link>
              ))}
            </div>
          </>
        ) : (
          <p className="empty-state">Il faut une mesure avant et une mesure après la séance.</p>
        )}
      </section>
    </>
  );
}
