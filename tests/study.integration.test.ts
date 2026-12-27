import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { parseEpisode, parseSession } from "../lib/registry";
import { parseEnrolment } from "../lib/studies/enrolment";
import {
  eligibilityItems,
  FIDELITY_CHECKLIST,
  PELVIS_ROP,
  type StudyIndication,
} from "../lib/studies/pelvis-rop";
import { civilDate } from "../lib/studies/time";
import type { AdverseEventInput } from "../lib/adverse-events";
import { ensureCatalogue } from "../prisma/catalogue";

// Étude PELVIS-ROP de bout en bout sur une base locale explicitement fournie.
// Chaque exécution crée son propre schéma et le supprime ensuite.
const localUrl = process.env.REGISTRY_TEST_DATABASE_URL;
if (
  !localUrl ||
  !["127.0.0.1", "localhost"].includes(new URL(localUrl).hostname)
)
  throw new Error(
    "REGISTRY_TEST_DATABASE_URL must point to an explicit local test database.",
  );
const schema = `rop_study_test_${randomUUID().replaceAll("-", "")}`;
const testUrl = new URL(localUrl);
testUrl.searchParams.set("schema", schema);
process.env.DATABASE_URL = testUrl.toString();
const db = new PrismaClient({
  datasources: { db: { url: testUrl.toString() } },
});
const cli = resolve("node_modules/prisma/build/index.js");

let records: typeof import("../lib/registry-records");
let studyRecords: typeof import("../lib/studies/records");
let events: typeof import("../lib/adverse-events");
let corrections: typeof import("../lib/corrections");
let withdrawal: typeof import("../lib/studies/withdrawal");
let exporter: typeof import("../lib/studies/export");
let jobs: typeof import("../lib/jobs");
let serviceDb: PrismaClient;

let investigator: string, outsider: string, studyId: string;
// A : écart « ligne de base manquante », événement indésirable, corrections, retrait avec conservation.
// B : questionnaire initial rempli après le début de la séance.
// C : sans accord de participation. D : retrait avec effacement.
const ep: Record<"A" | "B" | "C" | "D", string> = { A: "", B: "", C: "", D: "" };
const FREE_TEXT = "Texte libre fictif à ne jamais exporter";

// Date civile à Paris : la date de début des épisodes d'étude.
const today = civilDate(new Date()).toISOString().slice(0, 10);
const daysAgo = (n: number) =>
  new Date(Date.parse(today) - n * 86400000).toISOString().slice(0, 10);
const eligible = (indication: StudyIndication) =>
  Object.fromEntries(eligibilityItems(indication).map((i) => [i.id, i.expected]));
const allYes = Object.fromEntries(FIDELITY_CHECKLIST.map((i) => [i.id, "oui"]));

function enrolForm(indication: StudyIndication = "OAB", sex = "F") {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    mainIndication: "pelvien_urogenital",
    presentingProblem: "Symptôme fictif",
    symptomDuration: "gt12m",
    medicalAssessment: "suivi",
    contextConsent: "on",
    ageBand: "31-45",
    sex,
    studyEnrol: "on",
    enrolment: JSON.stringify({
      studyIndication: indication,
      eligibility: eligible(indication),
      physicianConfirmation: "DOCUMENT",
      physicianConfirmedOn: daysAgo(10),
      consentAttested: true,
    }),
  }))
    form.set(key, value);
  return form;
}
async function enrol(practitionerId = investigator, form = enrolForm()) {
  const { episode } = await records.createCareEpisode(
    practitionerId,
    parseEpisode(form),
    parseEnrolment(form),
  );
  return episode.id;
}
function studySession(overrides: Record<string, unknown> = {}) {
  return parseSession(
    {
      sessionIndex: 1,
      performedAt: today,
      startTime: "00:00",
      protocolVersion: PELVIS_ROP.protocolVersion,
      durationMinutes: 30,
      fidelity: allYes,
      zones: [
        {
          site: "podal",
          zoneLabel: "Zone",
          side: "gauche",
          technique: "Pression",
          intensity: "legere",
          territoryCode: "TIB_PLANT_MED",
          protocolLevel: "L3",
          zoneRole: "CORE",
          forceBand: "MODERATE",
          durationSeconds: 120,
        },
      ],
      ...overrides,
    },
    { study: true },
  );
}
const adverseEvent = (overrides: Partial<AdverseEventInput> = {}): AdverseEventInput => ({
  onsetDate: new Date(`${today}T00:00:00.000Z`),
  description: FREE_TEXT,
  serious: false,
  seriousCriteria: [],
  severity: "MILD",
  relatedness: "POSSIBLE",
  actionTaken: "none",
  outcome: "RECOVERING",
  resolvedOn: null,
  sessionId: null,
  alertId: null,
  ...overrides,
});
async function grantStudyConsent(episodeId: string) {
  await db.consentRecord.create({
    data: {
      episodeId,
      type: "STUDY_PARTICIPATION",
      version: "consentement-fictif",
      granted: true,
    },
  });
}
function runPrisma(args: string[]) {
  return execFileSync(process.execPath, [cli, ...args], {
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: "pipe",
  }).toString();
}
const file = (
  result: { files: { name: string; content: string }[] },
  name: string,
) => result.files.find((f) => f.name === name)!.content;
// Les cellules lues par ces tests ne contiennent ni virgule ni guillemet.
const rows = (csv: string) => {
  const [header, ...lines] = csv.trimEnd().split("\n");
  const cols = header.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
};

before(async () => {
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  runPrisma(["migrate", "deploy"]);
  records = await import("../lib/registry-records");
  studyRecords = await import("../lib/studies/records");
  events = await import("../lib/adverse-events");
  corrections = await import("../lib/corrections");
  withdrawal = await import("../lib/studies/withdrawal");
  exporter = await import("../lib/studies/export");
  jobs = await import("../lib/jobs");
  serviceDb = (await import("../lib/db")).prisma;

  const createUser = async (email: string) => {
    const user = await db.user.create({
      data: {
        email,
        fullName: "Praticien fictif",
        passwordHash: "unused",
        role: "PRACTITIONER",
        certificationStatus: "ACTIVE",
        protocolAcceptedAt: new Date(),
        certificationHistory: {
          create: { status: "ACTIVE", effectiveFrom: new Date("2020-01-01") },
        },
      },
    });
    await records.savePractitionerProfile(user.id, {
      effectiveFrom: new Date("2020-01-01"),
      professionalBackground: "Profession fictive",
      practiceSetting: "cabinet",
      ropStartedYear: 2018,
      monthlyCaseVolume: "de_10_30",
      otherModalities: null,
      trainings: [{ module: "Initial", completedOn: "2019-01-01", provider: "Institut" }],
    });
    return user.id;
  };
  investigator = await createUser("investigateur@fixture.invalid");
  outsider = await createUser("autre@fixture.invalid");
  const study = await db.study.create({
    data: {
      code: PELVIS_ROP.code,
      title: PELVIS_ROP.title,
      protocolVersion: PELVIS_ROP.protocolVersion,
      status: "RECRUITING",
      investigators: {
        create: {
          practitionerId: investigator,
          protocolVersionAccepted: PELVIS_ROP.protocolVersion,
          protocolAcceptedAt: new Date(),
        },
      },
    },
  });
  studyId = study.id;
  const { catalogue } = await ensureCatalogue(db);
  await db.territoryCatalogVersion.update({
    where: { id: catalogue.id },
    data: { status: "ACTIVE", activatedAt: new Date() },
  });
});

after(async () => {
  if (serviceDb) await serviceDb.$disconnect();
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  // Local PGlite servers can reuse session settings across logical connections.
  await db.$executeRawUnsafe("SET search_path TO public");
  await db.$disconnect();
});

test("enrolment is atomic: episode, enrolment, screening line and protocol schedule, no session", async () => {
  ep.A = await enrol();
  const stored = await db.episode.findUniqueOrThrow({
    where: { id: ep.A },
    include: { enrolment: true, formTasks: true, treatmentSessions: true },
  });
  assert.match(stored.enrolment!.subjectRef, /^PR-[0-9A-F]{8}$/);
  assert.equal(stored.enrolment!.status, "ENROLLED");
  assert.equal(stored.enrolment!.firstSessionOn, null);
  assert.equal(stored.treatmentSessions.length, 0);
  assert.ok(stored.formTasks.some((t) => t.kind === "STUDY_T0" && t.status === "OPEN"));
  assert.ok(!stored.formTasks.some((t) => t.kind === "T0"), "no routine T0 on a study episode");
  const screening = await db.screeningLogEntry.findFirstOrThrow({
    where: { enrolmentId: stored.enrolment!.id },
  });
  assert.equal(screening.outcome, "ENROLLED");
  assert.equal(screening.studyIndication, "OAB");
  assert.equal(
    await db.auditLog.count({ where: { action: "ENROL_STUDY", objectId: stored.enrolment!.id } }),
    1,
  );

  // A refused enrolment leaves nothing behind.
  const counts = async () =>
    Promise.all([db.patient.count(), db.episode.count(), db.studyEnrolment.count(), db.formTask.count()]);
  const beforeRefusal = await counts();
  await assert.rejects(enrol(investigator, enrolForm("MALE_LUTS_CPPS", "F")), /masculin/);
  await assert.rejects(enrol(outsider), /investigateur actif/);
  assert.deepEqual(await counts(), beforeRefusal);
});

test("the first study session needs the baseline questionnaire or a recorded deviation", async () => {
  await assert.rejects(
    records.recordTreatmentSession(investigator, ep.A, studySession()),
    /questionnaire initial/,
  );
  assert.equal(await db.treatmentSession.count({ where: { episodeId: ep.A } }), 0);

  await records.recordTreatmentSession(
    investigator,
    ep.A,
    studySession({ baselineMissingAck: true }),
  );
  const enrolment = await db.studyEnrolment.findUniqueOrThrow({
    where: { episodeId: ep.A },
    include: { deviations: true },
  });
  assert.equal(enrolment.firstSessionOn?.toISOString().slice(0, 10), today);
  assert.ok(enrolment.deviations.some((d) => d.code === "BASELINE_MISSING"));
  assert.equal(
    await db.formTask.count({ where: { episodeId: ep.A, kind: "STUDY_POST", occurrence: 1 } }),
    1,
  );

  // B: the baseline questionnaire arrives after the session has started.
  ep.B = await enrol();
  const t0 = await db.formTask.findFirstOrThrow({ where: { episodeId: ep.B, kind: "STUDY_T0" } });
  await db.questionnaireResponse.create({
    data: {
      episodeId: ep.B,
      formTaskId: t0.id,
      kind: "STUDY_T0",
      questionnaireVersion: `${PELVIS_ROP.protocolVersion}/OAB/STUDY_T0`,
      answers: JSON.stringify({ safety_screen: ["none"], "ICIQ_OAB.q3b": 3, free_comment: FREE_TEXT }),
    },
  });
  await db.formTask.update({ where: { id: t0.id }, data: { status: "COMPLETED" } });
  await records.recordTreatmentSession(investigator, ep.B, studySession());
  const codes = (
    await db.protocolDeviation.findMany({ where: { enrolment: { episodeId: ep.B } } })
  ).map((d) => d.code);
  assert.ok(codes.includes("BASELINE_AFTER_EXPOSURE"));
  assert.ok(!codes.includes("BASELINE_MISSING"));

  // Each session gets its own check; an unanswered earlier one is dropped.
  // Beyond three sessions, a deviation is recorded.
  await records.recordTreatmentSession(investigator, ep.B, studySession({ sessionIndex: 2 }));
  await records.recordTreatmentSession(investigator, ep.B, studySession({ sessionIndex: 4 }));
  const checks = await db.formTask.findMany({
    where: { episodeId: ep.B, kind: "STUDY_POST" },
    orderBy: { occurrence: "asc" },
  });
  assert.deepEqual(
    checks.map((t) => [t.occurrence, t.status]),
    [[1, "CANCELLED"], [2, "CANCELLED"], [4, "SCHEDULED"]],
  );
  assert.equal(
    await db.protocolDeviation.count({
      where: { enrolment: { episodeId: ep.B }, code: "SESSION_OUTSIDE_PLAN" },
    }),
    2,
    "one the same day as the previous session, one beyond the third",
  );
});

test("the practitioner ends the course; the follow-up closes after the pending check", async () => {
  const id = await enrol();
  await assert.rejects(studyRecords.endStudyCourse(investigator, id, "GOAL_REACHED"), /Aucune séance/);
  await records.recordTreatmentSession(investigator, id, studySession({ baselineMissingAck: true }));
  await assert.rejects(studyRecords.endStudyCourse(outsider, id, "GOAL_REACHED"), /accès refusé/);
  await studyRecords.endStudyCourse(investigator, id, "GOAL_REACHED");
  const enrolment = () => db.studyEnrolment.findUniqueOrThrow({ where: { episodeId: id } });
  assert.equal((await enrolment()).status, "ENROLLED");
  assert.equal((await enrolment()).courseEndReason, "GOAL_REACHED");
  await assert.rejects(
    records.recordTreatmentSession(investigator, id, studySession({ sessionIndex: 2 })),
    /cure de l’étude est terminée/,
  );
  assert.equal(await db.treatmentSession.count({ where: { episodeId: id } }), 1);
  await db.formTask.updateMany({ where: { episodeId: id }, data: { status: "EXPIRED" } });
  await db.formTask.updateMany({
    where: { episodeId: id, kind: "STUDY_POST" },
    data: { status: "COMPLETED" },
  });
  await jobs.runTick(new Date());
  assert.equal((await enrolment()).status, "COMPLETED");
  // Leave the later counts unchanged.
  await db.protocolDeviation.deleteMany({ where: { enrolment: { episodeId: id } } });
  await db.screeningLogEntry.deleteMany({ where: { enrolment: { episodeId: id } } });
  await db.studyEnrolment.delete({ where: { episodeId: id } });
});

test("another practitioner cannot reach a study episode", async () => {
  const session = await db.treatmentSession.findFirstOrThrow({ where: { episodeId: ep.A } });
  await assert.rejects(events.recordAdverseEvent(outsider, ep.A, adverseEvent()), /accès refusé/);
  await assert.rejects(
    corrections.applyCorrection(outsider, ep.A, {
      objectType: "TREATMENT_SESSION",
      objectId: session.id,
      kind: "CORRECTION",
      reason: "Tentative",
      values: { durationMinutes: "45" },
    }),
    /accès refusé/,
  );
  await assert.rejects(
    withdrawal.withdrawFromStudy(outsider, ep.A, { reason: "patient", dataRetention: "KEEP" }),
    /accès refusé/,
  );
  await assert.rejects(
    records.recordTreatmentSession(outsider, ep.A, studySession({ sessionIndex: 2 })),
    /accès refusé/,
  );
  assert.equal(await db.adverseEvent.count(), 0);
  assert.equal(await db.dataCorrection.count(), 0);
  assert.equal(
    (await db.studyEnrolment.findUniqueOrThrow({ where: { episodeId: ep.A } })).status,
    "ENROLLED",
  );
});

test("adverse events and corrections leave a field-level trail", async () => {
  const event = await events.recordAdverseEvent(investigator, ep.A, adverseEvent());
  await corrections.applyCorrection(investigator, ep.A, {
    objectType: "ADVERSE_EVENT",
    objectId: event.id,
    kind: "FOLLOW_UP",
    reason: FREE_TEXT,
    values: { outcome: "RECOVERED", resolvedOn: today },
  });
  const updated = await db.adverseEvent.findUniqueOrThrow({ where: { id: event.id } });
  assert.equal(updated.outcome, "RECOVERED");
  assert.equal(updated.resolvedOn?.toISOString().slice(0, 10), today);
  const trail = await db.dataCorrection.findMany({
    where: { objectId: event.id },
    orderBy: { field: "asc" },
  });
  assert.deepEqual(
    trail.map((c) => [c.field, c.oldValue, c.newValue, c.kind]),
    [
      ["outcome", "RECOVERING", "RECOVERED", "FOLLOW_UP"],
      ["resolvedOn", null, today, "FOLLOW_UP"],
    ],
  );
  assert.equal(
    await db.auditLog.count({ where: { action: "UPDATE_STUDY_DATA", objectId: event.id } }),
    1,
  );

  const session = await db.treatmentSession.findFirstOrThrow({ where: { episodeId: ep.A } });
  await corrections.applyCorrection(investigator, ep.A, {
    objectType: "TREATMENT_SESSION",
    objectId: session.id,
    kind: "CORRECTION",
    reason: "Erreur de saisie",
    values: { durationMinutes: "35" },
  });
  const fix = await db.dataCorrection.findFirstOrThrow({ where: { objectId: session.id } });
  assert.deepEqual([fix.field, fix.oldValue, fix.newValue], ["durationMinutes", "30", "35"]);
  assert.equal(
    await db.auditLog.count({ where: { action: "CORRECT_STUDY_DATA", objectId: session.id } }),
    1,
  );
  // A correction that changes nothing is refused and writes nothing.
  await assert.rejects(
    corrections.applyCorrection(investigator, ep.A, {
      objectType: "TREATMENT_SESSION",
      objectId: session.id,
      kind: "CORRECTION",
      reason: "Rien",
      values: { durationMinutes: "35" },
    }),
    /Aucune valeur/,
  );
  assert.equal(await db.dataCorrection.count({ where: { objectId: session.id } }), 1);

  // A missed questionnaire is a compliance problem, not a health event.
  const missed = await db.alert.create({
    data: { episodeId: ep.A, type: "INCOMPLETE_STUDY_TIMEPOINT", severity: "LOW" },
  });
  const before = await db.adverseEvent.count();
  await assert.rejects(
    events.recordAdverseEvent(investigator, ep.A, adverseEvent({ alertId: missed.id })),
    /n’est pas un événement indésirable/,
  );
  assert.equal(await db.adverseEvent.count(), before);
  await db.alert.delete({ where: { id: missed.id } });
});

test("withdrawal cancels pending tasks and blocks treatment but keeps corrections and AE follow-up", async () => {
  await withdrawal.withdrawFromStudy(investigator, ep.A, { reason: "patient", dataRetention: "KEEP" });
  const episode = await db.episode.findUniqueOrThrow({
    where: { id: ep.A },
    include: { enrolment: true, formTasks: true },
  });
  assert.equal(episode.enrolment!.status, "WITHDRAWN");
  assert.equal(episode.enrolment!.dataRetention, "KEEP");
  assert.equal(episode.status, "COMPLETED");
  assert.ok(!episode.formTasks.some((t) => t.status === "OPEN" || t.status === "SCHEDULED"));
  assert.equal(
    await db.reminderTask.count({ where: { episodeId: ep.A, status: "SCHEDULED" } }),
    0,
  );
  await assert.rejects(
    records.recordTreatmentSession(investigator, ep.A, studySession({ sessionIndex: 2 })),
    /retiré/,
  );
  await assert.rejects(
    withdrawal.withdrawFromStudy(investigator, ep.A, { reason: "patient", dataRetention: "KEEP" }),
  );
  const session = await db.treatmentSession.findFirstOrThrow({ where: { episodeId: ep.A } });
  await corrections.applyCorrection(investigator, ep.A, {
    objectType: "TREATMENT_SESSION",
    objectId: session.id,
    kind: "CORRECTION",
    reason: "Erreur de saisie",
    values: { durationMinutes: "30" },
  });
  await events.recordAdverseEvent(investigator, ep.A, adverseEvent({ severity: "MODERATE" }));
  assert.equal(await db.adverseEvent.count({ where: { episodeId: ep.A } }), 2);
});

test("the export keeps consenting subjects only and carries no identifier, free text or date", async () => {
  ep.C = await enrol();
  ep.D = await enrol();
  await grantStudyConsent(ep.A);
  await grantStudyConsent(ep.B);
  await grantStudyConsent(ep.D);
  await withdrawal.withdrawFromStudy(investigator, ep.D, { reason: "patient", dataRetention: "ERASE" });
  const consentD = await db.consentRecord.findFirstOrThrow({
    where: { episodeId: ep.D, type: "STUDY_PARTICIPATION" },
  });
  assert.ok(consentD.withdrawnAt, "erasure withdraws the participation consent");

  const data = await exporter.loadExportData();
  const result = exporter.buildStudyExport(data!, {
    calendarDates: false,
    generatedAt: new Date("2000-01-01T00:00:00Z"),
  });
  assert.deepEqual(result.counts, { export: 2, no_consent: 1, erase: 1 });

  const refs = Object.fromEntries(
    await Promise.all(
      (Object.keys(ep) as (keyof typeof ep)[]).map(async (k) => [
        k,
        (await db.studyEnrolment.findUniqueOrThrow({ where: { episodeId: ep[k] } })).subjectRef,
      ]),
    ),
  );
  const subjects = rows(file(result, "subjects.csv"));
  assert.deepEqual(subjects.map((s) => s.subject_ref).sort(), [refs.A, refs.B].sort());
  for (const s of subjects) {
    assert.equal(s.investigator_ref, exporter.investigatorRef(studyId, investigator));
    assert.equal(s.first_session_date, "");
  }
  // Every enrolment stays in the screening log; only exported subjects are linked.
  const screening = rows(file(result, "screening.csv"));
  assert.equal(screening.length, 4);
  assert.deepEqual(
    screening.map((s) => s.subject_ref).filter(Boolean).sort(),
    [refs.A, refs.B].sort(),
  );
  assert.ok(rows(file(result, "deviations.csv")).some((d) => d.code === "BASELINE_AFTER_EXPOSURE"));
  assert.ok(rows(file(result, "corrections.csv")).length >= 4);
  assert.deepEqual(
    rows(file(result, "item_responses.csv")).map((r) => r.item_id).sort(),
    ["ICIQ_OAB.q3b", "safety_screen"],
  );

  const patients = await db.patient.findMany({ select: { id: true, code: true } });
  const secrets = [
    ...Object.values(ep),
    ...patients.flatMap((p) => [p.id, p.code]),
    investigator,
    outsider,
    studyId,
    refs.C,
    refs.D,
    FREE_TEXT,
    "Erreur de saisie",
    "fixture.invalid",
  ];
  for (const f of [...result.files, result.manifest]) {
    for (const secret of secrets)
      assert.ok(!f.content.includes(secret), `${f.name} contains ${secret}`);
    assert.ok(!/\b20[2-9]\d-\d\d-\d\d\b/.test(f.content), `${f.name} contains a calendar date`);
  }
});

test("a locked study refuses every write, pauses the schedule and keeps its fingerprint", async () => {
  const data = await exporter.loadExportData();
  const before = exporter.buildStudyExport(data!, { calendarDates: false, generatedAt: new Date() });
  await db.study.update({ where: { id: studyId }, data: { status: "LOCKED", lockedAt: new Date() } });
  const tasksBefore = await db.formTask.findMany({ orderBy: { id: "asc" } });

  const session = await db.treatmentSession.findFirstOrThrow({ where: { episodeId: ep.B } });
  await assert.rejects(
    records.recordTreatmentSession(investigator, ep.B, studySession({ sessionIndex: 2 })),
    /verrouillée/,
  );
  await assert.rejects(events.recordAdverseEvent(investigator, ep.B, adverseEvent()), /verrouillée/);
  await assert.rejects(
    corrections.applyCorrection(investigator, ep.B, {
      objectType: "TREATMENT_SESSION",
      objectId: session.id,
      kind: "CORRECTION",
      reason: "Après verrouillage",
      values: { durationMinutes: "40" },
    }),
    /verrouillée/,
  );
  await assert.rejects(
    withdrawal.withdrawFromStudy(investigator, ep.B, { reason: "patient", dataRetention: "KEEP" }),
    /verrouillée/,
  );
  await assert.rejects(enrol(), /pas ouverte/);

  // Far in the future: every window would otherwise open, expire or close.
  await jobs.runTick(new Date(Date.now() + 400 * 86400000));
  const tasksAfter = await db.formTask.findMany({ orderBy: { id: "asc" } });
  assert.deepEqual(
    tasksAfter.map((t) => [t.id, t.status]),
    tasksBefore.map((t) => [t.id, t.status]),
  );
  assert.equal(
    await db.studyEnrolment.count({ where: { status: "COMPLETED" } }),
    0,
    "locked enrolments are not closed by the scheduler",
  );

  const after = exporter.buildStudyExport((await exporter.loadExportData())!, {
    calendarDates: false,
    generatedAt: new Date(Date.now() + 60000),
  });
  assert.equal(after.contentSha, before.contentSha);
  assert.notEqual(after.manifest.sha256, before.manifest.sha256);
});
