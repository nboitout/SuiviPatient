import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonical,
  CORRECTABLE,
  diffCorrection,
  displayValue,
  parseCorrection,
} from "../lib/corrections";
import { assertAdverseEventConsistent } from "../lib/adverse-events";
import { parseWithdrawal } from "../lib/studies/withdrawal";

const form = (correction: Record<string, unknown>) => {
  const data = new FormData();
  data.set("correction", JSON.stringify(correction));
  return data;
};
const zone = {
  objectType: "SESSION_ZONE",
  objectId: "zone1",
  kind: "CORRECTION",
  reason: "Niveau mal saisi",
  values: { protocolLevel: "L3" },
};

test("parses a correction limited to whitelisted fields", () => {
  const parsed = parseCorrection(form(zone));
  assert.equal(parsed.objectType, "SESSION_ZONE");
  assert.deepEqual(parsed.values, { protocolLevel: "L3" });
  assert.throws(() => parseCorrection(form({ ...zone, values: { technique: "x" } })), /ne se corrige pas/);
  assert.throws(() => parseCorrection(form({ ...zone, objectType: "QUESTIONNAIRE_RESPONSE" })));
  assert.throws(() => parseCorrection(form({ ...zone, reason: "" })), /Motif/);
});

test("follow-up is reserved to adverse events", () => {
  assert.throws(() => parseCorrection(form({ ...zone, kind: "FOLLOW_UP" })));
  const parsed = parseCorrection(
    form({
      objectType: "ADVERSE_EVENT",
      objectId: "ae1",
      kind: "FOLLOW_UP",
      reason: "Revu à la séance suivante",
      values: { outcome: "RECOVERED" },
    }),
  );
  assert.equal(parsed.kind, "FOLLOW_UP");
});

test("session date, start time and fidelity are not correctable", () => {
  const fields = Object.keys(CORRECTABLE.TREATMENT_SESSION.fields);
  for (const locked of ["performedAt", "startTime", "fidelity", "coreAdherence"])
    assert.ok(!fields.includes(locked), locked);
});

test("diff keeps only the fields that change, in canonical form", () => {
  const current = {
    territory: "TIB_PLANT_MED",
    protocolLevel: "L2",
    zoneRole: "CORE",
    forceBand: "MODERATE",
    forceNewtons: 12.5,
    durationSeconds: 90,
  };
  const changes = diffCorrection("SESSION_ZONE", current, {
    protocolLevel: "L2",
    forceNewtons: "12,5",
    durationSeconds: "120",
  });
  assert.deepEqual(
    changes.map(({ field, oldValue, newValue }) => ({ field, oldValue, newValue })),
    [{ field: "durationSeconds", oldValue: "90", newValue: "120" }],
  );
  assert.throws(() => diffCorrection("SESSION_ZONE", current, { durationSeconds: "0" }));
  assert.throws(() => diffCorrection("SESSION_ZONE", current, { protocolLevel: "L9" }));
  // Force mesurée facultative : peut être effacée.
  const cleared = diffCorrection("SESSION_ZONE", current, { forceNewtons: "" });
  assert.equal(cleared[0].newValue, null);
  // Durée obligatoire : ne peut pas être effacée.
  assert.throws(() => diffCorrection("SESSION_ZONE", current, { durationSeconds: "" }));
});

test("dates are compared as civil dates and future dates are refused", () => {
  const onset = new Date("2026-11-02T00:00:00.000Z");
  assert.equal(canonical(onset), "2026-11-02");
  assert.deepEqual(diffCorrection("ADVERSE_EVENT", { onsetDate: onset }, { onsetDate: "2026-11-02" }), []);
  assert.throws(() => diffCorrection("ADVERSE_EVENT", { onsetDate: onset }, { onsetDate: "2999-01-01" }));
  assert.equal(displayValue("ADVERSE_EVENT", "onsetDate", "2026-11-02"), "02/11/2026");
  assert.equal(displayValue("ADVERSE_EVENT", "outcome", "RECOVERED"), "Résolu");
});

test("adverse-event consistency also applies after a correction", () => {
  const onsetDate = new Date("2026-11-02T00:00:00.000Z");
  const ok = { onsetDate, resolvedOn: null, outcome: "RECOVERING", serious: false, seriousCriteria: [] };
  assert.doesNotThrow(() => assertAdverseEventConsistent(ok));
  assert.throws(
    () => assertAdverseEventConsistent({ ...ok, resolvedOn: new Date("2026-11-05T00:00:00.000Z") }),
    /résolu/,
  );
  assert.throws(
    () =>
      assertAdverseEventConsistent({
        ...ok,
        outcome: "RECOVERED",
        resolvedOn: new Date("2026-11-01T00:00:00.000Z"),
      }),
    /précéder/,
  );
  assert.throws(() => assertAdverseEventConsistent({ ...ok, outcome: "FATAL" }), /grave/);
});

test("withdrawal needs a reason, a data decision and a confirmation", () => {
  const data = new FormData();
  data.set("reason", "patient");
  data.set("dataRetention", "KEEP");
  assert.throws(() => parseWithdrawal(data), /confirmation/);
  data.set("confirm", "on");
  assert.deepEqual(parseWithdrawal(data), { reason: "patient", dataRetention: "KEEP" });
  data.set("dataRetention", "MAYBE");
  assert.throws(() => parseWithdrawal(data));
});
