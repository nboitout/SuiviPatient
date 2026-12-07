import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEpisode, parseSession } from "../lib/registry";
import { evaluateEligibility, parseEnrolment, parseScreening } from "../lib/studies/enrolment";
import { eligibilityItems, type StudyIndication } from "../lib/studies/pelvis-rop";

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

test("study sessions require a start time; routine sessions are unchanged", () => {
  assert.equal(parseSession(session).startTime, null);
  assert.equal(parseSession({ ...session, baselineMissingAck: true }).baselineMissingAck, false);
  assert.throws(() => parseSession(session, { study: true }));
  assert.throws(() => parseSession({ ...session, startTime: "25:00" }, { study: true }));
  const study = parseSession({ ...session, startTime: "09:30", baselineMissingAck: true }, { study: true });
  assert.equal(study.startTime, "09:30");
  assert.equal(study.baselineMissingAck, true);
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
