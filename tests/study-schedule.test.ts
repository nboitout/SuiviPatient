import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLADDER_BASELINE_OCCURRENCES,
  currentOpenTask,
  cycleStarts,
  cycleTask,
  enrolmentTasks,
  followUpOutcome,
  nextUpcomingTask,
  postSessionTasks,
  treatmentTasks,
} from "../lib/studies/schedule";
import { isPrimaryTask, STUDY_INDICATIONS, type StudyIndication } from "../lib/studies/pelvis-rop";
import { civilDate, localDateTimeToInstant } from "../lib/studies/time";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const iso = (d: Date | null) => d?.toISOString().slice(0, 10);
const now = new Date("2027-01-04T09:00:00.000Z");
const day0 = day("2027-01-11");

test("enrolment schedules the baseline questionnaire and diaries only", () => {
  const oab = enrolmentTasks("OAB", now);
  assert.deepEqual(
    oab.map((t) => [t.kind, t.diaryType, t.occurrence]),
    [["STUDY_T0", null, 1], ...BLADDER_BASELINE_OCCURRENCES.map((o) => ["DIARY", "BLADDER", o])],
  );
  assert.deepEqual(
    enrolmentTasks("FUNCTIONAL_CONSTIPATION", now).map((t) => [t.kind, t.diaryType]),
    [["STUDY_T0", null]],
  );
  assert.deepEqual(enrolmentTasks("PRIMARY_DYSMENORRHOEA", now).map((t) => t.kind), ["STUDY_T0"]);
});

test("the first session schedules only what follows from day 0", () => {
  const tasks = treatmentTasks("OAB", day0, null);
  assert.deepEqual(tasks.map((t) => [t.kind, iso(t.dueAt)]), [["STUDY_S1", "2027-01-11"]]);
});

test("each session is followed by a check at day 3 to 4 and a three-day diary", () => {
  const [check, ...diaries] = postSessionTasks("OAB", day("2027-01-16"), 2);
  assert.deepEqual([check.kind, check.occurrence], ["STUDY_POST", 2]);
  assert.equal(iso(check.openFrom), "2027-01-19");
  // Réponse acceptée jusqu'à J5 inclus.
  assert.equal(iso(check.closesAt), "2027-01-22");
  assert.deepEqual(diaries.map((t) => [t.occurrence, t.diaryDay, iso(t.openFrom)]), [
    [7, 1, "2027-01-17"],
    [8, 2, "2027-01-18"],
    [9, 3, "2027-01-19"],
  ]);
  assert.equal(postSessionTasks("FUNCTIONAL_CONSTIPATION", day0, 1).length, 1);
});

test("the primary measure sits on the check, except for period pain", () => {
  for (const indication of Object.keys(STUDY_INDICATIONS) as StudyIndication[]) {
    const tasks = [
      ...treatmentTasks(indication, day0, { anchor: day("2027-01-02"), lengthDays: 28 }),
      ...postSessionTasks(indication, day0, 1),
    ];
    assert.deepEqual(
      tasks.filter((t) => isPrimaryTask(indication, t)).map((t) => [t.kind, t.occurrence]),
      [[indication === "PRIMARY_DYSMENORRHOEA" ? "DIARY" : "STUDY_POST", 1]],
      indication,
    );
  }
});

test("follow-up ends with the course, once nothing is awaited", () => {
  const t = (kind: string, status: string) => ({ kind, status });
  // Une nouvelle séance reste possible.
  assert.equal(followUpOutcome([t("STUDY_POST", "COMPLETED")], false), null);
  assert.equal(followUpOutcome([t("STUDY_POST", "OPEN")], true), null);
  // Des règles sont encore attendues.
  assert.equal(followUpOutcome([t("STUDY_POST", "COMPLETED"), t("DIARY", "SCHEDULED")], true), null);
  assert.equal(followUpOutcome([t("STUDY_T0", "OPEN"), t("STUDY_POST", "COMPLETED")], true), "COMPLETED");
  assert.equal(followUpOutcome([t("STUDY_POST", "EXPIRED")], true), "LOST_TO_FOLLOW_UP");
  // Ancien calendrier.
  assert.equal(followUpOutcome([t("STUDY_EOC", "COMPLETED"), t("STUDY_D180", "EXPIRED")], false), "COMPLETED");
});

test("task keys stay unique for every indication", () => {
  for (const indication of Object.keys(STUDY_INDICATIONS) as StudyIndication[]) {
    const tasks = [
      ...enrolmentTasks(indication, now),
      ...treatmentTasks(indication, day0, { anchor: day("2027-01-02"), lengthDays: 28 }),
      ...[1, 2, 3].flatMap((n) => postSessionTasks(indication, day0, n)),
    ];
    const keys = tasks.map((t) => `${t.kind}:${t.occurrence}`);
    assert.equal(new Set(keys).size, keys.length, indication);
    for (const t of tasks) {
      assert.ok(t.openFrom <= t.dueAt, `${indication} ${t.kind}`);
      if (t.closesAt) assert.ok(t.dueAt < t.closesAt, `${indication} ${t.kind}`);
    }
  }
});

test("cycles start from the anchor and are re-anchored forward", () => {
  const starts = cycleStarts(day("2027-01-01"), 28, day("2027-01-20"), 3);
  assert.deepEqual(starts.map(iso), ["2027-01-29", "2027-02-26", "2027-03-26"]);
  const task = cycleTask(day("2027-01-29"), 28, 1);
  assert.equal(iso(task.openFrom), "2027-01-31");
  assert.equal(iso(task.dueAt), "2027-02-03");
  assert.equal(iso(task.closesAt), "2027-03-01");
  const cycles = treatmentTasks("PRIMARY_DYSMENORRHOEA", day0, {
    anchor: day("2027-01-02"),
    lengthDays: 28,
  }).filter((t) => t.diaryType === "CYCLE");
  assert.equal(cycles.length, 1);
  assert.equal(iso(cycles[0].openFrom), "2027-02-01");
});

test("the patient sees one open task at a time, by priority", () => {
  const tasks = [
    { id: "d", kind: "DIARY", occurrence: 1, status: "SCHEDULED", openFrom: day("2027-01-04"), dueAt: day("2027-01-05"), closesAt: day("2027-03-01") },
    { id: "t0", kind: "STUDY_T0", occurrence: 1, status: "OPEN", openFrom: day("2027-01-04"), dueAt: day("2027-01-04"), closesAt: day("2027-03-01") },
    { id: "old", kind: "DIARY", occurrence: 2, status: "OPEN", openFrom: day("2026-12-01"), dueAt: day("2026-12-02"), closesAt: day("2026-12-05") },
    { id: "later", kind: "STUDY_POST", occurrence: 1, status: "SCHEDULED", openFrom: day("2027-02-15"), dueAt: day("2027-02-22"), closesAt: null },
  ];
  assert.equal(currentOpenTask(tasks, [], now)?.id, "t0");
  assert.equal(currentOpenTask(tasks, ["t0"], now)?.id, "d");
  assert.equal(currentOpenTask(tasks, ["t0", "d"], now), null);
  assert.equal(nextUpcomingTask(tasks, ["t0", "d"], now)?.id, "later");
  assert.equal(currentOpenTask(tasks.map((t) => ({ ...t, status: "CANCELLED" })), [], now), null);
});

test("late periods do not hold back a closing questionnaire", () => {
  const task = (id: string, kind: string, closesAt: string) => ({
    id, kind, occurrence: 1, status: "OPEN", openFrom: day("2027-01-20"), dueAt: day("2027-01-25"), closesAt: day(closesAt),
  });
  const tasks = [task("cycle", "DIARY", "2027-02-20"), task("main", "STUDY_POST", "2027-02-06")];
  const at = new Date("2027-02-01T10:00:00.000Z");
  assert.equal(currentOpenTask(tasks, [], at)?.id, "main");
  assert.equal(currentOpenTask(tasks, ["main"], at)?.id, "cycle");
});

test("local session times are converted in Paris time across DST", () => {
  assert.equal(localDateTimeToInstant("2027-01-15", "09:30").toISOString(), "2027-01-15T08:30:00.000Z");
  assert.equal(localDateTimeToInstant("2027-07-15", "09:30").toISOString(), "2027-07-15T07:30:00.000Z");
  assert.equal(iso(civilDate(new Date("2027-03-27T23:30:00.000Z"))), "2027-03-28");
  assert.equal(iso(civilDate(new Date("2027-03-27T22:30:00.000Z"))), "2027-03-27");
});
