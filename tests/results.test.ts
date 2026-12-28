import { test } from "node:test";
import assert from "node:assert/strict";
import { outcomeOf, shares, tally } from "../lib/outcomes";
import { meanInterval, wilson } from "../lib/stats";
import { buildPractitionerResults, type PractitionerEpisode } from "../lib/practitioner-results";
import { buildStudyResults, resultsAccess, subjectResult } from "../lib/studies/results";
import type { ExportData, ExportEnrolment } from "../lib/studies/export";

const near = (actual: number, expected: number, delta = 0.001) =>
  assert.ok(Math.abs(actual - expected) < delta, `${actual} ≠ ${expected}`);

test("7-point answers fold into four outcomes; percentages always total 100", () => {
  assert.equal(outcomeOf("beaucoup_mieux"), "better");
  assert.equal(outcomeOf("un_peu_mieux"), "slight");
  assert.equal(outcomeOf("un_peu_pire"), "worse");
  assert.equal(outcomeOf("toString"), null);
  const t = tally(["better", "slight", "same", null]);
  assert.equal(t.answered, 3);
  assert.equal(t.expected, 4);
  const s = shares(t);
  assert.equal(s.better + s.slight + s.same + s.worse, 100);
  assert.deepEqual(shares(tally([])), { better: 0, slight: 0, same: 0, worse: 0 });
});

test("confidence intervals match published values", () => {
  // Newcombe 1998, table I: 81/263 and 0/20.
  const a = wilson(81, 263)!;
  near(a.low, 0.2553);
  near(a.high, 0.3662);
  const b = wilson(0, 20)!;
  near(b.low, 0);
  near(b.high, 0.1611);
  assert.equal(wilson(0, 0), null);
  // Mean 3, SD 1.5811, n 5, t(4) = 2.776.
  const m = meanInterval([1, 2, 3, 4, 5])!;
  near(m.low, 3 - 1.963);
  near(m.high, 3 + 1.963);
  assert.equal(meanInterval([1]), null);
});

let id = 0;
interface Fixture {
  before?: number;
  // One entry per session: [intensity, usual function], or null when missed.
  points: ([number, string] | null)[];
  status?: string;
  subjectRef?: string;
  indication?: string;
  adherence?: number;
  period?: [number, number];
  dataRetention?: string;
}
function subject(f: Fixture): ExportEnrolment {
  const response = (answers: object, scores: [string, string, number][]) => ({
    answers: JSON.stringify(answers),
    submittedAt: new Date("2027-01-10"),
    scores: scores.map(([instrumentCode, scale, value]) => ({ instrumentCode, scale, value })),
  });
  id += 1;
  return {
    subjectRef: f.subjectRef ?? `PR-${String(id).padStart(8, "0")}`,
    studyIndication: f.indication ?? "OAB",
    status: f.status ?? "COMPLETED",
    dataRetention: f.dataRetention ?? null,
    courseEndReason: null,
    deviations: [],
    episode: {
      practitionerId: "p",
      consents: [{ type: "STUDY_PARTICIPATION", granted: true, withdrawnAt: null }],
      treatmentSessions: f.points.map((_, i) => ({
        sessionIndex: i + 1,
        performedAt: new Date("2027-01-04"),
        coreAdherence: f.adherence ?? 1,
      })),
      adverseEvents: [],
      formTasks: [
        {
          kind: "STUDY_T0",
          occurrence: 1,
          status: f.before === undefined ? "EXPIRED" : "COMPLETED",
          response:
            f.before === undefined
              ? null
              : response({}, [
                  ["MAIN_SYMPTOM", "intensity", f.before],
                  ...(f.period ? [["MENSTRUAL_PAIN", "worst_pain", f.period[0]] as [string, string, number]] : []),
                ]),
        },
        ...f.points.map((p, i) => ({
          kind: "STUDY_POST",
          occurrence: i + 1,
          status: p ? "COMPLETED" : "EXPIRED",
          response:
            p && response({ usual_function: p[1], reactions: ["aucune"] }, [["MAIN_SYMPTOM", "intensity", p[0]]]),
        })),
        ...(f.period
          ? [
              {
                kind: "DIARY",
                occurrence: 1,
                status: "COMPLETED",
                response: response({}, [["CYCLE_DIARY", "worst_pain", f.period[1]]]),
              },
            ]
          : []),
      ],
    },
  } as unknown as ExportEnrolment;
}
const data = (enrolments: ExportEnrolment[], status = "LOCKED") =>
  ({
    study: { id: "s", code: "PELVIS-ROP", protocolVersion: "x", status, targetN: 10 },
    enrolments,
    screening: [],
  }) as ExportData;

test("a responder needs both the threshold and usual function, after the last session", () => {
  const responds = (f: Fixture) => subjectResult(subject(f)).responder;
  assert.equal(responds({ before: 10, points: [[7, "oui"]] }), true, "exactly 30 %");
  assert.equal(responds({ before: 10, points: [[8, "oui"]] }), false);
  assert.equal(responds({ before: 10, points: [[2, "en_partie"]] }), false);
  assert.equal(responds({ before: 8, points: [[2, "oui"], [7, "oui"]] }), false, "last point decides");
  assert.equal(responds({ before: 8, points: [[2, "oui"], null] }), false, "missed last point");
  assert.equal(responds({ points: [[2, "oui"]] }), false, "missing baseline");
  assert.equal(responds({ before: 0, points: [[0, "oui"]] }), false);
  // Period pain comes from the first period, not from day 3-4.
  const period = { indication: "PRIMARY_DYSMENORRHOEA", before: 2 };
  assert.equal(responds({ ...period, points: [[2, "oui"]], period: [8, 4] }), true);
  assert.equal(responds({ ...period, points: [[0, "oui"]], period: [8, 8] }), false);
});

test("efficacy stays sealed until the lock, except for a fully fictional study", () => {
  const real = subject({ before: 8, points: [[2, "oui"]] });
  const demo = subject({ before: 8, points: [[2, "oui"]], subjectRef: "PR-DEMO001" });
  for (const status of ["DRAFT", "RECRUITING"]) {
    assert.equal(resultsAccess(status, [real]), "sealed");
    assert.equal(resultsAccess(status, [real, demo]), "sealed", "one real patient is enough");
    assert.equal(resultsAccess(status, []), "sealed");
    const r = buildStudyResults(data([real], status));
    assert.equal(r.results, null);
    assert.equal(r.quality.posts.done, 1);
  }
  assert.equal(resultsAccess("RECRUITING", [demo]), "demo");
  assert.equal(resultsAccess("LOCKED", [real]), "final");
});

test("missing results count as non-response, erased data never count, small cells are masked", () => {
  const rows = [
    ...Array.from({ length: 4 }, () => subject({ before: 8, points: [[2, "oui"]] })),
    subject({ before: 8, points: [null] }),
    subject({ before: 8, points: [], status: "ENROLLED" }),
    subject({ before: 8, points: [[2, "oui"]], dataRetention: "ERASE" }),
    subject({ before: 8, points: [[2, "oui"]], indication: "FUNCTIONAL_CONSTIPATION" }),
  ];
  const r = buildStudyResults(data(rows));
  const [oab] = r.results!.indications.filter((i) => i.indication === "OAB");
  assert.equal(oab.primary.n, 6, "after the lock an unfinished patient counts too");
  assert.equal(oab.primary.successes, 4);
  assert.equal(oab.missing, 2);
  assert.equal(oab.change.n, 4);
  assert.equal(oab.change.interval, null);
  assert.equal(r.flow.excluded, 1);
  const [con] = r.results!.indications.filter((i) => i.indication === "FUNCTIONAL_CONSTIPATION");
  assert.deepEqual(con.primary, { n: 1, successes: null, interval: null });
});

test("a practitioner sees each moment apart, what to decide and who is late", () => {
  const now = new Date("2027-02-01T12:00:00Z");
  const task = (kind: string, status: string, due: string, answers?: object, occurrence = 1) => ({
    kind,
    occurrence,
    status,
    dueAt: new Date(due),
    openFrom: new Date(due),
    closesAt: null,
    diaryType: null,
    diaryDay: null,
    response: answers
      ? { answers: JSON.stringify(answers), submittedAt: new Date(due) }
      : null,
  });
  const episode = (code: string, tasks: object[], extra: object = {}) =>
    ({
      id: code,
      status: "ACTIVE",
      mainIndication: "sommeil",
      linkExpiresAt: new Date("2027-06-01"),
      patient: { code },
      enrolment: null,
      treatmentSessions: [{ sessionIndex: 1 }],
      formTasks: tasks,
      ...extra,
    }) as unknown as PractitionerEpisode;
  const enrolment = {
    status: "ENROLLED",
    studyIndication: "OAB",
    courseEndedOn: null,
    dataRetention: null,
  };
  const studyTasks = [
    task("STUDY_T0", "COMPLETED", "2027-01-20", { "MAIN_SYMPTOM.intensity": 8 }),
    task("STUDY_POST", "COMPLETED", "2027-01-28", {
      "MAIN_SYMPTOM.intensity": 3,
      symptom_change: "mieux",
    }),
  ];
  const r = buildPractitionerResults(
    [
      episode("A", [
        task("T0", "COMPLETED", "2027-01-01", { symptom_intensity: 6 }),
        task("D2", "COMPLETED", "2027-01-03", { symptom_change: "un_peu_mieux" }),
        task("D21", "COMPLETED", "2027-01-22", { global_change: "inchange", symptom_intensity: 6 }),
      ]),
      episode("B", [
        task("D2", "OPEN", "2027-01-30"),
        task("D21", "SCHEDULED", "2027-02-18"),
      ]),
      episode("C", studyTasks, { enrolment }),
      episode("D", studyTasks, { enrolment: { ...enrolment, dataRetention: "ERASE" } }),
    ],
    now,
  );
  assert.deepEqual(
    r.moments.map((m) => [m.key, m.tally.answered, m.tally.expected]),
    [["D2", 1, 2], ["D21", 1, 1], ["STUDY_POST", 1, 1]],
  );
  assert.deepEqual(r.changes.map((c) => [c.code, c.before, c.after]), [["C", 8, 3], ["A", 6, 6]]);
  assert.deepEqual(r.decisions.map((d) => d.code), ["C"]);
  assert.deepEqual(r.overdue.map((o) => [o.code, o.task.kind]), [["B", "D2"]]);
});
