import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

// Collective results and login limit, on an explicit local database only.
const localUrl = process.env.REGISTRY_TEST_DATABASE_URL;
if (!localUrl || !["127.0.0.1", "localhost"].includes(new URL(localUrl).hostname))
  throw new Error("REGISTRY_TEST_DATABASE_URL must point to an explicit local test database.");
const schema = `rop_network_test_${randomUUID().replaceAll("-", "")}`;
const testUrl = new URL(localUrl);
testUrl.searchParams.set("schema", schema);
process.env.DATABASE_URL = testUrl.toString();
const db = new PrismaClient({ datasources: { db: { url: testUrl.toString() } } });

let metrics: typeof import("../lib/aggregate");
let limit: typeof import("../lib/login-limit");
let serviceDb: PrismaClient;
let practitioner: string;

type Consent = "granted" | "refused" | "withdrawn" | "not_asked";
async function followUp(consent: Consent, improved: boolean) {
  const patient = await db.patient.create({
    data: { code: `T-${randomUUID()}`, practitionerId: practitioner },
  });
  const now = new Date();
  const episode = await db.episode.create({
    data: {
      tokenHash: randomUUID(),
      practitionerId: practitioner,
      patientId: patient.id,
      startedAt: now,
      mainIndication: "digestif",
      linkExpiresAt: new Date(now.getTime() + 86400000),
      consents:
        consent === "not_asked"
          ? undefined
          : {
              create: {
                type: "AGGREGATED_RESEARCH",
                version: "v1.0",
                granted: consent !== "refused",
                withdrawnAt: consent === "withdrawn" ? now : null,
              },
            },
    },
  });
  for (const [kind, answers] of [
    ["T0", { symptom_intensity: 8, safety_screen: ["aucun"] }],
    ["D2", { reactions: ["fatigue"], reaction_over_72h: improved ? "non" : "oui" }],
    ["D21", { symptom_intensity: improved ? 2 : 8, global_change: improved ? "mieux" : "pire" }],
  ] as const) {
    const answered = consent !== "not_asked";
    const task = await db.formTask.create({
      data: {
        episodeId: episode.id,
        kind,
        dueAt: now,
        openFrom: now,
        status: answered ? "COMPLETED" : "SCHEDULED",
      },
    });
    if (answered)
      await db.questionnaireResponse.create({
        data: {
          episodeId: episode.id,
          formTaskId: task.id,
          kind,
          questionnaireVersion: "v1.0",
          answers: JSON.stringify(answers),
        },
      });
  }
}

before(async () => {
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: "pipe",
  });
  metrics = await import("../lib/aggregate");
  limit = await import("../lib/login-limit");
  serviceDb = (await import("../lib/db")).prisma;
  practitioner = (
    await db.user.create({
      data: { email: "p@fixture.invalid", fullName: "Praticien fictif", passwordHash: "unused" },
    })
  ).id;
});
after(async () => {
  if (serviceDb) await serviceDb.$disconnect();
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await db.$disconnect();
});

test("collective results exclude refusals and withdrawals", async () => {
  for (let i = 0; i < 5; i++) await followUp("granted", true);
  for (let i = 0; i < 4; i++) await followUp("refused", false);
  await followUp("withdrawn", false);
  await followUp("not_asked", false);

  const m = await metrics.computeNetworkMetrics();
  assert.equal(m.episodeCount, 5);
  assert.equal(m.d21ImprovementRate, 1);
  assert.equal(m.meanSymptomChange, 6);
  assert.equal(m.reactionOver72hRate, 0);
  assert.deepEqual(m.indicationDistribution, [{ indication: "Confort digestif", count: 5 }]);
  assert.equal(m.outcomeByIndication[0].n, 5);
  // Completion also counts the patient who has not answered yet.
  assert.deepEqual(m.completion[0], { kind: "T0", expected: 6, completed: 5 });
});

test("study patients never enter the community results", async () => {
  await followUp("granted", false);
  const episode = await db.episode.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
  const study = await db.study.create({
    data: { code: "T", title: "Étude fictive", protocolVersion: "t" },
  });
  await db.studyEnrolment.create({
    data: {
      episodeId: episode.id,
      studyId: study.id,
      subjectRef: "PR-00000000",
      studyIndication: "OAB",
      protocolVersion: "t",
      eligibilityVersion: "t",
      eligibility: {},
      physicianConfirmation: "DOCUMENT",
      consentAttestedAt: new Date(),
      enrolledById: practitioner,
    },
  });
  const m = await metrics.computeNetworkMetrics();
  assert.equal(m.episodeCount, 5);
  assert.equal(m.d21ImprovementRate, 1);
  assert.equal(m.outcomes[1].tally?.counts.worse, 0);
  // One practitioner only: no reference that would expose a colleague.
  assert.equal(await metrics.communityReference(), null);
});

test("fewer than 5 consenting patients show no result, whatever the refusals", async () => {
  const one = await db.consentRecord.findFirstOrThrow({ where: { granted: true, withdrawnAt: null } });
  await db.consentRecord.update({ where: { id: one.id }, data: { withdrawnAt: new Date() } });
  const m = await metrics.computeNetworkMetrics();
  assert.equal(m.d21ImprovementRate, null);
  assert.equal(m.indicationDistribution[0].count, null);
});

test("login is blocked after 10 failures in 15 minutes, per account, until one succeeds", async () => {
  const attempt = (userId: string | null, outcome: string, minutesAgo = 0, detail?: string) =>
    db.auditLog.create({
      data: {
        userId,
        action: "LOGIN",
        outcome,
        detail,
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
      },
    });
  const blocked = () => limit.loginBlocked(practitioner, "p@fixture.invalid");

  for (let i = 0; i < 5; i++) await attempt(practitioner, "BAD_PASSWORD", 20);
  for (let i = 0; i < 9; i++) await attempt(practitioner, "BAD_PASSWORD", 5);
  assert.equal(await blocked(), false, "old failures do not count");
  await attempt(practitioner, "BAD_PASSWORD", 4);
  assert.equal(await blocked(), true);
  assert.equal(await limit.loginBlocked(null, "other@fixture.invalid"), false);

  for (let i = 0; i < 10; i++) await attempt(null, "UNKNOWN_USER", 1, "ghost@fixture.invalid");
  assert.equal(await limit.loginBlocked(null, "ghost@fixture.invalid"), true);

  await attempt(practitioner, "OK", 3);
  assert.equal(await blocked(), false);
});
