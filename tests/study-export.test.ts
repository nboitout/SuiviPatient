import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildStudyExport,
  exportDecision,
  investigatorRef,
  type ExportData,
} from "../lib/studies/export";
import { TABLES, TABLE_ORDER, toCsv } from "../lib/studies/export-tables";
import { crc32, createZip } from "../lib/zip";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const at = (iso: string) => new Date(iso);
const SECRET = "Texte libre confidentiel";

function consent(granted = true, withdrawnAt: Date | null = null) {
  return {
    id: "c1",
    episodeId: "e",
    type: "STUDY_PARTICIPATION",
    version: "consentement-etude-0.1-brouillon",
    granted,
    grantedAt: at("2026-11-01T09:00:00Z"),
    withdrawnAt,
    userAgent: null,
  };
}

function enrolment(subjectRef: string, overrides: Record<string, unknown> = {}) {
  const id = `enr-${subjectRef}`;
  return {
    id,
    episodeId: `ep-${subjectRef}`,
    studyId: "study",
    subjectRef,
    studyIndication: "OAB",
    protocolVersion: "pelvis-rop-0.3-brouillon",
    eligibilityVersion: "eligibilite-0.1",
    eligibility: { age_18: "oui" },
    physicianConfirmation: "DOCUMENT",
    physicianConfirmedOn: d("2026-10-20"),
    consentAttestedAt: at("2026-11-01T08:00:00Z"),
    enrolledAt: at("2026-11-01T08:00:00Z"),
    enrolledById: "prac",
    status: "ENROLLED",
    withdrawnAt: null,
    withdrawalReason: null,
    dataRetention: null,
    baselineSubmittedAt: at("2026-11-01T09:00:00Z"),
    firstSessionOn: d("2026-11-03"),
    courseEndedOn: null,
    courseEndReason: null,
    cycleAnchor: null,
    cycleLengthDays: null,
    deviations: [
      {
        id: "dev1",
        enrolmentId: id,
        code: "FIDELITY_CORE_INCOMPLETE",
        sessionId: "s1",
        detail: SECRET,
        detectedAt: at("2026-11-03T10:00:00Z"),
      },
    ],
    episode: {
      practitionerId: "prac",
      ageBand: "40_49",
      sex: "F",
      consents: [consent()],
      treatmentSessions: [
        {
          id: "s1",
          sessionIndex: 1,
          performedAt: d("2026-11-03"),
          startTime: "10:00",
          durationMinutes: 45,
          protocolVersion: "pelvis-rop-0.3-brouillon",
          catalogVersion: { version: "catalogue-0.1-brouillon" },
          fidelityVersion: "fidelite-0.1",
          fidelity: { safety_check: "oui", core_zones: "non" },
          coreAdherence: 0.75,
          deviations: SECRET,
          immediateResponse: SECRET,
          zones: [
            {
              id: "z1",
              sequence: 1,
              site: "podal",
              zoneLabel: "Voûte plantaire médiale",
              side: "bilateral",
              technique: SECRET,
              intensity: "moderee",
              durationSeconds: 120,
              findingsBefore: SECRET,
              findingsAfter: null,
              protocolLevel: "L3",
              zoneRole: "CORE",
              forceBand: "MODERATE",
              forceNewtons: null,
              territory: {
                code: "TIB_PLANT_MED",
                gateway: "TIBIAL_PLANTAR",
                segments: "L4–S3",
                targets: [
                  { targetRegion: "LOWER_URINARY_TRACT", gradientDegree: 3 },
                  { targetRegion: "DISTAL_COLON_RECTUM", gradientDegree: 2 },
                ],
              },
            },
          ],
        },
      ],
      formTasks: [
        {
          id: "t0",
          kind: "STUDY_T0",
          occurrence: 1,
          diaryType: null,
          diaryDay: null,
          dueAt: at("2026-11-01T08:00:00Z"),
          openFrom: at("2026-11-01T08:00:00Z"),
          closesAt: d("2026-11-15"),
          status: "COMPLETED",
          response: {
            questionnaireVersion: "pelvis-rop-0.3-brouillon/OAB/STUDY_T0",
            submittedAt: at("2026-11-01T09:00:00Z"),
            answers: JSON.stringify({
              safety_screen: ["none"],
              "ICIQ_OAB.q3b": 3,
              "PGIC.change": 3,
              free_comment: SECRET,
            }),
            scores: [
              {
                instrumentCode: "ICIQ_UI_SF",
                instrumentVersion: "1",
                scoringVersion: "1",
                scale: "total",
                value: 9,
                missingItems: 0,
              },
            ],
          },
        },
        {
          id: "post",
          kind: "STUDY_POST",
          occurrence: 1,
          diaryType: null,
          diaryDay: null,
          dueAt: d("2026-12-01"),
          openFrom: d("2026-11-28"),
          closesAt: d("2026-12-09"),
          status: "EXPIRED",
          response: null,
        },
      ],
      adverseEvents: [
        {
          id: "ae1",
          onsetDate: d("2026-11-04"),
          recordedAt: at("2026-11-05T10:00:00Z"),
          description: SECRET,
          serious: false,
          seriousCriteria: [],
          severity: "MILD",
          relatedness: "POSSIBLE",
          actionTaken: "none",
          outcome: "RECOVERED",
          resolvedOn: d("2026-11-06"),
          sessionId: "s1",
          alertId: "alert1",
          vigilanceAcknowledgedAt: null,
        },
      ],
      dataCorrections: [
        {
          id: "corr1",
          objectType: "ADVERSE_EVENT",
          objectId: "ae1",
          field: "onsetDate",
          oldValue: "2026-11-05",
          newValue: "2026-11-04",
          kind: "CORRECTION",
          reason: SECRET,
          createdAt: at("2026-11-06T10:00:00Z"),
        },
      ],
    },
    ...overrides,
  };
}

function data(): ExportData {
  return {
    study: {
      id: "study",
      code: "PELVIS-ROP",
      protocolVersion: "pelvis-rop-0.3-brouillon",
      status: "RECRUITING",
    },
    enrolments: [
      enrolment("PR-000002"),
      enrolment("PR-000001", { dataRetention: "ERASE", status: "WITHDRAWN" }),
      enrolment("PR-000003", {
        episode: {
          ...enrolment("PR-000003").episode,
          consents: [consent(true, at("2026-11-10T00:00:00Z"))],
        },
      }),
    ],
    screening: [
      {
        id: "scr1",
        studyId: "study",
        practitionerId: "prac",
        screenedOn: d("2026-10-30"),
        studyIndication: "OAB",
        outcome: "ENROLLED",
        reasonCode: null,
        ageBand: "40_49",
        sex: "F",
        enrolmentId: "enr-PR-000002",
        recordedAt: at("2026-10-30T10:00:00Z"),
      },
      {
        id: "scr2",
        studyId: "study",
        practitionerId: "prac",
        screenedOn: d("2026-10-31"),
        studyIndication: "OAB",
        outcome: "ENROLLED",
        reasonCode: null,
        ageBand: null,
        sex: null,
        enrolmentId: "enr-PR-000001",
        recordedAt: at("2026-10-31T10:00:00Z"),
      },
    ],
  } as unknown as ExportData;
}

const options = { calendarDates: false, generatedAt: at("2026-12-07T12:00:00Z") };
type Result = ReturnType<typeof buildStudyExport>;
const file = (result: Result, name: string) => result.files.find((f) => f.name === name)!.content;
// Les cellules de ces tests ne contiennent ni virgule ni guillemet.
const rows = (csv: string) => {
  const [header, ...lines] = csv.trimEnd().split("\n");
  const cols = header.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
};

test("only consenting subjects without an erasure request are exported", () => {
  assert.equal(exportDecision(enrolment("A")), "export");
  assert.equal(exportDecision(enrolment("A", { dataRetention: "ERASE" })), "erase");
  const withdrawn = enrolment("A");
  withdrawn.episode.consents = [consent(true, new Date())];
  assert.equal(exportDecision(withdrawn), "no_consent");
  const result = buildStudyExport(data(), options);
  assert.deepEqual(result.counts, { export: 1, no_consent: 1, erase: 1 });
  const subjects = rows(file(result, "subjects.csv"));
  assert.deepEqual(subjects.map((s) => s.subject_ref), ["PR-000002"]);
  // Le journal de pré-inclusion garde la ligne, sans relier le sujet exclu.
  const screening = rows(file(result, "screening.csv"));
  assert.deepEqual(screening.map((s) => s.subject_ref), ["PR-000002", ""]);
  assert.equal(screening[0].screened_month, "2026-10");
});

test("free text, internal ids and calendar dates never reach the export", () => {
  const result = buildStudyExport(data(), options);
  for (const f of [...result.files, result.manifest]) {
    assert.ok(!f.content.includes(SECRET), `${f.name} contains free text`);
    assert.ok(!f.content.includes("ep-PR-000002"), `${f.name} contains an internal id`);
    assert.ok(!/(^|,)prac(,|$)/m.test(f.content), `${f.name} contains a user id`);
    assert.ok(!/\b2026-1[01]-\d\d\b/.test(f.content), `${f.name} contains a calendar date`);
  }
  const subject = rows(file(result, "subjects.csv"))[0];
  assert.equal(subject.investigator_ref, investigatorRef("study", "prac"));
  assert.match(subject.investigator_ref, /^INV-[0-9A-F]{8}$/);
  assert.equal(subject.first_session_date, "");
  const items = rows(file(result, "item_responses.csv"));
  assert.deepEqual(items.map((i) => i.item_id).sort(), ["ICIQ_OAB.q3b", "safety_screen"]);
});

test("dates become study days counted from the first session", () => {
  const result = buildStudyExport(data(), options);
  const subject = rows(file(result, "subjects.csv"))[0];
  assert.equal(subject.day0_basis, "first_session");
  assert.equal(subject.enrolment_day, "-2");
  assert.equal(subject.physician_confirmed_day, "-14");
  assert.equal(rows(file(result, "sessions.csv"))[0].study_day, "0");
  const ae = rows(file(result, "adverse_events.csv"))[0];
  assert.equal(ae.onset_day, "1");
  assert.equal(ae.resolved_day, "3");
  assert.equal(ae.session_index, "1");
  const compliance = rows(file(result, "compliance.csv"));
  assert.equal(compliance[0].in_window, "1");
  assert.equal(compliance[1].status, "EXPIRED");
  assert.equal(compliance[1].last_day, "35");
  const correction = rows(file(result, "corrections.csv"))[0];
  assert.deepEqual(
    [correction.object_key, correction.old_value, correction.new_value],
    ["1", "2", "1"],
  );
  const withDates = buildStudyExport(data(), { ...options, calendarDates: true });
  assert.equal(rows(file(withDates, "subjects.csv"))[0].first_session_date, "2026-11-03");
});

test("the gradient degree is derived for the indication's target region", () => {
  const zone = rows(file(buildStudyExport(data(), options), "zones.csv"))[0];
  assert.equal(zone.target_region, "LOWER_URINARY_TRACT");
  assert.equal(zone.gradient_degree, "3");
  assert.equal(zone.territory_code, "TIB_PLANT_MED");
});

test("the content fingerprint depends on the data, not on the time of export", () => {
  const a = buildStudyExport(data(), options);
  const b = buildStudyExport(data(), { ...options, generatedAt: at("2027-01-01T00:00:00Z") });
  assert.equal(a.contentSha, b.contentSha);
  assert.notEqual(a.manifest.sha256, b.manifest.sha256);
  assert.ok(a.manifest.content.includes(`content_sha256,${a.contentSha}`));
  const changed = data();
  const session = changed.enrolments[0].episode.treatmentSessions[0] as { durationMinutes: number };
  session.durationMinutes = 50;
  assert.notEqual(buildStudyExport(changed, options).contentSha, a.contentSha);
});

test("the dictionary documents every column of every table", () => {
  const result = buildStudyExport(data(), options);
  const dictionary = result.files.find((f) => f.name === "dictionary.csv")!.content;
  const documented = (table: string) =>
    dictionary
      .split("\n")
      .filter((line) => line.startsWith(`${table},`))
      .map((line) => line.split(",")[1]);
  for (const name of TABLE_ORDER) {
    const header = file(result, TABLES[name].file).split("\n")[0].split(",");
    assert.deepEqual(header, documented(TABLES[name].file), name);
  }
});

test("CSV cells are quoted only when needed", () => {
  assert.equal(
    toCsv([{ name: "a" }, { name: "b" }, { name: "c" }], [{ a: 'x,"y"', b: true, c: null }]),
    'a,b,c\n"x,""y""",1,\n',
  );
});

test("the ZIP archive is well formed", () => {
  assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
  const zip = createZip([
    { name: "a.csv", content: "x\n" },
    { name: "é.csv", content: "y\n" },
  ]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 2);
  assert.equal(zip.readUInt32LE(zip.readUInt32LE(end + 16)), 0x02014b50);
});
