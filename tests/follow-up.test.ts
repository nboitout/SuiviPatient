import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, reactionOver72h } from "../lib/alerts";
import { FORM_D2, keepVisibleAnswers, validateAnswers } from "../lib/questionnaires";
import { daysSinceLastSession } from "../lib/studies/time";

const noReaction = {
  symptom_change: "mieux",
  reactions: ["aucune"],
  medical_advice_needed: "non",
};
const types = (answers: Parameters<typeof evaluate>[1], daysSinceSession: number | null) =>
  evaluate("D2", answers, { daysSinceSession }).map((a) => a.type);

test("48 h: the duration question is asked only when a reaction is reported", () => {
  assert.deepEqual(validateAnswers(FORM_D2, noReaction), []);
  assert.deepEqual(validateAnswers(FORM_D2, { ...noReaction, reactions: ["fatigue"] }), [
    "reaction_over_72h",
  ]);
  assert.equal(FORM_D2.version, "v1.1");
});

test("48 h: an ongoing reaction raises the 72 h alert only once 72 h have passed", () => {
  const ongoing = { ...noReaction, reactions: ["fatigue"], reaction_over_72h: "en_cours" };
  assert.deepEqual(types(ongoing, 2), []);
  assert.deepEqual(types(ongoing, 3), []);
  assert.deepEqual(types(ongoing, null), []);
  assert.deepEqual(types(ongoing, 4), ["REACTION_OVER_72H"]);
  assert.deepEqual(types({ ...ongoing, reaction_over_72h: "oui" }, 2), ["REACTION_OVER_72H"]);
  assert.deepEqual(types({ ...ongoing, reaction_over_72h: "non" }, 9), []);
});

test("answers hidden after a change of mind are neither kept nor evaluated", () => {
  const changed = { ...noReaction, reaction_intensity: 9, reaction_over_72h: "oui", other: "x" };
  assert.deepEqual(keepVisibleAnswers(FORM_D2, changed), noReaction);
  assert.deepEqual(types(keepVisibleAnswers(FORM_D2, changed), 5), []);
  assert.equal(reactionOver72h(changed, 5), false);
});

test("days since the last session use Paris civil dates and ignore later sessions", () => {
  const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
  const sessions = [d("2027-01-04"), d("2027-01-11"), d("2027-01-20")];
  assert.equal(daysSinceLastSession(sessions, new Date("2027-01-12T23:30:00Z")), 2);
  assert.equal(daysSinceLastSession([d("2027-01-20")], new Date("2027-01-12T10:00:00Z")), null);
  assert.equal(daysSinceLastSession([], new Date()), null);
});
