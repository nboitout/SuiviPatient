import { test } from "node:test";
import assert from "node:assert/strict";
import { INSTRUMENTS, instrument, instrumentUsable } from "../lib/instruments";
import { validateAnswers, type FormDef } from "../lib/questionnaires";
import {
  buildDiaryForm,
  buildStudyForm,
  FormUnavailableError,
  resolveTaskForm,
  scoreAnswers,
} from "../lib/studies/forms";
import { blockingInstruments, PRODUCTION_POLICY } from "../lib/studies/readiness";
import { STUDY_INDICATIONS, type StudyIndication } from "../lib/studies/pelvis-rop";

const DEV = { allowPendingText: true };
const scores = (code: string, answers: Record<string, unknown>) =>
  Object.fromEntries(instrument(code).score(answers).map((s) => [s.scale, s]));
const fill = (prefix: string, count: number, value: number) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i + 1}`, String(value)]));

test("every instrument has unique item ids and numeric scored options", () => {
  for (const def of Object.values(INSTRUMENTS)) {
    const ids = def.items.map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length, def.code);
    assert.ok(!ids.some((id) => id.includes(".")), `${def.code}: ids are prefixed later`);
  }
});

test("ICIQ-UI SF sums questions 3 to 5 and requires all three", () => {
  assert.equal(scores("ICIQ_UI_SF", { q3: "2", q4: "4", q5: 6 }).total.value, 12);
  const missing = scores("ICIQ_UI_SF", { q3: "2", q4: "4" }).total;
  assert.equal(missing.value, null);
  assert.equal(missing.missingItems, 1);
});

test("OAB-q SF transforms means onto 0–100 scales", () => {
  assert.equal(scores("OABQ_SF", fill("b", 6, 1)).symptom_bother.value, 0);
  assert.equal(scores("OABQ_SF", fill("b", 6, 6)).symptom_bother.value, 100);
  assert.equal(scores("OABQ_SF", fill("h", 13, 1)).hrql_total.value, 100);
  // Moins de la moitié des items : pas de score.
  assert.equal(scores("OABQ_SF", { b1: "3", b2: "3" }).symptom_bother.value, null);
});

test("IPSS and NIH-CPSI totals reach their published maxima", () => {
  assert.equal(scores("IPSS", fill("q", 7, 5)).total.value, 35);
  const cpsi = scores("NIH_CPSI", {
    q1a: "1", q1b: "1", q1c: "1", q1d: "1", q2a: "1", q2b: "1",
    q3: "5", q4: 10, q5: "5", q6: "5", q7: "3", q8: "3", q9: "6",
  });
  assert.equal(cpsi.pain.value, 21);
  assert.equal(cpsi.urinary.value, 10);
  assert.equal(cpsi.qol.value, 12);
  assert.equal(cpsi.total.value, 43);
});

test("PSS-10 reverses items 4, 5, 7 and 8", () => {
  assert.equal(scores("PSS10", fill("q", 10, 0)).total.value, 16);
  assert.equal(scores("PSS10", fill("q", 10, 4)).total.value, 24);
});

test("PAC-SYM averages items when at least half are answered", () => {
  assert.equal(scores("PAC_SYM", fill("q", 6, 2)).total.value, 2);
  assert.equal(scores("PAC_SYM", fill("q", 5, 2)).total.value, null);
});

test("licensed instruments without verified text are refused in production", () => {
  for (const code of ["ICIQ_OAB", "OABQ_SF", "PAC_SYM", "EQ5D5L"])
    assert.equal(instrumentUsable(instrument(code), PRODUCTION_POLICY), false, code);
  for (const code of ["BLADDER_DIARY", "STOOL_DIARY", "CYCLE_DIARY"])
    assert.equal(instrumentUsable(instrument(code), PRODUCTION_POLICY), true, code);
  // Tant que des textes officiels manquent, les inclusions restent fermées en production.
  assert.ok(blockingInstruments().length > 0);
  assert.throws(
    () => buildStudyForm("OAB", "STUDY_T0", PRODUCTION_POLICY),
    FormUnavailableError,
  );
});

test("composed study forms prefix item ids and keep the safety screen first", () => {
  for (const indication of Object.keys(STUDY_INDICATIONS) as StudyIndication[]) {
    for (const timepoint of ["STUDY_T0", "STUDY_S1"] as const) {
      const form = buildStudyForm(indication, timepoint, DEV);
      const ids = form.fields.map((f) => f.id);
      assert.equal(new Set(ids).size, ids.length, `${indication} ${timepoint}`);
      for (const field of form.fields)
        if (field.showIf) assert.ok(ids.includes(field.showIf.field), field.id);
      if (timepoint === "STUDY_T0") assert.equal(ids[0], "safety_screen");
      assert.ok(form.version?.includes(indication));
      assert.ok(form.draftNotice);
    }
  }
});

test("the main measure is asked in the same words before treatment and at day 3-4", () => {
  const post = resolveTaskForm(
    { kind: "STUDY_POST", occurrence: 1, diaryType: null, diaryDay: null }, "OAB", PRODUCTION_POLICY,
  );
  for (const indication of Object.keys(STUDY_INDICATIONS) as StudyIndication[]) {
    const label = (form: FormDef) =>
      form.fields.find((f) => f.id === "MAIN_SYMPTOM.intensity")?.label;
    assert.ok(label(post));
    assert.equal(label(buildStudyForm(indication, "STUDY_T0", DEV)), label(post), indication);
  }
});

test("the check after each session asks about usual function", () => {
  const form = resolveTaskForm(
    { kind: "STUDY_POST", occurrence: 2, diaryType: null, diaryDay: null },
    "OAB",
    PRODUCTION_POLICY,
  );
  assert.equal(form.kind, "STUDY_POST");
  assert.deepEqual(form.fields.slice(0, 4).map((f) => f.id), [
    "MAIN_SYMPTOM.intensity",
    "MAIN_SYMPTOM.limitation",
    "symptom_change",
    "usual_function",
  ]);
  assert.deepEqual(
    scoreAnswers(form, { "MAIN_SYMPTOM.intensity": 3, "MAIN_SYMPTOM.limitation": 2 }).map((s) => [s.scale, s.value]),
    [["intensity", 3], ["limitation", 2]],
  );
});

test("scores are computed per instrument from prefixed answers", () => {
  const form = buildStudyForm("MALE_LUTS_CPPS", "STUDY_T0", DEV);
  const answers: Record<string, string | number> = {};
  for (let i = 1; i <= 7; i++) answers[`IPSS.q${i}`] = "1";
  answers["IPSS.qol"] = "2";
  const ipss = scoreAnswers(form, answers).filter((s) => s.instrumentCode === "IPSS");
  assert.deepEqual(
    ipss.map((s) => [s.scale, s.value]),
    [["total", 7], ["qol", 2]],
  );
  assert.ok(ipss.every((s) => s.instrumentVersion && s.scoringVersion));
});

test("numeric and date fields are validated", () => {
  const form: FormDef = buildDiaryForm("CYCLE", { occurrence: 1, diaryDay: null }, DEV);
  const today = new Date().toISOString().slice(0, 10);
  const base: Record<string, string | number> = { "CYCLE_DIARY.period_start": today };
  for (const field of form.fields)
    if (field.type === "numeric") base[field.id] = field.min ?? 0;
    else if (field.type === "scale010") base[field.id] = 5;
  assert.deepEqual(validateAnswers(form, base), []);
  const numericField = form.fields.find((f) => f.type === "numeric")!;
  assert.deepEqual(validateAnswers(form, { ...base, [numericField.id]: 1.5 }), [numericField.id]);
  assert.deepEqual(validateAnswers(form, { ...base, [numericField.id]: "3" }), [numericField.id]);
  for (const bad of ["2999-01-01", "2027-02-30", "1990-01-01", "hier"])
    assert.deepEqual(
      validateAnswers(form, { ...base, "CYCLE_DIARY.period_start": bad }),
      ["CYCLE_DIARY.period_start"],
      bad,
    );
});

test("tasks resolve to routine, diary or study forms", () => {
  const task = { kind: "D2", occurrence: 1, diaryType: null, diaryDay: null };
  assert.equal(resolveTaskForm(task, "OAB", PRODUCTION_POLICY).kind, "D2");
  assert.equal(
    resolveTaskForm({ ...task, kind: "DIARY", diaryType: "BLADDER", diaryDay: 2 }, "OAB", DEV).title,
    "Carnet mictionnel : jour 2 sur 3",
  );
  assert.throws(() => resolveTaskForm({ ...task, kind: "STUDY_T0" }, null, DEV), FormUnavailableError);
  assert.throws(() => resolveTaskForm({ ...task, kind: "UNKNOWN" }, "OAB", DEV), FormUnavailableError);
});
