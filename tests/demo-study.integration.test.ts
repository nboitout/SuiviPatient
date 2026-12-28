import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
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
  assert.ok(enrolments.length >= 100);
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

  // Every chart has enough answers to be shown: community, study, practitioner.
  // Loaded here: lib/db reads its address on import.
  process.env.DATABASE_URL = env.DATABASE_URL;
  const { computeNetworkMetrics, MIN_CELL_SIZE } = await import("../lib/aggregate");
  const { studyResults } = await import("../lib/studies/results");
  const { practitionerResults } = await import("../lib/practitioner-results");
  const { prisma } = await import("../lib/db");
  after(() => prisma.$disconnect());
  const network = await computeNetworkMetrics();
  assert.equal(network.outcomeByIndication.length, 8);
  assert.ok(network.outcomeByIndication.every((o) => (o.tally?.answered ?? 0) >= MIN_CELL_SIZE));
  const study = (await studyResults())!.results!;
  assert.equal(study.indications.length, 4);
  assert.ok(study.indications.every((i) => i.primary.interval && i.change.interval));
  for (const { id } of await db.user.findMany({ where: { role: "PRACTITIONER" } })) {
    const { indications } = await practitionerResults(id);
    assert.equal(indications.length, 12);
    assert.ok(indications.every((i) => i.tally.answered >= MIN_CELL_SIZE));
  }

  // Routine patients feed the community results, outside the study.
  const routine = await db.episode.findMany({
    where: { enrolment: null },
    include: { patient: true },
  });
  assert.ok(routine.length >= 200);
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

test("an interrupted load is cleaned up and does not leave the study open", async () => {
  demo("remove");
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/demo-study.ts", "load"], { env });
  await new Promise<void>((done) => {
    child.stdout.on("data", (chunk) => {
      if (String(chunk).includes("patient 5 sur")) child.kill("SIGKILL");
    });
    child.on("exit", () => done());
  });
  assert.equal((await db.study.findFirstOrThrow()).status, "RECRUITING");
  demo("reload");
  assert.equal((await db.study.findFirstOrThrow()).status, "DRAFT");
  assert.ok((await db.studyEnrolment.count()) >= 100);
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
