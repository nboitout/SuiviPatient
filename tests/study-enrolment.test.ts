import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEpisode, parseSession } from "../lib/registry";
import { evaluateEligibility, parseEnrolment, parseScreening } from "../lib/studies/enrolment";
import {
  coreAdherence,
  eligibilityItems,
  FIDELITY_CHECKLIST,
  type StudyIndication,
} from "../lib/studies/pelvis-rop";
import { gradientDegree, TERRITORIES, GATEWAYS } from "../lib/studies/catalogue";

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const eligible = (indication: StudyIndication) =>
  Object.fromEntries(eligibilityItems(indication).map((i) => [i.id, i.expected]));

function enrolmentForm(enrolment: Record<string, unknown>, studyEnrol = "on") {
  const form = new FormData();
  form.set("studyEnrol", studyEnrol);
  form.set("enrolment", JSON.stringify(enrolment));
  return form;
}
const oab = {
  studyIndication: "OAB",
  eligibility: eligible("OAB"),
  physicianConfirmation: "DOCUMENT",
  physicianConfirmedOn: daysAgo(10),
  consentAttested: true,
};

test("eligibility requires every inclusion yes and every exclusion no", () => {
  assert.equal(evaluateEligibility("OAB", eligible("OAB")).eligible, true);
  const { pregnancy, ...partial } = eligible("OAB");
  assert.equal(pregnancy, "non");
  assert.deepEqual(evaluateEligibility("OAB", partial).missing, ["pregnancy"]);
  assert.deepEqual(evaluateEligibility("OAB", { ...eligible("OAB"), pregnancy: "oui" }).failed, ["pregnancy"]);
});

test("parses a valid enrolment and only when study enrolment is ticked", () => {
  assert.equal(parseEnrolment(enrolmentForm(oab, "")), null);
  const parsed = parseEnrolment(enrolmentForm(oab))!;
  assert.equal(parsed.studyIndication, "OAB");
  assert.equal(parsed.cycleAnchor, null);
  assert.equal(Object.keys(parsed.eligibility).length, eligibilityItems("OAB").length);
});

test("refuses ineligible, unattested or unconfirmed enrolments", () => {
  assert.throws(() => parseEnrolment(enrolmentForm({ ...oab, eligibility: { ...oab.eligibility, retention: "oui" } })));
  assert.throws(() => parseEnrolment(enrolmentForm({ ...oab, eligibility: {} })));
  assert.throws(() => parseEnrolment(enrolmentForm({ ...oab, consentAttested: false })));
  assert.throws(() => parseEnrolment(enrolmentForm({ ...oab, physicianConfirmation: "GUESS" })));
  assert.throws(() => parseEnrolment(enrolmentForm({ ...oab, studyIndication: "AUTRE" })));
  assert.throws(() => parseEnrolment(enrolmentForm({ ...oab, physicianConfirmedOn: "2999-01-01" })));
});

test("dysmenorrhoea enrolment requires a recent cycle anchor and plausible length", () => {
  const base = { ...oab, studyIndication: "PRIMARY_DYSMENORRHOEA", eligibility: eligible("PRIMARY_DYSMENORRHOEA") };
  assert.throws(() => parseEnrolment(enrolmentForm(base)));
  const ok = parseEnrolment(enrolmentForm({ ...base, cycleAnchor: daysAgo(5), cycleLengthDays: "28" }))!;
  assert.equal(ok.cycleLengthDays, 28);
  assert.throws(() => parseEnrolment(enrolmentForm({ ...base, cycleAnchor: daysAgo(90), cycleLengthDays: "28" })));
  assert.throws(() => parseEnrolment(enrolmentForm({ ...base, cycleAnchor: daysAgo(5), cycleLengthDays: "50" })));
});

test("screening log requires a reason unless the patient was not approached", () => {
  const form = new FormData();
  for (const [k, v] of Object.entries({ screenedOn: today, studyIndication: "OAB", outcome: "DECLINED" }))
    form.set(k, v);
  assert.throws(() => parseScreening(form));
  form.set("reasonCode", "temps");
  assert.equal(parseScreening(form).reasonCode, "temps");
  form.set("outcome", "NOT_APPROACHED");
  form.delete("reasonCode");
  assert.equal(parseScreening(form).reasonCode, null);
  form.set("outcome", "ENROLLED");
  assert.throws(() => parseScreening(form));
});

const session = {
  sessionIndex: 1,
  performedAt: today,
  protocolVersion: "v1",
  durationMinutes: 30,
  zones: [{ site: "podal", zoneLabel: "Zone", side: "gauche", technique: "Pression", intensity: "legere" }],
};

const allYes = Object.fromEntries(FIDELITY_CHECKLIST.map((i) => [i.id, "oui"]));
const studySession = {
  ...session,
  startTime: "09:30",
  fidelity: allYes,
  zones: [
    {
      ...session.zones[0],
      territoryCode: "TIB_PLANT_MED",
      protocolLevel: "L3",
      zoneRole: "CORE",
      forceBand: "MODERATE",
      durationSeconds: 120,
    },
  ],
};

test("routine sessions are unchanged and carry no study coding", () => {
  const routine = parseSession({ ...session, baselineMissingAck: true, fidelity: allYes });
  assert.equal(routine.startTime, null);
  assert.equal(routine.baselineMissingAck, false);
  assert.equal(routine.fidelity, null);
  assert.equal(routine.zones[0].territoryCode, null);
});

test("study sessions require start time, coded zones and the fidelity checklist", () => {
  const parsed = parseSession({ ...studySession, baselineMissingAck: true }, { study: true });
  assert.equal(parsed.startTime, "09:30");
  assert.equal(parsed.baselineMissingAck, true);
  assert.equal(parsed.zones[0].territoryCode, "TIB_PLANT_MED");
  assert.deepEqual(parsed.fidelity, allYes);
  assert.throws(() => parseSession({ ...studySession, startTime: "" }, { study: true }));
  assert.throws(() => parseSession({ ...studySession, startTime: "25:00" }, { study: true }));
  assert.throws(() => parseSession({ ...studySession, fidelity: {} }, { study: true }));
  for (const missing of ["territoryCode", "protocolLevel", "zoneRole", "forceBand", "durationSeconds"]) {
    const zone = { ...studySession.zones[0], [missing]: "" };
    assert.throws(() => parseSession({ ...studySession, zones: [zone] }, { study: true }), missing);
  }
  const bad = { ...studySession.zones[0], forceNewtons: "-3" };
  assert.throws(() => parseSession({ ...studySession, zones: [bad] }, { study: true }));
  // Le degré du gradient ne fait pas partie de la saisie.
  assert.ok(!("gradientDegree" in parsed.zones[0]));
});

test("core adherence counts essential checklist items only", () => {
  assert.equal(coreAdherence(allYes as Record<string, "oui">), 1);
  const optional = FIDELITY_CHECKLIST.find((i) => !i.core)!;
  assert.equal(coreAdherence({ ...allYes, [optional.id]: "non" } as Record<string, "oui" | "non">), 1);
  const essential = FIDELITY_CHECKLIST.filter((i) => i.core);
  assert.equal(
    coreAdherence({ ...allYes, [essential[0].id]: "non" } as Record<string, "oui" | "non">),
    (essential.length - 1) / essential.length,
  );
});

test("gradient degree is the minimum of gateway proximity and target evidence", () => {
  assert.equal(gradientDegree("TIBIAL_PLANTAR", "LOWER_URINARY_TRACT"), 3);
  assert.equal(gradientDegree("TIBIAL_PLANTAR", "PROSTATE"), 2);
  assert.equal(gradientDegree("SURAL", "PELVIC_FLOOR"), 2);
  assert.equal(gradientDegree("SAPHENOUS", "LOWER_URINARY_TRACT"), 1);
  assert.equal(gradientDegree("OCCIPITAL", "PELVIC_FLOOR"), 1);
  const codes = TERRITORIES.map((t) => t.code);
  assert.equal(new Set(codes).size, codes.length);
  assert.ok(TERRITORIES.every((t) => t.gateway in GATEWAYS));
});

test("a study episode is created without a session", () => {
  const form = new FormData();
  for (const [k, v] of Object.entries({
    mainIndication: "pelvien_urogenital",
    presentingProblem: "Urgenturie",
    symptomDuration: "gt12m",
    medicalAssessment: "suivi",
    contextConsent: "on",
  }))
    form.set(k, v);
  assert.throws(() => parseEpisode(form));
  form.set("studyEnrol", "on");
  assert.equal(parseEpisode(form).session, null);
});
