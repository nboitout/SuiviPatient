// Tâches planifiées (POST /api/jobs/tick), appelées par n'importe quel
// planificateur : expiration des fenêtres de recueil, ouverture des
// questionnaires, rappels, clôture des suivis d'étude.
//
// Idempotent : un passage répété au même instant ne produit rien de plus.
import { randomBytes, createHash } from "crypto";
import { prisma } from "./db";
import { sendEmail } from "./notify";
import { currentOpenTask } from "./studies/schedule";
import { indicationDef } from "./studies/pelvis-rop";

const DAY = 86400000;
// Au plus deux rappels par questionnaire, un message par patient et par jour.
const MAX_REMINDERS_PER_TASK = 2;
const SECOND_REMINDER_AFTER_DUE_DAYS = 1;
const MIN_HOURS_BETWEEN_MESSAGES = 20;
const REMINDER_LINK_DAYS = 14;

export interface TickResult {
  now: string;
  expired: number;
  opened: number;
  alerts: number;
  reminders: number;
  reminderFailures: number;
  legacyReminders: number;
  closedEnrolments: number;
}

// Date simulée pour rejouer un calendrier, uniquement hors production.
export function jobsNow(): Date {
  const simulated = process.env.JOBS_NOW;
  if (simulated && process.env.NODE_ENV !== "production") {
    const date = new Date(simulated);
    if (Number.isFinite(date.getTime())) return date;
  }
  return new Date();
}

function baseUrl() {
  return process.env.APP_BASE_URL ?? "http://localhost:3000";
}

async function reminderLink(episodeId: string, now: Date, closesAt: Date | null) {
  const token = randomBytes(24).toString("base64url");
  const limit = new Date(now.getTime() + REMINDER_LINK_DAYS * DAY);
  await prisma.accessToken.create({
    data: {
      episodeId,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      purpose: "reminder",
      expiresAt: closesAt && closesAt < limit ? closesAt : limit,
    },
  });
  return `${baseUrl()}/s/${token}`;
}

function reminderText(link: string) {
  return [
    "Bonjour,",
    "",
    "Un questionnaire de votre suivi est disponible. Il ne prend que quelques minutes :",
    link,
    "",
    "Ce lien est personnel : ne le transférez pas.",
    `Pour ne plus recevoir de rappels : ${link}/stop`,
    "",
    "Ce message ne remplace pas un avis médical. En cas d’urgence, appelez le 15 ou le 112.",
  ].join("\n");
}

// Une étude verrouillée est figée : les tâches planifiées ne changent plus,
// pour que l'export reste identique à l'instantané du verrouillage.
const NOT_LOCKED = {
  episode: { NOT: { enrolment: { is: { study: { status: "LOCKED" as const } } } } },
};

async function expireTasks(now: Date) {
  const expiring = await prisma.formTask.findMany({
    where: {
      status: { in: ["SCHEDULED", "OPEN"] },
      closesAt: { lte: now },
      response: null,
      ...NOT_LOCKED,
    },
    include: { episode: { select: { enrolment: { select: { studyIndication: true } } } } },
  });
  if (expiring.length === 0) return { expired: 0, alerts: 0 };
  let alerts = 0;
  await prisma.$transaction(async (tx) => {
    await tx.formTask.updateMany({
      where: { id: { in: expiring.map((t) => t.id) }, status: { in: ["SCHEDULED", "OPEN"] } },
      data: { status: "EXPIRED" },
    });
    await tx.reminderTask.updateMany({
      where: { formTaskId: { in: expiring.map((t) => t.id) }, status: "SCHEDULED" },
      data: { status: "CANCELLED" },
    });
    // Critère principal manqué : le praticien est alerté pour relancer
    // le patient ou documenter la perte de vue.
    for (const task of expiring) {
      const indication = task.episode.enrolment?.studyIndication;
      const def = indication ? indicationDef(indication) : null;
      if (!def || def.primary.timepoint !== task.kind) continue;
      await tx.alert.create({
        data: {
          episodeId: task.episodeId,
          type: "INCOMPLETE_STUDY_TIMEPOINT",
          severity: "LOW",
          detail: "Questionnaire du critère principal non rempli dans sa fenêtre de recueil.",
        },
      });
      alerts += 1;
    }
  });
  return { expired: expiring.length, alerts };
}

async function openTasks(now: Date) {
  const result = await prisma.formTask.updateMany({
    where: {
      status: "SCHEDULED",
      openFrom: { lte: now },
      OR: [{ closesAt: null }, { closesAt: { gt: now } }],
      ...NOT_LOCKED,
    },
    data: { status: "OPEN" },
  });
  return result.count;
}

// Rappels des épisodes d'étude : un message groupé par patient.
async function studyReminders(now: Date) {
  const episodes = await prisma.episode.findMany({
    where: {
      status: "ACTIVE",
      linkExpiresAt: { gt: now },
      enrolment: { status: "ENROLLED", study: { status: { not: "LOCKED" } } },
      contact: { contactConsent: true, optedOutAt: null, email: { not: null } },
    },
    include: {
      contact: true,
      formTasks: { include: { reminders: { where: { status: "SENT" } } } },
      responses: { select: { formTaskId: true } },
      reminderTasks: { where: { status: "SENT" }, orderBy: { sentAt: "desc" }, take: 1 },
    },
  });
  let sent = 0;
  let failures = 0;
  for (const episode of episodes) {
    const last = episode.reminderTasks[0]?.sentAt;
    if (last && now.getTime() - last.getTime() < MIN_HOURS_BETWEEN_MESSAGES * 3600000) continue;
    const completed = episode.responses.map((r) => r.formTaskId).filter((id): id is string => !!id);
    const task = currentOpenTask(episode.formTasks, completed, now);
    if (!task) continue;
    const count = task.reminders.length;
    const due =
      count === 0 ||
      (count < MAX_REMINDERS_PER_TASK &&
        now.getTime() >= task.dueAt.getTime() + SECOND_REMINDER_AFTER_DUE_DAYS * DAY);
    if (!due) continue;
    try {
      const link = await reminderLink(episode.id, now, task.closesAt ?? null);
      await sendEmail({
        to: episode.contact!.email!,
        subject: "Votre suivi : un questionnaire est disponible",
        text: reminderText(link),
      });
      await prisma.reminderTask.create({
        data: {
          episodeId: episode.id,
          formTaskId: task.id,
          formKind: task.kind,
          channel: "email",
          dueAt: now,
          status: "SENT",
          sentAt: now,
        },
      });
      sent += 1;
    } catch (error) {
      failures += 1;
      await prisma.reminderTask.create({
        data: {
          episodeId: episode.id,
          formTaskId: task.id,
          formKind: task.kind,
          channel: "email",
          dueAt: now,
          status: "FAILED",
        },
      });
      console.error(`[jobs] rappel non envoyé (épisode ${episode.id}) :`, (error as Error).message);
    }
  }
  return { sent, failures };
}

// Rappels du suivi de routine (J2, J21) programmés à la soumission du T0.
async function legacyReminders(now: Date) {
  const due = await prisma.reminderTask.findMany({
    where: { status: "SCHEDULED", formTaskId: null, dueAt: { lte: now } },
    include: {
      episode: {
        include: {
          contact: true,
          formTasks: true,
          responses: { select: { formTaskId: true, kind: true } },
        },
      },
    },
  });
  let sent = 0;
  for (const reminder of due) {
    const episode = reminder.episode;
    const contact = episode.contact;
    const task = episode.formTasks.find((t) => t.kind === reminder.formKind);
    const answered = episode.responses.some((r) => r.kind === reminder.formKind);
    const usable =
      episode.status === "ACTIVE" &&
      episode.linkExpiresAt > now &&
      contact?.contactConsent &&
      !contact.optedOutAt &&
      contact.email &&
      task &&
      !answered &&
      (!task.closesAt || task.closesAt > now);
    if (!usable) {
      await prisma.reminderTask.update({
        where: { id: reminder.id },
        data: { status: contact?.optedOutAt ? "OPT_OUT" : "CANCELLED" },
      });
      continue;
    }
    try {
      const link = await reminderLink(episode.id, now, null);
      await sendEmail({
        to: contact!.email!,
        subject: "Votre suivi : un questionnaire est disponible",
        text: reminderText(link),
      });
      await prisma.reminderTask.update({
        where: { id: reminder.id },
        data: { status: "SENT", sentAt: now, formTaskId: task!.id },
      });
      sent += 1;
    } catch (error) {
      await prisma.reminderTask.update({ where: { id: reminder.id }, data: { status: "FAILED" } });
      console.error(`[jobs] rappel non envoyé (épisode ${episode.id}) :`, (error as Error).message);
    }
  }
  return sent;
}

// Fin de la fenêtre J180 : le suivi d'étude est clos.
async function closeEnrolments() {
  const enrolments = await prisma.studyEnrolment.findMany({
    where: {
      status: "ENROLLED",
      study: { status: { not: "LOCKED" } },
      episode: { formTasks: { some: { kind: "STUDY_D180", status: "EXPIRED" } } },
    },
    include: {
      episode: { select: { formTasks: { where: { kind: { in: ["STUDY_EOC", "STUDY_D90"] } } } } },
    },
  });
  for (const enrolment of enrolments) {
    const anyFollowUp = enrolment.episode.formTasks.some((t) => t.status === "COMPLETED");
    await prisma.$transaction([
      prisma.studyEnrolment.update({
        where: { id: enrolment.id },
        data: { status: anyFollowUp ? "COMPLETED" : "LOST_TO_FOLLOW_UP" },
      }),
      prisma.episode.update({
        where: { id: enrolment.episodeId },
        data: { status: "COMPLETED" },
      }),
    ]);
  }
  return enrolments.length;
}

export async function runTick(now: Date): Promise<TickResult> {
  const { expired, alerts } = await expireTasks(now);
  const opened = await openTasks(now);
  const { sent, failures } = await studyReminders(now);
  const legacy = await legacyReminders(now);
  const closedEnrolments = await closeEnrolments();
  return {
    now: now.toISOString(),
    expired,
    opened,
    alerts,
    reminders: sent,
    reminderFailures: failures,
    legacyReminders: legacy,
    closedEnrolments,
  };
}
