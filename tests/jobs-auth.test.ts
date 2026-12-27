import { test } from "node:test";
import assert from "node:assert/strict";
import { jobSecrets, tickAccess } from "../lib/jobs-auth";

const JOBS = "jobs-secret-for-tests-0001";
const CRON = "cron-secret-for-tests-0002";

test("the scheduler route stays disabled without a usable secret", () => {
  assert.equal(tickAccess(`Bearer ${JOBS}`, {}), "disabled");
  assert.equal(tickAccess("Bearer short", { JOBS_SECRET: "short" }), "disabled");
  assert.deepEqual(jobSecrets({ JOBS_SECRET: "", CRON_SECRET: "too-short" }), []);
});

test("the scheduler route accepts either JOBS_SECRET or CRON_SECRET as a bearer token", () => {
  const env = { JOBS_SECRET: JOBS, CRON_SECRET: CRON };
  assert.equal(tickAccess(`Bearer ${JOBS}`, env), "ok");
  assert.equal(tickAccess(`Bearer ${CRON}`, env), "ok");
  assert.equal(tickAccess(`Bearer ${CRON}`, { CRON_SECRET: CRON }), "ok");
});

test("the scheduler route refuses a missing, malformed or wrong token", () => {
  const env = { JOBS_SECRET: JOBS };
  assert.equal(tickAccess(null, env), "denied");
  assert.equal(tickAccess(JOBS, env), "denied");
  assert.equal(tickAccess(`Bearer ${JOBS}x`, env), "denied");
  assert.equal(tickAccess(`Bearer ${CRON}`, env), "denied");
});
