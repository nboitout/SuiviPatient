import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAdverseEvent } from "../lib/adverse-events";

const today = new Date().toISOString().slice(0, 10);
const base = {
  onsetDate: today,
  description: "Douleur du pied après la séance",
  serious: false,
  seriousCriteria: [],
  severity: "MILD",
  relatedness: "POSSIBLE",
  actionTaken: "none",
  outcome: "RECOVERING",
  resolvedOn: "",
  sessionId: "",
  alertId: null,
};
const form = (event: Record<string, unknown>) => {
  const data = new FormData();
  data.set("adverseEvent", JSON.stringify(event));
  return data;
};

test("parses a non-serious adverse event", () => {
  const parsed = parseAdverseEvent(form(base));
  assert.equal(parsed.serious, false);
  assert.deepEqual(parsed.seriousCriteria, []);
  assert.equal(parsed.sessionId, null);
  assert.equal(parsed.resolvedOn, null);
});

test("a serious event needs at least one valid criterion", () => {
  assert.throws(() => parseAdverseEvent(form({ ...base, serious: true })));
  assert.throws(() => parseAdverseEvent(form({ ...base, serious: true, seriousCriteria: ["boredom"] })));
  const parsed = parseAdverseEvent(form({ ...base, serious: true, seriousCriteria: ["hospitalisation"] }));
  assert.deepEqual(parsed.seriousCriteria, ["hospitalisation"]);
  // Les critères d'un événement non grave sont ignorés.
  assert.deepEqual(parseAdverseEvent(form({ ...base, seriousCriteria: ["death"] })).seriousCriteria, []);
});

test("outcome, resolution date and death stay consistent", () => {
  assert.throws(() => parseAdverseEvent(form({ ...base, resolvedOn: today })));
  assert.equal(
    parseAdverseEvent(form({ ...base, outcome: "RECOVERED", resolvedOn: today })).resolvedOn?.toISOString().slice(0, 10),
    today,
  );
  assert.throws(() => parseAdverseEvent(form({ ...base, outcome: "FATAL" })));
  assert.ok(
    parseAdverseEvent(form({ ...base, outcome: "FATAL", serious: true, seriousCriteria: ["death"] })),
  );
  assert.throws(() => parseAdverseEvent(form({ ...base, severity: "EXTREME" })));
  assert.throws(() => parseAdverseEvent(form({ ...base, description: "" })));
  assert.throws(() => parseAdverseEvent(form({ ...base, onsetDate: "2999-01-01" })));
});
