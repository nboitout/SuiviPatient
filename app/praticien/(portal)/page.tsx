import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePractitioner } from "@/lib/auth";
import { INDICATION_LABELS, taskLabel } from "@/lib/episodes";
import { practitionerResults } from "@/lib/practitioner-results";
import OutcomeBars from "@/components/results/OutcomeBars";
import { ALERT_TYPE_LABELS, SEVERITY_LABELS } from "@/lib/alerts";

// Tableau de bord praticien (8.1) : suivis actifs, alertes, complétude.
// Ne montre que les épisodes du praticien connecté (PRA-07).

export default async function PractitionerDashboard() {
  const user = await requirePractitioner();

  const [episodes, openAlerts, patientCount, sessionCount, results] = await Promise.all([
    prisma.episode.findMany({
      where: { practitionerId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        patient: { select: { id: true, code: true } },
        _count: { select: { treatmentSessions: true } },
        enrolment: { select: { id: true } },
        formTasks: true,
        responses: { select: { kind: true, submittedAt: true } },
        alerts: {
          where: { status: { in: ["NEW", "ACKNOWLEDGED"] } },
          select: { id: true },
        },
      },
    }),
    prisma.alert.findMany({
      where: { episode: { practitionerId: user.id }, status: "NEW" },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { episode: { select: { id: true, mainIndication: true } } },
    }),
    prisma.patient.count({
      where: { practitionerId: user.id, episodes: { some: {} } },
    }),
    prisma.treatmentSession.count({ where: { practitionerId: user.id } }),
    practitionerResults(user.id),
  ]);

  const active = episodes.filter((e) => e.status === "ACTIVE");
  const toDo = results.decisions.length + results.overdue.length;

  return (
    <>
      <h1>Tableau de bord</h1>

      <div className="stat-row">
        <div className="stat-tile">
          <div className="stat-value">{patientCount}</div>
          <div className="stat-label">Patients distincts</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">{sessionCount}</div>
          <div className="stat-label">Séances documentées</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">{active.length}</div>
          <div className="stat-label">Suivis actifs</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">{openAlerts.length}</div>
          <div className="stat-label">Nouvelles alertes</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">{toDo}</div>
          <div className="stat-label">Points à suivre</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">{episodes.length}</div>
          <div className="stat-label">Épisodes au total</div>
        </div>
      </div>

      {openAlerts.length > 0 && (
        <div className="card">
          <h2>Nouvelles alertes</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Sévérité</th>
                  <th>Épisode</th>
                </tr>
              </thead>
              <tbody>
                {openAlerts.map((a) => (
                  <tr key={a.id}>
                    <td>{a.createdAt.toLocaleDateString("fr-FR")}</td>
                    <td>{ALERT_TYPE_LABELS[a.type]}</td>
                    <td>
                      <span
                        className={`badge badge-${a.severity.toLowerCase()}`}
                      >
                        {SEVERITY_LABELS[a.severity]}
                      </span>
                    </td>
                    <td>
                      <Link href={`/praticien/episode/${a.episode.id}`}>
                        {INDICATION_LABELS[a.episode.mainIndication]}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            <Link href="/praticien/alertes">Voir toutes les alertes →</Link>
          </p>
        </div>
      )}

      {toDo > 0 && (
        <div className="card">
          <h2>À suivre</h2>
          <ul className="todo-list">
            {results.decisions.map((d) => (
              <li key={`decision-${d.episodeId}`}>
                <span>
                  <strong>{d.code}</strong> a répondu après la séance {d.session} : décidez de la
                  suite (arrêter, nouvelle séance ou reconsidérer l’indication).
                </span>
                <Link href={`/praticien/episode/${d.episodeId}`}>Décider</Link>
              </li>
            ))}
            {results.overdue.slice(0, 5).map((o) => (
              <li key={`${o.episodeId}-${o.task.kind}-${o.task.occurrence}`}>
                <span>
                  <strong>{o.code}</strong> n’a pas encore rempli : {taskLabel(o.task)}, attendu le{" "}
                  {o.dueAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}.
                </span>
                <Link href={`/praticien/episode/${o.episodeId}`}>Voir</Link>
              </li>
            ))}
          </ul>
          {results.overdue.length > 5 && (
            <p className="muted">
              Et {results.overdue.length - 5} autre(s) questionnaire(s) en attente dans la liste des
              suivis.
            </p>
          )}
        </div>
      )}

      {results.moments.length > 0 && (
        <div className="card">
          <div className="section-heading">
            <h2>Comment vont mes patients ?</h2>
            <Link href="/praticien/resultats" className="text-link">
              Tous mes résultats →
            </Link>
          </div>
          <OutcomeBars rows={results.moments} />
        </div>
      )}

      <div className="card">
        <h2>Mes suivis patients</h2>
        {episodes.length === 0 ? (
          <p className="muted">
            Aucun suivi pour le moment.{" "}
            <Link href="/praticien/nouveau">
              Créez votre premier suivi patient
            </Link>{" "}
            pour générer un lien / QR code à remettre au patient.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Créé le</th>
                  <th>Indication</th>
                  <th>Patient / séances</th>
                  <th>Réponses</th>
                  <th>Prochaine étape</th>
                  <th>Alertes</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {episodes.map((e) => {
                  const done = e.responses.map((r) => r.kind as string);
                  const order = ["T0", "D2", "D21"];
                  const tasks = e.formTasks.filter((t) => t.status !== "CANCELLED");
                  const nextTask = tasks
                    .filter((t) => t.status === "OPEN" || t.status === "SCHEDULED")
                    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];
                  return (
                    <tr key={e.id}>
                      <td>{e.createdAt.toLocaleDateString("fr-FR")}</td>
                      <td>
                        {INDICATION_LABELS[e.mainIndication] ??
                          e.mainIndication}
                      </td>
                      <td>
                        <Link
                          className="patient-code"
                          href={`/praticien/patient/${e.patientId}`}
                        >
                          {e.patient.code}
                        </Link>
                        <br />
                        <span className="muted">
                          {e._count.treatmentSessions} séance(s)
                        </span>
                      </td>
                      <td>
                        {e.enrolment ? (
                          <span className="muted">
                            Étude : {e.responses.length}/{tasks.length}
                          </span>
                        ) : order.map((k) => (
                          <span
                            key={k}
                            className={`badge ${done.includes(k) ? "badge-ok" : "badge-neutral"}`}
                            style={{ marginRight: 4 }}
                          >
                            {k}
                          </span>
                        ))}
                      </td>
                      <td className="muted">
                        {e.status === "COMPLETED"
                          ? "Terminé"
                          : nextTask
                            ? `${taskLabel(nextTask)} — dû le ${nextTask.dueAt.toLocaleDateString("fr-FR")}`
                            : "—"}
                      </td>
                      <td>
                        {e.alerts.length > 0 ? (
                          <span className="badge badge-high">
                            {e.alerts.length}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <Link href={`/praticien/episode/${e.id}`}>Détail</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
