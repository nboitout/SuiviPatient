import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePractitioner } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { INDICATION_LABELS, taskLabel } from "@/lib/episodes";
import { FORMS, type FieldDef, type FormDef } from "@/lib/questionnaires";
import { resolveTaskForm } from "@/lib/studies/forms";
import {
  AE_OUTCOME,
  AE_RELATEDNESS,
  AE_SEVERITY,
} from "@/lib/adverse-event-labels";
import {
  DATA_RETENTION,
  COURSE_END_REASONS,
  DEVIATION_LABELS,
  ENROLMENT_STATUS_LABELS,
  PHYSICIAN_CONFIRMATIONS,
  STUDY_INDICATION_LABELS,
  WITHDRAWAL_REASONS,
} from "@/lib/studies/pelvis-rop";
import {
  CORRECTABLE,
  CORRECTION_KINDS,
  displayValue,
  fieldLabel,
} from "@/lib/correction-fields";
import {
  ALERT_TYPE_LABELS,
  SEVERITY_LABELS,
  ALERT_STATUS_LABELS,
} from "@/lib/alerts";
import EvolutionChart from "@/components/EvolutionChart";
import AlertActions from "@/components/AlertActions";
import RegenerateLink from "@/components/RegenerateLink";
import TreatmentSessionHistory from "@/components/TreatmentSessionHistory";
import LinkEpisodePatientForm from "@/components/LinkEpisodePatientForm";
import StudyCourseEndForm from "@/components/StudyCourseEndForm";
import StudyWithdrawalForm from "@/components/StudyWithdrawalForm";
import { DURATIONS, MEDICAL_ASSESSMENTS } from "@/lib/registry";

// Fiche épisode (PRA-08, PRA-10) : chronologie, courbes d'évolution,
// réponses détaillées, alertes. Accès strictement limité au praticien
// propriétaire (PRA-07 / PRI-05) — tout accès est journalisé.

export default async function EpisodePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requirePractitioner();

  const episode = await prisma.episode.findUnique({
    where: { id },
    include: {
      patient: { select: { id: true, code: true } },
      treatmentSessions: {
        orderBy: [{ performedAt: "asc" }, { sessionIndex: "asc" }],
        include: { zones: { orderBy: { sequence: "asc" } } },
      },
      formTasks: { orderBy: { dueAt: "asc" } },
      responses: {
        orderBy: { submittedAt: "asc" },
        include: { scores: { orderBy: [{ instrumentCode: "asc" }, { scale: "asc" }] } },
      },
      enrolment: {
        include: {
          study: { select: { status: true } },
          deviations: { orderBy: { detectedAt: "asc" } },
        },
      },
      adverseEvents: { orderBy: { onsetDate: "asc" } },
      dataCorrections: {
        orderBy: { createdAt: "desc" },
        include: { user: { select: { fullName: true } } },
      },
      alerts: { orderBy: { createdAt: "desc" } },
      contact: true,
      consents: { orderBy: { grantedAt: "asc" } },
    },
  });

  if (!episode || episode.practitionerId !== user.id) {
    if (episode) {
      await logAudit(user.id, "VIEW_EPISODE", {
        objectId: id,
        outcome: "DENIED",
      });
    }
    notFound();
  }

  await logAudit(user.id, "VIEW_EPISODE", {
    objectType: "Episode",
    objectId: id,
  });
  const otherPatients = await prisma.patient.findMany({
    where: {
      practitionerId: user.id,
      id: { not: episode.patientId },
      episodes: { some: {} },
    },
    select: { id: true, code: true },
    orderBy: { createdAt: "desc" },
  });

  const enrolment = episode.enrolment;
  const writable =
    episode.status !== "REVOKED" &&
    !(
      enrolment &&
      (enrolment.study.status === "LOCKED" ||
        enrolment.status !== "ENROLLED" ||
        enrolment.courseEndedOn)
    );
  // Corrections tracées : étude non verrouillée, y compris après un retrait.
  const correctable = Boolean(enrolment && enrolment.study.status !== "LOCKED");
  const correctionBase = correctable ? `/praticien/episode/${id}/corriger` : undefined;
  const taskById = new Map(episode.formTasks.map((t) => [t.id, t]));
  // Affichage seulement : les libellés provisoires restent lisibles.
  function formFor(kind: string, formTaskId: string | null): FormDef | null {
    const task = formTaskId ? taskById.get(formTaskId) : undefined;
    if (!task) return FORMS[kind] ?? null;
    try {
      return resolveTaskForm(task, enrolment?.studyIndication ?? null, {
        allowPendingText: true,
      });
    } catch {
      return null;
    }
  }
  const responses = episode.responses.map((r) => {
    const task = r.formTaskId ? taskById.get(r.formTaskId) : undefined;
    return {
      id: r.id,
      kind: r.kind,
      title: task ? taskLabel(task) : taskLabel({ kind: r.kind }),
      submittedAt: r.submittedAt,
      form: formFor(r.kind, r.formTaskId),
      scores: r.scores,
      answers: JSON.parse(r.answers) as Record<string, unknown>,
    };
  });

  const scaleKeys = [
    { key: "symptom_intensity", label: "Symptôme principal", invert: false },
    { key: "daily_limitation", label: "Gêne quotidienne", invert: false },
    { key: "sleep", label: "Sommeil", invert: true },
    { key: "energy", label: "Énergie", invert: true },
    { key: "stress", label: "Stress", invert: false },
    { key: "digestive", label: "Confort digestif", invert: true },
  ];

  const chartData = responses
    .filter((r) => r.kind === "T0" || r.kind === "D21")
    .map((r) => {
      const point: Record<string, number | string | null> = {
        name: r.kind === "T0" ? "T0" : "J21",
      };
      for (const s of scaleKeys) {
        const v = Number(r.answers[s.key]);
        point[s.label] =
          Number.isNaN(v) ||
          r.answers[s.key] === undefined ||
          r.answers[s.key] === null ||
          r.answers[s.key] === ""
            ? null
            : v;
      }
      return point;
    });

  const CHANGE_LABELS: Record<string, string> = {
    beaucoup_mieux: "Beaucoup mieux",
    mieux: "Mieux",
    un_peu_mieux: "Un peu mieux",
    inchange: "Inchangé",
    un_peu_pire: "Un peu moins bien",
    pire: "Moins bien",
    beaucoup_pire: "Beaucoup moins bien",
  };

  function formatAnswer(field: FieldDef | undefined, value: unknown): string {
    if (value === null || value === undefined || value === "") return "—";
    if (Array.isArray(value)) {
      return value
        .map(
          (v) => field?.options?.find((o) => o.value === v)?.label ?? String(v),
        )
        .join(", ");
    }
    if (typeof value === "number")
      return field?.type === "numeric"
        ? `${value}${field.unit ? ` ${field.unit}` : ""}`
        : `${value}/10`;
    const s = String(value);
    return (
      field?.options?.find((o) => o.value === s)?.label ??
      CHANGE_LABELS[s] ??
      {
        oui: "Oui",
        non: "Non",
        na: "Non applicable",
        en_cours: "Toujours en cours",
      }[s] ??
      s
    );
  }

  return (
    <>
      <h1>
        Épisode —{" "}
        {INDICATION_LABELS[episode.mainIndication] ?? episode.mainIndication}
      </h1>
      <p className="muted">
        Début du suivi :{" "}
        {episode.startedAt.toLocaleDateString("fr-FR", { timeZone: "UTC" })}
        {episode.ropFocus ? ` · Focalisation : ${episode.ropFocus}` : ""}
        {episode.ageBand ? ` · ${episode.ageBand} ans` : ""}
        {episode.contact?.optedOutAt ? " · Rappels arrêtés par le patient" : ""}
        {" · Statut : "}
        {episode.status === "ACTIVE"
          ? "actif"
          : episode.status === "COMPLETED"
            ? "terminé"
            : "révoqué"}
      </p>
      <p className="patient-code">
        <Link href={`/praticien/patient/${episode.patientId}`}>
          Patient {episode.patient.code} — voir tout l’historique
        </Link>
      </p>
      {enrolment ? (
        <div className="card">
          <h2>Étude PELVIS-ROP</h2>
          <dl className="record-meta">
            <div>
              <dt>Identifiant d’étude</dt>
              <dd>
                <strong>{enrolment.subjectRef}</strong>
              </dd>
            </div>
            <div>
              <dt>Indication</dt>
              <dd>
                {STUDY_INDICATION_LABELS[enrolment.studyIndication] ??
                  enrolment.studyIndication}
              </dd>
            </div>
            <div>
              <dt>Statut</dt>
              <dd>
                {ENROLMENT_STATUS_LABELS[enrolment.status] ?? enrolment.status}
                {enrolment.status === "WITHDRAWN" && enrolment.withdrawnAt ? (
                  <>
                    {" "}
                    le{" "}
                    {enrolment.withdrawnAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}
                    {enrolment.withdrawalReason
                      ? ` · ${WITHDRAWAL_REASONS[enrolment.withdrawalReason as keyof typeof WITHDRAWAL_REASONS] ?? enrolment.withdrawalReason}`
                      : ""}
                    {enrolment.dataRetention === "ERASE" ? (
                      <span className="muted"> · {DATA_RETENTION.ERASE}</span>
                    ) : null}
                  </>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>Confirmation médicale</dt>
              <dd>
                {PHYSICIAN_CONFIRMATIONS[
                  enrolment.physicianConfirmation as keyof typeof PHYSICIAN_CONFIRMATIONS
                ] ?? enrolment.physicianConfirmation}
                {enrolment.physicianConfirmedOn
                  ? ` (${enrolment.physicianConfirmedOn.toLocaleDateString("fr-FR", { timeZone: "UTC" })})`
                  : ""}
                {correctionBase ? (
                  <>
                    {" "}
                    <Link
                      className="link-small"
                      href={`${correctionBase}?objet=STUDY_ENROLMENT&ref=${enrolment.id}`}
                    >
                      Corriger
                    </Link>
                  </>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>Inclusion</dt>
              <dd>{enrolment.enrolledAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</dd>
            </div>
            <div>
              <dt>Questionnaire initial</dt>
              <dd>
                {enrolment.baselineSubmittedAt
                  ? `rempli le ${enrolment.baselineSubmittedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`
                  : "pas encore rempli"}
              </dd>
            </div>
            <div>
              <dt>Première séance</dt>
              <dd>
                {enrolment.firstSessionOn
                  ? enrolment.firstSessionOn.toLocaleDateString("fr-FR", { timeZone: "UTC" })
                  : "à enregistrer après le questionnaire initial"}
              </dd>
            </div>
            {enrolment.courseEndedOn ? (
              <div>
                <dt>Fin de cure</dt>
                <dd>
                  {enrolment.courseEndedOn.toLocaleDateString("fr-FR", { timeZone: "UTC" })} ·{" "}
                  {COURSE_END_REASONS[
                    enrolment.courseEndReason as keyof typeof COURSE_END_REASONS
                  ] ?? enrolment.courseEndReason}
                </dd>
              </div>
            ) : null}
          </dl>
          <h3>Événements indésirables ({episode.adverseEvents.length})</h3>
          {episode.adverseEvents.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Début</th>
                    <th>Description</th>
                    <th>Intensité</th>
                    <th>Lien</th>
                    <th>Évolution</th>
                    {correctionBase ? <th></th> : null}
                  </tr>
                </thead>
                <tbody>
                  {episode.adverseEvents.map((ae) => (
                    <tr key={ae.id}>
                      <td>
                        {ae.onsetDate.toLocaleDateString("fr-FR", { timeZone: "UTC" })}
                        {ae.serious ? (
                          <span className="badge badge-high" style={{ marginLeft: 6 }}>
                            Grave
                          </span>
                        ) : null}
                      </td>
                      <td>{ae.description}</td>
                      <td>{AE_SEVERITY[ae.severity].split(" :")[0]}</td>
                      <td>{AE_RELATEDNESS[ae.relatedness]}</td>
                      <td>
                        {AE_OUTCOME[ae.outcome]}
                        {ae.resolvedOn
                          ? ` le ${ae.resolvedOn.toLocaleDateString("fr-FR", { timeZone: "UTC" })}`
                          : ""}
                      </td>
                      {correctionBase ? (
                        <td>
                          <Link
                            className="link-small"
                            href={`${correctionBase}?objet=ADVERSE_EVENT&ref=${ae.id}`}
                          >
                            Mettre à jour
                          </Link>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {enrolment.study.status !== "LOCKED" ? (
            <p>
              <Link className="btn btn-secondary" href={`/praticien/episode/${id}/evenement`}>
                Déclarer un événement indésirable
              </Link>
            </p>
          ) : null}
          {episode.dataCorrections.length > 0 ? (
            <details>
              <summary>Historique des corrections ({episode.dataCorrections.length})</summary>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Donnée</th>
                      <th>Avant</th>
                      <th>Après</th>
                      <th>Nature et motif</th>
                    </tr>
                  </thead>
                  <tbody>
                    {episode.dataCorrections.map((c) => (
                      <tr key={c.id}>
                        <td>
                          {c.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}
                          <br />
                          <span className="muted">{c.user.fullName}</span>
                        </td>
                        <td>
                          {CORRECTABLE[c.objectType as keyof typeof CORRECTABLE]?.label ?? c.objectType}{" "}
                          · {fieldLabel(c.objectType, c.field)}
                        </td>
                        <td>{displayValue(c.objectType, c.field, c.oldValue)}</td>
                        <td>{displayValue(c.objectType, c.field, c.newValue)}</td>
                        <td>
                          {CORRECTION_KINDS[c.kind as keyof typeof CORRECTION_KINDS] ?? c.kind}
                          <br />
                          <span className="muted">{c.reason}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
          {enrolment.firstSessionOn &&
          !enrolment.courseEndedOn &&
          enrolment.status !== "WITHDRAWN" &&
          enrolment.study.status !== "LOCKED" ? (
            <StudyCourseEndForm episodeId={id} />
          ) : null}
          {enrolment.status === "ENROLLED" && enrolment.study.status !== "LOCKED" ? (
            <StudyWithdrawalForm episodeId={id} />
          ) : null}
          {enrolment.deviations.length > 0 ? (
            <>
              <h3>Écarts au protocole consignés</h3>
              <ul>
                {enrolment.deviations.map((d) => (
                  <li key={d.id}>
                    {DEVIATION_LABELS[d.code] ?? d.code}
                    {d.detail ? ` (${d.detail})` : ""} —{" "}
                    {d.detectedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="card">
        <h2>Contexte initial consigné par le praticien</h2>
        <p className="muted">
          Ces observations sont distinctes des réponses saisies directement par
          le patient dans les questionnaires ci-dessous.
        </p>
        <dl className="record-meta">
          <div>
            <dt>Problème suivi</dt>
            <dd>{episode.presentingProblem ?? "Non documenté"}</dd>
          </div>
          <div>
            <dt>Ancienneté</dt>
            <dd>
              {DURATIONS[episode.symptomDuration as keyof typeof DURATIONS] ??
                "Non documentée"}
            </dd>
          </div>
          <div>
            <dt>Sévérité / gêne initiales</dt>
            <dd>
              {episode.baselineSeverity == null
                ? "—"
                : `${episode.baselineSeverity}/10`}{" "}
              /{" "}
              {episode.baselineImpact == null
                ? "—"
                : `${episode.baselineImpact}/10`}
            </dd>
          </div>
          <div>
            <dt>Évaluation médicale rapportée</dt>
            <dd>
              {MEDICAL_ASSESSMENTS[
                episode.medicalAssessment as keyof typeof MEDICAL_ASSESSMENTS
              ] ?? "Non documentée"}
            </dd>
          </div>
          <div>
            <dt>Traitements concomitants</dt>
            <dd>{episode.concurrentCare ?? "Non renseignés"}</dd>
          </div>
          <div>
            <dt>Attentes du patient</dt>
            <dd>{episode.patientExpectations ?? "Non renseignées"}</dd>
          </div>
        </dl>
      </div>
      <div className="action-row">
        <h2>Séances de cet épisode ({episode.treatmentSessions.length})</h2>
        {writable ? (
          <Link className="btn" href={`/praticien/episode/${id}/seance`}>
            Ajouter une séance
          </Link>
        ) : null}
      </div>
      <TreatmentSessionHistory
        sessions={episode.treatmentSessions}
        correctionBase={correctionBase}
      />

      <div className="card">
        <h2>Chronologie du suivi</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Questionnaire</th>
                <th>Échéance</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {episode.formTasks.map((t) => (
                <tr key={t.id}>
                  <td>{taskLabel(t)}</td>
                  <td>
                    {t.dueAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}
                    {t.closesAt ? (
                      <span className="muted">
                        {" "}
                        (jusqu’au{" "}
                        {t.closesAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })})
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {t.status === "COMPLETED" ? (
                      <span className="badge badge-ok">Complété</span>
                    ) : t.status === "OPEN" ? (
                      <span className="badge badge-primary">Ouvert</span>
                    ) : t.status === "EXPIRED" ? (
                      <span className="badge badge-medium">Non rempli</span>
                    ) : t.status === "CANCELLED" ? (
                      <span className="badge badge-neutral">Annulé</span>
                    ) : (
                      <span className="badge badge-neutral">Planifié</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <RegenerateLink episodeId={episode.id} />
      </div>

      {chartData.length > 0 && (
        <div className="card">
          <h2>Évolution des échelles (0-10)</h2>
          <p className="muted">
            Sommeil, énergie et confort digestif : plus haut = mieux. Symptôme,
            gêne et stress : plus bas = mieux.
          </p>
          <EvolutionChart
            data={chartData}
            series={scaleKeys.map((s) => s.label)}
          />
        </div>
      )}

      {episode.alerts.length > 0 && (
        <div className="card">
          <h2>Alertes</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Sévérité</th>
                  <th>Détail</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {episode.alerts.map((a) => (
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
                    <td>{a.detail}</td>
                    <td>
                      {["NEW", "ACKNOWLEDGED"].includes(a.status) ? (
                        <AlertActions alertId={a.id} current={a.status} />
                      ) : (
                        <span className="badge badge-neutral">
                          {ALERT_STATUS_LABELS[a.status]}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {responses.map((r) => {
        const form = r.form;
        if (!form) return null;
        const answerTable = (
          <div className="table-wrap">
            <table>
              <tbody>
                {form.fields
                  .filter((f) => r.answers[f.id] !== undefined)
                  .map((f) => (
                    <tr key={f.id}>
                      <td style={{ width: "55%" }}>
                        {f.section ? <span className="muted">{f.section} · </span> : null}
                        {f.label}
                      </td>
                      <td>
                        <strong>{formatAnswer(f, r.answers[f.id])}</strong>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        );
        return (
          <div className="card" key={r.id}>
            <h2>
              {r.title} — répondu le{" "}
              {r.submittedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}
            </h2>
            {r.scores.length > 0 ? (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Instrument</th>
                        <th>Score</th>
                        <th>Valeur</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.scores.map((s) => (
                        <tr key={s.id}>
                          <td>{s.instrumentCode}</td>
                          <td>{s.scale}</td>
                          <td>
                            {s.value === null
                              ? "non calculable"
                              : Math.round(s.value * 10) / 10}
                            {s.missingItems > 0 ? (
                              <span className="muted"> ({s.missingItems} item(s) manquant(s))</span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details>
                  <summary>Réponses détaillées</summary>
                  {answerTable}
                </details>
              </>
            ) : (
              answerTable
            )}
          </div>
        );
      })}

      {responses.length === 0 && (
        <div className="card">
          <p className="muted">Aucune réponse patient pour le moment.</p>
        </div>
      )}
      <LinkEpisodePatientForm episodeId={id} patients={otherPatients} />
    </>
  );
}
