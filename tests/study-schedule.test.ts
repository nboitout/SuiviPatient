import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLADDER_BASELINE_OCCURRENCES,
  currentOpenTask,
  cycleStarts,
  cycleTask,
  enrolmentTasks,
  eocDay,
  nextUpcomingTask,
  treatmentTasks,
} from "../lib/studies/schedule";
import { STUDY_INDICATIONS, type StudyIndication } from "../lib/studies/pelvis-rop";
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
    [["STUDY_T0", null], ["DIARY", "STOOL"]],
  );
  assert.deepEqual(enrolmentTasks("PRIMARY_DYSMENORRHOEA", now).map((t) => t.kind), ["STUDY_T0"]);
});

test("treatment timepoints follow day 0 and their windows", () => {
  const tasks = treatmentTasks("OAB", day0, null);
  const byKind = Object.fromEntries(tasks.filter((t) => t.kind !== "DIARY").map((t) => [t.kind, t]));
  assert.equal(iso(byKind.STUDY_S1.dueAt), "2027-01-11");
  assert.equal(iso(byKind.STUDY_EOC.dueAt), iso(new Date(day0.getTime() + eocDay() * 86400000)));
  assert.equal(iso(byKind.STUDY_EOC.openFrom), "2027-02-15");
  // Fin de fenêtre exclusive : lendemain du dernier jour de recueil (J56).
  assert.equal(iso(byKind.STUDY_EOC.closesAt), "2027-03-09");
  assert.equal(iso(byKind.STUDY_D90.dueAt), "2027-04-11");
  assert.equal(iso(byKind.STUDY_D180.dueAt), "2027-07-10");
  // Carnet mictionnel de fin de cure : 3 jours, avant le bilan.
  const diaries = tasks.filter((t) => t.diaryType === "BLADDER");
  assert.deepEqual(diaries.map((t) => t.occurrence), [4, 5, 6]);
  assert.ok(diaries.every((t) => t.dueAt <= byKind.STUDY_EOC.dueAt));
});

test("task keys stay unique for every indication", () => {
  for (const indication of Object.keys(STUDY_INDICATIONS) as StudyIndication[]) {
    const tasks = [
      ...enrolmentTasks(indication, now),
      ...treatmentTasks(indication, day0, { anchor: day("2027-01-02"), lengthDays: 28 }),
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
  assert.equal(cycles.length, 6);
  assert.equal(iso(cycles[0].openFrom), "2027-02-01");
});

test("the patient sees one open task at a time, by priority", () => {
  const tasks = [
    { id: "d", kind: "DIARY", occurrence: 1, status: "SCHEDULED", openFrom: day("2027-01-04"), dueAt: day("2027-01-05"), closesAt: day("2027-03-01") },
    { id: "t0", kind: "STUDY_T0", occurrence: 1, status: "OPEN", openFrom: day("2027-01-04"), dueAt: day("2027-01-04"), closesAt: day("2027-03-01") },
    { id: "old", kind: "DIARY", occurrence: 2, status: "OPEN", openFrom: day("2026-12-01"), dueAt: day("2026-12-02"), closesAt: day("2026-12-05") },
    { id: "later", kind: "STUDY_EOC", occurrence: 1, status: "SCHEDULED", openFrom: day("2027-02-15"), dueAt: day("2027-02-22"), closesAt: null },
  ];
  assert.equal(currentOpenTask(tasks, [], now)?.id, "t0");
  assert.equal(currentOpenTask(tasks, ["t0"], now)?.id, "d");
  assert.equal(currentOpenTask(tasks, ["t0", "d"], now), null);
  assert.equal(nextUpcomingTask(tasks, ["t0", "d"], now)?.id, "later");
  assert.equal(currentOpenTask(tasks.map((t) => ({ ...t, status: "CANCELLED" })), [], now), null);
});

test("local session times are converted in Paris time across DST", () => {
  assert.equal(localDateTimeToInstant("2027-01-15", "09:30").toISOString(), "2027-01-15T08:30:00.000Z");
  assert.equal(localDateTimeToInstant("2027-07-15", "09:30").toISOString(), "2027-07-15T07:30:00.000Z");
  assert.equal(iso(civilDate(new Date("2027-03-27T23:30:00.000Z"))), "2027-03-28");
  assert.equal(iso(civilDate(new Date("2027-03-27T22:30:00.000Z"))), "2027-03-27");
});
