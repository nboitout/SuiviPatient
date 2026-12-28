// Étude PELVIS-ROP fictive, pour montrer l'application sans patient réel.
//
//   npm run demo-study -- load     charge 4 praticiens et leurs patients fictifs,
//                                  dans l'étude et hors étude (suivi courant)
//   npm run demo-study -- reload   supprime puis recharge
//   npm run demo-study -- remove   supprime tout ce que « load » a créé
//
// Les données passent par les fonctions de l'application (inclusion, séances,
// scores, alertes, retraits), à des dates simulées. Les évolutions sont fixées
// ici à la main : elles montrent des écrans, pas un effet de la méthode.
// Refusé si l'étude contient déjà une inclusion qui n'est pas de démonstration.

import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import type { Prisma, StudyStatus } from "@prisma/client";
import { prisma } from "../lib/db";
import { recordAdverseEvent, type AdverseEventInput } from "../lib/adverse-events";
import { evaluate } from "../lib/alerts";
import { applyCorrection } from "../lib/corrections";
import { DEMO_DOMAIN as DOMAIN, DEMO_SUBJECT_PREFIX, DEMO_USERS } from "../lib/demo";
import {
  keepVisibleAnswers,
  FORMS,
  QUESTIONNAIRE_VERSION,
  validateAnswers,
  type Answers,
  type FieldDef,
} from "../lib/questionnaires";
import { parseEpisode, parseSession } from "../lib/registry";
import {
  createCareEpisode,
  recordTreatmentSession,
  savePractitionerProfile,
} from "../lib/registry-records";
import { STUDY_CONSENT } from "../lib/studies/consent-texts";
import { parseEnrolment } from "../lib/studies/enrolment";
import { resolveTaskForm, scoreAnswers } from "../lib/studies/forms";
import {
  eligibilityItems,
  FIDELITY_CHECKLIST,
  isPrimaryTask,
  PELVIS_ROP,
  type StudyIndication,
} from "../lib/studies/pelvis-rop";
import {
  acceptStudyProtocol,
  ensureStudy,
  closeFollowUpIfDone,
  endStudyCourse,
  recordScreening,
  reanchorCycles,
} from "../lib/studies/records";
import { addDays, civilDate, daysSinceLastSession } from "../lib/studies/time";
import { withdrawFromStudy } from "../lib/studies/withdrawal";
import { ensureCatalogue } from "../prisma/catalogue";

const LOADED = "DEMO_STUDY_LOADED";
interface LoadedDetail {
  activatedCatalogue: string | null;
  // Présent seulement si le chargement a été coupé pendant que l'étude était
  // ouverte : statut à lui rendre.
  studyStatus?: StudyStatus;
}

// ---------- Horloge simulée ----------

const RealDate = Date;
let simulated: number | null = null;
globalThis.Date = class extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(simulated ?? RealDate.now());
    else super(...(args as [number]));
  }
  static now() {
    return simulated ?? RealDate.now();
  }
} as DateConstructor;

const realNow = new RealDate(RealDate.now());
async function at<T>(when: Date, run: () => Promise<T>): Promise<T> {
  simulated = when.getTime();
  try {
    return await run();
  } finally {
    simulated = null;
  }
}

// ---------- Aléa reproductible ----------

let state = 20270106;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a: number, b: number) => a + random() * (b - a);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const iso = (d: Date) => d.toISOString().slice(0, 10);

// ---------- Réponses fictives ----------

// `level` : 0 = aucune gêne, 1 = gêne maximale. `change` : évolution depuis
// l'inclusion (négatif = mieux).
interface Condition {
  level: number;
  general: number;
  change: number;
}

const HIGH_IS_GOOD = new Set(["PSS10.q4", "PSS10.q5", "PSS10.q7", "PSS10.q8"]);
const GENERAL = /^(OFF_TARGET|PSS10|EQ5D5L)\./;

function answerFor(field: FieldDef, c: Condition, periodStart: Date | null): Answers[string] {
  const noisy = clamp((GENERAL.test(field.id) ? c.general : c.level) + between(-0.1, 0.1));
  switch (field.id) {
    case "safety_screen":
      return ["aucun"];
    case "PGIC.q1":
      return String(clamp(Math.round(4 + c.change * 7 + between(-0.4, 0.4)), 1, 7));
    case "EQ5D5L.vas":
      return Math.round(95 - noisy * 50);
    case "STOOL_DIARY.sbm":
      return Math.round(7 - noisy * 6);
    case "STOOL_DIARY.csbm":
      return Math.round((7 - noisy * 6) * (1 - noisy));
    case "STOOL_DIARY.bristol":
      return String(noisy > 0.65 ? 1 : noisy > 0.4 ? 2 : noisy > 0.2 ? 3 : 4);
    case "BLADDER_DIARY.day_voids":
      return Math.round(6 + noisy * 9);
    case "BLADDER_DIARY.night_voids":
      return Math.round(noisy * 4);
    case "BLADDER_DIARY.urgency":
      return Math.round(noisy * 9);
    case "BLADDER_DIARY.urge_leaks":
    case "BLADDER_DIARY.pads":
      return Math.round(noisy * 3);
    case "CYCLE_DIARY.period_start":
      return iso(periodStart!);
  }
  if (field.type === "scale010") return Math.round(noisy * 10);
  if (field.type === "numeric") return Math.round(noisy * Math.min(field.max ?? 5, 5));
  if (field.type === "multi") return noisy > 0.3 ? ["a", "b"] : ["a"];
  const values = field.options!.map((o) => Number(o.value)).sort((a, b) => a - b);
  const level = field.id.startsWith("CEQ.") ? between(0.4, 0.9) : noisy;
  const position = Math.round(level * (values.length - 1));
  return String(values[HIGH_IS_GOOD.has(field.id) ? values.length - 1 - position : position]);
}

type Reaction = "none" | "short" | "over72h";

function postAnswers(c: Condition, reaction: Reaction): Answers {
  return {
    "MAIN_SYMPTOM.intensity": Math.round(clamp(c.level + between(-0.05, 0.05)) * 10),
    "MAIN_SYMPTOM.limitation": Math.round(clamp(c.level + between(-0.1, 0.05)) * 10),
    symptom_change:
      c.change < -0.3
        ? "mieux"
        : c.change < -0.05
          ? "un_peu_mieux"
          : c.change > 0.05
            ? "un_peu_pire"
            : "inchange",
    usual_function: c.change < -0.3 ? "oui" : c.change < -0.1 ? "en_partie" : "non",
    reactions: reaction === "none" ? ["aucune"] : ["fatigue", "courbatures"],
    ...(reaction === "none"
      ? {}
      : {
          reaction_intensity: reaction === "short" ? 3 : 6,
          reaction_over_72h: reaction === "short" ? "non" : "oui",
        }),
    medical_advice_needed: "non",
  };
}

// Même enregistrement que la route patient (app/api/patient/submit), avec les
// libellés provisoires des questionnaires.
async function submit(taskId: string, condition: Condition, reaction: Reaction, when: Date) {
  const task = await prisma.formTask.findUniqueOrThrow({
    where: { id: taskId },
    include: { episode: { include: { enrolment: true, treatmentSessions: true } } },
  });
  const enrolment = task.episode.enrolment!;
  const form = resolveTaskForm(task, enrolment.studyIndication, { allowPendingText: true });
  const periodStart = task.diaryType === "CYCLE" ? addDays(task.openFrom, -2) : null;
  const answers = keepVisibleAnswers(
    form,
    task.kind === "STUDY_POST"
      ? postAnswers(condition, reaction)
      : Object.fromEntries(form.fields.map((f) => [f.id, answerFor(f, condition, periodStart)])),
  );
  const invalid = await at(when, async () => validateAnswers(form, answers));
  if (invalid.length > 0)
    throw new Error(`Réponses fictives invalides (${task.kind}) : ${invalid.join(", ")}`);
  const alerts = evaluate(task.kind, answers, {
    daysSinceSession: daysSinceLastSession(
      task.episode.treatmentSessions.map((s) => s.performedAt),
      when,
    ),
  });
  await prisma.$transaction(async (tx) => {
    const response = await tx.questionnaireResponse.create({
      data: {
        episodeId: task.episodeId,
        formTaskId: task.id,
        kind: task.kind,
        questionnaireVersion: form.version ?? "v1.0",
        answers: JSON.stringify(answers),
        submittedAt: when,
      },
    });
    await tx.instrumentScore.createMany({
      data: scoreAnswers(form, answers).map((s) => ({
        ...s,
        responseId: response.id,
        computedAt: when,
      })),
    });
    await tx.formTask.update({ where: { id: task.id }, data: { status: "COMPLETED" } });
    await tx.alert.createMany({
      data: alerts.map((a) => ({
        episodeId: task.episodeId,
        type: a.type,
        severity: a.severity,
        detail: a.detail,
        createdAt: when,
      })),
    });
    if (task.kind === "STUDY_T0")
      await tx.studyEnrolment.update({
        where: { id: enrolment.id },
        data: { baselineSubmittedAt: when },
      });
    if (periodStart)
      await reanchorCycles(tx, task.episodeId, task.occurrence, periodStart, when);
    await closeFollowUpIfDone(tx, task.episodeId, when);
  });
}

// ---------- Scénarios ----------

// Variation de la gêne à J3-J4 après la dernière séance.
const EVOLUTION = { better: -0.38, slight: -0.12, same: 0, worse: 0.16 };

interface Scenario {
  indication: StudyIndication;
  // Jours écoulés depuis l'inclusion.
  ago: number;
  evolution: keyof typeof EVOLUTION;
  reaction?: Reaction;
  // Ne remplit pas le point J3-J4 de la dernière séance.
  missesLast?: boolean;
  // Ne répond plus après la première séance.
  silent?: boolean;
  baselineMissing?: boolean;
  fidelityGap?: string;
  withdraw?: { afterDays: number; reason: "patient" | "perdu_de_vue"; data: "KEEP" | "ERASE" };
  event?: "mild" | "reaction" | "serious";
  correction?: boolean;
}

const OAB = "OAB" as const;
const CON = "FUNCTIONAL_CONSTIPATION" as const;
const DYS = "PRIMARY_DYSMENORRHOEA" as const;
const MEN = "MALE_LUTS_CPPS" as const;

const SCENARIOS: Scenario[] = [
  { indication: OAB, ago: 238, evolution: "better" },
  { indication: OAB, ago: 226, evolution: "same", correction: true },
  { indication: OAB, ago: 214, evolution: "slight", silent: true },
  { indication: OAB, ago: 171, evolution: "better", event: "mild" },
  { indication: OAB, ago: 140, evolution: "worse" },
  { indication: OAB, ago: 128, evolution: "slight" },
  { indication: OAB, ago: 96, evolution: "better", fidelityGap: "core_zones" },
  { indication: OAB, ago: 75, evolution: "same", missesLast: true },
  { indication: OAB, ago: 38, evolution: "slight" },
  { indication: OAB, ago: 16, evolution: "same" },
  { indication: OAB, ago: 3, evolution: "same" },
  { indication: CON, ago: 232, evolution: "slight" },
  { indication: CON, ago: 219, evolution: "better", reaction: "over72h", event: "reaction" },
  { indication: CON, ago: 183, evolution: "same" },
  {
    indication: CON,
    ago: 150,
    evolution: "same",
    withdraw: { afterDays: 9, reason: "patient", data: "KEEP" },
  },
  { indication: CON, ago: 117, evolution: "better" },
  { indication: CON, ago: 88, evolution: "worse", event: "serious" },
  { indication: CON, ago: 66, evolution: "slight", baselineMissing: true },
  { indication: CON, ago: 33, evolution: "same" },
  { indication: CON, ago: 9, evolution: "same" },
  { indication: DYS, ago: 229, evolution: "better" },
  { indication: DYS, ago: 207, evolution: "same" },
  { indication: DYS, ago: 156, evolution: "slight", fidelityGap: "no_cointervention" },
  {
    indication: DYS,
    ago: 122,
    evolution: "same",
    withdraw: { afterDays: 10, reason: "patient", data: "ERASE" },
  },
  { indication: DYS, ago: 91, evolution: "better" },
  { indication: DYS, ago: 48, evolution: "slight" },
  { indication: DYS, ago: 20, evolution: "same" },
  { indication: MEN, ago: 222, evolution: "slight" },
  { indication: MEN, ago: 164, evolution: "same" },
  { indication: MEN, ago: 109, evolution: "better", reaction: "short" },
  { indication: MEN, ago: 70, evolution: "same", missesLast: true },
  { indication: MEN, ago: 27, evolution: "slight" },
];

const AGES: Record<StudyIndication, string[]> = {
  OAB: ["46-60", "61-75", "31-45"],
  FUNCTIONAL_CONSTIPATION: ["31-45", "46-60", "61-75"],
  PRIMARY_DYSMENORRHOEA: ["18-30", "31-45"],
  MALE_LUTS_CPPS: ["46-60", "61-75"],
};

function zones(indication: StudyIndication) {
  const target = indication === "FUNCTIONAL_CONSTIPATION" ? "TIB_PLANT_LAT" : "TIB_CALC";
  const zone = (territoryCode: string, protocolLevel: string, zoneRole: string, site = "podal") => ({
    site,
    zoneLabel: "Zone fictive",
    side: site === "podal" ? "bilateral" : "median",
    technique: "Pression progressive (démonstration)",
    intensity: "moderee",
    territoryCode,
    protocolLevel,
    zoneRole,
    forceBand: random() < 0.7 ? "MODERATE" : "LIGHT",
    durationSeconds: 60 * Math.round(between(2, 5)),
  });
  return [
    zone("OCC_GREATER", "L1", "CORE", "occipital"),
    zone("TIB_PLANT_MED", "L3", "CORE"),
    zone(target, "L3", "CORE"),
    ...(random() < 0.4 ? [zone("SURAL_LAT", "L4", "FLEXIBLE")] : []),
    ...(random() < 0.25 ? [zone("SAPH_MED", "L3", "CONTROL")] : []),
  ];
}

async function enrol(s: Scenario, index: number, practitionerId: string, when: Date) {
  const isF = s.indication === DYS || (s.indication !== MEN && index % 3 !== 0);
  const form = new FormData();
  for (const [key, value] of Object.entries({
    mainIndication: "pelvien_urogenital",
    presentingProblem: "Cas fictif de démonstration",
    symptomDuration: "gt12m",
    medicalAssessment: "suivi",
    contextConsent: "on",
    ageBand: AGES[s.indication][index % AGES[s.indication].length],
    sex: isF ? "F" : "M",
    studyEnrol: "on",
    enrolment: JSON.stringify({
      studyIndication: s.indication,
      eligibility: Object.fromEntries(eligibilityItems(s.indication).map((i) => [i.id, i.expected])),
      physicianConfirmation: index % 4 === 0 ? "REPORTED" : "DOCUMENT",
      physicianConfirmedOn: iso(addDays(when, -12)),
      consentAttested: true,
      ...(s.indication === DYS
        ? { cycleAnchor: iso(addDays(when, -10)), cycleLengthDays: 27 + (index % 4) }
        : {}),
    }),
  }))
    form.set(key, value);

  const { episode } = await at(when, () =>
    createCareEpisode(practitionerId, parseEpisode(form), parseEnrolment(form)),
  );
  const number = String(index + 1).padStart(3, "0");
  await prisma.patient.update({
    where: { id: episode.patientId },
    data: { code: `DEMO-${number}`, createdAt: when },
  });
  await prisma.episode.update({ where: { id: episode.id }, data: { createdAt: when } });
  await prisma.studyEnrolment.update({
    where: { episodeId: episode.id },
    data: { enrolledAt: when, subjectRef: `${DEMO_SUBJECT_PREFIX}${number}` },
  });
  await prisma.consentRecord.createMany({
    data: (
      [
        ["OUTCOMES_MONITORING", "v1.0"],
        ["AGGREGATED_RESEARCH", "v1.0"],
        ["STUDY_PARTICIPATION", STUDY_CONSENT.version],
      ] as const
    ).map(([type, version]) => ({
      episodeId: episode.id,
      type,
      version,
      granted: true,
      grantedAt: when,
    })),
  });
  return episode.id;
}

async function followPatient(s: Scenario, index: number, practitionerId: string) {
  // Inclusion à 10 h UTC, un jour ouvré.
  let start = addDays(civilDate(realNow), -s.ago);
  while ([0, 6].includes(start.getUTCDay())) start = addDays(start, -1);
  start = new Date(start.getTime() + 10 * 3600_000);
  const baseline: Condition = {
    level: between(0.55, 0.78),
    general: between(0.25, 0.45),
    change: 0,
  };
  const episodeId = await enrol(s, index, practitionerId, start);
  const past = (d: Date) => d < realNow;

  // Une ou deux séances si l'amélioration suffit, trois sinon.
  const sessionDays = s.evolution !== "better" ? [0, 5, 10] : index % 5 === 0 ? [0] : [0, 5];
  // État du patient n jours après la première séance.
  const condition = (day: number): Condition => {
    const course = clamp(day / (sessionDays.at(-1)! + PELVIS_ROP.postSessionDay));
    const change = EVOLUTION[s.evolution] * course;
    return {
      level: clamp(baseline.level + change),
      general: clamp(baseline.general + change * 0.15),
      change,
    };
  };
  const tasks = () => prisma.formTask.findMany({ where: { episodeId }, orderBy: { openFrom: "asc" } });

  for (const task of await tasks()) {
    if (s.baselineMissing && task.kind === "STUDY_T0") continue;
    const when = new Date(task.openFrom.getTime() + between(4, 20) * 3600_000);
    if (past(when)) await submit(task.id, baseline, "none", when);
  }

  const day0 = addDays(civilDate(start), 7);
  const withdrawalAt = s.withdraw ? addDays(day0, s.withdraw.afterDays) : null;
  const sessions: string[] = [];
  const seen = new Set<string>();
  const answer = async (task: Awaited<ReturnType<typeof tasks>>[number]) => {
    seen.add(task.id);
    const isPost = task.kind === "STUDY_POST";
    if (task.kind === "STUDY_T0") return;
    if (s.silent && task.kind !== "STUDY_S1") return;
    if (s.missesLast && isPost && task.occurrence === sessionDays.length) return;
    if (task.kind === "DIARY" && random() < 0.12) return;
    const reaction =
      isPost && task.occurrence > 1
        ? "none"
        : (s.reaction ?? (random() < 0.25 ? "short" : "none"));
    // Une réaction de plus de 72 h ne peut être déclarée qu'au 4e jour.
    const base =
      isPost && reaction === "over72h"
        ? addDays(day0, 4)
        : isPost || task.kind === "DIARY" || task.kind === "STUDY_S1"
          ? task.openFrom
          : task.dueAt;
    let when = new Date(base.getTime() + between(17, 21) * 3600_000);
    if (task.closesAt && when >= task.closesAt) when = new Date(task.closesAt.getTime() - 3600_000);
    if (!past(when) || (withdrawalAt && when > withdrawalAt)) return;
    await submit(task.id, condition((when.getTime() - day0.getTime()) / 86400_000), reaction, when);
  };
  for (const [i, offset] of sessionDays.entries()) {
    const date = addDays(day0, offset);
    const recorded = new Date(date.getTime() + 15 * 3600_000);
    if (!past(recorded) || (withdrawalAt && recorded > withdrawalAt)) break;
    // Le point de décision précède la séance suivante.
    const check = (await tasks()).find((t) => t.kind === "STUDY_POST" && t.occurrence === i);
    if (check) await answer(check);
    const { session } = await at(recorded, () =>
      recordTreatmentSession(
        practitionerId,
        episodeId,
        parseSession(
          {
            sessionIndex: i + 1,
            performedAt: iso(date),
            startTime: "14:30",
            protocolVersion: PELVIS_ROP.protocolVersion,
            durationMinutes: 45,
            baselineMissingAck: Boolean(s.baselineMissing),
            fidelity: Object.fromEntries(
              FIDELITY_CHECKLIST.map((item) => [
                item.id,
                (i === 1 && item.id === s.fidelityGap) ||
                (item.id === "duration_range" && random() < 0.1)
                  ? "non"
                  : "oui",
              ]),
            ),
            zones: zones(s.indication),
          },
          { study: true },
        ),
      ),
    );
    sessions.push(session.id);
    await prisma.treatmentSession.update({ where: { id: session.id }, data: { recordedAt: recorded } });
    await prisma.protocolDeviation.updateMany({
      where: { sessionId: session.id },
      data: { detectedAt: recorded },
    });
  }

  // Suivi : les dates des carnets de cycle peuvent bouger, donc relues à chaque pas.
  while (sessions.length > 0) {
    const task = (await tasks()).find(
      (t) => !seen.has(t.id) && ["OPEN", "SCHEDULED"].includes(t.status),
    );
    if (!task) break;
    await answer(task);
  }

  // Décision de fin de cure, au point qui suit la dernière séance.
  const endedAt = new Date(addDays(day0, sessionDays.at(-1)! + 4).getTime() + 12 * 3600_000);
  if (!s.silent && !s.withdraw && sessions.length === sessionDays.length && past(endedAt))
    await at(endedAt, () =>
      endStudyCourse(
        practitionerId,
        episodeId,
        s.evolution === "better" ? "GOAL_REACHED" : s.evolution === "slight" ? "INCOMPLETE" : "RECONSIDER",
      ),
    );
  if (s.event && sessions.length > 0) await adverseEvent(s, episodeId, practitionerId, day0, sessions);
  if (s.correction)
    await correction(practitionerId, episodeId, sessions[1], new Date(addDays(day0, 9).getTime()));
  if (s.withdraw && withdrawalAt && past(withdrawalAt))
    await at(withdrawalAt, () =>
      withdrawFromStudy(practitionerId, episodeId, {
        reason: s.withdraw!.reason,
        dataRetention: s.withdraw!.data,
      }),
    );
  await closeWindows(episodeId, s.indication);
}

async function adverseEvent(
  s: Scenario,
  episodeId: string,
  practitionerId: string,
  day0: Date,
  sessions: string[],
) {
  const alert = await prisma.alert.findFirst({ where: { episodeId, type: "REACTION_OVER_72H" } });
  const offset = s.event === "serious" ? 12 : s.event === "reaction" ? 1 : 8;
  const input: AdverseEventInput = {
    onsetDate: addDays(day0, offset),
    description:
      s.event === "serious"
        ? "Cas fictif : hospitalisation de 2 jours pour une appendicite."
        : "Cas fictif : fatigue et sensibilité de la plante des pieds.",
    serious: s.event === "serious",
    seriousCriteria: s.event === "serious" ? ["hospitalisation"] : [],
    severity: s.event === "serious" ? "SEVERE" : "MILD",
    relatedness:
      s.event === "serious" ? "NOT_RELATED" : s.event === "reaction" ? "PROBABLE" : "POSSIBLE",
    actionTaken: s.event === "serious" ? "treatment_paused" : "none",
    outcome: "RECOVERED",
    resolvedOn: addDays(day0, offset + (s.event === "serious" ? 9 : 5)),
    sessionId: sessions[s.event === "serious" ? 2 : s.event === "mild" ? 1 : 0] ?? null,
    alertId: s.event === "reaction" ? (alert?.id ?? null) : null,
  };
  const recorded = addDays(day0, offset + 10);
  const event = await at(recorded, () => recordAdverseEvent(practitionerId, episodeId, input));
  await prisma.adverseEvent.update({ where: { id: event.id }, data: { recordedAt: recorded } });
}

async function correction(
  practitionerId: string,
  episodeId: string,
  sessionId: string,
  when: Date,
) {
  await at(when, () =>
    applyCorrection(practitionerId, episodeId, {
      objectType: "TREATMENT_SESSION",
      objectId: sessionId,
      kind: "CORRECTION",
      reason: "Cas fictif : erreur de saisie de la durée",
      values: { durationMinutes: "40" },
    }),
  );
  await prisma.dataCorrection.updateMany({ where: { episodeId }, data: { createdAt: when } });
}

// Fenêtres passées et ouvertures, comme la tâche quotidienne (lib/jobs.ts),
// mais limitées à l'épisode de démonstration et sans aucun envoi.
async function closeWindows(episodeId: string, indication: StudyIndication) {
  const pending = { episodeId, status: { in: ["SCHEDULED" as const, "OPEN" as const] } };
  const missed = await prisma.formTask.findMany({ where: { ...pending, closesAt: { lte: realNow } } });
  await prisma.formTask.updateMany({
    where: { id: { in: missed.map((t) => t.id) } },
    data: { status: "EXPIRED" },
  });
  await prisma.formTask.updateMany({
    where: { ...pending, openFrom: { lte: realNow } },
    data: { status: "OPEN" },
  });
  const primary = missed.find((t) => isPrimaryTask(indication, t));
  if (primary)
    await prisma.alert.create({
      data: {
        episodeId,
        type: "INCOMPLETE_STUDY_TIMEPOINT",
        severity: "LOW",
        detail: "Mesure du critère principal non remplie dans sa fenêtre de recueil.",
        createdAt: primary.closesAt!,
      },
    });
  await prisma.$transaction(async (tx) => {
    const enrolment = await tx.studyEnrolment.findUniqueOrThrow({ where: { episodeId } });
    if (enrolment.status === "ENROLLED") await closeFollowUpIfDone(tx, episodeId, realNow);
  });
}

// ---------- Suivi courant, hors étude ----------

const ROUTINE_INDICATIONS = [
  ["douleur_mobilite", 12],
  ["stress_anxiete", 10],
  ["sommeil", 9],
  ["digestif", 9],
  ["pelvien_urogenital", 8],
  ["fatigue", 8],
  ["post_trauma_chirurgie", 8],
  ["autre", 8],
] as const;
// Tirées au hasard, sans lien avec le motif : aucun effet n'est simulé.
const ROUTINE_CHANGES = [
  "mieux",
  "un_peu_mieux",
  "inchange",
  "beaucoup_mieux",
  "un_peu_mieux",
  "inchange",
  "un_peu_pire",
] as const;
const ROUTINE_DROP: Record<(typeof ROUTINE_CHANGES)[number], number> = {
  beaucoup_mieux: 5,
  mieux: 3,
  un_peu_mieux: 1,
  inchange: 0,
  un_peu_pire: -1,
};

type RoutineAnswers = Record<"T0" | "D2" | "D21", Answers>;

function routineAnswers(indication: string): RoutineAnswers {
  const intensity = 5 + Math.floor(random() * 4);
  const change = ROUTINE_CHANGES[Math.floor(random() * ROUTINE_CHANGES.length)];
  const reaction = random() < 0.25;
  return {
    T0: {
      main_reason: indication,
      symptom_duration: "3_12m",
      symptom_intensity: intensity,
      daily_limitation: intensity - 1,
      sleep: 5,
      energy: 5,
      stress: 5,
      medical_followup: "oui",
      safety_screen: ["aucun"],
    },
    D2: {
      symptom_change: change === "beaucoup_mieux" ? "mieux" : change === "mieux" ? "un_peu_mieux" : "inchange",
      reactions: reaction ? ["fatigue"] : ["aucune"],
      ...(reaction ? { reaction_intensity: 3, reaction_over_72h: "non" } : {}),
      medical_advice_needed: "non",
    },
    D21: {
      global_change: change,
      symptom_intensity: intensity - ROUTINE_DROP[change],
      daily_limitation: Math.max(0, intensity - 1 - ROUTINE_DROP[change]),
      sleep: 6,
      energy: 6,
      stress: 5,
      benefit_duration: ROUTINE_DROP[change] > 0 ? "gt1sem" : "aucun",
    },
  };
}

async function routinePatient(
  indication: string,
  index: number,
  practitionerId: string,
) {
  // Un suivi tous les 3 jours ; les plus récents n'ont pas encore leur bilan.
  const start = new Date(addDays(civilDate(realNow), -(1 + index * 3)).getTime() + 10 * 3600_000);
  const form = new FormData();
  for (const [key, value] of Object.entries({
    mainIndication: indication,
    presentingProblem: "Cas fictif de démonstration",
    symptomDuration: "3_12m",
    medicalAssessment: "suivi",
    contextConsent: "on",
    ageBand: ["31-45", "46-60", "61-75"][index % 3],
    session: JSON.stringify({
      sessionIndex: 1,
      performedAt: iso(start),
      protocolVersion: "protocole-v1.0",
      durationMinutes: 45,
      zones: [
        {
          site: "podal",
          zoneLabel: "Zone fictive",
          side: "bilateral",
          technique: "Pression progressive (démonstration)",
          intensity: "moderee",
        },
      ],
    }),
  }))
    form.set(key, value);
  const { episode } = await at(start, () => createCareEpisode(practitionerId, parseEpisode(form)));
  await prisma.patient.update({
    where: { id: episode.patientId },
    data: { code: `DEMO-C${String(index + 1).padStart(3, "0")}`, createdAt: start },
  });
  await prisma.episode.update({ where: { id: episode.id }, data: { createdAt: start } });
  await prisma.consentRecord.createMany({
    data: (["OUTCOMES_MONITORING", "AGGREGATED_RESEARCH"] as const).map((type) => ({
      episodeId: episode.id,
      type,
      version: "v1.0",
      // Un patient sur dix refuse l'usage collectif de ses réponses.
      granted: type === "OUTCOMES_MONITORING" || index % 10 !== 9,
      grantedAt: start,
    })),
  });

  const answers = routineAnswers(indication);
  // Même calendrier que scheduleFollowUps (lib/episodes.ts), sans rappel.
  await prisma.formTask.createMany({
    data: [
      { episodeId: episode.id, kind: "D2", dueAt: addDays(start, 2), openFrom: addDays(start, 1) },
      { episodeId: episode.id, kind: "D21", dueAt: addDays(start, 21), openFrom: addDays(start, 14) },
    ],
  });
  for (const [kind, day] of [["T0", 0], ["D2", 2], ["D21", 21]] as const) {
    const when = new Date(addDays(start, day).getTime() + 3600_000);
    // Un patient sur cinq ne remplit pas le dernier bilan.
    if (when > realNow || (kind === "D21" && index % 5 === 3)) continue;
    const invalid = validateAnswers(FORMS[kind], answers[kind]);
    if (invalid.length > 0)
      throw new Error(`Réponses fictives invalides (${kind}) : ${invalid.join(", ")}`);
    const task = await prisma.formTask.update({
      where: { episodeId_kind_occurrence: { episodeId: episode.id, kind, occurrence: 1 } },
      data: { status: "COMPLETED" },
    });
    await prisma.questionnaireResponse.create({
      data: {
        episodeId: episode.id,
        formTaskId: task.id,
        kind,
        questionnaireVersion: FORMS[kind].version ?? QUESTIONNAIRE_VERSION,
        answers: JSON.stringify(answers[kind]),
        submittedAt: when,
      },
    });
    if (kind === "D21")
      await prisma.episode.update({ where: { id: episode.id }, data: { status: "COMPLETED" } });
  }
}

// ---------- Copies ----------

// Des dossiers tirés au hasard sont recopiés chez les praticiens : assez de patients
// pour remplir tous les graphiques, sans rejouer chaque visite sur une base
// distante (environ 200 requêtes par patient de l'étude). Les cas uniques
// (événement indésirable, retrait, correction) ne sont pas recopiés.
async function copyToOtherPractitioners(practitioners: string[]) {
  const sources = await prisma.episode.findMany({
    where: {
      practitionerId: { in: practitioners },
      adverseEvents: { none: {} },
      dataCorrections: { none: {} },
      OR: [{ enrolment: null }, { enrolment: { status: { not: "WITHDRAWN" } } }],
    },
    orderBy: { patient: { code: "asc" } },
    include: {
      patient: true,
      consents: true,
      alerts: true,
      formTasks: { include: { response: { include: { scores: true } } } },
      treatmentSessions: { include: { zones: true } },
      enrolment: { include: { deviations: true, screeningEntry: true } },
    },
  });
  const [profiles, certifications] = await Promise.all([
    prisma.practitionerProfileVersion.findMany({ where: { practitionerId: { in: practitioners } } }),
    prisma.certificationEvent.findMany({ where: { practitionerId: { in: practitioners } } }),
  ]);
  const rows = {
    patients: [] as Prisma.PatientCreateManyInput[],
    episodes: [] as Prisma.EpisodeCreateManyInput[],
    consents: [] as Prisma.ConsentRecordCreateManyInput[],
    alerts: [] as Prisma.AlertCreateManyInput[],
    tasks: [] as Prisma.FormTaskCreateManyInput[],
    responses: [] as Prisma.QuestionnaireResponseCreateManyInput[],
    scores: [] as Prisma.InstrumentScoreCreateManyInput[],
    sessions: [] as Prisma.TreatmentSessionCreateManyInput[],
    zones: [] as Prisma.SessionZoneTreatmentCreateManyInput[],
    enrolments: [] as Prisma.StudyEnrolmentCreateManyInput[],
    deviations: [] as Prisma.ProtocolDeviationCreateManyInput[],
    screening: [] as Prisma.ScreeningLogEntryCreateManyInput[],
  };
  const next = { study: SCENARIOS.length, routine: await prisma.episode.count({
    where: { practitionerId: { in: practitioners }, enrolment: null },
  }) };
  const number = (n: number) => String(n).padStart(3, "0");

  // Un tirage par dossier, pour que les praticiens n'aient pas les mêmes totaux.
  const kept = (study: boolean, shift: number) =>
    study ? random() < 0.8 : shift < practitioners.length && random() < 0.95;

  for (let shift = 1; shift <= 6; shift++)
    for (const source of sources) {
      if (!kept(source.enrolment !== null, shift)) continue;
      const {
        patient, consents, alerts, formTasks, treatmentSessions, enrolment, ...episode
      } = source;
      const owner =
        practitioners[(practitioners.indexOf(source.practitionerId) + shift) % practitioners.length];
      const patientId = randomUUID();
      const episodeId = randomUUID();
      const n = enrolment ? ++next.study : ++next.routine;
      rows.patients.push({
        ...patient,
        id: patientId,
        practitionerId: owner,
        code: enrolment ? `DEMO-${number(n)}` : `DEMO-C${number(n)}`,
      });
      rows.episodes.push({
        ...episode,
        id: episodeId,
        patientId,
        practitionerId: owner,
        // Aucun lien patient ne mène à une copie.
        tokenHash: randomBytes(32).toString("hex"),
      });
      rows.consents.push(...consents.map((c) => ({ ...c, id: randomUUID(), episodeId })));
      rows.alerts.push(
        ...alerts.map((a) => ({
          ...a,
          id: randomUUID(),
          episodeId,
          reviewerId: a.reviewerId && owner,
        })),
      );
      // Hors étude, les réponses sont tirées à nouveau.
      const redrawn = enrolment ? null : routineAnswers(episode.mainIndication);
      for (const { response, ...task } of formTasks) {
        const formTaskId = randomUUID();
        rows.tasks.push({ ...task, id: formTaskId, episodeId });
        if (!response) continue;
        const { scores, ...answers } = response;
        const responseId = randomUUID();
        rows.responses.push({
          ...answers,
          ...(redrawn && { answers: JSON.stringify(redrawn[task.kind as keyof RoutineAnswers]) }),
          id: responseId,
          episodeId,
          formTaskId,
        });
        rows.scores.push(...scores.map((score) => ({ ...score, id: randomUUID(), responseId })));
      }
      const sessionIds = new Map<string, string>();
      for (const { zones: treated, ...session } of treatmentSessions) {
        const sessionId = randomUUID();
        sessionIds.set(session.id, sessionId);
        rows.sessions.push({
          ...session,
          id: sessionId,
          episodeId,
          practitionerId: owner,
          practitionerProfileVersionId: profiles.find((p) => p.practitionerId === owner)!.id,
          certificationEventId: certifications.find((c) => c.practitionerId === owner)!.id,
          practitionerSnapshot: session.practitionerSnapshot ?? undefined,
          fidelity: session.fidelity ?? undefined,
        });
        rows.zones.push(...treated.map((z) => ({ ...z, id: randomUUID(), sessionId })));
      }
      if (!enrolment) continue;
      const { deviations, screeningEntry, ...inclusion } = enrolment;
      const enrolmentId = randomUUID();
      rows.enrolments.push({
        ...inclusion,
        id: enrolmentId,
        episodeId,
        subjectRef: `${DEMO_SUBJECT_PREFIX}${number(n)}`,
        enrolledById: owner,
        eligibility: inclusion.eligibility ?? {},
      });
      rows.deviations.push(
        ...deviations.map((d) => ({
          ...d,
          id: randomUUID(),
          enrolmentId,
          sessionId: d.sessionId && (sessionIds.get(d.sessionId) ?? null),
        })),
      );
      if (screeningEntry)
        rows.screening.push({ ...screeningEntry, id: randomUUID(), practitionerId: owner, enrolmentId });
    }

  // Dans l'ordre des clés étrangères ; tout ou rien.
  await prisma.$transaction(
    async (tx) => {
      await tx.patient.createMany({ data: rows.patients });
      await tx.episode.createMany({ data: rows.episodes });
      await tx.consentRecord.createMany({ data: rows.consents });
      await tx.alert.createMany({ data: rows.alerts });
      await tx.formTask.createMany({ data: rows.tasks });
      await tx.questionnaireResponse.createMany({ data: rows.responses });
      await tx.instrumentScore.createMany({ data: rows.scores });
      await tx.treatmentSession.createMany({ data: rows.sessions });
      await tx.sessionZoneTreatment.createMany({ data: rows.zones });
      await tx.studyEnrolment.createMany({ data: rows.enrolments });
      await tx.protocolDeviation.createMany({ data: rows.deviations });
      await tx.screeningLogEntry.createMany({ data: rows.screening });
    },
    { timeout: 120_000 },
  );
}

const NOT_ENROLLED = [
  ["DECLINED", "temps"],
  ["DECLINED", "questionnaires"],
  ["DECLINED", "pas_interesse"],
  ["INELIGIBLE", "criteres"],
  ["INELIGIBLE", "criteres"],
  ["INELIGIBLE", "confirmation_medicale"],
  ["NOT_APPROACHED", null],
] as const;

// ---------- Chargement et suppression ----------

// Le chargement est long sur une base distante : montrer qu'il avance.
function progress(step: string, done: number, total: number) {
  if (done % 4 === 0) console.log(`Chargement, ${step} : patient ${done + 1} sur ${total}`);
}

async function load() {
  if ((await prisma.user.count({ where: DEMO_USERS })) > 0)
    throw new Error("Une étude fictive est déjà chargée. Lancez d’abord « remove ».");
  if ((await prisma.studyEnrolment.count()) > 0)
    throw new Error("L’étude contient déjà des inclusions : chargement refusé.");
  const password = process.env.DEMO_PASSWORD ?? randomBytes(9).toString("base64url");
  if (password.length < 10) throw new Error("DEMO_PASSWORD : 10 caractères au moins.");
  // Aucun message ne part pendant le chargement.
  delete process.env.VIGILANCE_EMAIL;

  const study = await ensureStudy();
  if (study.status === "LOCKED") throw new Error("L’étude est verrouillée.");
  const { catalogue } = await ensureCatalogue(prisma);
  const active = await prisma.territoryCatalogVersion.findFirst({ where: { status: "ACTIVE" } });
  const passwordHash = await bcrypt.hash(password, 12);
  const joined = new Date("2026-01-05T09:00:00Z");
  const practitioners: string[] = [];
  for (const letter of ["A", "B", "C", "D"]) {
    const user = await prisma.user.create({
      data: {
        email: `praticien-${letter.toLowerCase()}@${DOMAIN}`,
        fullName: `Praticien fictif ${letter} (démonstration)`,
        passwordHash,
        role: "PRACTITIONER",
        certificationStatus: "ACTIVE",
        protocolAcceptedAt: joined,
        protocolVersion: "protocole-v1.0",
        certificationHistory: { create: { status: "ACTIVE", effectiveFrom: joined } },
        studyInvestigations: { create: { studyId: study.id, trainedOn: joined } },
      },
    });
    await savePractitionerProfile(user.id, {
      effectiveFrom: joined,
      professionalBackground: "Profil fictif de démonstration",
      practiceSetting: "cabinet",
      ropStartedYear: 2016 + practitioners.length,
      monthlyCaseVolume: "de_10_30",
      otherModalities: null,
      trainings: [
        { module: "Formation fictive", completedOn: "2018-06-01", provider: "Démonstration" },
      ],
    });
    await acceptStudyProtocol(user.id);
    practitioners.push(user.id);
  }
  // Retient ce qu'il faudra remettre en l'état.
  const before = { activatedCatalogue: active ? null : catalogue.id };
  const { id: loadedId } = await prisma.auditLog.create({
    data: {
      userId: practitioners[0],
      action: LOADED,
      detail: JSON.stringify({ ...before, studyStatus: study.status } satisfies LoadedDetail),
    },
  });
  if (!active)
    await prisma.territoryCatalogVersion.update({
      where: { id: catalogue.id },
      data: { status: "ACTIVE", activatedAt: realNow },
    });

  // Les inclusions exigent une étude ouverte : ouverte le temps du chargement.
  try {
    await prisma.study.update({ where: { id: study.id }, data: { status: "RECRUITING" } });
    for (const [i, scenario] of SCENARIOS.entries()) {
      progress("étude", i, SCENARIOS.length);
      await followPatient(scenario, i, practitioners[i % practitioners.length]);
    }
    for (let i = 0; i < 40; i++) {
      const [outcome, reasonCode] = NOT_ENROLLED[i % NOT_ENROLLED.length];
      await recordScreening(practitioners[i % practitioners.length], {
        screenedOn: addDays(civilDate(realNow), -10 - i * 5),
        studyIndication: SCENARIOS[(i * 5) % SCENARIOS.length].indication,
        outcome,
        reasonCode,
        ageBand: "46-60",
        sex: null,
      });
    }
  } finally {
    await prisma.$transaction([
      prisma.study.update({ where: { id: study.id }, data: { status: study.status } }),
      prisma.auditLog.update({ where: { id: loadedId }, data: { detail: JSON.stringify(before) } }),
    ]);
  }
  const routine = ROUTINE_INDICATIONS.flatMap(([code, n]) => Array<string>(n).fill(code));
  // Motifs entremêlés dans le temps (17 est premier avec leur nombre).
  for (let i = 0; i < routine.length; i++) {
    progress("suivi courant", i, routine.length);
    await routinePatient(routine[(i * 17) % routine.length], i, practitioners[i % practitioners.length]);
  }
  console.log("Copie des dossiers…");
  await copyToOtherPractitioners(practitioners);
  const mine = { practitionerId: { in: practitioners } };
  const [inStudy, outside] = await Promise.all([
    prisma.episode.count({ where: { ...mine, enrolment: { isNot: null } } }),
    prisma.episode.count({ where: { ...mine, enrolment: null } }),
  ]);
  console.log(
    `Étude fictive chargée : ${practitioners.length} praticiens, ${inStudy} patients dans l’étude et ${outside} hors étude.`,
  );
  console.log(`Connexion : praticien-a@${DOMAIN} (ou b, c, d), mot de passe ${password}`);
}

async function remove() {
  const users = await prisma.user.findMany({ where: DEMO_USERS, select: { id: true } });
  if (users.length === 0) {
    console.log("Aucune étude fictive à supprimer.");
    return;
  }
  const ids = users.map((u) => u.id);
  const loaded = await prisma.auditLog.findFirst({
    where: { action: LOADED, userId: { in: ids } },
    orderBy: { createdAt: "desc" },
  });
  const byEpisode = { episode: { practitionerId: { in: ids } } };
  const mine = { practitionerId: { in: ids } };
  await prisma.$transaction(
    async (tx) => {
      await tx.dataCorrection.deleteMany({ where: byEpisode });
      await tx.adverseEvent.deleteMany({ where: byEpisode });
      await tx.screeningLogEntry.deleteMany({ where: mine });
      await tx.protocolDeviation.deleteMany({ where: { enrolment: byEpisode } });
      await tx.studyEnrolment.deleteMany({ where: byEpisode });
      // Réponses avant tâches (clé étrangère sans cascade) ; le reste suit l'épisode.
      await tx.questionnaireResponse.deleteMany({ where: byEpisode });
      await tx.episode.deleteMany({ where: mine });
      await tx.patient.deleteMany({ where: mine });
      await tx.studyInvestigator.deleteMany({ where: mine });
      await tx.practitionerProfileVersion.deleteMany({ where: mine });
      await tx.certificationEvent.deleteMany({ where: mine });
      await tx.auditLog.deleteMany({ where: { userId: { in: ids } } });
      await tx.user.deleteMany({ where: { id: { in: ids } } });
      const { activatedCatalogue: catalogueId = null, studyStatus } = loaded?.detail
        ? (JSON.parse(loaded.detail) as LoadedDetail)
        : {};
      if (studyStatus)
        await tx.study.updateMany({
          where: { code: PELVIS_ROP.code, status: "RECRUITING" },
          data: { status: studyStatus },
        });
      if (catalogueId && (await tx.treatmentSession.count({ where: { catalogVersionId: catalogueId } })) === 0)
        await tx.territoryCatalogVersion.updateMany({
          where: { id: catalogueId, status: "ACTIVE" },
          data: { status: "DRAFT", activatedAt: null },
        });
    },
    { timeout: 60_000 },
  );
  console.log(`Étude fictive supprimée (${ids.length} praticiens et leurs patients).`);
}

const command = process.argv[2];
const reload = async () => {
  await remove();
  await load();
};
const run = { load, reload, remove }[command ?? ""] ?? null;
if (!run) {
  console.error("Usage : npm run demo-study -- load | reload | remove");
  process.exit(1);
}
run()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
