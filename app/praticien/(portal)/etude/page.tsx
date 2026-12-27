import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePractitioner } from "@/lib/auth";
import { taskLabel } from "@/lib/episodes";
import { investigationFor } from "@/lib/studies/records";
import {
  ENROLMENT_STATUS_LABELS,
  PELVIS_ROP,
  SCREENING_OUTCOME_LABELS,
  STUDY_INDICATION_LABELS,
  STUDY_STATUS_LABELS,
} from "@/lib/studies/pelvis-rop";
import { acceptStudyProtocolAction } from "@/app/praticien/study-actions";
import ScreeningLogForm from "@/components/ScreeningLogForm";

// Espace investigateur PELVIS-ROP : acceptation du protocole, journal de
// pré-inclusion et suivi des inclusions du praticien uniquement.

export default async function StudyPage() {
  const user = await requirePractitioner();
  const investigation = await investigationFor(user.id);

  if (!investigation?.active) {
    return (
      <>
        <h1>Étude PELVIS-ROP</h1>
        <div className="card">
          <p>
            Vous n’êtes pas déclaré(e) investigateur de l’étude. Les praticiens
            formés au protocole sont ajoutés par l’équipe de recherche.
          </p>
        </div>
      </>
    );
  }

  const [enrolments, screening] = await Promise.all([
    prisma.studyEnrolment.findMany({
      where: { studyId: investigation.studyId, episode: { practitionerId: user.id } },
      orderBy: { enrolledAt: "desc" },
      include: {
        episode: {
          select: {
            id: true,
            patient: { select: { code: true } },
            formTasks: true,
          },
        },
        _count: { select: { deviations: true } },
      },
    }),
    prisma.screeningLogEntry.groupBy({
      by: ["outcome"],
      where: { studyId: investigation.studyId, practitionerId: user.id },
      _count: { _all: true },
    }),
  ]);
  const screeningCounts = Object.fromEntries(
    screening.map((row) => [row.outcome, row._count._all]),
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <h1>Étude PELVIS-ROP</h1>
      <p className="muted" style={{ maxWidth: 680 }}>
        Registre prospectif des troubles fonctionnels pelviens suivis en
        réflexothérapie ROP. Statut de l’étude :{" "}
        <strong>{STUDY_STATUS_LABELS[investigation.status] ?? investigation.status}</strong> ·
        Protocole {investigation.protocolVersion}
      </p>

      {!investigation.accepted ? (
        <div className="card">
          <h2>Acceptation du protocole de l’étude</h2>
          <p>
            Avant toute inclusion, confirmez que vous appliquerez la version{" "}
            <strong>{investigation.protocolVersion}</strong> du protocole :
          </p>
          <ul>
            <li>vérifier chaque critère d’éligibilité et la confirmation médicale du diagnostic ;</li>
            <li>
              remettre la note d’information de l’étude et recueillir l’accord du patient
              avant l’inclusion ;
            </li>
            <li>
              laisser le patient remplir seul le questionnaire initial, avant la première
              séance, sans commenter ses réponses ;
            </li>
            <li>
              coder chaque séance avec le catalogue des territoires et la check-list de
              fidélité ;
            </li>
            <li>
              qualifier tout événement indésirable et signaler sans délai tout événement grave ;
            </li>
            <li>
              inscrire au journal de pré-inclusion chaque patient pré-sélectionné non inclus.
            </li>
          </ul>
          <form action={acceptStudyProtocolAction}>
            <button className="btn" type="submit">
              J’accepte le protocole {investigation.protocolVersion}
            </button>
          </form>
        </div>
      ) : null}

      <div className="card">
        <h2>Mes inclusions ({enrolments.length})</h2>
        {investigation.accepted && investigation.status === "RECRUITING" ? (
          <p>
            <Link className="btn" href="/praticien/nouveau">
              Inclure un patient
            </Link>
          </p>
        ) : null}
        {enrolments.length === 0 ? (
          <p className="muted">Aucune inclusion pour le moment.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Identifiant</th>
                  <th>Patient</th>
                  <th>Indication</th>
                  <th>Statut</th>
                  <th>Questionnaires</th>
                  <th>Prochaine étape</th>
                </tr>
              </thead>
              <tbody>
                {enrolments.map((e) => {
                  const tasks = e.episode.formTasks.filter((t) => t.status !== "CANCELLED");
                  const done = tasks.filter((t) => t.status === "COMPLETED").length;
                  const missed = tasks.filter((t) => t.status === "EXPIRED").length;
                  const next = tasks
                    .filter((t) => t.status === "OPEN" || t.status === "SCHEDULED")
                    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];
                  return (
                    <tr key={e.id}>
                      <td>
                        <strong>{e.subjectRef}</strong>
                      </td>
                      <td className="patient-code">
                        <Link href={`/praticien/episode/${e.episode.id}`}>
                          {e.episode.patient.code}
                        </Link>
                      </td>
                      <td>{STUDY_INDICATION_LABELS[e.studyIndication] ?? e.studyIndication}</td>
                      <td>
                        {ENROLMENT_STATUS_LABELS[e.status] ?? e.status}
                        {e._count.deviations > 0 ? (
                          <span className="badge badge-medium" style={{ marginLeft: 6 }}>
                            {e._count.deviations} écart(s)
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {done}/{tasks.length}
                        {missed > 0 ? (
                          <span className="muted"> · {missed} non rempli(s)</span>
                        ) : null}
                      </td>
                      <td>
                        {!e.firstSessionOn
                          ? e.baselineSubmittedAt
                            ? "Enregistrer la séance 1"
                            : "Attente du questionnaire initial"
                          : next
                            ? `${taskLabel(next)} — ${next.dueAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`
                            : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Journal de pré-inclusion</h2>
        <p className="muted">
          Inscrivez chaque patient pré-sélectionné pour l’étude qui n’est finalement
          pas inclus (non éligible, refus, non sollicité). Les inclusions sont
          enregistrées automatiquement. Aucune donnée identifiante n’est demandée.
          Ce journal alimente le diagramme de flux de la publication.
        </p>
        <p>
          {Object.entries(SCREENING_OUTCOME_LABELS)
            .map(([key, label]) => `${label} : ${screeningCounts[key] ?? 0}`)
            .join(" · ")}
        </p>
        {investigation.accepted && investigation.status === "RECRUITING" ? (
          <ScreeningLogForm today={today} />
        ) : (
          <p className="muted">
            Le journal est ouvert une fois le protocole accepté et les inclusions ouvertes.
          </p>
        )}
      </div>
      <p className="muted">Code de l’étude : {PELVIS_ROP.code}</p>
    </>
  );
}
