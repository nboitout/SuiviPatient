// Événements indésirables des épisodes d'étude : qualification par le
// praticien, signalement des événements graves à l'équipe de vigilance.
import { prisma } from "./db";
import { sendEmail } from "./notify";
import {
  choice,
  dateOnly,
  object,
  readJson,
  RegistryValidationError,
  text,
} from "./registry";
import { assertStudyWritable } from "./registry-records";
import {
  AE_ACTIONS,
  AE_OUTCOME,
  AE_RELATEDNESS,
  AE_SERIOUS_CRITERIA,
  AE_SEVERITY,
} from "./adverse-event-labels";

export * from "./adverse-event-labels";

export interface AdverseEventInput {
  onsetDate: Date;
  description: string;
  serious: boolean;
  seriousCriteria: string[];
  severity: keyof typeof AE_SEVERITY;
  relatedness: keyof typeof AE_RELATEDNESS;
  actionTaken: string;
  outcome: keyof typeof AE_OUTCOME;
  resolvedOn: Date | null;
  sessionId: string | null;
  alertId: string | null;
}

// Cohérence d'un événement, à la déclaration comme après une correction.
export function assertAdverseEventConsistent(event: {
  onsetDate: Date;
  resolvedOn: Date | null;
  outcome: string;
  serious: boolean;
  seriousCriteria: string[];
}) {
  const { onsetDate, resolvedOn, outcome } = event;
  if (resolvedOn && resolvedOn < onsetDate)
    throw new RegistryValidationError("La résolution ne peut pas précéder le début de l’événement.");
  if (resolvedOn && !["RECOVERED", "RECOVERED_WITH_SEQUELAE", "FATAL"].includes(outcome))
    throw new RegistryValidationError("Une date de résolution suppose un événement résolu.");
  if (outcome === "FATAL" && !(event.serious && event.seriousCriteria.includes("death")))
    throw new RegistryValidationError("Un décès est un événement grave (critère « Décès »).");
}

export function parseAdverseEvent(form: FormData): AdverseEventInput {
  const raw = object(readJson(form.get("adverseEvent"), "Événement indésirable"));
  const serious = raw.serious === true;
  const criteria = Array.isArray(raw.seriousCriteria) ? raw.seriousCriteria : [];
  if (criteria.length > 6 || !criteria.every((c) => Object.hasOwn(AE_SERIOUS_CRITERIA, String(c))))
    throw new RegistryValidationError("Critères de gravité : valeur invalide.");
  if (serious && criteria.length === 0)
    throw new RegistryValidationError(
      "Événement grave : cochez au moins un critère de gravité.",
    );
  const outcome = choice(raw.outcome, AE_OUTCOME, "Évolution") as AdverseEventInput["outcome"];
  const onsetDate = dateOnly(raw.onsetDate, "Date de début");
  const resolvedOn =
    raw.resolvedOn == null || raw.resolvedOn === ""
      ? null
      : dateOnly(raw.resolvedOn, "Date de résolution");
  assertAdverseEventConsistent({
    onsetDate,
    resolvedOn,
    outcome,
    serious,
    seriousCriteria: criteria.map(String),
  });
  return {
    onsetDate,
    description: text(raw.description, "Description", 1000, true)!,
    serious,
    seriousCriteria: serious ? criteria.map(String) : [],
    severity: choice(raw.severity, AE_SEVERITY, "Intensité") as AdverseEventInput["severity"],
    relatedness: choice(
      raw.relatedness,
      AE_RELATEDNESS,
      "Lien avec la séance",
    ) as AdverseEventInput["relatedness"],
    actionTaken: choice(raw.actionTaken, AE_ACTIONS, "Mesure prise")!,
    outcome,
    resolvedOn,
    sessionId: text(raw.sessionId, "Séance", 64),
    alertId: text(raw.alertId, "Alerte", 64),
  };
}

export async function recordAdverseEvent(
  practitionerId: string,
  episodeId: string,
  input: AdverseEventInput,
) {
  const event = await prisma.$transaction(async (tx) => {
    const episode = await tx.episode.findFirst({ where: { id: episodeId, practitionerId } });
    if (!episode) throw new RegistryValidationError("Épisode indisponible ou accès refusé.");
    const enrolment = await assertStudyWritable(tx, episodeId, { adverseEvent: true });
    if (!enrolment)
      throw new RegistryValidationError(
        "La déclaration d’événement indésirable concerne les épisodes de l’étude.",
      );
    if (input.sessionId) {
      const session = await tx.treatmentSession.findFirst({
        where: { id: input.sessionId, episodeId },
      });
      if (!session) throw new RegistryValidationError("Séance introuvable dans cet épisode.");
    }
    if (input.alertId) {
      const alert = await tx.alert.findFirst({
        where: { id: input.alertId, episodeId },
        include: { adverseEvent: { select: { id: true } } },
      });
      if (!alert) throw new RegistryValidationError("Alerte introuvable dans cet épisode.");
      if (alert.adverseEvent)
        throw new RegistryValidationError("Cette alerte a déjà été qualifiée.");
      if (alert.type === "INCOMPLETE_STUDY_TIMEPOINT")
        throw new RegistryValidationError(
          "Un questionnaire non rempli n’est pas un événement indésirable.",
        );
    }
    if (input.onsetDate < new Date(episode.startedAt.toISOString().slice(0, 10)))
      throw new RegistryValidationError("L’événement ne peut pas précéder le début de l’épisode.");
    const created = await tx.adverseEvent.create({
      data: { ...input, episodeId, recordedById: practitionerId },
    });
    if (input.alertId)
      await tx.alert.update({
        where: { id: input.alertId },
        data: { status: "ACKNOWLEDGED", reviewedAt: new Date(), reviewerId: practitionerId },
      });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: input.serious ? "RECORD_SERIOUS_ADVERSE_EVENT" : "RECORD_ADVERSE_EVENT",
        objectType: "AdverseEvent",
        objectId: created.id,
      },
    });
    return { ...created, subjectRef: enrolment.subjectRef };
  });
  if (event.serious) await notifyVigilance(event.subjectRef);
  return event;
}

// Message sans donnée de santé : l'équipe consulte le détail dans
// l'administration. Un échec d'envoi n'annule pas la déclaration ; le
// bandeau d'administration reste affiché jusqu'à la prise en compte.
export async function notifyVigilance(subjectRef: string, change: "new" | "update" = "new") {
  const to = process.env.VIGILANCE_EMAIL;
  if (!to) {
    console.warn("[vigilance] VIGILANCE_EMAIL non défini : notification non envoyée.");
    return false;
  }
  try {
    await sendEmail({
      to,
      subject:
        change === "new"
          ? "PELVIS-ROP : événement indésirable grave déclaré"
          : "PELVIS-ROP : événement indésirable grave mis à jour",
      text: [
        change === "new"
          ? `Un événement indésirable grave vient d’être déclaré pour le sujet ${subjectRef}.`
          : `Un événement indésirable grave du sujet ${subjectRef} vient d’être mis à jour.`,
        "",
        `Consultez le détail et confirmez sa prise en compte : ${process.env.APP_BASE_URL ?? "http://localhost:3000"}/admin/etudes/vigilance`,
      ].join("\n"),
    });
    return true;
  } catch (error) {
    console.error("[vigilance] notification non envoyée :", (error as Error).message);
    return false;
  }
}
