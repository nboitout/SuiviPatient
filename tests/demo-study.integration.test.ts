import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

// Fictional study: loads through the application code, then leaves no trace.
const localUrl = process.env.REGISTRY_TEST_DATABASE_URL;
if (!localUrl || !["127.0.0.1", "localhost"].includes(new URL(localUrl).hostname))
  throw new Error("REGISTRY_TEST_DATABASE_URL must point to an explicit local test database.");
const schema = `rop_demo_test_${randomUUID().replaceAll("-", "")}`;
const testUrl = new URL(localUrl);
testUrl.searchParams.set("schema", schema);
const env = { ...process.env, DATABASE_URL: testUrl.toString() };
const db = new PrismaClient({ datasources: { db: { url: testUrl.toString() } } });
const demo = (command: string) =>
  execFileSync(resolve("node_modules/.bin/tsx"), ["scripts/demo-study.ts", command], {
    env,
    stdio: "pipe",
  }).toString();

before(async () => {
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], {
    env,
    stdio: "pipe",
  });
});
after(async () => {
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await db.$disconnect();
});

test("the fictional study is labelled, varied and never opens the study", async () => {
  demo("load");
  const enrolments = await db.studyEnrolment.findMany({
    include: { episode: { include: { patient: true } } },
  });
  assert.equal(enrolments.length, 32);
  assert.ok(enrolments.every((e) => e.subjectRef.startsWith("PR-DEMO")));
  assert.ok(enrolments.every((e) => e.episode.patient.code.startsWith("DEMO-")));
  assert.deepEqual([...new Set(enrolments.map((e) => e.status))].sort(), [
    "COMPLETED",
    "ENROLLED",
    "LOST_TO_FOLLOW_UP",
    "WITHDRAWN",
  ]);
  assert.equal((await db.study.findFirstOrThrow()).status, "DRAFT");
  assert.equal(await db.adverseEvent.count({ where: { serious: true } }), 1);
  assert.ok((await db.formTask.count({ where: { status: "EXPIRED" } })) > 0);
  assert.equal(await db.questionnaireResponse.count({ where: { submittedAt: { gt: new Date() } } }), 0);
  assert.throws(() => demo("load"), /déjà chargée/);

  // Routine patients feed the community results, outside the study.
  const routine = await db.episode.findMany({
    where: { enrolment: null },
    include: { patient: true },
  });
  assert.equal(routine.length, 48);
  assert.ok(routine.every((e) => e.patient.code.startsWith("DEMO-C")));

  // Data objection: out of the export and of the network figures.
  const erased = enrolments.find((e) => e.dataRetention === "ERASE")!;
  assert.equal(
    await db.consentRecord.count({
      where: {
        episodeId: erased.episodeId,
        type: { in: ["STUDY_PARTICIPATION", "AGGREGATED_RESEARCH"] },
        withdrawnAt: null,
      },
    }),
    0,
  );
});

test("removal leaves nothing behind", async () => {
  demo("remove");
  const counts = await Promise.all([
    db.user.count(),
    db.patient.count(),
    db.episode.count(),
    db.studyEnrolment.count(),
    db.screeningLogEntry.count(),
    db.auditLog.count(),
  ]);
  assert.deepEqual(counts, [0, 0, 0, 0, 0, 0]);
  assert.equal(await db.territoryCatalogVersion.count({ where: { status: "ACTIVE" } }), 0);
});
