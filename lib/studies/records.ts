// Écritures de l'étude : investigateurs, pré-inclusion, inclusion, calendrier.
// Toutes les écritures passent par une transaction et sont journalisées.
import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { choice, RegistryValidationError } from "../registry";
import {
  COURSE_END_REASONS,
  PELVIS_ROP,
  STUDY_INDICATIONS,
  type StudyIndication,
} from "./pelvis-rop";
import type { EnrolmentInput, ScreeningInput } from "./enrolment";
import {
  cycleStarts,
  cycleTask,
  enrolmentTasks,
  followUpOutcome,
  postSessionTasks,
  treatmentTasks,
  type TaskSpec,
} from "./schedule";
import { civilDate } from "./time";

type Tx = Prisma.TransactionClient;

export async function findStudy(db: Tx | typeof prisma = prisma) {
  return db.study.findUnique({ where: { code: PELVIS_ROP.code } });
}

// Crée l'étude au premier passage dans l'administration ; la version du
// protocole suit la configuration tant que l'étude n'est pas verrouillée.
export async function ensureStudy() {
  const existing = await findStudy();
  if (!existing)
    return prisma.study.create({
      data: {
        code: PELVIS_ROP.code,
        title: PELVIS_ROP.title,
        protocolVersion: PELVIS_ROP.protocolVersion,
      },
    });
  if (existing.status !== "LOCKED" && existing.protocolVersion !== PELVIS_ROP.protocolVersion)
    return prisma.study.update({
      where: { id: existing.id },
      data: { protocolVersion: PELVIS_ROP.protocolVersion },
    });
  return existing;
}

export interface Investigation {
  studyId: string;
  status: string;
  protocolVersion: string;
  accepted: boolean;
  active: boolean;
}

// Statut d'investigateur d'un praticien (null s'il n'est pas déclaré).
export async function investigationFor(practitionerId: string): Promise<Investigation | null> {
  const study = await findStudy();
  if (!study) return null;
  const inv = await prisma.studyInvestigator.findUnique({
    where: { studyId_practitionerId: { studyId: study.id, practitionerId } },
  });
  if (!inv) return null;
  return {
    studyId: study.id,
    status: study.status,
    protocolVersion: study.protocolVersion,
    accepted: inv.protocolVersionAccepted === study.protocolVersion,
    active: inv.active,
  };
}

export async function requireInvestigator(tx: Tx, practitionerId: string) {
  const study = await findStudy(tx);
  const inv = study
    ? await tx.studyInvestigator.findUnique({
        where: { studyId_practitionerId: { studyId: study.id, practitionerId } },
      })
    : null;
  if (!study || !inv || !inv.active)
    throw new RegistryValidationError(
      "Vous n’êtes pas investigateur actif de l’étude PELVIS-ROP.",
    );
  if (study.status !== "RECRUITING")
    throw new RegistryValidationError("L’étude n’est pas ouverte aux inclusions.");
  if (inv.protocolVersionAccepted !== study.protocolVersion)
    throw new RegistryValidationError(
      "Acceptez d’abord la version en vigueur du protocole de l’étude (page Étude).",
    );
  return study;
}

export function newSubjectRef(): string {
  return `PR-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export function taskData(episodeId: string, spec: TaskSpec, now: Date) {
  return {
    episodeId,
    kind: spec.kind,
    occurrence: spec.occurrence,
    diaryType: spec.diaryType,
    diaryDay: spec.diaryDay,
    openFrom: spec.openFrom,
    dueAt: spec.dueAt,
    closesAt: spec.closesAt,
    status: spec.openFrom <= now ? ("OPEN" as const) : ("SCHEDULED" as const),
  };
}

export async function createEnrolment(
  tx: Tx,
  args: {
    studyId: string;
    episodeId: string;
    practitionerId: string;
    input: EnrolmentInput;
    ageBand: string | null;
    sex: string | null;
    now: Date;
  },
) {
  const { input, now } = args;
  const def = STUDY_INDICATIONS[input.studyIndication];
  if (def.sex && args.sex !== def.sex)
    throw new RegistryValidationError(
      `Cette indication de l’étude concerne uniquement les patient${def.sex === "F" ? "es" : "s"} de sexe ${def.sex === "F" ? "féminin" : "masculin"} : renseignez le sexe du patient.`,
    );
  const enrolment = await tx.studyEnrolment.create({
    data: {
      studyId: args.studyId,
      episodeId: args.episodeId,
      subjectRef: newSubjectRef(),
      studyIndication: input.studyIndication,
      protocolVersion: PELVIS_ROP.protocolVersion,
      eligibilityVersion: PELVIS_ROP.eligibilityVersion,
      eligibility: input.eligibility,
      physicianConfirmation: input.physicianConfirmation,
      physicianConfirmedOn: input.physicianConfirmedOn,
      consentAttestedAt: now,
      enrolledById: args.practitionerId,
      cycleAnchor: input.cycleAnchor,
      cycleLengthDays: input.cycleLengthDays,
    },
  });
  await tx.screeningLogEntry.create({
    data: {
      studyId: args.studyId,
      practitionerId: args.practitionerId,
      screenedOn: civilDate(now),
      studyIndication: input.studyIndication,
      outcome: "ENROLLED",
      ageBand: args.ageBand,
      sex: args.sex,
      enrolmentId: enrolment.id,
    },
  });
  await tx.formTask.createMany({
    data: enrolmentTasks(input.studyIndication, now).map((s) =>
      taskData(args.episodeId, s, now),
    ),
  });
  await tx.auditLog.create({
    data: {
      userId: args.practitionerId,
      action: "ENROL_STUDY",
      objectType: "StudyEnrolment",
      objectId: enrolment.id,
      detail: JSON.stringify({ indication: input.studyIndication }),
    },
  });
  return enrolment;
}

// Première séance d'un épisode d'étude : contrôle de la ligne de base,
// écarts au protocole et planification du suivi à partir du jour 0.
export async function startStudyTreatment(
  tx: Tx,
  args: {
    episodeId: string;
    sessionId: string;
    performedAt: Date;
    sessionStart: Date | null;
    baselineMissingAcknowledged: boolean;
    now: Date;
  },
) {
  const enrolment = await tx.studyEnrolment.findUnique({
    where: { episodeId: args.episodeId },
  });
  if (!enrolment || enrolment.firstSessionOn) return;
  const baseline = await tx.questionnaireResponse.findFirst({
    where: { episodeId: args.episodeId, kind: "STUDY_T0" },
  });
  const deviations: { code: string; detail?: string }[] = [];
  if (!baseline) {
    if (!args.baselineMissingAcknowledged)
      throw new RegistryValidationError(
        "Le questionnaire initial de l’étude n’a pas encore été rempli. Il doit l’être avant la première séance ; sinon, cochez l’écart au protocole pour enregistrer la séance.",
      );
    deviations.push({ code: "BASELINE_MISSING" });
  } else if (args.sessionStart && baseline.submittedAt > args.sessionStart) {
    deviations.push({ code: "BASELINE_AFTER_EXPOSURE" });
  }
  const enrolledOn = civilDate(enrolment.enrolledAt);
  const delay = Math.round((args.performedAt.getTime() - enrolledOn.getTime()) / 86400000);
  if (delay > PELVIS_ROP.maxDaysToFirstSession)
    deviations.push({ code: "FIRST_SESSION_LATE", detail: `${delay} jours` });

  // Les carnets de référence non remplis sont clos : ils ne seraient plus
  // antérieurs à l'exposition.
  const openBaselineDiaries = await tx.formTask.findMany({
    where: {
      episodeId: args.episodeId,
      kind: "DIARY",
      status: { in: ["OPEN", "SCHEDULED"] },
      response: null,
    },
  });
  if (openBaselineDiaries.length > 0) {
    deviations.push({ code: "BASELINE_DIARY_INCOMPLETE" });
    await tx.formTask.updateMany({
      where: { id: { in: openBaselineDiaries.map((t) => t.id) } },
      data: { status: "CANCELLED" },
    });
  }
  if (!baseline)
    await tx.formTask.updateMany({
      where: { episodeId: args.episodeId, kind: "STUDY_T0", status: { in: ["OPEN", "SCHEDULED"] } },
      data: { closesAt: null },
    });

  await tx.studyEnrolment.update({
    where: { id: enrolment.id },
    data: { firstSessionOn: args.performedAt },
  });
  if (deviations.length > 0)
    await tx.protocolDeviation.createMany({
      data: deviations.map((d) => ({
        enrolmentId: enrolment.id,
        sessionId: args.sessionId,
        code: d.code,
        detail: d.detail ?? null,
      })),
    });
  const indication = enrolment.studyIndication as StudyIndication;
  const cycle =
    enrolment.cycleAnchor && enrolment.cycleLengthDays
      ? { anchor: enrolment.cycleAnchor, lengthDays: enrolment.cycleLengthDays }
      : null;
  await tx.formTask.createMany({
    data: treatmentTasks(indication, args.performedAt, cycle).map((s) =>
      taskData(args.episodeId, s, args.now),
    ),
  });
}

// Après chaque séance d'étude : écart si elle sort du plan, puis point de
// décision et carnets. Ceux de la séance précédente restés sans réponse sont
// annulés : la réponse porterait sur deux séances à la fois.
export async function planPostSession(
  tx: Tx,
  args: {
    episodeId: string;
    session: { id: string; sessionIndex: number; performedAt: Date };
    now: Date;
  },
) {
  const enrolment = await tx.studyEnrolment.findUnique({ where: { episodeId: args.episodeId } });
  if (!enrolment) return;
  if (enrolment.courseEndedOn || enrolment.status !== "ENROLLED")
    throw new RegistryValidationError(
      "La cure de l’étude est terminée pour ce patient. Pour une séance hors étude, créez un nouvel épisode.",
    );
  const { id, sessionIndex, performedAt } = args.session;
  const previous = await tx.treatmentSession.findFirst({
    where: { episodeId: args.episodeId, sessionIndex: { lt: sessionIndex } },
    orderBy: { sessionIndex: "desc" },
  });
  const gap = previous
    ? Math.round((performedAt.getTime() - previous.performedAt.getTime()) / 86400000)
    : null;
  if (
    sessionIndex > PELVIS_ROP.maxSessions ||
    (gap !== null && gap < PELVIS_ROP.postSessionDay)
  )
    await tx.protocolDeviation.create({
      data: {
        enrolmentId: enrolment.id,
        sessionId: id,
        code: "SESSION_OUTSIDE_PLAN",
        detail: `séance ${sessionIndex}${gap === null ? "" : `, ${gap} j après la précédente`}`,
      },
    });
  const specs = postSessionTasks(
    enrolment.studyIndication as StudyIndication,
    performedAt,
    sessionIndex,
  );
  await tx.formTask.updateMany({
    where: {
      episodeId: args.episodeId,
      OR: [{ kind: "STUDY_POST" }, { kind: "DIARY", diaryType: "BLADDER" }],
      status: { in: ["OPEN", "SCHEDULED"] },
      response: null,
    },
    data: { status: "CANCELLED" },
  });
  await tx.formTask.createMany({
    data: specs.map((s) => taskData(args.episodeId, s, args.now)),
  });
}

export function parseCourseEnd(form: FormData) {
  return choice(
    form.get("reason"),
    COURSE_END_REASONS,
    "Décision",
  ) as keyof typeof COURSE_END_REASONS;
}

// Décision du point J3-J4 : pas de nouvelle séance. Le recueil déjà prévu
// (point en cours, premières règles) va à son terme.
export async function endStudyCourse(
  practitionerId: string,
  episodeId: string,
  reason: keyof typeof COURSE_END_REASONS,
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const enrolment = await tx.studyEnrolment.findFirst({
      where: { episodeId, episode: { practitionerId } },
      include: { study: { select: { status: true } } },
    });
    if (!enrolment) throw new RegistryValidationError("Épisode indisponible ou accès refusé.");
    if (enrolment.study.status === "LOCKED" || enrolment.status === "WITHDRAWN")
      throw new RegistryValidationError("Le recueil de l’étude est terminé pour ce patient.");
    if (!enrolment.firstSessionOn)
      throw new RegistryValidationError("Aucune séance n’est encore enregistrée.");
    if (enrolment.courseEndedOn)
      throw new RegistryValidationError("La décision est déjà enregistrée.");
    await tx.studyEnrolment.update({
      where: { id: enrolment.id },
      data: { courseEndedOn: civilDate(now), courseEndReason: reason },
    });
    if (enrolment.status === "ENROLLED") await closeFollowUpIfDone(tx, episodeId, now);
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "END_STUDY_COURSE",
        objectType: "StudyEnrolment",
        objectId: enrolment.id,
        detail: reason,
      },
    });
  });
}

// Clôt le suivi d'étude dès qu'aucun recueil n'est plus attendu.
export async function closeFollowUpIfDone(tx: Tx, episodeId: string, now: Date): Promise<boolean> {
  const episode = await tx.episode.findUniqueOrThrow({
    where: { id: episodeId },
    select: {
      linkExpiresAt: true,
      enrolment: { select: { courseEndedOn: true } },
      formTasks: { select: { kind: true, status: true } },
      _count: { select: { treatmentSessions: true } },
    },
  });
  const outcome = followUpOutcome(
    episode.formTasks,
    Boolean(episode.enrolment?.courseEndedOn) ||
      episode._count.treatmentSessions >= PELVIS_ROP.maxSessions ||
      episode.linkExpiresAt <= now,
  );
  if (!outcome) return false;
  await tx.studyEnrolment.update({ where: { episodeId }, data: { status: outcome } });
  await tx.episode.update({ where: { id: episodeId }, data: { status: "COMPLETED" } });
  return true;
}

// La patiente indique la date réelle de début des règles : les cycles
// suivants non encore remplis sont recalés sur cette date.
export async function reanchorCycles(
  tx: Tx,
  episodeId: string,
  occurrence: number,
  reportedStart: Date,
  now: Date,
) {
  const enrolment = await tx.studyEnrolment.findUnique({ where: { episodeId } });
  if (!enrolment?.cycleLengthDays) return;
  const length = enrolment.cycleLengthDays;
  const later = await tx.formTask.findMany({
    where: {
      episodeId,
      kind: "DIARY",
      diaryType: "CYCLE",
      occurrence: { gt: occurrence },
      status: { in: ["OPEN", "SCHEDULED"] },
      response: null,
    },
    orderBy: { occurrence: "asc" },
  });
  const starts = cycleStarts(reportedStart, length, new Date(reportedStart.getTime() + 86400000), later.length);
  for (const [i, task] of later.entries()) {
    const spec = cycleTask(starts[i], length, task.occurrence);
    await tx.formTask.update({
      where: { id: task.id },
      data: {
        openFrom: spec.openFrom,
        dueAt: spec.dueAt,
        closesAt: spec.closesAt,
        status: spec.openFrom <= now ? "OPEN" : "SCHEDULED",
      },
    });
  }
  await tx.studyEnrolment.update({
    where: { id: enrolment.id },
    data: { cycleAnchor: reportedStart },
  });
}

export async function recordScreening(practitionerId: string, input: ScreeningInput) {
  return prisma.$transaction(async (tx) => {
    const study = await requireInvestigator(tx, practitionerId);
    const entry = await tx.screeningLogEntry.create({
      data: { ...input, studyId: study.id, practitionerId },
    });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "RECORD_SCREENING",
        objectType: "ScreeningLogEntry",
        objectId: entry.id,
      },
    });
    return entry;
  });
}

export async function acceptStudyProtocol(practitionerId: string) {
  return prisma.$transaction(async (tx) => {
    const study = await findStudy(tx);
    if (!study) throw new RegistryValidationError("Étude introuvable.");
    const inv = await tx.studyInvestigator.findUnique({
      where: { studyId_practitionerId: { studyId: study.id, practitionerId } },
    });
    if (!inv || !inv.active)
      throw new RegistryValidationError("Vous n’êtes pas investigateur actif de l’étude.");
    await tx.studyInvestigator.update({
      where: { id: inv.id },
      data: { protocolVersionAccepted: study.protocolVersion, protocolAcceptedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "STUDY_PROTOCOL_ACCEPTED",
        objectType: "Study",
        objectId: study.id,
        detail: study.protocolVersion,
      },
    });
  });
}
