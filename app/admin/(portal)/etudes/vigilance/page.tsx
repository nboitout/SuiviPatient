import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdminPage as requireAdmin } from "@/lib/admin-access";
import {
  AE_ACTIONS,
  AE_OUTCOME,
  AE_RELATEDNESS,
  AE_SERIOUS_CRITERIA,
  AE_SEVERITY,
} from "@/lib/adverse-event-labels";
import { AcknowledgeAdverseEventForm } from "@/components/AdminStudyForms";

// Vigilance de l'étude : événements indésirables déclarés, sous l'identifiant
// d'étude uniquement. Les événements graves restent signalés en tête de
// l'administration jusqu'à leur prise en compte.

export default async function VigilancePage() {
  await requireAdmin();
  const events = await prisma.adverseEvent.findMany({
    orderBy: [{ serious: "desc" }, { recordedAt: "desc" }],
    include: {
      episode: { select: { enrolment: { select: { subjectRef: true, studyIndication: true } } } },
      session: { select: { sessionIndex: true } },
    },
  });
  const today = new Date().toISOString().slice(0, 10);
  const label = <T extends Record<string, string>>(map: T, key: string) =>
    map[key as keyof T] ?? key;
  return (
    <>
      <p>
        <Link href="/admin/etudes">← Étude PELVIS-ROP</Link>
      </p>
      <h1>Vigilance</h1>
      <p className="muted" style={{ maxWidth: 720 }}>
        {events.length} événement(s) indésirable(s) déclaré(s),{" "}
        {events.filter((e) => e.serious).length} grave(s). Confirmez la prise en compte
        de chaque événement grave et la date de notification au promoteur.
      </p>
      {events.length === 0 ? (
        <div className="card">
          <p className="muted">Aucun événement déclaré.</p>
        </div>
      ) : null}
      {events.map((e) => (
        <div className={`card ${e.serious && !e.vigilanceAcknowledgedAt ? "metric-attention" : ""}`} key={e.id}>
          <div className="action-row">
            <h2 style={{ margin: 0 }}>{e.episode.enrolment?.subjectRef ?? "Hors étude"}</h2>
            {e.serious ? <span className="badge badge-high">Grave</span> : null}
            {e.vigilanceAcknowledgedAt ? (
              <span className="badge badge-ok">
                Pris en compte le{" "}
                {e.vigilanceAcknowledgedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}
              </span>
            ) : null}
          </div>
          <dl className="record-meta">
            <div>
              <dt>Début</dt>
              <dd>{e.onsetDate.toLocaleDateString("fr-FR", { timeZone: "UTC" })}</dd>
            </div>
            <div>
              <dt>Déclaré le</dt>
              <dd>{e.recordedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</dd>
            </div>
            <div>
              <dt>Séance précédente</dt>
              <dd>{e.session ? `Séance ${e.session.sessionIndex}` : "—"}</dd>
            </div>
            <div>
              <dt>Intensité</dt>
              <dd>{label(AE_SEVERITY, e.severity)}</dd>
            </div>
            <div>
              <dt>Lien avec la séance</dt>
              <dd>{label(AE_RELATEDNESS, e.relatedness)}</dd>
            </div>
            <div>
              <dt>Mesure prise</dt>
              <dd>{label(AE_ACTIONS, e.actionTaken)}</dd>
            </div>
            <div>
              <dt>Évolution</dt>
              <dd>
                {label(AE_OUTCOME, e.outcome)}
                {e.resolvedOn
                  ? ` le ${e.resolvedOn.toLocaleDateString("fr-FR", { timeZone: "UTC" })}`
                  : ""}
              </dd>
            </div>
            {e.serious ? (
              <div>
                <dt>Critères de gravité</dt>
                <dd>
                  {((e.seriousCriteria as string[] | null) ?? [])
                    .map((c) => label(AE_SERIOUS_CRITERIA, c))
                    .join(", ")}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>Promoteur notifié</dt>
              <dd>
                {e.sponsorNotifiedAt
                  ? e.sponsorNotifiedAt.toLocaleDateString("fr-FR", { timeZone: "UTC" })
                  : "—"}
              </dd>
            </div>
          </dl>
          <p>{e.description}</p>
          {e.serious ? (
            <AcknowledgeAdverseEventForm
              id={e.id}
              acknowledged={Boolean(e.vigilanceAcknowledgedAt)}
              today={today}
            />
          ) : null}
        </div>
      ))}
    </>
  );
}
