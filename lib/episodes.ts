import "server-only";
import { prisma } from "./db";
import { PELVIS_ROP } from "./studies/pelvis-rop";
import { hashToken } from "./tokens";

export { currentOpenTask, nextUpcomingTask } from "./studies/schedule";

const EPISODE_INCLUDE = {
  formTasks: { orderBy: { dueAt: "asc" as const } },
  consents: true,
  contact: true,
  responses: { select: { kind: true, formTaskId: true } },
  enrolment: { include: { study: { select: { status: true } } } },
};

// The main link, or a short-lived link sent in a reminder (hash only stored).
export async function findEpisodeByToken(token: string) {
  const tokenHash = hashToken(token);
  let episode = await prisma.episode.findUnique({
    where: { tokenHash },
    include: EPISODE_INCLUDE,
  });
  if (!episode) {
    const access = await prisma.accessToken.findUnique({ where: { tokenHash } });
    if (!access || access.expiresAt < new Date()) return null;
    episode = await prisma.episode.findUnique({
      where: { id: access.episodeId },
      include: EPISODE_INCLUDE,
    });
  }
  if (!episode) return null;
  if (episode.status === "REVOKED") return null;
  if (episode.linkExpiresAt < new Date()) return null;
  return episode;
}

// Après soumission du T0 : planifie D2 (48 h) et D21 (21 j) + rappels
// si le patient a consenti au contact (4.3, REM-01/02).
export async function scheduleFollowUps(episodeId: string, baselineDate: Date): Promise<void> {
  const d2Due = new Date(baselineDate.getTime() + 2 * 86400 * 1000);
  const d21Due = new Date(baselineDate.getTime() + 21 * 86400 * 1000);
  // ouverture : D2 dès 24 h, D21 dès 14 j (fenêtre d'intégration)
  const d2Open = new Date(baselineDate.getTime() + 1 * 86400 * 1000);
  const d21Open = new Date(baselineDate.getTime() + 14 * 86400 * 1000);

  await prisma.formTask.createMany({
    data: [
      { episodeId, kind: "D2", dueAt: d2Due, openFrom: d2Open, status: "SCHEDULED" },
      { episodeId, kind: "D21", dueAt: d21Due, openFrom: d21Open, status: "SCHEDULED" },
    ],
  });

  const contact = await prisma.patientContact.findUnique({ where: { episodeId } });
  if (contact?.contactConsent && !contact.optedOutAt && (contact.email || contact.phone)) {
    const channel = contact.email ? "email" : "sms";
    await prisma.reminderTask.createMany({
      data: [
        { episodeId, formKind: "D2", channel, dueAt: d2Due },
        { episodeId, formKind: "D21", channel, dueAt: d21Due },
      ],
    });
  }
}

export { INDICATION_LABELS } from "./labels";

export const FORM_KIND_LABELS: Record<string, string> = {
  T0: "Questionnaire initial (T0)",
  SAME_DAY: "Jour même",
  D2: "Suivi 48 h (J2)",
  D7: "Suivi J7",
  D21: "Bilan 3 semaines (J21)",
  STUDY_T0: "Questionnaire initial de l’étude",
  STUDY_S1: "Attentes après la séance 1",
  STUDY_POST: "Point 3 à 4 jours après la séance",
  STUDY_MAIN: `Bilan principal (J${PELVIS_ROP.mainDay})`,
  STUDY_FINAL: `Dernier bilan (J${PELVIS_ROP.finalDay})`,
  // Calendrier d'étude 0.1 (anciens suivis).
  STUDY_EOC: "Bilan de fin de cure",
  STUDY_D90: "Bilan à 3 mois",
  STUDY_D180: "Bilan à 6 mois",
  DIARY: "Carnet",
};

const DIARY_LABELS: Record<string, string> = {
  BLADDER: "Carnet mictionnel",
  STOOL: "Carnet des selles",
  CYCLE: "Carnet de cycle",
};

export function taskLabel(task: {
  kind: string;
  occurrence?: number;
  diaryType?: string | null;
  diaryDay?: number | null;
}): string {
  if (task.kind === "STUDY_POST")
    return `${FORM_KIND_LABELS.STUDY_POST} ${task.occurrence ?? 1}`;
  if (task.kind !== "DIARY") return FORM_KIND_LABELS[task.kind] ?? task.kind;
  const base = DIARY_LABELS[task.diaryType ?? ""] ?? "Carnet";
  if (task.diaryType === "BLADDER") return `${base}, jour ${task.diaryDay ?? 1}`;
  return `${base} n° ${task.occurrence ?? 1}`;
}
